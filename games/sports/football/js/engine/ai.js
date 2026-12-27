// Player brains: each role sets a desired velocity (desX, desZ) and optional facing target.
// Mixed into Match.prototype, so `this` is the Match.
import { clamp, lerp, dist, TAU } from "./util.js";
import { ZONES } from "./playbook.js";

const HALF_W = 26.67;

export const AI = {
  think(b, dt) {
    b.look = null;
    b.inputThisFrame = false;
    const r = b.role;
    if (!r || b.state === "down") { b.desX = 0; b.desZ = 0; return; }
    if (b.engaged && b.eng) { /* blocker: engagement moves him */ }
    // bit on a pump fake: break toward where the throw looked like it was going
    if (b.pumpBite) {
      if (!b.ctrl && this.play.t < b.pumpBite.until && !this.play.thrown) { this.seek(b, b.pumpBite.x, b.pumpBite.z, 1, 0.3); return; }
      b.pumpBite = null;
    }
    if (this.chaseTip(b)) return;
    // second-level defenders read run keys (OL firing out) and fill
    if ((r.type === "zone" || r.type === "man") && !b.ctrl && this.play.runRead && !this.play.thrown && /^(LB|SS|S3|NB)/.test(b.slot)) {
      if (r.readT == null) r.readT = (0.42 + (100 - b.r("awr")) * 0.008 + (b.pos === "LB" ? 0 : 0.3)) * this.diff.react;
      if (this.play.t > r.readT) { b.role = { type: "fill", prev: r }; return this.brainFill(b, b.role, dt); }
    }
    switch (r.type) {
      case "qb": return this.brainQB(b, r, dt);
      case "qbhand": return this.brainQBHand(b, r, dt);
      case "runner": return this.brainRunner(b, r, dt);
      case "reverse": return this.followPath(b, r, 1, () => { b.desX = 0; b.desZ = 0; });
      case "route": return this.brainRoute(b, r, dt);
      case "catchBall": return this.brainCatch(b, r, dt);
      case "pblock": return this.brainPassBlock(b, r, dt);
      case "rblock": return this.brainRunBlock(b, r, dt);
      case "stalk": return this.brainStalk(b, r, dt);
      case "lead":
      case "pull": return this.brainLead(b, r, dt);
      case "escort": return this.brainEscort(b, r, dt);
      case "carrier": return this.brainCarrier(b, r, dt);
      case "rush": return this.brainRush(b, r, dt);
      case "man": return this.brainMan(b, r, dt);
      case "zone": return this.brainZone(b, r, dt);
      case "pursue": return this.brainPursue(b, r, dt);
      case "fill": return this.brainFill(b, r, dt);
      case "loose": return this.brainLoose(b, r, dt);
      case "kicker": return this.brainKicker(b, r, dt);
      case "cover": return this.brainCover(b, r, dt);
      case "returner": return this.brainReturner(b, r, dt);
      case "kblock": return this.brainKBlock(b, r, dt);
      case "jam": return this.brainJam(b, r, dt);
      case "prush": return this.brainPRush(b, r, dt);
      case "punter": return this.brainPunter(b, r, dt);
      case "fgkicker": return this.brainFGKicker(b, r, dt);
      case "holder": b.desX = 0; b.desZ = 0; b.state = b.state === "ok" ? "ok" : b.state; return;
      case "kneel": b.desX = 0; b.desZ = 0; if (this.play.t > 0.2) b.state = "kneel"; return;
      case "spike": return this.brainSpike(b, r, dt);
      case "hold": b.desX = 0; b.desZ = 0; return;
      case "idle":
      default:
        b.desX *= 0.9; b.desZ *= 0.9;
        if (Math.hypot(b.desX, b.desZ) < 0.3) { b.desX = 0; b.desZ = 0; }
    }
  },

  // A tipped pass is up for grabs: anyone who can get under it goes for it.
  chaseTip(b) {
    const B = this.ball;
    const pass = B.pass;
    if (B.st !== "air" || !pass || pass.kind !== "pass" || !pass.tipped || b.ctrl || b.state !== "ok") return false;
    if (b.pos === "OL" || b === pass.thrower || b.engaged) return false;
    if (this._tipT !== this.time) { this._tipT = this.time; this._tipL = this.predictLanding(1.4); }
    const L = this._tipL;
    const d = dist(b.x, b.z, L.x, L.z);
    if (d > 9 || d - b.maxSpd * L.t > 1.5) return false;
    this.seek(b, L.x, L.z, 1, 0.25);
    b.look = { x: B.x, z: B.z };
    if (Math.hypot(B.x - b.x, B.z - b.z) < 1.4 && B.y > 2.2 && B.y < 3.6 && B.vy < 0) this.startMove(b, "jump");
    return true;
  },

  // ------------------------------------------------------------------ helpers
  seek(b, x, z, frac = 1, arrive = 0.6) {
    const dx = x - b.x, dz = z - b.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) { b.desX = 0; b.desZ = 0; return 0; }
    let sp = b.maxSpd * frac;
    if (arrive > 0 && d < arrive * 2) sp *= clamp(d / (arrive * 2), 0, 1);
    b.desX = dx / d * sp; b.desZ = dz / d * sp;
    return d;
  },

  followPath(b, r, frac, onDone) {
    if (!r.path || r.i >= r.path.length) { onDone(); return; }
    const p = r.path[r.i];
    const d = this.seek(b, p.x, p.z, frac, 0);
    if (d < 0.9) r.i++;
    if (r.i >= r.path.length) onDone();
  },

  offenseDir() { return this.dir[this.play.off]; },

  qbPos() {
    const P = this.play;
    const q = P.passer;
    if (q) return q;
    return this.ball;
  },

  // ------------------------------------------------------------------ quarterback
  brainQB(b, r, dt) {
    const P = this.play;
    const f = this.dir[b.team];
    if (P.thrown || (!b.hasBall && this.ball.holder && this.ball.holder !== b)) {
      // after the throw (or flea-flicker handoff), drift
      if (r.flea && !P.fleaBack && P.handoff) { this.seek(b, r.drop.x, r.drop.z, 0.6, 0.4); b.look = { x: b.x, z: b.z + f * 20 }; return; }
      b.desX *= 0.85; b.desZ *= 0.85;
      if (P.thrown && this.ball.st === "air") b.look = { x: this.ball.x, z: this.ball.z };
      return;
    }
    if (!b.hasBall) { b.desX = 0; b.desZ = 0; return; } // shotgun snap on the way
    const downfield = { x: b.x * 0.7, z: b.z + f * 25 };
    if (r.flea && !P.handoff) {
      // hand the ball to the back
      const rb = this.teamBodies(b.team).find((x) => x.role?.type === "runner");
      if (rb) this.seek(b, lerp(b.x, rb.x, 0.3), b.z - f * 0.8, 0.5, 0.3);
      return;
    }
    if (r.pa && !r.paDone) {
      this.seek(b, r.paMesh.x, r.paMesh.z, 0.72, 0.3);
      b.look = { x: r.paMesh.x, z: r.paMesh.z };
      if (P.t > 0.7) r.paDone = true;
      return;
    }
    if (!r.dropDone) {
      const tgt = r.boot || r.drop;
      const d = this.seek(b, tgt.x, tgt.z, r.boot ? 0.8 : 0.68, 0.35);
      if (!r.boot) b.look = downfield;
      if (d < 0.45 || P.t > 3.2) { r.dropDone = true; r.readyT = P.t; }
      // quick game: ready to throw before the drop finishes
      if (r.screen || (P.offPlay.pass.drop <= 1 && P.t > 0.45)) { r.readyT = Math.min(r.readyT, P.t); }
      if (b.ctrl) return;
      if (r.readyT < 50) this.qbDecide(b, r);
      return;
    }
    b.look = r.lookAt || downfield;
    if (b.ctrl) {
      if (!b.userDriven) { b.desX = 0; b.desZ = 0; }
      return;
    }
    // pocket movement: slide away from pressure
    let px = 0, pz = 0;
    for (const d of this.teamBodies(this.other(b.team))) {
      if (d.state === "down") continue;
      const dd = dist(d.x, d.z, b.x, b.z);
      if (dd < 3.5 && !d.engaged) { px += (b.x - d.x) / (dd * dd + 0.2); pz += (b.z - d.z) / (dd * dd + 0.2); }
    }
    const pl = Math.hypot(px, pz);
    if (r.scrambling) this.brainCarrierSteer(b, true);
    else if (pl > 0.15) {
      const sp = Math.min(b.maxSpd * 0.6, pl * 3);
      b.desX = px / pl * sp; b.desZ = pz / pl * sp * 0.6 + f * 0.6;
      // stay inside the tackle box-ish
      if (Math.abs(b.x - this.origin.x) > 7) b.desX -= Math.sign(b.x - this.origin.x) * 2;
    } else { b.desX = 0; b.desZ = 0; }
    this.qbDecide(b, r);
  },

  qbDecide(b, r) {
    const P = this.play;
    if (P.t < r.nextDecision) return;
    r.nextDecision = P.t + 0.1;
    if (P.thrown || !b.hasBall || P.crossedLOS) return;
    const awr = b.r("awr");
    const iq = this.userTeam >= 0 && !this.isUser(b.team) ? this.diff.qbIQ : 0.85;
    const since = P.t - r.readyT;
    const pressure = this.pressureOn(b);
    const readDur = 0.55 * (1.35 - awr / 100);
    const readIdx = Math.floor(Math.max(0, since) / readDur);
    let best = null, bestScore = -1e9;
    const prog = r.prog.length ? r.prog : P.receivers;
    prog.forEach((rec, i) => {
      if (!rec || rec.state === "down" || (rec.role?.type !== "route" && rec.role?.type !== "catchBall")) return;
      if (i > readIdx + 1 && !(pressure > 0.5)) return;
      if (rec.role.type === "route" && P.t < rec.role.readyT) return;
      const o = this.openness(b, rec);
      const prog_bonus = (prog.length - i) * 0.12;
      const depth = this.depthOf(rec.z);
      const s = o + prog_bonus + clamp(depth, -3, 20) * 0.025 + (rec === prog[Math.min(readIdx, prog.length - 1)] ? 0.5 : 0);
      if (s > bestScore) { bestScore = s; best = { rec, o, depth }; }
    });
    const thresh = lerp(3.0, 1.5, clamp(since / 2.6, 0, 1)) - pressure * 1.1 - (r.screen ? 3 : 0) - (r.hail ? 2 : 0);
    if (best) r.lookAt = { x: best.rec.x, z: best.rec.z };
    // a receiver almost open: sell a pump fake to move the coverage
    if (best && !r.pumped && since > 0.7 && pressure < 0.5 && best.o > thresh - 1.4 && best.o <= thresh && this.rng() < 0.06) {
      r.pumped = true;
      this.pumpFake(b, best.rec);
      return;
    }
    // poor decision making on lower difficulties for the CPU
    if (best && best.o > thresh && (since > 0.05 || r.screen)) {
      let rec = best.rec;
      if (this.rng() > iq && this.rng() < 0.4) {
        const alt = prog.filter((x) => x && x.state !== "down" && x.role?.type === "route");
        if (alt.length) rec = alt[Math.floor(this.rng() * alt.length)];
      }
      const d = dist(b.x, b.z, rec.x, rec.z);
      let bullet = d < 14 ? 0.9 : d > 30 ? 0.15 : 0.55;
      if (r.hail) bullet = 0;
      if (rec.role?.deep && d > 20) bullet = 0.25;
      this.throwPass(b, rec, { bullet });
      return;
    }
    if (pressure > 0.62 && since > 0.4) {
      // throw it away or scramble
      if (awr > 70 && this.rng() < 0.45 && since > 1.2) { this.throwAway(b); return; }
      if (b.r("spd") > 74 || this.rng() < 0.15) r.scrambling = true;
    }
    if (since > 4.2 && !r.scrambling) {
      if (this.rng() < 0.5) { this.throwAway(b); return; }
      r.scrambling = true;
    }
  },

  openness(qb, rec) {
    const thp = qb.r("thp");
    const d = dist(qb.x, qb.z, rec.x, rec.z);
    const vh = lerp(10.5 + thp * 0.075, 16 + thp * 0.1, d < 15 ? 0.9 : 0.5);
    const t = d / vh;
    const px = rec.x + rec.vx * t, pz = rec.z + rec.vz * t;
    if (Math.abs(px) > HALF_W - 0.5) return -3;
    let minSep = 20;
    const fx = (px - qb.x) / (d || 1), fz = (pz - qb.z) / (d || 1);
    for (const o of this.teamBodies(this.other(qb.team))) {
      if (o.state === "down") continue;
      const ox = o.x + o.vx * t * 0.9, oz = o.z + o.vz * t * 0.9;
      let sep = Math.hypot(ox - px, oz - pz) - 1.4 * t - Math.max(0, d - 22) * 0.07;
      // defenders in the throwing lane
      const ex = o.x - qb.x, ez = o.z - qb.z;
      const along = ex * fx + ez * fz, perp = Math.abs(ex * fz - ez * fx);
      if (along > 2 && along < d - 1 && perp < 1.3 && d < 22) sep -= 2.2;
      if (sep < minSep) minSep = sep;
    }
    return minSep;
  },

  brainSpike(b, r) {
    const P = this.play;
    b.desX = 0; b.desZ = 0;
    if (b.hasBall && P.t > 0.4 && !P.ended) {
      b.state = "throw"; b.stT = 0.4;
      b.hasBall = false;
      this.ball.st = "dead_air"; this.ball.holder = null; this.ball.vy = -6; this.ball.vx = 0; this.ball.vz = 0;
      this.ps(b.rp).pAtt++;
      this.endPlay({ kind: "spike", z: P.losZ, x: this.ballX });
    }
  },

  brainQBHand(b, r, dt) {
    const P = this.play;
    const f = this.dir[b.team];
    if (r.done || !b.hasBall) {
      if (r.done) {
        // carry out the fake
        if (r.fakePass) this.seek(b, b.x, b.z - f * 3, 0.4, 0.3);
        else {
          // bootleg fake away from where the run is going
          if (r.fakeSide == null) {
            const rn = this.teamBodies(b.team).find((x) => x.role?.type === "runner" || x === this.ball.holder);
            const last = rn?.role?.path?.[rn.role.path.length - 1];
            r.fakeSide = last ? Math.sign(this.latOf(last.x) - this.latOf(b.x)) || 1 : 1;
            r.fakeTo = this.rel(this.latOf(b.x) - r.fakeSide * 5, this.depthOf(b.z) - 1.5);
          }
          this.seek(b, r.fakeTo.x, r.fakeTo.z, 0.55, 0.5);
        }
      } else { b.desX = 0; b.desZ = 0; }
      return;
    }
    if (r.toss) {
      const runner = this.teamBodies(b.team).find((x) => x.role?.type === "runner");
      b.desX = 0; b.desZ = 0;
      if (runner) b.look = { x: runner.x, z: runner.z };
      if (P.t > 0.22 && runner && !r.tossed) { r.tossed = true; r.done = true; this.pitch(b, runner, 0.42); }
      return;
    }
    if (r.fakePass && P.t < 0.6) { this.seek(b, b.x, b.z - f * 1.5, 0.4, 0.2); b.look = { x: b.x, z: b.z + f * 20 }; return; }
    if (r.mesh) {
      const side = Math.sign(this.latOf(r.mesh.x) || 1);
      const tgt = this.rel(this.latOf(r.mesh.x) - side * 0.9, this.depthOf(r.mesh.z) + 0.4);
      this.seek(b, tgt.x, tgt.z, 0.55, 0.3);
      b.look = { x: r.mesh.x, z: r.mesh.z };
    } else { b.desX = 0; b.desZ = 0; }
  },

  // ------------------------------------------------------------------ ball carriers
  brainRunner(b, r, dt) {
    const P = this.play;
    const f = this.dir[b.team];
    const qb = P.passer;
    if (!r.gotBall && !b.hasBall) {
      if (this.ball.st === "transfer" && this.ball.tr?.to === b) {
        // pitch on the way: keep running the path
        if (r.path?.length) { const p = r.path[Math.min(r.i, r.path.length - 1)]; this.seek(b, p.x, p.z, 0.85, 0); if (dist(b.x, b.z, p.x, p.z) < 0.9 && r.i < r.path.length - 1) r.i++; }
        return;
      }
      if (r.toss) { const p = r.path[r.i]; this.seek(b, p.x, p.z, 0.75, 0); if (dist(b.x, b.z, p.x, p.z) < 0.9 && r.i < r.path.length - 1) r.i++; return; }
      if (b === qb) { b.desX = 0; b.desZ = 0; return; }
      const mesh = r.mesh || { x: qb.x, z: qb.z };
      if (P.t < r.delay) { this.seek(b, mesh.x, mesh.z, 0.25, 0.5); b.look = { x: qb.x, z: qb.z }; return; }
      this.seek(b, mesh.x, mesh.z, 0.8, 0.25);
      const dq = dist(b.x, b.z, qb.x, qb.z);
      if (qb.hasBall && this.ball.st === "held" && (dq < 1.3 || P.t > r.delay + 1.6)) {
        this.transferBall(qb, b, dq < 1.3 ? 0.12 : 0.3, 0.05);
        if (qb.role?.type === "qbhand") qb.role.done = true;
      }
      return;
    }
    if (b === qb && !r.gotBall) {
      if (P.t < r.delay) { this.seek(b, b.x, b.z - f * 1.2, 0.35, 0.2); b.look = { x: b.x, z: b.z + f * 20 }; return; }
      r.gotBall = true;
      P.rusher = b;
      if (!P.handoff) { P.handoff = true; P.carrierIsRunner = true; this.onNewCarrier(b, "handoff"); }
    }
    if (!b.hasBall) return;
    // flea flicker: pitch it back
    if (r.flea && !P.fleaBack) {
      const p = r.path[Math.min(r.i, r.path.length - 1)];
      this.seek(b, p.x, p.z, 0.7, 0.3);
      if (P.t > 1.25 || (dist(b.x, b.z, p.x, p.z) < 0.6)) {
        P.fleaBack = true; P.fleaT = P.t;
        this.pitch(b, qb, 0.45);
        b.role = { type: "pblock", homeLat: this.latOf(b.x), back: true };
        this.emit({ t: "crowd", level: 0.7 });
      }
      return;
    }
    // reverse: give it to the receiver coming around
    const rev = P.offPlay?.run?.reverse;
    if (rev && !r.reversed && b.slot !== rev.slot) {
      const wr = this.teamBodies(b.team).find((x) => x.slot === rev.slot);
      if (r.i < r.path.length) { const p = r.path[r.i]; this.seek(b, p.x, p.z, 0.75, 0.2); if (dist(b.x, b.z, p.x, p.z) < 0.8) r.i++; }
      else { b.desX *= 0.6; b.desZ *= 0.6; }
      if (wr && (dist(b.x, b.z, wr.x, wr.z) < 1.6 || P.t > 3.6)) {
        r.reversed = true;
        this.pitch(b, wr, 0.22);
        b.role = { type: "rblock", side: 0 };
      }
      return;
    }
    if (b.ctrl && b.userDriven) return;
    // follow the designed path, bounce if it's clogged
    if (r.i < r.path.length) {
      const p = r.path[r.i];
      this.seek(b, p.x, p.z, 0.97, 0);
      if (dist(b.x, b.z, p.x, p.z) < 1.0) r.i++;
      if (!b.ctrl) {
        const past = this.depthOf(b.z) > 1.5;
        const blocked = this.teamBodies(this.other(b.team)).some((d) => !d.engaged && d.state !== "down" && dist(d.x, d.z, b.x, b.z) < 1.8 && (d.z - b.z) * f > 0);
        if (past || blocked) r.i = r.path.length;
      }
      if (r.i < r.path.length) return;
    }
    if (b.ctrl) { b.desX = 0; b.desZ = 0; r.done = true; return; }
    b.role = { type: "carrier" };
    this.brainCarrier(b, b.role, dt);
  },

  brainCarrier(b, r, dt) {
    if (!b.hasBall) {
      b.role = { type: "escort" };
      return;
    }
    if (b.ctrl) { return; }
    const P = this.play;
    if (b === P.passer && !P.thrown && !P.crossedLOS && P.kind === "scrimmage" && P.offPlay?.type === "pass") {
      // still a passer: keep looking while scrambling
      const qr = b.role;
      void qr;
    }
    this.brainCarrierSteer(b, false, dt);
  },

  brainCarrierSteer(b, scrambling, dt = 1 / 60) {
    const f = this.dir[b.team];
    const opps = this.teamBodies(this.other(b.team));
    const s0 = this.situation ? this.situationFor(b.team) : null;
    const wantsOOB = s0 && s0.wantsOOB;
    const stayIn = s0 && s0.stayIn;
    const curA = Math.atan2(b.vx, b.vz);
    let best = -1e9, bx = 0, bz = f;
    const N = 24;
    const toGoal = 100 - this.yfog(b.team, b.z);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const dx = Math.sin(a), dz = Math.cos(a);
      let s = dz * f * (scrambling ? 0.4 : 1.25);
      const px = b.x + dx * 2.2, pz = b.z + dz * 2.2;
      for (const d of opps) {
        if (d.state === "down") continue;
        const ex = d.x + d.vx * 0.25 - px, ez = d.z + d.vz * 0.25 - pz;
        const dd2 = ex * ex + ez * ez;
        const w = d.engaged ? 0.3 : 1;
        s -= w * 3.2 / (dd2 * 0.45 + 0.45);
      }
      const sx = Math.abs(b.x + dx * 3);
      if (sx > 24.2) s -= (sx - 24.2) * (wantsOOB ? -0.5 : stayIn ? 2.5 : 1.3);
      if (scrambling && (this.depthOf(b.z + dz * 2) > -0.5)) s -= 0.6;
      if (toGoal < 6) s += dz * f * 1.5;
      s += Math.cos(a - curA) * 0.35;
      if (s > best) { best = s; bx = dx; bz = dz; }
    }
    b.desX = bx * b.maxSpd; b.desZ = bz * b.maxSpd;
    // moves
    if (b.moveCd <= 0 && b.state === "ok" && !scrambling) {
      let near = null, nd = 2.4;
      for (const d of opps) {
        if (d.state === "down" || d.engaged) continue;
        const dd = dist(d.x, d.z, b.x, b.z);
        if (dd < nd && (d.z - b.z) * f > -0.4) { nd = dd; near = d; }
      }
      if (near && this.rng() < dt * (0.3 + b.r("juk") / 100 * 0.7)) {
        const hx = Math.sin(b.face), hz = Math.cos(b.face);
        const side = ((near.x - b.x) * hz - (near.z - b.z) * hx) > 0 ? -1 : 1;
        const roll = this.rng();
        if ((b.r("str") + b.r("btk")) / 2 > 75 && roll < 0.35) this.startMove(b, "stiff");
        else if (roll < 0.75 && b.r("juk") > 60) this.startMove(b, "juke", side);
        else this.startMove(b, "spin");
      }
    }
  },

  situationFor(team) {
    const diffS = this.teams[team].score - this.teams[this.other(team)].score;
    const late = (this.quarter >= 4 && this.clock < 150) || (this.quarter === 2 && this.clock < 60);
    return { wantsOOB: late && (diffS <= 0 || this.quarter === 2), stayIn: this.quarter >= 4 && diffS > 0 && this.clock < 300 };
  },

  // ------------------------------------------------------------------ receivers
  brainRoute(b, r, dt) {
    const P = this.play;
    const qb = P.passer;
    if (P.t < r.delay) {
      if (r.fake) this.seek(b, r.fake.x, r.fake.z, 0.6, 0.3);
      else { b.desX = 0; b.desZ = 0; }
      return;
    }
    if (b.state === "stumble") { b.desX *= 0.5; b.desZ *= 0.5; return; }
    if (r.i < r.pts.length) {
      const p = r.pts[r.i];
      this.seek(b, p.x, p.z, 0.95, 0);
      this.brakeAtBack(b);
      if (dist(b.x, b.z, p.x, p.z) < 0.9) r.i++;
      // scramble drill: QB on the move, break off deep routes and come back
      if (qb?.role?.scrambling && P.t > 2.5 && !r.scr) { r.scr = true; r.i = r.pts.length; }
      return;
    }
    // settle in open space facing the QB
    b.look = qb ? { x: qb.x, z: qb.z } : null;
    let ax = 0, az = 0;
    for (const d of this.teamBodies(this.other(b.team))) {
      if (d.state === "down") continue;
      const dd = dist(d.x, d.z, b.x, b.z);
      if (dd < 4) { ax += (b.x - d.x) / (dd * dd + 0.3); az += (b.z - d.z) / (dd * dd + 0.3) * 0.3; }
    }
    if (r.scr && qb) { ax += (qb.x - b.x) * 0.08; }
    const al = Math.hypot(ax, az);
    if (al > 0.05) { const sp = Math.min(3.5, al * 6); b.desX = ax / al * sp; b.desZ = az / al * sp; }
    else { b.desX = 0; b.desZ = 0; }
    if (Math.abs(b.x + b.desX * 0.3) > HALF_W - 1.2) b.desX = 0;
    this.brakeAtBack(b);
  },

  // Slows a receiver down as he nears the back of the end zone, and brings him back in from its last yard.
  brakeAtBack(b) {
    const side = Math.sign(b.z), left = 59 - Math.abs(b.z), out = b.desZ * side;
    if (left < 6) b.desZ = side * (left < 0 ? Math.min(out, -2.5) : Math.min(out, left * 1.6));
  },

  brainCatch(b, r, dt) {
    const B = this.ball;
    if (B.st !== "air" || !B.pass || B.pass.target !== b) {
      b.role = B.holder && B.holder.team === b.team ? { type: "escort" } : B.holder ? { type: "pursue", react: this.play.t } : (r.prev || { type: "idle" });
      return;
    }
    this.seek(b, r.x, clamp(r.z, -59.3, 59.3), 1, 0.35); // his feet stay in; he reaches for one that's going out the back
    b.look = { x: B.x, z: B.z };
    if (!b.ctrl && b.state === "ok" && B.vy < 0 && B.y > 2.35 && Math.hypot(B.x - b.x, B.z - b.z) < 2.2) this.startMove(b, "jump");
  },

  // ------------------------------------------------------------------ blockers
  targetCounts() {
    if (this._tcT === this.time) return this._tc;
    const m = new Map();
    for (const b of this.bodies) if (b.blockTarget && BLOCKERS.has(b.role?.type)) m.set(b.blockTarget, (m.get(b.blockTarget) || 0) + 1);
    this._tc = m; this._tcT = this.time;
    return m;
  },

  brainPassBlock(b, r, dt) {
    const P = this.play;
    const f = this.dir[b.team];
    if (r.punt && (P.kicked || P.t > 1.6)) { b.role = { type: "cover", lane: clamp(this.latOf(b.x) * 1.3, -20, 20), gunner: true }; return; }
    if (r.fg && P.kicked) { b.desX = 0; b.desZ = 0; b.blockTarget = null; return; }
    if (b.engaged) { b.blockTarget = b.eng ? b.eng.d : null; b.desX = 0; b.desZ = 0; return; }
    const protect = P.kind === "fg" ? this.ball : (P.kind === "punt" ? this.offBody("P") : P.passer) || this.ball;
    const home = this.rel(r.homeLat * (r.back ? 0.5 : 1), r.back ? -3.2 : -1.6);
    const tc = this.targetCounts();
    let best = null, bs = 1e9;
    for (const d of this.teamBodies(this.other(b.team))) {
      if (d.state === "down" || d.engBy.length >= 2) continue;
      const rushing = d.role?.type === "rush" || d.role?.type === "prush" || d.role?.type === "pursue" || (this.depthOf(d.z) < 3 && P.t > 0.4);
      if (!rushing) continue;
      const dh = dist(d.x, d.z, home.x, home.z);
      if (dh > (r.back ? 7 : 5.5)) continue;
      const s = dh + (d.engBy.length ? 3.2 : 0) + ((tc.get(d) || 0) && b.blockTarget !== d ? 2.5 : 0) + dist(d.x, d.z, b.x, b.z) * 0.4;
      if (s < bs) { bs = s; best = d; }
    }
    b.blockTarget = best;
    if (best) {
      let nx = protect.x - best.x, nz = protect.z - best.z;
      const nl = Math.hypot(nx, nz) || 1;
      this.seek(b, best.x + nx / nl * 0.85, best.z + nz / nl * 0.85, 0.9, 0.2);
      b.look = { x: best.x, z: best.z };
    } else {
      this.seek(b, home.x, home.z, 0.6, 0.4);
      b.look = { x: b.x, z: b.z + f * 10 };
    }
  },

  brainRunBlock(b, r, dt) {
    const f = this.dir[b.team];
    if (b.engaged) { b.blockTarget = b.eng ? b.eng.d : null; b.desX = 0; b.desZ = 0; return; }
    const c = this.ball.holder || this.play.passer || this.ball;
    const tc = this.targetCounts();
    let best = null, bs = 1e9;
    for (const d of this.teamBodies(this.other(b.team))) {
      if (d.state === "down" || d.engBy.length >= 2) continue;
      const ahead = (d.z - b.z) * f;
      if (ahead < -2) continue;
      const db = dist(d.x, d.z, b.x, b.z);
      if (db > 8) continue;
      const s = db + (d.engBy.length ? 2.5 : 0) + ((tc.get(d) || 0) && b.blockTarget !== d ? 2.5 : 0) - (dist(d.x, d.z, c.x, c.z) < 5 ? 1.5 : 0) + Math.abs(this.latOf(d.x) - (this.latOf(b.x) + (r.side || 0) * 1.2)) * 0.25;
      if (s < bs) { bs = s; best = d; }
    }
    b.blockTarget = best;
    if (best) {
      const sideX = -(r.side || 0) * -this.origin.f * 0.35;
      this.seek(b, best.x + sideX, best.z - f * 0.3, 0.95, 0);
      b.look = { x: best.x, z: best.z };
    } else {
      this.seek(b, b.x, b.z + f * 3, 0.5, 0.3);
    }
  },

  brainStalk(b, r, dt) {
    const f = this.dir[b.team];
    if (b.engaged) { b.desX = 0; b.desZ = 0; return; }
    const tc = this.targetCounts();
    const c = this.ball.holder || this.play.passer || this.ball;
    let best = null, bs = 1e9;
    for (const d of this.teamBodies(this.other(b.team))) {
      if (d.state === "down" || d.engBy.length) continue;
      if (!/^(CB|NB|DB|SS|FS|S3|LB)/.test(d.slot)) continue;
      const ahead = (d.z - b.z) * f;
      if (ahead < -3) continue;
      const db = dist(d.x, d.z, b.x, b.z);
      if (db > 16) continue;
      const s = db + ((tc.get(d) || 0) && b.blockTarget !== d ? 4 : 0);
      if (s < bs) { bs = s; best = d; }
    }
    b.blockTarget = best;
    if (best) {
      const nx = c.x - best.x, nz = c.z - best.z;
      const nl = Math.hypot(nx, nz) || 1;
      this.seek(b, best.x + nx / nl * 0.9, best.z + nz / nl * 0.9, 0.85, 0.2);
      b.look = { x: best.x, z: best.z };
    } else this.seek(b, b.x, b.z + f * 4, 0.4, 0.3);
  },

  brainLead(b, r, dt) {
    if (b.engaged) { b.desX = 0; b.desZ = 0; return; }
    // pick off anyone who shows up on the way
    let threat = null, td = 1.8;
    for (const d of this.teamBodies(this.other(b.team))) {
      if (d.state === "down" || d.engBy.length >= 2) continue;
      const dd = dist(d.x, d.z, b.x, b.z);
      if (dd < td) { td = dd; threat = d; }
    }
    if (threat && r.i > 0) { b.blockTarget = threat; this.seek(b, threat.x, threat.z, 1, 0); return; }
    if (r.i < r.path.length) {
      const p = r.path[r.i];
      this.seek(b, p.x, p.z, 0.95, 0);
      if (dist(b.x, b.z, p.x, p.z) < 0.9) r.i++;
      b.blockTarget = threat;
      return;
    }
    b.role = { type: "rblock", side: r.side };
  },

  brainEscort(b, r, dt) {
    if (b.engaged) { b.blockTarget = b.eng ? b.eng.d : null; b.desX = 0; b.desZ = 0; return; }
    const c = this.ball.holder;
    if (!c || c.team !== b.team) {
      if (c) { b.role = { type: "pursue", react: this.play.t }; return; }
      b.desX *= 0.9; b.desZ *= 0.9;
      return;
    }
    const f = this.dir[c.team];
    const tc = this.targetCounts();
    let best = null, bs = 1e9;
    for (const d of this.teamBodies(this.other(b.team))) {
      if (d.state === "down" || d.engBy.length >= 2) continue;
      const dc = dist(d.x, d.z, c.x, c.z);
      if (dc > 14) continue;
      const ahead = (d.z - c.z) * f;
      const s = dc + dist(d.x, d.z, b.x, b.z) * 0.8 - (ahead > 0 ? 2 : -2) + ((tc.get(d) || 0) && b.blockTarget !== d ? 4 : 0);
      if (s < bs) { bs = s; best = d; }
    }
    b.blockTarget = best;
    if (best && dist(best.x, best.z, b.x, b.z) < 12) {
      const nx = c.x - best.x, nz = c.z - best.z;
      const nl = Math.hypot(nx, nz) || 1;
      this.seek(b, best.x + nx / nl * 0.8, best.z + nz / nl * 0.8, 0.97, 0);
      b.look = { x: best.x, z: best.z };
    } else {
      this.seek(b, c.x + c.vx * 0.5, c.z + c.vz * 0.5 + f * 3, 0.9, 1);
    }
  },

  // ------------------------------------------------------------------ defense
  brainRush(b, r, dt) {
    const P = this.play;
    if (P.t < (r.delay || 0)) { b.desX = 0; b.desZ = 0; return; }
    const qb = P.passer;
    const c = this.ball.holder;
    if (P.thrown && this.ball.st === "air") {
      b.look = { x: this.ball.x, z: this.ball.z };
      const tgt = this.ball.pass?.target;
      if (tgt) this.seek(b, tgt.x, tgt.z, 0.75, 0.5); else { b.desX *= 0.8; b.desZ *= 0.8; }
      return;
    }
    if (c && c !== qb) { b.role = { type: "pursue", react: P.t }; return; }
    // the QB took off: stop rushing where he was and take an angle to cut him off
    if (!b.ctrl && !b.engaged && this.qbRunning()) { b.role = { type: "pursue", react: P.t, prev: r }; return; }
    const tgt = qb || this.ball;
    let tx = tgt.x, tz = tgt.z;
    const run = this.readRun(b, r);
    if (run) { this.seek(b, run.x, run.z, 1, 0.2); b.look = { x: tgt.x, z: tgt.z }; return; }
    // a stunt: get to his spot in it before turning to the quarterback
    const way = r.path;
    if (way && P.t < way.until) {
      if (P.t < (way.from || 0)) { b.desX = 0; b.desZ = 0; return; }
      const p = this.rel(way.lat, way.depth);
      if (dist(b.x, b.z, p.x, p.z) > 0.6) { this.seek(b, p.x, p.z, 1, 0); return; }
      way.until = 0;
    }
    const dq = dist(b.x, b.z, tgt.x, tgt.z);
    if (r.contain && dq > 3) tx += -this.origin.f * r.contain * 1.6;
    if (r.aggressive && P.t < 0.5) tz = this.origin.z + this.origin.f * 1.5;
    this.seek(b, tx, tz, 1, 0);
    // swat / dive at the QB
    if (!b.engaged && dq < 1.8 && b.state === "ok" && qb && qb.hasBall && this.rng() < dt * 3 && !b.ctrl) this.startMove(b, "dive");
  },

  // The passer is taking off: still behind the line, but heading upfield with the ball.
  qbRunning() {
    const P = this.play;
    const q = P.passer;
    if (!q || !q.hasBall || P.thrown || P.crossedLOS || P.kind !== "scrimmage") return null;
    if (P.offPlay?.type === "run") {
      // he was supposed to hand it off, but he's keeping it and heading outside
      return !P.handoff && q.role?.type === "qbhand" && Math.abs(this.latOf(q.x)) > 2.8 ? q : null;
    }
    if (P.offPlay?.type !== "pass") return null;
    const fwd = q.vz * this.origin.f;
    const d = this.depthOf(q.z);
    // stepping up in the pocket is slow; taking off is fast (from shotgun depth too)
    if (d > -11 && fwd > 3.2) return q;
    // rolling out past the tackles and turning up the field
    if (Math.abs(this.latOf(q.x)) > 6 && fwd > 1.8 && d > -7) return q;
    // near the goal line, a QB rolling outside the tackles is a run threat before he turns up
    if (this.endRoom() < 22 && Math.abs(this.latOf(q.x)) > 4 && fwd > 1.2 && d > -8) return q;
    if (q.role?.scrambling && fwd > 1.5) return q;
    return null;
  },

  // Yards from the line of scrimmage to the back of the end zone.
  endRoom() { return 110 - (this.los ?? 25); },

  // Is a safety or corner playing deep? Then a linebacker can pass a vertical route off to him.
  hasDeepHelp() {
    return this.teamBodies(this.play.def).some((d) => d.role?.type === "zone" && ZONES[d.role.zone]?.deep);
  },

  // Rally to a running QB instead of carrying a man or a zone up the field.
  chaseQB(b, r) {
    const delay = (0.12 + (100 - b.r("awr")) * 0.005) * this.diff.react;
    b.role = { type: "pursue", react: this.play.t + delay, prev: r };
  },

  brainMan(b, r, dt) {
    const P = this.play;
    const tgt = this.bodies[r.target];
    const f = this.dir[P.off];
    if (r.biteUntil && P.t < r.biteUntil) { this.seek(b, b.x, this.origin.z + f * 2.5, 0.6, 0.5); return; }
    if (!tgt) { b.role = { type: "zone", zone: "mid" }; return; }
    if (this.ball.st === "air" && this.ball.pass?.kind === "pass" && P.t > (P.throwT ?? 99) + (r.react || 0.2)) { this.playBall(b, tgt); return; }
    // linebackers and safeties whose man is far downfield come up for a scrambling QB
    // (near the goal line there's no room to hide: everyone but the corners comes)
    if (!b.ctrl && !/^CB/.test(b.slot) && this.qbRunning() && (this.depthOf(tgt.z) > 12 || this.endRoom() < 22)) return this.chaseQB(b, r);
    // a linebacker carries a vertical route to the safety, then sits underneath to spy the QB
    if (!b.ctrl && /^LB/.test(b.slot) && this.depthOf(tgt.z) > 11 && this.hasDeepHelp()) { b.role = { type: "zone", zone: "mid" }; return; }
    const tr = tgt.role?.type;
    if (P.t > 0.9 && (tr === "pblock" || tr === "rblock") && !r.switched) {
      r.switched = true;
      if (/^LB/.test(b.slot) && this.rng() < 0.6) { b.role = { type: "rush", contain: 0, delay: 0 }; return; }
      b.role = { type: "zone", zone: "mid" }; return;
    }
    // jam at the line
    if (P.t < 0.2 && !r.jammed && dist(b.x, b.z, tgt.x, tgt.z) < 1.7) {
      r.jammed = true;
      if (this.rng() < 0.22 + (b.r("str") - tgt.r("str")) / 200 + (b.r("cov") - 75) / 300) { tgt.state = "stumble"; tgt.stT = 0.35; }
    }
    let lag = clamp(0.34 - b.r("cov") * 0.0024, 0.07, 0.3) * this.diff.react;
    if (this.userTeam >= 0 && this.isUser(b.team)) lag = clamp(0.34 - b.r("cov") * 0.0024, 0.07, 0.3);
    const hp = tgt.histPos(lag);
    const depthR = this.depthOf(tgt.z);
    const cushion = depthR < 5 ? 0.9 : 1.4;
    const insideX = -Math.sign(tgt.x || 1) * 0.45;
    const tx = hp.x + insideX, tz = hp.z + f * cushion;
    let dx = (tx - b.x) * 3.2 + tgt.vx, dz = (tz - b.z) * 3.2 + tgt.vz;
    const L = Math.hypot(dx, dz), m = b.maxSpd;
    if (L > m) { dx *= m / L; dz *= m / L; }
    b.desX = dx; b.desZ = dz;
    b.look = depthR < 8 && P.t < 1.5 ? { x: this.origin.x, z: this.origin.z - f * 5 } : null;
  },

  brainZone(b, r, dt) {
    const P = this.play;
    const f = this.dir[P.off];
    const Z = ZONES[r.zone] || ZONES.mid;
    if (r.biteUntil && P.t < r.biteUntil) { this.seek(b, b.x, this.origin.z + f * 2, 0.6, 0.5); return; }
    if (this.ball.st === "air" && this.ball.pass?.kind === "pass" && P.t > (P.throwT ?? 99) + (r.react || 0.25)) { this.playBall(b, this.ball.pass.target); return; }
    if (r.aggressive && P.t < 0.7) { const g = this.rel(Z.c[0] * 0.35, 1.2); this.seek(b, g.x, g.z, 0.9, 0.3); return; }
    if (!Z.deep && P.t < 0.4 && /^(LB|SS)/.test(b.slot)) { b.desX = 0; b.desZ = 0; b.look = P.passer ? { x: P.passer.x, z: P.passer.z } : null; return; }
    const scale = r.prevent ? 1.35 : 1;
    // a short field: deep zones sit inside the end zone, not behind it
    const room = this.endRoom();
    const cDepth = Math.min(Z.c[1] * scale, Z.deep ? room - 2 : Math.max(2.5, room * 0.6));
    const qb = P.passer;
    // underneath defenders attack a QB who takes off (near the goal line, the deep ones come too)
    if ((!Z.deep || this.endRoom() < 22) && !b.ctrl && this.qbRunning()) return this.chaseQB(b, r);
    // QB's eyes pull underneath defenders
    let shift = 0;
    if (qb && !Z.deep && qb.hasBall) shift = clamp(this.latOf(qb.x + Math.sin(qb.face) * 10) - this.latOf(qb.x), -4, 4) * 0.4;
    let tLat = Z.c[0] + shift, tDepth = cDepth;
    let threat = null, ts = -1e9;
    for (const o of this.teamBodies(P.off)) {
      if (o.state === "down" || !(o.role?.type === "route" || o.role?.type === "catchBall")) continue;
      const ol = this.latOf(o.x), od = this.depthOf(o.z);
      const nl = (ol - Z.c[0]) / (Z.rx + 2), nd = (od - cDepth) / (Z.rz + 3);
      const inside = nl * nl + nd * nd;
      if (Z.deep) {
        if (Math.abs(ol - Z.c[0]) > Z.rx + 3 || od < cDepth - 9) continue;
        const s = od;
        if (s > ts) { ts = s; threat = o; }
      } else {
        if (inside > 1.25) continue;
        const s = -inside;
        if (s > ts) { ts = s; threat = o; }
      }
    }
    if (threat) {
      const ol = this.latOf(threat.x), od = this.depthOf(threat.z);
      if (Z.deep) { tLat = lerp(Z.c[0], ol, 0.65); tDepth = Math.min(Math.max(od + 3.5, cDepth * 0.7), room - 0.5); }
      else { tLat = lerp(ol, Z.c[0], 0.25); tDepth = clamp(od - 0.5, 1, cDepth + 4); }
    } else if (!Z.deep && qb && qb.hasBall && !P.thrown && P.t > 1.6) {
      // nothing in my zone once the routes are out (four verticals, Hail Mary): spy the QB
      tLat = lerp(Z.c[0], this.latOf(qb.x), 0.6);
      tDepth = Math.min(cDepth, 5.5);
    }
    const p = this.rel(tLat, tDepth);
    this.seek(b, p.x, p.z, threat ? 0.95 : 0.85, 0.8);
    b.look = qb ? { x: qb.x, z: qb.z } : null;
  },

  playBall(b, target) {
    const P = this.play;
    const pass = this.ball.pass;
    if (!pass) return;
    const tl = Math.max(0, pass.t0 + pass.flight - P.t);
    const dL = dist(b.x, b.z, pass.tx, pass.tz);
    if (dL - b.maxSpd * tl < 1.6) {
      this.seek(b, pass.tx, pass.tz, 1, 0.3);
      b.look = { x: this.ball.x, z: this.ball.z };
      if (!b.ctrl && b.state === "ok" && tl < 0.35 && dL < 1.6 && this.ball.y > 2.3) this.startMove(b, "jump");
    } else if (target) {
      const T = Math.min(1.4, dist(b.x, b.z, target.x, target.z) / b.maxSpd);
      this.seek(b, pass.tx * 0.5 + (target.x + target.vx * T) * 0.5, pass.tz * 0.5 + (target.z + target.vz * T) * 0.5, 1, 0);
    }
  },

  // attack the run: get to the gap the ball is heading for, staying square to the LOS
  brainFill(b, r, dt) {
    const P = this.play;
    const B = this.ball;
    const c = B.holder && B.holder.team !== b.team ? B.holder : null;
    // the QB kept it: leave the back without the ball alone
    if (!b.ctrl && this.qbRunning()) return this.chaseQB(b, r);
    let runner = this.teamBodies(P.off).find((x) => x.role?.type === "runner") || c;
    if (!runner) { this.seek(b, b.x, b.z, 0); return; }
    // a run going sideways: head for where he'll be, not where he is
    let T = 0.55;
    if (Math.abs(runner.vx) > 2.5) T = clamp(dist(b.x, b.z, runner.x, runner.z) / b.maxSpd, 0.55, 1.5);
    const px = runner.x + runner.vx * T, pz = runner.z + runner.vz * T;
    const depth = Math.max(this.depthOf(pz), 0.8);
    const g = this.rel(this.latOf(px), depth);
    this.seek(b, g.x, g.z, 0.95, 0.2);
    b.look = { x: runner.x, z: runner.z };
  },

  brainPursue(b, r, dt) {
    const P = this.play;
    if (P.t < (r.react || 0)) { b.desX = b.vx; b.desZ = b.vz; return; }
    const c = this.ball.holder;
    if (P.fleaBack && r.prev && /^(CB|FS|SS|NB|DB|S3)/.test(b.slot) && c === P.passer && !P.thrown && !r.reverted) {
      if (P.t > (P.fleaT || 0) + 0.45 + (100 - b.r("awr")) * 0.01) { r.reverted = true; b.role = r.prev; return; }
    }
    if (!c) {
      const B = this.ball;
      if (B.st === "air" && B.pass?.kind === "pass") { this.playBall(b, B.pass.target); return; }
      if (B.st === "air" && this.play.landPred) { const L = this.play.landPred; this.seek(b, L.x, L.z, 0.9, 1); return; }
      this.seek(b, B.x, B.z, 1, 0.3);
      return;
    }
    if (c.team === b.team) { b.role = { type: "escort" }; return; }
    // take a pursuit angle: aim for the interception point (awareness = how good the angle is)
    const rx = c.x - b.x, rz = c.z - b.z;
    const s = b.maxSpd;
    const a = c.vx * c.vx + c.vz * c.vz - s * s, bq = 2 * (rx * c.vx + rz * c.vz), cq = rx * rx + rz * rz;
    let T = Math.sqrt(cq) / s;
    if (Math.abs(a) > 1e-3) {
      const disc = bq * bq - 4 * a * cq;
      if (disc >= 0) {
        const t1 = (-bq - Math.sqrt(disc)) / (2 * a), t2 = (-bq + Math.sqrt(disc)) / (2 * a);
        const cand = [t1, t2].filter((t) => t > 0);
        if (cand.length) T = Math.min(...cand);
      } else T = Math.sqrt(cq) / s * 1.2;
    }
    T = Math.min(T, 2.6) * (0.62 + b.r("awr") * 0.0042);
    const tx = c.x + c.vx * T, tz = c.z + c.vz * T;
    this.seek(b, tx, tz, 1, 0);
    if (!b.ctrl && b.state === "ok" && !b.engaged) {
      const dc = dist(b.x, b.z, c.x, c.z);
      const away = (c.vx * (c.x - b.x) + c.vz * (c.z - b.z)) / (dc || 1) > 1.5;
      if (dc < 1.9 && dc > 0.9 && away && this.rng() < dt * 4) {
        b.face = Math.atan2(c.x + c.vx * 0.2 - b.x, c.z + c.vz * 0.2 - b.z);
        this.startMove(b, "dive");
      }
    }
  },

  brainLoose(b, r, dt) {
    const P = this.play;
    const B = this.ball;
    if (B.holder) { b.role = B.holder.team === b.team ? { type: "escort" } : { type: "pursue", react: P.t }; return; }
    if (P.t < (P.looseT || 0) + (r.react || 0)) { b.desX = b.vx; b.desZ = b.vz; return; }
    // kicking team must wait for the onside ball to go 10 yards; punt coverage downs the ball
    let tx = B.x + B.vx * 0.3, tz = B.z + B.vz * 0.3;
    if (P.kind === "punt" && !P.touchedByRecv && b.team === P.def) { this.seek(b, tx + 3, tz - this.dir[b.team] * 4, 0.5, 1); return; }
    this.seek(b, tx, tz, 1, 0.2);
  },

  // ------------------------------------------------------------------ special teams
  brainKicker(b, r, dt) {
    const P = this.play;
    if (!P.kicked) {
      const B = this.ball;
      this.seek(b, B.x, B.z, 0.75, 0);
      b.look = { x: B.x, z: B.z + this.dir[b.team] * 10 };
      return;
    }
    // safety valve
    const L = P.landPred;
    const f = this.dir[b.team];
    const tz = L ? L.z - f * 22 : b.z + f * 10;
    this.seek(b, clamp(L ? L.x * 0.5 : 0, -15, 15), tz, 0.6, 2);
  },

  brainCover(b, r, dt) {
    const P = this.play;
    const f = this.dir[b.team];
    if (!P.kicked && !r.gunner) {
      if (P.kind === "kickoff") {
        // time the approach so we cross the ball as it's kicked
        const line = this.rel(r.lane, -0.4);
        this.seek(b, line.x, line.z, 0.62, 0);
      } else { b.desX = 0; b.desZ = 0; }
      return;
    }
    const L = P.landPred;
    if (!L) { this.seek(b, this.rel(r.lane, 30).x, this.rel(r.lane, 30).z, 0.95, 0); return; }
    const k = clamp((P.t - (P.kickT ?? P.t)) / Math.max(0.5, L.t), 0, 1);
    const tx = lerp(this.rel(r.lane, 0).x, L.x, 0.3 + k * 0.5);
    const tz = L.z - f * lerp(8, 2, k);
    this.seek(b, tx, tz, 0.97, 0);
    // avoid blockers a little
  },

  brainReturner(b, r, dt) {
    const P = this.play;
    const B = this.ball;
    const f = this.dir[b.team];
    if (!P.kicked) {
      b.desX = 0; b.desZ = 0;
      b.look = { x: B.x, z: B.z };
      if (r.punt && P.kind === "scrimmage") { /* fake punt: drift */ }
      return;
    }
    if (B.st === "air" && B.pass && B.pass.kind !== "pass") {
      const L = P.landPred;
      const mates = this.teamBodies(b.team).filter((x) => x.role?.type === "returner");
      mates.sort((a, c) => dist(a.x, a.z, L.x, L.z) - dist(c.x, c.z, L.x, L.z));
      if (mates[0] !== b) {
        const p = { x: lerp(L.x, b.x, 0.5), z: L.z + f * 5 };
        this.seek(b, p.x, p.z, 0.9, 1);
        return;
      }
      if (P.kind === "punt" && !b.ctrl && r.decided !== true) {
        const yR = this.yfog(b.team, L.z);
        if (yR < 8) r.letBounce = true;
        const tLeft = L.t - (P.t - P.kickT);
        if (tLeft < 1.4) {
          r.decided = true;
          // fair catch only when a cover man can reach the spot before the ball comes down
          for (const k of this.teamBodies(this.other(b.team))) {
            if (dist(k.x, k.z, L.x, L.z) - k.maxSpd * tLeft < 0) { r.fair = true; break; }
          }
        }
      }
      if (r.letBounce) { this.seek(b, L.x + 6, L.z + f * 3, 0.8, 1); return; }
      this.seek(b, L.x, L.z, 1, 0.5);
      b.look = { x: B.x, z: B.z };
      return;
    }
    b.desX = 0; b.desZ = 0;
  },

  brainKBlock(b, r, dt) {
    const P = this.play;
    const f = this.dir[b.team];
    if (b.engaged) { b.desX = 0; b.desZ = 0; return; }
    if (!P.kicked) { b.desX = 0; b.desZ = 0; return; }
    if (r.live || this.ball.holder?.team === b.team) { b.role = { type: "escort" }; return; }
    // retreat to set up the wall, then pick up a cover man
    const retreatZ = this.rel(0, r.retreat ?? 30).z;
    const back = (b.z - retreatZ) * f;
    const tc = this.targetCounts();
    let best = null, bs = 1e9;
    for (const d of this.teamBodies(this.other(b.team))) {
      if (d.state === "down" || d.engBy.length >= 2) continue;
      const s = dist(d.x, d.z, b.x, b.z) + ((tc.get(d) || 0) && b.blockTarget !== d ? 5 : 0);
      if (s < bs) { bs = s; best = d; }
    }
    b.blockTarget = best && bs < 9 ? best : null;
    if (b.blockTarget) { this.seek(b, best.x, best.z, 0.9, 0); b.look = { x: best.x, z: best.z }; }
    else if (back > 1) this.seek(b, b.x * 0.8, retreatZ, 0.9, 1);
    else { b.desX = 0; b.desZ = 0; b.look = { x: b.x, z: b.z - f * 10 }; }
  },

  brainJam(b, r, dt) {
    const P = this.play;
    if (b.engaged) { b.desX = 0; b.desZ = 0; return; }
    const g = r.target != null ? this.bodies[r.target] : null;
    if (!g) { b.role = { type: "kblock" }; return; }
    b.blockTarget = g;
    this.seek(b, g.x, g.z + this.dir[b.team] * 0.5, 1, 0);
    if (P.kicked && P.t - P.kickT > 2 && !b.engaged) b.role = { type: "kblock", retreat: 30 };
  },

  brainPRush(b, r, dt) {
    const P = this.play;
    const f = this.dir[b.team];
    if (P.kicked || P.t > 2.2) {
      if (r.holdUp || P.kicked) {
        // turn and run back to block for the returner
        b.role = { type: "kblock", retreat: 25 };
        return;
      }
    }
    const tgt = P.kind === "fg" ? this.ball : this.offBody("P") || this.ball;
    if (r.holdUp && P.t < 1.4 && P.kind !== "fg") { this.seek(b, b.x, this.origin.z - f * 0.5, 0.6, 0.5); return; }
    this.seek(b, tgt.x, tgt.z, 1, 0);
    // leave your feet to get a hand on the kick
    const ready = P.kind === "fg" ? P.spotted : P.t > 1.55;
    if (!b.ctrl && ready && !P.kicked && b.state === "ok" && !b.engaged && dist(b.x, b.z, tgt.x, tgt.z) < 2.4 && this.rng() < dt * 2.5) this.startMove(b, "jump");
  },

  brainPunter(b, r, dt) {
    const P = this.play;
    if (P.kicked) { this.seek(b, b.x, b.z + this.dir[b.team] * 8, 0.5, 1); return; }
    b.desX = 0; b.desZ = 0;
    b.look = { x: b.x, z: b.z + this.dir[b.team] * 10 };
    if (P.t > 1.2 && b.hasBall) this.seek(b, b.x, b.z + this.dir[b.team] * 2, 0.25, 0.5);
  },

  brainFGKicker(b, r, dt) {
    const P = this.play;
    if (P.kicked) { b.desX = 0; b.desZ = 0; return; }
    b.look = { x: 0, z: this.dir[b.team] * 60 };
    if (!P.spotted || P.t < 0.62) { b.desX = 0; b.desZ = 0; return; }
    this.seek(b, this.ball.x, this.ball.z - this.dir[b.team] * 0.3, 0.6, 0);
  },
};

const BLOCKERS = new Set(["pblock", "rblock", "stalk", "lead", "pull", "escort", "kblock", "jam"]);
