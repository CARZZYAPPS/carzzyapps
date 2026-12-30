// The commentators: Sully Donovan calls the game and Frankie Monroe, who used to play goal, adds the rest.
// In the code and the recordings Sully is cal and Frankie is duke, like Football's two.
// They only watch: lines are picked from the match's events and from where the puck is, and nothing here
// changes the game or uses its random numbers. What they can say is in commentary-lines.js; Football's
// booth.js does the talking.
//
// Hockey doesn't stop to be talked about. Names and passes are only said when nobody is talking, and
// never late; a big save, a breakaway or a goal cuts anyone off. Jokes start at whistles.
import { Booth as Base, CHAT, LIVE, RESULT, BIG } from "../../football/js/booth.js";
import { CAL, DUKE, TALK, PLAYERS, CLUBS, HOME, AWAY, fillLine } from "./commentary-lines.js";
import { RINK } from "./engine/data.js";
import { FOULS } from "./engine/match.js";

const VERSION = 12; // change it when the recordings change
export const BOOTH = { cal: "Sully Donovan", duke: "Frankie Monroe" };

const NOW = 0.8, SOON = 1.6;    // seconds a call about the puck can wait before it's old news

export class Booth extends Base {
  constructor(audio) {
    super(audio, { who: BOOTH, lines: { cal: CAL, duke: DUKE }, talk: TALK, players: PLAYERS, clubs: CLUBS, home: HOME, away: AWAY, fill: fillLine, voice: { dir: "/games/sports/hockey/voice/", version: VERSION, names: { game: "hockey", rate: { lo: 1.1, hi: 1.2 } } } });
  }

  rosters() { return this.m.teams.map((t) => t.roster); }
  clubName(t) { return this.m.teams[t].name; }
  last(id) { return this.rosters().flat().find((p) => p.id === id)?.last || ""; }
  at(i) { return this.m.bodies[i]?.p?.last || ""; }

  setUp() {
    this.owner = -1;                 // who has the puck
    this.zone = 0; this.inZone = 0;  // the end it's in (-1 or 1, 0 is the middle) and for how many seconds
    this.pressed = false;            // they've said how long it's been in there
    this.quiet = 0; this.gap = 1;    // seconds since anybody spoke, and how long they'll leave it quiet
    this.aloneAt = this.oddAt = this.shotAt = -99;
    this.dukeAt = 0;                 // when Frankie last said something about the play
    this.clock = this.m.clock;
    this.boxes = 0; this.pp = -1;    // penalties so far, and the team with a power play coming
  }

  // ---------------------------------------------------------------- talking
  left() { return this.cur ? this.cur.len - this.cur.t : 0; }
  // About the puck right now: said at once or not at all, and never over somebody.
  call(vars, key) { const l = this.cal(vars, key); if (l) this.say(LIVE, { ...l, soon: NOW }); }
  // What just happened. It can cut off a name but not Frankie, and doesn't wait long.
  result(line, ...more) {
    if (!line || this.queue.some((l) => l.talk) || (this.cur?.pri === CHAT && this.left() > 0.8)) return;
    if (this.cur?.pri === LIVE && this.left() > 0.35) this.cut();
    this.say(RESULT, { ...line, soon: SOON }, ...more);
  }
  // For the biggest moments: even a big line stops in the middle.
  cutIn(...lines) { this.queue = []; this.cut(); this.say(BIG, ...lines); }
  // Frankie, now and then, so there's always more play-by-play than advice
  adds(key, p = 0.4) {
    if (this.now - this.dukeAt < 9 || !this.odds(p)) return null;
    this.dukeAt = this.now;
    return this.duke(key);
  }

  score() {
    const sc = this.m.score, w = sc[0] >= sc[1] ? 0 : 1, a = sc[w], b = sc[1 - w];
    return a === b ? this.cal({ a }, a ? "tied" : "scoreless") : this.cal({ t: w, a, b }, b ? "lead" : "leadZero");
  }

  intro({ resumed, playoff, final }) {
    if (resumed) this.say(RESULT, this.cal({}, "back"), this.score());
    else this.say(BIG, this.cal({ t: 0, u: 1 }, final ? "!welcomeCup" : playoff ? "!welcomePlayoff" : "!welcome"), this.duke(final ? "introCup" : "intro"));
  }

