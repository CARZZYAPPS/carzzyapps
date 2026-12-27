// Tutorial lessons: one step at a time. A big prompt says exactly what to press right now, on whatever the player is
// using (mouse, keys, gamepad or touch), and a yellow light on the ice shows where. Only the players a
// lesson needs are out there; the last lesson is a real game against a full team.
import { h, mount } from "../../football/js/ui/dom.js";
import { icon } from "../../football/js/ui/icons.js";
import { RINK } from "./engine/data.js";
import { PASS_MAX } from "./engine/match.js";

// who's on the ice (`us`, `them`): 0 center, 1 and 2 wings, 3 and 4 defense, 5 goalie. Without them, everyone.
// `puck`: who gets it back after losing it ("face": a new face-off, "game": nobody, it's played for real).
// A goal with `goalie` has their goalie in net.
export const LESSONS = [
  { id: "skate", title: "Skating", sub: "Move, sprint and deke", puck: "you", us: [0], them: [], goals: [
    { id: "move", text: "Skate to 3 yellow lights", n: 3 }, { id: "sprint", text: "Sprint to a far one" }, { id: "dekeL", text: "Deke left" }, { id: "dekeR", text: "Deke right" }] },
  { id: "pass", title: "Passing", sub: "Move the puck and set up one-timers", puck: "you", us: [0, 1, 2, 3, 4], them: [], goals: [
    { id: "pass", text: "Complete 3 passes", n: 3 }, { id: "hard", text: "Hold for a fast pass" }, { id: "saucer", text: "Send a saucer pass" }, { id: "onetimer", text: "Take a one-timer" }] },
  { id: "shoot", title: "Shooting", sub: "Wrist shots, slap shots and picking corners", puck: "you", us: [0], them: [], goals: [
    { id: "wrist", text: "Take a quick wrist shot" }, { id: "slap", text: "Take a slap shot" }, { id: "goal", text: "Score on the goalie", goalie: true }] },
  { id: "defend", title: "Defense", sub: "Take the puck back", puck: "them", us: [0, 3, 5], them: [0], goals: [
    { id: "switch", text: "Switch to another player" }, { id: "poke", text: "Poke the puck away" }, { id: "block", text: "Get down to block a shot" }] },
  { id: "check", title: "Body checking", sub: "Hit the puck carrier and take the puck", puck: "them", us: [0], them: [0], goals: [
    { id: "check", text: "Land 2 body checks", n: 2 }, { id: "big", text: "Sprint in for a big hit" }, { id: "take", text: "Hit him, then take the puck" }] },
  { id: "goalie", title: "Goalie: stopping shots", sub: "Take over your goalie, drop, dive and save", puck: "them", us: [0, 5], them: [0], goals: [
    { id: "tend", text: "Take over your goalie" }, { id: "fly", text: "Drop into the butterfly" }, { id: "dive", text: "Dive across the net" }, { id: "save", text: "Make 2 saves", n: 2 }] },
  { id: "goalie2", title: "Goalie: playing the puck", sub: "Cover it, pass it, and go out to get it", puck: "them", us: [0, 5], them: [0], goals: [
    { id: "cover", text: "Cover a loose puck" }, { id: "gpass", text: "Pass the puck out to a teammate" }, { id: "play", text: "Go behind the net and clear the puck" }] },
  { id: "face", title: "Face-offs", sub: "Win the draw", puck: "face", us: [0, 3, 4], them: [0], goals: [{ id: "draw", text: "Win 2 face-offs", n: 2 }] },
  { id: "game", title: "Practice game", sub: "Put it all together against a full team", puck: "game", goals: [
    { id: "pass", text: "Complete 3 passes", n: 3 }, { id: "steal", text: "Take the puck away" }, { id: "shot", text: "Take 2 shots", n: 2 }, { id: "goal", text: "Score a goal" }] },
];

