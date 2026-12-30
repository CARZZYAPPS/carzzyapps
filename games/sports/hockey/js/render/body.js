// Shapes of a hockey player: a loose long-sleeved jersey, padded pants, socks over shin pads, skates and
// gloves, on the same skeleton as the football players. Units are yards, +z is the front, +x is his left.
import * as THREE from "three";
import { MeshBuilder } from "../../../football/js/render/mesh.js";
import { BONES as FB, joints } from "../../../football/js/render/body.js";
import { JERSEY } from "./textures.js";

// the football skeleton plus ankles, so a skate can stay flat on the ice, and wrists, so his hands can turn with the stick
export const BONES = { ...FB, ftL: 11, ftR: 12, waL: 13, waR: 14 };
export const WRIST = 0.27, HOLD = [0, -0.098, -0.052];      // how far his wrist is from his elbow, and where a stick is in his closed hand, from the wrist
export const ANKLE = 0.17;      // how high they are
const B = BONES;

const ss = THREE.MathUtils.smoothstep, TAU = Math.PI * 2;
const gray = (k) => new THREE.Color(k, k, k);
export const PARTS = ["skin", "pants", "stripe", "sock", "band", "boot", "steel", "glove", "palm", "pad", "trim"];
const P = Object.fromEntries(PARTS.map((k, i) => [k, i]));

export function jerseyGeometry(g, detail) {
  const M = new MeshBuilder(detail), J = joints(g, true);
  const torso = [
    [1.79, 0, -0.012, 0.08, 0.072, 0.076, 2], [1.775, 0, -0.012, 0.105, 0.09, 0.094, 2], [1.755, 0, -0.01, 0.2 * g ** 0.5, 0.128, 0.134, 2.1],
    // shoulder pads: square and thick, front and back
    [1.735, 0, -0.006, 0.275 * g ** 0.5, 0.16, 0.166, 2.3], [1.69, 0, 0, 0.35 * g ** 0.5, 0.186, 0.19, 2.5], [1.6, 0, 0, 0.352 * g ** 0.5, 0.205 * g ** 0.4, 0.198, 2.5],
    [1.48, 0, 0, 0.318 * g, 0.198 * g, 0.184 * g, 2.4], [1.35, 0, 0, 0.284 * g, 0.184 * g, 0.174 * g, 2.3], [1.2, 0, 0, 0.27 * g, 0.178 * g, 0.174 * g, 2.3],
    [1.05, 0, -0.002, 0.272 * g, 0.178 * g, 0.184 * g, 2.3], [0.92, 0, -0.004, 0.278 * g, 0.178 * g, 0.188 * g, 2.3], [0.9, 0, -0.004, 0.278 * g, 0.178 * g, 0.188 * g, 2.3], [0.905, 0, -0.004, 0.245 * g, 0.158 * g, 0.168 * g, 2.3],
  ];
  const v = (y) => Math.min(1, Math.max(0, (y - JERSEY.y0) / (JERSEY.y1 - JERSEY.y0)));
  const reach = JERSEY.half * Math.max(0.9, g ** 0.7);
  const bones = (i, j, p) => [B.body, B.chest, ss(p.y, 1.0, 1.24)];
  const shape = (p, a, y) => { const low = 1 - ss(y, 1.0, 1.5), f = 1 + low * (Math.sin(a * 6 + y * 19) * 0.022 + Math.sin(a * 11 - y * 31) * 0.012); return [p[0] * f, p[1], p[2] * f]; };
  const color = (i, j, p) => gray(1 - 0.3 * ss(Math.abs(p[0]) / (0.25 * g), 0.75, 1.05) * (1 - ss(p[1], 1.5, 1.62)));
  for (const [side, mid] of [["front", 0], ["back", Math.PI]]) {
    const [u0, u1] = JERSEY[side];
    M.loft(torso, { from: mid - Math.PI / 2, to: mid + Math.PI / 2, seg: 40, sub: 2, shape, bones, color, uv: (i, j, p) => [u0 + (u1 - u0) * (0.5 + (side === "front" ? 1 : -1) * p[0] / reach / 2 * 0.98), v(p[1])] });
  }
  // The sleeve's picture goes across the outer half of the arm, so its number is there once and reads the right way around; the inner half gets only its edges.
  const [s0, s1] = JERSEY.sleeve, cols = Math.round(16 * (0.4 + 0.6 * detail));      // as many columns as loft makes
  for (const side of [1, -1]) {
    const x = side * J.sh[0], y = 1.08 + J.sh[1], sh = side > 0 ? B.shL : B.shR, el = side > 0 ? B.elL : B.elR, k = 0.6 + g * 0.4, ey = y - 0.33, end = ey - 0.235;
    M.loft([[y + 0.085, x, 0, 0.012], [y + 0.07, x, 0, 0.085 * k], [y + 0.02, x, 0, 0.138 * k, 0.142 * k], [y - 0.08, x, 0, 0.136 * k, 0.138 * k], [y - 0.2, x, 0, 0.114 * k, 0.118 * k], [ey, x, 0, 0.112 * k, 0.118 * k], [ey - 0.1, x, 0, 0.106 * k, 0.108 * k], [end, x, 0, 0.092 * k], [end - 0.002, x, 0, 0.078 * k], [end + 0.03, x, 0, 0.05 * k]],
      { seg: 16, sub: 2, from: -side * Math.PI / 2, to: -side * Math.PI / 2 + TAU, bones: (i, j, p) => (p.y > y - 0.12 ? [B.chest, sh, 1] : [sh, el, 1 - ss(p.y, ey - 0.06, ey + 0.06)]), uv: (i, j, p) => [s0 + (s1 - s0) * (0.06 + 0.88 * Math.min(1, Math.max(0, (j / cols) * 2 - 0.5))), Math.min(1, Math.max(0, (p[1] - end) / (y + 0.05 - end)))],
        shape: (p, a, yy) => { const f = 1 + 0.035 * Math.sin(a * 4 + yy * 42); return [x + (p[0] - x) * f, p[1], p[2] * f]; } });
  }
  return M.build({ skinned: true });
}

