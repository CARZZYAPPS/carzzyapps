// Online multiplayer, in the game: the host's Match runs both teams, packs its
// state for the guest a few dozen times a second, and plays the guest's
// controls. The guest's Match is a mirror: it never runs, it's filled in from
// those packets (positions smoothed between them) so the HUD and renderer
// work as usual.
import { EMPTY_INPUT } from "./engine/match.js";
import { OFF_PLAY_BY_ID, DEF_PLAY_BY_ID } from "./engine/playbook.js";

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r1 = (v) => Math.round(v * 10) / 10;
// how far behind the host the guest starts out showing the game (seconds): room for
// packets that arrive unevenly. It then adapts to how evenly they really arrive.
export const DELAY = { direct: 0.06, relay: 0.2 };
const DELAY_MIN = 0.03, DELAY_MAX = 0.35;

// ---------------------------------------------------------------- host: packing
const bodyRef = (m, b) => (b && b.idx != null && m.bodies[b.idx] === b ? b.idx : -1);
const rosterIndex = (m, b) => (b.rp ? m.teams[b.team].def.roster.indexOf(b.rp) : -1);

// Events carry bodies; send their numbers.
function packEvent(m, e) {
  const o = {};
  for (const [k, v] of Object.entries(e)) {
    if (v && typeof v === "object" && v.idx != null && m.bodies[v.idx] === v) o[k] = { $b: v.idx };
    else if (v instanceof Set || typeof v === "function") continue;
    else o[k] = v;
  }
  return o;
}

// ack: the number of the guest's last controls this game has used (for its prediction)
export function packState(m, guest, events, ack = 0) {
  const P = m.play;
  const B = m.ball;
  const bodies = m.bodies.map((b) => [
    rosterIndex(m, b), b.slot, b.key, r2(b.x), r2(b.y), r2(b.z), r1(b.vx), r1(b.vz), r2(b.face), b.state, b.anim || "",
    (b.hasBall ? 1 : 0) | (b.sprinting ? 2 : 0) | (b.engaged ? 4 : 0), b.jukeSide || 0, Math.round(b.rp ? m.energy.get(b.rp.id) ?? 100 : 100), r1(b.stT || 0),
  ]);
  const pass = B.pass ? { kind: B.pass.kind, lateral: !!B.pass.lateral, tx: B.pass.tx, tz: B.pass.tz } : null;
  const ball = [B.st, r2(B.x), r2(B.y), r2(B.z), r2(B.vx), r2(B.vy), r2(B.vz), B.spin || 0, bodyRef(m, B.holder), B.lastTeam];
  const play = P ? {
    kind: P.kind, off: P.off, def: P.def, snapped: !!P.snapped, thrown: !!P.thrown, crossedLOS: !!P.crossedLOS, onside: !!P.onside,
    fgDist: P.fgDist, isPAT: !!P.isPAT, isTwoPt: !!P.isTwoPt, tdScored: !!P.tdScored, flip: P.flip || 1, losZ: P.losZ, t: r2(P.t || 0),
    kicked: !!P.kicked, landPred: P.landPred ? { x: r2(P.landPred.x), z: r2(P.landPred.z) } : null,
    // the offense's play is only shown to the defense once the ball is snapped
    op: P.offPlay && (P.off === guest || P.snapped) ? P.offPlay.id : null, dp: P.defPlay && (P.def === guest || P.snapped) ? P.defPlay.id : null,
    hot: P.off === guest ? P.hot || {} : {}, passer: bodyRef(m, P.passer), carrier: bodyRef(m, P.carrier), rec: (P.receivers || []).map((b) => b.idx),
    result: P.result ? { text: P.result.text } : null,
  } : null;
  const K = m.kickMeter;
  return {
    t: "s", T: r3(m.time), ph: m.phase, pt: r2(m.phaseT), q: m.quarter, ck: r2(m.clock), crun: !!m.clockRunning, pc: r2(m.playClock ?? 25),
    poss: m.poss, down: m.down, los: m.los, fd: m.fdYfog, bx: m.ballX, dir: m.dir, ot: !!m.ot, org: m.origin || null,
    pp: !!m.patPending, pat: m.patTeam ?? null, cw: m.coinWinner ?? null, win: m.winner ?? null, fin: !!m.final, mo: m.momentum, tempo: m.tempo,
    sc: m.teams.map((t) => t.score), to: m.teams.map((t) => t.timeouts),
    calls: { off: m.calls.off ? 1 : 0, def: m.calls.def ? 1 : 0 },
    km: K ? { phase: K.phase, aim: K.aim, power: K.power, tap: !!K.tap, kind: K.kind } : null,
    ack, cm: (() => { const c = m.sideField(guest, "controlled"); return c ? [r3(c.maxSpd), r3(c.accel), r3(c.burst ?? 1), c.r("agi")] : null; })(),
    ctl: bodyRef(m, m.sideField(guest, "controlled")), hrs: bodyRef(m, m.sideField(guest, "hotRouteSel")),
    // X-Factors on their way to the zone or in it
    xf: Object.entries(m.xfState).filter(([, x]) => x.prog || x.on).map(([pid, x]) => [pid, x.id, x.prog, x.on ? 1 : 0]),
    gat: m.gatorade || null, wind: m.wind, b: bodies, ball, pass, play,
    ev: events.filter((e) => !(e.only != null && e.only !== guest) && !(e.side != null && e.side !== guest)).map((e) => packEvent(m, e)),
  };
}

