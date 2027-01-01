// The opening scene before a hockey game: the dark arena, both teams skating out under the spotlights
// and each team's star. Only for show: it has its own bodies and never touches the match.
import { RINK, POS_NAMES, STARS, overall, starOf, teamRatings, letterOf, LETTER_NAMES } from "./engine/data.js";
import { Opening, matchupCard, teamCard, playerCard, route, ease, mix, own, wander, handheld } from "../../football/js/ui/opening.js";

const SPEED = 7.6, GAP = 2.2, { L, W, GOAL } = RINK;
const ORDER = [5, 0, 1, 2, 3, 4];     // the goalie leads them out

export class HockeyOpening {
  // o: { M (the match), title, sub, records (home and away, or null), pro (his player), side (yours), neutral, skip, audio }
  constructor(o) {
    this.o = o;
    const { M, audio: A } = o, T = M.teams;
    this.bodies = M.bodies.map((b) => ({ ...b, on: false, act: null, vx: 0, vz: 0 }));
    this.stars = T.map((t, s) => (s === o.side && o.pro) || t.roster.filter((p) => !p.inj).sort((a, b) => overall(b) - overall(a))[0] || t.roster[0]);
    this.end = [0, 1].map((s) => -M.att(s));        // whose net is where
    // from the corner around behind their own net and up the ice
    this.ways = this.end.map((e) => route([[W - 3.4, GOAL - 5], [W - 5.2, GOAL + 1.2], [2, GOAL + 3], [-5.2, GOAL + 0.6], [-6.6, GOAL - 6], [-4, GOAL - 17], [0, GOAL - 32], [3, GOAL - 48]].map(([x, z]) => [x * e, z * e])));
    const info = (s) => [o.records && `Record ${o.records[s]}`, `${teamRatings(T[s]).ovr} overall`].filter(Boolean).join(" · ");
    const who = (s) => {
      const p = this.stars[s], k = starOf(p);
      return playerCard(T[s], p, p === o.pro ? "Your player" : "Player to watch", [POS_NAMES[p.pos], `${overall(p)} overall`, LETTER_NAMES[letterOf(T[s], p)], k && STARS[k].name].filter(Boolean).join(" · "));
    };
    this.show = new Opening([
      { id: "arena", len: 5.2, fade: true, card: matchupCard(T[0], T[1], o.title, o.sub), start: () => { A.playOrgan(); } },
      { id: "skate", side: 1, len: 3.8, card: teamCard(T[1], "Visitors", info(1)), start: () => { if (o.neutral) A.cheer(0.7); else A.boo(); } },
      { id: "skate", side: 0, len: 5.2, card: teamCard(T[0], "Home team", info(0)), start: () => { A.cheer(1); } },
      { id: "star", side: 1, len: 2.7, card: who(1) },
      { id: "star", side: 0, len: 2.7, card: who(0), start: () => { A.cheer(0.7); } },
    ], o.skip);
  }
  get canSkip() { return this.show.canSkip; }

  // One frame of it: { view (in place of the match), film (for the renderer: { pos, look, at, teams, happy }), cut }, or null when it's over.
  frame(dt, upright) {
    if (!this.show.update(dt)) return null;
    const { shot, t, cut } = this.show, V = Object.create(this.o.M), put = (key, value) => Object.defineProperty(V, key, { value });
    for (const b of this.bodies) b.on = false;
    const film = { ...this[shot.id](t, shot, upright), teams: shot.side === undefined ? this.o.M.teams : [this.o.M.teams[shot.side]], happy: shot.side === 0 ? 0.95 : 0.3 };
    put("phase", "opening"); put("bodies", this.bodies); put("pulled", [false, false]);
    put("puck", { x: 0, y: -5, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, hide: true });
    return { view: V, film, cut };
  }

  // Around the scoreboard and down to the ice.
  arena(t, shot) {
    const k = ease(t, -1, shot.len + 1.5), a = 0.5 + k * 1.5, r = 31 - 13 * k;
    return { pos: [Math.sin(a) * r * 0.62, 15.5 - 11.5 * k, Math.cos(a) * r], look: [0, 7.5 - 6 * k, 0], at: null };
  }

