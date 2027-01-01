// Teaches someone new while they drive: which button to press, at the moment it's useful, until they've done it. What they've learned is
// kept for each kind of controls (`learned` in the settings), so someone who moves on to a phone is shown its buttons too.
import { h, mount } from "../../../sports/football/js/ui/dom.js";
import { mod } from "../engine/util.js";
import { icon } from "./icons.js";

const NEW = 3;             // how many races someone is new for
const SHOWN = 9, REST = 7, TRIES = 4;     // seconds a tip stays at most and then waits, and how often it's tried
const PAUSE = 1.3;         // seconds between two tips
const TOLD = 3.4;          // how long one stays that only tells something
const CRAFT = { plane: "plane", rocket: "rocket", ship: "spaceship" };
const k = (t) => h("kbd", null, t);

// The next corner: -1 left, 1 right, 0 none. from, to: seconds ahead.
function corner(c, from, to) {
  for (let t = from; t <= to; t += 0.15) { const b = c.track.at(c.s + Math.max(c.speed, 12) * t).k; if (Math.abs(b) > 0.006) return Math.sign(b); }
  return 0;
}

// when: is it useful now (what it returns goes to `say`)? did: is he doing it? hold: for how many seconds to have learned it. Without
// `did` it only tells something. say: the words for each kind of controls; nothing for one that doesn't need it. press: touch buttons to
// light up. The first in the list that fits is shown.
const TIPS = [
  { id: "auto", when: (c, r) => r.phase === "countdown" || r.t < 3, say: { mouse: () => ["Steer with the", k("Mouse"), "or drive with", k("W"), k("A"), k("S"), k("D")], touch: (_, S) => S.autoGas && ["The car speeds up by itself. You steer"] } },
  { id: "gas", when: (c, r) => r.phase === "countdown" || c.speed < 14, did: (c, how) => how.gas > 0.2, hold: 0.5,
    say: { keys: (_, S) => ["Hold", k("W"), "to drive", ...(S.mouse ? ["or move the", k("Mouse")] : [])], pad: () => ["Hold", k("RT"), "to drive"], touch: (_, S) => !S.autoGas && ["Hold Gas to drive"] }, press: () => ["gas"] },
  { id: "fall", when: (c) => c.fall && c.y - c.at.y > 8, did: (c, how) => Math.abs(how.steer) > 0.3, hold: 0.5,
    say: { keys: () => [k("A"), k("D"), "Steer to land on the road"], mouse: () => ["Move the", k("Mouse"), "or hold", k("A"), k("D"), "to land on the road"], pad: () => [k("Left stick"), "Steer to land on the road"], touch: () => ["Steer to land on the road"] } },
  { id: "ride", when: (c, r) => { const l = r.legs[c.leg], left = l.base + l.len - c.prog; return l.ride && left < 190 && left > 15 && CRAFT[l.kind]; }, say: { all: (what) => [`Drive up the ramp into the ${what}`] } },
  { id: "steer", when: (c) => c.ground && c.speed > 12 && corner(c, 0.1, 0.9), did: (c, how, dir) => how.steer * dir > 0.25, hold: 0.45,
    say: {
      keys: (d) => ["Hold", k(d < 0 ? "A" : "D"), `to turn ${d < 0 ? "left" : "right"}`], mouse: (d) => ["Move the", k("Mouse"), `${d < 0 ? "left" : "right"} or hold`, k(d < 0 ? "A" : "D"), `to turn ${d < 0 ? "left" : "right"}`],
      pad: (d) => ["Push the", k("Left stick"), d < 0 ? "left to turn left" : "right to turn right"],
      touch: (d, S) => { const w = d < 0 ? "left" : "right"; return S.touchSteer === "tilt" ? [`Tilt your phone ${w} to turn ${w}`] : S.touchSteer === "slide" ? [`Slide your left thumb to the ${w} to turn ${w}`] : ["Hold", k(icon(w)), `to turn ${w}`]; },
    }, press: (d) => [d < 0 ? "left" : "right"] },
  { id: "brake", when: (c, r, me) => me.hits > 1 && c.speed > 26 && corner(c, 0.3, 1.5), did: (c, how) => how.brake > 0.2, hold: 0.2,
    say: { keys: () => ["Too fast? Hold", k("S"), "to slow down"], mouse: () => ["Too fast? Hold", k("S"), "or the", k("Middle button"), "to slow down"], pad: () => ["Too fast? Hold", k("LT"), "to slow down"], touch: () => ["Too fast? Hold Brake to slow down"] }, press: () => ["brake"] },
  { id: "drift", after: "steer", when: (c) => c.ground && !c.off && c.speed > 20 && corner(c, 0, 0.7), did: (c) => !!c.drift, hold: 0.6,
    say: { keys: (d) => ["Hold", k("Shift"), "and", k(d < 0 ? "A" : "D"), "to drift. It fills your nitro"], mouse: () => ["Hold the", k("Left button"), "or", k("Shift"), "in the corner to drift. It fills your nitro"], pad: () => ["Hold", k("RB"), "in the corner to drift. It fills your nitro"], touch: () => ["Hold Drift in the corner. It fills your nitro"] }, press: () => ["drift"] },
  { id: "nitro", when: (c, r) => r.t > 4 && c.ground && !c.off && c.speed > 18 && c.nitro > 0.25 && !corner(c, 0, 1.4), did: (c) => c.burning, hold: 0.4,
    say: { keys: () => ["Hold", k("Space"), "for nitro"], mouse: () => ["Hold the", k("Right button"), "or", k("Space"), "for nitro"], pad: () => ["Hold", k("A"), "for nitro"], touch: () => ["Hold Nitro to go faster"] }, press: () => ["nitro"] },
  { id: "pad", after: "steer", when: (c) => c.ground && c.track.pads.some((q) => { const far = mod(q.s - c.s, c.track.length); return far > 25 && far < 130; }), say: { all: () => ["Drive over the blue arrows for a boost"] } },
  { id: "coins", after: "steer", when: (c, r) => r.t > 8 && c.ground && !corner(c, 0, 1), say: { all: () => ["Pick up coins to buy cars and upgrades"] } },
  { id: "pause", after: "nitro", when: (c, r) => r.t > 14 && !corner(c, 0, 1.2), say: { mouse: () => [k("P"), "pauses. You can turn the mouse off there"], keys: () => [k("P"), "pauses, and", k("C"), "changes the camera"] } },
];

