// Animated hockey players, goalies and the referee. The legs skate (the planted foot stays on the ice), and the
// arms reach for wherever the stick is, so shots, passes and pokes only have to say where the stick goes.
import * as THREE from "three";
import { DEKE_REACH, dekeCut, carrySide, letterOf } from "../engine/data.js";
import { SKIN_TONES, LOOK_CHOICES, lookOf, bodyScale } from "../../../football/js/engine/looks.js";
import { joints } from "../../../football/js/render/body.js";
import { buildFace } from "../../../football/js/render/face.js";
import { recolor, shareAttributes } from "../../../football/js/render/mesh.js";
import { contrastText } from "../../../football/js/render/textures.js";
import { jerseyGeometry, gearGeometry, helmetGeometry, maskGeometry, visorGeometry, collarGeometry, cageGeometry, stickGeometry, PARTS, STICK, BONES, ANKLE, WRIST, HOLD, bow } from "./body.js";
import { cheerPose } from "./cellies.js";
import { strikeOf, bladeAt, gripAt, bendAt, squareOf, LOWER } from "./strike.js";
import { jerseyTexture, maskTexture, refereeStripes, clothTexture } from "./textures.js";

const lum = (a) => new THREE.Color(a).getHSL({}).l;
const far = (a, b) => { const p = new THREE.Color(a), q = new THREE.Color(b); return Math.abs(p.r - q.r) + Math.abs(p.g - q.g) + Math.abs(p.b - q.b); };
const WHITE = "#f2f4f6", BLACK = "#15171a";
const WOOD = "#c79a5b", STEEL = "#c4cad2";
// the visors to pick from, by name: [color, how solid]. "Automatic" is a clear one.
const VISORS = { Automatic: ["#cfe3f2", 0.22], Smoke: ["#12161b", 0.72], Gold: ["#d9982a", 0.6], Blue: ["#2f6fd6", 0.58] };
const shapes = new Map();
const shape = (k, make) => { if (!shapes.has(k)) shapes.set(k, make()); return shapes.get(k); };
const ROUGH = { skin: 0.62, pants: 0.86, stripe: 0.8, sock: 0.95, band: 0.85, boot: 0.35, steel: 0.2, glove: 0.74, palm: 0.75, pad: 0.6, trim: 0.55 };

// A team's uniform. The home team wears its color, the visitors white. env: reflections. ref: the officials.
export class TeamLook {
  constructor(team, home, { hi = false, env = null, texW = 512, detail = 1, ref = false } = {}) {
    Object.assign(this, { team, hi, env, texW, detail, ref });
    const main = ref ? BLACK : team.primary;
    let second = ref ? WHITE : team.secondary;
    if (far(second, main) < 0.5) second = lum(main) > 0.5 ? BLACK : WHITE;
    const third = !ref && team.accent && far(team.accent, main) > 0.4 && far(team.accent, second) > 0.4 ? team.accent : second;
    const jersey = home && !ref ? main : WHITE;
    this.jersey = ref ? { bg: WHITE, pattern: refereeStripes } : home
      ? { team, bg: jersey, fg: far(second, main) > 0.7 ? second : contrastText(main), outline: far(third, second) > 0.3 ? third : BLACK, trim: [second, third === second ? main : third] }
      : { team, bg: jersey, fg: lum(main) > 0.8 ? BLACK : main, outline: far(second, WHITE) > 0.4 ? second : BLACK, trim: [main, far(second, WHITE) > 0.3 ? second : main] };
    const dark = lum(main) < 0.5 ? main : BLACK;
    const pad = ref ? WHITE : home ? (lum(second) > 0.35 ? second : WHITE) : WHITE;
    this.colors = { skin: "#fff", pants: ref ? BLACK : dark, stripe: ref ? BLACK : far(second, dark) > 0.4 ? second : WHITE, sock: ref ? BLACK : home ? main : WHITE, band: ref ? BLACK : home ? second : main, boot: "#101215", steel: "#d5dbe2", glove: home || ref ? main : dark, palm: "#2a2422", pad, trim: ref ? "#2a2c30" : home ? (far(second, WHITE) < 0.3 ? WHITE : second) : WHITE };
    this.helmetC = [ref ? BLACK : home ? main : WHITE, ref ? BLACK : home ? second : main, "#0c0d10", "#c4cad2"];
    const rough = new Uint8Array(PARTS.length * 4);
    PARTS.forEach((p, i) => rough.set([0, Math.round(ROUGH[p] * 255), p === "steel" ? 220 : 0, 255], i * 4));
    const rt = new THREE.DataTexture(rough, PARTS.length, 1); rt.needsUpdate = true;
    this.mGear = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, roughnessMap: rt, metalness: 1, metalnessMap: rt, envMap: env, envMapIntensity: 0.4 });
    this.mFace = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, envMap: env, envMapIntensity: 0.4 });
    this.mHelmet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.05, envMap: env, envMapIntensity: 0.9 });
    this.mStick = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, envMap: env, envMapIntensity: 0.6 });
    this.visorMats = Object.values(VISORS).map(([color, opacity]) => new THREE.MeshStandardMaterial({ color, opacity, transparent: true, roughness: 0.05, metalness: 0.5, envMap: env, envMapIntensity: 1.4, side: THREE.DoubleSide, depthWrite: false }));
    this.visor = visorGeometry();
    this.collar = collarGeometry(); this.mCollar = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    this.paints = { White: WHITE, Black: BLACK, "Team color": main, "Second color": ref ? WHITE : team.secondary, Wood: WOOD };
    this.letter = (p) => (!ref && team.roster ? letterOf(team, p) : "");      // the captain's C, the alternates' A
    this.shirts = new Map(); this.geos = new Map(); this.faces = new Map(); this.hats = new Map(); this.masks = new Map(); this.sticks = new Map();
  }
  // The color picked for a piece of equipment, or null for the team's own.
  paint(look, k) { return this.paints[LOOK_CHOICES[k][look?.[k] || 0]] || null; }
  helmetGeo(goalie, look) {
    if (goalie) return this.maskGeo ||= maskGeometry(this.detail);
    const own = this.paint(look, "hHelmet"), k = `${own}`;
    if (!this.hats.has(k)) {
      const [shell, trim, dark, bars] = this.helmetC, C = own || shell;
      this.hats.set(k, helmetGeometry([C, far(C, trim) > 0.3 ? trim : far(C, shell) > 0.3 ? shell : lum(C) > 0.5 ? BLACK : WHITE, dark, bars]));
    }
    return this.hats.get(k);
  }
  // What his head gear is made of. A goalie's mask is painted: team colors, and the logo on both sides.
  hatMat(goalie, look) {
    if (!goalie) return this.mHelmet;
    const own = this.paint(look, "hHelmet"), k = `${own}`;
    if (!this.masks.has(k)) {
      const [shell, trim] = this.helmetC, C = own || shell, T = this.team, two = [trim, shell, T.secondary, lum(C) > 0.5 ? BLACK : WHITE].filter((c) => c && far(C, c) > 0.45);
      this.masks.set(k, new THREE.MeshPhysicalMaterial({ vertexColors: true, map: maskTexture(T, C, two[0], two.find((c) => far(c, two[0]) > 0.4) || two[0], this.hi ? 1024 : 512), roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMap: this.env, envMapIntensity: 0.9 }));
    }
    return this.masks.get(k);
  }
  stickGeo(goalie, look) {
    const own = this.paint(look, "hStick"), tape = this.paint(look, "hTape"), k = `${goalie}${own}${tape}`;
    if (!this.sticks.has(k)) this.sticks.set(k, stickGeometry(goalie, [own || (goalie ? this.colors.pad : "#1a1c20"), tape || (goalie ? BLACK : "#e9ecef"), tape || (goalie ? WHITE : "#1b1d20")]));
    return this.sticks.get(k);
  }
  // What's in front of his face: { geo, mat }, or null.
  shield(look) {
    const name = LOOK_CHOICES.hVisor[look.hVisor];
    if (name === "Full cage") return { geo: this.cage ||= cageGeometry(STEEL), mat: this.mHelmet };
    const i = Object.keys(VISORS).indexOf(name);
    return i < 0 ? null : { geo: this.visor, mat: this.visorMats[i] };
  }
  shirt(p) {
    const k = this.ref ? "ref" : `${p.num}|${p.last}|${this.letter(p)}`;
    if (!this.shirts.has(k)) this.shirts.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, envMap: this.env, envMapIntensity: 0.3, normalMap: clothTexture(), normalScale: new THREE.Vector2(0.55, 0.55), map: jerseyTexture({ ...this.jersey, num: this.ref ? null : p.num, name: p.last, letter: this.letter(p), W: this.texW }) }));
    return this.shirts.get(k);
  }
  jerseyGeo(g) { const k = "j" + g; if (!this.geos.has(k)) this.geos.set(k, shape(k + this.detail, () => jerseyGeometry(g, this.detail)).clone()); return this.geos.get(k); }
  gearGeo(g, goalie, look) {
    const kit = { ...this.colors, skin: SKIN_TONES[look.skin] };
    for (const [part, key] of [["glove", "hGloves"], ["sock", "hSocks"], ["boot", "hSkates"], ["pad", "hPads"]]) kit[part] = this.paint(look, key) || kit[part];
    const k = `g${g}${goalie}${this.ref}`, id = k + PARTS.map((p) => kit[p]).join();
    if (!this.geos.has(id)) {
      const base = shape(k + this.detail, () => gearGeometry(g, goalie, this.detail, this.ref));
      this.geos.set(id, recolor(shareAttributes(base), base, PARTS.map((p) => kit[p])));
    }
    return this.geos.get(id);
  }
  // far: a simpler head, for players sitting on the bench.
  faceGeo(look, bare = false, far = false) {
    const k = [bare, far, look.skin, look.face, look.hair, look.beard, look.hairC, look.eyeC, look.nose, look.mouth, look.brow, look.eyes, look.ears, look.marks].join();
    if (!this.faces.has(k)) this.faces.set(k, buildFace({ ...look, eyeblack: 0 }, !bare, this.hi && !far, !far));   // the most detailed head (hi) takes too long to make during a game
    return this.faces.get(k);
  }
  // Makes what a player needs before he comes on, so the game doesn't stutter then. His head takes the longest, so it has a turn of its own.
  prepareFace(p, far = false) { this.faceGeo(lookOf(p), false, far); }
  prepare(p) { const l = lookOf(p), g = buildOf(p, l); this.shirt(p); this.jerseyGeo(g); this.gearGeo(g, p.pos === "G", l); this.helmetGeo(p.pos === "G", l); this.hatMat(p.pos === "G", l); this.stickGeo(p.pos === "G", l); this.shield(l); }
  dispose() {
    for (const o of [...Object.values(this).flat(), ...this.shirts.values(), ...this.geos.values(), ...this.faces.values(), ...this.hats.values(), ...this.masks.values(), ...this.sticks.values()]) {
      if (o?.isMaterial) { o.map?.dispose(); o.roughnessMap?.dispose(); o.dispose(); }
      if (o?.isBufferGeometry) o.dispose();
    }
  }
}
const buildOf = (p, look) => (p.pos === "G" ? 1.2 : Math.round(Math.min(1.25, Math.max(0.95, bodyScale(look).girth + 0.05)) / 0.05) * 0.05).toFixed(2) * 1;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ankle = V(), t1 = V(), t2 = V(), t3 = V(), e1 = V(), e2 = V(), e3 = V(), f1 = V(), f2 = V(), f3 = V(), front = V(), heel = V(), aimed = V(), grip = V(), g1 = V(), g2 = V(), g3 = V(), g4 = V(), g5 = V(), push = V(), gq = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), inv = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), edge = new THREE.Euler(), e4 = new THREE.Euler();
const UPPER = 0.33, FORE = 0.36, FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
// which way an elbow points: out, down and back, or for his top hand well out. OVER: his top hand comes over the stick from above, so the back of the glove faces forward. BLOCK and FRONT: the same for a goalie's blocker hand
const OUT = [0.75, -0.55, -0.5], BACK = [0.8, 0, -0.6], BLOCK = [0.2, -0.6, -1], FRONT = [-1, 0, -0.3], OVER = [-0.8, 0.6, 0], SLANT = 0.55;
// how he goes with a deke to his stick's side, or across his body, so both hands reach the stick: the stick's end sideways, down and forward, then his twist, side lean and forward lean
const DEKE_OUT = [0.4, 0, 0.24, 0.25, 0.5, 0.26], DEKE_ACROSS = [-0.17, 0.09, -0.12, 0.67, -0.07, 0.14];
const ON_BLADE = 0.17, AHEAD = 0.075;      // where the puck sits on the blade: from the heel, and in front of it
const GET_UP = 0.95;      // seconds it takes to get back up, at the end of being down
const THIGH = 0.45, SHIN = 0.49 - ANKLE;

