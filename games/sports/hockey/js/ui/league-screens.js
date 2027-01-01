// Custom leagues: the list of them, one league's teams, and a team's page (also the Teams tab of a season), where
// its name, colors, logo, players and captains can be changed. What a league is made of is in engine/leagues.js.
import { h, mount, toast, confirmModal } from "../../../football/js/ui/dom.js";
import { icon } from "../../../football/js/ui/icons.js";
import { logo } from "../../../football/js/ui/team-editor.js";
import { clubTile, clubBar } from "../../../football/js/ui/team-picker.js";
import { newSavedKey } from "../../../football/js/team-identity.js";

import { heightLabel, lookOf, setLook } from "../../../football/js/engine/looks.js";
import { TEAMS, POSITIONS, POS_NAMES, LETTER_NAMES, lettersOf, letterOf, setLetter, overall, fullName, shortName, teamRatings } from "../engine/data.js";
import { loadLeagues, saveLeagues } from "../engine/progress.js";
import * as G from "../engine/leagues.js";
import * as S from "../engine/season.js";
import { Screens, SHOWN_ON, NEW_LOOK } from "./screens.js";

const DIVISIONS = ["East", "West"];
const byPlace = (T) => [...T.roster].sort((a, b) => POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos) || overall(b) - overall(a));

