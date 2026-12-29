// One race: the grid, countdown, laps, places, coins, and the rivals' driving.
import { clamp, lerp, mod, rng, smooth, turn } from "./util.js";
import { DT, bumpCars, makeCar, stepCar } from "./physics.js";
import { BIG_COIN, CARS, COIN, RIVALS, diffById, ratingOf } from "./data.js";

export const RACERS = 6;
export const COUNTDOWN = 3.6;     // seconds before the lights go out

// Stats for a rival with this rating: shaped like the car that suits it.
function rivalStats(rating) {
  let car = CARS[0];
  for (const c of CARS) if (ratingOf(c.stats) <= rating + 5) car = c;
  const f = rating - ratingOf(car.stats), stats = {};
  for (const k of ["speed", "accel", "grip", "nitro"]) stats[k] = clamp(car.stats[k] + f, 0, 104);
  return { car, stats };
}

export class Race {
  // player: { stats, carId, paint }
  constructor(track, player, diffId, seed = 1) {
    this.track = track;
    this.map = track.map;
    this.diff = diffById(diffId);
    this.laps = this.map.laps;
    this.r = rng(seed);
    this.t = 0;                  // race clock
    this.wait = COUNTDOWN;
    this.phase = "countdown";    // countdown, racing, done (you've finished)
    this.events = [];
    this.picked = 0; this.pickedCount = 0; this.driftTime = 0; this.streak = 0; this.streakT = 0;
    this.lapStart = 0; this.lapTimes = []; this.finishers = [];
    this.coins = track.coins.map((c) => ({ ...c, taken: false }));
    this.cars = [];
    const names = [...RIVALS].filter((v) => v.paint !== player.paint);
    for (let i = 0; i < RACERS; i++) {
      const s = -(9 + i * 7.5), d = (i % 2 ? 1 : -1) * 3.2;
      if (i === RACERS - 1) { this.me = makeCar(track, s, d, player.stats, { me: true, name: "You", carId: player.carId, paint: player.paint }); this.cars.push(this.me); continue; }
      const who = names.splice(this.r.int(0, names.length - 1), 1)[0];
      const { car, stats } = rivalStats(this.map.rivals + this.diff.rivals + [6, 3, 0, -3, -6][i] + this.r.range(-1, 1));
      const c = makeCar(track, s, d, stats, { name: who.name, carId: car.id, paint: who.paint });
      c.ai = { lane: this.r.range(-1.6, 1.6), shift: 0, skill: this.diff.skill + this.r.range(-0.02, 0.015), wob: this.r.range(0, 9), nitroAt: this.r.range(6, 16) };
      c.ai.speeds = this.speedPlan(c, c.ai.skill);
      this.cars.push(c);
    }
    this.place = RACERS;
    this.rank();
  }

