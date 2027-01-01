// Menu screens: main menu, quick game, online, after a game, profile, settings, tutorial and help.
// Seasons and Be a Pro are in season-screens.js.
import { h, mount, clear, toast, levelBadge, seg, confirmModal, shareCodeModal } from "../../../football/js/ui/dom.js";
import { icon } from "../../../football/js/ui/icons.js";
import { fmtClock } from "../../../football/js/engine/util.js";
import { logo, teamEditScreen } from "../../../football/js/ui/team-editor.js";
import { teamPicker, duelColors } from "../../../football/js/ui/team-picker.js";
import { loadLogoImage } from "../../../football/js/render/logos.js";
import { uploadedLogoOf } from "../../../football/js/logo-upload.js";
import { cleanCode } from "../../../football/js/online.js";
import { leagueTeam } from "../engine/leagues.js";
import { TEAMS, DIFFICULTIES, STARS, CELLIES, makeTeam, teamRatings, fullName, shortName } from "../engine/data.js";
import {
  ACHIEVEMENTS, UNLOCKS, ICE_STYLES, PUCK_FX, HORNS, isUnlocked, levelProgress, resetProfile, saveProfile, loadSeason, loadLeagues,
} from "../engine/progress.js";
import * as S from "../engine/season.js";
import { CAMERAS } from "../render/renderer.js";
import { LESSONS } from "../tutorial.js";
import { customChoices, buildCustomTeam, clubTeam, teamsClash, newSavedKey, MAX_SAVED_TEAMS, CUSTOM_PREFIX, onlineIdentity, onlineLooks, lookOfPick, checkIdentity } from "../custom-teams.js";

const LEADERBOARD_URL = "/games/Leaderboards/Hockey/";
// A team's ratings for its card.
const cardStats = (T) => { const R = teamRatings(T); return [["OVR", R.ovr], ["OFF", R.off], ["DEF", R.def], ["GOAL", R.gl]]; };
export const PERIODS = [2, 3, 4, 5, 8].map((v) => ({ id: v, name: `${v} min` }));
export const SHOWN_ON = "Shown on jerseys, at center ice, on the scoreboard and around the league.";
export const NEW_LOOK = { id: "CUS", city: "", name: "", abbr: "", primary: "#1d3557", secondary: "#f1faee", accent: "#e63946", logo: { shape: "shield", emblem: "letters" } };
export const leagueLooks = (except) => TEAMS.filter((t) => t.id !== except).map((t) => ({ ...t, abbr: t.id }));
const onOff = [{ id: true, name: "On" }, { id: false, name: "Off" }];
const by = (list, id) => list.find((x) => x.id === id);

