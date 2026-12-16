/**
 * A tiny procedural ambience: three detuned low voices, an airy band of noise
 * and a slow tremolo. No audio files, only a few Web Audio nodes created after
 * the visitor explicitly enables sound.
 */
export class AmbientAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices: { osc: OscillatorNode; gain: GainNode }[] = [];
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseGain: GainNode | null = null;
  private tremolo: OscillatorNode | null = null;
  private tremoloGain: GainNode | null = null;
  private active = false;

  private ensure(): boolean {
    if (this.ctx) return true;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    try {
      this.ctx = new Ctor();
    } catch {
      return false;
    }
    const ctx = this.ctx;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.master = master;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    filter.Q.value = 0.5;
    filter.connect(master);

    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 2 ? 'triangle' : 'sine';
      osc.frequency.value = 55 * (i + 1) * 0.78;
      osc.detune.value = (i - 1) * 7;
      const gain = ctx.createGain();
      gain.gain.value = i === 0 ? 0.2 : i === 1 ? 0.11 : 0.055;
      osc.connect(gain).connect(filter);
      osc.start();
      this.voices.push({ osc, gain });
    }

    // soft air / solar wind
    const length = Math.floor(ctx.sampleRate * 4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 310;
    band.Q.value = 0.55;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.11;
    noise.connect(band).connect(noiseGain).connect(master);
    noise.start();
    this.noiseSource = noise;
    this.noiseGain = noiseGain;

    // slow breathing of the noise bed
    const trem = ctx.createOscillator();
    trem.frequency.value = 0.09;
    const tremGain = ctx.createGain();
    tremGain.gain.value = 0.035;
    trem.connect(tremGain).connect(noiseGain.gain);
    trem.start();
    this.tremolo = trem;
    this.tremoloGain = tremGain;

    return true;
  }

  async enable(frequencies: number[]): Promise<boolean> {
    if (!this.ensure() || !this.ctx || !this.master) return false;
    try {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
    } catch {
      return false;
    }
    this.applyFrequencies(frequencies, 1.4);
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0.28, now + 2.4);
    this.active = true;
    return true;
  }

  disable(): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0, now + 0.8);
    this.active = false;
  }

  private applyFrequencies(frequencies: number[], glide = 2.6): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.voices.forEach((voice, i) => {
      const target = frequencies[i] ?? frequencies[frequencies.length - 1] ?? 55;
      voice.osc.frequency.cancelScheduledValues(now);
      voice.osc.frequency.setValueAtTime(voice.osc.frequency.value, now);
      voice.osc.frequency.exponentialRampToValueAtTime(Math.max(20, target), now + glide);
    });
  }

  setTarget(frequencies: number[]): void {
    if (!this.ctx || !this.active) return;
    this.applyFrequencies(frequencies, 2.2);
  }

  /** A very quiet lens flare chime used when the observer changes target. */
  chime(): void {
    if (!this.ctx || !this.master || !this.active) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 392 * (i === 0 ? 1 : 1.5);
      gain.gain.setValueAtTime(0, now + i * 0.06);
      gain.gain.linearRampToValueAtTime(0.035, now + i * 0.06 + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + 1.4);
      osc.connect(gain).connect(this.master);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 1.5);
    }
  }

  dispose(): void {
    this.active = false;
    this.voices.forEach(({ osc }) => { try { osc.stop(); osc.disconnect(); } catch { /* already stopped */ } });
    this.voices = [];
    try { this.noiseSource?.stop(); this.noiseSource?.disconnect(); } catch { /* noop */ }
    try { this.tremolo?.stop(); this.tremolo?.disconnect(); } catch { /* noop */ }
    this.noiseGain?.disconnect();
    this.tremoloGain?.disconnect();
    this.master?.disconnect();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.master = null;
    this.noiseSource = null;
  }
}
