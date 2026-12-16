// ─────────────────────────────────────────────────────────────────────────────
// flight/worldGlsl.ts — 第一人称飞行模式：三维程序化星球 / 大气 / 星环 / 星空 / 恒星 / 吸积盘 GLSL
//
// 约定（与 worldShaders.ts 的 uniform 绑定一一对应）：
//   · 全部为 GLSL ES 1.00 子集（varying / attribute / gl_FragColor），不写 #version / precision；
//     Three r170 的 ShaderMaterial 会自动注入，WebGL2 下自动做 GLSL3 兼容包装。
//   · 不依赖任何扩展、不使用 textureLod / dFdx 等；Three 自动注入的内置矩阵 / cameraPosition 除外。
//   · 所有颜色输出是 HDR 线性色（可以 >1）；峰值留给太阳高光、熔岩裂缝、恒星和星点。
//   · uTime：秒。uSunDir：世界空间单位向量，方向为「天体 → 太阳」，由引擎每帧写入。
//   · 纹素用物体局部坐标（vObj）采样 3D 噪声：网格自转时纹素跟随球体转动。
//   · 预算：大多数星球约 2–3 次 5-octave fbm 等价；所有循环界为常量。
// ─────────────────────────────────────────────────────────────────────────────

/** 公共 3D 噪声库（无 sin 哈希，比 fract(sin()) 更稳、更快）。 */
export const FW_NOISE = /* glsl */ `
#define FW_PI 3.141592653589793
#define FW_TAU 6.283185307179586

float fwHash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float fwHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float fwHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
vec3 fwHash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float fwNoise3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = fwHash31(i);
  float n100 = fwHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = fwHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = fwHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = fwHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = fwHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = fwHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = fwHash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

// 归一化 fbm：mean≈0.5，值域约 0..1；每层换轴 + 平移，避免网格感。
float fwFbm2(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 2; i++) {
    s += a * fwNoise3(p);
    p = p.yzx * 2.03 + vec3(11.3, 7.1, 3.7);
    a *= 0.5;
  }
  return s / 0.75;
}
float fwFbm3(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) {
    s += a * fwNoise3(p);
    p = p.yzx * 2.03 + vec3(11.3, 7.1, 3.7);
    a *= 0.5;
  }
  return s / 0.875;
}
float fwFbm4(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * fwNoise3(p);
    p = p.yzx * 2.03 + vec3(11.3, 7.1, 3.7);
    a *= 0.5;
  }
  return s / 0.9375;
}
float fwFbm5(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * fwNoise3(p);
    p = p.yzx * 2.03 + vec3(11.3, 7.1, 3.7);
    a *= 0.5;
  }
  return s / 0.96875;
}
// 山脊噪声：0..~0.9，尖锐脊线。
float fwRidge3(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) {
    float n = 1.0 - abs(fwNoise3(p) * 2.0 - 1.0);
    s += a * n * n;
    p = p.yzx * 2.07 + vec3(13.1, 4.3, 8.7);
    a *= 0.5;
  }
  return s / 0.875;
}

// 8-邻格撞击坑场：返回 (坑底深度, 坑缘亮度)，两层叠加调用两次。
// 每个格子里按概率放一个带随机半径的坑；2×2×2 邻域覆盖到边界，无需 27 格。
vec2 fwCraters(vec3 p, float seed) {
  vec3 ip = floor(p);
  vec3 fp = fract(p);
  vec2 acc = vec2(0.0);
  for (int z = 0; z < 2; z++) {
    for (int y = 0; y < 2; y++) {
      for (int x = 0; x < 2; x++) {
        vec3 o = vec3(float(x), float(y), float(z));
        vec3 c = ip + o;
        float pick = fwHash31(c * 1.17 + seed * 2.71 + 11.3);
        if (pick < 0.26) continue;
        vec3 rnd = fwHash33(c * 1.13 + seed);
        vec3 center = o + 0.26 + 0.48 * rnd;
        float rad = 0.10 + 0.20 * fwHash31(c * 1.7 + seed + 4.1);
        float d = length(fp - center);
        float bowl = 1.0 - smoothstep(rad * 0.12, rad, d);
        float rim = exp(-pow((d - rad * 1.02) / (rad * 0.26), 2.0));
        float w = 0.55 + 0.45 * fwHash31(c + 7.7);
        acc += vec2(bowl, rim) * w;
      }
    }
  }
  return min(acc, vec2(1.6));
}
`;

// ───────────────────────────── 行星 ─────────────────────────────
// 顶点：传局部坐标（纹素）、世界位置/法线（光照）、局部太阳/视线（云影/晶面）。
export const FW_PLANET_VERT = /* glsl */ `
uniform vec3 uSunDir;
varying vec3 vObj;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalSun;
varying vec3 vLocalView;

void main() {
  vObj = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  mat3 m = mat3(modelMatrix);
  vec3 sunW = normalize(uSunDir);
  vec3 viewW = normalize(cameraPosition - wp.xyz);
  // 世界 → 局部（均匀缩放下正确；用列向量点积避免 transpose()，保持 ES1 兼容）
  vLocalSun = normalize(vec3(dot(m[0], sunW), dot(m[1], sunW), dot(m[2], sunW)));
  vLocalView = normalize(vec3(dot(m[0], viewW), dot(m[1], viewW), dot(m[2], viewW)));
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// 片元：顶部 #define FW_KIND 由 createPlanetMaterial 注入（0 gas / 1 ocean / 2 lava / 3 ice /
// 4 desert / 5 garden / 6 metal / 7 crystal / 8 moon / 9 rock）。用预处理器只编译对应分支。
export const FW_PLANET_FRAG = /* glsl */ `
#define FW_KIND __FW_KIND__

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
uniform float uAtmoStrength;

varying vec3 vObj;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalSun;
varying vec3 vLocalView;

__FW_NOISE__

struct FwSurf {
  vec3 albedo;
  vec3 emissive;
  vec3 specTint;
  vec3 specNormal;
  float spec;
  float wrap;
  float water;
  float atmo;
};

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 obj = normalize(vObj);
  float ndl = dot(N, L);
  float ndv = clamp(dot(N, V), 0.0, 1.0);

  FwSurf s;
  s.albedo = uColorA;
  s.emissive = vec3(0.0);
  s.specTint = vec3(1.0);
  s.specNormal = N;
  s.spec = 0.2;
  s.wrap = 0.06;
  s.water = 0.0;
  s.atmo = 0.5;

