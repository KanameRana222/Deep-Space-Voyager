import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  BODY_KIND_LABEL,
  type BodyKind,
  type FlightBody,
  type FlightStats,
  type FlightTelemetry,
} from '../flight/types';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  ArrowRight,
  BrandMark,
  Close,
  EyeIcon,
  KeyboardIcon,
  Sliders,
  SoundOff,
  SoundOn,
} from './Icons';

export interface FlightHudProps {
  body: FlightBody;
  bodies: FlightBody[];
  distances: Record<string, number>;
  discovered: ReadonlySet<string>;
  selectedId: string | null;
  telemetry: FlightTelemetry;
  stats: FlightStats | null;
  soundOn: boolean;
  warpActive: boolean;
  scanning: boolean;
  onSelect: (id: string) => void;
  onScan: () => void;
  onWarp: () => void;
  onCycle: () => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onToggleHud: () => void;
  onThrottleHold: (dir: 1 | 0 | -1) => void;
  onBoostHold: (down: boolean) => void;
  onBrake: () => void;
}

/* ── helpers ─────────────────────────────────────────────────────────── */

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

const SHORT_KIND: Record<BodyKind, string> = {
  star: '恒星',
  gas: '气巨',
  ice: '冰巨',
  lava: '熔岩',
  ocean: '海洋',
  desert: '荒漠',
  garden: '宜居',
  metal: '铁质',
  crystal: '晶质',
  moon: '卫星',
  belt: '小行星带',
  blackhole: '黑洞',
  pulsar: '脉冲星',
  comet: '彗星',
};

const SPEED_INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const SPEED_DEC = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function formatSpeed(speed: number): string {
  if (!Number.isFinite(speed) || speed <= 0) return '0';
  if (speed >= 100000) return (speed / 1000).toFixed(0) + 'k';
  if (speed >= 1000) return SPEED_INT.format(Math.round(speed));
  return speed < 100 ? SPEED_DEC.format(speed) : SPEED_INT.format(Math.round(speed));
}

function formatDistance(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  if (value >= 10000) return (value / 1000).toFixed(1) + 'k u';
  if (value >= 1000) return (value / 1000).toFixed(2) + 'k u';
  return SPEED_INT.format(Math.round(value)) + ' u';
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    onChange();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }, [query]);

  return matches;
}

/* ── local instrument glyphs (same stroke language as Icons.tsx) ─────── */

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M3.5 6 8 10.5 12.5 6" />
    </svg>
  );
}

function ScanIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="5.1" />
      <path d="M8 1.3v2.2M8 12.5v2.2M1.3 8h2.2M12.5 8h2.2" />
      <circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

function WarpIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M2.4 3.9 6.1 8l-3.7 4.1M8.2 3.9 11.9 8l-3.7 4.1" />
    </svg>
  );
}

function ArrowUpIcon() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M8 13.2V3M3.7 7.3 8 3l4.3 4.3" />
    </svg>
  );
}

function ArrowDownIcon() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M8 2.8V13M3.7 8.7 8 13l4.3-4.3" />
    </svg>
  );
}

function BoltIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M8.9 1.6 3.4 9h4L7.1 14.4 12.6 7h-4z" />
    </svg>
  );
}

function BrakeIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="5.5" />
      <rect x="5.9" y="5.9" width="4.2" height="4.2" />
    </svg>
  );
}

function DragIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M2.4 8h11.2M8 2.4v11.2M5.7 4.7 8 2.4l2.3 2.3M5.7 11.3 8 13.6l2.3-2.3M4.7 5.7 2.4 8l2.3 2.3M11.3 5.7 13.6 8l-2.3 2.3" />
    </svg>
  );
}

/* ── instrument primitives ───────────────────────────────────────────── */

type Tone = 'accent' | 'cyan' | 'warn' | 'muted';

function Meter({ value, label, tone = 'accent' }: { value: number; label: string; tone?: Tone }) {
  const pct = Math.round(clampPct(value));
  return (
    <div
      className={cx('flight-hud__meter', 'flight-hud__meter--' + tone)}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <span className="flight-hud__meter-fill" style={{ width: pct + '%' }} />
      <span className="flight-hud__meter-ticks" aria-hidden="true" />
    </div>
  );
}