export function gearGeometry(g, goalie, detail, bare = false) {
  const M = new MeshBuilder(detail), J = joints(g, true);
  const o = (part, more) => { const p = typeof part === "string" ? P[part] : part; return { part: p, uv: (i, j, q) => [((typeof p === "function" ? p(i, j, q) : p) + 0.5) / PARTS.length, 0.5], ...more }; };
  const box = (x, y, z, w, h, d, part, bones, m) => {     // a rounded pad
    M.loft([[y + h / 2 + 0.001, x, z, 0.001, 0.001], [y + h / 2, x, z, w * 0.36, d * 0.3, d * 0.3, 5], [y + h * 0.44, x, z, w / 2, d / 2, d / 2, 5], [y, x, z, w * 0.52, d * 0.54, d / 2, 5], [y - h * 0.44, x, z, w / 2, d / 2, d / 2, 5], [y - h / 2, x, z, w * 0.36, d * 0.3, d * 0.3, 5], [y - h / 2 - 0.001, x, z, 0.001, 0.001]], o(part, { seg: 20, sub: 2, bones: [bones, bones, 0], m }));
  };
  const nk = 0.6 + g * 0.4;
  M.loft([[1.885, 0, 0.006, 0.06 * nk, 0.056, 0.066], [1.84, 0, -0.002, 0.067 * nk, 0.058, 0.07], [1.79, 0, -0.01, 0.076 * nk, 0.062, 0.076], [1.74, 0, -0.012, 0.1 * nk, 0.07, 0.082]], o("skin", { seg: 14, color: gray(0.75), bones: (i, j, p) => [B.chest, B.head, ss(p.y, 1.76, 1.86)] }));
  const body = [B.body, B.body, 0];
  M.loft([[1.08, 0, 0, 0.2 * g, 0.13 * g, 0.14 * g, 2.3], [1.0, 0, -0.004, 0.23 * g, 0.145 * g, 0.165 * g, 2.3], [0.92, 0, -0.008, 0.235 * g, 0.142 * g, 0.175 * g, 2.3], [0.86, 0, -0.006, 0.18 * g, 0.12 * g, 0.15 * g, 2.1], [0.81, 0, 0, 0.09 * g, 0.09 * g, 0.1 * g, 2], [0.8, 0, 0, 0.01, 0.01]], o("pants", { seg: 22, sub: 2, bones: body }));
  for (const side of [1, -1]) {
    const L = side > 0, el = L ? B.elL : B.elR, sx = side * J.sh[0], ey = 1.08 + J.sh[1] - 0.33;
    // glove: a big padded cuff, a boxy hand curled around the stick
    if (bare) {      // an official's bare hand, thumb under and fingers over, as he holds a puck
      const m = new THREE.Matrix4().makeTranslation(sx, ey, 0), fore = [el, el, 0], sk = (n) => o("skin", { bones: fore, m, ...n });
      M.loft([[-0.2, 0, 0, 0.036, 0.032], [-0.265, 0, 0, 0.03, 0.026], [-0.29, 0, 0, 0.036, 0.024], [-0.325, 0, 0.004, 0.046, 0.024, 0.024, 2.6], [-0.362, 0, 0.012, 0.045, 0.02, 0.02, 2.6], [-0.376, 0, 0.016, 0.03, 0.01]], sk({ seg: 14, sub: 2 }));
      M.loft([[-0.12, 0, 0, 0.06, 0.06], [-0.21, 0, 0, 0.074, 0.072], [-0.232, 0, 0, 0.066, 0.064], [-0.24, 0, 0, 0.034, 0.03]], o("glove", { bones: fore, m, seg: 16, sub: 2 }));      // his black undershirt closes the sleeve
      for (let f = 0; f < 4; f++) {
        const x = -0.034 + f * 0.0226, len = [0.082, 0.095, 0.092, 0.076][side > 0 ? 3 - f : f];
        M.bar([[x, -0.355, 0.016], [x * 1.05, -0.355 - len * 0.45, 0.042], [x * 1.08, -0.355 - len, 0.034]], 0.0115, sk({ rows: 6, cols: 8 }));
      }
      M.bar([[side * -0.034, -0.305, 0], [side * -0.036, -0.345, -0.028], [side * -0.014, -0.4, -0.032]], 0.0135, sk({ rows: 6, cols: 8 }));
    } else if (!goalie || !L) {      // a goalie's blocker hand is one too, with the board on the back of it
      // The cuff is on his forearm and the hand on its own joint, the wrist. The hand is closed around a stick that goes
      // through it from side to side at HOLD: four padded fingers over it and the thumb around the other way.
      const cuff = new THREE.Matrix4().makeTranslation(sx, ey - 0.245, 0).multiply(new THREE.Matrix4().makeScale(1.18, 1.1, 1.18)), wa = L ? B.waL : B.waR;
      M.loft([[0.05, 0, 0, 0.064, 0.064], [0.045, 0, 0, 0.078, 0.076], [-0.01, 0, 0, 0.07, 0.068], [-0.03, 0, 0, 0.056, 0.05], [-0.034, 0, 0, 0.02, 0.02], [-0.0342, 0, 0, 0.0005, 0.0005]],
        o((i, j, p) => (p[1] > -0.004 && p[1] < 0.028 ? P.trim : P.glove), { seg: 16, sub: 2, bones: [el, el, 0], m: cuff }));
      const m = new THREE.Matrix4().makeTranslation(sx, ey - WRIST, 0), on = { bones: [wa, wa, 0], m }, pad = (n) => gray(1 - n);
      M.loft([[0.03, 0, -0.004, 0.046, 0.04, 0.036, 2.4], [0.004, 0, -0.002, 0.056, 0.038, 0.032, 2.8], [-0.045, 0, 0, 0.07, 0.036, 0.026, 3.2], [-0.085, 0, -0.004, 0.072, 0.034, 0.02, 3.2], [-0.1, 0, -0.008, 0.064, 0.02, 0.01, 3]],
        o((i, j, p) => (p[2] < -0.014 ? P.palm : P.glove), { ...on, seg: 18, sub: 3 }));
      // two padded rolls across the back of the hand
      for (const y of [-0.022, -0.062]) M.bar([[-0.056, y, 0.026], [0, y, 0.036], [0.056, y, 0.026]], (t) => 0.0165 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 6)), o("glove", { ...on, rows: 5, cols: 10, color: pad(0.06) }));
      const tip = (r) => (t) => r * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.8) / 0.2) ** 2));      // rounded fingertips
      const [hy2, hz] = [HOLD[1], HOLD[2]];
      for (let f = 0; f < 4; f++) {
        const x = (f - 1.5) * 0.0355, r = 0.041;
        M.bar([[0.25, 1.15], [-0.35, 1.0], [-0.98, 0.35], [-0.95, -0.45], [-0.35, -0.98], [0.35, -0.85]].map(([a, b]) => [x, hy2 + a * r, hz + b * r]), tip(0.0195), o("glove", { ...on, rows: 16, cols: 12, color: (i, j) => pad(j % 6 === 0 ? 0.1 : 0) }));
      }
      M.bar([[-side * 0.05, -0.02, -0.012], [-side * 0.077, -0.05, -0.04], [-side * 0.074, hy2 + 0.012, hz - 0.044], [-side * 0.05, hy2 - 0.022, hz - 0.062], [-side * 0.024, hy2 - 0.03, hz - 0.064]], tip(0.022), o("glove", { ...on, rows: 14, cols: 12 }));
    }
    // breezers: wide padded legs down to the knee
    const hx = side * J.hp[0], hy = 0.94, hp = L ? B.hpL : B.hpR, kn = L ? B.knL : B.knR, ft = L ? B.ftL : B.ftR, ky = 0.49, t = (r) => r * (0.4 + g * 0.6);
    const thigh = [[hy + 0.04, hx, -0.01, t(0.1), t(0.11), t(0.13)], [hy - 0.04, hx, -0.006, t(0.13), t(0.142), t(0.155)], [hy - 0.16, hx, 0, t(0.135), t(0.152), t(0.148)], [hy - 0.29, hx, 0.002, t(0.132), t(0.15), t(0.138)], [hy - 0.35, hx, 0.002, t(0.128), t(0.145), t(0.134)], [hy - 0.352, hx, 0.002, t(0.1), t(0.115), t(0.105)], [hy - 0.3, hx, 0.002, t(0.08)]];
    const lb = (i, j, p) => [B.body, hp, 0.35 + 0.65 * (1 - ss(p.y, hy - 0.1, hy + 0.05))];
    const out = side > 0 ? Math.PI / 2 : Math.PI * 1.5, w = 0.32;
    M.loft(thigh, o("stripe", { from: out - w, to: out + w, seg: 40, sub: 2, bones: lb }));
    M.loft(thigh, o("pants", { from: out + w, to: out - w + TAU, seg: 20, sub: 2, bones: lb }));
    // sock over the shin pad
    const c = (r) => r * (0.55 + g * 0.45);
    M.loft([[hy - 0.27, hx, 0, c(0.075)], [ky + 0.09, hx, 0.004, c(0.084), c(0.092), c(0.08)], [ky, hx, 0.012, c(0.082), c(0.1), c(0.076)], [ky - 0.08, hx, 0.01, c(0.076), c(0.09), c(0.08)], [ky - 0.18, hx, 0.004, c(0.07), c(0.078), c(0.082)], [ky - 0.28, hx, 0, c(0.06), c(0.064), c(0.062)], [ky - 0.33, hx, 0, c(0.056), c(0.06), c(0.058)]],
      o((i, j, p) => (Math.abs(p[1] - (ky - 0.13)) < 0.035 ? P.band : Math.abs(p[1] - (ky - 0.13)) < 0.062 ? P.trim : P.sock), { seg: 16, sub: 5, bones: (i, j, p) => [hp, kn, 1 - ss(p.y, ky - 0.04, ky + 0.05)] }));
    // skate: boot, white holder, steel. Stands 4 inches off the ice.
    const lay = new THREE.Matrix4().makeTranslation(hx, 0, 0).multiply(new THREE.Matrix4().makeRotationY(side * 0.1));
    M.loft([[0.235, 0, -0.012, 0.05, 0.05, 0.058], [0.21, 0, -0.01, 0.053, 0.055, 0.062], [0.165, 0, 0.0, 0.05, 0.075, 0.066], [0.125, 0, 0.02, 0.046, 0.125, 0.088, 2.3], [0.095, 0, 0.024, 0.047, 0.142, 0.096, 2.4], [0.075, 0, 0.024, 0.045, 0.138, 0.094, 2.4], [0.072, 0, 0.024, 0.01, 0.01]], o((i, j, p) => (p[1] < 0.082 ? P.trim : P.boot), { seg: 18, sub: 2, bones: (i, j, p) => [ft, kn, ss(p.y, 0.16, 0.235)], m: lay }));
    M.loft([[0.078, 0, 0.02, 0.018, 0.12, 0.085, 3], [0.034, 0, 0.02, 0.009, 0.135, 0.1, 3], [0.032, 0, 0.02, 0.005, 0.14, 0.105, 3]], o("steel", { seg: 12, sub: 1, bones: [ft, ft, 0], m: lay }));
    M.loft([[0.036, 0, 0.02, 0.004, 0.15, 0.11, 4], [0.006, 0, 0.02, 0.003, 0.14, 0.1, 4], [0.004, 0, 0.02, 0.001, 0.12, 0.09]], o("steel", { seg: 10, sub: 1, bones: [ft, ft, 0], m: lay }));
    if (goalie) {
      // leg pads: a wide face, a knee roll and side bolsters
      box(hx + side * 0.012, 0.37, 0.115, 0.3, 0.66, 0.1, "pad", kn);
      box(hx + side * 0.012, 0.6, 0.15, 0.27, 0.16, 0.1, "trim", kn);
      box(hx + side * 0.012, 0.16, 0.16, 0.27, 0.1, 0.06, "band", kn);
      box(hx + side * 0.012, 0.3, 0.158, 0.2, 0.05, 0.06, "band", kn);
      box(hx + side * 0.15, 0.36, 0.07, 0.035, 0.6, 0.16, "band", kn);
      if (L) {     // catching glove
        const m = new THREE.Matrix4().makeTranslation(sx, ey - 0.33, 0.05).multiply(new THREE.Matrix4().makeRotationX(0.5));
        M.loft([[0.1, 0, 0, 0.05, 0.05], [0.08, 0, 0, 0.09, 0.075], [0.0, 0, 0, 0.12, 0.09], [-0.1, 0.01, 0.01, 0.16, 0.1, 0.06], [-0.19, 0.01, 0.02, 0.14, 0.085, 0.04], [-0.235, 0.01, 0.02, 0.05, 0.03]], o((i, j, p) => (p[2] > 0.045 ? P.band : p[1] > 0.02 ? P.trim : P.pad), { seg: 20, sub: 2, bones: [el, el, 0], m }));
      } else {     // blocker
        // on the back of his hand, turned so it stands up along the stick and faces the shooter
        const m = new THREE.Matrix4().makeTranslation(sx, ey - WRIST - 0.07, 0).multiply(new THREE.Matrix4().makeRotationZ(1.15));
        box(0, 0.05, 0.078, 0.24, 0.4, 0.05, "pad", B.waR, m);
        box(0, 0.17, 0.104, 0.2, 0.07, 0.03, "trim", B.waR, m);
      }
    }
  }
  return M.build({ skinned: true });
}

