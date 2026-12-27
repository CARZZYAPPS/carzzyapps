// The opening scene before a game, for Football and Hockey: which shot is on, and the cards over the
// picture. What happens in each shot (players, cameras) is in each game's own js/opening.js.
import * as THREE from "three";
import { h, mount } from "./dom.js";
import { logo } from "./team-editor.js";
import { contrastText } from "../render/textures.js";

const SKIP_AFTER = 0.4;   // seconds before it can be skipped, so the press that started the game doesn't
const FADE = 0.35;        // seconds the picture takes to come up from black at the start of a shot marked fade

const colors = (T) => `--c: ${T.primary}; --c2: ${T.secondary}; --ink: ${contrastText(T.primary)}`;
const nameOf = (T) => [T.city, T.name].filter(Boolean).join(" ");

// Both teams, big in the middle: the visitors on the left.
export const matchupCard = (home, away, title, sub) => h("div", { class: "op-match" },
  h("div", { class: "op-title" }, title),
  h("div", { class: "op-teams" }, [away, home].map((T, i) => [
    i ? h("div", { class: "op-at" }, "at") : null,
    h("div", { class: "op-team", style: colors(T) }, logo(T, 120), h("div", { class: "op-city" }, T.city), h("div", { class: "op-name" }, T.name)),
  ])),
  sub ? h("div", { class: "op-sub" }, sub) : null);

// One team, along the bottom.
export const teamCard = (T, label, info) => h("div", { class: "op-low", style: colors(T) }, logo(T, 76),
  h("div", null, h("div", { class: "op-label" }, label), h("div", { class: "op-big" }, nameOf(T)), info ? h("div", { class: "op-info" }, info) : null));

// One player, along the bottom.
export const playerCard = (T, p, label, info) => h("div", { class: "op-low", style: colors(T) }, h("div", { class: "op-num" }, p.num),
  h("div", null, h("div", { class: "op-label" }, label), h("div", { class: "op-big" }, `${p.first} ${p.last}`), h("div", { class: "op-info" }, info)));

export class Opening {
  // shots: [{ id, len (seconds), card (an element), fade, start() }]
  constructor(shots, skipText) {
    this.shots = shots; this.i = -1; this.t = 0; this.all = 0; this.n = 0;
    this.box = h("div", { class: "op-card" });
    this.dark = h("div", { class: "op-dark" });
    this.el = h("div", { id: "opening" }, this.dark, this.box, h("div", { class: "op-skip" }, skipText));
    document.getElementById("ui").insertBefore(this.el, document.getElementById("overlay"));
    document.documentElement.classList.add("gp-opening");
    this.next();
  }
  get shot() { return this.shots[this.i]; }
  get canSkip() { return this.all > SKIP_AFTER; }

  next() {
    const s = this.shots[++this.i];
    if (!s) return false;
    this.t = 0; this.cut = true; this.n++;
    mount(this.box, s.card || null);
    this.dark.style.opacity = s.fade ? 1 : 0;
    s.start?.();
    return true;
  }

  // False once it's over.
  update(dt) {
    this.all += dt;
    this.cut = false;
    if (!this.fresh) { this.fresh = true; this.cut = true; return true; }   // setting up a game takes a moment: that isn't part of the scene
    this.t += dt;
    if (this.t >= this.shot.len && !this.next()) return false;
    if (this.shot.fade) this.dark.style.opacity = Math.max(0, 1 - this.t / FADE);
    return true;
  }

  destroy() { this.el.remove(); document.documentElement.classList.remove("gp-opening"); }
}

// The way someone goes through these points ([x, z]). Returns where he is after d yards: { x, z, dx, dz }.
// Before the first point and past the last one it goes straight on.
export function route(points) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z))), len = curve.getLength(), p = new THREE.Vector3(), q = new THREE.Vector3();
  return (d) => {
    const u = Math.max(0, Math.min(1, d / len)), more = d - u * len;
    curve.getPointAt(u, p); curve.getTangentAt(u, q);
    return { x: p.x + q.x * more, z: p.z + q.z * more, dx: q.x, dz: q.z };
  };
}

export const ease = (t, a = 0, b = 1) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
export const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

// People aren't machines: a fixed number from 0 to 1 for person i (a different one for each k), a slow wander
// from -1 to 1 that never quite repeats, and a camera held by somebody rather than on rails.
export const own = (i, k = 0) => { const v = Math.sin(i * 91.7 + k * 37.3 + 4.1) * 4375.5; return v - Math.floor(v); };
export const wander = (t, seed) => Math.sin(t * 0.83 + seed * 17) * 0.55 + Math.sin(t * 1.37 + seed * 41) * 0.3 + Math.sin(t * 2.9 + seed * 7) * 0.15;
export const handheld = (film, t, much = 1) => {
  const m = 0.05 * much;
  return { ...film, pos: film.pos.map((v, i) => v + wander(t * 1.2, i + 0.3) * m), look: film.look.map((v, i) => v + wander(t * 1.5, i + 5.7) * m * 1.7) };
};
