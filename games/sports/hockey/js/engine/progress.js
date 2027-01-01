// Coach profile: XP and levels, unlocks, achievements, career records, settings and saves.
// Storage is injected: the game saves to Firestore (football's cloud.js, set up for hockey in main.js); tests use an in-memory store.
import { refreshClubs } from "./data.js";

const PROFILE_KEY = "carzzyHockey.profile.v1";
const SEASON_KEY = "carzzyHockey.season.v1";
const LIVE_KEY = "carzzyHockey.live.v1"; // a season game in progress (see main.js)
const PRO_SEASON_KEY = "carzzyHockey.proSeason.v1";
const PRO_LIVE_KEY = "carzzyHockey.proLive.v1";
const LEAGUES_KEY = "carzzyHockey.leagues.v1"; // custom leagues (leagues.js)
const seasonKey = (pro) => (pro ? PRO_SEASON_KEY : SEASON_KEY);
const liveKey = (pro) => (pro ? PRO_LIVE_KEY : LIVE_KEY);

export const CLOUD = {
  collection: "hockeySaves", game: "Hockey", liveKeys: [LIVE_KEY, PRO_LIVE_KEY],
  fields: { [PROFILE_KEY]: "profile", [SEASON_KEY]: "season", [LIVE_KEY]: "live", [PRO_SEASON_KEY]: "proSeason", [PRO_LIVE_KEY]: "proLive", [LEAGUES_KEY]: "leagues" },
};

const mem = new Map();
let store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
export function setStorage(s) { store = s; }

// icon: an SVG icon name from football's ui/icons.js
export const ACHIEVEMENTS = [
  { id: "first_win", name: "First Victory", desc: "Win your first game.", xp: 100, icon: "puck" },
  { id: "shutout", name: "Brick Wall", desc: "Win without allowing a goal.", xp: 250, icon: "shield" },
  { id: "blowout", name: "Statement Game", desc: "Win by 5 or more goals.", xp: 150, icon: "bolt" },
  { id: "comeback", name: "Never Say Die", desc: "Win after trailing by 2 or more.", xp: 250, icon: "flame" },
  { id: "ot_win", name: "Sudden Death", desc: "Score the winner in overtime.", xp: 200, icon: "clock" },
  { id: "so_win", name: "Ice in Your Veins", desc: "Win a shootout.", xp: 150, icon: "target" },
  { id: "hat_trick", name: "Hat Trick", desc: "Score three goals with one player in a game.", xp: 250, icon: "crown" },
  { id: "one_timer", name: "One and Done", desc: "Score with a one-timer.", xp: 120, icon: "bolt" },
  { id: "short", name: "Shorthanded", desc: "Score while killing a penalty.", xp: 200, icon: "user" },
  { id: "pp3", name: "Power Outage", desc: "Score 2 power-play goals in a game.", xp: 200, icon: "bolt" },
  { id: "long_goal", name: "From Way Out", desc: "Score from 18 or more yards.", xp: 150, icon: "right" },
  { id: "buzzer", name: "Buzzer Beater", desc: "Score in the last 10 seconds of a period.", xp: 200, icon: "clock" },
  { id: "hitter", name: "Lay the Body", desc: "Land 20 checks in a game.", xp: 150, icon: "shield" },
  { id: "passer", name: "Tic-Tac-Toe", desc: "Complete 60 passes in a game.", xp: 120, icon: "flip" },
  { id: "shots40", name: "Pepper the Goalie", desc: "Take 35 shots on goal in a game.", xp: 150, icon: "puck" },
  { id: "star_win", name: "All-Star Caliber", desc: "Win a game on All-Star difficulty.", xp: 200, icon: "medal" },
  { id: "legend_win", name: "Legendary", desc: "Win a game on Legend difficulty.", xp: 400, icon: "crown" },
  { id: "online_win", name: "Net Presence", desc: "Win an online game.", xp: 200, icon: "globe" },
  { id: "playoffs", name: "Postseason Bound", desc: "Make the CHL playoffs.", xp: 250, icon: "ticket" },
  { id: "champion", name: "Raise the Cup", desc: "Win the Carzzy Cup.", xp: 600, icon: "trophy" },
  { id: "sweep", name: "Get the Brooms", desc: "Sweep a playoff series.", xp: 200, icon: "check" },
  { id: "winning_season", name: "Winning Culture", desc: "Finish a regular season with a winning record.", xp: 200, icon: "chart" },
  { id: "dynasty", name: "Dynasty", desc: "Win 3 Carzzy Cups.", xp: 1000, icon: "castle" },
  { id: "pro_100", name: "Household Name", desc: "Reach 50 career points in Be a Pro.", xp: 400, icon: "star" },
  { id: "veteran", name: "Veteran Coach", desc: "Coach 25 games.", xp: 300, icon: "user" },
];

