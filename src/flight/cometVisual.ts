// ─────────────────────────────────────────────────────────────────────────────
// 远客 PILGRIM · 飞行模式 3D 彗星视觉模块（独立组件，不依赖 FlightEngine）
//
//   import { createCometVisual } from './cometVisual';
//   const comet = createCometVisual(7); scene.add(comet.group);
//   // 每帧（模拟与相机更新之后）：comet.update(time, cometPos, starPos, camera);
//
// 全程序化：脏雪双叶核（顶点位移 + 三叶噪声法线 + 冰脊/深裂/冷蓝裂隙）、多层彗发、
// 5 道喷流、笔直蓝白离子尾（9 条朝向相机的流动丝带）、弯曲金白尘埃尾（6 层扇形丝带 +
// GPU 尘粒）、彗发外雾与喷流粒子。零贴图/零外部资源；几何只创建一次。
// 所有透明材质：AdditiveBlending + depthWrite=false；不透明核写深度。
// 亮度在 ACES + UnrealBloom 的 HDR 管线里标定（线性输出，峰值约 2–7）。
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export interface CometVisual {
  group: THREE.Group;
  update(time: number, cometPos: THREE.Vector3, starPos: THREE.Vector3, camera: THREE.Camera): void;
  dispose(): void;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ── 确定性 CPU 3D 值噪声：只用于在初始化时雕刻核的轮廓 ─────────────────────
function hash3i(ix: number, iy: number, iz: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(iz | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const n000 = hash3i(ix, iy, iz), n100 = hash3i(ix + 1, iy, iz);
  const n010 = hash3i(ix, iy + 1, iz), n110 = hash3i(ix + 1, iy + 1, iz);
  const n001 = hash3i(ix, iy, iz + 1), n101 = hash3i(ix + 1, iy, iz + 1);
  const n011 = hash3i(ix, iy + 1, iz + 1), n111 = hash3i(ix + 1, iy + 1, iz + 1);
  const x00 = n000 + (n100 - n000) * ux, x10 = n010 + (n110 - n010) * ux;
  const x01 = n001 + (n101 - n001) * ux, x11 = n011 + (n111 - n011) * ux;
  const y0 = x00 + (x10 - x00) * uy, y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}
function fbm3c(x: number, y: number, z: number, oct = 4): number {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise3(x, y, z); n += a;
    x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; z = z * 2.03 + 5.7; a *= 0.5;
  }
  return s / n;
}
function ridged3c(x: number, y: number, z: number, oct = 4): number {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    const v = 1 - Math.abs(2 * vnoise3(x, y, z) - 1);
    s += a * v * v; n += a;
    x = x * 2.07 + 13.3; y = y * 2.07 + 7.7; z = z * 2.07 + 3.1; a *= 0.5;
  }
  return s / n;
}

// ── 不规则「脏雪核」几何：双叶接触 + 冰脊 + 深裂 + 陨坑 ─────────────────────
// 在单位方向球上求双椭球并集边界（解析射线步进 + 二分），再叠加脊/沟/坑位移。
function nucleusBoundary(dx: number, dy: number, dz: number): number {
  const field = (t: number): number => {
    const px = dx * t, py = dy * t, pz = dz * t;
    const l1 = 1 - (((px + 0.13) / 0.63) ** 2 + ((py - 0.02) / 0.55) ** 2 + ((pz + 0.21) / 0.61) ** 2);
    const l2 = 1 - (((px - 0.29) / 0.46) ** 2 + ((py + 0.03) / 0.42) ** 2 + ((pz - 0.33) / 0.46) ** 2);
    const l3 = 1 - (((px - 0.02) / 0.34) ** 2 + ((py + 0.30) / 0.30) ** 2 + ((pz + 0.05) / 0.36) ** 2);
    return Math.max(l1, l2, l3 * 0.92);
  };
  let hi = 1.8, lo = hi;
  for (let t = 1.8; t > 0.25; t -= 0.012) {
    if (field(t) >= 0) { lo = t; hi = t + 0.012; break; }
    lo = t;
  }
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) * 0.5;
    if (field(mid) >= 0) lo = mid; else hi = mid;
  }
  return lo;
}
const CRATER1 = new THREE.Vector3(0.52, 0.38, 0.76).normalize();
const CRATER2 = new THREE.Vector3(-0.62, -0.28, 0.73).normalize();
function craterBowl(c: number, radius: number, rimW: number): number {
  const ang = Math.acos(Math.min(1, Math.max(-1, c)));
  const inner = 1 - smoothstep(radius * 0.08, radius, ang);
  const rim = Math.exp(-(((ang - radius) / rimW) ** 2));
  return -0.115 * inner * inner + 0.045 * rim;
}
function buildNucleusGeometry(radius: number): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, 5);
  const merged = mergeVertices(ico, 1e-5);
  ico.dispose();
  const pos = merged.getAttribute('position') as THREE.BufferAttribute;
  const n = pos.count;
  const out = new Float32Array(n * 3);
  const d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    d.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    const x = d.x, y = d.y, z = d.z;
    let t = nucleusBoundary(x, y, z);
    // 大尺度双叶/肩部起伏
    const big = fbm3c(x * 1.35 + 4.1, y * 1.35 - 2.2, z * 1.35 + 7.7, 3);
    // 冰脊：脊状噪声的尖锐山脊
    const ridge = ridged3c(x * 2.25 + 11.2, y * 2.25 + 4.1, z * 2.25 - 8.7, 4);
    // 深裂：噪声零值附近的窄沟（挖出裂缝）
    const tf = fbm3c(x * 3.05 + 21.0, y * 3.05 + 13.0, z * 3.05 + 5.0, 4);
    const trench = Math.pow(Math.max(0, 1 - Math.abs(2 * tf - 1) * 2.2), 3);
    const tf2 = fbm3c(x * 6.2 + 31.0, y * 6.2 + 17.0, z * 6.2 + 3.0, 3);
    const trench2 = Math.pow(Math.max(0, 1 - Math.abs(2 * tf2 - 1) * 2.8), 4);
    // 陨坑（碗 + 环脊）
    const c1 = x * CRATER1.x + y * CRATER1.y + z * CRATER1.z;
    const c2 = x * CRATER2.x + y * CRATER2.y + z * CRATER2.z;
    const cr = craterBowl(c1, 0.34, 0.055) + craterBowl(c2, 0.21, 0.04) * 0.7;
    // 中/细尺度岩块起伏
    const med = fbm3c(x * 5.4 + 3.3, y * 5.4 + 8.8, z * 5.4 - 1.2, 3);
    t *= 1 + 0.17 * (ridge - 0.42) + 0.10 * (big - 0.5) + 0.05 * (med - 0.5);
    t *= 1 - 0.115 * trench - 0.055 * trench2 + cr;
    // 轻微压扁 Y 轴，呈现翻滚的土豆/花生轮廓
    const px = x * t * radius, py = y * t * radius * 0.93, pz = z * t * radius;
    out[i * 3] = px; out[i * 3 + 1] = py; out[i * 3 + 2] = pz;
  }
  let maxR2 = 1e-6;
  for (let i = 0; i < n; i++) {
    const d2 = out[i * 3] * out[i * 3] + out[i * 3 + 1] * out[i * 3 + 1] + out[i * 3 + 2] * out[i * 3 + 2];
    if (d2 > maxR2) maxR2 = d2;
  }
  const norm = (radius * 1.06) / Math.sqrt(maxR2);
  for (let i = 0; i < out.length; i++) out[i] *= norm;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
  const idx = merged.getIndex();
  if (idx) geo.setIndex(idx.clone());
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  merged.dispose();
  return geo;
}

