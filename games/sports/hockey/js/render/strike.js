// How a shot looks: where the blade goes, moment by moment, and how much the stick bends. It's worked out from the time
// before or after the puck leaves, so the blade is exactly on the puck when it goes, at full speed and in slow motion.
import { SWING, SNAP } from "../engine/match.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TOUCH = 0.66;        // how far into a slap shot's swing the blade meets the ice, behind the puck
const BEHIND = 0.4;        // how far behind the puck that is
const BEND = { slap: 0.17, wrist: 0.1 };     // how far the middle of the shaft bows, in meters

// The shot a body is taking, or null. k: slap or wrist, u: how far back he has drawn it, d: how far it has come forward
// again (0 to 1), t: seconds since the puck left (-1 before that). b.sh is a replay's, which knows when it left.
// eta: seconds until a pass he's waiting to hit gets to him.
export function strikeOf(b, has, eta = 9) {
  if (b.down > 0) return null;
  const s = b.sh;
  if (s) return s.t >= 0 ? { k: s.k, u: 1, d: 1, t: s.t, hit: s.hit } : { k: s.k, u: s.u, d: clamp(1 + s.t / (s.k === "slap" ? SWING : SNAP), 0, 1), t: -1, hit: s.hit };
  if (b.wind >= 0) return b.slap ? { k: "slap", u: smooth(b.wind, 0, 0.5), d: b.swing || 0, t: -1 } : { k: "wrist", u: smooth(b.wind, 0, 0.22), d: b.swing || 0, t: -1 };
  if (b.act?.k === "slap" || b.act?.k === "wrist") if (!(b.ot && !has && b.act.t >= 0.3)) return { k: b.act.k, u: 1, d: 1, t: b.act.t };
  return b.ot && !has ? { k: "slap", u: 0.75, d: clamp(1 - eta / SWING, 0, 1), t: -1 } : null;
}

const curve = (out, a, bx, by, bz, cx, cy, cz, e) => {
  const p = (1 - e) * (1 - e), q = 2 * e * (1 - e), r = e * e;
  return out.set(a.x * p + bx * q + cx * r, a.y * p + by * q + cy * r, a.z * p + bz * q + cz * r);
};
const from = { x: 0, y: 0, z: 0 };
// Where the blade is. H: where it is when it hits the puck. hand: 1 if he shoots left, -1 right.
export function bladeAt(out, { k, u, d, t }, hand, H) {
  if (t >= 0) {            // through the puck, low toward the net first, then up
    const e = 1 - (1 - clamp(t / (k === "slap" ? 0.25 : 0.21), 0, 1)) ** 1.8;
    return k === "slap" ? curve(out, H, H.x - hand * 0.05, H.y, H.z + 0.75, -hand * 0.55, 1.5, 1.05, e) : curve(out, H, H.x, H.y, H.z + 0.6, hand * 0.05, 0.72, 1.35, e);
  }
  if (k === "wrist") { const back = u * (1 - d ** 1.6); return out.set(H.x + hand * 0.06 * back, H.y, H.z - 0.46 * back); }      // along the ice, the puck on it all the way
  const x = H.x + hand * 0.05, z = H.z - BEHIND;
  if (d >= TOUCH) { const e = (d - TOUCH) / (1 - TOUCH); return out.set(x + (H.x - x) * e, H.y, z + BEHIND * e); }
  from.x = H.x + (hand - H.x) * u; from.y = 1.85 * u; from.z = H.z + (-0.7 - H.z) * u;
  return curve(out, from, hand * (0.5 + 0.55 * u), 0.15 * u + H.y, z - 1.1 * u, x, H.y, z, (d / TOUCH) ** 1.15);
}
// How far the shaft bows toward the net, in meters. It loads as the blade drags on the ice and digs in behind the puck,
// whips straight as the puck goes, and shivers a little.
export function bendAt({ k, d, t }) {
  const load = t < 0 ? (k === "slap" ? smooth(d, TOUCH - 0.02, 0.97) : smooth(d, 0.15, 0.9)) : Math.exp(-t / 0.035) * Math.cos(t * 75);
  return BEND[k] * load;
}
