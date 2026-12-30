// One race: the grid, countdown, laps, places, coins, and the rivals' driving.
import { clamp, lerp, mod, rng, smooth, turn } from "./util.js";
import { DT, bumpCars, makeCar, stepCar } from "./physics.js";
import { Track } from "./track.js";
import { BIG_COIN, CARS, COIN, RIDES, RIVALS, diffById, ratingOf } from "./data.js";

export const RACERS = 6;
export const COUNTDOWN = 3.6;     // seconds before the lights go out

// Stats for a rival with this rating: shaped like the car that suits it.
export function rivalStats(rating, most = 104) {
  let car = CARS[0];
  for (const c of CARS) if (ratingOf(c.stats) <= rating + 5) car = c;
  const f = rating - ratingOf(car.stats), stats = {};
  for (const k of ["speed", "accel", "grip", "nitro"]) stats[k] = clamp(car.stats[k] + f, 0, most);
  return { car, stats };
}

const RIDE_FAR = 260;             // what a ride counts for in who's ahead: about as far as they'd drive meanwhile
// Everyone flies together. A ride waits for the others, but not forever: this long once everybody playing is aboard, and this long
// after the first of them when somebody playing is still on the road. Whoever isn't there by then is fetched.
const WAIT = 5, WAIT_PEOPLE = 12;
const ABOARD = [1, 0.8, 0.65, 0.5, 0.4, 0.3];   // nitro for getting there first, second and so on

// The roads of a map: one, or several for a trip.
export function makeTracks(map) {
  if (!map.legs) return [new Track(map)];
  return [map, ...map.more].map((place, i) => {
    const mine = map.legs.filter((l) => l.at === i), plain = { ...place, rivals: map.rivals, gates: mine.filter((l) => l.ride) };
    const t = new Track({ ...plain, ramps: 0 }), s = (p, or) => (p ? t.locate(...p).s : or);
    return new Track({ ...plain, used: mine.map((l) => [s(l.from, 0), s(l.to, t.length)]) });     // no ramps where nobody drives
  });
}

export class Race {
  // tracks: from makeTracks. player: { stats, carId, paint, look }. diff: a difficulty or its id.
  // online: { seats, mine, host }: who's in it, in grid order, which one is you, and whether this is the host's game. Seats are
  // { name, carId, paint, look, stats, human }. Everyone drives their own car and the host the computer's; the rest are `net` cars,
  // which go where their owner says (heard, follow).
  constructor(tracks, player, diff, seed = 1, map = tracks[0].map, online = null) {
    this.tracks = tracks;
    this.map = map;
    const track = tracks[0];
    // what's driven, in order: on which road, from where to where, and what it all adds up to (base: before it)
    let base = 0;
    this.legs = (map.legs || [{ at: 0 }]).map((l, i) => {
      const T = tracks[l.at], from = l.from ? T.locate(...l.from).s : 0, to = l.to ? T.locate(...l.to).s : map.legs ? T.length : T.length * map.laps, leg = { i, track: T, at: l.at, from, to, len: to - from, base, ride: l.ride && RIDES[l.ride], kind: l.ride, name: l.name, aboard: [], off: null };
      base += leg.len + (l.ride ? RIDE_FAR : 0);
      return leg;
    });
    this.total = base;
    this.diff = typeof diff === "string" ? diffById(diff) : diff;
    this.online = online;
    this.laps = this.map.laps;
    this.r = rng(seed);
    this.t = 0;                  // race clock
    this.held = 0;               // how much of it you spent in a plane or rocket
    this.wait = COUNTDOWN;
    this.phase = "countdown";    // countdown, racing, done (you've finished)
    this.events = [];
    this.picked = 0; this.pickedCount = 0; this.driftTime = 0; this.streak = 0; this.streakT = 0;
    this.lapStart = 0; this.lapTimes = []; this.finishers = [];
    this.coinSets = tracks.map((t) => t.coins.map((c) => ({ ...c, taken: false })));
    this.cars = [];
    const place = (i) => [-(9 + i * 7.5), (i % 2 ? 1 : -1) * 3.2];
    if (online) {
      online.seats.forEach((q, i) => {
        const mine = i === online.mine, c = makeCar(track, ...place(i), q.stats, { name: q.name, carId: q.carId, paint: q.paint, look: q.look, human: !!q.human, id: i });
        if (mine) { c.me = true; this.me = c; } else if (q.human || !online.host) c.net = {}; else this.think(c, this.diff.skill + this.r.range(-0.02, 0.015));
        this.cars.push(c);
      });
    } else {
      const names = [...RIVALS].filter((v) => v.paint !== player.paint);
      for (let i = 0; i < RACERS; i++) {
        if (i === RACERS - 1) { this.me = makeCar(track, ...place(i), player.stats, { me: true, human: true, name: "You", carId: player.carId, paint: player.paint, look: player.look, id: i }); this.cars.push(this.me); continue; }
        const who = names.splice(this.r.int(0, names.length - 1), 1)[0];
        const { car, stats } = rivalStats(this.map.rivals + this.diff.rivals + [6, 3, 0, -3, -6][i] + this.r.range(-1, 1), this.diff.most);
        const c = makeCar(track, ...place(i), stats, { name: who.name, carId: car.id, paint: who.paint, id: i });
        this.think(c, this.diff.skill + this.r.range(-0.02, 0.015));
        this.cars.push(c);
      }
    }
    for (const c of this.cars) { c.track = track; c.leg = 0; c.ride = null; }
    this.place = this.cars.length;
    this.rank();
  }
  // The computer drives this one.
  think(c, skill) {
    c.ai = { lane: this.r.range(-1.6, 1.6), shift: 0, skill, wob: this.r.range(0, 9), nitroAt: this.t + this.r.range(6, 16) };
    c.ai.speeds = this.tracks.map((t) => this.speedPlan(c, skill, t));
  }

