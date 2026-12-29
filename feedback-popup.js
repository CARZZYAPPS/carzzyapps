(() => {
  if (window.self !== window.top) return;
  // Only run once per page, even if a page loads this script more than once.
  if (window.__carzzyFeedbackPopup) return;
  window.__carzzyFeedbackPopup = true;

  const path = window.location.pathname;
  if (/^\/(?:feedback|fdback|admin)(?:\/|$)/i.test(path)) return;
  // Games never show the button or open the form by themselves; only a footer
  // link opens it there. Everything in /games/ is a game except the pages that
  // list games and the leaderboards.
  const isGame = /^\/(?:games\/(?!(?:sports\/?)?(?:index\.html)?$|leaderboards(?:\/|$)).+|other\/radical-clicker(?:\/|$))/i.test(path);
  const submissionStorageKey = "carzzyFeedbackSubmitted";
  const dismissalStorageKey = "carzzyFeedbackDismissedAt";
  const activeTimeStorageKey = "carzzyFeedbackActiveMs";
  // Set when someone closes the "Send Feedback" button with its close icon.
  // The button then stays hidden on every page until the browser tab is closed
  // (sessionStorage); the footer's "Send feedback" link still opens the form.
  const launcherHiddenStorageKey = "carzzyFeedbackLauncherHidden";

  // When the form opens by itself:
  //  - after someone has spent AUTO_OPEN_AFTER_MS on the site in total
  //    (added up across pages, only while the tab is visible),
  //  - never again once they've sent feedback,
  //  - if they close it without sending, not again for dismissalDurationMs,
  //    and then only after another AUTO_OPEN_AFTER_MS on the site.
  // The "Send Feedback" button always opens it.
  const AUTO_OPEN_AFTER_MS = 3 * 60 * 1000;
  const dismissalDurationMs = 7 * 24 * 60 * 60 * 1000;
  const TICK_MS = 5000;
  const CLOSE_ICON = '<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

  const launcherStyles = document.createElement("style");
  launcherStyles.textContent = `
    #feedback-launcher-wrap {
      position: fixed !important;
      right: 8px !important;
      bottom: 8px !important;
      z-index: 999 !important; /* below the navbar and its menu */
      display: block !important;
      margin: 0 !important;
      padding: 0 !important;
    }

    #feedback-launcher {
      position: static !important;
      display: inline-flex !important;
      width: auto !important;
      min-width: 0 !important;
      min-height: 0 !important;
      align-items: center !important;
      justify-content: center !important;
      margin: 0 !important;
      padding: 12px 18px !important;
      border: 1px solid #00d1b2 !important;
      border-radius: 999px !important;
      appearance: none !important;
      background: #080a09 !important;
      box-shadow: 0 5px 18px rgb(0 0 0 / 35%) !important;
      color: #00d1b2 !important;
      font: 700 15px/1.2 'Segoe UI', sans-serif !important;
      letter-spacing: normal !important;
      text-transform: none !important;
      text-align: center !important;
      text-shadow: none !important;
      transform: none !important;
      cursor: pointer !important;
    }

    #feedback-launcher:hover,
    #feedback-launcher:focus-visible {
      background: #00d1b2 !important;
      color: #080a09 !important;
    }

    #feedback-launcher:focus-visible,
    #feedback-launcher-close:focus-visible {
      outline: 2px solid #fff !important;
      outline-offset: 3px !important;
    }

    #feedback-launcher-close {
      position: absolute !important;
      top: -7px !important;
      left: -7px !important;
      display: grid !important;
      place-items: center !important;
      width: 22px !important;
      height: 22px !important;
      min-width: 0 !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 1px solid #00d1b2 !important;
      border-radius: 50% !important;
      appearance: none !important;
      background: #080a09 !important;
      box-shadow: 0 2px 8px rgb(0 0 0 / 45%) !important;
      color: #00d1b2 !important;
      font: 700 13px/1 'Segoe UI', sans-serif !important;
      letter-spacing: normal !important;
      text-transform: none !important;
      transform: none !important;
      cursor: pointer !important;
    }

    #feedback-launcher-close:hover,
    #feedback-launcher-close:focus-visible {
      background: #00d1b2 !important;
      color: #080a09 !important;
    }

  `;
  document.head.append(launcherStyles);

  function getSubmissionStatus() {
    try {
      const savedStatus = localStorage.getItem(submissionStorageKey);
      if (savedStatus === null) {
        localStorage.setItem(submissionStorageKey, "false");
        return false;
      }
      return savedStatus === "true";
    } catch (error) {
      console.error("Unable to read feedback submission status", error);
      return false;
    }
  }

  function saveSubmissionStatus(submitted) {
    try {
      localStorage.setItem(submissionStorageKey, String(submitted));
    } catch (error) {
      console.error("Unable to save feedback submission status", error);
    }
  }

  function isDismissalActive() {
    try {
      const dismissedAt = Number(localStorage.getItem(dismissalStorageKey));
      if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) return false;
      if (Date.now() < dismissedAt + dismissalDurationMs) return true;
      localStorage.removeItem(dismissalStorageKey);
    } catch (error) {
      console.error("Unable to read feedback popup dismissal status", error);
    }
    return false;
  }

  function saveDismissalStatus() {
    try {
      localStorage.setItem(dismissalStorageKey, String(Date.now()));
      localStorage.setItem(activeTimeStorageKey, "0");
    } catch (error) {
      console.error("Unable to save feedback popup dismissal status", error);
    }
  }

  function readActiveTime() {
    try {
      return Number(localStorage.getItem(activeTimeStorageKey)) || 0;
    } catch (error) {
      return 0;
    }
  }

  function addActiveTime(ms) {
    try {
      const total = readActiveTime() + ms;
      localStorage.setItem(activeTimeStorageKey, String(total));
      return total;
    } catch (error) {
      return 0;
    }
  }

  function isBusy() {
    // Don't interrupt someone who is typing or using the navbar menus, or a
    // page that marks itself busy (a game in progress sets data-cz-busy).
    if (document.querySelector("[data-cz-busy]")) return true;
    const active = document.activeElement;
    if (active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))) return true;
    const drawer = document.querySelector(".cz-drawer-backdrop");
    if (drawer && !drawer.hidden) return true;
    const accountMenu = document.querySelector(".cz-account-menu");
    return !!(accountMenu && !accountMenu.hidden);
  }

  function startAutoOpenTimer() {
    if (getSubmissionStatus()) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const elapsed = Math.min(now - last, TICK_MS * 2);
      last = now;
      if (document.visibilityState !== "visible") return;
      if (getSubmissionStatus()) return clearInterval(timer);
      if (isDismissalActive()) return;
      const total = addActiveTime(elapsed);
      if (total >= AUTO_OPEN_AFTER_MS && !isBusy() && !document.querySelector("#feedback-popup")) {
        clearInterval(timer);
        showFeedbackPopup();
      }
    }, TICK_MS);
    document.addEventListener("visibilitychange", () => { last = Date.now(); });
  }

  function showFeedbackPopup(force = false) {
    if (!force && (getSubmissionStatus() || isDismissalActive())) return;
    const openedAutomatically = !force;
    if (document.querySelector("#feedback-popup")) return;

    const previousOverflow = document.documentElement.style.overflow;
    const overlay = document.createElement("div");
    overlay.id = "feedback-popup";
    overlay.innerHTML = `
      <style>
        #feedback-popup {
          position: fixed;
          inset: 0;
          z-index: 10000;
          display: grid;
          place-items: center;
          padding: 16px;
          background: rgb(0 0 0 / 72%);
          animation: feedback-popup-in 160ms ease-out;
        }

        @keyframes feedback-popup-in {
          from { opacity: 0; }
        }

        /* Same card as the poll popup. */
        #feedback-popup .feedback-popup__dialog {
          position: relative;
          box-sizing: border-box;
          width: min(480px, 100%);
          overflow: hidden;
          border: 1px solid #00d1b2;
          border-radius: 16px;
          background: #0d1110;
          box-shadow: 0 20px 70px rgb(0 0 0 / 55%);
        }

        /* The form reports its height once it loads (see handleMessage). */
        #feedback-popup iframe {
          display: block;
          width: 100%;
          height: 560px;
          max-height: calc(100dvh - 34px);
          border: 0;
          background: #0d1110;
          color-scheme: dark;
          opacity: 0;
          transition: opacity 160ms ease;
        }

        #feedback-popup iframe.is-ready {
          opacity: 1;
        }

        #feedback-popup .feedback-popup__dialog:focus {
          outline: none;
        }

        #feedback-popup .feedback-popup__close {
          position: absolute;
          top: 14px;
          right: 14px;
          display: grid;
          place-items: center;
          width: 36px;
          height: 36px;
          min-width: 0;
          min-height: 0;
          margin: 0;
          padding: 0;
          border: 0;
          border-radius: 50%;
          background: #0d1110;
          box-shadow: none;
          color: #a9b4af;
          font-size: 18px;
          cursor: pointer;
        }

        #feedback-popup .feedback-popup__close:hover {
          background: #1b2421;
          color: #fff;
        }

        #feedback-popup .feedback-popup__close:focus-visible {
          outline: 2px solid #fff;
          outline-offset: 2px;
        }

        @media (prefers-reduced-motion: reduce) {
          #feedback-popup { animation: none; }
          #feedback-popup iframe { transition: none; }
        }
      </style>
      <div class="feedback-popup__dialog" role="dialog" aria-modal="true" aria-label="Send feedback" tabindex="-1">
        <button class="feedback-popup__close" type="button" aria-label="Close feedback form">${CLOSE_ICON}</button>
        <iframe src="/feedback/?embed=1" title="Feedback form"></iframe>
      </div>
    `;

    const dialog = overlay.querySelector(".feedback-popup__dialog");
    const closeButton = overlay.querySelector(".feedback-popup__close");
    const frame = overlay.querySelector("iframe");

    const previousFocus = document.activeElement;
    let submitted = false;

    function closePopup() {
      // Closing a popup that opened by itself without sending counts as
      // "not now", so it waits before asking again.
      if (openedAutomatically && !submitted) saveDismissalStatus();
      overlay.remove();
      document.documentElement.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeydown);
      window.removeEventListener("message", handleMessage);
      document.removeEventListener("focusin", keepFocus);
      previousFocus?.focus?.({ preventScroll: true });
    }

    function handleKeydown(event) {
      if (event.key === "Escape") closePopup();
    }

    // Tabbing out of the popup goes back to its first button.
    function keepFocus(event) {
      if (!overlay.contains(event.target)) closeButton.focus({ preventScroll: true });
    }

    // Messages from /feedback/. After sending, the form shows a thank-you with
    // a Done button, so the popup stays open until that's pressed.
    function handleMessage(event) {
      if (event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
      const { type, height } = event.data || {};
      if (type === "carzzy-feedback-height" && height > 0) {
        frame.style.height = `${height}px`;
        frame.classList.add("is-ready");
      } else if (type === "carzzy-feedback-submitted") {
        submitted = true;
        saveSubmissionStatus(true);
      } else if (type === "carzzy-feedback-close") {
        closePopup();
      }
    }

    // Show the page even if it never reports a height.
    frame.addEventListener("load", () => frame.classList.add("is-ready"));
    closeButton.addEventListener("click", () => closePopup());
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closePopup();
    });
    window.addEventListener("keydown", handleKeydown);
    window.addEventListener("message", handleMessage);
    document.documentElement.style.overflow = "hidden";
    document.body.append(overlay);
    document.addEventListener("focusin", keepFocus);
    dialog.focus({ preventScroll: true });
  }

  function isLauncherHidden() {
    try {
      return sessionStorage.getItem(launcherHiddenStorageKey) === "true";
    } catch (error) {
      return false;
    }
  }

  function addLauncher() {
    if (document.querySelector("#feedback-launcher-wrap")) return;
    if (isLauncherHidden()) return;

    const wrap = document.createElement("div");
    wrap.id = "feedback-launcher-wrap";

    const launcher = document.createElement("button");
    launcher.id = "feedback-launcher";
    launcher.type = "button";
    launcher.textContent = "Send Feedback";
    launcher.setAttribute("aria-label", "Open feedback form");
    launcher.addEventListener("click", () => showFeedbackPopup(true));

    const close = document.createElement("button");
    close.id = "feedback-launcher-close";
    close.type = "button";
    close.innerHTML = CLOSE_ICON;
    close.setAttribute("aria-label", "Hide the Send Feedback button");
    close.title = "Hide";
    close.addEventListener("click", () => {
      try {
        sessionStorage.setItem(launcherHiddenStorageKey, "true");
      } catch (error) {
        console.error("Unable to save feedback button setting", error);
      }
      wrap.remove();
    });

    wrap.append(launcher, close);
    document.body.append(wrap);
  }

  // Links marked data-feedback-popup (like "Send feedback" in the site footer)
  // open the popup instead of going to /feedback/. Their href stays as a
  // fallback for when this script hasn't loaded, and for ctrl/cmd-click.
  function handleFeedbackLinks() {
    document.addEventListener("click", (event) => {
      const link = event.target.closest?.("a[data-feedback-popup]");
      if (!link) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      showFeedbackPopup(true);
    });
  }

  function start() {
    handleFeedbackLinks();
    if (isGame) return;
    addLauncher();
    startAutoOpenTimer();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();