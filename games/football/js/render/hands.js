// Puts the ball in the players' hands: they reach for a pass on its way, bring it in and tuck it
// away, and a quarterback holds it in both hands. This is only drawn; the simulation decides who catches what.
import * as THREE from "three";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ss = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp;
const UPPER = 0.33, FORE = 0.35; // shoulder to elbow, elbow to palm (render/body.js)
const AIR = 1.2, HELD = 0.8; // the ball is drawn bigger in the air, so it's easy to follow
const CATCH = 0.46; // seconds from the catch until the ball is tucked away

// Where the ball and the hands go, seen from the chest (+x is his left, +z is ahead).
const turn = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "YXZ"));
const TUCK = { ball: V(-0.235, 0.315, 0.165), q: turn(-0.38, 0.22, 0), right: V(-0.215, 0.33, 0.325), left: null };
const READY = { ball: V(-0.05, 0.43, 0.33), q: turn(-0.25, 1.15, 0), right: V(-0.155, 0.41, 0.31), left: V(0.06, 0.39, 0.32) };

const a = V(), b = V(), c = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const frame = (m, dir, side) => { b.copy(side).addScaledVector(dir, -side.dot(dir)).normalize(); c.crossVectors(dir, b); return m.makeBasis(dir, b, c); };

// Bends one arm so the palm gets to p (seen from the chest), as much as w (0 to 1) says.
function reach(arm, side, p, w) {
  const d = V().subVectors(p, arm.sh.position), D = clamp(d.length(), 0.12, UPPER + FORE - 0.004);
  d.normalize();
  const bend = Math.PI - Math.acos(clamp((UPPER ** 2 + FORE ** 2 - D * D) / (2 * UPPER * FORE), -1, 1));
  const palm = V(0, -UPPER - FORE * Math.cos(bend), FORE * Math.sin(bend)).normalize();
  // elbows point down and a little out
  frame(m1, palm, V(0, -1, -0.001)); frame(m2, d, V(side * 0.55, -1, -0.45));
  q.setFromRotationMatrix(m2.multiply(m1.transpose()));
  arm.sh.quaternion.slerp(q, w);
  arm.el.quaternion.slerp(q2.setFromAxisAngle(a.set(1, 0, 0), -bend), w);
}

export class BallHands {
  constructor() {
    this.pos = V(); this.quat = new THREE.Quaternion(); this.scale = AIR;
    this.from = V(); this.fromQ = new THREE.Quaternion(); this.off = V();
    this.idx = -1; this.last = -1; this.t = 0; this.arm = 0; this.st = "";
  }

  // When the ball first gets within his reach, if he can get a hand on it: { t, x, y, z }.
  meet(p, B) {
    let best = null, bd = 9, first = null; // the simulation lets him catch it from about 0.95 yards
    const g = 10.7, lift = p.state === "jump" ? 0.5 : 0;
    for (let t = 0; t <= 0.5; t += 0.02) {
      const x = B.x + (B.vx - p.vx) * t - p.x, z = B.z + (B.vz - p.vz) * t - p.z, y = B.y + B.vy * t - g * t * t / 2;
      const d = Math.hypot(x, z, (y - 1.5 - lift) * 0.8);
      if (d < bd) { bd = d; best = { t, x: p.x + x, y, z: p.z + z }; }
      if (!first && Math.hypot(x, z) < 0.95 && y > 0.25 && y < 2.6 + lift) first = { t, x: p.x + x, y, z: p.z + z };
    }
    // not if it's already going away from him
    return bd < 1.15 && best.y > 0.15 && (best.t > 0.02 || (B.vx - p.vx) * (B.x - p.x) + (B.vz - p.vz) * (B.z - p.z) < 0) ? first || best : null;
  }

