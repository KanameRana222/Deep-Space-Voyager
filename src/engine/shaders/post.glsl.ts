// Post-processing shaders for Deep Space Voyager's custom HDR pipeline.
// All scene colour is authored in linear HDR. The final pass applies ACES, grade,
// anisotropic halo, chromatic aberration, vignette and 24fps film grain.

export const FULLSCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const TRANSITION_FRAGMENT = /* glsl */ `
uniform sampler2D tPrev;
uniform sampler2D tCurr;
uniform float uProgress;
uniform float uAspect;
uniform float uTime;
uniform vec3 uTint;
varying vec2 vUv;

float thash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float tnoise(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(thash(i), thash(i + vec2(1.0, 0.0)), f.x),
             mix(thash(i + vec2(0.0, 1.0)), thash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float t = clamp(uProgress, 0.0, 1.0);
  vec2 p = vUv - 0.5;
  float r = length(p * vec2(uAspect, 1.0));
  vec2 dir = normalize(p + vec2(0.00001));
  float pulse = sin(3.14159265 * t);

  // Old scene is drawn toward the centre; new scene settles out of a slight push-in.
  vec2 uvA = 0.5 + p / (1.0 + 0.16 * t);
  vec2 uvB = 0.5 + p * (1.0 + 0.11 * (1.0 - t));
  vec3 a = vec3(0.0);
  vec3 b = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 6; i++) {
    float f = float(i) / 5.0;
    float w = 1.0 - f * 0.72;
    vec2 off = dir * f * 0.035 * t;
    a += texture2D(tPrev, uvA - off).rgb * w;
    b += texture2D(tCurr, uvB + off * 0.55).rgb * w;
    wsum += w;
  }
  a /= wsum;
  b /= wsum;

  // Chromatic pull: each channel arrives at a slightly different rate.
  float ca = 0.006 * pulse;
  vec3 aChroma = vec3(
    texture2D(tPrev, uvA - dir * ca).r,
    texture2D(tPrev, uvA).g,
    texture2D(tPrev, uvA + dir * ca).b
  );
  a = mix(a, aChroma, 0.55);
  vec3 bChroma = vec3(
    texture2D(tCurr, uvB - dir * ca * 0.65).r,
    texture2D(tCurr, uvB).g,
    texture2D(tCurr, uvB + dir * ca * 0.65).b
  );
  b = mix(b, bChroma, 0.45);

  // An organic aperture opens from the singularity outward.
  float n = tnoise(vUv * vec2(uAspect, 1.0) * 7.0 + vec2(uTime * 0.05, 0.0));
  float n2 = tnoise(vUv * vec2(uAspect, 1.0) * 17.0 - uTime * 0.03);
  float reach = t * 1.7 - 0.38 - r * 0.62 + (n - 0.5) * 0.34 + (n2 - 0.5) * 0.08;
  float mask = smoothstep(0.0, 0.62, reach);
  vec3 col = mix(a, b, mask);

  // A thin gravitational wavefront carries the new target's colour.
  float ringR = 0.06 + t * 0.78;
  float ring = exp(-pow((r - ringR) / 0.042, 2.0)) * pulse;
  col += uTint * ring * 0.16;
  col *= 1.0 + 0.10 * pulse;

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

export const BRIGHT_FRAGMENT = /* glsl */ `
uniform sampler2D tScene;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tScene, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
  c += texture2D(tScene, vUv + uTexel * vec2(0.5, -0.5)).rgb;
  c += texture2D(tScene, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
  c += texture2D(tScene, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  c *= 0.25;
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 0.00001);
  float contrib = max(soft, br - uThreshold) / max(br, 0.00001);
  gl_FragColor = vec4(max(c, 0.0) * contrib, 1.0);
}
`;

export const DOWNSAMPLE_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
  c += texture2D(tDiffuse, vUv + uTexel * vec2(0.5, -0.5)).rgb;
  c += texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
  c += texture2D(tDiffuse, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  gl_FragColor = vec4(c * 0.25, 1.0);
}
`;

