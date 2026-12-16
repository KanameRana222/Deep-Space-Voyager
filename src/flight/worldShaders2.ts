// ═════════════════════════════════════════════════════════════════════════════
// flight/worldShaders2.ts — 第一人称太空飞行 · 第二轮程序化世界材质（Three.js 0.170）
// 与旧 worldShaders.ts 导出/契约完全一致，可直接替换 import 路径：
//   createPlanetMaterial(look)          行星/卫星本体（FrontSide，不透明；star 自动路由到 createStarMaterial）
//   createAtmosphereMaterial(look)      大气壳（radius*1.045；BackSide / Additive / depthWrite:false）
//   createRingMaterial(ring)            星环（RingGeometry(inner*R, outer*R, 192, 16)，本地 XY）
//   createSkyMaterial()                 星空天球（半径 1 → scale 6000；BackSide）
//   createStarMaterial(look)            恒星表面（自发光，uTime）
//   createAccretionDiskMaterial(seed?)  黑洞吸积盘（RingGeometry(r*1.45, r*4.6, 192, 20)，加色）
// 新增：
//   createCloudMaterial(look)           云层球壳（建议 radius*1.02；transparent / Normal / depthWrite:false / FrontSide）
//
// 通用：uTime / uSunDir 仍由 root 每帧更新（世界空间单位向量，方向「天体 → 太阳」）；
//       cameraPosition / modelMatrix 由 Three 内置注入。新增可选 uniform uDetail（默认 1；可随质量档 0.3..1）。
//       颜色为线性 HDR（>1 合法），交给 root 的 HDR + Bloom + ACES 后期，不要二次 sRGB 转换。
//
// createCloudMaterial 接线：
//   · mesh：SphereGeometry(R * 1.02, 96, 64)，与行星同心、随 spin 组一起自转（或独立慢转）。
//   · material.transparent = true（默认）；blending = NormalBlending（默认，直通 alpha，非加色）；side = FrontSide；
//     depthWrite = false；depthTest = true。
//   · 建议 mesh.renderOrder = -1：保证在 star 之外的透明队列里先于星环（renderOrder 0）与大气（1）绘制，
//     这样星环近侧能正确压在云上；若 root 把 ring 设为更高 renderOrder 也可。
//   · uPlanetRadius 可选：默认 1/1.02（= 行星半径/壳半径）；仅用于壳厚度相关的云影/边缘微调，root 设 1/scale 即可。
//   · uTime / uSunDir 同行星约定更新；look.cloud 控制覆盖率；gas/ice/desert/lava 也有不同云/尘/烟层；
//     metal/crystal/moon/rock/star 分支直接 alpha=0（可跳过创建）。
//   · 云层采用普通 alpha 混合，颜色是受光后的线性辐亮度；不需要额外 uOpacity。可设 material.uniforms.uDetail。
// ═════════════════════════════════════════════════════════════════════════════

import * as THREE from 'three';
import type { PlanetLook, PlanetLookKind, RingLook } from './types';
import { F2_NOISE, F2_PLANET_VERT, F2_PLANET_FRAG } from './worldGlsl2';
import {
  F2_ATMOSPHERE_VERT,
  F2_ATMOSPHERE_FRAG,
  F2_CLOUD_FRAG,
  F2_RING_VERT,
  F2_RING_FRAG,
  F2_SKY_VERT,
  F2_SKY_FRAG,
  F2_STAR_VERT,
  F2_STAR_FRAG,
  F2_DISK_VERT,
  F2_DISK_FRAG,
} from './worldExtra2';

type PlanetKind = Exclude<PlanetLookKind, 'star'>;

const PLANET_KIND_INDEX: Record<PlanetKind, number> = {
  gas: 0,
  ocean: 1,
  lava: 2,
  ice: 3,
  desert: 4,
  garden: 5,
  metal: 6,
  crystal: 7,
  moon: 8,
  rock: 9,
};

