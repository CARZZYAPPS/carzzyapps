// Touch controls: a stick under the left thumb and buttons under the right one.
// The buttons change with the play (snap, throw, run, tackle, kick) and press the
// same actions as the keyboard (see input.js), so the engine and online games
// don't know the difference. Tapping the field also works: a receiver to throw to
// him, or one of your defenders to take him over.
import { h, mount } from "./ui/dom.js";
import { icon } from "./ui/icons.js";
import { KEY_COLORS } from "./render/renderer.js";

const STICK_R = 54;      // px from the middle of the stick to its edge
const TAP_MS = 220;      // a shorter touch on the stick side is a tap on the field
const TAP_PX = 12;
// The big button changes meaning when the play does (SNAP becomes THROW, THROW
// becomes DIVE). Ignore it for a moment then, so a double tap doesn't set off both.
const GUARD_MS = 350;

const B = (act, label, slot, opts = {}) => ({ act, label, slot, ...opts });
const receivers = (P) => (P.receivers || []).filter((r) => r.key).map((r) => r.key).sort();

export class TouchControls {
  constructor(app) {
    this.app = app;
    this.input = app.input;
    this.stick = null;        // { id, x0, y0, t, moved }
    this.holds = new Map();   // pointerId -> action held down
    this.route = 0;           // receiver picked for a hot route
    this.ctx = "";
    this.key = "";
    this.ctxAt = 0;
    this.knob = h("div", { class: "tc-knob" });
    this.base = h("div", { class: "tc-stick" }, this.knob);
    this.pad = h("div", { class: "tc-pad" });
    this.pauseBtn = h("button", { type: "button", class: "tc-pause", "aria-label": "Pause", on: { click: () => app.pause() } }, icon("pause"));
    this.el = h("div", { id: "touch", class: "hidden" }, this.base, this.pad, this.pauseBtn);
    document.getElementById("ui").insertBefore(this.el, document.getElementById("overlay"));
    const gl = document.getElementById("gl");
    gl.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") this.fieldDown(e); });
    window.addEventListener("pointermove", (e) => { if (this.stick?.id === e.pointerId) this.moveStick(e); });
    const up = (e) => this.up(e);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", () => this.release());
  }

  // What the player can do right now.
  context() {
    const app = this.app, m = app.match;
    if (app.mode !== "game" || !m || app.paused || app.replay || app.opening || app.hud.pc || app.hud.modal) return "";
    const P = m.play, u = m.userTeam, c = m.controlled, ball = m.ball;
    if (!P) return "idle";
    const placeKick = P.kind === "fg" || P.kind === "punt";
    if (m.phase === "presnap") {
      if (m.kickMeter && P.off === u) return "kick";
      if (P.kind === "scrimmage" && P.off === u) return m.userSnaps(u) ? (this.route ? "route" : "snap") : "idle";
      if (P.def === u && c && placeKick) return "block";
      if (P.def === u && c && P.kind === "scrimmage") return "predef";
      return "idle";
    }
    if (m.phase !== "live" || !c || c.team !== u) return "idle";
    if (P.off === u && c === P.passer && c.hasBall && !P.thrown && P.kind === "scrimmage" && !P.crossedLOS && P.receivers?.length) return "pass";
    // a run play before the handoff: the quarterback has the ball, but it isn't his to dive with
    if (c.hasBall && c === P.passer && P.offPlay?.type === "run" && c.role?.type !== "runner" && !P.handoff && P.t < 1.5) return "idle";
    if (c.hasBall) return "run";
    if (ball.st === "air" && ball.pass?.kind === "pass") return "air";
    if (placeKick && P.def === u && !P.kicked && !P.blocked) return "block";
    if ((P.kind === "punt" || P.kind === "kickoff") && ball.st === "air" && P.def === u) return "return";
    // a blocker in the way, or a lineman after the quarterback: pass-rush moves
    if (P.def === u && P.kind === "scrimmage" && ball.holder && ball.holder.team !== u && (c.engaged || (c.pos === "DL" && ball.holder === P.passer))) return "rush";
    // chasing the runner; on defense the buttons also stay up while nobody holds the ball
    if (ball.holder ? ball.holder.team !== u : P.def === u && P.kind === "scrimmage") return "tackle";
    // auto-switch off: a loose ball or a kick of your own is yours to switch for
    if (!m.pro && !this.app.settings.autoSwitch && (ball.st === "loose" || ball.st === "air")) return "free";
    return "idle";
  }

