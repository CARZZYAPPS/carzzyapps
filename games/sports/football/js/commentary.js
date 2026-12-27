// The commentators: Chip Gallagher calls the plays and Tank Kowalski adds the analysis.
// In the code and the recordings they go by the names of their voices, cal and duke.
// They only watch: lines are picked from the engine's events ("call" after every play,
// "carry", "throw", ... during it) and nothing here changes the game or uses its random
// numbers. What they can say is in commentary-lines.js; the recordings are played by
// voice.js, and every line is also shown as a caption.
//
// They must never give away what only one side knows (the play called, hot routes, an
// onside kick before it's kicked): both players of an online game hear them.
import { h, mount } from "./ui/dom.js";
import { CAL, DUKE, TALK, PLAYERS, CLUBS, HOME, AWAY, fillLine } from "./commentary-lines.js";
import { Voice } from "./voice.js";

export const BOOTH = { cal: "Chip Gallagher", duke: "Tank Kowalski" };

// How much a line matters. A line cuts off one that matters less; BIG cuts off anything but another BIG.
const CHAT = 0, LIVE = 1, RESULT = 2, BIG = 3;

const CAPTION_HOLD = 0.7;  // seconds a caption stays after its line ends
const CROWD_DUCK = 0.6;    // crowd volume while they talk

const recorded = new Set(PLAYERS);
// seconds it takes to read a line
const lengthOf = (text) => 0.9 + text.split(/\s+/).length * 0.33;

export class Booth {
  constructor(audio) {
    this.audio = audio;
    this.el = document.getElementById("booth");
    this.voice = new Voice(audio);
    this.mode = "voice"; this.vol = 1;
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

  // The recordings for this game: the phrases, and the names on both rosters.
  load() {
    if (this.m && this.mode === "voice") this.voice.load(this.m.teams.flatMap((t) => t.def.roster.map((p) => this.spoken(p.last))));
  }

  // ---------------------------------------------------------------- talking
  // lines are said one after the other. Everything after the first is extra, dropped as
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
    lines.forEach((l, i) => this.queue.push({ ...l, pri: i ? CHAT : pri, until: this.now + (l.talk ? 25 : i ? 14 : 5) }));
  }

  start(m, opts = {}) {
    this.stop();
    this.m = m;
    this.now = 0;
    this.mark();
    this.load();
    this.injury = null; this.dropped = false; this.breakaway = null; this.fgSaid = false;
    this.talkAt = 15;       // when they may start chatting
    this.told = new Set();  // milestones they've mentioned
    this.touch = { p: "", n: 0 }; // who has had the ball, how many plays in a row
    this.misses = [0, 0];   // each team's incomplete passes in a row
    this.sacks = 0; this.turnovers = 0; this.down = 0;
    this.intro(opts);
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
    const prefix = (k) => (/^(team|name):/.test(k) ? k : `${line.who}|${k}`);
    line.spoken = this.canSpeak() && this.voice.has(line.pieces.map((p) => prefix(p.key)));
    mount(this.el, h("b", null, BOOTH[line.who]), h("span", null, line.text));
    this.el.classList.toggle("duke", line.who === "duke");
    this.hold = 0;
    if (line.spoken) this.voice.say(prefix, line.pieces).then((len) => { if (len) line.len = line.t + len; }, () => { line.spoken = false; });
  }

  hide() { this.hold = 0; this.el.classList.add("hidden"); }

  // gp-booth on <html>: captions can come up, so the play calling leaves room for them
  mark() { document.documentElement.classList.toggle("gp-booth", !!this.m && this.mode !== "off"); }

  // watching: the game is on (not paused, not a replay). top: a box covers the bottom of the screen.
  update(dt, { inGame, watching, top }) {
    this.now += dt;
    if (this.m && watching) this.watchRunner();
    if (this.cur) {
      this.cur.t += dt;
      if (this.cur.t > this.cur.len) { this.cur = null; this.hold = CAPTION_HOLD; }
    }
    if (!this.cur) {
      this.queue = this.queue.filter((l) => l.until > this.now);
      if (this.queue.length) this.begin(this.queue.shift());
      else if (this.hold > 0) this.hold -= dt;
    }
    this.el.classList.toggle("hidden", !inGame || !(this.cur || this.hold > 0));
    this.el.classList.toggle("top", !!top);
    this.audio.duckTo = this.cur?.spoken ? CROWD_DUCK : 1;
  }

