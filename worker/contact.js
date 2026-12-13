// Forwards contact-page messages to Formcarry, so the Formcarry endpoint URL
// stays out of the page source.
//
//   POST /api/contact   body: the contact form (multipart or urlencoded)
//
// Needs the Cloudflare secret FORMCARRY_URL (the form's endpoint, e.g.
// https://formcarry.com/s/XXXX). The deploy workflow copies it from the
// repository secret of the same name.
//
// The page sends with fetch and `Accept: application/json` and gets
// Formcarry's JSON answer back. Without JavaScript the browser posts the form
// here directly and is sent back to the contact page afterwards.

const MAX_BODY = 64 * 1024;   // text fields and attachment links only

export const contactRoutes = {
  "POST /api/contact": async (request, env) => {
    const wantsJson = (request.headers.get("Accept") || "").includes("application/json");
    const back = (status) => wantsJson
      ? reply({ code: status, status: status === 200 ? "success" : "error" }, status)
      : Response.redirect(new URL(`/contact-us/?sent=${status === 200 ? 1 : 0}`, request.url).toString(), 303);

    if (!env.FORMCARRY_URL) {
      console.error("FORMCARRY_URL is not set");
      return back(503);
    }
    const type = request.headers.get("Content-Type") || "";
    if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(type)) return back(415);
    const body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY) return back(413);

    const headers = { "Content-Type": type, Accept: "application/json" };
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip) headers["X-Forwarded-For"] = ip;
    const ua = request.headers.get("User-Agent");
    if (ua) headers["User-Agent"] = ua;

    const response = await fetch(env.FORMCARRY_URL, { method: "POST", headers, body });
    const text = await response.text();
    if (!wantsJson) return back(response.ok ? 200 : 502);
    return new Response(text, {
      status: response.status,
      headers: { "Content-Type": response.headers.get("Content-Type") || "application/json; charset=utf-8" },
    });
  },
};

function reply(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
