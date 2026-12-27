// Season / franchise mode: schedule, standings, quick-sim, playoffs, player progression,
// injuries, offseason aging and the draft. Pure data: the league is a JSON-serialisable object.
import {
  TEAMS, makeTeam, makePlayer, overall, teamRatings, depthChart, ATTRS, ATTR_NAMES, KEY_ATTRS,
  POSITIONS, ROSTER_COUNTS, renumber, shortName, fullName, IDENTITY_KEYS, refreshTeamIdentity, BASE,
  ensureAttrs, positionsOf, freeNumber, STARTERS, SIDE_OF, sameSide, fixedStarters, makeFixedPlayer,
} from "./data.js";
import { setLook } from "./looks.js";
import { isInappropriate, tidyName } from "./names.js";
import { mulberry32, gauss, clamp, pick, shuffle, randInt, weightedPick } from "./util.js";

// Every season is a full 17-game regular season.
export const SEASON_GAMES = 17;
// Preseason games come first. They're real games, but don't count in the standings, stats or records, and nobody gets hurt.
export const PRESEASON_GAMES = 3;
const ROSTER_RATINGS_VERSION = 2;
export const TRAINING_FOCUS = [
  { id: "balanced", name: "Balanced", desc: "Small XP boost for the whole roster.", groups: null },
  { id: "passing", name: "Passing Game", desc: "QBs, receivers and tight ends train hard.", groups: ["QB", "WR", "TE"] },
  { id: "ground", name: "Ground & Pound", desc: "Running backs and the offensive line.", groups: ["RB", "OL", "TE"] },
  { id: "front", name: "Front Seven", desc: "Defensive line and linebackers.", groups: ["DL", "LB"] },
  { id: "secondary", name: "Secondary", desc: "Cornerbacks and safeties.", groups: ["CB", "S"] },
  { id: "special", name: "Special Teams", desc: "Kicker, punter and returners.", groups: ["K", "P", "RB", "WR"] },
  { id: "recovery", name: "Recovery", desc: "No XP, but injured players heal a week faster.", groups: [] },
];
const XP_PER_LEVEL = 100;

// ------------------------------------------------------------------ creation
// A custom team is a team the player builds. It takes a club's place in a
// division (see REPLACED_BY_CUSTOM) with an average-to-weak roster and gets better through training
// and the draft like any other team.
export const CUSTOM_TEAM_ID = "CUS";
export const CUSTOM_TEAM_QUALITY = -1;
export function customTeamDef(identity, div) {
  return { id: CUSTOM_TEAM_ID, city: identity.city, name: identity.name, primary: identity.primary, secondary: identity.secondary, accent: identity.accent,
    div: div === "West" ? "West" : "East", style: { pass: 0.55, aggr: 0.5, blitz: 0.32 }, quality: CUSTOM_TEAM_QUALITY };
}

// The league has 16 clubs, 8 in each division. A custom team takes the place
// of the newest club in its division (Atlanta in the East, San Diego in the
// West), so every team still plays 17 games.
const REPLACED_BY_CUSTOM = { East: "ATL", West: "SD" };

// custom: { identity, div } to play as a custom team (userTeam is then ignored).
export function createLeague({ userTeam, difficulty = 1, qtrMin = 5, seed, identity = null, custom = null } = {}) {
  seed = seed ?? Math.floor(Math.random() * 1e9);
  const replaced = custom ? REPLACED_BY_CUSTOM[custom.div === "West" ? "West" : "East"] : null;
  const defs = custom ? [...TEAMS.filter((d) => d.id !== replaced), customTeamDef(custom.identity, custom.div)] : TEAMS;
  if (custom) userTeam = CUSTOM_TEAM_ID;
  const teams = defs.map((def) => {
    const t = makeTeam(def, seed % 9973);
    t.trophies = 0;
    if (custom && def.id === CUSTOM_TEAM_ID) applyIdentity(t, custom.identity);
    else if (identity && def.id === userTeam) applyIdentity(t, identity);
    return t;
  });
  const L = {
    v: 1, rosterRatingsVersion: ROSTER_RATINGS_VERSION, seed, year: 1, week: 0, phase: "preseason",
    userTeam, difficulty, qtrMin, length: "full", replaced,
    teams, schedule: [], playoffs: null,
    stats: {}, history: [], news: [], training: "balanced",
    points: 4, champion: null, awards: null, draft: null, lastWeekReport: null,
    userRecordAllTime: { w: 0, l: 0, t: 0, titles: 0, seasons: 0 },
  };
  ensureContracts(L);
  L.preseason = makePreseason(L);
  L.schedule = makeSchedule(L, SEASON_GAMES);
  addNews(L, `Welcome to Year ${L.year}! The ${teamName(L, userTeam)} open with ${PRESEASON_GAMES} preseason games.`, "info");
  return L;
}

// ------------------------------------------------------------------ Be a Pro
// A pro season is a league like any other, but you're one player on a club instead of its coach:
// L.pro = { id, log: [this season's games], request, offers, move, tradedYear } (the last four: see
// "trade requests" below). The CPU runs his club's roster, and coach points
// (skill points here) only go to him.
// pick: { team, seed, idx (a roster spot of makeTeam(team, seed % 9973)) or created (a saved pro) }.
export function createProLeague({ team, idx, created = null, seed, difficulty, qtrMin }) {
  const L = createLeague({ userTeam: team, difficulty, qtrMin, seed });
  const T = teamById(L, team);
  let p = T.roster[idx] || T.roster[0];
  if (created) {
    const c = created;
    p = { id: "pro_" + c.key, first: c.first, last: c.last, pos: c.pos, num: c.num, age: c.age ?? 22, r: { ...c.r }, pot: c.pot ?? 80, xp: 0, inj: 0, ...(c.look ? { skin: c.skin, look: c.look } : {}) };
    ensureAttrs(p);
    // he takes the roster spot of the weakest player at his position, and his number
    const same = T.roster.filter((x) => x.pos === p.pos).sort((a, b) => !!a.real - !!b.real || overall(a) - overall(b));
    if (same.length) T.roster.splice(T.roster.indexOf(same[0]), 1);
    for (const x of T.roster) if (x.num === p.num) x.num = freeNumber([...T.roster, p], x.pos, rngFor(L, 91));
    giveContract(p, marketValue(p) * 0.6, 4);
    T.roster.push(p);
  }
  L.pro = { id: p.id, log: [] };
  proStarts(L);
  L.news = [];
  addNews(L, `${p.pos} ${fullName(p)} starts Year ${L.year} with the ${teamName(L, team)}.`, "info");
  return L;
}

export function proPlayer(L) { return L.pro ? teamById(L, L.userTeam)?.roster.find((p) => p.id === L.pro.id) || null : null; }
const isPro = (L, p) => !!L.pro && L.pro.id === p.id;
// The club you run yourself (null in a pro season: the CPU runs them all).
const managedTeam = (L) => (L.pro ? null : L.userTeam);

// Your pro always starts at his position; the best of the rest fill in around him.
function proStarts(L) {
  const T = teamById(L, L.userTeam), p = proPlayer(L);
  if (!p) return;
  const starters = {};
  for (const pos of POSITIONS) if (T.starters?.[pos]) starters[pos] = T.starters[pos].map((id) => (id === p.id && sameSide(pos, p.pos) ? null : id));
  starters[p.pos] = [p.id, ...(starters[p.pos] || []).filter(Boolean)].slice(0, STARTERS[p.pos]);
  T.starters = starters;
}

function rngFor(L, salt) { return mulberry32((L.seed + L.year * 7907 + L.week * 131 + (L.phase === "preseason" ? 60013 : 0) + salt * 17) >>> 0); }

export function teamById(L, id) { return L.teams.find((t) => t.id === id); }
export function teamAbbr(L, id) { return teamById(L, id)?.abbr || id; }

// ------------------------------------------------------------------ custom team names and logos
// `identity` must already be checked with validateTeamIdentity (names.js).
function applyIdentity(T, identity) {
  for (const k of IDENTITY_KEYS) if (identity[k] != null) T[k] = k === "logo" ? { ...identity[k] } : identity[k];
  T.custom = true;
}
export function setTeamIdentity(L, id, identity) { const T = teamById(L, id); if (T) applyIdentity(T, identity); }
export function resetTeamIdentity(L, id) { const T = teamById(L, id); if (T) { T.custom = false; refreshTeamIdentity(T); } }
// Called when a saved league is opened.
export function refreshLeagueTeams(L) {
  for (const T of L.teams) { refreshTeamIdentity(T); for (const p of T.roster) ensureAttrs(p); }
  if ((L.rosterRatingsVersion || 0) < ROSTER_RATINGS_VERSION) {
    const twisters = teamById(L, "TWI");
    const players = L.teams.flatMap((T) => T.roster).concat(L.fa || []);
    // Saves created just before this marker was added already have the adjusted roster.
    const hasCurrentRoster = players.some((p) => p.first === "Ephraim" && p.last === "Sugerman")
      && players.some((p) => p.first === "Meir" && p.last === "Morgan");
    if (twisters && !L.rosterRatingsVersion && !hasCurrentRoster) {
      for (const p of twisters.roster) for (const a of ATTRS) p.r[a] = Math.max(20, p.r[a] - 2);
    }
    if (twisters) updateTwisters(L, twisters, players);
    L.rosterRatingsVersion = ROSTER_RATINGS_VERSION;
  }
  if (L.twistersNumbers !== 2) { fixTwistersNumbers(L); L.twistersNumbers = 2; }
  keepBaharSix(L);
  for (const p of L.fa || []) ensureAttrs(p);
  for (const p of L.draft?.prospects || []) ensureAttrs(p);
  ensureContracts(L);
}

// Seasons keep the roster they started with. This brings the Twisters in an older one up to date:
// Ephraim Sugerman and Meir Morgan join, and Ezra Stulberger (RB) and Naftali Gilbert (CB as well
// as WR) start. Players who were traded away or released stay where they are.
function updateTwisters(L, T, players) {
  const def = TEAMS.find((d) => d.id === T.id);
  const find = (list, first, last) => list.find((p) => p.real && p.first === first && p.last === last);
  // Real players' ids hold their place in the roster file, and everyone after David Wishnivetski
  // moved down when the two joined: an old place means the season started without them.
  const startedWithout = [["Avner", "Joseph", 7], ["Yehuda", "Waxman", 8], ["Yosef Chaim", "Shabtai", 9], ["Judah", "Frieden", 10],
    ["Natee", "Hofstatter", 11], ["Elchanan", "Greenbaum", 12], ["Shlomo", "Bahar", 13], ["Pinny", "Kessock", 14], ["Yosef", "Muschel", 15], ["Chaim", "Weisz", 16]]
    .some(([first, last, i]) => find(players, first, last)?.id.startsWith(`twi${i}_`));
  if (startedWithout) {
    const taken = (n) => T.roster.some((p) => p.num === n);
    const david = find(T.roster, "David", "Wishnivetski");
    if (david?.num === 3 && !taken(8)) david.num = 8;
    for (const [first, last] of [["Ephraim", "Sugerman"], ["Meir", "Morgan"]]) {
      if (find(players, first, last)) continue;
      const p = makeFixedPlayer(def, first, last);
      p.age += L.year - 1;
      if (taken(p.num)) p.num = freeNumber(T.roster, p.pos, rngFor(L, 83));
      T.roster.push(p);
      addNews(L, `${p.pos} ${fullName(p)} (${overall(p)} OVR) joins the ${T.name}.`, "info");
    }
  }
  const ezra = find(T.roster, "Ezra", "Stulberger");
  if (ezra?.pos === "WR" && ezra.alt?.includes("RB")) {
    ezra.alt = ["WR", ...ezra.alt.filter((x) => x !== "RB")];
    ezra.pos = "RB";
  }
  T.starters = { ...fixedStarters(def.fixed, T.roster), ...T.starters };
}

