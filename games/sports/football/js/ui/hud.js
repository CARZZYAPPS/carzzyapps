// In-game HUD: scorebug, banners, results, hints, kick meter, minimap, play calling and in-game modals.
import { h, mount, clear } from "./dom.js";
import { drawOffensePlay, drawDefensePlay } from "./diagram.js";
import { OFF_GROUPS, playsInGroup, OFF_PLAY_BY_ID, DEF_GROUPS, defPlaysInGroup, audiblePlays, DEF_PLAY_BY_ID, ROUTE_LABELS } from "../engine/playbook.js";
import { fmtClock, ordinal } from "../engine/util.js";
import { shortName, overall } from "../engine/data.js";
import { XFACTORS, ABILITIES } from "../engine/xfactors.js";
import { contrastText } from "../render/textures.js";
import { playUnlocked } from "../engine/progress.js";
import { icon, svg } from "./icons.js";
import { logo } from "./team-editor.js";

// How far an X-Factor is from the zone: one mark per step.
function xfPips(x) {
  const n = XFACTORS[x.id].need;
  return h("span", { class: `xf-pips${x.on ? " on" : ""}`, role: "img", "aria-label": x.on ? "In the zone" : `${x.prog} of ${n}` }, Array.from({ length: n }, (_, i) => h("i", { class: x.on || i < x.prog ? "f" : "" })));
}