interface KindDefaults {
  atmo: number;
  atmoColor: string;
  cloud: number;
  emissive: number;
  roughness: number;
  colors: [string, string, string];
}

const KIND_DEFAULTS: Record<PlanetLookKind, KindDefaults> = {
  gas: { atmo: 0.85, atmoColor: '#ffc59a', cloud: 0, emissive: 0, roughness: 0.82, colors: ['#6e4a32', '#e0b27c', '#b76e3e'] },
  ocean: { atmo: 1.0, atmoColor: '#7fc4ff', cloud: 0.55, emissive: 1.0, roughness: 0.16, colors: ['#0b3b66', '#4b6a3a', '#dfe9ef'] },
  lava: { atmo: 0.75, atmoColor: '#ff5a26', cloud: 0, emissive: 1.0, roughness: 0.72, colors: ['#241a17', '#ff5b1c', '#ffbb55'] },
  ice: { atmo: 0.55, atmoColor: '#a9d3ff', cloud: 0, emissive: 1.0, roughness: 0.34, colors: ['#d8e6f2', '#5e8fc0', '#b5e3ff'] },
  desert: { atmo: 0.32, atmoColor: '#f0a56f', cloud: 0, emissive: 0, roughness: 0.86, colors: ['#8c3b1e', '#d98a4c', '#6e4a36'] },
  garden: { atmo: 0.8, atmoColor: '#8fc8ff', cloud: 0.5, emissive: 1.0, roughness: 0.22, colors: ['#0f3e63', '#2f6b3a', '#e6edf3'] },
  metal: { atmo: 0.12, atmoColor: '#8ea0b5', cloud: 0, emissive: 0, roughness: 0.26, colors: ['#3b3e45', '#9aa1ad', '#8a4a2a'] },
  crystal: { atmo: 0.5, atmoColor: '#b08cff', cloud: 0, emissive: 1.0, roughness: 0.2, colors: ['#2a1d5e', '#5e7cff', '#c9a2ff'] },
  moon: { atmo: 0.22, atmoColor: '#aab6cf', cloud: 0, emissive: 0, roughness: 0.92, colors: ['#8a8178', '#5c544d', '#c9bda9'] },
  rock: { atmo: 0.24, atmoColor: '#a8b2c4', cloud: 0, emissive: 0, roughness: 0.88, colors: ['#4a4038', '#8f7b66', '#b7a58d'] },
  star: { atmo: 0.3, atmoColor: '#ffb27a', cloud: 0, emissive: 1.0, roughness: 0.8, colors: ['#ff7a2a', '#ffd28a', '#fff2d0'] },
};

function isPlanetKind(kind: string): kind is PlanetKind {
  return Object.prototype.hasOwnProperty.call(PLANET_KIND_INDEX, kind);
}

function sRGBToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function parseLinearColor(hex: string | undefined | null, fallback: string): [number, number, number] {
  let h = (hex ?? fallback).trim();
  if (h.startsWith('#')) h = h.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (h.length === 8) h = h.slice(0, 6);
  if (/^[0-9a-fA-F]{6}$/.test(h)) {
    return [
      sRGBToLinear(parseInt(h.slice(0, 2), 16) / 255),
      sRGBToLinear(parseInt(h.slice(2, 4), 16) / 255),
      sRGBToLinear(parseInt(h.slice(4, 6), 16) / 255),
    ];
  }
  if (hex !== fallback) return parseLinearColor(fallback, fallback);
  return [0.5, 0.5, 0.5];
}

function linearColor(hex: string | undefined | null, fallback: string): THREE.Color {
  const [r, g, b] = parseLinearColor(hex, fallback);
  return new THREE.Color().setRGB(r, g, b);
}

function resolveColors(look: PlanetLook): { a: THREE.Color; b: THREE.Color; c: THREE.Color } {
  const def = KIND_DEFAULTS[look.kind] ?? KIND_DEFAULTS.rock;
  return {
    a: linearColor(look.colorA, def.colors[0]),
    b: linearColor(look.colorB, def.colors[1]),
    c: linearColor(look.colorC, def.colors[2]),
  };
}

