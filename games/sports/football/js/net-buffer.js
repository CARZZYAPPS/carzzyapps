// Online games, the parts that don't depend on the sport (Football and Hockey both use them): packets that
// only carry what changed, and the buffer that shows them smoothly.

// how far behind the host the guest starts out showing the game (seconds): room for
// packets that arrive unevenly. It then adapts to how evenly they really arrive.
export const DELAY = { direct: 0.06, relay: 0.2 };
const DELAY_MIN = 0.03, DELAY_MAX = 0.35;

// ---------------------------------------------------------------- deltas (the reliable path)
// Packets on the reliable path arrive in order, so after a full one only what
// changed is sent: the fields that differ and the bodies that moved. The
// database fallback carries every packet this way, so this is most of what it
// downloads. bT names the packet a delta builds on.
export const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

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

// ---------------------------------------------------------------- guest: the buffer
// A game's mirror extends this with apply(packet), blend(packetA, packetB, k) and unpackEvent(event).
export class SnapshotBuffer {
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
}
