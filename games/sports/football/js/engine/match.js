// The match engine: rules, clock, downs, play setup, CPU play calling and stats.
// It has no rendering code, so it also runs headless (tests and simulations).
import { clamp, lerp, dist, gauss, mulberry32, pick, weightedPick, chance, fmtClock, ordinal } from "./util.js";
import { overall, depthChart, chosenSpots, DIFFICULTIES, TD_CELEBRATIONS, shortName, ensureAttrs, positionsOf, SIDE_OF, STARTERS } from "./data.js";
import { XFACTORS, ABILITIES, starsOf, judgeXFactor } from "./xfactors.js";
import {
  FORMATIONS, OFF_PLAY_BY_ID, audiblePlays, DEF_PLAY_BY_ID, OFF_PLAYS, DEF_PLAYS, ROUTES, ZONES, COVERAGES,
  SLOT_PERSONNEL, DEF_FORMATIONS, defPersonnel, underneathZones, OL_SLOTS, ROUTE_END,
} from "./playbook.js";
import { SIM } from "./sim.js";
import { AI } from "./ai.js";
import { LINE } from "./line.js";

export const FIELD = { halfW: 26.67, goal: 50, end: 60, hash: 3.08 };
export const G = 10.7;
export const STEP = 1 / 60;
const HN = 40; // position history frames (for coverage reaction lag)

export const EMPTY_INPUT = { mx: 0, mz: 0, sprint: false, pressed: new Set(), held: new Set() };

export class Body {
  constructor(idx, team) {
    this.idx = idx;
    this.team = team;
    this.rp = null;
    this.slot = "";
    this.pos = "";
    this.num = 0;
    this.x = 0; this.z = 0; this.y = 0;
    this.vx = 0; this.vz = 0;
    this.face = 0;
    this.role = { type: "idle" };
    this.state = "ok";
    this.stT = 0;
    this.eng = null;      // engagement where this body is the blocker
    this.engBy = [];      // engagements where this body is being blocked
    this.beatT = 0; this.immuneT = 0; this.tackleCd = 0; this.moveCd = 0;
    this.hist = new Float32Array(HN * 2);
    this.histI = 0;
    this.desX = 0; this.desZ = 0;
    this.look = null;
    this.ctrl = false;
    this.hasBall = false;
    this.key = 0;
    this.R = {};
    this.xf = null;       // the X-Factor he's in the zone with on this play
    this.ab = [];         // his always-on abilities
    this.maxSpd = 8; this.accel = 15;
    this.burst = 1;
    this.distRun = 0;
    this.sprinting = false;
    this.anim = "";
    this.leftField = false;
    this.cele = -1;       // the touchdown celebration picked for him (a place in TD_CELEBRATIONS), or -1 for his own
  }
  r(a) { return this.R[a] ?? 50; }
  zone(id) { return this.xf === id; }
  has(id) { return this.ab.includes(id); }
  histPos(delay) {
    const frames = clamp(Math.round(delay * 60), 0, HN - 1);
    const i = (this.histI - 1 - frames + HN * 8) % HN;
    return { x: this.hist[i * 2], z: this.hist[i * 2 + 1] };
  }
  pushHist() {
    this.hist[this.histI * 2] = this.x;
    this.hist[this.histI * 2 + 1] = this.z;
    this.histI = (this.histI + 1) % HN;
  }
  resetHist() {
    for (let i = 0; i < HN; i++) { this.hist[i * 2] = this.x; this.hist[i * 2 + 1] = this.z; }
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get isDown() { return this.state === "down"; }
  get engaged() { return !!this.eng || this.engBy.length > 0; }
}

const NEW_PSTATS = () => ({
  pAtt: 0, pCmp: 0, pYds: 0, pTD: 0, pInt: 0, sacked: 0, rAtt: 0, rYds: 0, rTD: 0, rec: 0, recYds: 0, recTD: 0, tgt: 0,
  tkl: 0, sacks: 0, ints: 0, pd: 0, ff: 0, fr: 0, fum: 0, fumLost: 0, defTD: 0,
  fgA: 0, fgM: 0, fgLong: 0, xpA: 0, xpM: 0, punts: 0, puntYds: 0, kr: 0, krYds: 0, pr: 0, prYds: 0, retTD: 0, long: 0,
});
const NEW_TSTATS = () => ({
  firstDowns: 0, totYds: 0, passYds: 0, rushYds: 0, plays: 0, turnovers: 0, penalties: 0, penYds: 0,
  thirdAtt: 0, thirdConv: 0, fourthAtt: 0, fourthConv: 0, sacks: 0, top: 0, redZone: 0, redZoneTD: 0, bigPlays: 0,
});

const RECORDED_CALLS = ["submitPlay", "callTimeout", "coinToss", "coinChoice", "choosePAT", "continueHalftime", "audible"];
// Fields that belong to one human player. In a two-player game (opts.humans)
// each team has its own copy: the local player's are kept on the Match, the
// other side's in sideStore, and asSide() swaps them in while that side's
// input is handled.
const SIDE_KEYS = ["userTeam", "controlled", "input", "hotRouteSel", "userDefSlot", "mouseThrow", "throwKey", "pendingAutoSwitch", "autoSwitch"];
const PERSONAL_EVENTS = new Set(["hot", "hotsel", "switch", "meter", "onside", "fair", "audible"]);
const CK_KEYS = ["quarter", "clock", "poss", "down", "los", "fdYfog", "ballX", "dir", "ot", "momentum", "twoMinDone", "openingReceiver",
  "userDefSlot", "tempo", "patPending", "wind", "records", "maxDeficit", "drive", "drives", "highlights", "xfState"];

export class Match {
  constructor(opts) {
    this.opts = opts;
    this.seed = opts.seed ?? Math.floor(Math.random() * 1e9);
    this.rng = mulberry32(this.seed);
    this.userTeam = opts.user ?? 0;
    // two-player game: both teams are played by people (online multiplayer)
    this.humans = !!opts.humans;
    this.celebrations = [null, null]; // the touchdown celebration each team's person picked (an id), or null for any
    this.diff = DIFFICULTIES[opts.difficulty ?? 1];
    this.qtrLen = Math.round((opts.qtrMin ?? 4) * 60);
    this.playoff = !!opts.playoff;
    this.postseason = !!opts.postseason;
    this.coachLevel = opts.coachLevel ?? 99;
    this.weather = opts.weather || "clear";
    this.night = !!opts.night;
    const windStr = this.weather === "wind" ? 0.45 + this.rng() * 0.35 : this.weather === "clear" || this.weather === "cloudy" ? this.rng() * 0.18 : 0.1 + this.rng() * 0.25;
    const wa = this.rng() * Math.PI * 2;
    this.wind = { x: Math.cos(wa) * windStr, z: Math.sin(wa) * windStr, mph: Math.round(windStr * 30) };
    this.teams = [opts.home, opts.away].map((def, i) => ({
      def, abbr: def.abbr || def.id, score: 0, timeouts: 3, depth: depthChart(def),
      stats: NEW_TSTATS(), qScores: [0, 0, 0, 0, 0],
    }));
    this.chosen = this.teams.map((t) => chosenSpots(t.def)); // starters picked by the coach
    // Be a Pro: the user plays as this one player only ({ id }: a player on the user's team)
    this.pro = !this.humans && opts.pro && this.userTeam >= 0 ? { id: opts.pro.id } : null;
    // the star players: player id -> his X-Factor and always-on abilities (see xfactors.js)
    this.stars = {};
    // X-Factors: player id -> { id: ability, team, prog: steps toward the zone, on: in the
    // zone, cold: plays since his last big one }
    this.xfState = {};
    this.teams.forEach((t, i) => {
      const stars = starsOf(t.def, this.pro && i === this.userTeam ? this.pro.id : null);
      for (const [pid, s] of Object.entries(stars)) {
        this.stars[pid] = { ...s, team: i };
        if (s.id) this.xfState[pid] = { id: s.id, team: i, prog: 0, on: false, cold: 0 };
      }
    });
    this.energy = new Map();
    for (const t of this.teams) for (const p of t.def.roster) this.energy.set(p.id, 100);
    this.injured = new Set();
    this.pstats = new Map();
    this.bodies = [];
    for (let i = 0; i < 22; i++) this.bodies.push(new Body(i, i < 11 ? 0 : 1));
    this.ball = { st: "dead", holder: null, x: 0, y: 0.2, z: 0, vx: 0, vy: 0, vz: 0, pass: null, spin: 0, tr: null, rx: 0, ry: 0, rz: 0, lastTeam: 0 };
    this.dir = [1, -1];
    this.quarter = 1;
    this.clock = this.qtrLen;
    this.clockRunning = false;
    // short quarters skip the two-minute warning
    this.twoMinDone = this.qtrLen <= 240 ? { 2: true, 4: true } : {};
    this.poss = 0;
    this.down = 1; this.los = 25; this.fdYfog = 35; this.ballX = 0;
    this.phase = "cointoss";
    this.phaseT = 0;
    this.time = 0;
    this.events = [];
    this.log = [];
    this.drives = [];
    this.play = null;
    this.calls = { off: null, def: null };
    this.lastCall = [null, null];
    this.input = EMPTY_INPUT;
    this.controlled = null;
    this.userDefSlot = "LB2";
    this.openingReceiver = null;
    this.final = false;
    this.ot = false;
    this.highlights = [];
    this.result = null;
    // Commands from the player (outside update) are recorded so a saved game
    // can be replayed to the exact moment it was left.
    this.inUpdate = false;
    for (const name of RECORDED_CALLS) {
      const fn = this[name];
      this[name] = (...args) => {
        if (!this.inUpdate && this.rec) this.rec.calls.push([this.rec.n, name, args]);
        return fn.apply(this, args);
      };
    }
    this.momentum = 0;
    this.tempo = "normal";
    this.cpuSnapAt = 0;
    this.kickMeter = null;
    this.hotRouteSel = null;
    this.pendingTimeout = null;
    this.records = { longestPlay: 0, longestTD: [0, 0] };
    this.achievementFlags = new Set();
    this.maxDeficit = [0, 0];
    if (this.humans) {
      this.sideNow = this.userTeam;
      this.sideStore = [null, null];
      this.sideStore[1 - this.userTeam] = {
        userTeam: 1 - this.userTeam, controlled: null, input: EMPTY_INPUT, hotRouteSel: null, userDefSlot: "LB2",
        mouseThrow: null, throwKey: null, pendingAutoSwitch: false, autoSwitch: true,
      };
    }
  }

  // ---------------- two-player sides
  // Runs fn with team t's player fields (controlled player, input, ...) in place.
  asSide(t, fn) {
    if (!this.humans || this.sideNow === t) return fn();
    const prev = this.sideNow;
    const keep = {};
    for (const k of SIDE_KEYS) keep[k] = this[k];
    this.sideStore[prev] = keep;
    Object.assign(this, this.sideStore[t]);
    this.sideNow = t;
    try { return fn(); } finally {
      const mine = {};
      for (const k of SIDE_KEYS) mine[k] = this[k];
      this.sideStore[t] = mine;
      Object.assign(this, this.sideStore[prev]);
      this.sideStore[prev] = null;
      this.sideNow = prev;
    }
  }

  // Runs fn once for every human player, as that player's side.
  eachHuman(fn) {
    if (this.humans) { for (const t of [0, 1]) this.asSide(t, fn); }
    else if (this.userTeam >= 0) fn();
  }

  // A player field of team t's side (two-player games).
  sideField(t, k) {
    if (!this.humans || this.sideNow === t) return this[k];
    return this.sideStore[t]?.[k];
  }

  // ---------------- geometry helpers
  other(t) { return 1 - t; }
  yfog(team, z) { return 50 + this.dir[team] * z; }
  zOf(team, y) { return (y - 50) * this.dir[team]; }
  // play-local -> world (lat > 0 = offense's right, depth > 0 = downfield for offense)
  rel(lat, depth) {
    const o = this.origin;
    return { x: o.x - o.f * lat, z: o.z + o.f * depth };
  }
  latOf(x) { return -(x - this.origin.x) * this.origin.f; }
  depthOf(z) { return (z - this.origin.z) * this.origin.f; }
  teamBodies(t) { return t === 0 ? this.bodies.slice(0, 11) : this.bodies.slice(11); }
  // The celebration picked for whoever just scored, or -1. In Be a Pro it's only for your own player.
  choosesCelebration(b) { return this.isUser(b.team) && (!this.pro || b.rp?.id === this.pro.id); }
  // The player of this team whose touchdown celebration can be picked right now, or null.
  celebrating(team) {
    if (this.phase !== "whistle" || this.phaseT > 2.8 || !this.isUser(team)) return null;
    return this.bodies.find((b) => b.team === team && b.state === "celebrate" && this.choosesCelebration(b)) || null;
  }
  // Picked right after the touchdown ("celly0" and so on): once each time, and with long enough left to see it.
  pickCelebration() {
    const a = [...(this.input?.pressed || [])].find((x) => /^celly\d+$/.test(x)), i = a ? +a.slice(5) : -1;
    const b = TD_CELEBRATIONS[i] && !this.play.celePicked ? this.celebrating(this.userTeam) : null;
    if (!b) return;
    this.play.celePicked = true;
    b.cele = i;
    this.whistleDur = Math.max(this.whistleDur || 2, this.phaseT + 2.6);
  }
  celebrationOf(b) {
    if (!this.choosesCelebration(b)) return -1;
    return TD_CELEBRATIONS.findIndex((c) => c.id === this.celebrations[b.team]);
  }
  isUser(team) { return this.humans ? team === 0 || team === 1 : this.userTeam === team; }
  // ---------------- Be a Pro
  proPlayer() { return this.pro ? this.teams[this.userTeam].def.roster.find((p) => p.id === this.pro.id) || null : null; }
  proPos() { return this.proPlayer()?.pos || ""; }
  // the pro's body, while he's on the field
  proBody() { return this.pro ? this.teamBodies(this.userTeam).find((b) => b.rp && b.rp.id === this.pro.id) || null : null; }
  // Does the user call this team's plays? (A pro only calls them as the quarterback.)
  userCalls(team) { return this.isUser(team) && (!this.pro || (team === this.poss && this.proPos() === "QB")); }
  // Does the user call the coin toss? (A pro only does as a captain; otherwise his team's captain
  // calls it. Same captains as captainOf in season.js.)
  userTosses(team) {
    if (!this.isUser(team) || !this.pro) return this.isUser(team);
    const T = this.teams[team].def, p = this.proPlayer();
    return !!p && (T.captains ? Object.values(T.captains).includes(p.id) : !!p.captain);
  }
  // Does the user snap the ball for this team?
  userSnaps(team) { return this.isUser(team) && (!this.pro || (this.play?.kind === "scrimmage" && this.proPos() === "QB" && !!this.proBody())); }
  // Does the user kick for this team? (kind: kickoff, punt or fg)
  userKicks(team, kind) {
    if (!this.isUser(team)) return false;
    if (!this.pro) return true;
    const pos = this.proPos();
    return kind === "punt" ? pos === "P" : pos === "K";
  }
  emit(ev) {
    // two players: events only one player should notice say whose they are
    if (this.humans && PERSONAL_EVENTS.has(ev.t) && ev.side == null) ev.side = this.sideNow;
    this.events.push(ev);
  }
  drainEvents() { const e = this.events; this.events = []; return e; }
  banner(text, sub = "", kind = "info", dur = 2.2) { this.emit({ t: "banner", text, sub, kind, dur }); }
  logPlay(text) {
    this.log.push({ q: this.quarter, clock: fmtClock(this.clock), text, poss: this.poss });
    if (this.log.length > 400) this.log.shift();
  }
  ps(rp) {
    if (!rp) return NEW_PSTATS();
    let s = this.pstats.get(rp.id);
    if (!s) { s = NEW_PSTATS(); s.team = this.teamOfRp(rp); this.pstats.set(rp.id, s); }
    return s;
  }
  teamOfRp(rp) { return this.teams[0].def.roster.includes(rp) ? 0 : 1; }

