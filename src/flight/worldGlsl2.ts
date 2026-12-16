// worldGlsl2.ts — FLIGHT 第二轮程序化世界材质：共享噪声库 + 行星顶点/片元（10 kind）
// uniform 与 worldShaders.ts 完全一致；新增 uDetail（默认 1）。线性 HDR 输出，由 root 的 Bloom/ACES 接手。

export const F2_NOISE = /* glsl */ `#define F2_PI 3.14159265359
#define F2_TAU 6.28318530718

float f2h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float f2h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float f2h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
vec3 f2h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
mat2 f2rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float f2n2(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = f2h21(i), b = f2h21(i + vec2(1.0, 0.0));
  float c = f2h21(i + vec2(0.0, 1.0)), d = f2h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float f2n3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = f2h31(i), n100 = f2h31(i + vec3(1.0, 0.0, 0.0));
  float n010 = f2h31(i + vec3(0.0, 1.0, 0.0)), n110 = f2h31(i + vec3(1.0, 1.0, 0.0));
  float n001 = f2h31(i + vec3(0.0, 0.0, 1.0)), n101 = f2h31(i + vec3(1.0, 0.0, 1.0));
  float n011 = f2h31(i + vec3(0.0, 1.0, 1.0)), n111 = f2h31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float f2fbm3(vec3 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    s += a * f2n3(p); n += a;
    p = p * 2.03 + vec3(11.1, 7.3, 3.7);
    a *= 0.5;
  }
  return s / max(n, 1e-5);
}
float f2fbm2(vec2 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    s += a * f2n2(p); n += a;
    p = f2rot(0.72) * p * 2.05 + vec2(13.1, 4.7);
    a *= 0.5;
  }
  return s / max(n, 1e-5);
}
float f2ridge3(vec3 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    float v = 1.0 - abs(f2n3(p) * 2.0 - 1.0);
    s += a * v * v; n += a;
    p = p * 2.07 + vec3(13.1, 4.3, 8.7);
    a *= 0.5;
  }
  return s / max(n, 1e-5);
}
// Worley F1/F2（27 邻域）。返回 (最近距离, 次近距离)。
vec2 f2worley3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  float f1 = 8.0, f2 = 8.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int xx = -1; xx <= 1; xx++) {
        vec3 g = vec3(float(xx), float(y), float(z));
        vec3 r = g + f2h33(i + g) - f;
        float d = dot(r, r);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
      }
    }
  }
  return sqrt(vec2(f1, f2));
}
vec3 f2warp(vec3 p) {
  return vec3(f2n3(p), f2n3(p + vec3(5.2, 1.3, 2.7)), f2n3(p + vec3(8.7, 4.1, 0.9)));
}
vec3 f2SunTint(float ndl) {
  return mix(vec3(1.0, 0.44, 0.17), vec3(1.0, 0.94, 0.86), smoothstep(-0.06, 0.42, ndl));
}`;

export const F2_PLANET_VERT = /* glsl */ `uniform vec3 uSunDir;
varying vec3 vObj;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalSun;
varying vec3 vLocalView;

void main() {
  vObj = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  mat3 m = mat3(modelMatrix);
  vec3 sunW = normalize(uSunDir);
  vec3 viewW = normalize(cameraPosition - wp.xyz);
  vLocalSun = normalize(vec3(dot(m[0], sunW), dot(m[1], sunW), dot(m[2], sunW)));
  vLocalView = normalize(vec3(dot(m[0], viewW), dot(m[1], viewW), dot(m[2], viewW)));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const F2_PLANET_FRAG = /* glsl */ `#define FW_KIND __F2_KIND__
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform vec3 uAtmoColor;
uniform float uSeed;
uniform float uCloud;
uniform float uEmissive;
uniform float uRoughness;
uniform float uAtmoStrength;
uniform float uDetail;

varying vec3 vObj;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalSun;
varying vec3 vLocalView;

__F2_NOISE__

#if FW_KIND == 0
vec2 f2Storm(vec3 p, vec3 c, float sx, float sy, float ang, float tm, float sd) {
  vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), c));
  vec3 e2 = cross(c, e1);
  vec2 d = vec2(dot(p, e1), dot(p, e2));
  d = f2rot(ang) * d;
  vec2 e = d / vec2(sx, sy);
  float r = length(e);
  float th = atan(e.y, e.x);
  float n1 = f2n3(vec3(e * 2.4, tm * 0.35 + sd));
  float sw = th + 2.8 * log(max(r, 0.07)) - tm * 1.6 + (n1 - 0.5) * 1.7;
  float arms = 0.5 + 0.5 * sin(sw * 2.0 + 3.2 * r);
  float env = (1.0 - smoothstep(0.70, 1.25, r)) * smoothstep(0.0, 0.16, r);
  float eye = smoothstep(0.08, 0.24, r);
  float mask = env * mix(0.30, 1.0, arms) * eye;
  return vec2(mask, arms);
}
#endif

