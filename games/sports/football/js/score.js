// Football points after a game: tells Carzzy XP how it went and sends the game to the
// server, which puts the player's best game on the leaderboard (worker/football.js).
import { gamePoints, POINTS_MODES } from "./engine/points.js";
import { signedInUser } from "./cloud.js";

const XP_GAME = "football";
const TRIES = 3;

// "quick", "season" or "pro" for games that earn points, "" for the rest (online, tutorial).
export function pointsMode(cfg) {
  const mode = cfg?.mode === "season" && cfg.pro ? "pro" : cfg?.mode;
  return POINTS_MODES.includes(mode) ? mode : "";
}

export function pointsGameStarted(cfg) {
  if (pointsMode(cfg)) window.dispatchEvent(new CustomEvent("cz-xp-round-start", { detail: { game: XP_GAME } }));
}

// The finished game's points for the postgame screen, or null if it doesn't earn any.
// saved: see sendGame.
export function pointsGameFinished(cfg, match) {
  const mode = pointsMode(cfg);
  if (!mode) return null;
  const us = match.teams[match.userTeam].score, them = match.teams[1 - match.userTeam].score;
  const difficulty = match.diff.id;
  const points = gamePoints(us, them, difficulty);
  window.dispatchEvent(new CustomEvent("cz-xp-round-end", { detail: { game: XP_GAME, score: points.total } }));
  return { ...points, difficulty: match.diff.name, saved: sendGame("/api/football/score", { mode, difficulty, us, them }) };
}

// Sends a finished game to the server (hockey and Hyper Race use this too). Resolves to { status: "saved", best }
// (best: the most points the player has earned in one game), { status: "signed-out" } or { status: "failed" }.
export async function sendGame(url, game) {
  const user = signedInUser();
  if (!user) return { status: "signed-out" };
  const gameId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  let wait = 0;
  for (let i = 0; i < TRIES; i++) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    wait = 2000 * (i + 1);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken, gameId, ...game }),
        keepalive: true, // still arrives if the player leaves the page
      });
      if (res.ok) return { status: "saved", best: (await res.json()).best };
      if (res.status === 429) wait = 31000; // too soon after the last game (MIN_GAP in worker/football.js)
      else if (res.status < 500 && res.status !== 409) break; // asking again won't help
    } catch { /* connection trouble: try again */ }
  }
  return { status: "failed" };
}
