// League data: the sixteen clubs, name pools and roster generation.
import { clamp, gauss, mulberry32, pick, randInt, hashString } from "./util.js";
import { FIXED_ROSTERS } from "./rosters.js";

// `fixed`: a club with a real, hand-made roster (see rosters.js). `minOvr`: the
// club is boosted until its team overall reaches this when it's made.
// `newClub`: one of the four clubs added later; older leagues get them at their
// next new season (see season.js addMissingClubs).
export const TEAMS = [
  { id: "BOS", city: "Boston", name: "Admirals", primary: "#0d2a4f", secondary: "#ece4cc", accent: "#c9a227", div: "East", style: { pass: 0.56, aggr: 0.45, blitz: 0.28 }, quality: 3 },
  { id: "CHI", city: "Chicago", name: "Hounds", primary: "#1b2a4a", secondary: "#e6e9ef", accent: "#c8102e", div: "East", style: { pass: 0.48, aggr: 0.55, blitz: 0.38 }, quality: 1, minOvr: 82 },
  { id: "DET", city: "Detroit", name: "Wolves", primary: "#3a4048", secondary: "#e9ecef", accent: "#f28c28", div: "East", style: { pass: 0.5, aggr: 0.6, blitz: 0.3 }, quality: -2, minOvr: 78 },
  { id: "NSH", city: "Nashville", name: "Stallions", primary: "#1c1c1c", secondary: "#d6a756", accent: "#9b2c22", div: "East", style: { pass: 0.62, aggr: 0.5, blitz: 0.25 }, quality: 0, minOvr: 80 },
  { id: "MIA", city: "Miami", name: "Barracudas", primary: "#00838f", secondary: "#ff7b5c", accent: "#ffffff", div: "East", style: { pass: 0.64, aggr: 0.62, blitz: 0.34 }, quality: 2, minOvr: 83 },
  { id: "HOU", city: "Houston", name: "Drillers", primary: "#a3141c", secondary: "#f2f2f2", accent: "#1a1a1a", div: "East", style: { pass: 0.44, aggr: 0.48, blitz: 0.42 }, quality: -1, minOvr: 78 },
  { id: "DEN", city: "Denver", name: "Summits", primary: "#3d2c6e", secondary: "#eef2f7", accent: "#f2b705", div: "West", style: { pass: 0.52, aggr: 0.5, blitz: 0.33 }, quality: 1, minOvr: 80 },
  { id: "LV", city: "Las Vegas", name: "Comets", primary: "#141414", secondary: "#d4af37", accent: "#7a4fd6", div: "West", style: { pass: 0.66, aggr: 0.7, blitz: 0.45 }, quality: 4, minOvr: 95 },
  { id: "POR", city: "Portland", name: "Grizzlies", primary: "#1f5f3a", secondary: "#f4ecd8", accent: "#a9743c", div: "West", style: { pass: 0.4, aggr: 0.42, blitz: 0.22 }, quality: -3, minOvr: 78 },
  { id: "SA", city: "San Antonio", name: "Rattlers", primary: "#7a1f2b", secondary: "#d9b77e", accent: "#1c1c1c", div: "West", style: { pass: 0.5, aggr: 0.52, blitz: 0.36 }, quality: 0, minOvr: 80 },
  { id: "SEA", city: "Seattle", name: "Orcas", primary: "#0f2230", secondary: "#e8f1f5", accent: "#2fb7c9", div: "West", style: { pass: 0.58, aggr: 0.46, blitz: 0.3 }, quality: 2, minOvr: 84 },
  { id: "PHX", city: "Phoenix", name: "Scorpions", primary: "#c8402a", secondary: "#fbd14b", accent: "#2b1a12", div: "West", style: { pass: 0.6, aggr: 0.58, blitz: 0.4 }, quality: -1, minOvr: 80 },
  { id: "TWI", city: "Boca", name: "Twisters", primary: "#2340c8", secondary: "#ffffff", accent: "#0b1a4a", div: "East", style: { pass: 0.62, aggr: 0.62, blitz: 0.36 }, quality: 4, minOvr: 88, fixed: "TWI", newClub: true },
  { id: "ATL", city: "Atlanta", name: "Blaze", primary: "#b3261e", secondary: "#ffb020", accent: "#1a1a1a", div: "East", style: { pass: 0.55, aggr: 0.6, blitz: 0.38 }, quality: 1, minOvr: 82, newClub: true },
  { id: "KC", city: "Kansas City", name: "Thunder", primary: "#2b2d42", secondary: "#ffd60a", accent: "#00b4d8", div: "West", style: { pass: 0.5, aggr: 0.55, blitz: 0.34 }, quality: 6, minOvr: 95, newClub: true },
  { id: "SD", city: "San Diego", name: "Monarchs", primary: "#5b2a86", secondary: "#f2c14e", accent: "#ffffff", div: "West", style: { pass: 0.58, aggr: 0.48, blitz: 0.3 }, quality: 0, minOvr: 82, newClub: true },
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
export const ATTRS = ["spd", "acc", "agi", "str", "awr", "cth", "car", "btk", "juk", "thp", "tha", "bsk", "blk", "snp", "tak", "pwm", "fnm", "shd", "tip", "cov", "zcv", "kpw", "kac", "sta"];
export const ATTR_NAMES = {
  spd: "Speed", acc: "Acceleration", agi: "Change of Direction", str: "Strength", awr: "Awareness", cth: "Catching",
  car: "Carrying", btk: "Break Tackle", juk: "Juke Moves", thp: "Arm Strength", tha: "Throw Accuracy", bsk: "Break Sack",
  blk: "Blocking", snp: "Snapping", tak: "Tackling", pwm: "Power Moves", fnm: "Finesse Moves", shd: "Block Shedding",
  tip: "Tip Ball", cov: "Man Coverage", zcv: "Zone Coverage", kpw: "Kick Power", kac: "Kick Accuracy", sta: "Stamina",
};

// Mean ratings by position (the generator adds noise and team quality).
export const BASE = {
  QB: { spd: 62, acc: 68, agi: 66, str: 52, awr: 74, cth: 45, car: 62, btk: 45, juk: 55, thp: 84, tha: 79, bsk: 64, blk: 20, snp: 30, tak: 22, pwm: 20, fnm: 20, shd: 20, tip: 20, cov: 20, zcv: 20, kpw: 30, kac: 30, sta: 84 },
  RB: { spd: 87, acc: 88, agi: 86, str: 66, awr: 66, cth: 64, car: 80, btk: 78, juk: 80, thp: 35, tha: 30, bsk: 40, blk: 48, snp: 30, tak: 30, pwm: 25, fnm: 25, shd: 25, tip: 20, cov: 25, zcv: 25, kpw: 25, kac: 25, sta: 80 },
  WR: { spd: 89, acc: 88, agi: 85, str: 52, awr: 68, cth: 81, car: 66, btk: 60, juk: 78, thp: 30, tha: 25, bsk: 30, blk: 40, snp: 30, tak: 28, pwm: 25, fnm: 28, shd: 25, tip: 20, cov: 30, zcv: 30, kpw: 25, kac: 25, sta: 82 },
  TE: { spd: 76, acc: 77, agi: 70, str: 72, awr: 68, cth: 72, car: 66, btk: 74, juk: 60, thp: 25, tha: 25, bsk: 30, blk: 68, snp: 40, tak: 35, pwm: 30, fnm: 25, shd: 35, tip: 25, cov: 30, zcv: 30, kpw: 25, kac: 25, sta: 82 },
  OL: { spd: 52, acc: 62, agi: 54, str: 84, awr: 70, cth: 22, car: 30, btk: 40, juk: 30, thp: 20, tha: 20, bsk: 25, blk: 80, snp: 55, tak: 30, pwm: 35, fnm: 30, shd: 45, tip: 25, cov: 15, zcv: 15, kpw: 20, kac: 20, sta: 85 },
  DL: { spd: 66, acc: 74, agi: 68, str: 83, awr: 68, cth: 28, car: 30, btk: 40, juk: 30, thp: 20, tha: 20, bsk: 25, blk: 30, snp: 30, tak: 77, pwm: 78, fnm: 74, shd: 76, tip: 62, cov: 28, zcv: 28, kpw: 20, kac: 20, sta: 80 },
  LB: { spd: 78, acc: 80, agi: 75, str: 73, awr: 71, cth: 52, car: 40, btk: 45, juk: 40, thp: 20, tha: 20, bsk: 30, blk: 35, snp: 30, tak: 80, pwm: 66, fnm: 64, shd: 70, tip: 45, cov: 62, zcv: 64, kpw: 20, kac: 20, sta: 84 },
  CB: { spd: 90, acc: 90, agi: 88, str: 52, awr: 70, cth: 62, car: 50, btk: 40, juk: 45, thp: 20, tha: 20, bsk: 25, blk: 30, snp: 25, tak: 62, pwm: 30, fnm: 40, shd: 40, tip: 30, cov: 82, zcv: 80, kpw: 20, kac: 20, sta: 84 },
  S: { spd: 86, acc: 86, agi: 82, str: 62, awr: 74, cth: 62, car: 50, btk: 45, juk: 45, thp: 20, tha: 20, bsk: 25, blk: 32, snp: 25, tak: 74, pwm: 35, fnm: 40, shd: 50, tip: 30, cov: 77, zcv: 80, kpw: 20, kac: 20, sta: 85 },
  K: { spd: 55, acc: 58, agi: 55, str: 45, awr: 60, cth: 40, car: 30, btk: 25, juk: 25, thp: 40, tha: 35, bsk: 20, blk: 15, snp: 30, tak: 25, pwm: 20, fnm: 20, shd: 20, tip: 20, cov: 15, zcv: 15, kpw: 85, kac: 80, sta: 75 },
  P: { spd: 55, acc: 58, agi: 55, str: 45, awr: 60, cth: 45, car: 30, btk: 25, juk: 25, thp: 45, tha: 40, bsk: 20, blk: 15, snp: 30, tak: 25, pwm: 20, fnm: 20, shd: 20, tip: 20, cov: 15, zcv: 15, kpw: 84, kac: 76, sta: 75 },
};

// Attributes that matter for each position: used for overall and for progression.
export const KEY_ATTRS = {
  QB: { tha: 0.3, thp: 0.2, awr: 0.22, bsk: 0.07, spd: 0.06, agi: 0.05, acc: 0.04, car: 0.03, juk: 0.03 },
  RB: { spd: 0.2, acc: 0.12, agi: 0.14, juk: 0.14, btk: 0.12, car: 0.1, cth: 0.08, awr: 0.06, blk: 0.04 },
  WR: { spd: 0.22, acc: 0.1, agi: 0.12, cth: 0.3, juk: 0.08, btk: 0.06, awr: 0.08, car: 0.04 },
  TE: { cth: 0.22, blk: 0.24, str: 0.1, spd: 0.14, btk: 0.1, awr: 0.08, agi: 0.06, juk: 0.03, car: 0.03 },
  OL: { blk: 0.46, str: 0.3, awr: 0.12, acc: 0.06, agi: 0.06 },
  DL: { pwm: 0.2, fnm: 0.18, str: 0.16, shd: 0.16, tak: 0.14, acc: 0.06, awr: 0.06, tip: 0.04 },
  LB: { tak: 0.24, awr: 0.14, spd: 0.14, shd: 0.1, cov: 0.1, zcv: 0.1, str: 0.06, pwm: 0.04, fnm: 0.04, acc: 0.04 },
  CB: { cov: 0.26, zcv: 0.16, spd: 0.22, agi: 0.1, acc: 0.08, awr: 0.08, cth: 0.06, tak: 0.04 },
  S: { zcv: 0.2, cov: 0.1, tak: 0.16, spd: 0.18, awr: 0.14, acc: 0.08, agi: 0.06, cth: 0.08 },
  K: { kpw: 0.5, kac: 0.5 },
  P: { kpw: 0.55, kac: 0.45 },
};

// Offense and defense: a player can line up at one position on each side
// (a receiver who also plays cornerback), but only one spot per side at a time.
export const SIDE_OF = { QB: "o", RB: "o", WR: "o", TE: "o", OL: "o", DL: "d", LB: "d", CB: "d", S: "d", K: "k", P: "k" };
// Starters at each position (for the depth chart and team ratings).
export const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, DL: 4, LB: 3, CB: 2, S: 2, K: 1, P: 1 };

