import { TARGETS, TARGET_ORDER } from '../data/targets';
import { BrandMark, RotateCcw } from './Icons';

export type FallbackKind = 'webgl' | 'error' | 'context-lost';

interface FallbackProps {
  kind: FallbackKind;
  reason?: string;
  onRetry?: () => void;
}

const COPY: Record<FallbackKind, { kicker: string; title: string; lead: string }> = {
  webgl: {
    kicker: 'FLIGHT SYSTEMS OFFLINE · 飞行系统离线',
    title: '驾驶舱暂时离线，\n星图仍可查阅。',
    lead: '当前设备或浏览器没有提供可用的 WebGL 2 图形上下文，实时飞行画面无法启动。你仍可阅读七处深空成像目标的静态简报；启用浏览器硬件加速，或换用最新版 Chrome / Edge / Firefox 后重新进入，即可重返烛龙星系驾驶舱。',
  },
  'context-lost': {
    kicker: 'SIGNAL INTERRUPTED · 航电中断',
    title: '航电短暂中断，\n航线仍然完好。',
    lead: '图形上下文被系统收回（常见于切换显卡、长时间休眠或显存紧张）。已记录的航行日志没有丢失。重启航电后，实时宇宙会从当前目标重新展开。',
  },
  error: {
    kicker: 'FLIGHT EXCEPTION · 航电异常',
    title: '驾驶舱遇到了一次\n意外，但星图还在。',
    lead: '飞行渲染会话中出现了未预期的错误。你可以重新连接驾驶舱；如果问题持续出现，可先阅读下方的深空异常静态简报，或尝试切换画质 / 关闭其他占用显卡的页面。',
  },
};

export function Fallback({ kind, reason, onRetry }: FallbackProps) {
  const copy = COPY[kind];
  const retry = onRetry ?? (() => window.location.reload());
  const retryLabel = kind === 'webgl' ? '重新检测图形环境' : kind === 'context-lost' ? '重启航电' : '重新连接驾驶舱';

  return (
    <div className="fallback-page">
      <div className="fallback-cosmos" aria-hidden="true">
        <span className="fallback-orbit fallback-orbit-a" />
        <span className="fallback-orbit fallback-orbit-b" />
        <span className="fallback-eclipse" />
        <span className="fallback-glow" />
        <span className="fallback-star fallback-star-a" />
        <span className="fallback-star fallback-star-b" />
        <span className="fallback-star fallback-star-c" />
      </div>
      <header className="fallback-header">
        <div className="fallback-brand">
          <BrandMark className="brand-mark" />
          <div className="brand-copy">
            <span className="brand-title">DEEP SPACE VOYAGER</span>
            <span className="brand-sub">深空飞行引擎 <i aria-hidden="true">·</i> FLIGHT DECK</span>
          </div>
        </div>
        <span className="fallback-status"><span className="fallback-status-dot" /> OFFLINE FLIGHT</span>
      </header>

      <main className="fallback-main">
        <section className="fallback-hero" aria-labelledby="fallback-title">
          <p className="micro-label fallback-kicker">{copy.kicker}</p>
          <h1 id="fallback-title" className="fallback-title">
            {copy.title.split('\n').map((line, i) => (
              <span key={line} className={i === 1 ? 'fallback-title-italic' : undefined}>{line}</span>
            ))}
          </h1>
          <p className="fallback-lead">{copy.lead}</p>
          <div className="fallback-actions">
            <button type="button" className="btn btn-primary fallback-retry" onClick={retry}>
              <RotateCcw className="btn-icon" />
              <span className="btn-label">{retryLabel}</span>
            </button>
            <a className="fallback-jump" href="#fallback-catalog">查阅深空异常静态简报 <span aria-hidden="true">↓</span></a>
          </div>
          {reason ? (
            <details className="fallback-details">
              <summary>技术细节</summary>
              <pre>{reason}</pre>
            </details>
          ) : null}
        </section>

        <section className="fallback-catalog" id="fallback-catalog" aria-labelledby="fallback-catalog-title">
          <div className="fallback-catalog-head">
            <h2 id="fallback-catalog-title" className="section-label">
              <span>ANOMALY BRIEFING</span><i aria-hidden="true" /><span>深空异常静态简报</span>
            </h2>
        <p>无需图形上下文：七处深空成像目标的静态读数仍可完整阅读。</p>
          </div>
          <div className="fallback-grid">
            {TARGET_ORDER.map((id) => {
              const target = TARGETS[id];
              return (
                <article className="fallback-target" key={id} aria-labelledby={`fallback-${id}-title`}>
                  <div className="fallback-target-top">
                    <span className="fallback-target-index">{target.index} / 04</span>
                    <span className="fallback-target-class">{target.classification}</span>
                  </div>
                  <h3 id={`fallback-${id}-title`} className="fallback-target-title">
                    <span className="fallback-target-cn">{target.cn}</span>
                    <span className="fallback-target-en">{target.en}</span>
                  </h3>
                  <p className="fallback-target-epithet">{target.epithet} <span aria-hidden="true">/</span> <em>{target.epithetEn}</em></p>
                  <p className="fallback-target-tagline">{target.tagline}</p>
                  <p className="fallback-target-body">{target.dossier[0]}</p>
                  <dl className="fallback-metrics">
                    {target.metrics.slice(0, 2).map((metric) => (
                      <div key={metric.en}>
                        <dt>{metric.label} <span>{metric.en}</span></dt>
                        <dd>{metric.value}{metric.unit ? <small> {metric.unit}</small> : null}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="fallback-quote">{target.quote}</p>
                </article>
              );
            })}
          </div>
        </section>

        <footer className="fallback-footer">
        <p>实时飞行画面需要 WebGL 2。静态简报保留七处深空成像目标的读数与手记；不加载任何外部图片或视频。</p>
          <p className="fallback-footer-mono">DEEP SPACE VOYAGER · 深空旅者 · FLIGHT 07</p>
        </footer>
      </main>
    </div>
  );
}