export const UNLOCKS = [
  { level: 2, id: "ice_frost", kind: "ice", name: "Frostbite ice" },
  { level: 3, id: "trail_comet", kind: "fx", name: "Comet puck trail" },
  { level: 4, id: "legend", kind: "difficulty", name: "Legend difficulty" },
  { level: 5, id: "ice_outdoor", kind: "ice", name: "Outdoor pond rink" },
  { level: 6, id: "horn_deep", kind: "horn", name: "Ship's goal horn" },
  { level: 7, id: "trail_fire", kind: "fx", name: "Fire puck trail" },
  { level: 8, id: "ice_vintage", kind: "ice", name: "Vintage rink" },
  { level: 10, id: "ice_neon", kind: "ice", name: "Neon Night ice" },
  { level: 12, id: "puck_gold", kind: "fx", name: "Golden puck" },
];
export const ICE_STYLES = [
  { id: "classic", name: "Classic", unlock: null }, { id: "frost", name: "Frostbite", unlock: "ice_frost" }, { id: "outdoor", name: "Outdoor Pond", unlock: "ice_outdoor" },
  { id: "vintage", name: "Vintage", unlock: "ice_vintage" }, { id: "neon", name: "Neon Night", unlock: "ice_neon" },
];
export const PUCK_FX = [
  { id: "none", name: "Standard", unlock: null }, { id: "comet", name: "Comet trail", unlock: "trail_comet" }, { id: "fire", name: "Fire trail", unlock: "trail_fire" }, { id: "gold", name: "Golden puck", unlock: "puck_gold" },
];
export const HORNS = [{ id: "arena", name: "Arena", unlock: null }, { id: "triple", name: "Three blasts", unlock: null }, { id: "deep", name: "Ship's horn", unlock: "horn_deep" }];

export const DEFAULT_SETTINGS = {
  volume: 0.7, music: 0.4, camera: "behind", periodMin: 3, difficulty: 1, iceStyle: "classic", puckFx: "none", horn: "arena",
  commentary: "voice", commentaryVol: 1, // the commentators: "voice" (spoken, with captions), "text" (captions only) or "off"
  mouseSteer: true, shadows: true, quality: "high", hints: true, minimap: true, replays: true, opening: true, shootoutGoalie: true, playGoalie: false,
  penalties: true, offside: true, icing: true, autoChange: true, shake: true,
  celebration: "random", // after your goals: an id in CELLIES, or "random"
};

export function xpForLevel(level) { return 250 + (level - 1) * 150; }

export function defaultProfile() {
  return {
    v: 1, autoLines: true, level: 1, xp: 0, totalXp: 0, achievements: {}, settings: { ...DEFAULT_SETTINGS },
    career: { games: 0, wins: 0, losses: 0, otl: 0, gf: 0, ga: 0, titles: 0, seasons: 0, shots: 0, saves: 0, hits: 0, hats: 0, shutouts: 0, onlineWins: 0, onlineGames: 0 },
    records: { mostGoals: null, biggestWin: null, mostShots: null, mostSaves: null, hardestGoal: null, playerPoints: null },
    recent: [], tutorial: {}, customTeams: [],
  };
}
export function loadProfile() {
  const d = defaultProfile();
  try {
    const raw = store.getItem(PROFILE_KEY);
    if (!raw) return d;
    const p = JSON.parse(raw);
    if (!p.autoLines) delete p.settings?.autoChange;      // everyone starts with automatic line changes, once
    return { ...d, ...p, autoLines: true, settings: { ...d.settings, ...p.settings }, career: { ...d.career, ...p.career }, records: { ...d.records, ...p.records } };
  } catch { return d; }
}
export function saveProfile(p) { try { store.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* quota */ } }
export function resetProfile() { for (const k of Object.keys(CLOUD.fields)) store.removeItem(k); return defaultProfile(); }