// ── GLSL 公共噪声 ─────────────────────────────────────────────────────────────
const NOISE2 = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm2(vec2 p) {
  float s = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise2(p);
    p = p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return s / 0.9375;
}
`;

const NOISE3 = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float s = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise3(p);
    p = p * 2.03 + vec3(17.1, 9.2, 5.7);
    a *= 0.5;
  }
  return s / 0.9375;
}
`;

// ── 脏雪核：顶点/片元 ────────────────────────────────────────────────────────
const NUCLEUS_VERT = /* glsl */ `
varying vec3 vObjPos;
varying vec3 vObjNormal;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vAxX;
varying vec3 vAxY;
varying vec3 vAxZ;
void main() {
  vObjPos = position;
  vObjNormal = normal;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  mat3 m = mat3(modelMatrix[0].xyz, modelMatrix[1].xyz, modelMatrix[2].xyz);
  vWorldNormal = normalize(m * normal);
  vAxX = normalize(m * vec3(1.0, 0.0, 0.0));
  vAxY = normalize(m * vec3(0.0, 1.0, 0.0));
  vAxZ = normalize(m * vec3(0.0, 0.0, 1.0));
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const NUCLEUS_FRAG = /* glsl */ `
uniform float uTime;
uniform float uRadius;
uniform float uActivity;
uniform vec3 uSunDir;
varying vec3 vObjPos;
varying vec3 vObjNormal;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vAxX;
varying vec3 vAxY;
varying vec3 vAxZ;
${NOISE3}

float terr(vec3 q) {
  float a = fbm3(q * 3.3 + 7.1);
  float r = 1.0 - abs(2.0 * vnoise3(q * 5.2 + 21.0) - 1.0);
  float c = fbm3(q * 10.5 + 3.0);
  return a * 0.55 + r * 0.30 + c * 0.15;
}
float fissure(vec3 q) {
  vec3 w = q + 0.18 * vec3(fbm3(q * 2.0 + 13.0), fbm3(q * 2.0 + 37.0), fbm3(q * 2.0 + 61.0));
  float f1 = fbm3(w * 2.2 + 4.0);
  float c1 = 1.0 - smoothstep(0.0, 0.042, abs(f1 - 0.5));
  float f2 = fbm3(w * 5.2 + 19.0);
  float c2 = 1.0 - smoothstep(0.0, 0.03, abs(f2 - 0.5));
  float mask = smoothstep(0.30, 0.62, fbm3(q * 1.4 + 77.0));
  return clamp((c1 + c2 * 0.7) * mask, 0.0, 1.0);
}

void main() {
  vec3 q = vObjPos / uRadius;
  vec3 Ng = normalize(vWorldNormal);
  // 由三叶高度场梯度得到的细节法线（随核一起翻滚，不用贴图）
  float e = 0.035;
  float h0 = terr(q);
  vec3 g = vec3(terr(q + vec3(e, 0.0, 0.0)) - h0, terr(q + vec3(0.0, e, 0.0)) - h0, terr(q + vec3(0.0, 0.0, e)) - h0) / e;
  vec3 gW = vAxX * g.x + vAxY * g.y + vAxZ * g.z;
  vec3 N = normalize(Ng - 0.52 * (gW - Ng * dot(gW, Ng)));

  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndl = dot(N, L);
  float wrap = clamp((ndl + 0.28) / 1.28, 0.0, 1.0);
  float diff = clamp(ndl, 0.0, 1.0);

  float big = fbm3(q * 1.7 + vec3(3.1, 1.7, 9.2));
  float med = fbm3(q * 4.1 + vec3(8.3, 2.9, 1.4));
  float rid = 1.0 - abs(2.0 * fbm3(q * 3.4 + vec3(11.0, 4.0, 7.0)) - 1.0);
  float fine = fbm3(q * 17.0 + 5.0);
  float cr = fissure(q);

  float ice = smoothstep(0.50, 0.78, big + 0.20 * (rid - 0.5) + 0.10 * (med - 0.5));
  float frost = smoothstep(0.68, 0.92, rid) * smoothstep(0.40, 0.70, med) * (0.35 + 0.65 * ice);

  vec3 rockA = vec3(0.085, 0.055, 0.038);
  vec3 rockB = vec3(0.30, 0.19, 0.115);
  vec3 rockC = vec3(0.135, 0.13, 0.13);
  vec3 iceA = vec3(0.27, 0.38, 0.48);
  vec3 iceB = vec3(0.60, 0.73, 0.85);

  vec3 alb = mix(rockA, rockB, med);
  alb = mix(alb, rockC, smoothstep(0.45, 0.8, fine) * 0.35);
  alb = mix(alb, mix(iceA, iceB, smoothstep(0.3, 0.8, fine)), ice);
  alb = mix(alb, vec3(0.78, 0.87, 0.96), frost * 0.75);
  alb *= 1.0 - 0.74 * cr;

  vec3 sunCol = vec3(1.0, 0.93, 0.83);
  vec3 lit = alb * sunCol * (diff * 1.5 + wrap * 0.30);

  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float sp = pow(ndh, mix(24.0, 130.0, ice)) * (0.20 + 0.95 * ice + 0.85 * frost);
  lit += sunCol * sp * (0.30 + 0.28 * ice);
  lit += vec3(0.55, 0.72, 0.9) * pow(ndh, 9.0) * 0.08 * (0.3 + ice);

  vec3 amb = vec3(0.090, 0.072, 0.055) + vec3(0.030, 0.070, 0.105) * uActivity;
  lit += alb * amb;

  // 临边冷光 + 逆光前向散射（相机在背日侧看向烛龙时辉光更强）
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  float backlit = clamp(dot(V, -L), 0.0, 1.0);
  lit += vec3(0.34, 0.66, 0.95) * fres * (0.20 + 0.80 * backlit + 0.22 * ice) * (0.16 + 0.22 * uActivity);

  // 深裂中的冷蓝/青气体自发光，随近日点活动呼吸
  float pulse = 0.62 + 0.38 * sin(uTime * 0.85 + q.y * 4.5 + q.x * 3.0 + q.z * 2.0);
  vec3 gasCol = mix(vec3(0.12, 0.62, 1.0), vec3(0.42, 1.0, 0.82), smoothstep(0.3, 0.8, med));
  lit += gasCol * cr * (0.6 + 2.2 * uActivity) * (0.45 + 0.55 * pulse) * 0.85;

  gl_FragColor = vec4(lit, 1.0);
}
`;

// ── 离子尾：9 条朝向相机的流动丝带（细长、蓝白、丝状/波动/断流） ───────────────
const ION_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uAntiSun;
uniform vec3 uTrailDir;
uniform vec3 uLatDir;
uniform vec3 uCamLocal;
uniform float uIonLen;
uniform float uRadius;
uniform float uWidthScale;
uniform float uWave;
attribute float aSeed;
attribute vec3 aOff;
attribute float aBright;
varying vec2 vUv;
varying float vSeed;
varying float vBright;

float h11(float n) { return fract(sin(n * 12.9898) * 43758.5453 + 0.5); }

vec3 ionCenter(float s, float sd) {
  float r1 = h11(sd + 1.3);
  float r2 = h11(sd * 2.3 + 5.1);
  float L = uIonLen;
  float arc = 0.030 + 0.035 * r1;
  vec3 c = uAntiSun * (L * s) + uTrailDir * (L * arc * s * s);
  float wav = sin(s * (7.0 + 4.0 * r1) + uTime * (0.32 + 0.25 * r2) + sd * 2.3);
  float wav2 = sin(s * (16.0 + 5.0 * r2) - uTime * 0.50 + sd * 1.1);
  c += uLatDir * (L * 0.013 * (wav + 0.35 * wav2) * pow(s, 1.35) * uWave);
  c += uTrailDir * (L * 0.010 * wav2 * s * uWave);
  float off = uRadius * (0.25 + 3.2 * pow(s, 0.72));
  c += uLatDir * (aOff.x * off) + uTrailDir * (aOff.y * off);
  return c;
}

void main() {
  float s = clamp(position.x, 0.0, 1.0);
  float v = position.y;
  vec3 c = ionCenter(s, aSeed);
  vec3 c1 = ionCenter(min(s + 0.008, 1.0), aSeed);
  vec3 c0 = ionCenter(max(s - 0.008, 0.0), aSeed);
  vec3 tan = normalize(c1 - c0 + vec3(1e-6));
  vec3 toCam = uCamLocal - c;
  vec3 side = normalize(cross(tan, toCam) + vec3(1e-6));
  float hw = uRadius * aOff.z * (0.20 + 2.0 * pow(s, 0.85)) * uWidthScale;
  vec3 pos = c + side * (v * hw);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  vUv = vec2(s, v);
  vSeed = aSeed;
  vBright = aBright;
}
`;