#if FW_KIND == 1 || FW_KIND == 5
float f2Terr(vec3 p, float seed) {
  vec3 q = p * 2.05 + vec3(seed * 1.31, seed * 0.53, 3.7);
  vec3 w = f2warp(q * 1.55 + vec3(0.7, 2.3, 5.1));
  q += (w - 0.5) * 1.85;
  float e = f2fbm3(q * 1.9, 5);
  e += 0.085 * (f2n3(q * 5.7 + vec3(3.1, 1.7, 8.2)) - 0.5);
  return e;
}
float f2CloudBase(vec3 p, float seed, float tm, int oct) {
  vec3 q = p;
  q.xz = f2rot(tm * 0.045 + p.y * 0.35) * q.xz;
  vec3 wv = vec3(f2n3(q * 2.1 + vec3(1.7, 4.2, 0.3)), f2n3(q * 2.1 + vec3(7.9, 1.1, 5.8)), f2n3(q * 2.1 + vec3(3.1, 8.4, 6.2)));
  vec3 qs = vec3(q.x * 1.9, q.y * 6.4, q.z * 1.9) + (wv - 0.5) * 2.5;
  float f = f2fbm3(qs + vec3(seed * 0.7), oct);
  if (oct >= 4) {
    f += (f2n3(qs * 5.4 + vec3(7.0, 2.0, 1.0)) - 0.5) * 0.24 + (f2n3(qs * 13.0 + vec3(1.0, 8.0, 4.0)) - 0.5) * 0.11;
  }
  float belt = 0.5 + 0.5 * sin(q.y * 10.5 + 1.4 * sin(q.y * 4.3 + 0.6 + seed) + 1.8 * (wv.x - 0.5));
  f += 0.12 * (belt - 0.5);
  return f;
}
vec3 f2CloudSpiral(vec3 p, float seed, float tm, out float envO, out float spiral) {
  float lon = 0.45 + 0.95 * f2h11(seed * 1.77);
  float lat = 0.34 + 0.14 * f2h11(seed * 2.91);
  vec3 sd = normalize(vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)));
  vec3 se1 = normalize(cross(sd, vec3(0.0, 1.0, 0.0)));
  vec3 se2 = cross(sd, se1);
  vec2 sxy = vec2(dot(p, se1), dot(p, se2));
  float sr = length(sxy);
  float sa = atan(sxy.y, sxy.x);
  vec3 wv = f2warp(p * 2.2 + vec3(seed));
  float sw = sa + 2.0 * log(max(sr, 0.02)) - tm * 0.045 + (wv.x - 0.5);
  envO = 1.0 - smoothstep(0.10, 0.40, sr);
  float eye = smoothstep(0.012, 0.05, sr);
  float sn = f2fbm3(vec3(cos(sw) * 1.8, sin(sw) * 1.8, sr * 3.5) + vec3(5.0 + seed), 3);
  float arm = 0.5 + 0.5 * sin(sw * 2.0 + 7.0 * sr + 2.0 * sn);
  float sn2 = f2n3(vec3(cos(sw) * 4.5, sin(sw) * 4.5, sr * 7.0) + vec3(1.0, seed, 8.0));
  spiral = smoothstep(0.30, 0.74, arm * 0.42 + sn * 0.50 + sn2 * 0.28);
  float storm = spiral * eye * (0.55 + 0.45 * smoothstep(0.25, 0.65, sn2));
  return vec3(storm, envO, 0.5 + 0.5 * spiral);
}
float f2CloudBump(vec3 p, float seed, float tm) {
  vec3 q = p;
  q.xz = f2rot(tm * 0.045 + p.y * 0.35) * q.xz;
  vec3 qs = vec3(q.x * 1.9, q.y * 6.4, q.z * 1.9);
  return f2n3(qs * 2.7 + vec3(3.0, 1.0, 5.0 + seed));
}
#endif
void main() {
  vec3 p = normalize(vObj);
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndl = dot(N, L);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  vec3 Ls = normalize(vLocalSun);
  vec3 Vs = normalize(vLocalView);
  float t = uTime;
  float seed = uSeed;
  int oct = uDetail > 0.78 ? 6 : (uDetail > 0.45 ? 4 : 3);
  float day = smoothstep(-0.12, 0.10, ndl);
  vec3 sunC = f2SunTint(ndl);
  vec3 sunLi = sunC * 0.82;
  vec3 col = vec3(0.0);

#if FW_KIND == 0
  {
    float tm = t * 0.020;
    vec3 q = p;
    q.xz = f2rot(tm * 0.55 + p.y * 0.85) * q.xz;
    vec3 wp = q * 2.35 + vec3(seed * 1.37, seed * 0.61, tm * 0.8);
    vec3 wq = f2warp(wp);
    float lat = q.y;
    float sb = seed * 1.73;
    float b1 = sin(lat * 8.5 + 1.7 * sin(lat * 3.3 + sb) + 2.4 * (wq.x - 0.5));
    float b2 = sin(lat * 19.0 + sb * 2.0 + 2.3 * sin(lat * 5.3 + 1.0) + 1.7 * (wq.y - 0.5));
    float b3 = sin(lat * 39.0 + sb + 1.2 * (wq.z - 0.5));
    float band = 0.5 + 0.5 * (0.52 * b1 + 0.30 * b2 + 0.18 * b3);
    vec3 s = vec3(q.x * 1.75, lat * 8.6, q.z * 1.75) + (wq - 0.5) * vec3(2.3, 0.8, 2.3);
    float tb = f2fbm3(s + vec3(3.1, 0.0, 1.0), oct);
    float fine = f2fbm3(s * 3.9 + vec3(1.0, 7.0, 2.0), max(oct - 2, 2));
    float v = clamp(0.52 + 0.62 * (band - 0.5) + 0.70 * (tb - 0.5) + 0.24 * (fine - 0.5), 0.0, 1.0);

    vec3 colr = mix(uColorA * 0.50, uColorB, smoothstep(0.18, 0.72, v));
    colr = mix(colr, uColorC * 1.0, smoothstep(0.58, 0.94, v) * 0.62);
    colr *= 0.80 + 0.38 * v;
    float fil = smoothstep(0.56, 0.80, f2fbm3(vec3(q.x * 5.4, lat * 27.0, q.z * 5.4) + (wq - 0.5) * 1.8, 4));
    colr = mix(colr, uColorC * 1.08, fil * 0.32);
    colr *= 0.86 + 0.30 * fine;

    float lon = 0.40 + 0.95 * f2h11(seed * 1.77);
    float slat = -0.30 + 0.26 * (f2h11(seed * 2.91) - 0.35);
    vec3 stC = normalize(vec3(cos(slat) * sin(lon), sin(slat), cos(slat) * cos(lon)));
    vec2 st1 = f2Storm(p, stC, 0.44, 0.19, 0.28, tm, seed);
    float strom = st1.x;
    vec3 stormCol = mix(uColorC * 1.08, vec3(1.0, 0.70, 0.42), 0.24);
    colr = mix(colr, stormCol, strom * 0.72);
    vec3 stC2 = normalize(vec3(cos(0.42) * sin(lon + 1.25), 0.42, cos(0.42) * cos(lon + 1.25)));
    vec2 st2 = f2Storm(p, stC2, 0.20, 0.11, -0.3, tm + 3.0, seed + 4.0);
    colr = mix(colr, mix(uColorC, vec3(1.0), 0.42), st2.x * 0.62);
    vec3 stC3 = normalize(vec3(cos(0.36) * sin(lon + 2.35), 0.36, cos(0.36) * cos(lon + 2.35)));
    vec2 st3 = f2Storm(p, stC3, 0.34, 0.16, -0.2, tm + 1.7, seed + 9.0);
    colr = mix(colr, stormCol * 0.92, st3.x * 0.62);
    vec3 stC4 = normalize(vec3(cos(-0.40) * sin(lon + 4.15), -0.40, cos(-0.40) * cos(lon + 4.15)));
    vec2 st4 = f2Storm(p, stC4, 0.26, 0.13, 0.4, tm + 5.1, seed + 13.0);
    colr = mix(colr, mix(uColorC, uColorB, 0.45), st4.x * 0.5);

    vec3 bt1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-4, 0.0, 0.0));
    vec3 bt2 = cross(p, bt1);
    float be = 0.020;
    vec3 pa = normalize(p + bt1 * be);
    vec3 pb = normalize(p + bt2 * be);
    float h0 = f2fbm3(vec3(p.x * 2.1, p.y * 9.0, p.z * 2.1) + vec3(seed), 3);
    float h1 = f2fbm3(vec3(pa.x * 2.1, pa.y * 9.0, pa.z * 2.1) + vec3(seed), 3);
    float h2 = f2fbm3(vec3(pb.x * 2.1, pb.y * 9.0, pb.z * 2.1) + vec3(seed), 3);
    vec3 Nc = normalize(p - (bt1 * (h1 - h0) + bt2 * (h2 - h0)) * 2.8);
    float ndlC = dot(Nc, Ls);
    float wrap = smoothstep(-0.13, 0.30, ndlC);
    float lit = 0.14 + 0.98 * wrap;
    vec3 outc = colr * sunLi * lit;
    float low = 1.0 - smoothstep(0.02, 0.36, ndl);
    outc = mix(outc, outc * vec3(1.22, 0.74, 0.46) + uAtmoColor * 0.10 * uAtmoStrength, low * 0.55);
    float rimc = pow(1.0 - ndv, 2.6);
    outc += uAtmoColor * uAtmoStrength * rimc * (0.10 + 0.55 * smoothstep(-0.15, 0.30, ndl)) * 0.26;
    outc += colr * vec3(0.012, 0.016, 0.026) * 0.9;
    float pol = smoothstep(0.62, 0.98, abs(p.y));
    outc = mix(outc, outc * 0.72 + uAtmoColor * 0.05 * uAtmoStrength * (0.3 + 0.7 * smoothstep(-0.2, 0.3, ndl)), pol * 0.5);
    col = outc * (0.86 + 0.14 * ndv) * 0.88;
  }