// pro: the Be a Pro career instead of the franchise
const read = (k) => { try { const raw = store.getItem(k); return raw ? JSON.parse(raw) : null; } catch { return null; } };
export const loadSeason = (pro = false) => refreshClubs(read(seasonKey(pro)));
export function saveSeason(L) { try { store.setItem(seasonKey(!!L.pro), JSON.stringify(L)); return true; } catch { return false; } }
export const loadLeagues = () => read(LEAGUES_KEY) || [];
export function saveLeagues(list) { try { store.setItem(LEAGUES_KEY, JSON.stringify(list)); return true; } catch { return false; } }
// Everything saved, as text, to look for a logo in (see dropLogos in main.js).
export const savedText = () => [PROFILE_KEY, SEASON_KEY, PRO_SEASON_KEY, LEAGUES_KEY].map((k) => store.getItem(k) || "").join("\n");
// The season game being played right now, so leaving the page mid-game can't undo it.
export const loadLiveGame = (pro = false) => read(liveKey(pro));
export function saveLiveGame(v, pro = false) { try { store.setItem(liveKey(pro), JSON.stringify(v)); } catch { /* */ } }
export function clearLiveGame(pro = false) { store.removeItem(liveKey(pro)); }
export function deleteSeason(pro = false) { store.removeItem(seasonKey(pro)); store.removeItem(liveKey(pro)); }

export function isUnlocked(profile, id) {
  const u = id && UNLOCKS.find((x) => x.id === id);
  return !u || profile.level >= u.level;
}
export function levelProgress(profile) {
  const need = xpForLevel(profile.level);
  return { level: profile.level, xp: profile.xp, need, pct: Math.min(1, profile.xp / need) };
}

const blank = () => ({ items: [], levelUps: [], unlocked: [], achievements: [], xp: 0 });
function grantXP(profile, amount, out) {
  profile.xp += amount; profile.totalXp += amount;
  while (profile.xp >= xpForLevel(profile.level)) {
    profile.xp -= xpForLevel(profile.level);
    profile.level++;
    out.levelUps.push(profile.level);
    for (const u of UNLOCKS) if (u.level === profile.level) out.unlocked.push(u);
  }
}
function unlock(profile, id, out) {
  if (profile.achievements[id]) return;
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  profile.achievements[id] = Date.now();
  out.achievements.push(a);
  out.items.push({ label: `Achievement: ${a.name}`, xp: a.xp });
}

const DIFF_MULT = [0.75, 1, 1.3, 1.65];

