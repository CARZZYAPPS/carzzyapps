// A player's head: a sculpted face with eyes, lids, brows, lips, ears, hair and beard in one
// vertex-colored mesh, so it costs a single draw call. Local +z is the front, y = 0 is just below the eyes.
import * as THREE from "three";
import { MeshBuilder } from "./mesh.js";
import { SKIN_TONES, HAIR_COLORS, EYE_COLORS } from "../engine/looks.js";

const ss = THREE.MathUtils.smoothstep;
const G = (v, s) => Math.exp(-((v / s) ** 2));
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
const noise = (x, y, z) => Math.sin(x * 410 + y * 170) * Math.sin(y * 390 - z * 230) * Math.sin(z * 430 + x * 190);

const TOP = 0.135, MID = 0.045, LOW = -0.118, CHIN = -0.138;
// height, half width, front depth, back depth from the forehead down to the chin
const PROFILE = [
  [0.045, 0.0865, 0.1, 0.108], [0.01, 0.0855, 0.1, 0.107], [-0.02, 0.0835, 0.0985, 0.1], [-0.05, 0.079, 0.096, 0.085],
  [-0.08, 0.071, 0.0935, 0.062], [-0.105, 0.06, 0.09, 0.04], [-0.118, 0.052, 0.087, 0.03], [-0.138, 0.04, 0.08, 0.02],
];
// Oval, round, square, long, heart, slim, wide: width, height and how wide the jaw is
const SHAPES = [{ w: 1, h: 1, jaw: 1 }, { w: 1.06, h: 0.96, jaw: 1.1 }, { w: 1.02, h: 0.99, jaw: 1.2 }, { w: 0.95, h: 1.07, jaw: 0.98 }, { w: 1.02, h: 1.02, jaw: 0.84 }, { w: 0.93, h: 1.02, jaw: 0.92 }, { w: 1.09, h: 1, jaw: 1.13 }];
// Medium, small, wide, long, button, broad, narrow: half width, how far it sticks out, length
const NOSES = [[1, 1, 1], [0.85, 0.8, 0.94], [1.32, 0.98, 1], [0.95, 1.18, 1.12], [0.98, 1.02, 0.86], [1.5, 1.1, 1.06], [0.74, 1.08, 1.04]];

function profile(y, S) {
  let r;
  if (y >= MID) { const k = Math.sqrt(Math.max(0, 1 - ((y - MID) / (TOP - MID)) ** 2)); r = [0.0865 * k, 0.1 * k, 0.108 * k]; } else {
    let i = 0;
    while (i < PROFILE.length - 2 && y < PROFILE[i + 1][0]) i++;
    const a = PROFILE[i], b = PROFILE[i + 1], t = (a[0] - y) / (a[0] - b[0]);
    r = [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t);
    if (y < LOW) { const k = Math.sqrt(Math.max(0, 1 - ((LOW - y) / (LOW - CHIN)) ** 2)); r = [r[0] * k, r[1] * (0.45 + 0.55 * k), r[2] * k]; }
  }
  const jaw = 1 + (S.jaw - 1) * ss(-y, 0.02, 0.09);
  return [r[0] * S.w * jaw, r[1], r[2]];
}

