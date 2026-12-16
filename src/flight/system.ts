/**
 * 烛龙星系 · 飞行模式天体目录（FLIGHT_BODIES）
 * ───────────────────────────────────────────────────────────────────────────
 * 坐标 / 画面约定（Three.js 右手坐标系）
 *   · +X 向右，+Y 向上，-Z 是镜头前方（深空）。position 单位为场景单位 su，
 *     属于构图用的虚构坐标，并非真实天文坐标。
 *   · 初始相机位于 (0, 42, 560)，水平朝 -Z 远眺：z 越小越远，x 是横向偏移，
 *     y 是高度。全部天体的 z 均小于 560，因此都位于初始镜头前方。
 *   · 恒星烛龙 zhulong 位于 [0, 40, -180]、半径 64，正落在初始视线中央，
 *     是整幅画面的视觉锚点；STAR_POSITION 即它的坐标。
 *   · position 为天体中心，radius 为包围球 / 球体半径（同单位）：8–9 为小体量
 *     的卫星，14–27 为行星与异常天体，36–64 为巨行星与恒星。
 *   · shatter 的 position 只是带上的一个代表点；实际环带由 belt.inner → belt.outer
 *     （330 → 440）在黄道面附近展开，radius 48 用于拾取与包围球。
 *   · look.kind 只取 PlanetLookKind 允许值；seed 全表互异；颜色均为 #rrggbb。
 *     rings.inner / rings.outer 以行星半径为单位，tilt 为弧度。
 *   · 七处深空成像目标（ANOMALY_IDS）的 anomaly 为 true，featuredTargetId 指回
 *     targets.ts 的原始档案：tagline / epithet 直接复用 TARGETS，metrics / readings
 *     由 TARGETS.metrics / details 映射；description 与 detail 按本星表语境改写。
 *     异常天体的 index 是本星表序号，与 targets.ts 的 index 无关（深空扫描以
 *     body.index 为准）。FLIGHT_BODIES 数组顺序即 index 01 → 17，不可重排。
 */

import { TARGETS } from '../data/targets';
import type { TargetId } from '../data/targets';
import type { OrbitSpec } from './types';
import { orbitPosition } from './orbit';
import type { BodyMetric, FlightBody } from './types';

/** 深空异常的 metrics 直接映射自 targets.ts 的 metrics（中文 label + 读数 + 单位）。 */
function anomalyMetrics(id: TargetId): BodyMetric[] {
  // In flight the cockpit already shows the true in-system range; the archive's
  // old "distance in ly" would contradict the live ship telemetry (482 u), so
  // keep only the physical metrics for the target card.
  return TARGETS[id].metrics
    .filter((metric) => !metric.label.includes('距离'))
    .map((metric) => ({
      label: metric.label,
      value: metric.value,
      unit: metric.unit,
    }));
}

/** 深空异常的 readings 映射自 targets.ts 的 details，保留原有中英双语 label。 */
function anomalyReadings(id: TargetId): FlightBody['readings'] {
  return TARGETS[id].details.map((detail) => ({
    label: detail.label,
    value: detail.value,
  }));
}

/** 深空异常 id，顺序与原观测档案 TARGET_ORDER 一致。 */
export const ANOMALY_IDS: readonly string[] = ['omega', 'aurelia', 'vesper', 'echo', 'zhulong', 'verdant', 'pilgrim'];

/** 恒星烛龙的坐标：初始相机 (0, 42, 560) 朝 -Z 看时位于画面中央。 */
export const STAR_POSITION: [number, number, number] = [0, 220, -5600];

/** 远客彗星的周期轨道：绕烛龙，半长轴 2800u，e=0.50，周期 1200s，倾角 17.2°。 */
export const PILGRIM_ORBIT: OrbitSpec = {
  center: STAR_POSITION,
  a: 2800,
  e: 0.5,
  period: 1200,
  inclination: 0.30,
  ascending: 0.75,
  argument: 0.35,
  phase: 0.4,
};
const PILGRIM0 = orbitPosition(PILGRIM_ORBIT, 0);

/**
 * 烛龙星系 17 个天体：恒星、行星、卫星、小行星带、脉冲星、黑洞与周期彗星；其中 7 处可用于 Deep Scan 深空成像。
 * 顺序即星表序号 01–17：zhulong → qionghua → aurelia → russet → frostglass →
 * vesper → ignis → verdant → shatter → ferrum → noctiluca → albedo → vitrea →
 * cinder → echo → omega → pilgrim。
 */