// Head shapes, around the middle of the face (0, 0, 0). Colors: shell, trim, dark (vents).
// The lower edge going around (degrees from the front, height): straight over the brow, down past the temples and over
// the ears, up a little behind them, and down to the back of his head.
const BRIM = [[0, 0.056], [30, 0.055], [48, 0.05], [58, 0.034], [68, 0.012], [78, 0], [100, -0.002], [114, -0.008], [130, -0.018], [148, -0.032], [164, -0.041], [180, -0.044]];
const HAT = { cy: 0.044, up: 0.131, down: 0.15, w: 0.121, front: 0.15, back: 0.155 };
const brim = (a) => {
  const d = Math.abs(((a * 180 / Math.PI + 540) % 360) - 180), k = Math.max(1, BRIM.findIndex(([x]) => x >= d)), [x0, y0] = BRIM[k - 1], [x1, y1] = BRIM[k];
  return y0 + (y1 - y0) * ss(d, x0, x1);
};
// A spot on the shell: rounded, tucked in under the back of his head, with a raised crown and a front half that laps over the back.
function onHat(a, y, k = 1) {
  const { cy, up, down, w, front, back } = HAT, t = Math.max(-1, Math.min(1, (y - cy) / (y > cy ? up : down))), s = Math.sqrt(1 - t * t) ** (t > 0 ? 0.8 : 1.25), sn = Math.sin(a), c = Math.cos(a), e = 0.93;
  const x = Math.sign(sn) * Math.abs(sn) ** e * w * s, high = ss(y, 0.05, 0.1), turn = Math.abs(Math.atan2(sn, c));
  // a wide raised panel up the front, narrowing over the top; a rib along each side; a lip around the front edge
  const panel = 0.034 + (c > 0 ? 0.36 * Math.max(0, 0.15 - y) : 0), edge = y - brim(a);
  const out = k + 0.045 * (1 - ss(Math.abs(x), panel, panel + 0.009)) * ss(y, 0.02, 0.06) + 0.045 * (ss(y, 0.06, 0.068) - ss(y, 0.094, 0.102)) * ss(turn, 0.8, 0.95) * (1 - ss(turn, 2.5, 2.7)) + 0.026 * (1 - ss(turn - (y - cy) * 2.2, 1.6, 1.68)) + 0.04 * (1 - ss(edge, 0.005, 0.013)) * ss(c, 0, 0.65);
  return [x * out, cy + (y - cy) * (1 + (out - 1) * 0.7), (Math.sign(c) * Math.abs(c) ** e * (c > 0 ? front : back) * s) * out - 0.006];
}
export function helmetGeometry(colors) {
  const M = new MeshBuilder(), C = colors.map((c) => new THREE.Color(c)), rows = 28, cols = 84, at = (j) => (j / cols) * TAU;
  const high = (i, e) => { const t = Math.acos(Math.max(-1, Math.min(1, e > HAT.cy ? (e - HAT.cy) / HAT.up : (e - HAT.cy) / HAT.down))) * i / rows, c = Math.cos(t); return HAT.cy + c * (c > 0 ? HAT.up : HAT.down); };
  // the shell, its rounded edge, and the foam inside
  M.grid(rows, cols, (i, j) => onHat(at(j), high(i, brim(at(j)))), { color: C[0] });
  M.grid(3, cols, (i, j) => onHat(at(j), brim(at(j)) - (i === 1 ? 0.003 : 0), [1, 0.985, 0.95, 0.9][i]), { color: (i) => (i < 2 ? C[0] : C[2]) });
  M.grid(6, cols, (i, j) => onHat(at(j), high(rows * (1 - i / 6), brim(at(j))), 0.9), { color: C[2] });
  // air holes: long ones over the crown, slanted ones on the sides and at the back
  const hole = (a, y, da, dy, lean = 0) => M.grid(4, 6, (i, j) => { const v = 1 - i / 2, u = (j / 3 - 1) * Math.sqrt(Math.max(0, 1 - v * v)); return onHat(a + u * da + v * lean, y + v * dy, 1.012); }, { color: C[2] });
  for (const s of [1, -1]) {
    hole(s * 0.27, 0.112, 0.055, 0.02, s * -0.05); hole(s * 0.72, 0.118, 0.06, 0.016, s * -0.12); hole(s * 0.78, 0.08, 0.08, 0.0085, s * 0.05);
    hole(s * 1.22, 0.115, 0.13, 0.0075, s * 0.06); hole(s * 1.25, 0.08, 0.13, 0.008, s * 0.04); hole(s * 2.05, 0.115, 0.13, 0.0075, s * -0.06); hole(s * 2.08, 0.08, 0.13, 0.008, s * -0.04); hole(s * 2.7, 0.1, 0.07, 0.018, s * 0.1);
    // the seam where the front half laps over the back
    M.bar([0.014, 0.05, 0.09, 0.125, 0.15].map((y) => onHat(s * (1.66 + (y - HAT.cy) * 2.2), y, 1.001)), 0.0022, { rows: 14, cols: 5, color: C[0].clone().multiplyScalar(0.35) });
    // screws, and the light plastic guard over his ear
    for (const [a, y] of [[0.98, 0.055], [1.3, 0.022], [2.2, 0.012]]) { const p = onHat(s * a, y, 1.004); M.ball(...p, 0.0045, 0.0045, 0.0045, { rows: 4, cols: 6, color: "#8b9097" }); }
    for (const back of [0, 1]) M.grid(6, 10, (i, j) => { const u = (back ? -1 : 1) * (j / 5 - 1), v = i / 6; return [s * (0.121 - 0.006 * v), 0.014 - 0.074 * v * (1 - 0.35 * u * u), -s * u * (0.036 - 0.006 * v) + 0.004]; }, { color: "#c3cad1" });
  }
  // the wide strap under his chin
  const strap = new THREE.CatmullRomCurve3([[-0.119, -0.03, 0.022], [-0.106, -0.082, 0.045], [-0.058, -0.128, 0.088], [0, -0.136, 0.102], [0.058, -0.128, 0.088], [0.106, -0.082, 0.045], [0.119, -0.03, 0.022]].map((p) => new THREE.Vector3(...p)));
  for (const back of [0, 1]) M.grid(2, 28, (i, j) => { const q = j / 28, p = strap.getPoint(back ? 1 - q : q), side = Math.abs(p.x) / 0.119; return [p.x * (back ? 0.98 : 1), p.y + (1 - i) * 0.0085 * (1 - 0.6 * side ** 2), p.z + (1 - i) * 0.008 * side ** 2 - (back ? 0.002 : 0)]; }, { color: C[2] });
  return M.build();
}

