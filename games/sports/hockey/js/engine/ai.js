// How computer players think: carrying, passing, shooting, forechecking, covering and goaltending.
// Positions are worked out as u (toward the goal the team attacks) and w (its left), so both ends work the same.
import { clamp, dist, turnToward } from "../../../football/js/engine/util.js";
import { RINK, NHL, SCALE } from "./data.js";

const { L, W, GOAL, BLUE, NET_W } = RINK;
// The nets and shots stay the same size on a bigger sheet, so in front of the net attackers set up this much closer.
const NEAR = 1.2 / SCALE;

export function thinkSkater(M, b, dt) {
  const o = M.owner();
  if (o === b) return carry(M, b, dt);
  b.wind = -1;
  if (M.puck.owner < 0) {
    if (M.puck.pass?.to === b.i) return receive(M, b, dt);
    return loosePuck(M, b, dt);
  }
  if (o.side === b.side) return support(M, b, o, dt);
  return defend(M, b, o, dt);
}

// ---------------------------------------------------------------- with the puck
function shotQuality(M, b) {
  const A = M.att(b.side), d = dist(b.x, b.z, 0, A * GOAL), ahead = GOAL - b.z * A;
  if (ahead < 1.2) return 0;
  const ang = Math.atan2(Math.abs(b.x), ahead);
  let q = Math.exp(-Math.max(0, d - 3.6) / (11 / NEAR)) * clamp(1.25 - ang * 0.75, 0.1, 1);
  const lane = M.laneOpen(b, 0, A * GOAL, b.side);
  q *= 0.5 + 0.5 * lane;
  const g = M.goalie(1 - b.side);
  if (M.emptyNet(1 - b.side) || !M.atNet(g, 5)) q = lane > 0.3 ? 1.5 : 0.2;
  else q += clamp(Math.abs(g.x - (b.x * 0.25)) - 0.6, 0, 1) * 0.5; // he's still coming across
  return q;
}

function aimSpot(M, b) {
  const g = M.goalie(1 - b.side), A = M.att(b.side);
  const k = Math.abs(b.z - A * GOAL) / (Math.abs(b.z - g.z) || 1);
  const seen = b.x + (g.x - b.x) * k;
  let ax = seen > 0.05 ? -0.86 : seen < -0.05 ? 0.86 : M.rng() < 0.5 ? 0.86 : -0.86;
  if (M.rng() < 0.28) ax = -ax * 0.7;
  const r = M.rng();
  return { ax, ay: r < 0.42 ? 0.08 : r < 0.6 ? 0.4 : 0.84 };
}

