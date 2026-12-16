// ═════════════════════════════════════════════════════════════════════════════
// flight/worldShaders.ts — 第一人称太空飞行：程序化世界材质库（Three.js 0.170）
//
// 导出：
//   createPlanetMaterial(look)         行星/卫星本体（SphereGeometry，FrontSide，不透明）
//   createAtmosphereMaterial(look)     大气壳（略大球壳，scale≈1.04；加色、BackSide、无深度写入）
//   createRingMaterial(ring)           星环（RingGeometry(inner*R, outer*R, 160, 8)，本地 XY 平面）
//   createSkyMaterial()                星空天球（半径 1 → 放大 6000；BackSide、无深度写入）
//   createStarMaterial(look)           恒星表面（自发光；不含外部 glow sprite）
//   createAccretionDiskMaterial(seed?) 黑洞吸积盘（平环网格，加色；可选）
//
// 统一约定（GLSL 见 worldGlsl.ts）：
//   · 输出 HDR 线性色（>1 合法）：应由 root 的 HDR target + Bloom + 色调映射/OutputPass 接手；
//     不要把本库颜色再当 sRGB 二次转换。look 的十六进制色已按 sRGB→线性 转换后写入 uniform。
//   · 每帧由 root 更新：
//       mat.uniforms.uTime.value = elapsedSeconds;
//       mat.uniforms.uSunDir.value.copy(sunWorldDir);   // 世界空间单位向量，方向「天体 → 太阳」
//     需要 uSunDir 的材质：planet / atmosphere / ring。sky / star / disk 只用 uTime。
//     推荐遍历场景中的 flight 材质（material.userData.flightWorld === true）统一更新：
//       if (m.uniforms.uTime) m.uniforms.uTime.value = t;
//       if (m.uniforms.uSunDir) m.uniforms.uSunDir.value.copy(sunDir);
//   · 所有颜色/seed/需求参数在创建时已写入 uniform 或 shader 常量，无每帧分配。
//   · 不修改任何 Three 内置材质；每个函数返回全新 ShaderMaterial，dispose() 由 root 负责。
//
// 接线 / 姿态（重要）：
//   planet      : SphereGeometry(R, 96, 64) + 本材质；mesh 自转即可让纹素跟着转（3D 局部噪声）。
//   atmosphere  : 与行星同心的球壳，scale 1.04（或 geometry 半径 ×1.04）。默认 BackSide + AdditiveBlending
//                 + depthWrite=false + depthTest=true，被行星遮挡，只在行星边缘外出现。uPlanetRadius
//                 默认 1/1.04（= 行星半径/壳半径）；若壳 scale=s，请设 mat.uniforms.uPlanetRadius.value = 1/s。
//                 若 root 偏爱 FrontSide 也能用（盘面只有极薄 veil，不遮本体）。
//   ring        : RingGeometry(ring.inner*R, ring.outer*R, 160, 8)，本地 XY 平面；mesh 放在行星中心，
//                 旋转使其绕赤道（如 rotation.x = -PI/2 + tilt）。必须设
//                 mat.uniforms.uPlanetRadius.value = R  ← 构造 RingGeometry 时乘的那个世界单位半径
//                 （同时用于径向归一化与行星在环上的投影阴影）；uInner/uOuter 已自动取 ring.inner/outer。
//                 可选 mat.uniforms.uOpacity.value（默认 ring.opacity ?? 0.85）。
//   sky         : SphereGeometry(1, 48, 32)，mesh.scale.setScalar(6000)，BackSide 已内置；
//                 建议 mesh.renderOrder = -1000（最先绘制）。默认 depthTest=true（需 camera.far > 6100）；
//                 若 far 小于 6100，请设 mat.depthTest = false 并保持最先绘制。天空球最好每帧跟随相机位置
//                 （star 方向 = normalize(vWorldPos - cameraPosition)，用世界位置差，因此两者都可行）。
//                 银心默认在相机初始 -Z 视线偏左上（world dir ≈ (-0.42, 0.10, -0.90)）；如相机初始朝向
//                 不同，可旋转 sky mesh，或改 uGalacticDir / uGalacticNormal（世界空间，会归一化）。
//   star        : SphereGeometry(R, 96, 64)，本材质；不依赖 uSunDir。外层 corona/glow sprite 由 root 加。
//                 可选 uEmissive 调亮度（默认 look.emissive ?? 1.0）。
//   disk        : 平环网格，本地 XY 平面，mesh 原点在黑洞中心，用 mesh.rotation 倾斜。
//                 半径约定：局部半径 r 与 uniform uInner/uOuter 比较（默认 1.0 / 2.6）。
//                 推荐 RingGeometry(1.0, 2.6, 160, 8)（可再 mesh.scale）；若几何半径不同，把 uInner/uOuter
//                 设为局部半径即可。uIntensity 默认 0.36，uSeed = seed ?? 1。
//
// look 颜色角色（PlanetLook.colorA/B/C）：
//   gas     A 暗带 · B 亮带 · C 风暴/云纹强调
//   ocean   A 深海 · B 陆地 · C 浅滩/云（云会向白中和）
//   garden  A 深海 · B 植被陆地 · C 浅滩/云
//   lava    A 玄武岩壳 · B 熔岩橙红（发光） · C 冷却斑块强调
//   ice     A 雪原 · B 蓝冰 · C 冰裂/冰晶色
//   desert  A 暗赭岩 · B 亮沙 · C 深色岩脊/阴影
//   metal   A 暗铁 · B 金属亮条带 · C 氧化锈斑
//   crystal A 深紫晶 · B 亮蓝紫晶 · C 发光裂纹/闪点
//   moon    A 亮月壤 · B 暗海 · C 溅射纹高光
//   rock    A 暗岩 · B 亮岩 · C 矿脉/强调
//   star    A 深层橙红 · B 暖金 · C 白热核/耀斑
// atmosphereColor / atmosphereStrength 缺省时按 kind 给默认；cloud = 云覆盖率(0..1)；
// emissive = 自发光倍率（lava 裂缝、crystal 闪点、ocean 荧光/极光、garden 灯火、star 亮度）；
// roughness = 0..1（越大高光越宽越弱；ocean/ice/metal/crystal 默认较低 → 锐利高光）。
// ═════════════════════════════════════════════════════════════════════════════

