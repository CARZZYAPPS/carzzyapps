// Helpers for making shapes in code: everything in the game is built from these, there are no model files.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = new THREE.Color();

// Moves, turns and sizes a shape. t: { p: [x, y, z], r: [x, y, z], s: number or [x, y, z] }
export function put(geo, { p = [0, 0, 0], r = [0, 0, 0], s = 1 } = {}) {
  const k = Array.isArray(s) ? s : [s, s, s];
  return geo.applyMatrix4(M.compose(new THREE.Vector3(...p), Q.setFromEuler(E.set(...r)), new THREE.Vector3(...k)));
}

// Gives every point of a shape a color: one color, or a function of (x, y, z, nx, ny, nz) returning one.
export function tint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, out = new Float32Array(P.count * 3);
  if (typeof color !== "function") C.set(color);
  for (let i = 0; i < P.count; i++) {
    if (typeof color === "function") C.set(color(P.getX(i), P.getY(i), P.getZ(i), N?.getX(i), N?.getY(i), N?.getZ(i)));
    out[i * 3] = C.r; out[i * 3 + 1] = C.g; out[i * 3 + 2] = C.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return g;
}

// Joins shapes into one. Only what they all have is kept.
export function join(list, { uv = false } = {}) {
  const geos = list.map((g) => {
    const q = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(q.attributes)) if (!["position", "normal", "color", uv ? "uv" : ""].includes(name)) q.deleteAttribute(name);
    return q;
  });
  const out = mergeGeometries(geos, false);
  if (!out) throw new Error("Shapes don't match.");
  return out;
}

export const box = (w, h, d, t) => put(new THREE.BoxGeometry(w, h, d), t);
export const cyl = (r0, r1, h, n = 12, t) => put(new THREE.CylinderGeometry(r0, r1, h, n), t);
export const ball = (r, a = 14, b = 10, t) => put(new THREE.SphereGeometry(r, a, b), t);

// A box with soft edges (bevel b).
export function softBox(w, h, d, b = 0.04, t) {
  const x = w / 2 - b, y = h / 2 - b, s = new THREE.Shape();
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2 });
  g.translate(0, 0, -(d - b * 2) / 2);
  return put(g, t);
}

export function canvas(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  return c;
}
export function texture(w, h, draw, { repeat, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas(w, h, draw));
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (Array.isArray(repeat)) t.repeat.set(...repeat); }
  t.anisotropy = aniso;
  return t;
}

// A round soft glow, for lights, smoke and shadows.
let glowTex = null;
export function glow() {
  glowTex ||= texture(64, 64, (g) => {
    const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, "rgba(255,255,255,1)"); f.addColorStop(0.25, "rgba(255,255,255,.62)"); f.addColorStop(0.6, "rgba(255,255,255,.16)"); f.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  });
  return glowTex;
}

// Frees everything under a node (a map that's no longer shown).
const SHARED = new Set();
export const keep = (thing) => { SHARED.add(thing); return thing; };     // shared by several things: never freed
export function dispose(root) {
  root.traverse((o) => {
    if (o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose();
    for (const m of [o.material].flat()) {
      if (!m || SHARED.has(m)) continue;
      for (const k of ["map", "emissiveMap", "alphaMap", "roughnessMap", "normalMap"]) if (m[k] && m[k] !== glowTex && !SHARED.has(m[k])) m[k].dispose();
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
  });
}