  // How fast this car can be going at each point of the racing line and still make the next corners.
  speedPlan(c, skill, T) {
    const n = T.n, v = new Float64Array(n), side = c.phys.grip * T.map.grip * skill, slow = 24 * T.map.grip;
    for (let i = 0; i < n; i++) v[i] = Math.min(140, Math.sqrt(side / Math.max(1e-4, Math.abs(T.lineK[i]))));
    for (let i = n * 2 - 1; i >= 0; i--) v[i % n] = Math.min(v[i % n], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * slow * T.step));
    return v;
  }

  drive(c, dt) {
    const T = c.track, A = c.ai, v = Math.max(4, c.speed), ahead = 7 + v * 0.42;
    // go around whoever's in the way
    let shift = 0;
    for (const o of this.cars) {
      if (o === c || o.track !== T || o.ride) continue;
      let gap = o.s - c.s;
      gap = mod(gap + T.length / 2, T.length) - T.length / 2;
      if (gap < -4 || gap > 16 || o.speed > c.speed + 3) continue;
      const side = o.d - c.d;
      if (Math.abs(side) < 2.9) shift += (side > 0 || (side === 0 && c.d > 0) ? -1 : 1) * (2.9 - Math.abs(side)) * 1.3 * (o.d * (side > 0 ? -1 : 1) > T.hw - 3.4 ? -1 : 1);
    }
    A.shift = lerp(A.shift, clamp(shift, -4, 4), Math.min(1, dt * 3));
    A.wob += dt;
    const s = c.s + ahead, side = Math.min(T.hw, T.wallAt(s)) - 1.5, d = clamp(T.lineAt(s) + A.lane * 0.6 + A.shift + Math.sin(A.wob * 0.7) * 0.35, -side, side), p = T.point(s, d);
    const err = turn(c.yaw, Math.atan2(p.x - c.x, p.z - c.z)), grip = c.phys.grip * T.map.grip;
    const need = (2 * v * Math.sin(clamp(err, -1.4, 1.4))) / ahead, can = Math.min(v / 7, (grip * 1.12) / Math.max(v, 9), 2);
    const i = Math.floor(mod(c.s + v * 0.12, T.length) / T.step) % T.n, goal = A.speeds[c.leg == null ? 0 : this.legs[c.leg].at][i] * (0.5 + c.pace * 0.5) * (Math.abs(err) > 0.5 ? 0.6 : 1);
    const straight = Math.abs(T.at(c.s + v * 1.2).k) < 0.004 && goal > c.phys.top;
    if (A.nitroAt < this.t && straight && c.nitro > 0.5) A.burn = true;
    if (!straight || c.nitro < 0.05) { if (A.burn) A.nitroAt = this.t + this.r.range(4, 14); A.burn = false; }
    return { steer: clamp(-need / can, -1, 1), gas: v < goal ? 1 : 0, brake: v > goal + 1.5 ? clamp((v - goal) / 6, 0.2, 1) : 0, drift: false, nitro: !!A.burn };
  }

  // Lets the game drive your car (after the finish).
  autopilot(skill = 0.95) { const c = this.me; c.ai = { lane: 0, shift: 0, skill, wob: 0, nitroAt: Infinity }; c.ai.speeds = this.tracks.map((t) => this.speedPlan(c, skill, t)); }

  // Where you are: the road you're on and its coins.
  get track() { return this.me ? this.me.track : this.tracks[0]; }
  get leg() { return this.legs[this.me.leg]; }
  get coins() { return this.coinSets[this.legs[this.me.leg].at]; }

  // Your own time: what you spend flying doesn't count.
  get clock() { return this.t - this.held; }

  // ---------- Rides ----------
  board(c) {
    const leg = this.legs[c.leg];
    c.ride = { in: 0, at: this.t, d: c.d, slot: leg.aboard.length };       // slot: where he stands inside, front ones first
    leg.aboard.push(c);
    Object.assign(c, { burning: false, drift: 0, slide: 0, speed: 0, vx: 0, vz: 0, gas: 0, brake: 0 });
    this.events.push({ type: "ride", car: c, kind: leg.kind, slot: c.ride.slot });
  }
  // Who a ride is still waiting for.
  missing(leg) { return this.cars.filter((c) => !c.finished && !c.ride && c.leg <= leg.i); }
  waiting(leg, dt) {
    if (leg.off != null) { leg.off += dt; return; }
    if (!leg.aboard.length || (this.online && !this.online.host)) return;       // online, the host says when
    const out = this.missing(leg), people = leg.aboard.filter((c) => c.human && !c.finished), left = out.some((c) => c.human), t = people.map((c) => c.ride.in);
    if (!out.length ? leg.aboard.every((c) => c.ride.in > 1.2) : t.length && (left ? this.online && Math.max(...t) > WAIT_PEOPLE : Math.min(...t) > WAIT)) this.leave(leg);
  }
  // Off it goes. The last ones in are the first ones out, like in any plane, and a parachute slows a car down: so whoever's let out last
  // comes down furthest ahead, and that's who got there first. plan (from the host): [car, when he's let out] in the order they boarded.
  leave(leg, plan = null) {
    if (leg.off != null) return;
    for (const c of plan ? plan.map(([id]) => this.cars[id]).filter((c) => !c.ride && c.leg <= leg.i) : this.missing(leg).sort((a, b) => b.prog - a.prog)) { while (c.leg < leg.i) c.leg++; this.board(c); c.ride.late = true; }
    if (plan) { leg.aboard = plan.map(([id]) => this.cars[id]).filter((c) => c.ride); for (const [id, out] of plan) if (this.cars[id].ride) this.cars[id].ride.out = out; }
    else { let out = leg.ride.time; for (let i = leg.aboard.length - 1; i >= 0; i--) { const c = leg.aboard[i], next = leg.aboard[i + 1]; if (next) out += clamp((next.ride.at - c.ride.at) * 0.25, 0.32, 0.65); c.ride.out = out; } }
    leg.aboard.forEach((c, i) => { c.ride.slot = i; c.nitro = Math.max(c.nitro, ABOARD[i] ?? 0.3); });
    leg.last = Math.max(...leg.aboard.map((c) => c.ride.out));
    leg.off = 0;
    this.events.push({ type: "leave", leg, plan: leg.aboard.map((c) => [c.id, c.ride.out]) });
  }
  // To the moment the door opens over the next place (never online, where others are watching too).
  skip() {
    const c = this.me, leg = this.legs[c.leg];
    if (!c.ride || this.online || c.ride.in < 0.6) return false;
    if (leg.off == null) this.leave(leg);
    if (leg.off >= leg.ride.time - 2.4) return false;
    leg.off = leg.ride.time - 2.4;
    return true;
  }
  // Where the ride is over the next place, t seconds after the first one is let out.
  over(leg, t) { const next = this.legs[leg.i + 1], p = next.track.point(next.from + leg.ride.speed * t, 0); p.y = (leg.high ??= next.track.point(next.from, 0).y) + leg.ride.drop; return p; }
  carry(c, dt) {
    const R = c.ride, leg = this.legs[c.leg], Q = leg.ride, t = leg.off ?? 0;
    R.in += dt;
    if (c.me) this.held += dt;
    const next = this.legs[c.leg + 1], far = Q.speed * Math.max(0, t - Q.time);
    c.prog = (t < Q.time ? leg.base + leg.len + (RIDE_FAR - 10) * (t / Q.time) : next.base + far) + (this.cars.length - R.slot) * 0.5;
    if (leg.off == null || t < R.out) return;
    c.leg++;
    const T = next.track, s = next.from + far, d = (R.slot % 2 ? 1 : -1) * 2.5, p = T.point(s, d), v = Q.speed, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    Object.assign(c, { ride: null, track: T, s, d, prog: next.base + far, at: p.at, x: p.x, y: this.over(leg, 0).y, z: p.z, yaw: p.yaw, vx: fx * v, vz: fz * v, vy: -2, speed: v, ground: false, off: false, air: 0, fall: Q.fall, drift: 0, slide: 0, tilt: 0, burning: false, pad: 0 });
    c.prev = { x: c.x, y: c.y, z: c.z, yaw: c.yaw };
    if (c.net) this.aim(c);
    this.events.push({ type: "drop", car: c, kind: leg.kind });
  }

  // ---------- Cars driven somewhere else ----------
  aim(c) { c.net = { x: c.x, y: c.y, z: c.z, yaw: c.yaw, vx: c.vx, vy: c.vy, vz: c.vz, w: 0, prog: c.prog, age: 0, steer: 0 }; }
  // News of a car, sent when its owner's clock said `at`.
  heard(id, m, at) {
    const c = this.cars[id];
    if (!c?.net || c.finished && !m) return;
    if (at < (c.heardAt ?? -1)) return;       // overtaken by a newer one
    c.heardAt = at;
    if (m.leg < c.leg) return;
    if (m.ride) { if (!c.ride && m.leg === c.leg && this.legs[c.leg].ride && this.legs[c.leg].off == null) this.board(c); return; }
    if (c.ride && m.leg === c.leg) return;
    const late = m.leg > c.leg;
    if (late) { c.ride = null; c.leg = Math.min(m.leg, this.legs.length - 1); c.track = this.legs[c.leg].track; c.s = c.track.locate(m.x, m.z).s; }
    const age = clamp(this.t - at, 0, 0.4), first = !Number.isFinite(c.net.x) || late;
    c.net = { ...m, x: m.x + m.vx * age, y: m.y + (m.ground ? 0 : m.vy * age), z: m.z + m.vz * age, yaw: m.yaw + m.w * age, prog: m.prog + m.speed * age, age: 0 };
    if (first || Math.hypot(c.net.x - c.x, c.net.z - c.z) > 30) Object.assign(c, { x: c.net.x, y: c.net.y, z: c.net.z, yaw: c.net.yaw, prog: c.net.prog });
  }
  follow(c, dt) {
    const N = c.net, T = c.track, k = 1 - Math.exp(-dt * 9);
    if (!Number.isFinite(N.x)) return;
    N.age += dt;
    // on from where he was last seen, turning as he was; slower and slower if nothing more is heard
    const slow = N.age > 0.6 ? Math.exp(-dt * 2.5) : 1, w = N.w * dt, cs = Math.cos(w), sn = Math.sin(w), vx = (N.vx * cs + N.vz * sn) * slow, vz = (N.vz * cs - N.vx * sn) * slow, v = Math.hypot(vx, vz);
    if (N.age > 0.3) N.w *= Math.exp(-dt * 6);
    N.vx = vx; N.vz = vz; N.x += vx * dt; N.z += vz * dt; N.yaw += w; N.prog += v * dt;
    c.x = lerp(c.x + vx * dt, N.x, k); c.z = lerp(c.z + vz * dt, N.z, k); c.yaw += w + turn(c.yaw + w, N.yaw) * k; c.prog = lerp(c.prog + v * dt, N.prog, k);
    const p = T.locate(c.x, c.z, c.s), room = T.wallAt(p.s) - 0.95;
    c.s = p.s; c.d = p.d; c.at = p.at;
    if (Math.abs(c.d) > room) { const o = c.d - Math.sign(c.d) * room; c.x += p.at.tz * o; c.z -= p.at.tx * o; c.d -= o; }
    const floor = T.height(p.at, c.d) + T.lift(c.s, c.d);
    c.air = N.ground ? 0 : c.air + dt; c.fall = N.fall ? this.legs[Math.max(0, c.leg - 1)].ride?.fall || 0 : 0;
    N.y += N.ground ? 0 : N.vy * dt;
    c.ground = !!N.ground; c.y = c.ground ? lerp(c.y, floor, Math.min(1, dt * 25)) : Math.max(floor, lerp(c.y + N.vy * dt, N.y, k));
    Object.assign(c, { vx, vz, vy: N.vy, speed: N.speed < 0 ? -v : v, steer: lerp(c.steer, N.steer, k), slide: N.slide || 0, drift: N.drift || 0, burning: !!N.burning, pad: N.pad ? 1 : 0, gas: N.gas ? 1 : 0, brake: N.brake ? 1 : 0, tilt: 0, off: Math.abs(c.d) > T.hw + 0.4 && c.ground });
  }
  // What others need to know about a car driven here.
  news(c) {
    const p = c.prev || c, w = turn(p.yaw, c.yaw) / DT;
    return { x: c.x, y: c.y, z: c.z, yaw: c.yaw, vx: c.vx, vy: c.vy, vz: c.vz, w: clamp(w, -3, 3), prog: c.prog, speed: c.speed, steer: c.steer, slide: c.slide, drift: c.drift, leg: c.leg, ride: !!c.ride, ground: c.ground, fall: !!c.fall, burning: c.burning, pad: c.pad > 0.4, gas: c.gas > 0, brake: c.brake > 0.3 };
  }
  // Somebody left: the computer takes over his car (if it's this game's job), or nobody's there to say where the others are any more.
  takeOver(id) { const c = this.cars[id]; if (!c?.net) return; c.net = null; c.wasHuman ||= c.human; c.human = false; if (!c.finished) this.think(c, this.diff.skill); else this.think(c, 0.8); }
  alone() { this.cars.forEach((c, i) => this.takeOver(i)); this.online = null; }
  finished(id, time) { const c = this.cars[id]; if (!c || c.finished) return; c.finished = true; c.time = time; this.finishers.push(c); }
  // Time's up online: you're placed by how far you got.
  stop() { if (this.phase !== "racing") return; const m = this.me; if (m.ride) { m.leg = this.legs.length - 1; m.track = this.legs[m.leg].track; } this.end(m, this.t + Math.max(0, this.total - m.prog) / 25); }
  end(c, time) {
    c.finished = true; c.time = time;
    this.finishers.push(c);
    if (c !== this.me) { this.events.push({ type: "over", car: c }); return; }
    this.place = this.standing; this.phase = "done"; this.autopilot(0.8); this.events.push({ type: "finish", place: this.place });
  }
  // Your place, once you've finished.
  get standing() { return 1 + this.cars.filter((c) => c !== this.me && c.finished && c.time < this.me.time).length; }

  step(input) {
    const dt = DT;
    if (this.phase === "countdown") {
      const was = Math.ceil(this.wait);
      this.wait -= dt;
      const now = Math.ceil(this.wait);
      if (now !== was && now > 0 && now <= 3) this.events.push({ type: "count", n: now });
      if (this.wait <= 0) { this.phase = "racing"; this.events.push({ type: "go" }); }
      return;
    }
    this.t += dt;
    const lead = this.online ? Math.max(...this.cars.filter((c) => c.human).map((c) => c.prog)) : this.me.prog;
    for (const leg of this.legs) if (leg.ride) this.waiting(leg, dt);
    for (const c of this.cars) {
      if (c.ride) { this.carry(c, dt); continue; }
      if (c.net) { this.follow(c, dt); continue; }
      const T = c.track;
      let how = c.ai ? this.drive(c, dt) : input;
      if (c.finished && c.ai) how = { ...how, gas: c.speed < c.phys.top * 0.6 ? how.gas : 0, nitro: false };
      if (c.ai && !c.me && !this.me.finished) {
        // rivals ease off when far ahead of you and push when far behind
        const gap = c.prog - lead, f = this.diff.catchUp;
        c.pace = lerp(c.pace, gap > 0 ? 1 - 0.09 * f * smooth(20, 170, gap) : 1 + 0.05 * smooth(30, 200, -gap), Math.min(1, dt));
      }
      // slipstream
      let draft = 0;
      if (c.speed > 25) for (const o of this.cars) { if (o === c || o.ride || o.leg !== c.leg) continue; const gap = o.prog - c.prog; if (gap > 4 && gap < 20 && Math.abs(o.d - c.d) < 1.9 && o.speed > 20) draft = Math.max(draft, 1 - (gap - 4) / 16); }
      c.draft = lerp(c.draft, draft, Math.min(1, dt * 3));
      const trip = this.legs.length > 1, laps = () => (trip ? (c.prog >= this.total ? 1 : 0) : Math.floor(c.prog / T.length)), lapWas = laps();
      stepCar(c, how, T, dt, this.events);
      const lap = laps(), leg = this.legs[c.leg];
      if (leg.ride && c.prog >= leg.base + leg.len) { if (leg.off == null) this.board(c); continue; }
      if (!c.finished && lap > lapWas && lap > (c.lapsDone ?? 0)) {
        c.lapsDone = lap;
        if (c === this.me) {
          const time = this.clock - this.lapStart;
          this.lapStart = this.clock;
          this.lapTimes.push(time);
          for (const q of this.coins) q.taken = false;
          if (lap < this.laps) this.events.push({ type: "lap", lap: lap + 1, time, last: lap + 1 === this.laps });
        }
        if (lap >= this.laps) this.end(c, this.t);
      }
    }
    bumpCars(this.cars, this.events);
    this.rank();
    if (this.phase === "racing" && !this.me.ride) this.collect(dt);
  }

  collect(dt) {
    const m = this.me, T = this.track;
    this.streakT -= dt;
    for (const q of this.coins) {
      if (q.taken) continue;
      let gap = Math.abs(q.s - m.s);
      if (gap > T.length / 2) gap = T.length - gap;
      if (gap > 2.6 || Math.abs(q.d - m.d) > (q.big ? 2.3 : 1.9) || m.y - q.y > 2.4 || q.y - m.y > 2.3) continue;
      q.taken = true;
      const worth = Math.round(COIN * this.map.pay * (q.big ? BIG_COIN : 1));
      this.picked += worth; this.pickedCount++;
      m.nitro = Math.min(1, m.nitro + (q.big ? 0.05 : 0.01));
      this.streak = this.streakT > 0 ? this.streak + 1 : 0;
      this.streakT = 1.1;
      this.events.push({ type: "coin", coin: q, worth, big: q.big, streak: this.streak });
    }
    if (m.drift && m.ground && Math.abs(m.slide) > 0.12) this.driftTime += dt;
    // pointing the wrong way and moving
    const off = Math.abs(turn(m.yaw, Math.atan2(m.at.tx, m.at.tz)));
    this.wrong = off > 2 && m.speed > 5 ? (this.wrong || 0) + dt : 0;
    this.stuck = Math.abs(m.speed) < 2 && m.ground ? (this.stuck || 0) + dt : 0;
  }

  rank() {
    const order = [...this.cars].sort((a, b) => (a.finished && b.finished ? a.time - b.time : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog));
    order.forEach((c, i) => { c.place = i + 1; });
    this.order = order;
    if (this.phase !== "done" && this.me && this.me.place !== this.place) { this.events.push({ type: "place", place: this.me.place, up: this.me.place < this.place }); this.place = this.me.place; }
  }

  get lap() { return this.legs.length > 1 ? 1 : clamp(Math.floor(this.me.prog / this.track.length) + 1, 1, this.laps); }

  // Puts you back in the middle of the road, facing the right way.
  reset() {
    if (this.me.ride || this.me.fall) return;
    const m = this.me, p = this.track.point(m.s, clamp(m.d, -this.track.hw * 0.5, this.track.hw * 0.5));
    Object.assign(m, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: Math.sin(p.yaw) * 8, vz: Math.cos(p.yaw) * 8, vy: 0, drift: 0, ground: true, burning: false });
    this.stuck = 0; this.wrong = 0;
  }

  // Everyone's place and time once you've finished: those still driving get the time they're on course for.
  results() {
    const total = this.total;
    const list = this.cars.map((c) => ({ c, name: c.name, me: !!c.me, paint: c.paint, carId: c.carId, time: c.finished ? c.time : this.t + (total - c.prog) / Math.max(25, (c.prog / this.t) || 25) }));
    list.sort((a, b) => a.time - b.time);
    return list;
  }
}
