// All the sounds, made in the browser: engines, tires, wind, nitro, coins and crashes.
import { clamp, lerp } from "./engine/util.js";
import { thrust } from "./render/rides.js";

// How each engine sounds: pitch, how rough, how bright.
const VOICES = {
  pebble: [1.12, 0.2, 900], dusty: [0.74, 0.55, 700], comet: [1.2, 0.3, 1250], brawler: [0.66, 0.8, 950], zephyr: [1.34, 0.32, 1450], phantom: [1.55, 0.42, 1900], vortex: [2.25, 0.3, 2700],
};
const GEARS = [0, 0.2, 0.36, 0.53, 0.71, 0.88, 1.32];

export class Sound {
  constructor(volume) { this.volume = volume; this.ctx = null; this.on = false; }

  // Browsers only allow sound after a click or key press.
  wake() {
    if (this.ctx) { if (this.ctx.state === "suspended" && !this.hidden) this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.out = c.createGain();
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8;
    this.out.connect(lim).connect(c.destination);
    this.setVolume(this.volume);
    const len = c.sampleRate * 2, buf = (this.noise = c.createBuffer(1, len, c.sampleRate)), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.loops = { wind: this.loop("bandpass", 500, 0.5), tires: this.loop("bandpass", 1050, 5), dirt: this.loop("lowpass", 260, 0.7), nitro: this.loop("bandpass", 1700, 0.8), rumble: this.loop("lowpass", 95, 1.6), crackle: this.loop("bandpass", 420, 0.6) };
    this.mine = this.engine(); this.other = this.engine();
  }
  setVolume(v) { this.volume = v; if (this.ctx) this.out.gain.setTargetAtTime((v / 100) ** 1.5 * 0.9, this.ctx.currentTime, 0.03); }
  hide(on) { this.hidden = on; if (this.ctx) (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); }

  loop(type, freq, q) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    s.connect(f).connect(g).connect(this.out); s.start(0, Math.random());
    return { f, g };
  }
  engine() {
    const c = this.ctx, g = c.createGain(), f = c.createBiquadFilter(), shape = c.createWaveShaper(), pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    const curve = new Float32Array(257); for (let i = 0; i < 257; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.6); }
    shape.curve = curve; f.type = "lowpass"; f.Q.value = 1.1; g.gain.value = 0;
    const osc = [["sawtooth", 1, 0.34], ["sawtooth", 0.5, 0.36], ["square", 1.5, 0.1], ["triangle", 0.25, 0.4]].map(([type, k, a]) => { const o = c.createOscillator(), v = c.createGain(); o.type = type; o.frequency.value = 50; v.gain.value = a; o.connect(v).connect(shape); o.start(); return { o, k, v, a }; });
    // the uneven beat of an engine turning over
    const beat = c.createOscillator(), depth = c.createGain(), amp = c.createGain(); beat.frequency.value = 12; depth.gain.value = 0.2; amp.gain.value = 0.8; beat.connect(depth).connect(amp.gain); beat.start();
    shape.connect(amp).connect(f).connect(g).connect(pan).connect(this.out);
    return { g, f, osc, beat, depth, pan };
  }
  runEngine(E, car, level, pan = 0) {
    const t = this.ctx.currentTime, [pitch, rough, bright] = VOICES[car.carId] || VOICES.pebble, r = clamp(Math.abs(car.speed) / car.phys.top, 0, 1.31);
    let gear = 1; while (gear < GEARS.length - 1 && r > GEARS[gear]) gear++;
    const within = clamp((r - GEARS[gear - 1]) / (GEARS[gear] - GEARS[gear - 1]), 0, 1), want = car.gas || r > 0.03 ? 0.42 + 0.58 * within * (gear === 1 ? 1 : 0.62) + (gear > 1 ? 0.2 : 0) : car.rev ? 0.75 : 0.28;
    E.rpm = lerp(E.rpm ?? 0.28, want + (car.burning ? 0.08 : 0), 0.22);
    const hz = 118 * pitch * E.rpm;
    for (const { o, k } of E.osc) o.frequency.setTargetAtTime(hz * k, t, 0.025);
    E.beat.frequency.setTargetAtTime(hz * 0.25, t, 0.03); E.depth.gain.setTargetAtTime(0.12 + rough * 0.3, t, 0.1);
    E.f.frequency.setTargetAtTime(bright * (0.45 + E.rpm * 0.9) * (car.gas ? 1.25 : 0.7), t, 0.05);
    E.g.gain.setTargetAtTime(level * (car.gas ? 1 : 0.55), t, 0.05);
    if (E.pan.pan) E.pan.pan.setTargetAtTime(clamp(pan, -0.8, 0.8), t, 0.08);
  }

  // Every frame of a race.
  drive(race, quiet) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, m = race.me, k = quiet ? 0 : 1, set = (n, v, f) => { const q = this.loops[n]; q.g.gain.setTargetAtTime(v * k, t, 0.06); if (f) q.f.frequency.setTargetAtTime(f, t, 0.08); };
    m.rev = race.phase === "countdown" && race.revving;
    this.runEngine(this.mine, m, 0.17 * k * (race.phase === "done" ? 0.45 : 1));
    let near = null, nd = 60;
    for (const c of race.cars) { if (c === m || c.track !== m.track || c.ride || m.ride) continue; const d = Math.hypot(c.x - m.x, c.z - m.z); if (d < nd) { nd = d; near = c; } }
    if (near) this.runEngine(this.other, near, 0.1 * k * (1 - nd / 60) ** 1.6, ((near.x - m.x) * -Math.cos(m.yaw) + (near.z - m.z) * Math.sin(m.yaw)) / 9); else this.other.g.gain.setTargetAtTime(0, t, 0.1);
    const v = Math.abs(m.speed), slip = m.ground ? clamp((Math.abs(m.slide) - 0.1) * 3.4, 0, 1) * clamp(v / 18, 0, 1) : 0, soft = race.track.map.id === "frost";
    if (m.ride) {       // jet or rocket engines
      const F = m.ride.flight, leg = F.leg, on = clamp(m.ride.in / 1.2, 0, 1), T = thrust(F) * on, rocket = leg.kind === "rocket" && F.off < leg.ride.cut ? 1 : 0, open = F.off > F.aboard[0].out - 2.2 ? 1 : 0;
      this.runEngine(this.mine, m, m.ride.in < 3 ? 0.05 : 0);
      set("wind", 0.05 * T + 0.34 * open, open ? 850 : 600); set("tires", 0);
      set("dirt", (0.3 + 0.7 * rocket) * T, 170 + 150 * T); set("rumble", (0.7 + 1.5 * rocket) * T * T, 70 + 60 * T);
      set("nitro", leg.kind === "plane" ? 0.16 * T : 0.14 * T, leg.kind === "plane" ? 900 + 1700 * T : 620); set("crackle", rocket * T * T * (0.35 + 0.5 * Math.random()), 380);
      return;
    }
    set("rumble", 0); set("crackle", 0);
    set("wind", clamp((v - 14) / 70, 0, 1) ** 1.6 * 0.2, 380 + v * 11);
    set("tires", m.off ? 0 : slip * (soft ? 0.12 : 0.3), soft ? 620 : 930 + v * 4 + slip * 160);
    set("dirt", m.off && m.ground ? clamp(v / 26, 0, 1) * 0.6 : 0, 260);
    set("nitro", m.burning ? 0.3 : m.pad > 0.2 ? 0.2 : 0, 1100 + v * 16);
  }
  quiet() { if (!this.ctx) return; const t = this.ctx.currentTime; for (const q of Object.values(this.loops)) q.g.gain.setTargetAtTime(0, t, 0.05); this.mine.g.gain.setTargetAtTime(0, t, 0.06); this.other.g.gain.setTargetAtTime(0, t, 0.06); }

  // ---------- Short sounds ----------
  tone(freq, { at = 0, len = 0.16, type = "triangle", vol = 0.2, to } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.03);
  }
  burst(freq, { at = 0, len = 0.2, vol = 0.3, q = 0.8, type = "lowpass", to } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + len + 0.03);
  }
  coin(streak, big) { const k = 2 ** (Math.min(streak, 7) / 12); this.tone(988 * k, { len: 0.07, vol: 0.13, type: "square" }); this.tone(1319 * k, { at: 0.06, len: big ? 0.5 : 0.26, vol: 0.14, type: "square" }); if (big) { this.tone(1661 * k, { at: 0.13, len: 0.5, vol: 0.12 }); this.tone(1976 * k, { at: 0.2, len: 0.6, vol: 0.12 }); } }
  count() { this.tone(440, { len: 0.28, vol: 0.28, type: "square" }); }
  go() { this.tone(880, { len: 0.7, vol: 0.28, type: "square" }); this.tone(1320, { len: 0.7, vol: 0.12 }); }
  lap() { [784, 988, 1175].forEach((f, i) => this.tone(f, { at: i * 0.09, len: 0.3, vol: 0.18 })); }
  finish(place) { const up = place <= 3 ? [523, 659, 784, 1047, 1319] : [523, 494, 440]; up.forEach((f, i) => { this.tone(f, { at: i * 0.12, len: 0.5, vol: 0.2 }); this.tone(f / 2, { at: i * 0.12, len: 0.5, vol: 0.12, type: "square" }); }); if (place === 1) for (const f of [784, 1047, 1319]) this.tone(f, { at: 0.66, len: 1.3, vol: 0.13 }); }
  hit(hard) { this.burst(700 + hard * 900, { len: 0.16 + hard * 0.16, vol: 0.2 + hard * 0.5 }); this.tone(130, { to: 46, len: 0.2, vol: 0.2 + hard * 0.35, type: "sine" }); }
  scrape(hard) { this.hit(hard * 0.8); this.burst(2600, { type: "bandpass", q: 3, len: 0.22, vol: 0.12 + hard * 0.2, to: 1500 }); }
  land(hard) { this.burst(260, { len: 0.16, vol: 0.2 + hard * 0.4 }); }
  boost() { this.burst(500, { type: "bandpass", to: 3600, len: 0.5, vol: 0.4 }); this.tone(170, { to: 620, len: 0.4, vol: 0.12, type: "sawtooth" }); }
  // Rides.
  alarm() { for (let i = 0; i < 3; i++) { this.tone(620, { at: i * 0.52, len: 0.24, vol: 0.1, type: "square" }); this.tone(466, { at: i * 0.52 + 0.26, len: 0.24, vol: 0.1, type: "square" }); } this.burst(240, { type: "bandpass", q: 4, len: 1.4, vol: 0.4, to: 330 }); }
  clunk() { this.burst(170, { len: 0.4, vol: 0.9 }); this.tone(74, { to: 38, len: 0.42, vol: 0.5, type: "sine" }); this.burst(1900, { type: "bandpass", q: 5, len: 0.08, vol: 0.3 }); }
  spool() { this.tone(110, { to: 520, len: 2.6, vol: 0.09, type: "sawtooth" }); this.burst(300, { type: "bandpass", q: 2, to: 2400, len: 2.8, vol: 0.25 }); }
  ignite() { this.burst(120, { len: 2.2, vol: 1, to: 60 }); this.burst(900, { len: 1.1, vol: 0.7, to: 140 }); this.tone(58, { to: 26, len: 1.6, vol: 0.6, type: "sine" }); }
  opened() { this.burst(300, { type: "bandpass", to: 1500, q: 1, len: 1, vol: 0.6 }); this.clunk(); }
  gone() { this.burst(1300, { type: "bandpass", to: 260, len: 0.38, vol: 0.4 }); }
  level() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => { this.tone(f, { at: i * 0.075, len: 0.45, vol: 0.15, type: "square" }); this.tone(f * 1.5, { at: i * 0.075, len: 0.45, vol: 0.07 }); }); }
  click() { this.tone(660, { len: 0.05, vol: 0.1 }); }
  buy() { [659, 880, 1109, 1319].forEach((f, i) => this.tone(f, { at: i * 0.07, len: 0.34, vol: 0.16, type: "square" })); this.burst(5200, { type: "highpass", len: 0.22, vol: 0.1, at: 0.02 }); }
  wrench() { for (const at of [0, 0.07, 0.14]) this.burst(2400, { type: "bandpass", q: 6, len: 0.05, vol: 0.5, at }); this.tone(520, { at: 0.2, len: 0.12, vol: 0.16, type: "square" }); this.tone(784, { at: 0.29, len: 0.26, vol: 0.16, type: "square" }); }
  no() { this.tone(196, { len: 0.16, vol: 0.18, type: "square" }); this.tone(165, { at: 0.1, len: 0.2, vol: 0.18, type: "square" }); }
  tally() { this.tone(1480, { len: 0.035, vol: 0.05, type: "square" }); }
}
