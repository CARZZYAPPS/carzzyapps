// Online multiplayer, in the game: the host's Match runs both teams, sends its state to the guest a few dozen times
// a second and plays the guest's controls. The guest's Match never runs: it's filled in from those packets, so the
// HUD and renderer work as usual, and the guest's own player is moved ahead with the engine's skating rules.
import { SnapshotBuffer } from "../../football/js/net-buffer.js";
import { insideRink } from "./engine/match.js";
export { DELAY, diffState, mergeState } from "../../football/js/net-buffer.js";

const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const ACTS = ["", "wrist", "slap", "pass", "poke", "check", "save", "cheer", "bump", "dive"];
const ACTIONS = new Set(["shoot", "slap", "pass", "check", "deke", "dekeL", "dekeR", "change", "pull", "goalie", "fly", "saucer", "cancel"]);

// ack: the number of the guest's last controls this game has used
export function packState(M, guest, events, ack) {
  const p = M.puck, so = M.so;
  return {
    t: "s", T: r3(M.time), ph: M.phase, pt: r2(M.pt), per: M.period, ck: r2(M.clock), sc: M.score, bp: M.byPeriod, pu: M.pulled, gc: [0, 1].map((s) => M.goalie(s).change?.to || 0), off: M.off,
    box: M.box.map((q) => ({ ...q, left: Math.ceil(q.left) })), dl: M.delayed, win: M.winner ?? null, vso: !!M.viaSO, over: M.over, sb: M.scorerBody ?? -1, ctl: M.ctrl[guest], ack,
    sh: M.tstats.map((s) => s.shots),
    so: so && { goals: so.goals, turn: so.turn, done: so.done, list: [], wait: 0, t: 0 },
    fo: M.phase === "faceoff" ? { x: r2(M.fo.x), z: r2(M.fo.z), drop: r2(M.fo.drop), dropped: M.fo.dropped, press: M.fo.press.map((t) => (t === null ? null : r2(t))), early: M.fo.early || [0, 0] } : null,
    b: M.bodies.map((b) => [b.on && b.p ? M.teams[b.side].roster.indexOf(b.p) : -1, r2(b.x), r2(b.z), r2(b.vx), r2(b.vz), r2(b.face),
      ACTS.indexOf(b.act?.k || ""), b.act ? r2(b.act.t) : 0, b.act?.off ? r2(b.act.off) : 0, b.act?.hi ? 1 : 0, r2(b.wind), r2(b.down), r2(b.dekeT), b.dekeDir, r2(b.blockT), b.holdHigh ? 1 : 0, r2(b.fell || 0),
      b.sprint ? 1 : 0, b.p ? Math.round((M.energy[b.p.id] ?? 1) * 50) / 50 : 0, b.ot ? 1 : 0, b.slap ? 1 : 0, r2(b.swing || 0), b.act?.v || 0, b.fly ? 1 : 0, r2(b.passT), b.play ? 1 : 0]),
    p: [r2(p.x), r2(p.y), r2(p.z), r2(p.vx), r2(p.vy), r2(p.vz), p.owner, p.side, p.pass ? p.pass.to : -2, p.shot?.i ?? -1, r2(p.fromX ?? 0), r2(p.from ?? 0)],      // the last two: where it was shot from, for replays
    ev: events,
  };
}
// Player and team stats change now and then: sent when they do, always before the final horn.
export const packStats = (M) => ({ t: "st", stats: M.stats, ts: M.tstats, goals: M.goals });

