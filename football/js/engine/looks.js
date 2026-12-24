// What a player looks like: height, weight, skin and face. Looks never change how he plays.
//
// p.skin (an index in SKIN_TONES) and p.look hold what was chosen for him; lookOf() fills in
// the rest from his position and id, so every player looks the same each time.
import { clamp, mulberry32, hashString } from "./util.js";

export const SKIN_TONES = ["#f1c9a5", "#e0ac83", "#c68e63", "#a46b45", "#7a4b2e", "#5a3a26", "#fbdcc4", "#3d261a"];
export const SKIN_NAMES = ["Light", "Tan", "Dark tan", "Medium brown", "Brown", "Dark brown", "Very light", "Deep brown"];
// the tones from lightest to darkest, for the picker (a saved player keeps his index)
export const SKIN_ORDER = [6, 0, 1, 2, 3, 4, 5, 7];
const DEFAULT_SKINS = 6; // tones given out by id

export const HAIR_COLORS = ["#17120f", "#3b2618", "#6b4526", "#a8763e", "#dcbf7c", "#a23f1c", "#8d8d8d", "#ececec"];
export const HAIR_COLOR_NAMES = ["Black", "Dark brown", "Brown", "Light brown", "Blond", "Red", "Gray", "White"];
export const EYE_COLORS = ["#4a2c17", "#7a5a2c", "#4f7a3a", "#3f77b5", "#7f8c96"];
export const EYE_COLOR_NAMES = ["Brown", "Hazel", "Green", "Blue", "Gray"];

// Choices kept as an index (add new ones at the end: saved players hold the number).
export const LOOK_CHOICES = {
  face: ["Oval", "Round", "Square", "Long"],
  hair: ["Bald", "Buzz cut", "Short", "Curly", "Afro", "Long", "Dreads", "Mohawk"],
  beard: ["None", "Stubble", "Mustache", "Goatee", "Chin strap", "Full beard"],
  brow: ["Normal", "Thin", "Thick", "Angled"],
  eyes: ["Normal", "Wide", "Narrow"],
  nose: ["Medium", "Small", "Wide", "Long"],
  mouth: ["Neutral", "Smile", "Serious"],
};
const COUNTS = { ...Object.fromEntries(Object.entries(LOOK_CHOICES).map(([k, v]) => [k, v.length])), hairC: HAIR_COLORS.length, eyeC: EYE_COLORS.length };

export const HEIGHT = [64, 84];  // inches
export const WEIGHT = [150, 380]; // pounds
const BUILD = {
  QB: [75, 220], RB: [70, 212], WR: [72, 196], TE: [77, 250], OL: [77, 312], DL: [76, 296], LB: [74, 240],
  CB: [71, 190], S: [72, 204], K: [72, 190], P: [74, 205],
};

function randomFace(rng, skin) {
  const at = (n) => Math.floor(rng() * n);
  const some = (list) => list[at(list.length)];
  const dark = skin >= 2 && skin !== 6;
  return {
    face: at(4), brow: at(4), eyes: at(3), nose: at(4), mouth: some([0, 0, 1, 2]),
    hair: some(dark ? [0, 1, 1, 2, 3, 4, 6, 6] : [1, 2, 2, 2, 3, 5]),
    beard: some([0, 0, 1, 2, 3, 4, 5]),
    hairC: dark ? some([0, 0, 0, 1]) : some([0, 1, 1, 2, 3, 4, 5]),
    eyeC: dark ? some([0, 0, 0, 1]) : at(5),
  };
}
function randomBuild(rng, pos) {
  const [h, w] = BUILD[pos] || BUILD.WR;
  return { h: Math.round(h - 2.5 + rng() * 5), w: Math.round((w * (0.95 + rng() * 0.1)) / 5) * 5 };
}

// The same hash the game has always given out skin tones with.
function hashSkin(id) {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (n * 33 + id.charCodeAt(i)) >>> 0;
  return n % DEFAULT_SKINS;
}

const isIndex = (v, n) => Number.isInteger(v) && v >= 0 && v < n;

// A player's full look: { skin, h, w, face, hair, ... }, every value safe to use.
export function lookOf(p) {
  const id = String(p.id ?? "").replace(/^q/, ""); // quick games put a q before season players' ids (clubTeam)
  const skin = isIndex(p.skin, SKIN_TONES.length) ? p.skin : hashSkin(id);
  const rng = mulberry32(hashString("look" + id));
  const out = { skin, ...randomBuild(rng, p.pos), ...randomFace(rng, skin) };
  if (p.real) { out.beard = 0; if (out.hair === 0 || out.hair > 3) out.hair = 2; } // real players start with a plain look
  const L = p.look && typeof p.look === "object" ? p.look : {};
  if (Number.isFinite(L.h)) out.h = Math.round(clamp(L.h, ...HEIGHT));
  if (Number.isFinite(L.w)) out.w = Math.round(clamp(L.w, ...WEIGHT));
  for (const k in COUNTS) if (isIndex(L[k], COUNTS[k])) out[k] = L[k];
  return out;
}

// Keeps a look chosen in the editor on a player.
export function setLook(p, look) {
  const { skin, ...rest } = lookOf({ id: p.id, pos: p.pos, skin: look.skin, look });
  p.skin = skin;
  p.look = rest;
}

export function randomLook(pos, rng = Math.random) {
  const skin = Math.floor(rng() * SKIN_TONES.length);
  return { skin, ...randomBuild(rng, pos), ...randomFace(rng, skin) };
}

export function heightLabel(h) { return `${Math.floor(h / 12)}'${h % 12}"`; }

// How much wider and taller than the standard model he is.
export function bodyScale({ h, w }) {
  const tall = clamp(h / 73, 0.87, 1.16);
  const girth = clamp(Math.pow(w / 205 / tall ** 3, 0.62), 0.8, 1.45);
  return { tall, girth };
}