// Every position a player can play: his main one first.
export function positionsOf(p) {
  const out = [p.pos];
  for (const a of p.alt || []) if (POSITIONS.includes(a) && !out.includes(a)) out.push(a);
  return out;
}
export function posLabel(p) { return positionsOf(p).join("/"); }

// Players saved before an attribute existed get one that fits how good they are.
export function ensureAttrs(p) {
  if (!p || !p.r) return p;
  const base = BASE[p.pos] || BASE.WR;
  let missing = false;
  for (const a of ATTRS) if (typeof p.r[a] !== "number") { missing = true; break; }
  if (!missing) return p;
  const keys = Object.keys(KEY_ATTRS[p.pos] || {}).filter((a) => typeof p.r[a] === "number");
  const talent = keys.length ? keys.reduce((s, a) => s + p.r[a] - base[a], 0) / keys.length : 0;
  // the new attributes mostly split old ones: keep each close to the one it came from
  const from = { btk: "str", juk: "agi", bsk: "str", pwm: "str", fnm: "agi", shd: "str", zcv: "cov" };
  for (const a of ATTRS) {
    if (typeof p.r[a] === "number") continue;
    const src = from[a];
    const v = src && typeof p.r[src] === "number"
      ? base[a] + (p.r[src] - base[src]) * 0.6 + talent * 0.4
      : base[a] + talent * (KEY_ATTRS[p.pos]?.[a] ? 1 : 0.6);
    p.r[a] = Math.round(clamp(v, 20, 99));
  }
  return p;
}

