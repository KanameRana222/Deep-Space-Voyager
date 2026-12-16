import { COMMON_HEADER } from './common.glsl.ts';

export const echoFragment = /* glsl */ `
${COMMON_HEADER}

// ============================================================================
//  ECHO — magnetar / deep-space signal
//  1.407 s lighthouse pulse · dual volumetric beams · dipole magnetosphere
//  quadrupole spacetime ripples · signal dial (ticks · binary · waveform)
// ============================================================================

#define ECHO_PERIOD 1.407
#define ECHO_FOV    1.18
#define ECHO_RING_R 1.28

float eWrap(float x) { return x - floor(x + 0.5); }
float eGauss(float x, float s) { return exp(-(x * x) / (s * s)); }

vec3 eSpinAxis() { return normalize(vec3(0.15, 0.50, 0.85)); }

vec3 eMagAxis(float ang, out vec3 e1, out vec3 e2) {
  vec3 s = eSpinAxis();
  e1 = normalize(cross(s, vec3(0.0, 1.0, 0.0)));
  e2 = cross(s, e1);
  float beta = 1.05;
  return normalize(cos(beta) * s + sin(beta) * (cos(ang) * e1 + sin(ang) * e2));
}

// Soft tapering diffraction streak (axis along local x after rotation).
float eStreak(vec2 p, float ang, float len, float wid) {
  vec2 q = rot2(ang) * p;
  float ax = abs(q.x);
  float ay = abs(q.y);
  float t = ax / len;
  float w = wid * (0.55 + 1.45 * t + 0.8 * t * t);
  float fall = exp(-ax / len);
  float peak = exp(-(ay * ay) / (w * w));
  float halo = exp(-(ay * ay) / (w * w * 18.0));
  return fall * (peak + 0.20 * halo);
}

// ---------------------------------------------------------------------------
//  Signal dial: a huge tilted instrument ring suspended around the star —
//  tick scale, a binary band that occasionally re-writes itself, and a live
//  polar plot of the 1.407 s pulsar profile. Everything is analytic and AA'd.
// ---------------------------------------------------------------------------
vec3 eSignalRing(vec2 q, float tr, float sp, float pulse) {
  float portrait = 1.0 - smoothstep(0.72, 0.96, uAspect);
  float zoom = mix(1.0, 0.68, portrait * smoothstep(0.0, 0.85, sp));
  q /= zoom;

  float R = ECHO_RING_R;
  float rr = length(q);
  float th = atan(q.y, q.x);
  float aa = max(1.15 * tr * ECHO_FOV / uResolution.y, 0.0013);

  // the dial breathes with the passing spacetime ripple
  rr *= 1.0 + 0.006 * sin(rr * 6.5 - uTime * 3.4 + th * 2.0);

  float rth = th - uTime * 0.055;
  float v = rr - R;
  float ringVis = mix(0.70, 1.15, sp);

  vec3 ice    = vec3(0.50, 0.74, 1.00);
  vec3 white  = vec3(0.88, 0.94, 1.00);
  vec3 violet = vec3(0.52, 0.46, 1.00);
  vec3 col = vec3(0.0);

  float scanA = fract(uTime * 0.043) * TAU - PI;
  float scanD = eWrap((rth - scanA) / TAU);
  float head = exp(-(scanD * scanD) / (0.085 * 0.085));

  // guide circle
  float guide = 1.0 - smoothstep(0.0018, 0.0018 + aa, abs(v));
  col += ice * guide * 0.70;

  // tick scale: 180 ticks, major every 10 degrees
  float tickA = rth / TAU * 180.0;
  float tfi = floor(tickA);
  float tfr = fract(tickA) - 0.5;
  float tmaj = step(mod(tfi, 5.0), 0.5);
  float tickX = abs(tfr) * (TAU * R / 180.0);
  float tickW = 0.0022;
  float tickLine = 1.0 - smoothstep(tickW, tickW + aa, tickX);
  float tlen = mix(0.028, 0.076, tmaj);
  float tlo = 0.010;
  float tickV = smoothstep(tlo - aa, tlo + aa, v) * (1.0 - smoothstep(tlo + tlen - aa, tlo + tlen + aa, v));
  col += mix(ice, white, tmaj) * tickLine * tickV * mix(0.50, 1.0, tmaj) * (0.78 + 0.45 * head);

  // binary band — 48 digits, the odd symbol re-writes itself as the signal decodes
  float Rc = R + 0.185;
  float N = 48.0;
  float cb = rth / TAU * N;
  float ci = mod(floor(cb), N);
  float cw = fract(cb) - 0.5;
  float cellW = TAU * Rc / N;
  vec2 g = vec2(cw * cellW, rr - Rc);

  float tickT = floor(uTime * 0.40);
  float b0 = step(0.5, hash21(vec2(ci, 1.7)));
  float b1 = step(0.5, hash21(vec2(ci, 9.1 + tickT)));
  float bit = mix(b0, b1, step(0.80, hash11(ci * 3.1 + tickT * 0.7)));

  float hw = 0.0040;
  float bar = (1.0 - smoothstep(hw, hw + aa, abs(g.x))) * (1.0 - smoothstep(0.050 - aa, 0.050 + aa, abs(g.y)));
  vec2 zq = abs(g) - vec2(0.0195, 0.0435);
  float zsd = length(max(zq, 0.0)) + min(max(zq.x, zq.y), 0.0) + 0.0080;
  float oval = 1.0 - smoothstep(0.0030, 0.0030 + aa, abs(zsd));
  float glyph = mix(oval, bar, bit);
  float cellMask = (1.0 - smoothstep(0.072, 0.072 + aa, abs(g.x))) * (1.0 - smoothstep(0.064, 0.064 + aa, abs(g.y)));
  float digGlow = 0.52 + 0.48 * hash21(vec2(ci, 4.4));
  col += mix(ice, white, head) * glyph * cellMask * digGlow * (0.62 + 0.95 * head) * 1.05;

  // pulsar waveform (polar plot drifting slowly around the dial)
  float Rb = R - 0.110;
  float wp = rth / TAU + 0.06 + uTime * 0.018;
  float wv = 0.62 * eGauss(eWrap(wp - 0.10), 0.020)
           + 0.27 * eGauss(eWrap(wp - 0.57), 0.011)
           + 0.07 * sin(wp * TAU * 17.0 + 1.4 * sin(wp * TAU * 3.0));
  wv = max(wv, 0.0);
  float wrad = Rb + 0.075 * wv;
  float dw = abs(rr - wrad);
  float wline = exp(-(dw * dw) / ((0.0018 + aa * 0.85) * (0.0018 + aa * 0.85))) + 0.22 * exp(-dw / 0.008);
  float fill = smoothstep(Rb - aa, Rb + aa, rr) * (1.0 - smoothstep(wrad - aa, wrad + aa, rr));
  col += mix(ice, white, 0.35) * wline * (0.55 + 0.35 * pulse) * 0.86;
  col += ice * 0.40 * fill * (0.22 + 0.40 * wv);
  float baseLine = 1.0 - smoothstep(0.0012, 0.0012 + aa, abs(rr - Rb));
  col += ice * baseLine * 0.26;

  // outer dashed reception arcs
  float Ra = R + 0.300;
  float arcLine = 1.0 - smoothstep(0.0012, 0.0012 + aa, abs(rr - Ra));
  float a1 = fract(rth / TAU * 3.0 + uTime * 0.040);
  float dash1 = smoothstep(0.02, 0.06, a1) * (1.0 - smoothstep(0.26, 0.32, a1));
  float a2 = fract(-rth / TAU * 4.0 + uTime * 0.033 + 0.4);
  float dash2 = smoothstep(0.02, 0.06, a2) * (1.0 - smoothstep(0.14, 0.20, a2));
  col += violet * arcLine * (dash1 * 0.34 + dash2 * 0.22) * (0.55 + 0.45 * head);

  // faint phosphor glow beneath the binary band
  float bgx = (rr - Rc) / 0.085;
  col += ice * 0.055 * exp(-bgx * bgx) * (0.5 + 0.5 * head);

  return col * ringVis;
}

// tiny crisp stars (pin-point only, no fuzzy halo) for a sharper deep field
vec3 eFineStars(vec3 rd) {
  vec3 p = normalize(rd) * 150.0 + 5.3;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash31(cell);
  if (h < 0.76) return vec3(0.0);
  vec3 off = (hash33(cell + 2.7) - 0.5) * 0.64;
  float d = length(f - off);
  float glow = exp(-(d * d) / 0.0030);
  float temp = hash31(cell + 61.3);
  vec3 tint = mix(vec3(0.60, 0.76, 1.00), vec3(0.92, 0.88, 0.82), smoothstep(0.35, 0.9, temp));
  float tw = 0.82 + 0.18 * sin(uTime * (0.5 + temp * 2.2) + h * 43.0) * uMotion;
  return tint * glow * (0.45 + 0.95 * hash31(cell + 3.1)) * tw;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float aspect = uAspect;
  float portrait = 1.0 - smoothstep(0.72, 0.96, aspect);
  vec2 targetUV = mix(vec2(0.60, 0.52), vec2(0.50, 0.58), portrait);
  vec2 suv = (uv - targetUV) * vec2(aspect, 1.0);

  float sp = smoothstep(0.0, 1.0, uStory);
  float push = smoothstep(0.0, 0.9, sp);

  // --- camera: slow dolly-in, tiny orbit, mouse parallax
  float camDist = mix(5.25, 3.25, push) - 0.15 * smoothstep(0.86, 1.0, sp);
  camDist = mix(camDist, mix(5.70, 3.90, push) - 0.12 * smoothstep(0.86, 1.0, sp), portrait);
  float yaw = mix(-0.10, 0.09, sp) + uMouse.x * 0.030;
  float pitch = mix(0.21, 0.07, sp) - uMouse.y * 0.022;
  vec3 ro = vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)) * camDist;
  vec3 fw = normalize(-ro);
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 upv = cross(rt, fw);
  vec3 rd = normalize(fw + (suv.x * rt + suv.y * upv) * ECHO_FOV);

  vec2 ps = suv - vec2(uMouse.x * 0.014, uMouse.y * 0.010);
  float r = length(ps);
  float angp = atan(ps.y, ps.x);

  // --- spin phase & magnetic axis (beam pattern repeats every 1.407 s)
  float spinT = uTime / (2.0 * ECHO_PERIOD);
  float magAng = TAU * spinT;
  vec3 be1, be2;
  vec3 B = eMagAxis(magAng, be1, be2);

  float spinU = fract(spinT);
  float pulse = eGauss(eWrap(spinU - 0.196), 0.040) + 0.68 * eGauss(eWrap(spinU - 0.696), 0.055);
  pulse = saturate(pulse) * mix(0.5, 1.0, uMotion);

  // --- quadrupole gravitational-wave geometry
  vec2 gv = vec2(dot(eSpinAxis(), rt), dot(eSpinAxis(), upv));
  float gwAng = atan(gv.y, gv.x);
  float quad = saturate(0.45 + 0.55 * cos(2.0 * (angp - gwAng) + 0.8));
  float rq = r * (1.0 + 0.030 * sin(2.0 * (angp - gwAng) + 0.9) * smoothstep(0.07, 0.28, r));
  float warp = (0.014 * sin(rq * 27.0 - uTime * 2.6) + 0.007 * sin(rq * 47.0 - uTime * 4.3 + 1.7))
             * smoothstep(0.07, 0.30, r) * exp(-r * 1.5) * mix(0.55, 1.15, sp);

  vec2 bgS = ps * (1.0 + warp);
  vec3 rdB = normalize(fw + (bgS.x * rt + bgS.y * upv) * ECHO_FOV);

  // --- deep space: dust backdrop + fine stars
  vec3 col = spaceBackdrop(rdB) * 0.50;
  col += starfield(rdB) * vec3(0.80, 0.88, 1.00) * 0.56;
  col += eFineStars(rdB) * 0.85;

  // --- authored nebula, weighted toward the right / behind the star
  float n1 = fbm3low(rdB * 2.5 + vec3(1.3, 5.2, 0.4));
  float n2 = fbm3low(rdB * 4.6 - vec3(2.0, 1.2, 4.5));
  float n3 = vnoise3(rdB * 9.3 + vec3(4.2, 0.7, 2.2));
  float cloud = smoothstep(0.44, 0.78, n1 * 0.65 + n2 * 0.35);
  float wisp = smoothstep(0.50, 0.86, n2 * 0.60 + n3 * 0.40);
  vec2 sq = (uv - 0.5) * vec2(aspect, 1.0);
  vec2 nsh = mix(vec2(0.24, 0.10), vec2(0.04, 0.16), portrait);
  vec2 nd = sq - nsh;
  float region = 0.14 + 0.86 * exp(-dot(nd, nd) / (0.36 * 0.36));
  vec3 neb = vec3(0.038, 0.088, 0.215) * cloud * (0.45 + 0.85 * n2);
  neb += vec3(0.082, 0.048, 0.160) * wisp * cloud;
  neb += vec3(0.100, 0.058, 0.028) * wisp * wisp * cloud * 0.42;
  float lane = smoothstep(0.36, 0.62, fbm3low(rdB * 3.2 + vec3(7.1, 1.9, 3.3)));
  neb *= mix(1.0, 0.28, lane);
  col += neb * region * mix(0.9, 1.15, sp);

  // --- distant cloud lit by the magnetic beams, ringed by its own faint light echo
  vec2 lc = mix(vec2(0.40, 0.20), vec2(0.13, 0.15), portrait);
  vec2 ld = ps - lc;
  float lmask = exp(-dot(ld, ld) / (0.16 * 0.16));
  float ln = fbm3low(rdB * 4.2 + vec3(9.1, 2.2, 5.3));
  float ln2 = fbm3low(rdB * 8.0 - vec3(3.0, 6.0, 1.0));
  float clump = smoothstep(0.42, 0.78, ln * 0.70 + ln2 * 0.30) * lmask;
  float warm = smoothstep(0.50, 0.86, ln2 + 0.15 * ln);
  vec3 litCol = mix(vec3(0.11, 0.22, 0.42), vec3(0.30, 0.21, 0.13), warm * 0.50);
  col += litCol * clump * (0.55 + 0.35 * pulse) * mix(0.78, 1.25, sp);

  // partial light-echo arcs curling around the far cloud
  float lr = length(ld);
  float la = atan(ld.y, ld.x);
  float echoArc = eGauss(lr - 0.086, 0.0030) + 0.6 * eGauss(lr - 0.128, 0.0028);
  float arcAng = smoothstep(0.30, 0.85, sin(la + 0.8)) * smoothstep(0.25, 0.75, sin(la * 2.0 - 0.4));
  col += vec3(0.30, 0.45, 0.74) * echoArc * arcAng * 0.34 * (0.55 + 0.5 * pulse) * mix(0.8, 1.15, sp);

  // --- volumetric beams + dipole magnetosphere (sphere-bounded march)
  vec3 beamAcc = vec3(0.0);
  vec3 magAcc = vec3(0.0);
  float bq = dot(ro, rd);
  float cq = dot(ro, ro) - 3.5 * 3.5;
  float disc = bq * bq - cq;
  if (disc > 0.0) {
    float sqd = sqrt(disc);
    float t0 = max(-bq - sqd, 0.0);
    float t1 = -bq + sqd;
    float steps = 8.0;
    if (uQuality > 0.5) steps = 16.0;
    if (uQuality > 0.8) steps = 28.0;
    float dt = (t1 - t0) / steps;
    float jit = hash21(gl_FragCoord.xy + 17.3);
    for (int i = 0; i < 28; i++) {
      if (float(i) >= steps) break;
      float tt = t0 + (float(i) + jit) * dt;
      vec3 p = ro + rd * tt;
      float pr = length(p);
      float bod = dot(p, B);
      float ab = abs(bod);
      vec3 pperp = p - B * bod;
      float rho = length(pperp);

      float coneR = 0.024 + ab * 0.150;
      float cone = exp(-(rho * rho) / (coneR * coneR * 1.15));
      float halo = exp(-(rho * rho) / (coneR * coneR * 8.0));
      float spineW = 0.008 + 0.014 * ab;
      float spine = exp(-(rho * rho) / (spineW * spineW));
      float lenv = exp(-ab / 1.62) * smoothstep(0.06, 0.36, ab) * (1.0 - smoothstep(2.7, 3.5, pr));
      float phi = atan(dot(pperp, be2), dot(pperp, be1));
      float strand = 0.54 + 0.25 * sin(3.0 * phi + ab * 1.8 - uTime * 0.85)
                          + 0.19 * sin(5.0 * phi - ab * 2.4 + uTime * 0.55 + 1.3);
      strand = max(strand, 0.12);
      float knot = 0.82 + 0.18 * sin(ab * 7.0 - uTime * 1.15 + phi * 2.0);
      float dust = vnoise2(vec2(p.x * 1.7 + p.z * 0.9, p.y * 1.6 + p.z * 0.7 - uTime * 0.22));
      float density = lenv * knot * (cone * strand * (0.55 + 0.45 * dust) * 3.1
                            + halo * (0.30 + 0.25 * dust) * 0.42
                            + spine * 1.8);
      vec3 bcol = mix(vec3(0.68, 0.84, 1.00), vec3(0.30, 0.52, 1.00), smoothstep(0.1, 1.7, ab));
      bcol = mix(bcol, vec3(0.48, 0.36, 0.98), 0.45 * smoothstep(1.3, 3.0, ab));
      beamAcc += bcol * density * dt;

      // dipole magnetosphere shells: L = r / sin^2(theta_B)
      float cb = bod / max(pr, 0.0001);
      float s2 = max(1.0 - cb * cb, 0.012);
      float LL = pr / s2;
      float sh = eGauss(LL - 0.55, 0.080) + 0.85 * eGauss(LL - 0.78, 0.100)
               + 0.62 * eGauss(LL - 1.08, 0.130) + 0.42 * eGauss(LL - 1.45, 0.170)
               + 0.28 * eGauss(LL - 1.95, 0.220);
      float mflow = 0.5 + 0.5 * sin(phi * 4.0 + LL * 8.0 - uTime * 1.6);
      float mer = 0.30 + 0.70 * pow(0.5 + 0.5 * cos(phi * 5.0 + 0.6 + 0.25 * sin(uTime * 0.4)), 3.0);
      float msk = smoothstep(0.18, 0.48, pr) * exp(-pr * 0.78) * (1.0 - smoothstep(2.4, 3.4, pr));
      float mag = sh * msk * (0.22 + 0.78 * mflow * mflow) * mer;
      magAcc += vec3(0.34, 0.52, 1.00) * mag * dt;
    }
  }

  float heroFade = 1.0;
  if (portrait < 0.5) {
    heroFade = mix(0.26, 1.0, smoothstep(0.16, 0.43, uv.x));
  }
  float beamPulse = 0.62 + 0.80 * pulse;
  col += (beamAcc * mix(1.00, 1.30, sp) + magAcc * mix(4.5, 5.5, sp)) * beamPulse * heroFade;

  // --- spacetime ripples: fine interference rings + outward echo shells
  float ripEnv = smoothstep(0.045, 0.14, r) * exp(-r * 2.5) * mix(0.55, 1.2, sp) * (0.85 + 0.30 * pulse);
  ripEnv *= 1.0 - smoothstep(0.55, 0.95, r);
  float ph1 = rq * 86.0 - uTime * 5.4;
  float fi1 = pow(0.5 + 0.5 * sin(ph1), 12.0);
  float ph2 = rq * 118.0 - uTime * 8.2 + 1.8 * sin(2.0 * angp + 1.0);
  float fi2 = pow(0.5 + 0.5 * sin(ph2), 18.0);
  vec3 ripCol = vec3(0.36, 0.58, 1.00) * fi1 * 0.36 + vec3(0.52, 0.42, 1.00) * fi2 * 0.17;
  ripCol *= ripEnv * (0.40 + 0.60 * quad);

  float shellSum = 0.0;
  float waveSpeed = mix(0.12, 0.17, sp);
  for (int k = 0; k < 3; k++) {
    float fr = fract(uTime * waveSpeed + float(k) * 0.3333);
    float wr = mix(0.055, 1.05, fr);
    float ww = 0.0035 + 0.0125 * wr;
    float shl = eGauss(rq - wr, ww) + 0.34 * eGauss(rq - wr * 0.955, ww * 0.55);
    shellSum += shl * (1.0 - fr) * smoothstep(0.0, 0.10, fr);
  }
  ripCol += vec3(0.42, 0.66, 1.00) * shellSum * (0.16 + 0.28 * quad) * mix(0.6, 1.15, sp)
          * smoothstep(0.03, 0.10, r) * (0.8 + 0.4 * pulse);
  col += ripCol * heroFade;

  // --- signal dial: tilted world-space instrument ring
  vec3 rn = normalize(vec3(-0.24, 0.64, 0.73));
  vec3 re1 = normalize(cross(vec3(0.0, 1.0, 0.0), rn));
  vec3 re2 = cross(rn, re1);
  float rdn = dot(rd, rn);
  if (rdn < -0.02) {
    float tr = dot(-ro, rn) / rdn;
    if (tr > 0.0 && tr < 40.0) {
      vec3 rp = ro + rd * tr;
      vec2 q = vec2(dot(rp, re1), dot(rp, re2));
      col += eSignalRing(q, tr, sp, pulse) * heroFade;
    }
  }

  // --- the star: white-hot point source, ice corona, diffraction + lens echo
  float pulseGlow = 0.86 + 0.34 * pulse;
  vec3 starCol = vec3(0.0);
  starCol += vec3(1.00, 0.97, 0.90) * (15.0 * eGauss(r, 0.0058));
  starCol += vec3(1.00, 0.91, 0.80) * (3.6 * eGauss(r, 0.014));
  starCol += vec3(0.62, 0.80, 1.00) * (0.95 * eGauss(r, 0.028));
  starCol += vec3(0.32, 0.50, 1.00) * (0.22 * eGauss(r, 0.060));
  starCol += vec3(0.16, 0.27, 0.70) * (0.038 / (1.0 + (r / 0.19) * (r / 0.19)));

  float spikeEnv = (0.85 + 0.45 * pulse) * mix(0.82, 1.10, sp);
  float spk = 0.0;
  spk += eStreak(ps, 0.11, 0.235, 0.0015) * 1.15;
  spk += eStreak(ps, 0.11 + 1.5708, 0.150, 0.0017) * 0.75;
  spk += eStreak(ps, 0.11 + 0.7854, 0.078, 0.0012) * 0.42;
  spk += eStreak(ps, 0.11 - 0.7854, 0.078, 0.0012) * 0.42;
  starCol += vec3(0.62, 0.80, 1.00) * spk * spikeEnv * 0.85;
  starCol += vec3(0.20, 0.36, 0.90) * eStreak(ps, 0.02, 0.38, 0.0010) * 0.55 * spikeEnv;

  float lensRing = eGauss(r - 0.088, 0.0035) + 0.5 * eGauss(r - 0.112, 0.0022);
  starCol += vec3(0.32, 0.50, 1.00) * lensRing * (0.12 + 0.12 * pulse) * (0.6 + 0.4 * cos(angp * 2.0 + 0.6));

  col += starCol * pulseGlow * mix(0.9, 1.15, sp) * mix(0.55, 1.0, heroFade);

  // --- sparse drifting dust motes catching the light
  vec2 dg = ps * 6.0 + vec2(uTime * 0.016, uTime * 0.010);
  vec2 di = floor(dg);
  vec2 df = fract(dg) - 0.5;
  float dh = hash21(di + 12.7);
  if (dh > 0.82) {
    vec2 doff = (vec2(hash21(di + 2.1), hash21(di + 5.7)) - 0.5) * 0.6;
    float dd = length(df - doff);
    float dr = mix(0.02, 0.05, hash21(di + 8.3));
    float mote = exp(-(dd * dd) / (dr * dr)) * (0.60 + 0.40 * sin(uTime * (0.4 + dh) + dh * 40.0));
    col += vec3(0.48, 0.68, 1.00) * mote * 0.08 * heroFade * (0.5 + 0.8 * exp(-r * 1.2));
  }

  col = max(col, vec3(0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;