// pow: how long he winds up, in 0.8 seconds.
function windUp(b, slap, pow) { b.wind = 0; b.slap = slap; b.swing = 0; Object.assign(b.ai, { pow, turn: 0, quick: false }); }
function carry(M, b, dt) {
  const D = M.diff(b.side), A = M.att(b.side), u = b.z * A, ai = b.ai, T = M.teams[b.side];
  if (b.wind >= 0) {              // winding up
    // He turns to the net before he swings: the puck goes where he's facing.
    const look = M.shotLook(b), off = Math.abs(Math.atan2(Math.sin(look - b.face), Math.cos(look - b.face))), hold = (ai.pow || 0.3) - 0.17;
    if (b.wind < hold || off < 0.2 || (ai.turn = (ai.turn || 0) + dt) > 0.45) b.wind += dt / 0.8;
    b.swing = clamp((b.wind - (ai.pow || 0.3)) / 0.16 + 1, 0, 1);       // coming down on the puck
    M.skate(b, 0, A * 0.4, false, dt, look);
    if (b.wind >= (ai.pow || 0.3)) M.shoot(b, { power: ai.quick ? 0.6 : b.slap ? Math.min(1, b.wind) : ai.wrist, oneTimer: !!ai.quick, ...aimSpot(M, b) });
    return;
  }
  ai.t -= dt;
  if (ai.t <= 0) {
    ai.t = D.think * (0.8 + M.rng() * 0.5);
    const pr = M.pressure(b), held = M.time - (ai.got || 0);
    // a one-timer or a chance too good to pass up
    if (u > BLUE - 2 || M.emptyNet(1 - b.side) && u > -4) {
      if (M.cfg.easy) {      // the tutorial: he just carries it, unless you're in net to face his shot
        if (M.tend[1 - b.side] && dist(b.x, b.z, 0, A * GOAL) < 13) return M.shoot(b, { power: 0.15, ...aimSpot(M, b) });
        return steer(M, b, A, u), M.skate(b, ai.mx, ai.mz, false, dt);
      }
      const q = shotQuality(M, b), d = dist(b.x, b.z, 0, A * GOAL);
      // from far out he'd rather take it to the net: the more open ice in front of him and the less he's hurried, the pickier he is
      const far = clamp((d - 7) / 9, 0, 1), room = M.laneOpen(b, b.x + (-b.x) * 0.5, b.z + (A * GOAL - b.z) * 0.6, b.side);
      const want = 0.35 - T.style.shoot * 0.1 - Math.min(0.2, held * 0.035 * (1 - far)) + (M.onPP(b.side) ? 0.05 : 0) + far * (0.34 + room * 0.3 - pr * 0.12);
      const quick = held < 0.3 && d < 16 / NEAR;
      if (q > want && M.rng() < (quick ? 0.85 : 0.6)) {
        if (quick && q > 0.3) { windUp(b, true, 0.2); ai.quick = true; return; }
        if (d > 12 && pr < 0.4) { windUp(b, true, 0.5 + M.rng() * 0.4); return; }
        windUp(b, false, 0.18); ai.wrist = 0.12 + M.rng() * 0.28;      // a quick wrist shot: the puck drawn back and swept forward
        return;
      }
      // point shots through traffic
      if (b.k > 2 && b.k < 5 && u > BLUE && d < 27 / NEAR && held > 1.2 && M.laneOpen(b, 0, A * GOAL, b.side) > 0.6 && M.rng() < 0.045) { windUp(b, true, 0.7); return; }
    }
    if (M.time - (ai.call || -9) < 1.2) {     // the pro wants it
      const pro = M.bodies[M.ctrl[b.side]];
      if (pro && pro !== b && pro.on) { const t = M.leadPass(b, pro); if (M.laneOpen(b, t.x, t.z, b.side) > 0.25) return M.pass(b, { b: pro, ...t }); }
    }
    // The other team is lined up at their blue line, or he's tired or hurried: dump it in from past center (or it's icing) and chase it.
    if (M.phase === "live" && u > 0.8 && u < BLUE + 1 && held > 0.35 && !M.onPP(b.side) && !M.isOT) {
      const wall = M.skaters(1 - b.side).filter((o) => o.down <= 0 && o.z * A > u && o.z * A < u + 13 && Math.abs(o.x - b.x) < 9).length, tired = M.energy[b.p.id] < 0.3;
      const c = (wall >= 2 ? 0.05 : 0) + (wall >= 3 ? 0.04 : 0) + (pr > 0.45 ? 0.1 : 0) + (tired ? 0.15 : 0);
      // best with somebody already flying in after it
      const chaser = M.skaters(b.side).some((q) => q !== b && !q.change && q.vz * A > 3.5 && q.z * A > u - 6 && q.z * A < BLUE);
      if (M.rng() < c * (chaser ? 2.2 : 0.55)) return dumpIn(M, b, A, u);
    }
    // passing
    let best = null, bs = 0, how;
    const here = value(M, b, b.x, b.z);
    for (const m of M.skaters(b.side)) {
      if (m === b || m.down > 0 || m.change) continue;
      const mu = m.z * A;
      if (M.cfg.rules.offside && u < BLUE && mu > BLUE - 0.2) continue;
      const t = M.leadPass(b, m), d = dist(b.x, b.z, t.x, t.z);
      if (d < 3 || d > 37 / NEAR) continue;
      if (M.cfg.rules.offside && u < BLUE && u > -BLUE && t.z * A > BLUE + 1 && M.skaters(b.side).some((q) => q !== m && q.z * A > BLUE + 0.3)) continue;
      const lane = M.laneOpen(b, t.x, t.z, b.side);
      // somebody's stick is in the way: over it with a saucer pass
      const over = lane < 0.3 && d > 5 && d < 17 && pr < 0.6 && b.p.r.pas > 74;
      if (lane < 0.22 && !over) continue;
      let s = (value(M, m, t.x, t.z) - here) * 1.15 + (over ? 0.2 : lane) * 0.3 + pr * 0.42 - 0.42 - d * 0.006 - M.pressure(m) * 0.35;
      if (u < -BLUE && mu < u - 1) s -= 0.3;                    // not back toward our own net
      if (u < -17 && Math.abs(t.x) < 6 && t.z * A < -17) s -= 0.5; // or through the slot
      if (ai.from === m.i && held < 1) s -= 0.2;
      if (s > bs) { bs = s; best = { b: m, ...t }; how = { saucer: over, hard: !over && d > 13 && lane < 0.75 ? 0.6 : 0 }; }
    }
    if (best && held > 0.25 && M.rng() < 0.25 + bs * 1.6 + pr * 0.25) { best.b.ai.from = b.i; return M.pass(b, best, 0, 0, how); }
    // under heavy pressure: chip it out, or in
    if (pr > 0.72 && held > 0.6 && M.phase === "live") {
      const sx = Math.sign(b.x || 1);
      if (u < -BLUE && M.rng() < 0.2) return M.dump(b, sx * W, A * (M.onPP(1 - b.side) ? GOAL : BLUE), M.onPP(1 - b.side) ? 30 : 17);
    }
    if (pr > 0.55 && b.dekeCd <= 0 && M.rng() < 0.05 + D.poke * 0.09 + (b.p.r.hnd - 70) * 0.006) M.deke(b, M.openSide(b));
    steer(M, b, A, u);
  }
  // wait for the wings to get onside rather than skating in alone past them
  let sprint = ai.fast;
  if (M.energy[b.p.id] < 0.15) sprint = false;
  M.skate(b, ai.mx || 0, ai.mz || 0, sprint, dt);
}

