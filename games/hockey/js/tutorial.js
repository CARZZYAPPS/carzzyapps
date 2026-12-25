// Tutorial lessons: short practices on the ice with a checklist. Each goal is checked off when it happens in play.
// Only the players a lesson needs are out there; the last lesson is a real game against a full team.
import { h, mount } from "../../football/js/ui/dom.js";
import { icon } from "../../football/js/ui/icons.js";

// who's on the ice (`us`, `them`): 0 center, 1 and 2 wings, 3 and 4 defense, 5 goalie. Without them, everyone.
// `puck`: who gets it back after losing it ("face": a new face-off, "game": nobody, it's played for real).
// A goal with `goalie` brings their goalie in once the goals before it are done.
// what to press, on a keyboard and on a touch screen
const P = (key, touch) => ({ key, touch });
export const LESSONS = [
  { id: "skate", title: "Skating", sub: "Move, sprint and deke", puck: "you", us: [0], them: [], goals: [
    { id: "move", text: "Skate around", how: P("Use W A S D or the arrow keys. Up is always toward the net you're attacking.", "Slide your left thumb on the ice. Up is always toward the net you're attacking.") },
    { id: "sprint", text: "Sprint for a moment", how: P("Hold SHIFT while you skate. It uses up energy, the bar under his name.", "Push the stick all the way out. It uses up energy.") },
    { id: "deke", text: "Deke with the puck", how: P("Press Q while you have the puck, steering left or right.", "Tap Deke while you have the puck.") }] },
  { id: "pass", title: "Passing", sub: "Move the puck and set up one-timers", puck: "you", us: [0, 1, 2, 3, 4], them: [], goals: [
    { id: "pass", text: "Complete 3 passes", n: 3, how: P("Steer toward a teammate and press E. The ring on the ice shows who gets it.", "Steer toward a teammate and tap Pass. The ring on the ice shows who gets it.") },
    { id: "onetimer", text: "Take a one-timer", how: P("Near their net, pass with E, then press SPACE before the puck arrives: he shoots it first touch.", "Near their net, tap Pass, then One-timer before the puck arrives.") }] },
  { id: "shoot", title: "Shooting", sub: "Wrist shots, slap shots and picking corners", puck: "you", us: [0], them: [], goals: [
    { id: "wrist", text: "Take a quick wrist shot", how: P("Skate over their blue line and tap SPACE. It's fast to get off and accurate.", "Skate over their blue line and tap Shoot.") },
    { id: "slap", text: "Take a slap shot", how: P("Hold SPACE until the bar turns orange, then let go. It's hard, but takes time.", "Hold Shoot until the bar turns orange, then let go.") },
    { id: "goal", text: "Score on the goalie", goalie: true, how: P("Their goalie is in net now. Get close. While you hold SPACE, steer left or right to pick a corner, up for high, down for low.", "Their goalie is in net now. Get close. While you hold Shoot, steer left or right to pick a corner, up for high, down for low.") }] },
  { id: "defend", title: "Defense", sub: "Take the puck back", puck: "them", us: [0, 3, 5], them: [0], goals: [
    { id: "switch", text: "Switch to another player", how: P("Press E when the other team has the puck to take over the skater nearest to it.", "Tap Switch when the other team has the puck.") },
    { id: "poke", text: "Poke the puck away", how: P("Get within a stick's length, facing him, and press SPACE. From behind, you might trip him.", "Get within a stick's length, facing him, and tap Poke.") },
    { id: "check", text: "Land a body check", how: P("Skate at the puck carrier and press F just before you reach him.", "Skate at the puck carrier and tap Check just before you reach him.") },
    { id: "block", text: "Get down to block a shot", how: P("Stand between the shooter and the net and press Q.", "Stand between the shooter and the net and tap Block.") }] },
  { id: "face", title: "Face-offs", sub: "Win the draw", puck: "face", us: [0, 3, 4], them: [0], goals: [
    { id: "draw", text: "Win 2 face-offs", n: 2, how: P("Press SPACE right when the puck drops. Too early and you lose it. Hold a direction to choose where it goes.", "Tap Draw right when the puck drops. Too early and you lose it.") }] },
  { id: "game", title: "Practice game", sub: "Put it all together against a full team", puck: "game", goals: [
    { id: "pass", text: "Complete 3 passes", n: 3, how: P("Steer toward an open teammate and press E.", "Steer toward an open teammate and tap Pass.") },
    { id: "steal", text: "Take the puck away", how: P("Poke with SPACE or check with F when they have it. E switches to the skater nearest the puck.", "Tap Poke or Check when they have it. Switch takes over the skater nearest the puck.") },
    { id: "shot", text: "Take 2 shots", n: 2, how: P("Get over their blue line and press SPACE. Hold it for a slap shot.", "Get over their blue line and tap Shoot. Hold it for a slap shot.") },
    { id: "goal", text: "Score a goal", how: P("Get close, or pass across the front of the net for a one-timer.", "Get close, or pass across the front of the net for a one-timer.") }] },
];

