// The menus: home, maps, garage, results, pause, settings and how to play.
import { confirmModal, h, mount, seg, toast } from "../../../sports/football/js/ui/dom.js";
import { ALL_FREE, CARS, DIFFICULTIES, FINISHES, FLAMES, GLOWS, MAPS, MAX_LEVEL, PAINTS, STATS, UPGRADES, carById, diffById, mapById, paintById, ratingOf, rivalsOn, statsOf, upgradeCost } from "../engine/data.js";
import { ALL_MEDALS, MEDALS, STREAK_PAINT, coinsFor, dayPrize, diffFor, hyperLevel, hyperOpen, levelPrize, medalCount, medalTimes, nextTitle, streakNow, streakPrize, taskText, titleOf } from "../engine/goals.js";
import { buyCar, buyMap, buyStyle, buyUpgrade, hasMap, hasStyle, myStats, owns, wonBefore } from "../engine/profile.js";
import { VIEWS } from "../render/renderer.js";
import { clock, nth, num } from "./hud.js";
import { icon } from "./icons.js";

const btn = (cls, onclick, ...kids) => h("button", { type: "button", class: "btn " + cls, on: { click: onclick } }, ...kids);
// A button that can't be used right now. why: what's missing, if the page doesn't say so already.
const off = (b, no, why = "") => { b.disabled = !!no; b.title = no ? why : ""; return b; };
const PARTY = 6;
const coins = (n, cls = "") => h("span", { class: "money " + cls }, icon("coin"), num(n));

// Whether there is a mouse (or a trackpad) to steer with.
const hasMouse = () => matchMedia("(any-pointer: fine)").matches;

