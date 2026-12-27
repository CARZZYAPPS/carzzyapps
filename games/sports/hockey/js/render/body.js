// Shapes of a hockey player: a loose long-sleeved jersey, padded pants, socks over shin pads, skates and
// gloves, on the same skeleton as the football players. Units are yards, +z is the front, +x is his left.
import * as THREE from "three";
import { MeshBuilder } from "../../../football/js/render/mesh.js";
import { BONES as FB, joints } from "../../../football/js/render/body.js";
import { JERSEY } from "./textures.js";

// the football skeleton plus ankles, so a skate can stay flat on the ice
export const BONES = { ...FB, ftL: 11, ftR: 12 };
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
  const [s0, s1] = JERSEY.sleeve;
  for (const side of [1, -1]) {
    const x = side * J.sh[0], y = 1.08 + J.sh[1], sh = side > 0 ? B.shL : B.shR, el = side > 0 ? B.elL : B.elR, k = 0.6 + g * 0.4, ey = y - 0.33, end = ey - 0.235;
    M.loft([[y + 0.085, x, 0, 0.012], [y + 0.07, x, 0, 0.085 * k], [y + 0.02, x, 0, 0.138 * k, 0.142 * k], [y - 0.08, x, 0, 0.136 * k, 0.138 * k], [y - 0.2, x, 0, 0.114 * k, 0.118 * k], [ey, x, 0, 0.112 * k, 0.118 * k], [ey - 0.1, x, 0, 0.106 * k, 0.108 * k], [end, x, 0, 0.092 * k], [end - 0.002, x, 0, 0.078 * k], [end + 0.03, x, 0, 0.05 * k]],
      { seg: 16, sub: 2, bones: (i, j, p) => (p.y > y - 0.12 ? [B.chest, sh, 1] : [sh, el, 1 - ss(p.y, ey - 0.06, ey + 0.06)]), uv: (i, j, p) => [s0 + (s1 - s0) * (0.06 + 0.88 * (0.5 + 0.5 * Math.sin((j / 16) * TAU))), Math.min(1, Math.max(0, (p[1] - end) / (y + 0.05 - end)))],
        shape: (p, a, yy) => { const f = 1 + 0.035 * Math.sin(a * 4 + yy * 42); return [x + (p[0] - x) * f, p[1], p[2] * f]; } });
  }
  return M.build({ skinned: true });
}

export function gearGeometry(g, goalie, detail, bare = false) {
  const M = new MeshBuilder(detail), J = joints(g, true);
  const o = (part, more) => { const p = typeof part === "string" ? P[part] : part; return { part: p, uv: (i, j, q) => [((typeof p === "function" ? p(i, j, q) : p) + 0.5) / PARTS.length, 0.5], ...more }; };
  const box = (x, y, z, w, h, d, part, bones, m) => {     // a rounded pad
    M.loft([[y + h / 2, x, z, w * 0.36, d * 0.3, d * 0.3, 5], [y + h * 0.44, x, z, w / 2, d / 2, d / 2, 5], [y, x, z, w * 0.52, d * 0.54, d / 2, 5], [y - h * 0.44, x, z, w / 2, d / 2, d / 2, 5], [y - h / 2, x, z, w * 0.36, d * 0.3, d * 0.3, 5]], o(part, { seg: 20, sub: 2, bones: [bones, bones, 0], m }));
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
    } else if (!goalie) {
      const m = new THREE.Matrix4().makeTranslation(sx, ey - 0.245, 0).multiply(new THREE.Matrix4().makeScale(1.28, 1.1, 1.28));     // big and padded
      const fore = [el, el, 0];
      M.loft([[0.05, 0, 0, 0.064, 0.064], [0.045, 0, 0, 0.078, 0.076], [-0.02, 0, 0, 0.072, 0.07], [-0.045, 0, 0, 0.058, 0.06], [-0.05, 0, 0.004, 0.062, 0.068, 0.06, 2.8], [-0.095, 0, 0.012, 0.064, 0.07, 0.058, 3], [-0.14, 0, 0.018, 0.058, 0.06, 0.052, 3], [-0.158, 0, 0.018, 0.02, 0.02]],
        o((i, j, p) => (p[1] > -0.004 && p[1] < 0.028 ? P.trim : p[2] < -0.02 ? P.palm : P.glove), { seg: 16, sub: 2, bones: fore, m, color: (i, j, p) => gray(1 - 0.22 * Math.max(0, Math.cos(p[1] * 180))) }));
      M.bar([[side * -0.03, -0.05, 0.05], [side * -0.055, -0.085, 0.075], [side * -0.045, -0.12, 0.07]], 0.024, o("glove", { rows: 5, cols: 7, bones: fore, m }));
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
        box(sx, ey - 0.27, 0.085, 0.24, 0.4, 0.06, "pad", el);
        box(sx, ey - 0.16, 0.112, 0.2, 0.07, 0.03, "trim", el);
        M.ball(sx, ey - 0.31, 0, 0.065, 0.09, 0.07, o("palm", { bones: [el, el, 0] }));
      }
    }
  }
  return M.build({ skinned: true });
}

