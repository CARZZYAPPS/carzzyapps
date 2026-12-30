// The menus: home, maps, garage, results, pause, settings and how to play.
import { confirmModal, h, mount, seg, toast } from "../../../sports/football/js/ui/dom.js";
import { ALL_FREE, CARS, DIFFICULTIES, MAPS, MAX_LEVEL, PAINTS, STATS, UPGRADES, carById, diffById, mapById, ratingOf, statsOf, upgradeCost } from "../engine/data.js";
import { buyCar, buyMap, buyUpgrade, hasMap, myStats, owns, wonBefore } from "../engine/profile.js";
import { VIEWS } from "../render/renderer.js";
import { clock, nth, num } from "./hud.js";
import { icon } from "./icons.js";

const btn = (cls, onclick, ...kids) => h("button", { type: "button", class: "btn " + cls, on: { click: onclick } }, ...kids);
const coins = (n, cls = "") => h("span", { class: "money " + cls }, icon("coin"), num(n));

export class Screens {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById("screen");
    this.over = document.getElementById("overlay");
    this.name = "";
    addEventListener("keydown", (e) => this.key(e));
  }
  get p() { return this.app.profile; }

  show(name, node) { this.name = name; this.el.className = "screen s-" + name; mount(this.el, node); this.el.hidden = !node; if (node) this.el.scrollTop = 0; this.app.onScreen(name); }
  hide() { this.show("", null); }
  open(node, cls = "") { this.closing?.(); const prev = document.activeElement; mount(this.over, h("div", { class: "sheet-bg " + cls }, node)); this.over.hidden = false; this.closing = () => { this.closing = null; this.over.hidden = true; mount(this.over); prev?.focus?.({ preventScroll: true }); }; this.over.querySelector("[data-first]")?.focus({ preventScroll: true }); }
  close() { this.closing?.(); }

  key(e) {
    if (document.querySelector(".modal-bg") || e.ctrlKey || e.metaKey || e.altKey || this.app.racing) return;
    if (e.code === "Escape") { if (this.closing) this.close(); else if (this.name === "garage" || this.name === "maps") this.home(); return; }
    if (this.closing || e.target?.type === "range") return;
    if (this.name === "garage" && (e.code === "ArrowLeft" || e.code === "ArrowRight")) { e.preventDefault(); this.nextCar(e.code === "ArrowRight" ? 1 : -1); }
  }

  top(title) {
    return h("header", { class: "top" }, title ? h("button", { type: "button", class: "back", "aria-label": "Back", on: { click: () => { this.app.sound.click(); this.home(); } } }, icon("left")) : null, title ? h("h1", null, title) : null, h("div", { class: "wallet", "aria-label": `${num(this.p.coins)} coins` }, coins(this.p.coins)));
  }

  // ---------- Home ----------
  home() {
    const p = this.p, car = carById(p.car), A = this.app, go = (fn) => () => { A.sound.click(); fn(); };
    A.view = p.car;
    this.show("home", h("div", { class: "home" }, this.top(),
      h("div", { class: "home-main" },
        h("h1", { class: "logo" }, "Hyper", h("span", null, "Race")),
        h("div", { class: "curb", "aria-hidden": "true" }),
        h("p", { class: "lead" }, p.races ? "Race for coins, then spend them on faster cars, upgrades and new maps." : "Pick up coins as you race, then spend them on faster cars, upgrades and new maps."),
        h("div", { class: "home-btns" }, btn("hot huge", go(() => this.maps()), "Race"), btn("huge", go(() => this.garage()), icon("car"), "Garage"), h("div", { class: "pair" }, btn("", go(() => this.settings()), icon("gear"), "Settings"), btn("", go(() => this.howTo()), icon("help"), "How to play"))),
        h("dl", { class: "facts" }, ...[["Car", car.name], ["Rating", ratingOf(myStats(p))], ["Races", num(p.races)], ["Wins", num(p.wins)]].map(([k, v]) => h("div", null, h("dt", null, k), h("dd", null, v)))),
        ALL_FREE ? h("p", { class: "match" }, "All cars and maps are free to use while the game is being tested.") : null,
        this.saveNote())));
  }
  saveNote() {
    if (!this.app.canSave) return h("p", { class: "save bad" }, "Your garage couldn't be loaded, so this visit won't be saved. Reload the page to try again.");
    if (this.app.signedIn) return null;
    return h("p", { class: "save" }, "Your cars and coins are kept in this browser. ", h("a", { href: "/auth/sign-in/", on: { click: () => { try { sessionStorage.setItem("prevPage", location.href); } catch { /* storage blocked */ } } } }, "Sign in"), " to have them everywhere.");
  }

  // ---------- Maps ----------
  maps(pick = this.p.map) {
    const p = this.p, A = this.app, map = mapById(pick), mine = hasMap(p, pick), d = diffById(p.diff), rating = ratingOf(myStats(p)), theirs = map.rivals + d.rivals, gap = rating - theirs, b = p.bests[map.id];
    const card = (m) => {
      const has = hasMap(p, m.id), won = wonBefore(p, m.id);
      return h("button", { type: "button", class: `map ${m.id === pick ? "on" : ""} ${has ? "" : "locked"}`, "aria-pressed": String(m.id === pick), on: { click: () => { A.sound.click(); if (has) { p.map = m.id; A.save(); } this.maps(m.id); this.el.querySelector(".map.on")?.focus({ preventScroll: true }); } } },
        h("img", { src: `/games/race/img/${m.id}.jpg?v=2`, alt: "", loading: "lazy" }), h("span", { class: "map-name" }, m.name),
        h("span", { class: "map-tag" }, has ? (won ? [icon("trophy"), "Won"] : `${m.pay}x coins`) : [icon("lock"), coins(m.price)]));
    };
    const advice = gap >= 7 ? "Your car is faster than theirs." : gap >= -4 ? "Your cars are about even." : "Their cars are faster. Upgrade yours, or pick an easier level.";
    this.show("maps", h("div", { class: "page" }, this.top("Pick a map"),
      h("div", { class: "maps-main" },
        h("div", { class: "maps" }, MAPS.map(card)),
        h("section", { class: "panel map-info", "aria-label": map.name },
          h("div", null, h("h2", null, map.name), h("p", null, map.blurb)),
          h("dl", { class: "facts" }, ...[["Coins", `${map.pay}x`], map.trip ? ["Trip", map.trip] : ["Laps", map.laps], [map.trip ? "Best time" : "Best lap", clock(b?.lap)], ["Best finish", Object.keys(b?.place || {}).length ? nth(Math.min(...Object.values(b.place))) : "None yet"]].map(([k, v]) => h("div", null, h("dt", null, k), h("dd", null, v)))),
          mine ? h("div", { class: "level" },
            h("div", { class: "lab" }, "Rivals"),
            seg(DIFFICULTIES.map((q) => ({ id: q.id, name: q.name })), p.diff, (v) => { p.diff = v; A.save(); this.maps(pick); }, { audio: { ui: () => A.sound.click() } }),
            h("p", { class: "match" }, h("b", null, `Their rating ${theirs}, yours ${rating}. `), advice, d.id === "hard" ? " Winning pays 1.8x." : d.id === "easy" ? " Winning pays 0.6x." : ""),
            btn("hot huge", () => A.startRace(map.id, p.diff), "Start race")) : this.buyBox(map.price, `Buy ${map.name}`, async () => {
            if (!(await confirmModal(`Buy ${map.name}?`, `It costs ${num(map.price)} coins. You have ${num(p.coins)}.`, { ok: "Buy map" }))) return;
            if (buyMap(p, map.id)) { A.save(); A.sound.buy(); toast(`${map.name} is yours.`, "good"); this.maps(map.id); }
          })))));
  }
  buyBox(price, label, buy) {
    const short = price - this.p.coins, ok = short <= 0;
    return h("div", { class: "buy" }, btn("hot huge", ok ? buy : () => { this.app.sound.no(); }, label, coins(price)), h("p", { class: "match" }, ok ? `You'll have ${num(-short)} coins left.` : `You need ${num(short)} more coins. Race to earn them.`), ok ? null : h("div", { class: "goal", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": price, "aria-valuenow": this.p.coins, "aria-label": "Coins saved up" }, h("i", { style: { width: `${(this.p.coins / price) * 100}%` } })));
  }

  // ---------- Garage ----------
  nextCar(step) { const i = CARS.findIndex((c) => c.id === this.app.view); this.app.sound.click(); this.garage(CARS[(i + step + CARS.length) % CARS.length].id); }
  garage(view = this.p.car) {
    const p = this.p, A = this.app, car = carById(view), mine = owns(p, view), up = p.cars[view]?.up, stats = statsOf(car, up), scroll = this.name === "garage" ? this.el.querySelector(".g-panel")?.scrollTop : 0, focus = document.activeElement?.dataset?.keep;
    A.view = view;
    const bar = (s) => { const base = car.stats[s.id], now = stats[s.id]; return h("div", { class: "stat" }, h("span", null, s.name), h("div", { class: "s-bar", role: "img", "aria-label": `${s.name}: ${now} of 100` }, h("i", { style: { width: base + "%" } }), h("i", { class: "more", style: { width: now - base + "%" } })), h("b", null, now)); };
    const upgrade = (u) => {
      const lv = up[u.id], cost = upgradeCost(car, lv), can = cost != null && p.coins >= cost;
      return h("div", { class: "up" }, h("span", { class: "up-ic" }, icon(u.id)), h("div", { class: "up-text" }, h("b", null, u.name), h("small", null, u.desc), h("div", { class: "pips", role: "img", "aria-label": `Level ${lv} of ${MAX_LEVEL}` }, Array.from({ length: MAX_LEVEL }, (_, i) => h("i", { class: i < lv ? "on" : "" })))),
        cost == null ? h("span", { class: "maxed" }, "Maxed out") : h("button", { type: "button", class: "btn small" + (can ? " hot" : " cant"), "data-keep": u.id, "aria-label": `Upgrade ${u.name} for ${num(cost)} coins`, on: { click: () => { if (!buyUpgrade(p, view, u.id)) { A.sound.no(); toast(`You need ${num(cost - p.coins)} more coins.`, "bad", 1800); return; } A.save(); A.sound.wrench(); this.garage(view); } } }, coins(cost)));
    };
    this.show("garage", h("div", { class: "page" }, this.top("Garage"),
      h("div", { class: "g-stage", "aria-hidden": "true" }),
      h("div", { class: "g-nav" }, h("button", { type: "button", class: "round", "aria-label": "Previous car", "data-keep": "prev", on: { click: () => this.nextCar(-1) } }, icon("left")),
        h("div", { class: "dots" }, CARS.map((c) => h("button", { type: "button", class: `${c.id === view ? "on" : ""} ${owns(p, c.id) ? "own" : ""}`, "aria-label": c.name + (owns(p, c.id) ? "" : ", not bought yet"), on: { click: () => { A.sound.click(); this.garage(c.id); } } }))),
        h("button", { type: "button", class: "round", "aria-label": "Next car", "data-keep": "next", on: { click: () => this.nextCar(1) } }, icon("right"))),
      h("section", { class: "panel g-panel", "aria-label": car.name },
        h("div", { class: "g-head" }, h("div", null, h("h2", null, car.name), h("small", null, car.kind)), h("div", { class: "rating", title: "Rating" }, h("b", null, ratingOf(stats)), h("small", null, "Rating"))),
        h("p", { class: "blurb" }, car.blurb),
        h("div", { class: "stats" }, STATS.map(bar)),
        mine ? [
          p.car === view ? h("div", { class: "using" }, icon("check"), "You're driving this car") : btn("hot wide", () => { p.car = view; A.save(); A.sound.buy(); this.garage(view); }, "Drive this car"),
          h("h3", null, "Upgrades"), h("div", { class: "ups" }, UPGRADES.map(upgrade)),
          h("h3", null, "Paint"), h("div", { class: "paints" }, PAINTS.map((q) => h("button", { type: "button", class: p.cars[view].paint === q.id ? "on" : "", style: { background: q.color }, "aria-label": q.name, "aria-pressed": String(p.cars[view].paint === q.id), title: q.name, "data-keep": "paint" + q.id, on: { click: () => { p.cars[view].paint = q.id; A.save(); A.sound.click(); this.garage(view); } } }))),
        ] : this.buyBox(car.price, `Buy ${car.name}`, async () => {
          if (!(await confirmModal(`Buy the ${car.name}?`, `It costs ${num(car.price)} coins. You have ${num(p.coins)}.`, { ok: "Buy car" }))) return;
          if (buyCar(p, view)) { A.save(); A.sound.buy(); toast(`The ${car.name} is yours.`, "good"); this.garage(view); }
        }))));
    const panel = this.el.querySelector(".g-panel");
    if (scroll) panel.scrollTop = scroll;
    if (focus) this.el.querySelector(`[data-keep="${focus}"]`)?.focus({ preventScroll: true });
  }

  // ---------- After a race ----------
  results({ race, pay, place, fresh, mapId, diffId }) {
    const A = this.app, p = this.p, map = mapById(mapId), list = race.results(), first = list[0].time, lap = Math.min(...race.lapTimes);
    const lines = [["Coins on the road", pay.picked], [`${nth(place)} place`, pay.prize], ["Drifting", pay.drift], ["First win on this map", pay.first]].filter((l) => l[1]);
    const total = h("b", { class: "total-n" }, "0"), rows = lines.map(([k, v]) => h("div", { class: "line" }, h("span", null, k), h("b", null, "+" + num(v))));
    // what those coins can buy now
    const next = this.suggest();
    const again = btn("hot huge", () => A.startRace(mapId, diffId), "Race again");
    again.dataset.first = "";
    this.show("results", h("div", { class: "page" }, h("div", { class: "res" },
      h("header", { class: "res-head" }, h("h1", null, place === 1 ? "You won!" : `${nth(place)} place`), h("p", null, `${map.name}, ${diffById(diffId).name.toLowerCase()}`)),
      h("section", { class: "panel res-coins", "aria-label": "Coins earned" }, ...rows, h("div", { class: "line total" }, h("span", null, "Earned"), h("span", { class: "money big" }, icon("coin"), total)), h("p", { class: "match" }, `You now have ${num(p.coins)} coins.`), next),
      h("section", { class: "panel res-list", "aria-label": "Results" }, h("ol", null, list.map((r, i) => h("li", { class: r.me ? "me" : "" }, h("b", null, i + 1), h("span", null, r.name, h("small", null, carById(r.carId).name)), h("span", { class: "t" }, i ? "+" + (r.time - first).toFixed(2) : clock(r.time))))),
        h("dl", { class: "facts" }, h("div", null, h("dt", null, map.trip ? "Your time" : "Best lap"), h("dd", null, clock(lap), fresh.lap && p.bests[mapId] && race.lapTimes.length ? h("em", null, "Record") : null)), h("div", null, h("dt", null, "Coins picked up"), h("dd", null, race.pickedCount)))),
      h("div", { class: "res-btns" }, again, btn("huge", () => { A.sound.click(); A.leaveRace(); this.garage(); }, icon("car"), "Garage"), btn("huge", () => { A.sound.click(); A.leaveRace(); this.maps(mapId); }, "Maps")))));
    again.focus({ preventScroll: true });
    // count up
    const t0 = performance.now(), len = 900; let was = -1;
    const tick = (t) => { if (!total.isConnected) return; const k = Math.min(1, (t - t0) / len), v = Math.round(pay.total * (1 - (1 - k) ** 3)); total.textContent = num(v); if (Math.floor(k * 14) !== was) { was = Math.floor(k * 14); A.sound.tally(); } if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  // The best thing the player can afford and doesn't have, or how far off the next one is.
  suggest() {
    const p = this.p, A = this.app, go = (fn) => () => { A.sound.click(); A.leaveRace(); fn(); };
    const map = MAPS.find((m) => !hasMap(p, m.id)), best = CARS.findLastIndex((c) => owns(p, c.id)), car = CARS[best + 1];   // cars get better down the list
    if (car && p.coins >= car.price) return btn("tip", go(() => this.garage(car.id)), `You can buy the ${car.name}`, icon("right"));
    if (map && p.coins >= map.price) return btn("tip", go(() => this.maps(map.id)), `You can buy ${map.name}`, icon("right"));
    const c = carById(p.car), u = UPGRADES.map((q) => [upgradeCost(c, p.cars[p.car].up[q.id]), q]).filter(([v]) => v != null && v <= p.coins).sort((a, b) => a[0] - b[0])[0];
    if (u) return btn("tip", go(() => this.garage()), `You can upgrade your ${u[1].name.toLowerCase()}`, icon("right"));
    return null;
  }

  // ---------- Over the race ----------
  pause() {
    const A = this.app, first = btn("hot huge", () => A.resume(), "Resume");
    first.dataset.first = "";
    this.open(h("div", { class: "panel sheet", role: "dialog", "aria-modal": "true", "aria-label": "Paused" }, h("h2", null, "Paused"), first, btn("", () => { A.race.reset(); A.resume(); }, icon("reset"), "Put the car back on the road"), btn("", () => A.restart(), "Restart race"), btn("", () => this.settings(() => this.pause()), icon("gear"), "Settings"), btn("", () => A.quit(), "Quit race"), h("p", { class: "match" }, "Restarting or quitting keeps the coins you've picked up.")));
  }
  settings(back = () => this.close()) {
    const A = this.app, S = A.settings, set = (k, v) => { S[k] = v; A.applySettings(k); }, row = (label, ...kids) => h("div", { class: "row" }, h("span", null, label), ...kids), click = { audio: { ui: () => A.sound.click() } };
    const vol = h("input", { type: "range", min: 0, max: 100, step: 5, "aria-label": "Volume" }); vol.value = S.volume;
    vol.addEventListener("input", () => set("volume", +vol.value)); vol.addEventListener("change", () => A.sound.coin(0));
    const done = btn("hot", () => { A.sound.click(); back(); }, "Done"); done.dataset.first = "";
    this.open(h("div", { class: "panel sheet", role: "dialog", "aria-modal": "true", "aria-label": "Settings" }, h("h2", null, "Settings"),
      row("Volume", vol),
      row("Graphics", seg([{ id: "high", name: "High" }, { id: "low", name: "Low" }], S.quality, (v) => set("quality", v), click)),
      row("Camera", seg(VIEWS.map((v) => ({ id: v.id, name: v.name })), S.view, (v) => set("view", v), click)),
      ...(A.input.device === "touch" || matchMedia("(any-pointer: coarse)").matches ? [
        row("Steering", seg([{ id: "buttons", name: "Buttons" }, { id: "slide", name: "Slide" }, { id: "tilt", name: "Tilt" }], S.touchSteer, (v) => set("touchSteer", v), click)),
        row("Gas", seg([{ id: true, name: "Automatic" }, { id: false, name: "Button" }], S.autoGas, (v) => set("autoGas", v), click))] : []),
      ...(A.input.device !== "touch" ? [row("Mouse", seg([{ id: true, name: "Steers" }, { id: false, name: "Off" }], S.mouse, (v) => set("mouse", v), click))] : []), done));
    const was = this.closing;       // tilt couldn't be had: show what it is now
    this.steerChanged = () => { if (this.closing === was) this.settings(back); };
  }
  howTo() {
    const k = (...t) => t.map((x) => h("kbd", null, x)), row = (keys, what) => h("div", null, h("span", null, keys), h("span", null, what)), done = btn("hot", () => { this.app.sound.click(); this.close(); }, "Got it");
    done.dataset.first = "";
    const touch = this.app.input.device === "touch";
    this.open(h("div", { class: "panel sheet wide", role: "dialog", "aria-modal": "true", "aria-label": "How to play" }, h("h2", null, "How to play"),
      touch ? h("div", { class: "keys" }, row("Steer", "The car speeds up by itself. In the settings you can switch to sliding your thumb or tilting your phone."), row("Drift", "Hold it in a corner"), row("Nitro", "Hold for a burst of speed"), row("Brake", "Slow down, or back up"))
        : h("div", { class: "keys" }, row(k("W", "A", "S", "D"), "Drive (the arrow keys work too)"), row(k("Shift"), "Drift: hold it in a corner"), row(k("Space"), "Nitro (E works too)"), row(k("C"), "Change the camera"), row(k("Q"), "Look back"), row(k("R"), "Back on the road"), row(k("P"), "Pause"), row(k("M"), "Mute"), row(k("U"), "Full screen"), row(k("Mouse"), "Steers when you move it"), row(k("Left button"), "Drift"), row(k("Right button"), "Nitro"), row(k("Middle button"), "Brake")),
      h("ul", null, h("li", null, h("b", null, "Coins"), " are on the road. The big ones are worth five. You also get coins for finishing and for drifting."), h("li", null, h("b", null, "Drifting"), " takes corners tighter and fills your nitro."), h("li", null, h("b", null, "Blue arrows"), " on the road give you a boost. Driving close behind someone helps too."), h("li", null, h("b", null, "Ramps"), " send you flying, and there are coins in the air behind them."), h("li", null, h("b", null, "Rating"), " says how fast a car is. Compare yours with your rivals' before a race."), h("li", null, h("b", null, "New maps"), " pay more, and their rivals are faster.")), done), "tall");
  }
}
