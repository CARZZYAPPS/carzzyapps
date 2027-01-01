// The cars, built in code. A body is a row of cross sections from tail to nose (`loft`), with the wheel arches cut out of its
// lower edge; the cabin is a second one, whose faces are sorted into glass, roof and pillars. Cars face +z.
import * as THREE from "three";
import { clamp, lerp, rng } from "../engine/util.js";
import { ball, box, cyl, join, keep, put, softBox, texture, tint } from "./build.js";

// A smooth curve through [z, value] points.
function curve(points) {
  const n = points.length;
  return (z) => {
    if (z <= points[0][0]) return points[0][1];
    if (z >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (points[i + 1][0] < z) i++;
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], h = x1 - x0, t = (z - x0) / h;
    const slope = (a, b) => (points[b][1] - points[a][1]) / (points[b][0] - points[a][0]);
    const s = slope(i, i + 1), m0 = i ? (s * slope(i - 1, i) <= 0 ? 0 : (s + slope(i - 1, i)) / 2) : s, m1 = i + 2 < n ? (s * slope(i + 1, i + 2) <= 0 ? 0 : (s + slope(i + 1, i + 2)) / 2) : s;
    const t2 = t * t, t3 = t2 * t;
    return y0 * (2 * t3 - 3 * t2 + 1) + m0 * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + m1 * h * (t3 - t2);
  };
}