#if FW_KIND == 0
  // ── gas：域扭曲纬向条带 + 急流 + 两个风暴涡旋 + 柔和晨昏线 ──
  {
    float lat = asin(clamp(obj.y, -1.0, 1.0));
    float lon = atan(obj.z, obj.x);
    vec3 off = vec3(uSeed * 0.173, uSeed * 0.219, uSeed * 0.131);
    float w1 = fwFbm3(obj * 1.65 + off + 2.0);
    float w2 = fwFbm3(obj * 2.45 + off * 1.7 + 7.0);

    // 两个椭圆风暴：lon/lat 平面内做螺旋
    float dlon1 = atan(sin(lon + 0.9), cos(lon + 0.9)) * cos(lat);
    float dx1 = dlon1 / 0.50;
    float dy1 = (lat - 0.26) / 0.17;
    float d1 = length(vec2(dx1, dy1));
    float storm1 = exp(-d1 * d1 * 2.0);
    float sw1 = atan(dy1, dx1);
    float spiral1 = 0.5 + 0.5 * sin(sw1 * 2.0 + d1 * 7.0 - uTime * 0.22);
    float dlon2 = atan(sin(lon - 1.9), cos(lon - 1.9)) * cos(lat);
    float dx2 = dlon2 / 0.30;
    float dy2 = (lat + 0.42) / 0.12;
    float d2 = length(vec2(dx2, dy2));
    float storm2 = exp(-d2 * d2 * 2.0);
    float sw2 = atan(dy2, dx2);
    float spiral2 = 0.5 + 0.5 * sin(sw2 * 2.0 + d2 * 8.0 + uTime * 0.18 + 2.0);

    // 纬向相位 + 域扭曲 + 急流
    float bandPhase = lat * 15.5 + (w1 - 0.5) * 5.2 + (w2 - 0.5) * 2.0
                    + sin(lat * 7.0 + w1 * 6.0) * 0.9
                    + storm1 * 2.2 * sin(sw1 + d1 * 5.0)
                    + storm2 * 2.0 * sin(sw2 + d2 * 6.0);
    float band = 0.5 + 0.5 * sin(bandPhase);
    float bandFine = 0.5 + 0.5 * sin(lat * 43.0 + w2 * 8.0 + 1.7);
    float jet = exp(-pow(lat / 0.22, 2.0));
    band = mix(band, smoothstep(0.25, 0.8, band), 0.35 + 0.35 * jet);

    float turb = fwFbm4(vec3(obj.x * 3.4 + w1 * 1.2, obj.y * 9.5 + w2 * 2.0, obj.z * 3.4 + off.z) + 4.0);
    float fine = fwNoise3(vec3(obj.x * 12.0, obj.y * 30.0, obj.z * 12.0) + off + w1 * 2.0);

    vec3 c = mix(uColorA, uColorB, smoothstep(0.15, 0.85, band));
    c = mix(c, uColorC, smoothstep(0.42, 0.78, turb) * 0.55 + jet * 0.10);
    c *= 0.70 + 0.46 * bandFine * (0.55 + 0.45 * fine) + 0.22 * turb;

    vec3 stormCol = mix(uColorC * 1.15, uColorB * 1.1, 0.25);
    c = mix(c, stormCol * (0.62 + 0.55 * spiral1), storm1 * 0.92);
    c = mix(c, stormCol * 0.92 * (0.65 + 0.40 * spiral2), storm2 * 0.85);
    float eye1 = smoothstep(0.22, 0.0, d1);
    c = mix(c, uColorB * 0.45, eye1 * 0.55);

    s.albedo = c;
    s.spec = 0.22;
    s.specTint = mix(vec3(1.0), uColorC, 0.35);
    s.specNormal = normalize(N + 0.04 * vec3(turb - 0.5, fine - 0.5, w1 - 0.5));
    s.wrap = 0.26;
    s.atmo = 0.72;
  }
#endif

