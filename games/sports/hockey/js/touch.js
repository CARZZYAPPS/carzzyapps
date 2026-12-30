// Touch controls: a stick under the left thumb (pushed to the edge he sprints) and buttons under the right one.
// They press the same actions as the keyboard (input.js), so the engine and online games don't know the difference.
import { h, mount } from "../../football/js/ui/dom.js";
import { icon } from "../../football/js/ui/icons.js";

const R = 54;            // px from the middle of the stick to its edge
const B = (act, label, slot, sub) => ({ act, label, slot, sub });
const SETS = {
  puck: [B("shoot", "Shoot", "main", "2x: slap"), B("pass", "Pass", "s1", "hold: fast"), B("deke", "Deke", "s2"), B("check", "Dump", "s3"), B("saucer", "Saucer", "s4", "hold: fast")],
  mate: [B("shoot", "One-timer", "main"), B("pass", "Call", "s1"), B("change", "Change", "s3")],
  defend: [B("shoot", "Poke", "main"), B("pass", "Switch", "s1"), B("check", "Check", "s2"), B("deke", "Block", "s3"), B("change", "Change", "s4"), B("goalie", "Goalie", "s5")],
  face: [B("shoot", "Draw", "main")],
  goalie: [B("shoot", "Poke", "main"), B("deke", "Dive", "s2"), B("check", "Cover", "s3"), B("fly", "Down", "s5", "hold"), B("goalie", "Skaters", "s4")],
  hold: [B("pass", "Pass", "main", "hold: fast"), B("saucer", "Saucer", "s1", "hold: fast"), B("check", "Cover", "s3"), B("goalie", "Skaters", "s4")],
  // out of his net, with the puck and without it
  carry: [B("pass", "Pass", "main", "hold: fast"), B("saucer", "Saucer", "s1", "hold: fast"), B("check", "Clear", "s3"), B("goalie", "Skaters", "s4")],
  roam: [B("shoot", "Poke", "main"), B("goalie", "Skaters", "s4")],
  crease: [B("shoot", "Poke", "main"), B("deke", "Dive", "s2"), B("fly", "Down", "s5", "hold")],
  solo: [B("shoot", "Shoot", "main", "2x: slap"), B("deke", "Deke", "s2")],
};

export class TouchControls {
  constructor(app) {
    this.app = app; this.input = app.input; this.holds = new Map(); this.key = "";
    this.knob = h("div", { class: "tc-knob" });
    this.base = h("div", { class: "tc-stick" }, this.knob);
    this.pad = h("div", { class: "tc-pad" });
    this.el = h("div", { id: "touch", class: "hidden" }, this.base, this.pad,
      h("button", { type: "button", class: "tc-pause", "aria-label": "Pause", on: { click: () => app.pause() } }, icon("pause")));
    document.getElementById("ui").insertBefore(this.el, document.getElementById("overlay"));
    document.getElementById("gl").addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") this.start(e); });
    addEventListener("pointermove", (e) => { if (this.stick?.id === e.pointerId) this.move(e); else if (this.holds.get(e.pointerId) === "pass") this.slide(e); });
    for (const t of ["pointerup", "pointercancel"]) addEventListener(t, (e) => this.up(e));
    addEventListener("blur", () => this.release());
  }

  // Which buttons make sense right now.
  context() {
    const { match: M, side } = this.app;
    if (!this.app.playing) return "";
    if (M.phase === "faceoff") return M.ctrl[side] === side * 6 ? "face" : "none";
    const c = M.ctrl[side] >= 0 ? M.bodies[M.ctrl[side]] : null;
    if (!c || !["live", "shootout"].includes(M.phase)) return "none";
    if (M.isG(c)) return M.phase === "shootout" ? "crease" : M.owner() === c ? (c.play && !M.atNet(c) ? "carry" : "hold") : M.atNet(c, 4.2) ? "goalie" : "roam";
    if (M.phase === "shootout") return "solo";
    const o = M.owner();
    if (o === c) return "puck";
    // a teammate has it, or a pass is on its way
    return (o ? o.side === side : M.puck.pass && M.puck.side === side) ? "mate" : "defend";
  }

  update() {
    const root = document.documentElement.classList;
    root.toggle("gp-ingame", this.app.mode === "game");
    document.getElementById("gp-app").toggleAttribute("data-cz-busy", this.app.mode === "game" || !!this.app.room);   // keeps the site's popups away
    root.toggle("gp-tut", !!this.app.tutorial);
    const ctx = this.input.touchMode ? this.context() : "";
    this.el.classList.toggle("hidden", !ctx);
    if (!ctx && this.key) this.release();
    const pro = !!this.app.match?.cfg.pro, key = ctx + pro;
    if (key === this.key) return;
    this.key = ctx ? key : "";
    // in Be a Pro there's nobody to switch to, and with the club you're always on the player with the puck
    const list = (SETS[ctx] || []).filter((b) => !(["Switch", "Goalie"].includes(b.label) && pro) && !(b.label === "Call" && !pro));
    mount(this.pad, list.map((b) => {
      const el = h("button", { type: "button", class: `tc-btn tc-${b.slot}`, "aria-label": b.label }, h("span", null, b.label), b.sub ? h("small", null, b.sub) : null);
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        // the button can be replaced while it's held: keep getting this finger's events
        try { this.el.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ }
        this.input.press(b.act);
        this.holds.set(e.pointerId, b.act); this.sync();
        el.classList.add("down");
        if (b.sub === "hold: fast") { const r = el.getBoundingClientRect(); this.passAt = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 + 22, el }; el.lastChild.textContent = "slide: cancel"; } else this.passAt = null;
      });
      el.addEventListener("contextmenu", (e) => e.preventDefault());
      return el;
    }));
  }

  start(e) {
    if (this.app.skipReplay()) return;
    const r = this.app.canvas.getBoundingClientRect();
    if (this.stick || !this.key || e.clientX - r.left > r.width * 0.55) return;
    this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.base.classList.add("live");
    this.base.style.left = `${e.clientX - r.left}px`; this.base.style.top = `${e.clientY - r.top}px`;
  }
  move(e) {
    const dx = e.clientX - this.stick.x, dy = e.clientY - this.stick.y, d = Math.hypot(dx, dy), k = d > R ? R / d : 1, T = this.input.touch;
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    const m = d < 7 ? 0 : Math.min(1, d / (R * 0.6));
    T.x = d ? dx / d * m : 0; T.y = d ? -dy / d * m : 0; T.sprint = d >= R * 0.92;
    this.base.classList.toggle("sprint", T.sprint);
  }
  // sliding the thumb off Pass or Saucer while it's held cancels the pass
  slide(e) {
    const a = this.passAt;
    if (!a || Math.hypot(e.clientX - a.x, e.clientY - a.y) < a.r) return;
    this.input.press("cancel"); this.up(e);
  }
  up(e) {
    if (this.stick?.id === e.pointerId) this.drop();
    if (this.holds.delete(e.pointerId)) this.sync();
    this.pad.querySelectorAll(".down").forEach((b) => b.classList.remove("down"));
    if (this.passAt) { this.passAt.el.lastChild.textContent = "hold: fast"; this.passAt = null; }
  }
  drop() {
    this.stick = null;
    Object.assign(this.input.touch, { x: 0, y: 0, sprint: false });
    this.base.classList.remove("live", "sprint");
    this.base.style.left = this.base.style.top = this.knob.style.transform = "";
  }
  sync() { this.input.touch.held = new Set(this.holds.values()); }
  release() { this.drop(); this.holds.clear(); this.sync(); }
}
