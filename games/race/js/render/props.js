// Things that stand beside the road: trees, rocks, buildings, signs. All colored point by point, so they share one material.
import * as THREE from "three";
import { lerp, makeNoise, rng } from "../engine/util.js";
import { ball, box, cyl, join, put, softBox, texture, tint } from "./build.js";

const shade = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export function palmTree(seed = 1) {
  const r = rng(seed), list = [], H = 7.4, bend = 1.5;
  const at = (t) => [bend * t * t, H * t, 0];
  for (let i = 0; i < 7; i++) {
    const [x0, y0] = at(i / 7), [x1, y1] = at((i + 1) / 7), len = Math.hypot(x1 - x0, y1 - y0);
    list.push(tint(cyl(lerp(0.27, 0.15, (i + 1) / 7), lerp(0.32, 0.18, i / 7), len * 1.04, 7, { p: [(x0 + x1) / 2, (y0 + y1) / 2, 0], r: [0, 0, -Math.atan2(x1 - x0, y1 - y0)] }), i % 2 ? "#8d6b48" : "#a5815a"));
  }
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + r.range(-0.15, 0.15), len = r.range(3, 3.9), up = i % 2 ? 0.75 : 0.3, P = [], C = [], n = 6;
    const color = shade("#2f7d32", "#79b83c", r());
    const pt = (t, w) => { const o = len * t, y = up * o - 0.34 * o * o * (0.72 + up * 0.2), half = Math.sin(Math.min(1, t * 1.15 + 0.08) * Math.PI) ** 0.7 * 0.55 + 0.03; return [Math.cos(a) * o - Math.sin(a) * w * half, y - Math.abs(w) * half * 0.55, Math.sin(a) * o + Math.cos(a) * w * half]; };
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
      const q = [pt(k / n, 0), pt((k + 1) / n, 0), pt(k / n, s), pt((k + 1) / n, s)];
      for (const j of s > 0 ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3]) { P.push(...q[j]); const c = j > 1 ? color.clone().multiplyScalar(0.8) : color; C.push(c.r, c.g, c.b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
    // leaves are lit from above whichever way they lean
    const N = g.attributes.normal; for (let k = 0; k < N.count; k++) { const y = Math.abs(N.getY(k)) + 0.4, l = Math.hypot(N.getX(k), y, N.getZ(k)); N.setXYZ(k, N.getX(k) / l, y / l, N.getZ(k) / l); }
    list.push(g.translate(bend, H, 0));
  }
  for (let i = 0; i < 3; i++) list.push(tint(ball(0.2, 7, 5, { p: [bend + Math.cos(i * 2.1) * 0.25, H - 0.2, Math.sin(i * 2.1) * 0.25] }), "#5b3d22"));
  return join(list);
}

export function pineTree(seed, { snow = false, dark = "#1c4a2b", light = "#3b7d3f" } = {}) {
  const r = rng(seed), list = [tint(cyl(0.16, 0.3, 2.2, 6, { p: [0, 1.1, 0] }), "#5a4030")], tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), rad = lerp(2.3, 0.75, t) * r.range(0.92, 1.08), h = lerp(2.7, 2.1, t), y = 1.5 + i * 1.5, g = new THREE.ConeGeometry(rad, h, 9, 1, true), P = g.attributes.position;
    for (let k = 0; k < P.count; k++) if (P.getY(k) < 0) { const j = 1 + ((k % 2) - 0.5) * 0.34; P.setXYZ(k, P.getX(k) * j, P.getY(k) - ((k % 2) ? 0.25 : 0), P.getZ(k) * j); }
    g.rotateY(r() * 6); g.translate(0, y + h / 2, 0);
    list.push(tint(g, (x, yy) => { const u = (yy - y) / h; return snow ? shade(dark, "#f3f8ff", Math.min(1, 0.22 + u * 1.1)) : shade(dark, light, 0.1 + u * 0.9); }));
  }
  const g = join(list);
  g.computeVertexNormals();
  return g;
}