function planetSeed(look: PlanetLook): number {
  const s = Number(look.seed);
  return Number.isFinite(s) ? s : 1;
}

function sunUniform(): { value: THREE.Vector3 } {
  // 默认太阳方向：+Z 略偏上；引擎每帧覆盖为「天体 → 太阳」世界空间单位向量
  return { value: new THREE.Vector3(0.0, 0.25, 1.0).normalize() };
}

function markFlightMaterial(material: THREE.ShaderMaterial, role: string): THREE.ShaderMaterial {
  material.userData.flightWorld = true;
  material.userData.flightRole = role;
  return material;
}

function injectNoise(glsl: string): string {
  return glsl.replace('__F2_NOISE__', F2_NOISE);
}

// ── 1) 行星本体 ──────────────────────────────────────────────────────────────
/**
 * createPlanetMaterial(look): 与旧版完全同契约（SphereGeometry, FrontSide, 不透明）。
 * uniforms: uTime, uSunDir, uColorA/B/C, uAtmoColor, uSeed, uCloud, uEmissive, uRoughness, uAtmoStrength, uDetail。
 * look.kind === 'star' 时返回 createStarMaterial(look)。
 */
export function createPlanetMaterial(look: PlanetLook): THREE.ShaderMaterial {
  if (look.kind === 'star') return createStarMaterial(look);
  const kind: PlanetKind = isPlanetKind(look.kind) ? look.kind : 'rock';
  const def = KIND_DEFAULTS[kind];
  const colors = resolveColors(look);
  const atmoColor = linearColor(look.atmosphereColor, def.atmoColor);
  const fragmentShader = injectNoise(F2_PLANET_FRAG)
    .replace('__F2_KIND__', String(PLANET_KIND_INDEX[kind]));

  const material = new THREE.ShaderMaterial({
    name: 'flight2-planet-' + kind + '-' + planetSeed(look),
    vertexShader: F2_PLANET_VERT,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: sunUniform(),
      uColorA: { value: colors.a },
      uColorB: { value: colors.b },
      uColorC: { value: colors.c },
      uAtmoColor: { value: atmoColor },
      uSeed: { value: planetSeed(look) },
      uCloud: { value: look.cloud ?? def.cloud },
      uEmissive: { value: look.emissive ?? def.emissive },
      uRoughness: { value: look.roughness ?? def.roughness },
      uAtmoStrength: { value: look.atmosphereStrength ?? def.atmo },
      uDetail: { value: 1 },
    },
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });
  return markFlightMaterial(material, 'planet');
}

// ── 2) 大气壳 ────────────────────────────────────────────────────────────────
/**
 * 大气壳：radius*1.045，BackSide，AdditiveBlending，depthWrite:false。保持旧接线不变。
 * uPlanetRadius = 行星半径/壳半径（默认 1/1.045 = 0.95694）；逐样本单次散射 + 暖晨昏 + 逆光前向散射。
 * uniforms: uTime(未用但保留), uSunDir, uColor, uStrength, uPlanetRadius, uDetail。
 */