#if FW_KIND == 1 || FW_KIND == 5
  // ── ocean / garden：5-oct 大陆 + 浅滩/深海 + fbm 云带 + 云影 + 海面波光 + 夜侧荧光/灯火 ──
  {
    vec3 off = vec3(uSeed * 0.217, uSeed * 0.077, uSeed * 0.151);
    vec3 p = obj;
    float h = fwFbm5(p * 1.95 + off * 1.7 + vec3(3.2, 1.1, 5.7));
    float seaLevel = (FW_KIND == 5) ? 0.512 : 0.535;
    float land = h - seaLevel;
    float landMask = smoothstep(0.0, 0.012, land);
    float elev = smoothstep(0.0, 0.14, land);
    float depth = smoothstep(0.0, 0.12, -land);

    vec3 shallow = mix(uColorA, uColorC, 0.5) * 1.25 + vec3(0.008, 0.04, 0.045);
    vec3 deepSea = uColorA * 0.50;
    vec3 seaCol = mix(shallow, deepSea, depth);
    seaCol *= 0.86 + 0.28 * fwNoise3(p * 17.0 + off);

    float ridge = fwNoise3(p * 5.4 + off + 2.0);
    ridge = 1.0 - abs(ridge * 2.0 - 1.0);
    vec3 landCol = mix(uColorB * 0.40, uColorB * 1.22 + vec3(0.04, 0.035, 0.02), elev);
    landCol *= 0.68 + 0.55 * ridge;
#if FW_KIND == 5
    float veg = smoothstep(0.42, 0.72, fwNoise3(p * 6.7 + off + 6.0));
    landCol = mix(landCol, landCol * vec3(0.74, 0.94, 0.62) + vec3(0.02, 0.035, 0.008), veg * 0.6);
#endif
    vec3 albedo = mix(seaCol, landCol, landMask);

    // 极冠
    float cap = smoothstep(0.82, 0.95, abs(p.y) + (h - 0.5) * 0.40);
    albedo = mix(albedo, mix(vec3(0.70, 0.77, 0.84), uColorC, 0.22), cap * 0.78);

    // 云带：fbm4；覆盖率由 uCloud 控制（0=稀薄，1=浓密）
    vec3 cq = p * 2.6 + off + vec3(uTime * 0.0045, 0.0, uTime * 0.0022);
    float cn = fwFbm4(cq);
    float cover = mix(0.66, 0.39, clamp(uCloud, 0.0, 1.0));
    float cloudMask = smoothstep(cover, cover + 0.15, cn);
    cloudMask *= 0.74 + 0.26 * (0.5 + 0.5 * sin(p.y * 11.0 + cn * 4.0));
    // 云影：向太阳方向偏移一次低阶采样
    float csn = fwFbm2(cq + vLocalSun * 0.13);
    float shadow = smoothstep(cover + 0.02, cover + 0.17, csn);
    albedo *= 1.0 - shadow * 0.45;
    vec3 cloudCol = (vec3(0.72, 0.76, 0.82) * 0.55 + uColorC * 1.5) * (0.78 + 0.34 * cn);
    cloudMask *= 0.92;
    s.albedo = mix(albedo, cloudCol, cloudMask);
    s.water = (1.0 - landMask) * (1.0 - cloudMask);
    s.spec = ((FW_KIND == 5) ? 3.4 : 4.4) * (0.12 + 0.88 * s.water);
    s.specTint = vec3(1.0, 0.94, 0.82);
    s.wrap = 0.13;
    s.atmo = 1.0;

    // 海面波光：扰动高光法线（只用 2 次单阶噪声）
    vec2 wn = vec2(fwNoise3(p * 43.0 + off), fwNoise3(p * 43.0 + off + 17.0)) - 0.5;
    vec3 wn3 = vec3(wn.x, wn.y, wn.x * wn.y * 2.0 - 0.25);
    s.specNormal = normalize(N + wn3 * 0.30 * s.water);

    float nightM = 1.0 - smoothstep(-0.16, 0.14, ndl);
#if FW_KIND == 1
    // 夜侧生物荧光：近岸浅海 + 缓慢脉动
    float bioN = fwNoise3(vec3(p.x * 3.6 + sin(uTime * 0.11) * 0.3, p.y * 3.6, p.z * 3.6) + off + 5.0);
    float bio = smoothstep(0.56, 0.78, bioN);
    float shore = 1.0 - smoothstep(0.0, 0.085, depth);
    float bioMask = (1.0 - landMask) * (0.18 + 0.82 * shore) * (1.0 - cloudMask);
    float pulse = 0.62 + 0.38 * sin(uTime * 0.85 + h * 46.0);
    s.emissive += vec3(0.04, 0.92, 0.80) * bio * bioMask * pulse * nightM * (0.35 + 0.55 * uEmissive) * 0.42;
    // 极光：高纬帷幕
    float auLat = smoothstep(0.70, 0.92, abs(p.y));
    float au = fwNoise3(vec3(p.x * 4.0, p.y * 9.0, p.z * 4.0) + off + 2.0);
    float curtain = 0.5 + 0.5 * sin(atan(p.z, p.x) * 5.0 + au * 6.0 + uTime * 0.22);
    curtain = pow(curtain, 3.0) * (0.35 + 0.65 * au);
    vec3 auCol = mix(vec3(0.08, 0.85, 0.55), vec3(0.22, 0.42, 1.0), smoothstep(0.72, 0.95, abs(p.y)));
    s.emissive += auCol * auLat * curtain * nightM * (0.22 + 0.42 * uEmissive) * 0.62;
#endif
#if FW_KIND == 5
    // 夜侧城市灯火：沿大陆的稀疏暖光
    float cl = fwNoise3(p * 82.0 + off);
    float city = smoothstep(0.80, 0.93, cl) * landMask * (0.35 + 0.65 * elev) * (1.0 - cloudMask);
    s.emissive += vec3(1.0, 0.62, 0.28) * city * nightM * (0.45 + 0.5 * uEmissive) * 0.75;
#endif
  }
#endif

#if FW_KIND == 2
  // ── lava：暗玄武岩壳 + 发光裂缝（夜侧自发光）+ 熔岩湖 + 冷却板块 ──
  {
    vec3 off = vec3(uSeed * 0.171, uSeed * 0.233, uSeed * 0.119);
    vec3 p = obj * 2.2 + off;
    float plate = fwFbm3(p * 1.25 + 1.0);
    float n1 = abs(fwFbm4(p * 1.7 + plate * 2.2 + 3.0) * 2.0 - 1.0);
    float crack = 1.0 - smoothstep(0.004, 0.040, n1);
    float hair = 1.0 - smoothstep(0.0, 0.022, abs(fwNoise3(p * 9.0 + plate * 3.0) * 2.0 - 1.0));
    float lakeN = fwFbm3(p * 0.85 + 17.0);
    float lake = smoothstep(0.66, 0.77, lakeN + 0.025 * sin(uTime * 0.3 + p.x * 2.0));
    float cooled = smoothstep(0.55, 0.72, plate);

    vec3 crust = mix(uColorA * 0.85, uColorA * 2.10 + uColorC * 0.10, smoothstep(0.28, 0.72, plate));
    crust *= 0.78 + 0.42 * fwNoise3(p * 7.0 + 4.0);
    crust = mix(crust, uColorC * 0.55, cooled * 0.35);
    vec3 albedo = mix(crust, vec3(0.04, 0.016, 0.010), lake * 0.9);

    float pulse = 0.85 + 0.15 * sin(uTime * 0.7 + plate * 18.0);
    float heat = clamp(crack * 0.95 + hair * 0.28 + lake * 0.90, 0.0, 1.2);
    vec3 hot = mix(vec3(0.70, 0.07, 0.010), uColorB * 1.7 + vec3(0.20, 0.03, 0.0), smoothstep(0.05, 0.58, heat));
    hot = mix(hot, vec3(2.4, 1.25, 0.40), smoothstep(0.62, 1.05, heat));
    float flow = fwNoise3(vec3(p.x * 3.0, p.y * 3.0 + uTime * 0.22, p.z * 3.0));
    vec3 lakeCol = mix(vec3(0.7, 0.12, 0.015), vec3(2.2, 0.9, 0.2), smoothstep(0.3, 0.8, flow + lakeN * 0.3));
    vec3 em = hot * (crack * 1.9 + hair * 0.5) + lakeCol * lake * (0.45 + 0.42 * flow) * 1.35;
    em += vec3(1.0, 0.20, 0.035) * (crack * 0.07 + lake * 0.08);
    s.emissive = em * uEmissive * pulse;
    s.albedo = albedo;
    s.spec = 0.34;
    s.specTint = vec3(1.0, 0.72, 0.5);
    s.specNormal = normalize(N + 0.05 * vec3(flow - 0.5, plate - 0.5, lakeN - 0.5));
    s.wrap = 0.06;
    s.atmo = 0.7;
  }
#endif