// Into a corner, away from the goalie: across the ice, chipped up his own side, or hard around the boards.
function dumpIn(M, b, A, u) {
  const side = Math.sign(b.x || 1), r = M.rng(), far = r < 0.5 ? -side : side;
  if (r > 0.85) return M.dump(b, side * W, A * (GOAL - 12), 24);
  const x = far * (W - 2.5), z = A * (GOAL - 2), d = dist(b.x, b.z, x, z);
  M.dump(b, x, z, clamp(4.5 + d * 0.25, 10, 15), 4.8);        // over the sticks, and slow enough to stay in the corner
}

// How good a place is to have the puck.
function value(M, b, x, z) {
  const A = M.att(b.side), u = z * A, d = dist(x, z, 0, A * GOAL);
  let v = (u + GOAL) / (2 * GOAL) * 0.75;
  if (u > BLUE && u < GOAL) v += Math.exp(-d / 8) * 0.9 * clamp(1.2 - Math.abs(x) / (GOAL - u + 3) * 0.5, 0.3, 1);
  return v;
}

// Tries a fan of directions and takes the one that goes somewhere good without skating into anyone.
function steer(M, b, A, u) {
  const ai = b.ai;
  let tx, tz;
  if (u > GOAL - 1.5) { tx = b.x; tz = A * (GOAL - 9); if (Math.abs(b.x) < 4) tx = Math.sign(b.x || 1) * 6; }
  else if (u > BLUE + 1) {
    const cut = Math.abs(b.x) > 5 || u < GOAL - 11;
    tx = cut ? b.x * 0.25 : -b.x; tz = A * (GOAL - 4);
    if (b.k > 2 && b.k < 5 && M.pressure(b) > 0.2) { tz = A * (BLUE + 2.5); tx = b.x + Math.sign(b.x || 1) * -5; }
  } else {
    const lane = ai.lane ?? (ai.lane = (Math.abs(b.x) > 4 ? Math.sign(b.x) : M.rng() < 0.5 ? 1 : -1) * (6 + M.rng() * 6));
    tx = lane; tz = A * (u < -GOAL + 2 ? -GOAL + 3 : u + 14);
    if (u < -GOAL + 1 && Math.abs(b.x) < 3) tx = Math.sign(b.x || 1) * 7;
  }
  const want = Math.atan2(tx - b.x, tz - b.z);
  let bx = 0, bz = 0, bs = -1e9;
  const foes = M.skaters(1 - b.side).filter((o) => o.down <= 0);
  for (let i = -4; i <= 4; i++) {
    const a = want + i * 0.36, x = Math.sin(a), z = Math.cos(a);
    let s = -Math.abs(i) * 0.34;
    for (const t of [0.35, 0.8]) {
      const px = b.x + x * 7 * t + b.vx * 0.12, pz = b.z + z * 7 * t + b.vz * 0.12;
      if (Math.abs(px) > W - 1) s -= 1;
      if (Math.abs(pz) > L - 1.2) s -= 1.2;
      if (Math.abs(px) < NET_W + 0.6 && Math.abs(pz) > GOAL - 1.2 && Math.abs(pz) < GOAL + 2) s -= 2.5;
      for (const o of foes) { const d = dist(px, pz, o.x + o.vx * t * 0.8, o.z + o.vz * t * 0.8); if (d < 2.8) s -= (2.8 - d) * 0.95; }
    }
    if (s > bs) { bs = s; bx = x; bz = z; }
  }
  // hold up at the blue line while teammates are still offside
  if (M.cfg.rules.offside && u > BLUE - 2.5 && u < BLUE + 0.4 && M.skaters(b.side).some((q) => q !== b && !q.change && q.z * A > BLUE + 0.3)) { bz = -A * 0.25; bx = Math.sign(b.x || 1) * 0.6; }
  ai.mx = bx; ai.mz = bz;
  ai.fast = u < BLUE || bs < -0.8;
}

export function receive(M, b, dt) {
  const p = M.puck, sp = Math.hypot(p.vx, p.vz) || 1;
  // meet it where it's going
  const ux = p.vx / sp, uz = p.vz / sp;
  const along = Math.max(0, (b.x - p.x) * ux + (b.z - p.z) * uz);
  const x = p.x + ux * along, z = p.z + uz * along, off = dist(b.x, b.z, x, z), look = b.ot ? M.shotLook(b) : Math.atan2(p.x - b.x, p.z - b.z), face = b.ot ? look : null;      // waiting to shoot it first touch, he faces the net
  if (sp < 9 || along < 0.5) return M.skateTo(b, p.x + p.vx * 0.25, p.z + p.vz * 0.25, true, dt, 0.1, face);
  if (off > 0.5) return M.skateTo(b, x, z, true, dt, 0.1, face);
  const v = Math.hypot(b.vx, b.vz) || 1, k = v > 2 ? 0.7 : 0;
  // keep his feet moving, with his body open to the puck
  M.skate(b, b.vx / v * k, b.vz / v * k, false, dt, v > 5 ? face : look);
}