// Once per saved season: for a short while David Wishnivetski wore 10 and Judah Frieden 8. This
// gives them back 8 and 10, unless the player picked their numbers himself.
function fixTwistersNumbers(L) {
  const R = teamById(L, "TWI")?.roster || [];
  const real = (last) => R.find((p) => p.real && !p.myNum && p.last === last);
  const david = real("Wishnivetski"), judah = real("Frieden");
  if (david?.num !== 10) return;
  if (judah?.num === 8) { judah.num = 10; david.num = 8; } else if (L.twistersNumbers === 1 && !R.some((p) => p.num === 8)) david.num = 8;
}

// Shlomo Bahar wears 6 on whatever team he's on, and anyone the game gave 6 there gets another
// number. Only the player can change that: by editing Bahar's number, or giving 6 to someone else.
function keepBaharSix(L) {
  const him = (p) => p.real && p.first === "Shlomo" && p.last === "Bahar" && !p.myNum;
  for (const p of L.fa || []) if (him(p)) p.num = 6;
  for (const T of L.teams) {
    const p = T.roster.find(him);
    if (!p || p.num === 6) continue;
    const other = T.roster.find((x) => x.num === 6);
    if (other && (other.myNum || other.custom || isPro(L, other))) continue;
    if (other) other.num = freeNumber(T.roster, other.pos, rngFor(L, 97));
    p.num = 6;
  }
}

// Leagues started before the newest clubs were added get them at the start of
// their next season (a league with a custom team skips the club it replaces).
function addMissingClubs(L) {
  if (L.replaced === undefined) {
    const cus = teamById(L, CUSTOM_TEAM_ID);
    L.replaced = cus ? REPLACED_BY_CUSTOM[cus.div === "West" ? "West" : "East"] : null;
  }
  const added = [];
  for (const def of TEAMS) {
    if (def.id === L.replaced || teamById(L, def.id)) continue;
    const t = makeTeam(def, (L.seed + L.year) % 9973);
    t.trophies = 0;
    L.teams.push(t);
    added.push(t);
  }
  if (added.length) {
    ensureContracts(L);
    addNews(L, `New to the league this year: ${added.map((t) => `the ${t.city} ${t.name}`).join(", ")}.`, "league");
  }
}
export function teamName(L, id) { const t = teamById(L, id); return t ? `${t.city} ${t.name}` : id; }

const BYE = "_bye";
// Circle-method round robin. Each round every team plays once. With more weeks
// than one round robin has, the extra weeks are rematches with home and away
// swapped, division rivals first.
function makePreseason(L) { return makeSchedule(L, PRESEASON_GAMES, 2).map((games, w) => games.map((g, i) => ({ ...g, id: `y${L.year}p${w}g${i}` }))); }
function makeSchedule(L, weeks, salt = 1) {
  const rng = rngFor(L, salt);
  const ids = L.teams.map((t) => t.id);
  // With an odd number of teams, one team has a bye each week.
  if (ids.length % 2) ids.push(BYE);
  const n = ids.length;
  const rounds = [];
  const arr = shuffle(rng, ids.slice());
  for (let r = 0; r < n - 1; r++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      const home = (r + i) % 2 === 0 ? a : b;
      if (a !== BYE && b !== BYE) games.push({ home, away: home === a ? b : a });
    }
    rounds.push(games);
    arr.splice(1, 0, arr.pop());
  }
  const divOf = (id) => teamById(L, id).div;
  const byDivision = (list) => list.map((g, i) => ({ g, i, d: g.filter((x) => divOf(x.home) === divOf(x.away)).length + rng() * 0.5 }))
    .sort((a, b) => b.d - a.d).map((x) => x.g);
  let chosen;
  if (weeks <= rounds.length) chosen = byDivision(rounds).slice(0, weeks);
  else {
    chosen = rounds.slice();
    const swapped = rounds.map((g) => g.map((x) => ({ home: x.away, away: x.home })));
    while (chosen.length < weeks) chosen.push(...byDivision(swapped).slice(0, weeks - chosen.length));
  }
  shuffle(rng, chosen);
  return chosen.map((games, w) => games.map((g, i) => ({
    id: `y${L.year}w${w}g${i}`, week: w, home: g.home, away: g.away, played: false, hs: 0, as: 0, ot: false, summary: null,
  })));
}

// ------------------------------------------------------------------ queries
export function weekGames(L) {
  if (L.phase === "preseason") return L.preseason[L.week] || [];
  if (L.phase === "regular") return L.schedule[L.week] || [];
  if (L.phase === "playoffs" && L.playoffs) return L.playoffs.rounds[L.playoffs.round] || [];
  return [];
}

export function userGame(L) {
  return weekGames(L).find((g) => g.home === L.userTeam || g.away === L.userTeam) || null;
}

export function weekLabel(L) {
  if (L.phase === "preseason") return `Preseason game ${L.week + 1} of ${L.preseason.length}`;
  if (L.phase === "regular") return `Week ${L.week + 1} of ${L.schedule.length}`;
  if (L.phase === "playoffs") return L.playoffs.round === 0 ? "CFL Semifinals" : "Carzzy Cup";
  if (L.phase === "offseason") return "Offseason";
  if (L.phase === "draft") return "Draft";
  return "";
}

export function standings(L) {
  const rows = {};
  for (const t of L.teams) rows[t.id] = { id: t.id, div: t.div, w: 0, l: 0, t: 0, pf: 0, pa: 0, dw: 0, dl: 0, streak: "", last: [], h2h: {} };
  for (const week of L.schedule) for (const g of week) {
    if (!g.played) continue;
    const h = rows[g.home], a = rows[g.away];
    h.pf += g.hs; h.pa += g.as; a.pf += g.as; a.pa += g.hs;
    const div = h.div === a.div;
    if (g.hs > g.as) { h.w++; a.l++; h.last.push("W"); a.last.push("L"); if (div) { h.dw++; a.dl++; } h.h2h[a.id] = (h.h2h[a.id] || 0) + 1; a.h2h[h.id] = (a.h2h[h.id] || 0) - 1; }
    else if (g.as > g.hs) { a.w++; h.l++; a.last.push("W"); h.last.push("L"); if (div) { a.dw++; h.dl++; } a.h2h[h.id] = (a.h2h[h.id] || 0) + 1; h.h2h[a.id] = (h.h2h[a.id] || 0) - 1; }
    else { h.t++; a.t++; h.last.push("T"); a.last.push("T"); }
  }
  const list = Object.values(rows);
  for (const r of list) {
    const gp = r.w + r.l + r.t;
    r.pct = gp ? (r.w + r.t * 0.5) / gp : 0;
    r.diff = r.pf - r.pa;
    if (r.last.length) {
      const lastR = r.last[r.last.length - 1];
      let k = 0;
      for (let i = r.last.length - 1; i >= 0 && r.last[i] === lastR; i--) k++;
      r.streak = lastR + k;
    }
  }
  list.sort((a, b) => b.pct - a.pct || (b.h2h[a.id] || 0) - (a.h2h[b.id] || 0) || b.diff - a.diff || b.pf - a.pf || a.id.localeCompare(b.id));
  return list;
}

export function recordOf(L, id) {
  const r = standings(L).find((x) => x.id === id);
  return r ? `${r.w}-${r.l}${r.t ? "-" + r.t : ""}` : "0-0";
}

// Playoff seeds: both division winners, then the two best remaining records.
export function playoffSeeds(L) {
  const st = standings(L);
  const divs = [...new Set(L.teams.map((t) => t.div))];
  const winners = divs.map((d) => st.find((r) => r.div === d));
  winners.sort((a, b) => st.indexOf(a) - st.indexOf(b));
  const wild = st.filter((r) => !winners.includes(r)).slice(0, 2);
  return [...winners, ...wild].map((r) => r.id);
}

// ------------------------------------------------------------------ quick sim
function pickBy(rng, arr, weights) {
  const items = arr.map((p, i) => ({ p, w: weights[i] ?? 0.05 })).filter((x) => x.p);
  if (!items.length) return null;
  return weightedPick(rng, items, (x) => x.w).p;
}

function statLine(L, pid, team) {
  let s = L.stats[pid];
  if (!s) {
    s = L.stats[pid] = { team, gp: 0, pAtt: 0, pCmp: 0, pYds: 0, pTD: 0, pInt: 0, rAtt: 0, rYds: 0, rTD: 0, rec: 0, recYds: 0, recTD: 0, tkl: 0, sacks: 0, ints: 0, pd: 0, ff: 0, defTD: 0, fgA: 0, fgM: 0, xpA: 0, xpM: 0, punts: 0, puntYds: 0, krYds: 0, prYds: 0, retTD: 0 };
  }
  s.team = team;
  return s;
}

function mergeStats(L, team, pid, ps) {
  const s = statLine(L, pid, team);
  for (const k in ps) if (typeof ps[k] === "number" && k in s && k !== "gp") s[k] += ps[k];
  s.gp++;
}

