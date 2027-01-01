// Carzzy XP: every signed-in player earns it; the top 100 are on the
// Carzzy XP leaderboard (leaderboards/carzzyXp, kept by worker/leaderboard.js).
//
// Players earn XP for:
//   - each active minute on any game page ........... 50 XP
//   - each finished round, by how well it went ...... 100 to 1,000 XP
//     (Mastermind tops out at 700)
//   - beating their personal best in a game ......... 500 XP
//     (on top of the round's own XP)
// Round and personal-best XP is multiplied by the daily streak: 1x on the
// first day, rising evenly to 1.5x on the 7th day in a row and staying there.
// Active minutes are always a flat 50 (they still count toward the streak).
// XP has no cap; the tiers (TIERS below) end at Legend, 5,000,000 XP.
//
// One Firestore document per player, written only by this Worker:
//   xpPlayers/{uid} { xp, tz, streak, lastDay, lastMinuteAt, round, bests, boardAt }
//
// Routes (body: { idToken, ... }), refused (403) for guests:
//   POST /api/xp/status        -> the player's XP, tier and streak
//   POST /api/xp/minute        { path, visibleMs, untrusted, events }
//   POST /api/xp/round-start   { game }
//   POST /api/xp/round-end     { game, score, untrusted, events, topWin?, noBest? }
//
// Autoclickers: the page (/carzzy-xp.js) sends a sample of the input it saw
// (what kind, when, roughly where); judgeActivity() below decides here, on
// the server, whether a person made it. Presses at a machine-steady rhythm,
// clicks that never move, mouse movement made by software (dead-straight
// strokes in even steps, or the cursor jumping), synthetic (script-made)
// events, or input bunched into a few seconds of the minute don't count.
// The server also allows at most one active minute per real minute, and a
// round must last at least its game's minSeconds (timed by the server).

import { verifyIdToken, isUnverified } from "./shared-session.js";
import { accessToken, getDoc, syncBoard } from "./leaderboard.js";
import { MAX_POINTS } from "../games/sports/football/js/engine/points.js";

const PROJECT_ID = "carzzy-apps";
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

export const XP_PER_MINUTE = 50;
export const ROUND_MIN_XP = 100;
export const ROUND_MAX_XP = 1000;
export const BEST_BONUS_XP = 500;

export const TIERS = [
  { name: "Rookie", min: 0 },
  { name: "Amateur", min: 10000 },
  { name: "Contender", min: 25000 },
  { name: "Challenger", min: 50000 },
  { name: "Pro", min: 100000 },
  { name: "Elite", min: 250000 },
  { name: "Master", min: 500000 },
  { name: "Champion", min: 1000000 },
  { name: "Legend", min: 5000000 },
];

// Games that report rounds (their pages earn active-minute XP too).
// par: the score that earns the game's most XP per round (maxXp, 1,000 unless
// set; less scores earn less, never under 100). curve: 1 scales evenly up to
// par; above 1 keeps middling rounds low so only strong ones pay well.
// max: the highest score the game can really produce; anything above it is
// refused. minSeconds: the shortest a real round can be.
export const GAMES = {
  rhythmRunner: { par: 50000, max: 100000000, minSeconds: 10 },
  // Score is 11 minus the guesses used (0 for a loss). Full 700 XP only
  // for cracking it in 2 guesses or fewer; 3 guesses ~570, 5 ~370, 7 ~220.
  mastermind: { par: 9, max: 10, minSeconds: 15, maxXp: 700, curve: 2 },
  // Score is the game's Football points (games/sports/football/js/engine/points.js):
  // 2,000 is a 45-10 win on Pro or a 30-20 win on Legend. A season game can be continued
  // near its end, so a round can be short.
  football: { par: 2000, max: MAX_POINTS, minSeconds: 30 },
  // Score is a Hyper Race race's score (raceScore in games/race/js/engine/score.js): about 1,500 for a win
  // on the first map and 12,000 for one on the last map on Hard. 21,000 is the most there can be.
  // topWin: winning the hardest race the player has always earns the personal best bonus; it can't be
  // worth less than this. bestKey: bests kept under "race" are coins, from before there were scores.
  race: { par: 10000, max: 21000, minSeconds: 45, topWin: 1500, bestKey: "raceScore" },
};

