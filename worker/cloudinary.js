// Deletes a profile picture from Cloudinary when its owner removes it. Also
// used for uploaded Carzzy Football team logos (games/sports/football/js/logo-upload.js),
// which carry the uploader's UID the same way.
//
//   POST /api/profile/delete-photo   body: { idToken, url }
//
// The account page uploads profile pictures straight to Cloudinary (unsigned
// preset) with the uploader's UID in the image's context (`uid=<uid>`).
// Deleting needs the API secret, so it happens here. An image is deleted only
// if its context UID is the signed-in caller's, so nobody can delete someone
// else's picture by sending its URL. Pictures uploaded before the UID was
// added have no context UID and are left alone.
//
// Needs two Cloudflare secrets:
//   CLOUDINARY_API_KEY
//   CLOUDINARY_API_SECRET

import { verifyIdToken } from "./shared-session.js";

const CLOUD_NAME = "u5bvfdsm";
const API = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/resources/image/upload`;

export const cloudinaryRoutes = {
  "POST /api/profile/delete-photo": async (request, env) => {
    const body = await request.json().catch(() => ({}));
    if (typeof body.idToken !== "string") return reply({ error: "Missing idToken" }, 400);
    let claims;
    try {
      claims = await verifyIdToken(body.idToken);
    } catch (err) {
      return reply({ error: "Invalid idToken" }, 401);
    }
    const publicId = publicIdOf(body.url);
    if (!publicId) return reply({ error: "Not a Cloudinary profile picture" }, 400);
    if (!env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) throw new Error("Cloudinary secrets are not set");
    const auth = "Basic " + btoa(`${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`);

    const info = await fetch(`${API}/${encodeURI(publicId)}`, { headers: { Authorization: auth } });
    if (info.status === 404) return reply({ ok: true, deleted: false });   // already gone
    if (!info.ok) throw new Error(`Cloudinary lookup failed (${info.status}): ${await info.text()}`);
    const resource = await info.json();
    const owner = resource.context && resource.context.custom && resource.context.custom.uid;
    if (owner !== claims.sub) return reply({ error: "Not your picture" }, 403);

    const params = new URLSearchParams({ "public_ids[]": publicId, invalidate: "true" });
    const del = await fetch(`${API}?${params}`, { method: "DELETE", headers: { Authorization: auth } });
    if (!del.ok) throw new Error(`Cloudinary delete failed (${del.status}): ${await del.text()}`);
    return reply({ ok: true, deleted: true });
  },
};

// The public ID in a URL like
// https://res.cloudinary.com/u5bvfdsm/image/upload/v1712345678/folder/name.jpg
// (folder/name), or null if it isn't an image upload on our cloud.
function publicIdOf(url) {
  if (typeof url !== "string" || url.length > 2048) return null;
  let u;
  try { u = new URL(url); } catch (_) { return null; }
  if (u.protocol !== "https:" || u.hostname !== "res.cloudinary.com") return null;
  const prefix = `/${CLOUD_NAME}/image/upload/`;
  if (!u.pathname.startsWith(prefix)) return null;
  let rest = decodeURIComponent(u.pathname.slice(prefix.length)).replace(/^v\d+\//, "");
  rest = rest.replace(/\.[a-z0-9]+$/i, "");
  if (!rest || rest.includes("..") || /[\s?#]/.test(rest)) return null;
  return rest;
}

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