  // ---------------- ratings & personnel
  ratingsFor(rp, team) {
    ensureAttrs(rp);
    const R = { ...rp.r };
    let mod = 0;
    if (this.userTeam >= 0) mod = team === this.userTeam ? this.diff.user : this.diff.cpu;
    const en = this.energy.get(rp.id) ?? 100;
    const fat = en < 75 ? (75 - en) * 0.12 : 0;
    for (const k in R) R[k] = clamp(R[k] + mod - (k === "spd" || k === "acc" || k === "agi" ? fat : fat * 0.4), 20, 99);
    for (const id of this.stars?.[rp.id]?.ab || []) { const boost = ABILITIES[id].boost; for (const k in boost) R[k] = Math.min(99, R[k] + boost[k]); }
    const xf = this.xfState?.[rp.id];
    if (xf?.on) { const boost = XFACTORS[xf.id].boost; for (const k in boost) R[k] = Math.min(105, R[k] + boost[k]); }
    if (this.weather === "rain") { R.cth -= 5; R.car -= 4; R.tha -= 3; }
    if (this.weather === "snow") { R.spd -= 3; R.acc -= 5; R.agi -= 6; R.cth -= 3; R.car -= 3; }
    return R;
  }

  rebuildDepth(team) {
    const def = this.teams[team].def;
    const T = { roster: def.roster.filter((p) => !this.injured.has(p.id)), starters: def.starters };
    this.teams[team].depth = depthChart(T);
    this.chosen[team] = chosenSpots(T);
  }

  pickPersonnel(team, slot, used, override) {
    const [pos, idx] = override || SLOT_PERSONNEL[slot] || ["WR", 0];
    const depth = this.teams[team].depth;
    const list = (depth[pos] || []).filter((p) => !this.injured.has(p.id));
    // chosen starters keep their spot even if a backup is rated higher: rate the players by depth chart order
    const free = (p) => !this.startsElsewhere(team, p, pos);
    const byDepth = list.some((p) => this.chosen[team](p, pos) === pos)
      ? list.filter(free).map((p) => overall(p, pos)).sort((a, b) => b - a) : null;
    let rank = 0;
    // fatigue-aware order: tired starters rotate out
    const scored = list.map((p, i) => {
      const en = this.energy.get(p.id) ?? 100;
      // depth order first (a player whose main spot is elsewhere on this side is listed last), then overall and energy
      const open = free(p);
      const rating = byDepth && open ? byDepth[rank++] : overall(p, pos);
      return { p, s: rating - (en < 72 ? (72 - en) * 0.9 : 0) - i * 0.01 - (open ? 0 : 1000) };
    }).sort((a, b) => b.s - a.s).map((o) => o.p);
    const avail = scored.filter((p) => !used.has(p.id));
    // the idx-th best at the position, or the best one left if he's already on the field
    let rp = scored[idx] && !used.has(scored[idx].id) ? scored[idx] : avail[0] || null;
    if (pos === "K" || pos === "P") rp = list.find((p) => !used.has(p.id)) || rp;
    // Be a Pro: your player takes the first spot at his position
    if (this.pro && team === this.userTeam) {
      const me = list.find((p) => p.id === this.pro.id);
      if (me && !used.has(me.id)) rp = me;
    }
    if (!rp) {
      const roster = this.teams[team].def.roster.filter((p) => !used.has(p.id) && !this.injured.has(p.id));
      rp = roster[0] || this.teams[team].def.roster[0];
    }
    used.add(rp.id);
    return rp;
  }

  // A player who was chosen to start at another position on this side of the ball, or a two-position
  // player who starts at his main one (from the depth chart order).
  startsElsewhere(team, p, pos) {
    const chosen = this.chosen[team](p, pos);
    if (chosen) return chosen !== pos;
    if (p.pos === pos) return false;
    const depth = this.teams[team].depth;
    const main = depth[p.pos] || [];
    const i = main.indexOf(p);
    return i >= 0 && i < (STARTERS[p.pos] || 1) && SIDE_OF[p.pos] === SIDE_OF[pos];
  }

  // The best long snapper for punts and field goals (snapping rating), not the kicker, punter or holder.
  pickSnapper(team, used) {
    const pool = this.teams[team].def.roster.filter((p) => !this.injured.has(p.id) && !used.has(p.id) && !["K", "P", "QB"].includes(p.pos));
    pool.sort((a, b) => (ensureAttrs(b).r.snp + (b.pos === "OL" ? 2 : 0)) - (ensureAttrs(a).r.snp + (a.pos === "OL" ? 2 : 0)));
    const rp = pool[0] || this.pickPersonnel(team, "C", used);
    used.add(rp.id);
    return rp;
  }

  // pos: the position he plays in this slot (a two-position player plays it, not his main one).
  assignBody(b, rp, slot, pos) {
    b.rp = rp; b.slot = slot; b.pos = pos && positionsOf(rp).includes(pos) ? pos : rp.pos; b.num = rp.num;
    b.R = this.ratingsFor(rp, b.team);
    b.xf = this.xfState[rp.id]?.on ? this.xfState[rp.id].id : null;
    b.ab = this.stars[rp.id]?.ab || [];
    b.xfUsed = false; b.beatBy = null;
    b.maxSpd = (6.0 + b.R.spd * 0.05) * (this.weather === "snow" ? 0.95 : 1);
    b.accel = (9.6 + b.R.acc * 0.12) * (this.weather === "snow" ? 0.85 : this.weather === "rain" ? 0.93 : 1);
    b.vx = 0; b.vz = 0; b.y = 0;
    b.state = "ok"; b.stT = 0; b.eng = null; b.engBy = []; b.beatT = 0; b.immuneT = 0; b.tackleCd = 0; b.moveCd = 0;
    b.hasBall = false; b.secureT = 0; b.key = 0; b.look = null; b.ctrl = false; b.burst = 1; b.distRun = 0; b.role = { type: "idle" };
    b.leftField = false; b.anim = ""; b.cele = -1; b.desX = 0; b.desZ = 0; b.sprinting = false;
    b.userDriven = false; b.autoRun = false; b.inputThisFrame = false; b.hitStick = false; b.tackleLog = []; b.shed = 0;
    b.blockTarget = null; b.jukeSide = 0; b.downOn = null; b.stuckT = 0; b.fall = 1; b.pumpBite = null;
    b.move = null; b.rushCd = 0; b.lastMove = null; b.moveAt = null; b.slip = 0;
  }

  place(b, lat, depth) {
    const p = this.rel(lat, depth);
    b.x = clamp(p.x, -FIELD.halfW + 0.8, FIELD.halfW - 0.8);
    b.z = p.z;
    b.resetHist();
  }

  faceDir(b, f) { b.face = f > 0 ? 0 : Math.PI; }

  // ---------------- main update
  // input2: the other player's input in a two-player game
  update(dt, input, input2) {
    this.input = input || EMPTY_INPUT;
    if (this.humans) {
      const o = 1 - this.userTeam;
      this.sideStore[o].input = input2 || EMPTY_INPUT;
      if (input2?.autoSwitch != null) this.sideStore[o].autoSwitch = input2.autoSwitch;
    } else if (this.rec) this.recordInput(this.input);
    this.inUpdate = true;
    try { this.stepPhase(dt); } finally { this.inUpdate = false; }
  }

  stepPhase(dt) {
    this.time += dt;
    this.phaseT += dt;
    switch (this.phase) {
      case "cointoss":
        if ((this.userTeam < 0 && this.phaseT > 0.2) || (this.pro && this.phaseT > 2 && !this.userTosses(this.userTeam))) this.coinToss(this.rng() < 0.5 ? "heads" : "tails");
        break;
      case "coinchoice":
        if (this.phaseT > 1.2 && !this.userTosses(this.coinWinner)) this.coinChoice("kick");
        break;
      case "playcall":
        this.stepPlaycall(dt);
        break;
      case "presnap":
        this.stepPresnap(dt);
        break;
      case "live":
        this.stepLive(dt);
        break;
      case "whistle":
        this.stepWhistle(dt);
        break;
      case "break":
        this.stepIdle(dt);
        if (this.phaseT > (this.breakDur || 2.5)) this.continueAfterBreak();
        break;
      case "pat":
        if (!this.userCalls(this.patTeam) && this.phaseT > 0.6) this.choosePAT(this.cpuPATChoice(this.patTeam));
        break;
      case "final":
        this.stepFinal(dt);
        break;
      case "halftime":
        if (this.userTeam < 0 && this.phaseT > 0.5) this.continueHalftime();
        break;
      default:
        break;
    }
  }

  setPhase(p) { this.phase = p; this.phaseT = 0; this.emit({ t: "phase", phase: p }); }

  // ---------------- coin toss
  coinToss(call) {
    const res = this.rng() < 0.5 ? "heads" : "tails";
    // two players: the visiting team calls the toss
    const caller = this.humans ? 1 : this.userTeam >= 0 ? this.userTeam : 1;
    this.coinWinner = res === call ? caller : this.other(caller);
    this.coinResult = res;
    this.emit({ t: "coin", result: res, winner: this.coinWinner });
    this.setPhase("coinchoice");
    return { result: res, winner: this.coinWinner };
  }

  coinChoice(choice) {
    const w = this.coinWinner;
    const receiver = choice === "receive" ? w : this.other(w);
    this.openingReceiver = receiver;
    this.logPlay(`${this.teams[w].abbr} wins the toss and elects to ${choice === "receive" ? "receive" : "defer"}.`);
    this.setupKickoff(this.other(receiver));
  }

  // ---------------- kickoffs
  setupKickoff(kickTeam, opts = {}) {
    this.checkpoint({ type: "kickoff", team: kickTeam, free: !!opts.free });
    const recv = this.other(kickTeam);
    this.poss = kickTeam;
    const kickY = opts.free ? 20 : 35;
    const f = this.dir[kickTeam];
    const kz = this.zOf(kickTeam, kickY);
    this.origin = { x: 0, z: kz, f };
    this.play = this.newPlay("kickoff", kickTeam);
    this.play.kickY = kickY;
    this.play.free = !!opts.free;
    this.play.onside = false;
    this.play.losZ = kz;
    this.ballX = 0;
    const kb = this.teamBodies(kickTeam), rb = this.teamBodies(recv);
    const used = new Set();
    // kicking unit: kicker + 10 cover men (fast backups)
    const coverPool = this.specialTeamsPool(kickTeam, ["LB", "S", "CB", "WR", "RB", "TE"], used, 10, ["K"]);
    const kicker = this.pickPersonnel(kickTeam, "K", used);
    this.assignBody(kb[0], kicker, "K");
    this.place(kb[0], 0, -7);
    kb[0].role = { type: "kicker" };
    const lanes = [-22, -17, -12, -7, -3, 3, 7, 12, 17, 22];
    for (let i = 0; i < 10; i++) {
      this.assignBody(kb[i + 1], coverPool[i], "L" + i);
      this.place(kb[i + 1], lanes[i], -4);
      kb[i + 1].role = { type: "cover", lane: lanes[i] };
    }
    // receiving unit
    const used2 = new Set();
    const r1 = this.pickPersonnel(recv, "KR1", used2), r2 = this.pickPersonnel(recv, "KR2", used2);
    const rpool = this.specialTeamsPool(recv, ["LB", "TE", "S", "RB", "WR", "CB", "DL"], used2, 9);
    // receiving team positions measured in the kicking team's local frame
    const recvDepth = (yr) => (100 - yr) - kickY; // receiving team's yard line -> depth from kick spot
    this.assignBody(rb[0], r1, "KR1"); this.place(rb[0], -4.5, recvDepth(4));
    this.assignBody(rb[1], r2, "KR2"); this.place(rb[1], 4.5, recvDepth(5));
    rb[0].role = { type: "returner" }; rb[1].role = { type: "returner", second: true };
    const front = [-16, -8, 0, 8, 16], back = [-11, -3.5, 3.5, 11];
    for (let i = 0; i < 9; i++) {
      const b = rb[i + 2];
      this.assignBody(b, rpool[i], "R" + i);
      if (i < 5) this.place(b, front[i], recvDepth(52));
      else this.place(b, back[i - 5], recvDepth(33));
      b.role = { type: "kblock", retreat: i < 5 ? recvDepth(30) : recvDepth(20) };
    }
    for (const b of kb) this.faceDir(b, f);
    for (const b of rb) this.faceDir(b, -f);
    this.ball.st = "placed"; this.ball.holder = null;
    this.ball.x = 0; this.ball.z = kz; this.ball.y = 0.2; this.ball.vx = this.ball.vy = this.ball.vz = 0;
    this.ball.lastTeam = kickTeam;
    this.clockRunning = false;
    this.setControl();
    this.kickMeter = this.userKicks(kickTeam, "kickoff") ? { phase: "aim", aim: 0, power: 0, acc: 0, t: 0, kind: "kickoff" } : null;
    this.cpuSnapAt = 1.4 + this.rng() * 0.6;
    if (!this.userKicks(kickTeam, "kickoff")) {
      const sd = this.teams[kickTeam].score - this.teams[recv].score;
      const late = this.quarter >= 4 && this.clock < 200;
      if (!opts.free && late && sd < 0 && sd >= -16) this.play.onside = this.rng() < 0.75;
    }
    this.setPhase("presnap");
    this.emit({ t: "setup", kind: "kickoff" });
  }

  // Swap in fast backups (LB, S, CB, TE, WR) for the listed slots.
  specialTeamsUnit(team, slots) {
    const bodies = this.teamBodies(team);
    const used = new Set(bodies.filter((b) => !slots.includes(b.slot)).map((b) => b.rp.id));
    const pool = this.specialTeamsPool(team, ["LB", "S", "TE", "CB", "WR", "RB"], used, slots.length, ["K", "P", "QB", "OL"]);
    let i = 0;
    for (const b of bodies) {
      if (!slots.includes(b.slot)) continue;
      const x = b.x, z = b.z, face = b.face, st = b.state;
      this.assignBody(b, pool[i++], b.slot);
      b.x = x; b.z = z; b.face = face; b.state = st; b.resetHist();
    }
  }

  specialTeamsPool(team, positions, used, n, exclude = []) {
    const roster = this.teams[team].def.roster.filter((p) => !this.injured.has(p.id) && !used.has(p.id) && !exclude.includes(p.pos));
    const order = (p) => positions.indexOf(p.pos) < 0 ? 99 : positions.indexOf(p.pos);
    // special teamers are mostly backups with speed
    const scored = roster.map((p) => ({ p, s: (p.r.spd + p.r.tak * 0.5 + p.r.blk * 0.3) / 18 - order(p) * 1.4 + (this.energy.get(p.id) ?? 100) / 40 - overall(p) / 25 }));
    scored.sort((a, b) => b.s - a.s);
    const out = scored.slice(0, n).map((o) => o.p);
    for (const p of out) used.add(p.id);
    while (out.length < n) out.push(this.teams[team].def.roster[out.length]);
    return out;
  }

  newPlay(kind, off) {
    this.preSnapFoul = null;
    this.kickMeter = null;
    return {
      kind, off, def: this.other(off), t: 0, snapped: false, possTeam: off, startPoss: off,
      carrier: null, passer: null, thrown: false, crossedLOS: false, handoff: false, runRead: false, ended: false,
      result: null, penalties: [], losZ: 0, offPlay: null, defPlay: null, flip: 1, receivers: [],
      tackles: [], gainedInEndzone: false, kickT: null, kicked: false, landed: false, touchedByRecv: false,
      kickSpotZ: 0, returnStartZ: null, returner: null, sackable: true, completion: null, interception: null,
      fumbleBy: null, intercepter: null, lastTackler: null, passTarget: null, scrambling: false, endAt: null,
      fgResult: null, isPAT: false, isTwoPt: false, fakeT: null, gun: false, hurry: false,
    };
  }