// Pages where time counts as play (path prefixes, matched case-insensitively).
// Keep in step with isGamePage in /carzzy-xp.js.
const GAME_PAGES = [
  "/games/rhythm-runner/", "/games/mastermind/singleplayer/", "/games/sports/football/",
  "/games/sports/basketball/", "/games/sports/hockey/", "/games/mastermind/multiplayer/",
  "/games/decrossybus/", "/games/crema-rush/", "/games/card-games/", "/other/radical-clicker/", "/games/trivia/",
  "/games/right-on-time/", "/tools/carzzy-chords/", "/games/jeopardy/", "/games/race/",
];

export function isGamePage(path) {
  const p = String(path || "").toLowerCase();
  return GAME_PAGES.some((g) => p.startsWith(g));
}

export function tierOf(xp) {
  let i = 0;
  while (i + 1 < TIERS.length && xp >= TIERS[i + 1].min) i++;
  const next = TIERS[i + 1] || null;
  return { name: TIERS[i].name, index: i, min: TIERS[i].min, next: next && { name: next.name, min: next.min } };
}

export function streakMultiplier(streak) {
  const days = Math.max(1, Math.min(7, streak || 1));
  return 1 + 0.5 * (days - 1) / 6;
}

export function roundXp(game, score) {
  const g = GAMES[game];
  const ratio = Math.max(0, Math.min(1, score / g.par)) ** (g.curve || 1);
  return Math.round(ROUND_MIN_XP + ((g.maxXp || ROUND_MAX_XP) - ROUND_MIN_XP) * ratio);
}

// ---------- Was this input made by a person? ----------

// events: [{ t: ms since the window began, k: "c" click | "t" tap | "k" key |
// "m" pointer move | "s" scroll, x, y: 0..1 across the window, key: number }]
// Returns { ok, reason }.
export function judgeActivity({ events, untrusted, windowMs, needSpread }) {
  if (!Array.isArray(events)) return { ok: false, reason: "no-input" };
  if (untrusted > 0) return { ok: false, reason: "synthetic-input" };
  const ev = events
    .filter((e) => e && typeof e.t === "number" && e.t >= 0 && e.t <= windowMs + 5000 && "ctkmspj".includes(e.k))
    .sort((a, b) => a.t - b.t);
  const presses = ev.filter((e) => e.k === "c" || e.k === "t" || e.k === "k");
  if (presses.length < 3) return { ok: false, reason: "too-little-input" };

  // Spread over the minute: input in at least 4 of its six 10-second slices.
  if (needSpread) {
    const slices = new Set(ev.map((e) => Math.floor(e.t / 10000)));
    if (slices.size < 4) return { ok: false, reason: "not-spread-out" };
  }

  // A machine's rhythm: the gaps between presses vary by under 3%.
  // (People keeping a steady beat, as in Rhythm Runner, still vary more
  // than that; autoclickers, even "randomized" ones, usually don't.)
  if (presses.length >= 6 && variation(gaps(presses)) < 0.03) return { ok: false, reason: "fixed-rhythm" };

  // Clicks that never move: almost all on one spot with the pointer still.
  const clicks = ev.filter((e) => e.k === "c");
  if (clicks.length >= 6) {
    const spots = new Map();
    for (const c of clicks) {
      const key = `${Math.round(c.x * 100)},${Math.round(c.y * 100)}`;
      spots.set(key, (spots.get(key) || 0) + 1);
    }
    const top = Math.max(...spots.values());
    const moves = ev.filter((e) => e.k === "m").length;
    if (top / clicks.length > 0.9 && moves < 3) return { ok: false, reason: "clicks-never-move" };
  }
  // Automated mouse movement. The page summarizes each mouse stroke as
  // { k: "p", len: path length, disp: start-to-end distance, cv: how much the
  // step sizes vary } and marks a jump of the cursor with no path between
  // (moved by software, not a hand) as { k: "j" }.
  const strokes = ev.filter((e) => e.k === "p" && e.len > 0);
  if (strokes.length >= 3) {
    const robotic = strokes.filter((s) => s.disp / s.len > 0.995 && s.cv < 0.1).length;
    if (robotic / strokes.length >= 0.6) return { ok: false, reason: "automated-mouse" };
  }
  const jumps = ev.filter((e) => e.k === "j").length;
  if (jumps >= 3 && clicks.length >= 3 && jumps >= clicks.length * 0.5) return { ok: false, reason: "cursor-jumps" };
  return { ok: true };
}

