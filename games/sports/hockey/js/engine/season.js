// The CHL season: schedule, standings, playoffs, contracts, trades, training, the draft, and Be a Pro careers.
// A league is plain data (saved as JSON). Everything random uses the league's own generator, kept in L.rs.
import { mulberry32, gauss, clamp, shuffle, weightedPick, randInt } from "../../../football/js/engine/util.js";
import { setLook } from "../../../football/js/engine/looks.js";
import { leagueTeam, checkBasics } from "./leagues.js";
import { TEAMS, BASE, POSITIONS, ROSTER_COUNTS, KEY_ATTRS, ATTRS, makeTeam, makePlayer, assignNumbers, overall, lineupOf, teamRatings, setPlayerSerial, fullName, shortName, lettersOf, setLetter } from "./data.js";

export const SEASON_LENGTHS = [15, 30, 45];
export const SERIES_LENGTHS = [1, 3, 5, 7];
export const SALARY_CAP = 90;
export const MIN_SALARY = 0.8;
export const MAX_ROSTER = 27;
export const MIN_AT_POS = { C: 4, LW: 4, RW: 4, D: 6, G: 2 };
export const DRAFT_ROUNDS = 4;
export const TRADE_MAX = 4;
export const TRAINING = [
  { id: "balanced", name: "Balanced", desc: "Everyone improves a little", icon: "flip", attrs: null },
  { id: "skating", name: "Skating", desc: "Speed, acceleration and agility", icon: "bolt", attrs: ["spd", "acl", "agi", "sta"] },
  { id: "shooting", name: "Shooting", desc: "Shot power and accuracy", icon: "target", attrs: ["shp", "sha"] },
  { id: "puck", name: "Puck skills", desc: "Stickhandling, passing and face-offs", icon: "puck", attrs: ["hnd", "pas", "fo"] },
  { id: "defense", name: "Defense", desc: "Checking, strength and positioning", icon: "shield", attrs: ["def", "chk", "str"] },
  { id: "goalies", name: "Goaltending", desc: "Everything your goalies need", icon: "castle", attrs: ["ref", "glv", "blk", "reb"] },
];
export const ROUND_NAMES = ["Division semifinals", "Division finals", "Carzzy Cup Final"];
export const AWARDS = [["mvp", "Most Valuable Player"], ["goals", "Top Goal Scorer"], ["defense", "Best Defenseman"], ["goalie", "Best Goalie"], ["rookie", "Rookie of the Year"]];

const round1 = (v) => Math.round(v * 10) / 10;
function rand(L, fn) { const r = mulberry32(0); r.set(L.rs); const v = fn(r); L.rs = r.get(); return v; }
export const blankLine = () => ({ gp: 0, g: 0, a: 0, sog: 0, hit: 0, blk: 0, pim: 0, toi: 0, fow: 0, fol: 0, pm: 0, tk: 0, ppg: 0, sv: 0, sa: 0, ga: 0, w: 0, so: 0 });
const addLine = (to, s) => { for (const k in s) if (typeof s[k] === "number") to[k] = round1((to[k] || 0) + s[k]); };

// ---------------------------------------------------------------- making a league
// A team the player builds takes a club's place in its division, so there are still 16. It starts a little weak.
export const CUSTOM_TEAM_ID = "CUS";
export const REPLACED_BY_CUSTOM = { East: "BUF", West: "VAN" };
export const customTeamDef = (ident, div) => ({ ...ident, id: CUSTOM_TEAM_ID, div, custom: true, style: { shoot: 0.55, hit: 0.5, fore: 0.55 }, quality: -1 });
// league: a custom league (leagues.js) to play in instead of the CHL.
// custom: { identity, div } to play as one (userTeam is then ignored). identity: a new look for the club userTeam.
export function createLeague({ userTeam, difficulty = 1, periodMin = 3, games = 30, series = 3, seed = (Math.random() * 2 ** 31) | 0, identity = null, custom = null, rules = null, league = null } = {}) {
  if (league) identity = custom = null;
  if (custom) userTeam = CUSTOM_TEAM_ID;
  const L = { v: 1, year: 1, userTeam, difficulty, periodMin, games, series, rs: seed, serial: 1, phase: "preseason", week: 0, training: "balanced", news: [], fa: [], playoffs: null, champions: [], awards: [], rules, champ: null };
  if (league) L.league = { key: league.key, name: league.name };
  const defs = custom ? TEAMS.map((d) => (d.id === REPLACED_BY_CUSTOM[custom.div] ? customTeamDef(custom.identity, custom.div) : d)) : TEAMS;
  L.teams = defs.map((d) => { const T = league ? leagueTeam(league, d.id) : makeTeam(d, d.custom ? Math.abs(seed) % 9973 : 0); delete T.style; T.style = { ...d.style }; T.rec = blankRec(); return T; });
  if (identity) setTeamIdentity(L, userTeam, identity);
  for (const T of L.teams) fitCap(L, T);
  rand(L, (rng) => { for (let i = 0; i < 40; i++) L.fa.push(newFA(L, rng, POSITIONS[i % 5], -6 - rng() * 8)); });
  for (const T of L.teams) { T.letters = lettersOf(T); for (const p of T.roster) p.s = blankLine(); }
  makeSchedule(L);
  addNews(L, `Season ${L.year} is here. ${teamName(L, userTeam)} open the preseason ${nextOpponentText(L)}.`);
  return L;
}
const blankRec = () => ({ w: 0, l: 0, otl: 0, gf: 0, ga: 0, streak: 0, last: [] });
const newId = (L) => `n${L.serial++}`;
function newFA(L, rng, pos, level, age = randInt(rng, 23, 35)) {
  const p = makePlayer(rng, pos, level, { age, id: newId(L) });
  p.sal = marketValue(p); p.yrs = 1; p.s = blankLine();
  return p;
}
// Starting contracts, scaled so every club starts under the cap.
function fitCap(L, T) {
  rand(L, (rng) => {
    for (const p of T.roster) { p.sal = marketValue(p); p.yrs = 1 + Math.floor(rng() * contractLength(p)); }
    const total = payroll(T), limit = SALARY_CAP * (0.9 + rng() * 0.06);
    if (total > limit) for (const p of T.roster) p.sal = Math.max(MIN_SALARY, round1(p.sal * limit / total));
  });
}

