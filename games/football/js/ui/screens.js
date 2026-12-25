// Menu screens: main menu, quick game setup, season (setup, hub, draft), postgame, profile, settings, help.
import { h, mount, clear, toast, ovrBadge, ovrColor, seg, confirmModal, shareCodeModal } from "./dom.js";
import { TEAMS, DIFFICULTIES, WEATHERS, makeTeam, makePlayer, teamRatings, overall, fullName, shortName, ATTR_NAMES, KEY_ATTRS, POSITIONS, positionsOf, posLabel } from "../engine/data.js";
import { XFACTORS, ABILITIES, xfactorFor, starsOf } from "../engine/xfactors.js";
import { makeLogoDataURL } from "../render/textures.js";
import { SHAPES, EMBLEMS, logoOf, logoImageReady, loadLogoImage } from "../render/logos.js";
import { LESSONS } from "../tutorial.js";
import { uploadLogo, deleteLogos, canUploadLogos, uploadedLogoOf, checkLogoFile, LOGO_UPLOAD_HELP } from "../logo-upload.js";
import { cropLogo } from "./crop.js";
import { validateTeamIdentity, validatePlayerName, tidyName, LIMITS, PLAYER_NAME_MAX } from "../engine/names.js";
import {
  ACHIEVEMENTS, UNLOCKS, FIELD_STYLES, isUnlocked, levelProgress, xpForLevel, resetProfile, saveProfile, DEFAULT_SETTINGS, loadSeason, deleteSeason,
} from "../engine/progress.js";
import * as S from "../engine/season.js";
import { fmtClock } from "../engine/util.js";
import { icon } from "./icons.js";
import { openLookEditor, lookEditorOpen } from "./look-editor.js";
import { lookOf, setLook, heightLabel } from "../engine/looks.js";
import { cleanCode } from "../online.js";
import {
  customChoices, buildCustomTeam, clubTeam, teamsClash, newSavedKey, MAX_SAVED_TEAMS, CUSTOM_PREFIX, onlineIdentity, onlineLooks, lookOfPick, checkIdentity,
} from "../custom-teams.js";

const logoCache = new Map();
export function logo(team, size = 96) {
  const t = team.abbr ? team : { ...team, abbr: team.id };
  const L0 = logoOf(t);
  const k = JSON.stringify([t.id, t.abbr, t.city, t.name, t.primary, t.secondary, t.accent, L0, L0.url ? logoImageReady(L0.url) : 0, size]);
  if (!logoCache.has(k)) logoCache.set(k, makeLogoDataURL(t, size));
  return h("img", { src: logoCache.get(k), width: size, height: size, alt: t.abbr });
}

// Team colors offered in the team editor.
const PALETTE = [
  "#111111", "#3d4249", "#8a9099", "#f2f2f2", "#7a1f2b", "#b5121b", "#e8641e", "#f28c28", "#d4af37", "#fbd14b",
  "#1f5f3a", "#2e8b57", "#6cc04a", "#00838f", "#2fb7c9", "#1d6fb8", "#1b2a4a", "#4b2a7b", "#7a4fd6", "#c2185b",
  "#ff7b5c", "#4e3220", "#a9743c", "#e9d8b4",
];

// The built-in clubs other than `id`, for name and abbreviation clash checks.
const leagueDefaults = (id) => TEAMS.filter((t) => t.id !== id).map((t) => ({ ...t, abbr: t.id }));

const TIMES = [{ id: "day", name: "Day" }, { id: "dusk", name: "Dusk" }, { id: "night", name: "Night" }];
const LEADERBOARD_URL = "/games/Leaderboards/Football/";
const QTRS = [2, 3, 4, 5, 8].map((v) => ({ id: v, name: `${v} min` }));
const STAT_COLS = {
  pass: [["pCmp", "CMP"], ["pAtt", "ATT"], ["pYds", "YDS"], ["pTD", "TD"], ["pInt", "INT"]],
  rush: [["rAtt", "ATT"], ["rYds", "YDS"], ["rTD", "TD"]],
  rec: [["rec", "REC"], ["recYds", "YDS"], ["recTD", "TD"]],
  def: [["tkl", "TKL"], ["sacks", "SCK"], ["ints", "INT"], ["pd", "PD"], ["ff", "FF"]],
  kick: [["fgM", "FGM"], ["fgA", "FGA"], ["xpM", "XPM"], ["punts", "PUNTS"]],
};