export function leafTree(seed, greens = ["#3f8a34", "#6fb544"]) {
  const r = rng(seed), list = [tint(cyl(0.18, 0.3, 2.6, 7, { p: [0, 1.3, 0] }), "#6b4a31")];
  for (let i = 0; i < 6; i++) { const g = new THREE.IcosahedronGeometry(r.range(1, 1.7), 1); list.push(tint(put(g, { p: [r.range(-1, 1), r.range(2.9, 4.7), r.range(-1, 1)], s: [1, 0.85, 1] }), (x, y) => shade(...greens, (y - 2) / 4))); }
  return join(list);
}

export function bush(seed, a, b) { const r = rng(seed), list = []; for (let i = 0; i < 4; i++) list.push(tint(put(new THREE.IcosahedronGeometry(r.range(0.5, 0.9), 1), { p: [r.range(-0.7, 0.7), 0.35, r.range(-0.7, 0.7)], s: [1, 0.8, 1] }), (x, y) => shade(a, b, y))); return join(list); }

export function rock(seed, colors, squash = 0.7) {
  const n = makeNoise(seed), g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 + 0.4 * n(x * 1.3 + 5, y * 1.3 + z * 1.7, 2); P.setXYZ(i, x * k, Math.max(-0.25, y * k * squash), z * k); }
  g.computeVertexNormals();
  return tint(g, (x, y, z, nx, ny) => shade(colors[0], colors[1], Math.max(0, ny) * 0.8 + 0.2 * y));
}

export function cactus(seed) {
  const r = rng(seed), list = [], limb = (rad, len, t) => list.push(tint(put(new THREE.CapsuleGeometry(rad, len, 4, 9), t), (x, y, z) => shade("#2f6b3c", "#5f9c4d", 0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 9))));
  limb(0.42, 4, { p: [0, 2.2, 0] });
  for (const [s, y, up] of [[1, r.range(1.7, 2.3), r.range(1.1, 1.7)], [-1, r.range(2.2, 2.9), r.range(0.7, 1.2)]]) { limb(0.27, 0.8, { p: [s * 0.75, y, 0], r: [0, 0, Math.PI / 2] }); limb(0.27, up, { p: [s * 1.25, y + up / 2 + 0.1, 0] }); }
  return join(list);
}

export function crystal(seed) {
  const r = rng(seed), list = [];
  for (let i = 0; i < 5; i++) { const h = r.range(1.6, 4.6), w = r.range(0.35, 0.8), a = i * 1.3; list.push(tint(put(new THREE.CylinderGeometry(w * 0.7, w, h, 6), { p: [Math.cos(a) * 0.8 * (i ? 1 : 0), h / 2 - 0.3, Math.sin(a) * 0.8 * (i ? 1 : 0)], r: [Math.sin(a) * 0.3 * (i ? 1 : 0), 0, -Math.cos(a) * 0.3 * (i ? 1 : 0)] }), (x, y) => shade("#4f9fd6", "#e8fbff", y / h)), tint(put(new THREE.ConeGeometry(w * 0.7, w * 1.1, 6), { p: [Math.cos(a) * 0.8 * (i ? 1 : 0) + Math.cos(a) * 0.3 * (i ? 1 : 0) * (h / 2 + w * 0.5), h - 0.3 + w * 0.45, Math.sin(a) * 0.8 * (i ? 1 : 0) + Math.sin(a) * 0.3 * (i ? 1 : 0) * (h / 2 + w * 0.5)], r: [Math.sin(a) * 0.3 * (i ? 1 : 0), 0, -Math.cos(a) * 0.3 * (i ? 1 : 0)] }), "#ffffff")); }
  return join(list);
}

