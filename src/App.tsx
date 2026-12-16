import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { TARGETS } from './data/targets';
import { AmbientAudio } from './audio/AmbientAudio';
import { detectWebGL2 } from './utils/webgl';
import { FlightEngine } from './flight/FlightEngine';
import { FLIGHT_BODIES, getFlightBody } from './flight/system';
import type { FlightBody, FlightStats, FlightTelemetry } from './flight/types';
import type { QualityMode } from './engine/types';
import Awakening from './components/Awakening';
import FlightHud from './components/FlightHud';
import FlightLog, { type LogEntry, type LogTone } from './components/FlightLog';
import AimPanel from './components/AimPanel';
import CockpitScreens from './components/CockpitScreens';
import ScanReport from './components/ScanReport';
import AnomalyScan from './components/AnomalyScan';
import { SettingsPanel, type MotionPref } from './components/SettingsPanel';
import { ShortcutsOverlay } from './components/ShortcutsOverlay';
import { Fallback } from './components/Fallback';
import { EyeIcon } from './components/Icons';

interface InitialConfig {
  selectedId: string;
  qualityMode: QualityMode;
  motionPref: MotionPref;
  osReduced: boolean;
  effectiveReduced: boolean;
  skipIntro: boolean;
}

type ScanState = { id: string; mode: 'anomaly' | 'report' } | null;

const QUALITY_MODES: QualityMode[] = ['auto', 'high', 'balanced', 'performance'];
const ANOMALY_IDS = ['omega', 'aurelia', 'vesper', 'echo', 'zhulong', 'verdant', 'pilgrim'];

