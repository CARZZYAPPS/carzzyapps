// League data: the twelve (fictional) clubs, name pools and roster generation.
import { clamp, gauss, mulberry32, pick, randInt, hashString } from "./util.js";

export const TEAMS = [
  { id: "BOS", city: "Boston", name: "Admirals", primary: "#0d2a4f", secondary: "#ece4cc", accent: "#c9a227", div: "East", style: { pass: 0.56, aggr: 0.45, blitz: 0.28 }, quality: 3 },
  { id: "CHI", city: "Chicago", name: "Hounds", primary: "#1b2a4a", secondary: "#e6e9ef", accent: "#c8102e", div: "East", style: { pass: 0.48, aggr: 0.55, blitz: 0.38 }, quality: 1 },
  { id: "DET", city: "Detroit", name: "Wolves", primary: "#3a4048", secondary: "#e9ecef", accent: "#f28c28", div: "East", style: { pass: 0.5, aggr: 0.6, blitz: 0.3 }, quality: -2 },
  { id: "NSH", city: "Nashville", name: "Stallions", primary: "#1c1c1c", secondary: "#d6a756", accent: "#9b2c22", div: "East", style: { pass: 0.62, aggr: 0.5, blitz: 0.25 }, quality: 0 },
  { id: "MIA", city: "Miami", name: "Barracudas", primary: "#00838f", secondary: "#ff7b5c", accent: "#ffffff", div: "East", style: { pass: 0.64, aggr: 0.62, blitz: 0.34 }, quality: 2 },
  { id: "HOU", city: "Houston", name: "Drillers", primary: "#a3141c", secondary: "#f2f2f2", accent: "#1a1a1a", div: "East", style: { pass: 0.44, aggr: 0.48, blitz: 0.42 }, quality: -1 },
  { id: "DEN", city: "Denver", name: "Summits", primary: "#3d2c6e", secondary: "#eef2f7", accent: "#f2b705", div: "West", style: { pass: 0.52, aggr: 0.5, blitz: 0.33 }, quality: 1 },
  { id: "LV", city: "Las Vegas", name: "Comets", primary: "#141414", secondary: "#d4af37", accent: "#7a4fd6", div: "West", style: { pass: 0.66, aggr: 0.7, blitz: 0.45 }, quality: 4 },
  { id: "POR", city: "Portland", name: "Grizzlies", primary: "#1f5f3a", secondary: "#f4ecd8", accent: "#a9743c", div: "West", style: { pass: 0.4, aggr: 0.42, blitz: 0.22 }, quality: -3 },
  { id: "SA", city: "San Antonio", name: "Rattlers", primary: "#7a1f2b", secondary: "#d9b77e", accent: "#1c1c1c", div: "West", style: { pass: 0.5, aggr: 0.52, blitz: 0.36 }, quality: 0 },
  { id: "SEA", city: "Seattle", name: "Orcas", primary: "#0f2230", secondary: "#e8f1f5", accent: "#2fb7c9", div: "West", style: { pass: 0.58, aggr: 0.46, blitz: 0.3 }, quality: 2 },
  { id: "PHX", city: "Phoenix", name: "Scorpions", primary: "#c8402a", secondary: "#fbd14b", accent: "#2b1a12", div: "West", style: { pass: 0.6, aggr: 0.58, blitz: 0.4 }, quality: -1 },
];

export const FIRST_NAMES = [
  "Aaron", "Adrian", "Alex", "Andre", "Anthony", "Austin", "Ben", "Blake", "Brandon", "Brent", "Bryce", "Caleb", "Calvin",
  "Cam", "Carter", "Chase", "Chris", "Cole", "Colin", "Connor", "Corey", "Dallas", "Damon", "Dante", "Darius", "Darnell",
  "Dash", "David", "Dean", "Derek", "Devin", "Dexter", "Dion", "Drew", "Dylan", "Eli", "Elijah", "Emmett", "Eric", "Ethan",
  "Evan", "Felix", "Gabe", "Garrett", "Grant", "Hayden", "Hunter", "Isaiah", "Jace", "Jalen", "Jamal", "James", "Jared",
  "Jaylen", "Jordan", "Josh", "Julian", "Justin", "Kaden", "Kendall", "Kevin", "Kyle", "Lamar", "Landon", "Lance", "Leo",
  "Logan", "Lucas", "Luke", "Malik", "Marcus", "Mason", "Micah", "Miles", "Nate", "Nolan", "Omar", "Owen", "Parker",
  "Quinn", "Reggie", "Ricky", "Ryan", "Sam", "Seth", "Shane", "Terrell", "Theo", "Trent", "Trey", "Tyler", "Tyson",
  "Victor", "Wade", "Wes", "Xavier", "Zach", "Zion", "Rashad", "Keon", "Mekhi", "Tavon", "Bo", "Cody", "Reid", "Gus",
];