  // ---------------- play calling
  stepPlaycall(dt) {
    this.stepIdle(dt);
    const off = this.poss, def = this.other(off);
    if (!this.calls.off && !this.userCalls(off)) {
      this.calls.off = this.cpuCallOffense(off);
    }
    if (this.calls.off && (!this.calls.def || this.humans)) {
      // (two players: the defense may have called its play first; a punt or field goal overrides it)
      const op = OFF_PLAY_BY_ID[this.calls.off.id];
      if (op.type === "punt" || op.form === "punt") this.calls.def = { id: "punt_ret", flip: 1 };
      else if (op.type === "fg") this.calls.def = { id: "fg_block", flip: 1 };
      else if (!this.calls.def && !this.userCalls(def)) this.calls.def = this.cpuCallDefense(def);
    }
    if (!this.calls.def && !this.isUser(def) && !this.calls.off) {
      // wait for the user's offense call first (keeps CPU defense honest)
    }
    if (this.calls.off && this.calls.def) {
      if (this.phaseT < 0.25 && this.userTeam >= 0) return;
      this.startScrimmage();
    }
  }

  // UI: user picks a play. For defense, the play id is a defensive play id.
  // team: whose call it is (two-player games; otherwise the user's team)
  submitPlay(id, flip = 1, tempo = "normal", team = this.userTeam) {
    if (this.phase !== "playcall") return;
    const off = this.poss;
    if (this.humans) {
      if (team === off && !this.calls.off) {
        if (!OFF_PLAY_BY_ID[id]) return;
        this.calls.off = { id, flip, tempo };
        this.tempo = tempo;
      } else if (team === this.other(off) && !this.calls.def) {
        if (!DEF_PLAY_BY_ID[id]) return;
        this.calls.def = { id, flip };
      }
      return;
    }
    if (this.userCalls(off) && !this.calls.off) {
      const p = OFF_PLAY_BY_ID[id];
      if (!p) return;
      this.calls.off = { id, flip, tempo };
      this.tempo = tempo;
    } else if (this.userCalls(this.other(off)) && !this.calls.def) {
      if (!DEF_PLAY_BY_ID[id]) return;
      this.calls.def = { id, flip };
    }
  }

  needsUserCall(team = this.userTeam) {
    if (this.phase !== "playcall") return null;
    const off = this.poss;
    if (this.humans) {
      // both call at the same time, neither sees the other's call
      if (team === off) return this.calls.off ? null : "offense";
      return this.calls.def ? null : "defense";
    }
    if (this.userCalls(off) && !this.calls.off) return "offense";
    if (this.userCalls(this.other(off)) && !this.calls.def && this.calls.off) return "defense";
    return null;
  }

  startScrimmage() {
    const offCall = this.calls.off, defCall = this.calls.def;
    this.lastCall[this.poss] = offCall.id;
    const op = OFF_PLAY_BY_ID[offCall.id];
    // huddle runoff
    if (this.clockRunning && !this.play?.isTwoPt && !this.patPending) {
      const late = (this.quarter === 2 || this.quarter >= 4) && this.clock < 120;
      const tempo = offCall.tempo || "normal";
      let runoff = tempo === "hurry" ? 3 : tempo === "chew" ? 30 : late ? 8 : 14;
      if (op.type === "kneel") runoff = Math.max(runoff, 30);
      if (op.type === "spike") runoff = 2;
      const before = this.clock;
      this.clock = Math.max(0, this.clock - runoff);
      if ((this.quarter === 2 || this.quarter === 4) && before > 120 && this.clock <= 120 && !this.twoMinDone[this.quarter]) {
        this.clock = 120; this.twoMinWarning();
      }
      if (this.clock <= 0) { this.clock = 0; this.endQuarter(); return; }
    }
    if (op.type === "punt") this.setupPunt(offCall);
    else if (op.type === "fg") this.setupFG({ pat: false });
    else this.setupScrimmage(offCall, defCall);
  }

  twoMinWarning() {
    this.twoMinDone[this.quarter] = true;
    this.clockRunning = false;
    this.banner("Two-Minute Warning", "", "info", 1.8);
    this.emit({ t: "twomin" });
    this.emit({ t: "whistle" });
  }

  // ---------------- scrimmage setup
  setupScrimmage(offCall, defCall) {
    const off = this.poss, def = this.other(off);
    const op = OFF_PLAY_BY_ID[offCall.id];
    const dp = DEF_PLAY_BY_ID[defCall.id] || DEF_PLAY_BY_ID["43_c3"];
    const flip = offCall.flip || 1;
    const f = this.dir[off];
    const losZ = this.zOf(off, this.los);
    this.origin = { x: this.ballX, z: losZ, f };
    const isTwoPt = !!this.patPending;
    this.play = this.newPlay("scrimmage", off);
    const P = this.play;
    P.isTwoPt = isTwoPt;
    P.losZ = losZ; P.offPlay = op; P.defPlay = dp; P.flip = flip; P.tempo = offCall.tempo;
    P.downAtSnap = this.down; P.toGoAtSnap = this.fdYfog - this.los; P.losAtSnap = this.los;
    this.placeOffense(op, flip);
    this.placeDefense(dp, op.form === "punt" ? "punt_ret" : null);
    this.ball.st = "placed"; this.ball.holder = null;
    this.ball.x = this.origin.x; this.ball.z = losZ; this.ball.y = 0.15;
    this.ball.lastTeam = off;
    this.setControl();
    this.playClock = 25;
    this.eachHuman(() => { this.hotRouteSel = null; });
    const cpuOff = !this.userSnaps(off);
    this.cpuSnapAt = cpuOff ? (offCall.tempo === "hurry" ? 0.7 : offCall.tempo === "chew" ? 4 + this.rng() * 3 : 1.4 + this.rng() * 1.6) : 0;
    if (cpuOff && this.userTeam >= 0) this.cpuSnapAt += 0.8;
    // CPU offense: occasional false start
    if (cpuOff && this.rng() < 0.01) this.preSnapFoul = { type: "falseStart", at: 0.5 + this.rng() * 1.2 };
    this.setPhase("presnap");
    this.emit({ t: "setup", kind: "scrimmage" });
  }

  placeOffense(op, flip) {
    const off = this.poss;
    const form = FORMATIONS[op.form];
    const bodies = this.teamBodies(off);
    const used = new Set();
    const slots = Object.keys(form.slots);
    for (let i = 0; i < 11; i++) {
      const slot = slots[i];
      const b = bodies[i];
      const rp = form.snapTo && slot === "C" ? this.pickSnapper(off, used) : this.pickPersonnel(off, slot, used);
      this.assignBody(b, rp, slot, (SLOT_PERSONNEL[slot] || [])[0]);
      const [lat, depth] = form.slots[slot];
      // backed up near his own goal line, the punter stands closer so he isn't past the end line
      this.place(b, lat * flip, slot === "P" ? Math.max(depth, -(this.los + 8.5)) : depth);
      this.faceDir(b, this.dir[off]);
      b.state = "stance";
    }
    this.labelReceivers(op);
  }

  // key labels for eligible receivers on pass plays
  labelReceivers(op) {
    const bodies = this.teamBodies(this.play.off);
    for (const b of bodies) b.key = 0;
    this.play.receivers = [];
    if (op.type === "pass") {
      const order = [...(op.pass.prog || [])];
      for (const s of Object.keys(op.as)) if (!order.includes(s) && op.as[s] !== "block" && typeof op.as[s] !== "undefined") order.push(s);
      let k = 1;
      for (const s of order) {
        const b = bodies.find((x) => x.slot === s);
        const a = op.as[s];
        if (!b || !a || a === "block") continue;
        b.key = k++;
        this.play.receivers.push(b);
        if (k > 5) break;
      }
    }
    this.play.hot = {};
  }

  offBody(slot) { return this.teamBodies(this.play.off).find((b) => b.slot === slot); }
  defBody(slot) { return this.teamBodies(this.play.def).find((b) => b.slot === slot); }

  placeDefense(dp, forceForm) {
    const def = this.other(this.poss);
    const formId = forceForm || dp.form;
    const form = DEF_FORMATIONS[formId];
    const bodies = this.teamBodies(def);
    const used = new Set();
    const slots = Object.keys(form.slots);
    for (let i = 0; i < 11; i++) {
      const slot = slots[i];
      const b = bodies[i];
      const per = defPersonnel(formId, slot);
      this.assignBody(b, this.pickPersonnel(def, slot, used, per), slot, (per || SLOT_PERSONNEL[slot] || [])[0]);
      const [lat, depth] = form.slots[slot];
      this.place(b, lat, depth);
      this.faceDir(b, -this.dir[this.poss]);
      b.state = DL_SLOTS.has(slot) ? "stance" : "ok";
    }
    this.play.defForm = formId;
    if (formId === "punt_ret") { this.planPuntReturn(); return; }
    if (formId === "fg_block") { for (const b of bodies) b.role = { type: b.slot === "SS" ? "zone" : "prush", zone: "mid" }; return; }
    this.alignAndAssignDefense(dp);
  }

  alignAndAssignDefense(dp) {
    const def = this.other(this.poss);
    const D = this.teamBodies(def);
    const O = this.teamBodies(this.poss);
    const cov = COVERAGES[dp.cov] || COVERAGES.cover3;
    const recvs = O.filter((b) => /^(WR|TE)/.test(b.slot) || ((b.slot === "RB" || b.slot === "FB") && Math.abs(this.latOf(b.x)) > 5));
    recvs.sort((a, b) => this.latOf(a.x) - this.latOf(b.x));
    const get = (s) => D.find((b) => b.slot === s);
    const man = cov.man;
    const covered = new Set();
    const alignOver = (db, r, depth) => {
      if (!db || !r) return;
      const lat = this.latOf(r.x);
      const inside = -Math.sign(lat) * 0.8;
      this.place(db, lat + inside, depth);
      covered.add(r);
    };
    const left = recvs.filter((r) => this.latOf(r.x) < -5.5);
    const right = recvs.filter((r) => this.latOf(r.x) > 5.5).reverse();
    const cbDepth = man ? 1.3 : dp.cov === "cover3" ? 7 : dp.cov === "cover2" ? 4 : 6.5;
    alignOver(get("CB1"), left[0], cbDepth);
    alignOver(get("CB2"), right[0], cbDepth);
    const slotRecvs = recvs.filter((r) => !covered.has(r) && Math.abs(this.latOf(r.x)) > 5.5).sort((a, b) => Math.abs(this.latOf(b.x)) - Math.abs(this.latOf(a.x)));
    if (get("NB")) alignOver(get("NB"), slotRecvs[0], man ? 2 : 5);
    if (get("DB")) alignOver(get("DB"), slotRecvs[1], man ? 2 : 5);
    // strong side = side with more receivers / TE
    let strong = 0;
    for (const r of recvs) strong += Math.sign(this.latOf(r.x)) * (r.slot.startsWith("TE") ? 1.5 : 1);
    strong = strong >= 0 ? 1 : -1;
    const FS = get("FS"), SS = get("SS");
    if (dp.cov === "cover1" || dp.cov === "cover3") {
      if (FS) this.place(FS, 0, dp.prevent ? 20 : 14);
      if (SS) this.place(SS, strong * 5.5, 8);
    } else if (dp.cov === "cover0") {
      if (FS) this.place(FS, -strong * 6, 7);
      if (SS) this.place(SS, strong * 6, 7);
    } else {
      if (FS) this.place(FS, -9, dp.prevent ? 19 : 13);
      if (SS) this.place(SS, 9, dp.prevent ? 19 : 13);
    }
    if (dp.prevent) for (const b of D) if (b.slot.startsWith("CB")) this.place(b, this.latOf(b.x), 11);

    // ---- assignments
    const blitz = new Set(dp.blitz || []);
    for (const b of D) {
      if (DL_SLOTS.has(b.slot) || blitz.has(b.slot)) {
        const lat = this.latOf(b.x);
        b.role = { type: "rush", contain: (b.slot === "DE1" || b.slot === "DE2" || Math.abs(lat) > 5) ? Math.sign(lat || 1) : 0, delay: blitz.has(b.slot) ? 0.05 : 0, aggressive: !!dp.aggressive };
      } else b.role = null;
    }
    const coverers = D.filter((b) => !b.role);
    const deepNames = [...cov.deep];
    let deepPlayers = [];
    if (deepNames.length) {
      const dbs = coverers.filter((b) => /^(CB|FS|SS|NB|DB|S3)/.test(b.slot));
      let cands;
      if (dp.cov === "cover3") cands = [get("CB1"), get("CB2"), FS || SS].filter((b) => b && coverers.includes(b));
      else if (dp.cov === "cover4") cands = [get("CB1"), get("CB2"), FS, SS].filter((b) => b && coverers.includes(b));
      else cands = [FS, SS].filter((b) => b && coverers.includes(b));
      if (cands.length < deepNames.length) {
        for (const b of dbs.sort((a, c) => this.depthOf(c.z) - this.depthOf(a.z))) {
          if (cands.length >= deepNames.length) break;
          if (!cands.includes(b)) cands.push(b);
        }
      }
      deepPlayers = cands.slice(0, deepNames.length);
      const zs = deepNames.slice(0, deepPlayers.length).sort((a, c) => ZONES[a].c[0] - ZONES[c].c[0]);
      const ps = [...deepPlayers].sort((a, c) => this.latOf(a.x) - this.latOf(c.x));
      ps.forEach((b, i) => { b.role = { type: "zone", zone: zs[i], prevent: !!dp.prevent }; });
    }
    const rest = coverers.filter((b) => !b.role);
    if (man) {
      // pair coverage players with receivers, outside-in
      const eligible = O.filter((b) => /^(WR|TE|RB|FB)/.test(b.slot));
      const taken = new Set();
      const assign = (b, r) => { b.role = { type: "man", target: r.idx }; taken.add(r); };
      const byPri = (b) => (/^CB/.test(b.slot) ? 0 : b.slot === "NB" || b.slot === "DB" ? 1 : /^(SS|FS|S3)/.test(b.slot) ? 2 : 3);
      const sortedDef = [...rest].sort((a, c) => byPri(a) - byPri(c));
      for (const b of sortedDef) {
        let best = null, bd = 1e9;
        for (const r of eligible) {
          if (taken.has(r)) continue;
          const pri = /^WR/.test(r.slot) ? 0 : /^TE/.test(r.slot) ? 1 : 2;
          const wants = byPri(b) <= 1 ? pri : byPri(b) === 2 ? (pri === 1 ? -1 : pri) : (pri === 2 ? -2 : pri === 1 ? -1 : pri);
          const d = dist(b.x, b.z, r.x, r.z) + wants * 6;
          if (d < bd) { bd = d; best = r; }
        }
        if (best) assign(b, best);
      }
      const left2 = rest.filter((b) => !b.role);
      const uz = underneathZones(left2.length);
      left2.sort((a, c) => this.latOf(a.x) - this.latOf(c.x)).forEach((b, i) => {
        b.role = this.play.defPlay?.cov === "cover0" && b.slot.startsWith("LB") ? { type: "rush", contain: 0, delay: 0.6 } : { type: "zone", zone: uz[i] || "mid" };
      });
    } else {
      const uz = underneathZones(rest.length);
      const zs = [...uz].sort((a, c) => ZONES[a].c[0] - ZONES[c].c[0]);
      rest.sort((a, c) => this.latOf(a.x) - this.latOf(c.x)).forEach((b, i) => { b.role = { type: "zone", zone: zs[i] || "mid" }; });
    }
    for (const b of D) if (!b.role) b.role = { type: "zone", zone: "mid" };
    if (dp.aggressive) for (const b of D) if (b.role.type === "zone" && !ZONES[b.role.zone]?.deep) b.role.aggressive = true;
  }

  planPuntReturn() {
    const def = this.other(this.poss);
    const D = this.teamBodies(def);
    const O = this.teamBodies(this.poss);
    const gunners = O.filter((b) => b.slot === "WR1" || b.slot === "WR2");
    const rushMany = this.rng() < 0.25;
    for (const b of D) {
      if (b.slot === "PR") { b.role = { type: "returner", punt: true }; continue; }
      if (b.slot === "CB1" || b.slot === "CB2" || b.slot === "NB" || b.slot === "DB") {
        const g = gunners.sort((a, c) => dist(b.x, b.z, a.x, a.z) - dist(b.x, b.z, c.x, c.z))[0];
        b.role = { type: "jam", target: g ? g.idx : null };
        continue;
      }
      b.role = { type: "prush", holdUp: !rushMany || b.slot.startsWith("LB") };
    }
  }

