// worldExtra2.ts — FLIGHT 第二轮：大气壳 / 云层 / 星环 / 星空 / 恒星 / 吸积盘 GLSL
// 每个片元内用 __F2_NOISE__ 占位，由 worldShaders2.ts 注入 F2_NOISE。

export const F2_ATMOSPHERE_VERT = /* glsl */ `varying vec3 vWorldPos;
varying vec3 vCenter;
varying float vShellR;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vShellR = length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const F2_ATMOSPHERE_FRAG = /* glsl */ `uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uColor;
uniform float uStrength;
uniform float uPlanetRadius;
uniform float uDetail;

varying vec3 vWorldPos;
varying vec3 vCenter;
varying float vShellR;

__F2_NOISE__

void main() {
  vec3 L = normalize(uSunDir);
  vec3 rd = normalize(vWorldPos - cameraPosition);
  float rs = max(vShellR, 1e-4);
  vec3 ro = (cameraPosition - vCenter) / rs;
  float tca = dot(-ro, rd);
  float d2 = dot(ro, ro) - tca * tca;
  if (tca < 0.0 || d2 > 1.0) discard;
  float thc = sqrt(max(1.0 - d2, 0.0));
  float t0 = max(tca - thc, 0.0);
  float t1 = tca + thc;
  float thickness = max(1.0 - uPlanetRadius, 0.01);
  float H = 0.36 * thickness;
  float mu = dot(rd, L);
  float fwd = 0.62 + 1.0 * pow(max(mu, 0.0), 4.0);
  vec3 sum = vec3(0.0);
  float tau = 0.0;
  float ds = (t1 - t0) / 7.0;
  for (int i = 0; i < 7; i++) {
    float tt = t0 + (float(i) + 0.5) * ds;
    vec3 pos = ro + rd * tt;
    float r = max(length(pos), 1e-4);
    float alt = max(r - uPlanetRadius, 0.0);
    float dens = exp(-alt / H) + 0.035 * exp(-alt / (H * 5.0));
    float sun = dot(pos / r, L);
    float lit = smoothstep(-0.22, 0.24, sun);
    float low = 1.0 - smoothstep(0.0, 0.32, sun);
    vec3 sunset = mix(uColor, vec3(1.0, 0.46, 0.19), 0.78) * 1.12;
    vec3 tint = mix(uColor, sunset, low * 0.92);
    sum += dens * lit * tint;
    tau += dens * ds;
  }
  sum *= ds * 5.0 * fwd;
  sum += uColor * tau * 0.20;
  float edge = 1.0 - smoothstep(0.84, 1.0, d2);
  vec3 outc = sum * uStrength * 0.42 * edge;
  gl_FragColor = vec4(min(max(outc, 0.0), vec3(6.0)), 1.0);
}`;

export const F2_CLOUD_FRAG = /* glsl */ `#define FW_KIND __F2_KIND__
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
uniform float uDetail;
uniform float uPlanetRadius;

varying vec3 vObj;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalSun;
varying vec3 vLocalView;

__F2_NOISE__