#elif FW_KIND == 1 || FW_KIND == 5
  {
    float e = f2Terr(p, seed);
#if FW_KIND == 5
    e -= 0.53;
#else
    e -= 0.59;
#endif
    float land = smoothstep(0.0, 0.010, e);
    float shelf = smoothstep(-0.085, 0.0, e) * (1.0 - land);
    float coast = (1.0 - smoothstep(0.0, 0.03, e)) * land;

    float lo = 0.635 - 0.155 * uCloud;
    float hi = lo + 0.155;
    float f0 = f2CloudBase(p, seed, t, oct);
    float envO;
    float spiral;
    vec3 st = f2CloudSpiral(p, seed, t, envO, spiral);
    float cl = smoothstep(lo, hi, f0);
    cl = mix(cl, st.x, envO * 0.94);
    float cshape = mix(f0, st.z, envO * 0.8);
    float fsh = f2CloudBase(normalize(p + Ls * 0.055), seed, t, 3);
    float fse = f2CloudBase(normalize(p + Ls * 0.016), seed, t, 2);
    float cshad = mix(smoothstep(lo, hi + 0.05, fsh), 0.72, envO * 0.85);
    float cself = mix(smoothstep(lo, hi + 0.05, fse), 0.82, envO * 0.85);
    float sh = smoothstep(0.10, 0.70, cshad);
    float op = smoothstep(0.02, 0.62, cl) * smoothstep(0.0, 0.22, uCloud);

    vec3 t1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-4, 0.0, 0.0));
    vec3 t2 = cross(p, t1);
    vec2 wuv = vec2(dot(p, t1), dot(p, t2));
    vec2 grad = vec2(0.0);
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float ang = f2h11(fi * 4.17 + seed) * F2_TAU;
      float kk = mix(22.0, 260.0, f2h11(fi * 9.7 + 1.1));
      vec2 k = vec2(cos(ang), sin(ang)) * kk;
      float sp = 0.6 * sqrt(kk) + 0.4;
      float amp = 1.0 / (1.0 + fi * 0.55);
      float ph = dot(k, wuv) + t * sp * 0.55 + f2h11(fi * 3.3) * F2_TAU;
      grad += amp * k * cos(ph);
    }
    grad *= 0.00085;
    vec3 Nw = normalize(p - (t1 * grad.x + t2 * grad.y));

    vec3 deepC = uColorA * 0.85;
    vec3 midC = mix(uColorA, uColorB, 0.36);
    vec3 shalC = mix(uColorB * 1.15, uColorC * 0.8, 0.22);
    vec3 alb = mix(deepC, midC, 0.22 + 0.6 * smoothstep(0.15, 0.9, shelf));
    alb *= 0.76 + 0.5 * f2n3(p * 6.5 + vec3(4.0, 1.0, 7.0));
    alb = mix(alb, shalC, shelf * 0.9);
    float ndlw = dot(Nw, Ls);
    float ndvw = clamp(dot(Nw, Vs), 0.0, 1.0);
    vec3 ocean = alb * sunLi * (max(ndlw, 0.0) * 1.35 + 0.045);
    ocean += vec3(0.0, 0.052, 0.068) * sunLi * day * (0.15 + 0.9 * shelf) * (0.3 + 0.7 * (1.0 - ndv));
    ocean += vec3(0.0035, 0.0075, 0.016) * (0.25 + 0.75 * ndv);
    vec3 H = normalize(Ls + Vs);
    float ndh = max(dot(Nw, H), 0.0);
    float fres = 0.02 + 0.98 * pow(1.0 - ndvw, 5.0);
    float gloss = clamp(1.0 - (uRoughness - 0.15) * 1.2, 0.25, 1.0);
    float sp1 = pow(ndh, mix(60.0, 300.0, gloss)) * mix(8.0, 34.0, gloss) + pow(ndh, 42.0) * 1.8 + pow(ndh, 9.0) * 0.08;
    sp1 *= smoothstep(-0.02, 0.12, ndlw);
    vec3 spec = sunC * 1.15 * sp1 * (0.06 + fres);
    vec3 R = reflect(-Vs, Nw);
    vec3 skyR = mix(vec3(0.012, 0.028, 0.055), uAtmoColor * 0.38, smoothstep(-0.25, 0.6, dot(R, Ls)));
    skyR += sunC * pow(max(dot(R, Ls), 0.0), 18.0) * 0.55;
    vec3 oceanCol = ocean + spec + skyR * fres * 0.42;

    vec3 landCol = mix(uColorB * 0.50, uColorB * 1.05, smoothstep(0.015, 0.18, e));
    float hl = f2fbm3(p * 11.0 + vec3(seed * 0.7), 4);
    landCol *= 0.70 + 0.62 * hl;
