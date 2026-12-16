// World-space Schwarzschild lensing for flight-mode OMEGA.
// Runs after the scene RenderPass, before bloom/final tone-map. For every pixel
// the camera ray is bent in the black hole's gravitational field; escaping rays
// sample the real flight scene in the bent direction, disk crossings add the
// Doppler/redshifted accretion emission in a world-fixed disk plane. Because the
// ray origin, BH position, disk basis and camera basis are all world-space, the
// object has real parallax and occlusion from every angle (no billboard).

uniform sampler2D tDiffuse;
uniform samplerCube uSkyCube;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uTanHalf;
uniform vec3 uBH;
uniform float uRs;
uniform vec3 uDiskU;
uniform vec3 uDiskV;
uniform vec3 uDiskN;
uniform float uLensGain;
varying vec2 vUv;

float fbm3s(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise2(p);
    p = p * 2.07 + vec2(13.7, 4.1);
    a *= 0.5;
  }
  return s * 1.42;
}

vec3 diskRamp(float t) {
  vec3 c = mix(vec3(1.00, 0.945, 0.83), vec3(1.00, 0.82, 0.52), smoothstep(0.00, 0.22, t));
  c = mix(c, vec3(1.00, 0.58, 0.22), smoothstep(0.22, 0.48, t));
  c = mix(c, vec3(0.84, 0.28, 0.085), smoothstep(0.48, 0.70, t));
  c = mix(c, vec3(0.42, 0.105, 0.045), smoothstep(0.70, 0.90, t));
  c = mix(c, vec3(0.15, 0.042, 0.032), smoothstep(0.90, 1.00, t));
  return c;
}

void addDiskHit(vec3 p, float r, vec3 fwdRay, inout vec3 acc, inout float trans) {
  float phi = atan(p.z, p.x);
  float lr = log(max(r, 0.8));
  float flow = 0.32 + 0.68 * uMotion;
  float tt = uTime * flow;

  float spin = tt * 1.55 * pow(max(r, 1.2), -1.5);
  float ang = phi - spin;
  // Seam-free cylindrical noise. The old code fed the scalar atan() angle into
  // value noise; its ±PI branch cut showed up as a straight cut across the
  // accretion disk. Integer harmonics on the unit circle are continuous over
  // a full turn: no branch cut, no seam.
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

  vec2 fq = c9 * 1.15 + vec2(lr * 2.6, lr * 5.4) + vec2(n1 * 1.4 + 0.7, 0.0);
  float fil = fbm3s(fq);
  float streak = smoothstep(0.42, 0.82, 1.0 - abs(2.0 * fil - 1.0));
  streak *= streak;
  streak *= 0.55 + 0.45 * vnoise2(c17 * 1.2 + vec2(lr * 5.2 + 4.2, n1 * 1.7 + 0.8));

  float inner = smoothstep(2.35, 3.20, r);
  float outer = 1.0 - smoothstep(5.6, 13.0, r);
  float prof = inner * outer * pow(2.9 / r, 1.78);

  float plung = smoothstep(1.55, 2.0, r) * (1.0 - smoothstep(2.2, 2.95, r));
  float plW = smoothstep(0.30, 0.80, n1 * 0.55 + n3 * 0.50);
  float outerLane = smoothstep(5.2, 8.6, r) * (1.0 - smoothstep(10.0, 14.2, r));
  float outerWisp = smoothstep(0.38, 0.82, n1 * 0.6 + n3 * 0.55) * (0.35 + 0.65 * thread);

  float temp = pow(clamp((r - 2.55) / 11.4, 0.0, 1.0), 0.60);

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

  float coolMask = smoothstep(6.0, 12.5, r) * smoothstep(0.55, 0.20, n1 * 0.7 + n3 * 0.45);
  vec3 cool = vec3(0.13, 0.38, 0.64);

  float dens = prof * (0.10 + 0.92 * wisp + 0.50 * thread + 1.35 * streak);
  vec3 emit = dc * dens * boost * 0.68;
  emit += cool * outerLane * outerWisp * (0.18 + 0.62 * thread + 0.5 * streak) * 0.23 * (0.55 + 0.45 * boost);
  emit += cool * prof * coolMask * (0.35 + 0.65 * thread) * 0.22 * (0.5 + 0.5 * boost);
  emit += diskRamp(0.82) * plung * (0.0 + 0.30 * plW * plW) * 0.022 * (0.55 + 0.75 * g);

  float glint = pow(vnoise2(c29 * 1.25 + vec2(lr * 7.0 + 3.1, 8.7)), 22.0);
  emit += vec3(1.0, 0.74, 0.44) * glint * smoothstep(8.5, 12.0, r) * outer * 2.4;

  float alpha = prof * (0.30 + 0.55 * wisp + 0.25 * thread + 0.45 * streak) * 1.45;
  alpha = clamp(alpha, 0.0, 0.94) + plung * 0.015 * plW;
  alpha = clamp(alpha, 0.0, 0.96);

  acc += trans * emit;
  trans *= 1.0 - alpha;
}