export const BLUR_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uDirection;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
  c += (texture2D(tDiffuse, vUv + uDirection * 1.384615).rgb +
        texture2D(tDiffuse, vUv - uDirection * 1.384615).rgb) * 0.316216;
  c += (texture2D(tDiffuse, vUv + uDirection * 3.230769).rgb +
        texture2D(tDiffuse, vUv - uDirection * 3.230769).rgb) * 0.070270;
  gl_FragColor = vec4(max(c, 0.0), 1.0);
}
`;

export const FINAL_FRAGMENT = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom0;
uniform sampler2D tBloom1;
uniform vec2 uResolution;
uniform float uTime;
uniform float uAspect;
uniform vec3 uFlareColor;
uniform vec2 uFlarePos;
uniform float uFlareStrength;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uBloom1Strength;
uniform float uFocusZoom;
uniform vec2 uViewOffset;
uniform float uGrain;
uniform float uCA;
uniform float uVignette;
uniform float uDof;
varying vec2 vUv;

float fhash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 acesFilm(vec3 color) {
  // ACES fitted RRT + ODT (Stephen Hill), applied before display gamma.
  const mat3 ACESInput = mat3(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777
  );
  const mat3 ACESOutput = mat3(
     1.60475, -0.10208, -0.00327,
    -0.53108,  1.10813, -0.07276,
    -0.07367, -0.00605,  1.07602
  );
  color = ACESInput * color;
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  color = a / b;
  color = ACESOutput * color;
  return clamp(color, 0.0, 1.0);
}
float lensGhost(vec2 p, vec2 centre, float radius, float soft) {
  float d = length(p - centre);
  return smoothstep(radius + soft, radius - soft * 0.2, d) * smoothstep(radius - soft, radius - soft * 0.2, d);
}
void main() {
  vec2 p = vUv - 0.5;
  // A small optical dolly keeps the subject clear of the dossier panel.
  vec2 cuv = p / uFocusZoom + 0.5 + uViewOffset;
  vec2 dir = p;

  // Subtle lateral chromatic aberration, stronger toward the frame edge.
  float caR = (0.00055 + dot(p, p) * 0.0030) * uCA;
  vec3 scene;
  scene.r = texture2D(tScene, cuv + dir * caR).r;
  scene.g = texture2D(tScene, cuv).g;
  scene.b = texture2D(tScene, cuv - dir * caR).b;

  // Approximate depth of field: the subject stays crisp while the outer field
  // softens gently toward the lens edge (peripheral defocus, not a depth buffer).
  float fieldEdge = smoothstep(0.32, 0.95, length(p * vec2(uAspect * 0.72, 1.0)));
  if (uDof > 0.001 && fieldEdge > 0.002) {
    vec2 dOff = vec2(0.0034 * uAspect, 0.0024) * uDof * (0.35 + fieldEdge * 0.65);
    vec3 softScene =
      texture2D(tScene, cuv + vec2(dOff.x, dOff.y)).rgb +
      texture2D(tScene, cuv + vec2(-dOff.x, dOff.y)).rgb +
      texture2D(tScene, cuv + vec2(dOff.x, -dOff.y)).rgb +
      texture2D(tScene, cuv + vec2(-dOff.x, -dOff.y)).rgb;
    scene = mix(scene, softScene * 0.25, fieldEdge * 0.5);
  }

  vec3 bloom = texture2D(tBloom0, cuv).rgb * uBloomStrength;
  bloom += texture2D(tBloom1, cuv).rgb * uBloom1Strength;

  vec3 col = scene + bloom;

  // Anamorphic lens flare + faint ghost train (serves the backlit sources).
  vec2 aspectP = p * vec2(uAspect, 1.0);
  vec2 fpos = (uFlarePos - 0.5) * vec2(uAspect, 1.0);
  vec2 d = aspectP - fpos;
  float streak = exp(-abs(d.y) * 230.0) * exp(-abs(d.x) * 2.6);
  float streakSoft = exp(-abs(d.y) * 72.0) * exp(-abs(d.x) * 6.0) * 0.35;
  vec2 mirrored = -fpos;
  vec2 gv = aspectP - mirrored;
  float ghost1 = exp(-pow((length(gv) - 0.12) / 0.014, 2.0)) * 0.045;
  float ghost2 = exp(-pow((length(gv - normalize(mirrored + vec2(0.001, 0.01)) * 0.22) - 0.055) / 0.020, 2.0)) * 0.028;
  float halo = 0.065 / (1.0 + dot(d, d) * 620.0);
  vec3 flare = uFlareColor * ((streak + streakSoft) * 0.42 + ghost1 + ghost2 + halo) * uFlareStrength;
  col += max(flare, 0.0);

  // Exposure + filmic shoulder.
  col *= uExposure;
  col = acesFilm(col);

  // Display transform, restrained split-tone and saturation.
  col = pow(col, vec3(1.0 / 2.2));
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, 1.055);
  col = mix(col, col * vec3(0.965, 1.005, 1.035), (1.0 - smoothstep(0.0, 0.65, luma)) * 0.20);
  col = mix(col, col * vec3(1.025, 1.005, 0.968), smoothstep(0.55, 1.0, luma) * 0.22);
  col = clamp((col - 0.5) * 1.035 + 0.5, 0.0, 1.0);

  // Lens vignette.
  float vr = length(p * vec2(uAspect * 0.78, 1.0));
  float vig = smoothstep(0.38, 0.98, vr);
  col *= 1.0 - vig * uVignette;

  // 24fps film grain, applied in display space.
  float gt = floor(uTime * 24.0);
  float gr = fhash(gl_FragCoord.xy + vec2(gt * 17.13, gt * 7.71));
  float gr2 = fhash(gl_FragCoord.xy * 0.5 + vec2(gt * 3.17, 13.3));
  col += (gr * 0.65 + gr2 * 0.35 - 0.5) * uGrain * (0.65 + 0.35 * (1.0 - luma));

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
