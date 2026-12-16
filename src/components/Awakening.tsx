import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import '../styles/awakening.css';
import { AWAKEN_TIMES, AwakeningAudio } from '../audio/AwakeningAudio';

/* ----------------------------------------------------------------------------------------------
 *  AWAKENING — a first-person cold-wake → zero-G spine → bridge-access hatch → bridge → main drive
 *  opening for DEEP SPACE VOYAGER. Canvas 2D is used for every 3D / mechanical / particle layer;
 *  DOM is used for typography, diegetic read-outs and the skip / wake controls. The last act is
 *  transparent: the viewport glass defrosts to reveal the real cockpit + starfield + HUD underneath.
 * ---------------------------------------------------------------------------------------------- */

type Stage = 'cryo' | 'corridor' | 'bulkhead' | 'bridge' | 'ignition';

const T = {
  corridor: AWAKEN_TIMES.corridor,
  bulkhead: AWAKEN_TIMES.bulkhead,
  bridge: AWAKEN_TIMES.bridge,
  ignition: AWAKEN_TIMES.ignition,
  titleAt: AWAKEN_TIMES.titleAt,
  titleOut: AWAKEN_TIMES.titleOut,
  end: AWAKEN_TIMES.end,
} as const;

const STAGE_META: Record<Stage, { zh: string; en: string }> = {
  cryo: { zh: '低温苏醒', en: 'CRYO STASIS' },
  corridor: { zh: '零重力穿行', en: 'ZERO-G TRAVERSE' },
  bulkhead: { zh: '舰桥通道', en: 'BRIDGE ACCESS' },
  bridge: { zh: '舰桥', en: 'BRIDGE DECK' },
  ignition: { zh: '主引擎点火', en: 'MAIN DRIVE' },
};

/* ---------------------------------------------------------------- math helpers */
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const range = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
const smoother = (t: number) => { const x = clamp01(t); return x * x * x * (x * (x * 6 - 15) + 10); };
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t: number) => { const x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const frac = (v: number) => v - Math.floor(v);
const TAU = Math.PI * 2;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------------- scene assets */
type SpriteKind = 'white' | 'warm' | 'amber' | 'cyan' | 'violet' | 'red' | 'bokehC' | 'bokehW' | 'bokehV';
type Sprites = Record<SpriteKind, HTMLCanvasElement>;

type Dust = { x: number; y: number; z: number; size: number; kind: number; phase: number; alpha: number };
type FrostSeg = { x1: number; y1: number; x2: number; y2: number; w: number; a: number; birth: number };
type CrackSeg = { x1: number; y1: number; x2: number; y2: number; w: number; a: number; birth: number; hot: number };

type SceneAssets = {
  dust: Dust[];
  frostSegs: FrostSeg[];
  frostFull: HTMLCanvasElement;
  thaw: HTMLCanvasElement;
  cracks: CrackSeg[];
  crackMaxBirth: number;
  sprites: Sprites;
};

type FrostAcc = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null; drawn: number; reset: boolean };

type View = { w: number; h: number; dpr: number };

function makeSprite(kind: SpriteKind): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d')!;
  const col: Record<SpriteKind, [number, number, number]> = {
    white: [232, 238, 250], warm: [255, 223, 186], amber: [255, 166, 92],
    cyan: [176, 198, 244], violet: [176, 140, 255], red: [255, 96, 66], bokehC: [176, 200, 246], bokehW: [255, 212, 168], bokehV: [176, 150, 255],
  };
  const [r, gg, b] = col[kind];
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  if (kind === 'bokehC' || kind === 'bokehW' || kind === 'bokehV') {
    grd.addColorStop(0, `rgba(${r},${gg},${b},0.32)`);
    grd.addColorStop(0.62, `rgba(${r},${gg},${b},0.3)`);
    grd.addColorStop(0.82, `rgba(${r},${gg},${b},0.42)`);
    grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  } else {
    grd.addColorStop(0, `rgba(${r},${gg},${b},1)`);
    grd.addColorStop(0.22, `rgba(${r},${gg},${b},0.62)`);
    grd.addColorStop(0.55, `rgba(${r},${gg},${b},0.2)`);
    grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  }
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return c;
}

function buildSprites(): Sprites {
  return {
    white: makeSprite('white'), warm: makeSprite('warm'), amber: makeSprite('amber'),
    cyan: makeSprite('cyan'), violet: makeSprite('violet'), red: makeSprite('red'), bokehC: makeSprite('bokehC'), bokehW: makeSprite('bokehW'), bokehV: makeSprite('bokehV'),
  };
}

function podRadius(w: number, h: number): number {
  if (w < 700) return Math.min(w * 0.345, h * 0.165);
  return Math.min(w * 0.225, h * 0.34);
}

function gatePodCenter(w: number, h: number): { x: number; y: number } {
  if (w < 700) return { x: w * 0.5, y: h * 0.255 };
  return { x: w * 0.705, y: h * 0.46 };
}

function buildFrost(R: number): FrostSeg[] {
  const rnd = mulberry32(0x5eed07);
  const segs: FrostSeg[] = [];
  const limit = R * 0.985;
  const addArm = (sx: number, sy: number, ang: number, len: number, depth: number, birth0: number) => {
    let x = sx, y = sy, a = ang;
    const n = depth === 0 ? 9 : 4;
    const step = len / n;
    for (let i = 0; i < n; i++) {
      a += (rnd() - 0.5) * (depth === 0 ? 0.36 : 0.58);
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step;
      if (Math.hypot(nx, ny) > limit) break;
      const b = birth0 + (i / n) * (0.52 / (depth + 1));
      segs.push({ x1: x, y1: y, x2: nx, y2: ny, w: depth === 0 ? 1.3 : depth === 1 ? 0.85 : 0.55, a: depth === 0 ? 0.42 : depth === 1 ? 0.27 : 0.17, birth: b });
      if (depth < 2 && i > 0 && rnd() < (depth === 0 ? 0.72 : 0.45)) {
        const side = rnd() < 0.5 ? 1 : -1;
        addArm(nx, ny, a + side * (0.6 + rnd() * 0.55), len * (0.3 + rnd() * 0.22), depth + 1, b + 0.03);
      }
      x = nx; y = ny;
    }
  };
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * TAU + (rnd() - 0.5) * 0.3;
    const rr = R * (0.92 + rnd() * 0.07);
    const sx = Math.cos(ang) * rr, sy = Math.sin(ang) * rr;
    const inward = ang + Math.PI + (rnd() - 0.5) * 0.5;
    const arms = 2 + Math.floor(rnd() * 2);
    for (let k = 0; k < arms; k++) {
      addArm(sx, sy, inward + (k - (arms - 1) / 2) * 0.42, R * (0.22 + rnd() * 0.26), 0, rnd() * 0.16);
    }
  }
  for (let i = 0; i < 6; i++) {
    const ang = rnd() * TAU, rr = R * (0.16 + rnd() * 0.55);
    const sx = Math.cos(ang) * rr, sy = Math.sin(ang) * rr;
    for (let k = 0; k < 3; k++) addArm(sx, sy, rnd() * TAU, R * (0.11 + rnd() * 0.13), 0, 0.16 + rnd() * 0.3);
  }
  segs.sort((a, b) => a.birth - b.birth);
  return segs;
}

function paintFrostSeg(g: CanvasRenderingContext2D, s: FrostSeg) {
  g.beginPath();
  g.moveTo(s.x1, s.y1);
  g.lineTo(s.x2, s.y2);
  g.lineWidth = s.w;
  g.strokeStyle = `rgba(218,228,252,${s.a})`;
  g.stroke();
}