export class Screens {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById("screen");
    this.cur = null;
    this.keyHandler = null;
    this.quick = null;
    this.hubTab = "overview";
    this.selPlayer = null;
  }

  get audio() { return this.app.audio; }
  get profile() { return this.app.profile; }

  show(name, arg) {
    this.cur = name;
    this.renderLobby = null;
    this.keyHandler = null;
    clear(this.root);
    this.root.classList.remove("hidden");
    const fn = this[`scr_${name}`];
    if (fn) fn.call(this, arg);
  }

  hide() { clear(this.root); this.cur = null; this.keyHandler = null; }

  onKey(code) {
    if (this.keyHandler) return this.keyHandler(code);
    return false;
  }

  back(label, to = "main", arg) {
    return h("button", { class: "back", on: { click: () => { this.audio.ui("back"); this.show(to, arg); } } }, icon("left"), ` ${label}`);
  }

  // menu with keyboard navigation
  menuNav(buttons) {
    let i = buttons.findIndex((b) => !b.disabled);
    const upd = () => buttons.forEach((b, k) => b.classList.toggle("sel", k === i));
    upd();
    for (const [k, b] of buttons.entries()) b.addEventListener("mouseenter", () => { if (!b.disabled) { i = k; upd(); } });
    this.keyHandler = (code) => {
      const n = buttons.length;
      if (code === "ArrowDown" || code === "KeyS") { do { i = (i + 1) % n; } while (buttons[i].disabled); this.audio.ui("move"); upd(); return true; }
      if (code === "ArrowUp" || code === "KeyW") { do { i = (i + n - 1) % n; } while (buttons[i].disabled); this.audio.ui("move"); upd(); return true; }
      if (code === "Enter" || code === "Space") { buttons[i]?.click(); return true; }
      return false;
    };
  }

  // ---------------------------------------------------------------- main menu
  scr_main() {
    const lp = levelProgress(this.profile);
    const C = this.profile.career;
    const saved = loadSeason();
    const mb = (ico, title, sub, fn, disabled) => h("button", { class: "mbtn", disabled, on: { click: () => { this.audio.ui("confirm"); fn(); } } },
      h("span", { class: "ico" }, icon(ico)), h("span", null, title, h("small", null, sub)));
    const pro = loadSeason(true), proP = pro && S.proPlayer(pro);
    const proSub = proP ? `Year ${pro.year} · ${proP.pos} #${proP.num} ${fullName(proP)} · ${S.teamName(pro, pro.userTeam)} (${S.recordOf(pro, pro.userTeam)})` : "Play a whole career as one player, season after season";
    const seasonSub = saved ? `Continue: Year ${saved.year} · ${S.teamName(saved, saved.userTeam)} (${S.recordOf(saved, saved.userTeam)})` : "Lead a franchise through a season, playoffs and the draft";
    const buttons = [
      mb("ball", "Quick Game", "Pick two teams and play a single game", () => this.show("quick")),
      mb("star", proP ? "Continue Be a Pro" : "Be a Pro", proSub, () => (proP ? this.app.openSeason(pro) : this.show("pro"))),
      mb("globe", "Online Multiplayer", "Play a friend or a random opponent online", () => this.show("online")),
      mb("trophy", saved ? "Continue CFL Season" : "CFL Season", seasonSub, () => (saved ? this.app.openSeason(saved) : this.show("seasonNew"))),
      saved ? mb("plus", "New Season", "Start a new franchise (replaces your save)", () => this.show("seasonNew")) : null,
      saved ? mb("trash", "Delete Season", "Erase your saved franchise for good", () => this.confirmDeleteSeason(saved)) : null,
      mb("user", "Coach Profile", "Level, achievements, records and unlocks", () => this.show("profile")),
      mb("medal", "Leaderboard", "The top 100 by Football points", () => { location.href = LEADERBOARD_URL; }),
      mb("gear", "Settings", "Audio, camera, graphics, gameplay", () => this.show("settings")),
      mb("target", "Tutorial", "Learn to play step by step, on the field", () => this.show("tutorial")),
      mb("help", "How to Play", "Controls and tips", () => this.show("help")),
    ].filter(Boolean);
    const coach = h("div", { class: "panel coachbox" },
      h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "muted small" }, "Coach level"), h("div", { class: "lvl" }, lp.level)),
        h("div", { class: "center" }, h("div", { class: "muted small" }, "Record"), h("b", null, `${C.wins}-${C.losses}${C.ties ? "-" + C.ties : ""}`))),
      h("div", { class: "xpbar", style: { marginTop: "8px" } }, h("div", { style: { width: `${lp.pct * 100}%` } })),
      h("div", { class: "small muted", style: { marginTop: "4px" } }, `${lp.xp} / ${lp.need} XP to level ${lp.level + 1}`),
      nextUnlock(this.profile) ? h("div", { class: "small", style: { marginTop: "8px" } }, "Next unlock: ", h("span", { class: "gold" }, nextUnlock(this.profile))) : null);
    const el = h("div", { class: "screen dim home" },
      h("div", { class: "logo" }, "CARZZY", h("br"), h("span", null, "FOOTBALL")),
      h("div", { class: "tagline" }, "Carzzy Football League · Call it. Run it. Win it."),
      h("div", { class: "menu" }, buttons.slice(0, 4)),
      h("div", { class: "menu more" }, buttons.slice(4)),
      h("div", { class: "spacer" }),
      h("div", { class: "small muted keyhint" }, "Keyboard or gamepad · ", h("span", { class: "gold" }, "H"), " for controls in-game"),
      h("div", { class: "touchnote touch-only" }, "Stick on the left, buttons on the right. Turn your phone sideways to see more of the field."),
      coach);
    this.root.appendChild(el);
    this.menuNav(buttons);
  }

  // ---------------------------------------------------------------- quick game
  scr_quick() {
    const st = this.profile.settings;
    const q = this.quick || (this.quick = { user: "LV", opp: "BOS", home: true, difficulty: st.difficulty ?? 1, qtr: st.quarterMin ?? 4, weather: "random", time: "random" });
    const P = this.profile;
    const league = this.app.franchise();
    const choices = customChoices(P, league);
    const ids = [...TEAMS.map((t) => t.id), ...choices.map((c) => c.key)];
    const choiceOf = (key) => choices.find((c) => c.key === key);
    const teams = new Map();
    const team = (key) => {
      if (!teams.has(key)) {
        const c = choiceOf(key);
        teams.set(key, c ? buildCustomTeam(c) : clubTeam(key, league));
      }
      return teams.get(key);
    };
    const lookOf = (key) => { const T = team(key); return { abbr: T.abbr || T.id, name: T.name }; };
    const clash = (a, b) => a === b || teamsClash(lookOf(a), lookOf(b));
    // a custom team that's gone (deleted, or the season was) falls back to a club
    if (!ids.includes(q.user)) q.user = "LV";
    if (!ids.includes(q.opp)) q.opp = "BOS";
    if (clash(q.user, q.opp)) q.opp = ids.find((i) => !clash(q.user, i));
    const picker = (key, label) => {
      const box = h("div", { class: "teampick" });
      const render = () => {
        const T = team(q[key]);
        const R = teamRatings(T);
        const c = choiceOf(q[key]);
        mount(box,
          h("button", { class: "arrow", "aria-label": "Previous team", on: { click: () => cycle(-1) } }, icon("chevL")),
          logo(T, 78),
          h("div", { class: "grow" }, h("div", { class: "muted small" }, label, c ? h("span", { class: "tag", style: { marginLeft: "6px" } }, c.source) : null),
            h("div", { class: "tname" }, T.city, h("br"), T.name),
            h("div", { class: "ratings" }, h("span", null, "OVR ", h("b", { style: { color: ovrColor(R.ovr) } }, R.ovr)), h("span", null, "OFF ", h("b", null, R.off)), h("span", null, "DEF ", h("b", null, R.def)))),
          h("button", { class: "arrow", "aria-label": "Next team", on: { click: () => cycle(1) } }, icon("chevR")));
      };
      const cycle = (d) => {
        const other = q[key === "user" ? "opp" : "user"];
        let i = ids.indexOf(q[key]);
        do { i = (i + d + ids.length) % ids.length; } while (clash(ids[i], other));
        q[key] = ids[i];
        this.audio.ui("move");
        render();
        renderCustom();
      };
      render();
      box.cycle = cycle;
      return box;
    };
    const pu = picker("user", "Your team"), po = picker("opp", "Opponent");
    // Custom teams: make one, or edit or delete the one picked as your team.
    const customBox = h("div", { class: "row", style: { marginTop: "12px", alignItems: "center", flexWrap: "wrap", maxWidth: "760px" } });
    const newLook = { id: S.CUSTOM_TEAM_ID, city: "", name: "", abbr: "", primary: "#1d3557", secondary: "#f1faee", accent: "#e63946", logo: { shape: "shield", emblem: "letters" } };
    const saved = () => P.customTeams || (P.customTeams = []);
    const editTeam = (entry) => this.openTeamEditor({
      title: entry ? "Edit your custom team" : "Create a custom team",
      team: entry ? { ...newLook, ...entry.identity } : newLook,
      // names and abbreviations can't repeat the clubs' or your other custom teams'
      others: [...leagueDefaults(null), ...saved().filter((c) => c !== entry).map((c) => c.identity)],
      original: null,
      save: (v) => {
        if (entry) entry.identity = v;
        else { const k = newSavedKey(); saved().push({ key: k, identity: v }); q.user = CUSTOM_PREFIX + k; }
        saveProfile(P);
      },
      reset: () => {},
      back: () => this.show("quick"),
    });
    const renderCustom = () => {
      const c = choiceOf(q.user);
      const entry = c?.saved ? saved().find((x) => x.key === c.saved) : null;
      const full = saved().length >= MAX_SAVED_TEAMS;
      mount(customBox,
        h("button", { class: "btn", disabled: full, title: full ? `You can keep up to ${MAX_SAVED_TEAMS} custom teams. Delete one to make another.` : null, on: { click: () => { this.audio.ui("confirm"); editTeam(null); } } }, icon("plus"), " Create custom team"),
        entry ? h("button", { class: "btn", on: { click: () => { this.audio.ui("confirm"); editTeam(entry); } } }, icon("gear"), ` Edit ${entry.identity.name}`) : null,
        entry ? h("button", { class: "btn danger", on: { click: async () => {
          if (!(await confirmModal(`Delete the ${entry.identity.city} ${entry.identity.name}?`, "This custom team will be gone for good.", { ok: "Delete team", danger: true }))) return;
          deleteLogos(uploadedLogoOf(entry.identity));
          P.customTeams = saved().filter((x) => x !== entry);
          saveProfile(P);
          q.user = "LV";
          this.audio.ui("back");
          this.show("quick");
        } } }, icon("trash"), " Delete") : null,
        h("span", { class: "small muted" }, c?.season ? "Your season team plays with its season roster. Edit it from your season."
          : choices.length ? "Custom teams are in the team lists above, after the league's clubs. You can also use them online."
          : "Make your own team with its own name, colors and logo. You can also use it online."));
    };
    renderCustom();
    const diffOpts = DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, disabled: d.id === 3 && !isUnlocked(this.profile, "legend"), title: d.id === 3 && !isUnlocked(this.profile, "legend") ? "Unlocks at coach level 4" : d.desc }));
    const diffDesc = h("div", { class: "small muted" }, DIFFICULTIES[q.difficulty].desc);
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back("Main Menu"), h("h1", null, "Quick Game")),
      h("div", { class: "row", style: { alignItems: "center", flexWrap: "wrap" } }, pu, h("div", { class: "vs" }, "VS"), po),
      customBox,
      h("div", { class: "panel", style: { marginTop: "16px" } },
        h("div", { class: "opt" }, h("label", null, "Venue"), seg([{ id: true, name: "Home" }, { id: false, name: "Away" }], q.home, (v) => { q.home = v; }, { audio: this.audio })),
        h("div", { class: "opt" }, h("label", null, "Difficulty"), seg(diffOpts, q.difficulty, (v) => { q.difficulty = v; diffDesc.textContent = DIFFICULTIES[v].desc; }, { audio: this.audio })),
        h("div", { class: "opt" }, h("label", null, ""), diffDesc),
        h("div", { class: "opt" }, h("label", null, "Quarter length"), seg(QTRS, q.qtr, (v) => { q.qtr = v; }, { audio: this.audio })),
        h("div", { class: "opt" }, h("label", null, "Weather"), seg([{ id: "random", name: "Random" }, ...WEATHERS], q.weather, (v) => { q.weather = v; }, { audio: this.audio })),
        h("div", { class: "opt" }, h("label", null, "Kickoff time"), seg([{ id: "random", name: "Random" }, ...TIMES], q.time, (v) => { q.time = v; }, { audio: this.audio }))),
      h("div", { class: "row", style: { marginTop: "18px" } },
        h("button", { class: "btn primary big", on: { click: go } }, "Kick off ", icon("play")),
        h("span", { class: "muted small" }, "Enter to start · left and right arrow keys change your team")));
    const self = this;
    function go() {
      self.audio.ui("confirm");
      const weather = q.weather === "random" ? pickWeather() : q.weather;
      const time = q.time === "random" ? ["day", "day", "dusk", "night"][Math.floor(Math.random() * 4)] : q.time;
      // each side gets its own team copy; two custom teams get different ids
      // clubs play with their season rosters when there's a season
      const make = (key, id) => { const c = choiceOf(key); return c ? buildCustomTeam(c, id) : clubTeam(key, league); };
      const me = make(q.user, "CUS"), them = make(q.opp, "CU2");
      self.app.startMatch({
        mode: "quick", home: q.home ? me : them, away: q.home ? them : me, user: q.home ? 0 : 1,
        difficulty: q.difficulty, qtrMin: q.qtr, weather, time, playoff: true,
      });
    }
    this.root.appendChild(el);
    this.keyHandler = (code) => {
      if (code === "Enter") { go(); return true; }
      if (code === "ArrowLeft") { pu.cycle(-1); return true; }
      if (code === "ArrowRight") { pu.cycle(1); return true; }
      if (code === "Escape") { this.show("main"); return true; }
      return false;
    };
  }

  // ---------------------------------------------------------------- be a pro
  // Play a season as one player only: one from a club's roster, or one you create.
  // The CPU calls the plays (unless your pro is the quarterback) and runs everyone else.
  scr_pro() {
    const st = this.profile.settings;
    const P = this.profile;
    // seed: the season's, so the rosters shown here are the ones it starts with
    const q = this.proQ || (this.proQ = { user: "LV", seed: Math.floor(Math.random() * 1e9), difficulty: st.difficulty ?? 1, qtr: st.quarterMin ?? 4, how: "pick", pos: "QB", idx: null, saved: null });
    const old = loadSeason(true);
    const pros = () => P.pros || (P.pros = []);
    if (q.saved && !pros().some((x) => x.key === q.saved)) q.saved = null;
    const ids = TEAMS.map((t) => t.id);
    const teams = new Map();
    const team = (id) => { if (!teams.has(id)) teams.set(id, makeTeam(TEAMS.find((t) => t.id === id), q.seed % 9973)); return teams.get(id); };
    const pu = h("div", { class: "teampick", style: { boxSizing: "border-box" } });
    const renderTeam = () => {
      const T = team(q.user);
      const R = teamRatings(T);
      mount(pu,
        h("button", { class: "arrow", "aria-label": "Previous team", on: { click: () => cycle(-1) } }, icon("chevL")),
        logo(T, 78),
        h("div", { class: "grow" }, h("div", { class: "muted small" }, "Your pro's team"),
          h("div", { class: "tname" }, T.city, h("br"), T.name),
          h("div", { class: "ratings" }, h("span", null, "OVR ", h("b", { style: { color: ovrColor(R.ovr) } }, R.ovr)), h("span", null, "OFF ", h("b", null, R.off)), h("span", null, "DEF ", h("b", null, R.def)))),
        h("button", { class: "arrow", "aria-label": "Next team", on: { click: () => cycle(1) } }, icon("chevR")));
    };
    const cycle = (d) => {
      q.user = ids[(ids.indexOf(q.user) + d + ids.length) % ids.length];
      q.idx = null;
      this.audio.ui("move");
      renderTeam();
      renderPlayer();
    };
    renderTeam();
    const playerBox = h("div", { class: "panel", style: { marginTop: "14px" } });
    const xfLine = (p) => {
      const id = xfactorFor(p);
      return id ? h("div", { class: "small", style: { marginTop: "6px" } }, h("span", { class: "gold" }, `X-Factor: ${XFACTORS[id].name}`), ` · ${XFACTORS[id].desc}. To get in the zone: ${lowFirst(XFACTORS[id].how)} (${XFACTORS[id].need}).`) : null;
    };
    const renderPlayer = () => {
      const howSeg = seg([{ id: "pick", name: "Pick a player" }, { id: "create", name: "Create your own" }], q.how, (v) => { q.how = v; renderPlayer(); }, { audio: this.audio });
      if (q.how === "pick") {
        const T = team(q.user);
        const list = T.roster.map((p, i) => ({ p, i })).filter((x) => x.p.pos === q.pos).sort((a, b) => overall(b.p) - overall(a.p));
        if (q.idx == null || T.roster[q.idx]?.pos !== q.pos) q.idx = list[0]?.i ?? null;
        const posSeg = seg(POSITIONS.map((x) => ({ id: x, name: x })), q.pos, (v) => { q.pos = v; q.idx = null; renderPlayer(); }, { audio: this.audio });
        const rows = list.map(({ p, i }) => h("tr", { class: `click${i === q.idx ? " me" : ""}`, tabindex: "0", "aria-selected": String(i === q.idx),
          on: { click: () => { q.idx = i; this.audio.ui("click"); renderPlayer(); }, keydown: (e) => { if (e.code === "Enter" || e.code === "Space") { e.preventDefault(); e.stopPropagation(); q.idx = i; renderPlayer(); } } } },
          h("td", null, `#${p.num}`), h("td", null, fullName(p)), h("td", { class: "num" }, p.age), h("td", { class: "num" }, ovrBadge(overall(p)))));
        const sel = T.roster[q.idx];
        mount(playerBox,
          h("div", { class: "opt" }, h("label", null, "Your pro"), howSeg),
          h("div", { class: "opt" }, h("label", null, "Position"), posSeg),
          h("table", { class: "tbl", style: { marginTop: "8px" } },
            h("thead", null, h("tr", null, h("th", null, "No."), h("th", null, "Player"), h("th", { class: "num" }, "Age"), h("th", { class: "num" }, "OVR"))),
            h("tbody", null, rows)),
          sel ? xfLine(sel) : null);
      } else {
        const saved = pros();
        const cur = saved.find((x) => x.key === q.saved);
        const card = (c) => h("button", { class: `pcard${c === cur ? " sel" : ""}`, style: { textAlign: "left", padding: "10px 12px", minWidth: "170px" }, on: { click: () => { q.saved = c.key; this.audio.ui("click"); renderPlayer(); } } },
          h("div", null, h("b", null, `#${c.num} ${c.first} ${c.last}`)), h("div", { class: "small muted" }, `${c.pos} · ${overall(c)} OVR`));
        mount(playerBox,
          h("div", { class: "opt" }, h("label", null, "Your pro"), howSeg),
          saved.length ? h("div", { class: "row", style: { flexWrap: "wrap", gap: "8px", marginTop: "8px" } }, saved.map(card))
            : h("div", { class: "small muted", style: { marginTop: "8px" } }, "You haven't made a player yet. Create one: he joins the team you pick and starts at his position."),
          h("div", { class: "row", style: { marginTop: "10px", flexWrap: "wrap" } },
            h("button", { class: "btn", disabled: saved.length >= 6, title: saved.length >= 6 ? "You can keep up to 6 players. Delete one to make another." : null, on: { click: () => this.proForm(null, (c) => { q.saved = c.key; renderPlayer(); }) } }, icon("plus"), " Create player"),
            cur ? h("button", { class: "btn", on: { click: () => this.proForm(cur, () => renderPlayer()) } }, icon("gear"), ` Edit ${cur.first}`) : null,
            cur ? h("button", { class: "btn danger", on: { click: async () => {
              if (!(await confirmModal(`Delete ${cur.first} ${cur.last}?`, "This player will be gone for good.", { ok: "Delete player", danger: true }))) return;
              P.pros = saved.filter((x) => x !== cur);
              q.saved = null;
              saveProfile(P);
              renderPlayer();
            } } }, icon("trash"), " Delete") : null),
          cur ? xfLine({ ...cur, id: "pro_" + cur.key }) : null);
      }
    };
    renderPlayer();
    const diffOpts = DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, disabled: d.id === 3 && !isUnlocked(this.profile, "legend"), title: d.id === 3 && !isUnlocked(this.profile, "legend") ? "Unlocks at coach level 4" : d.desc }));
    const err = h("p", { class: "small", role: "alert", style: { color: "var(--red)", minHeight: "1.2em", margin: "8px 0 0" } });
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, old ? h("button", { class: "back", on: { click: () => { this.audio.ui("back"); this.app.openSeason(old); } } }, icon("left"), " Back to your career") : this.back("Main Menu"), h("h1", null, "Be a Pro")),
      h("div", { class: "small muted", style: { maxWidth: "760px", marginBottom: "10px" } }, `Play a career as one player: a full ${S.SEASON_GAMES}-game season, the playoffs if you make them, then on to next year, for as many seasons as you like. If you want a new club, ask for a trade. You control only him: a gold ring marks him on the field, and when he's off it you watch from the sideline. The CPU calls the plays (unless he's your quarterback) and plays everyone else.`),
      pu,
      playerBox,
      h("div", { class: "panel", style: { marginTop: "14px" } },
        h("div", { class: "opt" }, h("label", null, "Difficulty"), seg(diffOpts, q.difficulty, (v) => { q.difficulty = v; }, { audio: this.audio })),
        h("div", { class: "opt" }, h("label", null, "Quarter length"), seg(QTRS, q.qtr, (v) => { q.qtr = v; }, { audio: this.audio }))),
      h("div", { class: "row", style: { marginTop: "18px", alignItems: "center" } },
        h("button", { class: "btn primary big", on: { click: () => go() } }, "Start career ", icon("play")),
        err));
    const go = async () => {
      const created = q.how === "create" ? pros().find((x) => x.key === q.saved) : null;
      if (q.how === "create" && !created) { err.textContent = "Create a player first, or pick one from a roster."; this.audio.ui("back"); return; }
      if (q.how === "pick" && q.idx == null) { err.textContent = "Pick a player."; this.audio.ui("back"); return; }
      if (old && !(await confirmModal("Start a new career?", "This replaces your current Be a Pro career. Your franchise season is kept.", { ok: "Start career", danger: true }))) return;
      this.audio.ui("confirm");
      const L = S.createProLeague({ team: q.user, idx: q.idx, created, seed: q.seed, difficulty: q.difficulty, qtrMin: q.qtr });
      this.proQ = null;
      this.app.openSeason(L, true);
    };
    this.root.appendChild(el);
    this.keyHandler = (code) => {
      if (code === "Escape") { if (old) this.app.openSeason(old); else this.show("main"); return true; }
      return false;
    };
  }

  // Create or edit a Be a Pro player (saved on the profile).
  proForm(c, done) {
    const P = this.profile;
    const prevFocus = document.activeElement;
    const close = () => { window.removeEventListener("keydown", onKey, true); bg.remove(); prevFocus?.focus?.(); };
    const field = (label, el, wide = false) => h("div", { class: `pf-field${wide ? " wide" : ""}` }, h("span", { class: "pf-label" }, label), el);
    const text = (value, label) => h("input", { type: "text", value: value || "", maxlength: String(PLAYER_NAME_MAX), "aria-label": label, autocomplete: "off", spellcheck: "false" });
    const first = text(c?.first, "First name"), last = text(c?.last, "Last name");
    const pos = h("select", { "aria-label": "Position" }, POSITIONS.map((x) => h("option", { value: x, selected: (c?.pos || "QB") === x }, x)));
    const num = h("input", { type: "number", min: "0", max: "99", step: "1", value: c ? String(c.num) : "", "aria-label": "Jersey number" });
    const err = h("p", { class: "center small", role: "alert", style: { color: "var(--red)", minHeight: "1.4em", margin: "6px 0 0" } });
    let look = null;
    const lookBtn = h("button", { class: "btn", type: "button", on: { click: () => openLookEditor({
      player: { ...c, id: c ? "pro_" + c.key : "new", pos: pos.value, num: Number(num.value) || 0, last: last.value || "Player", ...(look ? { skin: look.skin, look } : {}) },
      team: TEAMS.find((t) => t.id === this.proQ?.user) || TEAMS[0], audio: this.audio, onSave: (v) => { look = v; lookBtn.replaceChildren(icon("check"), " Look chosen · change it"); } }) } }, icon("user"), " Customize look");
    const save = () => {
      const f = tidyName(first.value), l = tidyName(last.value);
      const bad = validatePlayerName(f, l);
      const n = num.value === "" ? NaN : Number(num.value);
      const e = bad || (!Number.isInteger(n) || n < 0 || n > 99 ? "Jersey numbers go from 0 to 99." : "");
      if (e) { err.textContent = e; this.audio.ui("back"); return; }
      let entry = c;
      if (!entry || entry.pos !== pos.value) {
        // new ratings for a new player or a new position: a starter-level rookie
        const made = makePlayer(Math.random, pos.value, 0, { tier: 3, age: 22 });
        if (!entry) { entry = { key: Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36) }; (P.pros || (P.pros = [])).push(entry); }
        Object.assign(entry, { pos: pos.value, r: made.r, age: made.age, pot: made.pot });
      }
      Object.assign(entry, { first: f, last: l, num: n });
      if (look) setLook(entry, look);
      saveProfile(P);
      this.audio.ui("confirm");
      close();
      toast(`${entry.pos} ${f} ${l} is ready · ${overall(entry)} OVR`, "good");
      done(entry);
    };
    const title = c ? "Edit your pro" : "Create your pro";
    const bg = h("div", { class: "modal-bg", style: { position: "fixed", zIndex: "1000" }, role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { class: "modal", style: { maxWidth: "480px" } },
        h("h2", null, title),
        h("div", { class: "pform" }, field("First name", first), field("Last name", last), field("Position", pos), field("Number", num), field("Look", lookBtn, true)),
        h("p", { class: "center small muted" }, c ? "Changing his position gives him new ratings for that spot." : "He starts as a 22-year-old starter. He joins whichever team you pick and starts at his position."), err,
        h("div", { class: "choices" }, h("button", { class: "btn", on: { click: close } }, "Cancel"), h("button", { class: "btn primary", on: { click: save } }, c ? "Save" : "Create player"))));
    bg.addEventListener("click", (e) => { if (e.target === bg) close(); });
    const onKey = (e) => {
      if (lookEditorOpen()) return; // the look editor is on top and handles its own keys
      if (e.code === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
      if (e.code === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); e.stopImmediatePropagation(); save(); return; }
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    document.body.appendChild(bg);
    first.focus();
  }

  // ---------------------------------------------------------------- online multiplayer
  scr_online() {
    const status = h("div", { class: "small muted", role: "status", "aria-live": "polite", style: { minHeight: "1.4em", marginTop: "12px" } });
    const codeIn = h("input", { type: "text", maxlength: "5", placeholder: "CODE", "aria-label": "Game code", autocomplete: "off", spellcheck: "false",
      class: "codein" });
    let busy = false;
    const run = async (how, label) => {
      if (busy) return;
      const code = cleanCode(codeIn.value);
      if (how === "join" && code.length !== 5) { status.textContent = "Enter the 5-character code your friend sees."; return; }
      busy = true;
      status.textContent = label;
      for (const b of btns) b.disabled = true;
      const res = await this.app.goOnline(how, code);
      busy = false;
      if (this.cur !== "online") return;
      for (const b of btns) b.disabled = false;
      status.textContent = res === "none" ? "No open game with that code. Check it and try again." : res === "error" ? "Couldn't connect. Check your connection and try again." : "";
    };
    const mb = (ico, title, sub, fn) => h("button", { class: "mbtn", on: { click: () => { this.audio.ui("confirm"); fn(); } } },
      h("span", { class: "ico" }, icon(ico)), h("span", null, title, h("small", null, sub)));
    const btns = [
      mb("dice", "Find an Opponent", "Play whoever else is looking for a game", () => run("find", "Looking for an opponent...")),
      mb("ticket", "Create a Private Game", "Get a code to send to a friend", () => run("create", "Creating your game...")),
    ];
    const joinBtn = h("button", { class: "btn primary", on: { click: () => { this.audio.ui("confirm"); run("join", "Joining..."); } } }, "Join");
    btns.push(joinBtn);
    codeIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); joinBtn.click(); } });
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back("Main Menu"), h("h1", null, "Online Multiplayer")),
      h("div", { class: "menu" }, btns[0], btns[1]),
      h("div", { class: "panel joinbox" },
        h("div", { class: "muted small", style: { marginBottom: "8px" } }, "Join a friend's game"),
        h("div", { class: "row", style: { alignItems: "center" } }, codeIn, joinBtn)),
      status,
      h("div", { class: "small muted", style: { marginTop: "18px", maxWidth: "520px" } },
        "Each of you picks a team and plays it: call your plays and control your players while your opponent does the same. The host's team plays at home, and the host's controls are slowed to match the connection delay so neither player reacts faster. Online games count toward your coach record and XP."));
    this.root.appendChild(el);
    this.menuNav(btns.slice(0, 2));
    const nav = this.keyHandler;
    this.keyHandler = (code) => {
      if (code === "Escape") { this.show("main"); return true; }
      if (document.activeElement === codeIn) return false;
      return nav(code);
    };
  }

  scr_onlineLobby() {
    const app = this.app;
    const room = app.room;
    if (!room) { this.show("online"); return; }
    // Your custom teams can be picked here too (made in Quick Game or a season); they play with an average roster.
    const league = app.franchise();
    const choices = customChoices(this.profile, league);
    // and your Be a Pro player joins the team you pick: the one in your career, or else the last one you created
    const career = app.league?.pro ? app.league : loadSeason(true);
    const pro = (career && S.proPlayer(career)) || this.profile.pros?.at(-1) || null;
    const ids = [...TEAMS.map((t) => t.id), ...choices.map((c) => c.key)];
    const choiceOf = (key) => choices.find((c) => c.key === key);
    const pickOf = (key) => { const c = choiceOf(key); return c ? onlineIdentity(c.identity) : key; };
    const teams = new Map();
    // the team a pick shows (a built-in club's id, or a custom team's look)
    const teamOfPick = (pick) => {
      const k = typeof pick === "string" ? pick : JSON.stringify(pick);
      if (!teams.has(k)) {
        const ident = typeof pick === "string" ? null : checkIdentity(pick);
        const d = typeof pick === "string" ? TEAMS.find((t) => t.id === pick) : null;
        teams.set(k, d ? makeTeam(d) : ident ? buildCustomTeam({ identity: ident }) : null);
        // show an uploaded logo once its picture has loaded
        const url = ident && uploadedLogoOf(ident);
        if (url) loadLogoImage(url).then((ok) => { if (ok) render(); });
      }
      return teams.get(k);
    };
    const oppLook = () => lookOfPick(room.opponentPick);
    const clashes = (key) => teamsClash(lookOfPick(pickOf(key)), oppLook());
    const choose = (key) => { this.lobbyPick = key; room.myKey = key; if (this.quick) this.quick.user = key; room.setPick(pickOf(key), onlineLooks(key, league, this.profile.settings.onlinePro ? pro : null)); };
    // start on a team; a guest avoids the host's
    if (!room.myPick || !ids.includes(room.myKey)) {
      let key = (this.quick && this.quick.user) || "LV";
      if (!ids.includes(key)) key = "LV";
      if (clashes(key)) key = ids.find((i) => !clashes(i));
      choose(key);
    } else this.lobbyPick = room.myKey;
    const leave = () => { this.audio.ui("back"); app.leaveOnline(); this.show("online"); };
    // the player's profile picture, or the first letter of their name
    const avatar = (name, photo) => {
      const box = h("span", { class: "lobby-avatar", "aria-hidden": "true", style: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: "26px", height: "26px", borderRadius: "50%", overflow: "hidden", background: "var(--panel)", border: "1px solid var(--line)", fontSize: "13px", fontWeight: 800, flex: "none", textTransform: "uppercase" } });
      const initial = () => { box.textContent = (name || "?").charAt(0); };
      if (photo) {
        const img = h("img", { src: photo, alt: "", referrerpolicy: "no-referrer", width: 26, height: 26, style: { width: "100%", height: "100%", objectFit: "cover" } });
        img.addEventListener("error", () => { img.remove(); initial(); });
        box.appendChild(img);
      } else initial();
      return box;
    };
    const card = (T, label, name, arrows, tag, photo) => h("div", { class: "teampick" },
      arrows ? h("button", { class: "arrow", "aria-label": "Previous team", on: { click: () => cycle(-1) } }, icon("chevL")) : null,
      T ? logo(T, 78) : h("div", { style: { width: "78px", height: "78px" } }),
      h("div", { class: "grow" }, h("div", { class: "muted small" }, label, T && tag ? h("span", { class: "tag", style: { marginLeft: "6px" } }, tag) : null), h("div", { style: { fontWeight: 800, margin: "4px 0", display: "flex", alignItems: "center", gap: "8px" } }, avatar(name, photo), name),
        T ? h("div", { class: "tname" }, T.city, h("br"), T.name) : h("div", { class: "muted" }, "Picking a team..."),
        T ? (() => { const R = teamRatings(T); return h("div", { class: "ratings" }, h("span", null, "OVR ", h("b", { style: { color: ovrColor(R.ovr) } }, R.ovr)), h("span", null, "OFF ", h("b", null, R.off)), h("span", null, "DEF ", h("b", null, R.def))); })() : null),
      arrows ? h("button", { class: "arrow", "aria-label": "Next team", on: { click: () => cycle(1) } }, icon("chevR")) : null);
    const cycle = (d) => {
      let i = ids.indexOf(this.lobbyPick);
      do { i = (i + d + ids.length) % ids.length; } while (clashes(ids[i]));
      this.audio.ui("move");
      choose(ids[i]);
      if (room.myReady) room.setReady(false);
      render();
    };
    const box = h("div");
    const render = () => {
      if (this.cur !== "onlineLobby" || app.room !== room) return;
      const opp = room.opponentUid;
      const code = room.code;
      const rows = [];
      if (!opp) {
        rows.push(h("div", { class: "panel", style: { maxWidth: "560px", textAlign: "center" } },
          code ? [h("div", { class: "muted small" }, "Game code"),
            h("div", { style: { fontFamily: "var(--head)", fontSize: "54px", letterSpacing: "10px", margin: "4px 0" } }, code),
            h("div", { class: "small muted" }, "Send this code to a friend. They pick Online Multiplayer, then Join."),
            h("button", { class: "btn primary", style: { marginTop: "12px" }, on: { click: () => { this.audio.ui("confirm"); shareCodeModal(code); } } }, icon("share"), " Share")]
            : h("div", null, "Looking for an opponent..."),
          h("div", { class: "small muted", style: { marginTop: "10px" } }, "Waiting for another player to join.")));
      } else {
        const mineDup = clashes(this.lobbyPick);
        const oppPick = room.opponentPick;
        rows.push(h("div", { class: "row", style: { alignItems: "center", flexWrap: "wrap" } },
          card(teamOfPick(pickOf(this.lobbyPick)), room.isHost ? "You · Home" : "You · Away", room.name, true, choiceOf(this.lobbyPick) ? "Custom" : null, room.myPhoto),
          h("div", { class: "vs" }, "VS"),
          card(oppPick ? teamOfPick(oppPick) : null, room.isHost ? "Opponent · Away" : "Opponent · Home", room.opponentName, false, oppPick && typeof oppPick !== "string" ? "Custom" : null, room.opponentPhoto)));
        rows.push(h("div", { class: "small muted", style: { marginTop: "8px", maxWidth: "760px" } }, choices.length
          ? "Your custom teams come after the league's clubs. Online they play with an average roster, plus any players whose looks you customized."
          : "Make a custom team in Quick Game or a season to play as it here."));
        const qtr = room.isHost
          ? seg(QTRS, room.qtrMin, (v) => { room.setQtr(v); if (room.myReady) room.setReady(false); }, { audio: this.audio })
          : h("b", null, `${room.qtrMin} min`);
        rows.push(h("div", { class: "panel lobby-opts" },
          pro ? h("div", { class: "opt" }, h("label", null, "Your pro"),
            seg([{ id: true, name: "Playing" }, { id: false, name: "Not playing" }], this.profile.settings.onlinePro, (v) => {
              this.profile.settings.onlinePro = v;
              saveProfile(this.profile);
              choose(this.lobbyPick);
              if (room.myReady) room.setReady(false);
            }, { audio: this.audio }), h("span", null, `#${pro.num} ${fullName(pro)} · ${pro.pos}`)) : null,
          pro ? h("div", { class: "small muted" }, "Your Be a Pro player starts for whichever team you pick, with his own look. Ratings stay the same for both sides.") : null,
          h("div", { class: "opt" }, h("label", null, "Quarter length"), qtr),
          h("div", { class: "small muted" }, room.isHost ? "You're the host: you set the quarter length." : "The host sets the quarter length. Weather and kickoff time are random.")));
        const readyBtn = h("button", { class: "btn primary big", disabled: mineDup, on: { click: () => { this.audio.ui("confirm"); room.setReady(!room.myReady); } } },
          room.myReady ? "Not ready" : "Ready ", room.myReady ? null : icon("play"));
        const msg = mineDup ? "You can't both play the same team. Pick another one."
          : room.myReady && room.opponentReady ? "Kicking off..."
          : room.myReady ? `Waiting for ${room.opponentName} to get ready...`
          : room.opponentReady ? `${room.opponentName} is ready.` : "Pick your team, then press Ready.";
        rows.push(h("div", { class: "row", style: { marginTop: "18px", alignItems: "center" } }, readyBtn, h("span", { class: "muted small", role: "status" }, msg)));
        rows.push(h("div", { class: "small muted", style: { marginTop: "10px" } },
          room.linkKind === "direct" ? "Connected directly to your opponent." : "Connected through the Carzzy Apps server."));
      }
      mount(box, ...rows);
    };
    this.renderLobby = render;
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, h("button", { class: "back", on: { click: leave } }, icon("left"), " Leave"), h("h1", null, "Online Game")),
      box);
    this.root.appendChild(el);
    render();
    this.keyHandler = (code) => {
      if (code === "Escape") { leave(); return true; }
      if (!room.opponentUid) return false;
      if (code === "ArrowLeft") { cycle(-1); return true; }
      if (code === "ArrowRight") { cycle(1); return true; }
      if (code === "Enter") { if (room.myReady || !clashes(this.lobbyPick)) room.setReady(!room.myReady); return true; }
      return false;
    };
  }

  // ---------------------------------------------------------------- season setup
  scr_seasonNew() {
    const st = this.profile.settings;
    const cfg = this.seasonCfg || (this.seasonCfg = { team: "NSH", difficulty: st.difficulty ?? 1, qtr: st.quarterMin ?? 4, identity: null, customDiv: "East", useCustom: false });
    const grid = h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: "10px" } });
    const prev = new Map();
    // A custom team takes the place of the newest club in its division (S.createLeague's `custom`).
    // Creating or editing it has its own box, first in the list.
    const custom = h("div", { class: "card wide", style: { display: "flex", flexWrap: "wrap", gap: "8px 14px", alignItems: "center" } });
    let customCard = null;
    const pick = (id, useCustom) => {
      cfg.team = id; cfg.useCustom = useCustom; this.audio.ui("click"); renderCustom();
    };
    const highlight = () => {
      cards.forEach((x) => { x.style.borderColor = !cfg.useCustom && x.dataset.id === cfg.team ? "#ffd23f" : ""; });
      if (customCard) customCard.style.borderColor = cfg.useCustom ? "#ffd23f" : "";
    };
    const newLook = { id: S.CUSTOM_TEAM_ID, city: "", name: "", abbr: "", primary: "#1d3557", secondary: "#f1faee", accent: "#e63946", logo: { shape: "shield", emblem: "letters" } };
    const renderCustom = () => {
      const ident = cfg.identity;
      if (!ident) cfg.useCustom = false;
      if (customCard) { customCard.remove(); customCard = null; }
      if (ident) {
        const T = { ...makeTeam(S.customTeamDef(ident, cfg.customDiv)), ...ident };
        const R = teamRatings(T);
        customCard = h("div", { class: "card clickable club", on: { click: () => pick(cfg.team, true) } },
          logo(T, 52), h("div", null,
            h("div", { style: { fontWeight: 800 } }, `${ident.city} ${ident.name}`),
            h("div", { class: "small muted" }, "Custom · ", `${cfg.customDiv} · OVR `, h("b", { style: { color: ovrColor(R.ovr) } }, R.ovr), ` · OFF ${R.off} · DEF ${R.def}`),
            h("div", { class: "small muted" }, "New team: train and draft to build it up")));
        grid.prepend(customCard);
      }
      grid.prepend(custom);
      highlight();
      const edit = () => this.openTeamEditor({
        title: ident ? "Edit your custom team" : "Create a custom team",
        team: ident ? { ...newLook, ...ident } : newLook,
        others: leagueDefaults(null),
        original: null,
        save: (v) => {
          const old = uploadedLogoOf(cfg.identity);
          if (old && old !== uploadedLogoOf(v)) deleteLogos(old);
          cfg.identity = v; cfg.useCustom = true;
        },
        reset: () => {},
        back: () => this.show("seasonNew"),
      });
      mount(custom,
        h("button", { class: "btn", on: { click: edit } }, icon("gear"), ident ? " Edit custom team" : " Create custom team"),
        ident ? h("div", { class: "opt" }, h("label", null, "Division"), seg([{ id: "East", name: "East" }, { id: "West", name: "West" }], cfg.customDiv, (v) => { cfg.customDiv = v; renderCustom(); }, { audio: this.audio })) : null,
        ident ? h("button", { class: "btn", on: { click: () => { deleteLogos(uploadedLogoOf(cfg.identity)); cfg.identity = null; this.audio.ui("back"); renderCustom(); } } }, "Remove custom team")
          : h("span", { class: "small muted" }, "Optional: put your own team in the league, in place of the Atlanta Blaze (East) or the San Diego Monarchs (West). It starts as an average-to-weak team, and you build it up with training, trades and the draft."));
    };
    const cards = TEAMS.map((d) => {
      const T = makeTeam(d);
      prev.set(d.id, T);
      const R = teamRatings(T);
      const c = h("div", { class: "card clickable club", on: { click: () => pick(d.id, false) } },
        logo(T, 52), h("div", null, h("div", { style: { fontWeight: 800 } }, `${d.city} ${d.name}`), h("div", { class: "small muted" }, d.div), h("div", { class: "small muted" }, "OVR ", h("b", { style: { color: ovrColor(R.ovr) } }, R.ovr), ` · OFF ${R.off} · DEF ${R.def}`)));
      c.dataset.id = d.id;
      grid.appendChild(c);
      return c;
    });
    renderCustom();
    const diffOpts = DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, disabled: d.id === 3 && !isUnlocked(this.profile, "legend") }));
    const saved = loadSeason();
    // leaving without starting: an uploaded logo for the unstarted season isn't needed
    const leave = () => { deleteLogos(uploadedLogoOf(cfg.identity)); this.seasonCfg = null; this.show("main"); };
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, h("button", { class: "back", on: { click: () => { this.audio.ui("back"); leave(); } } }, icon("left"), " Main Menu"), h("h1", null, "New Season")),
      h("h3", null, "Choose your franchise"), grid,
      h("div", { class: "panel", style: { marginTop: "16px" } },
        h("div", { class: "opt" }, h("label", null, "Difficulty"), seg(diffOpts, cfg.difficulty, (v) => { cfg.difficulty = v; }, { audio: this.audio })),
        h("div", { class: "opt" }, h("label", null, "Quarter length"), seg(QTRS, cfg.qtr, (v) => { cfg.qtr = v; }, { audio: this.audio })),
        h("div", { class: "small muted" }, `Every season is ${S.SEASON_GAMES} games. Top 2 division winners + 2 wildcards make the playoffs. Win games to earn coach points, train your roster, manage your payroll under the salary cap, sign free agents, make trades and rebuild through the draft.`)),
      h("div", { class: "row", style: { marginTop: "16px" } },
        h("button", { class: "btn primary big", on: { click: async () => {
          if (saved && !(await confirmModal("Start a new season?", "Starting a new season replaces your current save.", { ok: "Start season", danger: true }))) return;
          this.audio.ui("confirm");
          const oldLogo = saved ? uploadedLogoOf(S.teamById(saved, saved.userTeam)) : null;
          if (oldLogo && oldLogo !== uploadedLogoOf(cfg.identity)) deleteLogos(oldLogo);
          const L = S.createLeague({ userTeam: cfg.team, difficulty: cfg.difficulty, qtrMin: cfg.qtr, custom: cfg.useCustom && cfg.identity ? { identity: cfg.identity, div: cfg.customDiv } : null });
          if (!cfg.useCustom) deleteLogos(uploadedLogoOf(cfg.identity));
          this.seasonCfg = null;
          this.app.openSeason(L, true);
        } } }, "Start season ", icon("play"))));
    this.root.appendChild(el);
    this.keyHandler = (code) => { if (code === "Escape") { leave(); return true; } return false; };
  }

  async confirmDeleteSeason(saved) {
    const pro = S.proPlayer(saved);
    const what = `${pro ? `${fullName(pro)} · ` : ""}${S.teamName(saved, saved.userTeam)} · Year ${saved.year} (${S.recordOf(saved, saved.userTeam)})`;
    if (!(await confirmModal(pro ? "Delete your career?" : "Delete your season?", [what, `${pro ? "Your pro's seasons, stats" : "Your franchise, rosters, stats"} and history will be erased. This can't be undone. Your coach level and achievements are kept.`], { ok: pro ? "Delete career" : "Delete season", danger: true }))) { this.audio.ui("back"); return; }
    this.app.deleteLeague(saved);
    this.audio.ui("back");
    toast(pro ? "Career deleted." : "Season deleted.", "info");
    this.show("main");
  }

  // ---------------------------------------------------------------- team editor (custom name and logo)
  // opts: { title, team (current look), others (teams whose name/abbr can't be reused), original (league default), save(identity), reset(), back() }
  openTeamEditor(opts) { this.show("teamEdit", opts); }

  scr_teamEdit(opts) {
    const t = opts.team;
    const cur = { city: t.city, name: t.name, abbr: t.abbr || t.id, primary: t.primary, secondary: t.secondary, accent: t.accent, logo: { ...logoOf(t) } };
    const pal = [...new Set([...PALETTE, t.primary, t.secondary, t.accent].filter((c) => /^#[0-9a-f]{6}$/i.test(c || "")))];
    const look = () => ({ ...cur, id: t.id, abbr: cur.abbr || t.id });
    const preview = h("div", { class: "center" });
    const previewName = h("div", { style: { fontWeight: 800, fontSize: "20px", marginTop: "6px" } });
    const err = h("div", { class: "small red", role: "alert", style: { minHeight: "1.2em" } });
    const emblemGrid = h("div", { class: "emblems" });
    // Logos uploaded while this editor is open; the ones not kept are deleted when it closes.
    const oldUpload = uploadedLogoOf(t);
    const uploads = [];
    const close = (kept) => { deleteLogos(...uploads.filter((u) => u !== kept)); opts.back(); };
    const upStatus = h("div", { class: "small", role: "status", style: { minHeight: "1.2em" } });
    const fileIn = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", style: { display: "none" } });
    let busy = false;
    const upBtn = h("button", { class: "btn", disabled: !canUploadLogos(), on: { click: () => fileIn.click() } }, icon("up"), " Upload a logo");
    const useFile = async (file) => {
      if (!file || busy) return;
      busy = true; upBtn.disabled = true; err.textContent = "";
      try {
        checkLogoFile(file);
        upStatus.textContent = "Opening cropper…";
        const cropped = await cropLogo(file);
        if (!cropped) { upStatus.textContent = ""; return; }
        const url = await uploadLogo(cropped, (m) => { upStatus.textContent = m; });
        uploads.push(url);
        upStatus.textContent = "Loading…";
        await loadLogoImage(url);
        cur.logo = { shape: cur.logo.emblem === "upload" ? cur.logo.shape : "none", emblem: "upload", url };
        upStatus.textContent = "Uploaded! Save to use it.";
        this.audio.ui("confirm");
        renderPreview();
      } catch (e) {
        upStatus.textContent = "";
        err.textContent = e.message || "Upload failed. Please try again.";
        this.audio.ui("back");
      } finally {
        busy = false; upBtn.disabled = !canUploadLogos();
      }
    };
    fileIn.addEventListener("change", () => { const file = fileIn.files[0]; fileIn.value = ""; useFile(file); });
    // Pictures can also be dragged onto the Badge box.
    const dropZone = (el) => {
      if (!canUploadLogos()) return el;
      el.addEventListener("dragover", (e) => { if (!busy && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); el.style.outline = "2px dashed #ffd23f"; } });
      el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.style.outline = ""; });
      el.addEventListener("drop", (e) => { e.preventDefault(); el.style.outline = ""; useFile(e.dataTransfer.files[0]); });
      return el;
    };
    const renderPreview = () => {
      mount(preview, logo(look(), 150));
      previewName.textContent = `${tidyName(cur.city) || "City"} ${tidyName(cur.name) || "Team"}`;
      clear(emblemGrid);
      const lastUpload = cur.logo.url || uploads[uploads.length - 1] || oldUpload;
      if (lastUpload) {
        const on = cur.logo.emblem === "upload";
        emblemGrid.appendChild(h("button", { class: `emb${on ? " on" : ""}`, title: "Your logo", "aria-label": "Your uploaded logo", "aria-pressed": on ? "true" : "false", on: { click: () => { cur.logo = { shape: cur.logo.shape, emblem: "upload", url: lastUpload }; this.audio.ui("click"); renderPreview(); } } },
          logo({ ...look(), logo: { shape: cur.logo.shape, emblem: "upload", url: lastUpload } }, 54), h("span", { class: "small" }, "Your logo")));
      }
      for (const e of EMBLEMS) {
        const b = h("button", { class: `emb${cur.logo.emblem === e.id ? " on" : ""}`, title: e.name, "aria-label": e.name, "aria-pressed": cur.logo.emblem === e.id ? "true" : "false", on: { click: () => { cur.logo = { shape: cur.logo.shape, emblem: e.id }; this.audio.ui("click"); renderPreview(); } } },
          logo({ ...look(), logo: { shape: cur.logo.shape, emblem: e.id } }, 54), h("span", { class: "small" }, e.name));
        emblemGrid.appendChild(b);
      }
    };
    const text = (key, label, max, transform) => {
      const inp = h("input", { type: "text", value: cur[key] || "", maxlength: String(max), "aria-label": label, autocomplete: "off", spellcheck: "false", style: { width: "220px" } });
      inp.addEventListener("input", () => {
        if (transform) { const v = transform(inp.value); if (v !== inp.value) inp.value = v; }
        cur[key] = key === "abbr" ? inp.value : inp.value.replace(/\s+/g, " ").trim();
        err.textContent = "";
        renderPreview();
      });
      return h("div", { class: "opt" }, h("label", null, label), inp);
    };
    const swatches = (key, label) => {
      const wrap = h("div", { class: "swatches", role: "radiogroup", "aria-label": label });
      const render = () => {
        clear(wrap);
        for (const c of pal) {
          wrap.appendChild(h("button", { class: `sw${cur[key] === c ? " on" : ""}`, role: "radio", "aria-checked": cur[key] === c ? "true" : "false", "aria-label": `${label} ${c}`, title: c, style: { background: c },
            on: { click: () => { cur[key] = c; this.audio.ui("click"); render(); renderPreview(); } } }));
        }
        // any color: the browser's color picker, shown as one more swatch
        const own = !pal.includes(cur[key]);
        const face = h("span", { class: `sw pick${own ? " on" : ""}`, "aria-hidden": "true", style: own ? { background: cur[key] } : {} }, own ? null : icon("plus"));
        const input = h("input", { type: "color", value: cur[key], title: "Pick any color", "aria-label": `${label}: pick any color` });
        input.addEventListener("input", () => {
          cur[key] = input.value.toLowerCase();
          for (const b of wrap.querySelectorAll("button.sw")) { b.classList.remove("on"); b.setAttribute("aria-checked", "false"); }
          face.classList.add("on"); face.style.background = cur[key]; clear(face);
          renderPreview();
        });
        input.addEventListener("change", () => { this.audio.ui("click"); render(); });
        wrap.appendChild(h("label", { class: "swpick" }, face, input));
      };
      render();
      return h("div", { class: "opt" }, h("label", null, label), wrap);
    };
    const save = () => {
      const ident = { ...cur, city: tidyName(cur.city), name: tidyName(cur.name), abbr: (cur.abbr || "").toUpperCase(), logo: { ...cur.logo } };
      const msg = validateTeamIdentity(ident, opts.others || []);
      if (msg) { err.textContent = msg; this.audio.ui("back"); return; }
      if (busy) { err.textContent = "Wait for the upload to finish."; return; }
      opts.save(ident);
      const kept = uploadedLogoOf(ident);
      if (oldUpload && oldUpload !== kept) deleteLogos(oldUpload);
      this.audio.ui("confirm");
      toast(`Say hello to the ${ident.city} ${ident.name}!`, "good");
      close(kept);
    };
    renderPreview();
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, h("button", { class: "back", on: { click: () => { this.audio.ui("back"); close(oldUpload); } } }, icon("left"), " Back"), h("h1", null, opts.title || "Customize team")),
      h("div", { class: "grid2" },
        h("div", { class: "col" },
          h("div", { class: "panel" }, h("h3", null, "Name"),
            text("city", "City or region", LIMITS.city),
            text("name", "Team name", LIMITS.name),
            text("abbr", "Abbreviation", LIMITS.abbrMax, (v) => v.toUpperCase().replace(/[^A-Z]/g, "")),
            h("div", { class: "small muted" }, `Letters only for the ${LIMITS.abbrMin} to ${LIMITS.abbrMax} letter abbreviation. Keep it friendly: rude, hateful or adult names are blocked.`)),
          h("div", { class: "panel" }, h("h3", null, "Colors"),
            swatches("primary", "Main color"), swatches("secondary", "Logo color"), swatches("accent", "Trim color")),
          dropZone(h("div", { class: "panel" }, h("h3", null, "Badge"),
            h("div", { class: "opt" }, h("label", null, "Shape"), seg(SHAPES, cur.logo.shape, (v) => { cur.logo.shape = v; renderPreview(); }, { audio: this.audio })),
            h("div", { class: "small muted", style: { margin: "6px 0" } }, "Emblem"),
            h("div", { class: "row", style: { alignItems: "center", flexWrap: "wrap" } }, upBtn, fileIn, upStatus),
            h("div", { class: "small muted", style: { margin: "6px 0" } }, canUploadLogos()
              ? `${LOGO_UPLOAD_HELP} Pictures are checked before they upload, and anything adult, hateful or rude (including words) is turned away. You can also drag a picture here. Your opponent sees it in online games.`
              : "Sign in to upload your own logo."),
            emblemGrid))),
        h("div", { class: "col" },
          h("div", { class: "panel center", style: { position: "sticky", top: "0" } },
            h("h3", null, "Preview"), preview, previewName,
            h("div", { class: "small muted" }, "Shown on helmets, midfield, the scoreboard and around the league."),
            err,
            h("div", { class: "row", style: { justifyContent: "center", marginTop: "10px", flexWrap: "wrap" } },
              h("button", { class: "btn primary", on: { click: save } }, icon("check"), " Save"),
              opts.original ? h("button", { class: "btn", on: { click: () => { if (busy) return; opts.reset(); deleteLogos(oldUpload); this.audio.ui("click"); toast(`Back to the ${opts.original.city} ${opts.original.name}.`); close(null); } } }, `Use the ${opts.original.name}`) : null)))));
    this.root.appendChild(el);
    this.keyHandler = (code) => { if (code === "Escape" && !busy) { close(oldUpload); return true; } return false; };
  }

  // ---------------------------------------------------------------- season hub
  scr_hub() {
    const L = this.app.league;
    if (!L) { this.show("main"); return; }
    if (L.phase === "draft") { this.show("draft"); return; }
    const T = S.teamById(L, L.userTeam);
    const R = teamRatings(T);
    const tabs = [["overview", "Overview"], ["schedule", "Schedule"], ["standings", "Standings"], ["roster", "Roster"], ["lineup", "Lineup"], ["trades", "Trades"], ["freeagents", "Free Agents"], ["training", "Training"], ["leaders", "Leaders"], ["history", L.pro ? "Career" : "History"]]
      // a pro only plays: the club runs its own roster
      .filter(([id]) => !L.pro || !["lineup", "trades", "freeagents", "training"].includes(id));
    if (L.pro) tabs.splice(1, 0, ["player", "My Player"]);
    if (!tabs.some(([id]) => id === this.hubTab)) this.hubTab = "overview";
    const body = h("div");
    const tabBar = h("div", { class: "tabs" });
    // coach points and cap space change from inside the tabs, so they're redrawn with them
    const stats = h("div", { class: "row", style: { gap: "8px" } });
    const render = () => {
      clear(stats);
      const room = S.capSpace(L);
      const stat = (name, value, color, title) => h("div", { class: "stat", title }, h("b", { style: { color } }, value), h("span", null, name));
      stats.append(stat(L.pro ? "Skill points" : "Coach points", L.points, "var(--gold)"));
      if (!L.pro) stats.append(stat("Cap space", S.fmtMoney(room), room < 2 ? "var(--red)" : "#6be38f", `Payroll ${S.fmtMoney(S.payroll(T))} of a ${S.fmtMoney(S.SALARY_CAP)} salary cap`));
      clear(tabBar);
      for (const [id, name] of tabs) tabBar.appendChild(h("button", { class: this.hubTab === id ? "on" : "", "aria-current": this.hubTab === id ? "page" : null, on: { click: () => { this.hubTab = id; this.audio.ui("click"); render(); } } }, name));
      // keep the open tab in view when the row scrolls
      const on = tabBar.querySelector(".on");
      if (on) tabBar.scrollLeft = on.offsetLeft - (tabBar.clientWidth - on.offsetWidth) / 2;
      clear(body);
      const fn = this[`hub_${this.hubTab}`];
      body.appendChild(fn.call(this, L, render));
    };
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar hubbar" }, this.back("Main Menu"), logo(T, 56),
        h("div", { class: "who" }, h("h1", null, `${T.city} ${T.name}`),
          h("div", { class: "muted" }, L.pro ? h("b", { class: "gold" }, "Be a Pro · ") : null, `Year ${L.year} · ${S.weekLabel(L) || (L.phase === "champion" ? "Season complete" : "")} · Record `, h("b", { class: "gold" }, S.recordOf(L, L.userTeam)), ` · OVR `, h("b", { style: { color: ovrColor(R.ovr) } }, R.ovr), ` · ${DIFFICULTIES[L.difficulty].name}`)),
        h("div", { class: "spacer" }),
        stats,
        h("div", { class: "hubacts" },
          L.pro ? h("button", { class: "btn small", on: { click: () => { this.audio.ui("confirm"); this.show("pro"); } } }, icon("plus"), " New career")
          : h("button", { class: "btn small", on: { click: () => this.openTeamEditor({
            title: "Customize your team",
            team: T,
            others: L.teams.filter((x) => x.id !== T.id),
            original: TEAMS.find((d) => d.id === T.id),
            save: (v) => { S.setTeamIdentity(L, T.id, v); this.app.saveLeague(); },
            reset: () => { S.resetTeamIdentity(L, T.id); this.app.saveLeague(); },
            back: () => this.show("hub"),
          }) } }, icon("gear"), " Customize team"),
          h("button", { class: "btn small quiet", on: { click: () => this.confirmDeleteSeason(L) } }, icon("trash"), L.pro ? " Delete career" : " Delete season"))),
      tabBar, body);
    this.root.appendChild(el);
    render();
    this.keyHandler = (code) => {
      const i = tabs.findIndex((t) => t[0] === this.hubTab);
      if (code === "KeyE" || code === "BracketRight") { this.hubTab = tabs[(i + 1) % tabs.length][0]; render(); return true; }
      if (code === "KeyQ" || code === "BracketLeft") { this.hubTab = tabs[(i + tabs.length - 1) % tabs.length][0]; render(); return true; }
      if (code === "Enter" && this.hubTab === "overview") { const b = this.root.querySelector(".btn.primary"); if (b) b.click(); return true; }
      if (code === "Escape") { this.show("main"); return true; }
      return false;
    };
  }

  hub_overview(L, rerender) {
    const wrap = h("div", { class: "grid2" });
    const left = h("div", { class: "col" });
    const right = h("div", { class: "col" });
    wrap.append(left, right);
    const g = S.userGame(L);
    if (L.phase === "champion") {
      const champ = S.teamById(L, L.champion);
      const mine = L.champion === L.userTeam;
      left.appendChild(h("div", { class: "panel center" },
        h("h3", null, `Year ${L.year} Champions`), logo(champ, 120),
        h("h2", { style: { marginTop: "8px" } }, `${champ.city} ${champ.name}`),
        mine ? h("div", { class: "gold", style: { fontSize: "18px", fontWeight: 800 } }, icon("trophy"), " YOU WON THE CHAMPIONSHIP! ", icon("trophy")) : null,
        L.awards ? h("div", { class: "small", style: { marginTop: "10px" } },
          L.awards.mvp ? h("div", null, "MVP: ", h("b", null, `${L.awards.mvp.name}`), ` (${L.awards.mvp.pos}, ${S.teamAbbr(L, L.awards.mvp.team)})`) : null,
          L.awards.dpoy ? h("div", null, "Defensive POY: ", h("b", null, `${L.awards.dpoy.name}`), ` (${L.awards.dpoy.pos}, ${S.teamAbbr(L, L.awards.dpoy.team)})`) : null) : null,
        L.pro ? this.proSeasonRecap(L, rerender) : null,
        h("button", { class: "btn primary", style: { marginTop: "14px" }, on: { click: () => { this.app.beginOffseason(); } } }, L.pro ? `Start year ${L.year + 1} ` : "Begin offseason and draft ", icon("play")), this.difficultyPicker(L)));
    } else if (g) {
      const home = S.teamById(L, g.home), away = S.teamById(L, g.away);
      const rh = teamRatings(home), ra = teamRatings(away);
      const tag = L.phase === "playoffs" ? (g.final ? "Carzzy Cup" : "CFL semifinal") : S.weekLabel(L);
      left.appendChild(h("div", { class: "panel" },
        h("h3", null, `Next game · ${tag}`),
        h("div", { class: "matchup" },
          h("div", { class: "t" }, logo(away, 96), h("div", { style: { fontWeight: 800 } }, `${away.city} ${away.name}`), h("div", { class: "small muted" }, `${S.recordOf(L, away.id)} · OVR ${ra.ovr}`)),
          h("div", { class: "vs" }, "@"),
          h("div", { class: "t" }, logo(home, 96), h("div", { style: { fontWeight: 800 } }, `${home.city} ${home.name}`), h("div", { class: "small muted" }, `${S.recordOf(L, home.id)} · OVR ${rh.ovr}`))),
        h("div", { class: "row", style: { justifyContent: "center" } },
          h("button", { class: "btn primary", style: { fontSize: "16px", padding: "12px 28px" }, on: { click: () => this.app.playSeasonGame() } }, resumeLabel(this.app.savedSeasonGame()), icon("play")),
          h("button", { class: "btn", on: { click: async () => { if (await confirmModal("Simulate this game?", this.app.savedSeasonGame() ? "Your saved game in progress will be replaced by the simulated result, and you won't earn coach XP for it." : "You won't earn coach XP for simulated games.", { ok: "Sim game" })) this.app.simSeasonGame(); } } }, "Sim game")),
        S.proPlayer(L)?.inj ? h("div", { class: "small center", style: { marginTop: "8px", color: "#ff8a3c" } }, `${fullName(S.proPlayer(L))} is injured and out ${S.proPlayer(L).inj} week${S.proPlayer(L).inj > 1 ? "s" : ""}. Play the game to watch from the sideline, or sim it.`) : null,
        h("div", { class: "small muted center", style: { marginTop: "8px" } }, `${L.qtrMin}-minute quarters · ${DIFFICULTIES[L.difficulty].name}`),
        this.difficultyPicker(L)));
    } else if (L.phase === "regular") {
      left.appendChild(h("div", { class: "panel center" },
        h("h3", null, S.weekLabel(L)),
        h("div", { class: "muted" }, "Bye week: your team rests while the rest of the league plays."),
        h("button", { class: "btn primary", style: { marginTop: "12px" }, on: { click: () => this.app.simSeasonGame() } }, "Sim the week ", icon("play"))));
    } else if (L.phase === "playoffs") {
      left.appendChild(h("div", { class: "panel center" },
        h("h3", null, S.weekLabel(L)),
        h("div", { class: "muted" }, S.userInPlayoffs(L) ? "Your season is over. The playoffs continue without you." : "You missed the playoffs this year."),
        h("button", { class: "btn primary", style: { marginTop: "12px" }, on: { click: () => this.app.simWeekOnly() } }, `Sim ${S.weekLabel(L)} `, icon("play"))));
    }
    if (L.phase === "playoffs" || L.phase === "champion") left.appendChild(this.bracket(L));
    // last week's results
    const lr = this.app.lastResults;
    if (lr && lr.length) {
      left.appendChild(h("div", { class: "panel" }, h("h3", null, "Latest results"),
        h("table", { class: "tbl" }, h("tbody", null, lr.map((r) => h("tr", { class: r.user ? "me" : "" },
          h("td", null, r.away), h("td", { class: "num" }, r.as), h("td", { class: "center muted" }, "@"), h("td", null, r.home), h("td", { class: "num" }, r.hs), h("td", { class: "small muted" }, r.ot ? "OT" : "")))))));
    }
    if (L.pro) right.appendChild(this.proPanel(L, rerender));
    // standings snapshot + news
    const st = S.standings(L);
    const T = S.teamById(L, L.userTeam);
    const div = st.filter((r) => r.div === T.div);
    right.appendChild(h("div", { class: "panel" }, h("h3", null, `${T.div} Division`), this.standingsTable(L, div)));
    if (L.lastWeekReport && (L.lastWeekReport.progress.length || L.lastWeekReport.healed.length)) {
      right.appendChild(h("div", { class: "panel" }, h("h3", null, "Training report"),
        h("div", { class: "news" }, L.lastWeekReport.progress.slice(0, 8).map((t) => h("div", { class: "progress" }, t)), L.lastWeekReport.healed.map((t) => h("div", null, `${t} returns from injury`)))));
    }
    right.appendChild(h("div", { class: "panel" }, h("h3", null, "CFL news"), h("div", { class: "news" }, L.news.slice(0, 14).map((n) => h("div", { class: n.kind }, n.text)))));
    void rerender;
    return wrap;
  }

  // Be a Pro: your player and his season so far.
  proPanel(L, rerender) {
    const p = S.proPlayer(L);
    if (!p) return h("div");
    const bits = statBits(L.stats[p.id]);
    return h("div", { class: "panel" }, h("h3", null, "Your pro"),
      h("div", { class: "row", style: { alignItems: "center" } },
        h("div", { style: { fontFamily: "var(--head)", fontSize: "36px", color: "#ffd23f" } }, `#${p.num}`),
        h("div", { class: "grow" }, h("div", { style: { fontWeight: 800, fontSize: "18px" } }, fullName(p)),
          h("div", { class: "small muted" }, `${posLabel(p)} · Age ${p.age}`, p.inj ? h("span", { class: "tag inj", style: { marginLeft: "6px" } }, `INJ ${p.inj}w`) : null)),
        h("div", { style: { fontSize: "20px" } }, ovrBadge(overall(p))),
        h("button", { class: "btn small", on: { click: () => { this.hubTab = "player"; this.audio.ui("click"); rerender(); } } }, L.points > 0 ? `Upgrade (${L.points})` : "My player")),
      h("div", { class: "small", style: { marginTop: "8px" } }, h("b", null, "This season: "), bits.length ? bits.join(" · ") : h("span", { class: "muted" }, "no stats yet")),
      S.tradeOffers(L).length ? h("div", { class: "row", style: { marginTop: "8px", alignItems: "center" } }, h("b", { class: "gold grow" }, S.tradeOffers(L).length > 1 ? `${S.tradeOffers(L).length} trade offers for you` : `The ${S.teamById(L, S.tradeOffers(L)[0].team).name} want to trade for you`),
        h("button", { class: "btn small primary", on: { click: () => { this.hubTab = "player"; this.audio.ui("click"); rerender(); } } }, "See offers"))
      : L.pro.request ? h("div", { class: "small muted", style: { marginTop: "8px" } }, "Trade requested. Clubs answer after each week.") : null);
  }

  // Between seasons: how his year went, and a way to a new club before the next one.
  proSeasonRecap(L, rerender) {
    const p = S.proPlayer(L);
    if (!p) return null;
    const won = [L.awards?.mvp?.pid === p.id && "MVP", L.awards?.dpoy?.pid === p.id && "Defensive Player of the Year"].filter(Boolean);
    const move = L.pro.move && S.teamById(L, L.pro.move.team);
    return h("div", { style: { marginTop: "12px" } },
      won.length ? h("div", { class: "gold", style: { fontWeight: 800 } }, icon("star"), ` You're the ${won.join(" and ")}!`) : null,
      h("div", { class: "small" }, h("b", null, `Your Year ${L.year}: `), statBits(L.stats[p.id]).join(" · ") || "no stats"),
      h("div", { class: "small", style: { marginTop: "8px" } }, move ? h("b", { class: "gold" }, `You join the ${move.city} ${move.name} for Year ${L.year + 1}.`)
        : h("button", { class: "btn small", on: { click: () => { this.hubTab = "player"; this.audio.ui("click"); rerender(); } } }, S.tradeOffers(L).length ? "See trade offers" : "Want a new club? Request a trade")));
  }

  // Be a Pro: ask for a trade, and answer the clubs that want him.
  tradeRequestPanel(L, rerender) {
    const club = S.teamById(L, L.userTeam);
    const panel = (...kids) => h("div", { class: "panel" }, h("h3", null, "Trade request"), ...kids);
    const muted = (t) => h("div", { class: "small muted" }, t);
    const between = L.phase === "champion";
    if (L.pro.move) { const T = S.teamById(L, L.pro.move.team); return panel(h("div", { class: "row", style: { alignItems: "center" } }, logo(T, 44), h("div", null, h("b", { class: "gold" }, `You join the ${T.city} ${T.name}`), muted(`The trade goes through when Year ${L.year + 1} starts.`)))); }
    const block = S.tradeRequestBlock(L);
    if (block) return panel(muted(block));
    const redo = () => { this.app.saveLeague(); rerender(); };
    const req = L.pro.request;
    if (!req) {
      const sel = h("select", { "aria-label": "Club you want to join" }, h("option", { value: "" }, "Any club"),
        L.teams.filter((t) => t.id !== L.userTeam).map((t) => h("option", { value: t.id }, `${t.city} ${t.name} (${teamRatings(t).ovr} OVR)`)));
      return panel(muted(`Want to leave the ${club.name}? Ask for a trade. ${between ? "Clubs answer right away between seasons." : "Clubs that could use you make offers after each week's games."} You choose whether to go, and you can be traded once a season.`),
        h("div", { class: "row", style: { marginTop: "10px", gap: "8px", flexWrap: "wrap", alignItems: "center" } }, sel,
          h("button", { class: "btn primary", on: { click: () => { if (S.requestTrade(L, sel.value || null)) { this.audio.ui("confirm"); redo(); } } } }, "Request a trade")));
    }
    const offers = S.tradeOffers(L);
    const accept = async (o) => {
      if (!between && this.app.savedSeasonGame()) { toast("Finish the game you started first.", "bad"); this.audio.ui("back"); return; }
      const T = S.teamById(L, o.team);
      if (!(await confirmModal(`Join the ${T.name}?`, [`The ${club.name} get ${o.players.map((x) => `${x.pos} ${fullName(x)}`).join(", ")}.`, `You ${between ? `move when Year ${L.year + 1} starts` : "move right away and play for them from this week"}. You can't be traded again ${between ? "next" : "this"} season.`], { ok: "Accept trade" }))) return;
      const r = S.acceptOffer(L, o.team);
      this.app.saveLeague();
      if (r.error) { toast(r.error, "bad"); this.audio.ui("back"); rerender(); return; }
      this.audio.ui("level");
      toast(r.later ? `Deal! You join the ${T.name} next season.` : `You're now with the ${T.city} ${T.name}!`, "good", 4500);
      this.show("hub");
    };
    return panel(
      h("div", { class: "small" }, `You asked for a trade to ${req.to ? `the ${S.teamName(L, req.to)}` : "any club"}.`),
      offers.length ? offers.map((o) => {
        const T = S.teamById(L, o.team);
        return h("div", { class: "row", style: { marginTop: "10px", alignItems: "center", gap: "10px", flexWrap: "wrap" } }, logo(T, 44),
          h("div", { class: "grow", style: { minWidth: "200px", flexBasis: "200px" } }, h("b", null, `${T.city} ${T.name}`), h("span", { class: "small muted" }, ` · ${teamRatings(T).ovr} OVR · ${S.recordOf(L, T.id)}`),
            muted(`Offer for you: ${o.players.map((x) => `${x.pos} ${fullName(x)} (${overall(x)})`).join(", ")}`)),
          h("div", { style: { display: "flex", gap: "8px" } },
            h("button", { class: "btn small primary", on: { click: () => accept(o) } }, "Accept"),
            h("button", { class: "btn small", on: { click: () => { S.declineOffer(L, o.team); this.audio.ui("back"); redo(); } } }, "Decline")));
      }) : h("div", { class: "small muted", style: { marginTop: "6px" } }, between ? `No offers right now. Clubs will keep answering once Year ${L.year + 1} is underway.` : "No offers this week. Clubs answer again after the next games, and the longer you wait the more likely it gets."),
      h("button", { class: "btn small", style: { marginTop: "12px" }, on: { click: () => { S.cancelTradeRequest(L); this.audio.ui("back"); redo(); } } }, `Cancel request and stay with the ${club.name}`));
  }

  // Be a Pro: his ratings (spend skill points on them) and his game log.
  hub_player(L, rerender) {
    const p = S.proPlayer(L);
    const row = S.rosterView(L, L.userTeam).find((r) => r.p === p);
    const log = L.pro.log;
    return h("div", { class: "grid2" }, this.playerCard(L, row, rerender),
      h("div", { class: "col" }, this.tradeRequestPanel(L, rerender), h("div", { class: "panel", style: { maxHeight: "68vh", overflow: "auto" } }, h("h3", null, "Game log"),
        log.length ? h("table", { class: "tbl" }, h("tbody", null, log.slice().reverse().map((g) => h("tr", null,
          h("td", { class: "small" }, g.wk), h("td", { class: "small" }, `${g.home ? "vs" : "@"} ${S.teamAbbr(L, g.opp)}`),
          h("td", { style: { whiteSpace: "nowrap" } }, h("b", { style: { color: g.us > g.them ? "#4cd685" : g.us < g.them ? "#ff5a3c" : "" } }, `${g.us > g.them ? "W" : g.us < g.them ? "L" : "T"} ${g.us}-${g.them}`)),
          h("td", { class: "small" }, statBits(g.s).join(" · ") || h("span", { class: "muted" }, "No stats"))))))
          : h("div", { class: "muted small" }, "No games played yet."))));
  }

  // Difficulty for the coming season (only between seasons, and not with a game already under way).
  difficultyPicker(L) {
    if (!S.canChangeDifficulty(L) || this.app.savedSeasonGame()) return null;
    const legend = isUnlocked(this.profile, "legend");
    const opts = DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, disabled: d.id === 3 && !legend && L.difficulty !== 3, title: d.id === 3 && !legend ? "Unlocks at coach level 4" : d.desc }));
    return h("div", { style: { marginTop: "14px", textAlign: "center" } },
      h("div", { class: "small muted", style: { marginBottom: "6px" } }, L.phase === "regular" ? "Season difficulty (locks after your first game)" : "Difficulty for next season"),
      h("div", { style: { display: "flex", justifyContent: "center" } },
        seg(opts, L.difficulty, (v) => { L.difficulty = v; this.app.saveLeague(); this.show(this.cur); }, { audio: this.audio })));
  }

  bracket(L) {
    const P = L.playoffs;
    if (!P) return null;
    const game = (g) => {
      const w = g.played ? (g.hs >= g.as ? g.home : g.away) : null;
      const row = (id, sc, seed) => h("div", { class: w === id ? "w" : "" }, h("span", null, `${seed ? `#${seed} ` : ""}${S.teamById(L, id).city}`), h("span", null, g.played ? sc : ""));
      return h("div", { class: "g" }, row(g.away, g.as, P.seeds.indexOf(g.away) + 1), row(g.home, g.hs, P.seeds.indexOf(g.home) + 1));
    };
    const final = P.rounds[1]?.[0];
    return h("div", { class: "panel" }, h("h3", null, "Playoff bracket"),
      h("div", { class: "bracket" },
        h("div", null, h("div", { class: "small muted" }, "Semifinals"), P.rounds[0].map(game)),
        h("div", null, h("div", { class: "small muted" }, "Championship"), final ? game(final) : h("div", { class: "g muted" }, "TBD")),
        L.champion ? h("div", { class: "center" }, h("div", { class: "gold", style: { fontSize: "40px" } }, icon("trophy")), h("b", { class: "gold" }, S.teamById(L, L.champion).name)) : null));
  }

  standingsTable(L, rows) {
    const seeds = L.playoffs?.seeds || [];
    return h("table", { class: "tbl" },
      h("thead", null, h("tr", null, h("th", null, "Team"), h("th", { class: "num" }, "W"), h("th", { class: "num" }, "L"), h("th", { class: "num" }, "T"), h("th", { class: "num" }, "PF"), h("th", { class: "num" }, "PA"), h("th", { class: "num" }, "DIFF"), h("th", null, "STRK"))),
      h("tbody", null, rows.map((r) => {
        const t = S.teamById(L, r.id);
        const seed = seeds.indexOf(r.id);
        return h("tr", { class: r.id === L.userTeam ? "me" : "" },
          h("td", null, h("span", { style: { display: "inline-block", width: "10px", height: "10px", background: t.primary, border: `2px solid ${t.secondary}`, marginRight: "6px", borderRadius: "2px" } }), `${t.city} ${t.name}`, seed >= 0 ? h("span", { class: "tag st", style: { marginLeft: "6px" } }, `#${seed + 1}`) : null),
          h("td", { class: "num" }, r.w), h("td", { class: "num" }, r.l), h("td", { class: "num" }, r.t), h("td", { class: "num" }, r.pf), h("td", { class: "num" }, r.pa),
          h("td", { class: "num", style: { color: r.diff > 0 ? "#4cd685" : r.diff < 0 ? "#ff5a3c" : "" } }, r.diff > 0 ? `+${r.diff}` : r.diff), h("td", null, r.streak));
      })));
  }

  hub_schedule(L) {
    const rows = [];
    L.schedule.forEach((wk, i) => {
      const g = wk.find((x) => x.home === L.userTeam || x.away === L.userTeam);
      if (!g) return;
      const home = g.home === L.userTeam;
      const opp = S.teamById(L, home ? g.away : g.home);
      let res = "";
      if (g.played) {
        const us = home ? g.hs : g.as, them = home ? g.as : g.hs;
        res = h("b", { style: { color: us > them ? "#4cd685" : us < them ? "#ff5a3c" : "" } }, `${us > them ? "W" : us < them ? "L" : "T"} ${us}-${them}${g.ot ? " OT" : ""}`);
      } else if (L.phase === "regular" && i === L.week) res = h("span", { class: "tag st" }, "NEXT");
      rows.push(h("tr", { class: L.phase === "regular" && i === L.week ? "me" : "" }, h("td", null, `Week ${i + 1}`), h("td", null, home ? "vs" : "@"),
        h("td", null, `${opp.city} ${opp.name}`), h("td", { class: "small muted" }, S.recordOf(L, opp.id)), h("td", null, res)));
    });
    if (L.playoffs) for (const [ri, round] of L.playoffs.rounds.entries()) for (const g of round) {
      if (g.home !== L.userTeam && g.away !== L.userTeam) continue;
      const home = g.home === L.userTeam;
      const opp = S.teamById(L, home ? g.away : g.home);
      const us = home ? g.hs : g.as, them = home ? g.as : g.hs;
      rows.push(h("tr", null, h("td", { class: "gold" }, ri === 0 ? "Semifinal" : "Final"), h("td", null, home ? "vs" : "@"), h("td", null, `${opp.city} ${opp.name}`), h("td"),
        h("td", null, g.played ? h("b", { style: { color: us > them ? "#4cd685" : "#ff5a3c" } }, `${us > them ? "W" : "L"} ${us}-${them}`) : h("span", { class: "tag st" }, "NEXT"))));
    }
    return h("div", { class: "panel" }, h("table", { class: "tbl" }, h("tbody", null, rows)));
  }

  hub_standings(L) {
    const st = S.standings(L);
    const divs = [...new Set(L.teams.map((t) => t.div))];
    return h("div", { class: "grid2" }, divs.map((d) => h("div", { class: "panel" }, h("h3", null, `${d} Division`), this.standingsTable(L, st.filter((r) => r.div === d)))),
      h("div", { class: "panel", style: { gridColumn: "1 / -1" } }, h("div", { class: "small muted" }, "Playoffs: both division winners plus the two best remaining records. Ties broken by head-to-head, then point differential.")));
  }

  // Captains and starters: a choice for every starting spot on offense, defense and special teams.
  hub_lineup(L, rerender) {
    const T = S.teamById(L, L.userTeam);
    const now = S.lineup(T);
    const NAMES = { QB: "Quarterback", RB: "Running back", WR: "Receivers", TE: "Tight end", OL: "Offensive line", DL: "Defensive line", LB: "Linebackers", CB: "Cornerbacks", S: "Safeties", K: "Kicker", P: "Punter" };
    const changed = () => { this.audio.ui("click"); this.app.saveLeague(); rerender(); };
    const startsAt = (p) => POSITIONS.filter((pos) => now[pos].spots.some((s) => (s.out || s.p) === p));
    const pickStyle = { width: "100%", minWidth: "0", boxSizing: "border-box" };
    const spot = (pos, s, i) => {
      const cur = s.out || s.p;
      const can = T.roster.filter((p) => p === cur || positionsOf(p).includes(pos)).sort((a, b) => overall(b, pos) - overall(a, pos));
      return h("div", { style: { margin: "4px 0" } },
        h("select", { "aria-label": `${NAMES[pos]}, starter ${i + 1}`, style: pickStyle, on: { change: (e) => { S.setStarter(L, pos, i, e.target.value); changed(); } } },
          can.map((p) => {
            const at = startsAt(p).filter((x) => x !== pos);
            return h("option", { value: p.id, selected: p === cur, disabled: !!p.inj && p !== cur },
              `${fullName(p)} #${p.num} · ${overall(p, pos)} OVR${p.inj ? ` · injured ${p.inj}w` : ""}${at.length ? ` · starts at ${at.join(", ")}` : ""}`);
          })),
        s.out && s.p ? h("div", { class: "small muted" }, `${fullName(s.p)} fills in until he's back.`) : null);
    };
    const group = (title, list) => h("div", { class: "panel" }, h("h3", null, title), list.map((pos) => h("div", { style: { marginBottom: "12px" } },
      h("div", { class: "row", style: { gap: "8px", alignItems: "center" } }, h("b", null, NAMES[pos]),
        now[pos].auto ? h("span", { class: "small muted" }, "Best players start")
          : h("button", { class: "btn small", "aria-label": `${NAMES[pos]}: start the best players`, on: { click: () => { S.autoStarters(L, pos); changed(); } } }, "Auto")),
      now[pos].spots.map((s, i) => spot(pos, s, i)))));
    const captain = (side) => {
      const cur = S.captainOf(T, side);
      const list = S.captainChoices(T, side);
      if (cur && !list.includes(cur)) list.unshift(cur);
      return h("div", { class: "opt" }, h("label", null, side),
        h("select", { "aria-label": `${side} captain`, style: { ...pickStyle, flex: "1", maxWidth: "340px" }, on: { change: (e) => { S.setCaptain(L, side, e.target.value); changed(); } } },
          h("option", { value: "", selected: !cur }, "No captain"),
          list.map((p) => h("option", { value: p.id, selected: p === cur }, `${fullName(p)} #${p.num} · ${posLabel(p)}`))));
    };
    return h("div", { class: "col" },
      h("div", { class: "panel" }, h("h3", null, "Captains"), S.CAPTAIN_SIDES.map(([side]) => captain(side))),
      h("div", { class: "row", style: { gap: "10px" } },
        h("button", { class: "btn small", disabled: POSITIONS.every((pos) => now[pos].auto), on: { click: () => { S.autoStarters(L); changed(); } } }, "Auto lineup"),
        h("span", { class: "small muted" }, "A player with a position on each side can start on both offense and defense. To give a player another position, use Edit player on the Roster tab. Tired starters still come off for a rest.")),
      h("div", { class: "grid2" }, group("Offense", ["QB", "RB", "WR", "TE", "OL"]),
        h("div", { class: "col" }, group("Defense", ["DL", "LB", "CB", "S"]), group("Special teams", ["K", "P"]))));
  }

  hub_roster(L, rerender) {
    const team = S.teamById(L, L.userTeam);
    const captain = (p) => S.captainRoles(team, p).join(" and ").replace(" and Defense", " and defense");
    const rows = S.rosterView(L, L.userTeam);
    if (!this.selPlayer || !rows.some((r) => r.p.id === this.selPlayer)) this.selPlayer = rows[0].p.id;
    const sel = rows.find((r) => r.p.id === this.selPlayer);
    const stars = starsOf(team, L.pro?.id);
    const starTag = (p) => { const s = stars[p.id]; return s ? h("span", { class: s.id ? "xf-on" : "xf-super", style: { marginLeft: "6px" }, role: "img", "aria-label": s.id ? "X-Factor" : "Superstar", title: s.id ? `X-Factor: ${XFACTORS[s.id].name}` : "Superstar" }, icon(s.id ? "xf" : "star")) : null; };
    const table = h("table", { class: "tbl" },
      h("thead", null, h("tr", null, h("th", null, "Pos"), h("th", null, "#"), h("th", null, "Name"), h("th", { class: "num" }, "Age"), h("th", { class: "num" }, "OVR"), h("th", { class: "num" }, "Salary"), h("th", { class: "num" }, "Yrs"), h("th", { class: "wide-only" }, "XP"), h("th", null, ""))),
      h("tbody", null, rows.map((r) => h("tr", { class: "click" + (r.p.id === this.selPlayer ? " me" : ""), on: { click: () => { this.selPlayer = r.p.id; this.audio.ui("click"); rerender(); } } },
        h("td", null, posLabel(r.p)), h("td", null, r.p.num), h("td", null, fullName(r.p), starTag(r.p), L.pro?.id === r.p.id ? h("span", { class: "tag st", style: { marginLeft: "6px" } }, "YOU") : null, captain(r.p) ? h("span", { class: "tag st", style: { marginLeft: "6px" }, title: `${captain(r.p)} captain` }, "C") : null), h("td", { class: "num" }, r.p.age), h("td", { class: "num" }, ovrBadge(r.ovr)),
        h("td", { class: "num small" }, S.fmtMoney(r.p.sal || 0)), h("td", { class: "num small", style: { color: r.p.yrs <= 1 ? "#ffd23f" : "" }, title: r.p.yrs <= 1 ? "Final season of his contract" : "" }, r.p.yrs || 1),
        h("td", { class: "wide-only" }, h("div", { class: "xpbar", style: { width: "60px" } }, h("div", { style: { width: `${S.playerLevelInfo(r.p).pct * 100}%` } }))),
        h("td", null, r.starts.length ? h("span", { class: "tag st", title: `Starts at ${r.starts.join(" and ")}` }, r.starts.length > 1 ? `Starter ${r.starts.join("/")}` : "Starter") : null, r.p.inj ? h("span", { class: "tag inj", style: { marginLeft: "4px" } }, `INJ ${r.p.inj}w`) : null)))));
    const T = S.teamById(L, L.userTeam);
    const full = T.roster.length >= S.MAX_ROSTER;
    const bar = h("div", { class: "row", style: { marginBottom: "8px", gap: "10px" } },
      h("button", { class: "btn small primary", disabled: full, on: { click: () => this.playerForm(L, null, rerender) } }, icon("plus"), " Create player"),
      h("span", { class: "small muted" }, full ? `Roster full (${S.MAX_ROSTER} players).` : `${T.roster.length}/${S.MAX_ROSTER} players · payroll ${S.fmtMoney(S.payroll(T))} of ${S.fmtMoney(S.SALARY_CAP)}. A new player's talent is random.`));
    return h("div", { class: "grid2", style: { gridTemplateColumns: "1.65fr 1fr" } },
      h("div", { class: "panel", style: { maxHeight: "68vh", overflow: "auto" } }, L.pro ? null : bar, table),
      this.playerCard(L, sel, rerender));
  }

  // Make a player from scratch (p = null: random talent) or edit one (he keeps his talent).
  playerForm(L, p, rerender) {
    const prevFocus = document.activeElement;
    const close = () => { window.removeEventListener("keydown", onKey, true); bg.remove(); prevFocus?.focus?.(); };
    const field = (label, el, wide = false) => h("div", { class: `pf-field${wide ? " wide" : ""}` }, h("span", { class: "pf-label" }, label), el);
    const text = (value, label) => h("input", { type: "text", value: value || "", maxlength: String(S.PLAYER_NAME_MAX), "aria-label": label, autocomplete: "off", spellcheck: "false" });
    const first = text(p?.first, "First name"), last = text(p?.last, "Last name");
    const pos = h("select", { "aria-label": "Position" }, POSITIONS.map((x) => h("option", { value: x, selected: (p?.pos || "QB") === x }, x)));
    // other positions he can also play (one spot on each side of the ball at a time in a game)
    const altBoxes = POSITIONS.map((x) => h("input", { type: "checkbox", value: x, checked: !!p?.alt?.includes(x), "aria-label": `Also plays ${x}` }));
    const alts = h("div", { class: "pf-chips", role: "group", "aria-label": "Also plays" }, altBoxes.map((cb) => h("label", null, cb, h("span", null, cb.value))));
    // (not his main one)
    const hideMain = () => { for (const cb of altBoxes) cb.parentNode.hidden = cb.value === pos.value; };
    pos.addEventListener("change", hideMain);
    hideMain();
    const num = h("input", { type: "number", min: "0", max: "99", step: "1", value: p ? String(p.num) : "", "aria-label": "Jersey number" });
    const age = h("input", { type: "number", min: "20", max: "38", step: "1", value: "22", "aria-label": "Age" });
    const err = h("p", { class: "center small", role: "alert", style: { color: "var(--red)", minHeight: "1.4em", margin: "6px 0 0" } });
    let look = null;
    const lookBtn = h("button", { class: "btn", type: "button", on: { click: () => openLookEditor({
      player: { ...(p || { id: "new" }), pos: pos.value, num: Number(num.value) || p?.num || 0, last: last.value || "Player", ...(look ? { skin: look.skin, look } : {}) },
      team: S.teamById(L, L.userTeam), audio: this.audio, onSave: (v) => { look = v; lookBtn.replaceChildren(icon("check"), " Look chosen · change it"); } }) } }, icon("user"), " Customize look");
    const note = p
      ? `Changing his position keeps his overall (${overall(p)} OVR) and moves his ratings to fit the new spot.`
      : "His ratings are random: he could be a backup or a star.";
    const save = () => {
      const fields = { first: first.value, last: last.value, pos: pos.value, alt: altBoxes.filter((cb) => cb.checked).map((cb) => cb.value), num: num.value === "" ? NaN : Number(num.value), age: Number(age.value), look };
      const res = p ? S.editPlayer(L, p.id, fields) : S.createPlayer(L, fields);
      if (res.error) { err.textContent = res.error; this.audio.ui("back"); return; }
      this.audio.ui("confirm");
      this.selPlayer = res.player.id;
      this.app.saveLeague();
      close();
      if (!p) toast(`Signed ${res.player.pos} ${fullName(res.player)} · ${overall(res.player)} OVR`, "good");
      rerender();
    };
    const okBtn = h("button", { class: "btn primary", on: { click: save } }, p ? "Save" : "Create player");
    const cancelBtn = h("button", { class: "btn", on: { click: close } }, "Cancel");
    const title = p ? "Edit player" : "Create player";
    const bg = h("div", { class: "modal-bg", style: { position: "fixed", zIndex: "1000" }, role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { class: "modal", style: { maxWidth: "480px" } },
        h("h2", null, title),
        h("div", { class: `pform${p ? "" : " three"}` }, field("First name", first), field("Last name", last), field("Position", pos), field("Number", num), p ? null : field("Age", age),
          field("Also plays", alts, true), field("Look", lookBtn, true)),
        h("p", { class: "center small muted" }, note), err,
        h("div", { class: "choices" }, cancelBtn, okBtn)));
    bg.addEventListener("click", (e) => { if (e.target === bg) close(); });
    const onKey = (e) => {
      if (lookEditorOpen()) return; // the look editor is on top and handles its own keys
      if (e.code === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
      if (e.code === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); e.stopImmediatePropagation(); save(); return; }
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    document.body.appendChild(bg);
    first.focus();
  }

  playerCard(L, row, rerender) {
    const p = row.p;
    // Be a Pro: only your own player is yours to change
    const own = !L.pro || L.pro.id === p.id;
    const pts = L.pro ? "skill" : "coach";
    const look = lookOf(p);
    const captain = S.captainRoles(S.teamById(L, L.userTeam), p).join(" and ").replace(" and Defense", " and defense");
    const keys = Object.keys(KEY_ATTRS[p.pos]).sort((a, b) => KEY_ATTRS[p.pos][b] - KEY_ATTRS[p.pos][a]);
    // then what matters at his other positions, then the basics
    const altKeys = [...new Set(positionsOf(p).slice(1).flatMap((pos) => Object.keys(KEY_ATTRS[pos]).sort((a, b) => KEY_ATTRS[pos][b] - KEY_ATTRS[pos][a])))].filter((k) => !keys.includes(k));
    const others = ["spd", "acc", "agi", "str", "awr", "sta"].filter((k) => !keys.includes(k) && !altKeys.includes(k));
    const attr = (k, key) => {
      const v = p.r[k];
      const can = own && S.canUpgrade(L, p, k);
      return h("div", { class: "attr" },
        h("span", { class: "n" }, ATTR_NAMES[k], key ? h("span", { class: "gold" }, " ", icon("star")) : null),
        h("div", { class: "b" }, h("div", { style: { width: `${v}%`, background: ovrColor(v) } })),
        h("span", { class: "v" }, v),
        !own ? null : h("button", { class: "plus", disabled: !can, "aria-label": `Upgrade ${ATTR_NAMES[k]}`, title: can ? `Upgrade for ${S.upgradeCost(p, k)} ${pts} point(s)` : (v >= 99 ? "Already maxed out" : `Not enough ${pts} points`), on: { click: () => {
          if (S.upgradePlayer(L, p.id, k)) { this.audio.ui("level"); this.app.saveLeague(); rerender(); }
        } } }, icon("plus")));
    };
    const seasonBits = statBits(row.stats);
    const ovr = overall(p);
    const potGrade = p.pot >= 88 ? "A+" : p.pot >= 82 ? "A" : p.pot >= 77 ? "B+" : p.pot >= 72 ? "B" : p.pot >= 66 ? "C+" : p.pot >= 60 ? "C" : "D";
    return h("div", { class: "panel" },
      h("div", { class: "row" }, h("div", { style: { fontFamily: "var(--head)", fontSize: "40px", color: "#ffd23f", width: "64px" } }, `#${p.num}`),
        h("div", { class: "grow" }, h("h2", { style: { marginBottom: "2px" } }, fullName(p)), h("div", { class: "muted" }, `${posLabel(p)} · ${heightLabel(look.h)}, ${look.w} lb · Age ${p.age} · Potential ${potGrade}${p.draftedYear ? ` · Drafted Y${p.draftedYear}` : ""}`),
          captain ? h("div", { class: "small gold" }, `${captain} captain`) : null,
          p.alt?.length ? h("div", { class: "small muted" }, "Overall by position: ", positionsOf(p).map((x) => `${x} ${overall(p, x)}`).join(" · ")) : null),
        h("div", { class: "center" }, h("div", { class: "small muted" }, "OVR"), h("div", { style: { fontFamily: "var(--head)", fontSize: "34px", color: ovrColor(ovr) } }, ovr))),
      !own ? null : h("div", { class: "row", style: { gap: "8px", marginTop: "8px" } },
        L.pro ? null : h("button", { class: "btn small", on: { click: () => this.playerForm(L, p, rerender) } }, "Edit player"),
        h("button", { class: "btn small", on: { click: () => openLookEditor({ player: p, team: S.teamById(L, L.userTeam), audio: this.audio,
          onSave: (v) => { if (S.setPlayerLook(L, p.id, v)) { this.app.saveLeague(); toast(`Saved ${fullName(p)}'s look`, "good"); rerender(); } } }) } }, "Customize look"),
        L.pro ? null : h("button", { class: "btn small danger", disabled: !S.canRelease(L, p), title: S.canRelease(L, p) ? "" : `You need at least ${S.MIN_AT_POS[p.pos]} ${p.pos} on your roster`, on: { click: async () => {
          if (!(await confirmModal("Release this player?", `${fullName(p)} becomes a free agent and his ${S.fmtMoney(p.sal || 0)} salary comes off your cap. Any team can sign him.`, { ok: "Release", danger: true }))) return;
          if (S.releasePlayer(L, p.id)) { this.audio.ui("back"); this.app.saveLeague(); rerender(); }
        } } }, "Release")),
      L.pro ? null : this.contractBox(L, p, rerender),
      starBox(S.teamById(L, L.userTeam), p, L.pro?.id),
      p.inj ? h("div", { class: "tag inj", style: { margin: "8px 0" } }, `Injured · out ${p.inj} week(s)`) : null,
      h("div", { class: "small muted", style: { margin: "8px 0 4px" } }, `Progress to next level-up: ${S.playerLevelInfo(p).xp}/100 XP`),
      h("div", { class: "xpbar" }, h("div", { style: { width: `${S.playerLevelInfo(p).pct * 100}%` } })),
      h("h3", { style: { marginTop: "12px" } }, "Attributes"),
      h("div", { class: "attrs" }, keys.map((k) => attr(k, true)), altKeys.map((k) => attr(k, false)), others.map((k) => attr(k, false))),
      h("div", { class: "small muted", style: { marginTop: "8px" } }, icon("star"), ` marks a key attribute for ${p.pos}. ${own ? `Spend ${pts} points (${L.points} available) with the plus buttons. ` : ""}${L.pro ? "Win games to earn skill points. " : ""}Players train weekly and level up from game stats.`),
      seasonBits.length ? h("div", null, h("h3", { style: { marginTop: "12px" } }, "Season stats"), seasonBits.map((t) => h("div", { class: "small" }, t))) : null);
  }

  contractBox(L, p, rerender) {
    const yrs = p.yrs || 1;
    const R = S.resignInfo(L, p);
    return h("div", { class: "small", style: { marginTop: "8px" } },
      h("div", null, "Contract: ", h("b", null, `${S.fmtMoney(p.sal || 0)} a season`), yrs <= 1 ? h("span", { class: "gold" }, " · final season") : ` · ${yrs} seasons left`),
      yrs <= 1 ? h("div", { class: "row", style: { gap: "8px", marginTop: "6px", alignItems: "center" } },
        h("button", { class: "btn small primary", disabled: !R.ok, on: { click: () => {
          if (S.resignPlayer(L, p.id)) { this.audio.ui("confirm"); toast(`Re-signed ${fullName(p)}`, "good"); this.app.saveLeague(); rerender(); }
        } } }, `Re-sign: ${R.yrs} yr${R.yrs > 1 ? "s" : ""} at ${S.fmtMoney(R.sal)}`),
        h("span", { class: "muted" }, R.why || "Otherwise he becomes a free agent when next season starts.")) : null);
  }

  // Trade players with another club: pick theirs and yours, then propose.
  hub_trades(L, rerender) {
    const T = S.teamById(L, L.userTeam);
    const others = L.teams.filter((t) => t.id !== L.userTeam);
    const tr = this.trade && others.some((t) => t.id === this.trade.team) ? this.trade : (this.trade = { team: others[0].id, give: [], get: [] });
    const O = S.teamById(L, tr.team);
    tr.give = tr.give.filter((id) => T.roster.some((p) => p.id === id));
    tr.get = tr.get.filter((id) => O.roster.some((p) => p.id === id));
    const open = S.canTradeNow(L);
    const ev = S.evaluateTrade(L, tr.team, tr.give, tr.get);
    const teamSel = h("select", { "aria-label": "Team to trade with", on: { change: (e) => { this.trade = { team: e.target.value, give: [], get: [] }; this.audio.ui("click"); rerender(); } } },
      others.map((t) => h("option", { value: t.id, selected: t.id === tr.team }, `${t.city} ${t.name} (${teamRatings(t).ovr} OVR)`)));
    const list = (team, picked, label) => {
      const rows = team.roster.slice().sort((a, b) => POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos) || overall(b) - overall(a));
      return h("div", { class: "panel", style: { maxHeight: "56vh", overflow: "auto" } },
        h("h3", null, label, h("span", { class: "small muted" }, ` · ${picked.length}/${S.TRADE_MAX} picked`)),
        h("table", { class: "tbl" },
          h("thead", null, h("tr", null, h("th"), h("th", null, "Pos"), h("th", null, "Name"), h("th", { class: "num" }, "Age"), h("th", { class: "num" }, "OVR"), h("th", { class: "num" }, "Salary"), h("th", { class: "num" }, "Value"))),
          h("tbody", null, rows.map((p) => {
            const on = picked.includes(p.id);
            const toggle = () => {
              if (on) picked.splice(picked.indexOf(p.id), 1);
              else if (picked.length < S.TRADE_MAX) picked.push(p.id);
              else { toast(`Up to ${S.TRADE_MAX} players on each side.`, "bad"); return; }
              this.audio.ui("click"); rerender();
            };
            return h("tr", { class: "click" + (on ? " me" : ""), on: { click: toggle } },
              h("td", null, h("input", { type: "checkbox", checked: on, "aria-label": `Trade ${fullName(p)}`, on: { click: (e) => { e.stopPropagation(); toggle(); } } })),
              h("td", null, posLabel(p)), h("td", null, fullName(p), p.inj ? h("span", { class: "tag inj", style: { marginLeft: "4px" } }, "INJ") : null),
              h("td", { class: "num" }, p.age), h("td", { class: "num" }, ovrBadge(overall(p))), h("td", { class: "num small" }, S.fmtMoney(p.sal || 0)), h("td", { class: "num small" }, S.tradeValue(p)));
          }))));
    };
    const pct = ev.getValue > 0 ? Math.min(100, Math.round((ev.giveValue / (ev.getValue * 1.1 + 0.3)) * 100)) : ev.giveValue > 0 ? 100 : 0;
    const verdict = !open ? "Trades are closed during the playoffs and the draft."
      : !tr.give.length && !tr.get.length ? `Pick players from both teams. The ${O.name} accept a trade when what they get is worth a little more than what they give.`
      : ev.ok && ev.accept ? `The ${O.name} would accept this trade.` : ev.why;
    const propose = async () => {
      if (!(await confirmModal("Make this trade?", [`You send: ${tr.give.map((id) => fullName(T.roster.find((p) => p.id === id))).join(", ") || "nothing"}`, `You get: ${tr.get.map((id) => fullName(O.roster.find((p) => p.id === id))).join(", ") || "nothing"}`], { ok: "Make trade" }))) return;
      const res = S.makeTrade(L, tr.team, tr.give, tr.get);
      if (res.error) { toast(res.error, "bad"); this.audio.ui("back"); return; }
      this.audio.ui("confirm");
      toast(`Trade done with the ${O.name}!`, "good");
      this.trade = { team: tr.team, give: [], get: [] };
      this.app.saveLeague();
      rerender();
    };
    return h("div", null,
      h("div", { class: "row", style: { gap: "10px", marginBottom: "10px", alignItems: "center", flexWrap: "wrap" } },
        h("label", { class: "small muted" }, "Trade with "), teamSel,
        h("span", { class: "small muted" }, `Your roster ${T.roster.length}/${S.MAX_ROSTER} · cap space ${S.fmtMoney(S.capSpace(L))}`)),
      h("div", { class: "grid2" }, list(T, tr.give, "You give"), list(O, tr.get, `You get from the ${O.name}`)),
      h("div", { class: "panel", style: { marginTop: "10px" } },
        h("div", { class: "row", style: { gap: "12px", alignItems: "center", flexWrap: "wrap" } },
          h("span", null, "Value you give ", h("b", null, ev.giveValue), " · you get ", h("b", null, ev.getValue)),
          h("div", { class: "xpbar", style: { width: "160px" }, title: "How close the offer is to what they'd accept" }, h("div", { style: { width: `${pct}%`, background: ev.accept ? "#4cd685" : "#ffd23f" } })),
          h("button", { class: "btn primary", disabled: !(open && ev.ok && ev.accept), on: { click: propose } }, "Propose trade"),
          tr.give.length || tr.get.length ? h("button", { class: "btn small", on: { click: () => { this.trade = { team: tr.team, give: [], get: [] }; this.audio.ui("back"); rerender(); } } }, "Clear") : null),
        h("div", { class: "small", style: { marginTop: "6px", color: ev.ok && ev.accept ? "#4cd685" : "" } }, verdict)));
  }

  hub_freeagents(L, rerender) {
    const T = S.teamById(L, L.userTeam);
    const pos = this.faPos || "All";
    const list = S.freeAgents(L).filter((p) => pos === "All" || p.pos === pos);
    const filter = h("select", { "aria-label": "Position", on: { change: (e) => { this.faPos = e.target.value; rerender(); } } },
      ["All", ...POSITIONS].map((x) => h("option", { value: x, selected: x === pos }, x === "All" ? "All positions" : x)));
    const mine = (x) => T.roster.filter((q) => q.pos === x).map(overall).sort((a, b) => b - a)[0] ?? 0;
    const table = list.length ? h("table", { class: "tbl" },
      h("thead", null, h("tr", null, h("th", null, "Pos"), h("th", null, "Name"), h("th", { class: "num" }, "Age"), h("th", { class: "num" }, "OVR"), h("th", { class: "wide-only" }, "Your best"), h("th", { class: "num" }, "Asking"), h("th", { class: "num wide-only" }, "Yrs"), h("th"))),
      h("tbody", null, list.map((p) => {
        const c = S.canSign(L, p);
        return h("tr", null,
          h("td", null, h("b", null, p.pos)), h("td", null, fullName(p)), h("td", { class: "num" }, p.age), h("td", { class: "num" }, ovrBadge(overall(p))),
          h("td", { class: "small muted wide-only" }, `${p.pos} ${mine(p.pos)}`),
          h("td", { class: "num" }, S.fmtMoney(p.ask)), h("td", { class: "num wide-only" }, S.contractLength(p)),
          h("td", null, h("button", { class: "btn small primary", disabled: !c.ok, title: c.why, on: { click: () => {
            const res = S.signFreeAgent(L, p.id);
            if (res.error) { toast(res.error, "bad"); return; }
            this.audio.ui("confirm"); toast(`Signed ${p.pos} ${fullName(p)} · ${overall(p)} OVR`, "good");
            this.app.saveLeague(); rerender();
          } } }, "Sign")));
      }))) : h("div", { class: "muted small" }, "No free agents at this position right now.");
    return h("div", { class: "panel", style: { maxHeight: "70vh", overflow: "auto" } },
      h("div", { class: "row", style: { marginBottom: "8px", gap: "10px" } }, h("h3", { style: { margin: 0 } }, "Free agents"), filter, h("div", { class: "spacer" }),
        h("span", { class: "small muted" }, `${T.roster.length}/${S.MAX_ROSTER} players · ${S.fmtMoney(S.capSpace(L))} cap space`)),
      h("div", { class: "small muted", style: { marginBottom: "8px", maxWidth: "760px" } },
        `Every team's payroll has to stay under the ${S.fmtMoney(S.SALARY_CAP)} salary cap. Free agents sign for their asking salary. Players whose contracts run out, and anyone a team releases, land here; other teams sign the best of them in the offseason.`),
      table);
  }

  hub_training(L, rerender) {
    return h("div", null,
      h("div", { class: "muted", style: { marginBottom: "12px", maxWidth: "760px" } }, "Choose this week's practice focus. Focused position groups earn much more XP. Every 100 XP a player improves a key attribute. Young players (24 and under) develop 25% faster."),
      h("div", { class: "grid3" }, S.TRAINING_FOCUS.map((f) => h("div", { class: "card clickable", style: { cursor: "pointer", borderColor: L.training === f.id ? "#ffd23f" : "" }, on: { click: () => { S.setTraining(L, f.id); this.app.saveLeague(); this.audio.ui("click"); rerender(); } } },
        h("div", { style: { fontWeight: 800, fontSize: "16px" } }, f.name, L.training === f.id ? h("span", { class: "gold" }, "  ", icon("check"), " Active") : null),
        h("div", { class: "small muted", style: { marginTop: "4px" } }, f.desc)))));
  }

  hub_leaders(L) {
    const cats = [["pYds", "Passing yards"], ["pTD", "Passing TD"], ["rYds", "Rushing yards"], ["rTD", "Rushing TD"], ["recYds", "Receiving yards"], ["rec", "Receptions"], ["sacks", "Sacks"], ["ints", "Interceptions"], ["tkl", "Tackles"]];
    return h("div", { class: "grid3" }, cats.map(([k, name]) => {
      const list = S.leaders(L, k, 5);
      return h("div", { class: "panel" }, h("h3", null, name),
        list.length ? h("table", { class: "tbl" }, h("tbody", null, list.map((x, i) => h("tr", { class: x.team === L.userTeam ? "me" : "" }, h("td", { class: "muted" }, i + 1), h("td", null, shortName(x.p)), h("td", { class: "small muted" }, S.teamAbbr(L, x.team)), h("td", { class: "num" }, h("b", null, x.v)))))) : h("div", { class: "muted small" }, "No games played yet."));
    }));
  }

  // Be a Pro: career totals, then every season he's played.
  proCareerView(L) {
    const p = S.proPlayer(L), C = S.proCareer(L), A = L.userRecordAllTime;
    const abbrs = (ids) => (ids || []).map((id) => S.teamAbbr(L, id)).join(", ") || "-";
    const past = L.history.slice().reverse();
    const wins = Object.entries(C.awards).map(([a, n]) => `${a}${n > 1 ? ` x${n}` : ""}`).join(", ");
    return h("div", { class: "col" },
      h("div", { class: "panel" }, h("h3", null, `${fullName(p)}'s career`),
        h("div", { style: { fontSize: "17px", fontWeight: 700 } }, statBits(C.stats).join(" · ") || "No stats yet"),
        h("div", { class: "small", style: { marginTop: "8px" } }, `Year ${L.year} · ${C.stats.gp || 0} games · Team record `, h("b", null, `${A.w}-${A.l}${A.t ? "-" + A.t : ""}`)),
        h("div", { class: "small" }, "Championships: ", h("b", { class: "gold" }, C.titles), " ", trophies(C.titles)),
        h("div", { class: "small" }, "Awards: ", wins ? h("b", { class: "gold" }, wins) : h("span", { class: "muted" }, "none yet"))),
      h("div", { class: "panel", style: { overflowX: "auto" } }, h("h3", null, "Season by season"),
        past.length ? h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["Year", "Club", "Age", "OVR", "Record", "Result", "Stats", "Awards"].map((t) => h("th", null, t)))),
          h("tbody", null, past.map((y) => h("tr", null, h("td", null, y.year), h("td", null, abbrs(y.teams)), h("td", null, y.age ?? "-"), h("td", null, y.ovr ?? "-"), h("td", null, y.record),
            h("td", { class: y.result === "Champion" ? "gold" : "" }, y.result), h("td", { class: "small" }, statBits(y.pro).join(" · ") || "No stats"), h("td", { class: "small gold" }, (y.awards || []).join(", "))))))
          : h("div", { class: "muted small" }, "Your first season is underway. Finish it and carry on to Year 2 and beyond.")));
  }

  hub_history(L) {
    if (L.pro) return this.proCareerView(L);
    const A = L.userRecordAllTime;
    const T = S.teamById(L, L.userTeam);
    return h("div", { class: "grid2" },
      h("div", { class: "panel" }, h("h3", null, "Franchise"),
        h("div", null, `All-time record: `, h("b", null, `${A.w}-${A.l}${A.t ? "-" + A.t : ""}`)),
        h("div", null, `Championships: `, h("b", { class: "gold" }, `${T.trophies || 0}`), " ", trophies(T.trophies || 0)),
        h("div", null, `Seasons completed: ${A.seasons}`)),
      h("div", { class: "panel" }, h("h3", null, "Past seasons"),
        L.history.length ? h("table", { class: "tbl" }, h("thead", null, h("tr", null, h("th", null, "Year"), h("th", null, "Record"), h("th", null, "Result"), h("th", null, "Champion"), h("th", null, "MVP"))),
          h("tbody", null, L.history.slice().reverse().map((y) => h("tr", null, h("td", null, y.year), h("td", null, y.record), h("td", { class: y.result === "Champion" ? "gold" : "" }, y.result), h("td", null, S.teamById(L, y.champion)?.name || "-"), h("td", { class: "small" }, y.mvp ? `${y.mvp.name} (${S.teamAbbr(L, y.mvp.team)})` : "-")))))
          : h("div", { class: "muted small" }, "Your first season is underway.")));
  }

  // ---------------------------------------------------------------- draft
  scr_draft() {
    const L = this.app.league;
    if (!L || L.phase !== "draft") { this.show("hub"); return; }
    S.cpuDraftUntilUser(L);
    const pk = S.draftOnClock(L);
    const mine = pk && pk.team === L.userTeam;
    const T = S.teamById(L, L.userTeam);
    const D = L.draft;
    const needs = {};
    for (const pos of ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P"]) {
      const best = T.roster.filter((p) => p.pos === pos).map(overall).sort((a, b) => b - a);
      needs[pos] = best[0] ?? 0;
    }
    const prospects = h("table", { class: "tbl" },
      h("thead", null, h("tr", null, h("th", { class: "wide-only" }, "Rank"), h("th", null, "Pos"), h("th", null, "Name"), h("th", { class: "num" }, "Age"), h("th", null, "Scouted OVR"), h("th", null, "Potential"), h("th", { class: "wide-only" }, "Your best"), h("th"))),
      h("tbody", null, D.prospects.slice(0, 40).map((p, i) => h("tr", null,
        h("td", { class: "muted wide-only" }, i + 1), h("td", null, h("b", null, p.pos)), h("td", null, fullName(p)), h("td", { class: "num" }, p.age),
        h("td", null, `${p.scout.lo}–${p.scout.hi}`), h("td", null, h("b", { class: p.scout.grade.startsWith("A") ? "gold" : "" }, p.scout.grade)),
        h("td", { class: "small muted wide-only" }, `${p.pos} ${needs[p.pos]}`),
        h("td", null, mine ? h("button", { class: "btn small primary", on: { click: () => { S.userDraft(L, p.id); this.audio.ui("confirm"); toast(`You drafted ${p.pos} ${fullName(p)}!`, "good"); this.app.saveLeague(); this.show("draft"); } } }, "Draft") : null)))));
    const log = h("div", { class: "news", style: { maxHeight: "60vh" } }, D.log.slice().reverse().map((x) => h("div", { class: x.team === L.userTeam ? "win" : "" }, `R${x.round} #${x.no} ${S.teamAbbr(L, x.team)}: ${x.pos} ${x.name} (${x.ovr})`)));
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back("Main Menu"), h("h1", null, `Year ${L.year + 1} Draft`), h("div", { class: "spacer" }),
        pk ? h("div", { class: "clock" }, mine ? h("b", { class: "gold" }, `You're on the clock · Round ${pk.round}, pick ${D.cur + 1}`) : `On the clock: ${S.teamName(L, pk.team)}`)
          : h("button", { class: "btn primary", on: { click: () => this.app.startNextSeason() } }, `Start year ${L.year + 1} `, icon("play"))),
      h("div", { class: "grid2", style: { gridTemplateColumns: "2fr 1fr" } },
        h("div", { class: "panel", style: { maxHeight: "70vh", overflow: "auto" } },
          h("div", { class: "row", style: { marginBottom: "8px" } }, h("h3", { style: { margin: 0 } }, "Prospects"), h("div", { class: "spacer" }),
            mine ? h("button", { class: "btn small", on: { click: () => { S.autoDraftUser(L); this.app.saveLeague(); this.show("draft"); } } }, "Auto-pick") : null,
            pk ? h("button", { class: "btn small", on: { click: () => { while (S.draftOnClock(L)) { S.cpuDraftUntilUser(L); if (S.draftOnClock(L)) S.autoDraftUser(L); } this.app.saveLeague(); this.show("draft"); } } }, "Auto-draft rest") : null),
          h("div", { class: "small muted", style: { marginBottom: "6px" } }, "Scouts give an OVR range and a potential grade. Rookies grow fast: high potential players can become stars in 2-3 seasons."),
          prospects),
        h("div", { class: "col" }, h("div", { class: "panel" }, this.difficultyPicker(L)), h("div", { class: "panel" }, h("h3", null, "Draft board"), log), this.expiringPanel(L))));
    this.root.appendChild(el);
    this.keyHandler = (code) => { if (code === "Escape") { this.show("main"); return true; } return false; };
  }

  // Your players in the last year of their deals: re-sign them before the new season or they leave.
  expiringPanel(L) {
    const T = S.teamById(L, L.userTeam);
    const list = T.roster.filter((p) => (p.yrs || 1) <= 1 && !p.rookie).sort((a, b) => overall(b) - overall(a));
    if (!list.length) return null;
    return h("div", { class: "panel", style: { maxHeight: "40vh", overflow: "auto" } },
      h("h3", null, "Expiring contracts"),
      h("div", { class: "small muted", style: { marginBottom: "6px" } }, `These players become free agents when Year ${L.year + 1} starts unless you re-sign them. Cap space: ${S.fmtMoney(S.capSpace(L))}.`),
      h("table", { class: "tbl" }, h("tbody", null, list.map((p) => {
        const R = S.resignInfo(L, p);
        return h("tr", null, h("td", null, p.pos), h("td", null, shortName(p)), h("td", { class: "num" }, ovrBadge(overall(p))), h("td", { class: "num small" }, p.age),
          h("td", null, h("button", { class: "btn small", disabled: !R.ok, title: R.why, on: { click: () => {
            if (S.resignPlayer(L, p.id)) { this.audio.ui("confirm"); this.app.saveLeague(); this.show("draft"); }
          } } }, `${R.yrs}y ${S.fmtMoney(R.sal)}`)));
      }))));
  }

  // ---------------------------------------------------------------- postgame
  scr_post(info) {
    const m = info.match;
    const u = m.userTeam;
    const T0 = m.teams[0], T1 = m.teams[1];
    const won = m.winner === u, tie = m.winner === -1;
    const title = won ? "VICTORY" : tie ? "TIE GAME" : "DEFEAT";
    const sc = (t, i) => h("div", { class: "center" }, logo(t.def, 90), h("div", { style: { fontWeight: 800 } }, `${t.def.city} ${t.def.name}`), h("div", { class: "s", style: { color: m.winner === i ? "#ffd23f" : "" } }, t.score));
    const qs = (t) => [0, 1, 2, 3].map((i) => t.qScores[i] ?? 0).concat(m.quarter > 4 ? [t.qScores[4] ?? 0] : []);
    const qTable = h("table", { class: "tbl", style: { maxWidth: "420px", margin: "0 auto" } },
      h("thead", null, h("tr", null, h("th"), ...["1", "2", "3", "4"].concat(m.quarter > 4 ? ["OT"] : []).map((q) => h("th", { class: "num" }, q)), h("th", { class: "num" }, "T"))),
      h("tbody", null, [T1, T0].map((t) => h("tr", null, h("td", null, t.abbr), ...qs(t).map((v) => h("td", { class: "num" }, v)), h("td", { class: "num" }, h("b", null, t.score))))));
    const st = (k) => [T0.stats[k], T1.stats[k]];
    const rows = [
      ["First downs", st("firstDowns")], ["Total yards", st("totYds")], ["Passing", st("passYds")], ["Rushing", st("rushYds")],
      ["3rd down", [`${T0.stats.thirdConv}/${T0.stats.thirdAtt}`, `${T1.stats.thirdConv}/${T1.stats.thirdAtt}`]],
      ["Turnovers", st("turnovers")], ["Sacks", st("sacks")], ["Penalties", [`${T0.stats.penalties}-${T0.stats.penYds}`, `${T1.stats.penalties}-${T1.stats.penYds}`]],
      ["Time of poss.", [fmtClock(T0.stats.top), fmtClock(T1.stats.top)]],
    ];
    const statTable = h("table", { class: "tbl statcmp" }, h("thead", null, h("tr", null, h("th", null, T1.abbr), h("th", { class: "center" }, "Team stats"), h("th", { class: "num" }, T0.abbr))),
      h("tbody", null, rows.map(([n, v]) => h("tr", null, h("td", null, String(v[1])), h("td", { class: "center muted" }, n), h("td", { class: "num" }, String(v[0]))))));
    // top performers
    const perf = [];
    const roster = new Map();
    for (const t of m.teams) for (const p of t.def.roster) roster.set(p.id, p);
    for (const [pid, s] of m.pstats) {
      const p = roster.get(pid);
      if (!p) continue;
      const abbr = m.teams[s.team].abbr;
      if (s.pAtt) perf.push({ v: s.pYds / 25 + s.pTD * 4 - s.pInt * 2, t: `${p.pos} ${shortName(p)} (${abbr}): ${s.pCmp}/${s.pAtt}, ${s.pYds} yds, ${s.pTD} TD${s.pInt ? `, ${s.pInt} INT` : ""}` });
      if (s.rAtt >= 3) perf.push({ v: s.rYds / 10 + s.rTD * 6, t: `${p.pos} ${shortName(p)} (${abbr}): ${s.rAtt} car, ${s.rYds} yds${s.rTD ? `, ${s.rTD} TD` : ""}` });
      if (s.rec) perf.push({ v: s.recYds / 10 + s.recTD * 6, t: `${p.pos} ${shortName(p)} (${abbr}): ${s.rec} rec, ${s.recYds} yds${s.recTD ? `, ${s.recTD} TD` : ""}` });
      if (s.sacks || s.ints || s.tkl >= 4) perf.push({ v: s.sacks * 4 + s.ints * 5 + s.tkl * 0.6 + s.defTD * 6, t: `${p.pos} ${shortName(p)} (${abbr}): ${s.tkl} tkl${s.sacks ? `, ${s.sacks} sck` : ""}${s.ints ? `, ${s.ints} INT` : ""}` });
      if (s.fgA) perf.push({ v: s.fgM * 2.5, t: `K ${shortName(p)} (${abbr}): ${s.fgM}/${s.fgA} FG${s.fgLong ? `, long ${s.fgLong}` : ""}` });
    }
    perf.sort((a, b) => b.v - a.v);
    // Be a Pro: your player's line
    const me = m.pro ? m.proPlayer() : null;
    let proPanel = null;
    if (me) {
      const s0 = m.pstats.get(me.id);
      const bits = [];
      if (s0) {
        if (s0.pAtt) bits.push(`${s0.pCmp}/${s0.pAtt} passing, ${s0.pYds} yds, ${s0.pTD} TD, ${s0.pInt} INT`);
        if (s0.rAtt) bits.push(`${s0.rAtt} carries, ${s0.rYds} yds, ${s0.rTD} TD`);
        if (s0.rec || s0.tgt) bits.push(`${s0.rec} catches on ${s0.tgt} targets, ${s0.recYds} yds, ${s0.recTD} TD`);
        if (s0.tkl || s0.sacks || s0.ints || s0.pd) bits.push(`${s0.tkl} tackles, ${s0.sacks} sacks, ${s0.ints} INT, ${s0.pd} passes defended`);
        if (s0.fgA || s0.xpA) bits.push(`FG ${s0.fgM}/${s0.fgA}, XP ${s0.xpM}/${s0.xpA}`);
        if (s0.punts) bits.push(`${s0.punts} punts, ${s0.puntYds} yds`);
        if (s0.kr || s0.pr) bits.push(`${s0.kr + s0.pr} returns, ${s0.krYds + s0.prYds} yds`);
      }
      const xf = m.xfState?.[me.id];
      proPanel = h("div", { class: "panel", style: { maxWidth: "760px", margin: "12px auto 0" } },
        h("h3", null, `Your pro: ${me.pos} #${me.num} ${me.first} ${me.last}`),
        bits.length ? bits.map((b) => h("div", { class: "small" }, b)) : h("div", { class: "small muted" }, "A quiet game: no stats this time."),
        xf ? h("div", { class: "small", style: { marginTop: "6px" } }, h("span", { class: "gold" }, `X-Factor ${XFACTORS[xf.id].name}`), xf.on ? ": finished the game in the zone." : ": not in the zone at the final whistle.") : null);
    }
    const R = info.rewards;
    const xpPanel = R ? h("div", { class: "panel" }, h("h3", null, "Coach XP"),
      R.items.map((it) => h("div", { class: "xpline" }, h("span", null, it.label), h("b", { class: it.xp >= 0 ? "gold" : "red" }, `${it.xp >= 0 ? "+" : ""}${it.xp}`))),
      h("div", { class: "xpline", style: { borderTop: "1px solid rgba(255,255,255,.15)", marginTop: "6px", paddingTop: "6px" } }, h("b", null, "TOTAL"), h("b", { class: "gold" }, `+${R.xp} XP`)),
      (() => { const lp = levelProgress(this.profile); return h("div", { style: { marginTop: "10px" } }, h("div", { class: "small muted" }, `Coach level ${lp.level} · ${lp.xp}/${lp.need}`), h("div", { class: "xpbar" }, h("div", { style: { width: `${lp.pct * 100}%` } }))); })(),
      R.levelUps.length ? h("div", { class: "levelup" }, `LEVEL UP! Now coach level ${R.levelUps[R.levelUps.length - 1]}`) : null,
      R.unlocked.map((u) => h("div", { class: "small gold" }, icon("unlock"), ` Unlocked: ${u.name}`)),
      R.achievements.map((a) => h("div", { class: "ach", style: { marginTop: "6px" } }, h("span", { class: "i" }, icon(a.icon)), h("div", null, h("b", null, a.name), h("div", { class: "small muted" }, a.desc))))) : null;
    const pointsPanel = info.points ? this.pointsPanel(info.points) : null;
    const buttons = [];
    if (info.mode === "season") buttons.push(h("button", { class: "btn primary", on: { click: () => this.show("hub") } }, "Continue to season ", icon("play")));
    else if (info.mode === "online") {
      if (this.app.room) buttons.push(h("button", { class: "btn primary", on: { click: () => this.app.backToLobby() } }, "Play again"));
      buttons.push(h("button", { class: "btn", on: { click: () => { this.app.leaveOnline(); this.app.startAttract(); this.show("main"); } } }, "Main menu"));
    } else {
      buttons.push(h("button", { class: "btn primary", on: { click: () => this.app.rematch() } }, "Rematch"));
      buttons.push(h("button", { class: "btn", on: { click: () => this.show("quick") } }, "New quick game"));
      buttons.push(h("button", { class: "btn", on: { click: () => this.show("main") } }, "Main menu"));
    }
    const el = h("div", { class: "screen full post" },
      h("div", { class: "center" }, h("h1", { class: won ? "gold" : tie ? "" : "red", style: { fontSize: "54px" } }, title),
        info.subtitle ? h("div", { class: "muted" }, info.subtitle) : null),
      h("div", { class: "finalscore" }, sc(T1, 1), h("div", { class: "vs" }, m.ot ? "OT" : "FINAL"), sc(T0, 0)),
      qTable,
      pointsPanel,
      proPanel,
      h("div", { class: "grid3", style: { marginTop: "16px", gridTemplateColumns: "1.1fr 1fr 1fr" } },
        h("div", { class: "panel" }, statTable),
        h("div", { class: "panel" }, h("h3", null, "Top performers"), perf.slice(0, 7).map((p) => h("div", { class: "small", style: { padding: "4px 0", borderBottom: "1px solid rgba(255,255,255,.05)" } }, p.t))),
        xpPanel || h("div")),
      h("div", { class: "row", style: { justifyContent: "center", marginTop: "16px" } }, buttons));
    this.root.appendChild(el);
    this.keyHandler = (code) => { if (code === "Enter") { buttons[0].click(); return true; } return false; };
  }

  // Football points: what this game added to the leaderboard (see engine/points.js).
  pointsPanel(p) {
    const signed = (n) => `${n < 0 ? "-" : "+"}${Math.abs(n).toLocaleString("en-US")}`;
    const line = (label, value, cls) => h("div", { class: "xpline" }, h("span", null, label), h("b", { class: cls }, value));
    const status = h("div", { class: "small muted", role: "status" }, "Adding to the leaderboard...");
    p.saved.then((r) => {
      status.textContent = r.status === "saved" ? `Leaderboard total: ${r.points.toLocaleString("en-US")} points.`
        : r.status === "signed-out" ? "Sign in to earn points on the leaderboard."
        : "Couldn't add this game to the leaderboard.";
    });
    return h("div", { class: "panel", style: { maxWidth: "420px", margin: "12px auto 0" } },
      h("h3", null, "Football points"),
      line("Your score", signed(p.score), "gold"),
      line("Point differential", signed(p.diff), p.diff < 0 ? "red" : "gold"),
      line(`${p.difficulty} difficulty`, `x${p.mult}`, "gold"),
      h("div", { class: "xpline", style: { borderTop: "1px solid rgba(255,255,255,.15)", margin: "6px 0", paddingTop: "6px" } }, h("b", null, "TOTAL"), h("b", { class: "gold" }, signed(p.total))),
      status);
  }

  // ---------------------------------------------------------------- profile
  scr_profile() {
    const P = this.profile;
    const lp = levelProgress(P);
    const C = P.career;
    const R = P.records;
    const rec = (n, r, fmt) => h("tr", null, h("td", { class: "muted" }, n), h("td", null, r ? h("b", null, fmt ? fmt(r) : r.v) : "—"), h("td", { class: "small muted" }, r ? `vs ${r.vs} · ${r.when}` : ""));
    const got = Object.keys(P.achievements).length;
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back("Main Menu"), h("h1", null, "Coach Profile")),
      h("div", { class: "grid3" },
        h("div", { class: "panel" }, h("h3", null, "Coach"),
          h("div", { style: { fontFamily: "var(--head)", fontSize: "46px" } }, `Level ${lp.level}`),
          h("div", { class: "xpbar" }, h("div", { style: { width: `${lp.pct * 100}%` } })),
          h("div", { class: "small muted", style: { marginTop: "4px" } }, `${lp.xp} / ${lp.need} XP · ${P.totalXp} total XP`),
          h("table", { class: "tbl", style: { marginTop: "12px" } }, h("tbody", null,
            h("tr", null, h("td", { class: "muted" }, "Games"), h("td", null, C.games)),
            h("tr", null, h("td", { class: "muted" }, "Record"), h("td", null, `${C.wins}-${C.losses}${C.ties ? "-" + C.ties : ""}`)),
            h("tr", null, h("td", { class: "muted" }, "Points for / against"), h("td", null, `${C.pf} / ${C.pa}`)),
            h("tr", null, h("td", { class: "muted" }, "Championships"), h("td", null, `${C.titles} `, trophies(Math.min(C.titles, 10)))),
            h("tr", null, h("td", { class: "muted" }, "Pass TD / yards"), h("td", null, `${C.passTD} / ${C.passYds}`)),
            h("tr", null, h("td", { class: "muted" }, "Rush yards"), h("td", null, C.rushYds)),
            h("tr", null, h("td", { class: "muted" }, "Sacks / INTs"), h("td", null, `${C.sacks} / ${C.ints}`))))),
        h("div", { class: "panel" }, h("h3", null, "Records"),
          h("table", { class: "tbl" }, h("tbody", null,
            rec("Most points", R.mostPoints), rec("Biggest win", R.biggestWin, (r) => `${r.score} (+${r.v})`), rec("Longest TD", R.longestTD, (r) => `${r.v} yds`),
            rec("Pass yards (game)", R.mostPassYds), rec("Rush yards (game)", R.mostRushYds))),
          h("h3", { style: { marginTop: "14px" } }, "Recent games"),
          P.recent.length ? P.recent.slice(0, 8).map((g) => h("div", { class: "small" }, h("b", { style: { color: g.res === "W" ? "#4cd685" : g.res === "L" ? "#ff5a3c" : "" } }, g.res), ` ${g.us}-${g.them} vs ${g.vs} `, h("span", { class: "muted" }, `(${g.mode}, ${g.when})`))) : h("div", { class: "small muted" }, "No games yet.")),
        h("div", { class: "panel" }, h("h3", null, "Unlocks"),
          UNLOCKS.map((u) => h("div", { class: "small", style: { padding: "4px 0", opacity: P.level >= u.level ? 1 : 0.5 } }, icon(P.level >= u.level ? "unlock" : "lock"), " ", h("b", null, `Lv ${u.level}`), ` · ${u.name}`)))),
      h("h3", { style: { marginTop: "18px" } }, `Achievements · ${got}/${ACHIEVEMENTS.length}`),
      h("div", { class: "grid3" }, ACHIEVEMENTS.map((a) => h("div", { class: "ach" + (P.achievements[a.id] ? "" : " locked") }, h("span", { class: "i" }, icon(a.icon)),
        h("div", null, h("b", null, a.name), h("div", { class: "small muted" }, `${a.desc} · ${a.xp} XP`))))));
    this.root.appendChild(el);
    this.keyHandler = (code) => { if (code === "Escape") { this.show("main"); return true; } return false; };
  }

  // ---------------------------------------------------------------- settings
  settingsPanel(onChange) {
    const P = this.profile;
    const st = P.settings;
    const save = () => { saveProfile(P); this.app.applySettings(); onChange?.(); };
    const range = (key, min, max, step) => {
      const i = h("input", { type: "range", min, max, step, value: st[key], on: { input: (e) => { st[key] = parseFloat(e.target.value); save(); } } });
      return i;
    };
    // custom camera sliders: moving one switches the camera to Custom so you see the change
    const camRange = (key, min, max, step) => h("input", { type: "range", min, max, step, value: st[key] ?? DEFAULT_SETTINGS[key], "aria-label": key,
      on: { input: (e) => {
        st[key] = parseFloat(e.target.value); st.camera = "custom"; save();
        for (const b of camSeg.children) b.classList.toggle("on", b === camSeg.lastChild);
      } } });
    const camSeg = seg([{ id: "behind", name: "Behind play" }, { id: "broadcast", name: "Broadcast" }, { id: "high", name: "All-22 high" }, { id: "custom", name: "Custom" }], st.camera, (v) => { st.camera = v; save(); }, { audio: this.audio });
    const yesno = (key) => seg([{ id: true, name: "On" }, { id: false, name: "Off" }], st[key], (v) => { st[key] = v; save(); }, { audio: this.audio });
    const fieldOpts = FIELD_STYLES.map((f) => ({ id: f.id, name: f.name, disabled: f.unlock && !isUnlocked(P, f.unlock), title: f.unlock && !isUnlocked(P, f.unlock) ? `Unlock at coach level ${UNLOCKS.find((u) => u.id === f.unlock).level}` : "" }));
    const ballOpts = [{ id: "none", name: "Standard" }, { id: "trail", name: "Comet trail", disabled: !isUnlocked(P, "ball_trail") }, { id: "gold", name: "Golden", disabled: !isUnlocked(P, "gold_ball") }];
    return h("div", { class: "settings" }, h("div", { class: "panel" },
      h("h3", null, "Audio"),
      h("div", { class: "opt" }, h("label", null, "Volume"), range("volume", 0, 1, 0.05)),
      h("div", { class: "opt" }, h("label", null, "Commentators"), seg([{ id: "voice", name: "Voices and captions" }, { id: "text", name: "Captions only" }, { id: "off", name: "Off" }], st.commentary, (v) => { st.commentary = v; save(); }, { audio: this.audio })),
      h("div", { class: "opt" }, h("label", null, "Commentator volume"), range("commentaryVol", 0, 1, 0.05)),
      h("div", { class: "small muted", style: { margin: "10px 0 0" } }, "The commentators use the voices built into your device, so they sound different from one device to another. If yours has none, you still get the captions.")), h("div", { class: "panel" },
      h("h3", null, "Gameplay"),
      h("div", { class: "opt" }, h("label", null, "Default difficulty"), seg(DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, disabled: d.id === 3 && !isUnlocked(P, "legend") })), st.difficulty, (v) => { st.difficulty = v; save(); }, { audio: this.audio })),
      h("div", { class: "opt" }, h("label", null, "Default quarter"), seg(QTRS, st.quarterMin, (v) => { st.quarterMin = v; save(); }, { audio: this.audio })),
      h("div", { class: "opt" }, h("label", null, "Route preview"), yesno("showRoutes")),
      h("div", { class: "opt" }, h("label", null, "Control hints"), yesno("hints")),
      h("div", { class: "opt" }, h("label", null, "Auto-switch (D)"), yesno("autoSwitch")),
      h("div", { class: "opt" }, h("label", null, "Minimap"), yesno("minimap"))), h("div", { class: "panel" },
      h("h3", null, "Camera"),
      h("div", { class: "opt" }, h("label", null, "Camera"), camSeg),
      h("div", { class: "opt" }, h("label", null, "Defense view"), seg([{ id: "facing", name: "Face the offense" }, { id: "chase", name: "Same as offense" }], st.defenseView, (v) => { st.defenseView = v; save(); }, { audio: this.audio })),
      h("div", { class: "small muted", style: { margin: "10px 0" } }, "Face the offense: look at the quarterback from behind your defense. Same as offense: look downfield, so you run forward to chase the runner, and the camera follows your player and then the pass. Broadcast always stays on the sideline."),
      h("div", { class: "small muted", style: { margin: "10px 0" } }, "Custom camera: pick Custom above, then set it up here. Moving a slider switches to Custom. The angle goes from behind the play to the sideline."),
      h("div", { class: "opt" }, h("label", null, "Custom height"), camRange("camHeight", 3, 45, 0.5)),
      h("div", { class: "opt" }, h("label", null, "Custom distance"), camRange("camDist", 4, 45, 0.5)),
      h("div", { class: "opt" }, h("label", null, "Custom angle"), camRange("camAngle", 0, 90, 1))), h("div", { class: "panel" },
      h("h3", null, "Graphics"),
      h("div", { class: "opt" }, h("label", null, "Quality"), seg([{ id: "low", name: "Low" }, { id: "medium", name: "Medium" }, { id: "high", name: "High" }], st.quality, (v) => { st.quality = v; save(); }, { audio: this.audio })),
      h("div", { class: "opt" }, h("label", null, "Shadows"), yesno("shadows")),
      h("div", { class: "opt" }, h("label", null, "Field style"), seg(fieldOpts, st.fieldStyle, (v) => { st.fieldStyle = v; save(); }, { audio: this.audio })),
      h("div", { class: "opt" }, h("label", null, "Football"), seg(ballOpts, st.ballFx, (v) => { st.ballFx = v; save(); }, { audio: this.audio }))));
  }

  scr_settings() {
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back("Main Menu"), h("h1", null, "Settings")),
      this.settingsPanel(),
      h("div", { class: "row", style: { marginTop: "16px" } },
        h("button", { class: "btn danger", on: { click: async () => {
          if (!(await confirmModal("Reset everything?", "Reset your coach profile AND delete your season save? This cannot be undone.", { ok: "Reset", danger: true }))) return;
          const old = loadSeason();
          if (old) deleteLogos(uploadedLogoOf(S.teamById(old, old.userTeam)));
          deleteLogos(...(this.profile.customTeams || []).map((c) => uploadedLogoOf(c.identity)));
          this.app.profile = resetProfile();
          deleteSeason();
          this.app.league = null;
          this.app.applySettings();
          toast("Profile reset.", "bad");
          this.show("main");
        } } }, "Reset profile & saves")));
    this.root.appendChild(el);
    this.keyHandler = (code) => { if (code === "Escape") { this.show("main"); return true; } return false; };
  }

  // ---------------------------------------------------------------- help
  helpContent() {
    const K = (k) => h("kbd", null, k);
    const KI = (n) => h("kbd", { "aria-label": `${n} arrow` }, icon(n));
    const row = (keys, text) => h("tr", null, keys.length ? h("td", { class: "keys" }, keys) : null, h("td", { colspan: keys.length ? null : "2" }, text));
    const touch = h("div", { class: "help touch-only" },
      h("h3", null, "Touch controls"),
      h("table", null, h("tbody", null,
        row([K("Stick")], "Put your left thumb anywhere on the left half of the field and slide to run. Push all the way out to sprint"),
        row([K("Snap")], "Start the play. On a pass play, tap a receiver's number first to change his route"),
        row([K("Audible")], "Before the snap, change to another play from the same formation"),
        row([K("Throw")], "Throw to the most open receiver"),
        row([K("1"), "–", K("5")], "Throw to that receiver, or tap him on the field. Tap for a bullet, hold and let go for a lob"),
        row([K("Pump")], "Fake a throw. Throw away gets rid of the ball"),
        row([K("Juke")], "Cut left or right with the ball. Spin, stiff arm and dive also shake tacklers; slide gives yourself up safely"),
        row([K("Tackle")], "Dive at the runner when he's close; when he's far, take over the defender nearest the ball"),
        row([K("Switch")], "Take over another defender, or tap one of your players"),
        row([K("Kick")], "Aim with the stick, hold to build power, let go to kick"),
        row([K("Jump")], "Go up for a pass in the air, or to block a kick"))));
    return h("div", null, touch, h("div", { class: "help grid2 keyhelp" },
      h("div", null,
        h("h3", null, "Before the snap"),
        h("table", null, h("tbody", null,
          row([KI("up"), KI("down"), KI("left"), KI("right")], "Browse plays · Q/E change formation · F flip · R tempo · G coach pick"),
          row([K("SPACE")], "Snap the ball (offense)"),
          row([K("1"), "–", K("5"), " then ", K("W"), K("A"), K("S"), K("D"), K("B")], "Hot route: W go, S curl/stop, A/D in/out, B block"),
          row([K("N")], "Audible: change to another play from the same formation (LB on a gamepad). The play clock keeps running"),
          row([K("TAB"), K("C")], "Switch defender (defense)"),
          row([K("T")], "Timeout. Called at the line, it sends both teams back to the huddle to pick a new play"),
          row([K("V")], "Change camera (Behind, Broadcast, All-22, Custom). Pick your defense view in Settings"),
          row([K("U")], "Full screen on or off (or use the button in the bottom right corner)"))),
        h("h3", { style: { marginTop: "12px" } }, "Passing"),
        h("table", null, h("tbody", null,
          row([K("SPACE")], "Throw to the most open receiver (his number pulses)"),
          row([K("1"), "–", K("5")], "Throw to that receiver: tap = bullet, hold = lob over coverage"),
          row([K("G")], "Pump fake toward the receiver you're steering at (or facing). Defenders may bite"),
          row([K("X")], "Throw the ball away"),
          row([K("W"), K("A"), K("S"), K("D")], "Move in the pocket / scramble"))),
        h("h3", { style: { marginTop: "12px" } }, "Kicking"),
        h("table", null, h("tbody", null,
          row([K("A"), K("D")], "Aim (the arrow on the field shows where)"),
          row([K("SPACE")], "Hold to build power, let go to kick. Power drops again if you hold too long. Or tap once to start and tap again to kick."),
          row([K("O")], "Toggle onside kick (kickoffs)"),
          row([K("SPACE")], "On defense against a punt or field goal: jump to block the kick. Get close to the kicker first"))),
        h("h3", { style: { marginTop: "12px" } }, "X-Factors"),
        h("table", null, h("tbody", null,
          row([], "A team's best players are X-Factors: before the snap they have an X on the grass under them. Each one has his own way to get in the zone, like a receiver catching two passes for 10+ yards. The X then glows and his zone ability works on every play until he's knocked out of it, like a quarterback by a sack"),
          row([], "Superstars have a star under them. Their abilities, and an X-Factor's two extra ones, are always on"),
          row([], "Pause the game and pick X-Factors to see what every star does, how he gets in the zone and how to knock him out"))),
        h("h3", { style: { marginTop: "12px" } }, "Be a Pro"),
        h("table", null, h("tbody", null,
          row([], "Pick a player from any club, or create your own, and play his whole career, season after season. Spend skill points to make him better, and ask for a trade from My Player if you want a new club. A gold ring marks him when he's on the field, and you watch from the sideline when he's off it. The CPU plays everyone else and calls the plays unless he's the quarterback")))),
      h("div", null,
        h("h3", null, "Ball carrier"),
        h("table", null, h("tbody", null,
          row([K("W"), K("A"), K("S"), K("D")], "Run"),
          row([K("SHIFT")], "Sprint (drains energy)"),
          row([K("Q"), K("E")], "Juke left / right"),
          row([K("R")], "Spin move"),
          row([K("F")], "Stiff-arm"),
          row([K("SPACE")], "Dive for extra yards"),
          row([K("X")], "Slide / give yourself up · fair catch on punts and kickoffs"))),
        h("h3", { style: { marginTop: "12px" } }, "Catching"),
        h("table", null, h("tbody", null,
          row([], "When you throw, you take over the receiver and he runs to the ball on his own. Steer him if you want."),
          row([K("SPACE")], "Jump for the ball while it's in the air"),
          row([], "A tipped pass is still live: get under it and anyone can catch it, offense or defense"),
          row([], "A green \"CAUGHT!\" and a green ring mean your player has it; he keeps running upfield until you steer."))),
        h("h3", { style: { marginTop: "12px" } }, "Defense"),
        h("table", null, h("tbody", null,
          row([], "Your defender plays his position on his own until you move him, and tackles happen when he reaches the runner."),
          row([K("SPACE")], "Tackle: dives at the runner when he's close; when he's far, switches you to the defender nearest the ball. Jumps for a pass in the air."),
          row([K("TAB")], "Switch to the defender nearest the ball (also happens on its own on handoffs and when you're stuck on a blocker)"),
          row([K("SHIFT")], "Sprint / pursue"),
          row([K("F")], "Hit stick (big hit, more fumbles, risk missing)"))),
        h("h3", { style: { marginTop: "12px" } }, "Mouse"),
        h("table", null, h("tbody", null,
          row([], "Click the field before the play: snap the ball (offense)"),
          row([], "Click a receiver (or his number) as QB: throw to him. Quick click = bullet, hold then let go = lob"),
          row([], "Hold the left button on the field: your player runs toward the pointer (full speed when it's far)"),
          row([], "Click one of your defenders: take him over (before or during the play)"),
          row([], "Right-click: same as SPACE (snap, throw to the open man, dive, tackle)"))),
        h("h3", { style: { marginTop: "12px" } }, "General"),
        h("table", null, h("tbody", null,
          row([K("ESC"), K("P")], "Pause"),
          row([K("Y")], "Instant replay of the last play"),
          row([K("H")], "This help"))),
        h("div", { class: "small muted", style: { marginTop: "10px" } }, "Gamepad: left stick move, A action/snap, B spin, X slide/throw-away, Y stiff-arm, RB switch, RT sprint, right stick jukes. When passing A/B/X/Y/RB throw to receivers 1-5, L3 pump fakes."))));
  }

  // ---------------------------------------------------------------- tutorial lessons
  scr_tutorial() {
    const done = this.profile.tutorial || {};
    const buttons = LESSONS.map((L, i) => h("button", { class: "mbtn", on: { click: () => { this.audio.ui("confirm"); this.app.startTutorial(L.id); } } },
      h("span", { class: "ico" }, done[L.id] ? h("span", { class: "gold" }, icon("check")) : h("span", { class: "tut-num" }, i + 1)),
      h("span", null, L.title, h("small", null, `${L.sub}${done[L.id] ? " · Done" : ""}`))));
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back("Main Menu"), h("h1", null, "Tutorial")),
      h("div", { class: "small muted", style: { maxWidth: "560px", marginBottom: "16px", lineHeight: 1.6 } },
        "Each lesson puts you on the field with a checklist. Do each thing in a real play and the game checks it off. Finish every goal to complete the lesson. Big instructions on the field show what to press."),
      h("div", { class: "menu" }, buttons));
    this.root.appendChild(el);
    this.menuNav(buttons);
    const nav = this.keyHandler;
    this.keyHandler = (code) => { if (code === "Escape") { this.show("main"); return true; } return nav(code); };
  }

  scr_help() {
    const el = h("div", { class: "screen full" },
      h("div", { class: "topbar" }, this.back("Main Menu"), h("h1", null, "How to Play"),
        h("button", { class: "btn primary", style: { marginLeft: "auto" }, on: { click: () => { this.audio.ui("confirm"); this.show("tutorial"); } } }, "Try the tutorial ", icon("right"))),
      h("div", { class: "panel" }, this.helpContent()),
      h("div", { class: "panel", style: { marginTop: "14px" } }, h("h3", null, "Tips"),
        h("ul", { class: "small", style: { margin: 0, paddingLeft: "18px", lineHeight: 1.8 } },
          h("li", null, "Receiver icons pulse when that receiver is open (hints on). Read the safeties before you throw deep."),
          h("li", null, "Lob passes beat tight man coverage; bullets fit into zone windows. Throwing across your body is less accurate."),
          h("li", null, "Linebackers read run plays: play-action and counters make them pay for guessing."),
          h("li", null, "On defense, control a linebacker or safety. Diving tackles are sure but you'll stay down if you miss."),
          h("li", null, "Wind and weather affect kicks and ball security. Check the wind indicator before long field goals."),
          h("li", null, "Quick, season and Be a Pro games earn Football points for the leaderboard: 25 for each point you score, plus or minus 25 for each point you win or lose by, times the difficulty (Rookie x0.5, Pro x1, All-Pro x1.5, Legend x2)."),
          h("li", null, "Win games to earn coach XP: level up to unlock trick plays, Legend difficulty and new fields."))));
    this.root.appendChild(el);
    this.keyHandler = (code) => { if (code === "Escape") { this.show("main"); return true; } return false; };
  }
}