// Hip and knee angles that put the left ankle at (x, -h, z) from the hip, with the leg turned out by `turn`.
function legTo(x, h, z, turn) {
  const d = Math.min(THIGH + SHIN - 0.004, Math.hypot(x, h, z)), c = (d * d - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN), kn = Math.acos(THREE.MathUtils.clamp(c, -1, 1));
  const p = THIGH + SHIN * Math.cos(kn), q = SHIN * Math.sin(kn), out = Math.asin(THREE.MathUtils.clamp((x + q * Math.sin(turn)) / (p * Math.cos(turn)), -0.95, 0.95));
  const y = -p * Math.cos(out), w = -p * Math.sin(out) * Math.sin(turn) - q * Math.cos(turn);
  const lift = Math.atan2(z, -h) - Math.atan2(w, y);
  return { x: Math.atan2(Math.sin(lift), Math.cos(lift)), y: turn, z: out, kn, bow: 0 };
}
// How far below the hip an ankle is.
function depth(x, y, z, kn, bow) {
  const px = SHIN * Math.sin(bow), py = -THIGH - SHIN * Math.cos(bow) * Math.cos(kn), pz = -SHIN * Math.cos(bow) * Math.sin(kn);
  const ax = px * Math.cos(z) - py * Math.sin(z), ay = px * Math.sin(z) + py * Math.cos(z), az = -ax * Math.sin(y) + pz * Math.cos(y);
  return -(ay * Math.cos(x) - az * Math.sin(x));
}

