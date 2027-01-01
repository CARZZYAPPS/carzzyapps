// The rides on a trip: a plane, rocket or spaceship stands at the end of a stretch, takes in whoever's there while its door is open,
// flies off with them and lets them out over the next place. The race itself (engine/race.js) says who's on which flight and when each
// car is let out (a flight's `off` counts from the first one getting in); everything seen in between is here: the shots, the smoke, the
// lights and the cars inside.
import * as THREE from "three";
import { clamp, lerp, smooth } from "../engine/util.js";
import { texture } from "./build.js";
import { makeCraft } from "./craft.js";

const V = () => new THREE.Vector3(), out = (k) => 1 - (1 - clamp(k, 0, 1)) ** 3;
// When things happen, in seconds on a flight's clock: the door's shut, the engines light, the brakes come off, the wheels (or feet)
// leave the ground, and the picture goes up to where the air is thin.
export const MOMENTS = {
  plane: { shut: 4.9, light: 4.6, roll: 7.2, up: 12.7, high: 18.1 },
  rocket: { shut: 4.9, light: 7.3, up: 9.3, split: 18.4, high: 16.6 },
  ship: { shut: 4.7, light: 4.9, up: 5.8, high: 9 },
};
const SHUTS = 1.3;       // how long the door takes
const OPEN = 2.3;        // it opens this long before the first one's let out
const DROP = 0.95;       // from when you start to roll until you're out

// How hard the engines work, 0 to 1 (for the sound and the shaking).
export function thrust(F) {
  const t = F.off, M = MOMENTS[F.leg.kind];
  if (t > F.leg.ride.cut) return 0.42;
  if (F.leg.kind === "plane") return clamp(0.14 + 0.3 * smooth(M.light, M.light + 2, t) + 0.56 * smooth(M.roll - 0.6, M.roll + 1, t) - 0.35 * smooth(M.high - 0.5, M.high + 0.5, t), 0, 1);
  return clamp(0.15 + 0.85 * smooth(M.light - 0.1, M.light + 0.7, t), 0, 1);
}

// Where a ride is on its way out: how far along, how high, how much its nose is up (below 0) and how far it leans.
function away(kind, t) {
  const M = MOMENTS[kind], k = Math.max(0, t - M.roll || 0), u = Math.max(0, t - M.up), high = t > M.high;
  if (kind === "plane") return { fwd: 3.7 * k * k, up: (2.5 * u * u) / (1 + 0.06 * u) + (high ? 900 : 0), tip: -0.2 * smooth(-1.1, 0.5, t - M.up) + (high ? 0.14 : 0), lean: high ? 0.03 * Math.sin(t) : -0.16 * smooth(2, 4.6, u), gear: smooth(1.6, 3.6, u) };
  if (kind === "rocket") return { fwd: 0.05 * u ** 3, up: 1.3 * u * u + 0.2 * u ** 3 + (high ? 900 : 0), tip: 0.13 * smooth(3, 8, u) + (high ? 0.1 : 0), lean: high ? 0 : Math.sin(t * 9) * 0.0016, gear: 0 };
  return { fwd: 5 * u * u, up: 3.2 * smooth(M.light, M.up + 0.6, t) + 2.4 * u * u + (high ? 400 : 0), tip: -0.42 * smooth(0.3, 2, u), lean: Math.sin(t * 2.2) * 0.02, gear: 0 };
}