export class Screens {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById("screen");
    this.over = document.getElementById("overlay");
    this.name = "";
    addEventListener("keydown", (e) => this.key(e));
  }
  get p() { return this.app.profile; }

  // What was on the screen fades away while the next thing fades in.
  leave(el) {
    if (el.hidden || !el.firstChild) return;
    const old = el.cloneNode(false), top = el.scrollTop; old.removeAttribute("id"); old.inert = true; old.classList.add("leaving"); if (el === this.over) old.classList.add("over");
    old.append(...el.childNodes); el.before(old); old.scrollTop = top;
    setTimeout(() => old.remove(), 300);
  }
  show(name, node) { const fresh = name !== this.name; if (fresh) this.leave(this.el); this.name = name; this.el.className = "screen s-" + name; mount(this.el, node); this.el.hidden = !node; if (node && fresh) this.el.classList.add("coming"); if (node) this.el.scrollTop = 0; this.app.onScreen(name); }
  hide() { this.show("", null); }
  open(node, cls = "") { const again = !!this.closing; this.closing?.(true); const prev = document.activeElement; mount(this.over, h("div", { class: "sheet-bg " + (again ? "again " : "") + cls }, node)); this.over.hidden = false; this.closing = (swap) => { this.closing = null; if (swap !== true) this.leave(this.over); this.over.hidden = true; mount(this.over); prev?.focus?.({ preventScroll: true }); }; this.over.querySelector("[data-first]")?.focus({ preventScroll: true }); }
  close() { this.closing?.(); }

  key(e) {
    if (document.querySelector(".modal-bg") || e.ctrlKey || e.metaKey || e.altKey || this.app.racing) return;
    if (e.code === "Escape") { if (this.closing) this.close(); else if (["garage", "maps", "goals", "online"].includes(this.name)) this.back(); return; }
    if (this.closing || e.target?.type === "range") return;
    if (this.name === "garage" && (e.code === "ArrowLeft" || e.code === "ArrowRight")) { e.preventDefault(); this.nextCar(e.code === "ArrowRight" ? 1 : -1); }
  }

  // Out of a menu: to the room if you're in one.
  back() { this.app.trying = null; if (this.app.party.room) this.lobby(); else this.home(); }
  top(title) {
    return h("header", { class: "top" }, title ? h("button", { type: "button", class: "back", "aria-label": "Back", on: { click: () => { this.app.sound.click(); this.back(); } } }, icon("left")) : null, title ? h("h1", null, title) : null, h("div", { class: "wallet", "aria-label": `${num(this.p.coins)} coins` }, coins(this.p.coins)));
  }

  // ---------- Home ----------
  home() {
    const p = this.p, car = carById(p.car), A = this.app, go = (fn) => () => { A.sound.click(); fn(); };
    A.view = p.car;
    const map = mapById(p.map), D = this.app.day, left = D.tasks.filter((t) => !t.done).length, hot = D.tasks.find((t) => !t.done), up = this.suggestUp();
    const card = (cls, name, note, pic, fn) => h("button", { type: "button", class: `card ${cls}`, on: { click: go(fn) } }, h("span", { class: "card-in" }, pic, h("span", { class: "card-words" }, h("b", null, name), h("small", null, note))));
    this.show("home", h("div", { class: "home" },
      h("header", { class: "home-top" },
        h("div", { class: "brand" }, h("h1", { class: "logo" }, "Hyper", h("span", null, "Race")), h("div", { class: "curb", "aria-hidden": "true" })),
        h("div", { class: "me-box" }, this.levelBar(), h("div", { class: "wallet", "aria-label": `${num(p.coins)} coins` }, coins(p.coins)))),
      h("div", { class: "home-low" },
        p.races ? null : h("p", { class: "lead" }, "Pick up coins as you race, then spend them on faster cars, upgrades and new maps."),
        h("nav", { class: "cards", "aria-label": "Main menu" },
          card("c-race", "Race", `${map.name}, ${diffFor(p, map.id).name}`, h("img", { src: `/games/race/img/${map.id}.jpg?v=3`, alt: "" }), () => this.maps()),
          card("", "Race friends", "Online, up to 6", icon("people"), () => this.online()),
          card(up ? "c-new" : "", "Garage", up ? "Upgrade ready" : `${car.name}, rating ${ratingOf(myStats(p))}`, icon("car"), () => this.garage()),
          card("", "Goals", left ? `${taskText(hot)}` : "Today's are all done", icon("medal"), () => this.goals())),
        h("footer", { class: "home-foot" }, btn("plain", go(() => this.settings()), icon("gear"), "Settings"), btn("plain", go(() => this.howTo()), icon("help"), "How to play"), h("a", { class: "btn plain", href: "/games/Leaderboards/Race/" }, icon("trophy"), "Leaderboard"),
          h("div", { class: "home-notes" }, ALL_FREE ? h("p", { class: "match" }, "All cars and maps are free to use while the game is being tested.") : null, this.saveNote())))));
  }
  // Whether the next upgrade for the car can be bought.
  suggestUp() { const p = this.p, c = p.cars[p.car]; return !!c && UPGRADES.some((u) => (c.up[u.id] || 0) < MAX_LEVEL && upgradeCost(carById(p.car), c.up[u.id] || 0) <= p.coins); }
  // ---------- Things to go for ----------
  levelBar() {
    const p = this.p, a = coinsFor(p.level), b = coinsFor(p.level + 1), k = Math.max(0, Math.min(1, (p.earned - a) / (b - a)));
    return h("div", { class: "lvl" }, h("div", { class: "lvl-n" }, h("b", null, `Level ${p.level}`), h("span", null, titleOf(p.level))), h("div", { class: "goal", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(k * 100), "aria-label": `Progress to level ${p.level + 1}` }, h("i", { style: { width: `${k * 100}%` } })));
  }
  dayList() {
    const p = this.p, D = this.app.day, streak = streakNow(p), all = D.tasks.every((t) => t.done), want = `All three: ${num(streakPrize(p, streak + 1))} coins`;
    return [h("div", { class: "day-top" }, h("h2", null, "Today"), h("span", null, streak ? `${streak}-day streak` : "")),
      h("ul", { class: "tasks" }, D.tasks.map((t) => h("li", { class: t.done ? "done" : "" }, h("span", { class: "tick" }, t.done ? icon("check") : null), h("div", null, h("b", null, taskText(t)), t.goal > 1 ? h("div", { class: "goal", role: "progressbar", "aria-label": "Progress", "aria-valuemin": 0, "aria-valuemax": t.goal, "aria-valuenow": Math.floor(t.have) }, h("i", { style: { width: `${(t.have / t.goal) * 100}%` } })) : null), t.done ? h("span", { class: "match" }, "Done") : coins(dayPrize(p))))),
      h("p", { class: "match" }, all ? "All done. New ones tomorrow." : want + (p.owned.includes("paint:sunrise") ? "" : `. ${STREAK_PAINT} days in a row unlock Sunrise paint.`))];
  }
  goals() {
    const p = this.p, next = nextTitle(p.level), A = this.app;
    this.show("goals", h("div", { class: "page" }, this.top("Goals"), h("div", { class: "goals-main" },
      h("section", { class: "panel", "aria-label": "Driver level" }, this.levelBar(), h("p", { class: "match" }, `${num(coinsFor(p.level + 1) - p.earned)} more coins earned for level ${p.level + 1}, which pays ${num(levelPrize(p.level + 1))}. Spending never sets you back.`), next ? h("p", { class: "match" }, `At level ${next[0]} you're ${/^[aeiou]/i.test(next[1]) ? "an" : "a"} ${next[1].toLowerCase().replace("hyper", "Hyper")}.`) : null),
      h("section", { class: "panel", "aria-label": "Today's challenges" }, this.dayList()),
      h("section", { class: "panel wide", "aria-label": "Medals" }, h("div", { class: "day-top" }, h("h2", null, "Medals"), h("span", null, `${medalCount(p)} of ${ALL_MEDALS}`)),
        h("p", { class: "match" }, "For your best lap on each map, or your whole time on a trip. Win a map on Hard to open its Hyper rivals: every win makes them faster, until at Hyper 10 it takes the best car with every upgrade to beat them. Levels go on after that, without getting faster."),
        h("div", { class: "medals" }, MAPS.map((m) => { const n = p.medals[m.id] || 0, b = p.bests[m.id]?.lap, want = medalTimes(m.id)[n]; return h("button", { type: "button", class: "m-row", on: { click: () => { A.sound.click(); this.maps(m.id); } } }, h("b", null, m.name), h("span", { class: "m-dots", role: "img", "aria-label": n ? `${MEDALS[n - 1].name} medal` : "No medal yet" }, MEDALS.map((q, i) => h("i", { style: i < n ? { background: q.color } : {}, class: i < n ? "on" : "" }))), h("span", { class: "match" }, b ? `Best ${clock(b)}` : "No time yet"), h("span", { class: "match" }, want ? `${MEDALS[n].name}: ${clock(want)}` : "All four"), h("span", { class: "match" }, p.hyper[m.id] ? `Hyper ${p.hyper[m.id]} beaten` : hyperOpen(p, m.id) ? "Hyper is open" : "")); }))))));
  }
  saveNote() {
    if (!this.app.canSave) return h("p", { class: "save bad" }, "Your garage couldn't be loaded, so this visit won't be saved. Reload the page to try again.");
    if (this.app.signedIn) return null;
    return h("p", { class: "save" }, "Your cars and coins are kept in this browser. ", h("a", { href: "/auth/sign-in/", on: { click: () => { try { sessionStorage.setItem("prevPage", location.href); } catch { /* storage blocked */ } } } }, "Sign in"), " to have them everywhere.");
  }

  // ---------- Maps ----------
  maps(pick = this.p.map) {
    const p = this.p, A = this.app, map = mapById(pick), mine = hasMap(p, pick), d = diffFor(p, pick), hyper = hyperOpen(p, pick), rating = ratingOf(myStats(p)), theirs = rivalsOn(map, d), gap = rating - theirs, b = p.bests[map.id];
    const card = (m) => {
      const has = hasMap(p, m.id), won = wonBefore(p, m.id);
      return h("button", { type: "button", class: `map ${m.id === pick ? "on" : ""} ${has ? "" : "locked"}`, "aria-pressed": String(m.id === pick), on: { click: () => { A.sound.click(); if (has) { p.map = m.id; A.save(); } this.maps(m.id); this.el.querySelector(".map.on")?.focus({ preventScroll: true }); } } },
        h("img", { src: `/games/race/img/${m.id}.jpg?v=3`, alt: "", loading: "lazy" }), h("span", { class: "map-name" }, m.name),
        h("span", { class: "map-tag" }, has ? [p.medals[m.id] ? h("i", { class: "m-dot", style: { background: MEDALS[p.medals[m.id] - 1].color }, title: MEDALS[p.medals[m.id] - 1].name }) : null, p.hyper[m.id] ? `Hyper ${p.hyper[m.id]}` : won ? [icon("trophy"), "Won"] : `${m.pay}x coins`] : [icon("lock"), coins(m.price)]));
    };
    const advice = gap >= 7 ? "Your car is faster than theirs." : gap >= -4 ? "Your cars are about even." : "Their cars are faster. Upgrade yours, or pick an easier level.";
    this.show("maps", h("div", { class: "page" }, this.top("Pick a map"),
      h("div", { class: "maps-main" },
        h("div", { class: "maps" }, MAPS.map(card)),
        h("section", { class: "panel map-info", "aria-label": map.name },
          h("div", null, h("h2", null, map.name), h("p", null, map.blurb)),
          h("dl", { class: "facts" }, ...[["Coins", `${map.pay}x`], map.trip ? ["Trip", map.trip] : ["Laps", map.laps], [map.trip ? "Best time" : "Best lap", clock(b?.lap)], ["Medal", p.medals[map.id] ? MEDALS[p.medals[map.id] - 1].name : "None yet"], ...(medalTimes(map.id)[p.medals[map.id] || 0] ? [[`For ${MEDALS[p.medals[map.id] || 0].name.toLowerCase().replace("hyper", "Hyper")}`, clock(medalTimes(map.id)[p.medals[map.id] || 0])]] : [])].map(([k, v]) => h("div", null, h("dt", null, k), h("dd", null, v)))),
          mine ? h("div", { class: "level" },
            h("div", { class: "lab" }, "Rivals"),
            seg(DIFFICULTIES.map((q) => ({ id: q.id, name: q.id !== "hyper" ? q.name : hyper ? `Hyper ${hyperLevel(p, pick)}` : "Hyper", disabled: q.id === "hyper" && !hyper, title: q.id === "hyper" && !hyper ? "Win on Hard here to open Hyper" : "" })), d.id, (v) => { p.diff = v; A.save(); this.maps(pick); }, { audio: { ui: () => A.sound.click() } }),
            h("p", { class: "match" }, h("b", null, `Their rating ${theirs}, yours ${rating}. `), advice, d.id === "normal" ? "" : ` Winning pays ${+d.pay.toFixed(1)}x.`, d.id !== "hyper" ? "" : d.full ? " This is as fast as they get. The best car with every upgrade can beat them." : " Beat them and the next ones are faster. A big win skips levels.", hyper ? "" : " Win on Hard to open Hyper."),
            btn("hot huge", () => A.startRace(map.id, d.id), "Start race")) : this.buyBox(map.price, `Buy ${map.name}`, async () => {
            if (!(await confirmModal(`Buy ${map.name}?`, `It costs ${num(map.price)} coins. You have ${num(p.coins)}.`, { ok: "Buy map" }))) return;
            if (buyMap(p, map.id)) { A.save(); A.sound.buy(); toast(`${map.name} is yours.`, "good"); this.maps(map.id); }
          })))));
  }
  buyBox(price, label, buy) {
    const short = price - this.p.coins, ok = short <= 0;
    return h("div", { class: "buy" }, off(btn("hot huge", buy, label, coins(price)), !ok), h("p", { class: "match" }, ok ? `You'll have ${num(-short)} coins left.` : `You need ${num(short)} more coins. Race to earn them.`), ok ? null : h("div", { class: "goal", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": price, "aria-valuenow": this.p.coins, "aria-label": "Coins saved up" }, h("i", { style: { width: `${(this.p.coins / price) * 100}%` } })));
  }

  // ---------- Garage ----------
  nextCar(step) { const i = CARS.findIndex((c) => c.id === this.app.view); this.app.sound.click(); this.garage(CARS[(i + step + CARS.length) % CARS.length].id); }
  garage(view = this.p.car) {
    const p = this.p, A = this.app, car = carById(view), mine = owns(p, view), up = p.cars[view]?.up, stats = statsOf(car, up), scroll = this.name === "garage" ? this.el.querySelector(".g-panel")?.scrollTop : 0, focus = document.activeElement?.dataset?.keep;
    if (A.trying && this.tried?.car !== view) A.trying = this.tried = null;
    A.view = view;
    const bar = (s) => { const base = car.stats[s.id], now = stats[s.id]; return h("div", { class: "stat" }, h("span", null, s.name), h("div", { class: "s-bar", role: "img", "aria-label": `${s.name}: ${now} of 100` }, h("i", { style: { width: base + "%" } }), h("i", { class: "more", style: { width: now - base + "%" } })), h("b", null, now)); };
    const upgrade = (u) => {
      const lv = up[u.id], cost = upgradeCost(car, lv), can = cost != null && p.coins >= cost;
      return h("div", { class: "up" }, h("span", { class: "up-ic" }, icon(u.id)), h("div", { class: "up-text" }, h("b", null, u.name), h("small", null, u.desc), h("div", { class: "pips", role: "img", "aria-label": `Level ${lv} of ${MAX_LEVEL}` }, Array.from({ length: MAX_LEVEL }, (_, i) => h("i", { class: i < lv ? "on" : "" })))),
        cost == null ? h("span", { class: "maxed" }, "Maxed out") : h("button", { type: "button", class: "btn small" + (can ? " hot" : ""), disabled: !can, title: can ? "" : `You need ${num(cost - p.coins)} more coins`, "data-keep": u.id, "aria-label": `Upgrade ${u.name} for ${num(cost)} coins`, on: { click: () => { if (!buyUpgrade(p, view, u.id)) return; A.save(); A.sound.wrench(); this.garage(view); } } }, coins(cost)));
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
          h("h3", null, "Paint"), h("div", { class: "paints" }, PAINTS.map((q) => h("button", { type: "button", class: p.cars[view].paint === q.id ? "on" : "", style: { background: q.color }, "aria-label": q.name, "aria-pressed": String(p.cars[view].paint === q.id), title: q.name, "data-keep": "paint" + q.id, on: { click: () => { p.cars[view].paint = q.id; A.save(); A.sound.click(); A.trying = this.tried = null; this.garage(view); } } }))),
          this.styles("paint", "Special paint", FINISHES, view), this.styles("flame", "Nitro flames", FLAMES, view), this.styles("glow", "Lights under the car", GLOWS, view),
        ] : this.buyBox(car.price, `Buy ${car.name}`, async () => {
          if (!(await confirmModal(`Buy the ${car.name}?`, `It costs ${num(car.price)} coins. You have ${num(p.coins)}.`, { ok: "Buy car" }))) return;
          if (buyCar(p, view)) { A.save(); A.sound.buy(); toast(`The ${car.name} is yours.`, "good"); this.garage(view); }
        }))));
    const panel = this.el.querySelector(".g-panel");
    if (scroll) panel.scrollTop = scroll;
    if (focus) this.el.querySelector(`[data-keep="${focus}"]`)?.focus({ preventScroll: true });
  }

  // A row of looks. One you don't have is tried on the car first, with its price under the row.
  styles(kind, title, list, view) {
    const p = this.p, A = this.app, on = kind === "paint" ? p.cars[view].paint : p[kind], T = this.tried?.kind === kind ? list.find((x) => x.id === this.tried.id) : null;
    const wear = (id) => { if (kind === "paint") p.cars[view].paint = id; else p[kind] = id; A.trying = this.tried = null; A.save(); };
    const look = (x) => { const c = x.shift ? "conic-gradient(#ff4b4b, #ffd23f, #3fe07a, #3fb6ff, #b04bff, #ff4b4b)" : x.colors ? `radial-gradient(${x.colors[1]} 22%, ${x.colors[0]} 62%)` : x.color || "#2a303a"; return kind === "paint" && !x.shift ? `linear-gradient(140deg, #ffffffb0, transparent 42%), ${c}` : c; };
    const pick = (x) => { if (hasStyle(p, kind, x.id)) { wear(x.id); A.sound.click(); } else { A.sound.click(); this.tried = { kind, id: x.id, car: view }; A.trying = { [kind]: x.id }; } if (kind === "flame") A.renderer.burn = 2.6; this.garage(view); };
    let buy = null;
    if (T) {
      const low = p.level < (T.level || 0), short = T.price - p.coins;
      buy = h("div", { class: "try" }, h("b", null, T.name), T.gift ? h("p", { class: "match" }, `${T.gift}.`) : low ? h("p", { class: "match" }, icon("lock"), ` Opens at level ${T.level}. You're at level ${p.level}.`)
        : off(btn("hot", () => { if (!buyStyle(p, kind, T.id)) return; wear(T.id); A.sound.buy(); toast(`${T.name} is yours, for every car.`, "good"); if (kind === "flame") A.renderer.burn = 2.6; this.garage(view); }, "Buy", coins(T.price)), short > 0, `You need ${num(short)} more coins`));
    }
    return [h("h3", null, title), h("div", { class: "paints" }, list.map((x) => { const has = hasStyle(p, kind, x.id); return h("button", { type: "button", class: `${T ? (T === x ? "on" : "") : on === x.id ? "on" : ""} ${has ? "" : "not"}`, style: { background: look(x) }, "aria-label": x.name + (has ? "" : ", not bought yet"), "aria-pressed": String(on === x.id), title: x.name, "data-keep": kind + x.id, on: { click: () => pick(x) } }, has ? null : icon("lock")); })), buy];
  }

  // ---------- Online ----------
  online(note = "") {
    const A = this.app, P = A.party, code = h("input", { type: "text", class: "code-in", maxlength: 5, autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "CODE", "aria-label": "Room code" }), say = h("p", { class: "match", role: "status" }, note);
    A.view = this.p.car;
    const go = async (how, word) => {
      if (P.joining) return;
      A.sound.click(); A.sound.wake(); say.textContent = word;
      for (const b of this.el.querySelectorAll(".on-box .btn")) b.disabled = true;
      const got = await P.join(how);
      if (got === true) { A.sound.lap(); if (this.name === "online") this.lobby(); else P.leave(); return; }
      if (this.name !== "online") return;
      for (const b of this.el.querySelectorAll(".on-box .btn")) b.disabled = false;
      check();
      A.sound.no();
      say.textContent = { none: "No room has that code. Check it with the host.", full: `That room is full. ${PARTY} can race at once.`, removed: "The host took you out of that room." }[got] || "Couldn't connect. Check your internet and try again.";
    };
    const enter = () => { const v = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); if (v.length !== 5) { say.textContent = "A code has 5 letters and numbers."; code.focus(); return; } go(v, "Looking for that room"); };
    const join = btn("huge", enter, "Join"), check = () => off(join, code.value.replace(/[^a-z0-9]/gi, "").length !== 5, "A code has 5 letters and numbers"); check();
    code.addEventListener("input", check);
    code.addEventListener("keydown", (e) => { if (e.key === "Enter") enter(); });
    this.show("online", h("div", { class: "page" }, this.top("Race friends"), h("section", { class: "panel on-box", "aria-label": "Race friends" },
      h("p", null, `Up to ${PARTY} people on one track. The host picks the map, and computer drivers can fill the empty places.`),
      btn("hot huge", () => go("create", "Making a room"), "Make a room"),
      h("div", { class: "code-row" }, code, join),
      btn("huge", () => go("quick", "Looking for a race"), "Find anyone to race"), say, this.app.signedIn ? null : h("p", { class: "match" }, "You'll be called Guest and a number. Sign in to race under your username."))));
    return { join: (v) => { code.value = v; go(v, "Looking for that room"); } };
  }
  lobby() {
    const A = this.app, P = A.party, R = P.room;
    if (!R) { this.online(); return; }
    A.trying = null; A.view = this.p.car;
    const S = P.settings, host = R.isHost, list = R.people, map = mapById(S.map), focus = document.activeElement?.dataset?.keep, scroll = this.name === "lobby" ? this.el.scrollTop : 0, click = { audio: { ui: () => A.sound.click() } };
    const others = list.filter((q) => !q.me), ready = others.filter((q) => q.ready).length, me = list.find((q) => q.me), pick = (k, v) => { P.set({ [k]: v }); };
    const row = (label, opts, v, fn, words) => h("div", { class: "row" }, h("span", null, label), host ? seg(opts, v, fn, click) : h("b", null, words));
    const share = async () => { A.sound.click(); const url = `${location.origin}/games/race/?room=${R.code}`; try { if (A.input.device === "touch" && navigator.share) { await navigator.share({ title: "Hyper Race", text: `Race me in Hyper Race. The room code is ${R.code}.`, url }); return; } await navigator.clipboard.writeText(url); toast("Link copied. Send it to your friends.", "good"); } catch (err) { if (err?.name !== "AbortError") toast(`The room code is ${R.code}.`, "info", 5000); } };
    const racing = R.racing && !A.racing;
    this.show("lobby", h("div", { class: "page" },
      h("header", { class: "top" }, h("button", { type: "button", class: "back", "aria-label": "Leave the room", on: { click: () => { A.sound.click(); P.leave(); this.online(); } } }, icon("left")), h("h1", null, host ? "Your room" : `${list[0]?.name || "The host"}'s room`), h("div", { class: "wallet", "aria-label": `${num(this.p.coins)} coins` }, coins(this.p.coins))),
      h("div", { class: "lobby" },
        h("section", { class: "panel l-side", "aria-label": "Room" },
          h("button", { type: "button", class: "code-box", "data-keep": "code", "aria-label": `Room code ${R.code.split("").join(" ")}. Share the link`, on: { click: share } }, h("small", null, "Room code"), h("b", null, R.code), icon("copy")),
          h("ul", { class: "who" }, list.map((q) => h("li", { class: q.me ? "me" : "" }, h("i", { style: { background: paintById(q.paint).color } }), h("div", null, h("b", null, q.name, q.me ? " (you)" : ""), h("small", null, `${carById(q.car).name}${S.equal ? "" : `, rating ${ratingOf(q.stats || {}) || "?"}`}${q.level > 0 ? `, level ${Math.floor(q.level) || 1}` : ""}`)), q.host ? h("span", { class: "tag" }, icon("crown"), "Host") : q.ready ? h("span", { class: "tag ok" }, icon("check"), "Ready") : host ? h("button", { type: "button", class: "kick", "data-keep": "kick" + q.uid, "aria-label": `Take ${q.name} out of the room`, on: { click: async () => { if (await confirmModal(`Take ${q.name} out?`, "They won't be able to come back to this room.", { ok: "Take out", danger: true })) R.remove(q.uid); } } }, icon("close")) : h("span", { class: "tag" }, "Not ready"))),
            list.length < PARTY ? h("li", { class: "empty" }, h("i"), h("small", null, S.bots ? `Computer drivers take the other ${PARTY - list.length === 1 ? "place" : `${PARTY - list.length} places`}` : `Room for ${PARTY - list.length} more`)) : null),
          h("div", { class: "opts" },
            row("Cars", [{ id: true, name: "Equal" }, { id: false, name: "Upgraded" }], S.equal, (v) => pick("equal", v), S.equal ? "Equal for everyone" : "Your own, with upgrades"),
            row("Computer", [{ id: "off", name: "Off" }, ...DIFFICULTIES.slice(0, 3).map((q) => ({ id: q.id, name: q.name }))], S.bots ? S.diff : "off", (v) => P.set(v === "off" ? { bots: false } : { bots: true, diff: v }), S.bots ? `${diffById(S.diff).name} drivers` : "No computer drivers"),
            host ? row("Who can join", [{ id: false, name: "With code" }, { id: true, name: "Anyone" }], R.open, (v) => R.setOpen(v)) : null),
          racing ? h("p", { class: "match", role: "status" }, "A race is on. You're in the next one.") : host ? h("p", { class: "match", role: "status" }, others.length ? `${ready} of ${others.length} ready` : "Share the code, or start against the computer.") : h("p", { class: "match", role: "status" }, me?.ready ? "Waiting for the host to start." : "Tell the host when you're ready."),
          h("div", { class: "pair l-go" }, host ? off(btn("hot huge", () => { A.sound.click(); P.begin(); }, "Start race"), R.racing, "The last race isn't over yet") : btn(me?.ready ? "huge" : "hot huge", () => { A.sound.click(); A.sound.wake(); R.setReady(!me?.ready); }, me?.ready ? "Not ready" : "I'm ready"), btn("huge", () => { A.sound.click(); this.garage(); }, icon("car"), "Garage"))),
        h("section", { class: "l-maps", "aria-label": "Map" }, h("div", { class: "day-top" }, h("h2", null, map.name), h("span", null, host ? "Pick a map for everyone" : "The host picks the map")),
          h("div", { class: "maps" }, MAPS.map((m) => { const has = hasMap(this.p, m.id); return h("button", { type: "button", class: `map ${m.id === S.map ? "on" : ""} ${host && !has ? "locked" : ""}`, disabled: !host || !has, "aria-pressed": String(m.id === S.map), "data-keep": "map" + m.id, on: { click: () => { A.sound.click(); pick("map", m.id); } } }, h("img", { src: `/games/race/img/${m.id}.jpg?v=3`, alt: "" }), h("span", { class: "map-name" }, m.name), m.id === S.map ? h("span", { class: "map-tag" }, icon("check"), "Picked") : host && !has ? h("span", { class: "map-tag" }, icon("lock")) : null); }))))));
    this.el.scrollTop = scroll;
    if (focus) this.el.querySelector(`[data-keep="${focus}"]`)?.focus({ preventScroll: true });
  }
  // Something changed in the room, or somebody came home.
  roomChanged() { if (this.name === "lobby") this.lobby(); else if (this.name === "results") this.netList?.(); }

  // ---------- After a race ----------
  results({ race, pay, score, place, fresh, medal, hyper, day, level, mapId, diffId }) {
    const A = this.app, p = this.p, P = A.party, net = !!race.wasOnline, map = mapById(mapId), lap = Math.min(...race.lapTimes, race.clock);
    const lines = [["Coins on the road", pay.picked], [`${nth(place)} place`, pay.prize], ["Drifting", pay.drift], ["First win on this map", pay.first], [medal ? `${medal.medal.name} medal` : "", medal?.prize], ...day.done.map((d) => [d.text, d.prize]), [day.streak ? (day.streak.days > 1 ? `All three, ${day.streak.days} days in a row` : "All three challenges") : "", day.streak?.prize], [level ? `Level ${level.to}` : "", level?.prize]].filter((l) => l[1]), sum = lines.reduce((a, l) => a + l[1], 0);
    const total = h("b", { class: "total-n" }, "0"), rows = lines.map(([k, v], i) => h("div", { class: "line" + (i > 0 && medal && k.endsWith("medal") ? " gold" : "") }, h("span", null, k), h("b", null, "+" + num(v))));
    // the best news of the race, then what those coins can buy now
    const news = [medal ? h("p", { class: "news" }, h("i", { class: "m-dot", style: { background: medal.medal.color } }), `${medal.medal.name} medal on ${map.name}`) : null, hyper ? h("p", { class: "news" }, icon("bolt"), `Hyper ${hyper} is open`) : null, level?.title ? h("p", { class: "news" }, icon("star"), `You're ${/^[aeiou]/i.test(level.title) ? "an" : "a"} ${level.title.toLowerCase().replace("hyper", "Hyper")} now`) : null, day.streak?.paint ? h("p", { class: "news" }, icon("star"), "Sunrise paint is yours") : null].filter(Boolean), next = net ? null : this.suggest(mapId);
    const list = h("ol"), wait = h("p", { class: "match", role: "status" }), fill = () => {
      const rs = race.results(), first = rs[0].time;
      mount(list, ...rs.map((r, i) => h("li", { class: r.me ? "me" : "" }, h("b", null, i + 1), h("span", null, r.me ? "You" : r.name, h("small", null, carById(r.carId).name)), h("span", { class: "t" }, net && !r.c.finished ? (r.c.human ? "Racing" : "") : i ? "+" + (r.time - rs[0].time).toFixed(2) : clock(first)))));
    };
    fill();
    const again = net ? btn("hot huge", () => { A.sound.click(); P.back(); }, P.room ? "Back to the room" : "Race friends") : btn("hot huge", () => A.startRace(mapId, hyper ? "hyper" : diffId), hyper ? `Race Hyper ${hyper}` : "Race again");
    again.dataset.first = "";
    // online the list goes on changing until everybody's home; the host stays, because his game drives the computer's cars
    this.netList = net ? () => { if (!list.isConnected) return; fill(); const s = P.left, stay = P.room?.isHost && s != null; if (again.disabled && !stay && (!document.activeElement || document.activeElement === document.body)) setTimeout(() => again.focus({ preventScroll: true })); off(again, stay); again.textContent = P.room ? "Back to the room" : "Race friends"; wait.textContent = s == null ? "" : stay ? `The others have ${s} seconds left` : `Others are still racing`; } : null;
    if (net) { const tick = setInterval(() => { if (!list.isConnected) clearInterval(tick); else this.netList?.(); }, 500); }
    this.show("results", h("div", { class: "page" }, h("div", { class: "res" },
      h("header", { class: "res-head" }, h("h1", null, place === 1 ? "You won!" : `${nth(place)} place`), h("p", null, net ? `${map.name}, online` : `${map.name}, ${race.diff.id === "hyper" ? race.diff.name : race.diff.name.toLowerCase()}`)),
      h("section", { class: "panel res-coins", "aria-label": "Coins earned" }, ...news, ...rows, h("div", { class: "line total" }, h("span", null, "Earned"), h("span", { class: "money big" }, icon("coin"), total)), h("p", { class: "match" }, `You now have ${num(p.coins)} coins.`), this.levelBar(), next),
      h("section", { class: "panel res-list", "aria-label": "Results" }, list,
        h("dl", { class: "facts" }, h("div", null, h("dt", null, map.trip ? "Your time" : "Best lap"), h("dd", null, clock(lap), fresh.lap && race.lapTimes.length ? h("em", null, "Record") : null)), h("div", null, h("dt", null, "Coins picked up"), h("dd", null, race.pickedCount))), this.scoreBox(score, map, race.diff, net), wait),
      h("div", { class: "res-btns" + (net ? " net" : "") }, again, net ? null : btn("huge", () => { A.sound.click(); A.leaveRace(); this.garage(); }, icon("car"), "Garage"), btn("huge", () => { A.sound.click(); A.leaveRace(); if (P.room) P.leave(); if (net) this.home(); else this.maps(mapId); }, net ? "Leave" : "Maps")))));
    this.netList?.();
    again.focus({ preventScroll: true });
    if (level) setTimeout(() => { if (total.isConnected) A.sound.level(); }, 950);
    // count up
    const t0 = performance.now(), len = 900; let was = -1;
    const tick = (t) => { if (!total.isConnected) return; const k = Math.min(1, (t - t0) / len), v = Math.round(sum * (1 - (1 - k) ** 3)); total.textContent = num(v); if (Math.floor(k * 14) !== was) { was = Math.floor(k * 14); A.sound.tally(); } if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  // What the race scored (engine/score.js), and how that came about.
  scoreBox(s, map, diff, net) {
    const part = (k, v) => h("div", null, h("dt", null, k), h("dd", null, v)), x = (v) => "x" + v, note = h("p", { class: "match", role: "status" }, net ? "Online races earn XP but don't count for the leaderboard." : "");
    s.saved?.then((r) => { note.textContent = r.status === "saved" ? `Your best on the leaderboard: ${num(r.best)}` : r.status === "signed-out" ? "Sign in to get on the leaderboard." : "This score couldn't be sent to the leaderboard."; });
    return h("section", { class: "score", "aria-label": "Score" }, h("div", { class: "line total" }, h("span", null, "Score", s.best ? h("em", null, "Personal best") : null), h("b", null, num(s.total))),
      h("dl", { class: "facts" }, part("Place", num(s.place)), part("Coins", num(s.coins)), part("Time", num(s.time)), part(map.name, x(s.mapX)), part(diff.name, x(s.diffX))),
      s.topWin ? h("p", { class: "match" }, "You won the hardest race you have, so it counts as a personal best.") : null, note);
  }
  // The best thing the player can afford and doesn't have, or how far off the next one is.
  suggest(mapId) {
    const p = this.p, A = this.app, go = (fn) => () => { A.sound.click(); A.leaveRace(); fn(); };
    const map = MAPS.find((m) => !hasMap(p, m.id)), best = CARS.findLastIndex((c) => owns(p, c.id)), car = CARS[best + 1];   // cars get better down the list
    if (car && p.coins >= car.price) return btn("tip", go(() => this.garage(car.id)), `You can buy the ${car.name}`, icon("right"));
    if (map && p.coins >= map.price) return btn("tip", go(() => this.maps(map.id)), `You can buy ${map.name}`, icon("right"));
    const c = carById(p.car), u = UPGRADES.map((q) => [upgradeCost(c, p.cars[p.car].up[q.id]), q]).filter(([v]) => v != null && v <= p.coins).sort((a, b) => a[0] - b[0])[0];
    if (u) return btn("tip", go(() => this.garage()), `You can upgrade your ${u[1].name.toLowerCase()}`, icon("right"));
    // nothing left to buy for the car: something to beat
    const n = p.medals[mapId] || 0, want = medalTimes(mapId)[n], b = p.bests[mapId]?.lap;
    if (want && b && b < want * 1.08) return btn("tip", go(() => this.maps(mapId)), `${(b - want).toFixed(2)} seconds from ${MEDALS[n].name}`, icon("right"));
    if (hyperOpen(p, mapId)) return btn("tip", () => A.startRace(mapId, "hyper"), `Take on Hyper ${hyperLevel(p, mapId)}`, icon("right"));
    if (p.bests[mapId]?.place?.normal === 1 || p.bests[mapId]?.place?.easy === 1) return btn("tip", () => A.startRace(mapId, "hard"), "Win on Hard to open Hyper", icon("right"));
    return btn("tip", go(() => this.goals()), "See what else there is to win", icon("right"));
  }

  // ---------- Over the race ----------
  pause() {
    if (this.app.race?.online) { this.netMenu(); return; }
    const A = this.app, first = btn("hot huge", () => A.resume(), "Resume");
    first.dataset.first = "";
    this.open(h("div", { class: "panel sheet", role: "dialog", "aria-modal": "true", "aria-label": "Paused" }, h("h2", null, "Paused"), first, btn("", () => { A.race.reset(); A.resume(); }, icon("reset"), "Put the car back on the road"), btn("", () => A.restart(), "Restart race"), btn("", () => this.settings(() => this.pause()), icon("gear"), "Settings"), this.mouseSwitch(), btn("", () => A.quit(), "Quit race"), h("p", { class: "match" }, "Restarting or quitting keeps the coins you've picked up.")));
  }
  // Turns mouse control on and off without going through the settings.
  mouseSwitch() {
    if (!hasMouse()) return null;
    const A = this.app, name = () => `Mouse control: ${A.settings.mouse ? "on" : "off"}`, b = btn("", () => { A.settings.mouse = !A.settings.mouse; A.applySettings("mouse"); A.sound.click(); b.textContent = name(); }, name());
    return b;
  }
  netMenu() {
    const A = this.app, first = btn("hot huge", () => A.resume(), "Back to the race");
    first.dataset.first = "";
    this.open(h("div", { class: "panel sheet", role: "dialog", "aria-modal": "true", "aria-label": "Menu" }, h("h2", null, "Still racing"), first, btn("", () => { A.race?.reset(); A.resume(); }, icon("reset"), "Put the car back on the road"), btn("", () => this.settings(() => this.netMenu()), icon("gear"), "Settings"), this.mouseSwitch(), btn("", () => A.quit(), "Leave the race and the room"), h("p", { class: "match" }, A.party.room?.isHost ? "The race doesn't stop for you. If you leave, the room closes." : "The race doesn't stop for you.")));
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
      ...(hasMouse() ? [row("Mouse control", seg([{ id: true, name: "On" }, { id: false, name: "Off" }], S.mouse, (v) => set("mouse", v), click))] : []),
      row("Driving tips", seg([{ id: true, name: "On" }, { id: false, name: "Off" }], A.hud.coach.on, (v) => A.hud.coach.turn(v), click)), done));
    const was = this.closing;       // tilt couldn't be had: show what it is now
    this.steerChanged = () => { if (this.closing === was) this.settings(back); };
  }
  howTo() {
    const k = (...t) => t.map((x) => h("kbd", null, x)), row = (keys, what) => h("div", null, h("span", null, keys), h("span", null, what)), done = btn("hot", () => { this.app.sound.click(); this.close(); }, "Got it");
    done.dataset.first = "";
    const touch = this.app.input.device === "touch";
    this.open(h("div", { class: "panel sheet wide", role: "dialog", "aria-modal": "true", "aria-label": "How to play" }, h("h2", null, "How to play"),
      touch ? h("div", { class: "keys" }, row("Steer", "The car speeds up by itself. In the settings you can switch to sliding your thumb or tilting your phone."), row("Drift", "Hold it in a corner"), row("Nitro", "Hold for a burst of speed"), row("Brake", "Slow down, or back up"))
        : h("div", { class: "keys" }, row(k("W", "A", "S", "D"), "Drive (the arrow keys work too)"), row(k("Shift"), "Drift: hold it in a corner"), row(k("Space"), "Nitro (E works too)"), row(k("C"), "Change the camera"), row(k("Q"), "Look back"), row(k("R"), "Back on the road"), row(k("P"), "Pause"), row(k("M"), "Mute"), row(k("U"), "Full screen"), ...(this.app.settings.mouse ? [row(k("Mouse"), "Steers when you move it. You can turn this off in the settings."), row(k("Left button"), "Drift"), row(k("Right button"), "Nitro"), row(k("Middle button"), "Brake")] : [])),
      h("ul", null, h("li", null, h("b", null, "Coins"), " are on the road. The big ones are worth five. You also get coins for finishing and for drifting."), h("li", null, h("b", null, "Drifting"), " takes corners tighter and fills your nitro."), h("li", null, h("b", null, "Blue arrows"), " on the road give you a boost. Driving close behind someone helps too."), h("li", null, h("b", null, "Ramps"), " send you flying, and there are coins in the air behind them."), h("li", null, h("b", null, "Rating"), " says how fast a car is. Compare yours with your rivals' before a race."), h("li", null, h("b", null, "New maps"), " pay more, and their rivals are faster."), h("li", null, h("b", null, "Score"), " comes from your place, time and share of the coins, times the map and difficulty. Beat your best for bonus XP. Winning your last map on its hardest difficulty always counts."), h("li", null, h("b", null, "Flights"), " keep the gaps: get in two seconds ahead and you're let out two seconds ahead. The first one in gets a full tank of nitro."), h("li", null, h("b", null, "Friends"), " can race you online: make a room and send them the link.")), btn("", () => { this.app.sound.click(); this.app.hud.coach.turn(true); this.close(); toast("Tips will show while you drive", "info", 2200); }, "Show me while I drive instead"), done), "tall");
  }
}
