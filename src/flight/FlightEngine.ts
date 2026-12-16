import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FLIGHT_BODIES, getStar } from './system';
import { orbitPosition, orbitPoints } from './orbit';
import { createCometVisual, type CometVisual } from './cometVisual';
import type { FlightBody, FlightStats, FlightTelemetry, PlanetLook, RingLook } from './types';
import type { EffectiveQuality, QualityMode } from '../engine/types';
import { TARGETS } from '../data/targets';
import { blackholeLensFragment, blackholeLensVertex } from './blackholeLens';
import {
  createAtmosphereMaterial,
  createPlanetMaterial,
  createRingMaterial,
  createSkyMaterial,
  createStarMaterial,
  createCloudMaterial,
} from './worldShaders2';

export interface FlightEngineOptions {
  canvas: HTMLCanvasElement;
  hudCanvas: HTMLCanvasElement;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  onStats?: (stats: FlightStats) => void;
  onTelemetry?: (telemetry: FlightTelemetry) => void;
  onPick?: (id: string) => void;
  onNotice?: (message: string) => void;
  onLog?: (text: string, level?: 'info' | 'warn' | 'danger') => void;
  onPointerLockChange?: (locked: boolean) => void;
  onDestroyed?: (info: { cause: string; body?: string }) => void;
  onError?: (error: Error) => void;
  onContextLost?: () => void;
}

interface FlightTier {
  dprCap: number;
  maxPixels: number;
  bloom: number;
  grain: number;
  ca: number;
  vignette: number;
  samples: number;
}

const TIERS: Record<EffectiveQuality, FlightTier> = {
  high: { dprCap: 1.65, maxPixels: 2_400_000, bloom: 0.78, grain: 0.034, ca: 1.0, vignette: 0.42, samples: 4 },
  balanced: { dprCap: 1.25, maxPixels: 1_450_000, bloom: 0.62, grain: 0.026, ca: 0.8, vignette: 0.36, samples: 2 },
  performance: { dprCap: 0.9, maxPixels: 820_000, bloom: 0.0, grain: 0.02, ca: 0.5, vignette: 0.3, samples: 0 },
};

// World-fixed accretion-disk frame for the lensing pass (tilted so the arrival
// view shows the lensed upper/lower disk images at a cinematic inclination).
const BH_DISK_N = new THREE.Vector3(0.28, 0.90, 0.34).normalize();
const BH_DISK_U = new THREE.Vector3().crossVectors(BH_DISK_N, new THREE.Vector3(0, 0, 1)).normalize();
const BH_DISK_V = new THREE.Vector3().crossVectors(BH_DISK_N, BH_DISK_U).normalize();

interface DragState {
  id: number;
  lastX: number;
  lastY: number;
  startX: number;
  startY: number;
  moved: number;
  startedAt: number;
}

interface WarpState {
  start: number;
  duration: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromYaw: number;
  toYaw: number;
  yawDelta: number;
  fromPitch: number;
  toPitch: number;
  fromRoll: number;
  targetId: string;
  resolve: (ok: boolean) => void;
}

interface BodyRuntime {
  body: FlightBody;
  world: THREE.Vector3;
  group: THREE.Group | null;
  spin: THREE.Object3D | null;
  spinBase: number;
  spinSpeed: number;
  pulseSprite: THREE.Sprite | null;
  beamPivot: THREE.Object3D | null;
  pulseMats?: THREE.ShaderMaterial[];
  isBelt: boolean;
  accent: [number, number, number];
  accentHex: string;
}

const FLIGHT_FINAL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FLIGHT_FINAL_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uTime;
uniform float uAspect;
uniform float uWarp;
uniform float uGrain;
uniform float uCA;
uniform float uVignette;
uniform float uMotion;
uniform float uHorizon;
uniform float uWarpPunch;
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 acesFilm(vec3 color) {
  const mat3 ACESInput = mat3(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777
  );
  const mat3 ACESOutput = mat3(
     1.60475, -0.10208, -0.00327,
    -0.53108,  1.10813, -0.07276,
    -0.07367, -0.00605,  1.07602
  );
  color = ACESInput * color;
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  color = a / b;
  color = ACESOutput * color;
  return clamp(color, 0.0, 1.0);
}
float vnoiseW(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbmW(vec2 p) {
  float a = 0.5;
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    sum += a * vnoiseW(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return sum / 0.9375;
}
void main() {
  vec2 p = vUv - 0.5;
  float r = length(p * vec2(uAspect, 1.0));
  vec2 dir = normalize(p + vec2(0.00001));
  vec2 uv = vUv;
  vec3 col = vec3(0.0);

  if (uWarp > 0.002) {
    // CINEMATIC HYPERSPACE — lens zoom + 12-tap radial smear, a polar plasma
    // tunnel (layered filamentary streaks, clouds, rushing light rings), a hot
    // vanishing-point aperture with anamorphic flare, and an entry shock ring.
    vec2 cq = p * vec2(uAspect, 1.0);
    float rad = length(cq) + 0.00001;
    float ang = atan(cq.y, cq.x);
    // Build-up (overdrive charge) stays a subtle radial smear; the full
    // plasma tunnel only opens once the drive actually crosses into FTL.
    float wf = smoothstep(0.20, 0.70, uWarp);

    float we = uWarp * mix(0.30, 1.0, wf);
    float zoom = 1.0 - we * 0.16;
    vec2 zuv = 0.5 + p * zoom;
    float total = 0.0;
    for (int i = 0; i < 12; i++) {
      float f = float(i) / 11.0;
      float w = 1.0 - f * 0.78;
      vec2 off = dir * f * (0.012 + r * 0.22) * we;
      col += texture2D(tDiffuse, zuv - off).rgb * w;
      total += w;
    }
    col /= total;
    float caW = (0.0012 + rad * 0.0055) * we * uCA;
    col.r = mix(col.r, texture2D(tDiffuse, zuv - dir * caW * 1.5).r, 0.7);
    col.b = mix(col.b, texture2D(tDiffuse, zuv + dir * caW * 1.5).b, 0.7);
    // Blue-shift the incoming starlight (luminance-preserving) so the old
    // green nebula doesn't turn the whole warp field into a green screen.
    float wl = dot(col, vec3(0.24, 0.55, 0.21));
    vec3 wshift = vec3(wl * 0.70, wl * 0.95, wl * 1.85) + col * vec3(0.10, 0.11, 0.18);
    col = mix(col, wshift, wf * 0.92);

    // Polar tunnel: the flow is warped by a slow angular sway so it stays
    // organic instead of looking like a geometric sunburst.
    float a2 = ang + 0.22 * sin(uTime * 0.63 + rad * 8.0) * (0.35 + 0.65 * uWarp);
    float lr = log(rad + 0.08);
    // Periodic angular embedding: NEVER feed the raw atan() angle into noise.
    // A scalar angle has a branch cut at ±PI (the old horizontal seam) and a
    // mirror axis at 0 (the other half of the cut). cos/sin of integer
    // multiples are continuous and seam-free around the full turn.
    vec2 ac5 = vec2(cos(a2 * 5.0), sin(a2 * 5.0));
    vec2 ac13 = vec2(cos(a2 * 13.0), sin(a2 * 13.0));
    vec2 ac31 = vec2(cos(a2 * 31.0), sin(a2 * 31.0));
    float cloud = fbmW(ac5 * 1.55 + vec2(3.7, lr * 2.4 - uTime * (0.42 + 0.75 * uWarp)));
    float fil = fbmW(ac13 * 1.35 + vec2(9.1, lr * 6.0 - uTime * 2.3));
    float streak = pow(max(0.0, fil * 1.45 - 0.22), 2.0);
    float bolts = pow(max(0.0, fbmW(ac31 * 1.15 + vec2(17.0, lr * 2.0 - uTime * 5.0)) - 0.54) * 3.7, 3.0);
    float tunnel = smoothstep(0.38, 0.82, cloud) * (0.35 + 0.65 * smoothstep(0.08, 0.62, rad));
    float rings = pow(max(0.0, sin(lr * 11.0 + uTime * 3.8 + a2 * 2.0)), 10.0);
    vec3 cyanW = vec3(0.26, 0.50, 1.0);
    vec3 iceW = vec3(1.0, 0.86, 0.95);
    vec3 vioW = vec3(1.0, 0.30, 0.90);
    vec3 tunCol = mix(cyanW, vioW, 0.40 + 0.30 * sin(a2 * 3.0 + cloud * 5.0));
    col += tunCol * tunnel * wf * uWarp * (0.45 + 1.35 * cloud);
    col += iceW * streak * wf * uWarp * smoothstep(0.02, 0.22, rad) * 1.35;
    col += iceW * bolts * wf * smoothstep(0.1, 0.55, rad) * 1.7;
    col += cyanW * rings * wf * uWarp * smoothstep(0.12, 0.5, rad) * 0.18;

    // Sharp passing-star needles: crisp radial streaks cutting across the plasma.
    float sc1 = a2 * (44.0 / 6.283185307); // exactly 44 needles per turn → seamless
    float cf1 = fract(sc1) - 0.5;
    float hn1 = hash12(vec2(floor(sc1), 17.0));
    float needle1 = smoothstep(0.32, 0.0, abs(cf1)) * smoothstep(0.955, 1.0, hn1);
    needle1 *= 0.55 + 0.45 * sin(lr * 17.0 - uTime * 9.0 + hn1 * 20.0);
    col += iceW * needle1 * wf * smoothstep(0.08, 0.55, rad) * 1.9;
    float sc2 = a2 * (29.0 / 6.283185307) + 0.5; // 29 per turn; seam lands on needle zero
    float cf2 = fract(sc2) - 0.5;
    float hn2 = hash12(vec2(floor(sc2), 5.0));
    float needle2 = smoothstep(0.22, 0.0, abs(cf2)) * smoothstep(0.972, 1.0, hn2);
    needle2 *= 0.5 + 0.5 * sin(lr * 13.0 - uTime * 5.5 + hn2 * 24.0);
    col += vioW * needle2 * wf * smoothstep(0.06, 0.5, rad) * 1.5;

    // Vanishing point + thin anamorphic flare + warm reactor core.
    float ap = exp(-rad * rad * 30.0);
    col += iceW * ap * wf * uWarp * 1.35;
    // (removed the thin anamorphic horizontal flare: at warp it read as a
    // hard line bisecting the whole windshield)
    col += vec3(1.0, 0.6, 0.28) * exp(-rad * rad * 80.0) * wf * uWarp * 0.45;
    col *= 1.0 - smoothstep(0.36, 0.98, rad) * 0.42 * wf * uWarp;

    // Entry punch: white bloom + expanding shock ring.
    float punch = uWarpPunch;
    col += iceW * punch * (exp(-rad * rad * 9.0) * 0.8 + 0.22);
    float pr = abs(rad - (0.62 - 0.42 * punch));
    col += cyanW * punch * smoothstep(0.075, 0.0, pr) * 1.4;
  } else {
    col = texture2D(tDiffuse, uv).rgb;
  }

  // Gentle lateral chromatic aberration, always present at the edges.
  float caBase = (0.00045 + dot(p, p) * 0.0026) * uCA * (1.0 - 0.8 * uWarp);
  vec3 chroma;
  chroma.r = texture2D(tDiffuse, uv + dir * caBase).r;
  chroma.g = col.g;
  chroma.b = texture2D(tDiffuse, uv - dir * caBase).b;
  col = mix(col, chroma, 0.55);

  // Exposure + filmic shoulder.
  col *= 1.06;
  col = acesFilm(col);
  col = pow(col, vec3(1.0 / 2.2));
  // Final warp grade: push the high-energy field to azure/violet after
  // ACES (ACES lifts green in saturated blue HDR inputs → looked Matrix-green).
  if (uWarp > 0.002) {
    float wt = smoothstep(0.20, 0.70, uWarp);
    vec3 wtint = col * vec3(0.68, 0.84, 1.38);
    wtint = mix(wtint, vec3(dot(wtint, vec3(0.20, 0.50, 0.30))), 0.08);
    col = mix(col, wtint, wt * 0.88);
  }
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, 1.06);
  col = mix(col, col * vec3(0.96, 1.005, 1.035), (1.0 - smoothstep(0.0, 0.62, luma)) * 0.2);
  col = mix(col, col * vec3(1.03, 1.005, 0.96), smoothstep(0.55, 1.0, luma) * 0.22);
  col = clamp((col - 0.5) * 1.035 + 0.5, 0.0, 1.0);

  // Lens vignette + faint anamorphic top/bottom falloff.
  float vr = length(p * vec2(uAspect * 0.8, 1.0));
  float vig = smoothstep(0.38, 0.98, vr);
  col *= 1.0 - vig * uVignette;

  // 24fps film grain.
  float gt = floor(uTime * 24.0);
  float gr = hash12(gl_FragCoord.xy + vec2(gt * 17.13, gt * 7.71));
  float gr2 = hash12(gl_FragCoord.xy * 0.5 + vec2(gt * 3.17, 13.3));
  col += (gr * 0.65 + gr2 * 0.35 - 0.5) * uGrain * (0.65 + 0.35 * (1.0 - luma)) * uMotion;

  // Event-horizon capture: the frame reddens and closes in toward the singularity.
  float cap = smoothstep(0.0, 1.0, uHorizon);
  float hdist = length(p * vec2(uAspect, 1.0));
  col = mix(col, col * vec3(0.38, 0.1, 0.06), cap * 0.86);
  col *= 1.0 - cap * smoothstep(0.08, 0.68, hdist) * 0.84;
  col += vec3(0.38, 0.06, 0.02) * cap * smoothstep(0.3, 0.7, hdist) * 0.3;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const PULSAR_BEAM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PULSAR_BEAM_FRAG = /* glsl */ `
uniform float uTime;
uniform float uPulse;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float across = abs(vUv.x - 0.5) * 2.0;
  float core = pow(max(0.0, 1.0 - across), 5.2);
  float halo = pow(max(0.0, 1.0 - across), 1.7) * 0.26;
  float along = smoothstep(0.0, 0.025, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
  float ripple = 0.62 + 0.38 * sin(vUv.y * 68.0 - uTime * 17.0 + vUv.x * 7.0);
  float pulse = 0.52 + 0.48 * uPulse;
  vec3 col = uColor * (0.5 + core * 2.6);
  float alpha = (core * 0.7 + halo) * along * ripple * pulse;
  gl_FragColor = vec4(col, alpha);
}
`;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function accentForBody(body: FlightBody): { rgb: [number, number, number]; hex: string } {
  if (body.featuredTargetId) {
    const t = TARGETS[body.featuredTargetId];
    return { rgb: t.accentRgb, hex: t.accent };
  }
  const fallback: [number, number, number] = [233, 179, 125];
  return { rgb: fallback, hex: '#e9b37d' };
}

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.15, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.3)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.07)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function formatDist(d: number): string {
  if (d >= 10000) return (d / 1000).toFixed(0) + 'k';
  if (d >= 1000) return (d / 1000).toFixed(2) + 'k';
  return Math.max(0, Math.round(d)).toString();
}