  // ---------------------------------------------------------------- following the puck
  watch(dt) {
    const m = this.m, P = m.puck;
    this.quiet = this.cur || this.queue.length ? 0 : this.quiet + dt;
    if (m.phase !== "live") return;
    const o = P.owner >= 0 ? m.bodies[P.owner] : null, side = o ? o.side : P.side, A = side >= 0 ? m.att(side) : 0;
    const was = this.zone, far = Math.abs(P.z);
    if (far > RINK.BLUE + 0.3) this.zone = Math.sign(P.z); else if (far < RINK.BLUE - 0.3) this.zone = 0;
    if (this.zone !== was) {
      this.inZone = 0; this.pressed = false;
      const loose = !o && !P.pass && this.now - this.shotAt > 1.5;
      if (this.zone && this.zone === A) { if (o) this.call({ p: this.at(o.i) }, "entry"); else if (loose) this.call({}, "dump"); }
      else if (was && was === -A) { if (o) this.call({ p: this.at(o.i) }, "up"); else if (loose) this.call({}, "clear"); }
    }
    this.inZone += dt;
    if (this.zone && this.zone === A && this.inZone > 12 && !this.pressed) { this.pressed = true; this.result(this.cal({}, "!pressure")); }
    if (o && !m.isG(o)) {
      this.rush(o, A);
      // Nobody has said anything for a moment: who has it, what they're up to, or, away from the net, something else.
      if (this.quiet > this.gap) {
        const chat = this.zone !== A ? this.chat() : [];
        if (chat.length) this.say(CHAT, ...chat);
        else if (this.odds(0.6)) this.call({ p: this.at(o.i) }, "name");
        else this.call({}, this.zone === A ? "work" : "mid");
        this.gap = 0.4 + Math.random() * 0.8;
      }
    }
    this.watchClock();
  }

  // Going in on goal with nobody back, or with only one man back and a teammate along.
  rush(o, A) {
    const m = this.m, u = o.z * A;
    if (u < -RINK.BLUE || u > RINK.GOAL - 5 || o.vz * A < 4 || m.emptyNet(1 - o.side)) return;
    const back = m.skaters(1 - o.side).filter((b) => b.z * A > u - 1.2).length;
    if (!back && u > 0 && this.now - this.aloneAt > 8) { this.aloneAt = this.now; this.say(BIG, this.cal({ p: this.at(o.i) }, "!alone")); }
    else if (back === 1 && u > 0 && u < RINK.BLUE + 3 && this.now - this.oddAt > 60 && m.skaters(o.side).some((b) => b !== o && b.z * A > u - 4)) { this.oddAt = this.now; this.result(this.cal({}, "!odd")); }
  }

  // The game clock runs fast, so what's left is also counted in real seconds: that's how long they have to say it.
  real(clock = this.m.clock) { return clock / (this.m.rate || 1); }

  // Every period: when it's getting late, the last minute, and the last few seconds.
  watchClock() {
    const m = this.m, was = this.clock, now = this.clock = m.clock, close = Math.abs(m.score[0] - m.score[1]) <= 1;
    const passed = (at) => was > at && now <= at, o = ["", "first", "second"][m.period], end = 4.5 * (m.rate || 1);
    if (passed(end) && (m.period !== 3 || close)) {
      const line = this.zone && this.zone === m.att(m.puck.owner >= 0 ? m.bodies[m.puck.owner].side : m.puck.side) ? this.cal({}, "!hurry") : m.period < 3 && this.cal({}, "runsOut");
      if (line) this.say(RESULT, { ...line, soon: 1.2 });
    }
    if (o) {
      if (passed(120)) this.say(RESULT, { ...this.cal({ o }, "periodLate"), soon: 4 }, this.real() > 14 && this.odds(0.5) && this.duke("periodLate"));
      if (passed(60) && this.real() > 7) this.say(RESULT, { ...this.cal({ o }, "periodMinute"), soon: 2.5 });
      return;
    }
    if (m.period > 3) { if (!m.cfg?.playoff && passed(60)) this.say(BIG, this.cal({}, "!minuteOT")); return; }
    for (const n of [5, 2]) if (was > n * 60 && now <= n * 60) this.result(this.cal({ n }, "under"));
    if (was > 60 && now <= 60 && close) this.say(BIG, this.cal({}, "!lastMinute"), this.odds(0.5) && this.duke("lastMinute"));
    else if (passed(60)) this.say(RESULT, { ...this.cal({}, "minuteFar"), soon: 4 });
  }

