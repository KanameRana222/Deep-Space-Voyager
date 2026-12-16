import { useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { Close } from './Icons';

interface ShortcutsOverlayProps {
  onClose: () => void;
}

const KEY_ROWS: { keys: string[]; label: string; hint?: string }[] = [
  { keys: ['W', 'S'], label: '主引擎前推 / 后推（油门）', hint: '滚轮同样可以微调油门；松开后保持当前推力' },
  { keys: ['A', 'D'], label: '左 / 右滚转', hint: '原版座舱映射；松开后机身自动回正' },
  { keys: ['Q', 'E'], label: '左 / 右偏航', hint: '方向键 ← → 也可偏航' },
  { keys: ['↑', '↓'], label: '抬头 / 低头（无俯仰上限，可连续翻越 360°）', hint: '第一人称姿态无极点限制：一直按 ↑ 可以连续翻过天顶、倒转、再回到原方向' },
  { keys: ['Shift'], label: '两段式加速：超载 → 超光速', hint: '按住约 2 秒进入超光速巡航（WARP FIELD 30c+），松开退出；消耗燃料并升温' },
  { keys: ['Space'], label: '姿态阻尼刹车', hint: '快速减速、衰减引力漂移，并抑制机身角速度' },
  { keys: ['Z'], label: '按住光学变焦', hint: 'FOV 62→32 细看天体表面；变焦时自动降低鼠标灵敏度，HUD 显示倍率' },
  { keys: ['点击画面'], label: '接管鼠标（隐藏光标 · 沉浸驾驶）', hint: '锁定指针后鼠标移动给机身角冲量：转速逐步建立并有惯性滑行；Esc 释放。触屏按住画面拖拽' },
  { keys: ['F'], label: '深空扫描准星目标', hint: '7 处深空成像目标（奇点 / 瀚海 / 织环 / 回声 / 烛龙 / 苍苔 / 远客）会进入电影级成像视图' },
  { keys: ['G'], label: '跃迁至准星目标（或指定目标）', hint: '消耗 6 单位燃料；跃迁中暂时无法操作' },
  { keys: ['P'], label: '暂停 / 恢复物理模拟', hint: '暂停时燃料、轨道与输入全部冻结' },
  { keys: ['X'], label: '关闭准星目标卡', hint: '关闭后，准星移到另一个天体时目标卡会自动重新出现' },
  { keys: ['T'], label: '指定下一个目标（不自动跃迁）', hint: '再按 G 跃迁到准星目标；点击星图目录则立即跃迁' },
  { keys: ['R'], label: '按住应急合成燃料', hint: '反应堆物质化燃料 +0.8/s，同时升温；贴近气态 / 冰巨星 8R 内自动 +3/s' },
  { keys: ['Tab'], label: '在可操作控件间移动焦点', hint: 'Shift + Tab 反向移动；所有按钮均可键盘触发' },
  { keys: ['H'], label: '隐藏 / 恢复 HUD（沉浸观影）', hint: '只保留驾驶舱与宇宙；再按一次恢复' },
  { keys: ['M'], label: '开 / 关环境声' },
  { keys: ['?', 'K'], label: '打开 / 关闭本飞行手册' },
  { keys: ['Esc'], label: '返回上一层 / 释放鼠标', hint: '优先释放鼠标锁定 → 关闭扫描 / 设置 / 手册 → 退出沉浸' },
];

const POINTER_ROWS: { label: string; hint: string }[] = [
  { label: '点击画面（第一次）', hint: '接管鼠标：光标隐藏，移动鼠标会给转向速率；松开后机身因惯性继续转一小段，反拖/刹车可收敛；Esc 释放' },
  { label: '把准星移到天体上', hint: '右侧目标卡自动切换，无需点击；✕ 可收起当前目标卡，移到下一个目标自动恢复' },
  { label: '点击右侧星图目录', hint: '锁定该航向并立即点火跃迁（原版行为）；深空扫描请用准星 + F' },
  { label: '点击星图任意行', hint: '星图是导航指令：选定即跃迁；按 G 可对当前准星目标再跃迁' },
  { label: '右下角操作按钮（移动端）', hint: '推进 / 减速 / 超载 / 制动；按住画面拖动来转向' },
];

export function ShortcutsOverlay({ onClose }: ShortcutsOverlayProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(true, panelRef, closeRef);

  return (
    <>
      <div className="modal-scrim shortcuts-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        className="sheet shortcuts-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        tabIndex={-1}
      >
        <div className="sheet-head">
          <div>
            <p className="micro-label">PILOT MANUAL <span aria-hidden="true">·</span> FLIGHT KEYMAP / 烛龙星系</p>
            <h2 id="shortcuts-title" className="sheet-title">飞行手册</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-button sheet-close"
            onClick={onClose}
            aria-label="关闭飞行手册（Esc）"
            title="关闭 · Esc"
          >
            <Close />
          </button>
        </div>

        <div className="shortcuts-body" tabIndex={0} role="region" aria-label="飞行快捷键列表">
          <div className="shortcut-columns">
            <section aria-labelledby="keys-heading">
              <h3 id="keys-heading" className="section-label">
                <span>KEYBOARD</span><i aria-hidden="true" /><span>键盘</span>
              </h3>
              <dl className="shortcut-list">
                {KEY_ROWS.map((row) => (
                  <div className="shortcut-row" key={row.label}>
                    <dt>
                      {row.keys.map((key) => (
                        <kbd key={key}>{key}</kbd>
                      ))}
                    </dt>
                    <dd>
                      <span>{row.label}</span>
                      {row.hint ? <small>{row.hint}</small> : null}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            <section aria-labelledby="pointer-heading">
              <h3 id="pointer-heading" className="section-label">
                <span>POINTER</span><i aria-hidden="true" /><span>鼠标与触控</span>
              </h3>
              <ul className="pointer-list">
                {POINTER_ROWS.map((row) => (
                  <li key={row.label}>
                    <strong>{row.label}</strong>
                    <span>{row.hint}</span>
                  </li>
                ))}
              </ul>
              <p className="shortcuts-note">
                所有主要操作也都有可聚焦的按钮入口（星图目录、深空扫描、跃迁、设置）。星图目录点击 = 原版跃迁指令；准星目标卡随视线自动切换并可关闭。面板打开时飞行输入暂停，Esc 逐层返回。
              </p>
              <p className="shortcuts-note">
                <strong>物理 · 生存</strong>：本舰有惯性转向与引擎 spool。高速撞击、恒星日冕、磁星辐射、潮汐剪切都会扣船体；船体归零即 SIGNAL LOST，可重新接入最近航标。黑洞事件视界不可逃逸；无推力静止时 RCS 会自动反推悬停（GRAV 仍显示真实重力），任何油门输入都会关闭辅助。深空成像目标共 7 处：奇点 / 瀚海 / 织环 / 回声 / 烛龙 / 苍苔 / 远客彗星（按 F 打开，滚轮推进）；另有 17 号「远客」绕烛龙做周期运动。
              </p>
            </section>
          </div>
        </div>

        <div className="sheet-foot">
          <button type="button" className="btn btn-primary sheet-done" onClick={onClose}>
            <span className="btn-label">明白了 · 返回驾驶舱</span>
          </button>
        </div>
      </div>
    </>
  );
}
