// Stadium audio (WebAudio). The crowd is recordings of real people; the whistle,
// hits, kicks, horn and UI blips are synthesized.

// Crowd recordings, all public domain (CC0) from freesound.org, trimmed and leveled:
// murmur 691975 (bmadore), cheering and cheer-1 397434 (FoolBoyMedia), cheer-2 328623
// (timmyg62, a college football game), cheer-3 130568 (benfree), groan 763880
// (ShangusBurger), ooh 324897.
const CLIPS = ["murmur", "cheering", "cheer-1", "cheer-2", "cheer-3", "groan", "ooh"];
// Each loop file repeats its first half second at the end, so looping between
// these points has no gap or click whatever padding the MP3 decoder adds.
const LOOP_IN = 0.2;
const LOOPS = { murmur: 17.5, cheering: 9.5 };
// How loud the crowd is when you're the home team, the away team, or neither.
const CROWD_VOL = { home: 1.3, away: 0.55, neutral: 0.9 };

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = 0.7;
    this.crowdVol = CROWD_VOL.neutral;
    this.duck = 1;         // the crowd is turned down a little while the commentators talk
    this.duckTo = 1;
    this.crowdLevel = 0.25;
    this.crowdTarget = 0.25;
    this.clips = {};
    // which recordings to load and from where (hockey sets its own)
    this.clipNames = CLIPS;
    this.clipUrl = (name) => `/games/sports/football/audio/${name}.mp3?v=1`;
    this.loops = LOOPS;
    this.lastCheer = -99;
    this.lastOoh = -99;
    this.cheerN = 0;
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
    // the crowd goes through its own gain so cheers and the background sit together
    this.crowdBus = ctx.createGain();
    this.crowdBus.gain.value = this.crowdVol;
    this.crowdBus.connect(this.master);
    this.murmurGain = ctx.createGain();
    this.cheeringGain = ctx.createGain();
    for (const g of [this.murmurGain, this.cheeringGain]) { g.gain.value = 0; g.connect(this.crowdBus); }
    this.loadCrowd();
    return true;
  }

  async loadCrowd() {
    await Promise.all(this.clipNames.map(async (name) => {
      try {
        const res = await fetch(this.clipUrl(name));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.arrayBuffer();
        this.clips[name] = await new Promise((ok, no) => this.ctx.decodeAudioData(data, ok, no));
      } catch (err) { console.warn(`Crowd sound ${name} didn't load.`, err); return; }
      // Two copies of each loop, one per side and at slightly different speeds,
      // so the crowd surrounds you and the repeat isn't noticeable.
      if (name === "murmur") { this.loopClip(name, this.murmurGain, 1, -0.6, 0); this.loopClip(name, this.murmurGain, 0.94, 0.6, 0.5); }
      if (name === "cheering") { this.loopClip(name, this.cheeringGain, 1, 0.6, 0); this.loopClip(name, this.cheeringGain, 0.93, -0.6, 0.5); }
    }));
  }

  panned(to, pan) {
    if (!this.ctx.createStereoPanner) return to;
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(to);
    return p;
  }

  loopClip(name, to, rate, pan, startAt) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.clips[name];
    src.loop = true;
    src.loopStart = LOOP_IN;
    src.loopEnd = LOOP_IN + this.loops[name];
    src.playbackRate.value = rate;
    src.connect(this.panned(to, pan));
    src.start(0, LOOP_IN + this.loops[name] * startAt);
  }

  // One crowd reaction. A second, slightly slower copy on the other side makes
  // a small group of people sound like a bigger one.
  react(name, gain, { wide = false, rate = 1 } = {}) {
    const buf = this.clips[name];
    if (!this.ready() || !buf) return;
    const t = this.ctx.currentTime;
    for (const [r, pan, delay] of wide ? [[1, -0.5, 0], [0.92, 0.5, 0.07], [1.07, 0.1, 0.13]] : [[1, (Math.random() - 0.5) * 0.6, 0]]) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate * r * (0.97 + Math.random() * 0.06);
      const g = this.ctx.createGain();
      g.gain.value = gain;
      src.connect(g); g.connect(this.panned(this.crowdBus, pan));
      src.start(t + delay);
    }
  }

  // sounds only play once a user gesture has started the audio context
  ready() { return !!this.ctx && this.ctx.state === "running"; }

  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }

  // side: "home", "away" or "neutral"
  setCrowdSide(side) {
    this.crowdVol = CROWD_VOL[side] ?? CROWD_VOL.neutral;
  }

  update(dt) {
    if (!this.ctx) return;
    this.crowdLevel += (this.crowdTarget - this.crowdLevel) * Math.min(1, dt * 2.5);
    this.crowdTarget += (0.22 - this.crowdTarget) * Math.min(1, dt * 0.35);
    this.duck += (this.duckTo - this.duck) * Math.min(1, dt * 6);
    this.crowdBus.gain.value = this.crowdVol * this.duck;
    // People chatting all the time; clapping, whistling and shouting comes in as it gets loud.
    const up = Math.max(0, this.crowdLevel - 0.2);
    this.murmurGain.gain.value = 0.3 + Math.min(0.2, up * 0.25);
    this.cheeringGain.gain.value = 0.02 + Math.min(0.55, up * 0.5);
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
    if (!this.ready()) return;
    // two scoring events in the same moment share one cheer
    const t = this.ctx.currentTime;
    if (t - this.lastCheer < 2.5) return;
    this.lastCheer = t;
    this.react(["cheer-1", "cheer-2", "cheer-3"][this.cheerN++ % 3], 0.75 * level);
  }
  groan() { this.crowd(0.35); this.react("groan", 0.4, { wide: true }); }
  // the crowd's "ooh" at a big hit
  ooh() {
    if (!this.ready() || this.ctx.currentTime - this.lastOoh < 6) return;
    this.lastOoh = this.ctx.currentTime;
    this.react("ooh", 0.25, { wide: true });
  }
  // A little beep for each of the last 10 real seconds. Called every frame of a game (both sports).
  // rate: how many seconds the game clock runs in one real second (hockey's is fast). The gap between beeps
  // is for when time is sped up, like while your pro is on the bench.
  countdown(match, rate = 1) {
    const s = Math.ceil(match.clock / rate), C = this.count;
    if (C?.match !== match || s > 10) { this.count = { match, s: Math.min(s, 11), at: C?.at ?? -1 }; return; }
    if (s < 1 || s >= C.s) return;
    C.s = s;
    if (!this.ready() || this.ctx.currentTime - C.at < 0.18) return;
    C.at = this.ctx.currentTime;
    this.tone({ freq: 1000, type: "triangle", peak: 0.22, a: 0.005, dec: 0.12 });
  }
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