  // ---------------- punts and field goals
  setupPunt(offCall) {
    const off = this.poss;
    const f = this.dir[off];
    const losZ = this.zOf(off, this.los);
    this.origin = { x: this.ballX, z: losZ, f };
    this.play = this.newPlay("punt", off);
    const P = this.play;
    P.losZ = losZ; P.offPlay = OFF_PLAY_BY_ID.punt; P.losAtSnap = this.los; P.downAtSnap = this.down;
    this.placeOffense(OFF_PLAY_BY_ID.punt, 1);
    this.specialTeamsUnit(off, ["LT", "LG", "RG", "RT", "TE1", "TE2", "FB", "WR1", "WR2"]);
    for (const b of this.teamBodies(off)) {
      if (b.slot === "P") b.role = { type: "punter" };
      else if (b.slot === "WR1" || b.slot === "WR2") b.role = { type: "cover", lane: clamp(this.latOf(b.x) * 0.6, -18, 18), gunner: true };
      else b.role = { type: "pblock", homeLat: this.latOf(b.x), punt: true };
    }
    this.placeDefense(DEF_PLAY_BY_ID["43_c3"], "punt_ret");
    const pr = this.defBody("PR");
    // returner depth based on punter leg
    const punter = this.offBody("P");
    const exp = 38 + punter.r("kpw") * 0.12;
    const prY = clamp(this.los + exp, this.los + 20, 98);
    this.place(pr, 0, prY - this.los);
    this.ball.st = "placed"; this.ball.holder = null; this.ball.x = this.origin.x; this.ball.z = losZ; this.ball.y = 0.15;
    this.ball.lastTeam = off;
    this.setControl();
    this.kickMeter = this.userKicks(off, "punt") ? { phase: "aim", aim: 0, power: 0, acc: 0, t: 0, kind: "punt" } : null;
    this.cpuSnapAt = 1.5 + this.rng();
    this.playClock = 25;
    this.setPhase("presnap");
    this.emit({ t: "setup", kind: "punt" });
  }

  setupFG({ pat }) {
    const off = this.poss;
    if (pat) this.los = 85;
    const f = this.dir[off];
    const losZ = this.zOf(off, this.los);
    this.origin = { x: pat ? 0 : this.ballX, z: losZ, f };
    this.play = this.newPlay("fg", off);
    const P = this.play;
    P.isPAT = !!pat;
    P.losZ = losZ; P.offPlay = OFF_PLAY_BY_ID.fg; P.losAtSnap = this.los; P.downAtSnap = this.down;
    this.placeOffense(OFF_PLAY_BY_ID.fg, 1);
    for (const b of this.teamBodies(off)) {
      if (b.slot === "K") b.role = { type: "fgkicker" };
      else if (b.slot === "H") b.role = { type: "holder" };
      else b.role = { type: "pblock", homeLat: this.latOf(b.x), fg: true };
    }
    this.placeDefense(DEF_PLAY_BY_ID["gl_man"], "fg_block");
    this.ball.st = "placed"; this.ball.holder = null; this.ball.x = this.origin.x; this.ball.z = losZ; this.ball.y = 0.15;
    this.ball.lastTeam = off;
    this.setControl();
    this.kickMeter = this.userKicks(off, "fg") ? { phase: "aim", aim: 0, power: 0, acc: 0, t: 0, kind: "fg" } : null;
    this.cpuSnapAt = 1.3 + this.rng() * 0.8;
    this.playClock = 25;
    P.fgDist = Math.round(100 - this.los + 17);
    this.setPhase("presnap");
    this.emit({ t: "setup", kind: "fg" });
  }

  // ---------------- user control assignment
  setControl(b) {
    if (this.humans) {
      // the player of that body's team (or both players, picking their own man)
      if (b) this.asSide(b.team, () => this.setControlOne(b));
      else for (const t of [0, 1]) this.asSide(t, () => this.setControlOne());
      return;
    }
    this.setControlOne(b);
  }

  setControlOne(b) {
    for (const x of this.bodies) if (!this.humans || x.team === this.userTeam) x.ctrl = false;
    this.controlled = null;
    if (this.userTeam < 0) return;
    // Be a Pro: only ever your player (nobody while he's off the field)
    if (this.pro) {
      const me = this.proBody();
      if (me) { me.ctrl = true; this.controlled = me; }
      return;
    }
    const P = this.play;
    if (!b) {
      const ut = this.userTeam;
      const mine = this.teamBodies(ut);
      if (!P) return;
      if (P.kind === "kickoff") {
        b = P.off === ut ? mine.find((x) => x.slot === "L5") || mine[5] : mine.find((x) => x.slot === "KR1");
      } else if (P.kind === "punt") {
        b = P.off === ut ? mine.find((x) => x.slot === "P") : mine.find((x) => x.slot === "PR");
      } else if (P.kind === "fg") {
        b = P.off === ut ? mine.find((x) => x.slot === "K") : mine.find((x) => x.slot === "LB2") || mine[0];
      } else if (P.off === ut) {
        const snapTo = FORMATIONS[P.offPlay.form].snapTo || "QB";
        b = mine.find((x) => x.slot === snapTo) || mine.find((x) => x.slot === "QB");
      } else {
        b = mine.find((x) => x.slot === this.userDefSlot) || mine.find((x) => x.slot === "LB2") || mine.find((x) => x.slot === "SS") || mine[6];
      }
    }
    if (b) { b.ctrl = true; this.controlled = b; }
  }

  cycleDefender(dirn = 1) {
    if (this.userTeam < 0 || this.poss === this.userTeam || this.pro) return;
    const mine = this.teamBodies(this.userTeam);
    const i = mine.indexOf(this.controlled);
    const order = [...mine].sort((a, b) => this.latOf(a.x) - this.latOf(b.x));
    const j = order.indexOf(this.controlled);
    const nb = order[(j + dirn + order.length) % order.length] || mine[(i + 1) % 11];
    this.setControl(nb);
    this.userDefSlot = nb.slot;
    this.emit({ t: "switch" });
  }

  // ---------------- presnap
  stepPresnap(dt) {
    const P = this.play;
    if (this.clockRunning && P.kind !== "kickoff" && !P.isPAT && !P.isTwoPt) {
      const before = this.clock;
      this.clock -= dt;
      if ((this.quarter === 2 || this.quarter === 4) && before > 120 && this.clock <= 120 && !this.twoMinDone[this.quarter]) {
        this.clock = 120; this.twoMinWarning();
      }
      if (this.clock <= 0) { this.clock = 0; this.endQuarter(); return; }
    }
    if (P.kind !== "kickoff") this.playClock -= dt;
    // keep everyone set
    for (const b of this.bodies) { b.vx = 0; b.vz = 0; }
    const userOff = this.userSnaps(P.off);
    const userDef = this.humans ? true : this.userTeam >= 0 && !this.isUser(P.off);
    // user defender can move before the snap
    if (userDef && P.kind === "scrimmage") this.asSide(P.def, () => this.presnapDefender(dt));
    // the rest is the offense's (and its kicker's) input
    return this.asSide(P.off, () => this.presnapOffense(dt, userOff));
  }

  presnapDefender(dt) {
    const inp = this.input;
    if (this.controlled) {
      const c = this.controlled;
      if (inp.pressed.has("switch") || inp.pressed.has("cycle")) this.cycleDefender(1);
      if (inp.pressed.has("cycleBack")) this.cycleDefender(-1);
      // mouse: click a defender to pick him, hold to walk him toward the pointer
      const ms = inp.mouse;
      if (ms?.clicked) {
        const pick = this.clickedPlayer(ms, this.userTeam);
        if (pick && pick !== this.controlled) { this.setControl(pick); this.userDefSlot = pick.slot; this.emit({ t: "switch" }); }
      }
      const c2 = this.controlled;
      const sp = 3.2;
      let mx = inp.mx, mz = inp.mz;
      if (Math.hypot(mx, mz) <= 0.12 && ms?.held && !ms.clicked) {
        const dx = ms.x - c2.x, dz = ms.z - c2.z, d = Math.hypot(dx, dz);
        if (d > 0.4) { mx = dx / d; mz = dz / d; }
      }
      c2.x = clamp(c2.x + mx * sp * dt, -FIELD.halfW + 1, FIELD.halfW - 1);
      c2.z += mz * sp * dt;
      // stay on the defense's side (or encroach!)
      const depth = this.depthOf(c2.z);
      if (depth < -0.2) c2.z = this.origin.z - this.origin.f * 0.2;
      c2.resetHist();
      void c;
    }
  }

  presnapOffense(dt, userOff) {
    const P = this.play;
    const inp = this.input;
    if (P.kind === "scrimmage" && userOff) this.handleHotRoutes(inp);
    // kicking meters
    if (this.kickMeter) {
      if (this.stepKickMeter(dt, inp)) { this.snap(); return; }
    } else if (userOff && P.kind === "scrimmage") {
      // SPACE, ENTER or a click on the field snaps the ball
      if (inp.pressed.has("action") || inp.pressed.has("snap") || inp.mouse?.clicked) { this.snap(); return; }
      if (this.playClock <= 0) { this.delayOfGame(); return; }
    } else if (!userOff) {
      if (this.preSnapFoul && this.phaseT > this.preSnapFoul.at) { this.falseStart(); return; }
      if (this.phaseT > this.cpuSnapAt || this.playClock < 3) { this.snap(); return; }
    }
    if (P.kind === "kickoff" && this.kickMeter && this.isUser(P.off) && inp.pressed.has("onside")) {
      P.onside = !P.onside;
      this.emit({ t: "onside", on: P.onside });
    }
  }

  handleHotRoutes(inp) {
    const P = this.play;
    if (P.offPlay.type !== "pass") return;
    for (let k = 1; k <= 5; k++) {
      if (inp.pressed.has("p" + k)) {
        const r = P.receivers.find((b) => b.key === k);
        this.hotRouteSel = this.hotRouteSel === r ? null : r;
        this.emit({ t: "hotsel", key: r ? k : 0 });
      }
    }
    const r = this.hotRouteSel;
    if (!r) return;
    let route = null;
    if (inp.pressed.has("up")) route = "go";
    else if (inp.pressed.has("down")) route = "hitch";
    else if (inp.pressed.has("block")) route = "block";
    else if (inp.pressed.has("left") || inp.pressed.has("right")) {
      // screen-space left/right -> in or out depending on side
      const sideLat = this.latOf(r.x);
      const userRight = inp.pressed.has("right");
      const toward = (userRight ? 1 : -1) * (this.cameraFlipForOffense() ? -1 : 1);
      route = Math.sign(sideLat || 1) === toward ? "out" : "slant";
    }
    if (route) {
      P.hot[r.slot] = route;
      this.hotRouteSel = null;
      this.emit({ t: "hot", key: r.key, route });
    }
  }

  // Can team t change its play at the line right now?
  canAudible(t = this.userTeam) {
    const P = this.play;
    return this.phase === "presnap" && P?.kind === "scrimmage" && !P.snapped && P.off === t && this.userSnaps(t) && audiblePlays(P.offPlay).length > 0;
  }

  // Audible: a new play from the same formation, so everyone stays where he is. Hot routes are cleared.
  // The defense isn't told.
  audible(id, team = this.userTeam) {
    if (!this.canAudible(team)) return false;
    const P = this.play;
    const op = audiblePlays(P.offPlay).find((p) => p.id === id);
    if (!op) return false;
    P.offPlay = op;
    this.lastCall[team] = op.id;
    this.labelReceivers(op);
    this.asSide(team, () => { this.hotRouteSel = null; });
    this.emit({ t: "audible", side: team, name: op.name });
    return true;
  }

  cameraFlipForOffense() { return false; }

  // Kick meter: A/D aims, hold SPACE to build power, let go to kick. Power
  // climbs to full and then drops back, so holding too long costs distance.
  // A quick tap works too: tap to start the meter, tap again to kick.
  stepKickMeter(dt, inp) {
    const K = this.kickMeter;
    K.t += dt;
    // aim is "screen right" positive; the camera sits behind the kicker, so screen right = world -x * f
    if (K.phase === "aim" || K.phase === "power") K.aim = clamp(K.aim + (-inp.mx * this.origin.f) * dt * 0.35, -0.3, 0.3);
    if (K.phase === "aim") {
      if (inp.pressed.has("action")) { K.phase = "power"; K.t = 0; K.power = 0; this.emit({ t: "meter" }); }
      if (this.playClock <= 0 && this.play.kind !== "kickoff") { this.delayOfGame(); return false; }
    } else if (K.phase === "power") {
      const per = 2.2; // full -> empty and back
      const x = (K.t % per) / per;
      K.power = x < 0.5 ? x * 2 : 2 - x * 2;
      if (!K.tap && !inp.held.has("action") && K.t < 0.2) K.tap = true;
      if (K.tap ? inp.pressed.has("action") : !inp.held.has("action")) {
        K.phase = "done";
        K.acc = 0;
        this.emit({ t: "meter" });
        return true;
      }
    }
    return false;
  }

  delayOfGame() {
    this.addPenalty({ type: "delay", team: this.poss, yards: 5, text: "Delay of Game", replay: true, pre: true });
    this.enforcePreSnap();
  }

  falseStart() {
    this.preSnapFoul = null;
    this.addPenalty({ type: "false", team: this.poss, yards: 5, text: "False Start", replay: true, pre: true });
    this.enforcePreSnap();
  }

  addPenalty(p) { this.play.penalties.push(p); }

  enforcePreSnap() {
    const pen = this.play.penalties[this.play.penalties.length - 1];
    this.emit({ t: "flag", pre: pen.text, team: pen.team, yds: pen.yards });
    const offense = pen.team === this.poss;
    const T = this.teams[pen.team];
    T.stats.penalties++; T.stats.penYds += pen.yards;
    if (offense) {
      const yds = Math.min(pen.yards, Math.floor(this.los / 2));
      this.los -= yds;
    } else {
      const yds = Math.min(pen.yards, Math.floor((100 - this.los) / 2));
      this.los += yds;
      if (this.los >= this.fdYfog) this.newSet();
    }
    const num = this.flagNumber(pen.team);
    this.banner("FLAG", `${pen.text}, ${T.abbr} ${num ? "#" + num : ""} — ${pen.yards} yards`, "flag", 2.4);
    this.logPlay(`PENALTY: ${pen.text} on ${T.abbr}, ${pen.yards} yards.`);
    this.clockRunning = false;
    this.pendingNext = { type: "playcall" };
    this.result = { text: pen.text };
    this.whistleDur = 2.0;
    this.setPhase("whistle");
  }

  flagNumber(team) {
    const bs = this.teamBodies(team).filter((b) => b.pos === "OL" || b.pos === "DL" || b.pos === "LB" || b.pos === "CB");
    return bs.length ? pick(this.rng, bs).num : 0;
  }

  // ---------------- snap
  snap() {
    const P = this.play;
    if (P.snapped) return;
    P.snapped = true;
    P.t = 0;
    this.eachHuman(() => { this.hotRouteSel = null; this.mouseThrow = null; });
    this.setPhase("live");
    this.emit({ t: "snap" });
    for (const b of this.bodies) { if (b.state === "stance") b.state = "ok"; b.distRun = 0; b.resetHist(); }
    if (P.kind === "kickoff") { this.startKickoff(); return; }
    // offsides by the user's controlled defender
    const offside = P.kind === "scrimmage" && (this.humans || (this.userTeam >= 0 && !this.isUser(P.off))) &&
      this.asSide(P.def, () => this.controlled && this.depthOf(this.controlled.z) < 0.35);
    if (offside) {
      {
        this.play.penalties.push({ type: "offside", team: P.def, yards: 5, text: "Encroachment", replay: true, pre: true });
        this.enforcePreSnap();
        return;
      }
    }
    if (P.kind === "punt") { this.startPunt(); return; }
    if (P.kind === "fg") { this.startFG(); return; }
    this.startScrimmagePlay();
  }