export class Coach {
  // buttons: the touch buttons by name
  constructor(app, buttons) { this.app = app; this.buttons = buttons; this.el = h("div", { class: "h-tip", role: "status" }); this.hits = 0; }
  // Tips are for someone's first races, unless they turn them on or off.
  get on() { return this.app.settings.tips ?? this.app.profile.races < NEW; }
  // Turned on again, it starts over.
  turn(on) { const S = this.app.settings; S.tips = on; if (on) S.learned = {}; this.app.applySettings("tips"); if (!on) this.hide(); else this.tries = {}; }
  // The mouse and the keys work together and their tips name both, so they count as one.
  key(t) { const d = this.app.input.device; return `${d === "mouse" || d === "keys" ? "desk" : d}.${t.id}`; }
  knows(t) { return !!this.app.settings.learned?.[this.key(t)] || !this.words(t, 1); }
  learn(t) {
    const S = this.app.settings; (S.learned ||= {})[this.key(t)] = 1;
    if (TIPS.every((q) => q.id === "ride" || q.id === "fall" || q.id === "brake" || this.knows(q))) S.tips = undefined;      // nothing left to teach: as it was before he turned it on
    this.app.applySettings("tips");
  }
  words(t, what) { const f = t.say.all || t.say[this.app.input.device]; return f ? f(what, this.app.settings) : null; }

  start() { this.hits = 0; this.tries = {}; this.hide(); this.rest = 0; }
  hide() { this.tip = null; this.shown = ""; mount(this.el); this.light([]); }
  light(names) { for (const [n, el] of Object.entries(this.buttons)) el.classList.toggle("want", names.includes(n)); }
  hit(hard) { if (hard > 0.2) this.hits++; }

  // how: the controls being held. busy: something more important is on the screen.
  update(r, how, dt, busy) {
    const c = r.me, d = this.app.input.device;
    if (!this.on || busy || c.ride || r.phase === "done") { if (this.tip || this.shown) this.hide(); return; }
    this.rest = Math.max(0, this.rest - dt);
    for (const q of Object.values(this.tries)) q.wait -= dt;
    // what he does by himself doesn't have to be taught
    for (const t of TIPS) if (t.did && t !== this.tip && !this.knows(t)) {
      const q = (this.tries[t.id] ||= { n: 0, wait: 0, held: 0 }), dir = t.id === "steer" ? Math.sign(how.steer) : 1;
      q.held = (t.id !== "fall" || c.fall) && (r.phase === "racing" || t.id === "gas") && t.did(c, how, dir) ? q.held + dt : 0;
      if (q.held > t.hold + 0.3) this.learn(t);
    }
    const T = this.tip;
    if (T && this.device !== d && (!this.words(T, this.what) || [this.device, d].some((x) => x !== "mouse" && x !== "keys"))) this.hide();
    else if (T) {
      this.device = d;
      const now = T.when(c, r, this), q = this.tries[T.id];
      if (now) this.what = now;
      this.time += dt;
      if (this.done) { if ((this.done -= dt) <= 0) { this.hide(); this.rest = PAUSE; } return; }
      this.draw(T);
      if (T.did) {
        this.held = T.did(c, how, this.what) ? this.held + dt : 0;
        if (this.held >= T.hold) { this.learn(T); this.done = 1; this.el.classList.add("ok"); mount(this.el, icon("check"), h("span", null, "Nice!")); this.light([]); }
        else if (this.time > SHOWN || (!now && this.time > 2.2)) { q.wait = REST; if (++q.n >= TRIES) this.learn(T); this.hide(); this.rest = PAUSE; }
      } else if (this.time > TOLD) { this.learn(T); this.hide(); this.rest = PAUSE; }
      return;
    }
    if (this.rest) return;
    for (const t of TIPS) {
      if (this.knows(t) || (t.after && !this.knows(TIPS.find((q) => q.id === t.after)))) continue;
      const q = (this.tries[t.id] ||= { n: 0, wait: 0, held: 0 });
      if (q.wait > 0) continue;
      const what = t.when(c, r, this);
      if (!what) continue;
      Object.assign(this, { tip: t, what, time: 0, held: 0, done: 0, device: d });
      this.draw(t);
      return;
    }
  }
  draw(t) {
    const key = `${t.id} ${this.what} ${this.app.settings.touchSteer} ${this.app.input.device}`;
    if (this.shown === key) return;
    this.shown = key;
    const words = this.words(t, this.what);
    if (!words) { this.hide(); return; }
    this.el.classList.remove("ok", "in"); void this.el.offsetWidth; this.el.classList.add("in");
    mount(this.el, ...words.flatMap((w) => [typeof w === "string" ? h("span", null, w) : w, " "]));     // (the spaces are for screen readers)
    this.light(this.app.input.device === "touch" && t.press ? t.press(this.what) : []);
  }
}
