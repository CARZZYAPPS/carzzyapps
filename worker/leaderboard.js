// Keeps each game's top-100 leaderboard in ONE Firestore document, so the
// leaderboard page loads it with a single read instead of one per player.
//
//   leaderboards/rhythmRunner  { entries: [{ uid, name, photo, role, score }], updatedAt }
//   leaderboards/footballBest  the same, by best single game; its scores are kept by worker/football.js
//   leaderboards/hockeyBest    the same as footballBest, for hockey
//   leaderboards/raceBest      the same, by best single race in Hyper Race; kept by worker/race.js
//   leaderboards/carzzyXp      the same, by total XP; kept by worker/xp.js
//
// role is the player's staff role (staffRoles/{uid}, from .github/staff.json),
// or "" for none or an untagged role; the page shows it as a tag. The staff-roles workflow also
// updates it when the staff list changes.
//
// Players can't write that document (see firestore.rules); only this Worker
// can, using the FIREBASE_SERVICE_ACCOUNT secret. Pages call
//   POST /api/leaderboard/sync   body: { idToken }
// (via /auth/leaderboards.js) after anything that changes the player's entry:
// a new best score, a new username or picture, or deleting their data. It
// rereads that one player's scores (see BOARDS), username and
// picture (usernames/{uid}) and puts them in, moves them or takes them out.
// If a document doesn't exist yet it's built from everyone's scores; a page that
// finds its board missing asks for that with POST /api/leaderboard/build, which
// needs no sign-in and does nothing to boards that exist.

import { verifyIdToken, isUnverified, serviceAccount, b64urlEncode } from "./shared-session.js";

const PROJECT_ID = "carzzy-apps";
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const SIZE = 100;
const BOARDS = [
  { doc: "leaderboards/rhythmRunner", scores: "carzzyPlayers", field: "RRBest" },
  // namesFrom: the board of total points this one replaced, for the names of
  // accounts without a usernames/{uid} record when this one is first built.
  { doc: "leaderboards/footballBest", scores: "footballScores", field: "best", namesFrom: "leaderboards/football" },
  { doc: "leaderboards/hockeyBest", scores: "hockeyScores", field: "best" },
  { doc: "leaderboards/raceBest", scores: "raceScores", field: "best" },
  // Carzzy XP: updated by worker/xp.js as players earn it.
  { doc: "leaderboards/carzzyXp", scores: "xpPlayers", field: "xp" },
];

export const leaderboardRoutes = {
  "POST /api/leaderboard/sync": async (request, env) => {
    const body = await request.json().catch(() => ({}));
    if (typeof body.idToken !== "string") return reply({ error: "Missing idToken" }, 400);
    let claims;
    try {
      claims = await verifyIdToken(body.idToken);
    } catch (err) {
      return reply({ error: "Invalid idToken" }, 401);
    }
    if (claims.firebase && claims.firebase.sign_in_provider === "anonymous") {
      return reply({ error: "Guests aren't on leaderboards" }, 400);
    }
    if (isUnverified(claims)) return reply({ error: "Verify your email first" }, 403);
    const token = await accessToken(env);
    for (const board of BOARDS) await syncPlayer(token, board, claims);
    return reply({ ok: true });
  },

  "POST /api/leaderboard/build": async (request, env) => {
    const token = await accessToken(env);
    const docs = await getDocs(token, BOARDS.map((b) => b.doc));
    for (const [i, board] of BOARDS.entries()) if (!docs[i]) await rebuild(token, board);
    return reply({ ok: true });
  },
};

// ---------- Updating a board ----------

// Updates one board only, by its document path.
export function syncBoard(token, doc, claims) {
  return syncPlayer(token, BOARDS.find((b) => b.doc === doc), claims);
}

async function syncPlayer(token, board, claims) {
  const uid = claims.sub;
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await getDoc(token, board.doc);
    if (!current) {
      if (await rebuild(token, board)) return;
      continue;   // someone else built it at the same moment: update theirs
    }
    const entries = decode(current.fields && current.fields.entries) || [];
    const [scoreDoc, profile, staff] = await getDocs(token, [`${board.scores}/${uid}`, `usernames/${uid}`, `staffRoles/${uid}`]);
    // Accounts hidden from leaderboards (.github/staff.json) are left off.
    const score = isHidden(staff) ? 0 : scoreDoc && intOf(scoreDoc.fields && scoreDoc.fields[board.field]);
    const old = entries.findIndex((e) => e && e.uid === uid);
    // Leaving a full board: #101 moves up, which only a rebuild can find.
    if (old >= 0 && !(score > 0) && entries.length >= SIZE) {
      if (await rebuild(token, board, { updateTime: current.updateTime }, entries)) return;
      continue;
    }
    const next = entries.filter((e) => e && e.uid !== uid);
    if (score > 0) {
      const entry = { uid, ...profileOf(profile, claims), role: roleOf(staff), score };
      if (old >= 0 && entries[old].score === score) {
        next.splice(old, 0, entry);   // same score (new name or picture): same place
      } else {
        next.push(entry);
        // Stable sort: whoever reached a score first stays above a later tie.
        next.sort((a, b) => b.score - a.score);
      }
    }
    const top = next.slice(0, SIZE);
    if (JSON.stringify(top) === JSON.stringify(entries)) return;
    if (await commit(token, board.doc, top, { updateTime: current.updateTime })) return;
  }
  throw new Error("Leaderboard kept changing; gave up");
}

