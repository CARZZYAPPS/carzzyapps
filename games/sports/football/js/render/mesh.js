// Small mesh builder for the player models: smooth tubes ("lofts") through a list of
// cross-sections, merged into one geometry with vertex colors, UVs and bone weights.
import * as THREE from "three";

const TAU = Math.PI * 2;
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

// Smooth values between rows of numbers: `rows` are arrays of the same length.
export function spline(rows, sub) {
  const out = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const p = [rows[Math.max(0, i - 1)], rows[i], rows[i + 1], rows[Math.min(rows.length - 1, i + 2)]];
    for (let k = 0; k < sub; k++) out.push(rows[i].map((_, j) => cr(p[0][j], p[1][j], p[2][j], p[3][j], k / sub)));
  }
  out.push(rows.at(-1).slice());
  return out;
}

// A copy of a geometry that shares its shape but has its own colors: each vertex gets its
// part's color times the shade it was built with.
export function recolor(attrs, geometry, colors) {
  const g = new THREE.BufferGeometry();
  for (const k in attrs) g.setAttribute(k, attrs[k]);
  g.setIndex(attrs.index);
  g.deleteAttribute("index");
  const pal = colors.map((c) => new THREE.Color(c)), shade = geometry.attributes.color.array, part = geometry.userData.part;
  const out = new Float32Array(shade.length);
  for (let i = 0; i < part.length; i++) {
    const c = pal[part[i]];
    out[i * 3] = c.r * shade[i * 3]; out[i * 3 + 1] = c.g * shade[i * 3 + 1]; out[i * 3 + 2] = c.b * shade[i * 3 + 2];
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return g;
}
// The attributes to share, wrapped anew for each team: a team's are freed together when its game ends.
export function shareAttributes(geometry) {
  const out = { index: new THREE.BufferAttribute(geometry.index.array, 1) };
  for (const [k, a] of Object.entries(geometry.attributes)) if (k !== "color") out[k] = new THREE.BufferAttribute(a.array, a.itemSize);
  return out;
}

export class MeshBuilder {
  // detail: 1, or less for fewer triangles
  constructor(detail = 1) { this.detail = detail; this.pos = []; this.uv = []; this.col = []; this.si = []; this.sw = []; this.part = []; this.idx = []; this.parts = []; this.nrm = []; }

  // A grid of points. Rows run top to bottom and columns from the front toward +x (that's what faces outward).
  // at(i, j) -> [x, y, z]; o: { color (a color or (i, j, p) -> color), part (a number, or (i, j, p) -> number, for recolor()),
  // uv(i, j, p) -> [u, v], bones(i, j, p) -> [a, b, weight of b], m (matrix), keep(i, j) -> false to leave a hole,
  // normal(i, j, p) -> [x, y, z] to set which way a spot faces, or null to work it out from the shape }
  grid(rows, cols, at, o = {}) {
    const base = this.pos.length / 3;
    const fixed = typeof o.color === "function" ? null : new THREE.Color(o.color ?? "#fff");
    const v = new THREE.Vector3();
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const p = at(i, j);
      v.set(p[0], p[1], p[2]);
      if (o.m) v.applyMatrix4(o.m);
      const n = o.normal && o.normal(i, j, p);
      if (n) this.nrm.push([this.pos.length / 3, n]);
      this.pos.push(v.x, v.y, v.z);
      const c = fixed || new THREE.Color(o.color(i, j, p));
      this.col.push(c.r, c.g, c.b);
      this.part.push(typeof o.part === "function" ? o.part(i, j, p) : o.part ?? 0);
      const t = o.uv ? o.uv(i, j, p) : [j / cols, 1 - i / rows];
      this.uv.push(t[0], t[1]);
      const b = o.bones ? (typeof o.bones === "function" ? o.bones(i, j, v) : o.bones) : [0, 0, 0];
      this.si.push(b[0], b[1], 0, 0);
      this.sw.push(1 - b[2], b[2], 0, 0);
    }
    const W = cols + 1, flip = o.m && o.m.determinant() < 0;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      if (o.keep && !o.keep(i, j)) continue;
      const a = base + i * W + j, b = a + W, c = a + 1, d = b + 1;
      if (flip) this.idx.push(a, c, b, c, d, b); else this.idx.push(a, b, c, c, b, d);
    }
    this.parts.push([base, this.pos.length / 3]);
    return this;
  }

  // A tube through rings [y, x, z, rx, front depth, back depth, squareness (2 = ellipse)], top to bottom.
  // o.from/o.to: only part of the way around (0 = front, toward +x), o.seg: columns for a full turn, o.sub: rows per ring.
  loft(rings, o = {}) {
    const R = spline(rings.map((r) => [r[0], r[1] || 0, r[2] || 0, r[3], r[4] ?? r[3], r[5] ?? r[4] ?? r[3], r[6] ?? 2]), Math.max(1, Math.round((o.sub ?? 3) * this.detail)));
    const from = o.from ?? 0, to = o.to ?? TAU;
    const cols = Math.max(1, Math.round((o.seg ?? 16) * (0.4 + 0.6 * this.detail) * (to - from) / TAU));
    return this.grid(R.length - 1, cols, (i, j) => {
      const [y, x, z, rx, rf, rb, n] = R[i];
      const a = from + (to - from) * (j / cols), s = Math.sin(a), c = Math.cos(a), e = 2 / Math.max(1.2, n);
      const p = [x + Math.sign(s) * Math.abs(s) ** e * Math.max(0, rx), y, z + Math.sign(c) * Math.abs(c) ** e * Math.max(0, c > 0 ? rf : rb)];
      return o.shape ? o.shape(p, a, y) : p;
    }, o);
  }

  ball(x, y, z, rx, ry, rz, o = {}) {
    const rows = o.rows ?? 8, cols = o.cols ?? 12;
    return this.grid(rows, cols, (i, j) => {
      const t = (i / rows) * Math.PI, a = (j / cols) * TAU;
      return [x + Math.sin(t) * Math.sin(a) * rx, y + Math.cos(t) * ry, z + Math.sin(t) * Math.cos(a) * rz];
    }, o);
  }

  // A round bar along points [x, y, z].
  bar(points, r, o = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const n = Math.max(points.length - 1, Math.round((o.rows ?? points.length * 4) * this.detail)), cols = this.detail < 1 ? 4 : o.cols ?? 6;
    const F = curve.computeFrenetFrames(n, false);
    const at = (t) => (typeof r === "function" ? r(t) : r);
    return this.grid(n, cols, (i, j) => {
      const c = curve.getPoint(i / n), a = -(j / cols) * TAU, q = at(i / n);
      return [0, 1, 2].map((k) => c.getComponent(k) + (F.normals[i].getComponent(k) * Math.cos(a) + F.binormals[i].getComponent(k) * Math.sin(a) * (o.flat ?? 1)) * q);
    }, o);
  }

  build({ skinned = false } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (skinned) {
      g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.sw, 4));
    }
    g.setIndex(this.idx);
    g.userData.part = this.part;
    g.computeVertexNormals();
    // smooth over the seam where a part meets itself
    const N = g.attributes.normal, P = this.pos;
    for (const [a, b] of this.parts) {
      const at = new Map();
      for (let i = a; i < b; i++) {
        const k = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`;
        if (at.has(k)) at.get(k).push(i); else at.set(k, [i]);
      }
      for (const same of at.values()) {
        if (same.length < 2) continue;
        let x = 0, y = 0, z = 0;
        for (const i of same) { x += N.getX(i); y += N.getY(i); z += N.getZ(i); }
        const l = Math.hypot(x, y, z) || 1;
        for (const i of same) N.setXYZ(i, x / l, y / l, z / l);
      }
    }
    for (const [i, [x, y, z]] of this.nrm) { const l = Math.hypot(x, y, z) || 1; N.setXYZ(i, x / l, y / l, z / l); }
    return g;
  }
}