#if FW_KIND == 5
    landCol = mix(landCol, mix(uColorB * 0.62, uColorA * 0.6, 0.35), smoothstep(0.42, 0.68, hl + 0.3 * f2n3(p * 3.0 + seed)) * 0.55);
#endif
    landCol = mix(landCol, uColorC * 0.72, smoothstep(0.13, 0.40, e) * 0.55);
    landCol = mix(landCol, uColorC * 0.80, coast * 0.8);
    vec3 landShade = landCol * sunLi * (0.20 + 0.95 * day * max(ndl, 0.0)) + landCol * 0.012;

    float cb0 = f2CloudBump(p, seed, t);
    float cb1 = f2CloudBump(normalize(p + t1 * 0.03), seed, t);
    float cb2 = f2CloudBump(normalize(p + t2 * 0.03), seed, t);
    vec3 Nc = normalize(p - (t1 * (cb1 - cb0) + t2 * (cb2 - cb0)) * 0.16);
    float ndlC = dot(Nc, Ls);
    float clLit = smoothstep(-0.20, 0.22, ndlC);
    vec3 sunCl = mix(vec3(1.0, 0.46, 0.18), vec3(1.0, 0.94, 0.85), smoothstep(-0.06, 0.36, ndl));
    float selfSh = exp(-3.0 * cself);
    float thick = smoothstep(0.12, 0.85, cl);
    vec3 cloudCol = sunCl * (0.98 * clLit * (0.38 + 0.62 * selfSh)) * (0.60 + 0.72 * smoothstep(0.46, 0.72, cshape));
    cloudCol += vec3(0.012, 0.021, 0.042) * (0.5 + 1.2 * thick) * (0.35 + 0.65 * (1.0 - clLit));
    float crim = pow(1.0 - ndv, 3.5);
    cloudCol += sunCl * crim * clLit * (0.35 + 1.2 * (1.0 - thick)) * 0.5;
    float fw = pow(max(dot(-Vs, Ls), 0.0), 2.5);
    cloudCol += sunCl * fw * (1.0 - thick) * 0.42 * day;
    vec3 surf = mix(oceanCol, landShade, land);
    surf *= 1.0 - 0.68 * sh;
    vec3 outc = mix(surf, cloudCol, op);

    float night = 1.0 - smoothstep(-0.22, 0.08, ndl);
#if FW_KIND == 1
    float bt = t * 0.045;
    vec3 bq = p * 3.0;
    vec3 bw = vec3(f2n3(bq * 1.2 + vec3(0.3, 1.7, bt)), f2n3(bq * 1.2 + vec3(5.2, 3.1, bt + 4.0)), f2n3(bq * 1.2 + vec3(9.1, 7.4, bt + 8.0)));
    bq += (bw - 0.5) * 2.8;
    float bn = f2fbm3(bq * 1.35 + vec3(0.0, bt * 0.3, 0.0), 4);
    float bn2 = f2fbm3(bq * 3.6 + vec3(4.0, 1.0, 2.0), 2);
    float bv = bn + 0.16 * (bn2 - 0.5);
    float c1 = abs(fract(bv * 2.3 + 0.18) - 0.5);
    float bfil = 1.0 - smoothstep(0.0, 0.038, c1);
    bfil = bfil * bfil * (0.18 + 0.82 * smoothstep(0.38, 0.68, bn2));
    float bhalo = exp(-c1 * 11.0) * 0.42;
    float pch = smoothstep(0.38, 0.62, bn * 0.55 + f2n3(p * 1.9 + vec3(3.0, 6.0, 1.0)) * 0.5);
    vec3 bioA = vec3(0.04, 0.90, 0.70);
    vec3 bioB = vec3(0.10, 0.42, 1.0);
    vec3 bio = mix(bioB, bioA, smoothstep(0.35, 0.8, pch)) * ((bfil * 0.42 + bhalo) * (0.18 + 0.82 * pch));
    bio += vec3(0.04, 0.78, 0.70) * smoothstep(0.5, 1.0, shelf) * 0.035;
    outc += bio * night * (1.0 - land) * (1.0 - 0.88 * op) * (0.10 + uEmissive * 0.90);

    vec3 A = normalize(vec3(-0.42 + 0.25 * f2h11(seed * 3.7), 0.58, 0.45));
    vec3 ae1 = normalize(cross(A, vec3(0.0, 1.0, 0.0)));
    vec3 ae2 = cross(A, ae1);
    vec2 ap = vec2(dot(p, ae1) * 1.25, dot(p, ae2));
    float ar = length(ap);
    float ath = atan(ap.y, ap.x);
    float at = t * 0.055;
    float r0 = 0.235 + 0.040 * sin(ath * 2.0 + 0.6 + at * 0.5) + 0.016 * sin(ath * 5.0 - at * 0.8);
    float ah = clamp((r0 - ar) / 0.17, 0.0, 1.0);
    float hem = (1.0 - smoothstep(r0 + 0.002, r0 + 0.035, ar)) * smoothstep(r0 - 0.17, r0 - 0.035, ar);
    float r1 = 0.5 + 0.5 * sin(ath * 33.0 + 7.0 * ah + 3.0 * sin(ath * 5.0 + at * 1.2));
    float r2 = 0.5 + 0.5 * sin(ath * 79.0 + 5.0 * ah + 4.0 * sin(ath * 7.0 + at * 1.6));
    float rays = 0.55 * pow(r1, 2.0) + 0.45 * pow(r2, 2.6);
    float nz = f2n2(vec2(cos(ath), sin(ath)) * 2.2 + vec2(at * 0.25, 3.7));
    float nz2 = f2n2(vec2(cos(ath), sin(ath)) * 5.0 + vec2(2.0, at * 0.3));
    float fold = 0.10 + 0.90 * smoothstep(0.34, 0.82, nz * 0.65 + nz2 * 0.4);
    vec3 cIn = vec3(0.34, 0.36, 1.0);
    vec3 cHem = vec3(0.10, 1.0, 0.52);
    vec3 acol = mix(cHem, cIn, smoothstep(0.20, 0.95, ah) * 0.85);
    float aa = hem * (0.22 + 0.78 * rays) * fold;
    aa += exp(-pow((ar - r0) / 0.05, 2.0)) * 0.16 * fold;
    outc += acol * aa * night * (1.0 - 0.4 * op) * (0.12 + uEmissive * 1.25);