  on_catch(e) {
    const b = this.m.bodies[e.i], far = b.z * this.m.att(e.side);
    if (this.odds(0.8)) this.call({ p: this.at(e.i) }, b.k > 2 && far > RINK.BLUE && far < RINK.BLUE + 6 && this.odds(0.6) ? "point" : "to");
  }
  on_pickup(e) {
    const b = this.m.bodies[e.i];
    if (this.m.isG(b)) { if (b.play && this.odds(0.4)) this.call({ p: this.at(e.i) }, "goalieOut"); }
    else if (this.odds(0.6)) this.call({ p: this.at(e.i) }, "name");
  }
  on_steal(e) { this.call({ p: this.at(e.i) }, "steal"); }
  on_intercept(e) { this.call({ p: this.at(e.i) }, "cut"); }
  on_deke() { if (this.odds(0.35)) this.call({}, "deke"); }
  on_hit(e) {
    if (e.big) this.say(BIG, this.cal({ p: this.last(e.id) }, "!hit"), this.adds("!hit", 0.6));
    else if (this.odds(0.4)) this.call({}, "hit");
  }

  // ---------------------------------------------------------------- shots
  on_shot(e) {
    this.shotAt = this.now;
    if (!this.m.so && this.odds(0.8)) this.result(this.cal({ p: this.last(e.id) }, e.oneTimer ? "!oneTimer" : e.power > 0.45 ? "!slap" : "!shot"));
  }
  on_save(e) {
    if (this.m.so) return;
    const v = { p: this.last(e.id) };
    if (e.great) this.say(BIG, this.cal(v, e.glove ? "!glove" : "!great"), this.adds("!great", 0.6));
    else this.result(this.cal(v, e.v > 28 && this.odds(0.6) ? "!save" : "save"), this.adds("save", 0.2));
  }
  on_rebound() { if (this.odds(0.5)) this.result(this.cal({}, "!rebound")); }
  on_post() { if (!this.m.so) this.say(BIG, this.cal({}, "!post"), this.adds("!post", 0.7)); }
  on_wide() { if (!this.m.so && this.odds(0.7)) this.result(this.cal({}, "wide"), this.adds("wide", 0.2)); }
  on_block(e) { if (!this.m.so) this.result(this.cal({ p: this.last(e.id) }, "block"), this.adds("block", 0.25)); }

  on_goal(e) {
    const m = this.m, s = e.side, up = m.score[s] - m.score[1 - s], v = { p: this.last(e.id) };
    if (m.isOT) { this.cutIn(this.cal(v, "!goalOT"), this.duke("!goalOT")); return; }
    const late = e.period === 3 && e.clock < 200 && (up === 0 || up === 1);
    const how = e.n === 3 ? "!hat" : e.n === 4 ? "!four" : e.en ? "!goalEN" : e.sh ? "!goalSH" : up === 0 ? "!goalTie" : late ? "!goalLead"
      : e.pp ? "!goalPP" : e.oneTimer && this.odds(0.7) ? "!goalOne" : e.d > 22 ? "!goalFar" : e.n === 2 ? "!second" : up === 1 ? "!goalLead" : null;
    const duke = ["!hat", "!goalEN", "!goalSH", "!goalPP", "!goalOne"].includes(how) ? how : "!goal";
    this.dukeAt = this.now;
    this.cutIn(this.cal(v, late ? "!goalLate" : s === 1 && this.odds(0.35) ? "!goalAway" : "!goal", how), this.duke(duke), e.as?.length ? this.cal({ q: this.last(e.as[0]) }, "assist") : null, this.score());
  }
  // The replay of a goal is on: Frankie talks over it, once Sully is done.
  replay() { if (this.m && this.mode !== "off") this.queue.push({ ...this.duke("replay"), pri: CHAT, until: this.now + 5 }); }

  // ---------------------------------------------------------------- whistles
  on_whistle(e) {
    if (e.why === "penalty" || e.pen) return;
    const duke = e.why !== "dead" && this.adds(e.why, 0.4);
    this.result(this.cal({}, e.why), ...(duke ? [duke] : this.chat()));
  }
  on_delayed() { this.result(this.cal({}, "arm")); }
  on_penalty(e) {
    this.boxes++; this.pp = 1 - e.side;
    this.say(RESULT, this.cal({ p: this.last(e.id), pen: FOULS[e.kind].toLowerCase() }, "penalty"), this.odds(0.7) && this.duke(e.kind === "delay" ? "delay" : "penalty"));
  }
  // Only the last man out of the box makes it even. Until then somebody still has the extra man.
  on_boxOpen(e) {
    if (e.us === e.them) this.result(this.cal({}, e.us < 5 && !this.m.isOT ? "killedFour" : "killed"), this.adds("killed", 0.5));
    else this.result(this.cal({ t: e.us > e.them ? e.side : 1 - e.side }, "extraMan"));
  }
  on_faceoff(e) {
    this.zone = 0; this.inZone = 0;
    if (e.first) return;
    if (this.pp >= 0 && this.m.onPP(this.pp)) { const t = this.pp; this.pp = -1; if (!this.cur) { this.say(RESULT, this.cal({ t }, Math.abs(this.m.strength(0) - this.m.strength(1)) > 1 ? "powerPlayTwo" : "powerPlay"), this.adds("powerPlay")); return; } }
    if (this.cur || this.queue.length) return;
    // a draw with next to nothing on the clock: that's all that matters
    const n = [5, 10, 20, 30].find((x) => this.m.clock <= x);
    if (n) { this.say(RESULT, this.cal({ n }, "seconds")); return; }
    const chat = this.chat();
    if (chat.length) this.say(RESULT, ...chat); else if (this.odds(0.6)) this.call({}, "faceoff");
  }
  on_foWin(e) { if (this.odds(0.8)) this.call({ p: this.last(e.id) }, "draw"); }
  on_pull(e) { if (e.out) this.say(BIG, this.cal({}, "!pulled"), this.odds(0.5) && this.duke("pulled")); }