// Totals up a finished Match for the side `u` and updates the profile.
// ctx: { mode: "quick"|"season"|"pro"|"online", playoff, goals: extra XP lines }
export function recordGame(profile, M, u, ctx = {}) {
  const out = blank(), o = 1 - u, us = M.score[u], them = M.score[o], won = us > them, C = profile.career, T = M.tstats[u];
  const extra = M.isOT || M.so;
  const saves = Math.max(0, M.tstats[o].shots - (them - (M.viaSO && !won ? 1 : 0)));
  C.games++; C.gf += us; C.ga += them; C.shots += T.shots; C.saves += saves; C.hits += T.hits;
  if (won) C.wins++; else if (extra) C.otl++; else C.losses++;
  const online = ctx.mode === "online";
  if (online) { C.onlineGames++; if (won) C.onlineWins++; }
  const add = (label, xp) => { if (xp > 0) out.items.push({ label, xp }); };
  add("Game played", 60);
  if (won) add(ctx.playoff ? "Playoff victory" : "Victory", ctx.playoff ? 220 : 150); else if (extra) add("Overtime loss", 50);
  add(`Goals scored (${us})`, us * 15);
  add(`Saves (${saves})`, saves * 2);
  add(`Hits (${T.hits})`, T.hits * 2);
  for (const g of ctx.goals || []) add(g.label, g.xp);
  const mine = M.teams[u].roster.map((p) => ({ p, s: M.stats[p.id] })).filter((x) => x.s);
  const hat = mine.find((x) => x.s.g >= 3), goals = M.goals.filter((g) => g.side === u);
  if (hat) { C.hats++; unlock(profile, "hat_trick", out); }
  if (won) {
    unlock(profile, "first_win", out);
    if (them === 0) { C.shutouts++; unlock(profile, "shutout", out); }
    if (us - them >= 5) unlock(profile, "blowout", out);
    if (M.viaSO) unlock(profile, "so_win", out); else if (M.isOT) unlock(profile, "ot_win", out);
    let a = 0, b = 0, worst = 0;
    for (const g of M.goals) { if (g.side === u) a++; else b++; worst = Math.max(worst, b - a); }
    if (worst >= 2) unlock(profile, "comeback", out);
    if (!online && M.cfg.difficulty >= 2) unlock(profile, "star_win", out);
    if (!online && M.cfg.difficulty >= 3) unlock(profile, "legend_win", out);
    if (online) unlock(profile, "online_win", out);
  }
  if (goals.some((g) => g.oneTimer)) unlock(profile, "one_timer", out);
  if (goals.some((g) => g.sh)) unlock(profile, "short", out);
  if (goals.filter((g) => g.pp).length >= 2) unlock(profile, "pp3", out);
  if (goals.some((g) => g.d >= 18 && !g.en)) unlock(profile, "long_goal", out);
  if (goals.some((g) => g.clock <= 10)) unlock(profile, "buzzer", out);
  if (T.hits >= 20) unlock(profile, "hitter", out);
  if (T.passOk >= 60) unlock(profile, "passer", out);
  if (T.shots >= 35) unlock(profile, "shots40", out);
  if (C.games >= 25) unlock(profile, "veteran", out);
  const R = profile.records, when = new Date().toISOString().slice(0, 10), vs = M.teams[o].abbr;
  const rec = (k, v, more) => { if (v > 0 && (!R[k] || v > R[k].v)) R[k] = { v, vs, when, ...more }; };
  rec("mostGoals", us); rec("mostShots", T.shots); rec("mostSaves", saves);
  if (won) rec("biggestWin", us - them, { score: `${us}-${them}` });
  rec("hardestGoal", Math.max(0, ...goals.map((g) => g.mph || 0)));
  for (const x of mine) rec("playerPoints", x.s.g + x.s.a, { who: `${x.p.first[0]}. ${x.p.last}` });
  const total = out.items.reduce((s, i) => s + i.xp, 0), mult = online ? 1.2 : DIFF_MULT[M.cfg.difficulty] ?? 1;
  out.xp = Math.round(total * mult);
  if (mult !== 1) out.items.push({ label: online ? "Online bonus (1.2x)" : `Difficulty bonus (${mult}x)`, xp: out.xp - total });
  grantXP(profile, out.xp, out);
  profile.recent.unshift({ when, us, them, vs, mode: ctx.mode || "quick", res: won ? "W" : extra ? "OTL" : "L" });
  profile.recent.length = Math.min(12, profile.recent.length);
  saveProfile(profile);
  return out;
}

// Season milestones: "playoffs", "champion", "sweep", "winning_season", "pro_100", "season_done".
export function recordSeasonEvent(profile, ev) {
  const out = blank();
  if (ev === "season_done") profile.career.seasons++;
  else if (ev === "champion") {
    profile.career.titles++;
    unlock(profile, "champion", out);
    out.items.push({ label: "Carzzy Cup", xp: 800 });
    if (profile.career.titles >= 3) unlock(profile, "dynasty", out);
  } else unlock(profile, ev, out);
  out.xp = out.items.reduce((s, i) => s + i.xp, 0);
  grantXP(profile, out.xp, out);
  saveProfile(profile);
  return out;
}
