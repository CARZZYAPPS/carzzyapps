// Football and hockey leaderboard points.
//
//   POST /api/football/score
//   POST /api/hockey/score
//   body: { idToken, gameId, mode: "quick" | "season" | "pro", difficulty: 0-3, us, them }
//
// The page sends each finished game's score (js/score.js in games/sports/football/ and games/sports/hockey/). The
// points are worked out here, with the same formula the page shows
// (js/engine/points.js in each game), and saved in
//   footballScores/{uid} { points, games, wins, best, quick, season, pro, lastGame, lastAt }   (hockey: hockeyScores/{uid})
// which only this Worker writes. Then the player's place on the board
// (leaderboards/footballBest or hockeyBest, by best: the most points in one game) is updated.
//
// gameId is made by the page for each game, so a request sent again after a
// dropped connection isn't counted twice.

import { verifyIdToken, isUnverified } from "./shared-session.js";
import { accessToken, getDoc, syncBoard } from "./leaderboard.js";
import { commit, fromFields } from "./xp.js";
import { gamePoints, POINTS_MODES, POINTS_MULT, MAX_TEAM_SCORE } from "../games/sports/football/js/engine/points.js";
import { gamePoints as hockeyPoints, POINTS_MULT as HOCKEY_MULT, MAX_GOALS } from "../games/sports/hockey/js/engine/points.js";

// read: checks a game sent by the page. add: puts it in the player's record. (Hyper Race has its own, in race.js.)
const FOOTBALL = {
  read: readGame, add: addGame,
  scores: "footballScores", board: "leaderboards/footballBest", points: gamePoints, mults: POINTS_MULT,
  isScore: (n) => n >= 0 && n <= MAX_TEAM_SCORE && n !== 1,
};
const HOCKEY = {
  read: readGame, add: addGame,
  scores: "hockeyScores", board: "leaderboards/hockeyBest", points: hockeyPoints, mults: HOCKEY_MULT,
  isScore: (n) => n >= 0 && n <= MAX_GOALS,
};

// The least time between two games. (A season game continued near its end can finish soon
// after another; the page tries again once this has passed.)
export const MIN_GAP = 30000;

export const footballRoutes = {
  "POST /api/football/score": (request, env) => saveGame(request, env, FOOTBALL),
  "POST /api/hockey/score": (request, env) => saveGame(request, env, HOCKEY),
};

export async function saveGame(request, env, sport) {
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
  if (isUnverified(claims)) return reply({ error: "Verify your email first" }, 403);
  const game = sport.read(body, sport);
  if (!game) return reply({ error: "Bad game" }, 400);

  const token = await accessToken(env);
  const path = `${sport.scores}/${claims.sub}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const doc = await getDoc(token, path);
    const state = doc ? fromFields(doc.fields || {}) : {};
    const added = sport.add(state, game, Date.now(), sport);
    if (added.error) return reply({ error: added.error }, 429);
    if (!added.repeat && !(await commit(token, path, state, doc ? { updateTime: doc.updateTime } : { exists: false }))) continue;
    // The points are saved by now; the board catches up on the next game if this fails.
    try {
      await syncBoard(token, sport.board, claims);
    } catch (err) {
      console.error(`Could not update ${sport.board}.`, err);
    }
    return reply({ gained: added.gained, best: state.best, points: state.points, games: state.games });
  }
  return reply({ error: "Busy, try again" }, 409);
}

// The checked game, or null if anything in it can't be real.
export function readGame(body, sport = FOOTBALL) {
  const { gameId, mode, difficulty, us, them } = body;
  const isScore = (n) => Number.isInteger(n) && sport.isScore(n);
  if (typeof gameId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(gameId)) return null;
  if (!POINTS_MODES.includes(mode)) return null;
  if (!Number.isInteger(difficulty) || !(difficulty >= 0 && difficulty < sport.mults.length)) return null;
  if (!isScore(us) || !isScore(them)) return null;
  return { gameId, mode, difficulty, us, them };
}

// Adds a game to the player's totals (changes state).
export function addGame(state, game, now, sport = FOOTBALL) {
  const { total } = sport.points(game.us, game.them, game.difficulty);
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