interface HintDef {
  keys?: string[];
  text?: string;
  label: string;
}

const HINTS: HintDef[] = [
  { keys: ['W', 'S'], label: '推进' },
  { keys: ['A', 'D'], label: '滚转' },
  { text: '点击', label: '接管鼠标' },
  { keys: ['Q', 'E'], label: '偏航' },
  { keys: ['Shift'], label: '超载→超光速' },
  { keys: ['Space'], label: '制动' },
  { keys: ['G'], label: '跃迁' },
  { keys: ['F'], label: '扫描' },
  { keys: ['T'], label: '下一目标' },
];

function Hint({ hint }: { hint: HintDef }) {
  return (
    <span className="flight-hud__hint">
      {hint.keys
        ? hint.keys.map((key) => <kbd key={key}>{key}</kbd>)
        : <span className="flight-hud__hint-touch">{hint.text}</span>}
      <span>{hint.label}</span>
    </span>
  );
}

/* ── FlightHud ───────────────────────────────────────────────────────── */

export default function FlightHud({
  body,
  bodies,
  distances,
  discovered,
  selectedId,
  telemetry,
  stats,
  soundOn,
  warpActive,
  scanning,
  onSelect,
  onScan,
  onWarp,
  onCycle,
  onToggleSound,
  onOpenSettings,
  onOpenShortcuts,
  onToggleHud,
  onThrottleHold,
  onBoostHold,
  onBrake,
}: FlightHudProps) {
  const uid = useId();
  const titleId = uid + '-target-title';
  const catalogTitleId = uid + '-catalog-title';
  const catalogListId = uid + '-catalog-list';
  const readoutsId = uid + '-readouts';

  const isMobile = useMediaQuery('(max-width: 820px)');
  const [catalogOpen, setCatalogOpen] = useState<boolean>(() => !isMobile);
  const [telemetryOpen, setTelemetryOpen] = useState<boolean>(true);
  const [heldThrottle, setHeldThrottle] = useState<0 | 1 | -1>(0);
  const [boostHeld, setBoostHeld] = useState<boolean>(false);

  const catalogRef = useRef<HTMLElement>(null);
  const catalogCloseRef = useRef<HTMLButtonElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const tabRef = useRef<HTMLButtonElement>(null);
  const prevCatalogOpenRef = useRef<boolean>(catalogOpen);

  const drawerModal = isMobile && catalogOpen;
  useFocusTrap(drawerModal, catalogRef, catalogCloseRef);

  const holdRef = useRef<{ throttle: 0 | 1 | -1; boost: boolean }>({ throttle: 0, boost: false });
  const callbacksRef = useRef({ onThrottleHold, onBoostHold });
  callbacksRef.current = { onThrottleHold, onBoostHold };

  const activeId = selectedId ?? body.id;
  const currentIndex = bodies.findIndex((item) => item.id === activeId);
  const nextBody = bodies.length > 0 ? bodies[(currentIndex >= 0 ? currentIndex + 1 : 0) % bodies.length] : null;

  const anomalyTotal = bodies.filter((item) => item.anomaly).length;
  const anomalyFound = bodies.filter((item) => item.anomaly && discovered.has(item.id)).length;
  const discoveredCount = bodies.filter((item) => discovered.has(item.id)).length;
  const isScanned = discovered.has(body.id);
  const kindLabel = BODY_KIND_LABEL[body.kind];
  const scanName = body.anomaly ? '深空成像' : '深空扫描';
  const scanBusy = body.anomaly ? '成像中…' : '扫描中…';
  const scanDisabled = scanning || warpActive;
  const warpDisabled = warpActive || scanning;
  const nextDisabled = warpActive || scanning;
  const topMetrics = body.metrics.slice(0, 3);

  const throttlePct = Math.round(clamp01(telemetry.throttle) * 100);
  const boostPct = Math.round(clamp01(telemetry.boost) * 100);
  const fuelPct = Math.round(clampPct(telemetry.fuel));
  const heatPct = Math.round(clampPct(telemetry.heat));
  const hullPct = Math.round(clampPct(telemetry.hull));
  const warpPct = Math.round(clamp01(telemetry.warp) * 100);
  const heatTone: Tone = heatPct >= 75 ? 'warn' : 'accent';
  const fuelTone: Tone = fuelPct <= 20 ? 'warn' : 'cyan';
  const hullTone: Tone = hullPct <= 30 ? 'warn' : 'cyan';
  const fpsLine = stats ? stats.fps + ' FPS · ' + stats.quality.toUpperCase() + ' · ' + (stats.hdr ? 'HDR' : 'SDR') : 'SYS CALIBRATING';

  /* catalog drawer: default state tracks the viewport */
  useEffect(() => {
    setCatalogOpen(!isMobile);
  }, [isMobile]);

  /* mobile drawer behaves like a modal: Esc closes it before App handles Esc */
  useEffect(() => {
    if (!drawerModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setCatalogOpen(false);
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [drawerModal]);

  /* return focus to the trigger after the drawer / folded catalog is dismissed */
  useEffect(() => {
    if (prevCatalogOpenRef.current && !catalogOpen) {
      const target = isMobile ? fabRef.current : tabRef.current;
      target?.focus({ preventScroll: true });
    }
    prevCatalogOpenRef.current = catalogOpen;
  }, [catalogOpen, isMobile]);

  /* ── touch hold controls ── */
  const releaseThrottle = useCallback((dir?: 1 | -1) => {
    if (holdRef.current.throttle === 0) return;
    if (dir !== undefined && holdRef.current.throttle !== dir) return;
    holdRef.current.throttle = 0;
    setHeldThrottle(0);
    callbacksRef.current.onThrottleHold(0);
  }, []);

  const releaseBoost = useCallback(() => {
    if (!holdRef.current.boost) return;
    holdRef.current.boost = false;
    setBoostHeld(false);
    callbacksRef.current.onBoostHold(false);
  }, []);

  const releaseAll = useCallback(() => {
    releaseThrottle();
    releaseBoost();
  }, [releaseThrottle, releaseBoost]);

  useEffect(() => {
    if (warpActive) releaseAll();
  }, [warpActive, releaseAll]);

  useEffect(() => {
    const onBlur = () => releaseAll();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') releaseAll();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      releaseAll();
    };
  }, [releaseAll]);

  const beginThrottle = (dir: 1 | -1) => {
    if (warpActive || holdRef.current.throttle === dir) return;
    holdRef.current.throttle = dir;
    setHeldThrottle(dir);
    callbacksRef.current.onThrottleHold(dir);
  };

  const beginBoost = () => {
    if (warpActive || holdRef.current.boost) return;
    holdRef.current.boost = true;
    setBoostHeld(true);
    callbacksRef.current.onBoostHold(true);
  };

  const pointerThrottle = (dir: 1 | -1) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    beginThrottle(dir);
  };

  const pointerBoost = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    beginBoost();
  };

  const holdKeyDown = (begin: () => void) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.repeat) return;
    event.preventDefault();
    begin();
  };

  const holdKeyUp = (release: () => void) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    release();
  };

  const selectBody = (id: string) => {
    onSelect(id);
    if (isMobile) setCatalogOpen(false);
  };

  return (
    <div className="flight-hud" data-flight-hud="">
      {/* ── top bar ────────────────────────────────────────────────── */}
      <header className="flight-hud__top">
        <div className="flight-hud__brand">
          <BrandMark className="flight-hud__brand-mark" />
          <div className="flight-hud__brand-copy">
            <p className="flight-hud__brand-title">DEEP SPACE VOYAGER</p>
            <p className="flight-hud__brand-sub">深空旅者 · 烛龙星系 <span>ZHULONG</span></p>
          </div>
        </div>

        <div className="flight-hud__mode">
          <p className="flight-hud__mode-line">
            <span className={cx('flight-hud__mode-dot', (warpActive || scanning) && 'is-active')} aria-hidden="true" />
            <span className="flight-hud__mode-en">FIRST-PERSON FLIGHT</span>
            <i aria-hidden="true">/</i>
            <span className="flight-hud__mode-cn">航行模式</span>
          </p>
          <p className="flight-hud__mode-status" aria-hidden="true">
            <span className={cx('flight-hud__status-light', warpActive ? 'is-warp' : scanning ? 'is-scan' : 'is-on')}>
              <i />{warpActive ? 'WARP ENGAGED' : scanning ? 'SCANNING' : 'NAV LOCK'}
            </span>
            <span className="flight-hud__status-light"><i />OPTICS</span>
            <span className="flight-hud__status-light"><i />LINK</span>
          </p>
        </div>

        <div className="flight-hud__top-right">
          <div className="flight-hud__counts" aria-live="polite">
            <span className="flight-hud__count">
              <span className="flight-hud__count-label">异常勘测</span>
              <span className="flight-hud__count-value"><b>{anomalyFound}</b><i>/</i>{anomalyTotal}</span>
            </span>
            <span className="flight-hud__count-rule" aria-hidden="true" />
            <span className="flight-hud__count">
              <span className="flight-hud__count-label">已记录</span>
              <span className="flight-hud__count-value"><b>{discoveredCount}</b><i>/</i>{bodies.length}</span>
            </span>
          </div>

          <div className="flight-hud__tools" role="group" aria-label="飞行界面控制">
            <button
              type="button"
              className="flight-hud__tool"
              onClick={onToggleHud}
              aria-label="隐藏 HUD（快捷键 H）"
              aria-keyshortcuts="H"
              title="隐藏 HUD · H"
            >
              <EyeIcon />
              <span className="flight-hud__tool-key" aria-hidden="true">H</span>
            </button>
            <button
              type="button"
              className={cx('flight-hud__tool', soundOn && 'is-on')}
              onClick={onToggleSound}
              aria-pressed={soundOn}
              aria-label={soundOn ? '关闭环境声' : '开启环境声'}
              title={soundOn ? '环境声：开 · 点击关闭' : '环境声：关 · 点击开启'}
            >
              {soundOn ? <SoundOn /> : <SoundOff />}
            </button>
            <button
              type="button"
              className="flight-hud__tool"
              onClick={onOpenSettings}
              aria-label="打开飞行设置"
              title="飞行设置"
            >
              <Sliders />
            </button>
            <button
              type="button"
              className="flight-hud__tool"
              onClick={onOpenShortcuts}
              aria-label="查看键盘快捷键（?）"
              title="快捷键 · ?"
            >
              <KeyboardIcon />
              <span className="flight-hud__tool-key" aria-hidden="true">?</span>
            </button>
          </div>
        </div>
      </header>

      {/* ── target lock card ───────────────────────────────────────── */}
      <section
        className={cx('flight-hud__target', scanning && 'is-scanning', warpActive && 'is-warping')}
        aria-labelledby={titleId}
        aria-busy={scanning || warpActive}
      >
        <span className="flight-hud__target-rule" aria-hidden="true" />
        <span className="flight-hud__target-corner flight-hud__target-corner--tl" aria-hidden="true" />
        <span className="flight-hud__target-corner flight-hud__target-corner--br" aria-hidden="true" />

        <header className="flight-hud__target-head">
          <div className="flight-hud__lock">
            <span className="flight-hud__lock-dot" aria-hidden="true" />
            <span className="flight-hud__eyebrow">TARGET LOCK</span>
            <span className="flight-hud__eyebrow-cn">目标锁定</span>
          </div>
          <div className="flight-hud__target-meta">
            {body.anomaly ? (
              <span className="flight-hud__badge flight-hud__badge--anomaly">
                <i aria-hidden="true" />异常 <em>ANOMALY</em>
              </span>
            ) : isScanned ? (
              <span className="flight-hud__badge"><i aria-hidden="true" />已记录 <em>LOGGED</em></span>
            ) : null}
            <span className="flight-hud__target-index">
              TGT <b>{body.index}</b><i>/</i>{String(bodies.length).padStart(2, '0')}
            </span>
          </div>
        </header>

        <h2 id={titleId} className="flight-hud__target-title">
          <span className="flight-hud__target-cn">{body.name}</span>
          <span className="flight-hud__target-en">{body.en}</span>
        </h2>

        <p className="flight-hud__target-kind">
          <span className="flight-hud__target-kind-cn">{kindLabel}</span>
          <i aria-hidden="true">/</i>
          <span className="flight-hud__target-class">{body.classification}</span>
        </p>

        <p className="flight-hud__target-tagline" title={body.tagline}>{body.tagline}</p>

        <dl className="flight-hud__metrics" aria-label="目标核心读数">
          {topMetrics.map((metric) => (
            <div className="flight-hud__metric" key={metric.label + metric.value}>
              <dt>{metric.label}</dt>
              <dd>
                <span className="flight-hud__metric-value">{metric.value}</span>
                {metric.unit ? <span className="flight-hud__metric-unit">{metric.unit}</span> : null}
              </dd>
            </div>
          ))}
        </dl>

        <div className="flight-hud__actions">
          <button
            type="button"
            className="flight-hud__action flight-hud__action--scan"
            onClick={onScan}
            disabled={scanDisabled}
            aria-label={scanning ? scanBusy + '（快捷键 F）' : scanName + '（快捷键 F）'}
            aria-keyshortcuts="F"
            title={scanName + ' · F'}
          >
            <span className="flight-hud__action-icon" aria-hidden="true"><ScanIcon /></span>
            <span className="flight-hud__action-label">{scanning ? scanBusy : scanName}</span>
            <kbd className="flight-hud__key" aria-hidden="true">F</kbd>
            {scanning ? <span className="flight-hud__action-sweep" aria-hidden="true" /> : null}
          </button>
          <button
            type="button"
            className="flight-hud__action flight-hud__action--warp"
            onClick={onWarp}
            disabled={warpDisabled}
            aria-label={warpActive ? '跃迁进行中' : '跃迁（快捷键 G）'}
            aria-keyshortcuts="G"
            title={warpActive ? '跃迁进行中' : '跃迁 · G'}
          >
            {warpActive ? (
              <span className="flight-hud__spinner" aria-hidden="true" />
            ) : (
              <span className="flight-hud__action-icon" aria-hidden="true"><WarpIcon /></span>
            )}
            <span className="flight-hud__action-label">{warpActive ? '跃迁中…' : '跃迁'}</span>
            {warpActive ? null : <kbd className="flight-hud__key" aria-hidden="true">G</kbd>}
          </button>
        </div>

        <button
          type="button"
          className="flight-hud__next"
          onClick={onCycle}
          disabled={nextDisabled}
          aria-label={nextBody ? '下一目标：' + nextBody.name + ' ' + nextBody.en + '（快捷键 T）' : '下一目标（快捷键 R）'}
          aria-keyshortcuts="T"
          title="下一目标 · T"
        >
          <span className="flight-hud__next-label">下一目标</span>
          <span className="flight-hud__next-name" aria-hidden="true">
            {nextBody ? nextBody.index + ' · ' + nextBody.name : '—'}
          </span>
          <span className="flight-hud__next-arrow" aria-hidden="true"><ArrowRight /></span>
          <kbd className="flight-hud__key flight-hud__key--quiet" aria-hidden="true">T</kbd>
        </button>

        <span className="sr-only" role="status" aria-live="polite">
          {warpActive ? '跃迁进行中' : scanning ? body.name + ' 深空扫描进行中' : ''}
        </span>
      </section>

      {/* ── star catalog ───────────────────────────────────────────── */}
      {isMobile && catalogOpen ? (
        <div className="flight-hud__catalog-scrim" aria-hidden="true" onClick={() => setCatalogOpen(false)} />
      ) : null}

      <button
        ref={fabRef}
        type="button"
        className={cx('flight-hud__catalog-fab', catalogOpen && 'is-hidden')}
        onClick={() => setCatalogOpen(true)}
        aria-expanded={catalogOpen}
        aria-controls={catalogListId}
        aria-label="展开星图目录，共 17 个天体"
        tabIndex={catalogOpen ? -1 : 0}
        title="星图目录"
      >
        <span>目录</span>
        <b>{bodies.length}</b>
        <ChevronIcon className="flight-hud__fab-chevron" />
      </button>

      <button
        ref={tabRef}
        type="button"
        className={cx('flight-hud__catalog-tab', catalogOpen && 'is-hidden')}
        onClick={() => setCatalogOpen(true)}
        aria-expanded={catalogOpen}
        aria-controls={catalogListId}
        aria-label="展开星图目录"
        tabIndex={catalogOpen ? -1 : 0}
        title="展开星图目录"
      >
        <span>STAR CATALOG</span>
        <b>{bodies.length}</b>
      </button>

      {catalogOpen ? (
        <aside
          ref={catalogRef}
          id={uid + '-catalog'}
          className={cx('flight-hud__catalog', drawerModal && 'is-drawer')}
          role={drawerModal ? 'dialog' : undefined}
          aria-modal={drawerModal ? true : undefined}
          aria-labelledby={catalogTitleId}
          tabIndex={-1}
        >
          <span className="flight-hud__drawer-grab" aria-hidden="true" />
          <header className="flight-hud__cat-head">
            <div className="flight-hud__cat-heading">
              <p className="flight-hud__eyebrow">STAR CATALOG</p>
              <h2 id={catalogTitleId} className="flight-hud__cat-title">星图目录</h2>
            </div>
            <button
              ref={catalogCloseRef}
              type="button"
              className="flight-hud__cat-close"
              onClick={() => setCatalogOpen(false)}
              aria-label={drawerModal ? '收起星图目录' : '折叠星图目录'}
              aria-expanded={true}
              aria-controls={catalogListId}
              title={drawerModal ? '收起目录' : '折叠目录'}
            >
              {drawerModal ? <Close /> : <ChevronIcon className="flight-hud__cat-close-chevron" />}
            </button>
          </header>

          <div className="flight-hud__cat-stats">
            <span>已记录 <b>{discoveredCount}</b><i>/</i>{bodies.length}</span>
            <span className="flight-hud__cat-stats-rule" aria-hidden="true" />
            <span>异常 <b>{anomalyFound}</b><i>/</i>{anomalyTotal}</span>
            <span className="flight-hud__cat-stats-side" aria-hidden="true">ZHULONG SECTOR</span>
          </div>

          <ul id={catalogListId} className="flight-hud__cat-list" aria-label="烛龙星系天体目录">
            {bodies.map((item, index) => {
              const active = item.id === activeId;
              const scanned = discovered.has(item.id);
              const distance = formatDistance(distances[item.id]);
              return (
                <li
                  key={item.id}
                  className="flight-hud__cat-item"
                  style={{ animationDelay: Math.min(index, 14) * 18 + 'ms' }}
                >
                  <button
                    type="button"
                    className={cx(
                      'flight-hud__cat-row',
                      active && 'is-selected',
                      scanned && 'is-scanned',
                      item.anomaly && 'is-anomaly',
                    )}
                    onClick={() => selectBody(item.id)}
                    disabled={warpActive}
                    aria-current={active ? 'true' : undefined}
                    aria-label={
                      item.index + ' ' + item.name + ' ' + item.en + '，' + BODY_KIND_LABEL[item.kind] + '，距离 ' +
                      distance + '，' + (scanned ? '已记录' : '未记录') + (item.anomaly ? '，深空异常' : '')
                    }
                    title={item.name + ' ' + item.en + ' · ' + BODY_KIND_LABEL[item.kind]}
                  >
                    <span className="flight-hud__cat-index" aria-hidden="true">{item.index}</span>
                    <span className="flight-hud__cat-name" aria-hidden="true">{item.name}</span>
                    <span className="flight-hud__cat-en" aria-hidden="true">{item.en}</span>
                    <span className="flight-hud__cat-kind" aria-hidden="true">{SHORT_KIND[item.kind]}</span>
                    <span className="flight-hud__cat-dist" aria-hidden="true">{distance}</span>
                    <span className="flight-hud__cat-mark" aria-hidden="true">{scanned ? '◆' : '◇'}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          <footer className="flight-hud__cat-foot">
            <span><i aria-hidden="true">◆</i> 已记录</span>
            <span><i aria-hidden="true">◇</i> 未记录</span>
            <span className="flight-hud__cat-foot-side" aria-hidden="true">SELECT / LOCK</span>
          </footer>
        </aside>
      ) : null}

      {/* ── flight deck: hints, telemetry, touch controls ──────────── */}
      <div className={cx('flight-hud__deck', !telemetryOpen && 'is-collapsed')}>
        <p className="flight-hud__hints" aria-label="键盘飞行操作提示">
          {HINTS.map((hint, index) => (
            <span className="flight-hud__hint-wrap" key={hint.label}>
              {index > 0 ? <span className="flight-hud__hint-sep" aria-hidden="true">·</span> : null}
              <Hint hint={hint} />
            </span>
          ))}
        </p>

        <div className="flight-hud__telemetry">
          <div className="flight-hud__speed">
            <p className="flight-hud__eyebrow">VELOCITY <i aria-hidden="true">/</i> 航速</p>
            <p className="flight-hud__speed-value">
              <span className="flight-hud__speed-num">{formatSpeed(telemetry.speed)}</span>
              <span className="flight-hud__speed-unit">u/s</span>
            </p>
            <span className="flight-hud__ruler" aria-hidden="true" />
          </div>

          <div className="flight-hud__readouts" id={readoutsId}>
            <div className="flight-hud__gauges">
              <div className="flight-hud__gauge">
                <div className="flight-hud__gauge-head">
                  <span className="flight-hud__gauge-label">THRUST <i aria-hidden="true">/</i> <span className="flight-hud__label-cn">推进</span></span>
                  <span className="flight-hud__gauge-value">{throttlePct}<small>%</small></span>
                </div>
                <Meter value={throttlePct} label="推进器推力" tone="accent" />
              </div>
              <div className={cx('flight-hud__gauge', boostPct > 0 && 'is-hot')}>
                <div className="flight-hud__gauge-head">
                  <span className="flight-hud__gauge-label">BOOST <i aria-hidden="true">/</i> <span className="flight-hud__label-cn">超载</span></span>
                  <span className="flight-hud__gauge-value">{boostPct}<small>%</small></span>
                </div>
                <Meter value={boostPct} label="超载推力" tone="warn" />
              </div>
            </div>

            <div className="flight-hud__resources">
              <div className="flight-hud__res">
                <div className="flight-hud__res-head">
                  <span className="flight-hud__res-label">FUEL <i aria-hidden="true">/</i> <span className="flight-hud__label-cn">燃料</span></span>
                  <span className="flight-hud__res-value">{fuelPct}</span>
                </div>
                <Meter value={fuelPct} label="燃料" tone={fuelTone} />
              </div>
              <div className="flight-hud__res">
                <div className="flight-hud__res-head">
                  <span className="flight-hud__res-label">HEAT <i aria-hidden="true">/</i> <span className="flight-hud__label-cn">船体温度</span></span>
                  <span className="flight-hud__res-value">{heatPct}</span>
                </div>
                <Meter value={heatPct} label="船体温度" tone={heatTone} />
              </div>
              <div className="flight-hud__res">
                <div className="flight-hud__res-head">
                  <span className="flight-hud__res-label">HULL <i aria-hidden="true">/</i> <span className="flight-hud__label-cn">舰体完整</span></span>
                  <span className="flight-hud__res-value">{hullPct}</span>
                </div>
                <Meter value={hullPct} label="舰体完整度" tone={hullTone} />
              </div>
            </div>
          </div>

          <div className={cx('flight-hud__warp', warpActive && 'is-active')}>
            <div className="flight-hud__warp-head">
              <span className="flight-hud__eyebrow">WARP DRIVE <i aria-hidden="true">/</i> 跃迁</span>
              <span className="flight-hud__warp-state">
                <i aria-hidden="true" />{warpActive ? '跃迁中' : '待命'}
              </span>
            </div>
            <div className="flight-hud__warp-row">
              <Meter value={warpPct} label="跃迁充能" tone="accent" />
              <span className="flight-hud__warp-num">{warpPct}%</span>
            </div>
            <p className="flight-hud__sys">{fpsLine}</p>
          </div>

          <button
            type="button"
            className="flight-hud__telemetry-toggle"
            onClick={() => setTelemetryOpen((open) => !open)}
            aria-expanded={telemetryOpen}
            aria-controls={readoutsId}
            aria-label={telemetryOpen ? '折叠遥测读数' : '展开遥测读数'}
            title={telemetryOpen ? '折叠遥测读数' : '展开遥测读数'}
          >
            <ChevronIcon className={cx('flight-hud__telemetry-chevron', !telemetryOpen && 'is-flipped')} />
          </button>
        </div>

        <div className="flight-hud__touch" role="group" aria-label="触控飞行控制">
          <div className="flight-hud__touch-pair">
            <button
              type="button"
              className={cx('flight-hud__touch-btn', heldThrottle === -1 && 'is-held')}
              onPointerDown={pointerThrottle(-1)}
              onPointerUp={() => releaseThrottle(-1)}
              onPointerCancel={() => releaseThrottle(-1)}
              onPointerLeave={() => releaseThrottle(-1)}
              onLostPointerCapture={() => releaseThrottle(-1)}
              onKeyDown={holdKeyDown(() => beginThrottle(-1))}
              onKeyUp={holdKeyUp(() => releaseThrottle(-1))}
              onContextMenu={(event) => event.preventDefault()}
              disabled={warpActive}
              aria-label="减速（按住）"
              title="减速 · 按住"
            >
              <ArrowDownIcon />
              <span className="flight-hud__touch-name">减速</span>
              <span className="flight-hud__touch-en" aria-hidden="true">RETRO</span>
            </button>
            <button
              type="button"
              className={cx('flight-hud__touch-btn', 'flight-hud__touch-btn--thrust', heldThrottle === 1 && 'is-held')}
              onPointerDown={pointerThrottle(1)}
              onPointerUp={() => releaseThrottle(1)}
              onPointerCancel={() => releaseThrottle(1)}
              onPointerLeave={() => releaseThrottle(1)}
              onLostPointerCapture={() => releaseThrottle(1)}
              onKeyDown={holdKeyDown(() => beginThrottle(1))}
              onKeyUp={holdKeyUp(() => releaseThrottle(1))}
              onContextMenu={(event) => event.preventDefault()}
              disabled={warpActive}
              aria-label="推进（按住）"
              title="推进 · 按住"
            >
              <ArrowUpIcon />
              <span className="flight-hud__touch-name">推进</span>
              <span className="flight-hud__touch-en" aria-hidden="true">THRUST</span>
            </button>
          </div>

          <div className="flight-hud__touch-mid" aria-hidden="true">
            <DragIcon />
            <span>拖拽画面<br />转向</span>
          </div>

          <div className="flight-hud__touch-pair flight-hud__touch-pair--right">
            <button
              type="button"
              className={cx('flight-hud__touch-btn', boostHeld && 'is-held')}
              onPointerDown={pointerBoost}
              onPointerUp={releaseBoost}
              onPointerCancel={releaseBoost}
              onPointerLeave={releaseBoost}
              onLostPointerCapture={releaseBoost}
              onKeyDown={holdKeyDown(beginBoost)}
              onKeyUp={holdKeyUp(releaseBoost)}
              onContextMenu={(event) => event.preventDefault()}
              disabled={warpActive}
              aria-label="超载（按住）"
              title="超载 · 按住"
            >
              <BoltIcon />
              <span className="flight-hud__touch-name">超载</span>
              <span className="flight-hud__touch-en" aria-hidden="true">BOOST</span>
            </button>
            <button
              type="button"
              className="flight-hud__touch-btn flight-hud__touch-btn--brake"
              onClick={onBrake}
              disabled={warpActive}
              aria-label="制动"
              aria-keyshortcuts="Space"
              title="制动"
            >
              <BrakeIcon />
              <span className="flight-hud__touch-name">制动</span>
              <span className="flight-hud__touch-en" aria-hidden="true">BRAKE</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
