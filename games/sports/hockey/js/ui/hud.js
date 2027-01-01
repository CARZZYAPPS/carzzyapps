// What's on screen during a game: score bug, player card, shot meter, minimap, messages and boxes to answer.
import { WRIST_MAX, SLAP_MAX, PASS_TAP, PASS_MAX } from "../engine/match.js";
import { h, clear, mount, ovrBadge } from "../../../football/js/ui/dom.js";
import { icon } from "../../../football/js/ui/icons.js";
import { fmtClock } from "../../../football/js/engine/util.js";
import { contrastText } from "../../../football/js/render/textures.js";
import { logo } from "../../../football/js/ui/team-editor.js";
import { RINK, STARS, LETTER_NAMES, fullName, overall, letterOf } from "../engine/data.js";
import { FOULS } from "../engine/match.js";

const put = (el, v) => { v = String(v); if (el.textContent !== v) el.textContent = v; };
const show = (el, on) => el.classList.toggle("hidden", !on);
const MOUSE_KEYS = { SPACE: "LEFT CLICK" };
// a pointer at the edge of the screen, toward something that's out of the picture
const pointer = (kind, label) => {
  const el = h("div", { class: `edgeptr ${kind} hidden`, "aria-hidden": "true" }, h("i"), h("span", null, label));
  el.firstChild.innerHTML = '<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="currentColor"><path d="M3 2l11 6-11 6 3-6z"/></svg>';
  return el;
};
const kbd = (k) => h("kbd", null, k);

