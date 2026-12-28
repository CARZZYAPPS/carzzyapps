// The opening scene before a football game: over the stadium, both teams running out of their tunnels
// and each team's star. Only for show: it has its own bodies and never touches the match.
import { depthChart, overall, teamRatings } from "./engine/data.js";
import { starsOf, XFACTORS } from "./engine/xfactors.js";
import { TUNNEL } from "./render/entrance.js";
import { Opening, matchupCard, teamCard, playerCard, route, ease, mix, own, wander, handheld } from "./ui/opening.js";

const POS_NAMES = { QB: "Quarterback", RB: "Running back", WR: "Wide receiver", TE: "Tight end", OL: "Offensive line", DL: "Defensive line", LB: "Linebacker", CB: "Cornerback", S: "Safety", K: "Kicker", P: "Punter" };
const SPEED = 7.4, ROW = 2.1;      // yards a second they run, and between two rows
const HYPE = ["pump", "leap", "lift", "point", "leap", "clap", "pump"];   // what they do for the crowd on the run (render/players.js)
const FACES = ["QB", "WR", "RB", "LB", "CB", "S", "DL", "TE"];   // who's most often the face of a team, when two are as good

// Eleven to run out: the star in front, then the best at each spot.
function squad(team, star) {
  const d = depthChart(team), out = [star];
  for (const [pos, n] of [["QB", 1], ["LB", 2], ["WR", 2], ["CB", 1], ["RB", 1], ["DL", 2], ["S", 1], ["TE", 1], ["OL", 3]]) for (const p of (d[pos] || []).slice(0, n)) if (!out.includes(p)) out.push(p);
  return out.slice(0, 11);
}
function starOf(team, pro) {
  if (pro) return pro;
  const rate = (p) => overall(p) - (FACES.includes(p.pos) ? FACES.indexOf(p.pos) * 0.4 : 20);
  return team.roster.filter((p) => !p.inj).sort((a, b) => rate(b) - rate(a))[0] || team.roster[0];
}

export class FootballOpening {
  // o: { home, away, title, sub, records (home and away, or null), pro (his player) and proSide, neutral, skip, audio, renderer }
  constructor(o) {
    this.o = o;
    const T = this.teams = [o.home, o.away], R = o.renderer, A = o.audio;
    this.stars = T.map((t, s) => starOf(t, s === o.proSide ? o.pro : null));
    const squads = T.map((t, s) => squad(t, this.stars[s]));
    this.bodies = Array.from({ length: 22 }, (_, i) => {
      const s = i < 11 ? 0 : 1, rp = squads[s][i % 11] || null;
      return { idx: i, team: s, who: rp, rp: null, x: 0, y: 0, z: 0, vx: 0, vz: 0, face: 0, state: "ok", stT: 0, anim: "", pos: rp?.pos || "", slot: "", hasBall: false };
    });
    this.ways = [1, -1].map((e) => route([[TUNNEL.x * e, (TUNNEL.z - 1) * e], [TUNNEL.x * e, 60 * e], [(TUNNEL.x - 2) * e, 48 * e], [6 * e, 30 * e], [2 * e, 8 * e], [0, -14 * e]]));
    const info = (s) => [o.records && `Record ${o.records[s]}`, `${teamRatings(T[s]).ovr} overall`].filter(Boolean).join(" · ");
    const who = (s) => {
      const p = this.stars[s], pro = p === o.pro && s === o.proSide, x = starsOf(T[s], pro ? p.id : null)[p.id];
      return playerCard(T[s], p, pro ? "Your player" : "Player to watch", [POS_NAMES[p.pos], `${overall(p)} overall`, x?.tier === "xf" ? `X-Factor: ${XFACTORS[x.id]?.name || "star"}` : x ? "Superstar" : ""].filter(Boolean).join(" · "));
    };
    R.setEntrances([o.away, -1], [o.home, 1]);
    this.show = new Opening([
      { id: "stadium", len: 5.2, fade: true, card: matchupCard(o.home, o.away, o.title, o.sub), start: () => { A.crowd(0.6); } },
      { id: "run", side: 1, len: 3.8, card: teamCard(T[1], "Visitors", info(1)), start: () => { if (o.neutral) A.cheer(0.7); else A.groan(); } },
      { id: "run", side: 0, len: 5.4, card: teamCard(T[0], "Home team", info(0)), start: () => { A.cheer(1); A.horn(); R.celebrate(0, 46, true); } },
      { id: "star", side: 1, len: 2.7, card: who(1), start: () => { R.calm(); } },
      { id: "star", side: 0, len: 2.7, card: who(0), start: () => { A.cheer(0.6); R.cheer(0.7); } },
    ], o.skip);
  }
  get canSkip() { return this.show.canSkip; }

  // One frame of it, for the renderer: { bodies, ball, film: { pos, look }, cut }, or null when it's over.
  frame(dt) {
    if (!this.show.update(dt)) return null;
    const { shot, t, cut } = this.show, upright = this.o.renderer.camera.aspect < 1;
    for (const b of this.bodies) b.rp = null;
    const film = this[shot.id](t, shot, upright);
    return { bodies: this.bodies, ball: { st: "dead", x: 0, y: -5, z: 0, vx: 0, vy: 0, vz: 0, holder: null }, film, cut };
  }

  // From above the rim of the stadium down toward the middle of the field.
  stadium(t, shot) {
    // the teams wait in front of their tunnels (drawing them now also keeps the cut to them from stuttering)
    for (const side of [0, 1]) this.run(0, { side, len: 1 }, false, 0);
    const k = ease(t, -1, shot.len + 1.5), a = -0.75 + k * 1.25, r = 112 - 74 * k;
    return { pos: [Math.sin(a) * r, 74 - 60 * k, Math.cos(a) * r], look: [0, 4 - 2 * k, 0] };
  }