const lowFirst = (s) => s[0].toLowerCase() + s.slice(1);

// A star's X-Factor and abilities, for his player card.
function starBox(team, p, proId) {
  const s = starsOf(team, proId)[p.id];
  if (!s) return null;
  const X = s.id && XFACTORS[s.id];
  return h("div", null, h("h3", { style: { marginTop: "12px" } }, X ? "X-Factor" : "Superstar"),
    X ? h("div", { class: "small" }, h("span", { class: "xf-on" }, icon("xf"), ` ${X.name}`), ` · ${X.desc}`) : null,
    X ? h("div", { class: "small muted" }, `Gets in the zone: ${lowFirst(X.how)} (${X.need}). Knocked out: ${lowFirst(X.out)}.`) : null,
    s.ab.map((id) => h("div", { class: "small", style: { marginTop: "3px" } }, h("span", { class: "xf-super" }, icon("star")), ` ${ABILITIES[id].name} · ${ABILITIES[id].desc} (always on)`)));
}

function nextUnlock(profile) {
  const u = UNLOCKS.find((x) => x.level > profile.level);
  return u ? `${u.name} (Lv ${u.level})` : null;
}

function pickWeather() {
  const r = Math.random();
  return r < 0.45 ? "clear" : r < 0.65 ? "cloudy" : r < 0.8 ? "rain" : r < 0.9 ? "snow" : "wind";
}