// what each action is called on each kind of controls
const KEYS = {
  mouse: { shoot: "LEFT CLICK", pass: "RIGHT CLICK", saucer: "CTRL + RIGHT CLICK", cancel: "ALT", check: "F", dekeL: "Q", dekeR: "E", sprint: "SHIFT", goalie: "X" },
  keys: { shoot: "SPACE", pass: "RIGHT CLICK", saucer: "CTRL + RIGHT CLICK", cancel: "ALT", check: "F", dekeL: "Q", dekeR: "E", sprint: "SHIFT", goalie: "X" },
  pad: { shoot: "X", pass: "A", saucer: "Y", cancel: "B", check: "B", dekeL: "LB", dekeR: "RB", sprint: "LT", goalie: "RIGHT STICK (press it)" },
};
const TOUCH = { shoot: "Shoot", pass: "Pass", saucer: "Saucer", check: "Check", dekeL: "Deke", dekeR: "Deke", poke: "Poke", switch: "Switch", block: "Block", dump: "Dump", draw: "Draw", onetimer: "One-timer", goalie: "Goalie", fly: "Down", cover: "Cover", clear: "Clear", diveL: "Dive", diveR: "Dive" };
const LINKS = { poke: "shoot", draw: "shoot", onetimer: "shoot", switch: "pass", block: "dekeL", dump: "check", fly: "sprint", cover: "check", clear: "check", diveL: "dekeL", diveR: "dekeR" };  // the same button, named for what it does right now

// a mouse with the button to press lit up
const mouse = (side) => h("span", { class: "tut-mousepic", html: `<svg width="1em" height="1.3em" viewBox="0 0 20 26" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${side === "left" ? "M10 2v9H3V9a7 7 0 017-7z" : "M10 2v9h7V9a7 7 0 00-7-7z"}" fill="#ffd23f" stroke="none"/><rect x="3" y="2" width="14" height="22" rx="7"/><path d="M10 2v9M3 11h14"/></svg>` });

export class Tutorial {
  constructor(app, id) {
    this.app = app; this.lesson = LESSONS.find((l) => l.id === id) || LESSONS[0];
    this.count = {}; this.done = new Set(); this.held = 0; this.again = 0; this.praise = 0; this.key = "";
    this.mark = null;          // the yellow light: { x, z, r, color }
    if (this.lesson.us) app.match.cfg.easy = 0.62;  // slow opponents
    this.el = h("div", { class: "tut2" });
    this.prompt = h("div", { class: "tut-prompt", role: "status" });
    document.getElementById("hud").append(this.el, this.prompt);
    this.draw();
    if (this.lesson.puck === "face") { this.setOut(); app.match.setFaceoff(0, 0, true); }
    else if (this.lesson.us) this.restart();
  }
  destroy() { this.el.remove(); this.prompt.remove(); this.mark = null; }

  get inNet() { return this.lesson.id.startsWith("goalie"); }
  get tended() { return this.lesson.id === "goalie2" || this.done.has("tend"); }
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

