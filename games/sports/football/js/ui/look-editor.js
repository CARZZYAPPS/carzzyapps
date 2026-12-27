// The player look editor: a 3D preview next to height, weight, skin and face choices.
import * as THREE from "three";
import { h } from "./dom.js";
import { icon } from "./icons.js";
import * as FOOTBALL from "../render/players.js";
import { makeReflections } from "../render/outfit.js";
import {
  lookOf, randomLook, heightLabel, HEIGHT, WEIGHT, LOOK_CHOICES, SKIN_TONES, SKIN_NAMES, SKIN_ORDER,
  HAIR_COLORS, HAIR_COLOR_NAMES, EYE_COLORS, EYE_COLOR_NAMES,
} from "../engine/looks.js";

// One preview renderer for the whole visit (browsers limit how many 3D canvases a page can have).
let gl = null, env = null;
function previewRenderer() {
  if (!gl) {
    gl = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    env = makeReflections(gl);
  }
  return gl;
}

const NAMES = {
  face: "Face shape", eyes: "Eyes", brow: "Eyebrows", nose: "Nose", mouth: "Mouth", ears: "Ears", marks: "Marks", hair: "Hairstyle", beard: "Facial hair",
  mask: "Facemask", visor: "Visor", eyeblack: "Eye black", gloves: "Gloves", sleeves: "Sleeves", band: "Wristbands", shoes: "Cleats", socks: "Socks", towel: "Towel",
  hVisor: "Visor", hHelmet: "Helmet", hGloves: "Gloves", hPads: "Pads", hSocks: "Socks", hSkates: "Skates", hStick: "Stick", hTape: "Stick tape",
};
const TABS = [["body", "Body"], ["face", "Face"], ["hair", "Hair"], ["gear", "Equipment"]];

export const lookEditorOpen = () => !!document.querySelector(".look-bg");