#else
    float city = smoothstep(0.62, 0.86, f2fbm3(p * 26.0 + vec3(seed), 3)) * smoothstep(0.58, 0.86, f2n3(p * 52.0 + vec3(7.0, 2.0, 4.0)));
    city *= land * (1.0 - op) * smoothstep(0.06, 0.22, e) * (1.0 - 0.65 * smoothstep(0.0, 0.10, e));
    outc += vec3(1.0, 0.62, 0.28) * city * night * (0.55 + uEmissive * 10.0);
    float ga = smoothstep(0.62, 0.95, abs(p.y)) * (0.5 + 0.5 * sin(p.x * 20.0 + t * 0.35 + p.z * 13.0));
    outc += vec3(0.12, 0.75, 0.5) * ga * night * 0.12;
#endif
    col = outc;
  }
#elif FW_KIND == 2
  {
    vec3 w = f2warp(p * 3.2 + vec3(seed));
    vec3 q = p * 3.8 + (w - 0.5) * 1.3 + vec3(0.0, t * 0.006, 0.0);
    vec2 w1 = f2worley3(q + vec3(0.0, t * 0.02, 0.0));
    vec2 w2 = f2worley3(q * 2.7 + vec3(5.0, 1.0, 3.0));
    float crack1 = 1.0 - smoothstep(0.02, 0.17, w1.y - w1.x);
    float crack2 = 1.0 - smoothstep(0.01, 0.085, w2.y - w2.x);
    float basin = smoothstep(0.44, 0.68, f2fbm3(p * 2.6 + (w - 0.5) * 0.9 + vec3(seed * 1.1), 5));
    float nflow = f2fbm3(p * 7.0 + vec3(0.0, t * 0.02, 0.0) + w * 1.5, 4);
    float heat = clamp(crack1 * 0.95 + crack2 * 0.42 + basin * 0.55, 0.0, 1.2);
    heat *= 0.55 + 0.75 * nflow;
    float crust = f2fbm3(p * 9.0 + w * 2.0, 4);
    vec3 crustCol = mix(uColorA * 0.55, uColorA * 1.55, crust);
    float ridge = f2ridge3(p * 6.0 + w * 1.4 + vec3(seed), 4);
    crustCol *= 0.50 + 0.90 * ridge;
    vec3 emis = mix(uColorC * 0.55, uColorB * 1.30, smoothstep(0.18, 0.78, heat));
    emis += vec3(1.0, 0.70, 0.30) * pow(max(heat - 0.58, 0.0) / 0.42, 2.0) * 1.15;
    float plate = smoothstep(0.35, 0.65, f2fbm3(p * 14.0 + w * 3.0, 3));
    emis *= 1.0 - 0.55 * plate * smoothstep(0.3, 0.7, basin);
    vec3 bt1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-4, 0.0, 0.0));
    vec3 bt2 = cross(p, bt1);
    float be = 0.020;
    vec3 pa = normalize(p + bt1 * be);
    vec3 pb = normalize(p + bt2 * be);
    float h0 = f2fbm3(p * 6.0 + vec3(seed), 3);
    float h1 = f2fbm3(pa * 6.0 + vec3(seed), 3);
    float h2 = f2fbm3(pb * 6.0 + vec3(seed), 3);
    vec3 Nb = normalize(p - (bt1 * (h1 - h0) + bt2 * (h2 - h0)) * 4.0);
    float ndlB = dot(Nb, Ls);
    vec3 outc = crustCol * sunLi * (0.045 + 0.95 * smoothstep(-0.10, 0.16, ndlB) * max(ndlB, 0.0) * 1.15);
    outc += crustCol * vec3(0.014, 0.011, 0.010);
    outc += emis * uEmissive * (0.55 + 0.45 * (1.0 - smoothstep(-0.15, 0.2, ndl))) * 0.42;
    outc += uAtmoColor * uAtmoStrength * pow(1.0 - ndv, 3.0) * 0.55 * (0.15 + 0.85 * (1.0 - smoothstep(-0.15, 0.2, ndl)));
    col = outc;
  }
