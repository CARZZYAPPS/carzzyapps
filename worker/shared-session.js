// Shares Firebase sign-in across carzzyapps.com and all its subdomains.
//
// Firebase keeps the signed-in user in each origin's own storage, so signing
// in on www.carzzyapps.com doesn't sign you in on, say, games.carzzyapps.com.
// To bridge that, the site keeps one sign-in cookie for the whole domain:
//
// - After someone signs in on any carzzyapps.com page, /nav-bar.js sends their
//   Firebase ID token to POST /api/auth/session. This checks it and sets
//     cz_session  HttpOnly, signed: { uid, remember, exp }
//     cz_uid      readable by pages: "<uid>:<1|0>" (1 = "Stay signed in")
//   on Domain=carzzyapps.com, so every subdomain sees them.
// - On a subdomain where Firebase isn't signed in (or is signed in as someone
//   else), /nav-bar.js sees cz_uid, gets a Firebase custom token from
//   POST /api/auth/custom-token and signs in with it.
// - Signing out calls POST /api/auth/sign-out, which removes both cookies, so
//   the other subdomains sign out too the next time they're opened.
//
// Needs two Cloudflare secrets (see FIREBASE_SETUP.md):
//   FIREBASE_SERVICE_ACCOUNT  the JSON key of a Firebase service account
//                             (signs the custom tokens)
//   SESSION_SECRET            any long random string (signs cz_session)

const PROJECT_ID = "carzzy-apps";
const COOKIE_DOMAIN = "carzzyapps.com";
const SESSION_DAYS = 30;          // signed lifetime; renewed while in use
const ALLOWED_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*carzzyapps\.com$/;

// ---------- Routes ----------

export const authRoutes = {
  // Body: { idToken, remember }. Starts (or replaces) the shared session.
  "POST /api/auth/session": async (request, env) => {
    const origin = checkOrigin(request);
    if (!origin) return reply(request, { error: "Forbidden" }, 403);
    const body = await request.json().catch(() => ({}));
    if (typeof body.idToken !== "string") return reply(request, { error: "Missing idToken" }, 400);
    let claims;
    try {
      claims = await verifyIdToken(body.idToken);
    } catch (err) {
      return reply(request, { error: "Invalid idToken" }, 401);
    }
    if (claims.firebase && claims.firebase.sign_in_provider === "anonymous") {
      return reply(request, { error: "Guests aren't shared" }, 400);
    }
    const cookies = await sessionCookies(env, claims.sub, !!body.remember);
    return reply(request, { uid: claims.sub }, 200, cookies);
  },

  // Body: { remember } (optional). Renews the session's lifetime, and changes
  // "Stay signed in" if given.
  "POST /api/auth/session/refresh": async (request, env) => {
    if (!checkOrigin(request)) return reply(request, { error: "Forbidden" }, 403);
    const session = await readSession(request, env);
    if (!session) return reply(request, { uid: null }, 401, clearCookies());
    const body = await request.json().catch(() => ({}));
    const remember = typeof body.remember === "boolean" ? body.remember : session.remember;
    const cookies = await sessionCookies(env, session.uid, remember);
    return reply(request, { uid: session.uid }, 200, cookies);
  },

  // A Firebase custom token for the person in the shared session.
  "POST /api/auth/custom-token": async (request, env) => {
    if (!checkOrigin(request)) return reply(request, { error: "Forbidden" }, 403);
    const session = await readSession(request, env);
    if (!session) return reply(request, { uid: null }, 401, clearCookies());
    const customToken = await mintCustomToken(env, session.uid);
    return reply(request, { uid: session.uid, remember: session.remember, customToken });
  },

  "POST /api/auth/sign-out": async (request) => {
    if (!checkOrigin(request)) return reply(request, { error: "Forbidden" }, 403);
    return reply(request, { ok: true }, 200, clearCookies());
  },
};

// CORS preflight for subdomain pages calling www.carzzyapps.com/api/auth/*.
export function authPreflight(request) {
  const origin = checkOrigin(request);
  if (!origin) return new Response(null, { status: 403 });
  return new Response(null, {
    status: 204,
    headers: {
      ...corsHeaders(origin),
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
    },
  });
}

// ---------- Responses, CORS and cookies ----------

// The request's Origin if it's carzzyapps.com or a subdomain, else null.
// Every endpoint requires one, so other sites can't use them.
function checkOrigin(request) {
  const origin = request.headers.get("Origin");
  // admin.carzzyapps.com uses a separate Firebase project: never share with it.
  if (origin === "https://admin.carzzyapps.com") return null;
  return origin && ALLOWED_ORIGIN.test(origin) ? origin : null;
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
  };
}

function reply(request, data, status = 200, cookies = []) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  const origin = checkOrigin(request);
  if (origin) for (const [k, v] of Object.entries(corsHeaders(origin))) headers.set(k, v);
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(JSON.stringify(data), { status, headers });
}