const ION_FRAG = /* glsl */ `
uniform float uTime;
uniform float uGain;
varying vec2 vUv;
varying float vSeed;
varying float vBright;
${NOISE2}
void main() {
  float s = vUv.x;
  float v = vUv.y;
  float sd = vSeed;
  float flow = uTime * (0.45 + 0.15 * fract(sd * 3.7));
  float n1 = fbm2(vec2(v * 1.5 + sd * 2.0, s * 9.0 - flow * 2.2));
  float n2 = fbm2(vec2(v * 4.0 + sd, s * 22.0 - flow * 3.6));
  float lane = sin(v * 7.0 + sd * 4.0 + sin(s * 13.0 - flow * 1.2 + sd) * 1.3 + s * 3.0);
  float fil = pow(max(0.0, 1.0 - abs(lane) * 0.85), 6.0);
  float fil2 = pow(max(0.0, 1.0 - abs(sin(v * 12.0 - sd * 2.0 + s * 9.0 + flow * 0.7)) * 0.9), 8.0);
  float knotN = vnoise2(vec2(s * 11.0 - flow * 2.2 + sd * 7.3, sd * 5.1));
  float knots = smoothstep(0.20, 0.58, knotN);
  float gap = smoothstep(0.10, 0.38, fbm2(vec2(s * 7.0 - flow * 1.7 + sd * 11.0, 2.3 + sd)));
  float av = abs(v);
  float body = pow(max(0.0, 1.0 - av), 2.4) * (0.35 + 0.65 * n1);
  float spine = exp(-av * av * 28.0) * (0.8 + 0.5 * n2);
  float strand = fil * 0.8 + fil2 * 0.45;
  float profile = body * 0.6 + spine * 0.9 + strand * body * 1.5;
  float rootFade = smoothstep(0.0, 0.025, s);
  float tipFade = 1.0 - smoothstep(0.45, 1.0, s);
  float fade = rootFade * tipFade;
  vec3 cCore = vec3(0.55, 0.86, 1.0);
  vec3 cMid = vec3(0.16, 0.50, 1.0);
  vec3 cEdge = vec3(0.10, 0.24, 0.85);
  vec3 col = mix(cMid, cCore, clamp(spine * 1.3 + n2 * 0.5, 0.0, 1.0));
  col = mix(col, cEdge, smoothstep(0.35, 1.0, av));
  col += vec3(0.22, 0.10, 0.5) * (1.0 - knots) * 0.3;
  float inten = profile * fade * knots * gap * vBright * uGain * 0.72;
  gl_FragColor = vec4(col * inten, 1.0);
}
`;

// ── 尘埃尾：6 层弯曲扇形丝带（金白→琥珀→暗玫瑰；颗粒 + 流线 + 内亮外淡） ─────
const DUST_CORE = /* glsl */ `
float h11(float n) { return fract(sin(n * 12.9898) * 43758.5453 + 0.5); }
vec3 dustCenter(float s, float sd) {
  float r1 = h11(sd + 0.7);
  float r2 = h11(sd * 2.3 + 1.7);
  float L = uDustLen;
  float thmax = mix(0.66, 0.96, r1) * uDustBend;
  const int N = 12;
  float ds = s / float(N);
  float x = 0.0, y = 0.0;
  for (int i = 0; i < N; i++) {
    float sm = (float(i) + 0.5) * ds;
    float th = thmax * pow(sm, 0.95);
    x += cos(th) * ds;
    y += sin(th) * ds;
  }
  vec3 c = uAntiSun * (L * x) + uTrailDir * (L * y);
  float lat = (r2 - 0.5) * 0.18;
  c += uLatDir * (L * lat * s * s + L * 0.04 * sin(s * 4.0 + sd * 2.0) * s * s);
  c += uAntiSun * (L * aOff.y * s) + uTrailDir * (L * aOff.x * 0.16 * s * s);
  return c;
}
`;