// `known` (the old entries) keeps names of older accounts without a
// usernames/{uid} record, which only their own sign-in token can supply.
async function rebuild(token, board, precondition = { exists: false }, known = []) {
  if (!known.length && board.namesFrom) {
    const old = await getDoc(token, board.namesFrom);
    known = (old && decode(old.fields && old.fields.entries)) || [];
  }
  const rows = await firestore(token, `${DOCS}:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: board.scores }],
      orderBy: [{ field: { fieldPath: board.field }, direction: "DESCENDING" }],
      limit: SIZE + 10,   // room for hidden accounts
    },
  });
  const players = rows.filter((r) => r.document).map((r) => ({
    uid: r.document.name.split("/").pop(),
    score: intOf(r.document.fields && r.document.fields[board.field]),
  })).filter((p) => p.score > 0);
  const docs = players.length
    ? await getDocs(token, players.flatMap((p) => [`usernames/${p.uid}`, `staffRoles/${p.uid}`]))
    : [];
  const names = new Map(known.map((e) => [e.uid, e.name]));
  const entries = players
    .map((p, i) => ({ p, profile: docs[2 * i], staff: docs[2 * i + 1] }))
    .filter(({ staff }) => !isHidden(staff))
    .slice(0, SIZE)
    .map(({ p, profile, staff }) => ({
      uid: p.uid, ...profileOf(profile, { name: names.get(p.uid) }), role: roleOf(staff), score: p.score,
    }));
  return commit(token, board.doc, entries, precondition);
}

function profileOf(profileDoc, claims) {
  const f = (profileDoc && profileDoc.fields) || {};
  const name = (f.username && f.username.stringValue) || claims.name || "Player";
  const photo = (f.photoURL && f.photoURL.stringValue) || "";
  return {
    name: String(name).slice(0, 30),
    photo: /^https:\/\/[^\s"<>]+$/.test(photo) && photo.length <= 2048 ? photo : "",
  };
}

function isHidden(staffDoc) {
  return !!(staffDoc && staffDoc.fields && staffDoc.fields.hidden && staffDoc.fields.hidden.booleanValue);
}

// Staff roles with no tag: kept out of the public leaderboard documents. Keep
// in step with .github/scripts/sync-staff-roles.js.
const UNTAGGED_ROLES = ["staff"];

function roleOf(staffDoc) {
  const role = staffDoc && staffDoc.fields && staffDoc.fields.role && staffDoc.fields.role.stringValue;
  return typeof role === "string" && /^[a-z]{1,20}$/.test(role) && !UNTAGGED_ROLES.includes(role) ? role : "";
}

// Writes the entries; false if the precondition failed (the board changed).
async function commit(token, path, entries, precondition) {
  const res = await fetch(`${DOCS}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [{
        update: {
          name: `projects/${PROJECT_ID}/databases/(default)/documents/${path}`,
          fields: { entries: encode(entries) },
        },
        updateTransforms: [{ fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }],
        currentDocument: precondition,
      }],
    }),
  });
  if (res.ok) return true;
  const text = await res.text();
  if (res.status === 409 || /FAILED_PRECONDITION|ALREADY_EXISTS|NOT_FOUND/.test(text)) return false;
  throw new Error(`Firestore commit failed (${res.status}): ${text}`);
}

// ---------- Firestore REST ----------

export async function getDoc(token, path) {
  const res = await fetch(`${DOCS}/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore get failed (${res.status}): ${await res.text()}`);
  return res.json();
}

// Several documents in one request, in the order asked; null where missing.
export async function getDocs(token, paths) {
  const base = `projects/${PROJECT_ID}/databases/(default)/documents/`;
  const rows = await firestore(token, `${DOCS}:batchGet`, { documents: paths.map((p) => base + p) });
  const found = new Map(rows.filter((r) => r.found).map((r) => [r.found.name, r.found]));
  return paths.map((p) => found.get(base + p) || null);
}