// ---------------------------------------------------------------- nobody has it
function meet(M, b, v = M.topSpeed(b)) {
  const p = M.puck;
  let x = p.x, z = p.z;
  for (let t = 0; t < 2.4; t += 0.15) {
    const k = (1 - Math.exp(-0.25 * t)) / 0.25;
    const q = { x: p.x + p.vx * k, z: p.z + p.vz * k };
    q.x = clamp(q.x, -W + 0.6, W - 0.6); q.z = clamp(q.z, -L + 0.6, L - 0.6);
    x = q.x; z = q.z;
    if (dist(b.x + b.vx * 0.2, b.z + b.vz * 0.2, x, z) < v * t + 0.7) return { x, z, t };
  }
  return { x, z, t: 2.4 + dist(b.x, b.z, x, z) / v };
}
function loosePuck(M, b, dt) {
  const p = M.puck, A = M.att(b.side);
  if (M.off[b.side] || offsideNow(M, b, A)) return M.skateTo(b, b.x * 0.9, A * (BLUE - 1.5), true, dt);
  // a dump-in went over his head: he has to turn around first
  if (p.side !== b.side && M.time - (p.dump ?? -9) < 0.75 && p.z * A < -BLUE + 14 && b.z * A < 6) return M.skate(b, 0, -A * 0.35, false, dt);
  // goalie is about to cover it: stay out
  const mine = M.skaters(b.side).filter((q) => q.down <= 0 && !q.change);
  const rank = mine.map((q) => [q, meet(M, q)]).sort((a, c) => a[1].t - c[1].t);
  const i = rank.findIndex((r) => r[0] === b);
  const human = M.human[b.side] ? M.ctrl[b.side] : -1;
  if (i === 0 || (i === 1 && (rank[0][0].i === human || rank[1][1].t < rank[0][1].t + 0.25 || (p.side === b.side && p.z * A > BLUE)))) {      // two men chase a dump-in
    const m = rank[i][1];
    return M.skateTo(b, m.x, m.z, true, dt, 0.1);
  }
  // everyone else: attack if we had it, cover if they did
  const s = spot(M, b, A, p.x, p.z, p.side === b.side);
  M.skateTo(b, s.x, s.z, dist(b.x, b.z, s.x, s.z) > 6, dt, 0.6);
}
const offsideNow = (M, b, A) => M.cfg.rules.offside && M.puck.z * A < BLUE && b.z * A > BLUE - 0.2;

// Rough places to be, by position and where the puck is. Worked out on a true-size rink, then scaled up to ours.
function spot(M, b, A, px, pz, attack) {
  const { GOAL, BLUE } = NHL, pu = pz * A / SCALE, pw = px * A / SCALE, k = b.k, left = k === 1 || k === 3 ? 1 : -1;
  const sway = Math.sin(M.time * 0.9 + b.i * 1.7);
  let u, w;
  const s = Math.sign(pw || 1);
  if (attack) {
    if (pu < -BLUE) {
      if (k === 0) { u = Math.max(pu + 7, -19); w = pw * 0.25 + sway * 2; }
      else if (k < 3) { const near = left === s; u = near ? Math.min(-9, pu + 9) : -8; w = left * (near ? 11.6 : 8); }
      else if (k < 5) { u = -GOAL + 3.5; w = left * 6; } else { u = -4; w = 0; }
    } else if (pu < BLUE) {
      if (k === 0) { u = pu + 1; w = -pw * 0.35; }
      else if (k < 3) { u = Math.min(BLUE - 0.9, pu + 8); w = left * 10; }
      else { u = Math.min(pu - 6, 0); w = left * 5; }
      if (k === 5) { u = pu + 3; w = -s * 4; }
    } else {
      if (k > 2 && k < 5) { u = BLUE + 1.8 + (left === s ? 0.5 : 0); w = left * 5.5 + pw * 0.18; }
      else {
        const f = M.skaters(b.side).filter((q) => (q.k < 3 || q.k === 5) && q.i !== M.puck.owner).sort((a, c) => a.i - c.i), n = f.indexOf(b);
        const net = (Math.floor(M.time / 5) + b.side) % Math.max(1, f.length);
        if (n === net) { u = GOAL - (2.4 - sway * 0.4) * NEAR; w = (-s * 0.9 + sway * 0.6) * NEAR; }
        else if ((n + 1) % f.length === net) { u = GOAL - (8.5 - sway * 1.6) * NEAR; w = (-s * 2.5 + sway * 2.4) * NEAR; }
        else { u = GOAL - (4.5 - sway * 1.5) * NEAR; w = -s * 7.5 * NEAR; }
      }
    }
  } else {
    // between the puck and our net
    if (pu > BLUE) {            // forecheck
      if (k === 0) { u = pu - 7; w = pw * 0.5; }
      else if (k < 3) { u = left === s ? pu - 3 : 6; w = left === s ? pw * 0.9 : left * 6; }
      else { u = Math.min(BLUE + 1, pu - 12); w = left * 5 + pw * 0.15; }
    } else if (pu > -BLUE) {
      if (k === 0) { u = pu - 4; w = pw * 0.6; }
      else if (k < 3) { u = pu - 3; w = left * 7.5; }
      else { u = Math.max(-GOAL + 5, pu - 7); w = left * 3.6 + pw * 0.25; }
    } else {
      if (k === 0) { u = Math.max(-GOAL + 5, pu - 1); w = pw * 0.4; }
      else if (k < 3) { u = -GOAL + 12.5; w = left * 6 + pw * 0.15; }
      else { const strong = left === s; u = strong ? Math.max(-GOAL + 2, Math.min(pu, -GOAL + 6)) : -GOAL + 2.2; w = strong ? pw * 0.55 : -s * 0.9; }
    }
    if (k === 5) { u = pu - 3; w = pw * 0.4; }
  }
  return { x: clamp(w * A * SCALE, -W + 1.2, W - 1.2), z: clamp(u * A * SCALE, -L + 1.2, L - 1.2) };
}