const DUST_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uAntiSun;
uniform vec3 uTrailDir;
uniform vec3 uLatDir;
uniform vec3 uCamLocal;
uniform float uDustLen;
uniform float uDustBend;
uniform float uRadius;
uniform float uWidthScale;
attribute float aSeed;
attribute vec3 aOff;
attribute float aBright;
varying vec2 vUv;
varying float vSeed;
varying float vBright;
${DUST_CORE}
void main() {
  float s = clamp(position.x, 0.0, 1.0);
  float v = position.y;
  vec3 c = dustCenter(s, aSeed);
  vec3 tan = normalize(dustCenter(min(s + 0.01, 1.0), aSeed) - dustCenter(max(s - 0.01, 0.0), aSeed) + vec3(1e-6));
  vec3 toCam = uCamLocal - c;
  vec3 side = normalize(cross(tan, toCam) + vec3(1e-6));
  float hw = (uRadius * (1.2 + 2.2 * pow(s, 0.8)) + uDustLen * 0.075 * pow(s, 1.2)) * aOff.z * uWidthScale;
  vec3 pos = c + side * (v * hw) + uLatDir * (v * hw * 0.18 * sin(s * 3.0 + aSeed));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  vUv = vec2(s, v);
  vSeed = aSeed;
  vBright = aBright;
}
`;

const DUST_FRAG = /* glsl */ `
uniform float uTime;
uniform float uGain;
varying vec2 vUv;
varying float vSeed;
varying float vBright;
${NOISE2}
void main() {
  float s = vUv.x, v = vUv.y, sd = vSeed;
  float flow = uTime * 0.14;
  float nA = fbm2(vec2(v * 2.1 + sd * 4.0, s * 3.0 - flow * 1.7 + sd));
  float nB = fbm2(vec2(v * 5.0 + sd * 8.0 - s * 1.5, s * 6.5 - flow * 2.6));
  float nC = vnoise2(vec2(v * 26.0 + s * 9.0, s * 44.0 - flow * 5.0 + sd * 9.0));
  float nD = vnoise2(vec2(v * 52.0 + sd * 3.0, s * 90.0 - flow * 7.0));
  float lane1 = sin(v * 4.6 + sd * 3.1 + s * 1.6 + nA * 2.0);
  float lane2 = sin(v * 9.0 - sd + s * 2.3 + nB * 3.0);
  float ray1 = pow(max(0.0, 1.0 - abs(lane1) * 0.95), 4.0);
  float ray2 = pow(max(0.0, 1.0 - abs(lane2) * 0.95), 6.0);
  float av = abs(v);
  float edge = 1.0 - smoothstep(0.55, 1.0, av);
  float prof = pow(max(0.0, 1.0 - av), 2.2);
  float density = prof * (0.22 + 0.95 * nA) + ray1 * 0.45 * edge + ray2 * 0.22 * edge;
  float grain = smoothstep(0.35, 0.86, nC * 0.7 + nD * 0.45);
  float dust = density * (0.5 + 0.65 * grain) + grain * prof * 0.55 + grain * ray1 * 0.55 * edge;
  float rootFade = smoothstep(0.0, 0.10, s) * mix(0.45, 1.0, smoothstep(0.06, 0.35, s));
  float outerFade = 1.0 - smoothstep(0.50, 1.0, s);
  float fade = rootFade * pow(outerFade, 1.25);
  vec3 cHot = vec3(1.0, 0.88, 0.68);
  vec3 cGold = vec3(1.0, 0.64, 0.30);
  vec3 cAmber = vec3(0.78, 0.36, 0.16);
  vec3 cRose = vec3(0.40, 0.16, 0.10);
  vec3 col = mix(cHot, cGold, smoothstep(0.0, 0.30, s));
  col = mix(col, cAmber, smoothstep(0.30, 0.70, s) * 0.9 + 0.1 * (1.0 - edge));
  col = mix(col, cRose, smoothstep(0.72, 1.0, s) * 0.85);
  col = mix(col, cHot, clamp(ray1 * 0.55 + prof * 0.35, 0.0, 1.0) * (1.0 - smoothstep(0.1, 0.9, s) * 0.7));
  float inten = dust * fade * vBright * uGain * 0.28;
  gl_FragColor = vec4(col * inten, 1.0);
}
`;

// ── 喷流：5 道短锥形羽流（每道 3 条丝带，朝向相机，弯向背日） ─────────────────
const JET_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uAntiSun;
uniform vec3 uTrailDir;
uniform vec3 uLatDir;
uniform vec3 uCamLocal;
uniform float uRadius;
uniform float uJetSize;
attribute vec3 aJetCoef;
attribute float aJetLen;
attribute float aJetW;
attribute float aSeed;
attribute float aBright;
varying vec2 vUv;
varying float vSeed;
varying float vBright;

vec3 jetCenter(float s, vec3 origin, vec3 jdir, float L, float sd) {
  vec3 c = origin + jdir * (L * s) + uAntiSun * (L * 0.30 * s * s) + uTrailDir * (L * 0.08 * s * s);
  c += uLatDir * (L * 0.05 * sin(s * 6.0 + sd * 4.0 + uTime * 0.55) * s);
  c += uTrailDir * (L * 0.035 * cos(s * 5.0 + sd * 3.0 - uTime * 0.45) * s);
  return c;
}

void main() {
  float s = clamp(position.x, 0.0, 1.0);
  float v = position.y;
  vec3 jdir = normalize(uAntiSun * aJetCoef.x + uTrailDir * aJetCoef.y + uLatDir * aJetCoef.z);
  vec3 camDir = normalize(uCamLocal + vec3(1e-5));
  jdir = normalize(jdir + camDir * 0.16);
  float L = aJetLen * uRadius * uJetSize;
  vec3 origin = jdir * uRadius * 0.74;
  vec3 c = jetCenter(s, origin, jdir, L, aSeed);
  vec3 tan = normalize(jetCenter(min(s + 0.02, 1.0), origin, jdir, L, aSeed) - jetCenter(max(s - 0.02, 0.0), origin, jdir, L, aSeed) + vec3(1e-6));
  vec3 toCam = uCamLocal - c;
  vec3 side = normalize(cross(tan, toCam) + vec3(1e-6));
  float hw = uRadius * aJetW * (0.22 + 1.5 * pow(s, 1.15)) * uJetSize;
  vec3 pos = c + side * (v * hw);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  vUv = vec2(s, v);
  vSeed = aSeed;
  vBright = aBright;
}
`;

const JET_FRAG = /* glsl */ `
uniform float uTime;
uniform float uGain;
varying vec2 vUv;
varying float vSeed;
varying float vBright;
${NOISE2}
void main() {
  float s = vUv.x, v = vUv.y, sd = vSeed;
  float flow = uTime * 1.15 + sd;
  float n1 = fbm2(vec2(v * 2.0 + sd * 3.1, s * 7.0 - flow * 1.8));
  float n2 = fbm2(vec2(v * 5.5 - sd, s * 16.0 - flow * 2.7));
  float av = abs(v);
  float body = pow(max(0.0, 1.0 - av), 2.2);
  float core = exp(-av * av * 20.0);
  float prof = body * (0.35 + 0.9 * n1) + core * 0.85;
  float knots = 0.6 + 0.4 * sin(s * 16.0 - flow * 5.0 + sd * 4.0);
  float fade = smoothstep(0.0, 0.04, s) * (1.0 - smoothstep(0.45, 1.0, s));
  vec3 c = mix(vec3(0.30, 0.66, 1.0), vec3(0.82, 0.96, 1.0), clamp(core * 1.1 + n2 * 0.4, 0.0, 1.0));
  float inten = prof * fade * (0.45 + 0.65 * n1) * knots * vBright * uGain * 0.32;
  gl_FragColor = vec4(c * inten, 1.0);
}
`;

