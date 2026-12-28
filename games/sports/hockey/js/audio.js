// Arena sound: recordings of real hockey crowds and goal horns, recordings of wood for the sticks, plus synthesized skates, boards and organ.
import { Audio as Base } from "../../football/js/audio.js";

// All public domain (CC0) from freesound.org, all from hockey games. Cut by audio/make-crowd.py: murmur 268932 and 268938
// (Detroit's Joe Louis Arena, two recordings over each other so no one voice stands out), cheering 629884 (Montreal),
// cheer-1 268938, cheer-2 and ooh-3 398258 (New York's Madison Square Garden), ooh-1 and ooh-2 268932. As they were:
// cheer-3 and cheer-4 706732, horn 702099 (SEF7, Vancouver), groan and boo 577098 (TRP, a Toronto game),
// horn-3 580524 (the_toilet_guy, a New York Islanders goal). horn-ship 420716 is a real ship (tierrafilm).
// The sticks (wav, so they start the instant they're played) are made by audio/make-sticks.py from CC0 recordings by rubberduck,
// and the puck off the post by audio/make-post.py from a real metal post being hit.
const STICKS = ["slap", "shot", "pass", "catch", "post"].flatMap((k) => [1, 2, 3].map((n) => `${k}-${n}`));
const CLIPS = [...STICKS, "murmur", "cheering", "cheer-1", "cheer-2", "cheer-3", "cheer-4", "groan", "ooh-1", "ooh-2", "ooh-3", "boo", "horn", "horn-3", "horn-ship"];
const HORN_CLIPS = { arena: "horn", triple: "horn-3", deep: "horn-ship" };
const HORN_VOL = 1.5;            // the loudest thing in the building, except while the commentators talk (HORN_TALK)
const HORN_TALK = { vol: 0.45, cut: -15 };   // then it's turned down, most of all (dB) above its boom, where words are heard
// A home goal: how much louder the crowd gets, for how long (seconds, then it dies down), and what's taken out of it (dB)
// around 2 kHz while the commentators talk. That leaves room for their words without turning the whole roar down.
const ROAR = { vol: 1.7, hold: 7, fade: 3, talk: 0.7, cut: -18 };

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
    this.clipUrl = (name) => `/games/sports/hockey/audio/${name}.${STICKS.includes(name) ? "wav?v=2" : "mp3?v=3"}`;
    this.loops = { murmur: 16, cheering: 14 };
    this.talk = 0;                 // how far the horn and the roar have made way for the commentators, 0 to 1
    this.roar = 0;                 // seconds left of the roar after a home goal
    this.buzz = 0;                 // how close the home team is to scoring, 0 to 1
  }
  ensure() {
    const fresh = !this.ctx, ok = super.ensure();
    if (ok && fresh) {            // a limiter, so a loud horn over a loud crowd doesn't crackle
      const c = this.ctx.createDynamicsCompressor();
      c.threshold.value = -4; c.knee.value = 4; c.ratio.value = 16; c.attack.value = 0.003; c.release.value = 0.2;
      this.master.disconnect(); this.master.connect(c); c.connect(this.ctx.destination);
      this.hornBus = this.ctx.createGain(); this.hornTone = this.ctx.createBiquadFilter();
      this.hornTone.type = "highshelf"; this.hornTone.frequency.value = 450; this.hornTone.gain.value = 0;
      this.hornBus.connect(this.hornTone); this.hornTone.connect(this.master);
      this.crowdTone = this.ctx.createBiquadFilter();
      this.crowdTone.type = "peaking"; this.crowdTone.frequency.value = 2000; this.crowdTone.Q.value = 0.5; this.crowdTone.gain.value = 0;
      this.crowdBus.disconnect(); this.crowdBus.connect(this.crowdTone); this.crowdTone.connect(this.master);
    }
    return ok;
  }
  // The building is full whichever team you are, and only a little louder when it's yours.
  setCrowdSide(side) { this.roar = 0; this.crowdVol = side === "home" ? 1.25 : side === "away" ? 1.05 : 0.8; }
  // The crowd is always there, gets louder as the home team closes in on the net, and roars when something happens.
  update(dt) {
    super.update(dt);
    if (!this.ctx) return;
    this.crowdTarget = Math.max(this.crowdTarget, 0.22 + this.buzz * 0.42);
    const up = Math.max(0, this.crowdLevel - 0.22);
    // out of the way fast, back slowly, so it doesn't jump up between two lines
    const to = this.duckTo < 1 ? 1 : 0;
    this.talk += (to - this.talk) * Math.min(1, dt * (to ? 14 : 1.6));
    this.hornBus.gain.value = 1 - this.talk * (1 - HORN_TALK.vol); this.hornTone.gain.value = this.talk * HORN_TALK.cut;
    const everyday = this.crowdBus.gain.value * (1 - this.talk * Math.min(0.72, up * 1.1));     // only a loud crowd makes way, not the everyday one
    this.roar = Math.max(0, this.roar - dt);
    const goal = Math.min(1, this.roar / ROAR.fade);
    this.crowdBus.gain.value = everyday + (this.crowdVol * ROAR.vol * (1 - this.talk * (1 - ROAR.talk)) - everyday) * goal;
    this.crowdTone.gain.value = this.talk * goal * ROAR.cut;
    if (goal) this.crowdTarget = Math.max(this.crowdTarget, 1.4 * goal);
    this.murmurGain.gain.value = 0.85 + Math.min(0.6, up * 0.9);
    this.cheeringGain.gain.value = 0.12 + Math.min(0.9, up * 0.95);
  }
  cheer(level = 1) {
    this.crowd(Math.min(1.4, 0.6 + level));
    if (!this.ready() || this.ctx.currentTime - this.lastCheer < 2.5) return;
    this.lastCheer = this.ctx.currentTime;
    // a goal: the roar itself, with applause under it
    if (level >= 1) { this.react("cheer-1", 0.6, { wide: true }); this.react(this.cheerN++ % 2 ? "cheer-3" : "cheer-4", 0.6); }
    else this.react(["cheer-2", "cheer-3", "cheer-4"][this.cheerN++ % 3], 0.75 * level);
  }
  // "Ohhh!": a near miss, a big save or a big hit
  ooh() {
    this.crowd(0.6);
    if (!this.ready() || this.ctx.currentTime - this.lastOoh < 3) return;
    this.lastOoh = this.ctx.currentTime;
    this.oohN = ((this.oohN || 0) + 1 + Math.floor(Math.random() * 2)) % 3;
    this.react(`ooh-${this.oohN + 1}`, 0.75, { rate: 0.98 });
  }
  groan() { this.crowd(0.35); this.react("groan", 0.6, { wide: true }); }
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
  boo() { this.crowd(0.4); this.react("boo", 0.8, { wide: true }); }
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
  // off the post or crossbar: louder the harder it was shot, and it rings around the building
  post(v = 30) {
    if (this.stick("post", 0.22 + Math.min(1, Math.max(0, (v - 8) / 32)) ** 1.6 * 1.15, 0.5)) return;
    for (const [f, p, d] of [[1240, 0.35, 0.9], [2480, 0.16, 0.6], [3310, 0.1, 0.4]]) this.tone({ freq: f, type: "sine", peak: p, a: 0.002, dec: d, slide: 0.995 });
  }
  save(v) { this.noiseBurst({ freq: 420, q: 0.8, type: "lowpass", peak: 0.35 + Math.min(0.3, v / 120), dec: 0.12, rate: 0.8 }); }
  skate(k) { this.noiseBurst({ freq: 3400 + Math.random() * 900, q: 0.8, peak: 0.018 + k * 0.03, a: 0.03, dec: 0.12, rate: 1.3 }); }
  stop() { this.noiseBurst({ freq: 2800, q: 0.6, peak: 0.12, a: 0.02, dec: 0.25, rate: 1.1 }); }
  // the end of a period
  buzzer() { this.blast([196, 247, 392], 0.13, 1.5); }
  // a steady blast, unlike tone(), which starts fading right away
  blast(freqs, peak, len, out = this.master) {
    if (!this.ready()) return;
    const ctx = this.ctx, t = ctx.currentTime, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.05); g.gain.setValueAtTime(peak, t + len - 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(out);
    for (const f of freqs) for (const d of [-4, 4]) { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = d; o.connect(g); o.start(t); o.stop(t + len); }
  }
  goalHorn() {
    if (!this.ready()) return;
    const deep = this.hornStyle === "deep", buf = this.clips[HORN_CLIPS[this.hornStyle]] || this.clips.horn;
    this.stopHorn();
    this.glass(10);
    this.roar = ROAR.hold + ROAR.fade;
    if (!buf) this.blast(deep ? [87, 130.8, 174.6] : [155.6, 233, 311], 0.3, 3.5, this.hornBus);     // the recording hasn't loaded
    else {
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      src.buffer = buf; g.gain.value = HORN_VOL;
      src.connect(g); g.connect(this.hornBus); src.start();
      this.hornOn = { src, g };
    }
    this.organAt = setTimeout(() => this.playOrgan(), (buf ? buf.duration : 3.5) * 1000 + 200);
  }
  // fades out a horn that's still going: the next face-off, or leaving the game
  stopHorn() {
    clearTimeout(this.organAt);
    this.roar = Math.min(this.roar, ROAR.fade);          // and the roar dies down
    const h = this.hornOn;
    this.hornOn = null;
    if (!h) return;
    const t = this.ctx.currentTime;
    h.g.gain.setValueAtTime(h.g.gain.value, t); h.g.gain.linearRampToValueAtTime(0, t + 0.4);
    try { h.src.stop(t + 0.45); } catch { /* it already ended */ }
  }
}
