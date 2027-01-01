// Teams for quick games and online: the league's clubs, and the player's own custom teams (made with football's
// team editor, saved in profile.customTeams, or their customized season club).
// The team pickers use keys: a club's id ("BOS") or "custom:<key>". Online, a pick is a club's id or a custom team's
// look. Custom teams get an average roster, so games are fair.
import { hashString } from "../../football/js/engine/util.js";
import { lookOf, setLook } from "../../football/js/engine/looks.js";
import { validatePlayerName } from "../../football/js/engine/names.js";
import { loadLogoImage } from "../../football/js/render/logos.js";
import { uploadedLogoOf } from "../../football/js/logo-upload.js";
import { CUSTOM_PREFIX, identityOf, checkIdentity } from "../../football/js/team-identity.js";
import { TEAMS, POSITIONS, makeTeam, overall, lettersOf, letterOf } from "./engine/data.js";
export { MAX_SAVED_TEAMS, CUSTOM_PREFIX, newSavedKey, onlineIdentity, checkIdentity, teamsClash } from "../../football/js/team-identity.js";

const copy = (v) => JSON.parse(JSON.stringify(v));
const clubDef = (id) => TEAMS.find((t) => t.id === id);

// The player's custom teams: [{ key, source, identity, saved?, season? }]
export function customChoices(profile, league) {
  const list = [], T = league?.teams.find((t) => t.id === league.userTeam);
  if (T?.custom) list.push({ key: CUSTOM_PREFIX + "season", source: "Your season team", identity: identityOf(T), season: T });
  for (const c of profile.customTeams || []) if (c?.key && c.identity) list.push({ key: CUSTOM_PREFIX + c.key, saved: c.key, source: "Custom team", identity: c.identity });
  return list;
}

// Players from a season, for a one-off game: fresh ids, and healthy.
function seasonRoster(S, tag) {
  const roster = copy(S.roster).map((p) => ({ ...p, id: tag + p.id, inj: 0 }));
  const lineup = S.lineup && Object.fromEntries(Object.entries(S.lineup).map(([k, ids]) => [k, ids.map((x) => tag + x)]));
  const l = lettersOf(S), letters = { C: tag + l.C, A: l.A.map((x) => tag + x) };
  return { roster, lineup, letters };
}
export function buildCustomTeam(choice, id = "CUS") {
  const { city, name, abbr, primary, secondary, accent, logo } = choice.identity, look = { id, city, name, abbr, primary, secondary, accent, logo: { ...logo }, custom: true };
  const T = makeTeam({ ...look, quality: 0 }, hashString(`${abbr} ${city} ${name}`) % 9973);
  if (choice.season) Object.assign(T, seasonRoster(choice.season, "s"));
  if (uploadedLogoOf(T)) loadLogoImage(uploadedLogoOf(T));
  return T;
}
// A club for a quick game. With a season saved, it plays with the players it has there (not if a custom league has another team in its place).
export function clubTeam(id, league) {
  const T = makeTeam(clubDef(id)), S = league?.teams.find((t) => t.id === id);
  return S && !(league.league && S.custom) ? Object.assign(T, seasonRoster(S, "q")) : T;
}

// What a pick is called, to tell two apart: { abbr, name }.
export function lookOfPick(pick) {
  if (typeof pick === "string") { const d = clubDef(pick); return d ? { abbr: d.id, name: d.name } : null; }
  return checkIdentity(pick);
}
// An online pick as a team (null if it isn't usable). looks: that player's onlineLooks(), if any.
export function teamFromPick(pick, id, looks = null) {
  let T = null;
  if (typeof pick === "string") { const d = clubDef(pick); T = d && makeTeam(d); } else { const ident = checkIdentity(pick); T = ident && buildCustomTeam({ identity: ident }, id); }
  return T && wearLooks(T, looks);
}

// ---- your own players online
// Online teams have standard rosters, so games are fair. The players you made or changed in your season, and your Be a
// Pro player, still come along: name, number and look, on a standard player's ratings.
const MAX_LOOKS = 27;
const packPlayer = (p, more) => ({ pos: p.pos, first: p.first, last: p.last, num: p.num, hand: p.hand, look: lookOf(p), ...more });
// What to send with a pick: [{ pos, rank (at his position), first, last, num, hand, look }], or null. pro: he goes to whichever team you pick.
export function onlineLooks(key, league, pro = null) {
  const T = league?.teams.find((t) => t.id === (key === CUSTOM_PREFIX + "season" ? league.userTeam : key)), list = pro ? [packPlayer(pro, { pro: true })] : [];
  for (const p of T?.roster || []) if ((p.look || p.custom) && list.length < MAX_LOOKS) list.push(packPlayer(p, { rank: T.roster.filter((x) => x.pos === p.pos && x !== p && overall(x) > overall(p)).length, letter: letterOf(T, p) }));
  return list.length ? list : null;
}
// Puts them on a standard roster. The list can come from the other player, so everything in it is checked.
function wearLooks(T, looks) {
  if (!Array.isArray(looks)) return T;
  const list = looks.slice(0, MAX_LOOKS).filter((e) => e && typeof e === "object" && POSITIONS.includes(e.pos) && typeof e.first === "string" && typeof e.last === "string" && !validatePlayerName(e.first, e.last));
  const used = new Set(), open = {}, letters = { C: null, A: [] };
  for (const pos of POSITIONS) open[pos] = T.roster.filter((p) => p.pos === pos).sort((a, b) => overall(b) - overall(a));
  // your pro gets the best spot; everyone else about where he is on his own team
  const star = list.findIndex((e) => e.pro === true);
  if (star > 0) list.unshift(...list.splice(star, 1));
  list.forEach((e, i) => {
    const rank = i === 0 && star >= 0 ? 0 : Math.max(0, Math.floor(Number(e.rank)) || 0), free = open[e.pos].filter((p) => !used.has(p));
    const p = open[e.pos].slice(rank).find((x) => !used.has(x)) || free.at(-1);
    if (!p) return;
    used.add(p);
    Object.assign(p, { first: e.first, last: e.last, hand: e.hand === "R" ? "R" : "L" });
    if (Number.isInteger(e.num) && e.num >= 1 && e.num <= 98) {
      const had = T.roster.find((x) => x !== p && x.num === e.num);
      if (!had || !used.has(had)) { if (had) had.num = p.num; p.num = e.num; }
    }
    if (e.look && typeof e.look === "object") setLook(p, e.look);
    if (e.letter === "C") letters.C = p.id; else if (e.letter === "A") letters.A.push(p.id);
  });
  T.letters = letters;
  return T;
}

// A team the host sent. Its club, or custom look, and its players' names are checked here too.
export function cleanOnlineTeam(raw, fallback) {
  const T = copy(raw);
  T.roster = T.roster.slice(0, 40).map((p) => (validatePlayerName(String(p.first ?? ""), String(p.last ?? "")) ? { ...p, first: "Player", last: String(p.pos) } : p));
  const d = clubDef(T.id);
  const ident = d ? identityOf({ ...d, abbr: d.id }) : checkIdentity(T);
  if (ident) { if (uploadedLogoOf(ident)) loadLogoImage(uploadedLogoOf(ident)); return { ...T, ...ident }; }
  return { ...T, city: fallback === "HOM" ? "Home" : "Away", name: "Team", abbr: fallback, primary: "#1d3557", secondary: "#f1faee", accent: "#e63946", logo: { shape: "shield", emblem: "letters" } };
}