  buttons(ctx) {
    const m = this.app.match, P = m?.play;
    const sw = m?.pro ? [] : [B("switch", "Switch", "s1")];
    const nums = () => receivers(P).map((k) => B(`p${k}`, String(k), "num", { color: KEY_COLORS[k - 1], aria: `Receiver ${k}` }));
    switch (ctx) {
      case "kick": return [B("action", "Kick", "main", { sub: "hold" }), P.kind === "kickoff" ? B("onside", "Onside", "s1", { on: P.onside }) : null];
      case "snap": return [B("action", "Snap", "main"), B("timeout", "Time out", "s1"), m.canAudible() ? B("audible", "Audible", "s4") : null, ...(P.offPlay?.type === "pass" ? nums() : [])];
      case "route": return [B("up", "Go", "num"), B("down", "Stop", "num"), B("left", "Left", "num", { icon: "left" }), B("right", "Right", "num", { icon: "right" }), B("block", "Block", "num"), B("cancel", "Cancel", "main")];
      case "predef": return sw;
      case "block": return [B("action", "Jump", "main"), ...sw];
      case "pass": return [B("action", "Throw", "main", { sub: "open man" }), B("pump", "Pump", "s1"), B("giveup", "Throw away", "s4"), ...nums()];
      case "run": return [B("action", "Dive", "main"), B("jukeL", "Juke", "s4", { icon: "left", aria: "Juke left" }), B("jukeR", "Juke", "s1", { icon: "right", aria: "Juke right" }), B("spin", "Spin", "s2"), B("stiff", "Stiff arm", "s3"), B("giveup", "Slide", "s5")];
      case "air": return [B("action", "Jump", "main"), ...sw];
      case "free": return sw;
      case "return": return [B("giveup", "Fair catch", "main")];
      case "tackle": return [B("action", "Tackle", "main"), ...sw, B("stiff", "Big hit", "s3")];
      case "rush": return [B("action", "Tackle", "main"), B("jukeL", "Swim", "s4", { icon: "left", aria: "Swim move left" }), B("jukeR", "Swim", "s1", { icon: "right", aria: "Swim move right" }), B("spin", "Spin", "s2"), B("stiff", "Bull rush", "s3"), m?.pro ? null : B("switch", "Switch", "s5")];
      default: return [];
    }
  }

  // every frame
  update() {
    const on = this.input.touchMode;
    const root = document.documentElement.classList;
    root.toggle("gp-ingame", this.app.mode === "game");
    root.toggle("gp-tut", !!this.app.tutorial);
    const ctx = on ? this.context() : "";
    if (this.route && ctx !== "route") this.route = 0;
    this.el.classList.toggle("hidden", !ctx);
    if (!ctx) {
      if (this.ctx) { this.release(); this.ctx = ""; this.key = ""; }
      return;
    }
    if (ctx !== this.ctx) { this.ctx = ctx; this.ctxAt = performance.now(); }
    const list = this.buttons(ctx).filter(Boolean);
    const key = ctx + "|" + list.map((b) => b.act + (b.on ? "+" : "")).join();
    if (key === this.key) return;
    this.key = key;
    const el = (b) => {
      const btn = h("button", { type: "button", class: `tc-btn tc-${b.slot}${b.on ? " on" : ""}`, "aria-label": b.aria || b.label, style: b.color ? { background: b.color, color: "#111" } : null },
        b.icon ? icon(b.icon) : null, h("span", null, b.label), b.sub ? h("small", null, b.sub) : null);
      btn.addEventListener("pointerdown", (e) => { e.preventDefault(); 
        // the button can be replaced while it's held (the play moved on): keep getting this finger's events
        try { this.el.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ }
        this.press(b.act, e.pointerId);
        btn.classList.add("down");
      });
      btn.addEventListener("contextmenu", (e) => e.preventDefault());
      return btn;
    };
    const row = list.filter((b) => b.slot === "num");
    const title = ctx === "snap" ? "Change a route" : ctx === "route" ? `Receiver ${this.route}: new route` : ctx === "pass" ? "Tap: bullet · Hold: lob" : "";
    mount(this.pad, list.filter((b) => b.slot !== "num").map(el),
      row.length ? h("div", { class: "tc-rowbox" }, h("div", { class: "tc-title" }, title), h("div", { class: "tc-row" }, row.map(el))) : null);
  }

