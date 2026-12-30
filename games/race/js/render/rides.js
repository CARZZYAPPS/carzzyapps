// The rides on a trip: a plane, rocket or spaceship waits at the end of a stretch, carries you off and lets you out over the next
// place. The race itself (engine/race.js) only counts the time; everything seen in between is here.
import * as THREE from "three";
import { RIDES } from "../engine/data.js";
import { clamp, lerp, smooth } from "../engine/util.js";
import { makeCraft } from "./craft.js";

const HOLD = 7;           // where a car stands inside
const V = () => new THREE.Vector3();

export class Rides {
  constructor(renderer, race) {
    this.R = renderer; this.race = race; this.legs = race.legs.filter((l) => l.ride);
    this.list = this.legs.map((leg) => {
      const T = leg.track, p = T.point(leg.to, 0), i = race.legs.indexOf(leg), next = race.legs[i + 1], out = next.track.point(next.from, 0);
      const go = makeCraft(leg.kind), come = makeCraft(leg.kind === "plane" ? "plane" : "ship"), frame = (q) => ({ p: new THREE.Vector3(q.x, q.y, q.z), f: new THREE.Vector3(Math.sin(q.yaw), 0, Math.cos(q.yaw)), r: new THREE.Vector3(-Math.cos(q.yaw), 0, Math.sin(q.yaw)), yaw: q.yaw });
      go.node.position.set(p.x, p.y, p.z); go.node.rotation.set(0, p.yaw, 0, "YXZ"); come.node.rotation.set(0, out.yaw, 0, "YXZ"); come.node.visible = false;
      return { leg, next, go, come, at: frame(p), to: frame(out), gone: null };
    });
    this.v = V(); this.eye = V(); this.look = V(); this.fade = 0;
  }
  // What stands in each place.
  fill(world, at) { for (const o of this.list) { if (o.leg.at === at) world.root.add(o.go.node); if (o.next.at === at) world.root.add(o.come.node); } }
  clear() { for (const o of this.list) for (const c of [o.go, o.come]) c.node.removeFromParent(); }
  get nodes() { return this.list.flatMap((o) => [o.go.node, o.come.node]); }
  mine() { const m = this.race.me; return this.list.find((o) => o.leg === this.race.legs[m.leg]); }
  // Which place to show.
  place() { const m = this.race.me, l = this.race.legs[m.leg]; return m.ride && m.ride.t >= l.ride.cut ? this.race.legs[m.leg + 1].at : l.at; }

  // The one that brought you flies off after letting you out.
  after(dt) {
    for (const o of this.list) if (o.gone != null) { o.gone += dt; this.fly(o, o.gone, 0); if (o.gone > 6) { o.gone = null; o.come.node.visible = false; } }
  }
  // t: seconds before (below 0) or after you're let out.
  fly(o, t, d) {
    const c = o.come, f = t < 0 ? t * o.leg.ride.speed : t * (o.leg.ride.speed + 24) + 9 * t * t;
    c.node.visible = true;
    c.node.position.copy(o.to.p).addScaledVector(o.to.f, f + 19).y += o.leg.ride.drop - c.deck + (t > 0 ? 5 * t * t + 3 * t : 0);
    c.node.rotation.x = t > 0 ? -Math.min(0.3, t * 0.2) : 0;
    c.door(0.12); c.fire(o.leg.kind === "plane" ? 0 : 0.8);
  }