#elif FW_KIND == 3
  {
    vec3 wp = p * 2.2 + vec3(seed * 1.3, 0.7, 1.1);
    vec3 w = f2warp(wp);
    vec3 q = p * 3.1 + (w - 0.5) * 0.9;
    vec2 wa = f2worley3(q * 1.6 + vec3(seed));
    float crack = 1.0 - smoothstep(0.0, 0.10, wa.y - wa.x);
    vec2 wb = f2worley3(q * 4.2 + vec3(2.0, 9.0, 4.0));
    float crack2 = 1.0 - smoothstep(0.0, 0.065, wb.y - wb.x);
    float elev = f2fbm3(p * 3.4 + (w - 0.5) * 1.1 + vec3(seed), 5);
    float ridges = f2ridge3(p * 6.5 + w * 1.5 + vec3(seed), 4);
    float snowMask = smoothstep(0.46, 0.66, elev + 0.5 * (ridges - 0.5) + 0.10 * sin(p.y * 4.0 + seed));
    vec3 snow = mix(uColorA * 0.84, uColorA * 1.04, f2fbm3(p * 13.0 + vec3(2.0), 3));
    vec3 iceC = mix(uColorB * 0.50, uColorB * 1.06, f2fbm3(p * 6.0 + vec3(3.0), 4));
    vec3 colr = mix(iceC, snow, snowMask);
    colr = mix(colr, uColorC * 0.85, (crack * 0.62 + crack2 * 0.3) * (0.45 + 0.55 * (1.0 - snowMask)));
    colr *= 0.62 + 0.62 * ridges;
    colr = mix(colr, vec3(0.93, 0.97, 1.0) * 0.95, smoothstep(0.72, 0.92, ridges) * 0.45);
    float cap = smoothstep(0.68, 0.94, abs(p.y) + 0.10 * f2n3(p * 5.0 + seed));
    colr = mix(colr, mix(uColorA, vec3(1.0), 0.45) * 1.02, cap * 0.75);
    float streak = f2fbm3(vec3(p.x * 9.0, p.y * 2.4, p.z * 9.0) + (w - 0.5) * 2.0 + vec3(seed), 4);
    colr *= 0.80 + 0.40 * smoothstep(0.3, 0.7, streak);
    vec3 bt1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-4, 0.0, 0.0));
    vec3 bt2 = cross(p, bt1);
    float be = 0.022;
    vec3 pa = normalize(p + bt1 * be);
    vec3 pb = normalize(p + bt2 * be);
    float h0 = f2fbm3(p * 5.5 + vec3(seed), 3);
    float h1 = f2fbm3(pa * 5.5 + vec3(seed), 3);
    float h2 = f2fbm3(pb * 5.5 + vec3(seed), 3);
    vec3 Nb = normalize(p - (bt1 * (h1 - h0) + bt2 * (h2 - h0)) * 4.0);
    float ndlB = dot(Nb, Ls);
    float gloss = clamp(1.0 - uRoughness, 0.1, 0.95);
    vec3 H = normalize(Ls + Vs);
    float nh = max(dot(Nb, H), 0.0);
    float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(Nb, Vs), 0.0, 1.0), 5.0);
    float sp = pow(nh, mix(30.0, 260.0, gloss)) * mix(1.2, 5.5, gloss) + pow(nh, 9.0) * 0.10;
    sp *= smoothstep(-0.03, 0.12, ndlB);
    vec3 spec = sunC * sp * (0.25 + fres) * 1.3;
    vec3 R = reflect(-Vs, Nb);
    vec3 skyR = mix(vec3(0.025, 0.045, 0.075), uAtmoColor * 0.55, smoothstep(-0.2, 0.55, dot(R, Ls)));
    vec3 outc = colr * sunLi * (0.08 + 0.92 * smoothstep(-0.10, 0.14, ndlB) * max(ndlB, 0.0) * 1.15);
    outc += spec + skyR * fres * 0.28 * (0.4 + 0.6 * snowMask);
    outc += colr * vec3(0.012, 0.016, 0.026);
    outc += uAtmoColor * uAtmoStrength * pow(1.0 - ndv, 3.0) * 0.35 * smoothstep(-0.25, 0.25, ndl);
    col = outc;
  }
#elif FW_KIND == 4
  {
    vec3 w = f2warp(p * 2.4 + vec3(seed * 1.3, 0.7, 1.1));
    vec3 q = p * 2.1 + (w - 0.5) * 0.75;
    float elev = f2fbm3(q * 2.0 + vec3(seed * 1.3), 6);
    float ridge = f2ridge3(q * 3.3 + vec3(2.0, 1.0, 5.0), 5);
    float lon = atan(p.z, p.x);
    float dune = 0.5 + 0.5 * sin(lon * 30.0 + p.y * 24.0 + 2.4 * sin(lon * 6.0 + p.y * 7.0 + seed) + 3.0 * (f2n3(p * 8.0 + seed) - 0.5));
    dune *= smoothstep(0.0, 0.35, 1.0 - abs(p.y));
    vec2 wc = f2worley3(p * 6.0 + (w - 0.5) * 0.6 + vec3(seed));
    float craterRim = exp(-pow((wc.x - 0.34) / 0.045, 2.0));
    float craterBowl = 1.0 - smoothstep(0.0, 0.34, wc.x);
    float canyon = 1.0 - smoothstep(0.30, 0.52, f2ridge3(q * 1.7 + vec3(5.0, 2.0, 1.0), 4));
    vec3 colr = mix(uColorA * 0.72, uColorB, smoothstep(0.25, 0.78, elev + 0.18 * dune));
    colr = mix(colr, uColorC, (1.0 - smoothstep(0.25, 0.55, elev)) * 0.7 + canyon * 0.45);
    colr = mix(colr, uColorB * 1.15, dune * 0.32);
    colr *= 0.72 + 0.55 * ridge;
    colr *= 1.0 - 0.35 * craterBowl + 0.35 * craterRim;
    float streak = f2fbm3(vec3(p.x * 9.0, p.y * 3.0, p.z * 9.0) + w * 2.0 + vec3(seed), 4);
    colr = mix(colr, uColorC * 0.9, smoothstep(0.60, 0.80, streak) * 0.45);
    float cap = smoothstep(0.72, 0.93, abs(p.y) + 0.10 * f2n3(p * 5.0 + seed));
    colr = mix(colr, mix(uColorB, vec3(0.88, 0.82, 0.72), 0.72) * 1.05, cap * 0.85);
    float dust = smoothstep(0.55, 0.82, f2fbm3(vec3(p.x * 2.2, p.y * 7.0, p.z * 2.2) + w * 1.8, 4));
    colr = mix(colr, uColorB * 1.08, dust * 0.32);
    vec3 bt1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-4, 0.0, 0.0));
    vec3 bt2 = cross(p, bt1);
    float be = 0.022;
    vec3 pa = normalize(p + bt1 * be);
    vec3 pb = normalize(p + bt2 * be);
    float h0 = f2fbm3(p * 5.0 + vec3(seed), 3);
    float h1 = f2fbm3(pa * 5.0 + vec3(seed), 3);
    float h2 = f2fbm3(pb * 5.0 + vec3(seed), 3);
    vec3 Nb = normalize(p - (bt1 * (h1 - h0) + bt2 * (h2 - h0)) * 4.5);
    float ndlB = dot(Nb, Ls);
    vec3 outc = colr * sunLi * (0.05 + 0.95 * smoothstep(-0.12, 0.14, ndlB) * max(ndlB, 0.0) * 1.25);
    outc += colr * vec3(0.012, 0.012, 0.014);
    float fw = pow(max(dot(-Vs, Ls), 0.0), 4.0);
    outc += uAtmoColor * uAtmoStrength * (0.10 + 0.7 * fw) * pow(1.0 - ndv, 2.2) * 0.8 * (0.15 + 0.85 * smoothstep(-0.15, 0.25, ndl));
    col = outc;
  }