export function createProLeague({ team, created, seed, difficulty = 1, periodMin = 3, games = 30, series = 3, rules = null, league = null }) {
  const L = createLeague({ userTeam: team, difficulty, periodMin, games, series, seed, rules, league });
  const T = teamById(L, team);
  rand(L, (rng) => {
    const p = makePlayer(rng, created.pos, 0, { age: 19, id: "pro" });
    // a rookie with room to grow, shaped by his play style
    for (const k of ATTRS) p.r[k] = Math.round(clamp((p.r[k] < 50 ? p.r[k] : p.r[k] * 0.35 + 72 * 0.65 - 1), 15, 99));
    for (const k of PRO_STYLES.find((s) => s.id === created.style)?.boost || []) p.r[k] += 8;
    Object.assign(p, { first: created.first, last: created.last, num: created.num, hand: created.hand, look: created.look, pot: 97, sal: 1.2, yrs: 3, s: blankLine(), pro: true, sp: 3 });
    const had = T.roster.find((q) => q.num === p.num);
    if (had) { had.num = 0; }
    const out = T.roster.filter((q) => q.pos === p.pos).sort((a, b) => overall(a) - overall(b))[0];
    T.roster[T.roster.indexOf(out)] = p;
    assignNumbers(T.roster, rng);
  });
  T.letters = lettersOf(T);
  L.pro = { id: "pro", style: created.style, fame: 0, history: [], request: null, goals: null, streak: 0 };
  proLine(L);
  makeProGoals(L);
  L.news = [];
  addNews(L, `${fullName(proPlayer(L))} signs a first contract with the ${teamName(L, team)}.`, "good");
  return L;
}
export const PRO_STYLES = [
  { id: "sniper", name: "Sniper", desc: "Finds corners from anywhere", boost: ["sha", "shp"], icon: "target" },
  { id: "playmaker", name: "Playmaker", desc: "Sees passes first", boost: ["pas", "hnd"], icon: "flip" },
  { id: "speedster", name: "Speedster", desc: "Gone before they turn", boost: ["spd", "acl"], icon: "bolt" },
  { id: "power", name: "Power Forward", desc: "Goes through people", boost: ["chk", "str"], icon: "shield" },
  { id: "twoway", name: "Two-Way", desc: "Good at both ends", boost: ["def", "sta"], icon: "medal" },
];
export const proPlayer = (L) => (L.pro ? teamById(L, L.userTeam).roster.find((p) => p.id === L.pro.id) : null);
// A pro starts on the second line and earns the first.
export function proLine(L) {
  const T = teamById(L, L.userTeam), p = proPlayer(L);
  if (!p) return 0;
  T.lineup = null;
  const Lp = lineupOf(T), list = Lp[p.pos], me = list.indexOf(p);
  const best = list.filter((q) => q !== p), step = p.pos === "D" ? 2 : 1;
  const want = overall(p) >= overall(best[0]) - 1 || L.pro.fame >= 60 ? 0 : step;
  if (me !== want) best.splice(want, 0, p); else best.splice(me, 0, p);
  T.lineup = { [p.pos]: best.slice(0, p.pos === "D" ? 6 : 4).map((q) => q.id) };
  return want / step + 1;
}

// ---- goals the coach sets a pro for each game
const PRO_GOALS = [
  { id: "point", text: "Get a point", xp: 60, ok: (s) => s.g + s.a >= 1 }, { id: "goal", text: "Score a goal", xp: 90, ok: (s) => s.g >= 1 },
  { id: "assist", text: "Set up a goal", xp: 80, ok: (s) => s.a >= 1 }, { id: "shots", text: "Get 3 shots on goal", xp: 60, ok: (s) => s.sog >= 3 },
  { id: "hits", text: "Land 2 checks", xp: 50, ok: (s) => s.hit >= 2 }, { id: "clean", text: "Stay out of the box", xp: 40, ok: (s) => s.pim === 0 },
  { id: "take", text: "Take the puck away twice", xp: 60, ok: (s) => s.tk >= 2 }, { id: "plus", text: "Finish with a plus rating", xp: 60, ok: (s) => s.pm > 0 },
  { id: "two", text: "Get 2 points", xp: 130, ok: (s) => s.g + s.a >= 2 },
];
function makeProGoals(L) { rand(L, (rng) => { L.pro.goals = shuffle(rng, PRO_GOALS.map((g) => g.id)).slice(0, 3); }); }
export const proGoals = (L) => (L.pro?.goals || []).map((id) => PRO_GOALS.find((g) => g.id === id));
export function checkProGoals(L, line) { return proGoals(L).map((g) => ({ ...g, done: g.ok(line || blankLine()) })); }

// ---------------------------------------------------------------- teams
export const teamById = (L, id) => L.teams.find((t) => t.id === id);
export const teamAbbr = (L, id) => teamById(L, id)?.abbr || id;
export const teamName = (L, id) => { const t = teamById(L, id); return t ? `${t.city} ${t.name}` : id; };
export function setTeamIdentity(L, id, ident) {
  const T = teamById(L, id);
  for (const k of ["city", "name", "abbr", "primary", "secondary", "accent"]) T[k] = ident[k];
  T.logo = { ...ident.logo }; T.custom = true;
}
// Back to the club's own name, colors and logo.
export function resetTeamIdentity(L, id) {
  const d = TEAMS.find((t) => t.id === id);
  if (d) { setTeamIdentity(L, id, { ...d, abbr: d.id }); delete teamById(L, id).custom; }
}
export function addNews(L, text, kind = "info") { L.news.unshift({ text, kind, week: L.week, phase: L.phase, year: L.year }); L.news.length = Math.min(40, L.news.length); }

// ---------------------------------------------------------------- schedule and standings
// Preseason games come first. They're real games, but don't count in the standings or the stats, and nobody gets hurt.
export const PRESEASON_GAMES = 3;
function makeSchedule(L) {
  rand(L, (rng) => {
    const ids = shuffle(rng, L.teams.map((t) => t.id)), n = ids.length, single = [];
    for (let r = 0; r < n - 1; r++) {
      const day = [];
      for (let i = 0; i < n / 2; i++) {
        const a = ids[i], b = ids[n - 1 - i];
        day.push((r + i) % 2 ? { h: a, a: b } : { h: b, a });
      }
      single.push(day);
      ids.splice(1, 0, ids.pop());
    }
    L.preseason = shuffle(rng, [...single]).slice(0, PRESEASON_GAMES).map((day) => day.map((g) => ({ ...g })));
    L.schedule = [];
    for (let c = 0; L.schedule.length < L.games; c++) for (const day of shuffle(rng, [...single])) if (L.schedule.length < L.games) L.schedule.push(day.map((g) => (c % 2 ? { h: g.a, a: g.h } : { ...g })));
  });
}
export function weekGames(L) {
  if (L.phase === "preseason") return L.preseason[L.week] || [];
  if (L.phase === "regular") return L.schedule[L.week] || [];
  if (L.phase === "playoffs") return L.playoffs.day;
  return [];
}
export const isUserGame = (L, g) => g.h === L.userTeam || g.a === L.userTeam;
export const userGame = (L) => weekGames(L).find((g) => !g.played && isUserGame(L, g)) || null;
function nextOpponentText(L) { const g = userGame(L); return g ? (g.h === L.userTeam ? `at home against the ${teamName(L, g.a)}` : `on the road against the ${teamName(L, g.h)}`) : ""; }
export function weekLabel(L) {
  if (L.phase === "preseason") return `Preseason game ${L.week + 1} of ${L.preseason.length}`;
  if (L.phase === "regular") return `Game ${Math.min(L.week + 1, L.games)} of ${L.games}`;
  if (L.phase === "playoffs") return ROUND_NAMES[L.playoffs.round];
  return L.phase === "offseason" ? "Offseason" : `Season ${L.year}`;
}
export const pointsOf = (r) => r.w * 2 + r.otl;
export const recordText = (r) => `${r.w}-${r.l}-${r.otl}`;
export function standings(L, div = null) {
  return L.teams.filter((t) => !div || t.div === div).sort((a, b) => pointsOf(b.rec) - pointsOf(a.rec) || b.rec.w - a.rec.w || (b.rec.gf - b.rec.ga) - (a.rec.gf - a.rec.ga) || b.rec.gf - a.rec.gf);
}

