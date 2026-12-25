// Tutorial lessons: short practices on the ice with a checklist. Each goal is checked off when it happens in play.
import { h, mount } from "../../football/js/ui/dom.js";
import { icon } from "../../football/js/ui/icons.js";

// what to press, on a keyboard and on a touch screen
const P = (key, touch) => ({ key, touch });
export const LESSONS = [
  { id: "skate", title: "Skating", sub: "Move, sprint and deke", puck: "you", goals: [
    { id: "move", text: "Skate around", how: P("Use W A S D or the arrow keys. Up is always toward the net you're attacking.", "Slide your left thumb on the ice. Up is always toward the net you're attacking.") },
    { id: "sprint", text: "Sprint for a moment", how: P("Hold SHIFT while you skate. It uses up energy, the bar under his name.", "Push the stick all the way out. It uses up energy.") },
    { id: "deke", text: "Deke with the puck", how: P("Press Q while you have the puck, steering left or right.", "Tap Deke while you have the puck.") }] },
  { id: "pass", title: "Passing", sub: "Move the puck and set up one-timers", puck: "you", goals: [
    { id: "pass", text: "Complete 3 passes", n: 3, how: P("Steer toward a teammate and press E. The ring on the ice shows who gets it.", "Steer toward a teammate and tap Pass. The ring on the ice shows who gets it.") },
    { id: "onetimer", text: "Take a one-timer", how: P("Near their net, pass with E, then press SPACE before the puck arrives: he shoots it first touch.", "Near their net, tap Pass, then One-timer before the puck arrives.") }] },
  { id: "shoot", title: "Shooting", sub: "Wrist shots, slap shots and picking corners", puck: "you", goals: [
    { id: "wrist", text: "Take a quick wrist shot", how: P("Skate over their blue line and tap SPACE. It's fast to get off and accurate.", "Skate over their blue line and tap Shoot.") },
    { id: "slap", text: "Take a slap shot", how: P("Hold SPACE until the bar turns orange, then let go. It's hard, but takes time.", "Hold Shoot until the bar turns orange, then let go.") },
    { id: "goal", text: "Score a goal", how: P("Get close. While you hold SPACE, steer left or right to pick a corner, up for high, down for low.", "Get close. While you hold Shoot, steer left or right to pick a corner, up for high, down for low.") }] },
  { id: "defend", title: "Defense", sub: "Take the puck back", puck: "them", goals: [
    { id: "switch", text: "Switch to another player", how: P("Press E when the other team has the puck to take over the skater nearest to it.", "Tap Switch when the other team has the puck.") },
    { id: "poke", text: "Poke the puck away", how: P("Get within a stick's length, facing him, and press SPACE. From behind, you might trip him.", "Get within a stick's length, facing him, and tap Poke.") },
    { id: "check", text: "Land a body check", how: P("Skate at the puck carrier and press F just before you reach him.", "Skate at the puck carrier and tap Check just before you reach him.") },
    { id: "block", text: "Get down to block a shot", how: P("Stand between the shooter and the net and press Q.", "Stand between the shooter and the net and tap Block.") }] },
  { id: "face", title: "Face-offs", sub: "Win the draw", puck: "face", goals: [
    { id: "draw", text: "Win 2 face-offs", n: 2, how: P("Press SPACE right when the puck drops. Too early and you lose it. Hold a direction to choose where it goes.", "Tap Draw right when the puck drops. Too early and you lose it.") }] },
];

export class Tutorial {
  constructor(app, id) {
    this.app = app; this.lesson = LESSONS.find((l) => l.id === id) || LESSONS[0];
    this.count = {}; this.done = new Set(); this.t = 0; this.held = 0; this.again = 0;
    this.el = h("div", { class: "tut2" });
    document.getElementById("hud").appendChild(this.el);
    this.draw();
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
      if (e.t === "shot" && e.side === u) this.add(e.oneTimer ? "onetimer" : e.power > 0.45 ? "slap" : "wrist");
      if (e.t === "goal" && e.side === u) this.add("goal");
      if (e.t === "switch" && e.side === u) this.add("switch");
      if (e.t === "steal" && e.side === u) this.add("poke");
      if (e.t === "hit" && e.side === u) this.add("check");
      if (e.t === "blockTry" && M.bodies[e.i]?.side === u) this.add("block");
      if (e.t === "foWin") { if (e.side === u) this.add("draw"); this.again = 1.4; }
    }
  }
  update(dt, inp) {
    const M = this.app.match, u = this.app.side, o = M.owner(), want = this.lesson.puck;
    if (this.touch !== this.app.input.touchMode) this.draw();
    M.clock = Math.max(M.clock, 600); // practice never runs out
    if (M.phase !== "live") { this.held = 0; return; }
    if (inp) { const m = Math.hypot(inp.mx, inp.mz); if (m > 0.4) { this.add("move", dt / 2); if (inp.sprint) this.add("sprint", dt / 1.2); } }
    if (want === "face") { if ((this.again -= dt) <= 0) M.setFaceoff(0, 0); }
    else {
      // the side that's practicing gets the puck back soon after losing it
      const side = want === "you" ? u : 1 - u;
      this.held = !o || o.side !== side ? this.held + dt : 0;
      if (this.held > (want === "you" ? 2.2 : 3.5)) {
        const near = M.skaters(side).filter((b) => b.down <= 0).sort((a, b) => Math.hypot(a.x - M.puck.x, a.z - M.puck.z) - Math.hypot(b.x - M.puck.x, b.z - M.puck.z))[0];
        if (near) { M.puck.shot = M.puck.pass = null; M.puck.n++; M.gain(near, true); }
        this.held = 0;
      }
    }
    if (this.finished && (this.finished -= dt) <= 0) { this.finished = 0; this.app.lessonDone(); }
  }
}
