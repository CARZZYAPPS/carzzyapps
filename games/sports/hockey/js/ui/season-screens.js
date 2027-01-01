// Season and Be a Pro screens: setup, and the hub with its tabs (games, table, roster, lines, trades, free agents, leaders, history, draft).
import { h, mount, toast, ovrColor, ovrBadge, confirmModal } from "../../../football/js/ui/dom.js";
import { icon } from "../../../football/js/ui/icons.js";
import { logo } from "../../../football/js/ui/team-editor.js";
import { clubTile, clubBar, duelColors } from "../../../football/js/ui/team-picker.js";
import { leagueTeam, rivals } from "../engine/leagues.js";
import { validatePlayerName, tidyName, PLAYER_NAME_MAX } from "../../../football/js/engine/names.js";
import { setLook, heightLabel, lookOf } from "../../../football/js/engine/looks.js";
import { openLookEditor, lookEditorOpen } from "../../../football/js/ui/look-editor.js";
import { TEAMS, POSITIONS, POS_NAMES, DIFFICULTIES, ATTR_NAMES, KEY_ATTRS, ATTRS, STARS, starOf, overall, fullName, shortName, lineupOf, teamRatings, letterOf, setLetter, LETTER_NAMES } from "../engine/data.js";
import { loadSeason, loadLeagues } from "../engine/progress.js";
import { TeamLook, PlayerModel } from "../render/players.js";
import * as S from "../engine/season.js";
import { Screens, PERIODS, SHOWN_ON, NEW_LOOK, leagueLooks } from "./screens.js";

const STANDING = { act: null, wind: -1, down: 0, dekeT: 0, dekeDir: 0, blockT: 0, fell: 0, on: true, k: 0, holdHigh: false, sprint: false };
// the equipment he can pick in the look editor
const gearFor = (pos) => (pos === "G" ? ["hHelmet", "hPads", "hSkates", "hStick", "hTape"] : ["hVisor", "hHelmet", "hGloves", "hSocks", "hSkates", "hStick", "hTape"]);
const COLS = [["gp", "GP"], ["g", "G"], ["a", "A"], ["pts", "PTS"], ["pm", "+/-"], ["sog", "SOG"], ["hit", "HIT"], ["blk", "BLK"], ["pim", "PIM"]];
const GCOLS = [["gp", "GP"], ["w", "W"], ["svp", "SV%"], ["gaa", "GA/G"], ["so", "SO"]];
const statOf = (s, k) => (!s ? 0 : k === "pts" ? s.g + s.a : k === "svp" ? (s.sa ? (s.sv / s.sa).toFixed(3).replace(/^0/, "") : "–") : k === "gaa" ? (s.gp ? (s.ga / s.gp).toFixed(2) : "–") : k === "pm" && s.pm > 0 ? `+${s.pm}` : s[k] || 0);
const head = (...c) => h("thead", null, h("tr", null, c.map((x) => (Array.isArray(x) ? h("th", { class: "num" }, x[0]) : h("th", null, x)))));
const panel = (title, ...body) => h("div", { class: "panel" }, title ? h("h3", null, title) : null, ...body);
const small = (...t) => h("div", { class: "small muted", style: { marginTop: "6px" } }, ...t);
const swatch = (t) => h("span", { style: { display: "inline-block", width: "10px", height: "10px", background: t.primary, border: `2px solid ${t.secondary}`, marginRight: "6px", borderRadius: "2px" } });

