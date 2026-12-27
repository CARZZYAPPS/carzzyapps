// The opening scene before a hockey game: the dark arena, both teams skating out under the spotlights
// and each team's star. Only for show: it has its own bodies and never touches the match.
import { RINK, POS_NAMES, STARS, overall, starOf, teamRatings } from "./engine/data.js";
import { Opening, matchupCard, teamCard, playerCard, route, ease, mix } from "../../football/js/ui/opening.js";

const SPEED = 7.6, GAP = 2.3, { L, W, GOAL } = RINK;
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
      return playerCard(T[s], p, p === o.pro ? "Your player" : "Player to watch", [POS_NAMES[p.pos], `${overall(p)} overall`, k && STARS[k].name].filter(Boolean).join(" · "));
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
    const { shot, t, cut } = this.show, V = Object.create(this.o.M), own = (key, value) => Object.defineProperty(V, key, { value });
    for (const b of this.bodies) b.on = false;
    const film = { ...this[shot.id](t, shot, upright), teams: shot.side === undefined ? this.o.M.teams : [this.o.M.teams[shot.side]], happy: shot.side === 0 ? 0.95 : 0.3 };
    own("phase", "opening"); own("bodies", this.bodies); own("pulled", [false, false]);
    own("puck", { x: 0, y: -5, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, hide: true });
    return { view: V, film, cut };
  }

  // Around the scoreboard and down to the ice.
  arena(t, shot) {
    const k = ease(t, -1, shot.len + 1.5), a = 0.5 + k * 1.5, r = 31 - 13 * k;
    return { pos: [Math.sin(a) * r * 0.62, 15.5 - 11.5 * k, Math.cos(a) * r], look: [0, 7.5 - 6 * k, 0], at: null };
  }

  // One behind the other from behind their net, the goalie first; the camera backs up ahead of them.
  skate(t, { side, len }, upright) {
    const way = this.ways[side], from = side ? 15 : 9;
    ORDER.forEach((k, n) => {
      const b = this.bodies[side * 6 + k], p = way(from + t * SPEED - n * GAP);
      Object.assign(b, { on: true, p: this.o.M.bodies[side * 6 + k].p, x: p.x, z: p.z, vx: p.dx * SPEED, vz: p.dz * SPEED, face: Math.atan2(p.dx, p.dz) });
    });
    const lead = way(from + t * SPEED - GAP), ahead = way(from + t * SPEED + (upright ? 9.5 : 6.5) + t * 0.5), k = t / len, e = this.end[side], lim = W - 1.2;
    return { pos: [Math.max(-lim, Math.min(lim, ahead.x + e * (3.4 - k * 1.4))), 1.35 + k * 1.2, Math.max(1 - L, Math.min(L - 1, ahead.z))], look: [lead.x, 1.1, lead.z], at: lead };
  }

  // The star in his spotlight, two teammates behind him; the camera moves around him slowly.
  star(t, { side, len }, upright) {
    const e = this.end[side], at = [-3 * e, 11 * e], face = e > 0 ? Math.PI : 0, f = [Math.sin(face), Math.cos(face)], star = this.stars[side], list = [star, ...this.o.M.bodies.slice(side * 6, side * 6 + 5).map((b) => b.p).filter((p) => p && p !== star)];
    const places = [[0, 0], [2.1, -2.7], [-2.2, -3]], goalie = star.pos === "G";
    places.forEach(([x, back], i) => {
      const p = list[i];
      if (p) Object.assign(this.bodies[side * 6 + (i || !goalie ? i : 5)], { on: true, p, x: at[0] + f[1] * x + f[0] * back, z: at[1] - f[0] * x + f[1] * back, vx: 0, vz: 0, face: face - x * 0.05 });
    });
    const k = ease(t, -0.6, len + 0.6), a = face + e * (0.6 - k * 0.5), [far, up] = mix([4.2, 0.95], [3.2, 1.35], k), r = far * (upright ? 1.25 : 1);
    const off = upright ? 0 : 0.7;     // he stands to the right of his card
    return { pos: [at[0] + Math.sin(a) * r, up, at[1] + Math.cos(a) * r], look: [at[0] - Math.cos(a) * off, 1.15, at[1] + Math.sin(a) * off], at: { x: at[0], z: at[1] } };
  }

  destroy() { this.show.destroy(); }
}
