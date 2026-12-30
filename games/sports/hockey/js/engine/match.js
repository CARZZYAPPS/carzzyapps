// One hockey game: skating, puck physics, goalies, rules, clock, stats and the shootout.
// No rendering and no DOM, so it runs the same in the browser, on an online host and in Node tests.
// Units are yards and seconds. x is across the rink, z is along it, y is up.
import { clamp, dist, turnToward, angleDiff, mulberry32, gauss } from "../../../football/js/engine/util.js";
import { RINK, trapWidth, DEKE_TIME, DEKE_REACH, dekeCut, carrySide, netDepth, DROP_FALL, DRAW_WINDOW, DIFFICULTIES, CELLY, BUMPS, BENCH_Z, CELLIES, MATE_CELLIES, HUG, lineupOf, starOf, shooters, shortName } from "./data.js";
import { thinkSkater, thinkGoalie, toSpot, thinkShooter, chooseChanges, receive } from "./ai.js";

const { L, W, R, GOAL, BLUE, NET_W, NET_H, NET_D, GLASS_H, END_GLASS_H, NET_TOP } = RINK;
export const SLOTS = ["C", "LW", "RW", "LD", "RD", "G"];
const LINE_POS = ["C", "LW", "RW", "D", "D"];
const TRIP = 0.4;               // how often a poke from behind takes his feet out
const PERIOD = 1200;            // game seconds in a period
const OT_LEN = 300;
export const RULES = { penalties: true, offside: true, icing: true };
export const FOULS = { trip: "Tripping", hook: "Hooking", board: "Boarding", interfere: "Interference", charge: "Charging", delay: "Delay of game" };
const CHARGE = 7;            // how much faster than him a hit from behind has to be before it can be charging
const LIFT = 0.06;           // how often a high shot from his own half sails over the glass (low ones hardly ever do), and less when his team is short-handed: everybody clears it then
// how far a person winds up before the shot goes: a wrist shot (0.3 seconds, time for a second press) and a slap shot
export const WRIST_MAX = 0.42, SLAP_MAX = 0.85;   // a full wind-up (the shot bar is full)
const WIND = 1.4;              // how fast he winds up, per second
export const PASS_TAP = 0.16, PASS_MAX = 0.5;   // seconds holding pass: longer than a tap is a harder pass, up to the hardest
export const SWING = 0.13;     // seconds a slap shot takes to come down on the puck
export const SNAP = 0.12;      // and a wrist shot to sweep it forward, off the blade
const NO_INPUT = { mx: 0, mz: 0, sprint: false, pressed: new Set(), held: new Set() };

const newLine = () => ({ g: 0, a: 0, sog: 0, hit: 0, blk: 0, pim: 0, toi: 0, fow: 0, fol: 0, pm: 0, tk: 0, ppg: 0, sv: 0, sa: 0, ga: 0 });
const newTeamStats = () => ({ shots: 0, hits: 0, blocks: 0, fow: 0, pp: 0, ppo: 0, pim: 0, passes: 0, passOk: 0, takeaways: 0, posT: 0, breakaways: 0 });

// Keeps a circle of radius r inside the boards. Returns the wall's normal if it touched.
const BOARD_TOP = 1.17, GLASS_BOUNCE = 0.16;     // where the glass starts, and how much of its speed a puck keeps off it
const LYING = 1.75;      // how far his head is from his skates when he's down
export function insideRink(o, r = 0) {
  const w = W - r, l = L - r, c = R - r;
  const ax = Math.abs(o.x), az = Math.abs(o.z), sx = o.x < 0 ? -1 : 1, sz = o.z < 0 ? -1 : 1;
  const cx = W - R, cz = L - R;
  if (ax > cx && az > cz) {
    const dx = ax - cx, dz = az - cz, d = Math.hypot(dx, dz);
    if (d > c) {
      o.x = sx * (cx + dx / d * c); o.z = sz * (cz + dz / d * c);
      return { nx: -sx * dx / d, nz: -sz * dz / d };
    }
    return null;
  }
  if (ax > w) { o.x = sx * w; return { nx: -sx, nz: 0 }; }
  if (az > l) { o.z = sz * l; return { nx: 0, nz: -sz }; }
  return null;
}