// Head shapes, around the middle of the face (0, 0, 0). Colors: shell, trim, dark (vents).
export function helmetGeometry(colors) {
  const M = new MeshBuilder(), C = colors.map((c) => new THREE.Color(c));
  // a shell down to the ears and the back of the neck, open at the face
  const rows = 14, cols = 32;
  M.grid(rows, cols, (i, j) => {
    const a = (j / cols) * TAU, f = Math.max(0, Math.cos(a)), low = 0.052 - 0.1 * (1 - ss(f, 0.0, 0.62)) - 0.018 * Math.max(0, -Math.cos(a));
    const t = i / rows * Math.PI * 0.5, y = 0.172 - (1 - Math.cos(t)) * (0.172 - low), r = Math.sin(t) ** 0.72;
    const flat = 1 + 0.03 * Math.sin(a * 2) ** 2;
    return [Math.sin(a) * 0.118 * r * flat, y, Math.cos(a) * 0.142 * r * flat - 0.006];
  }, { color: (i, j, p) => (i === rows ? C[1] : Math.abs(p[0]) < 0.014 && p[1] > 0.1 ? C[1] : (i === 7 || i === 9) && j % 4 === 2 ? C[2] : C[0]) });
  // ear guards, and the strap under his chin
  for (const s of [1, -1]) {
    M.ball(s * 0.112, -0.006, 0.0, 0.007, 0.031, 0.026, { color: C[2], rows: 6, cols: 10 });
    M.bar([[s * 0.113, -0.03, 0.012], [s * 0.1, -0.082, 0.045], [s * 0.052, -0.13, 0.088], [0, -0.137, 0.1]], 0.0042, { rows: 10, cols: 5, color: C[2] });
  }
  return M.build();
}

// ---- A goalie's mask: a shell around an open face, a steel cage over the opening and a plate at the back held on by straps.
// Spots on it are said by how far around from straight ahead they are (out, 0 to PI) and which way (turn, 0 up, + his left).
const MASK = { w: 0.127, up: 0.176, down: 0.158, front: 0.166, back: 0.15 };
function onMask(out, turn, k = 1) {
  const s = Math.sin(out), dx = s * Math.sin(turn), dy = s * Math.cos(turn), dz = Math.cos(out), low = Math.max(0, -dy);
  // the jaw is narrower and the chin sticks out
  const jaw = 1 - 0.3 * low ** 1.6, chin = 0.05 * ss(low, 0.3, 0.8) * Math.max(0, dz + 0.35);
  return [dx * MASK.w * jaw * k, 0.012 + dy * (dy > 0 ? MASK.up : MASK.down) * k, (dz * (dz > 0 ? MASK.front : MASK.back) + chin) * k - 0.004];
}
// where the opening for his face ends, and where the front of the mask ends
const opening = (turn) => { const c = Math.cos(turn), s = Math.abs(Math.sin(turn)); return 1 / ((s / 0.79) ** 2.6 + (Math.abs(c) / (c > 0 ? 0.36 : 0.56)) ** 2.6) ** (1 / 2.6); };
const rimOf = (turn) => 1.72 + 0.5 * ss(Math.cos(turn), -0.1, 0.8) - 0.12 * ss(-Math.cos(turn), 0.3, 1);
// where a spot is on the painted picture (maskTexture); the corners of the picture are left white for everything that isn't painted
export const MASK_R = 0.47;
const PLAIN = [0.03, 0.03];

