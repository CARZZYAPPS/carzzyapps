// Interactive tutorial: short lessons played on a real field. Each lesson is a
// list of goals the game checks while you play (keys pressed, moves made, play
// results). Goals can be finished in any order and stay done across plays; the
// lesson resets the situation after every play until all goals are done.
//
// Two things are on screen: a big prompt that says exactly what to press right
// now (it follows the play: play call, snap, throw, run, kick meter...), and a
// checklist card in the corner with the lesson's goals.
import { h, mount } from "./ui/dom.js";
import { icon } from "./ui/icons.js";
import { OFF_PLAY_BY_ID } from "./engine/playbook.js";
import { saveProfile } from "./engine/progress.js";

const K = (k) => h("kbd", null, k);

// how long (seconds) SHIFT has to be held while moving to count as sprinting
const SPRINT_SECS = 0.6;
// kick meter power that counts as a full-power kick
const FULL_POWER = 0.85;

const say = (...parts) => parts;

// The prompts on a touch screen (see touch.js), by prompt key. Anything not
// listed (like "Wait for the handoff...") reads the same everywhere.
const TOUCH_PROMPTS = {
  aim: () => say("Slide the stick left or right to aim. Watch the arrow on the field."),
  hold: () => say("Hold ", K("KICK"), " to build power"),
  tap: () => say("Tap ", K("KICK"), " again to kick"),
  now: () => say("Let go of ", K("KICK"), " now!"),
  build: () => say("Keep holding ", K("KICK"), ". Let go when the meter is almost full"),
  tackle: () => say("Tap ", K("TACKLE"), "!"),
  chase: () => say("Chase the ball with the stick. Push it all the way to sprint. ", K("SWITCH"), " changes player"),
  snap: () => say("Tap ", K("SNAP"), " to start the play"),
  throw: () => say("Tap ", K("THROW"), " for the open man, or tap a receiver's number"),
  air: () => say("The receiver runs to the ball. Tap ", K("JUMP"), " to go up for it"),
  run: () => say("Push the stick up to run, all the way to sprint"),
  juke: () => say("Tap ", K("JUKE"), " to cut left or right"),
  power: () => say("Tap ", K("SPIN"), " or ", K("STIFF ARM")),
  dive: () => say("Tap ", K("DIVE"), " for extra yards"),
  switch: () => say("Tap ", K("SWITCH"), " or one of your defenders to take him over"),
};

// Goals and tips name keys; on a touch screen they name the buttons instead.
const touchWords = (text) => text
  .replace("Sprint with SHIFT", "Sprint: push the stick all the way")
  .replace("Switch players with TAB", "Switch players")
  .replace("Hold SPACE to build power", "Hold KICK to build power")
  .replace("Hold SHIFT and keep moving after the catch to sprint", "Push the stick all the way after the catch to sprint")
  .replace("Let go of SPACE", "Let go of KICK")
  .replace("press SPACE", "tap TACKLE");

// the kick meter (kickoffs, field goals, punts): aim, hold, let go
function kickPrompt(T, ctx) {
  const Km = ctx.m.kickMeter;
  if (!Km || ctx.P.off !== ctx.u) return null;
  if (Km.phase === "aim") {
    return !T.done.has("aim")
      ? { key: "aim", parts: say("Press ", K("A"), " or ", K("D"), " to aim. Watch the arrow on the field.") }
      : { key: "hold", parts: say("Hold ", K("SPACE"), " to build power"), mouse: "Right-click to start the meter, then right-click again to kick" };
  }
  if (Km.phase === "power") {
    if (Km.tap) return { key: "tap", parts: say("Press ", K("SPACE"), " again to kick"), mouse: "Right-click again to kick" };
    return Km.power >= FULL_POWER
      ? { key: "now", hot: true, parts: say("Let go of ", K("SPACE"), " now!") }
      : { key: "build", parts: say("Keep holding ", K("SPACE"), ". Let go when the meter is almost full") };
  }
  return null;
}

