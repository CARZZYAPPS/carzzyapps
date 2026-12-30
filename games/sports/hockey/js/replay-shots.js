// Shots in a replay. The tape has 30 pictures a second, too few to see a stick hit a puck, but it knows what happened next.
// So this works out the very moment each shot left, and in between the pictures puts the shooter, his stick and the puck
// where they were (render/strike.js draws the swing itself).
import { RINK } from "./engine/data.js";
import { insideRink } from "./engine/match.js";
import { smooth, rideOf } from "./render/strike.js";

const FPS = 30, BEFORE = 0.5, AFTER = 0.45, { GOAL, NET_W } = RINK;
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
// a spot next to him (x: to his left, z: ahead), on the ice
const spot = (b, face, h) => ({ x: b.x + Math.cos(face) * h.x + Math.sin(face) * h.z, z: b.z - Math.sin(face) * h.x + Math.cos(face) * h.z });

// Every shot on the tape: n (whose), i (the first picture after it), f (when the puck left, in pictures), k, face, hit (the puck, next to him).
export function findShots(tape) {
  const out = [];
  for (let i = 1; i < tape.length; i++) tape[i].bodies.forEach((q, n) => {
    const p = tape[i - 1].bodies[n], k = q.act?.k;
    if ((k !== "slap" && k !== "wrist") || !q.on || p.p !== q.p || (p.act?.k === k && p.act.t < q.act.t)) return;
    const P = tape[i].puck, known = P.fromX !== undefined && (P.by === q.p?.id || P.shot?.i === n), v = Math.hypot(P.vx, P.vz), late = q.act.t + 1 / 60;
    const x = known ? P.fromX : P.x - P.vx * late, z = known ? P.from : P.z - P.vz * late;      // or worked back from where it is now
    // when it left goes by how far it has got since, or it would jump ahead as it leaves the stick
    const f = i - clamp((known && v > 10 ? Math.hypot(P.x - x, P.z - z) / v : late) * FPS, 0.02, 0.98);
    const at = { x: mix(p.x, q.x, f - i + 1), z: mix(p.z, q.z, f - i + 1) }, dx = x - at.x, dz = z - at.z, c = Math.cos(q.face), s = Math.sin(q.face);
    const hit = { x: clamp(dx * c - dz * s, -1.3, 1.3), z: clamp(dx * s + dz * c, 0.3, 1.2) };
    out.push({ n, i, f, k, face: q.face, hit, hi: !!q.act.hi, puck: spot(at, q.face, hit), to: { x: P.x, y: P.y, z: P.z }, p: q.p });
  });
  return out;
}

// V: the match as it was at picture F (its bodies and puck are copies), a: the last picture before that.
export function showShots(V, shots, F, a) {
  for (const s of shots) {
    const t = (F - s.f) / FPS, b = V.bodies[s.n];
    if (t < -BEFORE || t > AFTER || b.p !== s.p || b.down > 0) continue;
    const now = F > s.i - 1 && F < s.i, slap = s.k === "slap", drawn = slap ? smooth(t, -0.46, -0.2) : smooth(t, -0.3, -0.12);
    if (t < 0) b.face = turnTo(now ? a.bodies[s.n].face : b.face, s.face, smooth(t, -0.16, 0)); else if (now) b.face = s.face;
    b.sh = { k: s.k, t, hit: s.hit, hi: s.hi, u: Math.max(drawn, b.wind >= 0 && b.slap === slap ? smooth(b.wind, 0, slap ? 0.5 : 0.22) : 0) };
    b.act = null; b.wind = -1;
    if (t >= 0 && now) { const k = (F - s.f) / (s.i - s.f), P = V.puck, to = s.to; Object.assign(P, { x: mix(s.puck.x, to.x, k), y: mix(0, to.y, k), z: mix(s.puck.z, to.z, k), owner: -1 }); }
    else if (t < 0 && (now || (V.puck.owner === s.n && t > -0.14))) {
      const at = spot(b, b.face, slap ? { x: s.hit.x, z: s.hit.z - rideOf(t) } : s.hit), P = V.puck, mine = a.puck.owner === s.n, w = mine ? smooth(t, -0.14, -0.034) : (F - s.i + 1) / (s.f - s.i + 1), from = now ? a.puck : P;
      Object.assign(P, { x: mix(from.x, at.x, w), y: mix(from.y, 0, w), z: mix(from.z, at.z, w) });
    }
  }
}

// How fast the close-up of a shot plays: it slows down as the stick comes forward, and stays that slow until the end.
// Speeding up again after the hit would make the puck look like it takes off by itself. t: seconds since it left.
export const closeUpSpeed = (t) => mix(0.08, 0.32, smooth(-t, 0.06, 0.2));

// Where to film a shot from: beside him, so the stick is seen bending, where nobody and nothing is in the way.
export function closeUpFrom(s, tape) {
  const me = tape[s.i].bodies[s.n], during = [-9, -4, 0, 5].map((n) => tape[clamp(s.i + n, 0, tape.length - 1)]), hand = me.p?.hand === "R" ? -1 : 1;
  let best = null, most = -9;
  for (const [x, z] of [[2.9, 0.75], [2.5, 1.9], [2.6, -0.6], [1.7, 2.9], [-2.6, 1.6], [-1.8, 2.8]]) {
    const at = spot(me, s.face, { x: hand * x, z }), dx = s.puck.x - at.x, dz = s.puck.z - at.z, q = { ...at };
    let room = insideRink(q, 0.5) ? -1 : 9;
    if (Math.abs(at.z) > GOAL - 0.4 && Math.abs(at.x) < NET_W + 0.5) room = -1;
    // the camera goes along with him, so what counts is where the others are from him, all through the shot
    for (const { bodies } of during) bodies.forEach((o, n) => {
      if (!o.on || n === s.n) return;
      const ox = o.x - bodies[s.n].x + me.x - at.x, oz = o.z - bodies[s.n].z + me.z - at.z, k = clamp((ox * dx + oz * dz) / (dx * dx + dz * dz), 0, 1);
      room = Math.min(room, Math.hypot(dx * k - ox, dz * k - oz));
    });
    if (room > 1.1) { best = q; break; }
    if (room > most) { most = room; best = q; }
  }
  return { x: best.x - me.x, z: best.z - me.z, lx: Math.sin(s.face) * 0.4 + Math.cos(s.face) * hand * 0.3, lz: Math.cos(s.face) * 0.4 - Math.sin(s.face) * hand * 0.3 };
}