  // Draws your ride. M: your car's model. Moves it and the camera, and says how far the picture is faded out.
  draw(M, dt, cam) {
    const m = this.race.me, o = this.mine(), Q = o.leg.ride, t = m.ride.t, kind = o.leg.kind, { p, f, r, yaw } = o.at, d = m.ride.d;
    this.fade = Math.max(0, 1 - Math.abs(t - Q.cut) / 0.45);
    this.space = kind !== "plane";
    let fov = 55;
    if (t < Q.cut) {
      const n = o.go.node, wait = { plane: 0.9, rocket: 1.7, ship: 0.9 }[kind], k = Math.max(0, t - wait);
      const fwd = { plane: 7.5, rocket: 0, ship: 7 }[kind] * k * k, up = kind === "plane" ? 5 * Math.max(0, k - 1.1) ** 2 : (kind === "rocket" ? 6.5 : 5) * k * k;
      n.position.copy(p).addScaledVector(f, fwd); n.position.y += up;
      n.rotation.x = kind === "plane" ? -0.2 * smooth(0.8, 1.9, k) : kind === "ship" ? -0.35 * smooth(0.2, 1.6, k) : 0;
      o.go.door(smooth(0.35, 1.05, t)); o.go.fire(kind === "plane" ? 0 : smooth(wait - 0.6, wait + 0.2, t));
      this.carry(M, n, -d, o.go.deck, Math.min(HOLD, t * 26));
      if (t < 1.05) { this.eye.copy(p).addScaledVector(f, -31 + t * 3).addScaledVector(r, 9).y += 4.6; this.look.copy(p).addScaledVector(f, 2).y += kind === "rocket" ? 9 : 5.4; }
      else if (kind === "plane") { this.eye.copy(p).addScaledVector(f, 48 + fwd * 0.55).addScaledVector(r, 40).y += 3.4; this.look.copy(n.position).addScaledVector(f, 7).y += 6; }
      else if (kind === "rocket") { this.eye.copy(p).addScaledVector(f, -88).addScaledVector(r, 92).y += 6; this.look.copy(n.position).y += 48; fov = 62; }
      else { this.eye.copy(p).addScaledVector(f, 52).addScaledVector(r, 34).y += 4; this.look.copy(n.position).addScaledVector(f, 5).y += 6; }
      if (kind !== "plane" && t > wait - 0.5 && dt) this.smoke(p, f, up, kind);
      if (t > wait - 0.4) this.R.shake = Math.max(this.R.shake, kind === "rocket" ? 0.75 : 0.25);
    } else {
      const left = t - Q.time, g = o.to, roll = smooth(-0.75, 0, left);
      this.fly(o, left, d);
      this.carry(M, o.come.node, -d * 0.9, o.come.deck, lerp(HOLD, -19, roll));
      const n = o.come.node.position;
      this.eye.copy(n).addScaledVector(g.f, -44 + (left + 2.4) * 5).addScaledVector(g.r, 27).y += 9; this.look.copy(n).addScaledVector(g.f, -3).y += 4;
      // from there to behind the car
      const k = smooth(-1.05, 0, left); this.v.set(M.x, M.y, M.z).addScaledVector(g.f, -7.2).y += 3.3; this.eye.lerp(this.v, k); this.v.set(M.x, M.y, M.z).addScaledVector(g.f, 7).y += 0.4; this.look.lerp(this.v, k);
      fov = lerp(fov, 66, k);
      o.gone = 0;
    }
    if (cam.aspect < 1) fov = Math.min(88, fov + 20);
    const q = this.R.shake ** 2 * 0.5, w = this.R.time * 47;
    this.R.shake = Math.max(0, this.R.shake - dt * 2.6);
    cam.position.set(this.eye.x + Math.sin(w) * q, this.eye.y + Math.sin(w * 1.3) * q, this.eye.z + Math.cos(w * 0.9) * q); cam.lookAt(this.look);
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
  // Puts the car inside.
  carry(M, node, x, y, z) {
    node.updateMatrixWorld(); this.v.set(x, y, z).applyMatrix4(node.matrixWorld);
    M.root.position.copy(this.v); M.root.quaternion.copy(node.quaternion);
    M.x = this.v.x; M.y = this.v.y; M.z = this.v.z; M.yaw = node.rotation.y; M.pitch = M.roll = 0;
  }
  smoke(p, f, up, kind) {
    const big = kind === "rocket", r = () => Math.random() - 0.5;
    for (let i = 0; i < (big ? 9 : 3); i++) {
      const a = Math.random() * 6.28, v = big ? 26 : 13, low = up < (big ? 50 : 22);
      this.R.smoke.add({ x: p.x + f.x * 7 + r() * 14, y: p.y + (low ? 1.5 : up - 6), z: p.z + f.z * 7 + r() * 14, vx: Math.cos(a) * v, vy: big ? 2 + Math.random() * 5 : 1, vz: Math.sin(a) * v, size: big ? 9 : 4, grow: big ? 9 : 4, drag: 0.9, life: big ? 3 : 1.2, alpha: big ? 0.75 : 0.3, color: big ? (i % 4 ? "#efece6" : "#ffc58a") : "#a5a29c" });
    }
  }
}