// ---- A goalie's mask: a shell around an open face, a steel cage over the opening and a plate at the back held on by straps.
// Spots on it are said by how far around from straight ahead they are (out, 0 to PI) and which way (turn, 0 up, + his left).
const MASK = { w: 0.125, up: 0.168, down: 0.166, front: 0.164, back: 0.152 };
function onMask(out, turn, k = 1, plain = false) {      // plain: without the ridges and the throat guard
  const s = Math.sin(out), dx = s * Math.sin(turn), dy = s * Math.cos(turn), dz = Math.cos(out), low = Math.max(0, -dy);
  const high = Math.max(0, dy), front = Math.max(0, dz), side = Math.sign(dx) * Math.abs(dx) ** 0.88, way = Math.atan2(Math.abs(dx), dy);      // flat sides, not a ball
  // the jaw is narrower and the chin sticks out, then runs on down as a guard for his throat; the forehead leans back
  const jaw = (1 - 0.4 * low ** 1.5) * (1 - 0.1 * high ** 2), chin = 0.064 * ss(low, 0.25, 0.85) * Math.max(0, dz + 0.35) - 0.02 * ss(high, 0.4, 0.9) * front, guard = plain ? 0 : 0.092 * ss(low, 0.57, 0.88);
  // a brow over the opening, a raised band over the top, and long panels pressed into the sides
  if (!plain) k += 0.045 * Math.exp(-(((dy - 0.45) / 0.09) ** 2)) * ss(dz, 0.45, 0.8) + 0.05 * (1 - ss(Math.abs(dx), 0.17, 0.22)) * ss(high, 0.5, 0.7) - 0.05 * ss(way, 0.98, 1.1) * (1 - ss(way, 1.95, 2.07)) * ss(out, 1.02 + 0.2 * (way - 1), 1.14 + 0.2 * (way - 1));
  return [side * MASK.w * jaw * k, 0.012 + dy * (dy > 0 ? MASK.up : MASK.down) * k - guard, (dz * (dz > 0 ? MASK.front : MASK.back) + chin) * k - 0.004 - guard * 0.12];
}
// where the opening for his face ends, and where the front of the mask ends
const opening = (turn) => { const c = Math.cos(turn), s = Math.abs(Math.sin(turn)); return 1 / ((s / (0.84 - 0.1 * Math.max(0, -c))) ** 4 + (Math.abs(c) / (c > 0 ? 0.36 : 0.54)) ** 4) ** (1 / 4); };
const rimOf = (turn) => 1.72 + 0.5 * ss(Math.cos(turn), -0.1, 0.8) - 0.6 * ss(-Math.cos(turn), 0.35, 0.92);
// where a spot is on the painted picture (maskTexture); the corners of the picture are left white for everything that isn't painted
export const MASK_R = 0.47;
const PLAIN = [0.03, 0.03];