  setOut() {
    const L = this.lesson, them = this.goal?.goalie ? [...L.them, 5] : L.them;
    const us = this.inNet && this.tended ? (this.goal?.id === "gpass" ? [3, 4, 5] : [5]) : L.us;     // in net he's on his own
    this.app.match.only = this.app.side === 0 ? [us, them] : [them, us];
  }
  // Only the players this lesson needs, where they should start, and the puck to whoever starts with it.
  restart() {
    const M = this.app.match, u = this.app.side, L = this.lesson, A = M.att(u), G = RINK.GOAL;
    const spots = this.inNet ? [[[0, -G + 14], null, null, [8, -G + 15], [-8, -G + 15]], [[(this.turn = -(this.turn || 1)) * 5, (["save", "cover"].includes(this.goal?.id) ? 17 : 34) - G]]] : L.puck === "them" ? [[[0, -6], null, null, [-6, -16]], [[0, 7]]]
      : L.id === "shoot" ? [[[0, G - 22]], []] : L.id === "pass" ? [[[0, 2], [8, 9], [-8, 9], [6, -5], [-6, -5]], []] : [[[0, this.goal?.id === "sprint" ? -28 : -12]], []];
    this.light = null;
    this.setOut();
    for (const b of M.bodies) {
      b.on = M.only[b.side].includes(b.k);
      if (M.isG(b)) continue;
      const s = b.on && spots[b.side === u ? 0 : 1][b.k];
      if (s) Object.assign(b, { x: s[0] * A, z: s[1] * A, vx: 0, vz: 0, face: M.att(b.side) > 0 ? 0 : Math.PI, wind: -1, down: 0, noTake: 0, cool: 0, act: null });
    }
    M.phase = "live"; M.pt = 0; M.fo = null;
    this.give(M.bodies[(L.puck === "them" ? 1 - u : u) * 6]);
    M.ctrl[u] = M.tend[u] ? u * 6 + 5 : u * 6;
    if (this.goal?.id === "play") this.behind();
    if (this.goal?.id === "gpass") {      // already on his stick
      const P = M.puck, g = M.goalie(u);
      Object.assign(g, { x: 0, z: -A * (G - 2), vx: 0, vz: 0, diveT: 0, cool: 0, smother: false, face: A > 0 ? 0 : Math.PI });
      P.owner = -1; P.shot = P.pass = null; P.n++; M.gain(g, false, true);
    }
    if (this.goal?.id === "cover") {      // a puck lying in front of him, and a man on his way to it
      const P = M.puck, g = M.goalie(u);
      Object.assign(g, { x: 0, z: -A * (G - 1.2), vx: 0, vz: 0, diveT: 0, cool: 0, noTake: 0.3 });
      Object.assign(P, { owner: -1, x: this.turn * 0.9, z: -A * (G - 2.8), vx: 0, vz: 0, y: 0 }); P.n++;
    }
  }
  // A dump-in lying behind his net.
  behind() {
    const M = this.app.match, P = M.puck, A = M.att(this.app.side), g = M.goalie(this.app.side);
    Object.assign(g, { x: 0, z: -A * (RINK.GOAL - 1.2), vx: 0, vz: 0, diveT: 0, cool: 0, play: false });
    Object.assign(P, { owner: -1, x: 1.6, z: -A * (RINK.GOAL + 2.8), vx: 0, vz: 0, y: 0 }); P.n++;
  }
  give(b) { const p = this.app.match.puck; p.shot = p.pass = null; p.n++; p.y = 0; this.app.match.gain(b, true); this.held = 0; }

  onEvents(ev) {
    const M = this.app.match, u = this.app.side;
    for (const e of ev) {
      const mine = e.side === u;
      if (e.t === "deke" && M.bodies[e.i]?.side === u) this.add(e.dir > 0 ? "dekeL" : "dekeR");
      if (e.t === "catch" && mine) { this.add("pass"); this.add("gpass"); }
      if (e.t === "pickup" && mine && this.hit > 0) this.add("take");
      if (e.t === "pass" && mine && M.bodies[e.i]?.k === 5) this.add("play");
      if (e.t === "pass" && mine) { if (e.hard) this.add("hard"); if (e.saucer) this.add("saucer"); }
      if (e.t === "shot" && mine) this.add("shot");
      if ((e.t === "steal" || e.t === "hit") && mine) this.add("steal");
      if (e.t === "shot" && mine) this.add(e.oneTimer ? "onetimer" : this.goal?.id === "slap" && e.power > 0.45 ? "slap" : "wrist");
      if (e.t === "goal" && mine) this.add("goal");
      if (e.t === "switch" && mine) this.add("switch");
      if (e.t === "steal" && mine) this.add("poke");
      if (e.t === "hit" && mine) { this.hit = 6; this.add("check"); if (e.big) this.add("big"); }
      if (e.t === "blockTry" && M.bodies[e.i]?.side === u) this.add("block");
      if (e.t === "tend" && mine && e.on) this.add("tend");
      if (e.t === "save" && mine) this.add("save");
      if (e.t === "pickup" && mine && M.bodies[e.i]?.k === 5 && M.bodies[e.i].smother) this.add("cover");
      if (e.t === "foWin") { if (mine) this.add("draw"); else this.lost = 1.3; this.again = 1.6; }
    }
  }

