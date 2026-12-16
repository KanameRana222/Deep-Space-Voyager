export type TargetId = 'omega' | 'aurelia' | 'vesper' | 'echo' | 'zhulong' | 'verdant' | 'pilgrim';

export interface Metric {
  label: string;
  en: string;
  value: string;
  unit?: string;
}

export interface Spec {
  label: string;
  value: string;
}

export interface ScrollBeat {
  at: number;
  no: string;
  kicker: string;
  title: string;
  body: string;
}

export interface SignalReading {
  label: string;
  value: string;
  note: string;
  kind: 'waveform' | 'spectrum' | 'pulse';
  seed: number;
}

export interface TargetData {
  id: TargetId;
  index: string;
  en: string;
  cn: string;
  epithet: string;
  epithetEn: string;
  designation: string;
  classification: string;
  distance: string;
  distanceUnit: string;
  tagline: string;
  intro: string;
  dossier: string[];
  metrics: Metric[];
  details: Spec[];
  beats: ScrollBeat[];
  signal: SignalReading;
  quote: string;
  quoteSource: string;
  accent: string;
  accentSoft: string;
  accentRgb: [number, number, number];
  flare: { x: number; y: number; color: [number, number, number]; strength: number };
  hotspot: { desktop: [number, number]; mobile: [number, number] };
  exposure: number;
  sky: { ra: string; dec: string; field: string };
  sound: number[];
  tags: string[];
}

export const TARGET_ORDER: TargetId[] = ['omega', 'aurelia', 'vesper', 'echo', 'zhulong', 'verdant', 'pilgrim'];