  startScrimmagePlay() {
    const P = this.play;
    const op = P.offPlay;
    const off = P.off;
    const O = this.teamBodies(off);
    const flip = P.flip;
    const snapTo = FORMATIONS[op.form].snapTo || "QB";
    const qb = O.find((b) => b.slot === snapTo) || O.find((b) => b.slot === "QB");
    P.passer = qb;
    const center = O.find((b) => b.slot === "C") || O[2];
    const gun = this.depthOf(qb.z) < -2.5;
    P.gun = gun;
    P.runRead = op.type === "run" && !op.run?.reverse && !op.run?.fakePass;
    this.teams[off].stats.plays++;
    if (P.downAtSnap === 3) this.teams[off].stats.thirdAtt++;
    if (P.downAtSnap === 4) this.teams[off].stats.fourthAtt++;
    if (this.los >= 80 && !P.isTwoPt && !this.drive?.rz) { this.teams[off].stats.redZone++; if (this.drive) this.drive.rz = true; }
    // snap the ball
    if (gun) this.transferBall(center, qb, 0.32, 0.4);
    else this.giveBall(qb, false);
    // QB-specific plays
    if (op.type === "kneel") {
      qb.role = { type: "kneel" };
      for (const b of O) if (b !== qb) b.role = { type: "pblock", homeLat: this.latOf(b.x) };
      this.defenseRolesNonPlay();
      return;
    }
    if (op.type === "spike") {
      qb.role = { type: "spike" };
      for (const b of O) if (b !== qb) b.role = { type: "pblock", homeLat: this.latOf(b.x) };
      this.defenseRolesNonPlay();
      return;
    }
    this.planStunt(this.teamBodies(P.def));
    const isRun = op.type === "run";
    const runSide = isRun ? Math.sign((op.run.path[op.run.path.length - 1][0]) * flip || flip) : 0;
    for (const b of O) {
      if (b === qb) continue;
      const hot = P.hot[b.slot];
      const a = hot ? (hot === "block" ? "block" : { r: hot }) : op.as[b.slot];
      const isOL = OL_SLOTS.includes(b.slot) || b.slot === "OL6" || b.slot === "OL7";
      const lead = isRun && op.run.lead && op.run.lead.slot === b.slot;
      const pull = op.run?.pull?.find((p) => p.slot === b.slot);
      if (isRun && op.run.carrier === b.slot) {
        b.role = this.makeRunnerRole(op.run, flip, qb);
      } else if (op.run?.reverse && op.run.reverse.slot === b.slot) {
        b.role = { type: "reverse", path: op.run.reverse.path.map(([l, d]) => this.rel(l * flip, d)), i: 0 };
      } else if (pull) {
        b.role = { type: "pull", path: pull.path.map(([l, d]) => this.rel(l * flip, d)), i: 0, side: runSide };
      } else if (lead) {
        b.role = { type: "lead", path: op.run.lead.path.map(([l, d]) => this.rel(l * flip, d)), i: 0, side: runSide };
      } else if (op.type === "pass" && op.run && op.run.carrier === b.slot) {
        // flea flicker: RB takes handoff then pitches back
        b.role = this.makeRunnerRole(op.run, flip, qb);
        b.role.flea = true;
      } else if (a && a !== "block" && (typeof a === "string" || a.r) && op.type === "pass") {
        b.role = this.makeRouteRole(b, typeof a === "string" ? { r: a } : a, flip, op);
      } else if (isOL) {
        b.role = isRun ? { type: "rblock", side: runSide } : { type: "pblock", homeLat: this.latOf(b.x) };
      } else if (isRun) {
        b.role = b.slot.startsWith("WR") ? { type: "stalk" } : { type: "rblock", side: runSide };
      } else {
        b.role = op.pass?.screen && b.slot.startsWith("WR") ? { type: "stalk" } : { type: "pblock", homeLat: this.latOf(b.x), back: true };
      }
    }
    // QB role
    this.eachHuman(() => { this.throwKey = null; });
    if (isRun && op.run.carrier === qb.slot) {
      qb.role = this.makeRunnerRole(op.run, flip, null);
      qb.role.isQB = true;
      P.rusher = qb;
    } else if (isRun) {
      qb.role = { type: "qbhand", toss: !!op.run.toss, mesh: op.run.mesh ? this.rel(op.run.mesh[0] * flip, op.run.mesh[1]) : null, fakePass: !!op.run.fakePass };
    } else {
      qb.role = this.makeQBRole(qb, op, flip, gun);
    }
    // defense roles start from the plan made at alignment
    const D = this.teamBodies(P.def);
    for (const b of D) {
      if (!b.role) b.role = { type: "zone", zone: "mid" };
      b.role.react = (0.1 + (100 - b.r("awr")) * 0.005) * (this.isUser(b.team) ? 1 : this.diff.react);
      b.role.startT = 0;
    }
    P.passRead = false;
    if (op.pass?.pa) P.fakeT = 0.2;
  }

  defenseRolesNonPlay() {
    const D = this.teamBodies(this.play.def);
    for (const b of D) b.role = { type: "hold" };
  }

  makeRunnerRole(run, flip, qb) {
    const path = run.path.map(([l, d]) => this.rel(l * flip, d));
    return {
      type: "runner", path, i: 0, mesh: run.mesh ? this.rel(run.mesh[0] * flip, run.mesh[1]) : null,
      delay: run.delay || 0, toss: !!run.toss, gotBall: false, qb: qb ? qb.idx : null,
    };
  }

  makeRouteRole(b, a, flip, op) {
    const R = ROUTES[a.r] || ROUTES.hitch;
    const lat = this.latOf(b.x), depth = this.depthOf(b.z);
    const out = a.d != null ? a.d * flip : Math.abs(lat) > 0.6 ? Math.sign(lat) : flip;
    const pts = R.pts.map(([o, d]) => {
      const w = this.rel(lat + o * out, depth + d);
      w.x = clamp(w.x, -FIELD.halfW + 1.2, FIELD.halfW - 1.2);
      w.z = clamp(w.z, -ROUTE_END, ROUTE_END);
      return w;
    });
    let delay = a.delay || 0;
    let fake = null;
    if (op.pass?.pa && (b.slot === "RB" || b.slot === "FB")) {
      fake = this.rel(0.8 * flip, -3.6);
      delay = Math.max(delay, 0.8);
    }
    return { type: "route", route: a.r, pts, i: 0, end: R.end, readyT: R.brk + delay, deep: !!R.deep, delay, fake, sideline: !!R.sideline };
  }

  makeQBRole(qb, op, flip, gun) {
    const drop = op.pass?.drop ?? 3;
    const extra = gun ? [0.6, 1.2, 1.5, 2, 2.6, 3, 3.4, 4][drop] : [1, 2, 3, 3.6, 4.6, 5.6, 6.4, 7.4][drop];
    const curDepth = this.depthOf(qb.z), lat = this.latOf(qb.x);
    const target = this.rel(lat, curDepth - (extra ?? 3));
    const P = this.play;
    const prog = (op.pass?.prog || []).map((s) => this.teamBodies(P.off).find((b) => b.slot === s)).filter(Boolean);
    return {
      type: "qb", drop: target, dropDone: false, prog, pa: !!op.pass?.pa, paMesh: op.pass?.pa ? this.rel(0.8 * flip, gun ? -4.4 : -3.2) : null,
      boot: op.pass?.boot ? this.rel(op.pass.boot[0] * flip, op.pass.boot[1]) : null, hail: !!op.pass?.hail,
      screen: !!op.pass?.screen, flea: !!op.pass?.flea, readyT: 99, nextDecision: 0, scrambling: false,
    };
  }

  // ---------------- whistle and play results
  stepWhistle(dt) {
    this.stepIdle(dt);
    this.eachHuman(() => this.pickCelebration());
    const dur = this.whistleDur || 2.0;
    if (this.phaseT > dur) this.proceed();
  }

  stepIdle(dt) {
    for (const b of this.bodies) {
      b.anim = "";
      if (b.state === "down") { b.stT -= dt; if (b.stT <= 0 && this.phase !== "live") { b.state = "ok"; } }
      // moves cut off by the whistle (stumble, juke, spin, jump...) finish so
      // nobody is left frozen mid-move or running in place
      else if (b.state === "dive") { b.state = "down"; b.stT = 1.0; }
      else if (b.state !== "ok" && b.state !== "celebrate" && b.state !== "kneel") {
        b.stT -= dt;
        if (b.stT <= 0) { b.state = "ok"; b.y = 0; }
      }
      // (players on the ground finish their slide)
      const k = Math.max(0, 1 - dt * (b.state === "down" ? 6 : 4));
      b.vx *= k; b.vz *= k;
      b.x += b.vx * dt; b.z += b.vz * dt;
    }
    if (this.ball.st === "air" || this.ball.st === "loose" || this.ball.st === "dead_air") this.integrateBallSimple(dt);
    else if (this.ball.st === "held" && this.ball.holder) this.attachBall(this.ball.holder);
  }

  integrateBallSimple(dt) {
    const B = this.ball;
    B.vy -= G * dt;
    B.x += B.vx * dt; B.y += B.vy * dt; B.z += B.vz * dt;
    if (B.y < 0.12) { B.y = 0.12; B.vy = Math.abs(B.vy) * 0.35; B.vx *= 0.6; B.vz *= 0.6; if (Math.abs(B.vy) < 0.6) B.vy = 0; }
  }

  // Called by the live sim when the play is over.
  endPlay(res) {
    const P = this.play;
    if (P.ended) return;
    P.ended = true;
    P.result = res;
    this.emit({ t: "whistle" });
    for (const b of this.bodies) { if (b.eng) this.breakEng(b.eng); }
    this.whistleDur = res.kind === "td" ? 3.2 : res.kind === "fg" ? 2.6 : 2.1;
    if (this.userTeam < 0) this.whistleDur = 0.4;
    this.updateXFactors(res);
    this.resolvePlay(res);
    this.emit(this.callOf(res));
    if (this.phase !== "final") this.setPhase("whistle");
  }

  // What the commentators need to know about the play that just ended (see
  // commentary.js). Plain values only, so it reaches an online guest as it is.
  callOf(res) {
    const P = this.play;
    const nm = (b) => b?.rp?.last || "";
    const pen = P.penalties.find((p) => p.accepted != null);
    const team = res.team ?? P.possTeam;
    const ret = P.returner && P.returnStartZ != null && team === P.def && (res.z != null || res.kind === "td");
    return {
      t: "call", play: P.kind, kind: res.kind, off: P.off, team,
      down: P.downAtSnap || 0, yds: P.gainYds ?? 0, pass: !!P.completion, who: nm(P.carrier), qb: nm(P.passer),
      rec: nm(P.passTarget), tackler: nm(P.lastTackler), broken: nm(P.brokenUpBy), kicker: nm(this.offBody(P.kind === "fg" ? "K" : "P")),
      sack: !!P.sack, int: !!P.interception, fum: !!(P.fumbleRecoverer && P.fumbleRecoverer.team !== P.off), away: !!P.throwAway,
      first: !!P.madeFirst, downs: !!P.onDowns, blocked: !!P.blocked, onside: !!P.onside, pat: !!P.isPAT, two: !!P.isTwoPt, scored: !!P.tdScored,
      dist: P.fgDist || 0, ret: ret ? Math.round(this.gain(P.def, P.returnStartZ, res.kind === "td" ? this.zOf(P.def, 100) : res.z)) : null,
      pen: pen ? pen.text : "", penTeam: pen ? pen.team : null, penYds: pen ? pen.yards : 0, penOk: !!pen?.accepted,
      poss: this.poss, los: this.los, sc: this.teams.map((t) => t.score),
    };
  }

  // ---------------- X-Factors
  // The facts of the play that just ended, for judgeXFactor.
  playFacts(res) {
    const P = this.play;
    if (P.kind === "fg" || P.kind === "punt") {
      const fg = P.kind === "fg";
      const pinned = !fg && res.team === P.def && res.z != null && res.kind !== "touchback" && res.kind !== "td" && this.yfog(P.def, res.z) <= 20;
      return { kick: true, kicker: this.offBody(fg ? "K" : "P"), kickGood: fg ? res.kind === "fg_good" : pinned && !P.blocked, kickBad: fg ? res.kind !== "fg_good" : res.kind === "touchback" || !!P.blocked };
    }
    if (P.kind !== "scrimmage") return { kick: false, scrimmage: false };
    const off = P.off;
    const turnover = (res.team ?? P.possTeam) !== off;
    const caught = !!P.completion && !P.interception;
    // the defender on the man it was thrown to
    const near = P.coverBy || (P.thrownTo ? this.nearestOpponent(P.thrownTo) : null);
    const cover = near && near.d < 3 ? near.b : null;
    const live = res.kind !== "incomplete" && res.kind !== "spike" && res.kind !== "kneel";
    return {
      scrimmage: true, off, turnover, sack: !!P.sack, int: !!P.interception, complete: caught && !turnover,
      incomplete: res.kind === "incomplete" && !!P.thrown && !P.throwAway,
      gain: !live || turnover ? 0 : res.kind === "td" ? this.gain(off, P.losZ, this.zOf(off, 100)) : res.z != null ? this.gain(off, P.losZ, res.z) : 0,
      passer: P.passer, target: P.thrownTo, receiver: P.completion?.receiver, dropper: caught ? null : P.dropBy,
      carrier: live ? P.carrier || (P.sack ? P.passer : null) : null, fumbler: P.fumbleBy && turnover ? P.fumbleBy : null,
      // a sack or a tackle that ended the play (not one after a turnover)
      stopper: live && !turnover && res.kind !== "td" && res.kind !== "oob" ? P.lastTackler : null,
      beaten: P.sack ? P.lastTackler?.beatBy : null, picker: P.intercepter, breaker: caught || P.interception ? null : P.brokenUpBy, cover,
      pass: !!(P.thrown || P.sack), missed: P.missed || new Set(),
    };
  }

  // Moves every X-Factor on the field toward the zone, into it or out of it. A zone ability
  // works from the next play on.
  updateXFactors(res) {
    const P = this.play;
    if (!P || P.isPAT) return;
    const F = this.playFacts(res);
    for (const b of this.bodies) {
      const x = b.rp && this.xfState[b.rp.id];
      if (!x) continue;
      const X = XFACTORS[x.id];
      const { good, bad, reset } = judgeXFactor(x.id, b, F);
      const say = (on) => this.emit({ t: "xf", on, team: x.team, pid: b.rp.id, id: x.id, who: b.rp.last, name: shortName(b.rp), num: b.num });
      if (good) x.cold = 0;
      else if (F.scrimmage && b.team !== F.off) x.cold = (x.cold || 0) + 1;
      if (bad || (x.on && X.cold && x.cold >= X.cold)) {
        x.prog = 0;
        if (x.on) { x.on = false; say(false); }
      } else if (!x.on) {
        x.prog = reset ? 0 : Math.min(X.need, x.prog + good);
        if (x.prog >= X.need) { x.on = true; say(true); }
      }
    }
  }

  // yards gained in the frame of team t from losZ to z
  gain(team, z0, z1) { return (z1 - z0) * this.dir[team]; }

  resolvePlay(res) {
    const P = this.play;
    if (P.kind === "kickoff") return this.resolveKickoff(res);
    if (P.kind === "punt") return this.resolvePunt(res);
    if (P.kind === "fg") return this.resolveFG(res);
    return this.resolveScrimmage(res);
  }

  newSet() {
    this.down = 1;
    this.fdYfog = Math.min(100, this.los + 10);
  }

  startPossession(team, yfog, how) {
    if (this.drive) this.finishDrive(how);
    this.poss = team;
    this.los = clamp(yfog, 1, 99);
    this.newSet();
    this.drive = { team, start: this.los, plays: 0, yds: 0, startClock: this.clock, startQ: this.quarter, rz: false };
    this.emit({ t: "possession", team });
  }