async function firestore(token, url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Firestore request failed (${res.status}): ${await res.text()}`);
  return res.json();
}

const intOf = (v) => (v && (v.integerValue !== undefined ? Number(v.integerValue) : v.doubleValue)) || 0;

function encode(entries) {
  return {
    arrayValue: {
      values: entries.map((e) => ({
        mapValue: {
          fields: {
            uid: { stringValue: e.uid },
            name: { stringValue: e.name },
            photo: { stringValue: e.photo },
            role: { stringValue: e.role || "" },
            score: { integerValue: String(e.score) },
          },
        },
      })),
    },
  };
}

function decode(value) {
  if (!value || !value.arrayValue) return null;
  return (value.arrayValue.values || []).map((v) => {
    const f = (v.mapValue && v.mapValue.fields) || {};
    return {
      uid: f.uid && f.uid.stringValue,
      name: (f.name && f.name.stringValue) || "",
      photo: (f.photo && f.photo.stringValue) || "",
      role: (f.role && f.role.stringValue) || "",
      score: intOf(f.score),
    };
  });
}

// ---------- Service account access token ----------

let cachedToken = { value: null, expires: 0 };

// An OAuth token for Firestore, from the service account (the same exchange
// the Admin SDK does). Firestore requests with it skip the security rules.
export async function accessToken(env) {
  if (cachedToken.value && Date.now() < cachedToken.expires) return cachedToken.value;
  const { email, key } = await serviceAccount(env);
  const now = Math.floor(Date.now() / 1000);
  const header = b64urlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64urlEncode(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(header + "." + payload));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${payload}.${b64urlEncode(sig)}`,
    }),
  });
  if (!res.ok) throw new Error(`Could not get a Firestore access token (${res.status}): ${await res.text()}`);
  const data = await res.json();
  cachedToken = { value: data.access_token, expires: Date.now() + (data.expires_in - 300) * 1000 };
  return cachedToken.value;
}

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// ---------- Admin edits (admin.carzzyapps.com) ----------
//
//   POST /api/admin/rhythm-runner   body: { idToken, uid, score }
//   POST /api/admin/football        the same
//   POST /api/admin/hockey          the same
//   POST /api/admin/race            the same
// score: a whole number to set the player's best score to (lower too), or null
// to delete it. Rhythm Runner's is carzzyPlayers/{uid}.RRBest and deleting
// removes the document; Football's, Hockey's and Hyper Race's are
// footballScores/{uid}.best, hockeyScores/{uid}.best and raceScores/{uid}.best and deleting
// sets it to 0, keeping the player's other totals (a player with no record
// doesn't get one). Only accounts allowlisted in
// adminUsers/{uid} ({ enabled: true }) may call it. The board document is
// updated straight after, like a player's own sync.

const ADMIN_ORIGIN = "https://admin.carzzyapps.com";

export function adminPreflight() {
  return new Response(null, { status: 204, headers: adminCors() });
}

function adminCors() {
  return {
    "Access-Control-Allow-Origin": ADMIN_ORIGIN,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function adminReply(data, status = 200) {
  const res = reply(data, status);
  for (const [k, v] of Object.entries(adminCors())) res.headers.set(k, v);
  return res;
}

export const adminLeaderboardRoutes = {
  "POST /api/admin/rhythm-runner": (request, env) => adminSetScore(request, env, "carzzyPlayers", "RRBest", true),
  "POST /api/admin/football": (request, env) => adminSetScore(request, env, "footballScores", "best", false),
  "POST /api/admin/hockey": (request, env) => adminSetScore(request, env, "hockeyScores", "best", false),
  "POST /api/admin/race": (request, env) => adminSetScore(request, env, "raceScores", "best", false),
};

async function adminSetScore(request, env, collection, field, deleteDoc) {
  const body = await request.json().catch(() => ({}));
  if (typeof body.idToken !== "string") return adminReply({ error: "Missing idToken" }, 400);
  let claims;
  try {
    claims = await verifyIdToken(body.idToken);
  } catch (err) {
    return adminReply({ error: "Invalid idToken" }, 401);
  }
  const token = await accessToken(env);
  const admin = await getDoc(token, `adminUsers/${claims.sub}`);
  const enabled = admin && admin.fields && admin.fields.enabled && admin.fields.enabled.booleanValue === true;
  if (!enabled) return adminReply({ error: "Not an admin" }, 403);

  const uid = body.uid;
  if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return adminReply({ error: "Bad uid" }, 400);
  const score = body.score;
  if (score !== null && !(Number.isInteger(score) && score >= 0 && score <= 2147483647)) {
    return adminReply({ error: "Bad score" }, 400);
  }

  const url = `${DOCS}/${collection}/${uid}`;
  // Deleting a score never creates a record: with this, Firestore answers 404 if there is none.
  const mustExist = score === null ? "&currentDocument.exists=true" : "";
  const res = score === null && deleteDoc
    ? await fetch(url, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } })
    : await fetch(`${url}?updateMask.fieldPaths=${field}${mustExist}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { [field]: { integerValue: String(score || 0) } } }),
      });
  if (!res.ok && res.status !== 404) throw new Error(`Firestore write failed (${res.status}): ${await res.text()}`);

  // Keep the name already on the board for accounts with no usernames record.
  for (const board of BOARDS) {
    const current = await getDoc(token, board.doc);
    const entries = (current && decode(current.fields && current.fields.entries)) || [];
    const known = entries.find((e) => e && e.uid === uid);
    await syncPlayer(token, board, { sub: uid, name: known && known.name });
  }
  return adminReply({ ok: true });
}
