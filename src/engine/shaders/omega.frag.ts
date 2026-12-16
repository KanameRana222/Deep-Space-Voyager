import { COMMON_HEADER } from './common.glsl.ts';

// ============================================================================
// OMEGA — THE UNWRITTEN LAW
// A flagship supermassive black hole: Schwarzschild null geodesics integrated in
// their orbital plane (u'' + u = 1.5 r_s u^2), a thin volumetric accretion disk with
// Doppler beaming + gravitational redshift, the lensed top/bottom images and photon
// ring that fall out of the bending, and a "law field" — the procedural equation
// atlas welded onto a warped, spiralling coordinate frame that winds into the horizon.
// HDR linear output. No tone mapping here: the engine's ACES + bloom pipeline follows.
// ============================================================================

export const omegaFragment = /* glsl */ `${COMMON_HEADER}

// ---------- keyframe easing: 5 evenly spaced cinematic beats ----------
float kf5(float s, float a, float b, float c, float d, float e) {
  float v = mix(a, b, smoothstep(0.0, 0.35, s));
  v = mix(v, c, smoothstep(0.35, 0.65, s));
  v = mix(v, d, smoothstep(0.65, 0.86, s));
  v = mix(v, e, smoothstep(0.86, 1.0, s));
  return v;
}

// cheaper 3-octave value fbm for the per-crossing turbulence layers
float fbm3s(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise2(p);
    p = p * 2.07 + vec2(13.7, 4.1);
    a *= 0.5;
  }
  return s * 1.42;
}

// ---------- accretion-disk colour ramp: white-gold core → amber → ember red ----------
vec3 diskRamp(float t) {
  vec3 c = mix(vec3(1.00, 0.945, 0.83), vec3(1.00, 0.82, 0.52), smoothstep(0.00, 0.22, t));
  c = mix(c, vec3(1.00, 0.58, 0.22), smoothstep(0.22, 0.48, t));
  c = mix(c, vec3(0.84, 0.28, 0.085), smoothstep(0.48, 0.70, t));
  c = mix(c, vec3(0.42, 0.105, 0.045), smoothstep(0.70, 0.90, t));
  c = mix(c, vec3(0.15, 0.042, 0.032), smoothstep(0.90, 1.00, t));
  return c;
}

// ---------- deep-space nebula: a dusty galactic band that the hole lenses into arcs ----------
vec3 deepField(vec3 rd) {
  vec3 n = normalize(rd);
  float band = exp(-pow(dot(n, normalize(vec3(0.24, 0.84, 0.48))), 2.0) * 5.0);
  float band2 = exp(-pow(dot(n, normalize(vec3(-0.58, 0.42, 0.70))), 2.0) * 12.0);
  float w1 = fbm3low(n * 2.35 + vec3(1.7, 0.3, 4.9));
  float w2 = fbm3low(n * 4.7 + vec3(5.1, 2.2, 1.3));
  float cloud = smoothstep(0.26, 0.78, w1 * 0.74 + w2 * 0.36);
  vec3 c = vec3(0.018, 0.046, 0.110) * cloud * (0.45 + 1.55 * band);
  c += vec3(0.080, 0.038, 0.020) * smoothstep(0.36, 0.78, w2 * 0.60 + w1 * 0.35) * (0.30 + band * 1.15 + band2 * 0.55);
  c += vec3(0.006, 0.010, 0.020) * (0.35 + 0.65 * w1);
  return c * 1.18;
}

// ---------- one disk crossing: turbulent emissive sheet, Doppler + gravitational shift ----------
void addDiskHit(vec3 p, float r, vec3 fwdRay, inout vec3 acc, inout float trans) {
  float phi = atan(p.z, p.x);
  float lr = log(max(r, 0.8));
  float flow = 0.32 + 0.68 * uMotion;
  float tt = uTime * flow;

  // Keplerian shear — inner orbits wrap faster than the outer flow
  float spin = tt * 1.55 * pow(max(r, 1.2), -1.5);
  float ang = phi - spin;
  // Seam-free cylindrical noise (integer harmonics on the unit circle). The old
  // scalar-atan noise had a ±PI branch cut that could cut the disk along a line.
  vec2 c3 = vec2(cos(ang * 3.0), sin(ang * 3.0));
  vec2 c5 = vec2(cos(ang * 5.0), sin(ang * 5.0));
  vec2 c9 = vec2(cos(ang * 9.0), sin(ang * 9.0));
  vec2 c17 = vec2(cos(ang * 17.0), sin(ang * 17.0));
  vec2 c29 = vec2(cos(ang * 29.0), sin(ang * 29.0));

  float n1 = fbm2(c5 * 1.25 + vec2(lr * 1.6, 2.3));
  float n2 = vnoise2(c9 * 1.18 + vec2(lr * 3.8 + n1 * 2.6 + 1.7, 5.3 - tt * 0.22));
  float n3 = vnoise2(c3 * 1.12 + vec2(lr * 2.1 + 7.9 + n1 * 1.4, 1.2));

  float wake = n1 * 0.62 + n2 * 0.26 + n3 * 0.24;
  float wisp = smoothstep(0.33, 0.74, wake);
  float ridge = 1.0 - abs(2.0 * (n2 * 0.55 + n1 * 0.45) - 1.0);
  float thread = smoothstep(0.62, 0.96, ridge);
  thread *= thread;

  // long sheared filaments that trail the Keplerian flow
  vec2 fq = c9 * 1.15 + vec2(lr * 2.6, lr * 5.4) + vec2(n1 * 1.4 + 0.7, 0.0);
  float fil = fbm3s(fq);
  float streak = smoothstep(0.42, 0.82, 1.0 - abs(2.0 * fil - 1.0));
  streak *= streak;
  streak *= 0.55 + 0.45 * vnoise2(c17 * 1.2 + vec2(lr * 5.2 + 4.2, n1 * 1.7 + 0.8));

  // radial structure — hot inner edge, tightening into dark, wispy outer lanes
  float inner = smoothstep(2.35, 3.20, r);
  float outer = 1.0 - smoothstep(5.6, 13.0, r);
  float prof = inner * outer * pow(2.9 / r, 1.78);

  // wispy plunging stream inside the ISCO, mostly visible in the close-up
  float plung = smoothstep(1.55, 2.0, r) * (1.0 - smoothstep(2.2, 2.95, r));
  float plW = smoothstep(0.30, 0.80, n1 * 0.55 + n3 * 0.50);
  float outerLane = smoothstep(5.2, 8.6, r) * (1.0 - smoothstep(10.0, 14.2, r));
  float outerWisp = smoothstep(0.38, 0.82, n1 * 0.6 + n3 * 0.55) * (0.35 + 0.65 * thread);

  float temp = pow(clamp((r - 2.55) / 11.4, 0.0, 1.0), 0.60);

  // special-relativistic Doppler beaming (Keplerian flow) + gravitational redshift
  vec3 vdir = vec3(p.z, 0.0, -p.x) / max(r, 1e-3);
  float beta = min(sqrt(0.5 / max(r - 1.0, 0.42)), 0.72);
  float gam = inversesqrt(1.0 - beta * beta);
  float dop = 1.0 / max(gam * (1.0 + beta * dot(vdir, fwdRay)), 0.18);
  float grav = sqrt(max(1.0 - 1.0 / r, 0.02));
  float g = dop * grav;
  float boost = pow(clamp(g, 0.22, 1.75), 2.15);

  float tshift = clamp(temp + (1.0 - g) * 0.46 - 0.14 * streak * (1.0 - temp), 0.0, 1.0);
  vec3 dc = diskRamp(tshift);
  dc = mix(dc, vec3(1.0, 0.95, 0.86), smoothstep(1.02, 1.5, g) * 0.5);

  // cold cyan lanes threading the outer disk
  float coolMask = smoothstep(6.0, 12.5, r) * smoothstep(0.55, 0.20, n1 * 0.7 + n3 * 0.45);
  vec3 cool = vec3(0.13, 0.38, 0.64);

  float dens = prof * (0.10 + 0.92 * wisp + 0.50 * thread + 1.35 * streak);
  vec3 emit = dc * dens * boost * 0.68;
  emit += cool * outerLane * outerWisp * (0.18 + 0.62 * thread + 0.5 * streak) * 0.23 * (0.55 + 0.45 * boost);
  emit += cool * prof * coolMask * (0.35 + 0.65 * thread) * 0.22 * (0.5 + 0.5 * boost);
  emit += diskRamp(0.82) * plung * (0.0 + 0.30 * plW * plW) * 0.022 * (0.55 + 0.75 * g);

  // sparse cold dust glints in the outer flow
  float glint = pow(vnoise2(c29 * 1.25 + vec2(lr * 7.0 + 3.1, 8.7)), 22.0);
  emit += vec3(1.0, 0.74, 0.44) * glint * smoothstep(8.5, 12.0, r) * outer * 2.4;

  float alpha = prof * (0.30 + 0.55 * wisp + 0.25 * thread + 0.45 * streak) * 1.45;
  alpha = clamp(alpha, 0.0, 0.94) + plung * 0.015 * plW;
  alpha = clamp(alpha, 0.0, 0.96);

  acc += trans * emit;
  trans *= 1.0 - alpha;
}

// ---------- the law field: equation atlas + coordinate grid on a warped polar frame ----------
vec3 lawField(vec2 q, float qShadow, float s, float bend, float leftFade, float trans) {
  float tiltY = mix(0.74, 0.54, smoothstep(0.05, 0.90, s));
  vec2 e = vec2(q.x, q.y / tiltY);
  float fr = length(e);
  float rq = fr / qShadow;
  if (rq < 1.0 || rq > 4.95) return vec3(0.0);

  float th = atan(e.y, e.x);
  float bendK = clamp(bend, 0.0, 2.8);

  // frame dragging: the rulings wind as they fall toward the horizon
  float warp = 0.92 * log(max(rq, 1.0001)) + 1.05 * exp(-1.15 * (rq - 1.0)) + bendK * 0.30;
  warp += uTime * (0.022 + 0.036 * smoothstep(0.3, 1.0, s)) * (0.35 + 0.65 * uMotion);
  float ang = th + warp;

  float rq0 = 1.04;
  float bw = 0.30;
  float bf = (rq - rq0) / bw;
  float band = floor(bf);
  if (band > 11.0) return vec3(0.0);
  float bb = fract(bf);

  float outerBand = mix(9.0, 3.2, smoothstep(0.12, 0.72, s));
  float bandFade = 1.0 - smoothstep(outerBand - 2.2, outerBand, band);
  float vis = mix(0.32, 0.92, smoothstep(0.0, 0.58, s));
  vis *= mix(1.0, 0.5, smoothstep(0.0, 3.0, band));   // inner lanes surface first

  float row = mod(band, 8.0);
  float vTex = 1.0 - (row + 0.07 + 0.86 * bb) / 8.0;
  float rep = max(1.0, floor(1.52 * (rq0 + (band + 0.5) * bw) + 0.5));
  float uTex = ang / TAU * rep + band * 0.137;
  vec4 tx = texture2D(uLawTex, vec2(uTex, vTex));
  float ink = tx.a * (0.5 + 0.5 * max(tx.r, max(tx.g, tx.b)));

  float warm = smoothstep(2.3, 1.15, rq);
  vec3 tint = mix(vec3(0.66, 0.84, 1.0), vec3(1.0, 0.87, 0.68), warm * 0.9);
  tint = mix(tint, vec3(1.0, 0.74, 0.44), 0.30 * smoothstep(0.65, 1.0, s) * warm);

  vec3 col = tint * ink * (0.62 * vis * bandFade);

  // coordinate grid welded to the same warped polar frame
  float border = abs(fract(bf + 0.5) - 0.5) * bw * qShadow;
  float ringLine = 1.0 - smoothstep(0.0, 0.0036, border);
  float midD = abs(fract(bf) - 0.5) * bw * qShadow;
  float fineRing = 1.0 - smoothstep(0.0, 0.0022, midD);

  float spokes = 36.0;
  float sd = abs(fract(ang / TAU * spokes + 0.5) - 0.5) * (TAU * fr / spokes);
  float spokeLine = 1.0 - smoothstep(0.0, 0.0024, sd);

  float grid = ringLine * 0.55 + fineRing * 0.22 + spokeLine * 0.26 * smoothstep(1.06, 1.50, rq);

  // dashed orbit arcs, only in the wide establishing shot
  float orbit = 0.0;
  for (int k = 0; k < 3; k++) {
    float rr = 4.15 + float(k) * 1.05;
    float dd = abs(rq - rr);
    float dash = smoothstep(0.22, 0.30, abs(fract(ang / TAU * (20.0 + float(k) * 6.0)) - 0.5));
    orbit += (1.0 - smoothstep(0.0, 0.007, dd)) * dash;
  }
  grid += orbit * (1.0 - smoothstep(0.05, 0.35, s)) * 0.8;

  vec3 gcol = mix(vec3(0.36, 0.64, 1.0), vec3(1.0, 0.78, 0.50), 0.35 * warm);
  col += gcol * grid * (vis * 0.52 * bandFade);

  float edge = smoothstep(1.0, 1.12, rq) * (1.0 - smoothstep(4.0, 4.95, rq));
  return col * edge * leftFade * mix(0.12, 1.0, trans);
}

void main() {
  vec2 suv = gl_FragCoord.xy / uResolution.xy;
  float aspect = uAspect;
  float s = clamp(uStory, 0.0, 1.0);
  float tq = uQuality;
  float port = 1.0 - smoothstep(0.70, 1.10, aspect);
  float tt = uTime;

  // ---------- cinematic camera: wide → push-in → inclined detail → horizon ----------
  float az = kf5(s, -0.46, -0.10, 0.42, 0.66, 0.82) + 0.045 * sin(tt * 0.041) + uMouse.x * 0.032 * (0.35 + 0.65 * uMotion);
  float elD = kf5(s, 18.0, 21.0, 10.5, 7.6, 6.4) + uMouse.y * 0.85;
  float el = radians(elD);
  float distL = kf5(s, 21.5, 14.5, 10.6, 8.4, 6.8);
  float dist = distL * mix(1.0, mix(1.27, 1.66, smoothstep(0.55, 1.0, s)), port);
  float focal = mix(2.05, 1.60, port);
  float roll = kf5(s, 0.0, 0.015, -0.040, -0.055, -0.030) + uMouse.x * 0.004;

  vec3 camPos = dist * vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az));
  vec3 fwd = -camPos / dist;
  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, fwd);
  float cr = cos(roll), sr = sin(roll);
  vec3 rightR = right * cr + up * sr;
  vec3 upR = up * cr - right * sr;
  right = rightR;
  up = upR;

  // subject placement: landscape (60%, 48% from top) / portrait (50%, 42% from top)
  vec2 target = mix(vec2(0.600, 0.520), vec2(0.500, 0.580), port);
  target += uMouse * vec2(0.010, -0.007) * (1.0 - 0.4 * port);
  vec2 q = (suv - target) * vec2(aspect, 1.0) * 2.0;
  vec3 rd = normalize(fwd * focal + right * q.x + up * q.y);

  // ---------- geodesic setup (units: r_s = 1) ----------
  float r0 = dist;
  vec3 e1 = camPos / r0;
  float vd = dot(rd, e1);
  vec3 vt = rd - e1 * vd;
  float vtl = max(length(vt), 1e-4);
  vec3 e2 = vt / vtl;
  float uCur = 1.0 / r0;
  float wCur = -vd / (r0 * vtl);
  float cph = 1.0;
  float sph = 0.0;
  vec3 prevPos = camPos;
  float prevY = camPos.y;

  int iSteps = tq > 0.8 ? 96 : (tq > 0.45 ? 64 : 40);
  float minDphi = mix(0.14, 0.075, smoothstep(0.28, 1.0, tq));
  float farDphi = 0.14;

  vec3 diskCol = vec3(0.0);
  float trans = 1.0;
  int escaped = 0;
  vec3 escDir = rd;
  int hits = 0;

  for (int i = 0; i < 96; i++) {
    if (i >= iSteps) break;
    float r = 1.0 / max(uCur, 1e-4);
    float dphi = minDphi + farDphi * smoothstep(2.0, 9.0, r);

    // RK4 on the orbital-plane equation u'' = 1.5 u^2 - u   (r_s = 1)
    float k1u = wCur;
    float k1w = 1.5 * uCur * uCur - uCur;
    float uu = uCur + 0.5 * dphi * k1u;
    float ww = wCur + 0.5 * dphi * k1w;
    float k2u = ww;
    float k2w = 1.5 * uu * uu - uu;
    uu = uCur + 0.5 * dphi * k2u;
    ww = wCur + 0.5 * dphi * k2w;
    float k3u = ww;
    float k3w = 1.5 * uu * uu - uu;
    uu = uCur + dphi * k3u;
    ww = wCur + dphi * k3w;
    float k4u = ww;
    float k4w = 1.5 * uu * uu - uu;
    float un = uCur + dphi * (k1u + 2.0 * k2u + 2.0 * k3u + k4u) / 6.0;
    float wn = wCur + dphi * (k1w + 2.0 * k2w + 2.0 * k3w + k4w) / 6.0;

    float cd = 1.0 - 0.5 * dphi * dphi;
    float sd = dphi * (1.0 - dphi * dphi / 6.0);
    float ncp = cph * cd - sph * sd;
    float nsp = sph * cd + cph * sd;
    vec3 radDir = e1 * ncp + e2 * nsp;
    vec3 tanDir = e2 * ncp - e1 * nsp;

    // escaped to infinity: the asymptotic tangent is the lensed sky direction
    if (un < 0.02) {
      escDir = normalize(tanDir * un - radDir * wn);
      escaped = 1;
      break;
    }
    if (un >= 1.0) { escaped = 0; break; }

    vec3 posN = radDir / un;
    float rN = 1.0 / un;

    // thin volumetric halo hugging the disk plane
    float hAbs = abs(posN.y);
    if (hAbs < 1.4 && rN < 19.0 && rN > 2.9) {
      float ds = length(posN - prevPos);
      float hprof = exp(-hAbs * hAbs * 3.6);
      float rprof = smoothstep(2.9, 3.7, rN) * (1.0 - smoothstep(6.5, 15.0, rN)) * pow(2.9 / rN, 1.3);
      vec3 hc = mix(vec3(1.0, 0.60, 0.28), vec3(0.50, 0.28, 0.38), smoothstep(4.0, 11.0, rN));
      diskCol += trans * hc * (hprof * rprof * ds * 0.016);
    }

    // equatorial plane crossing → analytic disk evaluation (gives both lensed images)
    if (prevY * posN.y < 0.0 && hits < 4) {
      float tc = prevY / (prevY - posN.y);
      vec3 posC = mix(prevPos, posN, tc);
      float rc = length(posC.xz);
      if (rc > 1.45 && rc < 15.5) {
        vec3 travel = normalize(posN - prevPos);
        addDiskHit(posC, rc, travel, diskCol, trans);
        hits += 1;
      }
    }

    prevPos = posN;
    prevY = posN.y;
    uCur = un;
    wCur = wn;
    cph = ncp;
    sph = nsp;
  }

  float bend = acos(clamp(dot(rd, escDir), -1.0, 1.0));

  // ---------- lensed sky ----------
  vec3 bg = vec3(0.0);
  if (escaped == 1) {
    bg = deepField(escDir) * 0.80 + starfield(escDir) * 0.85;
  }

  // ---------- analytical shadow scale (matches the integrated critical curve) ----------
  float sinA = clamp(2.598 * sqrt(max(1.0 - 1.0 / dist, 0.05)) / dist, 0.0, 0.98);
  float qTh = tan(asin(sinA)) * focal;
  float qShadow = qTh * (1.018 + 0.078 * qTh + 0.030 * (1.0 - smoothstep(0.30, 1.0, tq)));

  // soft left-side clearance for the headline column
  float compFade = mix(1.0, mix(0.10, 1.0, smoothstep(0.22, 0.52, suv.x)), 1.0 - 0.88 * port);
  // ---------- law field ----------
  vec3 field = lawField(q, qShadow, s, bend, compFade, trans);
  field *= float(escaped);

  vec3 col = bg * trans + diskCol * compFade + field;

  // ---------- photon ring: analytic reinforcement of the critical curve ----------
  float qr = length(q);
  float rqC = qr / max(qShadow, 1e-4);
  float app = 0.5 - 0.5 * q.x / max(qr, 1e-4);
  float occ = pow(clamp(trans, 0.0, 1.0), 1.6);
  float sw = mix(0.021, 0.010, smoothstep(0.2, 1.0, s));
  float thin = exp(-pow((rqC - 1.004) / sw, 2.0));
  float rHalo = exp(-max(rqC - 1.0, 0.0) * 7.5) * smoothstep(1.0, 1.05, rqC);
  float ringBoost = mix(0.55, 1.45, app);
  col += (vec3(1.0, 0.88, 0.70) * thin * ringBoost * 0.60
        + vec3(1.0, 0.62, 0.32) * rHalo * 0.050 * (0.55 + 0.55 * app)) * occ * compFade;

  // faint atmospheric warmth outside the shadow
  float atmo = exp(-max(rqC - 1.0, 0.0) * 2.4) * smoothstep(1.0, 1.06, rqC) * 0.012;
  col += vec3(1.0, 0.58, 0.30) * atmo * (0.7 + 0.5 * app) * occ * compFade;

  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;