function readInitialConfig(): InitialConfig {
  const params = new URLSearchParams(window.location.search);
  // Deliberately ignore location.hash: older builds wrote #vesper (etc.) into
  // the address bar. Only explicit ?body=... may pick the starting body.
  const rawBody = params.get('body');
  const selectedId = (rawBody ? getFlightBody(rawBody)?.id : null) ?? 'vesper';
  let qualityMode: QualityMode = 'auto';
  const qParam = params.get('quality');
  if (qParam && QUALITY_MODES.includes(qParam as QualityMode)) qualityMode = qParam as QualityMode;
  else {
    try {
      const saved = window.localStorage.getItem('dsv:quality');
      if (saved && QUALITY_MODES.includes(saved as QualityMode)) qualityMode = saved as QualityMode;
    } catch { /* storage disabled */ }
  }
  let motionPref: MotionPref = 'system';
  const motionParam = params.get('motion');
  if (motionParam === 'reduce' || motionParam === 'reduced') motionPref = 'reduced';
  else {
    try {
      const saved = window.localStorage.getItem('dsv:motion');
      if (saved === 'system' || saved === 'reduced') motionPref = saved;
    } catch { /* storage disabled */ }
  }
  let osReduced = false;
  try { osReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { osReduced = false; }
  const effectiveReduced = motionPref === 'reduced' || (motionPref === 'system' && osReduced);
  const skipIntro = params.get('intro') === '0' || params.get('skipintro') === '1';
  return { selectedId, qualityMode, motionPref, osReduced, effectiveReduced, skipIntro };
}

function persist(key: string, value: string): void {
  try { window.localStorage.setItem(key, value); } catch { /* no-op */ }
}

function emptyTelemetry(selectedId: string): FlightTelemetry {
  return { speed: 0, throttle: 0, boost: 0, fuel: 100, heat: 0, hull: 100, warp: 0, selectedId, discovered: [], version: 0, distances: {}, aimedId: null, ftl: 0, gravity: 0, gravityBody: null, yaw: 0, pitch: 0, roll: 0 };
}

function frequenciesFor(body: FlightBody): number[] {
  if (body.featuredTargetId) return TARGETS[body.featuredTargetId].sound;
  const base = 39 + (Number(body.index) || 1) * 1.7;
  return [base, base * 1.5, base * 2.01];
}

function accentFor(body: FlightBody): { main: string; soft: string; rgb: string } {
  if (body.featuredTargetId) {
    const t = TARGETS[body.featuredTargetId];
    return { main: t.accent, soft: t.accentSoft, rgb: t.accentRgb.join(', ') };
  }
  return { main: '#e9b37d', soft: '#f6d7b8', rgb: '233, 179, 125' };
}

export default function App() {
  const [probe] = useState(detectWebGL2);
  if (!probe.ok) return <Fallback kind="webgl" reason={probe.reason} />;
  return <FlightApp />;
}

function FlightApp() {
  const initialRef = useRef<InitialConfig | null>(null);
  if (initialRef.current === null) initialRef.current = readInitialConfig();
  const initial = initialRef.current;

  const flightCanvasRef = useRef<HTMLCanvasElement>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<FlightEngine | null>(null);
  const audioRef = useRef<AmbientAudio | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const [booted, setBooted] = useState(initial.skipIntro || initial.effectiveReduced);
  const [introKey, setIntroKey] = useState(0);
  const [engineKey, setEngineKey] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const [fatal, setFatal] = useState<{ message: string } | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [qualityMode, setQualityMode] = useState<QualityMode>(initial.qualityMode);
  const [motionPref, setMotionPref] = useState<MotionPref>(initial.motionPref);
  const [osReduced, setOsReduced] = useState(initial.osReduced);
  const [selectedId, setSelectedId] = useState(initial.selectedId);
  const [discovered, setDiscovered] = useState<Set<string>>(new Set());
  const [scan, setScan] = useState<ScanState>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [cleanMode, setCleanMode] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [warpActive, setWarpActive] = useState(false);
  const [stats, setStats] = useState<FlightStats | null>(null);
  const [telemetry, setTelemetry] = useState<FlightTelemetry>(() => emptyTelemetry(initial.selectedId));
  const [toast, setToast] = useState('');
  const [paused, setPaused] = useState(false);
  const [destroyedInfo, setDestroyedInfo] = useState<{ cause: string; body?: string } | null>(null);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [aimDismissed, setAimDismissed] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([
    { id: 1, time: 'T+00:00', text: '全息驾驶舱上线 · 曲速引擎待命', tone: 'info' },
    { id: 2, time: 'T+00:01', text: '抵达烛龙星系外围 · 开始全谱扫描', tone: 'info' },
    { id: 3, time: 'T+00:02', text: '光学阵列捕获环带巨行星「织环」· 等待导航指令', tone: 'info' },
  ]);

  const selectedBody = useMemo(() => getFlightBody(selectedId) ?? getFlightBody('vesper') ?? FLIGHT_BODIES[0], [selectedId]);
  const aimedId = telemetry.aimedId;
  const aimBody = useMemo(() => (aimedId ? getFlightBody(aimedId) ?? null : null), [aimedId]);
  const activeId = aimedId ?? selectedId;
  const activeBody = aimBody ?? selectedBody;
  const accent = useMemo(() => accentFor(activeBody), [activeBody]);
  const effectiveReduced = motionPref === 'reduced' || (motionPref === 'system' && osReduced);
  const blocked = fatal !== null || contextLost;
  const modalOpen = settingsOpen || shortcutsOpen || scan !== null;
  const live = booted && engineReady && !blocked;

  const toastTimerRef = useRef(0);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const wrapActiveRef = useRef(false);
  wrapActiveRef.current = warpActive;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const bootedRef = useRef(booted);
  bootedRef.current = booted;
  const scanRef = useRef<ScanState>(null);
  scanRef.current = scan;
  const modalOpenRef = useRef(modalOpen);
  modalOpenRef.current = modalOpen;
  const qualityRef = useRef(qualityMode);
  qualityRef.current = qualityMode;
  const reducedRef = useRef(effectiveReduced);
  reducedRef.current = effectiveReduced;
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;
  const completionPendingRef = useRef(false);
  const pendingReportToastRef = useRef(false);
  const aimedIdRef = useRef<string | null>(null);
  aimedIdRef.current = aimedId;
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;
  const sessionStartRef = useRef(Date.now());
  const logIdRef = useRef(10);
  const seenAimRef = useRef<Set<string>>(new Set());
  const startWarpRef = useRef<((id: string) => Promise<void>) | null>(null);
  const activeIdRef = useRef<string>(initial.selectedId);
  activeIdRef.current = aimedId ?? selectedId;

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2800);
  }, []);
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const addLog = useCallback((text: string, tone: LogTone = 'info') => {
    const sec = Math.max(0, Math.floor((Date.now() - sessionStartRef.current) / 1000));
    const time = 'T+' + String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
    logIdRef.current += 1;
    const entry: LogEntry = { id: logIdRef.current, time, text, tone };
    setLogs((prev) => [...prev.slice(-9), entry]);
  }, []);
  const addLogRef = useRef(addLog);
  addLogRef.current = addLog;

  const rememberFocus = useCallback(() => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && el !== document.body) returnFocusRef.current = el;
  }, []);
  const restoreFocusSoon = useCallback(() => {
    window.setTimeout(() => {
      const el = returnFocusRef.current;
      if (el && el.isConnected) el.focus({ preventScroll: true });
      else {
        const fallback = document.querySelector<HTMLElement>('.flight-hud__action--scan, .flight-hud__catalog-fab, .flight-hud__catalog-tab');
        (fallback ?? document.getElementById('flight-stage'))?.focus({ preventScroll: true });
      }
    }, 70);
  }, []);

  // ---------------- engine life cycle ----------------
  useEffect(() => {
    if (blocked) return undefined;
    const canvas = flightCanvasRef.current;
    const hud = hudCanvasRef.current;
    if (!canvas || !hud) return undefined;
    let cancelled = false;
    let engine: FlightEngine | null = null;
    try {
      engine = new FlightEngine({
        canvas,
        hudCanvas: hud,
        reducedMotion: reducedRef.current,
        qualityMode: qualityRef.current,
        onStats: (next) => { if (!cancelled) setStats(next); },
        onTelemetry: (t) => { if (!cancelled) setTelemetry(t); },
        onPick: (id) => { if (!cancelled) pickRef.current(id); },
        onNotice: (message) => { if (!cancelled) showToastRef.current(message); },
        onLog: (text, level) => { if (!cancelled) addLogRef.current(text, level ?? 'info'); },
        onPointerLockChange: (locked) => {
          if (cancelled) return;
          setPointerLocked(locked);
          if (locked) setToast('');
        },
        onDestroyed: (info) => {
          if (cancelled) return;
          setDestroyedInfo(info);
          addLogRef.current('生命信号丢失 — 应急信标已记录最后坐标', 'danger');
        },
        onError: (error) => {
          console.error('[DSV] Flight renderer error:', error);
          if (!cancelled) setFatal({ message: error.message });
        },
        onContextLost: () => { if (!cancelled) setContextLost(true); },
      });
      engineRef.current = engine;
      engine.setSelected(selectedIdRef.current);
      engine.setHudVisible(!cleanMode);
      setStats(engine.getStats());
      setEngineReady(true);
    } catch (error) {
      console.error('[DSV] Flight init failed:', error);
      setFatal({ message: error instanceof Error ? error.message : String(error) });
    }
    return () => {
      cancelled = true;
      try { engine?.dispose(); } catch { /* ignore */ }
      if (engineRef.current === engine) engineRef.current = null;
      setEngineReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocked, engineKey]);

  // Start / pause the flight loop with overlays and intro.
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const hold = modalOpen || paused;
    engine.setInputEnabled(!hold && !destroyedInfo);
    if (live && !hold) engine.start();
    else engine.stop();
  }, [live, modalOpen, paused, destroyedInfo, engineReady, engineKey]);

  useEffect(() => {
    engineRef.current?.setSelected(selectedId);
    const body = getFlightBody(selectedId);
    if (body && soundOnRef.current && audioRef.current) {
      audioRef.current.setTarget(frequenciesFor(body));
      audioRef.current.chime();
    }
    document.title = `${selectedBody.name} ${selectedBody.en} · 深空旅者`;
    // Do NOT write selectedId into location.hash. The browser URL should stay on
    // the address the visitor opened; deep-linking via ?body=... still works.
  }, [selectedId, selectedBody]);

  useEffect(() => {
    engineRef.current?.setQualityMode(qualityMode);
    persist('dsv:quality', qualityMode);
  }, [qualityMode, engineReady, engineKey]);

  useEffect(() => {
    persist('dsv:motion', motionPref);
  }, [motionPref]);

  useEffect(() => {
    engineRef.current?.setReducedMotion(effectiveReduced);
    // Auto-skip only on first mount for reduced-motion users; an explicit
    // "replay opening" request (introKey > 0) must still play.
    if (effectiveReduced && !booted && introKey === 0) setBooted(true);
  }, [effectiveReduced, booted, engineReady, engineKey, introKey]);

  useEffect(() => {
    engineRef.current?.setHudVisible(!cleanMode);
  }, [cleanMode, engineReady, engineKey]);

  useEffect(() => {
    try {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = (ev: MediaQueryListEvent) => setOsReduced(ev.matches);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    } catch { return undefined; }
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('flight-active', live);
    return () => document.documentElement.classList.remove('flight-active');
  }, [live]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (blocked) { audioRef.current?.disable(); setSoundOn(false); setWarpActive(false); }
  }, [blocked]);

  // Auto-record a first optical identification whenever the reticle sweeps onto
  // a new body (the target card itself updates via telemetry.aimedId).
  useEffect(() => {
    if (!live) return undefined;
    if (!aimedId) {
      setAimDismissed(null);
      return undefined;
    }
    if (seenAimRef.current.has(aimedId)) return undefined;
    const timer = window.setTimeout(() => {
      const b = getFlightBody(aimedId);
      if (!b) return;
      seenAimRef.current.add(aimedId);
      const d = telemetryRef.current.distances[aimedId];
      const ds = typeof d === 'number' ? (d >= 1000 ? (d / 1000).toFixed(2) + 'k u' : Math.round(d) + ' u') : '—';
      addLogRef.current('光学识别 · ' + b.name + ' ' + b.en + ' · ' + b.classification + ' · ' + ds, 'info');
    }, 720);
    return () => window.clearTimeout(timer);
  }, [aimedId, live]);

  // Ambient ship chatter, like the original travel log.
  useEffect(() => {
    if (!live || blocked) return undefined;
    const pool = [
      '船体自检完成，离子推进器输出稳定',
      '导航计算机重新校准星图基准点',
      '生命维持系统运行正常，氧气储量 98%',
      '深空网络捕获到一段微弱的未知信号',
      '轮机舱报告：反应堆冷却效率 87%',
      '曲率传感器检测到亚空间涟漪，幅度 0.3σ',
      '光学阵列完成一次全天巡拍，新增 214 个恒星光点',
    ];
    let i = 0;
    const timer = window.setInterval(() => {
      addLogRef.current(pool[i % pool.length], 'info');
      i += 1;
    }, 21000);
    return () => window.clearInterval(timer);
  }, [live, blocked]);

  // ---------------- actions ----------------
  const markDiscovered = useCallback((id: string) => {
    setDiscovered((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const openScanFor = useCallback((id: string) => {
    if (wrapActiveRef.current) return;
    const body = getFlightBody(id);
    if (!body) return;
    rememberFocus();
    setCleanMode(false);
    setSettingsOpen(false);
    setShortcutsOpen(false);
    const isAnomaly = body.anomaly && Boolean(body.featuredTargetId);
    if (isAnomaly) {
      const before = new Set(discovered);
      const missingBefore = ANOMALY_IDS.filter((x) => !before.has(x));
      completionPendingRef.current = missingBefore.length === 1 && missingBefore[0] === id;
    } else {
      pendingReportToastRef.current = true;
    }
    markDiscovered(id);
    addLogRef.current((isAnomaly ? '启动引力成像阵列 · ' : '启动光谱扫描 · ') + body.name + ' ' + body.en, 'info');
    setScan({ id, mode: isAnomaly ? 'anomaly' : 'report' });
  }, [discovered, markDiscovered, rememberFocus]);

  const closeScan = useCallback(() => {
    if (!scanRef.current) return;
    const wasAnomaly = scanRef.current.mode === 'anomaly';
    const scanned = getFlightBody(scanRef.current.id);
    engineRef.current?.settle();
    if (scanned) addLogRef.current((wasAnomaly ? '深空成像完成 · ' : '光谱扫描完成 · ') + scanned.name + ' ' + scanned.en + ' 已写入航行日志', 'info');
    setScan(null);
    restoreFocusSoon();
    if (wasAnomaly && completionPendingRef.current) {
      completionPendingRef.current = false;
      showToastRef.current('航线完成 · 七处深空成像已全部记录');
    } else if (!wasAnomaly && pendingReportToastRef.current) {
      pendingReportToastRef.current = false;
      showToastRef.current('扫描记录已写入航行日志');
    }
  }, [restoreFocusSoon]);

  const pickTarget = useCallback((id: string) => {
    setSelectedId(id);
    openScanFor(id);
  }, [openScanFor]);
  const pickRef = useRef(pickTarget);
  pickRef.current = pickTarget;

  const selectFromCatalog = useCallback((id: string) => {
    if (wrapActiveRef.current) return;
    const b = getFlightBody(id);
    if (!b) return;
    setSelectedId(id);
    setAimDismissed(null);
    addLogRef.current('舰桥指令 · 跃迁航向已锁定 →「' + b.name + ' ' + b.en + '」', 'warn');
    void startWarpRef.current?.(id);
  }, []);

  const cycleTarget = useCallback(() => {
    if (wrapActiveRef.current) return;
    const idx = FLIGHT_BODIES.findIndex((b) => b.id === selectedIdRef.current);
    const next = FLIGHT_BODIES[(idx + 1 + FLIGHT_BODIES.length) % FLIGHT_BODIES.length];
    setSelectedId(next.id);
    showToastRef.current(`目标锁定 · ${next.name} ${next.en}`);
    addLogRef.current('舰桥指令 · 下一目标「' + next.name + ' ' + next.en + '」', 'info');
  }, []);

  const startWarp = useCallback(async (id: string): Promise<void> => {
    const engine = engineRef.current;
    if (!engine || wrapActiveRef.current) return;
    const body = getFlightBody(id);
    if (!body) return;
    // G / aim-based warp must move the selected catalog row with the ship too.
    // (Previously only clicking a catalog row or pressing T updated selectedId,
    // so the highlight stayed on 织环 after a reticle-targeted G jump.)
    setSelectedId(id);
    setAimDismissed(null);
    setWarpActive(true);
    setCleanMode(false);
    try {
      const ok = await engine.warpTo(id);
      if (ok) showToastRef.current(`跃迁完成 · 已抵近 ${body.name} ${body.en}`);
    } catch (error) {
      console.error('[DSV] Warp failed:', error);
    } finally {
      setWarpActive(false);
    }
  }, []);
  startWarpRef.current = startWarp;

  const togglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      addLogRef.current(next ? '模拟已暂停 · 航电保持待机' : '模拟恢复 · 航电重新上线', next ? 'warn' : 'info');
      return next;
    });
  }, []);

  const openSettings = useCallback(() => {
    rememberFocus();
    setCleanMode(false);
    setScan(null);
    setShortcutsOpen(false);
    setSettingsOpen(true);
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, [rememberFocus]);
  const closeSettings = useCallback(() => { engineRef.current?.settle(); setSettingsOpen(false); restoreFocusSoon(); }, [restoreFocusSoon]);
  const openShortcuts = useCallback(() => {
    rememberFocus();
    setCleanMode(false);
    setScan(null);
    setSettingsOpen(false);
    setShortcutsOpen(true);
  }, [rememberFocus]);
  const closeShortcuts = useCallback(() => { engineRef.current?.settle(); setShortcutsOpen(false); restoreFocusSoon(); }, [restoreFocusSoon]);

  const toggleSound = useCallback(async () => {
    if (soundOnRef.current) {
      audioRef.current?.disable();
      setSoundOn(false);
      return;
    }
    try {
      const audio = audioRef.current ?? new AmbientAudio();
      audioRef.current = audio;
      const ok = await audio.enable(frequenciesFor(getFlightBody(selectedIdRef.current) ?? FLIGHT_BODIES[0]));
      if (ok) setSoundOn(true);
      else { audio.dispose(); audioRef.current = null; showToastRef.current('环境声启动失败 — 请检查浏览器音频权限'); }
    } catch {
      audioRef.current?.dispose();
      audioRef.current = null;
      setSoundOn(false);
      showToastRef.current('环境声启动失败 — 请检查浏览器音频权限');
    }
  }, []);

  const replayIntro = useCallback(() => {
    setSettingsOpen(false);
    setShortcutsOpen(false);
    setScan(null);
    setCleanMode(false);
    setWarpActive(false);
    setPaused(false);
    setDestroyedInfo(null);
    setPointerLocked(false);
    setAimDismissed(null);
    seenAimRef.current.clear();
    sessionStartRef.current = Date.now();
    logIdRef.current = 10;
    setLogs([
      { id: 1, time: 'T+00:00', text: '全息驾驶舱上线 · 曲速引擎待命', tone: 'info' },
      { id: 2, time: 'T+00:01', text: '抵达烛龙星系外围 · 开始全谱扫描', tone: 'info' },
      { id: 3, time: 'T+00:02', text: '光学阵列捕获环带巨行星「织环」· 等待导航指令', tone: 'info' },
    ]);
    setSoundOn(false);
    audioRef.current?.disable();
    setIntroKey((k) => k + 1);
    setBooted(false);
  }, []);

  const handleIntroComplete = useCallback(() => {
    setBooted(true);
    sessionStartRef.current = Date.now();
    seenAimRef.current.clear();
  }, []);

  const handleRespawn = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.respawn();
    setDestroyedInfo(null);
    setPaused(false);
    setCleanMode(false);
    setAimDismissed(null);
    setSelectedId('vesper');
    engine.setSelected('vesper');
    showToast('导航信标已重连 · 驾驶权恢复');
  }, [showToast]);

  // ---------------- global keyboard ----------------
  useEffect(() => {
    if (!live) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const targetEl = event.target as HTMLElement | null;
      if (targetEl) {
        const tag = targetEl.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl.isContentEditable) return;
      }
      if (destroyedInfo) return;
      const key = event.key;
      const lower = key.toLowerCase();
      if (key === 'Escape') {
        if (document.pointerLockElement) {
          event.preventDefault();
          document.exitPointerLock();
          return;
        }
        if (shortcutsOpen) { event.preventDefault(); closeShortcuts(); }
        else if (settingsOpen) { event.preventDefault(); closeSettings(); }
        else if (scanRef.current) { event.preventDefault(); closeScan(); }
        else if (pausedRef.current) { event.preventDefault(); setPaused(false); }
        else if (cleanMode) { event.preventDefault(); setCleanMode(false); }
        else if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
          document.activeElement.blur();
        }
        return;
      }
      if (pausedRef.current) {
        if (lower === 'p') { event.preventDefault(); togglePause(); }
        return;
      }
      if (key === '?' || lower === 'k') {
        if (scanRef.current) return;
        event.preventDefault();
        if (shortcutsOpen) closeShortcuts(); else openShortcuts();
        return;
      }
      if (lower === 'm') { event.preventDefault(); void toggleSound(); return; }
      if (scanRef.current) return;
      if (settingsOpen || shortcutsOpen) return;
      if (lower === 'f') {
        event.preventDefault();
        if (!wrapActiveRef.current) openScanFor(activeIdRef.current);
        return;
      }
      if (lower === 'g') {
        event.preventDefault();
        if (!wrapActiveRef.current) void startWarp(activeIdRef.current);
        return;
      }
      if (lower === 'p') {
        event.preventDefault();
        togglePause();
        return;
      }
      if (lower === 'x') {
        event.preventDefault();
        if (aimedIdRef.current) setAimDismissed(aimedIdRef.current);
        return;
      }
      if (lower === 't') {
        event.preventDefault();
        cycleTarget();
        return;
      }
      if (lower === 'h') {
        event.preventDefault();
        setCleanMode((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [live, destroyedInfo, settingsOpen, shortcutsOpen, cleanMode, closeScan, closeSettings, closeShortcuts, openScanFor, openShortcuts, startWarp, cycleTarget, toggleSound, togglePause]);

  // ---------------- fallbacks ----------------
  if (fatal) {
    return (
      <Fallback
        kind="error"
        reason={fatal.message}
        onRetry={() => { setFatal(null); setContextLost(false); setEngineKey((k) => k + 1); }}
      />
    );
  }
  if (contextLost) {
    return (
      <Fallback
        kind="context-lost"
        onRetry={() => { setContextLost(false); setEngineKey((k) => k + 1); }}
      />
    );
  }

  const scanBody = scan ? getFlightBody(scan.id) ?? null : null;
  const shellStyle = {
    '--accent': accent.main,
    '--accent-soft': accent.soft,
    '--accent-rgb': accent.rgb,
  } as CSSProperties;
  const shellClass = [
    'flight-shell',
    live ? 'is-live' : '',
    scan ? 'is-scanning' : '',
    cleanMode ? 'is-clean' : '',
    warpActive ? 'is-warping' : '',
    modalOpen ? 'is-modal' : '',
  ].filter(Boolean).join(' ');

  return (
    <div ref={rootRef} id="flight-stage" className={shellClass} style={shellStyle} tabIndex={-1}>
      <h1 className="sr-only">深空旅者 Deep Space Voyager · 烛龙星系第一人称飞行驾驶舱</h1>
      <canvas ref={flightCanvasRef} className="flight-canvas" aria-label={`第一人称实时飞行画面：烛龙星系，当前目标 ${selectedBody.name}`} />
      <canvas ref={hudCanvasRef} className="flight-hud2d" aria-hidden="true" />
      <div className="flight-cockpit" aria-hidden="true" />
      <CockpitScreens telemetry={telemetry} bodies={FLIGHT_BODIES} aimedId={aimedId} selectedId={activeId} active={live && !scan} />

      {live && !cleanMode && !scan ? (
        <div className="flight-ui-layer">
          <FlightLog entries={logs} />
          <FlightHud
            body={activeBody}
            bodies={FLIGHT_BODIES}
            distances={telemetry.distances}
            discovered={discovered}
            selectedId={activeId}
            telemetry={telemetry}
            stats={stats}
            soundOn={soundOn}
            warpActive={warpActive}
            scanning={Boolean(scan)}
            onSelect={selectFromCatalog}
            onScan={() => openScanFor(activeId)}
            onWarp={() => void startWarp(activeId)}
            onCycle={cycleTarget}
            onToggleSound={() => void toggleSound()}
            onOpenSettings={openSettings}
            onOpenShortcuts={openShortcuts}
            onToggleHud={() => setCleanMode((v) => !v)}
            onThrottleHold={(dir) => engineRef.current?.setThrottleHold(dir)}
            onBoostHold={(down) => engineRef.current?.setBoostHold(down)}
            onBrake={() => engineRef.current?.brake()}
          />
          {aimBody && aimDismissed !== aimBody.id ? (
            <AimPanel
              body={aimBody}
              distance={telemetry.distances[aimBody.id] ?? 0}
              scanning={false}
              warpActive={warpActive}
              onClose={() => setAimDismissed(aimBody.id)}
              onScan={() => openScanFor(aimBody.id)}
              onWarp={() => { setSelectedId(aimBody.id); setAimDismissed(null); void startWarp(aimBody.id); }}
            />
          ) : null}
          {!pointerLocked && !settingsOpen && !shortcutsOpen && !paused ? (
            <div className="dsv-pointer-cue" aria-hidden="true">
              <span>点击画面 · 接管鼠标</span>
              <strong>沉浸驾驶</strong>
              <kbd>ESC</kbd>
              <span>释放</span>
            </div>
          ) : null}
          {pointerLocked && !settingsOpen && !shortcutsOpen && !paused ? (
            <div className="dsv-lock-status" aria-hidden="true">
              <span className="dsv-lock-status__dot" />
              <span>MOUSE LINK · 鼠标接管驾驶</span>
              <kbd>ESC</kbd>
              <span>释放鼠标 / 点击界面</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {live && cleanMode && !scan ? (
        <button type="button" className="flight-clean-exit" onClick={() => setCleanMode(false)} aria-label="显示飞行 HUD（H）">
          <EyeIcon />
          <span>显示 HUD</span>
          <kbd>H</kbd>
        </button>
      ) : null}

      {live && scan && scanBody && scan.mode === 'anomaly' ? (
        <AnomalyScan body={scanBody} onClose={closeScan} reducedMotion={effectiveReduced} qualityMode={qualityMode} />
      ) : null}
      {live && scan && scanBody && scan.mode === 'report' ? (
        <ScanReport body={scanBody} onClose={closeScan} onWarp={() => { engineRef.current?.settle(); setScan(null); void startWarp(scanBody.id); }} />
      ) : null}

      {settingsOpen && live ? (
        <SettingsPanel
          designation={`${selectedBody.index} / 17 · ${selectedBody.name}`}
          stats={stats}
          qualityMode={qualityMode}
          onQualityChange={setQualityMode}
          motionPref={motionPref}
          onMotionChange={setMotionPref}
          effectiveReduced={effectiveReduced}
          osReduced={osReduced}
          soundOn={soundOn}
          onToggleSound={() => void toggleSound()}
          onReplayIntro={replayIntro}
          onOpenShortcuts={() => { setSettingsOpen(false); openShortcuts(); }}
          onClose={closeSettings}
        />
      ) : null}
      {shortcutsOpen && live ? <ShortcutsOverlay onClose={closeShortcuts} /> : null}
      {live && destroyedInfo ? (
        <div className="dsv-dead" role="dialog" aria-modal="true" aria-label="船体结构失效 · 信号丢失">
          <span className="dsv-dead__kicker">UAS-2177 · EMERGENCY BEACON</span>
          <h2 className="dsv-dead__title">SIGNAL LOST</h2>
          <span className="dsv-dead__line" aria-hidden="true" />
          <span className="dsv-dead__sub">生命信号丢失 · 船体结构失效</span>
          <span className="dsv-dead__cause">{destroyedInfo.cause}</span>
          <p className="dsv-dead__copy">
            应急信标已记录最后坐标。低温休眠舱仍维持本舰心跳，可以在最近的导航信标重新接入飞行系统。
          </p>
          <button type="button" className="dsv-dead__btn" onClick={handleRespawn} autoFocus>
            重新接入导航信标 <kbd>ENTER</kbd>
          </button>
          <span className="dsv-dead__hint">HULL 0% · {destroyedInfo.body ? destroyedInfo.body : '深空'} · 结构完整度不可恢复</span>
        </div>
      ) : null}
      {live && paused ? (
        <div className="dsv-pause" role="dialog" aria-modal="true" aria-label="模拟已暂停">
          <span className="dsv-pause__title">模拟已暂停</span>
          <span className="dsv-pause__en">SIMULATION PAUSED · P TO RESUME</span>
          <button type="button" className="dsv-pause__btn" onClick={() => setPaused(false)} autoFocus>
            恢复飞行 <kbd>P</kbd>
          </button>
          <span className="dsv-pause__en" style={{ letterSpacing: '0.12em' }}>航电保持待机 · 燃料与轨道时间已冻结</span>
        </div>
      ) : null}

      {toast ? (
        <div className="flight-toast" role="status" aria-live="polite">
          <span className="live-dot" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {live ? `准星目标 ${activeBody.name} ${activeBody.en}，${activeBody.classification}。${activeBody.tagline}` : ''}
      </div>

      {!booted && !blocked ? <Awakening key={introKey} onComplete={handleIntroComplete} /> : null}

      {booted && !engineReady && !blocked ? (
        <div className="calibration" role="status" aria-live="polite">
          <span className="calibration-mark" aria-hidden="true" />
          <span className="calibration-kicker">DEEP SPACE VOYAGER</span>
          <span className="calibration-title">正在校准航向</span>
          <span className="calibration-sub">CALIBRATING NAVIGATION · ZHULONG SYSTEM</span>
        </div>
      ) : null}

    </div>
  );
}
