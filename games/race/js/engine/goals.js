// What there is to go for once every car and map is yours: driver levels, medals, the Hyper rivals and three new challenges
// every day. All of it is in the profile (engine/profile.js) and none of it makes a car faster.
import { MAPS, diffById, mapById } from "./data.js";
import { rng } from "./util.js";

// ---------- Driver level ----------
// From every coin ever earned, so nothing spent is lost. It never ends.
const STEP = 500, BEND = 1.75;
export const coinsFor = (level) => Math.round(STEP * (level - 1) ** BEND);        // earned in all to get there
export const levelOf = (earned) => { let n = Math.max(1, Math.floor((earned / STEP) ** (1 / BEND)) + 1); while (coinsFor(n + 1) <= earned) n++; while (n > 1 && coinsFor(n) > earned) n--; return n; };
export const levelPrize = (level) => 200 + 40 * level;
const TITLES = [[1, "Rookie"], [5, "Club racer"], [10, "Street racer"], [16, "Semi-pro"], [24, "Pro"], [34, "Expert"], [45, "Ace"], [60, "Champion"], [80, "Icon"], [100, "Hyper legend"]];
export const titleOf = (level) => TITLES.findLast(([n]) => level >= n)[1];
export const nextTitle = (level) => TITLES.find(([n]) => n > level) || null;
// Pays for each level reached since the last time. Returns null or { from, to, prize, title (if it's new) }.
export function levelUp(p) {
  const from = p.level, to = levelOf(p.earned);
  if (to <= from) return null;
  let prize = 0;
  for (let n = from + 1; n <= to; n++) prize += levelPrize(n);
  p.coins += prize; p.level = to;
  return { from, to, prize, title: titleOf(to) !== titleOf(from) ? titleOf(to) : null };
}

// ---------- Medals ----------
// For your best lap, or your whole time on a trip. The last one takes the best car, all its upgrades and nitro.
export const MEDALS = [
  { name: "Bronze", color: "#c98a4b", prize: 250 }, { name: "Silver", color: "#c3ccd6", prize: 500 }, { name: "Gold", color: "#ffc72e", prize: 1000 }, { name: "Hyper", color: "#59c8ff", prize: 2500 },
];
const TIMES = {
  speedway: [19.6, 18, 16.6, 15.9], palm: [32, 29.5, 27.4, 25.9], pine: [37.5, 35, 32.5, 30.7], canyon: [40, 37, 33.9, 32], airport: [95, 88.5, 82.5, 79],
  neon: [39.5, 36.5, 33.4, 31.7], frost: [43.7, 40.5, 37.2, 36], cape: [140, 129.5, 120, 115.5], star: [59, 53, 48.3, 45.9],
};
export const medalTimes = (mapId) => TIMES[mapId];
export const medalOf = (mapId, time) => (time == null ? 0 : TIMES[mapId].filter((t) => time <= t).length);      // how many of the four
export function newMedals(p, mapId) {
  const had = p.medals[mapId] || 0, now = medalOf(mapId, p.bests[mapId]?.lap);
  if (now <= had) return null;
  let prize = 0;
  for (let i = had; i < now; i++) prize += Math.round(MEDALS[i].prize * mapById(mapId).pay);
  p.medals[mapId] = now; p.coins += prize; p.earned += prize;
  return { medal: MEDALS[now - 1], prize };
}
export const medalCount = (p) => Object.values(p.medals).reduce((a, n) => a + n, 0);
export const ALL_MEDALS = MAPS.length * MEDALS.length;

// ---------- Hyper ----------
// Opens on a map once you've won there on Hard. Every win makes its rivals faster, for good, up to level HYPER_FULL. From then on they're
// as fast as the best car with every upgrade can still beat (HYPER_TOP, their rating there), because nobody can upgrade past that:
// the level goes on counting wins, and winning pays more.
export const HYPER_FULL = 10;
const HYPER_TOP = { speedway: [36, 75], palm: [40, 79], pine: [46, 83], canyon: [58, 82], airport: [61, 79], neon: [70, 83], frost: [79, 84], cape: [81, 86], star: [85, 88] };
export const hyperOpen = (p, mapId) => p.bests[mapId]?.place?.hard === 1 || (p.hyper[mapId] || 0) > 0;
export const hyperLevel = (p, mapId) => (p.hyper[mapId] || 0) + 1;       // the one to beat next
export function hyperDiff(n, mapId) {
  const k = Math.min(1, (n - 1) / (HYPER_FULL - 1)), [from, top] = HYPER_TOP[mapId];
  return { ...diffById("hyper"), name: `Hyper ${n}`, level: n, full: n >= HYPER_FULL, rivals: Math.round(from + (top - from) * k) - mapById(mapId).rivals, skill: 0.98 + 0.02 * k, pay: Math.min(4, 1.9 + n * 0.1), most: 112 };
}
export const hyperBest = (p) => Math.max(0, ...Object.values(p.hyper));
// The difficulty to race at, for a map.
export const diffFor = (p, mapId, id = p.diff) => (id === "hyper" ? (hyperOpen(p, mapId) ? hyperDiff(hyperLevel(p, mapId), mapId) : diffById("hard")) : diffById(id));