export class Screens {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById("screen");
    this.cur = null; this.keyHandler = null; this.tab = "home";
  }
  get audio() { return this.app.audio; }
  get profile() { return this.app.profile; }

  show(name, arg) {
    this.cur = name; this.renderLobby = null; this.keyHandler = null;
    clear(this.root);
    this.root.classList.remove("hidden");
    this[`scr_${name}`](arg);
  }
  hide() { clear(this.root); this.cur = null; this.keyHandler = null; }
  onKey(code) { return this.keyHandler?.(code) || false; }

  // ---- shared pieces
  btn(label, fn, cls = "btn", more = {}) { return h("button", { class: cls, ...more, on: { click: () => { this.audio.ui("confirm"); fn(); } } }, label); }
  backBtn(label, fn) { return h("button", { class: "back", on: { click: () => { this.audio.ui("back"); fn(); } } }, icon("left"), ` ${label}`); }
  back(label = "Main Menu", to = "main") { return this.backBtn(label, () => this.show(to)); }
  escTo(to) { this.keyHandler = (code) => { if (code !== "Escape") return false; if (typeof to === "string") this.show(to); else to(); return true; }; }
  item(ico, title, sub, fn) { return h("button", { class: "mbtn", on: { click: () => { this.audio.ui("confirm"); fn(); } } }, h("span", { class: "ico" }, typeof ico === "string" ? icon(ico) : ico), h("span", null, title, h("small", null, sub))); }
  opt(label, ...body) { return h("div", { class: "opt" }, h("label", null, label), ...body); }
  seg(list, value, fn) { return seg(list, value, fn, { audio: this.audio }); }
  // a list of buttons that also works with the arrow keys
  menuNav(list, esc = null) {
    let i = 0;
    const upd = () => list.forEach((b, k) => b.classList.toggle("sel", k === i));
    upd();
    list.forEach((b, k) => b.addEventListener("mouseenter", () => { i = k; upd(); }));
    this.keyHandler = (code) => {
      const d = { ArrowDown: 1, ArrowRight: 1, KeyS: 1, ArrowUp: -1, ArrowLeft: -1, KeyW: -1 }[code];
      if (d) { i = (i + d + list.length) % list.length; this.audio.ui("move"); upd(); list[i].scrollIntoView({ block: "nearest" }); return true; }
      if (code === "Enter" || code === "Space") { if (!document.activeElement?.closest?.("button, input, select, a")) list[i].click(); return true; }
      if (code === "Escape" && esc) { this.show(esc); return true; }
      return false;
    };
  }
  diffOpts() { const locked = !isUnlocked(this.profile, "legend"); return DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, title: d.desc, disabled: d.id === 3 && locked })); }
  lockable(list) { return list.map((x) => { const ok = isUnlocked(this.profile, x.unlock); return { id: x.id, name: x.name, disabled: !ok, title: ok ? "" : `Unlocks at coach level ${by(UNLOCKS, x.unlock).level}` }; }); }

  // ---------------------------------------------------------------- main menu
  scr_main() {
    const lp = levelProgress(this.profile), C = this.profile.career, next = UNLOCKS.find((u) => u.level > lp.level);
    const L = loadSeason(), pro = loadSeason(true), p = pro && S.proPlayer(pro);
    const line = (x) => `Season ${x.year} · ${S.teamName(x, x.userTeam)} (${S.recordText(S.teamById(x, x.userTeam).rec)})`;
    const crest = (x) => logo(S.teamById(x, x.userTeam), 80);   // a saved season or career shows its club
    // laid out like Football's: the four ways to play, then the smaller choices two to a row
    const list = [
      this.item("puck", "Quick Game", "Pick two teams and drop the puck", () => this.show("quick")),
      this.item(p ? crest(pro) : "star", p ? "Continue Be a Pro" : "Be a Pro", p ? `${fullName(p)} · ${p.pos} #${p.num} · ${line(pro)}` : "Create a player and live his whole career", () => (p ? this.app.openSeason(pro) : this.show("proNew"))),
      this.item("globe", "Online Multiplayer", "Play a friend or a random opponent", () => this.show("online")),
      this.item(L ? crest(L) : "trophy", L ? "Continue Season" : "Season", L ? line(L) : "Run a club: playoffs, trades, the draft and the Carzzy Cup", () => (L ? this.app.openSeason(L) : this.show("seasonNew"))),
      L ? this.item("plus", "New Season", "Start again with a new club (replaces your save)", () => this.show("seasonNew")) : null,
      L ? this.item("trash", "Delete Season", "Erase your saved season for good", () => this.confirmDelete(L)) : null,
      this.item("shield", "Custom Leagues", "Make your own teams, players and captains", () => this.show("leagues")),
      this.item("user", "Coach Profile", "Level, achievements, records and unlocks", () => this.show("profile")),
      this.item("medal", "Leaderboard", "The top 100 single-game scores", () => { location.href = LEADERBOARD_URL; }),
      this.item("gear", "Settings", "Camera, rules, sound and graphics", () => this.show("settings")),
      this.item("target", "Tutorial", "Learn it on the ice, step by step", () => this.show("tutorial")),
      this.item("help", "How to Play", "Controls and tips", () => this.show("help")),
    ].filter(Boolean);
    this.root.appendChild(h("div", { class: "screen dim home" },
      h("div", { class: "logo" }, "CARZZY", h("br"), h("span", null, "HOCKEY")),
      h("div", { class: "tagline" }, "Carzzy Hockey League · Skate. Shoot. Celebrate."),
      h("div", { class: "menu" }, list.slice(0, 4)),
      h("div", { class: "menu more" }, list.slice(4)),
      h("div", { class: "spacer" }),
      h("div", { class: "small muted keyhint" }, "Keyboard, mouse or gamepad · ", h("span", { class: "gold" }, "H"), " for controls in a game"),
      h("div", { class: "touchnote touch-only" }, "Stick on the left, buttons on the right. Turn your phone sideways to see more of the ice."),
      h("div", { class: "panel coachbox" },
        h("div", { class: "lvlrow" }, levelBadge(lp.level), h("div", { class: "grow" }, h("div", { class: "small" }, "Coach level"), this.xpBar(lp)),
          h("div", { class: "center" }, h("div", { class: "muted small" }, "Record"), h("div", { class: "rec" }, `${C.wins}-${C.losses}-${C.otl}`))),
        next ? h("div", { class: "small", style: { marginTop: "8px" } }, "Next unlock: ", h("span", { class: "gold" }, `${next.name} (level ${next.level})`)) : null)));
    this.menuNav(list);
  }
  xpBar(lp = levelProgress(this.profile)) { return h("div", { style: { marginTop: "5px" } }, h("div", { class: "xpbar" }, h("div", { style: { width: `${lp.pct * 100}%` } })), h("div", { class: "small muted", style: { marginTop: "4px" } }, `${lp.xp} / ${lp.need} XP`)); }

  // ---------------------------------------------------------------- quick game
  scr_quick() {
    const st = this.profile.settings, P = this.profile, league = this.app.franchise(), choices = customChoices(P, league);
    const q = this.quick ||= { user: "BOS", opp: "CHI", home: true, difficulty: st.difficulty, min: st.periodMin };
    const ids = [...TEAMS.map((t) => t.id), ...choices.map((c) => c.key)], choice = (k) => choices.find((c) => c.key === k), made = new Map();
    const lg = loadLeagues().find((l) => l.key === q.league), make = (k, id) => { const c = choice(k); return c ? buildCustomTeam(c, id) : lg ? leagueTeam(lg, k) : clubTeam(k, league); };
    const team = (k) => { if (!made.has(k)) made.set(k, make(k)); return made.get(k); };
    const clash = (a, b) => a === b || teamsClash(team(a), team(b));
    if (!ids.includes(q.user)) q.user = "BOS";
    if (!ids.includes(q.opp)) q.opp = "CHI";
    if (clash(q.user, q.opp)) q.opp = ids.find((i) => !clash(q.user, i));
    if (q.difficulty === 3 && !isUnlocked(P, "legend")) q.difficulty = 2;
    const pickers = [];
    const picker = (key, label, side) => {
      const other = () => q[key === "user" ? "opp" : "user"];
      const pick = (id) => { q[key] = id; this.audio.ui("move"); for (const p of pickers) p.draw(); drawCustom(); };
      const cycle = (d) => { let i = ids.indexOf(q[key]); do i = (i + d + ids.length) % ids.length; while (clash(ids[i], other())); pick(ids[i]); };
      const box = teamPicker({ side, ids, team, blocked: (id) => clash(id, other()), pick, cycle, stats: cardStats });
      box.cycle = cycle;
      box.draw = () => box.set(q[key], team(q[key]), { label, tag: choice(q[key])?.source });
      box.draw();
      pickers.push(box);
      return box;
    };
    const custom = h("div", { class: "row", style: { marginTop: "12px", alignItems: "center", flexWrap: "wrap", maxWidth: "760px" } });
    const saved = () => (P.customTeams ||= []);
    const edit = (entry) => this.show("teamEdit", {
      title: entry ? "Edit your custom team" : "Create a custom team", team: entry ? { ...NEW_LOOK, ...entry.identity } : NEW_LOOK, shownOn: SHOWN_ON, original: null,
      others: [...leagueLooks(), ...saved().filter((c) => c !== entry).map((c) => c.identity)],
      inUse: this.app.logoInUse, save: (v) => { if (entry) entry.identity = v; else { const k = newSavedKey(); saved().push({ key: k, identity: v }); q.user = CUSTOM_PREFIX + k; } saveProfile(P); },
      reset: () => {}, back: () => this.show("quick"),
    });
    const drawCustom = () => {
      const c = choice(q.user), e = c?.saved && saved().find((x) => x.key === c.saved), full = saved().length >= MAX_SAVED_TEAMS;
      mount(custom,
        this.btn([icon("plus"), " Create custom team"], () => edit(null), "btn", { disabled: full, title: full ? `You can keep up to ${MAX_SAVED_TEAMS} custom teams.` : null }),
        e ? this.btn([icon("gear"), ` Edit ${e.identity.name}`], () => edit(e)) : null,
        e ? this.btn([icon("trash"), " Delete"], async () => {
          if (!(await confirmModal(`Delete the ${e.identity.city} ${e.identity.name}?`, "This custom team will be gone for good.", { ok: "Delete team", danger: true }))) return;
          P.customTeams = saved().filter((x) => x !== e); saveProfile(P); this.app.dropLogos(e.identity);
          q.user = "BOS"; this.show("quick");
        }, "btn danger") : null,
        h("span", { class: "small muted" }, c?.season ? "Your season team plays with its season roster. Edit it from your season." : choices.length ? "Custom teams come after the league's clubs above. You can use them online too." : "Make your own team with its own name, colors and logo."));
    };
    const me = picker("user", "Your team", "l"), them = picker("opp", "Opponent", "r");
    drawCustom();
    const desc = h("div", { class: "small muted" }, DIFFICULTIES[q.difficulty].desc);
    const go = () => {
      const a = make(q.user, "CUS"), b = make(q.opp, "CU2");
      this.app.startMatch({ mode: "quick", home: q.home ? a : b, away: q.home ? b : a, side: q.home ? 0 : 1, difficulty: q.difficulty, periodMin: q.min, league: lg?.key, text: lg?.name });
    };
    this.root.appendChild(h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back(), h("h1", null, "Quick Game")),
      this.leaguePick(lg?.key || "", (k) => { q.league = k; this.show("quick"); }),
      h("div", { class: "tp-duel" }, me, h("div", { class: "tp-vs" }, "VS"), them),
      custom,
      h("div", { class: "panel", style: { marginTop: "18px" } },
        this.opt("Rink", this.seg([{ id: true, name: "Home" }, { id: false, name: "Away" }], q.home, (v) => { q.home = v; })),
        this.opt("Difficulty", this.seg(this.diffOpts(), q.difficulty, (v) => { q.difficulty = v; desc.textContent = DIFFICULTIES[v].desc; })), this.opt("", desc),
        this.opt("Period length", this.seg(PERIODS, q.min, (v) => { q.min = v; })),
        h("div", { class: "small muted" }, "Tied after three periods: 5 minutes of 3-on-3 overtime, then a shootout.")),
      h("div", { class: "row", style: { marginTop: "18px" } }, this.btn(["Drop the puck ", icon("play")], go, "btn primary big"), h("span", { class: "muted small keyhint" }, "Enter to start · left and right arrow keys change your team"))));
    this.keyHandler = (code) => {
      if (code === "Enter") go(); else if (code === "ArrowLeft") me.cycle(-1); else if (code === "ArrowRight") me.cycle(1); else if (code === "Escape") this.show("main"); else return false;
      return true;
    };
  }
  // Football's team editor.
  scr_teamEdit(opts) { teamEditScreen(this, opts); }

  // ---------------------------------------------------------------- online
  scr_online() {
    const status = h("div", { class: "small muted", role: "status", style: { minHeight: "1.4em", marginTop: "12px" } });
    const code = h("input", { type: "text", class: "codein", maxlength: "5", placeholder: "CODE", "aria-label": "Game code", autocomplete: "off", spellcheck: "false" });
    let busy = false;
    const run = async (how, label) => {
      const c = cleanCode(code.value);
      if (busy) return;
      if (how === "join" && c.length !== 5) { status.textContent = "Enter the 5-character code your friend sees."; return; }
      busy = true; status.textContent = label;
      for (const b of all) b.disabled = true;
      const r = await this.app.goOnline(how, c);
      busy = false;
      if (this.cur !== "online") return;
      for (const b of all) b.disabled = false;
      status.textContent = r === "none" ? "No open game with that code. Check it and try again." : r === "error" ? "Couldn't connect. Check your connection and try again." : "";
    };
    const list = [this.item("dice", "Find an Opponent", "Play whoever else is looking for a game", () => run("find", "Looking for an opponent...")), this.item("ticket", "Create a Private Game", "Get a code to send to a friend", () => run("create", "Creating your game..."))];
    const join = this.btn("Join", () => run("join", "Joining..."), "btn primary"), all = [...list, join];
    code.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); join.click(); } });
    this.root.appendChild(h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back(), h("h1", null, "Online Multiplayer")),
      h("div", { class: "menu cards" }, list),
      h("div", { class: "panel", style: { marginTop: "14px", width: "340px", maxWidth: "100%", boxSizing: "border-box" } }, h("div", { class: "muted small", style: { marginBottom: "8px" } }, "Join a friend's game"), h("div", { class: "row", style: { alignItems: "center" } }, code, join)),
      status,
      h("div", { class: "small muted", style: { marginTop: "18px", maxWidth: "520px" } }, "Each of you picks a team and plays it live. The host plays at home, and the host's controls are slowed to match the connection so neither player reacts faster. Online games count toward your coach record and XP.")));
    this.menuNav(list, "main");
  }

  scr_onlineLobby() {
    const app = this.app, room = app.room;
    if (!room) { this.show("online"); return; }
    const P = this.profile, choices = customChoices(P, app.franchise()), career = app.league?.pro ? app.league : loadSeason(true), pro = career && S.proPlayer(career);
    const ids = [...TEAMS.map((t) => t.id), ...choices.map((c) => c.key)], choice = (k) => choices.find((c) => c.key === k), made = new Map();
    const pickOf = (k) => { const c = choice(k); return c ? onlineIdentity(c.identity) : k; };
    const teamOf = (pick) => {
      const k = JSON.stringify(pick);
      if (!made.has(k)) {
        const ident = typeof pick === "string" ? null : checkIdentity(pick), d = !ident && by(TEAMS, pick), url = ident && uploadedLogoOf(ident);
        made.set(k, d ? makeTeam(d) : ident ? buildCustomTeam({ identity: ident }) : null);
        if (url) loadLogoImage(url).then((ok) => { if (ok) render(); });
      }
      return made.get(k);
    };
    const clashes = (k) => teamsClash(lookOfPick(pickOf(k)), lookOfPick(room.opponentPick));
    const choose = (k) => { room.myKey = k; if (this.quick) this.quick.user = k; room.setPick(pickOf(k), onlineLooks(k, app.franchise(), P.settings.onlinePro === false ? null : pro)); };
    if (!room.myPick || !ids.includes(room.myKey)) { let k = this.quick?.user || "BOS"; if (!ids.includes(k)) k = "BOS"; choose(clashes(k) ? ids.find((i) => !clashes(i)) : k); }
    const leave = () => { app.leaveOnline(); this.show("online"); };
    const cycle = (d) => { let i = ids.indexOf(room.myKey); do i = (i + d + ids.length) % ids.length; while (clashes(ids[i])); pick(ids[i]); };
    const pick = (k) => { room.picked = true; this.audio.ui("move"); choose(k); unready(); render(); };
    const unready = () => { if (room.myReady) room.setReady(false); };
    const who = (name, photo) => {
      const box = h("span", { class: "avatar2", "aria-hidden": "true" }, (name || "?").charAt(0));
      if (photo) { const img = h("img", { src: photo, alt: "", referrerpolicy: "no-referrer" }); img.addEventListener("load", () => mount(box, img)); }
      return h("div", { class: "whois" }, box, name);
    };
    // kept between redraws, so a card only moves when its team changes
    const mine = teamPicker({ side: "l", ids, team: (k) => teamOf(pickOf(k)), blocked: clashes, pick, cycle, stats: cardStats }), theirs = teamPicker({ side: "r", stats: cardStats });
    const box = h("div");
    const render = () => {
      if (this.cur !== "onlineLobby" || app.room !== room) return;
      if (!room.opponentUid) {
        mount(box, h("div", { class: "panel center", style: { maxWidth: "560px" } }, room.code ? [h("div", { class: "muted small" }, "Game code"), h("div", { class: "bigcode" }, room.code), h("div", { class: "small muted" }, "Send this code to a friend. They pick Online Multiplayer, then Join."),
          this.btn([icon("share"), " Share"], () => shareCodeModal(room.code, { name: "Carzzy Hockey", path: "/games/sports/hockey/" }), "btn primary", { style: { marginTop: "12px" } })] : h("div", null, "Looking for an opponent..."),
        h("div", { class: "small muted", style: { marginTop: "10px" } }, "Waiting for another player to join.")));
        return;
      }
      // the host's team only arrives after we've joined: if we start on the same one, move to another
      if (!room.isHost && !room.picked && clashes(room.myKey)) { room.picked = true; choose(ids.find((i) => !clashes(i))); }
      const dup = clashes(room.myKey), opp = room.opponentPick;
      mine.set(room.myKey, teamOf(pickOf(room.myKey)), { label: room.isHost ? "You · Home" : "You · Away", tag: choice(room.myKey) ? "Custom" : null, who: who(room.name, room.myPhoto) });
      theirs.set(JSON.stringify(opp), opp ? teamOf(opp) : null, { label: room.isHost ? "Opponent · Away" : "Opponent · Home", tag: opp && typeof opp !== "string" ? "Custom" : null, who: who(room.opponentName, room.opponentPhoto) });
      mount(box,
        h("div", { class: "tp-duel" }, mine, h("div", { class: "tp-vs" }, "VS"), theirs),
        h("div", { class: "panel lobby-opts" },
          pro ? this.opt("Your pro", this.seg([{ id: true, name: "Playing" }, { id: false, name: "Not playing" }], P.settings.onlinePro !== false, (v) => { P.settings.onlinePro = v; saveProfile(P); choose(room.myKey); unready(); }), h("span", null, `#${pro.num} ${fullName(pro)} · ${pro.pos}`)) : null,
          pro ? h("div", { class: "small muted" }, "Your Be a Pro player joins whichever team you pick. Ratings stay the same for both sides.") : null,
          this.opt("Period length", room.isHost ? this.seg(PERIODS, room.qtrMin, (v) => { room.setQtr(v); unready(); }) : h("b", null, `${room.qtrMin} min`)),
          h("div", { class: "small muted" }, room.isHost ? "You're the host: you set the period length." : "The host sets the period length.")),
        h("div", { class: "row", style: { marginTop: "18px", alignItems: "center" } },
          this.btn(room.myReady ? "Not ready" : ["Ready ", icon("play")], () => room.setReady(!room.myReady), "btn primary big", { disabled: dup }),
          h("span", { class: "muted small", role: "status" }, dup ? "You can't both play the same team. Pick another one." : room.myReady && room.opponentReady ? "Dropping the puck..." : room.myReady ? `Waiting for ${room.opponentName} to get ready...` : room.opponentReady ? `${room.opponentName} is ready.` : "Pick your team, then press Ready.")),
        h("div", { class: "small muted", style: { marginTop: "10px" } }, choices.length ? "Your custom teams come after the league's clubs. " : "", "Online teams have standard rosters. Players you made or changed in your season come along with their names, numbers and looks, but not their ratings."),
        h("div", { class: "small muted", style: { marginTop: "10px" } }, room.linkKind === "direct" ? "Connected directly to your opponent." : "Connected through the Carzzy Apps server."));
    };
    this.renderLobby = render;
    this.root.appendChild(h("div", { class: "screen full" }, h("div", { class: "topbar" }, this.backBtn("Leave", leave), h("h1", null, "Online Game")), box));
    render();
    this.keyHandler = (code) => {
      if (code === "Escape") leave(); else if (!room.opponentUid) return false; else if (code === "ArrowLeft") cycle(-1); else if (code === "ArrowRight") cycle(1);
      else if (code === "Enter") { if (room.myReady || !clashes(room.myKey)) room.setReady(!room.myReady); } else return false;
      return true;
    };
  }

  // ---------------------------------------------------------------- box score (intermissions, pause menu, after the game)
  boxScore(M) {
    const T = M.teams, n = M.byPeriod[0].length, pct = (a, b) => (b ? `${Math.round(a / b * 100)}%` : "–"), A = M.tstats, pos = A[0].posT + A[1].posT;
    const periods = Array.from({ length: n }, (_, i) => (i < 3 ? String(i + 1) : i === 3 ? "OT" : `${i - 2}OT`));
    const saves = (s) => Math.max(0, A[1 - s].shots - (M.score[1 - s] - (M.viaSO && M.winner === 1 - s ? 1 : 0)));
    const rows = [["Shots", (s) => A[s].shots], ["Saves", saves], ["Hits", (s) => A[s].hits], ["Blocked shots", (s) => A[s].blocks], ["Takeaways", (s) => A[s].takeaways], ["Face-offs won", (s) => A[s].fow], ["Passing", (s) => pct(A[s].passOk, A[s].passes)],
      ["Power play", (s) => `${A[s].pp}/${A[s].ppo}`], ["Penalty minutes", (s) => A[s].pim], ["Possession", (s) => pct(A[s].posT, pos)]];
    return h("div", null,
      h("table", { class: "tbl", style: { maxWidth: "440px", margin: "0 auto 12px" } },
        h("thead", null, h("tr", null, h("th", null, ""), periods.map((p) => h("th", { class: "num" }, p)), M.viaSO ? h("th", { class: "num" }, "SO") : null, h("th", { class: "num" }, "T"))),
        h("tbody", null, [1, 0].map((s) => h("tr", null, h("td", null, T[s].abbr), M.byPeriod[s].map((v) => h("td", { class: "num" }, v)), M.viaSO ? h("td", { class: "num" }, M.winner === s ? 1 : 0) : null, h("td", { class: "num" }, h("b", null, M.score[s])))))),
      h("div", { class: "grid2" },
        h("table", { class: "tbl statcmp" }, h("thead", null, h("tr", null, h("th", null, T[1].abbr), h("th", { class: "center" }, "Team stats"), h("th", { class: "num" }, T[0].abbr))),
          h("tbody", null, rows.map(([name, f]) => h("tr", null, h("td", null, f(1)), h("td", { class: "center muted" }, name), h("td", { class: "num" }, f(0)))))),
        h("div", null, h("h3", null, "Goals"), M.goals.length ? h("div", { class: "goallist" }, M.goals.map((g) => this.goalLine(M, g))) : h("div", { class: "small muted" }, "No goals yet."))));
  }
  goalLine(M, g) {
    const T = M.teams[g.side], name = (id) => { const p = T.roster.find((x) => x.id === id); return p ? shortName(p) : "Player"; };
    const tag = g.en ? "EN" : g.sh ? "SH" : g.pp ? "PP" : "";
    return h("div", { style: { borderLeft: `4px solid ${T.primary}` } }, h("b", null, `${T.abbr} ${name(g.id)}`), g.n > 1 ? ` (${g.n})` : "", tag ? h("span", { class: "tag", style: { marginLeft: "6px" } }, tag) : null,
      h("div", { class: "small muted" }, `${g.period <= 3 ? `P${g.period}` : "OT"} ${fmtClock(g.clock)} left · ${g.as.length ? "from " + g.as.map(name).join(", ") : "unassisted"}`));
  }

  // ---------------------------------------------------------------- after a game
  scr_post({ M, side, won, rewards: R, mode, sub, goals, points }) {
    const T = M.teams, team = (s) => h("div", { class: `t${M.winner === s ? "" : " lost"}` }, logo(T[s], 192), h("b", null, `${T[s].city} ${T[s].name}`), h("div", { class: "s", style: { color: M.winner === s ? "#ffd23f" : "" } }, M.score[s]));
    const star = (x, i) => { const s = x.line; return h("div", { class: "star3" }, h("span", { class: "gold" }, Array.from({ length: i + 1 }, () => icon("star"))), h("div", null, h("b", null, x.name), ` (${T[x.side].abbr})`, h("div", { class: "small muted" }, s.sa ? `${s.sv} saves on ${s.sa} shots` : `${s.g} G, ${s.a} A, ${s.sog} shots, ${s.hit} hits`))); };
    const me = M.cfg.pro && T[side].roster.find((p) => p.id === M.cfg.pro.id), ms = me && (M.stats[me.id] || null);
    const app = this.app, buttons = mode === "season" ? [this.btn(["Continue ", icon("play")], () => this.show("hub"), "btn primary big")]
      : mode === "online" ? [app.room ? this.btn("Play again", () => app.backToLobby(), "btn primary big") : null, this.btn("Main menu", () => { app.leaveOnline(); app.startAttract(); this.show("main"); })]
      : [this.btn("Rematch", () => app.rematch(), "btn primary big"), this.btn("New quick game", () => { app.startAttract(); this.show("quick"); }), this.btn("Main menu", () => { app.startAttract(); this.show("main"); })];
    const lp = levelProgress(this.profile);
    this.root.appendChild(h("div", { class: "screen full post" },
      h("div", { class: "center" }, h("h1", { class: won ? "gold" : "red" }, won ? "Victory" : M.isOT || M.so ? "Overtime loss" : "Defeat"), h("div", { class: "muted" }, sub)),
      h("div", { class: "finalscore", style: duelColors(T[1], T[0]) }, team(1), h("div", { class: "vs" }, M.viaSO ? "Final/SO" : M.isOT ? "Final/OT" : "Final"), team(0)),
      h("div", { class: "row", style: { justifyContent: "center", margin: "12px 0" } }, buttons),
      h("div", { class: "grid2" },
        h("div", { class: "col" },
          me ? h("div", { class: "panel" }, h("h3", null, `Your pro: #${me.num} ${fullName(me)}`), h("div", null, ms ? `${ms.g} G · ${ms.a} A · ${ms.sog} shots · ${ms.hit} hits · ${ms.pm > 0 ? "+" : ""}${ms.pm} · ${fmtClock(ms.toi)} on the ice` : "He didn't play."), goals?.map((g) => h("div", { class: "pp-goal" + (g.done ? " done" : "") }, h("i", null, g.done ? icon("check") : null), g.text))) : null,
          h("div", { class: "panel" }, h("h3", null, "Three stars"), M.threeStars().map(star)), h("div", { class: "panel" }, this.boxScore(M))),
        h("div", { class: "col" }, points ? this.pointsPanel(points) : null, h("div", { class: "panel" }, h("h3", null, "Coach XP"),
          R.items.map((i) => h("div", { class: "xpline" }, h("span", null, i.label), h("b", { class: "gold" }, `${i.xp >= 0 ? "+" : ""}${i.xp}`))),
          h("div", { class: "xpline total" }, h("b", null, "Total"), h("b", { class: "gold" }, `+${R.xp} XP`)),
          h("div", { class: "small muted", style: { marginTop: "10px" } }, `Coach level ${lp.level}`), this.xpBar(lp),
          R.levelUps.length ? h("div", { class: "levelup" }, `Level up! Now coach level ${R.levelUps.at(-1)}`) : null,
          R.unlocked.map((u) => h("div", { class: "small gold" }, icon("unlock"), ` Unlocked: ${u.name}`)),
          R.achievements.map((a) => this.achievement(a, true)))))));
    this.keyHandler = (code) => { if (code !== "Enter") return false; buttons.find(Boolean).click(); return true; };
  }
  // Hockey points: what this game earned; the best one counts on the leaderboard (see engine/points.js).
  pointsPanel(p) {
    const signed = (n) => `${n < 0 ? "-" : "+"}${Math.abs(n).toLocaleString("en-US")}`;
    const line = (label, value, cls = "gold") => h("div", { class: "xpline" }, h("span", null, label), h("b", { class: cls }, value));
    const status = h("div", { class: "small muted", role: "status", style: { marginTop: "10px" } }, "Sending to the leaderboard...");
    p.saved.then((r) => {
      status.textContent = r.status === "saved" ? (p.total > 0 && p.total >= r.best ? "This is your best game, and your score on the leaderboard." : `Your best game: ${r.best.toLocaleString("en-US")} points.`)
        : r.status === "signed-out" ? "Sign in to get on the leaderboard."
        : "Couldn't send this game to the leaderboard.";
    });
    return h("div", { class: "panel" }, h("h3", null, "Hockey points"),
      line("Your goals", signed(p.score)), line("Goal differential", signed(p.diff), p.diff < 0 ? "red" : "gold"), line(`${p.difficulty} difficulty`, `x${p.mult}`),
      h("div", { class: "xpline total" }, h("b", null, "Total"), h("b", { class: "gold" }, signed(p.total))), status);
  }
  achievement(a, got) { return h("div", { class: "ach" + (got ? "" : " locked"), style: { marginTop: "6px" } }, h("span", { class: "i" }, icon(got ? a.icon : "lock")), h("div", null, h("b", null, a.name), h("div", { class: "small muted" }, `${a.desc} · ${a.xp} XP`))); }

  // ---------------------------------------------------------------- profile
  scr_profile() {
    const P = this.profile, C = P.career, R = P.records, won = Object.keys(P.achievements).length;
    const stat = (n, v) => h("div", { class: "xpline" }, h("span", null, n), h("b", null, v));
    const rec = (n, r, f = (x) => x.v) => stat(n, r ? `${f(r)} vs ${r.vs}` : "–");
    this.root.appendChild(h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back(), h("h1", null, "Coach Profile")),
      h("div", { class: "grid3" },
        h("div", { class: "panel" }, h("h3", null, "Coach"), h("div", { class: "lvlrow", style: { marginBottom: "10px" } }, levelBadge(P.level), h("div", { class: "grow" }, this.xpBar())),
          stat("Record", `${C.wins}-${C.losses}-${C.otl}`), stat("Win rate", C.games ? `${Math.round(C.wins / C.games * 100)}%` : "–"), stat("Goals for and against", `${C.gf} – ${C.ga}`), stat("Carzzy Cups", C.titles), stat("Seasons finished", C.seasons), stat("Shutouts", C.shutouts), stat("Hat tricks", C.hats), stat("Hits", C.hits), stat("Online", `${C.onlineWins} wins in ${C.onlineGames}`)),
        h("div", { class: "panel" }, h("h3", null, "Records"), rec("Most goals", R.mostGoals), rec("Biggest win", R.biggestWin, (r) => r.score), rec("Most shots", R.mostShots), rec("Most saves", R.mostSaves), rec("Hardest goal", R.hardestGoal, (r) => `${r.v} mph`), rec("Most points", R.playerPoints, (r) => `${r.who}, ${r.v}`),
          h("h3", { style: { marginTop: "14px" } }, "Recent games"), P.recent.length ? P.recent.map((g) => h("div", { class: "xpline" }, h("span", null, h("b", { class: g.res === "W" ? "gold" : "red" }, g.res), ` ${g.us}-${g.them} vs ${g.vs}`), h("span", { class: "small muted" }, by([["quick", "Quick"], ["season", "Season"], ["pro", "Be a Pro"], ["online", "Online"]].map(([id, n]) => ({ id, n })), g.mode)?.n || ""))) : h("div", { class: "small muted" }, "Play a game to start your history.")),
        h("div", { class: "panel" }, h("h3", null, "Unlocks"), UNLOCKS.map((u) => h("div", { class: "xpline" }, h("span", { class: P.level >= u.level ? "gold" : "muted" }, icon(P.level >= u.level ? "unlock" : "lock"), ` ${u.name}`), h("b", null, `Lv ${u.level}`))))),
      h("div", { class: "panel", style: { marginTop: "14px" } }, h("h3", null, `Achievements ${won}/${ACHIEVEMENTS.length}`), h("div", { class: "grid3" }, ACHIEVEMENTS.map((a) => this.achievement(a, P.achievements[a.id]))))));
    this.escTo("main");
  }

  // ---------------------------------------------------------------- settings
  settingsPanel() {
    const P = this.profile, st = P.settings, save = () => { saveProfile(P); this.app.applySettings(); };
    const range = (k) => h("input", { type: "range", min: 0, max: 1, step: 0.05, value: st[k], "aria-label": { music: "Organ", commentaryVol: "Commentator volume" }[k] || "Volume", on: { input: (e) => { st[k] = parseFloat(e.target.value); save(); } } });
    const pick = (k, list) => this.seg(list, st[k], (v) => { st[k] = v; save(); }), yes = (k) => pick(k, onOff);
    const part = (t, ...body) => h("div", { class: "panel" }, h("h3", null, t), ...body), note = (t) => h("div", { class: "small muted", style: { margin: "2px 0 6px" } }, t);
    return h("div", { class: "settings two" }, h("div", null,
      part("Sound", this.opt("Volume", range("volume")), this.opt("Organ", range("music")), this.opt("Goal horn", pick("horn", this.lockable(HORNS))),
      this.opt("Commentators", pick("commentary", [{ id: "voice", name: "Voices and captions" }, { id: "text", name: "Captions only" }, { id: "off", name: "Off" }])), this.opt("Commentator volume", range("commentaryVol"))),
      part("Camera", this.opt("View", pick("camera", CAMERAS)), this.opt("Goal replays with slow motion", yes("replays")), this.opt("Opening scene before games", yes("opening")), this.opt("Screen shake", yes("shake"))),
      part("Controls", this.opt("Steer with the mouse", yes("mouseSteer")), note("He skates to where you point; hold Shift to sprint. Pressing W, A, S, D or an arrow key switches to the keyboard, and moving the mouse switches back."))), h("div", null,
      part("Game", this.opt("Default difficulty", pick("difficulty", this.diffOpts())), this.opt("Default period", pick("periodMin", PERIODS)), this.opt("Automatic line changes", yes("autoChange")), this.opt("Start games as the goalie", yes("playGoalie")), this.opt("Play the goalie in shootouts", yes("shootoutGoalie")), this.opt("Control hints", yes("hints")), this.opt("Minimap", yes("minimap")),
      this.opt("Default goal celebration", h("select", { "aria-label": "Default goal celebration", on: { change: (e) => { st.celebration = e.target.value; this.audio.ui("click"); save(); } } }, [{ id: "random", name: "Random" }, ...CELLIES].map((c) => h("option", { value: c.id, selected: c.id === st.celebration }, c.name)))),
      note("What your players do after a goal, online too. You can pick a different one right after you score. In Be a Pro, it's only for your own player.")),
      part("Graphics", this.opt("Quality", pick("quality", [{ id: "low", name: "Low" }, { id: "medium", name: "Medium" }, { id: "high", name: "High" }])), this.opt("Shadows", yes("shadows")), this.opt("Rink", pick("iceStyle", this.lockable(ICE_STYLES))), this.opt("Puck", pick("puckFx", this.lockable(PUCK_FX))), note("The rink and shadows change from the next game.")), part("Rules", this.opt("Penalties", yes("penalties")), this.opt("Offside", yes("offside")), this.opt("Icing", yes("icing")), note("Rules apply from your next quick game or season. Online games always use all of them."))));
  }
  scr_settings() {
    this.root.appendChild(h("div", { class: "screen full" }, h("div", { class: "topbar" }, this.back(), h("h1", null, "Settings")), this.settingsPanel(),
      h("div", { class: "row", style: { marginTop: "16px" } }, this.btn("Reset profile and saves", async () => {
        if (!(await confirmModal("Reset everything?", "This erases your coach profile, season, Be a Pro career, and custom teams and leagues. It can't be undone.", { ok: "Reset", danger: true }))) return;
        const had = [loadSeason(), loadSeason(true)].flatMap((L) => L?.teams || []).concat((this.profile.customTeams || []).map((c) => c.identity), loadLeagues().flatMap((l) => Object.values(l.teams).map((e) => e.identity)));
        this.app.profile = resetProfile(); saveProfile(this.app.profile);
        this.app.league = null; this.quick = null; this.seasonCfg = null; this.app.applySettings();
        this.app.dropLogos(...had);
        toast("Profile reset.", "bad"); this.show("main");
      }, "btn danger"))));
    this.escTo("main");
  }

  // ---------------------------------------------------------------- tutorial and help
  scr_tutorial({ first = false } = {}) { // first: opened by itself for a new player
    const done = this.profile.tutorial || {};
    const list = LESSONS.map((L, i) => h("button", { class: "mbtn", on: { click: () => { this.audio.ui("confirm"); this.app.startTutorial(L.id); } } },
      h("span", { class: "ico" }, done[L.id] ? h("span", { class: "gold" }, icon("check")) : h("span", { class: "tut-num" }, i + 1)), h("span", null, L.title, h("small", null, `${L.sub}${done[L.id] ? " · Done" : ""}`))));
    this.root.appendChild(h("div", { class: "screen full" }, h("div", { class: "topbar" }, this.back(first ? "Skip to main menu" : "Main Menu"), h("h1", null, first ? "New here? Learn to play" : "Tutorial")),
      h("div", { class: "small muted", style: { maxWidth: "560px", marginBottom: "16px", lineHeight: 1.6 } }, "Each lesson puts you on the ice and tells you exactly what to press, one step at a time. On a computer, use both hands: the mouse steers, shoots and passes, while the keys sprint (Shift), check (F) and deke (Q and E). Follow the yellow light. Nobody gets in your way while you practice; the last lesson is a game against a full team."), h("div", { class: "menu cards" }, list)));
    this.menuNav(list, "main");
  }
  helpContent() {
    const K = (...keys) => keys.map((k) => (["up", "down", "left", "right"].includes(k) ? h("kbd", { "aria-label": `${k} arrow` }, icon(k)) : h("kbd", null, k)));
    const table = (title, rows) => [h("h3", { style: { marginTop: "12px" } }, title), h("table", null, h("tbody", null, rows.map(([keys, text]) => h("tr", null, h("td", null, keys), h("td", null, text)))))];
    const touch = h("div", { class: "help touch-only" }, table("Touch controls", [
      [K("Stick"), "Put your left thumb on the left half of the ice and slide to skate. Push all the way out to sprint"], [K("Shoot"), "Tap for a wrist shot, double-tap for a slap shot. Hold and steer to pick a corner, then let go"], [K("Pass"), "To the teammate you're steering at. Hold it and let go for a fast pass; slide your thumb off the button to cancel"], [K("Saucer"), "A pass that flies over sticks and lands by your teammate. Hold it and let go for a fast one"], [K("One-timer"), "While a pass is on its way: shoot it first touch"],
      [K("Deke"), "Pull the puck to the side you're steering, away from a defender"], [K("Poke"), "Knock the puck away. Facing him is safe; from behind you'll often trip him"], [K("Check"), "Hit the puck carrier"], [K("Block"), "Drop to block a shot"], [K("Change"), "Send on a fresh line"], [K("Goalie"), "Play in net yourself: slide to stay in front of the puck, hold Down for low shots, steer and tap Dive to reach a corner, Cover to freeze the puck. You can also skate out or behind the net to a loose puck, then pass or clear it. Skaters takes you back out"], [K("Draw"), "Face-off: tap right when the puck drops"]]));
    return h("div", null, touch, h("div", { class: "help keyhelp" }, table("Mouse and keyboard together (the easiest way)", [
      [K("POINT"), "He skates to where you point"], [K("SHIFT"), "Hold to sprint. It uses up energy"], [K("LEFT CLICK"), "With the puck: shoot. Click for a wrist shot, double-click for a slap shot, and point at the part of the net you want. Without it: poke check. On a face-off: win the draw"],
      [K("RIGHT CLICK"), "With the puck: pass to the teammate you're pointing at. Hold it and let go for a fast pass (ALT cancels). Without it: switch to another player"], [K("CTRL + RIGHT CLICK"), "Saucer pass: it flies over sticks and lands by your teammate. Hold it and let go for a fast one"], [K("Q", "E"), "With your other hand: deke left or right"], [K("F"), "Body check (the wheel button works too)"]])),
    h("div", { class: "help grid2 keyhelp" },
      h("div", null, table("With the puck", [
        [K("W", "A", "S", "D"), "Skate (arrow keys work too)"], [K("SHIFT"), "Sprint. It uses up energy"], [K("SPACE"), "Shoot. Tap for a wrist shot, double-tap for a slap shot. While holding, left and right pick a corner, up is high, down is low"],
        [K("RIGHT CLICK"), "Pass to the teammate in the ring (R works too). Hold it and let go for a fast pass, which is harder to pick off but also harder to catch. ALT cancels it"], [K("CTRL + RIGHT CLICK"), "Saucer pass over sticks (T works too). Hold it and let go for a fast one"], [K("Q", "E"), "Deke left or right: pull the puck across with your stick, which can fool the defender in front of you"], [K("F"), "Dump the puck deep into their end"]]),
      table("While a pass is on its way", [[K("SPACE"), "One-timer: the closer to the puck's arrival, the better the shot"]]),
      table("Face-offs", [[K("SPACE"), "As soon as the referee drops the puck. The faster you are, the better your chances; pressing early hurts them. Hold a direction to choose where it goes"]])),
      h("div", null, table("Without the puck", [
        [K("SPACE"), "Poke check"], [K("F"), "Body check. Only the puck carrier: hitting anyone else can cost you a penalty"], [K("Q", "E"), "Drop to block a shot"], [K("RIGHT CLICK"), "Switch to another player, or R (in Be a Pro: call for a pass)"], [K("C"), "Change lines now. Tired lines also change by themselves unless you turn that off in Settings"], [K("G"), "Pull the goalie, or send him back"]]),
      table("Playing in net", [[K("X"), "Take over your goalie, or go back to the skaters"], [K("POINT"), "Move (W, A, S, D work too). Stay between the puck and the net"], [K("SHIFT"), "Hold for the butterfly: it stops low shots, but leaves the top corners open"], [K("Q", "E"), "Dive left or right"], [K("SPACE"), "Poke check (left click works too)"], [K("F"), "Cover a loose puck near you, or hold on for a face-off"], [K("RIGHT CLICK"), "Pass the puck out"], ["Leaving the net", "Skate out to a loose puck, or behind the net to stop a dump-in, and you pick it up on your stick. Then pass it, or press F to clear it. Behind the goal line you can only play it inside the red lines, and while you're out, your net is empty"]]),
      table("Other keys", [[K("V"), "Change the camera"], [K("Y"), "Watch the last play again"], [K("M"), "Minimap"], [K("U"), "Full screen"], [K("P"), "Pause (or ESC)"]]),
      h("div", { class: "small muted", style: { marginTop: "6px" } }, "Gamepad: left stick to skate, X or RT shoots (twice fast for a slap shot), A passes (hold for a fast pass, B cancels it), Y is a saucer pass (hold for a fast one), B checks, LB and RB deke left and right, LT sprints, View changes lines, pressing the right stick puts you in net (LB and RB dive, LT is the butterfly, B covers the puck), up on the D-pad pulls the goalie, Menu pauses."))),
    h("div", { class: "help" }, table("Star skills", Object.values(STARS).map((s) => [h("span", { class: "gold" }, icon(s.icon), ` ${s.name}`), s.desc])), table("Rules", [
      ["Offside", "Your team can't be over their blue line before the puck. If it happens, everyone back out"], ["Icing", "Don't shoot the puck from your half past their goal line, unless you're short-handed"], ["Out of play", "A puck over the glass or into the netting stops play. Shoot it there from your own end and it's a delay of game penalty: aiming high from back there is the risk"], ["Penalties", "Tripping, late hits and hits from behind cost you a player for 2 minutes. Poking from behind often trips him"], ["Overtime", "5 minutes of 3 on 3, next goal wins, then a shootout. In the playoffs and the Carzzy Cup Final there's no shootout: it's 5 on 5 until someone scores"], ["Trade deadline", "In a season or Be a Pro, trades close about 80% of the way through the regular season. The menus tell you when it's close"]])));
  }
  scr_help() {
    this.root.appendChild(h("div", { class: "screen full" }, h("div", { class: "topbar" }, this.back(), h("h1", null, "How to Play"), this.btn(["Try the tutorial ", icon("right")], () => this.show("tutorial"), "btn primary", { style: { marginLeft: "auto" } })),
      h("div", { class: "panel" }, this.helpContent()),
      h("div", { class: "panel", style: { marginTop: "14px" } }, h("h3", null, "Tips"), h("ul", { class: "small", style: { margin: 0, paddingLeft: "18px", lineHeight: 1.8 } }, ["Move the goalie before you shoot: a pass across the ice into a one-timer beats almost anyone.", "Aim for the side he isn't covering, and shoot low when he's already down.", "Tired players are slow and miss passes. Lines change by themselves, or change them yourself when the puck is deep in their end.", "A stick in the passing lane? Send a saucer pass over it. Lots of open ice? Hold pass for a fast one.", "Stay between the puck and your net, and poke instead of chasing big hits.", "Down a goal late? Pull your goalie for an extra attacker.", "Win games to earn coach XP: level up for new rinks, pucks and Legend difficulty.", "Quick, season and Be a Pro games earn Hockey points: 250 for each goal you score, plus or minus 250 for each goal you win or lose by, times the difficulty (Rookie x0.5, Pro x1, All-Star x1.5, Legend x2). Your best single game is your score on the leaderboard."].map((t) => h("li", null, t))))));
    this.escTo("main");
  }
}
