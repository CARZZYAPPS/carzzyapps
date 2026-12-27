// The defensive line: pass-rush moves, stunts, reading runs and playing off blocks.
// Mixed into Match.prototype, so `this` is the Match.
import { clamp, dist } from "./util.js";

// What each move is made of: the rusher's ratings (atk) against the blocker's (def), how long
// it takes, and what a tie is worth (base).
const MOVES = {
  swim: { atk: (b) => b.r("fnm") * 0.7 + b.r("agi") * 0.15 + b.r("awr") * 0.15, def: (o) => o.r("blk") * 0.75 + o.r("agi") * 0.25, dur: 0.36, base: 0.32 },
  spin: { atk: (b) => b.r("fnm") * 0.45 + b.r("agi") * 0.55, def: (o) => o.r("blk") * 0.6 + o.r("awr") * 0.4, dur: 0.42, base: 0.29 },
  bull: { atk: (b) => b.r("pwm") * 0.6 + b.r("str") * 0.4, def: (o) => o.r("str") * 0.6 + o.r("blk") * 0.4, dur: 0.75, base: 0.42 },
};

export const LINE = {
  // which way "+1 across the field" (latOf) points in world x
  latX() { return -this.origin.f; },

  // Is he rushing the passer (or taking on a run block) with a blocker on him, on a normal play?
  canRush(d) { return this.play?.kind === "scrimmage" && d.team === this.play.def && d.engBy.length > 0 && d.state === "ok" && !d.hasBall; },

  // Try a move on the man blocking him. side: +1 or -1 across the field (see latOf).
  rushMove(d, kind, side = 1) {
    if (!this.canRush(d) || d.move || d.rushCd > 0) return false;
    const M = MOVES[kind], es = d.engBy, o = es[0].o;
    const pass = es[0].mode === "pass";
    let p = M.base + (M.atk(d) - M.def(o)) * 0.011;
    if (!pass) p += (d.r("shd") - 74) * 0.006 - 0.06;
    p += clamp(es[0].t - 1.6, 0, 1.5) * 0.12;      // blockers tire the longer it lasts
    if (d.lastMove === kind) p -= 0.14;            // he has just seen that one
    if (d.has(pass ? "rusher" : "stuffer")) p += 0.07;
    if (es.some((e) => e.o.has(pass ? "passpro" : "mauler"))) p -= 0.07;
    const wall = es.some((e) => e.o.zone("wall")), power = d.zone("unstoppable");
    if (wall !== power) p += wall ? -0.2 : 0.2;
    if (d.ctrl && d.userDriven) p += 0.06;         // a person picks his moment
    if (es.length > 1) p *= 0.4;
    const x = this.latX() * side;                  // is that to his own right or left?
    d.move = { kind, side, t: 0, dur: M.dur, win: this.rng() < clamp(p, 0.05, 0.82), anim: kind === "swim" ? (-Math.cos(d.face) * x > 0 ? "swimR" : "swimL") : kind === "spin" ? (-Math.cos(d.face) * x > 0 ? "rushSpinR" : "rushSpinL") : "bull" };
    d.lastMove = kind;
    d.rushCd = M.dur + 0.7;
    this.emit({ t: "rushmove" });
    return true;
  },

  // Runs the move he's making. True once it has freed him.
  stepRushMove(d, dt) {
    const m = d.move;
    if (!m) return false;
    m.t += dt;
    if (m.t < m.dur) return false;
    d.move = null;
    // a bull rush drives the blocker back; it only sometimes gets rid of him
    if (m.kind === "bull") { if (m.win) d.shed = (d.shed || 0) + 0.4; return false; }
    if (!m.win) { d.shed = Math.max(0, (d.shed || 0) - 0.15); return false; }
    d.slip = m.side;
    return true;
  },

  // A person's buttons while he's being blocked: Q and E swim left or right, R spins, F bull rushes.
  // True if one of them was his to use.
  userRush(c, pr, inp) {
    if (!this.canRush(c)) return false;
    const right = Math.sign((inp.screenRight || { x: -1 }).x || -1) * this.latX(); // screen right, across the field
    const kind = pr.has("jukeL") || pr.has("jukeR") ? "swim" : pr.has("spin") ? "spin" : pr.has("stiff") ? "bull" : null;
    if (!kind) return false;
    c.userDriven = true;
    const steer = inp.mx * this.latX();
    const side = kind === "swim" ? (pr.has("jukeL") ? -right : right) : Math.abs(steer) > 0.25 ? Math.sign(steer) : this.rushSide(c, c.engBy[0].o);
    this.rushMove(c, kind, side);
    return true;
  },

  // Is he still after the quarterback? Then being blocked is no reason to take you off him.
  stillRushing(c) { return !!c.move || (this.canRush(c) && c.engBy[0].mode === "pass" && !!this.play.passer?.hasBall); },

  // Computer linemen (and yours, until you steer him) pick a move when they've been held up.
  chooseRushMove(d) {
    const e = d.engBy[0], P = this.play;
    if (d.move || d.rushCd > 0 || !this.canRush(d) || e.mode !== "pass" || !P.passer?.hasBall) return;
    if (d.ctrl && d.userDriven) return;
    if (d.moveAt == null) d.moveAt = 0.25 + this.rng() * 0.6;
    if (e.t < d.moveAt) return;
    const w = Object.keys(MOVES).map((k) => Math.exp((MOVES[k].atk(d) - MOVES[k].def(e.o)) / 9) * (k === d.lastMove ? 0.35 : 1) * (k === "spin" ? 0.5 : 1));
    let r = this.rng() * (w[0] + w[1] + w[2]), i = 0;
    while (i < 2 && (r -= w[i]) > 0) i++;
    this.rushMove(d, Object.keys(MOVES)[i], this.rushSide(d, e.o));
    d.rushCd += this.rng() * 0.5;
  },

  // The side of the blocker to beat him on: ends mostly outside, everyone else where there's room.
  rushSide(d, o) {
    if (d.role?.contain && this.rng() < 0.7) return d.role.contain;
    const room = (s) => {
      let n = 9;
      for (const b of this.teamBodies(o.team)) {
        if (b === o || b.hasBall || b.state === "down") continue;
        const dl = (this.latOf(b.x) - this.latOf(o.x)) * s;
        if (dl > 0 && Math.abs(b.z - o.z) < 2.5) n = Math.min(n, dl);
      }
      return n;
    };
    const q = this.play.carrierIsRunner || this.play.handoff ? this.ball : this.play.passer || this.ball;
    return room(1) + Math.sign(this.latOf(q.x) - this.latOf(d.x)) * 0.5 >= room(-1) ? 1 : -1;
  },

  // Linemen read a run from the blocks in front of them: where to go to meet it, or null while
  // it still looks like a pass (or it isn't a plain run).
  readRun(d, r) {
    const P = this.play;
    if (!P.runRead || P.thrown || d.pos !== "DL" || this.qbRunning()) return null;
    if (r.readT == null) r.readT = (0.3 + (100 - d.r("awr")) * 0.007) * Math.max(1, this.diff.react);
    if (P.t < r.readT) return null;
    const c = this.teamBodies(P.off).find((x) => x.role?.type === "runner");
    if (!c) return null;
    const T = clamp(dist(d.x, d.z, c.x, c.z) / d.maxSpd, 0.3, 0.9);
    return this.rel(this.latOf(c.x + c.vx * T), clamp(this.depthOf(c.z + c.vz * T), -2.5, 1));
  },

  // Stunts on passing downs: a tackle goes at the guard's outside shoulder and the end loops
  // behind him into the middle, or the other way around.
  planStunt(D) {
    const s = this.down >= 2 && this.fdYfog - this.los >= 6;
    if (!s || this.rng() > 0.34) return;
    const side = this.rng() < 0.5 ? 1 : -1;
    const dl = D.filter((b) => b.pos === "DL" && b.role?.type === "rush" && this.latOf(b.x) * side > 0.5).sort((a, b) => Math.abs(this.latOf(a.x)) - Math.abs(this.latOf(b.x)));
    if (dl.length < 2) return;
    const [tackle, end] = dl;
    tackle.role.path = { lat: side * 3.6, depth: -1.6, until: 0.75 };
    tackle.role.contain = side;
    end.role.path = { lat: side * 1.2, depth: 0.9, from: 0.22, until: 0.95 };
    end.role.contain = 0;
  },
};