import * as THREE from 'three';
import type { PlanetLook, PlanetLookKind, RingLook } from './types';
import {
  FW_NOISE,
  FW_PLANET_VERT,
  FW_PLANET_FRAG,
  FW_ATMOSPHERE_VERT,
  FW_ATMOSPHERE_FRAG,
  FW_RING_VERT,
  FW_RING_FRAG,
  FW_SKY_VERT,
  FW_SKY_FRAG,
  FW_STAR_VERT,
  FW_STAR_FRAG,
  FW_DISK_VERT,
  FW_DISK_FRAG,
} from './worldGlsl';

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
  /** 材质内 rim 与大气壳的默认强度（look.atmosphereStrength 优先）。 */
  atmo: number;
  atmoColor: string;
  /** ocean / garden 的云覆盖率 0..1。 */
  cloud: number;
  emissive: number;
  roughness: number;
  /** colorA/B/C 缺省/非法时的兜底 sRGB 色。 */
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

/** 解析 #rgb / #rrggbb / #rrggbbaa 为线性 sRGB 三元组；非法则退回 fallback。 */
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
  // setRGB 默认 working color space（线性），不会再次做 sRGB 转换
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
  // 默认太阳方向：+Z 略偏上；引擎每帧应覆盖为「天体 → 太阳」的世界空间单位向量
  return { value: new THREE.Vector3(0.0, 0.25, 1.0).normalize() };
}

function markFlightMaterial(material: THREE.ShaderMaterial, role: string): THREE.ShaderMaterial {
  material.userData.flightWorld = true;
  material.userData.flightRole = role;
  return material;
}

// ────────────────────────────────────────────────────────────────────────────
// 1) 行星本体
// ────────────────────────────────────────────────────────────────────────────
/**
 * 创建行星/卫星的实体材质（SphereGeometry 网格，FrontSide，不透明）。
 * uniforms：uTime, uSunDir, uColorA/B/C, uAtmoColor, uSeed, uCloud, uEmissive, uRoughness, uAtmoStrength。
 * 当 look.kind === 'star' 时直接返回 createStarMaterial(look)（便于统一按 kind 建球体）。
 */