export class Match {
  constructor(cfg) {
    this.cfg = { periodMin: 3, difficulty: 1, rules: RULES, playoff: false, shootoutGoalie: false, pro: null, human: [true, false], ...cfg };
    this.teams = [cfg.home, cfg.away];
    this.rng = mulberry32(cfg.seed ?? (Math.random() * 2 ** 31) | 0);
    this.human = [...this.cfg.human];
    this.celebrations = [null, null];   // the goal celebration each side's person picked (an id), or null for any
    this.score = [0, 0];
    this.byPeriod = [[0], [0]];
    this.period = 1;
    this.clock = PERIOD;
    this.time = 0;
    this.phase = "faceoff";
    this.pt = 0;                 // seconds in this phase
    this.events = [];
    this.stats = {};             // player id -> line
    this.tstats = [newTeamStats(), newTeamStats()];
    this.energy = {};            // player id -> 0..1
    this.box = [];               // { side, id, left, kind }
    this.delayed = null;         // a penalty waiting for the whistle
    this.off = [false, false];   // delayed offside
    this.line = [0, 0]; this.pair = [0, 0];
    this.pulled = [false, false];
    this.touches = [];           // recent puck carriers of the team in possession, for assists
    this.goals = [];             // scoring summary
    this.possession = -1;
    this.ctrl = [-1, -1];
    this.poked = [-9, -9];       // when each side's person last pressed poke, whoever they were on
    this.tend = [false, false];  // a person playing in net
    this.celly = -1;             // the last celebration, so the next is a different one
    this.changeT = 0;
    this.iced = -1;              // the team that iced it can't change lines
    this.so = null;
    this.over = false;
    this.lineups = [lineupOf(this.teams[0]), lineupOf(this.teams[1])];
    this.stars = {};
    for (const T of this.teams) for (const p of T.roster) { this.energy[p.id] = 1; const s = starOf(p); if (s) this.stars[p.id] = s; }
    this.bodies = [];
    for (let side = 0; side < 2; side++) for (let k = 0; k < 6; k++) this.bodies.push(this.newBody(side, k));
    this.puck = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, n: 0, by: null, side: -1, shot: null, pass: null, from: 0, still: 0 };
    this.fo = null;
    this.only = null;            // tutorial lessons: the spots each side has on the ice, like [[0, 3], []] (5 is the goalie)
    this.setFaceoff(0, 0, true);
  }

  newBody(side, k) {
    return { i: side * 6 + k, side, k, p: null, on: true, x: 0, z: 0, vx: 0, vz: 0, face: 0, act: null, wind: -1, passT: -1, down: 0, cool: 0, dekeT: 0, dekeDir: 1, dekeCd: 0, slap: false, swing: 0, fooled: 0, noTake: 0, tried: -1, blockT: 0, hitT: 0, change: null, ot: null, holdT: 0, ai: { t: 0 }, sprint: false, had: 0 };
  }

  // ---------------------------------------------------------------- small helpers
  get flip() { return this.period % 2 ? 1 : -1; }
  att(side) { return (side === 0 ? 1 : -1) * this.flip; }
  diff(side) { return this.human[side] || this.cfg.pro?.side === side ? DIFFICULTIES[2] : DIFFICULTIES[this.cfg.difficulty] || DIFFICULTIES[1]; }
  goalie(side) { return this.bodies[side * 6 + 5]; }
  isG(b) { return b.k === 5 && !this.pulled[b.side]; }
  // Nobody's in net: the extra skater is on, or the goalie is still on his way to the bench or back.
  emptyNet(side) { return this.pulled[side] || !!this.goalie(side).change; }
  // What the coach last asked for: the goalie out, even if he (or the extra skater) hasn't reached the bench yet.
  wantsOut(side) { const c = this.goalie(side).change; return c ? c.to === "extra" : this.pulled[side]; }
  team(side) { return this.bodies.slice(side * 6, side * 6 + 6); }
  skaters(side) { return this.team(side).filter((b) => b.on && !this.isG(b)); }
  star(b) { return b.p ? this.stars[b.p.id] : null; }
  st(p) { return this.stats[p.id] || (this.stats[p.id] = newLine()); }
  owner() { return this.puck.owner >= 0 ? this.bodies[this.puck.owner] : null; }
  emit(t, data) { this.events.push({ t, ...data }); if (this.events.length > 200) this.events.shift(); }
  drain() { const e = this.events; this.events = []; return e; }
  get rate() { return PERIOD / (this.cfg.periodMin * 60); }
  get isOT() { return this.period > 3; }
  boxed(side) { return this.box.filter((q) => q.side === side); }
  // skaters each side is allowed now
  strength(side) {
    const mine = Math.min(2, this.boxed(side).length), theirs = Math.min(2, this.boxed(1 - side).length);
    if (this.isOT && !this.cfg.playoff) return Math.min(5, 3 + theirs);
    return 5 - mine;
  }
  // skaters each side really has out there, not counting one on for the goalie
  manpower(side) { return this.isOT && !this.cfg.playoff ? this.skaters(side).length : this.strength(side); }
  onPP(side) { return this.strength(side) > this.strength(1 - side); }
  slotsFor(n) { return n >= 5 ? [0, 1, 2, 3, 4] : n === 4 ? [0, 1, 3, 4] : this.isOT ? [0, 1, 3] : [0, 3, 4]; }

  // The player due at a slot on the given line, skipping anyone in the box or already out there.
  playerFor(side, k, line, pair, used) {
    const Lp = this.lineups[side], pos = LINE_POS[k];
    const inBox = new Set(this.box.map((q) => q.id));
    const order = k <= 2 ? [0, 1, 2, 3].map((n) => Lp[pos][(line + n) % 4]) : [0, 1, 2].map((n) => Lp.D[((pair + n) % 3) * 2 + (k - 3)]);
    const rest = [...Lp.C, ...Lp.LW, ...Lp.RW, ...Lp.D];
    return [...order, ...rest].find((p) => p && !inBox.has(p.id) && !used.has(p.id)) || order[0];
  }

  setLines(side) {
    const on = this.slotsFor(this.strength(side)), used = new Set();
    for (let k = 0; k < 5; k++) {
      const b = this.bodies[side * 6 + k];
      b.on = on.includes(k) && (!this.only || this.only[side].includes(k));
      b.change = null;
      if (b.on) { b.p = this.playerFor(side, k, this.line[side], this.pair[side], used); used.add(b.p.id); }
    }
    const g = this.goalie(side);
    g.on = !this.only || this.only[side].includes(5);
    g.p = this.pulled[side] ? this.playerFor(side, 0, this.line[side] + 1, this.pair[side], used) : this.lineups[side].G[0];
  }

  // Coaches send out the freshest line that's due. A pro comes out with his own line.
  pickLines(side) {
    const e = (ps) => ps.reduce((s, p) => s + this.energy[p.id], 0) / ps.length;
    const Lp = this.lineups[side];
    const F = [0, 1, 2, 3].map((n) => e([Lp.C[n], Lp.LW[n], Lp.RW[n]]) - n * (this.onPP(side) ? 0.3 : 0.075));
    const D = [0, 1, 2].map((n) => e([Lp.D[n * 2], Lp.D[n * 2 + 1]]) - n * 0.06);
    this.line[side] = F.indexOf(Math.max(...F));
    this.pair[side] = D.indexOf(Math.max(...D));
  }

  // ---------------------------------------------------------------- faceoffs
  setFaceoff(x, z, first = false) {
    this.phase = "faceoff"; this.pt = 0; this.bumps = null;
    this.delayed = null; this.off = [false, false];
    for (let s = 0; s < 2; s++) {
      this.pulled[s] = this.wantsOut(s); this.goalie(s).change = null;      // the stoppage gives them time to finish the switch
      if (this.pulled[s] && this.clock > 200) this.pulled[s] = false;
      if (s !== this.iced && !first) this.pickLines(s);
      this.setLines(s);
    }
    this.iced = -1;
    const p = this.puck;
    Object.assign(p, { x, y: 1.1, z, vx: 0, vy: 0, vz: 0, owner: -1, by: null, side: -1, shot: null, pass: null, still: 0, out: false });
    p.zone = Math.abs(z) > BLUE ? (z * this.att(0) > 0 ? 0 : 1) : -1;      // it's in that zone already, so winning the draw there isn't bringing it in
    p.n++;
    this.touches = []; this.possession = -1;
    this.fo = { x, z, drop: 1.5 + this.rng() * 1.1, press: [null, null], early: [0, 0], dir: [null, null], dropped: false };
    for (const b of this.bodies) {
      const A = this.att(b.side);
      // u: toward the goal he attacks, w: his left
      let [u, w] = [[-0.95, 0], [-0.9, 4.6], [-0.9, -4.6], [-5.8, 3], [-5.8, -3], [0, 0]][b.k];
      let bx = x + w * A, bz = z + u * A;
      if (this.isG(b)) { bx = 0; bz = -A * (GOAL - 1.2); } else if (b.k === 5) { bx = x + 1.5 * A; bz = z - 6.5 * A; }
      Object.assign(b, { x: clamp(bx, -W + 0.9, W - 0.9), z: clamp(bz, -L + 1, L - 1), vx: 0, vz: 0, face: A > 0 ? 0 : Math.PI, act: null, wind: -1, passT: -1, down: 0, cool: 0, dekeT: 0, fooled: 0, blockT: 0, hitT: 0, ot: null, noTake: 0, holdT: 0, change: null, diveT: 0, fly: false, smother: false, play: false });
      b.ai = { t: 0 };
    }
    for (let s = 0; s < 2; s++) this.ctrl[s] = this.human[s] ? this.pickCtrl(s, true) : -1;
    this.emit("faceoff", { x, z, first });
  }

  pickCtrl(side, faceoff) {
    const pro = this.cfg.pro;
    if (pro && pro.side === side) return this.team(side).find((b) => b.on && b.p?.id === pro.id)?.i ?? -1;
    if (this.tend[side] && !this.pulled[side] && this.goalie(side).on) return side * 6 + 5;
    if (faceoff) return side * 6;
    let best = -1, d = 1e9;
    const lead = 0.35;
    for (const b of this.skaters(side)) {
      const q = dist(b.x, b.z, this.puck.x + this.puck.vx * lead, this.puck.z + this.puck.vz * lead) + (b.change ? 50 : 0);   // not somebody on his way off
      if (q < d) { d = q; best = b.i; }
    }
    return best;
  }
  // The pro is on the bench or in the box: the game can be sped up until his next shift.
  get proOff() { const pro = this.cfg.pro; return !!pro && this.phase !== "shootout" && !this.team(pro.side).some((b) => b.on && b.p?.id === pro.id); }

  // The referee holds the puck over the dot, then drops it. The first press after the drop is the draw: the sooner the
  // better. A press before the drop costs a little each time, but he can still press again.
  stepFaceoff(inputs, dt) {
    const f = this.fo, early = f.early ||= [0, 0];
    let waiting = false;
    for (let s = 0; s < 2; s++) {
      const c = this.bodies[s * 6];
      if (c.act && (c.act.t += dt) > 0.45) c.act = null;
      if (!this.human[s]) continue;
      const inp = inputs[s];
      if (Math.hypot(inp.mx, inp.mz) > 0.4) f.dir[s] = [inp.mx, inp.mz];
      if (this.ctrl[s] !== s * 6 || f.press[s] !== null) continue;
      if (["shoot", "pass", "check", "deke", "dekeL", "dekeR"].some((k) => inp.pressed.has(k))) {
        if (this.pt < f.drop) early[s]++;
        else { f.press[s] = this.pt - f.drop; c.act = { k: "poke", t: 0 }; }
      }
      waiting ||= f.press[s] === null;
    }
    // the referee lifts it a little, then throws it down
    const top = 1.1 + 0.1 * clamp((this.pt - f.drop) / 0.3 + 1, 0, 1);
    if (this.pt < f.drop) { this.puck.y = top; return; }
    if (!f.dropped) { f.dropped = true; this.emit("drop", {}); }
    const t = this.pt - f.drop;
    this.puck.y = t < DROP_FALL ? top * (1 - (t / DROP_FALL) ** 2) : 0.09 * Math.max(0, Math.sin(Math.min(1, (t - DROP_FALL) / 0.2) * Math.PI));   // and it bounces once
    if (t < DROP_FALL || (waiting && t < DRAW_WINDOW)) return;
    const v = [0, 1].map((s) => {
      const c = this.bodies[s * 6], base = (c.p.r.fo - 65) * 0.012 + gauss(this.rng) * 0.32;
      if (!this.human[s] || this.ctrl[s] !== s * 6) return base + (this.human[s] ? 0 : (this.cfg.difficulty - 1) * 0.12);
      return base + (f.press[s] === null ? -0.3 : 1.05 - f.press[s] * 1.3) - Math.min(0.75, early[s] * 0.25);
    });
    const win = v[0] >= v[1] ? 0 : 1, A = this.att(win);
    const w = this.bodies[win * 6], l = this.bodies[(1 - win) * 6];
    this.st(w.p).fow++; this.st(l.p).fol++; this.tstats[win].fow++;
    // It goes back to a teammate: the one he's steered toward, or a defenseman. Nobody else gets to it first, so winning means having it.
    const safe = this.skaters(win).filter((b) => b !== w && b.down <= 0 && (b.z - f.z) * A < 1.5), dir = this.human[win] && f.press[win] !== null && f.dir[win];
    const toward = (b) => (dir ? (b.x - f.x) * dir[0] + (b.z - f.z) * dir[1] : -(b.z - f.z) * A) / (dist(b.x, b.z, f.x, f.z) || 1) + this.rng() * 0.3;
    const to = safe.map((b) => [toward(b), b]).sort((p, q) => q[0] - p[0])[0]?.[1];
    const dx = to ? to.x - f.x : 0, dz = to ? to.z - f.z : -A, d = Math.hypot(dx, dz) || 1;
    Object.assign(this.puck, { y: 0, vx: dx / d * 12, vz: dz / d * 12, side: win, by: w.p.id, from: f.z, pass: to ? { to: to.i, from: w.i, at: this.time, draw: true } : null });
    for (const b of this.skaters(1 - win)) b.noTake = 1.1;
    w.noTake = 0.4;
    for (const b of [w, l]) b.act ||= { k: "poke", t: 0 };
    this.phase = "live"; this.pt = 0;
    this.emit("foWin", { side: win, id: w.p.id, drawn: [0, 1].map((s) => this.human[s] && this.ctrl[s] === s * 6) });
  }

  // ---------------------------------------------------------------- whistles, goals, periods
  whistle(why, x, z, side = -1, data = {}) {
    if (this.phase !== "live") return;
    this.phase = "whistle"; this.pt = 0;
    this.next = [x, z];
    const o = this.owner();
    if (o && !this.isG(o)) this.puck.owner = -1;
    this.puck.shot = null; this.puck.pass = null;
    this.emit("whistle", { why, side, ...data });
    if (this.delayed) this.givePenalty();
  }
  givePenalty() {
    const d = this.delayed;
    this.delayed = null;
    if (this.boxed(d.side).length >= 2) this.box.splice(this.box.findIndex((q) => q.side === d.side), 1);
    this.box.push({ side: d.side, id: d.id, left: 120, kind: d.kind });
    const s = this.st({ id: d.id });
    s.pim += 2;
    this.tstats[d.side].pim += 2;
    this.tstats[1 - d.side].ppo++;
    const A = this.att(1 - d.side);
    this.next = [this.puck.x < 0 ? -RINK.DOT_X : RINK.DOT_X, A * RINK.DOT_Z];
    this.emit("penalty", { side: d.side, id: d.id, kind: d.kind });
  }
  foul(b, kind) {
    if (!this.cfg.rules.penalties || this.delayed || this.phase !== "live" || this.so || !b.p) return;
    this.delayed = { side: b.side, id: b.p.id, kind };
    this.emit("delayed", { side: b.side, id: b.p.id, kind });
    const o = this.owner();
    if (!o || o.side === b.side) this.whistle("penalty", 0, 0, b.side);
  }
  nearDot(x, z) {
    const dots = [[0, 0]];
    for (const sx of [-1, 1]) for (const dz of [-RINK.DOT_Z, -RINK.NDOT_Z, RINK.NDOT_Z, RINK.DOT_Z]) dots.push([sx * RINK.DOT_X, dz]);
    return dots.reduce((a, d) => (dist(x, z, d[0], d[1]) < dist(x, z, a[0], a[1]) ? d : a));
  }

  goal(side) {
    const p = this.puck;
    if (this.phase !== "live" && this.phase !== "shootout") return;
    p.owner = -1;
    if (this.phase === "shootout") { this.endAttempt(true); return; }
    // the last player of the scoring team to touch it gets the goal
    const chain = this.touches.filter((t) => t.side === side).map((t) => t.id);
    const scorer = p.shot?.side === side ? p.shot.id : chain[chain.length - 1] || (this.team(side).find((b) => b.on && !this.isG(b)) || this.bodies[side * 6]).p.id;
    const as = [];
    for (let i = chain.length - 1; i >= 0 && as.length < 2; i--) if (chain[i] !== scorer && !as.includes(chain[i])) as.push(chain[i]);
    const S = this.st({ id: scorer });
    const pp = this.onPP(side), sh = this.onPP(1 - side), en = this.emptyNet(1 - side);
    S.g++; S.sog++;
    if (pp) { S.ppg++; this.tstats[side].pp++; }
    for (const a of as) this.st({ id: a }).a++;
    this.tstats[side].shots++;
    if (!en) { const g = this.st(this.goalie(1 - side).p); g.ga++; g.sa++; }
    if (!pp) for (const b of this.bodies) if (b.on && !this.isG(b)) this.st(b.p).pm += b.side === side ? 1 : -1;
    this.score[side]++;
    this.byPeriod[side][this.period - 1] = (this.byPeriod[side][this.period - 1] || 0) + 1;
    const info = { side, id: scorer, as, period: this.period, clock: this.clock, pp, sh, en, n: S.g, d: p.shot?.d || 0, mph: p.shot ? Math.round(p.shot.v * 2.045) : 0, oneTimer: !!p.shot?.oneTimer };
    this.goals.push(info);
    this.phase = "goal"; this.pt = 0;
    this.next = [0, 0];
    this.delayed = null;
    // a power-play goal ends the oldest minor
    if (pp) { const i = this.box.findIndex((q) => q.side === 1 - side); if (i >= 0) this.box.splice(i, 1); }
    // if the scorer has already gone off, whoever is closest to the puck celebrates
    const near = (b) => dist(b.x, b.z, p.x, p.z), sb = this.bodies.find((b) => b.on && b.p?.id === scorer) || this.skaters(side).sort((a, b) => near(a) - near(b))[0];
    for (const b of this.team(side)) if (b.on && b !== sb) b.act = { k: "cheer", t: -0.2 - this.rng() * 0.4, v: MATE_CELLIES[Math.floor(this.rng() * MATE_CELLIES.length)] };
    this.scorerBody = sb ? sb.i : -1;
    if (sb) this.startCelly(sb);
    this.emit("goal", info);
    if (this.isOT) this.sudden = true;
  }

  // ---------------------------------------------------------------- celebrating
  // How long play stops after a goal. Tutorial lessons skip the trip to the bench.
  get goalTime() { return this.only ? CELLY : CELLY + BUMPS; }
  choosesCelly(b) { return this.human[b.side] && (!this.cfg.pro || b.p?.id === this.cfg.pro.id); }
  // The scorer whose celebration this side can pick right now, or null.
  celebrating(side) {
    const b = this.bodies[this.scorerBody], on = this.phase === "goal" ? this.pt < CELLY - 0.4 : this.phase === "shootout" && this.so?.done === true;
    return on && b && b.side === side && b.act?.k === "cheer" && this.choosesCelly(b) ? b : null;
  }
  // Picked right after the goal ("celly0" and so on): once each time, starting over so there's long enough left to see it.
  pickCelly(inp) {
    for (const side of [0, 1]) {
      const a = [...inp[side].pressed].find((x) => /^celly\d+$/.test(x)), v = a ? +a.slice(5) : -1;
      const s = CELLIES[v] && !this.cellyPicked ? this.celebrating(side) : null;
      if (!s) continue;
      this.cellyPicked = true; this.celly = v;
      s.act = { k: "cheer", t: 0.9, v };
      if (this.so) { this.so.wait = Math.max(this.so.wait, CELLY - 0.9); continue; }
      this.pt = Math.min(this.pt, 0.9);
      // the others wait to pile in again
      for (const b of this.team(side)) if (b !== s && b.act?.k === "cheer") { b.act.t = Math.min(b.act.t, 0.9); if (b.act.v === HUG) b.act.v = MATE_CELLIES[0]; }
    }
  }
  startCelly(b) {
    let v = Math.floor(this.rng() * (CELLIES.length - 1));
    if (v >= this.celly && this.celly >= 0) v++;                   // never the same one twice in a row
    // unless the person playing picked one; in Be a Pro it's only for your own player
    const picked = this.choosesCelly(b) ? CELLIES.findIndex((c) => c.id === this.celebrations[b.side]) : -1;
    if (picked >= 0) v = picked;
    this.celly = v; this.cellyPicked = false;
    b.act = { k: "cheer", t: 0, v }; b.down = 0; b.wind = -1; b.dekeT = 0;
  }
  celebrate(b, dt) {
    const s = this.bodies[this.scorerBody], t = b.act.t;
    if (b === s) {
      const go = CELLIES[b.act.v]?.go, A = this.att(b.side), side = b.x < 0 ? -1 : 1;
      if (go === "glass") return this.skateTo(b, side * W, clamp(b.z, -GOAL + 12, GOAL - 12), true, dt, 0.7, side * Math.PI / 2);
      // away from the net first, where there's room
      if (t < 0.9) return this.skateTo(b, side * (W - 7), A * (GOAL - 13), true, dt);
      if (go === "curve") return this.skate(b, Math.sin(b.face - side * A * 0.5) * 0.6, Math.cos(b.face - side * A * 0.5) * 0.6, false, dt);
      if (go !== "slide") return this.skate(b, 0, 0, false, dt);
      b.vx *= 1 - 0.7 * dt; b.vz *= 1 - 0.7 * dt; b.x += b.vx * dt; b.z += b.vz * dt;
      insideRink(b, 1); this.outOfNet(b);
      return;
    }
    // the others leave him some room, then pile in
    const st = s.act?.t ?? 9, d = dist(b.x, b.z, s.x, s.z), look = Math.atan2(s.x - b.x, s.z - b.z);
    if (st > 2.2 && d < 1.5) { b.act.v = HUG; if (s.act) s.act.v = HUG; }
    this.skateTo(b, s.x, s.z, true, dt, st > 2.2 ? 1 : 3, d < 5 ? look : null);
  }
  // The scorer leads his line past the bench. They start just short of it: on TV the picture cuts to the bench too.
  startBumps() {
    const side = Math.floor(this.scorerBody / 6), dir = this.rng() < 0.5 ? 1 : -1, z = side === 0 ? BENCH_Z : -BENCH_Z;
    this.bumps = { side, dir };
    const line = this.skaters(side).sort((a, b) => (b.i === this.scorerBody) - (a.i === this.scorerBody));
    line.forEach((b, n) => Object.assign(b, { x: -W + 0.8, z: z - dir * (4.4 + n * 1.75), vx: 0, vz: dir * 4.3, face: dir > 0 ? 0 : Math.PI, down: 0, wind: -1, dekeT: 0, act: { k: "bump", t: 0, v: -dir } }));   // v: the hand on the bench's side, 1 for his left
  }

  endPeriod() {
    if (this.period >= 3 && this.score[0] !== this.score[1]) return this.finish();
    if (this.isOT && !this.cfg.playoff) return this.startShootout();
    this.phase = "intermission"; this.pt = 0;
    this.puck.owner = -1; this.delayed = null;
    this.emit("period", { period: this.period });
  }
  nextPeriod() {
    if (this.phase !== "intermission") return;
    this.period++;
    for (const id in this.energy) this.energy[id] = 1;
    this.byPeriod[0].push(0); this.byPeriod[1].push(0);
    this.clock = this.isOT && !this.cfg.playoff ? OT_LEN : PERIOD;
    this.pulled = [false, false]; for (const b of this.bodies) b.change = null;
    this.iced = -1;
    this.setFaceoff(0, 0);
    this.emit("periodStart", { period: this.period });
  }
  finish(viaSO = false) {
    this.phase = "final"; this.pt = 0; this.over = true;
    this.winner = this.score[0] > this.score[1] ? 0 : 1;
    this.viaSO = viaSO;
    this.emit("final", { winner: this.winner, ot: this.isOT, so: viaSO });
  }
  get periodName() { return this.so ? "SO" : this.period <= 3 ? ["1st", "2nd", "3rd"][this.period - 1] : this.period === 4 ? "OT" : `${this.period - 3}OT`; }

  // Ends the game with a result, for a forfeit or a quit.
  forfeit(side) { this.score[1 - side] = Math.max(this.score[1 - side], this.score[side] + 1); this.finish(); }

  // ---------------------------------------------------------------- shootout
  startShootout() {
    this.box = []; this.delayed = null; this.pulled = [false, false]; for (const b of this.bodies) b.change = null;
    this.so = { goals: [[], []], turn: 1, list: this.teams.map((T) => shooters(T).slice(0, 12).map((p) => p.id)), t: 0, wait: 1.6 };
    this.phase = "shootout"; this.pt = 0;
    this.emit("shootout", {});
    this.setAttempt();
  }
  setAttempt() {
    const so = this.so, side = so.turn;
    so.t = 0; so.wait = 1.5; so.done = null;
    for (const b of this.bodies) { b.on = false; b.act = null; b.down = 0; b.wind = -1; b.vx = b.vz = 0; b.ot = null; b.dekeT = 0; b.fooled = 0; b.holdT = 0; b.blockT = 0; b.cool = 0; b.noTake = 0; }
    const A = this.att(side), n = so.goals[side].length;
    const b = this.bodies[side * 6];
    b.on = true;
    b.p = this.teams[side].roster.find((p) => p.id === so.list[side][n % so.list[side].length]);
    Object.assign(b, { x: 0, z: -A * 1, face: A > 0 ? 0 : Math.PI, ai: { t: 0 } });
    const g = this.goalie(1 - side);
    g.on = true; g.p = this.lineups[1 - side].G[0];
    Object.assign(g, { x: 0, z: A * (GOAL - 1.6), face: A > 0 ? Math.PI : 0 });
    const p = this.puck;
    Object.assign(p, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: b.i, shot: null, pass: null, side, by: b.p.id });
    p.n++;
    this.ctrl = [-1, -1];
    if (this.human[side]) this.ctrl[side] = b.i;
    if (this.human[1 - side] && this.cfg.shootoutGoalie) this.ctrl[1 - side] = g.i;
    this.energy[b.p.id] = 1;
    this.emit("attempt", { side, id: b.p.id });
  }
  endAttempt(good) {
    const so = this.so;
    if (so.done !== null) return;
    so.done = good; so.wait = good ? CELLY : 2.2;
    so.goals[so.turn].push(good);
    const b = this.bodies[so.turn * 6];
    b.act = null;
    if (good) { this.scorerBody = b.i; this.startCelly(b); }
    this.puck.owner = this.puck.owner === b.i ? -1 : this.puck.owner;
    this.emit("soResult", { side: so.turn, good, id: b.p.id });
  }
  shootoutWinner() {
    const [a, b] = this.so.goals, ga = a.filter(Boolean).length, gb = b.filter(Boolean).length;
    if (a.length <= 3 && b.length <= 3 && (a.length < 3 || b.length < 3)) {
      if (ga > gb + (3 - b.length)) return 0;
      if (gb > ga + (3 - a.length)) return 1;
      return -1;
    }
    return a.length === b.length && ga !== gb ? (ga > gb ? 0 : 1) : -1;
  }
  stepShootout(dt, inputs) {
    const so = this.so;
    so.wait -= dt;
    if (so.done !== null) {
      this.moveAll(dt, inputs, true);
      this.stepPuck(dt);
      if (so.wait <= 0) {
        const w = this.shootoutWinner();
        if (w >= 0) { this.score[w]++; return this.finish(true); }
        so.turn = 1 - so.turn;
        this.setAttempt();
      }
      return;
    }
    if (so.wait > 0) return;
    so.t += dt;
    this.moveAll(dt, inputs, false);
    this.stepPuck(dt);
    if (so.done !== null) return;
    const A = this.att(so.turn), p = this.puck, o = this.owner();
    if (so.t > 11 || p.z * A > GOAL + 0.3 || (o && o.side !== so.turn)) return this.endAttempt(false);
    if (p.owner < 0 && (p.vz * A < 0.3 || p.shot === null)) this.endAttempt(false);
  }

  // ---------------------------------------------------------------- the main step
  step(dt, inputs = []) {
    dt = Math.min(dt, 0.05);
    const inp = [inputs[0] || NO_INPUT, inputs[1] || NO_INPUT];
    this.time += dt; this.pt += dt;
    if (this.phase === "goal" || this.phase === "shootout") this.pickCelly(inp);
    for (let s = 0; s < 2; s++) if (this.human[s] && inp[s].pressed.has("goalie")) this.playGoalie(s);
    if (this.phase === "final" || this.phase === "intermission") { this.glide(dt); return; }
    if (this.phase === "faceoff") return this.stepFaceoff(inp, dt);
    if (this.phase === "shootout") return this.stepShootout(dt, inp);
    if (this.phase === "whistle" || this.phase === "goal") {
      if (this.phase === "goal" && !this.only && !this.bumps && this.pt > CELLY && this.pt < CELLY + 0.5 && this.scorerBody >= 0) this.startBumps();
      this.moveAll(dt, inp, true);
      this.stepPuck(dt);
      if (this.pt > (this.phase === "goal" ? this.goalTime : 1.7)) {
        if (this.phase === "goal" && this.isOT) return this.finish();
        this.setFaceoff(...this.next);
      }
      return;
    }
    // live
    const g = dt * this.rate;
    this.clock -= g;
    for (const q of [...this.box]) {
      q.left -= g;
      if (q.left <= 0) { this.box.splice(this.box.indexOf(q), 1); this.release(q); }
    }
    const o = this.owner();
    if (o) this.tstats[o.side].posT += dt;
    for (const b of this.bodies) if (b.on && b.p) this.st(b.p).toi += g;
    this.tire(dt);
    this.moveAll(dt, inp, false);
    if (this.phase !== "live") return;
    this.stepPuck(dt);
    if (this.phase !== "live") return;
    this.checkLines();
    this.changeT -= dt;
    if (this.changeT <= 0) { this.changeT = 0.5; for (let s = 0; s < 2; s++) chooseChanges(this, s); }
    if (this.clock <= 0 && this.phase === "live") {
      this.clock = 0;
      // a shot already on its way counts
      if (!(this.puck.shot && this.time - this.puck.shot.at < 0.5)) this.endPeriod();
    }
  }

  // A penalized player comes back on from the box.
  release(q) {
    // in overtime nobody has to leave until the next whistle, so he makes it one more than are out there now
    const side = q.side, on = this.slotsFor(this.isOT && !this.cfg.playoff ? Math.min(5, this.skaters(side).length + 1) : this.strength(side));
    const b = on.map((k) => this.bodies[side * 6 + k]).find((x) => !x.on);
    if (!b) return;
    const roster = this.teams[side].roster;
    Object.assign(b, { on: true, p: roster.find((p) => p.id === q.id), x: W - 1.2, z: this.att(side) * 3 * -1, vx: -3, vz: 0, down: 0, act: null, wind: -1, change: null, ot: null });
    // how many each team has now, since a penalty ending doesn't always make it even
    this.emit("boxOpen", { side, us: this.manpower(side), them: this.manpower(1 - side) });
  }

  tire(dt) {
    const out = new Set();
    for (const b of this.bodies) {
      if (!b.on || !b.p || this.isG(b)) continue;
      out.add(b.p.id);
      const sp = Math.hypot(b.vx, b.vz);
      this.energy[b.p.id] = clamp(this.energy[b.p.id] - dt * (b.sprint && sp > 3 ? 1 / (15 + b.p.r.sta * 0.2) : sp > 2 ? 1 / 75 : -1 / 60), 0.05, 1);
    }
    for (const id in this.energy) if (!out.has(id)) this.energy[id] = Math.min(1, this.energy[id] + dt / 28);
  }

  glide(dt) { for (const b of this.bodies) if (b.on) this.skate(b, 0, 0, false, dt); this.stepPuck(dt); }

  moveAll(dt, inputs, dead) {
    for (const b of this.bodies) {
      if (!b.on) continue;
      if (b.act) { b.act.t += dt; if (b.act.t > (b.act.k === "cheer" ? CELLY + 0.5 : b.act.k === "bump" ? 9 : b.act.k === "save" || b.act.k === "dive" ? 0.75 : 0.45)) b.act = null; }
      for (const k of ["down", "cool", "dekeT", "dekeCd", "fooled", "noTake", "blockT", "hitT", "diveT"]) if (b[k] > 0) b[k] = Math.max(0, b[k] - dt);
      if (this.isG(b)) {
        const wide = b.diveT > 0 || b.act?.k === "dive" ? 0.3 : b.fly || b.smother || (b.act?.k === "save" && !b.act.hi) || this.puck.owner === b.i && !b.play ? 0.17 : 0;
        b.wide = (b.wide || 0) + clamp(wide - (b.wide || 0), -dt * 1.5, dt * 2.5);
      }
      if (b.down > 0) {
        this.skate(b, 0, 0, false, dt);
        // the rest of him stays inside the boards too
        const q = { x: b.x + Math.sin(b.fell || 0) * LYING, z: b.z + Math.cos(b.fell || 0) * LYING }, x = q.x, z = q.z;
        if (insideRink(q, 0.3)) { const ex = q.x - x, ez = q.z - z, k = Math.min(1, 6 * dt / (Math.hypot(ex, ez) || 1)); b.x += ex * k; b.z += ez * k; }
        continue;
      }
      if (dead) {
        if (b.act?.k === "cheer" && this.scorerBody >= 0 && !this.isG(b)) this.celebrate(b, dt);
        else if (b.act?.k === "bump") b.z += b.vz * dt;
        else this.skate(b, 0, 0, false, dt);
        continue;
      }
      const user = this.human[b.side] && this.ctrl[b.side] === b.i;
      if (b.fooled > 0 && !user) { this.skate(b, 0, 0, false, dt); continue; }   // he went for the deke
      if (b.change?.to) { if (this.puck.owner !== b.i) { this.goSwap(b, dt); continue; } }      // an extra skater with the puck gets rid of it first
      else if (b.change) { this.goChange(b, dt); continue; }
      if (user) this.control(b, inputs[b.side], dt);
      else if (this.isG(b)) thinkGoalie(this, b, dt);
      else if (this.phase === "shootout") thinkShooter(this, b, dt);
      else thinkSkater(this, b, dt);
      if (this.phase !== "live" && this.phase !== "shootout") return;
    }
    this.collide(dt, dead);
    for (let s = 0; s < 2; s++) if (this.human[s] && !dead) this.switchCtrl(s, inputs[s]);
  }

  // ---------------------------------------------------------------- skating
  topSpeed(b) {
    const e = this.energy[b.p.id] ?? 1;
    let v = 6.7 + b.p.r.spd * 0.036;
    if (this.star(b) === "jets") v += 0.45;
    v *= 0.84 + 0.16 * Math.min(1, e / 0.45);
    if (this.puck.owner === b.i) v *= 0.95;
    if (b.blockT > 0) v *= 0.35;
    if (b.wind >= 0) v *= this.human[b.side] ? 0.93 : 0.72;
    if (!this.human[b.side]) v *= this.diff(b.side).spd * (this.cfg.easy || 1);   // easy: the tutorial's slower opponents
    return v;
  }
  skate(b, mx, mz, sprint, dt, look = null) {
    const m = Math.hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }
    b.sprint = sprint;
    if (b.p) {
      const top = this.topSpeed(b) * (sprint ? 1 : 0.8);
      const tx = mx * top, tz = mz * top;
      const dx = tx - b.vx, dz = tz - b.vz, d = Math.hypot(dx, dz);
      const slowing = tx * b.vx + tz * b.vz < 0 || m < 0.1;
      // winding up, he glides: he keeps his speed unless he's steered the other way
      const glide = b.wind >= 0 && this.human[b.side] && tx * b.vx + tz * b.vz >= 0 && Math.hypot(tx, tz) < Math.hypot(b.vx, b.vz);
      const acc = glide ? 1.6 + m * 2.4 : b.down > 0 ? 5 : m < 0.1 ? 4.5 : (6 + b.p.r.acl * 0.075) * (slowing ? 1.35 : 1) * (0.92 + b.p.r.agi * 0.001);
      const s = Math.min(d, acc * dt);
      if (d > 1e-4) { b.vx += dx / d * s; b.vz += dz / d * s; }
    }
    b.x += b.vx * dt; b.z += b.vz * dt;
    const n = insideRink(b, 0.5);
    if (n) { const dot = b.vx * n.nx + b.vz * n.nz; if (dot < 0) { b.vx -= n.nx * dot; b.vz -= n.nz * dot; } }
    this.outOfNet(b);
    if (b.down <= 0) {
      const sp = Math.hypot(b.vx, b.vz);
      const want = look !== null ? look : m > 0.15 ? Math.atan2(mx, mz) : sp > 1.2 ? Math.atan2(b.vx, b.vz) : b.face;
      b.face = turnToward(b.face, want, dt * (b.wind >= 0 ? 15 : sp > 6 ? 6 : 9));      // he snaps around to shoot
    }
  }
  skateTo(b, x, z, sprint, dt, slop = 0.4, look = null) {
    const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
    if (d < slop) return this.skate(b, 0, 0, false, dt, look);
    // ease off so he stops on his spot instead of circling it
    const k = Math.min(1, d / 1.8);
    // steer against sideways drift
    const v = this.topSpeed(b) * k;
    let ex = dx / d * v - b.vx * 0.25, ez = dz / d * v - b.vz * 0.25;
    const e = Math.hypot(ex, ez) || 1;
    this.skate(b, ex / e * k, ez / e * k, sprint && d > 3, dt, look);
  }
  outOfNet(b) {
    const az = Math.abs(b.z), s = b.z < 0 ? -1 : 1;
    // A goalie who's down or stretched out needs more room to his sides, for his pads. No more than that, or shots from the side get in behind him.
    const w = (b.wide || 0) + (this.isG(b) && az > GOAL ? 0.12 : 0), r = 0.42 + w * Math.abs(Math.sin(b.face)), rx = 0.42 + w * Math.abs(Math.cos(b.face));
    if (az > GOAL - r && az < GOAL + NET_D + r && Math.abs(b.x) < NET_W + rx) {
      const front = az - (GOAL - r), back = GOAL + NET_D + r - az, sideD = NET_W + rx - Math.abs(b.x);
      const m = Math.min(front, back, sideD);
      if (m === front) { b.z = s * (GOAL - r); if (b.vz * s > 0) b.vz = 0; }
      else if (m === back) { b.z = s * (GOAL + NET_D + r); if (b.vz * s < 0) b.vz = 0; }
      else { b.x = (b.x < 0 ? -1 : 1) * (NET_W + rx); b.vx = 0; }
    }
  }
  // Nobody goes through anybody: not a man who's down, nor one on his way to the bench.
  collide(dt, dead) {
    const B = this.bodies;
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
      const a = B[i], b = B[j];
      if (!a.on || !b.on) continue;
      const down = a.down > 0 || b.down > 0, off = a.change || b.change;
      if (off && Math.max(Math.abs(a.x), Math.abs(b.x)) > W - 2.5) continue;      // at the bench door they squeeze by
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01, r = down ? 0.75 : a.side === b.side ? (dead ? 0.7 : 0.85) : 0.98;
      // a check that lands
      if (a.side !== b.side && !down && !off) {
        if (a.hitT > 0 && d < 1.25 && !this.isG(b)) { this.landHit(a, b); continue; }
        if (b.hitT > 0 && d < 1.25 && !this.isG(a)) { this.landHit(b, a); continue; }
      }
      if (d >= r) continue;
      const nx = dx / d, nz = dz / d, push = r - d;
      const ga = this.isG(a), gb = this.isG(b);
      const wa = down && !(a.down > 0 && b.down > 0) ? (a.down > 0 ? 0 : 1) : ga ? 0 : gb ? 1 : 0.5, wb = 1 - wa;
      a.x -= nx * push * wa; a.z -= nz * push * wa;
      b.x += nx * push * wb; b.z += nz * push * wb;
      const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (rel < 0) { const k = rel * 0.55; a.vx += nx * k * wa * 2; a.vz += nz * k * wa * 2; b.vx -= nx * k * wb * 2; b.vz -= nz * k * wb * 2; }
      // rubbing along an opponent costs speed
      if (a.side !== b.side && !down) {
        const tx = -nz, tz = nx, k = ((b.vx - a.vx) * tx + (b.vz - a.vz) * tz) * (1 - Math.exp(-dt * 5));
        a.vx += tx * k * wa; a.vz += tz * k * wa; b.vx -= tx * k * wb; b.vz -= tz * k * wb;
      }
    }
    // being pushed apart never puts anyone through the boards or into the net
    for (const b of B) if (b.on && !b.change) { insideRink(b, 0.5); this.outOfNet(b); }
  }

  // ---------------------------------------------------------------- things players do
  // Shooting, the puck is further out to the side, where he can lean on the stick.
  stickPoint(b, shooting = b.wind >= 0) {
    const out = {};
    const deke = dekeCut(b) * DEKE_REACH;
    const hand = (b.p?.hand === "R" ? -1 : 1) * carrySide(dekeCut(b));
    const fx = Math.sin(b.face), fz = Math.cos(b.face);
    // his left is (fz, -fx) with z forward
    const s = hand * (shooting ? 1.35 : 1) + deke, reach = shooting ? 0.72 : 0.95;
    out.x = b.x + fx * reach + fz * s;
    out.z = b.z + fz * reach - fx * s;
    return out;
  }
  // Which way he has to face to shoot at a spot in the net (ax: -1 to 1 across it), from where the puck is on his stick.
  shotLook(b, ax = 0) { const s = this.stickPoint(b, true); return Math.atan2(ax * (NET_W - 0.14) - s.x, this.att(b.side) * GOAL - s.z); }
  // How open the shooter is: 0 alone, 1 somebody is all over him.
  pressure(b) {
    let m = 9;
    for (const o of this.skaters(1 - b.side)) if (o.down <= 0) m = Math.min(m, dist(o.x, o.z, b.x, b.z));
    return clamp(1 - (m - 1) / 2.6, 0, 1);
  }

  shoot(b, { power = 0.3, ax = 0, ay = 0.4, oneTimer = false } = {}) {
    if (this.puck.owner !== b.i) return;
    const p = this.puck, A = this.att(b.side), r = b.p.r, star = this.star(b);
    const s = this.stickPoint(b, true);
    const gz = A * GOAL, d = dist(s.x, s.z, 0, gz);
    const slap = power > 0.45 || oneTimer;
    let v = 24 + r.shp * 0.075 + power * (6 + r.shp * 0.05) + (oneTimer ? 4 : 0);
    if (star === "cannon") v *= 1.1;
    const e = this.energy[b.p.id];
    // Aim at a spot in the net, then miss it by a bit: more from far away, under pressure or on the move.
    const sp = Math.hypot(b.vx, b.vz);
    let sig = (0.012 + (99 - r.sha) * 0.0007) * (1 + power * 0.45) * (1 + this.pressure(b) * 0.7) * (1 + (1 - e) * 0.35) * (1 + sp * 0.02) * (oneTimer ? 1.25 : 1);
    if (star === "sniper") sig *= 0.62;
    if (!this.human[b.side]) sig /= this.diff(b.side).aim;
    const tx = ax * (NET_W - 0.14) + gauss(this.rng) * sig * d;
    const ty = Math.max(0.03, ay * (NET_H - 0.12) + gauss(this.rng) * sig * d * 0.7);
    const dx = tx - s.x, dz = gz - s.z, h = Math.hypot(dx, dz) || 0.1, t = h / v;
    // all the way from his own half it can get away from him and clear the glass at the far end
    const sails = s.z * A < 0 && !this.so && !this.cfg.easy && this.rng() < clamp((ay - 0.1) * LIFT * 1.3, 0.005, LIFT) * (this.onPP(1 - b.side) ? 0.3 : 1);
    Object.assign(p, { x: s.x, z: s.z, y: 0.05, vx: dx / h * v, vz: dz / h * v, vy: (ty - 0.05) / t + 0.5 * 10.7 * t, owner: -1, side: b.side, by: b.p.id, pass: null, from: s.z, fromX: s.x });
    if (ty < 0.12) p.vy = 0;
    if (sails) p.vy = this.lift(h * (A * L - s.z) / dz / v, END_GLASS_H + 0.8 + this.rng() * 2);
    p.n++;
    // a screen makes it hard to pick up
    let screen = 0;
    const g = this.goalie(1 - b.side);
    for (const o of this.bodies) {
      if (!o.on || o === b || o === g) continue;
      const k = ((o.x - s.x) * dx + (o.z - s.z) * dz) / (h * h);
      if (k > 0.35 && k < 0.97 && Math.abs((o.x - s.x) * dz - (o.z - s.z) * dx) / h < 0.55) screen++;
    }
    const open = this.emptyNet(1 - b.side) || !g.on;
    p.shot = { id: b.p.id, side: b.side, i: b.i, v, at: this.time, d, power, oneTimer, screen: Math.min(2, screen), open, tx, ty };
    b.wind = -1; b.noTake = 0.4; b.ot = null;
    b.act = { k: slap ? "slap" : "wrist", t: 0, hi: ty > 0.55 };      // hi: a high one, so the stick finishes high
    b.face = Math.atan2(dx, dz);
    this.emit("shot", { side: b.side, i: b.i, id: b.p.id, v, power, oneTimer, d });
  }

  // Picks who a pass in this direction is meant for. Returns { b, x, z, v } or null.
  passTarget(b, dx, dz) {
    const m = Math.hypot(dx, dz);
    let best = null, bs = -1e9;
    if (m > 0.2) { dx /= m; dz /= m; } else { dx = Math.sin(b.face); dz = Math.cos(b.face); }
    for (const o of this.skaters(b.side)) {
      if (o === b || o.down > 0 || o.change) continue;
      const L1 = this.leadPass(b, o), ox = L1.x - b.x, oz = L1.z - b.z, d = Math.hypot(ox, oz) || 1;
      const cos = (ox * dx + oz * dz) / d;
      if (cos < 0.5) continue;
      const s = cos * 3 - d * 0.02 + this.laneOpen(b, L1.x, L1.z, b.side) * 0.5;
      if (s > bs) { bs = s; best = { b: o, ...L1 }; }
    }
    return best;
  }
  // hard: 0 to 1, how much harder than usual. A saucer pass floats, so it's slower; a hard one flies lower and faster.
  leadPass(b, o, hard = 0, saucer = false) {
    const s = this.stickPoint(b);
    let x = o.x, z = o.z, v = 20;
    for (let i = 0; i < 3; i++) {
      const d = dist(s.x, s.z, x, z);
      v = (saucer ? clamp(12.5 + d * 0.4, 14, 21) : clamp(15 + d * 0.5, 16, 27)) * (1 + hard * 0.45);
      const t = d / v;
      x = o.x + o.vx * t * 0.9 + Math.sin(o.face) * 0.6; z = o.z + o.vz * t * 0.9 + Math.cos(o.face) * 0.6;
    }
    const q = { x, z };
    insideRink(q, 0.6);
    return { x: q.x, z: q.z, v };
  }
  // 1: nobody near the lane, 0: somebody is standing in it.
  laneOpen(b, x, z, side) {
    const dx = x - b.x, dz = z - b.z, d2 = dx * dx + dz * dz || 1, d = Math.sqrt(d2);
    let m = 3;
    for (const o of this.skaters(1 - side)) {
      if (o.down > 0) continue;
      const k = clamp(((o.x - b.x) * dx + (o.z - b.z) * dz) / d2, 0, 1);
      if (k * d < 0.8) continue;
      const gap = dist(o.x, o.z, b.x + dx * k, b.z + dz * k) - k * d * 0.03;
      m = Math.min(m, gap);
    }
    return clamp((m - 0.5) / 1.8, 0, 1);
  }
  // saucer: it flies over sticks and comes down just before the teammate.
  pass(b, tgt, dx = 0, dz = 0, { hard = 0, saucer = false } = {}) {
    if (this.puck.owner !== b.i) return;
    const p = this.puck, s = this.stickPoint(b);
    let v = (saucer ? 16 : 17) * (1 + hard * 0.45);
    if (tgt && (hard || saucer)) tgt = { b: tgt.b, ...this.leadPass(b, tgt.b, hard, saucer) };
    if (tgt) { dx = tgt.x - s.x; dz = tgt.z - s.z; v = tgt.v * (this.cfg.easy ? 0.72 : 1); }
    const h = Math.hypot(dx, dz) || 1;
    let sig = 0.012 + (99 - b.p.r.pas) * 0.0011;
    if (this.star(b) === "playmaker") sig *= 0.5;
    const e = gauss(this.rng) * sig * (1 + this.pressure(b) * 0.6), c = Math.cos(e), q = Math.sin(e);
    const ux = (dx * c - dz * q) / h, uz = (dx * q + dz * c) / h;
    Object.assign(p, { x: s.x, z: s.z, y: 0, vx: ux * v, vz: uz * v, vy: 0, owner: -1, side: b.side, by: b.p.id, shot: null, pass: { to: tgt ? tgt.b.i : -1, from: b.i, at: this.time, star: this.star(b) === "playmaker", hard, saucer }, from: s.z, fromX: s.x });
    if (saucer) { p.y = 0.03; p.vy = clamp(10.7 * 0.8 * (tgt ? h / v : 0.7) / 2, 1.9, 4.4); }
    p.n++;
    b.noTake = 0.35; b.wind = b.passT = -1;
    b.act = { k: "pass", t: 0 };
    this.tstats[b.side].passes++;
    if (tgt && this.human[b.side] && !this.cfg.pro && !this.tend[b.side]) this.ctrl[b.side] = tgt.b.i;
    this.emit("pass", { side: b.side, i: b.i, v, hard: hard > 0.3, saucer });
  }
  // The pass button: a tap passes when it's let go, holding it makes the pass harder, and canceling keeps the puck.
  // A saucer pass (flip) works the same way. Returns true once the puck is gone.
  passing(b, inp, dx, dz, dt) {
    if (b.passT >= 0 && (inp.pressed.has("cancel") || inp.pressed.has("check"))) { b.passT = -1; inp.pressed.delete("check"); return false; }
    for (const k of ["pass", "saucer"]) if (inp.pressed.has(k)) { b.passT = 0; b.wind = -1; b.flip = k === "saucer"; }
    if (!(b.passT >= 0)) return false;
    if (inp.pressed.has("shoot")) { b.passT = -1; return false; }
    if (inp.held.has(b.flip ? "saucer" : "pass")) { b.passT = Math.min(PASS_MAX, b.passT + dt); return false; }
    this.pass(b, this.passTarget(b, dx, dz), dx, dz, { hard: b.passT <= PASS_TAP ? 0 : clamp((b.passT - PASS_TAP) / (PASS_MAX - PASS_TAP), 0.3, 1), saucer: !!b.flip });
    return true;
  }
  // A hard clear or dump-in.
  dump(b, x, z, v = 24, up = 2.6) {
    if (this.puck.owner !== b.i) return;
    this.pass(b, null, x - b.x, z - b.z);
    const p = this.puck, k = v / (Math.hypot(p.vx, p.vz) || 1);
    p.vx *= k; p.vz *= k; p.vy = up; p.y = 0.05; p.pass = null; p.dump = this.time;
    // hurried in his own end, now and then he puts it over the glass along the side
    if (this.isG(b) || this.cfg.easy || p.z * this.att(b.side) > -BLUE || !(Math.abs(p.vx) > 6)) return;
    const t = (W - p.x * Math.sign(p.vx)) / Math.abs(p.vx);
    if (Math.abs(p.z + p.vz * t) < L - R && this.rng() < (0.015 + this.pressure(b) * 0.03) * (this.onPP(1 - b.side) ? 0.3 : 1)) p.vy = this.lift(t, GLASS_H + 0.5 + this.rng());
  }
  // How fast it has to go up to be this high after t seconds.
  lift(t, y) { return y / t + 0.5 * 10.7 * t; }
  // Over the glass, or into the netting behind the goals. Straight from his own zone, that's a penalty.
  outOfPlay() {
    const p = this.puck, s = p.side, b = this.bodies.find((q) => q.p && q.p.id === p.by), z = p.from ?? p.z, x = p.fromX ?? p.x;
    if (b && b.side === s && !this.isG(b) && this.cfg.rules.penalties && !this.delayed && z * this.att(s) < -BLUE) this.delayed = { side: s, id: b.p.id, kind: "delay" };
    this.whistle("out", ...this.nearDot(x, z), s, { pen: !!this.delayed });
  }

  poke(b) {
    if (b.cool > 0 || b.down > 0) return;
    b.cool = 0.75;
    b.act = { k: "poke", t: 0 };
    const o = this.owner();
    if (!o || o.side === b.side) return;
    const d = dist(b.x, b.z, this.puck.x, this.puck.z);
    if (d > 2.0) return;
    const facing = Math.abs(angleDiff(b.face, Math.atan2(this.puck.x - b.x, this.puck.z - b.z)));
    let c = 0.42 + (b.p.r.def - o.p.r.hnd) * 0.007 - (d - 1) * 0.16 - facing * 0.09;
    if (o.dekeT > 0) c -= 0.34;
    if (this.star(b) === "thief") c += 0.13;
    if (this.star(o) === "dangler") c -= 0.1;
    if (o.wind >= 0) c += 0.12;
    if (this.cfg.easy && this.human[b.side]) c += 0.5;   // the tutorial
    if (this.isG(o) && !o.play) c = 0;
    // reaching from behind takes his feet out
    const behind = Math.cos(o.face) * (o.z - b.z) + Math.sin(o.face) * (o.x - b.x) > 0.5;
    // whether he gets the puck or not
    const trips = behind && !this.isG(o) && !this.cfg.easy && this.rng() < TRIP;
    if (!trips && this.rng() < clamp(c, 0.04, 0.75)) {
      const a = b.face + (this.rng() - 0.5) * 1.6;
      this.loose(Math.sin(a) * 6 + b.vx * 0.5, Math.cos(a) * 6 + b.vz * 0.5);
      this.puck.side = b.side; this.puck.by = b.p.id;
      o.noTake = 0.5;
      this.st(b.p).tk++; this.tstats[b.side].takeaways++;
      this.emit("steal", { side: b.side, i: b.i, id: b.p.id });
    } else {
      this.emit("poke", { side: b.side, i: b.i });
      if (trips) { this.knock(o, b.vx * 0.3, b.vz * 0.3, 1.3); this.foul(b, this.rng() < 0.8 ? "trip" : "hook"); }
    }
  }
  loose(vx, vz) {
    const p = this.puck;
    p.owner = -1; p.vx = vx; p.vz = vz; p.vy = 0; p.shot = null; p.pass = null; p.n++; p.from = p.z; p.fromX = p.x;
  }
  check(b) {
    if (b.cool > 0 || b.down > 0) return;
    b.cool = 0.95; b.hitT = 0.3;
    b.act = { k: "check", t: 0 };
    const fx = Math.sin(b.face), fz = Math.cos(b.face);
    // lean toward whoever is in front of him
    let t = null, bd = 3;
    for (const o of this.skaters(1 - b.side)) {
      const d = dist(o.x, o.z, b.x, b.z);
      if (d < bd && ((o.x - b.x) * fx + (o.z - b.z) * fz) / (d || 1) > 0.2) { bd = d; t = o; }
    }
    const dx = t ? (t.x - b.x) / bd : fx, dz = t ? (t.z - b.z) / bd : fz;
    b.vx += dx * 3.4; b.vz += dz * 3.4;
    this.energy[b.p.id] = Math.max(0.05, this.energy[b.p.id] - 0.035);
  }
  landHit(a, b) {
    a.hitT = 0;
    const p = this.puck, had = p.owner === b.i || this.time - b.had < 0.7;
    const rel = Math.hypot(a.vx - b.vx, a.vz - b.vz);
    let f = 0.42 + (a.p.r.chk - b.p.r.str) * 0.011 + (rel - 5) * 0.055 + (this.star(a) === "wrecker" ? 0.18 : 0);
    if (b.dekeT > 0) f -= 0.4;
    if (this.cfg.easy && this.human[a.side]) f += 0.5;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1;
    if (this.rng() > f) {        // he stays up, but it costs both some speed
      a.vx *= 0.4; a.vz *= 0.4; b.vx *= 0.75; b.vz *= 0.75;
      if (p.owner === b.i && this.rng() < 0.3) { this.loose(b.vx * 0.6 + dx / d * 2, b.vz * 0.6 + dz / d * 2); b.noTake = 0.35; }
      this.emit("bump", { side: a.side, i: a.i, x: b.x, z: b.z });
    } else {
      const big = f > 0.72 && rel > 6;
      this.knock(b, dx / d * (3 + rel * 0.45), dz / d * (3 + rel * 0.45), big ? 1.9 : 1.45);
      if (p.owner === b.i) this.loose(b.vx * 0.5 + (this.rng() - 0.5) * 4, b.vz * 0.5 + (this.rng() - 0.5) * 4);
      a.vx *= 0.5; a.vz *= 0.5;
      this.st(a.p).hit++; this.tstats[a.side].hits++;
      this.emit("hit", { side: a.side, i: a.i, id: a.p.id, big, x: b.x, z: b.z });
    }
    const behind = Math.sin(b.face) * dx / d + Math.cos(b.face) * dz / d > 0.75;
    const wall = W - Math.abs(b.x) < 1.6 || L - Math.abs(b.z) < 1.6;
    if (!had) { if (this.rng() < 0.4) this.foul(a, "interfere"); }
    else if (behind && wall) { if (this.rng() < 0.32) this.foul(a, "board"); }
    else if (behind && rel > CHARGE && this.rng() < 0.12) this.foul(a, "charge");      // only for running somebody over from behind at speed
  }
  // Which way he falls: the way he was hit, unless that would put him through the boards. Then he goes down along them.
  fallWay(b, vx, vz) {
    const h = Math.hypot(vx, vz) || 1, q = { x: b.x + vx / h * (LYING + 1), z: b.z + vz / h * (LYING + 1) }, n = insideRink(q, 0.3);
    if (!n) return Math.atan2(vx, vz);
    let s = -n.nz * vx + n.nx * vz;
    if (Math.abs(s) < 0.5) s = -n.nz * Math.sin(b.face) + n.nx * Math.cos(b.face);
    s = s < 0 ? -1 : 1;
    return Math.atan2(-n.nz * s + n.nx * 0.2, n.nx * s + n.nz * 0.2);
  }
  knock(b, vx, vz, t) {
    b.down = t; b.vx = b.vx * 0.4 + vx; b.vz = b.vz * 0.4 + vz; b.wind = -1; b.act = null; b.ot = null; b.dekeT = 0; b.fell = this.fallWay(b, vx, vz);
    if (this.puck.owner === b.i) this.loose(b.vx * 0.6, b.vz * 0.6);
  }
  deke(b, dir) {
    if (b.dekeCd > 0 || b.down > 0 || this.puck.owner !== b.i) return;
    b.dekeT = DEKE_TIME; b.dekeCd = 0.85; b.dekeDir = dir;
    const fx = Math.sin(b.face), fz = Math.cos(b.face);
    // a defender in front of him can bite and lean the wrong way
    for (const o of this.skaters(1 - b.side)) {
      const dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz) || 1;
      if (o.down > 0 || o.fooled > 0 || d > 4.2 || (dx * fx + dz * fz) / d < 0.3 || (this.human[o.side] && this.ctrl[o.side] === o.i)) continue;
      if (this.rng() > clamp(0.5 + (b.p.r.hnd - o.p.r.def) * 0.012 + (this.star(b) === "dangler" ? 0.2 : 0), 0.15, 0.85)) continue;
      o.fooled = 0.55; o.cool = Math.max(o.cool, 0.7); o.hitT = 0;
      o.vx -= fz * dir * 2.2; o.vz += fx * dir * 2.2;
    }
    this.energy[b.p.id] = Math.max(0.05, this.energy[b.p.id] - 0.03);
    this.emit("deke", { side: b.side, i: b.i, dir });
  }
  // The side with more room: away from the closest opponent, and never into the boards.
  openSide(b) {
    const lx = Math.cos(b.face), lz = -Math.sin(b.face);
    if (Math.abs(b.x) > W - 4 && Math.abs(lx) > 0.4) return b.x * lx > 0 ? -1 : 1;
    const o = this.skaters(1 - b.side).filter((q) => q.down <= 0).sort((p, q) => dist(p.x, p.z, b.x, b.z) - dist(q.x, q.z, b.x, b.z))[0];
    const s = o ? (o.x - b.x) * lx + (o.z - b.z) * lz : 0;
    return Math.abs(s) > 0.3 ? -Math.sign(s) : this.rng() < 0.5 ? 1 : -1;
  }
  block(b) {
    if (b.cool > 0 || b.down > 0) return;
    b.blockT = 0.8; b.cool = 1.1;
    this.emit("blockTry", { i: b.i });
  }

  // ---------------------------------------------------------------- a person's controls
  control(b, inp, dt) {
    const { mx, mz } = inp, has = this.puck.owner === b.i, A = this.att(b.side);
    if (this.isG(b)) return this.controlGoalie(b, inp, dt);
    if (has) {
      // One press is a wrist shot (it waits a moment for a second press, and holding it gives time to aim). Two are a slap shot.
      // Only a press made with the puck counts: not a button still down from a poke, or the last of several pokes.
      // Pokes come in bursts, so presses right after he wins the puck still belong to them, and only a pause ends the burst.
      const fresh = this.time - (b.ai.got ?? -9) < 0.9, late = this.time - this.poked[b.side] < (fresh ? 0.65 : 0.45), slap = !late && inp.pressed.has("slap");
      if (late && inp.pressed.has("shoot") && fresh) this.poked[b.side] = this.time;
      if (b.wind < 0 && !late && (slap || inp.pressed.has("shoot"))) { b.wind = 0; b.slap = false; b.swing = 0; }
      if (slap && b.wind >= 0 && !b.slap) { b.slap = true; b.swing = 0; }
      if (b.wind >= 0) {
        b.wind = Math.min(b.slap ? SLAP_MAX : WRIST_MAX, b.wind + dt * WIND);
        const swing = b.slap ? SWING : SNAP, go = b.swing > 0 || (!inp.held.has("shoot") && b.wind >= (b.slap ? SLAP_MAX : WRIST_MAX) - swing * WIND - 1e-6);
        if (go) b.swing = Math.min(1, b.swing + dt / swing);
        if (go && b.swing >= 1 - 1e-6) {
          const [ax, ay] = this.userAim(b, inp, A);
          this.skate(b, mx, mz, false, dt);
          return this.shoot(b, { power: b.slap ? SLAP_MAX : WRIST_MAX, ax, ay });
        }
      }
      const steered = Math.hypot(mx, mz) > 0.2;
      if (this.phase !== "shootout" && this.passing(b, inp, steered ? mx : Math.sin(b.face), steered ? mz : Math.cos(b.face), dt)) { /* it's on its way */ } else if (inp.pressed.has("dekeL") || inp.pressed.has("dekeR")) this.deke(b, inp.pressed.has("dekeL") ? 1 : -1);
      else if (inp.pressed.has("deke")) {
        // toward the stick, or to the other side each time
        const side = mx * Math.cos(b.face) - mz * Math.sin(b.face);
        this.deke(b, Math.abs(side) > 0.25 ? Math.sign(side) : -b.dekeDir);
      } else if (inp.pressed.has("check") && this.phase !== "shootout") {
        this.dump(b, Math.hypot(mx, mz) > 0.3 ? b.x + mx * 20 : Math.sign(b.x || 1) * W, Math.hypot(mx, mz) > 0.3 ? b.z + mz * 20 : A * L);
      }
    } else {
      b.wind = b.passT = -1;
      const coming = this.puck.owner < 0 && (this.puck.pass?.to === b.i || dist(b.x, b.z, this.puck.x, this.puck.z) < 5 && this.puck.side === b.side);
      const mate = this.owner()?.side === b.side ? this.owner() : null;
      if (inp.pressed.has("shoot")) {
        // Only a pass to him, or a rebound in front of their net, is something to shoot first touch. Any other loose puck he pokes at.
        const calm = this.time - this.poked[b.side], rebound = coming && !this.puck.pass && calm > 1.5 && dist(this.puck.x, this.puck.z, 0, A * GOAL) < 12;
        if (coming && calm > 0.45 && (this.puck.pass?.to === b.i || rebound)) { const [ax, ay] = this.userAim(b, inp, A); b.ot = { ax, ay, t: this.time }; } else if (!mate) { this.poked[b.side] = this.time; this.poke(b); }
      }
      if (b.ot && this.time - b.ot.t > (this.puck.pass ? 1.3 : 0.6)) b.ot = null;     // a loose puck has to be close when he presses
      if (inp.pressed.has("check")) this.check(b);
      if (["deke", "dekeL", "dekeR"].some((k) => inp.pressed.has(k)) && !mate) this.block(b);
      if (this.cfg.pro && mate && (inp.pressed.has("pass") || inp.pressed.has("saucer"))) { mate.ai.call = this.time; this.emit("call", { i: b.i }); }
      // he skates to a pass by himself while you aim: always with the mouse, and once you've called for a one-timer
      if (this.puck.pass?.to === b.i && (inp.mouse || b.ot || Math.hypot(mx, mz) < 0.2)) return receive(this, b, dt);
    }
    this.skate(b, mx, mz, inp.sprint && this.energy[b.p.id] > 0.08, dt, b.wind >= 0 ? this.shotLook(b, b.swing > 0 ? this.userAim(b, inp, A)[0] : 0) : null);
  }
  // Stick left or right picks the corner, forward goes high and back goes low. With no stick it finds the open side.
  // The mouse points at the spot itself (inp.aim), or anywhere else for the open side.
  userAim(b, inp, A) {
    if (inp.aim) return inp.aim;
    const g = this.goalie(1 - b.side);
    let ax = !inp.mouse && Math.abs(inp.mx) > 0.3 ? Math.sign(inp.mx) * 0.92 : null;
    if (ax === null) {
      const near = Math.abs(b.z - A * GOAL) || 1;
      const seen = b.x + (g.x - b.x) * near / (Math.abs(b.z - g.z) || 1); // where the goalie covers on the goal line
      ax = seen > 0 ? -0.8 : 0.8;
    }
    const f = inp.mouse ? 0 : inp.mz * A;
    return [ax, f > 0.55 ? 0.86 : f < -0.35 ? 0.05 : 0.42];
  }
  // Playing in net: into it, or back out to the skaters. A pro only plays his own position.
  playGoalie(side, on = !this.tend[side]) {
    if (this.cfg.pro?.side === side || this.so || this.phase === "final" || (on && this.emptyNet(side))) return;
    this.tend[side] = on;
    const g = this.goalie(side);
    g.fly = g.smother = false; g.diveT = 0;
    this.ctrl[side] = this.pickCtrl(side, this.phase === "faceoff");
    this.emit("tend", { side, on });
  }
  // Moving, the butterfly (held), diving to a side, poking, covering the puck and passing it out.
  controlGoalie(b, inp, dt) {
    const g = -this.att(b.side), p = this.puck, has = p.owner === b.i;
    if (has && b.play) return this.carryGoalie(b, inp, dt, g);
    if (has) {
      b.fly = false; b.vx *= 0.8; b.vz *= 0.8; b.holdT += dt;
      b.face = turnToward(b.face, g > 0 ? Math.PI : 0, dt * 6);
      const near = Math.min(99, ...this.skaters(1 - b.side).map((o) => dist(o.x, o.z, b.x, b.z)));
      const m = Math.hypot(inp.mx, inp.mz) > 0.2;
      if (this.passing(b, inp, m ? inp.mx : 0, m ? inp.mz : -g, dt)) { b.holdHigh = false; b.noTake = 0.6; return; }
      if (inp.pressed.has("check")) b.smother = true;
      if ((b.smother && b.holdT > 0.3) || b.holdT > (near < 3.6 ? 2.2 : 5)) { b.smother = false; return this.whistle("freeze", (b.x < 0 ? -1 : 1) * RINK.DOT_X, g * RINK.DOT_Z, b.side); }
      return;
    }
    b.smother = false; b.passT = -1;
    const dive = inp.pressed.has("dekeL") ? 1 : inp.pressed.has("dekeR") ? -1 : inp.pressed.has("deke") ? Math.sign(inp.mx * Math.cos(b.face) - inp.mz * Math.sin(b.face)) || 1 : 0;
    if (dive && b.cool <= 0) {
      b.diveT = 0.6; b.cool = 1.1; b.fly = false; b.act = { k: "dive", t: 0, off: dive };
      b.vx = Math.cos(b.face) * dive * 6; b.vz = -Math.sin(b.face) * dive * 6;
    }
    if (b.diveT > 0) {
      b.vx *= 1 - 3.4 * dt; b.vz *= 1 - 3.4 * dt;
      this.slideGoalie(b, dt);
      return;
    }
    const near = this.atNet(b, 4.2);
    b.fly = near && inp.held.has("fly");       // out of his net it's a sprint instead
    if (inp.pressed.has("check") && this.phase === "live" && p.owner < 0 && b.noTake <= 0 && p.y < 1 && Math.hypot(p.vx, p.vz) < 12 && dist(p.x, p.z, b.x, b.z) < 2.4 && Math.abs(p.z) < GOAL && this.atNet(b)) {
      this.gain(b, false);
      if (p.owner === b.i) b.smother = true;
      return;
    }
    this.moveGoalie(b, inp.mx, inp.mz, near ? (4.4 + b.p.r.agi * 0.012) * (b.fly ? 0.45 : 1) : inp.sprint ? 7 : 6, dt);
    if (inp.pressed.has("shoot") && !b.fly) { this.poked[b.side] = this.time; this.goaliePoke(b); }
  }
  // Out of his net a goalie can play the puck with his stick like anyone else: in front of his goal line up to center
  // ice, and behind it only in the trapezoid. b.play: it's on his stick, so it can be poked away and play goes on.
  atNet(b, r = 3.6) { return Math.abs(b.z) < GOAL && dist(b.x, Math.abs(b.z), 0, GOAL) < r; }
  canPlay(side, x, z) { return z * -this.att(side) > 0.5 && (Math.abs(z) < GOAL || Math.abs(x) < trapWidth(z)); }
  slideGoalie(b, dt) {
    const g = -this.att(b.side), p = this.puck, out = GOAL - b.z * g, loose = GOAL - p.z * g;
    // He only goes far out with the puck, or for a loose one not far away. Otherwise pointing up the ice would empty the net.
    if (p.owner !== b.i && out > (p.owner < 0 && loose < 18 && !this.so ? Math.max(6, loose + 1.5) : 6) && b.vz * g < 0) b.vz = 0;
    b.x += b.vx * dt; b.z += b.vz * dt;
    if (b.z * g < 0.6) { b.z = g * 0.6; b.vz = 0; }
    if (insideRink(b, 0.5)) { b.vx *= 0.9; b.vz *= 0.9; }
    if (this.puck.owner === b.i && Math.abs(b.z) > GOAL) { const w = trapWidth(b.z) - 0.3; b.x = clamp(b.x, -w, w); }
    this.outOfNet(b);
  }
  moveGoalie(b, mx, mz, v, dt) {
    const a = (this.atNet(b, 4.2) ? 26 : 14) * dt, has = this.puck.owner === b.i;
    b.vx += clamp(mx * v - b.vx, -a, a); b.vz += clamp(mz * v - b.vz, -a, a);
    this.slideGoalie(b, dt);
    // he watches the puck, but turns to skate when he's going somewhere
    const go = Math.hypot(b.vx, b.vz) > 2.5 && (has || !this.atNet(b, 4.2));
    if (go || !has) b.face = turnToward(b.face, go ? Math.atan2(b.vx, b.vz) : Math.atan2(this.puck.x - b.x, this.puck.z - b.z), dt * 8);
  }
  carryGoalie(b, inp, dt, g) {
    b.fly = b.smother = false; b.holdT += dt;
    const m = Math.hypot(inp.mx, inp.mz) > 0.2, dx = m ? inp.mx : 0, dz = m ? inp.mz : -g;
    if (this.passing(b, inp, dx, dz, dt)) { b.play = false; b.noTake = 0.6; return; }
    if (inp.pressed.has("check") && this.atNet(b)) { b.play = false; b.smother = true; b.holdT = 0; return; }
    if (inp.pressed.has("check") || (inp.pressed.has("shoot") && this.time - this.poked[b.side] > 0.7)) { b.play = false; this.dump(b, b.x + dx * 20, b.z + dz * 20, 27); b.noTake = 0.6; return; }
    this.moveGoalie(b, inp.mx, inp.mz, inp.sprint ? 6.4 : 5.6, dt);
  }
  goaliePoke(b) {
    if (b.cool > 0) return;
    b.cool = 1.2; b.act = { k: "poke", t: 0 };
    const o = this.owner();
    if (o && o.side !== b.side && dist(b.x, b.z, this.puck.x, this.puck.z) < 1.9 && this.rng() < (o.dekeT > 0 ? 0.2 : 0.55)) {
      this.loose((this.rng() - 0.5) * 8, this.att(b.side) * 7);
      this.puck.side = b.side; this.puck.by = b.p.id; o.noTake = 0.7;
      this.emit("steal", { side: b.side, i: b.i, id: b.p.id });
    }
  }
  switchCtrl(side, inp) {
    // the press that made a pass doesn't also switch players: you're the one it's going to
    const P = this.puck.pass, passed = P && this.puck.side === side && (P.to >= 0 || this.time - P.at < 0.05);
    if (this.phase === "shootout") return;
    if (this.cfg.pro?.side === side) { this.ctrl[side] = this.pickCtrl(side); return; }
    const o = this.owner(), c = this.bodies[this.ctrl[side]], press = inp.pressed.has("pass") || inp.pressed.has("saucer");
    if (this.tend[side]) this.ctrl[side] = this.pickCtrl(side);
    else if (o && o.side === side) { this.ctrl[side] = this.isG(o) ? this.ctrl[side] : o.i; }
    else if (!c || !c.on || c.change || this.isG(c) || c.down > 0.7) this.ctrl[side] = this.pickCtrl(side);
    else if (press && !passed) {
      const list = this.skaters(side).filter((b) => b !== c && b.down <= 0 && !b.change).sort((a, b) => dist(a.x, a.z, this.puck.x, this.puck.z) - dist(b.x, b.z, this.puck.x, this.puck.z));
      if (list[0]) { this.ctrl[side] = list[0].i; this.emit("switch", { side, i: list[0].i }); }
    }
    if (o && this.isG(o) && o.side === side && press) o.ai.outlet = [inp.mx, inp.mz];
    if (inp.pressed.has("change")) this.callChange(side);
    if (inp.pressed.has("pull")) this.pull(side, !this.wantsOut(side));
  }

  // ---------------------------------------------------------------- line changes
  benchZ(side) { return side === 0 ? 5 : -5; }
  callChange(side) {
    let n = 0;
    const fl = (this.line[side] + 1) % 4, dp = (this.pair[side] + 1) % 3;
    for (const b of this.skaters(side)) if (this.puck.owner !== b.i && !b.change && b.k < 5) { b.change = { line: fl, pair: dp }; n++; }
    this.line[side] = fl; this.pair[side] = dp;
    if (n) this.emit("change", { side });
  }
  goChange(b, dt) {
    const z = this.benchZ(b.side);
    // the puck came right to him: play on
    if (dist(b.x, b.z, this.puck.x, this.puck.z) < 2 && this.puck.owner !== b.i && this.owner()?.side !== b.side && Math.abs(b.x + W) > 4) { b.change = null; return; }
    this.skateTo(b, -W + 0.6, z + (b.k - 2) * 0.7, true, dt, 0.3);
    if (b.x < -W + 1.3 && Math.abs(b.z - z) < 4) {
      const used = new Set(this.team(b.side).filter((o) => o.on && o !== b).map((o) => o.p.id));
      const n = this.playerFor(b.side, b.k, b.change.line, b.change.pair, used);
      b.change = null;
      b.p = n; b.vx = 2.5; b.ai = { t: 0 };
    }
  }
  // Pulling the goalie: he skates to the bench and an extra skater comes on in his place. Sending him back works the same
  // way: the extra skater goes off first, then the goalie skates to his net. change.to on their body says where it's
  // headed: "extra" (the goalie going off), "goalie" (the extra skater going off) or "net" (the goalie going back in).
  pull(side, out) {
    if (this.wantsOut(side) === out || this.phase !== "live" || (this.isOT && !this.cfg.playoff)) return;
    const g = this.goalie(side);
    if (out && this.puck.owner === g.i) return;
    // called back before the switch was made: whoever is out there turns around
    if (this.pulled[side]) g.change = out ? null : { to: "goalie" };
    else {
      g.change = { to: out ? "extra" : "net" };
      this.tend[side] = false;
      Object.assign(g, { fly: false, smother: false, play: false, diveT: 0, act: null });
      if (this.ctrl[side] === g.i) this.ctrl[side] = this.pickCtrl(side);
    }
    this.emit("pull", { side, out });
  }
  goSwap(b, dt) {
    const side = b.side, z = this.benchZ(side), to = b.change.to, gs = -this.att(side);
    if (to === "goalie") this.skateTo(b, -W + 0.6, z, true, dt, 0.3);
    else if (to === "net") {
      this.skateGoalie(b, 0, gs * (GOAL - 1.2), dt);
      if (this.atNet(b, 2.5)) b.change = null;
      return;
    } else if (Math.abs(b.z) > GOAL - 0.5) return toSpot(this, b, 0, gs * (GOAL - 1.2), dt);      // around the net first
    else this.skateGoalie(b, -W + 0.6, z, dt);
    if (b.x > -W + 1.3 || Math.abs(b.z - z) > 2) return;
    this.pulled[side] = to === "extra";
    const used = new Set(this.team(side).filter((o) => o.on && o !== b).map((o) => o.p.id));
    b.p = to === "extra" ? this.playerFor(side, 0, this.line[side] + 1, this.pair[side], used) : this.lineups[side].G[0];
    Object.assign(b, { change: to === "extra" ? null : { to: "net" }, vx: 2.5, act: null, wind: -1, passT: -1, dekeT: 0, blockT: 0, hitT: 0, ot: null, ai: { t: 0 } });
  }
  // A goalie hurrying up or down the ice, not guarding anything.
  skateGoalie(b, x, z, dt) {
    const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 1, v = 9 * Math.min(1, (d + 0.6) / 2.5), a = 16 * dt;
    b.vx += clamp(dx / d * v - b.vx, -a, a); b.vz += clamp(dz / d * v - b.vz, -a, a);
    b.x += b.vx * dt; b.z += b.vz * dt;
    insideRink(b, 0.5); this.outOfNet(b);
    if (Math.hypot(b.vx, b.vz) > 0.5) b.face = turnToward(b.face, Math.atan2(b.vx, b.vz), dt * 8);
  }

  // ---------------------------------------------------------------- the puck
  stepPuck(dt) {
    const p = this.puck, o = this.owner();
    if (o) {
      o.had = this.time;
      const s = this.stickPoint(o), k = 1 - Math.exp(-dt * 22);
      if (this.isG(o) && !o.play) { p.x = o.x + Math.sin(o.face) * 0.4; p.z = o.z + Math.cos(o.face) * 0.4; p.y = o.holdHigh ? 0.7 : 0.1; }
      else {
        p.x += (s.x - p.x) * k; p.z += (s.z - p.z) * k; p.y = 0;
        const n = insideRink(p, 0.1);
        // carrying it over the line: the goalie gets a say first
        const gs = p.z < 0 ? -1 : 1, A = this.att(o.side);
        if (Math.abs(p.z) > GOAL - 0.1 && Math.abs(p.z) < GOAL + NET_D && Math.abs(p.x) < NET_W) {
          if (gs === A && !n && Math.abs(o.z) < GOAL) { p.z = gs * (GOAL - 0.12); this.stuff(o); } else p.x = Math.sign(p.x || 1) * (NET_W + 0.1);
        }
      }
      p.vx = o.vx; p.vz = o.vz; p.vy = 0;
      return;
    }
    const n = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vz) * dt / 0.3)), h = dt / n;
    for (let i = 0; i < n; i++) {
      if (this.movePuck(h)) break;
      if (this.phase === "live" || this.phase === "shootout" && this.so.done === null) { if (this.tryTouch()) break; }
    }
    // nobody can dig it out
    const sp = Math.hypot(p.vx, p.vz);
    p.still = sp < 0.3 && p.owner < 0 ? p.still + dt : 0;
    if (p.still > 6 && this.phase === "live") this.whistle("dead", ...this.nearDot(p.x, p.z));
  }
  stuff(o) {
    const g = this.goalie(1 - o.side), A = this.att(o.side), p = this.puck;
    const covered = g.on && !this.emptyNet(1 - o.side) && Math.abs(g.z) < GOAL && Math.abs(g.x - p.x) < 0.75 + (g.p.r.ref - 75) * 0.006 && Math.abs(g.z - p.z) < 2.2;
    p.owner = -1; o.noTake = 0.5; p.n++;
    p.shot = { id: o.p.id, side: o.side, i: o.i, v: 9, at: this.time, d: 0.5, power: 0, screen: 0 };
    p.side = o.side; p.by = o.p.id;
    this.emit("shot", { side: o.side, i: o.i, id: o.p.id, v: 9, power: 0, d: 0.5 });
    if (covered) this.saved(g, p.x - g.x, 0.1, 0.4);
    else { p.vz = A * 9; p.vx = 0; }
  }
  // Moves a loose puck one small step. Returns true if play stopped.
  movePuck(h) {
    if (this.puck.out) { this.flyOut(h); return false; }
    const p = this.puck, ox = p.x, oz = p.z, oy = p.y;
    p.x += p.vx * h; p.z += p.vz * h; p.y += p.vy * h;
    if (p.y > 0 || p.vy > 0) p.vy -= 10.7 * h;
    if (p.y <= 0) { p.y = 0; if (p.vy < -1.5) p.vy *= -0.32; else p.vy = 0; }
    const sp = Math.hypot(p.vx, p.vz);
    if (p.y < 0.05 && sp > 0) { const k = Math.max(0, 1 - (0.75 / sp + 0.13) * h); p.vx *= k; p.vz *= k; }
    // the net
    const s = p.z < 0 ? -1 : 1, a0 = oz * s, a1 = p.z * s;
    if (this.phase === "goal" || (this.so && this.so.done)) {  // lying in the back of the net
      // the netting soaks up the shot: it drops where it hit and stays in there
      if (a0 > GOAL && Math.abs(ox) < NET_W) {
        const deep = GOAL + netDepth(p.y) - 0.1, side = NET_W - 0.1;
        if (p.y > NET_H - 0.08) { p.y = NET_H - 0.08; p.vy = Math.min(0, p.vy * -0.1); }
        if (p.z * s > deep) { p.z = s * deep; p.vz *= -0.06; p.vx *= 0.25; }
        if (p.z * s < GOAL + 0.12) { p.z = s * (GOAL + 0.12); p.vz = 0; }
        if (Math.abs(p.x) > side) { p.x = Math.sign(p.x) * side; p.vx *= -0.06; p.vz *= 0.25; }
      }
    } else if (a0 <= GOAL && a1 > GOAL) {
      const k = (GOAL - a0) / (a1 - a0 || 1), x = ox + (p.x - ox) * k, y = oy + (p.y - oy) * k, ax = Math.abs(x);
      if (Math.abs(ax - NET_W) < 0.075 && y < NET_H + 0.05 || ax < NET_W && Math.abs(y - NET_H) < 0.06) {
        const v = Math.hypot(p.vx, p.vz);
        p.x = x; p.z = s * (GOAL - 0.05); p.vz *= -(0.35 + this.rng() * 0.3); p.vx = p.vx * 0.5 + (this.rng() - 0.5) * 9; p.vy *= -0.2;
        const was = p.shot; p.shot = null;
        this.emit("post", { side: was?.side ?? -1, x, z: p.z, v });
        if (this.so) this.endAttempt(false);
        return false;
      }
      if (ax < NET_W && y < NET_H) { p.x = x; p.z = s * (GOAL + 0.1); this.goal(this.att(0) === s ? 0 : 1); return true; }
    } else if (a1 > GOAL && a1 < GOAL + NET_D && Math.abs(p.x) < NET_W + 0.05 && p.y < NET_H) {
      // off the top, back or side of the net
      if (oy >= NET_H) { p.y = NET_H; p.vy = Math.abs(p.vy) * 0.3; p.vx *= 0.7; p.vz *= 0.7; }
      else if (a0 >= GOAL + NET_D) { p.z = s * (GOAL + NET_D); p.vz *= -0.3; } else { p.x = Math.sign(ox || 1) * (NET_W + 0.06); p.vx *= -0.3; }
    }
    // boards and glass
    const wx = p.x, wz = p.z, n = insideRink(p, 0.08);
    if (n && !this.so && this.phase !== "goal" && p.y > (Math.abs(p.z) > L - R ? END_GLASS_H : GLASS_H)) {
      p.out = true; p.x = wx; p.z = wz;
      if (Math.abs(p.z) > L - R && p.y < NET_TOP) { p.vx *= 0.1; p.vz *= 0.05; p.vy *= 0.2; }      // the netting catches it
      if (this.phase === "live") { this.outOfPlay(); return true; }
      return false;
    }
    if (n) {
      const d = p.vx * n.nx + p.vz * n.nz;
      if (d < 0) {
        // The glass gives, so a puck drops down dead in front of it. The boards send it back, a hard one with less of its speed.
        const glass = p.y > BOARD_TOP, e = glass ? GLASS_BOUNCE : clamp(0.6 - 0.012 * -d, 0.3, 0.52), rub = glass ? 1 - 0.2 * Math.min(1, -d / 12) : 0.94;
        p.vx -= (1 + e) * d * n.nx; p.vz -= (1 + e) * d * n.nz;
        p.vx *= rub; p.vz *= rub;
        if (glass && p.vy > 0) p.vy *= 0.4;
        if (-d > 4) this.emit("boards", { v: -d, x: p.x, z: p.z, glass: p.y > 1.2 });
        if (p.shot) { this.emit("wide", { side: p.shot.side }); p.shot = null; if (this.so) this.endAttempt(false); }
      }
    }
    return false;
  }

  // Over the glass and into the seats, where somebody gets a souvenir.
  flyOut(h) {
    const p = this.puck;
    if (p.y < 1.6) { p.vx = p.vy = p.vz = 0; return; }
    p.x += p.vx * h; p.z += p.vz * h; p.y += p.vy * h; p.vy -= 10.7 * h;
  }

  // Goalies, blocks, tips, catches and pickups.
  tryTouch() {
    const p = this.puck, sp = Math.hypot(p.vx, p.vz);
    for (let side = 0; side < 2; side++) {
      const g = this.goalie(side);
      if (!g.on || this.emptyNet(side) || g.tried === p.n || g.noTake > 0) continue;
      const gs = -this.att(side), d = dist(p.x, p.z, g.x, g.z);
      if (sp < 7 && p.y < 1 && d < 1.0 && Math.abs(p.z) < GOAL && this.atNet(g)) {
        // with room he keeps it on his stick
        const own = this.human[side] && this.ctrl[side] === g.i, near = Math.min(99, ...this.skaters(1 - side).map((o) => dist(o.x, o.z, g.x, g.z)));
        this.gain(g, false, this.phase === "live" && (own || near > 6)); return true;
      }
      // out of his net he stops it with his stick, even one coming hard around the boards
      if (this.phase === "live" && !this.atNet(g) && g.diveT <= 0 && !(p.shot && sp > 14) && sp < 22 && p.y < 0.4 && d < 1.35 && this.canPlay(side, p.x, p.z)) { this.gain(g, false, true); return true; }
      const along = ((g.x - p.x) * p.vx + (g.z - p.z) * p.vz) / (sp || 1);      // how far until it's level with him
      if (p.vz * gs > 0.01 && sp > 2 && along >= -0.25 && along < 2.5 && d < 4 && Math.abs(p.z) < GOAL) { g.tried = p.n; if (this.trySave(g, gs)) return true; }
    }
    let best = null, bd = 9;
    for (const b of this.bodies) {
      if (!b.on || this.isG(b) || b.down > 0 || b.noTake > (this.human[b.side] && this.ctrl[b.side] === b.i ? 0.2 : 0) || b.change && p.pass?.to !== b.i) continue;
      const bodyD = dist(p.x, p.z, b.x, b.z);
      if (bodyD > 2.2) continue;
      const shot = p.shot && b.side !== p.shot.side;
      if (shot && sp > 14) {           // get in front of it
        if (b.tried === p.n) continue;
        if (bodyD < (b.blockT > 0 ? 0.95 : 0.4) && p.y < 1.4) {
          b.tried = p.n;
          if (this.rng() < (b.blockT > 0 ? 0.88 : 0.5 + (b.p.r.def - 70) * 0.006)) {
            this.st(b.p).blk++; this.tstats[b.side].blocks++;
            const a = Math.atan2(-p.vx, -p.vz) + (this.rng() - 0.5) * 2.4;
            const v = sp * 0.22;
            this.loose(Math.sin(a) * v, Math.cos(a) * v);
            p.side = b.side;
            this.emit("block", { side: b.side, i: b.i, id: b.p.id });
            if (this.so) this.endAttempt(false);
            return true;
          }
        }
        continue;
      }
      if (p.shot && sp > 14) {         // a teammate's stick in front of the net can tip it
        if (b.tried !== p.n && bodyD < 0.9 && p.y < 0.7 && p.shot.d > 9 && b.i !== p.shot.i) {
          b.tried = p.n;
          if (this.rng() < 0.16 + b.p.r.hnd * 0.001) {
            const A = this.att(b.side), tx = (this.rng() - 0.5) * 2.5, dz = A * GOAL - p.z, h = Math.hypot(tx - p.x, dz) || 1;
            p.vx = (tx - p.x) / h * sp * 0.85; p.vz = dz / h * sp * 0.85; p.vy = this.rng() * 3;
            p.shot = { ...p.shot, id: b.p.id, i: b.i, at: this.time - 0.03, tip: true, d: h };
            p.n++; b.tried = p.n; p.by = b.p.id;
            this.addTouch(b);
            this.emit("tip", { side: b.side, i: b.i });
          }
        }
        continue;
      }
      const target = p.pass?.to === b.i;
      if (p.pass?.saucer && p.y > 0.1 && !target) {      // it's over his stick, but it can still hit him
        if (b.side !== p.side && bodyD < 0.42 && b.tried !== p.n) { b.tried = p.n; if (this.rng() < 0.6) { this.loose(p.vx * 0.2 + (this.rng() - 0.5) * 4, p.vz * 0.2 + (this.rng() - 0.5) * 4); p.side = b.side; return false; } }
        continue;
      }
      if (p.y > 0.6 || (p.y > 0.1 && !p.pass && this.time - (p.dump ?? -9) < 1)) continue;     // too high, or a dump-in on its way over him
      const s = this.stickPoint(b);
      const d = Math.min(dist(p.x, p.z, s.x, s.z), bodyD + 0.15);
      const mate = p.pass && p.side === b.side, you = this.human[b.side] && this.ctrl[b.side] === b.i;
      // the player somebody is controlling reaches further and rarely misses: a puck sliding right past you feels broken
      if (d > (you ? (target ? 1.7 : mate ? 1.1 : 1.4) : target ? 1.35 : mate ? 0.7 : 0.95)) continue;
      const rel = Math.hypot(p.vx - b.vx, p.vz - b.vz);
      if (rel > 13 && !target) {       // a hard puck he has to read
        if (b.tried === p.n) continue;
        b.tried = p.n;
        let c = you ? (mate || !p.pass ? 0.92 : 0.7) : mate || !p.pass ? 0.6 : 0.3 + (b.p.r.def - 70) * 0.007 - (rel - 13) * 0.012;
        if (p.pass?.star && !mate) c -= 0.14;
        if (this.rng() > c) {
          if (!mate && (you || this.rng() < 0.3)) { p.vx = p.vx * 0.5 + (this.rng() - 0.5) * 7; p.vz = p.vz * 0.5 + (this.rng() - 0.5) * 7; p.pass = null; p.side = b.side; p.n++; }
          continue;
        }
      } else if (target && b.tried !== p.n) {
        b.tried = p.n;
        if (this.rng() > (you ? 0.985 : 0.955) + (b.p.r.hnd - 75) * 0.002 - Math.max(0, rel - 22) * (p.pass.hard ? 0.011 : 0.02) && !b.ot) { p.vx = b.vx * 0.7 + p.vx * 0.2; p.vz = b.vz * 0.7 + p.vz * 0.2; p.pass = null; b.noTake = 0.22; continue; }
      }
      if (d < bd) { bd = d; best = b; }
    }
    if (best) { this.gain(best, true); return true; }
    return false;
  }

  addTouch(b) {
    if (this.touches.length && this.touches[0].side !== b.side) this.touches = [];
    const l = this.touches[this.touches.length - 1];
    if (!l || l.id !== b.p.id) this.touches.push({ id: b.p.id, side: b.side });
    if (this.touches.length > 4) this.touches.shift();
  }

  // play: a goalie taking it on his stick instead of holding it
  gain(b, skater, play = false) {
    const p = this.puck, wasPass = p.pass, side = p.side;
    if (this.delayed && this.delayed.side === b.side) { this.whistle("penalty", 0, 0, b.side); return; }
    if (this.off[b.side]) { this.offsideCall(b.side); return; }
    p.owner = b.i; p.side = b.side; p.by = b.p.id; p.shot = null; p.pass = null; p.y = 0; b.passT = -1;
    b.act = null; b.ai.t = 0; b.ai.got = this.time;
    this.addTouch(b);
    if (wasPass && side === b.side) { if (!wasPass.draw) this.tstats[side].passOk++; this.emit("catch", { side: b.side, i: b.i }); }
    else if (wasPass && side !== b.side) { this.tstats[b.side].takeaways++; this.st(b.p).tk++; this.emit("intercept", { side: b.side, i: b.i, id: b.p.id }); }
    else this.emit("pickup", { side: b.side, i: b.i });
    if (this.possession !== b.side) { this.possession = b.side; this.emit("possession", { side: b.side }); }
    if (!skater) { b.play = play; b.holdT = 0; b.holdHigh = false; if (this.so) this.endAttempt(false); return; }
    if (this.human[b.side] && !(this.cfg.pro?.side === b.side) && !this.tend[b.side]) this.ctrl[b.side] = b.i;
    if (b.ot && this.time - b.ot.t < 1.3) {
      const s = this.stickPoint(b);
      p.x = s.x; p.z = s.z;
      // the closer the press was to the puck, the better the shot
      const q = clamp(1 - (this.time - b.ot.t) * 0.9, 0.2, 1);
      this.shoot(b, { power: 0.35 + q * 0.5, ax: b.ot.ax, ay: b.ot.ay, oneTimer: true });
    }
  }

  // ---------------------------------------------------------------- goalies
  trySave(g, gs) {
    const p = this.puck, sh = p.shot, D = this.diff(g.side);
    const sp = Math.hypot(p.vx, p.vz), t = (GOAL - p.z * gs) / Math.max(0.1, p.vz * gs);
    const x = p.x + p.vx * t, y = p.y + p.vy * t - 5.35 * t * t;
    // going wide or over: let it go
    if (Math.abs(x) > NET_W + 0.12 || y > NET_H + 0.1) return false;
    const r = g.p.r, dx = ((p.x - g.x) * p.vz - (p.z - g.z) * p.vx) * gs / (sp || 1), off = -dx * gs; // how far to the side of him the shot passes, from any angle; his glove side is +
    const need = Math.abs(dx);
    const age = sh ? this.time - sh.at : 0.5;
    const skill = (r.ref - 78) * 0.0045 + (this.star(g) === "wall" ? 0.06 : 0) + (this.human[g.side] ? 0.012 : D.goalie) - (this.cfg.easy ? (this.human[g.side] ? -0.12 : 0.22) : 0);
    let react = 0.205 - (r.ref - 78) * 0.0018 + (sh?.screen || 0) * 0.05 + (sh?.tip ? 0.07 : 0);
    const hi = p.y > 0.55;
    const quick = hi ? (off > 0 ? r.glv : r.blk) : r.agi;
    const reach = (hi ? 0.52 : 0.62) + clamp(age - react, 0, 0.22) * (2.5 + (quick - 75) * 0.022) + skill;
    // a person in net: down in the butterfly he covers the ice but not the top corners, and a dive covers one side
    const own = this.human[g.side] && this.ctrl[g.side] === g.i, mine = !own ? 0 : g.diveT > 0 ? (off * g.act?.off > 0 ? 0.55 : -0.25) : g.fly ? (hi ? -0.22 : 0.2) : 0;
    const m = reach + mine - need + gauss(this.rng) * 0.155;
    if (this.cfg.debug) this.cfg.debug(need, reach, age);
    if (m < 0 || sh?.sure) { g.act = { k: "save", t: 0, off, hi, miss: true }; return false; }
    this.saved(g, dx, p.y, m);
    return true;
  }
  saved(g, dx, y, m) {
    const p = this.puck, sh = p.shot, gs = -this.att(g.side), sp = Math.hypot(p.vx, p.vz), r = g.p.r;
    const off = -dx * gs, hi = y > 0.55;
    g.act = { k: "save", t: 0, off, hi };
    if (sh && this.phase === "live") {
      const S = this.st(g.p); S.sa++; S.sv++;
      this.st({ id: sh.id }).sog++; this.tstats[sh.side].shots++;
    }
    const great = m < 0.13 && Math.abs(dx) > 0.42;
    this.emit("save", { side: g.side, i: g.i, id: g.p.id, great, hi, v: sp, glove: hi && off > 0 });
    if (this.so) { p.n++; p.shot = null; p.vx = (this.rng() - 0.5) * 8; p.vz = -gs * 5; this.endAttempt(false); return; }
    const hold = clamp(0.4 + (r.reb - 75) * 0.008 + (hi && off > 0 ? 0.35 : hi ? 0.05 : 0) - (sp - 28) * 0.012 + m * 0.35, 0.08, 0.92);
    if (this.rng() < hold) {
      p.vx = p.vz = 0;
      this.gain(g, false);
      g.holdHigh = hi;
    } else {
      // rebounds: a good goalie steers them to the corner
      const good = this.rng() < 0.35 + (r.reb - 60) * 0.012;
      const a = good ? (dx < 0 ? -1 : 1) * (1.1 + this.rng() * 0.4) : (this.rng() - 0.5) * 2;
      const v = 4 + sp * (0.1 + this.rng() * 0.12);
      p.x = g.x + (dx < 0 ? -0.3 : 0.3); p.z = g.z - gs * 0.7;
      this.loose(Math.sin(a) * v, -gs * Math.cos(a) * v);
      p.y = 0; p.side = g.side; g.tried = p.n; g.noTake = 0.35;
      this.emit("rebound", {});
    }
  }

  // ---------------------------------------------------------------- offside and icing
  checkLines() {
    const p = this.puck, o = this.owner();
    for (let s = 0; s < 2; s++) {
      const A = this.att(s), u = p.z * A;
      const ahead = this.skaters(s).filter((b) => b.z * A > BLUE + 0.45 && b !== o && !b.change);
      if (this.cfg.rules.offside) {
        if (u <= BLUE + 0.1) { this.off[s] = false; if (p.zone === s) p.zone = -1; }
        else if (p.zone !== s) {      // the puck just came in
          p.zone = s;
          if (ahead.length && p.side === s) { this.off[s] = true; if (o && o.side === s) return this.offsideCall(s); this.emit("offDelay", { side: s }); }
        }
        if (this.off[s] && !ahead.length) this.off[s] = false;
        if (this.off[s] && o && o.side !== s && u < BLUE + 2) this.off[s] = false;
      }
      if (this.cfg.rules.icing && !o && p.side === s && !p.shot && p.from * A < 0 && u > GOAL && Math.abs(p.z) > GOAL && p.y < 2.2 && this.strength(s) >= this.strength(1 - s) && this.possession === s && !this.off[s]) {
        const near = (side) => Math.min(...this.skaters(side).map((b) => dist(b.x, b.z, p.x, p.z)));
        if (near(1 - s) < near(s) + 3) { this.iced = s; return this.whistle("icing", (p.x < 0 ? -1 : 1) * RINK.DOT_X, -A * RINK.DOT_Z, s); }
        p.from = p.z;
      }
    }
  }
  offsideCall(s) { this.off[s] = false; this.whistle("offside", (this.puck.x < 0 ? -1 : 1) * RINK.DOT_X, this.att(s) * RINK.NDOT_Z, s); }

  // ---------------------------------------------------------------- saving and results
  snapshot() {
    const skip = new Set(["teams", "rng", "lineups", "stars", "events", "bodies", "cfg"]);
    const o = {};
    for (const k of Object.keys(this)) if (!skip.has(k)) o[k] = this[k];
    const { home, away, debug, ...cfg } = this.cfg;
    return JSON.parse(JSON.stringify({ ...o, cfg, rng: this.rng.get(), bodies: this.bodies.map((b) => ({ ...b, p: b.p?.id ?? null })) }));
  }
  static restore(snap, home, away) {
    const { cfg, rng, bodies, ...o } = JSON.parse(JSON.stringify(snap));
    const M = new Match({ ...cfg, home, away });
    Object.assign(M, o, { energy: { ...M.energy, ...o.energy } });      // someone who joined the team since is rested
    M.rng.set(rng);
    M.events = [];
    M.bodies = bodies.map((b) => ({ ...b, p: b.p ? M.teams[b.side].roster.find((p) => p.id === b.p) || M.lineups[b.side].C[0] : null }));
    return M;
  }
  // Three stars of the game: [{ id, side, line }]
  threeStars() {
    const all = [];
    this.teams.forEach((T, side) => T.roster.forEach((p) => {
      const s = this.stats[p.id];
      if (!s) return;
      const won = side === this.winner ? 1.2 : 0;
      const v = p.pos === "G" ? (s.sa > 5 ? (s.sv / s.sa - 0.88) * 30 + s.sv * 0.06 - s.ga * 0.4 + (s.ga ? 0 : 3) : -9) : s.g * 3 + s.a * 1.8 + s.sog * 0.15 + s.hit * 0.12 + s.blk * 0.2 + s.pm * 0.3;
      all.push({ id: p.id, side, name: shortName(p), v: v + won, line: s });
    }));
    return all.sort((a, b) => b.v - a.v).slice(0, 3);
  }
}
