// The commentators: Cal Whitlock calls the plays and Duke Marlow adds the analysis.
// They only watch: lines are written from the engine's events ("call" after every play,
// "carry", "throw", ... during it) and nothing here changes the game or uses its random
// numbers. Lines are spoken with the device's own voices and shown as captions.
//
// They must never give away what only one side knows (the play called, hot routes, an
// onside kick before it's kicked): both players of an online game hear them.
import { h, mount } from "./ui/dom.js";
import { ordinal, fmtClock } from "./engine/util.js";

export const BOOTH = ["Cal Whitlock", "Duke Marlow"];
const CAL = 0, DUKE = 1;

// How much a line matters. A line cuts off one that matters less; BIG cuts off anything but another BIG.
const CHAT = 0, LIVE = 1, RESULT = 2, BIG = 3;

const CAPTION_HOLD = 0.7;  // seconds a caption stays after its line ends
const CROWD_DUCK = 0.6;    // crowd volume while they talk

const yd = (n) => `${Math.abs(n)} yard${Math.abs(n) === 1 ? "" : "s"}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// seconds it takes to say (or read) a line
const lengthOf = (text) => 0.9 + text.split(/\s+/).length * 0.33;

export class Booth {
  constructor(audio) {
    this.audio = audio;
    this.el = document.getElementById("booth");
    this.synth = window.speechSynthesis && window.SpeechSynthesisUtterance ? window.speechSynthesis : null;
    this.mode = "voice"; this.vol = 1;
    this.voices = null;
    this.unlocked = false;
    this.m = null;       // the game they're watching, or null
    this.queue = [];
    this.cur = null;     // the line being said
    this.now = 0;
    this.last = {};      // the last wording used for each kind of line
    if (this.synth) {
      this.pickVoices();
      // browsers often load their voices a moment after the page
      this.synth.addEventListener?.("voiceschanged", () => this.pickVoices());
    }
  }

  // ---------------------------------------------------------------- voices
  // Two English voices that live on the device. Voices that work by sending the words
  // to a server are skipped: lines include player names people typed in.
  pickVoices() {
    const all = this.synth.getVoices().filter((v) => v.localService && /^en\b/i.test(v.lang.replace("_", "-")));
    if (!all.length) { this.voices = null; return; }
    const score = (v) => (/^en[-_]US/i.test(v.lang) ? 4 : 0) + (/natural|premium|enhanced|neural/i.test(v.name) ? 6 : 0)
      + (/\b(alex|aaron|evan|nathan|tom|david|mark|guy|daniel|arthur|male)\b/i.test(v.name) ? 5 : 0)
      // macOS also lists joke voices
      - (/albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|eloquence|espeak/i.test(v.name) ? 10 : 0);
    const best = all.map((v, i) => ({ v, s: score(v) - i * 0.001 })).sort((a, b) => b.s - a.s).map((o) => o.v);
    this.voices = [best[0], best[1] || best[0]];
  }

  // Phones only allow speech once some has been started by a touch or key press.
  unlock() {
    if (this.unlocked || !this.synth || this.mode !== "voice" || !navigator.userActivation?.hasBeenActive && navigator.userActivation) return;
    this.unlocked = true;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    try { this.synth.speak(u); } catch { /* captions still work */ }
  }

  // volume: the game's own volume; own: the commentators' share of it
  configure({ mode, volume, own }) {
    this.vol = Math.min(1, volume * 1.4) * own;
    if (mode === this.mode) return;
    this.mode = mode;
    this.mark();
    this.hush();
  }

  canSpeak() { return this.mode === "voice" && this.vol > 0 && !!this.voices; }

  // ---------------------------------------------------------------- talking
  // lines: [who, text] pairs said one after the other. Everything after the first is
  // extra, dropped as soon as something new happens.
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
    lines.forEach(([who, text], i) => this.queue.push({ who, text, pri: i ? CHAT : pri, big: pri === BIG, until: this.now + (i ? 14 : 5) }));
  }

  start(m, opts = {}) {
    this.stop();
    this.m = m;
    this.mark();
    this.injury = null; this.dropped = false; this.breakaway = null; this.fgSaid = false; this.statAt = 0;
    this.intro(opts);
  }

  // Stops watching: nothing more is said.
  stop() { this.hush(); this.m = null; this.mark(); }

  hush() { this.queue = []; this.cut(); this.hide(); }

  cut() {
    const was = this.cur;
    this.cur = null;
    if (was?.spoken) try { this.synth.cancel(); } catch { /* */ }
  }

  begin(line) {
    this.cur = line;
    line.t = 0;
    line.len = lengthOf(line.text);
    line.spoken = this.canSpeak();
    mount(this.el, h("b", null, BOOTH[line.who]), h("span", null, line.text));
    this.el.classList.toggle("duke", line.who === DUKE);
    this.hold = 0;
    if (!line.spoken) return;
    const u = new SpeechSynthesisUtterance(line.text);
    const same = this.voices[0] === this.voices[1];
    u.voice = this.voices[line.who];
    u.lang = u.voice.lang;
    u.volume = this.vol;
    // Cal speeds up and gets louder on big plays; Duke is lower and slower
    u.rate = line.who === CAL ? (line.big ? 1.22 : 1.12) : 1.02;
    u.pitch = line.who === CAL ? (line.big ? 1.25 : 1.05) : same ? 0.7 : 0.9;
    u.onend = u.onerror = () => { line.done = true; };
    line.u = u; // kept so the browser doesn't drop it (and its onend) mid-line
    // speaking in the same moment as a cancel() loses the line in some browsers
    setTimeout(() => {
      if (this.cur !== line) return;
      try { this.synth.speak(u); } catch { line.spoken = false; }
    }, 50);
  }

  hide() { this.hold = 0; this.el.classList.add("hidden"); }

  // gp-booth on <html>: captions can come up, so the play calling leaves room for them
  mark() { document.documentElement.classList.toggle("gp-booth", !!this.m && this.mode !== "off"); }

  // watching: the game is on (not paused, not a replay). top: a box covers the bottom of the screen.
  update(dt, { inGame, watching, top }) {
    this.now += dt;
    if (this.m && watching) this.watchRunner();
    const c = this.cur;
    if (c) {
      c.t += dt;
      // some browsers never say a line has ended, so it can't last forever either
      if (c.spoken ? c.done || c.t > c.len * 2.2 + 2 : c.t > c.len) { this.cur = null; this.hold = CAPTION_HOLD; }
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
  // One of several wordings, never the same twice in a row.
  one(key, ...opts) {
    let i = Math.floor(Math.random() * opts.length);
    if (opts.length > 1 && i === this.last[key]) i = (i + 1) % opts.length;
    this.last[key] = i;
    return opts[i];
  }

  odds(p) { return Math.random() < p; }
  team(t) { return `the ${this.m.teams[t].def.name}`; }
  Team(t) { return `The ${this.m.teams[t].def.name}`; }

  // where the ball is: "their own 25", "the Hounds 40", "midfield"
  spot(team, y) {
    y = Math.round(y);
    return y === 50 ? "midfield" : y < 50 ? `their own ${y}` : `the ${this.m.teams[1 - team].def.name} ${100 - y}`;
  }

  scoreLine(sc = this.m.teams.map((t) => t.score)) {
    if (sc[0] === sc[1]) return `We're tied at ${sc[0]}.`;
    const a = sc[0] > sc[1] ? 0 : 1;
    return `${this.Team(a)} lead, ${sc[a]} to ${sc[1 - a]}.`;
  }

  intro({ resumed, playoff, final, weather }) {
    const T = this.m.teams;
    if (resumed) {
      this.say(RESULT, [CAL, `Welcome back to ${T[0].def.city}. ${this.m.teams[0].score + this.m.teams[1].score ? this.scoreLine() : "Still no score."}`]);
      return;
    }
    const sky = {
      rain: "That ball is going to be slick today. Whoever holds on to it wins this one.",
      snow: "Look at that snow! Footing is going to be a problem for everybody.",
      wind: "Watch that wind. It'll push around the kicks and the deep balls.",
    }[weather];
    this.say(RESULT,
      [CAL, final ? `Welcome to the Carzzy Cup! ${this.Team(1)} against ${this.team(0)}, winner takes it all.`
        : playoff ? `It's playoff football! ${this.Team(1)} visit ${this.team(0)}, and the loser goes home.`
          : `Welcome to ${T[0].def.city}, where ${this.team(0)} host ${this.team(1)}. I'm ${BOOTH[CAL]}, with ${BOOTH[DUKE]}.`],
      [DUKE, sky || this.one("intro", "Two hungry teams, Cal. I can't wait for this one.", "Win the line of scrimmage and you win this game. Simple as that.", "I've had this one circled all week, Cal.")]);
  }

  // ---------------------------------------------------------------- the events
  onEvents(events) {
    if (!this.m || this.mode === "off") return;
    for (const e of events) this[`on_${e.t}`]?.(e);
  }

  on_coin(e) { this.say(RESULT, [CAL, `It's ${e.result}. ${this.Team(e.winner)} win the toss.`]); }

  // Lined up: the down and distance, or the kick coming up.
  on_setup(e) {
    const m = this.m, P = m.play;
    if (!P) return;
    this.dropped = false; this.breakaway = null; this.fgSaid = false;
    if (e.kind === "kickoff") {
      if (this.odds(0.5)) this.say(LIVE, [CAL, `${this.Team(P.off)} will kick it away.`]);
      return;
    }
    if (e.kind === "punt") { this.say(LIVE, [CAL, this.one("punt", `${this.Team(P.off)} will punt it away.`, `Here comes the punt team for ${this.team(P.off)}.`)]); return; }
    if (e.kind === "fg") {
      if (!P.isPAT) this.say(LIVE, [CAL, `${this.Team(P.off)} will try a ${P.fgDist}-yard field goal.`], P.fgDist >= 48 && [DUKE, "That's a long way. He'll need all of it."]);
      return;
    }
    if (P.isTwoPt || m.patPending) { this.say(LIVE, [CAL, `${this.Team(P.off)} are going for two!`]); return; }
    const goal = m.fdYfog >= 100, togo = m.fdYfog - m.los;
    const dd = `${ordinal(m.down)} and ${goal ? "goal" : togo < 1 ? "inches" : Math.round(togo)}`;
    if (m.down === 4) this.say(LIVE, [CAL, `They're going for it! ${dd}.`], this.odds(0.5) && [DUKE, "I like the guts. You have to trust your guys here."]);
    else if (m.down === 3 || this.odds(0.35)) this.say(LIVE, [CAL, `${dd} at ${this.spot(P.off, m.los)}.`]);
  }

  on_snap() {
    // the play is on: whatever is left about the last one can be cut off
    if (this.cur && this.cur.pri < BIG) this.cur.pri = CHAT;
    this.queue = this.queue.filter((l) => l.pri === BIG);
  }

  on_throw(e) {
    if (e.hail) this.say(BIG, [CAL, `${e.qb} heaves it toward the end zone!`]);
    else if (e.to && e.air >= 20) this.say(LIVE, [CAL, this.one("deep", `${e.qb} goes deep for ${e.to}!`, `${e.qb} airs it out, looking for ${e.to}!`)]);
    else if (e.to && this.odds(0.4)) this.say(LIVE, [CAL, this.one("throw", `${e.qb} throws.`, `${e.qb} looking for ${e.to}.`, `${e.qb} fires.`)]);
  }

  on_carry(e) {
    if (e.how === "handoff" && e.qb) this.say(LIVE, [CAL, `${e.name} keeps it himself!`]);
    else if (e.how === "handoff") { if (this.odds(0.6)) this.say(LIVE, [CAL, this.one("run", `Handoff to ${e.name}.`, `${e.name} takes the handoff.`, `Here's ${e.name} on the ground.`)]); }
    else if (e.how === "scramble") this.say(LIVE, [CAL, this.one("scr", `${e.name} takes off running!`, `${e.name} pulls it down and goes!`)]);
    else if (e.how === "catch") this.say(LIVE, [CAL, this.one("catch", `Caught by ${e.name}.`, `${e.name} has it.`, `Complete to ${e.name}.`)]);
    else if (e.how === "int") this.say(BIG, [CAL, this.one("int", `Intercepted! ${e.name} picks it off!`, `Picked off! ${e.name} has it!`)]);
    else if (e.how === "kick") { if (this.odds(0.6)) this.say(LIVE, [CAL, `${e.name} fields it.`]); }
    else if (e.how === "recover") this.say(BIG, [CAL, `${e.name} picks it up for ${this.team(e.team)}!`]);
  }

  on_broken() { if (this.odds(0.4)) this.say(LIVE, [CAL, this.one("broken", "Breaks a tackle!", "Shakes him off!", "Still on his feet!")]); }
  on_fumble() { this.say(BIG, [CAL, this.one("fum", "The ball is loose!", "Fumble! It's on the ground!")]); }
  on_blocked(e) { this.say(BIG, [CAL, `It's blocked! ${e.name} got a hand on it!`]); }
  on_drop() { this.dropped = true; }
  on_doink() { this.say(BIG, [CAL, "Off the upright!"]); }

  on_kick(e) {
    if (e.kind === "onside") this.say(BIG, [CAL, "It's an onside kick!"]);
    else if (e.kind === "fg" && !this.m.play?.isPAT) this.say(LIVE, [CAL, "The kick is up."]);
  }

  on_fg(e) {
    const pat = this.m.play?.isPAT;
    this.fgSaid = true;
    if (pat) this.say(RESULT, [CAL, e.good ? "The extra point is good." : "He missed the extra point!"]);
    else this.say(BIG, [CAL, e.good ? this.one("fg", "It's good!", "Right down the middle!", "He got it!") : this.one("nofg", "No good!", "He missed it!")]);
  }

  on_flag(e) {
    if (e.pre) this.say(RESULT, [CAL, `Flag before the snap. ${e.pre} on ${this.team(e.team)}, ${yd(e.yds)}.`], this.odds(0.35) && [DUKE, "You can't give yards away like that."]);
  }

  on_timeout(e) { this.say(RESULT, [CAL, `Timeout, ${this.m.teams[e.team].def.name}.`]); }
  on_twomin() { this.say(RESULT, [CAL, "That's the two-minute warning."], [DUKE, "Now the clock matters as much as the yards."]); }
  on_injury(e) { this.injury = e.name.replace(/^\S+\s/, ""); }
  on_xf(e) {
    if (e.on) this.say(CHAT, [DUKE, this.one("xf", `Watch ${e.who}, Cal. He's in the zone right now!`, `${e.who} is feeling it. He's in the zone!`, `Look out, ${e.who} just got in the zone.`)]);
    else this.say(CHAT, this.odds(0.6) && [DUKE, this.one("xfout", `That cools off ${e.who}. He's out of the zone.`, `That's how you knock ${e.who} out of the zone.`)]);
  }

  on_quarter(e) {
    const m = this.m;
    if (m.phase === "final") return;
    if (e.q === 2) this.say(RESULT, [CAL, `That's the half. ${this.scoreLine()}`], this.halfTalk());
    else if (e.q >= 4) this.say(BIG, [CAL, "We're going to overtime! Next score wins it."]);
    else this.say(RESULT, [CAL, `That's the end of the ${ordinal(e.q)} quarter. ${this.scoreLine()}`]);
  }

  on_phase(e) {
    if (e.phase !== "final") return;
    const sc = this.m.teams.map((t) => t.score);
    if (sc[0] === sc[1]) { this.say(BIG, [CAL, `And it ends in a tie, ${sc[0]} to ${sc[1]}.`]); return; }
    const w = sc[0] > sc[1] ? 0 : 1, by = Math.abs(sc[0] - sc[1]);
    this.say(BIG, [CAL, `That's the ball game! ${this.Team(w)} win it, ${sc[w]} to ${sc[1 - w]}!`],
      [DUKE, by <= 3 ? "What a finish. Both teams left everything out there." : by >= 17 ? "That was a statement, Cal. Total domination." : "They made the big plays when it counted. Good, tough win."]);
  }

  halfTalk() {
    const T = this.m.teams, a = T[0].stats, b = T[1].stats;
    if (a.turnovers !== b.turnovers) return [DUKE, `Turnovers are the story. ${this.Team(a.turnovers > b.turnovers ? 0 : 1)} have to take better care of the ball.`];
    if (a.totYds !== b.totYds) { const t = a.totYds > b.totYds ? 0 : 1; return [DUKE, `${this.Team(t)} are moving the ball, with ${T[t].stats.totYds} total yards. Let's see who adjusts.`]; }
    return [DUKE, "Dead even so far. Somebody has to make a play in the second half."];
  }

  // ---------------------------------------------------------------- after the play
  on_call(c) {
    if (this.m.phase === "final" && !c.scored) return;
    const lines = c.play === "kickoff" || c.play === "punt" ? this.kickLines(c) : c.play === "fg" ? this.fgLines(c) : this.playLines(c);
    if (!lines) return;
    const [pri, first, ...rest] = lines;
    if (this.injury) { rest.unshift([CAL, `And ${this.injury} is down on the field. Let's hope he's all right.`]); this.injury = null; }
    else if (!rest.filter(Boolean).length && pri < BIG) rest.push(this.stat(c));
    this.say(pri, first, ...rest);
  }

  tdLines(c, how, duke) { return [BIG, [CAL, `Touchdown, ${this.m.teams[c.team].def.name}! ${how}`], [DUKE, duke], [CAL, this.scoreLine(c.sc)]]; }

  playLines(c) {
    const g = c.yds, off = c.off;
    if (c.pen && c.penOk) {
      return [RESULT, [CAL, `There's a flag. ${c.pen} on ${this.team(c.penTeam)}.`],
        [DUKE, c.penTeam === off ? this.one("peno", "That's a drive killer.", "They'll have to do it all over again.") : this.one("pend", "You can't hand them free yards.", "That's a big break for the offense.")]];
    }
    if (c.two) return c.scored ? [BIG, [CAL, "They got it! The two-point try is good."], [CAL, this.scoreLine(c.sc)]] : [BIG, [CAL, "No good! The defense stops the two-point try."]];
    if (c.kind === "td") {
      if (c.team !== off) return this.tdLines(c, `${c.who} takes it all the way back!`, "The defense puts points on the board! That can change a whole game.");
      const far = g >= 40;
      return this.tdLines(c, c.pass ? `${c.qb} to ${c.who}, ${yd(g)}!` : `${c.who} runs it in from ${yd(g)} out!`,
        far ? "You are not catching him from behind. What a play!" : c.pass ? this.one("tdp", "Perfect throw, and he finished the job.", "The quarterback put it right where it had to be.") : this.one("tdr", "Give that one to the offensive line. That was a huge hole.", "He wanted that one more than anybody."));
    }
    if (c.kind === "safety") return [BIG, [CAL, `Safety! Two points for ${this.team(1 - c.team)}!`], [DUKE, "Two points and the ball. You can't let that happen."]];
    if (c.int || c.fum) {
      return [RESULT, [CAL, `It's ${this.m.teams[c.team].def.name} ball at ${this.spot(c.poss, c.los)}.`],
        [DUKE, c.int ? this.one("dint", `${c.qb} never saw him. You can't throw that one.`, "He read it the whole way. Great play by the defense.") : this.one("dfum", "You have to protect the football!", "That's just great effort by the defense.")]];
    }
    if (c.kind === "touchback") return [RESULT, [CAL, `Out of the end zone. That's a touchback, and it's ${this.m.teams[c.poss].def.name} ball.`]];
    const last = c.downs ? [CAL, `That's a turnover on downs! ${this.Team(c.poss)} take over.`] : null;
    const pri = last ? BIG : RESULT;
    if (c.sack) {
      return [pri, [CAL, c.tackler ? this.one("sack", `Sacked! ${c.tackler} brings down ${c.qb}.`, `${c.tackler} gets to ${c.qb}! A loss of ${Math.abs(g)}.`) : `${c.qb} goes down for a sack!`],
        last || (this.odds(0.6) && [DUKE, this.one("dsack", "Nobody picked him up. That's a jailbreak.", "He held it too long. You have to get rid of that.")])];
    }
    if (c.kind === "incomplete") {
      const text = c.away ? `${c.qb} throws it away.` : this.dropped ? `Dropped by ${c.rec || "the receiver"}!`
        : c.broken ? `Broken up by ${c.broken}!` : this.one("inc", "Incomplete.", c.rec ? `Incomplete, intended for ${c.rec}.` : "That one falls incomplete.");
      return [pri, [CAL, text], last || (this.odds(0.3) && [DUKE, c.away ? "Smart. Live to play another down." : this.dropped ? "He has to have that one, Cal." : c.broken ? "Tight coverage. There was nowhere to go with it." : "They just weren't on the same page."])];
    }
    if (c.kind === "kneel") return [RESULT, [CAL, `${c.qb} takes a knee.`]];
    if (c.kind === "spike") return [RESULT, [CAL, `${c.qb} spikes it to stop the clock.`]];
    const fd = c.first ? this.one("fd", " First down!", " That moves the chains.", " And that's a first down.") : "";
    let text, duke = null;
    if (g < 0) { text = `${c.who} is stopped for a loss of ${Math.abs(g)}.`; duke = c.tackler && `Great read by ${c.tackler}. He was in the backfield before the play got going.`; }
    else if (g === 0) { text = `No gain for ${c.who}.`; duke = "There was nowhere to go."; }
    else if (g < 4) { text = `${c.who} gets ${yd(g)}.${fd}`; duke = !c.first && "The defense will take that every time."; }
    else if (g < 12) { text = `${this.one("mid", `${c.who} picks up ${g}.`, `A gain of ${g} for ${c.who}.`, `${yd(g)} for ${c.who}.`)}${fd}`; }
    else if (g < 20) { text = `Nice gain for ${c.who}! ${yd(g)}.${fd}`; duke = c.pass ? "He found the soft spot in that coverage." : "Look at that blocking up front!"; }
    else { text = `What a play! ${c.who} goes for ${yd(g)}!${fd}`; duke = c.pass ? "The defense lost him, and they paid for it." : "Once he got to the second level, he was gone."; }
    return [g >= 20 ? BIG : pri, [CAL, text], last || (duke && this.odds(g >= 20 ? 1 : 0.4) && [DUKE, duke])];
  }

  kickLines(c) {
    const punt = c.play === "punt", recv = 1 - c.off;
    if (c.kind === "td") return this.tdLines(c, c.team === recv ? `${c.who} takes the ${punt ? "punt" : "kick"} all the way!` : `${c.who} recovers it and scores!`, "Special teams win football games, Cal!");
    if (c.kind === "safety") return [BIG, [CAL, "Safety! He's down in his own end zone."]];
    if (c.poss === c.off) return [BIG, [CAL, c.onside ? `${this.Team(c.off)} recover the onside kick!` : `${this.Team(c.off)} have the football back!`], [DUKE, "That could turn this whole game around."]];
    const at = this.spot(c.poss, c.los);
    if (c.kind === "touchback") return [RESULT, [CAL, `Touchback. ${this.Team(c.poss)} start at ${at}.`]];
    if (c.kind === "kick_oob") return [RESULT, [CAL, `That kick goes out of bounds. ${this.Team(c.poss)} get it at ${at}.`], [DUKE, "That's just free field position."]];
    if (c.kind === "fair") return [RESULT, [CAL, `Fair catch at ${at}.`]];
    if (c.kind === "downed") return [RESULT, [CAL, `It's down at ${at}.`], punt && c.los <= 10 && [DUKE, "What a punt! They're pinned way back there."]];
    if (c.ret >= 35) return [BIG, [CAL, `What a return! ${c.who} brings it back ${yd(c.ret)}, to ${at}.`], [DUKE, "Great field position. The offense has to cash that in."]];
    return [RESULT, [CAL, `${this.Team(c.poss)} will start at ${at}.`]];
  }

  fgLines(c) {
    if (c.pat) return this.fgSaid ? null : [RESULT, [CAL, "The extra point is no good."]];
    if (c.kind === "td") return this.tdLines(c, "They return the blocked kick!", "You will not see that very often!");
    if (c.kind === "safety") return [BIG, [CAL, "Safety!"]];
    if (c.kind === "fg_good") return [RESULT, [CAL, `${c.kicker} hits it from ${c.dist}. ${this.scoreLine(c.sc)}`], c.dist >= 48 && [DUKE, "What a leg! That had room to spare."]];
    return [RESULT, [CAL, `${this.Team(c.poss)} take over at ${this.spot(c.poss, c.los)}.`], [DUKE, "They came away with nothing. That one hurts."]];
  }

  // Now and then, something about how the game is going.
  stat(c) {
    const m = this.m;
    if (this.now < this.statAt || !this.odds(0.35)) return null;
    this.statAt = this.now + 40;
    const T = m.teams, picks = [];
    for (const t of [0, 1]) for (const p of T[t].def.roster) {
      const s = m.pstats.get(p.id);
      if (!s) continue;
      if (s.rYds >= 50) picks.push(`${p.last} has ${s.rYds} yards on the ground.`);
      if (s.recYds >= 50) picks.push(`${p.last} is up to ${s.recYds} receiving yards.`);
      if (s.pYds >= 100) picks.push(`${p.last} has thrown for ${s.pYds} yards.`);
      if (s.sacks >= 2) picks.push(`That's ${s.sacks} sacks for ${p.last}. They have to block him!`);
    }
    if (m.quarter === 4 && m.clock < 180 && Math.abs(c.sc[0] - c.sc[1]) <= 8) picks.push(`${fmtClock(m.clock)} to go, and this is anybody's game.`);
    const d = m.drive;
    if (d && d.plays >= 7) picks.push(`This is a long drive, ${d.plays} plays already. That defense is getting tired.`);
    if (!picks.length) picks.push("Feel the crowd, Cal. This is what it's all about.", "Whoever controls the line controls this game.", "It only takes one big play to change everything.",
      "You can see both sidelines making adjustments out there.", "This is where conditioning shows up. Who's fresher in the fourth quarter?", "Every yard matters in a game like this.");
    return [DUKE, cap(this.one("stat", ...picks))];
  }

  // A runner in the open with nobody ahead of him: once per play.
  watchRunner() {
    const m = this.m, P = m.play, r = m.ball.holder;
    if (m.phase !== "live" || !P || !r || this.breakaway === P.losZ || r === P.passer && !P.crossedLOS) return;
    const y = m.yfog(r.team, r.z), dir = m.dir[r.team];
    if (y < 45 || y > 88 || r.vz * dir < 4) return;
    for (const o of m.teamBodies(1 - r.team)) if (o.state !== "down" && (o.z - r.z) * dir > -1.5) return;
    this.breakaway = P.losZ;
    this.say(BIG, [CAL, this.one("gone", `${r.rp?.last || "He"} is in the clear! He could go all the way!`, "There's nobody in front of him!")]);
  }
}