void main() {
  vec3 p = normalize(vObj);
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 Ls = normalize(vLocalSun);
  vec3 Vs = normalize(vLocalView);
  float ndl = dot(N, L);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float t = uTime;
  float seed = uSeed;
  float cov = clamp(uCloud, 0.0, 1.0);
  int oct = uDetail > 0.78 ? 5 : 3;
  vec4 outc = vec4(0.0);
#if FW_KIND == 1 || FW_KIND == 5
  {
    float tm = t * 0.024;
    vec3 q = p;
    q.xz = f2rot(tm * 0.55 + p.y * 0.65) * q.xz;
    vec3 wv = f2warp(q * 2.6 + vec3(seed * 1.2, tm * 0.35, 0.7));
    float cover = 0.0;
    float shape = 0.0;
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      float lon = 0.45 + 0.95 * f2h11((seed + fk * 13.0) * 1.77);
      float lat = (k == 0 ? 0.34 : -0.30) + 0.14 * f2h11((seed + fk * 7.0) * 2.91);
      vec3 sd = normalize(vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)));
      vec3 se1 = normalize(cross(sd, vec3(0.0, 1.0, 0.0)));
      vec3 se2 = cross(sd, se1);
      vec2 sxy = vec2(dot(p, se1), dot(p, se2));
      float sr = length(sxy) * mix(1.3, 2.4, f2h11(seed * 0.7 + fk));
      float sa = atan(sxy.y, sxy.x);
      float sw = sa + 2.4 * log(max(sr, 0.03)) - tm * (0.9 + 0.7 * fk) + (wv.x - 0.5) * 1.6;
      float env = 1.0 - smoothstep(0.18, 0.62, sr);
      float arms = 0.5 + 0.5 * sin(sw * 2.0 + 5.0 * sr + 1.6 * wv.y);
      float sn = f2fbm3(vec3(cos(sw) * 2.2, sin(sw) * 2.2, sr * 4.0) + vec3(3.0 * fk + seed), 4);
      cover += env * smoothstep(0.35, 0.78, arms * 0.38 + sn * 0.62) * 0.9;
      shape += env * arms;
    }
    vec3 qs = vec3(q.x * 2.2, q.y * 5.5, q.z * 2.2) + (wv - 0.5) * 3.2;
    float fb = f2fbm3(qs + vec3(1.7, 3.0 + seed, 5.0) + vec3(0.0, tm, 0.0), oct);
    fb += 0.16 * (f2n3(qs * 4.3 + vec3(2.0, 8.0, 1.0)) - 0.5);
    float band = 0.5 + 0.5 * sin(q.y * 9.0 + 1.5 * sin(q.y * 3.7 + seed) + 2.0 * (wv.z - 0.5));
    float th = 0.61 - 0.17 * cov;
    float baseD = smoothstep(th, th + 0.15, fb + 0.11 * (band - 0.5));
    float d = clamp(baseD * 0.55 + cover * 0.72, 0.0, 1.0);
    vec3 ps = normalize(p + Ls * 0.035);
    float shN = f2fbm3(vec3(ps.x * 2.2, ps.y * 5.5, ps.z * 2.2) + (wv - 0.5) * 3.2 + vec3(1.7, 3.0 + seed, 5.0), 3);
    float self = smoothstep(th, th + 0.22, shN + 0.09 * (band - 0.5));
    float thk = smoothstep(0.22, 0.9, d);
    vec3 bt1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-4, 0.0, 0.0));
    vec3 bt2 = cross(p, bt1);
    vec3 p1 = normalize(p + bt1 * 0.028);
    vec3 p2 = normalize(p + bt2 * 0.028);
    float hb = f2fbm3(vec3(p.x * 3.3, p.y * 8.0, p.z * 3.3) + wv * 1.6 + vec3(0.0, tm * 0.7, 0.0), 3);
    float hb1 = f2fbm3(vec3(p1.x * 3.3, p1.y * 8.0, p1.z * 3.3) + wv * 1.6 + vec3(0.0, tm * 0.7, 0.0), 3);
    float hb2 = f2fbm3(vec3(p2.x * 3.3, p2.y * 8.0, p2.z * 3.3) + wv * 1.6 + vec3(0.0, tm * 0.7, 0.0), 3);
    vec3 Nc = normalize(p - (bt1 * (hb1 - hb) + bt2 * (hb2 - hb)) * 0.22);
    float lit = smoothstep(-0.18, 0.26, dot(Nc, Ls));
    vec3 sunCl = mix(vec3(1.0, 0.46, 0.18), vec3(1.0, 0.95, 0.86), smoothstep(-0.06, 0.34, ndl));
    vec3 c = sunCl * (0.82 * lit * (0.42 + 0.58 * self)) * (0.72 + 0.52 * clamp(fb + cover, 0.0, 1.0));
    c += vec3(0.012, 0.02, 0.04) * (0.4 + 0.8 * thk) * (0.4 + 0.6 * (1.0 - lit));
    float crim = pow(1.0 - ndv, 3.0);
    c += sunCl * crim * lit * (0.4 + 0.9 * (1.0 - thk)) * 0.55;
    float alpha = smoothstep(0.04, 0.72, d);
    alpha *= smoothstep(0.0, 0.22, cov);
    alpha *= mix(0.45, 1.0, smoothstep(0.0, 0.28, ndv));
    outc = vec4(c, clamp(alpha * 0.72, 0.0, 0.88));
  }