/**
 * First-person flight engine for the Zhulong system.
 * One WebGL2 context, one real 3D scene (procedural planets, rings, sky, belt),
 * an HDR bloom + ACES film chain, 6-DOF-ish arcade flight controls, warp and a
 * lightweight 2D instrument overlay for target brackets / reticles.
 */
export class FlightEngine {
  private readonly opts: FlightEngineOptions;
  private readonly canvas: HTMLCanvasElement;
  private readonly hudCanvas: HTMLCanvasElement;
  private readonly hudCtx: CanvasRenderingContext2D | null;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly finalPass: ShaderPass;
  private readonly lensPass: ShaderPass;
  private readonly skyCubeRT: THREE.WebGLCubeRenderTarget;
  private readonly skyCubeCam: THREE.CubeCamera;
  private readonly skyCubeScene = new THREE.Scene();
  private readonly abort = new AbortController();
  private readonly glowTex: THREE.CanvasTexture;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly sky: THREE.Mesh;
  private readonly timeMats: THREE.ShaderMaterial[] = [];
  private readonly sunMats: THREE.ShaderMaterial[] = [];
  private readonly bodies: BodyRuntime[] = [];
  private readonly beltPivot = new THREE.Group();
  private readonly starWorld = new THREE.Vector3();

  private readonly shipPos = new THREE.Vector3(0, 40, 40);
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private throttle = 0;
  private speed = 0;
  private enginePower = 0;
  private boost = 0;
  private boostCharge = 0;
  private ftl = 0;
  private fuel = 100;
  private heat = 0;
  private hull = 100;
  private yawRate = 0;
  private pitchRate = 0;
  private rollRate = 0;
  private mouseYawRate = 0;
  private mousePitchRate = 0;
  private destroyed = false;
  private destroyTimer = 0;
  private deathAnnounced = false;
  private deathCause = '';
  private deathBody = '';
  private hazardStar = false;
  private hazardPulsar = false;
  private hazardTide = false;
  private readonly gravityVel = new THREE.Vector3();
  private readonly gravityAcc = new THREE.Vector3();
  private gravityStrength = 0;
  private gravityBodyId: string | null = null;
  private aimedId: string | null = null;
  private ftlAnnounced = false;
  private ftlPunch = 0;
  private scoopBodyId: string | null = null;
  private gravityLoggedId: string | null = null;
  private synthAnnounced = false;
  private captured = false;
  private captureTimer = 0;
  private captureBody: BodyRuntime | null = null;
  private impactCooldown = 0;
  private shake = 0;
  private pointerLocked = false;
  private pointerLockRetryAt = 0;
  private pointerLockNoticeAt = 0;
  private time = 0;
  private fovBase = 62;
  private zoom = 0;
  private warpAmount = 0;
  private warping = false;
  private warpState: WarpState | null = null;
  private selectedId: string | null = 'vesper';
  private inputEnabled = true;
  private hudVisible = true;
  private reducedMotion: boolean;
  private readonly keys = new Set<string>();
  private readonly pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  private drag: DragState | null = null;
  private touchThrottle = 0;
  private touchBoost = false;
  private noticeCooldown = 0;

  private mode: QualityMode;
  private tier: EffectiveQuality;
  private autoTier: EffectiveQuality;
  private autoScale = 1;
  private activeElapsed = 0;
  private autoClock = 0;
  private autoFrames = 0;
  private lastTierChange = 0;
  private fps = 60;
  private lastStatsAt = 0;
  private telemetryClock = 0;
  private telemetryVersion = 0;
  private statsClock = 0;
  private cometVisual: CometVisual | null = null;
  private cometRuntime: BodyRuntime | null = null;

  private cssW = 1;
  private cssH = 1;
  private width = 1;
  private height = 1;
  private pixelRatio = 1;
  private hudDpr = 1;
  private resizeTimer = 0;
  private warmTimer = 0;

  private running = false;
  private disposed = false;
  private failed = false;
  private warmed = false;
  private raf = 0;
  private lastFrame = 0;

  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();