// Team stats and the like change only now and then: sent when they do.
export function packStats(m) {
  // A copy, not the live objects: the sender keeps it as the base for the next
  // delta, and the game keeps changing the originals.
  return JSON.parse(JSON.stringify({
    t: "st",
    teams: m.teams.map((t) => ({ stats: t.stats, qScores: t.qScores })),
    pstats: Object.fromEntries(m.pstats), flags: [...m.achievementFlags], maxDeficit: m.maxDeficit,
  }));
}

// ---------------------------------------------------------------- deltas (the reliable path)
// Packets on the reliable path arrive in order, so after a full one only what
// changed is sent: the fields that differ and the bodies that moved. The
// database fallback carries every packet this way, so this is most of what it
// downloads. bT names the packet a delta builds on.
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function diffState(base, st) {
  const out = { t: "s", dlt: 1, bT: base.T };
  for (const k of Object.keys(st)) {
    if (k === "t" || k === "ev") continue;
    if (k === "b") {
      // each changed player: [index, field, value, field, value, ...]
      const bd = [];
      st.b.forEach((a, i) => {
        const p = base.b[i];
        if (same(a, p)) return;
        const row = [i];
        a.forEach((v, j) => { if (!p || v !== p[j]) row.push(j, v); });
        bd.push(row);
      });
      if (bd.length) out.bd = bd;
      if (st.b.length !== base.b.length) out.nb = st.b.length;
    } else if (!same(st[k], base[k])) out[k] = st[k];
  }
  if (st.ev?.length) out.ev = st.ev;
  return out;
}

export function mergeState(base, d) {
  const full = { ...base, ev: d.ev || [] };
  for (const [k, v] of Object.entries(d)) if (k !== "dlt" && k !== "bT" && k !== "bd" && k !== "nb" && k !== "ev") full[k] = v;
  if (d.bd) {
    full.b = base.b.slice(0, d.nb ?? base.b.length);
    for (const row of d.bd) {
      const a = (full.b[row[0]] || []).slice();
      for (let j = 1; j < row.length; j += 2) a[row[j]] = row[j + 1];
      full.b[row[0]] = a;
    }
  }
  return full;
}

// Stats too: only the players whose numbers changed.
export function diffStats(base, st) {
  const out = { t: "st", dlt: 1 };
  if (!same(base.teams, st.teams)) out.teams = st.teams;
  if (!same(base.flags, st.flags)) out.flags = st.flags;
  if (!same(base.maxDeficit, st.maxDeficit)) out.maxDeficit = st.maxDeficit;
  const ps = {};
  for (const [id, v] of Object.entries(st.pstats)) if (!same(v, base.pstats[id])) ps[id] = v;
  if (Object.keys(ps).length) out.pstats = ps;
  return out;
}

export function mergeStats(base, d) {
  return {
    t: "st", teams: d.teams || base.teams, flags: d.flags || base.flags,
    maxDeficit: "maxDeficit" in d ? d.maxDeficit : base.maxDeficit,
    pstats: { ...base.pstats, ...(d.pstats || {}) },
  };
}