export const LAST_NAMES = [
  "Adams", "Alston", "Avery", "Baker", "Banks", "Barnes", "Bell", "Bishop", "Blackwell", "Boone", "Bowers", "Boyd",
  "Bradley", "Brooks", "Bryant", "Burke", "Caldwell", "Carver", "Chandler", "Coleman", "Collins", "Cooper", "Crawford",
  "Cross", "Daniels", "Davis", "Dawson", "Dixon", "Drake", "Dunn", "Ellis", "Ellison", "Fields", "Fisher", "Fleming",
  "Ford", "Foster", "Fowler", "Franklin", "Garrison", "Gibbs", "Gordon", "Graves", "Griffin", "Hale", "Hamilton",
  "Harper", "Hawkins", "Hayes", "Henderson", "Hicks", "Holloway", "Hopkins", "Howard", "Hudson", "Ingram", "Jackson",
  "Jenkins", "Kemp", "Knight", "Lane", "Lawson", "Lockett", "Lyons", "Maddox", "Marsh", "Mathis", "McCoy", "Mercer",
  "Miles", "Monroe", "Morgan", "Moss", "Nash", "Newton", "Norris", "Oakley", "Owens", "Palmer", "Patton", "Payne",
  "Pierce", "Porter", "Pruitt", "Quarles", "Ramsey", "Reed", "Rhodes", "Riley", "Rivers", "Robinson", "Rowe", "Sanders",
  "Sawyer", "Shaw", "Simmons", "Slater", "Spencer", "Stanton", "Stokes", "Strong", "Sutton", "Tate", "Thornton",
  "Townsend", "Tucker", "Vance", "Vaughn", "Wade", "Walker", "Ward", "Warren", "Watts", "Webb", "Wells", "Whitaker",
  "Wilder", "Winston", "Wolfe", "Woods", "Wright", "Young", "Yates", "Zeller", "Okafor", "Mbeki", "Delgado", "Soto",
  "Ruiz", "Tuilagi", "Fonoti", "Nakamura", "Kowalski", "Brennan", "O'Neal", "Lindqvist", "Petrov",
];

export const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P"];
export const ROSTER_COUNTS = { QB: 2, RB: 3, WR: 5, TE: 2, OL: 7, DL: 6, LB: 5, CB: 4, S: 3, K: 1, P: 1 };
export const ATTRS = ["spd", "acc", "agi", "str", "awr", "cth", "car", "thp", "tha", "blk", "tak", "cov", "kpw", "kac", "sta"];
export const ATTR_NAMES = {
  spd: "Speed", acc: "Acceleration", agi: "Agility", str: "Strength", awr: "Awareness", cth: "Catching",
  car: "Carrying", thp: "Throw Power", tha: "Throw Accuracy", blk: "Blocking", tak: "Tackling", cov: "Coverage",
  kpw: "Kick Power", kac: "Kick Accuracy", sta: "Stamina",
};

