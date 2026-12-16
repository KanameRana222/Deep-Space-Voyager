import * as THREE from 'three';
import { TARGETS, TARGET_ORDER, type TargetId } from '../data/targets';
import { SCENE_FRAGMENTS } from './scenes';
import { createFormulaAtlas } from './formulaAtlas';
import {
  BLUR_FRAGMENT,
  BRIGHT_FRAGMENT,
  DOWNSAMPLE_FRAGMENT,
  FINAL_FRAGMENT,
  FULLSCREEN_VERTEX,
  TRANSITION_FRAGMENT,
} from './shaders/post.glsl';
import type {
  EffectiveQuality,
  EngineStats,
  QualityMode,
  VoyagerEngineOptions,
} from './types';

interface TierSettings {
  dprCap: number;
  maxPixels: number;
  shaderQuality: number;
  bloom0Scale: number;
  bloom1Scale: number;
  bloomIterations0: number;
  bloomIterations1: number;
  bloomStrength: number;
  bloom1Strength: number;
  bloomThreshold: number;
  grain: number;
  ca: number;
  vignette: number;
  dof: number;
}

const TIERS: Record<EffectiveQuality, TierSettings> = {
  high: {
    dprCap: 1.7, maxPixels: 2_500_000, shaderQuality: 1.0,
    bloom0Scale: 0.5, bloom1Scale: 0.25, bloomIterations0: 2, bloomIterations1: 1,
    bloomStrength: 0.62, bloom1Strength: 0.56, bloomThreshold: 0.68,
    grain: 0.034, ca: 1.0, vignette: 0.42, dof: 1.0,
  },
  balanced: {
    dprCap: 1.25, maxPixels: 1_500_000, shaderQuality: 0.62,
    bloom0Scale: 0.5, bloom1Scale: 0.25, bloomIterations0: 1, bloomIterations1: 1,
    bloomStrength: 0.58, bloom1Strength: 0.44, bloomThreshold: 0.70,
    grain: 0.028, ca: 0.82, vignette: 0.36, dof: 0.65,
  },
  performance: {
    dprCap: 0.9, maxPixels: 850_000, shaderQuality: 0.3,
    bloom0Scale: 0.34, bloom1Scale: 0.18, bloomIterations0: 1, bloomIterations1: 0,
    bloomStrength: 0.46, bloom1Strength: 0.0, bloomThreshold: 0.74,
    grain: 0.022, ca: 0.55, vignette: 0.3, dof: 0.3,
  },
};

interface SceneMaterialEntry {
  material: THREE.ShaderMaterial;
  uniforms: Record<string, THREE.IUniform>;
}

interface TransitionState {
  active: boolean;
  start: number;
  duration: number;
}

