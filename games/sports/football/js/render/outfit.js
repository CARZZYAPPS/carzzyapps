// What a side wears: materials, and body shapes in each player's colors (kept so players who
// share them share one mesh). Teams use TeamLook (players.js); officials and coaches use this as is.
import * as THREE from "three";
import { jerseyGeometry, gearGeometry, PARTS } from "./body.js";
import { buildFace } from "./face.js";
import { recolor, shareAttributes } from "./mesh.js";
import { jerseyTexture } from "./textures.js";
import { BODY_KEYS } from "../engine/looks.js";

// The shapes themselves, by build. The same for every team, so they're only made once.
const shapes = new Map();
function shape(kind, girth, pads, detail, bands = false, towel = false) {
  const k = [kind, girth.toFixed(2), pads, detail, bands, towel].join();
  if (!shapes.has(k)) shapes.set(k, kind === "jersey" ? jerseyGeometry(girth, pads, detail) : gearGeometry(girth, pads, detail, bands, towel));
  return shapes.get(k);
}

const ROUGH = { skin: 0.62, arm: 0.62, pants: 0.5, stripe: 0.5, belt: 0.4, sock: 0.9, sockLow: 0.9, shoe: 0.35, sole: 0.6, glove: 0.5, palm: 0.7, band: 0.9, towel: 0.95 };
function roughnessMap() {
  const data = new Uint8Array(PARTS.length * 4);
  PARTS.forEach((p, i) => data.set([0, Math.round(ROUGH[p] * 255), 0, 255], i * 4)); // green is roughness
  const t = new THREE.DataTexture(data, PARTS.length, 1);
  t.needsUpdate = true;
  return t;
}

export class Outfit {
  // hi: finer heads; texW: how wide the jersey pictures are; detail: under 1 for fewer triangles. jersey: { bg, fg, outline, trim, pattern } (see jerseyTexture)
  constructor({ pads = false, hi = false, env = null, texW = 512, detail = 1, jersey }) {
    this.detail = detail;
    this.texW = texW; this.pads = pads; this.hi = hi; this.env = env; this.jersey = jersey;
    this.mGear = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, roughnessMap: roughnessMap() });
    this.mFace = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58 });
    this.mPlain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, map: jerseyTexture({ ...jersey, W: 256 }) });
    this.shirts = new Map(); this.geos = new Map(); this.shared = new Map(); this.faces = new Map();
  }
  // Heads are kept too, so players can swap in and out without a stutter.
  faceGeo(face, helmet) {
    const k = JSON.stringify([face, helmet], (n, v) => (BODY_KEYS.has(n) ? undefined : v));
    if (!this.faces.has(k)) this.faces.set(k, buildFace(face, helmet, this.hi, true));
    return this.faces.get(k);
  }
  jerseyMat(num, name) {
    const k = `${num}|${name}`;
    if (!this.shirts.has(k)) this.shirts.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, map: jerseyTexture({ ...this.jersey, num, name, W: this.texW }) }));
    return this.shirts.get(k);
  }
  jerseyGeo(girth) {
    const k = "jersey" + girth.toFixed(2);
    if (!this.geos.has(k)) this.geos.set(k, shape("jersey", girth, this.pads, this.detail).clone());
    return this.geos.get(k);
  }
  gearGeo(girth, kit) {
    const bands = kit.band !== kit.arm, towel = !!kit.towel, g = girth.toFixed(2) + bands + towel, k = g + PARTS.map((p) => kit[p]).join();
    if (!this.geos.has(k)) {
      const base = shape("gear", girth, this.pads, this.detail, bands, towel);
      if (!this.shared.has(g)) this.shared.set(g, shareAttributes(base));
      this.geos.set(k, recolor(this.shared.get(g), base, PARTS.map((p) => kit[p])));
    }
    return this.geos.get(k);
  }
  // Frees everything on the graphics card, worn right now or not.
  dispose() {
    const things = [...Object.values(this).flat(), ...this.shirts.values(), ...this.geos.values(), ...this.faces.values()];
    for (const o of things) {
      if (o?.isMaterial) { o.map?.dispose(); o.roughnessMap?.dispose(); o.dispose(); }
      if (o?.isBufferGeometry) o.dispose();
    }
  }
}

// Blurry surroundings for helmets to reflect: sky or stadium lights over grass. One per renderer.
export function makeReflections(renderer, night = false) {
  const scene = new THREE.Scene();
  const g = new THREE.SphereGeometry(10, 24, 16), P = g.attributes.position, col = [];
  const [sky, low, ground] = (night ? ["#0c1220", "#39465e", "#16241a"] : ["#5f9be0", "#e4eef8", "#2f4a2a"]).map((c) => new THREE.Color(c));
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i) / 10, c = y > 0 ? low.clone().lerp(sky, Math.min(1, y * 1.8)) : low.clone().lerp(ground, Math.min(1, -y * 6));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const inside = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  scene.add(new THREE.Mesh(g, inside));
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(night ? 26 : 16, night ? 27 : 15.5, night ? 30 : 14) });
  const box = new THREE.BoxGeometry(2.4, 0.9, 0.3);
  for (const [x, y, z] of night ? [[6, 5, 6], [-6, 5, 6], [6, 5, -6], [-6, 5, -6]] : [[4, 7, 3]]) {
    const m = new THREE.Mesh(box, lamp);
    m.position.set(x, y, z); m.lookAt(0, 0, 0);
    scene.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.02);
  pm.dispose(); g.dispose(); box.dispose(); inside.dispose(); lamp.dispose();
  return rt.texture;
}