function applyResult(L, g, playoff) {
  const H = teamById(L, g.h), A = teamById(L, g.a), hw = g.hs > g.as;
  if (playoff || L.phase === "preseason") return;
  for (const [T, us, them, won] of [[H, g.hs, g.as, hw], [A, g.as, g.hs, !hw]]) {
    const r = T.rec;
    r.gf += us; r.ga += them;
    if (won) { r.w++; r.streak = r.streak > 0 ? r.streak + 1 : 1; } else { if (g.ot) r.otl++; else r.l++; r.streak = r.streak < 0 ? r.streak - 1 : -1; }
    r.last.push(won ? "W" : g.ot ? "O" : "L");
    if (r.last.length > 5) r.last.shift();
  }
}

// ---------------------------------------------------------------- simulating a game
function poisson(rng, m) { let k = 0, p = Math.exp(-m), s = p; const u = rng(); while (u > s && k < 14) { k++; p *= m / k; s += p; } return k; }
export function simGame(L, g) {
  const playoff = L.phase === "playoffs", H = teamById(L, g.h), A = teamById(L, g.a);
  rand(L, (rng) => {
    const R = [teamRatings(H), teamRatings(A)], T = [H, A];
    // a CPU team rests its starting goalie now and then
    const lam = (i) => clamp(3.05 + (R[i].off - (R[1 - i].def * 0.45 + R[1 - i].gl * 0.55)) * 0.115 + (i === 0 ? 0.18 : -0.05) + 0.25, 0.9, 7);
    const s = [poisson(rng, lam(0)), poisson(rng, lam(1))];
    g.ot = s[0] === s[1]; g.so = g.ot && !playoff && rng() < 0.4;
    const lines = {}, line = (p) => (lines[p.id] ||= blankLine());
    const inReg = [...s];
    if (g.ot) { const w = rng() < clamp(0.52 + (R[0].ovr - R[1].ovr) * 0.02, 0.2, 0.8) ? 0 : 1; s[w]++; if (!g.so) inReg[w]++; }
    T.forEach((t, i) => {
      const Lp = lineupOf(t);
      const all = [];
      for (const pos of ["C", "LW", "RW", "D"]) Lp[pos].forEach((p, k) => { const depth = pos === "D" ? Math.floor(k / 2) : k; all.push({ p, w: Math.pow(overall(p) / 80, 4) * [1.6, 1.15, 0.75, 0.45][depth], pos }); });
      for (const x of all) {
        const l = line(x.p), r = x.p.r;
        l.gp = 1; l.toi = Math.round(700 + x.w * 330);
        l.sog = poisson(rng, x.w * (x.pos === "D" ? 1 : 1.7) * (0.6 + r.sha / 200));
        l.hit = poisson(rng, x.w * (r.chk - 45) / 38); l.blk = poisson(rng, x.pos === "D" ? 0.8 * x.w : 0.2);
        l.tk = poisson(rng, r.def / 110); l.pim = rng() < 0.06 ? 2 : 0;
        if (x.pos === "C") { const n = Math.round(12 * x.w); l.fow = Math.round(n * clamp(0.5 + (r.fo - 74) * 0.008 + gauss(rng) * 0.08, 0.2, 0.8)); l.fol = n - l.fow; }
      }
      for (let n = 0; n < inReg[i]; n++) {
        const sc = weightedPick(rng, all, (x) => x.w * (x.pos === "D" ? 0.33 : 1) * Math.pow(x.p.r.sha / 75, 1.5));
        line(sc.p).g++; line(sc.p).sog++;
        if (rng() < 0.16) line(sc.p).ppg++;
        const helpers = rng() < 0.08 ? 0 : rng() < 0.25 ? 1 : 2, used = new Set([sc.p.id]);
        for (let k = 0; k < helpers; k++) { const as = weightedPick(rng, all.filter((x) => !used.has(x.p.id)), (x) => x.w * Math.pow(x.p.r.pas / 75, 1.5)); used.add(as.p.id); line(as.p).a++; }
      }
      const diff = inReg[i] - inReg[1 - i];
      for (const x of all) line(x.p).pm = Math.round(diff * (0.15 + rng() * 0.5));
    });
    T.forEach((t, i) => {
      const gl = lineupOf(t).G[0], l = line(gl), shots = T[1 - i].roster.reduce((n, p) => n + (lines[p.id]?.sog || 0), 0);
      l.gp = 1; l.ga = inReg[1 - i]; l.sa = Math.max(shots, l.ga + 8); l.sv = l.sa - l.ga; l.w = s[i] > s[1 - i] ? 1 : 0; l.so = l.ga === 0 ? 1 : 0; l.toi = 3600;
    });
    [g.hs, g.as] = s;
    finishGame(L, g, lines, playoff, rng);
  });
}

// Records a game that was really played. The match's home team is side 0.
export function recordUserGame(L, g, M) {
  const playoff = L.phase === "playoffs";
  [g.hs, g.as] = M.score; g.ot = M.isOT || !!M.so; g.so = !!M.viaSO; g.real = true;
  const lines = {};
  M.teams.forEach((T, i) => { for (const p of T.roster) { const s = M.stats[p.id]; if (!s) continue; const l = { ...blankLine(), ...s, gp: 1, toi: Math.round(s.toi) }; if (p.pos === "G") { l.w = M.winner === i ? 1 : 0; l.so = l.ga === 0 && l.sa > 5 ? 1 : 0; } lines[p.id] = l; } });
  rand(L, (rng) => finishGame(L, g, lines, playoff, rng));
}

function finishGame(L, g, lines, playoff, rng) {
  const pre = L.phase === "preseason";
  g.played = true;
  applyResult(L, g, playoff);
  if (isUserGame(L, g) && !L.pro) L.points = coachPoints(L, false) + (pre ? 1 : (g.h === L.userTeam) === (g.hs > g.as) ? 2 : 1) * 30 / L.games;
  for (const id of [g.h, g.a]) {
    const T = teamById(L, id), mine = id === L.userTeam;
    for (const p of T.roster) {
      if (p.inj > 0) p.inj--;
      const l = lines[p.id];
      if (!l) continue;
      if (playoff) addLine(p.ps ||= blankLine(), l); else if (!pre) addLine(p.s, l);
      const bonus = p.pos === "G" ? l.sv * 1.3 + l.w * 14 + l.so * 25 : l.g * 14 + l.a * 9 + l.sog * 2 + l.hit * 2 + l.blk * 2 + l.tk + Math.max(0, l.pm) * 2;
      gainXP(L, p, (14 + bonus) * (pre ? 0.5 : 1), mine, rng);
      if (!pre && !p.pro && rng() < 0.006) { p.inj = randInt(rng, 1, 6); if (mine) addNews(L, `${fullName(p)} is hurt and will miss ${p.inj} game${p.inj > 1 ? "s" : ""}.`, "bad"); }
      if (l.g >= 3) addNews(L, `Hat trick! ${fullName(p)} (${T.abbr}) scores ${l.g} against ${teamAbbr(L, id === g.h ? g.a : g.h)}.`);
    }
  }
}