  // ---------------------------------------------------------------- periods
  on_period(e) {
    const gap = Math.abs(this.m.score[0] - this.m.score[1]);
    if (e.period === 3) this.cutIn(this.cal({}, "!period3"), this.duke("overtime"));
    else if (e.period > 3) this.cutIn(this.cal({}, "periodMore"));
    else this.cutIn(this.cal({}, `period${e.period}`), this.score(), gap <= 1 ? this.duke("close") : gap >= 3 ? this.duke("far") : null);
  }
  on_periodStart(e) { this.clock = this.m.clock; this.cutIn(this.cal({}, e.period > 3 ? "!startOT" : `start${e.period}`)); }

  on_shootout() { this.first = true; this.cutIn(this.cal({}, "!shootout"), this.duke("shootout")); }
  on_attempt(e) {
    if (this.first) { this.first = false; return; }      // they're still talking about the shootout
    if (this.left() > 1.5) this.cut();
    this.queue = [];
    this.say(RESULT, { ...this.cal({ p: this.last(e.id) }, "attempt"), soon: 2 });
  }
  on_soResult(e) { this.cutIn(this.cal({ p: this.last(e.id) }, e.good ? "!soGood" : "!soBad"), this.odds(0.6) && this.duke(e.good ? "soGood" : "soBad")); }

  on_final(e) {
    const sc = this.m.score, w = e.winner, a = sc[w], b = sc[1 - w], by = a - b;
    this.cutIn(this.cal({ t: w }, e.so ? "!finalSO" : e.ot ? "!finalOT" : by === 1 ? "!finalClose" : "!final"), this.cal({ a, b }, b ? "finalScore" : "finalZero"),
      this.duke(!b ? "finalZero" : by === 1 ? "finalClose" : by >= 4 ? "finalRout" : "final"));
  }

  // ---------------------------------------------------------------- filling the time
  // Something to talk about at a whistle: a number worth knowing, or the two of them just talking.
  chat() {
    const m = this.m;
    if (this.now < this.talkAt || this.real() < 12 || !this.odds(0.7)) return [];      // no stories as time runs out
    this.talkAt = this.now + 20;
    const saves = [0, 1].map((s) => { const g = !m.pulled[s] && m.goalie(s).p; return [g, g ? m.stats[g.id]?.sv || 0 : 0]; });
    const fact = (id, n, list, line) => { const k = list.find((x) => n >= x && n < x + 3); if (!k || this.told.has(id + k)) return null; this.told.add(id + k); return [line(k)]; };
    for (const s of [0, 1]) {
      const [g, sv] = saves[s];
      const f = fact(`saves${s}`, sv, [10, 15, 20, 25, 30, 35], (n) => this.cal({ p: g.last, n }, "saves")) || fact(`shots${s}`, m.tstats[s].shots, [10, 15, 20, 25, 30, 35, 40], (n) => this.cal({ t: s, n }, "shots"));
      if (f) return f;
    }
    if (this.odds(0.25)) return [this.duke("chat")];
    // what fits the game right now comes first, but not every time
    const gap = Math.abs(m.score[0] - m.score[1]), goals = m.score[0] + m.score[1], about = [];
    if (m.period >= 3 && gap <= 1) about.push("close");
    if (m.period >= 2 && gap >= 4) about.push("blowout");
    if (saves[0][1] + saves[1][1] >= 25 && goals <= 4) about.push("goalies");
    if (this.boxes >= 5) about.push("penalties");
    if (goals >= 8) about.push("goals");
    const left = about.filter((k) => !this.told.has(k + "all"));
    return this.exchange(left.length && this.odds(0.7) ? left[Math.floor(Math.random() * left.length)] : "any");
  }
}
