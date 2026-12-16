import { COMMON_HEADER } from './common.glsl.ts';

// ============================================================================
//  VESPER · 织环 — a ringed gas giant at the edge of evening
//  Analytic ray–sphere / ray–plane intersections. Everything procedural.
//   · zonal storm bands, domain-warped turbulence, giant oval vortex
//   · multi-zone icy ring: density waves, gaps, grain, azimuth arcs
//   · ring shadow on cloud tops, planet shadow on the ring plane
//   · forward scattering, eclipse star at the limb, haze + halo
//   Written for GLSL ES 1.00 (WebGL2 Three ShaderMaterial). Linear HDR out.
// ============================================================================
export const vesperFragment = /* glsl */ `${COMMON_HEADER}

#define VE_FOCAL 1.10
#define VE_MOON_R 0.068

// ---------------------------------------------------------------- utilities
vec3 veRotY(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

float veFbm(vec3 p, int oct) {
  float a = 0.5, sum = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    sum += a * vnoise3(p);
    p = p * 2.03 + vec3(5.7, 3.1, 7.9);
    a *= 0.52;
  }
  return sum;
}

float veWin(float x, float a, float b, float w) {
  return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x));
}

// ------------------------------------------------------------------- camera
void veCam(float s, out vec3 ro, out vec3 fw, out vec3 rt, out vec3 up) {
  float e1 = smoothstep(0.00, 0.30, s);
  float e2 = smoothstep(0.30, 0.56, s);
  float e3 = smoothstep(0.56, 0.82, s);
  float e4 = smoothstep(0.82, 1.00, s);

  float az = mix(-0.12, 0.00, e1);
  az = mix(az, 0.10, e2);
  az = mix(az, 0.18, e3);
  az = mix(az, 0.22, e4);

  float el = mix(0.355, 0.315, e1);
  el = mix(el, 0.245, e2);
  el = mix(el, 0.205, e3);
  el = mix(el, 0.190, e4);

  float dist = mix(6.30, 5.65, e1);
  dist = mix(dist, 5.15, e2);
  dist = mix(dist, 4.72, e3);
  dist = mix(dist, 4.72, e4);

  vec3 D = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
  ro = D * dist;
  fw = -D;
  rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  up = cross(rt, fw);
}

float vePhi(float s) {
  float p = mix(-2.30, -1.58, smoothstep(0.0, 0.30, s));
  p = mix(p, -1.18, smoothstep(0.30, 0.56, s));
  p = mix(p, -0.20, smoothstep(0.56, 0.82, s));
  p = mix(p, 0.208, smoothstep(0.82, 1.0, s));
  return p;
}

// sun direction: phase sweeps front-left → side → directly behind the limb
vec3 veSun(float s, vec3 fw) {
  vec3 hF = normalize(vec3(fw.x, 0.0, fw.z));
  vec3 hR = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  float phi = vePhi(s);
  float se = mix(-0.190, -0.127, smoothstep(0.25, 1.0, s));
  return normalize((cos(phi) * hF + sin(phi) * hR) * cos(se) + vec3(0.0, 1.0, 0.0) * sin(se));
}

// -------------------------------------------------------------- ring density
// Planet radius = 1.  C 1.345–1.555 · B 1.59–2.06 · Cassini 2.06–2.165 ·
// A 2.165–2.325 · F 2.375–2.398 · dust to 2.52 · faint orbit thread at 3.03.
float veRingTau(float r, float phi, float foot) {
  float f1 = 1.0 - smoothstep(0.30, 0.95, foot * 105.0);
  float f2 = 1.0 - smoothstep(0.30, 0.95, foot * 240.0);
  float f3 = 1.0 - smoothstep(0.30, 0.95, foot * 520.0);
  float ca = cos(phi), sa = sin(phi);
  float cl = vnoise2(vec2(ca * 2.1 + r * 3.7, sa * 2.1 - r * 2.9));
  float cl2 = vnoise2(vec2(ca * 5.5 + r * 8.0, sa * 5.5 + r * 3.0));
  float cl3 = vnoise2(vec2(ca * 1.2 - r * 5.0, sa * 1.2 + r * 7.0));

  float tau = 0.0;

  // C ring — dusty, faint, finely ringleted
  float cRing = veWin(r, 1.345, 1.555, 0.014);
  float cw = 0.5 + 0.5 * sin(r * 108.0 + 4.0 * sin(r * 27.0 + 1.2));
  float cw2 = 0.5 + 0.5 * sin(r * 247.0 + 2.0 * sin(r * 57.0));
  tau += cRing * (0.040 + 0.075 * cw + 0.055 * cw2 * f1) * (0.70 + 0.60 * cl);

  // B ring — dense, bright; ringlet noise + density waves + narrow gaps
  float bRing = veWin(r, 1.590, 2.060, 0.010);
  float rn = vnoise2(vec2(r * 44.0 + 2.0, 1.7));
  float w1 = 0.5 + 0.5 * sin(r * 112.0 + 5.5 * sin(r * 18.0 + 0.8) + 1.6 * sin(phi * 2.0 + r * 29.0));
  float w2 = 0.5 + 0.5 * sin(r * 258.0 + 4.5 * sin(r * 43.0 + 2.0));
  float w0 = 0.5 + 0.5 * sin(r * 44.0 + 1.3);
  float bTau = 0.86 + 0.30 * w0 + 0.30 * (rn - 0.5) + 0.36 * (w1 - 0.5) * f1 + 0.18 * (w2 - 0.5) * f2;
  bTau *= 1.0 - 0.90 * veWin(r, 1.800, 1.816, 0.004);
  bTau *= 1.0 - 0.68 * veWin(r, 1.930, 1.947, 0.004);
  bTau *= 1.0 - 0.50 * veWin(r, 2.000, 2.013, 0.004);
  tau += bRing * bTau * (0.74 + 0.50 * cl) * (0.88 + 0.24 * cl3);

  // Cassini division — a void with two thread-like ringlets
  float cas = veWin(r, 2.060, 2.165, 0.010);
  float casTau = 0.014 + 0.18 * veWin(r, 2.098, 2.118, 0.005) + 0.10 * veWin(r, 2.138, 2.150, 0.004);
  tau += cas * casTau * (0.65 + 0.70 * cl2);

  // A ring — moderate; Encke + Keeler gaps carved out
  float aRing = veWin(r, 2.165, 2.325, 0.008);
  float aw = 0.5 + 0.5 * sin(r * 86.0 + 4.0 * sin(r * 21.0 + 3.0) + 1.3 * sin(phi * 3.0 + r * 24.0));
  float aTau = 0.36 + 0.22 * aw + 0.10 * f2 * (0.5 + 0.5 * sin(r * 235.0));
  aTau *= 1.0 - 0.94 * veWin(r, 2.262, 2.280, 0.0035);
  aTau *= 1.0 - 0.55 * veWin(r, 2.303, 2.312, 0.0025);
  tau += aRing * aTau * (0.78 + 0.40 * cl);

  // F ring — a fine, clumped strand beyond the A ring
  float fRing = veWin(r, 2.375, 2.398, 0.004);
  float fcl = 0.35 + 0.65 * vnoise2(vec2(phi * 1.8 + 0.6, r * 30.0));
  tau += fRing * (0.16 + 0.34 * fcl);

  // outer dust + fine grain (fades as the footprint grows)
  tau += veWin(r, 2.41, 2.52, 0.03) * 0.020;
  float g = vnoise2(vec2(r * 230.0, phi * 9.0));
  tau *= 1.0 + 0.20 * (g - 0.5) * f3;

  // a faint orbital thread, breathing with azimuth
  float orbit = veWin(r, 3.020, 3.045, 0.010);
  float ofade = (1.0 - smoothstep(0.30, 0.72, uStory)) * smoothstep(0.75, 1.05, uAspect);
  tau += orbit * 0.095 * ofade * (0.30 + 0.70 * vnoise2(vec2(phi * 2.0 + 0.3, 4.0)));

  return max(tau, 0.0);
}

vec3 veRingAlbedo(float r, float phi, float foot) {
  vec3 rockC = vec3(0.30, 0.225, 0.165);
  vec3 rockB = vec3(0.58, 0.46, 0.33);
  vec3 iceB  = vec3(0.81, 0.79, 0.73);
  vec3 coolA = vec3(0.65, 0.71, 0.78);
  vec3 c = mix(rockC, rockB, smoothstep(1.34, 1.56, r));
  c = mix(c, iceB, smoothstep(1.60, 1.70, r));
  c = mix(c, vec3(0.40, 0.40, 0.42), veWin(r, 2.05, 2.18, 0.03));
  c = mix(c, coolA, smoothstep(2.165, 2.23, r));
  c = mix(c, vec3(0.84, 0.88, 0.94), smoothstep(2.35, 2.39, r));
  float v = vnoise2(vec2(cos(phi) * 2.0 + r * 12.0, sin(phi) * 2.0 + r * 5.0));
  c *= 0.84 + 0.32 * v;
  float bt = vnoise2(vec2(r * 13.0 + 0.5, 0.5));
  c *= 0.80 + 0.36 * bt;
  float ag = vnoise2(vec2(r * 185.0, phi * 7.0));
  float af = 1.0 - smoothstep(0.30, 0.95, foot * 420.0);
  c *= 1.0 + 0.26 * (ag - 0.5) * af;
  c *= mix(vec3(1.05, 0.99, 0.90), vec3(0.94, 1.00, 1.07), smoothstep(1.6, 2.4, r));
  return c;
}

// planet shadow cast onto the ring plane
float veShadowOnRing(vec3 Q, vec3 L) {
  float bq = dot(Q, L);
  if (bq >= 0.0) return 1.0;
  float d = sqrt(max(dot(Q, Q) - bq * bq, 0.0));
  return smoothstep(0.972, 1.03, d);
}

// ring shadow cast onto the cloud tops; a few radial taps soften the penumbra
float veShadowOnPlanet(vec3 P, vec3 L) {
  float ly = L.y;
  if (abs(ly) < 0.02) return 1.0;
  float t = -P.y / ly;
  if (t <= 0.0) return 1.0;
  vec3 Q = P + L * t;
  float r = length(Q.xz);
  if (r < 1.31 || r > 2.54) return 1.0;
  float phi = atan(Q.z, Q.x);
  float tau = 0.50 * veRingTau(r, phi, 0.012)
            + 0.25 * veRingTau(r - 0.014, phi, 0.012)
            + 0.25 * veRingTau(r + 0.014, phi, 0.012);
  float a = 1.0 - exp(-tau * 1.25);
  return 1.0 - 0.92 * a;
}

// ------------------------------------------------------------- cloud palette
vec3 vePalette(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = mix(vec3(0.035, 0.017, 0.010), vec3(0.125, 0.058, 0.026), smoothstep(0.00, 0.24, t));
  c = mix(c, vec3(0.310, 0.145, 0.052), smoothstep(0.24, 0.46, t));
  c = mix(c, vec3(0.580, 0.300, 0.105), smoothstep(0.46, 0.64, t));
  c = mix(c, vec3(0.800, 0.570, 0.310), smoothstep(0.64, 0.80, t));
  c = mix(c, vec3(0.900, 0.795, 0.625), smoothstep(0.80, 0.92, t));
  c = mix(c, vec3(0.955, 0.920, 0.835), smoothstep(0.92, 1.00, t));
  return c;
}

float veBandProf(float y) {
  float t = 0.0;
  t += 0.42 * vnoise2(vec2(y * 2.55 + 0.55, 1.3));
  t += 0.27 * vnoise2(vec2(y * 5.35 + 4.2, 7.1));
  t += 0.18 * vnoise2(vec2(y * 10.6 + 1.6, 3.7));
  t += 0.09 * vnoise2(vec2(y * 20.5 + 2.2, 9.4));
  t += 0.04 * sin(y * 26.0 + 0.8);
  t = saturate(t * 1.46 - 0.22);
  t = mix(t, t * t * (3.0 - 2.0 * t), 0.55);
  return t;
}

// ---------------------------------------------------------- planet surface
vec3 vePlanetColor(vec3 n, vec3 rd, vec3 sunDir, vec3 stormDir, float spin,
                   float s, int octW, int octD) {
  vec3 p = veRotY(n, spin);
  vec3 sc = veRotY(stormDir, spin);
  float lat = asin(clamp(p.y, -1.0, 1.0));

  // ---- storm local frame ----
  vec3 te = normalize(cross(vec3(0.0, 1.0, 0.0), sc));
  vec3 tn = cross(sc, te);
  vec2 sq = vec2(dot(p, te) / 0.335, dot(p, tn) / 0.175);
  sq = rot2(0.22) * sq;
  float sd = length(sq);
  float sAng = atan(sq.y, sq.x);
  float swirl = 2.1 * exp(-sd * sd * 0.62);
  vec2 sw = rot2(swirl) * sq;

  // ---- large-scale domain warp ----
  vec3 wp = vec3(p.x, p.y * 2.15, p.z) * 3.2;
  wp += vec3(0.025, 0.012, 0.030) * (uTime * uMotion);
  float wA = veFbm(wp + vec3(1.7, 4.1, 2.3), octW);
  float wB = veFbm(wp * 2.3 + vec3(7.3, 1.9, 5.1), octW);
  float latW = lat + (wA - 0.5) * 0.27 + (wB - 0.5) * 0.11;
  latW += (sw.y - sq.y) * 0.175 * exp(-sd * sd * 0.9);

  float tone = veBandProf(latW);

  // ---- streaky turbulence along the jets ----
  vec3 dp = vec3(p.x, p.y * 3.8, p.z) * 7.4 + vec3(wA - 0.5) * 1.7;
  float d1 = veFbm(dp, octD);
  float d2 = veFbm(dp * 2.5 + vec3(5.0, 1.0, 3.0), octD > 1 ? octD - 1 : 1);
  tone += (d1 - 0.5) * 0.32 + (d2 - 0.5) * 0.16;

  // thin bright filaments pulled out by shear
  float fn = 1.0 - abs(vnoise3(vec3(p.x, p.y * 3.4, p.z) * 14.0 + vec3(2.0, 0.0, 9.0)) * 2.0 - 1.0);
  tone += 0.060 * fn * fn;

  // ---- giant oval storm ----
  float inside = smoothstep(1.05, 0.68, sd);
  float collar = smoothstep(1.28, 0.98, sd) * smoothstep(0.68, 0.98, sd);
  float eye = smoothstep(0.42, 0.10, sd);
  float sp = sAng * 1.15 + 2.8 * log(sd + 0.22);
  float sN = vnoise2(vec2(sp * 2.1, sd * 5.6));
  float sN2 = vnoise2(vec2(sp * 4.9 + 3.0, sd * 10.5));
  float stormTone = 0.55 + 0.26 * (sN - 0.5) + 0.14 * (sN2 - 0.5) + 0.08 * (1.0 - eye);
  tone = mix(tone, stormTone, inside * 0.88);
  tone -= collar * 0.16;
  tone = mix(tone, tone * 0.64, eye * 0.45);

  vec3 alb = vePalette(tone);

  // polar hood
  float polar = smoothstep(0.82, 1.32, abs(lat));
  alb = mix(alb, vec3(0.105, 0.120, 0.150) * (0.45 + 0.80 * tone), polar * 0.60);

  // gentle hue drift along latitude
  alb *= mix(vec3(1.05, 1.00, 0.93), vec3(0.95, 0.985, 1.04), vnoise2(vec2(lat * 4.3 + 0.4, 3.1)));

  // ---- lighting ----
  float ndl = dot(n, sunDir);
  float ndv = clamp(dot(n, -rd), 0.0, 1.0);
  float day = smoothstep(-0.10, 0.30, ndl);
  float shade = day * (0.20 + 0.80 * pow(clamp(ndl, 0.0, 1.0), 0.70));
  float sh = veShadowOnPlanet(n, sunDir);

  vec3 sunCol = vec3(1.0, 0.86, 0.69) * 1.38;
  vec3 col = alb * sunCol * shade * sh;

  // cold sky fill / ring-shine on the night side
  col += alb * vec3(0.038, 0.056, 0.090) * (0.55 + 0.45 * tone);
  col += alb * vec3(0.30, 0.19, 0.10) * 0.09 * smoothstep(0.55, 0.0, abs(n.y)) * (0.4 + 0.6 * sh) * (0.6 + 0.4 * day);

  // limb haze: cool thin scattering; concentrates and warms on the sunward limb
  float rim = pow(1.0 - ndv, 4.2);
  float fwd = saturate(dot(rd, sunDir));
  float sunLimb = smoothstep(-0.10, 0.70, ndl);
  float backGlow = pow(fwd, 8.0);
  float hazeAmt = rim * (0.055
                    + 0.42 * sunLimb * (0.25 + 0.75 * day)
                    + 1.90 * backGlow * (0.18 + 0.82 * smoothstep(0.0, 0.80, ndl + 0.12)));
  vec3 hazeCol = mix(vec3(0.20, 0.44, 0.92), vec3(1.0, 0.84, 0.64),
                     saturate(0.10 + 0.85 * backGlow * smoothstep(0.0, 0.70, ndl + 0.15)));
  col += hazeCol * hazeAmt;

  return col;
}

// ==================================================================== main
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float s = clamp(uStory, 0.0, 1.0);
  float Q = clamp(uQuality, 0.0, 1.0);
  float tsec = uTime * uMotion;

  float port = 1.0 - smoothstep(0.72, 1.18, uAspect);
  vec2 center = mix(vec2(0.60, 0.52), vec2(0.50, 0.58), port);
  float zoom = mix(1.0, 2.30, port);

  vec3 ro, F, R, U;
  veCam(s, ro, F, R, U);
  ro *= 1.0 + port * 0.30 * smoothstep(0.12, 0.55, s);

  // pointer parallax: a tiny orbit with the same lens
  ro = veRotY(ro, uMouse.x * 0.020);
  ro.y += uMouse.y * 0.13;
  F = -normalize(ro);
  R = normalize(cross(F, vec3(0.0, 1.0, 0.0)));
  U = cross(R, F);

  float roll = mix(-0.075, -0.115, smoothstep(0.0, 0.75, s));
  vec2 q = (uv - center) * vec2(uAspect, 1.0) * zoom;
  q = rot2(roll) * q;
  float focal = VE_FOCAL;
  vec3 rd = normalize(R * q.x + U * q.y + F * focal);

  vec3 sunDir = veSun(s, F);

  // storm anchor: faces the lens around the 'storm' beat
  vec3 ro3, F3, R3, U3;
  veCam(0.30, ro3, F3, R3, U3);
  vec3 D3 = normalize(ro3);
  vec3 stormDir = normalize(D3 - 0.17 * R3 - 0.09 * U3);

  float spin = 0.30 + 0.012 * tsec;
  int octW = Q > 0.80 ? 3 : (Q > 0.45 ? 2 : 1);
  int octD = Q > 0.80 ? 4 : (Q > 0.45 ? 3 : 2);

  // ------------------------------------------------------------- deep sky
  vec3 sky = vec3(0.0);
  if (Q > 0.5) {
    sky += spaceBackdrop(rd) * 0.82;
  } else {
    sky += vec3(0.010, 0.015, 0.026) * (0.65 + 0.35 * vnoise2(rd.xy * 3.0));
  }
  sky += starfield(rd) * 0.58;
  sky += starLayer(rd, 72.0, 0.11, 0.050) * 0.55;
  sky += starLayer(rd, 330.0, 0.10, 0.020) * 0.26;

  // ------------------------------------------------------------- eclipse star
  float ang = acos(clamp(dot(rd, sunDir), -1.0, 1.0));
  float sdisc = smoothstep(0.0115, 0.0065, ang);
  float sg1 = exp(-ang * ang * 820.0);
  float sg2 = exp(-ang * ang * 85.0);
  float sg3 = exp(-ang * ang * 15.0);
  vec3 starCol = vec3(1.0, 0.88, 0.72);
  vec3 star = starCol * (sdisc * 34.0 + sg1 * 1.9 + sg2 * 0.42 + sg3 * 0.075);

  float cutF = dot(sunDir, F);
  if (cutF > 0.08) {
    vec2 qstar = focal * vec2(dot(sunDir, R), dot(sunDir, U)) / cutF;
    vec2 dq = rot2(-roll) * q - qstar;
    float st = exp(-abs(dq.y) * 300.0) * exp(-abs(dq.x) * 7.5);
    st += exp(-abs(dq.y) * 95.0) * exp(-abs(dq.x) * 12.0) * 0.30;
    star += starCol * st * 0.90;
  }
  sky += star;

  // ------------------------------------------------------------- geometry
  float b = dot(ro, rd);
  float c2 = dot(ro, ro) - 1.0;
  float h = b * b - c2;
  float impact = sqrt(max(1.0 - h, 0.0));

  // atmosphere halo for rays that skim or miss the planet
  if (h <= 0.0) {
    float hgt = max(impact - 1.0, 0.0);
    float halo = exp(-hgt / 0.007) * 0.85 + exp(-hgt / 0.028) * 0.12 + exp(-hgt / 0.090) * 0.020;
    vec3 pc = ro + rd * (-b);
    vec3 nc = pc / max(impact, 0.001);
    float sdot = dot(nc, sunDir);
    float litLimb = smoothstep(0.0, 0.80, sdot);
    float fwdH = pow(saturate(dot(rd, sunDir)), 8.0);
    float amt = 0.10 + 0.50 * litLimb * litLimb + 1.35 * fwdH * (0.25 + 0.75 * litLimb);
    vec3 hc = mix(vec3(0.16, 0.38, 0.88), vec3(1.0, 0.86, 0.68), 0.10 + 0.85 * litLimb * litLimb);
    sky += hc * halo * amt;
  }

  vec3 scene = sky;
  float tOcc = 1e9;
  vec3 sunCol = vec3(1.0, 0.86, 0.69) * 1.38;

  if (h > 0.0) {
    float tP = -b - sqrt(h);
    vec3 n = ro + rd * tP;
    scene = vePlanetColor(n, rd, sunDir, stormDir, spin, s, octW, octD);
    tOcc = tP;
  }

  // ------------------------------------------------------------- small moon
  vec3 ro0m, F0m, R0m, U0m;
  veCam(0.0, ro0m, F0m, R0m, U0m);
  vec3 D0m = normalize(ro0m);
  vec3 moonPos = normalize(D0m + 0.74 * R0m + 0.40 * U0m) * 3.15;
  vec3 moc = ro - moonPos;
  float mb = dot(moc, rd);
  float mc = dot(moc, moc) - VE_MOON_R * VE_MOON_R;
  float mh = mb * mb - mc;
  if (mh > 0.0) {
    float tM = -mb - sqrt(mh);
    if (tM > 0.0 && tM < tOcc) {
      vec3 mn = normalize(ro + rd * tM - moonPos);
      float ml = dot(mn, sunDir);
      float mday = smoothstep(-0.14, 0.35, ml);
      float malb = 0.72 + 0.56 * vnoise3(mn * 9.0 + 2.0);
      vec3 mbase = vec3(0.36, 0.32, 0.27) * malb;
      vec3 mcol = mbase * sunCol * (0.06 + 0.94 * mday) * (0.30 + 0.70 * saturate(ml));
      mcol += mbase * vec3(0.020, 0.030, 0.050);
      float mrim = pow(1.0 - saturate(dot(mn, -rd)), 3.0);
      mcol += vec3(0.55, 0.72, 1.0) * mrim * 0.22 * (0.3 + 0.7 * mday);
      scene = mcol;
      tOcc = tM;
    }
  }

  // ---------------------------------------------------------------- rings
  if (rd.y < -0.0001) {
    float tR = -ro.y / rd.y;
    if (tR > 0.0 && tR < tOcc) {
      vec2 hp = ro.xz + rd.xz * tR;
      float r0 = length(hp);
      if (r0 > 1.30 && r0 < 3.10) {
        float phi = atan(hp.y, hp.x);
        vec2 er = hp / max(r0, 0.001);
        vec3 erw = vec3(er.x, 0.0, er.y);
        float eg = sqrt(dot(erw, R) * dot(erw, R) + dot(erw, U) * dot(erw, U)) + 0.02;
        float foot = tR * zoom / (focal * uResolution.y * eg);
        foot = min(foot, 0.05);
        int ns = Q > 0.82 ? 5 : (Q > 0.45 ? 3 : 1);
        float jit = hash21(gl_FragCoord.xy + vec2(0.37, 0.71));
        float fwd = saturate(0.5 + 0.5 * dot(rd, sunDir));
        float fw2 = fwd * fwd;
        float ph = 0.42 + 1.05 * fw2 + 0.30 * fw2 * fw2 * fw2;
        float path = min(1.0 / max(-rd.y, 0.06), 7.0);
        float aSum = 0.0;
        vec3 cSum = vec3(0.0);
        for (int i = 0; i < 5; i++) {
          if (i >= ns) break;
          float rr = r0 + ((float(i) + jit) / float(ns) - 0.5) * 2.0 * foot;
          if (rr > 1.31 && rr < 3.10) {
            float tau = veRingTau(rr, phi, foot);
            float a = 1.0 - exp(-tau * 0.62 * path);
            vec3 Qp = vec3(er.x * rr, 0.0, er.y * rr);
            float shd = veShadowOnRing(Qp, sunDir);
            vec3 alb = veRingAlbedo(rr, phi, foot);
            float lum = (0.34 + 0.66 * saturate(a * 1.4)) * (0.10 + 0.90 * shd);
            vec3 c = alb * sunCol * ph * lum * 0.58;
            c = mix(c, c * vec3(0.80, 0.92, 1.14), 0.55 * fw2);
            c += alb * vec3(0.012, 0.018, 0.030) * (0.40 + 0.60 * (1.0 - shd));
            aSum += a;
            cSum += c * a;
          }
        }
        float aAvg = aSum / float(ns);
        vec3 cAvg = cSum / float(ns);
        scene = scene * (1.0 - aAvg) + cAvg;
      }
    }
  }

  gl_FragColor = vec4(max(scene, 0.0), 1.0);
}
`;