export function maskGeometry(detail = 1) {
  const M = new MeshBuilder(), fine = detail < 0.6 ? 0.6 : 1, n = Math.round(96 * fine), rows = Math.round(24 * fine), plain = () => PLAIN;
  const paint = (out, turn) => [0.5 + Math.sin(turn) * out / Math.PI * MASK_R, 0.5 + Math.cos(turn) * out / Math.PI * MASK_R];
  const turnOf = (j) => -(j / n) * TAU, white = "#ffffff", dark = "#0d0e11", steel = "#d3d9e0";
  // the shell; a rounded lip around the opening and at the back
  const spot = (i, j) => { const t = turnOf(j), a = opening(t); return [a + (rimOf(t) - a) * (i / rows), t]; };
  M.grid(rows, n, (i, j) => onMask(...spot(i, j)), { uv: (i, j) => paint(...spot(i, j)), color: white });
  const lip = (edge, dir) => M.grid(2, n, (i, j) => { const t = turnOf(j); return onMask(edge(t) - dir * i * 0.012, t, [1, 0.975, 0.93][i]); }, { uv: plain, color: (i) => (i < 2 ? "#3a3d43" : dark) });
  lip(opening, 1); lip(rimOf, -1);
  // its dark inside
  M.grid(rows, n, (i, j) => onMask(...spot(rows - i, j), 0.965), { uv: plain, color: dark });
  // the padding inside, seen between the shell and the back plate
  M.grid(8, n, (i, j) => { const t = turnOf(j), a = rimOf(t) - 0.25; return onMask(a + (Math.PI - a) * (i / 8), t, 0.92, true); }, { uv: plain, color: dark });
  // the back plate and its straps
  const plate = (i, j) => { const a = (j / 20) * -TAU, r = (i / 5) * (0.86 - 0.16 * Math.cos(a)); return [Math.PI - r, a]; };
  M.grid(5, 20, (i, j) => { const [o, t] = plate(5 - i, j), p = onMask(o, t, 1.0); p[1] += 0.008; return p; }, { uv: (i, j) => paint(...plate(5 - i, j)), color: white });
  for (const s of [1, -1]) {
    // [where it starts on the shell, how far out, where it ends on the plate, how far out, half its width, color]
    for (const [t0, o0, t1, o1, w, color] of [[0.72, 2.0, 0.85, 2.6, 0.075, "#1b1d22"], [1.5, 1.6, 1.55, 2.5, 0.06, "#1b1d22"], [1.98, 1.36, 1.95, 2.45, 0.1, "#cdc4ab"]]) {
      M.grid(8, 3, (i, j) => { const q = 1 - i / 8; return onMask(o0 + (o1 - o0) * q, s * (t0 + (t1 - t0) * q) + (j / 1.5 - 1) * w, 1.012 + 0.02 * q); }, { color, uv: plain });
    }
    // the strap under his chin
    M.bar([onMask(1.4, s * 2.05, 0.98), [s * 0.082, -0.125, 0.02], [s * 0.045, -0.158, 0.045], [0, -0.165, 0.052]], 0.006, { rows: 10, cols: 5, color: "#1b1d22", uv: plain });
  }
  // holes to breathe through: over his forehead and beside his chin; and the clips that hold the cage
  const dot = (o, t, r, color, k = 1.0) => { const p = onMask(o, t, k); M.ball(p[0], p[1], p[2], r, r, r, { rows: 4, cols: 8, color, uv: plain }); };
  const slot = (o, t, long, wide, lean = 0) => M.grid(4, 6, (i, j) => { const v = 1 - i / 2, u = (j / 3 - 1) * Math.sqrt(Math.max(0, 1 - v * v)); return onMask(o + v * long, t + u * wide + v * lean, 1.016); }, { color: dark, uv: plain });
  for (const s of [1, -1]) {
    slot(1.12, s * 0.62, 0.1, 0.085, s * 0.1); slot(1.03, s * 1.24, 0.08, 0.085, s * -0.02);
    for (const t of [0.62, 1.36, 1.86]) dot(opening(t) + 0.1, s * t, 0.0066, "#9aa1aa", 1.004);
  }
  // the cage stands off the opening: a square net of steel bars with a gap for each eye.
  const at = ([x, y]) => {      // the spot on the shell's curve straight behind (x, y), by getting closer to it step by step
    let u = x / MASK.w, v = (y - 0.012) / MASK.up, p;
    for (let i = 0; i < 14; i++) { const d = Math.min(0.98, Math.hypot(u, v)); p = onMask(Math.asin(d), Math.atan2(u, v), 1, true); u += (x - p[0]) / MASK.w * 0.8; v += (y - p[1]) / MASK.up * 0.8; }
    return [x, y, p[2] + 0.02];
  };
  const bar = (pts, r = 0.0027) => { const list = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 4; k++) list.push(at([0, 1].map((c) => pts[i][c] + (pts[i + 1][c] - pts[i][c]) * k / 4))); list.push(at(pts.at(-1))); M.bar(list, r, { rows: list.length * 2, cols: 6, color: steel, uv: plain }); };
  const edge = (t) => { const p = onMask(opening(t) + 0.045, t, 1, true); return [p[0], p[1]]; };
  bar([...Array(41)].map((_, i) => edge(i / 40 * TAU)), 0.0038);
  const wide = (y) => { let best = 0; for (let t = 0; t < Math.PI; t += 0.02) { const p = edge(t); if (Math.abs(p[1] - y) < 0.004) best = Math.max(best, p[0]); } return best; };
  for (const y of [0.045, -0.012, -0.038, -0.064]) { const x = wide(y); if (x) bar([[-x, y], [0, y], [x, y]]); }
  const top = (x) => { let y = 0; for (let t = 0; t < 1.5; t += 0.02) { const p = edge(t); if (p[0] <= x) y = p[1]; } return y; }, bottom = (x) => { let y = 0; for (let t = Math.PI; t > 1.6; t -= 0.02) { const p = edge(t); if (p[0] <= x) y = p[1]; } return y; };
  for (const x of [0, 0.019, 0.054, 0.088]) for (const s of x ? [1, -1] : [1]) bar([[s * x, top(x)], [s * x, 0.045], [s * x, -0.012], [s * x, bottom(x)]]);
  return M.build();
}