// Points along a rounded line through `pts` ([x, y]), `per` for each stretch.
function rounded(pts, per) {
  const out = [], P = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) {
    for (let k = 0; k < per; k++) {
      const t = k / per, [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      out.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Skins a row of cross sections. half(z) gives one side of a section, from its lower edge to the middle of the top; the other side
// is mirrored. sort(z, v, side) names the material of a face (v: 0 low, 1 the middle of the top). Returns { name: geometry }.
function loft(zs, half, sort, { caps = true, uv } = {}) {
  const rows = zs.map((z) => { const h = half(z); return [...h.map(([x, y]) => [x, y, z]), ...h.slice(0, -1).reverse().map(([x, y]) => [-x, y, z])]; });
  const m = rows[0].length, top = (m - 1) / 2, pos = [], uvs = [], sets = {};
  for (const row of rows) for (const [x, y, z] of row) { pos.push(x, y, z); uvs.push(...(uv ? uv(x, y, z) : [0, 0])); }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const v = 1 - Math.abs(j + 0.5 - top) / top, name = sort((zs[i] + zs[i + 1]) / 2, v, j < top ? 1 : -1), a = i * m + j, b = a + 1, c = a + m, d = c + 1;
      (sets[name] ||= []).push(a, b, c, b, d, c);
    }
  }
  const whole = new THREE.BufferGeometry(), all = Object.values(sets).flat();
  whole.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  whole.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  whole.setIndex(all);
  whole.computeVertexNormals();
  const out = {};
  for (const [name, idx] of Object.entries(sets)) { const g = whole.clone(); g.setIndex(idx); out[name] = [g.toNonIndexed()]; }
  if (caps) {
    for (const end of [0, rows.length - 1]) {
      const row = rows[end], my = row.reduce((s, p) => s + p[1], 0) / m, tri = [], u2 = [];
      for (let j = 0; j < m; j++) {
        const a = row[j], b = row[(j + 1) % m], t = [[0, my, a[2]], a, b];
        if (end) t.reverse();
        for (const p of t) { tri.push(...p); u2.push(...(uv ? uv(...p) : [0, 0])); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(u2, 2));
      g.computeVertexNormals();
      (out[sort(zs[end], 0, 1)] ||= []).push(g);
    }
  }
  return out;
}

// ---------- The cars ----------
// Lengths in meters, z from the middle of the car. top: middle of the hood and deck. belt: the edge between side and top. half: half
// the width. sill: lower edge. cab: windshield foot, roof front, roof rear, rear window foot (z), roof height, half widths at foot and roof.
const SPECS = {
  pebble: {
    len: 3.7, wheel: 0.36, rim: 0, ax: [1.17, -1.13], tr: 0.83, flare: 0.05,
    top: [[-1.85, 0.8], [-1.7, 0.93], [0.7, 0.96], [1.25, 0.91], [1.65, 0.79], [1.85, 0.62]], belt: [[-1.85, 0.72], [-1.6, 0.86], [0.8, 0.86], [1.25, 0.83], [1.6, 0.74], [1.85, 0.56]],
    half: [[-1.85, 0.74], [-1.6, 0.86], [-0.5, 0.9], [0.9, 0.89], [1.5, 0.82], [1.85, 0.66]], sill: [[-1.85, 0.36], [-1.6, 0.25], [1.6, 0.25], [1.85, 0.34]],
    cab: { z: [1.02, 0.36, -1.28, -1.78], h: 1.5, w: [0.82, 0.66], c: 0.24 }, look: hatch,
  },
  dusty: {
    len: 4.5, wheel: 0.44, rim: 1, ax: [1.42, -1.38], tr: 0.9, flare: 0.09, lift: 0.12,
    top: [[-2.25, 1.02], [-2.1, 1.06], [0.7, 1.08], [1.6, 1.04], [2.1, 0.96], [2.25, 0.84]], belt: [[-2.25, 0.98], [0.7, 1.0], [1.7, 0.97], [2.25, 0.78]],
    half: [[-2.25, 0.86], [-2, 0.93], [0, 0.94], [1.6, 0.93], [2.1, 0.88], [2.25, 0.8]], sill: [[-2.25, 0.5], [-2, 0.4], [2, 0.4], [2.25, 0.48]],
    cab: { z: [1.02, 0.42, -0.62, -0.86], h: 1.68, w: [0.86, 0.7], c: 0.12 }, look: pickup,
  },
  comet: {
    len: 4.2, wheel: 0.37, rim: 2, ax: [1.32, -1.24], tr: 0.86, flare: 0.07,
    top: [[-2.1, 0.8], [-1.95, 0.91], [-1.2, 0.93], [0.5, 0.89], [1.3, 0.85], [1.75, 0.7], [2.1, 0.5]], belt: [[-2.1, 0.7], [-1.8, 0.84], [-1.1, 0.86], [0.3, 0.79], [1.3, 0.815], [1.7, 0.66], [2.1, 0.44]],
    half: [[-2.1, 0.76], [-1.8, 0.88], [-1.1, 0.94], [0, 0.9], [1.2, 0.92], [1.8, 0.82], [2.1, 0.6]], sill: [[-2.1, 0.4], [-1.8, 0.23], [1.8, 0.2], [2.1, 0.26]],
    cab: { z: [0.82, 0.02, -0.72, -1.72], h: 1.27, w: [0.8, 0.58], c: 0.2 }, look: coupe,
  },
  brawler: {
    len: 4.6, wheel: 0.39, rim: 3, ax: [1.45, -1.36], tr: 0.89, flare: 0.08, stripe: "twin",
    top: [[-2.3, 0.84], [-2.15, 0.94], [-1.3, 0.96], [0.4, 0.93], [1.6, 0.9], [2.15, 0.82], [2.3, 0.72]], belt: [[-2.3, 0.78], [-1.9, 0.9], [-1.2, 0.92], [0, 0.82], [1.4, 0.84], [2.1, 0.78], [2.3, 0.7]],
    half: [[-2.3, 0.84], [-1.9, 0.94], [-1.2, 0.97], [0, 0.92], [1.4, 0.95], [2.1, 0.9], [2.3, 0.82]], sill: [[-2.3, 0.42], [-2, 0.25], [2.1, 0.23], [2.3, 0.3]],
    cab: { z: [0.52, -0.12, -0.92, -1.72], h: 1.3, w: [0.82, 0.62], c: 0.3 }, look: muscle,
  },
  zephyr: {
    len: 4.1, wheel: 0.38, rim: 2, ax: [1.3, -1.2], tr: 0.87, flare: 0.08, open: true,
    top: [[-2.05, 0.74], [-1.85, 0.87], [-1.1, 0.9], [0.3, 0.86], [1.3, 0.85], [1.72, 0.69], [2.05, 0.48]], belt: [[-2.05, 0.68], [-1.8, 0.82], [-1.1, 0.86], [-0.2, 0.78], [1.3, 0.825], [1.68, 0.66], [2.05, 0.42]],
    half: [[-2.05, 0.74], [-1.7, 0.9], [-1.1, 0.95], [0, 0.89], [1.2, 0.93], [1.8, 0.8], [2.05, 0.56]], sill: [[-2.05, 0.4], [-1.8, 0.22], [1.8, 0.19], [2.05, 0.26]],
    look: roadster,
  },
  phantom: {
    len: 4.45, wheel: 0.385, rim: 4, ax: [1.42, -1.32], tr: 0.93, flare: 0.09,
    top: [[-2.22, 0.76], [-2.08, 0.9], [-1.3, 0.92], [0.5, 0.83], [1.4, 0.82], [1.85, 0.6], [2.22, 0.36]], belt: [[-2.22, 0.72], [-1.9, 0.86], [-1.2, 0.89], [-0.2, 0.72], [1.4, 0.835], [1.85, 0.57], [2.22, 0.32]],
    half: [[-2.22, 0.86], [-1.8, 0.97], [-1.2, 1.01], [-0.2, 0.9], [1.35, 0.97], [1.95, 0.86], [2.22, 0.62]], sill: [[-2.22, 0.4], [-1.9, 0.19], [1.9, 0.15], [2.22, 0.19]],
    cab: { z: [1.12, 0.12, -0.42, -1.72], h: 1.1, w: [0.8, 0.5], c: 0.14 }, look: supercar,
  },
};

const WHITE = "#ffffff", DARK = "#14161a", STEEL = "#aab2bd", RUBBER = "#17181b";

// A box in one of the shared materials: trim (colored by point), front lights, rear lights.
const parts = () => ({ paint: [], glass: [], trim: [], front: [], rear: [] });
const both = (make) => [make(1), make(-1)];

function addBody(out, S) {
  const L = S.len / 2, W = S.wheel, R = W * 1.13, axle = W + (S.lift || 0), top = curve(S.top), belt = curve(S.belt), half = curve(S.half), sill = curve(S.sill);
  const zs = new Set();
  for (let i = 0; i <= 44; i++) zs.add(lerp(-L, L, i / 44));
  for (const a of S.ax) { for (let i = 1; i < 14; i++) zs.add(a + Math.cos((i / 14) * Math.PI) * R); for (const e of [-1, 1]) { zs.add(a + e * (R + 0.002)); zs.add(a + e * (R - 0.002)); } }
  const list = [...zs].sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > 0.0015);
  const low = (z) => { let y = sill(z); for (const a of S.ax) { const d = Math.abs(z - a); if (d < R) y = Math.max(y, axle + Math.sqrt(R * R - d * d)); } return y; };
  const section = (z) => {
    const yb = low(z), t = top(z), b = Math.max(belt(z), yb + 0.035), w = half(z) + S.ax.reduce((s, a) => s + S.flare * Math.exp(-(((z - a) / (R * 1.05)) ** 2)), 0), crown = Math.max(t, b + 0.01);
    return rounded([[w * 0.965, yb], [w, lerp(yb, b, 0.45)], [w * 0.975, lerp(yb, b, 0.86)], [w * 0.9, lerp(b, crown, 0.35)], [w * 0.58, lerp(b, crown, 0.92)], [0, crown]], 4);
  };
  const uv = (x, y, z) => [x / 2.2 + 0.5, z / S.len + 0.5];
  const shell = loft(list, section, () => "paint", { uv });
  out.paint.push(...shell.paint);
  // the underside and the insides of the wheel arches
  const pos = [];
  for (let i = 0; i < list.length - 1; i++) {
    const [a, b] = [list[i], list[i + 1]], pa = section(a)[0], pb = section(b)[0];
    pos.push(pa[0], pa[1], a, pb[0], pb[1], b, -pa[0], pa[1], a, pb[0], pb[1], b, -pb[0], pb[1], b, -pa[0], pa[1], a);
  }
  const under = new THREE.BufferGeometry();
  under.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  under.computeVertexNormals();
  out.trim.push(tint(under, "#0b0c0e"));
  return { top, belt, half, sill, section, L, uv };
}

function addCabin(out, S, B) {
  const { z: [z0, z1, z2, z3], h, w: [w0, w1], c } = S.cab, base = (z) => B.top(z) - 0.07, zs = [];
  const rise = curve([[z3, 0], [lerp(z3, z2, 0.55), 0.62], [z2, 0.97], [lerp(z2, z1, 0.5), 1], [z1, 0.96], [lerp(z1, z0, 0.5), 0.54], [z0, 0]]);
  for (const [a, b, n] of [[z3, z2, 9], [z2, z1, 8], [z1, z0, 9]]) for (let i = 0; i < n; i++) zs.push(lerp(a, b, i / n));
  zs.push(z0);
  const mid = lerp(z1, z2, 0.42), post = 0.045;
  zs.push(mid - post, mid + post); zs.sort((a, b) => a - b);
  const section = (z) => {
    const u = rise(z), y0 = base(z), y1 = lerp(y0, h, u), wb = Math.min(w0, B.half(z) - 0.06), wt = lerp(wb * 0.94, w1, u);
    return rounded([[wb, y0], [lerp(wb, wt, 0.5) + 0.015, lerp(y0, y1, 0.5)], [wt + 0.012, lerp(y0, y1, 0.87)], [wt * 0.84, lerp(y0, y1, 0.985)], [0, y1 + 0.012]], 4);
  };
  const cab = loft(zs, section, (z, v) => {
    const roof = z > z2 - 0.02 && z < z1 + 0.02, edge = v > 0.44 && v < 0.6;
    if (v < 0.13) return "paint";                                        // the sill under the windows
    if (roof) return v > 0.44 ? "paint" : Math.abs(z - mid) < post ? "paint" : "glass";
    if (z >= z1) return edge ? "paint" : "glass";                        // windshield and its pillars
    return edge || (v <= 0.44 && z < z2 - c) ? "paint" : "glass";        // rear window and its pillars
  }, { caps: false, uv: B.uv });
  for (const [name, list] of Object.entries(cab)) out[name].push(...list);
}

const mirrors = (out, z, y, x) => { for (const g of both((s) => softBox(0.2, 0.12, 0.13, 0.035, { p: [s * x, y, z], r: [0, s * 0.25, 0] }))) out.paint.push(plain(g)); for (const g of both((s) => box(0.12, 0.03, 0.04, { p: [s * (x - 0.12), y - 0.05, z + 0.02] }))) out.trim.push(tint(g, DARK)); };
// Parts of the paint that a stripe shouldn't cross.
const plain = (g) => { const q = g.index ? g.toNonIndexed() : g; const n = q.attributes.position.count; q.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(n * 2).fill(0.02), 2)); return q; };
const pipes = (out, z, y, xs, r = 0.045) => { for (const x of xs) { out.trim.push(tint(cyl(r, r, 0.18, 14, { p: [x, y, z], r: [Math.PI / 2, 0, 0] }), STEEL), tint(cyl(r * 0.75, r * 0.75, 0.19, 12, { p: [x, y, z - 0.004], r: [Math.PI / 2, 0, 0] }), "#050506")); } };
const plate = (out, z, y) => out.trim.push(tint(softBox(0.42, 0.13, 0.03, 0.01, { p: [0, y, z] }), "#d9dde2"));
const dark = (out, w, h, d, p, r) => out.trim.push(tint(softBox(w, h, d, Math.min(w, h, d) * 0.3, { p, r }), DARK));