// ---------------------------------------------------------------- player levels, training, upgrades
export const xpForPlayerLevel = (lvl) => 150 + (lvl - 1) * 35;
function gainXP(L, p, xp, mine, rng) {
  const young = p.age < 23 ? 1.3 : p.age < 27 ? 1.1 : p.age < 31 ? 0.9 : 0.65;
  p.xp += Math.round(xp * young * (p.pro ? 2.8 : 1) * 30 / L.games);
  while (p.xp >= xpForPlayerLevel(p.lvl)) {
    p.xp -= xpForPlayerLevel(p.lvl); p.lvl++;
    if (mine) p.sp = (p.sp || 0) + 1; else autoUpgrade(L, p, rng);
    if (mine && !p.pro) { const f = TRAINING.find((t) => t.id === L.training); trainOne(p, f.attrs, rng); }
  }
}
function trainOne(p, attrs, rng) {
  const keys = (attrs || Object.keys(KEY_ATTRS[p.pos])).filter((k) => p.r[k] >= 40 && p.r[k] < 99 && (KEY_ATTRS[p.pos][k] || p.pos !== "G"));
  if (keys.length && overall(p) < p.pot) p.r[keys[Math.floor(rng() * keys.length)]]++;
}
const autoUpgrade = (L, p, rng) => { trainOne(p, null, rng); if (rng() < 0.4) trainOne(p, null, rng); };
export const upgradeCost = (p, k) => (p.r[k] >= 90 ? 3 : p.r[k] >= 80 ? 2 : 1);
// Coach points come from the team's games and can go to anyone on it (a pro only has his own skill points). Short and
// long seasons give about the same number, so they build up in fractions; whole: only those that can be spent.
const START_POINTS = 5;      // also what seasons saved before there were any get
export function coachPoints(L, whole = true) { const n = L.pro ? 0 : L.points ?? START_POINTS; return whole ? Math.floor(n + 1e-6) : n; }
// What can be spent on a player: his own skill points, and then the coach's.
export const pointsFor = (L, p) => (p.sp || 0) + coachPoints(L);
export const canUpgrade = (p, k, pts = p.sp || 0) => pts >= upgradeCost(p, k) && p.r[k] < 99;
export function upgradePlayer(L, pid, k) {
  const p = teamById(L, L.userTeam).roster.find((x) => x.id === pid);
  if (!p || (L.pro && p.id !== L.pro.id) || !canUpgrade(p, k, pointsFor(L, p))) return false;
  const cost = upgradeCost(p, k), own = Math.min(p.sp || 0, cost);
  p.sp = (p.sp || 0) - own;
  if (cost > own) L.points = coachPoints(L, false) - (cost - own);
  p.r[k] = Math.min(99, p.r[k] + 2); p.pot = Math.max(p.pot, overall(p));
  return true;
}
// Spends all the players' own points (not the coach's) on what matters most for each player.
export function spendAll(L) {
  let n = 0;
  for (const p of teamById(L, L.userTeam).roster) for (;;) {
    const K = KEY_ATTRS[p.pos], best = Object.keys(K).filter((k) => canUpgrade(p, k)).sort((a, b) => K[b] / upgradeCost(p, b) - K[a] / upgradeCost(p, a) || p.r[a] - p.r[b])[0];
    if (!best) break;
    upgradePlayer(L, p.id, best); n++;
  }
  return n;
}

// ---------------------------------------------------------------- contracts and free agents
export function marketValue(p) {
  const o = overall(p) + (p.pos === "G" ? -1 : 0);
  let v = MIN_SALARY + Math.pow(Math.max(0, o - 66) / 24, 2.1) * 10.5;
  if (p.age < 24) v *= 0.8; else if (p.age > 33) v *= 0.8;
  return Math.max(MIN_SALARY, round1(v));
}
export const contractLength = (p) => (p.age <= 26 ? 4 : p.age <= 30 ? 3 : p.age <= 33 ? 2 : 1);
export const payroll = (T) => round1(T.roster.reduce((a, p) => a + (p.sal || 0), 0));
export const capSpace = (L, id = L.userTeam) => round1(SALARY_CAP - payroll(teamById(L, id)));
export const fmtMoney = (v) => `$${round1(v).toFixed(1)}M`;
const countAt = (T, pos) => T.roster.filter((p) => p.pos === pos).length;
export function signProblem(L, p) {
  const T = teamById(L, L.userTeam);
  if (L.phase === "playoffs") return "Rosters are locked in the playoffs.";
  if (T.roster.length >= MAX_ROSTER) return `Your roster is full (${MAX_ROSTER}). Release someone first.`;
  if (p.sal > capSpace(L) && p.sal > MIN_SALARY) return `Not enough cap space (${fmtMoney(capSpace(L))} left).`;
  return "";
}
export function signFreeAgent(L, pid) {
  const p = L.fa.find((x) => x.id === pid);
  if (!p || signProblem(L, p)) return false;
  L.fa.splice(L.fa.indexOf(p), 1);
  const T = teamById(L, L.userTeam);
  p.yrs = contractLength(p); p.num = 0;
  T.roster.push(p);
  rand(L, (rng) => assignNumbers(T.roster, rng));
  addNews(L, `You sign ${p.pos} ${fullName(p)} for ${fmtMoney(p.sal)} a season.`, "good");
  return true;
}
export function releaseProblem(L, p) {
  if (L.phase === "playoffs") return "Rosters are locked in the playoffs.";
  if (countAt(teamById(L, L.userTeam), p.pos) <= MIN_AT_POS[p.pos]) return `You need at least ${MIN_AT_POS[p.pos]} at ${p.pos}.`;
  return "";
}
export function releasePlayer(L, pid) {
  const T = teamById(L, L.userTeam), p = T.roster.find((x) => x.id === pid);
  if (!p || releaseProblem(L, p)) return false;
  T.roster.splice(T.roster.indexOf(p), 1);
  p.sal = marketValue(p); p.sp = 0;
  L.fa.push(p);
  addNews(L, `You release ${p.pos} ${fullName(p)}.`);
  return true;
}
// Asking price to stay: a little under the market.
export const resignCost = (p) => Math.max(MIN_SALARY, round1(marketValue(p) * 0.94));
export function resignPlayer(L, pid) {
  const T = teamById(L, L.userTeam), p = T.roster.find((x) => x.id === pid);
  if (!p || p.yrs > 1 && L.phase !== "offseason" || p.yrs > 0 && L.phase === "offseason") return false;
  const c = resignCost(p);
  if (c - p.sal > capSpace(L) && c > MIN_SALARY) return false;
  p.sal = c; p.yrs = contractLength(p) + (L.phase === "offseason" ? 0 : 1);
  addNews(L, `${fullName(p)} re-signs for ${fmtMoney(c)} a season.`, "good");
  return true;
}
export const expiring = (L) => teamById(L, L.userTeam).roster.filter((p) => p.yrs <= (L.phase === "offseason" ? 0 : 1));