// ---------------------------------------------------------------- a teammate has it
function support(M, b, o, dt) {
  const A = M.att(b.side);
  const s = spot(M, b, A, M.puck.x, M.puck.z, true);
  if (M.cfg.rules.offside && M.puck.z * A < BLUE && s.z * A > BLUE - 0.8) s.z = A * (BLUE - 0.8);
  if (offsideNow(M, b, A)) return M.skateTo(b, b.x, A * (BLUE - 1.4), true, dt);
  // drift away from whoever is covering him
  for (const f of M.skaters(1 - b.side)) { const d = dist(f.x, f.z, s.x, s.z); if (d < 2.6) { s.x += (s.x - f.x) / (d || 1) * (2.6 - d) * 0.8; s.z += (s.z - f.z) / (d || 1) * (2.6 - d) * 0.5; } }
  s.x = clamp(s.x, -W + 1.2, W - 1.2);
  if (M.cfg.rules.offside && M.puck.z * A < BLUE && s.z * A > BLUE - 0.6) s.z = A * (BLUE - 0.6);
  const d = dist(b.x, b.z, s.x, s.z);
  M.skateTo(b, s.x, s.z, d > 4 && M.energy[b.p.id] > 0.2, dt, 0.7, d < 2.5 ? Math.atan2(M.puck.x - b.x, M.puck.z - b.z) : null);
}

// ---------------------------------------------------------------- they have it
function defend(M, b, o, dt) {
  const A = M.att(b.side), D = M.diff(b.side), T = M.teams[b.side], ou = o.z * A;
  if (offsideNow(M, b, A) && !M.off[b.side] && ou < BLUE && b.k > 2) { /* a defenseman caught up ice still has to get back */ }
  if (M.isG(o) && !o.play) { const s = spot(M, b, A, o.x, o.z, false); return M.skateTo(b, s.x, s.z, false, dt, 0.8); }
  const mine = M.skaters(b.side).filter((q) => q.down <= 0 && !q.change);
  const net = { x: 0, z: -A * GOAL };
  const cost = (q) => {
    const behind = (q.z - o.z) * A > 0 ? 3.5 : 0; // he's already been passed
    return dist(q.x, q.z, o.x + o.vx * 0.3, o.z + o.vz * 0.3) + behind + (ou > BLUE && q.k > 2 && q.k < 5 ? 5 : 0);
  };
  const rank = [...mine].sort((a, c) => cost(a) - cost(c));
  const human = M.human[b.side] ? M.ctrl[b.side] : -1;
  const i = rank.indexOf(b);
  const second = i === 1 && (rank[0].i === human || ou > BLUE && T.style.fore > 0.55 && cost(b) < 8);
  // in the defense lesson, teammates cover and leave the puck carrier to you
  if ((i === 0 || second) && !(M.only && M.human[b.side])) return pressurePuck(M, b, o, D, T, dt, net, A);
  // cover: the most dangerous free men first
  let s = spot(M, b, A, o.x, o.z, false);
  if (ou < 2) {
    const free = rank.filter((q) => q !== rank[0] && q.i !== human && !(second && q === b));
    const foes = M.skaters(o.side).filter((f) => f !== o).sort((f, g) => dist(f.x, f.z, 0, net.z) - dist(g.x, g.z, 0, net.z));
    const taken = new Set();
    for (const f of foes) {
      let best = null, bd = 13;
      for (const q of free) { if (taken.has(q)) continue; const d = dist(q.x, q.z, f.x, f.z) + (q.k < 3 && dist(f.x, f.z, 0, net.z) < 8 ? 2 : 0); if (d < bd) { bd = d; best = q; } }
      if (!best) continue;
      taken.add(best);
      if (best === b) {
        const nd = dist(f.x, f.z, 0, net.z) || 1, tight = nd < 12 ? 1.1 : 3.4;
        const pd = dist(f.x, f.z, o.x, o.z) || 1;
        s = { x: f.x + f.vx * 0.2 + (net.x - f.x) / nd * tight + (o.x - f.x) / pd * tight * 0.5, z: f.z + f.vz * 0.2 + (net.z - f.z) / nd * tight + (o.z - f.z) / pd * tight * 0.5 };
      }
    }
  }
  const d = dist(b.x, b.z, s.x, s.z);
  M.skateTo(b, clamp(s.x, -W + 1, W - 1), clamp(s.z, -L + 1, L - 1), d > 3.5, dt, 0.5, d < 3 ? Math.atan2(M.puck.x - b.x, M.puck.z - b.z) : null);
}