function hatch(out) {
  for (const g of both((s) => ball(0.155, 18, 12, { p: [s * 0.53, 0.66, 1.7], s: [1, 1, 0.55], r: [-0.35, s * 0.25, 0] }))) out.front.push(g);
  for (const g of both((s) => cyl(0.185, 0.185, 0.05, 24, { p: [s * 0.53, 0.66, 1.69], r: [Math.PI / 2 - 0.35, 0, -s * 0.25] }))) out.trim.push(tint(g, STEEL));
  dark(out, 0.66, 0.1, 0.08, [0, 0.66, 1.83]); dark(out, 1.02, 0.14, 0.1, [0, 0.42, 1.82]);
  for (const g of both((s) => softBox(0.15, 0.32, 0.08, 0.03, { p: [s * 0.68, 0.76, -1.79], r: [0, -s * 0.22, 0] }))) out.rear.push(g);
  dark(out, 1.3, 0.16, 0.12, [0, 0.42, -1.84]); plate(out, -1.87, 0.66);
  out.paint.push(plain(softBox(1.24, 0.05, 0.3, 0.02, { p: [0, 1.485, -1.4], r: [-0.12, 0, 0] })));   // roof lip
  mirrors(out, 0.68, 1.02, 0.95); pipes(out, -1.88, 0.33, [-0.45]);
}
function pickup(out) {
  for (const g of both((s) => softBox(0.32, 0.2, 0.1, 0.04, { p: [s * 0.62, 0.82, 2.2] }))) out.front.push(g);
  dark(out, 0.9, 0.26, 0.08, [0, 0.8, 2.24]);
  for (const y of [0.74, 0.8, 0.86]) out.trim.push(tint(box(0.86, 0.02, 0.03, { p: [0, y, 2.285] }), STEEL));
  dark(out, 1.72, 0.17, 0.22, [0, 0.56, 2.24]);
  out.trim.push(tint(softBox(1.4, 0.05, 0.08, 0.02, { p: [0, 0.47, 2.34] }), STEEL));
  for (const g of both((s) => softBox(0.13, 0.3, 0.08, 0.03, { p: [s * 0.8, 0.84, -2.22] }))) out.rear.push(g);
  dark(out, 1.72, 0.15, 0.18, [0, 0.52, -2.25]); plate(out, -2.27, 0.76);
  dark(out, 1.42, 0.05, 1.12, [0, 1.055, -1.55]);                                                    // the bed
  for (const g of both((s) => softBox(0.12, 0.09, 1.3, 0.03, { p: [s * 0.82, 1.09, -1.55] }))) out.paint.push(plain(g));
  out.paint.push(plain(softBox(1.7, 0.09, 0.1, 0.03, { p: [0, 1.09, -2.17] })));
  // roll bar with lamps
  for (const g of both((s) => cyl(0.04, 0.04, 0.72, 10, { p: [s * 0.7, 1.4, -1.02], r: [0.1, 0, s * 0.06] }))) out.trim.push(tint(g, DARK));
  out.trim.push(tint(cyl(0.04, 0.04, 1.36, 10, { p: [0, 1.75, -0.985], r: [0, 0, Math.PI / 2] }), DARK));
  for (const x of [-0.42, -0.14, 0.14, 0.42]) { out.trim.push(tint(cyl(0.1, 0.08, 0.1, 14, { p: [x, 1.85, -0.96], r: [Math.PI / 2, 0, 0] }), DARK)); out.front.push(cyl(0.08, 0.08, 0.02, 14, { p: [x, 1.85, -0.905], r: [Math.PI / 2, 0, 0] })); }
  // spare wheel
  out.trim.push(tint(put(new THREE.TorusGeometry(0.27, 0.12, 10, 20), { p: [0, 1.16, -1.62], r: [Math.PI / 2, 0, 0] }), RUBBER), tint(cyl(0.2, 0.2, 0.1, 16, { p: [0, 1.17, -1.62] }), STEEL));
  mirrors(out, 0.72, 1.2, 1.03);
  for (const g of both((s) => softBox(0.1, 0.07, 1.5, 0.03, { p: [s * 0.96, 0.4, 0.02] }))) out.trim.push(tint(g, DARK));   // side steps
}
function coupe(out) {
  for (const g of both((s) => softBox(0.34, 0.1, 0.24, 0.035, { p: [s * 0.56, 0.6, 1.86], r: [0.42, s * 0.42, s * 0.12] }))) out.front.push(g);
  dark(out, 0.86, 0.14, 0.12, [0, 0.36, 2.07]); for (const s of [1, -1]) dark(out, 0.2, 0.12, 0.12, [s * 0.58, 0.36, 1.98], [0, s * 0.5, 0]);
  dark(out, 1.44, 0.04, 0.34, [0, 0.21, 1.93]);                                                       // splitter
  for (const g of both((s) => softBox(0.44, 0.1, 0.08, 0.03, { p: [s * 0.48, 0.74, -2.07], r: [0, -s * 0.14, 0] }))) out.rear.push(g);
  dark(out, 1.24, 0.18, 0.16, [0, 0.42, -2.06]); plate(out, -2.13, 0.58);
  out.paint.push(plain(softBox(1.46, 0.045, 0.3, 0.02, { p: [0, 1.1, -1.94], r: [0.1, 0, 0] })));      // wing
  for (const s of [1, -1]) dark(out, 0.05, 0.22, 0.14, [s * 0.5, 0.99, -1.92]);
  mirrors(out, 0.56, 0.95, 0.97); pipes(out, -2.13, 0.36, [-0.42, 0.42], 0.055);
  for (const s of [1, -1]) dark(out, 0.05, 0.08, 1.5, [s * 0.92, 0.22, 0.02]);
}
function muscle(out) {
  dark(out, 1.5, 0.2, 0.1, [0, 0.66, 2.27]);
  for (const g of both((s) => cyl(0.085, 0.085, 0.05, 18, { p: [s * 0.6, 0.66, 2.32], r: [Math.PI / 2, 0, 0] }))) out.front.push(g);
  for (const g of both((s) => cyl(0.07, 0.07, 0.05, 18, { p: [s * 0.4, 0.66, 2.32], r: [Math.PI / 2, 0, 0] }))) out.front.push(g);
  dark(out, 1.3, 0.13, 0.12, [0, 0.38, 2.26]); dark(out, 1.6, 0.04, 0.3, [0, 0.24, 2.18]);
  out.paint.push(plain(softBox(0.62, 0.12, 0.86, 0.05, { p: [0, 0.95, 1.06], r: [0.03, 0, 0] })));      // hood scoop
  dark(out, 0.5, 0.07, 0.06, [0, 0.965, 1.49]);
  for (let i = 0; i < 3; i++) for (const s of [1, -1]) out.rear.push(softBox(0.19, 0.12, 0.06, 0.025, { p: [s * (0.3 + i * 0.22), 0.73, -2.29] }));
  dark(out, 1.62, 0.2, 0.05, [0, 0.73, -2.28]); dark(out, 1.4, 0.14, 0.12, [0, 0.42, -2.28]); plate(out, -2.35, 0.53);
  out.paint.push(plain(softBox(1.62, 0.07, 0.26, 0.03, { p: [0, 1.03, -2.14], r: [0.14, 0, 0] })));     // ducktail
  mirrors(out, 0.3, 1.0, 1.0); pipes(out, -2.35, 0.34, [-0.56, -0.44, 0.44, 0.56], 0.05);
}
function roadster(out) {
  for (const g of both((s) => ball(0.15, 18, 12, { p: [s * 0.6, 0.62, 1.74], s: [0.9, 0.8, 1.35], r: [0.3, s * 0.3, 0] }))) out.front.push(g);
  dark(out, 0.74, 0.15, 0.14, [0, 0.36, 2.01]); dark(out, 1.4, 0.04, 0.3, [0, 0.2, 1.92]);
  for (const x of [0.42, 0.62]) for (const s of [1, -1]) out.rear.push(cyl(0.075, 0.075, 0.06, 18, { p: [s * x, 0.7, -2.03], r: [Math.PI / 2, 0, 0] }));
  dark(out, 1.2, 0.18, 0.16, [0, 0.4, -2.02]); plate(out, -2.1, 0.56); pipes(out, -2.08, 0.34, [-0.1, 0.1], 0.055);
  // cockpit
  dark(out, 1.3, 0.12, 1.36, [0, 0.83, -0.2]);
  for (const s of [1, -1]) {
    out.trim.push(tint(softBox(0.48, 0.5, 0.16, 0.06, { p: [s * 0.32, 0.98, -0.72], r: [-0.2, 0, 0] }), "#8a4b2a"));
    out.paint.push(plain(ball(0.27, 18, 12, { p: [s * 0.33, 0.9, -1.12], s: [1, 0.75, 2] })));              // humps behind the seats
    out.trim.push(tint(put(new THREE.TorusGeometry(0.19, 0.03, 8, 18, Math.PI), { p: [s * 0.33, 1.04, -0.86] }), STEEL));
  }
  driver(out, [-0.32, 1.12, -0.5]);
  // windshield
  const g = new THREE.PlaneGeometry(1.4, 0.36, 12, 1), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i) + 0.18; P.setXYZ(i, x * (1 - y * 0.35), 0.84 + y * 0.8, 0.66 - y * 0.75 - x * x * 0.32); }
  g.computeVertexNormals();
  out.glass.push(g.toNonIndexed());
  out.trim.push(tint(put(new THREE.TorusGeometry(0.6, 0.018, 6, 20, Math.PI), { p: [0, 1.12, 0.39], s: [1, 0.04, 1], r: [0, 0, 0] }), DARK));
  mirrors(out, 0.5, 0.92, 0.96);
}
function supercar(out) {
  for (const g of both((s) => softBox(0.42, 0.055, 0.2, 0.02, { p: [s * 0.6, 0.55, 1.88], r: [0.5, s * 0.48, s * 0.18] }))) out.front.push(g);
  for (const s of [1, -1]) dark(out, 0.46, 0.15, 0.16, [s * 0.44, 0.29, 2.12], [0, s * 0.34, 0]);
  dark(out, 1.6, 0.035, 0.42, [0, 0.15, 2.02]);
  out.rear.push(softBox(1.6, 0.045, 0.06, 0.018, { p: [0, 0.76, -2.2] }));
  dark(out, 1.5, 0.22, 0.08, [0, 0.6, -2.2]); dark(out, 1.4, 0.2, 0.3, [0, 0.29, -2.14]);
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) dark(out, 0.03, 0.2, 0.34, [x, 0.27, -2.2]);              // diffuser
  for (const s of [1, -1]) { dark(out, 0.08, 0.2, 0.52, [s * 0.94, 0.62, -0.62], [0, s * 0.18, 0]); dark(out, 0.05, 0.08, 1.7, [s * 0.95, 0.18, 0.05]); }   // side intakes
  for (let i = 0; i < 4; i++) dark(out, 0.72 - i * 0.05, 0.02, 0.1, [0, 1.025 - i * 0.042, -1.02 - i * 0.17], [-0.2, 0, 0]);
  out.paint.push(plain(softBox(1.82, 0.05, 0.36, 0.02, { p: [0, 1.17, -2.02], r: [0.12, 0, 0] })));
  for (const s of [1, -1]) { dark(out, 0.04, 0.32, 0.18, [s * 0.52, 1.02, -1.98]); out.paint.push(plain(softBox(0.035, 0.16, 0.42, 0.012, { p: [s * 0.91, 1.16, -2.02] }))); }
  mirrors(out, 0.7, 0.88, 1.0); pipes(out, -2.26, 0.5, [-0.13, 0.13], 0.07);
}
function driver(out, [x, y, z]) {
  out.trim.push(tint(ball(0.17, 18, 14, { p: [x, y + 0.14, z] }), "#f2f4f7"), tint(ball(0.172, 18, 8, { p: [x, y + 0.14, z + 0.012], s: [1, 0.42, 1] }), "#101317"), tint(softBox(0.46, 0.34, 0.26, 0.09, { p: [x, y - 0.18, z - 0.02] }), "#22262d"));
}