  finishDrive(how) {
    if (!this.drive) return;
    this.drive.result = how;
    this.drives.push(this.drive);
    this.drive = null;
  }

  spotX(x) { return clamp(x, -FIELD.hash, FIELD.hash); }

  score(team, pts, kind) {
    this.teams[team].score += pts;
    if (kind === "two") this.achievementFlags.add("two_" + team);
    const o = this.other(team);
    const def = this.teams[o].score - this.teams[team].score;
    this.maxDeficit[o] = Math.max(this.maxDeficit[o], -def);
    const qi = Math.min(4, this.quarter - 1);
    this.teams[team].qScores[qi] += pts;
    this.emit({ t: "score", team, pts, kind });
    // sudden death overtime ends on any score
    if (this.ot && pts > 0 && kind !== "pat" && kind !== "two") {
      this.otWinPending = team;
    }
  }

  resolveScrimmage(res) {
    const P = this.play;
    const off = P.off, def = P.def;
    const T = this.teams[off];
    const startY = P.losAtSnap ?? this.los;
    let next = { type: "playcall" };
    let text = res.text || "";
    let clockStops = false;
    const endTeam = res.team ?? P.possTeam;
    // penalties during the play
    const pen = this.evaluatePenalties(res);
    if (pen && pen.accepted) {
      this.applyLivePenalty(pen, res);
      return;
    }
    if (this.drive) this.drive.plays++;

    if (P.isTwoPt) {
      const good = res.kind === "td" && res.team === off;
      // the defense taking a turnover all the way back is worth 2 to them
      const back = res.kind === "td" && res.team === def;
      if (good) { this.score(off, 2, "two"); P.tdScored = true; }
      if (back) { this.score(def, 2, "tworeturn"); P.tdScored = true; }
      if (back) this.banner("2 POINTS!", `${this.teams[def].abbr} returns the two-point try`, "score", 2.6);
      else this.banner(good ? "2-POINT GOOD" : "2-POINT FAILED", "", good ? "score" : "info", 2);
      this.logPlay(back ? `Two-point attempt returned by ${this.teams[def].abbr} for 2 points!` : `Two-point attempt ${good ? "is GOOD" : "fails"}.`);
      this.patPending = false;
      this.pendingNext = { type: "kickoff", team: off };
      this.clockRunning = false;
      this.result = { text: back ? `Two-point try returned by ${this.teams[def].abbr} for 2 points!` : good ? "Two-point conversion good" : "Two-point conversion failed" };
      return;
    }

    if (res.kind === "kneel") {
      this.los = clamp(startY - 1, 1, 99);
      this.down++;
      text = `${shortName(P.passer.rp)} kneels.`;
      this.clockRunning = true;
    } else if (res.kind === "spike") {
      this.down++;
      text = `${shortName(P.passer.rp)} spikes the ball to stop the clock.`;
      this.clockRunning = false;
    } else if (res.kind === "td") {
      const scorer = res.team;
      this.score(scorer, 6, "td");
      if (scorer === off) this.momentum = clamp(this.momentum + (off === 0 ? 1 : -1) * 0.3, -1, 1);
      this.banner("TOUCHDOWN!", `${this.teams[scorer].def.city} ${this.teams[scorer].def.name}`, "td", 3);
      this.emit({ t: "td", team: scorer }); this.play.tdScored = true;
      this.recordYardage(res, startY);
      if (this.drive && scorer === this.drive.team && this.drive.rz) this.teams[scorer].stats.redZoneTD++;
      this.finishDrive("TD");
      this.poss = scorer;
      clockStops = true;
      next = { type: "pat", team: scorer };
      text = res.text || "Touchdown!";
    } else if (res.kind === "safety") {
      const scorer = this.other(res.team);
      this.score(scorer, 2, "safety");
      this.banner("SAFETY!", `${this.teams[scorer].abbr} +2`, "td", 2.6);
      this.finishDrive("Safety");
      clockStops = true;
      next = { type: "kickoff", team: res.team, free: true };
      text = res.text || "Safety!";
    } else if (res.kind === "touchback") {
      this.recordYardage(res, startY);
      this.startPossession(res.team, 20, "Turnover");
      clockStops = true;
      text = res.text || "Touchback.";
    } else if (endTeam !== off) {
      // turnover
      this.recordYardage(res, startY);
      const y = this.yfog(endTeam, res.z);
      this.teams[off].stats.turnovers++;
      this.startPossession(endTeam, y, P.interception ? "Interception" : "Fumble");
      this.ballX = this.spotX(res.x);
      clockStops = true;
    } else if (res.kind === "incomplete") {
      this.down++;
      clockStops = true;
      this.recordYardage(res, startY);
    } else {
      // tackle / out of bounds / slide
      const y = clamp(this.yfog(off, res.z), 0.5, 99.5);
      this.recordYardage(res, startY);
      this.los = Math.round(y * 2) / 2;
      this.ballX = this.spotX(res.x);
      if (this.drive) this.drive.yds += this.los - startY;
      if (this.los >= this.fdYfog) {
        this.newSet();
        T.stats.firstDowns++;
        if (P.downAtSnap === 3) T.stats.thirdConv++;
        if (P.downAtSnap === 4) T.stats.fourthConv++;
        this.emit({ t: "firstdown" });
        P.madeFirst = true;
      } else this.down++;
      clockStops = res.kind === "oob";
    }

    if (this.down > 4 && res.kind !== "td" && endTeam === off) {
      this.banner("TURNOVER ON DOWNS", "", "turnover", 2.2);
      P.onDowns = true;
      this.finishDrive("Downs");
      this.startPossession(def, 100 - this.los, "Downs");
      clockStops = true;
    }
    this.clockRunning = !clockStops && res.kind !== "incomplete" && res.kind !== "spike";
    if (P.possTeam !== P.startPoss) this.clockRunning = false;
    this.result = { text };
    this.logPlay(text);
    this.pendingNext = next;
    this.checkBigPlayFlags(res);
  }

  recordYardage(res, startY) {
    const P = this.play;
    const off = P.off;
    const T = this.teams[off];
    const passer = P.passer;
    if (P.completion && passer) {
      const rec = P.completion.receiver;
      const catchTeamEnd = P.interception ? null : res.z;
      if (catchTeamEnd != null) {
        const yds = Math.round(this.yfog(off, res.kind === "td" ? this.zOf(off, 100) : res.z) - startY);
        const ps = this.ps(passer.rp), rs = this.ps(rec.rp);
        ps.pYds += yds; rs.recYds += yds; rs.long = Math.max(rs.long, yds);
        T.stats.passYds += yds; T.stats.totYds += yds;
        if (res.kind === "td" && res.team === off) { ps.pTD++; rs.recTD++; }
        if (yds >= 20) T.stats.bigPlays++;
        this.records.longestPlay = Math.max(this.records.longestPlay, yds);
        P.gainYds = yds;
      }
    } else if (P.rusher && !P.thrown && P.possTeam === off) {
      const yds = Math.round(this.yfog(off, res.kind === "td" ? this.zOf(off, 100) : res.z) - startY);
      const rb = P.rusher;
      if (P.sack) {
        T.stats.sacks++; this.ps(rb.rp).sacked++;
        T.stats.totYds += yds;
      } else {
        const s = this.ps(rb.rp);
        s.rAtt++; s.rYds += yds; s.long = Math.max(s.long, yds);
        if (res.kind === "td" && res.team === off) s.rTD++;
        T.stats.rushYds += yds; T.stats.totYds += yds;
        if (yds >= 20) T.stats.bigPlays++;
        this.records.longestPlay = Math.max(this.records.longestPlay, yds);
      }
      P.gainYds = yds;
    }
    if (P.interception && P.intercepter && res.kind === "td" && res.team !== off) this.ps(P.intercepter.rp).defTD++;
    if (P.fumbleRecoverer && res.kind === "td" && res.team !== off) this.ps(P.fumbleRecoverer.rp).defTD++;
  }

  resolveKickoff(res) {
    const P = this.play;
    const kick = P.off, recv = P.def;
    const endTeam = res.team ?? P.possTeam;
    let next = { type: "playcall" };
    this.clockRunning = false;
    if (P.returner && P.returnStartZ != null && endTeam === recv) {
      const s = this.ps(P.returner.rp);
      const yds = Math.round(this.gain(recv, P.returnStartZ, res.kind === "td" ? this.zOf(recv, 100) : res.z));
      s.kr++; s.krYds += yds;
      if (res.kind === "td") { s.retTD++; this.achievementFlags.add("ret_td_" + recv); }
    }
    if (res.kind === "td") {
      this.score(res.team, 6, "td");
      this.banner(res.team === recv ? "KICK RETURN TD!" : "TOUCHDOWN!", "", "td", 3);
      this.emit({ t: "td", team: res.team }); this.play.tdScored = true;
      this.poss = res.team;
      next = { type: "pat", team: res.team };
      this.result = { text: res.text || "Kickoff return for a touchdown!" };
    } else if (res.kind === "safety") {
      this.score(this.other(res.team), 2, "safety");
      this.banner("SAFETY!", "", "td", 2.4);
      next = { type: "kickoff", team: res.team, free: true };
      this.result = { text: "Safety on the return." };
    } else if (res.kind === "touchback") {
      // (a fumble out of the other end zone gives the kicking team the touchback)
      this.startPossession(endTeam, endTeam === recv ? 25 : 20, "Kickoff");
      this.ballX = 0;
      this.result = { text: res.text || "Touchback." };
    } else if (res.kind === "kick_oob") {
      // 25 yards from where it was kicked (the 40 on a normal kickoff), or where it went out if that's better
      this.startPossession(recv, Math.max(100 - (P.kickY + 25), this.yfog(recv, res.z)), "Kickoff");
      this.ballX = 0;
      this.result = { text: `Kickoff out of bounds. Ball at the ${this.yardLineText(recv, this.los)}.` };
    } else {
      this.startPossession(endTeam, this.yfog(endTeam, res.z), "Kickoff");
      this.ballX = this.spotX(res.x);
      if (endTeam === kick && P.fumbleBy) {
        this.banner("FUMBLE RECOVERED!", this.teams[kick].abbr + " ball", "turnover", 2.4);
        this.result = { text: "The return man fumbled and the kicking team recovered!" };
      } else if (endTeam === kick) {
        const onside = P.onside;
        this.banner(onside ? "ONSIDE RECOVERED!" : "KICKING TEAM RECOVERS!", this.teams[kick].abbr + " ball", "turnover", 2.4);
        if (onside) this.achievementFlags.add("onside_" + kick);
        this.result = { text: onside ? "Onside kick recovered by the kicking team!" : "Muffed kickoff recovered by the kicking team!" };
      }
      else this.result = { text: res.kind === "fair" ? `Fair catch at the ${this.yardLineText(recv, this.los)}.` : res.text || `Return to the ${this.yardLineText(endTeam, this.los)}.` };
    }
    this.logPlay(this.result.text);
    this.pendingNext = next;
  }

  resolvePunt(res) {
    const P = this.play;
    const kick = P.off, recv = P.def;
    const endTeam = res.team ?? P.possTeam;
    let next = { type: "playcall" };
    this.clockRunning = false;
    if (this.drive) this.drive.plays++;
    const punter = this.offBody("P");
    if (P.kicked && punter) {
      const s = this.ps(punter.rp);
      s.punts++;
      const landZ = P.landZ ?? P.returnStartZ ?? res.z;
      s.puntYds += Math.round(Math.max(0, this.gain(kick, P.losZ, res.kind === "touchback" ? this.zOf(kick, 100) : landZ)));
    }
    if (P.returner && P.returnStartZ != null && endTeam === recv && res.kind !== "fair") {
      const s = this.ps(P.returner.rp);
      const yds = Math.round(this.gain(recv, P.returnStartZ, res.kind === "td" ? this.zOf(recv, 100) : res.z));
      s.pr++; s.prYds += yds;
      if (res.kind === "td") { s.retTD++; this.achievementFlags.add("ret_td_" + recv); }
    }
    this.finishDrive("Punt");
    if (res.kind === "td") {
      this.score(res.team, 6, "td");
      this.banner(res.team === recv ? "PUNT RETURN TD!" : "TOUCHDOWN!", "", "td", 3);
      this.emit({ t: "td", team: res.team }); this.play.tdScored = true;
      this.poss = res.team;
      next = { type: "pat", team: res.team };
      this.result = { text: res.team === recv ? "Punt returned for a touchdown!" : res.text || "Touchdown!" };
    } else if (res.kind === "safety") {
      this.score(this.other(res.team), 2, "safety");
      this.banner("SAFETY!", "", "td", 2.4);
      next = { type: "kickoff", team: res.team, free: true };
      this.result = { text: res.text || "Safety!" };
    } else if (res.kind === "touchback") {
      // (a fumble out of the other end zone gives the kicking team the touchback)
      this.startPossession(endTeam, 20, "Punt");
      this.ballX = 0;
      this.result = { text: res.text || "Punt into the end zone. Touchback." };
    } else if (res.kind === "fake_fail" || (endTeam === kick && !P.kicked && !P.fumbleBy)) {
      // fake punt or blocked/recovered by kicking team behind the line
      return this.resolveScrimmageFromPunt(res);
    } else {
      const y = this.yfog(endTeam, res.z);
      this.startPossession(endTeam, y, "Punt");
      this.ballX = this.spotX(res.x);
      if (endTeam === kick && P.fumbleBy) { this.banner("FUMBLE RECOVERED!", this.teams[kick].abbr + " ball", "turnover", 2.4); this.result = { text: "The return man fumbled and the kicking team recovered!" }; }
      else if (endTeam === kick) { this.banner("MUFFED PUNT!", this.teams[kick].abbr + " recovers", "turnover", 2.4); this.result = { text: "Muffed punt recovered by the kicking team!" }; }
      else this.result = { text: res.kind === "fair" ? `Fair catch at the ${this.yardLineText(recv, this.los)}.` : res.oob ? `Out of bounds at the ${this.yardLineText(recv, this.los)}.` : res.kind === "downed" ? `Punt downed at the ${this.yardLineText(recv, this.los)}.` : `Punt returned to the ${this.yardLineText(recv, this.los)}.` };
    }
    this.logPlay(this.result.text);
    this.pendingNext = next;
  }

  resolveScrimmageFromPunt(res) {
    // Treat as a normal scrimmage down (fake punt or blocked punt recovered behind the line)
    this.play.kind = "scrimmage";
    this.play.offPlay = OFF_PLAY_BY_ID.fake_punt;
    return this.resolveScrimmage(res);
  }