export { xpForLevel };

function trophies(n) {
  return h("span", { class: "gold" }, Array.from({ length: n }, () => icon("trophy")));
}

// "Play game", or "Resume game · Q3 5:12 · 3-28" when a game was saved partway through
function resumeLabel(live) {
  if (!live?.snap) return "Play game ";
  const sn = live.snap;
  const q = sn.quarter > 4 ? "OT" : `Q${sn.quarter}`;
  const clock = `${Math.floor(sn.clock / 60)}:${String(Math.floor(sn.clock % 60)).padStart(2, "0")}`;
  return `Resume game · ${q} ${clock} · ${live.home} ${sn.teams[0].score}, ${live.away} ${sn.teams[1].score} `;
}

// A player's stats (a season's or a game's) as short lines.
function statBits(s) {
  const out = [];
  if (!s) return out;
  const n = (k) => s[k] || 0;
  if (n("pAtt")) out.push(`${n("pCmp")}/${n("pAtt")}, ${n("pYds")} yds, ${n("pTD")} TD, ${n("pInt")} INT`);
  if (n("rAtt")) out.push(`${n("rAtt")} rush, ${n("rYds")} yds, ${n("rTD")} TD`);
  if (n("rec")) out.push(`${n("rec")} rec, ${n("recYds")} yds, ${n("recTD")} TD`);
  if (n("tkl") || n("sacks") || n("ints")) out.push(`${n("tkl")} tkl, ${n("sacks")} sck, ${n("ints")} INT`);
  if (n("fgA") || n("xpA")) out.push(`FG ${n("fgM")}/${n("fgA")}, XP ${n("xpM")}/${n("xpA")}`);
  if (n("punts")) out.push(`${n("punts")} punts, ${(n("puntYds") / n("punts")).toFixed(1)} avg`);
  return out;
}
