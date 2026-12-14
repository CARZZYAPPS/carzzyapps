// Interactive tutorial: short lessons played on a real field. Each lesson is a
// list of goals the game checks while you play (keys pressed, moves made, play
// results). Goals can be finished in any order and stay done across plays; the
// lesson resets the situation after every play until all goals are done.
import { h, mount, toast } from "./ui/dom.js";
import { icon } from "./ui/icons.js";
import { OFF_PLAY_BY_ID } from "./engine/playbook.js";
import { saveProfile } from "./engine/progress.js";

const K = (k) => h("kbd", null, k);

// how long (seconds) SHIFT has to be held while moving to count as sprinting
const SPRINT_SECS = 0.6;

export const LESSONS = [
  {
    id: "passing",
    title: "Passing",
    sub: "Call a pass play, snap it, throw and catch",
    side: "offense",
    playType: "pass",
    wrongPlay: "This lesson needs a pass play. Pick one marked PASS.",
    goals: [
      { id: "call", text: "Call a pass play", how: () => ["Use the arrow keys to browse plays and ", K("ENTER"), " to call one marked PASS. ", K("Q"), K("E"), " change formation."] },
      { id: "snap", text: "Snap the ball", how: () => ["Press ", K("SPACE"), " to snap the ball."] },
      { id: "throw", text: "Throw to a receiver", how: () => ["The number over the open receiver pulses. Press ", K("SPACE"), " to throw to him, or ", K("1"), "–", K("5"), " to pick one."] },
      { id: "catch", text: "Complete a pass", how: () => ["After the throw you control the receiver and he runs to the ball. Press ", K("SPACE"), " to jump for it."] },
      { id: "yac", text: "Sprint after the catch", how: () => ["Once he has it, run upfield with ", K("W"), K("A"), K("S"), K("D"), " and hold ", K("SHIFT"), " to sprint."] },
    ],
  },
  {
    id: "running",
    title: "Running",
    sub: "Take the handoff, sprint, juke, spin and dive",
    side: "offense",
    playType: "run",
    wrongPlay: "This lesson needs a run play. Pick one marked RUN.",
    goals: [
      { id: "call", text: "Call a run play", how: () => ["Browse with the arrow keys and press ", K("ENTER"), " on a play marked RUN."] },
      { id: "handoff", text: "Snap and take the handoff", how: () => ["Press ", K("SPACE"), " to snap. The quarterback hands off and you take over the runner."] },
      { id: "sprint", text: "Sprint with SHIFT", how: () => ["Run with ", K("W"), K("A"), K("S"), K("D"), " and hold ", K("SHIFT"), " to sprint."] },
      { id: "juke", text: "Juke a defender", how: () => ["Press ", K("Q"), " or ", K("E"), " to juke left or right."] },
      { id: "power", text: "Spin or stiff-arm", how: () => ["Press ", K("R"), " to spin or ", K("F"), " to stiff-arm when a tackler gets close."] },
      { id: "dive", text: "Dive for extra yards", how: () => ["Press ", K("SPACE"), " to dive forward at the end of a run."] },
      { id: "gain", text: "Gain 5 yards on one run", how: () => ["Find a hole and pick up at least 5 yards on a single carry."] },
    ],
  },
  {
    id: "kicking",
    title: "Kicking",
    sub: "Aim, time the power meter and cover the kick",
    side: "kickoff",
    goals: [
      { id: "aim", text: "Aim the kick", how: () => ["Press ", K("A"), " or ", K("D"), " to aim. The arrow on the field shows where the ball will go."] },
      { id: "power", text: "Hold SPACE to build power", how: () => ["Hold ", K("SPACE"), ". The meter at the top fills up, then drops again if you hold too long."] },
      { id: "kick", text: "Let go to kick", how: () => ["Let go of ", K("SPACE"), " to kick."] },
      { id: "full", text: "Kick with 85% power or more", how: () => ["Let go of ", K("SPACE"), " when the meter is almost full."] },
      { id: "cover", text: "Tackle the returner", how: () => ["After the kick you control a cover man. Chase the returner and press ", K("SPACE"), " to tackle. ", K("TAB"), " switches player."] },
    ],
  },
  {
    id: "defense",
    title: "Defense",
    sub: "Call a defense, switch players and make the tackle",
    side: "defense",
    goals: [
      { id: "call", text: "Call a defensive play", how: () => ["Browse with the arrow keys and press ", K("ENTER"), " to call a defense."] },
      { id: "switch", text: "Switch players with TAB", how: () => ["Press ", K("TAB"), " to take over the defender nearest the ball."] },
      { id: "sprint", text: "Sprint to the ball", how: () => ["During the play, move with ", K("W"), K("A"), K("S"), K("D"), " and hold ", K("SHIFT"), " to sprint."] },
      { id: "tackle", text: "Make a tackle yourself", how: () => ["Get close to the ball carrier and press ", K("SPACE"), " to dive at him."] },
      { id: "stop", text: "Stop a play for 3 yards or less", how: () => ["Hold the offense to 3 yards or less on one play."] },
    ],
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
  }

  get m() { return this.app.match; }
  get user() { return this.m.userTeam; }

  // called right after the match is built: skip the coin toss and set up the first play
  begin() {
    const m = this.m;
    m.coinWinner = this.user;
    m.openingReceiver = this.user;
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
    m.los = 25; m.down = 1; m.fdYfog = 35; m.ballX = 0;
    m.toPlaycall();
  }

  // the play-call screen asks before calling a play
  allowPlay(id) {
    const want = this.lesson.playType;
    const p = OFF_PLAY_BY_ID[id];
    if (!want || !p || this.m.poss !== this.user) return true;
    if (p.type === want) return true;
    this.app.audio.ui("back");
    toast(this.lesson.wrongPlay, "bad");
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
      if (this.finishAt && performance.now() >= this.finishAt && m.phase !== "live") { this.finishAt = 0; this.app.tutorialComplete(); }
      return;
    }
    if (!P) return;
    const live = m.phase === "live";
    const id = this.lesson.id;
    const carrying = live && c && c.team === u && c.hasBall;
    const moving = inp && Math.hypot(inp.mx || 0, inp.mz || 0) > 0.3;
    if (live && c && c.team === u && inp?.sprint && moving) this.sprintT += dt; else if (!live) this.sprintT = 0;

    if (id === "passing" || id === "running") {
      if (P.kind === "scrimmage" && P.off === u && P.offPlay && (m.phase === "presnap" || live)) this.complete("call");
      if (id === "passing") {
        if (live && P.off === u) this.complete("snap");
        if (live && P.thrown && P.passer?.team === u) this.complete("throw");
        if (carrying && this.caught && this.sprintT >= SPRINT_SECS) this.complete("yac");
      } else {
        if (carrying && c !== P.passer && c.pos !== "QB") {
          this.complete("handoff");
          if (this.sprintT >= SPRINT_SECS) this.complete("sprint");
          if (c.state === "juke") this.complete("juke");
          if (c.state === "spin" || c.state === "stiff") this.complete("power");
          if (c.state === "dive") this.complete("dive");
        }
      }
    } else if (id === "kicking") {
      const Km = m.kickMeter;
      if (Km && P.kind === "kickoff" && P.off === u) {
        if (Math.abs(Km.aim) > 0.04) this.complete("aim");
        if (Km.phase === "power") this.complete("power");
        if (Km.phase === "done" && this.kickPower == null) {
          this.kickPower = Km.power;
          this.complete("kick");
          if (Km.power >= 0.85) this.complete("full");
          else this.say(`That kick had ${Math.round(Km.power * 100)}% power. Let go when the meter is nearly full.`);
        }
      }
    } else if (id === "defense") {
      if (P.kind === "scrimmage" && P.def === u && P.defPlay && (m.phase === "presnap" || live)) this.complete("call");
      if ((m.phase === "presnap" || live) && P.def === u && inp?.pressed?.has("switch")) this.complete("switch");
      if (live && P.def === u && this.sprintT >= SPRINT_SECS) this.complete("sprint");
    }
  }

  onEvents(events) {
    const m = this.m, u = this.user;
    for (const e of events) {
      if (e.t === "catch" && e.b && e.b.team === u && m.play?.off === u && m.play?.thrown) {
        this.caught = true;
        if (this.lesson.id === "passing") this.complete("catch");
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
    if ((id === "defense" || id === "kicking") && this.userTackled) this.complete(id === "defense" ? "tackle" : "cover");
    if (id === "defense" && P.kind === "scrimmage" && P.def === u && (res.team === u || yards <= 3)) this.complete("stop");
    if (this.finished || this.msg) return;
    if (!this.playProgress) {
      const next = this.nextGoal();
      const why = {
        catch: P.thrown ? "Incomplete. Call another pass play and try again." : "The play ended before you threw. Throw a little sooner.",
        throw: "The play ended before you threw. Throw a little sooner.",
        yac: this.caught ? "Hold SHIFT and keep moving after the catch to sprint." : null,
        cover: res.kind === "touchback" ? "Touchback: nobody to tackle. Kick it shorter so they return it." : "Chase the returner and press SPACE when you're close.",
        tackle: "Not this time. Get close to the ball carrier, then press SPACE.",
        gain: yards < 5 ? `That run gained ${Math.max(0, Math.round(yards))} yards. Look for a hole and try again.` : null,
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

  render(justDone) {
    const L = this.lesson;
    if (!this.el || !this.el.isConnected) {
      this.el = h("div", { class: "tut-card interactive", role: "status", "aria-live": "polite" });
      document.getElementById("ui").appendChild(this.el);
    }
    const next = this.nextGoal();
    mount(this.el,
      h("div", { class: "tut-head" }, h("span", null, "TUTORIAL · ", L.title.toUpperCase()), h("span", { class: "tut-count" }, `${this.done.size}/${L.goals.length}`)),
      next ? h("div", { class: "tut-now" }, h("b", null, next.text), h("div", null, next.how())) : h("div", { class: "tut-now" }, h("b", { class: "gold" }, "Lesson complete!")),
      this.msg ? h("div", { class: "tut-msg" }, this.msg) : null,
      h("ul", { class: "tut-list" }, L.goals.map((g) => h("li", { class: (this.done.has(g.id) ? "done" : g === next ? "cur" : "") + (g.id === justDone ? " pop" : "") },
        h("span", { class: "tut-box" }, this.done.has(g.id) ? icon("check") : null), g.text))));
  }

  destroy() {
    clearTimeout(this.msgTimer);
    this.el?.remove();
    this.el = null;
  }
}