// The guest's controls, as the engine expects them.
export function unpackInput(msg) {
  if (!msg) return EMPTY_INPUT;
  return {
    mx: msg.mx || 0, mz: msg.mz || 0, sprint: !!msg.sp, pressed: new Set(msg.pr || []), held: new Set(msg.hd || []),
    screenRight: msg.sr ? { x: msg.sr[0], z: msg.sr[1] } : { x: -1, z: 0 },
    mouse: msg.ms ? { x: msg.ms[0], z: msg.ms[1], held: !!msg.ms[2], clicked: !!msg.ms[3], pick: msg.ms[4] ?? -1 } : null,
    autoSwitch: !!msg.as,
  };
}

// ---------------------------------------------------------------- guest: packing controls
export function packInput(inp, presses, click, autoSwitch, n = 0) {
  const ms = inp.mouse && (inp.mouse.held || click) && inp.mouse.x != null
    ? [r2(inp.mouse.x), r2(inp.mouse.z), inp.mouse.held ? 1 : 0, click ? 1 : 0, inp.mouse.pick ?? -1] : click ? [null, null, 0, 1, -1] : 0;
  return {
    t: "in", n, mx: r3(inp.mx), mz: r3(inp.mz), sp: inp.sprint ? 1 : 0, pr: [...presses], hd: [...inp.held],
    sr: inp.screenRight ? [r3(inp.screenRight.x), r3(inp.screenRight.z)] : null, ms, as: autoSwitch ? 1 : 0,
  };
}

// ---------------------------------------------------------------- guest: the mirror
export class Mirror {
  constructor(m, delay) {
    this.m = m;
    this.delay = delay;
    this.queue = [];      // packets not shown yet, oldest first
    this.cur = null;      // the last packet shown
    this.offset = null;   // local time minus host time
    this.lateRun = 0;
    this.lastAt = 0;
    this.lastT = -1;
    this.latest = null;   // the newest packet received (prediction starts from it)
    this.lateEv = [];     // events from a packet that arrived after a newer one
    this.spacing = 1 / 30;
    this.jitter = 0.01;
  }

  push(st, now) {
    // Fast-path packets can arrive out of order: show only newer ones, but keep every event.
    if (st.T <= this.lastT) { if (st.ev?.length) this.lateEv.push(...st.ev); return; }
    if (this.lastT >= 0) this.spacing += (Math.min(0.5, st.T - this.lastT) - this.spacing) * 0.05;
    this.lastT = st.T;
    this.latest = st;
    const sample = now / 1000 - st.T;
    if (this.offset != null) {
      // how unevenly packets arrive, and so how much buffer it takes to smooth them
      this.jitter += (Math.min(0.5, Math.abs(sample - this.offset)) - this.jitter) * 0.05;
      this.delay = Math.min(DELAY_MAX, Math.max(DELAY_MIN, this.spacing * 1.25 + this.jitter * 2));
    }
    if (this.offset == null || sample < this.offset) { this.offset = sample; this.lateRun = 0; }
    else if (sample > this.offset + 0.35) {
      // packets keep coming late (the host's tab was in the background): catch up
      if (++this.lateRun >= 3) { this.offset = sample; this.lateRun = 0; }
    } else { this.lateRun = 0; this.offset += (sample - this.offset) * 0.01; }
    this.queue.push(st);
    this.lastAt = now;
    // far behind: skip ahead rather than fall further back
    if (this.queue.length > 90) this.queue.splice(0, this.queue.length - 30);
  }

  // Shows the game as it was `delay` seconds ago on the host. Returns the events to play.
  step(now) {
    const events = [];
    if (this.offset == null) return events;
    const t = now / 1000 - this.offset - this.delay;
    for (const e of this.lateEv.splice(0)) events.push(this.unpackEvent(e));
    while (this.queue.length && this.queue[0].T <= t) {
      this.cur = this.queue.shift();
      this.apply(this.cur);
      for (const e of this.cur.ev || []) events.push(this.unpackEvent(e));
    }
    // smooth movement toward the next packet
    const next = this.queue[0];
    if (this.cur && next && next.T > this.cur.T) {
      const k = Math.min(1, Math.max(0, (t - this.cur.T) / (next.T - this.cur.T)));
      this.blend(this.cur, next, k);
    }
    return events;
  }

  unpackEvent(e) {
    const o = {};
    for (const [k, v] of Object.entries(e)) o[k] = v && typeof v === "object" && v.$b != null ? this.m.bodies[v.$b] : v;
    return o;
  }