// chasing a ball carrier on defense or coverage
function chasePrompt(ctx) {
  const c = ctx.c, b = ctx.m.ball.holder;
  if (!c || c.team !== ctx.u) return null;
  if (b && b.team !== ctx.u && Math.hypot(b.x - c.x, b.z - c.z) < 4.5) return { key: "tackle", hot: true, parts: say("Press ", K("SPACE"), " to tackle!"), mouse: "Right-click to tackle" };
  return { key: "chase", parts: say("Chase the ball: ", K("W"), K("A"), K("S"), K("D"), " to move, hold ", K("SHIFT"), " to sprint, ", K("TAB"), " switches player"), mouse: "Hold the left button to run toward the pointer. Click a teammate to take him over" };
}

const callPrompt = (what) => ({ key: "call", parts: say("Use the ", K("ARROW KEYS"), ` to pick ${what}, then press `, K("ENTER")), mouse: "Click a play card", touch: [`Tap ${what}`] });

export const LESSONS = [
  {
    id: "passing",
    title: "Passing",
    sub: "Call a pass play, snap it, throw and catch",
    side: "offense",
    playType: "pass",
    wrongPlay: "This lesson needs a pass play. Pick one marked PASS.",
    goals: [
      { id: "call", text: "Call a pass play" },
      { id: "snap", text: "Snap the ball" },
      { id: "throw", text: "Throw to a receiver" },
      { id: "catch", text: "Complete a pass" },
      { id: "yac", text: "Sprint after the catch" },
    ],
    prompt(T, ctx) {
      const { m, P, c, u, ph } = ctx;
      if (ctx.pcOpen) return callPrompt("a play marked PASS");
      if (ph === "presnap" && P.off === u) return { key: "snap", parts: say("Press ", K("SPACE"), " to snap the ball"), mouse: "Click the field" };
      if (ph !== "live" || P.off !== u) return null;
      if (!P.thrown && P.passer?.hasBall) return { key: "throw", parts: say("Press ", K("SPACE"), " to throw to the open man (his number pulses), or ", K("1"), "–", K("5"), " to pick one"), mouse: "Click a receiver: a quick click throws a bullet, hold and let go for a lob" };
      if (m.ball.st === "air") return { key: "air", parts: say("The receiver runs to the ball. Press ", K("SPACE"), " to jump for it"), mouse: "Right-click to jump" };
      if (c && c.team === u && c.hasBall) return { key: "run", parts: say("Hold ", K("W"), " to run upfield and ", K("SHIFT"), " to sprint"), mouse: "Hold the left button to run toward the pointer" };
      return null;
    },
  },
  {
    id: "running",
    title: "Running",
    sub: "Take the handoff, sprint, juke, spin and dive",
    side: "offense",
    playType: "run",
    wrongPlay: "This lesson needs a run play. Pick one marked RUN.",
    goals: [
      { id: "call", text: "Call a run play" },
      { id: "handoff", text: "Snap and take the handoff" },
      { id: "sprint", text: "Sprint with SHIFT" },
      { id: "juke", text: "Juke a defender" },
      { id: "power", text: "Spin or stiff-arm" },
      { id: "dive", text: "Dive for extra yards" },
      { id: "gain", text: "Gain 5 yards on one run" },
    ],
    prompt(T, ctx) {
      const { P, c, u, ph } = ctx;
      if (ctx.pcOpen) return callPrompt("a play marked RUN");
      if (ph === "presnap" && P.off === u) return { key: "snap", parts: say("Press ", K("SPACE"), " to snap. The quarterback hands off to you"), mouse: "Click the field" };
      if (ph !== "live" || P.off !== u) return null;
      if (!(c && c.team === u && c.hasBall && c.pos !== "QB")) return { key: "wait", parts: say("Wait for the handoff...") };
      const n = T.nextGoal()?.id;
      if (n === "juke") return { key: "juke", parts: say("Press ", K("Q"), " or ", K("E"), " to juke left or right") };
      if (n === "power") return { key: "power", parts: say("Press ", K("R"), " to spin or ", K("F"), " to stiff-arm") };
      if (n === "dive") return { key: "dive", parts: say("Press ", K("SPACE"), " to dive forward"), mouse: "Right-click to dive" };
      return { key: "run", parts: say("Hold ", K("W"), " to run and ", K("SHIFT"), " to sprint. Steer with ", K("A"), K("D")), mouse: "Hold the left button to run toward the pointer" };
    },
  },
  {
    id: "kicking",
    title: "Kickoffs",
    sub: "Aim, time the power meter and cover the kick",
    side: "kickoff",
    goals: [
      { id: "aim", text: "Aim the kick" },
      { id: "power", text: "Hold SPACE to build power" },
      { id: "kick", text: "Let go to kick" },
      { id: "full", text: "Kick with 85% power or more" },
      { id: "cover", text: "Tackle the returner" },
    ],
    prompt(T, ctx) {
      if (ctx.ph === "presnap") return kickPrompt(T, ctx);
      if (ctx.ph === "live") return chasePrompt(ctx);
      return null;
    },
  },
  {
    id: "fieldgoal",
    title: "Field Goals",
    sub: "Line up the kick and put it through the uprights",
    side: "offense",
    playType: "fg",
    wrongPlay: "This lesson is about field goals. Pick Field Goal.",
    goals: [
      { id: "call", text: "Call the Field Goal play" },
      { id: "aim", text: "Aim at the uprights" },
      { id: "power", text: "Hold SPACE to build power" },
      { id: "kick", text: "Let go to kick" },
      { id: "make", text: "Make a field goal" },
      { id: "long", text: "Make one from 45+ yards" },
    ],
    // closer first; once one is made, back it up to a 47-yarder
    los: (T) => (T.done.has("make") ? 70 : 80),
    down: 4,
    prompt(T, ctx) {
      if (ctx.pcOpen) return callPrompt("Field Goal");
      if (ctx.ph === "presnap") return kickPrompt(T, ctx);
      return null;
    },
  },
  {
    id: "punting",
    title: "Punting",
    sub: "Boom a punt deep and stop the return",
    side: "offense",
    playType: "punt",
    wrongPlay: "This lesson is about punting. Pick Punt.",
    goals: [
      { id: "call", text: "Call the Punt play" },
      { id: "aim", text: "Aim the punt" },
      { id: "power", text: "Hold SPACE to build power" },
      { id: "kick", text: "Let go to punt" },
      { id: "deep", text: "Punt it 40 yards or more" },
      { id: "cover", text: "Stop the return" },
    ],
    los: () => 30,
    down: 4,
    prompt(T, ctx) {
      if (ctx.pcOpen) return callPrompt("Punt");
      if (ctx.ph === "presnap") return kickPrompt(T, ctx);
      if (ctx.ph === "live") return chasePrompt(ctx);
      return null;
    },
  },
  {
    id: "defense",
    title: "Defense",
    sub: "Call a defense, switch players and make the tackle",
    side: "defense",
    goals: [
      { id: "call", text: "Call a defensive play" },
      { id: "switch", text: "Switch players with TAB" },
      { id: "sprint", text: "Sprint to the ball" },
      { id: "tackle", text: "Make a tackle yourself" },
      { id: "stop", text: "Stop a play for 3 yards or less" },
    ],
    prompt(T, ctx) {
      const { P, u, ph } = ctx;
      if (ctx.pcOpen) return callPrompt("a defense");
      if (ph === "playcall") return { key: "wait", parts: say("The offense is calling its play...") };
      if (P.def !== u) return null;
      if (ph === "presnap") return { key: "switch", parts: say("Press ", K("TAB"), " to take over the defender nearest the ball"), mouse: "Click one of your defenders" };
      if (ph === "live") return chasePrompt(ctx);
      return null;
    },
  },
];