function pressurePuck(M, b, o, D, T, dt, net, A) {
  const p = M.puck, d = dist(b.x, b.z, o.x, o.z), dp = dist(b.x, b.z, p.x, p.z), ai = b.ai;
  const nd = dist(o.x, o.z, net.x, net.z) || 1;
  // take away the lane to the net, closing as he gets near
  const gap = b.k > 2 && b.k < 5 && nd > 15 && d > 3 ? 3 : d > 5 ? 1.6 : 0.3;
  const lead = clamp(d / 10, 0.05, 0.55);
  const tx = o.x + o.vx * lead + (net.x - o.x) / nd * gap, tz = o.z + o.vz * lead + (net.z - o.z) / nd * gap;
  M.skateTo(b, tx, tz, d > 1.8, dt, 0.05, d < 3.4 ? Math.atan2(p.x - b.x, p.z - b.z) : null);
  ai.t -= dt;
  if (ai.t > 0) return;
  ai.t = 0.14 + M.rng() * 0.12;
  const r = M.rng();
  const behind = (o.x - b.x) * Math.sin(o.face) + (o.z - b.z) * Math.cos(o.face) > 0.6;
  if (M.isG(o)) { if (dp < 1.75 && r < 0.4 * D.poke) M.poke(b); return; }     // nobody hits a goalie
  if (o.wind > 0.25 && d < 5 && nd > 8 && M.rng() < 0.2) return M.block(b);
  if (d < 2.3 && !behind && r < 0.14 + T.style.hit * 0.24 + (b.p.r.chk - 70) * 0.003) return M.check(b);
  if (dp < 1.75 && r < (behind ? 0.32 : 0.4) * D.poke) return M.poke(b);
}

// ---------------------------------------------------------------- changes on the fly, pulling the goalie
export function chooseChanges(M, side) {
  const p = M.puck, A = M.att(side), o = M.owner(), u = p.z * A;
  if (!M.human[side] || M.cfg.pro?.side === side) {
    const down = M.score[1 - side] - M.score[side];
    if (!M.wantsOut(side) && M.period === 3 && down > 0 && down < 3 && M.clock < 40 + down * 35 + 5 * M.rate && o?.side === side && u > 0) M.pull(side, true);
    else if (M.wantsOut(side) && down <= 0) M.pull(side, false);
  }
  if (M.autoChange?.[side] === false) return;
  // only while it's safe: we have the puck out of our own end, or it's loose deep in theirs
  const ours = o ? o.side === side : p.side === side, human = M.human[side] && !M.cfg.pro;
  if (!ours || u < (o ? -4 : 5) || (o && u > BLUE + (human ? 8 : 2))) return;
  const team = M.team(side);
  if (team.some((b) => b.change && b.k < 5)) return;      // the goalie coming off doesn't hold up the lines
  // The player you're on changes too when he's away from the puck, and you go on with someone else. A pass on its way to him comes first.
  const free = (b) => b.on && M.puck.owner !== b.i && p.pass?.to !== b.i && (M.ctrl[side] !== b.i || M.cfg.pro || dist(b.x, b.z, p.x, p.z) > 5);
  const tired = (b, e) => M.energy[b.p.id] < e, line = 0.5 + (human ? 0.08 : 0);
  const send = (list, l, d) => { for (const b of list) if (free(b)) b.change = { line: l, pair: d }; M.emit("change", { side }); };
  const F = team.slice(0, 3).filter((b) => b.on), Ds = team.slice(3, 5).filter((b) => b.on);
  if (F.filter((b) => free(b) && tired(b, line)).length >= Math.min(2, F.length)) send(F, M.line[side] = (M.line[side] + 1) % 4, M.pair[side]);
  else if (Ds.some((b) => free(b) && tired(b, line)) && u > 0) send(Ds, M.line[side], M.pair[side] = (M.pair[side] + 1) % 3);
  // someone who had the puck when his line went off, still out there
  else if (human) { const b = F.find((b) => free(b) && tired(b, 0.4)); if (b) send([b], M.playerFor(side, b.k, M.line[side], M.pair[side], new Set(F.filter((q) => q !== b).map((q) => q.p.id))) === b.p ? M.line[side] + 1 : M.line[side], M.pair[side]); }
}

