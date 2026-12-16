import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { TARGETS, type TargetData } from '../data/targets';
import type { FlightBody } from '../flight/types';
import type { QualityMode } from '../engine/types';
import { VoyagerEngine } from '../engine/VoyagerEngine';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { BrandMark, Close } from './Icons';

interface AnomalyScanProps {
  body: FlightBody;
  onClose: () => void;
  reducedMotion: boolean;
  qualityMode: QualityMode;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/**
 * Full-screen deep scan for the four anomalies. This is the only place where the
 * earlier full-screen GLSL worlds are used: they become a contextual reward for
 * flying to an anomaly and scanning it, not the default homepage.
 */
export default function AnomalyScan({ body, onClose, reducedMotion, qualityMode }: AnomalyScanProps) {
  const targetId = body.featuredTargetId;
  const target: TargetData | null = targetId ? TARGETS[targetId] : null;
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<VoyagerEngine | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const resolutionRef = useRef<HTMLSpanElement>(null);
  const touchedRef = useRef(false);
  const goalRef = useRef(0.08);
  const storyRef = useRef(0);
  useFocusTrap(true, rootRef, closeRef);

  // Engine lifecycle
  useEffect(() => {
    if (!target) {
      setError('未找到该异常的成像数据。');
      setReady(true);
      return undefined;
    }
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let cancelled = false;
    let engine: VoyagerEngine | null = null;
    try {
      engine = new VoyagerEngine({
        canvas,
        initialTarget: target.id,
        reducedMotion,
        qualityMode,
        prewarm: false,
        onStats: () => {
          if (!cancelled) setReady(true);
        },
        onError: (err) => {
          console.error('[DSV] Deep scan error:', err);
          if (!cancelled) {
            setError(err.message || '引力成像失败');
            setReady(true);
          }
        },
        onContextLost: () => {
          if (!cancelled) {
            setError('成像光路被系统中断。');
            setReady(true);
          }
        },
      });
      engineRef.current = engine;
      engine.setStory(0);
      engine.setFocus(false);
      engine.start();
    } catch (err) {
      console.error('[DSV] Deep scan init failed:', err);
      setError(err instanceof Error ? err.message : '引力成像初始化失败');
      setReady(true);
    }
    return () => {
      cancelled = true;
      engine?.stop();
      engine?.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
    // If the target or display preferences change the scan is reopened by the App.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body.id]);

  // Story animation + optional wheel scrubbing (user-driven motion stays live even with reduced motion).
  useEffect(() => {
    let raf = 0;
    let startedAt = performance.now();
    let lastDraw = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const engine = engineRef.current;
      if (!engine) return;
      if (!touchedRef.current) {
        const elapsed = (now - startedAt) / 1000;
        goalRef.current = Math.min(0.62, 0.1 + elapsed * 0.05);
      }
      storyRef.current += (goalRef.current - storyRef.current) * 0.045;
      engine.setStory(storyRef.current);
      if (now - lastDraw > 90) {
        lastDraw = now;
        const pct = Math.round(clamp01(storyRef.current) * 100);
        if (fillRef.current) fillRef.current.style.width = pct + '%';
        if (resolutionRef.current) resolutionRef.current.textContent = String(pct).padStart(2, '0') + '%';
      }
    };
    raf = requestAnimationFrame(loop);
    const root = rootRef.current;
    const onWheel = (event: WheelEvent) => {
      if (!root || !root.contains(event.target as Node)) return;
      event.preventDefault();
      touchedRef.current = true;
      goalRef.current = clamp01(goalRef.current + event.deltaY * 0.00045);
    };
    root?.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      root?.removeEventListener('wheel', onWheel);
      startedAt = 0;
    };
  }, [body.id]);

  const style = target
    ? ({
        '--accent': target.accent,
        '--accent-soft': target.accentSoft,
        '--accent-rgb': target.accentRgb.join(', '),
      } as CSSProperties)
    : undefined;

  return (
    <div ref={rootRef} className="anomaly-scan" role="dialog" aria-modal="true" aria-labelledby="anomaly-title" tabIndex={-1} style={style}>
      <canvas ref={canvasRef} className="anomaly-canvas" aria-hidden="true" />
      <div className="anomaly-atmosphere" aria-hidden="true" />
      <header className="anomaly-top">
        <div className="anomaly-brand">
          <BrandMark className="brand-mark" />
          <div className="brand-copy">
            <span className="brand-title">DEEP SPACE VOYAGER</span>
            <span className="brand-sub">深空旅者 <i aria-hidden="true">·</i> DEEP SCAN / 引力成像 <i aria-hidden="true">·</i> {body.index} / 17</span>
          </div>
        </div>
        <div className="anomaly-top-right">
          <span className="anomaly-live"><span className="live-dot" /> {target?.designation ?? 'DEEP ANOMALY'}</span>
          <button ref={closeRef} type="button" className="anomaly-close" onClick={onClose} aria-label="返回驾驶舱（Esc）">
            <Close />
            <span>返回驾驶舱</span>
            <kbd>Esc</kbd>
          </button>
        </div>
      </header>

      {target ? (
        <>
          <section className="anomaly-copy" aria-label="深空异常扫描档案">
            <div className="hero-reveal">
              <div className="hero-kicker">
                <span className="hero-index">DEEP ANOMALY <b>{body.index}</b> <i aria-hidden="true">/ 17</i></span>
                <span className="kicker-rule" aria-hidden="true" />
                <span className="hero-designation">{target.designation}</span>
              </div>
              <p className="hero-classification">{target.classification}</p>
              <h1 id="anomaly-title" className="hero-title">
                <span className="hero-en">{target.en}</span>
                <span className="hero-cn">
                  <span className="hero-cn-name">{target.cn}</span>
                  <span className="hero-cn-slash" aria-hidden="true">/</span>
                  <span className="hero-epithet">{target.epithet}</span>
                </span>
              </h1>
              <p className="hero-tagline">{target.tagline}</p>
              <p className="hero-intro">{target.intro}</p>
              <dl className="hero-facts" aria-label="异常核心读数">
                {target.metrics.slice(0, 3).map((metric) => (
                  <div className="hero-fact" key={metric.en}>
                    <dt><span className="fact-cn">{metric.label}</span><span className="fact-en">{metric.en}</span></dt>
                    <dd>{metric.value}{metric.unit ? <span className="fact-unit">{metric.unit}</span> : null}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <aside className="anomaly-readout" aria-label="成像进度与详细读数">
            <div className="anomaly-readout-head">
              <span className="micro-label">SIGNAL RECONSTRUCTION</span>
              <span className="anomaly-state"><span className="live-dot" /> {ready ? 'LOCKED' : 'CALIBRATING'}</span>
            </div>
            <p className="anomaly-resolution"><span ref={resolutionRef}>08%</span><small>引力成像完成度</small></p>
            <div className="anomaly-bar" aria-hidden="true"><span ref={fillRef} /></div>
            <p className="anomaly-hint">自动深入成像中 · 滚轮可手动推进 · <kbd>Esc</kbd> 返回驾驶舱</p>
            <dl className="anomaly-details">
              {target.details.map((detail) => (
                <div key={detail.label}>
                  <dt>{detail.label}</dt>
                  <dd>{detail.value}</dd>
                </div>
              ))}
            </dl>
            <p className="anomaly-note">异常记录已写入航行日志 · {target.epithetEn}</p>
          </aside>
        </>
      ) : null}

      {!ready || error ? (
        <div className={`anomaly-loading ${error ? 'is-error' : ''}`} role="status" aria-live="polite">
          <span className="calibration-mark" aria-hidden="true" />
          <span className="calibration-kicker">DEEP SCAN · {body.en}</span>
          <span className="calibration-title">{error ? '引力成像暂时中断' : '正在展开引力透镜'}</span>
          <span className="calibration-sub">{error ?? 'RECONSTRUCTING SPACETIME · 请稍候'}</span>
          {error ? (
            <button type="button" className="btn btn-primary anomaly-error-back" onClick={onClose}>
              <span className="btn-label">返回驾驶舱</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
