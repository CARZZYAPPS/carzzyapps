// Says a name that isn't recorded, so the commentators in Football and Hockey can call a player
// or a team somebody typed in by name (learn in games/sports/football/js/voice.js).
//
//   POST /api/voice/name
//   body: { idToken, name, game: "football" | "hockey", tone: "lo" | "hi", team? }   ->   MP3
//   With team, it's a team's name: "The Dragons".
//
// The voices are the ones in Workers AI that sound most like each game's play-by-play man. Said once, a
// name is kept in Cloudflare's cache. Only signed-in players can ask, a limited number a minute, because
// every new name costs a little and the picture check (picture-check.js) shares the same AI allowance.
// Without an idToken only TEST_NAMES are said, to check that this works.

import { verifyIdToken, isUnverified } from "./shared-session.js";
import { isInappropriate } from "../auth/name-filter.js";

const MODEL = "@cf/deepgram/aura-2-en";
const SPEAKERS = { football: "hermes", hockey: "atlas" };
const VERSION = 1;               // change it when a voice or the wording changes
const TEST_NAMES = ["Castellanos", "Okonkwo", "Whitfield"];
const NAME = /^\p{L}[\p{L}\p{M}'’. -]{0,19}$/u;

export const nameRoutes = {
  "POST /api/voice/name": async (request, env, ctx) => {
    const body = (await request.json().catch(() => null)) || {};
    const name = typeof body.name === "string" ? body.name.normalize("NFC").trim() : "";
    const speaker = Object.hasOwn(SPEAKERS, body.game) ? SPEAKERS[body.game] : null, tone = body.tone === "hi" ? "hi" : "lo";
    if (!speaker || !NAME.test(name)) return reply({ error: "Bad name" }, 400);
    let who = request.headers.get("CF-Connecting-IP") || "test";
    if (!TEST_NAMES.includes(name)) {
      if (typeof body.idToken !== "string") return reply({ error: "Missing idToken" }, 400);
      let claims;
      try { claims = await verifyIdToken(body.idToken); } catch { return reply({ error: "Invalid idToken" }, 401); }
      if (isUnverified(claims)) return reply({ error: "Verify your email first" }, 403);
      who = claims.sub;
      if (isInappropriate(name)) return reply({ error: "not-allowed" }, 422);
    }

    const said = (body.team === true && !/^the\s/i.test(name) ? "The " : "") + spelled(name), key = new Request(`https://www.carzzyapps.com/api/voice/name/${VERSION}/${speaker}/${tone}/${encodeURIComponent(said.toLowerCase())}`);
    const kept = await caches.default.match(key);
    if (kept) return kept;
    if (!env.AI) return reply({ error: "No voice" }, 503);
    if (env.NAME_LIMIT && !(await env.NAME_LIMIT.limit({ key: who })).success) return reply({ error: "Too many names" }, 429);

    const out = await env.AI.run(MODEL, { text: said + (tone === "hi" ? "!" : "."), speaker, encoding: "mp3" }, { returnRawResponse: true });
    if (!out.ok) { console.error("Voice for a name failed:", out.status, (await out.text()).slice(0, 300)); return reply({ error: "No voice" }, 502); }
    const audio = await out.arrayBuffer();
    if (audio.byteLength < 500) return reply({ error: "No voice" }, 502);
    const res = new Response(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000" } });
    ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  },
};

// Capitals would be read out letter by letter, and so might a name in small letters be.
function spelled(name) {
  const mixed = /\p{Ll}/u.test(name) && /\p{Lu}/u.test(name);
  return (mixed ? name : name.toLowerCase().replace(/(^|[\s'’.-])\p{L}/gu, (s) => s.toUpperCase())).replace(/\s+/g, " ");
}

function reply(data, status) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
