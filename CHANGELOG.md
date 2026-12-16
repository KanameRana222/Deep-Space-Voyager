# 开发日志 · Development Changelog

> 这里保留项目各轮的开发与验收记录（v3.1 → v3.6），内容偏开发/验收向。  
> 想了解项目本身、上手试玩或本地运行，请回到 [README.md](README.md)。  
> 在线体验：[universe.raana.cn](https://universe.raana.cn)

---

## Deep Space Voyager · 深空旅者 — Awakening / Deep-Field / Inertial Flight（v3.6）

这一轮只做你点的三件事：**把开场做成真正的科幻电影式序章**、**把飞行时的天体做到接近深空成像的精细度**、**把物理与操控惯性认真做出来**。按你的要求：没有碰原版缺项（18 类种子宇宙 / 虫洞 / 戴森球 / 开普勒公转 / cannon-es / 八叉树 / 3D 陀螺仪 等），也没有再开长篇 QA。

> **v3.1 追加修订（按你最新反馈）**
> - 开场统一到驾驶舱的黑紫金属 / 暖琥珀画风；走廊重画为真实的内部维护通道（更短），Bulkhead 改为 **BRIDGE ACCESS 内部气密门**。
> - **删掉泊位锁臂与遮光板卷帘门**：出生点改为深空孤船；舰桥用**舷窗电热除霜**清开视野；点火改为 AUTO-NAV HOLD RELEASED → MAIN DRIVE SPOOL → HANDOVER TO PILOT，不再有 DOCK / CLAMP。
> - 飞行 **OMEGA 使用 Deep Scan OMEGA 的同款吸积盘**（v3.3 起改为每帧实时 raytrace；见下方 v3.3 段），不再是行星环。
> - **修了再次点击无法隐藏光标的 bug**：Esc 释放后再点画面可重新 Pointer Lock；遇到浏览器短暂冷却会显示“再点一次”的提示并允许重试，不再永久失效。
> - **超光速重做**：12-tap 径向镜头拖影 + 极坐标等离子隧道 + 锐利星线 + 入口白闪冲击环 + 镜头摇摆 + HUD 读数（WARP FIELD / u/s / stability）。
> - **五屏 UI 的背景片已完全透明移除**：不再有歪的深色片，直接透出原 cockpit 玻璃。

> **v3.2 新增（按你最新要求）**
> - 新增第 17 个天体「**远客 PILGRIM**」：11.4km 脏雪核，绕烛龙做开普勒椭圆周期运动（a=2,800u，e=0.50，T=1,200s，倾角 17.2°）；实时位置/距离/轨道线；飞行视觉=3D 多叶冰核 + 彗发 + 5 道喷流 + 直线青蓝离子尾（9 条流丝）+ 弯曲金白尘埃尾（6 层丝带+尘粒），亮度随日距呼吸；跃迁按到达时刻预测落点并重新对准。
> - **深空成像从 4 套扩到 7 套**：新增 **烛龙**（光球米粒/黑子群 AR-2177/日珥磁环/日冕/CME）、**苍苔**（翡翠群岛/松石浅海/季风涡旋/夜光海岸/极光/雷暴）、**远客**（脏冰核 SDF 掠核/喷流/彗发/双尾）。
> - **取消俯仰限制**：pitch 不再 clamp ±1.15 rad；按住 ↑ 或鼠标上推可连续翻过天顶、倒转、再绕回来，无顶点卡死。实测按住 ↑ 8 秒从 −0.21 到 +2.72 rad（156°）仍在继续。
> - 目录与异常计数自动变为 **17 个天体 / 7 处深空成像**（顶部 0/7、0/17 与手册同步更新）；原 16 个天体及其余系统未动。

> **v3.3 修订（按你最新反馈）**
> - **URL 不再自动加 #vesper**：删除了 selectedId → location.hash 的写入；打开 4173 / 5173 后地址保持你输入的 URL（只在 ?body= 显式指定时选初始目标；旧 #id 直接忽略，不再回写）。
> - （历史，已被 v3.5 世界透镜整体取代）**OMEGA 黑洞改为实时逐帧 raytrace**：新增 src/flight/liveOmega.ts，每帧用真实 Deep Scan OMEGA 的 geodesic/吸积盘 shader 渲染 960×600（high；balanced 640×400 / performance 448×280）HalfFloat RT，截取阴影周围方形后作为 additive billboard 实时采样（uStory=.10，uTime 流动）。删除旧的烘焙贴图加载。真机近览实测约 147fps（headless 4070，1440×900）；原本的漩涡、光子环、引力透镜双像全部逐帧流动。
> - **FTL 中间的横切线**：v3.3 删掉了一条 anamorphic flare 项，但那不是真正的横线来源（见 v3.4）。
> - **开场 01–05 编号删除**：去掉 /05 与 01–05 阶段数字，保留阶段名称/副标题/读数/片名（UAS-2177 / SECTOR 02 等实景标识保留）。真机自然播放 22.96s 到 live，0 error；代理 20/20 验证通过。

> **v3.4 修订（按你最新反馈）**
> - **FTL 横切线真正修掉**：根因是极坐标噪声直接吃 atan() 的角——atan 在负 x 轴有 ±π 分支切割（左半条横线），噪声绕角又形成水平镜像/折痕（右半条）。改为**周期角嵌入**（cloud/fil/bolts 用 cos(K·a), sin(K·a) 的二维噪声；环与星线改成每圈整数个）后，整条中心接缝消失；重拍 cruise/clean 并做像素剖面确认平滑。
> - （历史，v3.5 已彻底移除 billboard）**OMEGA 不再带方形背景**：给 omegaFragment 增加 uIsolate 模式（只由 LiveOmega 置 1）：关闭 lensed sky（deepField/starfield）、关闭 lawField、关闭左侧 compFade，并在裁切框边缘做平滑淡出。现在飞行里是吸积盘/光子环/彗发光晕直接浮在驾驶舱星野上，不再是一块方形 Deep Scan 图；Deep Scan 本身 uIsolate=0 像素不变。
> - **星表高亮不再卡在织环**：高亮改用 activeId = aimedId ?? selectedId，并且 G（准星目标）跃迁时也 setSelectedId(target)。开局瞄准烛龙就高亮 01 烛龙；扫到 09 碎玉带→按 G→高亮变为 09 并保持；地图选中同步；T/点击目录行为不变。

> **v3.5 升级（按你确认的第一种方案：世界坐标引力透镜）**
> - **飞行 OMEGA 不再是 billboard**：删除 LiveOmega sprite、960×600 裁剪贴图、中心黑球与黑核/遮罩；新增 src/flight/blackholeLens.glsl + blackholeLens.ts，作为 RenderPass 之后、Bloom 之前的世界坐标 Schwarzschild 透镜 pass。
> - **每像素世界射线**：从真实相机位置/朝向发相机射线；近场（r0=D/r_s ≤ 55，约 1100u 内）用 RK4 积分 u″=1.5u²−u（72 步 high / 48 balanced / 30 performance），含吸积盘交点、Doppler 集束 + 引力红移、体积盘晕、光子环；逃逸光线按弯曲方向采样同一帧 tDiffuse 的真实天空/恒星/行星（视场外采样实时天空 cubemap）。
> - **吸积盘有世界朝向**：世界固定盘面法线 N=normalize(0.28,0.90,0.34)，不再随镜头旋转；绕 90°/俯视盘极/背面会看到不同盘面朝向与遮挡；视差、遮挡、缩放由相机位置与 r0 自然产生。取 r_s=0.42R=20.16u（临界阴影半径 52.4u，接近 1.55R=74u 的捕获半径）；阴影核心软边遮罩（净黑）+ 临界碰撞参数解析光子环。
> - **远场不摆烂也不放 billboard**：r0>55 用解析弱场偏折 α=2r_s/b + 解析阴影/环/晕覆盖全画面；实测 1200u（解析）与 1050u（全积分）两侧都是小环，无切换跳变。没有 LOD 贴图。
> - 实测：真实跃迁到 OMEGA（437u）1440×900 high **165fps**、0 error / 0 warning；多角度（到达 / 绕 90° / 俯视盘极 / 背面 / 2400u）见 docs/screenshots/flight-omega-angles.webp。旧 LiveOmega 的 uIsolate 临时改动、liveOmega.ts、旧 billboard 已删除；Deep Scan OMEGA 保留原样（v3.6 只把盘面噪声同步为周期角版本修切线）、按 F 仍正常。
> - 玩法兼容：引力、捕获半径、碰撞、目标锁定、星表、HUD、Deep Scan 全部沿用。

> **v3.6 修复（吸积盘上的切线）**
> - **原因**：addDiskHit 里的盘面 φ = atan(p.z, p.x) 有 ±π 分支切割，而这个标量角度直接进了 value noise；在飞行世界透镜里盘面有固定朝向，切线就表现为从阴影射出去、切过中右盘面的一条直线。
> - **修法**：与 FTL 同思路的周期角嵌入——在单位圆上用整数谐波（3 / 5 / 9 / 17 / 29）采样 n1/n2/n3/streak/glint，不再把标量 atan 角喂给噪声；飞行 blackholeLens.glsl 与 Deep Scan omega.frag.ts 的 addDiskHit 同步修改。
> - **实测**：飞行到达 437u 与 660u（用户截图约 8.7u/s² 重力档）切线消失、盘面连续；165fps、0 error；Deep Scan OMEGA 自动 35% 帧正常、0 error；tsc / smoke 7/7 / build 均通过。
> - docs 的 flight-omega / flight-omega-zoom / flight-omega-angles / compare-omega-deepscan 已换成新盘面截图。

![G 跃迁后星表高亮跟随](docs/screenshots/catalog-after-g.webp)

**地址**：dev http://127.0.0.1:5173 · 生产 http://127.0.0.1:4173
**材料**：[开场说明](verification/awakening/README.md) · [材质说明](verification/planet-v2/README.md) · [旧版存档](verification/archive-observatory)

![新开场：舷窗电热除霜完成，真实驾驶舱与新材质织环显露](docs/screenshots/awaken-bridge.webp)

## 一、新开场 Awakening — 20.8 秒一镜到底

| 时间 | 阶段 | 画面 |
| --- | --- | --- |
| 0–3.85s | **CRYO 低温苏醒** | POD 07 结霜玻璃：冰晶生长、裂纹、化霜；ECG 31bpm / 体温 −1.8°C / 血氧 / SYNC 读数；点击或回车「唤醒」后，舱盖叶片旋开，冷白转暖。 |
| 3.85–8.3s | **ZERO-G 穿行** | 第一人称沿飞船舱内脊柱前推：肋骨框架、地板导引灯、管线与警示条、UAS-2177 编号、漂浮尘埃、悬在前方的全息航图、偶发警报灯；镜头呼吸与滑行。 |
| 8.3–12.15s | **气密舱门** | NEURAL KEY / CREW 01 生物识别；6 个锁扣逐颗缩回；虹膜叶片旋转展开、蒸汽泄压、光从缝里涌入；镜头穿门。 |
| 12.15–15.8s | **舰桥** | **舷窗电热除霜**由内向外化开，露出真实 cockpit 与织环/星空（无遮光板、无卷帘门）；BOOT SEQUENCE 逐行亮起；舱内灯带点亮。 |
| 15.8–20.8s | **主引擎点火 · 手操接管** | AUTO-NAV HOLD RELEASED → MAIN DRIVE SPOOL → HANDOVER TO PILOT；推进器微光、星野轻微位移与速度线、船体轻震、点火暖白闪与冲击环；片名 DEEP SPACE VOYAGER / 深空旅者 淡入淡出；20.8s 全透明交回驾驶舱（约 21.3s live）。 |

- 一个全屏高 DPI Canvas2D 场景：多频噪声冰晶与分支裂纹、紫黑金属走廊 + 体积雾 + 暖琥珀地轨灯 + 紫罗兰全息、虹膜气密门、舷窗除霜、星点、bokeh、光晕、颗粒、轻微色散；DOM 放船内 diegetic 字体与读数；**WebAudio 全合成音轨**（sub drone、心跳、冰裂、泄压、伺服电机、锁扣、反应仓 spool、点火低频、chime）。
- 开场是「唤醒」门面（点击 / 回车，顺便解锁 AudioContext）；右上「跳过开场 SKIP · ESC」随时可跳（约 1.0s 收尾）；设置内可「重播点火与舱门开场」；?intro=0 与 reduced-motion 直接进入驾驶舱。
- 旧 BootGate/boot.css 已归档；去掉了 onComplete 后 1.15s 的 reveal-veil 黑幕（会让交棒突然黑一下）。
- 390×844 单独适配：片名不溢出、内部门文字不溢出、门面与走廊重排。

| 唤醒 | 走廊 | 气密门 |
| --- | --- | --- |
| ![唤醒](docs/screenshots/awaken-gate.webp) | ![走廊](docs/screenshots/awaken-corridor.webp) | ![舱门](docs/screenshots/awaken-bulkhead.webp) |
| **结霜 / 苏醒** | **舷窗除霜，驾驶舱显露** | **主引擎点火 · 片名** |
| ![低温苏醒](docs/screenshots/awaken-cryo.webp) | ![舰桥](docs/screenshots/awaken-bridge.webp) | ![点火](docs/screenshots/awaken-ignition.webp) |

## 二、飞行天体材质 — 接近 Deep Scan 的精度

旧版每颗星一个通用噪声球 + 几层颜色。这一轮新写 worldShaders2 + worldGlsl2 + worldExtra2，FlightEngine 全部切换，并新增**独立云层球壳**与 **Z 键光学变焦**。

- **10 类天体各有专门的表面 / 法线 / 光照模型**：
  - **瀚海 AURELIA**：多尺度海洋、浅滩与海岸、旋涡云系 + 风暴眼、云影、暖金晨昏线、极光帘与夜面生物荧光（云壳立体感）。
  - **织环 VESPER**：高细节琥珀条带、4 个风暴、流带、云顶法线、晨昏散射；新星环含密度波、细环缝、颗粒冰尘、前向散射、行星投到环上的软本影/半影、内缘透光。
  - **回声 ECHO**：新恒星表面（双层 Worley 米粒、星斑、耀斑带、色球环、临边昏暗）。**奇点 OMEGA**：飞行黑洞直接使用 Deep Scan OMEGA 的同款吸积盘（见下）。
- **飞行 OMEGA = 世界坐标 Schwarzschild 引力透镜（v3.5）**：src/flight/blackholeLens.glsl 在 RenderPass 后 / Bloom 前逐像素：真实相机世界射线 → 在相机—BH 平面 RK4 积分 u″=1.5u²−u → 吸积盘交点按世界固定盘面发射（Doppler/红移/体积晕）→ 逃逸方向采样 tDiffuse（视场外采样实时天空 cubemap）。近场 r0≤55r_s 全积分，远场解析弱场；无 billboard、无烘焙、无 LOD 贴图。r_s=0.42R。

![Deep Scan OMEGA 与飞行 OMEGA 同款外观](docs/screenshots/compare-omega-deepscan.webp)
![飞行 OMEGA 变焦](docs/screenshots/flight-omega-zoom.webp)
![世界坐标透镜多角度：到达 / 绕 90° / 俯视盘极 / 背面](docs/screenshots/flight-omega-angles.webp)
  - 其余：熔岩 worley 裂网、冰巨冰裂/极光、荒漠沙丘/峡谷/陨坑、宜居夜灯、铁质板缝/各向高光、晶质晶面/虹彩、卫星陨坑/余烬裂隙、岩质。
- 云壳：createCloudMaterial → radius×1.02 透明球壳（Normal、depthWrite:false、renderOrder:-1），与行星同心自转；云影、风暴、冰雾、尘暴随 kind 自动切换；行星网格提到 96×64 细分。
- **Z 键按住光学变焦**：FOV 62→32（约 1.9×），HUD 显示倍率与取景框，鼠标灵敏度自动降 68%，250u 外的织环/瀚海即有近景细节。
- 新天空：5 层细小恒星 + 银河带 + 冷暖星云 + 暗尘裂谷；修掉方块光斑过曝。
- 实测真实 FlightEngine：初始 152 FPS、织环 163、瀚海 165（1440×900，RTX 4070 Laptop，165Hz rAF 上限）；console 0 error。

![飞行 VESPER 1.9× 变焦](docs/screenshots/flight-vesper.webp)
![飞行 AURELIA 1.9× 变焦](docs/screenshots/flight-aurelia.webp)
![Deep Scan vs 飞行 VESPER 近景](docs/screenshots/compare-deepscan-vesper.webp)

**还很清楚的不足**：除 OMEGA 外，飞行天体仍是实时 3D 程序化材质，Deep Scan 是七套全屏专用 shader，不是同一条管线；OMEGA 近场（≤~1100u）是全屏逐像素 geodesic 积分，远场是解析弱场（不是全积分；但那里阴影只有几十 px）；吸积盘内缘取到 2.35r_s，强引力下阴影边缘会被前后盘面的亮弧/泛光润色；逃逸方向采样的是同一帧屏幕/天空 cubemap，不是完整被透镜化的行星表面细节。还缺 **环投到云顶的阴影**（反向环影已有）、独立极光层。材质对照见 planet-v2/README。

## 三、物理与操控惯性 — 不再是空气墙 / 皮球 / 金刚不坏

### 惯性飞控
- 鼠标不再直接改 yaw/pitch：指针锁定时鼠标位移进入**角冲量**（mouseYawRate / mousePitchRate，4.6/s 衰减），再以 4.2/s 追成角速度 yawRate/pitchRate 并积分到朝向；松开后会**继续滑行**。键盘 Q/E/↑↓ 是扭矩，A/D 滚转有回正力矩。
- 实测：鼠标 360px → yaw 在 160ms 为 0.07 rad、610ms 为 0.269、1.5s 为 0.348；旧版同帧转完。
- **引擎 spool**：油门指令 .62/s，enginePower 以 1.35/s 跟随，速度以 1.05/s 追目标；W 1 秒 14.7 u/s，1.5 秒 48.7 u/s。HUD 推力弧表读 enginePower。
- 镜头：头部微滞后跟随机身角速度、引擎/FTL 微振、加速时轻微后拉；Z 变焦自动细调灵敏度。

### 碰撞物理
- 世界速度 = forward×speed + gravityVel；接触用**法向入射速度**算响应：restitution 2–7%、摩擦 0.66–0.82、切向刮擦、角冲量；再分解回推力/漂移。不再“皮球弹几下”。
- **伤害按撞击速度**：dmg = 3 + (impact−6)×0.62（恒星 ×1.4、磁星 ×1.25，上限 100）。实测 206 u/s 撞织环 → 结构 -100% → SIGNAL LOST；142 u/s → -88%；9 u/s 擦碰 → -5%。旧版固定 2–28% 与自动应急重置已删除。
- **hull 归零结束**：黑红全屏 SIGNAL LOST，显示死因与船体 0%；「重新接入导航信标」→ hull 100、fuel 100、回到烛龙起始航线（不刷新页面）。
- **黑洞**：进入 1.55R 事件视界不可逃逸 → 2.6s 结构崩解 → SIGNAL LOST（事件视界 · 奇点潮汐力撕碎船体）。旧版自动引力弹弓+只掉 10% 已删除。
- **环境危害**：恒星 2.15R 日冕灼蚀；磁星 9.5R 高能辐射（掉血 + 升温）；黑洞 3.4R 潮汐剪切；首次警告日志 + 递进伤害。实测跃迁到回声 126u 停 1.6s：hull 100→92.6、heat→16.5。
- **RCS 反推悬停**：无油门且速度<3 时，RCS 抵消 84% 局部重力并阻尼漂移（读屏不会被自动拖撞）；HUD GRAV 仍显示真实重力；任何 W/S 油门立刻恢复全引力。实测织环静置 5s：hull 100→100，距离 254→249.7；黑洞不参与悬停，仍约 5.9s 捕获。按 W 撞上 222 u/s → -100% → SIGNAL LOST。

| 超光速 · 新材质 | 回声磁星 · 辐射警告 | SIGNAL LOST |
| --- | --- | --- |
| ![超光速](docs/screenshots/flight-ftl.webp) | ![回声](docs/screenshots/flight-echo.webp) | ![损毁](docs/screenshots/signal-lost.webp) |

## 三·B、远客彗星与 7 套 Deep Scan（v3.2）

**远客 PILGRIM（第 17 个天体）**
- 轨道：绕烛龙 [0,220,-5600] 的 Kepler 椭圆（半长轴 2,800u，e=0.50，周期 1,200s，轨道倾角 17.2°，升交点 43.0°，近心点幅角 20.1°）；初始位于 (−1090, 740, −4317)。星表距离实时变化，并画一条淡青色轨道线；不是稳态坐标。
- 飞行视觉：src/flight/cometVisual.ts（3D 多叶脏冰核、冷蓝裂隙、彗发多层 billboard、5 道喷流、9 条青蓝离子尾丝、6 层弯曲金白尘埃尾 + GPU 尘粒）；update 按日距做 activity（近日点最亮/长大，远日点收敛）、按轨道切向弯曲尘埃尾、按相机方位给逆光/侧光。根侧额外 ×2.1 gain 校准 + 220u 到达站位（预测落点），抵达后重瞄当前彗星位置。
- 远客也可按 **F 进入 DEEP SCAN**（第七套场景）：从广角双尾→推近喷流→SDF 掠核（冰裂/霜脉/受光面）→入尾回望。

![飞行中的远客：核 + 双尾](docs/screenshots/flight-comet.webp)
![远客变焦](docs/screenshots/flight-comet-zoom.webp)

**新增三套 Deep Scan（与原有 4 套同一套 VoyagerEngine 全屏管线、ACES+bloom、uStory 电影分镜）**
- **烛龙 ZHULONG**（src/engine/shaders/zhulong.frag.ts）：G2V 光球米粒（域扭曲 Voronoi）、黑子群 AR-2177（本影/半影纤维/亮桥）、日珥磁环、色球/针状体、冕流极羽、耀斑带 + CME 壳层；镜头从整星→日珥→贴面滑过黑子→CME 爆发。左侧/右下压暗给文字。
- **苍苔 VERDANT**（verdant.frag.ts）：解析 ray-sphere 表面 + 体积云板；松石浅海/珊瑚礁/翠绿群岛/山脊；季风云带与风眼；晨昏线暖金、夜面荧光海岸/极光帘/雷暴闪光；海面法线风浪高光与云影。分镜从轨道→群岛涡旋→晨昏→夜面→全景。
- **远客 PILGRIM**（pilgrim.frag.ts）：SDF 脏冰核、青蓝裂隙、喷流、彗发、直线青蓝离子尾（高频细丝+断流）、弯曲金白尘埃尾、逆光烛龙。分镜从广角→推近→掠核→入尾回望。
- 顶部「异常勘测」计为 7：奇点/瀚海/织环/回声/烛龙/苍苔/远客；「已记录」计 17；手册与目录同步。
- 真实 App 实拍（含 AnomalyScan 全 UI）：见下图。三套新 shader 在 1440×900 high 下约 165fps；性能档有降步数/降阶数分支。

| 烛龙 DEEP SCAN | 苍苔 DEEP SCAN | 远客 DEEP SCAN |
| --- | --- | --- |
| ![烛龙](docs/screenshots/deepscan-zhulong.webp) | ![苍苔](docs/screenshots/deepscan-verdant.webp) | ![远客](docs/screenshots/deepscan-pilgrim.webp) |

**俯仰无上限**：删掉了原 clamp(pitch, -1.15, 1.15) 与到顶衰减；pitch 改成无界积分。一直按 ↑（或连推鼠标）会越过 90° 天顶继续倒转，360° 后回到原方向；不再有“顶”。（roll 仍保留回正辅助；目标捕获用 dot 阈值，所以看向背后时不会误锁星表目标。）

## 四、操作

| 输入 | 动作 |
| --- | --- |
| W / S · 滚轮 | 油门指令（引擎 spool，非瞬发） |
| A / D · Q / E · ←→↑↓ | 滚转 / 偏航 / 俯仰（扭矩 + 角速度 + 惯性滑行） |
| 点击画面 · Esc | Pointer Lock 接管 / 释放；**Esc 后再点画面可重新隐藏光标**（短暂冷却会提示再点一次）；鼠标给角冲量，不再瞬时转完 |
| Shift（按住约 2s） | 超载 → 超光速（实测 5,919 u/s）；松开曲速场消散 |
| **Z（按住）** | 光学变焦 1.9×，HUD 倍率，灵敏度降低 |
| Space | 姿态阻尼刹车：降推力、消速、压角速度与引力漂移 |
| F / G | 深空扫描准星目标 / 跃迁到准星目标 |
| X / T | 关闭准星目标卡 / 下一目标（点目录 = 立即跃迁） |
| R（按住） | 应急合成燃料 +0.8/s，升温；气巨/冰巨 8R 内自动 +3/s |
| P / H / M / ?·K / Tab | 暂停 / 隐藏 HUD / 环境声 / 手册 / 焦点 |
| 死亡后 | 「重新接入导航信标」（自动聚焦，Enter 可触发） |

## 五、定向实测（不是长篇 QA）

按你的要求没有开独立 QA、没有报告堆砌；只做定向真机测试 + 6 项轻量冒烟（scripts/smoke.mjs，pnpm verify）。
- 开场真实 App 默认 URL：唤醒 → 20.8s 自然结束 → 21.3s live，.awaken 卸载，HUD/log/17 目录出现，0 console error；跳过 1.0s live；唤醒 2.2s 后 Esc 2.6s 内 live；?intro=0、?motion=reduce 直入；设置「重播点火与舱门开场」→ 回 gate，再 Esc 跳过正常。
- 材质真实引擎：初始 152fps / 织环 163 / 瀚海 165，无 shader 错误。
- 惯性：yaw 0.07(160ms) → 0.269(610ms) → 0.348(1.5s)；W 1s=14.7u/s、1.5s=48.7u/s。
- 织环静置 5s hull 100→100；W 撞上 222u/s → -100% → SIGNAL LOST → 重连后 live、hull 100。
- 黑洞：443u 抵达 → 约 5.9s 捕获 → 2.6s 崩解 → SIGNAL LOST → 重连回烛龙航线。
- 回声：126u 停 1.6s，hull 92.6、heat 16.5，有高能辐射警告。
- FTL：Shift 3.8s → ftl≈0.96、speed 5919u/s、fuel 100→79.7；松开 1.4s → ftl≈0.01，日志曲速场消散。
- typecheck 通过；scripts/smoke.mjs = 7/7 OK（屏显/日志/17 目录、远客彗星轨道距离变化、静置安全、撞毁、重生、开场跳过、0 error）。
- v3.1：修订版开场真实 App 21.9s live、0 error；thaw/主引擎 spool/标题截图见 docs；Deep Scan OMEGA 与飞行 OMEGA 对照见 compare-omega-deepscan；Pointer Lock 冷却模拟（首次请求 reject → toast → 1.1s 后点击成功锁定）；五屏 UI 无背景片截图核验。
- v3.2：17 目录出现，远客距离 4.56k→4.60k u（2.6s）随轨道变化；真实 App 对烛龙/苍苔/远客按 F 都打开深空成像（hero-en 分别为 ZHULONG / VERDANT / PILGRIM），0 error；按住 ↑ 8 秒 pitch −0.21→+2.72 rad；新 shader 与 cometVisual 均 165fps（1440×900 high；代理各自测，视觉真机 0 error）。
- v3.3：URL 保持在 ?intro=0 / 无 hash（霜镜/奇点跃迁后仍无 hash；dev 与 4173 生产均验证）；实时 OMEGA 真机 147fps（dev）/ 165fps（prod）、近览/变焦截图正常 0 error；实时画面区域两帧（0.8s 间隔）平均像素差 10.94 / max 232，确认逐帧流动；重拍 FTL cruise 无中央横线；开场去编号真机自然播完 22.96s → live、17 目录、0 error，代理 verify 20/20 PASS（含移动端无溢出）；docs 的 awaken-* 图已更新为去编号版本。
- 新 Deep Scan 的 App 实拍：docs/screenshots/deepscan-zhulong.webp / deepscan-verdant.webp / deepscan-pilgrim.webp；飞行彗星：flight-comet.webp / flight-comet-zoom.webp。
- v3.5：世界坐标透镜实时跃迁 OMEGA（437u）→ 165fps / 0 warning / 0 error；多角度（到达 / 绕 90° / 俯视 / 背面 / 2400u）实拍；1200u↔1050u 阈值两侧小环连续；旧 LiveOmega sprite / 裁剪 RT / 黑核 / uIsolate 全部删除，uIsolate 引用数 0；Deep Scan OMEGA 照常打开（恢复原 shader）；PTL/星表/捕获半径未改。
- v3.6：盘面 atan 切线修复（周期角嵌入 3/5/9/17/29 谐波）；437u 与 660u 同款视角均无切线、165fps、0 error；Deep Scan OMEGA 35% 帧 0 error；docs 四张 OMEGA 图已更新。
- v3.4：FTL clean 截图中心行像素剖面连续（无台阶/尖峰），带 HUD cruise 无横线；实时 OMEGA v2 截图无方形边界、FPS 165（隔离模式关掉 deepField/lawField 反而更快）；Deep Scan OMEGA 按 F 仍正常打开、0 error；星表高亮：开局 01 烛龙（aimed），扫准 09 碎玉带后按 G，selected/高亮/地图/aim panel 全部变 09 碎玉带（119u），log 确认抵达，0 error。
- 上轮 49/49 QA 与旧 verify 已归档 verification/archive-observatory/qa-round3，不再覆盖这一轮。

## 六、仍可继续 / 边界（诚实）

- 按你的要求，这一轮没有做原版缺项：18 类种子宇宙、虫洞、戴森球、环形世界、星团、星云、彗星、开普勒公转、cannon-es 刚体、八叉树目录、3D 陀螺仪。
- 除 OMEGA 外，飞行天体仍是自研实时 3D 程序化 shader，不是 Deep Scan 的七套全屏 shader；观感拉到同量级，但没有逐像素同管线。**OMEGA 现为全屏世界坐标 Schwarzschild 透镜 pass**：近场 r0≤55 全 geodesic（72 步 high），远场解析弱场 + 解析环/晕；盘面世界固定，绕飞有视差与遮挡；r_s=0.42R=20.16u，捕获界 1.55R≈74u。实测 437u 到达视角 165fps（1440×900 high，headless 4070）。未做：环投到云顶的阴影、独立极光层、碎屑拖尾。
- 彗星飞行视觉已可用（核约 80–120px、双尾可辨、无过曝），但近距仍以 billboard/丝带为主、核是 3D 多叶网格而非真 SDF；近 <80u 细节会显拼贴。深空成像的三套新场景为艺术化程序化画面（烛龙米粒略呈 Voronoi 鳞片感、苍苔云层偏风格化、远客核是 SDF 椭球组合），非天文实拍级。轨道用 Kepler 解析运动，非 N 体引力散射；只实测 1440×900，竖屏未独立验收。
- 物理是自研角速度/角冲量 + 世界速度碰撞 + 环境伤害，不是 cannon-es；没有部件破坏与爆炸碎片动画，死亡是 SIGNAL LOST + 信标重连。
- 未测：真耳听开场音频（合成音轨）、Firefox/Safari/真实手机、手柄；仅 Chromium/Edge headless 桌面与 390 视口。
- 开场 20.8s（可跳过）；若嫌长，后续可做 10s 精简版或“看过后自动跳过”（本轮未擅自扩大）。

## 七、文件（本轮核心）

- src/components/Awakening.tsx — 20.8s 五阶段开场组件（Canvas2D + DOM + WebAudio 接线）
- src/styles/awakening.css — 开场排版、内部舱门/除霜/HUD 层、移动端适配（.awaken 作用域）
- src/audio/AwakeningAudio.ts — 全程序化合成配乐/音效时间线
- src/flight/worldShaders2.ts — 新材质工厂（同旧导出 + createCloudMaterial）
- src/flight/worldGlsl2.ts — 10 kind 行星/云/噪声 GLSL
- src/flight/worldExtra2.ts — 大气/云壳/星环/星空/恒星/吸积盘 GLSL
- src/flight/FlightEngine.ts — 惯性飞控、spool、碰撞损毁/环境危害/死亡、RCS 悬停、Z 变焦、云壳接线、OMEGA 世界透镜 pass、FTL 隧道、Pointer Lock 重试
- src/flight/blackholeLens.glsl — 世界坐标 Schwarzschild 引力透镜全屏 shader（近场 RK4 geodesic + 远场解析弱场 + 世界固定盘面发射 + 天空 cubemap 采样）
- src/flight/blackholeLens.ts — shader 装配 + 全屏顶点
- verification/round5/lens-final-*.png — 世界透镜到达/变焦/多角度/阈值 + 探针（截图/证据）
- src/flight/orbit.ts — Kepler 椭圆轨道求解（远客周期运动）
- src/flight/cometVisual.ts — 飞行彗星：3D 核/彗发/喷流/双尾
- src/engine/shaders/zhulong.frag.ts / verdant.frag.ts / pilgrim.frag.ts — 三套新 Deep Scan 场景
- verification/deepscan-zhulong/ · deepscan-verdant/ · deepscan-pilgrim/ · comet-flight/ — 分镜截图、预览与说明
- verification/round5/ — 本轮 App 实拍与轨道/俯仰探针
- src/App.tsx — Awakening 接线、onDestroyed、SIGNAL LOST、重播修复、取消 introVeil
- src/styles/flight-deck.css — SIGNAL LOST 层 + 指针状态条
- src/components/ShortcutsOverlay.tsx — 手册（惯性/变焦/损毁/RCS）
- scripts/smoke.mjs — 7 项轻量冒烟（pnpm verify）
- docs/screenshots/ — 本轮 34 张 webp
- verification/awakening/ — 开场预览、逐帧截图、说明
- verification/planet-v2/ — 材质对照图、预览、说明
- verification/archive-observatory/ — 旧轮 README/QA/BootGate/第三轮图

旧 worldShaders.ts / worldGlsl.ts 保留未动；旧 BootGate.tsx / boot.css / Intro 文件已归档。

## 八、运行

- pnpm install
- pnpm dev → http://127.0.0.1:5173
- pnpm build → dist；pnpm preview → http://127.0.0.1:4173
- pnpm typecheck
- pnpm verify → scripts/smoke.mjs（需要共享 CDP http://127.0.0.1:9222，Edge）

调试参数：?intro=0 直接进驾驶舱；?motion=reduce 直入并弱动效；?quality=high|balanced|performance|auto；?body=aurelia 初始选中（准星目标仍优先）。
