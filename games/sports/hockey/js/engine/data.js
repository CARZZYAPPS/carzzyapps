// League data: the 16 CHL (Carzzy Hockey League) clubs, player ratings, rosters and lines.
import { mulberry32, gauss, pick, clamp, hashString } from "../../../football/js/engine/util.js";

// ---------------------------------------------------------------- the rink, in yards
// An NHL sheet (200 x 85 feet) with everything but the nets and creases SCALE times bigger: at true size the ice
// felt cramped, because the players are drawn and move a little larger than life.
export const SCALE = 1.4;
// face-offs, in seconds: how long the puck falls, and how long after the drop a draw still counts
export const DROP_FALL = 0.36, DRAW_WINDOW = 0.8;
// Behind the goal line a goalie may only play the puck inside the trapezoid: half its width there, at this distance from center.
export const TRAP = [3.67, 4.67];
export const trapWidth = (z) => TRAP[0] + (TRAP[1] - TRAP[0]) * (Math.abs(z) - RINK.GOAL) / (RINK.L - RINK.GOAL);
export const DEKE_TIME = 0.6;   // seconds a deke takes
// how far over the stick is: 0 to 1 and back to 0, positive to his left
export const dekeCut = (b) => (b.dekeT > 0 ? Math.sin((1 - b.dekeT / DEKE_TIME) * Math.PI) * b.dekeDir : 0);
// ---------------------------------------------------------------- goal celebrations
// After a goal the scorer celebrates for CELLY seconds, then his line skates past the bench for fist bumps for BUMPS more.
export const CELLY = 3.6, BUMPS = 3.7;
// where the bench players sit (their middle, along the boards) and how far apart
export const BENCH_Z = 6, BENCH_GAP = 1.25;
// go: how he moves meanwhile (see celebrate in match.js). The poses are in render/cellies.js, by place in this list, so only add at the end.
// name: what the settings call it.
export const CELLIES = [
  { id: "arms", name: "Arms up", go: "curve" }, { id: "pump", name: "Fist pump on one knee", go: "slide" }, { id: "kneeslide", name: "Knee slide", go: "slide" }, { id: "bow", name: "Archer", go: "glide" }, { id: "ear", name: "Can't hear you", go: "curve" }, { id: "ride", name: "Ride the stick", go: "curve" },
  { id: "guitar", name: "Air guitar", go: "glide" }, { id: "sword", name: "Sword fighter", go: "glide" }, { id: "glass", name: "Jump into the glass", go: "glass" }, { id: "plane", name: "Airplane", go: "curve" }, { id: "point", name: "Point to the sky", go: "glide" }, { id: "salute", name: "Salute the fans", go: "glide" },
];
export const FISTS = 12, HUG = 13;               // only teammates do these two
export const MATE_CELLIES = [0, 10, FISTS];

export const DEKE_REACH = 1.5;  // how far to the side the stick takes the puck
// He carries it out to the side of his stick, where it isn't hidden behind him. A deke (cut) starts from closer in.
export const carrySide = (cut = 0) => 0.6 - 0.38 * Math.abs(cut);
export const NHL = { L: 33.33, W: 14.17, GOAL: 29.67, BLUE: 8.33 };
export const RINK = {
  GLASS_H: 2.75, END_GLASS_H: 3.95, NET_TOP: 8.6,   // the glass is higher behind the goals and around the corners; NET_TOP: how high the netting over it goes
  L: NHL.L * SCALE,         // center to the end boards
  W: NHL.W * SCALE,         // center to the side boards
  R: 9.33 * SCALE,          // corner radius
  GOAL: NHL.GOAL * SCALE,   // center to the goal line
  BLUE: NHL.BLUE * SCALE,   // center to a blue line
  NET_W: 1.0,    // half the goal's width
  NET_H: 1.33,   // the crossbar
  NET_D: 1.2,    // how deep the net is
  DOT_X: 7.33 * SCALE,      // face-off dots
  DOT_Z: 23.0 * SCALE,
  NDOT_Z: 6.67 * SCALE,
  CIRCLE: 5 * SCALE,
  CREASE: 2,
};
// How far behind the goal line the netting is at a height: it slopes down from the back of the crossbar's roof.
export const netDepth = (y) => { const top = RINK.NET_D * 0.45; return top + (RINK.NET_D - top) * Math.sin(Math.min(1, Math.max(0, 1 - y / RINK.NET_H)) * Math.PI / 2); };

