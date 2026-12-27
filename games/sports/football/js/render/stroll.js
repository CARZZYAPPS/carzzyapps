// How people on the sideline get around (your pro and his teammates, the head coaches): they turn
// toward where they're going, walk there at their own pace, stop, and turn back to the game.
// Purely visual. PlayerModel.animate does the rest for a body marked `calm`.

const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// a fixed number from 0 to 1 for person i, a different one for each k
const own = (i, k) => { const v = Math.sin(i * 91.7 + k * 37.3) * 4375.5; return v - Math.floor(v); };

// Moves b toward (tx, tz). watch: the direction he looks when he stands (at the ball).
// far: he hurries when it's further than this. others: people he shouldn't walk through.
export function stroll(b, dt, tx, tz, watch, { far = 9, others = [] } = {}) {
  const w = b.stroll || (b.stroll = { go: false, wait: 0, sp: 0, t: own(b.idx, 1) * 9 });
  const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
  w.t += dt;
  // he sets off a moment after the others, once it's worth walking, and is happy with roughly there
  if (w.go) { if (d < 0.25) { w.go = false; w.wait = 0; } }
  else if (d > 2.4 + own(b.idx, 2) * 2) { w.wait += dt; if (w.wait > own(b.idx, 3) * 0.9) w.go = true; }
  else w.wait = 0;
  let room = 1;
  for (const o of others) {
    if (o === b || !o.stroll) continue;
    const ox = o.x - b.x, oz = o.z - b.z, od = Math.hypot(ox, oz);
    if (od > 1.7 || od < 0.01) continue;
    // someone is coming his way: he gets going too. Someone is right ahead of him: he slows down.
    if (!w.go && d > 0.6 && o.stroll.go && -(ox * o.vx + oz * o.vz) > 0.3 * od) w.go = true;
    if (w.go && d > 0.01 && (ox * dx + oz * dz) / (od * d) > 0.5) room = Math.min(room, clamp((od - 0.9) / 0.6, 0, 1));
  }
  w.fast = w.go && d > (w.fast ? far * 0.45 : far);
  const way = w.go ? Math.atan2(dx, dz) : watch;
  // turning: quick to start with, then easing into it, never a snap
  const off = wrap(way - b.face), most = w.fast ? 5 : 3.4;
  const want = clamp(off * 4.5, -most, most);
  w.spin = (w.spin || 0) + (want - (w.spin || 0)) * Math.min(1, dt * 9);
  b.face = wrap(b.face + w.spin * dt);
  // a steady pace of his own, eased in and out; he doesn't get going until he's mostly turned around
  const cruise = w.fast ? 4.2 + own(b.idx, 4) * 0.7 : 1.45 + own(b.idx, 4) * 0.45;
  const top = w.go ? Math.min(cruise, Math.sqrt(2 * 1.6 * Math.max(0, d - 0.1)) + 0.15) * clamp((Math.cos(off) + 0.15) / 0.95, 0, 1) * room : 0;
  const step = (top > w.sp ? 2.6 : 4) * dt;
  w.sp += clamp(top - w.sp, -step, step);
  if (w.sp < 0.02) w.sp = 0;
  const dir = d > 0.01 && w.go ? Math.atan2(dx, dz) : b.face;
  b.vx = Math.sin(dir) * w.sp; b.vz = Math.cos(dir) * w.sp;
  b.x += b.vx * dt; b.z += b.vz * dt;
  // eyes: on the ball when he stands. Walking, he looks where he's going and glances over at it.
  b.gazeAt = !w.go || Math.sin(w.t * 1.1) > -0.1 ? watch : way + wrap(watch - way) * 0.15;
}