  constructor(options: FlightEngineOptions) {
    this.opts = options;
    this.canvas = options.canvas;
    this.hudCanvas = options.hudCanvas;
    this.hudCtx = this.hudCanvas.getContext('2d');
    this.reducedMotion = options.reducedMotion;
    this.mode = options.qualityMode;
    const startW = window.innerWidth || 1440;
    const lowMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    this.autoTier = startW <= 820 || (typeof lowMemory === 'number' && lowMemory <= 4) ? 'balanced' : 'high';
    this.tier = this.mode === 'auto' ? this.autoTier : this.mode;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setClearColor(0x020406, 1);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.debug.checkShaderErrors = true;
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const v = gl.getShaderInfoLog(vs) || '';
      const f = gl.getShaderInfoLog(fs) || '';
      const p = gl.getProgramInfoLog(program) || '';
      this.fail(new Error('GLSL compile error: ' + [v, f, p].filter(Boolean).join(' | ').slice(0, 1400)));
    };
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|software/i.test(gpuName) && this.mode === 'auto') {
      this.tier = 'performance';
      this.autoTier = 'performance';
    }

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.5, 60000);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.glowTex = glowTexture();

    // --- sky ---
    this.skyMat = createSkyMaterial();
    this.skyMat.side = THREE.BackSide;
    this.skyMat.depthWrite = false;
    this.skyMat.depthTest = false;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.skyMat);
    this.sky.scale.setScalar(40000);
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    this.trackMat(this.skyMat);

    // --- star field / asteroid belt lighting ---
    const starBody = getStar() ?? FLIGHT_BODIES[0];
    this.starWorld.set(starBody.position[0], starBody.position[1], starBody.position[2]);
    const light = new THREE.DirectionalLight(0xffe0bb, 2.1);
    light.position.copy(this.starWorld);
    this.scene.add(light);
    this.scene.add(new THREE.AmbientLight(0x36414f, 0.8));

    // --- bodies ---
    for (const b of FLIGHT_BODIES) {
      const pos = new THREE.Vector3(b.position[0], b.position[1], b.position[2]);
      const accent = accentForBody(b);
      if (b.kind === 'belt' || b.kind === 'comet' || b.kind === 'blackhole') {
        this.bodies.push({ body: b, world: pos, group: null, spin: null, spinBase: 0, spinSpeed: 0, pulseSprite: null, beamPivot: null, isBelt: b.kind === 'belt', accent: accent.rgb, accentHex: accent.hex });
        continue;
      }
      const created = this.createBody(b, pos, accent.rgb);
      this.bodies.push({ body: b, world: pos, ...created, isBelt: false, accent: accent.rgb, accentHex: accent.hex });
    }
    this.buildBelt();
    this.buildCometOrbitTrail();
    this.cometRuntime = this.bodies.find((b) => b.body.kind === 'comet') ?? null;
    if (this.cometRuntime) {
      this.cometVisual = createCometVisual(this.cometRuntime.body.radius);
      this.scene.add(this.cometVisual.group);
      this.cometVisual.update(0, this.cometRuntime.world, this.starWorld, this.camera);
    }

    // --- near-field dust (speed / parallax cue) ---
    this.buildDust();

    // --- post chain ---
    const compact = (window.innerWidth || 1440) <= 820;
    const hdrOK = this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float');
    this.skyCubeRT = new THREE.WebGLCubeRenderTarget(192, {
      type: hdrOK ? THREE.HalfFloatType : THREE.UnsignedByteType,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.skyCubeCam = new THREE.CubeCamera(0.1, 100000, this.skyCubeRT);
    const skyClone = new THREE.Mesh(this.sky.geometry, this.skyMat);
    skyClone.scale.setScalar(40000);
    skyClone.frustumCulled = false;
    skyClone.renderOrder = -100;
    this.skyCubeScene.add(skyClone);
    const rt = new THREE.WebGLRenderTarget(2, 2, {
      type: hdrOK ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      samples: compact ? 0 : Math.max(0, TIERS[this.tier].samples),
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.lensPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uSkyCube: { value: null },
        uTime: { value: 0 },
        uQuality: { value: 1 },
        uMotion: { value: 1 },
        uAspect: { value: 1 },
        uCamPos: { value: new THREE.Vector3() },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
        uTanHalf: { value: 0.6 },
        uBH: { value: new THREE.Vector3() },
        uRs: { value: 28 },
        uDiskU: { value: BH_DISK_U.clone() },
        uDiskV: { value: BH_DISK_V.clone() },
        uDiskN: { value: BH_DISK_N.clone() },
        uLensGain: { value: 1.0 },
      },
      vertexShader: blackholeLensVertex,
      fragmentShader: blackholeLensFragment,
    });
    this.lensPass.material.toneMapped = false;
    this.composer.addPass(this.lensPass);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(2, 2), TIERS[this.tier].bloom, 0.62, 0.64);
    this.bloomPass.enabled = TIERS[this.tier].bloom > 0.01;
    this.composer.addPass(this.bloomPass);
    this.finalPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uAspect: { value: 1 },
        uWarp: { value: 0 },
        uGrain: { value: 0.03 },
        uCA: { value: 1 },
        uVignette: { value: 0.4 },
        uMotion: { value: 1 },
        uHorizon: { value: 0 },
        uWarpPunch: { value: 0 },
      },
      vertexShader: FLIGHT_FINAL_VERT,
      fragmentShader: FLIGHT_FINAL_FRAG,
    });
    this.finalPass.material.toneMapped = false;
    this.composer.addPass(this.finalPass);

    // --- events ---
    window.addEventListener('resize', this.onResize, { signal: this.abort.signal, passive: true });
    window.addEventListener('orientationchange', this.onResize, { signal: this.abort.signal, passive: true });
    window.addEventListener('keydown', this.onKeyDown, { signal: this.abort.signal });
    window.addEventListener('keyup', this.onKeyUp, { signal: this.abort.signal });
    window.addEventListener('blur', this.onBlur, { signal: this.abort.signal });
    this.canvas.addEventListener('pointerdown', this.onPointerDown, { signal: this.abort.signal });
    this.canvas.addEventListener('pointermove', this.onPointerMove, { signal: this.abort.signal });
    this.canvas.addEventListener('pointerup', this.onPointerUp, { signal: this.abort.signal });
    this.canvas.addEventListener('pointercancel', this.onPointerUp, { signal: this.abort.signal });
    this.canvas.addEventListener('pointerlockchange', this.onPointerLockChange, { signal: this.abort.signal });
    this.canvas.addEventListener('pointerlockerror', this.onPointerLockError, { signal: this.abort.signal });
    // Pointer lock events fire on the document, not the canvas.
    document.addEventListener('pointerlockchange', this.onPointerLockChange, { signal: this.abort.signal });
    document.addEventListener('pointerlockerror', this.onPointerLockError, { signal: this.abort.signal });
    this.canvas.addEventListener('wheel', this.onWheel, { signal: this.abort.signal, passive: false });
    window.addEventListener('pointermove', this.onWindowPointer, { signal: this.abort.signal, passive: true });
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, { signal: this.abort.signal });
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, { signal: this.abort.signal });

    this.resizeNow(true);
    // Warm up while the prologue still covers the canvas; if the visitor skipped
    // the prologue, the first live frame does this compile work.
    this.warmTimer = window.setTimeout(() => {
      this.warmTimer = 0;
      this.warm();
    }, 1100);
    this.emitTelemetry(true);
  }

  // ------------------------------------------------------------------ setup
  private trackMat(mat: THREE.ShaderMaterial, sunDir?: THREE.Vector3): void {
    if (mat.uniforms.uTime) this.timeMats.push(mat);
    if (sunDir && mat.uniforms.uSunDir) {
      (mat.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir);
      this.sunMats.push(mat);
    }
  }

  private addGlow(group: THREE.Group, size: number, color: string, opacity: number, yOffset = 0): THREE.Sprite {
    const mat = new THREE.SpriteMaterial({ map: this.glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(size, size, 1);
    sprite.position.set(0, yOffset, 0);
    group.add(sprite);
    return sprite;
  }

  private createBody(
    b: FlightBody,
    pos: THREE.Vector3,
    _accent: [number, number, number],
  ): { group: THREE.Group; spin: THREE.Object3D | null; spinBase: number; spinSpeed: number; pulseSprite: THREE.Sprite | null; beamPivot: THREE.Object3D | null; pulseMats?: THREE.ShaderMaterial[] } {
    const group = new THREE.Group();
    group.position.copy(pos);
    this.scene.add(group);
    const star = getStar();
    const sunWorld = star ? new THREE.Vector3(star.position[0], star.position[1], star.position[2]) : new THREE.Vector3(0, 0, 0);
    const sunDir = sunWorld.clone().sub(pos).normalize();
    const look: PlanetLook = b.look;

    if (b.kind === 'pulsar') {
      const r = Math.max(4, b.radius * 0.5);
      const coreMat = createStarMaterial(look);
      this.trackMat(coreMat);
      const core = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), coreMat);
      group.add(core);
      // Two crossed additive jet sheets per polarity, animated ripple/pulse,
      // plus tilted magnetosphere rings — a bit closer to a real pulsar portrait.
      const pulse = this.addGlow(group, r * 8.5, '#c6dcff', 0.62);
      this.addGlow(group, r * 21, '#6f90ff', 0.13);
      const beamPivot = new THREE.Group();
      const beamLen = r * 30;
      const beamGeo = new THREE.PlaneGeometry(r * 5.6, beamLen);
      beamGeo.translate(0, beamLen * 0.5, 0);
      const beamMat = new THREE.ShaderMaterial({
        vertexShader: PULSAR_BEAM_VERT,
        fragmentShader: PULSAR_BEAM_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uPulse: { value: 0.5 },
          uColor: { value: new THREE.Color('#a9c8ff') },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      this.trackMat(beamMat);
      for (const sign of [1, -1]) {
        for (const yaw of [0, Math.PI / 2]) {
          const plane = new THREE.Mesh(beamGeo, beamMat);
          plane.rotation.set(0, yaw, sign === 1 ? 0 : Math.PI);
          plane.renderOrder = 2;
          beamPivot.add(plane);
        }
      }
      beamPivot.rotation.set(0.52, 0, 0.34);
      group.add(beamPivot);
      const ringMatA = new THREE.MeshBasicMaterial({ color: 0x8cc9ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const ringMatB = new THREE.MeshBasicMaterial({ color: 0x5d84ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(r * 3.4, 0.42, 8, 96), ringMatA);
      ringA.rotation.set(1.02, 0.2, 0.28);
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(r * 6.2, 0.3, 8, 96), ringMatB);
      ringB.rotation.set(0.78, 0.5, 0.42);
      group.add(ringA, ringB);
      return { group, spin: null, spinBase: 0, spinSpeed: 0, pulseSprite: pulse, beamPivot, pulseMats: [beamMat] };
    }

    if (b.kind === 'star') {
      const mat = createStarMaterial(look);
      this.trackMat(mat);
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(b.radius, 96, 64), mat);
      group.add(mesh);
      this.addGlow(group, b.radius * 4.2, look.colorA, 0.42);
      this.addGlow(group, b.radius * 10.5, look.colorB, 0.17);
      return { group, spin: mesh, spinBase: 0, spinSpeed: 0.02, pulseSprite: null, beamPivot: null };
    }

    // --- ordinary world: planet + atmosphere + optional rings ---
    const spin = new THREE.Group();
    spin.rotation.z = 0.06 + (look.seed % 100) / 100 * 0.32;
    group.add(spin);
    const mat = createPlanetMaterial(look);
    this.trackMat(mat, sunDir);
    const geo = new THREE.SphereGeometry(b.radius, 96, 64);
    const mesh = new THREE.Mesh(geo, mat);
    spin.add(mesh);
    if ((look.cloud ?? 0) > 0.01) {
      // Separate sunlit cloud shell (swirls, storm eyes, soft edges). Draw it
      // before rings / atmosphere so the near-side ring sits on top of clouds.
      const cloudMat = createCloudMaterial(look);
      cloudMat.uniforms.uPlanetRadius.value = 1 / 1.02;
      cloudMat.transparent = true;
      cloudMat.depthWrite = false;
      this.trackMat(cloudMat, sunDir);
      const clouds = new THREE.Mesh(new THREE.SphereGeometry(b.radius * 1.02, 88, 60), cloudMat);
      clouds.renderOrder = -1;
      spin.add(clouds);
    }
    if ((look.atmosphereStrength ?? 0) > 0.01) {
      const atmMat = createAtmosphereMaterial(look);
      atmMat.uniforms.uPlanetRadius.value = 1 / 1.045;
      atmMat.side = THREE.BackSide;
      atmMat.transparent = true;
      atmMat.depthWrite = false;
      atmMat.blending = THREE.AdditiveBlending;
      this.trackMat(atmMat, sunDir);
      const atm = new THREE.Mesh(new THREE.SphereGeometry(b.radius * 1.045, 64, 40), atmMat);
      atm.renderOrder = 1;
      group.add(atm);
    }
    if (look.rings) {
      const ring = look.rings as RingLook;
      const ringMat = createRingMaterial(ring);
      ringMat.uniforms.uPlanetRadius.value = b.radius;
      ringMat.side = THREE.DoubleSide;
      ringMat.transparent = true;
      ringMat.depthWrite = false;
      this.trackMat(ringMat, sunDir);
      const ringMesh = new THREE.Mesh(new THREE.RingGeometry(b.radius * ring.inner, b.radius * ring.outer, 192, 16), ringMat);
      const ringPivot = new THREE.Group();
      ringPivot.rotation.set(-Math.PI / 2 + 0.24, 0.1, ring.tilt);
      ringPivot.add(ringMesh);
      group.add(ringPivot);
    }
    return { group, spin, spinBase: (look.seed % 37) * 0.17, spinSpeed: 0.018 + ((look.seed % 11) * 0.004), pulseSprite: null, beamPivot: null };
  }

  private buildCometOrbitTrail(): void {
    const cb = FLIGHT_BODIES.find((b) => b.orbit);
    if (!cb?.orbit) return;
    const pts = orbitPoints(cb.orbit, 256).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0x8ed6ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending });
    const line = new THREE.LineLoop(geo, mat);
    line.renderOrder = 1;
    this.scene.add(line);
  }

  private buildBelt(): void {
    const beltBody = FLIGHT_BODIES.find((b) => b.kind === 'belt');
    if (!beltBody) return;
    const band = beltBody.belt ?? { inner: 330, outer: 440 };
    const count = window.innerWidth <= 820 ? 360 : 760;
    const rnd = mulberry32(9137);
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xb8aa92, roughness: 0.92, metalness: 0.08, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const ang = rnd() * Math.PI * 2;
      const rr = band.inner + rnd() * (band.outer - band.inner);
      const x = Math.cos(ang) * rr;
      const z = Math.sin(ang) * rr;
      const y = (rnd() - 0.5) * 18 + Math.sin(ang * 3.0) * 5;
      dummy.position.set(x, y, z);
      const s = 0.35 + Math.pow(rnd(), 2.2) * 2.7;
      dummy.scale.set(s * (0.7 + rnd() * 0.7), s * (0.6 + rnd() * 0.6), s * (0.7 + rnd() * 0.6));
      dummy.rotation.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.09 + rnd() * 0.05, 0.14 + rnd() * 0.18, 0.36 + rnd() * 0.3);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.beltPivot.position.copy(this.starWorld);
    this.beltPivot.add(mesh);
    this.scene.add(this.beltPivot);
  }

  private buildDust(): void {
    const count = window.innerWidth <= 820 ? 420 : 850;
    const rnd = mulberry32(4411);
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const r = 450 + Math.pow(rnd(), 0.6) * 2100;
      const s = Math.sqrt(1 - u * u);
      arr[i * 3] = Math.cos(a) * s * r;
      arr[i * 3 + 1] = u * r * 0.6 + 20;
      arr[i * 3 + 2] = Math.sin(a) * s * r - 400;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe6edff, size: 2.3, sizeAttenuation: true, transparent: true, opacity: 0.7,
      depthWrite: false, blending: THREE.AdditiveBlending, map: this.glowTex, alphaTest: 0.015,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
  }

  // ------------------------------------------------------------------ public API
  getStats(): FlightStats {
    return {
      fps: Math.round(this.fps),
      mode: this.mode,
      quality: this.tier,
      renderScale: Number(this.pixelRatio.toFixed(2)),
      width: this.width,
      height: this.height,
      hdr: this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float'),
    };
  }

  isReady(): boolean { return this.warmed; }
  isWarping(): boolean { return this.warping; }

  setSelected(id: string | null): void {
    this.selectedId = id;
  }

  setHudVisible(visible: boolean): void {
    this.hudVisible = visible;
    if (!visible && this.hudCtx) this.hudCtx.clearRect(0, 0, this.cssW, this.cssH);
  }

  setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.touchThrottle = 0;
      this.touchBoost = false;
      this.drag = null;
      this.mouseYawRate = 0;
      this.mousePitchRate = 0;
      if (this.pointerLocked && document.pointerLockElement === this.canvas) {
        try { document.exitPointerLock(); } catch { /* ignore */ }
      }
    }
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) { this.pointer.tx = 0; this.pointer.ty = 0; }
    this.applyPostUniforms();
  }

  setQualityMode(mode: QualityMode): void {
    if (this.disposed || this.failed) return;
    this.mode = mode;
    this.autoScale = 1;
    this.autoTier = this.autoTierDefault();
    this.tier = mode === 'auto' ? this.autoTier : mode;
    this.lastTierChange = performance.now();
    this.applyResolution();
    this.applyBloom();
    this.emitStats(true);
  }

  private autoTierDefault(): EffectiveQuality {
    const lowMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    return window.innerWidth <= 820 || (typeof lowMemory === 'number' && lowMemory <= 4) ? 'balanced' : 'high';
  }

  setThrottleHold(dir: number): void {
    this.touchThrottle = clamp(dir, -1, 1);
  }

  setBoostHold(active: boolean): void {
    this.touchBoost = active;
  }

  brake(): void {
    this.throttle = 0;
    this.enginePower = 0;
    this.speed *= 0.16;
    this.yawRate *= 0.3;
    this.pitchRate *= 0.3;
    this.rollRate *= 0.3;
  }

  /** Called when a scan/settings overlay closes: hold station instead of drifting
   *  blind at the throttle the pilot left behind. */
  settle(): void {
    if (this.warping) return;
    this.throttle = 0;
    this.enginePower = 0;
    this.speed = 0;
    this.boost = 0;
    this.yawRate = 0;
    this.pitchRate = 0;
    this.rollRate = 0;
    this.mouseYawRate = 0;
    this.mousePitchRate = 0;
  }

  warpTo(id: string): Promise<boolean> {
    if (this.disposed || this.failed) return Promise.resolve(false);
    if (this.warping) return Promise.resolve(false);
    const rt = this.bodies.find((b) => b.body.id === id);
    if (!rt) return Promise.resolve(false);
    if (this.fuel < 6) {
      this.opts.onNotice?.('跃迁燃料不足 — 等待回充');
      return Promise.resolve(false);
    }
    const warpDuration = this.reducedMotion ? 0.7 : 2.25;
    const target = rt.world.clone();
    if (rt.body.orbit) {
      const pred = orbitPosition(rt.body.orbit, this.time + warpDuration);
      target.set(pred.x, pred.y, pred.z);
    }
    const stationDist = rt.body.kind === 'blackhole'
      ? Math.max(rt.body.radius * 7.8, 440)
      : Math.max(rt.body.radius * 3.9 + 66, 125);
    let dest: THREE.Vector3;
    if (rt.body.orbit) {
      // Side-on interception of a moving comet: predict where it will be at
      // arrival and place the ship perpendicular to the sun line so both
      // tails (ion / dust) read in profile.
      const rel = target.clone().sub(this.starWorld).normalize();
      const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), rel).normalize();
      dest = target.clone().addScaledVector(side, 220).addScaledVector(rel, 42).add(new THREE.Vector3(0, 24, 0));
    } else if (rt.body.kind === 'belt') {
      dest = target.clone().add(new THREE.Vector3(-60, 26, 100));
    } else if (rt.body.kind === 'star') {
      dest = target.clone().add(new THREE.Vector3(-0.35, 0.2, 1).normalize().multiplyScalar(Math.max(rt.body.radius * 6.6, 980)));
    } else {
      // Arrival point: prefer the sunward side so the world is lit, but swing
      // around the star when that would drop us inside its collision shell
      // (VESPER and AURELIA orbit close enough that the naive point fails).
      const sunward = target.clone().sub(this.starWorld);
      if (sunward.lengthSq() < 1) sunward.set(0, 0, 1);
      sunward.normalize();
      const base = Math.atan2(-sunward.x, -sunward.z);
      const angles = [0, 0.85, -0.85, 1.25, -1.25, 1.7, -1.7, 2.2, -2.2, Math.PI];
      const starClear = (getStar()?.radius ?? 64) * 1.42 + 4 + 38;
      let best: { pos: THREE.Vector3; score: number } | null = null;
      for (const a of angles) {
        const ang = base + a;
        const p = target.clone().add(new THREE.Vector3(Math.sin(ang) * stationDist, 0, Math.cos(ang) * stationDist));
        p.y += rt.body.radius * (rt.body.kind === 'blackhole' ? 1.45 : 0.55);
        let minClear = p.distanceTo(this.starWorld) - starClear;
        for (const other of this.bodies) {
          if (other.body.id === id || other.isBelt) continue;
          minClear = Math.min(minClear, p.distanceTo(other.world) - (other.body.radius * 1.55 + 20));
        }
        if (!best || minClear > best.score) best = { pos: p, score: minClear };
        if (minClear >= 0) { best = { pos: p, score: minClear }; break; }
      }
      dest = best ? best.pos : target.clone().add(new THREE.Vector3(0, rt.body.radius * 2.2, -stationDist));
    }
    const look = target.clone().sub(dest).normalize();
    const toYaw = Math.atan2(-look.x, -look.z);
    const toPitch = Math.asin(clamp(look.y, -0.98, 0.98));
    const yawDelta = Math.atan2(Math.sin(toYaw - this.yaw), Math.cos(toYaw - this.yaw));
    const duration = warpDuration;
    this.fuel = Math.max(0, this.fuel - 6);
    this.warping = true;
    this.throttle = 0;
    this.zoom = 0;
    this.enginePower = 0;
    this.speed = 0;
    this.boost = 0;
    this.boostCharge = 0;
    this.ftl = 0;
    this.yawRate = 0;
    this.pitchRate = 0;
    this.rollRate = 0;
    this.mouseYawRate = 0;
    this.mousePitchRate = 0;
    this.ftlAnnounced = false;
    this.gravityVel.set(0, 0, 0);
    this.captured = false;
    this.captureTimer = 0;
    this.captureBody = null;
    this.impactCooldown = 1.4;
    this.opts.onLog?.('跃迁引擎点火 →「' + rt.body.name + ' ' + rt.body.en + '」', 'warn');
    this.keys.clear();
    return new Promise<boolean>((resolve) => {
      this.warpState = {
        start: performance.now(),
        duration,
        fromPos: this.shipPos.clone(),
        toPos: dest,
        fromYaw: this.yaw,
        toYaw,
        yawDelta,
        fromPitch: this.pitch,
        toPitch,
        fromRoll: this.roll,
        targetId: id,
        resolve,
      };
    });
  }

  start(): void {
    if (this.disposed || this.failed || this.running) return;
    this.running = true;
    this.lastFrame = 0;
    this.activeElapsed = 0;
    this.autoClock = 0;
    this.autoFrames = 0;
    this.raf = requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.lastFrame = 0;
    this.keys.clear();
    this.touchThrottle = 0;
    this.touchBoost = false;
    this.drag = null;
  }

  warm(): void {
    if (this.warmed || this.disposed || this.failed) return;
    this.warmed = true;
    try {
      this.renderer.compile(this.scene, this.camera);
      this.simulate(0.001);
      this.draw();
    } catch (error) {
      this.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.abort.abort();
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
    if (this.warmTimer) window.clearTimeout(this.warmTimer);
    if (this.warpState) {
      const w = this.warpState;
      this.warpState = null;
      w.resolve(false);
    }
    const mats = new Set<THREE.Material>();
    const geos = new Set<THREE.BufferGeometry>();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) geos.add(mesh.geometry);
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => mats.add(x));
      else if (m) mats.add(m);
    });
    mats.forEach((m) => m.dispose());
    geos.forEach((g) => g.dispose());
    this.glowTex.dispose();
    this.composer.dispose();
    try { this.cometVisual?.dispose(); } catch { /* ignore */ }
    this.cometVisual = null;
    this.cometRuntime = null;
    this.scene.clear();
    try {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    } catch { /* context may already be lost */ }
  }

  // ------------------------------------------------------------------ sizing / quality
  private readonly onResize = (): void => {
    if (this.disposed) return;
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => { this.resizeTimer = 0; this.resizeNow(false); }, 110);
  };

  private resizeNow(initial: boolean): void {
    const w = window.innerWidth || 1440;
    const h = window.innerHeight || 900;
    if (!initial && w === this.cssW && h === this.cssH) return;
    this.cssW = w;
    this.cssH = h;
    this.fovBase = w <= 820 ? 76 : 62;
    this.hudDpr = Math.min(2, window.devicePixelRatio || 1);
    this.hudCanvas.width = Math.round(w * this.hudDpr);
    this.hudCanvas.height = Math.round(h * this.hudDpr);
    this.applyResolution();
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.applyPostUniforms();
    this.activeElapsed = 0;
    this.autoClock = 0;
    this.autoFrames = 0;
  }

  private applyResolution(): void {
    const cfg = TIERS[this.tier];
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const capDpr = Math.min(dpr, cfg.dprCap);
    const areaScale = Math.sqrt(cfg.maxPixels / Math.max(1, this.cssW * this.cssH * capDpr * capDpr));
    const scale = Math.max(0.45, Math.min(1, areaScale)) * this.autoScale;
    this.pixelRatio = Math.max(0.35, capDpr * scale);
    this.width = Math.max(2, Math.round(this.cssW * this.pixelRatio));
    this.height = Math.max(2, Math.round(this.cssH * this.pixelRatio));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    if (this.finalPass) {
      (this.finalPass.uniforms.uAspect.value as number) = this.width / this.height;
    }
  }

  private applyBloom(): void {
    const cfg = TIERS[this.tier];
    this.bloomPass.enabled = cfg.bloom > 0.01;
    this.bloomPass.strength = cfg.bloom;
    this.applyPostUniforms();
  }

  private applyPostUniforms(): void {
    const cfg = TIERS[this.tier];
    const u = this.finalPass.uniforms;
    u.uGrain.value = cfg.grain * (this.reducedMotion ? 0.3 : 1);
    u.uCA.value = cfg.ca * (this.reducedMotion ? 0.35 : 1);
    u.uVignette.value = cfg.vignette * (this.reducedMotion ? 0.72 : 1);
    u.uMotion.value = this.reducedMotion ? 0.25 : 1;
  }

  // ------------------------------------------------------------------ input
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.inputEnabled || this.disposed) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    const interactive = target?.closest('button, a, input, textarea, select, [role="button"]');
    const code = event.code;
    if (interactive && (code === 'Space' || code === 'Enter')) return;
    const flightCodes = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyZ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']);
    if (!flightCodes.has(code)) return;
    event.preventDefault();
    this.keys.add(code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.touchThrottle = 0;
    this.touchBoost = false;
    this.drag = null;
  };

  private readonly onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.canvas;
    if (locked === this.pointerLocked) return;
    this.pointerLocked = locked;
    this.canvas.style.cursor = locked ? 'none' : 'grab';
    if (locked) {
      this.pointerLockRetryAt = 0;
      this.drag = null;
      this.pointer.tx = 0;
      this.pointer.ty = 0;
      this.opts.onLog?.('鼠标已接管驾驶 · 沉浸模式（Esc 释放）', 'info');
    }
    this.opts.onPointerLockChange?.(locked);
  };

  private readonly onPointerLockError = (): void => {
    this.pointerLocked = false;
    this.canvas.style.cursor = 'grab';
    // Browsers briefly reject a new pointer-lock request right after the user
    // exits with Esc. Treat this as a transient cooldown, never as a permanent
    // failure: after ~1s another click on the canvas must successfully re-lock.
    this.pointerLockRetryAt = performance.now() + 1100;
    if (performance.now() - this.pointerLockNoticeAt > 900) {
      this.pointerLockNoticeAt = performance.now();
      this.opts.onNotice?.('鼠标接管尚未就绪 — 请稍候再点一次画面');
    }
    this.opts.onPointerLockChange?.(false);
  };

  private requestPointerLockSafe(): void {
    if (this.pointerLocked) return;
    if (performance.now() < this.pointerLockRetryAt) {
      if (performance.now() - this.pointerLockNoticeAt > 900) {
        this.pointerLockNoticeAt = performance.now();
        this.opts.onNotice?.('鼠标接管尚未就绪 — 请稍候再点一次画面');
      }
      return;
    }
    try {
      const result = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') result.catch(() => this.onPointerLockError());
    } catch {
      this.onPointerLockError();
    }
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.inputEnabled || this.warping || this.disposed || this.captured) return;
    if (event.pointerType === 'mouse') {
      if (event.button !== 0) return;
      if (!this.pointerLocked) {
        // First click captures the mouse and hides the cursor — the pilot's
        // view then follows raw mouse movement (original cockpit behaviour).
        this.requestPointerLockSafe();
        event.preventDefault();
        return;
      }
      if (this.pointerLocked) return;
    }
    if (this.drag) return;
    this.drag = { id: event.pointerId, lastX: event.clientX, lastY: event.clientY, startX: event.clientX, startY: event.clientY, moved: 0, startedAt: performance.now() };
    try { this.canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    event.preventDefault();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const d = this.drag;
    if (!d || d.id !== event.pointerId) return;
    if (!this.inputEnabled || this.warping) return;
    const dx = event.clientX - d.lastX;
    const dy = event.clientY - d.lastY;
    d.lastX = event.clientX;
    d.lastY = event.clientY;
    d.moved += Math.abs(dx) + Math.abs(dy);
    if (d.moved < 3) return;
    const sens = event.pointerType === 'touch' ? 0.0062 : 0.0042;
    this.mouseYawRate = clamp(this.mouseYawRate - dx * sens, -1.25, 1.25);
    this.mousePitchRate = clamp(this.mousePitchRate - dy * sens * 0.84, -1.0, 1.0);
    if (event.cancelable) event.preventDefault();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const d = this.drag;
    if (!d || d.id !== event.pointerId) return;
    this.drag = null;
    try { this.canvas.releasePointerCapture(event.pointerId); } catch { /* ignore */ }
    if (this.inputEnabled && !this.warping && d.moved < 9 && performance.now() - d.startedAt < 650) {
      const hit = this.pickAt(event.clientX, event.clientY);
      if (hit) this.opts.onPick?.(hit);
    }
    this.canvas.style.cursor = 'grab';
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (!this.inputEnabled || this.warping || this.disposed) return;
    event.preventDefault();
    const delta = -event.deltaY;
    this.throttle = clamp(this.throttle + delta * 0.00075, 0, 1);
  };

  private readonly onWindowPointer = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    if (this.pointerLocked) {
      if (this.inputEnabled && !this.warping && !this.captured) {
        // Inertial fly-by-wire: mouse movement feeds an angular impulse, the
        // yaw/pitch rates then spool & coast instead of snapping the camera.
        const precision = 1 - this.zoom * 0.68;
        this.mouseYawRate = clamp(this.mouseYawRate - event.movementX * 0.0050 * precision, -1.4, 1.4);
        this.mousePitchRate = clamp(this.mousePitchRate - event.movementY * 0.0040 * precision, -1.1, 1.1);
      }
      this.pointer.tx = 0;
      this.pointer.ty = 0;
      return;
    }
    this.pointer.tx = clamp((event.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
    this.pointer.ty = clamp(1 - (event.clientY / Math.max(1, window.innerHeight)) * 2, -1, 1);
  };

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed || this.failed) return;
    this.stop();
    this.failed = true;
    this.opts.onContextLost?.();
  };

  private readonly onContextRestored = (): void => {
    // The React layer remounts a fresh engine after context loss.
  };

  // ------------------------------------------------------------------ simulation
  private readonly loop = (now: number): void => {
    if (!this.running || this.disposed || this.failed) return;
    this.raf = requestAnimationFrame(this.loop);
    try {
      const rawDt = this.lastFrame > 0 ? (now - this.lastFrame) / 1000 : 1 / 60;
      this.lastFrame = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      this.simulate(dt);
      this.draw();
      this.afterFrame(now, rawDt, dt);
    } catch (error) {
      this.fail(error instanceof Error ? error : new Error(String(error)));
    }
  };

  private updateOrbits(): void {
    for (const rt of this.bodies) {
      if (!rt.body.orbit) continue;
      const p = orbitPosition(rt.body.orbit, this.time);
      rt.world.set(p.x, p.y, p.z);
      rt.group?.position.copy(rt.world);
    }
  }

  private simulate(dt: number): void {
    if (!this.warmed) this.warmed = true;
    this.time += dt * (this.reducedMotion ? 0.4 : 1);
    this.updateOrbits();
    this.activeElapsed += dt;
    this.noticeCooldown = Math.max(0, this.noticeCooldown - dt);
    this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    this.shake = Math.max(0, this.shake - dt * 2.1);
    this.ftlPunch = Math.max(0, this.ftlPunch - dt * (this.ftl > 0.5 ? 0.85 : 1.9));

    if (this.destroyed) {
      this.updateDestroyed(dt);
    } else if (this.captured) {
      this.updateCapture(dt);
    } else if (this.warping && this.warpState) {
      this.updateWarp(performance.now());
    } else {
      const k = this.keys;
      let thrust = 0;
      let yawDir = 0;
      let pitchDir = 0;
      let rollDir = 0;
      if (this.inputEnabled) {
        if (k.has('KeyW')) thrust += 1;
        if (k.has('KeyS')) thrust -= 1;
        thrust += this.touchThrottle;
        // Original DSV mapping: A/D roll, Q/E yaw, arrows pitch/yaw.
        if (k.has('KeyQ') || k.has('ArrowLeft')) yawDir += 1;
        if (k.has('KeyE') || k.has('ArrowRight')) yawDir -= 1;
        if (k.has('ArrowUp')) pitchDir += 1;
        if (k.has('ArrowDown')) pitchDir -= 1;
        if (k.has('KeyA')) rollDir += 1;
        if (k.has('KeyD')) rollDir -= 1;
      }
      this.throttle = clamp(this.throttle + thrust * (thrust > 0 ? 0.62 : 0.78) * dt, 0, 1);
      this.enginePower += (this.throttle - this.enginePower) * Math.min(1, dt * 1.35);

      // --- 6-DOF inertia: keyboard steering is a torque command, mouse/touch
      // input is an angular impulse. Rates spool up and coast down.
      const yawTarget = yawDir * 0.62 + this.mouseYawRate;
      const pitchTarget = pitchDir * 0.46 + this.mousePitchRate;
      this.yawRate += (yawTarget - this.yawRate) * Math.min(1, dt * 4.2);
      this.pitchRate += (pitchTarget - this.pitchRate) * Math.min(1, dt * 4.2);
      if (rollDir !== 0) this.rollRate += (rollDir * 0.95 - this.rollRate) * Math.min(1, dt * 2.0);
      else this.rollRate += ((-this.roll * 1.25) - this.rollRate) * Math.min(1, dt * 1.5);
      this.mouseYawRate *= Math.exp(-dt * 4.6);
      this.mousePitchRate *= Math.exp(-dt * 4.6);
      this.yawRate = clamp(this.yawRate, -1.25, 1.25);
      this.pitchRate = clamp(this.pitchRate, -0.95, 0.95);
      this.yaw += this.yawRate * dt;
      // Free pitch: no ceiling / nadir clamp. You can loop over the top forever.
      this.pitch += this.pitchRate * dt;
      this.roll = clamp(this.roll + this.rollRate * dt, -0.7, 0.7);
      if (Math.abs(this.roll) >= 0.7) this.rollRate *= 0.2;
      this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));

      // 两段式加速（原版）：Shift 先 2s 超载，随后进入超光速巡航。
      const shift = this.inputEnabled && (k.has('ShiftLeft') || k.has('ShiftRight') || this.touchBoost) && this.fuel > 0.4 && this.throttle > 0.02;
      if (shift) this.boostCharge = Math.min(2.2, this.boostCharge + dt);
      else this.boostCharge = Math.max(0, this.boostCharge - dt * 1.8);
      this.boost += ((shift ? 1 : 0) - this.boost) * Math.min(1, dt * 3.0);
      const wantFtl = shift && this.boostCharge >= 1.8 ? 1 : 0;
      this.ftl += (wantFtl - this.ftl) * Math.min(1, dt * (wantFtl ? 1.8 : 3.5));
      if (this.ftl > 0.55 && !this.ftlAnnounced) {
        this.ftlAnnounced = true;
        this.ftlPunch = 1;
        this.opts.onLog?.('曲速引擎点火，巡航速度指数爬升 — 超光速场已建立', 'warn');
      } else if (this.ftl < 0.15 && this.ftlAnnounced) {
        this.ftlAnnounced = false;
        this.opts.onLog?.('曲速场消散，恢复常规推进', 'info');
      }

      const burning = this.boost > 0.08 || this.ftl > 0.02;
      if (burning) {
        this.fuel = Math.max(0, this.fuel - dt * (4.2 * this.boost + 8.0 * this.ftl));
        this.heat = Math.min(100, this.heat + dt * (10 * this.boost + 13 * this.ftl));
      } else {
        this.heat = Math.max(0, this.heat - dt * 4.2);
        this.fuel = Math.min(100, this.fuel + dt * 1.2);
      }
      this.heat = clamp(this.heat, 0, 100);
      if (this.ftl > 0.05 && this.heat > 92) this.hull = Math.max(1, this.hull - dt * 2.5);

      // 贴近气态/冰巨星自动采集氢燃料（原版玩法）。
      let scooping = false;
      for (const rt of this.bodies) {
        if (rt.body.kind !== 'gas' && rt.body.kind !== 'ice') continue;
        if (this.shipPos.distanceTo(rt.world) < rt.body.radius * 8) {
          this.fuel = Math.min(100, this.fuel + dt * 3.0);
          scooping = true;
          if (this.scoopBodyId !== rt.body.id) {
            this.scoopBodyId = rt.body.id;
            this.opts.onLog?.('进入「' + rt.body.name + '」大气采集半径 — 氢燃料 +3.0 /s', 'info');
          }
          break;
        }
      }
      if (!scooping) this.scoopBodyId = null;

      // 原版 R：应急燃料合成（反应堆物质化燃料 +0.8/s，升温）
      if (this.inputEnabled && k.has('KeyR') && this.fuel < 100) {
        this.fuel = Math.min(100, this.fuel + dt * 0.8);
        this.heat = Math.min(100, this.heat + dt * 2.4);
        if (!this.synthAnnounced) {
          this.synthAnnounced = true;
          this.opts.onLog?.('应急燃料合成启动 · 反应堆物质化燃料 +0.8/s', 'warn');
        }
      } else if (this.synthAnnounced) {
        this.synthAnnounced = false;
        this.opts.onLog?.('应急燃料合成停止', 'info');
      }

      if (this.inputEnabled && k.has('Space')) {
        this.throttle = Math.max(0, this.throttle - dt * 3.2);
        this.enginePower *= Math.exp(-dt * 3.4);
        this.speed *= Math.exp(-dt * 3.6);
        this.gravityVel.multiplyScalar(Math.exp(-dt * 3.8));
        this.yawRate *= Math.exp(-dt * 2.2);
        this.pitchRate *= Math.exp(-dt * 2.2);
        this.rollRate *= Math.exp(-dt * 2.4);
        this.mouseYawRate *= Math.exp(-dt * 3.5);
        this.mousePitchRate *= Math.exp(-dt * 3.5);
      }
      // Engine spool: throttle commands take ~1s to reach the engine, and
      // speed builds through the drive (stickier launch, weightier braking).
      const targetSpeed = this.enginePower * 230 + this.boost * 330 + this.ftl * 7200;
      this.speed += (targetSpeed - this.speed) * (1 - Math.exp(-dt * (this.speed < targetSpeed ? (this.ftl > 0.5 ? 1.45 : 1.05) : 2.2)));

      const cp = Math.cos(this.pitch);
      const fx = -Math.sin(this.yaw) * cp;
      const fy = Math.sin(this.pitch);
      const fz = -Math.cos(this.yaw) * cp;
      this.computeGravity(dt);
      this.shipPos.x += (fx * this.speed + this.gravityVel.x) * dt;
      this.shipPos.y += (fy * this.speed + this.gravityVel.y) * dt;
      this.shipPos.z += (fz * this.speed + this.gravityVel.z) * dt;

      const rOrigin = this.shipPos.length();
      if (rOrigin > 30000) {
        this.shipPos.multiplyScalar(30000 / rOrigin);
        this.speed *= 0.4;
        this.ftl = 0;
        if (this.noticeCooldown <= 0) {
          this.noticeCooldown = 4;
          this.opts.onNotice?.('已抵达烛龙星系航区边界 — 展开星图选择跃迁');
          this.opts.onLog?.('航区边界：自动回压引擎，建议改用星图跃迁', 'warn');
        }
      }
      this.handleCollisions();
      if (!this.destroyed) this.applyHazards(dt);
    }

    // Smooth pointer parallax.
    const targetPx = this.reducedMotion || this.warping ? 0 : this.pointer.tx;
    const targetPy = this.reducedMotion || this.warping ? 0 : this.pointer.ty;
    const pk = 1 - Math.exp(-dt * 2.6);
    this.pointer.x += (targetPx - this.pointer.x) * pk;
    this.pointer.y += (targetPy - this.pointer.y) * pk;

    // Time uniforms + slow world motion.
    for (const m of this.timeMats) m.uniforms.uTime.value = this.time;
    for (const rt of this.bodies) {
      if (rt.spin) {
        rt.spin.rotation.y = rt.spinBase + this.time * rt.spinSpeed;
      }
      if (rt.beamPivot) rt.beamPivot.rotation.y = this.time * 0.62;
      if (rt.pulseSprite) {
        const pulsarPulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(this.time * 4.466), 3);
        (rt.pulseSprite.material as THREE.SpriteMaterial).opacity = 0.32 + pulsarPulse * 0.55;
        if (rt.pulseMats) for (const m of rt.pulseMats) m.uniforms.uPulse.value = pulsarPulse;
      }
    }
    this.beltPivot.rotation.y = this.time * 0.012;

    // FOV / warp uniform.
    const warpPulse = this.warping && this.warpState ? Math.sin(Math.PI * clamp((performance.now() - this.warpState.start) / (this.warpState.duration * 1000), 0, 1)) : 0;
    const motionScale = this.reducedMotion ? 0.3 : 1;
    this.warpAmount = this.warping
      ? Math.pow(warpPulse, 0.8)
      : this.destroyed
        ? Math.min(0.85, 0.25 + this.destroyTimer * 0.5)
      : this.captured
        ? Math.min(1, 0.5 + this.captureTimer * 0.3)
        : Math.min(1.05, Math.max(this.ftl * 1.04, this.boost * 0.07)) * motionScale;
    const zoomWanted = this.inputEnabled && this.keys.has('KeyZ') && !this.warping && !this.captured && !this.destroyed ? 1 : 0;
    this.zoom += (zoomWanted - this.zoom) * Math.min(1, dt * 5.2);
    const targetFov = this.fovBase + this.boost * (this.reducedMotion ? 3 : 8) + this.ftl * (this.reducedMotion ? 8 : 22) + (this.warping ? warpPulse * 22 : 0) + (this.captured ? 10 : 0) - this.zoom * 30;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
      this.camera.updateProjectionMatrix();
    }
    const u = this.finalPass.uniforms;
    u.uTime.value = this.time;
    u.uWarp.value = this.warpAmount;
    u.uWarpPunch.value = this.ftlPunch * (this.reducedMotion ? 0.25 : 1);
    u.uHorizon.value = this.captured
      ? clamp(this.captureTimer / 1.1, 0, 1)
      : this.destroyed
        ? clamp(0.35 + this.destroyTimer * 1.1, 0, 1)
        : 0;
    u.uGrain.value = TIERS[this.tier].grain * (this.reducedMotion ? 0.3 : 1);

    this.updateAim();

    this.telemetryClock += dt;
    if (this.telemetryClock >= 0.14) {
      this.telemetryClock = 0;
      this.emitTelemetry(false);
    }
  }


  // ------------------------------------------------------------------ physics
  private muFor(body: FlightBody): number {
    const factor =
      body.kind === 'star' ? 300 :
      body.kind === 'blackhole' ? 1500 :
      body.kind === 'pulsar' ? 1200 :
      body.kind === 'gas' || body.kind === 'ice' ? 420 :
      body.kind === 'ocean' || body.kind === 'garden' || body.kind === 'desert' || body.kind === 'lava' ? 330 :
      body.kind === 'metal' ? 260 :
      body.kind === 'crystal' ? 200 :
      body.kind === 'comet' ? 40 :
      body.kind === 'moon' ? 180 : 300;
    return body.radius * body.radius * factor;
  }

  private computeGravity(dt: number): void {
    this.gravityAcc.set(0, 0, 0);
    let bestA = 0;
    let bestId: string | null = null;
    for (const rt of this.bodies) {
      if (rt.isBelt) continue;
      const dx = rt.world.x - this.shipPos.x;
      const dy = rt.world.y - this.shipPos.y;
      const dz = rt.world.z - this.shipPos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 1) continue;
      const d = Math.sqrt(d2);
      let a = this.muFor(rt.body) / d2;
      if (a > 160) a = 160;
      if (a < 0.012) continue;
      const k = a / d;
      this.gravityAcc.x += dx * k;
      this.gravityAcc.y += dy * k;
      this.gravityAcc.z += dz * k;
      if (a > bestA) { bestA = a; bestId = rt.body.id; }
    }
    this.gravityStrength = bestA;
    this.gravityBodyId = bestId;
    // RCS station-keeping: with the drive idle and no throttle command, the
    // ship's reaction thrusters cancel most of the local gravity so an idle
    // pilot is not dragged into a planet while reading instruments. The HUD
    // still reports the true field; any throttle input restores full gravity.
    const holdKind = bestId ? this.bodies.find((b) => b.body.id === bestId)?.body.kind : null;
    const idleHold = this.inputEnabled && !this.warping && !this.captured && !this.destroyed
      && holdKind !== 'blackhole'
      && this.throttle < 0.01 && this.enginePower < 0.02 && Math.abs(this.speed) < 3;
    if (idleHold) this.gravityAcc.multiplyScalar(0.16);
    this.gravityVel.addScaledVector(this.gravityAcc, dt);
    this.gravityVel.multiplyScalar(Math.exp(-dt * (idleHold ? 2.6 : 0.1)));
    const gl = this.gravityVel.length();
    if (gl > 680) this.gravityVel.multiplyScalar(680 / gl);

    if (bestId && bestA > 0.55 && this.gravityLoggedId !== bestId) {
      this.gravityLoggedId = bestId;
      const b = this.bodies.find((x) => x.body.id === bestId)?.body;
      if (b) {
        if (b.kind === 'blackhole') this.opts.onLog?.('警告：接近黑洞「' + b.name + '」，时空曲率读数异常飙升', 'danger');
        else if (b.kind === 'pulsar') this.opts.onLog?.('接近磁星「' + b.name + '」，强磁场与引力读数异常', 'warn');
        else if (b.kind === 'star') this.opts.onLog?.('接近恒星「' + b.name + '」，日冕与引力读数持续升高', 'warn');
        else this.opts.onLog?.('进入「' + b.name + '」引力井 · g = ' + bestA.toFixed(1) + ' u/s²', 'info');
      }
    } else if ((!bestId || bestA < 0.2) && this.gravityLoggedId) {
      this.gravityLoggedId = null;
    }
  }

  private handleCollisions(): void {
    const cp = Math.cos(this.pitch);
    const fx = -Math.sin(this.yaw) * cp;
    const fy = Math.sin(this.pitch);
    const fz = -Math.cos(this.yaw) * cp;
    const forward = this.tmpB.set(fx, fy, fz);
    for (const rt of this.bodies) {
      if (rt.isBelt) continue;
      this.tmpA.copy(this.shipPos).sub(rt.world);
      const d = this.tmpA.length();
      if (d < 0.001) continue;
      if (rt.body.kind === 'blackhole') {
        if (d < rt.body.radius * 1.55) { this.beginCapture(rt); return; }
        continue;
      }
      const contact = rt.body.radius * (rt.body.kind === 'star' ? 1.16 : 1.2) + 2;
      if (d >= contact) continue;
      const n = this.tmpA.multiplyScalar(1 / d);
      this.shipPos.copy(rt.world).addScaledVector(n, contact);

      // Real contact response in world velocity space: thrust vector + gravity drift.
      const vx = forward.x * this.speed + this.gravityVel.x;
      const vy = forward.y * this.speed + this.gravityVel.y;
      const vz = forward.z * this.speed + this.gravityVel.z;
      const vn = vx * n.x + vy * n.y + vz * n.z; // negative = driving into the surface
      const impactSpeed = Math.max(0, -vn);
      // Near-inelastic contact (restitution 2–7%) plus surface friction: no pinball.
      const e = rt.body.kind === 'star' ? 0.02 : 0.07;
      const tx = vx - n.x * vn, ty = vy - n.y * vn, tz = vz - n.z * vn;
      const fric = impactSpeed > 32 ? 0.66 : 0.82;
      const nvx = n.x * -vn * e + tx * fric;
      const nvy = n.y * -vn * e + ty * fric;
      const nvz = n.z * -vn * e + tz * fric;
      this.speed = nvx * forward.x + nvy * forward.y + nvz * forward.z;
      this.gravityVel.set(nvx - forward.x * this.speed, nvy - forward.y * this.speed, nvz - forward.z * this.speed);
      // Off-centre contact transfers some angular momentum into roll / yaw.
      const side = forward.x * n.y - forward.y * n.x;
      this.rollRate = clamp(this.rollRate + side * Math.min(1.3, impactSpeed * 0.045), -1.4, 1.4);
      this.yawRate = clamp(this.yawRate + (Math.abs(n.z) - Math.abs(n.x)) * Math.min(0.32, impactSpeed * 0.008), -1.25, 1.25);
      this.boostCharge = 0;
      this.ftl *= 0.05;

      if (impactSpeed > 6) {
        let dmg = Math.round(clamp(3 + (impactSpeed - 6) * 0.62, 3, 100));
        if (rt.body.kind === 'star') dmg = Math.round(dmg * 1.4);
        else if (rt.body.kind === 'pulsar') dmg = Math.round(dmg * 1.25);
        this.hull = Math.max(0, this.hull - dmg);
        this.shake = Math.min(1.35, 0.45 + dmg * 0.014);
        this.opts.onLog?.('⚠ 船体与「' + rt.body.name + '」表面发生高速碰撞 · 结构完整度 -' + dmg + '%（撞击 ' + Math.round(impactSpeed) + ' u/s）', 'danger');
        this.opts.onNotice?.('撞击 · 结构 -' + dmg + '%');
        if (this.hull <= 0) {
          this.destroy('高速撞击 · 「' + rt.body.name + '」', rt.body.name);
          return;
        }
      }
      return;
    }
  }

  private destroy(cause: string, bodyName = ''): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.destroyTimer = 0;
    this.deathAnnounced = false;
    this.deathCause = cause;
    this.deathBody = bodyName;
    this.captured = false;
    this.captureTimer = 0;
    this.captureBody = null;
    this.keys.clear();
    this.drag = null;
    this.throttle = 0;
    this.enginePower = 0;
    this.boost = 0;
    this.boostCharge = 0;
    this.ftl = 0;
    this.ftlAnnounced = false;
    this.inputEnabled = false;
    this.hazardStar = false;
    this.hazardPulsar = false;
    this.hazardTide = false;
    this.shake = 1.35;
    if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }
    this.opts.onLog?.('✖ 船体结构失效 · ' + cause + ' — 信号中断', 'danger');
    this.opts.onNotice?.('SIGNAL LOST');
  }

  private updateDestroyed(dt: number): void {
    this.destroyTimer += dt;
    this.speed *= Math.exp(-dt * 0.85);
    this.gravityVel.multiplyScalar(Math.exp(-dt * 0.2));
    const cp = Math.cos(this.pitch);
    this.shipPos.x += (-Math.sin(this.yaw) * cp * this.speed + this.gravityVel.x) * dt;
    this.shipPos.y += (Math.sin(this.pitch) * this.speed + this.gravityVel.y) * dt;
    this.shipPos.z += (-Math.cos(this.yaw) * cp * this.speed + this.gravityVel.z) * dt;
    this.yaw += this.yawRate * dt;
    this.pitch = clamp(this.pitch + this.pitchRate * dt, -1.2, 1.2);
    this.roll = clamp(this.roll + this.rollRate * dt, -1.3, 1.3);
    this.yawRate *= Math.exp(-dt * 0.3);
    this.pitchRate *= Math.exp(-dt * 0.3);
    this.rollRate *= Math.exp(-dt * 0.3);
    this.shake *= Math.exp(-dt * 1.1);
    if (this.destroyTimer >= 0.55 && !this.deathAnnounced) {
      this.deathAnnounced = true;
      this.opts.onDestroyed?.({ cause: this.deathCause, body: this.deathBody || undefined });
    }
  }

  /** Re-seat the pilot at the origin navigation beacon after SIGNAL LOST. */
  respawn(): void {
    this.destroyed = false;
    this.destroyTimer = 0;
    this.deathAnnounced = false;
    this.deathCause = '';
    this.deathBody = '';
    this.hull = 100;
    this.fuel = 100;
    this.heat = 0;
    this.shipPos.set(0, 40, 40);
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.yawRate = 0;
    this.pitchRate = 0;
    this.rollRate = 0;
    this.mouseYawRate = 0;
    this.mousePitchRate = 0;
    this.speed = 0;
    this.throttle = 0;
    this.zoom = 0;
    this.enginePower = 0;
    this.boost = 0;
    this.boostCharge = 0;
    this.ftl = 0;
    this.ftlAnnounced = false;
    this.ftlPunch = 0;
    this.gravityVel.set(0, 0, 0);
    this.captured = false;
    this.captureTimer = 0;
    this.captureBody = null;
    this.impactCooldown = 2;
    this.shake = 0;
    this.aimedId = null;
    this.gravityLoggedId = null;
    this.scoopBodyId = null;
    this.synthAnnounced = false;
    this.hazardStar = false;
    this.hazardPulsar = false;
    this.hazardTide = false;
    this.inputEnabled = true;
    this.keys.clear();
    this.warping = false;
    this.warpState = null;
    this.opts.onLog?.('导航信标重连 · 已在烛龙起始航线重新接入', 'info');
    this.opts.onNotice?.('信标重连 · 驾驶权恢复');
    this.emitTelemetry(true);
  }

  private beginCapture(rt: BodyRuntime): void {
    if (this.captured) return;
    this.captured = true;
    this.captureTimer = 0;
    this.captureBody = rt;
    this.throttle = 0;
    this.enginePower = 0;
    this.speed = 0;
    this.boost = 0;
    this.boostCharge = 0;
    this.ftl = 0;
    this.ftlAnnounced = false;
    this.yawRate = 0;
    this.pitchRate = 0;
    this.rollRate = 0;
    this.mouseYawRate = 0;
    this.mousePitchRate = 0;
    this.keys.clear();
    this.shake = 1;
    this.opts.onLog?.('⚠ 事件视界警告 — 「' + rt.body.name + '」引力捕获已开始，引擎无法逃逸', 'danger');
    this.opts.onNotice?.('事件视界捕获 — 引擎失效');
  }

  private updateCapture(dt: number): void {
    const rt = this.captureBody;
    if (!rt) { this.captured = false; return; }
    this.captureTimer += dt;
    this.tmpA.copy(rt.world).sub(this.shipPos);
    const d = Math.max(1, this.tmpA.length());
    this.tmpA.multiplyScalar(1 / d);
    this.shipPos.addScaledVector(this.tmpA, Math.min(d * 0.6, 60 + this.captureTimer * 170) * dt);
    const look = this.tmpA;
    const toYaw = Math.atan2(-look.x, -look.z);
    const toPitch = Math.asin(clamp(look.y, -0.98, 0.98));
    const dy = Math.atan2(Math.sin(toYaw - this.yaw), Math.cos(toYaw - this.yaw));
    this.yaw += dy * Math.min(1, dt * 1.8);
    this.pitch += (toPitch - this.pitch) * Math.min(1, dt * 1.8);
    this.roll += (0 - this.roll) * Math.min(1, dt * 1.4);
    this.hull = Math.max(0, this.hull - dt * (5.2 + this.captureTimer * 5.5));
    this.shake = Math.min(1.2, 0.6 + this.captureTimer * 0.14);
    if (this.captureTimer >= 2.6) {
      const name = rt.body.name;
      this.destroy('事件视界 · 奇点潮汐力撕碎船体', name);
    }
  }

  private applyHazards(dt: number): void {
    if (this.destroyed || this.captured || this.warping) return;
    for (const rt of this.bodies) {
      if (rt.isBelt) continue;
      const d = this.shipPos.distanceTo(rt.world);
      if (rt.body.kind === 'star') {
        const zone = rt.body.radius * 2.15;
        if (d < zone) {
          if (!this.hazardStar) {
            this.hazardStar = true;
            this.opts.onLog?.('⚠ 日冕高温警告 — 「' + rt.body.name + '」热流正在灼蚀船体，保持距离', 'danger');
          }
          const f = clamp(1 - (d - rt.body.radius) / (zone - rt.body.radius), 0, 1);
          this.heat = Math.min(100, this.heat + dt * (12 + 28 * f));
          this.hull = Math.max(0, this.hull - dt * (3 + 16 * f));
          if (this.hull <= 0) { this.destroy('恒星日冕灼蚀 · 「' + rt.body.name + '」', rt.body.name); return; }
        } else this.hazardStar = false;
      } else if (rt.body.kind === 'pulsar') {
        const zone = rt.body.radius * 9.5;
        if (d < zone) {
          if (!this.hazardPulsar) {
            this.hazardPulsar = true;
            this.opts.onLog?.('⚠ 高能辐射警告 — 「' + rt.body.name + '」磁层粒子流正在穿透船壳', 'danger');
          }
          const f = clamp(1 - (d - rt.body.radius) / (zone - rt.body.radius), 0, 1);
          this.heat = Math.min(100, this.heat + dt * (8 + 12 * f));
          this.hull = Math.max(0, this.hull - dt * (2.2 + 15 * f * f));
          if (this.hull <= 0) { this.destroy('磁星辐射烧蚀 · 「' + rt.body.name + '」', rt.body.name); return; }
        } else this.hazardPulsar = false;
      } else if (rt.body.kind === 'blackhole') {
        const zone = rt.body.radius * 3.4;
        if (d < zone) {
          if (!this.hazardTide) {
            this.hazardTide = true;
            this.opts.onLog?.('⚠ 潮汐剪切警告 — 「' + rt.body.name + '」引力梯度正在扭曲船体', 'danger');
          }
          this.hull = Math.max(0, this.hull - dt * 3.0);
          if (this.hull <= 0) { this.destroy('潮汐力撕裂 · 「' + rt.body.name + '」', rt.body.name); return; }
        } else this.hazardTide = false;
      }
    }
  }

  private updateAim(): void {
    const cp = Math.cos(this.pitch);
    const fx = -Math.sin(this.yaw) * cp;
    const fy = Math.sin(this.pitch);
    const fz = -Math.cos(this.yaw) * cp;
    let bestId: string | null = null;
    let bestScore = 2;
    for (const rt of this.bodies) {
      const dx = rt.world.x - this.shipPos.x;
      const dy = rt.world.y - this.shipPos.y;
      const dz = rt.world.z - this.shipPos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 1) continue;
      const dot = (dx * fx + dy * fy + dz * fz) / d;
      if (dot < 0.2) continue;
      const angle = Math.acos(Math.min(1, Math.max(-1, dot)));
      const angRad = Math.atan2(rt.body.radius, d);
      const zoomFovScale = this.fovBase / Math.max(24, this.camera.fov);
      const thrBase = rt.body.kind === 'comet' ? 0.115 : 0.068;
      const threshold = Math.max(thrBase, Math.min(angRad * 0.92, 0.34)) * zoomFovScale;
      if (angle <= threshold) {
        const score = angle / threshold;
        if (score < bestScore) { bestScore = score; bestId = rt.body.id; }
      }
    }
    this.aimedId = bestId;
  }


  private updateWarp(now: number): void {
    const w = this.warpState;
    if (!w) return;
    const t = clamp((now - w.start) / (w.duration * 1000), 0, 1);
    const e = t * t * (3 - 2 * t);
    this.shipPos.lerpVectors(w.fromPos, w.toPos, e);
    // A little arc lift keeps the transit from looking like a linear slide.
    this.shipPos.y += Math.sin(Math.PI * t) * 28;
    this.yaw = w.fromYaw + w.yawDelta * e;
    this.pitch = w.fromPitch + (w.toPitch - w.fromPitch) * e;
    this.roll = w.fromRoll * (1 - e);
    this.speed = 0;
    this.throttle = 0;
    this.enginePower = 0;
    this.boost = 0;
    if (t >= 1) {
      this.shipPos.copy(w.toPos);
      this.yaw = Math.atan2(Math.sin(w.toYaw), Math.cos(w.toYaw));
      this.pitch = w.toPitch;
      this.roll = 0;
      this.warping = false;
      this.warpState = null;
      this.gravityVel.set(0, 0, 0);
      this.enginePower = 0;
      this.yawRate = 0;
      this.pitchRate = 0;
      this.rollRate = 0;
      this.mouseYawRate = 0;
      this.mousePitchRate = 0;
      this.boostCharge = 0;
      this.ftl = 0;
      this.ftlAnnounced = false;
      this.gravityLoggedId = null;
      const arrivedRt = this.bodies.find((b) => b.body.id === w.targetId);
      if (arrivedRt?.body.orbit) {
        // Moving comet: re-aim at where it is NOW, not where it was at ignition.
        const lk = arrivedRt.world.clone().sub(this.shipPos).normalize();
        this.yaw = Math.atan2(-lk.x, -lk.z);
        this.pitch = Math.asin(clamp(lk.y, -0.98, 0.98));
        this.roll = 0;
        this.yawRate = 0; this.pitchRate = 0; this.rollRate = 0;
      }
      const arrived = arrivedRt?.body;
      if (arrived) this.opts.onLog?.('跃迁完成 · 已抵近「' + arrived.name + ' ' + arrived.en + '」', 'info');
      this.warpAmount = 0;
      this.telemetryClock = 0.2;
      this.emitTelemetry(true);
      w.resolve(true);
    }
  }

  private applyCamera(): void {
    // Pilot-head lag: the eye trails the airframe's angular acceleration
    // slightly instead of being welded to the nose.
    const lag = this.reducedMotion ? 0 : 1;
    this.camera.rotation.set(
      this.pitch - this.pitchRate * 0.052 * lag,
      this.yaw - this.yawRate * 0.048 * lag,
      this.roll - this.rollRate * 0.028 * lag,
      'YXZ',
    );
    this.camera.position.copy(this.shipPos);
    if (lag && this.ftl > 0.05) {
      // Warp-drive airframe sway: the pilot's seat is not bolted to the tunnel.
      this.camera.rotateZ(Math.sin(this.time * 1.31) * 0.022 * this.ftl);
      this.camera.position.x += Math.sin(this.time * 0.9) * 0.7 * this.ftl;
      this.camera.position.y += Math.cos(this.time * 1.13) * 0.5 * this.ftl;
    }
    if (lag && !this.destroyed) {
      const cp = Math.cos(this.pitch);
      this.camera.position.x -= -Math.sin(this.yaw) * cp * this.enginePower * 0.5;
      this.camera.position.z -= -Math.cos(this.yaw) * cp * this.enginePower * 0.5;
      // Engine / reactor hum, very subtle; only during live flight.
      const hum = this.enginePower * 0.035 + this.ftl * 0.085;
      if (hum > 0.001) {
        this.camera.position.x += Math.sin(this.time * 73.1) * hum;
        this.camera.position.y += Math.sin(this.time * 59.7 + 0.7) * hum * 0.8;
      }
    }
    if (!this.reducedMotion && !this.warping && !this.captured) {
      this.camera.position.addScaledVector(this.tmpA.set(1, 0, 0).applyQuaternion(this.camera.quaternion), this.pointer.x * 1.3);
      this.camera.position.addScaledVector(this.tmpB.set(0, 1, 0).applyQuaternion(this.camera.quaternion), this.pointer.y * 0.9);
      this.camera.rotateZ(-this.pointer.x * 0.012);
    }
    if (this.shake > 0.001) {
      const s = this.shake;
      this.camera.position.x += Math.sin(this.time * 61.3) * s * 1.8;
      this.camera.position.y += Math.sin(this.time * 47.7 + 1.3) * s * 1.4;
      this.camera.rotateZ(Math.sin(this.time * 39.1) * s * 0.02);
    }
    this.camera.updateMatrixWorld(true);
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    this.sky.position.copy(this.camera.position);
  }

  /** Root-side exposure trim: cometVisual's own gains are calibrated conservatively
   *  for ACES+bloom in the cockpit; lift the whole tail/halo field together. */
  private boostCometGain(k: number): void {
    if (!this.cometVisual) return;
    const seen = new Set<unknown>();
    this.cometVisual.group.traverse((obj) => {
      const mat = (obj as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      const u = mat?.uniforms;
      if (!u) return;
      for (const key of ['uGain', 'uMoteGain']) {
        const uni = u[key];
        if (uni && !seen.has(uni)) { seen.add(uni); (uni as { value: number }).value *= k; }
      }
    });
  }

  /** Update the world-space Schwarzschild lensing pass from the live camera. */
  private updateBlackholeLens(): void {
    const bh = this.bodies.find((b) => b.body.kind === 'blackhole');
    if (!bh) { this.lensPass.enabled = false; return; }
    this.tmpA.copy(this.camera.position);
    this.tmpB.setFromMatrixColumn(this.camera.matrixWorld, 2).multiplyScalar(-1);
    this.tmpC.copy(bh.world).sub(this.tmpA);
    const dist = this.tmpC.length();
    const facing = this.tmpC.dot(this.tmpB);
    // Only run when the hole is in the forward hemisphere. While far away the
    // analytic weak-field branch handles the whole frame cheaply.
    const visible = dist > 1 && facing > dist * 0.12;
    this.lensPass.enabled = visible;
    if (!visible) return;
    this.skyCubeCam.update(this.renderer, this.skyCubeScene);
    const u = this.lensPass.uniforms;
    (u.uSkyCube.value as THREE.Texture | null) = this.skyCubeRT.texture;
    (u.uCamPos.value as THREE.Vector3).copy(this.tmpA);
    (u.uCamRight.value as THREE.Vector3).setFromMatrixColumn(this.camera.matrixWorld, 0);
    (u.uCamUp.value as THREE.Vector3).setFromMatrixColumn(this.camera.matrixWorld, 1);
    (u.uCamFwd.value as THREE.Vector3).copy(this.tmpB);
    u.uTanHalf.value = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    u.uAspect.value = this.camera.aspect;
    u.uTime.value = this.time;
    u.uQuality.value = this.tier === 'high' ? 1 : this.tier === 'balanced' ? 0.62 : 0.3;
    u.uMotion.value = this.reducedMotion ? 0.2 : 1;
    (u.uBH.value as THREE.Vector3).copy(bh.world);
    u.uRs.value = bh.body.radius * 0.42;
    u.uLensGain.value = 0.62;
  }

  private draw(): void {
    this.applyCamera();
    if (this.cometVisual && this.cometRuntime) {
      this.cometVisual.update(this.time, this.cometRuntime.world, this.starWorld, this.camera);
    }
    if (this.cometVisual) this.boostCometGain(2.1);
    this.drawHud();
    this.updateBlackholeLens();
    this.composer.render();
  }

  // ------------------------------------------------------------------ picking & projections
  private projectBody(rt: BodyRuntime, out: THREE.Vector3): boolean {
    out.copy(rt.world).project(this.camera);
    return out.z > -1 && out.z < 1;
  }

  private screenRadius(rt: BodyRuntime): number {
    const dist = Math.max(0.5, this.tmpC.copy(rt.world).sub(this.camera.position).length());
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
    return (rt.body.radius / dist) * (this.cssH * 0.5) / Math.tan(halfFov);
  }

  private pickAt(clientX: number, clientY: number): string | null {
    this.applyCamera();
    let best: string | null = null;
    let bestScore = 1;
    for (const rt of this.bodies) {
      if (!this.projectBody(rt, this.tmpA)) continue;
      const sx = (this.tmpA.x * 0.5 + 0.5) * this.cssW;
      const sy = (-this.tmpA.y * 0.5 + 0.5) * this.cssH;
      const sr = Math.min(180, this.screenRadius(rt));
      const hit = Math.max(34, sr * 1.05 + 8);
      const d = Math.hypot(clientX - sx, clientY - sy);
      const score = d / hit;
      if (score < bestScore) {
        bestScore = score;
        best = rt.body.id;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ 2D HUD
  private drawHud(): void {
    const ctx = this.hudCtx;
    if (!ctx) return;
    const w = this.cssW;
    const h = this.cssH;
    const dpr = this.hudDpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!this.hudVisible) return;

    const focusId = this.aimedId ?? this.selectedId;
    const selected = this.bodies.find((b) => b.body.id === focusId) ?? null;
    const selectedAccent = selected ? `rgba(${selected.accent[0]}, ${selected.accent[1]}, ${selected.accent[2]}, ` : 'rgba(233, 179, 125, ';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Reticle at view centre.
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(236, 231, 219, 0.28)';
    ctx.fillStyle = 'rgba(236, 231, 219, 0.66)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, 17, -0.36, 0.36); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 17, Math.PI - 0.36, Math.PI + 0.36); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 17, Math.PI / 2 - 0.36, Math.PI / 2 + 0.36); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 17, -Math.PI / 2 - 0.36, -Math.PI / 2 + 0.36); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 4, cy); ctx.lineTo(cx - 1.5, cy); ctx.moveTo(cx + 1.5, cy); ctx.lineTo(cx + 4, cy); ctx.moveTo(cx, cy - 4); ctx.lineTo(cx, cy - 1.5); ctx.moveTo(cx, cy + 1.5); ctx.lineTo(cx, cy + 4); ctx.stroke();
    ctx.fillStyle = selectedAccent + '0.85)';
    ctx.beginPath(); ctx.arc(cx, cy, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.font = '500 7px "JetBrains Mono Variable", "SFMono-Regular", Consolas, monospace';
    ctx.fillStyle = 'rgba(236, 231, 219, 0.36)';
    ctx.textAlign = 'center';
    ctx.fillText('FLIGHT VECTOR', cx, cy + 34);
    ctx.restore();

    // FTL / overdrive readout above the reticle; gravity vector under it.
    if (!this.warping && !this.captured && this.ftl > 0.35) {
      const c = Math.min(1, this.ftl);
      const y0 = h * 0.17;
      const cMul = (this.speed / 300 + Math.max(0, this.ftl) * 8.5).toFixed(1);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(120, 200, 255, 0.9)';
      ctx.shadowBlur = 16;
      ctx.fillStyle = `rgba(196, 235, 255, ${0.62 + c * 0.36})`;
      ctx.font = '600 13px "JetBrains Mono Variable", Consolas, monospace';
      ctx.fillText('S U P E R L U M I N A L', cx, y0);
      ctx.font = '500 9px "Noto Serif SC Variable", serif';
      ctx.fillStyle = 'rgba(196, 235, 255, 0.78)';
      ctx.fillText('超 光 速 航 行   ·   W A R P  F I E L D', cx, y0 + 19);
      ctx.shadowBlur = 8;
      ctx.font = '600 11px "JetBrains Mono Variable", Consolas, monospace';
      ctx.fillStyle = 'rgba(220, 244, 255, 0.94)';
      ctx.fillText(cMul + 'c', cx, y0 + 44);
      ctx.font = '500 7.5px "JetBrains Mono Variable", Consolas, monospace';
      ctx.fillStyle = 'rgba(170, 220, 245, 0.66)';
      ctx.fillText(Math.round(this.speed).toLocaleString('en-US') + ' u/s   ·   SHIFT HOLD', cx, y0 + 58);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(140, 215, 255, 0.34)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 168, y0 + 14); ctx.lineTo(cx - 118, y0 + 14);
      ctx.moveTo(cx + 168, y0 + 14); ctx.lineTo(cx + 118, y0 + 14);
      ctx.moveTo(cx - 168, y0 + 14); ctx.lineTo(cx - 168, y0 + 36);
      ctx.moveTo(cx + 168, y0 + 14); ctx.lineTo(cx + 168, y0 + 36);
      ctx.stroke();
      for (let i = 0; i < 9; i++) {
        const x = cx - 156 + i * 8;
        ctx.globalAlpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(this.time * 5.0 - i * 0.55));
        ctx.fillStyle = 'rgba(150, 225, 255, 0.8)';
        ctx.fillRect(x, y0 + 18, 3, 1.2);
        ctx.fillRect(cx * 2 - x - 3, y0 + 18, 3, 1.2);
      }
      ctx.globalAlpha = 1;
      const bw = 160;
      ctx.fillStyle = 'rgba(80, 150, 200, 0.22)';
      ctx.fillRect(cx - bw / 2, y0 + 68, bw, 1.5);
      ctx.fillStyle = 'rgba(170, 235, 255, 0.82)';
      ctx.fillRect(cx - bw / 2, y0 + 68, bw * (0.86 + 0.14 * c), 1.5);
      ctx.font = '500 7px "JetBrains Mono Variable", Consolas, monospace';
      ctx.fillStyle = 'rgba(160, 215, 240, 0.52)';
      ctx.fillText('WARP STABILITY ' + Math.round(94 + 5.6 * c) + '%   ·   HOLD SHIFT TO STAY IN FIELD', cx, y0 + 81);
      ctx.restore();
    } else if (!this.warping && !this.captured && this.boostCharge > 0.25 && this.ftl <= 0.35) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(246, 215, 184, 0.75)';
      ctx.font = '500 9px "JetBrains Mono Variable", Consolas, monospace';
      const charge = Math.min(1, this.boostCharge / 1.8);
      ctx.fillText(`OVERDRIVE CHARGE ${Math.round(charge * 100)}% · 超光速跃迁准备`, cx, h * 0.2);
      ctx.restore();
    }
    if (!this.warping && !this.captured && this.gravityBodyId && this.gravityStrength > 0.12) {
      const gb = this.bodies.find((b) => b.body.id === this.gravityBodyId)?.body;
      if (gb) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = '500 8px "JetBrains Mono Variable", Consolas, monospace';
        ctx.fillStyle = this.gravityStrength > 18 ? 'rgba(255, 150, 120, 0.86)' : 'rgba(190, 232, 255, 0.62)';
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 8;
        ctx.fillText(`GRAV ↑ ${gb.name} · ${this.gravityStrength.toFixed(1)} u/s²`, cx, cy + 52);
        ctx.restore();
      }
    }
    if (this.zoom > 0.12 && !this.warping && !this.captured && !this.destroyed) {
      const mult = this.fovBase / Math.max(24, this.fovBase - this.zoom * 30);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '500 8px "JetBrains Mono Variable", Consolas, monospace';
      ctx.fillStyle = 'rgba(190, 232, 255, 0.7)';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 8;
      ctx.fillText(`OPTIC ZOOM ×${mult.toFixed(1)} · HOLD Z`, cx, cy - 32);
      ctx.strokeStyle = 'rgba(190, 232, 255, 0.24)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - 160, cy - 112, 320, 224);
      ctx.restore();
    }

    if (this.warping) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(246, 215, 184, 0.78)';
      ctx.font = '500 9px "JetBrains Mono Variable", Consolas, monospace';
      const t = this.warpState ? clamp((performance.now() - this.warpState.start) / (this.warpState.duration * 1000), 0, 1) : 0;
      ctx.fillText(t < 0.5 ? 'TRANSIT · 引力弹射中' : 'ARRIVAL · 抵近目标', cx, h * 0.24);
      ctx.restore();
    } else {
      // Target markers.
      const labels: { x: number; y: number; rt: BodyRuntime; dist: number; priority: number }[] = [];
      for (const rt of this.bodies) {
        if (rt.body.id === focusId) continue;
        if (!this.projectBody(rt, this.tmpA)) continue;
        const sx = (this.tmpA.x * 0.5 + 0.5) * w;
        const sy = (-this.tmpA.y * 0.5 + 0.5) * h;
        if (sx < 28 || sx > w - 28 || sy < 76 || sy > h - 128) continue;
        const sr = Math.min(30, Math.max(5, this.screenRadius(rt)));
        const anomaly = rt.body.anomaly;
        const alpha = anomaly ? 0.86 : 0.6;
        ctx.save();
        ctx.strokeStyle = `rgba(${rt.accent[0]}, ${rt.accent[1]}, ${rt.accent[2]}, ${alpha * 0.7})`;
        ctx.fillStyle = `rgba(${rt.accent[0]}, ${rt.accent[1]}, ${rt.accent[2]}, ${alpha})`;
        ctx.lineWidth = 1;
        const r = Math.max(8, sr * 0.85);
        // diamond brackets
        ctx.beginPath();
        ctx.moveTo(sx - r, sy); ctx.lineTo(sx - r, sy - 4); ctx.lineTo(sx - r + 4, sy - r); ctx.lineTo(sx, sy - r);
        ctx.moveTo(sx + r, sy); ctx.lineTo(sx + r, sy - 4); ctx.lineTo(sx + r - 4, sy - r); ctx.lineTo(sx, sy - r);
        ctx.moveTo(sx - r, sy); ctx.lineTo(sx - r, sy + 4); ctx.lineTo(sx - r + 4, sy + r); ctx.lineTo(sx, sy + r);
        ctx.moveTo(sx + r, sy); ctx.lineTo(sx + r, sy + 4); ctx.lineTo(sx + r - 4, sy + r); ctx.lineTo(sx, sy + r);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(sx, sy, 1.1, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        const dNow = this.shipPos.distanceTo(rt.world);
        const srRaw = this.screenRadius(rt);
        const showLabel = srRaw < 27 && (anomaly || srRaw > 12 || dNow < 1200);
        if (showLabel) {
          labels.push({
            x: sx + r + 8,
            y: sy - 2,
            rt,
            dist: dNow,
            priority: anomaly ? 0 : rt.body.kind === 'star' ? 1 : 2,
          });
        }
      }
      // Draw non-selected labels after markers so they sit on top, with subtle backing.
      ctx.save();
      ctx.textAlign = 'left';
      labels.sort((a, b) => a.priority - b.priority || a.dist - b.dist);
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      for (const l of labels) {
        const anomaly = l.rt.body.anomaly;
        ctx.font = '500 8px "JetBrains Mono Variable", "SFMono-Regular", Consolas, monospace';
        const text = `${l.rt.body.name}  ·  ${formatDist(l.dist)}`;
        const tw = ctx.measureText(text).width;
        const box = { x: l.x - 3, y: l.y - 9, w: tw + 6, h: 13 };
        if (placed.some((p) => box.x < p.x + p.w && box.x + box.w > p.x && box.y < p.y + p.h && box.y + box.h > p.y)) continue;
        placed.push(box);
        ctx.fillStyle = anomaly ? 'rgba(246, 215, 184, 0.82)' : 'rgba(236, 231, 219, 0.58)';
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 6;
        ctx.fillText(text, l.x, l.y);
      }
      ctx.restore();

      // Selected target brackets and label.
      if (selected && this.projectBody(selected, this.tmpA)) {
        const sx = (this.tmpA.x * 0.5 + 0.5) * w;
        const sy = (-this.tmpA.y * 0.5 + 0.5) * h;
        const inFrame = sx > 24 && sx < w - 24 && sy > 70 && sy < h - 110;
        if (inFrame) {
          const sr = Math.min(210, Math.max(22, this.screenRadius(selected) * 1.08 + 10));
          ctx.save();
          ctx.strokeStyle = selectedAccent + '0.95)';
          ctx.fillStyle = selectedAccent + '0.95)';
          ctx.lineWidth = 1.3;
          ctx.shadowColor = selectedAccent + '0.5)';
          ctx.shadowBlur = 10;
          const L = Math.min(24, sr * 0.36);
          // four corner brackets of an implied square
          ctx.beginPath();
          for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
            const bx = sx + dx * sr, by = sy + dy * sr;
            ctx.moveTo(bx, by - dy * L);
            ctx.lineTo(bx, by);
            ctx.lineTo(bx - dx * L, by);
          }
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.beginPath(); ctx.arc(sx, sy, 2, 0, Math.PI * 2); ctx.fill();
          // label plate above the brackets
          const name = `${selected.body.name}  ${selected.body.en}`;
          const sub = `${selected.body.anomaly ? 'DEEP ANOMALY' : 'CONTACT'} · ${formatDist(this.shipPos.distanceTo(selected.world))} u`;
          ctx.font = '500 10px "JetBrains Mono Variable", Consolas, monospace';
          const tw = Math.max(ctx.measureText(name).width, 120) + 22;
          const lx = clamp(sx - tw * 0.5, 14, w - tw - 14);
          const ly = clamp(sy - sr - 44, 72, h - 150);
          ctx.fillStyle = 'rgba(4, 7, 8, 0.62)';
          ctx.strokeStyle = selectedAccent + '0.34)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          const rr = 3;
          ctx.roundRect(lx, ly, tw, 32, rr);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = 'rgba(248, 245, 238, 0.95)';
          ctx.textAlign = 'left';
          ctx.font = '600 10px "JetBrains Mono Variable", "Noto Serif SC Variable", sans-serif';
          ctx.fillText(name, lx + 11, ly + 14);
          ctx.fillStyle = selectedAccent + '0.86)';
          ctx.font = '500 7px "JetBrains Mono Variable", Consolas, monospace';
          ctx.fillText(sub, lx + 11, ly + 25);
          ctx.restore();
        } else {
          // Off-screen selected indicator at the frame edge.
          const dx = sx - w * 0.5;
          const dy = sy - h * 0.5;
          const ang = Math.atan2(dy, dx);
          const mx = w * 0.5 + Math.cos(ang) * Math.min(w * 0.5 - 54, 520);
          const my = clamp(h * 0.5 + Math.sin(ang) * Math.min(h * 0.5 - 120, 420), 86, h - 148);
          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(ang + Math.PI / 2);
          ctx.fillStyle = selectedAccent + '0.95)';
          ctx.strokeStyle = selectedAccent + '0.95)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(0, -9); ctx.lineTo(6, 4); ctx.lineTo(0, 1); ctx.lineTo(-6, 4); ctx.closePath(); ctx.fill();
          ctx.restore();
          ctx.save();
          ctx.font = '500 8px "JetBrains Mono Variable", Consolas, monospace';
          ctx.fillStyle = 'rgba(248, 245, 238, 0.9)';
          ctx.textAlign = 'center';
          ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 8;
          ctx.fillText(`${selected.body.name} · ${formatDist(this.shipPos.distanceTo(selected.world))}`, clamp(mx, 64, w - 64), clamp(my + 24, 100, h - 130));
          ctx.restore();
        }
      }
    }

    if (this.captured) {
      ctx.save();
      const grd = ctx.createRadialGradient(cx, cy, h * 0.08, cx, cy, Math.max(w, h) * 0.7);
      grd.addColorStop(0, 'rgba(40, 4, 2, 0.25)');
      grd.addColorStop(0.55, 'rgba(50, 4, 2, 0.55)');
      grd.addColorStop(1, 'rgba(0, 0, 0, 0.92)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255, 110, 80, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(18, 18, w - 36, h - 36);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 160, 130, 0.95)';
      ctx.shadowColor = 'rgba(255, 70, 40, 0.8)';
      ctx.shadowBlur = 24;
      ctx.font = '600 22px "JetBrains Mono Variable", Consolas, monospace';
      ctx.fillText('EVENT HORIZON', cx, h * 0.34);
      ctx.font = '500 12px "JetBrains Mono Variable", "Noto Serif SC Variable", serif';
      ctx.fillText('事件视界 · 引力捕获 · 船体结构正在崩解', cx, h * 0.34 + 30);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 190, 160, 0.68)';
      ctx.font = '500 9px "JetBrains Mono Variable", Consolas, monospace';
      ctx.fillText(`SIGNAL COLLAPSE IN ${Math.max(0, 2.6 - this.captureTimer).toFixed(1)}s`, cx, h * 0.34 + 56);
      ctx.restore();
    }
    if (this.destroyed) {
      ctx.save();
      const dg = ctx.createRadialGradient(cx, cy, h * 0.05, cx, cy, Math.max(w, h) * 0.72);
      dg.addColorStop(0, 'rgba(70, 12, 6, 0.28)');
      dg.addColorStop(0.55, 'rgba(30, 3, 2, 0.66)');
      dg.addColorStop(1, 'rgba(0, 0, 0, 0.96)');
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 150, 120, 0.92)';
      ctx.shadowColor = 'rgba(255, 55, 30, 0.85)';
      ctx.shadowBlur = 26;
      ctx.font = '600 26px "JetBrains Mono Variable", Consolas, monospace';
      ctx.fillText('SIGNAL LOST', cx, h * 0.4);
      ctx.shadowBlur = 0;
      ctx.font = '500 11px "JetBrains Mono Variable", "Noto Serif SC Variable", serif';
      ctx.fillStyle = 'rgba(255, 190, 160, 0.72)';
      ctx.fillText('船体结构失效 · 生命维持在低温休眠舱中', cx, h * 0.4 + 34);
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------ telemetry / stats
  private emitTelemetry(force: boolean): void {
    this.opts.onTelemetry?.({
      speed: this.speed,
      throttle: this.enginePower,
      boost: this.boost,
      fuel: this.fuel,
      heat: this.heat,
      hull: this.hull,
      warp: this.warping ? 1 : this.warpAmount,
      selectedId: this.selectedId,
      discovered: [],
      version: ++this.telemetryVersion,
      distances: this.buildDistances(),
      aimedId: this.aimedId,
      ftl: this.ftl,
      gravity: this.gravityStrength,
      gravityBody: this.gravityBodyId,
      yaw: this.yaw,
      pitch: this.pitch,
      roll: this.roll,
    });
    if (force) this.telemetryClock = 0;
  }

  private buildDistances(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const rt of this.bodies) {
      out[rt.body.id] = Math.round(this.shipPos.distanceTo(rt.world) * 10) / 10;
    }
    return out;
  }

  private emitStats(force: boolean, now = performance.now()): void {
    if (!this.opts.onStats) return;
    if (!force && now - this.lastStatsAt < 620) return;
    this.lastStatsAt = now;
    this.opts.onStats(this.getStats());
  }

  private afterFrame(now: number, rawDt: number, dt: number): void {
    if (rawDt > 0 && rawDt < 0.5) {
      this.fps = this.fps > 0 ? this.fps * 0.9 + (1 / rawDt) * 0.1 : 1 / rawDt;
      if (this.activeElapsed > 2.4) {
        this.autoClock += rawDt;
        this.autoFrames += 1;
        if (this.autoClock >= 2.0) {
          const avg = this.autoFrames / this.autoClock;
          if (this.mode === 'auto' && now - this.lastTierChange > 1800) {
            if (avg < 42 && this.autoTier === 'high') {
              this.setAutoTier('balanced');
              this.lastTierChange = now;
            } else if (avg < 36 && this.autoTier === 'balanced') {
              this.setAutoTier('performance');
              this.lastTierChange = now;
            } else if (avg < 30 && this.autoTier === 'performance' && this.autoScale > 0.64) {
              this.lastTierChange = now;
              this.autoScale = Math.max(0.64, this.autoScale * 0.84);
              this.applyResolution();
              this.activeElapsed = 0;
            }
          }
          this.autoClock = 0;
          this.autoFrames = 0;
        }
      }
    }
    this.statsClock += dt;
    if (this.statsClock >= 0.5) {
      this.statsClock = 0;
      this.emitStats(false, now);
    }
    if (!this.warping && this.speed > 36 && this.throttle > 0.05) {
      // tiny engine hum via telemetry speed only; handled by HUD
    }
  }

  private setAutoTier(tier: EffectiveQuality): void {
    if (tier === this.autoTier) return;
    this.autoTier = tier;
    if (this.mode !== 'auto') return;
    this.tier = tier;
    this.applyResolution();
    this.applyBloom();
    this.activeElapsed = 0;
    this.autoClock = 0;
    this.autoFrames = 0;
    this.emitStats(true);
  }

  private fail(error: Error): void {
    if (this.failed || this.disposed) return;
    this.failed = true;
    this.stop();
    this.opts.onError?.(error);
  }
}
