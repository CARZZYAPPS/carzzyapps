// Coach profile: XP and levels, unlocks, achievements, career records, settings and saves.
// Storage is injected: the game saves to Firestore (cloud.js); tests use an in-memory store.

const PROFILE_KEY = "carzzyFootball.profile.v1";
const SEASON_KEY = "carzzyFootball.season.v1";
const LIVE_KEY = "carzzyFootball.live.v1"; // a season game in progress (see main.js)
// a Be a Pro season is saved apart from your franchise, with its own game in progress
const PRO_SEASON_KEY = "carzzyFootball.proSeason.v1";
const PRO_LIVE_KEY = "carzzyFootball.proLive.v1";
const seasonKey = (pro) => (pro ? PRO_SEASON_KEY : SEASON_KEY);
const liveKey = (pro) => (pro ? PRO_LIVE_KEY : LIVE_KEY);

let store = null;
function getStore() {
  if (store) return store;
  // In the browser main.js sets the Firestore-backed store (cloud.js); this
  // in-memory one is for tests and for when that isn't set.
  const mem = new Map();
  store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  return store;
}
export function setStorage(s) { store = s; }

// icon: an SVG icon name from ui/icons.js
export const ACHIEVEMENTS = [
  { id: "first_win", name: "First Victory", desc: "Win your first game.", xp: 100, icon: "ball" },
  { id: "shutout", name: "Brick Wall", desc: "Win without allowing a point.", xp: 200, icon: "shield" },
  { id: "blowout", name: "Statement Game", desc: "Win by 28 or more points.", xp: 150, icon: "bolt" },
  { id: "comeback", name: "Never Say Die", desc: "Win after trailing by 14 or more.", xp: 250, icon: "flame" },
  { id: "ot_win", name: "Sudden Death", desc: "Win a game in overtime.", xp: 150, icon: "clock" },
  { id: "pick6", name: "House Call", desc: "Return an interception for a touchdown.", xp: 150, icon: "flip" },
  { id: "hail", name: "Answered Prayer", desc: "Complete a Hail Mary for a touchdown.", xp: 300, icon: "star" },
  { id: "long_td", name: "Gone!", desc: "Score on a play of 80+ yards.", xp: 150, icon: "right" },
  { id: "long_fg", name: "Big Leg", desc: "Make a field goal of 50+ yards.", xp: 120, icon: "up" },
  { id: "ret_td", name: "Return Man", desc: "Return a kick or punt for a touchdown.", xp: 200, icon: "flip" },
  { id: "onside", name: "Surprise!", desc: "Recover an onside kick.", xp: 200, icon: "dice" },
  { id: "two_pt", name: "Go For Two", desc: "Convert a two-point conversion.", xp: 80, icon: "plus" },
  { id: "air_raid", name: "Air Raid", desc: "Throw 4+ touchdown passes in a game.", xp: 200, icon: "target" },
  { id: "ground_game", name: "Ground & Pound", desc: "Rush for 150+ team yards in a game.", xp: 150, icon: "chevR" },
  { id: "sack_party", name: "Sack Party", desc: "Record 5+ sacks in a game.", xp: 150, icon: "bolt" },
  { id: "ballhawk", name: "Ballhawks", desc: "Intercept 3+ passes in a game.", xp: 150, icon: "shield" },
  { id: "allpro_win", name: "All-Pro Caliber", desc: "Win a game on All-Pro difficulty.", xp: 200, icon: "medal" },
  { id: "legend_win", name: "Legendary", desc: "Win a game on Legend difficulty.", xp: 400, icon: "crown" },
  { id: "playoffs", name: "Postseason Bound", desc: "Make the CFL playoffs.", xp: 250, icon: "ticket" },
  { id: "champion", name: "Champions!", desc: "Win the CFL championship.", xp: 600, icon: "trophy" },
  { id: "winning_season", name: "Winning Culture", desc: "Finish a regular season with a winning record.", xp: 200, icon: "chart" },
  { id: "perfect", name: "Perfection", desc: "Go undefeated in a regular season.", xp: 800, icon: "gem" },
  { id: "dynasty", name: "Dynasty", desc: "Win 3 CFL championships.", xp: 1000, icon: "castle" },
  { id: "veteran", name: "Veteran Coach", desc: "Coach 25 games.", xp: 300, icon: "user" },
];

