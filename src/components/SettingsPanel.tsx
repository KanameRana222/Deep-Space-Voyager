import { useRef } from 'react';
import { QUALITY_LABELS } from '../data/targets';
import type { EngineStats, QualityMode } from '../engine/types';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { ArrowUpRight, Close, KeyboardIcon, PlayIcon } from './Icons';

export type MotionPref = 'system' | 'reduced';

interface SettingsPanelProps {
  designation: string;
  stats: EngineStats | null;
  qualityMode: QualityMode;
  onQualityChange: (mode: QualityMode) => void;
  motionPref: MotionPref;
  onMotionChange: (pref: MotionPref) => void;
  effectiveReduced: boolean;
  osReduced: boolean;
  soundOn: boolean;
  onToggleSound: () => void;
  onReplayIntro: () => void;
  onOpenShortcuts: () => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: { value: QualityMode; label: string; sub: string }[] = [
  { value: 'auto', label: '自动', sub: 'AUTO' },
  { value: 'high', label: '高质量', sub: 'HIGH' },
  { value: 'balanced', label: '均衡', sub: 'BAL' },
  { value: 'performance', label: '性能', sub: 'LITE' },
];

export function SettingsPanel({
  designation,
  stats,
  qualityMode,
  onQualityChange,
  motionPref,
  onMotionChange,
  effectiveReduced,
  osReduced,
  soundOn,
  onToggleSound,
  onReplayIntro,
  onOpenShortcuts,
  onClose,
}: SettingsPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(true, panelRef, closeRef);

  const effectiveLabel = stats ? QUALITY_LABELS[stats.quality] : '校准中';
  const motionNote = effectiveReduced
    ? osReduced && motionPref === 'system'
      ? '系统已开启减少动态：已跳过开场，视差与环境动效已弱化。'
      : '已开启减弱动态：开场、视差与强后处理已停用；飞行控制保持响应。'
    : '完整电影动态：镜头视差、流动纹理与开场演出均已启用。';

  return (
    <>
      <div className="modal-scrim settings-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        className="sheet settings-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
      >
        <div className="sheet-head">
          <div>
            <p className="micro-label">FLIGHT CONTROL <span aria-hidden="true">·</span> {designation}</p>
            <h2 id="settings-title" className="sheet-title">航行参数</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-button sheet-close"
            onClick={onClose}
            aria-label="关闭航行设置（Esc）"
            title="关闭 · Esc"
          >
            <Close />
          </button>
        </div>

        <div className="sheet-body">
          <section className="settings-section" aria-labelledby="quality-heading">
            <div className="setting-head">
              <h3 id="quality-heading" className="section-label">
                <span>OPTICS</span><i aria-hidden="true" /><span>画质策略</span>
              </h3>
              <span className="setting-status">当前生效 · {effectiveLabel}</span>
            </div>
            <p className="setting-desc">
              自动模式会持续监测帧率，按「高质量 → 均衡 → 性能」逐级降载；手动画质时仍保留 DPR 与像素预算上限。
            </p>
            <div className="segmented segmented-four" role="radiogroup" aria-label="渲染画质">
              {QUALITY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={qualityMode === option.value}
                  className={`segmented-btn ${qualityMode === option.value ? 'is-selected' : ''}`}
                  onClick={() => onQualityChange(option.value)}
                >
                  <span className="seg-label">{option.label}</span>
                  <span className="seg-sub">{option.sub}</span>
                </button>
              ))}
            </div>
            <div className="settings-readout" aria-live="polite">
              <span>{stats ? `${stats.fps} FPS` : '— FPS'}</span>
              <span>{stats ? `${stats.renderScale.toFixed(2)}× 渲染比例` : '正在校准'}</span>
              <span>{stats ? `${stats.width}×${stats.height}` : ''}</span>
              <span>{stats?.hdr ? 'HDR 16F' : 'HDR 8-BIT'}</span>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="motion-heading">
            <div className="setting-head">
              <h3 id="motion-heading" className="section-label">
                <span>MOTION</span><i aria-hidden="true" /><span>动态效果</span>
              </h3>
            </div>
            <p className="setting-desc">{motionNote}</p>
            <div className="segmented segmented-two" role="radiogroup" aria-label="动态效果偏好">
              <button
                type="button"
                role="radio"
                aria-checked={motionPref === 'system'}
                className={`segmented-btn ${motionPref === 'system' ? 'is-selected' : ''}`}
                onClick={() => onMotionChange('system')}
              >
                <span className="seg-label">跟随系统</span>
                <span className="seg-sub">{osReduced ? 'SYSTEM · REDUCED' : 'SYSTEM · FULL'}</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={motionPref === 'reduced'}
                className={`segmented-btn ${motionPref === 'reduced' ? 'is-selected' : ''}`}
                onClick={() => onMotionChange('reduced')}
              >
                <span className="seg-label">减弱动态</span>
                <span className="seg-sub">REDUCED</span>
              </button>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="sound-heading">
            <div className="setting-head">
              <h3 id="sound-heading" className="section-label">
                <span>SOUND</span><i aria-hidden="true" /><span>环境声</span>
              </h3>
              <button
                type="button"
                role="switch"
                aria-checked={soundOn}
                className={`switch ${soundOn ? 'is-on' : ''}`}
                onClick={onToggleSound}
                aria-label={soundOn ? '关闭环境声' : '开启环境声'}
              >
                <span className="switch-label">{soundOn ? 'ON' : 'OFF'}</span>
                <span className="switch-track" aria-hidden="true"><i /></span>
              </button>
            </div>
            <p className="setting-desc">
              由 Web Audio 实时合成的低频环境声与目标切换钟音；无任何外部音频文件。默认关闭，开启后音量保持克制。
            </p>
          </section>

          <section className="settings-section settings-debug" aria-label="渲染会话信息">
            <div className="settings-readout">
              <span>WEBGL 2</span>
              <span>{stats ? `${stats.width}×${stats.height} DRAW BUFFER` : 'INITIALISING'}</span>
              <span>{stats ? `EFFECTIVE · ${QUALITY_LABELS[stats.quality]}` : ''}</span>
            </div>
          </section>

          <div className="settings-actions">
            <button type="button" className="settings-link" onClick={onReplayIntro}>
              <PlayIcon />
              <span>重播点火与舱门开场</span>
              <ArrowUpRight />
            </button>
            <button type="button" className="settings-link" onClick={onOpenShortcuts}>
              <KeyboardIcon />
              <span>键盘快捷键</span>
              <ArrowUpRight />
            </button>
          </div>
        </div>

        <div className="sheet-foot">
          <button type="button" className="btn btn-primary sheet-done" onClick={onClose}>
            <span className="btn-label">返回驾驶舱</span>
            <ArrowUpRight className="btn-icon" />
          </button>
        </div>
      </div>
    </>
  );
}
