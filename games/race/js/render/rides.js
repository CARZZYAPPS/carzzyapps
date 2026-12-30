// The rides on a trip: a plane, rocket or spaceship waits at the end of a stretch, takes everyone in, flies off with them and lets
// them out over the next place. The race itself (engine/race.js) says who's aboard, when it leaves (leg.off counts from then) and
// when each car is let out; everything seen in between is here: the shots, the smoke, the lights and the cars inside.
import * as THREE from "three";
import { clamp, lerp, smooth } from "../engine/util.js";
import { makeCraft } from "./craft.js";

const V = () => new THREE.Vector3(), out = (k) => 1 - (1 - clamp(k, 0, 1)) ** 3;
// When things happen, in seconds after everyone's aboard: the door shuts, the engines light, the wheels (or feet) leave the ground.
export const MOMENTS = {
  plane: { shut: 1.7, light: 1.9, up: 5.1 },
  rocket: { shut: 1.8, light: 3.9, up: 5.2, split: 9.9 },
  ship: { shut: 1.6, light: 1.8, up: 2.7 },
};
const OPEN = 2.3;        // the door opens this long before the first one's let out
const DROP = 0.95;       // from when you start to roll until you're out

// How hard the engines work, 0 to 1 (for the sound and the shaking).
export function thrust(leg) {
  if (leg.off == null) return 0.12;
  const t = leg.off, M = MOMENTS[leg.kind], Q = leg.ride;
  if (t > Q.cut) return 0.42;
  return clamp(0.15 + 0.85 * smooth(M.light - 0.1, M.light + (leg.kind === "plane" ? 1.6 : 0.7), t), 0, 1);
}

export class Rides {
  constructor(renderer, race) {
    this.R = renderer; this.race = race;
    this.list = race.legs.filter((l) => l.ride).map((leg) => {
      const T = leg.track, p = T.point(leg.to, 0), next = race.legs[leg.i + 1], q = next.track.point(next.from, 0);
      const go = makeCraft(leg.kind), come = makeCraft(leg.kind === "plane" ? "plane" : "ship"), frame = (q) => ({ p: new THREE.Vector3(q.x, q.y, q.z), f: new THREE.Vector3(Math.sin(q.yaw), 0, Math.cos(q.yaw)), r: new THREE.Vector3(-Math.cos(q.yaw), 0, Math.sin(q.yaw)), yaw: q.yaw });
      go.node.position.set(p.x, p.y, p.z); go.node.rotation.set(0, p.yaw, 0, "YXZ"); come.node.rotation.set(0, q.yaw, 0, "YXZ"); come.node.visible = false;
      return { leg, next, go, come, at: frame(p), to: frame(q) };
    });
    this.v = V(); this.eye = V(); this.look = V(); this.fade = 0; this.puff = 0;
    // one lamp for it all: in the hold, and under the engines when they light
    this.lamp = new THREE.PointLight("#ffd9a8", 0, 60, 1.4);
  }
  // What stands in each place.
  fill(world, at) { for (const o of this.list) { if (o.leg.at === at) world.root.add(o.go.node); if (o.next.at === at) world.root.add(o.come.node); } }
  clear() { this.sky(0); for (const o of this.list) for (const c of [o.go, o.come]) c.node.removeFromParent(); this.lamp.dispose(); }
  get nodes() { return this.list.flatMap((o) => [o.go.node, o.come.node]); }
  of(c) { return this.list.find((o) => o.leg.i === c.leg); }
  // Which place to show.
  place() { const m = this.race.me, l = this.race.legs[m.leg]; return m.ride && (l.off ?? 0) >= l.ride.cut ? this.race.legs[m.leg + 1].at : l.at; }