// ---------------------------------------------------------------- custom players
// Your club can sign players you make from scratch (how good they are is random), and you can change the name,
// number, position, hand and look of anyone on it (he stays as good as he was).
function checkPlayer(T, f, p = null) {
  if (!POSITIONS.includes(f.pos)) return { error: "Pick a position." };
  if (p && p.pos !== f.pos && countAt(T, p.pos) <= MIN_AT_POS[p.pos]) return { error: `You need at least ${MIN_AT_POS[p.pos]} at ${p.pos}, so he has to stay there.` };
  return checkBasics(T, f, p);
}
export function createPlayer(L, f) {
  const T = teamById(L, L.userTeam), ok = checkPlayer(T, f), age = Math.round(Number(f.age));
  if (ok.error) return ok;
  if (!(age >= 18 && age <= 38)) return { error: "His age has to be from 18 to 38." };
  const why = signProblem(L, { sal: MIN_SALARY });
  if (why) return { error: why };
  const p = rand(L, (rng) => makePlayer(rng, f.pos, -9 + rng() * 18, { age, id: newId(L) }));
  Object.assign(p, ok, { custom: true, sal: MIN_SALARY, yrs: contractLength(p), s: blankLine() });
  if (f.look) setLook(p, f.look);
  T.roster.push(p);
  addNews(L, `You sign ${p.pos} ${fullName(p)} (${overall(p)} overall).`, "good");
  return { player: p };
}
// teamId: another club's player. His club keeps him where he plays, so only his name, number, hand and look change.
export function editPlayer(L, pid, f, teamId = L.userTeam) {
  const T = teamById(L, teamId), p = T.roster.find((x) => x.id === pid);
  if (!p) return { error: "He isn't on that team anymore." };
  if (teamId !== L.userTeam) f = { ...f, pos: p.pos };
  const ok = checkPlayer(T, f, p);
  if (ok.error) return ok;
  if (f.pos !== p.pos) {
    changePosition(p, f.pos);
    for (const k in T.lineup || {}) T.lineup[k] = T.lineup[k].map((id) => (id === pid ? null : id));      // the best man left takes his old spot
  }
  Object.assign(p, ok, { custom: true });
  if (f.look) setLook(p, f.look);
  return { player: p };
}
// Ratings that fit the new position, with the same overall.
function changePosition(p, pos) {
  const want = overall(p), r = {}, q = { pos, r }, K = Object.keys(KEY_ATTRS[pos]);
  for (const k of ATTRS) r[k] = BASE[pos][k];
  const up = want - overall(q);
  for (const k of ATTRS) r[k] = Math.round(clamp(BASE[pos][k] + up * (KEY_ATTRS[pos][k] ? 1 : 0.5) + (p.r[k] - BASE[p.pos][k]) * 0.3, 15, 99));
  r.sta = p.r.sta;
  for (let i = 0; i < 400 && overall(q) !== want; i++) { const k = K[i % K.length]; r[k] = clamp(r[k] + Math.sign(want - overall(q)), 15, 99); }
  p.r = r; p.pos = pos;
}

// ---------------------------------------------------------------- trades
export function tradeValue(p) {
  const o = overall(p), grow = Math.max(0, p.pot - o) * clamp((28 - p.age) / 8, 0, 1) * 0.45;
  let v = Math.pow(Math.max(1, o + grow - 62), 2.15);
  if (p.age > 30) v *= clamp(1 - (p.age - 30) * 0.11, 0.2, 1);
  v -= Math.max(0, p.sal - marketValue(p)) * 9;
  return Math.max(2, v) * (p.inj > 3 ? 0.8 : 1);
}
// The trade deadline (seasons and Be a Pro): the last game day clubs can trade before, about 80% in.
// After it trades are closed until the offseason, or for a pro until his next preseason.
export const deadlineGame = (L) => Math.ceil(L.games * 0.8);
export const canTrade = (L) => L.phase === "regular" ? L.week < deadlineGame(L) : L.phase === "offseason" || L.phase === "preseason";
export const deadlineDay = (L) => L.phase === "regular" && L.week === deadlineGame(L) - 1; // this is the last chance
// Where the deadline stands, for the menus ("" in the offseason).
export function deadlineText(L) {
  if (L.phase === "offseason") return "";
  if (!canTrade(L)) return `The trade deadline has passed. Trades open again ${L.pro ? "next season" : "in the offseason"}.`;
  if (deadlineDay(L)) return "Trade deadline: this is the last day for trades. They close after today's games.";
  const left = deadlineGame(L) - L.week;
  return `The trade deadline is after game ${deadlineGame(L)}${L.phase === "regular" && left <= 5 ? `, ${left} games from now` : ""}.`;
}
export function evaluateTrade(L, otherId, giveIds, getIds) {
  const U = teamById(L, L.userTeam), O = teamById(L, otherId);
  const give = giveIds.map((id) => U.roster.find((p) => p.id === id)).filter(Boolean), get = getIds.map((id) => O.roster.find((p) => p.id === id)).filter(Boolean);
  const sum = (ps) => { const v = ps.map(tradeValue).sort((a, b) => b - a); return v.reduce((s, x, i) => s + x * [1, 0.75, 0.5, 0.35][i], 0); };
  const a = sum(give), b = sum(get), out = { give: a, get: b, ratio: b ? a / b : 0, ok: false, why: "" };
  const sal = (ps) => ps.reduce((s, p) => s + p.sal, 0);
  if (!canTrade(L)) out.why = deadlineText(L);
  else if (!give.length || !get.length) out.why = "Pick players on both sides.";
  else if (give.some((p) => p.pro)) out.why = "You can't trade yourself. Ask for a trade instead.";
  else {
    for (const [T, minus, plus, who] of [[U, give, get, "You"], [O, get, give, "They"]]) {
      if (T.roster.length - minus.length + plus.length > MAX_ROSTER) out.why ||= `${who} would have too many players.`;
      if (payroll(T) - sal(minus) + sal(plus) > SALARY_CAP && sal(plus) > sal(minus)) out.why ||= `${who} would be over the salary cap.`;
      for (const pos of POSITIONS) if (countAt(T, pos) - minus.filter((p) => p.pos === pos).length + plus.filter((p) => p.pos === pos).length < MIN_AT_POS[pos]) out.why ||= `${who} would be short at ${pos}.`;
    }
    if (!out.why && a < b * 1.04) out.why = a < b * 0.6 ? "They're not interested." : a < b * 0.88 ? "They want a good bit more." : "Close. Add a little more.";
  }
  out.ok = !out.why;
  return out;
}
function swap(L, A, B, give, get) {
  A.roster = A.roster.filter((p) => !give.includes(p)).concat(get); B.roster = B.roster.filter((p) => !get.includes(p)).concat(give);
  rand(L, (rng) => { for (const [T, inn] of [[A, get], [B, give]]) { for (const p of inn) if (T.roster.some((q) => q !== p && q.num === p.num)) p.num = 0; assignNumbers(T.roster, rng); } });
}
export function makeTrade(L, otherId, giveIds, getIds) {
  if (!evaluateTrade(L, otherId, giveIds, getIds).ok) return false;
  const U = teamById(L, L.userTeam), O = teamById(L, otherId);
  const give = U.roster.filter((p) => giveIds.includes(p.id)), get = O.roster.filter((p) => getIds.includes(p.id));
  for (const p of give) if (p.sp) p.sp = 0;
  swap(L, U, O, give, get);
  addNews(L, `Trade! ${get.map(shortName).join(", ")} for ${give.map(shortName).join(", ")} with ${O.abbr}.`, "good");
  return true;
}
// ---- a pro asking to be moved: offers come in over the next games, until the trade deadline. After it the
// offers are gone, but his request stands and clubs answer again in the preseason.
export function requestTrade(L) { L.pro.request = { offers: [], since: L.week }; addNews(L, `${fullName(proPlayer(L))} asks for a trade.`); }
export function cancelTradeRequest(L) { L.pro.request = null; }
export function acceptOffer(L, id) {
  const A = teamById(L, L.userTeam), B = teamById(L, id), p = proPlayer(L);
  const back = B.roster.filter((q) => q.pos === p.pos).sort((a, b) => Math.abs(overall(a) - overall(p)) - Math.abs(overall(b) - overall(p)))[0];
  A.lineup = null;
  swap(L, A, B, [p], [back]);
  L.userTeam = id; L.pro.request = null;
  proLine(L);
  addNews(L, `${fullName(p)} is traded to the ${teamName(L, id)}!`, "good");
}
function proOffers(L) {
  const q = L.pro?.request;
  if (!q || !canTrade(L)) return;
  rand(L, (rng) => {
    if (rng() < 0.55 && q.offers.length < 4) {
      const c = L.teams.filter((t) => t.id !== L.userTeam && !q.offers.includes(t.id));
      const t = c[Math.floor(rng() * c.length)];
      q.offers.push(t.id);
      addNews(L, `The ${teamName(L, t.id)} want ${shortName(proPlayer(L))}.`, "good");
    }
  });
}