// The padded collar around his neck, sloping back into his jersey, stitched in rolls.
export function collarGeometry() {
  const rings = [[-0.07, 0.07, -0.02], [-0.09, 0.081, -0.026], [-0.108, 0.078, -0.033], [-0.128, 0.086, -0.041], [-0.146, 0.083, -0.05], [-0.168, 0.091, -0.06], [-0.2, 0.094, -0.078]];
  return new MeshBuilder().loft(rings.map(([y, r, z]) => [y, 0, z, r, r, r]), { seg: 26, color: "#4a505b" }).build();
}

export function visorGeometry() {
  const M = new MeshBuilder();
  // deepest over his eyes, sweeping up toward the temples
  M.grid(6, 24, (i, j) => { const u = j / 12 - 1, a = u * 1.16, t = i / 6, y = 0.071 - t * 0.09 * (1 - 0.42 * ss(Math.abs(u), 0.45, 1)); return [Math.sin(a) * (0.128 + t * 0.001), y, Math.cos(a) * (0.168 + t * 0.003) - 0.006]; });
  return M.build();
}

// A full cage in place of a visor: steel bars around the face, down under the chin.
export function cageGeometry(color) {
  const M = new MeshBuilder(), c = new THREE.Color(color), wide = 1.12;
  const at = (a, y) => { const low = Math.max(0, -y) / 0.13; return [Math.sin(a) * (0.128 - low * 0.02), y, Math.cos(a) * (0.176 - low * 0.016) - 0.006]; };
  const arc = (y, r) => M.bar(Array.from({ length: 9 }, (_, i) => at((i / 4 - 1) * wide * (y < -0.08 ? 0.85 : 1), y)), r, { rows: 20, cols: 6, color: c });
  for (const y of [0.045, 0.012, -0.021, -0.054, -0.087]) arc(y, 0.0026);
  arc(0.068, 0.0045); arc(-0.122, 0.0045);
  for (const a of [-1.12, -0.75, -0.38, 0, 0.38, 0.75, 1.12]) M.bar([0.068, 0.02, -0.03, -0.08, -0.122].map((y) => at(a * (y < -0.08 ? 0.85 : 1), y)), Math.abs(a) > 1 ? 0.0045 : 0.0026, { rows: 12, cols: 6, color: c });
  return M.build();
}