export class Mirror extends SnapshotBuffer {
  unpackEvent(e) { return e; }
  apply(s) {
    const M = this.m;
    Object.assign(M, { time: s.T, phase: s.ph, pt: s.pt, period: s.per, clock: s.ck, score: s.sc, byPeriod: s.bp, pulled: s.pu, off: s.off, box: s.box, delayed: s.dl, winner: s.win ?? undefined, viaSO: s.vso, over: s.over, scorerBody: s.sb, so: s.so, fo: s.fo });
    s.sh.forEach((n, i) => { M.tstats[i].shots = n; });
    s.b.forEach((a, i) => {
      const b = M.bodies[i];
      b.on = a[0] >= 0;
      if (b.on) b.p = M.teams[b.side].roster[a[0]];
      [, b.x, b.z, b.vx, b.vz, b.face] = a;
      b.act = a[6] ? { k: ACTS[a[6]], t: a[7], off: a[8], hi: !!a[9], v: a[22] || 0 } : null;
      [b.wind, b.down, b.dekeT, b.dekeDir, b.blockT] = a.slice(10, 15);
      b.holdHigh = !!a[15]; b.fell = a[16]; b.sprint = !!a[17]; b.ot = a[19] ? {} : null; b.slap = !!a[20]; b.swing = a[21] || 0; b.fly = !!a[23]; b.passT = a[24] ?? -1; b.play = !!a[25];
      if (b.on) M.energy[b.p.id] = a[18];
    });
    [0, 1].forEach((i) => { M.goalie(i).change = s.gc?.[i] ? { to: s.gc[i] } : null; });      // on his way to the bench or back
    this.puck(s.p);
    M.ctrl = [-1, -1]; M.ctrl[this.side] = s.ctl;
  }
  puck(a) { const p = this.m.puck; [p.x, p.y, p.z, p.vx, p.vy, p.vz, p.owner, p.side] = a; p.pass = a[8] > -2 ? { to: a[8] } : null; p.shot = a[9] >= 0 ? { i: a[9] } : null; p.fromX = a[10]; p.from = a[11]; }
  blend(a, b, k) {
    const M = this.m, mix = (x, y) => x + (y - x) * k;
    M.bodies.forEach((o, i) => {
      const p = a.b[i], q = b.b[i];
      if (p[0] !== q[0] || Math.hypot(q[1] - p[1], q[2] - p[2]) > 3) return;
      o.x = mix(p[1], q[1]); o.z = mix(p[2], q[2]);
      const d = q[5] - p[5];
      o.face = p[5] + Math.atan2(Math.sin(d), Math.cos(d)) * k;
      if (o.act && p[6] === q[6] && q[7] > p[7]) o.act.t = mix(p[7], q[7]);
      if (p[10] >= 0 && q[10] >= 0) { o.wind = mix(p[10], q[10]); o.swing = mix(p[21] || 0, q[21] || 0); }
    });
    const p = a.p, q = b.p, P = M.puck;
    if (Math.hypot(q[0] - p[0], q[2] - p[2]) < 6) { P.x = mix(p[0], q[0]); P.y = mix(p[1], q[1]); P.z = mix(p[2], q[2]); }
    if (b.ck <= a.ck) M.clock = mix(a.ck, b.ck);
  }
  applyStats(s) { const shots = this.m.tstats.map((t) => t.shots); Object.assign(this.m, { stats: s.stats, tstats: s.ts, goals: s.goals }); s.ts.forEach((t, i) => { t.shots = Math.max(t.shots, shots[i]); }); }
}

// ---------------------------------------------------------------- the guest's controls
export const packInput = (inp, presses, auto, celebration) => ({ t: "in", mx: r3(inp.mx), mz: r3(inp.mz), sp: inp.sprint ? 1 : 0, ms: inp.mouse ? 1 : 0, am: inp.aim ? inp.aim.map(r2) : 0, pr: [...presses], hd: [...inp.held], ac: auto ? 1 : 0, ce: celebration });
const num = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
const acts = (v) => new Set((Array.isArray(v) ? v : []).filter((a) => ACTIONS.has(a) || /^celly\d+$/.test(a)));
export const unpackInput = (m) => ({ mx: num(m.mx), mz: num(m.mz), sprint: !!m.sp, mouse: !!m.ms, aim: Array.isArray(m.am) ? [num(m.am[0]), num(m.am[1])] : null, pressed: acts(m.pr), held: acts(m.hd) });

// The guest's player moves the moment they steer. From where the host last had him, the steering the host hasn't
// used yet is played forward; every packet corrects it. Hits, dekes and falls are always the host's.
export class Predictor {
  constructor() { this.hist = []; this.shown = null; }
  record(n, inp, dt) { this.hist.push({ n, mx: inp.mx, mz: inp.mz, sp: inp.sprint, dt }); if (this.hist.length > 240) this.hist.shift(); }
  apply(M, mirror, dt) {
    const s = mirror.latest, i = s ? s.ctl : -1, a = i >= 0 ? s.b[i] : null, b = M.bodies[i];
    while (this.hist.length && this.hist[0].n <= (s?.ack ?? 0)) this.hist.shift();
    const live = a && ["live", "shootout"].includes(s.ph) && mirror.cur?.ctl === i && mirror.cur.ph === s.ph && a[0] >= 0 && a[11] <= 0 && !(s.so && s.so.done !== null) && !M.isG(b);
    if (!live) { this.shown = null; return; }
    const g = { ...b, x: a[1], z: a[2], vx: a[3], vz: a[4], face: a[5], down: 0, wind: a[10] };
    for (const q of this.hist) M.skate(g, q.mx, q.mz, q.sp, q.dt);
    insideRink(g, 0.5);
    const was = this.shown;
    // small corrections blend in instead of jumping
    if (was?.i === i && Math.hypot(g.x - was.x, g.z - was.z) < 3) { const k = 1 - Math.exp(-dt * 16); g.x = was.x + b.vx * dt * 0.5 + (g.x - was.x) * k; g.z = was.z + b.vz * dt * 0.5 + (g.z - was.z) * k; }
    this.shown = { i, x: g.x, z: g.z };
    Object.assign(b, { x: g.x, z: g.z, vx: g.vx, vz: g.vz, face: g.face, sprint: g.sprint });
    if (M.puck.owner === i && s.p[6] === i) { const q = M.stickPoint(b); M.puck.x = q.x; M.puck.z = q.z; }
  }
}
