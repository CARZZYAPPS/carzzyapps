// A race's score: what it's worth on the leaderboard and for Carzzy XP. Used by the page (to show it) and by the server
// (worker/race.js), which works it out again itself, so change the scoring here only.
//
//   (place + coins + time, up to 1,000 each) x the map x the difficulty
//
// Online races earn XP by it but don't count for the leaderboard or a personal best: the cars there can be equal or lent.
import { MAPS, mapById } from "./data.js";
import { HYPER_FULL, hyperOpen, medalTimes } from "./goals.js";
import { hasMap } from "./profile.js";

export const PLACE_POINTS = [1000, 650, 450, 300, 200, 100];
// Later maps are worth more, always in the order of MAPS.
export const MAP_WORTH = { speedway: 1, palm: 1.2, pine: 1.4, canyon: 1.7, airport: 2, neon: 2.3, frost: 2.6, cape: 3, star: 3.5 };
const DIFF_WORTH = { easy: 0.7, normal: 1, hard: 1.5 };
// Hyper is worth more with each level, as long as its rivals get faster.
export const diffWorth = (id, level = 1) => (id === "hyper" ? Math.round(160 + 4 * Math.min(HYPER_FULL, Math.max(1, level))) / 100 : DIFF_WORTH[id]);

// The whole race's time for no points and for all 1,000, from the map's medal times (a lap's, or a trip's whole time).
export function timeRange(map) { const t = medalTimes(map.id); return { slow: t[0] * 1.3 * map.laps, fast: t[3] * map.laps }; }

// place: 1 to 6. coins: how much of what was on the road was picked up, 0 to 1. time: the whole race, in seconds.
// racers: how many were in it (fewer make a place worth less).
export function raceScore({ mapId, diffId, level, place, coins, time, racers = 6 }) {
  const map = mapById(mapId), { slow, fast } = timeRange(map), unit = (v) => Math.max(0, Math.min(1, v));
  const forPlace = Math.round(PLACE_POINTS[place - 1] * (racers < 6 ? 0.4 + racers * 0.1 : 1)), forCoins = Math.round(1000 * unit(coins)), forTime = Math.round(1000 * unit((slow - time) / (slow - fast)));
  const mapX = MAP_WORTH[map.id], diffX = diffWorth(diffId, level);
  return { place: forPlace, coins: forCoins, time: forTime, mapX, diffX, total: Math.round((forPlace + forCoins + forTime) * mapX * diffX) };
}

// The hardest race a player has: the last map that's theirs, on the hardest difficulty open there. Winning it always counts as a
// personal best for XP. Ask before the race is recorded, because winning on Hard opens Hyper.
export function hardestRace(p) { const map = MAPS.findLast((m) => hasMap(p, m.id)); return { mapId: map.id, diffId: hyperOpen(p, map.id) ? "hyper" : "hard" }; }