Object.assign(Screens.prototype, {
  saveLeagues(list) { if (!saveLeagues(list)) toast("Couldn't save your leagues.", "bad"); },
  // The league picker above the teams (new season, Be a Pro, quick game). value: its key, or "" for the CHL.
  leaguePick(value, fn) {
    const list = loadLeagues();
    if (!list.length) return null;
    return h("div", { class: "opt", style: { maxWidth: "760px", marginBottom: "12px" } }, h("label", null, "League"),
      h("select", { "aria-label": "League", on: { change: (e) => { this.audio.ui("click"); fn(e.target.value); } } }, [{ key: "", name: "CHL (Carzzy Hockey League)" }, ...list].map((l) => h("option", { value: l.key, selected: l.key === value }, l.name))));
  },

  // ---------------------------------------------------------------- your leagues
  scr_leagues() {
    const list = loadLeagues(), full = list.length >= G.MAX_LEAGUES;
    const create = (scratch) => {
      let n = 1, name = "My League";
      while (list.some((l) => l.name.toLowerCase() === name.toLowerCase())) name = `My League ${++n}`;
      const lg = G.newLeague(newSavedKey(), name, scratch);
      list.push(lg); this.saveLeagues(list);
      this.show("leagueEdit", lg.key);
    };
    const make = (ico, title, text, scratch) => h("button", { class: "clubcard", disabled: full, on: { click: () => { this.audio.ui("confirm"); create(scratch); } } }, h("span", { class: "gold", style: { fontSize: "24px" } }, icon(ico)), h("span", null, h("b", null, title), h("br"), h("small", { class: "muted" }, text)));
    this.root.appendChild(h("div", { class: "screen full" }, h("div", { class: "topbar" }, this.back(), h("h1", null, "Custom Leagues")),
      h("div", { class: "small muted", style: { maxWidth: "720px", marginBottom: "14px", lineHeight: 1.6 } }, "Make your own 16-team league: change every team's name, colors and logo, every player's name, number and look, and who wears the C. Then play a season, a Be a Pro career or a quick game in it."),
      h("div", { class: "grid2", style: { marginBottom: "16px" } }, make("gear", "Start from the CHL", "Keep the clubs you like and change the rest", false), make("plus", "Start with 16 new teams", "Every team and player is new. Rename and redesign them all", true)),
      full ? h("div", { class: "small muted", style: { marginBottom: "12px" } }, `You can keep up to ${G.MAX_LEAGUES} leagues. Delete one to make another.`) : null,
      list.length ? h("div", { class: "panel" }, h("h3", null, "Your leagues"), list.map((lg) => h("div", { class: "prow lgrow" }, h("span", { class: "lglogos", "aria-hidden": "true" }, TEAMS.slice(0, 4).map((d) => logo(G.leagueTeam(lg, d.id), 64))),
        h("span", { class: "grow" }, h("b", null, lg.name), h("br"), h("small", { class: "muted" }, changedText(lg))), this.btn([icon("gear"), " Edit"], () => this.show("leagueEdit", lg.key), "btn small"), this.btn(["Season ", icon("play")], () => this.playLeague(lg.key), "btn small primary")))) : null,
      this.app.signedIn() ? null : h("div", { class: "small gold", style: { marginTop: "12px" } }, "You're signed out, so leagues are gone when you leave this page. Sign in to keep them.")));
    this.escTo("main");
  },
  playLeague(key) { this.seasonCfg = { ...(this.seasonCfg || this.newCfg()), league: key, useCustom: false }; this.show("seasonNew"); },

  // ---------------------------------------------------------------- one league
  scr_leagueEdit(key) {
    const list = loadLeagues(), lg = list.find((l) => l.key === key), leave = () => this.show("leagues");
    if (!lg) { leave(); return; }
    const title = h("h1", null, lg.name), err = h("div", { class: "small red", role: "alert", style: { minHeight: "1.3em" } });
    const name = h("input", { type: "text", value: lg.name, maxlength: String(G.LEAGUE_NAME_MAX), "aria-label": "League name", autocomplete: "off", spellcheck: "false", style: { width: "260px" }, on: { input: () => {
      const v = name.value.replace(/\s+/g, " ").trim(), bad = G.leagueNameProblem(v, list.filter((l) => l !== lg));
      err.textContent = bad;
      if (!bad) { lg.name = v; title.textContent = v; this.saveLeagues(list); }
    } } });
    this.root.appendChild(h("div", { class: "screen full" }, h("div", { class: "topbar" }, this.backBtn("Custom Leagues", leave), title),
      h("div", { class: "panel", style: { maxWidth: "760px", marginBottom: "16px" } }, this.opt("League name", name), err,
        h("div", { class: "row", style: { flexWrap: "wrap", alignItems: "center" } }, this.btn(["Start a season ", icon("play")], () => this.playLeague(key), "btn primary"), this.btn([icon("trash"), " Delete league"], async () => {
          if (!(await confirmModal(`Delete ${lg.name}?`, "Its teams and players will be gone for good. Seasons you already started in it aren't affected.", { ok: "Delete league", danger: true }))) return;
          this.saveLeagues(list.filter((l) => l !== lg));
          this.app.dropLogos(...G.leagueTeams(lg));
          toast("League deleted."); leave();
        }, "btn danger"), h("span", { class: "small muted" }, "Everything saves by itself."))),
      DIVISIONS.map((div) => [h("h3", { style: { marginTop: "16px" } }, `${div} division`), h("div", { class: "tp-grid" }, TEAMS.filter((d) => d.div === div).map((d) => {
        const T = G.leagueTeam(lg, d.id);
        return clubTile(T, { on: false, note: `${teamRatings(T).ovr} overall${G.isChanged(lg, d.id) ? " · Changed" : ""}`, click: () => { this.audio.ui("confirm"); this.show("leagueTeam", { key, id: d.id }); } });
      }))])));
    this.escTo(leave);
  },

  // ---------------------------------------------------------------- one of its teams
  scr_leagueTeam({ key, id }) {
    const list = loadLeagues(), lg = list.find((l) => l.key === key), d = G.slotDef(id), leave = () => this.show("leagueEdit", key), again = () => this.show("leagueTeam", { key, id });
    if (!lg) { this.show("leagues"); return; }
    const save = () => this.saveLeagues(list);
    const T = G.leagueTeam(lg, id), club = clubBar(T), others = TEAMS.filter((x) => x.id !== id).map((x) => G.leagueTeam(lg, x.id));
    const edit = (fresh) => this.show("teamEdit", {
      title: fresh ? "New team" : "Edit team", team: fresh ? NEW_LOOK : T, others: G.rivals(others), original: null, shownOn: SHOWN_ON, inUse: this.app.logoInUse,
      save: (v) => { G.setLeagueIdentity(lg, id, v, fresh); save(); if (fresh) this.app.dropLogos(T); }, reset: () => {}, back: again,
    });
    const body = h("div"), draw = () => {
      const now = G.leagueTeam(lg, id), q = lg.teams[id]?.quality ?? d.quality, near = G.STRENGTHS.reduce((a, b) => (Math.abs(b.id - q) < Math.abs(a.id - q) ? b : a));
      mount(body, this.teamSheet({
        T: now,
        editPlayer: (p, f) => { const r = G.editLeaguePlayer(lg, id, p.id, f); if (!r.error) save(); return r; },
        setLook: (p, look) => { const r = G.editLeaguePlayer(lg, id, p.id, { ...p, look }); if (r.error) toast(r.error, "bad"); else save(); },
        setLetter: (spot, pid) => { G.setLeagueLetter(lg, id, spot, pid); save(); },
        top: h("div", { class: "panel" }, h("h3", null, "Team"), this.opt("Strength", this.seg(G.STRENGTHS, near.id, (v) => { G.setStrength(lg, id, v); save(); draw(); }), h("span", { class: "small muted" }, `${teamRatings(now).ovr} overall`)),
          h("div", { class: "row", style: { flexWrap: "wrap" } },
            this.btn([icon("dice"), " New random players"], async () => { if (await confirmModal("Replace every player?", `The ${T.name} get a whole new roster, and your changes to these players are lost.`, { ok: "Replace players", danger: true })) { G.newPlayers(lg, id); save(); draw(); } }, "btn small"),
            this.btn([icon("plus"), " Replace with a new team"], () => edit(true), "btn small"),
            G.isChanged(lg, id) ? this.btn([icon("replay"), ` Back to the ${d.city} ${d.name}`], async () => {
              if (others.some((x) => x.abbr === d.id || x.name === d.name)) { toast(`Another team is using the name ${d.name} or ${d.id}. Change that one first.`, "bad", 4500); return; }
              if (await confirmModal(`Back to the ${d.city} ${d.name}?`, "Everything you changed about this team and its players is lost.", { ok: "Change back", danger: true })) { G.resetLeagueTeam(lg, id); save(); this.app.dropLogos(T); again(); }
            }, "btn small") : null)),
      }, draw));
    };
    this.root.appendChild(h("div", { class: "screen full" }, h("div", { class: "topbar clubbar", style: club.style }, club.ghost, this.backBtn("All teams", leave), logo(T, 136), h("div", { class: "grow" }, h("h1", null, `${T.city} ${T.name}`), h("div", { class: "small muted" }, `${lg.name} · ${T.div} division`)),
      this.btn([icon("gear"), " Edit name, colors and logo"], () => edit(false), "btn small")), body));
    draw();
    this.escTo(leave);
  },

  // A team's players, and who wears the letters. o: { T, editPlayer(p, f), setLook(p, look), setLetter(spot, pid), top, stats (a season's) }
  teamSheet(o, draw) {
    const { T } = o, list = byPlace(T);
    if (!list.some((p) => p.id === this.sheetSel)) this.sheetSel = list[0].id;
    const p = list.find((x) => x.id === this.sheetSel), look = lookOf(p), letter = letterOf(T, p);
    return h("div", { class: "grid2" },
      h("div", { class: "col" }, h("div", { class: "panel" }, h("h3", null, "Players"), h("div", { class: "scroll" }, h("table", { class: "tbl" }, h("thead", null, h("tr", null, h("th", null, "OVR"), h("th", null, ""), h("th", null, "Player"), h("th", { class: "num" }, "Age"), h("th", { class: "num" }, "No."))),
        h("tbody", null, list.map((x) => this.playerRow(x, () => { this.sheetSel = x.id; this.audio.ui("click"); draw(); }, x === p, T, x.num)))))),
        this.lettersPanel(T, (spot, pid) => { o.setLetter(spot, pid); draw(); })),
      h("div", { class: "col" },
        h("div", { class: "panel" }, h("h3", null, fullName(p)), h("div", { class: "small muted", style: { marginBottom: "8px" } }, [`#${p.num}`, LETTER_NAMES[letter], POS_NAMES[p.pos], `${p.age} years old`, heightLabel(look.h), `shoots ${p.hand === "R" ? "right" : "left"}`].filter(Boolean).join(" · ")),
          h("div", { class: "row", style: { flexWrap: "wrap", marginBottom: "10px" } },
            this.btn([icon("gear"), " Edit name and number"], () => this.playerForm(null, p, draw, { T, save: (f) => o.editPlayer(p, f) }), "btn primary"),
            this.btn([icon("user"), " Change his look"], () => this.editLook(p, T, (v) => { o.setLook(p, v); draw(); }))),
          this.attrs(p), o.stats ? this.statTable(p, [["Season", p.s], ["Playoffs", p.ps]]) : null), o.top));
  },
  // set(spot, id): null when the coach decides (Be a Pro).
  lettersPanel(T, set) {
    const l = lettersOf(T), can = byPlace(T).filter((p) => p.pos !== "G");
    return h("div", { class: "panel" }, h("h3", null, "Captains"), [["C", "Captain", l.C], ["A", "Alternate captain", l.A[0]], ["A", "Alternate captain", l.A[1]]].map(([c, name, id], spot) => h("div", { class: "opt" }, h("label", null, h("span", { class: "letter" }, c), ` ${name}`),
      h("select", { "aria-label": spot ? `${name} ${spot}` : name, on: { change: (e) => { this.audio.ui("confirm"); set(spot, e.target.value); } } }, can.map((p) => h("option", { value: p.id, selected: p.id === id }, `#${p.num} ${shortName(p)} (${p.pos}, ${overall(p)})`))))),
      h("div", { class: "small muted" }, "They wear the C and the A on their jerseys. Goalies can't be captains."));
  },

  // ---------------------------------------------------------------- the other teams in a season
  tab_teams(L, T, draw) {
    const rest = L.teams.filter((t) => t.id !== L.userTeam), X = rest.find((t) => t.id === this.teamSel) || rest[0], original = L.league ? null : G.slotDef(X.id);
    return h("div", null, h("div", { class: "panel", style: { marginBottom: "14px" } }, h("div", { class: "row", style: { alignItems: "center", flexWrap: "wrap" } }, logo(X, 68),
      h("select", { "aria-label": "Team", on: { change: (e) => { this.teamSel = e.target.value; this.audio.ui("click"); draw(); } } }, rest.map((t) => h("option", { value: t.id, selected: t === X }, `${t.city} ${t.name}`))),
      h("span", { class: "small muted grow" }, `${S.recordText(X.rec)} · ${teamRatings(X).ovr} overall`),
      this.btn([icon("gear"), " Edit name, colors and logo"], () => this.show("teamEdit", {
        title: "Edit team", team: X, others: L.league ? G.rivals(L.teams.filter((t) => t !== X)) : L.teams.filter((t) => t !== X), original, shownOn: SHOWN_ON, inUse: this.app.logoInUse,
        save: (v) => { S.setTeamIdentity(L, X.id, v); this.save(); }, reset: () => { S.resetTeamIdentity(L, X.id); this.save(); }, back: () => this.show("hub"),
      }), "btn small")),
      h("div", { class: "small muted", style: { marginTop: "8px" } }, "Change any team in your league: its name, colors and logo, its players' names, numbers and looks, and its captains.")),
    this.teamSheet({
      T: X, stats: true, editPlayer: (p, f) => { const r = S.editPlayer(L, p.id, f, X.id); if (!r.error) this.save(); return r; },
      setLook: (p, v) => { setLook(p, v); this.save(); }, setLetter: (spot, pid) => { setLetter(X, spot, pid); this.save(); },
    }, draw));
  },
});
function changedText(lg) { const n = TEAMS.filter((d) => G.isChanged(lg, d.id)).length; return n ? `${n} of 16 teams changed` : "Same as the CHL so far"; }
