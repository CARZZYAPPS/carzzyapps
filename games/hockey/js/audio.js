// Arena sound: football's crowd recordings, plus hockey's own sticks, skates, boards, horns and organ (all synthesized).
import { Audio as Base } from "../../football/js/audio.js";

const N = (s) => ({ C: 261.6, D: 293.7, E: 329.6, F: 349.2, G: 392, A: 440, B: 493.9, c: 523.3, d: 587.3, e: 659.3, f: 698.5, g: 784 }[s]);
// short organ tunes: [note, beats]
const TUNES = [
  [["G", 1], ["c", 1], ["e", 1], ["g", 2], ["e", 1], ["g", 4]],
  [["C", 1], ["C", 1], ["G", 1], ["G", 1], ["A", 1], ["A", 1], ["G", 2], ["E", 1], ["F", 1], ["G", 3]],
  [["E", 1], ["G", 1], ["c", 2], ["B", 1], ["A", 1], ["G", 2], ["E", 1], ["G", 1], ["c", 3]],
  [["G", 1], ["G", 1], ["G", 1], ["c", 3], ["G", 1], ["c", 1], ["e", 4]],
];

export class Audio extends Base {
  constructor() { super(); this.music = 0.4; this.hornStyle = "arena"; this.tune = 0; }
  organ(notes, beat = 0.17, vol = 1) {
    let t = 0;
    for (const [n, b] of notes) {
      for (const [m, p] of [[1, 0.05], [2, 0.025], [0.5, 0.03]]) this.tone({ freq: N(n) * m, type: "square", peak: Math.max(0.0002, p * vol * this.music * 1.6), a: 0.015, dec: b * beat * 0.95, delay: t });
      t += b * beat;
    }
  }
  playOrgan() { this.organ(TUNES[this.tune++ % TUNES.length]); }
  // the puck on a stick, harder the faster it goes
  shot(v) { const k = Math.min(1, v / 40); this.noiseBurst({ freq: 1700, q: 1.4, peak: 0.2 + k * 0.45, dec: 0.05 + k * 0.05 }); this.tone({ freq: 240, type: "triangle", peak: 0.2 + k * 0.35, dec: 0.07, slide: 0.5 }); }
  pass() { this.noiseBurst({ freq: 2100, q: 2, peak: 0.16, dec: 0.04 }); this.tone({ freq: 380, type: "triangle", peak: 0.08, dec: 0.04, slide: 0.7 }); }
  tap() { this.noiseBurst({ freq: 2600, q: 2.5, peak: 0.1, dec: 0.03 }); }
  boards(v) { const k = Math.min(1, v / 26); this.noiseBurst({ freq: 260, q: 0.8, type: "lowpass", peak: 0.2 + k * 0.5, dec: 0.16 }); this.tone({ freq: 110, peak: 0.12 + k * 0.25, dec: 0.14, slide: 0.7 }); }
  post() { for (const [f, p, d] of [[1240, 0.35, 0.9], [2480, 0.16, 0.6], [3310, 0.1, 0.4]]) this.tone({ freq: f, type: "sine", peak: p, a: 0.002, dec: d, slide: 0.995 }); }
  save(v) { this.noiseBurst({ freq: 420, q: 0.8, type: "lowpass", peak: 0.35 + Math.min(0.3, v / 120), dec: 0.12, rate: 0.8 }); }
  skate(k) { this.noiseBurst({ freq: 3400 + Math.random() * 900, q: 0.8, peak: 0.018 + k * 0.03, a: 0.03, dec: 0.12, rate: 1.3 }); }
  stop() { this.noiseBurst({ freq: 2800, q: 0.6, peak: 0.12, a: 0.02, dec: 0.25, rate: 1.1 }); }
  // the end of a period
  buzzer() { for (const f of [196, 247, 392]) this.tone({ freq: f, type: "sawtooth", peak: 0.09, a: 0.02, dec: 1.3 }); }
  goalHorn() {
    const deep = this.hornStyle === "deep";
    for (let k = 0; k < 2; k++) for (const f of deep ? [87, 130.8, 174.6] : [155.6, 233, 311]) this.tone({ freq: f, type: "sawtooth", peak: deep ? 0.17 : 0.12, a: 0.08, dec: 1.7, delay: k * 1.9 });
    setTimeout(() => this.playOrgan(), 3900);
  }
}
