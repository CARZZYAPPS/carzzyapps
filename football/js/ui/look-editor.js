// The player look editor: a 3D preview next to height, weight, skin and face choices.
import * as THREE from "three";
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { PlayerModel, TeamLook } from "../render/players.js";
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

const NAMES = { face: "Face shape", eyes: "Eyes", brow: "Eyebrows", nose: "Nose", mouth: "Mouth", hair: "Hair", beard: "Facial hair" };

export const lookEditorOpen = () => !!document.querySelector(".look-bg");

// opts: { player (id, pos, num, last, skin, look), team, audio, onSave(look) }
export function openLookEditor({ player, team, audio, onSave }) {
  const prevFocus = document.activeElement;
  let look = lookOf(player);
  let view = "face", helmet = false, yaw = 0.35, raf = 0, model = null, teamLook = null;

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
  const body = { x: 0, z: 0, vx: 0, vz: 0, face: 0, state: "ok", anim: "", pos: player.pos, slot: "", hasBall: false };
  const apply = () => {
    model.setHelmet(helmet);
    model.setPlayer({ ...player, skin: look.skin, look });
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
    if (size.x !== w || size.y !== hh) { r.setSize(w, hh); camera.aspect = w / hh; camera.updateProjectionMatrix(); }
    model.root.rotation.y = yaw;
    model.root.updateMatrixWorld(true);
    if (view === "face") {
      model.head.getWorldPosition(target);
      target.y -= 0.02;
      camera.position.set(0, target.y + 0.02, target.z + 0.95);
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
  const controls = h("div", { class: "look-controls" });
  const row = (label, ...el) => h("div", { class: "look-row" }, h("span", { class: "look-label" }, label), ...el);
  const slider = (k, label, [min, max], step, show, onView) => {
    const out = h("b", { class: "look-val" }, show(look[k]));
    const input = h("input", { type: "range", min: String(min), max: String(max), step: String(step), "aria-label": label, "aria-valuetext": show(look[k]) });
    input.value = String(look[k]);
    input.addEventListener("input", () => { const v = Number(input.value); out.textContent = show(v); input.setAttribute("aria-valuetext", show(v)); change(k, v); onView(); });
    return row(label, input, out);
  };
  const swatches = (k, label, colors, names, order = colors.map((_, i) => i)) => {
    const box = h("div", { class: "look-swatches", role: "group", "aria-label": label });
    for (const i of order) {
      box.appendChild(h("button", { type: "button", title: names[i], "aria-label": `${label}: ${names[i]}`, "aria-pressed": String(look[k] === i), style: { background: colors[i] }, on: { click: (e) => {
        change(k, i);
        for (const b of box.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
        audio?.ui("click");
      } } }));
    }
    return row(label, box);
  };
  const choice = (k) => row(NAMES[k], h("select", { "aria-label": NAMES[k], on: { change: (e) => { change(k, Number(e.target.value)); showFace(); audio?.ui("click"); } } },
    LOOK_CHOICES[k].map((name, i) => h("option", { value: String(i), selected: look[k] === i }, name))));
  const drawControls = () => {
    controls.replaceChildren(
      slider("h", "Height", HEIGHT, 1, heightLabel, () => setView("body")),
      slider("w", "Weight", WEIGHT, 5, (v) => `${v} lb`, () => setView("body")),
      swatches("skin", "Skin color", SKIN_TONES, SKIN_NAMES, SKIN_ORDER),
      choice("face"), choice("eyes"), swatches("eyeC", "Eye color", EYE_COLORS, EYE_COLOR_NAMES),
      choice("brow"), choice("nose"), choice("mouth"),
      choice("hair"), swatches("hairC", "Hair color", HAIR_COLORS, HAIR_COLOR_NAMES), choice("beard"));
  };
  const btn = (label, fn) => h("button", { class: "btn small", type: "button", on: { click: () => { fn(); audio?.ui("click"); } } }, label);
  const faceBtn = btn("Face", () => setView("face")), bodyBtn = btn("Full body", () => setView("body"));
  const helmetBtn = btn("Helmet", () => { helmet = !helmet; sync(); });
  const sync = () => {
    faceBtn.setAttribute("aria-pressed", String(view === "face"));
    bodyBtn.setAttribute("aria-pressed", String(view === "body"));
    helmetBtn.setAttribute("aria-pressed", String(helmet));
    if (model) apply();
  };
  const setView = (v) => { if (view !== v) { view = v; sync(); } };
  const showFace = () => { if (helmet || view !== "face") { helmet = false; view = "face"; sync(); } };
  drawControls();
  sync();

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
  const bg = h("div", { class: "modal-bg look-bg", style: { position: "fixed", zIndex: "1001" }, role: "dialog", "aria-modal": "true", "aria-label": "Customize look" },
    h("div", { class: "modal look-modal" },
      h("h2", null, "CUSTOMIZE LOOK"),
      h("div", { class: "look-main" },
        h("div", { class: "look-left" }, stage,
          h("div", { class: "look-views" }, faceBtn, bodyBtn, helmetBtn, btn([icon("dice"), " Random"], () => { look = randomLook(player.pos); drawControls(); apply0(); })),
          h("div", { class: "small muted center" }, "Drag to turn him around. Looks don't change his ratings.")),
        controls),
      h("div", { class: "choices" }, cancelBtn, h("button", { class: "btn primary", type: "button", on: { click: save } }, "Save look"))));
  function apply0() { if (model) apply(); }
  bg.addEventListener("pointerdown", (e) => { if (e.target === bg) close(); });
  const onKey = (e) => {
    e.stopImmediatePropagation(); // the menus underneath shouldn't react
    if (e.code === "Escape") { e.preventDefault(); close(); return; }
    if (e.code !== "Tab") return;
    // keep the focus in the dialog
    const all = [...bg.querySelectorAll("button, input, select")];
    const i = all.indexOf(document.activeElement);
    if (i < 0 || (e.shiftKey ? i === 0 : i === all.length - 1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
  };
  window.addEventListener("keydown", onKey, true);
  document.body.appendChild(bg);
  cancelBtn.focus({ preventScroll: true });
}
