// How cars move. Everyone, rivals included, drives by the same rules.
import { clamp, lerp, mod, toward, turn } from "./util.js";

export const DT = 1 / 120;
export const GRAVITY = 22;       // (a map can have its own) a bit more than real, so hops are short
export const HALF_W = 0.95;
const NITRO_SPEED = 1.24, NITRO_PUSH = 15, PAD_SPEED = 1.3, PAD_PUSH = 30, PAD_TIME = 1.1;
export const MPH = 2.75;         // meters per second to the number on the speedometer (they look slow otherwise)

export function physOf(stats) {
  return { top: 40 + stats.speed * 0.34, push: 9 + stats.accel * 0.12, grip: 21 + stats.grip * 0.17, tank: 1.7 + stats.nitro * 0.027 };
}

export function makeCar(track, s, d, stats, extra = {}) {
  const p = track.point(s, d);
  return {
    x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: 0, vz: 0, vy: 0, steer: 0, phys: physOf(stats), stats,
    s: mod(s, track.length), d, prog: s, at: p.at, ground: true, off: false,
    drift: 0, driftHold: 0, slide: 0, nitro: 0.35, burning: false, pad: 0, draft: 0, speed: 0, gas: 0, brake: 0, pace: 1, wallHit: 0,
    pitch: 0, roll: 0, tilt: 0, air: 0, fall: 0, ...extra,
  };
}

// input: { steer -1..1 (right is +), gas 0..1, brake 0..1, drift, nitro }. Things that happen go in `events`.
export function stepCar(c, input, track, dt, events) {
  const P = c.phys, map = track.map, g = map.gravity ?? GRAVITY;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  let vf = c.vx * fx + c.vz * fz, vr = -c.vx * fz + c.vz * fx;     // forward, to the right
  const speed = Math.hypot(vf, vr);
  c.off = Math.abs(c.d) > track.hw + 0.4 && c.ground;
  const grip = P.grip * map.grip * (c.off ? 0.72 : 1);

  // the wheel takes a moment to turn
  const want = clamp(input.steer, -1, 1);
  c.steer = toward(c.steer, want, dt * (Math.abs(want) < Math.abs(c.steer) || want * c.steer < 0 ? 9 : 5.5));

  // drifting: hold the button in a corner
  if (c.drift) {
    if (!input.drift || vf < 11 || c.off) c.drift = 0;
  } else if (input.drift && Math.abs(want) > 0.25 && vf > 16 && c.ground && !c.off) {
    c.drift = Math.sign(want);
    c.driftHold = 0;
  }
  if (c.drift) c.driftHold += dt;

  // turning
  let rate;
  if (c.drift) {
    const lean = clamp(c.drift * 0.5 + c.steer * 0.72, -1.2, 1.2);
    rate = lean * Math.min(vf / 6, (grip * 1.55) / Math.max(vf, 9) + 0.22, 2.3);
  } else {
    rate = c.steer * Math.min(Math.abs(vf) / 7, (grip * 1.12) / Math.max(speed, 9), 2) * (vf < -0.5 ? -1 : 1);
  }
  if (!c.ground) rate *= c.fall ? 0.75 : 0.35;
  c.yaw -= rate * dt;

  // tires pull the car's path around to where it points
  const hold = !c.ground ? (c.fall ? 3 : 0.25) : c.drift ? 2.5 : 9 * map.grip * map.grip;
  c.hold = lerp(c.hold ?? hold, hold, c.drift ? 1 : Math.min(1, dt * 5));
  const nfx = Math.sin(c.yaw), nfz = Math.cos(c.yaw);
  vf = c.vx * nfx + c.vz * nfz; vr = -c.vx * nfz + c.vz * nfx;
  const before = Math.hypot(vf, vr);
  vr *= Math.exp(-c.hold * dt);
  const lost = before - Math.hypot(vf, vr);
  if (vf > 0) vf += lost * (c.drift ? 0.93 : 0.8);      // most of the speed is kept, not scrubbed off
  c.slide = Math.atan2(vr, Math.max(4, Math.abs(vf)));

  // engine, nitro, brakes
  c.pad = Math.max(0, c.pad - dt);
  if (c.burning) { if (!input.nitro || c.nitro <= 0) c.burning = false; }
  else if (input.nitro && c.nitro > 0.08 && vf > 3) { c.burning = true; events?.push({ type: "nitro", car: c }); }
  if (c.burning) c.nitro = Math.max(0, c.nitro - dt / P.tank);
  else c.nitro = Math.min(1, c.nitro + dt * (0.012 + (c.drift && Math.abs(c.slide) > 0.12 ? 0.2 : 0)));
  let top = P.top * c.pace, push = P.push * c.pace;
  if (c.draft > 0) { top *= 1 + 0.05 * c.draft; push += 3 * c.draft; }
  if (c.drift) top *= 0.97;
  if (c.off) { top *= 0.58; push *= 0.8; }
  if (c.burning) { top *= NITRO_SPEED; push += NITRO_PUSH; }
  if (c.pad > 0) { top = Math.max(top, P.top * PAD_SPEED); push += PAD_PUSH; }
  const gas = c.burning || c.pad > 0 ? 1 : input.gas;
  c.gas = gas; c.brake = input.brake;
  if (c.ground) {
    if (vf <= top) vf += gas * push * Math.max(0, 1 - (Math.max(0, vf) / top) ** 1.7) * dt;
    else vf = Math.max(top, vf - (c.off ? 26 : 9) * dt);                       // over the limit (boost ran out, or on grass): ease down
    if (input.brake) vf = vf > 0.5 ? Math.max(0, vf - input.brake * 34 * map.grip * dt) : Math.max(-13, vf - input.brake * 11 * dt);
    if (!gas && !input.brake) vf = toward(vf, 0, (3 + Math.abs(vf) * 0.08) * dt);
    vf -= c.at.slope * 9 * dt * (Math.abs(vf) > 1 || gas ? 1 : 0);
  }
  c.vx = nfx * vf - nfz * vr; c.vz = nfz * vf + nfx * vr;
  c.x += c.vx * dt; c.z += c.vz * dt;
  if (map.sway && c.ground) { const q = track.swayAt(c.s) * dt; c.x -= c.at.tz * q; c.z += c.at.tx * q; }      // the plane leans

  // where that is on the track
  const was = c.s, p = track.locate(c.x, c.z, c.s);
  let ds = p.s - was;
  if (ds > track.length / 2) ds -= track.length; else if (ds < -track.length / 2) ds += track.length;
  c.prog += ds; c.s = p.s; c.d = p.d; c.at = p.at;

  // barriers
  const room = track.wallAt(c.s) - HALF_W;
  if (Math.abs(c.d) > room) {
    const side = Math.sign(c.d), nx = -p.at.tz * side, nz = p.at.tx * side, over = Math.abs(c.d) - room, vn = c.vx * nx + c.vz * nz;
    c.x -= nx * over; c.z -= nz * over; c.d = side * room;
    if (vn > 0) {
      c.vx -= nx * vn * 1.25; c.vz -= nz * vn * 1.25;
      const loss = 1 - clamp(vn / 70, 0.003, 0.4);
      c.vx *= loss; c.vz *= loss;
      if (vn > 2.5) { events?.push({ type: "wall", car: c, hard: clamp(vn / 22, 0, 1), side }); c.wallHit = 0.25; if (vn > 7) c.drift = 0; }
    }
    // help the nose back along the road
    const along = Math.atan2(p.at.tx, p.at.tz), off = turn(c.yaw, along);
    if (Math.abs(off) < 1.9) c.yaw += off * Math.min(1, dt * 5);
  }
  c.wallHit = Math.max(0, c.wallHit - dt);

  // up and down
  const floor = track.height(p.at, c.d) + track.lift(c.s, c.d);
  c.tilt = c.ground ? (track.lift(c.s + 0.7, c.d) - track.lift(c.s - 0.7, c.d)) / 1.4 : 0;
  if (Math.abs(c.tilt) > 0.5) c.tilt = 0;
  if (c.ground) {
    const rise = (floor - c.y) / dt;
    if (rise < c.vy - g * dt - 2.2 && speed > 12) { c.ground = false; c.air = 0; c.vy = Math.min(c.vy, Math.max(0, c.at.slope * speed) + g * 0.52) - g * dt;   // never thrown up wildly by a ramp's side
      c.y += c.vy * dt; }   // the road fell away
    else { c.vy = lerp(c.vy, clamp(rise, -30, 30), 0.3); c.y = floor; }
  } else {
    c.air += dt;
    if (c.fall) { const k = Math.hypot(c.vx, c.vz); if (k > 27) { c.vx *= 1 - (9 * dt) / k; c.vz *= 1 - (9 * dt) / k; } }     // a parachute slows him down
    c.vy -= g * dt; if (c.fall) c.vy = Math.max(c.vy, -c.fall);       // hanging from a parachute, or on thrusters
    c.y += c.vy * dt;
    if (c.y <= floor) { events?.push({ type: "land", car: c, hard: clamp(-c.vy / 14, 0, 1), air: c.fall ? 0 : c.air, dropped: !!c.fall }); c.fall = 0; c.y = floor; c.ground = true; c.vy = 0; }
  }
  c.speed = c.vx * nfx + c.vz * nfz;

  // boost pads
  for (const q of track.pads) if (c.ground && Math.abs(q.s - c.s) < 3 && Math.abs(q.d - c.d) < 2.6) { if (c.pad < PAD_TIME - 0.3) events?.push({ type: "pad", car: c }); c.pad = PAD_TIME; }
}