function buildFrostFull(R: number, segs: FrostSeg[], dpr: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const px = Math.ceil(R * 2 * dpr);
  c.width = px; c.height = px;
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, px / 2, px / 2);
  g.lineCap = 'round';
  const rnd = mulberry32(0xbeef42);
  // soft rime patches
  for (let i = 0; i < 22; i++) {
    const a = rnd() * TAU, rr = R * (0.35 + rnd() * 0.6);
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    const rad = R * (0.12 + rnd() * 0.2);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(178,194,244,${0.05 + rnd() * 0.05})`);
    gr.addColorStop(1, 'rgba(178,194,244,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  g.shadowColor = 'rgba(150,170,255,0.42)';
  g.shadowBlur = 2.6 * dpr;
  for (const s of segs) paintFrostSeg(g, s);
  g.shadowBlur = 0;
  // tiny ice crystals / specks
  for (let i = 0; i < 130; i++) {
    const a = rnd() * TAU, rr = Math.sqrt(rnd()) * R * 0.97;
    g.fillStyle = `rgba(228,236,255,${0.1 + rnd() * 0.35})`;
    const sz = 0.6 + rnd() * 1.5;
    g.fillRect(Math.cos(a) * rr, Math.sin(a) * rr, sz, sz);
  }
  return c;
}

function buildCracks(R: number): { segs: CrackSeg[]; maxBirth: number } {
  const rnd = mulberry32(0xc0ffee);
  const segs: CrackSeg[] = [];
  const ox = R * 0.06, oy = -R * 0.12;
  for (let p = 0; p < 6; p++) {
    let a = (p / 6) * TAU + rnd() * 0.5;
    let x = ox + Math.cos(a) * R * 0.045, y = oy + Math.sin(a) * R * 0.045;
    let birth = 0.02 + rnd() * 0.07;
    const n = 11 + Math.floor(rnd() * 6);
    for (let i = 0; i < n; i++) {
      a += (rnd() - 0.5) * 0.58;
      const len = R * (0.032 + rnd() * 0.062);
      const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
      if (Math.hypot(nx, ny) > R * 0.97) break;
      birth += 0.04 + i * 0.006;
      segs.push({ x1: x, y1: y, x2: nx, y2: ny, w: i < 3 ? 1.7 : 1.05, a: 0.85, birth, hot: rnd() });
      if (rnd() < 0.34) {
        let fa = a + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.4);
        let fx = nx, fy = ny, fb = birth + 0.035;
        for (let j = 0; j < 4; j++) {
          const fl = len * (0.72 - j * 0.12);
          const gx = fx + Math.cos(fa) * fl, gy = fy + Math.sin(fa) * fl;
          fb += 0.03;
          if (Math.hypot(gx, gy) > R * 0.97) break;
          segs.push({ x1: fx, y1: fy, x2: gx, y2: gy, w: 0.8, a: 0.6, birth: fb, hot: 0 });
          fx = gx; fy = gy; fa += (rnd() - 0.5) * 0.7;
        }
      }
      x = nx; y = ny;
    }
  }
  let maxBirth = 0.001;
  for (const s of segs) if (s.birth > maxBirth) maxBirth = s.birth;
  return { segs, maxBirth };
}

function buildDust(): Dust[] {
  const rnd = mulberry32(0xd057);
  const arr: Dust[] = [];
  for (let i = 0; i < 360; i++) {
    arr.push({
      x: (rnd() * 2 - 1) * 1.16, y: (rnd() * 2 - 1) * 1.06, z: 0.4 + rnd() * 27.5,
      size: 0.005 + rnd() * 0.02, kind: rnd(), phase: rnd() * TAU, alpha: 0.3 + rnd() * 0.55,
    });
  }
  return arr;
}

/* full-viewport frosted / electrochromic glass veil used to reveal the bridge after the hatch */
function buildThaw(w: number, h: number, dpr: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  // cold electrochromic tint (indigo graphite, not neon)
  const bg = g.createRadialGradient(w * 0.5, h * 0.43, 0, w * 0.5, h * 0.43, Math.hypot(w, h) * 0.62);
  bg.addColorStop(0, '#1b1d31'); bg.addColorStop(0.42, '#0d0e1b'); bg.addColorStop(1, '#04050a');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  // faint violet / amber spills like the cockpit lighting behind the glass
  const vt = g.createLinearGradient(0, 0, w, h);
  vt.addColorStop(0, 'rgba(106,66,176,0.24)'); vt.addColorStop(0.48, 'rgba(20,16,40,0)'); vt.addColorStop(1, 'rgba(214,142,72,0.14)');
  g.fillStyle = vt; g.fillRect(0, 0, w, h);
  // diffuse starlight caught in the ice
  g.save(); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 30; i++) {
    const x = w * (0.08 + hash01(i * 4.1) * 0.84), y = h * (0.04 + hash01(i * 7.7) * 0.58), r = 16 + hash01(i * 2.3) * 54;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(196,192,255,${0.05 + hash01(i) * 0.06})`); gr.addColorStop(1, 'rgba(196,192,255,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.restore();
  // frost dendrites (reuse the cryo crystal generator at viewport scale)
  const R = Math.hypot(w, h) * 0.5;
  const segs = buildFrost(R);
  g.save();
  g.translate(w * 0.5, h * 0.44);
  g.lineCap = 'round';
  g.shadowColor = 'rgba(160,186,255,0.32)';
  g.shadowBlur = 2.4 * dpr;
  for (const s of segs) paintFrostSeg(g, s);
  g.restore();
  // rime haze patches
  const rnd = mulberry32(0x7a41);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * w, y = rnd() * h, r = 60 + rnd() * 160;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(188,206,255,${0.05 + rnd() * 0.07})`); gr.addColorStop(1, 'rgba(188,206,255,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // condensation streaks
  for (let i = 0; i < 46; i++) {
    const x = rnd() * w, y = rnd() * h * 0.85, l = 10 + rnd() * 60;
    g.strokeStyle = `rgba(205,220,255,${0.04 + rnd() * 0.06})`; g.lineWidth = 0.8 + rnd() * 1.2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 3, y + l); g.stroke();
  }
  return c;
}

function createAssets(w: number, h: number, dpr: number): SceneAssets {
  const R = podRadius(w, h);
  const frostSegs = buildFrost(R);
  const cracks = buildCracks(R);
  return {
    dust: buildDust(), frostSegs,
    frostFull: buildFrostFull(R, frostSegs, dpr),
    thaw: buildThaw(w, h, dpr),
    cracks: cracks.segs, crackMaxBirth: cracks.maxBirth,
    sprites: buildSprites(),
  };
}

function createFrostAcc(dpr: number, R: number): FrostAcc {
  const c = document.createElement('canvas');
  const px = Math.ceil(R * 2 * dpr);
  c.width = px; c.height = px;
  const g = c.getContext('2d');
  if (g) {
    g.setTransform(dpr, 0, 0, dpr, px / 2, px / 2);
    g.lineCap = 'round';
    g.shadowColor = 'rgba(150,170,255,0.42)';
    g.shadowBlur = 2.6 * dpr * 0.7;
  }
  return { canvas: c, ctx: g, drawn: 0, reset: true };
}

/* draw new frost segments for the wake-in growth */
function growFrost(acc: FrostAcc, assets: SceneAssets, p: number) {
  const g = acc.ctx;
  if (!g) return;
  const segs = assets.frostSegs;
  while (acc.drawn < segs.length && segs[acc.drawn].birth <= p) {
    paintFrostSeg(g, segs[acc.drawn]);
    acc.drawn++;
  }
}

/* ---------------------------------------------------------------- iris blade geometry (unit space) */
type Blade = { pts: [number, number][]; v0: [number, number]; v1: [number, number] };
function irisBlades(R: number, rh: number, n: number, theta: number): Blade[] {
  const out: Blade[] = [];
  const step = TAU / n;
  for (let i = 0; i < n; i++) {
    const a0 = i * step + theta, a1 = a0 + step;
    const v0: [number, number] = [Math.cos(a0) * rh, Math.sin(a0) * rh];
    const v1: [number, number] = [Math.cos(a1) * rh, Math.sin(a1) * rh];
    const arcStart = a1 + 0.02;
    const arcEnd = a1 + Math.min(1.18, step * 1.62);
    const pts: [number, number][] = [v0, v1];
    for (let k = 0; k <= 5; k++) {
      const a = arcStart + (arcEnd - arcStart) * (k / 5);
      pts.push([Math.cos(a) * R, Math.sin(a) * R]);
    }
    out.push({ pts, v0, v1 });
  }
  return out;
}

function tracePoly(ctx: CanvasRenderingContext2D, pts: [number, number][]) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function arcText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, radius: number, centerAngle: number, fontPx: number, tracking: number, color: string, font = '500 {s}px "JetBrains Mono Variable", monospace') {
  ctx.save();
  ctx.font = font.replace('{s}', String(fontPx));
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let total = 0;
  const widths: number[] = [];
  for (const ch of text) {
    const w = ctx.measureText(ch).width + tracking;
    widths.push(w); total += w;
  }
  let cursor = -total / 2;
  let i = 0;
  for (const ch of text) {
    const w = widths[i];
    const ang = centerAngle + (cursor + w / 2) / radius;
    ctx.save();
    ctx.translate(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    cursor += w; i++;
  }
  ctx.restore();
}

/* ---------------------------------------------------------------- corridor constants */
const CORR_S = 2.25;
const CORR_D = 27.0;
const CORR_WX = 1.22;
const CORR_HY = 1.14;
const CORR_CH = 0.3;
const CORR_RING: [number, number][] = [
  [-CORR_WX + CORR_CH, -CORR_HY], [CORR_WX - CORR_CH, -CORR_HY],
  [CORR_WX, -CORR_HY + CORR_CH], [CORR_WX, CORR_HY - CORR_CH],
  [CORR_WX - CORR_CH, CORR_HY], [-CORR_WX + CORR_CH, CORR_HY],
  [-CORR_WX, CORR_HY - CORR_CH], [-CORR_WX, -CORR_HY + CORR_CH],
];

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y); ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad); ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h); ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad); ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

function corridorCam(t: number) {
  let z: number;
  if (t < 1.5) z = 0;
  else if (t < 3.6) z = 1.6 * smooth((t - 1.5) / 2.1);
  else if (t < 7.6) z = 1.6 + 17.0 * smoother((t - 3.6) / 4.0);
  else if (t < 8.4) z = 18.6 + 3.8 * easeOutCubic((t - 7.6) / 0.8);
  else if (t < 11.3) z = 22.4 + 0.35 * smooth((t - 9.0) / 2.3);
  else z = 22.75 + 2.7 * Math.pow(clamp01((t - 11.3) / 0.95), 2.2);
  const calm = 1 - 0.55 * smooth(range(t, 8.2, 9.4));
  const push = smooth(range(t, 11.2, 12.2));
  const x = (0.1 * Math.sin(t * 0.55 + 0.4) + 0.035 * Math.sin(t * 1.43)) * calm;
  const y = (0.065 * Math.sin(t * 0.78 + 1.2) + 0.022 * Math.sin(t * 1.9)) * calm - 0.02 * push;
  const roll = (0.021 * Math.sin(t * 0.42 + 0.5) + 0.006 * Math.sin(t * 1.1)) * calm * (1 - push * 0.8);
  return { z, x, y, roll };
}

function doorState(t: number) {
  return {
    scan: range(t, 8.55, 9.5),
    lock: range(t, 9.55, 10.55),
    open: easeInOutCubic(range(t, 10.35, 11.62)),
    glow: range(t, 10.3, 11.5),
  };
}

/* ---------------------------------------------------------------- bulkhead iris door (local unit space) */
function drawDoor(ctx: CanvasRenderingContext2D, assets: SceneAssets, t: number, dcx: number, dcy: number, s: number) {
  if (s < 4) return;
  const ds = doorState(t);
  const openE = ds.open;
  const sp = assets.sprites;
  ctx.save();
  ctx.translate(dcx, dcy);
  ctx.scale(s, s);

  // light bleeding from behind the iris
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.24 + openE * 0.68;
  ctx.drawImage(sp.amber, -2.35, -2.35, 4.7, 4.7);
  ctx.globalAlpha = 0.1 + openE * 0.58;
  ctx.drawImage(sp.warm, -1.45, -1.45, 2.9, 2.9);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;

  // housing dish
  ctx.beginPath(); ctx.arc(0, 0, 1.42, 0, TAU);
  const dish = ctx.createRadialGradient(-0.35, -0.5, 0.1, 0, 0, 1.42);
  dish.addColorStop(0, '#2b2839'); dish.addColorStop(0.55, '#151320'); dish.addColorStop(1, '#06060b');
  ctx.fillStyle = dish; ctx.fill();
  ctx.lineWidth = 0.014; ctx.strokeStyle = 'rgba(130,126,160,0.35)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 1.39, -2.9, -1.2); ctx.lineWidth = 0.016; ctx.strokeStyle = 'rgba(206,192,232,0.42)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 1.39, 0.3, 1.35); ctx.lineWidth = 0.012; ctx.strokeStyle = 'rgba(206,192,232,0.2)'; ctx.stroke();

  // hazard ring
  for (let i = 0; i < 36; i++) {
    const a0 = (i / 36) * TAU;
    ctx.beginPath(); ctx.arc(0, 0, 1.325, a0, a0 + (TAU / 36) * 0.55);
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(214,150,80,0.72)' : 'rgba(14,13,20,0.92)';
    ctx.stroke();
  }

  // outer band + bolts
  ctx.beginPath(); ctx.arc(0, 0, 1.235, 0, TAU); ctx.lineWidth = 0.085; ctx.strokeStyle = '#1b1925'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 1.277, 0, TAU); ctx.lineWidth = 0.008; ctx.strokeStyle = 'rgba(170,158,198,0.3)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 1.193, 0, TAU); ctx.lineWidth = 0.01; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.stroke();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU + 0.07;
    const bx = Math.cos(a) * 1.235, by = Math.sin(a) * 1.235;
    ctx.beginPath(); ctx.arc(bx, by, 0.018, 0, TAU); ctx.fillStyle = '#4a485a'; ctx.fill();
    ctx.beginPath(); ctx.arc(bx - 0.006, by - 0.006, 0.007, 0, TAU); ctx.fillStyle = 'rgba(224,214,240,0.5)'; ctx.fill();
  }

  // inner band + engraved arc text
  ctx.beginPath(); ctx.arc(0, 0, 1.092, 0, TAU); ctx.lineWidth = 0.086; ctx.strokeStyle = '#15131e'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 1.135, 0, TAU); ctx.lineWidth = 0.008; ctx.strokeStyle = 'rgba(160,146,192,0.28)'; ctx.stroke();
  arcText(ctx, 'UAS-2177  ·  BRIDGE ACCESS  ·  COMMAND SEAL', 0, 0, 1.092, -Math.PI / 2, 0.049, 0.026, 'rgba(206,196,232,0.72)');

  // rotating tick ring
  ctx.save(); ctx.rotate(0.2 + ds.scan * 0.8 + openE * 0.15);
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const r0 = 0.995, r1 = i % 5 === 0 ? 1.038 : 1.018;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineWidth = i % 5 === 0 ? 0.012 : 0.006;
    ctx.strokeStyle = `rgba(180,166,218,${i % 5 === 0 ? 0.55 : 0.28})`;
    ctx.stroke();
  }
  ctx.restore();
  if (ds.scan > 0) {
    const a1 = -Math.PI / 2 + TAU * Math.min(1, ds.scan);
    ctx.beginPath(); ctx.arc(0, 0, 1.045, -Math.PI / 2, a1);
    ctx.lineWidth = 0.022;
    ctx.strokeStyle = ds.scan >= 0.999 ? 'rgba(255,220,176,0.95)' : 'rgba(180,156,255,0.96)';
    ctx.shadowColor = ds.scan >= 0.999 ? 'rgba(255,190,120,0.9)' : 'rgba(150,120,255,0.9)';
    ctx.shadowBlur = 0.07; ctx.stroke(); ctx.shadowBlur = 0;
  }

  // aperture light behind the blades
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, 0.955, 0, TAU); ctx.clip();
  const hg = ctx.createRadialGradient(0, 0, 0.02, 0, 0, 0.96);
  hg.addColorStop(0, `rgba(255,246,225,${0.35 + 0.65 * openE})`);
  hg.addColorStop(0.45, `rgba(255,190,118,${0.25 + 0.55 * openE})`);
  hg.addColorStop(1, 'rgba(60,30,14,0.05)');
  ctx.fillStyle = hg; ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();

  // iris blades
  const n = 10;
  const theta = 0.05 + openE * 0.52;
  const rh = 0.022 + 1.36 * Math.pow(openE, 0.95);
  const blades = irisBlades(0.955, rh, n, theta);
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, 0.955, 0, TAU); ctx.clip();
  for (let i = 0; i < blades.length; i++) {
    const b = blades[i];
    tracePoly(ctx, b.pts);
    const mx = (b.v0[0] + b.v1[0]) / 2, my = (b.v0[1] + b.v1[1]) / 2;
    const ml = Math.hypot(mx, my) || 0.0001;
    const ux = mx / ml, uy = my / ml;
    const lg = ctx.createLinearGradient(mx, my, ux * 0.955, uy * 0.955);
    const lit = 0.2 + openE * 0.8;
    lg.addColorStop(0, `rgb(${Math.round(66 + 72 * lit)},${Math.round(62 + 60 * lit)},${Math.round(86 + 52 * lit)})`);
    lg.addColorStop(0.42, `rgb(${Math.round(28 + 14 * lit)},${Math.round(26 + 12 * lit)},${Math.round(39 + 10 * lit)})`);
    lg.addColorStop(1, '#06060c');
    ctx.fillStyle = lg; ctx.fill();
    ctx.lineWidth = 0.006; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.stroke();
    // leading edge catches the aperture light
    ctx.beginPath(); ctx.moveTo(b.v0[0], b.v0[1]); ctx.lineTo(b.v1[0], b.v1[1]);
    ctx.lineWidth = 0.012; ctx.strokeStyle = `rgba(255,232,198,${0.12 + 0.42 * openE})`; ctx.stroke();
    // blade pivot rivets
    const pa = i * (TAU / n) + theta + (TAU / n) * 0.5;
    ctx.beginPath(); ctx.arc(Math.cos(pa) * 0.87, Math.sin(pa) * 0.87, 0.02, 0, TAU);
    ctx.fillStyle = '#44425a'; ctx.fill();
    ctx.beginPath(); ctx.arc(Math.cos(pa) * 0.87 - 0.006, Math.sin(pa) * 0.87 - 0.006, 0.007, 0, TAU);
    ctx.fillStyle = 'rgba(228,216,242,0.45)'; ctx.fill();
  }
  ctx.restore();

  // aperture rim glow + volumetric rays
  if (openE > 0.004 && rh < 1.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = i * (TAU / n) + theta;
      const px = Math.cos(a) * rh, py = Math.sin(a) * rh;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.lineWidth = 0.018; ctx.strokeStyle = `rgba(255,236,205,${0.2 + 0.6 * openE})`;
    ctx.shadowColor = 'rgba(255,195,130,0.9)'; ctx.shadowBlur = 0.1; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.restore();
  }
  if (openE > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 20; j++) {
      const a = j * (TAU / 20) + 0.31;
      const flick = 0.55 + 0.45 * Math.sin(t * 9 + j * 1.7);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * rh * 0.35, Math.sin(a) * rh * 0.35);
      ctx.lineTo(Math.cos(a) * (1.5 + 0.3 * (j % 3)), Math.sin(a) * (1.5 + 0.3 * (j % 3)));
      ctx.lineWidth = 0.01 + 0.014 * (j % 3);
      ctx.strokeStyle = `rgba(255,214,158,${(0.035 + 0.12 * openE) * flick})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  // six retracting lock clamps
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + i * (Math.PI / 3);
    const prog = smooth(clamp01((t - (9.58 + i * 0.165)) / 0.24));
    const shift = 0.25 * prog;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(0.925 + shift, 0);
    roundRectPath(ctx, -0.115, -0.047, 0.235, 0.094, 0.026);
    const cg = ctx.createLinearGradient(0, -0.047, 0, 0.047);
    cg.addColorStop(0, '#3b3a4c'); cg.addColorStop(0.5, '#1c1a28'); cg.addColorStop(1, '#0b0a12');
    ctx.fillStyle = cg; ctx.fill();
    ctx.lineWidth = 0.007; ctx.strokeStyle = 'rgba(172,156,196,0.32)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(-0.062, 0, 0.02, 0, TAU);
    ctx.fillStyle = prog > 0.45 ? 'rgba(255,222,178,0.96)' : `rgba(255,176,96,${0.6 + 0.35 * Math.sin(t * 6 + i)})`;
    ctx.shadowColor = prog > 0.45 ? 'rgba(255,200,140,0.9)' : 'rgba(255,170,90,0.9)';
    ctx.shadowBlur = 0.1; ctx.fill(); ctx.shadowBlur = 0;
    ctx.restore();
  }

  // centre hub while almost closed
  const hubA = 1 - smooth(clamp01(openE / 0.22));
  if (hubA > 0.01) {
    ctx.save(); ctx.globalAlpha = hubA;
    ctx.beginPath(); ctx.arc(0, 0, 0.165, 0, TAU);
    const hub = ctx.createRadialGradient(-0.05, -0.06, 0.01, 0, 0, 0.165);
    hub.addColorStop(0, '#403d52'); hub.addColorStop(1, '#0a0910');
    ctx.fillStyle = hub; ctx.fill();
    ctx.lineWidth = 0.012; ctx.strokeStyle = 'rgba(190,176,212,0.38)'; ctx.stroke();
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; ctx.beginPath(); ctx.arc(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.014, 0, TAU); ctx.fillStyle = '#5c5672'; ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, 0, 0.042, 0, TAU); ctx.fillStyle = `rgba(255,190,110,${0.55 + 0.4 * Math.sin(t * 4.2)})`;
    ctx.shadowColor = 'rgba(255,180,100,0.95)'; ctx.shadowBlur = 0.12; ctx.fill(); ctx.shadowBlur = 0;
    ctx.restore();
  }

  // biometric scan band
  if (t > 8.4 && ds.scan < 1) {
    const band = lerp(-0.95, 0.95, frac((t - 8.45) / 1.12));
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, 0.955, 0, TAU); ctx.clip();
    const sg = ctx.createLinearGradient(0, band - 0.24, 0, band + 0.02);
    sg.addColorStop(0, 'rgba(150,140,255,0)');
    sg.addColorStop(1, `rgba(180,166,255,${0.3 * (1 - ds.scan * 0.4)})`);
    ctx.fillStyle = sg; ctx.fillRect(-1, band - 0.26, 2, 0.28);
    ctx.fillStyle = `rgba(220,212,255,${0.65 * (1 - ds.scan * 0.35)})`;
    ctx.fillRect(-0.95, band, 1.9, 0.009);
    ctx.restore();
  }

  // pressure steam jets at the seams
  const stA = smooth(range(t, 10.3, 10.72)) * (1 - smooth(range(t, 11.8, 12.22)));
  if (stA > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const noz = [0.62, 2.34, 3.49, 5.28];
    for (let ni = 0; ni < noz.length; ni++) {
      const base = noz[ni];
      for (let j = 0; j < 9; j++) {
        const age = frac(t * 0.95 + j / 9 + ni * 0.17);
        const a = base + (j - 4) * 0.04 + age * 0.2 * (ni % 2 ? 1 : -1);
        const r = 1.16 + age * 0.74;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        const sz = 0.07 + age * 0.34;
        ctx.globalAlpha = Math.pow(1 - age, 1.6) * stA * 0.42;
        ctx.drawImage(sp.white, x - sz, y - sz, sz * 2, sz * 2);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // scanning reticle dashes
  const ret = smooth(range(t, 8.45, 8.85)) * (1 - smooth(range(t, 9.82, 10.2)));
  if (ret > 0.01) {
    ctx.save(); ctx.rotate(t * 0.14);
    ctx.setLineDash([0.05, 0.09]);
    ctx.beginPath(); ctx.arc(0, 0, 1.52, 0, TAU);
    ctx.lineWidth = 0.014; ctx.strokeStyle = `rgba(182,164,250,${0.42 * ret})`; ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.restore();
}

/* ---------------------------------------------------------------- floating hologram (billboard, local unit space) */
function drawHolo(ctx: CanvasRenderingContext2D, sp: Sprites, px: number, py: number, k: number, t: number) {
  if (k < 8) return;
  ctx.save();
  ctx.translate(px, py);
  ctx.transform(k, 0, -0.1 * k, 0.94 * k, 0, 0);
  const flick = 0.82 + 0.18 * Math.sin(t * 17.3) * Math.sin(t * 3.1);
  ctx.globalAlpha = flick;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(sp.violet, -0.95, -0.62, 1.9, 1.24);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  // glass plate
  roundRectPath(ctx, -0.68, -0.42, 1.36, 0.84, 0.03);
  ctx.fillStyle = 'rgba(22,16,42,0.62)'; ctx.fill();
  ctx.lineWidth = 0.008; ctx.strokeStyle = 'rgba(198,168,255,0.55)'; ctx.stroke();
  // corner brackets
  ctx.lineWidth = 0.014; ctx.strokeStyle = 'rgba(216,194,255,0.8)';
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    ctx.beginPath(); ctx.moveTo(sx * 0.68, sy * 0.34); ctx.lineTo(sx * 0.68, sy * 0.42); ctx.lineTo(sx * 0.6, sy * 0.42); ctx.stroke();
  }
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(232,214,245,0.92)';
  ctx.font = '600 0.07px "JetBrains Mono Variable", monospace';
  ctx.fillText('FLIGHT 0417  /  ZHULONG', -0.61, -0.32);
  ctx.fillStyle = 'rgba(186,166,220,0.68)';
  ctx.font = '500 0.045px "JetBrains Mono Variable", monospace';
  ctx.fillText('航次 0417 · 烛龙星系', -0.61, -0.245);
  ctx.strokeStyle = 'rgba(180,150,240,0.3)'; ctx.lineWidth = 0.006;
  ctx.beginPath(); ctx.moveTo(-0.6, -0.2); ctx.lineTo(0.6, -0.2); ctx.stroke();
  // orbit map
  ctx.save(); ctx.translate(-0.34, 0.06);
  for (const [rx, ry, rot] of [[0.29, 0.15, 0], [0.19, 0.09, 0.5], [0.105, 0.05, -0.4]] as const) {
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, rot, 0, TAU);
    ctx.strokeStyle = 'rgba(190,164,244,0.32)'; ctx.lineWidth = 0.006; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, 0, 0.035, 0, TAU); ctx.fillStyle = 'rgba(255,222,170,0.98)'; ctx.fill();
  ctx.beginPath(); ctx.arc(0.105, 0.045, 0.022, 0, TAU); ctx.fillStyle = 'rgba(204,186,255,0.95)'; ctx.fill();
  ctx.beginPath(); ctx.arc(0.105, 0.045, 0.05 + 0.018 * Math.sin(t * 4), 0, TAU); ctx.strokeStyle = 'rgba(204,186,255,0.45)'; ctx.lineWidth = 0.007; ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(236,222,246,0.92)';
  ctx.font = '600 0.058px "Noto Serif SC Variable", serif';
  ctx.fillText('烛 龙', 0.04, -0.01);
  ctx.fillStyle = 'rgba(192,174,222,0.72)';
  ctx.font = '500 0.044px "JetBrains Mono Variable", monospace';
  ctx.fillText('VESPER  ·  5.64 KLY', 0.04, 0.085);
  ctx.fillText('ETA  T+00:41:07', 0.04, 0.155);
  ctx.fillStyle = 'rgba(255,205,150,0.85)';
  ctx.fillText('AUTO-NAV · HOLD', 0.04, 0.225);
  ctx.fillStyle = 'rgba(182,164,216,0.55)';
  ctx.font = '500 0.036px "JetBrains Mono Variable", monospace';
  ctx.fillText('UAS-2177 · VANGUARD CLASS', -0.61, 0.335);
  // moving scan line
  ctx.fillStyle = 'rgba(210,200,255,0.18)';
  const sy = -0.36 + frac(t * 0.45) * 0.72;
  ctx.fillRect(-0.66, sy, 1.32, 0.012);
  ctx.restore();
}

/* ---------------------------------------------------------------- corridor renderer */
const CORR_BASE: [number, number, number][] = [
  [8, 8, 12], [9, 9, 13], [19, 19, 26], [9, 9, 13],
  [24, 23, 29], [9, 9, 13], [19, 19, 26], [9, 9, 13],
];
const CORR_FOG: [number, number, number] = [33, 30, 47];
const CORR_MARKERS = [
  { z: 8.9, side: -1, y: -0.54, title: 'SECTOR 02', sub: 'SPINE CORRIDOR · UAS-2177' },
  { z: 13.2, side: 1, y: 0.12, title: 'CAUTION', sub: 'ZERO-G · MAG-LOCK REQUIRED' },
  { z: 19.0, side: -1, y: -0.52, title: 'BRIDGE ACCESS', sub: 'INNER SEAL → COMMAND KEY' },
] as const;

function drawCorridor(ctx: CanvasRenderingContext2D, view: View, assets: SceneAssets, t: number, center?: { x: number; y: number }) {
  const { w, h } = view;
  const cx = center?.x ?? w * 0.5;
  const cy = center?.y ?? h * 0.465;
  const zoom = 1 + 0.13 * smooth(range(t, 2.7, 3.5));
  const f = Math.min(w, h) * 0.92 * zoom;
  const cam = corridorCam(t);
  const ds = doorState(t);
  const sp = assets.sprites;

  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(cam.roll); ctx.translate(-cx, -cy);
  ctx.fillStyle = '#040409';
  ctx.fillRect(-w * 2, -h * 2, w * 5, h * 5);

  const P = (x: number, y: number, z: number) => {
    const dz = Math.max(0.08, z - cam.z); const s = f / dz;
    return { x: cx + (x - cam.x) * s, y: cy + (y - cam.y) * s, s, dz };
  };

  // distant iris door
  {
    const dzD = CORR_D - cam.z;
    if (dzD > 0.42) {
      const sd = f / dzD;
      drawDoor(ctx, assets, t, cx - cam.x * sd, cy - cam.y * sd, sd);
    }
  }

  // soft cold depth haze behind the geometry
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  {
    const zd = Math.max(1, CORR_D - cam.z);
    const hx = cx - cam.x * (f / zd), hy = cy - cam.y * (f / zd);
    const hs = f * 0.29;
    ctx.globalAlpha = 0.14;
    ctx.drawImage(sp.violet, hx - hs, hy - hs, hs * 2, hs * 2);
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  const warmAt = (z: number) => clamp01(1 - (CORR_D - z) / 5.6) * (0.14 + 0.86 * ds.open);
  const col = (face: number, dist: number, warm: number, v: number) => {
    const fogK = Math.pow(clamp01(1 - dist / 21), 1.6);
    const b = CORR_BASE[face];
    const r = (b[0] + (CORR_FOG[0] - b[0]) * fogK + warm * 46) * v;
    const g = (b[1] + (CORR_FOG[1] - b[1]) * fogK + warm * 32) * v;
    const bl = (b[2] + (CORR_FOG[2] - b[2]) * fogK + warm * 14) * v;
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(bl)})`;
  };

  const k0 = Math.floor(cam.z / CORR_S);
  for (let k = 11; k >= k0; k--) {
    const zN0 = k * CORR_S;
    const zF = k === 11 ? CORR_D : (k + 1) * CORR_S;
    const zN = Math.max(zN0, cam.z + 0.16);
    if (zF <= zN + 0.05) continue;
    const nP = CORR_RING.map(([x, y]) => P(x, y, zN));
    const fP = CORR_RING.map(([x, y]) => P(x, y, zF));
    const wN = warmAt(zN), wF = warmAt(zF);
    const varK = 0.84 + 0.3 * hash01(k * 13.7 + 2.3);

    // wall / floor / ceiling panels
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const A = nP[i], B = nP[j], C = fP[j], Dn = fP[i];
      if (Math.min(A.x, B.x, C.x, Dn.x) > w + 400 || Math.max(A.x, B.x, C.x, Dn.x) < -400 || Math.min(A.y, B.y, C.y, Dn.y) > h + 400 || Math.max(A.y, B.y, C.y, Dn.y) < -400) continue;
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.lineTo(C.x, C.y); ctx.lineTo(Dn.x, Dn.y); ctx.closePath();
      const vv = varK * (0.88 + 0.24 * hash01(k * 7.1 + i * 3.3));
      const gr = ctx.createLinearGradient((A.x + B.x) / 2, (A.y + B.y) / 2, (C.x + Dn.x) / 2, (C.y + Dn.y) / 2);
      gr.addColorStop(0, col(i, zN - cam.z, wN, vv));
      gr.addColorStop(1, col(i, zF - cam.z, wF, vv));
      ctx.fillStyle = gr; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(2,2,5,0.6)'; ctx.stroke();

      if (i === 0 || i === 2 || i === 4 || i === 6) {
        const pt = (u: number, v: number) => {
          const nx = lerp(A.x, B.x, u), ny = lerp(A.y, B.y, u);
          const fx = lerp(Dn.x, C.x, u), fy = lerp(Dn.y, C.y, u);
          return [lerp(nx, fx, v), lerp(ny, fy, v)] as const;
        };
        const q = [pt(0.16, 0.12), pt(0.84, 0.12), pt(0.84, 0.88), pt(0.16, 0.88)];
        ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]);
        for (let qq = 1; qq < 4; qq++) ctx.lineTo(q[qq][0], q[qq][1]);
        ctx.closePath();
        ctx.fillStyle = i === 0 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.3)';
        ctx.fill();
        ctx.lineWidth = Math.max(0.6, Math.min(3, (A.s + C.s) * 0.0018));
        ctx.strokeStyle = 'rgba(180,170,200,0.12)'; ctx.stroke();
        const m0 = pt(0.16, 0.5), m1 = pt(0.84, 0.5);
        ctx.beginPath(); ctx.moveTo(m0[0], m0[1]); ctx.lineTo(m1[0], m1[1]);
        ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.stroke();
        if (i === 2 || i === 6) {
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          for (let vq = 0; vq < 4; vq++) {
            const s0 = pt(0.24, 0.56 + vq * 0.07), s1 = pt(0.62, 0.56 + vq * 0.07), s2 = pt(0.62, 0.6 + vq * 0.07), s3 = pt(0.24, 0.6 + vq * 0.07);
            ctx.beginPath(); ctx.moveTo(s0[0], s0[1]); ctx.lineTo(s1[0], s1[1]); ctx.lineTo(s2[0], s2[1]); ctx.lineTo(s3[0], s3[1]); ctx.closePath(); ctx.fill();
          }
          const w0 = pt(0.2, 0.9), w1 = pt(0.8, 0.9);
          ctx.beginPath(); ctx.moveTo(w0[0], w0[1]); ctx.lineTo(w1[0], w1[1]);
          ctx.lineWidth = Math.max(1.2, Math.min(5, A.s * 0.012));
          ctx.strokeStyle = `rgba(228,158,84,${0.34 * clamp01(1.25 - (zN - cam.z) / 22)})`; ctx.stroke();
        } else if (i === 4) {
          ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1;
          for (let vq = 0; vq < 6; vq++) {
            const s0 = pt(0.2, 0.26 + vq * 0.09), s1 = pt(0.8, 0.26 + vq * 0.09);
            ctx.beginPath(); ctx.moveTo(s0[0], s0[1]); ctx.lineTo(s1[0], s1[1]); ctx.stroke();
          }
        }
      }
    }

    // ceiling strip light + volumetric shaft
    const zm = (zN + zF) * 0.5;
    const lampOn = k % 2 === 0 ? 1 : 0.5;
    const yT = -CORR_HY + 0.03;
    const c1 = P(-0.25, yT, zm - 0.4), c2 = P(0.25, yT, zm - 0.4), c3 = P(0.25, yT, zm + 0.4), c4 = P(-0.25, yT, zm + 0.4);
    if (c1.dz > 0.45 && c1.dz < 26) {
      const lgr = ctx.createLinearGradient((c1.x + c4.x) / 2, (c1.y + c4.y) / 2, (c3.x + c2.x) / 2, (c3.y + c2.y) / 2);
      const aa = lampOn * clamp01(1.2 - c1.dz / 22);
      lgr.addColorStop(0, `rgba(238,234,228,${0.8 * aa})`);
      lgr.addColorStop(1, `rgba(190,184,212,${0.42 * aa})`);
      ctx.beginPath(); ctx.moveTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y); ctx.lineTo(c4.x, c4.y); ctx.closePath();
      ctx.fillStyle = lgr; ctx.fill();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gx = (c1.x + c3.x) / 2, gy = (c1.y + c3.y) / 2;
      const gs = Math.min(240, Math.max(8, (c1.s + c3.s) * 0.14));
      ctx.globalAlpha = 0.3 * lampOn * clamp01(1.2 - c1.dz / 24);
      ctx.drawImage(sp.white, gx - gs, gy - gs, gs * 2, gs * 2);
      const b1 = P(-0.26, yT + 0.02, zm), b2 = P(0.26, yT + 0.02, zm), b3 = P(0.9, 0.25, zm), b4 = P(-0.9, 0.25, zm);
      ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.lineTo(b3.x, b3.y); ctx.lineTo(b4.x, b4.y); ctx.closePath();
      const sh = ctx.createLinearGradient((b1.x + b2.x) / 2, (b1.y + b2.y) / 2, 0, (b3.y + b4.y) / 2);
      const sa = 0.06 * lampOn * clamp01(1.15 - c1.dz / 20) * (0.7 + 0.3 * Math.sin(t * 1.8 + k));
      sh.addColorStop(0, `rgba(174,178,222,${sa})`);
      sh.addColorStop(1, 'rgba(174,178,222,0)');
      ctx.fillStyle = sh; ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // floor guide lights
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const fx of [-0.42, 0.42]) {
      const p0 = P(fx, CORR_HY - 0.015, zN), p1 = P(fx, CORR_HY - 0.015, zF);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
      ctx.lineWidth = Math.max(0.8, Math.min(8, p0.s * 0.014));
      ctx.strokeStyle = `rgba(230,168,98,${0.14 + 0.1 * ds.open})`; ctx.stroke();
      for (const dzl of [0.3, 1.05]) {
        const zl = zN + dzl; if (zl > zF - 0.06) continue;
        const pl = P(fx, CORR_HY - 0.015, zl);
        const sz = Math.min(50, Math.max(4, pl.s * 0.075));
        ctx.globalAlpha = 0.4 * clamp01(1.3 - pl.dz / 22);
        ctx.drawImage(sp.amber, pl.x - sz, pl.y - sz, sz * 2, sz * 2);
        ctx.globalAlpha = 0.72 * clamp01(1.4 - pl.dz / 20);
        ctx.fillStyle = 'rgba(255,222,176,0.92)';
        ctx.beginPath(); ctx.ellipse(pl.x, pl.y, Math.max(1, pl.s * 0.026), Math.max(0.8, pl.s * 0.011), 0, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // wall handrails
    for (const side of [-1, 1]) {
      const x = side * (CORR_WX - 0.028);
      const a = P(x, 0.33, zN), b = P(x, 0.33, zF);
      const lw = Math.max(1, Math.min(40, a.s * 0.036));
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.lineCap = 'round';
      ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(4,5,8,0.96)'; ctx.stroke();
      ctx.lineWidth = Math.max(0.7, lw * 0.22); ctx.strokeStyle = 'rgba(152,148,172,0.33)'; ctx.stroke();
    }

    // hydraulic conduits + clamped pipe bundles on both walls
    for (const [yy2, rr2] of [[-0.08, 0.016], [0.62, 0.02], [-0.3, 0.012]] as const) {
      for (const side of [-1, 1]) {
        const x = side * (CORR_WX - 0.02);
        const a = P(x, yy2, zN), b = P(x, yy2, zF);
        const clw = Math.max(0.9, Math.min(24, a.s * rr2 * 2.6));
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.lineCap = 'round';
        ctx.lineWidth = clw; ctx.strokeStyle = 'rgba(6,6,10,0.95)'; ctx.stroke();
        ctx.lineWidth = Math.max(0.6, clw * 0.2); ctx.strokeStyle = 'rgba(160,150,176,0.28)'; ctx.stroke();
      }
    }

    // sagging ceiling cables (sampled in 3D so near-plane projection stays well-behaved)
    for (const side of [-1, 1]) {
      const x = side * 0.82, y0 = -CORR_HY + 0.2;
      const cpts = [0, 1, 2, 3, 4].map((q) => P(x, y0 + 0.07 * Math.sin((q / 4) * Math.PI), lerp(zN, zF, q / 4)));
      ctx.beginPath(); ctx.moveTo(cpts[0].x, cpts[0].y);
      for (let q = 1; q < cpts.length; q++) ctx.lineTo(cpts[q].x, cpts[q].y);
      const mm = cpts[2];
      ctx.lineWidth = Math.max(0.8, Math.min(20, mm.s * 0.03)); ctx.strokeStyle = 'rgba(3,4,7,0.96)'; ctx.stroke();
      ctx.lineWidth = Math.max(0.6, Math.min(4, mm.s * 0.007)); ctx.strokeStyle = 'rgba(160,152,180,0.26)'; ctx.stroke();
    }

    // amber hazard beacons (rotate / pulse) and warm floor accents
    for (const bcn of [{ z: 10.4, side: -1 }, { z: 16.1, side: 1 }, { z: 20.6, side: -1 }]) {
      if (bcn.z > zN0 && bcn.z <= zF) {
        const bp = P(bcn.side * (CORR_WX - 0.06), -CORR_HY + 0.3, bcn.z);
        const pulse = 0.55 + 0.45 * Math.sin(t * 3.6 + bcn.z);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const bs = Math.min(120, Math.max(10, bp.s * 0.23));
        ctx.globalAlpha = 0.24 * pulse * clamp01(1.25 - bp.dz / 24);
        ctx.drawImage(sp.amber, bp.x - bs, bp.y - bs, bs * 2, bs * 2);
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.arc(bp.x, bp.y, Math.max(1.6, Math.min(6, bp.s * 0.018)), 0, TAU);
        ctx.fillStyle = 'rgba(255,186,116,0.95)'; ctx.fill();
        ctx.restore();
      }
    }
    if (k % 2 === 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const side of [-1, 1]) {
        const ha = P(side * (CORR_WX - 0.16), CORR_HY - 0.035, zN + (zF - zN) * 0.32);
        const hb = P(side * (CORR_WX - 0.16), CORR_HY - 0.035, zN + (zF - zN) * 0.72);
        ctx.beginPath(); ctx.moveTo(ha.x, ha.y); ctx.lineTo(hb.x, hb.y);
        ctx.lineWidth = Math.max(1.2, Math.min(8, ha.s * 0.02));
        ctx.strokeStyle = `rgba(228,164,90,${0.26 * clamp01(1.2 - ha.dz / 23)})`; ctx.stroke();
      }
      ctx.restore();
    }

    // 3D-anchored call-outs
    for (const mk of CORR_MARKERS) {
      if (mk.z > zN0 && mk.z <= zF) {
        const p = P(mk.side * (CORR_WX - 0.045), mk.y, mk.z);
        const alpha = clamp01((24 - p.dz) / 9) * clamp01((p.dz - 0.7) / 1.4);
        if (alpha > 0.02) {
          const fs = Math.max(8, Math.min(18, p.s * 0.06));
          const dir = mk.side < 0 ? 1 : -1;
          ctx.save();
          ctx.globalAlpha = alpha * 0.85;
          ctx.textAlign = mk.side < 0 ? 'left' : 'right';
          ctx.textBaseline = 'middle';
          ctx.strokeStyle = 'rgba(214,186,220,0.42)'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + dir * p.s * 0.1, p.y); ctx.stroke();
          ctx.beginPath(); ctx.arc(p.x, p.y, 2.4, 0, TAU); ctx.fillStyle = 'rgba(255,200,140,0.9)'; ctx.fill();
          ctx.font = `600 ${fs}px "JetBrains Mono Variable", monospace`;
          ctx.fillStyle = 'rgba(238,226,208,0.92)';
          ctx.fillText(mk.title, p.x + dir * p.s * 0.12, p.y - fs * 0.55);
          ctx.font = `500 ${Math.max(7, fs * 0.72)}px "JetBrains Mono Variable", monospace`;
          ctx.fillStyle = 'rgba(190,176,204,0.7)';
          ctx.fillText(mk.sub, p.x + dir * p.s * 0.12, p.y + fs * 0.6);
          ctx.restore();
        }
      }
    }

    // floating flight hologram (billboard)
    if (14.35 > zN0 && 14.35 <= zF) {
      const hp = P(-0.5, -0.2, 14.35);
      drawHolo(ctx, sp, hp.x, hp.y, hp.s, t);
    }

    // structural rib at the near edge
    const rz = k * CORR_S;
    if (rz > cam.z + 0.35) {
      const rp = CORR_RING.map(([x, y]) => P(x, y, rz));
      const sRib = f / (rz - cam.z);
      const traceRib = () => {
        ctx.beginPath(); ctx.moveTo(rp[0].x, rp[0].y);
        for (let q = 1; q < 8; q++) ctx.lineTo(rp[q].x, rp[q].y);
        ctx.closePath();
      };
      ctx.lineJoin = 'round';
      traceRib(); ctx.lineWidth = Math.max(1.5, Math.min(70, sRib * 0.098)); ctx.strokeStyle = '#14131c'; ctx.stroke();
      traceRib(); ctx.lineWidth = Math.max(1, Math.min(54, sRib * 0.064)); ctx.strokeStyle = '#08070e'; ctx.stroke();
      traceRib(); ctx.lineWidth = Math.max(0.8, Math.min(5, sRib * 0.012)); ctx.strokeStyle = 'rgba(172,160,196,0.3)'; ctx.stroke();
      traceRib(); ctx.lineWidth = Math.max(1, Math.min(3.5, sRib * 0.008)); ctx.strokeStyle = `rgba(168,124,255,${0.1 + 0.1 * Math.sin(t * 1.5 + k)})`; ctx.stroke();
      // corner indicator lamps
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const q of [0, 1, 4, 5]) {
        const gs = Math.min(40, Math.max(6, sRib * 0.09));
        ctx.globalAlpha = 0.34 * clamp01(1.1 - (rz - cam.z) / 24);
        ctx.drawImage(sp.amber, rp[q].x - gs, rp[q].y - gs, gs * 2, gs * 2);
      }
      ctx.restore(); ctx.globalAlpha = 1;
      // stencilled rib number on ceiling beam
      const dzR = rz - cam.z;
      if (k % 2 === 0 && dzR > 2.4 && dzR < 15) {
        const tp = P(0, -CORR_HY + 0.075, rz);
        const fs = Math.max(7, Math.min(24, tp.s * 0.075));
        ctx.font = `600 ${fs}px "JetBrains Mono Variable", monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = `rgba(226,212,192,${0.44 * clamp01(1 - dzR / 17)})`;
        ctx.fillText(`UAS-2177  /  ${String(k).padStart(2, '0')}`, tp.x, tp.y - fs * 0.4);
      }
    }
  }

  // floating dust & bokeh
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const d of assets.dust) {
    let dz = d.z - cam.z;
    if (dz < 0.3) dz += 27.5;
    if (dz > 27.4) continue;
    const xs = d.x + Math.sin(t * 0.4 + d.phase) * 0.05 - cam.x;
    const ys = d.y + Math.cos(t * 0.33 + d.phase) * 0.04 - cam.y;
    const s = f / dz;
    const px = cx + xs * s, py = cy + ys * s;
    if (px < -80 || px > w + 80 || py < -80 || py > h + 80) continue;
    if (dz < 1.7) {
      const bs = Math.min(70, 18 + (1.7 - dz) * 26);
      ctx.globalAlpha = 0.16 * d.alpha;
      ctx.drawImage(d.kind > 0.66 ? sp.bokehW : d.kind > 0.33 ? sp.bokehV : sp.bokehC, px - bs, py - bs, bs * 2, bs * 2);
    } else {
      const sz = Math.max(1.4, Math.min(8, d.size * s * 3.1));
      const a = d.alpha * clamp01(1.25 - dz / 26) * 0.7;
      if (dz < 4.5) {
        const s2 = f / (dz + 0.26);
        ctx.globalAlpha = a * 0.25;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(cx + xs * s2, cy + ys * s2);
        ctx.lineWidth = Math.max(0.8, sz * 0.35); ctx.strokeStyle = 'rgba(212,214,240,0.65)'; ctx.stroke();
      }
      ctx.globalAlpha = a;
      ctx.drawImage(d.kind > 0.78 ? sp.warm : d.kind > 0.42 ? sp.violet : sp.white, px - sz, py - sz, sz * 2, sz * 2);
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // warm bloom toward the door while it opens
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const hazeS = Math.min(w, h) * (0.55 + 0.06 * Math.sin(t * 0.7));
  ctx.globalAlpha = 0.05 + 0.1 * ds.open;
  ctx.drawImage(sp.warm, cx - hazeS, cy - hazeS, hazeS * 2, hazeS * 2);
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ---------------------------------------------------------------- cryo pod / frosted porthole */
function holePoly(cx: number, cy: number, r: number, n: number, theta: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = i * (TAU / n) + theta;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function drawCryo(ctx: CanvasRenderingContext2D, view: View, assets: SceneAssets, acc: FrostAcc, t: number, gate: boolean, clock: number) {
  const { w, h } = view;
  const R = podRadius(w, h);
  const gc = gatePodCenter(w, h);
  const mv = gate ? 0 : easeInOutCubic(range(t, 0, 1.25));
  const cx = lerp(gc.x, w * 0.5, mv), cy = lerp(gc.y, h * 0.465, mv);
  const sp = assets.sprites;

  // deep pod backdrop
  const bg = ctx.createRadialGradient(cx, cy, R * 0.5, cx, cy, Math.max(w, h) * 0.9);
  bg.addColorStop(0, '#0e0c18'); bg.addColorStop(0.45, '#07060e'); bg.addColorStop(1, '#020204');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

  if (!gate && t >= 0.8) drawCorridor(ctx, view, assets, t, { x: cx, y: cy });

  const openA = gate ? 0 : easeInOutCubic(range(t, 1.62, 2.98));
  const frameFade = gate ? 1 : 1 - smooth(range(t, 2.82, 3.4));
  const rh = R * (0.02 + 1.62 * Math.pow(openA, 1.78));
  const bladesA = gate ? 0 : smooth(range(t, 1.92, 2.42));
  const holeTheta = 0.25 + openA * 0.55;
  const nHole = 10;

  // pod hull mask outside the porthole
  if (frameFade > 0.001) {
    ctx.save();
    ctx.globalAlpha = frameFade;
    ctx.beginPath();
    ctx.rect(-w, -h, w * 3, h * 3);
    ctx.arc(cx, cy, R + 4, 0, TAU);
    ctx.clip('evenodd');
    const fbg = ctx.createRadialGradient(cx, cy, R * 0.85, cx, cy, Math.max(w, h) * 0.82);
    fbg.addColorStop(0, '#17151f'); fbg.addColorStop(0.5, '#0b0a13'); fbg.addColorStop(1, '#030307');
    ctx.fillStyle = fbg; ctx.fillRect(-w, -h, w * 3, h * 3);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const r0 = R + 28, r1 = Math.max(w, h) * 1.05;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineWidth = i % 4 === 0 ? 2 : 1; ctx.strokeStyle = `rgba(124,118,158,${i % 4 === 0 ? 0.13 : 0.06})`; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(cx, cy, R + 42, 0, TAU); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(124,118,158,0.16)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R + 96, 0, TAU); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(124,118,158,0.08)'; ctx.stroke();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU + 0.05;
      const bx = cx + Math.cos(a) * (R + 60), by = cy + Math.sin(a) * (R + 60);
      ctx.beginPath(); ctx.arc(bx, by, 2.2, 0, TAU); ctx.fillStyle = 'rgba(96,88,116,0.5)'; ctx.fill();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // ---------------- porthole contents
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();

  // the ice veil thaws from opaque frost to the corridor coming into focus behind the glass
  const iceA = gate ? 1 : 1 - smooth(range(t, 0.7, 1.75));
  if (iceA > 0.01) {
    ctx.save(); ctx.globalAlpha = iceA;
    const gg = ctx.createRadialGradient(cx - R * 0.1, cy - R * 0.16, 0, cx, cy, R);
    gg.addColorStop(0, 'rgba(74,74,116,0.58)'); gg.addColorStop(0.55, 'rgba(18,18,36,0.88)'); gg.addColorStop(1, 'rgba(4,4,12,0.98)');
    ctx.fillStyle = gg; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.restore(); ctx.globalAlpha = 1;
  }

  const holeReal = openA > 0.001;
  ctx.save();
  if (holeReal) {
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    const hp = holePoly(cx, cy, rh, nHole, holeTheta);
    ctx.moveTo(hp[0][0], hp[0][1]);
    for (let i = 1; i < hp.length; i++) ctx.lineTo(hp[i][0], hp[i][1]);
    ctx.closePath();
    ctx.clip('evenodd');
  }

  // frosted glass base & frost
  const glassA = gate ? 1 : 1 - smooth(range(t, 1.85, 2.45));
  if (glassA > 0.01) {
    ctx.save(); ctx.globalAlpha = glassA;
    const frostBase = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    frostBase.addColorStop(0, 'rgba(148,158,204,0.16)'); frostBase.addColorStop(0.7, 'rgba(38,42,76,0.3)'); frostBase.addColorStop(1, 'rgba(10,10,26,0.52)');
    ctx.fillStyle = frostBase; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    const frostP = gate ? 1 : range(t, 0.03, 1.3);
    ctx.globalAlpha = clamp01(glassA * (gate ? 0.84 + 0.05 * Math.sin(clock * 1.1) : 0.94));
    if (gate) ctx.drawImage(assets.frostFull, cx - R, cy - R, R * 2, R * 2);
    else { growFrost(acc, assets, frostP); ctx.drawImage(acc.canvas, cx - R, cy - R, R * 2, R * 2); }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // etched pod markings on the glass
  if (gate || t < 1.5) {
    const ea = gate ? 1 : 1 - smooth(range(t, 0.0, 0.85));
    ctx.save();
    ctx.globalAlpha = ea * 0.5;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(224,226,248,0.62)';
    ctx.font = `300 ${Math.round(R * 0.5)}px "Cormorant Garamond Variable", serif`;
    ctx.fillText('07', cx, cy - R * 0.08);
    ctx.font = `500 ${Math.max(8, Math.round(R * 0.048))}px "JetBrains Mono Variable", monospace`;
    ctx.fillText('C R Y O   S T A S I S', cx, cy + R * 0.3);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // ice cracks, spreading from the first neural impulse
  if (!gate && t > 0.16 && t < 2.7) {
    const cp = range(t, 0.18, 1.62);
    const ca = 1 - smooth(range(t, 1.9, 2.5));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let pass = 0; pass < 2; pass++) {
      for (const s of assets.cracks) {
        if (s.birth / assets.crackMaxBirth > cp) continue;
        ctx.beginPath(); ctx.moveTo(cx + s.x1, cy + s.y1); ctx.lineTo(cx + s.x2, cy + s.y2);
        ctx.lineWidth = pass === 0 ? s.w * 4.4 : s.w;
        ctx.strokeStyle = pass === 0 ? `rgba(160,170,255,${0.1 * ca})` : `rgba(240,244,255,${(0.5 + 0.4 * s.hot) * ca})`;
        ctx.stroke();
      }
    }
    const hot = (1 - range(t, 0.2, 0.8)) * range(t, 0.15, 0.35);
    if (hot > 0.01) {
      ctx.globalAlpha = hot * 0.8;
      ctx.drawImage(sp.violet, cx - R * 0.5 + 0.06 * R, cy - R * 0.5 - 0.12 * R, R * 2.6, R * 2.6);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // heartbeat ripples
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const off of [0, 0.5]) {
    const ph = frac(clock * 0.55 + off);
    ctx.beginPath(); ctx.arc(cx, cy, R * (0.28 + 0.7 * ph), 0, TAU);
    ctx.lineWidth = 2 + 4 * (1 - ph);
    ctx.strokeStyle = `rgba(170,154,255,${(1 - ph) * 0.13})`;
    ctx.stroke();
  }
  ctx.restore();

  // glass rim highlight
  ctx.beginPath(); ctx.arc(cx, cy, R - 8, -2.72, -1.28);
  ctx.lineWidth = Math.max(1.5, R * 0.012); ctx.strokeStyle = 'rgba(228,222,246,0.22)'; ctx.stroke();

  ctx.restore(); // glass-minus-hole clip

  // mechanical cryo iris blades
  if (bladesA > 0.01) {
    ctx.save();
    ctx.globalAlpha = bladesA;
    ctx.translate(cx, cy);
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.clip();
    const blades = irisBlades(R * 1.02, rh, 10, -0.25 + openA * 0.72);
    for (let i = 0; i < blades.length; i++) {
      const b = blades[i];
      tracePoly(ctx, b.pts);
      const mx = (b.v0[0] + b.v1[0]) / 2, my = (b.v0[1] + b.v1[1]) / 2;
      const ml = Math.hypot(mx, my) || 0.0001;
      const lg = ctx.createLinearGradient(mx, my, (mx / ml) * R, (my / ml) * R);
      lg.addColorStop(0, `rgb(${Math.round(64 + 64 * openA)},${Math.round(62 + 58 * openA)},${Math.round(90 + 58 * openA)})`);
      lg.addColorStop(0.4, 'rgb(26,25,40)');
      lg.addColorStop(1, 'rgb(5,5,11)');
      ctx.fillStyle = lg; ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b.v0[0], b.v0[1]); ctx.lineTo(b.v1[0], b.v1[1]);
      ctx.lineWidth = Math.max(1.2, R * 0.006); ctx.strokeStyle = `rgba(224,214,250,${0.2 + 0.32 * openA})`; ctx.stroke();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // glowing aperture rim
  if (!gate && openA > 0.002 && rh < R * 1.16) {
    const pts = holePoly(cx, cy, rh, nHole, holeTheta);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.lineWidth = 3; ctx.strokeStyle = `rgba(220,216,255,${0.42 + 0.3 * openA})`;
    ctx.shadowColor = 'rgba(160,150,255,0.9)'; ctx.shadowBlur = 14; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.restore();
  }

  ctx.restore(); // porthole clip

  // ---------------- porthole rim & hull hardware
  if (frameFade > 0.01) {
    ctx.save();
    ctx.globalAlpha = frameFade;
    ctx.beginPath(); ctx.arc(cx, cy, R + 13, 0, TAU); ctx.lineWidth = 22; ctx.strokeStyle = '#14121d'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R + 13, -2.8, -1.15); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(202,190,230,0.4)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R + 2, 0, TAU); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(160,148,192,0.35)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R + 25, 0, TAU); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(126,118,158,0.35)'; ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * (R + 22), cy + Math.sin(a) * (R + 22));
      ctx.rotate(a);
      roundRectPath(ctx, -16, -11, 32, 22, 5);
      ctx.fillStyle = '#191724'; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(150,138,180,0.4)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, TAU); ctx.fillStyle = 'rgba(204,192,232,0.55)'; ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU;
      const r0 = R + 30, r1 = i % 6 === 0 ? R + 42 : R + 35;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineWidth = i % 6 === 0 ? 1.6 : 1; ctx.strokeStyle = `rgba(178,166,210,${i % 6 === 0 ? 0.35 : 0.18})`; ctx.stroke();
    }
    arcText(ctx, 'CRYO STASIS UNIT  ·  POD 07  ·  UAS-2177', cx, cy, R + 56, -Math.PI / 2, Math.max(8, R * 0.035), 1.8, 'rgba(198,190,224,0.5)');
    // warm practical LEDs on the pod rim (violet-blue glow + amber points)
    for (const la of [0.55, 2.4, 4.2]) {
      const lx = cx + Math.cos(la) * (R + 13), ly = cy + Math.sin(la) * (R + 13);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5 + 0.28 * Math.sin(clock * 2 + la);
      const ls = Math.max(12, R * 0.12);
      ctx.drawImage(sp.amber, lx - ls, ly - ls, ls * 2, ls * 2);
      ctx.restore();
      ctx.beginPath(); ctx.arc(lx, ly, Math.max(1.8, R * 0.012), 0, TAU); ctx.fillStyle = 'rgba(255,206,150,0.95)'; ctx.fill();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/* ---------------------------------------------------------------- frame dispatcher */
function renderScene(ctx: CanvasRenderingContext2D, view: View, assets: SceneAssets, acc: FrostAcc, t: number, gate: boolean, clock: number) {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, view.w, view.h);
  if (gate) {
    drawCryo(ctx, view, assets, acc, 0, true, clock);
  } else if (t < 3.42) {
    drawCryo(ctx, view, assets, acc, t, false, clock);
  } else {
    drawCorridor(ctx, view, assets, t);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/* ---------------------------------------------------------------- viewport defrost & main-drive overlays */
function drawThaw(ctx: CanvasRenderingContext2D, view: View, assets: SceneAssets, t: number) {
  const { w, h } = view;
  const sp = assets.sprites;
  const cx = w * 0.5, cy = h * 0.42;
  const veilA = smooth(range(t, 11.88, 12.32));
  if (veilA <= 0.001) return;
  const wireYs = [0.14, 0.205, 0.27, 0.335, 0.4, 0.465, 0.53, 0.595, 0.66].map((f) => h * f);
  const dp = smooth(range(t, 12.5, 14.22));
  ctx.save();
  ctx.globalAlpha = veilA;
  ctx.drawImage(assets.thaw, 0, 0, w, h);
  ctx.globalAlpha = 1;
  // melt: heated filament bands clear first, then the centre-out bloom and final dissolve
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < wireYs.length; i++) {
    const q = smooth(range(t, 12.5 + i * 0.035, 13.5 + i * 0.035));
    if (q <= 0.002) continue;
    const hh = q * h * 0.062;
    const lg = ctx.createLinearGradient(0, wireYs[i] - hh, 0, wireYs[i] + hh);
    lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(0.32, `rgba(0,0,0,${0.9 * q})`); lg.addColorStop(0.68, `rgba(0,0,0,${0.9 * q})`); lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg; ctx.fillRect(0, wireYs[i] - hh, w, hh * 2);
    // irregular melt droplets along the filament so the front is not a straight blind edge
    ctx.fillStyle = `rgba(0,0,0,${0.9 * q})`;
    for (let j = 0; j < 6; j++) {
      const bx = frac(hash01(i * 7.1 + j * 3.7) + 0.07 * i) * w;
      const by = wireYs[i] + Math.sin(t * 0.9 + j * 2.1 + i) * hh * 0.45;
      const br = hh * (0.55 + 0.45 * hash01(i * 2.3 + j));
      ctx.beginPath(); ctx.ellipse(bx, by, br * 1.6, br, 0, 0, TAU); ctx.fill();
    }
  }
  const rr = (0.12 + 0.95 * dp) * Math.hypot(w, h) * 0.6;
  const mg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr);
  mg.addColorStop(0, `rgba(0,0,0,${0.96 * dp})`); mg.addColorStop(0.6, `rgba(0,0,0,${0.86 * dp})`); mg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mg; ctx.fillRect(0, 0, w, h);
  const fin = smooth(range(t, 13.7, 14.3));
  if (fin > 0) { ctx.fillStyle = `rgba(0,0,0,${fin})`; ctx.fillRect(0, 0, w, h); }
  ctx.globalCompositeOperation = 'source-over';

  // warm heater filaments visible through the frost
  const wireA = smooth(range(t, 12.42, 12.72)) * (1 - smooth(range(t, 13.85, 14.45)));
  if (wireA > 0.01) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < wireYs.length; i++) {
      const yy = wireYs[i];
      const fl = 0.72 + 0.28 * Math.sin(t * 7.5 + i * 1.9);
      const lg = ctx.createLinearGradient(0, 0, w, 0);
      lg.addColorStop(0, 'rgba(255,170,100,0)');
      lg.addColorStop(0.12, `rgba(255,186,116,${0.42 * wireA * fl})`);
      lg.addColorStop(0.5, `rgba(255,214,160,${0.62 * wireA * fl})`);
      lg.addColorStop(0.88, `rgba(255,186,116,${0.42 * wireA * fl})`);
      lg.addColorStop(1, 'rgba(255,170,100,0)');
      ctx.strokeStyle = lg; ctx.lineWidth = 1.25;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(w, yy); ctx.stroke();
      ctx.strokeStyle = `rgba(255,170,100,${0.055 * wireA})`; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(w * 0.06, yy); ctx.lineTo(w * 0.94, yy); ctx.stroke();
    }
    ctx.restore();
  }
  // sliding water beads + ice glitter while the pane clears
  const dropA = smooth(range(t, 13.0, 13.5)) * (1 - smooth(range(t, 14.0, 14.75)));
  if (dropA > 0.01) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 26; i++) {
      const bx = (0.06 + hash01(i * 6.31 + 1.1) * 0.88) * w;
      const sp0 = 0.05 + hash01(i * 2.17 + 0.4) * 0.11;
      const by = h * (0.1 + hash01(i * 3.71) * 0.45) + Math.max(0, t - 13.0) * sp0 * h;
      if (by > h * 0.74) continue;
      const r = 1.2 + hash01(i * 4.13) * 1.8;
      ctx.globalAlpha = dropA * (0.35 + 0.4 * hash01(i * 8.2));
      ctx.fillStyle = 'rgba(222,232,255,0.9)';
      ctx.beginPath(); ctx.ellipse(bx, by, r, r * 1.5, 0, 0, TAU); ctx.fill();
      const tg = ctx.createLinearGradient(0, by - r * 7, 0, by);
      tg.addColorStop(0, 'rgba(200,220,255,0)'); tg.addColorStop(1, 'rgba(200,220,255,0.35)');
      ctx.strokeStyle = tg; ctx.lineWidth = r * 0.9;
      ctx.beginPath(); ctx.moveTo(bx, by - r * 7); ctx.lineTo(bx, by); ctx.stroke();
    }
    for (let i = 0; i < 36; i++) {
      const a = hash01(i * 3.1) * TAU, rr2 = (0.3 + hash01(i * 7.9) * 0.42) * Math.hypot(w, h) * (0.35 + 0.6 * dp);
      const px = cx + Math.cos(a) * rr2, py = cy + Math.sin(a) * rr2 * 0.85;
      const tw = 0.5 + 0.5 * Math.sin(t * 10 + i * 2.2);
      ctx.globalAlpha = dropA * tw * 0.5;
      ctx.drawImage(sp.white, px - 3, py - 3, 6, 6);
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawFx(ctx: CanvasRenderingContext2D, view: View, assets: SceneAssets, t: number) {
  const { w, h } = view;
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (t >= 11.88 && t < 15.1) drawThaw(ctx, view, assets, t);
  if (t < 15.75) return;
  const sp = assets.sprites;
  const cx = w * 0.5, cy = h * 0.43;
  const tail = 1 - smooth(range(t, 20.0, 20.5));

  // main-drive spool: warm engine glow rising from below the console
  const spool = smooth(range(t, 15.95, 17.08));
  if (spool > 0.01) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const base = (0.05 + 0.2 * spool) * tail;
    const rg = ctx.createRadialGradient(cx, h * 0.93, 0, cx, h * 0.93, w * 0.58);
    rg.addColorStop(0, `rgba(255,176,108,${base})`);
    rg.addColorStop(0.42, `rgba(220,130,78,${base * 0.55})`);
    rg.addColorStop(1, 'rgba(180,90,50,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // acceleration streaks — the ship is under way, nothing is left behind but starlight
  const streak = smooth(range(t, 16.86, 17.7)) * (1 - smooth(range(t, 19.7, 20.45)));
  if (streak > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    const maxR = Math.hypot(w, h) * 0.62;
    for (let i = 0; i < 96; i++) {
      const a = hash01(i * 3.17 + 0.5) * TAU;
      const ph = frac(t * (0.65 + hash01(i * 7.3) * 0.9) + hash01(i * 1.91));
      const r0 = (0.27 + ph * 0.95) * maxR;
      const len = (0.05 + 0.22 * ph) * maxR * (0.5 + hash01(i * 5.55) * 0.6);
      const al = streak * (1 - ph) * 0.17;
      if (al < 0.004) continue;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.82);
      ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len) * 0.82);
      ctx.lineWidth = 0.7 + 1.6 * hash01(i * 2.7);
      ctx.strokeStyle = i % 5 === 0 ? `rgba(255,214,166,${al})` : `rgba(206,216,250,${al})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  // ignition flare + anamorphic streak
  const fl = smooth(range(t, 16.96, 17.04)) * (1 - smooth(range(t, 17.08, 17.62)));
  if (fl > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fl * 0.82;
    const fs = Math.min(w, h);
    ctx.drawImage(sp.warm, cx - fs, cy - fs * 0.8, fs * 2, fs * 1.6);
    ctx.globalAlpha = 1;
    const sg = ctx.createLinearGradient(cx - w * 0.45, 0, cx + w * 0.45, 0);
    sg.addColorStop(0, 'rgba(255,190,120,0)');
    sg.addColorStop(0.5, `rgba(255,228,188,${0.6 * fl})`);
    sg.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(cx - w * 0.45, cy - 1.6, w * 0.9, 3.2);
    ctx.restore();
  }
  const sr = t - 17.02;
  if (sr > 0 && sr < 1.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.pow(1 - sr / 1.05, 2) * 0.34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, sr * Math.max(w, h) * 0.82, sr * Math.max(w, h) * 0.55, 0, 0, TAU);
    ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(255,224,186,0.9)'; ctx.stroke();
    ctx.restore();
  }

  // sustained engine glow under the console
  const eg = smooth(range(t, 17.05, 17.6)) * tail;
  if (eg > 0.01) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const rg = ctx.createRadialGradient(cx, h * 0.88, 0, cx, h * 0.88, w * 0.55);
    rg.addColorStop(0, `rgba(255,190,120,${0.22 * eg})`);
    rg.addColorStop(0.5, `rgba(255,145,80,${0.08 * eg})`);
    rg.addColorStop(1, 'rgba(255,145,80,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

/* ---------------------------------------------------------------- React component */
const STAGE_STATUS: Record<Stage, string> = {
  cryo: '低温苏醒：神经链路重连',
  corridor: '零重力穿行：脊柱通道',
  bulkhead: '舰桥通道：内部气密门权限校验',
  bridge: '舰桥：舷窗除霜 · 主视野开启',
  ignition: '主引擎点火：自航保持解除 · 手操接管',
};

function stageForTime(t: number): Stage {
  if (t < T.corridor) return 'cryo';
  if (t < T.bulkhead) return 'corridor';
  if (t < T.bridge) return 'bulkhead';
  if (t < T.ignition) return 'bridge';
  return 'ignition';
}

const ST_ROWS: [string, string, string][] = [
  ['MAIN BUS', '主电源', 'ONLINE'],
  ['LIFE SUPPORT', '环控生保', 'ONLINE'],
  ['INERTIAL DAMP', '惯性阻尼', 'ONLINE'],
  ['OPTICAL ARRAY', '光学阵列', 'READY'],
  ['HUD MATRIX', '显示矩阵', 'ONLINE'],
  ['MAIN DRIVE', '主引擎', 'STANDBY'],
];
const ST_TIMES = [13.52, 13.74, 13.96, 14.18, 14.4, 14.62];

export default function Awakening({ onComplete }: { onComplete: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const R = useRef<Record<string, HTMLElement | null>>({});
  const bind = useCallback((key: string) => (el: HTMLElement | null) => { R.current[key] = el; }, []);

  const [screen, setScreen] = useState<'gate' | 'run'>('gate');
  const [stage, setStage] = useState<Stage>('cryo');
  const [statusMsg, setStatusMsg] = useState('低温休眠界面。按回车或点击唤醒开始；随时按 Esc 跳过开场。');

  const startedRef = useRef(false);
  const doneRef = useRef(false);
  const tRef = useRef(0);
  const lastRef = useRef(0);
  const stageRef = useRef<Stage>('cryo');
  const onCompleteRef = useRef(onComplete);
  const audioRef = useRef<AwakeningAudio | null>(null);
  const timersRef = useRef<number[]>([]);
  const viewRef = useRef<View>({ w: 1440, h: 900, dpr: 1 });
  const assetsRef = useRef<SceneAssets | null>(null);
  const accRef = useRef<FrostAcc | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const fxCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const debugRef = useRef({ fps: 0, t: 0, stage: 'cryo', screen: 'gate', audio: false, paused: false, seek: null as number | null });
  const disposedRef = useRef(false);

  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  // ---------------- sizing / assets (before first paint to avoid a flash)
  const setupSize = useCallback(() => {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(480, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    const view = { w, h, dpr };
    viewRef.current = view;
    const c = canvasRef.current;
    if (c) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const fc = fxCanvasRef.current;
    if (fc) { fc.width = Math.round(w * dpr); fc.height = Math.round(h * dpr); }
    ctxRef.current = c ? c.getContext('2d') : null;
    fxCtxRef.current = fc ? fc.getContext('2d') : null;
    const assets = createAssets(w, h, dpr);
    assetsRef.current = assets;
    accRef.current = createFrostAcc(dpr, podRadius(w, h));
  }, []);

  useLayoutEffect(() => {
    setupSize();
    const view = viewRef.current;
    const ctx = ctxRef.current;
    if (ctx && assetsRef.current && accRef.current) {
      renderScene(ctx, view, assetsRef.current, accRef.current, 0, true, performance.now() / 1000);
    }
  }, [setupSize]);

  // ---------------- wake / skip
  const handleWake = useCallback(() => {
    if (startedRef.current || doneRef.current) return;
    startedRef.current = true;
    const now = performance.now();
    lastRef.current = now;
    tRef.current = 0;
    const acc = accRef.current;
    if (acc?.ctx) {
      const c = acc.ctx;
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, acc.canvas.width, acc.canvas.height); c.restore();
    }
    if (acc) acc.drawn = 0;
    try {
      const audio = new AwakeningAudio();
      audioRef.current = audio;
      audio.start();
    } catch { audioRef.current = null; }
    setScreen('run');
    setStage('cryo');
    stageRef.current = 'cryo';
    setStatusMsg(STAGE_STATUS.cryo);
    rootRef.current?.style.setProperty('--aw-end', '1');
    try { (document.activeElement as HTMLElement | null)?.blur(); } catch { /* ignore */ }
  }, []);

  const handleSkip = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    try { audioRef.current?.stop(0.18); } catch { /* ignore */ }
    rootRef.current?.classList.add('is-closing');
    const id = window.setTimeout(() => { onCompleteRef.current(); }, 270);
    timersRef.current.push(id);
  }, []);

  // ---------------- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        handleSkip();
        return;
      }
      if (!startedRef.current && (e.key === 'Enter' || e.key === ' ')) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A' || target.tagName === 'INPUT')) return;
        e.preventDefault();
        handleWake();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [handleSkip, handleWake]);

  // ---------------- main loop
  useEffect(() => {
    disposedRef.current = false;
    const debug = debugRef.current;
    (window as unknown as { __awakenDebug?: typeof debug }).__awakenDebug = debug;
    const onResize = () => { setupSize(); };
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);

    let raf = 0;
    let lastFrame = performance.now();
    let fpsT = lastFrame;
    let frames = 0;

    const style = (key: string, prop: string, val: string) => { const n = R.current[key]; if (n) n.style.setProperty(prop, val); };
    const setTxt = (key: string, val: string) => { const n = R.current[key]; if (n && n.textContent !== val) n.textContent = val; };
    const setOp = (key: string, val: number) => { const n = R.current[key]; if (n) n.style.opacity = val.toFixed(3); };

    const applyFrame = (t: number, gate: boolean) => {
      const g = R.current;
      if (gate) {
        setOp('flash', 0); setOp('flashWarm', 0);
        style('scene', 'opacity', '1');
        style('veil', 'opacity', '1');
        return;
      }
      // ---------- scene → bridge transition
      style('scene', 'opacity', (1 - smooth(range(t, 11.86, 12.3))).toFixed(3));
      style('veil', 'opacity', t < 11.9 ? '1' : '0');
      setOp('flash', smooth(range(t, 11.82, 12.05)) * (1 - smooth(range(t, 12.06, 12.72))));
      setOp('flashWarm', 0.92 * smooth(range(t, 16.97, 17.04)) * (1 - smooth(range(t, 17.06, 17.68))));
      setOp('dim', t < 11.9 ? 0.82 : 0.82 * (1 - smooth(range(t, 12.3, 14.3))));
      setOp('wash', clamp01(smooth(range(t, 13.85, 14.55)) * (1 - smooth(range(t, 15.25, 15.85))) * (0.74 + 0.26 * Math.sin(t * 5.1))) * 0.9);
      const dp = smooth(range(t, 12.5, 14.22));
      setOp('defrost', smooth(range(t, 12.3, 12.75)) * (1 - smooth(range(t, 14.05, 14.45))));
      setTxt('defrostPct', String(Math.round(dp * 100)));
      style('defrostBar', 'transform', `scaleX(${dp.toFixed(3)})`);
      setOp('handoverHud', smooth(range(t, 16.28, 16.62)) * (1 - smooth(range(t, 17.2, 17.6))));

      // ---------- vitals
      const rise = smooth(range(t, 0.2, 3.3));
      setTxt('hr', String(Math.round(lerp(31, 68, rise))));
      setTxt('spo2', String(Math.round(lerp(92, 98, rise))));
      setTxt('core', lerp(-1.8, 36.6, rise).toFixed(1).replace('-', '−'));
      const syn = Math.round(100 * smooth(range(t, 0.2, 3.1)));
      setTxt('sync', String(syn).padStart(2, '0'));
      style('barHr', 'transform', `scaleX(${(0.14 + 0.86 * rise).toFixed(3)})`);
      style('barCore', 'transform', `scaleX(${(0.08 + 0.92 * rise).toFixed(3)})`);
      style('barSync', 'transform', `scaleX(${(0.02 + 0.98 * smooth(range(t, 0.2, 3.1))).toFixed(3)})`);
      setTxt('capCryo', t < 2.5 ? '神 经 链 路 重 连' : '舱 盖 解 锁');

      // ---------- corridor
      const cam = corridorCam(t);
      setTxt('dist', Math.max(0, CORR_D - cam.z).toFixed(1));
      style('cprog', 'transform', `scaleX(${clamp01(cam.z / 22.75).toFixed(3)})`);

      // ---------- bulkhead
      const ds = doorState(t);
      setTxt('bKey', t < 8.6 ? '待验证' : t < 9.48 ? '验证中' : '通过');
      let locked = 0;
      for (let i = 0; i < 6; i++) if (t >= 9.58 + i * 0.165 + 0.16) locked++;
      setTxt('bLock', `${locked} / 6`);
      setTxt('bIris', `${Math.round(ds.open * 100)}%`);
      setTxt('bPress', t < 10.35 ? '0.00 atm' : '已平衡');
      style('bProg', 'transform', `scaleX(${ds.open.toFixed(3)})`);
      setTxt('capBulk', t < 10.4 ? '权 限 验 证' : '舱 门 开 启');

      // ---------- bridge self-test
      for (let i = 0; i < ST_ROWS.length; i++) {
        const e = g[`st${i}`];
        if (e) {
          const a = smooth(range(t, ST_TIMES[i], ST_TIMES[i] + 0.22));
          e.style.opacity = a.toFixed(3);
          e.style.transform = `translateY(${((1 - a) * 5).toFixed(2)}px)`;
        }
      }

      if (g.stNote) g.stNote.style.opacity = smooth(range(t, 14.95, 15.4)).toFixed(3);

      // ---------- ignition
      const spool = smooth(range(t, 15.95, 17.08));
      setTxt('spoolPct', String(Math.round(spool * 100)));
      style('spoolBar', 'transform', `scaleX(${spool.toFixed(3)})`);
      const navReleased = t >= 16.26, handover = t >= 16.92;
      setTxt('navHold', navReleased ? '已解除' : '保持');
      setTxt('handover', handover ? '已接管' : '待接管');
      for (const [k, r] of [['navHold', navReleased], ['handover', handover]] as const) {
        const e = g[k]; if (e) e.style.color = r ? 'rgba(255,206,150,0.96)' : '';
      }
      const ignFade = 1 - smooth(range(t, 16.98, 17.36));
      if (g.capIgn) g.capIgn.style.opacity = t < 16.98 ? '' : String(ignFade);
      if (g.panelIgn) g.panelIgn.style.opacity = t < 16.98 ? '' : String(ignFade);

      // ---------- title card
      const tin = (delay: number, dur: number) => smooth(range(t, T.titleAt + delay, T.titleAt + delay + dur));
      const tout = 1 - smooth(range(t, T.titleOut, T.titleOut + 0.55));
      const eK = tin(0, 0.5), eM = tin(0.12, 0.72), eC = tin(0.42, 0.62), eS = tin(0.72, 0.6);
      const put = (key: string, a: number, y: number) => { const n = g[key]; if (!n) return; n.style.opacity = (a * tout).toFixed(3); n.style.transform = `translate3d(0,${y.toFixed(2)}px,0)`; };
      put('tKick', eK, (1 - eK) * 10);
      put('tCn', eC, (1 - eC) * 14);
      put('tSub', eS, (1 - eS) * 10);
      if (g.tMain) {
        g.tMain.style.opacity = (eM * tout).toFixed(3);
        g.tMain.style.transform = `translate3d(0,${((1 - eM) * 20).toFixed(2)}px,0)`;
        const ls = lerp(0.36, 0.24, eM);
        g.tMain.style.letterSpacing = `${ls.toFixed(4)}em`;
        g.tMain.style.marginRight = `-${ls.toFixed(4)}em`;
      }
      for (const k of ['tRule', 'tRule2'] as const) {
        const n = g[k]; if (n) { n.style.opacity = (0.85 * tout).toFixed(3); n.style.transform = `scaleX(${eM.toFixed(3)})`; }
      }

      // ---------- chrome, footer, end fade
      if (g.chrome) g.chrome.style.opacity = (1 - 0.72 * smooth(range(t, 17.15, 17.75))).toFixed(3);
      setTxt('sysStatus', t < T.corridor ? 'CRYO STASIS' : t < T.bulkhead ? 'ZERO-G / SPINE' : t < T.bridge ? 'BRIDGE ACCESS' : t < T.ignition ? 'BRIDGE DECK' : 'MAIN DRIVE');
      const tt = Math.max(0, t);
      setTxt('tc', `T+${String(Math.floor(tt / 60)).padStart(2, '0')}:${String(Math.floor(tt % 60)).padStart(2, '0')}.${Math.floor((tt % 1) * 10)}`);
      rootRef.current?.style.setProperty('--aw-end', (1 - smooth(range(t, 19.95, 20.5))).toFixed(3));
    };

    const loop = (now: number) => {
      if (disposedRef.current) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.06, Math.max(0, (now - lastFrame) / 1000));
      lastFrame = now;
      frames++;
      if (now - fpsT >= 500) { debug.fps = Math.round((frames * 1000) / (now - fpsT)); frames = 0; fpsT = now; }
      const clock = now / 1000;
      const gate = !startedRef.current;
      if (!gate && !doneRef.current && !debug.paused) tRef.current = Math.min(T.end + 0.2, tRef.current + dt);
      if (typeof debug.seek === 'number') { tRef.current = debug.seek; debug.seek = null; }
      const t = tRef.current;
      const view = viewRef.current;
      const assets = assetsRef.current;
      const acc = accRef.current;
      const ctx = ctxRef.current;
      const fctx = fxCtxRef.current;
      if (ctx && assets && acc) renderScene(ctx, view, assets, acc, t, gate, clock);
      if (fctx && assets) drawFx(fctx, view, assets, gate ? 0 : t);
      applyFrame(t, gate);
      debug.t = gate ? 0 : t;
      debug.screen = gate ? 'gate' : 'run';
      debug.audio = !!audioRef.current?.active;
      if (!gate && !doneRef.current) {
        const st = stageForTime(t);
        if (st !== stageRef.current) {
          stageRef.current = st;
          setStage(st);
          setStatusMsg(STAGE_STATUS[st]);
          debug.stage = st;
        }
        if (t >= T.end) {
          doneRef.current = true;
          try { audioRef.current?.stop(0.12); } catch { /* ignore */ }
          onCompleteRef.current();
        }
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      disposedRef.current = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
      try { audioRef.current?.dispose(); } catch { /* ignore */ }
      audioRef.current = null;
      try { delete (window as unknown as { __awakenDebug?: unknown }).__awakenDebug; } catch { /* ignore */ }
    };
  }, [setupSize]);

  const meta = STAGE_META[stage];

  return (
    <div ref={rootRef} className="awaken" data-screen={screen} data-stage={stage} role="dialog" aria-modal="true" aria-label="深空旅者开场：低温苏醒、零重力穿行、舰桥通道、舷窗除霜与主引擎点火">
      <div ref={bind('veil')} className="awaken__veil" aria-hidden="true" />

      {/* bridge reveal: cold electrochromic tint + warm lamp wash live under the scene canvas;
          the fx canvas paints the frosted viewport glass over the real cockpit + starfield */}
      <div className="awaken__bridge" aria-hidden="true">
        <div ref={bind('dim')} className="awaken__bridge-dim" />
        <div ref={bind('wash')} className="awaken__bridge-wash" />
      </div>
      <canvas ref={(el) => { canvasRef.current = el; R.current.scene = el; }} className="awaken__scene" aria-hidden="true" />
      <canvas ref={fxCanvasRef} className="awaken__fx" aria-hidden="true" />
      <div ref={bind('flash')} className="awaken__flash" aria-hidden="true" />
      <div ref={bind('flashWarm')} className="awaken__flash awaken__flash--warm" aria-hidden="true" />
      <div className="awaken__vignette" aria-hidden="true" />
      <div className="awaken__grain" aria-hidden="true" />
      <div className="awaken__scan" aria-hidden="true" />

      {/* ---------------- running chrome ---------------- */}
      <div ref={bind('chrome')} className="awaken__chrome" aria-hidden="true">
        <header className="awaken__top">
          <div className="awaken__brand">
            <span className="awaken__brand-mark">◇</span>
            <span className="awaken__brand-zh">深空旅者</span>
            <span className="awaken__brand-en">Deep Space Voyager</span>
            <span className="awaken__brand-no">UAS-2177</span>
          </div>
          <div className="awaken__rail">
            <span className="awaken__rail-mark" aria-hidden="true" />
            <i>{meta.zh}</i><em>{meta.en}</em>
          </div>
        </header>
        <div className="awaken__frame" aria-hidden="true"><span /><span /><span /><span /></div>
        <div className="awaken__reticle" aria-hidden="true"><i /><i /></div>

        <div ref={bind('defrost')} className="awaken__defrost" aria-hidden="true" style={{ opacity: 0 }}>
          <span className="awaken__defrost-k">VIEWPORT DEFROST</span>
          <span className="awaken__defrost-zh">舷窗电热除霜</span>
          <span className="awaken__defrost-track"><i ref={bind('defrostBar')} /></span>
          <span className="awaken__defrost-pct"><b ref={bind('defrostPct')}>0</b>%</span>
        </div>
        <div ref={bind('handoverHud')} className="awaken__handover" aria-hidden="true" style={{ opacity: 0 }}>
          <span className="awaken__handover-a"><i /> AUTO-NAV HOLD RELEASED</span>
          <span className="awaken__handover-b">HANDOVER TO PILOT · 手操接管</span>
        </div>

        {/* captions */}
        <section className="awaken__caption" data-for="cryo">
          <span className="awaken__kicker">低温苏醒 <i>CRYO STASIS</i></span>
          <h2 ref={bind('capCryo')} className="awaken__cap-title">神 经 链 路 重 连</h2>
          <p className="awaken__cap-sub">NEURAL LINK RESTORING — POD 07</p>
        </section>
        <section className="awaken__caption" data-for="corridor">
          <span className="awaken__kicker">零重力穿行 <i>ZERO-G TRAVERSE</i></span>
          <h2 className="awaken__cap-title">穿 过 沉 睡 的 巨 舰</h2>
          <p className="awaken__cap-sub">SPINE CORRIDOR 02 → BRIDGE ACCESS</p>
        </section>
        <section className="awaken__caption" data-for="bulkhead">
          <span className="awaken__kicker">舰桥通道 <i>BRIDGE ACCESS</i></span>
          <h2 ref={bind('capBulk')} className="awaken__cap-title">权 限 验 证</h2>
          <p className="awaken__cap-sub">INNER PRESSURE SEAL — COMMAND HANDSHAKE REQUIRED</p>
        </section>
        <section className="awaken__caption" data-for="bridge">
          <span className="awaken__kicker">舰桥 <i>BRIDGE DECK</i></span>
          <h2 className="awaken__cap-title">舰 桥</h2>
          <p className="awaken__cap-sub">MAIN VIEWPORT · THERMAL DEFROST → COMMANDER ON DECK</p>
        </section>
        <section ref={bind('capIgn')} className="awaken__caption" data-for="ignition">
          <span className="awaken__kicker">主引擎点火 <i>MAIN DRIVE</i></span>
          <h2 className="awaken__cap-title">点 火</h2>
          <p className="awaken__cap-sub">AUTO-NAV HOLD RELEASED → HANDOVER TO PILOT</p>
        </section>

        {/* side read-outs */}
        <aside className="awaken__panel" data-for="cryo">
          <div className="awaken__panel-head"><span>VITALS</span><span>生命体征</span></div>
          <svg className="awaken__ecg" viewBox="0 0 240 40" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 24 H52 l6 -3 5 3 H90 l5 -16 7 30 6 -22 5 8 H148 l8 -5 6 5 H240" />
          </svg>
          <div className="awaken__vrow"><span>HEART RATE</span><span className="awaken__vnum"><b ref={bind('hr')}>31</b><i>BPM</i></span></div>
          <div className="awaken__bar"><i ref={bind('barHr')} /></div>
          <div className="awaken__vrow"><span>SPO₂ / 血氧</span><span className="awaken__vnum"><b ref={bind('spo2')}>92</b><i>%</i></span></div>
          <div className="awaken__vrow"><span>CORE TEMP / 体温</span><span className="awaken__vnum"><b ref={bind('core')}>−1.8</b><i>°C</i></span></div>
          <div className="awaken__bar"><i ref={bind('barCore')} /></div>
          <div className="awaken__vrow"><span>NEURAL SYNC / 神经同步</span><span className="awaken__vnum"><b ref={bind('sync')}>00</b><i>%</i></span></div>
          <div className="awaken__bar"><i ref={bind('barSync')} /></div>
          <div className="awaken__panel-note"><span className="awaken__pulse-dot" /> 神经链路重连中 · 请保持静止</div>
        </aside>
        <aside className="awaken__panel" data-for="corridor">
          <div className="awaken__panel-head"><span>PASSAGE</span><span>脊柱通道</span></div>
          <div className="awaken__vrow"><span>DESTINATION</span><span className="awaken__vnum"><b>烛龙</b><i>ZHULONG</i></span></div>
          <div className="awaken__vrow"><span>FLIGHT</span><span className="awaken__vnum"><b>0417</b><i>4TH VOYAGE</i></span></div>
          <div className="awaken__vrow"><span>TO BRIDGE</span><span className="awaken__vnum"><b ref={bind('dist')}>27.0</b><i>m</i></span></div>
          <div className="awaken__vrow"><span>GRAVITY</span><span className="awaken__vnum"><b>0.00</b><i>g</i></span></div>
          <div className="awaken__bar"><i ref={bind('cprog')} /></div>
          <div className="awaken__panel-note"><span className="awaken__pulse-dot" /> 航向锁定 · 织环 VESPER · 5.64 kly</div>
        </aside>
        <aside className="awaken__panel" data-for="bulkhead">
          <div className="awaken__panel-head"><span>BRIDGE ACCESS</span><span>内部气密门</span></div>
          <div className="awaken__vrow"><span>COMMAND KEY / 舰长密钥</span><span className="awaken__vnum"><b ref={bind('bKey')}>待验证</b></span></div>
          <div className="awaken__vrow"><span>HATCH DOGS / 闩锁</span><span className="awaken__vnum"><b ref={bind('bLock')}>0 / 6</b></span></div>
          <div className="awaken__vrow"><span>IRIS SEAL / 虹膜密封</span><span className="awaken__vnum"><b ref={bind('bIris')}>0%</b></span></div>
          <div className="awaken__vrow"><span>ΔPRESSURE / 压差</span><span className="awaken__vnum"><b ref={bind('bPress')}>0.00 atm</b></span></div>
          <div className="awaken__bar"><i ref={bind('bProg')} /></div>
          <div className="awaken__panel-note"><span className="awaken__pulse-dot" /> 权限：舰长 · CREW 01 · 已认证</div>
        </aside>
        <aside className="awaken__panel awaken__panel--selftest" data-for="bridge">
          <div className="awaken__panel-head"><span>BOOT SEQUENCE</span><span>开机自检</span></div>
          {ST_ROWS.map((row, i) => (
            <div key={row[0]} ref={bind(`st${i}`)} className="awaken__strow" style={{ opacity: 0 }}>
              <span className="awaken__stdot" />
              <span className="awaken__stk">{row[0]} <i>{row[1]}</i></span>
              <b>{row[2]}</b>
            </div>
          ))}
          <div ref={bind('stNote')} className="awaken__panel-note" style={{ opacity: 0 }}><span className="awaken__pulse-dot" /> 舷窗除霜完成 · 舱灯与显示矩阵上线</div>
        </aside>
        <aside ref={bind('panelIgn')} className="awaken__panel" data-for="ignition">
          <div className="awaken__panel-head"><span>MAIN DRIVE SEQ</span><span>点火序列</span></div>
          <div className="awaken__vrow"><span>MAIN DRIVE SPOOL / 主引擎升压</span><span className="awaken__vnum"><b><span ref={bind('spoolPct')}>0</span>%</b></span></div>
          <div className="awaken__bar awaken__bar--amber"><i ref={bind('spoolBar')} /></div>
          <div className="awaken__vrow"><span>AUTO-NAV HOLD / 自动导航保持</span><span className="awaken__vnum"><b ref={bind('navHold')}>保持</b></span></div>
          <div className="awaken__vrow"><span>HANDOVER TO PILOT / 手操接管</span><span className="awaken__vnum"><b ref={bind('handover')}>待接管</b></span></div>
          <div className="awaken__vrow"><span>HEADING / 航向</span><span className="awaken__vnum"><b>烛龙 · 锁定</b></span></div>
          <div className="awaken__panel-note"><span className="awaken__pulse-dot" /> 主引擎预热 · 航向 烛龙 ZHULONG</div>
        </aside>

        <footer className="awaken__bottom">
          <span className="awaken__sys"><span className="awaken__sys-dot" /><span ref={bind('sysStatus')}>CRYO STASIS</span></span>
          <span className="awaken__foot-mid">UAS-2177 · 第四航次 · 烛龙 ZHULONG</span>
          <span className="awaken__tc" ref={bind('tc')}>T+00:00.0</span>
        </footer>
      </div>

      {/* ---------------- ending title card ---------------- */}
      <div className="awaken__title" aria-hidden="true">
        <span ref={bind('tRule')} className="awaken__title-rule" />
        <span ref={bind('tKick')} className="awaken__title-kicker">UAS-2177 · 第四航次 · 烛龙星系</span>
        <h2 ref={bind('tMain')} className="awaken__title-main">DEEP SPACE VOYAGER</h2>
        <div ref={bind('tCn')} className="awaken__title-cn">深 空 旅 者</div>
        <span ref={bind('tRule2')} className="awaken__title-rule awaken__title-rule--2" />
        <span ref={bind('tSub')} className="awaken__title-sub">自 航 · 航 向 烛 龙</span>
      </div>

      {/* ---------------- cryo gate ---------------- */}
      <div className="awaken__gate" aria-hidden={screen !== 'gate'} onClick={handleWake}>
        <div className="awaken__gate-brand">
          <span className="awaken__brand-mark">◇</span>
          <span className="awaken__brand-zh">深空旅者</span>
          <span className="awaken__brand-en">Deep Space Voyager</span>
          <span className="awaken__brand-no">UAS-2177</span>
        </div>
        <div className="awaken__gate-copy">
          <span className="awaken__gate-eyebrow">CRYO STASIS · POD 07 <i>— 第 4,112 日</i></span>
          <h2 className="awaken__gate-title">深空旅者</h2>
          <div className="awaken__gate-latin">Deep Space Voyager</div>
          <p className="awaken__gate-quote">“在有光之前，先醒来。”</p>
          <p className="awaken__gate-status">低温休眠 · 神经链路离线 · 舱压 0.98 atm</p>
          <button
            type="button"
            className="awaken__wake"
            onClick={(e) => { e.stopPropagation(); handleWake(); }}
            autoFocus
            aria-label="唤醒：开始开场，并启用程序化合成音效"
          >
            <span className="awaken__wake-ring" aria-hidden="true"><i /></span>
            <span className="awaken__wake-text"><b>唤 醒</b><em>WAKE · CLICK OR PRESS ENTER</em></span>
            <span className="awaken__wake-arrow" aria-hidden="true">→</span>
          </button>
          <p className="awaken__gate-hint">轻触唤醒 · 将启用程序化合成音效 <span>·</span> ESC 跳过</p>
        </div>
        <div className="awaken__gate-vitals" aria-hidden="true">
          <span><i>HR</i> 31 <em>bpm</em></span>
          <span><i>SpO₂</i> 94<em>%</em></span>
          <span><i>CORE</i> −1.8<em>°C</em></span>
          <span><i>SYNC</i> 00<em>%</em></span>
        </div>
        <div className="awaken__gate-pod" aria-hidden="true">
          <span>POD 07</span>
          <b><i /> LOCKED · 休眠中</b>
        </div>
      </div>

      <button ref={skipRef} type="button" className="awaken__skip" onClick={(e) => { e.stopPropagation(); handleSkip(); }} aria-label="跳过开场，立即进入驾驶舱">
        <span>跳过开场</span><em>SKIP</em><kbd>ESC</kbd>
      </button>
      <div className="awaken__sr" role="status" aria-live="polite">{statusMsg}</div>
    </div>
  );
}