function gaps(list) {
  const out = [];
  for (let i = 1; i < list.length; i++) out.push(list[i].t - list[i - 1].t);
  return out;
}

// Coefficient of variation (spread relative to the average).
function variation(values) {
  if (!values.length) return 1;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean <= 0) return 0;
  const sd = Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length);
  return sd / mean;
}

// ---------- Days and streaks ----------

// tz is the page's Date.getTimezoneOffset() (minutes behind UTC).
export function localDay(nowMs, tz) {
  return new Date(nowMs - tz * 60000).toISOString().slice(0, 10);
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}

// The streak counting today, once the player has earned XP today.
export function nextStreak(state, today) {
  if (!state.lastDay) return 1;
  const gap = daysBetween(state.lastDay, today);
  if (gap <= 0) return state.streak || 1;
  if (gap === 1) return (state.streak || 0) + 1;
  return 1;
}

// The streak to show: it's broken once a whole day passes without play.
function currentStreak(state, today) {
  if (!state.lastDay) return 0;
  return daysBetween(state.lastDay, today) <= 1 ? state.streak || 0 : 0;
}

// Adds base XP to the state, times the streak multiplier unless flat is set;
// returns the XP gained.
export function award(state, base, nowMs, flat = false) {
  const today = localDay(nowMs, state.tz);
  state.streak = nextStreak(state, today);
  state.lastDay = today;
  const gained = Math.round(base * (flat ? 1 : streakMultiplier(state.streak)));
  state.xp = (state.xp || 0) + gained;
  return gained;
}

function summary(state, nowMs) {
  const xp = state.xp || 0;
  const streak = state.lastDay ? currentStreak(state, localDay(nowMs, state.tz)) : 0;
  return { xp, tier: tierOf(xp), streak, multiplier: streakMultiplier(streak) };
}

// ---------- Routes ----------

export const xpRoutes = {
  "POST /api/xp/status": (request, env, ctx) => handle(request, env, ctx, () => ({})),

  "POST /api/xp/minute": (request, env, ctx) => handle(request, env, ctx, (state, body, now) => {
    if (!isGamePage(body.path)) return { result: { counted: false, reason: "not-a-game" } };
    if (state.lastMinuteAt && now - state.lastMinuteAt < 55000) {
      return { result: { counted: false, reason: "too-soon" } };
    }
    if (!(Number(body.visibleMs) >= 45000)) return { result: { counted: false, reason: "not-visible" } };
    const verdict = judgeActivity({ events: body.events, untrusted: Number(body.untrusted) || 0, windowMs: 60000, needSpread: true });
    if (!verdict.ok) return { result: { counted: false, reason: verdict.reason } };
    state.lastMinuteAt = now;
    const gained = award(state, XP_PER_MINUTE, now, true);
    return { save: true, result: { counted: true, gained } };
  }),

  "POST /api/xp/round-start": (request, env, ctx) => handle(request, env, ctx, (state, body, now) => {
    if (!GAMES[body.game]) return { error: "Unknown game", status: 400 };
    state.round = { game: body.game, startedAt: now };
    return { save: true, result: { started: true } };
  }),

  "POST /api/xp/round-end": (request, env, ctx) => handle(request, env, ctx, (state, body, now) => {
    const game = GAMES[body.game];
    if (!game) return { error: "Unknown game", status: 400 };
    const round = state.round;
    if (!round || round.game !== body.game) return { result: { counted: false, reason: "no-round" } };
    const score = Number(body.score);
    if (!Number.isInteger(score) || score < 0 || score > game.max) return { result: { counted: false, reason: "bad-score" } };
    const elapsed = now - round.startedAt;
    state.round = null;
    if (elapsed < game.minSeconds * 1000) return { save: true, result: { counted: false, reason: "too-short" } };
    const verdict = judgeActivity({ events: body.events, untrusted: Number(body.untrusted) || 0, windowMs: elapsed, needSpread: false });
    if (!verdict.ok) return { save: true, result: { counted: false, reason: verdict.reason } };

    // A personal best only counts once there is one to beat (the first round sets it).
    state.bests = state.bests || {};
    // noBest (online races): the round earns XP but is never a best.
    const key = game.bestKey || body.game, previous = state.bests[key], counts = body.noBest !== true;
    const topWin = body.topWin === true && game.topWin > 0 && score >= game.topWin;
    const newBest = counts && (topWin || (previous !== undefined && score > previous));
    if (counts && (previous === undefined || score > previous)) state.bests[key] = score;
    const roundBase = roundXp(body.game, score);
    const gained = award(state, roundBase + (newBest ? BEST_BONUS_XP : 0), now);
    return { save: true, result: { counted: true, gained, round: roundBase, newBest } };
  }),
};

