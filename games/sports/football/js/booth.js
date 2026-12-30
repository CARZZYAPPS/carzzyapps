// The commentators' booth, for every game that has one: who talks when, what cuts off what, the
// captions and the recordings (voice.js). A game's own booth (js/commentary.js in Football and in
// Hockey) extends this with what it says about its events, rosters(), clubName(t), setUp(), which
// starts a game's notes over, and watch(dt), which runs all the time the game is on.
import { h, mount } from "./ui/dom.js";
import { Voice } from "./voice.js";

// How much a line matters. A line cuts off one that matters less; BIG cuts off anything but another BIG.
export const CHAT = 0, LIVE = 1, RESULT = 2, BIG = 3;

const CAPTION_HOLD = 0.7;  // seconds a caption stays after its line ends
const OPENING_WAIT = 8;    // the most seconds a game's first line waits for its recording to arrive
const CROWD_DUCK = 0.6;    // crowd volume while they talk

// seconds it takes to read a line
const lengthOf = (text) => 0.9 + text.split(/\s+/).length * 0.33;

// A typed-in name matches a recorded one however it's written: "o'brien" and "OBRIEN" are both Obrien.
const plain = (name) => String(name || "").normalize("NFKD").replace(/[^A-Za-z]/g, "").toLowerCase();

// A team's: "The Dragons" and "dragons" are both Dragons.
const plainClub = (name) => plain(String(name || "").replace(/^the\s+/i, ""));

// Out loud these sound like swearing, however they're recorded, so these players go by their number.
const NEVER = new Set(["falk", "falke"]);

export class Booth {
  // who: the two names. lines: what each can say. players, clubs: whose names are recorded, with home
  // and away for a club that can't be said. fill: the game's fillLine. voice: { dir, version } of the recordings.
  constructor(audio, { who, lines, talk, players, clubs, home, away, fill, voice }) {
    Object.assign(this, { who, lines, topics: talk, clubs, home, away, fill });
    this.recorded = new Map(players.map((n) => [plain(n), n]));
    this.recordedClubs = new Map(clubs.map((n) => [plainClub(n), n]));
    this.audio = audio;
    this.el = document.getElementById("booth");
    this.voice = new Voice(audio, voice);
    this.mode = null; this.vol = 1;   // until configure
    this.m = null;       // the game they're watching, or null
    this.queue = [];
    this.cur = null;     // the line being said
    this.now = 0;
    this.used = {};      // the wordings already used for each kind of line
  }

  // vol: the commentators' volume (the game's own volume comes on top of it)
  configure({ mode, vol }) {
    this.vol = vol;
    this.voice.setGain(vol * 0.92);
    if (mode === this.mode) return;
    this.mode = mode;
    this.mark();
    this.hush();
    this.load();
  }

  canSpeak() { return this.mode === "voice" && this.vol > 0 && this.voice.ready(); }

  // The recordings: the phrases, while people are still in the menus, and in a game the names on both rosters.
  load() {
    if (this.mode !== "voice") return;
    if (!this.m) { this.voice.load(); return; }
    const names = this.rosters().flat().map((p) => p.last);
    const teams = [0, 1].map((t) => this.clubName(t));
    this.voice.load([...names.map((n) => `name:${this.spoken(n)}`), ...teams.map((n) => `team:${this.recordedClubs.get(plainClub(n))}`)]);
    // the teams first: the opening line needs them
    this.voice.learn([...teams.filter((n) => n && !this.recordedClubs.has(plainClub(n)) && !NEVER.has(plainClub(n))).map((n) => `team:${n}`),
      ...names.filter((n) => n && !this.recorded.has(plain(n)) && !NEVER.has(plain(n))).map((n) => `name:${n}`)]);
  }

  // The opening waits for its recording. Later on, a line that isn't here yet is only a caption: it would come too late.
  waiting(line) { return this.now < OPENING_WAIT && this.mode === "voice" && this.vol > 0 && this.voice.loading(this.keys(line, true)); }
  keys(line, wait) { return line.pieces.map((p) => this.keyOf(line, p.key, wait)); }
  keyOf(line, k, wait) {
    const [kind, name, tone] = k.split(":");
    if (kind === "team") return `team:${this.clubSaid(name, wait)}:${tone}`;
    return kind === "name" ? k : `${line.who}|${k}`;
  }

  // A team name that isn't recorded, once it's time to say it: by then the voice may have learned it. If not, it's "the home team".
  // wait: it may still be on its way.
  clubSaid(name, wait) {
    if (this.clubs.includes(name) || this.voice.learned.has(`team:${name}`) || (wait && this.voice.learning.has(`team:${name}`))) return name;
    return this.m && this.clubName(0) === name ? this.home : this.away;
  }

  // ---------------------------------------------------------------- talking
  // lines are said one after the other. A line with soon (seconds) is dropped if it can't start by then. Everything after the first is extra, dropped as
  // soon as something new happens.
  say(pri, ...lines) {
    if (!this.m || this.mode === "off") return;
    lines = lines.filter(Boolean);
    if (!lines.length) return;
    // small things about the play wait their turn: nobody stops talking for a handoff
    if (pri < RESULT && (this.queue.length || (this.cur && (pri <= this.cur.pri || this.cur.len - this.cur.t > 1)))) return;
    if (this.cur) {
      const c = this.cur.pri;
      // a result lets the call of the play finish; a big moment doesn't wait for anything
      if (c === CHAT ? pri === BIG || this.cur.len - this.cur.t > 1.2 : pri === BIG && c < BIG) this.cut();
    }
    this.queue = this.queue.filter((l) => l.pri >= pri && l.pri >= RESULT);
    lines.forEach((l, i) => this.queue.push({ ...l, pri: i ? CHAT : pri, until: this.now + (l.soon || (l.talk ? 25 : i ? 14 : 5)) }));
  }