// ---------------------------------------------------------------- goalies
const SET = 0.1;      // how much a goalie still slides while a one-timer is on its way down
export function thinkGoalie(M, g, dt) {
  const p = M.puck, A = M.att(g.side), gs = -A, D = M.diff(g.side), r = g.p.r;
  g.wind = -1; g.fly = false;
  if (p.owner === g.i) return hold(M, g, dt, A);
  if (g.ai.go = M.phase === "live" && p.owner < 0 && fetch(M, g, dt, gs)) return;
  // where the puck is about to be, in front of his goal line
  const o = M.owner(), lead = 0.06;
  const px = p.x + p.vx * lead, pz = p.z + p.vz * lead, ahead = GOAL - pz * gs;
  let x, z;
  if (ahead < 0.3 && !M.atNet(g, 4.5)) return toSpot(M, g, Math.sign(px || 1) * 0.8, gs * (GOAL - 0.8), dt);
  if (ahead < 0.3) { x = clamp(px, -1, 1) * 0.82; z = gs * (GOAL - 0.5); } // behind the net: hug the post
  else {
    const d = Math.hypot(px, ahead);
    let out = clamp(0.7 + d * 0.075, 0.7, 2.1);
    if (M.phase === "shootout") out = clamp(0.8 + (d - 4) * 0.28, 0.7, 4.2);
    else if (o && o.side !== g.side && d < 20 && d > 5 && breakaway(M, o, A)) out = clamp(d * 0.2, 1, 3);
    if (!M.atNet(g, 4.5)) return toSpot(M, g, 0, gs * (GOAL - 1.2), dt);      // hurry back
    x = px / d * out; z = gs * (GOAL - Math.max(0.5, ahead / d * out));
  }
  // slides across on a cross-ice pass, but only so fast
  const dx = x - g.x, dz = z - g.z, d = Math.hypot(dx, dz);
  const v = Math.min(d / dt * 0.35, (3.6 + (r.agi - 70) * 0.045) * D.spd * (p.pass ? 0.92 : 1) * (o && o.side !== g.side && o.wind >= 0 && o.ai.quick ? SET : 1));      // he plants his feet for a one-timer
  const k = 1 - Math.exp(-dt * 11);
  g.vx += ((d > 0.02 ? dx / d * v : 0) - g.vx) * k; g.vz += ((d > 0.02 ? dz / d * v : 0) - g.vz) * k;
  g.x += g.vx * dt; g.z += g.vz * dt;
  M.outOfNet(g);
  g.face = turnToward(g.face, Math.atan2(p.x - g.x, (ahead < 0.3 ? -gs * 3 : p.z - g.z)), dt * 7);
  // pokes at a puck carried right in front of him
  if (o && o.side !== g.side && dist(p.x, p.z, g.x, g.z) < 1.5 && M.rng() < dt * 1.6) M.goaliePoke(g);
}
const breakaway = (M, o, A) => !M.skaters(1 - o.side).some((b) => (o.z - b.z) * A > 0.5 && Math.abs(b.x - o.x) < 7);

