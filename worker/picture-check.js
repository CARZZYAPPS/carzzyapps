// Checks and uploads pictures players put on the site:
//
//   POST /api/football/logo    Carzzy Football team logos (games/sports/football/js/logo-upload.js)
//                              multipart form: idToken, logo (512 x 512 PNG),
//                              check (JPEG: the logo over white and over black)
//   POST /api/profile/photo    profile pictures (/auth/account/)
//                              multipart form: idToken, photo (JPEG), and
//                              check (a smaller JPEG of the same picture) when
//                              the photo is large
//
// The picture is checked here with a Workers AI vision model (the "AI"
// binding in wrangler.jsonc), not on the player's device, so web filters that
// block client-side "nsfw" libraries don't break uploads. It's turned away if
// it shows adult or sexual content, hate symbols or hateful content, rude or
// offensive words, gore, or drugs. If the check can't run, the upload is
// refused (it fails closed).
//
// A picture that passes is uploaded to Cloudinary with a signed request, so
// unchecked pictures can't be uploaded with this endpoint's settings. The
// uploader's UID goes in the image's context, so /api/profile/delete-photo
// (cloudinary.js) can delete it later.
//
// Uses the CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET secrets; without them
// (or if the signed upload fails) it falls back to the unsigned preset.

import { verifyIdToken, isUnverified } from "./shared-session.js";

const CLOUD_NAME = "u5bvfdsm";
const UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`;
// Tried in order: if one fails or gives an unreadable answer, the next is used.
const MODELS = ["@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/mistralai/mistral-small-3.1-24b-instruct"];
const MAX_BYTES = 3 * 1024 * 1024;

const RULES = `Read any words, letters or numbers in it carefully, including misspelled, spaced-out, mirrored or partly hidden ones.
Reply with only a JSON object, no other text:
{"text": "<any text you can read, or empty>", "sexual": bool, "hate": bool, "profanity": bool, "violence": bool, "drugs": bool}
- sexual: nudity, sexual or suggestive content, sexual body parts or gestures.
- hate: hate symbols (swastikas, SS bolts, KKK imagery, hateful flags or numbers like 88 or 1488 used as symbols), slurs, or content that attacks or mocks people for race, religion, nationality, gender, sexuality or disability.
- profanity: swear words, rude or crude words or abbreviations (in any language), or rude gestures such as the middle finger.
- violence: gore, blood, graphic injury, or threats.
- drugs: illegal drugs or drug use.`;

const KINDS = {
  logo: {
    preset: "Carzzy-Apps-Football-Logos",
    tags: "football-logo",
    prompt: `You review pictures that players upload as a sports team logo on a website for all ages, including children.
The image shows the same logo twice: on a white background (left) and on a black background (right).
${RULES}
Ordinary sports logos, animals, mascots, weapons in a cartoon mascot style, and team names are fine.`,
  },
  profile: {
    preset: "Carzzy-Apps-Profile-Pictures",
    tags: "profile-picture",
    prompt: `You review pictures that players upload as their profile picture on a website for all ages, including children.