#if FW_KIND == 3
  // ── ice：雪原/蓝冰 + 冰裂纹 + 极冠 + 冰晶闪点 ──
  {
    vec3 off = vec3(uSeed * 0.193, uSeed * 0.057, uSeed * 0.229);
    vec3 p = obj * 1.45 + off;
    float base = fwFbm4(p * 1.75 + 2.0);
    float blue = fwFbm3(p * 2.7 + 9.0);
    float ridge = fwRidge3(p * 3.1 + 3.0);
    float cracks = smoothstep(0.72, 0.94, ridge);
    float fineCrack = 1.0 - smoothstep(0.0, 0.03, abs(fwNoise3(p * 8.5 + 4.0) * 2.0 - 1.0));
    vec3 snow = mix(uColorA, vec3(0.86, 0.90, 0.95), 0.25) * (0.80 + 0.42 * base);
    vec3 blueIce = mix(uColorB * 0.55, uColorB * 1.25, smoothstep(0.3, 0.7, blue));
    vec3 albedo = mix(snow, blueIce, smoothstep(0.38, 0.68, blue + (0.5 - base) * 0.35));
    albedo = mix(albedo, uColorC * 0.9, cracks * 0.55);
    albedo = mix(albedo, vec3(0.015, 0.035, 0.06), fineCrack * 0.6);
    float cap = smoothstep(0.70, 0.90, abs(obj.y) + (base - 0.5) * 0.45);
    albedo = mix(albedo, vec3(0.88, 0.92, 0.96) * (0.78 + 0.35 * base), cap * 0.78);
    float sp = fwNoise3(p * 55.0 + 3.0);
    albedo *= 0.92 + 0.25 * sp;
    s.albedo = albedo;
    s.spec = 2.2 + 2.4 * smoothstep(0.80, 0.95, sp);
    s.specTint = vec3(0.85, 0.95, 1.0);
    s.specNormal = normalize(N + 0.05 * vec3(sp - 0.5, blue - 0.5, base - 0.5));
    s.wrap = 0.15;
    s.atmo = 0.55;
  }
#endif

#if FW_KIND == 4
  // ── desert：赭红沙丘 + 风蚀脊 + 岩脊/盐壳 ──
  {
    vec3 off = vec3(uSeed * 0.137, uSeed * 0.271, uSeed * 0.103);
    vec3 p = obj;
    float w1 = fwFbm3(p * 1.9 + off + 3.0);
    float w2 = fwFbm3(p * 3.6 + off * 1.6 + 8.0);
    float dunePhase = (p.x * 0.72 + p.z * 0.55 + p.y * 0.22) * 18.0 + w1 * 7.0 + w2 * 2.2
                    + sin(p.y * 6.0 + w1 * 3.0) * 1.4;
    float dune = 0.5 + 0.5 * sin(dunePhase);
    float rock = smoothstep(0.60, 0.74, fwFbm3(p * 4.6 + off + 11.0));
    float erosion = fwNoise3(p * 11.0 + w1 * 3.0);
    vec3 albedo = mix(uColorA * 0.62, uColorB * 1.15, smoothstep(0.12, 0.82, dune * 0.65 + w2 * 0.45));
    albedo *= 0.80 + 0.30 * erosion;
    albedo = mix(albedo, uColorC * 0.72, rock * 0.72);
    albedo = mix(albedo, vec3(0.72, 0.66, 0.58), smoothstep(0.84, 0.95, abs(obj.y) + (w1 - 0.5) * 0.3) * 0.55);
    // 风蚀细脊：拉长的高频条带
    float windRidge = 0.5 + 0.5 * sin((p.x * 0.35 + p.y * 0.8 + p.z * 0.2) * 62.0 + w2 * 11.0 + w1 * 4.0);
    albedo *= 0.86 + 0.22 * windRidge;
    s.albedo = albedo;
    s.spec = 0.28;
    s.specTint = vec3(1.0, 0.82, 0.62);
    s.specNormal = normalize(N + 0.06 * vec3(windRidge - 0.5, w1 - 0.5, w2 - 0.5));
    s.wrap = 0.09;
    s.atmo = 0.35;
  }
#endif

#if FW_KIND == 6
  // ── metal：暗铁/金属条带 + 氧化锈斑 + 陨坑 ──
  {
    vec3 off = vec3(uSeed * 0.157, uSeed * 0.283, uSeed * 0.199);
    vec3 p = obj * 2.0 + off;
    float w = fwFbm3(p * 1.35 + 2.0);
    float bands = 0.5 + 0.5 * sin(p.y * 8.5 + w * 8.0 + p.x * 2.5);
    float grooves = 0.5 + 0.5 * sin(p.y * 44.0 + w * 11.0 + p.x * 5.0);
    float streak = fwFbm4(vec3(p.x * 2.2, p.y * 13.0 + w * 2.0, p.z * 2.2) + 3.0);
    float rust = smoothstep(0.55, 0.72, fwFbm3(p * 2.9 + 14.0));
    vec2 cr = fwCraters(obj * 3.3 + off * 0.4, 2.7);
    vec2 cr2 = fwCraters(obj * 7.2 + off * 0.7 + 4.0, 8.1);
    vec3 metal = mix(uColorA * 0.46, uColorB * 0.62, smoothstep(0.28, 0.86, bands * 0.55 + streak * 0.55));
    metal = mix(metal, uColorC * 1.0, rust * 0.62);
    metal *= (0.64 + 0.55 * streak) * (0.76 + 0.42 * grooves);
    metal *= 1.0 - 0.46 * cr.x - 0.24 * cr2.x + 0.42 * cr.y + 0.22 * cr2.y;
    s.albedo = max(metal, vec3(0.012));
    s.spec = 4.6;
    s.specTint = mix(vec3(1.0), uColorB, 0.55);
    s.specNormal = normalize(N + 0.11 * vec3(streak - 0.45, grooves - 0.5, rust - 0.5));
    s.wrap = 0.04;
    s.atmo = 0.15;
  }
#endif

