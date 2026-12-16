import { COMMON_HEADER } from "./common.glsl.ts";

export const aureliaFragment = /* glsl */ `${COMMON_HEADER}
// ============================================================================
//  AURELIA · 瀚海  —  a tidally locked ocean world.
//  Analytic ray-sphere surface · layered cloud systems & daystorm · shell
//  atmosphere scattering · night-side bioluminescent currents · aurora.
//  Linear HDR output (no tonemap / no gamma). GLSL ES 1.00 compatible.
// ============================================================================

vec3  gSunDir;
vec3  gStarPos;
vec3  gCam;
float gTime;
float gStory;
int   gOct;
float gPortrait;
vec3  gStormDir;
vec3  gAuroraDir;

vec3 aRotY(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}

float aFbm3(vec3 p, int oct) {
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

float aFbm2(vec2 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= oct) break;
    s += a * vnoise2(p);
    n += a;
    p = rot2(0.72) * p * 2.05 + vec2(13.1, 4.7);
    a *= 0.5;
  }
  return s / max(n, 0.0001);
}

// ---------------------------------------------------------------------------
//  Cloud system : zonal bands + domain warp + warm-core daystorm.
// ---------------------------------------------------------------------------
vec2 aCloudDensity(vec3 p, int oct, float doStorm) {
  float t = gTime * 0.010;
  vec3 q = aRotY(p, t + p.y * 0.30);
  vec3 wv = vec3(
    vnoise3(q * 2.1 + vec3(1.7, 4.2, 0.3)),
    vnoise3(q * 2.1 + vec3(7.9, 1.1, 5.8)),
    vnoise3(q * 2.1 + vec3(3.1, 8.4, 6.2))
  );
  vec3 qs = vec3(q.x * 1.9, q.y * 6.4, q.z * 1.9) + (wv - 0.5) * 2.5;
  float f = aFbm3(qs, oct);
  float det = 0.0;
  if (oct >= 4) {
    float d1 = vnoise3(qs * 5.4 + vec3(7.0, 2.0, 1.0)) - 0.5;
    float d2 = vnoise3(qs * 13.0 + vec3(1.0, 8.0, 4.0)) - 0.5;
    det = d1 * 0.26 + d2 * 0.12;
    f += det;
  }
  float lat = q.y;
  float belt = 0.5 + 0.5 * sin(lat * 10.5 + 1.4 * sin(lat * 4.3 + 0.6) + 1.8 * (wv.x - 0.5));
  float bias = 0.12 * (belt - 0.5);
  float d = smoothstep(0.500, 0.675, f + bias);

  if (doStorm > 0.5) {
    vec3 se1 = normalize(cross(gStormDir, vec3(0.0, 1.0, 0.0)));
    vec3 se2 = cross(gStormDir, se1);
    vec2 sd = vec2(dot(p, se1), dot(p, se2));
    float sr = length(sd);
    float sa = atan(sd.y, sd.x);
    float sw = sa + 2.0 * log(max(sr, 0.02)) - gTime * 0.045;
    float envO = smoothstep(0.36, 0.10, sr);
    float eye = smoothstep(0.014, 0.05, sr);
    float sn = aFbm3(vec3(cos(sw) * 1.8, sin(sw) * 1.8, sr * 3.5) + vec3(5.0), 3);
    float arm = 0.5 + 0.5 * sin(sw * 2.0 + 7.0 * sr + 2.0 * sn);
    float sn2 = aFbm3(vec3(cos(sw) * 4.5, sin(sw) * 4.5, sr * 7.0) + vec3(1.0), 2);
    float spiral = smoothstep(0.30, 0.74, arm * 0.42 + sn * 0.50 + sn2 * 0.28);
    float storm = spiral * eye * (0.55 + 0.45 * smoothstep(0.25, 0.65, sn2));
    d = mix(d, storm, envO * 0.94);
    f = mix(f, 0.5 + 0.5 * spiral, envO * 0.8);
  }
  return vec2(clamp(d, 0.0, 1.0), f + 0.12 * det);
}

float aCloudBump(vec3 p) {
  vec3 q = aRotY(p, gTime * 0.010 + p.y * 0.30);
  vec3 qs = vec3(q.x * 1.9, q.y * 6.4, q.z * 1.9);
  return vnoise3(qs * 2.7 + vec3(3.0, 1.0, 5.0));
}

// ---------------------------------------------------------------------------
//  Terrain / bathymetry : archipelago chains, shallow shelves, lagoons.
// ---------------------------------------------------------------------------
float aElevation(vec3 p) {
  vec3 q = p * 2.15 + vec3(11.7, 3.1, 6.4);
  vec3 w = vec3(
    vnoise3(q * 1.55 + vec3(0.7, 2.3, 5.1)),
    vnoise3(q * 1.55 + vec3(4.2, 7.1, 1.3)),
    vnoise3(q * 1.55 + vec3(8.8, 1.4, 3.6))
  );
  q += (w - 0.5) * 1.8;
  float e = aFbm3(q, 4);
  e += 0.06 * (vnoise3(q * 4.6 + vec3(3.1, 1.7, 8.2)) - 0.5);
  return e - 0.76;
}

// ---------------------------------------------------------------------------
//  Ocean surface : wind-driven swell + capillary chop, perspective aware.
// ---------------------------------------------------------------------------
vec3 aWaveNormal(vec3 p, vec3 t1, vec3 t2, float closeUp) {
  vec2 uv = vec2(dot(p, t1), dot(p, t2));
  vec2 grad = vec2(0.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float ang = hash11(fi * 4.17 + 2.3) * TAU;
    float kk = mix(26.0, 300.0, hash11(fi * 9.7 + 1.1));
    vec2 k = vec2(cos(ang), sin(ang)) * kk;
    float sp = 0.6 * sqrt(kk) + 0.4;
    float amp = 1.0 / (1.0 + fi * 0.55);
    float ph = dot(k, uv) + gTime * sp + hash11(fi * 3.3) * TAU;
    grad += amp * k * cos(ph);
  }
  for (int i = 0; i < 3; i++) {
    float fi = float(i) + 8.0;
    float ang = hash11(fi * 4.17 + 2.3) * TAU;
    float kk = mix(420.0, 900.0, hash11(fi * 9.7 + 1.1));
    vec2 k = vec2(cos(ang), sin(ang)) * kk;
    float ph = dot(k, uv) + gTime * (1.2 + fi * 0.4) + hash11(fi * 3.3) * TAU;
    grad += closeUp * 0.6 / (1.0 + fi * 0.3) * k * cos(ph);
  }
  grad *= 0.00085;
  return normalize(p - (t1 * grad.x + t2 * grad.y));
}

// ---------------------------------------------------------------------------
//  Bioluminescent currents : thin contour filaments carried by a warped flow.
// ---------------------------------------------------------------------------
vec3 aBiolum(vec3 p, float shelf) {
  float t = gTime * 0.045;
  vec3 q = p * 3.0;
  vec3 w = vec3(
    vnoise3(q * 1.2 + vec3(0.3, 1.7, t)),
    vnoise3(q * 1.2 + vec3(5.2, 3.1, t + 4.0)),
    vnoise3(q * 1.2 + vec3(9.1, 7.4, t + 8.0))
  );
  q += (w - 0.5) * 2.8;
  float n = aFbm3(q * 1.35 + vec3(0.0, t * 0.3, 0.0), 4);
  float n2 = aFbm3(q * 3.6 + vec3(4.0, 1.0, 2.0), 2);
  float v = n + 0.16 * (n2 - 0.5);
  float c1 = abs(fract(v * 2.3 + 0.18) - 0.5);
  float fil = 1.0 - smoothstep(0.0, 0.038, c1);
  fil = fil * fil * (0.18 + 0.82 * smoothstep(0.38, 0.68, n2));
  float halo = exp(-c1 * 11.0) * 0.42;
  float pch = smoothstep(0.38, 0.62, n * 0.55 + vnoise3(p * 1.9 + vec3(3.0, 6.0, 1.0)) * 0.5);
  vec3 cA = vec3(0.04, 0.85, 0.68);
  vec3 cB = vec3(0.10, 0.42, 1.0);
  vec3 col = mix(cB, cA, smoothstep(0.35, 0.8, pch)) * ((fil * 0.42 + halo) * (0.18 + 0.82 * pch));
  float coast = smoothstep(0.5, 1.0, shelf);
  col += vec3(0.04, 0.72, 0.66) * coast * 0.10;
  return col * 0.62;
}

// ---------------------------------------------------------------------------
//  Aurora : folded curtains around a night-side oval.
// ---------------------------------------------------------------------------
vec3 aAurora(vec3 p) {
  vec3 A = gAuroraDir;
  vec3 ae1 = normalize(cross(A, vec3(0.0, 1.0, 0.0)));
  vec3 ae2 = cross(A, ae1);
  vec2 ap = vec2(dot(p, ae1) * 1.25, dot(p, ae2));
  float r = length(ap);
  float th = atan(ap.y, ap.x);
  float t = gTime * 0.055;
  float r0 = 0.235 + 0.040 * sin(th * 2.0 + 0.6 + t * 0.5) + 0.016 * sin(th * 5.0 - t * 0.8);
  float h = clamp((r0 - r) / 0.17, 0.0, 1.0);
  float hem = smoothstep(r0 + 0.035, r0 + 0.002, r) * smoothstep(r0 - 0.17, r0 - 0.035, r);
  float r1 = 0.5 + 0.5 * sin(th * 33.0 + 7.0 * h + 3.0 * sin(th * 5.0 + t * 1.2));
  float r2 = 0.5 + 0.5 * sin(th * 79.0 + 5.0 * h + 4.0 * sin(th * 7.0 + t * 1.6));
  float rays = 0.55 * pow(r1, 2.0) + 0.45 * pow(r2, 2.6);
  float nz = vnoise2(vec2(cos(th), sin(th)) * 2.2 + vec2(t * 0.25, 3.7));
  float nz2 = vnoise2(vec2(cos(th), sin(th)) * 5.0 + vec2(2.0, t * 0.3));
  float fold = 0.10 + 0.90 * smoothstep(0.34, 0.82, nz * 0.65 + nz2 * 0.4);
  vec3 cIn = vec3(0.34, 0.36, 1.0);
  vec3 cHem = vec3(0.10, 1.0, 0.52);
  vec3 cols = mix(cHem, cIn, smoothstep(0.20, 0.95, h) * 0.85);
  float a = hem * (0.22 + 0.78 * rays) * fold;
  a += exp(-pow((r - r0) / 0.05, 2.0)) * 0.16 * fold;
  return cols * a * 0.20;
}

// ---------------------------------------------------------------------------
//  Deep-space backdrop : dust band, nebula wisps, layered stars.
// ---------------------------------------------------------------------------
vec3 aBackground(vec3 rd) {
  vec3 n = normalize(rd);
  vec3 col = vec3(0.0012, 0.0018, 0.0036);
  float band = exp(-pow(dot(n, normalize(vec3(0.40, 0.62, -0.68))), 2.0) * 4.5);
  vec3 q = n * 2.7;
  float f1 = aFbm3(q + vec3(1.0, 0.0, 2.0), 4);
  float f2 = aFbm3(q * 2.2 + vec3(4.0, 1.0, 7.0), 3);
  float cl = smoothstep(0.40, 0.72, f1 * 0.62 + f2 * 0.42);
  float lane = smoothstep(0.45, 0.60, f2);
  vec3 neb = mix(vec3(0.010, 0.020, 0.046), vec3(0.052, 0.030, 0.022), f2);
  col += neb * (0.10 + 0.95 * cl) * (0.18 + band) * (1.0 - 0.6 * lane * band);
  col += vec3(0.010, 0.014, 0.026) * exp(-pow(dot(n, normalize(vec3(-0.6, 0.1, -0.79))), 2.0) * 3.0);
  col += starfield(rd) * 1.05;
  col += starLayer(rd, 72.0, 0.10, 0.042) * 0.42;
  return col;
}

// Warm star disc + wide glare (finite star position → real parallax).
vec3 aStarGlow(vec3 rd, vec3 ro) {
  vec3 sd = normalize(gStarPos - ro);
  float ang = acos(clamp(dot(rd, sd), -1.0, 1.0));
  float core = 1.0 - smoothstep(0.0055, 0.0085, ang);
  float g1 = exp(-ang * ang * 1800.0);
  float g2 = exp(-ang * ang * 80.0);
  float g3 = exp(-ang * 9.0);
  vec3 c = vec3(1.0, 0.78, 0.52);
  return vec3(1.0, 0.92, 0.80) * core * 9.0 + c * (g1 * 1.3 + g2 * 0.30 + g3 * 0.08);
}

vec3 aSkyRadiance(vec3 d) {
  float mu = max(dot(d, gSunDir), 0.0);
  vec3 c = mix(vec3(0.030, 0.070, 0.150), vec3(0.008, 0.020, 0.050), smoothstep(0.0, 0.5, d.y));
  c += vec3(1.0, 0.60, 0.33) * pow(mu, 6.0) * 0.55;
  c += vec3(1.0, 0.85, 0.65) * pow(mu, 90.0) * 2.5;
  return c;
}

// ---------------------------------------------------------------------------
//  Atmospheric shell : 6-sample single scattering, Rayleigh → amber sunset,
//  plus a low-altitude exponential so a soft halo survives far above the limb.
// ---------------------------------------------------------------------------
vec4 aAtmosphere(vec3 ro, vec3 rd, float tMax) {
  float Ra = 1.14;
  float tca = dot(-ro, rd);
  float d2 = dot(ro, ro) - tca * tca;
  if (tca < 0.0 || d2 > Ra * Ra) return vec4(0.0);
  float thc = sqrt(max(Ra * Ra - d2, 0.0));
  float t0 = max(tca - thc, 0.0);
  float t1 = min(tca + thc, tMax);
  if (t1 <= t0) return vec4(0.0);
  float H = 0.0155;
  float mu = dot(rd, gSunDir);
  float fwd = 0.70 + 0.85 * pow(max(mu, 0.0), 4.0);
  vec3 sum = vec3(0.0);
  float tau = 0.0;
  float ds = (t1 - t0) / 6.0;
  for (int i = 0; i < 6; i++) {
    float t = t0 + (float(i) + 0.5) * ds;
    vec3 pos = ro + rd * t;
    float r = length(pos);
    float alt = max(r - 1.0, 0.0);
    float dens = exp(-alt / H) + 0.030 * exp(-alt / (H * 5.5));
    float sun = dot(pos / r, gSunDir);
    float lit = smoothstep(-0.22, 0.24, sun);
    float low = 1.0 - smoothstep(0.0, 0.30, sun);
    vec3 tint = mix(vec3(0.30, 0.56, 1.0), vec3(1.0, 0.52, 0.24), low * 0.9);
    sum += dens * lit * tint;
    tau += dens * ds;
  }
  sum *= ds * 9.5 * fwd;
  sum += vec3(0.02, 0.07, 0.12) * tau * 0.35;
  return vec4(sum, tau);
}

// ---------------------------------------------------------------------------
//  Surface shading : ocean + shelves + islands + cloud shadow + clouds +
//  bioluminescence + aurora. Returns linear HDR.
// ---------------------------------------------------------------------------
vec3 aShadeSurface(vec3 p, vec3 rd) {
  vec3 V = -rd;
  float ndv = clamp(dot(p, V), 0.0, 1.0);
  vec3 t1 = normalize(cross(vec3(0.0, 1.0, 0.0), p) + vec3(1e-5, 0.0, 0.0));
  vec3 t2 = cross(p, t1);
  float ndl = dot(p, gSunDir);
  float day = smoothstep(-0.06, 0.10, ndl);

  float elev = aElevation(p);
  float land = smoothstep(0.0, 0.004, elev);
  float shelf = smoothstep(-0.06, 0.0, elev) * (1.0 - land);

  vec2 cd = aCloudDensity(p, gOct, 1.0);
  float cl = cd.x;
  float cshape = cd.y;
  float cshad = aCloudDensity(normalize(p + gSunDir * 0.050), 2, 0.0).x;
  float cself = aCloudDensity(normalize(p + gSunDir * 0.016), 2, 0.0).x;
  float sh = smoothstep(0.12, 0.70, cshad);
  float op = smoothstep(0.03, 0.72, cl);

  float low = 1.0 - smoothstep(0.0, 0.24, ndl);
  vec3 sunCol = mix(vec3(1.0, 0.87, 0.70), vec3(1.0, 0.43, 0.16), low);
  vec3 sunLi = sunCol * 1.9 * day;

  // ---- ocean
  vec3 Nw = aWaveNormal(p, t1, t2, smoothstep(0.35, 0.95, gStory));
  vec3 deepC = vec3(0.0022, 0.010, 0.030);
  vec3 midC  = vec3(0.0045, 0.032, 0.062);
  vec3 shalC = vec3(0.020, 0.135, 0.120);
  vec3 alb = mix(deepC, midC, 0.30 + 0.55 * smoothstep(0.2, 0.9, shelf));
  alb *= 0.72 + 0.62 * vnoise3(p * 6.5 + vec3(4.0, 1.0, 7.0));
  alb = mix(alb, shalC, shelf * 0.85);
  float ndlS = max(ndl, 0.0);
  vec3 ocean = alb * sunLi * (ndlS * 1.2 + 0.05);
  ocean += vec3(0.0, 0.050, 0.065) * sunLi * day * (0.15 + 0.9 * shelf) * (0.3 + 0.7 * (1.0 - ndv));
  ocean += vec3(0.0035, 0.0075, 0.016) * (0.25 + 0.75 * ndv);

  vec3 H = normalize(gSunDir + V);
  float ndh = max(dot(Nw, H), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(Nw, V), 0.0, 1.0), 5.0);
  float sp = pow(ndh, 260.0) * 26.0 + pow(ndh, 55.0) * 1.2 + pow(ndh, 11.0) * 0.07;
  sp *= smoothstep(-0.02, 0.12, ndl);
  vec3 spec = sunCol * 1.9 * sp * (0.06 + fres);
  vec3 R = reflect(rd, Nw);
  vec3 refl = aSkyRadiance(R) * fres;
  vec3 oceanCol = ocean + spec + refl;

  // ---- islands
  float veg = smoothstep(0.35, 0.65, vnoise3(p * 13.0 + vec3(2.0, 5.0, 1.0)));
  vec3 sand = vec3(0.105, 0.085, 0.058);
  vec3 rock = vec3(0.032, 0.031, 0.027);
  vec3 green = vec3(0.022, 0.036, 0.018);
  vec3 lc = mix(rock, sand, smoothstep(0.0, 0.03, elev));
  lc = mix(lc, green, veg * smoothstep(0.015, 0.05, elev) * 0.65);
  lc = mix(vec3(0.17, 0.145, 0.10), lc, smoothstep(0.0, 0.010, elev));
  vec3 landCol = lc * sunLi * (0.22 + ndlS * 1.05);
  landCol += vec3(0.009, 0.010, 0.013) * (0.4 + 0.6 * ndv);

  vec3 surf = mix(oceanCol, landCol, land);
  surf *= 1.0 - 0.66 * sh;

  // ---- clouds
  float hb0 = aCloudBump(p);
  float hb1 = aCloudBump(normalize(p + t1 * 0.030));
  float hb2 = aCloudBump(normalize(p + t2 * 0.030));
  vec3 Nc = normalize(p - (t1 * (hb1 - hb0) + t2 * (hb2 - hb0)) * 0.14);
  float clLit = smoothstep(-0.18, 0.22, dot(Nc, gSunDir));
  vec3 sunCl = mix(vec3(0.99, 0.91, 0.80), vec3(1.0, 0.47, 0.19), 1.0 - smoothstep(0.0, 0.28, ndl));
  float selfSh = exp(-3.0 * cself);
  float thick = smoothstep(0.12, 0.85, cl);
  vec3 cloudCol = sunCl * (1.78 * clLit * (0.32 + 0.68 * selfSh)) * (0.64 + 0.68 * smoothstep(0.46, 0.72, cshape));
  cloudCol += vec3(0.010, 0.018, 0.036) * (0.5 + 1.2 * thick) * (0.35 + 0.65 * (1.0 - clLit));
  float rim = pow(1.0 - ndv, 3.5);
  cloudCol += sunCl * rim * clLit * (0.35 + 1.2 * (1.0 - thick)) * 0.75;
  float fw = pow(max(dot(rd, gSunDir), 0.0), 2.5);
  cloudCol += sunCl * fw * (1.0 - thick) * 0.6 * day;

  vec3 col = mix(surf, cloudCol, op);

  // ---- night life
  float night = smoothstep(0.10, -0.22, ndl);
  vec3 bio = aBiolum(p, shelf);
  col += bio * night * (1.0 - land) * (1.0 - 0.88 * op);
  col += aAurora(p) * night * (1.0 - 0.4 * op) * (1.0 - 0.72 * smoothstep(0.35, 0.9, gStory));
  return col;
}

void main() {
  gTime = uTime;
  gStory = clamp(uStory, 0.0, 1.0);
  gSunDir = normalize(vec3(0.95, 0.24, 0.10));
  gOct = uQuality > 0.8 ? 5 : (uQuality > 0.45 ? 4 : 3);

  float aspect = uAspect;
  gPortrait = 1.0 - smoothstep(0.72, 1.05, aspect);
  float s = gStory;

  float az = mix(0.035, -0.70, smoothstep(0.0, 1.0, s));
  float el = mix(0.155, 0.30, smoothstep(0.0, 1.0, s));
  float dist = mix(5.3, 2.05, smoothstep(0.06, 1.0, s));
  az += uMouse.x * 0.030;
  el += uMouse.y * 0.020;
  vec3 V = vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az));
  gCam = V * dist;

  gStarPos = gSunDir * 1.67;
  gStormDir = normalize(vec3(0.13, 0.62, 0.77));
  gAuroraDir = normalize(vec3(-0.42, 0.58, 0.45));

  // look target : planet centre → the terminator storm as we approach
  vec3 lookAt = mix(vec3(0.0), gStormDir, smoothstep(0.30, 0.92, s) * 0.9);
  vec3 fwd = normalize(lookAt - gCam);
  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, fwd);

  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  vec2 sc = (uv - 0.5) * vec2(aspect, 1.0);
  float tx = mix(0.60, 0.50, gPortrait);
  float ty = mix(0.478, 0.42, gPortrait);
  sc.x -= (tx - 0.5) * aspect;
  sc.y -= (0.5 - ty);
  sc.x += uMouse.x * 0.018;
  sc.y += uMouse.y * 0.012;

  float foc = mix(1.72, 1.05, smoothstep(0.12, 1.0, s));
  foc *= mix(1.0, 0.62, gPortrait);
  vec3 rd = normalize(fwd + right * (sc.x / foc) + up * (sc.y / foc));

  vec3 col = vec3(0.0);
  float tca = dot(-gCam, rd);
  float d2 = dot(gCam, gCam) - tca * tca;
  if (tca > 0.0 && d2 < 1.0) {
    float tHit = tca - sqrt(1.0 - d2);
    vec3 p = gCam + rd * tHit;
    vec4 atmo = aAtmosphere(gCam, rd, tHit);
    vec3 surf = aShadeSurface(p, rd);
    col = surf * exp(-atmo.a * 7.0) + atmo.rgb;
  } else {
    vec4 atmo = aAtmosphere(gCam, rd, 1e5);
    vec3 bg = aBackground(rd) + aStarGlow(rd, gCam);
    col = bg * exp(-atmo.a * 5.0) + atmo.rgb;
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;