// The leaderboard is updated after a round, and after active minutes at most
// every few minutes, so a steady stream of minutes doesn't rewrite it each time.
const BOARD_EVERY_MS = 3 * 60000;

// Checks the token, loads the player's state, runs `change` on it, and saves
// it if asked (retrying if another tab saved meanwhile).
async function handle(request, env, ctx, change) {
  const body = await request.json().catch(() => ({}));
  if (typeof body.idToken !== "string") return reply({ error: "Missing idToken" }, 400);
  let claims;
  try {
    claims = await verifyIdToken(body.idToken);
  } catch (err) {
    return reply({ error: "Invalid idToken" }, 401);
  }
  if (claims.firebase && claims.firebase.sign_in_provider === "anonymous") return reply({ error: "Sign in to earn XP" }, 403);
  if (isUnverified(claims)) return reply({ error: "Verify your email first" }, 403);
  const uid = claims.sub;
  const token = await accessToken(env);

  for (let attempt = 0; attempt < 5; attempt++) {
    const doc = await getDoc(token, `xpPlayers/${uid}`);
    const state = doc ? fromFields(doc.fields || {}) : {};
    if (typeof state.tz !== "number") {
      const tz = Math.round(Number(body.tz));
      state.tz = Number.isFinite(tz) ? Math.max(-840, Math.min(840, tz)) : 0;
    }
    const now = Date.now();
    const out = change(state, body, now) || {};
    if (out.error) return reply({ error: out.error }, out.status || 400);
    const result = out.result || {};
    const updateBoard = result.gained > 0 && (result.round !== undefined || !(now - (state.boardAt || 0) < BOARD_EVERY_MS));
    if (updateBoard) state.boardAt = now;
    if (out.save || !doc) {
      const saved = await commit(token, `xpPlayers/${uid}`, state, doc ? { updateTime: doc.updateTime } : { exists: false });
      if (!saved) continue;
    }
    if (updateBoard) {
      const sync = syncBoard(token, "leaderboards/carzzyXp", claims).catch((err) => console.error("XP leaderboard sync failed", err));
      if (ctx && ctx.waitUntil) ctx.waitUntil(sync);
      else await sync;
    }
    return reply({ ...(out.result || {}), ...summary(state, now) });
  }
  return reply({ error: "Busy, try again" }, 409);
}

export async function commit(token, path, state, precondition) {
  const res = await fetch(`${DOCS}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [{
        update: { name: `projects/${PROJECT_ID}/databases/(default)/documents/${path}`, fields: toFields(state) },
        currentDocument: precondition,
      }],
    }),
  });
  if (res.ok) return true;
  const text = await res.text();
  if (res.status === 409 || /FAILED_PRECONDITION|ALREADY_EXISTS|NOT_FOUND/.test(text)) return false;
  throw new Error(`Firestore commit failed (${res.status}): ${text}`);
}

// ---------- Firestore values <-> plain objects ----------

function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  return { mapValue: { fields: toFields(v) } };
}

function toFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) fields[k] = toValue(v);
  return fields;
}

function fromValue(v) {
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("mapValue" in v) return fromFields(v.mapValue.fields || {});
  return null;
}

export function fromFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromValue(v);
  return out;
}

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