// A stick, butt at the origin, straight down -y, its blade pointing to +z. Length to the ice: STICK.
export const STICK = 1.4;
// How the shaft bows when it bends: 0 at the butt and the blade, 1 in the middle, below the lower hand. at: meters from the butt.
export const bow = (at) => Math.sin(Math.PI * Math.min(1, Math.max(0, at / STICK)) ** 1.15);
export function stickGeometry(goalie, colors) {
  const M = new MeshBuilder(), [shaft, tape, blade] = colors, n = goalie ? 0.62 : 0;
  M.loft([[0.0, 0, 0, 0.002, 0.002], [-0.002, 0, 0, 0.015, 0.02], [-0.03, 0, 0, 0.015, 0.02], [-0.032, 0, 0, 0.011, 0.016, 0.016, 4], [-0.16, 0, 0, 0.011, 0.016, 0.016, 4], ...(goalie ? [] : [0.26, 0.37, 0.48, 0.59, 0.7, 0.81, 0.92, 1.03, 1.14, 1.25].map((y) => [-y, 0, 0, 0.011, 0.0165, 0.0165, 4])), [-STICK + 0.05 + n, 0, 0, 0.01, 0.017, 0.017, 4]], { seg: 8, sub: 1, color: (i, j, p) => (p[1] > -0.17 ? tape : shaft) });
  if (goalie) M.loft([[-STICK + 0.7, 0, 0, 0.011, 0.02, 0.02, 4], [-STICK + 0.62, 0, 0, 0.012, 0.045, 0.045, 5], [-STICK + 0.05, 0, 0, 0.012, 0.047, 0.045, 5], [-STICK + 0.02, 0, 0.01, 0.012, 0.05, 0.04, 5]], { seg: 10, sub: 1, color: shaft });
  const h = goalie ? 0.095 : 0.075, len = goalie ? 0.36 : 0.32;
  // the blade: a thin curved strip, taped
  const at = (i, j) => { const t = j / 10, e = [[-0.007, 0], [-0.007, h], [0.007, h], [0.007, 0], [-0.007, 0]][i]; const lift = t > 0.85 ? (t - 0.85) * 0.12 : 0; return [e[0] + t * t * 0.03, -STICK + 0.004 + (e[1] ? e[1] - lift * 0.6 : lift), -0.02 + t * len]; };
  M.grid(4, 10, at, { color: goalie ? blade : new THREE.Color(blade).multiplyScalar(0.8) });
  const geo = M.build();
  // bent one meter toward +x, the side of the blade the puck is on (how much of it shows is the mesh's morphTargetInfluences)
  if (!goalie) { const p = geo.attributes.position, d = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) d[i * 3] = bow(-p.getY(i)); geo.morphAttributes.position = [new THREE.BufferAttribute(d, 3)]; geo.morphTargetsRelative = true; }
  return geo;
}
