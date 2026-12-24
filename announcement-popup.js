/*
    Announcement popup
    ------------------
    Shows announcements published in the Announcements workspace on
    admin.carzzyapps.com. Nothing to edit here for a new one. Loaded by
    nav-bar.js; home page only. The newest one a visitor hasn't closed in this
    browser opens, one per page load, before any poll (poll-popup.js).
    The admin page's preview copies the .ap-* styles below: change both.
*/
(() => {
  if (window.self !== window.top || window.__carzzyAnnouncementPopup) return;
  window.__carzzyAnnouncementPopup = true;
  if (!/^\/(?:index\.html)?$/i.test(location.pathname)) return;

  const CLOSED_KEY = "carzzyAnnouncementsClosed";
  const SHOW_AFTER_MS = 500;
  const QUERY_URL = "https://firestore.googleapis.com/v1/projects/ca-feedback-89122/databases/(default)/documents:runQuery?key=AIzaSyC-p2GVENAFsrrRU7owYuLcxXx5dlpYUp4";
  const ACCENTS = { teal: "#00d1b2", blue: "#66aaff", violet: "#b49aff", amber: "#f3c779" };
  const LAYOUTS = ["center", "full", "banner", "corner"];

  function readClosed() {
    try { return JSON.parse(localStorage.getItem(CLOSED_KEY)) || {}; } catch (error) { return {}; }
  }
  function saveClosed(id) {
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify({ ...readClosed(), [id]: Date.now() }));
    } catch (error) {
      console.warn("Could not save the closed announcement.", error);
    }
  }

  function isBusy() {
    if (document.querySelector("#feedback-popup, #shabbos-gate, #uc-gate, [data-cz-busy]")) return true;
    const active = document.activeElement;
    return !!active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
  }

  function safeLink(value) {
    try {
      const url = new URL(value, location.origin);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
    } catch (error) { return ""; }
  }

  async function loadAnnouncements() {
    const response = await fetch(QUERY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ structuredQuery: {
        from: [{ collectionId: "announcements" }],
        where: { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "published" } } },
        limit: 50
      } })
    });
    if (!response.ok) throw new Error(`Firestore ${response.status}`);
    return (await response.json()).filter((row) => row.document?.fields).map(({ document: { name, fields } }) => {
      const text = (key) => fields[key]?.stringValue || "";
      const size = (key, fallback) => Number(fields[key]?.integerValue) || fallback;
      return {
        id: name.split("/").pop(),
        title: text("title"),
        text: text("text"),
        layout: LAYOUTS.includes(text("layout")) ? text("layout") : "center",
        titleSize: size("titleSize", 26),
        textSize: size("textSize", 16),
        centered: text("align") === "center",
        accent: ACCENTS[text("accent")] || ACCENTS.teal,
        buttonText: text("buttonText"),
        buttonUrl: safeLink(text("buttonUrl")),
        createdAt: fields.createdAt?.timestampValue || ""
      };
    }).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  const CSS = `
    #announcement-popup, #announcement-popup * { box-sizing: border-box; }
    #announcement-popup { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 72%); font-family: 'Segoe UI', system-ui, sans-serif; text-align: left; }
    #announcement-popup.ap-corner { inset: auto auto 0 0; max-width: 100%; background: none; }
    #announcement-popup.ap-banner { inset: auto 0 0; padding: 0; background: none; }
    #announcement-popup.ap-full { padding: 0; }
    #announcement-popup .ap-card { position: relative; width: min(460px, 100%); max-height: calc(100dvh - 32px); overflow: auto; margin: 0; padding: 30px 28px 26px; border: 1px solid var(--ap); border-radius: 16px; background: #0d1110; color: #edf2ef; box-shadow: 0 20px 70px rgb(0 0 0 / 55%); outline: none; }
    #announcement-popup.ap-corner .ap-card { width: 340px; max-width: 100%; padding: 22px 20px 20px; }
    #announcement-popup.ap-banner .ap-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px 22px; width: 100%; max-height: 60dvh; padding: 16px 56px 16px 22px; border-width: 1px 0 0; border-radius: 0; }
    #announcement-popup.ap-full .ap-card { display: flex; flex-direction: column; width: 100%; height: 100dvh; max-height: none; padding: 60px max(24px, calc(50% - 340px)); border: 0; border-radius: 0; }
    #announcement-popup.ap-full .ap-copy { margin-top: auto; }
    #announcement-popup.ap-full .ap-card > :nth-last-child(2) { margin-bottom: auto; }
    #announcement-popup .ap-title { margin: 0; padding: 0 26px 0 0; color: var(--ap); font-family: inherit; font-weight: 700; line-height: 1.2; letter-spacing: normal; text-align: inherit; text-shadow: none; overflow-wrap: anywhere; }
    #announcement-popup .ap-text { margin: 10px 0 0; color: #d3dbd7; line-height: 1.5; text-align: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
    #announcement-popup .ap-link { display: inline-block; margin-top: 20px; padding: 11px 22px; border-radius: 999px; background: var(--ap); color: #07110f; font-size: 15px; font-weight: 700; text-decoration: none; }
    #announcement-popup .ap-link:hover { filter: brightness(1.1); }
    #announcement-popup .ap-centered { text-align: center; }
    #announcement-popup .ap-centered .ap-title { padding: 0 26px; }
    #announcement-popup .ap-copy { min-width: 0; }
    #announcement-popup.ap-banner .ap-copy { max-width: 760px; }
    #announcement-popup.ap-banner .ap-title { padding: 0; }
    #announcement-popup.ap-banner .ap-text { margin-top: 4px; }
    #announcement-popup.ap-banner .ap-link { margin-top: 0; }
    #announcement-popup .ap-close { position: absolute; top: 12px; right: 12px; display: grid; place-items: center; width: 36px; height: 36px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #a9b4af; font-size: 18px; cursor: pointer; }
    #announcement-popup .ap-close:hover { background: #1b2421; color: #fff; }
    #announcement-popup .ap-close:focus-visible, #announcement-popup .ap-link:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  `;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function show(item) {
    // Cards in the center and full screen cover the page; the banner and
    // corner card leave it usable.
    const modal = item.layout === "center" || item.layout === "full";
    const wrap = el("div", `ap-${item.layout}`);
    wrap.id = "announcement-popup";
    wrap.style.setProperty("--ap", item.accent);
    // Keeps the poll and feedback popups from opening on top of it.
    wrap.setAttribute("data-cz-busy", "");
    const card = el("section", `ap-card${item.centered ? " ap-centered" : ""}`);
    card.tabIndex = -1;
    card.setAttribute("role", modal ? "dialog" : "region");
    if (modal) card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "ap-title");

    // Sizes shrink on narrow screens so long words still fit.
    const title = el("h2", "ap-title", item.title);
    title.id = "ap-title";
    title.style.fontSize = `min(${item.titleSize}px, 11vw)`;
    const copy = el("div", "ap-copy");
    copy.append(title);
    if (item.text) {
      const text = el("p", "ap-text", item.text);
      text.style.fontSize = `min(${item.textSize}px, 7vw)`;
      copy.append(text);
    }
    card.append(copy);
    if (item.buttonText && item.buttonUrl) {
      const link = el("a", "ap-link", item.buttonText);
      link.href = item.buttonUrl;
      link.addEventListener("click", () => saveClosed(item.id));
      const holder = el("div");
      holder.append(link);
      card.append(holder);
    }
    const close = el("button", "ap-close");
    close.type = "button";
    close.setAttribute("aria-label", "Close announcement");
    close.innerHTML = '<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    card.append(close);
    wrap.append(el("style", "", CSS), card);

    const previousFocus = document.activeElement;
    const previousOverflow = document.documentElement.style.overflow;

    function dismiss() {
      saveClosed(item.id);
      wrap.remove();
      document.removeEventListener("keydown", onKeydown, true);
      if (!modal) return;
      document.documentElement.style.overflow = previousOverflow;
      previousFocus?.focus?.({ preventScroll: true });
    }
    function onKeydown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      } else if (modal && event.key === "Tab") {
        const stops = [...card.querySelectorAll("a, button")];
        const active = document.activeElement;
        const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
        if (!stops.includes(active) || active === edge) {
          event.preventDefault();
          (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
        }
      }
    }

    close.addEventListener("click", dismiss);
    if (modal) wrap.addEventListener("click", (event) => { if (event.target === wrap) dismiss(); });
    // Escape closes the banner and corner card only while focus is in them.
    (modal ? document : wrap).addEventListener("keydown", onKeydown, true);
    document.body.append(wrap);
    if (modal) {
      document.documentElement.style.overflow = "hidden";
      card.focus({ preventScroll: true });
    }
  }

  async function start() {
    try {
      const [items] = await Promise.all([loadAnnouncements(), new Promise((resolve) => setTimeout(resolve, SHOW_AFTER_MS))]);
      const closed = readClosed();
      const item = items.find(({ id, title }) => title && !closed[id]);
      if (item && !isBusy()) show(item);
    } catch (error) {
      console.warn("Could not load announcements.", error);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