function toError(value: unknown, fallback: string): Error {
  if (value instanceof Error) return value;
  return new Error(typeof value === 'string' ? value : fallback);
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/**
 * VoyagerEngine owns the single WebGL2 context, the per-target full-screen
 * shaders and a compact HDR post chain:
 *   scene → optional lens transition → bright extract → blurred bloom mips
 *   → ACES filmic + split grade + lens flare + chromatic aberration + grain.
 *
 * React never drives the render loop. It only sends sparse intent changes
 * (target, scroll, focus, pointer, quality, reduced motion).
 */
export class VoyagerEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly opts: VoyagerEngineOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly abort = new AbortController();
  private readonly fsScene = new THREE.Scene();
  private readonly fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly fsGeometry = new THREE.PlaneGeometry(2, 2);
  private readonly fsMesh: THREE.Mesh;
  private readonly materials: Record<TargetId, SceneMaterialEntry>;
  private readonly lawTexture: THREE.CanvasTexture;

  private readonly transitionMat: THREE.ShaderMaterial;
  private readonly brightMat: THREE.ShaderMaterial;
  private readonly downMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly finalMat: THREE.ShaderMaterial;

  private readonly hdrType: THREE.TextureDataType;
  private readonly hdr: boolean;
  private readonly initialAutoTier: EffectiveQuality;

  private sceneRT: THREE.WebGLRenderTarget | null = null;
  private prevRT: THREE.WebGLRenderTarget | null = null;
  private blendRT: THREE.WebGLRenderTarget | null = null;
  private bloom0A: THREE.WebGLRenderTarget | null = null;
  private bloom0B: THREE.WebGLRenderTarget | null = null;
  private bloom1A: THREE.WebGLRenderTarget | null = null;
  private bloom1B: THREE.WebGLRenderTarget | null = null;

  private mode: QualityMode;
  private tier: EffectiveQuality;
  private autoTier: EffectiveQuality;
  private autoScale = 1;
  private autoElapsed = 0;
  private autoFrames = 0;
  private lastTierChange = 0;
  private activeElapsed = 0;

  private cssWidth = 1;
  private cssHeight = 1;
  private width = 1;
  private height = 1;
  private pixelRatio = 1;

  private currentId: TargetId;
  private transition: TransitionState = { active: false, start: 0, duration: 1.7 };

  private readonly story: { input: number; value: number };
  private readonly focus: { input: number; value: number };
  private readonly mouse: { input: THREE.Vector2; value: THREE.Vector2 };
  private reducedMotion: boolean;
  private simTime = 0;
  private fps = 60;
  private lastStatsEmit = 0;

  private running = false;
  private disposed = false;
  private failed = false;
  private raf = 0;
  private lastFrameTime = 0;
  private prewarmTimer = 0;
  private prewarmScheduled = false;
  private resizeTimer = 0;
  private prewarmed = false;

  constructor(options: VoyagerEngineOptions) {
    this.opts = options;
    this.canvas = options.canvas;
    this.mode = options.qualityMode;
    this.reducedMotion = options.reducedMotion;
    this.story = { input: 0, value: 0 };
    this.focus = { input: 0, value: 0 };
    this.mouse = { input: new THREE.Vector2(), value: new THREE.Vector2() };
    this.currentId = this.resolveTargetId(options.initialTarget);

    if (!this.canvas) throw new Error('WebGL canvas is missing.');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: false,
    });
    this.renderer.autoClear = true;
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.debug.checkShaderErrors = true;
    this.renderer.debug.onShaderError = (gl, program, glVertexShader, glFragmentShader) => {
      const vlog = gl.getShaderInfoLog(glVertexShader) || '';
      const flog = gl.getShaderInfoLog(glFragmentShader) || '';
      const plog = gl.getProgramInfoLog(program) || '';
      const detail = [vlog, flog, plog].filter(Boolean).join('\n').trim();
      this.fail(new Error('GLSL shader failed to compile: ' + (detail || 'unknown compiler error')));
    };

    const gl = this.renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuName = String(debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const softwareGpu = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);

    this.hdr = Boolean(
      this.renderer.extensions.has('EXT_color_buffer_float') ||
      this.renderer.extensions.has('EXT_color_buffer_half_float'),
    );
    this.hdrType = this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;

    const startW = window.innerWidth || 1440;
    const lowMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const compactStart = startW <= 820;
    this.initialAutoTier = softwareGpu
      ? 'performance'
      : compactStart || (typeof lowMemory === 'number' && lowMemory <= 4)
        ? 'balanced'
        : 'high';
    this.autoTier = this.initialAutoTier;
    this.tier = this.mode === 'auto' ? this.autoTier : this.mode;

    // 1. Generated equation atlas (only procedural content, zero image assets).
    const atlasCanvas = createFormulaAtlas();
    this.lawTexture = new THREE.CanvasTexture(atlasCanvas);
    this.lawTexture.wrapS = THREE.RepeatWrapping;
    this.lawTexture.wrapT = THREE.RepeatWrapping;
    this.lawTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.lawTexture.magFilter = THREE.LinearFilter;
    this.lawTexture.generateMipmaps = true;
    this.lawTexture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.lawTexture.needsUpdate = true;

    // 2. Four full-screen HDR scene materials sharing one uniform contract.
    const materialMap = {} as Record<TargetId, SceneMaterialEntry>;
    for (const id of TARGET_ORDER) {
      const uniforms: Record<string, THREE.IUniform> = {
        uResolution: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uStory: { value: 0 },
        uFocus: { value: 0 },
        uMouse: { value: new THREE.Vector2() },
        uQuality: { value: TIERS[this.tier].shaderQuality },
        uMotion: { value: this.reducedMotion ? 0.2 : 1 },
        uAspect: { value: 1 },
        uLawTex: { value: this.lawTexture },
      };
      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: FULLSCREEN_VERTEX,
        fragmentShader: SCENE_FRAGMENTS[id],
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
      });
      material.name = 'dsv-' + id;
      materialMap[id] = { material, uniforms };
    }
    this.materials = materialMap;

    this.fsMesh = new THREE.Mesh(this.fsGeometry, this.materials[this.currentId].material);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);

    // 3. Post-processing passes.
    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => {
      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: FULLSCREEN_VERTEX,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
      });
      return material;
    };

    this.transitionMat = pass(TRANSITION_FRAGMENT, {
      tPrev: { value: null },
      tCurr: { value: null },
      uProgress: { value: 0 },
      uAspect: { value: 1 },
      uTime: { value: 0 },
      uTint: { value: new THREE.Vector3(1, 0.7, 0.4) },
    });
    this.brightMat = pass(BRIGHT_FRAGMENT, {
      tScene: { value: null },
      uTexel: { value: new THREE.Vector2() },
      uThreshold: { value: 0.68 },
      uKnee: { value: 0.55 },
    });
    this.downMat = pass(DOWNSAMPLE_FRAGMENT, {
      tDiffuse: { value: null },
      uTexel: { value: new THREE.Vector2() },
    });
    this.blurMat = pass(BLUR_FRAGMENT, {
      tDiffuse: { value: null },
      uDirection: { value: new THREE.Vector2() },
    });
    this.finalMat = pass(FINAL_FRAGMENT, {
      tScene: { value: null },
      tBloom0: { value: null },
      tBloom1: { value: null },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uAspect: { value: 1 },
      uFlareColor: { value: new THREE.Vector3(1, 0.7, 0.4) },
      uFlarePos: { value: new THREE.Vector2(0.6, 0.5) },
      uFlareStrength: { value: 0.4 },
      uExposure: { value: 1 },
      uBloomStrength: { value: 0.6 },
      uBloom1Strength: { value: 0.5 },
      uFocusZoom: { value: 1 },
      uViewOffset: { value: new THREE.Vector2() },
      uGrain: { value: 0.03 },
      uCA: { value: 1 },
      uVignette: { value: 0.4 },
      uDof: { value: 1 },
    });

    // 4. Event wiring + first resolution.
    window.addEventListener('resize', this.onResize, { signal: this.abort.signal, passive: true });
    window.addEventListener('orientationchange', this.onResize, { signal: this.abort.signal, passive: true });
    document.addEventListener('visibilitychange', this.onVisibility, { signal: this.abort.signal });
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, { signal: this.abort.signal });
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, { signal: this.abort.signal });

    this.resizeNow(true);
    this.updateCommonUniforms();
    if (this.opts.prewarm !== false) this.schedulePrewarm();
  }

  private resolveTargetId(value: string): TargetId {
    return (TARGET_ORDER as string[]).includes(value) ? (value as TargetId) : 'omega';
  }

  private schedulePrewarm(): void {
    if (this.prewarmScheduled || this.prewarmed || this.disposed) return;
    this.prewarmScheduled = true;
    this.prewarmTimer = window.setTimeout(() => {
      this.prewarmTimer = 0;
      this.prewarm();
    }, 800);
  }

  /** Compile every target shader while the intro is playing, so target switches do not stall. */
  prewarm(): void {
    if (this.prewarmed || this.disposed || this.failed) return;
    this.prewarmed = true;
    this.prewarmScheduled = false;
    // Use an isolated scene so async compilation can never race the live render loop.
    const warmScene = new THREE.Scene();
    const warmMesh = new THREE.Mesh(this.fsGeometry, this.materials[this.currentId].material);
    warmMesh.frustumCulled = false;
    warmScene.add(warmMesh);
    const allMaterials: THREE.ShaderMaterial[] = [
      ...TARGET_ORDER.map((id) => this.materials[id].material),
      this.transitionMat,
      this.brightMat,
      this.downMat,
      this.blurMat,
      this.finalMat,
    ];
    const run = async (): Promise<void> => {
      try {
        for (const material of allMaterials) {
          if (this.disposed || this.failed) return;
          warmMesh.material = material;
          await this.renderer.compileAsync(warmScene, this.fsCamera);
        }
        if (this.disposed || this.failed) return;
        // While the intro covers the canvas, draw one hidden frame so every program,
        // render target and uniform is warm before the live reveal.
        if (!this.running) {
          this.updateCommonUniforms();
          this.tick(performance.now());
          this.fps = 60;
          this.activeElapsed = 0;
        }
      } catch (error) {
        if (!this.failed) this.fail(toError(error, 'Shader prewarm failed.'));
      } finally {
        warmScene.clear();
      }
    };
    void run();
  }

  private readonly onResize = (): void => {
    if (this.disposed) return;
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      this.resizeTimer = 0;
      this.resizeNow(false);
    }, 110);
  };

  private readonly onVisibility = (): void => {
    this.lastFrameTime = 0;
    this.autoElapsed = 0;
    this.autoFrames = 0;
  };

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed || this.failed) return;
    this.stop();
    this.failed = true;
    this.opts.onContextLost?.();
  };

  private readonly onContextRestored = (): void => {
    // The React layer remounts a fresh engine/canvas after context loss; nothing to do here.
  };

  private resizeNow(initial: boolean): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || window.innerWidth || 1));
    const cssH = Math.max(1, Math.round(rect.height || window.innerHeight || 1));
    const changed = initial || cssW !== this.cssWidth || cssH !== this.cssHeight;
    if (!changed) return;
    this.cssWidth = cssW;
    this.cssHeight = cssH;
    this.applyResolution();
    this.rebuildTargets();
    this.updateCommonUniforms();
    this.activeElapsed = 0;
    this.autoElapsed = 0;
    this.autoFrames = 0;
  }

  private applyResolution(): void {
    const cfg = TIERS[this.tier];
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const capDpr = Math.min(dpr, cfg.dprCap);
    const areaScale = Math.sqrt(cfg.maxPixels / Math.max(1, this.cssWidth * this.cssHeight * capDpr * capDpr));
    const scale = Math.max(0.45, Math.min(1, areaScale)) * this.autoScale;
    this.pixelRatio = Math.max(0.35, capDpr * scale);
    this.width = Math.max(2, Math.round(this.cssWidth * this.pixelRatio));
    this.height = Math.max(2, Math.round(this.cssHeight * this.pixelRatio));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
  }

  private makeRT(w: number, h: number): THREE.WebGLRenderTarget {
    const rt = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      type: this.hdrType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    rt.texture.colorSpace = THREE.NoColorSpace;
    return rt;
  }

  private disposeTargets(): void {
    const targets = [this.sceneRT, this.prevRT, this.blendRT, this.bloom0A, this.bloom0B, this.bloom1A, this.bloom1B];
    for (const rt of targets) rt?.dispose();
  }

  private rebuildTargets(): void {
    this.disposeTargets();
    const w = this.width;
    const h = this.height;
    const cfg = TIERS[this.tier];
    this.sceneRT = this.makeRT(w, h);
    this.prevRT = this.makeRT(w, h);
    this.blendRT = this.makeRT(w, h);
    const b0w = Math.max(2, Math.round(w * cfg.bloom0Scale));
    const b0h = Math.max(2, Math.round(h * cfg.bloom0Scale));
    this.bloom0A = this.makeRT(b0w, b0h);
    this.bloom0B = this.makeRT(b0w, b0h);
    const b1w = Math.max(2, Math.round(w * cfg.bloom1Scale));
    const b1h = Math.max(2, Math.round(h * cfg.bloom1Scale));
    this.bloom1A = this.makeRT(b1w, b1h);
    this.bloom1B = this.makeRT(b1w, b1h);
  }

  private updateCommonUniforms(): void {
    const motion = this.reducedMotion ? 0.2 : 1.0;
    const shaderQuality = TIERS[this.tier].shaderQuality;
    for (const id of TARGET_ORDER) {
      const u = this.materials[id].uniforms;
      (u.uResolution.value as THREE.Vector2).set(this.width, this.height);
      u.uTime.value = this.simTime;
      u.uStory.value = this.story.value;
      u.uFocus.value = this.focus.value;
      (u.uMouse.value as THREE.Vector2).copy(this.mouse.value);
      u.uQuality.value = shaderQuality;
      u.uMotion.value = motion;
      u.uAspect.value = this.width / this.height;
    }
    if (this.finalMat) {
      (this.finalMat.uniforms.uResolution.value as THREE.Vector2).set(this.width, this.height);
      this.finalMat.uniforms.uAspect.value = this.width / this.height;
    }
  }

  /** Start (or resume) the cinematic render loop. */
  start(): void {
    if (this.disposed || this.failed || this.running) return;
    this.running = true;
    this.lastFrameTime = 0;
    this.activeElapsed = 0;
    this.autoElapsed = 0;
    this.autoFrames = 0;
    this.raf = requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.lastFrameTime = 0;
  }

  setTarget(id: TargetId): void {
    if (this.disposed || this.failed) return;
    if (id === this.currentId && !this.transition.active) return;
    const next = this.resolveTargetId(id);
    if (next === this.currentId) return;

    // Freeze the outgoing frame (at its current story focus) for the radial lens transition.
    this.updateCommonUniforms();
    const rtPrev = this.prevRT;
    if (rtPrev) {
      this.drawScene(this.materials[this.currentId].material, rtPrev);
    }
    this.story.input = 0;
    this.story.value = 0;
    this.currentId = next;
    this.fsMesh.material = this.materials[next].material;
    this.updateCommonUniforms();
    this.transition = {
      active: true,
      start: performance.now(),
      duration: this.reducedMotion ? 0.55 : 1.7,
    };
  }

  setStory(progress: number): void {
    this.story.input = clamp01(progress);
  }

  setFocus(open: boolean): void {
    this.focus.input = open ? 1 : 0;
  }

  /** Pointer in client pixels; converted to a centred, y-up parallax vector. */
  setPointer(clientX: number, clientY: number): void {
    if (this.reducedMotion) {
      this.mouse.input.set(0, 0);
      return;
    }
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.mouse.input.set(
      Math.max(-1, Math.min(1, (clientX / w) * 2 - 1)),
      Math.max(-1, Math.min(1, 1 - (clientY / h) * 2)),
    );
  }

  resetPointer(): void {
    this.mouse.input.set(0, 0);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) this.mouse.input.set(0, 0);
    this.updateCommonUniforms();
    if (this.transition.active) this.transition.duration = reduced ? 0.55 : 1.7;
  }

  setQualityMode(mode: QualityMode): void {
    if (this.disposed || this.failed) return;
    this.mode = mode;
    this.autoScale = 1;
    this.autoTier = this.initialAutoTier;
    this.tier = mode === 'auto' ? this.autoTier : mode;
    this.lastTierChange = performance.now();
    this.applyResolution();
    this.rebuildTargets();
    this.updateCommonUniforms();
    this.emitStats(true);
  }

  getStats(): EngineStats {
    return {
      fps: Math.round(this.fps),
      mode: this.mode,
      quality: this.tier,
      renderScale: Number(this.pixelRatio.toFixed(2)),
      width: this.width,
      height: this.height,
      hdr: this.hdr,
    };
  }

  private setAutoTier(tier: EffectiveQuality): void {
    if (tier === this.autoTier) return;
    this.autoTier = tier;
    if (this.mode !== 'auto') return;
    this.tier = tier;
    this.applyResolution();
    this.rebuildTargets();
    this.updateCommonUniforms();
    this.activeElapsed = 0;
    this.autoElapsed = 0;
    this.autoFrames = 0;
    this.emitStats(true);
  }

  private fail(error: unknown): void {
    if (this.failed || this.disposed) return;
    this.failed = true;
    this.stop();
    const err = toError(error, 'The renderer stopped unexpectedly.');
    this.opts.onError?.(err);
  }

  private drawScene(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget): void {
    this.fsMesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCamera);
  }

  private drawPass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.fsMesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCamera);
  }

  private drawBloom(source: THREE.Texture, sourceW: number, sourceH: number): void {
    const cfg = TIERS[this.tier];
    const b0A = this.bloom0A;
    const b0B = this.bloom0B;
    const b1A = this.bloom1A;
    const b1B = this.bloom1B;
    if (!b0A || !b0B || !b1A || !b1B || !this.sceneRT) return;

    const brightU = this.brightMat.uniforms;
    brightU.tScene.value = source;
    (brightU.uTexel.value as THREE.Vector2).set(1 / sourceW, 1 / sourceH);
    brightU.uThreshold.value = cfg.bloomThreshold;
    brightU.uKnee.value = 0.55;
    this.drawPass(this.brightMat, b0A);

    const blur = (input: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget, horizontal: boolean) => {
      const u = this.blurMat.uniforms;
      u.tDiffuse.value = input.texture;
      const w = input.width;
      const h = input.height;
      (u.uDirection.value as THREE.Vector2).set(
        horizontal ? 1 / w : 0,
        horizontal ? 0 : 1 / h,
      );
      this.drawPass(this.blurMat, output);
    };

    for (let i = 0; i < cfg.bloomIterations0; i++) {
      blur(b0A, b0B, true);
      blur(b0B, b0A, false);
    }

    let bloom1Strength = 0;
    if (cfg.bloomIterations1 > 0) {
      const downU = this.downMat.uniforms;
      downU.tDiffuse.value = b0A.texture;
      (downU.uTexel.value as THREE.Vector2).set(1 / b0A.width, 1 / b0A.height);
      this.drawPass(this.downMat, b1A);
      for (let i = 0; i < cfg.bloomIterations1; i++) {
        blur(b1A, b1B, true);
        blur(b1B, b1A, false);
      }
      bloom1Strength = cfg.bloom1Strength;
    }
    // Make sure uBloom1Strength is set before final pass.
    this.bloomStrengthForFinal = { one: bloom1Strength };
  }

  private bloomStrengthForFinal = { one: 0 };

  private readonly loop = (now: number): void => {
    if (!this.running || this.disposed || this.failed) return;
    this.raf = requestAnimationFrame(this.loop);
    try {
      this.tick(now);
    } catch (error) {
      this.fail(error);
    }
  };

  private tick(now: number): void {
    if (!this.sceneRT || !this.prevRT || !this.blendRT || !this.bloom0A || !this.bloom1A) return;
    const rawDt = this.lastFrameTime > 0 ? (now - this.lastFrameTime) / 1000 : 1 / 60;
    this.lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.activeElapsed += dt;
    this.simTime += dt * (this.reducedMotion ? 0.22 : 1.0);

    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    this.story.value += (this.story.input - this.story.value) * ease(this.reducedMotion ? 8 : 4.2);
    this.focus.value += (this.focus.input - this.focus.value) * ease(this.reducedMotion ? 9 : 4.8);
    const pointerRate = this.reducedMotion ? 8 : 3.0;
    this.mouse.value.x += (this.mouse.input.x - this.mouse.value.x) * ease(pointerRate);
    this.mouse.value.y += (this.mouse.input.y - this.mouse.value.y) * ease(pointerRate);

    this.updateCommonUniforms();

    // 1. Render current scene into the HDR scene buffer.
    const current = this.materials[this.currentId];
    this.drawScene(current.material, this.sceneRT);

    // 2. Optional lens transition: previous frame → current scene.
    let sceneTex: THREE.Texture = this.sceneRT.texture;
    let sourceW = this.width;
    let sourceH = this.height;
    if (this.transition.active) {
      const raw = clamp01((now - this.transition.start) / (this.transition.duration * 1000));
      const t = raw * raw * (3 - 2 * raw);
      const tu = this.transitionMat.uniforms;
      tu.tPrev.value = this.prevRT.texture;
      tu.tCurr.value = this.sceneRT.texture;
      tu.uProgress.value = t;
      tu.uAspect.value = this.width / this.height;
      tu.uTime.value = this.simTime;
      const target = TARGETS[this.currentId];
      (tu.uTint.value as THREE.Vector3).set(target.accentRgb[0], target.accentRgb[1], target.accentRgb[2]);
      this.drawPass(this.transitionMat, this.blendRT);
      sceneTex = this.blendRT.texture;
      if (raw >= 1) this.transition.active = false;
    }

    // 3. Bloom from the composited HDR source.
    this.drawBloom(sceneTex, sourceW, sourceH);

    // 4. Final filmic composite to screen.
    const cfg = TIERS[this.tier];
    const target = TARGETS[this.currentId];
    const fu = this.finalMat.uniforms;
    fu.tScene.value = sceneTex;
    fu.tBloom0.value = this.bloom0A.texture;
    fu.tBloom1.value = this.bloom1A.texture;
    fu.uTime.value = this.simTime;
    fu.uResolution.value.set(this.width, this.height);
    fu.uAspect.value = this.width / this.height;
    (fu.uFlareColor.value as THREE.Vector3).set(target.flare.color[0], target.flare.color[1], target.flare.color[2]);
    (fu.uFlarePos.value as THREE.Vector2).set(target.flare.x, 1 - target.flare.y);
    let flareStoryFade = 1;
    if (this.currentId === 'vesper') {
      const s = clamp01((this.story.value - 0.66) / (0.94 - 0.66));
      flareStoryFade = 0.04 + 0.96 * s * s * (3 - 2 * s);
    }
    fu.uFlareStrength.value = target.flare.strength * flareStoryFade * (this.reducedMotion ? 0.55 : 1);
    fu.uExposure.value = target.exposure * (this.reducedMotion ? 0.96 : 1);
    fu.uBloomStrength.value = cfg.bloomStrength * (this.reducedMotion ? 0.7 : 1);
    fu.uBloom1Strength.value = this.bloomStrengthForFinal.one * (this.reducedMotion ? 0.7 : 1);
    fu.uGrain.value = cfg.grain * (this.reducedMotion ? 0.3 : 1);
    fu.uCA.value = cfg.ca * (this.reducedMotion ? 0.35 : 1);
    fu.uVignette.value = cfg.vignette * (this.reducedMotion ? 0.72 : 1);
    fu.uDof.value = cfg.dof * (this.reducedMotion ? 0.35 : 1);

    const compact = this.cssWidth <= 820;
    const f = this.focus.value;
    const vo = fu.uViewOffset.value as THREE.Vector2;
    if (compact) {
      // On phones the dossier is a low bottom sheet: lift the subject into the
      // 50% band above it, with a slight push-in so the world stays hero-sized.
      fu.uFocusZoom.value = 1 + 0.06 * f;
      vo.set(0, -0.145 * f);
    } else {
      fu.uFocusZoom.value = 1 + 0.068 * f;
      vo.set(0.036 * f, 0);
    }

    this.drawPass(this.finalMat, null);

    // 5. Frame pacing / adaptive fallback.
    if (rawDt > 0 && rawDt < 0.5) {
      this.fps = this.fps > 0 ? this.fps * 0.9 + (1 / rawDt) * 0.1 : 1 / rawDt;
      if (this.activeElapsed > 2.2) {
        this.autoElapsed += rawDt;
        this.autoFrames += 1;
        if (this.autoElapsed >= 2.0) {
          const avgFps = this.autoFrames / this.autoElapsed;
          if (this.mode === 'auto' && now - this.lastTierChange > 1800) {
            if (avgFps < 42 && this.autoTier === 'high') {
              this.lastTierChange = now;
              this.setAutoTier('balanced');
            } else if (avgFps < 36 && this.autoTier === 'balanced') {
              this.lastTierChange = now;
              this.setAutoTier('performance');
            } else if (avgFps < 30 && this.autoTier === 'performance' && this.autoScale > 0.62) {
              this.lastTierChange = now;
              this.autoScale = Math.max(0.62, this.autoScale * 0.84);
              this.applyResolution();
              this.rebuildTargets();
              this.updateCommonUniforms();
              this.activeElapsed = 0;
            }
          }
          this.autoElapsed = 0;
          this.autoFrames = 0;
        }
      }
    }
    this.emitStats(false, now);
  }

  private emitStats(force: boolean, now = performance.now()): void {
    if (!this.opts.onStats) return;
    if (!force && now - this.lastStatsEmit < 480) return;
    this.lastStatsEmit = now;
    this.opts.onStats(this.getStats());
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    if (this.prewarmTimer) window.clearTimeout(this.prewarmTimer);
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
    this.abort.abort();
    this.disposeTargets();
    this.sceneRT = null;
    this.prevRT = null;
    this.blendRT = null;
    this.bloom0A = null;
    this.bloom0B = null;
    this.bloom1A = null;
    this.bloom1B = null;
    for (const id of TARGET_ORDER) this.materials[id].material.dispose();
    this.transitionMat.dispose();
    this.brightMat.dispose();
    this.downMat.dispose();
    this.blurMat.dispose();
    this.finalMat.dispose();
    this.fsGeometry.dispose();
    this.lawTexture.dispose();
    this.fsScene.clear();
    try {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    } catch {
      // Context may already be gone after a lost-context event.
    }
  }
}