// style: how the CPU plays (shoot, hit, forecheck: 0 to 1). quality: how strong the roster is.
export const TEAMS = [
  { id: "BOS", city: "Boston", name: "Minutemen", primary: "#14284b", secondary: "#e8b93c", accent: "#c62334", div: "East", logo: { shape: "none", emblem: "minuteman" }, style: { shoot: 0.5, hit: 0.7, fore: 0.6 }, quality: 3 },
  { id: "NYC", city: "New York", name: "Gorillas", primary: "#45277a", secondary: "#c3c7d3", accent: "#ffc83d", div: "East", logo: { shape: "none", emblem: "gorilla" }, style: { shoot: 0.6, hit: 0.4, fore: 0.5 }, quality: 2 },
  { id: "MTL", city: "Montreal", name: "Lynx", primary: "#6e1a33", secondary: "#f3e6cf", accent: "#e0a43c", div: "East", logo: { shape: "none", emblem: "lynx" }, style: { shoot: 0.45, hit: 0.35, fore: 0.6 }, quality: 1 },
  { id: "TOR", city: "Toronto", name: "Night Owls", primary: "#1746a2", secondary: "#e6eefc", accent: "#ffc62e", div: "East", logo: { shape: "none", emblem: "owl" }, style: { shoot: 0.65, hit: 0.35, fore: 0.55 }, quality: 4 },
  { id: "DET", city: "Detroit", name: "Rhinos", primary: "#a3141c", secondary: "#d9dde2", accent: "#1a1a1a", div: "East", logo: { shape: "none", emblem: "rhino" }, style: { shoot: 0.5, hit: 0.5, fore: 0.5 }, quality: -1 },
  { id: "MIA", city: "Miami", name: "Gladers", primary: "#1f4fc8", secondary: "#d3ad4e", accent: "#ffffff", div: "East", logo: { shape: "none", emblem: "upload", url: "/games/sports/hockey/img/miami-gladers.png" }, style: { shoot: 0.6, hit: 0.65, fore: 0.75 }, quality: 2 },
  { id: "BUF", city: "Buffalo", name: "Blizzard", primary: "#1d2733", secondary: "#7fd0f5", accent: "#ffffff", div: "East", logo: { shape: "none", emblem: "blizzard" }, style: { shoot: 0.45, hit: 0.85, fore: 0.6 }, quality: -3 },
  { id: "WSH", city: "Washington", name: "Skyhawks", primary: "#1b2f57", secondary: "#d7263d", accent: "#ffffff", div: "East", logo: { shape: "shield", emblem: "hawk" }, style: { shoot: 0.7, hit: 0.6, fore: 0.45 }, quality: 0 },
  { id: "CHI", city: "Chicago", name: "Reapers", primary: "#1c1c1f", secondary: "#c9ccd2", accent: "#d0142c", div: "West", logo: { shape: "none", emblem: "reaper" }, style: { shoot: 0.55, hit: 0.4, fore: 0.65 }, quality: 1 },
  { id: "MIN", city: "Minnesota", name: "Lumberjacks", primary: "#1f5132", secondary: "#f1ead8", accent: "#c8372d", div: "West", logo: { shape: "shield", emblem: "lumberjack" }, style: { shoot: 0.45, hit: 0.55, fore: 0.45 }, quality: 0 },
  { id: "COL", city: "Colorado", name: "Yetis", primary: "#2c7fb8", secondary: "#f2f8fc", accent: "#12294a", div: "West", logo: { shape: "none", emblem: "yeti" }, style: { shoot: 0.6, hit: 0.45, fore: 0.7 }, quality: 4 },
  { id: "VAN", city: "Vancouver", name: "Tides", primary: "#04364a", secondary: "#64ccc5", accent: "#dafffb", div: "West", logo: { shape: "circle", emblem: "wave" }, style: { shoot: 0.5, hit: 0.35, fore: 0.5 }, quality: -2 },
  { id: "SEA", city: "Seattle", name: "Steelheads", primary: "#3b4a57", secondary: "#a6e22e", accent: "#ffffff", div: "West", logo: { shape: "hex", emblem: "steelhead" }, style: { shoot: 0.5, hit: 0.5, fore: 0.6 }, quality: -1 },
  { id: "EDM", city: "Edmonton", name: "Polar Bears", primary: "#e2591b", secondary: "#f4f7fb", accent: "#11305f", div: "West", logo: { shape: "none", emblem: "polar" }, style: { shoot: 0.7, hit: 0.45, fore: 0.6 }, quality: 3 },
  { id: "CGY", city: "Calgary", name: "Mustangs", primary: "#c8402a", secondary: "#fbd14b", accent: "#2b1a12", div: "West", logo: { shape: "none", emblem: "stallion" }, style: { shoot: 0.5, hit: 0.7, fore: 0.55 }, quality: 0 },
  { id: "LA", city: "Los Angeles", name: "Flares", primary: "#111111", secondary: "#ff9f1c", accent: "#ffffff", div: "West", logo: { shape: "shield", emblem: "flame" }, style: { shoot: 0.55, hit: 0.5, fore: 0.4 }, quality: 2 },
];

