import { BODY_KIND_LABEL, type FlightBody } from '../flight/types';
import { Close } from './Icons';

interface AimPanelProps {
  body: FlightBody;
  distance: number;
  scanning: boolean;
  warpActive: boolean;
  onClose: () => void;
  onScan: () => void;
  onWarp: () => void;
}

function fmt(d: number): string {
  if (!Number.isFinite(d)) return '—';
  if (d >= 1000) return (d / 1000).toFixed(2) + 'k u';
  return Math.round(d) + ' u';
}

/**
 * Reticle-following target card: changes automatically as the crosshair sweeps
 * to another body, and can be dismissed with the X (it returns on the next target).
 */
export default function AimPanel({ body, distance, scanning, warpActive, onClose, onScan, onWarp }: AimPanelProps) {
  return (
    <section className="dsv-aim" aria-label={`准星目标：${body.name} ${body.en}`}>
      <header className="dsv-aim__head">
        <span className="dsv-aim__dot" aria-hidden="true" />
        <span className="dsv-aim__kicker">◉ 准星跟踪 · AIM TRACK</span>
        <span className="dsv-aim__index">TGT {body.index}/17</span>
        <button type="button" className="dsv-aim__close" onClick={onClose} aria-label={`关闭 ${body.name} 目标信息`} title="关闭目标信息">
          <Close />
        </button>
      </header>
      <div className="dsv-aim__title-row">
        <h2 className="dsv-aim__cn">{body.name}</h2>
        <span className="dsv-aim__en">{body.en}</span>
        {body.anomaly ? <span className="dsv-aim__badge">深空异常</span> : null}
      </div>
      <p className="dsv-aim__kind">{body.classification}</p>
      <p className="dsv-aim__tagline">{body.tagline}</p>
      <dl className="dsv-aim__facts">
        <div><dt>距离</dt><dd>{fmt(distance)}</dd></div>
        <div><dt>类型</dt><dd>{BODY_KIND_LABEL[body.kind]}</dd></div>
        {body.metrics.slice(0, 2).map((m) => (
          <div key={m.label}><dt>{m.label}</dt><dd>{m.value}{m.unit ? ' ' + m.unit : ''}</dd></div>
        ))}
      </dl>
      <div className="dsv-aim__actions">
        <button type="button" className="dsv-aim__btn dsv-aim__btn--primary" onClick={onScan} disabled={warpActive} aria-label={`深空扫描 ${body.name}（F）`}>
          {scanning ? '成像中…' : body.anomaly ? '深空成像' : '深空扫描'} <kbd>F</kbd>
        </button>
        <button type="button" className="dsv-aim__btn" onClick={onWarp} disabled={warpActive} aria-label={`跃迁至 ${body.name}（G）`}>
          {warpActive ? '跃迁中…' : '跃迁'} <kbd>G</kbd>
        </button>
      </div>
      <p className="dsv-aim__foot">按 X 或 ✕ 关闭 · 移动准星到其它天体自动切换 · Esc 释放鼠标后可点击其它面板</p>
    </section>
  );
}