  // Out from behind their net in a loose line, the goalie first. Each skates his own way: his own gap, his own line, a few
  // hard strides and then a glide, a look around at the crowd. The camera backs up ahead of them until they've caught up with it.
  skate(t, { side, len }, upright) {
    const way = this.ways[side], from = side ? 21 : 18, at = (n, t1) => {
      const d = from + t1 * SPEED - n * GAP - (n ? (own(n, side) - 0.5) * 1.3 : 0) + wander(t1 * 0.9, n + side * 9) * 0.55, p = way(d), out = (n ? (n % 2 ? 0.75 : -0.75) : 0) * (0.6 + own(n, 3 + side) * 0.8) + wander(d * 0.16, n * 1.7 + side) * 0.45;
      return [p.x + p.dz * out, p.z - p.dx * out];
    };
    ORDER.forEach((k, n) => {
      const b = this.bodies[side * 6 + k], [x, z] = at(n, t), [x0, z0] = at(n, t - 0.05), vx = (x - x0) / 0.05, vz = (z - z0) / 0.05, face = Math.atan2(vx, vz), look = wander(t * 0.8, n * 3.3 + side);
      Object.assign(b, { on: true, p: this.o.M.bodies[side * 6 + k].p, x, z, vx, vz, face, calm: 0, drive: wander(t * 1.5, n * 5.1 + side * 2) > -0.25 ? 0.75 + own(n, 6) * 0.25 : 0, gaze: face + (Math.abs(look) > 0.35 ? Math.sign(look) * 0.75 : 0), up: 0.1 + own(n, 7) * 0.12 });
    });
    const k = t / len, near = ease(k, 0.1, 1), dist = (upright ? 9.5 : 7) - near * (upright ? 4.5 : 3.4), lead = at(0, t), next = at(1.6, t), ahead = way(from + t * SPEED + dist), lim = W - 1.2, off = -(2.3 + near * 0.3), clear = upright ? 0 : 1;     // to one side, so the card isn't over them
    const look = mix([lead[0], 1.15, lead[1]], [next[0], 1.1, next[1]], near * 0.6);
    look[0] -= ahead.dz * clear; look[2] += ahead.dx * clear;
    return handheld({ pos: [Math.max(-lim, Math.min(lim, ahead.x + ahead.dz * off)), 1.0 + k * 0.45, Math.max(1 - L, Math.min(L - 1, ahead.z - ahead.dx * off))], look, at: { x: lead[0], z: lead[1] } }, t, 1.6);
  }

  // The star glides up to his spot, then lifts his head; his teammates wait along the blue line behind him, none of them quite still.
  star(t, { side, len }, upright) {
    const e = this.end[side], at = [-3 * e, 9.2 * e], face = e > 0 ? Math.PI : 0, f = [Math.sin(face), Math.cos(face)], star = this.stars[side], list = [star, ...this.o.M.bodies.slice(side * 6, side * 6 + 5).map((b) => b.p).filter((p) => p && p !== star)];
    const places = [[0, 0], [2.0, -2.5], [-1.75, -2.75], [4.1, -2.65], [-3.6, -2.45]], goalie = star.pos === "G";
    const k = ease(t, -0.6, len + 0.6), a = face + e * (0.6 - k * 0.42), [far, up] = mix([4.0, 1.0], [2.9, 1.42], k), r = far * (upright ? 1.25 : 1), off = upright ? 0 : 0.7;     // he stands to the right of his card
    const pos = [at[0] + Math.sin(a) * r, up, at[1] + Math.cos(a) * r];
    const slide = (t1) => -1.7 * (1 - ease(t1, -0.9, 1.7));
    places.forEach(([x, back], i) => {
      const p = list[i], n = i + side * 5, d = i ? back + wander(t * 0.5, n) * 0.12 : slide(t), v = i ? 0 : (slide(t + 0.03) - slide(t)) / 0.03, turn = face + (i ? (own(n, 2) - 0.5) * 0.5 - x * 0.05 : wander(t * 0.6, n) * 0.06);
      const cam = Math.atan2(pos[0] - at[0], pos[2] - at[1]), w = wander(t * 0.7, n * 2.3);
      if (p) Object.assign(this.bodies[side * 6 + (i || !goalie ? i : 5)], { on: true, p, x: at[0] + f[1] * x + f[0] * d, z: at[1] - f[0] * x + f[1] * d, vx: f[0] * v, vz: f[1] * v, face: turn, calm: 1 + (i ? Math.floor(own(n, 4) * 3) : goalie ? 0 : side), drive: 0,
        gaze: i ? turn + (w > 0.2 ? 0.6 : w < -0.3 ? -0.5 : 0) : face + Math.atan2(Math.sin(cam - face), Math.cos(cam - face)) * ease(t, 0.7, 1.4) * 0.8, nod: i ? Math.max(0, wander(t * 0.4, n * 4.4)) * 0.3 : 0.34 * (1 - ease(t, 0.5, 1.25)) });
    });
    return handheld({ pos, look: [at[0] - Math.cos(a) * off, 1.2 + k * 0.16, at[1] + Math.sin(a) * off], at: { x: at[0], z: at[1] } }, t, 0.8);
  }

  destroy() { this.show.destroy(); }
}
