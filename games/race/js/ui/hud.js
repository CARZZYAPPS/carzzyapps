// What's on the screen during a race, and the touch buttons.
import { h, mount } from "../../../sports/football/js/ui/dom.js";
import { MPH } from "../engine/physics.js";
import { clamp } from "../engine/util.js";
import { paintById } from "../engine/data.js";
import { bend } from "../input.js";
import { icon } from "./icons.js";

export const nth = (n) => n + (["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || "th");
export const clock = (t) => { if (t == null) return "None yet"; const c = Math.round(t * 100), m = Math.floor(c / 6000), s = (c % 6000) / 100; return `${m}:${s < 10 ? "0" : ""}${s.toFixed(2)}`; };
export const num = (n) => Math.round(n).toLocaleString("en-US");
const ARC = 2 * Math.PI * 52 * 0.72;

export class Hud {
  constructor(app) {
    this.app = app;
    const S = (this.$ = {});
    const bit = (k, cls, ...kids) => (S[k] = h("div", { class: cls }, ...kids));
    S.map = h("canvas", { class: "h-map", width: 300, height: 300, "aria-hidden": "true" });
    const dial = document.createElement("div");
    dial.className = "h-dial";
    dial.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(140.4 60 60)" fill="none" stroke-linecap="round"><circle cx="60" cy="60" r="52" class="d-back" stroke-dasharray="${ARC} 999"/><circle cx="60" cy="60" r="52" class="d-on" stroke-dasharray="0 999"/></g></svg>`;
    S.arc = dial.querySelector(".d-on");
    dial.append(bit("speed", "d-num", "0"), h("div", { class: "d-unit" }, "mph"));
    S.tankFill = h("i");
    dial.append((S.tank = h("div", { class: "h-tank", title: "Nitro" }, icon("bolt"), h("div", { class: "h-bar" }, S.tankFill))));
    this.el = h("div", { class: "hud" },
      h("div", { class: "h-left" }, h("div", { class: "h-place" }, bit("place", "p-num"), (S.of = h("small", null, "of 6"))), h("div", { class: "h-lap" }, (S.lapWord = h("span", null, "Lap")), " ", (S.lap = h("b"))), (S.time = h("div", { class: "h-time" }))),
      h("div", { class: "h-right" }, h("div", { class: "h-row" }, h("div", { class: "h-coins" }, icon("coin"), (S.coins = h("b", null, "0"))), h("button", { type: "button", class: "h-pause", "aria-label": "Pause", on: { click: (e) => { e.currentTarget.blur(); app.pause(); } } }, icon("pause"))), S.map),
      (S.tags = h("div", { class: "h-tags", "aria-hidden": "true" })), dial, (S.fade = h("div", { class: "h-fade" })), bit("big", "h-big"), bit("note", "h-note"), (S.warn = h("button", { type: "button", class: "h-warn", on: { click: (e) => { e.currentTarget.blur(); app.race?.reset(); } } })), (S.wheel = h("div", { class: "h-wheel", "aria-hidden": "true" }, (S.knob = h("i")))), bit("keys", "h-keys"), bit("aboard", "h-aboard"), (S.skip = h("button", { type: "button", class: "h-skip", hidden: true, on: { click: (e) => { e.currentTarget.blur(); app.skip(); } } })), this.buildTouch());
    S.big.setAttribute("aria-live", "polite");
  }

  // ---------- Touch ----------
  buildTouch() {
    const I = this.app.input, b = (name, label, cls, ...kids) => {
      const el = h("button", { type: "button", class: "t-btn " + cls, "aria-label": label }, ...kids), off = (e) => { I.touch.delete(name); el.classList.remove("on"); e.preventDefault(); };
      el.addEventListener("pointerdown", (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); I.touch.add(name); el.classList.add("on"); });
      for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(t, off);
      el.addEventListener("contextmenu", (e) => e.preventDefault());
      return el;
    };
    this.gasBtn = b("gas", "Gas", "t-gas", h("span", null, "Gas"));
    // sliding from one arrow to the other works too
    const l = b("left", "Steer left", "t-left", icon("left")), r = b("right", "Steer right", "t-right", icon("right")), pad = h("div", { class: "t-steer" }, l, r);
    pad.addEventListener("pointermove", (e) => {
      if (!I.touch.has("left") && !I.touch.has("right")) return;
      const box = pad.getBoundingClientRect(), side = e.clientX < box.left + box.width / 2 ? "left" : "right", other = side === "left" ? "right" : "left";
      if (I.touch.has(other) && !I.touch.has(side)) { I.touch.delete(other); I.touch.add(side); (side === "left" ? l : r).classList.add("on"); (side === "left" ? r : l).classList.remove("on"); }
    });
    for (const e of ["pointerup", "pointercancel"]) pad.addEventListener(e, () => { I.touch.delete("left"); I.touch.delete("right"); l.classList.remove("on"); r.classList.remove("on"); });
    // sliding a thumb: how far it is from where it was put down
    const knob = h("i"), slide = h("div", { class: "t-slide", role: "group", "aria-label": "Slide to steer" }, h("div", { class: "t-track" }, icon("left"), knob, icon("right")));
    let from = null, finger = null;
    const move = (x) => { I.slide = bend((x - from) / 62, 0.08, 1.2); knob.style.transform = `translateX(${(Math.max(-1, Math.min(1, (x - from) / 62)) * 100).toFixed(0)}%)`; };
    slide.addEventListener("pointerdown", (e) => { e.preventDefault(); if (finger != null) return; finger = e.pointerId; slide.setPointerCapture?.(finger); from = e.clientX; slide.classList.add("on"); move(from); });
    slide.addEventListener("pointermove", (e) => { if (e.pointerId === finger) move(e.clientX); });
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) slide.addEventListener(t, (e) => { if (e.pointerId !== finger) return; finger = null; I.slide = 0; knob.style.transform = ""; slide.classList.remove("on"); });
    this.steering = { buttons: pad, slide };
    return h("div", { class: "touch" }, slide, pad, h("div", { class: "t-acts" }, b("brake", "Brake", "t-brake", h("span", null, "Brake")), this.gasBtn, b("drift", "Drift", "t-drift", icon("drift"), h("span", null, "Drift")), b("nitro", "Nitro", "t-nitro", icon("bolt"), h("span", null, "Nitro"))));
  }

  setTouch() {
    const S = this.app.settings;
    this.gasBtn.hidden = !!S.autoGas;
    for (const [k, el] of Object.entries(this.steering)) el.hidden = k !== S.touchSteer;
    this.el.dataset.steer = S.touchSteer;
  }

  start(race) {
    this.race = race; this.last = {};
    this.$.lapWord.textContent = race.legs.length > 1 ? "Part" : "Lap";
    this.place(false);
    this.$.of.textContent = `of ${race.cars.length}`; this.$.skip.hidden = true;
    this.message(""); this.note(""); this.$.warn.textContent = ""; this.$.coins.textContent = "0";
    this.setTouch();
    this.showKeys(this.app.profile.races < 2);
    // names of the people you race with, over their cars
    this.tags = new Map(race.online ? race.cars.filter((c) => c.human && !c.me).map((c) => [c, h("div", { class: "h-tag" }, c.name)]) : []);
    mount(this.$.tags, ...this.tags.values());
  }
  // Where the race is now. riding: in the plane or rocket, when only the picture matters.
  place(riding) {
    this.el.classList.toggle("riding", riding);
    this.aboard(null);
    if (riding) return;
    const T = this.race.track;
    // the whole track, drawn once
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < T.n; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
    const k = (300 - 44) / Math.max(x1 - x0, z1 - z0), ox = 150 - ((x0 + x1) / 2) * k, oz = 150 - ((z0 + z1) / 2) * k;
    this.at = (x, z) => [ox + x * k, oz + z * k];
    const c = (this.base = document.createElement("canvas")); c.width = c.height = 300;
    const g = c.getContext("2d"); g.lineJoin = "round";
    g.beginPath(); for (let i = 0; i < T.n; i += 3) g[i ? "lineTo" : "moveTo"](...this.at(T.x[i], T.z[i])); g.closePath();
    g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 17; g.stroke(); g.strokeStyle = "#e9edf2"; g.lineWidth = 9; g.stroke();
    const L = this.race.legs, end = L.length > 1 && this.race.leg.ride ? this.race.leg.to : 0, p = T.point(end, 0), [sx, sz] = this.at(p.x, p.z); g.save(); g.translate(sx, sz); g.rotate(-p.yaw); g.fillStyle = "#d8321f"; g.fillRect(-12, -3, 24, 6); g.restore();
  }
  showKeys(on) {
    const k = (t) => h("kbd", null, t), d = this.app.input.device, row = (keys, what) => h("div", null, h("span", null, keys), what);
    this.$.keys.hidden = !on || d === "touch";
    if (this.$.keys.hidden) return;
    mount(this.$.keys, ...(d === "pad"
      ? [row(k("RT"), "Gas"), row(k("LT"), "Brake"), row(k("RB"), "Drift in corners"), row(k("A"), "Nitro")]
      : d === "mouse" ? [row(k("Mouse"), "steers, and the gas is automatic"), row(k("Left button"), "drift"), row(k("Right button"), "nitro"), row(k("S"), "brake")]
      : [row([k("W"), k("A"), k("S"), k("D")], "or arrow keys to drive"), row(k("Shift"), "hold in corners to drift"), row(k("Space"), "nitro"), ...(this.app.settings.mouse ? [h("div", null, "Or move the mouse to steer with it")] : [])]));
  }

  message(text, cls = "", ms = 0) { const b = this.$.big; b.textContent = text; b.className = "h-big " + cls; clearTimeout(this.bigT); if (text) { void b.offsetWidth; b.classList.add("in"); } if (ms) this.bigT = setTimeout(() => { b.textContent = ""; b.className = "h-big"; }, ms); }
  note(text, ms = 1500) { const n = this.$.note; n.textContent = text; n.classList.remove("in"); clearTimeout(this.noteT); if (!text) return; void n.offsetWidth; n.classList.add("in"); this.noteT = setTimeout(() => { n.textContent = ""; n.classList.remove("in"); }, ms); }

  // Who's aboard while a ride waits: a dot for everyone, in their color once they're in.
  aboard(leg) {
    const el = this.$.aboard, R = this.race, key = leg ? leg.aboard.map((c) => c.id).join() : "";
    if (this.last.aboard === key) return;
    this.last.aboard = key;
    if (!leg) { mount(el); return; }
    const out = R.missing(leg), n = out.length;
    mount(el, h("div", { class: "a-dots", "aria-hidden": "true" }, [...leg.aboard, ...out].map((c, i) => h("i", i < leg.aboard.length ? { style: { background: paintById(c.paint).color }, class: "in" } : null))), h("span", null, n === 0 ? "Everyone's aboard" : n === 1 ? `Waiting for ${out[0].name}` : `Waiting for ${n} more`));
  }

  // how: the controls being held
  update(how) {
    const R = this.race, m = R.me, S = this.$, L = this.last, set = (k, v, el = S[k]) => { if (L[k] !== v) { L[k] = v; el.textContent = v; } };
    if (L.pl !== R.place) { const up = R.place < L.pl; L.pl = R.place; const n = nth(R.place); mount(S.place, String(R.place), h("sup", null, n.slice(String(R.place).length))); S.place.classList.remove("up", "dn"); void S.place.offsetWidth; if (R.phase === "racing" && R.t > 1) S.place.classList.add(up ? "up" : "dn"); }
    set("lap", R.legs.length > 1 ? `${m.leg + 1}/${R.legs.length}` : `${R.lap}/${R.laps}`); set("time", clock(R.clock));
    set("coins", num(R.picked));
    set("speed", String(Math.max(0, Math.round(Math.abs(m.speed) * MPH))));
    const f = clamp(Math.abs(m.speed) / (m.phys.top * 1.25), 0, 1); S.arc.setAttribute("stroke-dasharray", `${(ARC * f).toFixed(1)} 999`);
    S.arc.classList.toggle("hot", m.burning || m.pad > 0.2);
    S.tankFill.style.transform = `scaleX(${m.nitro.toFixed(3)})`; S.tank.classList.toggle("full", m.nitro > 0.98); S.tank.classList.toggle("burn", m.burning);
    const fade = this.app.renderer.fade || 0; if (L.fade !== fade) { L.fade = fade; S.fade.style.opacity = fade.toFixed(2); S.fade.style.background = R.map.id === "airport" ? "#eef6fb" : "#05060a"; }
    for (const [c, el] of this.tags) {
      const q = m.ride || c.ride ? null : this.app.renderer.spot(c), show = q ? `translate(${q[0].toFixed(0)}px, ${q[1].toFixed(0)}px) translate(-50%, -100%)` : "";
      el.hidden = !show; if (show) { el.style.transform = show; el.style.opacity = q[2]; }
    }
    const touch = this.app.input.device === "touch", leg = m.ride && R.legs[m.leg];
    if (leg && leg.off == null && m.ride.in > 0.9) this.aboard(leg);
    const skip = leg && !R.online && m.ride.in > 1 && (leg.off ?? 0) < leg.ride.time - 2.6 ? { touch: "Skip", mouse: "Skip (right click)", pad: "Skip (A)", keys: "Skip (Space)" }[this.app.input.device] : "";
    if (L.skip !== skip) { L.skip = skip; S.skip.hidden = !skip; S.skip.textContent = skip; }
    S.knob.style.transform = `translateX(${(how.steer * 50).toFixed(1)}px)`;
    set("warn", R.phase !== "racing" || m.ride || m.fall ? "" : R.wrong > 0.8 ? "Wrong way" : R.stuck > 2.5 && R.t > 4 ? (touch ? "Stuck? Tap here to get back on the road" : "Stuck? Press R or click here") : "");
    const g = S.map.getContext("2d"); g.clearRect(0, 0, 300, 300); g.drawImage(this.base, 0, 0);
    for (const c of R.cars.filter((c) => c.track === m.track && !c.ride).reverse().sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0))) { const [x, y] = this.at(c.x, c.z); g.beginPath(); g.arc(x, y, c.me ? 12 : 8.5, 0, 7); g.fillStyle = paintById(c.paint).color; g.fill(); g.lineWidth = c.me ? 5 : 2.5; g.strokeStyle = c.me ? "#ffffff" : "rgba(0,0,0,.7)"; g.stroke(); }
  }
}
