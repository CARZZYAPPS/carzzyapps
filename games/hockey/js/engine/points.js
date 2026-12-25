// Hockey points: what a finished game is worth on the leaderboard. Used by the page (to show
// them) and by the server (worker/football.js), which counts them itself, so change the scoring
// here only.
//
//   (250 x your goals + 250 x the goal differential) x the difficulty, never below 0
//
// Quick games, CHL season games and Be a Pro games you play yourself all count; simulated,
// online and tutorial games don't.

export const PER_GOAL = 250;
export const PER_DIFF = 250;
// by difficulty id (DIFFICULTIES in data.js): Rookie, Pro, All-Star, Legend
export const POINTS_MULT = [0.5, 1, 1.5, 2];
export const MAX_GOALS = 60; // more than any real game

// { score, diff, mult, total }: the parts and what they add up to.
export function gamePoints(us, them, difficulty) {
  const mult = POINTS_MULT[difficulty] ?? 1;
  const score = us * PER_GOAL, diff = (us - them) * PER_DIFF;
  return { score, diff, mult, total: Math.max(0, Math.round((score + diff) * mult)) };
}