#elif FW_KIND == 0
  {
    float tm = t * 0.015;
    vec3 q = p;
    q.xz = f2rot(tm * 0.4 + p.y * 0.9) * q.xz;
    vec3 wv = f2warp(q * 2.0 + vec3(seed * 1.3, 0.4, 1.1));
    float f = f2fbm3(vec3(q.x * 2.1, q.y * 7.0, q.z * 2.1) + (wv - 0.5) * 2.8 + vec3(seed), 4);
    float streak = f2fbm3(vec3(q.x * 4.0, q.y * 20.0, q.z * 4.0) + (wv - 0.5) * 2.0 + vec3(0.0, tm, 0.0), 3);
    float band = 0.5 + 0.5 * sin(q.y * 11.0 + 1.7 * sin(q.y * 4.0 + seed) + 2.2 * (wv.x - 0.5));
    float d = smoothstep(0.55, 0.80, f * 0.62 + streak * 0.34 + 0.12 * band);
    float lit = smoothstep(-0.2, 0.26, dot(p, Ls));
    vec3 sunCl = mix(vec3(1.0, 0.48, 0.20), vec3(1.0, 0.95, 0.86), smoothstep(-0.06, 0.34, ndl));
    vec3 c = mix(sunCl * (1.0 * lit + 0.03), uColorC * (0.9 * lit + 0.05), 0.35) * (0.65 + 0.55 * f);
    c += sunCl * pow(1.0 - ndv, 3.0) * lit * 0.55;
    float alpha = d * smoothstep(0.0, 0.25, cov) * 0.34;
    alpha *= mix(0.4, 1.0, smoothstep(0.0, 0.25, ndv));
    outc = vec4(c, alpha);
  }
#elif FW_KIND == 3
  {
    float tm = t * 0.02;
    vec3 wv = f2warp(p * 3.0 + vec3(seed));
    vec3 q = p * 3.3 + (wv - 0.5) * 1.6 + vec3(0.0, tm * 0.4, 0.0);
    float f = f2fbm3(q * 2.2, 4);
    float streak = f2fbm3(vec3(q.x * 2.0, q.y * 9.0, q.z * 2.0), 3);
    float d = smoothstep(0.52, 0.78, f * 0.55 + streak * 0.5);
    float lit = smoothstep(-0.18, 0.25, dot(p, Ls));
    vec3 c = mix(vec3(1.0, 0.52, 0.25), vec3(0.92, 0.96, 1.0), smoothstep(0.0, 0.4, ndl)) * (0.95 * lit + 0.06);
    outc = vec4(c, d * (0.25 + 0.55 * cov) * 0.6);
  }
#elif FW_KIND == 4
  {
    vec3 wv = f2warp(p * 2.4 + vec3(seed));
    vec3 q = vec3(p.x * 1.8, p.y * 6.4, p.z * 1.8) + (wv - 0.5) * 2.6 + vec3(t * 0.012, 0.0, 0.0);
    float f = f2fbm3(q * 2.2, 4);
    float d = smoothstep(0.50, 0.80, f);
    float lit = smoothstep(-0.2, 0.25, dot(p, Ls));
    vec3 c = mix(vec3(1.0, 0.50, 0.22), vec3(1.0, 0.80, 0.58), smoothstep(0.0, 0.4, ndl)) * (0.90 * lit + 0.04);
    outc = vec4(c, d * smoothstep(0.0, 0.25, cov) * 0.42);
  }
#elif FW_KIND == 2
  {
    vec3 wv = f2warp(p * 3.0 + vec3(seed));
    float f = f2fbm3(vec3(p.x * 3.0, p.y * 9.0, p.z * 3.0) + (wv - 0.5) * 2.4 + vec3(0.0, t * 0.02, 0.0), 4);
    float d = smoothstep(0.55, 0.82, f);
    float lit = smoothstep(-0.2, 0.25, dot(p, Ls));
    float ember = smoothstep(0.45, 0.75, f2fbm3(p * 5.0 + wv * 2.0, 3));
    vec3 c = mix(vec3(0.035, 0.028, 0.026), vec3(0.9, 0.30, 0.08), 0.25 + 0.5 * ember * (1.0 - lit)) * (0.8 + 0.6 * lit);
    outc = vec4(c, d * smoothstep(0.0, 0.25, cov) * 0.42);
  }
#endif
  if (outc.a < 0.004) discard;
  if (uPlanetRadius <= 0.0) discard;
  gl_FragColor = outc;
}`;

export const F2_RING_VERT = /* glsl */ `varying vec2 vLocal;
varying vec3 vWorldPos;
varying vec3 vCenter;
varying vec3 vRingN;