// Skates there, around the net if it's in the way.
export function toSpot(M, g, x, z, dt) {
  const s = g.z < 0 ? -1 : 1, behind = (q) => q * s > GOAL - 0.3;
  if (behind(z) !== behind(g.z) && Math.abs(g.x) < NET_W + 0.75 || (behind(z) !== behind(g.z) && Math.abs(x) < NET_W + 0.75 && Math.abs(Math.abs(g.z) - GOAL - 0.4) > 1.6)) {
    x = Math.sign(Math.abs(g.x) > 0.3 ? g.x : x || 1) * (NET_W + 0.95); z = behind(g.z) ? s * Math.max(GOAL + 1.5, Math.abs(g.z)) : s * (GOAL - 0.6);
    if (Math.abs(g.x) > NET_W + 0.5) z = s * (GOAL + 0.4);
  }
  const dx = x - g.x, dz = z - g.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, d / 0.7) / d;
  M.moveGoalie(g, dx * k, dz * k, 6.4, dt);
}
// A loose puck he can get to well before anyone on the other team, like a dump-in behind his net: he goes out for it.
function fetch(M, g, dt, gs) {
  const p = M.puck, sp = Math.hypot(p.vx, p.vz);
  if (p.z * gs < GOAL - 15 || (p.shot && sp > 9) || p.y > 0.8 || g.noTake > 0) return false;
  const m = meet(M, g, 5.6), was = g.ai.go;
  if (m.t > 2.4 || Math.abs(m.x) > 7.5 || m.z * gs < GOAL - 9 || !M.canPlay(g.side, m.x, m.z) || (M.atNet({ x: m.x, z: m.z }) && !was)) return false;
  const first = (side) => Math.min(9, ...M.skaters(side).filter((b) => b.down <= 0 && !b.change).map((b) => meet(M, b).t));
  if (first(1 - g.side) < m.t + (was ? 0.5 : 1.1) || first(g.side) < m.t - 0.3) return false;
  toSpot(M, g, m.x, m.z, dt);
  return true;
}
// The puck is on his stick: he finds a teammate, or sends it around the boards when somebody is coming.
function playPuck(M, g, dt, A) {
  const gs = -A, p = M.puck;
  let near = 99, foe = null;
  for (const o of M.skaters(1 - g.side)) { const d = dist(o.x, o.z, g.x, g.z); if (d < near) { near = d; foe = o; } }
  const out = g.ai.outlet, clear = () => { g.play = false; g.ai.outlet = null; g.noTake = 0.6; };
  if (M.atNet(g) && near < 4) { g.play = false; g.holdT = 0.2; return; }        // too close: he covers it
  if (g.holdT > 0.4 || out) {
    let best = null, bs = near < 6 ? 0.2 : 0.4;
    for (const b of M.skaters(g.side)) {
      if (b.down > 0 || b.change) continue;
      const t = M.leadPass(g, b), d = dist(g.x, g.z, t.x, t.z);
      // not off the back of his own net
      const k = (gs * GOAL - g.z) / (t.z - g.z), cross = g.x + (t.x - g.x) * k;
      if (d > 26 || d < 2 || (Math.abs(g.z) > GOAL && k > 0 && k < 1 && Math.abs(cross) < NET_W + 0.6)) continue;
      const s = M.laneOpen(g, t.x, t.z, g.side) - M.pressure(b) * 0.6 - d * 0.01;
      if (s > bs) { bs = s; best = { b, ...t }; }
    }
    if (best) { clear(); return M.pass(g, best); }
    if (near < 5 || g.holdT > 2.2) { const sx = Math.abs(g.x) > 1 ? Math.sign(g.x) : foe && foe.x > 0 ? -1 : 1; clear(); return M.dump(g, sx * W, gs * (GOAL - 9), 23); }
  }
  M.moveGoalie(g, 0, 0, 0, dt);
  g.face = turnToward(g.face, Math.atan2(-g.x * 0.2 + Math.sign(g.x || 1) * (Math.abs(p.z) > GOAL ? 1 : 0), A), dt * 5);
}

function hold(M, g, dt, A) {
  g.holdT += dt;
  if (g.play) return playPuck(M, g, dt, A);
  g.vx *= 0.8; g.vz *= 0.8;
  let near = 99;
  for (const o of M.skaters(1 - g.side)) near = Math.min(near, dist(o.x, o.z, g.x, g.z));
  if (g.holdT > 0.45 && (near < 3.6 || g.holdT > 2.4)) return M.whistle("freeze", (g.x < 0 ? -1 : 1) * RINK.DOT_X, -A * RINK.DOT_Z, g.side);
  const out = g.ai.outlet;
  if (g.holdT > 0.9 || out) {
    g.ai.outlet = null;
    let best = null, bs = 0.35;
    for (const b of M.skaters(g.side)) {
      if (b.down > 0 || b.change) continue;
      const t = M.leadPass(g, b), d = dist(g.x, g.z, t.x, t.z);
      if (d > 24) continue;
      const s = M.laneOpen(g, t.x, t.z, g.side) - M.pressure(b) * 0.6 - d * 0.012;
      if (s > bs) { bs = s; best = { b, ...t }; }
    }
    if (best) { g.holdHigh = false; M.pass(g, best); }
  }
}

// ---------------------------------------------------------------- shootout
export function thinkShooter(M, b, dt) {
  const A = M.att(b.side), ai = b.ai, u = b.z * A, d = GOAL - u;
  if (M.puck.owner !== b.i) return M.skate(b, 0, 0, false, dt);
  if (ai.plan === undefined) { ai.plan = M.rng() < 0.5 ? "shot" : "deke"; ai.side = M.rng() < 0.5 ? 1 : -1; ai.at = 5 + M.rng() * 3.5; }
  const tx = d > 12 ? ai.side * 3 : ai.plan === "shot" ? ai.side * 1.6 : d > 5 ? 0 : -ai.side * 1.8;
  if (ai.plan === "shot" && d < ai.at) return M.shoot(b, { power: 0.2 + M.rng() * 0.2, ...aimSpot(M, b) });
  if (ai.plan === "deke") {
    if (d < 5.2 && !ai.done) { ai.done = true; M.deke(b, M.rng() < 0.5 ? 1 : -1); }
    if (d < 2.6 || (ai.done && b.dekeT <= 0 && d < 3.6)) return M.shoot(b, { power: 0.05, ...aimSpot(M, b), ay: M.rng() < 0.5 ? 0.8 : 0.06 });
  }
  const dx = tx - b.x, m = Math.hypot(dx, 5);
  M.skate(b, dx / m * 0.9, A * 5 / m * 0.9, false, dt);
}
