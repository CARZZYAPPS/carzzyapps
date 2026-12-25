// The commentators: Cal Whitlock calls the plays and Duke Marlow adds the analysis.
// They only watch: lines are picked from the engine's events ("call" after every play,
// "carry", "throw", ... during it) and nothing here changes the game or uses its random
// numbers. What they can say is in commentary-lines.js; the recordings are played by
// voice.js, and every line is also shown as a caption.
//
// They must never give away what only one side knows (the play called, hot routes, an
// onside kick before it's kicked): both players of an online game hear them.
import { h, mount } from "./ui/dom.js";
import { CAL, DUKE, PLAYERS, CLUBS, HOME, AWAY, LISTS, fillLine } from "./commentary-lines.js";
import { Voice } from "./voice.js";

export const BOOTH = { cal: "Cal Whitlock", duke: "Duke Marlow" };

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
    this.last = {};      // the last wording used for each kind of line
  }

  // vol: the commentators' volume (the game's own volume comes on top of it)
  configure({ mode, vol }) {
    this.vol = vol;
    this.voice.setGain(vol * 1.15);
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
    if (this.cur) {
      const c = this.cur.pri;
      if (pri < RESULT && pri <= c) return;
      // a result lets the call of the play finish; a big moment doesn't wait for anything
      if (c === CHAT || (pri === BIG && c < BIG)) this.cut();
    }
    this.queue = this.queue.filter((l) => l.pri >= pri && l.pri >= RESULT);
    lines.forEach((l, i) => this.queue.push({ ...l, pri: i ? CHAT : pri, until: this.now + (i ? 14 : 5) }));
  }

  start(m, opts = {}) {
    this.stop();
    this.m = m;
    this.mark();
    this.load();
    this.injury = null; this.dropped = false; this.breakaway = null; this.fgSaid = false; this.statAt = 0;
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

  // A line: one of the wordings for each key, one after the other, never the same wording
  // twice in a row. vars: p and q are last names, t, u and club are team numbers (0 or 1).
  line(who, lines, vars, keys) {
    const v = { ...vars };
    for (const k of ["p", "q"]) if (k in v) v[k] = { cap: v[k] || "", say: this.spoken(v[k]) };
    for (const k of ["t", "u", "club"]) if (v[k] != null) v[k] = this.club(v[k]);
    const pieces = [];
    for (const key of keys) {
      if (!key) continue;
      const opts = lines[key].map((tpl, i) => ({ i, p: fillLine(tpl, v) })).filter((o) => o.p);
      const id = who + key;
      const fresh = opts.length > 1 ? opts.filter((o) => o.i !== this.last[id]) : opts;
      if (!fresh.length) continue;
      const o = fresh[Math.floor(Math.random() * fresh.length)];
      this.last[id] = o.i;
      pieces.push(...o.p);
    }
    if (!pieces.length) return null;
    return { who, pieces, text: pieces.map((p) => p.cap).join(" ") };
  }

  cal(vars, ...keys) { return this.line("cal", CAL, vars, keys); }
  duke(key, vars = {}) { return this.line("duke", DUKE, vars, [key]); }

  // where the ball is, for the team that has it
  spot(y) {
    y = Math.round(y);
    return y === 50 ? "at midfield" : y < 50 ? `at their own ${Math.max(1, y)}` : `at the opposing ${Math.max(1, 100 - y)}`;
  }

  score(sc = this.m.teams.map((t) => t.score)) {
    if (sc[0] === sc[1]) return this.cal({ b: sc[0] }, sc[0] ? "tied" : "scoreless");
    const w = sc[0] > sc[1] ? 0 : 1;
    return this.cal({ t: w, a: sc[w], b: sc[1 - w] }, "lead");
  }

  intro({ resumed, playoff, final, weather }) {
    if (resumed) { this.say(RESULT, this.cal({}, "back"), this.score()); return; }
    this.say(RESULT, this.cal({ city: this.m.teams[0].def.city, t: 0, u: 1 }, final ? "!welcomeCup" : playoff ? "!welcomePlayoff" : LISTS.city.includes(this.m.teams[0].def.city) ? "welcome" : "welcomeAny"),
      this.duke(["rain", "snow", "wind"].includes(weather) ? weather : "intro"));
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
    if (e.kind === "kickoff") { if (this.odds(0.5)) this.say(LIVE, this.cal({ t }, "kickoff")); return; }
    if (e.kind === "punt") { this.say(LIVE, this.cal({ t }, "punting")); return; }
    if (e.kind === "fg") {
      if (!P.isPAT) this.say(LIVE, this.cal({ t, n: P.fgDist }, P.fgDist < 19 ? "tryShort" : "tryFg"), P.fgDist >= 48 && this.duke("longFg"));
      return;
    }
    if (P.isTwoPt || m.patPending) { this.say(LIVE, this.cal({ t }, "!goForTwo")); return; }
    const togo = m.fdYfog - m.los;
    const dist = m.fdYfog >= 100 ? "goal" : togo < 1 ? "inches" : togo > 20.4 ? "a long way" : Math.round(togo);
    const dd = `${["First", "Second", "Third", "Fourth"][m.down - 1]} and ${dist}`;
    if (m.down === 4) this.say(LIVE, this.cal({ dd4: dd }, "!goForIt"), this.odds(0.5) && this.duke("goForIt"));
    else if (m.down === 3 || this.odds(0.35)) this.say(LIVE, this.cal({ dd, spot: this.spot(m.los) }, "down"));
  }

  on_snap() {
    // the play is on: whatever is left about the last one can be cut off
    if (this.cur && this.cur.pri < BIG) this.cur.pri = CHAT;
    this.queue = this.queue.filter((l) => l.pri === BIG);
  }

  on_throw(e) {
    const v = { p: e.qb, q: e.to };
    if (e.hail) this.say(BIG, this.cal(v, "!hail"));
    else if (e.to && e.air >= 20) this.say(LIVE, this.cal(v, "deep"));
    else if (e.to && this.odds(0.4)) this.say(LIVE, this.cal(v, "throw"));
  }

  on_carry(e) {
    const v = { p: e.name };
    if (e.how === "handoff" && e.qb) this.say(LIVE, this.cal(v, "keeper"));
    else if (e.how === "handoff") { if (this.odds(0.6)) this.say(LIVE, this.cal(v, "run")); }
    else if (e.how === "scramble") this.say(LIVE, this.cal(v, "!scramble"));
    else if (e.how === "catch") this.say(LIVE, this.cal(v, "caught"));
    else if (e.how === "int") this.say(BIG, this.cal(v, "!int"));
    else if (e.how === "kick") { if (this.odds(0.6)) this.say(LIVE, this.cal(v, "fields")); }
    else if (e.how === "recover") this.say(BIG, this.cal(v, "!scoop"));
  }

  on_broken() { if (this.odds(0.4)) this.say(LIVE, this.cal({}, "!broken")); }
  on_fumble() { this.say(BIG, this.cal({}, "!fumble")); }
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
    else this.say(RESULT, this.cal({ quarter: ["first", "second", "third"][e.q - 1] }, "quarterEnd"), this.score());
  }

  on_phase(e) {
    if (e.phase !== "final") return;
    const sc = this.m.teams.map((t) => t.score);
    if (sc[0] === sc[1]) { this.say(BIG, this.cal({}, "!tie")); return; }
    const w = sc[0] > sc[1] ? 0 : 1, by = Math.abs(sc[0] - sc[1]);
    this.say(BIG, this.cal({ t: w, a: sc[w], b: sc[1 - w] }, "!final"), this.duke(by <= 3 ? "finalClose" : by >= 17 ? "finalRout" : "final"));
  }

  halfTalk() {
    const [a, b] = this.m.teams.map((t) => t.stats);
    if (a.turnovers !== b.turnovers) return this.duke("halfTurnovers", { club: a.turnovers > b.turnovers ? 0 : 1 });
    if (a.totYds !== b.totYds) return this.duke("halfYards", { club: a.totYds > b.totYds ? 0 : 1 });
    return this.duke("halfEven");
  }

  // ---------------------------------------------------------------- after the play
  on_call(c) {
    if (this.m.phase === "final" && !c.scored) return;
    const lines = c.play === "kickoff" || c.play === "punt" ? this.kickLines(c) : c.play === "fg" ? this.fgLines(c) : this.playLines(c);
    if (!lines) return;
    const [pri, first, ...rest] = lines;
    if (this.injury) { rest.unshift(this.cal({ p: this.injury }, "hurt")); this.injury = null; }
    else if (!rest.filter(Boolean).length && pri < BIG) rest.push(...this.stat(c));
    this.say(pri, first, ...rest);
  }

  td(c, vars, how, duke) { return [BIG, this.cal({ t: c.team, ...vars }, "!td", how), this.duke(duke), this.score(c.sc)]; }

  playLines(c) {
    const g = c.yds, off = c.off;
    if (c.pen && c.penOk) return [RESULT, this.cal({ pen: this.foul(c.pen), t: c.penTeam }, "flag"), this.duke(c.penTeam === off ? "penOff" : "penDef")];
    if (c.two) return c.scored ? [BIG, this.cal({}, "!twoGood"), this.score(c.sc)] : [BIG, this.cal({}, "!twoBad")];
    if (c.kind === "td") {
      if (c.team !== off) return this.td(c, { p: c.who }, "!tdBack", "tdDef");
      const duke = g >= 40 ? "tdFar" : c.pass ? "tdPass" : "tdRun";
      return c.pass ? this.td(c, { p: c.qb, q: c.who, n: g }, g > 1 ? "!tdPass" : "!tdPass1", duke) : this.td(c, { p: c.who, n: g }, g > 1 ? "!tdRun" : "!tdRun1", duke);
    }
    if (c.kind === "safety") return [BIG, this.cal({}, "!safety"), this.duke("safety")];
    const place = { t: c.poss, spot: this.spot(c.los) };
    if (c.kind === "touchback") return [RESULT, this.cal(place, "touchback", "ball")];
    if (c.int || c.fum) return [RESULT, this.cal(place, "ball"), this.duke(c.int ? "int" : "fumble")];
    const last = c.downs ? this.cal(place, "!downs") : null;
    const pri = last ? BIG : RESULT;
    if (c.sack) return [pri, this.cal({ p: c.tackler }, c.tackler ? "!sack" : "sackAny"), last || (this.odds(0.6) && this.duke("sack"))];
    if (c.kind === "incomplete") {
      const why = c.away ? "away" : this.dropped ? "drop" : c.broken ? "brokenUp" : "inc";
      return [pri, this.cal({ p: c.away ? c.qb : why === "brokenUp" ? c.broken : c.rec }, why), last || (this.odds(0.3) && this.duke(why === "brokenUp" ? "covered" : why))];
    }
    if (c.kind === "kneel" || c.kind === "spike") return [RESULT, this.cal({ p: c.qb }, c.kind)];
    const fd = c.first && "first", v = { p: c.who, n: Math.abs(g) };
    if (g >= 20) return [BIG, this.cal(v, "!huge", fd), last || this.duke(c.pass ? "hugePass" : "hugeRun")];
    const kind = g < 0 ? "loss" : g === 0 ? "none" : g < 4 ? "short" : g < 12 ? "mid" : "nice";
    const duke = { loss: "loss", none: "none", short: !c.first && "short", nice: c.pass ? "nicePass" : "niceRun" }[kind];
    return [pri, this.cal(v, kind, fd), last || (duke && this.odds(0.4) && this.duke(duke))];
  }

  kickLines(c) {
    const punt = c.play === "punt", recv = 1 - c.off;
    if (c.kind === "td") return this.td(c, { p: c.who }, c.team === recv ? (punt ? "!tdPunt" : "!tdKick") : "!scoop", "tdSpecial");
    if (c.kind === "safety") return [BIG, this.cal({}, "!safety")];
    if (c.poss === c.off) return [BIG, this.cal({ t: c.off }, c.onside ? "!onsideGot" : "!kickingTeam"), this.duke("turnAround")];
    const place = { t: c.poss, spot: this.spot(c.los) };
    if (c.kind === "touchback") return [RESULT, this.cal(place, "touchback", "start")];
    if (c.kind === "kick_oob") return [RESULT, this.cal(place, "kickOut", "start"), this.duke("kickOut")];
    if (c.kind === "fair") return [RESULT, this.cal(place, "fair")];
    if (c.kind === "downed") return [RESULT, this.cal(place, "downed"), punt && c.los <= 10 && this.duke("pinned")];
    if (c.ret >= 35) return [BIG, this.cal({ ...place, p: c.who, n: c.ret }, "!return", "start"), this.duke("bigReturn")];
    return [RESULT, this.cal(place, "start")];
  }

  fgLines(c) {
    if (c.pat) return this.fgSaid ? null : [RESULT, this.cal({}, "!noPat")];
    if (c.kind === "td") return this.td(c, {}, "!tdBlock", "tdBlock");
    if (c.kind === "safety") return [BIG, this.cal({}, "!safety")];
    if (c.kind === "fg_good") return [RESULT, this.score(c.sc), c.dist >= 48 && this.duke("leg")];
    return [RESULT, this.cal({ t: c.poss, spot: this.spot(c.los) }, "ball"), this.duke("empty")];
  }

  // Now and then, something about how the game is going.
  stat(c) {
    const m = this.m;
    if (this.now < this.statAt || !this.odds(0.35)) return [];
    this.statAt = this.now + 40;
    const picks = [];
    for (const t of m.teams) for (const p of t.def.roster) {
      const s = m.pstats.get(p.id);
      if (!s) continue;
      if (s.rYds >= 50) picks.push(this.cal({ p: p.last, n: s.rYds }, "rushing"));
      if (s.recYds >= 50) picks.push(this.cal({ p: p.last, n: s.recYds }, "receiving"));
    }
    if (m.teams.some((t) => (t.stats.sacksBy || 0) >= 4)) picks.push(this.duke("sacks"));
    if (m.quarter === 4 && m.clock < 180 && Math.abs(c.sc[0] - c.sc[1]) <= 8) picks.push(this.cal({}, "close"));
    if (m.drive?.plays >= 7) picks.push(this.duke("longDrive"));
    if (!picks.length || this.odds(0.3)) picks.push(this.duke("chat"));
    return [picks[Math.floor(Math.random() * picks.length)]];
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
