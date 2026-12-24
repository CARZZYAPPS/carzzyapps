// The body of a player, official or coach: jersey over shoulder pads, arms, gloves, pants,
// socks and cleats, as meshes that bend with a skeleton. Units are yards, +z is the front.
import * as THREE from "three";
import { MeshBuilder } from "./mesh.js";

const TAU = Math.PI * 2;
export const BONES = { body: 0, chest: 1, head: 2, shL: 3, elL: 4, shR: 5, elR: 6, hpL: 7, knL: 8, hpR: 9, knR: 10 };
const B = BONES;
const ss = THREE.MathUtils.smoothstep;

// Joint positions relative to their parent for a girth (1 = an average player), standing straight.
export function joints(girth, pads) {
  const sx = (pads ? 0.292 : 0.245) * (0.62 + girth * 0.38), hx = 0.105 * (0.55 + girth * 0.45);
  return { bodyY: 0.98, chest: [0, 0.1, 0], head: [0, 0.848, 0.016], sh: [sx, pads ? 0.575 : 0.565, -0.005], el: [0, -0.33, 0], hp: [hx, -0.04, 0], kn: [0, -0.45, 0] };
}

// The jersey picture is split: front, back and sleeve (see jerseyTexture in textures.js).
export const JERSEY = { half: 0.40, y0: 1.02, y1: 1.79, front: [0, 0.42], back: [0.42, 0.84], sleeve: [0.84, 1] };

export function jerseyGeometry(girth, pads, detail) {
  const M = new MeshBuilder(detail);
  const J = joints(girth, pads), g = girth, belly = Math.max(0, g - 1);
  // [y, x, z, half width, front, back, squareness]
  const torso = pads ? [
    [1.792, 0, -0.012, 0.078, 0.07, 0.072, 2], [1.782, 0, -0.012, 0.094, 0.083, 0.088, 2],
    [1.762, 0, -0.012, 0.16 * g ** 0.5, 0.11, 0.118, 2.1], [1.74, 0, -0.01, 0.262 * g ** 0.5, 0.134, 0.138, 2.2],
    [1.71, 0, -0.006, 0.34 * g ** 0.5, 0.15, 0.152, 2.3], [1.665, 0, 0, 0.383 * g ** 0.5, 0.163, 0.163, 2.35],
    [1.61, 0, 0, 0.372 * g ** 0.5, 0.172, 0.168, 2.4], [1.565, 0, 0, 0.322 * g ** 0.55, 0.174 * g ** 0.4, 0.164 * g ** 0.4, 2.5],
  ] : [
    [1.785, 0, -0.012, 0.072, 0.066, 0.068, 2], [1.765, 0, -0.012, 0.092, 0.076, 0.082, 2],
    [1.735, 0, -0.012, 0.15 * g ** 0.5, 0.092, 0.1, 2], [1.7, 0, -0.01, 0.222 * g ** 0.5, 0.108, 0.115, 2.1],
    [1.65, 0, -0.005, 0.252 * g ** 0.5, 0.124, 0.127, 2.25], [1.59, 0, 0, 0.246 * g ** 0.6, 0.137, 0.133, 2.3],
    [1.545, 0, 0, 0.24 * g ** 0.7, 0.141 * g ** 0.5, 0.134 * g ** 0.4, 2.3],
  ];
  torso.push(
    [1.48, 0, 0, (pads ? 0.266 : 0.232) * g, (pads ? 0.163 : 0.15) * g + belly * 0.05, 0.142 * g, 2.35],
    [1.37, 0, 0, 0.226 * g, 0.143 * g + belly * 0.16, 0.13 * g, 2.3],
    [1.26, 0, 0, 0.2 * g, 0.126 * g + belly * 0.24, 0.12 * g, 2.25],
    [1.16, 0, 0, 0.189 * g, 0.123 * g + belly * 0.24, 0.12 * g, 2.2],
    [1.09, 0, 0, 0.192 * g, 0.126 * g + belly * 0.18, 0.129 * g, 2.2],
    [1.052, 0, 0, 0.205 * g, 0.132 * g + belly * 0.14, 0.139 * g, 2.2],
    [1.042, 0, 0, 0.204 * g, 0.131 * g + belly * 0.14, 0.138 * g, 2.2], [1.036, 0, 0, 0.185 * g, 0.112 * g + belly * 0.1, 0.12 * g, 2.2]);
  // cloth: soft folds that gather toward the belt, and the pads' edge showing across the chest
  const folds = (p, a, y) => {
    const low = 1 - ss(y, 1.08, 1.5);
    const f = 1 + low * (Math.sin(a * 7 + y * 31) * 0.012 + Math.sin(a * 13 - y * 47) * 0.007) + (pads ? 0.012 * Math.exp(-(((y - 1.545) / 0.016) ** 2)) : 0);
    return [p[0] * f, p[1], p[2] * f];
  };
  const v = (y) => (y - JERSEY.y0) / (JERSEY.y1 - JERSEY.y0);
  const reach = JERSEY.half * Math.max(0.86, g ** 0.7);
  const bones = (i, j, p) => [B.body, B.chest, ss(p.y, 1.02, 1.24)];
  // darker under the arms and pads
  const color = (i, j, p) => { const k = 1 - 0.3 * ss(Math.abs(p[0]) / (0.2 * g), 0.75, 1.05) * (1 - ss(p[1], 1.5, 1.6)) - (pads ? 0.12 * Math.exp(-(((p[1] - 1.5) / 0.03) ** 2)) : 0); return new THREE.Color(k, k, k); };
  for (const [side, mid] of [["front", 0], ["back", Math.PI]]) {
    const [u0, u1] = JERSEY[side];
    M.loft(torso, { from: mid - Math.PI / 2, to: mid + Math.PI / 2, seg: 44, sub: 3, shape: folds, bones, color,
      uv: (i, j, p) => [u0 + (u1 - u0) * (0.5 + (side === "front" ? 1 : -1) * p[0] / reach / 2 * 0.98), v(p[1])] });
  }
  // sleeves
  const [s0, s1] = JERSEY.sleeve;
  for (const side of [1, -1]) {
    const x = side * J.sh[0], y = 1.08 + J.sh[1], b = side > 0 ? B.shL : B.shR, k = 0.55 + g * 0.45;
    const len = pads ? 0.225 : 0.24, hem = pads ? 0.079 : 0.072;
    M.loft([
      [y + 0.05, x, 0, 0.012], [y + 0.04, x, 0, 0.06 * k], [y, x, 0, 0.093 * k, 0.098 * k], [y - 0.08, x, 0, 0.09 * k, 0.095 * k],
      [y - 0.16, x, 0, 0.083 * k, 0.088 * k], [y - len, x, 0, hem * k, (hem + 0.004) * k], [y - len - 0.002, x, 0, (hem - 0.008) * k], [y - len + 0.03, x, 0, (hem - 0.016) * k],
    ], { seg: 16, sub: 2, bones: [B.chest, b, 1], uv: (i, j, p) => [s0 + (s1 - s0) * (0.06 + 0.88 * (0.5 + 0.5 * Math.sin((j / 16) * TAU))), Math.min(1, Math.max(0, (p[1] - (y - len)) / 0.29))],
      shape: (p, a, yy) => { const f = 1 + 0.02 * Math.sin(a * 5 + yy * 60); return [x + (p[0] - x) * f, p[1], p[2] * f]; } });
  }
  return M.build({ skinned: true });
}