// Mean ratings by position (the generator adds noise and team quality).
export const BASE = {
  QB: { spd: 62, acc: 68, agi: 66, str: 52, awr: 74, cth: 45, car: 62, thp: 84, tha: 79, blk: 20, tak: 22, cov: 20, kpw: 30, kac: 30, sta: 84 },
  RB: { spd: 87, acc: 88, agi: 86, str: 66, awr: 66, cth: 64, car: 80, thp: 35, tha: 30, blk: 48, tak: 30, cov: 25, kpw: 25, kac: 25, sta: 80 },
  WR: { spd: 89, acc: 88, agi: 85, str: 52, awr: 68, cth: 81, car: 66, thp: 30, tha: 25, blk: 40, tak: 28, cov: 30, kpw: 25, kac: 25, sta: 82 },
  TE: { spd: 76, acc: 77, agi: 70, str: 72, awr: 68, cth: 72, car: 66, thp: 25, tha: 25, blk: 68, tak: 35, cov: 30, kpw: 25, kac: 25, sta: 82 },
  OL: { spd: 52, acc: 62, agi: 54, str: 84, awr: 70, cth: 22, car: 30, thp: 20, tha: 20, blk: 80, tak: 30, cov: 15, kpw: 20, kac: 20, sta: 85 },
  DL: { spd: 66, acc: 74, agi: 68, str: 83, awr: 68, cth: 28, car: 30, thp: 20, tha: 20, blk: 30, tak: 77, cov: 28, kpw: 20, kac: 20, sta: 80 },
  LB: { spd: 78, acc: 80, agi: 75, str: 73, awr: 71, cth: 52, car: 40, thp: 20, tha: 20, blk: 35, tak: 80, cov: 62, kpw: 20, kac: 20, sta: 84 },
  CB: { spd: 90, acc: 90, agi: 88, str: 52, awr: 70, cth: 62, car: 50, thp: 20, tha: 20, blk: 30, tak: 62, cov: 82, kpw: 20, kac: 20, sta: 84 },
  S: { spd: 86, acc: 86, agi: 82, str: 62, awr: 74, cth: 62, car: 50, thp: 20, tha: 20, blk: 32, tak: 74, cov: 77, kpw: 20, kac: 20, sta: 85 },
  K: { spd: 55, acc: 58, agi: 55, str: 45, awr: 60, cth: 40, car: 30, thp: 40, tha: 35, blk: 15, tak: 25, cov: 15, kpw: 85, kac: 80, sta: 75 },
  P: { spd: 55, acc: 58, agi: 55, str: 45, awr: 60, cth: 45, car: 30, thp: 45, tha: 40, blk: 15, tak: 25, cov: 15, kpw: 84, kac: 76, sta: 75 },
};

// Attributes that matter for each position: used for overall and for progression.
export const KEY_ATTRS = {
  QB: { tha: 0.32, thp: 0.22, awr: 0.22, spd: 0.07, agi: 0.06, acc: 0.05, car: 0.06 },
  RB: { spd: 0.22, acc: 0.15, agi: 0.18, car: 0.14, str: 0.08, cth: 0.1, awr: 0.08, blk: 0.05 },
  WR: { spd: 0.24, acc: 0.12, agi: 0.14, cth: 0.28, awr: 0.1, str: 0.04, car: 0.08 },
  TE: { cth: 0.22, blk: 0.25, str: 0.12, spd: 0.15, awr: 0.1, agi: 0.06, car: 0.05, acc: 0.05 },
  OL: { blk: 0.46, str: 0.3, awr: 0.12, acc: 0.06, agi: 0.06 },
  DL: { str: 0.3, tak: 0.22, acc: 0.14, agi: 0.14, awr: 0.1, spd: 0.1 },
  LB: { tak: 0.26, awr: 0.18, spd: 0.16, str: 0.12, cov: 0.14, acc: 0.08, agi: 0.06 },
  CB: { cov: 0.32, spd: 0.24, agi: 0.12, acc: 0.1, awr: 0.1, cth: 0.06, tak: 0.06 },
  S: { cov: 0.24, tak: 0.18, spd: 0.2, awr: 0.16, acc: 0.08, agi: 0.06, cth: 0.08 },
  K: { kpw: 0.5, kac: 0.5 },
  P: { kpw: 0.55, kac: 0.45 },
};

export function overall(p) {
  const w = KEY_ATTRS[p.pos];
  let s = 0;
  for (const k in w) s += p.r[k] * w[k];
  return Math.round(clamp(s, 25, 99));
}

const NUMBER_RANGES = {
  QB: [[1, 19]], RB: [[20, 49]], WR: [[10, 19], [80, 89]], TE: [[80, 89], [40, 49]], OL: [[50, 79]],
  DL: [[90, 99], [50, 79]], LB: [[40, 59], [90, 99]], CB: [[20, 39]], S: [[20, 49]], K: [[1, 19]], P: [[1, 19]],
};

function pickNumber(rng, pos, used) {
  for (let tries = 0; tries < 200; tries++) {
    const ranges = NUMBER_RANGES[pos];
    const [a, b] = ranges[tries < 100 ? 0 : Math.min(1, ranges.length - 1)];
    const n = randInt(rng, a, b);
    if (!used.has(n)) { used.add(n); return n; }
  }
  for (let n = 1; n < 100; n++) if (!used.has(n)) { used.add(n); return n; }
  return 0;
}

