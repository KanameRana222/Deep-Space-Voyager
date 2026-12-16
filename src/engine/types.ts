export type QualityMode = 'auto' | 'high' | 'balanced' | 'performance';
export type EffectiveQuality = 'high' | 'balanced' | 'performance';

export interface EngineStats {
  fps: number;
  mode: QualityMode;
  quality: EffectiveQuality;
  renderScale: number;
  width: number;
  height: number;
  hdr: boolean;
}

export interface VoyagerEngineOptions {
  canvas: HTMLCanvasElement;
  initialTarget: string;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  /** Deep-scan mounts are short-lived; skip compileAsync so an async prewarm cannot race dispose. */
  prewarm?: boolean;
  onError?: (error: Error) => void;
  onContextLost?: () => void;
  onStats?: (stats: EngineStats) => void;
}