  // Moves every ride to where it is now. Before anything else is drawn.
  move() {
    for (const o of this.list) {
      const t = o.leg.off, Q = o.leg.ride, kind = o.leg.kind, M = MOMENTS[kind], n = o.go.node, { p, f } = o.at;
      n.visible = t == null || t < Q.cut + 1;
      if (t == null) { o.go.door(0); o.go.fire(0); }
      else if (n.visible) {
        const k = Math.max(0, t - M.light), u = Math.max(0, t - M.up);
        let fwd = 0, up = 0, tip = 0;
        if (kind === "plane") { fwd = 4.6 * k * k; up = 5.6 * u * u; tip = -0.24 * smooth(-0.5, 0.7, t - M.up); if (t > 6.9) up += 170; }
        else if (kind === "rocket") { up = 8.5 * u * u; if (t > 9.1) up += 700; }
        else { up = 3.2 * smooth(0, 1, k) + 2.6 * u * u; fwd = 5.5 * u * u; tip = -0.42 * smooth(0.1, 1.5, u); if (t > 5.1) up += 260; }
        n.position.copy(p).addScaledVector(f, fwd).y += up; n.rotation.x = tip; n.rotation.z = kind === "ship" ? Math.sin(t * 2.2) * 0.02 : 0;
        o.fwd = fwd; o.up = up;
        o.go.door(smooth(0.25, M.shut, t)); o.go.fire(kind === "plane" ? 0 : smooth(M.light, M.light + 0.7, t)); o.go.split((M.split ? t - M.split : -1));
      }
      const c = o.come, left = (t ?? 0) - Q.time, gone = (t ?? 0) - (o.leg.last ?? 1e9);
      c.node.visible = t != null && t >= Q.cut && gone < 7;
      if (!c.node.visible) continue;
      const g = o.to, s = clamp(left, -99, o.leg.last - Q.time);
      if (s <= 0) c.node.position.copy(g.p).addScaledVector(g.f, s * Q.speed).y += Q.drop + (kind === "ship" ? 62 * Math.max(0, -s - 2) : 0); else { const q = this.race.over(o.leg, s); c.node.position.set(q.x, q.y, q.z); }
      if (gone > 0) c.node.position.addScaledVector(g.f, gone * (Q.speed + 18) + 9 * gone * gone).y += 5 * gone * gone + 2 * gone;
      c.node.position.addScaledVector(g.f, 19).y -= c.deck;
      c.node.rotation.x = kind === "ship" && s < 0 ? 0.75 * smooth(-1.9, -2.7, s) : gone > 0 ? -Math.min(0.32, gone * 0.2) : 0; c.node.rotation.z = Math.sin(this.R.time * 1.1) * 0.025;
      c.door(lerp(1, 0.12, smooth(-OPEN, -OPEN + 1.3, left))); c.fire(kind === "plane" ? 0 : 0.8);
    }
  }

  // Where a car is that's aboard. Returns false when it can't be seen from here.
  seat(M, c, at) {
    const o = this.of(c);
    if (!o) return false;
    const t = o.leg.off ?? 0, Q = o.leg.ride, there = t >= Q.cut;
    if ((there ? o.next.at : o.leg.at) !== at) return false;
    const R = c.ride, S = R.slot, x = (S % 2 ? -1 : 1) * 2.5, z = o.leg.ride.rows[Math.min(2, S >> 1)], k = R.late ? 1 : out(R.in / 1.15), row = there && o.leg.kind === "rocket" ? [15.6, 9.5, 3.4][Math.min(2, S >> 1)] : z, roll = there ? smooth(R.out - DROP, R.out, t) ** 1.4 : 0;
    this.carry(M, (there ? o.come : o.go).node, lerp(lerp(-R.d, x, smooth(0.15, 0.95, k)), x, there ? 1 : 0), (there ? o.come : o.go).deck, there ? lerp(row, -19, roll) : lerp(0, z, k));
    return true;
  }
  carry(M, node, x, y, z) {
    node.updateMatrixWorld(); this.v.set(x, y, z).applyMatrix4(node.matrixWorld);
    M.root.position.copy(this.v); M.root.quaternion.copy(node.quaternion);
    M.x = this.v.x; M.y = this.v.y; M.z = this.v.z; M.yaw = node.rotation.y; M.pitch = M.roll = 0;
  }

