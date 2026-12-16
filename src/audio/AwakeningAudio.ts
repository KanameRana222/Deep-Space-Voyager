/**
 * AwakeningAudio — 100% procedural Web Audio score for the Awakening intro.
 * No external assets: every sound is synthesised on the user's first gesture.
 * The full ~21s timeline is scheduled up front against AudioContext.currentTime;
 * stop() fades the master bus and closes the context (skip / unmount / replay safe).
 */

export const AWAKEN_TIMES = {
  corridor: 3.6,
  bulkhead: 7.6,
  bridge: 12.15,
  ignition: 15.8,
  titleAt: 17.15,
  titleOut: 19.75,
  end: 20.8,
} as const;

type ToneOpts = {
  type?: OscillatorType;
  f0: number;
  f1?: number;
  t: number;
  dur: number;
  peak: number;
  attack?: number;
  pan?: number;
  lowpass?: number;
  highpass?: number;
  bandpass?: number;
  q?: number;
  send?: number;
};

type NoiseOpts = {
  t: number;
  dur: number;
  peak: number;
  attack?: number;
  f0: number;
  f1?: number;
  type?: BiquadFilterType;
  q?: number;
  pan?: number;
  send?: number;
  highpass?: number;
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class AwakeningAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private revIn: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private sources: AudioScheduledSourceNode[] = [];
  private timers: number[] = [];
  private base = 0;
  private stopped = false;
  private started = false;

  get active(): boolean {
    return this.started && !this.stopped;
  }

  /** Must be called synchronously from a user gesture. Safe to call twice. */
  start(): boolean {
    if (this.started) return this.ctx !== null;
    this.started = true;
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return false;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.buildGraph();
      this.base = ctx.currentTime + 0.06;
      this.schedule();
      void ctx.resume().catch(() => undefined);
      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  /** Fade out and close. Idempotent. */
  stop(fade = 0.22): void {
    if (this.stopped) return;
    this.stopped = true;
    for (const id of this.timers) window.clearTimeout(id);
    this.timers = [];
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    try {
      const now = ctx.currentTime;
      const g = master.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.exponentialRampToValueAtTime(0.0001, now + Math.max(0.05, fade));
    } catch { /* ignore */ }
    const id = window.setTimeout(() => {
      try { this.stopSources(); } catch { /* ignore */ }
      try { void this.ctx?.close().catch(() => undefined); } catch { /* ignore */ }
      this.ctx = null;
      this.master = null;
      this.revIn = null;
    }, Math.max(180, fade * 1000 + 90));
    this.timers.push(id);
  }

  /** Immediate cleanup for unmount: stop sources & close the context without waiting. */
  dispose(): void {
    this.stopped = true;
    for (const id of this.timers) window.clearTimeout(id);
    this.timers = [];
    try { this.stopSources(); } catch { /* ignore */ }
    try { void this.ctx?.close().catch(() => undefined); } catch { /* ignore */ }
    this.ctx = null;
    this.master = null;
    this.revIn = null;
  }

  private stopSources(): void {
    for (const node of this.sources) {
      try { node.stop(); } catch { /* already stopped */ }
    }
    this.sources = [];
  }

  private buildGraph(): void {
    const ctx = this.ctx!;
    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.gain.exponentialRampToValueAtTime(0.82, this.base + 0.9);
    this.master = master;

    let tail: AudioNode = master;
    try {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.knee.value = 22;
      comp.ratio.value = 5;
      comp.attack.value = 0.008;
      comp.release.value = 0.32;
      master.connect(comp);
      tail = comp;
    } catch { /* compressor unavailable */ }
    tail.connect(ctx.destination);

    // procedural stereo reverb (decaying noise impulse)
    try {
      const len = Math.floor(ctx.sampleRate * 2.6);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const p = i / len;
          const w = Math.random() * 2 - 1;
          last = last * 0.72 + w * 0.28;
          data[i] = last * Math.pow(1 - p, 2.6) * (1 - p * 0.4);
        }
      }
      const conv = ctx.createConvolver();
      conv.buffer = ir;
      const revIn = ctx.createGain();
      revIn.gain.value = 1;
      const wet = ctx.createGain();
      wet.gain.value = 0.34;
      revIn.connect(conv);
      conv.connect(wet);
      wet.connect(master);
      this.revIn = revIn;
    } catch { /* reverb unavailable */ }

    // shared 2s white noise buffer
    try {
      const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = nb.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = nb;
    } catch { /* ignore */ }
  }

  private out(node: AudioNode, send = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    node.connect(this.master);
    if (send > 0 && this.revIn) {
      try {
        const s = ctx.createGain();
        s.gain.value = send;
        node.connect(s);
        s.connect(this.revIn);
      } catch { /* ignore */ }
    }
  }

  private tone(o: ToneOpts): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const t = this.base + o.t;
      const osc = ctx.createOscillator();
      osc.type = o.type ?? 'sine';
      osc.frequency.setValueAtTime(Math.max(8, o.f0), t);
      if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(8, o.f1), t + o.dur);
      let node: AudioNode = osc;
      if (o.lowpass) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = o.lowpass;
        f.Q.value = o.q ?? 0.7;
        node.connect(f);
        node = f;
      }
      if (o.highpass) {
        const f = ctx.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = o.highpass;
        node.connect(f);
        node = f;
      }
      if (o.bandpass) {
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = o.bandpass;
        f.Q.value = o.q ?? 1.2;
        node.connect(f);
        node = f;
      }
      const g = ctx.createGain();
      const atk = Math.max(0.004, o.attack ?? 0.012);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.peak), t + Math.min(atk, o.dur * 0.7));
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(atk + 0.03, o.dur));
      node.connect(g);
      if (o.pan !== undefined) {
        try {
          const p = ctx.createStereoPanner();
          p.pan.value = clamp(o.pan, -1, 1);
          g.connect(p);
          this.out(p, o.send ?? 0);
        } catch { this.out(g, o.send ?? 0); }
      } else {
        this.out(g, o.send ?? 0);
      }
      osc.start(t);
      osc.stop(t + o.dur + 0.12);
      this.sources.push(osc);
    } catch { /* ignore single sound failure */ }
  }

  private noise(o: NoiseOpts): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf) return;
    try {
      const t = this.base + o.t;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = o.type ?? 'bandpass';
      f.frequency.setValueAtTime(Math.max(20, o.f0), t);
      if (o.f1 !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
      f.Q.value = o.q ?? 0.9;
      let node: AudioNode = src;
      node.connect(f);
      node = f;
      if (o.highpass) {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = o.highpass;
        node.connect(hp);
        node = hp;
      }
      const g = ctx.createGain();
      const atk = Math.max(0.006, o.attack ?? 0.02);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.peak), t + Math.min(atk, o.dur * 0.6));
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(atk + 0.05, o.dur));
      node.connect(g);
      if (o.pan !== undefined) {
        try {
          const p = ctx.createStereoPanner();
          p.pan.value = clamp(o.pan, -1, 1);
          g.connect(p);
          this.out(p, o.send ?? 0);
        } catch { this.out(g, o.send ?? 0); }
      } else {
        this.out(g, o.send ?? 0);
      }
      src.start(t, Math.random() * 1.2);
      src.stop(t + o.dur + 0.15);
      this.sources.push(src);
    } catch { /* ignore single sound failure */ }
  }

  private clunk(t: number, strength = 0.16, pan = 0): void {
    this.tone({ f0: 96, f1: 42, t, dur: 0.24, peak: strength * 1.4, attack: 0.006, lowpass: 220, pan, send: 0.25 });
    this.noise({ t, dur: 0.075, peak: strength * 0.5, f0: 420, f1: 160, type: 'lowpass', pan });
    this.tone({ type: 'triangle', f0: 340, f1: 205, t: t + 0.01, dur: 0.24, peak: strength * 0.3, bandpass: 380, q: 2.6, pan, send: 0.5 });
  }

  private schedule(): void {
    const ctx = this.ctx!;
    const b = this.base;
    const E = AWAKEN_TIMES.end;
    const end = b + E + 0.3;

    // ------------------------------------------------------------ continuous bed
    try {
      const bed = ctx.createGain();
      bed.gain.setValueAtTime(0.0001, b);
      bed.gain.exponentialRampToValueAtTime(0.05, b + 1.6);
      bed.gain.setValueAtTime(0.05, b + AWAKEN_TIMES.corridor);
      bed.gain.linearRampToValueAtTime(0.07, b + AWAKEN_TIMES.bulkhead);
      bed.gain.linearRampToValueAtTime(0.048, b + AWAKEN_TIMES.bridge);
      bed.gain.linearRampToValueAtTime(0.052, b + AWAKEN_TIMES.ignition);
      bed.gain.linearRampToValueAtTime(0.075, b + AWAKEN_TIMES.ignition + 1.3);
      bed.gain.setValueAtTime(0.075, b + E - 1.0);
      bed.gain.linearRampToValueAtTime(0.0001, b + E + 0.25);
      this.out(bed);
      for (const [freq, gain, type] of [[41.2, 0.5, 'sine'], [41.9, 0.38, 'sine'], [82.4, 0.16, 'triangle']] as const) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.value = gain;
        o.connect(g);
        g.connect(bed);
        o.start(b);
        o.stop(end);
        this.sources.push(o);
      }
      // filtered saw drone with slow filter LFO
      const saw = ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.frequency.value = 20.6;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 105;
      lp.Q.value = 2.2;
      const sg = ctx.createGain();
      sg.gain.value = 0.38;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.085;
      const lg = ctx.createGain();
      lg.gain.value = 42;
      lfo.connect(lg);
      lg.connect(lp.frequency);
      saw.connect(lp);
      lp.connect(sg);
      sg.connect(bed);
      saw.start(b); lfo.start(b);
      saw.stop(end); lfo.stop(end);
      this.sources.push(saw, lfo);
      // air / room tone
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(240, b);
      bp.frequency.linearRampToValueAtTime(380, b + AWAKEN_TIMES.corridor);
      bp.frequency.linearRampToValueAtTime(300, b + AWAKEN_TIMES.bridge);
      bp.frequency.linearRampToValueAtTime(420, b + AWAKEN_TIMES.ignition + 1);
      bp.Q.value = 0.55;
      const ag = ctx.createGain();
      ag.gain.setValueAtTime(0.0001, b);
      ag.gain.exponentialRampToValueAtTime(0.035, b + 1.2);
      ag.gain.setValueAtTime(0.035, b + E - 1.0);
      ag.gain.linearRampToValueAtTime(0.0001, b + E + 0.2);
      src.connect(bp); bp.connect(ag); this.out(ag);
      src.start(b); src.stop(end);
      this.sources.push(src);
    } catch { /* ignore bed failure */ }

    // ------------------------------------------------------------ heartbeat (wake)
    for (let k = 0; k < 6; k++) {
      const t = 0.3 + k * 0.9;
      const fall = 1 - k * 0.09;
      this.tone({ f0: 64, f1: 36, t, dur: 0.26, peak: 0.2 * fall, attack: 0.012, lowpass: 130 });
      this.tone({ f0: 56, f1: 32, t: t + 0.16, dur: 0.22, peak: 0.12 * fall, attack: 0.012, lowpass: 120 });
    }

    // ------------------------------------------------------------ CRYO: ice, breath, lid
    this.noise({ t: 0.02, dur: 1.15, peak: 0.055, f0: 260, f1: 1350, q: 0.8, attack: 0.4, send: 0.25 });
    const cracks = [0.22, 0.46, 0.67, 0.83, 0.98, 1.12, 1.27, 1.42];
    cracks.forEach((t, i) => {
      const pan = (i % 2 ? 1 : -1) * (0.15 + 0.1 * (i % 3));
      this.noise({ t, dur: 0.055 + (i % 3) * 0.025, peak: 0.05 + (i % 2) * 0.025, f0: 2400 + i * 320, f1: 5200 + i * 280, type: 'highpass', pan, send: 0.4 });
      if (i % 2 === 0) this.tone({ f0: 2600 + i * 140, f1: 1700, t, dur: 0.34, peak: 0.016, attack: 0.004, pan, send: 0.75 });
    });
    this.clunk(1.6, 0.11, -0.2);
    this.noise({ t: 1.66, dur: 1.5, peak: 0.065, f0: 1500, f1: 420, q: 0.7, attack: 0.07, pan: 0.1, send: 0.3 });
    this.tone({ type: 'sawtooth', f0: 58, f1: 106, t: 1.72, dur: 1.45, peak: 0.028, attack: 0.12, bandpass: 310, q: 1.6, pan: 0.15, send: 0.25 });
    this.tone({ type: 'sawtooth', f0: 88, f1: 150, t: 2.6, dur: 0.9, peak: 0.014, attack: 0.2, bandpass: 460, q: 2, pan: -0.2 });
    this.noise({ t: 3.15, dur: 0.9, peak: 0.055, f0: 280, f1: 1500, q: 0.7, attack: 0.3, send: 0.25 });

    // ------------------------------------------------------------ CORRIDOR travel air & sonar pings
    this.noise({ t: AWAKEN_TIMES.corridor - 0.15, dur: 4.4, peak: 0.032, f0: 170, f1: 330, q: 0.7, attack: 0.7, send: 0.1 });
    [4.7, 6.05, 7.35].forEach((t, i) => {
      this.tone({ f0: [880, 1174.66, 987.77][i], t, dur: 1.1, peak: 0.013, attack: 0.008, pan: [-0.35, 0.3, -0.1][i], send: 1.1 });
    });
    [5.4, 6.55, 7.7].forEach((t, i) => {
      this.tone({ f0: 62, f1: 44, t, dur: 0.28, peak: 0.065, attack: 0.03, lowpass: 140, pan: i % 2 ? 0.2 : -0.2 });
    });

    // ------------------------------------------------------------ BULKHEAD: scan, bolts, iris, pressure
    [8.62, 8.86, 9.1].forEach((t, i) => {
      this.tone({ f0: 1046 + i * 130, t, dur: 0.09, peak: 0.026, attack: 0.005, pan: -0.15 + i * 0.15, send: 0.6 });
    });
    this.tone({ f0: 784, t: 9.3, dur: 0.5, peak: 0.02, attack: 0.04, send: 0.6 });
    this.tone({ f0: 1174.66, t: 9.45, dur: 0.55, peak: 0.02, attack: 0.04, send: 0.6 });
    for (let i = 0; i < 6; i++) this.clunk(9.58 + i * 0.165, 0.1 + i * 0.015, i % 2 ? 0.22 : -0.22);
    this.tone({ f0: 68, f1: 34, t: 10.18, dur: 0.6, peak: 0.15, attack: 0.02, lowpass: 160 });
    this.noise({ t: 10.38, dur: 1.5, peak: 0.075, f0: 1200, f1: 3100, q: 0.6, attack: 0.12, pan: -0.25, send: 0.35 });
    this.noise({ t: 10.55, dur: 1.35, peak: 0.06, f0: 2600, f1: 900, q: 0.6, attack: 0.15, pan: 0.3, send: 0.3 });
    this.tone({ type: 'sawtooth', f0: 54, f1: 118, t: 10.4, dur: 1.25, peak: 0.038, attack: 0.15, bandpass: 290, q: 2.2, send: 0.25 });
    this.tone({ type: 'sawtooth', f0: 108, f1: 236, t: 10.4, dur: 1.25, peak: 0.012, attack: 0.2, bandpass: 580, q: 3 });
    this.noise({ t: 10.3, dur: 1.45, peak: 0.035, f0: 900, f1: 1800, q: 1.2, attack: 0.2, send: 0.15 });
    this.clunk(11.18, 0.2, 0);
    this.noise({ t: 11.42, dur: 0.95, peak: 0.115, f0: 240, f1: 2300, q: 0.6, attack: 0.14, send: 0.25 });
    this.noise({ t: 11.62, dur: 0.75, peak: 0.06, f0: 500, f1: 3600, q: 0.7, attack: 0.25, send: 0.35 });
    this.tone({ f0: 110, f1: 220, t: 11.45, dur: 0.8, peak: 0.035, attack: 0.3, send: 0.3 });

    // ------------------------------------------------------------ BRIDGE: chord pad, shutter servo, checklist blips
    this.noise({ t: 11.9, dur: 0.8, peak: 0.08, f0: 300, f1: 1800, q: 0.5, attack: 0.2, send: 0.3 });
    [146.83, 220, 293.66, 440].forEach((f, i) => {
      this.tone({ f0: f, t: 12.35 + i * 0.08, dur: 4.2, peak: 0.026 - i * 0.003, attack: 0.75, send: 0.55 });
    });
    this.tone({ type: 'sawtooth', f0: 37, f1: 64, t: 12.95, dur: 1.7, peak: 0.034, attack: 0.25, lowpass: 190, q: 2, send: 0.15 });
    this.noise({ t: 12.95, dur: 1.75, peak: 0.04, f0: 150, f1: 300, type: 'lowpass', q: 0.8, attack: 0.35 });
    this.clunk(14.68, 0.12, 0);
    [13.42, 13.64, 13.86, 14.08, 14.3, 14.52].forEach((t, i) => {
      this.tone({ f0: [880, 987.77, 1046.5, 1174.66, 1318.5, 1567.98][i], t, dur: 0.1, peak: 0.02, attack: 0.005, pan: -0.25 + i * 0.1, send: 0.7 });
    });
    this.tone({ f0: 523.25, t: 15.05, dur: 0.8, peak: 0.024, attack: 0.03, send: 0.7 });
    this.tone({ f0: 783.99, t: 15.18, dur: 1.2, peak: 0.022, attack: 0.03, send: 0.7 });

    // ------------------------------------------------------------ IGNITION: spool, clamps, roar, title chord
    try {
      const spool = ctx.createGain();
      spool.gain.setValueAtTime(0.0001, b + 15.8);
      spool.gain.exponentialRampToValueAtTime(0.075, b + 17.15);
      spool.gain.linearRampToValueAtTime(0.0001, b + 17.35);
      this.out(spool, 0.25);
      const sp = ctx.createOscillator();
      sp.type = 'sawtooth';
      sp.frequency.setValueAtTime(34, b + 15.8);
      sp.frequency.exponentialRampToValueAtTime(104, b + 17.15);
      const sp2 = ctx.createOscillator();
      sp2.type = 'sawtooth';
      sp2.frequency.setValueAtTime(34.6, b + 15.8);
      sp2.frequency.exponentialRampToValueAtTime(104.8, b + 17.15);
      const slp = ctx.createBiquadFilter();
      slp.type = 'lowpass';
      slp.Q.value = 3;
      slp.frequency.setValueAtTime(110, b + 15.8);
      slp.frequency.exponentialRampToValueAtTime(820, b + 17.12);
      sp.connect(slp); sp2.connect(slp);
      slp.connect(spool);
      sp.start(b + 15.8); sp2.start(b + 15.8);
      sp.stop(b + 17.45); sp2.stop(b + 17.45);
      this.sources.push(sp, sp2);
    } catch { /* ignore */ }
    this.noise({ t: 15.8, dur: 1.4, peak: 0.06, f0: 110, f1: 900, type: 'lowpass', q: 1.4, attack: 0.5, send: 0.15 });
    this.tone({ f0: 28, f1: 47, t: 15.8, dur: 1.35, peak: 0.065, attack: 0.5, send: 0.15 });
    this.clunk(16.22, 0.12, -0.4);
    this.clunk(16.68, 0.13, 0.4);
    this.noise({ t: 16.22, dur: 0.22, peak: 0.045, f0: 1800, f1: 700, type: 'bandpass', q: 1.2, pan: -0.4, send: 0.35 });
    this.clunk(17.04, 0.18, 0);
    // ignition boom + sustained roar
    this.tone({ f0: 86, f1: 26, t: 17.02, dur: 2.6, peak: 0.42, attack: 0.02, lowpass: 240, send: 0.15 });
    this.tone({ f0: 38, t: 17.02, dur: 3.2, peak: 0.2, attack: 0.05, send: 0.1 });
    this.noise({ t: 17.0, dur: 3.0, peak: 0.24, f0: 1400, f1: 130, type: 'lowpass', q: 1.1, attack: 0.045, send: 0.22 });
    this.noise({ t: 17.0, dur: 0.28, peak: 0.1, f0: 2400, f1: 1200, type: 'highpass', attack: 0.01, send: 0.3 });
    try {
      const eng = ctx.createGain();
      eng.gain.setValueAtTime(0.0001, b + 17.0);
      eng.gain.exponentialRampToValueAtTime(0.065, b + 17.5);
      eng.gain.setValueAtTime(0.065, b + E - 1.0);
      eng.gain.linearRampToValueAtTime(0.0001, b + E + 0.25);
      this.out(eng, 0.2);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 230;
      lp.Q.value = 2.4;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 6.3;
      const lg = ctx.createGain();
      lg.gain.value = 0.02;
      lfo.connect(lg);
      lg.connect(eng.gain);
      for (const f of [52.0, 52.7, 78.2]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = 0.32;
        o.connect(g); g.connect(lp);
        o.start(b + 17.0); o.stop(end);
        this.sources.push(o);
      }
      lp.connect(eng);
      lfo.start(b + 17.0); lfo.stop(end);
      this.sources.push(lfo);
    } catch { /* ignore */ }
    [146.83, 293.66, 440, 587.33, 880].forEach((f, i) => {
      this.tone({ f0: f, t: 17.42 + i * 0.06, dur: 3.6, peak: 0.034 - i * 0.004, attack: 0.28, send: 0.8 });
    });
    this.tone({ f0: 659.25, t: 18.1, dur: 2.8, peak: 0.016, attack: 0.5, send: 0.9 });
    this.noise({ t: 17.5, dur: 2.2, peak: 0.02, f0: 5200, f1: 7200, type: 'highpass', attack: 0.8, send: 0.8 });
    this.clunk(18.12, 0.08, 0.55);
    this.clunk(18.64, 0.07, -0.5);

    // ------------------------------------------------------------ final fade (start slightly before END)
    try {
      const m = this.master!;
      m.gain.setValueAtTime(0.82, b + 19.9);
      m.gain.linearRampToValueAtTime(0.0001, b + E + 0.2);
    } catch { /* ignore */ }
  }
}
