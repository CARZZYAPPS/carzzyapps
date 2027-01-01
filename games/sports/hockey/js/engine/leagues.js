// Custom leagues: the player's own version of the 16-club league, with teams they made or changed and the players on
// them. Used to start seasons and Be a Pro careers, and in quick games. A season keeps its own copy of everything, so
// changing a league later never touches a season already started from it.
// A league holds only what's different from the CHL: { key, name, teams: { BOS: { identity, salt, quality, letters, players } } },
// by the id of the club whose place each team has (its division and schedule spot).
//   identity: its own city, name, colors and logo · salt: other than 0, a whole new set of players
//   quality: how strong it is · letters: see lettersOf · players: { id: { first, last, num, hand, look } }
import { mulberry32, shuffle } from "../../../football/js/engine/util.js";
import { setLook } from "../../../football/js/engine/looks.js";
import { tidyName, validatePlayerName, isInappropriate } from "../../../football/js/engine/names.js";
import { TEAMS, makeTeam, assignNumbers, fullName, setLetter } from "./data.js";

export const MAX_LEAGUES = 5;
export const LEAGUE_NAME_MAX = 24;
// Inside the range the CHL's own clubs have, because quick games and seasons count for the shared leaderboard.
export const STRENGTHS = [{ id: -3, name: "Weak" }, { id: 0, name: "Average" }, { id: 2, name: "Strong" }, { id: 4, name: "Best" }];
export const slotDef = (id) => TEAMS.find((t) => t.id === id);
export const isChanged = (lg, id) => Object.keys(lg.teams[id] || {}).length > 0;
const newSalt = () => 1 + Math.floor(Math.random() * 9998);
const entry = (lg, id) => (lg.teams[id] ||= {});

// One of its teams, ready to play.
export function leagueTeam(lg, id) {
  const d = slotDef(id), e = lg.teams[id] || {};
  const T = makeTeam({ ...d, abbr: d.id, ...e.identity, id, quality: e.quality ?? d.quality }, e.salt || 0);
  if (e.identity) T.custom = true;
  const own = new Set();
  for (const p of T.roster) {
    const c = e.players?.[p.id];
    if (!c) continue;
    Object.assign(p, { first: c.first, last: c.last, num: c.num, hand: c.hand, custom: true });
    if (c.look) setLook(p, c.look);
    own.add(p);
  }
  // a number someone was given is his, even if the game would have given it to a teammate
  for (const p of T.roster) if (!own.has(p) && [...own].some((q) => q.num === p.num)) p.num = 0;
  assignNumbers(T.roster, mulberry32(e.salt || 1));
  if (e.letters) T.letters = e.letters;
  return T;
}
// Teams for the editor's check that no two share a name: in a custom league any team can use any abbreviation, a CHL club's too.
export const rivals = (teams) => teams.map((t) => ({ ...t, id: t.abbr }));
export const leagueTeams = (lg) => TEAMS.map((d) => leagueTeam(lg, d.id));

