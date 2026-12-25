// Hockey points after a game: works out what it earned and sends it to the server, which puts
// the player's best game on the leaderboard (worker/football.js).
import { gamePoints } from "./engine/points.js";
import { DIFFICULTIES } from "./engine/data.js";
import { pointsMode, sendGame } from "../../football/js/score.js";

// The finished game's points for the screen after it, or null if it doesn't earn any (online,
// tutorial). saved: see sendGame.
export function pointsGameFinished(cfg, match, side) {
  const mode = pointsMode(cfg);
  if (!mode) return null;
  const us = match.score[side], them = match.score[1 - side], difficulty = match.cfg.difficulty;
  return { ...gamePoints(us, them, difficulty), difficulty: DIFFICULTIES[difficulty].name, saved: sendGame("/api/hockey/score", { mode, difficulty, us, them }) };
}