// A season keeps a copy of every club. This gives clubs in an older one the names, colors and logos above,
// but leaves the ones the player changed.
export function refreshClubs(L) {
  for (const T of L?.teams || []) {
    const d = !T.custom && TEAMS.find((t) => t.id === T.id);
    if (d) Object.assign(T, { city: d.city, name: d.name, primary: d.primary, secondary: d.secondary, accent: d.accent, logo: { ...d.logo } });
  }
  for (const T of L?.teams || []) T.letters ||= lettersOf(T);      // seasons from before there were captains
  return L;
}

const FIRST = [
  "Aaron", "Adam", "Alex", "Anders", "Andrei", "Anton", "Artem", "Austin", "Ben", "Blake", "Brady", "Brock", "Cale", "Caleb", "Carter", "Charlie", "Cody", "Cole", "Colton", "Connor",
  "Dante", "Darnell", "Dawson", "Derek", "Devon", "Dmitri", "Drew", "Dylan", "Eli", "Elias", "Emil", "Erik", "Ethan", "Evan", "Felix", "Filip", "Finn", "Gabe", "Garrett", "Grant",
  "Gustav", "Hampus", "Henrik", "Hudson", "Hunter", "Ilya", "Isaac", "Jack", "Jake", "Jakub", "Jalen", "Jamie", "Jari", "Jesse", "Joel", "Jonas", "Jordan", "Josh", "Kai", "Keegan",
  "Kevin", "Kirill", "Lars", "Leo", "Liam", "Logan", "Lucas", "Luke", "Marcus", "Marek", "Mason", "Mathieu", "Matt", "Max", "Mikael", "Miles", "Nate", "Nick", "Nico", "Nikita",
  "Noah", "Nolan", "Oliver", "Oskar", "Owen", "Parker", "Patrik", "Pavel", "Pierre", "Quinn", "Reid", "Riley", "Roman", "Ryan", "Sam", "Sean", "Sebastian", "Sergei", "Shane", "Simon",
  "Theo", "Tomas", "Trevor", "Tristan", "Ty", "Tyler", "Viktor", "Wes", "Will", "Wyatt", "Xavier", "Yuri", "Zach",
];
export const LAST_NAMES = [
  "Adair", "Ahlberg", "Allard", "Andersson", "Archer", "Bauer", "Beaulieu", "Belanger", "Berg", "Bishop", "Blackburn", "Bouchard", "Boyd", "Brandt", "Brennan", "Burke", "Callahan", "Cameron", "Carlsen", "Carver",
  "Chartier", "Clarke", "Cooper", "Cote", "Crawford", "Cross", "Dahl", "Dalton", "Davies", "Delisle", "Desjardins", "Donnelly", "Doyle", "Dubois", "Dvorak", "Ekman", "Ellis", "Eriksen", "Fletcher", "Fedorenko",
  "Fisher", "Fontaine", "Forsyth", "Fraser", "Gagne", "Gallagher", "Gibson", "Granger", "Grant", "Hagen", "Halvorsen", "Harper", "Hawkins", "Hayes", "Hedberg", "Holm", "Horvath", "Hughes", "Ivanenko", "Jansen",
  "Johansen", "Karlsson", "Keller", "Kelly", "Kovar", "Kowalski", "Kozlov", "Lachance", "Lafleche", "Lambert", "Larsen", "Lavoie", "Leclair", "Lehtinen", "Lindgren", "Lund", "Lyons", "MacLean", "Maddox", "Makela",
  "Marchuk", "Martel", "McBride", "McCall", "McGrath", "McKay", "Mercier", "Miller", "Moreau", "Morgan", "Murphy", "Nash", "Nielsen", "Nordin", "Novak", "Nyberg", "Okafor", "Olsen", "Orlov", "Paquette",
  "Parks", "Pearson", "Pelletier", "Petrenko", "Pospisil", "Prince", "Quinn", "Reeves", "Renaud", "Robson", "Roy", "Rusk", "Salo", "Savard", "Schmidt", "Shaw", "Sinclair", "Sokolov", "Stone", "Strand",
  "Sutter", "Svoboda", "Tanner", "Thibault", "Tremblay", "Turner", "Vance", "Vasko", "Virtanen", "Volkov", "Walker", "Ward", "Weber", "West", "Whitaker", "Winters", "Wolfe", "Yates", "Zeman", "Zimmer",
];

