// Hyper Race leaderboard scores.
//
//   POST /api/race/score
//   body: { idToken, gameId, map, diff, level, place, coins, time }
//
// The page sends each finished race (js/main.js in games/race/), except online ones. Its score is worked out
// here, with the same formula the page shows (games/race/js/engine/score.js), and saved in
//   raceScores/{uid} { best, bestMap, bestDiff, games, wins, lastGame, lastAt }
// which only this Worker writes. Then the player's place on the board (leaderboards/raceBest, by best:
// the highest score in one race) is updated. Requests and saving work like football's (saveGame in football.js).

import { saveGame, MIN_GAP } from "./football.js";
import { DIFFICULTIES, MAPS } from "../games/race/js/engine/data.js";
import { raceScore, timeRange } from "../games/race/js/engine/score.js";

const RACE = { scores: "raceScores", board: "leaderboards/raceBest", read: readRace, add: addRace };

export const raceRoutes = {
  "POST /api/race/score": (request, env) => saveGame(request, env, RACE),
};

// The checked race, or null if anything in it can't be real.
export function readRace({ gameId, map, diff, level, place, coins, time }) {
  const on = MAPS.find((m) => m.id === map);
  if (typeof gameId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(gameId)) return null;
  if (!on || !DIFFICULTIES.some((d) => d.id === diff)) return null;
  if (diff === "hyper" && !(Number.isInteger(level) && level >= 1 && level <= 1000)) return null;
  if (!Number.isInteger(place) || place < 1 || place > 6) return null;
  if (!(typeof coins === "number" && coins >= 0 && coins <= 1)) return null;
  // nobody is this much faster than the best car with every upgrade
  if (!(typeof time === "number" && time >= timeRange(on).fast * 0.85 && time < 36000)) return null;
  return { gameId, mapId: map, diffId: diff, level, place, coins, time };
}

// Adds a race to the player's record (changes state).
export function addRace(state, race, now) {
  const { total } = raceScore(race);
  if (state.lastGame === race.gameId) return { repeat: true, gained: total };
  if (state.lastAt && now - state.lastAt < MIN_GAP) return { error: "Too soon after the last race" };
  state.games = (state.games || 0) + 1;
  state.wins = (state.wins || 0) + (race.place === 1 ? 1 : 0);
  if (total > (state.best || 0)) { state.best = total; state.bestMap = race.mapId; state.bestDiff = race.diffId; }
  state.lastGame = race.gameId;
  state.lastAt = now;
  return { gained: total };
}