#elif FW_KIND == 6
  {
    vec3 w = f2warp(p * 2.5 + vec3(seed * 1.3));
    vec3 q = p * 2.8 + (w - 0.5) * 0.8;
    vec2 wa = f2worley3(q * 1.3 + vec3(seed));
    float seam = 1.0 - smoothstep(0.012, 0.10, wa.y - wa.x);
    float ridge = f2ridge3(q * 2.2 + vec3(2.0, 1.0, 5.0), 5);
    vec2 wc = f2worley3(q * 3.4 + vec3(4.0));
    float craterRim = exp(-pow((wc.x - 0.32) / 0.06, 2.0));
    float craterBowl = 1.0 - smoothstep(0.0, 0.32, wc.x);
    float brush = f2ridge3(vec3(p.x * 18.0, p.y * 5.0, p.z * 18.0) + q * 1.5, 4);
    vec3 base = mix(uColorA * 0.55, uColorB, smoothstep(0.28, 0.80, ridge + 0.25 * brush));
    base *= 0.62 + 0.55 * f2fbm3(p * 12.0 + w * 2.0, 4);
    float ox = smoothstep(0.56, 0.80, f2fbm3(q * 3.4 + vec3(5.0), 4));
    vec3 oxide = mix(uColorC * 1.2, vec3(0.46, 0.20, 0.07), 0.55);
    base = mix(base, oxide, ox * 0.72);
    base *= 1.0 - 0.72 * seam;
    base *= 1.0 - 0.35 * craterBowl + 0.45 * craterRim;
    vec3 bt1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-4, 0.0, 0.0));
    vec3 bt2 = cross(p, bt1);
    float be = 0.020;
    vec3 pa = normalize(p + bt1 * be);
    vec3 pb = normalize(p + bt2 * be);
    float h0 = f2fbm3(p * 5.5 + vec3(seed), 3);
    float h1 = f2fbm3(pa * 5.5 + vec3(seed), 3);
    float h2 = f2fbm3(pb * 5.5 + vec3(seed), 3);
    vec3 Nb = normalize(p - (bt1 * (h1 - h0) + bt2 * (h2 - h0)) * 3.2);
    float ndlB = dot(Nb, Ls);
    float gloss = clamp(1.0 - uRoughness, 0.15, 0.95);
    vec3 H = normalize(Ls + Vs);
    float nh = max(dot(Nb, H), 0.0);
    float fres = 0.06 + 0.94 * pow(1.0 - clamp(dot(Nb, Vs), 0.0, 1.0), 5.0);
    float sp = pow(nh, mix(18.0, 140.0, gloss)) * mix(2.0, 6.0, gloss) + pow(nh, 8.0) * 0.35;
    sp *= smoothstep(-0.02, 0.12, ndlB);
    vec3 R = reflect(-Vs, Nb);
    vec3 env = mix(vec3(0.02, 0.03, 0.05), uAtmoColor * 0.55, smoothstep(-0.25, 0.65, dot(R, Ls)));
    env += sunC * pow(max(dot(R, Ls), 0.0), 24.0) * 1.6;
    vec3 spec = sunC * sp * 1.3 + env * fres;
    vec3 outc = base * sunLi * (0.10 + 0.80 * smoothstep(-0.10, 0.14, ndlB) * max(ndlB, 0.0)) * (1.0 - 0.45 * fres) + spec;
    outc += env * 0.03;
    col = outc;
  }
#elif FW_KIND == 7
  {
    vec3 w = f2warp(p * 2.7 + vec3(seed * 1.3));
    vec3 q = p * 3.6 + (w - 0.5) * 0.9;
    vec3 cq = q * 1.55 + vec3(seed);
    vec2 wa = f2worley3(cq);
    float edge = wa.y - wa.x;
    float seam = 1.0 - smoothstep(0.012, 0.115, edge);
    vec3 cid = floor(cq);
    vec3 hc = f2h33(cid * 1.37 + seed);
    vec3 fn = normalize(f2h33(cid * 1.91 + 7.0) * 2.0 - 1.0 + p * 0.9);
    float facet = clamp(0.5 + 0.5 * dot(fn, Ls), 0.0, 1.0);
    float ridge = f2ridge3(q * 2.4 + vec3(2.0, 1.0, 5.0), 4);
    vec3 base = mix(uColorA * 0.55, uColorB, smoothstep(0.25, 0.85, 0.55 * facet + 0.35 * ridge + 0.25 * hc.x));
    base = mix(base, uColorC * 0.9, smoothstep(0.75, 0.95, hc.y) * 0.45);
    float irid = 0.5 + 0.5 * sin(8.0 * (1.0 - ndv) + 6.0 * hc.z + 2.0 * f2n3(p * 5.0 + seed));
    base = mix(base, mix(uColorB * 1.25, vec3(0.55, 0.95, 1.0), 0.45), irid * 0.35);
    float vein = seam * (0.45 + 0.55 * f2n3(p * 12.0 + vec3(seed)));
    float inner = smoothstep(0.35, 0.8, f2fbm3(q * 2.2 + vec3(4.0), 4));
    vec3 emis = mix(uColorB, vec3(0.72, 0.88, 1.0), 0.45) * vein * 1.3 + uColorC * 0.35 * inner;
    vec3 Nb = normalize(p + (fn - p * 0.4) * 0.42);
    float ndlB = clamp(dot(Nb, Ls), -1.0, 1.0);
    vec3 H = normalize(Ls + Vs);
    float nh = max(dot(Nb, H), 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(Nb, Vs), 0.0, 1.0), 5.0);
    float sp = pow(nh, 110.0) * 7.0 + pow(nh, 24.0) * 1.2 + pow(nh, 300.0) * 24.0 * smoothstep(0.72, 0.95, hc.x);
    sp *= smoothstep(-0.02, 0.10, ndlB);
    vec3 R = reflect(-Vs, Nb);
    vec3 env = mix(vec3(0.04, 0.03, 0.10), uAtmoColor * 0.7, smoothstep(-0.3, 0.6, dot(R, Ls)));
    env += sunC * pow(max(dot(R, Ls), 0.0), 30.0) * 1.8;
    vec3 outc = base * sunLi * (0.10 + 0.85 * smoothstep(-0.10, 0.12, ndlB) * max(ndlB, 0.0)) * (0.6 + 0.4 * facet);
    outc += sunC * sp * 0.55 + env * fres * 0.32;
    outc += emis * uEmissive * 0.72 * (0.75 + 0.25 * (1.0 - day));
    col = outc;
  }
