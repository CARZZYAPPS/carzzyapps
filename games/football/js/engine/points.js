// Football points: what a finished game is worth on the leaderboard and in Carzzy XP.
// Used by the page (to show them) and by the server (worker/football.js), which counts
// them itself, so change the scoring here only.
//
//   (10 x your score + 10 x the point differential) x the difficulty, never below 0
//
// Quick games, CFL season games and Be a Pro games you play yourself all count;
// simulated, online and tutorial games don't.

export const POINTS_MODES = ["quick", "season", "pro"];
export const PER_POINT = 10;
export const PER_DIFF = 10;
// by difficulty id (DIFFICULTIES in data.js): Rookie, Pro, All-Pro, Legend
export const POINTS_MULT = [0.5, 1, 1.5, 2];
export const MAX_TEAM_SCORE = 200; // more than any real game
export const MAX_POINTS = Math.max(...POINTS_MULT) * MAX_TEAM_SCORE * (PER_POINT + PER_DIFF);

// { score, diff, mult, total }: the parts and what they add up to.
export function gamePoints(us, them, difficulty) {
  const mult = POINTS_MULT[difficulty] ?? 1;
  const score = us * PER_POINT, diff = (us - them) * PER_DIFF;
  return { score, diff, mult, total: Math.max(0, Math.round((score + diff) * mult)) };
}