  // After the models are posed and placed.
  update(dt, models, bodies, B) {
    const holder = B.st === "held" && B.holder ? B.holder.idx : -1;
    if (holder !== this.idx) {
      if (holder >= 0 && models[holder]) {
        const chest = models[holder].chest;
        chest.updateWorldMatrix(true, false);
        const far = this.pos.distanceTo(models[holder].root.position) > 5;
        this.t = far ? 1 : 0;
        this.from.copy(chest.worldToLocal(a.copy(this.pos)));
        this.fromQ.copy(chest.getWorldQuaternion(q)).invert().multiply(this.quat);
      }
      this.idx = holder;
    }
    this.t += dt;
    let near = 0;
    for (let i = 0; i < 22; i++) {
      const md = models[i], p = bodies[i];
      if (!p || !p.rp || !md.root.visible) continue;
      const H = md.reach || (md.reach = { w: [0, 0], p: [V(-0.2, 0.4, 0.3), V(0.2, 0.4, 0.3)] });
      if (i === holder) { this.hold(dt, md, p, H); continue; }
      let to = null, w = 0;
      const busy = p.state === "down" || p.engaged || p.anim === "block";
      if (B.st === "air" && !busy && B.pass?.kind !== "fg" && ((p.pos !== "OL" && p.pos !== "DL") || p.state === "jump")) {
        const at = this.meet(p, B);
        if (at) { to = a.set(at.x, at.y, at.z); w = 1 - ss(at.t, 0.16, 0.46); near = Math.max(near, 1 - ss(at.t, 0.02, 0.2)); }
      } else if (B.st === "transfer" && !busy && p.pos !== "OL" && Math.hypot(B.x - p.x, B.z - p.z) < 1.3) { to = a.copy(this.pos); w = 0.9; near = 1; }
      const fast = 1 - Math.exp(-dt * (p.state === "throw" ? 40 : to ? 16 : 9));
      H.w[0] += (w - H.w[0]) * fast; H.w[1] += (w - H.w[1]) * fast;
      if (H.w[0] < 0.01) { this.look(md, null, dt); continue; }
      md.chest.updateWorldMatrix(true, false);
      if (to) {
        const at = md.chest.worldToLocal(to);
        this.look(md, at, dt);
        at.z = Math.max(at.z, 0.12);
        const follow = 1 - Math.exp(-dt * 22);
        H.p[0].lerp(b.set(at.x + 0.1, at.y - 0.03, at.z + 0.02), follow);
        H.p[1].lerp(b.set(at.x - 0.1, at.y - 0.03, at.z + 0.02), follow);
      } else this.look(md, null, dt);
      for (const k of [0, 1]) reach(md.arms[k], k ? -1 : 1, H.p[k], H.w[k]);
    }
    if (holder < 0) this.free(dt, B, near, models, bodies);
    this.st = B.st;
    if (holder >= 0) this.last = holder;
  }

  // The eyes follow the ball in.
  look(md, at, dt) {
    const k = 1 - Math.exp(-dt * 10), L = md.gaze || (md.gaze = [0, 0]);
    const yaw = at ? clamp(Math.atan2(at.x, Math.max(0.05, at.z)), -1.1, 1.1) : 0, tilt = at ? clamp(-Math.atan2(at.y - 0.85, Math.hypot(at.x, at.z)), -0.7, 0.55) : 0;
    L[0] += (yaw - L[0]) * k; L[1] += (tilt - L[1]) * k;
    if (Math.abs(L[0]) + Math.abs(L[1]) > 0.01) md.head.rotation.set(md.head.rotation.x + L[1], md.head.rotation.y + L[0], 0, "YXZ");
  }

  // where a ball in his right hand is
  palm(md) {
    const el = md.arms[1].el;
    el.updateWorldMatrix(true, false);
    return el.localToWorld(a.set(0.02, -FORE - 0.03, 0.1));
  }