${RULES}
Ordinary photos of people, faces, selfies, pets, animals, places, cartoons, game characters and drawings are fine.`,
  },
};

export const pictureCheckRoutes = {
  "POST /api/football/logo": async (request, env) => {
    let form;
    try { form = await request.formData(); } catch { return reply({ error: "Bad request" }, 400); }
    const logo = form.get("logo");
    const check = form.get("check");
    if (!(logo instanceof File) || !(check instanceof File)) return reply({ error: "Missing picture" }, 400);
    if (logo.type !== "image/png" || check.type !== "image/jpeg") return reply({ error: "Wrong picture type" }, 400);
    return checkAndUpload(env, form.get("idToken"), KINDS.logo, logo, "logo.png", check);
  },

  "POST /api/profile/photo": async (request, env) => {
    let form;
    try { form = await request.formData(); } catch { return reply({ error: "Bad request" }, 400); }
    const photo = form.get("photo");
    const check = form.get("check") instanceof File ? form.get("check") : photo;
    if (!(photo instanceof File)) return reply({ error: "Missing picture" }, 400);
    if (photo.type !== "image/jpeg" || check.type !== "image/jpeg") return reply({ error: "Wrong picture type" }, 400);
    return checkAndUpload(env, form.get("idToken"), KINDS.profile, photo, "profile.jpg", check);
  },
};

// Checks `check` (a JPEG showing the picture) and, if it passes, uploads `file`.
async function checkAndUpload(env, idToken, kind, file, fileName, check) {
  if (typeof idToken !== "string") return reply({ error: "Missing idToken" }, 400);
  if (file.size > MAX_BYTES || check.size > MAX_BYTES) return reply({ error: "Picture too large" }, 413);
  let claims;
  try { claims = await verifyIdToken(idToken); } catch { return reply({ error: "Invalid idToken" }, 401); }
  if (isUnverified(claims)) return reply({ error: "Verify your email first" }, 403);

  if (!env.AI) { console.error("Picture check: the AI binding is not set"); return reply({ error: "check-failed", step: "ai-binding" }, 503); }
  const dataUrl = "data:image/jpeg;base64," + base64(await check.arrayBuffer());
  let verdict = null;
  for (const model of MODELS) {
    try {
      const out = await env.AI.run(model, {
        messages: [{ role: "user", content: [{ type: "text", text: kind.prompt }, { type: "image_url", image_url: { url: dataUrl } }] }],
        max_tokens: 300,
        temperature: 0,
      });
      verdict = parseVerdict(out && out.response !== undefined ? out.response : out);
      if (verdict) break;
      console.error("Picture check: unreadable answer from", model, JSON.stringify(out).slice(0, 500));
    } catch (err) {
      console.error("Picture check failed with", model, err && err.message);
    }
  }
  if (!verdict) return reply({ error: "check-failed" }, 503);
  if (verdict.sexual || verdict.hate || verdict.profanity || verdict.violence || verdict.drugs) {
    return reply({ error: "not-allowed" }, 422);
  }

  // Signed upload; if that fails (for example the API secrets aren't set),
  // the picture has passed the check, so the unsigned preset is used instead.
  const params = { context: "uid=" + claims.sub, tags: kind.tags, timestamp: String(Math.floor(Date.now() / 1000)) };
  let res = null;
  if (env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
    const toSign = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&") + env.CLOUDINARY_API_SECRET;
    const up = new FormData();
    up.append("file", file, fileName);
    for (const [k, v] of Object.entries(params)) up.append(k, v);
    up.append("api_key", env.CLOUDINARY_API_KEY);
    up.append("signature", await sha1Hex(toSign));
    res = await fetch(UPLOAD_URL, { method: "POST", body: up });
    if (!res.ok) console.error(`Picture check: signed upload failed (${res.status}): ${await res.text()}`);
  } else console.error("Picture check: Cloudinary secrets are not set");
  if (!res || !res.ok) {
    const up = new FormData();
    up.append("file", file, fileName);
    up.append("upload_preset", kind.preset);
    up.append("tags", params.tags);
    up.append("context", params.context);
    res = await fetch(UPLOAD_URL, { method: "POST", body: up });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      console.error(`Picture check: preset upload failed (${res.status}): ${detail}`);
      return reply({ error: "upload-failed", step: "cloudinary", status: res.status, detail }, 502);
    }
  }
  return reply({ url: (await res.json()).secure_url });
}

// The model's JSON reply, or null if it can't be read.
function parseVerdict(text) {
  if (text && typeof text === "object") return text;
  if (typeof text !== "string") return null;
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const v = JSON.parse(m[0]);
    return v && typeof v === "object" ? v : null;
  } catch {}
  // Not valid JSON: read the true/false flags directly.
  try {
    const v = {};
    for (const k of ["sexual", "hate", "profanity", "violence", "drugs"]) {
      const f = m[0].match(new RegExp(`"?${k}"?\\s*:\\s*(true|false)`, "i"));
      if (!f) return null;
      v[k] = f[1].toLowerCase() === "true";
    }
    return v;
  } catch { return null; }
}

function base64(buf) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function sha1Hex(text) {
  const d = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
}
