// Server-side code for www.carzzyapps.com.
// Only requests under /api/ reach this file (see "run_worker_first" in
// wrangler.jsonc); everything else is served from the static site.
//
// Add an endpoint by adding a route to `routes` below. Secrets (API keys,
// e.g. a Stripe secret key) go in Cloudflare, never in this repo:
//   npx wrangler secret put STRIPE_SECRET_KEY
// and are read here as env.STRIPE_SECRET_KEY.

import { authRoutes, authPreflight } from "./shared-session.js";
import { leaderboardRoutes, adminLeaderboardRoutes, adminPreflight } from "./leaderboard.js";
import { cloudinaryRoutes } from "./cloudinary.js";
import { xpRoutes } from "./xp.js";
import { pictureCheckRoutes } from "./picture-check.js";
import { footballRoutes } from "./football.js";
import { raceRoutes } from "./race.js";
import { contactRoutes } from "./contact.js";
import { nameRoutes } from "./names.js";

const routes = {
  "GET /api/hello": () => json({ message: "Hello from Cloudflare Workers" }),
  ...authRoutes,
  ...leaderboardRoutes,
  ...adminLeaderboardRoutes,
  ...cloudinaryRoutes,
  ...xpRoutes,
  ...pictureCheckRoutes,
  ...footballRoutes,
  ...raceRoutes,
  ...contactRoutes,
  ...nameRoutes,
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      if (request.method === "OPTIONS" && url.pathname.startsWith("/api/auth/")) {
        return authPreflight(request);
      }
      if (request.method === "OPTIONS" && url.pathname.startsWith("/api/admin/")) {
        return adminPreflight();
      }
      const handler = routes[`${request.method} ${url.pathname}`];
      if (!handler) return json({ error: "Not found" }, 404);
      try {
        return await handler(request, env, ctx);
      } catch (err) {
        console.error(err);
        return json({ error: "Server error", detail: String((err && err.message) || err).slice(0, 300) }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  },
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
