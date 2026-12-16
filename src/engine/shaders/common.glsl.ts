export const COMMON_HEADER = /* glsl */ `
// Deep Space Voyager · shared GLSL library (WebGL2, GLSL ES 1.00 compatible)
// Always imported by every target scene. Do not redeclare names defined here.

uniform vec2  uResolution;   // physical drawing buffer size in pixels
uniform float uTime;         // seconds, already slowed when reduced motion is active
uniform float uStory;        // 0..1 scroll-driven cinematic progress (eased, smoothed)
uniform float uFocus;        // 0..1 dossier open (the post pipeline also applies lens dolly)
uniform vec2  uMouse;        // -1..1 eased pointer parallax
uniform float uQuality;      // 1.0 high · 0.62 balanced · 0.3 performance
uniform float uMotion;       // 1.0 normal · 0.2 reduced motion
uniform float uAspect;       // width / height
uniform sampler2D uLawTex;   // procedurally generated equation atlas (canvas)

#define PI 3.14159265359
#define TAU 6.28318530718
#define saturate(x) clamp(x, 0.0, 1.0)

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
float vnoise2(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float vnoise3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}
float fbm2(vec2 p) {
  float a = 0.5, s = 0.0;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    s += a * vnoise2(p);
    p = m * p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return s;
}
float fbm3(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise3(p);
    p = p * 2.02 + vec3(11.1, 7.3, 3.7);
    a *= 0.5;
  }
  return s;
}
float fbm3low(vec3 p) {
  float a = 0.55, s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise3(p);
    p = p * 2.03 + vec3(4.1, 2.7, 8.3);
    a *= 0.5;
  }
  return s;
}
float ridged2(vec2 p) {
  float a = 0.5, s = 0.0;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(vnoise2(p) * 2.0 - 1.0);
    s += a * n * n;
    p = m * p * 2.07 + 13.0;
    a *= 0.5;
  }
  return s;
}
float ridged3(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(vnoise3(p) * 2.0 - 1.0);
    s += a * n * n;
    p = p * 2.07 + vec3(13.1, 4.3, 8.7);
    a *= 0.5;
  }
  return s;
}

// A single layer of procedural stars anchored to directions on the celestial sphere.
vec3 starLayer(vec3 rd, float scale, float density, float size) {
  vec3 p = normalize(rd) * scale + 31.73;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash31(cell);
  if (h < 1.0 - density) return vec3(0.0);
  vec3 off = (hash33(cell + 5.31) - 0.5) * 0.56;
  float d = length(f - off);
  float core = smoothstep(size, 0.0, d);
  float halo = exp(-d * d / (size * size * 12.0));
  float temp = hash31(cell + 91.7);
  vec3 tint = mix(vec3(0.56, 0.72, 1.0), vec3(1.0, 0.80, 0.58), smoothstep(0.12, 0.78, temp));
  tint = mix(tint, vec3(0.94, 0.97, 1.0), smoothstep(0.87, 1.0, temp));
  float mag = 0.32 + 0.68 * hash31(cell + 17.93);
  float twinkle = 0.82 + 0.18 * sin(uTime * (0.6 + temp * 2.6) + h * 57.0) * uMotion;
  return tint * (core * 2.6 + halo * 0.30) * mag * twinkle;
}

vec3 starfield(vec3 rd) {
  vec3 col = vec3(0.0);
  col += starLayer(rd, 44.0, 0.20, 0.070);
  col += starLayer(rd, 96.0, 0.16, 0.052) * 0.62;
  col += starLayer(rd, 190.0, 0.15, 0.046) * 0.34;
  return col;
}

// Soft, low-frequency deep-space dust. Additive, authored in linear HDR.
vec3 spaceBackdrop(vec3 rd) {
  vec3 n = normalize(rd);
  float band = exp(-pow(dot(n, normalize(vec3(0.28, 0.82, 0.50))), 2.0) * 9.0);
  vec3 q = n * 2.3;
  float w1 = fbm3(q + vec3(0.0, 0.0, 1.7));
  float w2 = fbm3(q * 2.1 + vec3(4.2, 1.1, 7.3));
  float cloud = smoothstep(0.38, 0.80, w1 * 0.65 + w2 * 0.45);
  vec3 c = mix(vec3(0.010, 0.017, 0.030), vec3(0.060, 0.038, 0.029), w2) * (0.22 + 0.95 * cloud * band);
  c += vec3(0.008, 0.013, 0.024) * (0.45 + 0.55 * w1);
  return c;
}

// Shared screen-space helpers.
vec2 centeredUv() {
  return (gl_FragCoord.xy / uResolution.xy - 0.5) * vec2(uAspect, 1.0);
}
float safeAttenuation(float dist, float radius) {
  return 1.0 / (1.0 + pow(dist / radius, 2.0));
}
`;
