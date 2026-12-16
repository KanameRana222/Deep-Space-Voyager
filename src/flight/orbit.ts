import type { OrbitSpec } from './types';

export interface OrbitPoint {
  x: number;
  y: number;
  z: number;
  /** 轨道距离（u） */
  distance: number;
  /** 轨道速度（u/s，仅作读数） */
  speed: number;
}

/**
 * 开普勒椭圆轨道求解：平近点角 → 偏近点角（牛顿迭代）→ 椭圆轨道面坐标，
 * 再按近心点幅角 / 倾角 / 升交点方位转到飞船坐标系（Y 向上，XZ 为黄道面）。
 */
export function orbitPosition(o: OrbitSpec, tSeconds: number): OrbitPoint {
  const mean = o.phase + (Math.PI * 2 * tSeconds) / o.period;
  const m = mean % (Math.PI * 2);
  let ecc = m;
  for (let i = 0; i < 6; i++) {
    ecc -= (ecc - o.e * Math.sin(ecc) - m) / Math.max(0.25, 1 - o.e * Math.cos(ecc));
  }
  const cosE = Math.cos(ecc);
  const sinE = Math.sin(ecc);
  const xv = o.a * (cosE - o.e);
  const yv = o.a * Math.sqrt(Math.max(0, 1 - o.e * o.e)) * sinE;
  const cw = Math.cos(o.argument), sw = Math.sin(o.argument);
  const xp = xv * cw - yv * sw;
  const yp = xv * sw + yv * cw;
  const cO = Math.cos(o.ascending), sO = Math.sin(o.ascending);
  const ci = Math.cos(o.inclination), si = Math.sin(o.inclination);
  const X = xp * cO - yp * ci * sO;
  const Y = xp * sO + yp * ci * cO;
  const Z = yp * si;
  const x = o.center[0] + X;
  const y = o.center[1] + Z;
  const z = o.center[2] + Y;
  const r = Math.sqrt(X * X + Y * Y + Z * Z);
  // vis-viva with a nominal GM inferred from period (only for the HUD reading)
  const gm = 4 * Math.PI * Math.PI * o.a * o.a * o.a / (o.period * o.period);
  const speed = Math.sqrt(Math.max(0, gm * (2 / Math.max(1, r) - 1 / o.a)));
  return { x, y, z, distance: r, speed };
}

/** 轨道完整一圈的采样点（用于绘制淡色轨道轨迹）。 */
export function orbitPoints(o: OrbitSpec, count = 256): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const p = orbitPosition(o, (i / count) * o.period);
    pts.push([p.x, p.y, p.z]);
  }
  return pts;
}