  apply(st) {
    const m = this.m;
    m.time = st.T; m.phase = st.ph; m.phaseT = st.pt; m.quarter = st.q; m.clock = st.ck; m.clockRunning = st.crun; m.playClock = st.pc;
    m.poss = st.poss; m.down = st.down; m.los = st.los; m.fdYfog = st.fd; m.ballX = st.bx; m.dir = st.dir; m.ot = st.ot;
    if (st.org) m.origin = st.org;
    m.patPending = st.pp; m.patTeam = st.pat; m.coinWinner = st.cw; m.winner = st.win; m.final = st.fin; m.momentum = st.mo; m.tempo = st.tempo;
    st.sc.forEach((s, i) => { m.teams[i].score = s; });
    st.to.forEach((s, i) => { m.teams[i].timeouts = s; });
    m.calls = { off: st.calls.off ? { id: "?" } : null, def: st.calls.def ? { id: "?" } : null };
    m.kickMeter = st.km;
    m.gatorade = st.gat;
    if (st.wind) m.wind = st.wind;
    if (st.xf) {
      for (const x of Object.values(m.xfState)) { x.prog = 0; x.on = false; }
      for (const [pid, id, prog, on] of st.xf) if (m.xfState[pid]) Object.assign(m.xfState[pid], { id, prog, on: !!on });
    }
    st.b.forEach((a, i) => {
      const b = m.bodies[i];
      const rp = a[0] >= 0 ? m.teams[b.team].def.roster[a[0]] : null;
      if (rp !== b.rp) { b.rp = rp; b.pos = rp ? rp.pos : ""; b.num = rp ? rp.num : 0; b.R = rp ? { ...rp.r } : {}; }
      const jump = Math.hypot(a[3] - b.x, a[5] - b.z) > 4;
      b.slot = a[1]; b.key = a[2]; b.x = a[3]; b.y = a[4]; b.z = a[5]; b.vx = a[6]; b.vz = a[7]; b.face = a[8]; b.state = a[9]; b.anim = a[10];
      b.hasBall = !!(a[11] & 1); b.sprinting = !!(a[11] & 2); b.eng = a[11] & 4 ? {} : null; b.engBy = []; b.jukeSide = a[12]; b.stT = a[14];
      if (rp) m.energy.set(rp.id, a[13]);
      b.ctrl = i === st.ctl;
      if (jump) b.resetHist(); else b.pushHist();
    });
    const B = m.ball, a = st.ball;
    B.st = a[0]; B.x = a[1]; B.y = a[2]; B.z = a[3]; B.vx = a[4]; B.vy = a[5]; B.vz = a[6]; B.spin = a[7];
    B.holder = a[8] >= 0 ? m.bodies[a[8]] : null; B.lastTeam = a[9];
    B.pass = st.pass;
    m.controlled = st.ctl >= 0 ? m.bodies[st.ctl] : null;
    m.hotRouteSel = st.hrs >= 0 ? m.bodies[st.hrs] : null;
    const p = st.play;
    if (!p) m.play = null;
    else {
      const body = (i) => (i >= 0 ? m.bodies[i] : null);
      m.play = {
        ...p, offPlay: p.op ? OFF_PLAY_BY_ID[p.op] : null, defPlay: p.dp ? DEF_PLAY_BY_ID[p.dp] : null,
        passer: body(p.passer), carrier: body(p.carrier), receivers: p.rec.map((i) => m.bodies[i]), penalties: [],
      };
    }
  }

  // positions between two packets (only for bodies that didn't jump to a new spot)
  blend(a, b, k) {
    const m = this.m;
    for (let i = 0; i < m.bodies.length; i++) {
      const p = a.b[i], q = b.b[i], body = m.bodies[i];
      if (p[0] !== q[0] || Math.hypot(q[3] - p[3], q[5] - p[5]) > 4) continue;
      body.x = p[3] + (q[3] - p[3]) * k;
      body.y = p[4] + (q[4] - p[4]) * k;
      body.z = p[5] + (q[5] - p[5]) * k;
      let d = q[8] - p[8];
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      body.face = p[8] + d * k;
    }
    const B = m.ball, p = a.ball, q = b.ball;
    if (p[0] === q[0] && Math.hypot(q[1] - p[1], q[3] - p[3]) < 8) {
      B.x = p[1] + (q[1] - p[1]) * k; B.y = p[2] + (q[2] - p[2]) * k; B.z = p[3] + (q[3] - p[3]) * k;
    }
    m.clock = a.ck + (b.ck - a.ck) * k;
  }