export class Tutorial {
  constructor(app, id) {
    this.app = app;
    this.lesson = LESSONS.find((l) => l.id === id) || LESSONS[0];
    this.done = new Set();
    this.sprintT = 0;
    this.msg = null;
    this.finished = false;
    this.el = null;
    this.promptEl = null;
    this.promptKey = "";
  }

  get m() { return this.app.match; }
  get user() { return this.m.userTeam; }

  // called right after the match is built: skip the coin toss and set up the first play
  begin() {
    const m = this.m;
    m.coinWinner = this.user;
    m.openingReceiver = this.user;
    // calm air so kicks go where they're aimed
    m.wind = { x: 0, z: 0, mph: 0 };
    // after every play, set the lesson's situation up again instead of moving on
    m.proceed = () => this.setup();
    // remember tackles made by the player the user controls
    const down = m.carrierDown.bind(m);
    m.carrierDown = (c, d, how) => {
      if (d && d === m.controlled && d.team === this.user && how === "tackle") this.userTackled = true;
      return down(c, d, how);
    };
    this.setup();
    this.render();
  }

  setup() {
    const m = this.m, L = this.lesson, u = this.user;
    m.pendingNext = null;
    m.patPending = false;
    m.otWinPending = null;
    m.clock = m.qtrLen;
    m.clockRunning = false;
    m.quarter = 1;
    this.userTackled = false;
    this.playProgress = false;
    this.kickPower = null;
    if (L.side === "kickoff") { m.setupKickoff(u); return; }
    m.poss = L.side === "offense" ? u : 1 - u;
    m.los = L.los ? L.los(this) : 25;
    m.down = L.down || 1;
    m.fdYfog = Math.min(100, m.los + 10);
    m.ballX = 0;
    m.toPlaycall();
  }

