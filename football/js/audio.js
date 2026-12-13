// Synthesised stadium audio (WebAudio): crowd bed, cheers, whistle, hits, kicks, horn, UI blips.
export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = 0.7;
    this.crowdLevel = 0.25;
    this.crowdTarget = 0.25;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.vol;
    this.master.connect(ctx.destination);
    // noise buffer
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
    this.noise = buf;
    // crowd bed: two filtered noise loops
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0;
    this.crowdGain.connect(this.master);
    for (const [f, q] of [[450, 0.6], [1400, 0.9]]) {
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      src.playbackRate.value = 0.8 + Math.random() * 0.3;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q;
      src.connect(bp); bp.connect(this.crowdGain);
      src.start();
    }
    return true;
  }

  // sounds only play once a user gesture has started the audio context
  ready() { return !!this.ctx && this.ctx.state === "running"; }

  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }

  update(dt) {
    if (!this.ctx) return;
    this.crowdLevel += (this.crowdTarget - this.crowdLevel) * Math.min(1, dt * 2.5);
    this.crowdTarget += (0.22 - this.crowdTarget) * Math.min(1, dt * 0.35);
    this.crowdGain.gain.value = this.crowdLevel * 0.55;
  }

  crowd(level) { this.crowdTarget = Math.max(this.crowdTarget, level); }

  env(node, t, a, peak, dec) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  noiseBurst({ freq = 800, q = 1, type = "bandpass", peak = 0.5, a = 0.005, dec = 0.2, rate = 1 }) {
    if (!this.ready()) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise; src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    this.env(g, t, a, peak, dec);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 1.5); src.stop(t + a + dec + 0.05);
  }

  tone({ freq = 440, type = "sine", peak = 0.3, a = 0.01, dec = 0.3, slide = 0, delay = 0 }) {
    if (!this.ready()) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + a + dec);
    const g = ctx.createGain();
    this.env(g, t, a, peak, dec);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + a + dec + 0.05);
  }

  whistle() {
    if (!this.ready()) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (const f of [2750, 3180]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 38;
      const lg = ctx.createGain(); lg.gain.value = 120;
      lfo.connect(lg); lg.connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      g.gain.setValueAtTime(0.09, t + 0.32);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g); g.connect(this.master);
      o.start(t); lfo.start(t); o.stop(t + 0.5); lfo.stop(t + 0.5);
    }
  }

  hit(power = 0.7) {
    this.noiseBurst({ freq: 180 + power * 120, q: 0.7, type: "lowpass", peak: 0.35 + power * 0.45, dec: 0.18 + power * 0.1, rate: 0.6 });
    this.tone({ freq: 95, type: "sine", peak: 0.25 + power * 0.35, dec: 0.16, slide: 0.5 });
    if (power > 0.9) this.noiseBurst({ freq: 2400, q: 2, peak: 0.12, dec: 0.08 });
  }
  kick() { this.tone({ freq: 140, type: "triangle", peak: 0.5, dec: 0.12, slide: 0.4 }); this.noiseBurst({ freq: 1200, q: 1.5, peak: 0.25, dec: 0.06 }); }
  catch() { this.tone({ freq: 220, type: "sine", peak: 0.22, dec: 0.08, slide: 0.7 }); this.noiseBurst({ freq: 900, q: 1.2, peak: 0.15, dec: 0.05 }); }
  thud() { this.noiseBurst({ freq: 300, q: 0.8, type: "lowpass", peak: 0.2, dec: 0.12 }); }
  snap() { this.noiseBurst({ freq: 700, q: 3, peak: 0.25, dec: 0.08, rate: 1.4 }); this.tone({ freq: 180, type: "sawtooth", peak: 0.07, dec: 0.09, slide: 0.8 }); }
  doink() { this.tone({ freq: 620, type: "triangle", peak: 0.4, dec: 0.5, slide: 0.98 }); this.tone({ freq: 930, type: "sine", peak: 0.2, dec: 0.4 }); }
  horn() {
    for (const [f, d] of [[233, 0], [294, 0], [349, 0]]) this.tone({ freq: f, type: "sawtooth", peak: 0.09, a: 0.04, dec: 1.1, delay: d });
  }
  cheer(level = 1) {
    this.crowd(Math.min(1.4, 0.6 + level));
    this.noiseBurst({ freq: 1100, q: 0.5, peak: 0.25 * level, a: 0.15, dec: 1.8, rate: 1.1 });
  }
  groan() { this.crowd(0.5); this.noiseBurst({ freq: 260, q: 0.6, peak: 0.2, a: 0.1, dec: 1.2, rate: 0.7 }); }
  flag() { this.tone({ freq: 880, type: "square", peak: 0.06, dec: 0.08 }); this.tone({ freq: 660, type: "square", peak: 0.06, dec: 0.12, delay: 0.1 }); }
  ui(kind = "click") {
    if (kind === "click") this.tone({ freq: 660, type: "triangle", peak: 0.08, dec: 0.05 });
    else if (kind === "move") this.tone({ freq: 520, type: "sine", peak: 0.05, dec: 0.04 });
    else if (kind === "confirm") { this.tone({ freq: 523, type: "triangle", peak: 0.1, dec: 0.08 }); this.tone({ freq: 784, type: "triangle", peak: 0.1, dec: 0.14, delay: 0.07 }); }
    else if (kind === "back") this.tone({ freq: 392, type: "triangle", peak: 0.08, dec: 0.08, slide: 0.8 });
    else if (kind === "level") [523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, type: "triangle", peak: 0.12, dec: 0.25, delay: i * 0.1 }));
    else if (kind === "meter") this.tone({ freq: 1040, type: "square", peak: 0.05, dec: 0.05 });
  }
  // stadium organ "charge" riff
  charge() {
    const notes = [392, 523, 659, 784, 659, 784];
    const times = [0, 0.16, 0.32, 0.48, 0.78, 0.94];
    notes.forEach((f, i) => this.tone({ freq: f, type: "square", peak: 0.06, a: 0.01, dec: i === 5 ? 0.5 : 0.13, delay: times[i] }));
    setTimeout(() => this.crowd(0.9), 1100);
  }
}