  hold(dt, md, p, H) {
    const chest = md.chest;
    chest.updateWorldMatrix(true, false);
    chest.getWorldQuaternion(q);
    const inHand = p.state === "throw" || p.state === "celebrate" || p.state === "signal";
    const k = ss(this.t, 0, CATCH), away = 1 - Math.exp(-dt * 12);
    this.scale += (HELD - this.scale) * (1 - Math.exp(-dt * 14));
    this.look(md, null, dt);
    if (inHand) { // one hand has it
      H.w[0] += (0 - H.w[0]) * away; H.w[1] += (0 - H.w[1]) * away;
      for (const i of [0, 1]) reach(md.arms[i], i ? -1 : 1, H.p[i], H.w[i]);
      this.pos.copy(this.palm(md));
      this.quat.copy(md.arms[1].el.getWorldQuaternion(q2)).multiply(turn(0.2, 0, 0));
      this.from.copy(chest.worldToLocal(a.copy(this.pos)));
      this.fromQ.copy(q).invert().multiply(this.quat);
      this.t = 0.1;
      return;
    }
    const sp = Math.hypot(p.vx, p.vz), two = (p.slot === "QB" || p.slot === "P") && sp < 5 && p.state !== "down" && p.state !== "dive";
    const G = two ? READY : TUCK;
    // where it was caught, within his reach, and from there to where he keeps it
    const f = this.from, l = Math.hypot(f.x, f.y - 0.5, f.z), near = l > 0.62 ? 1 + (0.62 / l - 1) * ss(this.t, 0, 0.09) : 1;
    const at = b.set(f.x * near, 0.5 + (f.y - 0.5) * near, Math.max(f.z * near, f.z < 0.2 ? 0.2 * k : 0));
    H.keep = H.keep || V(); H.keepQ = H.keepQ || new THREE.Quaternion();
    if (this.t <= dt || !H.on) { H.keep.copy(G.ball); H.keepQ.copy(G.q); }
    H.on = true;
    H.keep.lerp(G.ball, away); H.keepQ.slerp(G.q, away);
    const ball = V().lerpVectors(at, H.keep, k);
    ball.z += 0.09 * Math.sin(k * Math.PI); // around the chest, not through it
    const rot = this.fromQ.clone().slerp(H.keepQ, k);
    // both hands on it until it's put away
    const right = V(ball.x - 0.105, ball.y - 0.02, ball.z + 0.02).lerp(V().copy(ball).add(G.right).sub(G.ball), k);
    const left = G.left ? V(ball.x + 0.105, ball.y - 0.02, ball.z + 0.02).lerp(V().copy(ball).add(G.left).sub(G.ball), k) : V(ball.x + 0.09, ball.y + 0.03, ball.z + 0.06);
    const follow = 1 - Math.exp(-dt * (this.t < CATCH ? 40 : 18));
    H.p[0].lerp(left, follow); H.p[1].lerp(right, follow);
    H.w[1] += (1 - H.w[1]) * (1 - Math.exp(-dt * 22));
    H.w[0] += ((two || this.t < CATCH * 0.9 ? 1 : 0) - H.w[0]) * (1 - Math.exp(-dt * (this.t < 0.2 ? 22 : 9)));
    for (const i of [0, 1]) if (H.w[i] > 0.01) reach(md.arms[i], i ? -1 : 1, H.p[i], H.w[i]);
    this.pos.copy(chest.localToWorld(ball));
    this.pos.y = Math.max(0.13, this.pos.y);
    this.quat.copy(q.multiply(rot));
  }

  // In the air or on the ground: where the simulation has it, moving there smoothly from the hand it left.
  free(dt, B, near, models, bodies) {
    const x = B.x, y = Math.max(0.13, B.y), z = B.z;
    const gap = () => { this.off.set(this.pos.x - x, this.pos.y - y, this.pos.z - z); if (this.off.length() > 3.5) this.off.set(0, 0, 0); };
    if (this.st === "held") { gap(); this.arm = this.last >= 0 && bodies[this.last]?.state === "throw" ? 0.1 : 0; }
    if (this.arm > 0 && B.st === "air") {
      // a pass stays in his hand while his arm comes up and over
      this.arm -= dt;
      this.pos.copy(this.palm(models[this.last]));
      gap();
    } else {
      this.arm = 0;
      this.off.multiplyScalar(Math.exp(-dt * 13));
      this.pos.set(x, y, z).add(this.off);
    }
    const size = B.st === "air" || B.st === "loose" || B.st === "dead_air" ? AIR + (0.95 - AIR) * near : B.st === "transfer" ? HELD : 1;
    this.scale += (size - this.scale) * (1 - Math.exp(-dt * 12));
  }
}