export function umbrella(a, b) {
  const g = new THREE.ConeGeometry(1.7, 0.75, 12, 1, true).toNonIndexed(), P = g.attributes.position, C = [], ca = new THREE.Color(a), cb = new THREE.Color(b);
  for (let i = 0; i < P.count; i += 3) { const mx = (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3, mz = (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3, c = Math.floor(((Math.atan2(mz, mx) + Math.PI) / (Math.PI * 2)) * 12) % 2 ? ca : cb; for (let k = 0; k < 3; k++) C.push(c.r, c.g, c.b); }
  g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
  return join([g.translate(0, 2.5, 0), tint(cyl(0.05, 0.05, 2.6, 6, { p: [0, 1.3, 0] }), "#f2efe8"), tint(softBox(0.8, 0.12, 2, 0.05, { p: [1.3, 0.35, 0], r: [-0.08, 0, 0] }), a)]);
}

export function hut(wall, roof) {
  return join([
    tint(box(5, 3, 4, { p: [0, 1.5, 0] }), wall), tint(put(new THREE.ConeGeometry(4.3, 2.4, 4, 1), { p: [0, 4.1, 0], r: [0, Math.PI / 4, 0], s: [1, 1, 0.86] }), roof),
    tint(box(1.1, 2, 0.1, { p: [-1.2, 1, 2.03] }), "#5b3b26"), tint(box(1.5, 1, 0.1, { p: [1.1, 1.7, 2.03] }), "#9fd8ea"), tint(box(1.7, 0.12, 0.2, { p: [1.1, 1.15, 2.07] }), "#ffffff"), tint(box(5.6, 0.25, 1.6, { p: [0, 0.1, 2.7] }), "#b58b5e"),
  ]);
}

export function sailboat() {
  const sail = (w, h, x) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([x, 1.2, 0, x + w, 1.2, 0.3, x, 1.2 + h, 0, x + w, 1.2, 0.3, x, 1.2, 0, x, 1.2 + h, 0], 3)); g.computeVertexNormals(); return tint(g, "#ffffff"); };
  return join([tint(put(new THREE.SphereGeometry(1, 12, 8, 0, 6.3, 1.57, 1.57), { s: [3.4, 1.3, 1.1], p: [0, 0.8, 0] }), "#f4f4f4"), tint(box(5.6, 0.14, 1.7, { p: [0, 0.8, 0] }), "#b98352"), tint(cyl(0.07, 0.07, 8, 6, { p: [0, 4.6, 0] }), "#ddd"), sail(-2.7, 6.6, -0.15), sail(2.4, 5.4, 0.15)]);
}

export function lighthouse() {
  const list = [];
  for (let i = 0; i < 5; i++) list.push(tint(cyl(lerp(2.6, 1.7, (i + 1) / 5), lerp(2.6, 1.7, i / 5), 4, 18, { p: [0, 2 + i * 4, 0] }), i % 2 ? "#e03131" : "#f7f7f5"));
  list.push(tint(cyl(2.4, 2.4, 0.4, 18, { p: [0, 20.2, 0] }), "#2b2f36"), tint(cyl(1.2, 1.2, 2.2, 14, { p: [0, 21.4, 0] }), "#ffeaa0"), tint(cyl(0, 1.7, 1.5, 14, { p: [0, 23.2, 0] }), "#e03131"));
  return join(list);
}

export function cabin() {
  return join([
    tint(box(7, 3.2, 5.4, { p: [0, 1.6, 0] }), "#7a5233"), ...[0.4, 1.1, 1.8, 2.5].map((y) => tint(box(7.14, 0.12, 5.54, { p: [0, y, 0] }), "#5f3e26")),
    tint(put(new THREE.CylinderGeometry(0.1, 4.2, 3, 4, 1), { p: [0, 4.65, 0], r: [0, Math.PI / 4, 0], s: [1.35, 1, 1] }), "#8c2f22"), tint(box(1, 2.6, 1, { p: [2.2, 5.2, -0.6] }), "#8f8b85"),
    tint(box(1.2, 2.1, 0.12, { p: [0, 1.05, 2.76] }), "#3d2616"), ...[-2.3, 2.3].map((x) => tint(box(1.4, 1.1, 0.12, { p: [x, 1.9, 2.76] }), "#ffd98a")),
  ]);
}

export function turbine() {   // the pole; blades are separate so they can turn
  return { pole: tint(join([cyl(0.5, 1, 30, 12, { p: [0, 15, 0] }), softBox(1.6, 1.6, 3.4, 0.4, { p: [0, 30.4, 0.6] })]), "#f2f3f4"), blades: tint(join([0, 1, 2].map((i) => { const g = box(1, 13, 0.16, { p: [0, 6.9, 0] }), P = g.attributes.position; for (let k = 0; k < P.count; k++) if (P.getY(k) > 7) P.setX(k, P.getX(k) * 0.25); return g.rotateZ((i * Math.PI * 2) / 3); }).concat(ball(0.7, 12, 8))), "#fafafa") };
}