// Simulate a game from team ratings. Returns {hs, as, ot, box: {pid: stats}, inj: [pid]}.
export function simGame(L, g, rng) {
  const H = teamById(L, g.home), A = teamById(L, g.away);
  const rH = teamRatings(H), rA = teamRatings(A);
  const neutral = L.phase === "playoffs" && L.playoffs?.round === 1;
  const box = {};
  const add = (p, k, v) => { if (!p) return; (box[p.id] ||= {})[k] = ((box[p.id] || {})[k] || 0) + v; };
  const side = (O, D, rO, rD, home) => {
    const dO = depthChart(O);
    const diff = rO.off - rD.def + (home && !neutral ? 1.8 : 0) + gauss(rng) * 3.5;
    let pts = 0, tds = 0, fgs = 0, tos = 0;
    const drives = 10 + Math.floor(rng() * 3);
    const passLean = clamp((O.style?.pass ?? 0.5) + gauss(rng) * 0.05, 0.3, 0.75);
    const tdP = clamp(0.21 + diff * 0.009, 0.06, 0.42);
    const fgP = clamp(0.15 + diff * 0.002, 0.08, 0.22);
    const toP = clamp(0.11 - diff * 0.003, 0.04, 0.2);
    const K = dO.K[0];
    const passTDs = [], rushTDs = [];
    for (let i = 0; i < drives; i++) {
      const r = rng();
      if (r < tdP) {
        tds++;
        if (rng() < passLean + 0.08) passTDs.push(1); else rushTDs.push(1);
        if (rng() < 0.95) { pts += 7; add(K, "xpA", 1); add(K, "xpM", 1); } else { pts += 6; add(K, "xpA", 1); }
      } else if (r < tdP + fgP) {
        const made = rng() < 0.84 + ((K ? overall(K) : 70) - 75) * 0.006;
        add(K, "fgA", 1);
        if (made) { pts += 3; fgs++; add(K, "fgM", 1); }
      } else if (r < tdP + fgP + toP) tos++;
    }
    // yardage
    const passYds = Math.max(60, Math.round(200 + diff * 4 + passLean * 80 + gauss(rng) * 50));
    const rushYds = Math.max(15, Math.round(95 + diff * 2.5 + (1 - passLean) * 60 + gauss(rng) * 30));
    const att = Math.round(passYds / 7.1 + gauss(rng) * 3);
    const cmp = Math.round(att * clamp(0.62 + diff * 0.004 + gauss(rng) * 0.05, 0.4, 0.8));
    const qb = dO.QB[0];
    const ints = Math.min(tos, Math.round(tos * 0.6 + rng() * 0.4));
    add(qb, "pAtt", att); add(qb, "pCmp", cmp); add(qb, "pYds", passYds); add(qb, "pTD", passTDs.length); add(qb, "pInt", ints);
    const recvs = [dO.WR[0], dO.WR[1], dO.TE[0], dO.WR[2], dO.RB[0], dO.WR[3]];
    const recW = [0.29, 0.22, 0.16, 0.13, 0.12, 0.05];
    let left = passYds, leftC = cmp;
    recvs.forEach((p, i) => {
      if (!p) return;
      const y = i === recvs.length - 1 ? left : Math.round(passYds * recW[i] * (0.7 + rng() * 0.6));
      const c = i === recvs.length - 1 ? leftC : Math.max(0, Math.round(cmp * recW[i] * (0.7 + rng() * 0.6)));
      const yy = Math.max(0, Math.min(left, y)), cc = Math.max(0, Math.min(leftC, c));
      add(p, "recYds", yy); add(p, "rec", cc); left -= yy; leftC -= cc;
    });
    for (const _ of passTDs) add(pickBy(rng, recvs, recW), "recTD", 1);
    const rushers = [dO.RB[0], dO.RB[1], qb];
    const rushW = [0.68, 0.18, 0.14];
    let rl = rushYds;
    const carries = Math.round(rushYds / 4.2);
    rushers.forEach((p, i) => {
      if (!p) return;
      const y = i === 2 ? rl : Math.round(rushYds * rushW[i] * (0.8 + rng() * 0.4));
      add(p, "rYds", y); add(p, "rAtt", Math.round(carries * rushW[i])); rl -= y;
    });
    for (const _ of rushTDs) add(pickBy(rng, rushers, rushW), "rTD", 1);
    const P = dO.P[0];
    const punts = Math.max(0, drives - tds - fgs - tos - 1);
    add(P, "punts", punts); add(P, "puntYds", punts * Math.round(41 + gauss(rng) * 4));
    return { pts, tos, ints, passYds, rushYds };
  };
  const hRes = side(H, A, rH, rA, true);
  const aRes = side(A, H, rA, rH, false);
  // defensive stats from the opponent's offense
  const defStats = (D, oRes) => {
    const d = depthChart(D);
    const front = [...d.DL.slice(0, 4), ...d.LB.slice(0, 3)];
    const back = [...d.CB.slice(0, 3), ...d.S.slice(0, 2)];
    const sacks = Math.max(0, Math.round(2.2 + gauss(rng) * 1.3));
    for (let i = 0; i < sacks; i++) add(pickBy(rng, front, [0.2, 0.14, 0.14, 0.2, 0.12, 0.1, 0.1]), "sacks", 1);
    for (let i = 0; i < oRes.ints; i++) add(pickBy(rng, back, [0.25, 0.25, 0.1, 0.2, 0.2]), "ints", 1);
    const tkl = Math.round(55 + gauss(rng) * 6);
    const all = [...front, ...back];
    const w = [0.08, 0.07, 0.07, 0.08, 0.14, 0.13, 0.1, 0.07, 0.07, 0.05, 0.08, 0.08];
    for (let i = 0; i < tkl; i++) add(pickBy(rng, all, w), "tkl", 1);
    for (let i = 0; i < 4 + rng() * 5; i++) add(pickBy(rng, back, [0.3, 0.3, 0.15, 0.12, 0.13]), "pd", 1);
  };
  defStats(H, aRes); defStats(A, hRes);
  let hs = hRes.pts, as = aRes.pts, ot = false;
  if (hs === as) {
    ot = true;
    const edge = (rH.ovr - rA.ovr) * 0.02;
    const r = rng();
    if (r < 0.42 + edge) hs += rng() < 0.6 ? 3 : 6;
    else if (r < 0.84) as += rng() < 0.6 ? 3 : 6;
    else if (L.phase === "playoffs") { if (rng() < 0.5 + edge) hs += 3; else as += 3; }
  }
  // injuries
  const inj = [];
  for (const T of [H, A]) {
    if (rng() < 0.55) {
      const d = depthChart(T);
      const starters = [d.QB[0], d.RB[0], ...d.WR.slice(0, 3), d.TE[0], ...d.OL.slice(0, 5), ...d.DL.slice(0, 4), ...d.LB.slice(0, 3), ...d.CB.slice(0, 2), ...d.S.slice(0, 2)].filter(Boolean);
      const p = pick(rng, starters);
      if (p && !p.inj) inj.push(p.id);
    }
  }
  return { hs, as, ot, box, inj };
}

// ------------------------------------------------------------------ applying results
function playerById(L, id) {
  for (const t of L.teams) { const p = t.roster.find((x) => x.id === id); if (p) return { p, t }; }
  return null;
}

function finishGame(L, g, res, rng) {
  const pre = L.phase === "preseason";
  g.played = true; g.hs = res.hs; g.as = res.as; g.ot = !!res.ot;
  const H = teamById(L, g.home), A = teamById(L, g.away);
  const reports = [];
  for (const T of [H, A]) {
    for (const p of T.roster) {
      const ps = res.box[p.id];
      if (!ps) continue;
      if (!pre) mergeStats(L, T.id, p.id, ps);
      const gain = Math.round((xpFromStats(p, ps) + 12) * (pre ? 0.5 : 1));
      addXP(L, T, p, gain, reports);
    }
  }
  for (const pid of pre ? [] : res.inj || []) {
    const f = playerById(L, pid);
    if (!f || f.p.inj) continue;
    f.p.inj = randInt(rng, 1, 4);
    if (f.t.id === L.userTeam) addNews(L, `${f.p.pos} ${fullName(f.p)} is injured and will miss ${f.p.inj} week${f.p.inj > 1 ? "s" : ""}.`, "injury");
  }
  // your pro's game log
  if (!pre && L.pro && (g.home === L.userTeam || g.away === L.userTeam)) {
    const home = g.home === L.userTeam;
    const s = Object.fromEntries(Object.entries(res.box[L.pro.id] || {}).filter(([k, v]) => typeof v === "number" && v && k !== "team"));
    L.pro.log.push({ wk: L.phase === "playoffs" ? (g.final ? "Final" : "Semi") : `Wk ${L.week + 1}`, opp: home ? g.away : g.home, home, team: L.userTeam, us: home ? g.hs : g.as, them: home ? g.as : g.hs, s });
  }
  // headline
  const win = g.hs > g.as ? H : g.as > g.hs ? A : null;
  const lose = win === H ? A : win === A ? H : null;
  const ws = Math.max(g.hs, g.as), ls = Math.min(g.hs, g.as);
  if (g.home === L.userTeam || g.away === L.userTeam) {
    const userWon = win && win.id === L.userTeam;
    const opp = g.home === L.userTeam ? A : H;
    const rec = L.userRecordAllTime;
    if (!pre) {
      if (!win) rec.t++; else if (userWon) rec.w++; else rec.l++;
      L.points += userWon ? 2 : 1;
    }
    addNews(L, win ? `${userWon ? "WIN" : "LOSS"}: ${teamName(L, L.userTeam)} ${userWon ? "beat" : "fell to"} the ${opp.name} ${ws}-${ls}${g.ot ? " (OT)" : ""}${pre ? " in the preseason" : ""}.` : `TIE: ${teamName(L, L.userTeam)} and the ${opp.name} tie ${ws}-${ls}.`, userWon ? "win" : win ? "loss" : "info");
  } else if (win && lose && !pre) {
    const rW = teamRatings(win).ovr, rL = teamRatings(lose).ovr;
    if (rL - rW >= 4) addNews(L, `Upset! ${win.city} stuns ${lose.city} ${ws}-${ls}.`, "league");
    else if (ws - ls >= 28) addNews(L, `${win.city} routs ${lose.city} ${ws}-${ls}.`, "league");
  }
  for (const r of reports) if (r.team === L.userTeam) addNews(L, r.text, "progress");
  return reports;
}

// Called by the UI after the user plays a match with the real engine.
export function recordUserGame(L, g, match) {
  const rng = rngFor(L, 77);
  const homeIdx = match.teams[0].def.id === g.home ? 0 : 1;
  const box = {};
  for (const [pid, s] of match.pstats) box[pid] = s;
  const inj = [...match.injured];
  const res = { hs: match.teams[homeIdx].score, as: match.teams[1 - homeIdx].score, ot: match.ot, box, inj };
  g.summary = {
    user: true,
    passYds: [match.teams[homeIdx].stats.passYds, match.teams[1 - homeIdx].stats.passYds],
    rushYds: [match.teams[homeIdx].stats.rushYds, match.teams[1 - homeIdx].stats.rushYds],
  };
  return finishGame(L, g, res, rng);
}

// Sim every unplayed game this week (optionally including the user's).
export function simWeek(L, includeUser = false) {
  const rng = rngFor(L, 3);
  for (const g of weekGames(L)) {
    if (g.played) continue;
    const isUser = g.home === L.userTeam || g.away === L.userTeam;
    if (isUser && !includeUser) continue;
    finishGame(L, g, simGame(L, g, rng), rng);
  }
}

export function weekComplete(L) { return weekGames(L).every((g) => g.played); }

// ------------------------------------------------------------------ progression
function xpFromStats(p, s) {
  let xp = 0;
  xp += (s.pYds || 0) / 12 + (s.pTD || 0) * 14 - (s.pInt || 0) * 8;
  xp += (s.rYds || 0) / 5 + (s.rTD || 0) * 14;
  xp += (s.recYds || 0) / 5 + (s.rec || 0) * 2 + (s.recTD || 0) * 14;
  xp += (s.tkl || 0) * 4 + (s.sacks || 0) * 14 + (s.ints || 0) * 18 + (s.pd || 0) * 6 + (s.ff || 0) * 12 + (s.defTD || 0) * 20;
  xp += (s.fgM || 0) * 8 + (s.xpM || 0) * 2 + (s.punts || 0) * 3 + (s.retTD || 0) * 18 + ((s.krYds || 0) + (s.prYds || 0)) / 10;
  if (p.pos === "OL") xp += 18;
  return Math.max(0, Math.round(xp));
}