// The open-wheel racer doesn't share the others' shape.
function buildVortex(out) {
  const top = curve([[-2.3, 0.44], [-1.5, 0.74], [-0.75, 0.96], [-0.4, 0.74], [0.4, 0.66], [1.2, 0.52], [2.2, 0.34]]), half = curve([[-2.3, 0.14], [-1.2, 0.26], [-0.4, 0.38], [0.5, 0.36], [1.4, 0.22], [2.2, 0.13]]);
  const uv = (x, y, z) => [x / 2.2 + 0.5, z / 4.7 + 0.5], zs = Array.from({ length: 40 }, (_, i) => lerp(-2.3, 2.2, i / 39));
  out.paint.push(...loft(zs, (z) => { const w = half(z), t = top(z), b = 0.16; return rounded([[w * 0.8, b], [w, lerp(b, t, 0.4)], [w * 0.9, lerp(b, t, 0.8)], [w * 0.45, t * 0.985], [0, t]], 4); }, () => "paint", { uv }).paint);
  for (const s of [1, -1]) {
    // sidepods
    const pod = (z) => { const u = clamp((0.55 - Math.abs(z + 0.45) + 0.45) / 0.45, 0, 1) ** 0.5, w = 0.38 * u + 0.02, h = 0.4 * u + 0.05; return rounded([[w * 0.9, 0.14], [w, 0.14 + h * 0.5], [w * 0.85, 0.14 + h * 0.9], [0, 0.14 + h]], 4); };
    for (const g of loft(Array.from({ length: 20 }, (_, i) => lerp(-1.42, 0.52, i / 19)), pod, () => "paint", { uv: () => [0.02, 0.02] }).paint) out.paint.push(g.translate(s * 0.5, 0, 0));
    dark(out, 0.42, 0.26, 0.06, [s * 0.52, 0.36, 0.46]);
    // suspension arms and steering rods
    for (const [z, y0, y1] of [[1.5, 0.3, 0.38], [-1.5, 0.34, 0.4]]) for (const dz of [-0.2, 0.2]) { const a = new THREE.Vector3(s * 0.18, y0 + 0.1, z + dz * 1.6), b = new THREE.Vector3(s * 0.84, y1, z), m = a.clone().add(b).multiplyScalar(0.5), q = new THREE.CylinderGeometry(0.02, 0.02, a.distanceTo(b), 6); q.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())); q.translate(m.x, m.y, m.z); out.trim.push(tint(q, "#23272e")); }
    // wing ends
    out.paint.push(plain(softBox(0.03, 0.24, 0.52, 0.01, { p: [s * 0.93, 0.26, 2.2] })), plain(softBox(0.035, 0.46, 0.6, 0.012, { p: [s * 0.62, 0.86, -2.26] })));
    mirrors(out, 0.32, 0.74, 0.5);
  }
  out.paint.push(plain(softBox(1.86, 0.035, 0.34, 0.014, { p: [0, 0.17, 2.26], r: [-0.06, 0, 0] })));
  dark(out, 1.8, 0.03, 0.18, [0, 0.27, 2.08], [-0.28, 0, 0]);
  out.paint.push(plain(softBox(1.24, 0.04, 0.3, 0.015, { p: [0, 1.04, -2.3], r: [0.2, 0, 0] })));
  dark(out, 1.22, 0.035, 0.24, [0, 0.9, -2.24], [0.12, 0, 0]); dark(out, 0.06, 0.6, 0.3, [0, 0.66, -2.16]);
  dark(out, 1.3, 0.04, 2.7, [0, 0.12, -0.55]); dark(out, 0.9, 0.16, 0.3, [0, 0.2, -2.1]);
  dark(out, 0.52, 0.1, 0.72, [0, 0.71, -0.02]);
  dark(out, 0.24, 0.12, 0.05, [0, 0.9, -0.56]);
  driver(out, [0, 0.72, -0.14]);
  const halo = new THREE.TorusGeometry(0.33, 0.032, 8, 24, Math.PI * 1.1);
  out.trim.push(tint(put(halo, { p: [0, 0.97, -0.12], r: [Math.PI / 2 + 0.06, 0, -0.157] , s: [1, 1.35, 1] }), "#23272e"), tint(cyl(0.025, 0.03, 0.36, 8, { p: [0, 0.81, 0.36], r: [-0.42, 0, 0] }), "#23272e"));
  out.rear.push(softBox(0.12, 0.16, 0.05, 0.02, { p: [0, 0.4, -2.34] }), softBox(0.03, 0.3, 0.03, 0.01, { p: [0.62, 0.86, -2.57] }), softBox(0.03, 0.3, 0.03, 0.01, { p: [-0.62, 0.86, -2.57] }));
  out.front.push(softBox(0.05, 0.05, 0.05, 0.015, { p: [0.93, 0.36, 2.46] }), softBox(0.05, 0.05, 0.05, 0.015, { p: [-0.93, 0.36, 2.46] }));
}