export class Hud {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById("hud");
    this.overlay = document.getElementById("overlay");
    this.modal = null;
  }
  hide() { this.root.classList.add("hidden"); this.closeOverlay(); }

  build(M, side) {
    this.closeOverlay();
    this.M = M; this.side = side; this.hintKey = ""; this.bannerT = 0;
    const E = this.els = {};
    const team = (s) => {
      const T = M.teams[s], t = E["t" + s] = { score: h("b", { class: "sc" }, "0"), shots: h("small", null, "0 shots") };
      return h("div", { class: "hb-team", style: { "--c": T.primary, "--c2": T.secondary, "--on": contrastText(T.primary) } }, logo(T, 40), h("span", { class: "ab" }, T.abbr, t.shots), t.score);
    };
    E.period = h("span", { class: "per" }); E.clock = h("span", { class: "clk" });
    E.pp = h("div", { class: "hb-pp hidden" });
    E.bug = h("div", { class: "hbug" }, h("div", { class: "hb-row" }, team(1), team(0), h("div", { class: "hb-mid" }, E.period, E.clock)), E.pp);
    E.banner = h("div");
    E.name = h("div", { class: "pc-name" }); E.role = h("div", { class: "pc-role" }); E.num = h("div", { class: "pc-num" });
    E.energy = h("i"); E.star = h("div", { class: "pc-star" });
    E.card = h("div", { class: "pcard2" }, E.num, h("div", { class: "grow" }, E.name, E.role, h("div", { class: "pc-en", title: "Energy" }, E.energy), E.star));
    E.fill = h("i"); E.meter = h("div", { class: "shotbar hidden" }, E.fill);
    E.toYou = pointer("you", "YOU"); E.toPuck = pointer("puck", "PUCK");
    E.map = h("canvas", { class: "hmap", width: 236, height: 112, "aria-hidden": "true" });
    E.hint = h("div", { class: "hint" });
    E.draw = h("div", { class: "drawcue hidden", role: "status" }); this.drawKey = "";
    E.pro = h("div", { class: "propanel hidden" });
    E.tag = h("div", { class: "replaytag hidden" });
    E.so = h("div", { class: "sobox hidden" });
    mount(this.root, E.bug, E.banner, E.card, E.meter, E.toYou, E.toPuck, E.map, E.hint, E.draw, E.pro, E.tag, E.so);
    this.root.classList.toggle("pro", !!M.cfg.pro);
    this.root.classList.remove("hidden");
  }

  banner(text, sub = "", kind = "", ms = 2.2) {
    mount(this.els.banner, h("div", { class: `banner ${kind}`, role: "status" }, h("div", { class: "bt" }, text), sub ? h("div", { class: "bs" }, sub) : null));
    this.bannerT = ms;
  }

  // o: { touch, hints, minimap, tag (replay or fast-forward label), goals (a pro's goals), project, pad }
  update(dt, o) {
    const { M, side, els: E } = this;
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) clear(E.banner);
    for (let s = 0; s < 2; s++) { const sc = E["t" + s].score, was = sc.textContent; put(sc, M.score[s]); if (M.score[s] > Number(was)) { sc.classList.remove("up"); void sc.offsetWidth; sc.classList.add("up"); } put(E["t" + s].shots, `${M.tstats[s].shots} shot${M.tstats[s].shots === 1 ? "" : "s"}`); }
    put(E.period, M.phase === "final" ? "FINAL" : M.periodName);
    put(E.clock, M.so || M.phase === "final" ? "" : fmtClock(Math.max(0, M.clock)));
    // power plays, delayed penalties and empty nets
    const up = M.onPP(0) ? 0 : M.onPP(1) ? 1 : -1, left = M.box.filter((q) => q.side === 1 - up).map((q) => q.left);
    let pp = "";
    if (M.delayed) pp = `DELAYED PENALTY · ${M.teams[M.delayed.side].abbr} ${FOULS[M.delayed.kind]}`;
    else if (up >= 0 && !M.so) pp = `${M.teams[up].abbr} POWER PLAY · ${M.strength(up)} on ${M.strength(1 - up)}${left.length ? " · " + fmtClock(Math.min(...left)) : ""}`;
    else if (M.box.length && !M.so) pp = `${M.strength(0)} on ${M.strength(1)} · ${fmtClock(Math.min(...M.box.map((q) => q.left)))}`;
    else if (M.emptyNet(0) || M.emptyNet(1)) pp = `${M.teams[M.emptyNet(0) ? 0 : 1].abbr} EMPTY NET`;
    else if (M.off[0] || M.off[1]) pp = "DELAYED OFFSIDE: clear the zone";
    put(E.pp, pp); show(E.pp, pp);
    E.pp.style.setProperty("--c", M.delayed ? "#c8891b" : up >= 0 ? M.teams[up].primary : "#26303d");
    this.player(o);
    show(E.tag, o.tag);
    if (o.tag) { const k = o.tag.join(); if (E.tag.dataset.k !== k) { E.tag.dataset.k = k; mount(E.tag, icon(o.tag[0]), h("span", null, o.tag[1]), o.tag[2] ? h("small", null, o.tag[2]) : null); } }
    show(E.map, o.minimap && !o.touch && !M.so);
    if (o.minimap && !o.touch && !M.so) this.drawMap();
    this.pointers(o);
    this.hints(o);
    this.drawCue(o);
    this.shootout();
    this.proPanel(o);
  }

  pointers(o) {
    const { M, side, els: E } = this, c = M.ctrl[side] >= 0 ? M.bodies[M.ctrl[side]] : null, on = !o.tag && !!c?.on && ["live", "shootout"].includes(M.phase), W = this.root.clientWidth, H = this.root.clientHeight;
    for (const [el, x, y, z] of [[E.toYou, c?.x, 1, c?.z], [E.toPuck, M.puck.x, M.puck.y, M.puck.z]]) {
      let q = on && o.project(x, y, z);
      if (q?.behind) q = { x: W - q.x, y: H + 200 };        // behind the camera: down and to that side
      const out = q && (q.x < 0 || q.x > W || q.y < 0 || q.y > H);
      show(el, out);
      if (!out) continue;
      const cx = W / 2, cy = H / 2, dx = q.x - cx, dy = q.y - cy, k = Math.min((cx - 46) / (Math.abs(dx) || 1), (cy - 46) / (Math.abs(dy) || 1)), y1 = cy + dy * k, x1 = Math.max(cx + dx * k, y1 > H - 250 ? Math.min(cx, 262) : 0);     // clear of the boxes at the bottom left
      el.style.transform = `translate(${x1}px, ${y1}px) translate(-50%, -50%)`;
      el.firstChild.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    }
    E.toYou.style.setProperty("--c", M.teams[side < 0 ? 0 : side].primary);
  }

  player(o) {
    const { M, side, els: E } = this, c = M.ctrl[side] >= 0 ? M.bodies[M.ctrl[side]] : null, p = c?.p;
    show(E.card, p && M.phase !== "final" && !o.tag);
    if (p && this.cardFor !== p.id + c.k) {
      this.cardFor = p.id + c.k;
      put(E.num, p.num); const letter = letterOf(M.teams[side], p); mount(E.name, fullName(p), letter ? h("span", { class: "pc-letter", title: LETTER_NAMES[letter] }, letter) : "");
      mount(E.role, `${p.pos} · `, ovrBadge(overall(p)));
      const st = STARS[M.stars[p.id]];
      mount(E.star, st ? [icon(st.icon), ` ${st.name}`] : "");
      E.card.style.setProperty("--c", M.teams[side].primary);
    }
    if (p) { const e = M.energy[p.id] ?? 1; E.energy.style.width = `${e * 100}%`; E.energy.style.background = e > 0.5 ? "#4cd685" : e > 0.25 ? "#ffc93a" : "#ff5a3c"; }
    const wind = c && c.wind >= 0 && !o.tag, hold = c && !wind && c.passT > PASS_TAP && !o.tag;     // a shot, or a harder pass
    show(E.meter, wind || hold);
    if (wind || hold) {
      const q = o.project(c.x, 2.05, c.z);
      E.meter.style.transform = `translate(${q.x}px, ${q.y}px) translate(-50%, -50%)`;
      E.fill.style.width = `${Math.min(1, hold ? c.passT / PASS_MAX : c.wind / (c.slap ? SLAP_MAX : WRIST_MAX)) * 100}%`; E.fill.style.background = hold ? "#6fd0ff" : c.slap ? "#ff7a3c" : "#ffe08a";
    }
  }

  drawMap() {
    const { M, side } = this, c = this.els.map, g = c.getContext("2d"), W = c.width, H = c.height, A = M.att(side), k = (W - 16) / (RINK.L * 2);
    const X = (z) => W / 2 + z * A * k, Y = (x) => H / 2 + x * A * k; // your attack goes right
    g.clearRect(0, 0, W, H);
    g.fillStyle = "rgba(222,234,244,0.9)"; g.beginPath(); g.roundRect(W / 2 - RINK.L * k, H / 2 - RINK.W * k, RINK.L * 2 * k, RINK.W * 2 * k, RINK.R * k); g.fill();
    const line = (z, col, w) => { g.fillStyle = col; g.fillRect(X(z) - w / 2, H / 2 - RINK.W * k + 1, w, RINK.W * 2 * k - 2); };
    line(0, "#d2333f", 2); line(RINK.BLUE, "#2b62c9", 3); line(-RINK.BLUE, "#2b62c9", 3); line(RINK.GOAL, "rgba(210,51,63,.6)", 1); line(-RINK.GOAL, "rgba(210,51,63,.6)", 1);
    for (const b of M.bodies) {
      if (!b.on || !b.p) continue;
      const me = b.i === M.ctrl[side];
      g.beginPath(); g.arc(X(b.z), Y(b.x), me ? 6 : 4.4, 0, 7); g.fillStyle = b.side === side ? M.teams[side].primary : "#fff"; g.fill();
      g.lineWidth = me ? 2.5 : 1.5; g.strokeStyle = me ? "#ffb300" : b.side === side ? "#fff" : M.teams[b.side].primary; g.stroke();
    }
    g.beginPath(); g.arc(X(M.puck.z), Y(M.puck.x), 3, 0, 7); g.fillStyle = "#000"; g.fill();
  }

  hints(o) {
    const { M, side, els: E } = this, ctx = o.hints && !o.touch && !o.pad && !o.tag ? this.app.touch.context() : "";
    const mouse = this.app.input.device === "mouse", key = ctx && ctx + mouse;
    if (key === this.hintKey) return;
    this.hintKey = key;
    const pro = !!M.cfg.pro, L = {
      puck: [["SPACE", "shoot (twice fast: slap shot)"], ["RIGHT CLICK", "pass (hold: fast, ALT cancels)"], ["CTRL + RIGHT CLICK", "saucer pass, over sticks (hold: fast)"], ["Q", "deke left"], ["E", "deke right"], ["F", "dump it in"], ["SHIFT", "sprint"]],
      mate: pro ? [["SPACE", "one-timer as the pass arrives"], ["RIGHT CLICK", "call for the pass"], ["C", "change lines"]] : [["SPACE", "one-timer as the pass arrives"], ["C", "change lines"]],
      defend: [["SPACE", "poke check"], ["F", "body check"], ["Q", "block a shot"], pro ? null : ["RIGHT CLICK", "switch player"], ["SHIFT", "sprint"], ["C", "change lines"], pro ? null : ["X", "play in net"]],
      face: [["SPACE", "win the draw, as soon as the puck drops"]], goalie: [["SHIFT", "hold: butterfly"], ["Q", "dive left"], ["E", "dive right"], ["SPACE", "poke check"], ["F", "cover the puck"], ["X", "back to the skaters"]],
      hold: [["RIGHT CLICK", "pass it out"], ["CTRL + RIGHT CLICK", "saucer pass (hold: fast)"], ["F", "hold on for a face-off"], ["X", "back to the skaters"]],
      carry: [["RIGHT CLICK", "pass"], ["CTRL + RIGHT CLICK", "saucer pass (hold: fast)"], ["F", "clear it down the ice"], ["SHIFT", "sprint"]], roam: [["SHIFT", "sprint"], ["SPACE", "poke check"], ["X", "back to the skaters"]], crease: [["SHIFT", "hold: butterfly"], ["Q", "dive left"], ["E", "dive right"], ["SPACE", "poke check"]], solo: [["SPACE", "shoot (twice fast: slap shot)"], ["Q", "deke left"], ["E", "deke right"]],
    }[ctx];
    show(E.hint, L);
    if (L) mount(E.hint, L.filter(Boolean).map(([k, t]) => h("div", null, kbd((mouse && MOUSE_KEYS[k]) || k), " ", t)));
  }

  // Taking a face-off: when to wait, and the moment to press.
  drawCue(o) {
    const { M, side, els: E } = this, f = M.phase === "faceoff" && M.fo, mine = f && !o.tag && !this.app.tutorial && !this.app.renderer.mode && M.ctrl[side] === side * 6;
    const state = !mine ? "" : f.press[side] !== null ? "done" : M.pt >= f.drop ? "go" : f.early?.[side] ? "early" : "wait", dev = this.app.input.device, key = state + dev;
    if (key === this.drawKey) return;
    this.drawKey = key;
    show(E.draw, state);
    if (!state) return;
    const btn = h("kbd", null, { mouse: "CLICK", pad: "X", touch: "Draw" }[dev] || "SPACE");
    E.draw.className = `drawcue ${state}`;
    mount(E.draw, state === "go" ? ["NOW! ", btn] : state === "done" ? "Good draw!" : state === "early" ? "Too early! Wait for the drop" : ["Watch the puck. The moment it drops: ", btn]);
  }

  shootout() {
    const { M, els: E } = this;
    show(E.so, M.so);
    if (!M.so) { this.soKey = ""; return; }
    const key = JSON.stringify([M.so.goals, M.so.turn]);
    if (key === this.soKey) return;
    this.soKey = key;
    mount(E.so, h("b", null, "SHOOTOUT"), [1, 0].map((s) => {
      const G = M.so.goals[s], n = Math.max(3, G.length + (M.so.turn === s ? 1 : 0)), at = Math.max(0, n - 6);
      return h("div", { class: "so-row" + (M.so.turn === s ? " on" : "") }, h("span", null, M.teams[s].abbr),
        Array.from({ length: n - at }, (_, i) => { const v = G[i + at]; return h("i", { class: v === undefined ? "" : v ? "yes" : "no", "aria-label": v === undefined ? "Not taken" : v ? "Goal" : "No goal" }, v === undefined ? null : icon(v ? "check" : "close")); }));
    }));
  }

  // Be a Pro: this game's goals, and whether you're on the ice.
  proPanel(o) {
    const { M, els: E } = this;
    show(E.pro, M.cfg.pro);
    if (!M.cfg.pro) return;
    const s = M.stats[M.cfg.pro.id] || {}, off = M.proOff, key = JSON.stringify([off, s.g, s.a, s.sog, s.hit, (o.goals || []).map((g) => g.done)]);
    if (key === this.proKey) return;
    this.proKey = key;
    mount(E.pro, h("div", { class: "pp-state" + (off ? "" : " on") }, off ? (M.boxed(M.cfg.pro.side).some((q) => q.id === M.cfg.pro.id) ? "IN THE BOX" : "ON THE BENCH") : "ON THE ICE"),
      h("div", { class: "pp-line" }, `${s.g || 0} G · ${s.a || 0} A · ${s.sog || 0} SOG · ${s.hit || 0} HIT`),
      (o.goals || []).map((g) => h("div", { class: "pp-goal" + (g.done ? " done" : "") }, h("i", null, g.done ? icon("check") : null), g.text)));
  }

  // ---------------------------------------------------------------- boxes to answer
  closeOverlay() { clear(this.overlay); this.modal = null; }
  // choices: [{ label, sub, fn }]
  showModal(title, body, choices, { wide = 0, onEsc = null, cls = "" } = {}) {
    this.closeOverlay();
    const btns = choices.map((c, i) => h("button", { class: "bigchoice" + (i ? "" : " sel"), on: { click: () => { this.app.audio.ui("confirm"); c.fn(); } } }, c.label, c.sub ? h("small", null, c.sub) : null));
    this.overlay.appendChild(h("div", { class: `modal-bg ${cls}`, role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { class: "modal", style: wide ? { maxWidth: `${wide}px` } : {} }, h("h2", null, title), typeof body === "string" ? h("div", { class: "center muted" }, body) : body, h("div", { class: "choices" }, btns))));
    this.modal = { btns, i: 0, onEsc };
  }
  modalKey(code) {
    const m = this.modal, n = m?.btns.length;
    if (!m) return false;
    const d = { ArrowLeft: -1, KeyA: -1, ArrowUp: -1, KeyW: -1, ArrowRight: 1, KeyD: 1, ArrowDown: 1, KeyS: 1 }[code];
    if (code === "Escape" && m.onEsc) m.onEsc();
    else if (!n || (document.activeElement && this.overlay.contains(document.activeElement))) return true;
    else if (d) { m.i = (m.i + d + n) % n; m.btns.forEach((b, i) => b.classList.toggle("sel", i === m.i)); this.app.audio.ui("move"); }
    else if (code === "Enter" || code === "Space") m.btns[m.i].click();
    return true;
  }
}