export function createPlanetMaterial(look: PlanetLook): THREE.ShaderMaterial {
  if (look.kind === 'star') return createStarMaterial(look);
  const kind: PlanetKind = isPlanetKind(look.kind) ? look.kind : 'rock';
  const def = KIND_DEFAULTS[kind];
  const colors = resolveColors(look);
  const atmoColor = linearColor(look.atmosphereColor, def.atmoColor);

  const fragmentShader = FW_PLANET_FRAG
    .replace('__FW_KIND__', String(PLANET_KIND_INDEX[kind]))
    .replace('__FW_NOISE__', FW_NOISE);

  const material = new THREE.ShaderMaterial({
    name: 'flight-planet-' + kind + '-' + planetSeed(look),
    vertexShader: FW_PLANET_VERT,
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
    },
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });
  return markFlightMaterial(material, 'planet');
}

// ────────────────────────────────────────────────────────────────────────────
// 2) 大气壳
// ────────────────────────────────────────────────────────────────────────────
/**
 * 创建大气球壳材质：透明加色（AdditiveBlending）、BackSide、depthWrite:false、depthTest:true。
 * 与行星同心，scale≈1.04。uniforms：uTime, uSunDir, uColor, uStrength, uPlanetRadius。
 * uPlanetRadius = 行星半径 / 壳半径（默认 1/1.04 ≈ 0.96154）；若壳的缩放不是 1.04，请按 1/scale 覆盖。
 * 光晕由屏幕空间「视线到行星中心的垂距」决定，不采集场景颜色，不需要额外贴图。
 */
