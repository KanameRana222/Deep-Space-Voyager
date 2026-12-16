import { COMMON_HEADER } from './common.glsl.ts';

export const verdantFragment = /* glsl */ `
${COMMON_HEADER}

// ============================================================================
//  VERDANT · 苍苔 — THE BREATHING ARCHIPELAGO
//  Orbital close-approach to a living emerald world. Analytic ray-sphere
//  surface, volumetric monsoon cloud slab (sun-shadowed), high cirrus veil,
//  turquoise shelf seas, ocean glitter, warm terminator scattering, then a
//  night side lit by bioluminescent coasts, aurora curtains and lightning.
//  HDR linear output only — ACES / bloom / CA / grain are applied downstream.
//  GLSL ES 1.00 compatible: no #version, constant loop bounds.
// ============================================================================

vec3  gL;       // unit vector toward the star
vec3  gS1;      // main monsoon vortex centre (planet-local)
vec3  gS2;      // secondary cyclone centre
vec3  gAxis;    // aurora oval axis
vec3  gMoon;    // world position of the small moon
float gMoonR;
float gT;
float gSpin;
float gQual;
int   gOctHi;
int   gOctLo;

#define VSEA 0.535

// ---------------------------------------------------------------------------
//  small utilities
// ---------------------------------------------------------------------------
vec3 vRotY(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}

float vFbm3(vec3 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    s += a * vnoise3(p);
    n += a;
    p = p * 2.03 + vec3(11.1, 7.3, 3.7);
    a *= 0.5;
  }
  return s / max(n, 0.0001);
}

// rotated-octave 3D fbm : breaks the axis-aligned look of raw value noise
float vFbm3r(vec3 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    s += a * vnoise3(p);
    n += a;
    p = vec3(0.80 * p.x - 0.60 * p.y, 0.60 * p.x + 0.80 * p.y, p.z);
    p = vec3(p.x, 0.80 * p.y - 0.60 * p.z, 0.60 * p.y + 0.80 * p.z);
    p = p * 2.02 + vec3(11.1, 7.3, 3.7);
    a *= 0.5;
  }
  return s / max(n, 0.0001);
}

float vFbm2(vec2 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    s += a * vnoise2(p);
    n += a;
    p = rot2(0.71) * p * 2.04 + vec2(9.3, 4.7);
    a *= 0.5;
  }
  return s / max(n, 0.0001);
}

float vRidge3(vec3 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= oct) break;
    float v = 1.0 - abs(vnoise3(p) * 2.0 - 1.0);
    s += a * v * v;
    n += a;
    p = p * 2.07 + vec3(13.1, 4.3, 8.7);
    a *= 0.5;
  }
  return s / max(n, 0.0001);
}

// 6-key story curve: keys sit at s = 0.00, 0.20, 0.46, 0.70, 0.87, 1.00
float vKf(float s, float a, float b, float c, float d, float e, float f) {
  float v = mix(a, b, smoothstep(0.00, 0.20, s));
  v = mix(v, c, smoothstep(0.20, 0.46, s));
  v = mix(v, d, smoothstep(0.46, 0.70, s));
  v = mix(v, e, smoothstep(0.70, 0.87, s));
  v = mix(v, f, smoothstep(0.87, 1.00, s));
  return v;
}

float vSSphere(vec3 ro, vec3 rd, float R) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float h = b * b - c;
  if (h < 0.0) return -1.0;
  return -b - sqrt(h);
}

float vSSphereFar(vec3 ro, vec3 rd, float R) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float h = b * b - c;
  if (h < 0.0) return -1.0;
  return -b + sqrt(h);
}

// ---------------------------------------------------------------------------
//  Land / bathymetry field : warped continental fbm + ridge + island detail
// ---------------------------------------------------------------------------
float vLandField(vec3 q) {
  vec3 w = vec3(
    vnoise3(q * 1.35 + vec3(1.7, 2.3, 5.1)),
    vnoise3(q * 1.35 + vec3(8.2, 4.1, 1.3)),
    vnoise3(q * 1.35 + vec3(3.6, 7.9, 2.8)));
  vec3 qq = q + (w - 0.5) * 0.85;
  float cont = vFbm3(qq * 1.65 + vec3(4.7, 1.1, 8.3), gOctHi);
  float det  = vFbm3(qq * 5.2 + vec3(2.0, 7.0, 6.0), 2);
  float rid  = vRidge3(qq * 3.6 + vec3(5.0, 2.0, 1.0), 2);
  float e = cont + 0.16 * (det - 0.5) + 0.13 * (rid - 0.5) * smoothstep(0.46, 0.56, cont);
  return e;
}

// ---------------------------------------------------------------------------
//  Monsoon vortex : differential-rotation spiral + eyewall + calm eye
// ---------------------------------------------------------------------------
vec2 vStormCoords(vec3 q, vec3 S) {
  vec3 e1 = normalize(cross(S, vec3(0.0, 1.0, 0.0)));
  vec3 e2 = cross(S, e1);
  float dS = max(dot(q, S), 0.22);
  return vec2(dot(q, e1), dot(q, e2)) / dS;
}

float vStormLayer(vec3 q, vec3 S, float size, float t) {
  vec2 sd = vStormCoords(q, S) / size;
  float r = length(sd);
  if (r > 1.26) return 0.0;
  float env = smoothstep(1.26, 0.50, r);
  float rr = max(r, 0.002);
  float tw = 2.0 * log(rr + 0.09) - t * 0.10;
  vec2 sp = rot2(tw) * sd;
  float f = vFbm3r(vec3(sp * 3.0, rr * 1.7 + t * 0.04) + vec3(4.1, 7.3, 2.2), gOctHi);
  float f2 = vFbm3r(vec3(sp * 9.0, rr * 5.0) + vec3(2.2, 1.1, 6.4), 1);
  float sw = smoothstep(0.505, 0.615, f + 0.13 * (f2 - 0.5));
  float eye = smoothstep(0.070, 0.17, rr);
  float wall = exp(-pow((rr - 0.20) / 0.085, 2.0));
  float d = (sw * 0.95 * eye + wall * (0.55 + 0.45 * f2)) * env;
  return clamp(d, 0.0, 1.0);
}

// ---------------------------------------------------------------------------
//  Cloud fields
// ---------------------------------------------------------------------------
float vBaseClouds(vec3 qc) {
  vec3 w = vec3(
    vnoise3(qc * 2.1 + vec3(1.3, 4.7, 2.1)),
    vnoise3(qc * 2.1 + vec3(5.9, 1.2, 8.4)),
    vnoise3(qc * 2.1 + vec3(9.1, 6.6, 3.3)));
  vec3 qw = qc + (w - 0.5) * 0.55;
  float lat = qc.y;
  float bias = 0.075 * exp(-pow(lat / 0.15, 2.0))
             + 0.050 * exp(-pow((abs(lat) - 0.60) / 0.24, 2.0))
             - 0.060 * exp(-pow((abs(lat) - 0.32) / 0.13, 2.0));
  // gentle trade-wind shear: rotate longitudes with latitude
  float sh = 0.55 * sin(lat * 3.1);
  vec3 qs = vRotY(qw, sh);
  float f = vFbm3r(qs * 3.15 + vec3(7.3, 1.1, 3.4), gOctHi);
  float fb = f + bias;
  float d = smoothstep(0.568, 0.628, fb);
  d *= 0.74 + 0.26 * smoothstep(0.595, 0.68, fb);
  return clamp(d, 0.0, 1.0);
}

float vCloudDensity(vec3 qc) {
  float sr1 = length(vStormCoords(qc, gS1));
  float se = smoothstep(0.92, 0.18, sr1);
  float d = vBaseClouds(qc) * (1.0 - 0.80 * se);
  float s1 = vStormLayer(qc, gS1, 0.42, gT);
  d = max(d, s1);
  if (gQual > 0.45) {
    float s2 = vStormLayer(qc, gS2, 0.34, gT * 1.2 + 5.0);
    d = max(d, s2 * 0.85);
  }
  return clamp(d, 0.0, 1.0);
}

float vCirrus(vec3 qc) {
  vec3 wv = vec3(
    vnoise3(qc * 2.4 + vec3(4.1, 1.7, 8.2)),
    vnoise3(qc * 2.4 + vec3(2.9, 6.3, 1.5)),
    vnoise3(qc * 2.4 + vec3(7.7, 3.2, 5.5)));
  vec3 qw = qc + (wv - 0.5) * 0.55;
  float f = vFbm3r(vec3(qw.x * 2.0, qw.y * 8.0, qw.z * 2.0) * 2.1 + vec3(1.9, 7.2, 4.4), gOctLo);
  float rid = 1.0 - abs(2.0 * f - 1.0);
  float d = smoothstep(0.565, 0.80, f) * 0.45 + smoothstep(0.80, 0.98, rid) * 0.50;
  d *= 0.45 + 0.55 * vnoise3(qc * 11.0 + vec3(2.0, 5.0, 3.0));
  return clamp(d, 0.0, 1.0);
}

vec3 vLightning(vec3 qc) {
  vec3 em = vec3(0.0);
  vec2 sd = vStormCoords(qc, gS1);
  if (length(sd) < 0.80) {
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float per = 1.7 + fi * 1.3;
      float ph = fract(gT / per + hash11(fi * 7.3 + 2.1));
      float pulse = exp(-pow((ph - 0.06) / 0.018, 2.0))
                  + 0.55 * exp(-pow((ph - 0.12) / 0.030, 2.0))
                  + 0.22 * exp(-pow((ph - 0.20) / 0.050, 2.0));
      float aa = fi * 2.3 + 0.6;
      vec2 c = vec2(cos(aa), sin(aa)) * (0.10 + 0.16 * fi);
      float spot = exp(-dot(sd - c, sd - c) / 0.0075);
      em += vec3(0.62, 0.80, 1.0) * pulse * spot;
    }
  }
  if (gQual > 0.45) {
    vec2 sd2 = vStormCoords(qc, gS2) / 0.62;
    if (length(sd2) < 0.65) {
      for (int i = 0; i < 2; i++) {
        float fi = float(i) + 3.0;
        float per = 2.1 + fi * 0.9;
        float ph = fract(gT / per + hash11(fi * 7.3 + 2.1));
        float pulse = exp(-pow((ph - 0.07) / 0.020, 2.0)) + 0.5 * exp(-pow((ph - 0.14) / 0.035, 2.0));
        float aa = fi * 1.9;
        vec2 c = vec2(cos(aa), sin(aa)) * 0.20;
        em += vec3(0.62, 0.80, 1.0) * pulse * exp(-dot(sd2 - c, sd2 - c) / 0.02);
      }
    }
  }
  return em * 6.0;
}

// ---------------------------------------------------------------------------
//  Surface : ocean, shelves, reefs, forest, mountains, forest relief, glint,
//            atmosphere limb, bioluminescent coasts
// ---------------------------------------------------------------------------
vec3 vSurface(vec3 p, vec3 rd) {
  vec3 q = vRotY(p, gSpin);
  float e = vLandField(q);
  float h = (e - VSEA) * 1.9;
  float land = smoothstep(-0.008, 0.010, h);
  float depth = max(-h, 0.0);
  float ndl = dot(p, gL);
  float ndv = saturate(dot(p, -rd));

  // cloud shadow projected onto the surface
  vec3 ps = normalize(p + gL * 0.050);
  float csh = vCloudDensity(vRotY(ps, gSpin + gT * 0.0015));
  float shadow = clamp(1.0 - 0.86 * csh, 0.14, 1.0);

  // ---- ocean albedo : abyssal indigo -> turquoise shelf -> milky lagoon ----
  float shelf = exp(-depth * 30.0);
  float lagoon = exp(-depth * 105.0);
  vec3 sea = mix(vec3(0.0030, 0.0130, 0.0400), vec3(0.0055, 0.0480, 0.0860), exp(-depth * 7.0));
  sea = mix(sea, vec3(0.0180, 0.1800, 0.1650), shelf);
  sea = mix(sea, vec3(0.0450, 0.3400, 0.2950), lagoon * 0.85);
  float reefN = vnoise3(q * 31.0 + vec3(4.0, 1.0, 8.0));
  sea = mix(sea, vec3(0.110, 0.390, 0.320), smoothstep(0.60, 0.86, reefN) * shelf * 0.60);
  float sedN = vFbm3(q * 5.5 + vec3(2.0, 7.0, 1.0), 2);
  sea = mix(sea, vec3(0.190, 0.380, 0.310), shelf * shelf * 0.40 * smoothstep(0.40, 0.72, sedN));

  // ---- land albedo : meadow -> forest -> moor -> rock -> snow ----
  float fN = vFbm3(q * 7.0 + vec3(4.2, 1.1, 6.3), 3);
  float mn = vRidge3(q * 5.2 + vec3(2.0, 3.0, 9.0), 3);
  float canopy = vnoise3(q * 15.0 + vec3(3.3, 8.1, 1.7));
  vec3 lowC = mix(vec3(0.058, 0.140, 0.040), vec3(0.014, 0.054, 0.022), smoothstep(0.012, 0.10, h));
  lowC = mix(lowC, vec3(0.052, 0.072, 0.030), smoothstep(0.13, 0.30, h));
  lowC *= 0.62 + 0.70 * fN;
  lowC *= 1.0 - 0.32 * smoothstep(0.55, 0.80, canopy);
  float mnt = smoothstep(0.30, 0.62, mn + 0.16 * smoothstep(0.12, 0.32, h));
  vec3 rockC = vec3(0.095, 0.088, 0.078) * (0.65 + 0.7 * fN);
  vec3 landC = mix(lowC, rockC, mnt * smoothstep(0.10, 0.28, h));
  landC = mix(landC, vec3(0.42, 0.46, 0.48), smoothstep(0.32, 0.44, h) * 0.7);
  landC = mix(landC, vec3(0.33, 0.29, 0.18), (1.0 - smoothstep(0.004, 0.022, h)) * 0.5);
  vec3 alb = mix(sea, landC, land);

  // ---- normals : terrain relief on land, wind wave field on the sea ----
  vec3 t1 = normalize(cross(p, vec3(0.0, 1.0, 0.0)) + vec3(0.0001, 0.0, 0.0));
  vec3 t2 = cross(p, t1);
  vec3 qt1 = vRotY(t1, gSpin);
  vec3 qt2 = vRotY(t2, gSpin);
  float eps = 0.012;
  float b0 = vRidge3(q * 8.5 + vec3(1.0, 7.0, 3.0), 2);
  float b1 = vRidge3((q + qt1 * eps) * 8.5 + vec3(1.0, 7.0, 3.0), 2);
  float b2 = vRidge3((q + qt2 * eps) * 8.5 + vec3(1.0, 7.0, 3.0), 2);
  vec3 gradW = vRotY((qt1 * (b1 - b0) + qt2 * (b2 - b0)) / eps, -gSpin);
  vec3 nLand = normalize(p - gradW * (0.030 + 0.060 * smoothstep(0.03, 0.20, h)) * land);

  vec3 qe1 = q + qt1 * 0.010;
  vec3 qe2 = q + qt2 * 0.010;
  vec3 woff = vec3(0.0, gT * 0.55, 0.0);
  float wa = vnoise3(q * 42.0 + woff) + 0.50 * vnoise3(q * 104.0 + vec3(4.0, gT * 0.80, 2.0));
  float wb = vnoise3(qe1 * 42.0 + woff) + 0.50 * vnoise3(qe1 * 104.0 + vec3(4.0, gT * 0.80, 2.0));
  float wc = vnoise3(qe2 * 42.0 + woff) + 0.50 * vnoise3(qe2 * 104.0 + vec3(4.0, gT * 0.80, 2.0));
  vec3 wgr = (qt1 * (wb - wa) + qt2 * (wc - wa)) / 0.010;
  vec3 nWave = normalize(p + vRotY(wgr, -gSpin) * 0.0013);
  vec3 nMix = normalize(mix(nWave, nLand, land));

  // ---- direct light : golden terminator -> warm white sun ----
  vec3 sunC = mix(vec3(1.0, 0.56, 0.28), vec3(1.0, 0.90, 0.76), smoothstep(0.0, 0.36, ndl));
  float day = smoothstep(-0.050, 0.12, ndl);
  float lam = mix(pow(saturate(ndl), 0.78), pow(saturate(dot(nMix, gL)), 0.80), land);
  vec3 lit = sunC * (2.55 * lam * day * shadow);
  vec3 amb = vec3(0.011, 0.019, 0.033) * (0.55 + 0.45 * saturate(ndl + 0.2));
  vec3 col = alb * (lit + amb);

  // ---- ocean specular glitter + sky sheen ----
  vec3 Hh = normalize(gL - rd);
  float ndh = max(dot(nMix, Hh), 0.0);
  float fres = 0.03 + 0.97 * pow(1.0 - ndv, 5.0);
  float gseed = vnoise3(q * 23.0 + vec3(0.0, gT * 0.35, 4.0));
  float spec = pow(ndh, 360.0) * 5.0 * (0.35 + 1.3 * smoothstep(0.35, 0.75, gseed)) + pow(ndh, 56.0) * 0.38 + pow(ndh, 10.0) * 0.04;
  col += sunC * (spec * day * shadow * (1.0 - land) * (0.35 + 0.65 * fres) * 1.7);
  col += vec3(0.06, 0.13, 0.19) * fres * day * (1.0 - land) * (0.35 + 0.65 * shadow) * 1.3;

  // ---- atmosphere on the disc : blue limb veil + warm terminator band ----
  float limb = pow(1.0 - ndv, 3.6);
  vec3 atmoC = mix(vec3(1.0, 0.56, 0.27), vec3(0.30, 0.62, 0.86), smoothstep(0.0, 0.32, ndl));
  col += atmoC * limb * day * (0.25 + 0.75 * lam) * 0.85;
  col += vec3(1.0, 0.52, 0.22) * exp(-pow(ndl / 0.08, 2.0)) * 0.26;

  // ---- night side : bioluminescent tides along the coasts ----
  float night = smoothstep(0.045, -0.10, ndl);
  float shore = exp(-abs(h) / 0.0105);
  float shelfG = exp(-depth * 24.0) * (1.0 - land);
  float bn = vFbm3(q * 4.2 + vec3(6.0, 2.0, 3.0), 3);
  float bn2 = vnoise3(q * 19.0 + vec3(1.0, 8.0, 4.0));
  float biopatch = smoothstep(0.42, 0.68, bn + 0.22 * (bn2 - 0.5));
  float swirl = 0.50 + 0.50 * sin(bn * 26.0 + bn2 * 9.0 + q.y * 11.0 - gT * 0.55);
  float pulse = 0.72 + 0.28 * sin(gT * 0.8 + q.y * 6.0 + bn * 5.0);
  vec3 bioC = mix(vec3(0.05, 0.42, 1.0), vec3(0.06, 1.0, 0.74), smoothstep(0.35, 0.75, bn));
  float bio = shore * (0.22 + 0.88 * biopatch) * 1.25 + shelfG * biopatch * swirl * 0.34;
  col += bioC * bio * pulse * night * 1.9;

  return col;
}

// ---------------------------------------------------------------------------
//  Aurora : folded curtains on a night-side oval, sampled on a high shell
// ---------------------------------------------------------------------------
vec3 vAurora(vec3 ro, vec3 rd) {
  float t = vSSphere(ro, rd, 1.050);
  if (t < 0.0) return vec3(0.0);
  vec3 n = normalize(ro + rd * t);
  float ndl = dot(n, gL);
  float night = smoothstep(0.14, -0.04, ndl);
  if (night < 0.002) return vec3(0.0);
  vec3 A = gAxis;
  vec3 ae1 = normalize(cross(A, vec3(0.0, 1.0, 0.0)) + vec3(0.001, 0.0, 0.001));
  vec3 ae2 = cross(A, ae1);
  float lat = dot(n, A);
  float colat = acos(clamp(lat, -1.0, 1.0));
  float lon = atan(dot(n, ae2), dot(n, ae1));
  float wob = 0.045 * sin(lon * 5.0 + gT * 0.10) + 0.025 * sin(lon * 11.0 - gT * 0.16);
  float c = colat + wob;
  float band = exp(-pow((c - 0.72) / 0.075, 2.0));
  float band2 = exp(-pow((c - 0.85) / 0.060, 2.0)) * 0.55;
  float wv = sin(lon * 9.0 + gT * 0.18 + 1.4 * sin(lon * 3.0 + 1.0));
  float curtain = smoothstep(-0.25, 0.75, wv + 0.5 * sin(lon * 23.0 - gT * 0.30));
  float rays = vnoise2(vec2(lon * 28.0 + gT * 0.22, c * 7.0));
  float fine = 0.30 + 0.70 * rays * rays;
  float a = (band + band2) * (0.30 + 0.70 * curtain) * fine * night;
  vec3 c1 = vec3(0.07, 1.0, 0.55);
  vec3 c2 = vec3(0.14, 0.55, 1.0);
  vec3 c3 = vec3(0.55, 0.28, 0.95);
  vec3 ac = mix(c1, c2, smoothstep(0.2, 0.85, vnoise2(vec2(lon * 4.0 + 3.0, c * 3.0))));
  ac = mix(ac, c3, 0.35 * smoothstep(0.5, 0.95, sin(lon * 2.0 + 0.5) * 0.5 + 0.5));
  return ac * a * 1.5;
}

// ---------------------------------------------------------------------------
//  Sky and moon
// ---------------------------------------------------------------------------
vec3 vSky(vec3 rd) {
  vec3 c = starfield(rd) * 0.72;
  c += spaceBackdrop(rd) * 0.55;
  return c;
}

vec3 vMoonShade(vec3 ro, vec3 rd, out float hit) {
  vec3 oc = ro - gMoon;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - gMoonR * gMoonR;
  float h = b * b - c;
  hit = 0.0;
  if (h < 0.0) return vec3(0.0);
  float t = -b - sqrt(h);
  if (t < 0.0) return vec3(0.0);
  hit = 1.0;
  vec3 n = normalize(oc + rd * t);
  float nl = dot(n, gL);
  float lit = smoothstep(-0.08, 0.40, nl) * (0.18 + 0.82 * saturate(nl));
  float cr = vFbm3(n * 3.2 + vec3(4.1, 1.7, 2.3), 2);
  float cr2 = vnoise3(n * 11.0);
  vec3 alb = mix(vec3(0.42, 0.41, 0.37), vec3(0.15, 0.15, 0.15), smoothstep(0.44, 0.64, cr));
  alb *= 0.70 + 0.55 * cr2;
  return alb * (lit * 2.2 * vec3(1.0, 0.88, 0.72) + 0.018);
}

// ---------------------------------------------------------------------------
//  Main
// ---------------------------------------------------------------------------
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float aspect = uAspect;
  float portrait = 1.0 - smoothstep(0.72, 0.96, aspect);
  float s = clamp(uStory, 0.0, 1.0);
  float t = uTime;

  gT = t;
  gQual = uQuality;
  gOctHi = gQual > 0.8 ? 4 : (gQual > 0.45 ? 3 : 2);
  gOctLo = gQual > 0.45 ? 3 : 2;
  gSpin = s * 1.60 + t * 0.006;
  gL = normalize(vec3(0.55, 0.44, 0.70));
  gS1 = normalize(vec3(0.34, 0.44, 0.83));
  gS2 = normalize(vec3(-0.55, 0.30, 0.60));
  gAxis = normalize(vec3(-0.30, 0.90, 0.30));

  float mfac = mix(0.28, 1.0, saturate((uMotion - 0.2) / 0.8));

  // ---- story camera : orbital establish -> descent -> terminator -> night coast -> rise ----
  float theta = vKf(s, 0.50, 0.74, 1.12, 1.52, 1.88, 1.76);
  float dist  = vKf(s, 3.95, 3.40, 2.72, 2.28, 2.12, 2.55) * mix(1.0, 1.22, portrait);
  float lift  = vKf(s, 0.26, 0.26, 0.26, 0.24, 0.22, 0.30);

  theta += (uMouse.x * 0.045 + 0.010 * sin(t * 0.11)) * mfac;
  lift  += (uMouse.y * 0.035 + 0.008 * sin(t * 0.083)) * mfac;

  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), gL));
  side = -side;
  vec3 camDir = normalize(gL * cos(theta) + side * sin(theta) + vec3(0.0, 1.0, 0.0) * lift);
  vec3 ro = camDir * dist;
  vec3 fw = -camDir;
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 upv = cross(rt, fw);

  vec2 targetUV = mix(vec2(0.600, 0.485), vec2(0.500, 0.400), portrait);
  targetUV += uMouse * vec2(0.010, 0.007) * mfac * (1.0 - 0.4 * portrait);
  vec2 suv = (uv - targetUV) * vec2(aspect, 1.0);
  float roll = (vKf(s, -0.035, -0.020, 0.015, 0.045, 0.065, 0.025) + 0.006 * sin(t * 0.09)) * mfac;
  suv = rot2(roll) * suv;
  float focal = mix(1.05, 1.45, portrait);
  vec3 rd = normalize(fw + (suv.x * rt + suv.y * upv) * focal);

  // ---- moon, a small anchor of scale in the sky ----
  vec2 moonSuv = vec2(0.285, 0.300) - uMouse * vec2(0.020, 0.015) * mfac;
  vec3 moonDir = normalize(fw + (moonSuv.x * rt + moonSuv.y * upv) * focal);
  gMoon = ro + moonDir * 22.0;
  gMoonR = 0.30;

  // ---- sky ----
  vec3 bg = vSky(rd);
  float tS = vSSphere(ro, rd, 1.0);
  if (tS > 0.0) {
    bg = vSurface(ro + rd * tS, rd);
  } else {
    if (dot(normalize(gMoon - ro), rd) > 0.995) {
      float mh;
      vec3 mc = vMoonShade(ro, rd, mh);
      bg = mix(bg, mc, mh);
    }
  }

  // ---- volumetric cloud slab (short march through the cumulus shell) ----
  vec3 cloudCol = vec3(0.0);
  float trans = 1.0;
  float tO = vSSphere(ro, rd, 1.045);
  if (tO > 0.0) {
    float tFar = vSSphereFar(ro, rd, 1.045);
    float t1 = tS > 0.0 ? tS : tFar;
    int steps = gQual > 0.8 ? 5 : (gQual > 0.45 ? 3 : 2);
    float dt = (t1 - tO) / float(steps);
    float cspin = gSpin + gT * 0.0015;
    for (int i = 0; i < 5; i++) {
      if (i >= steps) break;
      float tt = tO + (float(i) + 0.5) * dt;
      vec3 pn = normalize(ro + rd * tt);
      vec3 qc = vRotY(pn, cspin);
      float d = vCloudDensity(qc);
      if (d > 0.008) {
        float cndl = dot(pn, gL);
        float dsun = vCloudDensity(vRotY(normalize(pn + gL * 0.085), cspin));
        float occ = exp(-dsun * 2.25);
        float sunLit = smoothstep(-0.075, 0.15, cndl);
        vec3 sc = mix(vec3(1.0, 0.52, 0.25), vec3(1.0, 0.92, 0.80), smoothstep(0.0, 0.40, cndl));
        vec3 cl = sc * (0.075 + 0.93 * occ) * sunLit * 1.95;
        cl *= 0.80 + 0.28 * d;
        cl += vec3(0.022, 0.038, 0.055) * (0.30 + 0.70 * sunLit) * (0.5 + 0.5 * d);
        float fwd = pow(saturate(dot(rd, gL) * 0.5 + 0.5), 5.0);
        cl += vec3(1.0, 0.80, 0.55) * fwd * (0.20 + 0.5 * (1.0 - occ)) * sunLit * 0.8;
        cl += vLightning(qc) * (0.25 + 0.75 * d);
        float a = 1.0 - exp(-d * 46.0 * dt);
        a *= 0.95;
        cloudCol += trans * a * cl;
        trans *= 1.0 - a;
      }
      if (trans < 0.02) break;
    }
  }
  vec3 col = cloudCol + trans * bg;

  // ---- high cirrus veil ----
  float tC = vSSphere(ro, rd, 1.060);
  if (tC > 0.0) {
    vec3 pcn = normalize(ro + rd * tC);
    vec3 qci = vRotY(pcn, gSpin + gT * 0.003 + 0.4);
    float cd = vCirrus(qci);
    float cndl = dot(pcn, gL);
    float lit = smoothstep(-0.12, 0.16, cndl);
    vec3 sc = mix(vec3(1.0, 0.56, 0.27), vec3(1.0, 0.90, 0.78), smoothstep(0.0, 0.35, cndl));
    vec3 cc = sc * lit * (0.55 + 0.45 * saturate(cndl)) * 1.15;
    cc += vec3(0.012, 0.022, 0.036) * (0.4 + 0.6 * lit);
    float aC = cd * 0.30;
    col = mix(col, cc, aC);
  }

  // ---- aurora curtains on the night shell ----
  col += vAurora(ro, rd);

  // ---- atmosphere halo beyond the limb ----
  if (tS < 0.0) {
    float bR = dot(ro, rd);
    float dmin = sqrt(max(dot(ro, ro) - bR * bR, 0.0));
    float alt = max(dmin - 1.0, 0.0);
    vec3 nA = normalize(ro - rd * bR);
    float sl = dot(nA, gL);
    float sf = smoothstep(-0.32, 0.32, sl);
    vec3 atmoC = mix(vec3(1.0, 0.55, 0.26), vec3(0.26, 0.66, 0.94), smoothstep(-0.02, 0.40, sl));
    float halo = (exp(-alt / 0.018) * 1.25 + exp(-alt / 0.050) * 0.16) * sf;
    col += atmoC * halo * 1.15;
    col += vec3(0.05, 0.16, 0.26) * exp(-alt / 0.035) * 0.10 * (1.0 - sf);
  }

  // ---- framing guards : keep the copy column dark, dossier dim ----
  float lg = smoothstep(0.10, 0.54, uv.x);
  col *= mix(0.36, 1.0, lg);
  float fg = smoothstep(0.62, 0.98, uv.y);
  col *= 1.0 - 0.10 * fg;
  col *= 1.0 - 0.30 * uFocus;

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}

`;