  applyStats(msg) {
    const m = this.m;
    msg.teams.forEach((t, i) => { m.teams[i].stats = t.stats; m.teams[i].qScores = t.qScores; });
    m.pstats = new Map(Object.entries(msg.pstats || {}));
    m.achievementFlags = new Set(msg.flags || []);
    m.maxDeficit = msg.maxDeficit || [0, 0];
  }
}

// ---------------------------------------------------------------- guest: prediction
// The guest's own player moves the moment the guest steers, instead of a round
// trip later. Starting from where the host last had him, the steering the host
// hasn't used yet (newer than its ack) is played forward with the engine's
// movement rules; each packet from the host corrects it. Only plain running is
// predicted: blocks, tackles, dives and the like are always the host's.
export class Predictor {
  constructor() {
    this.hist = [];   // { n, mx, mz, sp, dt } per frame
    this.disp = null; // where he's shown
  }

  record(n, msg, dt) {
    this.hist.push({ n, mx: msg.mx, mz: msg.mz, sp: !!msg.sp, dt });
    if (this.hist.length > 240) this.hist.splice(0, this.hist.length - 240);
  }

  // After the mirror has placed everyone for this frame.
  apply(m, mirror, dt) {
    const L = mirror.latest, cur = mirror.cur;
    const ack = L?.ack ?? 0;
    while (this.hist.length && this.hist[0].n <= ack) this.hist.shift();
    const i = L ? L.ctl : -1;
    const a = i >= 0 ? L.b[i] : null;
    const ok = a && L.cm && L.ph === "live" && cur && cur.ctl === i && a[9] === "ok" && !(a[11] & 4) && this.hist.some((h) => Math.hypot(h.mx, h.mz) > 0.12);
    const b = i >= 0 ? m.bodies[i] : null;
    if (!ok || !b) {
      // not predicting: ease back onto the host's position, then let go
      if (this.disp && b && this.disp.i === i) {
        const k = 1 - Math.exp(-dt * 14);
        this.disp.x += (b.x - this.disp.x) * k; this.disp.z += (b.z - this.disp.z) * k;
        if (Math.hypot(b.x - this.disp.x, b.z - this.disp.z) < 0.05) this.disp = null;
        else { b.x = this.disp.x; b.z = this.disp.z; }
      } else this.disp = null;
      return;
    }
    const [maxSpd, accel, , agi = 70] = L.cm;
    let x = a[3], z = a[5], vx = a[6], vz = a[7];
    const hasBall = !!(a[11] & 1);
    for (const h of this.hist) {
      const has = Math.hypot(h.mx, h.mz) > 0.12;
      let dx, dz;
      if (has) {
        const top = maxSpd * (h.sp ? 1 : 0.86) * (hasBall ? 0.97 : 1);
        dx = h.mx * top; dz = h.mz * top;
      } else { dx = vx; dz = vz; }
      // the engine's turning and top-speed rules (moveBodies)
      let acc = accel;
      const sp = Math.hypot(vx, vz), Ld = Math.hypot(dx, dz);
      if (sp > 2 && Ld > 0.5 && (vx * dx + vz * dz) / (sp * Ld) < 0.3) acc *= 0.55 + agi * 0.0055;
      if (sp > maxSpd * 0.75 && Ld > sp) acc *= 0.6;
      let ax = dx - vx, az = dz - vz;
      const need = Math.hypot(ax, az), maxDv = acc * h.dt;
      if (need > maxDv) { ax *= maxDv / need; az *= maxDv / need; }
      vx += ax; vz += az;
      x += vx * h.dt; z += vz * h.dt;
    }
    x = Math.max(-31.7, Math.min(31.7, x));
    z = Math.max(-64, Math.min(64, z));
    if (!this.disp || this.disp.i !== i || Math.hypot(x - this.disp.x, z - this.disp.z) > 3) this.disp = { i, x, z };
    else {
      // small corrections blend in instead of jumping
      const k = 1 - Math.exp(-dt * 18);
      this.disp.x += (x - this.disp.x) * k; this.disp.z += (z - this.disp.z) * k;
    }
    b.x = this.disp.x; b.z = this.disp.z; b.vx = vx; b.vz = vz;
    if (Math.hypot(vx, vz) > 0.6) {
      let d = Math.atan2(vx, vz) - b.face;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      b.face += d * Math.min(1, dt * 12);
    }
    b.sprinting = Math.hypot(vx, vz) > maxSpd * 0.9;
  }
}