// ---------------------------------------------------------------- changing one
export function leagueNameProblem(name, others = []) {
  if (!name) return "Give your league a name.";
  if (name.length > LEAGUE_NAME_MAX) return `League names can be at most ${LEAGUE_NAME_MAX} characters.`;
  if (!/^[A-Za-z0-9][A-Za-z0-9 .'&-]*$/.test(name)) return "Use letters, numbers, spaces, hyphens, apostrophes and periods only.";
  if (isInappropriate(name)) return "That name isn't allowed. Please pick something else.";
  return others.some((l) => l.name.toLowerCase() === name.toLowerCase()) ? "You already have a league with that name." : "";
}
// A new identity for a team. fresh: a brand-new team, with new players too.
export function setLeagueIdentity(lg, id, ident, fresh = false) {
  if (fresh) lg.teams[id] = { quality: 0, salt: newSalt() };
  entry(lg, id).identity = { ...ident, logo: { ...ident.logo } };
}
export function newPlayers(lg, id) { const e = entry(lg, id); e.salt = newSalt(); delete e.players; delete e.letters; }
export function setStrength(lg, id, quality) { entry(lg, id).quality = quality; }
export function setLeagueLetter(lg, id, spot, pid) { const T = leagueTeam(lg, id); setLetter(T, spot, pid); entry(lg, id).letters = T.letters; }
export const resetLeagueTeam = (lg, id) => { delete lg.teams[id]; };

// A player's name, number and hand, checked: { error } or the tidied values. p: who he is now, if he's on the team already.
export function checkBasics(T, f, p = null) {
  const first = tidyName(f.first), last = tidyName(f.last), num = f.num, bad = validatePlayerName(first, last);
  if (bad) return { error: bad };
  if (!Number.isInteger(num) || num < 1 || num > 98) return { error: "Jersey numbers go from 1 to 98." };
  const had = T.roster.find((q) => q !== p && q.num === num);
  if (had) return { error: `${fullName(had)} already wears number ${num}.` };
  return { first, last, num, hand: f.hand === "R" ? "R" : "L" };
}
export function editLeaguePlayer(lg, id, pid, f) {
  const T = leagueTeam(lg, id), p = T.roster.find((x) => x.id === pid), ok = checkBasics(T, f, p);
  if (ok.error) return ok;
  const all = (entry(lg, id).players ||= {}), look = f.look || all[pid]?.look;
  all[pid] = { ...ok, ...(look ? { look } : {}) };
  return { player: { ...p, ...ok } };
}

// ---------------------------------------------------------------- a whole new league
const CITIES = ["Albany", "Anchorage", "Atlanta", "Austin", "Baltimore", "Boise", "Charlotte", "Cleveland", "Columbus", "Dallas", "Halifax", "Hartford", "Honolulu", "Houston", "Kansas City", "Las Vegas", "Memphis", "Milwaukee", "Nashville", "New Orleans", "Omaha", "Orlando", "Ottawa", "Phoenix", "Pittsburgh", "Portland", "Quebec", "Regina", "Sacramento", "Salt Lake", "San Diego", "Saskatoon", "St. Louis", "Tampa", "Tucson", "Winnipeg"];
// Nicknames the commentators have recorded, each with a badge that fits it.
const LOOKS = [
  ["Wolves", "direwolf", "#3d4249", "#e9d8b4", "#b5121b"], ["Grizzlies", "bear", "#4e3220", "#e9d8b4", "#f28c28"], ["Orcas", "orca", "#111111", "#2fb7c9", "#f2f2f2"], ["Bisons", "bison", "#7a1f2b", "#e9d8b4", "#d4af37"],
  ["Vipers", "snake", "#1f5f3a", "#6cc04a", "#fbd14b"], ["Scorpions", "scorpion", "#111111", "#e8641e", "#fbd14b"], ["Comets", "comet", "#4b2a7b", "#fbd14b", "#f2f2f2"], ["Thunder", "bolt", "#1d6fb8", "#fbd14b", "#111111"],
  ["Kings", "crown", "#1b2a4a", "#d4af37", "#f2f2f2"], ["Mariners", "anchor", "#00838f", "#f2f2f2", "#1b2a4a"], ["Outlaws", "outlaw", "#a9743c", "#111111", "#f2f2f2"], ["Bulls", "bull", "#b5121b", "#f2f2f2", "#111111"],
  ["Rams", "ram", "#1b2a4a", "#e9d8b4", "#e8641e"], ["Stars", "star", "#1f5f3a", "#f2f2f2", "#d4af37"], ["Inferno", "flame", "#b5121b", "#fbd14b", "#111111"], ["Hounds", "hound", "#8a9099", "#111111", "#b5121b"],
  ["Barracudas", "fish", "#2fb7c9", "#1b2a4a", "#f28c28"], ["Panthers", "paw", "#111111", "#7a4fd6", "#f2f2f2"], ["Whales", "tail", "#1d6fb8", "#f2f2f2", "#6cc04a"], ["Mountaineers", "mountain", "#2e8b57", "#f2f2f2", "#4e3220"],
];
// scratch: 16 brand-new teams instead of the CHL's clubs, to change from there.
export function newLeague(key, name, scratch = false) {
  const lg = { key, name, teams: {} };
  if (!scratch) return lg;
  const cities = shuffle(Math.random, [...CITIES]), looks = shuffle(Math.random, [...LOOKS]), used = new Set();
  TEAMS.forEach((d, i) => {
    const city = cities[i], [nick, emblem, primary, secondary, accent] = looks[i], L = city.toUpperCase().replace(/[^A-Z]/g, "");
    let abbr = L.slice(0, 3);
    for (let k = 3; used.has(abbr); k++) abbr = L.slice(0, 2) + L[k];
    used.add(abbr);
    lg.teams[d.id] = { salt: newSalt(), identity: { city, name: nick, abbr, primary, secondary, accent, logo: { shape: "none", emblem } } };
  });
  return lg;
}