#if FW_KIND == 7
  // ── crystal：8 邻格 Voronoi 晶面 + 发光裂纹 + 视角闪点 ──
  {
    vec3 off = vec3(uSeed * 0.13, uSeed * 0.29, uSeed * 0.07);
    vec3 q = obj * 2.7 + off;
    q = vec3(q.x * 0.85, q.y * 1.35, q.z * 0.85); // 拉长晶柱
    vec3 ip = floor(q);
    vec3 fp = fract(q);
    float best = 10.0;
    float second = 10.0;
    vec3 bc = vec3(0.0);
    vec3 bid = vec3(0.0);
    for (int z = 0; z < 2; z++) {
      for (int y = 0; y < 2; y++) {
        for (int x = 0; x < 2; x++) {
          vec3 o = vec3(float(x), float(y), float(z));
          vec3 c = ip + o;
          vec3 rnd = fwHash33(c * 1.31 + off);
          vec3 center = o + 0.18 + 0.64 * rnd;
          float d = length(fp - center);
          if (d < best) { second = best; best = d; bc = center; bid = rnd; }
          else if (d < second) { second = d; }
        }
      }
    }
    vec3 fn = normalize(fp - bc + vec3(1e-4));
    vec3 lsun = normalize(vLocalSun);
    vec3 lview = normalize(vLocalView);
    float facet = dot(fn, lsun);
    float fview = dot(fn, lview);
    float facetDay = smoothstep(-0.35, 0.65, facet);
    float edge = 1.0 - smoothstep(0.0, 0.055, second - best);
    float sparkN = fwNoise3(q * 13.0 + vec3(0.0, uTime * 0.3, 0.0));
    float sparkle = smoothstep(0.72, 0.92, sparkN) * smoothstep(0.2, 0.8, fview);

    vec3 baseCol = mix(uColorA * 0.55, uColorB * 0.95, bid.x);
    baseCol = mix(baseCol, uColorC, bid.y * 0.35);
    baseCol *= 0.55 + 1.0 * facetDay;
    // 裂纹/闪点用偏亮的蓝紫光色：look.colorC 可能在数据里是深色（如 vitrea 的 #2d1c58）
    vec3 glowCol = mix(uColorC, uColorB, 0.55) + uColorC * 0.4;
    baseCol = mix(baseCol, glowCol * 1.15, edge * 0.40);
    s.albedo = baseCol;
    float glowPulse = 0.55 + 0.45 * sin(uTime * 0.9 + bid.z * 20.0);
    s.emissive = glowCol * (edge * 0.72 + sparkle * 1.0) * uEmissive * glowPulse;
    s.spec = 3.0;
    s.specTint = mix(uColorB, vec3(1.0), 0.5);
    s.wrap = 0.10;
    s.atmo = 0.55;
  }
#endif

#if FW_KIND == 8
  // ── moon：灰褐月壤 + 暗海 + 两级陨坑 + 细粉颗粒 + 溅射纹 ──
  {
    vec3 off = vec3(uSeed * 0.187, uSeed * 0.113, uSeed * 0.241);
    vec3 p = obj * 2.0 + off;
    float base = fwFbm5(p * 1.5 + 3.0);
    float maria = smoothstep(0.40, 0.60, fwFbm3(p * 0.85 + 9.0));
    vec2 cr = fwCraters(obj * 3.6 + off * 0.5, 1.9);
    vec2 cr2 = fwCraters(obj * 7.8 + off * 0.8 + 5.0, 6.4);
    vec3 albedo = mix(uColorA, uColorB, maria * 0.85 + 0.15 * base);
    albedo *= 0.76 + 0.42 * base;
    albedo *= 1.0 - 0.42 * cr.x - 0.22 * cr2.x + 0.34 * cr.y + 0.16 * cr2.y;
    float dust = fwHash31(floor(obj * 190.0));
    albedo *= 0.86 + 0.30 * dust;
    float rayN = fwNoise3(vec3(obj.x * 3.0, obj.y * 14.0, obj.z * 3.0) + 4.0);
    float rays = smoothstep(0.62, 0.85, rayN) * smoothstep(0.55, 0.9, cr.y + 0.25);
    albedo = mix(albedo, uColorC, rays * 0.35);
    s.albedo = max(albedo, vec3(0.012));
    s.spec = 0.16;
    s.wrap = 0.035;
    s.atmo = 0.25;
    // 年轻熔岩/炽热溅射物：uEmissive 高时（如 cinder 0.82）可见，普通卫星默认 0 → 无
    s.emissive = uColorC * (cr.y * 0.40 + rays * 0.85) * uEmissive * 0.55;
  }
#endif

#if FW_KIND == 9
  // ── rock：通用岩质：fbm 地形 + 层理 + 山脊 + 撞击坑 ──
  {
    vec3 off = vec3(uSeed * 0.149, uSeed * 0.263, uSeed * 0.097);
    vec3 p = obj * 1.75 + off;
    float base = fwFbm5(p * 1.6 + 2.0);
    float strata = fwFbm3(vec3(p.x * 1.5, p.y * 5.2, p.z * 1.5) + base * 1.8 + 6.0);
    float rid = fwRidge3(p * 3.1 + 7.0);
    vec2 cr = fwCraters(obj * 4.2 + off * 0.6, 3.6);
    vec3 albedo = mix(uColorA, uColorB, smoothstep(0.24, 0.78, base * 0.65 + strata * 0.45));
    albedo *= 0.72 + 0.50 * rid;
    albedo = mix(albedo, uColorC, smoothstep(0.58, 0.82, strata) * 0.30);
    albedo *= 1.0 - 0.32 * cr.x + 0.26 * cr.y;
    albedo *= 0.86 + 0.26 * fwNoise3(obj * 36.0);
    s.albedo = max(albedo, vec3(0.012));
    s.spec = 0.20;
    s.wrap = 0.045;
    s.atmo = 0.28;
  }