// ---------- Every day ----------
const pad = (n) => String(n).padStart(2, "0");
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayBefore = (day) => { const [y, m, d] = day.split("-").map(Number); return dayOf(new Date(y, m - 1, d - 1, 12)); };
// what a finished race adds to each. f: { map, diff, place, coins, drift, air }
export const TASKS = {
  races: { text: (t) => `Finish ${t.goal} races`, add: () => 1 },
  podium: { text: (t) => `Finish in the top 3 in ${t.goal} races`, add: (f) => (f.place <= 3 ? 1 : 0) },
  coins: { text: (t) => `Pick up ${t.goal} coins on the road`, add: (f) => f.coins },
  drift: { text: (t) => `Drift for ${t.goal} seconds`, add: (f) => f.drift },
  air: { text: (t) => `Spend ${t.goal} seconds in the air`, add: (f) => f.air },
  wins: { text: (t) => `Win ${t.goal} races`, add: (f) => (f.place === 1 ? 1 : 0) },
  map: { text: (t) => `Win on ${mapById(t.map).name}`, add: (f, t) => (f.place === 1 && f.map === t.map ? 1 : 0) },
  hard: { text: () => "Win on Hard or Hyper", add: (f) => (f.place === 1 && (f.diff === "hard" || f.diff === "hyper") ? 1 : 0) },
};
export const taskText = (t) => TASKS[t.kind].text(t);
export const dayPrize = (p) => 300 + 60 * p.level;                                       // for each
export const streakPrize = (p, streak) => Math.round(dayPrize(p) * (1 + 0.5 * Math.min(7, streak)));   // for all three
export const STREAK_PAINT = 7;      // days in a row for the paint that can't be bought

// Today's challenges, made new when the day changes. maps: the ones he can race on.
export function today(p, maps, day = dayOf()) {
  if (p.daily.day === day) return p.daily;
  let seed = 0; for (const c of day) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const r = rng(seed), one = (list) => list[r.int(0, list.length - 1)], last = p.daily.last, streak = last === dayBefore(day) || last === day ? p.daily.streak : 0;
  const tasks = [
    one([{ kind: "races", goal: 3 }, { kind: "podium", goal: 2 }, { kind: "coins", goal: 120 }]),
    one([{ kind: "drift", goal: 25 }, { kind: "air", goal: 8 }, { kind: "wins", goal: 2 }]),
    one([{ kind: "map", goal: 1, map: one(maps) }, { kind: "map", goal: 1, map: one(maps) }, { kind: "hard", goal: 1 }]),
  ].map((t) => ({ ...t, have: 0, done: false }));
  p.daily = { day, tasks, streak, last, best: p.daily.best };
  return p.daily;
}
export const streakNow = (p, day = dayOf()) => (p.daily.last === day || p.daily.last === dayBefore(day) ? p.daily.streak : 0);
// Counts a finished race. Returns what it finished: [{ text, prize }], and the streak if that was all three.
export function countDay(p, maps, f, day = dayOf()) {
  const D = today(p, maps, day), done = [];
  for (const t of D.tasks) {
    if (t.done) continue;
    t.have = Math.min(t.goal, t.have + TASKS[t.kind].add(f, t));
    if (t.have < t.goal) continue;
    t.done = true;
    const prize = dayPrize(p); p.coins += prize; p.earned += prize;
    done.push({ text: taskText(t), prize });
  }
  let streak = null;
  if (done.length && D.tasks.every((t) => t.done) && D.last !== day) {
    D.streak = (D.last === dayBefore(day) ? D.streak : 0) + 1; D.last = day; D.best = Math.max(D.best, D.streak);
    const prize = streakPrize(p, D.streak), paint = D.streak >= STREAK_PAINT && !p.owned.includes("paint:sunrise");
    p.coins += prize; p.earned += prize; if (paint) p.owned.push("paint:sunrise");
    streak = { days: D.streak, prize, paint };
  }
  return { done, streak };
}