// Everything else (bands: with wristbands), one mesh in these parts; a player's colors for them come from his kit (outfit.js).
export const PARTS = ["skin", "arm", "pants", "stripe", "belt", "sock", "sockLow", "shoe", "sole", "glove", "palm", "band", "towel"];
const PART = Object.fromEntries(PARTS.map((k, i) => [k, i]));

export function gearGeometry(girth, pads, detail, bands, towel = false) {
  const M = new MeshBuilder(detail);
  const J = joints(girth, pads), g = girth, limb = 0.5 + g * 0.5, belly = Math.max(0, g - 1);
  const gray = (k) => new THREE.Color(k, k, k);
  // u picks the part's roughness (see outfit.js)
  const o = (part, more) => {
    const p = typeof part === "string" ? PART[part] : part;
    return { part: p, uv: (i, j, q) => [((typeof p === "function" ? p(i, j, q) : p) + 0.5) / PARTS.length, 0.5], ...more };
  };
  // neck, wider where it meets the shoulders
  const nk = 0.6 + g * 0.4;
  M.loft([[1.885, 0, 0.006, 0.06 * nk, 0.056, 0.066], [1.84, 0, -0.002, 0.067 * nk, 0.058, 0.07], [1.79, 0, -0.01, 0.074 * nk, 0.062, 0.076], [1.75, 0, -0.012, 0.09 * nk, 0.07, 0.082], [1.72, 0, -0.012, 0.12, 0.075, 0.088]],
    o("skin", { seg: 16, color: (i, j, p) => gray(0.66 + 0.24 * ss(p[1], 1.75, 1.81) - 0.3 * ss(p[1], 1.82, 1.88)), bones: (i, j, p) => [B.chest, B.head, ss(p.y, 1.76, 1.86)] }));
  // pelvis and belt
  const body = [B.body, B.body, 0];
  M.loft([[1.045, 0, 0, 0.19 * g, 0.117 * g + belly * 0.12, 0.124 * g, 2.2], [1.04, 0, 0, 0.2 * g, 0.125 * g + belly * 0.12, 0.132 * g, 2.2], [1.018, 0, 0, 0.2 * g, 0.124 * g + belly * 0.1, 0.133 * g, 2.2], [1.012, 0, 0, 0.194 * g, 0.12 * g + belly * 0.1, 0.129 * g, 2.2]], o("belt", { seg: 24, sub: 1, bones: body }));
  M.loft([[1.022, 0, 0, 0.196 * g, 0.121 * g + belly * 0.1, 0.13 * g, 2.2], [0.985, 0, -0.004, 0.207 * g, 0.124 * g + belly * 0.05, 0.146 * g, 2.2], [0.935, 0, -0.008, 0.211 * g, 0.121 * g, 0.156 * g, 2.2], [0.9, 0, -0.008, 0.19 * g, 0.111 * g, 0.15 * g, 2.1], [0.86, 0, -0.006, 0.14 * g, 0.095 * g, 0.128 * g, 2], [0.825, 0, 0, 0.07 * g, 0.07 * g, 0.085 * g, 2], [0.812, 0, 0, 0.01, 0.01]],
    o("pants", { seg: 24, sub: 2, bones: body, color: (i, j, p) => gray(1 - 0.45 * (1 - ss(p[1], 0.81, 0.9)) * (1 - ss(Math.abs(p[0]), 0.04, 0.12)) - 0.15 * ss(p[1], 0.99, 1.02)) }));
  // a towel tucked into the front of the belt; it follows the leg behind it a little
  if (towel) {
    const tz = 0.128 * g + belly * 0.12;
    M.loft([[1.035, 0.1 * g, tz - 0.03, 0.03, 0.012], [1.02, 0.1 * g, tz - 0.004, 0.036, 0.012], [0.96, 0.102 * g, tz + 0.006, 0.043, 0.011], [0.88, 0.104 * g, tz + 0.012, 0.05, 0.01], [0.79, 0.105 * g, tz + 0.014, 0.053, 0.009], [0.76, 0.105 * g, tz + 0.014, 0.053, 0.008], [0.757, 0.105 * g, tz + 0.014, 0.004, 0.002]],
      o("towel", { seg: 20, sub: 2, bones: (i, j, p) => [B.body, B.hpL, 0.75 * (1 - ss(p.y, 0.82, 1))], shape: (p, an, y) => [p[0], p[1], p[2] + 0.006 * Math.sin(p[0] * 130) * (1 - ss(y, 0.9, 1.02))], color: (i, j, p) => gray(0.9 + 0.1 * Math.sin(p[0] * 130)) }));
  }
  for (const side of [1, -1]) {
    const L = side > 0;
    // ---- arm: biceps, elbow, forearm, wrist
    const sx = side * J.sh[0], sy = 1.08 + J.sh[1], sh = L ? B.shL : B.shR, el = L ? B.elL : B.elR, ey = sy - 0.33;
    const a = (r) => r * limb * 1.04;
    M.loft([[sy - 0.1, sx, 0, a(0.062), a(0.068)], [sy - 0.18, sx, 0.004, a(0.06), a(0.071), a(0.062)], [sy - 0.25, sx, 0.002, a(0.054), a(0.062), a(0.057)], [ey + 0.02, sx, 0, a(0.047), a(0.048), a(0.052)], [ey - 0.03, sx, 0, a(0.05), a(0.05), a(0.049)],
      [ey - 0.09, sx, 0.002, a(0.053), a(0.052), a(0.047)], [ey - 0.17, sx, 0, a(0.045), a(0.042), a(0.041)], [ey - 0.24, sx, 0, a(0.034), a(0.03), a(0.03)], [ey - 0.275, sx, 0, a(0.0305), a(0.026), a(0.026)], [ey - 0.31, sx, 0, a(0.022), a(0.02), a(0.02)]],
    o("arm", { seg: 14, sub: 3, bones: (i, j, p) => [sh, el, 1 - ss(p.y, ey - 0.05, ey + 0.055)],
      color: (i, j, p) => gray(1 - 0.35 * ss(p[1], sy - 0.23, sy - 0.17) - 0.1 * Math.exp(-(((p[1] - ey) / 0.03) ** 2))) }));
    const fore = [el, el, 0];
    if (bands) M.loft([[ey - 0.215, sx, 0, a(0.038), a(0.034)], [ey - 0.22, sx, 0, a(0.0415), a(0.0375)], [ey - 0.265, sx, 0, a(0.0375), a(0.0335)], [ey - 0.27, sx, 0, a(0.033), a(0.029)]], o("band", { seg: 14, sub: 1, bones: fore }));
    // ---- hand: the palm faces the leg, fingers a little curled
    const hand = new THREE.Matrix4().makeTranslation(sx, ey - 0.285, 0).multiply(new THREE.Matrix4().makeRotationY(side * 0.35)).multiply(new THREE.Matrix4().makeScale(1.14 * limb ** 0.6, 1.14 * limb ** 0.6, 1.14 * limb ** 0.6));
    const inner = (i, j, p) => (p[0] * side < -0.008 ? PART.palm : PART.glove);
    M.loft([[0.027, 0, 0, 0.031, 0.029], [0.025, 0, 0, 0.0365, 0.035], [0.004, 0, 0, 0.0345, 0.034], [-0.016, 0, 0, 0.025, 0.031], [-0.04, 0, 0.002, 0.02, 0.042, 0.038, 2.4], [-0.075, 0, 0.002, 0.0185, 0.045, 0.04, 2.6], [-0.1, 0, 0, 0.015, 0.041, 0.038, 2.6], [-0.108, 0, 0, 0.004, 0.03, 0.028]], o(inner, { seg: 14, sub: 2, bones: fore, m: hand }));
    for (let f = 0; f < 4; f++) {
      const z = 0.032 - f * 0.0215, len = [0.068, 0.078, 0.073, 0.056][f], cx = -side;
      M.bar([[0, -0.092, z], [cx * 0.004, -0.095 - len * 0.45, z * 1.04], [cx * 0.018, -0.095 - len * 0.8, z * 1.04], [cx * 0.033, -0.095 - len * 0.98, z * 1.02]], (t) => 0.0112 * (t > 0.95 ? 0.3 : 1 - t * 0.2), o("glove", { rows: 6, cols: 6, color: gray(0.88), bones: fore, m: hand }));
    }
    M.bar([[0, -0.025, 0.03], [-side * 0.008, -0.05, 0.052], [-side * 0.016, -0.082, 0.058], [-side * 0.02, -0.1, 0.055]], (t) => 0.0125 * (t > 0.95 ? 0.3 : 1 - t * 0.2), o("glove", { rows: 6, cols: 6, bones: fore, m: hand }));

    // ---- leg: thigh and knee pads under tight pants
    const hx = side * J.hp[0], hy = 0.94, hp = L ? B.hpL : B.hpR, kn = L ? B.knL : B.knR, ky = 0.49;
    const t = (r) => r * (0.35 + g * 0.65);
    const thigh = [[hy + 0.05, hx, -0.01, t(0.085), t(0.09), t(0.11)], [hy, hx, -0.007, t(0.106), t(0.115), t(0.138)], [hy - 0.07, hx, -0.003, t(0.115), t(0.123), t(0.137)], [hy - 0.15, hx, 0, t(0.111), t(0.121), t(0.12)], [hy - 0.24, hx, 0.002, t(0.1), t(0.112), t(0.103)], [hy - 0.34, hx, 0.002, t(0.085), t(0.094), t(0.085)], [ky + 0.04, hx, 0.004, t(0.074), t(0.082), t(0.072)], [ky - 0.01, hx, 0.006, t(0.071), t(0.083), t(0.066)], [ky - 0.055, hx, 0.002, t(0.068), t(0.07), t(0.07)], [ky - 0.085, hx, 0, t(0.068), t(0.066), t(0.074)], [ky - 0.088, hx, 0, t(0.06), t(0.058), t(0.066)]];
    const legBones = (i, j, p) => (p.y > hy - 0.1 ? [B.body, hp, 0.35 + 0.65 * (1 - ss(p.y, hy - 0.1, hy + 0.05))] : [hp, kn, 1 - ss(p.y, ky - 0.055, ky + 0.06)]);
    const out = side > 0 ? Math.PI / 2 : Math.PI * 1.5, w = 0.2;
    const crease = (p, an, y) => {
      const f = 1 + 0.02 * Math.exp(-(((y - ky) / 0.05) ** 2)) * Math.sin(an * 3 + y * 120);
      // pads stand out a little on the front of the thigh and the knee
      const c = Math.max(0, Math.cos(an)) ** 3, pad = pads ? c * (0.012 * ss(y, 0.63, 0.66) * (1 - ss(y, 0.8, 0.83)) + 0.013 * ss(y, 0.42, 0.45) * (1 - ss(y, 0.54, 0.57))) : 0;
      return [hx + (p[0] - hx) * f, p[1], p[2] * f + pad];
    };
    const legShade = (i, j, p) => gray(1 - 0.4 * ss(p[1], 0.72, 0.88) * ss((hx - p[0]) * side, 0.03, 0.1) - 0.18 * Math.exp(-(((p[1] - ky + 0.03) / 0.02) ** 2)) * (p[2] < 0 ? 1 : 0.3));
    // a stripe down the outside seam, as its own strip of columns
    M.loft(thigh, o("stripe", { from: out - w, to: out + w, seg: 48, sub: 2, bones: legBones, shape: crease }));
    M.loft(thigh, o("pants", { from: out + w, to: out - w + TAU, seg: 20, sub: 2, bones: legBones, shape: crease, color: legShade }));
    // sock: calf muscle at the back, then the ankle
    const c = (r) => r * (0.5 + g * 0.5);
    M.loft([[ky - 0.075, hx, 0, c(0.06), c(0.056), c(0.062)], [ky - 0.13, hx, -0.002, c(0.062), c(0.055), c(0.076)], [ky - 0.2, hx, -0.003, c(0.058), c(0.05), c(0.07)], [ky - 0.265, hx, -0.002, c(0.049), c(0.044), c(0.054)], [ky - 0.27, hx, -0.002, c(0.051), c(0.046), c(0.056)], [ky - 0.36, hx, -0.002, 0.039, 0.04, 0.04], [ky - 0.42, hx, -0.002, 0.038, 0.045, 0.042]],
      o((i, j, p) => (p[1] > ky - 0.267 ? PART.sock : PART.sockLow), { seg: 14, sub: 2, bones: [kn, kn, 0], color: (i, j, p) => gray(0.72 + 0.28 * (1 - ss(p[1], ky - 0.12, ky - 0.08))) }));
    // cleat, built standing on its heel (y runs heel to toe, z is up), then laid down
    const lay = new THREE.Matrix4().makeTranslation(hx, 0.004, 0).multiply(new THREE.Matrix4().makeRotationY(side * 0.12)).multiply(new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1));
    M.loft([[0.181, 0, 0.018, 0.001, 0.001, 0.001], [0.17, 0, 0.026, 0.03, 0.022, 0.024], [0.125, 0, 0.034, 0.046, 0.028, 0.034], [0.07, 0, 0.038, 0.047, 0.04, 0.038, 2.3], [0.02, 0, 0.044, 0.041, 0.055, 0.044, 2.3], [-0.03, 0, 0.048, 0.041, 0.062, 0.048, 2.3], [-0.07, 0, 0.046, 0.039, 0.06, 0.046, 2.2], [-0.086, 0, 0.044, 0.022, 0.045, 0.036], [-0.092, 0, 0.044, 0.002, 0.004, 0.004]],
      o((i, j, p) => (p[2] < 0.021 ? PART.sole : PART.shoe), { seg: 18, sub: 2, bones: [kn, kn, 0], m: lay, shape: (p) => [p[0], p[1], Math.max(0.006, p[2])] }));
  }
  const out = M.build({ skinned: true });
  // Light the hips and thighs as one smooth shape, so the pants don't show a seam where they meet.
  const P = out.attributes.position, N = out.attributes.normal, part = out.userData.part, k = 0.35 + g * 0.65;
  const near = (x, y, z) => {
    const hips = Math.hypot(x / (0.212 * g), Math.min(0, y - 0.93) / 0.125, (z + 0.008) / ((z < 0 ? 0.15 : 0.122) * g)) - 1;
    const legs = [1, -1].map((s) => Math.hypot((x - s * J.hp[0]) / (0.114 * k), Math.max(0, y - 0.92) / 0.09, z / ((z < 0 ? 0.135 : 0.121) * k)) - 1);
    return -Math.log(Math.exp(-7 * hips) + Math.exp(-7 * legs[0]) + Math.exp(-7 * legs[1]));
  };
  const n = new THREE.Vector3(), was = new THREE.Vector3(), e = 0.002;
  for (let i = 0; i < part.length; i++) {
    if (part[i] !== PART.pants && part[i] !== PART.stripe) continue;
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), w = ss(y, 0.74, 0.84) * (1 - ss(y, 0.96, 1.005));
    if (!w) continue;
    n.set(near(x + e, y, z) - near(x - e, y, z), near(x, y + e, z) - near(x, y - e, z), near(x, y, z + e) - near(x, y, z - e)).normalize();
    was.fromBufferAttribute(N, i).lerp(n, w).normalize();
    N.setXYZ(i, was.x, was.y, was.z);
  }
  return out;
}