#endif

  // ── 统一光照：HDR 线性输出。昼侧太阳漫反射 + 晨昏软过渡 + 高光 + 大气 rim + 夜侧极弱天光 ──
  float rough = clamp(uRoughness, 0.0, 1.0);
  float gloss = mix(9.0, 420.0, pow(1.0 - rough, 2.0));
  float term = smoothstep(-s.wrap, s.wrap + 0.34, ndl);
  float diff = max(ndl, 0.0);
  vec3 sunCol = vec3(1.0, 0.965, 0.90);
  float albMax = max(s.albedo.r, max(s.albedo.g, s.albedo.b));
  vec3 alb = s.albedo / (1.0 + 0.52 * albMax); // 高反照率软压缩：雪/云/白巨星不至于整球爆白
  vec3 ambCol = vec3(0.011, 0.014, 0.024) + uAtmoColor * (0.05 * s.atmo);
  vec3 col = alb * (sunCol * (0.045 + 1.04 * diff) * term + ambCol) + s.emissive;

  // 高光（Blinn-Phong）：窄峰给太阳镜面，宽项给柔和光泽
  vec3 H = normalize(L + V);
  float ndh = max(dot(s.specNormal, H), 0.0);
  float spec = pow(ndh, gloss) * s.spec;
  spec += pow(ndh, gloss * 0.08) * s.spec * 0.018;
  spec *= smoothstep(-0.02, 0.10, ndl);
  col += s.specTint * sunCol * spec;

  // 大气 rim（材质内）：fresnel + 昼侧/晨昏暖边
  float fres = pow(1.0 - ndv, 3.0);
  float sunGlow = smoothstep(-0.32, 0.30, ndl);
  float atmoK = s.atmo * uAtmoStrength;
  col += uAtmoColor * (fres * atmoK * (0.10 + 0.95 * sunGlow) * 0.62);
  float tw = exp(-pow((ndl - 0.03) / 0.20, 2.0));
  col += vec3(1.0, 0.48, 0.22) * (pow(1.0 - ndv, 4.0) * atmoK * tw * 0.32);

  gl_FragColor = vec4(min(col, vec3(14.0)), 1.0);
}
`;

// ───────────────────────────── 大气壳 ─────────────────────────────
// 给 scale≈1.04 的球壳使用：透明加色、BackSide、depthWrite=false；用屏幕空间「视线到行星中心距离」
// 求大气光深，因此不依赖球壳法线，FrontSide 覆盖也可以（有极薄盘面 veil）。
export const FW_ATMOSPHERE_VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vCenter;
varying float vShellR;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vShellR = length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const FW_ATMOSPHERE_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uColor;
uniform float uStrength;
uniform float uPlanetRadius; // 行星半径 / 壳半径（scale=1.04 → 0.96154）

varying vec3 vWorldPos;
varying vec3 vCenter;
varying float vShellR;

void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 oc = vCenter - vWorldPos;
  // 视线到行星中心的（以壳半径归一化的）垂距 b：b>rp 是盘外晕，b<rp 是盘面（仅 FrontSide 可见）
  float b = length(cross(oc, V)) / max(vShellR, 1e-4);
  float rp = uPlanetRadius;
  float t = clamp((b - rp) / max(1.0 - rp, 1e-4), 0.0, 1.0);
  float halo = pow(1.0 - t, 3.0) * smoothstep(1.0, 0.90, b);
  float inner = (b < rp) ? exp(-(rp - b) / 0.055) : 1.0;
  float phi = halo * inner;
  // 若 root 改用 FrontSide，盘面上只会有一层极薄的大气纱，不遮行星
  float veil = (b < rp) ? 0.055 * exp(-(rp - b) / 0.35) : 0.0;

  vec3 n = normalize(vWorldPos - vCenter);
  vec3 L = normalize(uSunDir);
  float sd = dot(n, L);
  float day = smoothstep(-0.38, 0.30, sd);
  float tw = exp(-pow((sd - 0.02) / 0.26, 2.0));
  float fwd = pow(clamp(dot(-V, L), 0.0, 1.0), 5.0); // 逆光前向散射
  vec3 col = uColor * (0.12 + 0.88 * day + 0.55 * fwd * day);
  col = mix(col, mix(uColor, vec3(1.0, 0.42, 0.16), 0.70) * 1.30, tw * 0.60);
  col += uColor * (0.06 * (1.0 - day)); // 夜侧极弱气辉
  float shimmer = 0.93 + 0.07 * sin(uTime * 0.35 + sd * 8.0);
  vec3 outc = col * (phi * 0.80 + veil) * uStrength * shimmer;
  // 加色混合：alpha 传 1（Three 的 AdditiveBlending 为 SrcAlpha, One）
  gl_FragColor = vec4(min(outc, vec3(6.0)), 1.0);
}
`;


// ───────────────────────────── 星环 ─────────────────────────────
// RingGeometry(inner*R, outer*R, 160, 8)，本地 XY 平面，r=length(position.xy)。
// ring mesh 必须放在行星中心（原点），并添加了绕赤道的旋转；uPlanetRadius 需设为 R（构造时乘的半径）。
export const FW_RING_VERT = /* glsl */ `
varying vec2 vLocal;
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
}
`;

export const FW_RING_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uInner;
uniform float uOuter;
uniform float uPlanetRadius; // 世界单位 R；用于径向归一化 & 行星投影阴影
uniform float uOpacity;
uniform float uSeed;

varying vec2 vLocal;
varying vec3 vWorldPos;
varying vec3 vCenter;
varying vec3 vRingN;

__FW_NOISE__

