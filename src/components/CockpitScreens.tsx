import { useEffect, useRef } from 'react';
import type { FlightBody, FlightTelemetry } from '../flight/types';

interface CockpitScreensProps {
  telemetry: FlightTelemetry;
  bodies: FlightBody[];
  aimedId: string | null;
  selectedId: string | null;
  active: boolean;
}

type Pt = [number, number];
type QuadPx = [Pt, Pt, Pt, Pt];

const IMG_W = 2559;
const IMG_H = 1439;

// Measured glass corners of the five cockpit screens (original pixel coords, tl/tr/br/bl).
const SCREEN_QUADS: Record<'reactor' | 'thrust' | 'map' | 'fuel' | 'hull', QuadPx> = {
  reactor: [[664, 1037], [878, 995], [886, 1164], [690, 1177]],
  thrust: [[912, 985], [1080, 956], [1136, 1076], [946, 1088]],
  map: [[1161, 900], [1430, 899], [1437, 1034], [1155, 1038]],
  fuel: [[1501, 966], [1666, 997], [1646, 1102], [1503, 1057]],
  hull: [[1705, 1005], [1915, 1048], [1890, 1184], [1662, 1155]],
};

const CYAN: [number, number, number] = [111, 227, 255];
const AMBER: [number, number, number] = [255, 196, 107];
const RED: [number, number, number] = [255, 110, 92];