export const POSITIONS = ["C", "LW", "RW", "D", "G"];
export const POS_NAMES = { C: "Center", LW: "Left wing", RW: "Right wing", D: "Defense", G: "Goalie" };
export const ROSTER_COUNTS = { C: 5, LW: 5, RW: 5, D: 7, G: 2 };
export const ATTRS = ["spd", "acl", "agi", "hnd", "pas", "shp", "sha", "chk", "str", "def", "fo", "sta", "ref", "glv", "blk", "reb"];
export const ATTR_NAMES = {
  spd: "Speed", acl: "Acceleration", agi: "Agility", hnd: "Stickhandling", pas: "Passing", shp: "Shot Power", sha: "Shot Accuracy", chk: "Checking",
  str: "Strength", def: "Defense", fo: "Face-offs", sta: "Endurance", ref: "Reflexes", glv: "Glove", blk: "Blocker", reb: "Rebound Control",
};
// Average ratings by position (the generator adds noise and team quality).
export const BASE = {
  C: { spd: 77, acl: 78, agi: 77, hnd: 77, pas: 78, shp: 73, sha: 75, chk: 62, str: 68, def: 66, fo: 76, sta: 80, ref: 20, glv: 20, blk: 20, reb: 20 },
  LW: { spd: 79, acl: 79, agi: 77, hnd: 77, pas: 73, shp: 77, sha: 77, chk: 67, str: 71, def: 62, fo: 46, sta: 79, ref: 20, glv: 20, blk: 20, reb: 20 },
  RW: { spd: 79, acl: 79, agi: 77, hnd: 77, pas: 73, shp: 77, sha: 77, chk: 67, str: 71, def: 62, fo: 46, sta: 79, ref: 20, glv: 20, blk: 20, reb: 20 },
  D: { spd: 73, acl: 73, agi: 72, hnd: 67, pas: 74, shp: 77, sha: 65, chk: 77, str: 78, def: 79, fo: 30, sta: 83, ref: 20, glv: 20, blk: 20, reb: 20 },
  G: { spd: 45, acl: 60, agi: 78, hnd: 40, pas: 55, shp: 40, sha: 35, chk: 30, str: 66, def: 40, fo: 20, sta: 85, ref: 79, glv: 78, blk: 78, reb: 76 },
};
// What each position's overall is made of.
export const KEY_ATTRS = {
  C: { spd: 2, acl: 1.5, agi: 1.5, hnd: 3, pas: 3, shp: 1.5, sha: 2.5, def: 1.5, fo: 1.5, str: 1, chk: 0.5 },
  LW: { spd: 2.5, acl: 1.5, agi: 1.5, hnd: 3, pas: 2, shp: 2.2, sha: 3, chk: 1.2, str: 1, def: 1 },
  RW: { spd: 2.5, acl: 1.5, agi: 1.5, hnd: 3, pas: 2, shp: 2.2, sha: 3, chk: 1.2, str: 1, def: 1 },
  D: { spd: 1.8, acl: 1.2, agi: 1.2, hnd: 1, pas: 2.2, shp: 1.2, chk: 2.5, str: 2, def: 4 },
  G: { ref: 4, glv: 2.5, blk: 2.5, agi: 2.5, reb: 2 },
};

