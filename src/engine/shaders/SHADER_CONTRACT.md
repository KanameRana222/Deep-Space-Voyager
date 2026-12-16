# Shader 契约 / 视觉模块接口

每个天体场景是一个全屏片元着色器（GLSL ES 1.00，Three ShaderMaterial 会自动注入 precision 与 GLSL 编译）。

## 必须导出的成员
文件放在 `src/engine/shaders/<id>.frag.ts`：

```ts
export const omegaFragment = /* glsl */ `
  ${COMMON_HEADER}
  ...your shader...
`;
```

`COMMON_HEADER` 从 `./common.glsl` 导入（包含 uniform 声明与噪声/星空函数）。
不要重复声明 COMMON_HEADER 中已有的 uniform 或函数。不要写 `precision`、`#version` 或 `void main` 以外的入口。统一 vertex shader 已由引擎提供，`vUv` 可用；片元中请写 `gl_FragColor = vec4(col, 1.0);`。

## 引擎提供的 uniform（全部由 COMMON_HEADER 声明，可直接用）
- `uResolution` vec2：渲染缓冲像素尺寸
- `uTime` float：秒（reduced motion 时已减速）
- `uStory` float：0..1 滚动叙事进度（引擎平滑）
- `uFocus` float：0..1 档案面板打开（可选用；后期会统一做镜头 dolly/shift）
- `uMouse` vec2：-1..1 鼠标视差（已平滑）
- `uQuality` float：1.0 high / 0.62 balanced / 0.3 performance；用它控制 raymarch 步数、噪声八度
- `uMotion` float：1.0 normal / 0.2 reduced motion
- `uAspect` float：宽/高
- `uLawTex` sampler2D：程序化公式图集（2048×1024，横向 wrap，白字透明底，线性亮度）

## 构图约定
- 画面要直接输出 HDR 线性颜色（允许 >1），色调映射/ACES/Bloom/颗粒/暗角/色差/镜头光晕由后期统一完成。不要自己 gamma 校正。
- 横屏主构图（桌面）：目标主体中心约在屏幕 x=60%、y=48%（左上角为原点）；左侧 36% 留给标题与正文。目标不要超出右/上边缘，不要遮挡左下叙事区。
- 竖屏（uAspect < 0.8）：目标中心约 x=50%、y=42%，上方留标题，下方留给 CTA/导航。请根据 uAspect 平滑调整相机/构图。
- `uStory` 从 0 → 1 应有连续、平滑、电影感的镜头演化：0 为全景建立镜头，0.35 接近，0.65 细节高潮，1 抵达边界/极近景。请使用 smoothstep，避免跳变；确保全程主体仍在画面。
- `uMouse` 只做 1–3% 的轻微视差，不要晃。`uMotion` 低时减少/冻结流动。
- 性能：桌面目标接近 60fps。全屏 raymarch 步数上限建议 ≤100（Black hole）；其他场景尽量解析求交 + 少量采样。用 `uQuality` 降低步数，移动端渲染分辨率已由引擎降低。避免每像素超过 ~4 次 fbm3 大循环（除非 uQuality 高）。循环使用常量上限 + break，兼容 GLSL ES 1.00。
- 场景内不写星空背景以外的 UI/文字/HUD（除与画面融为一体的公式场/信号波纹）。

## 现有 helper（在 common.glsl.ts 中）
hash11/21/31, hash33, rot2, vnoise2/3, fbm2, fbm3, fbm3low, ridged2/3,
starLayer(rd, scale, density, size), starfield(rd), spaceBackdrop(rd), centeredUv(), safeAttenuation()。

## 后端集成
引擎（`src/engine/VoyagerEngine.ts`）将 `TARGET_ORDER` 的七套 `<id>Fragment` 分别编译为材质，全屏渲染到 HDR RT，再走 transition → bloom → ACES/grain/CA/vignette/flare 合成。
请勿修改 common、engine、data 或其它同学的文件；只改自己的 `<id>.frag.ts` 与 `verification/<your-name>/` 临时文件。
