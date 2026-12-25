// Arena sound: recordings of real hockey crowds and goal horns, recordings of wood for the sticks, plus synthesized skates, boards and organ.
import { Audio as Base } from "../../football/js/audio.js";

// All public domain (CC0) from freesound.org, trimmed and leveled, from hockey arenas: murmur (layered over itself so no one
// voice stands out: audio/make-murmur.py) and ooh 706497, cheering
// and the cheers 706732, horn 702099 (all SEF7, an NHL arena in Vancouver), groan and boo 577098 (TRP, a Toronto game),
// horn-3 580524 (the_toilet_guy, a New York Islanders goal). horn-ship 420716 is a real ship (tierrafilm).
// The sticks (wav, so they start the instant they're played) are made by audio/make-sticks.py from CC0 recordings by rubberduck.
const STICKS = ["slap", "shot", "pass", "catch"].flatMap((k) => [1, 2, 3].map((n) => `${k}-${n}`));
const CLIPS = [...STICKS, "murmur", "cheering", "cheer-1", "cheer-2", "cheer-3", "groan", "ooh", "boo", "horn", "horn-3", "horn-ship"];
const HORN_CLIPS = { arena: "horn", triple: "horn-3", deep: "horn-ship" };
const HORN_VOL = 1.5;            // the loudest thing in the building

const N = (s) => ({ C: 261.6, D: 293.7, E: 329.6, F: 349.2, G: 392, A: 440, B: 493.9, c: 523.3, d: 587.3, e: 659.3, f: 698.5, g: 784 }[s]);
// short organ tunes: [note, beats]
const TUNES = [
  [["G", 1], ["c", 1], ["e", 1], ["g", 2], ["e", 1], ["g", 4]],
  [["C", 1], ["C", 1], ["G", 1], ["G", 1], ["A", 1], ["A", 1], ["G", 2], ["E", 1], ["F", 1], ["G", 3]],
  [["E", 1], ["G", 1], ["c", 2], ["B", 1], ["A", 1], ["G", 2], ["E", 1], ["G", 1], ["c", 3]],
  [["G", 1], ["G", 1], ["G", 1], ["c", 3], ["G", 1], ["c", 1], ["e", 4]],
];