export const TARGETS: Record<TargetId, TargetData> = {
  omega: {
    id: 'omega',
    index: '01',
    en: 'OMEGA',
    cn: '奇点',
    epithet: '未写之律',
    epithetEn: 'THE UNWRITTEN LAW',
    designation: 'DSV–Ω / 001',
    classification: '超大质量黑洞 · 类克尔时空',
    distance: '26,670',
    distanceUnit: '光年',
    tagline: '在事件视界之外，光学会了弯曲。',
    intro: '一颗四百三十一万倍太阳质量的黑洞，把整个星系的黄昏拧成光圈。数学在这里弯曲，公式沿着引力滑落，成为它最后的边疆。',
    dossier: [
      '它不发光。我们看见的，是它在周围点燃的最后一圈黄昏——吸积盘里的气体被潮汐力撕碎，以接近光速的速度旋转、加热，直至发出比恒星更冷的白。',
      '在它的边缘，时间成为一种地貌。直线是幻觉，过去与未来在光子环上重叠；那些没有被吞没的光，被迫绕着它多走几圈，才终于抵达你的眼睛。',
      '我们把爱因斯坦场方程铺展成一张巨大的膜，看它们沿着引力梯度滑落。公式在视界边缘失去边界，像一句尚未写完的句子。观测日志里，我们称它为「奇点」。'
    ],
    metrics: [
      { label: '距离', en: 'DISTANCE', value: '26,670', unit: 'ly' },
      { label: '质量', en: 'MASS', value: '4.31×10⁶', unit: 'M☉' },
      { label: '事件视界', en: 'SCHWARZSCHILD R', value: '0.082', unit: 'AU' },
      { label: '吸积盘温度', en: 'DISK TEMP', value: '1.2×10⁷', unit: 'K' }
    ],
    details: [
      { label: '自旋参数 / SPIN', value: 'a* 0.94' },
      { label: '光子层 / PHOTON SPHERE', value: '1.5 rₛ' },
      { label: '盘面倾角 / INCLINATION', value: '13.7°' },
      { label: '观测历元 / EPOCH', value: 'J2026.42' }
    ],
    beats: [
      { at: 0.08, no: '01', kicker: 'GRAVITY', title: '引力之井', body: '先抵达的不是光，而是沉默。吸积盘以近光速旋转，把整个星系的黄昏拧成一圈燃烧的年轮。' },
      { at: 0.30, no: '02', kicker: 'LENSING', title: '光的弯路', body: '在这里，直线是一种幻觉。每一束经过的光都被时空弯折，于是你同时看见了它的正面、背面，和它从未走过的路。' },
      { at: 0.55, no: '03', kicker: 'THE LAW', title: '未写之律', body: '爱因斯坦场方程铺展成一张巨大的膜。δgμν 的涟漪沿着引力梯度滑落，公式失去边界，坠向视界。' },
      { at: 0.80, no: '04', kicker: 'HORIZON', title: '视界之外', body: '任何问题都无法穿过事件视界。它只负责让答案绕行。你正在注视宇宙里最深的一处留白。' }
    ],
    signal: { label: '吸积流谱 / ACCRETION SPECTRUM', value: '0.34 — 8.2 keV', note: '连续谱 · 多普勒展宽 · 红移 0.02', kind: 'spectrum', seed: 7 },
    quote: '「我们测量了它的质量、自旋和温度，却始终无法测量它吞下的那部分时间。」',
    quoteSource: '观测手记 011 · 第 4 次遮罩校准后',
    accent: '#e9b37d',
    accentSoft: '#f6d7b8',
    accentRgb: [0.94, 0.65, 0.39],
    flare: { x: 0.62, y: 0.46, color: [1.0, 0.61, 0.31], strength: 0.27 },
    hotspot: { desktop: [0.61, 0.47], mobile: [0.5, 0.43] },
    exposure: 1.0,
    sky: { ra: '17h 45m 40.0s', dec: '−29° 00′ 28″', field: 'GALACTIC CORE / WINDOW 04' },
    sound: [43.65, 65.41, 98.0],
    tags: ['事件视界', '引力透镜', '时空方程', '吸积盘']
  },
  aurelia: {
    id: 'aurelia',
    index: '02',
    en: 'AURELIA',
    cn: '瀚海',
    epithet: '潮汐的母语',
    epithetEn: 'THE TIDAL TONGUE',
    designation: 'DSV–A / 002',
    classification: '海洋系外行星 · 潮汐锁定',
    distance: '41.2',
    distanceUnit: '光年',
    tagline: '整颗星球只有一片海洋，和永远停在晨昏线上的风暴。',
    intro: '一颗被潮汐锁定的海洋世界。白昼永远停在一侧，另一侧的海面，则亮着细小而安静的蓝光。',
    dossier: [
      '在红矮星「LACRIMA」的怀抱里，AURELIA 的自转与公转锁死在 28.4 天。它永远用同一面朝向恒星，另一半则凝望永夜。',
      '白昼的海洋被恒星风推成缓慢旋转的风暴眼，海水在云层下闪烁着青绿色的光。入夜之后，另一种光悄悄浮上来——那是浮游生物沿着洋流写下的句子，像一张被海水轻轻擦亮的星图。',
      '我们收不到它的语言，只收到潮汐。每 28.4 天，它向恒星伸出一个浪头，又缓缓收回。那大概是宇宙里最温柔的问候。'
    ],
    metrics: [
      { label: '距离', en: 'DISTANCE', value: '41.2', unit: 'ly' },
      { label: '半径', en: 'RADIUS', value: '1.18', unit: 'R⊕' },
      { label: '海洋覆盖', en: 'OCEAN', value: '96.8', unit: '%' },
      { label: '表面温度', en: 'SURFACE', value: '11—46', unit: '°C' }
    ],
    details: [
      { label: '母恒星 / HOST', value: 'LACRIMA · K2V' },
      { label: '公转周期 / ORBIT', value: '28.4 d（锁定）' },
      { label: '重力 / GRAVITY', value: '0.94 g' },
      { label: '大气 / ATMOSPHERE', value: 'N₂ · O₂ · H₂O' }
    ],
    beats: [
      { at: 0.08, no: '01', kicker: 'TIDAL LOCK', title: '潮汐的母语', body: '在红矮星的怀抱里，海洋星球被潮汐锁定。向着恒星的一面永远白昼，另一半永远凝望黑夜。' },
      { at: 0.30, no: '02', kicker: 'DAYSTORM', title: '永昼风暴', body: '恒星风把云层卷成一座缓慢旋转的台风眼。闪电在风暴中诞生，又在日出前熄灭。' },
      { at: 0.55, no: '03', kicker: 'NIGHT SEA', title: '夜侧的星图', body: '当白昼退去，海面亮起细小的蓝光。那是浮游生物写下的洋流，是这颗星球唯一的语言。' },
      { at: 0.80, no: '04', kicker: 'TERMINATOR', title: '晨昏线上', body: '在永恒的白昼与永恒的黑夜之间，只有一条窄窄的晨昏线。这里，海与天交换呼吸。' }
    ],
    signal: { label: '生物荧光频带 / BIOLUME BAND', value: '472 — 498 nm', note: '周期性微光 · 与潮汐相位同步', kind: 'waveform', seed: 19 },
    quote: '「它不会说话。但潮汐替它记住了一切。」',
    quoteSource: '观测手记 026 · 夜侧轨道 3',
    accent: '#95d6de',
    accentSoft: '#d5eef0',
    accentRgb: [0.55, 0.82, 0.87],
    flare: { x: 0.87, y: 0.33, color: [1.0, 0.80, 0.56], strength: 0.25 },
    hotspot: { desktop: [0.61, 0.47], mobile: [0.5, 0.43] },
    exposure: 1.0,
    sky: { ra: '04h 12m 06.4s', dec: '−18° 44′ 12″', field: 'CIRCINUS / WINDOW 02' },
    sound: [49.0, 73.42, 110.0],
    tags: ['潮汐锁定', '海洋世界', '夜侧生物荧光', '大气散射']
  },
  vesper: {
    id: 'vesper',
    index: '03',
    en: 'VESPER',
    cn: '织环',
    epithet: '群星的年轮',
    epithetEn: 'RINGS OF TIME',
    designation: 'DSV–V / 003',
    classification: '环带气态巨行星 · 暖海王星',
    distance: '1,284',
    distanceUnit: '光年',
    tagline: '一圈冰，绕着风暴走了四十亿年。',
    intro: '一颗逆光中的环带巨行星。赭金色的风暴、四十亿岁的冰环，以及一条把光切成两半的晨昏线。',
    dossier: [
      'VESPER 的云顶没有陆地，只有以数倍音速奔涌的急流。赭石、琥珀与骨白的云带被撕成细丝，环绕着一场比地球还大的风暴缓慢旋转。',
      '它的环由亿万块冰与岩石组成，从 74 万公里铺展到 188 万公里。每一道环缝都是一颗卫星的引力留下的空白，每一圈密度波都是一次尚未结束的碰撞。',
      '当恒星沉入行星背后，整个环系会被逆光照亮。冰屑把光散射到镜头里，像一张绷紧的弦被轻轻拨动。那一刻，你会误以为宇宙正在哼唱。'
    ],
    metrics: [
      { label: '距离', en: 'DISTANCE', value: '1,284', unit: 'ly' },
      { label: '质量', en: 'MASS', value: '0.87', unit: 'M♃' },
      { label: '环系半径', en: 'RING SPAN', value: '74—188', unit: '10³ km' },
      { label: '云顶温度', en: 'CLOUD TOP', value: '−178', unit: '°C' }
    ],
    details: [
      { label: '自转周期 / ROTATION', value: '10h 42m' },
      { label: '云顶风速 / WINDS', value: '1,840 km/h' },
      { label: '环面倾角 / RING PLANE', value: '26.7°' },
      { label: '系统年龄 / AGE', value: '4.1 Gyr' }
    ],
    beats: [
      { at: 0.08, no: '01', kicker: 'RINGS', title: '群星的年轮', body: '一圈冰，绕着风暴走了四十亿年。每一道环缝，都是一颗卫星留下的脚印。' },
      { at: 0.30, no: '02', kicker: 'STORMS', title: '氢与风暴', body: '在零下百度的云顶，急流以数倍于音速的速度奔涌。赭金的条纹，是时间刻下的年轮。' },
      { at: 0.55, no: '03', kicker: 'SHADOW', title: '巨人的影子', body: '行星把影子投在环上，环又把细碎的阴影撒回云层。光在两颗天体之间来回踱步。' },
      { at: 0.80, no: '04', kicker: 'BACKLIGHT', title: '逆光的环', body: '当恒星沉入行星背后，冰屑被逆光照亮。那一刻，整个环系像一张绷紧的弦，轻轻震动。' }
    ],
    signal: { label: '环系热辐射 / THERMAL ECHO', value: '58 — 94 K', note: '远红外 · 环缝共振周期 6.2 h', kind: 'spectrum', seed: 33 },
    quote: '「我们以为自己在看一颗行星，后来才发现，是它在看守一圈比文明更古老的冰。」',
    quoteSource: '观测手记 038 · 逆光窗口',
    accent: '#ecc78c',
    accentSoft: '#f8e6c8',
    accentRgb: [0.92, 0.73, 0.48],
    flare: { x: 0.73, y: 0.44, color: [1.0, 0.73, 0.42], strength: 0.38 },
    hotspot: { desktop: [0.61, 0.46], mobile: [0.5, 0.43] },
    exposure: 1.0,
    sky: { ra: '21h 08m 33.7s', dec: '+07° 31′ 09″', field: 'AQUILA / WINDOW 06' },
    sound: [36.71, 55.0, 82.41],
    tags: ['冰质环系', '纬向风暴', '逆光日食', '环影']
  },
  echo: {
    id: 'echo',
    index: '04',
    en: 'ECHO',
    cn: '回声',
    epithet: '有人在黑暗里回答',
    epithetEn: 'SOMETHING ANSWERED',
    designation: 'DSV–E / 004',
    classification: '磁化中子星 · 未分类信号源',
    distance: '3,612',
    distanceUnit: '光年',
    tagline: '每 1.407 秒，它向宇宙眨一次眼。',
    intro: '一颗 1.407 秒自转一次的磁星，和一个不该出现在自然界的节拍。它像一座黑夜里亮着的灯塔，耐心地等待回应。',
    dossier: [
      'ECHO 是一颗质量 1.62 倍太阳、半径只有十余公里的中子星。它的磁场比地球强一千万亿倍，把两极的粒子加速到接近光速，射出两道冰冷的光柱。',
      '每 1.407 秒，光柱扫过我们的方向。三千年来，脉冲从未失约。但真正令人在意的，是脉冲之间的静默——那里藏着一段周期极稳的窄带信号，信噪比 41σ，不像任何已知的天体物理过程。',
      '研究组曾把这段信号转成声音。它听起来像一段被拉得很长的呼吸：吸，停，呼，再停。于是我们在档案里写下：「回声」。我们还不确定，是它在回答，还是我们终于学会了提问。'
    ],
    metrics: [
      { label: '距离', en: 'DISTANCE', value: '3,612', unit: 'ly' },
      { label: '自转周期', en: 'SPIN PERIOD', value: '1.407', unit: 's' },
      { label: '磁场强度', en: 'B-FIELD', value: '2.4×10¹⁴', unit: 'G' },
      { label: '信号信噪比', en: 'SIGNAL S/N', value: '41', unit: 'σ' }
    ],
    details: [
      { label: '质量 / MASS', value: '1.62 M☉' },
      { label: '频段 / CARRIER', value: '1.42 GHz' },
      { label: '脉冲宽度 / WIDTH', value: '38 ms' },
      { label: '坐标 / COORD', value: 'J1907+0912' }
    ],
    beats: [
      { at: 0.08, no: '01', kicker: '1.407s', title: '1.407 秒', body: '每 1.407 秒，它向宇宙眨一次眼。三千年里，从未错过任何一个节拍。' },
      { at: 0.30, no: '02', kicker: 'LIGHTHOUSE', title: '灯塔', body: '两极的磁层像两座看不见的灯塔，将粒子加速到接近光速。光束扫过深空，也扫过你。' },
      { at: 0.55, no: '03', kicker: 'THE PATTERN', title: '不是自然形成', body: '在脉冲的静默之间，藏着一段周期极稳的窄带信号。它的语法不属于任何已知天体。' },
      { at: 0.80, no: '04', kicker: 'REPLY', title: '谁在回答', body: '你把耳朵贴近宇宙的底噪。那一刻，回声又响了一次——比上一次，近了一点。' }
    ],
    signal: { label: '窄带信号 / NARROW BAND', value: '1.420,405,751 Hz', note: '周期 1.407 s · 脉冲宽度 38 ms · 41σ', kind: 'pulse', seed: 51 },
    quote: '「我们听了三千年，才第一次听见有人停顿。」',
    quoteSource: '观测手记 054 · 深空信号组',
    accent: '#b9c0f4',
    accentSoft: '#e0e3ff',
    accentRgb: [0.67, 0.72, 0.95],
    flare: { x: 0.6, y: 0.48, color: [0.68, 0.79, 1.0], strength: 0.31 },
    hotspot: { desktop: [0.6, 0.48], mobile: [0.5, 0.43] },
    exposure: 1.0,
    sky: { ra: '19h 07m 44.1s', dec: '+09° 12′ 06″', field: 'AQUILA / WINDOW 09' },
    sound: [55.0, 82.41, 123.47],
    tags: ['磁化中子星', '脉冲信号', '引力波涟漪', '窄带信号']
  }
,
  zhulong: {
    id: 'zhulong',
    index: '05',
    en: 'ZHULONG',
    cn: '烛龙',
    epithet: '不落的灯塔',
    epithetEn: 'THE UNFALLING LIGHTHOUSE',
    designation: 'DSV–ZL / 005',
    classification: 'G2V 主序星 · 星系引力中心',
    distance: '5,640',
    distanceUnit: 'u',
    tagline: '它睁开眼，整个星系便有了白昼。',
    intro: '一颗正值壮年的 G2V 恒星。它的光球在十一年的周期里缓慢呼吸，日冕在极区撕开两道常亮的冠流；整个星系的每一段航路，都从这团光开始丈量。',
    dossier: [
      '光球表面是一锅永远沸腾的等离子汤：米粒组织有德国那么大，黑子群比整个苍苔大陆更宽，而每一道日珥磁环，都在把数以亿吨计的物质抛向百万公里的高空。',
      '日冕的温度是光球的两百倍。没有人能完整解释这笔多出来的能量账，只知道磁场像一张被拧紧的弓，每隔十一年就会松开一次。',
      '导航员把它叫作「不落的灯塔」：只要还能看见烛龙，就知道回家的方向。观测日志里，它是整张星表唯一的原点。'
    ],
    metrics: [
      { label: '表面温度', en: 'PHOTOSPHERE', value: '5,780', unit: 'K' },
      { label: '质量', en: 'MASS', value: '1.02', unit: 'M☉' },
      { label: '直径', en: 'DIAMETER', value: '1.39×10⁶', unit: 'km' },
      { label: '日冕温度', en: 'CORONA', value: '1.9×10⁶', unit: 'K' }
    ],
    details: [
      { label: '光谱型 / SPECTRAL CLASS', value: 'G2V' },
      { label: '自转周期 / ROTATION', value: '25.4 d' },
      { label: '光变周期 / CYCLE', value: '11.3 yr' },
      { label: '宜居带 / HABITABLE ZONE', value: '0.94 — 1.37 AU' }
    ],
    beats: [
      { at: 0.08, no: '01', kicker: 'PHOTOSPHERE', title: '光球', body: '你看到的不是一颗星，而是一层五百公里厚的、正在沸腾的等离子海洋。每一个气泡都比苍苔大陆更宽。' },
      { at: 0.30, no: '02', kicker: 'GRANULATION', title: '米粒组织', body: '热对流在光球上绣出一张永不重复的地图。升起处发白，沉降处发暗；这张地图每八分钟就全部作废重画。' },
      { at: 0.55, no: '03', kicker: 'MAGNETIC ARCADE', title: '日珥磁环', body: '被磁场拧紧的等离子体沿着看不见的弧线滑行，形成一条横跨数十个地球直径的拱桥。桥的两端，都埋在星体的影子里。' },
      { at: 0.80, no: '04', kicker: 'CORONA', title: '日冕', body: '一百万公里之外，温度不降反升。炽白的冕流沿着极区向外张开，像一对看不见的翅膀，把烛龙的光送进整个行星系。' }
    ],
    signal: { label: '光球谱 / PHOTOSPHERE SPECTRUM', value: '577.8 nm', note: '铁吸收线 · 黑子群 AR-2177 · 11.3 年周期', kind: 'spectrum', seed: 11 },
    quote: '「我们围着它转了四代人，才明白自己一直住在一颗星星的呼吸里。」',
    quoteSource: '观测手记 003 · 烛龙测光台',
    accent: '#ffc66d',
    accentSoft: '#ffe9bf',
    accentRgb: [1.0, 0.78, 0.43],
    flare: { x: 0.6, y: 0.46, color: [1.0, 0.73, 0.36], strength: 0.38 },
    hotspot: { desktop: [0.62, 0.48], mobile: [0.5, 0.43] },
    exposure: 1.0,
    sky: { ra: '00h 00m 00.0s', dec: '+00° 00′ 00″', field: 'HOME STAR / ORIGIN' },
    sound: [65.41, 98.0, 130.81],
    tags: ['G2V 主序星', '光球米粒', '日珥磁环', '日冕', '不落灯塔']
  },
  verdant: {
    id: 'verdant',
    index: '06',
    en: 'VERDANT',
    cn: '苍苔',
    epithet: '会呼吸的群岛',
    epithetEn: 'THE BREATHING ARCHIPELAGO',
    designation: 'DSV–VD / 006',
    classification: '青绿宜居行星 · 海洋与大陆',
    distance: '1,930',
    distanceUnit: 'u',
    tagline: '这里的每一阵风，都带着潮气和叶子的味道。',
    intro: '青翠的大陆、温暖的浅海与厚实的季风云层。季风把雨水从赤道带到高纬，森林沿河谷铺展成深绿的海；从轨道望去，整颗星球像一枚正在缓慢呼吸的翡翠。',
    dossier: [
      '浅海的松石色来自一代又一代珊瑚的骨灰。大陆边缘的潮汐带养育了成片的荧光藻，每到夜里就随着浪把整条海岸线点亮。',
      '大气里，氧与甲烷已经稳定共存了四十万年。季风把雨水从赤道送到高纬，在群山之间升起一片片白色的雷暴云；闪电照亮的地方，能看到森林一直长到云里。',
      '先遣站选在北半球的群岛，因为那里是整颗星球唯一听不到雷声的地方。观测员说，在那里能听见星球缓慢呼吸的回声。'
    ],
    metrics: [
      { label: '直径', en: 'DIAMETER', value: '13,900', unit: 'km' },
      { label: '海洋覆盖', en: 'OCEAN COVER', value: '71', unit: '%' },
      { label: '表面温度', en: 'SURFACE TEMP', value: '9 — 32', unit: '°C' },
      { label: '大气氧含量', en: 'OXYGEN', value: '23.4', unit: '%' }
    ],
    details: [
      { label: '大气 / ATMOSPHERE', value: 'N₂ · O₂ · H₂O' },
      { label: '自转周期 / ROTATION', value: '22.8 h' },
      { label: '表面重力 / GRAVITY', value: '0.92 g' },
      { label: '生态信号 / BIOSIGN', value: 'O₂ + CH₄ 共存' }
    ],
    beats: [
      { at: 0.08, no: '01', kicker: 'ARCHIPELAGO', title: '翡翠群岛', body: '大陆被浅海切成无数块碎玉，海湾是松石色的，河口是乳白色的。季风把云影投进海里，像一艘艘缓慢驶过的船。' },
      { at: 0.30, no: '02', kicker: 'MONSOON', title: '季风', body: '雨水从赤道一路被推向高纬，在群岛的屋顶上敲了一整夜。清晨，整片海洋都在冒蒸汽。' },
      { at: 0.55, no: '03', kicker: 'BIOLUMINESCENCE', title: '夜光海岸', body: '夜里，荧光藻顺着潮线亮起来，把黑色的海面镶成一圈蓝色的边。那不是灯，是整片浅海在呼吸。' },
      { at: 0.80, no: '04', kicker: 'BIOSIGN', title: '活着的证据', body: '氧气与甲烷在这层大气里共存了四十万年。没有哪张地质图能解释这种平衡——除非，有东西一直在维持它。' }
    ],
    signal: { label: '叶绿素红边 / RED EDGE', value: '0.76 μm', note: '氧-甲烷共存 · 雷暴活动 · 季风周期 214 d', kind: 'spectrum', seed: 71 },
    quote: '「我们找了一辈子另一个地球。可当它真的在窗外亮起来时，谁也不敢先说这就是答案。」',
    quoteSource: '先遣站手记 007 · 北半球群岛',
    accent: '#7fe0b0',
    accentSoft: '#c8ffe0',
    accentRgb: [0.50, 0.88, 0.69],
    flare: { x: 0.63, y: 0.46, color: [0.53, 0.90, 0.72], strength: 0.23 },
    hotspot: { desktop: [0.62, 0.48], mobile: [0.5, 0.43] },
    exposure: 1.0,
    sky: { ra: '22h 14m 08.5s', dec: '−18° 41′ 12″', field: 'VERDANT ARCHIPELAGO / WINDOW 12' },
    sound: [98.0, 146.83, 196.0],
    tags: ['青绿宜居', '浅海群岛', '荧光海岸', '季风雷暴', '氧甲烷共存']
  },
  pilgrim: {
    id: 'pilgrim',
    index: '07',
    en: 'PILGRIM',
    cn: '远客',
    epithet: '把冰烧成尾巴的旅人',
    epithetEn: 'THE WANDERER OF ICE AND FIRE',
    designation: 'DSV–PG / 007',
    classification: '周期性彗星 · 高偏心率轨道',
    distance: '4,460',
    distanceUnit: 'u',
    tagline: '它绕烛龙一圈，要走过二十个世纪那么长的夜。',
    intro: '一颗从奥尔特云边缘回头的脏雪球。每次掠过近日点，太阳把它的冰烧成两条长达数千里的尾巴：一条蓝得像电离的誓言，一条金白如被风揉碎的尘埃。',
    dossier: [
      '核只有十一公里，却牵着一条比行星更大的尾巴。太阳一加热，深埋在冰里的尘埃与水汽就沿着裂隙喷出来，在核的向阳面织成一圈彗发；再往外，太阳风把碎片梳成一条笔直的离子尾。',
      '离子尾永远指向背离太阳的方向，像一根被风拉长的蓝色琴弦；尘埃尾则慢一步，在轨道上拖出一条弯曲的、被阳光染成金白的扇面。因此它总有两条尾巴，一条写给太阳，一条写给过去。',
      '每隔二十分钟，它就在烛龙身边完成一次漫长的俯冲。我们已经记录到它第 0412 次归来——这次，它离我们只有一千七百六十个天文单位的沉默。'
    ],
    metrics: [
      { label: '核直径', en: 'NUCLEUS', value: '11.4', unit: 'km' },
      { label: '轨道周期', en: 'PERIOD', value: '20:00', unit: 'm:s' },
      { label: '近日点', en: 'PERIHELION', value: '1,400', unit: 'u' },
      { label: '尘埃/冰比', en: 'DUST / ICE', value: '0.61' }
    ],
    details: [
      { label: '偏心率 / ECCENTRICITY', value: '0.50' },
      { label: '半长轴 / SEMI-MAJOR', value: '2,800 u' },
      { label: '轨道倾角 / INCLINATION', value: '17.2°' },
      { label: '升交点 / ASCENDING', value: '43.0°' },
      { label: '近心点幅角 / ARGUMENT', value: '20.1°' },
      { label: '物质谱 / VOLATILES', value: 'H₂O · CO₂ · OH⁺' }
    ],
    beats: [
      { at: 0.08, no: '01', kicker: 'NUCLEUS', title: '十一公里的脏雪球', body: '它的核比一座城市还小，却是整条尾巴的心脏。冰与尘埃的比例是 0.61，像一块被反复冻住的黑色海绵。' },
      { at: 0.30, no: '02', kicker: 'COMA', title: '彗发', body: '太阳一靠近，核就开始出汗。水汽和尘埃从裂隙里喷出来，在向阳面织成一层比核宽十万倍的薄纱。' },
      { at: 0.55, no: '03', kicker: 'ION TAIL', title: '离子尾', body: '被紫外光剥去电子的气体，跟着太阳风笔直地逃向远方。它蓝得发冷，像一根被宇宙风拨响的琴弦。' },
      { at: 0.80, no: '04', kicker: 'DUST TAIL', title: '尘埃尾', body: '更重的尘埃慢了一拍，被太阳的光压弯成一条金白色的扇面。它的轨迹，就是它曾经走过的路。' }
    ],
    signal: { label: '羟基脉泽 / OH MASER', value: '1.665 GHz', note: '1665/1667 MHz 双线 · 喷流流速 0.82 km/s · 周期 20 min', kind: 'spectrum', seed: 97 },
    quote: '「彗星没有家。可是每年到了固定的时辰，它总会回来，把尾巴甩在烛龙的肩上。」',
    quoteSource: '观测手记 017 · 远客回归记录',
    accent: '#b9e6ff',
    accentSoft: '#e6f8ff',
    accentRgb: [0.65, 0.88, 1.0],
    flare: { x: 0.62, y: 0.48, color: [0.65, 0.88, 1.0], strength: 0.29 },
    hotspot: { desktop: [0.62, 0.47], mobile: [0.5, 0.43] },
    exposure: 1.0,
    sky: { ra: '04h 37m 12.4s', dec: '+18° 09′ 41″', field: 'PERIHELION PASS / WINDOW 17' },
    sound: [55.0, 82.41, 110.0],
    tags: ['周期彗星', '离子尾', '尘埃尾', '彗发', '奥尔特云来客']
  }

};

export const QUALITY_LABELS: Record<string, string> = {
  auto: '自动',
  high: '高质量',
  balanced: '均衡',
  performance: '性能'
};

export function getTarget(id: TargetId): TargetData {
  return TARGETS[id];
}

export function nextTargetId(id: TargetId, step: number): TargetId {
  const i = TARGET_ORDER.indexOf(id);
  return TARGET_ORDER[(i + step + TARGET_ORDER.length) % TARGET_ORDER.length];
}