export function maskGeometry(detail = 1) {
  const M = new MeshBuilder(), fine = detail < 0.6 ? 0.6 : 1, n = Math.round(60 * fine), rows = Math.round(14 * fine), plain = () => PLAIN;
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
  M.grid(8, n, (i, j) => { const t = turnOf(j), a = rimOf(t) - 0.25; return onMask(a + (Math.PI - a) * (i / 8), t, 0.945); }, { uv: plain, color: dark });
  // the back plate and its straps
  const plate = (i, j) => { const a = (j / 20) * -TAU, r = (i / 5) * (0.86 - 0.16 * Math.cos(a)); return [Math.PI - r, a]; };
  M.grid(5, 20, (i, j) => { const [o, t] = plate(5 - i, j), p = onMask(o, t, 1.0); p[1] += 0.008; return p; }, { uv: (i, j) => paint(...plate(5 - i, j)), color: white });
  for (const s of [1, -1]) for (const [t0, t1, o] of [[0.75, 0.9, 2.52], [1.62, 1.62, 2.4], [2.25, 2.1, 2.36]]) {
    const pts = [0, 0.33, 0.67, 1].map((k) => onMask((rimOf(t0) - 0.1) + (o - rimOf(t0) + 0.1) * k, s * (t0 + (t1 - t0) * k), 1.015));
    M.bar(pts, 0.0058, { rows: 8, cols: 5, color: "#1b1d22", uv: plain });
  }
  // holes to breathe through: over his forehead and beside his chin; and the clips that hold the cage
  const dot = (o, t, r, color, k = 1.0) => { const p = onMask(o, t, k); M.ball(p[0], p[1], p[2], r, r, r, { rows: 4, cols: 8, color, uv: plain }); };
  for (const s of [1, -1]) {
    for (const [o, t] of [[1.02, 0.17], [1.18, 0.2], [1.02, 0.42], [1.18, 0.45]]) dot(o, s * t, 0.0052, dark, 0.985);
    for (const o of [0.98, 1.12]) dot(o, s * 2.55, 0.005, dark, 0.985);
    for (const t of [0.55, 1.35, 2.3]) dot(opening(t) + 0.055, s * t, 0.0066, "#9aa1aa", 1.004);
  }
  // the cage stands off the opening. Two gaps for his eyes, closer bars below them.
  const at = ([x, y]) => { const u = x / MASK.w, v = (y - 0.012) / (y > 0.012 ? MASK.up : MASK.down), low = Math.max(0, -v); return [x, y, MASK.front * Math.sqrt(Math.max(0.05, 1 - u * u - v * v)) + 0.05 * ss(low, 0.3, 0.8) + 0.009]; };
  const bar = (pts, r = 0.0027) => { const list = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 4; k++) list.push(at([0, 1].map((c) => pts[i][c] + (pts[i + 1][c] - pts[i][c]) * k / 4))); list.push(at(pts.at(-1))); M.bar(list, r, { rows: list.length * 2, cols: 6, color: steel, uv: plain }); };
  const edge = (t) => { const p = onMask(opening(t) + 0.035, t); return [p[0], p[1]]; };
  bar([...Array(25)].map((_, i) => edge(i / 24 * TAU)), 0.0038);
  const wide = (y) => { let best = 0; for (let t = 0; t < Math.PI; t += 0.02) { const p = edge(t); if (Math.abs(p[1] - y) < 0.004) best = Math.max(best, p[0]); } return best; };
  for (const y of [-0.012, -0.037, -0.061]) { const x = wide(y); if (x) bar([[-x, y], [0, y], [x, y]]); }
  const top = (x) => { let y = 0; for (let t = 0; t < 1.5; t += 0.02) { const p = edge(t); if (p[0] <= x) y = p[1]; } return y; }, bottom = (x) => { let y = 0; for (let t = Math.PI; t > 1.6; t -= 0.02) { const p = edge(t); if (p[0] <= x) y = p[1]; } return y; };
  bar([[0, top(0)], [0, bottom(0)]]);
  for (const s of [1, -1]) {
    bar([[s * 0.026, -0.012], [s * 0.026, bottom(0.026)]]); bar([[s * 0.052, -0.012], [s * 0.051, bottom(0.05)]]);
    bar([[s * 0.012, top(0.012) - 0.001], [s * 0.022, 0.044], [s * 0.05, 0.046], [s * 0.078, 0.036], [s * wide(0.02), 0.02]]);      // over his eye
    bar([[s * 0.078, 0.036], [s * 0.08, -0.012]]);
  }
  return M.build();
}