export function buildFace(look, helmet, hi = false) {
  const M = new MeshBuilder();
  const S = SHAPES[look.face];
  const skin = new THREE.Color(SKIN_TONES[look.skin]), hair = new THREE.Color(HAIR_COLORS[look.hairC]);
  const up = new THREE.Matrix4().makeScale(1, S.h, 1);
  const [nw, nl, nh] = NOSES[look.nose];

  // the features, as how far the face stands out at a spot
  const relief = (x, y) => {
    const X = Math.abs(x), ny = y / nh;
    const bridge = ny > -0.046 ? 0.0235 * nl * ss(-ny, -0.03, 0.05) ** 1.25 : 0.0225 * nl * (1 - ss(-ny, 0.046, 0.0605));
    const width = (0.0058 + 0.0042 * ss(-ny, 0.01, 0.045)) * nw;
    return bridge * G(X, width)
      + 0.0105 * G(X - 0.0118 * nw, 0.0062) * G(ny + 0.0475, 0.0068)
      - 0.0135 * G(X - 0.032, 0.0185) * G(y - 0.005, 0.0125)
      + 0.0052 * G(X - 0.032, 0.021) * G(y - 0.0255, 0.0085)
      + 0.0058 * G(X - 0.053, 0.018) * G(y + 0.024, 0.014)
      - 0.0022 * G(X - 0.026 - 0.35 * Math.max(0, -y - 0.05), 0.0045) * ss(-y, 0.045, 0.055) * (1 - ss(-y, 0.075, 0.09))
      - 0.004 * G(X - 0.045, 0.017) * G(y + 0.07, 0.022)
      + 0.0055 * G(x, 0.026) * G(y + 0.079, 0.015)
      - 0.0032 * G(x, 0.02) * G(y + 0.097, 0.006)
      + 0.008 * G(x, 0.02) * G(y + 0.118, 0.012);
  };
  // the front of the face at a spot
  const front = (x, y) => { const [rx, rf] = profile(y, S); return rf * Math.sqrt(Math.max(0.02, 1 - (x / rx) ** 2)) + relief(x, y); };

  // ---- the head as a grid, finer at the front
  const nTop = hi ? 16 : 7, nMid = hi ? 50 : 20, nLow = hi ? 6 : 3, rows = nTop + nMid + nLow, cols = hi ? 84 : 36;
  const rowY = (i) => (i <= nTop ? MID + (TOP - MID) * Math.cos((i / nTop) * Math.PI / 2) : i <= nTop + nMid ? MID + (LOW - MID) * ((i - nTop) / nMid) : LOW + (CHIN - LOW) * Math.sin(((i - nTop - nMid) / nLow) * Math.PI / 2));
  const colA = (j) => { let t = j / cols; if (t > 0.5) t -= 1; return Math.PI * 2 * (0.5 * t + 2 * t * t * t); };
  const at = (i, j) => {
    const y = rowY(i), a = colA(j), [rx, rf, rb] = profile(y, S), s = Math.sin(a), c = Math.cos(a);
    const x = rx * s;
    return [x, y, c > 0 ? c * rf + relief(x, y) * ss(c, 0.12, 0.45) : c * rb];
  };
  const line = (x, y, z) => { // how far inside the hair a spot is
    const h = 0.079 - 0.006 * G(x, 0.02) - 0.034 * (1 - ss(z, 0.035, 0.07)) - 0.05 * (1 - ss(z, 0.018, 0.036)) + 0.03 * (1 - ss(z, -0.012, 0.012)) - 0.085 * (1 - ss(z, -0.062, -0.026));
    return y - h;
  };
  const jaw = (x, y, z) => Math.min(-0.045 - 0.032 * ss(z, 0.03, 0.075) + 0.018 * (1 - ss(z, -0.005, 0.03)) - y, z + 0.004);
  const warm = mix(skin, "#a33a26", 0.16), deep = mix(skin, "#2a0f0a", 0.28), stubble = mix(skin, hair.clone().multiplyScalar(0.55), 0.36), scalp = mix(skin, hair, 0.72);
  M.grid(rows, cols, at, { m: up, color: (i, j, [x, y, z]) => {
    const X = Math.abs(x), c = skin.clone();
    if (z > 0) {
      c.lerp(warm, 0.7 * G(X - 0.05, 0.022) * G(y + 0.032, 0.02) + 0.6 * G(X, 0.018) * G(y + 0.046, 0.01));
      c.lerp(deep, 0.55 * G(X - 0.032, 0.02) * G(y - 0.004, 0.011) + 0.3 * G(X, 0.014) * G(y + 0.0595, 0.004) + 0.22 * G(X, 0.02) * G(y + 0.097, 0.005));
    }
    c.lerp(deep, 0.6 * ss(-y, 0.112, 0.138));
    if (look.beard === 1 || look.beard === 6) c.lerp(stubble, ss(jaw(x, y, z), -0.012, 0.012) * 0.9);
    if (look.beard === 1 && z > 0) c.lerp(stubble, 0.8 * G(X, 0.026) * G(y + 0.0645, 0.006));
    if (look.hair && !helmet) c.lerp(scalp, ss(line(x, y, z), -0.004, 0.006));
    return c.multiplyScalar(1 + noise(x, y, z) * 0.025);
  } });

  // ---- eyes with lids
  // how far the upper and lower lids open, and how much the outer corner tips up
  const [uo, lo, tip] = [[0.3, 0.33, 0.09], [0.42, 0.42, 0.09], [0.19, 0.24, 0.09], [0.1, 0.36, 0.02], [0.28, 0.3, 0.24], [0.28, 0.34, -0.1]][look.eyes];
  const n = hi ? 18 : 9;
  const eyeC = new THREE.Color(EYE_COLORS[look.eyeC]);
  for (const s of [1, -1]) {
    const ex = s * 0.0335, ey = 0.004, R = 0.0138, ez = front(ex, ey) + 0.0065 - R;
    const ring = [0, 0.17, 0.19, 0.28, 0.42, 0.47, 0.54, 0.9, 1.4];
    M.grid(ring.length - 1, n, (i, j) => { const t = ring[i], a = (j / n) * Math.PI * 2; return [ex + Math.sin(t) * Math.sin(a) * R, ey - Math.sin(t) * Math.cos(a) * R, ez + Math.cos(t) * R]; }, {
      m: up, color: (i) => (i <= 1 ? "#050505" : i <= 3 ? eyeC : i <= 4 ? mix(eyeC, "#000", 0.25) : i === 5 ? mix(eyeC, "#000", 0.65) : i === 6 ? "#cfc6bd" : "#a89c92") });
    const W = 1.12, lash = mix(skin, "#0b0705", 0.88);
    const open = (az, h) => h * Math.max(0, 1 - (az / W) ** 2) ** 0.7 + az * s * tip - 0.05;
    for (const top of [true, false]) {
      const k = hi ? 6 : 3, r = R + (top ? 0.0017 : 0.0008);
      M.grid(k, n, (i, j) => {
        const az = -W + (2 * W * j) / n, e = top ? open(az, uo) : open(az, -lo), t = i / k;
        const el = top ? 1.45 + (e - 1.45) * t : e + (-1.05 - e) * t;
        return [ex + r * Math.cos(el) * Math.sin(az), ey + r * Math.sin(el), ez + r * Math.cos(el) * Math.cos(az)];
      }, { m: up, color: (i) => (top ? (i === k ? lash : mix(skin, deep, 0.35 + 0.35 * (i / k))) : i === 0 ? mix(skin, lash, 0.35) : mix(skin, deep, 0.25)) });
    }
    // eyebrow
    // half thickness, how much the inner end dips, how high it arches
    const [bt, tilt, arch] = [[0.0052, 0, 0.0042], [0.0032, 0, 0.0042], [0.0076, 0.0005, 0.0042], [0.0056, 0.0045, 0.0042], [0.0096, 0.001, 0.003], [0.0046, 0.001, 0.0092], [0.0048, -0.0045, 0.003]][look.brow];
    const bc = mix(hair, skin, 0.22), bn = hi ? 14 : 7;
    M.grid(4, bn, (i, j) => {
      const t = s > 0 ? j / bn : 1 - j / bn, x = 0.0135 + t * 0.041, v = i / 2 - 1; // t: inner end to outer end
      const y = 0.0225 + arch * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.6) - 0.016 * Math.max(0, t - 0.62) - tilt * (1 - t) - v * bt * (1 - 0.6 * t * t) * (0.75 + 0.25 * Math.min(1, t * 6)) * (hi ? 1 + 0.18 * Math.sin(j * 5) : 1);
      return [s * x, y, front(s * x, y) + (Math.abs(v) === 1 ? -0.0004 : 0.0022)];
    }, { m: up, color: (i, j) => bc.clone().multiplyScalar(0.85 + 0.3 * ((j * 7) % 3) / 2) });
    // nostril and ear
    M.ball(s * 0.0072 * nw, -0.0535 * nh, front(s * 0.0072 * nw, -0.0525 * nh) - 0.0015, 0.0027 * nw, 0.0012, 0.0032, { rows: 4, cols: 6, color: mix(skin, "#1a0a07", 0.6), m: up });
    if (!helmet) {
      const big = [1, 0.82, 1.25][look.ears];
      const E = up.clone().multiply(new THREE.Matrix4().makeTranslation(s * (0.0845 * S.w), -0.006, -0.012)).multiply(new THREE.Matrix4().makeRotationY(-s * 0.32)).multiply(new THREE.Matrix4().makeRotationX(-0.12)).multiply(new THREE.Matrix4().makeScale(big, big, big));
      M.grid(hi ? 16 : 8, hi ? 20 : 10, (i, j) => {
        const t = (i / (hi ? 16 : 8)) * Math.PI, a = (j / (hi ? 20 : 10)) * Math.PI * 2;
        const z = Math.sin(t) * Math.cos(a), y = Math.cos(t), x = Math.sin(t) * Math.sin(a), r = Math.hypot(y * 0.95, z);
        const cup = x * s > 0 ? 1 - 0.85 * G(r, 0.5) + 0.35 * G(Math.hypot(y + 0.05, z + 0.12), 0.24) : 1;
        return [x * 0.0125 * cup, y * 0.031 * (y < 0 ? 0.95 : 1), z * (y < -0.3 ? 0.0165 : 0.0205) - (y > 0 ? 0.003 * y : 0)];
      }, { m: E, color: (i, j, p) => mix(skin, deep, 0.75 * G(Math.hypot(p[1] / 0.031, p[2] / 0.02), 0.55)).lerp(warm, 0.35) });
    }
  }

  // ---- lips
  const w = [0.0245, 0.028, 0.025, 0.0315, 0.0262, 0.0245, 0.026][look.mouth], full = [1, 0.95, 0.72, 0.9, 1.45, 0.5, 0.9][look.mouth], my = -0.0785;
  const lip = mix(skin, "#a8433c", look.skin === 6 || look.skin === 0 ? 0.55 : 0.36), dark = mix(lip, "#1c0605", 0.62), ln = hi ? 20 : 10;
  const seam = (u) => my + [0.0006, 0.0068, -0.0032, 0.0105, 0.0006, 0, 0.002][look.mouth] * u * u + (look.mouth === 6 ? 0.0045 * u : 0) + 0.0008 * Math.cos(u * 9) * (1 - u * u);
  for (const top of [true, false]) {
    M.grid(5, ln, (i, j) => {
      const u = -1 + (2 * j) / ln, x = u * w, k = (1 - u * u) ** 0.6, e = i / 5;
      const edge = top ? 0.0078 * full * k * (1 - 0.2 * G(u, 0.16)) : -0.0098 * full * (1 - u * u) ** 0.8;
      const y = seam(u) + edge * (top ? 1 - e : e);
      return [x, y, front(x, y) + 0.0004 + (top ? 0.0014 : 0.0024) * full * k * Math.sin(Math.min(1, 0.08 + e * 0.92) * Math.PI) - ((top ? i === 5 : i === 0) ? 0.0012 : 0)];
    }, { m: up, color: (i) => ((top ? i === 5 : i === 0) ? dark : top ? mix(lip, deep, 0.25).lerp(skin, i === 0 ? 0.7 : 0) : mix(lip, skin, [0, 0.1, 0.1, 0.15, 0.4, 0.8][i])) });
  }

  // ---- marks and eye black: thin patches on the skin
  const patch = (cx, cy, hx, hy, color, { turn = 0, ragged = 0, lift = 0.0009 } = {}) => {
    const c = Math.cos(turn), q = Math.sin(turn), nx = hi ? 12 : 6;
    M.grid(2, nx, (i, j) => {
      const u = (j / nx) * 2 - 1, v = 1 - i, t = hy * Math.sqrt(Math.max(0.04, 1 - u ** 4)) * (v < 0 ? 1 + ragged * Math.abs(Math.sin(j * 2.3)) : 1);
      const x = cx + u * hx * c - v * t * q, y = cy + u * hx * q + v * t * c;
      return [x, y, front(x, y) + (i === 1 ? lift : 0.0003)];
    }, { m: up, color });
  };
  if (look.eyeblack) for (const s of [1, -1]) patch(s * 0.036, -0.0225, 0.0135, look.eyeblack === 1 ? 0.0042 : 0.005, "#0c0c0d", { ragged: look.eyeblack === 2 ? 2.2 : 0, turn: s * 0.1 });
  if (look.marks === 1 && hi) for (let i = 0; i < 46; i++) {
    const r = (k) => ((Math.sin(i * 37.7 + k * 91.3) * 4375.5) % 1 + 1) % 1, x = (r(1) * 2 - 1) * 0.056, y = -0.012 - r(2) * 0.034, d = 0.0007 + r(3) * 0.0008;
    patch(x, y, d, d, mix(skin, "#6e3418", 0.42), { lift: 0.0004 });
  }
  if (look.marks === 2) M.ball(0.034, -0.062, front(0.034, -0.062), 0.0021, 0.0021, 0.0016, { rows: 4, cols: 8, color: mix(skin, "#24100a", 0.75), m: up });
  if (look.marks === 3) patch(-0.047, -0.042, 0.0185, 0.0013, mix(skin, look.skin === 6 || look.skin === 0 ? "#b0503f" : "#f0c8ac", 0.5), { turn: -0.9, lift: 0.0012 });
  if (look.marks === 4) patch(-0.043, 0.024, 0.0125, 0.0016, mix(skin, "#e8b89c", 0.35), { turn: 1.25, lift: 0.0034 });

  // ---- hair and beards: a shell over part of the head. `edge` is how far inside that part a spot is.
  const shell = (edge, thick, color, { fade = 0.012, rough = 0, tint = 0.16 } = {}) => {
    const E = [];
    const inside = (i, j) => { const q = at(i, j); return edge(q[0], q[1], q[2]); };
    for (let i = 0; i <= rows; i++) { E.push([]); for (let j = 0; j <= cols; j++) E[i].push(inside(i, j)); }
    M.grid(rows, cols, (i, j) => {
      const p = at(i, j), t = typeof thick === "function" ? thick(p[0], p[1], p[2]) : thick;
      const f = ss(E[i][j], -0.004, fade), d = -0.0025 + (t + 0.0025) * f + rough * f * noise(p[0], p[1], p[2]);
      const v = [p[0], p[1] - 0.012, p[2]], l = Math.hypot(...v) || 1;
      return [p[0] + (v[0] / l) * d, p[1] + (v[1] / l) * d, p[2] + (v[2] / l) * d];
    }, { m: up, color: (i, j, p) => color.clone().multiplyScalar(1 + tint * noise(p[0] * 1.7, p[1] * 1.7, p[2] * 1.7) - 0.25 * (1 - ss(E[i][j], 0, 0.02))),
      keep: (i, j) => Math.max(E[i][j], E[i + 1][j], E[i][j + 1], E[i + 1][j + 1]) > -0.008 });
  };
  const mouthGap = (x, y) => (Math.hypot(x / (w + 0.004), (y - my) / 0.0125) - 1) * 0.0125;
  const stache = (x, y) => Math.min(0.0066 * (1 - 0.6 * Math.min(1, Math.abs(x) / 0.031) ** 2) - Math.abs(y + 0.0652 + 0.32 * Math.max(0, Math.abs(x) - 0.012)), 0.031 - Math.abs(x));
  if (look.beard >= 5 && look.beard <= 7) shell((x, y, z) => Math.max(z > 0 ? Math.min(jaw(x, y, z), mouthGap(x, y)) : jaw(x, y, z), z > 0 ? stache(x, y) : -1), (x, y, z) => (look.beard === 6 ? 0.0036 : 0.006 + 0.009 * ss(-y, 0.08, 0.13) + (look.beard === 7 ? 0.045 * ss(-y, 0.1, 0.136) * ss(z, 0, 0.05) * (1 - 0.6 * ss(Math.abs(x), 0.01, 0.05)) : 0)), hair, { rough: 0.0022, tint: 0.3, fade: 0.008 });
  if (look.beard === 4) shell((x, y, z) => Math.min(jaw(x, y, z), z > 0.02 ? Math.max(-0.114 - y, Math.abs(x) - 0.05 - 0.4 * (0.114 + y)) : 1), 0.0045, hair, { rough: 0.0012, tint: 0.3, fade: 0.007 });
  if (look.beard === 3) shell((x, y, z) => (z < 0 ? -1 : Math.max(stache(x, y), Math.min(0.022 - Math.abs(x), -0.097 - y), Math.min(0.0048 - Math.abs(Math.hypot(x, (y + 0.086) * 0.95) - 0.0305), -0.062 - y))), 0.006, hair, { rough: 0.0014, tint: 0.3, fade: 0.006 });
  if (look.beard === 8) shell((x, y, z) => (z < 0 ? -1 : 0.0085 * (1 - Math.hypot(x / 0.0085, (y + 0.1) / 0.0105))), 0.005, hair, { rough: 0.0012, tint: 0.3, fade: 0.005 });
  if (look.beard === 9) shell((x, y, z) => (z < 0 ? -1 : Math.max(stache(x, y), Math.min(0.0052 - Math.abs(Math.abs(x) - 0.0335), y + 0.116, -0.064 - y))), 0.0065, hair, { rough: 0.0014, tint: 0.3, fade: 0.005 });
  if (look.beard === 2) shell((x, y, z) => (z < 0 ? -1 : stache(x, y)), 0.0055, hair, { rough: 0.0012, tint: 0.3, fade: 0.005 });

  // hair that hangs out of the back of the helmet, and everything else with the helmet off
  if (look.hair === 5 || look.hair === 13) {
    const cs = hi ? 40 : 16, wide = look.hair === 5 ? 1.08 : 0.8, drop = look.hair === 5 ? 0.215 : 0.185;
    for (const inner of [false, true]) M.grid(hi ? 14 : 7, cs, (i, j) => {
      if (inner) j = cs - j; // the side toward the neck
      const t = i / (hi ? 14 : 7), a = Math.PI * (1 + wide * (j / cs - 0.5)), r = (inner ? 0.93 + 0.07 * t : 1) + 0.12 * Math.sin(t * 2.6) + 0.035 * Math.sin(j * 2.4);
      return [Math.sin(a) * 0.09 * r, 0.03 - t * drop - 0.012 * Math.cos(j * 1.7) * t, Math.cos(a) * 0.107 * r - 0.004];
    }, { color: (i, j) => hair.clone().multiplyScalar(0.8 + 0.3 * ((j * 5) % 4) / 3) });
  }
  if (look.hair === 11) M.bar([[0, helmet ? -0.07 : 0.055, -0.1], [0, helmet ? -0.09 : 0.06, -0.142], [0.004, -0.06, -0.162], [-0.004, -0.15, -0.15], [0.003, -0.235, -0.148]], (t) => 0.004 + 0.023 * Math.sin(Math.min(1, 0.12 + t * 0.9) * Math.PI) ** 0.7, { rows: hi ? 26 : 10, cols: hi ? 14 : 7, color: (i, j) => hair.clone().multiplyScalar(0.8 + 0.35 * ((j * 5) % 4) / 3) });
  if (look.hair === 6) {
    const rnd = (i) => ((Math.sin(i * 91.7) * 4375.5) % 1 + 1) % 1;
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (0.5 + (i % 13) / 12), low = i < 13, r = low ? 0.092 : 0.1, len = (low ? 0.15 : 0.12) + rnd(i) * 0.045, x = Math.sin(a) * r, z = Math.cos(a) * r * 1.12;
      M.bar([[x * 0.92, low ? 0.0 : 0.03, z * 0.92], [x * 1.12, -0.045, z * 1.1], [x * 1.13, -0.05 - len * 0.55, z * 1.12], [x * (1.06 + rnd(i + 3) * 0.12), -0.05 - len, z * 1.1]], (t) => (t > 0.96 ? 0.003 : 0.0088 + 0.0012 * Math.sin(t * 40)), { rows: hi ? 16 : 7, cols: hi ? 7 : 5, color: (k) => hair.clone().multiplyScalar(k % 2 ? 0.8 : 1.15) });
    }
  }
  if (!helmet) {
    const curl = (x, y, z) => Math.sin(x * 300 + y * 60) * Math.sin(y * 280) * Math.sin(z * 290 + x * 40);
    if (look.hair === 1) shell(line, 0.0022, hair, { fade: 0.016, rough: 0.0006 });
    if (look.hair === 2) shell(line, (x, y, z) => 0.005 + 0.013 * ss(y, 0.03, 0.1) + 0.004 * ss(z, 0.02, 0.08) + 0.0016 * Math.sin(x * 420 + z * 60), hair, { fade: 0.018, tint: 0.28 });
    if (look.hair === 3) shell(line, (x, y, z) => 0.012 + 0.01 * ss(y, 0.02, 0.1) + 0.0055 * curl(x, y, z), hair, { fade: 0.014, tint: 0.45 });
    if (look.hair === 4) {
      // a round afro, tucked into the head around the face and neck
      const k = hi ? 44 : 18;
      M.grid(k, k * 2, (i, j) => {
        const t = (i / k) * Math.PI, a = (j / (k * 2)) * Math.PI * 2, x = Math.sin(t) * Math.sin(a), y = Math.cos(t), z = Math.sin(t) * Math.cos(a);
        const n = Math.sin(x * 23 + y * 9) * Math.sin(y * 21 - z * 8) * Math.sin(z * 24 + x * 7) + 0.6 * Math.sin(x * 47) * Math.sin(y * 45 + x * 20) * Math.sin(z * 49);
        const py = 0.045 + y * 0.15, pz = -0.014 + z * 0.15;
        const show = (1 - (1 - ss(py, 0.045, 0.135)) * ss(pz, -0.025, 0.07)) * ss(py, -0.1, -0.03);
        const r = 0.07 + 0.083 * show + 0.0045 * n * show;
        return [x * r, 0.045 + y * r, -0.014 + z * r];
      }, { m: up, color: (i, j) => hair.clone().multiplyScalar(0.82 + 0.3 * Math.abs(Math.sin(i * 12.9 + j * 78.2) * 43.7 % 1)) });
    }
    if (look.hair === 8) shell(line, (x, y, z) => 0.0014 + (0.0155 + 0.0025 * curl(x, y, z)) * ss(y, 0.05, 0.088), hair, { fade: 0.016, tint: 0.3 });
    if (look.hair === 9) shell(line, (x, y, z) => 0.0055 + 0.009 * ss(y, 0.05, 0.11) + 0.0013 * Math.sin(x * 620), hair, { fade: 0.014, tint: 0.12 });
    if (look.hair === 10 || look.hair === 11) shell(line, (x) => 0.0045 + 0.001 * Math.sin(x * 620), hair, { fade: 0.014, tint: 0.12 });
    if (look.hair === 10) M.ball(0, 0.118, -0.092, 0.036, 0.033, 0.036, { rows: hi ? 16 : 7, cols: hi ? 26 : 10, m: up, color: (i, j) => hair.clone().multiplyScalar(0.8 + 0.35 * Math.abs(Math.sin(i * 0.9 + j * 0.5))) });
    if (look.hair === 12) {
      // braids from the hairline over the head to the neck
      shell(line, 0.0012, mix(hair, skin, 0.3), { fade: 0.012, tint: 0.2 });
      for (let k = -4; k <= 4; k++) {
        const a = k * 0.345, from = 0.4 + Math.abs(k) * 0.19, pts = [];
        for (let i = 0; i <= 9; i++) {
          const t = from + (2.75 - from) * (i / 9), r = Math.sin(t);
          pts.push([Math.sin(a) * r * 0.088, 0.045 + Math.cos(a) * r * 0.091, Math.cos(t) * (t < Math.PI / 2 ? 0.1 : 0.109)]);
        }
        pts.push([Math.sin(a) * 0.045, -0.02, -0.1], [Math.sin(a) * 0.05, -0.062, -0.092]);
        M.bar(pts, (t) => (t > 0.98 ? 0.002 : 0.0082 + 0.0016 * Math.sin(t * 150)), { rows: hi ? 90 : 14, cols: hi ? 8 : 5, m: up, color: (i) => hair.clone().multiplyScalar(i % 4 < 2 ? 0.75 : 1.2) });
      }
    }
    if (look.hair === 13) shell(line, (x, y, z) => 0.006 + 0.014 * ss(y, 0.03, 0.1) + 0.0016 * Math.sin(x * 420 + z * 60), hair, { fade: 0.018, tint: 0.28 });
    if (look.hair === 14) shell(line, (x, y, z) => { // up to a level top
      const v = Math.max(0.03, y - 0.012), l = Math.hypot(x, v, z);
      const sides = l * (1 / Math.max(0.01, Math.hypot(x / 0.093, z / 0.114)) - 1);
      return 0.002 + Math.max(0, Math.min(0.06, (0.162 - y) * l / v, sides)) * ss(y, 0.05, 0.08) + 0.0012 * curl(x, y, z);
    }, hair, { fade: 0.014, tint: 0.35 });
    if (look.hair === 5) shell(line, (x) => 0.012 - 0.005 * G(x, 0.006) + 0.0014 * Math.sin(x * 500), hair, { fade: 0.014, tint: 0.2 });
    if (look.hair === 6) shell(line, (x, y, z) => 0.009 + 0.004 * Math.abs(Math.sin(Math.atan2(x, z) * 8)), hair, { fade: 0.012, tint: 0.4 });
    if (look.hair === 7) shell(line, (x, y, z) => 0.0018 + (0.044 + 0.004 * Math.sin(y * 260 + z * 260)) * (1 - ss(Math.abs(x), 0.009, 0.021)) * ss(y, 0.0, 0.05), hair, { fade: 0.014, tint: 0.3 });
  }
  return M.build();
}