export class Rides {
  constructor(renderer, race) {
    this.R = renderer; this.race = race;
    this.list = race.legs.filter((l) => l.ride).map((leg) => {
      const T = leg.track, p = T.point(leg.to, 0), next = race.legs[leg.i + 1], q = next.track.point(next.from, 0);
      const go = makeCraft(leg.kind), come = makeCraft(leg.kind === "plane" ? "plane" : "ship"), frame = (q) => ({ p: new THREE.Vector3(q.x, q.y, q.z), f: new THREE.Vector3(Math.sin(q.yaw), 0, Math.cos(q.yaw)), r: new THREE.Vector3(-Math.cos(q.yaw), 0, Math.sin(q.yaw)), yaw: q.yaw });
      go.node.position.set(p.x, p.y, p.z); go.node.rotation.set(0, p.yaw, 0, "YXZ"); come.node.rotation.set(0, q.yaw, 0, "YXZ"); come.node.visible = false;
      go.door(0); go.fire(0);
      const spare = go.node.clone(); spare.visible = false;       // the next one, for whoever missed it
      return { leg, next, go, come, spare, at: frame(p), to: frame(q) };
    });
    this.v = V(); this.eye = V(); this.look = V(); this.fade = 0; this.puff = 0;
    // one lamp for it all: in the hold, and under the engines when they light
    this.lamp = new THREE.PointLight("#ffd9a8", 0, 60, 1.4);
    // the tops of the clouds, for flying over
    const puff = texture(256, 128, (c, w, h) => { for (let i = 0; i < 34; i++) { const k = Math.random(), x = w * (0.2 + Math.random() * 0.6), y = h * (0.72 - Math.random() * 0.34 * (1 - Math.abs(x / w - 0.5) * 2)), q = h * (0.13 + 0.13 * k), f = c.createRadialGradient(x, y, 0, x, y, q); const v = Math.round(196 + 90 * (1 - y / h)) > 255 ? 254 : Math.round(196 + 90 * (1 - y / h)); f.addColorStop(0, `rgba(${v},${v + 1},255,.75)`); f.addColorStop(1, `rgba(${v},${v + 1},255,0)`); c.fillStyle = f; c.fillRect(x - q, y - q, q * 2, q * 2); } });
    this.deck = new THREE.Group(); this.deck.visible = false;
    if (race.legs.some((l) => l.kind === "plane")) for (let i = 0; i < 90; i++) { const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: i % 3 ? "#ffffff" : "#e4ecf6", transparent: true, depthWrite: false, fog: false })); c.userData.at = [Math.random(), Math.random() - 0.5, Math.random()]; this.deck.add(c); }
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(3000, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#a9bfdb" })); this.deck.add(this.floor);
  }
  // What stands in each place.
  fill(world, at) { for (const o of this.list) { if (o.leg.at === at) world.root.add(o.go.node, o.spare); if (o.next.at === at) world.root.add(o.come.node); } }
  clear() { this.sky(0); for (const o of this.list) for (const n of [o.go.node, o.come.node, o.spare]) n.removeFromParent(); this.lamp.dispose(); this.floor.geometry.dispose(); for (const c of this.deck.children) { c.material.map?.dispose(); c.material.dispose(); } this.deck.removeFromParent(); }
  get nodes() { return this.list.flatMap((o) => [o.go.node, o.come.node, o.spare]); }
  of(c) { return this.list.find((o) => o.leg.i === c.leg); }
  // Which place to show.
  place() { const m = this.race.me, l = this.race.legs[m.leg]; return m.ride && m.ride.flight.off >= l.ride.cut ? this.race.legs[m.leg + 1].at : l.at; }

  // Moves every ride to where it is now. Before anything else is drawn.
  move(dt) {
    const me = this.race.me;
    this.deck.visible = false;
    for (const o of this.list) {
      const Q = o.leg.ride, kind = o.leg.kind, M = MOMENTS[kind], n = o.go.node, { p, f, r } = o.at, mine = me.ride?.flight.leg === o.leg ? me.ride : me.rode?.flight.leg === o.leg ? me.rode : null;
      // the flight to show: yours, or the last one to go
      const F = (o.flight = mine?.flight || o.leg.flights.at(-1)), t = F?.off ?? 0;
      let q = null;
      if (!F || (!mine && t > Q.cut)) { n.position.copy(p); n.rotation.set(0, o.at.yaw, 0, "YXZ"); n.visible = true; o.go.door(0); o.go.fire(0); o.go.split(-1); o.go.gear(0); o.up = 0; o.go.run(0.15, this.R.time, dt); o.flight = null; }
      else if ((n.visible = t < Q.cut + 1)) {
        q = away(kind, t);
        n.position.copy(p).addScaledVector(f, q.fwd).y += q.up; n.rotation.set(q.tip, o.at.yaw, q.lean, "YXZ"); o.up = q.up;
        o.go.door(smooth(M.shut - SHUTS, M.shut, t)); o.go.fire(kind === "plane" ? 0 : smooth(M.light, M.light + 0.7, t) * (1 + 0.25 * smooth(M.high, M.high + 0.5, t))); o.go.split(M.split ? t - M.split : -1); o.go.gear(q.gear); o.go.run(thrust(F), this.R.time, dt);
      }
      // once it's off, another one comes up for those behind
      o.spare.visible = !mine && !!q && t > M.up + (kind === "plane" ? -2 : 3.5);
      if (o.spare.visible) o.spare.position.copy(p).addScaledVector(r, kind === "plane" ? 70 * (1 - out((t - M.up + 2) / 4)) : 0);

      const c = o.come, N = c.node, s = mine ? t - mine.out : -99, gone = Math.max(0, s), g = o.to;
      N.visible = !!mine && t >= Q.cut && gone < 9;
      if (!N.visible) continue;
      N.position.copy(g.p).addScaledVector(g.f, Math.min(s, 0) * Q.speed).y += Q.drop + (kind === "ship" ? 62 * Math.max(0, -s - 2) : kind === "plane" ? 5 * Math.max(0, -s - 3) : 0);
      if (gone > 0) N.position.addScaledVector(g.f, gone * (Q.speed + 14) + 7 * gone * gone).y += 3.5 * gone * gone + 2 * gone;
      N.position.addScaledVector(g.f, 19).y -= c.deck;
      N.rotation.x = kind === "ship" && s < 0 ? 0.75 * smooth(-1.9, -2.7, s) : gone > 0 ? -Math.min(0.28, gone * 0.14) : 0; N.rotation.z = Math.sin(this.R.time * 1.1) * 0.025 - 0.3 * smooth(1.5, 5, gone);
      c.door(1 - 0.88 * smooth(F.aboard[0].out - OPEN, F.aboard[0].out - OPEN + 1.3, t) + 0.88 * smooth(2, 4, gone)); c.fire(kind === "plane" ? 0 : 0.8); c.gear(1); c.run(0.6, this.R.time, dt);
    }
  }

  // Where a car is that's aboard. Returns false when it can't be seen from here.
  seat(M, c, at) {
    const o = this.of(c), R = c.ride, F = R.flight;
    if (!o || o.flight !== F) return false;
    const t = F.off, Q = o.leg.ride, there = t >= Q.cut;
    if ((there ? o.next.at : o.leg.at) !== at) return false;
    // the first ones in stand deepest, and on the other side nearest the door: they're let out first
    const S = R.slot, x = (S % 2 ? -1 : 1) * 2.5, row = Math.min(2, S >> 1), rows = o.leg.kind === "rocket" && there ? [15.6, 9.5, 3.4] : Q.rows, k = out(R.in / 1.15), roll = there ? smooth(R.out - DROP, R.out, t) ** 1.4 : 0;
    this.carry(M, (there ? o.come : o.go).node, there ? x : lerp(-R.d, x, smooth(0.15, 0.95, k)), (there ? o.come : o.go).deck, there ? lerp(rows[2 - row], -19, roll) : lerp(0, rows[row], k));
    return true;
  }
  carry(M, node, x, y, z) {
    node.updateMatrixWorld(); this.v.set(x, y, z).applyMatrix4(node.matrixWorld);
    M.root.position.copy(this.v); M.root.quaternion.copy(node.quaternion);
    M.x = this.v.x; M.y = this.v.y; M.z = this.v.z; M.yaw = node.rotation.y; M.pitch = M.roll = 0;
  }

  // The camera and everything around it while you're aboard. M: your car's model.
  draw(M, dt, cam) {
    const m = this.race.me, o = this.of(m), Q = o.leg.ride, R = m.ride, F = R.flight, t = F.off, kind = o.leg.kind, K = MOMENTS[kind], { p, f, r } = o.at, L = this.lamp, time = this.R.time;
    const from = (base, a, b, y) => this.eye.copy(base).addScaledVector(f, a).addScaledVector(r, b).setY(base.y + y), to = (base, a, b, y) => this.look.copy(base).addScaledVector(f, a).addScaledVector(r, b).setY(base.y + y);
    const within = (node, [a, b, c], [d, e, g]) => { node.updateMatrixWorld(); this.eye.set(a, b, c).applyMatrix4(node.matrixWorld); this.look.set(d, e, g).applyMatrix4(node.matrixWorld); };
    const n = o.go.node, N = n.position, side = R.slot % 2 ? 1 : -1;
    let fov = 55, shake = 0, dark = 0;
    L.intensity = 0;
    this.fade = Math.max(0, 1 - Math.abs(t - Q.cut) / 0.4, kind === "plane" ? 1 - Math.abs(t - K.high) / 0.3 : 0);
    if (t < K.shut + 0.25 || R.in < 1) {
      if (R.in < 0.95) { from(p, -31 + R.in * 5, 9, 4.6); to(p, 2, 0, kind === "rocket" ? 9 : 5.4); }
      else {
        const push = clamp((R.in - 0.95) / 6, 0, 1), front = Math.max(...Q.rows) + (kind === "plane" ? 7 : 6);
        within(n, [side * (3.9 - push * 0.5), o.go.deck + 3.5 - push * 0.5, front - push * 2], [side * -0.9, o.go.deck + 0.7, -3]); fov = 68;
        // white while the door's open, a red light turning as it shuts
        const red = t > K.shut - SHUTS, beat = red ? 0.35 + 0.65 * Math.max(0, Math.sin(time * 11)) : 1;
        L.color.set(red ? "#ff2a14" : "#ffe2b8"); L.intensity = (red ? 44 : 22) * beat; L.distance = 40; this.lampAt(n, 0, o.go.deck + 6.6, 7);
        shake = red ? 0.3 : 0.12;
      }
    } else if (t < Q.cut) {
      const fire = smooth(K.light, K.light + 0.6, t);
      if (kind === "plane") {
        if (t < 6.9) { const k = t - 5.1; from(N, 27 - k * 1.2, 24 - k * 1.6, 6.4); to(N, 9, 12, 9.2); fov = 42; shake = 0.16 + 0.2 * smooth(0, 1.6, k); }        // an engine winding up
        else if (t < 9.6) { from(p, -36, 24, 1.9); to(N, 10, 0, 7); fov = 56; shake = 0.42; }                                                                      // off it goes, past the camera's nose
        else if (t < 12.2) { const k = t - 9.6; from(N, 37 - k * 5, 19, 1.7); to(N, 11, 0, 6); fov = 60; shake = 0.34 + k * 0.1; }                                  // down the runway beside it
        else if (t < 15.1) { from(p, 205, 15, 1.9); to(N, 6, 0, 6); fov = lerp(34, 74, smooth(12.6, 14.7, t)); shake = 0.2 + 0.6 * smooth(13.4, 14.6, t); }          // up, and over your head
        else if (t < K.high) { within(n, [7.6, 9.8, -13], [30, 5.5, 9]); fov = 64; shake = 0.26; }                                                                   // out of the window, along the wing
        else { const k = t - K.high; from(N, 60 - k * 9, 52 - k * 3, 13 - k * 2); to(N, 3, 0, 7); fov = 50; shake = 0.07; this.cruise(N, f, r, k); }                 // over the clouds
        if (dt && t < K.high) { if (t > K.roll - 1.4) this.dust(p, N, f, r, dt, t); if (o.up > 70) this.clouds(N, f, r, dt); }
      } else if (kind === "rocket") {
        const high = t > K.high;
        if (t < 7.1) { const k = (t - 5.1) / 2; from(p, -58 + k * 6, 34, 2.6); to(p, 5, 0, lerp(22, 92, smooth(0, 1, k))); fov = 66; }              // all the way up it
        else if (t < 9.9) { from(p, -40, -34, 5); to(N, 6, 0, 9); fov = 62; shake = 0.3 + fire * 0.75; }                                       // the engines light, and it strains to go
        else if (t < 12.6) { from(p, -104, 108, 5); to(N, 5, 0, 44 - 10 * smooth(9.9, 12.6, t)); fov = 62; shake = 0.95; }                     // slowly off the ground
        else if (t < 14.7) { from(N, -9, 31, 92); to(N, 5, 9, -46); fov = 74; shake = 0.7; }                                                  // looking back down at the pad
        else if (!high) { from(p, -210, -150, 3); to(N, 4, 0, 24); fov = lerp(40, 27, smooth(14.7, 16.5, t)); shake = 0.3; }                   // from far off, on its pillar of smoke
        else { const k = t - K.high; dark = smooth(-0.1, 1, k); from(N, -66 - k * 7, 104 - k * 8, 20 - k * 8); to(N, 5, 0, 52 - k * 3); fov = 58; shake = 0.34; if (t > K.split) shake = 0.9 * Math.max(0.3, 1 - (t - K.split)); }
        if (dt && t > K.light - 0.15) { if (high) this.plume(N, dt, t > K.split); else { this.smoke(p, f, r, 0, dt * (1 - 0.7 * smooth(11, 15, t)), true); if (o.up > 8) this.trail(N, dt); } }
        L.color.set("#ff9c4a"); L.distance = 95; L.intensity = high ? 0 : fire * 1500 * (0.8 + Math.random() * 0.4); L.position.copy(N).addScaledVector(f, 7).y += high ? 0 : Math.max(-o.up + 5, -12);
      } else {
        if (t < 6.9) { from(p, 33, 24, 2.4); to(N, 4, 0, 6); fov = 60; shake = 0.3; }
        else if (t < K.high) { from(p, -24, -20, 3); to(N, 4, 0, 5); fov = 64; shake = 0.55; }
        else { const k = t - K.high; from(N, -38 + k * 5, 21 - k * 3.4, 9 - k * 1.5); to(N, 26, 0, 7); fov = lerp(58, 84, smooth(1.4, 3.4, k)); shake = 0.2 + 0.4 * smooth(1.4, 3.4, k); if (dt) this.streaks(N, f, r, dt, k * 0.7); }
        if (dt && t < K.high) this.smoke(p, f, r, o.up, dt, false);
      }
    } else {
      const first = t - F.aboard[0].out, mine = t - R.out, g = o.to, C = o.come.node, P = C.position;
      if (first < -OPEN + 0.3) {            // over the new place
        const k = first + 6.4; this.eye.copy(P).addScaledVector(g.f, 46 - k * 9).addScaledVector(g.r, 38 - k * 4).y += 12 - k * 2; this.look.copy(P).addScaledVector(g.f, -2).y += 4; fov = 58; shake = 0.15;
        if (kind === "ship" && dt) { const q = mine; this.heat(C, g, dt, 1 - smooth(-3.4, -2.2, q)); shake = 0.8 * (1 - smooth(-3.6, -2.3, q)) + 0.2; }
      } else if (mine < -DROP) {            // the door's open: one by one those before you are gone
        const z = 6 + (kind === "plane" ? 17 : 15.6), deck = o.come.deck;
        within(C, [side * 3.9, deck + 3.5, z], [side * -0.6, deck + 0.5, -8]); fov = 68; shake = 0.4;
        L.color.set(first < -0.1 ? "#ff2a14" : "#37ff6a"); L.intensity = 24 * (first < -0.1 ? 0.3 + 0.7 * Math.max(0, Math.sin(time * 11)) : 1); L.distance = 40; this.lampAt(C, 0, deck + 6.4, 8);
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
    // a hand-held camera: it breathes, and shakes with the engines
    const q = Math.min(1, this.R.shake) ** 2 * 0.42 + 0.02, w = time * 47, e = time * 0.9;
    cam.position.set(this.eye.x + (Math.sin(w) + Math.sin(w * 0.37 + 2)) * q * 0.6, this.eye.y + Math.sin(w * 1.3) * q, this.eye.z + Math.cos(w * 0.9) * q * 0.8);
    const d = cam.position.distanceTo(this.look) * 0.006; this.look.x += Math.sin(e * 1.3) * d; this.look.y += Math.sin(e * 1.7 + 1) * d; cam.lookAt(this.look);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
  // The cloud tops going by underneath.
  cruise(N, f, r, k) {
    this.deck.visible = true;
    this.floor.position.set(N.x, N.y - 100, N.z);
    for (const c of this.deck.children) { if (c === this.floor) continue; const [a, b, h] = c.userData.at, z = ((a + 1 - ((k * 0.11) % 1)) % 1) * 900 - 560, x = b * 1000, y = -46 - h * 34; c.position.set(N.x + f.x * z + r.x * x, N.y + y, N.z + f.z * z + r.z * x); c.scale.set(190 + h * 120, 62 + h * 40, 1); }
  }
  lampAt(node, x, y, z) { this.lamp.position.set(x, y, z).applyMatrix4(node.matrixWorld); }
  // Nobody's looking at a ride: lamp out, sky as it was.
  rest() { this.lamp.intensity = 0; this.deck.visible = false; this.sky(0); }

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
  // The pillar of smoke under a climbing rocket.
  trail(N, dt) { this.often(150, dt, () => { const a = Math.random() * 6.28, d = Math.random() * 9, hot = Math.random() < 0.25; this.R.smoke.add({ x: N.x + Math.cos(a) * d, y: N.y - 16 - Math.random() * 14, z: N.z + 7 + Math.sin(a) * d, vx: Math.cos(a) * 4, vy: -26, vz: Math.sin(a) * 4, size: hot ? 9 : 11, grow: hot ? 2 : 9, drag: 1.1, life: hot ? 0.4 : 3, alpha: 0.95, color: hot ? "#ffb058" : Math.random() < 0.5 ? "#f1eee8" : "#dcd7d0" }); }); }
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