void main() {
  vLocal = position.xy;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vRingN = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const F2_RING_FRAG = /* glsl */ `uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uInner;
uniform float uOuter;
uniform float uPlanetRadius;
uniform float uOpacity;
uniform float uSeed;
uniform float uDetail;

varying vec2 vLocal;
varying vec3 vWorldPos;
varying vec3 vCenter;
varying vec3 vRingN;

__F2_NOISE__

void main() {
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 rn = normalize(vRingN);
  float r = length(vLocal);
  float rp = r / max(uPlanetRadius, 1e-4);
  float span = max(uOuter - uInner, 1e-4);
  float t = (rp - uInner) / span;
  if (t < -0.01 || t > 1.01) discard;
  t = clamp(t, 0.0, 1.0);
  float phi = atan(vLocal.y, vLocal.x);
  float seed = uSeed;
  float gs = f2h11(seed * 0.37 + 0.5);
  float fhz = length(cameraPosition - vWorldPos) * 0.00077 / max(uPlanetRadius, 1e-4);
  float fade4 = 1.0 - smoothstep(0.03, 0.09, fhz * 330.0);
  float fade3 = 1.0 - smoothstep(0.05, 0.16, fhz * 178.0);
  float s1 = 0.5 + 0.5 * sin(t * 46.0 + 2.8 * sin(t * 13.0 + seed) + 0.8 * sin(seed * 5.0));
  float s2 = 0.5 + 0.5 * sin(t * 96.0 + 4.0 * sin(t * 21.0 + seed * 2.0) + 1.6 * sin(phi * 2.0 + t * 26.0));
  float s3 = 0.5 + 0.5 * sin(t * 178.0 + 3.5 * sin(t * 37.0 + 1.0) + 1.2 * sin(phi * 3.0 - t * 14.0));
  float s4 = 0.5 + 0.5 * sin(t * 330.0 + 2.0 * sin(t * 55.0) + seed);
  float rn1 = f2n2(vec2(t * 110.0 + seed * 3.0, 3.7));
  float rn2 = f2n2(vec2(t * 280.0 + seed, 9.1));
  float gr = f2n2(vec2(t * 150.0 + seed, phi * 26.0));
  float gr2 = f2n2(vec2(t * 90.0 + 4.0, phi * 54.0 + seed));

  float gCenter = 0.655 + 0.04 * (gs - 0.5);
  float gapA = 0.16 + 0.05 * gs;
  float zoneInner = (1.0 - smoothstep(gapA - 0.01, gapA + 0.035, t)) * smoothstep(0.0, 0.045, t);
  float zoneMain = smoothstep(gapA, gapA + 0.05, t) * (1.0 - smoothstep(gCenter - 0.015, gCenter + 0.02, t));
  float zoneOuter = smoothstep(gCenter + 0.055, gCenter + 0.085, t) * (1.0 - smoothstep(0.845 + 0.02 * gs, 0.885 + 0.02 * gs, t));
  float zoneF = smoothstep(0.895, 0.912, t) * (1.0 - smoothstep(0.935, 0.952, t));
  float zoneDust = smoothstep(0.94, 0.965, t) * (1.0 - smoothstep(0.975, 1.0, t));

  float dens = 0.0;
  dens += zoneInner * (0.16 + 0.30 * s1 + 0.18 * s2 + 0.22 * rn1) * 0.55;
  dens += zoneMain * (0.60 + 0.24 * s1 + 0.22 * s2 + 0.22 * rn1 + 0.12 * (s3 - 0.5) * fade3 + 0.10 * (s4 - 0.5) * fade4) * (0.82 + 0.32 * rn1);
  float gap1 = exp(-pow((t - (0.285 + 0.04 * gs)) / 0.0075, 2.0));
  float gap2 = exp(-pow((t - (0.485 - 0.03 * gs)) / 0.0055, 2.0));
  float gap3 = exp(-pow((t - (0.555 + 0.02 * gs)) / 0.0040, 2.0));
  dens *= 1.0 - 0.92 * gap1 - 0.78 * gap2 - 0.56 * gap3;
  dens += (exp(-pow((t - (0.36 + 0.02 * gs)) / 0.006, 2.0)) * 0.34 + exp(-pow((t - 0.408) / 0.003, 2.0)) * 0.18) * (0.6 + 0.6 * rn1);
  float cas = smoothstep(gCenter - 0.022, gCenter + 0.012, t) * (1.0 - smoothstep(gCenter + 0.038, gCenter + 0.068, t));
  float casD = 0.03 + 0.22 * exp(-pow((t - (gCenter + 0.020)) / 0.008, 2.0)) + 0.11 * exp(-pow((t - (gCenter + 0.043)) / 0.005, 2.0));
  dens = mix(dens, casD * (0.6 + 0.7 * rn1), cas * 0.90);
  dens += zoneOuter * (0.38 + 0.20 * s1 + 0.16 * s2 + 0.15 * rn1 + 0.10 * (s3 - 0.5) * fade3);
  dens *= 1.0 - 0.92 * exp(-pow((t - (0.765 + 0.02 * gs)) / 0.0055, 2.0));
  dens *= 1.0 - 0.62 * exp(-pow((t - (0.818 - 0.01 * gs)) / 0.0035, 2.0));
  dens += zoneF * (0.20 + 0.28 * rn1 + 0.22 * s2) * (0.55 + 0.55 * f2n2(vec2(phi * 4.0 + 0.5, t * 8.0)));
  dens += zoneDust * 0.06 * (0.5 + rn1);
  dens *= 0.90 + 0.22 * (gr - 0.5);
  dens += zoneMain * 0.10 * smoothstep(0.72, 0.92, gr) * (0.45 + 0.55 * s2);
  // azimuthal density arcs / spokes
  float arcs = 0.78 + 0.32 * f2n2(vec2(cos(phi) * 1.8 + rp * 2.4 + seed, sin(phi) * 1.8 - rp * 1.7));
  dens *= arcs;
  float spoke = smoothstep(0.66, 0.92, f2n2(vec2(phi * 17.0 + uTime * 0.006, t * 3.2)));
  dens *= 1.0 + 0.16 * spoke * (1.0 - smoothstep(0.15, 0.45, t)) * smoothstep(0.15, 0.5, rn1);
  dens = max(dens, 0.0) * smoothstep(0.0, 0.028, t) * (1.0 - smoothstep(0.972, 1.0, t));

  // ---- albedo: rock/dust (inner) -> ice (main) -> cool ice/dust (outer)
  vec3 alb = mix(uColorB * 0.85, uColorA * 1.06, smoothstep(0.02, 0.52, t + 0.22 * (s1 - 0.5)));
  alb = mix(alb, uColorA * 1.12, smoothstep(0.60, 0.78, t) * 0.45);
  alb *= 0.82 + 0.34 * rn1;
  alb *= 0.86 + 0.30 * s2;
  alb *= 0.90 + 0.24 * (gr2 - 0.5);
  alb = mix(alb, alb * vec3(0.84, 0.94, 1.12) + vec3(0.015, 0.025, 0.04), smoothstep(0.66, 1.0, t) * 0.6);
  alb = mix(alb, alb * vec3(1.12, 1.04, 0.92), (1.0 - smoothstep(0.0, 0.42, t)) * 0.45);

  // ---- lighting: incidence + opposition/forward scattering + earthshine
  float muL = abs(dot(rn, L));
  float muV = abs(dot(rn, V));
  float back = pow(max(dot(-V, L), 0.0), 2.0);
  float illum = (0.40 + 0.60 * smoothstep(0.0, 0.55, muL)) * (0.62 + 0.46 / (0.42 + muV));
  float fwdS = (0.30 + 1.10 * back + 0.55 * back * back) * (0.62 + 0.78 * (1.0 - muV));
  float light = illum + fwdS * 0.62;
  vec3 litTint = mix(vec3(1.0, 0.94, 0.84), vec3(0.82, 0.92, 1.08), back * 0.55);
  vec3 litC = alb * litTint;

  // ---- planet shadow on the ring (cylindrical, soft penumbra)
  vec3 oc = vCenter - vWorldPos;
  float ts = dot(oc, L);
  float d2 = dot(oc, oc) - ts * ts;
  float R2 = uPlanetRadius * uPlanetRadius;
  float shadow = 1.0;
  if (ts > 0.0) shadow = smoothstep(R2 * 0.80, R2 * 1.24, d2);
  float rimGlow = 0.0;
  if (ts > 0.0) rimGlow = exp(-pow((sqrt(max(d2, 0.0)) - uPlanetRadius) / (uPlanetRadius * 0.045), 2.0));
  float innerEdge = 1.0 - smoothstep(0.0, 0.075, t);

  float tau = dens * 1.55 * uOpacity;
  float alpha = 1.0 - exp(-tau);
  alpha *= 1.0 - 0.42 * innerEdge;
  alpha *= smoothstep(0.0, 0.012, t) * (1.0 - smoothstep(0.975, 1.0, t));
  if (alpha < 0.003) discard;

  vec3 col = litC * light * (0.58 + 0.68 * smoothstep(0.22, 0.95, dens)) * 0.34;
  col *= 0.07 + 0.93 * shadow;
  col += alb * vec3(0.005, 0.007, 0.012) * (0.5 + 0.5 * (1.0 - shadow));
  col += mix(uColorA, vec3(0.90, 0.95, 1.0), 0.35) * rimGlow * (0.22 + 0.85 * back) * 0.35;
  col += alb * innerEdge * (0.35 + 0.65 * back) * 0.14;
  col *= 1.0 + 0.52 * smoothstep(0.50, 1.0, dens) * (0.35 + 0.65 * back);
  col *= 0.78 + 0.22 * smoothstep(0.0, 0.4, t);
  gl_FragColor = vec4(min(max(col, 0.0), vec3(6.0)), clamp(alpha, 0.0, 1.0));
}`;

export const F2_SKY_VERT = /* glsl */ `varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const F2_SKY_FRAG = /* glsl */ `uniform float uTime;
uniform vec3 uGalacticDir;
uniform vec3 uGalacticNormal;
varying vec3 vWorldPos;

__F2_NOISE__

vec3 f2StarLayer(vec3 rd, float scale, float seed, float density, float size, float gain, float band) {
  vec3 p = rd * scale + seed * 1.71;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = f2h31(cell + seed);
  float dens = min(density * band, 0.30);
  if (h > dens) return vec3(0.0);
  vec3 off = (f2h33(cell + 5.31 + seed) - 0.5) * 0.58;
  float d = length(f - off);
  float core = 1.0 - smoothstep(0.0, size, d);
  core = core * core;
  float halo = exp(-d * d / (size * size * 2.4)) * 0.34;
  float temp = f2h31(cell + 91.7 + seed);
  vec3 tint = mix(vec3(0.56, 0.72, 1.0), vec3(1.0, 0.80, 0.58), smoothstep(0.12, 0.78, temp));
  tint = mix(tint, vec3(0.94, 0.97, 1.0), smoothstep(0.87, 1.0, temp));
  float mag = 0.30 + 0.70 * f2h31(cell + 17.93 + seed);
  float tw = 0.82 + 0.18 * sin(uTime * (0.6 + temp * 2.6) + h * 57.0);
  return tint * (core * 2.4 + halo * 0.26) * mag * tw * gain;
}

void main() {
  vec3 n = normalize(vWorldPos - cameraPosition);
  vec3 gd = normalize(uGalacticDir);
  vec3 gn = normalize(uGalacticNormal);
  float lat = dot(n, gn);
  float band = exp(-lat * lat * 14.0);
  float band2 = exp(-lat * lat * 3.5);
  float toCore = max(dot(n, gd), 0.0);
  vec3 q = n * 2.6 + vec3(1.0, 0.0, 2.0);
  vec3 wv = f2warp(q * 1.2 + vec3(0.0, 0.0, uTime * 0.004));
  float f1 = f2fbm3(q + (wv - 0.5) * 1.4, 5);
  float f2 = f2fbm3(q * 2.3 + vec3(4.0, 1.0, 7.0) + (wv - 0.5) * 1.0, 4);
  float cl = smoothstep(0.42, 0.72, f1 * 0.62 + f2 * 0.42);
  float lane = smoothstep(0.48, 0.62, f2);
  vec3 neb = mix(vec3(0.0045, 0.010, 0.024), vec3(0.024, 0.014, 0.0095), f2);
  vec3 col = vec3(0.0006, 0.0009, 0.0019);
  col += neb * (0.10 + 0.90 * cl) * (0.10 + band * 1.05) * (1.0 - 0.62 * lane * band);
  col += vec3(0.004, 0.007, 0.014) * exp(-pow(dot(n, normalize(vec3(-0.6, 0.1, -0.79))), 2.0) * 3.0);
  col += vec3(0.055, 0.032, 0.016) * pow(toCore, 6.0) * (0.35 + 0.75 * band);
  col += vec3(0.040, 0.055, 0.100) * pow(toCore, 24.0) * 0.8;
  float rift = smoothstep(0.5, 0.7, f2fbm3(n * 5.5 + vec3(3.0, 7.0, 1.0) + gn * 4.0, 4));
  col *= 1.0 - 0.42 * band2 * rift;

  float sb = 0.62 + 0.95 * band + 0.30 * band2;
  col += f2StarLayer(n, 46.0, 3.0, 0.17, 0.085, 1.15, sb);
  col += f2StarLayer(n, 92.0, 11.0, 0.15, 0.066, 0.78, sb);
  col += f2StarLayer(n, 170.0, 23.0, 0.14, 0.052, 0.48, sb);
  col += f2StarLayer(n, 310.0, 37.0, 0.16, 0.044, 0.32, 0.8 + 0.6 * band);
  col += f2StarLayer(n, 26.0, 51.0, 0.075, 0.10, 2.4, 0.6 + 0.75 * band);
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

export const F2_STAR_VERT = /* glsl */ `varying vec3 vObj;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vObj = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const F2_STAR_FRAG = /* glsl */ `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform float uSeed;
uniform float uEmissive;
uniform float uDetail;

varying vec3 vObj;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

__F2_NOISE__

void main() {
  vec3 p = normalize(vObj);
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float mu = clamp(dot(N, V), 0.0, 1.0);
  float seed = uSeed;
  float t = uTime;
  int oct = uDetail > 0.78 ? 6 : (uDetail > 0.45 ? 4 : 3);

  vec3 wq = f2warp(p * 3.2 + vec3(seed * 0.7, 0.0, t * 0.015));
  vec3 q = p * 6.0 + (wq - 0.5) * 2.4 + vec3(0.0, t * 0.02, 0.0);
  float flow = f2fbm3(q * 1.3 + vec3(seed), oct);
  float rid = f2ridge3(q * 1.9 + vec3(2.0, t * 0.02, 1.0), 4);
  vec2 g1 = f2worley3(p * 9.0 + vec3(seed, t * 0.035, 0.0) + (wq - 0.5) * 0.8);
  float gran1 = 1.0 - smoothstep(0.0, 0.60, g1.x);
  gran1 = pow(gran1, 1.5);
  vec2 g2 = f2worley3(p * 23.0 + vec3(0.0, seed * 2.0, t * 0.06));
  float gran2 = 1.0 - smoothstep(0.0, 0.55, g2.x);
  float lane = smoothstep(0.0, 0.18, g1.y - g1.x);
  float heat = clamp(0.28 + 0.62 * flow + 0.46 * gran1 + 0.18 * gran2 + 0.18 * rid - 0.16 * lane, 0.0, 1.25);
  vec3 base = mix(uColorC * 0.60, uColorB, smoothstep(0.12, 0.52, heat));
  base = mix(base, uColorA, smoothstep(0.52, 0.95, heat));

  vec3 sp1 = normalize(vec3(0.38 + 0.3 * f2h11(seed * 1.3), 0.30, 0.60));
  float sdot = dot(p, sp1);
  float spot = smoothstep(0.945, 0.978, sdot + 0.02 * f2n3(p * 9.0));
  float pen = smoothstep(0.86, 0.94, sdot + 0.025 * f2n3(p * 4.5 + 3.0));
  base = mix(base, mix(uColorB * 0.55, uColorC * 0.35, 0.45), pen * 0.75);
  base *= 1.0 - 0.72 * spot;
  float fac = smoothstep(0.80, 0.88, sdot + 0.04 * f2n3(p * 7.0)) * (1.0 - smoothstep(0.90, 0.96, sdot));
  base += mix(uColorA, uColorB, 0.5) * fac * 0.45;

  vec3 fl = normalize(vec3(-0.52, 0.42, 0.62));
  float fdot = max(dot(p, fl), 0.0);
  float ribbon = pow(fdot, 22.0) * (0.55 + 0.45 * sin(t * 1.6 + fdot * 30.0 + f2n3(p * 13.0) * 6.0));
  base += uColorA * max(ribbon, 0.0) * 1.4;

  float mag = pow(abs(p.y), 9.0) * (0.65 + 0.35 * sin(t * 2.3 + p.x * 8.0));
  base += mix(uColorB, uColorA, 0.4) * mag * 0.8;

  float ld = 0.26 + 0.74 * pow(mu, 0.55);
  vec3 chromo = uColorB * pow(1.0 - mu, 2.8) * 0.7 + uColorA * pow(1.0 - mu, 5.0) * 1.0;
  float loops = f2ridge3(vec3(p.x * 3.2, p.y * 14.0, p.z * 3.2) + vec3(t * 0.04, 0.0, seed), 4);
  float limbMask = smoothstep(0.35, 0.95, 1.0 - mu);
  base += mix(uColorB, uColorA, 0.5) * smoothstep(0.58, 0.92, loops) * (0.18 + 1.5 * limbMask) * 0.55;
  vec3 col = base * (0.50 + 0.92 * heat) * ld * uEmissive * 0.40 + chromo * uEmissive * 0.24;
  col += uColorA * pow(1.0 - mu, 3.5) * 0.14 * uEmissive;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

export const F2_DISK_VERT = /* glsl */ `varying vec2 vLocal;
varying vec3 vWorldPos;
varying vec3 vCenter;
varying vec3 vAxis;
varying vec3 vRadW;
varying vec3 vTanW;

void main() {
  vLocal = position.xy;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  mat3 m = mat3(modelMatrix);
  vCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 axis = normalize(m * vec3(0.0, 0.0, 1.0));
  vAxis = axis;
  vec3 rad = normalize(m * vec3(position.x, position.y, 0.0));
  vRadW = rad;
  vTanW = cross(axis, rad);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const F2_DISK_FRAG = /* glsl */ `uniform float uTime;
uniform float uSeed;
uniform float uInner;
uniform float uOuter;
uniform float uIntensity;
uniform float uDetail;

varying vec2 vLocal;
varying vec3 vWorldPos;
varying vec3 vCenter;
varying vec3 vAxis;
varying vec3 vRadW;
varying vec3 vTanW;

__F2_NOISE__

void main() {
  float r = length(vLocal);
  if (r < uInner * 0.985 || r > uOuter * 1.04) discard;
  float rn = r / max(uInner, 1e-4);
  float t = clamp((r - uInner) / max(uOuter - uInner, 1e-3), 0.0, 1.0);
  float phi = atan(vLocal.y, vLocal.x);
  float seed = uSeed;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float dop = dot(vTanW, V);
  float beta = clamp(0.70 / sqrt(max(rn, 1.02)), 0.0, 0.82);
  float lr = log(max(rn, 1.001));
  float om = uTime * 0.42 / pow(max(rn, 1.0), 1.5);
  float ph = phi - om;
  vec3 pc = vec3(cos(ph), sin(ph), 0.0);
  vec3 q = pc * (1.8 + 1.6 * rn) + vec3(0.0, 0.0, lr * 4.5 + seed * 0.7);
  vec3 wq = vec3(f2n3(q * 0.9 + vec3(0.0, 0.0, uTime * 0.025)), f2n3(q * 0.9 + vec3(5.2, 1.3, 0.0)), f2n3(q * 0.9 + vec3(1.7, 8.1, 3.0)));
  q += (wq - 0.5) * 2.2;
  int oct = uDetail > 0.78 ? 5 : 3;
  float turb = f2fbm3(q * 1.55, oct);
  float fil = f2fbm3(q * 4.6 + vec3(2.0, 1.0, 0.0), 4);
  float ws = 0.5 + 0.5 * sin(ph * 3.0 - lr * 11.0 + 4.6 * (turb - 0.5) + 1.3 * sin(ph * 5.0 + lr * 3.0));
  float arms = ws * ws;
  float rid = f2ridge3(vec3(pc.x * 2.4, pc.y * 2.4, lr * 1.1 + 0.6 * sin(ph * 2.0)), 4);
  float ringlet = 0.5 + 0.5 * sin(rn * 56.0 + 3.0 * sin(rn * 13.0 + 1.4) + 2.0 * fil);
  float dens = 0.42 * turb + 0.28 * fil + 0.26 * arms + 0.22 * rid;
  dens = smoothstep(0.30, 0.80, dens);
  dens *= 0.72 + 0.36 * ringlet;

  float temp = pow(max(rn, 1.0), -0.90);
  vec3 hot = vec3(1.0, 0.86, 0.62);
  vec3 mid = vec3(1.0, 0.55, 0.24);
  vec3 cool = vec3(0.62, 0.15, 0.030);
  vec3 c = mix(cool, mid, smoothstep(0.10, 0.48, temp));
  c = mix(c, hot, smoothstep(0.48, 0.95, temp));
  float boost = pow(clamp(1.0 + beta * dop * 0.95, 0.15, 2.0), 3.0);
  c = mix(c, c * vec3(0.70, 0.84, 1.12) + vec3(0.02, 0.04, 0.10), smoothstep(0.05, 0.85, dop) * 0.45);
  c = mix(c, c * vec3(1.12, 0.68, 0.36), smoothstep(0.05, 0.85, -dop) * 0.40);

  float pin = exp(-(rn - 1.0) * 10.0);
  float p2 = exp(-pow((rn - 1.08) / 0.022, 2.0)) * 0.45;
  float photon = pin * 1.6 + p2;
  float edgeIn = smoothstep(0.0, 0.035, rn - 1.0);
  float edgeOut = 1.0 - smoothstep(0.68, 1.0, t);
  edgeOut *= edgeOut;
  float lum = dens * (0.42 + 0.90 * temp) * boost * (0.55 + 0.85 * temp);
  lum += photon * (0.55 + 0.22 * boost);
  lum *= edgeIn * edgeOut;
  c += vec3(1.0, 0.86, 0.68) * photon * 0.5;
  vec3 col = c * lum * uIntensity * 0.62;
  if (col.r + col.g + col.b < 0.0015) discard;
  gl_FragColor = vec4(min(col, vec3(7.0)), 1.0);
}`;