export function createAtmosphereMaterial(look: PlanetLook): THREE.ShaderMaterial {
  const def = KIND_DEFAULTS[look.kind] ?? KIND_DEFAULTS.rock;
  const material = new THREE.ShaderMaterial({
    name: 'flight-atmosphere-' + look.kind,
    vertexShader: FW_ATMOSPHERE_VERT,
    fragmentShader: FW_ATMOSPHERE_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: sunUniform(),
      uColor: { value: linearColor(look.atmosphereColor, def.atmoColor) },
      uStrength: { value: look.atmosphereStrength ?? def.atmo },
      uPlanetRadius: { value: 1 / 1.04 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
  });
  return markFlightMaterial(material, 'atmosphere');
}

// ────────────────────────────────────────────────────────────────────────────
// 3) 星环
// ────────────────────────────────────────────────────────────────────────────
/**
 * 创建星环材质（RingGeometry(inner*R, outer*R, 160, 8)，本地 XY 平面，半径=length(position.xy)）。
 * 默认 NormalBlending + transparent + depthWrite:false + DoubleSide；HDR 亮带可被 Bloom 拾取。
 * uniforms：uTime, uSunDir, uColorA, uColorB, uInner, uOuter, uPlanetRadius, uOpacity, uSeed。
 * ★ 接线：ring mesh 原点须在行星中心；并设置 mat.uniforms.uPlanetRadius.value = R（世界单位，
 *   与 RingGeometry(inner*R, outer*R) 中乘的 R 相同）。uInner/uOuter 自动取 ring.inner/ring.outer。
 *   uOpacity = ring.opacity ?? 0.85。uSeed 由 ring 参数推导。
 */
export function createRingMaterial(ring: RingLook): THREE.ShaderMaterial {
  const seed = (ring.inner * 13.7 + ring.outer * 7.3 + ((ring.tilt || 0) % 0.37) * 5.0) % 97.0;
  const material = new THREE.ShaderMaterial({
    name: 'flight-ring',
    vertexShader: FW_RING_VERT,
    fragmentShader: FW_RING_FRAG.replace('__FW_NOISE__', FW_NOISE),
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
    },
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  return markFlightMaterial(material, 'ring');
}

// ────────────────────────────────────────────────────────────────────────────
// 4) 星空天球
// ────────────────────────────────────────────────────────────────────────────
/**
 * 星空天球：多重程序化恒星（三层：暗星尘 / 中亮 / 稀疏 HDR 亮星，带色温与轻微闪烁）、
 * 银河带 + 偏左银心微光 + 冷暖星云 + 暗尘带 + 深空底色。
 * 用半径 1 SphereGeometry → mesh.scale.setScalar(6000)，BackSide、depthWrite:false 已设置。
 * 建议 mesh.renderOrder = -1000；depthTest=true（camera.far 需 > 6100，否则请设 false）。
 * uniforms：uTime（必需）、uGalacticDir（银心方向，默认 -Z 偏左上）、uGalacticNormal（银道面法线）。
 * 不含太阳/镜头光晕。
 */
export function createSkyMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    name: 'flight-sky',
    vertexShader: FW_SKY_VERT,
    fragmentShader: FW_SKY_FRAG.replace('__FW_NOISE__', FW_NOISE),
    uniforms: {
      uTime: { value: 0 },
      // 默认银心：默认 -Z 视角下略偏左上；银道面法线做正交化后近似对角横贯天空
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

// ────────────────────────────────────────────────────────────────────────────
// 5) 恒星本体
// ────────────────────────────────────────────────────────────────────────────
/**
 * 恒星表面材质：米粒组织 + 耀斑亮纹 + 星斑 + 临边昏暗 + 色球暖边；自发光 HDR，不依赖 uSunDir。
 * uniforms：uTime, uColorA, uColorB, uColorC, uSeed, uEmissive（默认 look.emissive ?? 1）。
 * 只负责半径 R 的球体；外层 glow sprite / 附加光晕由 root 负责。
 */
export function createStarMaterial(look: PlanetLook): THREE.ShaderMaterial {
  const def = KIND_DEFAULTS[look.kind] ?? KIND_DEFAULTS.star;
  const colors = resolveColors(look);
  const material = new THREE.ShaderMaterial({
    name: 'flight-star-' + planetSeed(look),
    vertexShader: FW_STAR_VERT,
    fragmentShader: FW_STAR_FRAG.replace('__FW_NOISE__', FW_NOISE),
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: colors.a },
      uColorB: { value: colors.b },
      uColorC: { value: colors.c },
      uSeed: { value: planetSeed(look) },
      uEmissive: { value: look.emissive ?? def.emissive },
    },
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true,
  });
  return markFlightMaterial(material, 'star');
}

// ────────────────────────────────────────────────────────────────────────────
// 6) 吸积盘（可选）
// ────────────────────────────────────────────────────────────────────────────
/**
 * 黑洞吸积盘材质：透明加色平环（默认 AdditiveBlending, depthWrite:false, DoubleSide）。
 * 局部 XY 平面，r=length(position.xy)；mesh 原点须位于黑洞中心（倾斜用 mesh.rotation）。
 * 开普勒剪切（r^-3/2 角速度）+ 暖金→白热温度梯度 + 多普勒增亮 + 内缘光子环。
 * uniforms：uTime（必需）, uSeed, uInner（默认 1.0）, uOuter（默认 2.6）, uIntensity（默认 0.36；可按曝光需要调 0.2–0.7）。
 * 半径：请让几何体的局部半径落在 [uInner, uOuter]，例如 RingGeometry(1.0, 2.6, 160, 8) 后 mesh.scale 调整。
 */
export function createAccretionDiskMaterial(seed: number = 1): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    name: 'flight-accretion-disk',
    vertexShader: FW_DISK_VERT,
    fragmentShader: FW_DISK_FRAG.replace('__FW_NOISE__', FW_NOISE),
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: Number.isFinite(seed) ? seed : 1 },
      uInner: { value: 1.0 },
      uOuter: { value: 2.6 },
      uIntensity: { value: 0.36 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  return markFlightMaterial(material, 'accretion-disk');
}

// 仅文档用途：提醒 root 可批量更新全部 flight 材质 uTime/uSunDir（不参与运行逻辑）。
export const FLIGHT_WORLD_MATERIAL_ROLES = [
  'planet',
  'atmosphere',
  'ring',
  'sky',
  'star',
  'accretion-disk',
] as const;