export const FLIGHT_BODIES: FlightBody[] = [
  // ── 01 · 烛龙 ─────────────────────────────────────────────────────────────
  {
    id: 'zhulong',
    index: '01',
    name: '烛龙',
    en: 'ZHULONG',
    epithet: '睁眼即白昼',
    kind: 'star',
    classification: 'G2V 主序星 · 星系引力中心',
    tagline: '它睁开眼，整个星系便有了白昼。',
    description:
      '五十亿年来，烛龙以暖金白的光安静燃烧，成为整个星系唯一的锚点。古人说它睁眼为昼、闭眼为夜；在烛龙星表里，它也是所有坐标的原点——每一段航路、每一次跃迁，都从这团光开始丈量。',
    detail:
      '它的光球以约十一年的周期缓慢呼吸，日冕在极区撕开两道常亮的冠流。导航员把烛龙称作「不落的灯塔」：只要还能看见它，就知道回家的方向。',
    metrics: [
      { label: '光谱型', value: 'G2V' },
      { label: '表面温度', value: '5,780', unit: 'K' },
      { label: '质量', value: '1.02', unit: 'M☉' },
      { label: '系统年龄', value: '5.2', unit: 'Gyr' },
    ],
    readings: [
      { label: '自转周期 / ROTATION', value: '25.4 d' },
      { label: '光变周期 / CYCLE', value: '11.3 yr' },
      { label: '日冕温度 / CORONA', value: '1.9×10⁶ K' },
      { label: '宜居带 / HABITABLE ZONE', value: '0.94 — 1.37 AU' },
    ],
    position: [0, 220, -5600],
    radius: 150,
    look: {
      kind: 'star',
      seed: 11,
      colorA: '#fff4d8',
      colorB: '#ffc66d',
      colorC: '#f08b3e',
      atmosphereColor: '#ffd9a0',
      atmosphereStrength: 1.6,
      cloud: 0,
      emissive: 2.2,
      roughness: 0.4,
      rings: null,
    },
    anomaly: true,
    featuredTargetId: 'zhulong',
    scanLabel: '深空成像 · G2V 主序星',
    signal: '光球谱 · 578 nm · 稳定',
    tags: ['G2V 主序星', '星系中心', '不落灯塔', '暖金白光'],
  },

  // ── 02 · 琼华 ─────────────────────────────────────────────────────────────
  {
    id: 'qionghua',
    index: '02',
    name: '琼华',
    en: 'QIONGHUA',
    epithet: '冰晶的年轮',
    kind: 'ice',
    classification: '冰晶巨行星 · 淡青环带世界',
    tagline: '把一整片海冻成天空，再为它戴上薄环。',
    description:
      '琼华是一颗冰晶巨行星，银蓝与淡青绿的云带在零下两百度的风里缓慢翻卷。它的薄环由水冰与氨冰碎屑铺成，窄得只够绕行星两圈，却像一道被冷光磨亮的刀口，横过整片夜空。',
    detail:
      '冰环的缝隙里藏着规律的重力涟漪，仿佛冰层之下还留着一片没来得及冻结的海洋。导航图把它标作航线的第一枚路标：看见琼华的薄环，烛龙便不远了。',
    metrics: [
      { label: '直径', value: '51,200', unit: 'km' },
      { label: '质量', value: '11.4', unit: 'M⊕' },
      { label: '云顶温度', value: '−214', unit: '°C' },
      { label: '环系外径', value: '1.52 — 2.15', unit: 'R' },
    ],
    readings: [
      { label: '云带风速 / WINDS', value: '1,260 km/h' },
      { label: '环系成分 / RING COMP', value: 'H₂O · NH₃ 冰晶' },
      { label: '公转周期 / ORBIT', value: '74.6 yr' },
      { label: '磁轴倾角 / MAG TILT', value: '48.2°' },
    ],
    position: [-1650, 420, -2800],
    radius: 42,
    look: {
      kind: 'gas',
      seed: 23,
      colorA: '#8fd3cf',
      colorB: '#bfdbe8',
      colorC: '#e8f5ef',
      atmosphereColor: '#a8e4e8',
      atmosphereStrength: 1.05,
      cloud: 0.42,
      emissive: 0.05,
      roughness: 0.68,
      rings: {
        colorA: '#d7eef4',
        colorB: '#6d94aa',
        inner: 1.52,
        outer: 2.15,
        tilt: 0.42,
        opacity: 0.6,
      },
    },
    anomaly: false,
    scanLabel: '冰晶巨行星 · 薄冰环',
    signal: '环系冰光谱 · H₂O 1.5 μm · 稳定',
    tags: ['冰晶巨行星', '淡青云带', '薄冰环', '水冰光谱', '远日路标'],
  },

  // ── 03 · 瀚海（深空异常 · 复用 targets.ts）──────────────────────────────────
  {
    id: 'aurelia',
    index: '03',
    name: '瀚海',
    en: 'AURELIA',
    epithet: TARGETS.aurelia.epithet,
    kind: 'ocean',
    classification: '深空异常 · 潮汐锁定海洋行星',
    tagline: TARGETS.aurelia.tagline,
    description:
      '在红矮星 LACRIMA 的怀抱里，AURELIA 的自转与公转锁死在 28.4 天：白昼永远停在一侧，风暴眼在云下缓慢旋转；入夜之后，浮游生物沿着洋流亮起细小的蓝光，像一张被海水轻轻擦亮的星图。',
    detail:
      '我们收不到它的语言，只收到潮汐。每 28.4 天，它向恒星伸出一个浪头，又缓缓收回——那大概是宇宙里最温柔的问候，也是深空异常名录里最安静的一条记录。',
    metrics: anomalyMetrics('aurelia'),
    readings: anomalyReadings('aurelia'),
    position: [700, -160, -2150],
    radius: 30,
    look: {
      kind: 'ocean',
      seed: 37,
      colorA: '#0a3150',
      colorB: '#1e8c8f',
      colorC: '#e8c7a1',
      atmosphereColor: '#8fd8ea',
      atmosphereStrength: 1.35,
      cloud: 0.75,
      emissive: 0.42,
      roughness: 0.28,
      rings: null,
    },
    anomaly: true,
    featuredTargetId: 'aurelia',
    scanLabel: '深空异常 · 海洋行星',
    signal: '生物荧光 · 472–498 nm · 与潮汐相位同步',
    tags: ['潮汐锁定', '海洋世界', '夜侧生物荧光', '大气散射'],
  },

  // ── 04 · 赤砂 ─────────────────────────────────────────────────────────────
  {
    id: 'russet',
    index: '04',
    name: '赤砂',
    en: 'RUSSET',
    epithet: '风刻的纪元',
    kind: 'desert',
    classification: '赭红荒漠行星 · 沙丘与峡谷',
    tagline: '风是这里唯一的雕刻家，也是唯一的居民。',
    description:
      '赤砂的表面铺满赭红色沙丘与干涸峡谷，含铁尘埃把天空染成锈橙。风以每小时三百公里的速度搬运沙粒，每年重写一次大陆的轮廓；只有最深的峡谷底部，还保存着亿万年前河流留下的刻痕。',
    detail:
      '轨道器曾在沙尘暴的间隙拍到一圈规则的同心纹路，像谁用指尖在沙上画下的坐标。科学家说那只是风蚀的巧合——可每一次沙暴过后，那个圈都还在。',
    metrics: [
      { label: '直径', value: '14,800', unit: 'km' },
      { label: '表面重力', value: '0.61', unit: 'g' },
      { label: '表面温度', value: '−62 — 18', unit: '°C' },
      { label: '沙尘暴风速', value: '320', unit: 'km/h' },
    ],
    readings: [
      { label: '大气 / ATMOSPHERE', value: 'CO₂ 95.1% · 铁尘' },
      { label: '自转周期 / ROTATION', value: '27.6 h' },
      { label: '峡谷深度 / CANYON', value: '9.4 km' },
      { label: '沙丘高度 / DUNE', value: '480 m' },
    ],
    position: [-950, -160, 1900],
    radius: 22,
    look: {
      kind: 'desert',
      seed: 41,
      colorA: '#8a3b21',
      colorB: '#d08a52',
      colorC: '#461f16',
      atmosphereColor: '#e2a070',
      atmosphereStrength: 0.85,
      cloud: 0.22,
      emissive: 0,
      roughness: 0.94,
      rings: null,
    },
    anomaly: false,
    scanLabel: '荒漠行星 · 沙暴带',
    signal: '沙尘红外 · 8–13 μm · 间歇',
    tags: ['赭红荒漠', '风成沙丘', '干涸峡谷', '尘暴', '同心纹路'],
  },

  // ── 05 · 霜镜 ─────────────────────────────────────────────────────────────
  {
    id: 'frostglass',
    index: '05',
    name: '霜镜',
    en: 'FROSTGLASS',
    epithet: '冷光如镜',
    kind: 'ice',
    classification: '冰封行星 · 冰裂纹与极冠',
    tagline: '整颗星球是一面裂开的镜子。',
    description:
      '霜镜被一层厚达三十公里的蓝白冰壳包裹，交错的冰裂纹从北极一路延伸到赤道。极冠在烛龙的光下泛出冷白，冰面把天光折成细密的虹彩；冰壳深处，或许封着一片从未见过天空的海洋。',
    detail:
      '回声测深显示冰壳正在缓慢流动，每一道裂纹都以每年几厘米的速度迁移。我们曾用激光在冰面刻下坐标，第二天，它就被一场霜雾轻轻擦平了。',
    metrics: [
      { label: '直径', value: '16,400', unit: 'km' },
      { label: '冰壳厚度', value: '31', unit: 'km' },
      { label: '表面温度', value: '−118', unit: '°C' },
      { label: '反照率', value: '0.71' },
    ],
    readings: [
      { label: '冰裂缝 / CREVASSE', value: '最深 2.8 km' },
      { label: '极冠范围 / POLAR CAP', value: '±38°' },
      { label: '自转周期 / ROTATION', value: '31.2 h' },
      { label: '地下海洋 / SUBSURFACE', value: '疑似 · 12 km 深处' },
    ],
    position: [520, 120, -3800],
    radius: 26,
    look: {
      kind: 'ice',
      seed: 53,
      colorA: '#e4f1f6',
      colorB: '#86b9d9',
      colorC: '#3b6f9e',
      atmosphereColor: '#c2e4f7',
      atmosphereStrength: 1.05,
      cloud: 0.18,
      emissive: 0.06,
      roughness: 0.3,
      rings: null,
    },
    anomaly: false,
    scanLabel: '冰封行星 · 冰裂纹',
    signal: '冰面反照 · 0.71 albedo · 稳定',
    tags: ['冰封行星', '蓝白冰裂纹', '极冠', '镜面冰壳', '地下海洋'],
  },

  // ── 06 · 织环（深空异常 · 复用 targets.ts）──────────────────────────────────
  {
    id: 'vesper',
    index: '06',
    name: '织环',
    en: 'VESPER',
    epithet: TARGETS.vesper.epithet,
    kind: 'gas',
    classification: '深空异常 · 环带气态巨行星 · 暖海王星',
    tagline: TARGETS.vesper.tagline,
    description:
      'VESPER 的云顶没有陆地，只有数倍音速的急流把赭石、琥珀与骨白的云带撕成细丝。它的环由亿万块冰与岩石铺成，从 74 万公里延伸到 188 万公里，每一道环缝，都是某颗卫星的引力留下的空白。',
    detail:
      '当恒星沉入行星背后，整个环系会被逆光照亮：冰屑把光散射进镜头，像一张绷紧的弦被轻轻拨动。那一刻，你会误以为宇宙正在哼唱。',
    metrics: anomalyMetrics('vesper'),
    readings: anomalyReadings('vesper'),
    position: [-190, 26, -440],
    radius: 48,
    look: {
      kind: 'gas',
      seed: 59,
      colorA: '#b97a3e',
      colorB: '#f1c793',
      colorC: '#efe0c4',
      atmosphereColor: '#f4d7a6',
      atmosphereStrength: 0.95,
      cloud: 0.28,
      emissive: 0.04,
      roughness: 0.6,
      rings: {
        colorA: '#f1c793',
        colorB: '#7a5d43',
        inner: 1.35,
        outer: 2.55,
        tilt: 0.35,
        opacity: 0.95,
      },
    },
    anomaly: true,
    featuredTargetId: 'vesper',
    scanLabel: '深空异常 · 环带巨行星',
    signal: '环系热辐射 · 58–94 K · 6.2 h 共振',
    tags: ['冰质环系', '纬向风暴', '逆光日食', '环影'],
  },

  // ── 07 · 熔渊 ─────────────────────────────────────────────────────────────
  {
    id: 'ignis',
    index: '07',
    name: '熔渊',
    en: 'IGNIS',
    epithet: '地壳下的余怒',
    kind: 'lava',
    classification: '熔岩行星 · 黑曜岩壳与裂谷',
    tagline: '大地尚未冷却，裂缝里淌着白热的光。',
    description:
      '熔渊的地壳由黑曜岩凝成，像一面被锤碎的黑色镜面。橙红色的裂谷纵横交错，岩浆河在谷底奔流，把上方的火山灰云照成暗红；每一道裂缝都随着星体潮汐缓缓张合，像星球尚未平息的呼吸。',
    detail:
      '勘测队发现熔岩的流动带着近乎心跳的节律，每 13.6 小时出现一次峰值。没有人知道这颗行星为何还热着——按年龄，它本该在三十亿年前就安静下来。',
    metrics: [
      { label: '直径', value: '12,600', unit: 'km' },
      { label: '表面温度', value: '1,480', unit: '°C' },
      { label: '裂谷总长', value: '4,200', unit: 'km' },
      { label: '岩浆流速', value: '6.8', unit: 'm/s' },
    ],
    readings: [
      { label: '主成分 / CRUST', value: '黑曜岩 · 玄武质' },
      { label: '热流峰值 / HEAT PEAK', value: '每 13.6 h' },
      { label: '大气 / ATMOSPHERE', value: 'SO₂ · 硅蒸气' },
      { label: '轨道偏心率 / ECCENTRICITY', value: '0.21' },
    ],
    position: [200, -280, -2850],
    radius: 22,
    look: {
      kind: 'lava',
      seed: 67,
      colorA: '#1b1617',
      colorB: '#ff6a1e',
      colorC: '#9c210c',
      atmosphereColor: '#ff8d45',
      atmosphereStrength: 0.8,
      cloud: 0.2,
      emissive: 1.35,
      roughness: 0.58,
      rings: null,
    },
    anomaly: false,
    scanLabel: '熔岩行星 · 裂谷带',
    signal: '热红外 · 1,480 K · 熔池脉冲',
    tags: ['黑曜岩壳', '橙红裂谷', '岩浆海', '火山灰云', '潮汐加热'],
  },

  // ── 08 · 苍苔 ─────────────────────────────────────────────────────────────
  {
    id: 'verdant',
    index: '08',
    name: '苍苔',
    en: 'VERDANT',
    epithet: '会呼吸的群岛',
    kind: 'garden',
    classification: '青绿宜居行星 · 海洋与大陆',
    tagline: '这里的每一阵风，都带着潮气和叶子的味道。',
    description:
      '苍苔拥有青翠的大陆、温暖的浅海与厚实的云层。季风把雨水从赤道带到高纬，森林沿河谷铺展成深绿的海；从轨道望去，大陆边缘的浅海泛着松石色，整颗星球像一枚正在缓慢呼吸的翡翠。',
    detail:
      '大气光谱里，氧与甲烷已经稳定共存了四十万年——这是生命仍在活动的证据。先遣站选择降落在北半球的群岛，因为那里是整颗星球上唯一听不到雷声的地方。',
    metrics: [
      { label: '直径', value: '13,900', unit: 'km' },
      { label: '海洋覆盖', value: '71', unit: '%' },
      { label: '表面温度', value: '9 — 32', unit: '°C' },
      { label: '大气氧含量', value: '23.4', unit: '%' },
    ],
    readings: [
      { label: '大气 / ATMOSPHERE', value: 'N₂ · O₂ · H₂O' },
      { label: '自转周期 / ROTATION', value: '22.8 h' },
      { label: '表面重力 / GRAVITY', value: '0.92 g' },
      { label: '生态信号 / BIOSIGN', value: 'O₂ + CH₄ 共存' },
    ],
    position: [1900, 140, 300],
    radius: 26,
    look: {
      kind: 'garden',
      seed: 71,
      colorA: '#145a7a',
      colorB: '#3d8b55',
      colorC: '#d9e8c8',
      atmosphereColor: '#87cfff',
      atmosphereStrength: 1.3,
      cloud: 0.55,
      emissive: 0.02,
      roughness: 0.5,
      rings: null,
    },
    anomaly: true,
    featuredTargetId: 'verdant',
    scanLabel: '深空成像 · 宜居行星 · 生态圈',
    signal: '叶绿素红边 · 0.76 μm · 稳定',
    tags: ['青绿宜居', '浅海群岛', '季风', '叶绿素红边', '氧气大气'],
  },

  // ── 09 · 碎玉带 ───────────────────────────────────────────────────────────
  {
    id: 'shatter',
    index: '09',
    name: '碎玉带',
    en: 'SHATTER BELT',
    epithet: '碎玉与旧梦',
    kind: 'belt',
    classification: '小行星带 · 旧卫星残骸群',
    tagline: '一颗旧卫星碎成了玉带，每一片都还在反光。',
    description:
      '碎玉带横亘在星系的黄道面上，由数以万计的碎冰、岩块与旧卫星残骸组成。它或许曾是一颗覆盖冰壳的卫星，被潮汐撕碎后，碎片沿原轨道铺成一条银灰色的河；烛龙的光掠过，冰屑一闪一闪，像摔碎的玉。',
    detail:
      '带内的密度并不均匀：中心区有几道清晰的轨道空缝，像被谁仔细清理过。最大残骸编号 S-07，表面还残留着规则的金属框架，至今仍在反射一束旧时代的导航信标。',
    metrics: [
      { label: '碎片估算', value: '2.4×10⁶', unit: '块' },
      { label: '最大残骸', value: '41', unit: 'km' },
      { label: '碎冰占比', value: '62', unit: '%' },
      { label: '轨道年龄', value: '3.9', unit: 'Gyr' },
    ],
    readings: [
      { label: '主要成分 / COMPOSITION', value: 'H₂O 冰 · 硅酸盐' },
      { label: '轨道倾角 / INCLINATION', value: '2.8°' },
      { label: '轨道周期 / ORBIT', value: '4.6 yr' },
      { label: '轨道空缝 / GAPS', value: '3 道 · 宽 4.2 km' },
    ],
    position: [300, 230, -5280],
    radius: 48,
    belt: { inner: 330, outer: 440 },
    look: {
      kind: 'rock',
      seed: 79,
      colorA: '#8b8272',
      colorB: '#c7b487',
      colorC: '#e7ddc5',
      atmosphereColor: '#d9cfb6',
      atmosphereStrength: 0.05,
      cloud: 0,
      emissive: 0.05,
      roughness: 0.88,
      rings: null,
    },
    anomaly: false,
    scanLabel: '小行星带 · 碎玉残骸',
    signal: '碎石雷达 · 1,204 回波 · 紊乱',
    tags: ['小行星带', '碎冰', '旧卫星残骸', '轨道空缝', 'S-07'],
  },

  // ── 10 · 玄铁 ─────────────────────────────────────────────────────────────
  {
    id: 'ferrum',
    index: '10',
    name: '玄铁',
    en: 'FERRUM',
    epithet: '沉默的铁砧',
    kind: 'metal',
    classification: '铁质行星 · 金属地壳与陨坑',
    tagline: '一整块冷却的铁，记着每一次撞击。',
    description:
      '玄铁几乎由铁与镍构成，暗银色金属地壳上布满陨坑。没有土壤，也没有风，只有磁极之间游走的弱电流偶尔在坑缘擦出幽蓝的电弧。烛龙的光落下来，像落在一座冷却多年的铁砧上。',
    detail:
      '它的磁场是一张完整的偶极网，罗盘在近地轨道都会失准。矿勘船曾降落在最大的陨坑底部，带回一块比钢铁更重的样本——切片里，嵌着一粒不属于这里的蓝色晶体。',
    metrics: [
      { label: '直径', value: '11,200', unit: 'km' },
      { label: '平均密度', value: '12.8', unit: 'g/cm³' },
      { label: '表面温度', value: '−41 — 8', unit: '°C' },
      { label: '磁场强度', value: '3.7', unit: 'T' },
    ],
    readings: [
      { label: '主要成分 / COMPOSITION', value: 'Fe 87% · Ni 11%' },
      { label: '自转周期 / ROTATION', value: '18.4 h' },
      { label: '最大陨坑 / CRATER', value: '1,840 km' },
      { label: '地壳厚度 / CRUST', value: '42 km' },
    ],
    position: [-2100, -300, -4300],
    radius: 18,
    look: {
      kind: 'metal',
      seed: 83,
      colorA: '#4b535e',
      colorB: '#a3adb8',
      colorC: '#262b33',
      atmosphereColor: '#7f93a8',
      atmosphereStrength: 0.18,
      cloud: 0.04,
      emissive: 0.04,
      roughness: 0.38,
      rings: null,
    },
    anomaly: false,
    scanLabel: '铁质行星 · 金属地壳',
    signal: '金属磁异常 · 3.7 T · 稳定',
    tags: ['铁镍地壳', '陨坑', '偶极磁场', '电弧', '蓝色晶体'],
  },

  // ── 11 · 幽昙 ─────────────────────────────────────────────────────────────
  {
    id: 'noctiluca',
    index: '11',
    name: '幽昙',
    en: 'NOCTILUCA',
    epithet: '夜海自有微光',
    kind: 'ocean',
    classification: '暗夜海洋行星 · 弱生物荧光',
    tagline: '没有白昼的海，自己学会了发光。',
    description:
      '幽昙的海是近乎黑色的深蓝，只在浪尖与海沟边缘亮起极弱的青色荧光。厚重的云层把烛龙的光挡在外面，只有海底热泉与浮游生物轮流照亮这片海；微光聚散，像一场无人观看的潮汐。',
    detail:
      '光谱显示，荧光每 19.7 小时达到一次峰值，随后整片海陷入更深的黑。潜水器曾在光最弱处录到一段低频脉动——那不是热泉，也不是洋流，节奏和潮汐对不上。',
    metrics: [
      { label: '直径', value: '15,300', unit: 'km' },
      { label: '海洋覆盖', value: '99.4', unit: '%' },
      { label: '表面温度', value: '−18 — 4', unit: '°C' },
      { label: '荧光峰值波长', value: '488', unit: 'nm' },
    ],
    readings: [
      { label: '生物荧光 / BIOLUME', value: '488 nm · 极弱' },
      { label: '云层覆盖率 / CLOUD', value: '96%' },
      { label: '潮汐周期 / TIDE', value: '19.7 h' },
      { label: '热泉深度 / VENT', value: '−4,600 m' },
    ],
    position: [1100, 320, -5900],
    radius: 24,
    look: {
      kind: 'ocean',
      seed: 97,
      colorA: '#030c19',
      colorB: '#0b2a42',
      colorC: '#1c5a60',
      atmosphereColor: '#1b4560',
      atmosphereStrength: 0.55,
      cloud: 0.85,
      emissive: 0.15,
      roughness: 0.34,
      rings: null,
    },
    anomaly: false,
    scanLabel: '暗夜海洋行星 · 极弱荧光',
    signal: '极弱荧光 · 488 nm · 19.7 h 周期',
    tags: ['暗夜海洋', '深蓝黑海', '青色生物荧光', '厚云', '海底热泉'],
  },

  // ── 12 · 白夜 ─────────────────────────────────────────────────────────────
  {
    id: 'albedo',
    index: '12',
    name: '白夜',
    en: 'ALBEDO',
    epithet: '借来的天光',
    kind: 'ice',
    classification: '苍白冰巨星 · 乳白云带',
    tagline: '它不发光，只把整颗恒星的光都还给你。',
    description:
      '白夜是一颗巨大而苍白的冰巨星，乳白色的云带层层缠绕，边缘泛着烛龙投来的淡金。它几乎没有颜色，却拥有整个星系最高的反照率——像一个不肯自己发光的月亮，把恒星的光整理好，再原样送回来。',
    detail:
      '探测器的成像在白夜上总是过曝，我们只好靠光谱去辨认云带：甲烷、氨冰，还有一层薄薄的未知雾。舷窗外的它亮得像一块悬在黑暗里的巨大象牙。',
    metrics: [
      { label: '直径', value: '116,000', unit: 'km' },
      { label: '反照率', value: '0.84' },
      { label: '云顶温度', value: '−201', unit: '°C' },
      { label: '质量', value: '38.2', unit: 'M⊕' },
    ],
    readings: [
      { label: '大气 / ATMOSPHERE', value: 'H₂ · He · CH₄' },
      { label: '云带周期 / BAND PERIOD', value: '17.2 h' },
      { label: '自转轴倾角 / OBLIQUITY', value: '31.4°' },
      { label: '环系 / RINGS', value: '无 · 微弱尘埃带' },
    ],
    position: [-3000, 700, -6800],
    radius: 64,
    look: {
      kind: 'gas',
      seed: 103,
      colorA: '#f4efe4',
      colorB: '#d2d2d8',
      colorC: '#e9cf9c',
      atmosphereColor: '#f5e6bd',
      atmosphereStrength: 1.25,
      cloud: 0.48,
      emissive: 0.06,
      roughness: 0.42,
      rings: null,
    },
    anomaly: false,
    scanLabel: '冰巨星 · 高反照率',
    signal: '甲烷吸收带 · 1.6 μm · 稳定',
    tags: ['苍白冰巨星', '乳白云带', '淡金边缘', '高反照率', '甲烷雾'],
  },

  // ── 13 · 琉璃 ─────────────────────────────────────────────────────────────
  {
    id: 'vitrea',
    index: '13',
    name: '琉璃',
    en: 'VITREA',
    epithet: '凝住的极光',
    kind: 'crystal',
    classification: '晶质卫星 · 紫蓝晶面',
    tagline: '光在这里停下来，长成了晶体。',
    description:
      '琉璃是一颗只有八单位半径的晶质卫星，紫蓝色的晶面像被冻结的极光，随自转一面一面点亮。它没有大气，也没有天气；烛龙的光穿过晶格，被拆成层层冷紫与钴蓝，在坑洼表面投下刀锋般的亮线。',
    detail:
      '访客手册提醒，不要直视琉璃超过三秒——晶面会把你的倒影折成好几个坐在不同方向的人。科学官对此嗤之以鼻，却在记录里偷偷写下：它看起来像在呼吸。',
    metrics: [
      { label: '直径', value: '268', unit: 'km' },
      { label: '密度', value: '3.2', unit: 'g/cm³' },
      { label: '表面温度', value: '−143', unit: '°C' },
      { label: '晶格纯度', value: '99.7', unit: '%' },
    ],
    readings: [
      { label: '晶体结构 / LATTICE', value: '六方 · 紫蓝' },
      { label: '自转周期 / ROTATION', value: '9.6 h' },
      { label: '反照率 / ALBEDO', value: '0.58' },
      { label: '共振频率 / RESONANCE', value: '419 Hz' },
    ],
    position: [-740, 110, -300],
    radius: 8,
    look: {
      kind: 'crystal',
      seed: 109,
      colorA: '#6e5cd8',
      colorB: '#a8c8ff',
      colorC: '#2d1c58',
      atmosphereColor: '#a58cff',
      atmosphereStrength: 0.35,
      cloud: 0,
      emissive: 0.55,
      roughness: 0.16,
      rings: null,
    },
    anomaly: false,
    scanLabel: '晶质卫星 · 紫蓝晶面',
    signal: '晶格谐振 · 419 Hz · 微弱',
    tags: ['晶质卫星', '紫蓝晶面', '晶格折射', '无大气', '极光色'],
  },

  // ── 14 · 烬羽 ─────────────────────────────────────────────────────────────
  {
    id: 'cinder',
    index: '14',
    name: '烬羽',
    en: 'CINDER',
    epithet: '未熄的余烬',
    kind: 'moon',
    classification: '火山卫星 · 暗褐色岩体',
    tagline: '灰烬落了一万年，仍有火在缝里呼吸。',
    description:
      '暗褐色的火山灰覆盖着烬羽，冷硬的冷凝岩壳上裂纹纵横。橙红色的余烬沿裂缝明灭，每隔一阵便从某道裂口喷出一缕含硫羽流，在真空中散成淡金色的薄雾；它很小，却是整条航线上最烫的石头。',
    detail:
      '它绕着最近的一颗岩质行星运转，潮汐把它的内部反复揉热。导航员喜欢用它校准罗盘：烬羽的喷流每 6.4 小时亮一次，像一枚被系在星图上的、会呼吸的钟。',
    metrics: [
      { label: '直径', value: '312', unit: 'km' },
      { label: '表面温度', value: '−92 — 640', unit: '°C' },
      { label: '喷流高度', value: '180', unit: 'km' },
      { label: '公转周期', value: '6.4', unit: 'h' },
    ],
    readings: [
      { label: '主要成分 / COMPOSITION', value: '玄武岩 · 硫化物' },
      { label: '喷流周期 / PLUME', value: '6.4 h' },
      { label: '热斑温度 / HOTSPOT', value: '960 K' },
      { label: '轨道半长轴 / SEMI-MAJOR', value: '4.8×10⁵ km' },
    ],
    position: [120, -70, -250],
    radius: 9,
    look: {
      kind: 'moon',
      seed: 113,
      colorA: '#3b2a21',
      colorB: '#8b5a3b',
      colorC: '#ff6b2b',
      atmosphereColor: '#ff9a5c',
      atmosphereStrength: 0.22,
      cloud: 0.06,
      emissive: 0.82,
      roughness: 0.93,
      rings: null,
    },
    anomaly: false,
    scanLabel: '火山卫星 · 余烬',
    signal: '火山热斑 · 960 K · 间歇',
    tags: ['火山卫星', '暗褐岩壳', '橙红余烬', '硫羽流', '潮汐加热'],
  },

  // ── 15 · 回声（深空异常 · 复用 targets.ts）──────────────────────────────────
  {
    id: 'echo',
    index: '15',
    name: '回声',
    en: 'ECHO',
    epithet: TARGETS.echo.epithet,
    kind: 'pulsar',
    classification: '深空异常 · 磁化中子星 · 未分类信号源',
    tagline: TARGETS.echo.tagline,
    description:
      'ECHO 是一颗质量 1.62 倍太阳、半径仅十余公里的磁星，磁场比地球强一千万亿倍。它的两极射出冰冷的光柱，像黑夜里不灭的灯塔，每 1.407 秒扫过我们一次，三千年来从未失约。',
    detail:
      '真正令人不安的是脉冲之间的静默：那里藏着周期极稳的窄带信号，信噪比 41σ，不像任何已知的物理过程。把它转成声音，是一段被拉得很长的呼吸。',
    metrics: anomalyMetrics('echo'),
    readings: anomalyReadings('echo'),
    position: [4300, 800, -9000],
    radius: 16,
    look: {
      kind: 'star',
      seed: 127,
      colorA: '#e0e3ff',
      colorB: '#8b9cff',
      colorC: '#4453c8',
      atmosphereColor: '#b9c0f4',
      atmosphereStrength: 1.4,
      cloud: 0,
      emissive: 2,
      roughness: 0.25,
      rings: null,
    },
    anomaly: true,
    featuredTargetId: 'echo',
    scanLabel: '深空异常 · 磁化中子星',
    signal: '窄带信号 · 1.420,405,751 Hz · 41σ',
    tags: ['磁化中子星', '脉冲信号', '引力波涟漪', '窄带信号'],
  },

  // ── 16 · 奇点（深空异常 · 复用 targets.ts）──────────────────────────────────
  {
    id: 'omega',
    index: '16',
    name: '奇点',
    en: 'OMEGA',
    epithet: TARGETS.omega.epithet,
    kind: 'blackhole',
    classification: '深空异常 · 超大质量黑洞 · 类克尔时空',
    tagline: TARGETS.omega.tagline,
    description:
      '一颗四百三十一万倍太阳质量的黑洞，把整个星系的黄昏拧成光圈。吸积盘里的气体被潮汐力撕碎，以接近光速旋转、加热，直到发出比恒星更冷的白；那些没有被吞没的光，被迫绕着它多走几圈，才终于抵达你的眼睛。',
    detail:
      '在它的边缘，时间成为一种地貌，直线是幻觉，过去与未来在光子环上重叠。我们把爱因斯坦场方程铺展成一张巨大的膜，看它们沿引力滑落，在视界边缘失去边界——像一句尚未写完的句子。',
    metrics: anomalyMetrics('omega'),
    readings: anomalyReadings('omega'),
    position: [-4800, 1000, -10500],
    radius: 48,
    look: {
      kind: 'rock',
      seed: 131,
      colorA: '#0b0a10',
      colorB: '#3c2a1c',
      colorC: '#ffb066',
      atmosphereColor: '#e9b37d',
      atmosphereStrength: 1.2,
      cloud: 0,
      emissive: 1.1,
      roughness: 0.2,
      rings: null,
    },
    anomaly: true,
    featuredTargetId: 'omega',
    scanLabel: '深空异常 · 超大质量黑洞',
    signal: '吸积流谱 · 0.34—8.2 keV · 红移 0.02',
    tags: ['事件视界', '引力透镜', '时空方程', '吸积盘'],
  },
  // ── 17 · 远客（周期彗星 · 绕烛龙开普勒椭圆轨道） ─────────────────────────
  {
    id: 'pilgrim',
    index: '17',
    name: '远客',
    en: 'PILGRIM',
    epithet: '把冰烧成尾巴的旅人',
    kind: 'comet',
    classification: '周期性彗星 · 高偏心率轨道',
    tagline: '它绕烛龙一圈，要走过二十个世纪那么长的夜。',
    description:
      '远客是一颗从奥尔特云边缘折返的周期彗星：十一公里长的脏雪核，每秒都在向太阳一侧喷出水汽、二氧化碳与尘埃。靠近近日点时，它会在烛龙身边展开两条尾巴——笔直的电离尾，和被光压揉弯的尘埃尾。',
    detail:
      '它的轨道半长轴 2,800u、偏心率 0.50、周期 1,200 秒，轨道面倾斜 17.2°。随着它沿椭圆轨道持续运行，实时距离与方位都会变化；尾部的亮度和长度也会随距烛龙的距离一起呼吸。',
    metrics: [
      { label: '核直径', value: '11.4', unit: 'km' },
      { label: '轨道周期', value: '1,200', unit: 's' },
      { label: '近日点', value: '1,400', unit: 'u' },
      { label: '偏心率', value: '0.50' },
    ],
    readings: [
      { label: '偏心率 / ECCENTRICITY', value: '0.50' },
      { label: '半长轴 / SEMI-MAJOR', value: '2,800 u' },
      { label: '轨道倾角 / INCLINATION', value: '17.2°' },
      { label: '挥发物 / VOLATILES', value: 'H₂O · CO₂ · OH⁺' },
    ],
    position: [PILGRIM0.x, PILGRIM0.y, PILGRIM0.z],
    radius: 7,
    look: {
      kind: 'ice',
      seed: 97,
      colorA: '#d8f1ff',
      colorB: '#7fb8ea',
      colorC: '#fff4df',
      atmosphereColor: '#b6e6ff',
      atmosphereStrength: 0.9,
      cloud: 0.2,
      emissive: 0.35,
      roughness: 0.3,
      rings: null,
    },
    anomaly: true,
    featuredTargetId: 'pilgrim',
    scanLabel: '深空成像 · 周期彗星',
    signal: 'OH 脉泽 1.665 GHz · 喷流 0.82 km/s · 周期 20 min',
    tags: ['周期彗星', '离子尾', '尘埃尾', '彗发', '奥尔特云来客'],
    orbit: PILGRIM_ORBIT,
  },
];

/** id → FlightBody 的只读索引，供扫描与 HUD 高频查询。 */
const FLIGHT_BODY_BY_ID: ReadonlyMap<string, FlightBody> = new Map(
  FLIGHT_BODIES.map((body) => [body.id, body] as const),
);

/** 按 id 取天体；未知 id 返回 undefined。 */
export function getFlightBody(id: string): FlightBody | undefined {
  return FLIGHT_BODY_BY_ID.get(id);
}

/** 兼容 task 措辞的别名：getBody(id) === getFlightBody(id)。 */
export function getBody(id: string): FlightBody | undefined {
  return FLIGHT_BODY_BY_ID.get(id);
}

/** 恒星烛龙（FLIGHT_BODIES[0]），总是存在。 */
export function getStar(): FlightBody {
  return FLIGHT_BODIES[0];
}