  // How fast this car can be going at each point of the racing line and still make the next corners.
  speedPlan(c, skill) {
    const T = this.track, n = T.n, v = new Float64Array(n), side = c.phys.grip * this.map.grip * skill, slow = 24 * this.map.grip;
    for (let i = 0; i < n; i++) v[i] = Math.min(140, Math.sqrt(side / Math.max(1e-4, Math.abs(T.lineK[i]))));
    for (let i = n * 2 - 1; i >= 0; i--) v[i % n] = Math.min(v[i % n], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * slow * T.step));
    return v;
  }

  drive(c, dt) {
    const T = this.track, A = c.ai, v = Math.max(4, c.speed), ahead = 7 + v * 0.42;
    // go around whoever's in the way
    let shift = 0;
    for (const o of this.cars) {
      if (o === c) continue;
      let gap = o.prog - c.prog;
      gap = mod(gap + T.length / 2, T.length) - T.length / 2;
      if (gap < -4 || gap > 16 || o.speed > c.speed + 3) continue;
      const side = o.d - c.d;
      if (Math.abs(side) < 2.9) shift += (side > 0 || (side === 0 && c.d > 0) ? -1 : 1) * (2.9 - Math.abs(side)) * 1.3 * (o.d * (side > 0 ? -1 : 1) > T.hw - 3.4 ? -1 : 1);
    }
    A.shift = lerp(A.shift, clamp(shift, -4, 4), Math.min(1, dt * 3));
    A.wob += dt;
    const s = c.s + ahead, d = clamp(T.lineAt(s) + A.lane * 0.6 + A.shift + Math.sin(A.wob * 0.7) * 0.35, -T.hw + 1.5, T.hw - 1.5), p = T.point(s, d);
    const err = turn(c.yaw, Math.atan2(p.x - c.x, p.z - c.z)), grip = c.phys.grip * this.map.grip;
    const need = (2 * v * Math.sin(clamp(err, -1.4, 1.4))) / ahead, can = Math.min(v / 7, (grip * 1.12) / Math.max(v, 9), 2);
    const i = Math.floor(mod(c.s + v * 0.12, T.length) / T.step) % T.n, goal = A.speeds[i] * (0.5 + c.pace * 0.5) * (Math.abs(err) > 0.5 ? 0.6 : 1);
    const straight = Math.abs(T.at(c.s + v * 1.2).k) < 0.004 && goal > c.phys.top;
    if (A.nitroAt < this.t && straight && c.nitro > 0.5) A.burn = true;
    if (!straight || c.nitro < 0.05) { if (A.burn) A.nitroAt = this.t + this.r.range(4, 14); A.burn = false; }
    return { steer: clamp(-need / can, -1, 1), gas: v < goal ? 1 : 0, brake: v > goal + 1.5 ? clamp((v - goal) / 6, 0.2, 1) : 0, drift: false, nitro: !!A.burn };
  }

  // Lets the game drive your car (after the finish).
  autopilot(skill = 0.95) { const c = this.me; c.ai = { lane: 0, shift: 0, skill, wob: 0, nitroAt: Infinity }; c.ai.speeds = this.speedPlan(c, skill); }

  step(input) {
    const dt = DT, T = this.track;
    if (this.phase === "countdown") {
      const was = Math.ceil(this.wait);
      this.wait -= dt;
      const now = Math.ceil(this.wait);
      if (now !== was && now > 0 && now <= 3) this.events.push({ type: "count", n: now });
      if (this.wait <= 0) { this.phase = "racing"; this.events.push({ type: "go" }); }
      return;
    }
    this.t += dt;
    const lead = this.me.prog;
    for (const c of this.cars) {
      let how = c.ai ? this.drive(c, dt) : input;
      if (c.finished && c.ai) how = { ...how, gas: c.speed < c.phys.top * 0.6 ? how.gas : 0, nitro: false };
      if (c.ai && !c.me && !this.me.finished) {
        // rivals ease off when far ahead of you and push when far behind
        const gap = c.prog - lead, f = this.diff.catchUp;
        c.pace = lerp(c.pace, gap > 0 ? 1 - 0.09 * f * smooth(20, 170, gap) : 1 + 0.05 * smooth(30, 200, -gap), Math.min(1, dt));
      }
      // slipstream
      let draft = 0;
      if (c.speed > 25) for (const o of this.cars) { if (o === c) continue; const gap = o.prog - c.prog; if (gap > 4 && gap < 20 && Math.abs(o.d - c.d) < 1.9 && o.speed > 20) draft = Math.max(draft, 1 - (gap - 4) / 16); }
      c.draft = lerp(c.draft, draft, Math.min(1, dt * 3));
      const lapWas = Math.floor(c.prog / T.length);
      stepCar(c, how, T, dt, this.events);
      const lap = Math.floor(c.prog / T.length);
      if (!c.finished && lap > lapWas && lap > (c.lapsDone ?? 0)) {
        c.lapsDone = lap;
        if (c === this.me) {
          const time = this.t - this.lapStart;
          this.lapStart = this.t;
          this.lapTimes.push(time);
          for (const q of this.coins) q.taken = false;
          if (lap < this.laps) this.events.push({ type: "lap", lap: lap + 1, time, last: lap + 1 === this.laps });
        }
        if (lap >= this.laps) {
          c.finished = true; c.time = this.t;
          this.finishers.push(c);
          if (c === this.me) { this.place = this.finishers.length; this.phase = "done"; this.autopilot(0.8); this.events.push({ type: "finish", place: this.place }); }
        }
      }
    }
    bumpCars(this.cars, this.events);
    this.rank();
    if (this.phase === "racing") this.collect(dt);
  }

  collect(dt) {
    const m = this.me, T = this.track;
    this.streakT -= dt;
    for (const q of this.coins) {
      if (q.taken) continue;
      let gap = Math.abs(q.s - m.s);
      if (gap > T.length / 2) gap = T.length - gap;
      if (gap > 2.6 || Math.abs(q.d - m.d) > (q.big ? 2.3 : 1.9) || m.y - q.y > 2.4) continue;
      q.taken = true;
      const worth = Math.round(COIN * this.map.pay * (q.big ? BIG_COIN : 1));
      this.picked += worth; this.pickedCount++;
      m.nitro = Math.min(1, m.nitro + (q.big ? 0.05 : 0.01));
      this.streak = this.streakT > 0 ? this.streak + 1 : 0;
      this.streakT = 1.1;
      this.events.push({ type: "coin", coin: q, worth, big: q.big, streak: this.streak });
    }
    if (m.drift && Math.abs(m.slide) > 0.12) this.driftTime += dt;
    // pointing the wrong way and moving
    const off = Math.abs(turn(m.yaw, Math.atan2(m.at.tx, m.at.tz)));
    this.wrong = off > 2 && m.speed > 5 ? (this.wrong || 0) + dt : 0;
    this.stuck = Math.abs(m.speed) < 2 ? (this.stuck || 0) + dt : 0;
  }

  rank() {
    const order = [...this.cars].sort((a, b) => (a.finished && b.finished ? a.time - b.time : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog));
    order.forEach((c, i) => { c.place = i + 1; });
    this.order = order;
    if (this.phase !== "done" && this.me.place !== this.place) { this.events.push({ type: "place", place: this.me.place, up: this.me.place < this.place }); this.place = this.me.place; }
  }

  get lap() { return clamp(Math.floor(this.me.prog / this.track.length) + 1, 1, this.laps); }

  // Puts you back in the middle of the road, facing the right way.
  reset() {
    const m = this.me, p = this.track.point(m.s, clamp(m.d, -this.track.hw * 0.5, this.track.hw * 0.5));
    Object.assign(m, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: Math.sin(p.yaw) * 8, vz: Math.cos(p.yaw) * 8, vy: 0, drift: 0, ground: true, burning: false });
    this.stuck = 0; this.wrong = 0;
  }

  // Everyone's place and time once you've finished: those still driving get the time they're on course for.
  results() {
    const total = this.laps * this.track.length;
    const list = this.cars.map((c) => ({ c, name: c.name, me: !!c.me, paint: c.paint, carId: c.carId, time: c.finished ? c.time : this.t + (total - c.prog) / Math.max(25, (c.prog / this.t) || 25) }));
    list.sort((a, b) => a.time - b.time);
    return list;
  }
}