  // the play-call screen asks before calling a play
  allowPlay(id) {
    const want = this.lesson.playType;
    const p = OFF_PLAY_BY_ID[id];
    if (!want || !p || this.m.poss !== this.user) return true;
    if (p.type === want) return true;
    this.app.audio.ui("back");
    this.say(this.lesson.wrongPlay);
    return false;
  }

  complete(id) {
    if (this.done.has(id) || this.finished) return;
    if (!this.lesson.goals.some((g) => g.id === id)) return;
    this.done.add(id);
    this.playProgress = true;
    this.msg = null;
    this.app.audio.ui("confirm");
    this.render(id);
    if (this.done.size === this.lesson.goals.length) {
      this.finished = true;
      const P = this.app.profile;
      P.tutorial = { ...(P.tutorial || {}), [this.lesson.id]: true };
      saveProfile(P);
      // let the play finish before the lesson-complete box shows
      this.finishAt = performance.now() + 1600;
    }
  }

  // every frame while the game runs (not paused)
  update(dt, inp) {
    const m = this.m, u = this.user, P = m.play, c = m.controlled;
    if (this.finished) {
      this.showPrompt(null);
      if (this.finishAt && performance.now() >= this.finishAt && m.phase !== "live") { this.finishAt = 0; this.app.tutorialComplete(); }
      return;
    }
    const pcOpen = !!this.app.hud.pc;
    if (this.el) this.el.classList.toggle("compact", pcOpen);
    // a tip (a wrong play, why the last play didn't count) shows in the prompt for a few seconds
    const tip = this.msg && m.phase !== "live" ? { key: "msg:" + this.msg, bad: true, parts: [this.msg] } : null;
    if (!P) { this.showPrompt(pcOpen ? tip || this.lesson.prompt(this, { m, P: null, c, u, ph: m.phase, pcOpen }) : null, pcOpen); return; }
    // no delay-of-game penalties while someone is reading the instructions
    if (m.phase === "presnap" && P.off === u && m.playClock < 15) m.playClock = 15;
    const live = m.phase === "live";
    const id = this.lesson.id;
    const carrying = live && c && c.team === u && c.hasBall;
    const moving = inp && (Math.hypot(inp.mx || 0, inp.mz || 0) > 0.3 || !!inp.mouse?.held);
    // clicking one of your players takes him over (counts as switching)
    if (inp?.mouse?.clicked) this.clickT = 0.4; else this.clickT = Math.max(0, (this.clickT || 0) - dt);
    const clickedSwitch = this.clickT > 0 && c && c !== this.lastCtrl && this.lastCtrl && c.team === u;
    this.lastCtrl = c;
    if (live && c && c.team === u && inp?.sprint && moving) this.sprintT += dt; else if (!live) this.sprintT = 0;

    // the kick meter (kickoffs, field goals, punts)
    const Km = m.kickMeter;
    if (Km && P.off === u && P.kind === { kicking: "kickoff", fieldgoal: "fg", punting: "punt" }[id]) {
      if (Math.abs(Km.aim) > 0.04) this.complete("aim");
      if (Km.phase === "power") this.complete("power");
      if (Km.phase === "done" && this.kickPower == null) {
        this.kickPower = Km.power;
        this.complete("kick");
        if (id === "kicking") {
          if (Km.power >= FULL_POWER) this.complete("full");
          else this.say(`That kick had ${Math.round(Km.power * 100)}% power. Let go when the meter is nearly full.`);
        }
      }
    }

    if (id === "passing" || id === "running") {
      if (P.kind === "scrimmage" && P.off === u && P.offPlay && (m.phase === "presnap" || live)) this.complete("call");
      if (id === "passing") {
        if (live && P.off === u) this.complete("snap");
        if (live && P.thrown && P.passer?.team === u) this.complete("throw");
        if (carrying && this.caught && this.sprintT >= SPRINT_SECS) this.complete("yac");
      } else if (carrying && c !== P.passer && c.pos !== "QB") {
        this.complete("handoff");
        if (this.sprintT >= SPRINT_SECS) this.complete("sprint");
        if (c.state === "juke") this.complete("juke");
        if (c.state === "spin" || c.state === "stiff") this.complete("power");
        if (c.state === "dive") this.complete("dive");
      }
    } else if (id === "fieldgoal" || id === "punting") {
      if (P.kind === (id === "fieldgoal" ? "fg" : "punt") && P.off === u && (m.phase === "presnap" || live)) this.complete("call");
    } else if (id === "defense") {
      if (P.kind === "scrimmage" && P.def === u && P.defPlay && (m.phase === "presnap" || live)) this.complete("call");
      if ((m.phase === "presnap" || live) && P.def === u && (inp?.pressed?.has("switch") || clickedSwitch)) this.complete("switch");
      if (live && P.def === u && this.sprintT >= SPRINT_SECS) this.complete("sprint");
    }

    // the big "press this now" prompt
    const ctx = { m, P, c, u, ph: m.phase, pcOpen };
    const pr = (pcOpen || m.phase === "whistle" ? tip : null) || this.lesson.prompt(this, ctx) || tip;
    this.showPrompt(pr, ctx.pcOpen);
  }