Object.assign(Screens.prototype, {
  save() { this.app.saveLeague(); },
  async confirmDelete(L) {
    if (!(await confirmModal(L.pro ? "Delete your career?" : "Delete your season?", `${L.pro ? "Your player, his stats" : "Your club, its roster"} and history will be erased for good. Your coach level and achievements are kept.`, { ok: "Delete", danger: true }))) return;
    this.app.deleteLeague(L); toast(L.pro ? "Career deleted." : "Season deleted."); this.show("main");
  },
  editLook(player, team, onSave) { openLookEditor({ player, team, audio: this.audio, models: { TeamLook, PlayerModel }, gear: gearFor(player.pos), body: STANDING, onSave }); },
  // The options both kinds of season share.
  seasonOpts(c) {
    return h("div", { class: "panel", style: { marginTop: "16px", maxWidth: "760px" } },
      this.opt("Difficulty", this.seg(this.diffOpts(), c.difficulty, (v) => { c.difficulty = v; })), this.opt("Period length", this.seg(PERIODS, c.periodMin, (v) => { c.periodMin = v; })),
      this.opt("Season", this.seg(S.SEASON_LENGTHS.map((n) => ({ id: n, name: `${n} games` })), c.games, (v) => { c.games = v; })), this.opt("Playoff series", this.seg(S.SERIES_LENGTHS.map((n) => ({ id: n, name: n === 1 ? "1 game" : `Best of ${n}` })), c.series, (v) => { c.series = v; })),
      h("div", { class: "small muted" }, "The top 4 clubs in each division make the playoffs. You can play or simulate every game, and change difficulty and period length at any time."));
  },
  newCfg() { const st = this.profile.settings; return { team: "BOS", difficulty: st.difficulty, periodMin: st.periodMin, games: 30, series: 3, identity: null, custom: null, useCustom: false, div: "East", league: "" }; },
  leagueOf(cfg) { return loadLeagues().find((l) => l.key === cfg.league) || null; },
  leagueRules() { const st = this.profile.settings; return { penalties: st.penalties, offside: st.offside, icing: st.icing }; },
  // A grid of clubs to pick from.
  teamGrid(cfg, onPick) {
    const lg = this.leagueOf(cfg), made = lg && Object.fromEntries(TEAMS.map((d) => [d.id, leagueTeam(lg, d.id)]));
    const grid = h("div", { class: "tp-grid" }), draw = () => mount(grid, cfg.custom && !lg ? this.customCard(cfg, () => { cfg.useCustom = true; this.audio.ui("move"); draw(); onPick?.(); }) : null, TEAMS.map((d) => {
      const picked = cfg.team === d.id && !cfg.useCustom, own = cfg.team === d.id && cfg.identity, T = made ? made[d.id] : own ? { ...d, ...cfg.identity } : { ...d, abbr: d.id };
      return clubTile(T, { on: picked, note: d.div, click: () => { cfg.useCustom = false; if (cfg.team !== d.id && cfg.identity) { const was = cfg.identity; cfg.identity = null; this.app.dropLogos(was); } cfg.team = d.id; this.audio.ui("move"); draw(); onPick?.(); } });
    }));
    draw();
    grid.draw = draw;
    return grid;
  },
  customCard(cfg, pick) {
    return clubTile({ ...cfg.custom, id: S.CUSTOM_TEAM_ID }, { on: cfg.useCustom, note: `${cfg.div} · Custom team`, click: pick });
  },

  scr_seasonNew() {
    const c = this.seasonCfg ||= this.newCfg(), saved = loadSeason(), lg = this.leagueOf(c), leave = () => { this.seasonCfg = null; this.app.dropLogos(c.identity, c.custom); this.show("main"); };
    const own = h("div", { class: "row", style: { marginTop: "12px", alignItems: "center", flexWrap: "wrap" } });
    const make = h("div", { class: "row", style: { margin: "0 0 12px", alignItems: "center", flexWrap: "wrap" } }), clubName = (id) => { const d = TEAMS.find((t) => t.id === id); return `${d.city} ${d.name}`; };
    const drawMake = () => mount(make,
      this.btn([icon(c.custom ? "gear" : "plus"), c.custom ? ` Edit the ${c.custom.name}` : " Create custom team"], () => this.show("teamEdit", {
        title: c.custom ? "Edit your custom team" : "Create a custom team", team: { ...NEW_LOOK, ...c.custom }, others: leagueLooks(), original: null, shownOn: SHOWN_ON, save: (v) => { c.custom = v; c.useCustom = true; }, reset: () => {}, back: () => this.show("seasonNew"),
      })),
      c.custom ? this.opt("Division", this.seg(["East", "West"].map((x) => ({ id: x, name: x })), c.div, (v) => { c.div = v; grid.draw(); drawMake(); })) : null,
      c.custom ? this.btn("Remove", () => { const was = c.custom; c.custom = null; c.useCustom = false; this.app.dropLogos(was); grid.draw(); draw(); drawMake(); }) : null,
      h("span", { class: "small muted" }, c.custom ? `It takes the place of the ${clubName(S.REPLACED_BY_CUSTOM[c.div])}, and starts a little below average.` : "Put a brand-new team in the league, and build it up with training, trades and the draft."));
    const draw = () => {
      const d = TEAMS.find((t) => t.id === c.team);
      own.hidden = c.useCustom; own.style.display = c.useCustom ? "none" : "";
      mount(own, this.btn([icon("gear"), c.identity ? ` Edit the ${c.identity.name}` : ` Rebrand the ${d.name}`], () => this.show("teamEdit", {
        title: "Your franchise", team: { ...NEW_LOOK, ...d, abbr: d.id, ...c.identity, id: d.id }, others: leagueLooks(d.id), original: null, shownOn: SHOWN_ON, save: (v) => { c.identity = v; }, reset: () => {}, back: () => this.show("seasonNew"),
      })), h("span", { class: "small muted" }, "Give the club your own city, name, colors and logo. It keeps its players."));
    };
    const grid = this.teamGrid(c, draw);
    draw(); drawMake();
    if (lg) for (const el of [make, own]) { el.hidden = true; el.style.display = "none"; }      // a custom league's teams are changed in the league
    this.root.appendChild(h("div", { class: "screen full" }, h("div", { class: "topbar" }, this.backBtn("Main Menu", leave), h("h1", null, "New Season")),
      this.leaguePick(lg?.key || "", (k) => { c.league = k; c.useCustom = false; this.show("seasonNew"); }), lg ? h("div", { class: "row", style: { marginBottom: "12px" } }, this.btn([icon("gear"), ` Edit ${lg.name}`], () => this.show("leagueEdit", lg.key), "btn small")) : null,
      h("h3", null, "Choose your club"), make, grid, own, this.seasonOpts(c),
      h("div", { class: "row", style: { marginTop: "16px" } }, this.btn(["Start season ", icon("play")], async () => {
        if (saved && !(await confirmModal("Start a new season?", "Starting a new season replaces your current save.", { ok: "Start season", danger: true }))) return;
        const L = S.createLeague({ userTeam: c.team, difficulty: c.difficulty, periodMin: c.periodMin, games: c.games, series: c.series, identity: c.useCustom ? null : c.identity, custom: c.useCustom ? { identity: c.custom, div: c.div } : null, rules: this.leagueRules(), league: lg });
        this.seasonCfg = null;
        this.app.openSeason(L, true);
        this.app.dropLogos(...(saved?.teams || []), c.identity, c.custom);
      }, "btn primary big"))));
    this.escTo(leave);
  },

  scr_proNew() {
    const c = this.proCfg ||= { ...this.newCfg(), first: "", last: "", pos: "C", num: 91, hand: "L", style: "sniper", look: null }, saved = loadSeason(true), lg = this.leagueOf(c);
    const text = (k, label) => h("input", { type: "text", value: c[k], maxlength: String(PLAYER_NAME_MAX), "aria-label": label, autocomplete: "off", spellcheck: "false", on: { input: (e) => { c[k] = e.target.value; } } });
    const num = h("input", { type: "number", min: "1", max: "98", value: String(c.num), "aria-label": "Number", on: { input: (e) => { c.num = Number(e.target.value); } } });
    const err = h("p", { class: "small red", role: "alert", style: { minHeight: "1.4em" } }), field = (label, el) => h("div", { class: "pf-field" }, h("span", { class: "pf-label" }, label), el);
    const look = this.btn([icon("user"), c.look ? " Look chosen · change it" : " Choose his look"], () => this.editLook(
      { id: "pro", first: c.first, last: c.last || "Player", pos: c.pos, num: c.num || 0, hand: c.hand, ...(c.look ? { skin: c.look.skin, look: c.look } : {}) }, lg ? leagueTeam(lg, c.team) : { ...TEAMS.find((t) => t.id === c.team), abbr: c.team },
      (v) => { c.look = v; look.replaceChildren(icon("check"), " Look chosen · change it"); }));
    const styles = h("div", { class: "grid3" }), drawStyles = () => mount(styles, S.PRO_STYLES.map((s) => h("button", { class: "clubcard" + (c.style === s.id ? " on" : ""), "aria-pressed": String(c.style === s.id), on: { click: () => { c.style = s.id; this.audio.ui("move"); drawStyles(); } } },
      h("span", { class: "gold", style: { fontSize: "24px" } }, icon(s.icon)), h("span", null, h("b", null, s.name), h("br"), h("small", { class: "muted" }, s.desc)))));
    drawStyles();
    this.root.appendChild(h("div", { class: "screen full" }, h("div", { class: "topbar" }, this.back(), h("h1", null, "Be a Pro")),
      h("div", { class: "small muted", style: { maxWidth: "720px", marginBottom: "12px", lineHeight: 1.6 } }, "Create a 19-year-old and play his whole career, season after season. You only control him: earn skill points, meet the coach's goals, move up the lines, and ask for a trade if you want a new club."),
      panel("Your player", h("div", { class: "pform" }, field("First name", text("first", "First name")), field("Last name", text("last", "Last name")),
        field("Position", this.seg(POSITIONS.filter((p) => p !== "G").map((p) => ({ id: p, name: p, title: POS_NAMES[p] })), c.pos, (v) => { c.pos = v; })), field("Number", num), field("Shoots", this.seg([{ id: "L", name: "Left" }, { id: "R", name: "Right" }], c.hand, (v) => { c.hand = v; })), field("Look", look))),
      h("h3", { style: { marginTop: "16px" } }, "Play style"), styles,
      h("h3", { style: { marginTop: "16px" } }, "Who drafts him?"), this.leaguePick(lg?.key || "", (k) => { c.league = k; this.show("proNew"); }), this.teamGrid(c), this.seasonOpts(c), err,
      this.btn(["Start career ", icon("play")], async () => {
        const first = tidyName(c.first), last = tidyName(c.last), bad = validatePlayerName(first, last) || (!Number.isInteger(c.num) || c.num < 1 || c.num > 98 ? "Jersey numbers go from 1 to 98." : "");
        if (bad) { err.textContent = bad; this.audio.ui("back"); return; }
        if (saved && !(await confirmModal("Start a new career?", "This replaces your current career.", { ok: "Start career", danger: true }))) return;
        const p = {}; if (c.look) setLook(Object.assign(p, { id: "pro", pos: c.pos }), c.look);
        const L = S.createProLeague({ team: c.team, created: { first, last, pos: c.pos, num: c.num, hand: c.hand, style: c.style, look: p.look }, difficulty: c.difficulty, periodMin: c.periodMin, games: c.games, series: c.series, rules: this.leagueRules(), league: lg });
        if (c.look) S.proPlayer(L).skin = p.skin;
        this.proCfg = null;
        this.app.openSeason(L, true);
        this.app.dropLogos(...(saved?.teams || []));
      }, "btn primary big")));
    this.escTo("main");
  },

  // ---------------------------------------------------------------- the hub
  scr_hub() {
    const L = this.app.league;
    if (!L) { this.show("main"); return; }
    const T = S.teamById(L, L.userTeam), off = L.phase === "offseason";
    const tabs = L.pro ? [["home", "Home"], ["me", "My Player"], ["lines", "Lines"], ["standings", "Standings"], ["schedule", "Schedule"], ["leaders", "Leaders"], ["history", "Career"]]
      : [["home", off ? "Offseason" : "Home"], off ? ["draft", "Draft"] : null, ["roster", "Roster"], ["lines", "Lines"], ["trades", "Trades"], ["fa", "Free Agents"], ["teams", "Teams"], ["training", "Training"], ["standings", "Standings"], off ? null : ["schedule", "Schedule"], ["leaders", "Leaders"], ["history", "History"]].filter(Boolean);
    if (!tabs.some(([id]) => id === this.tab)) this.tab = "home";
    const club = clubBar(T);
    const body = h("div", { class: "hubbody" }), info = h("div", { class: "small muted" }), bar = h("div", { class: "tabs", role: "tablist" });
    const draw = () => {
      this.redraw = draw;
      mount(info, L.league ? `${L.league.name} · ` : "", `Season ${L.year} · ${S.weekLabel(L)} · ${S.recordText(T.rec)} (${S.pointsOf(T.rec)} points)`, L.pro ? "" : ` · Cap space ${S.fmtMoney(S.capSpace(L))}`);
      mount(bar, tabs.map(([id, name]) => {
        const sp = id === "me" ? S.proPlayer(L)?.sp || 0 : id === "roster" ? T.roster.reduce((a, p) => a + (p.sp || 0), S.coachPoints(L)) : 0;
        return h("button", { role: "tab", "aria-selected": String(this.tab === id), class: this.tab === id ? "on" : "", on: { click: () => { this.tab = id; this.audio.ui("click"); draw(); } } }, name, sp ? h("span", { class: "tag gold", style: { marginLeft: "6px" } }, sp) : null);
      }));
      mount(body, this[`tab_${this.tab}`](L, T, draw));
    };
    this.root.appendChild(h("div", { class: "screen full" },
      h("div", { class: "topbar clubbar", style: club.style }, club.ghost, this.back(), logo(T, 136), h("div", { class: "grow" }, h("h1", null, `${T.city} ${T.name}`), info),
        L.pro ? null : this.btn([icon("gear"), " Customize team"], () => this.show("teamEdit", {
          title: "Customize your team", team: T, others: L.league ? rivals(L.teams.filter((t) => t !== T)) : L.teams.filter((t) => t !== T), original: (!L.league && TEAMS.find((d) => d.id === T.id)) || null, shownOn: SHOWN_ON, inUse: this.app.logoInUse,
          save: (v) => { S.setTeamIdentity(L, T.id, v); this.save(); }, reset: () => { S.resetTeamIdentity(L, T.id); this.save(); }, back: () => this.show("hub"),
        }), "btn small"),
        this.btn(icon("trash"), () => this.confirmDelete(L), "btn small", { "aria-label": L.pro ? "Delete career" : "Delete season", title: L.pro ? "Delete career" : "Delete season" })), bar, body));
    draw();
    this.keyHandler = (code) => {
      if (code === "Escape") { this.show("main"); return true; }
      const d = { KeyE: 1, KeyQ: -1 }[code];
      if (d) { this.tab = tabs[(tabs.findIndex(([id]) => id === this.tab) + d + tabs.length) % tabs.length][0]; this.audio.ui("move"); draw(); return true; }
      if (code === "Enter" && this.tab === "home" && !document.activeElement?.closest?.("button, select, input")) { body.querySelector(".btn.primary")?.click(); return true; }
      return false;
    };
  },

  tab_home(L, T, draw) {
    const left = h("div", { class: "col" }), right = h("div", { class: "col" }), app = this.app, g = S.userGame(L), pro = S.proPlayer(L);
    const side = (id) => { const t = S.teamById(L, id); return h("div", { class: "t" }, logo(t, 208), h("b", null, `${t.city} ${t.name}`), h("div", { class: "small muted" }, `${S.recordText(t.rec)} · OVR ${teamRatings(t).ovr}`)); };
    const opts = () => h("details", { class: "small", style: { marginTop: "12px" } }, h("summary", { class: "muted" }, `${L.periodMin}-minute periods · ${DIFFICULTIES[L.difficulty].name}`), this.opt("Difficulty", this.seg(this.diffOpts(), L.difficulty, (v) => { L.difficulty = v; this.save(); })), this.opt("Period length", this.seg(PERIODS, L.periodMin, (v) => { L.periodMin = v; this.save(); })));
    if (L.phase === "champion") {
      const c = S.teamById(L, L.champ);
      left.append(panel(`Season ${L.year} champions`, h("div", { class: "center" }, logo(c, 120), h("h2", null, `${c.city} ${c.name}`), L.champ === L.userTeam ? h("div", { class: "gold", style: { fontSize: "18px", fontWeight: 800 } }, icon("trophy"), " You won the Carzzy Cup!") : null,
        this.btn([L.pro ? `Start season ${L.year + 1} ` : "Begin the offseason ", icon("play")], () => app.beginOffseason(), "btn primary big", { style: { marginTop: "14px" } }))));
    } else if (L.phase === "offseason") left.append(...this.offseason(L, T, draw));
    else if (g) {
      const s = S.userSeries(L), pre = L.phase === "preseason", more = pre ? L.preseason.length - L.week : L.phase === "regular" ? Math.min(5, L.games - L.week) : 0, live = app.savedGame();
      const sim = async (n) => { if (await confirmModal(n > 1 ? `Simulate ${n} games?` : "Simulate this game?", live ? "Your saved game in progress will be replaced by the simulated result, and you won't earn XP for it." : "You won't earn XP for simulated games.", { ok: "Simulate" })) app.simSeasonGame(n); };
      left.append(panel(`Next game · ${S.weekLabel(L)}${s && L.series > 1 ? ` · Game ${s.n + 1}` : ""}`,
        h("div", { class: "matchup", style: duelColors(S.teamById(L, g.a), S.teamById(L, g.h)) }, side(g.a), h("div", { class: "vs" }, "@"), side(g.h)),
        s && L.series > 1 ? h("div", { class: "center small muted", style: { marginBottom: "10px" } }, `Series: ${S.teamAbbr(L, s.a)} ${s.wa} – ${S.teamAbbr(L, s.b)} ${s.wb} · best of ${L.series}`) : null,
        h("div", { class: "row", style: { justifyContent: "center", flexWrap: "wrap" } }, this.btn([live ? `Resume (${live.snap.period <= 3 ? `period ${live.snap.period}` : "overtime"}) ` : "Play game ", icon("play")], () => app.playSeasonGame(), "btn primary big"), this.btn("Simulate", () => sim(1)), more > 1 ? this.btn(pre ? "Skip preseason" : `Simulate ${more}`, () => sim(more)) : null),
        this.deadlineLine(L, draw),
        pre ? h("div", { class: "small muted center", style: { marginTop: "8px" } }, "Preseason games don't count in the standings or stats, and nobody gets hurt.") : null,
        pro?.inj ? h("div", { class: "small center gold", style: { marginTop: "8px" } }, `${fullName(pro)} is hurt and out for ${pro.inj} more game${pro.inj > 1 ? "s" : ""}. Simulate until he's back.`) : null, opts()));
    } else left.append(panel(S.weekLabel(L), h("div", { class: "center" }, h("div", { class: "muted" }, "Your season is over. The playoffs go on without you."), this.btn(["Simulate the playoffs ", icon("play")], () => app.simToEnd(), "btn primary", { style: { marginTop: "12px" } }))));
    if (L.pro && pro && L.phase !== "champion") left.append(this.proGoalsPanel(L));
    if (L.playoffs) left.append(this.bracket(L));
    if (L.awards.length && !["preseason", "regular"].includes(L.phase)) left.append(panel("Awards", L.awards.map((a) => h("div", { class: "xpline" }, h("span", null, a.name), h("b", { class: a.tid === L.userTeam ? "gold" : "" }, `${a.who} (${a.team})`)))));
    if (app.results?.length) left.append(panel("Latest results", h("div", { class: "results" }, app.results.map((r) => h("div", { class: r.me ? "me" : "" }, h("span", null, `${r.a} `, h("b", null, r.as)), h("span", null, `${r.h} `, h("b", null, r.hs)), h("small", { class: "muted" }, r.x))))));
    if (L.pro && pro) right.append(this.playerPanel(L, pro, draw, false), this.btn([icon("bolt"), pro.sp ? ` Upgrade (${pro.sp})` : " Upgrade ratings"], () => { this.tab = "me"; draw(); }, pro.sp ? "btn primary" : "btn"));
    right.append(panel(`${T.div} division`, this.table(L, S.standings(L, T.div))), panel("League news", h("div", { class: "news" }, L.news.slice(0, 12).map((n) => h("div", { class: n.kind === "good" ? "win" : n.kind === "bad" ? "loss" : "" }, n.text)))));
    return h("div", { class: "grid2" }, left, right);
  },

  // The trade deadline, once it's close: today is the last chance, or a few games to go.
  deadlineLine(L, draw) {
    const last = S.deadlineDay(L);
    if (L.phase !== "regular" || !S.canTrade(L) || L.week < S.deadlineGame(L) - 5) return null;
    const [tab, text] = L.pro ? ["me", L.pro.request ? (L.pro.request.offers.length ? "See your offers" : "") : "Ask for a trade"] : ["trades", "Make a trade"];
    return h("div", { class: "small center", style: { marginTop: "10px" } }, h("span", { class: last ? "gold" : "muted" }, S.deadlineText(L)), last && text ? this.btn(text, () => { this.tab = tab; draw(); }, "btn small", { style: { marginLeft: "10px" } }) : null);
  },

  offseason(L, T, draw) {
    const need = S.expiring(L), left = S.draftTeam(L), problem = S.seasonProblem(L), app = this.app;
    const start = async () => { if (left || need.length) { if (!(await confirmModal("Start the next season?", `${left ? "The rest of the draft runs by itself. " : ""}${need.length ? `${need.length} player${need.length > 1 ? "s" : ""} without a contract will leave.` : ""}`, { ok: "Start season" }))) return; } app.startNextSeason(); };
    return [
      panel("Offseason", h("ol", { class: "steps" }, h("li", null, need.length ? `Re-sign ${need.length} player${need.length > 1 ? "s" : ""}, or let them go` : [icon("check"), " Everyone is under contract"]), h("li", null, left ? "Draft new talent" : [icon("check"), " The draft is done"]), h("li", null, "Sign free agents and make trades")),
        h("div", { class: "row", style: { flexWrap: "wrap" } }, left ? this.btn("Go to the draft", () => { this.tab = "draft"; draw(); }, "btn") : null, this.btn([`Start season ${L.year + 1} `, icon("play")], start, "btn primary", { disabled: !!problem })), problem ? small(h("span", { class: "red" }, problem)) : null),
      need.length ? panel("Contracts to renew", need.sort((a, b) => overall(b) - overall(a)).map((p) => { const c = S.resignCost(p), room = c <= S.SALARY_CAP - S.payroll({ roster: T.roster.filter((x) => x.yrs > 0) });
        return h("div", { class: "prow" }, ovrBadge(overall(p)), h("span", { class: "grow" }, `${p.pos} ${fullName(p)}`, h("small", { class: "muted" }, ` · ${p.age}`)), h("span", null, S.fmtMoney(c)), this.btn("Re-sign", () => { if (!S.resignPlayer(L, p.id)) toast("You can't afford that contract.", "bad"); this.save(); draw(); }, "btn small primary", { disabled: !room }), this.btn("Let go", () => { S.releasePlayer(L, p.id) || toast(S.releaseProblem(L, p), "bad"); this.save(); draw(); }, "btn small")); })) : null,
      L.changes?.length ? panel("How your players changed", h("div", { class: "results" }, [...L.changes].sort((a, b) => b.now - b.was - a.now + a.was).slice(0, 12).map((c) => h("div", null, h("span", null, `${c.pos} ${c.name}`), h("b", { style: { color: c.now >= c.was ? "#4cd685" : "#ff5a3c" } }, `${c.was} to ${c.now}`))))) : null,
    ].filter(Boolean);
  },

  bracket(L) {
    const P = L.playoffs, ser = (s) => { const w = S.seriesWinner(L, s), row = (id, n) => h("div", { class: w === id ? "w" : "" }, h("span", null, S.teamById(L, id).city), h("span", null, n)); return h("div", { class: "g" + (s.a === L.userTeam || s.b === L.userTeam ? " me" : "") }, row(s.a, s.wa), row(s.b, s.wb)); };
    return panel("Playoffs", h("div", { class: "bracket" }, S.ROUND_NAMES.map((n, i) => h("div", null, h("div", { class: "small muted" }, n.toUpperCase()), P.rounds[i] ? P.rounds[i].map(ser) : h("div", { class: "g muted" }, "To be decided")))));
  },
  table(L, rows) {
    const seeds = L.playoffs?.seeds;
    return h("table", { class: "tbl" }, head("Team", ["W"], ["L"], ["OTL"], ["PTS"], ["+/-"], "Last 5"), h("tbody", null, rows.map((t, i) => { const r = t.rec, d = r.gf - r.ga;
      return h("tr", { class: (t.id === L.userTeam ? "me" : "") + (rows.length === 8 && i === 4 ? " cutoff" : "") }, h("td", null, swatch(t), `${t.city} ${t.name}`, seeds?.includes(t.id) ? h("span", { class: "tag", style: { marginLeft: "6px" } }, "PO") : null), h("td", { class: "num" }, r.w), h("td", { class: "num" }, r.l), h("td", { class: "num" }, r.otl), h("td", { class: "num" }, h("b", null, S.pointsOf(r))),
        h("td", { class: "num", style: { color: d > 0 ? "#4cd685" : d < 0 ? "#ff5a3c" : "" } }, d > 0 ? `+${d}` : d), h("td", { class: "form" }, r.last.map((x) => h("i", { class: x }, x)))); })));
  },
  tab_standings(L) { return h("div", { class: "grid2" }, ["East", "West"].map((d) => panel(`${d} division`, this.table(L, S.standings(L, d)), small("The top 4 make the playoffs.")))); },

  tab_schedule(L) {
    if (!L.schedule) return panel("Schedule", "The next schedule comes out when the season starts.");
    const mine = (days, phase) => (days || []).map((day, i) => ({ g: day.find((x) => S.isUserGame(L, x)), i, phase })).filter((x) => x.g);
    const rows = [...mine(L.preseason, "preseason"), ...mine(L.schedule, "regular")];
    return panel("Schedule", small(`Trade deadline: after game ${S.deadlineGame(L)}`), h("div", { class: "sched", style: { marginTop: "10px" } }, rows.map(({ g, i, phase }) => {
      const home = g.h === L.userTeam, o = S.teamById(L, home ? g.a : g.h), us = home ? g.hs : g.as, them = home ? g.as : g.hs;
      return h("div", { class: L.phase === phase && i === L.week ? "me" : "" }, h("small", { class: "muted" }, phase === "preseason" ? `Pre ${i + 1}` : i + 1), logo(o, 26), h("span", { class: "grow" }, `${home ? "vs" : "at"} ${o.city}`), g.played ? h("b", { class: us > them ? "gold" : "red" }, `${us > them ? "W" : g.ot ? "OTL" : "L"} ${us}-${them}`) : h("small", { class: "muted" }, S.recordText(o.rec)));
    })));
  },

  // ---------------------------------------------------------------- players
  playerRow(p, onClick, sel, T, ...extra) {
    const st = STARS[starOf(p)], letter = T ? letterOf(T, p) : "";
    return h("tr", { class: "click" + (sel ? " me" : ""), tabindex: "0", on: { click: onClick, keydown: (e) => { if (e.key === "Enter") { e.stopPropagation(); onClick(); } } } }, h("td", null, ovrBadge(overall(p))), h("td", null, p.pos), h("td", null, `${fullName(p)} `, letter ? [h("span", { class: "letter", title: LETTER_NAMES[letter] }, letter), " "] : null, st ? h("span", { class: "gold", title: `${st.name}: ${st.desc}` }, icon(st.icon)) : null, p.inj ? h("span", { class: "tag red" }, `OUT ${p.inj}`) : null, p.sp ? h("span", { class: "tag gold", title: "Skill points to spend" }, p.sp) : null), h("td", { class: "num" }, p.age), ...extra.map((x) => h("td", { class: "num" }, x)));
  },
  attrs(p, L = null, draw = null) {
    const keys = ATTRS.filter((k) => (p.pos === "G") === ["ref", "glv", "blk", "reb"].includes(k) || (p.pos === "G" && ["spd", "sta"].includes(k))).filter((k) => p.pos === "G" || !["ref", "glv", "blk", "reb"].includes(k)), K = KEY_ATTRS[p.pos];
    const mine = L && (L.pro ? p.id === L.pro.id : S.teamById(L, L.userTeam).roster.includes(p)), pts = mine ? S.pointsFor(L, p) : 0, costOf = (k) => `${S.upgradeCost(p, k)} point${S.upgradeCost(p, k) > 1 ? "s" : ""}`;
    return h("div", { class: "attrs2" }, keys.map((k) => h("div", { class: K[k] ? "key" : "" }, h("span", null, ATTR_NAMES[k]), h("div", { class: "bar" }, h("i", { style: { width: `${p.r[k]}%`, background: ovrColor(p.r[k]) } })), h("b", null, p.r[k]),
      mine ? h("button", { class: "btn small up", disabled: !S.canUpgrade(p, k, pts), title: p.r[k] >= 99 ? "Already maxed out" : `${pts < S.upgradeCost(p, k) ? "Not enough points: costs" : "Upgrade for"} ${costOf(k)}`, "aria-label": `Upgrade ${ATTR_NAMES[k]} for ${costOf(k)}`, on: { click: () => { S.upgradePlayer(L, p.id, k); this.audio.ui("confirm"); this.save(); draw(); } } }, icon("plus"), ` ${S.upgradeCost(p, k)} pt${S.upgradeCost(p, k) > 1 ? "s" : ""}`) : null)));
  },
  // How many points there are to spend on him, and where they come from.
  upgradeNote(L, p) {
    const c = S.coachPoints(L);
    return h("div", { class: "small muted", style: { margin: "6px 0", lineHeight: 1.5 } }, L.pro ? null : [h("b", { class: c ? "gold" : "" }, `${c} coach point${c === 1 ? "" : "s"}`), " to spend on anyone. "],
      `Each upgrade adds 2 and costs 1 point, 2 from 80 and 3 from 90. ${L.pro ? "Play well to earn skill points." : "Games earn coach points, wins twice as many. His own skill points are used first."}`);
  },
  statTable(p, rows) { const C = p.pos === "G" ? GCOLS : COLS; return h("table", { class: "tbl" }, head("", ...C.map((c) => [c[1]])), h("tbody", null, rows.filter(([, s]) => s).map(([n, s]) => h("tr", null, h("td", null, n), C.map(([k]) => h("td", { class: "num" }, statOf(s, k))))))); },
  playerPanel(L, p, draw, full = true) {
    const st = STARS[starOf(p)], look = lookOf(p), need = S.xpForPlayerLevel(p.lvl || 1);
    return panel(null, h("div", { class: "row", style: { alignItems: "center" } }, h("span", { class: "bigovr", style: { color: ovrColor(overall(p)) } }, overall(p)), h("div", { class: "grow" }, h("h2", { style: { margin: 0 } }, fullName(p)), h("div", { class: "small muted" }, `#${p.num} · ${letterOf(S.teamById(L, L.userTeam), p) ? `${LETTER_NAMES[letterOf(S.teamById(L, L.userTeam), p)]} · ` : ""}${POS_NAMES[p.pos]} · ${p.age} · ${heightLabel(look.h)} · shoots ${p.hand === "R" ? "right" : "left"}`), h("div", { class: "small muted" }, `Level ${p.lvl || 1} · potential ${p.pot} · ${S.fmtMoney(p.sal)} for ${p.yrs} more year${p.yrs === 1 ? "" : "s"}`))),
      st ? h("div", { class: "small", style: { margin: "6px 0" } }, h("span", { class: "gold" }, icon(st.icon), ` ${st.name}`), ` · ${st.desc}`) : null,
      h("div", { class: "xpbar", style: { margin: "8px 0" }, title: `${p.xp || 0} / ${need} XP` }, h("div", { style: { width: `${Math.min(100, (p.xp || 0) / need * 100)}%` } })),
      p.sp ? h("div", { class: "gold small" }, `${p.sp} skill point${p.sp > 1 ? "s" : ""} to spend${full ? "" : " in My Player"}`) : null,
      full ? this.upgradeNote(L, p) : null, full ? this.attrs(p, L, draw) : null, this.statTable(p, [["Season", p.s], ["Playoffs", p.ps], ["Career", p.c ? S.careerLine(p) : null]]));
  },
  tab_roster(L, T, draw) {
    const order = [...T.roster].sort((a, b) => POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos) || overall(b) - overall(a));
    if (!order.some((p) => p.id === this.sel)) this.sel = order[0].id;
    const p = order.find((x) => x.id === this.sel), pts = T.roster.reduce((a, x) => a + (x.sp || 0), 0), why = S.releaseProblem(L, p);
    return h("div", { class: "grid2" },
      h("div", { class: "col" }, panel(`Roster · ${T.roster.length}/${S.MAX_ROSTER} · payroll ${S.fmtMoney(S.payroll(T))} of ${S.fmtMoney(S.SALARY_CAP)}`,
        pts ? h("div", { class: "row", style: { alignItems: "center", marginBottom: "8px" } }, this.btn([icon("bolt"), ` Spend all ${pts} skill points`], () => { toast(`${S.spendAll(L)} upgrades made.`, "good"); this.save(); draw(); }, "btn small primary"), h("span", { class: "small muted" }, "Players earn them by playing. Coach points are yours to place.")) : null,
        h("div", { class: "row", style: { alignItems: "center", flexWrap: "wrap", marginBottom: "8px" } }, this.btn([icon("plus"), " Create player"], () => this.playerForm(L, null, draw), "btn small"), h("span", { class: "small muted" }, "Make your own player and sign him.")),
        h("div", { class: "scroll" }, h("table", { class: "tbl" }, head("OVR", "", "Player", ["Age"], ["Salary"], ["Years"]), h("tbody", null, order.map((x) => this.playerRow(x, () => { this.sel = x.id; draw(); }, x.id === this.sel, T, S.fmtMoney(x.sal), x.yrs)))))),
        this.lettersPanel(T, (spot, pid) => { setLetter(T, spot, pid); this.save(); draw(); })),
      h("div", { class: "col" }, this.playerPanel(L, p, draw), h("div", { class: "row", style: { flexWrap: "wrap" } },
        this.btn([icon("gear"), " Edit player"], () => this.playerForm(L, p, draw)),
        this.btn([icon("user"), " Change his look"], () => this.editLook(p, T, (v) => { setLook(p, v); this.save(); draw(); })),
        S.expiring(L).includes(p) ? this.btn(`Extend for ${S.fmtMoney(S.resignCost(p))}`, () => { if (S.resignPlayer(L, p.id)) toast(`${shortName(p)} signs!`, "good"); else toast("Not enough cap space.", "bad"); this.save(); draw(); }, "btn primary") : null,
        this.btn("Release", async () => { if (await confirmModal(`Release ${fullName(p)}?`, "He becomes a free agent.", { ok: "Release", danger: true })) { S.releasePlayer(L, p.id); this.save(); draw(); } }, "btn danger", { disabled: !!why, title: why || null }))));
  },

  // Make a player from scratch (p = null) or change one of yours. to: { T, save(f) } for a player on another team, who keeps his position.
  playerForm(L, p, redraw, to = null) {
    const T = to?.T || S.teamById(L, L.userTeam), prev = document.activeElement, v = { pos: p?.pos || "C", hand: p?.hand || "L", look: null };
    const field = (label, el, wide = false) => h("div", { class: "pf-field" + (wide ? " wide" : "") }, h("span", { class: "pf-label" }, label), el);
    const input = (type, label, value, more) => h("input", { type, value, "aria-label": label, autocomplete: "off", spellcheck: "false", ...more });
    const first = input("text", "First name", p?.first || "", { maxlength: String(PLAYER_NAME_MAX) }), last = input("text", "Last name", p?.last || "", { maxlength: String(PLAYER_NAME_MAX) });
    const num = input("number", "Jersey number", p ? String(p.num) : "", { min: "1", max: "98" }), age = input("number", "Age", "22", { min: "18", max: "38" });
    const pos = h("select", { "aria-label": "Position", on: { change: () => { v.pos = pos.value; } } }, POSITIONS.map((x) => h("option", { value: x, selected: x === v.pos }, POS_NAMES[x])));
    const err = h("p", { class: "center small red", role: "alert", style: { minHeight: "1.4em", margin: "6px 0 0" } });
    const look = this.btn([icon("user"), " Customize look"], () => this.editLook({ ...(p || { id: "new" }), first: first.value, last: last.value || "Player", pos: v.pos, num: Number(num.value) || p?.num || 0, hand: v.hand, ...(v.look ? { skin: v.look.skin, look: v.look } : {}) }, T,
      (l) => { v.look = l; look.replaceChildren(icon("check"), " Look chosen · change it"); }));
    const close = () => { window.removeEventListener("keydown", onKey, true); bg.remove(); prev?.focus?.(); };
    const save = () => {
      const f = { ...v, first: first.value, last: last.value, num: Number(num.value), age: Number(age.value) }, r = to ? to.save(f) : p ? S.editPlayer(L, p.id, f) : S.createPlayer(L, f);
      if (r.error) { err.textContent = r.error; this.audio.ui("back"); return; }
      this.audio.ui("confirm");
      if (!to) { this.sel = r.player.id; this.save(); }
      close();
      toast(p ? `Saved ${fullName(r.player)}.` : `${fullName(r.player)} signs with you: ${overall(r.player)} overall!`, "good");
      redraw();
    };
    const title = p ? "Edit player" : "Create player";
    const bg = h("div", { class: "modal-bg", style: { position: "fixed", zIndex: "1000" }, role: "dialog", "aria-modal": "true", "aria-label": title }, h("div", { class: "modal", style: { maxWidth: "480px" } }, h("h2", null, title),
      h("div", { class: "pform" + (p ? "" : " three") }, field("First name", first), field("Last name", last), to ? null : field("Position", pos), field("Number", num), p ? null : field("Age", age),
        field("Shoots", this.seg([{ id: "L", name: "Left" }, { id: "R", name: "Right" }], v.hand, (x) => { v.hand = x; }), !to), field("Look", look, true)),
      h("p", { class: "center small muted" }, to ? "His ratings stay the same." : p ? `A new position keeps his overall (${overall(p)}) and moves his ratings to fit it.` : `His ratings are random: he could be a backup or a star. He signs for ${S.fmtMoney(S.MIN_SALARY)} a season.`), err,
      h("div", { class: "choices" }, h("button", { class: "btn", on: { click: close } }, "Cancel"), h("button", { class: "btn primary", on: { click: save } }, p ? "Save" : "Create player"))));
    bg.addEventListener("click", (e) => { if (e.target === bg) close(); });
    const onKey = (e) => {
      if (lookEditorOpen()) return;      // it's on top, and handles its own keys
      e.stopImmediatePropagation();
      if (e.code === "Escape") { e.preventDefault(); close(); } else if (e.code === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); save(); }
    };
    window.addEventListener("keydown", onKey, true);
    document.body.appendChild(bg);
    first.focus();
  },

  tab_lines(L, T, draw) {
    const Lp = lineupOf(T), cell = (pos, i) => {
      const p = Lp[pos][i], can = T.roster.filter((x) => !x.inj && (x.pos === pos || (pos !== "G" && pos !== "D" && ["C", "LW", "RW"].includes(x.pos)))).sort((a, b) => (b.pos === pos) - (a.pos === pos) || overall(b) - overall(a));
      return h("div", { class: "linecell" + (p?.pro ? " me" : "") }, h("small", { class: "muted" }, pos), p ? ovrBadge(overall(p)) : null, L.pro ? h("span", null, p ? shortName(p) : "–")
        : h("select", { "aria-label": `${POS_NAMES[pos]} ${i + 1}`, on: { change: (e) => { S.setLineup(L, pos, i, e.target.value); this.audio.ui("click"); this.save(); draw(); } } }, can.map((x) => h("option", { value: x.id, selected: x === p }, `${overall(x)} ${shortName(x)} (${x.pos})`))));
    };
    return h("div", { class: "grid2" }, panel("Forward lines", [0, 1, 2, 3].map((i) => h("div", { class: "lineup" }, h("b", null, i + 1), cell("LW", i), cell("C", i), cell("RW", i)))),
      h("div", { class: "col" }, panel("Defense pairs", [0, 1, 2].map((i) => h("div", { class: "lineup" }, h("b", null, i + 1), cell("D", i * 2), cell("D", i * 2 + 1)))), panel("Goalies", h("div", { class: "lineup" }, h("b", null, ""), cell("G", 0), cell("G", 1)), small("The first goalie starts.")),
        L.pro ? small("Your coach sets the lines. Play well and you'll move up.") : this.btn("Set the best lines for me", () => { S.autoLineup(L); this.save(); draw(); })));
  },

  tab_training(L, T, draw) {
    return panel("Training focus", small("What your players work on between games. Young players with room to grow improve fastest."), h("div", { class: "grid3", style: { marginTop: "10px" } }, S.TRAINING.map((t) => h("button", { class: "clubcard" + (L.training === t.id ? " on" : ""), "aria-pressed": String(L.training === t.id), on: { click: () => { L.training = t.id; this.audio.ui("confirm"); this.save(); draw(); } } }, h("span", { class: "gold", style: { fontSize: "24px" } }, icon(t.icon)), h("span", null, h("b", null, t.name), h("br"), h("small", { class: "muted" }, t.desc))))));
  },

  tab_trades(L, T, draw) {
    const t = this.trade ||= { with: null, give: [], get: [] };
    if (!t.with || t.with === L.userTeam) t.with = L.teams.find((x) => x.id !== L.userTeam).id;
    const O = S.teamById(L, t.with);
    t.give = t.give.filter((id) => T.roster.some((p) => p.id === id)); t.get = t.get.filter((id) => O.roster.some((p) => p.id === id));
    const list = (X, key) => h("div", { class: "scroll" }, h("table", { class: "tbl" }, head("OVR", "", "Player", ["Age"], ["Salary"], ["Pot"]), h("tbody", null, [...X.roster].sort((a, b) => overall(b) - overall(a)).map((p) => this.playerRow(p, () => {
      const l = t[key], i = l.indexOf(p.id); if (i >= 0) l.splice(i, 1); else if (l.length < S.TRADE_MAX) l.push(p.id); else toast(`Up to ${S.TRADE_MAX} players a side.`); this.audio.ui("click"); draw();
    }, t[key].includes(p.id), X, S.fmtMoney(p.sal), p.pot)))));
    const E = S.evaluateTrade(L, t.with, t.give, t.get), names = (X, ids) => ids.map((id) => shortName(X.roster.find((p) => p.id === id))).join(", ") || "nobody yet", some = t.give.length || t.get.length;
    return h("div", null, h("div", { class: "panel", style: { marginBottom: "14px" } }, h("div", { class: "row", style: { alignItems: "center", flexWrap: "wrap" } }, h("label", null, "Trade with "), h("select", { "aria-label": "Trade with", on: { change: (e) => { t.with = e.target.value; t.get = []; draw(); } } }, L.teams.filter((x) => x.id !== L.userTeam).map((x) => h("option", { value: x.id, selected: x.id === t.with }, `${x.city} ${x.name}`))), logo(O, 34), h("span", { class: "small muted" }, `Their cap space ${S.fmtMoney(S.capSpace(L, O.id))}`)),
      S.deadlineText(L) ? h("div", { class: `small ${S.deadlineDay(L) || !S.canTrade(L) ? "gold" : "muted"}`, style: { marginTop: "8px" } }, S.deadlineText(L)) : null,
      h("div", { style: { margin: "8px 0" } }, "You send ", h("b", null, names(T, t.give)), " and get ", h("b", null, names(O, t.get)), "."),
      h("div", { class: "meter2", title: "How they see it" }, h("i", { style: { width: `${Math.min(100, E.ratio * 80)}%`, background: E.ok ? "#4cd685" : E.ratio > 0.85 ? "#ffc93a" : "#ff5a3c" } })),
      h("div", { class: "row", style: { alignItems: "center", marginTop: "8px" } }, this.btn("Propose trade", () => { if (S.makeTrade(L, t.with, t.give, t.get)) { toast("Trade made!", "good"); t.give = []; t.get = []; this.save(); draw(); } }, "btn primary", { disabled: !E.ok }), some ? this.btn("Clear", () => { t.give = []; t.get = []; draw(); }) : null, h("span", { class: E.ok ? "gold" : "muted", role: "status" }, E.ok ? "They'll take it." : E.why))),
      h("div", { class: "grid2" }, panel("Your players", list(T, "give")), panel(`${O.city} ${O.name}`, list(O, "get"))));
  },

  tab_fa(L, T, draw) {
    const pos = this.faPos || "All", list = L.fa.filter((p) => pos === "All" || p.pos === pos).sort((a, b) => overall(b) - overall(a)).slice(0, 40);
    if (!list.some((p) => p.id === this.faSel)) this.faSel = list[0]?.id;
    const p = list.find((x) => x.id === this.faSel), why = p && S.signProblem(L, p);
    return h("div", null, h("div", { style: { marginBottom: "10px" } }, this.seg(["All", ...POSITIONS].map((x) => ({ id: x, name: x })), pos, (v) => { this.faPos = v; draw(); })),
      h("div", { class: "grid2" }, panel(`Free agents · cap space ${S.fmtMoney(S.capSpace(L))}`, h("div", { class: "scroll" }, h("table", { class: "tbl" }, head("OVR", "", "Player", ["Age"], ["Asks for"], ["Pot"]), h("tbody", null, list.map((x) => this.playerRow(x, () => { this.faSel = x.id; draw(); }, x === p, null, S.fmtMoney(x.sal), x.pot)))))),
        p ? h("div", { class: "col" }, panel(fullName(p), small(`${POS_NAMES[p.pos]} · ${p.age} · asks for ${S.fmtMoney(p.sal)} a season`), this.attrs(p)), this.btn(`Sign ${shortName(p)}`, () => { if (S.signFreeAgent(L, p.id)) toast(`${shortName(p)} signs with you!`, "good"); this.save(); draw(); }, "btn primary", { disabled: !!why }), why ? small(why) : null) : null));
  },

  tab_leaders(L) {
    const po = !!L.playoffs && this.leadPo;
    return h("div", null, L.playoffs ? h("div", { style: { marginBottom: "10px" } }, this.seg([{ id: false, name: "Season" }, { id: true, name: "Playoffs" }], !!po, (v) => { this.leadPo = v; this.redraw(); })) : null,
      h("div", { class: "grid3" }, Object.keys(S.STAT_KEYS).map((k) => panel(S.STAT_KEYS[k][0], S.leaders(L, k, 8, po).map((x, i) => h("div", { class: "xpline" }, h("span", { class: x.T.id === L.userTeam ? "gold" : "" }, `${i + 1}. ${shortName(x.p)} (${x.T.abbr})`), h("b", null, k === "sv" ? x.v.toFixed(3).replace(/^0/, "") : x.v)))))));
  },

  tab_history(L, T, draw) {
    const champs = panel("Carzzy Cup champions", L.champions.length ? [...L.champions].reverse().map((c) => h("div", { class: "xpline" }, h("span", null, `Season ${c.year}`), h("b", { class: c.id === L.userTeam ? "gold" : "" }, c.name))) : small("Nobody has won it yet."));
    if (!L.pro) return h("div", { class: "grid2" }, champs, panel("Best careers on your team", [...T.roster].filter((p) => p.pos !== "G").sort((a, b) => { const f = (p) => { const c = S.careerLine(p); return c.g + c.a; }; return f(b) - f(a); }).slice(0, 10).map((p) => { const c = S.careerLine(p); return h("div", { class: "xpline" }, h("span", null, fullName(p)), h("b", null, `${c.g} G, ${c.a} A in ${c.gp} games`)); })));
    const p = S.proPlayer(L);
    return h("div", { class: "grid2" }, panel(`${fullName(p)}'s career`, h("table", { class: "tbl" }, head("Season", "Club", ["OVR"], ...COLS.slice(0, 5).map((c) => [c[1]])), h("tbody", null, [...L.pro.history, L.phase === "offseason" ? null : { year: L.year, team: T.abbr, ovr: overall(p), ...p.s }].filter(Boolean).map((s) => h("tr", null, h("td", null, s.year), h("td", null, s.team), h("td", { class: "num" }, s.ovr), COLS.slice(0, 5).map(([k]) => h("td", { class: "num" }, statOf(s, k)))))))),
      h("div", { class: "col" }, L.pro.awards?.length ? panel("Trophies", L.pro.awards.map((a) => h("div", { class: "gold" }, icon("trophy"), ` ${a.name}, season ${a.year}`))) : null, champs));
  },

  // ---------------------------------------------------------------- Be a Pro
  proGoalsPanel(L) { return panel("Goals for the next game", S.proGoals(L).map((g) => h("div", { class: "xpline" }, h("span", null, g.text), h("b", { class: "gold" }, `+${g.xp} XP`)))); },
  tab_me(L, T, draw) {
    const p = S.proPlayer(L), q = L.pro.request, line = Math.floor(lineupOf(T)[p.pos].indexOf(p) / (p.pos === "D" ? 2 : 1)) + 1;
    return h("div", { class: "grid2" }, this.playerPanel(L, p, draw), h("div", { class: "col" },
      panel("Standing with the club", h("div", { class: "xpline" }, h("span", null, "Coach has you on"), h("b", null, p.inj ? "the injured list" : `${p.pos === "D" ? "pair" : "line"} ${line}`)), h("div", { class: "xpline" }, h("span", null, "Fame"), h("b", { class: "gold" }, `${L.pro.fame}/100`)), h("div", { class: "xpbar" }, h("div", { style: { width: `${L.pro.fame}%` } })), small("Points and goals the coach asks for raise your fame. A better player on a hot streak plays on the first line.")),
      panel("Trade request", S.deadlineText(L) ? h("div", { class: S.deadlineDay(L) ? "small gold" : "small muted", style: { marginBottom: "6px" } }, S.deadlineText(L)) : null, !q ? !S.canTrade(L) ? null : [small("Want a new club? Ask, and offers come in over the next games. You choose whether to go."), this.btn("Ask for a trade", () => { S.requestTrade(L); this.save(); draw(); }, "btn", { style: { marginTop: "8px" } })]
        : [q.offers.length ? q.offers.map((id) => { const t = S.teamById(L, id); return h("div", { class: "prow" }, logo(t, 34), h("span", { class: "grow" }, `${t.city} ${t.name}`, h("small", { class: "muted" }, ` · ${S.recordText(t.rec)}`)), this.btn("Accept", async () => { if (await confirmModal(`Join the ${t.city} ${t.name}?`, "You'll play for them from the next game.", { ok: "Accept" })) { S.acceptOffer(L, id); this.save(); this.show("hub"); } }, "btn small primary", { disabled: !S.canTrade(L) })); }) : small(!S.canTrade(L) || S.deadlineDay(L) ? "Your request stands. Clubs will call again in the preseason." : "Your agent is making calls. Play or simulate a game and check back."),
          this.btn("Take back the request", () => { S.cancelTradeRequest(L); this.save(); draw(); }, "btn small", { style: { marginTop: "8px" } })]),
      this.btn([icon("user"), " Change his look"], () => this.editLook(p, T, (v) => { setLook(p, v); this.save(); draw(); }))));
  },

  // ---------------------------------------------------------------- the draft
  tab_draft(L, T, draw) {
    const D = L.draft, on = S.draftTeam(L), mine = on === L.userTeam, n = L.teams.length, picks = [...D.picks].reverse();
    const pick = (p) => { S.draftPlayer(L, p.id); toast(`Welcome, ${fullName(p)}!`, "good"); S.draftToUser(L); this.save(); draw(); };
    return h("div", { class: "grid2" }, panel(on ? `Round ${Math.floor(D.pick / n) + 1} · pick ${D.pick % n + 1} · ${mine ? "YOU'RE ON THE CLOCK" : `${S.teamAbbr(L, on)} is picking`}` : "The draft is over",
      on ? h("div", { class: "row", style: { flexWrap: "wrap", marginBottom: "8px" } }, mine ? null : this.btn(["Go to your pick ", icon("play")], () => { S.draftToUser(L); this.save(); draw(); }, "btn primary"), this.btn("Draft for me", () => { S.autoDraft(L); this.save(); draw(); })) : null,
      small("Overall is how good he is now. Scouts guess how good he'll become."),
      h("div", { class: "scroll" }, h("table", { class: "tbl" }, head("OVR", "", "Prospect", ["Age"], ["Scouts"], [""]), h("tbody", null, D.pool.slice(0, 40).map((p) => h("tr", null, h("td", null, ovrBadge(overall(p))), h("td", null, p.pos), h("td", null, fullName(p)), h("td", { class: "num" }, p.age), h("td", { class: "num" }, h("b", { style: { color: ovrColor(p.scout) } }, p.scout)), h("td", { class: "num" }, mine ? this.btn("Draft", () => pick(p), "btn small primary", { "aria-label": `Draft ${fullName(p)}` }) : null))))))),
    panel("Picks so far", picks.length ? h("div", { class: "scroll" }, picks.map((x) => h("div", { class: "xpline" }, h("span", { class: x.team === L.userTeam ? "gold" : "" }, `${x.n}. ${S.teamAbbr(L, x.team)} · ${x.pos} ${x.name}`), h("b", null, x.ovr)))) : small("Nobody has been picked yet.")));
  },
});