  // The practice game: which of the lessons the player needs right now.
  play(c, o) {
    const M = this.app.match, u = this.app.side, g = this.goal.id;
    if (M.phase !== "live") return "draw";
    if (o ? o.side !== u : M.puck.side === 1 - u) return "poke";
    return g === "steal" ? "dump" : g === "pass" ? "pass" : "goal";
  }
  // What to say and light up right now: { say: [text and buttons], hot: press it this instant, mark, slow }.
  // In `say`, { b: action } is a button.
  now(c, o, inp) {
    const M = this.app.match, u = this.app.side, A = M.att(u), P = M.puck, game = this.lesson.puck === "game", id = game ? this.play(c, o) : this.goal.id, G = RINK.GOAL, dev = this.app.input.device, pointer = dev === "mouse";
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
      return { mark: r, say: !far ? [go, " the yellow light", pointer ? ". You skate to where you point the mouse" : ""]
        : pointer ? ["Point at the far yellow light and hold ", b("sprint"), " with your other hand to sprint to it"] : dev === "touch" ? ["Push the stick all the way out to sprint to the yellow light"] : ["Hold ", b("sprint"), " and race to the yellow light"] };
    }
    if (id === "dump") return have ? { say: ["Press ", b("dump"), " to send the puck down the ice, then go take it from them"], hot: true } : loose;
    if (id === "dekeL" || id === "dekeR") {
      const way = id === "dekeL" ? "left" : "right";
      return !have ? loose : { say: dev === "touch" ? [`Steer ${way} and tap `, b(id), ` to cut ${way} around a defender`] : ["Press ", b(id), ` to cut ${way} around a defender`], hot: true };
    }
    if (["pass", "hard", "saucer", "onetimer"].includes(id)) {
      const ot = id === "onetimer";
      if (P.pass && P.side === u) return ot ? { say: ["NOW! ", b("onetimer"), " before the puck gets there"], hot: true, slow: true, mark: at(0, G, 1.5) } : { say: ["Here it comes..."] };
      if (!have) return loose;
      if (ot && up < G - 17) return { say: [pointer ? "Point at" : "Skate to", " the yellow light, close to their net"], mark: at(5, G - 11, 2) };
      const t = M.passTarget(c, inp?.mx || 0, inp?.mz || 0)?.b, near = t || M.skaters(u).filter((x) => x !== c).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0];
      if (id === "hard") return { say: c.passT >= PASS_MAX ? ["Let go!"] : c.passT >= 0 ? ["Keep holding..."] : [pointer ? "Point at a teammate, then HOLD " : "Steer toward a teammate, then HOLD ", b("pass"), " for a fast pass. ", ...(dev === "touch" ? ["Slide your thumb off the button to cancel"] : [b("cancel"), " cancels it"])], hot: !!t, mark: near && { x: near.x, z: near.z, r: 1.3 } };
      if (id === "saucer") return { say: [pointer ? "Point at a teammate, then " : "Steer toward a teammate, then ", b("saucer"), " to flip the puck over sticks"], hot: !!t, mark: near && { x: near.x, z: near.z, r: 1.3 } };
      return { say: [pointer ? "Point at a teammate, then " : "Steer toward a teammate, then ", b("pass"), " to pass", ot ? ". Get ready to shoot!" : ""], hot: !!t, mark: near && { x: near.x, z: near.z, r: 1.3 } };
    }
    if (["wrist", "slap", "goal"].includes(id)) {
      if (!have) return game ? loose : P.shot || !this.held ? { say: ["Good shot! The puck is coming back to you"] } : loose;
      const range = id === "slap" ? 22 : id === "goal" ? 11 : 16;
      if (up > G - 1.5) return { say: ["You went past the net. Skate back out in front of it"], mark: at(0, G - 9, 2) };
      if (toNet > range && c.wind < 0) return { say: [pointer ? "Point at" : "Skate to", " the yellow light, in front of their net"], mark: at(0, G - range + 3, 2) };
      const net = at(0, G, 1.5);
      if (id === "slap") return c.wind >= 0 && c.slap ? { say: ["Here comes the slap shot!"], mark: net } : { say: [dev === "touch" ? "Tap " : "Press ", b("shoot"), " TWICE, fast"], hot: true, mark: net };
      if (id === "wrist") return { say: ["Tap ", b("shoot"), " once to shoot"], hot: true, mark: net };
      // the corner the goalie leaves open
      const g = M.goalie(1 - u), corner = { x: (g.x - c.x * 0.1 > 0 ? -1 : 1) * RINK.NET_W * 0.82, z: G * A, r: 0.45 };
      return { say: pointer ? ["Point at the yellow light in the open corner, then ", b("shoot")] : ["Hold ", b("shoot"), ", steer left or right to pick a corner, then let go"], hot: true, mark: corner };
    }
    if (id === "draw") {
      const f = M.fo;
      if (game && M.phase !== "faceoff") return { say: [M.phase === "goal" ? "Goal!" : "Get ready for the face-off"] };
      if (M.phase !== "faceoff" || !f) return { say: [this.lost > 0 ? "They won that one. Try again!" : "Nice draw! Here comes another one"] };
      if (f.press[u] !== null) return { say: ["Good timing!"] };
      if (!f.dropped && f.early?.[u]) return { say: ["Too early! Wait until the referee lets go, then ", b("draw")], bad: true };
      return f.dropped ? { say: ["NOW! ", b("draw")], hot: true, slow: true, mark: { x: f.x, z: f.z, r: 1.2 } } : { say: ["Watch the puck in the referee's hand. When it drops, ", b("draw"), "..."] };
    }
    // ---- in net
    if (id === "tend") return { say: ["Press ", b("goalie"), " to play in net yourself"], hot: true, mark: { x: M.goalie(u).x, z: M.goalie(u).z, r: 1.4 } };
    if (this.inNet) {
      // the spot between the puck and the middle of the net
      const dx = P.x, dz = P.z + A * G, d = Math.hypot(dx, dz) || 1, spot = { x: dx / d * 1.7, z: -A * G + dz / d * 1.7, r: 0.55 }, move = pointer ? "Point your mouse at" : dev === "touch" || dev === "pad" ? "Push the stick toward" : "Use W A S D to move to";
      if (id === "fly") { if (c.fly) { this.low = (this.low || 0) + this.dt; if (this.low > 0.7) this.add("fly"); } return { say: ["Hold ", b("fly"), " to drop down. That stops low shots"], hot: true }; }
      if (id === "dive") { if (c.diveT > 0) this.add("dive"); return { say: dev === "touch" ? ["Steer left or right and tap ", b("diveL"), " to reach a corner"] : ["Press ", b("diveL"), " to dive left or ", b("diveR"), " to dive right"], hot: true }; }
      if (id === "cover" && o === c && c.smother) this.add("cover");      // he slid onto it first, and then covered it
      if (id === "cover") return { say: P.owner < 0 ? ["A loose puck! ", b("cover"), " to cover it before he gets there"] : o === c ? ["You've got it! Now ", b("cover"), " to cover it"] : ["He got there first. Here comes another one"], hot: P.owner < 0 || o === c, mark: P.owner < 0 ? { x: P.x, z: P.z, r: 0.8 } : null };
      if (id === "gpass") {
        const t = o === c && M.passTarget(c, inp?.mx || 0, inp?.mz || 0)?.b;
        return o === c ? { say: [pointer ? "The puck is on your stick. Point at a teammate, then " : "The puck is on your stick. Steer toward a teammate, then ", b("pass")], hot: !!t, mark: t && { x: t.x, z: t.z, r: 1.3 } } : { say: P.pass ? ["Here it goes..."] : ["Here comes another one"] };
      }
      if (id === "play") return o === c ? { say: ["Point up the ice, then ", b("clear"), " to clear it"], hot: true } : P.owner < 0 ? { say: [pointer ? "Point your mouse around the net to" : "Skate around the net to", " the puck. Only you can go get it"], mark: { x: P.x, z: P.z, r: 0.9 } } : { say: ["He got there first. Here comes another one"] };
      return { say: P.shot ? ["Here it comes!"] : [move, " the yellow light to stay in front of the puck. Hold ", b("fly"), " for a low shot"], mark: spot };
    }
    // ---- defense
    if (game && !o) return loose;
    if (id === "take" && this.hit > 0 && !o) return { say: ["He lost it! Go get the puck"], hot: true, mark: { x: P.x, z: P.z, r: 1 } };
    if (this.lesson.id === "check" && !o) return { say: [this.hit > 0 ? "What a hit! He'll get the puck back in a moment" : "The puck's loose. He'll get it back in a moment"] };
    if (!o || o.side === u) return { say: ["You've got it! They'll get the puck back in a moment"] };
    const m = { x: o.x, z: o.z, r: 1.4, color: "#ff5a3c" }, d = id === "poke" ? Math.hypot(P.x - c.x, P.z - c.z) : Math.hypot(o.x - c.x, o.z - c.z);
    if (id === "switch") return { say: ["Press ", b("switch"), " to switch to your player closest to the puck"], hot: true, mark: m };
    if (id === "block") return { say: ["Get between the puck and your net, then ", b("block"), " to slide and block"], hot: true, mark: m };
    if (this.lesson.id === "check" && d > 3.2) return { say: [pointer ? "Point your mouse at" : "Skate at", " the player in the red light", ...(id === "big" ? [" from far away and hold ", b("sprint"), ". Speed makes it a big hit"] : [". Come at him from the front or side: hits from behind can be a penalty", ...(pointer || dev === "keys" ? [". Hold ", b("sprint"), " to catch him"] : [])])], mark: m };
    if (d > (id === "poke" ? 1.95 : 3.2)) return { say: [pointer ? "Point your mouse at" : "Skate at", " the player with the puck, in the red light", ...(pointer || dev === "keys" ? [", and hold ", b("sprint"), " to catch him"] : [])], mark: m };
    return { say: id === "poke" ? ["NOW! ", b("poke"), " to knock the puck away"] : ["NOW! ", b("check"), " to hit him"], hot: true, slow: true, mark: m };
  }

  show(x) {
    const dev = this.app.input.device, name = (k) => (dev === "touch" ? TOUCH[k] : KEYS[dev][LINKS[k] || k]);
    const key = dev + JSON.stringify([x.say, x.hot, x.bad]);
    if (key === this.key) return;
    this.key = key;
    this.prompt.className = `tut-prompt${x.hot ? " hot" : ""}${x.bad ? " bad" : ""}${this.inNet ? " net" : ""}`;
    mount(this.prompt, x.say.map((s) => { const n = s?.b && name(s.b); return n ? h("span", { class: "tut-key" }, n === "LEFT CLICK" ? mouse("left") : n?.endsWith("RIGHT CLICK") ? mouse("right") : null, h("kbd", null, n)) : s; }));
  }

  update(dt, inp) {
    const M = this.app.match, u = this.app.side, L = this.lesson;
    this.dt = dt; this.hit = Math.max(0, (this.hit || 0) - dt);
    M.clock = Math.max(M.clock, 600);                              // practice never runs out,
    for (const id in M.energy) M.energy[id] = Math.max(M.energy[id], 0.7);  // and nobody gets tired
    if (this.inNet && this.tended && !M.tend[u]) { M.playGoalie(u, true); M.drain(); }
    this.lost = Math.max(0, (this.lost || 0) - dt);
    if (L.us && L.puck !== "face") { if (M.phase === "faceoff") this.restart(); }
    else if (L.puck === "face" && (M.phase === "live" && (this.again -= dt) <= 0)) M.setFaceoff(0, 0);
    if (M.phase === "live" && L.us && L.puck !== "face") {
      // the side that's practicing gets the puck back soon after losing it
      const o = M.owner(), side = L.puck === "you" ? u : 1 - u;
      this.held = !o || o.side !== side ? this.held + dt : 0;
      if (this.held > (L.puck === "you" ? 2 : this.goal?.id === "cover" ? 5 : this.goal?.id === "play" ? 9 : ["take", "gpass"].includes(this.goal?.id) ? 5 : 2.4)) {
        if (L.puck === "them" || L.id === "shoot") this.restart();
        else this.give(M.bodies[M.ctrl[u]] || M.bodies[u * 6]);
      }
    }
    if (this.finished && (this.finished -= dt) <= 0) { this.finished = 0; this.mark = null; this.app.lessonDone(); return; }
    const was = this.praise;
    this.praise = Math.max(0, was - dt);
    if (was && !this.praise && this.goal && ["skate", "shoot", "defend", "check", "goalie", "goalie2"].includes(L.id)) this.restart();   // a clean start for the next step
    const c = M.bodies[M.ctrl[u]], x = this.praise > 0 || !this.goal ? { say: ["Nice!"], hot: true } : c && this.now(c, M.owner(), inp);
    this.mark = x?.mark || null;
    if (x?.slow) this.app.slow = 0.05;                             // slow motion while there's something to press in time
    if (x) this.show(x);
  }
}