export const UNLOCKS = [
  { level: 2, id: "field_striped", kind: "field", name: "Striped Turf field style" },
  { level: 3, id: "flea_flicker", kind: "play", name: "Trick play: Flea Flicker" },
  { level: 4, id: "legend", kind: "difficulty", name: "Legend difficulty" },
  { level: 5, id: "wr_reverse", kind: "play", name: "Trick play: WR Reverse" },
  { level: 6, id: "field_vintage", kind: "field", name: "Vintage field style" },
  { level: 7, id: "fake_punt", kind: "play", name: "Trick play: Fake Punt" },
  { level: 8, id: "ball_trail", kind: "fx", name: "Comet ball trail" },
  { level: 10, id: "field_neon", kind: "field", name: "Neon Night field style" },
  { level: 12, id: "gold_ball", kind: "fx", name: "Golden football" },
];

export const FIELD_STYLES = [
  { id: "classic", name: "Classic", unlock: null },
  { id: "striped", name: "Striped Turf", unlock: "field_striped" },
  { id: "vintage", name: "Vintage", unlock: "field_vintage" },
  { id: "neon", name: "Neon Night", unlock: "field_neon" },
];

export const DEFAULT_SETTINGS = {
  volume: 0.7, music: 0.4, camera: "behind", defenseView: "facing", showRoutes: true, autoSwitch: true, quarterMin: 4, difficulty: 1,
  fieldStyle: "classic", ballFx: "none", shadows: true, quality: "high", hints: true, minimap: true, replays: true, opening: true,
  commentary: "voice", commentaryVol: 1, // the commentators: "voice" (spoken, with captions), "text" (captions only) or "off"
  celebration: "random", // after your touchdowns: an id in TD_CELEBRATIONS, or "random"
  onlinePro: true, // your Be a Pro player joins your team online
  // custom camera: height and distance in yards, angle 0 = straight behind, 90 = from the sideline
  camHeight: 10, camDist: 16, camAngle: 0,
};

export function xpForLevel(level) { return 250 + (level - 1) * 150; } // xp needed to go from level -> level+1

export function defaultProfile() {
  return {
    v: 1, coachName: "Coach", level: 1, xp: 0, totalXp: 0,
    achievements: {}, settings: { ...DEFAULT_SETTINGS },
    career: { games: 0, wins: 0, losses: 0, ties: 0, pf: 0, pa: 0, titles: 0, seasons: 0, playoffWins: 0, passTD: 0, rushYds: 0, passYds: 0, sacks: 0, ints: 0 },
    records: { mostPoints: null, biggestWin: null, longestTD: null, mostPassYds: null, mostRushYds: null },
    recent: [],
    tutorial: {},
  };
}

export function loadProfile() {
  try {
    const raw = getStore().getItem(PROFILE_KEY);
    if (!raw) return defaultProfile();
    const p = JSON.parse(raw);
    const d = defaultProfile();
    return { ...d, ...p, settings: { ...d.settings, ...(p.settings || {}) }, career: { ...d.career, ...(p.career || {}) }, records: { ...d.records, ...(p.records || {}) } };
  } catch { return defaultProfile(); }
}
export function saveProfile(p) { try { getStore().setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* quota */ } }
export function resetProfile() { try { for (const k of [PROFILE_KEY, SEASON_KEY, LIVE_KEY, PRO_SEASON_KEY, PRO_LIVE_KEY]) getStore().removeItem(k); } catch { /* */ } return defaultProfile(); }