export function playerLevelInfo(p) {
  return { xp: p.xp || 0, need: XP_PER_LEVEL, pct: clamp((p.xp || 0) / XP_PER_LEVEL, 0, 1) };
}

// Raise one attribute that matters for the position, weighted by importance.
function improve(rng, p, amount = 1) {
  const w = KEY_ATTRS[p.pos];
  const keys = Object.keys(w).filter((k) => p.r[k] < 99);
  if (!keys.length) return null;
  const k = weightedPick(rng, keys, (x) => w[x] * (1 + (99 - p.r[x]) / 40));
  p.r[k] = Math.min(99, p.r[k] + amount);
  return k;
}

function addXP(L, T, p, amount, reports) {
  if (amount <= 0) return;
  // growth slows past potential
  const ovr = overall(p);
  const mult = ovr >= p.pot ? 0.25 : ovr >= p.pot - 3 ? 0.6 : 1;
  p.xp = (p.xp || 0) + Math.round(amount * mult);
  const rng = rngFor(L, hashId(p.id));
  const gained = [];
  while (p.xp >= XP_PER_LEVEL) {
    p.xp -= XP_PER_LEVEL;
    const k = improve(rng, p, 1);
    if (k) gained.push(k);
  }
  if (gained.length && reports) {
    const after = overall(p);
    const names = [...new Set(gained)].map((k) => `${ATTR_NAMES[k] || k} +${gained.filter((x) => x === k).length}`).join(", ");
    reports.push({ team: T.id, pid: p.id, text: `${p.pos} ${shortName(p)} leveled up: ${names}${after > ovr ? ` (OVR ${ovr} to ${after})` : ""}.` });
  }
}

function hashId(id) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h) % 100000; }

export function setTraining(L, id) { if (TRAINING_FOCUS.some((f) => f.id === id)) L.training = id; }

function weeklyTraining(L, reports) {
  const focus = TRAINING_FOCUS.find((f) => f.id === L.training) || TRAINING_FOCUS[0];
  for (const T of L.teams) {
    const isUser = T.id === L.userTeam;
    for (const p of T.roster) {
      if (p.inj) continue;
      let xp = 6;
      if (isUser) {
        if (focus.groups === null) xp = 14;
        else if (focus.groups.includes(p.pos)) xp = 30;
        else if (focus.id === "recovery") xp = 0;
        else xp = 4;
      } else xp = 10;
      if (p.age <= 24) xp *= 1.25;
      addXP(L, T, p, Math.round(xp), isUser ? reports : null);
    }
  }
}

// Coach upgrade points: spend on a player's attribute.
export function upgradeCost(p, attr) {
  const v = p.r[attr];
  return v >= 90 ? 3 : v >= 80 ? 2 : 1;
}
// Any player can be upgraded, whatever their age or potential: only 99 is the limit.
export function canUpgrade(L, p, attr) {
  if (!p || !(attr in p.r) || p.r[attr] >= 99) return false;
  return L.points >= upgradeCost(p, attr);
}
export function upgradePlayer(L, pid, attr) {
  const f = playerById(L, pid);
  if (!f || f.t.id !== L.userTeam || (L.pro && !isPro(L, f.p))) return false;
  if (!canUpgrade(L, f.p, attr)) return false;
  L.points -= upgradeCost(f.p, attr);
  f.p.r[attr]++;
  return true;
}

// ------------------------------------------------------------------ salaries, the cap and free agency
// Every player has a contract: a salary (sal, in millions per season) and the
// seasons left on it (yrs, counting the current one). A team's payroll can't go
// over the salary cap. Players whose contracts run out (and any you release)
// become free agents, and anyone can sign a free agent who fits under the cap.
export const SALARY_CAP = 200;
export const MIN_SALARY = 0.75;
const POS_PAY = { QB: 1.7, RB: 0.8, WR: 1.05, TE: 0.85, OL: 0.95, DL: 1.05, LB: 0.9, CB: 1.0, S: 0.85, K: 0.35, P: 0.3 };
// Fewest players a team can keep at each position (the starters).
export const MIN_AT_POS = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, DL: 4, LB: 3, CB: 2, S: 2, K: 1, P: 1 };
const FA_MIN = 30, FA_MAX = 60;

function round1(v) { return Math.round(v * 10) / 10; }

// What a player is worth per season on the open market.
export function marketValue(p) {
  const ovr = overall(p);
  let v = MIN_SALARY + Math.pow(Math.max(0, ovr - 55), 2) * 0.008 * (POS_PAY[p.pos] || 1);
  if (p.age >= 31) v *= Math.max(0.5, 1 - (p.age - 30) * 0.08);
  else if (p.age <= 24 && p.pot > ovr) v *= 1 + Math.min(0.25, (p.pot - ovr) * 0.015);
  return round1(Math.max(MIN_SALARY, v));
}
// How many seasons a player wants to sign for.
export function contractLength(p) { return p.age <= 26 ? 4 : p.age <= 29 ? 3 : p.age <= 32 ? 2 : 1; }

export function payroll(T) { return round1(T.roster.reduce((a, p) => a + (p.sal || 0), 0)); }
export function capSpace(L, teamId = L.userTeam) { return round1(SALARY_CAP - payroll(teamById(L, teamId))); }
export function fmtMoney(v) { return `$${round1(v).toFixed(1)}M`; }

function giveContract(p, sal, yrs) { p.sal = round1(sal); p.yrs = yrs; delete p.ask; }

function makeFreeAgent(rng) {
  const pos = rng() < 0.05 ? pick(rng, ["K", "P"]) : pick(rng, POSITIONS.filter((x) => x !== "K" && x !== "P"));
  const p = makePlayer(rng, pos, -4 + gauss(rng) * 3, { age: randInt(rng, 23, 33), tier: rng() < 0.08 ? 3 : -2 });
  return p;
}

function toFreeAgency(L, p) {
  delete p.captain; delete p.custom; delete p.rookie; delete p.retire; delete p.sal; delete p.yrs;
  p.ask = marketValue(p);
  L.fa.push(p);
}

// Older saves have no contracts or free agents: add them.
export function ensureContracts(L) {
  for (const T of L.teams) {
    for (const p of T.roster) {
      if (p.sal != null) continue;
      const rng = mulberry32(hashId(p.id) + L.seed);
      giveContract(p, marketValue(p) * (0.85 + rng() * 0.3), 1 + Math.floor(rng() * 4));
    }
      // stacked teams start with team-friendly deals so everyone has a little room
    const target = SALARY_CAP * 0.92;
    if (payroll(T) > target) {
      const tot = payroll(T);
      for (const p of T.roster) p.sal = round1(Math.max(MIN_SALARY, p.sal * target / tot));
    }
  }
  if (!Array.isArray(L.fa)) {
    L.fa = [];
    const rng = rngFor(L, 41);
    for (let i = 0; i < FA_MIN + 10; i++) toFreeAgency(L, makeFreeAgent(rng));
    sortFreeAgents(L);
  }
}

function sortFreeAgents(L) { L.fa.sort((a, b) => overall(b) - overall(a)); }

export function freeAgents(L) { return L.fa || []; }

export function canSign(L, p) {
  const T = teamById(L, L.userTeam);
  if (!T || !p) return { ok: false, why: "" };
  if (T.roster.length >= MAX_ROSTER) return { ok: false, why: `Your roster is full (${MAX_ROSTER} players).` };
  if (p.ask > capSpace(L)) return { ok: false, why: `Not enough cap space (${fmtMoney(capSpace(L))} left).` };
  return { ok: true, why: "" };
}

export function signFreeAgent(L, pid) {
  const T = teamById(L, L.userTeam);
  const p = (L.fa || []).find((x) => x.id === pid);
  const c = canSign(L, p);
  if (!c.ok) return { error: c.why || "Can't sign him." };
  L.fa.splice(L.fa.indexOf(p), 1);
  giveContract(p, p.ask, contractLength(p));
  if (T.roster.some((x) => x.num === p.num) || !p.num) { p.num = 0; renumber(T.roster.concat(p), rngFor(L, 61)); }
  T.roster.push(p);
  keepBaharSix(L);
  addNews(L, `Signed free agent ${p.pos} ${fullName(p)} (${overall(p)} OVR): ${p.yrs} yr${p.yrs > 1 ? "s" : ""}, ${fmtMoney(p.sal)} a season.`, "info");
  return { player: p };
}

// You can release anyone as long as the starting lineup stays filled.
export function canRelease(L, p) {
  const T = teamById(L, L.userTeam);
  if (!T || !p) return false;
  // every position he plays must still have enough players without him
  return positionsOf(p).every((pos) => T.roster.filter((x) => x !== p && positionsOf(x).includes(pos)).length >= MIN_AT_POS[pos]);
}

export function releasePlayer(L, pid) {
  const T = teamById(L, L.userTeam);
  const p = T?.roster.find((x) => x.id === pid);
  if (!p || !canRelease(L, p)) return false;
  T.roster.splice(T.roster.indexOf(p), 1);
  toFreeAgency(L, p);
  sortFreeAgents(L);
  addNews(L, `Released ${p.pos} ${fullName(p)}. He's now a free agent.`, "info");
  return true;
}

// A player in the last season of his deal can be re-signed at his market value.
export function resignInfo(L, p) {
  const sal = marketValue(p), yrs = contractLength(p);
  const room = capSpace(L) + (p.sal || 0);
  return { sal, yrs, ok: p.yrs <= 1 && sal <= room, why: p.yrs > 1 ? "" : sal > room ? `Not enough cap space (needs ${fmtMoney(sal)}, ${fmtMoney(room)} available).` : "" };
}

export function resignPlayer(L, pid) {
  const T = teamById(L, L.userTeam);
  const p = T?.roster.find((x) => x.id === pid);
  if (!p) return false;
  const r = resignInfo(L, p);
  if (!r.ok) return false;
  // the new deal starts now and covers next season onward
  giveContract(p, r.sal, r.yrs + 1);
  addNews(L, `Re-signed ${p.pos} ${fullName(p)}: ${r.yrs} more yr${r.yrs > 1 ? "s" : ""} at ${fmtMoney(p.sal)} a season.`, "info");
  return true;
}

// End of the season: contracts tick down, expired players re-sign or leave,
// and the free-agent pool is refreshed.
function rolloverContracts(L, rng) {
  const left = [];
  for (const T of L.teams) {
    const isUser = T.id === managedTeam(L);
    for (const p of T.roster.slice()) {
      if (p.rookie) continue; // just drafted: his rookie deal starts this season
      p.yrs = (p.yrs || 1) - 1;
      if (p.yrs > 0) continue;
      const v = marketValue(p);
      // CPU clubs keep their real players (rosters.js); other players re-sign if they're good and there's room
      const keep = !isUser && (p.real || isPro(L, p) || (overall(p) >= 60 && rng() < 0.7 && payroll(T) - (p.sal || 0) + v <= SALARY_CAP - 8));
      if (keep) { giveContract(p, v, contractLength(p)); continue; }
      T.roster.splice(T.roster.indexOf(p), 1);
      if (isUser) left.push(p);
      toFreeAgency(L, p);
    }
  }
  for (const p of left) addNews(L, `${p.pos} ${fullName(p)}'s contract ran out. He's a free agent now.`, "info");
}

