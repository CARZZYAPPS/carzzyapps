// A race with other people: who's in it, starting together, and telling each other what happens on the road.
// Everybody drives their own car and the host's game drives the computer's. The host picks the map and says when it starts, when a
// plane leaves and when it's over. All races run by the host's clock.
import { MAPS, MAX_LEVEL, CARS, RIVALS, carById, diffById, mapById, paintById, statsOf } from "./engine/data.js";
import { DT } from "./engine/physics.js";
import { lookOf, myStats } from "./engine/profile.js";
import { COUNTDOWN, RACERS, Race, rivalStats } from "./engine/race.js";
import { rng } from "./engine/util.js";
import { toast } from "../../sports/football/js/ui/dom.js";

const LOADING = 25, LAST_ONES = 60;       // seconds: for everyone to have loaded, and for the others once somebody's home
const EASED = ["x", "y", "z", "yaw", "vx", "vy", "vz", "w", "prog", "speed", "steer", "slide"], FLAGS = ["ride", "ground", "fall", "burning", "pad", "gas", "brake"];
// A car's news as a short list of numbers, and back. `at` is its owner's race clock. Anything odd is thrown away whole.
const pack = (id, at, m) => [id, Math.round(at * 1000) / 1000, m.leg, Math.sign(m.drift), FLAGS.reduce((a, k, i) => a | (m[k] ? 1 << i : 0), 0), ...EASED.map((k) => Math.round(m[k] * 1000) / 1000)];
function unpack(a) {
  if (!Array.isArray(a) || a.length !== 5 + EASED.length || !a.every(Number.isFinite)) return null;
  const m = { at: a[1], leg: a[2] | 0, drift: a[3] };
  FLAGS.forEach((k, i) => { m[k] = !!(a[4] & (1 << i)); }); EASED.forEach((k, i) => { m[k] = a[5 + i]; });
  return Math.abs(m.speed) > 200 || Math.hypot(m.vx, m.vz) > 200 ? null : m;
}
const flat = (v) => ({ speed: v, accel: v, grip: v, nitro: v });

export class Party {
  constructor(app) { this.app = app; this.room = null; this.n = 0; }
  get me() { const p = this.app.profile; return { car: p.car, paint: p.cars[p.car].paint, look: lookOf(p), stats: myStats(p), level: p.level }; }
  // What a new room starts with.
  get fresh() { const p = this.app.profile; return { map: p.map, diff: "normal", bots: true, equal: true }; }
  async api() { return (this.mod ||= await import("./online.js?v=1")); }

  // how: "create", "quick" or a code. Resolves to true, or to why it didn't work.
  async join(how) {
    if (this.joining) return "busy";
    this.joining = true;
    try {
      const O = await this.api(), got = how === "create" ? await O.createRoom(this.me, this.fresh) : how === "quick" ? await O.quickRoom(this.me, this.fresh) : await O.joinRoom(how, this.me);
      if (typeof got === "string") return got;
      const ready = await Promise.race([got.loaded, new Promise((done) => setTimeout(done, 12000, false))]);
      if (!ready) { got.leave(); return "none"; }
      if (this.canceled) { this.canceled = false; got.leave(); return "canceled"; }
      this.room = got; this.racing = null; this.start = null;
      got.on((e) => this.heard(e));
      return true;
    } catch (err) { console.error("Couldn't get into a room.", err); return "failed"; } finally { this.joining = false; this.canceled = false; }
  }
  leave() { const r = this.room; this.room = null; this.start = null; clearTimeout(this.slowest); clearTimeout(this.lastCall); this.stopTimer(); r?.leave(); }
  // Room settings, checked: the host's game is somebody else's.
  get settings() { const s = this.room?.settings || {}; return { map: MAPS.some((m) => m.id === s.map) ? s.map : "speedway", diff: ["easy", "normal", "hard"].includes(s.diff) ? s.diff : "normal", bots: s.bots !== false, equal: s.equal !== false }; }
  set(o) { this.room?.setSettings({ ...this.settings, ...o }); }