// ── 彗发：朝向相机的多层加色光晕 billboard（内焰 / 湍流中层 / 外雾 / 宽幕） ──
const HALO_VERT = /* glsl */ `
uniform float uSize;
uniform vec3 uCenterLocal;
varying vec2 vUv;
void main() {
  vUv = position.xy * 2.0;
  vec4 mv = modelViewMatrix * vec4(uCenterLocal, 1.0);
  mv.xy += position.xy * 2.0 * uSize;
  gl_Position = projectionMatrix * mv;
}
`;

const HALO_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uFalloff;
uniform float uTurb;
uniform float uGain;
uniform vec3 uColorHot;
uniform vec3 uColorMid;
uniform vec3 uColorOuter;
varying vec2 vUv;
${NOISE2}
void main() {
  vec2 p = vUv;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float n1 = fbm2(vec2(cos(ang) * 1.7 + uSeed * 7.0, sin(ang) * 1.7 + uSeed * 3.0) + vec2(r * 3.0, -uTime * 0.11));
  float n2 = fbm2(p * 2.7 + vec2(uSeed * 4.0, uSeed * 1.3) + vec2(uTime * 0.02, -uTime * 0.07));
  float wisp = 0.55 + 0.55 * n1 + 0.4 * n2;
  wisp = mix(1.0, wisp, uTurb);
  float prof = exp(-r * r * uFalloff);
  float edge = 1.0 - smoothstep(0.72, 1.0, r);
  float core = exp(-r * r * 26.0);
  vec3 col = mix(uColorOuter, uColorMid, smoothstep(0.08, 0.55, r));
  col = mix(col, uColorHot, clamp(core * 1.3, 0.0, 1.0));
  float inten = prof * edge * wisp * uGain;
  gl_FragColor = vec4(col * inten, 1.0);
}
`;

// ── 尘粒 / 彗发微尘：GPU 点精灵（沿尘埃尾中心线外流，不重建几何） ─────────────
const POINT_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uAntiSun;
uniform vec3 uTrailDir;
uniform vec3 uLatDir;
uniform vec3 uCamLocal;
uniform float uDustLen;
uniform float uDustBend;
uniform float uRadius;
uniform float uWidthScale;
uniform float uGain;
uniform float uMoteGain;
uniform float uResY;
uniform float uVis;
attribute vec4 aSeed;
attribute float aKind;
attribute float aSize;
varying vec3 vColor;
varying float vFade;

float h11(float n) { return fract(sin(n * 12.9898) * 43758.5453 + 0.5); }
vec3 dustPtsCenter(float s, float sd) {
  float r1 = h11(sd + 0.7);
  float r2 = h11(sd * 2.3 + 1.7);
  float L = uDustLen;
  float thmax = mix(0.66, 0.96, r1) * uDustBend;
  const int N = 12;
  float ds = s / float(N);
  float x = 0.0, y = 0.0;
  for (int i = 0; i < N; i++) {
    float sm = (float(i) + 0.5) * ds;
    float th = thmax * pow(sm, 0.95);
    x += cos(th) * ds;
    y += sin(th) * ds;
  }
  vec3 c = uAntiSun * (L * x) + uTrailDir * (L * y);
  float lat = (r2 - 0.5) * 0.18;
  c += uLatDir * (L * lat * s * s + L * 0.04 * sin(s * 4.0 + sd * 2.0) * s * s);
  return c;
}

void main() {
  vec3 pos = vec3(0.0);
  vec3 col = vec3(1.0);
  float fade = 1.0;
  if (aKind < 0.5) {
    float sd = 3.0 + aSeed.w * 23.0;
    float s = fract(aSeed.x + uTime * (0.006 + 0.008 * aSeed.w));
    vec3 c = dustPtsCenter(s, sd);
    vec3 tan = normalize(dustPtsCenter(min(s + 0.01, 1.0), sd) - dustPtsCenter(max(s - 0.01, 0.0), sd) + vec3(1e-6));
    vec3 side = normalize(cross(tan, uCamLocal - c) + vec3(1e-6));
    float hw = (uRadius * (1.2 + 2.2 * pow(s, 0.8)) + uDustLen * 0.075 * pow(s, 1.2)) * uWidthScale;
    pos = c + side * (aSeed.y * hw * 1.05) + uLatDir * (aSeed.z * hw * 0.55);
    fade = smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.55, 1.0, s));
    fade *= 0.55 + 0.45 * sin(uTime * (0.7 + aSeed.w * 1.3) + aSeed.w * 40.0);
    fade *= uGain;
    col = mix(vec3(1.0, 0.86, 0.62), vec3(1.0, 0.62, 0.30), s) * (0.75 + 0.6 * aSeed.w);
  } else {
    float ang = aSeed.x * 6.2832 + uTime * 0.06 * (aSeed.w - 0.3);
    float rad = uRadius * (1.25 + 3.4 * fract(aSeed.y + 0.5));
    pos = vec3(cos(ang) * rad, aSeed.z * rad * 0.75, sin(ang) * rad);
    pos += uAntiSun * (uRadius * 0.65 * fract(aSeed.w * 7.3));
    fade = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(uTime * (0.8 + aSeed.w * 2.0) + aSeed.w * 31.0), 2.0);
    fade *= uMoteGain;
    col = vec3(0.62, 0.90, 1.0);
  }
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(0.1, -mv.z);
  gl_PointSize = clamp(aSize * uVis * projectionMatrix[1][1] * uResY * 0.5 / dist, 1.0, 20.0);
  vColor = col;
  vFade = fade;
}
`;