  onEvents(events) {
    const m = this.m, u = this.user;
    for (const e of events) {
      if (e.t === "catch" && e.b && e.b.team === u && m.play?.off === u && m.play?.thrown) {
        this.caught = true;
        if (this.lesson.id === "passing") this.complete("catch");
      }
      if (e.t === "fg" && this.lesson.id === "fieldgoal" && m.play?.off === u) {
        const yards = Math.round(100 - m.los + 17);
        if (e.good) {
          this.complete("make");
          if (yards >= 45) this.complete("long");
        } else this.say(`No good from ${yards} yards. Aim at the middle of the posts and let go near full power.`);
      }
      if (e.t === "setup") { this.caught = false; this.sprintT = 0; }
      if (e.t === "whistle") this.playOver();
    }
  }

  playOver() {
    const m = this.m, P = m.play, u = this.user, res = P?.result;
    if (!P || !res || this.finished) return;
    const id = this.lesson.id;
    const yards = res.kind === "td" ? 99 : res.z != null ? m.gain(P.off, P.losZ, res.z) : 0;
    if (id === "running" && P.kind === "scrimmage" && P.off === u && P.offPlay?.type === "run" && res.team === u && yards >= 5) this.complete("gain");
    if (id === "kicking" && this.userTackled) this.complete("cover");
    if (id === "defense" && this.userTackled) this.complete("tackle");
    if (id === "defense" && P.kind === "scrimmage" && P.def === u && (res.team === u || yards <= 3)) this.complete("stop");
    let puntYds = null;
    if (id === "punting" && P.kind === "punt" && P.off === u && P.kicked) {
      const land = res.kind === "touchback" ? m.zOf(u, 100) : P.landZ ?? P.returnStartZ ?? res.z;
      puntYds = Math.round(m.gain(u, P.losZ, land));
      if (puntYds >= 40) this.complete("deep");
      // stopped: tackled by you, a fair catch, downed, or a return of 5 yards or less
      const ret = P.returnStartZ != null && res.z != null ? m.gain(P.def, P.returnStartZ, res.z) : 0;
      if (this.userTackled || res.kind === "fair" || res.kind === "touchback" || res.kind === "downed" || (res.team !== u && ret <= 5)) this.complete("cover");
    }
    if (this.finished || this.msg) return;
    if (!this.playProgress) {
      const next = this.nextGoal();
      const why = {
        catch: P.thrown ? "Incomplete. Call another pass play and try again." : "The play ended before you threw. Throw a little sooner.",
        throw: "The play ended before you threw. Throw a little sooner.",
        yac: this.caught ? "Hold SHIFT and keep moving after the catch to sprint." : null,
        cover: id === "kicking" && res.kind === "touchback" ? "Touchback: nobody to tackle. Kick it shorter so they return it."
          : id === "punting" ? "They got a good return. Chase the returner and press SPACE when you're close." : "Chase the returner and press SPACE when you're close.",
        tackle: "Not this time. Get close to the ball carrier, then press SPACE.",
        gain: yards < 5 ? `That run gained ${Math.max(0, Math.round(yards))} yards. Look for a hole and try again.` : null,
        deep: puntYds != null ? `That punt went ${puntYds} yards. Let go of SPACE closer to full power.` : null,
      }[next?.id];
      if (why) this.say(why);
    }
  }