export function createAtmosphereMaterial(look: PlanetLook): THREE.ShaderMaterial {
  const def = KIND_DEFAULTS[look.kind] ?? KIND_DEFAULTS.rock;
  const material = new THREE.ShaderMaterial({
    name: 'flight2-atmosphere-' + look.kind,
    vertexShader: F2_ATMOSPHERE_VERT,
    fragmentShader: injectNoise(F2_ATMOSPHERE_FRAG),
    uniforms: {
      uTime: { value: 0 },
      uSunDir: sunUniform(),
      uColor: { value: linearColor(look.atmosphereColor, def.atmoColor) },
      uStrength: { value: look.atmosphereStrength ?? def.atmo },
      uPlanetRadius: { value: 1 / 1.045 },
      uDetail: { value: 1 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
  });
  return markFlightMaterial(material, 'atmosphere');
}

// ── 3) 星环 ──────────────────────────────────────────────────────────────────
/**
 * 星环：RingGeometry(inner*R, outer*R, 192, 16)，本地 XY 平面；uPlanetRadius 必须设为 R（世界单位），
 * 与旧版一致。uInner/uOuter = ring.inner/ring.outer（以行星半径为单位）。uTime/uSunDir 同旧约定。
 * 实现：多区带（尘埃内环 / 主环 / 缝 / 外环 / 细 F 环 / 外尘）、密度波与细环缝、颗粒、冰尘色、
 * 前向/逆向散射、行星投在环上的软本影+半影+边缘折射亮边、内缘透光、HDR 亮带、软边 alpha。
 * uniforms: uTime, uSunDir, uColorA, uColorB, uInner, uOuter, uPlanetRadius, uOpacity, uSeed, uDetail。
 * 混合保持 NormalBlending + transparent + depthWrite:false + DoubleSide。
 */
export function createRingMaterial(ring: RingLook): THREE.ShaderMaterial {
  const seed = (ring.inner * 13.7 + ring.outer * 7.3 + ((ring.tilt || 0) % 0.37) * 5.0) % 97.0;
  const material = new THREE.ShaderMaterial({
    name: 'flight2-ring',
    vertexShader: F2_RING_VERT,
    fragmentShader: injectNoise(F2_RING_FRAG),
    uniforms: {
      uTime: { value: 0 },
      uSunDir: sunUniform(),
      uColorA: { value: linearColor(ring.colorA, '#c9b28f') },
      uColorB: { value: linearColor(ring.colorB, '#f2e4c8') },
      uInner: { value: ring.inner },
      uOuter: { value: ring.outer },
      uPlanetRadius: { value: 1.0 },
      uOpacity: { value: ring.opacity ?? 0.85 },
      uSeed: { value: seed },
      uDetail: { value: 1 },
    },
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  return markFlightMaterial(material, 'ring');
}

// ── 4) 星空天球 ──────────────────────────────────────────────────────────────
/**
 * 星空：5 层 3D 单元恒星（含带内增密、色温、闪烁）+ 银河带 + 冷暖星云 + 暗尘裂谷 + 银心暖光。
 * 半径 1 → scale 6000（或 40000），BackSide、depthWrite:false。建议 renderOrder 最先。
 * uniforms: uTime, uGalacticDir, uGalacticNormal。
 */
export function createSkyMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    name: 'flight2-sky',
    vertexShader: F2_SKY_VERT,
    fragmentShader: injectNoise(F2_SKY_FRAG),
    uniforms: {
      uTime: { value: 0 },
      uGalacticDir: { value: new THREE.Vector3(-0.42, 0.10, -0.90).normalize() },
      uGalacticNormal: { value: new THREE.Vector3(0.55, 0.82, -0.16).normalize() },
    },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    transparent: false,
  });
  return markFlightMaterial(material, 'sky');
}

// ── 5) 恒星本体 ──────────────────────────────────────────────────────────────
/**
 * 恒星表面：双层 Worley 米粒组织 + 大尺度对流/脊纹 + 星斑半影 + 活动区耀斑带 + 极区磁热斑 +
 * 临边昏暗 + 色球暖边/网络环 + 日冕边缘。自发光 HDR，不依赖 uSunDir。
 * uniforms: uTime, uColorA, uColorB, uColorC, uSeed, uEmissive, uDetail。
 */
export function createStarMaterial(look: PlanetLook): THREE.ShaderMaterial {
  const def = KIND_DEFAULTS[look.kind] ?? KIND_DEFAULTS.star;
  const colors = resolveColors(look);
  const material = new THREE.ShaderMaterial({
    name: 'flight2-star-' + planetSeed(look),
    vertexShader: F2_STAR_VERT,
    fragmentShader: injectNoise(F2_STAR_FRAG),
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: colors.a },
      uColorB: { value: colors.b },
      uColorC: { value: colors.c },
      uSeed: { value: planetSeed(look) },
      uEmissive: { value: look.emissive ?? def.emissive },
      uDetail: { value: 1 },
    },
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true,
  });
  return markFlightMaterial(material, 'star');
}

