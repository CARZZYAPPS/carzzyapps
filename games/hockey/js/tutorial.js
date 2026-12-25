// Tutorial lessons: one step at a time. A big prompt says exactly what to press right now, on whatever the player is
// using (mouse, keys, gamepad or touch), and a yellow light on the ice shows where. There are no face-offs, line
// changes or extra opponents in the way.
import { h, mount } from "../../football/js/ui/dom.js";
import { icon } from "../../football/js/ui/icons.js";
import { RINK } from "./engine/data.js";

export const LESSONS = [
  { id: "skate", title: "Skating", sub: "Move, sprint and deke", puck: "you", goals: [
    { id: "move", text: "Skate to 3 yellow lights", n: 3 }, { id: "sprint", text: "Sprint to a far one" }, { id: "deke", text: "Deke with the puck" }] },
  { id: "pass", title: "Passing", sub: "Move the puck and set up one-timers", puck: "you", goals: [
    { id: "pass", text: "Complete 3 passes", n: 3 }, { id: "onetimer", text: "Take a one-timer" }] },
  { id: "shoot", title: "Shooting", sub: "Wrist shots, slap shots and picking corners", puck: "you", goals: [
    { id: "wrist", text: "Take a quick wrist shot" }, { id: "slap", text: "Take a slap shot" }, { id: "goal", text: "Score a goal" }] },
  { id: "defend", title: "Defense", sub: "Take the puck back", puck: "them", goals: [
    { id: "switch", text: "Switch to another player" }, { id: "poke", text: "Poke the puck away" }, { id: "check", text: "Land a body check" }, { id: "block", text: "Get down to block a shot" }] },
  { id: "face", title: "Face-offs", sub: "Win the draw", puck: "face", goals: [{ id: "draw", text: "Win 2 face-offs", n: 2 }] },
];

// what each action is called on each kind of controls
const KEYS = {
  mouse: { shoot: "LEFT CLICK", pass: "RIGHT CLICK", check: "F", deke: "Q", sprint: "SHIFT" },
  keys: { shoot: "SPACE", pass: "E", check: "F", deke: "Q", sprint: "SHIFT" },
  pad: { shoot: "X", pass: "A", check: "B", deke: "Y", sprint: "LT" },
};
const TOUCH = { shoot: "Shoot", pass: "Pass", check: "Check", deke: "Deke", poke: "Poke", switch: "Switch", block: "Block", draw: "Draw", onetimer: "One-timer" };
const LINKS = { poke: "shoot", draw: "shoot", onetimer: "shoot", switch: "pass", block: "deke" };  // the same button, named for what it does right now

// a mouse with the button to press lit up
const mouse = (side) => h("span", { class: "tut-mousepic", html: `<svg width="1em" height="1.3em" viewBox="0 0 20 26" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${side === "left" ? "M10 2v9H3V9a7 7 0 017-7z" : "M10 2v9h7V9a7 7 0 00-7-7z"}" fill="#ffd23f" stroke="none"/><rect x="3" y="2" width="14" height="22" rx="7"/><path d="M10 2v9M3 11h14"/></svg>` });

export class Tutorial {
  constructor(app, id) {
    this.app = app; this.lesson = LESSONS.find((l) => l.id === id) || LESSONS[0];
    this.count = {}; this.done = new Set(); this.held = 0; this.again = 0; this.praise = 0; this.key = "";
    this.mark = null;          // the yellow light: { x, z, r, color }
    app.match.cfg.easy = 0.62;  // slow opponents
    this.el = h("div", { class: "tut2" });
    this.prompt = h("div", { class: "tut-prompt", role: "status" });
    document.getElementById("hud").append(this.el, this.prompt);
    this.draw();
    if (this.lesson.puck !== "face") this.restart();
  }
  destroy() { this.el.remove(); this.prompt.remove(); this.mark = null; }

