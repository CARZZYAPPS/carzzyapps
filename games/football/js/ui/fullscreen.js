// Full screen: a corner button and the U key. The whole page goes full screen (not
// just the game) so dialogs added to <body> still show; the navbar is hidden by CSS.
// Where the browser can't do it (iPhone), the game fills the browser window instead.
const ATTRS = 'width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"';
const ENTER = `<svg ${ATTRS}><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg>`;
const EXIT = `<svg ${ATTRS}><path d="M6 2.5V6H2.5M13.5 6H10V2.5M10 13.5V10h3.5M2.5 10H6v3.5"/></svg>`;

const root = document.documentElement;
const nativeEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
let filled = false; // filling the window without the browser's full screen
let btn = null;

function sync() {
  const on = !!nativeEl() || filled;
  root.classList.toggle("fb-fullscreen", on);
  const label = on ? "Exit full screen" : "Full screen";
  btn.innerHTML = on ? EXIT : ENTER;
  btn.setAttribute("aria-label", label);
  btn.title = `${label} (U)`;
  // the navbar's space was just added or removed: refit the game view
  window.dispatchEvent(new Event("resize"));
}

async function toggle() {
  if (nativeEl()) {
    await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    return;
  }
  if (filled) { filled = false; sync(); return; }
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  try {
    if (!request) throw new Error("no full screen here");
    await request.call(root, { navigationUI: "hide" });
  } catch {
    filled = true;
    sync();
    return;
  }
  // Esc pauses the game and backs out of menus: where the browser allows it, keep
  // that working (holding Esc still leaves full screen).
  navigator.keyboard?.lock?.(["Escape"]).catch(() => {});
}

export function setupFullscreen() {
  btn = document.createElement("button");
  btn.type = "button";
  btn.id = "fs-btn";
  btn.addEventListener("click", () => {
    btn.blur(); // so Space and Enter go back to the game
    toggle().catch(() => {});
  });
  document.getElementById("ui").appendChild(btn);
  document.addEventListener("fullscreenchange", sync);
  document.addEventListener("webkitfullscreenchange", sync);
  window.addEventListener("keydown", (e) => {
    if (e.code !== "KeyU" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName || "")) return;
    e.preventDefault();
    e.stopImmediatePropagation(); // e.g. don't end an instant replay
    toggle().catch(() => {});
  }, true);
  sync();
}