let playerSerial = 1;
export function setPlayerSerial(n) { playerSerial = Math.max(playerSerial, n); }

export function makePlayer(rng, pos, quality, opts = {}) {
  const base = BASE[pos];
  const r = {};
  const talent = gauss(rng) * 4.5 + quality + (opts.tier || 0);
  for (const a of ATTRS) {
    const key = KEY_ATTRS[pos][a] ? 1 : 0.6;
    r[a] = Math.round(clamp(base[a] + talent * key + gauss(rng) * 4.5, 20, 99));
  }
  const age = opts.age ?? randInt(rng, 22, 32);
  return {
    id: "p" + (playerSerial++).toString(36) + Math.floor(rng() * 1e6).toString(36),
    first: pick(rng, FIRST_NAMES),
    last: pick(rng, LAST_NAMES),
    pos, num: 0, age, r,
    pot: Math.round(clamp(60 + gauss(rng) * 12 + (32 - age) * 1.2, 45, 99)),
    xp: 0, inj: 0,
  };
}

export function generateRoster(teamId, seedExtra = 0, qualityOverride) {
  const team = TEAMS.find((t) => t.id === teamId);
  const rng = mulberry32(hashString(teamId) + seedExtra * 7919);
  const quality = qualityOverride ?? (team ? team.quality : 0);
  const used = new Set();
  const roster = [];
  for (const pos of POSITIONS) {
    const n = ROSTER_COUNTS[pos];
    for (let i = 0; i < n; i++) {
      const starters = pos === "OL" ? 5 : pos === "WR" ? 3 : pos === "DL" ? 4 : pos === "LB" ? 3 : pos === "CB" ? 2 : pos === "S" ? 2 : 1;
      const tier = i < starters ? 1.5 : -5 - (i - starters) * 1.5;
      const p = makePlayer(rng, pos, quality, { tier });
      p.num = pickNumber(rng, pos, used);
      roster.push(p);
    }
  }
  return roster;
}

export function renumber(roster, rng) {
  const used = new Set();
  for (const p of roster) {
    if (p.num && !used.has(p.num)) used.add(p.num);
    else p.num = 0;
  }
  for (const p of roster) if (!p.num) p.num = pickNumber(rng, p.pos, used);
}

export function makeTeam(def, seedExtra = 0) {
  return {
    id: def.id, city: def.city, name: def.name, abbr: def.id,
    primary: def.primary, secondary: def.secondary, accent: def.accent,
    div: def.div, style: { ...def.style },
    roster: generateRoster(def.id, seedExtra, def.quality),
  };
}

// Team look fields a player can customize in a season (see names.js and the team editor).
export const IDENTITY_KEYS = ["city", "name", "abbr", "primary", "secondary", "accent", "logo"];

// Older saves keep the old club names; bring teams the player hasn't customized up to date.
export function refreshTeamIdentity(team) {
  if (team.custom) return;
  const def = TEAMS.find((d) => d.id === team.id);
  if (!def) return;
  Object.assign(team, { city: def.city, name: def.name, abbr: def.id, primary: def.primary, secondary: def.secondary, accent: def.accent });
  delete team.logo;
}

// Depth chart: healthy players at each position, best first.
export function depthChart(team) {
  const d = {};
  for (const pos of POSITIONS) d[pos] = [];
  for (const p of team.roster) if (!p.inj) d[p.pos].push(p);
  for (const pos of POSITIONS) d[pos].sort((a, b) => overall(b) - overall(a));
  // Never leave a position empty: borrow the closest fits.
  const fallback = { QB: ["RB", "WR"], RB: ["WR", "CB"], WR: ["TE", "RB", "CB"], TE: ["OL", "WR"], OL: ["DL", "TE"],
    DL: ["LB", "OL"], LB: ["S", "DL"], CB: ["S", "WR"], S: ["CB", "LB"], K: ["P"], P: ["K"] };
  for (const pos of POSITIONS) {
    if (d[pos].length === 0) {
      for (const f of fallback[pos]) if (d[f].length) { d[pos].push(d[f][d[f].length - 1]); break; }
    }
  }
  return d;
}