#elif FW_KIND == 8
  {
    vec3 w = f2warp(p * 2.4 + vec3(seed * 1.3));
    vec3 q = p * 2.9 + (w - 0.5) * 1.0;
    float elev = f2fbm3(q * 1.7 + vec3(seed), 5);
    float ridge = f2ridge3(q * 3.0 + vec3(2.0, 1.0, 5.0), 5);
    vec2 wa = f2worley3(q * 1.9 + vec3(seed));
    float rimA = exp(-pow((wa.x - 0.31) / 0.055, 2.0));
    float bowlA = 1.0 - smoothstep(0.0, 0.31, wa.x);
    vec2 wb = f2worley3(q * 4.6 + vec3(3.0, 8.0, 1.0));
    float rimB = exp(-pow((wb.x - 0.30) / 0.05, 2.0));
    float bowlB = 1.0 - smoothstep(0.0, 0.30, wb.x);
    float maria = smoothstep(0.42, 0.62, f2fbm3(p * 2.2 + (w - 0.5) * 0.8 + vec3(seed * 0.7), 4));
    vec3 high = mix(uColorA * 0.7, uColorB, smoothstep(0.28, 0.78, elev + 0.25 * ridge));
    high *= 0.62 + 0.60 * ridge;
    high = mix(high, uColorA * 0.60, maria * 0.62);
    high *= 1.0 - 0.42 * bowlA - 0.25 * bowlB + 0.38 * rimA + 0.30 * rimB;
    vec3 rdir = normalize(vec3(0.35, 0.55, 0.62));
    vec3 re1 = normalize(cross(rdir, vec3(0.0, 1.0, 0.0)));
    vec3 re2 = cross(rdir, re1);
    vec2 rp = vec2(dot(p, re1), dot(p, re2));
    float rr = length(rp);
    float ra = atan(rp.y, rp.x);
    float rays = pow(0.5 + 0.5 * sin(ra * 43.0 + 2.5 * sin(ra * 11.0 + 1.0)), 7.0) * (1.0 - smoothstep(0.08, 0.75, rr)) * smoothstep(0.01, 0.05, rr);
    high = mix(high, mix(uColorB, vec3(0.82, 0.78, 0.70), 0.45) * 1.25, rays * 0.55);
    vec3 cq = p * 4.4 + (w - 0.5) * 1.2 + vec3(seed);
    vec2 wc = f2worley3(cq);
    float fissure = 1.0 - smoothstep(0.012, 0.10, wc.y - wc.x);
    float hot = smoothstep(0.40, 0.72, f2fbm3(p * 3.3 + w * 1.4 + vec3(seed * 1.7), 4));
    float glow = fissure * (0.35 + 0.65 * hot) * (0.55 + 0.45 * (1.0 - maria));
    vec3 emis = mix(uColorC * 0.9, vec3(1.0, 0.52, 0.22), 0.45) * glow * 1.7;
    emis += uColorC * pow(max(hot - 0.6, 0.0) / 0.4, 2.0) * fissure * 1.2;
    vec3 bt1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-4, 0.0, 0.0));
    vec3 bt2 = cross(p, bt1);
    float be = 0.022;
    vec3 pa = normalize(p + bt1 * be);
    vec3 pb = normalize(p + bt2 * be);
    float h0 = f2fbm3(p * 6.0 + vec3(seed), 3);
    float h1 = f2fbm3(pa * 6.0 + vec3(seed), 3);
    float h2 = f2fbm3(pb * 6.0 + vec3(seed), 3);
    vec3 Nb = normalize(p - (bt1 * (h1 - h0) + bt2 * (h2 - h0)) * 4.5);
    float ndlB = dot(Nb, Ls);
    vec3 outc = high * sunLi * (0.035 + 0.98 * smoothstep(-0.10, 0.14, ndlB) * max(ndlB, 0.0) * 1.25);
    outc += high * vec3(0.012, 0.011, 0.010);
    outc += emis * (0.30 + uEmissive * 0.55) * (0.65 + 0.35 * (1.0 - smoothstep(-0.15, 0.2, ndl)));
    col = outc;
  }
#else
  {
    vec3 w = f2warp(p * 2.6 + vec3(seed * 1.3));
    vec3 q = p * 2.9 + (w - 0.5) * 1.2;
    float elev = f2fbm3(q * 1.8 + vec3(seed), 5);
    float ridge = f2ridge3(q * 2.9 + vec3(2.0, 1.0, 5.0), 5);
    vec2 wa = f2worley3(q * 2.2 + vec3(seed));
    float bowl = 1.0 - smoothstep(0.0, 0.30, wa.x);
    float rim = exp(-pow((wa.x - 0.31) / 0.055, 2.0));
    vec2 wb = f2worley3(q * 4.8 + vec3(4.0, 1.0, 7.0));
    float seam = 1.0 - smoothstep(0.014, 0.10, wb.y - wb.x);
    vec3 colr = mix(uColorA * 0.55, uColorB, smoothstep(0.25, 0.80, elev + 0.35 * ridge));
    colr = mix(colr, uColorC, smoothstep(0.66, 0.92, ridge + 0.2 * elev) * 0.65);
    colr = mix(colr, uColorA * 0.45, seam * 0.55);
    colr *= 0.62 + 0.58 * ridge;
    colr *= 1.0 - 0.36 * bowl + 0.32 * rim;
    vec3 bt1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-4, 0.0, 0.0));
    vec3 bt2 = cross(p, bt1);
    float be = 0.022;
    vec3 pa = normalize(p + bt1 * be);
    vec3 pb = normalize(p + bt2 * be);
    float h0 = f2fbm3(p * 6.0 + vec3(seed), 3);
    float h1 = f2fbm3(pa * 6.0 + vec3(seed), 3);
    float h2 = f2fbm3(pb * 6.0 + vec3(seed), 3);
    vec3 Nb = normalize(p - (bt1 * (h1 - h0) + bt2 * (h2 - h0)) * 4.5);
    float ndlB = dot(Nb, Ls);
    vec3 outc = colr * sunLi * (0.045 + 0.96 * smoothstep(-0.10, 0.14, ndlB) * max(ndlB, 0.0) * 1.2);
    outc += colr * vec3(0.012, 0.013, 0.015);
    outc += uAtmoColor * uAtmoStrength * pow(1.0 - ndv, 3.0) * 0.4 * smoothstep(-0.2, 0.25, ndl);
    col = outc;
  }
#endif

  float rimG = pow(1.0 - ndv, 3.2);
  float term = exp(-pow((ndl - 0.02) / 0.16, 2.0));
  col += uAtmoColor * uAtmoStrength * rimG * (0.14 + 0.86 * smoothstep(-0.20, 0.30, ndl)) * 0.40;
  col += uAtmoColor * uAtmoStrength * term * rimG * 0.38;
  col += uAtmoColor * uAtmoStrength * 0.008 * (1.0 - day);
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;