function cookie(name, value, { httpOnly = false, maxAge = null } = {}) {
  let c = `${name}=${value}; Domain=${COOKIE_DOMAIN}; Path=/; Secure; SameSite=Lax`;
  if (httpOnly) c += "; HttpOnly";
  if (maxAge !== null) c += `; Max-Age=${maxAge}`;
  return c;
}

// "Stay signed in" sessions last SESSION_DAYS (renewed while in use); others
// end when the browser closes.
async function sessionCookies(env, uid, remember) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const payload = b64urlEncode(JSON.stringify({ uid, remember, exp }));
  const sig = await hmac(env, payload);
  const maxAge = remember ? SESSION_DAYS * 86400 : null;
  return [
    cookie("cz_session", `${payload}.${sig}`, { httpOnly: true, maxAge }),
    cookie("cz_uid", `${uid}:${remember ? 1 : 0}`, { maxAge }),
  ];
}

function clearCookies() {
  return [
    cookie("cz_session", "", { httpOnly: true, maxAge: 0 }),
    cookie("cz_uid", "", { maxAge: 0 }),
    cookie("cz_nav", "", { maxAge: 0 }),   // the navbar's name/photo (set by /nav-bar.js)
  ];
}

// { uid, remember } from a valid, unexpired cz_session cookie, else null.
async function readSession(request, env) {
  const raw = (request.headers.get("Cookie") || "")
    .split(/;\s*/)
    .find((c) => c.startsWith("cz_session="));
  if (!raw) return null;
  const [payload, sig] = raw.slice("cz_session=".length).split(".");
  if (!payload || !sig) return null;
  const key = await hmacKey(env);
  const ok = await crypto.subtle.verify("HMAC", key, b64urlDecode(sig), new TextEncoder().encode(payload));
  if (!ok) return null;
  let data;
  try { data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload))); } catch (e) { return null; }
  if (!data || typeof data.uid !== "string" || !data.uid) return null;
  if (!(data.exp > Date.now() / 1000)) return null;
  return { uid: data.uid, remember: !!data.remember };
}

async function hmacKey(env) {
  if (!env.SESSION_SECRET) throw new Error("SESSION_SECRET is not set");
  return crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env.SESSION_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]
  );
}

async function hmac(env, text) {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), new TextEncoder().encode(text));
  return b64urlEncode(sig);
}

// ---------- Firebase ID tokens ----------

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let jwksCache = { keys: null, expires: 0 };

async function googleKeys() {
  if (jwksCache.keys && Date.now() < jwksCache.expires) return jwksCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error("Could not fetch Firebase public keys");
  const { keys } = await res.json();
  const maxAge = Number((/max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "") || [])[1] || 3600);
  jwksCache = { keys, expires: Date.now() + maxAge * 1000 };
  return keys;
}

// Checks a Firebase ID token the way the Admin SDK does; returns its claims.
export async function verifyIdToken(idToken) {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed token");
  const header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
  if (header.alg !== "RS256") throw new Error("Bad alg");
  const jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("Unknown key");
  const key = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", key, b64urlDecode(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1])
  );
  if (!ok) throw new Error("Bad signature");
  const now = Math.floor(Date.now() / 1000);
  const skew = 300;
  if (claims.aud !== PROJECT_ID) throw new Error("Bad aud");
  if (claims.iss !== "https://securetoken.google.com/" + PROJECT_ID) throw new Error("Bad iss");
  if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128) throw new Error("Bad sub");
  if (!(claims.exp > now - skew)) throw new Error("Expired");
  if (!(claims.iat <= now + skew)) throw new Error("Issued in the future");
  if (!(claims.auth_time <= now + skew)) throw new Error("Bad auth_time");
  return claims;
}

// Accounts can't be used until their email is verified. Guests have no email,
// so routes that don't take guests must refuse them separately.
export function isUnverified(claims) {
  const guest = !!claims.firebase && claims.firebase.sign_in_provider === "anonymous";
  return !guest && claims.email_verified !== true;
}

// ---------- Firebase custom tokens ----------

let signingKey = null;

export async function serviceAccount(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new Error("FIREBASE_SERVICE_ACCOUNT is not set");
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  if (!signingKey) {
    const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
    const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
    signingKey = await crypto.subtle.importKey(
      "pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
    );
  }
  return { email: sa.client_email, key: signingKey };
}

// The same token the Admin SDK's createCustomToken(uid) makes.
async function mintCustomToken(env, uid) {
  const { email, key } = await serviceAccount(env);
  const now = Math.floor(Date.now() / 1000);
  const header = b64urlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64urlEncode(JSON.stringify({
    iss: email,
    sub: email,
    aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
    iat: now,
    exp: now + 3600,
    uid,
  }));
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(header + "." + payload)
  );
  return `${header}.${payload}.${b64urlEncode(sig)}`;
}

// ---------- base64url ----------

export function b64urlEncode(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