export class PlayerModel {
  constructor(look, shadows) {
    this.look = look; this.shadows = shadows;
    const root = this.root = new THREE.Group();
    const bone = (parent) => { const b = new THREE.Bone(); parent.add(b); return b; };
    this.body = bone(root); this.chest = bone(this.body); this.head = bone(this.chest);
    this.arms = [0, 1].map(() => { const sh = bone(this.chest); const el = bone(sh); return { sh, el, wa: bone(el) }; });
    this.legs = [0, 1].map(() => { const hp = bone(this.body); const kn = bone(hp); return { hp, kn, ft: bone(kn) }; });
    const [l, r] = this.arms, [ll, rl] = this.legs, b = this.bones = [];
    b[BONES.body] = this.body; b[BONES.chest] = this.chest; b[BONES.head] = this.head;
    b[BONES.shL] = l.sh; b[BONES.elL] = l.el; b[BONES.shR] = r.sh; b[BONES.elR] = r.el;
    b[BONES.hpL] = ll.hp; b[BONES.knL] = ll.kn; b[BONES.hpR] = rl.hp; b[BONES.knR] = rl.kn; b[BONES.ftL] = ll.ft; b[BONES.ftR] = rl.ft; b[BONES.waL] = l.wa; b[BONES.waR] = r.wa;
    const skinned = (mat) => { const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mat); m.castShadow = shadows; m.boundingSphere = new THREE.Sphere(V(0, 1.1, 0), 2.4); root.add(m); return m; };
    this.gear = skinned(look.mGear); this.jersey = skinned(look.mGear);
    this.helmet = new THREE.Mesh(look.helmetGeo(false), look.mHelmet); this.helmet.castShadow = shadows;
    this.visor = new THREE.Mesh(look.visor, look.visorMats[0]);
    this.face = new THREE.Mesh(new THREE.BufferGeometry(), look.mFace);
    this.collar = new THREE.Mesh(look.collar, look.mCollar); this.collar.visible = false;
    this.head.add(this.helmet, this.visor, this.collar, this.face);
    this.stick = new THREE.Mesh(look.stickGeo(false), look.mStick); this.stick.castShadow = shadows;
    root.add(this.stick);
    this.phase = Math.random() * 6; this.blade = V(0.2, 0, 1); this.butt = V(-0.2, 1.05, 0.25);
    this.pose = {}; this.speed = 0; this.lean = 0;
  }
  setPlayer(p, goalie = p.pos === "G") {
    if (this.p === p && this.goalie === goalie) return;
    this.p = p; this.goalie = goalie;
    const look = lookOf(p), g = buildOf(p, look), { tall } = bodyScale(look);
    this.tall = 0.5 + tall * 0.5;
    this.root.scale.setScalar(this.tall);
    this.head.scale.setScalar(1.06 / this.tall);
    if (g !== this.girth) {
      this.girth = g;
      const J = joints(g, true);
      for (const b of this.bones) b.rotation.set(0, 0, 0);
      this.body.position.set(0, J.bodyY, 0); this.chest.position.set(...J.chest); this.head.position.set(...J.head);
      this.arms.forEach((a, i) => { a.sh.position.set(i ? -J.sh[0] : J.sh[0], J.sh[1], J.sh[2]); a.el.position.set(...J.el); a.wa.position.set(0, -WRIST, 0); });
      this.legs.forEach((k, i) => { k.hp.position.set(i ? -J.hp[0] : J.hp[0], J.hp[1], J.hp[2]); k.kn.position.set(...J.kn); k.ft.position.set(0, -SHIN, 0); });
      const at = (b) => (b === this.root ? V() : at(b.parent).add(b.position));
      this.skeleton?.dispose();
      this.skeleton = new THREE.Skeleton(this.bones, this.bones.map((b) => { const v = at(b); return new THREE.Matrix4().makeTranslation(-v.x, -v.y, -v.z); }));
      for (const m of [this.gear, this.jersey]) m.bind(this.skeleton, new THREE.Matrix4());
      this.jersey.geometry = this.look.jerseyGeo(g);
    }
    this.gear.geometry = this.look.gearGeo(g, goalie, look);
    this.jersey.material = this.look.shirt(p);
    this.face.geometry = this.look.faceGeo(look, this.bare, this.far);
    this.helmet.geometry = this.look.helmetGeo(goalie, look); this.helmet.material = this.look.hatMat(goalie, look);
    const shield = goalie ? null : this.look.shield(look);
    this.visor.visible = !!shield && !this.bare; this.collar.visible = goalie && !this.bare;
    if (shield) { this.visor.geometry = shield.geo; this.visor.material = shield.mat; }
    this.stick.geometry = this.look.stickGeo(goalie, look); this.stick.updateMorphTargets();
    this.stick.scale.x = !goalie && p.hand !== "R" ? -1 : 1;      // the blade curves toward the puck whichever way he shoots
    this.stick.visible = !this.look.ref;
  }
  // A simpler head while he's far away (sitting on the bench).
  setFar(on) { this.far = on; if (this.p) this.face.geometry = this.look.faceGeo(lookOf(this.p), this.bare, on); }
  // The look editor shows him with and without a helmet.
  setHelmet(on) { this.bare = !on; this.helmet.visible = on; this.p = null; }
  dispose() { this.skeleton?.dispose(); }

  // Forgets how he was standing, so the next pose starts right away: for when the picture cuts somewhere else.
  cut() { this.pose = {}; this.jump = true; this.lastFace = undefined; this.lastSp = undefined; this.brake = this.lean = 0; }

  // b: a body from the match (or a snapshot of one); has: he has the puck; celebrate: seconds he's been celebrating a win;
  // reach: how far his fist is out (0 to 1) on the way past the bench; sad: the other team just scored;
  // hit: where the puck is, or was when he shot it; eta: seconds until a pass he's waiting to shoot gets to him.
  animate(b, dt, { has = false, time = 0, pre = false, celebrate = -1, reach = 0, sad = false, hit = null, eta = 9 } = {}) {
    const cos = Math.cos(b.face), sin = Math.sin(b.face);
    const fwd = b.vx * sin + b.vz * cos, side = b.vx * cos - b.vz * sin, sp = Math.hypot(b.vx, b.vz);
    const P = { bodyY: 0, pitch: 0.42, roll: 0, twist: 0, headX: -0.32, headY: 0, rx: 0, ry: 0 };
    // turning hard: lean into it
    const turn = dt > 0 ? THREE.MathUtils.clamp(((b.face - (this.lastFace ?? b.face) + Math.PI * 3) % (Math.PI * 2) - Math.PI) / dt, -5, 5) : 0;
    this.lastFace = b.face;
    this.lean += ((turn * Math.min(1, sp / 7) * 0.095) - this.lean) * Math.min(1, dt * 7);
    this.speed += (sp - this.speed) * Math.min(1, dt * 8);
    const accel = dt > 0 ? THREE.MathUtils.clamp((sp - (this.lastSp ?? sp)) / dt, -20, 20) : 0; this.lastSp = sp;
    this.accel = (this.accel ?? 0) + (accel - (this.accel ?? 0)) * Math.min(1, dt * 9);
    // he strides whenever he's keeping his speed up or gaining it, and glides on both feet when he lets it go
    const drive = b.drive !== undefined ? b.drive : sp < 0.5 || this.accel < -2 ? 0 : b.sprint || this.accel > 2.5 ? 1 : 0.8;
    this.push = (this.push ?? 0) + (drive * (b.wind >= 0 ? 0.2 : 1) - (this.push ?? 0)) * Math.min(1, dt * 6);
    const w = this.push * Math.min(1, sp / 1.8) * (this.goalie ? 0.72 : 1), was = this.phase;
    this.phase += (3.4 + sp * 0.28 + w * (0.8 + 2.6 * Math.max(0, 1 - sp / 5))) * dt * (sp > 0.4 ? 1 : 0);
    const s = Math.cos(this.phase), hand = b.p?.hand === "R" || this.p?.hand === "R" ? -1 : 1;
    // the end of a push, for the snow it kicks up: 1 left foot, -1 right
    this.kick = !this.goalie && w > 0.5 && Math.floor(was / Math.PI) !== Math.floor(this.phase / Math.PI) ? (Math.floor(this.phase / Math.PI) % 2 ? 1 : -1) : 0;
    // A stride: the foot drives out and back with the blade on the ice until the leg is nearly straight, then swings
    // back in, just off the ice, to glide under him while the other one drives.
    // Turning hard, the outside foot crosses over in front of the other one.
    const two = !this.goalie && !this.look.ref && !b.calm, hip = 0.655 - Math.min(1, sp / 8) * 0.05 - w * 0.1 - (two ? 0.035 + 0.055 * (1 - w) : 0), way = sp > 0.5 ? fwd / sp : 1, sway = s * w * 0.13, cross = THREE.MathUtils.clamp(this.lean * 3.6, -1, 1) * w;
    const leg = (side) => {
      const t = ((this.phase / (Math.PI * 2) + (side > 0 ? 0 : 0.5)) % 1 + 1) % 1, over = Math.max(0, -side * cross);
      let out, up = 0, step = 0;
      if (t < 0.5) { const u = t / 0.5; out = u * u * (1.5 - 0.5 * u); step = 1 - THREE.MathUtils.smoothstep(u, 0, 0.55); }
      else if (t < 0.88) { const u = (t - 0.5) / 0.38; out = 1 - THREE.MathUtils.smoothstep(u, 0, 1); up = Math.sin(u * Math.PI) * 0.15; step = THREE.MathUtils.smoothstep(u, 0.4, 1); }
      else { out = 0; step = 1; }
      out *= w; step *= over;
      return legTo(0.08 + (two ? 0.1 * (1 - w) : 0) + out * 0.45 - w * 0.06 - side * sway - step * 0.32, hip - up * w, 0.08 - out * 0.46 * way + step * 0.24, 0.06 + out * 0.6);
    };
    let L = leg(1), R = leg(-1);
    P.legs = 30; P.sway = sway;
    P.pitch += Math.min(1, sp / 8) * 0.24 + w * 0.06 - (fwd < -1 ? 0.22 : 0) - (b.up || 0);
    const swing = two && (has || w < 0.55) ? 0.4 : 1; P.twist = s * w * 0.3 * swing; P.roll = -s * w * 0.17 * swing; P.headX -= w * 0.12;      // his shoulders swing over the foot he glides on
    // where the stick is: blade on the ice in front, butt by the far hip
    // with the puck, out to the side of him, so it can be seen on his stick from behind too
    const cut = dekeCut(b);
    const blade = t1.set(hand * (has ? carrySide(cut) - 0.1 : two ? 0.56 : 0.32), 0.0, has ? 0.8 : two ? 0.84 : 0.9), butt = t2.set(-hand * (two ? 0.33 : 0.2), two ? 0.98 : 1.04, 0.32);
    if (!has) { blade.x += s * w * 0.3; blade.z += 0.12 * w; butt.x += s * w * 0.1; }      // the stick swings with his strides
    if (has && sp > 1) blade.x += Math.sin(this.phase * 2) * 0.07;
    // a hard stop: he throws himself sideways and digs both blades in
    this.brake = (this.brake ?? 0) + ((!has && !cut && !this.goalie && !this.look.ref && this.accel < -7 && sp > 1.2 && fwd > 0 ? 1 : 0) - (this.brake ?? 0)) * Math.min(1, dt * 11);
    this.turn = hand * this.brake * 1.15;
    if (this.brake > 0.04) {
      const c = this.brake, mixIn = (to, from) => { for (const q of ["x", "y", "z", "kn", "bow"]) from[q] += (to[q] - from[q]) * c; };
      const front = legTo(0.4, 0.57, 0.08, 0.05), back = legTo(-0.02, 0.57, 0.02, 0.05);
      mixIn(hand > 0 ? back : front, L); mixIn(hand > 0 ? front : back, R);
      P.twist -= hand * 0.7 * c; P.roll -= hand * 0.34 * c; P.sway += hand * 0.12 * c; P.pitch -= 0.12 * c;
    }
    // flat out without the puck, he lets go with his lower hand and pumps that arm
    const S = this.strike = this.goalie || this.look.ref ? null : strikeOf(b, has, eta);
    // Both hands on the stick: the top one out by his far hip, the other well down the shaft. To reach it he leans over, with that shoulder low and forward.
    const stay = S ? 1 - S.u : 1;      // a shot takes over from this as he draws the stick back
    if (two) { const over = Math.min(1, Math.max(0, -cut * hand)), c = (1 - this.brake) * (1 - over) * stay; if (S) P.twist = P.roll = 0; P.twist -= hand * 0.55 * over; butt.x += hand * 0.12 * over; butt.z += 0.1 * over; P.pitch += 0.12 * over + (0.25 - Math.min(1, sp / 8) * 0.11 + (fwd < -1 ? 0.14 : 0)) * stay; P.twist -= hand * 0.36 * c; P.roll -= hand * 0.2 * c; P.headX -= 0.06 * stay; P.headZ = hand * 0.08 * stay; }
    P.free = !has && !S && !b.act && b.wind < 0 && !b.ot && !cut && w > 0.55 && sp > 4.5 && this.brake < 0.2 ? 1 : 0; P.pump = -0.3 + hand * s * w * 0.95;
    if (cut) { blade.x += cut * DEKE_REACH; const c = Math.abs(cut), D = cut * hand > 0 ? DEKE_OUT : DEKE_ACROSS; butt.x += cut * D[0]; butt.y -= c * D[1]; butt.z += c * D[2]; P.twist += cut * D[3]; P.roll -= cut * D[4]; P.pitch += c * D[5]; }      // a deke is all stick: he keeps skating as he was, leaning and reaching out after it
    const a = b.act, k = a ? a.t : 0;
    let quick = 14;
    const foot = (blade, L1) => { if ((hand > 0) === blade) L = L1; else R = L1; };      // the leg on the blade's side, or the other
    if (!S) this.struck = undefined;
    else {
      // Where the puck is next to him. It's kept from the moment it leaves: that's where the stick goes through.
      const left = S.t >= 0, first = this.struck === undefined || S.t < this.struck;
      if (S.hit) this.puckAt = { x: S.hit.x / this.tall, z: S.hit.z / this.tall };
      else if (hit && (left ? first || this.struck < 0 : has)) {
        const f = b.face + this.turn, c = Math.cos(f), n = Math.sin(f), dx = hit.x - b.x, dz = hit.z - b.z;
        this.puckAt = { x: THREE.MathUtils.clamp(dx * c - dz * n, -1.3, 1.3) / this.tall, z: THREE.MathUtils.clamp(dx * n + dz * c, 0.3, 1.2) / this.tall };
      } else if (first || !this.puckAt) this.puckAt = { x: hand * 0.6, z: 0.7 };
      this.struck = S.t; P.strike = S;
    }
    if (S?.k === "slap") {
      // A slap shot (or waiting to hit a pass): the stick goes high behind him as he turns and loads his back leg, then
      // he steps into it, it comes down through the puck, and follows through high across his body.
      const { u, d } = S, c = u * (1 - d), f = THREE.MathUtils.smoothstep(S.t, 0, 0.2);
      gripAt(butt, S, hand);
      P.twist += hand * (1.2 * c - 0.3 * d - 0.45 * f); P.roll += hand * (0.12 * c - 0.36 * d * (1 - 0.8 * f)); P.pitch += 0.18 * u + 0.32 * d * (1 - 0.7 * f); P.headX = -0.3 - 0.25 * d * (1 - f);      // his lower shoulder drops into it
      foot(true, legTo(0.15 + 0.02 * f, 0.58 + 0.02 * d - 0.07 * f, -0.22 * u - 0.08 * d - 0.12 * f, 0.35 + 0.1 * f)); foot(false, legTo(0.13, 0.58 - 0.09 * c, 0.1 + 0.24 * u - 0.08 * f, 0.1));
      P.legs = 18; quick = S.t >= 0 ? 36 : d ? 60 : 16;
    } else if (S) {                 // a wrist shot: he draws the puck back along the ice, leans on the stick and sweeps it forward
      const { u, d } = S, c = u * (1 - d), f = THREE.MathUtils.smoothstep(S.t, 0, 0.18);
      gripAt(butt, S, hand);
      P.twist += hand * (0.6 * c - 0.32 * d - 0.15 * f); P.pitch += (0.3 + 0.1 * d) * u * (1 - 0.5 * f); P.roll -= hand * 0.34 * u * (1 - 0.6 * f); P.headX -= 0.18 * u; quick = d ? 45 : 18;
      foot(true, legTo(0.16, 0.56, -0.16 * u - 0.1 * f, 0.35)); foot(false, legTo(0.12, 0.54, 0.12 + 0.12 * u, 0.1)); P.legs = 14;
    } else if (a?.k === "pass") { const u = Math.sin(Math.min(1, k / 0.35) * Math.PI); blade.z += 0.3 * u; blade.x -= hand * 0.35 * u; blade.y += 0.18 * u; quick = 25; }
    else if (a?.k === "poke") { const u = Math.sin(Math.min(1, k / 0.4) * Math.PI); blade.z += 0.6 * u; blade.x *= 1 - u * 0.6; butt.z += 0.42 * u; butt.y -= 0.12 * u; P.pitch += 0.28 * u; quick = 25; }
    else if (a?.k === "check") { const u = Math.sin(Math.min(1, k / 0.4) * Math.PI); P.pitch += 0.3 * u; P.roll += 0.35 * u * hand; P.twist = hand * 0.5 * u; blade.set(hand * 0.7, 0.35, 0.65); butt.set(-hand * 0.3, 1.15, 0.45); }
    else if (a?.k === "cheer" && k > 0 || celebrate > 0) {
      const c = a?.k === "cheer" ? cheerPose(a.v || 0, k, hand) : cheerPose([0, 12, 10, 1, 11][(b.i || 0) % 5], celebrate, hand);
      blade.set(...c.blade); butt.set(...c.butt); P.single = true; quick = 20;
      ({ L, R } = c);
      for (const q of ["glove", "grip", "pitch", "roll", "twist", "headX", "headY", "hop", "kneel"]) P[q] = c[q];
    } else if (a?.k === "bump") {   // gliding past the bench, stick in the far hand, a fist out to each teammate
      const v = a.v || 1;
      blade.set(-v * 0.6, 0.12, 0.8); butt.set(-v * 0.42, 1.12, 0.05); P.single = true; P.hand = -v; P.glove = [v * (0.42 + 0.36 * reach), 1.38 + 0.1 * reach, 0.34 - 0.16 * reach];
      P.pitch = 0.16; P.headX = -0.1; P.headY = v * 0.8; P.roll = -v * 0.1 * reach; if (a.front) { P.glove = [v * 0.16, 1.22 + 0.06 * reach, 0.3 + 0.36 * reach]; blade.set(-v * 0.3, 0.1, 0.5); butt.set(-v * 0.26, 1.05, 0.46); P.pitch = 0.3; P.headY = 0; } L = { x: -0.42, z: 0.12, kn: 0.7 }; R = { x: -0.3, z: 0.12, kn: 0.6 }; quick = 22;
    } else if (sad && !a) { P.headX = 0.3; P.pitch += 0.12; }
    if (pre) { P.pitch += 0.16; blade.x *= 0.5; }
    if (b.blockT > 0) { P.pitch += 0.1; L = { x: -1.5, z: 0.35, kn: 2.0 }; R = { x: -0.4, z: 0.4, kn: 1.9 }; blade.set(hand * 0.9, 0, 0.55); butt.set(-hand * 0.1, 0.75, 0.35); }
    if (this.goalie) {
      // stick across the crease, glove out, pads square
      blade.set(-0.14, 0, 0.8); butt.set(-0.4, 1.1, 0.5); P.pitch = 0.5; P.headX = -0.42; P.single = true; P.hand = -1; P.glove = [0.52, 0.95, 0.38];
      if ((a?.k === "cheer" && k > 0) || celebrate > 0) { blade.set(-0.6, 2.5, 0.3); butt.set(-0.4, 1.7, 0.3); P.glove = [0.45, 2.1 + Math.sin(time * 9) * 0.1, 0.15]; P.pitch = 0.1; P.headX = -0.2; P.hop = 0; P.kneel = null; }
      P.grip = 0.6;
      const shuffle = Math.sin(time * 14) * Math.min(1, Math.abs(side) / 3) * 0.16;
      // skating somewhere instead of shuffling in his net
      this.away = fwd > 2.6 && !b.fly || (this.away && fwd > 1.6);
      if (!this.away) { L = { x: -0.75, z: 0.2 + shuffle, kn: 0.86 }; R = { x: -0.75, z: 0.2 - shuffle, kn: 0.86 }; }
      if (a?.k === "save") {
        const u = Math.min(1, k / 0.1) * (k > 0.55 ? Math.max(0.3, 1 - (k - 0.55) / 0.2) : 1), off = THREE.MathUtils.clamp(a.off || 0, -1, 1);
        quick = 32;
        if (a.hi && off > 0) { P.glove = [0.55 + off * 0.35, 1.25, 0.4]; P.roll = -off * 0.4 * u; }
        else if (a.hi) { blade.set(-0.75, 0.5, 0.5); butt.set(-0.5 + off * 0.35, 1.25, 0.42); P.roll = -off * 0.4 * u; }
        else P.fly = u;           // butterfly
        P.slide = off * 0.35 * u;
      }
      if (b.fly) { P.fly = 1; P.glove = [0.62, 0.72, 0.36]; butt.y = 0.8; quick = 24; }
      if (a?.k === "dive" || b.diveT > 0) {        // stretched out along the ice, the near pad and hand leading
        const d = a?.off > 0 ? 1 : -1;
        P.fly = 1; P.roll = -d * 0.75; P.sway = d * 0.12; P.pitch = 0.25; quick = 26;
        if (d > 0) { P.glove = [1.0, 0.62, 0.3]; blade.set(-0.1, 0, 0.8); butt.set(-0.2, 0.85, 0.4); } else { blade.set(-1.35, 0, 0.35); butt.set(-0.5, 0.7, 0.3); P.glove = [0.3, 0.95, 0.45]; }
      }
      if (a?.k === "poke") { blade.z = 1.5; blade.y = 0; butt.z = 0.75; P.pitch = 0.85; quick = 26; }
      if (has && b.play) { P.single = false; if (!a) { blade.set(-0.35, 0, 0.75); butt.set(-0.05, 1.12, 0.42); P.grip = 0.45; } }     // both hands on the stick
      else if (has) { P.glove = [0.2, 1.05, 0.42]; P.fly = b.holdHigh ? 0 : 0.8; }
    }
    const gaze = b.gaze === undefined ? 0 : THREE.MathUtils.clamp(Math.atan2(Math.sin(b.gaze - b.face), Math.cos(b.gaze - b.face)), -1, 1);
    if (b.calm) quick = this.rest(b, P, L = {}, R = {}, blade, butt, hand, dt);
    if (b.gaze !== undefined) { P.headY = gaze; P.headX += b.nod || 0; }
    if (b.down > 0) {               // knocked over
      if (!this.wasDown || b.down > this.wasDown + 0.1) { this.fallT = 0; this.fallDir = Math.atan2(Math.sin((b.fell ?? 0) - b.face), Math.cos((b.fell ?? 0) - b.face)); }
      this.wasDown = b.down; this.fallT += dt;
      ({ L, R } = this.getUp(P, 1 - Math.min(1, b.down / GET_UP), Math.min(1, this.fallT / 0.28), L, R, blade, butt, hand)); quick = 22;
    } else this.wasDown = 0;
    if (this.look.ref) { P.pitch = this.hold ? this.bend || 0.62 : 0.18; P.headX = this.hold ? 0.1 : -0.1; P.noStick = true; if (this.hold) quick = this.quick || 14; }
    this.apply(P, L, R, blade, butt, hand, dt, quick);
  }

  // Lying on the ice and getting up. e: how far along he is (0: still lying, 1: back on his skates), u: how far he has fallen.
  // He rolls onto his front, gets on his knees with a hand on the ice, puts one skate under him and pushes himself up.
  getUp(P, e, u, L, R, blade, butt, hand) {
    const ease = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp, v = (x, y, z) => ({ x, y, z });
    const leg = (x, z, kn) => ({ x, y: 0, z, kn, bow: -z * 0.45 }), near = (l, r) => (hand > 0 ? [l, r] : [r, l]);
    const [KL, KR] = near(leg(0.12, 0.14, 1.62), leg(0.02, 0.14, 1.52)), [HL, HR] = near(leg(0.05, 0.12, 1.5), leg(-1.4, 0.12, 1.45));
    // face down, his stick is out past his head: in front of him there's only ice
    const flat = Math.max(0, Math.cos(this.fallDir)) ** 0.5 * ease(u, 0.3, 1);
    const poses = [
      // lying where he fell
      { t: 0, pitch: 0.1, headX: -0.32, lift: 0.2, blade: v(hand * mix(0.8, 0.7, flat), mix(0.9, 2.6, flat), mix(0.7, 0.08, flat)), butt: v(-hand * 0.2 * (1 - flat), mix(1.3, 1.6, flat), mix(0.45, 0.14, flat)), glove: v(-hand * 0.35, mix(1.0, 1.75, flat), mix(0.5, 0.12, flat)), L: leg(-0.5, 0.3, 0.9), R: leg(0.1, 0.2, 0.5) },
      // on his knees, one hand on the ice and the stick flat in the other
      { t: 0.5, pitch: 1.2, headX: -0.5, lift: -0.08, blade: v(hand * 0.75, 0.16, 1.35), butt: v(hand * 0.24, 0.3, 0.45), glove: v(-hand * 0.24, 0.2, 0.62), L: KL, R: KR },
      // one skate under him, a hand on that knee
      { t: 0.74, pitch: 0.72, headX: -0.4, lift: -0.05, blade: v(hand * 0.6, 0.02, 1.0), butt: v(hand * 0.26, 0.75, 0.3), glove: v(-hand * 0.2, 0.68, 0.46), L: HL, R: HR },
      // and up, into whatever he does next
      { t: 1, pitch: P.pitch, headX: P.headX, lift: 0, blade: v(blade.x, blade.y, blade.z), butt: v(butt.x, butt.y, butt.z), glove: v(-hand * 0.2, 0.95, 0.42), L: { y: 0, bow: -L.z * 0.45, ...L }, R: { y: 0, bow: -R.z * 0.45, ...R } },
    ];
    const n = e < poses[1].t ? 0 : e < poses[2].t ? 1 : 2, A = poses[n], B = poses[n + 1], k = ease(e, n ? A.t : 0.12, B.t);
    const between = (a, b) => Object.fromEntries(Object.keys(a).map((q) => [q, mix(a[q], b[q], k)]));
    for (const q of ["pitch", "headX", "lift"]) P[q] = mix(A[q], B[q], k);
    blade.copy(between(A.blade, B.blade)); butt.copy(between(A.butt, B.butt));
    const g = between(A.glove, B.glove); P.glove = [g.x, g.y, g.z];
    P.single = e > 0 && e < 0.92; P.hand = hand; P.grip = 0.12; P.free = 0; P.twist = P.roll = P.sway = 0;
    P.kneel = e < 0.8 ? (hand > 0 ? [1, e < 0.6] : [e < 0.6, 1]) : null;
    // rolling over: he turns toward the way he fell, which puts his chest to the ice, and back as he stands up
    this.turn = THREE.MathUtils.clamp(this.fallDir, -2, 2) * ease(e, 0, 0.36) * (1 - ease(e, 0.5, 1));
    // tilted over toward where he fell, whichever way he's turned
    const a = 1.45 * u * (1 - ease(e, 0.14, 0.52)), d = this.fallDir - this.turn;
    P.rz = -Math.asin(Math.sin(a) * Math.sin(d)); P.rx = Math.atan2(Math.sin(a) * Math.cos(d), Math.cos(a)); P.lift *= e > 0 ? 1 : u;
    P.legs = 26;
    return { L: between(A.L, B.L), R: between(A.R, B.R) };
  }

  // Standing around in the opening scene: upright, his weight going from one skate to the other, skates sliding a little
  // back and forth, breathing, now and then a tap of the stick. b.calm: 1 both hands on the stick, 2 one hand, 3 the stick across his thighs.
  rest(b, P, L, R, blade, butt, hand, dt) {
    const T = this.restT = (this.restT ?? this.phase * 3) + dt, q = Math.sin(T * 0.75), on = Math.sign(q) * Math.min(1, Math.abs(q) * 1.8), breath = Math.sin(T * 1.9), rock = Math.sin(T * 0.55 + 1) * 0.07;
    const hip = 0.735 - Math.abs(on) * 0.008 + breath * 0.002, sway = on * 0.05, wide = this.goalie ? 0.12 : 0.07;
    Object.assign(L, legTo(wide - sway, hip - (on < 0 ? 0.012 : 0), 0.04 + rock, 0.14)); Object.assign(R, legTo(wide + sway, hip - (on > 0 ? 0.012 : 0), 0.04 - rock, 0.14));
    Object.assign(P, { legs: 7, sway, pitch: 0.17 + breath * 0.014, roll: -on * 0.045, twist: Math.sin(T * 0.4) * 0.07, headX: -0.1 + breath * 0.012, free: 0, fly: 0, slide: 0, hop: 0 });
    const c = T % 5.2, tap = c < 0.7 ? Math.abs(Math.sin(c / 0.7 * Math.PI * 2)) * 0.13 : 0, drift = Math.sin(T * 0.6) * 0.05;
    if (this.goalie) {
      blade.set(-0.3 + drift, tap, 0.62); butt.set(-0.44, 1.08, 0.3); Object.assign(P, { single: true, hand: -1, grip: 0.6, glove: [0.5 + drift * 0.4, 0.86 + breath * 0.008, 0.26] });
    } else if (b.calm === 2) {
      blade.set(hand * (0.5 + drift), tap, 0.62); butt.set(hand * 0.3, 1.12, 0.2); Object.assign(P, { single: true, hand, grip: 0.2, glove: [-hand * 0.42, 0.84 + breath * 0.008, 0.12 + drift * 0.6] });
    } else if (b.calm === 3) {
      blade.set(hand * 0.86, 0.62 + drift, 0.3); butt.set(-hand * 0.42, 0.98 + drift * 0.3, 0.32);
    } else { blade.set(hand * (0.42 + drift), tap, 0.82); butt.set(-hand * 0.16, 1.08, 0.3); }
    return tap ? 22 : 7;
  }

  apply(P, L, R, blade, butt, hand, dt, quick) {
    const k = 1 - Math.exp(-dt * 13), kq = 1 - Math.exp(-dt * quick), S = this.pose;
    const go = (n, v, r = k) => (S[n] = S[n] === undefined ? v : S[n] + (v - S[n]) * r);
    const fly = go("fly", P.fly || 0, kq);
    const kl = 1 - Math.exp(-dt * (P.legs && L.y !== undefined && R.y !== undefined ? P.legs : 13));
    const pose = (n, q) => [go(n + "x", q.x, kl), go(n + "y", q.y || 0, kl), go(n + "z", q.z, kl), go(n + "k", q.kn, kl), go(n + "b", q.bow ?? -q.z * 0.45, kl)];
    const lp = pose("l", L), rp = pose("r", R);
    const [ll, rl] = this.legs, tilt = go("pitch", P.pitch);
    this.body.rotation.set(tilt * 0.35, 0, 0);
    // butterfly: knees together on the ice, lower legs out flat to the sides
    const mix = THREE.MathUtils.lerp;
    for (const [leg, [x, y, z, kn, bow], m] of [[ll, lp, 1], [rl, rp, -1]]) {
      leg.hp.rotation.set(mix(x, -0.35, fly) - tilt * 0.35, m * mix(y, 0, fly), m * mix(z, 0.1, fly));
      leg.kn.rotation.set(mix(kn, 0.25, fly), m * mix(0, 0.2, fly), m * mix(bow, 1.35, fly));
      // the skate stays level, on its inside edge when the leg is out to the side
      const flat = go(m > 0 ? "lf" : "rf", P.rx || P.rz || P.kneel?.[m > 0 ? 0 : 1] ? 0 : 1, kl) * (1 - fly);
      q1.setFromEuler(this.body.rotation).multiply(q2.setFromEuler(leg.hp.rotation)).multiply(q2.setFromEuler(leg.kn.rotation)).invert();
      leg.ft.quaternion.identity().slerp(q1.multiply(q2.setFromEuler(edge.set(0, m * y, m * z * 0.55, "YXZ"))), flat);
    }
    // stand on whichever foot reaches lower
    this.body.position.y = mix(Math.max(depth(...lp), depth(...rp)) + ANKLE + 0.04, 0.57, fly);
    this.body.position.x = go("sway", P.sway || 0, kl);
    this.chest.rotation.set(tilt * 0.65, go("twist", P.twist, kq), go("roll", P.roll) + 0);
    this.head.rotation.set(go("hx", P.headX) - tilt * 0.25, go("hy", P.headY) - this.chest.rotation.y * 0.7, go("hz", P.headZ || 0));      // he keeps his eyes level
    // whole-body tilt: leaning into turns, or falling
    const r = this.root;
    r.rotation.order = "YXZ";
    r.rotation.x = go("frx", P.rx, kq); r.rotation.z = go("frz", P.rz || 0, kq) - this.lean;
    r.position.y = go("lift", P.lift || 0, kq) + (P.hop || 0);
    // leaning tips the outside of him down: lift him until his lower skate is back on the ice
    if (!P.rx && !P.rz && fly < 0.05) {
      let low = 9;
      for (const l of this.legs) low = Math.min(low, ankle.set(0, -SHIN, 0).applyQuaternion(l.kn.quaternion).add(l.kn.position).applyQuaternion(l.hp.quaternion).add(l.hp.position).applyQuaternion(this.body.quaternion).add(this.body.position).applyEuler(e4.set(r.rotation.x, 0, r.rotation.z, "YXZ")).y);
      r.position.y += (ANKLE - low) * this.tall;
    }
    this.inner = go("slide", P.slide || 0, kq);
    this.butt.lerp(butt, this.jump ? 1 : kq);
    const shot = P.strike, held = grip.copy(this.butt), clear = !P.single && !P.noStick && !this.goalie;
    this.body.updateMatrix(); this.chest.updateMatrix();
    inv.multiplyMatrices(this.body.matrix, this.chest.matrix).invert();
    let square = 0;      // how far the blade is turned to face the net, whichever way the shaft points
    if (shot) {
      // The puck in his own space, however he's leaning. From there, where the heel of the blade is when it's right behind the puck.
      aimed.set(this.puckAt.x * this.tall, -r.position.y, this.puckAt.z * this.tall).applyQuaternion(q1.setFromEuler(e4.set(r.rotation.x, 0, r.rotation.z, "YXZ")).invert()).divideScalar(this.tall);
      heel.copy(aimed); square = squareOf(shot);
      for (let i = 0; i < 8; i++) {
        if (i % 3 === 2) this.keepOff(held.copy(this.butt), bladeAt(blade, shot, hand, heel));
        const l = Math.hypot(heel.x - held.x, heel.z - held.z) || 1, x = THREE.MathUtils.lerp((heel.x - held.x) / l, hand, square), z = (heel.z - held.z) / l * (1 - square), d = Math.hypot(x, z) || 1, s = x < 0 ? -1 : 1;
        heel.x = aimed.x - x / d * ON_BLADE + s * z / d * AHEAD; heel.z = aimed.z - z / d * ON_BLADE - s * x / d * AHEAD;
      }
      bladeAt(blade, shot, hand, heel);
    }
    // it eases into a shot, but is exactly where it should be by the time it's at the puck
    this.blade.lerp(blade, this.jump ? 1 : shot ? Math.max(kq, shot.t >= 0 ? 1 : THREE.MathUtils.smoothstep(shot.d, 0, 0.55)) : kq); this.jump = false;
    if (this.blade.y < 0 && !shot) this.blade.y = 0;
    if (clear) this.keepOff(held.copy(this.butt), this.blade);
    // the stick
    const dir = e1.copy(this.blade).sub(held), len = dir.length();
    dir.divideScalar(len || 1);
    f3.set(dir.x, 0, dir.z).normalize(); f3.set(THREE.MathUtils.lerp(f3.x, hand, square), 0, f3.z * (1 - square)); if (f3.lengthSq() < 0.01) f3.set(0, 0, 1);
    f3.addScaledVector(dir, -f3.dot(dir)).normalize();
    f2.copy(dir).negate(); f1.crossVectors(f2, f3);
    m1.makeBasis(f1, f2, f3);
    this.stick.quaternion.setFromRotationMatrix(m1);
    push.copy(f1).multiplyScalar(this.stick.scale.x);
    const bend = shot ? bendAt(shot) : 0, flex = front.copy(f1).multiplyScalar(this.stick.scale.x * bend);      // the hands go with the shaft as it bends
    if (this.stick.morphTargetInfluences) this.stick.morphTargetInfluences[0] = bend;
    // the blade end sits right on its spot; the butt slides through the top hand
    this.stick.position.copy(this.blade).addScaledVector(dir, -STICK * 0.985);
    // arms reach for it (or swing, for the referee)
    const top = t1.copy(this.stick.position).addScaledVector(dir, 0.1).addScaledVector(flex, bow(0.1));
    // top hand on the side away from the blade
    const [la, ra] = this.arms;
    for (const a of this.arms) a.wa.quaternion.slerp(q1.identity(), kq);      // a hand that lets go straightens out
    if (P.noStick) { la.sh.rotation.set(-0.2 + P.twist, 0, 0.12); ra.sh.rotation.set(-0.2 - P.twist, 0, -0.12); la.el.rotation.set(-0.5, 0, 0); ra.el.rotation.set(-0.5, 0, 0); if (this.hold) this.reach(ra, t3.set(go("gx", this.hold[0], kq), go("gy", this.hold[1], kq), go("gz", this.hold[2], kq)), -1); return; }
    const one = P.single, h = P.hand ?? hand;
    if (one) {
      const near = t2.copy(this.stick.position).addScaledVector(dir, go("grip", P.grip ?? 0.1, kq));
      const [holds, free] = h > 0 ? [la, ra] : [ra, la];
      if (this.goalie) this.block(near, dir, dir, BLOCK, FRONT, go("two", 0, kq) > 0.03 ? 0.2 : 1); else this.grasp(holds, near, h, dir);
      if (P.glove) this.reach(free, t3.set(go("gx", P.glove[0], kq), go("gy", P.glove[1], kq), go("gz", P.glove[2], kq)), -h);
      else { free.sh.rotation.set(P.wave ?? -0.4, 0, -h * -0.25 * -1); free.el.rotation.set(-0.5, 0, 0); }
    } else if (this.goalie) {      // playing the puck: his blocker hand stays where it is on the stick and the catching glove closes over the top
      // (turned around, thumb up, like a skater's lower hand; it takes a moment to turn)
      this.block(t2.copy(this.stick.position).addScaledVector(dir, go("grip", P.grip, kq)), dir, f3.copy(dir).negate(), BACK, null, go("two", 1, kq) < 0.97 ? 0.2 : 1);
      this.reach(la, top, 1);
    } else {
      const lower = hand > 0 ? la : ra, free = go("free", P.free || 0, 1 - Math.exp(-dt * 9)), pump = go("pump", P.pump || 0, kq);
      // his lower hand takes the shaft wherever it's within reach
      const sh = f1.copy(lower.sh.position).applyMatrix4(m2.copy(inv).invert());
      const near = sh.sub(this.stick.position).dot(dir), far = Math.sqrt(Math.max(0, (UPPER + FORE - 0.02) ** 2 - sh.lengthSq() + near * near));
      const at = THREE.MathUtils.clamp(THREE.MathUtils.clamp(shot ? LOWER[shot.k] : THREE.MathUtils.clamp(near + 0.08, 0.42, 0.72), near - far, near + far), 0.24, 0.75);
      const low = t2.copy(this.stick.position).addScaledVector(dir, at).addScaledVector(flex, bow(at));
      // both thumbs point down the stick, like on a bat. The lower palm is behind the shaft, on the side the blade pushes from.
      this.grasp(lower, low, hand, dir, 1 - free, BACK, null, push);
      this.grasp(hand > 0 ? ra : la, top, -hand, dir, 1, BACK, OVER);
      if (free > 0.01) { lower.sh.quaternion.slerp(q2.setFromEuler(e4.set(pump, 0, hand * 0.28)), free); lower.el.rotation.x += (-1.25 + Math.max(0, pump + 0.3) * 0.5 - lower.el.rotation.x) * free; }
    }
  }

  // Moves the end of the stick he holds forward until no part of the shaft goes through his chest or stomach.
  keepOff(end, blade) {
    const g = this.girth, wide = 0.3 * g, deep = 0.18 * g + 0.045;
    for (let n = 0; n < 4; n++) {
      const dir = f1.copy(blade).sub(end).normalize();
      let most = 0;
      for (let s = 0; s < 1; s += 0.1) {
        const c = f2.copy(blade).addScaledVector(dir, s - STICK * 0.985).applyMatrix4(inv), x = Math.abs(c.x) / (c.y > 0.4 ? wide * 1.2 : wide);
        if (x >= 1 || c.y < -0.2 || c.y > 0.66 || c.z < -deep) continue;
        most = Math.max(most, (deep * (1 - x ** 2.4) ** (1 / 2.4) - c.z) / (1 - s / STICK));
      }
      if (most < 0.004) return end;
      end.add(f2.set(0, 0, most).applyQuaternion(q2.setFromEuler(this.chest.rotation)).applyQuaternion(this.body.quaternion));
    }
    return end;
  }

  // Where the puck is on his blade, on the ice: against the front of it, halfway along.
  bladePoint(out) {
    f3.set(0, 0, 1).applyQuaternion(this.stick.quaternion).setY(0).normalize();
    const s = f3.x < 0 ? -1 : 1;
    out.set(this.blade.x + f3.x * ON_BLADE - s * f3.z * AHEAD, 0, this.blade.z + f3.z * ON_BLADE + s * f3.x * AHEAD);
    this.root.updateMatrixWorld();
    return this.root.localToWorld(out);
  }

  // Where a puck held in the right hand is, and how it's turned (the referee's, before a face-off).
  palm(out, turn) {
    this.root.updateMatrixWorld();
    const el = this.arms[1].el;
    el.getWorldQuaternion(turn).multiply(FLAT);
    return el.localToWorld(out.set(0, -0.425, 0.001));
  }

  // Bends one arm so the hand gets to a point (in the player's own space). side: 1 left, -1 right.
  reach(arm, point, side) { this.reachIn(arm, t3.copy(point).applyMatrix4(inv), side, FORE); }
  // Closes his hand around the stick at a point: the wrist turns so the shaft goes straight through his fist. thumb: which way along the stick his thumb is. palm: which way his palm faces, as far as his wrist lets it.
  grasp(arm, point, side, thumb, much = 1, pole = OUT, behind = null, palm = null) {
    const at = g1.copy(point).applyMatrix4(inv), x = g2.copy(thumb).transformDirection(inv).multiplyScalar(-side);
    this.reachIn(arm, t3.copy(at), side, FORE, pole);
    for (let i = 0; i < 4; i++) {
      q1.copy(arm.sh.quaternion).multiply(arm.el.quaternion);
      const y = g3.set(0, 1, 0).applyQuaternion(q1); if (palm) y.multiplyScalar(2.5).add(g4.copy(palm).transformDirection(inv).cross(x).negate()); if (behind) y.multiplyScalar(0.3).add(g4.set(side * behind[0], behind[1], behind[2])); const lean = THREE.MathUtils.clamp(g4.set(0, 1, 0).applyQuaternion(q1).dot(x), -SLANT, SLANT);      // a stick lies a little slanted across the palm, which saves the wrist some bending
      y.addScaledVector(x, -y.dot(x)).normalize().addScaledVector(x, lean).normalize();
      const z = g4.crossVectors(x, y).normalize();
      gq.setFromRotationMatrix(m1.makeBasis(g5.crossVectors(y, z), y, z));
      this.reachIn(arm, t3.set(...HOLD).applyQuaternion(gq).negate().add(at), side, WRIST, pole);
    }
    q1.copy(arm.sh.quaternion).multiply(arm.el.quaternion).invert().multiply(gq);
    if (much > 0.99) arm.wa.quaternion.copy(q1); else arm.wa.quaternion.slerp(q1, much);
  }
  // A goalie's blocker hand, a little higher or lower on the stick if he can't reach the point.
  block(point, dir, thumb, pole, over, much) {
    const s = g1.copy(this.arms[1].sh.position).applyMatrix4(m2.copy(inv).invert()).sub(point), near = s.dot(dir), far = Math.sqrt(Math.max(0, 0.62 ** 2 - s.lengthSq() + near * near));
    this.grasp(this.arms[1], point.addScaledVector(dir, THREE.MathUtils.clamp(0, near - far, near + far)), -1, thumb, 1, pole, over);
    // while he changes his grip his hand turns there instead of jumping
    const a = this.arms[1], arm = q1.copy(a.sh.quaternion).multiply(a.el.quaternion), now = gq.copy(arm).multiply(a.wa.quaternion), hand = this.blockQ ||= now.clone();
    hand.slerp(now, much); a.wa.quaternion.copy(arm.invert()).multiply(hand);
  }
  // to: in his chest's space, fore: from the elbow to what has to be there
  reachIn(arm, to, side, FORE, pole = OUT) {
    const t = to.sub(arm.sh.position);
    let d = t.length();
    const max = UPPER + FORE - 0.01;
    t.divideScalar(d || 1);
    d = Math.min(max, Math.max(0.16, d));
    const e = Math.PI - Math.acos(THREE.MathUtils.clamp((UPPER * UPPER + FORE * FORE - d * d) / (2 * UPPER * FORE), -1, 1));
    arm.el.rotation.set(-e, 0, 0);
    // where hand and elbow are with the shoulder unturned
    e1.set(0, -UPPER - FORE * Math.cos(e), FORE * Math.sin(e)).normalize();
    e2.set(0, -1, 0).addScaledVector(e1, e1.y);
    if (e2.lengthSq() < 1e-4) e2.set(0, 0, -1).addScaledVector(e1, e1.z);
    e2.normalize(); e3.crossVectors(e1, e2);
    // elbow out to the side, down and back
    f2.set(side * pole[0], pole[1], pole[2]); f2.addScaledVector(t, -f2.dot(t)).normalize(); f3.crossVectors(t, f2);
    m1.makeBasis(e1, e2, e3).transpose(); m2.makeBasis(t, f2, f3).multiply(m1);
    arm.sh.quaternion.copy(q1.setFromRotationMatrix(m2));
  }
}
