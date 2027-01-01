// Turns a map's path into a road: evenly spaced points with direction, curve, lean and height, plus the line rivals drive.
// Places on the track are (s, d): meters along it, and meters to the right of its middle.
// Directions: angle 0 is +z and right is -x, so turning right makes the angle smaller.
import { clamp, lerp, mod, rng } from "./util.js";
import { RIDES } from "./data.js";

export const GATE_HALF = 4.3;     // half the width of the way into a plane or rocket

const STEP = 2;

function spline(p0, p1, p2, p3, t) {   // centripetal Catmull-Rom, one point
  const gap = (a, b) => Math.max(1e-4, Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5);
  const t1 = gap(p0, p1), t2 = t1 + gap(p1, p2), t3 = t2 + gap(p2, p3), u = lerp(t1, t2, t), out = [];
  for (let k = 0; k < 3; k++) {
    const a1 = (p0[k] * (t1 - u) + p1[k] * u) / t1, a2 = (p1[k] * (t2 - u) + p2[k] * (u - t1)) / (t2 - t1), a3 = (p2[k] * (t3 - u) + p3[k] * (u - t2)) / (t3 - t2);
    const b1 = (a1 * (t2 - u) + a2 * u) / t2, b2 = (a2 * (t3 - u) + a3 * (u - t1)) / (t3 - t1);
    out.push((b1 * (t2 - u) + b2 * (u - t1)) / (t2 - t1));
  }
  return out;
}

function blur(list, radius, passes = 2) {
  const n = list.length;
  let a = Float64Array.from(list);
  for (let p = 0; p < passes; p++) {
    const b = new Float64Array(n);
    let sum = 0;
    for (let j = -radius; j <= radius; j++) sum += a[mod(j, n)];
    for (let i = 0; i < n; i++) { b[i] = sum / (radius * 2 + 1); sum += a[mod(i + radius + 1, n)] - a[mod(i - radius, n)]; }
    a = b;
  }
  return a;
}