  resolveFG(res) {
    const P = this.play;
    const off = P.off;
    const K = this.offBody("K");
    const ks = K ? this.ps(K.rp) : null;
    this.clockRunning = false;
    if (P.isPAT) {
      if (ks) ks.xpA++;
      if (res.kind === "fg_good") { if (ks) ks.xpM++; this.score(off, 1, "pat"); this.banner("EXTRA POINT GOOD", "", "score", 1.6); }
      else if (res.kind === "td") {
        // a blocked extra point carried into an end zone is worth 2, to whichever team ran it in
        this.score(res.team, 2, "patreturn");
        P.tdScored = true;
        this.banner("2 POINTS!", `${this.teams[res.team].abbr} ${res.team === off ? "recovers the blocked kick and scores" : "returns the blocked extra point"}`, "score", 2.6);
      }
      else this.banner(res.kind === "fg_block" ? "BLOCKED!" : "NO GOOD", "Extra point", "turnover", 1.8);
      this.patPending = false;
      this.pendingNext = { type: "kickoff", team: off };
      this.result = { text: res.kind === "fg_good" ? "Extra point is good." : res.kind === "td" ? `Blocked extra point ${res.team === off ? "recovered and run in" : "returned"} by ${this.teams[res.team].abbr} for 2 points!` : "Extra point is no good." };
      this.logPlay(this.result.text);
      return;
    }
    if (this.drive) this.drive.plays++;
    const dist = P.fgDist;
    if (ks) ks.fgA++;
    if (res.kind === "fg_good") {
      if (ks) { ks.fgM++; ks.fgLong = Math.max(ks.fgLong, dist); }
      this.score(off, 3, "fg");
      this.banner("FIELD GOAL!", `${dist} yards`, "score", 2.4);
      this.finishDrive("FG");
      this.pendingNext = { type: "kickoff", team: off };
      this.result = { text: `${dist}-yard field goal is GOOD.` };
      if (dist >= 50) this.achievementFlags.add("long_fg_" + off);
    } else if (res.kind === "td") {
      this.score(res.team, 6, "td");
      this.banner("TOUCHDOWN!", "Blocked kick returned!", "td", 3);
      this.poss = res.team;
      this.pendingNext = { type: "pat", team: res.team };
      this.result = { text: "Blocked field goal returned for a touchdown!" };
    } else if (res.kind === "safety") {
      this.score(this.other(res.team), 2, "safety");
      this.banner("SAFETY!", "", "td", 2.4);
      this.finishDrive("Safety");
      this.pendingNext = { type: "kickoff", team: res.team, free: true };
      this.result = { text: "Safety!" };
    } else {
      const blocked = !!P.blocked;
      this.banner(blocked ? "BLOCKED!" : "NO GOOD", `${dist}-yard attempt`, "turnover", 2.2);
      this.finishDrive(blocked ? "Blocked FG" : "Missed FG");
      const def = this.other(off);
      let team = def, spot;
      if (res.kind === "fg_miss" || res.z == null) spot = Math.max(20, 100 - (this.los - 7));
      else if (res.kind === "touchback") spot = 20;
      else if (res.team === off) spot = 100 - clamp(this.yfog(off, res.z), 1, 99);
      else { team = res.team; spot = clamp(this.yfog(res.team, res.z), 1, 99); }
      this.startPossession(team, spot, "FG");
      this.ballX = res.x != null && res.kind !== "fg_miss" ? this.spotX(res.x) : 0;
      this.pendingNext = { type: "playcall" };
      this.result = { text: blocked ? `${dist}-yard field goal is BLOCKED.` : `${dist}-yard field goal is NO GOOD.` };
    }
    this.logPlay(this.result.text);
  }

  // ---------------- penalties during the live play
  evaluatePenalties(res) {
    const P = this.play;
    const pens = P.penalties.filter((p) => !p.pre);
    if (!pens.length) return null;
    const pen = pens[0];
    const off = P.off;
    const offenseFoul = pen.team === off;
    let accepted = true;
    if (offenseFoul) {
      // defense declines if the play was already bad for the offense
      const lost = res.kind === "incomplete" || res.kind === "safety" || (res.team !== undefined && res.team !== off) ||
        (res.z != null && this.yfog(off, res.z) <= (P.losAtSnap ?? this.los) - pen.yards + 1);
      if (lost) accepted = false;
    } else {
      // offense declines if the play gained more than the penalty
      const gained = res.kind === "td" && res.team === off ? 99 : res.z != null && res.team === off ? this.yfog(off, res.z) - (P.losAtSnap ?? this.los) : -99;
      const spotGain = pen.spotY != null ? pen.spotY - (P.losAtSnap ?? this.los) : pen.yards;
      if (gained >= spotGain && (res.kind !== "incomplete")) accepted = false;
      if (res.kind === "td" && res.team === off) accepted = false;
    }
    pen.accepted = accepted;
    if (!accepted) {
      this.emit({ t: "flag" });
      this.banner("FLAG — DECLINED", pen.text, "flag", 1.8);
      this.logPlay(`Penalty on ${this.teams[pen.team].abbr}: ${pen.text} (declined).`);
    }
    return pen;
  }

  applyLivePenalty(pen, res) {
    const P = this.play;
    const off = P.off;
    const T = this.teams[pen.team];
    T.stats.penalties++; T.stats.penYds += pen.yards;
    this.emit({ t: "flag" });
    const start = P.losAtSnap ?? this.los;
    if (pen.team === off) {
      const yds = Math.min(pen.yards, Math.floor(start / 2));
      this.los = start - yds;
    } else {
      if (pen.spotY != null && pen.spotY > start) this.los = Math.min(99, pen.spotY);
      else this.los = Math.min(start + Math.min(pen.yards, Math.floor((100 - start) / 2)), 99);
      if (pen.autoFirst || this.los >= this.fdYfog) this.newSet();
    }
    if (this.los >= 100) this.los = 99;
    const num = pen.num || this.flagNumber(pen.team);
    this.banner("FLAG", `${pen.text}, ${T.abbr} #${num} — ${pen.spotY != null ? "spot foul" : pen.yards + " yards"}${pen.autoFirst ? ", automatic first down" : ""}`, "flag", 2.6);
    this.logPlay(`PENALTY: ${pen.text} on ${T.abbr}. ${pen.team === off ? "Replay the down." : "Automatic first down."}`);
    this.clockRunning = false;
    this.result = { text: pen.text };
    this.pendingNext = { type: "playcall" };
    if (P.isTwoPt) { this.pendingNext = { type: "playcall" }; }
  }

  // ---------------- flow after the whistle
  proceed() {
    if (this.otWinPending != null) { this.endGame(); return; }
    const next = this.pendingNext || { type: "playcall" };
    this.pendingNext = null;
    // CPU timeouts to save clock
    this.cpuTimeouts();
    if (next.type === "pat") { this.startPAT(next.team); return; }
    if (this.clock <= 0 && !this.patPending) { this.endQuarter(next); return; }
    if (next.type === "kickoff") { this.setupKickoff(next.team, { free: next.free }); return; }
    this.toPlaycall();
  }

  toPlaycall() {
    this.checkpoint({ type: "playcall" });
    this.calls = { off: null, def: null };
    if (this.patPending && !this.play?.isTwoPt) { /* two-point play call */ }
    // Two-minute warning at the whistle
    if ((this.quarter === 2 || this.quarter === 4) && this.clock <= 120 && this.clock > 0 && !this.twoMinDone[this.quarter] && this.clock < 121) {
      this.twoMinWarning();
    }
    this.setupPlaycallState();
    this.setPhase("playcall");
  }

  setupPlaycallState() {
    // place players back at a neutral huddle spot so the field looks alive
    const off = this.poss;
    const losZ = this.zOf(off, this.los);
    this.origin = { x: this.ballX, z: losZ, f: this.dir[off] };
    this.ball.st = "placed"; this.ball.holder = null; this.ball.x = this.ballX; this.ball.z = losZ; this.ball.y = 0.15;
    for (const b of this.bodies) { b.hasBall = false; b.state = "ok"; }
    const O = this.teamBodies(off), D = this.teamBodies(this.other(off));
    O.forEach((b, i) => {
      const a = (i / 11) * Math.PI * 2;
      const p = this.rel(Math.cos(a) * 2.2, -8 + Math.sin(a) * 1.6);
      b.x = p.x; b.z = p.z; b.vx = b.vz = 0; b.face = Math.atan2(this.ballX + 0 - b.x, (losZ - this.origin.f * 8) - b.z);
      b.ctrl = false; b.key = 0;
    });
    D.forEach((b, i) => {
      const a = (i / 11) * Math.PI * 2;
      const p = this.rel(Math.cos(a) * 2.2, 8 + Math.sin(a) * 1.6);
      b.x = p.x; b.z = p.z; b.vx = b.vz = 0; b.face = Math.atan2(this.ballX - b.x, (losZ + this.origin.f * 8) - b.z);
      b.ctrl = false; b.key = 0;
    });
    this.eachHuman(() => { this.controlled = null; });
    this.controlled = null;
  }

  cpuTimeouts() {
    if (this.clock <= 0 || !this.clockRunning) return;
    for (const t of [0, 1]) {
      if ((this.isUser(t) && !this.pro) || this.teams[t].timeouts <= 0) continue;
      const diffS = this.teams[t].score - this.teams[this.other(t)].score;
      const q = this.quarter;
      const hasBall = this.pendingNext?.type === "playcall" && this.poss === t;
      // defense trailing late: stop the clock
      if (q >= 4 && diffS <= 0 && !hasBall && this.clock < 150 && this.clock > 5) { this.callTimeout(t); return; }
      // offense driving late, needs points
      if ((q === 2 || q >= 4) && hasBall && this.clock < 40 && this.clock > 3 && (q === 2 || diffS <= 0)) { this.callTimeout(t); return; }
    }
  }

  callTimeout(team) {
    const T = this.teams[team];
    if (T.timeouts <= 0) return false;
    if (!(this.phase === "playcall" || this.phase === "whistle" || this.phase === "presnap")) return false;
    if (this.phase === "presnap" && this.play?.kind === "kickoff") return false;
    T.timeouts--;
    this.clockRunning = false;
    this.playClock = 25;
    this.banner("TIMEOUT", `${T.def.city} ${T.def.name} (${T.timeouts} left)`, "info", 1.6);
    this.logPlay(`Timeout ${T.abbr}.`);
    this.emit({ t: "timeout", team });
    // A timeout at the line sends both teams back to the huddle, so either side can change its play.
    const P = this.play;
    if (this.phase === "presnap" && P && !P.snapped && !this.patPending && (P.kind === "scrimmage" || P.kind === "punt" || P.kind === "fg")) {
      this.toPlaycall();
      this.emit({ t: "recall", team });
    }
    return true;
  }

  startPAT(team) {
    this.checkpoint({ type: "pat", team });
    this.poss = team;
    this.patTeam = team;
    this.patPending = true;
    if (this.ot) { this.otWinPending = team; this.endGame(); return; }
    this.setPhase("pat");
  }

  cpuPATChoice(team) {
    const d = this.teams[team].score - this.teams[this.other(team)].score; // after TD
    const late = this.quarter > 4 || (this.quarter === 4 && this.clock < this.qtrLen * 0.75);
    if (late && [-2, -5, -9, -12, -16, 1, 5].includes(d)) return "two";
    if (this.quarter >= 4 && this.clock < 30 && d === -1) return "two"; // play to win at the end
    return "kick";
  }

  choosePAT(choice) {
    if (this.phase !== "pat") return;
    const team = this.patTeam;
    this.poss = team;
    this.ballX = 0;
    if (choice === "two") {
      this.los = 98; this.down = 1; this.fdYfog = 100;
      this.calls = { off: null, def: null };
      this.setupPlaycallState();
      this.setPhase("playcall");
      this.play = { ...(this.play || {}), isTwoPt: true };
    } else {
      this.setupFG({ pat: true });
    }
  }

  // ---------------- quarters
  endQuarter(next) {
    const q = this.quarter;
    this.clockRunning = false;
    this.emit({ t: "quarter", q });
    this.afterBreak = next || this.pendingNext || { type: "playcall" };
    if (q === 2) {
      this.banner("HALFTIME", `${this.teams[0].abbr} ${this.teams[0].score} — ${this.teams[1].abbr} ${this.teams[1].score}`, "info", 2.5);
      this.logPlay("End of first half.");
      this.setPhase("halftime");
      return;
    }
    if (q >= 4) {
      const s0 = this.teams[0].score, s1 = this.teams[1].score;
      const maxOT = this.playoff ? 99 : 5;
      if (s0 !== s1 || q >= maxOT) { this.endGame(); return; }
      // overtime
      this.quarter++;
      this.ot = true;
      this.clock = Math.min(this.qtrLen, 600);
      this.dir = [this.dir[0] * -1, this.dir[1] * -1];
      for (const t of this.teams) t.timeouts = 2;
      this.twoMinDone[this.quarter] = true;
      this.banner("OVERTIME", "Sudden death — next score wins", "info", 2.8);
      this.logPlay("Overtime begins.");
      const recv = this.rng() < 0.5 ? 0 : 1;
      this.afterBreak = { type: "kickoff", team: this.other(recv) };
      this.breakDur = 2.8;
      this.setPhase("break");
      return;
    }
    this.quarter++;
    this.clock = this.qtrLen;
    this.dir = [this.dir[0] * -1, this.dir[1] * -1];
    this.banner(`End of ${ordinal(q)} Quarter`, `${this.teams[0].abbr} ${this.teams[0].score} — ${this.teams[1].abbr} ${this.teams[1].score}`, "info", 2.2);
    this.logPlay(`End of ${ordinal(q)} quarter.`);
    this.breakDur = 2.4;
    this.setPhase("break");
  }

  continueAfterBreak() {
    const next = this.afterBreak || { type: "playcall" };
    this.afterBreak = null;
    if (next.type === "kickoff") this.setupKickoff(next.team, { free: next.free });
    else if (next.type === "pat") this.startPAT(next.team);
    else this.toPlaycall();
  }

  continueHalftime() {
    if (this.phase !== "halftime") return;
    this.quarter = 3;
    this.clock = this.qtrLen;
    this.dir = [this.dir[0] * -1, this.dir[1] * -1];
    for (const t of this.teams) t.timeouts = 3;
    if (this.drive) this.finishDrive("Half");
    const kicker = this.openingReceiver ?? 1;
    // fresh legs at the half
    for (const [id, en] of this.energy) this.energy.set(id, Math.min(100, en + 35));
    this.setupKickoff(kicker);
  }

  endGame() {
    this.clockRunning = false;
    this.final = true;
    if (this.drive) this.finishDrive("End");
    const s0 = this.teams[0].score, s1 = this.teams[1].score;
    this.winner = s0 > s1 ? 0 : s1 > s0 ? 1 : -1;
    this.banner("FINAL", `${this.teams[0].abbr} ${s0} — ${this.teams[1].abbr} ${s1}`, "info", 4);
    this.logPlay(`Final: ${this.teams[0].abbr} ${s0}, ${this.teams[1].abbr} ${s1}.`);
    this.setPhase("final");
  }

  // Where a team's head coach stands: on his own sideline (home on -x), level with the ball
  // but never far from midfield. The renderer draws the coaches here too.
  coachSpot(team, ballZ = 0) {
    const side = team === 0 ? -1 : 1;
    return { x: side * (FIELD.halfW + 4.5), z: clamp(ballZ, -20, 20), side };
  }

