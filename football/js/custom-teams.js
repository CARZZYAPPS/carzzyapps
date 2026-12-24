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
import { TEAMS, makeTeam, overall, depthChart, STARTERS, SIDE_OF, POSITIONS, FIRST_NAMES, LAST_NAMES } from "./engine/data.js";
import { lookOf, setLook } from "./engine/looks.js";
import { customTeamDef } from "./engine/season.js";
import { validateTeamIdentity, validatePlayerName } from "./engine/names.js";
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
// looks: that player's onlineLooks(), if they have any.
export function teamFromPick(pick, id, looks = null) {
  if (typeof pick === "string") { const d = TEAMS.find((t) => t.id === pick); return d ? wearLooks(makeTeam(d), looks) : null; }
  const ident = checkIdentity(pick);
  return ident ? wearLooks(buildCustomTeam({ identity: ident }, id), looks) : null;
}

// ---- customized players online
// Online teams have standard rosters, so games are fair. The players whose looks were customized
// in a season still come along: name, number and look, on a standard player's ratings.
const MAX_LOOKS = 53;

// What to send for a pick: [{ pos, rank (at his position), first, last, num, real, look }], or null.
// pro: your Be a Pro player, who comes along to whichever team you pick.
export function onlineLooks(key, league, pro = null) {
  const T = league?.teams?.find((t) => t.id === (key === CUSTOM_PREFIX + "season" ? league.userTeam : key));
  const star = pro ? [{ pro: true, pos: pro.pos, first: pro.first, last: pro.last, num: pro.num, look: lookOf(pro) }] : [];
  const others = (T?.roster || []).filter((p) => p.look && !(pro && p.first === pro.first && p.last === pro.last));
  const list = star.concat(others.slice(0, MAX_LOOKS - star.length).map((p) => ({
    pos: p.pos, rank: T.roster.filter((x) => x.pos === p.pos && x !== p && overall(x) > overall(p)).length,
    first: p.first, last: p.last, num: p.num, ...(p.real ? { real: true } : {}), look: lookOf(p),
  })));
  return list.length ? list : null;
}

// Puts a Be a Pro player in the lineup. Only who the players are moves around: every roster spot
// keeps its ratings, so the team plays the same.
function wearStar(T, e) {
  const mine = T.roster.find((x) => x.real && x.first === e.first && x.last === e.last && x.pos === e.pos); // he's one of this team's own
  const first = depthChart(T)[e.pos].slice(0, STARTERS[e.pos]).filter((x) => x.pos === e.pos);
  if (mine && first.includes(mine)) { setLook(mine, e.look); return mine; }
  // the best starting spot of a made-up player; a real one only gives his up if there is no other
  let spot = first.find((x) => !x.real) || first.filter((x) => !x.alt?.length).at(-1) || first.at(-1) || T.roster.find((x) => x.pos === e.pos);
  const bench = mine || (spot.real ? T.roster.filter((x) => x.pos === e.pos && !x.real && x !== spot).sort((a, b) => overall(b) - overall(a))[0] : null);
  if (spot.real && !bench) {
    // everyone at his position is real: he comes in as an extra player just as good as the starter he replaces, who stays on the team
    const extra = { ...spot, id: spot.id + "_pro", r: { ...spot.r } };
    delete extra.alt;
    T.roster.splice(T.roster.indexOf(spot), 0, extra);
    if (T.starters?.[e.pos]) T.starters = { ...T.starters, [e.pos]: T.starters[e.pos].map((id) => (id === spot.id ? extra.id : id)) };
    // he can still play the other side of the ball, but doesn't take another spot on this one
    if (spot.alt) spot.alt = spot.alt.filter((x) => SIDE_OF[x] !== SIDE_OF[e.pos]);
    spot = extra;
  }
  if (bench) {
    const { first: f, last, num, real, captain } = spot, { skin, ...look } = lookOf(spot);
    Object.assign(bench, { first: f, last, num, real, captain, skin, look });
    if (!real) delete bench.real;
    if (!captain) delete bench.captain;
  }
  if (mine) spot.real = true; else delete spot.real;
  delete spot.captain;
  spot.first = e.first; spot.last = e.last;
  if (Number.isInteger(e.num) && e.num >= 0 && e.num <= 99) {
    const had = T.roster.find((x) => x !== spot && x.num === e.num), old = spot.num;
    spot.num = e.num;
    if (had) had.num = [...Array(100).keys()].map((n) => (old + n) % 100).find((n) => !T.roster.some((x) => x.num === n));
  }
  setLook(spot, e.look);
  return spot;
}

// Puts customized players on a standard roster. The list can come from the other player, so everything in it is checked.
function wearLooks(T, looks) {
  if (!Array.isArray(looks)) return T;
  const list = looks.slice(0, MAX_LOOKS).filter((e) => e && typeof e === "object" && POSITIONS.includes(e.pos) && e.look && typeof e.look === "object"
    && typeof e.first === "string" && typeof e.last === "string" && !validatePlayerName(e.first, e.last));
  const used = new Set();
  const later = [];
  const star = list.findIndex((e) => e.pro === true);
  if (star >= 0) used.add(wearStar(T, list.splice(star, 1)[0]));
  // real players are on the standard roster too: just their look
  for (const e of list) {
    const p = T.roster.find((x) => x.real && x.first === e.first && x.last === e.last && !used.has(x));
    if (p) { used.add(p); setLook(p, e.look); } else later.push(e);
  }
  // anyone else takes the place of a player at his position, about as high on the depth chart
  for (const e of later) {
    const open = T.roster.filter((x) => x.pos === e.pos && !used.has(x)).sort((a, b) => overall(b) - overall(a));
    const made = open.filter((x) => !x.real);
    const p = made[Math.min(made.length - 1, Math.max(0, Math.floor(Number(e.rank) || 0)))] || open.at(-1);
    if (!p) continue;
    used.add(p);
    delete p.real; delete p.captain;
    p.first = e.first; p.last = e.last;
    if (Number.isInteger(e.num) && e.num >= 0 && e.num <= 99 && !T.roster.some((x) => x !== p && x.num === e.num)) p.num = e.num;
    setLook(p, e.look);
  }
  return T;
}

// Players' names on a team the host sent (they can be custom).
function cleanNames(T) {
  if (!Array.isArray(T.roster)) return T;
  const ours = (p) => FIRST_NAMES.includes(p.first) && LAST_NAMES.includes(p.last); // a name the game made up
  return { ...T, roster: T.roster.map((p) => (p && !ours(p) && validatePlayerName(String(p.first ?? ""), String(p.last ?? "")) ? { ...p, first: "Player", last: "Player" } : p)) };
}

// A team the host sent: built-in clubs as they are; a custom team's look is checked here too.
export function cleanOnlineTeam(T, fallbackAbbr) {
  if (!T || typeof T !== "object") return T;
  T = cleanNames(T);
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