export function cloud(seed) {
  const r = rng(seed), list = [];
  for (let i = 0; i < 7; i++) list.push(put(new THREE.IcosahedronGeometry(r.range(6, 13), 2), { p: [(i - 3) * 8 + r.range(-3, 3), r.range(-1, 4), r.range(-7, 7)], s: [1.15, 0.62, 1] }));
  return tint(join(list), (x, y) => shade("#cfd9e8", "#ffffff", (y + 6) / 9));
}

// Mountains all around, far away.
// (radius: where they begin)
export function mountains({ seed, radius, height, colors, snowline = 2, segs = 150, y = -20 }) {
  const n = makeNoise(seed), rings = 9, P = [], idx = [], C = [], c = new THREE.Color();
  for (let j = 0; j <= rings; j++) {
    const v = j / rings, prof = Math.sin(v * Math.PI) ** 1.1;
    for (let i = 0; i <= segs; i++) {
      const a = ((i % segs) / segs) * Math.PI * 2, rad = radius + v * height * 2.3, ridge = 1 - Math.abs(n(Math.cos(a) * 4 + 9, Math.sin(a) * 4 + v * 1.4, 4)), h = height * prof * (0.25 + ridge ** 2.2 * 0.95);
      P.push(Math.cos(a) * rad, y + h, Math.sin(a) * rad);
      const t = h / height + n(a * 14, v * 7, 2) * 0.12;
      c.copy(t > snowline ? new THREE.Color(colors[2]) : shade(colors[0], colors[1], t * 1.4));
      C.push(c.r, c.g, c.b);
      if (j && i) { const q = j * (segs + 1) + i, p = q - segs - 1; idx.push(p - 1, q - 1, p, p, q - 1, q); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(idx);
  const q = g.toNonIndexed(); q.computeVertexNormals();
  return q;
}

// ---------- Signs ----------
const FONT = "800 100px 'Barlow Condensed', 'Arial Narrow', Impact, sans-serif";
export const words = (g, text, x, y, w, h, color) => { g.save(); g.font = FONT; g.textAlign = "center"; g.textBaseline = "middle"; const m = g.measureText(text).width, k = Math.min(w / m, h / 82); g.translate(x, y); g.scale(k, k); g.fillStyle = color; g.fillText(text, 0, 6); g.restore(); };
export const checker = (g, x, y, w, h, n) => { const s = h / n; for (let i = 0; i * s < w; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? "#15171b" : "#f5f5f5"; g.fillRect(x + i * s, y + j * s, s + 0.5, s + 0.5); } };

// Corner boards: an arrow that points the way the road goes.
export function arrowTexture(back, ink) {
  return texture(128, 128, (g) => { g.fillStyle = back; g.fillRect(0, 0, 128, 128); g.strokeStyle = ink; g.lineWidth = 24; g.lineJoin = "miter"; g.beginPath(); g.moveTo(44, 14); g.lineTo(88, 64); g.lineTo(44, 114); g.stroke(); });
}

export const ADS = [
  ["RHYTHM RUNNER", "#2b0f54", "#6bffe6"], ["CREMA RUSH", "#4a2413", "#ffd9a0"], ["MASTERMIND", "#0f3d5c", "#ffffff"], ["CARZZY APPS", "#04211d", "#00d1b2"], ["DECROSSYBUS", "#ffcf24", "#1a1a1a"], ["CARZZY RACING", "#c81e1e", "#ffffff"], ["CARZZY CHORDS", "#f4f4f0", "#1c2a5e"], ["RIGHT ON TIME", "#12331f", "#d8ff5e"],
];
export function adTexture([text, back, ink], lit) { return texture(512, 192, (g, w, h) => { g.fillStyle = back; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.globalAlpha = 0.5; g.lineWidth = 5; g.strokeRect(10, 10, w - 20, h - 20); g.globalAlpha = 1; if (lit) { g.shadowColor = ink; g.shadowBlur = 22; } words(g, text, w / 2, h / 2, w - 70, h * 0.5, ink); }); }
