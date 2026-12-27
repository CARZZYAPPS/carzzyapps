// The Zamboni that cleans the ice between periods, and the way it goes: laps along the boards, each one further in.
import * as THREE from "three";
import { RINK } from "../engine/data.js";
import { contrastText } from "../../../football/js/render/textures.js";
import { canvas, texture } from "./textures.js";

const { L, W, R } = RINK, FIRST = 1.75, STEP = 1.95, SPEED = 6.5;
export const SWATH = 2.3;      // how wide it cleans

// Where it is: lap (whole laps done, plus how far around this one).
function spot(lap) {
  const inset = FIRST + lap * STEP, w = W - inset, l = L - inset, r = Math.min(w, Math.max(3, R - inset)), a = w - r, b = l - r, q = Math.PI / 2 * r;
  const len = 4 * (a + b + q);
  let s = (lap % 1) * len + b;       // starts halfway up one side
  // sides and corners in turn: [length, where it starts, which way it runs, the corner's middle]
  for (const [x, z, dx, dz, n] of [[w, -b, 0, 1, 2 * b], [a, l, -1, 0, 2 * a], [-w, b, 0, -1, 2 * b], [-a, -l, 1, 0, 2 * a], [w, -b, 0, 1, 2 * b]]) {
    if (s <= n) return { x: x + dx * s, z: z + dz * s, dx, dz, len };
    s -= n;
    if (s <= q) {        // turning left, from (dx, dz) toward (-dz, dx)
      const t = s / r, ex = x + dx * n, ez = z + dz * n, c = Math.cos(t), v = Math.sin(t);
      return { x: ex + dx * v * r - dz * (1 - c) * r, z: ez + dz * v * r + dx * (1 - c) * r, dx: dx * c - dz * v, dz: dz * c + dx * v, len };
    }
    s -= q;
  }
  return { x: w, z: 0, dx: 0, dz: 1, len };
}
const LAPS = Math.floor((W - FIRST - 3) / STEP);