  get goal() { return this.lesson.goals.find((g) => !this.done.has(g.id)); }
  add(id, n = 1) {
    const g = this.goal;
    if (g?.id !== id || this.praise > 0) return;       // one at a time, in order
    this.count[id] = (this.count[id] || 0) + n;
    this.app.audio.ui("confirm");
    if (this.count[id] >= (g.n || 1)) {
      this.done.add(id);
      this.praise = 1.3;
      if (!this.goal) this.finished = 1.6;
    }
    this.draw();
  }
  // the checklist
  draw() {
    const next = this.goal, i = this.lesson.goals.indexOf(next);
    mount(this.el, h("div", { class: "tut2-t" }, this.lesson.title, h("small", null, next ? `Step ${i + 1} of ${this.lesson.goals.length}` : "Done")),
      this.lesson.goals.map((g) => h("div", { class: `pp-goal${this.done.has(g.id) ? " done" : g === next ? " next" : ""}` }, h("i", null, this.done.has(g.id) ? icon("check") : null), g.text, g.n && !this.done.has(g.id) ? ` (${this.count[g.id] || 0}/${g.n})` : "")));
  }

  // Only the players this lesson needs, where they should start, and the puck to whoever starts with it.
  restart() {
    const M = this.app.match, u = this.app.side, L = this.lesson, A = M.att(u), G = RINK.GOAL;
    const spots = L.puck === "them" ? (this.goal?.id === "switch" ? [[[0, -8], null, null, [-6, -16], [6, -16]], [[0, 5], [-7, 9]]] : [[[0, -6]], [[0, 7]]])
      : L.id === "shoot" ? [[[0, G - 22]], []] : L.id === "pass" ? [[[0, 2], [8, 9], [-8, 9], [6, -5], [-6, -5]], []] : [[[0, this.goal?.id === "sprint" ? -28 : -12]], []];
    this.light = null;
    for (const b of M.bodies) {
      if (M.isG(b)) continue;
      const s = spots[b.side === u ? 0 : 1][b.k];
      b.on = !!s;
      if (s) Object.assign(b, { x: s[0] * A, z: s[1] * A, vx: 0, vz: 0, face: M.att(b.side) > 0 ? 0 : Math.PI, wind: -1, down: 0, noTake: 0, cool: 0, act: null });
    }
    M.phase = "live"; M.pt = 0; M.fo = null;
    this.give(M.bodies[(L.puck === "them" ? 1 - u : u) * 6]);
    M.ctrl[u] = u * 6;
  }
  give(b) { const p = this.app.match.puck; p.shot = p.pass = null; p.n++; p.y = 0; this.app.match.gain(b, true); this.held = 0; }

  onEvents(ev) {
    const M = this.app.match, u = this.app.side;
    for (const e of ev) {
      const mine = e.side === u;
      if (e.t === "deke" && M.bodies[e.i]?.side === u) this.add("deke");
      if (e.t === "catch" && mine) this.add("pass");
      if (e.t === "shot" && mine) this.add(e.oneTimer ? "onetimer" : this.goal?.id === "slap" && e.power > 0.45 ? "slap" : "wrist");
      if (e.t === "goal" && mine) this.add("goal");
      if (e.t === "switch" && mine) this.add("switch");
      if (e.t === "steal" && mine) this.add("poke");
      if (e.t === "hit" && mine) this.add("check");
      if (e.t === "blockTry" && M.bodies[e.i]?.side === u) this.add("block");
      if (e.t === "foWin") { if (mine) this.add("draw"); else this.lost = 1.3; this.again = 1.6; }
    }
  }