// opts: { player (id, pos, num, last, skin, look), team, audio, onSave(look) }
// Another game's players (Hockey): models { TeamLook, PlayerModel }, gear (its equipment choices) and body (a standing player).
export function openLookEditor({ player, team, audio, onSave, models = FOOTBALL, gear = ["mask", "visor", "eyeblack", "gloves", "sleeves", "band", "shoes", "socks", "towel"], body: stand = {} }) {
  const { PlayerModel, TeamLook } = models;
  const tabList = TABS.filter(([id]) => id !== "gear" || gear.length);
  const prevFocus = document.activeElement;
  let look = lookOf(player), tab = "body";
  const start = look;
  let view = "body", helmet = false, yaw = 0.35, raf = 0, model = null, teamLook = null;

  // ---- preview
  let r = null;
  const stage = h("div", { class: "look-stage", role: "img", "aria-label": "Preview of the player" });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
  scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x3a3633, 0.95));
  // a main light from the side, a soft one opposite and one from behind
  for (const [color, power, x, y, z] of [[0xfff3e4, 2.6, 2.2, 2.6, 3], [0xcfe0ff, 0.7, -3, 1.2, 2.5], [0xffffff, 1.8, -1.5, 3, -3.5]]) {
    const l = new THREE.DirectionalLight(color, power); l.position.set(x, y, z); scene.add(l);
  }
  const body = { x: 0, z: 0, vx: 0, vz: 0, face: 0, state: "ok", anim: "", pos: player.pos, slot: "", hasBall: false, ...stand };
  const apply = () => {
    model.setHelmet(helmet);
    model.setPlayer({ ...player, skin: look.skin, look });
    model.animate(body, 0.05, false); // a new build needs its pose worked out again
  };
  try {
    r = previewRenderer();
    stage.appendChild(r.domElement);
    teamLook = new TeamLook(team, true, { hi: true, env, texW: 1024 });
    model = new PlayerModel(teamLook, false);
    scene.add(model.root);
    apply();
    for (let i = 0; i < 40; i++) model.animate(body, 0.05, false); // settle into the standing pose
  } catch (err) { console.error("No 3D preview.", err); r = null; stage.textContent = "The preview isn't available on this device."; }
  const target = new THREE.Vector3();
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const w = stage.clientWidth, hh = stage.clientHeight;
    if (!w || !hh) return;
    const size = r.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== hh) r.setSize(w, hh);
    // checked on its own: the renderer keeps its size from last time, but the camera is new each time
    if (camera.aspect !== w / hh) { camera.aspect = w / hh; camera.updateProjectionMatrix(); }
    model.root.rotation.y = yaw;
    model.root.updateMatrixWorld(true);
    if (view === "face") {
      model.head.getWorldPosition(target);
      target.y -= 0.02;
      camera.position.set(0, target.y + 0.02, target.z + 1.06);
    } else {
      // fixed, so height and weight changes show
      target.set(0, 1.08, 0);
      camera.position.set(0, 1.25, 5.2);
    }
    camera.lookAt(target);
    r.render(scene, camera);
  };
  if (r) frame();
  let drag = null;
  stage.addEventListener("pointerdown", (e) => { drag = e.clientX; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener("pointermove", (e) => { if (drag == null) return; yaw += (e.clientX - drag) * 0.012; drag = e.clientX; });
  for (const ev of ["pointerup", "pointercancel"]) stage.addEventListener(ev, () => { drag = null; });

  // ---- controls
  const change = (k, v) => { look = { ...look, [k]: v }; if (model) apply(); };
  // what the camera shows for each choice: [view, helmet on]
  const FACE = ["face", false], HELMET = ["face", true], BODY = ["body", true];
  const row = (label, el, value) => h("div", { class: "look-row" }, h("div", { class: "look-label" }, label, value), el);
  const slider = (k, label, [min, max], step, show) => {
    const out = h("b", null, show(look[k]));
    const input = h("input", { type: "range", min: String(min), max: String(max), step: String(step), "aria-label": label, "aria-valuetext": show(look[k]) });
    input.value = String(look[k]);
    input.addEventListener("input", () => { const v = Number(input.value); out.textContent = show(v); input.setAttribute("aria-valuetext", show(v)); change(k, v); setView("body", helmet); });
    return row(label, input, out);
  };
  // One of several buttons, with the name of the chosen one next to the label for colors.
  const picker = (k, label, names, cam, { cls, order = names.map((_, i) => i), color }) => {
    const out = cls === "look-swatches" ? h("b", null, names[look[k]]) : null;
    const box = h("div", { class: cls, role: "group", "aria-label": label });
    for (const i of order) {
      const c = color?.(i), dot = cls === "look-swatches";
      box.appendChild(h("button", { type: "button", title: dot ? names[i] : null, "aria-label": `${label}: ${names[i]}`, "aria-pressed": String(look[k] === i), style: dot ? { background: c } : {}, on: { click: (e) => {
        change(k, i);
        for (const b of box.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
        if (out) out.textContent = names[i];
        if (cam) setView(...cam);
        audio?.ui("click");
      } } }, dot ? null : [c ? h("i", { style: { background: c } }) : null, names[i]]));
    }
    return row(label, box, out);
  };
  const swatches = (k, label, colors, names, cam, order) => picker(k, label, names, cam, { cls: "look-swatches", order, color: (i) => colors[i] });
  const teamColor = { White: "#eceef0", Black: "#17181a", "Team color": team.primary, "Second color": team.secondary || "#ffffff", Wood: "#c79a5b" };
  const chips = (k, cam) => picker(k, NAMES[k], LOOK_CHOICES[k], cam, { cls: "look-chips", color: cam === BODY ? (i) => teamColor[LOOK_CHOICES[k][i]] : null });
  const PANELS = {
    body: () => [slider("h", "Height", HEIGHT, 1, heightLabel), slider("w", "Weight", WEIGHT, 5, (v) => `${v} lb`), swatches("skin", "Skin color", SKIN_TONES, SKIN_NAMES, null, SKIN_ORDER)],
    face: () => [chips("face", FACE), chips("eyes", FACE), swatches("eyeC", "Eye color", EYE_COLORS, EYE_COLOR_NAMES, FACE), chips("brow", FACE), chips("nose", FACE), chips("mouth", FACE), chips("ears", FACE), chips("marks", FACE)],
    hair: () => [chips("hair", FACE), swatches("hairC", "Hair color", HAIR_COLORS, HAIR_COLOR_NAMES, FACE), chips("beard", FACE)],
    gear: () => gear.map((k) => chips(k, ["mask", "visor", "eyeblack", "hVisor", "hHelmet"].includes(k) ? HELMET : BODY)),
  };
  const controls = h("div", { class: "look-controls", role: "tabpanel", id: "look-panel" });
  const drawControls = () => { controls.replaceChildren(...PANELS[tab]()); };
  const tabs = tabList.map(([id, name]) => h("button", { type: "button", role: "tab", id: "look-tab-" + id, "aria-controls": "look-panel", on: { click: () => { openTab(id); audio?.ui("click"); } } }, name));
  const openTab = (id) => {
    tab = id;
    tabList.forEach(([t], i) => { tabs[i].setAttribute("aria-selected", String(t === id)); tabs[i].tabIndex = t === id ? 0 : -1; });
    controls.setAttribute("aria-labelledby", "look-tab-" + id);
    drawControls();
    controls.scrollTop = 0;
    setView(...{ body: ["body", helmet], face: FACE, hair: FACE, gear: BODY }[id]);
  };
  const tabBar = h("div", { class: "look-tabs", role: "tablist", "aria-label": "What to change", on: { keydown: (e) => {
    const d = e.code === "ArrowRight" ? 1 : e.code === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const i = (tabList.findIndex(([t]) => t === tab) + d + tabList.length) % tabList.length;
    openTab(tabList[i][0]); tabs[i].focus();
  } } }, tabs);

  const btn = (label, fn, cls = "btn small") => h("button", { class: cls, type: "button", on: { click: () => { fn(); audio?.ui("click"); } } }, label);
  const faceBtn = btn("Face", () => setView("face", helmet)), bodyBtn = btn("Full body", () => setView("body", helmet));
  const helmetBtn = btn("Helmet", () => setView(view, !helmet));
  const setView = (v, on) => {
    view = v; helmet = on;
    faceBtn.setAttribute("aria-pressed", String(view === "face"));
    bodyBtn.setAttribute("aria-pressed", String(view === "body"));
    helmetBtn.setAttribute("aria-pressed", String(helmet));
    if (model) apply();
  };
  const replace = (next) => { look = next; drawControls(); if (model) apply(); };

  // ---- dialog
  const close = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("keydown", onKey, true);
    if (teamLook) teamLook.dispose();
    model?.dispose();
    bg.remove();
    prevFocus?.focus?.();
  };
  const save = () => { audio?.ui("confirm"); close(); onSave(look); };
  const cancelBtn = h("button", { class: "btn", type: "button", on: { click: close } }, "Cancel");
  const name = [player.first, player.last].filter(Boolean).join(" ");
  const bg = h("div", { class: "modal-bg look-bg", style: { position: "fixed", zIndex: "1001" }, role: "dialog", "aria-modal": "true", "aria-label": "Customize look" },
    h("div", { class: "modal look-modal" },
      h("div", { class: "look-head" }, h("h2", null, "Customize look"), h("span", { class: "muted" }, `#${player.num} ${name} · ${player.pos}`)),
      h("div", { class: "look-main" },
        h("div", { class: "look-left" }, stage, h("div", { class: "look-views" }, faceBtn, bodyBtn, helmetBtn)),
        h("div", { class: "look-right" }, tabBar, controls)),
      h("div", { class: "look-foot" },
        btn([icon("dice"), " Random"], () => replace(randomLook(player.pos)), "btn"), btn([icon("replay"), " Reset"], () => replace(start), "btn"),
        h("span", { class: "grow small muted" }, "Drag him to turn him around. Looks never change ratings."),
        cancelBtn, h("button", { class: "btn primary", type: "button", on: { click: save } }, "Save look"))));
  bg.addEventListener("pointerdown", (e) => { if (e.target === bg) close(); });
  const onKey = (e) => {
    // the menus underneath shouldn't react, but the tabs and sliders here should
    if (e.code === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
    if (e.code !== "Tab") { if (!bg.contains(e.target)) e.stopImmediatePropagation(); return; }
    e.stopImmediatePropagation();
    // keep the focus in the dialog
    const all = [...bg.querySelectorAll("button, input")].filter((x) => x.tabIndex >= 0);
    const i = all.indexOf(document.activeElement);
    if (i < 0 || (e.shiftKey ? i === 0 : i === all.length - 1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
  };
  // keys pressed in here stop at the dialog
  bg.addEventListener("keydown", (e) => e.stopPropagation());
  openTab("body");
  window.addEventListener("keydown", onKey, true);
  document.body.appendChild(bg);
  cancelBtn.focus({ preventScroll: true });
}