export class Zamboni {
  constructor(root, team, shadows) {
    const g = this.root = new THREE.Group(); g.visible = false; root.add(g);
    const mat = (color, roughness = 0.45, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const paint = mat(team.primary, 0.3), white = mat("#f3f5f7", 0.35), dark = mat("#3b424b", 0.7), steel = mat("#aeb7bf", 0.3, 0.7), rubber = mat("#0d0e10", 0.95);
    const add = (geo, m, x, y, z, to = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = shadows; to.add(o); return o; };
    const box = (w, h, d, m, x, y, z, to) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, to);
    // seen from the side: a long body, and the snow tank rising to a slope at the front (+z)
    const side = (pts, width, m) => { const e = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), { depth: width - 0.1, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }); e.translate(0, 0, -(width - 0.1) / 2); e.rotateY(-Math.PI / 2); return add(e, m, 0, 0, 0); };
    side([[-1.75, 0.5], [2.1, 0.5], [2.1, 0.95], [-1.75, 0.95]], 1.95, dark);
    side([[-0.25, 0.95], [2.15, 0.85], [2.3, 1.25], [1.75, 2.15], [-0.25, 2.15]], 1.95, paint);
    side([[-1.8, 0.9], [-0.25, 0.9], [-0.25, 1.35], [-1.8, 1.3]], 1.95, paint);
    side([[-0.2, 1.22], [2.24, 1.22], [2.12, 1.42], [-0.2, 1.42]], 1.99, white);
    box(1.8, 0.05, 1.8, steel, 0, 2.2, 0.75);
    // the team's name down both sides
    const c = canvas(512, 160), q = c.getContext("2d"); q.fillStyle = team.primary; q.fillRect(0, 0, 512, 160); q.fillStyle = contrastText(team.primary); q.font = "900 88px Arial, sans-serif"; q.textAlign = "center"; q.textBaseline = "middle"; q.fillText(team.name.toUpperCase(), 256, 84, 480);
    const sign = new THREE.MeshStandardMaterial({ map: texture(c, 4), roughness: 0.4 });
    for (const s of [1, -1]) { const p = add(new THREE.PlaneGeometry(1.85, 0.56), sign, s * 1.003, 1.78, 0.72); p.rotation.y = s * Math.PI / 2; p.castShadow = false; }
    // wheels
    this.wheels = [];
    const tire = new THREE.CylinderGeometry(0.44, 0.44, 0.3, 20).rotateZ(Math.PI / 2), hub = new THREE.CylinderGeometry(0.2, 0.2, 0.32, 10).rotateZ(Math.PI / 2);
    for (const z of [1.35, -1.05]) for (const s of [1, -1]) { const w = new THREE.Group(); w.position.set(s * 0.88, 0.44, z); g.add(w); add(tire, rubber, 0, 0, 0, w); add(hub, steel, 0, 0, 0, w); this.wheels.push(w); if (z > 0) w.rotation.order = "YXZ"; }
    // the sled behind that shaves the ice, washes it and lays down water, with its cloth
    box(SWATH, 0.34, 0.75, steel, 0, 0.28, -2.15); box(SWATH - 0.2, 0.12, 0.9, paint, 0, 0.5, -2.1); box(SWATH, 0.05, 0.5, mat("#4d5a66", 0.9), 0, 0.035, -2.7);
    for (const s of [1, -1]) box(0.1, 0.12, 0.8, dark, s * 0.6, 0.72, -1.85).rotation.x = -0.5;
    // seat, wheel and driver
    box(0.7, 0.12, 0.6, dark, 0, 1.4, -1.3); box(0.7, 0.6, 0.12, dark, 0, 1.7, -1.62);
    const ring = add(new THREE.TorusGeometry(0.21, 0.025, 8, 22), dark, 0, 1.86, -0.62); ring.rotation.x = -0.9;
    const d = this.driver = new THREE.Group(); d.position.set(0, 1.46, -1.3); g.add(d);
    const coat = mat("#22303f", 0.9), skin = mat("#c68b64", 0.7);
    const torso = add(new THREE.CapsuleGeometry(0.21, 0.34, 4, 12), coat, 0, 0.38, 0, d); torso.scale.z = 0.8;
    this.head = new THREE.Group(); this.head.position.set(0, 0.84, 0.03); d.add(this.head);
    add(new THREE.SphereGeometry(0.13, 16, 12), skin, 0, 0, 0, this.head); add(new THREE.SphereGeometry(0.142, 16, 8, 0, 6.3, 0, 1.45), paint, 0, 0.02, -0.005, this.head); box(0.19, 0.02, 0.16, paint, 0, 0.045, 0.16, this.head);
    const limb = (a, b, r, m) => { const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), o = add(new THREE.CapsuleGeometry(r, v.length(), 3, 8), m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, d); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); };
    for (const s of [1, -1]) { limb([s * 0.24, 0.56, 0], [s * 0.29, 0.33, 0.25], 0.065, coat); limb([s * 0.29, 0.33, 0.25], [s * 0.17, 0.44, 0.62], 0.055, coat); limb([s * 0.12, 0.08, 0.05], [s * 0.15, 0.1, 0.46], 0.085, dark); limb([s * 0.15, 0.1, 0.46], [s * 0.15, -0.3, 0.6], 0.07, dark); }
    // lights
    const lamp = new THREE.MeshBasicMaterial({ color: "#fff6d8" }), amber = this.amber = new THREE.MeshBasicMaterial({ color: "#ffae2b" });
    for (const s of [1, -1]) add(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 14).rotateX(Math.PI / 2), lamp, s * 0.68, 1.08, 2.28).castShadow = false;
    add(new THREE.CylinderGeometry(0.08, 0.1, 0.15, 12), amber, 0.75, 2.3, 0);
    this.on = false;
  }
  start() { this.on = true; this.lap = 0; this.time = 0; this.back = null; this.place(); }
  stop() { this.on = false; this.root.visible = false; }
  place() { const p = this.at = spot(this.lap); this.root.position.set(p.x, 0, p.z); this.root.rotation.y = Math.atan2(p.dx, p.dz); this.root.visible = true; return p; }
  // Drives on, cleaning the ice behind it.
  update(dt, wear) {
    if (!this.on || !dt) return;
    this.time += dt;
    const was = this.root.rotation.y, go = SPEED * Math.min(1, 0.4 + this.time * 0.4);
    this.lap += go * dt / this.at.len; if (this.lap >= LAPS) { this.lap = 0; this.back = null; }
    const p = this.place(), x = p.x - p.dx * 2.2, z = p.z - p.dz * 2.2;
    if (this.back) wear.resurface(this.back.x - p.dx * 0.12, this.back.z - p.dz * 0.12, x, z, SWATH);
    this.back = { x, z };
    const turn = Math.atan2(Math.sin(this.root.rotation.y - was), Math.cos(this.root.rotation.y - was)) / dt;
    this.wheels.forEach((w, i) => { w.rotation.x += go * dt / 0.44; if (i < 2) w.rotation.y = Math.max(-0.5, Math.min(0.5, turn * 0.5)); });
    this.head.rotation.y = Math.sin(this.time * 0.7) * 0.35 + turn * 0.4;
    this.root.position.y = Math.sin(this.time * 31) * 0.004;
    this.amber.color.set(this.time * 1.6 % 1 < 0.5 ? "#ffc24a" : "#7a4a08");
  }
}