  heard(e) {
    const A = this.app, race = A.race?.online ? A.race : null;
    if (e.type === "msg") { this.message(e.from, e.m); return; }
    if (e.type === "gone" || e.type === "removed") {
      const why = e.type === "removed" ? "The host took you out of the room." : "The host left, so the room is closed.";
      this.room = null; this.start = null; clearTimeout(this.slowest); clearTimeout(this.lastCall); this.stopTimer();
      if (race && race.phase !== "done") { race.alone(); toast(e.type === "removed" ? why : "The host left. Finish the race against the computer.", "info", 5000); if (race.phase === "countdown" && !Number.isFinite(race.wait)) race.wait = COUNTDOWN; return; }
      if (race) { race.alone(); if (this.finishAt) { this.finishAt = null; race.place = race.standing; A.finish(); } }
      toast(why, "info", 5000);
      if (A.screens.name === "lobby") A.screens.online(); else A.screens.roomChanged();
      return;
    }
    if (e.type === "left" && this.room?.isHost) {
      if (race) { const i = race.online.seats.findIndex((s) => s.uid === e.uid); if (i >= 0 && race.cars[i].net) { race.cars[i].wasHuman = true; race.takeOver(i); A.hud.note(`${race.cars[i].name} left`, 1800); this.checkOver(); } }
      if (this.start && !this.start.at) { this.start.waiting.delete(e.uid); this.ready(); }
    }
    A.screens.roomChanged();
  }

  // ---------- Starting ----------
  // The host's button.
  begin() {
    const R = this.room, S = this.settings, map = mapById(S.map), diff = diffById(S.diff), r = rng((Math.random() * 1e9) | 0);
    if (!R?.isHost || this.app.busy || this.app.racing) return;
    const same = flat(Math.min(100, map.rivals + 8)), people = R.people.filter((q) => q.me || R.links.has(q.uid)), seats = people.map((q) => {
      const car = CARS.some((c) => c.id === q.car) ? q.car : "pebble", most = statsOf(carById(car), { engine: MAX_LEVEL, turbo: MAX_LEVEL, tires: MAX_LEVEL, tank: MAX_LEVEL });
      return { uid: q.uid, name: q.name, carId: car, paint: paintById(q.paint).id, look: { flame: String(q.look?.flame), glow: String(q.look?.glow) }, human: true,
        stats: S.equal ? same : Object.fromEntries(Object.keys(same).map((k) => [k, Math.max(0, Math.min(most[k], Number(q.stats?.[k]) || 0))])) };
    });
    if (S.bots || seats.length < 2) {
      const names = RIVALS.filter((v) => !seats.some((q) => q.paint === v.paint)), off = [5, 2, -1, -3, -5];
      for (let i = 0; seats.length < RACERS; i++) { const who = names.splice(r.int(0, names.length - 1), 1)[0], { car, stats } = rivalStats(map.rivals + diff.rivals + off[i] + (S.equal ? 4 : 0)); seats.push({ name: who.name, carId: car.id, paint: who.paint, stats, human: false }); }
    }
    // the grid is drawn by lot
    for (let i = seats.length - 1; i > 0; i--) { const j = r.int(0, i); [seats[i], seats[j]] = [seats[j], seats[i]]; }
    const m = { t: "start", n: Date.now(), map: map.id, diff: S.diff, seed: r.int(1, 1e9), seats };
    R.setRacing(true); R.clearReady();
    R.send(m);
    this.prepare(m);
    clearTimeout(this.slowest); this.slowest = setTimeout(() => { if (this.start && !this.start.at) { this.start.waiting.clear(); this.ready(); } }, LOADING * 1000);
  }
  async prepare(m) {
    const A = this.app, R = this.room, map = MAPS.find((q) => q.id === m.map);
    if (!map || !Array.isArray(m.seats) || m.seats.length < 2 || m.seats.length > RACERS) return;
    const mine = m.seats.findIndex((s) => s.uid === R.uid);
    if (mine < 0) return;
    this.start = { n: m.n, waiting: new Set(m.seats.filter((s) => s.uid && s.uid !== R.uid).map((s) => s.uid)), at: null };
    A.bank(); A.race = null; A.racing = false; A.doneAt = null; A.result = null; A.sound.quiet();
    A.sound.wake();
    while (A.busy) await new Promise((r) => setTimeout(r, 60));
    if (this.room !== R || this.start?.n !== m.n) return;
    const diff = { ...diffById(m.diff), pay: this.settings.bots ? diffById(m.diff).pay : 1 };
    const ok = await A.load(map.id, (tracks) => { const race = new Race(tracks, null, diff, m.seed, map, { seats: m.seats, mine, host: R.isHost, n: m.n }); race.wait = Infinity; race.wasOnline = true; return race; });
    if (!ok || this.room !== R || this.start?.n !== m.n) return;
    this.homeAt = null; this.sentAt = 0; this.told = new Set(); this.finishAt = null;
    if (this.start.at) this.go(this.start.at); else if (A.race.online) A.hud.message("Waiting for everyone", "small");
    if (R.isHost) { this.start.mine = true; this.ready(); } else R.send({ t: "loaded", n: m.n });
  }
  // Host: off as soon as everybody's there.
  ready() {
    const S = this.start, R = this.room;
    if (!R?.isHost || !S || S.at || !S.mine || S.waiting.size) return;
    clearTimeout(this.slowest);
    S.at = R.now() + 600 + COUNTDOWN * 1000;
    R.send({ t: "go", n: S.n, at: S.at });
    this.go(S.at);
  }
  go(at) { const r = this.app.race; if (!this.start) return; this.start.at = at; if (!r?.online) return; r.wait = Math.max(DT, (at - this.room.now()) / 1000); this.app.hud.message(""); }