  // ---------------------------------------------------------------- wording
  odds(p) { return Math.random() < p; }

  // How a player's name is said: a name that isn't recorded goes by his number.
  spoken(last) {
    if (!last || recorded.has(last)) return last || "";
    for (const t of this.m.teams) for (const p of t.def.roster) if (p.last === last) return `number ${p.num}`;
    return "";
  }

  club(t) {
    const name = this.m.teams[t].def.name;
    return { cap: name, say: CLUBS.includes(name) ? name : t === 0 ? HOME : AWAY };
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
      const opts = lines[key].map((tpl, i) => ({ i, p: fillLine(tpl, v, key[0] === "!") })).filter((o) => o.p);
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

  cal(vars, ...keys) { return this.line("cal", CAL, vars, keys); }
  duke(key) { return this.line("duke", DUKE, {}, [key]); }

  // the yard line the ball is on, as people say it (1 to 50)
  yard(y) { y = Math.max(1, Math.min(99, Math.round(y))); return y > 50 ? 100 - y : y; }

  score(sc = this.m.teams.map((t) => t.score)) {
    if (sc[0] === sc[1]) return this.cal({ a: sc[0] }, sc[0] ? "tied" : "scoreless");
    const w = sc[0] > sc[1] ? 0 : 1;
    return this.cal({ t: w, a: sc[w], b: sc[1 - w] }, "lead");
  }

  intro({ resumed, playoff, final, weather }) {
    if (resumed) { this.say(RESULT, this.cal({}, "back"), this.score()); return; }
    this.say(BIG, this.cal({ t: 0, u: 1 }, final ? "!welcomeCup" : playoff ? "!welcomePlayoff" : "!welcome"), this.duke(["rain", "snow", "wind"].includes(weather) ? weather : "intro"));
  }

  // ---------------------------------------------------------------- the events
  onEvents(events) {
    if (!this.m || this.mode === "off") return;
    for (const e of events) this[`on_${e.t}`]?.(e);
  }

  on_coin(e) { this.say(RESULT, this.cal({ t: e.winner }, "coin")); }

  // Lined up: the down and distance, or the kick coming up.
  on_setup(e) {
    const m = this.m, P = m.play;
    if (!P) return;
    this.dropped = false; this.breakaway = null; this.fgSaid = false;
    const t = P.off;
    this.down = 0;
    if (e.kind === "kickoff") { if (this.odds(0.5)) this.say(LIVE, this.cal({ t }, "kickoff")); return; }
    if (e.kind === "punt") { this.say(LIVE, this.cal({ t }, "punting")); return; }
    if (e.kind === "fg") {
      if (!P.isPAT) this.say(LIVE, this.cal({ t, n: P.fgDist }, P.fgDist < 19 ? "tryShort" : "tryFg"), P.fgDist >= 48 && this.duke("longFg"));
      return;
    }
    if (P.isTwoPt || m.patPending) { this.say(LIVE, this.cal({ t }, "!goForTwo")); return; }
    const togo = m.fdYfog - m.los;
    const dist = m.fdYfog >= 100 ? "goal" : togo < 1 ? "inches" : togo > 20.4 ? "a long way" : Math.round(togo);
    const v = { dd: `${["First", "Second", "Third", "Fourth"][m.down - 1]} and ${dist}`, y: this.yard(m.los) };
    this.down = m.down;
    if (m.down === 4) this.say(LIVE, this.cal({}, "!goForIt"), this.odds(0.6) && this.duke("goForIt"));
    else if (m.down === 3) this.say(LIVE, this.cal(v, togo >= 8 ? "thirdLong" : togo <= 2 ? "thirdShort" : "dd"));
    else if (m.los >= 85 && this.odds(0.35)) this.say(LIVE, this.cal(v, "redzone"));
    else if (m.los <= 6 && this.odds(0.5)) this.say(LIVE, this.cal(v, "backedUp"));
    else if (this.odds(0.35)) this.say(LIVE, this.cal(v, this.odds(0.5) ? "dd" : "ddSpot"));
  }

  on_snap() {
    // the play is on: whatever is left about the last one can be cut off, but they do finish
    // what they were chatting about
    if (this.cur && this.cur.pri < BIG) this.cur.pri = CHAT;
    this.queue = this.queue.filter((l) => l.pri === BIG || l.talk);
  }

  on_throw(e) {
    const v = { p: e.qb, q: e.to };
    if (e.hail) this.say(BIG, this.cal(v, "!hail"));
    else if (e.to && e.air >= 20) this.say(LIVE, this.cal(v, "!deep"));
    else if (e.to && this.odds(0.3)) this.say(LIVE, this.cal(v, "throw"));
  }

  on_carry(e) {
    const v = { p: e.name };
    if (e.how === "handoff" && e.qb) this.say(LIVE, this.cal(v, "keeper"));
    else if (e.how === "handoff") { if (this.odds(0.7)) this.say(LIVE, this.cal(v, "run")); }
    else if (e.how === "scramble") this.say(LIVE, this.cal(v, "!scramble"));
    else if (e.how === "catch") this.say(LIVE, this.cal(v, "caught"));
    else if (e.how === "int") { this.turnovers++; this.say(BIG, this.cal(v, "!int")); }
    else if (e.how === "kick") { if (this.odds(0.6)) this.say(LIVE, this.cal(v, "fields")); }
    else if (e.how === "recover") this.say(BIG, this.cal(v, "!scoop"));
  }

  on_broken() { if (this.odds(0.4)) this.say(LIVE, this.cal({}, "!broken")); }
  on_fumble() { this.turnovers += 0.5; this.say(BIG, this.cal({}, "!fumble")); }
  on_blocked(e) { this.say(BIG, this.cal({ p: e.name }, "!block")); }
  on_drop() { this.dropped = true; }
  on_doink() { this.say(BIG, this.cal({}, "!doink")); }

  on_kick(e) {
    if (e.kind === "onside") this.say(BIG, this.cal({}, "!onside"));
    else if (e.kind === "fg" && !this.m.play?.isPAT) this.say(LIVE, this.cal({}, "kickUp"));
  }

  on_fg(e) {
    this.fgSaid = true;
    if (this.m.play?.isPAT) this.say(RESULT, this.cal({}, e.good ? "pat" : "!noPat"));
    else this.say(BIG, this.cal({}, e.good ? "!fg" : "!noFg"));
  }

  // penalties are recorded by name, with only the first word capitalized
  foul(text) { return text.charAt(0) + text.slice(1).toLowerCase(); }

  on_flag(e) {
    if (e.pre) this.say(RESULT, this.cal({ pen: this.foul(e.pre), t: e.team }, "preFlag"), this.odds(0.35) && this.duke("preFlag"));
  }

  on_timeout(e) { this.say(RESULT, this.cal({ t: e.team }, "timeout")); }
  on_twomin() { this.say(RESULT, this.cal({}, "twoMin"), this.duke("twoMin")); }
  on_injury(e) { this.injury = e.name.replace(/^\S+\s/, ""); }
  on_xf(e) {
    if (e.on) this.say(CHAT, this.cal({ p: e.who }, "zoneIn"), this.odds(0.5) && this.duke("zone"));
    else if (this.odds(0.6)) this.say(CHAT, this.cal({ p: e.who }, "zoneOut"));
  }

  on_quarter(e) {
    if (this.m.phase === "final") return;
    if (e.q === 2) this.say(RESULT, this.cal({}, "half"), this.score(), this.halfTalk());
    else if (e.q >= 4) this.say(BIG, this.cal({}, "!overtime"));
    else this.say(RESULT, this.cal({}, `quarterEnd${e.q}`), this.score());
  }

  on_phase(e) {
    if (e.phase !== "final") return;
    const sc = this.m.teams.map((t) => t.score);
    if (sc[0] === sc[1]) { this.say(BIG, this.cal({}, "!tie")); return; }
    const w = sc[0] > sc[1] ? 0 : 1, by = Math.abs(sc[0] - sc[1]);
    this.say(BIG, this.cal({ t: w }, by <= 3 ? "!finalClose" : "!final"), this.cal({ a: sc[w], b: sc[1 - w] }, "finalScore"), this.duke(by <= 3 ? "finalClose" : by >= 17 ? "finalRout" : "final"));
  }

  halfTalk() { return this.duke(Math.abs(this.m.teams[0].score - this.m.teams[1].score) <= 8 ? "halfClose" : "halfFar"); }

  // ---------------------------------------------------------------- after the play
  on_call(c) {
    if (this.m.phase === "final" && !c.scored) return;
    const lines = c.play === "kickoff" || c.play === "punt" ? this.kickLines(c) : c.play === "fg" ? this.fgLines(c) : this.playLines(c);
    if (!lines) return;
    const [pri, first, ...rest] = lines;
    if (this.injury) { rest.unshift(this.cal({ p: this.injury }, "hurt")); this.injury = null; }
    else if (!rest.filter(Boolean).length && pri < BIG) rest.push(...this.chat(c));
    this.say(pri, first, ...rest);
  }

  td(c, vars, how, duke) {
    const m = this.m, late = m.quarter >= 4 && m.clock < 120 && Math.abs(c.sc[0] - c.sc[1]) <= 8;
    return [BIG, this.cal({ t: c.team, ...vars }, late ? "!tdLate" : "!td", how), this.duke(duke), this.score(c.sc)];
  }

  playLines(c) {
    const g = c.yds, off = c.off;
    if (c.pen && c.penOk) return [RESULT, this.cal({ pen: this.foul(c.pen), t: c.penTeam }, "flag"), this.duke(c.penTeam === off ? "penOff" : "penDef")];
    if (c.two && c.scored && c.team !== off) return [BIG, this.cal({ p: c.who, t: c.team }, "!tdBack"), this.duke("!tdDef"), this.score(c.sc)];
    if (c.two) return c.scored ? [BIG, this.cal({}, "!twoGood"), this.score(c.sc)] : [BIG, this.cal({}, "!twoBad")];
    if (c.kind === "incomplete") this.misses[off]++;
    else if (c.pass && !c.sack) this.misses[off] = 0;
    if (c.who && c.kind !== "incomplete" && !c.sack) this.touch = { p: c.who, n: this.touch.p === c.who ? this.touch.n + 1 : 1 };
    if (c.kind === "td") {
      if (c.team !== off) return this.td(c, { p: c.who }, "!tdBack", "!tdDef");
      return this.td(c, { p: c.pass ? c.qb : c.who, q: c.who, n: g, ...(g >= 40 && { p: c.who }) }, g >= 40 ? "!tdFar" : c.pass ? "!tdPass" : "!tdRun", g >= 40 ? "!tdFar" : c.pass ? "!tdPass" : "!tdRun");
    }
    if (c.kind === "safety") return [BIG, this.cal({}, "!safety"), this.duke("safety")];
    const place = { t: c.poss, y: this.yard(c.los) };
    if (c.kind === "touchback") return [RESULT, this.cal(place, "touchback", "ball")];
    if (c.int || c.fum) return [RESULT, this.cal(place, "ball"), this.duke(c.int ? "int" : "fumble")];
    const last = c.downs ? this.cal(place, "!downs") : null;
    const pri = last ? BIG : RESULT;
    if (c.sack) { this.sacks++; return [pri, this.cal({ p: c.tackler }, c.tackler ? "!sack" : "sackAny"), last || (this.odds(0.8) && this.duke("sack"))]; }
    if (c.kind === "incomplete") {
      const why = c.away ? "away" : this.dropped ? "drop" : c.broken ? "brokenUp" : this.misses[off] >= 3 ? "incRow" : "inc";
      return [pri, this.cal({ p: c.broken }, why), last || (this.odds(why === "drop" ? 0.8 : 0.5) && this.duke(why === "brokenUp" ? "covered" : why === "incRow" ? "inc" : why))];
    }
    if (c.kind === "kneel" || c.kind === "spike") return [RESULT, this.cal({}, c.kind)];
    const fd = c.first && (this.down === 3 ? "firstBig" : "first"), v = { p: c.who, n: Math.abs(g) };
    if (g >= 20) return [BIG, this.cal(v, "!huge"), last || this.duke(c.pass ? "!hugePass" : "!hugeRun")];
    const kind = g < 0 ? "loss" : g === 0 ? "none" : g < 4 ? "short" : g < 12 ? "mid" : "nice";
    const again = g > 0 && this.touch.n >= 3 && this.odds(0.6) && "again";
    const duke = { loss: "loss", none: "none", short: !c.first && "short", mid: "mid", nice: c.pass ? "nicePass" : "niceRun" }[kind];
    return [pri, this.cal(v, kind, again || fd), last || (duke && this.odds(0.5) && this.duke(duke))];
  }

  kickLines(c) {
    const punt = c.play === "punt", recv = 1 - c.off;
    if (c.kind === "td") return this.td(c, { p: c.who }, c.team === recv ? "!tdKick" : "!scoop", "!tdSpecial");
    if (c.kind === "safety") return [BIG, this.cal({}, "!safety")];
    if (c.poss === c.off) return [BIG, this.cal({ t: c.off }, c.onside ? "!onsideGot" : "!kickingTeam"), this.duke("turnAround")];
    const place = { t: c.poss, y: this.yard(c.los) };
    if (c.kind === "touchback") return [RESULT, this.cal(place, "touchback"), ...this.chat(c)];
    if (c.kind === "kick_oob") return [RESULT, this.cal(place, "kickOut"), this.duke("kickOut")];
    if (c.kind === "fair") return [RESULT, this.cal(place, "fair"), ...this.chat(c)];
    if (c.kind === "downed") return [RESULT, this.cal(place, "downed"), punt && c.los <= 10 && this.duke("pinned")];
    if (c.ret >= 35) return [BIG, this.cal({ p: c.who }, "!return"), this.duke("bigReturn")];
    return [RESULT, this.cal(place, "start")];
  }

  fgLines(c) {
    if (c.pat && c.kind === "td") return [BIG, this.cal({}, "!tdBlock"), this.duke("!tdBlock"), this.score(c.sc)];
    if (c.pat) return this.fgSaid ? null : [RESULT, this.cal({}, "!noPat")];
    if (c.kind === "td") return this.td(c, {}, "!tdBlock", "!tdBlock");
    if (c.kind === "safety") return [BIG, this.cal({}, "!safety")];
    if (c.kind === "fg_good") return [RESULT, this.score(c.sc), c.dist >= 48 && this.duke("leg")];
    return [RESULT, this.duke("empty"), this.cal({ t: c.poss }, "ball")];
  }

  // Now and then: something about how the game is going, or just the two of them talking.
  chat(c) {
    const m = this.m;
    if (this.now < this.talkAt || !this.odds(0.6)) return [];
    this.talkAt = this.now + 18;
    for (const t of m.teams) for (const p of t.def.roster) {
      const s = m.pstats.get(p.id);
      for (const [yds, key] of s ? [[s.rYds, "rushing"], [s.recYds, "receiving"]] : []) {
        const n = [200, 150, 125, 100, 75, 50].find((x) => yds >= x), id = p.id + key + n;
        if (!n || this.told.has(id)) continue;
        this.told.add(id);
        return [this.cal({ p: p.last, n }, key)];
      }
    }
    if (this.odds(0.25)) return [this.duke("chat")];
    // what fits the game right now comes first, but not every time
    const gap = Math.abs(c.sc[0] - c.sc[1]), about = [];
    if (m.quarter >= 4 && gap <= 8) about.push("close");
    if (m.quarter >= 3 && gap >= 21) about.push("blowout");
    if (m.drive?.plays >= 7) about.push("drive");
    if (this.misses[c.off] >= 2) about.push("stuck");
    if (this.sacks >= 4) about.push("sacks");
    if (this.turnovers >= 3) about.push("turnovers");
    const left = about.filter((k) => !this.told.has(k + "all"));
    const topic = left.length && this.odds(0.7) ? left[Math.floor(Math.random() * left.length)] : "any";
    // the same joke isn't funny twice: each one only comes up once a game
    const opts = TALK[topic].map((talk, i) => ({ i, talk })).filter((o) => !this.told.has(topic + o.i));
    const o = this.fresh(`talk${topic}`, opts);
    if (!o) return [];
    this.told.add(topic + o.i);
    if (opts.length === 1) this.told.add(topic + "all");
    return o.talk.map(([who, text]) => ({ ...this.spokenLine(who, fillLine(text, {})), talk: true }));
  }

  // A runner in the open with nobody ahead of him: once per play.
  watchRunner() {
    const m = this.m, P = m.play, r = m.ball.holder;
    if (m.phase !== "live" || !P || !r || this.breakaway === P.losZ || r === P.passer && !P.crossedLOS) return;
    const y = m.yfog(r.team, r.z), dir = m.dir[r.team];
    if (y < 45 || y > 88 || r.vz * dir < 4) return;
    for (const o of m.teamBodies(1 - r.team)) if (o.state !== "down" && (o.z - r.z) * dir > -1.5) return;
    this.breakaway = P.losZ;
    this.say(BIG, this.cal({ p: r.rp?.last }, "!clear"));
  }
}