// Overall at a position (his main one unless another is given).
export function overall(p, pos = p.pos) {
  const w = KEY_ATTRS[pos] || KEY_ATTRS[p.pos];
  let s = 0;
  for (const k in w) s += (p.r[k] ?? 50) * w[k];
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

const TWO_WAY = { WR: "CB", CB: "WR", RB: "LB", LB: "TE", TE: "DL", DL: "OL", OL: "DL", S: "RB" };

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
  // a few generated players can also play a second spot on the other side of the ball
  const alt = opts.alt ?? (rng() < 0.05 ? TWO_WAY[pos] : null);
  return {
    id: "p" + (playerSerial++).toString(36) + Math.floor(rng() * 1e6).toString(36),
    first: pick(rng, FIRST_NAMES),
    last: pick(rng, LAST_NAMES),
    pos, ...(alt ? { alt: [alt] } : {}), num: 0, age, r,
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

// Gives every player without a number (0, except a real player's own #0) or with a taken one a free number.
export function renumber(roster, rng) {
  const used = new Set(), keep = new Set();
  for (const p of roster) {
    if ((p.num || (p.real && p.num === 0)) && !used.has(p.num)) { used.add(p.num); keep.add(p); }
  }
  for (const p of roster) if (!keep.has(p)) p.num = pickNumber(rng, p.pos, used);
}

// A number nobody on `roster` wears, in the usual range for `pos`.
export function freeNumber(roster, pos, rng) {
  return pickNumber(rng, pos, new Set(roster.map((p) => p.num)));
}

export function makeTeam(def, seedExtra = 0) {
  const T = {
    id: def.id, city: def.city, name: def.name, abbr: def.id,
    primary: def.primary, secondary: def.secondary, accent: def.accent,
    div: def.div, style: { ...def.style },
    roster: def.fixed && FIXED_ROSTERS[def.fixed] ? fixedRoster(def, seedExtra) : generateRoster(def.id, seedExtra, def.quality),
  };
  const chosen = def.fixed && fixedStarters(def.fixed, T.roster);
  if (chosen) T.starters = chosen;
  if (def.minOvr) boostTo(T, def.minOvr);
  return T;
}

// Raises a team's generated players (never the real ones) until its overall
// reaches `target`, starting with the weakest starters.
function boostTo(T, target) {
  for (let i = 0; i < 400 && teamRatings(T).ovr < target; i++) {
    const d = depthChart(T);
    let worst = null, worstPos = null;
    for (const pos of POSITIONS) for (const p of (d[pos] || []).slice(0, STARTERS[pos])) {
      if (p.real) continue;
      if (!worst || overall(p, pos) < overall(worst, worstPos)) { worst = p; worstPos = pos; }
    }
    if (!worst) break;
    for (const a in KEY_ATTRS[worstPos]) worst.r[a] = Math.min(99, worst.r[a] + 1);
  }
}

// A club with real players (rosters.js). Real players can play several
// positions; generated players fill the rest of the roster.
function fixedRoster(def, seedExtra) {
  const rng = mulberry32(hashString(def.id) + seedExtra * 7919);
  const used = new Set();
  const roster = FIXED_ROSTERS[def.fixed].players.map((x, i) => {
    const p = realPlayer(x, def.quality);
    p.id = `${def.id.toLowerCase()}${i}_${(playerSerial++).toString(36)}`;
    used.add(p.num);
    return p;
  });
  // generated players fill out the roster: `fill` per position, the first `start` of them good enough to start
  const { fill = {}, start = {} } = FIXED_ROSTERS[def.fixed];
  for (const pos of POSITIONS) {
    for (let i = 0; i < (fill[pos] || 0); i++) {
      const tier = i < (start[pos] || 0) ? 2.5 : -8 - i * 1.5;
      const p = makePlayer(rng, pos, def.quality, { tier, alt: false });
      p.num = pickNumber(rng, pos, used);
      roster.push(p);
    }
  }
  return roster;
}

// The `starters` of a hand-made roster as player ids (a player who isn't on `roster` is left out).
export function fixedStarters(fixed, roster) {
  const src = FIXED_ROSTERS[fixed]?.starters;
  if (!src) return null;
  const out = {};
  for (const pos in src) {
    const ids = src[pos].map((last) => (last && roster.find((p) => p.real && p.last === last && positionsOf(p).includes(pos))?.id) || null);
    if (ids.some(Boolean)) out[pos] = ids;
  }
  return out;
}

// One player from a hand-made roster, to add to a league that started before he joined.
export function makeFixedPlayer(def, first, last) {
  const x = FIXED_ROSTERS[def.fixed].players.find((y) => y.first === first && y.last === last);
  return { ...realPlayer(x, def.quality), id: `${def.id.toLowerCase()}_${last.toLowerCase()}` };
}

// x: { first, last, num, pos, alt, r: { given ratings }, skin, captain, age }
function realPlayer(x, quality) {
  const base = BASE[x.pos];
  const keys = Object.keys(KEY_ATTRS[x.pos]).filter((a) => x.r[a] != null);
  const talent = keys.length ? keys.reduce((s, a) => s + x.r[a] - base[a], 0) / keys.length : quality;
  const r = {};
  for (const a of ATTRS) {
    if (x.r[a] != null) { r[a] = x.r[a]; continue; }
    // ratings that weren't given fit the rest of his game
    let v = base[a] + talent * (KEY_ATTRS[x.pos][a] ? 0.8 : 0.5);
    if (a === "acc" && x.r.spd != null) v = x.r.spd - 2;
    if (a === "car" && x.r.btk != null) v = Math.max(v, x.r.btk);
    if (a === "sta") v = 88;
    r[a] = Math.round(clamp(v, 20, a === "acc" ? 99 : 94));
  }
  return {
    id: "", first: x.first, last: x.last, pos: x.pos, ...(x.alt?.length ? { alt: x.alt.slice() } : {}),
    num: x.num, age: x.age ?? 23, r, pot: 95, xp: 0, inj: 0, real: true,
    ...(x.skin != null ? { skin: x.skin } : {}), ...(x.captain ? { captain: x.captain } : {}),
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

// Chosen starters: `team.starters` maps a position to a list of player ids, one
// per starting spot (null: the best player left). A player can be chosen at one
// position on each side of the ball; kicker and punter count separately.
const spotKey = (id, pos) => `${id}|${SIDE_OF[pos] === "k" ? pos : SIDE_OF[pos]}`;
export const sameSide = (a, b) => spotKey("", a) === spotKey("", b);

// The chosen starters who can play right now: { picks: position -> players by
// spot, at: spotKey -> the position he was chosen for }.
function chosenStarters(team) {
  const picks = {}, at = new Map();
  if (!team.starters) return { picks, at };
  const byId = new Map(team.roster.filter((p) => !p.inj).map((p) => [p.id, p]));
  for (const pos of POSITIONS) {
    const list = Array.isArray(team.starters[pos]) ? team.starters[pos] : [];
    picks[pos] = list.slice(0, STARTERS[pos]).map((id) => {
      const p = byId.get(id);
      if (!p || !positionsOf(p).includes(pos) || at.has(spotKey(id, pos))) return null;
      at.set(spotKey(id, pos), pos);
      return p;
    });
  }
  return { picks, at };
}

// A lookup for the chosen starters: (player, position) -> the position he was
// chosen for on that side of the ball, if any.
export function chosenSpots(team) {
  const { at } = chosenStarters(team);
  return (p, pos) => at.get(spotKey(p.id, pos));
}

// Depth chart: healthy players at each position, the chosen starters in their
// spots and everyone else best first. A player who also plays another position
// is listed there too, unless he already starts at his main position (or was
// chosen to start somewhere else) on that side of the ball: then he's the last resort.
export function depthChart(team) {
  const { picks, at } = chosenStarters(team);
  const away = (p, pos) => { const q = at.get(spotKey(p.id, pos)); return !!q && q !== pos; };
  const score = (p, pos) => overall(p, pos) - (away(p, pos) ? 1000 : 0);
  const d = {};
  for (const pos of POSITIONS) d[pos] = [];
  const healthy = team.roster.filter((p) => !p.inj);
  for (const p of healthy) (d[p.pos] || (d[p.pos] = [])).push(p);
  for (const pos of POSITIONS) d[pos].sort((a, b) => score(b, pos) - score(a, pos));
  const starting = new Set();
  for (const pos of POSITIONS) {
    const chosen = (picks[pos] || []).filter(Boolean);
    const rest = d[pos].filter((p) => !chosen.includes(p) && !away(p, pos));
    for (const p of rest.slice(0, STARTERS[pos] - chosen.length)) starting.add(p.id + SIDE_OF[pos]);
  }
  const extra = {};
  for (const p of healthy) for (const pos of positionsOf(p).slice(1)) {
    const busy = starting.has(p.id + SIDE_OF[pos]) || away(p, pos);
    (extra[pos] || (extra[pos] = [])).push({ p, s: overall(p, pos) - (busy ? 1000 : 0) });
  }
  for (const pos in extra) {
    const list = d[pos].map((p) => ({ p, s: score(p, pos) })).concat(extra[pos]);
    list.sort((a, b) => b.s - a.s);
    d[pos] = list.map((x) => x.p);
  }
  for (const pos in picks) {
    if (!picks[pos].some(Boolean)) continue;
    const list = d[pos].filter((p) => !picks[pos].includes(p));
    picks[pos].forEach((p, i) => { if (p) list.splice(i, 0, p); });
    d[pos] = list;
  }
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
  let pos = "";
  const avg = (arr, n) => {
    const s = arr.slice(0, n);
    return s.length ? s.reduce((a, p) => a + overall(p, pos), 0) / s.length : 50;
  };
  const at = (q, n) => { pos = q; return avg(d[q], n); };
  const qb = at("QB", 1), rb = at("RB", 1), wr = at("WR", 3), te = at("TE", 1), ol = at("OL", 5);
  const dl = at("DL", 4), lb = at("LB", 3), cb = at("CB", 3), s = at("S", 2), k = at("K", 1), p = at("P", 1);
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