  // The camera and everything around it while you're aboard. M: your car's model.
  draw(M, dt, cam) {
    const m = this.race.me, o = this.of(m), Q = o.leg.ride, R = m.ride, t = o.leg.off ?? 0, kind = o.leg.kind, K = MOMENTS[kind], { p, f, r } = o.at, L = this.lamp, time = this.R.time;
    const from = (base, a, b, y) => this.eye.copy(base).addScaledVector(f, a).addScaledVector(r, b).setY(base.y + y), to = (base, a, b, y) => this.look.copy(base).addScaledVector(f, a).addScaledVector(r, b).setY(base.y + y);
    // a place inside the ride, seen from its front looking back at the door
    const hold = (craft, n, push) => { const front = Math.max(...Q.rows) + (craft.kind === "plane" ? 7 : 6), side = R.slot % 2 ? 1 : -1; n.updateMatrixWorld(); this.eye.set(side * (3.9 - push * 0.5), craft.deck + 3.5 - push * 0.5, front - push * 2).applyMatrix4(n.matrixWorld); this.look.set(side * -0.9, craft.deck + 0.7, -3).applyMatrix4(n.matrixWorld); };
    const n = o.go.node, N = n.position;
    let fov = 55, shake = 0, dark = 0;
    L.intensity = 0;
    this.fade = Math.max(0, 1 - Math.abs(t - Q.cut) / 0.4);
    if (o.leg.off == null || t < K.shut + 0.2) {
      if (R.in < 0.95 && !R.late) { from(p, -31 + R.in * 5, 9, 4.6); to(p, 2, 0, kind === "rocket" ? 9 : 5.4); }
      else {
        hold(o.go, n, clamp((R.in - 0.95) / 9, 0, 1)); fov = 68;
        // white while it waits, turning red when the door shuts
        const red = o.leg.off != null, beat = red ? 0.35 + 0.65 * Math.max(0, Math.sin(time * 11)) : 1;
        L.color.set(red ? "#ff2a14" : "#ffe2b8"); L.intensity = (red ? 44 : 22) * beat; L.distance = 40; this.lampAt(n, 0, o.go.deck + 6.6, 7);
        shake = red ? 0.32 : 0.1;
      }
    } else if (t < Q.cut) {
      const fire = smooth(K.light, K.light + 0.6, t);
      if (kind === "plane") {
        if (t < 3.7) { from(p, 41, -30, 1.6); to(N, 14, -6, 8); shake = 0.3; }                                 // by the engines as they spin up
        else if (t < 5.5) { from(N, 34 - (t - 3.7) * 9, 21, 1.9 - o.up); to(N, 12, 0, 6); fov = 62; shake = 0.55; if (this.eye.y < p.y + 1.4) this.eye.y = p.y + 1.4; }   // racing along beside it
        else if (t < 6.9) { from(p, 118, 13, 2.2); to(N, 4, 0, 6); fov = 70; shake = 0.75; }                    // right over your head
        else { const k = t - 6.9; from(N, 46 - k * 9, 44, 5 + k * 5); to(N, 4, 0, 6); fov = 52; shake = 0.2; }   // up through the clouds
        if (dt) { if (t < 6.9) this.dust(p, N, f, r, dt, t); else this.clouds(N, f, r, dt); }
      } else if (kind === "rocket") {
        const jump = t > 9.1;
        if (t < 3.7) { const k = (t - 2) / 1.7; from(p, -58 + k * 6, 34, 2.6); to(p, 5, 0, lerp(22, 92, smooth(0, 1, k))); fov = 66; }       // all the way up it
        else if (t < 5.3) { from(p, -40, -34, 5); to(N, 6, 0, 9); fov = 62; shake = 0.35 + fire * 0.75; }               // the engines light
        else if (t < 7.3) { from(p, -92, 96, 6); to(N, 5, 0, 46); fov = 64; shake = 1; }                              // it leaves the ground
        else if (!jump) { from(N, -9, 31, 92); to(N, 5, 9, -46); fov = 74; shake = 0.8; }                                // looking back down at the pad
        else { const k = t - 9.1; dark = smooth(-0.1, 1.1, k); from(N, -66 - k * 9, 104 - k * 10, 18 - k * 9); to(N, 5, 0, 52 - k * 4); fov = 58; shake = 0.4; if (t > K.split) shake = 0.9 * Math.max(0.3, 1 - (t - K.split)); }
        if (dt && t > K.light - 0.15) jump ? this.plume(N, dt, t > K.split) : this.smoke(p, f, r, o.up, dt, true);
        L.color.set("#ff9c4a"); L.distance = 95; L.intensity = jump ? 0 : fire * 1500 * (0.8 + Math.random() * 0.4); L.position.copy(N).addScaledVector(f, 7).y += jump ? 0 : Math.max(-o.up + 5, -12);
      } else {
        if (t < 3.6) { from(p, 33, 24, 2.4); to(N, 4, 0, 6); fov = 60; shake = 0.35; }
        else if (t < 5.1) { from(p, -24, -20, 3); to(N, 4, 0, 5); fov = 64; shake = 0.6; }
        else { const k = t - 5.1; from(N, -38 + k * 7, 21 - k * 5, 9 - k * 2); to(N, 26, 0, 7); fov = lerp(58, 84, smooth(0.8, 2.2, k)); shake = 0.25 + 0.4 * smooth(0.8, 2.2, k); if (dt) this.streaks(N, f, r, dt, k); }
        if (dt && t < 5.1) this.smoke(p, f, r, o.up, dt, false);
      }
    } else {
      const left = t - Q.time, g = o.to, C = o.come.node, P = C.position, mine = t - R.out;
      if (left < -OPEN + 0.3) {             // over the new place
        const k = left + 4.2; this.eye.copy(P).addScaledVector(g.f, 40 - k * 10).addScaledVector(g.r, 34 - k * 4).y += 11 - k * 2; this.look.copy(P).addScaledVector(g.f, -4).y += 4; fov = 60; shake = 0.25;
        if (kind === "ship" && dt) { this.heat(C, g, dt, 1 - smooth(-3.4, -2.2, left)); shake = 0.8 * (1 - smooth(-3.6, -2.3, left)) + 0.2; }
      } else if (mine < -DROP) {            // the door's open: one by one the others are gone
        const go = o.come, side = R.slot % 2 ? 1 : -1, z = 6 + (kind === "plane" ? 17 : 15.6);
        C.updateMatrixWorld(); this.eye.set(side * 3.9, go.deck + 3.5, z).applyMatrix4(C.matrixWorld); this.look.set(side * -0.6, go.deck + 0.5, -8).applyMatrix4(C.matrixWorld); fov = 68; shake = 0.4;
        L.color.set(left < -0.1 ? "#ff2a14" : "#37ff6a"); L.intensity = 70 * (left < -0.1 ? 0.3 + 0.7 * Math.max(0, Math.sin(time * 11)) : 1); L.distance = 40; this.lampAt(C, 0, go.deck + 6.4, 8);
      } else {                              // your turn: seen from outside, and on until it's the view from behind the car
        const k = smooth(-DROP * 0.72, 0, mine);
        this.eye.copy(P).addScaledVector(g.f, -45).addScaledVector(g.r, 7).y += 8.5; this.look.copy(P).addScaledVector(g.f, -8).y += 3.5;
        this.v.set(M.x, M.y, M.z).addScaledVector(g.f, -7.2).y += 3.3; this.eye.lerp(this.v, k); this.v.set(M.x, M.y, M.z).addScaledVector(g.f, 7).y += 0.4; this.look.lerp(this.v, k);
        fov = lerp(58, 66, k); shake = 0.3;
      }
    }
    this.sky(dark);
    if (cam.aspect < 1) fov = Math.min(92, fov + 20);
    this.R.shake = Math.max(shake, this.R.shake - dt * 2.6);
    const q = Math.min(1, this.R.shake) ** 2 * 0.42 + 0.02, w = time * 47;
    cam.position.set(this.eye.x + (Math.sin(w) + Math.sin(w * 0.37 + 2)) * q * 0.6, this.eye.y + Math.sin(w * 1.3) * q, this.eye.z + Math.cos(w * 0.9) * q * 0.8); cam.lookAt(this.look);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
  lampAt(node, x, y, z) { this.lamp.position.set(x, y, z).applyMatrix4(node.matrixWorld); }
  // Nobody's looking at a ride: lamp out, sky as it was.
  rest() { this.lamp.intensity = 0; this.sky(0); }

  // The sky goes black on the way up.
  sky(k) {
    const S = this.dimmed;
    if (k <= 0 && !S) return;
    const w = this.R.world;
    if (S && (S.w !== w || k <= 0)) { for (const [u, v] of S.was) if (v.isColor) S.w.sky.material.uniforms[u].value.copy(v); else S.w.sky.material.uniforms[u].value = v; this.dimmed = null; if (k <= 0) return; }
    const U = w.sky.material.uniforms, D = (this.dimmed ||= { w, was: ["top", "mid", "low", "haze", "stars", "clouds"].map((u) => [u, U[u].value.isColor ? U[u].value.clone() : U[u].value]) });
    const night = (this.night ||= { top: new THREE.Color("#010208"), mid: new THREE.Color("#0a1c46"), low: new THREE.Color("#3f7fd0"), haze: new THREE.Color("#0a1c46") });
    for (const [u, v] of D.was) U[u].value = v.isColor ? U[u].value.copy(v).lerp(night[u], k) : lerp(v, u === "stars" ? 1.6 : 0, k);
  }

  // ---------- Smoke, clouds and fire ----------
  // fn runs `rate` times a second.
  often(rate, dt, fn) { this.puff = Math.min(24, this.puff + rate * (this.R.high ? 1 : 0.5) * dt); while (this.puff >= 1) { this.puff--; fn(); } }
  smoke(p, f, r, up, dt, big) {
    const R = () => Math.random() - 0.5, low = up < (big ? 60 : 24);
    this.often(big ? 260 : 110, dt, () => {
      const a = Math.random() * 6.28, v = (big ? 38 : 13) * (0.5 + Math.random()), hot = Math.random() < (big ? 0.2 : 0);
      this.R.smoke.add({ x: p.x + f.x * 7 + R() * 14, y: p.y + (low ? 1.5 : up - 10), z: p.z + f.z * 7 + R() * 14, vx: Math.cos(a) * v, vy: big ? 2 + Math.random() * 6 : 1, vz: Math.sin(a) * v, size: hot ? 8 : big ? 14 : 4, grow: big ? 15 : 4, drag: 0.8, life: hot ? 0.7 : big ? 2.7 : 1.2, alpha: big ? 1 : 0.3, color: hot ? "#ff9a4a" : big ? (Math.random() < 0.5 ? "#efece6" : "#d9d4cc") : "#a5a29c" });
    });
  }
  // What the boosters leave behind when they let go.
  plume(N, dt, split) { this.often(split ? 90 : 40, dt, () => { const s = Math.random() < 0.5 ? 1 : -1; this.R.smoke.add({ x: N.x + (Math.random() - 0.5) * 16 + s * (split ? 15 : 0), y: N.y + (split ? 20 + Math.random() * 30 : -26), z: N.z + (Math.random() - 0.5) * 16, vx: s * (split ? 16 : 3), vy: split ? -30 : -70, vz: (Math.random() - 0.5) * 12, size: 4, grow: 9, drag: 0.4, life: 1.3, alpha: 0.4, color: "#cdd6e6" }); }); }
  dust(p, N, f, r, dt, t) {
    this.often(70, dt, () => { const s = Math.random() < 0.5 ? 1 : -1, x = s * (10 + Math.random() * 14), a = 2 - Math.random() * 8, y = Math.max(p.y + 0.8, N.y + 1); if (N.y > p.y + 14) return; this.R.smoke.add({ x: N.x + f.x * a + r.x * x, y, z: N.z + f.z * a + r.z * x, vx: -f.x * 32 + r.x * s * 5, vy: 1 + Math.random() * 2, vz: -f.z * 32 + r.z * s * 5, size: 2.5, grow: 6, drag: 0.7, life: 1.1, alpha: 0.26, color: "#cfcabf" }); });
  }
  clouds(N, f, r, dt) { this.often(46, dt, () => { const a = 70 + Math.random() * 60, x = (Math.random() - 0.5) * 120, y = (Math.random() - 0.5) * 44; this.R.smoke.add({ x: N.x + f.x * a + r.x * x, y: N.y + y, z: N.z + f.z * a + r.z * x, vx: -f.x * 75, vz: -f.z * 75, vy: 0, size: 22, grow: 5, drag: 0, life: 2, alpha: 0.5, color: Math.random() < 0.5 ? "#ffffff" : "#e8f0f8" }); }); }
  streaks(N, f, r, dt, k) { this.often(30 + 120 * k, dt, () => { const a = 60 + Math.random() * 60, w = Math.random() * 6.28, d = 14 + Math.random() * 40; this.R.smoke.add({ x: N.x + f.x * a + r.x * Math.cos(w) * d, y: N.y + Math.sin(w) * d + 8, z: N.z + f.z * a + r.z * Math.cos(w) * d, vx: -f.x * (90 + 80 * k), vz: -f.z * (90 + 80 * k), vy: 0, size: 0.55, drag: 0, life: 1.1, alpha: 0.9, color: Math.random() < 0.6 ? "#dfeaff" : "#8fb8ff" }); }); }
  // Coming in through the air.
  heat(node, g, dt, k) {
    if (k < 0.05) return;
    node.updateMatrixWorld();
    this.often(260 * k, dt, () => { const w = Math.random() * 6.28, d = 1 + Math.random() * 5; this.v.set(Math.cos(w) * d, 5 + Math.sin(w) * d, 37 - d * 1.6).applyMatrix4(node.matrixWorld); this.R.smoke.add({ x: this.v.x, y: this.v.y, z: this.v.z, vx: g.f.x * 24 + g.r.x * Math.cos(w) * 7, vy: -34 + Math.sin(w) * 5, vz: g.f.z * 24 + g.r.z * Math.cos(w) * 7, size: 4, grow: 6, drag: 0.4, life: 0.55, alpha: 0.85 * k, color: Math.random() < 0.6 ? "#ff7a2a" : "#ffd08a" }); });
  }
}