export class Tutorial {
  constructor(app, id) {
    this.app = app; this.lesson = LESSONS.find((l) => l.id === id) || LESSONS[0];
    this.count = {}; this.done = new Set(); this.t = 0; this.held = 0; this.again = 0;
    this.el = h("div", { class: "tut2" });
    document.getElementById("hud").appendChild(this.el);
    this.draw();
    if (this.lesson.us) { this.setOut(); app.match.setFaceoff(0, 0, true); }
  }
  // Who's on the ice for this lesson. Takes effect at the next setFaceoff.
  setOut() {
    const L = this.lesson, i = L.goals.findIndex((g) => g.goalie), M = this.app.match, u = this.app.side;
    this.goalieIn = i >= 0 && L.goals.slice(0, i).every((g) => this.done.has(g.id));
    const them = this.goalieIn ? [...L.them, 5] : L.them;
    M.only = u === 0 ? [L.us, them] : [them, L.us];
  }
  // Starts play without a face-off: the side that's practicing has the puck.
  start() {
    const M = this.app.match, side = this.lesson.puck === "you" ? this.app.side : 1 - this.app.side, b = M.bodies[side * 6];
    // a puck carrier to defend against starts farther back, so there's time to line him up
    if (side !== this.app.side) b.z -= M.att(side) * 9;
    M.phase = "live"; M.pt = 0; M.puck.y = 0; M.puck.x = b.x; M.puck.z = b.z;
    M.gain(b, true);
    this.held = 0;
  }
  destroy() { this.el.remove(); }
  add(id, n = 1) {
    const g = this.lesson.goals.find((x) => x.id === id);
    if (!g || this.done.has(id)) return;
    this.count[id] = (this.count[id] || 0) + n;
    if (this.count[id] >= (g.n || 1)) {
      this.done.add(id);
      this.app.audio.ui("confirm");
      if (this.done.size === this.lesson.goals.length) this.finished = 1.6;
    }
    this.draw();
  }
  draw() {
    const next = this.lesson.goals.find((g) => !this.done.has(g.id)), touch = this.app.input.touchMode;
    this.touch = touch;
    mount(this.el, h("div", { class: "tut2-t" }, this.lesson.title),
      this.lesson.goals.map((g) => h("div", { class: `pp-goal${this.done.has(g.id) ? " done" : g === next ? " next" : ""}` }, h("i", null, this.done.has(g.id) ? icon("check") : null), g.text, g.n && !this.done.has(g.id) ? ` (${Math.floor(this.count[g.id] || 0)}/${g.n})` : "")),
      h("p", { role: "status" }, next ? (touch ? next.how.touch : next.how.key) : "Nice work!"));
  }
  onEvents(ev) {
    const M = this.app.match, u = this.app.side;
    for (const e of ev) {
      if (e.t === "deke" && M.bodies[e.i]?.side === u) this.add("deke");
      if (e.t === "catch" && e.side === u) this.add("pass");
      if (e.t === "shot" && e.side === u) this.add("shot");
      if (e.t === "shot" && e.side === u) this.add(e.oneTimer ? "onetimer" : e.power > 0.45 ? "slap" : "wrist");
      if (e.t === "goal" && e.side === u && (this.goalieIn || !this.lesson.us)) this.add("goal");
      if (e.t === "switch" && e.side === u) this.add("switch");
      if (e.t === "steal" && e.side === u) { this.add("poke"); this.add("steal"); }
      if (e.t === "hit" && e.side === u) { this.add("check"); this.add("steal"); }
      if (e.t === "blockTry" && M.bodies[e.i]?.side === u) this.add("block");
      if (e.t === "foWin") { if (e.side === u) this.add("draw"); this.again = 1.4; }
    }
  }
  update(dt, inp) {
    const M = this.app.match, u = this.app.side, o = M.owner(), want = this.lesson.puck;
    if (this.touch !== this.app.input.touchMode) this.draw();
    M.clock = Math.max(M.clock, 600); // practice never runs out
    // no face-offs unless they're the lesson
    if (M.phase === "faceoff" && (want === "you" || want === "them")) this.start();
    if (M.only && !this.goalieIn && this.lesson.goals.some((g) => g.goalie)) {
      this.setOut();
      if (this.goalieIn) M.goalie(1 - u).on = true; // he's already at his net
    }
    if (M.phase !== "live") { this.held = 0; return; }
    if (inp) { const m = Math.hypot(inp.mx, inp.mz); if (m > 0.4) { this.add("move", dt / 2); if (inp.sprint) this.add("sprint", dt / 1.2); } }
    if (want === "face") { if ((this.again -= dt) <= 0) M.setFaceoff(0, 0); }
    else if (want !== "game") {
      // the side that's practicing gets the puck back soon after losing it
      const side = want === "you" ? u : 1 - u;
      this.held = !o || o.side !== side ? this.held + dt : 0;
      if (this.held > 3.5 && want === "them") M.setFaceoff(0, 0); // line up and try again
      else if (this.held > 2.2 && want === "you") {
        const near = M.skaters(side).filter((b) => b.down <= 0).sort((a, b) => Math.hypot(a.x - M.puck.x, a.z - M.puck.z) - Math.hypot(b.x - M.puck.x, b.z - M.puck.z))[0];
        if (near) { M.puck.shot = M.puck.pass = null; M.puck.n++; M.gain(near, true); }
        this.held = 0;
      }
    }
    if (this.finished && (this.finished -= dt) <= 0) { this.finished = 0; this.app.lessonDone(); }
  }
}