function refreshFreeAgents(L, rng) {
  for (const p of L.fa) p.ask = marketValue(p);
  sortFreeAgents(L);
  if (L.fa.length > FA_MAX) L.fa.length = FA_MAX;
  while (L.fa.length < FA_MIN) toFreeAgency(L, makeFreeAgent(rng));
  sortFreeAgents(L);
}

// A team signs the best free agent it can afford at a position (or null).
function cpuSignAt(L, T, pos) {
  const room = SALARY_CAP - payroll(T);
  const p = L.fa.find((x) => x.pos === pos && x.ask <= room);
  if (!p) return null;
  L.fa.splice(L.fa.indexOf(p), 1);
  giveContract(p, p.ask, contractLength(p));
  T.roster.push(p);
  return p;
}

// ------------------------------------------------------------------ trades
// You can trade players with any club during the regular season and the
// offseason (not during the playoffs or the draft). A CPU club accepts when
// what it gets is worth a little more than what it gives, both rosters stay
// within the roster limit and the salary cap, and both keep a full lineup.
export const TRADE_MAX = 5;

// What a player is worth in a trade: how good he is (at his best position), his age and health.
export function tradeValue(p) {
  const ovr = Math.max(...positionsOf(p).map((pos) => overall(p, pos)));
  let v = Math.pow(Math.max(0, ovr - 45) / 10, 2.4);
  v *= p.age <= 25 ? 1.15 : p.age <= 28 ? 1 : p.age <= 31 ? 0.8 : 0.55;
  if (p.inj) v *= 0.85;
  // a player who also starts at a second position is worth more
  if ((p.alt || []).length) v *= 1.1;
  return round1(v);
}

// The trade deadline (the franchise and Be a Pro): the last week clubs can trade in. After its games
// trades are closed until the season is over.
export const TRADE_DEADLINE = 10;
export function canTradeNow(L) { return L.phase === "preseason" || (L.phase === "regular" && L.week < TRADE_DEADLINE) || L.phase === "champion" || L.phase === "offseason"; }
export const deadlineWeek = (L) => L.phase === "regular" && L.week === TRADE_DEADLINE - 1; // this is the last chance
// Where the deadline stands, for the menus ("" between seasons).
export function deadlineText(L) {
  if (L.phase === "champion" || L.phase === "offseason" || L.phase === "draft") return "";
  if (!canTradeNow(L)) return "The trade deadline has passed. Trades open again when the season is over.";
  if (deadlineWeek(L)) return "Trade deadline: this is the last week for trades. They close after this week's games.";
  const left = TRADE_DEADLINE - L.week;
  return `The trade deadline is after Week ${TRADE_DEADLINE}${L.phase === "regular" && left <= 4 ? `, ${left} weeks from now` : ""}.`;
}

// Returns { ok, accept, why, giveValue, getValue } for giving `giveIds` (yours) for `getIds` (theirs).
export function evaluateTrade(L, otherId, giveIds, getIds) {
  const me = teamById(L, L.userTeam), them = teamById(L, otherId);
  const res = { ok: false, accept: false, why: "", giveValue: 0, getValue: 0 };
  if (!me || !them || them.id === me.id) { res.why = "Pick a team to trade with."; return res; }
  if (!canTradeNow(L)) { res.why = deadlineText(L) || "Trades are closed during the draft."; return res; }
  const give = giveIds.map((id) => me.roster.find((p) => p.id === id)).filter(Boolean);
  const get = getIds.map((id) => them.roster.find((p) => p.id === id)).filter(Boolean);
  res.giveValue = round1(give.reduce((a, p) => a + tradeValue(p), 0));
  res.getValue = round1(get.reduce((a, p) => a + tradeValue(p), 0));
  if (!give.length && !get.length) { res.why = "Pick players to trade."; return res; }
  if (give.length > TRADE_MAX || get.length > TRADE_MAX) { res.why = `Up to ${TRADE_MAX} players on each side.`; return res; }
  const myAfter = me.roster.length - give.length + get.length, theirAfter = them.roster.length - get.length + give.length;
  if (myAfter > MAX_ROSTER) { res.why = `Your roster would have ${myAfter} players (the limit is ${MAX_ROSTER}).`; return res; }
  if (theirAfter > MAX_ROSTER) { res.why = `The ${them.name} would have too many players. Ask for more of theirs.`; return res; }
  const pay = (list) => list.reduce((a, p) => a + (p.sal || 0), 0);
  const myPay = payroll(me) - pay(give) + pay(get), theirPay = payroll(them) - pay(get) + pay(give);
  if (myPay > SALARY_CAP && myPay > payroll(me)) { res.why = `You'd be over the salary cap (${fmtMoney(myPay)} of ${fmtMoney(SALARY_CAP)}).`; return res; }
  if (theirPay > SALARY_CAP && theirPay > payroll(them)) { res.why = `The ${them.name} can't fit the salary (${fmtMoney(theirPay)} of ${fmtMoney(SALARY_CAP)}).`; return res; }
  const plays = (pos) => (p) => positionsOf(p).includes(pos);
  for (const pos of POSITIONS) {
    const mine = me.roster.filter(plays(pos)).length - give.filter(plays(pos)).length + get.filter(plays(pos)).length;
    if (mine < MIN_AT_POS[pos]) { res.why = `You'd have ${mine} ${pos}. You need at least ${MIN_AT_POS[pos]}.`; return res; }
    const theirs = them.roster.filter(plays(pos)).length - get.filter(plays(pos)).length + give.filter(plays(pos)).length;
    if (theirs < MIN_AT_POS[pos]) { res.why = `The ${them.name} need at least ${MIN_AT_POS[pos]} ${pos}. Send one back or ask for someone else.`; return res; }
  }
  res.ok = true;
  // CPU clubs want a bit more than they give, and never trade for nothing
  res.accept = res.giveValue > 0 && res.giveValue >= res.getValue * 1.1 + 0.3;
  if (!res.accept) res.why = `The ${them.name} want more value back.`;
  return res;
}

export function makeTrade(L, otherId, giveIds, getIds) {
  const ev = evaluateTrade(L, otherId, giveIds, getIds);
  if (!ev.ok || !ev.accept) return { error: ev.why || "Trade declined." };
  const me = teamById(L, L.userTeam), them = teamById(L, otherId);
  const { give, get } = swapPlayers(L, me, them, giveIds, getIds);
  addNews(L, `Trade with the ${them.name}: you sent ${nameList(give)} for ${nameList(get)}.`, "info");
  return { ok: true, give, get };
}

const nameList = (list) => (list.length ? list.map((p) => `${p.pos} ${fullName(p)}`).join(", ") : "nothing");

function swapPlayers(L, me, them, giveIds, getIds) {
  const give = giveIds.map((id) => me.roster.find((p) => p.id === id)).filter(Boolean);
  const get = getIds.map((id) => them.roster.find((p) => p.id === id)).filter(Boolean);
  const move = (p, from, to) => {
    from.roster.splice(from.roster.indexOf(p), 1);
    // a new team: keep his number unless someone there already wears it
    if (to.roster.some((x) => x.num === p.num)) p.num = freeNumber(to.roster, p.pos, rngFor(L, 71));
    delete p.captain;
    to.roster.push(p);
    if (L.stats[p.id]) L.stats[p.id].team = to.id;
  };
  for (const p of give) move(p, me, them);
  for (const p of get) move(p, them, me);
  keepBaharSix(L);
  return { give, get };
}

// ---- Be a Pro: trade requests. Your pro asks for a trade, to one club or to any
// (L.pro.request = { to: team id or null, weeks: weeks waited }). After each week clubs that could
// use him make offers (L.pro.offers = [{ team, get: [player ids] }], good for that week), and he
// picks one or turns them down. Between seasons clubs answer right away, and the trade goes through
// when the next season is set up (L.pro.move holds it), so the finished season stays his old
// club's. One trade a season. After the trade deadline a request waits for the end of the season.
const tradeSeason = (L) => L.year + (L.phase === "champion" ? 1 : 0);

// "" when he can ask for a trade now, or why not.
export function tradeRequestBlock(L) {
  if (!proPlayer(L)) return "";
  if (L.pro.move) return "Your trade is already agreed.";
  if (L.pro.tradedYear === tradeSeason(L)) return "You've already been traded this season. You can ask again when it's over.";
  if (!canTradeNow(L)) return deadlineText(L) || "Trades are closed right now.";
  return "";
}

export function requestTrade(L, to = null) {
  if (!L.pro || tradeRequestBlock(L) || to === L.userTeam || (to && !teamById(L, to))) return false;
  L.pro.request = { to, weeks: 0 };
  L.pro.offers = [];
  const p = proPlayer(L);
  addNews(L, `${p.pos} ${fullName(p)} asks the ${teamById(L, L.userTeam).name} for a trade${to ? ` to the ${teamName(L, to)}` : ""}.`, "info");
  if (L.phase === "champion") makeOffers(L);
  return true;
}

export function cancelTradeRequest(L) {
  if (!L.pro?.request) return false;
  L.pro.request = null;
  L.pro.offers = [];
  return true;
}

// The offers on the table: [{ team, players }].
export function tradeOffers(L) {
  if (!L.pro?.request || tradeRequestBlock(L)) return [];
  return (L.pro.offers || []).map((o) => ({ team: o.team, players: o.get.map((id) => teamById(L, o.team)?.roster.find((p) => p.id === id)) }))
    .filter((o) => o.players.length && o.players.every(Boolean));
}

export function declineOffer(L, team) {
  if (!L.pro) return;
  L.pro.offers = (L.pro.offers || []).filter((o) => o.team !== team);
}

// Takes a club's offer. Returns { ok, later } (later: he joins when next season starts) or { error }.
export function acceptOffer(L, team) {
  const o = (L.pro?.offers || []).find((x) => x.team === team);
  if (!o || tradeRequestBlock(L)) return { error: "That offer is off the table." };
  if (!evaluateTrade(L, team, [L.pro.id], o.get).ok) { declineOffer(L, team); return { error: `The ${teamById(L, team).name} pulled their offer.` }; }
  L.pro.request = null;
  L.pro.offers = [];
  if (L.phase === "champion") { L.pro.move = o; return { ok: true, later: true }; }
  movePro(L, o);
  return { ok: true, later: false };
}

function movePro(L, o) {
  const me = teamById(L, L.userTeam), them = teamById(L, o.team), p = proPlayer(L);
  L.pro.tradedYear = tradeSeason(L);
  L.pro.move = null;
  // he keeps his number: whoever wears it there gets a new one
  for (const x of them.roster) if (x.num === p.num) x.num = freeNumber(them.roster, x.pos, rngFor(L, 72));
  const { get } = swapPlayers(L, me, them, [p.id], o.get);
  L.userTeam = them.id;
  proStarts(L);
  addNews(L, `TRADE: ${p.pos} ${fullName(p)} goes to the ${teamName(L, them.id)}. The ${me.name} get ${nameList(get)}.`, "win");
}