  // Out of the tunnel in a loose pack behind their star, each at his own pace, most of them firing up the crowd at some point; the camera runs backward ahead of them.
  run(t, { side, len }, upright, speed = SPEED) {
    const e = side ? -1 : 1, way = this.ways[side], from = side ? 6 : 2.5;     // the visitors are already on their way
    for (let i = 0; i < 11; i++) {
      const b = this.bodies[side * 11 + i], row = Math.ceil(i / 2), s = i ? (i % 2 ? 1 : -1) : 0;
      const n = i + side * 11, at = (t1) => {
        const d = from + t1 * SPEED - row * ROW - (i ? own(n, 1) * 0.8 : 0) + wander(t1 * 0.8, n) * 0.35 + (i ? (own(n, 6) - 0.5) * 0.2 * t1 : 0), p = way(d), wide = ease(d, 3, 16), out = s * (0.8 + own(n, 2) * 0.3 + wide * (0.35 + own(n, 3) * 1.3)) + wander(t1 * 0.7, n + 0.5) * 0.3 * wide;     // they spread out once they're through the tunnel
        return [p.x + p.dz * out, p.z - p.dx * out, d];
      };
      const [x, z, d] = at(t), [x0, z0] = at(t - 0.05);
      if (d < 0.5 || !b.who) continue;     // still inside
      const vx = speed ? (x - x0) / 0.05 : 0, vz = speed ? (z - z0) / 0.05 : 0, p = way(d), face = speed ? Math.atan2(vx, vz) : Math.atan2(p.dx, p.dz), look = wander(t * 0.9, n * 3.1);
      const jog = speed ? { like: [own(n, 7), own(n, 8), own(n, 9)], act: this.hype(n, i, t, len) } : null, act = jog?.act;
      const gaze = act?.kind === "point" ? (act.left ? 0.6 : -0.6) : Math.abs(look) > 0.3 ? Math.sign(look) * 0.8 : 0;
      Object.assign(b, { rp: b.who, x, z, vx, vz, face, state: "ok", calm: false, jog, gazeAt: face + gaze });
    }
    const L = way(from + t * SPEED), k = t / len, far = (upright ? 9.5 : 6.8) - ease(k, 0.2, 1) * 2, off = e * (2.6 - k * 4.2);
    return handheld({ pos: [L.x + L.dx * far + L.dz * off, 1.25 + k * 0.5, L.z + L.dz * far - L.dx * off], look: [L.x - L.dx * 1.5, 1.7, L.z - L.dz * 1.5] }, t, 1.7);
  }

  // What player n is doing for the crowd right now, or null while he just runs. The star waits until the camera is close.
  hype(n, i, t, len) {
    if (i && own(n, 4) < 0.25) return null;
    const kind = i ? HYPE[(n * 3) % HYPE.length] : own(n, 10) < 0.5 ? "pump" : "point", long = kind === "leap" ? 0.95 : 1.3 + own(n, 11) * 0.7;
    const at = t - (i ? 0.5 + own(n, 5) * (len - 1.8) : len * 0.45);
    return at > 0 && at < long ? { kind, t: at, len: long, left: own(n, 12) < 0.5 } : null;
  }

  // The star walks up and stops, then looks up at the camera moving around him; a few teammates wait behind him.
  star(t, { side, len }, upright) {
    const e = side ? -1 : 1, at = [-9 * e, 22 * e], face = e > 0 ? Math.PI : 0, f = [Math.sin(face), Math.cos(face)];
    const walk = (t1) => (t1 < 1.5 ? -1.55 * (1 - t1 / 1.5) - 0.12 * Math.sin(t1 / 1.5 * Math.PI) : 0);      // a couple of easy steps
    [[0, 0], [1.9, -2.6], [-2, -2.9], [3.6, -4.6], [-3.9, -4.4]].forEach(([x, back], i) => {
      const b = this.bodies[side * 11 + i];
      const n = i + side * 5, d = back + (i && i !== 3 ? 0 : walk(t)), v = i && i !== 3 ? 0 : (walk(t + 0.03) - walk(t)) / 0.03, turn = face + (i ? (own(n, 1) - 0.5) * 0.6 - x * 0.05 : 0), w = wander(t * 0.7, n * 2.3);
      if (b.who) Object.assign(b, { rp: b.who, x: at[0] + f[1] * x + f[0] * d, z: at[1] - f[0] * x + f[1] * d, vx: f[0] * v, vz: f[1] * v, face: v > 0.2 ? face : turn, state: "ok", calm: true, jog: null, gazeAt: i ? turn + (w > 0.2 ? 0.7 : w < -0.2 ? -0.6 : 0) : face + (t < 1 ? -e * 0.45 : e * 0.32) });
    });
    const k = ease(t, -0.6, len + 0.6), a = face + e * (0.62 - k * 0.5), [far, up] = mix([4.4, 1.05], [3.3, 1.5], k), r = far * (upright ? 1.25 : 1);
    const off = upright ? 0 : 0.75;     // he stands to the right of his card
    return handheld({ pos: [at[0] + Math.sin(a) * r, up, at[1] + Math.cos(a) * r], look: [at[0] - Math.cos(a) * off, 1.42, at[1] + Math.sin(a) * off] }, t, 0.8);
  }

  end() { this.show.destroy(); this.o.renderer.setEntrances(); }
}
