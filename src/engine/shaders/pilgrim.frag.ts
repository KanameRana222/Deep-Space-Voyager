import { COMMON_HEADER } from './common.glsl.ts';

export const pilgrimFragment = /* glsl */ `
${COMMON_HEADER}

// ============================================================================
//  PILGRIM · 远客 — DEEP SCAN of a periodic comet around 烛龙
//  ---------------------------------------------------------------------------
//  STORY (uStory 0 → 1)
//   0.00–0.24  wide: a comet crossing the deep field — straight cyan ion tail,
//              curved golden dust fan, warm sun glare at upper right
//   0.24–0.44  push-in through the coma; the sublimation jets ignite
//   0.44–0.74  skim the dirty-ice nucleus: raymarched irregular body, frost
//              veins, glowing fissures, 3 vent jets + golden dust fountain
//   0.74–1.00  dive into the tail and look back at both tails + sun
//
//  All colour is linear HDR; ACES + bloom + flare + CA + grain follow in engine.
// ============================================================================

#define PG_A normalize(vec2(-0.78, -0.62))     // anti-solar direction (p-space, y up)
#define PG_P vec2(0.62, -0.78)                 // +90deg from PG_A (dust side)
#define PG_S normalize(vec2(0.78, 0.62))       // toward the sun

float pgFbm2(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise2(p);
    p = p * 2.07 + vec2(13.7, 4.1);
    a *= 0.5;
  }
  return s;
}

float pgGauss(float x, float w) { return exp(-(x * x) / (w * w)); }

float pgSmin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// ---------------------------------------------------------------- deep field
vec3 pgDeepField(vec3 rd) {
  vec3 n = normalize(rd);
  // a dusty galactic band running diagonally behind the comet
  float bd1 = dot(n, normalize(vec3(0.62, 0.56, 0.55)));
  float bd2 = dot(n, normalize(vec3(-0.52, 0.36, 0.77)));
  float b1 = exp(-bd1 * bd1 * 5.5);
  float b2 = exp(-bd2 * bd2 * 11.0);
  float w1 = fbm3low(n * 2.25 + vec3(1.7, 0.3, 4.9));
  float w2 = fbm3low(n * 4.65 + vec3(5.1, 2.2, 1.3));
  float cl = smoothstep(0.28, 0.80, w1 * 0.70 + w2 * 0.42);
  vec3 c = vec3(0.014, 0.030, 0.068) * cl * (0.40 + 1.65 * b1);
  c += vec3(0.086, 0.050, 0.026) * smoothstep(0.42, 0.86, w2 * 0.62 + w1 * 0.34) * (0.30 + 1.20 * b1 + 0.45 * b2);
  c += vec3(0.014, 0.036, 0.072) * (0.28 + b2 * 1.1) * (0.5 + 0.7 * w1);
  float lane = smoothstep(0.40, 0.72, fbm3low(n * 3.1 + vec3(7.1, 1.9, 3.3)));
  c *= mix(1.0, 0.30, lane * saturate(b1 * 1.3));
  return c;
}

vec3 pgFineStars(vec3 rd) {
  vec3 p = normalize(rd) * 168.0 + 5.3;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash31(cell);
  if (h < 0.72) return vec3(0.0);
  vec3 off = (hash33(cell + 2.7) - 0.5) * 0.64;
  float d = length(f - off);
  float glow = exp(-(d * d) / 0.0024);
  float temp = hash31(cell + 61.3);
  vec3 tint = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.90, 0.76), smoothstep(0.35, 0.9, temp));
  float tw = 0.80 + 0.20 * sin(uTime * (0.5 + temp * 2.2) + h * 43.0) * uMotion;
  return tint * glow * (0.35 + 1.05 * hash31(cell + 3.1)) * tw;
}

// ---------------------------------------------------------------- sun glare
vec3 pgSun(vec2 p, vec2 SUN, float t) {
  vec2 d = p - SUN;
  float r = length(d);
  float ang = atan(d.y, d.x);
  vec3 warm = vec3(1.0, 0.86, 0.68);
  vec3 col = vec3(0.0);
  col += warm * 46.0 * pgGauss(r, 0.0055);
  col += warm * 7.5 * pgGauss(r, 0.0175);
  col += vec3(1.0, 0.76, 0.48) * 1.10 / (1.0 + (r / 0.050) * (r / 0.050));
  col += vec3(1.0, 0.64, 0.38) * 0.30 * exp(-r / 0.21);
  // anamorphic streak
  col += vec3(0.86, 0.92, 1.0) * (exp(-abs(d.y) * 260.0) * exp(-abs(d.x) * 5.5) * 1.25
        + exp(-abs(d.y) * 62.0) * exp(-abs(d.x) * 8.0) * 0.24);
  // diffraction rays, slowly breathing
  float rayMod = 0.35 + 0.65 * vnoise2(vec2(ang * 2.3 + 3.1, t * 0.05));
  float ray = pow(0.5 + 0.5 * cos(ang * 8.0 + 1.7 * sin(ang * 2.3 + t * 0.12) + 0.6), 9.0) * rayMod;
  col += vec3(1.0, 0.84, 0.62) * ray * exp(-r * 6.0) * 0.50;
  // faint chromatic halo
  float ringX = (r - 0.105) / 0.010;
  col += vec3(0.55, 0.74, 1.0) * exp(-ringX * ringX) * 0.035 * smoothstep(0.0, 0.04, r);
  return col;
}

// ---------------------------------------------------------------- ion tail
vec3 pgIonTail(vec2 q, float t) {
  float u = dot(q, PG_A);
  float v = dot(q, PG_P);
  if (u < -0.03) return vec3(0.0);
  float uu = max(u, 0.0);

  // Alfven-kink waves travelling down the tail + low frequency wander
  float wav = 0.014 * sin(uu * 5.2 - t * 1.8) * smoothstep(0.02, 0.32, uu)
            + 0.007 * sin(uu * 13.5 + t * 1.35 + 1.7) * smoothstep(0.06, 0.42, uu);
  wav += 0.016 * (pgFbm2(vec2(uu * 3.0 - t * 0.45, 2.1)) - 0.42) * smoothstep(0.10, 0.55, uu);
  float vv = v - wav;
  float w = 0.011 + 0.040 * uu + 0.100 * uu * uu;
  float sv = vv / w;
  float prof = exp(-sv * sv * 1.8);
  float spine = exp(-sv * sv * 16.0);

  // stretched high-frequency fields -> fine, parallel, filamentary strands
  float n0 = pgFbm2(vec2(vv * 58.0 + 2.4 * sin(uu * 3.4 - t * 0.55), uu * 2.5 - t * 0.46));
  float n1 = pgFbm2(vec2(vv * 128.0 + 2.1 * sin(uu * 4.7 - t * 0.6), uu * 2.9 - t * 0.52 + 3.7));
  float n2 = pgFbm2(vec2(vv * 270.0 - 4.0, uu * 4.5 - t * 0.80 + 2.0));
  float s0 = smoothstep(0.38, 0.66, n0 * 0.78 + n1 * 0.34);
  float s1 = smoothstep(0.42, 0.70, n1 * 0.76 + n2 * 0.36);
  float strands = s0 * 0.55 + s1 * s1 * 0.90;
  // clumps and disconnection knots — the flow tears and re-forms
  float knots = smoothstep(0.30, 0.62, pgFbm2(vec2(uu * 2.4 - t * 0.42, 11.7)));
  float breaks = 0.35 + 0.65 * smoothstep(0.20, 0.55, pgFbm2(vec2(uu * 4.6 - t * 0.62, 3.1)));
  float pulse = 0.68 + 0.32 * sin(uu * 8.2 - t * 2.3 + 1.3 * sin(uu * 2.7 + t * 0.3));

  float env = smoothstep(0.0, 0.045, u) * exp(-uu * 1.05) * (1.0 - smoothstep(0.62, 1.08, uu));
  float beam = exp(-(vv * vv) / (0.0035 + 0.010 * uu)) * exp(-uu * 2.2);

  float dens = prof * (0.035 + strands * 2.15 * knots * breaks * pulse) + spine * 0.55 + beam * 1.05;
  dens *= env;

  vec3 cDeep = vec3(0.09, 0.29, 1.0);
  vec3 cIn = vec3(0.46, 0.82, 1.0);
  vec3 c = mix(cDeep, cIn, saturate(0.28 + spine * 0.60 + strands * 0.50));
  c = mix(c, vec3(0.88, 0.97, 1.0), spine * spine * 0.62);
  return c * dens;
}

// ---------------------------------------------------------------- dust tail
vec3 pgDustTail(vec2 q, float t) {
  float r = length(q);
  if (r < 0.015) return vec3(0.0);
  float u = dot(q, PG_A);
  float v = dot(q, PG_P);
  float th = atan(v, u);
  float rr = r / 0.95;
  float thc = 0.34 + 1.28 * pow(saturate(rr), 0.92);
  float hw = 0.085 + 0.62 * pow(saturate(rr), 1.15);
  float dd = (th - thc) / hw;
  if (abs(dd) > 1.75) return vec3(0.0);

  float crossp = exp(-dd * dd * 1.85);
  crossp *= mix(1.30, 0.62, smoothstep(-0.25, 0.85, dd));
  float env = smoothstep(0.025, 0.10, r) * exp(-r * 1.30) * (1.0 - smoothstep(0.74, 1.06, r));

  // cloud billows and radial synchrone streaks
  float bn1 = pgFbm2(vec2(dd * 2.4 + 1.3, r * 3.6 - t * 0.20));
  float bn2 = pgFbm2(vec2(dd * 6.6 + bn1 * 1.5, r * 7.6 - t * 0.34 + 2.3));
  float cloud = smoothstep(0.22, 0.74, bn1 * 0.68 + bn2 * 0.42);
  float streak = smoothstep(0.36, 0.80, pgFbm2(vec2(dd * 15.0 + 2.0 * bn1, r * 2.1 - t * 0.16)));
  float grain = pow(vnoise2(vec2(dd * 120.0, r * 27.0 - t * 0.5)), 5.0) * 2.8;
  grain += pow(vnoise2(vec2(dd * 52.0 + 3.3, r * 19.0 + 5.0 - t * 0.3)), 6.0) * 3.2;

  float core = exp(-dd * dd * 6.5);
  float dens = crossp * env;
  float I = dens * (0.12 + 1.10 * cloud + 0.62 * streak * (0.4 + 0.6 * cloud)) * (0.55 + 0.45 * core);
  I += dens * grain * 0.85;
  I *= 1.15;

  vec3 gold = vec3(1.0, 0.82, 0.54);
  vec3 amber = vec3(0.94, 0.50, 0.20);
  vec3 em = mix(gold, amber, saturate(0.26 + 0.55 * dd + 0.42 * rr));
  vec3 c = em * I;
  c += vec3(1.0, 0.92, 0.76) * core * env * (0.28 + 0.42 * cloud) * 0.72;
  c += vec3(0.72, 0.30, 0.12) * smoothstep(0.5, 1.15, dd) * dens * 0.35;
  return c;
}

// ---------------------------------------------------------------- coma
vec3 pgComa(vec2 rel, float nucR, float comaR, float t) {
  float a = dot(rel, PG_A);
  float b = dot(rel, PG_P);
  float r = length(vec2(a * 0.82 - 0.02 * comaR, b));
  float rr = r / comaR;
  float inner = exp(-rr * rr * 7.5);
  float mid = 1.0 / (1.0 + rr * rr * 5.5);
  float halo = exp(-rr * 1.45);
  float ang = atan(b, a - 0.12 * comaR);
  float n1 = pgFbm2(vec2(ang * 4.0 + 2.0, rr * 3.4 - t * 0.50));
  float n2 = pgFbm2(vec2(ang * 9.5 - 1.0, rr * 7.2 - t * 0.82));
  float streak = smoothstep(0.30, 0.76, n1 * 0.72 + n2 * 0.36);
  streak *= smoothstep(0.22, 0.85, rr);
  vec3 cCool = vec3(0.24, 0.53, 1.0);
  vec3 cHot = vec3(0.74, 0.93, 1.0);
  vec3 c = mix(cCool, cHot, saturate(inner * 1.2 + 0.38 * streak));
  float inten = inner * 2.5 + mid * (0.30 + 0.62 * streak) + halo * 0.11 * (0.40 + 0.75 * streak);
  inten *= mix(0.28, 1.0, smoothstep(0.0, 0.16, rr));

  // warm sunward face (forward scattering in the dust coma)
  float front = saturate(dot(rel, PG_S) / (length(rel) + 1e-4));
  c = mix(c, vec3(1.0, 0.86, 0.64), front * 0.38 * (1.0 - 0.5 * inner));

  // parabolic bow shock on the sunward side
  vec2 bq = vec2(dot(rel, PG_S) + 0.85 * comaR, dot(rel, PG_P));
  float bowD = length(bq / vec2(comaR * 1.15, comaR * 1.55)) - 1.0;
  float bow = exp(-bowD * bowD * 55.0) * smoothstep(0.05, 0.5, dot(rel, PG_S) / (comaR + 1e-4));
  c += vec3(0.42, 0.72, 1.0) * bow * 0.35;
  return c * inten;
}

// ---------------------------------------------------------------- jets
float pgJet(vec2 rel, vec2 apex, vec2 dir, float len, float halfT, float seed, float t) {
  vec2 d = rel - apex;
  float al = dot(d, dir);
  if (al < 0.0) return 0.0;
  float ac = dot(d, vec2(-dir.y, dir.x));
  float ln = al / len;
  float wid = 0.030 * len + halfT * al;
  float body = exp(-(ac * ac) / (wid * wid));
  float fall = exp(-ln * 2.3) * smoothstep(0.0, 0.04, ln) * (1.0 - smoothstep(0.82, 1.30, ln));
  float ns = pgFbm2(vec2(ac / wid * 2.4 + seed * 7.0, ln * 5.2 - t * 0.85 + seed * 3.0));
  float ns2 = vnoise2(vec2(ac / wid * 5.6 - seed * 3.0, ln * 11.0 - t * 1.5));
  float fil = 0.20 + 1.35 * smoothstep(0.30, 0.72, ns * 0.74 + ns2 * 0.30);
  float spine = exp(-(ac * ac) / (wid * wid * 0.07));
  float tear = 0.55 + 0.45 * smoothstep(0.30, 0.70, vnoise2(vec2(ln * 4.2 - t * 0.7 + seed * 9.0, seed * 5.0)));
  return (body * fil * tear + spine * 0.48 * body) * fall;
}

// ---------------------------------------------------------------- nucleus
float pgNucSDF(vec3 p) {
  float d = (length(p / vec3(1.0, 0.80, 0.86)) - 1.0) * 0.80;
  d = pgSmin(d, (length((p - vec3(0.62, 0.20, 0.12)) / vec3(0.56, 0.50, 0.50)) - 1.0) * 0.50, 0.22);
  d = pgSmin(d, (length((p + vec3(0.58, 0.22, 0.16)) / vec3(0.50, 0.42, 0.52)) - 1.0) * 0.44, 0.20);
  d = pgSmin(d, (length((p - vec3(0.05, -0.62, -0.18)) / vec3(0.50, 0.40, 0.50)) - 1.0) * 0.42, 0.22);
  d = pgSmin(d, (length((p + vec3(0.08, 0.56, -0.45)) / vec3(0.40, 0.32, 0.40)) - 1.0) * 0.36, 0.18);
  return d;
}

vec3 pgNucNormal(vec3 p) {
  float e = 0.0045;
  vec2 k = vec2(1.0, -1.0);
  return normalize(k.xyy * pgNucSDF(p + k.xyy * e) + k.yyx * pgNucSDF(p + k.yyx * e)
                 + k.yxy * pgNucSDF(p + k.yxy * e) + k.xxx * pgNucSDF(p + k.xxx * e));
}

float pgTraceNucleus(vec3 ro, vec3 rd, out float tHit) {
  tHit = 0.0;
  float b = dot(ro, rd);
  float c = dot(ro, ro) - 1.80 * 1.80;
  float h = b * b - c;
  if (h < 0.0) return 0.0;
  h = sqrt(h);
  float t0 = max(-b - h, 0.0);
  float t1 = -b + h;
  int steps = 54;
  if (uQuality < 0.8) steps = 38;
  if (uQuality < 0.5) steps = 24;
  float tv = t0;
  for (int i = 0; i < 54; i++) {
    if (i >= steps) break;
    vec3 pp = ro + rd * tv;
    float d = pgNucSDF(pp);
    if (d < 0.0022) { tHit = tv; return 1.0; }
    tv += d * 0.80;
    if (tv > t1) break;
  }
  return 0.0;
}

vec3 pgNucShade(vec3 p, vec3 rd, float t) {
  vec3 n = pgNucNormal(p);
  vec3 v = -rd;
  vec3 L = normalize(vec3(0.52, 0.62, 0.58));

  float n1 = fbm3low(p * 2.25 + vec3(1.3, 2.1, 4.2));
  float n2 = fbm3low(p * 5.40 + vec3(5.1, 0.7, 2.3));
  float r1 = ridged3(p * 2.10 + vec3(8.0, 3.0, 1.0));
  float r2 = ridged3(p * 5.70 + vec3(2.2, 9.1, 4.4));
  float crack = smoothstep(0.70, 0.93, r1);
  float crackF = smoothstep(0.76, 0.97, r2);

  // bump the surface normal with a small-scale height field
  vec3 t1 = normalize(cross(n, vec3(0.11, 0.93, 0.35)));
  vec3 t2 = cross(n, t1);
  float h0 = fbm3low(p * 4.3 + 7.0) + 0.50 * ridged3(p * 7.9 + vec3(3.0, 1.0, 5.0));
  float h1 = fbm3low((p + t1 * 0.052) * 4.3 + 7.0) + 0.50 * ridged3((p + t1 * 0.052) * 7.9 + vec3(3.0, 1.0, 5.0));
  float h2 = fbm3low((p + t2 * 0.052) * 4.3 + 7.0) + 0.50 * ridged3((p + t2 * 0.052) * 7.9 + vec3(3.0, 1.0, 5.0));
  vec3 nb = normalize(n - 0.66 * ((h1 - h0) * t1 + (h2 - h0) * t2));
  float grit = 0.55 + 0.45 * ridged3(p * 9.3 + vec3(6.0, 1.0, 3.0));

  // albedo: charcoal carbon, rusty dust, dirty ice, bright frost veins
  vec3 alb = vec3(0.018, 0.016, 0.015);
  alb = mix(alb, vec3(0.070, 0.047, 0.030), smoothstep(0.30, 0.70, n1));
  alb = mix(alb, vec3(0.100, 0.130, 0.155), smoothstep(0.48, 0.80, n2) * 0.72);
  alb = mix(alb, vec3(0.34, 0.41, 0.47), saturate(crack * 0.55 + crackF * 0.20));
  alb *= 0.58 + 0.76 * smoothstep(0.15, 0.75, n1);
  alb *= 0.62 + 0.38 * smoothstep(0.24, 0.70, fbm3low(p * 3.3 + vec3(9.0, 2.0, 5.0)));

  float nl = dot(nb, L);
  float diff = max(nl, 0.0);
  float wrap = saturate((nl + 0.22) / 1.22);
  float cav = 0.55 + 0.45 * smoothstep(0.22, 0.70, n1);

  vec3 sunC = vec3(1.0, 0.86, 0.66);
  vec3 col = alb * sunC * (pow(diff, 0.90) * 2.7 + wrap * 0.06) * cav * grit;
  col += alb * vec3(1.0, 0.58, 0.30) * pow(saturate(1.0 - diff * 1.25), 3.0) * 0.28;  // warm limb scatter
  col += alb * vec3(0.11, 0.16, 0.27) * (0.55 + 0.45 * nb.y) * 0.26;                   // cold space fill

  vec3 H = normalize(L + v);
  float nh = max(dot(nb, H), 0.0);
  float spec = pow(nh, 46.0) * 2.0 + pow(nh, 11.0) * 0.16;
  col += vec3(1.0, 0.93, 0.80) * spec * smoothstep(0.25, 0.65, n2) * (0.35 + 0.65 * crackF);

  float fres = pow(1.0 - saturate(dot(nb, v)), 3.0);
  col += vec3(0.52, 0.76, 1.0) * fres * (0.20 + 0.42 * saturate(nl + 0.35)) * 0.70;

  // volatile gas leaking from fissures — cyan, slowly breathing
  float flick = 0.62 + 0.38 * sin(p.x * 10.0 + t * 2.0 + 1.3 * sin(p.y * 6.0 - t * 0.8)) * sin(p.z * 8.0 - t * 1.3);
  float leak = crack * (0.30 + 0.70 * smoothstep(0.22, 0.68, n1));
  col += vec3(0.30, 0.72, 1.0) * leak * (0.20 + 0.52 * flick) * 1.05;
  col += vec3(0.62, 0.90, 1.0) * crackF * 0.24 * (0.4 + 0.6 * flick);

  return max(col, vec3(0.0));
}

// ---------------------------------------------------------------- foreground (tail lookback)
vec3 pgForeground(vec2 p, vec2 NC, float s, float t) {
  float lb = smoothstep(0.74, 0.96, s);
  if (lb < 0.002) return vec3(0.0);
  vec3 col = vec3(0.0);

  // giant slow golden dust sheets sliding across the lower frame
  vec2 q = p * vec2(1.7, 2.2);
  q += vec2(0.10, 0.07) * t;
  float w1 = pgFbm2(q + vec2(1.1, 3.7));
  float w2 = pgFbm2(q * 2.2 - vec2(2.3, 1.1) + w1 * 1.8);
  float sheet = smoothstep(0.30, 0.80, w1 * 0.65 + w2 * 0.48);
  float lower = smoothstep(0.15, -0.40, p.y + 0.20 * p.x);
  float dustI = sheet * (0.25 + 0.75 * lower);
  col += vec3(1.0, 0.80, 0.52) * dustI * (0.30 + 0.55 * w2) * 0.85;
  col += vec3(0.86, 0.42, 0.18) * smoothstep(0.5, 1.0, w2) * dustI * 0.50;

  // bright dust grains streaking past the lens
  vec2 gq = p * vec2(5.5, 7.5) + vec2(0.35, -0.22) * t;
  vec2 gi = floor(gq);
  vec2 gf = fract(gq) - 0.5;
  float gh = hash21(gi + 9.1);
  if (gh > 0.74) {
    vec2 goff = (vec2(hash21(gi + 2.3), hash21(gi + 6.1)) - 0.5) * 0.46;
    float gd = length(gf - goff);
    float gsz = mix(0.035, 0.085, hash21(gi + 4.7));
    float mote = exp(-gd * gd / (gsz * gsz));
    mote *= 0.5 + 0.5 * smoothstep(0.5, 0.9, gh);
    mote *= smoothstep(0.5, 0.36, max(abs(gf.x), abs(gf.y)));
    col += mix(vec3(1.0, 0.88, 0.68), vec3(1.0, 0.70, 0.42), hash21(gi + 8.8)) * mote * 1.25;
  }
  vec2 gq2 = p * vec2(11.0, 14.5) - vec2(0.20, 0.12) * t;
  vec2 gi2 = floor(gq2);
  vec2 gf2 = fract(gq2) - 0.5;
  float gh2 = hash21(gi2 + 19.1);
  if (gh2 > 0.80) {
    vec2 goff2 = (vec2(hash21(gi2 + 2.3), hash21(gi2 + 6.1)) - 0.5) * 0.44;
    float gd2 = length(gf2 - goff2);
    float gsz2 = mix(0.025, 0.070, hash21(gi2 + 4.7));
    float mote2 = exp(-gd2 * gd2 / (gsz2 * gsz2)) * smoothstep(0.5, 0.36, max(abs(gf2.x), abs(gf2.y)));
    col += mix(vec3(1.0, 0.90, 0.74), vec3(0.70, 0.88, 1.0), hash21(gi2 + 8.8)) * mote2 * 0.9;
  }

  // wavy blue ion ribbons rushing past
  vec2 rq = p - NC;
  vec2 iq = vec2(dot(rq, PG_A), dot(rq, PG_P));
  float rb1 = iq.y - 0.16 - 0.10 * sin(iq.x * 3.0 - t * 0.7) - 0.04 * sin(iq.x * 7.5 + t * 1.1);
  float rb2 = iq.y + 0.30 - 0.12 * sin(iq.x * 2.4 + 1.3 + t * 0.55) - 0.03 * sin(iq.x * 8.0 - t * 1.4);
  float rn = 0.45 + 0.55 * smoothstep(0.3, 0.75, pgFbm2(vec2(iq.x * 2.2 - t * 0.5, iq.y * 8.0)));
  float rbx = rb1 / 0.026; float rby = rb2 / 0.035;
  float ribbon = (exp(-rbx * rbx) + 0.65 * exp(-rby * rby)) * rn;
  ribbon *= smoothstep(-0.8, -0.2, iq.x) * (1.0 - smoothstep(0.5, 1.2, iq.x));
  col += vec3(0.34, 0.66, 1.0) * ribbon * 1.05;
  float rbz = rb1 / 0.008;
  col += vec3(0.82, 0.94, 1.0) * exp(-rbz * rbz) * rn * 0.8;
  return col * lb;
}

// ---------------------------------------------------------------- main
void main() {
  vec2 suv = gl_FragCoord.xy / uResolution.xy;
  float asp = uAspect;
  float port = 1.0 - smoothstep(0.70, 0.98, asp);
  float t = uTime * mix(0.42, 1.0, uMotion);
  float s = clamp(uStory, 0.0, 1.0);

  vec2 tgt = mix(vec2(0.600, 0.520), vec2(0.500, 0.560), port);
  vec2 p = (suv - tgt) * vec2(asp, 1.0);
  p *= mix(1.0, 0.82, port);
  vec2 mo = uMouse * vec2(0.020, 0.014) * mix(1.0, 0.45, port);

  float sIn = smoothstep(0.12, 0.56, s);
  float sOut = smoothstep(0.72, 0.95, s);
  float sNuc = smoothstep(0.38, 0.56, s) * (1.0 - smoothstep(0.74, 0.90, s));

  // nucleus screen size
  float nucR = 0.021 + 0.058 * smoothstep(0.10, 0.37, s);
  nucR = mix(nucR, 0.275, smoothstep(0.37, 0.56, s));
  nucR = mix(nucR, 0.062, sOut);

  vec2 NC = vec2(0.0);
  NC += vec2(0.040, 0.030) * smoothstep(0.42, 0.60, s) * (1.0 - smoothstep(0.72, 0.86, s));
  NC += vec2(0.150, 0.105) * sOut;
  NC += mo * 0.35;

  float leftDark = mix(0.20, 1.0, smoothstep(0.02, 0.47, suv.x));
  leftDark = mix(leftDark, 1.0, port);
  float compT = mix(0.07, 1.0, smoothstep(0.15, 0.46, suv.x));
  compT = mix(compT, 1.0, port);
  float compN = mix(0.18, 1.0, smoothstep(0.08, 0.37, suv.x));
  compN = mix(compN, 1.0, port);

  // ------------------------------------------------ deep field
  vec2 bp = p * mix(1.0, 0.62, smoothstep(0.10, 0.60, s));
  bp += vec2(0.16, 0.07) * sIn;
  bp -= mo * 0.55;
  vec3 rd = normalize(vec3(bp * 0.86, -1.0));
  vec3 col = vec3(0.0);
  col += pgDeepField(rd) * leftDark * mix(1.05, 0.72, sNuc);
  col += (starfield(rd) * vec3(0.86, 0.92, 1.0) * 0.72 + pgFineStars(rd) * 1.2) * leftDark;

  // ------------------------------------------------ sun
  float sunDist = mix(0.55, 0.92, smoothstep(0.26, 0.56, s));
  sunDist = mix(sunDist, 0.66, sOut);
  vec2 SUN = NC - PG_A * sunDist + mo * 0.7;
  col += pgSun(p, SUN, t) * mix(0.9, 1.0, leftDark);

  // ------------------------------------------------ tails (wide + push + tail lookback)
  float tz = 1.0 + 0.85 * smoothstep(0.16, 0.40, s);
  tz = mix(tz, 3.6, smoothstep(0.38, 0.56, s));
  tz = mix(tz, 1.62, sOut);
  vec2 q = (p - NC) / tz;
  float tailW = (1.0 - 0.82 * sNuc) * mix(1.0, 1.25, sOut);
  col += (pgIonTail(q, t) * 1.05 + pgDustTail(q, t) * 1.0) * tailW * compT;

  // ------------------------------------------------ coma
  float comaR = 0.088 + 0.032 * smoothstep(0.10, 0.34, s);
  comaR = mix(comaR, 0.34, smoothstep(0.37, 0.56, s));
  comaR = mix(comaR, 0.16, sOut);
  vec2 rel = p - NC;
  vec3 coma = pgComa(rel, nucR, comaR, t);
  col += coma * compN * mix(0.92, 0.62, sNuc);

  // ------------------------------------------------ nucleus (raymarched)
  float orbit = smoothstep(0.34, 0.68, s);
  float cy = 0.32 - 1.05 * orbit + 0.05 * sin(t * 0.09);
  float cp = 0.20 - 0.10 * orbit;
  cy = mix(cy, 0.32, sOut);
  cp = mix(cp, 0.20, sOut);
  vec3 cdB = normalize(vec3(sin(cy) * cos(cp), sin(cp), cos(cy) * cos(cp)));
  float D = mix(5.6, 2.35, smoothstep(0.37, 0.58, s));
  D = mix(D, 5.6, sOut);
  vec3 fwdB = -cdB;
  vec3 rightB = normalize(cross(fwdB, vec3(0.0, 1.0, 0.0)));
  vec3 upB = cross(rightB, fwdB);
  float K = 1.0 / (D * 0.92);
  vec2 sp = (p - NC) / max(nucR, 1e-4);
  vec3 rdB = normalize(fwdB + rightB * sp.x * K + upB * sp.y * K);
  vec3 roB = cdB * D;

  float tHit = 0.0;
  float hit = 0.0;
  if (dot(sp, sp) < 2.3) {
    hit = pgTraceNucleus(roB, rdB, tHit);
  }
  if (hit > 0.5) {
    vec3 hitP = roB + rdB * tHit;
    vec3 ncol = pgNucShade(hitP, rdB, t);
    col = mix(col, ncol, hit);
  }

  // ------------------------------------------------ jets (in front of the limb)
  float jetScale = mix(0.42, 1.0, smoothstep(0.14, 0.44, s));
  vec2 relJ = rel;
  float nR = max(nucR, 0.012);
  vec2 S = PG_S;
  vec2 a1 = normalize(rot2(0.04) * S);
  vec2 a2 = normalize(rot2(-0.64) * S);
  vec2 a3 = normalize(rot2(0.50) * S);
  float j1 = pgJet(relJ, NC + a1 * nR * 0.90, a1, nR * 6.4, 0.100, 0.13, t);
  float j2 = pgJet(relJ, NC + a2 * nR * 0.96, a2, nR * 5.0, 0.078, 0.57, t);
  float j3 = pgJet(relJ, NC + a3 * nR * 0.90, a3, nR * 3.6, 0.115, 0.31, t);
  vec3 jetCol = vec3(0.62, 0.88, 1.0) * (j1 * 1.02 + j2 * 0.82)
              + vec3(1.0, 0.84, 0.58) * j3 * 1.05;
  col += jetCol * compN * jetScale * mix(0.75, 0.9, sNuc);

  // golden dust fountain thrown off the sunlit limb
  vec2 rq = rel / max(nucR, 0.012);
  float fr = length(rq);
  float fa = atan(rq.y, rq.x);
  float sunSide = smoothstep(0.05, 0.65, dot(rq / (fr + 1e-4), S));
  float fanMask = smoothstep(0.75, 1.35, fr) * (1.0 - smoothstep(2.2, 5.8, fr)) * sunSide;
  float specks = 0.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 sg = vec2(fa * (15.0 + fi * 10.0) + fi * 3.1, fr * (4.5 + fi * 2.6) - t * (1.5 + fi * 0.8));
    vec2 sid = floor(sg);
    vec2 sf = fract(sg) - 0.5;
    float sh = hash21(sid + 7.3 + fi * 11.0);
    if (sh > 0.60) {
      vec2 soff = (vec2(hash21(sid + 1.7), hash21(sid + 4.2)) - 0.5) * 0.5;
      float sd = length(sf - soff);
      specks += exp(-sd * sd / (0.0025 + 0.004 * sh)) * (0.35 + 0.65 * hash21(sid + 9.9));
    }
  }
  col += vec3(1.0, 0.86, 0.62) * specks * fanMask * compN * (0.55 + 0.55 * sNuc) * 1.25;

  // a little coma haze in front of the body
  col += coma * compN * 0.07;

  // ------------------------------------------------ foreground: inside the tails
  col += pgForeground(p, NC, s, t) * mix(0.25, 1.0, smoothstep(0.20, 0.45, suv.x));

  // text column protection + gentle bottom falloff
  col *= mix(1.0, 0.92, smoothstep(0.56, 0.98, suv.y));
  col *= mix(mix(0.42, 1.0, smoothstep(0.04, 0.44, suv.x)), 1.0, port);

  col = max(col, vec3(0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;