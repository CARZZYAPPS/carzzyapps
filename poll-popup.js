/*
    Poll popup
    ----------
    Shows a poll made in the Polls workspace on admin.carzzyapps.com. Nothing to
    edit here for a new poll: it appears once its status is "open" and stops
    when it's closed. Loaded by nav-bar.js, which also saves the first visit.

    A poll opens shortly after a page loads, one per page, for visitors who:
     - aren't brand new (first visit at least NEW_VISITOR_MS ago),
     - haven't answered it in this browser,
     - haven't closed it in the last SNOOZE_MS.
    It never interrupts: if they've already clicked or pressed a key on the
    page (like starting a game), it waits for the next page.

    Answers are anonymous: only the choice (or text) and the time are sent, with
    no account, name or visitor ID. Visitors must never be signed in to the
    ca-feedback-89122 project, where every account is an admin.
    The rules for answers are in firestore.rules in the admin repo.
*/
(() => {
  if (window.self !== window.top || window.__carzzyPollPopup) return;
  window.__carzzyPollPopup = true;
  if (/^\/(?:feedback|fdback|admin|football|auth|under-construction)(?:\/|$)/i.test(location.pathname)) return;

  const DAY = 24 * 60 * 60 * 1000;
  const NEW_VISITOR_MS = DAY;
  const SNOOZE_MS = DAY;
  const SHOW_AFTER_MS = 1500;
  const CACHE_MS = 5 * 60 * 1000;
  const FIRST_SEEN_KEY = "carzzyFirstSeenAt";
  const ANSWERED_KEY = "carzzyPollsAnswered";
  const SNOOZED_KEY = "carzzyPollsSnoozed";
  const CACHE_KEY = "carzzyOpenPolls";
  const DOCUMENTS = "projects/ca-feedback-89122/databases/(default)/documents";
  const API = `https://firestore.googleapis.com/v1/${DOCUMENTS}`;
  const API_KEY = "?key=AIzaSyC-p2GVENAFsrrRU7owYuLcxXx5dlpYUp4";

  function read(store, key, fallback) {
    try { return JSON.parse(store.getItem(key)) ?? fallback; } catch (error) { return fallback; }
  }
  function mark(key, id) {
    try {
      localStorage.setItem(key, JSON.stringify({ ...read(localStorage, key, {}), [id]: Date.now() }));
    } catch (error) {
      console.warn("Could not save the poll status.", error);
    }
  }

  // No saved first visit (storage blocked) counts as new, because an answer
  // couldn't be remembered either and the poll would keep coming back.
  const firstSeen = Number(read(localStorage, FIRST_SEEN_KEY, 0));
  if (!firstSeen || Date.now() - firstSeen < NEW_VISITOR_MS) return;

  let interacted = false;
  const onInteract = () => { interacted = true; };
  window.addEventListener("pointerdown", onInteract, { capture: true, passive: true });
  window.addEventListener("keydown", onInteract, { capture: true, passive: true });

  function isBusy() {
    if (interacted) return true;
    // Another popup, a closed-site screen, or a game in progress.
    if (document.querySelector("#feedback-popup, #shabbos-gate, #uc-gate, [data-cz-busy]")) return true;
    const active = document.activeElement;
    return !!active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
  }

  function post(path, body) {
    return fetch(`${API}:${path}${API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then((response) => {
      if (!response.ok) throw Object.assign(new Error(`Firestore ${response.status}`), { status: response.status });
      return response.json();
    });
  }

  async function openPolls() {
    const cached = read(sessionStorage, CACHE_KEY, null);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.polls;
    const rows = await post("runQuery", { structuredQuery: {
      from: [{ collectionId: "polls" }],
      where: { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "open" } } },
      limit: 20
    } });
    const polls = rows.filter((row) => row.document?.fields).map(({ document: { name, fields } }) => ({
      id: name.split("/").pop(),
      template: fields.template?.stringValue || "",
      type: fields.type?.stringValue || "single",
      question: fields.question?.stringValue || "",
      description: fields.description?.stringValue || "",
      options: (fields.options?.arrayValue?.values || []).map((value) => value.stringValue || ""),
      createdAt: fields.createdAt?.timestampValue || ""
    })).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), polls })); } catch (error) { /* ignore */ }
    return polls;
  }

  function sendAnswer(poll, answer) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(15)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const fields = poll.type === "text"
      ? { text: { stringValue: answer } }
      : { choices: { arrayValue: { values: answer.map((index) => ({ integerValue: String(index) })) } } };
    return post("commit", { writes: [{
      update: { name: `${DOCUMENTS}/polls/${poll.id}/votes/${id}`, fields },
      updateTransforms: [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }],
      currentDocument: { exists: false }
    }] });
  }

  const CSS = `
    #poll-popup, #poll-popup * { box-sizing: border-box; }
    #poll-popup { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 72%); font-family: 'Segoe UI', system-ui, sans-serif; text-align: left; }
    #poll-popup .pp-dialog { position: relative; width: min(460px, 100%); max-height: calc(100dvh - 32px); overflow: auto; margin: 0; padding: 26px 24px 22px; border: 1px solid #00d1b2; border-radius: 16px; background: #0d1110; color: #edf2ef; box-shadow: 0 20px 70px rgb(0 0 0 / 55%); }
    #poll-popup .pp-tag { margin: 0 0 8px; color: #00d1b2; font-size: 13px; font-weight: 700; }
    #poll-popup h2 { margin: 0 36px 6px 0; color: #fff; font: 700 21px/1.3 'Segoe UI', system-ui, sans-serif; letter-spacing: normal; text-align: left; text-shadow: none; overflow-wrap: anywhere; }
    #poll-popup p { margin: 0; color: #a9b4af; font-size: 14px; line-height: 1.5; overflow-wrap: anywhere; }
    #poll-popup fieldset { display: grid; gap: 8px; min-width: 0; margin: 18px 0 0; padding: 0; border: 0; }
    #poll-popup .pp-option { position: relative; display: flex; align-items: center; gap: 11px; min-height: 46px; margin: 0; padding: 10px 14px; border: 1px solid #34403c; border-radius: 10px; background: #141a18; color: #edf2ef; font-size: 15px; line-height: 1.35; cursor: pointer; overflow-wrap: anywhere; }
    #poll-popup .pp-option:hover { border-color: #00d1b2; }
    #poll-popup .pp-option:has(input:checked) { border-color: #00d1b2; background: #0c2f2a; }
    #poll-popup .pp-option:has(input:focus-visible) { outline: 2px solid #fff; outline-offset: 2px; }
    #poll-popup .pp-option input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: #00d1b2; }
    #poll-popup .pp-option span { min-width: 0; }
    #poll-popup .pp-tiles { grid-template-columns: repeat(var(--pp-columns), minmax(0, 1fr)); }
    #poll-popup .pp-tiles .pp-option { justify-content: center; padding: 10px 4px; text-align: center; }
    #poll-popup .pp-tiles .pp-option input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
    #poll-popup .pp-versus .pp-option { min-height: 96px; padding: 14px; font-weight: 700; }
    #poll-popup .pp-stars .pp-option { border-color: transparent; background: none; color: #4a5752; }
    #poll-popup .pp-stars .pp-option.is-on { color: #00d1b2; }
    #poll-popup .pp-stars svg { display: block; width: 34px; height: 34px; }
    #poll-popup textarea { width: 100%; min-height: 110px; margin: 18px 0 0; padding: 12px; border: 1px solid #34403c; border-radius: 10px; background: #141a18; color: #edf2ef; font: 400 15px/1.5 'Segoe UI', system-ui, sans-serif; resize: vertical; }
    #poll-popup textarea:focus { border-color: #00d1b2; outline: none; }
    #poll-popup .pp-error { min-height: 21px; margin-top: 8px; color: #ff9996; }
    #poll-popup .pp-foot { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 4px; }
    #poll-popup .pp-foot p { font-size: 12.5px; }
    #poll-popup button { width: auto; margin: 0; font-family: inherit; letter-spacing: normal; text-transform: none; cursor: pointer; }
    #poll-popup .pp-send { flex: none; min-height: 42px; padding: 0 20px; border: 0; border-radius: 999px; background: #00d1b2; color: #07110f; font-size: 15px; font-weight: 700; }
    #poll-popup .pp-send:disabled { opacity: .6; cursor: wait; }
    #poll-popup .pp-close { position: absolute; top: 14px; right: 14px; display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #a9b4af; font-size: 18px; }
    #poll-popup .pp-close:hover { background: #1b2421; color: #fff; }
    #poll-popup button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    @media (max-width: 420px) { #poll-popup .pp-dialog { padding: 22px 16px 18px; } }
  `;
  const CLOSE_ICON = '<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  const STAR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor"><path d="m12 2.5 2.9 6.2 6.8.8-5 4.6 1.3 6.7L12 17.5l-6 3.3 1.3-6.7-5-4.6 6.8-.8Z"/></svg>';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function buildAnswers(poll) {
    if (poll.type === "text") {
      const area = el("textarea");
      area.maxLength = 500;
      area.placeholder = "Type your answer";
      area.setAttribute("aria-labelledby", "pp-question");
      return { node: area, value: () => area.value.trim() };
    }
    const set = el("fieldset");
    set.setAttribute("aria-labelledby", "pp-question");
    const columns = poll.type === "rating" ? 5 : poll.type === "scale" ? 6 : poll.template === "this-or-that" ? 2 : 0;
    if (columns) {
      set.classList.add("pp-tiles");
      set.style.setProperty("--pp-columns", columns);
      if (poll.type === "rating") set.classList.add("pp-stars");
      if (columns === 2) set.classList.add("pp-versus");
    }
    const inputs = poll.options.map((option) => {
      const label = el("label", "pp-option");
      const input = el("input");
      input.type = poll.type === "multi" ? "checkbox" : "radio";
      input.name = "poll-answer";
      label.append(input);
      if (poll.type === "rating") {
        input.setAttribute("aria-label", `${option} ${option === "1" ? "star" : "stars"}`);
        label.insertAdjacentHTML("beforeend", STAR_ICON);
      } else {
        label.append(el("span", "", option));
      }
      set.append(label);
      return input;
    });
    const value = () => inputs.flatMap((input, index) => (input.checked ? [index] : []));
    if (poll.type === "rating") {
      set.addEventListener("change", () => {
        const chosen = value()[0];
        inputs.forEach((input, index) => input.parentNode.classList.toggle("is-on", index <= chosen));
      });
    }
    return { node: set, value };
  }

  function show(poll) {
    const overlay = el("div");
    overlay.id = "poll-popup";
    // Keeps the feedback form from opening on top of it.
    overlay.setAttribute("data-cz-busy", "");
    const dialog = el("form", "pp-dialog");
    dialog.noValidate = true;
    dialog.tabIndex = -1;
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "pp-question");

    const title = el("h2", "", poll.question);
    title.id = "pp-question";
    const close = el("button", "pp-close");
    close.type = "button";
    close.setAttribute("aria-label", "Close poll");
    close.innerHTML = CLOSE_ICON;
    const answers = buildAnswers(poll);
    const error = el("p", "pp-error");
    error.setAttribute("role", "alert");
    const send = el("button", "pp-send", "Send answer");
    send.type = "submit";
    const foot = el("div", "pp-foot");
    foot.append(el("p", "", "Your answer is anonymous."), send);
    dialog.append(el("p", "pp-tag", "Quick question"), title);
    if (poll.description) dialog.append(el("p", "", poll.description));
    if (poll.type === "multi") dialog.append(el("p", "", "Pick as many as you like."));
    dialog.append(answers.node, error, foot, close);
    const style = el("style", "", CSS);
    overlay.append(style, dialog);

    const previousFocus = document.activeElement;
    const previousOverflow = document.documentElement.style.overflow;
    let done = false;
    let sending = false;

    function dismiss() {
      if (sending) return;
      if (!done) mark(SNOOZED_KEY, poll.id);
      overlay.remove();
      document.removeEventListener("keydown", onKeydown, true);
      document.documentElement.style.overflow = previousOverflow;
      previousFocus?.focus?.({ preventScroll: true });
    }

    // Keep keys away from the page underneath (games listen for them), and
    // Tab inside the popup.
    function onKeydown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      } else if (event.key === "Tab") {
        const stops = [...dialog.querySelectorAll("input, textarea, button")].filter((node) => !node.disabled);
        const first = stops[0];
        const last = stops[stops.length - 1];
        const active = document.activeElement;
        if (!dialog.contains(active) || (event.shiftKey ? active === first || active === dialog : active === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    }
    for (const type of ["keydown", "keyup", "keypress"]) {
      overlay.addEventListener(type, (event) => event.stopPropagation());
    }

    function finish(heading, message) {
      done = true;
      title.textContent = heading;
      const button = el("button", "pp-send", "Close");
      button.type = "button";
      button.addEventListener("click", dismiss);
      const end = el("div", "pp-foot");
      end.style.marginTop = "18px";
      end.append(el("span"), button);
      dialog.replaceChildren(title, el("p", "", message), end, close);
      button.focus();
    }

    dialog.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (sending || done) return;
      const answer = answers.value();
      if (!answer.length) {
        error.textContent = poll.type === "text" ? "Type an answer first." : "Pick an answer first.";
        return;
      }
      sending = true;
      send.disabled = true;
      send.textContent = "Sending…";
      error.textContent = "";
      try {
        await sendAnswer(poll, answer);
        mark(ANSWERED_KEY, poll.id);
        sending = false;
        finish("Thanks for your answer!", "It helps us decide what to work on next.");
      } catch (failure) {
        console.warn("Could not send the poll answer.", failure);
        sending = false;
        if (failure.status === 403 || failure.status === 404) {
          // Closed or deleted since this page loaded.
          try { sessionStorage.removeItem(CACHE_KEY); } catch (ignored) { /* ignore */ }
          finish("This poll has closed", "Thanks anyway. We’ll have another one soon.");
          return;
        }
        send.disabled = false;
        send.textContent = "Send answer";
        error.textContent = "That didn’t send. Check your connection and try again.";
      }
    });
    dialog.addEventListener("input", () => { error.textContent = ""; });
    close.addEventListener("click", dismiss);
    overlay.addEventListener("click", (event) => { if (event.target === overlay) dismiss(); });
    document.addEventListener("keydown", onKeydown, true);
    document.documentElement.style.overflow = "hidden";
    document.body.append(overlay);
    dialog.focus({ preventScroll: true });
  }

  function whenVisible() {
    if (document.visibilityState === "visible") return Promise.resolve();
    return new Promise((resolve) => {
      document.addEventListener("visibilitychange", function check() {
        if (document.visibilityState !== "visible") return;
        document.removeEventListener("visibilitychange", check);
        resolve();
      });
    });
  }

  async function start() {
    try {
      await whenVisible();
      const [polls] = await Promise.all([openPolls(), new Promise((resolve) => setTimeout(resolve, SHOW_AFTER_MS))]);
      const answered = read(localStorage, ANSWERED_KEY, {});
      const snoozed = read(localStorage, SNOOZED_KEY, {});
      const poll = polls.find(({ id }) => !answered[id] && !(Date.now() - snoozed[id] < SNOOZE_MS));
      if (poll && !isBusy()) show(poll);
    } catch (error) {
      console.warn("Could not load polls.", error);
    } finally {
      window.removeEventListener("pointerdown", onInteract, { capture: true });
      window.removeEventListener("keydown", onInteract, { capture: true });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