export class Track {
  constructor(map) {
    this.map = map;
    const P = map.path, m = P.length, dense = [];
    for (let i = 0; i < m; i++) for (let k = 0; k < 60; k++) dense.push(spline(P[mod(i - 1, m)], P[i], P[(i + 1) % m], P[(i + 2) % m], k / 60));
    // start line: halfway along the first straight
    dense.push(...dense.splice(0, 30));
    const dist = [0];
    for (let i = 1; i <= dense.length; i++) { const a = dense[i - 1], b = dense[i % dense.length]; dist.push(dist[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const total = dist[dense.length], n = this.n = Math.round(total / STEP);
    this.length = total;
    this.step = total / n;
    this.x = new Float64Array(n); this.z = new Float64Array(n); this.y = new Float64Array(n);
    for (let i = 0, j = 0; i < n; i++) {
      const at = i * this.step;
      while (dist[j + 1] < at) j++;
      const a = dense[j], b = dense[(j + 1) % dense.length], t = (at - dist[j]) / (dist[j + 1] - dist[j]);
      this.x[i] = lerp(a[0], b[0], t); this.z[i] = lerp(a[1], b[1], t); this.y[i] = lerp(a[2], b[2], t);
    }
    // no kinks where the path's points are
    this.x = blur(this.x, 3); this.z = blur(this.z, 3); this.y = blur(this.y, 8);
    this.tx = new Float64Array(n); this.tz = new Float64Array(n); this.slope = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = mod(i - 1, n), b = (i + 1) % n, dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l; this.slope[i] = (this.y[b] - this.y[a]) / l;
    }
    const k = new Float64Array(n);
    for (let i = 0; i < n; i++) k[i] = this.bendOf(mod(i - 1, n), (i + 1) % n) / (2 * this.step);
    this.k = blur(k, 4);                                                      // above 0 turns right
    this.bank = blur(this.k, map.oval ? 14 : 9).map((v) => clamp(v * 14, -0.3, 0.3) * map.bank);  // above 0: the right side is lower
    this.hw = map.width;
    this.bumps = []; this.gates = [];
    this.wall = map.width + map.shoulder;
    if (map.oval) {   // the bank rises from the inside edge, which stays level
      this.y = this.y.map((y, i) => y + this.wall * Math.tan(Math.abs(this.bank[i])));
      for (let i = 0; i < n; i++) this.slope[i] = (this.y[(i + 1) % n] - this.y[mod(i - 1, n)]) / (2 * this.step);
    }
    for (const g of map.gates || []) this.addGate(g);
    // on top of a plane or rocket: where there is a road at all, as sample numbers, and its ramps
    if (map.craft && map.used) { const [a, b] = map.used[0]; this.span = [Math.floor(a / this.step) - 12, Math.floor(this.locate(0, map.lip).s / this.step)]; this.start = a; this.end = b; this.addLip(); }
    this.line = this.racingLine();
    const lk = new Float64Array(n);
    for (let i = 0; i < n; i++) lk[i] = this.lineBend(i);
    this.lineK = blur(lk, 3);
    this.placeThings();
  }

  bendOf(a, b) { return -Math.atan2(this.tx[b] * this.tz[a] - this.tz[b] * this.tx[a], this.tx[a] * this.tx[b] + this.tz[a] * this.tz[b]); }

  // The smoothest way around that stays on the road.
  racingLine() {
    const n = this.n, d = new Float64Array(n), room = Array.from({ length: n }, (_, i) => Math.min(this.hw, this.wallAt(i * this.step)) - 2.4);
    for (const reach of [16, 10, 6, 3]) {
      for (let pass = 0; pass < 160; pass++) {
        for (let i = 0; i < n; i++) {
          const a = mod(i - reach, n), b = (i + reach) % n, rx = -this.tz[i], rz = this.tx[i];
          const mx = (this.x[a] - this.tz[a] * d[a] + this.x[b] - this.tz[b] * d[b]) / 2, mz = (this.z[a] + this.tx[a] * d[a] + this.z[b] + this.tx[b] * d[b]) / 2;
          const want = (mx - this.x[i]) * rx + (mz - this.z[i]) * rz;
          d[i] = clamp(d[i] + (want - d[i]) * 0.5, -room[i], room[i]);
        }
      }
    }
    return blur(d, 3);
  }

  lineBend(i) {
    const n = this.n, w = 4, p = (j) => { const q = mod(j, n); return [this.x[q] - this.tz[q] * this.line[q], this.z[q] + this.tx[q] * this.line[q]]; };
    const a = p(i - w), b = p(i), c = p(i + w), ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
    return -Math.atan2(vx * uz - vz * ux, ux * vx + uz * vz) / ((Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2);
  }

  // Where a point is on the track. near: a place on it (s) close by, so roads that cross don't mix up; without it, anywhere.
  locate(x, z, near) {
    const n = this.n, from = near == null ? 0 : Math.floor(near / this.step) - 14, count = near == null ? n : 29;
    let best = 0, bd = Infinity;
    for (let k = 0; k < count; k++) { const i = mod(from + k, n), q = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (q < bd) { bd = q; best = i; } }
    const dx = x - this.x[best], dz = z - this.z[best], along = clamp(dx * this.tx[best] + dz * this.tz[best], -this.step, this.step);
    const s = mod(best * this.step + along, this.length), at = this.at(s);
    return { s, d: (x - at.x) * -at.tz + (z - at.z) * at.tx, at };
  }

  // The middle of the road at s.
  at(s) {
    const f = mod(s, this.length) / this.step, i = Math.floor(f) % this.n, j = (i + 1) % this.n, t = f - Math.floor(f);
    let tx = lerp(this.tx[i], this.tx[j], t), tz = lerp(this.tz[i], this.tz[j], t);
    const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    return { x: lerp(this.x[i], this.x[j], t), y: lerp(this.y[i], this.y[j], t), z: lerp(this.z[i], this.z[j], t), tx, tz, slope: lerp(this.slope[i], this.slope[j], t), bank: lerp(this.bank[i], this.bank[j], t), k: lerp(this.k[i], this.k[j], t), i };
  }
  height(at, d) { return at.y - d * Math.tan(at.bank); }

  // ---------- Ramps ----------
  // A bump on the road: from s on, len long and going up to h, in the middle of d and half as wide as 2 * half. flat: a floor at h.
  // How much higher the road is at (s, d) because of them.
  lift(s, d) {
    let up = 0;
    for (const b of this.bumps) {
      const u = mod(s - b.s, this.length) / b.len, side = b.half - Math.abs(d - b.d);
      if (u > 1 || side <= 0) continue;
      up = Math.max(up, (b.flat ? b.h : b.h * u ** b.curve) * Math.min(1, side / 0.6));
    }
    return up;
  }
  // How far the barriers are from the middle: closer on the way into a plane or rocket.
  wallAt(s) {
    let w = this.wall;
    for (const g of this.gates) { const u = mod(s - g.s + this.length / 2, this.length) - this.length / 2; if (u > -90 && u < 16) w = lerp(this.wall, GATE_HALF, clamp((u + 90) / 44, 0, 1)); }
    return w;
  }
  // The way into something that carries the cars on: the road gets narrow, then a ramp, a gap and its door.
  addGate({ to, ride }) {
    const s = this.locate(...to).s, deck = RIDES[ride].deck, add = (from, len, h, more) => this.bumps.push({ s: mod(s + from, this.length), len, h, d: 0, half: GATE_HALF + 0.6, curve: 1, ...more });
    this.gates.push({ s, ride, deck });
    add(-46, 15, 1.75, { curve: 1.15, kind: "ramp" });
    add(-18, 12, deck, { kind: "door" });
    add(-6, 26, deck, { flat: true, kind: "deck" });
  }
  addLip() {
    const s = this.locate(0, this.map.lip).s;
    this.bumps.push({ s: s - 26, len: 26, h: 3.4, d: 0, half: this.wall + 0.3, curve: 1.5, kind: "ramp" });
    for (const z of this.map.jumps || []) for (const x of this.map.craft === "ship" ? [-76] : [0]) this.bumps.push({ s: this.locate(x, z).s, len: 12, h: 1.7, d: 0, half: 4.2, curve: 1.25, kind: "jump" });
  }
  // How fast everything slides to the right at s, because the plane leans.
  swayAt(s) { let v = 0; for (const [a, b, q] of this.map.sway || []) { const u = (s - this.start - a) / (b - a); if (u > 0 && u < 1) v += q * Math.sin(u * Math.PI) ** 2; } return v; }
  // Is there a road at s? (Everywhere but on top of a plane or rocket.)
  here(s, room = 0) { return !this.span || (s > this.start + room && s < this.span[1] * this.step - room); }
  // Jumps, where the road is straight for long enough to land on.
  addRamps(r) {
    const L = this.length, spots = [], near = (a, b) => Math.abs(mod(a - b + L / 2, L) - L / 2), legs = this.map.used || [[0, L + 130]];
    for (let s = 70; s < L - 90; s += 6) {
      if (this.gates.some((g) => near(s, g.s) < 190) || !legs.some(([a, b]) => s > a + (this.map.used ? 230 : 0) && s < b - 130)) continue;
      let bend = 0, rise = 0;
      for (let q = -12; q <= 105; q += 6) { const a = this.at(s + q); bend = Math.max(bend, Math.abs(a.k) * (q > 80 ? 0.6 : 1)); rise = Math.max(rise, Math.abs(a.slope)); }
      spots.push([bend + rise * 0.03, s]);
    }
    spots.sort((a, b) => a[0] - b[0]);
    let left = this.map.ramps || 0;
    for (const [, s] of spots) {
      if (!left) break;
      if (this.bumps.some((b) => near(b.s, s) < 260)) continue;
      const half = 2.7;
      this.bumps.push({ s, len: 11, h: this.map.gravity ? 1.35 : 1.75, d: r.pick([-1, 0, 1]) * (this.hw - half - 0.9), half, curve: 1.25, kind: "jump" });
      left--;
    }
  }
  get jumps() { return this.bumps.filter((b) => b.kind === "jump"); }
  // World position of (s, d).
  point(s, d) { const a = this.at(s); return { x: a.x - a.tz * d, z: a.z + a.tx * d, y: this.height(a, d), yaw: Math.atan2(a.tx, a.tz), at: a }; }
  lineAt(s) { const f = mod(s, this.length) / this.step, i = Math.floor(f) % this.n; return lerp(this.line[i], this.line[(i + 1) % this.n], f - Math.floor(f)); }

  // Coins and boost pads: the same every time on a map.
  placeThings() {
    const r = rng(this.map.seed * 977 + 3), L = this.length, edge = this.hw - 1.8;
    this.addRamps(r);
    this.pads = [];
    this.coins = [];
    // boost pads go where the road is straightest
    const spots = [];
    for (let s = 90; s < L - 60; s += 10) { if (!this.here(s, 70)) continue; let bend = 0; for (let q = -10; q < 60; q += 10) bend = Math.max(bend, Math.abs(this.at(s + q).k)); spots.push([bend, s]); }
    spots.sort((a, b) => a[0] - b[0]);
    for (const [, s] of spots) {
      if (this.pads.length >= Math.round((this.span ? this.end - this.start : L) / 480)) break;
      if (this.bumps.some((b) => { const u = mod(s - b.s + L / 2, L) - L / 2; return u > -30 && u < b.len + 95; })) continue;
      if (this.pads.every((p) => Math.abs(p.s - s) > 220 && L - Math.abs(p.s - s) > 220)) this.pads.push({ s, d: r.pick([-1, 0, 1]) * edge * 0.55 });
    }
    const add = (s, d, big, up = 0) => {
      if (Math.abs(d) > this.wallAt(s) - 1.4 || !this.here(s, 20)) return;
      const p = this.point(s, clamp(d, -edge, edge));
      if (this.pads.some((q) => Math.abs(q.s - mod(s, L)) < 6 && Math.abs(q.d - d) < 3)) return;
      this.coins.push({ s: mod(s, L), d: clamp(d, -edge, edge), x: p.x, y: p.y + this.lift(s, clamp(d, -edge, edge)) + up, z: p.z, big: !!big });
    };
    // coins in the air after a ramp, along the way a car flies
    const g = this.map.gravity || 22, v = 42 + (this.map.rivals ?? 60) * 0.3;
    for (const b of this.jumps) for (let i = 1; i <= 5; i++) { const far = i * v * v * 0.0026 * (22 / g) ** 0.6, t = far / v; add(b.s + b.len + far, b.d, i === 3, Math.max(0, b.h + ((b.h * b.curve) / b.len) * v * t - (g / 2) * t * t)); }
    const gap = L / Math.round(L / 165);
    let kind = r.int(0, 3);
    for (let s = 55; s < L - 25; s += gap) {
      if (this.jumps.some((b) => { const u = mod(s - b.s + L / 2, L) - L / 2; return u > -75 && u < 75; })) continue;
      const at = s + r.range(0, gap * 0.3), side = r.chance(0.5) ? 1 : -1, n = 7, space = 6.5;
      kind = (kind + r.int(1, 3)) % 4;
      for (let i = 0; i < n; i++) {
        const q = at + i * space, t = i / (n - 1);
        if (kind === 0) add(q, this.lineAt(q));                                           // on the fast line
        else if (kind === 1) add(q, side * edge * Math.cos(t * Math.PI));                 // across the road
        else if (kind === 2) add(q, side * edge * 0.8 * Math.sin(t * Math.PI * 2));       // a weave
        else add(q, -Math.sign(this.lineAt(q) || side) * edge * 0.85);                    // off the fast line
      }
      // now and then a big one, out on the edge
      if (r.chance(0.42)) add(at + n * space + 12, side * edge, true);
    }
  }
}
