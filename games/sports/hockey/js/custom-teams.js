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
import { TEAMS, POSITIONS, makeTeam, overall } from "./engine/data.js";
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
  return { roster, lineup };
}
export function buildCustomTeam(choice, id = "CUS") {
  const { city, name, abbr, primary, secondary, accent, logo } = choice.identity, look = { id, city, name, abbr, primary, secondary, accent, logo: { ...logo }, custom: true };
  const T = makeTeam({ ...look, quality: 0 }, hashString(`${abbr} ${city} ${name}`) % 9973);
  if (choice.season) Object.assign(T, seasonRoster(choice.season, "s"));
  if (uploadedLogoOf(T)) loadLogoImage(uploadedLogoOf(T));
  return T;
}
// A club for a quick game. With a season saved, it plays with the players it has there.
export function clubTeam(id, league) {
  const T = makeTeam(clubDef(id)), S = league?.teams.find((t) => t.id === id);
  return S ? Object.assign(T, seasonRoster(S, "q")) : T;
}

// What a pick is called, to tell two apart: { abbr, name }.
export function lookOfPick(pick) {
  if (typeof pick === "string") { const d = clubDef(pick); return d ? { abbr: d.id, name: d.name } : null; }
  return checkIdentity(pick);
}
// An online pick as a team (null if it isn't usable). star: that player's onlineStar(), if any.
export function teamFromPick(pick, id, star = null) {
  let T = null;
  if (typeof pick === "string") { const d = clubDef(pick); T = d && makeTeam(d); } else { const ident = checkIdentity(pick); T = ident && buildCustomTeam({ identity: ident }, id); }
  return T && wearStar(T, star);
}

// ---- your Be a Pro player online: he takes the best spot at his position, with that spot's ratings, so games stay fair
export const onlineStar = (p) => (p ? { pos: p.pos, first: p.first, last: p.last, num: p.num, hand: p.hand, look: lookOf(p) } : null);
function wearStar(T, e) {
  if (!e || typeof e !== "object" || !POSITIONS.includes(e.pos) || typeof e.first !== "string" || typeof e.last !== "string" || validatePlayerName(e.first, e.last)) return T;
  const spot = T.roster.filter((p) => p.pos === e.pos).sort((a, b) => overall(b) - overall(a))[0];
  Object.assign(spot, { first: e.first, last: e.last, hand: e.hand === "R" ? "R" : "L" });
  if (Number.isInteger(e.num) && e.num >= 0 && e.num <= 99) { const had = T.roster.find((p) => p !== spot && p.num === e.num); if (had) had.num = spot.num; spot.num = e.num; }
  if (e.look && typeof e.look === "object") setLook(spot, e.look);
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