  nextGoal() { return this.lesson.goals.find((g) => !this.done.has(g.id)); }

  say(text) {
    this.msg = text;
    this.render();
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => { this.msg = null; this.render(); }, 5000);
  }

  // the big instruction on the field: what to press right now
  showPrompt(pr, top = false) {
    const touch = this.app.input.touchMode;
    const key = pr ? `${pr.key}|${top}|${touch}` : "";
    if (key === this.promptKey) return;
    this.promptKey = key;
    if (!this.promptEl || !this.promptEl.isConnected) {
      this.promptEl = h("div", { class: "tut-prompt gone", role: "status", "aria-live": "assertive" });
      document.getElementById("ui").appendChild(this.promptEl);
    }
    const el = this.promptEl;
    el.className = "tut-prompt" + (top ? " top" : "") + (pr?.hot ? " hot" : "") + (pr?.bad ? " bad" : "") + (pr ? "" : " gone");
    const parts = pr && (touch ? pr.touch || TOUCH_PROMPTS[pr.key]?.() || pr.parts.map((p) => (typeof p === "string" ? touchWords(p) : p)) : pr.parts);
    if (pr) mount(el, h("span", null, parts), pr.mouse && !touch ? h("div", { class: "tut-mouse" }, icon("mouse"), " Mouse: ", pr.mouse) : null);
  }

  // hidden while paused or watching a replay
  setVisible(on) {
    for (const el of [this.el, this.promptEl]) if (el) el.style.visibility = on ? "" : "hidden";
  }

  render(justDone) {
    const L = this.lesson;
    if (!this.el || !this.el.isConnected) {
      this.el = h("div", { class: "tut-card interactive" + (this.app.hud.pc ? " compact" : "") });
      document.getElementById("ui").appendChild(this.el);
    }
    const next = this.nextGoal();
    const words = (t) => (this.app.input.touchMode ? touchWords(t) : t);
    mount(this.el,
      h("div", { class: "tut-head" }, h("span", null, "TUTORIAL · ", L.title.toUpperCase()), h("span", { class: "tut-count" }, `${this.done.size}/${L.goals.length}`)),
      h("div", { class: "tut-now" }, next ? ["Next goal: ", h("b", null, words(next.text))] : h("b", { class: "gold" }, "Lesson complete!")),
      this.msg ? h("div", { class: "tut-msg" }, words(this.msg)) : null,
      h("ul", { class: "tut-list" }, L.goals.map((g) => h("li", { class: (this.done.has(g.id) ? "done" : g === next ? "cur" : "") + (g.id === justDone ? " pop" : "") },
        h("span", { class: "tut-box" }, this.done.has(g.id) ? icon("check") : null), words(g.text)))));
  }

  destroy() {
    clearTimeout(this.msgTimer);
    this.el?.remove();
    this.promptEl?.remove();
    this.el = this.promptEl = null;
  }
}