// ── 6) 吸积盘 ────────────────────────────────────────────────────────────────
/**
 * 吸积盘：局部 XY 平面，r=length(position.xy)；uInner/uOuter 为世界单位（root 设 r*1.45 / r*4.6）。
 * 开普勒剪切螺旋湍流 + 多尺度细丝 + 径向环纹 + 温度梯度 + 相对论多普勒增亮/蓝移红移 +
 * 内缘光子环/次级亮环 + 外缘柔化。AdditiveBlending, depthWrite:false, DoubleSide。
 * uniforms: uTime, uSeed, uInner, uOuter, uIntensity（默认 0.36）, uDetail。
 */
export function createAccretionDiskMaterial(seed: number = 1): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    name: 'flight2-accretion-disk',
    vertexShader: F2_DISK_VERT,
    fragmentShader: injectNoise(F2_DISK_FRAG),
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: Number.isFinite(seed) ? seed : 1 },
      uInner: { value: 1.0 },
      uOuter: { value: 2.6 },
      uIntensity: { value: 0.36 },
      uDetail: { value: 1 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  return markFlightMaterial(material, 'accretion-disk');
}

// ── 7) 云层壳（新增） ─────────────────────────────────────────────────────────
/**
 * createCloudMaterial(look): 用于 radius*1.02 的略大球壳（建议 1.015–1.022，与 spin 同转）。
 * 默认：transparent=true、NormalBlending（非加色）、depthWrite=false、depthTest=true、FrontSide。
 * uniforms 与行星同构：uTime, uSunDir, uColorA/B/C, uAtmoColor, uSeed, uCloud, uEmissive, uRoughness,
 * uDetail, uPlanetRadius（默认 1/1.02，仅作壳厚微调；root 可设 1/scale）。uTime/uSunDir 每帧同行星更新。
 * 建议 mesh.renderOrder = -1（先于星环 0 与大气 1）。
 * ocean/garden：旋涡云系 + 云带 + 云影；gas：高层卷云；ice：霜雾；desert：尘暴；lava：火山灰。
 * metal/crystal/moon/rock/star：直接 discard（alpha=0），root 可跳过。
 */
export function createCloudMaterial(look: PlanetLook): THREE.ShaderMaterial {
  const def = KIND_DEFAULTS[look.kind] ?? KIND_DEFAULTS.rock;
  const kind: PlanetKind = isPlanetKind(look.kind) ? look.kind : 'rock';
  const colors = resolveColors(look);
  const material = new THREE.ShaderMaterial({
    name: 'flight2-cloud-' + kind + '-' + planetSeed(look),
    vertexShader: F2_PLANET_VERT,
    fragmentShader: injectNoise(F2_CLOUD_FRAG).replace('__F2_KIND__', String(PLANET_KIND_INDEX[kind])),
    uniforms: {
      uTime: { value: 0 },
      uSunDir: sunUniform(),
      uColorA: { value: colors.a },
      uColorB: { value: colors.b },
      uColorC: { value: colors.c },
      uAtmoColor: { value: linearColor(look.atmosphereColor, def.atmoColor) },
      uSeed: { value: planetSeed(look) },
      uCloud: { value: look.cloud ?? def.cloud },
      uEmissive: { value: look.emissive ?? def.emissive },
      uRoughness: { value: look.roughness ?? def.roughness },
      uDetail: { value: 1 },
      uPlanetRadius: { value: 1 / 1.02 },
    },
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
  });
  return markFlightMaterial(material, 'cloud');
}

export const FLIGHT_WORLD_MATERIAL_ROLES = [
  'planet',
  'atmosphere',
  'ring',
  'sky',
  'star',
  'accretion-disk',
  'cloud',
] as const;