export function visorGeometry() {
  const M = new MeshBuilder();
  M.grid(5, 18, (i, j) => { const a = (j / 18 - 0.5) * 2.5, y = 0.062 - (i / 5) * 0.075; return [Math.sin(a) * (0.12 + i * 0.001), y, Math.cos(a) * (0.146 + i * 0.002) - 0.006]; });
  return M.build();
}

// A full cage in place of a visor: steel bars around the face, down under the chin.
export function cageGeometry(color) {
  const M = new MeshBuilder(), c = new THREE.Color(color), wide = 1.12;
  const at = (a, y) => { const low = Math.max(0, -y) / 0.13; return [Math.sin(a) * (0.128 - low * 0.02), y, Math.cos(a) * (0.17 - low * 0.012) - 0.006]; };
  const arc = (y, r) => M.bar(Array.from({ length: 9 }, (_, i) => at((i / 4 - 1) * wide * (y < -0.08 ? 0.85 : 1), y)), r, { rows: 20, cols: 6, color: c });
  for (const y of [0.045, 0.012, -0.021, -0.054, -0.087]) arc(y, 0.0026);
  arc(0.068, 0.0045); arc(-0.122, 0.0045);
  for (const a of [-1.12, -0.75, -0.38, 0, 0.38, 0.75, 1.12]) M.bar([0.068, 0.02, -0.03, -0.08, -0.122].map((y) => at(a * (y < -0.08 ? 0.85 : 1), y)), Math.abs(a) > 1 ? 0.0045 : 0.0026, { rows: 12, cols: 6, color: c });
  return M.build();
}

// A stick, butt at the origin, straight down -y, its blade pointing to +z. Length to the ice: STICK.
export const STICK = 1.4;
export function stickGeometry(goalie, colors) {
  const M = new MeshBuilder(), [shaft, tape, blade] = colors, n = goalie ? 0.62 : 0;
  M.loft([[0.0, 0, 0, 0.002, 0.002], [-0.002, 0, 0, 0.015, 0.02], [-0.03, 0, 0, 0.015, 0.02], [-0.032, 0, 0, 0.011, 0.016, 0.016, 4], [-0.16, 0, 0, 0.011, 0.016, 0.016, 4], [-STICK + 0.05 + n, 0, 0, 0.01, 0.017, 0.017, 4]], { seg: 8, sub: 1, color: (i, j, p) => (p[1] > -0.17 ? tape : shaft) });
  if (goalie) M.loft([[-STICK + 0.7, 0, 0, 0.011, 0.02, 0.02, 4], [-STICK + 0.62, 0, 0, 0.012, 0.045, 0.045, 5], [-STICK + 0.05, 0, 0, 0.012, 0.047, 0.045, 5], [-STICK + 0.02, 0, 0.01, 0.012, 0.05, 0.04, 5]], { seg: 10, sub: 1, color: shaft });
  const h = goalie ? 0.095 : 0.075, len = goalie ? 0.36 : 0.32;
  // the blade: a thin curved strip, taped
  const at = (i, j) => { const t = j / 10, e = [[-0.007, 0], [-0.007, h], [0.007, h], [0.007, 0], [-0.007, 0]][i]; const lift = t > 0.85 ? (t - 0.85) * 0.12 : 0; return [e[0] + t * t * 0.03, -STICK + 0.004 + (e[1] ? e[1] - lift * 0.6 : lift), -0.02 + t * len]; };
  M.grid(4, 10, at, { color: goalie ? blade : new THREE.Color(blade).multiplyScalar(0.8) });
  return M.build();
}