// ---------------------------------------------------------------- lines
export function setLineup(L, pos, slot, pid) {
  const T = teamById(L, L.userTeam), Lp = lineupOf(T);
  T.lineup = {};
  for (const k in Lp) T.lineup[k] = Lp[k].map((p) => p.id);
  const was = T.lineup[pos][slot];
  for (const k in T.lineup) { const i = T.lineup[k].indexOf(pid); if (i >= 0) T.lineup[k][i] = was; }
  T.lineup[pos][slot] = pid;
}
export function autoLineup(L) { teamById(L, L.userTeam).lineup = null; }

// ---------------------------------------------------------------- moving on
export const weekDone = (L) => weekGames(L).every((g) => g.played);
// Plays the other games of the day (and the user's too, if asked).
export function simDay(L, includeUser = false) { for (const g of weekGames(L)) if (!g.played && (includeUser || !isUserGame(L, g))) simGame(L, g); }

// Moves to the next day. Returns events: "playoffs", "missed", "champion", "eliminated", "wonSeries", "sweep", "winning_season", "over".
export function advance(L) {
  const ev = [];
  if (!weekDone(L)) return ev;
  if (L.pro) { proAfterDay(L); if (!deadlineDay(L)) proOffers(L); } // an offer after the last day would come too late
  cpuMoves(L);
  if (L.phase === "preseason") {
    if (++L.week >= L.preseason.length) { L.phase = "regular"; L.week = 0; addNews(L, `The preseason is over. ${teamName(L, L.userTeam)} open the season ${nextOpponentText(L)}.`); }
  } else if (L.phase === "regular") {
    L.week++;
    if (deadlineDay(L)) { ev.push("deadline"); addNews(L, `It's trade deadline day: trades close after game ${deadlineGame(L)}.`); }
    if (L.week === deadlineGame(L)) { ev.push("deadlinePassed"); if (L.pro?.request) L.pro.request.offers = []; addNews(L, deadlineText(L)); }
    if (L.week >= L.games) {
      const r = teamById(L, L.userTeam).rec;
      if (r.w > r.l + r.otl) ev.push("winning_season");
      giveAwards(L);
      startPlayoffs(L);
      ev.push(L.playoffs.seeds.includes(L.userTeam) ? "playoffs" : "missed");
    }
  } else if (L.phase === "playoffs") ev.push(...playoffDay(L));
  return ev;
}
function proAfterDay(L) {
  const p = proPlayer(L), pts = p.s.g * 1.2 + p.s.a;
  if (L.phase !== "preseason") L.pro.fame = clamp(Math.round(pts / Math.max(5, p.s.gp) * 45 + (p.c ? Math.min(30, p.c.g + p.c.a) : 0)), 0, 100);
  proLine(L);
  makeProGoals(L);
}
function cpuMoves(L) {
  if (L.phase !== "regular") return;
  rand(L, (rng) => {
    for (const T of L.teams) {
      if (T.id === L.userTeam || rng() > 0.04) continue;
      const pos = POSITIONS[Math.floor(rng() * 5)];
      const worst = T.roster.filter((p) => p.pos === pos).sort((a, b) => overall(a) - overall(b))[0];
      const best = L.fa.filter((p) => p.pos === pos).sort((a, b) => overall(b) - overall(a))[0];
      if (best && worst && overall(best) > overall(worst) + 2 && payroll(T) - worst.sal + best.sal <= SALARY_CAP) {
        T.roster[T.roster.indexOf(worst)] = best; L.fa.splice(L.fa.indexOf(best), 1, worst);
        best.num = 0; assignNumbers(T.roster, rng); worst.sal = marketValue(worst);
        if (overall(best) > 76) addNews(L, `${T.abbr} sign free agent ${best.pos} ${fullName(best)}.`);
      }
    }
  });
}