  // What to say and light up right now: { say: [text and buttons], hot: press it this instant, mark, slow }.
  // In `say`, { b: action } is a button.
  now(c, o, inp) {
    const M = this.app.match, u = this.app.side, A = M.att(u), P = M.puck, id = this.goal.id, G = RINK.GOAL, dev = this.app.input.device, pointer = dev === "mouse";
    const at = (x, z, r = 1.6) => ({ x: x * A, z: z * A, r }), b = (k) => ({ b: k }), up = c.z * A, toNet = Math.hypot(c.x, G * A - c.z), have = o === c;
    const go = pointer ? "Point your mouse at" : dev === "touch" ? "Slide your left thumb toward" : dev === "pad" ? "Push the left stick toward" : "Use W A S D or the arrow keys to skate to";
    const loose = { say: ["Skate to the puck to pick it up"], mark: { x: P.x, z: P.z, r: 1 } };
    if (id === "move" || id === "sprint") {
      // the light is always ahead of him, where the camera can see it: once he's past it there's a new one
      const far = id === "sprint", ahead = far ? 24 : 9;
      if (this.light && up > this.light[1] + 4) this.light = null;
      if (!this.light) { if (up + ahead > G - 4) this.restart(); this.turn = -(this.turn || 1); this.light = [this.turn * (far ? 3 : 6), c.z * A + ahead]; }
      const r = at(...this.light, far ? 2.4 : 1.7);
      if (Math.hypot(c.x - r.x, c.z - r.z) < r.r + 0.6) { this.light = null; if (!far) this.add("move"); else if (this.ran > 0.5) this.add("sprint"); }
      if (far && inp?.sprint && Math.hypot(inp.mx, inp.mz) > 0.5) this.ran = (this.ran || 0) + this.dt;
      return { mark: r, say: !far ? [go, " the yellow light", pointer ? ". You skate to where you point" : ""]
        : pointer ? ["Point far away to sprint. Race to the yellow light!"] : dev === "touch" ? ["Push the stick all the way out to sprint to the yellow light"] : ["Hold ", b("sprint"), " and race to the yellow light"] };
    }
    if (id === "deke") return have ? { say: ["Press ", b("deke"), " to deke around a defender"], hot: true } : loose;
    if (id === "pass" || id === "onetimer") {
      const ot = id === "onetimer";
      if (P.pass && P.side === u) return ot ? { say: ["NOW! ", b("onetimer"), " before the puck gets there"], hot: true, slow: true, mark: at(0, G, 1.5) } : { say: ["Here it comes..."] };
      if (!have) return loose;
      if (ot && up < G - 17) return { say: [pointer ? "Point at" : "Skate to", " the yellow light, close to their net"], mark: at(5, G - 11, 2) };
      const t = M.passTarget(c, inp?.mx || 0, inp?.mz || 0)?.b, near = t || M.skaters(u).filter((x) => x !== c).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0];
      return { say: [pointer ? "Point at a teammate, then " : "Steer toward a teammate, then ", b("pass"), " to pass", ot ? ". Get ready to shoot!" : ""], hot: !!t, mark: near && { x: near.x, z: near.z, r: 1.3 } };
    }
    if (["wrist", "slap", "goal"].includes(id)) {
      if (!have) return P.shot || !this.held ? { say: ["Good shot! The puck is coming back to you"] } : loose;
      const range = id === "slap" ? 22 : id === "goal" ? 11 : 16;
      if (up > G - 1.5) return { say: ["You went past the net. Skate back out in front of it"], mark: at(0, G - 9, 2) };
      if (toNet > range && c.wind < 0) return { say: [pointer ? "Point at" : "Skate to", " the yellow light, in front of their net"], mark: at(0, G - range + 3, 2) };
      const net = at(0, G, 1.5);
      if (id === "slap") return c.wind < 0 ? { say: ["Press and HOLD ", b("shoot")], hot: true, mark: net } : c.wind < 0.55 ? { say: ["Keep holding ", b("shoot"), "..."], mark: net } : { say: ["LET GO NOW!"], hot: true, mark: net };
      if (id === "wrist") return { say: ["Tap ", b("shoot"), " to shoot"], hot: true, mark: net };
      return { say: pointer ? ["Point at a corner of the net, then ", b("shoot")] : ["Hold ", b("shoot"), ", steer left or right to pick a corner, then let go"], hot: true, mark: net };
    }
    if (id === "draw") {
      const f = M.fo;
      if (M.phase !== "faceoff" || !f) return { say: [this.lost > 0 ? "They won that one. Try again!" : "Nice draw! Here comes another one"] };
      if (f.press[u] !== null) return { say: [f.press[u] < 0 ? "Too early! Wait until the puck drops" : "Good timing!"], bad: f.press[u] < 0 };
      return f.dropped ? { say: ["NOW! ", b("draw")], hot: true, slow: true, mark: { x: f.x, z: f.z, r: 1.2 } } : { say: ["Wait for the puck to drop, then ", b("draw"), "..."], mark: { x: f.x, z: f.z, r: 1.2 } };
    }
    // ---- defense
    if (!o || o.side === u) return { say: ["You've got it! They'll get the puck back in a moment"] };
    const m = { x: o.x, z: o.z, r: 1.4, color: "#ff5a3c" }, d = id === "poke" ? Math.hypot(P.x - c.x, P.z - c.z) : Math.hypot(o.x - c.x, o.z - c.z);
    if (id === "switch") return { say: ["Press ", b("switch"), " to switch to your player closest to the puck"], hot: true, mark: m };
    if (id === "block") return { say: ["Get between the puck and your net, then ", b("block"), " to slide and block"], hot: true, mark: m };
    if (d > (id === "poke" ? 1.95 : 3.2)) return { say: [pointer ? "Point at" : "Skate at", " the player with the puck, in the red light"], mark: m };
    return { say: id === "poke" ? ["NOW! ", b("poke"), " to knock the puck away"] : ["NOW! ", b("check"), " to hit him"], hot: true, slow: true, mark: m };
  }

  show(x) {
    const dev = this.app.input.device, name = (k) => (dev === "touch" ? TOUCH[k] : KEYS[dev][LINKS[k] || k]);
    const key = dev + JSON.stringify([x.say, x.hot, x.bad]);
    if (key === this.key) return;
    this.key = key;
    this.prompt.className = `tut-prompt${x.hot ? " hot" : ""}${x.bad ? " bad" : ""}`;
    mount(this.prompt, x.say.map((s) => { const n = s?.b && name(s.b); return n ? h("span", { class: "tut-key" }, n === "LEFT CLICK" ? mouse("left") : n === "RIGHT CLICK" ? mouse("right") : null, h("kbd", null, n)) : s; }));
  }

  update(dt, inp) {
    const M = this.app.match, u = this.app.side, L = this.lesson;
    this.dt = dt;
    M.clock = Math.max(M.clock, 600);                              // practice never runs out,
    for (const id in M.energy) M.energy[id] = Math.max(M.energy[id], 0.7);  // and nobody gets tired
    this.lost = Math.max(0, (this.lost || 0) - dt);
    if (L.puck !== "face") { if (M.phase === "faceoff") this.restart(); }
    else if (M.phase === "live" && (this.again -= dt) <= 0) M.setFaceoff(0, 0);
    if (M.phase === "live" && L.puck !== "face") {
      // the side that's practicing gets the puck back soon after losing it
      const o = M.owner(), side = L.puck === "you" ? u : 1 - u;
      this.held = !o || o.side !== side ? this.held + dt : 0;
      if (this.held > (L.puck === "you" ? 2 : 2.4)) {
        if (L.puck === "them" || L.id === "shoot") this.restart();
        else this.give(M.bodies[M.ctrl[u]] || M.bodies[u * 6]);
      }
    }
    if (this.finished && (this.finished -= dt) <= 0) { this.finished = 0; this.mark = null; this.app.lessonDone(); return; }
    const was = this.praise;
    this.praise = Math.max(0, was - dt);
    if (was && !this.praise && (L.puck === "them" || L.id === "skate")) this.restart();   // a clean start for the next step (on defense, one against one)
    const c = M.bodies[M.ctrl[u]], x = this.praise > 0 || !this.goal ? { say: ["Nice!"], hot: true } : c && this.now(c, M.owner(), inp);
    this.mark = x?.mark || null;
    if (x?.slow) this.app.slow = 0.05;                             // slow motion while there's something to press in time
    if (x) this.show(x);
  }
}