  // After the final whistle the winners run together and celebrate, and the losers walk off
  // to their sideline. A tie: both teams walk to midfield to shake hands. Visual only: it
  // uses its own random numbers so saved-game replays stay exact.
  stepFinal(dt) {
    const B = this.ball;
    if (!this.finalPlan) {
      const gx = clamp(B.x * 0.3, -8, 8), gz = clamp(B.z, -25, 25);
      this.finalGather = { x: gx, z: gz };
      let seed = 97;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      this.finalPlan = this.bodies.map((b) => {
        const win = this.winner === b.team, tie = this.winner < 0;
        if (win || tie) {
          const a = rnd() * Math.PI * 2, r = (tie ? 4 : 1.5) + rnd() * (tie ? 3 : 4);
          return { x: gx + Math.cos(a) * r, z: gz + Math.sin(a) * r, sp: tie ? 2.2 : 5.5 + rnd() * 2, wait: rnd() * 0.6, win: win };
        }
        const side = b.x >= 0 ? 1 : -1;
        return { x: side * (FIELD.halfW + 4), z: clamp(b.z + (rnd() - 0.5) * 10, -45, 45), sp: 1.6 + rnd() * 0.6, wait: 0.4 + rnd() * 1.2, win: false, sad: true };
      });
      B.st = "dead"; B.holder = null;
      for (const b of this.bodies) { if (b.eng) this.breakEng(b.eng); b.hasBall = false; }
      // playoffs and the championship: two players carry the cooler over and dump it on the winning coach
      if (this.postseason && this.winner >= 0) {
        const c = this.coachSpot(this.winner, B.z);
        const near = this.teamBodies(this.winner).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z)).slice(0, 2);
        near.forEach((b, j) => {
          this.finalPlan[b.idx] = { x: c.x + c.side * 1.35, z: c.z + (j ? 0.72 : -0.72), sp: 6.8, wait: 0.3, win: true, dump: true };
        });
        this.gatorade = { team: this.winner, x: c.x, z: c.z, side: c.side, t: -1, dumpers: near.map((b) => b.idx) };
      }
    }
    const GT = this.gatorade;
    if (GT) {
      if (GT.t < 0) {
        const there = GT.dumpers.every((i) => { const b = this.bodies[i], p = this.finalPlan[i]; return Math.hypot(b.x - p.x, b.z - p.z) < 0.7; });
        if ((there && this.phaseT > 1.2) || this.phaseT > 12) GT.t = 0;
      } else GT.t += dt;
    }
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i], p = this.finalPlan[i];
      if (b.state === "down") { b.stT -= dt; if (b.stT <= 0) b.state = "ok"; b.vx = b.vz = 0; continue; }
      const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz);
      let tvx = 0, tvz = 0;
      if (this.phaseT > p.wait && d > 0.5) { const sp = Math.min(p.sp, d * 2); tvx = dx / d * sp; tvz = dz / d * sp; }
      const k = Math.min(1, dt * 5);
      b.vx += (tvx - b.vx) * k; b.vz += (tvz - b.vz) * k;
      b.x += b.vx * dt; b.z += b.vz * dt;
      const moving = Math.hypot(b.vx, b.vz) > 0.6;
      if (moving) b.face = Math.atan2(b.vx, b.vz);
      else if (p.dump) b.face = Math.atan2(-GT.side, 0); // facing the coach's back, toward the field
      else if (p.win) b.face = Math.atan2(this.finalGather.x - b.x, this.finalGather.z - b.z);
      b.anim = "";
      if (p.dump) { b.state = GT.t >= 0 && GT.t < 2.4 ? "dump" : GT.t >= 2.4 ? "celebrate" : "ok"; continue; }
      b.state = p.sad ? "dejected" : p.win && !moving && this.phaseT > p.wait ? "celebrate" : "ok";
    }
  }

  // ---------------- save and resume (season games can be continued another time)
  // A checkpoint is kept at the start of every play call, kickoff and extra
  // point: the game state plus the random number generator. Everything the
  // player does after it (every step's input and every command) is recorded,
  // so a saved game is replayed to the exact moment it was left, mid-play
  // included. Leaving during a bad play doesn't undo it.
  checkpoint(at) {
    const S = { v: 2, at, rng: this.rng.get(), time: this.time, clockRunning: !!this.clockRunning, playClock: this.playClock ?? 25, lastCall: this.lastCall };
    for (const k of CK_KEYS) S[k] = this[k];
    S.teams = this.teams.map((t) => ({ score: t.score, timeouts: t.timeouts, stats: t.stats, qScores: t.qScores }));
    S.pstats = Object.fromEntries(this.pstats);
    S.injured = [...this.injured];
    S.energy = Object.fromEntries(this.energy);
    S.achievementFlags = [...this.achievementFlags];
    S.log = this.log.slice(-150);
    // copied now: these objects keep changing during the game
    this.ck = JSON.parse(JSON.stringify(S));
    this.rec = { n: 0, ins: [], calls: [], last: null };
  }

  recordInput(inp) {
    const pr = inp.pressed?.size ? [...inp.pressed].sort() : 0;
    const held = inp.held?.size ? [...inp.held].sort() : 0;
    const sr = pr && inp.screenRight ? [inp.screenRight.x, inp.screenRight.z] : 0;
    const ms = inp.mouse && (inp.mouse.held || inp.mouse.clicked) ? [inp.mouse.x ?? null, inp.mouse.z ?? null, inp.mouse.held ? 1 : 0, inp.mouse.clicked ? 1 : 0, inp.mouse.pick ?? -1] : 0;
    const key = JSON.stringify([inp.mx || 0, inp.mz || 0, inp.sprint ? 1 : 0, pr, held, sr, ms, this.autoSwitch === false ? 0 : 1]);
    const R = this.rec;
    if (R.last === key) R.ins[R.ins.length - 1][1]++;
    else { R.ins.push([key, 1]); R.last = key; }
    R.n++;
  }

  // What to save: the last checkpoint and everything recorded since.
  snapshot() {
    if (!this.ck || this.final) return null;
    return { ...this.ck, rec: { n: this.rec.n, ins: this.rec.ins, calls: this.rec.calls } };
  }

  restore(S) {
    const keys = [...CK_KEYS, "time", "lastCall", "playClock"];
    const fresh = this.xfState;
    for (const k of keys) if (S[k] !== undefined) this[k] = S[k];
    // a game saved before the X-Factors changed: whoever has a different one now starts over
    this.xfState = Object.fromEntries(Object.entries(fresh).map(([pid, x]) => [pid, S.xfState?.[pid]?.id === x.id ? { ...x, ...S.xfState[pid] } : x]));
    S.teams.forEach((t, i) => Object.assign(this.teams[i], t));
    this.pstats = new Map(Object.entries(S.pstats || {}));
    this.injured = new Set(S.injured || []);
    for (const [id, en] of Object.entries(S.energy || {})) this.energy.set(id, en);
    this.achievementFlags = new Set(S.achievementFlags || []);
    this.log = S.log || [];
    for (const i of [0, 1]) this.rebuildDepth(i);
    this.clockRunning = !!S.clockRunning;
    this.throwKey = null; this.mouseThrow = null; this.hotRouteSel = null; this.pendingAutoSwitch = false;
    this.events = [];
    if (S.rng != null) this.rng.set(S.rng);
    const at = S.at;
    if (at.type === "kickoff") this.setupKickoff(at.team, { free: at.free });
    else if (at.type === "pat") this.startPAT(at.team);
    else this.toPlaycall();
    if (S.rec) this.replay(S.rec);
    this.events = [];
  }

  replay(rec) {
    const calls = rec.calls || [];
    let ci = 0, n = 0;
    const runCalls = () => {
      while (ci < calls.length && calls[ci][0] <= n) {
        const [, name, args] = calls[ci++];
        if (RECORDED_CALLS.includes(name)) this[name](...args);
      }
    };
    for (const [key, count] of rec.ins) {
      const [mx, mz, sprint, pr, held, sr, ms, auto] = JSON.parse(key);
      const inp = {
        mx, mz, sprint: !!sprint, pressed: new Set(pr || []), held: new Set(held || []),
        screenRight: sr ? { x: sr[0], z: sr[1] } : null,
        mouse: ms ? { x: ms[0], z: ms[1], held: !!ms[2], clicked: !!ms[3], pick: ms[4] } : null,
      };
      this.autoSwitch = !!auto;
      for (let i = 0; i < count; i++) {
        runCalls();
        this.update(STEP, inp);
        this.events = [];
        n++;
      }
    }
    runCalls();
  }

  yardLineText(team, y) {
    y = Math.round(y);
    if (y === 50) return "50";
    if (y < 50) return `${this.teams[team].abbr} ${y}`;
    return `${this.teams[this.other(team)].abbr} ${100 - y}`;
  }

  downText() {
    const toGo = this.fdYfog - this.los;
    const dd = this.fdYfog >= 100 ? "Goal" : toGo < 1 ? "Inches" : Math.round(toGo);
    return `${ordinal(this.down)} & ${dd}`;
  }

  checkBigPlayFlags(res) {
    const P = this.play;
    if (P.interception && res.kind === "td") this.achievementFlags.add("pick6_" + res.team);
    if (P.hail && P.completion && res.kind === "td") this.achievementFlags.add("hail_" + P.off);
    if ((P.gainYds || 0) >= 80 && res.kind === "td") this.achievementFlags.add("long_td_" + (res.team ?? P.off));
    if (res.kind === "td" && P.gainYds > 0) { const tm = res.team ?? P.off; this.records.longestTD[tm] = Math.max(this.records.longestTD[tm], Math.round(P.gainYds)); }
  }

  // ---------------- CPU play calling
  situation(team) {
    const opp = this.other(team);
    return {
      down: this.down, toGo: this.fdYfog - this.los, y: this.los, q: this.quarter, clock: this.clock,
      diff: this.teams[team].score - this.teams[opp].score, to: this.teams[team].timeouts, goal: this.fdYfog >= 100,
      late: this.quarter >= 4 || this.ot, half: this.quarter === 2,
    };
  }

  maxFG(team) {
    const k = this.teams[team].depth.K?.[0];
    const kpw = k ? k.r.kpw : 70;
    let m = 26 + kpw * 0.36;
    if (this.weather === "snow" || this.weather === "rain") m -= 4;
    return m;
  }

  cpuCallOffense(team) {
    const s = this.situation(team);
    const style = this.teams[team].def.style || { pass: 0.5 };
    const fgDist = 100 - s.y + 17;
    const inRange = fgDist <= this.maxFG(team) - 2;
    const clockLeft = s.clock + (s.q === 1 || s.q === 3 ? this.qtrLen : 0);
    const call = (id, tempo) => ({ id, flip: this.rng() < 0.5 ? 1 : -1, tempo: tempo || this.cpuTempo(s) });
    if (this.patPending) return this.cpuPickPlay(team, s, this.rng() < 0.55 ? "pass" : "run", ["goal", "short"]);
    // victory formation
    if (s.late && s.diff > 0 && this.down <= 4) {
      const remainingDowns = 4 - s.down + 1;
      const oppTO = this.teams[this.other(team)].timeouts;
      if (s.clock <= (remainingDowns - oppTO) * 38 + 2 && s.clock > 0) return call("kneel", "chew");
    }
    if (s.half && s.clock < 40 && s.diff >= -99 && s.y < 30 && s.down < 4) {
      if (s.clock < 25) return call("kneel", "chew");
    }
    // end of half / game: field goal
    if ((s.half || s.late) && s.clock <= 6 && inRange && (s.half || (s.diff >= -3 && s.diff <= 0))) return call("fg");
    // desperation
    if ((s.half || s.late) && s.clock <= 8 && s.y >= 40 && (s.half ? !inRange : s.diff < 0 && (s.diff < -3 || !inRange))) return call("hail_mary", "hurry");
    if (s.down === 4) {
      const needTD = s.late && s.diff < -3 && s.clock < 240;
      const desperate = s.late && s.diff < 0 && s.clock < 150;
      const goForIt = desperate || needTD || (s.toGo <= 1 && s.y >= 40 && s.y <= 75 && this.rng() < 0.55) || (s.toGo <= 2 && s.y >= 60 && !inRange && this.rng() < 0.6) || (s.toGo <= 3 && s.y >= 50 && s.y < 63 && !inRange && this.rng() < 0.35);
      if (inRange && !needTD && !(desperate && s.diff < -3)) return call("fg");
      if (!goForIt) return call("punt");
    }
    // spike to stop the clock
    if ((s.late || s.half) && this.clockRunning && s.clock < 25 && s.clock > 3 && s.to === 0 && s.down < 4 && (s.half || s.diff <= 0) && this.rng() < 0.7) return call("spike", "hurry");
    let passP = style.pass ?? 0.5;
    if (s.down === 3 && s.toGo >= 6) passP = 0.88;
    else if (s.down === 3 && s.toGo <= 2) passP = 0.35;
    else if (s.down === 2 && s.toGo >= 9) passP += 0.15;
    else if (s.toGo <= 1) passP = 0.25;
    if (s.late && s.diff < 0 && s.clock < 240) passP = 0.82;
    if (s.half && s.clock < 90) passP = 0.78;
    if (s.late && s.diff > 0 && s.clock < 360) passP = 0.22;
    const tags = [];
    if (s.y >= 93) tags.push("goal");
    if (s.toGo <= 2) tags.push("short");
    if (s.toGo >= 12 || (s.down >= 3 && s.toGo >= 7)) tags.push("long");
    else if (s.toGo >= 3) tags.push(s.down === 1 && this.rng() < 0.5 ? "medium" : "quick");
    if ((s.late && s.diff < 0 && s.clock < 120) || (s.half && s.clock < 60)) tags.push("sideline");
    // rare trick play
    if (this.rng() < 0.025 && s.y > 30 && s.y < 80 && s.down < 3) {
      const tricks = OFF_PLAYS.filter((p) => p.tags.includes("trick") && p.form !== "punt");
      return call(pick(this.rng, tricks).id);
    }
    return this.cpuPickPlay(team, s, this.rng() < passP ? "pass" : "run", tags);
  }

  cpuTempo(s) {
    if ((s.late && s.diff < 0 && s.clock < 300) || (s.half && s.clock < 120)) return "hurry";
    if (s.late && s.diff > 0) return "chew";
    return "normal";
  }

  cpuPickPlay(team, s, type, tags) {
    let pool = OFF_PLAYS.filter((p) => p.type === type && !p.tags.includes("special") && !p.tags.includes("trick"));
    if (s.y >= 96 || this.patPending) pool = pool.filter((p) => p.form === "goalline" || p.tags.includes("short") || p.tags.includes("quick"));
    else pool = pool.filter((p) => p.form !== "goalline" || s.toGo <= 1);
    if (!pool.length) pool = OFF_PLAYS.filter((p) => p.type === type && !p.tags.includes("special"));
    const last = this.lastCall[team];
    const chosen = weightedPick(this.rng, pool, (p) => {
      let w = 1;
      for (const t of tags) if (p.tags.includes(t)) w += 1.6;
      if (s.toGo >= 12 && p.tags.includes("deep")) w += 1;
      if (p.tags.includes("deep") && !tags.includes("long")) w *= 0.45;
      if (s.toGo <= 3 && p.tags.includes("deep")) w *= 0.4;
      if (p.id === "qb_sneak" && s.toGo > 1) w *= 0.05;
      if (p.id === last) w *= 0.3;
      return w;
    });
    return { id: chosen.id, flip: this.rng() < 0.5 ? 1 : -1, tempo: this.cpuTempo(s) };
  }

  cpuCallDefense(team) {
    const off = this.other(team);
    const s = this.situation(off);
    const style = this.teams[team].def.style || { blitz: 0.3 };
    let forms;
    if (s.y >= 95 || (this.patPending && this.los >= 97)) forms = ["goalline"];
    else if (s.toGo <= 1 && s.down >= 3) forms = ["goalline", "43"];
    else if (s.toGo >= 10 && s.down >= 3) forms = ["dime", "nickel"];
    else if (s.toGo >= 7 && s.down >= 2) forms = ["nickel", "nickel", "dime", "43"];
    else forms = this.teams[team].def.id.charCodeAt(0) % 2 ? ["43", "43", "nickel", "34"] : ["34", "34", "nickel", "43"];
    const form = pick(this.rng, forms);
    let pool = DEF_PLAYS.filter((p) => p.form === form);
    const blitzP = clamp((style.blitz ?? 0.3) + (s.down === 3 ? 0.1 : 0) + (this.diff.id >= 2 ? 0.05 : 0), 0.05, 0.7);
    const wantBlitz = this.rng() < blitzP;
    const prevent = s.late && s.diff < 0 && s.diff >= -8 && s.clock < 40; // offense trailing by one score
    const chosen = weightedPick(this.rng, pool, (p) => {
      let w = 1;
      if (wantBlitz && p.tags.includes("blitz")) w += 2;
      if (!wantBlitz && p.tags.includes("blitz")) w *= 0.25;
      if (prevent && p.tags.includes("prevent")) w += 6;
      if (s.toGo <= 2 && p.tags.includes("run")) w += 1.5;
      if (s.toGo >= 8 && p.tags.includes("deep")) w += 1;
      if (p.tags.includes("allout") && s.toGo > 5) w *= 0.4;
      return w;
    });
    return { id: chosen.id, flip: 1 };
  }

  // Coach's suggestion for the user's offense
  // Suggestions for the play-call screen. They don't use up random numbers,
  // so looking at the menu never changes how the game plays out.
  suggestPlay() { return this.withRng(() => this.cpuCallOffense(this.poss).id); }
  suggestDefense(team) { return this.withRng(() => this.cpuCallDefense(team).id); }
  withRng(fn) {
    const a = this.rng.get();
    try { return fn(); } finally { this.rng.set(a); }
  }
}

export const DL_SLOTS = new Set(["DE1", "DE2", "DT1", "DT2", "NT"]);

Object.assign(Match.prototype, SIM, AI, LINE);
