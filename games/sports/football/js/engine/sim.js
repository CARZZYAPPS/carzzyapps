// Live-play simulation: movement, blocking, tackling, ball physics, catches and kicks.
// Mixed into Match.prototype (see match.js), so `this` is the Match.
import { clamp, lerp, dist, gauss, angleDiff, turnToward, chance } from "./util.js";
import { shortName } from "./data.js";

const HALF_W = 26.67;
const END = 60;
const FOOT = 0.2; // from the middle of a player to the outside of his foot
const G = 10.7;
const BLOCK_ROLES = new Set(["pblock", "rblock", "stalk", "lead", "pull", "escort", "kblock", "jam", "fbreturn"]);

export const SIM = {
  // ============================================================ main live step
  stepLive(dt) {
    const P = this.play;
    P.t += dt;
    if (!P.isPAT && !P.isTwoPt && !(P.kind === "kickoff" && this.kickoffClockWaits())) {
      this.clock = Math.max(0, this.clock - dt);
    }
    this.teams[P.possTeam].stats.top += dt;

    this.scriptEvents(dt);
    if (P.ended) return;
    this.eachHuman(() => {
      if (P.ended) return;
      if (this.pendingAutoSwitch) { this.pendingAutoSwitch = false; if (this.ballTeam() !== this.userTeam) this.switchToBall(); }
      this.userActions(dt);
    });
    if (P.ended) return;
    for (const b of this.bodies) this.think(b, dt);
    this.eachHuman(() => this.applyUserMove(dt));
    this.processEngagements(dt);
    this.moveBodies(dt);
    this.separate();
    this.updateBall(dt);
    if (P.ended) return;
    this.checkTackles(dt);
    if (P.ended) return;
    this.checkCarrier();
    if (P.ended) return;
    if (P.endAt != null && P.t >= P.endAt) { this.endPlay(P.pendingRes); return; }
    for (const b of this.bodies) {
      if (b.stT > 0) {
        b.stT -= dt;
        if (b.stT <= 0) this.stateExpired(b);
      }
      if (b.beatT > 0) b.beatT -= dt;
      if (b.immuneT > 0) b.immuneT -= dt;
      if (b.tackleCd > 0) b.tackleCd -= dt;
      if (b.moveCd > 0) b.moveCd -= dt;
      if (b.rushCd > 0) b.rushCd -= dt;
      b.pushHist();
    }
    if (P.t > 40) {
      // safety net: never let a play run forever
      const c = this.ball.holder;
      this.endPlay(c ? { kind: "tackle", z: c.z, x: c.x, team: c.team, text: "Play blown dead." } : { kind: "incomplete", z: P.losZ, x: this.ballX, text: "Play blown dead." });
    }
  },

  // On a kickoff the clock starts when the receiving team touches the ball in the field
  // of play, so a touchback or a kick out of bounds takes no time.
  kickoffClockWaits() {
    const P = this.play;
    if (!P.touchedByRecv) return true;
    const c = this.ball.holder;
    return !!c && c.team === P.def && P.gainedInEndzone && !c.leftField;
  },

  stateExpired(b) {
    if (b.state === "dive") { b.state = "down"; b.stT = 1.0; if (b.hasBall) this.carrierDown(b, null, "dive"); return; }
    if (b.state === "down" && this.phase === "live") { b.state = "ok"; return; }
    if (b.state === "jump") { b.state = "ok"; b.y = 0; return; }
    b.state = "ok";
  },

  // ============================================================ play starts for kicks
  startKickoff() {
    const P = this.play;
    P.t = 0;
    this.ball.st = "placed";
  },

  startPunt() {
    const P = this.play;
    const C = this.offBody("C"), Pn = this.offBody("P");
    P.passer = Pn;
    this.teams[P.off].stats.plays++;
    this.transferBall(C, Pn, 0.7 * this.snapSpeed(C), 0.3);
  },

  startFG() {
    const P = this.play;
    const C = this.offBody("C"), H = this.offBody("H");
    P.passer = H;
    this.transferBall(C, H, 0.55 * this.snapSpeed(C), 0.2);
  },

  // A good long snapper gets the ball back faster on punts and field goals (1 = average).
  snapSpeed(C) { return C ? clamp(1 + (78 - C.r("snp")) * 0.008, 0.85, 1.35) : 1; },

  // ============================================================ scripted events per play type
  scriptEvents(dt) {
    const P = this.play;
    const B = this.ball;
    if (B.st === "transfer") this.updateTransfer(dt);
    if (P.kind === "kickoff") {
      const k = this.teamBodies(P.off)[0];
      if (!P.kicked && (dist(k.x, k.z, B.x, B.z) < 0.7 || P.t > 1.5)) {
        const params = this.kickParams("kickoff", k);
        this.kickBall(k, P.onside ? "onside" : "kickoff", params);
      }
    } else if (P.kind === "punt") {
      const p = this.offBody("P");
      if (!P.kicked && !P.blocked && p && p.hasBall && P.t > 1.75) {
        // block check
        const pf = this.dir[P.off];
        const rusher = this.teamBodies(P.def).find((d) => d.state !== "down" && !d.engaged && dist(d.x, d.z, p.x, p.z) < 1.5 && (d.z - p.z) * pf > 0);
        if (rusher && this.rng() < 0.4) { this.blockedKick(p, rusher); return; }
        this.kickBall(p, "punt", this.kickParams("punt", p));
      }
    } else if (P.kind === "fg") {
      const h = this.offBody("H"), k = this.offBody("K");
      if (!P.kicked && !P.blocked && h && h.hasBall && P.t > 0.6) {
        // holder spots the ball, kicker approaches
        B.st = "placed"; h.hasBall = false; B.holder = null;
        B.x = h.x - Math.sin(h.face) * 0.0; B.z = h.z + this.origin.f * 0.6; B.y = 0.25;
        P.spotted = true;
      }
      if (!P.kicked && !P.blocked && P.spotted && k && (dist(k.x, k.z, B.x, B.z) < 0.8 || P.t > 1.45)) {
        const f = this.dir[P.off];
        const rusher = this.teamBodies(P.def).find((d) => d.state !== "down" && !d.engaged && dist(d.x, d.z, B.x, B.z) < 1.5 && (d.z - B.z) * f > 0);
        if (rusher && this.rng() < 0.3) { this.blockedKick(k, rusher); return; }
        this.kickBall(k, "fg", this.kickParams("fg", k));
      }
    } else if (P.kind === "scrimmage") {
      if (P.fakeT != null && P.t > P.fakeT && !P.fakeDone) {
        P.fakeDone = true; // play-action fake: defenders bite
        for (const d of this.teamBodies(P.def)) {
          if (d.role && (d.role.type === "zone" || d.role.type === "man") && /^(LB|SS)/.test(d.slot)) {
            const bite = 0.35 + (100 - d.r("awr")) * 0.012;
            d.role.biteUntil = P.t + bite * this.diff.react;
          }
        }
      }
    }
  },

  kickParams(kind, k) {
    const K = this.kickMeter;
    const kac = k.r("kac");
    if (K && this.isUser(k.team)) {
      // a small miss that depends on the kicker's accuracy rating
      const err = gauss(this.rng) * 0.02 * (1.45 - kac / 100);
      return { power: clamp(K.power, 0.05, 1), err, aim: K.aim };
    }
    const P = this.play;
    let power = 0.9 + this.rng() * 0.1;
    if (kind === "punt") {
      const toGoal = 100 - this.los;
      const est = 38 + k.r("kpw") * 0.14;
      power = toGoal < est + 6 ? clamp(0.45 + (toGoal - 12) / est * 0.55, 0.45, 1) : 0.85 + this.rng() * 0.15;
    }
    if (kind === "fg") power = clamp(0.62 + ((P.fgDist || 30) - 18) / 46, 0.65, 1) + this.rng() * 0.04;
    if (kind === "kickoff") power = 0.82 + this.rng() * 0.18;
    const err = gauss(this.rng) * (0.25 + (100 - kac) * 0.012) * 0.1 * (this.userTeam >= 0 && !this.isUser(k.team) ? 1 - this.diff.cpu * 0.04 : 1);
    return { power: clamp(power, 0.05, 1), err, aim: (this.rng() - 0.5) * 0.04 };
  },

  // ============================================================ user input
  userActions(dt) {
    const P = this.play;
    const inp = this.input;
    if (this.userTeam < 0) return;
    const c = this.controlled;
    const pr = inp.pressed;
    const defending = this.ballTeam() !== this.userTeam;
    const stay = this.staysPut(this.userTeam);
    // with auto-switch off you can also switch by hand while nobody has the ball (a kick, a fumble)
    const canSwitch = !this.pro && (defending || (stay && !this.ball.holder && (this.ball.st === "air" || this.ball.st === "loose")));
    // switch to the defender nearest the ball
    if ((pr.has("switch") || pr.has("cycle")) && canSwitch) { this.switchToBall(); return; }
    // mouse: click one of your players to take him over
    const ms = inp.mouse;
    if (ms?.clicked && canSwitch) {
      const mine = this.clickedPlayer(ms, this.userTeam);
      if (mine && mine !== c) { this.setControl(mine); this.emit({ t: "switch" }); return; }
    }
    if (!c) return;
    // auto-switch: your defender is stuck on a blocker
    if (this.autoSwitch && defending && c.engaged && this.ball.holder && !this.pro && !this.stillRushing(c)) {
      c.stuckT = (c.stuckT || 0) + dt;
      if (c.stuckT > 0.8) { c.stuckT = 0; this.switchToBall(); return; }
    } else c.stuckT = 0;
    // passing
    if (P.kind === "scrimmage" && c === P.passer && c.hasBall && !P.thrown && !P.crossedLOS && P.receivers.length) {
      for (let k = 1; k <= 5; k++) {
        if (pr.has("p" + k)) { this.throwKey = { k, t: P.t }; }
      }
      if (this.throwKey && !inp.held.has("p" + this.throwKey.k)) {
        const hold = P.t - this.throwKey.t;
        const rec = P.receivers.find((b) => b.key === this.throwKey.k);
        this.throwKey = null;
        if (rec && rec.state !== "down") {
          const bullet = 1 - clamp((hold - 0.05) / 0.3, 0, 1); // tap = bullet, hold = lob
          const lead = 2.6;
          this.throwPass(c, rec, { bullet, leadX: inp.mx * lead, leadZ: inp.mz * lead });
          return;
        }
      }
      // mouse: click a receiver to throw to him (quick click = bullet, hold = lob)
      const ms = inp.mouse;
      if (ms?.clicked) {
        const r = this.clickedPlayer(ms, c.team);
        if (r && r.key && P.receivers.includes(r)) this.mouseThrow = { rec: r, t: P.t };
      }
      if (this.mouseThrow && !ms?.held) {
        const { rec, t } = this.mouseThrow;
        this.mouseThrow = null;
        if (rec.state !== "down") {
          this.throwPass(c, rec, { bullet: 1 - clamp((P.t - t - 0.05) / 0.3, 0, 1), leadX: inp.mx * 2.6, leadZ: inp.mz * 2.6 });
          return;
        }
      }
      // G (or R): pump fake toward the receiver you're steering at
      if ((pr.has("pump") || pr.has("spin")) && P.t > 0.3 && c.moveCd <= 0 && c.state !== "throw") {
        let best = null, bs = -1e9;
        const has = Math.hypot(inp.mx, inp.mz) > 0.2;
        for (const r of P.receivers) {
          if (r.state === "down") continue;
          const dx = r.x - c.x, dz = r.z - c.z, d = Math.hypot(dx, dz) || 1;
          const s = has ? (dx * inp.mx + dz * inp.mz) / d : (dx * Math.sin(c.face) + dz * Math.cos(c.face)) / d;
          if (s > bs) { bs = s; best = r; }
        }
        this.pumpFake(c, best);
        return;
      }
      // SPACE: throw to whoever is most open right now
      if (pr.has("action") && P.t > 0.3) {
        let best = null, bo = -1e9;
        for (const r of P.receivers) {
          if (r.state === "down") continue;
          const o = this.openness(c, r);
          if (o > bo) { bo = o; best = r; }
        }
        if (best) { this.throwPass(c, best, { bullet: 0.5, leadX: inp.mx * 2.6, leadZ: inp.mz * 2.6 }); return; }
      }
      if (pr.has("giveup") && P.t > 0.5) { this.throwAway(c); return; }
    }
    if (c.hasBall) {
      const sr = inp.screenRight || { x: -1, z: 0 };
      if (pr.has("action") && c.state === "ok" && P.t > 0.2 && !(c === P.passer && !P.thrown && !P.crossedLOS && P.receivers.length)) this.startMove(c, "dive");
      else if (pr.has("jukeL")) this.startMove(c, "juke", -1, false, { x: -sr.x, z: -sr.z });
      else if (pr.has("jukeR")) this.startMove(c, "juke", 1, false, sr);
      else if (pr.has("spin")) this.startMove(c, "spin");
      else if (pr.has("stiff")) this.startMove(c, "stiff");
      else if (pr.has("giveup")) this.giveUp(c);
      return;
    }
    // receiving a kick: fair catch (signaled while the kick is in the air)
    if (pr.has("giveup") && c.role?.type === "returner" && P.kicked && this.ball.st === "air") { c.role.fair = true; this.emit({ t: "fair" }); }
    if (this.userRush(c, pr, inp)) return;
    // defense or receiver without the ball
    // SPACE does the obvious thing: jump for a pass in the air, dive at a
    // runner who's close, or switch to the defender nearest the ball
    // SPACE on a punt or field goal: leap to block the kick
    if (pr.has("action") && c.state === "ok" && (P.kind === "fg" || P.kind === "punt") && c.team === P.def && !P.blocked && (!P.kicked || P.t - P.kickT < 0.5)) {
      this.startMove(c, "jump");
      return;
    }
    if (pr.has("action") && c.state === "ok") {
      const h = this.ball.holder;
      if (this.ball.st === "air" && this.ball.pass?.kind === "pass") this.startMove(c, "jump");
      else if (h && h.team !== c.team) {
        if (dist(c.x, c.z, h.x, h.z) < 3.5 || this.pro || stay) this.startMove(c, "dive");
        else this.switchToBall();
      }
    }
    if (pr.has("stiff") && c.state === "ok" && this.ball.holder && this.ball.holder.team !== c.team) {
      const h = this.ball.holder;
      if (dist(c.x, c.z, h.x, h.z) < 2.6) { c.hitStick = true; this.startMove(c, "dive", 0, true); }
    }
  },

  // Has this team's player turned auto-switch off? Then he keeps the man he has until he switches
  // himself (whoever gets the ball on his own team, or is thrown to, is still his).
  staysPut(team) { return this.sideField(team, "autoSwitch") === false && !!this.sideField(team, "controlled"); },

  // Give the user the defender best placed to get to the ball.
  switchToBall() {
    if (this.pro) return;
    const c = this.controlled;
    const target = this.ball.holder || this.ball;
    let best = null, bd = 1e9;
    for (const b of this.teamBodies(this.userTeam)) {
      if (b.state === "down" || b === c) continue;
      const d = dist(b.x, b.z, target.x, target.z) + (b.engaged ? 3 : 0);
      if (d < bd) { bd = d; best = b; }
    }
    if (best && (!c || bd < dist(c.x, c.z, target.x, target.z) + (c.engaged ? 3 : 0))) { this.setControl(best); this.emit({ t: "switch" }); }
  },

  // The player the mouse clicked on, if he's on this team.
  clickedPlayer(ms, team) {
    if (!ms) return null;
    const b = ms.pick >= 0 ? this.bodies[ms.pick] : null;
    if (b && b.team === team && b.state !== "down") return b;
    return ms.x != null ? this.playerNear(ms.x, ms.z, team, 2.2) : null;
  },

  playerNear(x, z, team, max) {
    let best = null, bd = max;
    for (const b of this.teamBodies(team)) {
      if (b.state === "down") continue;
      const d = dist(b.x, b.z, x, z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  },

  ballTeam() {
    const B = this.ball;
    if (B.holder) return B.holder.team;
    return this.play?.possTeam ?? this.poss;
  },

  giveUp(c) {
    const P = this.play;
    // kneel in the end zone after a kick = touchback
    if (P.kind === "kickoff" && this.yfog(c.team, c.z) <= 0 && !c.leftField) {
      this.endPlay({ kind: "touchback", team: c.team, z: c.z, x: c.x, text: "Touchback." });
      return;
    }
    // QB slide / give yourself up
    this.carrierDown(c, null, "slide");
  },

  startMove(b, kind, side = 0, hit = false, vec = null) {
    if (b.moveCd > 0 && kind !== "jump") return;
    if (b.state !== "ok" && kind !== "jump") return;
    const hx = Math.sin(b.face), hz = Math.cos(b.face);
    if (kind === "juke") {
      // lateral burst: vec is a world-space direction (screen left/right for the user);
      // otherwise side is relative to the runner (+1 = his right, which is (-hz, hx) on screen).
      let sx, sz;
      if (vec) { sx = vec.x; sz = vec.z; } else { sx = -hz * side; sz = hx * side; }
      const sp = b.maxSpd * (0.75 + (b.r("agi") + b.r("juk")) * 0.0015);
      b.vx = sx * sp * 0.9 + hx * sp * 0.35;
      b.vz = sz * sp * 0.9 + hz * sp * 0.35;
      b.state = "juke"; b.stT = 0.32; b.moveCd = 0.9; b.jukeSide = side;
      this.emit({ t: "move", kind: "juke" });
    } else if (kind === "spin") {
      b.state = "spin"; b.stT = 0.42; b.moveCd = 1.1;
      this.emit({ t: "move", kind: "spin" });
    } else if (kind === "stiff") {
      b.state = "stiff"; b.stT = 0.5; b.moveCd = 0.9;
      this.emit({ t: "move", kind: "stiff" });
    } else if (kind === "dive") {
      const sp = Math.max(b.speed, 4) + (hit ? 2.2 : 3.2);
      b.vx = hx * sp; b.vz = hz * sp;
      b.state = "dive"; b.stT = hit ? 0.28 : 0.38; b.moveCd = 1.2;
      if (b.hasBall) { b.diveStartZ = b.z; }
      this.emit({ t: "move", kind: hit ? "hit" : "dive" });
    } else if (kind === "jump") {
      b.state = "jump"; b.stT = 0.55;
      this.emit({ t: "move", kind: "jump" });
    }
  },

  applyUserMove(dt) {
    const c = this.controlled;
    if (!c || this.userTeam < 0) return;
    const P = this.play;
    const inp = this.input;
    let mx = inp.mx, mz = inp.mz, sprint = inp.sprint;
    // mouse: hold the button to run at the pointer (full speed when it's far)
    if (Math.hypot(mx, mz) <= 0.12 && inp.mouse?.held && !this.mouseThrow && inp.mouse.x != null) {
      const dx = inp.mouse.x - c.x, dz = inp.mouse.z - c.z, d = Math.hypot(dx, dz);
      if (d > 0.6) { mx = dx / d; mz = dz / d; sprint = sprint || d > 6; }
    }
    const has = Math.hypot(mx, mz) > 0.12;
    const sprinting = sprint && c.burst > 0.04;
    c.inputThisFrame = has;
    if (has) {
      const sp = c.maxSpd * (sprinting ? 1.0 : 0.86);
      c.desX = mx * sp; c.desZ = mz * sp;
      c.userDriven = true;
      c.autoRun = false;
      if (c.role?.type === "qb") c.role.dropDone = true;
    } else if (c.hasBall) {
      // auto-pilot only for the drop-back and the designed run path until the user takes over
      const auto = (c.role?.type === "qb" && !c.role.dropDone) || (c.role?.type === "qbhand" && !c.userDriven) || (c.role?.type === "runner" && !c.userDriven && P.kind === "scrimmage");
      if (c.autoRun && c.state === "ok") {
        // just caught it: keep running upfield until you steer
        c.desX = 0; c.desZ = this.dir[c.team] * c.maxSpd * 0.86;
      } else if (!auto) { c.desX = 0; c.desZ = 0; }
    }
    c.sprinting = has && sprinting;
    if (c.sprinting) c.burst = Math.max(0, c.burst - dt * 0.2);
    else c.burst = Math.min(1, c.burst + dt * 0.12);
  },

  // ============================================================ movement
  moveBodies(dt) {
    for (const b of this.bodies) {
      if (b.engaged) { b.anim = b.move ? b.move.anim : "block"; continue; }
      b.move = null;
      b.anim = "";
      if (b.state === "down") { const k = Math.max(0, 1 - dt * 6); b.vx *= k; b.vz *= k; b.x += b.vx * dt; b.z += b.vz * dt; continue; }
      let max = b.maxSpd;
      if (b.ctrl && b.inputThisFrame) max *= b.sprinting ? 1 : 0.86;
      else max *= 0.97;
      if (b.hasBall && !b.ctrl) max *= 0.955; // carrying the ball / reading blocks
      else if (b.hasBall) max *= 0.97;
      if (b.role?.type === "pursue" && !b.ctrl) max /= 0.97; // full-effort pursuit
      if (b.secureT > this.play.t) max *= 0.6;
      if (b.state === "stumble") max *= 0.45;
      if (b.state === "spin") max *= 0.82;
      if (b.state === "throw" || b.state === "kick" || b.state === "kneel") max *= 0.25;
      let dx = b.desX, dz = b.desZ;
      if (b.state === "dive" || b.state === "juke") {
        b.x += b.vx * dt; b.z += b.vz * dt;
        if (b.state === "dive") { b.vx *= 1 - dt * 1.5; b.vz *= 1 - dt * 1.5; }
        b.distRun += Math.hypot(b.vx, b.vz) * dt;
        continue;
      }
      let L = Math.hypot(dx, dz);
      if (b.look && L > 0.3) {
        const fx = Math.sin(b.face), fz = Math.cos(b.face);
        if ((dx * fx + dz * fz) / L < -0.3) max *= 0.78; // backpedal
      }
      if (L > max) { dx *= max / L; dz *= max / L; L = max; }
      let ax = dx - b.vx, az = dz - b.vz;
      const need = Math.hypot(ax, az);
      let acc = b.accel;
      const sp = b.speed;
      if (sp > 2 && L > 0.5) {
        const cos = (b.vx * dx + b.vz * dz) / (sp * L);
        if (cos < 0.3) acc *= 0.55 + b.r("agi") * 0.0055;
      }
      if (sp > b.maxSpd * 0.75 && L > sp) acc *= 0.6; // top-end builds slower
      const maxDv = acc * dt;
      if (need > maxDv) { ax *= maxDv / need; az *= maxDv / need; }
      b.vx += ax; b.vz += az;
      b.x += b.vx * dt; b.z += b.vz * dt;
      b.x = clamp(b.x, -HALF_W - 5, HALF_W + 5);
      b.z = clamp(b.z, -END - 4, END + 4);
      b.distRun += b.speed * dt;
      // facing
      let want = null;
      if (b.look) want = Math.atan2(b.look.x - b.x, b.look.z - b.z);
      else if (b.speed > 0.6) want = Math.atan2(b.vx, b.vz);
      if (want != null) b.face = turnToward(b.face, want, dt * 9);
    }
  },

  separate() {
    const bs = this.bodies;
    const R = 0.68;
    for (let i = 0; i < bs.length; i++) {
      const a = bs[i];
      if (a.state === "down") continue;
      for (let j = i + 1; j < bs.length; j++) {
        const b = bs[j];
        if (b.state === "down") continue;
        if ((a.eng && a.eng.d === b) || (b.eng && b.eng.d === a)) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= R * R || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const ov = (R - d);
        const nx = dx / d, nz = dz / d;
        const wa = a.engaged ? 0.15 : b.engaged ? 0.85 : b.r("str") / (a.r("str") + b.r("str"));
        a.x -= nx * ov * wa; a.z -= nz * ov * wa;
        b.x += nx * ov * (1 - wa); b.z += nz * ov * (1 - wa);
      }
    }
  },

  // ============================================================ blocking
  engage(o, d) {
    const mode = this.play.kind === "scrimmage" && !this.play.carrierIsRunner && o.role?.type === "pblock" ? "pass" : "run";
    const e = { o, d, t: 0, mode };
    o.eng = e;
    d.engBy.push(e);
    if (d.engBy.length === 1) d.shed = Math.max(0, (d.shed || 0) - 0.25);
    this.emit({ t: "block" });
  },

  breakEng(e) {
    if (!e) return;
    if (e.o.eng === e) e.o.eng = null;
    const i = e.d.engBy.indexOf(e);
    if (i >= 0) e.d.engBy.splice(i, 1);
  },

  // Is the ball being run outside the tackles on this defender's side, still near the line?
  wideRun(d) {
    const P = this.play;
    if (P.kind !== "scrimmage" || d.team !== P.def || P.thrown) return false;
    const c = this.ball.holder;
    if (!c || c.team !== P.off || (c === P.passer && !this.qbRunning() && !P.crossedLOS)) return false;
    const cl = this.latOf(c.x);
    return Math.abs(cl) > 3.5 && this.latOf(d.x) * cl > 0 && this.depthOf(c.z) < 6;
  },

  processEngagements(dt) {
    const P = this.play;
    // create new engagements
    for (const o of this.bodies) {
      if (o.eng || o.beatT > 0 || o.state !== "ok" || o.hasBall) continue;
      if (!o.role || !BLOCK_ROLES.has(o.role.type)) continue;
      const t = o.blockTarget;
      if (!t || t.team === o.team || t.hasBall || t.state === "down" || t.immuneT > 0 || t.engBy.length >= 2) continue;
      if (t.role?.type === "carrier") continue;
      if (dist(o.x, o.z, t.x, t.z) < 1.15) this.engage(o, t);
    }
    // update engagements per defender
    const carrier = this.ball.holder;
    for (const d of this.bodies) {
      if (!d.engBy.length) continue;
      const es = d.engBy;
      // break invalid
      for (const e of [...es]) {
        if (e.o.state === "down" || d.state === "down" || e.o.hasBall || d.hasBall || dist(e.o.x, e.o.z, d.x, d.z) > 1.9) this.breakEng(e);
      }
      if (!es.length) continue;
      const o = es[0].o;
      let blkPow = 0;
      es.forEach((e, i) => { blkPow += (e.o.r("blk") * 0.65 + e.o.r("str") * 0.35) * (i === 0 ? 1 : 0.6); e.t += dt; });
      const mode = es[0].mode;
      const defPow = mode === "pass"
        ? d.r("str") * 0.2 + d.r("pwm") * 0.27 + d.r("fnm") * 0.23 + d.r("awr") * 0.15 + d.r("agi") * 0.05 + d.r("tak") * 0.1
        : d.r("str") * 0.3 + d.r("shd") * 0.35 + d.r("tak") * 0.15 + d.r("awr") * 0.2;
      // rushers pick their moment to make a move on the man in front of them
      this.chooseRushMove(d);
      const wob = Math.sin(this.time * 1.7 + d.idx) * 3;
      const net = clamp((defPow + wob - blkPow) / 25, -1.2, 1.2);
      let gx = d.desX, gz = d.desZ;
      let gl = Math.hypot(gx, gz);
      if (gl < 0.1) { gx = o.x - d.x; gz = o.z - d.z; gl = Math.hypot(gx, gz) || 1; }
      gx /= gl; gz /= gl;
      let vx, vz;
      if (mode === "pass") {
        // pass pro absorbs the rush; it never drives a rusher far backward
        const s = clamp(0.7 + net * 1.0, -0.15, 2.0);
        const bull = d.move?.kind === "bull" ? (d.move.win ? 1.5 : 0.35) * (es.length > 1 ? 0.5 : 1) : 0;
        vx = gx * (s + bull); vz = gz * (s + bull);
      } else {
        let ddx = d.x - o.x, ddz = d.z - o.z;
        const dl = Math.hypot(ddx, ddz) || 1;
        ddx /= dl; ddz /= dl;
        const s = clamp(0.25 - net * 1.5, -1.4, 2.0);
        vx = ddx * s + gx * Math.max(0, net) * 0.9;
        vz = ddz * s + gz * Math.max(0, net) * 0.9;
        // a lineman slides along the line with the run, taking his blocker with him
        if (d.pos === "DL" && P.kind === "scrimmage" && d.team === P.def) vx += gx * clamp(0.6 + net * 1.2, 0.2, 1.8) * (es.length > 1 ? 0.5 : 1);
      }
      d.vx = vx; d.vz = vz;
      d.x += vx * dt; d.z += vz * dt;
      // blockers hold their spot against the defender
      for (const e of es) {
        let nx = e.o.x - d.x, nz = e.o.z - d.z;
        const nl = Math.hypot(nx, nz) || 1;
        nx /= nl; nz /= nl;
        const tx = d.x + nx * 0.78, tz = d.z + nz * 0.78;
        e.o.vx = (tx - e.o.x) / dt * 0.25 + vx * 0.75; e.o.vz = (tz - e.o.z) / dt * 0.25 + vz * 0.75;
        e.o.x = lerp(e.o.x, tx, 0.25) + vx * dt; e.o.z = lerp(e.o.z, tz, 0.25) + vz * dt;
        e.o.face = Math.atan2(d.x - e.o.x, d.z - e.o.z);
      }
      d.face = Math.atan2(o.x - d.x, o.z - d.z);
      // shedding
      let rate = (mode === "pass" ? (P.kind === "scrimmage" ? 1 / 2.9 : 1 / 2.25) : 1 / 1.75) * clamp(1 + (defPow - blkPow) / 26, 0.25, 2.4);
      if (es.length > 1) rate *= 0.45;
      // pass protection wears down the longer the QB holds the ball
      if (mode === "pass") rate *= 1 + Math.max(0, es[0].t - 1.6) * 0.8;
      if (P.kind === "kickoff" || P.kind === "punt") rate *= d.team === P.off ? 1.3 : 1.0;
      if (carrier && carrier.team !== d.team && dist(carrier.x, carrier.z, d.x, d.z) < 2.4) rate *= 3.2;
      // a QB taking off: rushers near him fight off their blocks to go get him
      else if (mode === "pass" && d.team === P.def && this.qbRunning() && dist(P.passer.x, P.passer.z, d.x, d.z) < 7) rate *= 2;
      if (d.role?.type === "pursue" && carrier && dist(carrier.x, carrier.z, d.x, d.z) > 6) rate *= 0.6;
      // edge defenders fight off their blocks when the run comes around their side
      // (less extra on the hard difficulties, where everyone already reacts fast)
      if (this.wideRun(d)) rate *= 1 + 1.7 * Math.min(1, this.diff.react) ** 2;
      // abilities (The Wall and Unstoppable cancel out)
      const wall = es.some((e) => e.o.zone("wall")), power = d.zone("unstoppable");
      if (wall !== power) rate *= wall ? 0.4 : 2;
      if (es.some((e) => e.o.has(mode === "pass" ? "passpro" : "mauler"))) rate *= 0.8;
      if (d.has(mode === "pass" ? "rusher" : "stuffer")) rate *= 1.25;
      d.shed = (d.shed || 0) + dt * rate * (0.6 + this.rng() * 0.8);
      // holding
      if (P.kind === "scrimmage" && !P.isTwoPt && !P.penalties.some((p) => !p.pre) && defPow - blkPow > 6 && this.rng() < dt * 0.006 * (1 + (defPow - blkPow) / 10)) {
        P.penalties.push({ type: "holding", team: o.team, yards: 10, text: o.team === P.off ? "Offensive Holding" : "Defensive Holding", num: o.num, autoFirst: o.team !== P.off });
      }
      const slipped = this.stepRushMove(d, dt);
      if (d.shed >= 1 || slipped) {
        const side = slipped ? d.slip : d.slip = this.rushSide(d, o);
        d.shed = 0; d.move = null;
        d.beatBy = o; // if he gets the sack, it's on this blocker
        for (const e of [...es]) { e.o.beatT = mode === "pass" ? 1.05 : 0.75; this.breakEng(e); }
        d.immuneT = mode === "pass" ? 1.0 : 0.7;
        d.vx += gx * 2.5; d.vz += gz * 2.5;
        if (P.kind === "scrimmage" && d.team === P.def) d.vx += this.latX() * side * (slipped ? 3.4 : 1.8);
        this.emit({ t: "shed" });
      }
    }
  },

  // ============================================================ ball handling
  giveBall(b, newCarrier = true) {
    const B = this.ball;
    if (B.holder && B.holder !== b) B.holder.hasBall = false;
    B.st = "held"; B.holder = b; B.pass = null; B.tr = null;
    b.hasBall = true;
    B.lastTeam = b.team;
    this.attachBall(b);
    if (b.engaged) { if (b.eng) this.breakEng(b.eng); for (const e of [...b.engBy]) this.breakEng(e); }
    void newCarrier;
  },

  attachBall(b) {
    const B = this.ball;
    const hx = Math.sin(b.face), hz = Math.cos(b.face);
    B.x = b.x + hx * 0.28 - hz * 0.18;
    B.z = b.z + hz * 0.28 + hx * 0.18;
    B.y = 1.15 + (b.y || 0);
    // on the ground he keeps it tucked under his chest (or on it, lying on his back)
    if (b.state === "down") {
      const back = (b.fall ?? 1) < 0;
      B.x = b.x + hx * (back ? -1.1 : 1.15);
      B.z = b.z + hz * (back ? -1.1 : 1.15);
      B.y = back ? 0.42 : 0.22;
    }
  },

  transferBall(from, to, dur, arc = 0.5) {
    const B = this.ball;
    if (from) from.hasBall = false;
    B.st = "transfer"; B.holder = null;
    B.tr = { fx: B.x, fy: B.y, fz: B.z, to, t: 0, dur, arc };
    if (from) { B.tr.fx = from.x; B.tr.fz = from.z; B.tr.fy = from.slot === "C" ? 0.4 : 1.2; }
  },

  updateTransfer(dt) {
    const B = this.ball, T = B.tr;
    T.t += dt;
    const k = clamp(T.t / T.dur, 0, 1);
    const to = T.to;
    const tx = to.x + Math.sin(to.face) * 0.3, tz = to.z + Math.cos(to.face) * 0.3;
    B.x = lerp(T.fx, tx, k); B.z = lerp(T.fz, tz, k);
    B.y = lerp(T.fy, 1.2, k) + Math.sin(k * Math.PI) * T.arc;
    if (k >= 1) {
      const P = this.play;
      this.giveBall(to);
      this.onReceiveTransfer(to);
      void P;
    }
  },

  onReceiveTransfer(b) {
    const P = this.play;
    if (P.kind !== "scrimmage") return;
    if (b === P.passer) {
      if (P.fleaBack) {
        // the ball came back on the flea flicker
        b.role.readyT = P.t + 0.15;
        P.handoffDone = true;
      }
      return;
    }
    // handoff / toss / reverse
    if (b.role?.type === "runner" || b.role?.type === "reverse" || b.role?.type === "carrier") {
      if (!P.rusher || b.role?.type === "reverse") P.rusher = b;
      if (b.role.type === "runner") b.role.gotBall = true;
      if (b.role.type === "reverse") { b.role = { type: "runner", path: b.role.path.slice(b.role.i), i: 0, gotBall: true, mesh: null, delay: 0 }; }
      if (!P.handoff) {
        P.handoff = true;
        P.carrierIsRunner = true;
        this.onNewCarrier(b, "handoff");
      } else {
        this.setControlFor(b);
      }
    }
  },

  setControlFor(b) {
    if (this.isUser(b.team)) this.setControl(b);
  },

  // ============================================================ passing
  pressureOn(qb) {
    let p = 0;
    for (const d of this.teamBodies(this.other(qb.team))) {
      if (d.state === "down") continue;
      const dd = dist(d.x, d.z, qb.x, qb.z);
      const crush = d.zone("crusher");
      const w = d.engaged && !crush ? 0.4 : 1, near = crush ? 4.5 : 3.2;
      if (dd < near) p = Math.max(p, (near - dd) / near * w);
    }
    return p;
  },

  throwPass(qb, rec, opts = {}) {
    const P = this.play;
    const B = this.ball;
    const thp = qb.r("thp"), tha = qb.r("tha");
    const bullet = opts.bullet ?? 0.6;
    const rx = qb.x + Math.sin(qb.face) * 0.35, rz = qb.z + Math.cos(qb.face) * 0.35, ry = 2.0;
    const vBul = 16 + thp * 0.1, vLob = 10.5 + thp * 0.075;
    const vh = lerp(vLob, vBul, bullet) * (qb.zone("bazooka") ? 1.1 : 1) * (qb.has("gunslinger") ? 1.05 : 1);
    let px = rec.x, pz = rec.z;
    for (let i = 0; i < 4; i++) {
      const d = dist(rx, rz, px, pz);
      const t = d / vh + 0.05;
      // a lob is put a touch short: he can come back to it, but not catch one over his head
      ({ x: px, z: pz } = this.predictReceiver(rec, t * lerp(0.9, 1, bullet)));
    }
    // the stick nudges the throw; on a lob, a long nudge sails it past him, so it counts for less
    const nudge = lerp(0.45, 1, bullet);
    px += (opts.leadX || 0) * nudge; pz += (opts.leadZ || 0) * nudge;
    px = clamp(px, -HALF_W - 1, HALF_W + 1);
    pz = clamp(pz, -END + 1.2, END - 1.2);
    let d = dist(rx, rz, px, pz);
    const maxD = 30 + thp * 0.42 + (qb.zone("bazooka") ? 12 : 0);
    if (d > maxD) { const s = maxD / d; px = rx + (px - rx) * s; pz = rz + (pz - rz) * s; d = maxD; }
    const flight = Math.max(0.32, d / vh);
    const pressure = this.pressureOn(qb) * (qb.has("poise") ? 0.5 : 1);
    const onMove = qb.zone("onmove") && qb.speed > 1.5;
    const moving = onMove ? 0 : clamp(qb.speed / qb.maxSpd, 0, 1);
    let sigma = (0.22 + d * 0.026) * (1.5 - tha / 100 * 1.05) * (1 + pressure * 1.1) * (1 + moving * 0.5);
    if (this.userTeam >= 0) sigma *= this.isUser(qb.team) ? 1 - this.diff.user * 0.035 : 1 - this.diff.cpu * 0.02;
    if (this.weather === "wind") sigma *= 1.1;
    if (qb.zone("dime")) sigma *= 0.35;
    if (onMove) sigma *= 0.45;
    if (qb.has("redarm") && this.los >= 80) sigma *= 0.7;
    if (opts.away) sigma = 0.5;
    const tx = px + gauss(this.rng) * sigma;
    const tz = pz + gauss(this.rng) * sigma * 0.8;
    const ty = 1.35;
    B.vx = (tx - rx) / flight; B.vz = (tz - rz) / flight;
    B.vy = (ty - ry + 0.5 * G * flight * flight) / flight;
    B.x = rx; B.y = ry; B.z = rz;
    B.st = "air"; B.holder = null; qb.hasBall = false;
    B.pass = { kind: "pass", thrower: qb, target: opts.away ? null : rec, tx, tz, t0: P.t, flight, attempted: new Set(), lateral: false, bullet, fromZ: qb.z };
    B.spin = 18;
    P.thrown = true; P.passTarget = P.thrownTo = opts.away ? null : rec; P.throwT = P.t;
    if (P.offPlay?.pass?.hail) P.hail = true;
    this.ps(qb.rp).pAtt++;
    if (!opts.away) this.ps(rec.rp).tgt++;
    qb.state = "throw"; qb.stT = 0.35;
    if (!opts.away && rec.state !== "down") {
      rec.role = { type: "catchBall", prev: rec.role, x: tx, z: tz, t: P.t + flight };
      if (this.isUser(rec.team)) this.setControl(rec);
    }
    this.emit({ t: "throw", qb: qb.rp?.last || "", to: opts.away ? "" : rec.rp?.last || "", air: Math.round(this.depthOf(tz)), hail: !!P.hail });
    // batted at the line
    const fx = (tx - rx) / d, fz = (tz - rz) / d;
    for (const dl of this.teamBodies(this.other(qb.team))) {
      if (dl.state === "down" || !(dl.pos === "DL" || dl.pos === "LB")) continue;
      const ex = dl.x - qb.x, ez = dl.z - qb.z;
      const along = ex * fx + ez * fz, perp = Math.abs(ex * fz - ez * fx);
      if (along > 0.3 && along < 2.2 && perp < 0.8 && bullet > 0.4 && this.rng() < 0.12 + dl.r("tip") * 0.0035 + (dl.has("swat") ? 0.15 : 0)) {
        B.vx *= 0.15; B.vz *= 0.15; B.vy = 3 + this.rng() * 2;
        B.pass.target = null; B.pass.batted = true;
        this.ps(dl.rp).pd++;
        this.banner("BATTED DOWN", "", "info", 1.2);
        this.emit({ t: "deflect" });
        break;
      }
    }
  },

  // Where a receiver will be in t seconds: along the rest of his route when he's running one
  // (so a lob lands where he breaks to, not where he'd be if he kept running straight).
  predictReceiver(rec, t) {
    if (rec.state === "down") return { x: rec.x, z: rec.z };
    const r = rec.role;
    const cur = Math.hypot(rec.vx, rec.vz);
    if (r?.type !== "route" || !r.pts || this.play.t < (r.delay || 0)) return { x: rec.x + rec.vx * t, z: rec.z + rec.vz * t };
    if (r.i >= r.pts.length) return { x: rec.x, z: rec.z }; // settled in a soft spot
    // he runs his route at about 95% speed, still speeding up if he isn't there yet
    const sp = Math.min(rec.maxSpd * 0.95, cur + 1.5);
    let left = sp * t, x = rec.x, z = rec.z;
    for (let i = r.i; i < r.pts.length && left > 0; i++) {
      const p = r.pts[i];
      const d = Math.hypot(p.x - x, p.z - z);
      if (d >= left) return { x: x + (p.x - x) / d * left, z: z + (p.z - z) / d * left };
      left -= d; x = p.x; z = p.z;
    }
    return { x, z };
  },

  // Pump fake: the QB shows a throw without letting go. Defenders near where
  // it was headed may jump the route, and rushers close to him leave their feet.
  pumpFake(qb, rec) {
    const P = this.play;
    qb.state = "throw"; qb.stT = 0.3; qb.moveCd = 0.6;
    P.pumps = (P.pumps || 0) + 1;
    const spot = rec ? this.predictReceiver(rec, 0.7) : { x: qb.x + Math.sin(qb.face) * 14, z: qb.z + Math.cos(qb.face) * 14 };
    if (rec) qb.face = Math.atan2(spot.x - qb.x, spot.z - qb.z);
    // each fake in the same play fools fewer people
    const fresh = P.pumps === 1 ? 1 : P.pumps === 2 ? 0.55 : 0.25;
    for (const d of this.teamBodies(this.other(qb.team))) {
      if (d.ctrl || d.state !== "ok" || d.engaged) continue;
      const t = d.role?.type;
      const react = this.isUser(d.team) ? 1 : this.diff.react;
      if (t === "rush" || t === "pursue") {
        if (dist(d.x, d.z, qb.x, qb.z) < 3.2 && this.rng() < 0.6 * fresh * react) this.startMove(d, "jump");
        continue;
      }
      if (t !== "man" && t !== "zone") continue;
      if (dist(d.x, d.z, spot.x, spot.z) > 15) continue;
      const bite = clamp(0.85 - d.r("awr") / 160, 0.15, 0.7) * fresh * react;
      if (this.rng() < bite) d.pumpBite = { x: spot.x, z: spot.z, until: P.t + 0.4 + this.rng() * 0.35 };
    }
    this.emit({ t: "move", kind: "pump" });
  },

  throwAway(qb) {
    const f = this.dir[qb.team];
    const side = Math.sign(qb.x || 1);
    const fake = { x: side * (HALF_W + 4), z: qb.z + f * 8, vx: 0, vz: 0, state: "ok" };
    this.throwPass(qb, fake, { bullet: 0.7, away: true });
    this.play.throwAway = true;
  },

  pitch(from, to, dur = 0.42) {
    this.transferBall(from, to, dur, 0.6);
  },

  // ============================================================ kicking
  kickBall(k, kind, params) {
    const P = this.play;
    const B = this.ball;
    const f = this.dir[k.team];
    const kpw = k.r("kpw");
    let elev, speed;
    if (kind === "fg") { elev = 0.66; speed = (14 + kpw * 0.13) * (0.62 + 0.38 * params.power); }
    else if (kind === "punt") { elev = 1.02; speed = (17 + kpw * 0.12) * (0.6 + 0.4 * params.power); }
    else if (kind === "onside") { elev = 0.14; speed = 10.5 + this.rng() * 1.5; }
    else { elev = 0.8; speed = (16.5 + kpw * 0.12) * (0.6 + 0.4 * params.power); }
    if (this.weather === "snow") speed *= 0.96;
    let base;
    if (kind === "fg") base = Math.atan2(0 - B.x, f * END - B.z);
    else base = f > 0 ? 0 : Math.PI;
    const yaw = base - (params.aim || 0) - (params.err || 0);
    const hx = Math.sin(yaw), hz = Math.cos(yaw);
    const vh = speed * Math.cos(elev);
    if (kind !== "fg") {
      B.x = k.x + Math.sin(k.face) * 0.4; B.z = k.z + Math.cos(k.face) * 0.4;
    }
    B.y = kind === "punt" ? 1.0 : 0.3;
    B.vx = hx * vh; B.vz = hz * vh; B.vy = speed * Math.sin(elev);
    B.st = "air"; B.holder = null; k.hasBall = false;
    B.pass = { kind, kicker: k, t0: P.t, attempted: new Set(), lateral: false };
    B.spin = kind === "punt" ? 9 : 12;
    P.kicked = true; P.kickT = P.t; P.kickSpotZ = B.z;
    P.landPred = this.predictLanding(1.2);
    k.state = "kick"; k.stT = 0.5;
    if (kind === "kickoff") this.fieldShortKick();
    // once you've kicked, take over the cover man leading the way down the field
    if ((kind === "punt" || kind === "kickoff") && this.isUser(k.team) && !this.staysPut(k.team) && this.sideField(k.team, "controlled") === k) {
      let best = null, bd = 1e9;
      for (const b of this.teamBodies(k.team)) {
        if (b === k || b.state === "down") continue;
        // whoever is farthest down the field, a bit toward the landing spot
        const d = -this.gain(k.team, k.z, b.z) + Math.abs(b.x - P.landPred.x) * 0.3;
        if (d < bd) { bd = d; best = b; }
      }
      if (best) { this.setControl(best); this.emit({ t: "switch" }); }
    }
    this.emit({ t: "kick", kind });
    if (kind === "kickoff" || kind === "onside") this.emit({ t: "crowd", level: 0.6 });
  },

  // A short kickoff the return men can't get to: the closest blocker catches it instead.
  fieldShortKick() {
    const P = this.play;
    const L = P.landPred;
    const late = (b) => dist(b.x, b.z, L.x, L.z) / b.maxSpd - L.t;
    const recv = this.teamBodies(P.def);
    if (recv.some((b) => b.role?.type === "returner" && late(b) < -0.4)) return;
    let best = null;
    for (const b of recv) if (b.role?.type === "kblock" && (!best || late(b) < late(best))) best = b;
    if (!best) return;
    for (const b of recv) if (b.role?.type === "returner") b.role = { type: "escort" };
    best.role = { type: "returner" };
    if (this.isUser(P.def) && !this.staysPut(P.def)) this.setControl(best);
  },

  predictLanding(h = 1.2) {
    const B = this.ball;
    const ax = this.wind.x * 0.55, az = this.wind.z * 0.55;
    let x = B.x, y = B.y, z = B.z, vx = B.vx, vy = B.vy, vz = B.vz, t = 0;
    const dt = 1 / 60;
    while (t < 8) {
      vy -= G * dt; vx += ax * dt; vz += az * dt;
      x += vx * dt; y += vy * dt; z += vz * dt; t += dt;
      if (vy < 0 && y <= h) break;
    }
    return { x, z, t };
  },

  blockedKick(k, rusher, inAir = false) {
    const P = this.play;
    const B = this.ball;
    P.blocked = true;
    P.kicked = false;
    B.st = "loose"; B.holder = null; k.hasBall = false;
    const f = this.dir[k.team];
    if (!inAir) { B.x = k.x + Math.sin(k.face) * 0.6; B.z = k.z + Math.cos(k.face) * 0.6; B.y = 0.8; }
    B.vx = gauss(this.rng) * 3; B.vz = -f * (2 + this.rng() * 4); B.vy = 3 + this.rng() * 2;
    B.pass = null;
    P.looseT = P.t;
    this.ps(rusher.rp).pd++;
    this.emit({ t: "blocked", name: rusher.rp?.last || "" });
    this.banner("BLOCKED!", `#${rusher.num} ${shortName(rusher.rp)} gets a hand on it`, "turnover", 1.8);
    this.emit({ t: "deflect" });
    this.emit({ t: "crowd", level: 1 });
    this.onLooseBall();
  },

  // ============================================================ ball update
  updateBall(dt) {
    const B = this.ball;
    const P = this.play;
    if (B.st === "held") { if (B.holder) this.attachBall(B.holder); return; }
    if (B.st === "placed" || B.st === "transfer") return;
    const windK = B.pass && B.pass.kind !== "pass" ? 0.55 : B.st === "air" ? 0.18 : 0;
    const prevZ = B.z;
    B.vy -= G * dt;
    B.vx += this.wind.x * windK * dt; B.vz += this.wind.z * windK * dt;
    B.x += B.vx * dt; B.y += B.vy * dt; B.z += B.vz * dt;
    if (B.st === "air") {
      const pk = B.pass.kind;
      // a kick that flies out is spotted where it crossed the sideline, not where it lands
      if (pk === "punt" || pk === "kickoff" || pk === "onside") {
        if (Math.abs(B.x) <= HALF_W) P.oobZ = null;
        else if (P.oobZ == null) P.oobZ = B.z;
      }
      if ((pk === "fg" || pk === "punt") && !P.blocked && P.t - B.pass.t0 < 0.6) { this.checkKickBlock(); if (B.st !== "air") return; }
      if (pk === "fg") this.checkGoalPosts(prevZ);
      if (P.ended) return;
      this.checkCatches();
      if (B.st !== "air") return;
      if (B.y <= 0.12) this.ballHitsGround();
    } else if (B.st === "loose") {
      if (B.y <= 0.12) {
        B.y = 0.12;
        if (Math.abs(B.vy) > 1.2) {
          // pointy-ball bounce
          B.vy = Math.abs(B.vy) * (0.3 + this.rng() * 0.25);
          const a = (this.rng() - 0.5) * 1.6;
          const c = Math.cos(a), s = Math.sin(a);
          const nx = B.vx * c - B.vz * s, nz = B.vx * s + B.vz * c;
          B.vx = nx * 0.6; B.vz = nz * 0.6;
          this.emit({ t: "bounce" });
        } else {
          B.vy = 0;
          B.vx *= Math.max(0, 1 - dt * 2.4); B.vz *= Math.max(0, 1 - dt * 2.4);
        }
      }
      if (P.pendingRes) return; // dead ball (e.g. a kick that already went through/missed)
      this.checkLooseBall();
    }
  },

  // A rusher who got close (and jumped) can get a hand on a kick as it leaves the foot.
  checkKickBlock() {
    const B = this.ball;
    const P = this.play;
    const pass = B.pass;
    pass.blockTried = pass.blockTried || new Set();
    for (const d of this.teamBodies(P.def)) {
      if (d.state === "down" || pass.blockTried.has(d)) continue;
      const hd = Math.hypot(B.x - d.x, B.z - d.z);
      const top = d.state === "jump" ? 3.5 : 2.5;
      if (hd > 1.0 || B.y > top) continue;
      pass.blockTried.add(d);
      // a well-timed leap by the player you control is the best shot at it
      let p = (d.state === "jump" ? (d.ctrl ? 0.6 : 0.2) : 0.05) + (d.r("agi") + d.r("str") - 140) * 0.002;
      if (this.rng() < clamp(p, 0.04, 0.75)) { this.blockedKick(pass.kicker, d, true); return; }
    }
  },

  checkGoalPosts(prevZ) {
    const P = this.play;
    const B = this.ball;
    if (P.fgResult) return;
    const f = this.dir[P.off];
    const gz = f * END;
    if ((prevZ - gz) * (B.z - gz) <= 0) {
      const ax = Math.abs(B.x);
      let good = ax < 3.08 && B.y > 3.33;
      if (ax >= 2.95 && ax <= 3.25 && B.y > 3.33 && B.y < 13) {
        // doink!
        good = this.rng() < 0.35;
        this.emit({ t: "doink" });
        if (!good) { B.vz *= -0.3; B.vx *= -0.4; }
      }
      P.fgResult = good ? "good" : "miss";
      P.endAt = P.t + 1.1;
      P.pendingRes = { kind: good ? "fg_good" : "fg_miss", team: good ? P.off : P.def };
      this.emit({ t: "fg", good, team: this.play.off });
      this.emit({ t: "crowd", level: good ? 0.9 : 0.4, team: this.play.off });
    }
  },

  checkCatches() {
    const B = this.ball;
    const P = this.play;
    const pass = B.pass;
    if (!pass) return;
    if (P.t - pass.t0 < 0.12) return;
    const cands = [];
    for (const b of this.bodies) {
      if (b.state === "down" || pass.attempted.has(b)) continue;
      if (b === pass.thrower && P.t - pass.t0 < 0.6) continue;
      // a player who just tipped it needs a moment before he can grab it again
      if (pass.tipBy === b && P.t - pass.tipT < 0.3) continue;
      if (pass.kind === "pass" && b.team === pass.thrower.team && (b.pos === "OL" || b === pass.thrower) && !pass.batted) continue;
      if (pass.kind !== "pass") {
        // kicks: only receivers try to catch in the air
        if (pass.kind === "fg") continue;
        if (b.team === pass.kicker.team) continue;
        if (b.role?.type !== "returner") continue;
        if (b.role.letBounce) continue;
      }
      const hd = Math.hypot(B.x - b.x, B.z - b.z);
      let reach = 0.72 + (b.state === "jump" ? 0.35 : 0) + (b === pass.target ? 0.25 : 0) + (b.state === "dive" ? 0.5 : 0) + (pass.tipped ? 0.15 : 0);
      if (pass.kind !== "pass") reach = 1.1;
      const top = b.state === "jump" ? 3.25 : 2.6;
      if (hd < reach && B.y < top && B.y > 0.25) cands.push({ b, hd, rel: hd / reach });
    }
    if (pass.kind === "pass") for (const c of cands) if (c.b.team !== pass.thrower.team) c.hd -= 0.2;
    cands.sort((a, c) => a.hd - c.hd);
    for (const c of cands) {
      pass.attempted.add(c.b);
      this.catchAttempt(c.b, c.rel);
      if (B.st !== "air") return;
    }
  },

  // Man coverage or zone coverage, for the coverage he's playing.
  coverRating(b) { return b.role?.type === "zone" ? b.r("zcv") : b.r("cov"); },

  nearestOpponent(b) {
    let best = null, bd = 1e9;
    for (const o of this.teamBodies(this.other(b.team))) {
      if (o.state === "down") continue;
      const d = dist(o.x, o.z, b.x, b.z);
      if (d < bd) { bd = d; best = o; }
    }
    return { b: best, d: bd };
  },

  catchAttempt(b, rel) {
    const B = this.ball;
    const P = this.play;
    const pass = B.pass;
    const userBoost = this.userTeam >= 0 ? (this.isUser(b.team) ? this.diff.user : this.diff.cpu) : 0;
    if (pass.kind === "punt" || pass.kind === "kickoff" || pass.kind === "onside") {
      const p = clamp(0.88 + b.r("cth") * 0.0012 - (this.weather === "rain" ? 0.04 : 0) + userBoost * 0.004, 0.75, 0.995);
      if (this.rng() < p) {
        this.catchKick(b);
      } else {
        // muff
        B.st = "loose"; B.vx *= 0.3; B.vz *= 0.3; B.vy = 1.5;
        P.looseT = P.t; P.muffed = true; P.touchedByRecv = true;
        this.banner("MUFFED!", "", "turnover", 1.4);
        this.emit({ t: "fumble", team: 1 - b.team });
        this.onLooseBall();
      }
      return;
    }
    if (pass.lateral) return;
    const passTeam = pass.thrower.team;
    if (b.team === passTeam) {
      let p = 0.62 + b.r("cth") * 0.0036;
      p -= rel * 0.12;
      const opp = this.nearestOpponent(b);
      const glue = b.zone("glue");
      if (!P.coverBy) P.coverBy = opp;
      // how much a defender on him matters
      let tight = glue ? 0.2 : opp.b?.zone("lockdown") ? 1.5 : 1;
      if ((b.has("redtarget") && this.los >= 80) || (b.has("deep") && this.depthOf(b.z) >= 20)) tight *= 0.6;
      if (opp.d < 1.7 && opp.b) p -= 0.36 * tight * (this.coverRating(opp.b) / 80) * Math.pow((1.7 - opp.d) / 1.7, 0.8);
      const sp = Math.hypot(B.vx, B.vz);
      if (sp > 22 && dist(b.x, b.z, pass.thrower.x, pass.thrower.z) < 11) p -= 0.08;
      if (b.state === "dive") p -= 0.1;
      if (b !== pass.target) p -= 0.1;
      p += userBoost * 0.012;
      if (pass.batted) p -= 0.15;
      if (pass.tipped) p += 0.08; // a floating tip is easier to grab than a bullet
      // An easy catch (open, thrown right to him, no diving) is almost never dropped, whatever his hands.
      const open = !opp.b || opp.d > 2.2;
      if (open && b === pass.target && b.state !== "dive" && !pass.batted && !pass.tipped && rel < 0.75) p = Math.max(p, 0.94 + (1 - rel) * 0.06);
      if (this.rng() < clamp(p, 0.05, 0.99)) { this.catchPass(b); return; }
      // drop or tip (it's on him if nobody was there to make it hard)
      if (open && b === pass.target && !pass.tipped && !pass.batted) P.dropBy = b;
      if (this.rng() < 0.22) {
        B.vx = B.vx * 0.2 + gauss(this.rng) * 1.5; B.vz = B.vz * 0.2 + gauss(this.rng) * 1.5; B.vy = 2.5 + this.rng() * 2;
        this.tipBall(b);
      } else {
        B.vx *= 0.35; B.vz *= 0.35; B.vy = Math.min(B.vy, 0.5);
        this.emit({ t: "drop" });
        if (this.userTeam >= 0) this.banner("DROPPED", `#${b.num} ${shortName(b.rp)}`, "drop", 1.1);
      }
      return;
    }
    // defender
    const fx = Math.sin(b.face), fz = Math.cos(b.face);
    const bl = Math.hypot(B.vx, B.vz) || 1;
    const facing = clamp(0.55 - (fx * B.vx + fz * B.vz) / bl * 0.45, 0.25, 1);
    let pInt = clamp(0.035 + (b.r("cth") - 45) * 0.0042 + (b.r("awr") - 60) * 0.0015, 0.02, 0.34) * facing * (1 - rel * 0.5);
    let pDef = clamp(0.3 + (this.coverRating(b) - 55) * 0.007, 0.12, 0.65) * (1 - rel * 0.3);
    if (b.ctrl && b.state === "jump") { pInt += 0.12; pDef += 0.1; }
    if (pass.tipped) pInt = pInt * 0.6 + 0.04;
    if (b.zone("hawk")) pInt = pInt * 1.8 + 0.04;
    if (b.zone("lockdown")) pDef += 0.15;
    pInt *= 1 + userBoost * 0.03;
    const r = this.rng();
    if (r < pInt) { this.interceptPass(b); return; }
    if (r < pInt + pDef) {
      B.vx = B.vx * 0.25 + gauss(this.rng) * 1.6; B.vz = B.vz * 0.25 + gauss(this.rng) * 1.6; B.vy = 1.5 + this.rng() * 2.5;
      this.tipBall(b);
      P.brokenUpBy = b;
      if (!P.coverBy) P.coverBy = { b, d: 0 };
      this.ps(b.rp).pd++;
      this.emit({ t: "deflect" });
      if (this.humans) this.emit({ t: "banner", text: "PASS BROKEN UP", sub: "", kind: "info", dur: 1, only: b.team });
      else if (this.isUser(b.team)) this.banner("PASS BROKEN UP", "", "info", 1);
    }
  },

  // The ball pops up off someone's hands: it's live, and anyone around can catch it.
  tipBall(b) {
    const pass = this.ball.pass;
    pass.tipped = true;
    pass.tipBy = b;
    pass.tipT = this.play.t;
    pass.attempted = new Set();
    this.emit({ t: "deflect" });
    this.emit({ t: "tip" });
  },

  // Caught with a foot on or past the sideline or the back of the end zone: it doesn't count, for either team.
  caughtOut(b) {
    const B = this.ball, P = this.play;
    if (Math.abs(b.x) <= HALF_W - FOOT && Math.abs(b.z) <= END - FOOT) return false;
    B.vx *= 0.3; B.vz *= 0.3;
    P.pendingRes = { kind: "incomplete", z: P.losZ, x: this.ballX, text: `Incomplete — out ${Math.abs(b.z) > END - FOOT ? "the back of the end zone" : "of bounds"}.` };
    P.endAt = P.t + 0.25;
    B.pass.attempted = new Set(this.bodies);
    return true;
  },

  catchPass(b) {
    const P = this.play, B = this.ball;
    if (this.caughtOut(b)) return;
    if (b.role?.type === "catchBall") b.role = b.role.prev || { type: "idle" };
    this.giveBall(b);
    b.secureT = P.t + 0.3; // secure the catch and turn upfield
    P.completion = { receiver: b };
    P.passTarget = b;
    this.ps(P.passer.rp).pCmp++;
    this.ps(b.rp).rec++;
    this.emit({ t: "catch", b });
    this.catchCallout(b, B.pass?.tipped);
    this.onNewCarrier(b, "catch");
  },

  // Big "CAUGHT!" callout naming the catcher. For your own catches it also
  // says you now control him.
  catchCallout(b, tipped = false) {
    if (this.userTeam < 0) return;
    const who = `#${b.num} ${shortName(b.rp)}`;
    if (tipped) {
      this.banner("CAUGHT OFF THE TIP!", `${who}, ${this.teams[b.team].abbr}`, b.team === this.userTeam ? "catch" : "catchOpp", 1.6);
      return;
    }
    if (this.humans) {
      // each player gets his own callout
      this.emit({ t: "banner", text: "CAUGHT!", sub: `${who} has the ball. You control him now.`, kind: "catch", dur: 1.4, only: b.team });
      this.emit({ t: "banner", text: "CAUGHT", sub: `${who}, ${this.teams[b.team].abbr}`, kind: "catchOpp", dur: 1.2, only: 1 - b.team });
    } else if (this.isUser(b.team)) this.banner("CAUGHT!", `${who} has the ball. You control him now.`, "catch", 1.4);
    else this.banner("CAUGHT", `${who}, ${this.teams[b.team].abbr}`, "catchOpp", 1.2);
  },

  interceptPass(b) {
    const P = this.play;
    if (this.caughtOut(b)) return;
    this.giveBall(b);
    P.interception = true;
    P.intercepter = b;
    P.possTeam = b.team;
    this.ps(P.passer.rp).pInt++;
    this.ps(b.rp).ints++;
    if (this.yfog(b.team, b.z) <= 0) P.gainedInEndzone = true;
    this.banner("INTERCEPTED!", `${shortName(b.rp)}${this.ball.pass?.tipped ? " picks off the tip" : ""}`, "turnover", 2);
    this.emit({ t: "int", team: b.team });
    this.emit({ t: "crowd", level: 1, team: b.team });
    this.onNewCarrier(b, "int");
  },

  catchKick(b) {
    const P = this.play;
    const kickTeam = this.ball.pass.kicker.team;
    void kickTeam;
    this.giveBall(b);
    P.touchedByRecv = true;
    P.returner = b;
    P.possTeam = b.team;
    P.returnStartZ = b.z;
    if (this.yfog(b.team, b.z) <= 0) P.gainedInEndzone = true;
    this.emit({ t: "catch", b });
    if (b.role?.fair) {
      // in the end zone it's a touchback, and so is a kickoff fair caught inside the 25
      const yf = this.yfog(b.team, b.z);
      if (yf <= 0 || (P.kind === "kickoff" && yf < 25)) this.endPlay({ kind: "touchback", team: b.team, z: b.z, x: b.x, text: "Fair catch. Touchback." });
      else this.endPlay({ kind: "fair", team: b.team, z: b.z, x: b.x });
      return;
    }
    this.catchCallout(b);
    // CPU decides on kneeling deep in the end zone
    if (P.kind === "kickoff" && !this.isUser(b.team) && this.yfog(b.team, b.z) < -3.5) {
      this.endPlay({ kind: "touchback", team: b.team, z: b.z, x: b.x });
      return;
    }
    this.onNewCarrier(b, "kick");
  },

  ballHitsGround() {
    const B = this.ball;
    const P = this.play;
    const pass = B.pass;
    if (pass.kind === "pass") {
      B.y = 0.12;
      if (pass.lateral) { B.st = "loose"; P.looseT = P.t; this.onLooseBall(); return; }
      if (P.endAt == null) {
        B.vy = Math.abs(B.vy) * 0.3; B.vx *= 0.4; B.vz *= 0.4;
        const txt = P.throwAway ? "Thrown away." : `Incomplete${P.passTarget ? " — intended for " + shortName(P.passTarget.rp) : ""}.`;
        this.endPlay({ kind: "incomplete", z: P.losZ, x: this.ballX, text: txt });
      }
      return;
    }
    if (pass.kind === "fg") {
      if (!P.fgResult) {
        P.fgResult = "miss";
        P.endAt = P.t + 0.6;
        P.pendingRes = { kind: "fg_miss", team: P.def };
        this.emit({ t: "fg", good: false, team: this.play.off });
      }
      B.st = "loose"; B.vy = Math.abs(B.vy) * 0.3;
      return;
    }
    // kickoff / punt / onside landing
    const recv = P.def;
    const yRecv = this.yfog(recv, B.z);
    P.landZ = B.z;
    if (Math.abs(B.x) > HALF_W) {
      const z = P.oobZ ?? B.z;
      P.landZ = z;
      // over the sideline past the goal line: a touchback, not a kick out of bounds
      if (this.yfog(recv, z) <= 0) this.endPlay({ kind: "touchback", team: recv, z, x: 0 });
      else if (P.kind === "kickoff") this.endPlay({ kind: "kick_oob", team: recv, z, x: 0 });
      else this.endPlay({ kind: "downed", team: recv, z, x: B.x, oob: true });
      return;
    }
    if (yRecv <= 0 && !P.touchedByRecv) {
      this.endPlay({ kind: "touchback", team: recv, z: B.z, x: 0 });
      return;
    }
    B.st = "loose";
    P.looseT = P.t;
    P.landed = true;
    this.onLooseBall();
  },

  checkLooseBall() {
    const B = this.ball;
    const P = this.play;
    // out of bounds
    if (Math.abs(B.x) > HALF_W || Math.abs(B.z) > END) {
      // a kick nobody has possessed yet (muffs included) belongs to the receiving team
      const freeKick = P.kind !== "scrimmage" && !P.fumbleBy;
      const team = freeKick ? P.def : B.lastTeam;
      const yf = this.yfog(team, clamp(B.z, -END, END));
      if (P.kind === "kickoff" && !P.touchedByRecv && yf > 0) { this.endPlay({ kind: "kick_oob", team: P.def, z: B.z, x: 0 }); return; }
      if (yf <= 0) {
        // the kick itself carried it into the end zone, even if it was muffed on the way: touchback
        if (freeKick) this.endPlay({ kind: "touchback", team: P.def, z: B.z, x: 0 });
        else this.endPlay({ kind: P.gainedInEndzone ? "touchback" : "safety", team, z: B.z, x: 0 });
        return;
      }
      if (yf >= 100) {
        // a blocked kick out of the kicking team's own end zone: safety
        if (freeKick && P.blocked) { this.endPlay({ kind: "safety", team: P.off, z: B.z, x: 0, text: "Blocked kick out of the end zone. Safety!" }); return; }
        // fumble out of the opponent's end zone: touchback
        this.endPlay({ kind: "touchback", team: this.other(team), z: B.z, x: 0 });
        return;
      }
      this.endPlay({ kind: P.kind === "punt" && freeKick ? "downed" : "oob", team, z: B.z, x: B.x, oob: true, text: "Ball out of bounds." });
      return;
    }
    // a kickoff that touches the ground in the end zone is dead: touchback
    if (P.kind === "kickoff" && P.kicked && !P.touchedByRecv && B.y <= 0.12 && this.yfog(P.def, B.z) <= 0) {
      this.endPlay({ kind: "touchback", team: P.def, z: B.z, x: 0 });
      return;
    }
    // punt rolling into the end zone
    if (P.kind === "punt" && P.kicked && !P.touchedByRecv) {
      const yRecv = this.yfog(P.def, B.z);
      if (yRecv <= 0) { this.endPlay({ kind: "touchback", team: P.def, z: B.z, x: 0 }); return; }
      const sp = Math.hypot(B.vx, B.vz);
      if (P.t - (P.looseT || 0) > 0.4 && sp < 0.5 && Math.abs(B.vy) < 0.5) { this.endPlay({ kind: "downed", team: P.def, z: B.z, x: B.x }); return; }
      for (const b of this.teamBodies(P.off)) {
        if (b.state !== "down" && Math.hypot(b.x - B.x, b.z - B.z) < 0.9 && B.y < 1 && P.t - (P.looseT || 0) > 0.25) {
          this.endPlay({ kind: "downed", team: P.def, z: B.z, x: B.x, text: "Punt downed." });
          return;
        }
      }
      // the CPU leaves a bouncing punt alone, but the player you control can pick it up and run
      for (const b of this.teamBodies(P.def)) {
        if (b.ctrl && b.state === "ok" && Math.hypot(b.x - B.x, b.z - B.z) < 0.85 && B.y < 0.9) { this.recoverBall(b); return; }
      }
      return;
    }
    if (B.y > 0.9) return;
    // recovery
    let best = null, bd = 0.85;
    for (const b of this.bodies) {
      if (b.state === "down" || b.state === "dive" && b.hasBall) continue;
      const d = Math.hypot(b.x - B.x, b.z - B.z);
      if (d >= bd) continue;
      if (P.kind === "kickoff" && b.team === P.off && !P.touchedByRecv) {
        const traveled = this.gain(P.off, P.kickSpotZ, B.z);
        if (traveled < 10) continue;
      }
      bd = d; best = b;
    }
    // Only an onside kick can be recovered by the kicking team. On a regular kickoff, touching
    // it before the receiving team does just ends the play: receiving team's ball there.
    if (best && P.kind === "kickoff" && !P.onside && best.team === P.off && !P.touchedByRecv) {
      if (this.yfog(P.def, B.z) <= 0) this.endPlay({ kind: "touchback", team: P.def, z: B.z, x: 0 });
      else this.endPlay({ kind: "downed", team: P.def, z: B.z, x: B.x, text: "Kicking team touched it first. Receiving team's ball." });
      return;
    }
    if (best && this.rng() < 0.3 + best.r("awr") * 0.003) this.recoverBall(best);
  },

  recoverBall(b) {
    const P = this.play;
    const B = this.ball;
    const prevTeam = B.lastTeam;
    this.giveBall(b);
    const changed = b.team !== P.possTeam;
    if (P.kind === "kickoff" || P.kind === "punt") {
      if (b.team === P.def) {
        P.touchedByRecv = true;
        P.possTeam = b.team;
        if (!P.returner) { P.returner = b; P.returnStartZ = b.z; }
      } else {
        P.possTeam = b.team;
        this.emit({ t: "recover", team: b.team });
        // A kick or a muff can't be advanced by the kicking team: dead ball at the spot, a touchdown
        // in the receiving team's end zone, or a safety if it's a blocked kick in their own.
        // A fumble by the return man (he had possession) is live, so play goes on.
        if (!P.fumbleBy) {
          const yf = this.yfog(b.team, b.z);
          if (yf >= 100) this.endPlay({ kind: "td", team: b.team, z: b.z, x: b.x, text: `${shortName(b.rp)} recovers the muffed kick in the end zone. Touchdown!` });
          else if (yf <= 0) this.endPlay({ kind: "safety", team: b.team, z: b.z, x: b.x, text: "Blocked kick recovered in the end zone. Safety!" });
          else this.endPlay({ kind: "recovered", team: b.team, z: b.z, x: b.x, text: "Recovered by the kicking team!" });
          return;
        }
      }
    } else {
      P.possTeam = b.team;
    }
    // (the kicking team falling on its own blocked field goal in its end zone is a safety)
    if (this.yfog(b.team, b.z) <= 0 && !(P.blocked && b.team === P.off)) P.gainedInEndzone = true;
    if (changed || b.team !== prevTeam) {
      P.fumbleRecoverer = b;
      this.ps(b.rp).fr++;
      if (P.fumbleBy && P.fumbleBy.team !== b.team) this.ps(P.fumbleBy.rp).fumLost++;
      this.banner("RECOVERED!", `${this.teams[b.team].abbr} ball`, "turnover", 1.8);
      this.emit({ t: "crowd", level: 1 });
    } else {
      this.ps(b.rp).fr++;
    }
    // a recovery by the offense behind the line after a muff/lateral just continues
    this.onNewCarrier(b, "recover");
  },

  onLooseBall() {
    const B = this.ball;
    for (const b of this.bodies) {
      if (b.engaged && this.rng() < 0.5) {
        if (b.eng) this.breakEng(b.eng);
        for (const e of [...b.engBy]) this.breakEng(e);
      }
      const d = Math.hypot(b.x - B.x, b.z - B.z);
      b.role = d < 14 || b.role?.type === "returner" ? { type: "loose", react: 0.1 + this.rng() * 0.3 } : { type: "pursue", react: 0.3 };
    }
    this.eachHuman(() => {
      if (this.staysPut(this.userTeam)) return;
      // control our closest player to the ball
      let best = null, bd = 1e9;
      for (const b of this.teamBodies(this.userTeam)) {
        if (b.state === "down") continue;
        const d = Math.hypot(b.x - B.x, b.z - B.z);
        if (d < bd) { bd = d; best = b; }
      }
      if (best) this.setControl(best);
    });
  },

  fumble(c, by) {
    const P = this.play;
    const B = this.ball;
    c.hasBall = false;
    B.st = "loose"; B.holder = null; B.pass = null;
    const f = this.dir[c.team];
    B.x = c.x; B.z = c.z; B.y = 1.0;
    B.vx = gauss(this.rng) * 2.5; B.vz = f * (this.rng() * 3 - 1); B.vy = 2 + this.rng() * 1.5;
    P.fumbleBy = c;
    P.looseT = P.t;
    this.ps(c.rp).fum++;
    if (by) this.ps(by.rp).ff++;
    this.banner("FUMBLE!", "", "turnover", 1.6);
    this.emit({ t: "fumble", team: 1 - c.team });   // the team it's good for
    this.emit({ t: "crowd", level: 1, team: 1 - c.team });
    this.onLooseBall();
  },

  // ============================================================ carriers and tackling
  onNewCarrier(b, how) {
    const P = this.play;
    P.carrier = b;
    this.emit({ t: "carry", how, team: b.team, name: b.rp?.last || "", qb: b === P.passer });
    // your defense: jump to the defender nearest a new runner
    this.eachHuman(() => { if (this.autoSwitch && b.team !== this.userTeam && how === "handoff") this.pendingAutoSwitch = true; });
    const runPlay = how === "handoff";
    if (b === P.passer && how !== "recover") { /* QB scramble handled by checkCarrier */ }
    if (how === "catch" || how === "int" || how === "kick" || how === "recover" || how === "handoff") {
      if (!(b.role?.type === "runner" && how === "handoff")) b.role = { type: "carrier" };
    }
    if (how === "int" || how === "recover" || how === "kick") P.carrierIsRunner = true;
    for (const x of this.bodies) {
      if (x === b) continue;
      if (x.team === b.team) {
        if (runPlay && x.role && ["rblock", "lead", "pull", "stalk", "pblock", "qbhand", "reverse", "runner"].includes(x.role.type)) {
          if (x.role.type === "pblock") x.role = { type: "rblock", side: 0 };
          if (x.role.type === "qbhand") x.role.done = true;
          continue;
        }
        if (how === "kick" && x.role?.type === "kblock") { x.role.live = true; continue; }
        if (x.role?.type === "returner") { x.role = { type: "escort" }; continue; }
        if (x.engaged && x.eng) continue;
        if (x === P.passer && how === "catch") { x.role = { type: "idle", walk: true }; continue; }
        x.role = { type: "escort" };
      } else {
        let delay = (how === "handoff" ? 0.09 + (100 - x.r("awr")) * 0.005 : 0.08 + (100 - x.r("awr")) * 0.004) * this.diff.react;
        if (x.role?.type === "fill" || x.role?.type === "rush") delay *= 0.3;
        const deep = x.role?.type === "zone" && x.role.zone && x.role.zone.startsWith("deep");
        x.role = { type: "pursue", react: P.t + delay + (deep && how === "handoff" ? 0.35 : 0), prev: x.role };
      }
    }
    this.eachHuman(() => {
      if (b.team === this.userTeam) {
        this.setControl(b);
        if (how === "catch" || how === "kick" || how === "int") b.autoRun = true;
      }
      else if (!this.controlled || this.controlled.team === b.team || (this.controlled.state === "down" && !this.staysPut(this.userTeam))) {
        let best = null, bd = 1e9;
        for (const x of this.teamBodies(this.userTeam)) {
          if (x.state === "down") continue;
          const d = dist(x.x, x.z, b.x, b.z);
          if (d < bd) { bd = d; best = x; }
        }
        if (best) this.setControl(best);
      }
    });
  },

  checkTackles(dt) {
    const B = this.ball;
    const c = B.holder;
    if (!c || B.st !== "held" || c.state === "down") return;
    const P = this.play;
    if (P.kind === "fg" && !P.blocked) return;
    if (c.state === "kneel") return;
    for (const d of this.teamBodies(this.other(c.team))) {
      if (d.state === "down" || d.tackleCd > 0 || d.state === "stumble") continue;
      const dd = dist(c.x, c.z, d.x, d.z);
      if (d.engaged) {
        // linemen reach out of a block for a runner going by
        const arm = d.pos === "DL" && P.kind === "scrimmage";
        if (dd < (arm ? 1.05 : 0.95) && this.rng() < dt * (arm ? 5 : 4)) this.tryTackle(d, c, arm ? 0.45 : 0.4);
        if (P.ended || B.holder !== c) return;
        continue;
      }
      let reach = 0.95;
      if (d.state === "dive") reach = d.hitStick ? 1.4 : 1.55;
      if (dd < reach) {
        this.tryTackle(d, c, 1);
        if (P.ended || B.holder !== c) return;
      }
    }
  },

  tryTackle(d, c, factor) {
    const P = this.play;
    const now = P.t;
    c.tackleLog = (c.tackleLog || []).filter((t) => now - t < 0.9);
    const gang = c.tackleLog.length;
    c.tackleLog.push(now);
    let p = 0.76 + (d.r("tak") - 70) * 0.009 - (c.r("agi") - 70) * 0.002 - (c.r("btk") - 70) * 0.006 - (c.r("str") - 70) * 0.002;
    const f = this.dir[c.team];
    // arm tackles from behind on a faster runner are weaker
    const behind = (d.z - c.z) * f < -0.3;
    if (behind && c.speed > d.speed + 1) p -= 0.08;
    if (c.state === "juke" && !behind) p -= 0.27 * (c.r("juk") / 90);
    if (c.state === "spin") p -= 0.25 * (c.r("juk") / 90);
    if (c.state === "stiff" && !behind) p -= 0.25 * ((c.r("str") + c.r("btk")) / 2 / Math.max(50, d.r("str")));
    if (c.ctrl && (c.state === "juke" || c.state === "spin" || c.state === "stiff")) p -= 0.06; // reward well-timed user moves
    if (d.state === "dive") p += 0.06;
    if (d.hitStick) p += 0.04;
    p += 0.15 * gang;
    if (c === P.passer && !P.thrown) p += 0.12 - (c.r("bsk") - 64) * 0.005; // break sack
    if (c.state === "dive") p += 0.3;
    // runs between the tackles: tacklers in the box wrap up more often
    if (P.kind === "scrimmage" && !P.completion && !P.interception && this.depthOfTeam(c.team, c.z) < 4) p += 0.06;
    if (this.userTeam >= 0) {
      if (this.isUser(c.team)) p -= this.diff.user * 0.012 + (this.diff.cpu > 0 ? 0 : 0.02);
      else p -= this.diff.cpu * 0.01;
    }
    if (c.has("goalback") && this.yfog(c.team, c.z) >= 90) p -= 0.12;
    p = clamp(p * factor, 0.06, 0.97);
    // zone abilities: one tackler a play is beaten outright, unless he's an Enforcer in the zone
    const sure = d.zone("enforcer");
    const dodging = c.state === "juke" || c.state === "spin";
    const beats = c.state !== "dive" && !c.xfUsed && (c.zone("freight") || (c.zone("ankles") && dodging) || (c.zone("yac") && P.completion?.receiver === c));
    if (beats) { c.xfUsed = true; if (!sure) p = Math.min(p, 0.1); }
    else if (sure && factor === 1) p = Math.max(p, 0.94);
    if (this.rng() < p) {
      const loose = (sure ? 0.03 : 0) + (d.has("strip") ? 0.02 : 0);
      const fumP = (c.has("grip") ? 0.25 : 1) * (loose + 0.01 + Math.max(0, 75 - c.r("car")) * 0.0013 + (d.hitStick ? 0.08 : 0) + (c === P.passer && !P.thrown ? 0.035 : 0) - (c.state === "dive" ? 0.008 : 0));
      if (this.rng() < fumP && c.state !== "kneel") {
        d.state = "down"; d.stT = 1.2;
        this.ps(d.rp).tkl++;
        this.emit({ t: "hit", power: d.hitStick ? 1 : 0.7 });
        this.fumble(c, d);
        return;
      }
      this.carrierDown(c, d, "tackle");
    } else {
      d.tackleCd = 0.9;
      if (factor === 1) (P.missed ||= new Set()).add(d);
      if (d.state === "dive") { d.state = "down"; d.stT = 1.0; }
      else { d.state = "stumble"; d.stT = 0.55; }
      c.vx *= 0.78; c.vz *= 0.78;
      this.emit({ t: "broken" });
      if (c.state === "juke" || c.state === "spin" || c.state === "stiff") this.emit({ t: "crowd", level: 0.6 });
    }
    d.hitStick = false;
  },

  // Which way a tackled runner goes down: his momentum plus the hit. Driven back by a
  // head-on hit he lands on his back; otherwise he falls forward, and the tackler lands on him.
  fallFromHit(c, d) {
    let px = c.vx, pz = c.vz;
    if (d) {
      const dx = c.x - d.x, dz = c.z - d.z, dl = Math.hypot(dx, dz) || 1;
      const hit = Math.max(2.5, d.speed) * 0.8;
      px += dx / dl * hit; pz += dz / dl * hit;
    }
    const pl = Math.hypot(px, pz);
    if (pl > 0.3) {
      const along = Math.sin(c.face) * px + Math.cos(c.face) * pz;
      if (along >= 0) { c.face = Math.atan2(px, pz); c.fall = 1; }
      else { c.face = Math.atan2(-px, -pz); c.fall = -1; }
    } else c.fall = 1;
    // both slide a little with the hit instead of stopping dead
    const slide = Math.min(pl, 7) * 0.55;
    c.vx = pl > 0.3 ? px / pl * slide : 0; c.vz = pl > 0.3 ? pz / pl * slide : 0;
    if (d) {
      d.face = Math.atan2(c.x - d.x, c.z - d.z);
      d.fall = 1;
      d.vx = c.vx * 0.9 + Math.sin(d.face) * 1.2; d.vz = c.vz * 0.9 + Math.cos(d.face) * 1.2;
    }
  },

  carrierDown(c, d, how) {
    const P = this.play;
    if (P.ended) return;
    const f = this.dir[c.team];
    let z = c.z;
    const fwd = (c.vz * f);
    if (how === "tackle" && fwd > 0) z += f * clamp(0.25 + fwd * 0.07 + (c.r("str") - (d ? d.r("str") : 70)) * 0.015, 0, 1.3);
    if (how === "dive") z += f * 0.6;
    if (how === "slide") z -= f * 0.3;
    c.state = "down"; c.stT = 2.2;
    if (d) { d.state = "down"; d.stT = 1.8; d.downOn = c.idx; }
    this.fallFromHit(c, d);
    const yf = this.yfog(c.team, z);
    if (d) {
      this.ps(d.rp).tkl++;
      P.lastTackler = d;
      if (c === P.passer && !P.thrown && P.kind === "scrimmage" && this.depthOfTeam(c.team, z) < 0 && !P.handoff) {
        P.sack = true;
        if (!P.rusher) P.rusher = c;
        this.ps(d.rp).sacks++;
        this.teams[d.team].stats.sacksBy = (this.teams[d.team].stats.sacksBy || 0) + 1;
        this.banner("SACKED!", shortName(d.rp), "turnover", 1.4);
      }
      this.emit({ t: "hit", power: d.hitStick ? 1 : clamp(c.speed / 8, 0.3, 0.9) });
      // injuries (rare)
      this.maybeInjure(c);
      this.maybeInjure(d);
    }
    if (yf >= 100) { this.endPlay({ kind: "td", team: c.team, z, x: c.x, text: this.describe("td", c) }); return; }
    if (yf <= 0) {
      const kind = P.gainedInEndzone && !c.leftField ? "touchback" : "safety";
      this.endPlay({ kind, team: c.team, z, x: c.x, text: kind === "safety" ? `${shortName(c.rp)} tackled in the end zone. Safety!` : "Touchback." });
      return;
    }
    // facemask (rare)
    if (d && P.kind === "scrimmage" && this.rng() < 0.006 && !P.penalties.some((p) => !p.pre)) {
      P.penalties.push({ type: "facemask", team: d.team, yards: 15, text: "Face Mask", num: d.num, autoFirst: d.team !== P.off });
    }
    const kind = how === "slide" && P.kind === "scrimmage" && P.offPlay?.type === "kneel" ? "kneel" : "tackle";
    this.endPlay({ kind, team: c.team, z, x: c.x, text: this.describe(kind, c, z) });
  },

  depthOfTeam(team, z) { return (z - this.play.losZ) * this.dir[team]; },

  maybeInjure(b) {
    if (!b?.rp || this.rng() > 0.0035) return;
    if (this.injured.has(b.rp.id)) return;
    this.injured.add(b.rp.id);
    this.rebuildDepth(b.team);
    this.emit({ t: "injury", team: b.team, name: shortName(b.rp), pos: b.rp.pos });
  },

  checkCarrier() {
    const B = this.ball;
    const c = B.holder;
    const P = this.play;
    if (!c || B.st !== "held") return;
    const f = this.dir[c.team];
    const yfNow = this.yfog(c.team, c.z);
    if (yfNow > 0.5) c.leftField = true;
    // the passer crossing the line can no longer throw
    if (c === P.passer && P.kind === "scrimmage" && !P.thrown && !P.crossedLOS && this.depthOfTeam(c.team, c.z) > 0.2) {
      P.crossedLOS = true;
      if (!P.rusher) P.rusher = c;
      this.onNewCarrier(c, "scramble");
      c.role = c.ctrl ? { type: "carrier" } : { type: "carrier" };
    }
    // touchdown: ball breaks the plane
    if (this.yfog(c.team, c.z + f * 0.35) >= 100 && Math.abs(c.x) <= HALF_W && Math.abs(c.z) <= END) {
      this.endPlay({ kind: "td", team: c.team, z: c.z, x: c.x, text: this.describe("td", c) });
      // no celebrating a touchdown a flag took away
      if (this.play.tdScored) { c.state = "celebrate"; c.stT = 3; c.cele = this.celebrationOf(c); }
      return;
    }
    // out of bounds
    if (Math.abs(c.x) > HALF_W || Math.abs(c.z) > END) {
      const z = clamp(c.z, -END, END);
      const yf = this.yfog(c.team, z);
      if (yf <= 0) {
        const kind = P.gainedInEndzone && !c.leftField ? "touchback" : "safety";
        this.endPlay({ kind, team: c.team, z, x: c.x });
        return;
      }
      this.endPlay({ kind: "oob", team: c.team, z, x: c.x, text: this.describe("oob", c, z) });
      return;
    }
    // QB kneel / spike
    if (c.role?.type === "kneel" && P.t > 0.5) { c.state = "kneel"; this.endPlay({ kind: "kneel", team: c.team, z: c.z - f * 1, x: c.x }); return; }
  },

  describe(kind, c, z) {
    const P = this.play;
    const name = shortName(c.rp);
    const start = P.losZ;
    const yds = Math.round(this.gain(c.team, start, z ?? c.z));
    if (P.kind === "kickoff" || P.kind === "punt") {
      return kind === "td" ? `${name} takes it all the way for a touchdown!` : `${name} returns it to the ${this.yardLineText(c.team, this.yfog(c.team, z ?? c.z))}.`;
    }
    if (P.interception) return kind === "td" ? `PICK SIX! ${name} returns the interception for a touchdown!` : `Intercepted by ${name}!`;
    if (P.fumbleRecoverer && P.fumbleRecoverer.team !== P.off) return kind === "td" ? `${name} scoops and scores!` : `Fumble recovered by ${name}.`;
    if (P.sack) return `${shortName(P.passer.rp)} sacked by ${P.lastTackler ? shortName(P.lastTackler.rp) : "the defense"} for ${yds} yards.`;
    if (P.completion) {
      const qb = shortName(P.passer.rp);
      if (kind === "td") return `${qb} finds ${name} — TOUCHDOWN! (${Math.round(this.gain(c.team, start, this.zOf(c.team, 100)))} yds)`;
      return `${qb} pass complete to ${name} for ${yds} yard${Math.abs(yds) === 1 ? "" : "s"}.`;
    }
    if (kind === "td") return `${name} runs it in for a TOUCHDOWN! (${Math.round(this.gain(c.team, start, this.zOf(c.team, 100)))} yds)`;
    if (kind === "kneel") return `${name} takes a knee.`;
    return `${name} ${kind === "oob" ? "runs out of bounds after" : "rushes for"} ${yds} yard${Math.abs(yds) === 1 ? "" : "s"}.`;
  },
};