// ---------------------------------------------------------------- playoffs
function startPlayoffs(L) {
  const seeds = {}, all = [];
  for (const d of ["East", "West"]) { seeds[d] = standings(L, d).slice(0, 4).map((t) => t.id); all.push(...seeds[d]); }
  const ser = (a, b, div) => ({ a, b, wa: 0, wb: 0, div, n: 0 });
  L.phase = "playoffs";
  L.playoffs = { round: 0, seeds: all, rounds: [["East", "West"].flatMap((d) => [ser(seeds[d][0], seeds[d][3], d), ser(seeds[d][1], seeds[d][2], d)])], day: [] };
  for (const T of L.teams) for (const p of T.roster) p.ps = blankLine();
  playoffGames(L);
  addNews(L, "The Carzzy Cup playoffs begin.");
}
const need = (L) => Math.floor(L.series / 2) + 1;
export const seriesDone = (L, s) => s.wa >= need(L) || s.wb >= need(L);
export const seriesWinner = (L, s) => (s.wa >= need(L) ? s.a : s.wb >= need(L) ? s.b : null);
export const userSeries = (L) => L.playoffs?.rounds[L.playoffs.round].find((s) => s.a === L.userTeam || s.b === L.userTeam) || null;
function playoffGames(L) {
  const P = L.playoffs;
  // the higher seed has home ice: 2-2-1-1-1
  P.day = P.rounds[P.round].filter((s) => !seriesDone(L, s)).map((s) => { const home = L.series === 1 || [0, 1, 4, 6].includes(s.n) || (L.series === 3 && s.n === 2); return { h: home ? s.a : s.b, a: home ? s.b : s.a, s: P.rounds[P.round].indexOf(s) }; });
}
function playoffDay(L) {
  const P = L.playoffs, ev = [], R = P.rounds[P.round];
  for (const g of P.day) {
    const s = R[g.s], w = g.hs > g.as ? g.h : g.a;
    s.n++;
    if (w === s.a) s.wa++; else s.wb++;
    if (seriesDone(L, s)) {
      const lost = w === s.a ? s.b : s.a;
      addNews(L, `${teamName(L, w)} eliminate ${teamName(L, lost)}, ${Math.max(s.wa, s.wb)}-${Math.min(s.wa, s.wb)}.`, w === L.userTeam ? "good" : "info");
      if (w === L.userTeam) { ev.push("wonSeries"); if (L.series > 1 && Math.min(s.wa, s.wb) === 0) ev.push("sweep"); }
      if (lost === L.userTeam) ev.push("eliminated");
    }
  }
  if (R.every((s) => seriesDone(L, s))) {
    const w = R.map((s) => seriesWinner(L, s));
    if (P.round === 2) {
      L.champ = w[0]; L.phase = "champion"; P.day = [];
      L.champions.push({ year: L.year, id: w[0], abbr: teamAbbr(L, w[0]), name: teamName(L, w[0]) });
      addNews(L, `${teamName(L, w[0])} win the Carzzy Cup!`, w[0] === L.userTeam ? "good" : "info");
      if (w[0] === L.userTeam && !L.pro) L.points = coachPoints(L, false) + 5;
      ev.push(w[0] === L.userTeam ? "champion" : "over");
      return ev;
    }
    const pts = (id) => pointsOf(teamById(L, id).rec), ser = (a, b, div) => ({ a: pts(a) >= pts(b) ? a : b, b: pts(a) >= pts(b) ? b : a, wa: 0, wb: 0, div, n: 0 });
    P.rounds.push(P.round === 0 ? [ser(w[0], w[1], "East"), ser(w[2], w[3], "West")] : [ser(w[0], w[1], "Final")]);
    P.round++;
  }
  playoffGames(L);
  return ev;
}

// ---------------------------------------------------------------- leaders and awards
export const STAT_KEYS = {
  pts: ["Points", (s) => s.g + s.a], g: ["Goals", (s) => s.g], a: ["Assists", (s) => s.a], pm: ["Plus/minus", (s) => s.pm], hit: ["Hits", (s) => s.hit],
  sv: ["Save %", (s) => (s.sa > 40 ? s.sv / s.sa : 0)], w: ["Goalie wins", (s) => s.w], so: ["Shutouts", (s) => s.so],
};
export function leaders(L, key, n = 5, playoffs = false) {
  const f = STAT_KEYS[key][1], out = [];
  for (const T of L.teams) for (const p of T.roster) { const s = playoffs ? p.ps : p.s; if (s?.gp) out.push({ p, T, v: f(s) }); }
  return out.filter((x) => (key === "sv" || key === "w" || key === "so" ? x.p.pos === "G" : x.p.pos !== "G")).sort((a, b) => b.v - a.v || a.p.s.gp - b.p.s.gp).slice(0, n);
}
function giveAwards(L) {
  const all = L.teams.flatMap((T) => T.roster.map((p) => ({ p, T }))).filter((x) => x.p.s.gp);
  const best = (f, ok = () => true) => all.filter(ok).sort((a, b) => f(b) - f(a))[0];
  const pts = (x) => x.p.s.g + x.p.s.a, sv = (x) => (x.p.s.sa > L.games * 10 ? x.p.s.sv / x.p.s.sa + x.p.s.w * 0.0006 : 0);
  const W = {
    mvp: best((x) => pts(x) + x.p.s.g * 0.3 + pointsOf(x.T.rec) * 0.12, (x) => x.p.pos !== "G"), goals: best((x) => x.p.s.g + x.p.s.a * 0.001),
    defense: best((x) => pts(x) + x.p.s.pm * 0.3 + x.p.s.blk * 0.1, (x) => x.p.pos === "D"), goalie: best(sv, (x) => x.p.pos === "G"),
    rookie: best(pts, (x) => x.p.age <= 21 && !x.p.c),
  };
  L.awards = AWARDS.filter(([k]) => W[k]).map(([k, name]) => ({ k, name, id: W[k].p.id, who: fullName(W[k].p), pos: W[k].p.pos, team: W[k].T.abbr, tid: W[k].T.id }));
  if (L.pro) for (const a of L.awards) if (a.id === L.pro.id) (L.pro.awards ||= []).push({ year: L.year, name: a.name });
}

// ---------------------------------------------------------------- offseason: aging, contracts, the draft
export function startOffseason(L) {
  if (L.phase !== "champion") return;
  const table = standings(L).map((t) => t.id).reverse();
  L.phase = "offseason"; L.week = 0;
  L.changes = [];
  rand(L, (rng) => {
    if (L.pro) { const p = proPlayer(L); L.pro.history.push({ year: L.year, team: teamAbbr(L, L.userTeam), ...p.s, ovr: overall(p) }); }
    for (const T of L.teams) {
      for (const p of [...T.roster]) {
        const was = overall(p);
        addLine(p.c ||= blankLine(), p.s); if (p.ps) { p.cp = p.ps; delete p.ps; }
        p.age++; p.inj = 0; p.yrs--;
        develop(p, rng);
        if (T.id === L.userTeam) L.changes.push({ id: p.id, name: shortName(p), pos: p.pos, was, now: overall(p) });
        if (!p.pro && p.age >= 35 && rng() < (p.age - 33) * 0.16) {
          T.roster.splice(T.roster.indexOf(p), 1);
          if (T.id === L.userTeam || overall(p) > 82) addNews(L, `${fullName(p)} (${T.abbr}) retires at ${p.age}.`);
          continue;
        }
        if (p.pro && p.yrs <= 0) { p.yrs = 3; p.sal = marketValue(p); }
        if (T.id !== L.userTeam && p.yrs <= 0) {     // CPU clubs keep most of theirs
          if (rng() < 0.72) { p.yrs = contractLength(p); p.sal = resignCost(p); } else { T.roster.splice(T.roster.indexOf(p), 1); p.sal = marketValue(p); L.fa.push(p); }
        }
      }
    }
    for (const p of L.fa) { p.age++; develop(p, rng); p.sal = marketValue(p); }
    L.fa = L.fa.filter((p) => p.age < 37);
    // the draft class
    const class_ = [];
    for (let i = 0; i < 72; i++) {
      const p = makePlayer(rng, ["C", "LW", "RW", "D", "D", "G"][i % 6], -4 - rng() * 11 + (rng() < 0.05 ? 7 : 0), { age: 18 + Math.floor(rng() * 3), id: newId(L) });
      p.pot = Math.round(clamp(overall(p) + 6 + rng() * 16, 60, 98));
      p.sal = 1; p.yrs = 3; p.s = blankLine();
      p.scout = clamp(Math.round(p.pot + gauss(rng) * 4), 55, 99);
      class_.push(p);
    }
    class_.sort((a, b) => overall(b) * 0.55 + b.scout * 0.45 - overall(a) * 0.55 - a.scout * 0.45);
    // the worst record picks first; the champion picks last
    const order = table.filter((id) => id !== L.champ).concat(L.champ);
    L.draft = { order, pick: 0, pool: class_, picks: [] };
  });
  addNews(L, "The offseason begins. Re-sign your players, then head to the draft.");
}
function develop(p, rng) {
  const o = overall(p), K = Object.keys(KEY_ATTRS[p.pos]);
  let d = p.age <= 21 ? 2.6 : p.age <= 24 ? 1.7 : p.age <= 28 ? 0.6 : p.age <= 31 ? -0.4 : p.age <= 34 ? -1.8 : -3;
  if (d > 0) d *= clamp((p.pot - o) / 7, 0, 1.3);
  if (p.pro) d = p.age <= 31 ? 0 : -1;
  for (const k of K) p.r[k] = Math.round(clamp(p.r[k] + d + gauss(rng) * (p.pro ? 0 : 1.1), 25, 99));
  if (p.age > 25) p.pot = Math.max(overall(p), Math.round(p.pot - (p.age - 25) * 0.6));
}
export const draftTeam = (L) => (L.draft && L.draft.pick < L.teams.length * DRAFT_ROUNDS ? L.draft.order[L.draft.pick % L.teams.length] : null);
function take(L, p) {
  const D = L.draft, id = draftTeam(L), T = teamById(L, id);
  D.pool.splice(D.pool.indexOf(p), 1);
  D.picks.push({ n: D.pick + 1, team: id, name: fullName(p), pos: p.pos, ovr: overall(p) });
  D.pick++;
  delete p.scout;
  p.num = 0; T.roster.push(p);
  return p;
}
function cpuPick(L, rng) {
  const T = teamById(L, draftTeam(L));
  const v = (p) => overall(p) * 0.5 + p.scout * 0.5 + clamp((ROSTER_COUNTS[p.pos] - countAt(T, p.pos)) * 1.2, -3, 4) - (p.pos === "G" && countAt(T, "G") > 2 ? 12 : 0);
  take(L, [...L.draft.pool.slice(0, 14)].sort((a, b) => v(b) - v(a) + (rng() - 0.5) * 2)[0]);
}
// Runs CPU picks until it's the user's turn (or the draft ends).
export function draftToUser(L) { rand(L, (rng) => { while (draftTeam(L) && (draftTeam(L) !== L.userTeam || L.pro)) cpuPick(L, rng); }); }
export function draftPlayer(L, pid) {
  const p = L.draft.pool.find((x) => x.id === pid);
  if (!p || draftTeam(L) !== L.userTeam) return null;
  take(L, p);
  addNews(L, `You draft ${p.pos} ${fullName(p)}.`, "good");
  return p;
}
export function autoDraft(L) { rand(L, (rng) => { while (draftTeam(L)) cpuPick(L, rng); }); }

