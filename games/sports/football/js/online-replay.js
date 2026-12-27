// Replays in online games (Football and Hockey). The host's game is the only one that runs, so it stands still while
// each player watches a replay on their own screen, made from what they saw themselves. It goes on once both have
// watched or skipped it, or after HOLD_MAX. Three messages: "rp" (host: replay time), "rpd" (guest: I'm done) and
// "rpe" (host: on we go).
const HOLD_MAX = 16000;

export class SharedReplay {
  constructor() { this.on = false; this.n = 0; this.next = null; this.told = false; this.guestDone = false; }

  // ---- host
  begin(room, now, what = "") {
    Object.assign(this, { on: true, n: this.n + 1, at: now, guestDone: false });
    room?.send({ t: "rp", n: this.n, what });
  }
  // Every frame: does the game still have to wait? watching: this player's own replay is running.
  wait(room, now, watching) {
    if (!this.on) return false;
    if (room && now - this.at < HOLD_MAX && (watching || !this.guestDone)) return true;
    this.on = false;
    room?.send({ t: "rpe", n: this.n });
    return false;
  }

  // ---- guest
  // The last of the play is still on its way through the buffer, so the replay starts when that's been shown.
  // Returns the host's word for what to show, once.
  due(mirror, now) {
    if (!this.next || (mirror.queue.length && now - this.at < 700)) return null;
    const r = this.next;
    this.next = null;
    return r;
  }
  done(room) { if (this.on && !this.next && !this.told) { this.told = true; room?.send({ t: "rpd", n: this.n }); } }

  // A message about replays. Returns "end" when the guest has to stop watching.
  heard(m, host, mirror, now) {
    if (host) { if (m.t === "rpd" && m.n === this.n) this.guestDone = true; return ""; }
    if (m.t === "rp") Object.assign(this, { on: true, n: m.n, at: now, told: false, next: { what: String(m.what || "") } });
    else if (m.t === "rpe" && this.on) {
      this.on = false; this.next = null;
      mirror.offset = null;        // the host's clock stood still: line up with it again
      return "end";
    }
    return "";
  }
}