export class Hud {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById("hud");
    this.overlay = document.getElementById("overlay");
    this.bannerT = 0;
    this.resultT = 0;
    this.modal = null;
    this.pc = null;
  }

  build(m) {
    this.m = m;
    const T = (i) => m.teams[i].def;
    const team = (i) => h("div", { class: "sb-team", style: { "--c": T(i).primary, "--c2": T(i).secondary, "--on": contrastText(T(i).primary) } }, logo(T(i), 80),
      h("span", { class: "ab" }, T(i).abbr), h("span", { class: "sc", id: `sb-s${i}` }, "0"),
      h("div", { class: "tos", id: `sb-to${i}` }, h("i"), h("i"), h("i")),
      h("div", { class: "poss", id: `sb-p${i}` }, icon("diamond")));
    this.els = {};
    const sb = h("div", { class: "scorebug" }, team(1), team(0),
      h("div", { class: "sb-mid" }, h("span", { class: "q", id: "sb-q" }, "1ST"), h("span", { id: "sb-clock" }, "5:00")),
      h("div", { class: "sb-dd", id: "sb-dd" }, "1st & 10"),
      h("div", { class: "sb-pc", id: "sb-pc" }, "25"));
    this.mini = h("canvas", { id: "minimap", width: 150, height: 230 });
    mount(this.root, sb,
      h("div", { id: "bannerBox" }),
      h("div", { class: "result hidden", id: "result" }),
      h("div", { class: "hint", id: "hint" }),
      h("div", { class: "ptag hidden", id: "ptag" }),
      h("div", { class: "prostat hidden", id: "prostat", role: "status" }),
      h("div", { class: "proedge hidden", id: "proedge", "aria-hidden": "true" }, h("span", { html: svg("up") }), h("b", null, "YOU")),
      h("div", { class: "xfcard hidden", id: "xfcard", role: "status" }),
      h("div", { class: "wind hidden", id: "wind" }),
      h("div", { id: "meterBox" }),
      this.mini);
    for (const id of ["sb-s0", "sb-s1", "sb-q", "sb-clock", "sb-dd", "sb-pc", "sb-to0", "sb-to1", "sb-p0", "sb-p1", "bannerBox", "result", "hint", "ptag", "prostat", "proedge", "xfcard", "wind", "meterBox"]) this.els[id] = document.getElementById(id);
    if (m.wind && m.wind.mph >= 4 && m.weather !== "clear") {
      this.els.wind.classList.remove("hidden");
    }
    this.hintKey = "";
    this.ptKey = ""; this.proKey = "";
    this.xfQueue = []; this.xfT = 0;
    this.root.classList.toggle("pro", !!m.pro);
    this.root.classList.remove("hidden");
  }

  hide() { this.root.classList.add("hidden"); this.closeOverlay(); }

  // ---------------------------------------------------------------- per frame
  // What the scoreboard shows right now. main.js keeps it from the start of each play for its replay.
  boardOf(m) {
    const P = m.play;
    let dd = "";
    // after a touchdown: "PAT" until going for two is chosen, then "2PT" until the kickoff
    if (m.phase === "pat") dd = "PAT";
    else if (P?.isTwoPt || (m.patPending && !P?.isPAT)) dd = "2PT";
    else if (m.patPending) dd = "PAT";
    else if (P?.kind === "kickoff") dd = "KICKOFF";
    else if (P && m.origin) dd = `${m.downText()} · ${m.yardLineText(m.poss, m.los)}`;
    return { scores: m.teams.map((t) => t.score), timeouts: m.teams.map((t) => t.timeouts), quarter: m.quarter, clock: m.clock, ball: P?.kind === "scrimmage" ? m.poss : -1, down: dd };
  }

  // ctx.board: during a replay, what the scoreboard showed during that play
  update(dt, ctx) {
    const m = this.m;
    if (!m) return;
    const E = this.els, now = ctx.board || this.boardOf(m);
    E["sb-s0"].textContent = now.scores[0];
    E["sb-s1"].textContent = now.scores[1];
    E["sb-q"].textContent = now.quarter > 4 ? "OT" : ordinal(now.quarter).toUpperCase();
    E["sb-clock"].textContent = fmtClock(now.clock);
    // the ball was snapped (or the play blown dead) with the audible menu open
    if (this.pc?.kind === "audible" && !m.canAudible()) this.closeOverlay();
    if (this.pc) this.updatePlaycallScore();
    for (const i of [0, 1]) {
      const tos = E[`sb-to${i}`].children;
      for (let k = 0; k < 3; k++) tos[k].className = k < now.timeouts[i] ? "" : "used";
      E[`sb-p${i}`].style.visibility = now.ball === i ? "visible" : "hidden";
    }
    const P = m.play;
    E["sb-dd"].textContent = now.down;
    const pc = Math.ceil(m.playClock ?? 25);
    E["sb-pc"].textContent = m.phase === "presnap" && P?.kind !== "kickoff" ? String(Math.max(0, pc)) : "";
    E["sb-pc"].classList.toggle("warn", m.phase === "presnap" && pc <= 5);
    // banner/result timers
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) clear(E.bannerBox); }
    if (this.resultT > 0) { this.resultT -= dt; if (this.resultT <= 0) E.result.classList.add("hidden"); }
    // X-Factor cards, one at a time
    if (this.xfT > 0) { this.xfT -= dt; if (this.xfT <= 0) E.xfcard.classList.add("hidden"); }
    if (this.xfT <= 0 && this.xfQueue.length) this.showXfCard(this.xfQueue.shift());
    // wind
    if (!E.wind.classList.contains("hidden") && ctx.basis) {
      const w = m.wind;
      const sx = w.x * ctx.basis.right.x + w.z * ctx.basis.right.z;
      const sy = w.x * ctx.basis.fwd.x + w.z * ctx.basis.fwd.z;
      const ang = Math.round(Math.atan2(sx, sy) * 180 / Math.PI / 5) * 5;
      if (ang !== this.windAng) this.windAng = ang; else return this.updateRest(ctx);
      mount(E.wind, h("span", { class: "arr", style: { transform: `rotate(${ang}deg)` }, html: svg("up") }), `WIND ${w.mph} MPH`);
    }
    this.updateRest(ctx);
  }

  updateRest(ctx) {
    this.updateHint(ctx);
    this.updateMeter(ctx);
    this.updatePlayerTag(ctx);
    this.updateProStatus(ctx);
    this.drawMinimap(ctx);
  }

  updatePlayerTag(ctx) {
    const m = this.m;
    const c = m.controlled;
    const el = this.els.ptag;
    if (!c || !c.rp || ctx.user < 0 || c.team !== ctx.user || !(m.phase === "presnap" || m.phase === "live")) { el.classList.add("hidden"); return; }
    const xf = m.xfState?.[c.rp.id];
    const key = `${c.rp.id}|${m.phase}|${xf ? xf.prog + ":" + xf.on : ""}`;
    el.classList.remove("hidden");
    if (key === this.ptKey) return;
    this.ptKey = key;
    const e = m.energy.get(c.rp.id) ?? 100;
    const X = xf ? XFACTORS[xf.id] : null;
    const ab = m.stars?.[c.rp.id]?.ab || [];
    mount(el, h("div", null, h("b", null, `#${c.rp.num} ${shortName(c.rp)}`), ` · ${c.pos || c.rp.pos}`, m.pro ? h("span", { class: "gold" }, " · PRO") : null),
      h("div", { class: "small muted" }, `OVR ${overall(c.rp)} · SPD ${c.rp.r.spd} · ${c.slot} · Energy ${Math.round(e)}%`),
      X ? h("div", { class: "small", style: { marginTop: "4px" } }, xfPips(xf), h("span", { class: xf.on ? "xf-on" : "" }, ` ${X.name}${xf.on ? ": in the zone" : ""}`)) : null,
      X ? h("div", { class: "small muted" }, xf.on ? X.desc : X.how) : null,
      ab.length ? h("div", { class: "small muted" }, icon("star"), ` ${ab.map((id) => ABILITIES[id].name).join(", ")}`) : null);
  }

  // A star got in the zone, or was knocked out of it.
  xfactor(e) {
    if (this.els?.xfcard) this.xfQueue = [...this.xfQueue.slice(-2), e];
  }

  showXfCard(e) {
    const m = this.m, T = m.teams[e.team].def, X = XFACTORS[e.id];
    const el = this.els.xfcard;
    el.className = `xfcard${e.on ? " on" : ""}`;
    mount(el, h("div", { class: "xf-badge" }, icon("xf")),
      h("div", null, h("div", { class: "xf-who" }, `${T.abbr} #${e.num} ${e.name}`), h("div", { class: "xf-name" }, e.on ? X.name : "Out of the zone"), h("div", { class: "small" }, e.on ? X.desc : `Lost ${X.name}`)));
    this.xfT = e.on ? 4.2 : 2.8;
  }

  // Both teams' stars: what each one does and how close he is to the zone (the pause menu).
  starList(m) {
    const team = (i) => {
      const T = m.teams[i].def;
      const stars = T.roster.filter((p) => m.stars[p.id]).sort((a, b) => (m.xfState[b.id] ? 1 : 0) - (m.xfState[a.id] ? 1 : 0) || overall(b) - overall(a));
      return h("div", null, h("h3", null, `${T.city} ${T.name}`),
        stars.length ? stars.map((p) => {
          const x = m.xfState[p.id], X = x && XFACTORS[x.id];
          return h("div", { class: `xf-row${x?.on ? " on" : ""}` },
            h("div", null, h("b", null, `${p.pos} #${p.num} ${shortName(p)}`), m.injured.has(p.id) ? h("span", { class: "tag inj", style: { marginLeft: "6px" } }, "INJ") : null, X ? null : h("span", { class: "muted small" }, " · Superstar")),
            X ? h("div", { class: "small" }, xfPips(x), h("span", { class: x.on ? "xf-on" : "gold" }, ` ${X.name}${x.on ? ": in the zone" : ""}`), ` · ${X.desc}`) : null,
            X ? h("div", { class: "small muted" }, x.on ? `Knocked out if he ${X.out[0].toLowerCase()}${X.out.slice(1)}` : `${X.how} (${x.prog}/${X.need})`) : null,
            m.stars[p.id].ab.map((id) => h("div", { class: "small muted" }, icon("star"), ` ${ABILITIES[id].name}: ${ABILITIES[id].desc.toLowerCase()}`)));
        }) : h("div", { class: "small muted" }, "No stars on this team."));
    };
    return h("div", { class: "xf-list" }, team(1), team(0));
  }

  // Be a Pro: is he on the field or on the sideline (and why)? When he's on the field but
  // out of the picture, an arrow at the edge of the screen points to him.
  updateProStatus(ctx) {
    const m = this.m;
    if (!m.pro) return;
    const el = this.els.prostat, edge = this.els.proedge;
    const p = m.proPlayer(), P = m.play, u = ctx.user;
    if (!p || m.phase === "final") { el.classList.add("hidden"); edge.classList.add("hidden"); return; }
    const b = m.proBody();
    const why = b ? `#${p.num} ${shortName(p)} · ${b.pos || p.pos}`
      : m.injured.has(p.id) ? "Injured: out for the rest of the game"
      : p.inj ? `Injured: out ${p.inj} week${p.inj > 1 ? "s" : ""}`
      : !P ? "Waiting for the kickoff"
      : P.kind !== "scrimmage" ? "Special teams are on the field"
      : P.off === u ? "Your offense is on the field" : "Your defense is on the field";
    const key = `${!!b}|${why}`;
    if (key !== this.proKey) {
      const flip = this.proKey && this.proKey.startsWith("true") !== !!b;
      this.proKey = key;
      el.className = `prostat ${b ? "on" : "off"}`;
      mount(el, h("i"), h("b", null, b ? "ON THE FIELD" : "ON THE SIDELINE"), h("span", null, why));
      if (flip) { void el.offsetWidth; el.classList.add("flip"); }
    }
    let show = false;
    if (b && ctx.project && (m.phase === "presnap" || m.phase === "live")) {
      const s = ctx.project(b.x, 1, b.z), W = this.root.clientWidth, H = this.root.clientHeight, pad = 34;
      let dx = s.x - W / 2, dy = s.y - H / 2;
      if (!s.vis) { dx = -dx; dy = Math.abs(dy) + H; } // behind the camera
      if (!s.vis || s.x < 0 || s.x > W || s.y < 0 || s.y > H) {
        show = true;
        const k = Math.min((W / 2 - pad) / Math.max(1, Math.abs(dx)), (H / 2 - pad) / Math.max(1, Math.abs(dy)));
        edge.style.transform = `translate(${W / 2 + dx * k}px, ${H / 2 + dy * k}px) translate(-50%, -50%)`;
        edge.firstChild.style.transform = `rotate(${Math.atan2(dx, -dy)}rad)`;
      }
    }
    edge.classList.toggle("hidden", !show);
  }

  updateHint(ctx) {
    const m = this.m;
    const P = m.play;
    const u = ctx.user;
    let lines = [];
    const K = (k) => `<kbd>${k}</kbd>`;
    const pad = ctx.pad;
    if (u < 0 || !P) lines = [];
    else if (m.phase === "presnap") {
      if (m.kickMeter && P.off === u) {
        const ph = m.kickMeter.phase;
        lines.push(ph === "aim" ? `${K("A")}${K("D")} aim · hold ${K("SPACE")} for power, let go to kick` : m.kickMeter.tap ? `${K("SPACE")} kick now` : `Let go of ${K("SPACE")} to kick`);
        if (P.kind === "kickoff") lines.push(`${K("O")} onside kick ${P.onside ? "<b class='gold'>ON</b>" : "off"}`);
      } else if (m.pro && !m.controlled) {
        // he's on the sideline: the status box says so
      } else if (m.pro && !(P.off === u && P.kind === "scrimmage" && m.userSnaps(u))) {
        lines.push(P.def === u && (P.kind === "fg" || P.kind === "punt") ? `${K("SPACE")} jump to block the kick` : `Be a Pro: you play only as #${m.controlled.num}. The CPU runs everyone else.`);
        if (P.def === u && P.kind === "scrimmage") lines.push(`${K("WASD")} to shift before the snap · don't cross the line!`);
      } else if (P.off === u && P.kind === "scrimmage") {
        lines.push(`${K("SPACE")} or click the field to snap${P.offPlay?.type === "pass" ? ` · ${K("1")}-${K("5")} then ${K("W")}${K("S")}${K("A")}${K("D")}/${K("B")} hot route` : ""}`);
        lines.push(`${m.canAudible(u) ? `${K("N")} audible (change the play) · ` : ""}${K("T")} timeout · ${K("V")} camera · ${K("ESC")} pause`);
      } else if (P.def === u && P.kind === "scrimmage") {
        lines.push(`${K("TAB")} or click a player to switch · ${K("WASD")} or hold the mouse to move him`);
        lines.push(`Don't cross the line before the snap!`);
      } else if (P.def === u && (P.kind === "fg" || P.kind === "punt")) {
        lines.push(`${K("SPACE")} jump to block the kick · ${K("TAB")} switch player`);
      } else if (P.def === u) lines.push("Get ready to return the kick…");
    } else if (m.phase === "live") {
      const c = m.controlled;
      const B = m.ball;
      if (c && c.team === u) {
        if (P.off === u && c === P.passer && c.hasBall && !P.thrown && P.kind === "scrimmage" && !P.crossedLOS) {
          lines.push(`${K("SPACE")} throw to the open man (pulsing number) · ${K("1")}-${K("5")} pick a receiver (tap = bullet, hold = lob) · ${K("G")} pump fake · ${K("X")} throw away`);
          lines.push(`Mouse: click a receiver to throw (quick click = bullet, hold = lob) · ${K("WASD")} or hold the mouse to move · cross the line to run`);
        } else if (c.hasBall) {
          lines.push(`${K("SHIFT")} sprint · ${K("Q")}/${K("E")} juke · ${K("R")} spin · ${K("F")} stiff-arm`);
          lines.push(`Hold the mouse to run at the pointer · ${K("SPACE")} or right-click dive · ${K("X")} slide / give up`);
        } else if (B.st === "air" && B.pass?.kind === "pass" && B.pass.target === c) {
          lines.push(`<b class='gold'>Ball's coming to you!</b> He runs to it on his own · ${K("SPACE")} jump for it`);
        } else if (B.st === "air" && B.pass?.kind === "pass") {
          lines.push(`${B.pass.tipped ? "<b class='gold'>Tipped!</b> Get under it · " : ""}${K("SPACE")} jump for the ball${m.pro ? "" : ` · ${K("TAB")} switch`}`);
        } else if ((P.kind === "fg" || P.kind === "punt") && P.def === u && !P.kicked && !P.blocked) {
          lines.push(`${K("SPACE")} jump to block the kick`);
        } else if ((P.kind === "punt" || P.kind === "kickoff") && B.st === "air" && P.def === u) {
          lines.push(`Your returner moves under the ball on his own · ${K("X")} fair catch`);
        } else if (P.def === u && P.kind === "scrimmage" && B.holder && B.holder.team !== u && (c.engaged || (c.pos === "DL" && B.holder === P.passer))) {
          lines.push(`Get off the block: ${K("Q")}/${K("E")} swim move left or right · ${K("R")} spin · ${K("F")} bull rush`);
          lines.push(`${K("WASD")} or hold the mouse to steer · ${K("SPACE")} tackle${m.pro ? "" : ` · ${K("TAB")} switch`}`);
        } else if (B.holder && B.holder.team !== u) {
          lines.push(`Your defender plays on his own until you move him · ${K("SPACE")} tackle${m.pro || m.autoSwitch === false ? "" : " (switches player if you're far away)"}`);
          lines.push(`${K("WASD")} or hold the mouse to run at the pointer${m.pro ? "" : " · click a player to switch"} · ${K("SHIFT")} sprint`);
        } else {
          lines.push(`${K("SHIFT")} sprint${m.pro ? "" : ` · ${K("TAB")} switch player`}`);
        }
      }
    }
    if (pad && lines.length) lines = lines.map(padLabels);
    const key = lines.join("|");
    if (key === this.hintKey) return;
    this.hintKey = key;
    this.els.hint.innerHTML = lines.join("<br>");
    this.els.hint.classList.toggle("hidden", !lines.length || !ctx.hints);
  }

  updateMeter(ctx) {
    const m = this.m;
    const K = m.kickMeter;
    const box = this.els.meterBox;
    if (!K || m.phase !== "presnap" || ctx.user < 0 || m.play?.off !== ctx.user) { if (box.firstChild) clear(box); this.meterEls = null; return; }
    if (!this.meterEls) {
      const fill = h("div", { class: "fill" });
      const pneedle = h("div", { class: "needle" });
      const label = h("span");
      const dist = h("span");
      mount(box, h("div", { class: "meter" },
        h("div", { class: "lbl" }, label, dist),
        h("div", { class: "bar" }, fill, pneedle)));
      this.meterEls = { fill, pneedle, label, dist };
    }
    const E = this.meterEls;
    E.label.textContent = K.phase === "aim" ? (ctx.touch ? "Aim with the stick, then hold KICK" : "Aim, then hold SPACE") : K.phase === "power" ? (K.tap ? `Power: ${ctx.touch ? "KICK" : "SPACE"} to kick` : "Power: let go to kick") : "Kick!";
    const P = m.play;
    if (P.kind === "fg") E.dist.textContent = `${P.fgDist ?? Math.round(100 - m.los + 17)} yd attempt`;
    else if (P.kind === "punt") E.dist.textContent = "Punt";
    else E.dist.textContent = P.onside ? "Onside" : "Kickoff";
    const pw = K.phase === "aim" ? 0 : K.power;
    E.fill.style.width = `${Math.round(pw * 100)}%`;
    E.pneedle.style.left = `calc(${pw * 100}% - 1px)`;
  }

  drawMinimap(ctx) {
    const m = this.m;
    const cv = this.mini;
    if (!ctx.minimap) { cv.classList.add("hidden"); return; }
    cv.classList.remove("hidden");
    const g = cv.getContext("2d");
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    const f = ctx.fwd || 1;
    const B = m.ball;
    const cz = Math.max(-40, Math.min(40, B.z));
    const span = 44; // yards shown vertically
    const sx = W / 56, sy = H / span;
    // screen: up = forward(f)
    const X = (x) => W / 2 + (-x * f) * sx;
    const Y = (z) => H / 2 - (z - cz) * f * sy;
    g.fillStyle = "rgba(20,70,30,0.8)"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(255,255,255,0.25)"; g.lineWidth = 1;
    for (let z = -50; z <= 50; z += 5) { const y = Y(z); if (y < 0 || y > H) continue; g.beginPath(); g.moveTo(X(-26.67), y); g.lineTo(X(26.67), y); g.stroke(); }
    g.strokeStyle = "rgba(255,255,255,0.6)";
    g.strokeRect(Math.min(X(-26.67), X(26.67)), 0, Math.abs(X(26.67) - X(-26.67)), H);
    if (m.origin && m.play?.kind === "scrimmage") {
      g.strokeStyle = "#2f7dff"; g.lineWidth = 2;
      const y = Y(m.zOf(m.poss, m.los)); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
      if (m.fdYfog < 100) { g.strokeStyle = "#ffd400"; const y2 = Y(m.zOf(m.poss, m.fdYfog)); g.beginPath(); g.moveTo(0, y2); g.lineTo(W, y2); g.stroke(); }
    }
    for (const b of m.bodies) {
      if (!b.rp) continue;
      const col = m.teams[b.team].def.primary;
      g.fillStyle = b.team === 1 ? "#f4f4f4" : col;
      g.strokeStyle = b.team === 1 ? col : "#fff";
      g.lineWidth = 1.5;
      const pro = m.pro && b.rp.id === m.pro.id;
      if (pro) { g.fillStyle = "#ffd23f"; g.strokeStyle = "#111"; }
      g.beginPath(); g.arc(X(b.x), Y(b.z), pro ? 6 : b === m.controlled && b.team === ctx.user ? 4.5 : 3.2, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.fillStyle = "#8b4a1e";
    g.beginPath(); g.arc(X(B.x), Y(B.z), 2.6, 0, Math.PI * 2); g.fill();
  }

  // ---------------------------------------------------------------- events
  banner(e) {
    const box = this.els?.bannerBox;
    if (!box) return;
    mount(box, h("div", { class: `banner ${e.kind || "info"}` }, h("div", { class: "bt" }, e.text), e.sub ? h("div", { class: "bs" }, e.sub) : null));
    this.bannerT = e.dur || 2.2;
  }

  result(text) {
    if (!this.els?.result || !text) return;
    this.els.result.textContent = text;
    this.els.result.classList.remove("hidden");
    this.resultT = 3.2;
  }

  // ---------------------------------------------------------------- overlays
  closeOverlay() { clear(this.overlay); this.modal = null; this.pc = null; }

  showModal(title, body, choices, opts = {}) {
    this.closeOverlay();
    const sel = { i: opts.defaultIndex ?? 0 };
    const btns = choices.map((c, i) => h("button", { class: "bigchoice" + (i === sel.i ? " sel" : ""), on: { click: () => { this.app.audio.ui("confirm"); c.fn(); } } }, c.label, c.sub ? h("small", null, c.sub) : null));
    const el = h("div", { class: "modal-bg" }, h("div", { class: "modal" }, h("h2", null, title), body ? (typeof body === "string" ? h("div", { class: "center muted" }, body) : body) : null, h("div", { class: "choices" }, btns)));
    this.overlay.appendChild(el);
    this.modal = { kind: opts.kind || "modal", btns, choices, sel };
    return el;
  }

  modalKey(code) {
    const M = this.modal;
    if (!M || !M.btns?.length) return false;
    if (code === "ArrowLeft" || code === "KeyA" || code === "ArrowUp" || code === "KeyW") M.sel.i = (M.sel.i + M.btns.length - 1) % M.btns.length;
    else if (code === "ArrowRight" || code === "KeyD" || code === "ArrowDown" || code === "KeyS") M.sel.i = (M.sel.i + 1) % M.btns.length;
    else if (code === "Enter" || code === "Space") { this.app.audio.ui("confirm"); M.choices[M.sel.i].fn(); return true; }
    else if (code === "Escape" && M.onEsc) { M.onEsc(); return true; }
    else return false;
    M.btns.forEach((b, i) => b.classList.toggle("sel", i === M.sel.i));
    this.app.audio.ui("move");
    return true;
  }

  // ---------------------------------------------------------------- play calling
  openPlaycall(kind, m, ctx) {
    this.closeOverlay();
    const u = ctx.user;
    const userTeam = m.teams[u].def;
    const col = kind === "offense" ? (u === 0 ? userTeam.primary : "#f3f4f6") : "#ffffff";
    const state = this.pcState || (this.pcState = { offGroup: null, defGroup: "43", flip: 1, tempo: "normal" });
    const isPAT = !!m.patPending;
    const s = m.situation(m.poss);
    let suggestion = null;
    try { suggestion = kind === "offense" ? m.suggestPlay() : m.suggestDefense(u); } catch { suggestion = null; }
    const groups = kind === "offense" ? OFF_GROUPS : DEF_GROUPS;
    let group = kind === "offense" ? state.offGroup : state.defGroup;
    if (kind === "offense") {
      if (m.down === 4 && !isPAT) group = "special";
      else if (!group || group === "special") group = suggestion ? OFF_PLAY_BY_ID[suggestion]?.form || "gun_spread" : "gun_spread";
      if (!groups.find((g) => g.id === group)) group = "gun_spread";
      if (s.y >= 96 && m.down < 4) group = "goalline";
    } else if (suggestion && DEF_PLAY_BY_ID[suggestion]) group = state.defGroup || DEF_PLAY_BY_ID[suggestion].form;
    const wrap = h("div", { class: "playcall" });
    const sitText = isPAT ? `Two-point conversion · ${m.yardLineText(m.poss, m.los)}` : `${m.downText()} at ${m.yardLineText(m.poss, m.los)}`;
    // the scorebug sits under the play-call panel, so the panel carries its own score and clock
    const T = (i) => m.teams[i].def;
    const sbRefs = {};
    const sbTeam = (i) => h("div", { class: "sb-team", style: { "--c": T(i).primary, "--c2": T(i).secondary, "--on": contrastText(T(i).primary) } }, logo(T(i), 80),
      h("span", { class: "ab" }, T(i).abbr), sbRefs[`s${i}`] = h("span", { class: "sc" }, String(m.teams[i].score)),
      sbRefs[`to${i}`] = h("div", { class: "tos" }, h("i"), h("i"), h("i")),
      h("div", { class: "poss", style: { visibility: m.poss === i ? "visible" : "hidden" } }, icon("diamond")));
    const score = h("div", { class: "scorebug pc-score" }, sbTeam(1), sbTeam(0),
      h("div", { class: "sb-mid" }, sbRefs.q = h("span", { class: "q" }, ""), sbRefs.clock = h("span", null, "")));
    const head = h("div", { class: "pc-head" },
      h("div", null, h("div", { class: "pc-title" }, kind === "offense" ? "Offense: call a play" : "Defense: call a play"), h("div", { class: "pc-sit" }, sitText)),
      score);
    const groupBar = h("div", { class: "pc-groups" });
    const cards = h("div", { class: "pc-cards" });
    const foot = h("div", { class: "pc-foot" });
    wrap.append(head, groupBar, cards, foot);
    this.overlay.appendChild(wrap);
    const pc = { kind, group, sel: 0, list: [], cardEls: [], state, wrap, sb: sbRefs };
    this.pc = pc;
    this.updatePlaycallScore();
    const profile = this.app.profile;
    const renderGroups = () => {
      clear(groupBar);
      for (const g of groups) {
        const b = h("button", { class: g.id === pc.group ? "on" : "", on: { click: () => { pc.group = g.id; pc.sel = 0; renderGroups(); renderCards(); this.app.audio.ui("click"); } } }, g.name);
        groupBar.appendChild(b);
      }
      if (suggestion) {
        const sp = (kind === "offense" ? OFF_PLAY_BY_ID : DEF_PLAY_BY_ID)[suggestion];
        if (sp) groupBar.appendChild(h("button", { style: { marginLeft: "auto", borderColor: "#ffd23f", color: "#ffd23f" }, on: { click: () => this.pickPlay(suggestion) } }, icon("star"), ` Coach: ${sp.name}`, h("span", { class: "keyhint" }, " (G)")));
      }
    };
    const renderCards = () => {
      clear(cards);
      let list = kind === "offense" ? playsInGroup(pc.group) : defPlaysInGroup(pc.group);
      if (kind === "offense") {
        list = list.filter((p) => p.type !== "kneel" || !isPAT);
        if (isPAT) list = list.filter((p) => p.type === "pass" || p.type === "run");
      }
      pc.list = list;
      pc.cardEls = list.map((p, i) => {
        const cv = h("canvas");
        if (kind === "offense") drawOffensePlay(cv, p, state.flip, col, m.los);
        else drawDefensePlay(cv, p, "#ffffff");
        const locked = kind === "offense" && !playUnlocked(profile, p);
        const typeText = kind === "offense" ? (p.type === "pass" ? `Pass · ${p.tags.filter((t) => ["quick", "short", "medium", "deep", "playaction", "screen"].includes(t)).join(" · ") || "pass"}` : p.type === "run" ? "Run" : p.type.toUpperCase()) : (p.tags.includes("blitz") ? "Blitz" : "Coverage") + ` · ${p.form.toUpperCase()}`;
        const el = h("div", { class: "pcard" + (i === pc.sel ? " sel" : ""), on: { click: () => { if (locked) { this.app.audio.ui("back"); return; } pc.sel = i; this.pickPlay(p.id); }, mouseenter: () => { if (this.app.input.touchMode) return; pc.sel = i; highlight(); } } },
          cv, h("div", { class: "pn" }, p.name), h("div", { class: "pt" }, typeText),
          p.id === suggestion ? h("div", { class: "coach" }, "COACH") : null,
          locked ? h("div", { class: "lock" }, icon("lock"), ` Coach level ${p.unlock}`) : null);
        cards.appendChild(el);
        return el;
      });
      highlight();
    };
    const highlight = () => { pc.cardEls.forEach((e, i) => e.classList.toggle("sel", i === pc.sel)); pc.cardEls[pc.sel]?.scrollIntoView({ block: "nearest" }); };
    pc.highlight = highlight;
    pc.renderCards = renderCards;
    pc.renderGroups = renderGroups;
    // footer
    const renderFoot = () => {
      clear(foot);
      if (kind === "offense") {
        foot.appendChild(h("button", { class: "btn" + (state.flip < 0 ? " on" : ""), on: { click: () => { state.flip *= -1; renderFoot(); renderCards(); } } }, icon("flip"), " Flip", h("span", { class: "keyhint" }, " (F)")));
        const tempos = [{ id: "normal", name: "Normal" }, { id: "hurry", name: "Hurry-up" }, { id: "chew", name: "Chew clock" }];
        const sg = h("div", { class: "seg" });
        for (const t of tempos) sg.appendChild(h("button", { class: state.tempo === t.id ? "on" : "", on: { click: () => { state.tempo = t.id; renderFoot(); } } }, t.name));
        foot.append(h("span", { class: "muted small" }, "TEMPO", h("span", { class: "keyhint" }, " (R)")), sg);
      }
      const to = m.teams[u].timeouts;
      foot.appendChild(h("button", { class: "btn", disabled: to <= 0, on: { click: () => this.app.callTimeout() } }, "Timeout", h("span", { class: "keyhint" }, " (T)"), ` · ${to} left`));
      foot.appendChild(h("button", { class: "btn touch-only", on: { click: () => this.app.startReplay() } }, icon("replay"), " Replay"));
      foot.appendChild(h("button", { class: "btn touch-only", on: { click: () => this.app.pause() } }, icon("pause"), " Pause"));
      foot.appendChild(h("span", { class: "muted small keyhint", style: { marginLeft: "auto" } }, "Arrow keys browse · Enter selects · Q/E formation"));
    };
    renderGroups(); renderCards(); renderFoot();
    pc.renderFoot = renderFoot;
  }

  // Audible: at the line, pick another play from the same formation. The play clock keeps running,
  // so the menu leaves the field and the scorebug in view.
  openAudible(m) {
    this.closeOverlay();
    const P = m.play, u = m.userTeam;
    const list = audiblePlays(P.offPlay).filter((p) => playUnlocked(this.app.profile, p));
    const col = u === 0 ? m.teams[u].def.primary : "#f3f4f6";
    const cancel = () => { this.app.audio.ui("back"); this.closeOverlay(); this.app.input.clear(); };
    const cards = h("div", { class: "pc-cards" });
    // Only presses that start on the menu count: on a phone it opens under the finger that
    // tapped the Audible button, and letting go must not pick the card there.
    let armed = false;
    const tap = (fn) => () => { if (armed) fn(); };
    const wrap = h("div", { class: "playcall audible", on: { pointerdown: () => { armed = true; } } },
      h("div", { class: "pc-head" },
        h("div", null, h("div", { class: "pc-title" }, "Audible"), h("div", { class: "pc-sit" }, `Current play: ${P.offPlay.name}`)),
        h("button", { class: "btn", style: { marginLeft: "auto" }, on: { click: tap(cancel) } }, "Keep play", h("span", { class: "keyhint" }, " (N)"))),
      cards);
    const pc = { kind: "audible", sel: 0, list, wrap, cancel, renderFoot() {} };
    pc.highlight = () => { pc.cardEls.forEach((e, i) => e.classList.toggle("sel", i === pc.sel)); pc.cardEls[pc.sel]?.scrollIntoView({ block: "nearest" }); };
    pc.cardEls = list.map((p, i) => {
      const cv = h("canvas");
      drawOffensePlay(cv, p, P.flip, col, m.los);
      return h("div", { class: "pcard", on: { click: tap(() => this.app.callAudible(p.id)), mouseenter: () => { if (this.app.input.touchMode) return; pc.sel = i; pc.highlight(); } } },
        cv, h("div", { class: "pn" }, h("span", { class: "keyhint" }, `${i + 1}. `), p.name), h("div", { class: "pt" }, p.type === "pass" ? "Pass" : "Run"));
    });
    cards.append(...pc.cardEls);
    this.overlay.appendChild(wrap);
    this.pc = pc;
    pc.highlight();
  }

  audibleKey(code) {
    const pc = this.pc;
    const cols = Math.max(1, getComputedStyle(pc.wrap.querySelector(".pc-cards")).gridTemplateColumns.split(" ").length);
    const last = pc.list.length - 1;
    const num = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (num) { const p = pc.list[num[1] - 1]; if (p) this.app.callAudible(p.id); return true; }
    if (code === "Enter" || code === "Space") { this.app.callAudible(pc.list[pc.sel].id); return true; }
    if (code === "KeyN" || code === "Escape" || code === "KeyQ") { pc.cancel(); return true; }
    if (code === "ArrowRight" || code === "KeyD") pc.sel = Math.min(last, pc.sel + 1);
    else if (code === "ArrowLeft" || code === "KeyA") pc.sel = Math.max(0, pc.sel - 1);
    else if (code === "ArrowDown" || code === "KeyS") pc.sel = Math.min(last, pc.sel + cols);
    else if (code === "ArrowUp" || code === "KeyW") pc.sel = Math.max(0, pc.sel - cols);
    else return false;
    this.app.audio.ui("move");
    pc.highlight();
    return true;
  }

  updatePlaycallScore() {
    const m = this.m, R = this.pc?.sb;
    if (!m || !R) return;
    R.s0.textContent = m.teams[0].score;
    R.s1.textContent = m.teams[1].score;
    R.q.textContent = m.quarter > 4 ? "OT" : ordinal(m.quarter).toUpperCase();
    R.clock.textContent = fmtClock(m.clock);
    for (const i of [0, 1]) {
      const tos = R[`to${i}`].children;
      for (let k = 0; k < 3; k++) tos[k].className = k < m.teams[i].timeouts ? "" : "used";
    }
  }

  pickPlay(id) {
    const pc = this.pc;
    if (!pc) return;
    const flip = pc.kind === "offense" ? pc.state.flip : 1;
    const play = (pc.kind === "offense" ? OFF_PLAY_BY_ID : DEF_PLAY_BY_ID)[id];
    if (pc.kind === "offense") pc.state.offGroup = play?.form === "punt" || play?.form === "fieldgoal" ? pc.state.offGroup : pc.group;
    else pc.state.defGroup = pc.group;
    this.app.audio.ui("confirm");
    this.app.submitUserPlay(id, flip, pc.kind === "offense" ? pc.state.tempo : "normal");
  }

  playcallKey(code) {
    const pc = this.pc;
    if (!pc) return false;
    if (pc.kind === "audible") return this.audibleKey(code);
    const cols = Math.max(1, Math.floor((pc.wrap.querySelector(".pc-cards").clientWidth + 10) / 206));
    const n = pc.list.length;
    const groups = pc.kind === "offense" ? OFF_GROUPS : DEF_GROUPS;
    const gi = groups.findIndex((g) => g.id === pc.group);
    if (code === "ArrowRight" || code === "KeyD") pc.sel = Math.min(n - 1, pc.sel + 1);
    else if (code === "ArrowLeft" || code === "KeyA") pc.sel = Math.max(0, pc.sel - 1);
    else if (code === "ArrowDown" || code === "KeyS") pc.sel = Math.min(n - 1, pc.sel + cols);
    else if (code === "ArrowUp" || code === "KeyW") pc.sel = Math.max(0, pc.sel - cols);
    else if (code === "KeyE" || code === "Tab" || code === "PageDown") { pc.group = groups[(gi + 1) % groups.length].id; pc.sel = 0; pc.renderGroups(); pc.renderCards(); }
    else if (code === "KeyQ" || code === "PageUp") { pc.group = groups[(gi + groups.length - 1) % groups.length].id; pc.sel = 0; pc.renderGroups(); pc.renderCards(); }
    else if (code === "Enter" || code === "Space") {
      const p = pc.list[pc.sel];
      if (p && (pc.kind !== "offense" || playUnlocked(this.app.profile, p))) this.pickPlay(p.id);
      return true;
    } else if (code === "KeyF" && pc.kind === "offense") { pc.state.flip *= -1; pc.renderFoot(); pc.renderCards(); }
    else if (code === "KeyR" && pc.kind === "offense") { const t = ["normal", "hurry", "chew"]; pc.state.tempo = t[(t.indexOf(pc.state.tempo) + 1) % 3]; pc.renderFoot(); }
    else if (code === "KeyG") { const b = pc.wrap.querySelector(".pc-groups button[style]"); if (b) b.click(); }
    else return false;
    this.app.audio.ui("move");
    pc.highlight();
    return true;
  }
}

export { ROUTE_LABELS };

// Gamepad users see their buttons instead of keyboard keys (see input.js).
const PAD_KEYS = { N: "LB", SPACE: "A", X: "X", SHIFT: "RT", TAB: "RB", C: "LB", R: "B", F: "Y", T: "Back", ESC: "Start", WASD: "L-stick" };
function padLabels(line) {
  return line
    .replace(/ or click the field/g, "").replace(/Mouse: click a receiver to throw \(quick click = bullet, hold = lob\) · /g, "").replace(/Hold the mouse to run at the pointer · /g, "").replace(/ or right-click/g, "")
    .replace(/ or click a player to switch/g, " to switch").replace(/ or hold the mouse to (move him|run at the pointer|steer)/g, " to $1").replace(/ · click a player to switch/g, "")
    // on a gamepad the face buttons pick receivers, so there's no "throw to the open man" button
    .replace(/<kbd>SPACE<\/kbd> throw to the open man \(pulsing number\) · /g, "")
    .replace(/<kbd>1<\/kbd>-<kbd>5<\/kbd> (throw|pick a receiver)/g, "<kbd>A</kbd><kbd>B</kbd><kbd>X</kbd><kbd>Y</kbd><kbd>RB</kbd> $1")
    .replace(/<kbd>Q<\/kbd>\/<kbd>E<\/kbd>/g, "<kbd>R-stick</kbd>")
    .replace(/<kbd>A<\/kbd><kbd>D<\/kbd>/g, "<kbd>L-stick</kbd>")
    .replace(/<kbd>([A-Z]+)<\/kbd>/g, (all, k) => (PAD_KEYS[k] ? `<kbd>${PAD_KEYS[k]}</kbd>` : all));
}