export function startNewSeason(L) {
  if (L.phase !== "offseason") return;
  if (draftTeam(L)) autoDraft(L);
  rand(L, (rng) => {
    for (const T of L.teams) {
      // unsigned players leave
      for (const p of T.roster.filter((x) => x.yrs <= 0)) { T.roster.splice(T.roster.indexOf(p), 1); p.sal = marketValue(p); p.sp = 0; L.fa.push(p); if (T.id === L.userTeam) addNews(L, `${fullName(p)} leaves as a free agent.`); }
      for (const pos of POSITIONS) while (countAt(T, pos) < (T.id === L.userTeam ? MIN_AT_POS[pos] : ROSTER_COUNTS[pos])) {
        const room = SALARY_CAP - payroll(T);
        let p = L.fa.filter((x) => x.pos === pos && x.sal <= Math.max(MIN_SALARY, room / 2)).sort((a, b) => overall(b) - overall(a))[0];
        if (p) L.fa.splice(L.fa.indexOf(p), 1); else p = newFA(L, rng, pos, -10);
        p.yrs = 1; p.num = 0; T.roster.push(p);
      }
      const cut = () => {
        const list = T.roster.filter((p) => !p.pro && countAt(T, p.pos) > MIN_AT_POS[p.pos]).sort((a, b) => overall(a) + Math.max(0, a.pot - overall(a)) * 0.3 - overall(b) - Math.max(0, b.pot - overall(b)) * 0.3);
        if (!list[0]) return false;
        T.roster.splice(T.roster.indexOf(list[0]), 1); list[0].sal = marketValue(list[0]); L.fa.push(list[0]);
        return true;
      };
      while (T.roster.length > (T.id === L.userTeam ? MAX_ROSTER : 25)) if (!cut()) break;
      if (T.id !== L.userTeam || L.pro) while (payroll(T) > SALARY_CAP) {
        const p = T.roster.filter((x) => !x.pro && x.sal > MIN_SALARY).sort((a, b) => b.sal - marketValue(b) - (a.sal - marketValue(a)) || b.sal - a.sal)[0];
        p.sal = Math.max(MIN_SALARY, round1(p.sal * 0.9));
      }
      assignNumbers(T.roster, rng);
      T.rec = blankRec();
      const ids = new Set(T.roster.map((p) => p.id));
      if (T.lineup) for (const k in T.lineup) T.lineup[k] = T.lineup[k].filter((id) => ids.has(id));
      for (const p of T.roster) { p.s = blankLine(); delete p.ps; delete p.cp; }
    }
    L.fa.sort((a, b) => overall(b) - overall(a)); L.fa.length = Math.min(55, L.fa.length);
    for (const pos of POSITIONS) while (L.fa.filter((p) => p.pos === pos).length < 5) L.fa.push(newFA(L, rng, pos, -7 - rng() * 6));
  });
  for (const p of L.fa) p.s = blankLine();
  L.year++; L.week = 0; L.phase = "preseason"; L.playoffs = null; L.draft = null; L.champ = null; L.awards = []; L.changes = null;
  makeSchedule(L);
  for (const T of L.teams) T.letters = lettersOf(T);
  if (L.pro) { proLetter(L); proLine(L); makeProGoals(L); }
  addNews(L, `Season ${L.year} is here. ${teamName(L, L.userTeam)} open the preseason ${nextOpponentText(L)}.`);
}
// The coach gives a well-known pro a letter when a season starts: an A first, the C later.
function proLetter(L) {
  const T = teamById(L, L.userTeam), p = proPlayer(L), was = T.letters.C === p.id ? 2 : T.letters.A.includes(p.id) ? 1 : 0, now = L.pro.fame >= 70 ? 2 : L.pro.fame >= 45 ? 1 : 0;
  if (now <= was) return;
  setLetter(T, now === 2 ? 0 : 2, p.id);
  addNews(L, `${fullName(p)} is named ${now === 2 ? "captain" : "an alternate captain"} of the ${teamName(L, T.id)}.`, "good");
}
// Why the next season can't start yet, or "".
export function seasonProblem(L) {
  if (L.pro) return "";
  const T = teamById(L, L.userTeam), staying = { roster: T.roster.filter((p) => p.yrs > 0) };
  if (payroll(staying) > SALARY_CAP) return `You're ${fmtMoney(payroll(staying) - SALARY_CAP)} over the salary cap. Trade or release someone.`;
  return "";
}

// Career totals, this season included.
export function careerLine(p) { const t = { ...blankLine(), ...(p.c || {}) }; if (p.s) addLine(t, p.s); return t; }
export { ATTRS, setPlayerSerial };