// pro: the Be a Pro season instead of the franchise
export function loadSeason(pro = false) {
  try { const raw = getStore().getItem(seasonKey(pro)); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export function saveSeason(L) { try { getStore().setItem(seasonKey(!!L.pro), JSON.stringify(L)); return true; } catch { return false; } }
// The season game being played right now, so leaving the page mid-game can't undo it.
export function loadLiveGame(pro = false) {
  try { const raw = getStore().getItem(liveKey(pro)); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export function saveLiveGame(v, pro = false) { try { getStore().setItem(liveKey(pro), JSON.stringify(v)); } catch { /* */ } }
export function clearLiveGame(pro = false) { try { getStore().removeItem(liveKey(pro)); } catch { /* */ } }
export function deleteSeason(pro = false) { try { getStore().removeItem(seasonKey(pro)); getStore().removeItem(liveKey(pro)); } catch { /* */ } }

export function isUnlocked(profile, id) {
  const u = UNLOCKS.find((x) => x.id === id);
  if (!u) return true;
  return profile.level >= u.level;
}
export function playUnlocked(profile, play) {
  if (!play.unlock) return true;
  return profile.level >= play.unlock;
}

function grantXP(profile, amount, out) {
  profile.xp += amount;
  profile.totalXp += amount;
  while (profile.xp >= xpForLevel(profile.level)) {
    profile.xp -= xpForLevel(profile.level);
    profile.level++;
    out.levelUps.push(profile.level);
    for (const u of UNLOCKS) if (u.level === profile.level) out.unlocked.push(u);
  }
}

function unlockAch(profile, id, out) {
  if (profile.achievements[id]) return;
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return;
  profile.achievements[id] = Date.now();
  out.achievements.push(a);
  out.items.push({ label: `Achievement: ${a.name}`, xp: a.xp });
}

const DIFF_MULT = [0.75, 1, 1.3, 1.65];

// Summarise a finished Match from the user's perspective and update the profile.
// ctx: { mode: "quick"|"season", playoff, final }
export function recordGame(profile, match, ctx = {}) {
  const out = { items: [], levelUps: [], unlocked: [], achievements: [], xp: 0 };
  const u = match.userTeam;
  if (u == null || u < 0) return out;
  const o = 1 - u;
  const us = match.teams[u].score, them = match.teams[o].score;
  const won = us > them, tie = us === them;
  const flags = match.achievementFlags;
  const C = profile.career;
  C.games++; C.pf += us; C.pa += them;
  if (won) C.wins++; else if (tie) C.ties++; else C.losses++;
  // player stats of the user's team
  let passTD = 0, passYds = 0, sacks = 0, ints = 0;
  for (const [, s] of match.pstats) {
    if (s.team !== u) continue;
    passTD += s.pTD; passYds += s.pYds; sacks += s.sacks; ints += s.ints;
  }
  const T = match.teams[u].stats;
  C.passTD += passTD; C.passYds += passYds; C.rushYds += T.rushYds; C.sacks += sacks; C.ints += ints;
  // XP
  out.items.push({ label: "Game played", xp: 60 });
  if (won) out.items.push({ label: ctx.playoff ? "Playoff victory" : "Victory", xp: ctx.playoff ? 250 : 150 });
  else if (tie) out.items.push({ label: "Tie", xp: 50 });
  if (us > 0) out.items.push({ label: `Points scored (${us})`, xp: us * 3 });
  if (passTD > 0) out.items.push({ label: `TD passes (${passTD})`, xp: passTD * 15 });
  if (sacks) out.items.push({ label: `Sacks (${sacks})`, xp: sacks * 10 });
  if (ints) out.items.push({ label: `Interceptions (${ints})`, xp: ints * 20 });
  if (won && them === 0) unlockAch(profile, "shutout", out);
  if (won) unlockAch(profile, "first_win", out);
  if (won && us - them >= 28) unlockAch(profile, "blowout", out);
  if (won && (match.maxDeficit?.[u] || 0) >= 14) unlockAch(profile, "comeback", out);
  if (won && match.ot) unlockAch(profile, "ot_win", out);
  const has = (k) => flags.has(`${k}_${u}`);
  if (has("pick6")) unlockAch(profile, "pick6", out);
  if (has("hail")) unlockAch(profile, "hail", out);
  if (has("long_td")) unlockAch(profile, "long_td", out);
  if (has("long_fg")) unlockAch(profile, "long_fg", out);
  if (has("ret_td")) unlockAch(profile, "ret_td", out);
  if (has("onside")) unlockAch(profile, "onside", out);
  if (has("two")) unlockAch(profile, "two_pt", out);
  if (passTD >= 4) unlockAch(profile, "air_raid", out);
  if (T.rushYds >= 150) unlockAch(profile, "ground_game", out);
  if (sacks >= 5) unlockAch(profile, "sack_party", out);
  if (ints >= 3) unlockAch(profile, "ballhawk", out);
  if (won && (match.diff?.id ?? 1) >= 2) unlockAch(profile, "allpro_win", out);
  if (won && (match.diff?.id ?? 1) >= 3) unlockAch(profile, "legend_win", out);
  if (C.games >= 25) unlockAch(profile, "veteran", out);
  // records
  const R = profile.records;
  const when = new Date().toISOString().slice(0, 10);
  const vs = match.teams[o].abbr;
  if (!R.mostPoints || us > R.mostPoints.v) R.mostPoints = { v: us, vs, when };
  if (won && (!R.biggestWin || us - them > R.biggestWin.v)) R.biggestWin = { v: us - them, vs, when, score: `${us}-${them}` };
  if (!R.mostPassYds || passYds > R.mostPassYds.v) R.mostPassYds = { v: passYds, vs, when };
  if (!R.mostRushYds || T.rushYds > R.mostRushYds.v) R.mostRushYds = { v: T.rushYds, vs, when };
  const lp = match.records?.longestTD?.[u];
  if (lp && (!R.longestTD || lp > R.longestTD.v)) R.longestTD = { v: lp, vs, when };
  // total
  const mult = DIFF_MULT[match.diff?.id ?? 1] ?? 1;
  let total = 0;
  for (const it of out.items) total += it.xp;
  const base = Math.round(total * mult);
  if (mult !== 1) out.items.push({ label: `Difficulty bonus (${mult}x)`, xp: base - total });
  out.xp = base;
  grantXP(profile, base, out);
  profile.recent.unshift({ when, us, them, vs, mode: ctx.mode || "quick", res: won ? "W" : tie ? "T" : "L" });
  if (profile.recent.length > 12) profile.recent.length = 12;
  saveProfile(profile);
  return out;
}

// Season milestones: "playoffs", "champion", "winning_season", "perfect".
export function recordSeasonEvent(profile, ev) {
  const out = { items: [], levelUps: [], unlocked: [], achievements: [], xp: 0 };
  if (ev === "playoffs") { unlockAch(profile, "playoffs", out); out.items.push({ label: "Made the playoffs", xp: 200 }); }
  if (ev === "winning_season") unlockAch(profile, "winning_season", out);
  if (ev === "perfect") unlockAch(profile, "perfect", out);
  if (ev === "champion") {
    profile.career.titles++;
    unlockAch(profile, "champion", out);
    out.items.push({ label: "Championship", xp: 800 });
    if (profile.career.titles >= 3) unlockAch(profile, "dynasty", out);
  }
  if (ev === "season_done") profile.career.seasons++;
  let total = 0;
  for (const it of out.items) total += it.xp;
  out.xp = total;
  grantXP(profile, total, out);
  saveProfile(profile);
  return out;
}

export function levelProgress(profile) {
  const need = xpForLevel(profile.level);
  return { level: profile.level, xp: profile.xp, need, pct: Math.min(1, profile.xp / need) };
}