// How likely a club is to call about him this week: more when he's better than who starts there now.
function interest(L, T, p) {
  const now = depthChart(T)[p.pos].slice(0, STARTERS[p.pos]).at(-1);
  const gain = overall(p) - (now ? overall(now) : 50);
  return gain >= 8 ? 0.75 : gain >= 3 ? 0.55 : gain >= -2 ? 0.3 : 0.1;
}

// What a club gives up for him: up to three players worth about as much, one of them usually his
// replacement. Null when nothing works for both rosters and the cap.
function buildOffer(L, T, p) {
  const want = tradeValue(p);
  const same = T.roster.filter((x) => x.pos === p.pos);
  const rest = T.roster.filter((x) => x.pos !== p.pos && x.pos !== "K" && x.pos !== "P").sort((a, b) => tradeValue(b) - tradeValue(a));
  const deals = [];
  const add = (...list) => {
    const get = list.filter(Boolean);
    if (!get.length) return;
    const v = get.reduce((a, x) => a + tradeValue(x), 0);
    if (v >= want * 0.6 - 1 && v <= want * 1.15 + 2) deals.push({ get, off: Math.abs(v - want) + get.length * 0.5 });
  };
  for (const a of [null, ...same]) {
    rest.forEach((b, i) => { add(a, b); for (const c of rest.slice(i + 1)) add(a, b, c); });
    add(a);
  }
  deals.sort((a, b) => a.off - b.off);
  for (const d of deals.slice(0, 150)) {
    const ids = d.get.map((x) => x.id);
    if (evaluateTrade(L, T.id, [p.id], ids).ok) return ids;
  }
  return null;
}

function makeOffers(L) {
  const r = L.pro?.request, p = proPlayer(L);
  if (!L.pro) return;
  L.pro.offers = [];
  if (!r || !p || tradeRequestBlock(L)) return;
  // the same answer however often he asks in one week
  const rng = rngFor(L, L.phase === "champion" ? 68 : 67);
  const calls = [];
  for (const T of L.teams) {
    const roll = rng();
    if (T.id === L.userTeam || (r.to && r.to !== T.id)) continue;
    const odds = interest(L, T, p) * (r.to ? 1 : 0.35) + r.weeks * (r.to ? 0.15 : 0.04);
    if (roll < odds) calls.push({ T, by: odds - roll });
  }
  calls.sort((a, b) => b.by - a.by);
  for (const { T } of calls) {
    if (L.pro.offers.length >= 3) break;
    const get = buildOffer(L, T, p);
    if (get) L.pro.offers.push({ team: T.id, get });
  }
  for (const o of L.pro.offers) addNews(L, `The ${teamName(L, o.team)} make an offer for ${p.pos} ${fullName(p)}.`, "info");
  r.weeks++;
}

// ------------------------------------------------------------------ custom players
// Your team can sign players you make from scratch (their talent is random)
// and you can edit any of your players (they keep how good they are).
export const MAX_ROSTER = 53;
export const PLAYER_NAME_MAX = 14;

