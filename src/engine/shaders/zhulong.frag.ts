import { COMMON_HEADER } from './common.glsl.ts';

// ============================================================================
//  ZHULONG — THE UNFALLING LIGHTHOUSE
//  A G2V star rendered as a living photosphere: polygonal granulation, sunspot
//  umbrae with filamentary penumbrae, faculae, spicules, chromosphere, magnetic
//  prominence arcades, helmet streamers, and a flare + CME at the climax.
//  HDR linear output only — the engine's ACES + bloom + grain chain follows.
// ============================================================================

export const zhulongFragment = /* glsl */ `${COMMON_HEADER}

// ---------------------------------------------------------------------------
// 1. small helpers
// ---------------------------------------------------------------------------
float zAng(float a, float b) { return atan(sin(a - b), cos(a - b)); }

float zGaussA(float a, float c, float w) {
  float x = zAng(a, c);
  return exp(-(x * x) / (w * w));
}

float zFbm2(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise2(p);
    p = rot2(0.73) * p * 2.03 + vec2(4.3, 7.9);
    a *= 0.5;
  }
  return s;
}

float zFbm3low(vec3 p) {
  float a = 0.55, s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise3(p);
    p = p * 2.03 + vec3(4.1, 2.7, 8.3);
    a *= 0.5;
  }
  return s;
}

vec2 zHash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// 3x3 Worley. x = F1, y = F2, z = cell id. nv = vector from sample to nearest site.
vec3 zWorley(vec2 x, out vec2 nv) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float f1 = 9.0, f2 = 9.0, id = 0.0;
  vec2 best = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = zHash2(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < f1) {
        f2 = f1; f1 = d;
        id = hash21(n + g + vec2(11.3, 7.1));
        best = r;
      } else if (d < f2) { f2 = d; }
    }
  }
  nv = best;
  return vec3(sqrt(f1), sqrt(f2), id);
}

// view-space direction helper (compensates the star-axis tilt)
vec3 zDir(float x, float y) {
  vec2 t = rot2(0.16) * vec2(x, y);
  float z = sqrt(max(1.0 - dot(t, t), 0.0001));
  return normalize(vec3(t, z));
}

// ---------------------------------------------------------------------------
// 2. cinematic camera keyframes (landscape uv: origin bottom-left)
// ---------------------------------------------------------------------------
float zCamR(float s) {
  float r = 0.300;
  r = mix(r, 0.335, smoothstep(0.00, 0.16, s));
  r = mix(r, 0.460, smoothstep(0.16, 0.31, s));
  r = mix(r, 0.600, smoothstep(0.29, 0.42, s));
  r = mix(r, 0.800, smoothstep(0.42, 0.50, s));
  r = mix(r, 1.200, smoothstep(0.50, 0.62, s));
  r = mix(r, 1.560, smoothstep(0.62, 0.72, s));
  r = mix(r, 1.950, smoothstep(0.72, 0.80, s));
  r = mix(r, 1.500, smoothstep(0.80, 0.86, s));
  r = mix(r, 0.860, smoothstep(0.86, 0.94, s));
  r = mix(r, 0.800, smoothstep(0.94, 1.00, s));
  return r;
}

vec2 zCamC(float s) {
  vec2 c = vec2(0.615, 0.515);
  c = mix(c, vec2(0.620, 0.515), smoothstep(0.00, 0.16, s));
  c = mix(c, vec2(0.650, 0.530), smoothstep(0.16, 0.31, s));
  c = mix(c, vec2(0.820, 0.360), smoothstep(0.29, 0.42, s));
  c = mix(c, vec2(0.845, 0.440), smoothstep(0.42, 0.50, s));
  c = mix(c, vec2(0.835, 0.450), smoothstep(0.50, 0.62, s));
  c = mix(c, vec2(0.900, 0.420), smoothstep(0.62, 0.72, s));
  c = mix(c, vec2(0.990, 0.390), smoothstep(0.72, 0.80, s));
  c = mix(c, vec2(0.885, 0.300), smoothstep(0.80, 0.86, s));
  c = mix(c, vec2(0.775, -0.055), smoothstep(0.86, 0.94, s));
  c = mix(c, vec2(0.750, -0.100), smoothstep(0.94, 1.00, s));
  return c;
}

// ---------------------------------------------------------------------------
// 3. deep field
// ---------------------------------------------------------------------------
vec3 zBackground(vec3 bd, float t) {
  // a faint galactic dust lane behind the star
  float band = exp(-pow(dot(bd, normalize(vec3(-0.25, 0.74, 0.62))), 2.0) * 4.4);
  float w1 = zFbm3low(bd * 2.6 + vec3(0.4, 1.7, 4.2));
  float w2 = zFbm3low(bd * 5.1 + vec3(3.1, 0.2, 1.3));
  float cloud = smoothstep(0.36, 0.78, w1 * 0.72 + w2 * 0.42);
  vec3 neb = vec3(0.026, 0.047, 0.086) * cloud * (0.35 + 1.15 * band);
  neb += vec3(0.068, 0.030, 0.016) * smoothstep(0.46, 0.82, w2 * 0.62 + w1 * 0.28) * (0.25 + band);
  neb *= 0.72;
  vec3 col = neb;
  col += starfield(bd) * vec3(0.84, 0.89, 1.0) * 0.58;
  // crisp pin-point stars
  vec3 p = bd * 190.0 + 3.7;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash31(cell);
  float on = step(0.84, h);
  vec3 off = (hash33(cell + 2.7) - 0.5) * 0.6;
  float dd = length(f - off);
  float glow = exp(-dd * dd / 0.0018);
  float tw = 0.8 + 0.2 * sin(t * (0.7 + h * 2.3) + h * 43.0);
  vec3 sc = mix(vec3(0.64, 0.78, 1.0), vec3(1.0, 0.86, 0.68), hash31(cell + 3.3));
  col += sc * glow * on * (0.4 + 0.8 * hash31(cell + 8.1)) * tw * 0.95;
  return col;
}

// ---------------------------------------------------------------------------
// 4. corona: helmet streamers, polar plumes, fine rays
// ---------------------------------------------------------------------------
vec3 zCorona(vec2 d, float t, float s, float flareAmt, float cme) {
  float rr = length(d);
  if (rr < 0.985) return vec3(0.0);
  float h = max(rr - 1.0, 0.0);
  float th = atan(d.y, d.x);

  float halo = 1.12 * exp(-h * 16.0) + 0.30 * exp(-h * 4.6) + 0.050 * exp(-h * 1.15);
  halo *= 0.82 + 0.28 * zGaussA(th, 0.25, 0.95);

  // turbulent strand field — drifts outward
  float nA = vnoise2(vec2(th * 7.0 + t * 0.022, h * 1.7 - t * 0.10));
  float nB = vnoise2(vec2(th * 19.0 - t * 0.035, h * 3.1 - t * 0.17));
  float nC = vnoise2(vec2(th * 52.0 + t * 0.05, h * 5.2 - t * 0.24));

  // helmet streamers, widening with height
  float w = 0.10 + 0.27 * h;
  float strm = 0.0;
  strm += 1.00 * exp(-pow(zAng(th, 0.10) / (w * 1.20), 2.0)) * exp(-h / 0.85);
  strm += 0.55 * exp(-pow(zAng(th, 0.62) / (w * 0.85 + 0.025), 2.0)) * exp(-h / 0.62);
  strm += 0.72 * exp(-pow(zAng(th, -0.55) / (w * 0.90 + 0.025), 2.0)) * exp(-h / 0.78);
  strm += 0.36 * exp(-pow(zAng(th, 1.42) / (w * 0.55 + 0.025), 2.0)) * exp(-h / 0.42);
  strm += 0.32 * exp(-pow(zAng(th, -1.40) / (w * 0.55 + 0.025), 2.0)) * exp(-h / 0.42);
  strm += 0.20 * exp(-pow(zAng(th, 2.20) / (w * 0.50 + 0.020), 2.0)) * exp(-h / 0.36);
  strm += 0.18 * exp(-pow(zAng(th, -2.25) / (w * 0.50 + 0.020), 2.0)) * exp(-h / 0.36);
  strm *= smoothstep(0.0, 0.05, h) * mix(0.18, 1.25, smoothstep(0.22, 0.78, nA)) * (0.55 + 0.65 * nB);
  strm *= 0.86 + 0.14 * sin(t * 0.33 + th * 2.0);
  // fine fibrous streaks riding inside the streamers
  float fib = pow(0.5 + 0.5 * cos(th * 43.0 + nA * 5.0 + 0.6 * sin(th * 11.0)), 3.0);
  strm += (0.16 * fib * (0.3 + 0.7 * nB)) * (1.0 - smoothstep(0.35, 1.1, h)) * smoothstep(0.0, 0.06, h);

  // polar plumes (axis ~ vertical in view)
  float poleEnv = zGaussA(th, 1.57, 0.32) + zGaussA(th, -1.57, 0.32);
  float comb = pow(0.5 + 0.5 * cos(th * 41.0 + 4.0 * nA + sin(th * 5.0) * 1.7), 4.0);
  float plumes = poleEnv * comb * exp(-h * 2.8) * smoothstep(0.0, 0.03, h) * (0.55 + 0.6 * nB);

  // fine radial rays (mostly near the limb)
  float rayN = smoothstep(0.56, 0.88, vnoise2(vec2(th * 72.0 + nA * 3.0, h * 2.6 - t * 0.16)));
  float rays = rayN * exp(-h * 4.6) * smoothstep(0.0, 0.05, h);
  float rayN2 = smoothstep(0.58, 0.90, vnoise2(vec2(th * 30.0 - nB * 2.0, h * 2.0 - t * 0.09)));
  rays += rayN2 * 0.32 * exp(-h * 2.3) * smoothstep(0.0, 0.06, h);
  rays *= 0.35 + 0.65 * nC;

  // breathing + flare expansion
  float exp0 = 1.0 + 0.55 * flareAmt + 0.20 * flareAmt * sin(t * 1.7 + th * 3.0);

  vec3 cNear = vec3(1.00, 0.83, 0.58);
  vec3 cMid  = vec3(0.90, 0.87, 0.84);
  vec3 cFar  = vec3(0.54, 0.73, 1.00);
  vec3 ccol = mix(cNear, cMid, smoothstep(0.0, 0.25, h));
  ccol = mix(ccol, cFar, smoothstep(0.22, 0.9, h));

  vec3 col = vec3(0.0);
  col += ccol * halo * vec3(1.0, 0.93, 0.82) * (0.85 + 0.20 * exp0);
  col += mix(cNear, vec3(1.0, 0.90, 0.78), 0.4) * strm * 0.85 * exp0;
  col += cFar * rays * 0.20 * exp0;
  col += mix(vec3(1.0, 0.86, 0.68), cFar, 0.5) * plumes * 0.55 * exp0;
  return col;
}

// ---------------------------------------------------------------------------
// 5. prominence magnetic loops (ellipse arcs on the limb, in disc coordinates)
// ---------------------------------------------------------------------------
vec3 zPromArc(float th, float rr, float thc, float ha, float hmax, float w, float seed, float t, float b) {
  float ang = zAng(th, thc);
  float u = ang / ha;
  float h = rr - 1.0;
  if (abs(u) > 1.04 || h < -0.01) return vec3(0.0);
  float hmaxE = hmax * (0.84 + 0.16 * sin(u * 2.6 + seed * 3.1));
  float uu = min(abs(u), 1.0);
  float v = h / hmaxE;
  float vv = max(v, 0.0);
  float f = u * u + vv * vv - 1.0;
  float gx = 2.0 * u / ha;
  float gy = 2.0 * vv / hmaxE;
  float dist = abs(f) / max(sqrt(gx * gx + gy * gy), 1e-4);
  float ww = w * (0.62 + 0.50 * (0.5 + 0.5 * cos(u * 3.14159)));
  float core = exp(-(dist * dist) / (ww * ww));
  // braided strands across the tube
  float braid = 0.5 + 0.5 * sin(dist / ww * 6.0 + u * 5.0 + seed * 4.0 - t * 0.9);
  core *= 0.35 + 0.65 * braid * braid;
  float glow = exp(-(dist * dist) / (ww * ww * 20.0));

  float flow = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(u * 15.0 + seed * 11.0 - t * 1.15 + 2.0 * vv), 2.0);
  float fib = 0.55 + 0.5 * vnoise2(vec2(u * 8.0 + seed * 5.3, vv * 8.0 - t * 0.26 + seed));
  float knot = 0.70 + 0.30 * pow(0.5 + 0.5 * sin(u * 5.0 - t * 0.7 + seed * 7.0), 2.0);
  float feet = exp(-pow((uu - 1.0) / 0.15, 2.0)) * exp(-vv * 14.0);

  vec3 cHot = vec3(1.00, 0.80, 0.58);
  vec3 cPink = vec3(1.00, 0.28, 0.44);
  vec3 cOrange = vec3(1.00, 0.36, 0.13);
  vec3 cc = mix(cOrange, cPink, smoothstep(0.10, 0.80, uu));
  cc = mix(cc, cHot, feet * 0.55 + core * 0.33);
  vec3 col = cc * core * flow * fib * knot * 1.90;
  col += cc * glow * 0.38;
  col += cHot * feet * 1.45;
  return col * b;
}

// ---------------------------------------------------------------------------
// 6. sunspot: umbra, filamentary penumbra, light bridge, plage
// ---------------------------------------------------------------------------
void zSpot(vec3 nS, vec3 dir, float ru, float rp, float seed, float t, float bridge,
           inout float shade, inout float plage) {
  float ca = dot(nS, dir);
  if (ca < 0.5) return;
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 e1 = normalize(cross(dir, up) + vec3(1e-4, 0.0, 0.0));
  vec3 e2 = cross(dir, e1);
  vec3 v = nS - dir * ca;
  vec2 q = vec2(dot(v, e1), dot(v, e2));
  float rq = length(q);
  if (rq > rp * 2.05) return;
  float phi = atan(q.y, q.x);

  float wob1 = 0.5 + 0.5 * sin(phi * 2.0 + seed * 4.3 + 0.9 * sin(phi * 3.0 + seed * 1.7));
  float wob2 = 0.5 + 0.5 * sin(phi * 3.0 + seed * 7.7 + 0.8 * sin(phi * 5.0 + seed * 0.6));
  float ruE = ru * (0.88 + 0.20 * wob1);
  float rpE = rp * (0.86 + 0.26 * wob2);

  float penMask = smoothstep(ruE - 0.004, ruE + 0.008, rq) * (1.0 - smoothstep(rpE - 0.020, rpE + 0.012, rq));
  float um = 1.0 - smoothstep(ruE * 0.80, ruE * 1.03, rq);

  // radial penumbral filaments
  float fil = sin(phi * 30.0 + 2.6 * sin(phi * 5.0 + seed * 3.0 + rq * 22.0) + seed * 9.0 + rq * 18.0);
  fil = 0.5 + 0.5 * fil;
  float fil2 = vnoise2(vec2(cos(phi) * 8.0 + seed * 3.1, sin(phi) * 8.0 + seed) + rq * 26.0);
  float streak = clamp(fil * 0.66 + fil2 * 0.50, 0.0, 1.0);
  streak = smoothstep(0.18, 0.80, streak);
  float radial = smoothstep(ruE, rpE, rq);
  float penB = mix(0.20, 0.82, streak) * mix(1.02, 0.50, radial);

  // umbra + tiny umbral dots
  float umbTex = 0.70 + 0.5 * vnoise2(vec2(cos(phi) * 4.0, sin(phi) * 4.0) * 3.0 + rq * 20.0 + seed);
  float umbB = 0.058 * umbTex;
  float ud = smoothstep(0.82, 0.96, vnoise2(vec2(cos(phi) * 6.0, sin(phi) * 6.0) * 4.0 + rq * 90.0 + seed * 3.0));
  umbB += 0.10 * ud;

  // a bright light bridge cutting the main umbra
  if (bridge > 0.0) {
    float by = q.y - 0.008 + 0.12 * q.x;
    float bw = 0.0055 + 0.0030 * bridge;
    float bl = exp(-pow(by / bw, 2.0)) * (1.0 - smoothstep(0.0, 0.94, abs(q.x) / (ruE + 0.004)));
    bl *= 0.70 + 0.30 * streak;
    penB = mix(penB, 0.58 + 0.32 * streak, bl * 0.9);
    umbB = mix(umbB, 0.40 + 0.26 * streak, bl * 0.9);
  }

  shade = mix(shade, penB, penMask);
  shade = mix(shade, umbB, um);
  plage = max(plage, exp(-pow(rq / (rpE * 1.65), 2.0)) * (1.0 - penMask) * (1.0 - um));
}

// ---------------------------------------------------------------------------
// 7. flare + CME at the active limb
// ---------------------------------------------------------------------------
vec3 zFlare(vec2 d, float th, float rr, float t, float fl, float cme) {
  vec3 col = vec3(0.0);
  float thc = 1.56;
  vec2 fc = vec2(cos(thc), sin(thc));
  vec2 dv = d - fc;
  float fr = length(dv);
  float fa = atan(dv.y, dv.x);
  float ar = zAng(th, thc);

  // white-hot core + soft flash
  float core = exp(-fr * fr / (0.009 * 0.009));
  float core2 = exp(-fr / 0.050);
  vec3 hot = vec3(1.0, 0.92, 0.82);
  col += hot * core * 2.4 * fl;
  col += vec3(1.0, 0.72, 0.45) * core2 * 0.70 * fl;

  // flare ribbons on the limb on either side of the neutral line
  float rb1 = exp(-pow((ar - 0.075) / 0.016, 2.0));
  float rb2 = exp(-pow((ar + 0.085) / 0.022, 2.0));
  float rbH = exp(-pow((rr - 1.01) / 0.030, 2.0));
  float rbMod = 0.65 + 0.35 * sin(ar * 38.0 + t * 1.6);
  col += vec3(1.0, 0.82, 0.58) * (rb1 + rb2 * 0.7) * rbH * rbMod * 2.2 * fl;

  // starburst rays
  float rays = pow(0.5 + 0.5 * cos(fa * 9.0 + 0.6), 30.0) * exp(-fr * 9.0)
             + pow(0.5 + 0.5 * cos(fa * 17.0 + 2.1), 46.0) * exp(-fr * 7.0) * 0.7;
  rays *= smoothstep(0.005, 0.025, fr);
  col += vec3(1.0, 0.86, 0.70) * rays * 0.95 * fl;

  if (cme > 0.001) {
    float R1 = 0.075 + 0.30 * cme;
    float n1 = vnoise2(vec2(fa * 2.2 + 1.7, 3.1 + cme * 2.0 + t * 0.08));
    float angMod = 0.80 + 0.42 * n1;
    float w1 = 0.008 + 0.024 * cme;
    float shell1 = exp(-pow((fr - R1 * angMod) / w1, 2.0));
    float shell2 = exp(-pow((fr - R1 * 0.62 * angMod) / (w1 * 1.2), 2.0)) * 0.5;
    float angW = smoothstep(-0.35, 0.45, cos(fa - thc));
    col += vec3(1.0, 0.46, 0.36) * shell1 * 1.00 * cme * angW;
    col += vec3(0.72, 0.82, 1.0) * shell2 * 0.45 * cme * angW;
    float inside = (1.0 - smoothstep(R1 * 0.7, R1 * 1.02, fr)) * exp(-fr * 3.0) * angW;
    col += vec3(1.0, 0.50, 0.38) * inside * 0.16 * cme;
    float ej = pow(0.5 + 0.5 * cos(fa * 31.0 + 4.0 * n1 + t * 0.2), 5.0);
    ej *= exp(-fr * 3.1) * smoothstep(0.02, 0.10, fr) * angW;
    col += vec3(1.0, 0.55, 0.36) * ej * 0.6 * cme;
  }

  // expanding coronal shock front
  float ringR = 1.02 + 0.36 * cme;
  float ringW = 0.008 + 0.03 * cme;
  float ring = exp(-pow((rr - ringR) / ringW, 2.0)) * zGaussA(th, thc, 0.5 + 0.4 * cme);
  col += vec3(0.74, 0.86, 1.0) * ring * 0.30 * cme;

  // tall post-flare / eruptive loops
  if (fl > 0.001) {
    col += zPromArc(th, rr, 1.56, 0.16, 0.07 + 0.20 * fl, 0.0100, 21.7, t, 0.95 * fl);
    col += zPromArc(th, rr, 1.45, 0.12, 0.05 + 0.15 * fl, 0.0080, 22.3, t, 0.85 * fl);
    col += zPromArc(th, rr, 1.68, 0.13, 0.05 + 0.18 * fl, 0.0080, 23.1, t, 0.85 * fl);
    col += zPromArc(th, rr, 1.57, 0.24, 0.06 + 0.26 * fl, 0.0090, 24.6, t, 0.75 * fl);
  }
  return col;
}

// ---------------------------------------------------------------------------
// 8. main
// ---------------------------------------------------------------------------
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float aspect = uAspect;
  float s = clamp(uStory, 0.0, 1.0);
  float t = uTime;
  float m = uMotion;
  float q = uQuality;
  float port = 1.0 - smoothstep(0.72, 1.05, aspect);
  float fl = smoothstep(0.84, 0.96, s);
  float cme = smoothstep(0.90, 1.0, s);

  // ---- camera: dolly keyframes + small breathing + pointer parallax ----
  float rad = zCamR(s);
  vec2 ctr = zCamC(s);
  rad = mix(rad, rad * 0.70, port);
  ctr = mix(ctr, vec2(0.50, 0.585), port);
  float breath = mix(0.25, 1.0, m);
  rad *= 1.0 + 0.004 * sin(t * 0.21) * breath;
  ctr += vec2(0.0022, 0.0016) * vec2(sin(t * 0.17 + 1.0), cos(t * 0.13)) * breath;
  ctr += uMouse * vec2(0.006, 0.004) * mix(0.25, 1.0, m);

  vec2 d = (uv - ctr) * vec2(aspect, 1.0) / rad;
  float rr = length(d);
  float th = atan(d.y, d.x);
  float mu = sqrt(max(1.0 - rr * rr, 0.0));
  float aa = 1.25 / (rad * uResolution.y);
  float discAA = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, rr);

  // left-side clearance for the hero copy column (eases in as the star approaches)
  float fadeAmt = smoothstep(0.16, 0.30, s);
  float fadeMix = smoothstep(0.42, 0.58, s);
  float leftFade = mix(1.0, mix(0.03, 1.0, smoothstep(mix(0.16, 0.26, fadeMix), mix(0.50, 0.62, fadeMix), uv.x)), fadeAmt);
  float compFade = mix(leftFade, 1.0, port);
  // soft corner shade so the readout column stays readable over the photosphere
  float rsx = smoothstep(0.72, 0.80, uv.x);
  float rsy = 1.0 - smoothstep(0.44, 0.62, uv.y);
  compFade *= mix(1.0, 1.0 - 0.92 * rsx * rsy, 1.0 - port);

  // ---- deep field ----
  float byaw = 0.9 + s * 0.55;
  vec3 bd = normalize(vec3(sin(byaw) + (uv.x - 0.5) * aspect * 0.82,
                             0.16 + (uv.y - 0.5) * 0.82,
                             cos(byaw)));
  bd = normalize(bd + vec3(uMouse.x * 0.018, uMouse.y * 0.012, 0.0));
  vec3 col = zBackground(bd, t);

  // ---- corona ----
  vec3 cor = zCorona(d, t, s, fl, cme);
  col += cor * compFade;

  // ---- photosphere ----
  vec3 surf = vec3(0.0);
  vec3 chromo = vec3(0.0);
  if (rr < 1.035) {
    vec3 n = vec3(d, sqrt(max(1.0 - min(rr * rr, 1.0), 0.0)));
    n.xy = rot2(0.16) * n.xy;
    float spin = 0.006 * t;
    float cs = cos(spin), sn = sin(spin);
    vec3 nS = vec3(n.x * cs + n.z * sn, n.y, -n.x * sn + n.z * cs);
    float lat = asin(clamp(nS.y, -1.0, 1.0));
    float lon = atan(nS.x, nS.z);
    vec2 sp = vec2(lon * (0.35 + 0.65 * cos(lat)), lat);

    float detail = smoothstep(0.32, 0.72, rad);

    // convective flow warp
    vec2 wq = sp * 4.4;
    float w1 = vnoise2(wq + vec2(1.3, t * 0.085));
    float w2 = vnoise2(wq * 1.37 + vec2(7.3, -t * 0.065));
    float w3 = vnoise2(wq * 2.9 + vec2(2.9, t * 0.11));
    vec2 wv = vec2(w1, w2) - 0.5;

    // primary granules (cell-scale domain warp makes organic, boiling cells)
    vec2 g1 = sp * 31.0 + wv * 3.3;
    g1 += 0.50 * (vec2(vnoise2(g1 * 0.72 + vec2(t * 0.20, 1.7)),
                       vnoise2(g1 * 0.72 + vec2(5.3, -t * 0.17))) - 0.5);
    vec2 nv1;
    vec3 c1 = zWorley(g1, nv1);
    float e1 = c1.y - c1.x;
    float cell1 = smoothstep(0.015, 0.18, e1);
    float dome1 = 1.0 - smoothstep(0.0, 0.55, c1.x);
    float lit1 = dot(normalize(nv1 + vec2(1e-4)), normalize(vec2(-0.36, 0.72)));
    float flick1 = 0.80 + 0.24 * sin(t * (0.34 + c1.z * 0.9) + c1.z * 41.0);
    float gv = mix(0.13, 1.0, pow(cell1, 0.80));
    gv *= 0.87 + 0.22 * lit1 * (0.35 + 0.65 * dome1);
    gv *= 0.93 + 0.14 * dome1;
    gv *= flick1;

    // secondary granules (skipped on the lowest quality tier)
    if (q > 0.45) {
      vec2 g2 = sp * 73.0 + wv * 9.0 + 0.4 * vec2(c1.y, c1.x);
      g2 += 0.45 * (vec2(vnoise2(g2 * 0.8 + vec2(3.1, t * 0.24)),
                         vnoise2(g2 * 0.8 + vec2(9.4, -t * 0.21))) - 0.5);
      vec2 nv2;
      vec3 c2 = zWorley(g2, nv2);
      float cell2 = smoothstep(0.012, 0.22, c2.y - c2.x);
      float flk2 = 0.86 + 0.14 * sin(t * (0.45 + c2.z * 0.9) + c2.z * 53.0);
      gv *= mix(1.0, mix(0.55, 1.0, cell2) * flk2, detail);
      float mott = vnoise2(sp * 130.0 + vec2(t * 0.24, -t * 0.2)) * 0.55
                 + vnoise2(sp * 64.0 - vec2(t * 0.2, t * 0.1)) * 0.45;
      gv *= mix(1.0, 0.80 + 0.40 * mott, detail * 0.85);
    }
    float sup = vnoise2(sp * 3.4 + vec2(4.1, t * 0.02));
    gv *= 0.85 + 0.30 * sup;

    // limb darkening + colour temperature
    float ld = mix(0.05, 1.0, pow(mu, 0.80));
    vec3 limbTint = mix(vec3(1.00, 0.24, 0.05), vec3(1.00, 0.60, 0.26), smoothstep(0.0, 0.50, mu));
    limbTint = mix(limbTint, vec3(1.00, 0.71, 0.33), smoothstep(0.50, 1.0, mu));

    // sunspots (star-frame fixed directions; they drift slowly left with spin)
    float sh = 1.0;
    float plage = 0.0;
    zSpot(nS, zDir(-0.300, 0.060), 0.050, 0.112, 1.7, t, 1.0, sh, plage);
    zSpot(nS, zDir(-0.145, -0.060), 0.024, 0.057, 4.1, t, 0.4, sh, plage);
    zSpot(nS, zDir(-0.425, -0.095), 0.010, 0.025, 7.3, t, 0.0, sh, plage);
    zSpot(nS, zDir(-0.535, 0.205), 0.007, 0.017, 9.7, t, 0.0, sh, plage);
    zSpot(nS, zDir(0.110, -0.300), 0.013, 0.030, 12.1, t, 0.0, sh, plage);

    vec3 surfBase = limbTint * (ld * (0.10 + 1.08 * gv) * 1.10);
    surfBase += vec3(1.0, 0.84, 0.58) * 0.20 * smoothstep(0.82, 1.08, gv) * ld;
    surf = surfBase * sh;

    // faculae: bright magnetic filigree near the limb and around the active region
    float facN = zFbm2(sp * 7.5 + vec2(2.7, t * 0.018));
    float limbFac = smoothstep(0.10, 0.58, 1.0 - mu);
    float fac = smoothstep(0.50, 0.78, facN) * limbFac;
    fac = max(fac * 0.7, plage * 0.45);
    float facTex = 0.45 + 0.55 * (1.0 - cell1) + 0.25 * sup;
    surf += mix(limbTint, vec3(1.0, 0.92, 0.80), 0.4) * fac * facTex * ld * 0.55;
    surf *= compFade;

    // chromosphere + spicules on the rim
    if (rr > 0.975) {
      float hh = rr - 1.0;
      float ch = exp(-pow(hh / 0.010, 2.0));
      chromo += vec3(1.0, 0.30, 0.15) * ch * 1.15;
      if (hh > 0.0) {
        float sN1 = vnoise2(vec2(th * 110.0, 3.1 + t * 0.15));
        float sN2 = vnoise2(vec2(th * 290.0, 7.2 - t * 0.10));
        float spH = 0.004 + 0.026 * sN1 * sN1 + 0.012 * sN2 * sN1;
        float spike = exp(-hh / spH) * smoothstep(0.32, 0.78, sN1);
        chromo += vec3(1.0, 0.36, 0.20) * spike * 0.85;
        chromo += vec3(1.0, 0.45, 0.25) * exp(-hh / 0.038) * 0.18;
      }
    }
  }

  col = mix(col, surf, discAA);
  col += chromo * compFade;

  // ---- prominence arcades on the limb ----
  vec3 prom = vec3(0.0);
  if (rr > 0.94 && rr < 1.95) {
    prom += zPromArc(th, rr, 2.30, 0.22, 0.20, 0.0085, 1.3, t, 1.0);
    prom += zPromArc(th, rr, 2.46, 0.26, 0.27, 0.0100, 2.7, t, 1.1);
    prom += zPromArc(th, rr, 2.68, 0.20, 0.18, 0.0085, 3.9, t, 0.9);
    prom += zPromArc(th, rr, 2.86, 0.22, 0.16, 0.0090, 4.2, t, 1.0);
    prom += zPromArc(th, rr, 3.05, 0.18, 0.12, 0.0070, 5.5, t, 0.8);
    prom += zPromArc(th, rr, 2.18, 0.14, 0.11, 0.0070, 6.1, t, 0.8);
    prom += zPromArc(th, rr, 2.40, 0.12, 0.09, 0.0060, 7.3, t, 0.7);
    prom += zPromArc(th, rr, 2.70, 0.10, 0.07, 0.0060, 8.8, t, 0.7);
    prom += zPromArc(th, rr, 0.22, 0.16, 0.14, 0.0070, 11.2, t, 0.9);
    prom += zPromArc(th, rr, 0.72, 0.20, 0.20, 0.0080, 12.9, t, 0.85);
    prom += zPromArc(th, rr, -0.42, 0.14, 0.10, 0.0060, 14.3, t, 0.75);
    prom += zPromArc(th, rr, -0.95, 0.20, 0.13, 0.0070, 15.8, t, 0.70);
    prom += zPromArc(th, rr, 1.20, 0.12, 0.10, 0.0060, 17.1, t, 0.80);
    prom += zPromArc(th, rr, -1.55, 0.12, 0.08, 0.0060, 18.5, t, 0.60);
  }
  col += prom * compFade;

  // ---- flare / CME ----
  if (fl > 0.001) {
    vec3 flare = zFlare(d, th, rr, t, fl, cme);
    // active-region brightening along the limb
    flare += vec3(1.0, 0.78, 0.55) * zGaussA(th, 1.56, 0.24) * exp(-pow((rr - 1.0) / 0.05, 2.0)) * 1.1 * fl;
    col += flare * compFade;
  }

  // ---- tiny planet silhouette for scale ----
  float planetVis = (1.0 - smoothstep(0.20, 0.34, s)) * (1.0 - port);
  if (planetVis > 0.001) {
    vec2 dP = vec2(-0.62, -0.52);
    vec2 pc = ctr + dP * rad / vec2(aspect, 1.0);
    vec2 pq = (uv - pc) * vec2(aspect, 1.0);
    float pr = length(pq) / 0.021;
    if (pr < 1.3) {
      float bodyM = 1.0 - smoothstep(0.95, 1.0, pr);
      vec2 toStar = normalize((ctr - pc) * vec2(aspect, 1.0));
      float facing = dot(normalize(pq + vec2(1e-5)), toStar);
      vec3 pcol = vec3(0.010, 0.011, 0.014);
      float rim = exp(-pow((pr - 1.0) / 0.035, 2.0)) * (0.25 + 0.75 * smoothstep(-0.2, 0.8, facing));
      float atm = exp(-max(pr - 1.0, 0.0) * 16.0) * smoothstep(0.95, 1.0, pr) * (1.0 - smoothstep(1.0, 1.22, pr));
      float cres = smoothstep(0.35, 0.95, facing) * smoothstep(0.55, 0.95, pr) * (1.0 - smoothstep(0.95, 1.0, pr));
      vec3 pc2 = pcol + vec3(0.34, 0.22, 0.12) * cres + vec3(1.0, 0.76, 0.46) * rim * 1.5 + vec3(0.48, 0.66, 0.82) * atm * 0.30;
      col = mix(col, pc2, bodyM * planetVis);
      col += vec3(1.0, 0.78, 0.50) * rim * 1.2 * planetVis * (1.0 - bodyM);
      col += vec3(0.42, 0.60, 0.80) * atm * 0.42 * planetVis;
    }
  }

  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;