export const DIFFICULTIES = [
  { id: 0, name: "Rookie", desc: "Relaxed. The CPU skates slower and its goalie gives up more.", spd: 0.9, think: 0.34, poke: 0.45, aim: 0.75, goalie: -0.055, foe: 0.3 },
  { id: 1, name: "Pro", desc: "A fair game for most players.", spd: 0.96, think: 0.22, poke: 0.75, aim: 0.95, goalie: -0.012, foe: 0.22 },
  { id: 2, name: "All-Star", desc: "Quick, smart and hard to beat.", spd: 1.0, think: 0.15, poke: 1.05, aim: 1.1, goalie: 0.012, foe: 0.15 },
  { id: 3, name: "Legend", desc: "Unlocks at coach level 4. No mistakes allowed.", spd: 1.04, think: 0.1, poke: 1.35, aim: 1.3, goalie: 0.032, foe: 0.1 },
];

// Star skills: a boost the best players carry in every game.
export const STARS = {
  sniper: { name: "Sniper", desc: "Shots go right where they're aimed", icon: "target" },
  cannon: { name: "Cannon", desc: "The hardest shot in the league", icon: "bolt" },
  dangler: { name: "Dangler", desc: "Dekes beat almost anyone", icon: "gem" },
  playmaker: { name: "Playmaker", desc: "Passes get through traffic", icon: "flip" },
  jets: { name: "Jets", desc: "Extra top speed in open ice", icon: "flame" },
  wrecker: { name: "Wrecking Ball", desc: "Checks knock people flat", icon: "shield" },
  thief: { name: "Pickpocket", desc: "Poke checks win the puck", icon: "star" },
  wall: { name: "Brick Wall", desc: "Reaches shots nobody else can", icon: "castle" },
};
const STAR_FROM = { C: { playmaker: "pas", dangler: "hnd", sniper: "sha", jets: "spd" }, LW: { sniper: "sha", dangler: "hnd", jets: "spd", cannon: "shp" }, RW: { sniper: "sha", cannon: "shp", dangler: "hnd", jets: "spd" }, D: { thief: "def", wrecker: "chk", cannon: "shp", playmaker: "pas" }, G: { wall: "ref" } };
export const STAR_OVR = 86;
export function starOf(p) {
  if (!p || overall(p) < STAR_OVR) return null;
  if (p.star && STAR_FROM[p.pos]?.[p.star]) return p.star;
  let best = null, v = -1;
  for (const [id, a] of Object.entries(STAR_FROM[p.pos] || {})) {
    const s = p.r[a] - (BASE[p.pos][a] || 60);
    if (s > v) { v = s; best = id; }
  }
  return best;
}

