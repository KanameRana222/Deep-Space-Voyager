import type { TargetId } from '../data/targets';

export type BodyKind =
  | 'star'
  | 'gas'
  | 'ice'
  | 'lava'
  | 'ocean'
  | 'desert'
  | 'garden'
  | 'metal'
  | 'crystal'
  | 'moon'
  | 'belt'
  | 'blackhole'
  | 'pulsar'
  | 'comet';

export type PlanetLookKind = 'rock' | 'gas' | 'ice' | 'lava' | 'ocean' | 'desert' | 'garden' | 'metal' | 'crystal' | 'moon' | 'star';

export interface RingLook {
  colorA: string;
  colorB: string;
  inner: number;
  outer: number;
  tilt: number;
  opacity?: number;
}

export interface PlanetLook {
  kind: PlanetLookKind;
  seed: number;
  colorA: string;
  colorB: string;
  colorC: string;
  atmosphereColor?: string;
  atmosphereStrength?: number;
  cloud?: number;
  emissive?: number;
  roughness?: number;
  rings?: RingLook | null;
}

export interface BodyMetric {
  label: string;
  value: string;
  unit?: string;
}

export interface FlightBody {
  id: string;
  index: string;
  name: string;
  en: string;
  epithet: string;
  kind: BodyKind;
  classification: string;
  tagline: string;
  description: string;
  detail: string;
  metrics: BodyMetric[];
  readings: { label: string; value: string }[];
  position: [number, number, number];
  radius: number;
  look: PlanetLook;
  anomaly: boolean;
  featuredTargetId?: TargetId;
  scanLabel: string;
  signal: string;
  tags: string[];
  belt?: { inner: number; outer: number };
  /** 绕恒星做周期运动的椭圆轨道（彗星）。 */
  orbit?: OrbitSpec;
}

export interface OrbitSpec {
  center: [number, number, number];
  /** 半长轴（u） */
  a: number;
  /** 偏心率 0..1 */
  e: number;
  /** 周期（秒） */
  period: number;
  /** 轨道面倾角（rad） */
  inclination: number;
  /** 升交点方位（rad） */
  ascending: number;
  /** 近心点幅角（rad） */
  argument: number;
  /** t=0 平近点角（rad） */
  phase: number;
}

export interface FlightTelemetry {
  speed: number;
  throttle: number;
  boost: number;
  fuel: number;
  heat: number;
  hull: number;
  warp: number;
  selectedId: string | null;
  discovered: string[];
  version: number;
  distances: Record<string, number>;
  /** 当前准星所指的天体（自动随视角变化） */
  aimedId: string | null;
  /** 0..1 超光速场强度 */
  ftl: number;
  /** 当前最强引力源造成的加速度（u/s²）与天体 id */
  gravity: number;
  gravityBody: string | null;
  /** 姿态（弧度，来自飞行姿态；供舱内陀螺/星图仪使用） */
  yaw: number;
  pitch: number;
  roll: number;
}

export interface FlightStats {
  fps: number;
  mode: 'auto' | 'high' | 'balanced' | 'performance';
  quality: 'high' | 'balanced' | 'performance';
  renderScale: number;
  width: number;
  height: number;
  hdr: boolean;
}

export const BODY_KIND_LABEL: Record<BodyKind, string> = {
  star: '恒星',
  gas: '气态巨行星',
  ice: '冰巨星',
  lava: '熔岩行星',
  ocean: '海洋行星',
  desert: '荒漠行星',
  garden: '宜居行星',
  metal: '铁质行星',
  crystal: '晶质卫星',
  moon: '卫星',
  belt: '小行星带',
  blackhole: '超大质量黑洞',
  pulsar: '磁化中子星',
  comet: '周期彗星',
};