  // How many seconds this race is behind the host's clock.
  behind(r) {
    const at = this.start?.at;
    if (!at || r.wait === Infinity || !this.room) return 0;
    const now = (this.room.now() - at) / 1000, mine = r.phase === "countdown" ? -r.wait : r.t;
    if (r.phase === "countdown" && now < 0 && now > mine + 0.3) r.wait = -now;
    return Math.min(1.5, Math.max(0, now - mine));
  }
  // In the background the picture stops, but the race doesn't: the car rolls out and the host's rivals drive on.
  hidden(on) {
    this.stopTimer();
    if (on) this.timer = setInterval(() => { const A = this.app, r = A.race; if (!r?.online || !A.racing || A.busy) return; A.acc = this.behind(r); A.steps(r, { steer: 0, gas: 0, brake: 0.3 }); for (const e of r.events.splice(0)) { if (e.type === "finish") A.react(e); } this.watch(r); }, 200);
  }
  stopTimer() { clearInterval(this.timer); this.timer = null; }

  // ---------- On the road ----------
  // Sends what this game knows best: your car and, from the host, everyone's.
  tell(r) {
    const R = this.room;
    if (!r.online || !R || r.phase === "countdown") return;
    for (const e of r.events) if (e.type === "leave" && R.isHost && !e.sent) { e.sent = true; R.send({ t: "leave", n: r.online.n, leg: e.leg.i, plan: e.plan }); }
    for (const c of r.cars) if (c.finished && !c.net && !this.told.has(c.id)) { this.told.add(c.id); R.send({ t: "fin", n: r.online.n, id: c.id, time: c.time }); this.home(); }
    this.watch(r);
    const now = performance.now(), gap = R.slow ? 160 : 45;
    if (now - this.sentAt < gap) return;
    this.sentAt = now;
    const mine = r.cars.map((c) => (c.net ? null : pack(c.id, r.t, r.news(c)))), n = r.online.n;
    if (!R.isHost) { R.fast({ t: "s", n, c: [mine[r.me.id]] }); return; }
    // the host passes on what the guests said about themselves, once each
    for (const [uid, l] of R.links) {
      const list = r.cars.map((c, i) => { if (!c.net) return mine[i]; if (!c.raw || r.online.seats[i].uid === uid || (c.passed ||= {})[uid] === c.raw[1]) return null; c.passed[uid] = c.raw[1]; return c.raw; }).filter(Boolean);
      l.fast({ t: "s", n, c: list });
    }
  }
  message(from, m) {
    const A = this.app, R = this.room, host = R?.isHost;
    if (!R) return;
    if (!host && m.t === "start" && Number.isFinite(m.n)) { A.screens.close(); this.prepare(m); return; }
    if (host && m.t === "loaded") { if (this.start?.n === m.n) { this.start.waiting.delete(from); this.ready(); } return; }
    if (!host && m.t === "go") { if (this.start?.n === m.n && Number.isFinite(m.at)) this.go(m.at); return; }
    const r = A.race;
    if (!r?.online || m.n !== r.online.n) return;
    const owner = (id) => (host ? r.online.seats[id]?.uid === from : id !== r.online.mine);
    if (m.t === "s" && Array.isArray(m.c)) {
      for (const a of m.c.slice(0, RACERS)) { const q = unpack(a), c = q && r.cars[a[0]]; if (!c?.net || !owner(a[0])) continue; r.heard(a[0], q, q.at); c.raw = a; }
    } else if (m.t === "leave" && !host && r.legs[m.leg]?.ride && Array.isArray(m.plan)) {
      const plan = m.plan.filter((q) => Array.isArray(q) && r.cars[q[0]] && Number.isFinite(q[1]));
      if (plan.length) r.leave(r.legs[m.leg], plan);
    } else if (m.t === "fin" && owner(m.id) && Number.isFinite(m.time) && r.cars[m.id]?.net) {
      r.finished(m.id, Math.max(20, m.time));
      if (host) R.send(m, from);
      this.home();
    } else if (m.t === "end" && !host) r.stop();
  }
  // Somebody's home: the others have a while left.
  home() { const r = this.app.race; if (!r) return; if (this.homeAt == null && r.cars.some((c) => c.finished && (c.human || c.wasHuman))) this.homeAt = r.t; this.checkOver(); this.app.screens.roomChanged(); }
  get allHome() { const r = this.app.race; return !r?.online || r.cars.every((c) => c.finished || !c.human); }
  checkOver() {
    const R = this.room;
    if (!R?.isHost || !this.app.race?.online || !this.allHome || !R.racing) return;
    R.setRacing(false);
  }
  watch(r) {
    if (this.finishAt && performance.now() > this.finishAt) { this.finishAt = null; r.place = r.standing; this.app.finish(); }
    if (this.homeAt == null || !this.room?.isHost || this.ended === r.online.n || r.t - this.homeAt < LAST_ONES) return;
    this.ended = r.online.n;
    this.room.send({ t: "end", n: r.online.n });
    r.stop();
    // whoever still doesn't answer isn't waited for
    setTimeout(() => { for (const c of r.cars) if (c.human && !c.finished) c.human = false; this.checkOver(); this.app.screens.roomChanged(); }, 3000);
  }
  // Seconds the others have left, once somebody's home.
  get left() { const r = this.app.race; return this.homeAt == null || !r?.online || this.allHome ? null : Math.max(0, Math.ceil(LAST_ONES - (r.t - this.homeAt))); }
  // Your place counts a moment after the line, when a close one has been heard of.
  finishing() { this.finishAt = performance.now() + 450; this.app.hud.message("Finished!", "end"); }
  // Back to the room after a race.
  back() { const A = this.app; A.leaveRace(); this.start = null; if (this.room) A.screens.lobby(); else A.screens.online(); }
}