// Cars pushing each other: each is two circles, front and back.
const R = 1.05, HALF = 1.2;
// (only those in the same place)
export function bumpCars(cars, events) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      if (a.track !== b.track) continue;
      if (Math.abs(a.x - b.x) > 5 || Math.abs(a.z - b.z) > 5 || Math.abs(a.y - b.y) > 1.6) continue;
      for (const ea of [HALF, -HALF]) {
        for (const eb of [HALF, -HALF]) {
          const ax = a.x + Math.sin(a.yaw) * ea, az = a.z + Math.cos(a.yaw) * ea, bx = b.x + Math.sin(b.yaw) * eb, bz = b.z + Math.cos(b.yaw) * eb;
          let nx = bx - ax, nz = bz - az;
          const l = Math.hypot(nx, nz);
          if (l >= R * 2 || l < 1e-5) continue;
          nx /= l; nz /= l;
          const push = (R * 2 - l) / 2;
          // (a car driven somewhere else isn't pushed here: its owner's game does that, and this one gives way)
          const ka = a.net ? 0 : b.net ? 1.6 : 1, kb = b.net ? 0 : a.net ? 1.6 : 1;
          a.x -= nx * push * ka; a.z -= nz * push * ka; b.x += nx * push * kb; b.z += nz * push * kb;
          const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          if (rel <= 0) continue;
          const q = rel * 0.62;
          if (!a.net) { a.vx -= nx * q; a.vz -= nz * q; }
          if (!b.net) { b.vx += nx * q; b.vz += nz * q; }
          if (rel > 2) events?.push({ type: "bump", a, b, hard: clamp(rel / 16, 0, 1) });
        }
      }
    }
  }
}