export class Audio extends Base {
  constructor() {
    super();
    this.music = 0.4; this.hornStyle = "arena"; this.tune = 0;
    this.clipNames = CLIPS;
    this.clipUrl = (name) => `/games/sports/hockey/audio/${name}.${STICKS.includes(name) ? "wav?v=1" : "mp3?v=2"}`;
    this.loops = { murmur: 24, cheering: 10 };
  }
  ensure() {
    const fresh = !this.ctx, ok = super.ensure();
    if (ok && fresh) {            // a limiter, so a loud horn over a loud crowd doesn't crackle
      const c = this.ctx.createDynamicsCompressor();
      c.threshold.value = -4; c.knee.value = 4; c.ratio.value = 16; c.attack.value = 0.003; c.release.value = 0.2;
      this.master.disconnect(); this.master.connect(c); c.connect(this.ctx.destination);
    }
    return ok;
  }
  // The crowd is a faint hum until something happens, then swells and settles again.
  update(dt) {
    super.update(dt);
    if (!this.ctx) return;
    const up = Math.max(0, this.crowdLevel - 0.24);
    this.murmurGain.gain.value = 0.05 + Math.min(0.3, up * 0.45);
    this.cheeringGain.gain.value = Math.min(0.6, up * 0.6);
  }
  organ(notes, beat = 0.17, vol = 1) {
    let t = 0;
    for (const [n, b] of notes) {
      for (const [m, p] of [[1, 0.05], [2, 0.025], [0.5, 0.03]]) this.tone({ freq: N(n) * m, type: "square", peak: Math.max(0.0002, p * vol * this.music * 1.6), a: 0.015, dec: b * beat * 0.95, delay: t });
      t += b * beat;
    }
  }
  // now and then the crowd claps along afterwards
  playOrgan() {
    const T = TUNES[this.tune++ % TUNES.length];
    this.organ(T);
    if (this.tune % 2) this.claps(T.reduce((s, n) => s + n[1], 0) * 0.17 + 0.25);
  }
  // clap, clap, clap-clap-clap, twice
  claps(delay = 0) {
    if (!this.ready()) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    for (let r = 0; r < 2; r++) for (const at of [0, 0.42, 0.84, 1.05, 1.26]) for (let i = 0; i < 9; i++) {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = t0 + r * 2.1 + at + Math.random() * 0.045;
      src.buffer = this.noise; f.type = "bandpass"; f.frequency.value = 900 + Math.random() * 900; f.Q.value = 1.4;
      this.env(g, t, 0.002, 0.16, 0.05 + Math.random() * 0.05);
      src.connect(f); f.connect(g); g.connect(this.panned(this.crowdBus, Math.random() * 1.6 - 0.8));
      src.start(t, Math.random() * 1.5); src.stop(t + 0.15);
    }
  }
  // fans pounding on the glass
  glass(n = 7) { for (let i = 0; i < n; i++) this.tone({ freq: 85 + Math.random() * 45, type: "triangle", peak: 0.1 + Math.random() * 0.12, a: 0.004, dec: 0.12, slide: 0.7, delay: 0.1 + i * 0.12 + Math.random() * 0.07 }); }
  boo() { this.crowd(0.4); this.react("boo", 0.6, { wide: true }); }
  // The puck on a stick: one of the three recordings of that kind, a little different each time. False if they haven't loaded.
  // echo: how much of it comes back from around the arena.
  stick(kind, vol, echo = 0) {
    const n = this.stickN = ((this.stickN || 0) + 1 + Math.floor(Math.random() * 2)) % 3, buf = this.clips[`${kind}-${n + 1}`];
    if (!buf || !this.ready()) return !this.ctx;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf; src.playbackRate.value = 0.97 + Math.random() * 0.06; g.gain.value = vol;
    src.connect(g); g.connect(this.master);
    if (echo) { const e = this.ctx.createGain(); e.gain.value = echo; g.connect(e); e.connect(this.arena()); }
    src.start();
    return true;
  }
  // The echo of a big, hard, mostly empty space: the shot comes back off the glass and the far end, then rings on under the roof.
  arena() {
    if (this.echo) return this.echo;
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.round(sr * 2.2), buf = ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let low = 0, sum = 0;
      for (let i = Math.round(sr * 0.03); i < n; i++) {
        const t = i / sr, soft = 0.55 * Math.exp(-t * 2.2) + 0.08;      // the ring gets duller as it fades
        low += ((Math.random() * 2 - 1) - low) * soft;
        d[i] = low * Math.exp(-t / 0.42); sum += d[i] * d[i];
      }
      for (let i = 0; i < n; i++) d[i] *= 0.75 / Math.sqrt(sum);
      for (const [at, v] of [[0.047, 0.42], [0.083, 0.3], [0.142, 0.34], [0.235, 0.2]]) { const i = Math.round((at + ch * 0.006) * sr); for (let k = 0; k < 24; k++) d[i + k] += v * (Math.random() * 0.5 + 0.1) * (1 - k / 24) * (k % 3 ? 1 : -1); }
    }
    const c = ctx.createConvolver(); c.normalize = false; c.buffer = buf; c.connect(this.master);
    return (this.echo = c);
  }
  // harder the faster it goes
  shot(v, slap = false) {
    const k = Math.min(1, v / 40);
    if (!this.stick(slap ? "slap" : "shot", slap ? 0.85 + k * 0.3 : 0.45 + k * 0.35, slap ? 0.85 : 0.95)) this.knock(0.85, 0.4 + k * 0.25);
    this.noiseBurst({ freq: 1500, q: 0.8, peak: 0.03 + k * 0.03, a: 0.05, dec: 0.22, rate: 1.2 });       // the puck leaving over the ice
  }
  pass(v = 18) { const k = Math.min(1, v / 30); if (!this.stick("pass", 0.4 + k * 0.25, 0.25)) this.knock(1.05, 0.35); }
  // a pass arriving on the tape
  receive() { if (!this.stick("catch", 0.5, 0.18)) this.knock(0.72, 0.34); }
  // a loose puck picked up
  tap() { this.stick("catch", 0.22); }
  // Stands in until the recordings have loaded.
  knock(pitch, peak) {
    this.noiseBurst({ freq: 1900 * pitch, q: 1.1, peak: peak * 0.9, a: 0.001, dec: 0.035 });
    for (const [f, g, d] of [[410, 0.8, 0.06], [905, 0.5, 0.045], [1630, 0.26, 0.03]]) this.tone({ freq: f * pitch, type: "sine", peak: peak * g, a: 0.001, dec: d, slide: 0.92 });
  }
  boards(v) { const k = Math.min(1, v / 26); this.noiseBurst({ freq: 260, q: 0.8, type: "lowpass", peak: 0.2 + k * 0.5, dec: 0.16 }); this.tone({ freq: 110, peak: 0.12 + k * 0.25, dec: 0.14, slide: 0.7 }); }
  post() { for (const [f, p, d] of [[1240, 0.35, 0.9], [2480, 0.16, 0.6], [3310, 0.1, 0.4]]) this.tone({ freq: f, type: "sine", peak: p, a: 0.002, dec: d, slide: 0.995 }); }
  save(v) { this.noiseBurst({ freq: 420, q: 0.8, type: "lowpass", peak: 0.35 + Math.min(0.3, v / 120), dec: 0.12, rate: 0.8 }); }
  skate(k) { this.noiseBurst({ freq: 3400 + Math.random() * 900, q: 0.8, peak: 0.018 + k * 0.03, a: 0.03, dec: 0.12, rate: 1.3 }); }
  stop() { this.noiseBurst({ freq: 2800, q: 0.6, peak: 0.12, a: 0.02, dec: 0.25, rate: 1.1 }); }
  // the end of a period
  buzzer() { this.blast([196, 247, 392], 0.13, 1.5); }
  // a steady blast, unlike tone(), which starts fading right away
  blast(freqs, peak, len) {
    if (!this.ready()) return;
    const ctx = this.ctx, t = ctx.currentTime, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.05); g.gain.setValueAtTime(peak, t + len - 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(this.master);
    for (const f of freqs) for (const d of [-4, 4]) { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = d; o.connect(g); o.start(t); o.stop(t + len); }
  }
  goalHorn() {
    if (!this.ready()) return;
    const deep = this.hornStyle === "deep", buf = this.clips[HORN_CLIPS[this.hornStyle]] || this.clips.horn;
    this.stopHorn();
    this.glass(10);
    if (!buf) this.blast(deep ? [87, 130.8, 174.6] : [155.6, 233, 311], 0.3, 3.5);     // the recording hasn't loaded
    else {
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      src.buffer = buf; g.gain.value = HORN_VOL;
      src.connect(g); g.connect(this.master); src.start();
      this.hornOn = { src, g };
    }
    this.organAt = setTimeout(() => this.playOrgan(), (buf ? buf.duration : 3.5) * 1000 + 200);
  }
  // fades out a horn that's still going: the next face-off, or leaving the game
  stopHorn() {
    clearTimeout(this.organAt);
    const h = this.hornOn;
    this.hornOn = null;
    if (!h) return;
    const t = this.ctx.currentTime;
    h.g.gain.setValueAtTime(h.g.gain.value, t); h.g.gain.linearRampToValueAtTime(0, t + 0.4);
    try { h.src.stop(t + 0.45); } catch { /* it already ended */ }
  }
}