// ---------- Wheels ----------
function wheel(r, w, style) {
  const tire = [[r * 0.68, -w / 2], [r * 0.93, -w / 2], [r * 0.985, -w * 0.41], [r, -w * 0.3], [r, w * 0.3], [r * 0.985, w * 0.41], [r * 0.93, w / 2], [r * 0.68, w / 2]].map(([a, b]) => new THREE.Vector2(a, b));
  const list = [tint(new THREE.LatheGeometry(tire, 28), RUBBER)], rim = style === 4 ? "#c9a24a" : style === 1 ? "#5a626d" : "#c9d0d8";
  const ring = [[r * 0.7, -w * 0.46], [r * 0.7, w * 0.44], [r * 0.655, w * 0.47], [r * 0.62, w * 0.4], [r * 0.6, w * 0.05]].map(([a, b]) => new THREE.Vector2(a, b));
  list.push(tint(new THREE.LatheGeometry(ring, 28), rim), tint(cyl(r * 0.61, r * 0.61, w * 0.1, 22, { p: [0, 0, 0] }), "#26292f"));
  list.push(tint(cyl(r * 0.36, r * 0.36, w * 0.08, 18, { p: [0, w * 0.1, 0] }), "#6d747e"));                       // brake disc
  const spokes = [5, 6, 10, 5, 7, 8][style] ?? 5, sw = [0.24, 0.26, 0.085, 0.2, 0.12, 0.1][style] ?? 0.2;
  for (let i = 0; i < spokes; i++) { const a = (i / spokes) * Math.PI * 2; list.push(tint(softBox(r * 0.56, w * 0.14, r * sw, 0.008, { p: [r * 0.33, w * 0.32, 0] }).rotateY(a), rim)); }
  list.push(tint(cyl(r * 0.12, r * 0.15, w * 0.2, 14, { p: [0, w * 0.34, 0] }), rim));
  const g = join(list);
  g.rotateZ(-Math.PI / 2);        // the face of the wheel looks toward +x
  return g;
}