function rgba(c: [number, number, number], a: number): string {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

function mixColor(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
}

function clipQuad(ctx: CanvasRenderingContext2D, q: QuadPx): void {
  ctx.beginPath();
  ctx.moveTo(q[0][0], q[0][1]);
  ctx.lineTo(q[1][0], q[1][1]);
  ctx.lineTo(q[2][0], q[2][1]);
  ctx.lineTo(q[3][0], q[3][1]);
  ctx.closePath();
  ctx.clip();
}

function centroid(q: QuadPx): Pt {
  return [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

interface GaugeSpec {
  en: string;
  cn: string;
  code: string;
  fraction: number;
  value: string;
  unit: string;
  sub: string;
  color: [number, number, number];
}

function drawGauge(
  ctx: CanvasRenderingContext2D,
  q: QuadPx,
  spec: GaugeSpec,
  power: number,
  now: number,
): void {
  const [tl, tr, , bl] = q;
  const [cx, cy] = centroid(q);
  const topAngle = Math.atan2(tr[1] - tl[1], tr[0] - tl[0]);
  const s = Math.min(dist(tl, tr) / 186, dist(tl, bl) / 120) * 1.04;
  ctx.save();
  clipQuad(ctx, q);
  ctx.globalAlpha = power;
  ctx.translate(cx, cy);
  ctx.rotate(topAngle);
  ctx.scale(s, s);
  ctx.translate(-93, -60);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // tiny header
  ctx.font = '600 8px "JetBrains Mono Variable", Consolas, monospace';
  ctx.fillStyle = rgba(CYAN, 0.72);
  ctx.textAlign = 'left';
  ctx.fillText(spec.en, 12, 13);
  ctx.textAlign = 'right';
  ctx.fillStyle = rgba(CYAN, 0.38);
  ctx.fillText(spec.code, 174, 13);
  // side brackets
  ctx.strokeStyle = rgba(CYAN, 0.38);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(7, 18); ctx.lineTo(7, 50); ctx.moveTo(7, 18); ctx.lineTo(14, 18);
  ctx.moveTo(179, 18); ctx.lineTo(179, 50); ctx.moveTo(179, 18); ctx.lineTo(172, 18);
  ctx.stroke();

  const arcCx = 93;
  const arcCy = 59;
  const radius = 36;
  const a0 = Math.PI * 0.76;
  const sweep = Math.PI * 1.48;
  const frac = Math.max(0, Math.min(1, spec.fraction));
  const col = spec.color;
  // dim track
  ctx.strokeStyle = rgba(CYAN, 0.17);
  ctx.lineWidth = 4.1;
  ctx.beginPath(); ctx.arc(arcCx, arcCy, radius, a0, a0 + sweep); ctx.stroke();
  // tick marks
  ctx.strokeStyle = rgba(CYAN, 0.35);
  ctx.lineWidth = 0.8;
  for (let i = 0; i <= 24; i++) {
    const a = a0 + sweep * (i / 24);
    const r1 = radius + 5.2;
    const r2 = radius + (i % 4 === 0 ? 8.6 : 6.8);
    ctx.beginPath();
    ctx.moveTo(arcCx + Math.cos(a) * r1, arcCy + Math.sin(a) * r1);
    ctx.lineTo(arcCx + Math.cos(a) * r2, arcCy + Math.sin(a) * r2);
    ctx.stroke();
  }
  // hot / active arc
  ctx.save();
  ctx.shadowColor = rgba(col, 0.85);
  ctx.shadowBlur = 9;
  ctx.strokeStyle = rgba(col, 0.95);
  ctx.lineWidth = 4.4;
  ctx.beginPath();
  ctx.arc(arcCx, arcCy, radius, a0, a0 + sweep * Math.max(0.015, frac));
  ctx.stroke();
  ctx.restore();
  // pointer at arc end
  const endA = a0 + sweep * Math.max(0.015, frac);
  ctx.fillStyle = rgba(col, 0.95);
  ctx.beginPath();
  ctx.arc(arcCx + Math.cos(endA) * radius, arcCy + Math.sin(endA) * radius, 2.4, 0, Math.PI * 2);
  ctx.fill();
  // inner fine arc
  ctx.strokeStyle = rgba(CYAN, 0.22);
  ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.arc(arcCx, arcCy, radius - 7.4, a0, a0 + sweep); ctx.stroke();
  // value
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(226, 248, 255, 0.97)';
  ctx.shadowColor = rgba(col, 0.8);
  ctx.shadowBlur = 8;
  ctx.font = `600 ${spec.value.length > 5 ? 15 : 20}px "JetBrains Mono Variable", Consolas, monospace`;
  ctx.fillText(spec.value, arcCx, 63);
  ctx.shadowBlur = 0;
  ctx.font = '500 7px "JetBrains Mono Variable", Consolas, monospace';
  ctx.fillStyle = rgba(CYAN, 0.62);
  ctx.fillText(spec.unit, arcCx, 75);
  // captions
  ctx.font = '500 8px "Noto Serif SC Variable", "JetBrains Mono Variable", serif';
  ctx.fillStyle = rgba(CYAN, 0.8);
  ctx.fillText(spec.cn, arcCx, 95);
  ctx.font = '500 6.5px "JetBrains Mono Variable", Consolas, monospace';
  ctx.fillStyle = rgba(CYAN, 0.42);
  ctx.fillText(spec.sub, arcCx, 106);
  // scan shimmer
  const shimmer = ((now / 1000) * 0.36 + (arcCx + arcCy) * 0.013) % 1;
  ctx.fillStyle = 'rgba(160, 240, 255, 0.035)';
  ctx.fillRect(0, shimmer * 120 - 8, 186, 8);
  ctx.restore();
}

function drawStarMap(
  ctx: CanvasRenderingContext2D,
  q: QuadPx,
  telemetry: FlightTelemetry,
  bodies: FlightBody[],
  aimedId: string | null,
  selectedId: string | null,
  power: number,
  now: number,
): void {
  const [tl, tr, br, bl] = q;
  const [cx, cy] = centroid(q);
  const halfW = Math.min(dist(tl, tr), dist(bl, br)) / 2;
  const halfH = Math.min(dist(tl, bl), dist(tr, br)) / 2;
  const rx = halfW * 0.84;
  const ry = halfH * 0.47;
  ctx.save();
  clipQuad(ctx, q);
  ctx.globalAlpha = power;
  ctx.lineJoin = 'round';
  // small labels
  ctx.font = '600 6.5px "JetBrains Mono Variable", Consolas, monospace';
  ctx.fillStyle = rgba(CYAN, 0.7);
  ctx.textAlign = 'left';
  ctx.fillText('NAV / 星图仪', cx - rx - 2, cy - ry - 7);
  ctx.textAlign = 'right';
  ctx.fillStyle = rgba(CYAN, 0.42);
  ctx.fillText('RANGE 6.0k u', cx + rx + 4, cy - ry - 7);

  // dome floor rings (perspective ellipse) and rim
  for (let i = 1; i <= 3; i++) {
    ctx.strokeStyle = rgba(CYAN, i === 3 ? 0.46 : 0.18);
    ctx.lineWidth = i === 3 ? 1.1 : 0.8;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, (rx * i) / 3, (ry * i) / 3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // radial spokes
  ctx.strokeStyle = rgba(CYAN, 0.15);
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rx * 0.25, cy + 6 + Math.sin(a) * ry * 0.25);
    ctx.lineTo(cx + Math.cos(a) * rx, cy + 6 + Math.sin(a) * ry);
    ctx.stroke();
  }
  // field-of-view wedge (up)
  ctx.fillStyle = 'rgba(111, 227, 255, 0.055)';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 6);
  ctx.lineTo(cx - rx * 0.55, cy + 6 - ry * 1.02);
  ctx.arc(cx, cy + 6, ry * 1.18, -Math.PI * 0.69, -Math.PI * 0.31);
  ctx.closePath();
  ctx.fill();

  const sx = telemetry.speed || 0;
  // Plot by absolute system-space coordinates (star at origin of chart, north-up, ship not required).
  // The ship arrow is anchored at the nearest body to the flight position — skipped if unknown.
  // Use a simple heliocentric chart: all 16 bodies around 烛龙.
  const chartCx = cx;
  const chartCy = cy + 6;
  const maxAbs = 11500;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const px = chartCx + (b.position[0] / maxAbs) * rx;
    const py = chartCy + (b.position[2] / maxAbs) * ry;
    if (Math.abs(b.position[0]) > maxAbs * 1.3 || Math.abs(b.position[2]) > maxAbs * 1.3) continue;
    const isAim = b.id === aimedId;
    const isSel = b.id === selectedId;
    const col: [number, number, number] = b.id === 'zhulong' ? [255, 224, 160] : isAim ? AMBER : isSel ? CYAN : [150, 205, 225];
    ctx.save();
    ctx.shadowColor = rgba(col, 0.9);
    ctx.shadowBlur = isAim || isSel ? 7 : 3;
    ctx.fillStyle = rgba(col, isAim || isSel ? 1 : 0.7);
    ctx.beginPath();
    ctx.arc(px, py, isAim || isSel ? 2.4 : b.anomaly ? 1.9 : 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (isAim) {
      ctx.strokeStyle = rgba(AMBER, 0.85);
      ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.arc(px, py, 4.6, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px - 7, py); ctx.lineTo(px - 4, py); ctx.moveTo(px + 4, py); ctx.lineTo(px + 7, py); ctx.stroke();
    }
    if (isAim || isSel || b.id === 'zhulong') {
      ctx.font = '500 5.8px "JetBrains Mono Variable", "Noto Serif SC Variable", serif';
      ctx.fillStyle = rgba(col, 0.85);
      ctx.textAlign = px > chartCx ? 'right' : 'left';
      ctx.fillText(b.name, px + (px > chartCx ? -5 : 5), py - 3);
    }
  }
  ctx.restore();
  // Heliocentric hint + 光速航迹 arrow for the ship (approximate position: nearest body distance ring)
  let near: FlightBody | null = null;
  let nearD = Infinity;
  for (const b of bodies) {
    const d = telemetry.distances[b.id] ?? Infinity;
    if (d < nearD) { nearD = d; near = b; }
  }
  if (near) {
    const px = chartCx + (near.position[0] / maxAbs) * rx;
    const py = chartCy + (near.position[2] / maxAbs) * ry;
    ctx.strokeStyle = rgba(AMBER, 0.6);
    ctx.lineWidth = 0.8;
    ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.arc(px, py, 6.5, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = rgba(AMBER, 0.9);
    ctx.beginPath(); ctx.arc(px, py, 1.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.textAlign = 'left';
  ctx.font = '500 5.6px "JetBrains Mono Variable", Consolas, monospace';
  ctx.fillStyle = rgba(CYAN, 0.4);
  ctx.fillText(`X ${sx.toFixed(0)} u/s · FTL ${(telemetry.ftl || 0).toFixed(2)}`, cx - rx - 1, cy + ry + 12);
  ctx.textAlign = 'right';
  ctx.fillText('DSV-07', cx + rx + 3, cy + ry + 12);
  // scan shimmer
  const sh = ((now / 1000) * 0.24) % 1;
  ctx.fillStyle = 'rgba(160, 240, 255, 0.035)';
  ctx.fillRect(cx - halfW, cy - halfH + sh * halfH * 2, halfW * 2, 5);
  ctx.restore();
}

/**
 * Draws live instrument readouts exactly inside the five black glass panels baked
 * into cockpit.webp, using the original project's measured glass-quad coordinates.
 */
export default function CockpitScreens({ telemetry, bodies, aimedId, selectedId, active }: CockpitScreensProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dataRef = useRef({ telemetry, bodies, aimedId, selectedId });
  dataRef.current = { telemetry, bodies, aimedId, selectedId };
  const activeRef = useRef(active);
  activeRef.current = active;
  const startRef = useRef(0);
  const prevActive = useRef(false);

  useEffect(() => {
    if (active && !prevActive.current) startRef.current = performance.now();
    prevActive.current = active;
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    let raf = 0;
    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(2, Math.round(w * dpr));
      canvas.height = Math.max(2, Math.round(h * dpr));
    };
    resize();
    window.addEventListener('resize', resize);
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (!activeRef.current) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (w <= 820) return;
      const { telemetry: t, bodies: bs, aimedId: aim, selectedId: sel } = dataRef.current;
      const scale = Math.max(w / IMG_W, h / IMG_H);
      const ox = (w - IMG_W * scale) / 2;
      const oy = (h - IMG_H * scale) / 2;
      const q = (id: keyof typeof SCREEN_QUADS): QuadPx => SCREEN_QUADS[id].map(([x, y]) => [ox + x * scale, oy + y * scale]) as QuadPx;
      const elapsed = (now - startRef.current) / 1000;
      const flicker = elapsed < 1.15 ? (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(elapsed * 42.0))) : 1;
      const power = Math.max(0, Math.min(1, elapsed / 1.0)) * flicker;
      if (power < 0.02) return;
      const heatCol = mixColor(CYAN, AMBER, Math.min(1, t.heat / 88));
      const delta = 300 + t.heat * 7.4;
      drawGauge(ctx, q('reactor'), { en: 'REACTOR', cn: '反应堆', code: 'A-01', fraction: t.heat / 100, value: `${Math.round(delta)}`, unit: 'K · CORE', sub: 'THERMAL LOAD', color: heatCol }, power, now);
      drawGauge(ctx, q('thrust'), { en: 'THRUST', cn: '主引擎', code: 'A-02', fraction: t.throttle, value: `${Math.round(t.throttle * 100)}%`, unit: 'MAIN DRIVE', sub: 'ION OUTPUT', color: CYAN }, power, now);
      drawGauge(ctx, q('fuel'), { en: 'FUEL', cn: '燃料', code: 'B-01', fraction: t.fuel / 100, value: `${Math.round(t.fuel)}%`, unit: 'H2 RESERVE', sub: t.gravityBody && bs.find((b) => b.id === t.gravityBody)?.kind === 'gas' ? 'SCOOPING' : 'RESERVE', color: t.fuel < 25 ? AMBER : CYAN }, power, now);
      drawGauge(ctx, q('hull'), { en: 'HULL', cn: '船体', code: 'B-02', fraction: t.hull / 100, value: `${Math.round(t.hull)}%`, unit: 'INTEGRITY', sub: t.hull < 45 ? 'DAMAGE ALERT' : 'STRUCTURE', color: t.hull < 50 ? RED : t.hull < 75 ? AMBER : CYAN }, power, now);
      drawStarMap(ctx, q('map'), t, bs, aim, sel, power, now);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="flight-cockpit-screens" aria-hidden="true" />;
}