// Sample the already-rendered flight scene along a world-space direction.
// Inside the camera frame this is the real rendered sky/planets/star; beyond
// the frame, fall back to clamped edge sky or a procedural star field.
vec3 sampleBackdrop(vec3 d) {
  vec3 res;
  float z = dot(d, uCamFwd);
  if (z > 0.02) {
    vec2 ndc = vec2(dot(d, uCamRight), dot(d, uCamUp)) / (z * uTanHalf);
    ndc.x /= uAspect;
    vec2 uv2 = ndc * 0.5 + 0.5;
    if (uv2.x > 0.002 && uv2.x < 0.998 && uv2.y > 0.002 && uv2.y < 0.998) {
      res = texture2D(tDiffuse, uv2).rgb;
    } else {
      // Bent rays can leave the camera frame; sample the real flight sky cube
      // (rendered from the same sky shader) so no clamped rectangular patch appears.
      res = textureCube(uSkyCube, normalize(d)).rgb;
    }
  } else {
    res = textureCube(uSkyCube, normalize(d)).rgb;
  }
  return res;
}

void main() {
  vec3 orig = texture2D(tDiffuse, clamp(vUv, 0.001, 0.999)).rgb;
  vec3 rd = normalize(
    uCamFwd
    + uCamRight * ((vUv.x * 2.0 - 1.0) * uTanHalf * uAspect)
    + uCamUp * ((vUv.y * 2.0 - 1.0) * uTanHalf)
  );
  vec3 rel = uBH - uCamPos;
  float D = length(rel);
  if (D < 0.01) { gl_FragColor = vec4(orig, 1.0); return; }
  float r0 = D / uRs;
  float bn = length(cross(rel, rd)) / uRs;
  float gain = uLensGain;

  // ── FAR: analytic weak-field lensing for the whole frame; no billboard LOD ──
  if (r0 > 55.0) {
    vec3 perp = rel - rd * dot(rel, rd);
    float plen = max(length(perp), 1e-4);
    float alpha = min(0.85, 2.0 / max(bn, 0.7));
    vec3 bent = normalize(rd + perp / plen * alpha);
    vec3 lensed = sampleBackdrop(bent);
    float shadow = 1.0 - smoothstep(2.40, 2.68, bn);
    lensed *= (1.0 - shadow);
    float br = bn / 2.598;
    float ring = exp(-pow((br - 1.004) / 0.055, 2.0));
    float halo = exp(-max(br - 1.0, 0.0) * 2.4);
    vec3 add = vec3(1.0, 0.86, 0.68) * ring * 0.88
             + vec3(1.0, 0.56, 0.30) * halo * 0.10 * (1.0 - shadow);
    gl_FragColor = vec4(max((lensed + add) * gain, vec3(0.0)), 1.0);
    return;
  }

  // ── NEAR: full Schwarzschild null-geodesic integration in the camera/BH plane ──
  vec3 camRel = -rel / uRs;
  vec3 e1 = camRel / r0;
  float vd = dot(rd, e1);
  vec3 vt = rd - e1 * vd;
  float vtl = max(length(vt), 1e-4);
  vec3 e2 = vt / vtl;
  float uCur = 1.0 / r0;
  float wCur = -vd / (r0 * vtl);
  float cph = 1.0;
  float sph = 0.0;
  vec3 prevPos = camRel;
  float prevY = dot(prevPos, uDiskN);

  float tq = uQuality;
  int iSteps = tq > 0.8 ? 72 : (tq > 0.45 ? 48 : 30);
  float minDphi = mix(0.17, 0.085, smoothstep(0.28, 1.0, tq));
  float farDphi = 0.14;

  vec3 diskCol = vec3(0.0);
  float trans = 1.0;
  int escaped = 0;
  vec3 escDir = rd;
  int hits = 0;

  for (int i = 0; i < 72; i++) {
    if (i >= iSteps) break;
    float r = 1.0 / max(uCur, 1e-4);
    float dphi = minDphi + farDphi * smoothstep(2.0, 9.0, r);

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

    if (un < 0.02) {
      escDir = normalize(tanDir * un - radDir * wn);
      escaped = 1;
      break;
    }
    if (un >= 1.0) { escaped = 0; break; }

    vec3 posN = radDir / un;
    float rN = 1.0 / un;
    float hh = dot(posN, uDiskN);

    // thin volumetric glow hugging the disk plane
    if (abs(hh) < 1.4 && rN < 19.0 && rN > 2.9) {
      float ds = length(posN - prevPos);
      float hprof = exp(-hh * hh * 3.6);
      float rprof = smoothstep(2.9, 3.7, rN) * (1.0 - smoothstep(6.5, 15.0, rN)) * pow(2.9 / rN, 1.3);
      vec3 hc = mix(vec3(1.0, 0.60, 0.28), vec3(0.50, 0.28, 0.38), smoothstep(4.0, 11.0, rN));
      diskCol += trans * hc * (hprof * rprof * ds * 0.008);
    }

    if (prevY * hh < 0.0 && hits < 4) {
      float tc = prevY / (prevY - hh);
      vec3 posC = mix(prevPos, posN, tc);
      vec3 pl = vec3(dot(posC, uDiskU), 0.0, dot(posC, uDiskV));
      float rc = length(pl.xz);
      if (rc > 1.45 && rc < 15.5) {
        vec3 travel = normalize(posN - prevPos);
        vec3 fwdL = normalize(vec3(dot(travel, uDiskU), 0.0, dot(travel, uDiskV)));
        addDiskHit(pl, rc, fwdL, diskCol, trans);
        hits += 1;
      }
    }

    prevPos = posN;
    prevY = hh;
    uCur = un;
    wCur = wn;
    cph = ncp;
    sph = nsp;
  }

  vec3 bg = vec3(0.0);
  if (escaped == 1) bg = sampleBackdrop(escDir);
  vec3 outCol = bg * trans + diskCol;

  // photon ring reinforcement on the critical impact parameter
  float br = bn / 2.598;
  // Deep, clean event-horizon shadow: image-order disk crossings inside the
  // critical curve stay visible only as the photon ring at its edge.
  float shadowCore = 1.0 - smoothstep(0.955, 1.015, br);
  outCol *= 1.0 - shadowCore * 0.992;
  float ring = exp(-pow((br - 1.004) / 0.016, 2.0));
  outCol += vec3(1.0, 0.88, 0.70) * ring * 0.42;
  outCol += vec3(1.0, 0.62, 0.32) * exp(-max(br - 1.0, 0.0) * 7.5) * smoothstep(1.0, 1.055, br) * 0.05;

  gl_FragColor = vec4(max(outCol * gain, vec3(0.0)), 1.0);
}