export function teamRatings(team) {
  const d = depthChart(team);
  const avg = (arr, n) => {
    const s = arr.slice(0, n);
    return s.length ? s.reduce((a, p) => a + overall(p), 0) / s.length : 50;
  };
  const qb = avg(d.QB, 1), rb = avg(d.RB, 1), wr = avg(d.WR, 3), te = avg(d.TE, 1), ol = avg(d.OL, 5);
  const dl = avg(d.DL, 4), lb = avg(d.LB, 3), cb = avg(d.CB, 3), s = avg(d.S, 2), k = avg(d.K, 1), p = avg(d.P, 1);
  const off = qb * 0.3 + rb * 0.12 + wr * 0.24 + te * 0.08 + ol * 0.26;
  const def = dl * 0.3 + lb * 0.25 + cb * 0.27 + s * 0.18;
  const st = (k + p) / 2;
  const ovr = off * 0.46 + def * 0.44 + st * 0.1;
  return { off: Math.round(off), def: Math.round(def), st: Math.round(st), ovr: Math.round(ovr), qb, rb, wr, te, ol, dl, lb, cb, s };
}

export function fullName(p) { return `${p.first} ${p.last}`; }
export function shortName(p) { return `${p.first[0]}. ${p.last}`; }

export const DIFFICULTIES = [
  { id: 0, name: "Rookie", cpu: -4, user: 4, react: 1.16, qbIQ: 0.68, desc: "Forgiving CPU, bigger catch windows, open-receiver hints." },
  { id: 1, name: "Pro", cpu: 2, user: 0, react: 0.97, qbIQ: 0.85, desc: "Balanced, with a CPU that makes you earn it." },
  { id: 2, name: "All-Pro", cpu: 6, user: -2, react: 0.82, qbIQ: 0.96, desc: "Smart CPU reads, tight coverage, punishing turnovers." },
  { id: 3, name: "Legend", cpu: 10, user: -4, react: 0.68, qbIQ: 1.0, desc: "Elite CPU. Every mistake gets punished." },
];

// X-Factors: a team's best players have one. Two big plays put him "in the zone"
// (the boost below for the rest of the game) until a bad play knocks him out of it.
export const XFACTORS = {
  bazooka: { name: "Bazooka", pos: ["QB"], desc: "Throws farther and harder", boost: { thp: 10, tha: 4 } },
  dime: { name: "Dime Dropper", pos: ["QB"], desc: "Pinpoint accuracy", boost: { tha: 10, awr: 6 } },
  freight: { name: "Freight Train", pos: ["RB", "TE"], desc: "Runs through arm tackles", boost: { str: 12, car: 10, agi: 4 } },
  speed: { name: "Speed Demon", pos: ["RB", "WR"], desc: "Extra burst and top speed", boost: { spd: 7, acc: 8 } },
  glue: { name: "Glue Hands", pos: ["WR", "TE"], desc: "Catches anything near him", boost: { cth: 12, awr: 4 } },
  wall: { name: "The Wall", pos: ["OL"], desc: "Holds every block", boost: { blk: 12, str: 8 } },
  unstoppable: { name: "Unstoppable", pos: ["DL"], desc: "Sheds blocks fast", boost: { str: 10, agi: 6, tak: 4 } },
  enforcer: { name: "Enforcer", pos: ["LB", "S"], desc: "Big hits and sure tackles", boost: { tak: 12, str: 6 } },
  lockdown: { name: "Lockdown", pos: ["CB", "S"], desc: "Sticks to his man", boost: { cov: 12, spd: 3 } },
  hawk: { name: "Ball Hawk", pos: ["CB", "S", "LB"], desc: "Turns tips into picks", boost: { cth: 12, awr: 8 } },
  leg: { name: "Big Leg", pos: ["K", "P"], desc: "More power, steadier aim", boost: { kpw: 8, kac: 8 } },
};
export const XF_NEED = 2;

// The X-Factor a player gets (the same one every game, picked from his id).
export function xfactorFor(p) {
  const ids = Object.keys(XFACTORS).filter((k) => XFACTORS[k].pos.includes(p.pos));
  if (!ids.length) return null;
  return ids[hashString(String(p.id)) % ids.length];
}

// The players on a team with an X-Factor: its three best, if they're good enough.
export function xfactorPlayers(team) {
  return [...team.roster].filter((p) => !p.inj).sort((a, b) => overall(b) - overall(a)).slice(0, 3).filter((p) => overall(p) >= 76);
}

export const WEATHERS = [
  { id: "clear", name: "Clear" },
  { id: "cloudy", name: "Overcast" },
  { id: "rain", name: "Rain" },
  { id: "snow", name: "Snow" },
  { id: "wind", name: "Windy" },
];
