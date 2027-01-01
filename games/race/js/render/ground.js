// The land around the road: a grid of heights that meets the road's edge and turns into the map's own scenery further out.
import * as THREE from "three";
import { clamp, lerp, makeNoise, mod, smooth } from "../engine/util.js";
import { texture } from "./build.js";

export class Ground {
  // shape(p) gives the height away from the road; color(p) the color. p: { x, z, dist, inside, base, h, steep, noise }
  constructor(track, { shape, color, cell = 5, margin = 260, blend = 24, seed = 1, rough = 0.95, flat = false }) {
    const T = (this.track = track), noise = (this.noise = makeNoise(seed));
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < T.n; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
    x0 -= margin; z0 -= margin; x1 += margin; z1 += margin;
    const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
    this.middle = [(x0 + x1) / 2, (z0 + z1) / 2];
    Object.assign(this, { x0, z0, x1: x0 + (nx - 1) * cell, z1: z0 + (nz - 1) * cell, cell, nx, nz });
    this.h = new Float32Array(nx * nz); this.dist = new Float32Array(nx * nz); this.in = new Uint8Array(nx * nz);
    // a thinned-out copy of the road to measure from
    const step = 4, pts = [];
    for (let i = 0; i < T.n; i += step) pts.push([T.x[i], T.z[i], T.y[i], i]);
    this.pts = pts;
    const far = T.wall + 2;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * cell, z = z0 + j * cell, k = j * nx + i, q = this.near(x, z);
        const p = { x, z, dist: q.dist, inside: q.inside, base: q.base, noise };
        const land = shape(p), t = smooth(far, far + blend, q.dist);
        this.dist[k] = q.dist; this.in[k] = q.inside ? 1 : 0;
        this.h[k] = lerp(q.edge - 0.3, land, t);
      }
    }
    const geo = new THREE.PlaneGeometry(1, 1, nx - 1, nz - 1), P = geo.attributes.position, U = geo.attributes.uv, col = new Float32Array(nx * nz * 3), c = new THREE.Color();
    for (let k = 0; k < nx * nz; k++) { const x = x0 + (k % nx) * cell, z = z0 + Math.floor(k / nx) * cell; P.setXYZ(k, x, this.h[k], z); U.setXY(k, x / 14, z / 14); }
    geo.computeVertexNormals();
    this.colorAt = (x, z, h, steep, dist, inside) => c.set(color({ x, z, h, steep, dist, inside, noise }));
    const N = geo.attributes.normal;
    if (N.getY(0) < 0) { geo.index.array.reverse(); geo.computeVertexNormals(); }
    for (let k = 0; k < nx * nz; k++) { this.colorAt(P.getX(k), P.getZ(k), this.h[k], 1 - N.getY(k), this.dist[k], !!this.in[k]); col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.grain = texture(256, 256, (g) => {
      const im = g.createImageData(256, 256);
      for (let i = 0; i < 65536; i++) { const v = 214 + Math.random() * 41; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
      g.putImageData(im, 0, 0);
      for (let i = 0; i < 260; i++) { g.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,.1)" : "rgba(60,60,60,.045)"; g.beginPath(); g.ellipse(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 13, 2 + Math.random() * 7, Math.random() * 3, 0, 7); g.fill(); }
    }, { repeat: true });
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.grain, roughness: rough, metalness: 0, flatShading: flat });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.receiveShadow = true;
  }

  // The closest bit of road, how far it is, the height there, and an average of the road's height all around.
  near(x, z) {
    const T = this.track, P = this.pts;
    let bd = Infinity, bi = 0, sum = 0, total = 0, inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const p = P[i], o = P[j], q = (p[0] - x) ** 2 + (p[1] - z) ** 2, w = 1 / (q * q + 1);
      if (q < bd) { bd = q; bi = p[3]; }
      sum += p[2] * w; total += w;
      if (p[1] > z !== o[1] > z && x < ((o[0] - p[0]) * (z - p[1])) / (o[1] - p[1]) + p[0]) inside = !inside;
    }
    const l = T.locate(x, z, bi * T.step), dist = Math.hypot(x - l.at.x, z - l.at.z);
    return { dist, inside, base: sum / total, edge: T.height(l.at, clamp(l.d, -T.wall - 1.5, T.wall + 1.5)), s: l.s, d: l.d };
  }

  at(field, x, z) {
    const fx = clamp((x - this.x0) / this.cell, 0, this.nx - 1.001), fz = clamp((z - this.z0) / this.cell, 0, this.nz - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * this.nx + i;
    return lerp(lerp(field[k], field[k + 1], u), lerp(field[k + this.nx], field[k + this.nx + 1], u), v);
  }
  height(x, z) { return this.at(this.h, x, z); }
  distance(x, z) { return this.at(this.dist, x, z); }
  isInside(x, z) { const i = clamp(Math.round((x - this.x0) / this.cell), 0, this.nx - 1), j = clamp(Math.round((z - this.z0) / this.cell), 0, this.nz - 1); return !!this.in[j * this.nx + i]; }
}

// A strip that follows the road. profile: [d, h] points from left to right (h: above the road at that d). hug: keep to the barriers where they come closer. Each stretch between two
// points is its own surface, so edges stay crisp. from/to: samples to cover (all around without them). v: meters per texture repeat.
export function strip(track, profile, { from = track.span?.[0] ?? 0, to = track.span?.[1] ?? track.n, v = 8, color, lift, hug } = {}) {
  const n = track.n, rows = to - from + 1, segs = profile.length - 1, pos = [], uv = [], col = [], idx = [], c = new THREE.Color();
  const lengths = profile.slice(1).map((p, i) => Math.hypot(p[0] - profile[i][0], p[1] - profile[i][1])), whole = lengths.reduce((a, b) => a + b, 0);
  const all = rows > n, scale = all ? Math.max(1, Math.round(track.length / v)) / track.length : 1 / v;
  let along = 0;
  for (let g = 0; g < segs; g++) {
    const u0 = along / whole, u1 = (along + lengths[g]) / whole, first = pos.length / 3;
    along += lengths[g];
    for (let r = 0; r < rows; r++) {
      const i = mod(from + r, n), tilt = Math.tan(track.bank[i]), up = lift ? lift(i) : 0, inward = hug && track.gates.length ? track.wall - track.wallAt(i * track.step) : 0;
      for (const [[off, h], u] of [[profile[g], u0], [profile[g + 1], u1]]) {
        const e = [off - Math.sign(off) * inward, h], x = track.x[i] - track.tz[i] * e[0], y = track.y[i] - e[0] * tilt + e[1] + up, z = track.z[i] + track.tx[i] * e[0];
        pos.push(x, y, z); uv.push(u, (from + r) * track.step * scale);
        if (color) { c.set(color(i, e[0], x, y, z)); col.push(c.r, c.g, c.b); }
      }
      if (r) { const a = first + (r - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (color) geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Stretches of the road where test(i) is true, a little longer at both ends: [from, to] pairs.
export function stretches(track, test, pad = 6) {
  const n = track.n, on = new Uint8Array(n), out = [];
  for (let i = 0; i < n; i++) if (test(i)) for (let j = -pad; j <= pad; j++) on[mod(i + j, n)] = 1;
  let start = 0;
  while (start < n && on[start]) start++;
  if (start === n) return [[0, n]];
  for (let k = 0, open = -1; k <= n; k++) { const i = start + k, v = k < n && on[i % n]; if (v && open < 0) open = i; if (!v && open >= 0) { out.push([open, i - 1]); open = -1; } }
  return out;
}