void main() {
  float r = length(vLocal);
  float rp = r / max(uPlanetRadius, 1e-4);            // 以行星半径为单位
  float span = max(uOuter - uInner, 1e-4);
  float t = (rp - uInner) / span;
  if (t < -0.02 || t > 1.02) discard;
  t = clamp(t, 0.0, 1.0);
  vec2 dir = vLocal / max(r, 1e-5);
  vec3 off = vec3(uSeed * 0.173, uSeed * 0.219, uSeed * 0.131);

  // 多层径向密度波（细密环纹）
  float waves = 0.5 + 0.5 * sin(t * 76.0 + sin(t * 19.0 + 1.3) * 2.2 + uSeed * 1.7);
  float waves2 = 0.5 + 0.5 * sin(t * 197.0 + uSeed * 3.1 + sin(t * 44.0) * 1.2);
  float dens = 0.62 + 0.22 * waves + 0.10 * waves2;

  // 环缝（类 Cassini 缝）：确定性的几道
  float gap = 1.0;
  gap *= smoothstep(0.0, 0.022, abs(t - 0.41));
  gap *= smoothstep(0.0, 0.014, abs(t - 0.66));
  gap *= smoothstep(0.0, 0.008, abs(t - 0.155));
  gap *= smoothstep(0.0, 0.010, abs(t - 0.80));
  gap = mix(1.0, gap, 0.95);
  dens *= gap;

  // 细颗粒 / 方位向细丝（用单位圆方向做噪声坐标，避免 atan 接缝）
  float n1 = fwNoise3(vec3(dir * 5.0, t * 34.0) + off);
  float n2 = fwNoise3(vec3(dir * 17.0, t * 96.0) + off * 1.7 + 3.0);
  float n3 = fwNoise3(vec3(dir * 46.0, t * 180.0) + off * 0.7 + 9.0);
  float fine = n1 * 0.50 + n2 * 0.32 + n3 * 0.18;
  float grain = smoothstep(0.62, 0.86, n2 * 0.6 + n3 * 0.5);
  dens *= 0.62 + 0.72 * fine;
  dens += grain * 0.35 * gap;

  // 内外缘渐隐
  float edge = smoothstep(0.0, 0.045, t) * (1.0 - smoothstep(0.93, 1.0, t));
  dens *= edge;

  // 颜色：双色径向/细粒混合，亮粒略偏亮
  vec3 col = mix(uColorA, uColorB, smoothstep(0.15, 0.85, t * 0.55 + fine * 0.55 + waves * 0.15));
  col = mix(col, uColorB * 1.3 + vec3(0.06), grain * 0.35);
  col *= 0.82 + 0.55 * fine + 0.35 * grain;

  // 受光：环面法线与太阳夹角 + 逆光前向散射 + 掠射微亮
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 rn = normalize(vRingN);
  float tilt = abs(dot(rn, L));
  float illum = 0.26 + 0.74 * smoothstep(0.03, 0.72, tilt);
  float fwd = pow(clamp(dot(-V, L), 0.0, 1.0), 3.0);
  illum += fwd * 0.55;
  illum += 0.10 * pow(1.0 - abs(dot(rn, V)), 3.0);

  // 行星投影：从环上点向太阳射线，若穿过行星圆盘则进入本影（软半影）
  vec3 oc = vCenter - vWorldPos;
  float ts = dot(oc, L);
  float d2 = dot(oc, oc) - ts * ts;
  float R2 = uPlanetRadius * uPlanetRadius;
  float shadow = (ts > 0.0) ? smoothstep(R2 * 0.72, R2 * 1.16, d2) : 1.0;
  float lit = illum * (0.24 + 0.76 * shadow);

  float shimmer = 0.92 + 0.08 * sin(uTime * 0.8 + t * 30.0 + n1 * 9.0);
  col *= 0.82 * lit * shimmer;
  float alpha = clamp(dens * uOpacity * 1.15, 0.0, 1.0);
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(min(col, vec3(8.0)), alpha);
}
`;

// ───────────────────────────── 星空 ─────────────────────────────
// 半径 1 的球壳，放大到 6000，BackSide。方向 = normalize(vWorldPos - cameraPosition)。
// 建议最先绘制（mesh.renderOrder = -1000）；材质已 depthWrite=false / depthTest=true / side=BackSide。
export const FW_SKY_VERT = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const FW_SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uGalacticDir;    // 银心方向（世界空间；默认指向 -Z 视角的偏左上）
uniform vec3 uGalacticNormal; // 银道面法线（世界空间）

varying vec3 vWorldPos;

__FW_NOISE__

// 一层「按 3D 单元播种」的恒星：2×2×2 邻域，每格至多 1 颗；无重复点阵、无贴图。
vec3 fwStarLayer(vec3 rd, float scale, float seed, float density, float size, float gain, float band) {
  vec3 p = rd * scale;
  vec3 cell = floor(p);
  vec3 col = vec3(0.0);
  for (int z = 0; z < 2; z++) {
    for (int y = 0; y < 2; y++) {
      for (int x = 0; x < 2; x++) {
        vec3 c = cell + vec3(float(x), float(y), float(z));
        float pick = fwHash31(c * 1.71 + seed);
        if (pick > density * (0.35 + 1.35 * band)) continue;
        vec3 rnd = fwHash33(c * 1.13 + seed * 2.3);
        vec3 ctr = c + 0.18 + 0.64 * rnd;
        float d = length(p - ctr);
        float hr = fwHash31(c * 2.37 + seed + 17.3);
        float rad = size * (0.45 + 0.75 * hr);
        float core = smoothstep(rad, 0.0, d);
        float halo = exp(-d * d / max(rad * rad * 5.0, 1e-6)) * 0.16;
        float temp = fwHash31(c + seed + 43.1);
        vec3 tint = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.79, 0.56), smoothstep(0.25, 0.72, temp));
        tint = mix(tint, vec3(0.96, 0.97, 1.0), smoothstep(0.82, 1.0, temp));
        float mag = 0.35 + 0.65 * pow(hr, 2.5);
        float tw = 0.86 + 0.14 * sin(uTime * (0.7 + 1.9 * rnd.x) + pick * 47.0);
        col += tint * (core * 1.9 + halo) * gain * mag * tw;
      }
    }
  }
  return col;
}

void main() {
  vec3 dir = normalize(vWorldPos - cameraPosition);
  vec3 bulge = normalize(uGalacticDir);
  vec3 gN = normalize(uGalacticNormal - bulge * dot(uGalacticNormal, bulge));
  vec3 gR = normalize(cross(gN, bulge));

  float lat = dot(dir, gN);
  float bandWide = exp(-lat * lat * 9.0);        // 宽银道
  float bandCore = exp(-lat * lat * 42.0);       // 窄亮带
  float bd = max(dot(dir, bulge), 0.0);
  float bulgeGlow = pow(bd, 12.0);               // 银心（偏左）微光
  float bulgeWide = pow(bd, 3.0);

  // 大片低对比云气（3D 球面采样，无缝）
  float n1 = fwFbm4(dir * 2.3 + vec3(1.7, 4.1, 0.3));
  float n2 = fwFbm3(dir * 5.4 + vec3(8.2, 1.4, 3.7) + n1 * 0.7);
  float dustN = fwFbm3(dir * 7.8 + vec3(2.2, 6.3, 9.1));
  float cl1 = smoothstep(0.36, 0.78, n1);
  float cl2 = smoothstep(0.40, 0.80, n2);
  float dust = smoothstep(0.42, 0.68, dustN);
  float dustMask = smoothstep(0.08, 0.62, bandWide) * dust * (0.55 + 0.45 * smoothstep(0.0, 0.6, bandCore));

  float warmAmt = clamp(0.06 + 0.70 * bulgeGlow + 0.48 * bulgeWide * cl2, 0.0, 1.0);
  vec3 cool = vec3(0.07, 0.23, 0.50);
  vec3 warmC = vec3(0.42, 0.22, 0.10);
  vec3 bandCol = mix(cool, warmC, warmAmt);
  float body = bandWide * (0.22 + 0.55 * cl1) + bandCore * 0.55 * cl2 + bulgeGlow * 0.55;
  bandCol *= body * (0.125 + 0.085 * bulgeWide);
  bandCol += vec3(0.030, 0.105, 0.225) * (bandCore * cl2) * (1.0 - warmAmt) * 0.50; // 冷青发射加强
  bandCol *= 1.0 - 0.84 * dustMask;

  vec3 col = vec3(0.0028, 0.0040, 0.0080);
  col += bandCol;
  // 银道外稀薄的冷暖星际卷云
  float cirrus = smoothstep(0.50, 0.86, n1);
  col += mix(vec3(0.008, 0.014, 0.026), vec3(0.022, 0.013, 0.010), smoothstep(0.45, 0.9, n2)) * cirrus * 0.30;

  // 三层星点：密集暗星尘、中亮星、稀疏 HDR 亮星（色温 + 轻微闪烁）
  float bandStar = clamp(0.20 + 0.9 * bandWide, 0.0, 1.0);
  float ext = 1.0 - 0.72 * dustMask;           // 尘埃带中的星光被吸收
  vec3 stars = vec3(0.0);
  stars += fwStarLayer(dir, 86.0, 1.3, 0.42, 0.070, 0.55, bandStar);
  stars += fwStarLayer(dir, 44.0, 7.7, 0.25, 0.050, 1.45, bandStar);
  stars += fwStarLayer(dir, 21.0, 13.1, 0.10, 0.030, 5.20, bandStar * 0.7 + 0.15);
  col += stars * ext;

  gl_FragColor = vec4(min(col, vec3(18.0)), 1.0);
}
`;

