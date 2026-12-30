// Picking a team, for Football and Hockey: the big cards in the team's colors (quick game, Be a Pro,
// the online lobby) and the tiles for choosing a club to run. Styles: "team picker" in football's stylesheet.
import { h, mount, ovrColor } from "./dom.js";
import { icon } from "./icons.js";
import { logo } from "./team-editor.js";

const colors = (T) => ({ "--c": T.primary, "--c2": T.secondary, "--c3": T.accent || T.secondary });
// Style and faded logo for a header in the team's colors (`.clubbar`).
export const clubBar = (T) => { const img = logo(T, 256); img.className = "cb-ghost"; img.alt = ""; return { style: colors(T), ghost: img }; };
// The two colors behind a matchup or a final score, left team first (`.matchup`, `.finalscore`).
export const duelColors = (A, B) => ({ "--a": A.primary, "--b": B.primary });
const nameOf = (T) => [T.city, T.name].filter(Boolean).join(" ");
// Clicking doesn't take the focus (Enter still starts the game), and pressing Enter on a focused button
// presses only that button.
const quiet = {
  mousedown: (e) => e.preventDefault(),
  keydown: (e) => { if (e.code === "Enter" || e.code === "Space") e.stopPropagation(); },
};

const statBars = (stats) => h("div", { class: "tp-stats" }, stats.map(([name, v]) => h("div", { class: "tp-stat" },
  h("span", null, name), h("i", { "aria-hidden": "true" }, h("i", { style: { width: `${Math.max(4, Math.min(100, (v - 50) * 2))}%`, background: ovrColor(v) } })), h("b", null, v))));

// One team's card. `side` is "l" or "r" when two face each other, or "solo".
// With `ids`, it can be changed: arrows (`cycle(d)`), and every team's logo to jump right to it (`pick(id)`);
// `team(id)` gives a team and `blocked(id)` says it can't be picked (the other side has it).
// `stats(T)` lists its ratings as [name, value], the overall rating first.
export function teamPicker({ side = "solo", ids = null, team, blocked = () => false, pick, cycle, stats }) {
  const body = h("div", { class: "tp-body" }), top = h("div", { class: "tp-top" });
  const arrow = (d) => (ids ? h("button", { class: `tp-arrow ${d < 0 ? "prev" : "next"}`, "aria-label": d < 0 ? "Previous team" : "Next team", on: { ...quiet, click: () => cycle(d) } }, icon(d < 0 ? "chevL" : "chevR")) : null);
  const chips = (ids || []).map((id) => {
    const T = team(id);
    return h("button", { class: "tp-chip", title: nameOf(T), "aria-label": nameOf(T), style: colors(T), on: { ...quiet, click: () => { if (id !== shown) pick(id); } } }, logo(T, 64));
  });
  const el = h("div", { class: `tp ${side}` }, top, h("div", { class: "tp-main" }, arrow(-1), body, arrow(1)), chips.length ? h("div", { class: "tp-rail" }, chips) : null);
  let shown;
  // T: the team to show, or null while the other player is still choosing. key: which one it is, so it only moves when that changes.
  el.set = (key, T, { label, tag, who } = {}) => {
    const a = ids ? ids.indexOf(shown) : -1, b = ids ? ids.indexOf(key) : -1, n = ids?.length || 0;
    const moved = key !== shown ? (a >= 0 && b >= 0 && (b - a + n) % n > n / 2 ? " from-l" : " from-r") : "";
    shown = key;
    el.classList.toggle("empty", !T);
    for (const [k, v] of Object.entries(T ? colors(T) : { "--c": "#26323f", "--c2": "#4a5a6b", "--c3": "#4a5a6b" })) el.style.setProperty(k, v);
    mount(top, h("span", { class: "tp-label" }, label), T && tag ? h("span", { class: "tp-label tp-tag" }, tag) : null);
    const s = T ? stats(T) : [];
    body.className = `tp-body${moved}`;
    const ghost = T ? logo(T, 256) : null;
    if (ghost) { ghost.className = "tp-ghost"; ghost.alt = ""; }
    const big = T ? logo(T, 256) : null;
    if (big) big.className = "tp-logo";
    mount(body, ghost, big || h("div", { class: "tp-logo" }),
      h("div", { class: "tp-info" }, who ? h("div", { class: "tp-who" }, who) : null,
        T ? [h("div", { class: "tp-city" }, T.city), h("div", { class: "tp-name" }, T.name)] : h("div", { class: "muted" }, "Picking a team..."),
        T ? statBars(s) : null));
    // start the slide again when the class is the same as last time
    if (moved) { body.style.animation = "none"; void body.offsetWidth; body.style.animation = ""; }
    chips.forEach((c, i) => { const on = ids[i] === key; c.classList.toggle("on", on); c.setAttribute("aria-pressed", String(on)); c.disabled = !on && blocked(ids[i]); });
  };
  return el;
}

// A club to choose from a grid (`.tp-grid`). `note` goes under its name.
export function clubTile(T, { on = false, note, stats, click }) {
  const el = h("button", { class: "tp-tile", style: colors(T), on: { ...quiet, click } }, logo(T, 128),
    h("span", { class: "tp-tiletext" }, h("span", { class: "tp-city" }, T.city), h("span", { class: "tp-name" }, T.name), h("small", null, note),
      stats ? h("small", { class: "tp-line" }, stats.map(([k, v], i) => h("span", null, `${k} `, h("b", { style: i ? null : { color: ovrColor(v) } }, v)))) : null),
    h("span", { class: "tp-check", "aria-hidden": "true" }, icon("check")));
  el.mark = (v) => { el.classList.toggle("on", v); el.setAttribute("aria-pressed", String(v)); };
  el.mark(on);
  return el;
}
