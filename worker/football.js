// Football leaderboard points.
//
//   POST /api/football/score
//   body: { idToken, gameId, mode: "quick" | "season" | "pro", difficulty: 0-3, us, them }
//
// The page sends each finished game's score (games/football/js/score.js). The
// points are worked out here, with the same formula the page shows
// (games/football/js/engine/points.js), and saved in
//   footballScores/{uid} { points, games, wins, best, quick, season, pro, lastGame, lastAt }
// which only this Worker writes. Then the player's place on the board
// (leaderboards/footballBest, by best: the most points in one game) is updated.
//
// gameId is made by the page for each game, so a request sent again after a
// dropped connection isn't counted twice.

import { verifyIdToken } from "./shared-session.js";
import { accessToken, getDoc, syncBoard } from "./leaderboard.js";
import { commit, fromFields } from "./xp.js";
import { gamePoints, POINTS_MODES, POINTS_MULT, MAX_TEAM_SCORE } from "../games/football/js/engine/points.js";

// The least time between two games. (A season game continued near its end can finish soon
// after another; the page tries again once this has passed.)
const MIN_GAP = 30000;

export const footballRoutes = {
  "POST /api/football/score": async (request, env) => {
    const body = (await request.json().catch(() => null)) || {};
    if (typeof body.idToken !== "string") return reply({ error: "Missing idToken" }, 400);
    let claims;
    try {
      claims = await verifyIdToken(body.idToken);
    } catch (err) {
      return reply({ error: "Invalid idToken" }, 401);
    }
    if (claims.firebase && claims.firebase.sign_in_provider === "anonymous") {
      return reply({ error: "Guests aren't on leaderboards" }, 403);
    }
    const game = readGame(body);
    if (!game) return reply({ error: "Bad game" }, 400);

    const token = await accessToken(env);
    const path = `footballScores/${claims.sub}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const doc = await getDoc(token, path);
      const state = doc ? fromFields(doc.fields || {}) : {};
      const added = addGame(state, game, Date.now());
      if (added.error) return reply({ error: added.error }, 429);
      if (!added.repeat && !(await commit(token, path, state, doc ? { updateTime: doc.updateTime } : { exists: false }))) continue;
      // The points are saved by now; the board catches up on the next game if this fails.
      try {
        await syncBoard(token, "leaderboards/footballBest", claims);
      } catch (err) {
        console.error("Could not update the Football leaderboard.", err);
      }
      return reply({ gained: added.gained, best: state.best, points: state.points, games: state.games });
    }
    return reply({ error: "Busy, try again" }, 409);
  },
};

// The checked game, or null if anything in it can't be real.
export function readGame(body) {
  const { gameId, mode, difficulty, us, them } = body;
  const isScore = (n) => Number.isInteger(n) && n >= 0 && n <= MAX_TEAM_SCORE && n !== 1;
  if (typeof gameId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(gameId)) return null;
  if (!POINTS_MODES.includes(mode)) return null;
  if (!Number.isInteger(difficulty) || !(difficulty >= 0 && difficulty < POINTS_MULT.length)) return null;
  if (!isScore(us) || !isScore(them)) return null;
  return { gameId, mode, difficulty, us, them };
}

// Adds a game to the player's totals (changes state).
export function addGame(state, game, now) {
  const { total } = gamePoints(game.us, game.them, game.difficulty);
  if (state.lastGame === game.gameId) return { repeat: true, gained: total };
  if (state.lastAt && now - state.lastAt < MIN_GAP) return { error: "Too soon after the last game" };
  state.points = (state.points || 0) + total;
  state.games = (state.games || 0) + 1;
  state.wins = (state.wins || 0) + (game.us > game.them ? 1 : 0);
  state.best = Math.max(state.best || 0, total);
  state[game.mode] = (state[game.mode] || 0) + total;
  state.lastGame = game.gameId;
  state.lastAt = now;
  return { gained: total };
}

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