let serial = 1;
export function setPlayerSerial(n) { serial = Math.max(serial, n | 0); }

export function overall(p) {
  const K = KEY_ATTRS[p.pos] || KEY_ATTRS.C;
  let s = 0, w = 0;
  for (const k in K) { s += (p.r[k] || 40) * K[k]; w += K[k]; }
  return Math.round(clamp(s / w, 30, 99));
}

export function makePlayer(rng, pos, level = 0, { age = null, id = null } = {}) {
  const base = BASE[pos];
  const a = age ?? clamp(Math.round(26 + gauss(rng) * 4.4), 18, 38);
  const g = level + gauss(rng) * 1.6;
  const r = {};
  for (const k of ATTRS) r[k] = Math.round(clamp(base[k] < 50 ? base[k] + gauss(rng) * 4 : base[k] + g + gauss(rng) * 4.6, 15, 99));
  const p = { id: id || `p${serial++}`, first: pick(rng, FIRST), last: pick(rng, LAST_NAMES), pos, num: 0, age: a, r, hand: rng() < 0.62 ? "L" : "R", xp: 0, lvl: 1, sp: 0, inj: 0 };
  const o = overall(p);
  p.pot = Math.round(clamp(o + Math.max(0, (25 - a) * 1.6) + Math.abs(gauss(rng)) * 4, o, 99));
  return p;
}

export function assignNumbers(roster, rng) {
  const used = new Set(roster.filter((p) => p.num).map((p) => p.num));
  for (const p of roster) {
    if (p.num) continue;
    let n;
    do {
      n = p.pos === "G" ? pick(rng, [1, 30, 31, 32, 33, 34, 35, 37, 40, 41, 70, 72]) : p.pos === "D" ? 2 + Math.floor(rng() * 56) : 8 + Math.floor(rng() * 90);
    } while (used.has(n) && used.size < 95);
    p.num = n;
    used.add(n);
  }
}

// How good each spot on the depth chart is, best first.
const DEPTH = { C: [8, 4, -1, -5, -9], LW: [7, 3, -2, -6, -9], RW: [7, 3, -2, -6, -9], D: [6, 4, 1, -1, -4, -6, -9], G: [5, -6] };

// A team ready to play: { ...club, abbr, roster }. The same club always gets the same players.
export function makeTeam(def, salt = 0) {
  const rng = mulberry32(hashString(`hockey-${def.id}-${salt}`));
  const roster = [];
  for (const pos of POSITIONS) {
    for (let i = 0; i < ROSTER_COUNTS[pos]; i++) roster.push(makePlayer(rng, pos, (def.quality || 0) * 0.8 + DEPTH[pos][i], { id: `${def.id}${salt || ""}_${pos}${i}` }));
  }
  assignNumbers(roster, rng);
  return { ...def, abbr: def.abbr || def.id, logo: def.logo ? { ...def.logo } : undefined, style: { ...(def.style || { shoot: 0.5, hit: 0.5, fore: 0.5 }) }, roster };
}

export const fullName = (p) => `${p.first} ${p.last}`;
export const shortName = (p) => `${p.first[0]}. ${p.last}`;

