// Custom teams outside a season: in quick games and online.
//
// A player's custom teams are the ones saved in their profile
// (profile.customTeams, made on the Quick Game screen) and their season team
// if they've customized it (a custom franchise or a renamed club).
//
// The team pickers use keys: a built-in club's id ("LV"), or "custom:<key>".
// Online, a pick is a built-in club's id, or a custom team's look (no roster).
// Custom teams play online with an average roster, so they're a fair match,
// and with their uploaded logo picture (checked by the Worker when it was uploaded).
import { TEAMS, makeTeam } from "./engine/data.js";
import { customTeamDef } from "./engine/season.js";
import { validateTeamIdentity } from "./engine/names.js";
import { logoOf, loadLogoImage, isUploadedLogoUrl } from "./render/logos.js";
import { uploadedLogoOf } from "./logo-upload.js";

export const MAX_SAVED_TEAMS = 8;
// Roster quality of a custom team outside a season (0 = average club).
const CUSTOM_QUALITY = 0;
export const CUSTOM_PREFIX = "custom:";
export const isCustomKey = (k) => typeof k === "string" && k.startsWith(CUSTOM_PREFIX);

const hash = (s) => { let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 9973; };

export const identityOf = (T) => ({ city: T.city, name: T.name, abbr: T.abbr || T.id, primary: T.primary, secondary: T.secondary, accent: T.accent, logo: { ...logoOf(T) } });

// The player's custom teams: [{ key, source, identity, season? }]
export function customChoices(profile, league) {
  const list = [];
  const T = league?.teams?.find((t) => t.id === league.userTeam);
  if (T?.custom) list.push({ key: CUSTOM_PREFIX + "season", source: "Your season team", identity: identityOf(T), season: T });
  for (const c of profile.customTeams || []) if (c?.key && c.identity) list.push({ key: CUSTOM_PREFIX + c.key, saved: c.key, source: "Custom team", identity: c.identity });
  return list;
}

export const newSavedKey = () => Math.random().toString(36).slice(2, 10);

// A team ready to play. With seasonRoster, a season team keeps its own players.
export function buildCustomTeam(choice, id = "CUS", { seasonRoster = true } = {}) {
  const ident = choice.identity;
  let T;
  if (seasonRoster && choice.season) {
    T = JSON.parse(JSON.stringify(choice.season));
    // fresh ids, so they can't match players made this session; healthy for a one-off game
    for (const p of T.roster) { p.id = "s" + p.id; p.inj = 0; }
  } else {
    T = makeTeam({ ...customTeamDef(ident, "East"), quality: CUSTOM_QUALITY }, hash(`${ident.abbr} ${ident.city} ${ident.name}`));
  }
  Object.assign(T, { id, city: ident.city, name: ident.name, abbr: ident.abbr, primary: ident.primary, secondary: ident.secondary, accent: ident.accent, logo: { ...ident.logo }, custom: true });
  const url = uploadedLogoOf(T);
  if (url) loadLogoImage(url);
  return T;
}

// The look sent to an online opponent. An uploaded picture is a Cloudinary URL;
// anything else in its place falls back to the team's letters.
export function onlineIdentity(ident) {
  const l = ident.logo || {};
  const logo = l.emblem !== "upload" ? { shape: l.shape, emblem: l.emblem }
    : isUploadedLogoUrl(l.url) ? { shape: l.shape, emblem: "upload", url: l.url }
    : { shape: l.shape === "none" ? "shield" : l.shape || "shield", emblem: "letters" };
  return { city: ident.city, name: ident.name, abbr: ident.abbr, primary: ident.primary, secondary: ident.secondary, accent: ident.accent, logo };
}

// A custom team look from the other player, checked like one made here; null if it isn't usable.
export function checkIdentity(raw) {
  if (!raw || typeof raw !== "object") return null;
  const str = (v) => (typeof v === "string" ? v : "");
  const ident = onlineIdentity({
    city: str(raw.city), name: str(raw.name), abbr: str(raw.abbr), primary: str(raw.primary), secondary: str(raw.secondary), accent: str(raw.accent),
    logo: raw.logo && typeof raw.logo === "object" ? { shape: str(raw.logo.shape), emblem: str(raw.logo.emblem), url: str(raw.logo.url) } : null,
  });
  if (!ident.logo.shape || !ident.logo.emblem) return null;
  return validateTeamIdentity(ident, []) ? null : ident;
}

// What a team is called, to tell two apart: { abbr, name }.
export function lookOfPick(pick) {
  if (typeof pick === "string") { const d = TEAMS.find((t) => t.id === pick); return d ? { abbr: d.id, name: d.name } : null; }
  return checkIdentity(pick);
}

// Two teams can't play each other if they're the same club or share an abbreviation or nickname.
export function teamsClash(a, b) {
  if (!a || !b) return false;
  return a.abbr === b.abbr || a.name.toLowerCase() === b.name.toLowerCase();
}

// A league club for a quick game. With a season saved, the club plays with
// the players it has in that season (trades, signings, the draft); otherwise
// with its default roster.
export function clubTeam(id, league) {
  const def = TEAMS.find((t) => t.id === id);
  if (!def) return null;
  const T = makeTeam(def);
  const S = league?.teams?.find((t) => t.id === id);
  if (S?.roster?.length) {
    // fresh ids, so they can't match players made this session; healthy for a one-off game
    T.roster = JSON.parse(JSON.stringify(S.roster)).map((p) => ({ ...p, id: "q" + p.id, inj: 0 }));
    delete T.starters;
    if (S.starters) T.starters = Object.fromEntries(Object.entries(S.starters).map(([pos, ids]) => [pos, ids.map((x) => (x ? "q" + x : null))]));
  }
  return T;
}

// An online pick turned into a team for the game (null if it isn't usable).
export function teamFromPick(pick, id) {
  if (typeof pick === "string") { const d = TEAMS.find((t) => t.id === pick); return d ? makeTeam(d) : null; }
  const ident = checkIdentity(pick);
  return ident ? buildCustomTeam({ identity: ident }, id) : null;
}

// A team the host sent: built-in clubs as they are; a custom team's look is checked here too.
export function cleanOnlineTeam(T, fallbackAbbr) {
  if (!T || typeof T !== "object") return T;
  const d = TEAMS.find((x) => x.id === T.id);
  if (d && T.city === d.city && T.name === d.name && T.abbr === d.id && !T.logo) return T;
  const ident = checkIdentity(T);
  if (ident) {
    const url = uploadedLogoOf(ident);
    if (url) loadLogoImage(url);
    return { ...T, ...ident };
  }
  return { ...T, city: fallbackAbbr === "HOM" ? "Home" : "Away", name: "Team", abbr: fallbackAbbr, logo: { shape: "shield", emblem: "letters" } };
}
