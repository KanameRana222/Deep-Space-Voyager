<div align="center">

# 深空旅者 · Deep Space Voyager

**把一艘探索船开进浏览器里的烛龙星系。**

第一人称驾驶舱 · 17 个程序化天体 · 7 处电影级 Deep Scan 深空成像 · 实时世界坐标引力透镜黑洞

[![在线体验](https://img.shields.io/badge/LIVE-universe.raana.cn-ffcf8a?style=for-the-badge)](https://universe.raana.cn)
[![React 18](https://img.shields.io/badge/React-18-61dafb?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![Three.js r170](https://img.shields.io/badge/Three.js-r170-000000?style=flat-square&logo=three.js&logoColor=white)](https://threejs.org)
[![TypeScript 5.7](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite 6](https://img.shields.io/badge/Vite-6-646cff?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev)

### [▸ 立即进入 · universe.raana.cn](https://universe.raana.cn)

</div>

![开场舰桥：舷窗除霜后的真实驾驶舱与织环](docs/screenshots/awaken-bridge.webp)

> **English TL;DR** — Deep Space Voyager is a browser-native, first-person deep-space observatory: a 20-second cinematic awakening, an inertial cockpit, 17 procedurally rendered bodies around the star Zhulong, and seven full-screen Deep Scan views — including a per-pixel, world-space Schwarzschild-lensing black hole. No install, no backend. Best on desktop Chrome or Edge.

## 这是什么

**深空旅者（Deep Space Voyager）** 是一场可以直接在浏览器里玩的深空航行。没有下载、没有登录、没有后端——打开 [universe.raana.cn](https://universe.raana.cn)，在 20.8 秒的开场里醒来，然后坐进飞船驾驶舱，从第一人称视角飞越恒星、行星、卫星、小行星带、脉冲星、黑洞和一颗绕恒星运行的周期彗星。

你可以凭惯性飞行、用准星锁定天体、跃迁到星系另一头；也可以把目标交给 **Deep Scan 深空成像**——七套全屏电影级 GLSL 场景，用滚轮推进分镜，从一整颗恒星推到黑子与日珥，从轨道降到夜光海岸与极光，或者贴近一颗真正的引力透镜黑洞。

所有天体、星空、吸积盘、扫描场景与音效都在浏览器里程序化生成；唯一的外部美术资源是驾驶舱结构底图 `public/assets/cockpit.webp` 与开源字体。

## 你会看到

- **20.8 秒一镜到底的开场**：低温苏醒的结霜舱盖 → 零重力走廊 → 气密舱门 → 舰桥除霜 → 主引擎点火 → 片名淡出，把驾驶权交回你的手里。可点击「跳过开场」或按 `Esc`。
- **真的有惯性的第一人称飞行**：鼠标给角冲量，机身会继续滑行；W/S 油门有引擎 spool；`Shift` 两段式加速，按住约 2 秒进入 **超光速** 隧道；`↑` 可以一直翻过天顶（无俯仰上限）。
- **一套完整的生存循环**：恒星日冕、磁星辐射、黑洞潮汐、碰撞都会伤船；船体归零是 `SIGNAL LOST`，可以从航标重新接入。无推力时 RCS 会自动反推悬停；燃料可在气态/冰巨星附近或按住 `R` 补充。
- **17 个有名字的天体**：从 G2V 主星「烛龙」到 4.31×10⁶ 倍太阳质量的黑洞「奇点」，再到绕烛龙做开普勒椭圆运动的第 17 号天体「远客」周期彗星。星表距离实时变化，轨道周期 1,200 秒。
- **7 套 Deep Scan**：奇点、瀚海、织环、回声、烛龙、苍苔、远客——各有一套全屏专用 shader 与分镜，不是同一个滤镜换颜色。
- **一个真正位于世界里的黑洞（OMEGA）**：不是 billboard，也不是贴图动画。每帧从相机位置发射世界射线，对 Schwarzschild 零测地线做 RK4 积分；盘面固定在世界坐标中，绕飞、俯视或从背面看，遮挡、视差与引力透镜都由几何自然产生。
- **驾驶舱与导览**：五块随航电实时刷新的仪表屏、可点击的星表目录、目标锁定卡、航行日志与七份 Deep Scan 档案；按 `H` 可隐藏 HUD 沉浸观影。
- **画质与无障碍**：auto / high / balanced / performance 四档；支持省电/减弱动态偏好；有键盘焦点与移动端竖屏排版。

## 一段 60 秒的航线

1. 打开 **[universe.raana.cn](https://universe.raana.cn)**，点击「唤醒」或按回车；等开场自然播完（20.8s），或按 `Esc` 直接进驾驶舱。
2. 点击画面接管鼠标。把准星移到任意天体上，右侧会出现它的目标卡；现在按 **`F`**——第一站推荐 **烛龙**：看米粒组织、黑子群、日珥与 CME。**滚轮**推进分镜，`Esc` 返回驾驶舱。
3. 点右侧 **星图目录** 任意一行，或者把准星对准目标按 **`G`** 跃迁。推荐第二站 **奇点**：到站后按 `X` 收起目标卡，看黑洞的吸积盘与光影随你转向而变化；再按 `F` 可以看它不是「飞进去」的视角，而是 Deep Scan 的完整构图。
4. 试试 `T` 下一个目标、`Z` 光学变焦、`Shift` 超光速；去 **苍苔** 看夜光海岸与极光，或去 **远客** 追一颗会动的彗星。

## 深空成像 · Deep Scan

七套场景各有完全不同的画面与 0→1 的电影分镜。开场后默认停在 62%，可以滚动鼠标继续推进到 100%，也可以随时 `Esc` 返回。

| 目标 | 你会看到 |
| --- | --- |
| **奇点 OMEGA** · 黑洞 | 引力透镜双像、光子环、体积吸积盘，以及沿测地线弯折的「未写之律」；飞行中也可从任意角度看到真实透镜 |
| **烛龙 ZHULONG** · 恒星 | G2V 光球米粒、黑子群 AR-2177 的本影/半影/亮桥、日珥磁环、色球、日冕流与 CME / 耀斑 |
| **苍苔 VERDANT** · 宜居行星 | 松石浅海、珊瑚礁、翡翠群岛、季风涡旋与风暴眼、暖金晨昏线、夜光海岸、极光帘与云内雷暴 |
| **远客 PILGRIM** · 周期彗星 | 脏冰核 SDF 掠核、冰裂与霜脉、喷流、彗发、青蓝直线离子尾与弯曲金白尘埃尾 |
| **瀚海 AURELIA** · 海洋行星 | 洋流、风暴与极光交织的蓝金星海 |
| **织环 VESPER** · 气态巨行星 | 琥珀色风暴带、星环密度波、环面投影与晨昏散射 |
| **回声 ECHO** · 脉冲星 | 高能脉冲星表面、磁层与喷流 |

| 烛龙 | 苍苔 | 远客 |
| --- | --- | --- |
| ![烛龙 Deep Scan](docs/screenshots/deepscan-zhulong.webp) | ![苍苔 Deep Scan](docs/screenshots/deepscan-verdant.webp) | ![远客 Deep Scan](docs/screenshots/deepscan-pilgrim.webp) |

## OMEGA：一个真正在世界坐标里的黑洞

飞行中的「奇点」没有使用任何 billboard、烘焙贴图或 LOD 假图。它是一个屏幕空间的世界坐标透镜 pass：

- 每个像素从真实相机位置与朝向发出一条世界射线；在相机—黑洞平面内用 RK4 积分 `u″ = 1.5u² − u`（近场 72 步 high / 48 balanced / 30 performance）。
- 吸积盘固定在一个世界朝向的盘面上，带吸积盘交点、Doppler 集束、引力红移、体积盘晕与解析光子环；逃逸光线按弯曲后的方向回采同一帧真实星野，视场外则采样实时天空 cubemap。
- 近场（距离约 1,100u 以内）是完整逐像素测地线，更远处是解析弱场偏折；没有切换用的贴图对象。
- 实测：1440×900 `high`，RTX 4070 Laptop 上到站 165fps（vsync 上限）；`r_s = 0.42R`，1.55R 的捕获半径照旧。

![飞行 OMEGA：世界坐标逐像素引力透镜](docs/screenshots/flight-omega.webp)

从四个世界视角看同一颗黑洞（到达 / 绕 90° / 俯视盘极 / 背面）：

![OMEGA 多角度](docs/screenshots/flight-omega-angles.webp)

![Deep Scan OMEGA 与飞行世界透镜对照](docs/screenshots/compare-omega-deepscan.webp)

## 更多画面

| 开场：零重力走廊 | 第一人称驾驶舱 | 织环近景 |
| --- | --- | --- |
| ![开场走廊](docs/screenshots/awaken-corridor.webp) | ![飞行驾驶舱](docs/screenshots/flight-hero.webp) | ![织环](docs/screenshots/flight-vesper.webp) |

| 超光速巡航 | 周期彗星远客 | 深海与极光 |
| --- | --- | --- |
| ![FTL](docs/screenshots/flight-ftl.webp) | ![远客](docs/screenshots/flight-comet.webp) | ![瀚海](docs/screenshots/flight-aurelia.webp) |

## 操作速查

| 输入 | 动作 |
| --- | --- |
| 点击画面 / `Esc` | 接管鼠标（第一人称转向） / 释放；也用于返回上一层 |
| `W` / `S` | 主引擎前推 / 后推（松开后保持推力；引擎有 spool） |
| 鼠标移动 / `↑` `↓` / `←` `→` / `Q` `E` / `A` `D` | 给机身角冲量 / 抬头低头（无上限）/ 偏航 / 滚转 |
| `Shift`（按住） | 两段式加速：超载，约 2 秒后进入超光速巡航；松开退出 |
| `Space` | 姿态阻尼刹车；`Z`（按住）光学变焦；`R`（按住）应急合成燃料 |
| `F` | 对当前准星目标打开 **Deep Scan / 深空扫描**（滚轮推进分镜） |
| `G` | 跃迁到准星目标（或星表当前目标）；`T` 选择下一目标 |
| `X` | 收起准星目标卡；`P` 暂停；`H` 隐藏/恢复 HUD；`M` 声音 |
| `?` 或 `K` | 打开完整飞行手册（含全部按键与指针行为） |

右侧 **星图目录** 里每一行都可以直接点击：锁定航向并立刻跃迁。星表当前高亮会跟随准星目标；`G` 跃迁后也会同步更新。星图打不开或触屏设备可用右下角移动端操作。

## 本地运行与部署

需要 Node.js 20+、pnpm 与支持 WebGL 2 的现代浏览器。

```bash
pnpm install
pnpm dev        # http://127.0.0.1:5173
pnpm build      # 输出静态站点到 dist/
pnpm preview    # http://127.0.0.1:4173
```

这是一个纯静态站点：把 `dist/` 交给任何静态托管即可。在线版本部署在 **[https://universe.raana.cn](https://universe.raana.cn)**。

**URL 参数**（可选）：`?intro=0` 跳过开场直入驾驶舱；`?body=omega` 指定初始天体（如 `zhulong` / `verdant` / `pilgrim`）；`?quality=high|balanced|performance|auto`；`?motion=reduce`。

**可选冒烟测试**：`pnpm verify` 会用本机 Edge 的 CDP（默认 `http://127.0.0.1:9222`，先以 `--remote-debugging-port=9222` 启动 Edge）对 `http://127.0.0.1:5173` 跑 7 项检查（17 个目录、彗星轨道、悬停、碰撞、重生、开场跳过、0 error）。

## 技术栈

- **React 18 + TypeScript 5.7 + Vite 6** 构建单页应用。
- **Three.js r170**：`src/flight/FlightEngine.ts` 的天空、17 个天体、星环、云壳、尘埃、特效与后处理（EffectComposer / UnrealBloom / 自定义 ACES / FTL 隧道）；`src/engine/VoyagerEngine.ts` 是 7 套 Deep Scan 的全屏场景引擎。
- **GLSL ES 1.00 / WebGL 2**：约 20 个手写场景 shader；世界坐标 Schwarzschild 透镜在 `src/flight/blackholeLens.glsl`。
- **Canvas 2D + WebAudio**：五块驾驶舱仪表屏与瞄准 HUD，开场配乐、引擎、跃迁与扫描音效均为程序化合成（`src/audio/`）。
- **@fontsource-variable**：内嵌字体（Cormorant Garamond / Manrope / JetBrains Mono / Noto Serif SC）。
- 无后端、无追踪、无登录；没有运行时外部图片、模型或音频请求。

## 仓库结构

```text
src/                        应用源码（TypeScript + React + GLSL）
  flight/                   第一人称飞行引擎、17 个天体、世界坐标黑洞透镜、彗星、FTL、HUD
  engine/                   7 套 Deep Scan 的全屏场景引擎与程序化公式图集
  components/               Awakening、飞行 HUD、AnomalyScan、星表、设置与手册
  styles/                   CSS（界面、飞行 HUD、开场、响应式）
  audio/                    WebAudio 合成
  data/                     7 套 Deep Scan 的文本、指标与配色档案
docs/screenshots/           34 张 webp，README 用图（2.9 MB）
public/assets/              驾驶舱底图 cockpit.webp、社交分享封面 og-cover.webp
scripts/smoke.mjs           轻量 Playwright-CDP 冒烟（pnpm verify）
CHANGELOG.md                v3.1 → v3.6 的开发与验收记录（偏开发者向）
verification/               本地设计/验收存档（约 582 MB；.gitignore 已忽略）
```

**关于 `docs/` 与 `verification/` 是否影响构建：**

- **构建/运行不需要它们中的任何一个。** TypeScript 只编译 `src/` 与 `vite.config.ts`，Vite 也不读取 `docs/` 或 `verification/`；删除它们不会影响 `pnpm dev`、`pnpm build` 或线上功能。
- **`docs/screenshots/` 只是本 README 的图片素材**（34 张 webp，2.9 MB，相对路径引用）；不运行业务逻辑，但删掉会让本文图片失效，所以建议随仓库保留。
- **`verification/` 是开发期间的验收存档**（约 582 MB 的截图、设计对照、探针脚本与旧预览），不参与构建、也不被 `src` 引用；已写在 `.gitignore` 中，不会进入 GitHub 仓库。本地可以保留或删除。

## 说明与边界

- 面向桌面 Chrome / Edge 与 1440×900 以上的 `high` 画质调校；移动端有竖屏排版，但完整体验仍建议桌面端。
- 使用 WebGL 2；不支持时会给出静态简报回退页（`src/components/Fallback.tsx`）。
- OMEGA 近场（约 1,100u 内）是全屏逐像素测地线；更远处是解析弱场近似（此时阴影只有几十像素）。吸积盘内缘取到 2.35 r_s；强引力下阴影周边会有前后盘面的亮弧与泛光。
- 远客的轨道是确定性开普勒解析解（a=2,800u、e=0.5、T=1,200s），不是 N 体引力模拟。
- Deep Scan 是可滚动的电影化程序场景，不是天文观测数据；目标是「看起来像」，不是科学精度。
- 打开开场声音前需要一次用户手势（点击「唤醒」）；移动端主菜单与截图布局以 390×844 验证。

## 开发记录

项目从观测台 v1 一路长成现在的驾驶舱体验：Deep Scan 四套 → 七套，飞行天体从共享材质 → 专门模型 → 世界坐标透镜，开场与 FTL 也重写过几轮。逐轮细节、验收数字与截图证据都在 **[CHANGELOG.md](CHANGELOG.md)**。

---

<div align="center">

**Deep Space Voyager · 深空旅者**  
[universe.raana.cn](https://universe.raana.cn) · Made for the quiet between stars.

</div>