// ---------------------------------------------------------------- captains
// Every team has a captain (C) and two alternates (A), never a goalie. T.letters: { C: id, A: [id, id] }, if they were
// picked. Whoever isn't there anymore is replaced by the best leader left: good, and experienced.
const leads = (p) => overall(p) + Math.min(p.age, 34) * 0.7;
export const LETTER_NAMES = { C: "Captain", A: "Alternate captain" };
export function lettersOf(T) {
  const can = (T.roster || []).filter((p) => p.pos !== "G").sort((a, b) => leads(b) - leads(a)), A = Array.isArray(T.letters?.A) ? T.letters.A : [], ids = [];
  for (const want of [T.letters?.C, A[0], A[1]]) ids.push(can.find((p) => p.id === want && !ids.includes(p.id))?.id ?? null);
  for (let i = 0; i < 3; i++) ids[i] ??= can.find((p) => !ids.includes(p.id))?.id ?? null;
  return { C: ids[0], A: ids.slice(1) };
}
// "C", "A" or "".
export function letterOf(T, p) { const l = lettersOf(T); return !p ? "" : l.C === p.id ? "C" : l.A.includes(p.id) ? "A" : ""; }
// spot: 0 is the captain, 1 and 2 the alternates. Someone who had another letter trades it with whoever had this one.
export function setLetter(T, spot, pid) {
  const l = lettersOf(T), ids = [l.C, ...l.A], was = ids.indexOf(pid);
  if (!T.roster.some((p) => p.id === pid && p.pos !== "G")) return;
  if (was >= 0) ids[was] = ids[spot];
  ids[spot] = pid;
  T.letters = { C: ids[0], A: ids.slice(1) };
}

// ---------------------------------------------------------------- lines
// T.lineup (if set by the coach) holds player ids: { LW: [4], C: [4], RW: [4], D: [6], G: [2] }.
// Injured or missing players are replaced by the best one left at (or near) the spot.
const SPOTS = { LW: 4, C: 4, RW: 4, D: 6, G: 2 };
const NEAR = { LW: ["LW", "RW", "C", "D"], RW: ["RW", "LW", "C", "D"], C: ["C", "LW", "RW", "D"], D: ["D", "C", "LW", "RW"], G: ["G"] };
export function lineupOf(T) {
  const fit = T.roster.filter((p) => !p.inj);
  const by = new Map(fit.map((p) => [p.id, p]));
  const used = new Set(), out = {};
  for (const pos in SPOTS) {
    out[pos] = Array(SPOTS[pos]).fill(null);
    (T.lineup?.[pos] || []).slice(0, SPOTS[pos]).forEach((id, i) => { const p = by.get(id); if (p && !used.has(p)) { out[pos][i] = p; used.add(p); } });
  }
  for (const near of [1, 4]) for (const pos in SPOTS) {
    for (let i = 0; i < SPOTS[pos]; i++) {
      if (out[pos][i]) continue;
      const list = fit.filter((p) => !used.has(p) && NEAR[pos].slice(0, near).includes(p.pos)).sort((a, b) => NEAR[pos].indexOf(a.pos) - NEAR[pos].indexOf(b.pos) || overall(b) - overall(a));
      if (list[0]) { out[pos][i] = list[0]; used.add(list[0]); }
    }
  }
  // a badly thinned roster: play injured or tired players rather than nobody
  for (const pos in SPOTS) for (let i = 0; i < SPOTS[pos]; i++) out[pos][i] ||= out[pos].find(Boolean) || T.roster.find((p) => p.pos === pos) || T.roster[0];
  return out;
}

export function teamRatings(T) {
  const L = lineupOf(T);
  const avg = (list, w) => { let s = 0, t = 0; list.forEach((p, i) => { s += overall(p) * w[i]; t += w[i]; }); return s / t; };
  const W4 = [4, 3, 2, 1], W6 = [3, 3, 2, 2, 1, 1];
  const off = (avg(L.C, W4) + avg(L.LW, W4) + avg(L.RW, W4)) / 3;
  const def = avg(L.D, W6);
  const gl = overall(L.G[0]);
  return { off: Math.round(off), def: Math.round(def), gl, ovr: Math.round(off * 0.45 + def * 0.27 + gl * 0.28) };
}

// Best shooters first, for the shootout.
export function shooters(T) {
  const L = lineupOf(T);
  const all = [...new Set([...L.C, ...L.LW, ...L.RW, ...L.D])];
  return all.sort((a, b) => (b.r.sha + b.r.hnd) - (a.r.sha + a.r.hnd));
}
