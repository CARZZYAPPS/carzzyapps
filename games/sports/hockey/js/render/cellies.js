// How goal celebrations look. Each pose says where the stick and the free hand are (in the player's own space, in yards),
// how his body leans and where his legs are. The order is CELLIES in engine/data.js, then the two only teammates do.
// t: seconds since the goal, h: 1 if he holds the stick in his left hand, -1 for his right.
import { CELLIES } from "../engine/data.js";

const UP = { x: -0.3, z: 0.14, kn: 0.5 }, KNEEL = { x: 0, z: 0.14, kn: 1.5 };
const ease = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

// Everyone starts with both arms in the air, then does his own.
const arms = (P, u, h) => {
  const w = Math.sin(u * 7) * 0.12;
  Object.assign(P, { blade: [h * 0.55, 2.75 + w, 0.35], butt: [h * 0.34, 1.75 + w, 0.36], glove: [-h * 0.45, 2.2 - w, 0.15], hop: Math.abs(Math.sin(u * 3.5)) * 0.1 });
};
const POSES = [
  arms,
  // down on one knee, pumping his fist
  (P, u, h) => {
    const p = Math.abs(Math.sin(u * 5));
    Object.assign(P, { blade: [h * 1.1, 0.35, 0.7], butt: [h * 0.5, 1.0, 0.1], glove: [-h * 0.3, 0.85 + p * 0.5, 0.42], pitch: 0.12 + (1 - p) * 0.2, L: h > 0 ? KNEEL : { x: -1.5, z: 0.1, kn: 1.5 }, R: h > 0 ? { x: -1.5, z: 0.1, kn: 1.5 } : KNEEL, kneel: h > 0 ? [1, 0] : [0, 1] });
  },
  // sliding on both knees, arms wide open
  (P, u, h) => Object.assign(P, { blade: [h * 1.75, 1.5, 0.05], butt: [h * 0.62, 1.3, 0.05], glove: [-h * 0.78, 1.35, 0.05], pitch: -0.3, headX: -0.15, L: KNEEL, R: KNEEL, kneel: [1, 1] }),
  // the archer: the stick is his bow
  (P, u, h) => {
    const c = u % 1.5, d = ease(c, 0.1, 0.8), go = ease(c, 0.95, 1.02), pull = d * (1 - go);
    Object.assign(P, { blade: [h * 0.5, 0.95, 0.42], butt: [h * 0.5, 2.3, 0.42], grip: 0.75, glove: [h * (0.36 - 0.5 * pull) - h * 0.3 * go, 1.62, 0.44 - 0.3 * pull], twist: -h * 0.35, headY: h * 0.6, L: { x: -0.35, z: 0.24, kn: 0.6 }, R: { x: -0.35, z: 0.24, kn: 0.6 } });
  },
  // a hand to his ear: can't hear you
  (P, u, h) => Object.assign(P, { blade: [h * 0.6, 0.05, 0.75], butt: [h * 0.4, 1.12, 0.12], glove: [-h * 0.24, 1.9, 0.08], pitch: 0.3, roll: -h * 0.2, headY: h * 0.5 * Math.sin(u * 1.6) }),
  // riding the stick like a horse
  (P, u, h) => {
    const a = u * 11;
    Object.assign(P, { blade: [0, 0.06, -0.72], butt: [0, 1.0, 0.42], glove: [-h * 0.35 + Math.cos(a) * 0.12, 2.15, 0.1 + Math.sin(a) * 0.14], pitch: 0.25, hop: Math.abs(Math.sin(u * 6)) * 0.14, L: { x: -0.6, z: 0.32, kn: 0.95 }, R: { x: -0.6, z: 0.32, kn: 0.95 } });
  },
  // the stick is a guitar
  (P, u, h) => Object.assign(P, { blade: [h * 0.95, 1.6, 0.36], butt: [-h * 0.32, 1.02, 0.36], grip: 0.9, glove: [-h * 0.06, 1.08 + Math.sin(u * 16) * 0.12, 0.4], pitch: -0.12 + Math.sin(u * 8) * 0.1, headX: 0.1 + Math.sin(u * 8) * 0.2, L: { x: -0.55, z: 0.26, kn: 0.7 }, R: { x: -0.25, z: 0.3, kn: 0.7 } }),
  // the stick is a sword: a flourish, then it goes in its sheath
  (P, u, h) => {
    const a = u * 9, s = ease(u, 0.8, 1.3), m = (x, y) => x + (y - x) * s;
    Object.assign(P, { blade: [m(h * (0.5 + Math.cos(a) * 0.5), -h * 0.38), m(2.3 + Math.sin(a) * 0.4, 0.45), m(0.6, -0.85)], butt: [m(h * 0.35, -h * 0.24), m(1.45, 1.12), m(0.5, 0.36)], glove: [-h * 0.42, 1.12, 0.12], pitch: 0.05 + s * 0.12, headX: -0.1 });
  },
  // jumping into the glass
  (P, u, h) => { arms(P, u, h); Object.assign(P, { hop: Math.max(0, Math.sin(u * 4.2)) * 0.55, pitch: -0.08, L: { x: -0.5, z: 0.2, kn: 1 }, R: { x: -0.2, z: 0.2, kn: 0.8 } }); },
  // an airplane
  (P, u, h) => { const w = Math.sin(u * 3) * 0.22; Object.assign(P, { blade: [h * 1.75, 1.6 + w, 0.05], butt: [h * 0.62, 1.6 + w * 0.5, 0.05], glove: [-h * 0.8, 1.6 - w, 0.05], roll: w * 1.3, pitch: 0.35 }); },
  // a finger to the sky
  (P, u, h) => Object.assign(P, { blade: [h * 0.6, 0.05, 0.75], butt: [h * 0.4, 1.12, 0.12], glove: [-h * 0.24, 2.3, 0.12], pitch: -0.08, headX: -0.55 }),
  // a salute to the fans
  (P, u, h) => { const s = ease(u % 1.6, 0.9, 1.05); Object.assign(P, { blade: [h * 0.35, 0.05, 0.6], butt: [h * 0.36, 1.15, 0.05], glove: [-h * (0.17 + 0.25 * s), 1.92 + 0.08 * s, 0.17 + 0.35 * s], pitch: 0, headX: -0.05 }); },
  // FISTS: pumping both arms
  (P, u, h) => { const p = Math.sin(u * 9); Object.assign(P, { blade: [h * 0.75, 2.3 + p * 0.25, 0.45], butt: [h * 0.4, 1.45 + p * 0.25, 0.42], glove: [-h * 0.38, 1.5 - p * 0.3, 0.42], hop: Math.abs(p) * 0.06 }); },
  // HUG: arms around whoever is in front of him
  (P, u, h) => { const p = Math.sin(u * 10) * 0.05; Object.assign(P, { blade: [h * 0.5, 2.45, 0.85], butt: [h * 0.34, 1.62 + p, 0.55], glove: [-h * 0.3, 1.6 - p, 0.58], pitch: 0.2, hop: Math.abs(p) * 0.8 }); },
];

export function cheerPose(v, t, h) {
  const P = { blade: null, butt: null, glove: null, grip: 0.1, pitch: 0.02, roll: 0, twist: 0, headX: -0.25, headY: 0, hop: 0, L: UP, R: UP, kneel: null };
  const first = v < CELLIES.length ? 0.75 : 0;
  if (t < first) arms(P, t, h); else (POSES[v] || arms)(P, t - first, h);
  return P;
}