// ───────────────────────────── 恒星本体 ─────────────────────────────
// 自发光，不依赖 uSunDir。配合 root 的 glow sprite / 外部附加光晕。
export const FW_STAR_VERT = /* glsl */ `
varying vec3 vObj;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vObj = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const FW_STAR_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform float uSeed;
uniform float uEmissive;

varying vec3 vObj;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

__FW_NOISE__

void main() {
  vec3 obj = normalize(vObj);
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float mu = clamp(dot(N, V), 0.0, 1.0);
  vec3 off = vec3(uSeed * 0.17, uSeed * 0.23, uSeed * 0.11);
  vec3 p = obj * 3.0 + off;

  // 大尺度活动区 + 米粒组织 + 亮纹/耀斑
  float act = fwFbm3(p * 0.85 + vec3(uTime * 0.018, 0.0, uTime * 0.011) + 2.0);
  float gran = fwFbm4(p * 4.2 + vec3(0.0, uTime * 0.025, 0.0) + act * 1.6 + 5.0);
  float fil = fwRidge3(p * 2.6 + act * 2.0 + 8.0);
  float actS = smoothstep(0.34, 0.66, act);
  float granS = smoothstep(0.30, 0.68, gran);
  float flare = smoothstep(0.62, 0.90, fil) * smoothstep(0.45, 0.75, act);
  float pulse = 0.7 + 0.3 * sin(uTime * 0.7 + act * 14.0);
  float spot = smoothstep(0.62, 0.80, fwNoise3(p * 1.9 + 3.0 + vec3(uTime * 0.01, 0.0, 0.0)));

  // 对比度重映射的色温带：暗橙米粒 → 暖金 → 白热耀斑
  float heat = clamp(0.18 + 0.38 * actS + 0.42 * granS + 0.45 * flare, 0.0, 1.0);
  vec3 deep = uColorA * 0.34;
  vec3 mid = uColorB * 0.95;
  vec3 hotc = mix(uColorC * 1.25, vec3(1.0, 0.95, 0.82) * 1.38, 0.38);
  vec3 c = mix(deep, mid, smoothstep(0.05, 0.50, heat));
  c = mix(c, hotc, smoothstep(0.50, 0.92, heat));
  c *= 0.62 + 0.62 * granS;
  c += uColorC * flare * 1.5 * pulse;
  c *= 1.0 - 0.55 * spot;

  // 临边昏暗 + 极细色球暖边
  float ld = 0.18 + 0.82 * pow(mu, 0.6);
  vec3 col = c * ld * 0.60 * uEmissive;
  float rim = pow(1.0 - mu, 7.0);
  col += mix(uColorA, uColorB, 0.4) * rim * 0.9 * uEmissive;

  gl_FragColor = vec4(min(col, vec3(5.0)), 1.0);
}
`;

// ───────────────────────────── 吸积盘（可选） ─────────────────────────────
// 透明加色平环网格：本地 XY 平面，r=length(position.xy)。默认 uInner=1,uOuter=2.6（局部半径）。
// mesh 原点位于黑洞中心；倾斜由 mesh.rotation 完成；Doppler 增亮用 modelMatrix 推得的切向。
export const FW_DISK_VERT = /* glsl */ `
varying vec2 vLocal;
varying vec3 vWorldPos;
varying vec3 vCenter;
varying vec3 vAxis;

void main() {
  vLocal = position.xy;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vAxis = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const FW_DISK_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uInner;
uniform float uOuter;
uniform float uIntensity;

varying vec2 vLocal;
varying vec3 vWorldPos;
varying vec3 vCenter;
varying vec3 vAxis;

__FW_NOISE__

void main() {
  float r = length(vLocal);
  float span = max(uOuter - uInner, 1e-4);
  float t = (r - uInner) / span;
  if (t < -0.03 || t > 1.03) discard;
  float tt = clamp(t, 0.0, 1.0);
  float ang = atan(vLocal.y, vLocal.x);

  // 开普勒剪切：角速度 ∝ r^-3/2，不同半径的螺旋丝随时间错开
  float orbit = pow(max(r, 0.15), -1.5);
  float theta = ang + uTime * 1.05 * orbit;
  vec3 off = vec3(uSeed * 0.173, uSeed * 0.219, uSeed * 0.131);
  float lr = log(max(r, 0.05));

  vec3 c1 = vec3(cos(theta), sin(theta), 0.0) * 3.6 + vec3(off.x, off.y, lr * 5.0 + off.z);
  float n1 = fwFbm4(c1);
  vec3 c2 = vec3(cos(theta + 0.6), sin(theta + 0.6), 0.0) * 9.0 + vec3(off.z, off.x, lr * 18.0);
  float n2 = fwFbm3(c2);
  float streak = smoothstep(0.34, 0.78, n1 * 0.62 + n2 * 0.46);
  float rings = 0.5 + 0.5 * sin(lr * 38.0 + n1 * 7.0 + off.y);
  float inner = smoothstep(0.0, 0.10, tt);
  float outer = 1.0 - smoothstep(0.52, 1.0, tt);
  float density = inner * outer * (0.22 + 0.78 * streak) * (0.62 + 0.38 * rings);
  float photon = exp(-pow((tt - 0.015) / 0.035, 2.0));
  density += photon * 0.7;

  // 温度：内白热 → 暖金 → 外缘暗红
  float heat = clamp(1.0 - tt * 1.12, 0.0, 1.0);
  vec3 ember = vec3(0.75, 0.16, 0.03);
  vec3 gold = vec3(1.7, 0.78, 0.24);
  vec3 hotWhite = vec3(2.55, 1.72, 1.00);
  vec3 col = mix(ember, gold, smoothstep(0.02, 0.42, heat));
  col = mix(col, hotWhite, smoothstep(0.52, 0.98, heat) * (0.45 + 0.55 * streak));
  col *= 0.72 + 0.62 * streak + 0.30 * n2;
  col += vec3(2.4, 1.5, 0.82) * photon * 0.34;

  // 相对论多普勒增亮：朝向观察者的一侧更亮、更白
  vec3 tang = normalize(cross(vAxis, vWorldPos - vCenter));
  vec3 V = normalize(cameraPosition - vWorldPos);
  float dop = clamp(-dot(tang, V), -1.0, 1.0);
  float beam = 1.0 + 0.55 * dop * (0.4 + 0.6 * heat);
  col *= beam;
  col = mix(col, col * vec3(0.82, 0.94, 1.18), max(dop, 0.0) * 0.35);

  gl_FragColor = vec4(min(col * density * uIntensity, vec3(18.0)), 1.0);
}
`;
