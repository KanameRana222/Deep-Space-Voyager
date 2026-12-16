import { useEffect, useId, useRef } from 'react';
import { BODY_KIND_LABEL, type FlightBody } from '../flight/types';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { ArrowUpRight, Close } from './Icons';

export interface ScanReportProps {
  body: FlightBody;
  onClose: () => void;
  onWarp?: () => void;
}

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

interface ReportLabelProps {
  id: string;
  en: string;
  cn: string;
  count?: string;
}

function ReportLabel({ id, en, cn, count }: ReportLabelProps) {
  return (
    <h3 id={id} className="flight-report__label">
      <span className="flight-report__label-en">{en}</span>
      <i aria-hidden="true" />
      <span className="flight-report__label-cn">{cn}</span>
      {count ? <span className="flight-report__label-count">{count}</span> : null}
    </h3>
  );
}

/**
 * Non-anomaly spectral scan report. App owns global keys (Esc / G) and focus
 * restoration once the report is closed.
 */
export default function ScanReport({ body, onClose, onWarp }: ScanReportProps) {
  const uid = useId();
  const titleId = uid + '-report-title';
  const taglineId = uid + '-report-tagline';
  const metricsLabelId = uid + '-report-metrics';
  const readingsLabelId = uid + '-report-readings';
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useFocusTrap(true, panelRef, closeRef);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [body.id]);

  // App currently ignores G while a scan is open (its handler returns early on
  // scanRef.current). Handle the report's own “warp to this body” shortcut here;
  // App.startWarp is guarded by wrapActiveRef, so a future App-level G is safe too.
  useEffect(() => {
    if (!onWarp) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key.toLowerCase() !== 'g') return;
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
      }
      event.preventDefault();
      onClose();
      onWarp();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onWarp]);

  const kindLabel = BODY_KIND_LABEL[body.kind];
  const metrics = body.metrics.slice(0, 4);
  const readings = body.readings.slice(0, 8);

  const handleWarp = () => {
    onClose();
    onWarp?.();
  };

  return (
    <>
      <div className="flight-report__scrim" aria-hidden="true" onClick={onClose} />
      <aside
        ref={panelRef}
        className="flight-report"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={taglineId}
        tabIndex={-1}
        data-scan-report=""
      >
        <span className="flight-report__edge" aria-hidden="true" />

        <header className="flight-report__top">
          <p className="flight-report__eyebrow">
            <span className="flight-report__eyebrow-dot" aria-hidden="true" />
            <span>SPECTRAL SCAN</span>
            <i aria-hidden="true">/</i>
            <span>光谱扫描完成</span>
          </p>
          <button
            ref={closeRef}
            type="button"
            className="flight-report__close"
            onClick={onClose}
            aria-label="返回驾驶舱（Esc）"
            title="返回驾驶舱 · Esc"
          >
            <Close />
          </button>
        </header>

        <div
          ref={scrollRef}
          className="flight-report__scroll"
          tabIndex={0}
          role="region"
          aria-label={body.name + ' 扫描报告正文'}
        >
          <div className="flight-report__body" key={body.id}>
            <header className="flight-report__head">
              <p className="flight-report__scanmeta">
                <span className="flight-report__scan-id">SCAN {body.index}</span>
                <i aria-hidden="true">·</i>
                <span>{kindLabel}</span>
                <i aria-hidden="true">·</i>
                <span>{body.classification}</span>
              </p>
              <h2 id={titleId} className="flight-report__title">
                <span className="flight-report__cn">{body.name}</span>
                <span className="flight-report__en">{body.en}</span>
              </h2>
              <p className="flight-report__epithet">
                <span aria-hidden="true">◇</span>
                {body.epithet}
              </p>
              <p id={taglineId} className="flight-report__tagline">{body.tagline}</p>
            </header>

            <div className="flight-report__copy">
              <p className="flight-report__lead">{body.description}</p>
              <div className="flight-report__detail">
                <span className="flight-report__detail-tag">DETAIL / 勘测注记</span>
                <p>{body.detail}</p>
              </div>
            </div>

            <p className="flight-report__signal">
              <span>LOCKED SIGNAL / 锁定信号</span>
              <b>{body.signal}</b>
            </p>

            <section className="flight-report__section" aria-labelledby={metricsLabelId}>
              <ReportLabel id={metricsLabelId} en="SCAN METRICS" cn="核心读数" count={String(metrics.length).padStart(2, '0')} />
              <dl className="flight-report__metrics">
                {metrics.map((metric) => (
                  <div className="flight-report__metric" key={metric.label + metric.value}>
                    <dt>{metric.label}</dt>
                    <dd>
                      <span>{metric.value}</span>
                      {metric.unit ? <small>{metric.unit}</small> : null}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {readings.length > 0 ? (
              <section className="flight-report__section" aria-labelledby={readingsLabelId}>
                <ReportLabel
                  id={readingsLabelId}
                  en="SPECTRAL READINGS"
                  cn="光谱读数"
                  count={String(readings.length).padStart(2, '0')}
                />
                <dl className="flight-report__readings">
                  {readings.map((reading, index) => (
                    <div className="flight-report__reading" key={reading.label + index}>
                      <dt>
                        <span className="flight-report__reading-idx" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                        <span>{reading.label}</span>
                      </dt>
                      <dd>{reading.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {body.tags.length > 0 ? (
              <ul className="flight-report__tags" aria-label="特征标签">
                {body.tags.map((tag) => (
                  <li key={tag}>
                    <span aria-hidden="true">◇</span>
                    {tag}
                  </li>
                ))}
              </ul>
            ) : null}

            <p className="flight-report__footnote">
              <span aria-hidden="true">※</span>
              读数由机载摄谱仪在 {body.index} 号观测窗内积分并归一化至本地静止系；报告已写入星图目录。
            </p>
          </div>
        </div>

        <footer className="flight-report__foot">
          <button
            type="button"
            className={cx('flight-report__back', !onWarp && 'is-primary')}
            onClick={onClose}
            aria-label="返回驾驶舱（Esc）"
          >
            <span>返回驾驶舱</span>
            <kbd aria-hidden="true">Esc</kbd>
          </button>
          {onWarp ? (
            <button
              type="button"
              className="flight-report__warp"
              onClick={handleWarp}
              aria-label={'跃迁至' + body.name + '（快捷键 G）'}
              aria-keyshortcuts="G"
              title="跃迁至该天体 · G"
            >
              <span>跃迁至该天体</span>
              <kbd aria-hidden="true">G</kbd>
              <ArrowUpRight className="flight-report__warp-icon" />
            </button>
          ) : null}
        </footer>
      </aside>
    </>
  );
}