const POINT_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vFade;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  float a = pow(max(0.0, 1.0 - d), 2.2);
  float hot = pow(max(0.0, 1.0 - d), 5.0);
  gl_FragColor = vec4(vColor * (0.4 + 0.9 * hot) * a * vFade, 1.0);
}
`;

// ─────────────────────────────────────────────────────────────────────────────
// 几何装配 + 运行时更新
// ─────────────────────────────────────────────────────────────────────────────
interface StripDef { seed: number; off: [number, number, number]; bright: number; }
interface JetDef { coef: [number, number, number]; len: number; w: number; bright: number; }

const ION_STRIPS: StripDef[] = [
  { seed: 0.3, off: [0.0, 0.0, 0.55], bright: 1.55 },
  { seed: 1.7, off: [0.28, 0.22, 1.0], bright: 0.9 },
  { seed: 2.9, off: [-0.32, 0.26, 1.15], bright: 0.85 },
  { seed: 4.4, off: [0.78, -0.35, 1.8], bright: 0.58 },
  { seed: 5.8, off: [-0.86, 0.32, 2.1], bright: 0.52 },
  { seed: 7.6, off: [0.05, 0.05, 4.2], bright: 0.17 },
  { seed: 9.9, off: [-0.62, 0.52, 0.5], bright: 0.8 },
  { seed: 11.4, off: [0.46, 0.56, 0.42], bright: 0.72 },
  { seed: 14.2, off: [0.15, -0.60, 0.62], bright: 0.55 },
];

const DUST_STRIPS: StripDef[] = [
  { seed: 0.7, off: [0.0, 0.0, 1.0], bright: 1.0 },
  { seed: 2.9, off: [0.10, 0.03, 0.82], bright: 0.62 },
  { seed: 5.1, off: [-0.09, -0.03, 0.70], bright: 0.5 },
  { seed: 7.4, off: [0.03, 0.0, 0.30], bright: 1.25 },
  { seed: 9.8, off: [0.20, 0.06, 1.12], bright: 0.26 },
  { seed: 12.6, off: [-0.18, 0.05, 0.46], bright: 0.42 },
];

const JET_DEFS: JetDef[] = [
  { coef: [0.30, 0.62, 0.72], len: 8.0, w: 1.05, bright: 1.0 },
  { coef: [-0.55, 0.25, -0.78], len: 6.0, w: 0.90, bright: 0.85 },
  { coef: [0.15, 0.92, -0.35], len: 5.2, w: 0.80, bright: 0.70 },
  { coef: [0.62, -0.25, -0.72], len: 4.4, w: 0.75, bright: 0.62 },
  { coef: [-0.22, -0.75, 0.50], len: 4.2, w: 0.80, bright: 0.55 },
];

function makeStripGeometry(strips: StripDef[], segs: number): THREE.BufferGeometry {
  const n = strips.length;
  const per = (segs + 1) * 2;
  const pos = new Float32Array(n * per * 3);
  const seed = new Float32Array(n * per);
  const off = new Float32Array(n * per * 3);
  const bright = new Float32Array(n * per);
  const idx: number[] = [];
  let k = 0;
  for (let si = 0; si < n; si++) {
    const st = strips[si];
    const base = si * per;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      for (let row = 0; row < 2; row++) {
        pos[k * 3] = u; pos[k * 3 + 1] = row === 0 ? -1 : 1; pos[k * 3 + 2] = 0;
        seed[k] = st.seed; off[k * 3] = st.off[0]; off[k * 3 + 1] = st.off[1]; off[k * 3 + 2] = st.off[2];
        bright[k] = st.bright; k++;
      }
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aOff', new THREE.BufferAttribute(off, 3));
  g.setAttribute('aBright', new THREE.BufferAttribute(bright, 1));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1e6);
  return g;
}

function makeJetGeometry(jets: JetDef[], segs: number): THREE.BufferGeometry {
  const stripW = [1.0, 0.60, 1.55];
  const stripB = [1.0, 0.70, 0.42];
  const strips = jets.length * stripW.length;
  const per = (segs + 1) * 2;
  const pos = new Float32Array(strips * per * 3);
  const coef = new Float32Array(strips * per * 3);
  const jlen = new Float32Array(strips * per);
  const jw = new Float32Array(strips * per);
  const seed = new Float32Array(strips * per);
  const bright = new Float32Array(strips * per);
  const idx: number[] = [];
  let k = 0; let sIdx = 0;
  for (let ji = 0; ji < jets.length; ji++) {
    const j = jets[ji];
    for (let si = 0; si < stripW.length; si++) {
      const base = sIdx * per;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        for (let row = 0; row < 2; row++) {
          pos[k * 3] = u; pos[k * 3 + 1] = row === 0 ? -1 : 1; pos[k * 3 + 2] = 0;
          coef[k * 3] = j.coef[0]; coef[k * 3 + 1] = j.coef[1]; coef[k * 3 + 2] = j.coef[2];
          jlen[k] = j.len; jw[k] = j.w * stripW[si];
          seed[k] = ji * 7.1 + si * 2.3 + 0.4;
          bright[k] = j.bright * stripB[si]; k++;
        }
      }
      for (let i = 0; i < segs; i++) {
        const a = base + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      sIdx++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aJetCoef', new THREE.BufferAttribute(coef, 3));
  g.setAttribute('aJetLen', new THREE.BufferAttribute(jlen, 1));
  g.setAttribute('aJetW', new THREE.BufferAttribute(jw, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aBright', new THREE.BufferAttribute(bright, 1));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1e6);
  return g;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePointsGeometry(): THREE.BufferGeometry {
  const rnd = mulberry32(91827);
  const seeds: number[] = []; const kinds: number[] = []; const sizes: number[] = [];
  const DUST_N = 520, MOTE_N = 120;
  for (let i = 0; i < DUST_N; i++) {
    seeds.push(rnd(), rnd() * 2 - 1, rnd() * 2 - 1, rnd());
    kinds.push(0); sizes.push(0.55 + rnd() * 1.25);
  }
  for (let i = 0; i < MOTE_N; i++) {
    seeds.push(rnd(), rnd(), rnd() * 2 - 1, rnd());
    kinds.push(1); sizes.push(0.22 + rnd() * 0.5);
  }
  const count = DUST_N + MOTE_N;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(seeds), 4));
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(kinds), 1));
  g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(sizes), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1e6);
  return g;
}

export function createCometVisual(radiusInput: number): CometVisual {
  const R = Number.isFinite(radiusInput) && radiusInput > 0 ? radiusInput : 7;
  const group = new THREE.Group();
  group.name = 'pilgrim-comet-visual';
  group.matrixAutoUpdate = true;

  // 共享 uniform（只在 update 里改 .value，不重建材质）
  const U = {
    time: { value: 0 },
    radius: { value: R },
    activity: { value: 0.7 },
    sunDir: { value: new THREE.Vector3(0, 0, -1) },
    antiSun: { value: new THREE.Vector3(1, 0, 0) },
    trailDir: { value: new THREE.Vector3(0, 0, 1) },
    latDir: { value: new THREE.Vector3(0, 1, 0) },
    camLocal: { value: new THREE.Vector3(200, 0, 0) },
    ionLen: { value: 900 },
    dustLen: { value: 800 },
    dustBend: { value: 0.9 },
    widthScale: { value: 1 },
    wave: { value: 1 },
    ionGain: { value: 1 },
    dustGain: { value: 1 },
    jetGain: { value: 1 },
    jetSize: { value: 1 },
    moteGain: { value: 1 },
    vis: { value: 1 },
    resY: { value: 900 },
  };

  // ── 1) 不透明脏雪核 ────────────────────────────────────────────────────────
  const nucleusGeo = buildNucleusGeometry(R);
  const nucleusMat = new THREE.ShaderMaterial({
    name: 'pilgrim-nucleus',
    vertexShader: NUCLEUS_VERT,
    fragmentShader: NUCLEUS_FRAG,
    uniforms: {
      uTime: U.time,
      uRadius: U.radius,
      uActivity: U.activity,
      uSunDir: U.sunDir,
    },
    transparent: false,
    depthWrite: true,
    depthTest: true,
    blending: THREE.NormalBlending,
  });
  const nucleus = new THREE.Mesh(nucleusGeo, nucleusMat);
  nucleus.name = 'pilgrim-nucleus';
  nucleus.frustumCulled = false;
  nucleus.renderOrder = 1;
  group.add(nucleus);

  // ── 2) 离子尾 + 尘埃尾丝带 ────────────────────────────────────────────────
  const ionGeo = makeStripGeometry(ION_STRIPS, 128);
  const ionMat = new THREE.ShaderMaterial({
    name: 'pilgrim-ion-tail',
    vertexShader: ION_VERT,
    fragmentShader: ION_FRAG,
    uniforms: {
      uTime: U.time, uAntiSun: U.antiSun, uTrailDir: U.trailDir, uLatDir: U.latDir, uCamLocal: U.camLocal,
      uIonLen: U.ionLen, uRadius: U.radius, uWidthScale: U.widthScale, uWave: U.wave, uGain: U.ionGain,
    },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const ionMesh = new THREE.Mesh(ionGeo, ionMat);
  ionMesh.name = 'pilgrim-ion-tail';
  ionMesh.frustumCulled = false;
  ionMesh.renderOrder = 12;
  group.add(ionMesh);

  const dustGeo = makeStripGeometry(DUST_STRIPS, 96);
  const dustMat = new THREE.ShaderMaterial({
    name: 'pilgrim-dust-tail',
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    uniforms: {
      uTime: U.time, uAntiSun: U.antiSun, uTrailDir: U.trailDir, uLatDir: U.latDir, uCamLocal: U.camLocal,
      uDustLen: U.dustLen, uDustBend: U.dustBend, uRadius: U.radius, uWidthScale: U.widthScale, uGain: U.dustGain,
    },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const dustMesh = new THREE.Mesh(dustGeo, dustMat);
  dustMesh.name = 'pilgrim-dust-tail';
  dustMesh.frustumCulled = false;
  dustMesh.renderOrder = 10;
  group.add(dustMesh);

  // ── 3) 喷流 ──────────────────────────────────────────────────────────────
  const jetGeo = makeJetGeometry(JET_DEFS, 32);
  const jetMat = new THREE.ShaderMaterial({
    name: 'pilgrim-jets',
    vertexShader: JET_VERT,
    fragmentShader: JET_FRAG,
    uniforms: {
      uTime: U.time, uAntiSun: U.antiSun, uTrailDir: U.trailDir, uLatDir: U.latDir, uCamLocal: U.camLocal,
      uRadius: U.radius, uJetSize: U.jetSize, uGain: U.jetGain,
    },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const jetMesh = new THREE.Mesh(jetGeo, jetMat);
  jetMesh.name = 'pilgrim-jets';
  jetMesh.frustumCulled = false;
  jetMesh.renderOrder = 14;
  group.add(jetMesh);

  // ── 4) 彗发 billboard 光晕 ────────────────────────────────────────────────
  const haloGeo = new THREE.PlaneGeometry(1, 1);
  haloGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1e6);
  const HALO_DEFS = [
    // 内焰、湍流中层、宽幕、外薄雾（sizeK/R 为半宽；offsetK 沿背日方向平移，制造彗发被吹向尾部的形状）
    { sizeK: 2.9, falloff: 6.5, turb: 0.32, seed: 1.3, gain: 0.29, colors: [[0.92, 0.99, 1.0], [0.42, 0.85, 1.0], [0.22, 0.55, 0.95]] as [number[], number[], number[]], depthTest: true, offsetK: 0.0, order: 16 },
    { sizeK: 6.6, falloff: 3.1, turb: 0.85, seed: 4.7, gain: 0.072, colors: [[0.55, 0.92, 0.98], [0.26, 0.72, 0.88], [0.10, 0.36, 0.62]] as [number[], number[], number[]], depthTest: true, offsetK: 0.0, order: 15 },
    { sizeK: 12.5, falloff: 1.9, turb: 1.0, seed: 8.1, gain: 0.023, colors: [[0.35, 0.66, 0.72], [0.16, 0.40, 0.50], [0.05, 0.15, 0.30]] as [number[], number[], number[]], depthTest: false, offsetK: 0.8, order: 8 },
    { sizeK: 8.0, falloff: 2.3, turb: 0.65, seed: 12.6, gain: 0.042, colors: [[0.50, 0.82, 0.88], [0.22, 0.52, 0.62], [0.08, 0.20, 0.36]] as [number[], number[], number[]], depthTest: false, offsetK: 0.35, order: 9 },
  ];
  const haloEntries: { mat: THREE.ShaderMaterial; def: (typeof HALO_DEFS)[number] }[] = [];
  for (const def of HALO_DEFS) {
    const mat = new THREE.ShaderMaterial({
      name: 'pilgrim-coma-halo',
      vertexShader: HALO_VERT,
      fragmentShader: HALO_FRAG,
      uniforms: {
        uSize: { value: R * def.sizeK },
        uCenterLocal: { value: new THREE.Vector3() },
        uTime: U.time,
        uSeed: { value: def.seed },
        uFalloff: { value: def.falloff },
        uTurb: { value: def.turb },
        uGain: { value: def.gain },
        uColorHot: { value: new THREE.Color(def.colors[0][0], def.colors[0][1], def.colors[0][2]) },
        uColorMid: { value: new THREE.Color(def.colors[1][0], def.colors[1][1], def.colors[1][2]) },
        uColorOuter: { value: new THREE.Color(def.colors[2][0], def.colors[2][1], def.colors[2][2]) },
      },
      transparent: true, depthWrite: false, depthTest: def.depthTest, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(haloGeo, mat);
    mesh.name = 'pilgrim-coma-halo-' + def.order;
    mesh.frustumCulled = false;
    mesh.renderOrder = def.order;
    group.add(mesh);
    haloEntries.push({ mat, def });
  }

  // ── 5) 尘粒 + 彗发微尘 ────────────────────────────────────────────────────
  const pointsGeo = makePointsGeometry();
  const pointsMat = new THREE.ShaderMaterial({
    name: 'pilgrim-dust-points',
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    uniforms: {
      uTime: U.time, uAntiSun: U.antiSun, uTrailDir: U.trailDir, uLatDir: U.latDir, uCamLocal: U.camLocal,
      uDustLen: U.dustLen, uDustBend: U.dustBend, uRadius: U.radius, uWidthScale: U.widthScale,
      uGain: U.dustGain, uMoteGain: U.moteGain, uResY: U.resY, uVis: U.vis,
    },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(pointsGeo, pointsMat);
  points.name = 'pilgrim-dust-points';
  points.frustumCulled = false;
  points.renderOrder = 11;
  group.add(points);

  // ── 运行时状态 ─────────────────────────────────────────────────────────────
  const antiSun = new THREE.Vector3();
  const trailDir = new THREE.Vector3();
  const latDir = new THREE.Vector3();
  const sunDir = new THREE.Vector3();
  const camLocal = new THREE.Vector3();
  const tmpStar = new THREE.Vector3();
  const tmpCam = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const tmpFallback = new THREE.Vector3();
  const prevPos = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const altUp = new THREE.Vector3(1, 0, 0);
  let hasPrev = false;
  let prevTime = 0;
  let hasTrail = false;
  let shaderTime = 0;

  const update = (time: number, cometPos: THREE.Vector3, starPos: THREE.Vector3, camera: THREE.Camera): void => {
    group.position.copy(cometPos);

    tmpStar.subVectors(starPos, cometPos);
    const sunDist = Math.max(1e-3, tmpStar.length());
    sunDir.copy(tmpStar).multiplyScalar(1 / sunDist);
    antiSun.copy(sunDir).negate();

    // 轨道切向：连续两次 update 的位置差分 → 拖尾方向（-v 去掉背日分量）。
    // 首帧或异常（瞬移/时间倒流）时回落到横向方向，保证朝向始终有定义。
    let tangentOK = false;
    if (hasPrev) {
      const dt = time - prevTime;
      if (dt > 1e-5 && dt < 10) {
        tmpV.subVectors(cometPos, prevPos).multiplyScalar(1 / dt);
        const vmag = tmpV.length();
        if (vmag > 0.05 && vmag < 2500) {
          tmpV.addScaledVector(antiSun, -tmpV.dot(antiSun));
          if (tmpV.lengthSq() > 1e-6) {
            trailDir.copy(tmpV).normalize();
            tangentOK = true;
            hasTrail = true;
          }
        }
      }
    }
    if (!tangentOK && !hasTrail) {
      tmpFallback.crossVectors(antiSun, Math.abs(antiSun.y) < 0.9 ? upVec : altUp);
      if (tmpFallback.lengthSq() < 1e-6) tmpFallback.set(1, 0, 0);
      trailDir.copy(tmpFallback).normalize();
    }
    prevPos.copy(cometPos);
    prevTime = time;
    hasPrev = true;
    latDir.crossVectors(antiSun, trailDir);
    if (latDir.lengthSq() < 1e-8) latDir.copy(upVec);
    latDir.normalize();

    camera.getWorldPosition(tmpCam);
    camLocal.subVectors(tmpCam, cometPos);
    const camDist = Math.max(1e-3, camLocal.length());
    tmpV.copy(camLocal).multiplyScalar(1 / camDist);
    const backlit = clamp01(tmpV.dot(antiSun));

    // 日距呼吸：近日点 1400u → 活动 1；远日点 4200u → 0
    const rawA = clamp01((4320 - sunDist) / (4320 - 1430));
    const activity = rawA * rawA * (3 - 2 * rawA);
    // 远景可辨性：相机越远，整体放大 + 提亮（只在 700u 以外缓慢介入）
    const farRaw = clamp01((camDist - 700) / 3000);
    const farT = farRaw * farRaw * (3 - 2 * farRaw);
    const nearT = smoothstep(140, 420, camDist);
    const visScale = 1 + nearT * 0.75 + farT * 1.50;
    const farBoost = 1 + farT * 1.5;
    const lengthBoost = 0.94 + 0.22 * (visScale - 1);
    const widthScale = (0.78 + 0.22 * visScale) * (0.72 + 0.28 * activity);
    const haloScale = visScale * (0.78 + 0.22 * activity);
    const jetSize = (0.62 + 0.38 * activity) * (0.82 + 0.18 * visScale);
    const ionLen = (300 + 950 * Math.pow(activity, 0.7)) * lengthBoost;
    const dustLen = (250 + 830 * Math.pow(activity, 0.78)) * lengthBoost;
    const dustBend = 0.82 + 0.20 * activity;

    shaderTime = time % 1000;
    if (shaderTime < 0) shaderTime += 1000;
    U.time.value = shaderTime;
    U.activity.value = activity;
    U.sunDir.value.copy(sunDir);
    U.antiSun.value.copy(antiSun);
    U.trailDir.value.copy(trailDir);
    U.latDir.value.copy(latDir);
    U.camLocal.value.copy(camLocal);
    U.ionLen.value = ionLen;
    U.dustLen.value = dustLen;
    U.dustBend.value = dustBend;
    U.widthScale.value = widthScale;
    U.wave.value = 0.75 + 0.35 * activity;
    U.ionGain.value = (0.30 + 0.70 * activity) * farBoost * (0.78 + 0.42 * backlit);
    U.dustGain.value = (0.26 + 0.74 * activity) * farBoost * (0.82 + 0.52 * backlit);
    U.jetGain.value = (0.30 + 0.70 * activity) * farBoost * (0.70 + 0.58 * backlit);
    U.jetSize.value = jetSize;
    U.moteGain.value = (0.35 + 0.65 * activity) * farBoost * (0.70 + 0.50 * backlit) * 0.30;
    U.vis.value = visScale;
    const resY = typeof window !== 'undefined' ? (window.innerHeight || 900) * Math.min(2, window.devicePixelRatio || 1) : 900;
    U.resY.value = resY;

    nucleus.scale.setScalar(visScale * (1.8 + 0.7 * nearT));
    nucleus.rotation.set(
      0.38 + Math.sin(time * 0.055) * 0.18,
      time * 0.047,
      Math.sin(time * 0.041 + 1.2) * 0.14,
    );

    const haloGain = (0.40 + 0.60 * activity) * farBoost * (0.60 + 0.60 * backlit);
    for (const h of haloEntries) {
      h.mat.uniforms.uSize.value = R * h.def.sizeK * haloScale;
      h.mat.uniforms.uGain.value = h.def.gain * haloGain;
      (h.mat.uniforms.uCenterLocal.value as THREE.Vector3).copy(antiSun).multiplyScalar(R * h.def.offsetK * visScale);
    }

    group.userData.comet = {
      activity, sunDist, camDist, visScale, ionLen, dustLen, backlit,
      halfWidthTip: (R * (2.6 + 3.2) + dustLen * 0.13) * widthScale,
    };
  };

  const dispose = (): void => {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) geos.add(m.geometry);
      const mat = (m as unknown as { material?: THREE.Material | THREE.Material[] }).material;
      if (Array.isArray(mat)) mat.forEach((x) => mats.add(x));
      else if (mat) mats.add(mat);
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    group.removeFromParent();
  };

  // 首帧前的安全默认（避免调用 update 前就有奇怪形状）：让核朝向默认光。
  U.antiSun.value.set(1, 0, 0);
  U.trailDir.value.set(0, 0, 1);
  U.latDir.value.set(0, 1, 0);
  U.camLocal.value.set(200, 40, 30);

  return { group, update, dispose };
}