  press(act, id) {
    const ctx = this.ctx;
    if (act === "timeout") { this.app.callTimeout(); return; }
    if (act === "audible") { this.app.openAudible(); return; }
    if (act === "cancel") { if (this.route) this.input.pressedQ.add(`p${this.route}`); this.route = 0; return; }
    if (act === "action" && (ctx === "pass" || ctx === "run") && performance.now() - this.ctxAt < GUARD_MS) return;
    if (ctx === "snap" && /^p\d$/.test(act)) { this.input.pressedQ.add(act); this.route = +act[1]; return; }
    this.input.pressedQ.add(act);
    if (ctx === "route") { this.route = 0; return; }
    this.holds.set(id, act);
    this.sync();
  }

  // a touch on the field itself
  fieldDown(e) {
    if (!this.input.enabled) return;
    if (this.app.replay || this.app.opening) { this.app.skipReplay(); return; }
    if (!this.ctx) return;
    const r = this.input.fieldRect();
    if (!this.stick && e.clientX - r.left < r.width * 0.5) {
      this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: 0 };
      this.base.classList.add("live");
      this.base.style.left = `${e.clientX - r.left}px`;
      this.base.style.top = `${e.clientY - r.top}px`;
      return;
    }
    this.tapField(e.clientX, e.clientY, e.pointerId);
  }

  // tap a receiver to throw to him (hold for a lob) or, before the snap, to change
  // his route; tap one of your defenders to take him over
  tapField(sx, sy, id = null) {
    const app = this.app, m = app.match;
    if (this.ctx === "pass" || this.ctx === "snap") {
      const b = m.bodies[app.pickPlayer(sx, sy)];
      if (!b?.key || !m.play.receivers.includes(b) || (this.ctx === "snap" && m.play.offPlay?.type !== "pass")) return;
      const act = `p${b.key}`;
      if (this.ctx === "snap") { this.press(act); return; }
      this.input.pressedQ.add(act);
      if (id != null) { this.holds.set(id, act); this.sync(); }
    } else if (["predef", "tackle", "rush", "air", "block"].includes(this.ctx) && m.play?.def === m.userTeam) {
      Object.assign(this.input.mouse, { sx, sy, clicked: true, down: false });
    }
  }

  moveStick(e) {
    const s = this.stick;
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0, d = Math.hypot(dx, dy);
    s.moved = Math.max(s.moved, d);
    const k = d > STICK_R ? STICK_R / d : 1;
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    // full speed from 60% of the way out; pushed to the edge he sprints
    const mag = d < 7 ? 0 : Math.min(1, d / (STICK_R * 0.6));
    const T = this.input.touch;
    T.x = d ? (dx / d) * mag : 0;
    T.y = d ? (-dy / d) * mag : 0;
    T.sprint = d >= STICK_R * 0.92;
    this.base.classList.toggle("sprint", T.sprint);
  }

  up(e) {
    if (this.stick?.id === e.pointerId) {
      const s = this.stick;
      this.dropStick();
      if (e.type === "pointerup" && s.moved < TAP_PX && performance.now() - s.t < TAP_MS) this.tapField(s.x0, s.y0);
    }
    if (this.holds.delete(e.pointerId)) this.sync();
    this.pad.querySelectorAll(".down").forEach((b) => b.classList.remove("down"));
  }

  dropStick() {
    this.stick = null;
    Object.assign(this.input.touch, { x: 0, y: 0, sprint: false });
    this.base.classList.remove("live", "sprint");
    this.base.style.left = this.base.style.top = this.knob.style.transform = "";
  }

  sync() { this.input.touch.held = new Set(this.holds.values()); }

  release() { this.dropStick(); this.holds.clear(); this.sync(); }
}