  start(m, opts = {}) {
    this.stop();
    this.m = m;
    this.now = 0;
    this.mark();
    this.load();
    this.talkAt = 15;       // when they may start chatting
    this.told = new Set();  // milestones they've mentioned
    this.setUp();
    this.intro(opts);
    for (const l of this.queue) l.until += OPENING_WAIT;
  }

  // Stops watching: nothing more is said.
  stop() { this.hush(); this.m = null; this.mark(); }

  hush() { this.queue = []; this.cut(); this.hide(); }

  cut() {
    if (this.cur?.spoken) this.voice.stop();
    this.cur = null;
  }

  begin(line) {
    this.cur = line;
    line.t = 0;
    line.len = lengthOf(line.text);
    line.spoken = this.canSpeak() && this.voice.has(this.keys(line));
    mount(this.el, h("b", null, this.who[line.who]), h("span", null, line.text));
    this.el.classList.toggle("duke", line.who === "duke");
    this.hold = 0;
    if (line.spoken) this.voice.say((k) => this.keyOf(line, k), line.pieces).then((len) => { if (len) line.len = line.t + len; }, () => { line.spoken = false; });
  }

  hide() { this.hold = 0; this.el.classList.add("hidden"); }

  // gp-booth on <html>: captions can come up, so the play calling leaves room for them
  mark() { document.documentElement.classList.toggle("gp-booth", !!this.m && this.mode !== "off"); }

  // watching: the game is on (not paused, not a replay). top: a box covers the bottom of the screen.
  update(dt, { inGame, watching, top }) {
    this.now += dt;
    if (this.m && watching) this.watch(dt);
    if (this.cur) {
      this.cur.t += dt;
      if (this.cur.t > this.cur.len) { this.cur = null; this.hold = CAPTION_HOLD; }
    }
    if (!this.cur) {
      this.queue = this.queue.filter((l) => l.until > this.now);
      if (this.queue.length) { if (!this.waiting(this.queue[0])) this.begin(this.queue.shift()); }
      else if (this.hold > 0) this.hold -= dt;
    }
    this.el.classList.toggle("hidden", !inGame || !(this.cur || this.hold > 0));
    this.el.classList.toggle("top", !!top);
    this.audio.duckTo = this.cur?.spoken ? CROWD_DUCK : 1;
  }

  // ---------------------------------------------------------------- wording
  odds(p) { return Math.random() < p; }

  // How a player's name is said: one somebody typed in goes by his number until the voice has learned it.
  spoken(last) {
    if (!last) return "";
    const known = this.recorded.get(plain(last)) || (this.voice.learned.has(`name:${last}`) && last);
    if (known) return known;
    for (const p of this.rosters().flat()) if (p.last === last) return `number ${p.num}`;
    return "";
  }

  club(t) {
    const name = this.clubName(t);
    return { cap: name.replace(/^the\s+(?=\S)/i, ""), say: this.recordedClubs.get(plainClub(name)) || name };
  }

  // A line: one of the wordings for each key, one after the other. A wording comes back only
  // once the others have been used. vars: p and q are last names, t and u are team numbers.
  line(who, lines, vars, keys) {
    const v = { ...vars };
    for (const k of ["p", "q"]) if (k in v) v[k] = { cap: v[k] || "", say: this.spoken(v[k]) };
    for (const k of ["t", "u"]) if (v[k] != null) v[k] = this.club(v[k]);
    const pieces = [];
    for (const key of keys) {
      if (!key) continue;
      const opts = lines[key].map((tpl, i) => ({ i, p: this.fill(tpl, v, key[0] === "!") })).filter((o) => o.p);
      const o = this.fresh(who + key, opts);
      if (o) pieces.push(...o.p);
    }
    return this.spokenLine(who, pieces);
  }

  spokenLine(who, pieces) { return pieces.length ? { who, pieces, text: pieces.map((p) => p.cap).filter(Boolean).join(" ") } : null; }

  // One of these ({ i, ... }) that hasn't been used since the others were.
  fresh(id, opts) {
    if (!opts.length) return null;
    const used = this.used[id] ||= [];
    let left = opts.filter((o) => !used.includes(o.i));
    if (!left.length) {
      const last = used[used.length - 1];
      used.length = 0;
      left = opts.length > 1 ? opts.filter((o) => o.i !== last) : opts;
    }
    const o = left[Math.floor(Math.random() * left.length)];
    used.push(o.i);
    return o;
  }

  cal(vars, ...keys) { return this.line("cal", this.lines.cal, vars, keys); }
  duke(key) { return this.line("duke", this.lines.duke, {}, [key]); }

  // ---------------------------------------------------------------- the events
  onEvents(events) {
    if (!this.m || this.mode === "off") return;
    for (const e of events) this[`on_${e.t}`]?.(e);
  }

  // Two of them talking about this (a topic in TALK). The same joke isn't funny twice: each one
  // only comes up once a game.
  exchange(topic) {
    const opts = this.topics[topic].map((talk, i) => ({ i, talk })).filter((o) => !this.told.has(topic + o.i));
    const o = this.fresh(`talk${topic}`, opts);
    if (!o) return [];
    this.told.add(topic + o.i);
    if (opts.length === 1) this.told.add(topic + "all");
    return o.talk.map(([who, text]) => ({ ...this.spokenLine(who, this.fill(text, {})), talk: true }));
  }
}