function cleanPlayerFields(T, f, pid) {
  const first = tidyName(f.first), last = tidyName(f.last);
  const okName = (n) => n.length >= 1 && n.length <= PLAYER_NAME_MAX && /^[A-Za-z][A-Za-z' .-]*$/.test(n);
  if (!okName(first) || !okName(last)) return { error: `Names use letters only (up to ${PLAYER_NAME_MAX} each).` };
  if (isInappropriate(first, last) || isInappropriate(first + last)) return { error: "Please pick a different name." };
  if (!POSITIONS.includes(f.pos)) return { error: "Pick a position." };
  const num = Number(f.num);
  if (!Number.isInteger(num) || num < 0 || num > 99) return { error: "Jersey numbers go from 0 to 99." };
  const taken = T.roster.find((p) => p.id !== pid && p.num === num);
  if (taken) return { error: `#${num} is already worn by ${fullName(taken)}.` };
  // other positions he can play (up to 3)
  const alt = [...new Set((Array.isArray(f.alt) ? f.alt : []).filter((x) => POSITIONS.includes(x) && x !== f.pos))].slice(0, 3);
  return { first, last, pos: f.pos, num, alt };
}
function setAlt(p, alt) { if (alt.length) p.alt = alt; else delete p.alt; }

// Ratings for a new position at the same overall: a QB turned receiver stays as good as he was.
function convertPosition(p, pos) {
  const target = overall(p);
  const r = {};
  for (const a of ATTRS) r[a] = BASE[pos][a];
  const q = { pos, r };
  const shift = target - overall(q);
  for (const a of ATTRS) r[a] = Math.round(clamp(BASE[pos][a] + shift * (KEY_ATTRS[pos][a] ? 1 : 0.6) + (p.r[a] - BASE[p.pos][a]) * 0.3, 20, 99));
  r.sta = p.r.sta;
  const keys = Object.keys(KEY_ATTRS[pos]);
  for (let i = 0; i < 200 && overall(q) !== target; i++) {
    const up = overall(q) < target;
    const k = keys[i % keys.length];
    r[k] = clamp(r[k] + (up ? 1 : -1), 20, 99);
  }
  p.r = r;
  p.pos = pos;
}

export function createPlayer(L, fields) {
  const T = teamById(L, L.userTeam);
  if (!T) return { error: "No team." };
  if (T.roster.length >= MAX_ROSTER) return { error: `Your roster is full (${MAX_ROSTER} players).` };
  const f = cleanPlayerFields(T, fields, null);
  if (f.error) return f;
  const age = clamp(Math.round(Number(fields.age) || 22), 20, 38);
  // how good he is: random, from a backup to a star
  const tier = -9 + Math.random() * 18;
  const p = makePlayer(Math.random, f.pos, 0, { tier, age });
  Object.assign(p, { first: f.first, last: f.last, num: f.num, custom: true });
  setAlt(p, f.alt);
  if (fields.look) setLook(p, fields.look);
  // his talent is a surprise, so his deal is the league minimum
  giveContract(p, MIN_SALARY, contractLength(p));
  if (p.sal > capSpace(L)) return { error: `Not enough cap space (${fmtMoney(capSpace(L))} left).` };
  T.roster.push(p);
  addNews(L, `Signed ${p.pos} ${fullName(p)} (${overall(p)} OVR).`, "info");
  return { player: p };
}

// Height, weight, skin and face (see looks.js).
export function setPlayerLook(L, pid, look) {
  const p = teamById(L, L.userTeam)?.roster.find((x) => x.id === pid);
  if (!p) return false;
  setLook(p, look);
  return true;
}

export function editPlayer(L, pid, fields) {
  const T = teamById(L, L.userTeam);
  const p = T?.roster.find((x) => x.id === pid);
  if (!p) return { error: "Player not found." };
  const f = cleanPlayerFields(T, fields, pid);
  if (f.error) return f;
  if (f.pos !== p.pos) convertPosition(p, f.pos);
  if (f.num !== p.num) p.myNum = true; // a number the player picked himself
  Object.assign(p, { first: f.first, last: f.last, num: f.num });
  setAlt(p, f.alt);
  if (fields.look) setLook(p, fields.look);
  return { player: p };
}

// ------------------------------------------------------------------ week flow
// Advance once every game of the week has been played. Returns a report for the UI.
export function advanceWeek(L) {
  if (!weekComplete(L)) return null;
  const reports = [];
  const report = { progress: [], healed: [], phaseChange: null };
  // heal
  for (const T of L.teams) for (const p of T.roster) {
    if (p.inj > 0) {
      p.inj -= T.id === L.userTeam && L.training === "recovery" ? 2 : 1;
      if (p.inj <= 0) { p.inj = 0; if (T.id === L.userTeam) { report.healed.push(p); addNews(L, `${p.pos} ${fullName(p)} is healthy again.`, "info"); } }
    }
  }
  weeklyTraining(L, reports);
  report.progress = reports.filter((r) => r.team === L.userTeam);
  for (const r of report.progress) addNews(L, r.text, "progress");
  if (L.phase === "preseason") {
    if (++L.week >= L.preseason.length) { L.phase = "regular"; L.week = 0; report.phaseChange = "regular"; addNews(L, `The preseason is over. The ${teamName(L, L.userTeam)} open the season in Week 1.`, "info"); }
  } else if (L.phase === "regular") {
    L.week++;
    if (deadlineWeek(L)) { report.deadline = "near"; addNews(L, `This is trade deadline week: trades close after the Week ${TRADE_DEADLINE} games.`, "info"); }
    if (L.week === TRADE_DEADLINE) { report.deadline = "passed"; addNews(L, "The trade deadline has passed. Trades open again when the season is over.", "info"); }
    if (L.week >= L.schedule.length) startPlayoffs(L), (report.phaseChange = "playoffs");
  } else if (L.phase === "playoffs") {
    const P = L.playoffs;
    const winners = P.rounds[P.round].map((g) => (g.hs >= g.as ? g.home : g.away));
    if (P.round === 0) {
      for (const g of P.rounds[0]) {
        const w = g.hs >= g.as ? g.home : g.away;
        if (g.home === L.userTeam || g.away === L.userTeam) {
          if (w === L.userTeam) { L.points += 3; addNews(L, `${teamName(L, L.userTeam)} advance to the Carzzy Cup!`, "win"); }
          else addNews(L, `${teamName(L, L.userTeam)} are eliminated in the semifinals.`, "loss");
        }
      }
      // higher seed hosts
      const s = P.seeds;
      winners.sort((a, b) => s.indexOf(a) - s.indexOf(b));
      P.rounds.push([{ id: `y${L.year}final`, week: 99, home: winners[0], away: winners[1], played: false, hs: 0, as: 0, ot: false, summary: null, final: true }]);
      P.round = 1;
    } else {
      const g = P.rounds[1][0];
      const champ = g.hs >= g.as ? g.home : g.away;
      L.champion = champ;
      teamById(L, champ).trophies++;
      if (champ === L.userTeam) { L.points += 5; L.userRecordAllTime.titles++; }
      addNews(L, `The ${teamName(L, champ)} are Year ${L.year} champions!`, champ === L.userTeam ? "win" : "league");
      L.awards = computeAwards(L);
      L.phase = "champion";
      report.phaseChange = "champion";
    }
  }
  makeOffers(L);
  L.lastWeekReport = { progress: report.progress.map((r) => r.text), healed: report.healed.map((p) => `${p.pos} ${shortName(p)}`) };
  return report;
}

function startPlayoffs(L) {
  const seeds = playoffSeeds(L);
  L.phase = "playoffs";
  L.playoffs = {
    seeds, round: 0,
    rounds: [[
      { id: `y${L.year}sf1`, week: 90, home: seeds[0], away: seeds[3], played: false, hs: 0, as: 0, ot: false, summary: null, seeds: [1, 4] },
      { id: `y${L.year}sf2`, week: 90, home: seeds[1], away: seeds[2], played: false, hs: 0, as: 0, ot: false, summary: null, seeds: [2, 3] },
    ]],
  };
  const inn = seeds.includes(L.userTeam);
  if (inn) { L.points += 2; addNews(L, `${teamName(L, L.userTeam)} clinch the #${seeds.indexOf(L.userTeam) + 1} seed in the playoffs!`, "win"); }
  else addNews(L, `${teamName(L, L.userTeam)} miss the playoffs this year.`, "loss");
}

export function userInPlayoffs(L) { return !!L.playoffs && L.playoffs.seeds.includes(L.userTeam); }

export function userEliminated(L) {
  if (L.phase !== "playoffs") return false;
  if (!userInPlayoffs(L)) return true;
  return !weekGames(L).some((g) => g.home === L.userTeam || g.away === L.userTeam);
}

// ------------------------------------------------------------------ awards & leaders
export function leaders(L, key, n = 5, teamId = null) {
  const out = [];
  for (const [pid, s] of Object.entries(L.stats)) {
    if (teamId && s.team !== teamId) continue;
    if (!s[key]) continue;
    const f = playerById(L, pid);
    if (!f) continue;
    out.push({ pid, p: f.p, team: f.t.id, v: s[key], s });
  }
  out.sort((a, b) => b.v - a.v);
  return out.slice(0, n);
}

function computeAwards(L) {
  const score = (s, p) => (s.pYds || 0) / 25 + (s.pTD || 0) * 4 - (s.pInt || 0) * 2 + (s.rYds || 0) / 10 + (s.rTD || 0) * 6 +
    (s.recYds || 0) / 10 + (s.recTD || 0) * 6 + (s.sacks || 0) * 4 + (s.ints || 0) * 5 + (s.tkl || 0) * 0.6 + (s.defTD || 0) * 6 + (p.pos === "QB" ? 4 : 0);
  let mvp = null, dpoy = null, best = -1, bestD = -1;
  for (const [pid, s] of Object.entries(L.stats)) {
    const f = playerById(L, pid);
    if (!f) continue;
    const v = score(s, f.p);
    if (v > best) { best = v; mvp = { pid, name: fullName(f.p), pos: f.p.pos, team: f.t.id }; }
    if (["DL", "LB", "CB", "S"].includes(f.p.pos)) {
      const d = (s.sacks || 0) * 4 + (s.ints || 0) * 5 + (s.tkl || 0) * 0.6 + (s.pd || 0) + (s.ff || 0) * 3 + (s.defTD || 0) * 6;
      if (d > bestD) { bestD = d; dpoy = { pid, name: fullName(f.p), pos: f.p.pos, team: f.t.id }; }
    }
  }
  return { mvp, dpoy };
}

// Your pro's line in the history: his stats, the clubs he played for and what he won.
function proSeason(L) {
  const p = proPlayer(L);
  return {
    pro: { ...L.stats[p.id] }, teams: [...new Set([...L.pro.log.map((g) => g.team || L.userTeam), L.userTeam])],
    age: p.age, ovr: overall(p), awards: [L.awards?.mvp?.pid === p.id && "MVP", L.awards?.dpoy?.pid === p.id && "Defensive POY"].filter(Boolean),
  };
}

// His career so far, this season included: { stats, titles, awards: { name: times } }.
export function proCareer(L) {
  const stats = {}, awards = {};
  const rows = L.history.slice();
  if (proPlayer(L)) rows.push(proSeason(L)); // (a season joins the history when the next one starts)
  for (const y of rows) {
    for (const [k, v] of Object.entries(y.pro || {})) if (typeof v === "number") stats[k] = (stats[k] || 0) + v;
    for (const a of y.awards || []) awards[a] = (awards[a] || 0) + 1;
  }
  return { stats, awards, titles: L.userRecordAllTime.titles };
}

// ------------------------------------------------------------------ offseason
export function startOffseason(L) {
  if (L.phase !== "champion") return null;
  const rng = rngFor(L, 5);
  const st = standings(L);
  const ur = st.find((r) => r.id === L.userTeam);
  const seasonResult = L.champion === L.userTeam ? "Champion" : L.playoffs?.rounds[1]?.[0] && [L.playoffs.rounds[1][0].home, L.playoffs.rounds[1][0].away].includes(L.userTeam) ? "Runner-up" : userInPlayoffs(L) ? "Semifinal" : "Missed playoffs";
  L.history.push({
    year: L.year, champion: L.champion, record: `${ur.w}-${ur.l}${ur.t ? "-" + ur.t : ""}`, result: seasonResult,
    mvp: L.awards?.mvp, dpoy: L.awards?.dpoy, seed: L.playoffs?.seeds.indexOf(L.userTeam) + 1 || null,
    ...(L.pro ? proSeason(L) : {}),
  });
  if (L.pro?.move) {
    const o = L.pro.move;
    if (evaluateTrade(L, o.team, [L.pro.id], o.get).ok) movePro(L, o); else L.pro.move = null;
  }
  L.userRecordAllTime.seasons++;
  // aging, development, retirement
  const retired = [];
  for (const T of L.teams) {
    for (const p of T.roster) {
      p.age++;
      const grow = p.age <= 24 ? 3 : p.age <= 27 ? 1.6 : p.age <= 30 ? 0.3 : -1.5 - (p.age - 31) * 0.8;
      const steps = Math.round(grow + gauss(rng) * 1.2);
      const before = overall(p);
      if (steps > 0) for (let i = 0; i < steps && overall(p) < p.pot; i++) improve(rng, p, 1);
      else if (steps < 0) {
        for (let i = 0; i < -steps; i++) {
          const k = pick(rng, ["spd", "acc", "agi", "str", "spd"]);
          p.r[k] = Math.max(25, p.r[k] - randInt(rng, 1, 2));
        }
      }
      p.inj = 0;
      p.lastOvr = before;
      const ovr = overall(p);
      const retireP = p.age >= 36 ? 0.85 : p.age >= 33 ? 0.25 + (p.age - 33) * 0.15 : ovr < 52 && p.age > 29 ? 0.3 : 0;
      if (rng() < retireP && !isPro(L, p)) { p.retire = true; retired.push({ p, team: T.id }); }
    }
    T.roster = T.roster.filter((p) => !p.retire);
  }
  for (const r of retired) if (r.team === L.userTeam) addNews(L, `${r.p.pos} ${fullName(r.p)} (age ${r.p.age}) has retired.`, "info");
  // unsigned free agents age too, and the oldest hang it up
  L.fa = (L.fa || []).filter((p) => {
    p.age++; p.inj = 0;
    if (p.age >= 31) for (let i = 0; i < randInt(rng, 0, 2); i++) { const k = pick(rng, ["spd", "acc", "agi"]); p.r[k] = Math.max(25, p.r[k] - 1); }
    return !(p.age >= 35 && rng() < 0.6);
  });
  // draft
  L.draft = makeDraft(L, rng);
  L.phase = "draft";
  addNews(L, `The Year ${L.year + 1} draft is on. ${L.draft.prospects.length} prospects available.`, "info");
  return { retired: retired.filter((r) => r.team === L.userTeam).map((r) => r.p) };
}

const GRADES = ["A+", "A", "B+", "B", "C+", "C", "D"];
function potGrade(v) { return v >= 88 ? "A+" : v >= 82 ? "A" : v >= 77 ? "B+" : v >= 72 ? "B" : v >= 66 ? "C+" : v >= 60 ? "C" : "D"; }
void GRADES;

function makeDraft(L, rng) {
  const st = standings(L);
  // worst first; champion picks last; runner-up second-to-last
  let order = st.map((r) => r.id).reverse();
  const champ = L.champion;
  order = order.filter((id) => id !== champ).concat([champ]);
  const rounds = 3;
  const picks = [];
  for (let r = 0; r < rounds; r++) for (const id of order) picks.push({ round: r + 1, team: id, pid: null });
  const prospects = [];
  const posPool = ["QB", "RB", "WR", "WR", "TE", "OL", "OL", "DL", "DL", "LB", "LB", "CB", "CB", "S", "K", "P", "RB", "WR", "OL", "DL", "CB", "S", "LB", "QB"];
  const n = picks.length + 12;
  for (let i = 0; i < n; i++) {
    const pos = rng() < 0.06 ? pick(rng, ["K", "P"]) : pick(rng, posPool.filter((x) => x !== "K" && x !== "P"));
    const quality = gauss(rng) * 3 - 8.5 - i * 0.13;
    const p = makePlayer(rng, pos, quality, { age: randInt(rng, 21, 23), tier: 0 });
    p.pot = Math.round(clamp(overall(p) + 8 + Math.abs(gauss(rng)) * 9, 60, 97));
    const ovr = overall(p);
    const err = 2 + Math.floor(rng() * 6);
    p.scout = { lo: ovr - randInt(rng, 1, err), hi: ovr + randInt(rng, 1, err), grade: potGrade(p.pot + gauss(rng) * 4) };
    p.rookie = true;
    prospects.push(p);
  }
  prospects.sort((a, b) => (b.scout.lo + b.scout.hi) / 2 + b.pot * 0.35 - ((a.scout.lo + a.scout.hi) / 2 + a.pot * 0.35));
  return { picks, cur: 0, prospects, log: [] };
}

export function draftOnClock(L) {
  const D = L.draft;
  if (!D || D.cur >= D.picks.length) return null;
  return D.picks[D.cur];
}

function teamNeed(T, pos) {
  const have = T.roster.filter((p) => p.pos === pos);
  const need = ROSTER_COUNTS[pos];
  const best = have.length ? Math.max(...have.map(overall)) : 40;
  return (need - have.length) * 6 + (75 - best) * 0.4;
}

function makePick(L, pk, p) {
  const D = L.draft;
  const T = teamById(L, pk.team);
  D.prospects = D.prospects.filter((x) => x !== p);
  delete p.scout;
  p.draftedYear = L.year + 1;
  // rookie deals: four seasons, cheaper than the open market and cheaper in later rounds
  giveContract(p, Math.max(MIN_SALARY, marketValue(p) * (pk.round === 1 ? 0.6 : pk.round === 2 ? 0.45 : 0.35)), 4);
  T.roster.push(p);
  pk.pid = p.id;
  D.log.push({ round: pk.round, no: D.cur + 1, team: pk.team, name: fullName(p), pos: p.pos, ovr: overall(p) });
  D.cur++;
}

export function cpuDraftUntilUser(L) {
  const D = L.draft;
  while (D && D.cur < D.picks.length) {
    const pk = D.picks[D.cur];
    if (pk.team === L.userTeam) return pk;
    const T = teamById(L, pk.team);
    const rng = rngFor(L, D.cur + 200);
    const cands = D.prospects.slice(0, 10);
    const best = cands.reduce((b, p) => {
      const v = (p.scout.lo + p.scout.hi) / 2 + p.pot * 0.35 + teamNeed(T, p.pos) + rng() * 4 - (p.pos === "K" || p.pos === "P" ? 12 : 0);
      return !b || v > b.v ? { p, v } : b;
    }, null);
    makePick(L, pk, best.p);
  }
  return null;
}

export function userDraft(L, prospectId) {
  const pk = draftOnClock(L);
  if (!pk || pk.team !== L.userTeam) return false;
  const p = L.draft.prospects.find((x) => x.id === prospectId);
  if (!p) return false;
  makePick(L, pk, p);
  addNews(L, `Round ${pk.round}: ${teamName(L, L.userTeam)} select ${p.pos} ${fullName(p)}.`, "progress");
  return true;
}

export function autoDraftUser(L) {
  const pk = draftOnClock(L);
  if (!pk || pk.team !== L.userTeam) return false;
  const T = teamById(L, L.userTeam);
  const best = L.draft.prospects.slice(0, 8).reduce((b, p) => {
    const v = (p.scout.lo + p.scout.hi) / 2 + p.pot * 0.25 + teamNeed(T, p.pos);
    return !b || v > b.v ? { p, v } : b;
  }, null);
  return userDraft(L, best.p.id);
}

// Trim/fill rosters back to the standard size and start the next season.
export function startNewSeason(L) {
  if (L.phase !== "draft") return false;
  cpuDraftUntilUser(L);
  while (draftOnClock(L)) { autoDraftUser(L); cpuDraftUntilUser(L); }
  const rng = rngFor(L, 9);
  rolloverContracts(L, rng);
  const cuts = [];
  const filler = (pos) => {
    const p = makePlayer(rng, pos, -4 + gauss(rng) * 2, { age: randInt(rng, 23, 29), tier: -2 });
    giveContract(p, marketValue(p), contractLength(p));
    return p;
  };
  // CPU teams go shopping: a free agent who beats one of their starters signs (the trim below cuts the odd man out)
  for (const T of L.teams) {
    if (T.id === managedTeam(L)) continue;
    let signed = 0;
    for (const p of L.fa.slice()) {
      if (signed >= 2) break;
      const d = depthChart(T);
      const weakest = (d[p.pos] || []).slice(0, MIN_AT_POS[p.pos]).at(-1);
      if (!weakest || overall(p) < overall(weakest) + 3 || p.ask > SALARY_CAP - payroll(T) - 4) continue;
      L.fa.splice(L.fa.indexOf(p), 1);
      giveContract(p, p.ask, contractLength(p));
      T.roster.push(p);
      signed++;
      addNews(L, `The ${T.name} sign free agent ${p.pos} ${fullName(p)} (${overall(p)} OVR).`, "league");
    }
  }
  for (const T of L.teams) {
    const isUser = T.id === managedTeam(L);
    for (const pos of POSITIONS) {
      if (isUser) {
        // your roster is yours to manage: only fill empty starting spots
        const have = T.roster.filter((p) => positionsOf(p).includes(pos)).length;
        for (let i = have; i < MIN_AT_POS[pos]; i++) {
          const p = cpuSignAt(L, T, pos) || filler(pos);
          if (!T.roster.includes(p)) T.roster.push(p);
          addNews(L, `Signed ${p.pos} ${fullName(p)} to fill an empty starting spot.`, "info");
        }
        continue;
      }
      const rank = (p) => overall(p) + (p.rookie ? 3 : 0) + (p.real ? 50 : 0) + (isPro(L, p) ? 200 : 0);
      const at = T.roster.filter((p) => p.pos === pos).sort((a, b) => rank(b) - rank(a));
      const need = ROSTER_COUNTS[pos];
      if (at.length > need) {
        for (const p of at.slice(need)) { if (p.real || isPro(L, p)) continue; T.roster.splice(T.roster.indexOf(p), 1); toFreeAgency(L, p); }
      } else {
        for (let i = at.length; i < need; i++) {
          if (!cpuSignAt(L, T, pos)) T.roster.push(filler(pos));
        }
      }
    }
    if (isUser) {
      // over the roster limit or the cap: release the least valuable backups (the starters you chose go last)
      const chosen = new Set(Object.values(T.starters || {}).flat());
      const backups = () => T.roster.filter((p) => T.roster.filter((x) => x.pos === p.pos).length > MIN_AT_POS[p.pos])
        .sort((a, b) => chosen.has(a.id) - chosen.has(b.id) || overall(a) - overall(b) || (b.sal || 0) - (a.sal || 0));
      while (T.roster.length > MAX_ROSTER || payroll(T) > SALARY_CAP) {
        const list = backups();
        if (!list.length) break;
        const p = payroll(T) > SALARY_CAP ? list.slice(0, 8).sort((a, b) => (b.sal || 0) - (a.sal || 0))[0] : list[0];
        T.roster.splice(T.roster.indexOf(p), 1);
        toFreeAgency(L, p);
        cuts.push(p);
      }
    }
    // CPU teams over the cap trim their priciest backups
    while (!isUser && payroll(T) > SALARY_CAP) {
      const d = depthChart(T);
      const starters = new Set(Object.entries(MIN_AT_POS).flatMap(([pos, n]) => (d[pos] || []).slice(0, n).map((p) => p.id)));
      const p = T.roster.filter((x) => !starters.has(x.id) && !x.real && !isPro(L, x)).sort((a, b) => (b.sal || 0) - (a.sal || 0))[0];
      if (!p || p.sal <= round1(MIN_SALARY)) break; // contracts are rounded, so compare with the rounded minimum
      T.roster.splice(T.roster.indexOf(p), 1);
      toFreeAgency(L, p);
      const sub = filler(p.pos); giveContract(sub, MIN_SALARY, 1); T.roster.push(sub);
    }
    for (const p of T.roster) { delete p.rookie; delete p.retire; }
    // your pro keeps his number: whoever joined with the same one gets a new one
    if (L.pro && T.id === L.userTeam) T.roster.sort((a, b) => isPro(L, b) - isPro(L, a));
    renumber(T.roster, rng);
    keepBaharSix(L);
  }
  refreshFreeAgents(L, rng);
  for (const p of cuts) addNews(L, `Released ${p.pos} ${fullName(p)} to get under the roster and cap limits.`, "info");
  L.year++;
  L.week = 0;
  L.phase = "preseason";
  L.playoffs = null;
  L.champion = null;
  L.awards = null;
  L.draft = null;
  L.stats = {};
  if (L.pro) { L.pro.log = []; L.pro.offers = []; proStarts(L); }
  L.points += 3;
  addMissingClubs(L);
  L.length = "full";
  L.preseason = makePreseason(L);
  L.schedule = makeSchedule(L, SEASON_GAMES);
  addNews(L, `Year ${L.year} kicks off! Your team rating: ${teamRatings(teamById(L, L.userTeam)).ovr} OVR.`, "info");
  return true;
}

// ------------------------------------------------------------------ lineup, captains and difficulty
// The starting spots at every position: { pos: { auto, spots: [{ p, out }] } }. `auto`: the best
// players start. `out`: an injured starter you chose, while `p` fills in for him.
export function lineup(T) {
  const d = depthChart(T);
  const res = {};
  for (const pos of POSITIONS) {
    const ids = T.starters?.[pos] || [];
    const chosen = ids.map((id) => T.roster.find((p) => p.id === id && positionsOf(p).includes(pos)) || null);
    res[pos] = {
      auto: !chosen.some(Boolean),
      spots: Array.from({ length: STARTERS[pos] }, (_, i) => ({ p: d[pos][i] || null, out: chosen[i]?.inj ? chosen[i] : null })),
    };
  }
  return res;
}

// Puts a player in a starting spot. The rest of that position stays as it is now, and he leaves any
// other spot he had on that side of the ball (he can still start on the other side).
export function setStarter(L, pos, spot, pid) {
  const T = teamById(L, L.userTeam);
  const p = T?.roster.find((x) => x.id === pid);
  if (!p || !positionsOf(p).includes(pos) || !(spot >= 0 && spot < STARTERS[pos])) return false;
  const now = lineup(T);
  const others = POSITIONS.filter((q) => q !== pos && sameSide(q, pos));
  const elsewhere = (x) => others.some((q) => now[q].spots.some((s) => (s.out || s.p) === x));
  const ids = now[pos].spots.map((s) => { const x = s.out || s.p; return x && positionsOf(x).includes(pos) && !elsewhere(x) ? x.id : null; });
  const had = ids.indexOf(pid);
  if (had >= 0) ids[had] = ids[spot];
  ids[spot] = pid;
  T.starters = { ...T.starters, [pos]: ids };
  for (const q of others) if (T.starters[q]) T.starters[q] = T.starters[q].map((id) => (id === pid ? null : id));
  return true;
}

// Back to the best players starting (at one position, or everywhere).
export function autoStarters(L, pos = null) {
  const T = teamById(L, L.userTeam);
  if (!T) return;
  if (pos) { if (T.starters) delete T.starters[pos]; } else T.starters = {};
}

// Captains: `team.captains` holds a player id for each side. Hand-made rosters start with theirs on
// the players themselves (p.captain) until you pick your own.
export const CAPTAIN_SIDES = [["Offense", "o"], ["Defense", "d"]];
export function captainOf(T, side) {
  return T.roster.find((p) => (T.captains ? T.captains[side] === p.id : p.captain === side)) || null;
}
export function captainRoles(T, p) { return CAPTAIN_SIDES.map(([side]) => side).filter((side) => captainOf(T, side) === p); }
export function captainChoices(T, side) {
  const code = CAPTAIN_SIDES.find((x) => x[0] === side)[1];
  return T.roster.filter((p) => positionsOf(p).some((pos) => SIDE_OF[pos] === code)).sort((a, b) => overall(b) - overall(a));
}
export function setCaptain(L, side, pid) {
  const T = teamById(L, L.userTeam);
  if (!T || (pid && !captainChoices(T, side).some((p) => p.id === pid))) return false;
  T.captains = { ...Object.fromEntries(CAPTAIN_SIDES.map(([s]) => [s, captainOf(T, s)?.id || null])), [side]: pid || null };
  return true;
}

// The difficulty can change between seasons: from the end of the playoffs until your first regular season game of the next one.
export function canChangeDifficulty(L) {
  if (["champion", "draft", "preseason"].includes(L.phase)) return true;
  return L.phase === "regular" && L.week === 0 && !userGame(L)?.played;
}

// ------------------------------------------------------------------ misc
export function addNews(L, text, kind = "info") {
  L.news.unshift({ text, kind, year: L.year, week: L.week, phase: L.phase });
  if (L.news.length > 40) L.news.length = 40;
}

export function rosterView(L, teamId) {
  const T = teamById(L, teamId);
  const d = depthChart(T);
  const startsAt = new Map(); // player id -> positions he starts at
  for (const pos of POSITIONS) for (const p of d[pos].slice(0, STARTERS[pos])) startsAt.set(p.id, [...(startsAt.get(p.id) || []), pos]);
  return T.roster.slice().sort((a, b) => POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos) || overall(b) - overall(a))
    .map((p) => ({ p, ovr: overall(p), starts: startsAt.get(p.id) || [], stats: L.stats[p.id] || null }));
}

export { ATTRS };