// Snow packed onto a tire: a lumpy skin around it. At 0 it's sunk into the rubber, and at 1 (its morph target) all but a few gaps are
// covered, so the biggest lumps come through first and it gets patchier or thicker from there.
function snowSkin(r, w, seed) {
  const R = rng(seed), N = 96, H = Math.SQRT1_2, line = [[0.72, -0.5, 0, -1], [0.84, -0.5, 0, -1], [0.93, -0.5, H, -H], [0.985, -0.41, H, -H], [1, -0.3, 1, 0], [1, -0.15, 1, 0], [1, 0, 1, 0], [1, 0.15, 1, 0], [1, 0.3, 1, 0], [0.985, 0.41, H, H], [0.93, 0.5, H, H], [0.84, 0.5, 0, 1], [0.72, 0.5, 0, 1]], M = line.length;
  const waves = Array.from({ length: 9 }, (_, i) => [4 + i * 4 + Math.floor(R() * 2), R.range(-0.9, 0.9), R() * 6.28, 1 / (1 + i * 0.16)]), idx = [];
  const make = (high) => {
    const P = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const a = (i / N) * Math.PI * 2, [q, x, out, side] = line[j], edge = j === 0 || j === M - 1;
      const lump = waves.reduce((s, [n, k, p, h]) => s + Math.sin(a * n + j * k + p) * h, 0) / 3.2 + R.range(-0.65, 0.65);
      const up = !high || edge ? -0.03 : clamp(0.013 + lump * 0.02, -0.02, 0.036), d = r * q + out * up;
      P.push(x * w + side * up, Math.cos(a) * d, Math.sin(a) * d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) { const a = i * M + j, b = ((i + 1) % N) * M + j; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = make(false), full = make(true);
  g.morphAttributes.position = [full.attributes.position]; g.morphAttributes.normal = [full.attributes.normal];
  return g;
}

// ---------- Materials ----------
const shared = {};
function materials() {
  if (shared.trim) return shared;
  shared.trim = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 }));
  shared.glass = keep(new THREE.MeshPhysicalMaterial({ color: "#0c1116", roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, side: THREE.DoubleSide }));
  shared.shield = keep(new THREE.MeshPhysicalMaterial({ color: "#8fb3c4", roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.32, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
  shared.front = keep(new THREE.MeshStandardMaterial({ color: "#dfe8f2", emissive: "#fff3d6", emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.1 }));
  shared.snow = keep(new THREE.MeshStandardMaterial({ color: "#f3f8ff", roughness: 0.95, metalness: 0 }));
  shared.shadow = keep(new THREE.MeshBasicMaterial({ map: keep(texture(64, 64, (g) => { const im = g.createImageData(64, 64); for (let i = 0; i < 4096; i++) { const x = Math.abs((i % 64) / 31.5 - 1), y = Math.abs(Math.floor(i / 64) / 31.5 - 1), e = clamp((1 - Math.max(x, y, (x ** 4 + y ** 4) ** 0.25)) / 0.42, 0, 1); im.data[i * 4 + 3] = 235 * e * e * (3 - 2 * e); } g.putImageData(im, 0, 0); })), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, opacity: 0.75 }));
  return shared;
}

// paint: a color, or one of PAINTS or FINISHES in data.js.
function paintMaterial(paint, { stripe, number }) {
  const color = paint.color || paint, opts = { roughness: 0.34, metalness: 0.28, clearcoat: 1, clearcoatRoughness: 0.045, ...paint.shine };
  if (paint.shift || (!stripe && number == null)) return new THREE.MeshPhysicalMaterial({ ...opts, color });
  const light = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.55 || /f5b800|e9edf2/i.test(color), ink = light ? "#14161a" : "#f4f6f8";
  const map = texture(256, 512, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    g.fillStyle = ink;
    if (stripe === "twin") for (const x of [-0.2, 0.2]) g.fillRect(w * (0.5 + x / 2.2) - w * 0.045, 0, w * 0.09, h);
    if (number != null) {
      g.save(); g.translate(w / 2, h * 0.56); g.scale(1, 512 / 256 / 2 * 1.05);
      g.beginPath(); g.arc(0, 0, 40, 0, 7); g.fill();
      g.fillStyle = color; g.font = "800 56px 'Barlow Condensed', 'Arial Narrow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.scale(-1, 1); g.fillText(String(number), 0, 4);
      g.restore();
    }
  });
  return new THREE.MeshPhysicalMaterial({ ...opts, map });
}

const cache = {};
function shapes(id) {
  if (cache[id]) return cache[id];
  const S = SPECS[id], out = parts(), info = S || { wheel: 0.4, ax: [1.5, -1.5], tr: 0.86, rim: 5 };
  if (S) { const B = addBody(out, S); if (S.cab) addCabin(out, S, B); S.look(out); } else buildVortex(out);
  const set = { info, paint: keep(join(out.paint, { uv: true })), trim: keep(join(out.trim)), front: keep(join(out.front)), rear: keep(join(out.rear)) };
  if (out.glass.length) set.glass = keep(join(out.glass));
  // where the hood camera sits: at the foot of the windshield, just over the hood ([z, y])
  set.eye = S?.cab ? [S.cab.z[0] + 0.05, curve(S.top)(S.cab.z[0]) + 0.3] : S ? [0.72, 1.16] : [0.5, 1.0];
  const w = S ? 0.27 + (id === "dusty" ? 0.06 : 0) + (id === "phantom" ? 0.05 : 0) : 0.42;
  set.wide = S ? [w, w + 0.03] : [0.36, 0.46];       // front and rear tires
  set.wheelF = keep(wheel(info.wheel, set.wide[0], info.rim));
  set.wheelR = keep(wheel(info.wheel, set.wide[1], info.rim));
  return (cache[id] = set);
}

// A car to put in a scene. `update` moves its wheels, body and lights.
export class CarModel {
  constructor(id, color, { number = null, simple = false } = {}) {
    const S = (this.shapes = shapes(id)), I = S.info, mats = materials();
    this.root = new THREE.Group();          // stands on the road
    this.body = new THREE.Group();          // leans and dips on its springs
    this.root.add(this.body);
    this.paint = paintMaterial(color, { stripe: I.stripe, number }); this.shift = !!color.shift;
    this.rear = new THREE.MeshStandardMaterial({ color: "#7a0d12", emissive: "#ff1a1a", emissiveIntensity: 0.6, roughness: 0.25 });
    const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = false; this.body.add(m); return m; };
    add(S.paint, this.paint); add(S.trim, mats.trim); add(S.front, mats.front, false); add(S.rear, this.rear, false);
    if (S.glass) add(S.glass, I.open ? mats.shield : mats.glass, !I.open);
    this.wheels = [];
    for (const [k, z] of I.ax.entries()) {
      for (const s of [1, -1]) {
        const hub = new THREE.Group(), w = new THREE.Mesh(k ? S.wheelR : S.wheelF, mats.trim);
        w.castShadow = true;
        w.position.x = 0;
        if (s < 0) hub.scale.x = -1;
        hub.position.set(s * I.tr, I.wheel, z);
        hub.add(w);
        this.root.add(hub);
        this.wheels.push({ hub, w, front: !k, side: s });
      }
    }
    if (!simple) {
      const sh = (this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, (I.len || 4.8) + 0.9).rotateX(-Math.PI / 2), mats.shadow));
      sh.position.y = 0.03; sh.renderOrder = 1;
      this.root.add(sh);
    }
    this.spin = 0;
    this.lean = 0; this.dip = 0;
    this.exhaust = { z: -(I.len || 4.8) / 2 - 0.1, y: id === "phantom" ? 0.5 : id === "dusty" ? 0.42 : 0.35 };
  }
  setPaint(color) { this.paint.map?.dispose(); this.paint.dispose(); const I = this.shapes.info; this.paint = paintMaterial(color, { stripe: I.stripe }); this.shift = !!color.shift; this.body.children[0].material = this.paint; }
  // Gets its tires ready for snow. (`snow` is how much is on them, 0 to 1.)
  addSnow() {
    const S = this.shapes; S.snow ||= S.wide.map((w, i) => keep(snowSkin(S.info.wheel, w, 5 + i)));
    this.snow = 0.2;
    for (const [i, q] of this.wheels.entries()) { q.snow = new THREE.Mesh(S.snow[q.front ? 0 : 1], materials().snow); q.snow.rotation.x = i * 1.7; q.more = [0.04, -0.05, 0.02, -0.02][i]; q.w.add(q.snow); }
  }
  // speed: m/s. steer: -1..1, right is +. lean: g to the right. push: g forward.
  update(dt, { speed = 0, steer = 0, lean = 0, push = 0, brake = 0 }) {
    this.spin += (speed / this.shapes.info.wheel) * dt;
    for (const q of this.wheels) { q.w.rotation.x = this.spin; if (q.front) q.hub.rotation.y = -steer * 0.42 * 1; if (q.snow) q.snow.morphTargetInfluences[0] = clamp(this.snow + q.more, 0, 1); }
    const k = Math.min(1, dt * 9);
    this.lean += (lean - this.lean) * k; this.dip += (push - this.dip) * k;
    this.body.rotation.z = -clamp(this.lean, -1.6, 1.6) * 0.045;
    this.body.rotation.x = -clamp(this.dip, -1.6, 1.6) * 0.026;
    if (this.shift) this.paint.color.setHSL((performance.now() / 5200) % 1, 0.85, 0.5);
    this.rear.emissiveIntensity = brake ? 3.4 : 0.6;
  }
  dispose() { this.paint.map?.dispose(); this.paint.dispose(); this.rear.dispose(); this.shadow?.geometry.dispose(); }
}
