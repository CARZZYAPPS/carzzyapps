// Low-poly animated football players built from primitives. Local +z is the facing direction.
import * as THREE from "three";
import { numberTexture, jerseyBackTexture, contrastText, makeLogoTexture } from "./textures.js";
import { SKIN_TONES, lookOf, bodyScale } from "../engine/looks.js";
import { buildFace } from "./face.js";

// Rounded parts: capsules for limbs, a tapered torso, shoulder pads and a
// helmet with a stripe, a barred facemask and the team logo on both sides.
const cap = (r, len, seg = 8) => new THREE.CapsuleGeometry(r, len, 3, seg);
// A sphere with an opening for the face and one for the neck.
function helmetShell() {
  const g = new THREE.SphereGeometry(0.18, 36, 24);
  const cols = 36, row0 = 9, rowEnd = 20, half = 5; // the brow, the bottom edge and half the opening's width, in grid steps
  const out = [], P = g.attributes.position, src = g.index.array;
  const mid = (i, k) => (P.getComponent(src[i], k) + P.getComponent(src[i + 1], k) + P.getComponent(src[i + 2], k)) / 3;
  for (let i = 0; i < src.length; i += 3) {
    const x = mid(i, 0), y = mid(i, 1), z = mid(i, 2);
    const row = Math.acos(Math.max(-1, Math.min(1, y / Math.hypot(x, y, z)))) / (Math.PI / 24);
    const col = Math.abs(Math.atan2(x, z)) / (Math.PI * 2 / cols);
    if (row > rowEnd || (row > row0 && col < half)) continue;
    out.push(src[i], src[i + 1], src[i + 2]);
  }
  g.setIndex(out);
  return g;
}
const geo = {
  torso: new THREE.CylinderGeometry(0.27, 0.215, 0.58, 16).scale(1, 1, 0.62),
  // number panels: the front and back of the torso, a hair bigger so they sit on top
  numFront: new THREE.CylinderGeometry(0.2745, 0.2185, 0.58, 10, 1, true, -0.85, 1.7).scale(1, 1, 0.62),
  numBack: new THREE.CylinderGeometry(0.2745, 0.2185, 0.58, 10, 1, true, Math.PI - 0.85, 1.7).scale(1, 1, 0.62),
  pads: new THREE.SphereGeometry(0.5, 18, 10).scale(0.82, 0.32, 0.52),
  collar: new THREE.TorusGeometry(0.09, 0.025, 6, 14).rotateX(Math.PI / 2),
  helmet: helmetShell(),
  bareHead: new THREE.SphereGeometry(0.18, 20, 14), // officials and coaches
  stripe: new THREE.TorusGeometry(0.183, 0.024, 4, 18, Math.PI).rotateY(Math.PI / 2).rotateX(-Math.PI * 0.15), // back of the helmet, over the top, to the forehead
  maskBar: new THREE.TorusGeometry(0.205, 0.012, 4, 14, 1.9).rotateX(Math.PI / 2).rotateY(0.95 - Math.PI / 2), // curved bar across the front
  maskPost: new THREE.CylinderGeometry(0.011, 0.011, 0.12, 5),
  logo: new THREE.CircleGeometry(0.075, 18),
  upperArm: cap(0.08, 0.2),
  foreArm: cap(0.062, 0.2),
  hand: new THREE.SphereGeometry(0.068, 10, 8).scale(1, 1.15, 0.85),
  thigh: cap(0.115, 0.25, 10),
  pantStripe: new THREE.BoxGeometry(0.025, 0.36, 0.06),
  shin: cap(0.082, 0.28),
  shoe: new THREE.CapsuleGeometry(0.075, 0.16, 3, 8).rotateX(Math.PI / 2).scale(1, 0.62, 1),
  hips: cap(0.14, 0.2, 10).rotateZ(Math.PI / 2).scale(1, 1, 0.95),
  neck: new THREE.CylinderGeometry(0.07, 0.08, 0.12, 8),
};
for (const k of ["upperArm", "foreArm", "thigh", "shin"]) {
  const g = geo[k];
  g.computeBoundingBox();
  const h = g.boundingBox.max.y - g.boundingBox.min.y;
  g.translate(0, -h / 2, 0); // pivot at the top
}
geo.shoe.translate(0, 0, 0.05);

export class TeamLook {
  constructor(team, home) {
    this.team = team;
    const jersey = home ? team.primary : "#f3f4f6";
    let numFg = home ? contrastText(team.primary) === "#111111" ? "#111111" : "#ffffff" : team.primary;
    if (home && team.secondary && Math.abs(new THREE.Color(team.secondary).getHSL({}).l - new THREE.Color(team.primary).getHSL({}).l) > 0.3) numFg = team.secondary;
    this.jersey = jersey;
    this.numFg = numFg;
    this.numOutline = home ? (team.accent || "#000") : team.secondary;
    const std = (c, r = 0.75, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    this.mJersey = std(jersey, 0.85);
    this.mPants = std(home ? team.secondary : "#e9e9e9", 0.7);
    this.mPantStripe = std(home ? team.primary : team.primary, 0.7);
    this.mHelmet = std(team.primary, 0.22, 0.4);
    this.mHelmet.side = THREE.DoubleSide; // the inside shows around the face
    const stripe = team.secondary && team.secondary.toLowerCase() !== team.primary.toLowerCase() ? team.secondary : "#ffffff";
    this.mStripe = std(stripe, 0.3, 0.2);
    this.mMask = std("#c9ced4", 0.35, 0.7);
    this.mSock = std(home ? team.primary : team.primary, 0.9);
    this.mShoe = std("#111", 0.6);
    this.mGlove = std(home ? team.secondary : team.primary, 0.7);
    this.mSkins = SKIN_TONES.map((s) => std(s, 0.8));
    this.mFace = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    this.mLogo = new THREE.MeshStandardMaterial({ map: makeLogoTexture(team, 128), roughness: 0.3, transparent: true, alphaTest: 0.2 });
    this.numMats = new Map();
  }
  // For a look made outside a game (the look editor); in a game the renderer frees everything.
  dispose() {
    for (const m of [...Object.values(this), ...this.mSkins, ...this.numMats.values()]) if (m?.isMaterial) { if (m.map && !m.map.userData?.keep) m.map.dispose(); m.dispose(); }
  }
  numberMat(num) {
    if (!this.numMats.has(num)) {
      const t = numberTexture(num, this.jersey, this.numFg, this.numOutline);
      this.numMats.set(num, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
    }
    return this.numMats.get(num);
  }
  backMat(num, name) {
    const k = `${num}|${name}`;
    if (!this.numMats.has(k)) {
      const t = jerseyBackTexture(num, name, this.jersey, this.numFg, this.numOutline);
      this.numMats.set(k, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
    }
    return this.numMats.get(k);
  }
}

export class PlayerModel {
  constructor(look, shadows) {
    this.look = look;
    const L = look;
    const root = new THREE.Group();
    this.root = root;
    const body = new THREE.Group(); // pelvis pivot
    body.position.y = 0.98;
    root.add(body);
    this.body = body;
    const mk = (g, m, parent, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = shadows;
      parent.add(mesh);
      return mesh;
    };
    this.hips = mk(geo.hips, L.mPants, body, 0, 0.02, 0);
    const chest = new THREE.Group();
    chest.position.y = 0.1;
    body.add(chest);
    this.chest = chest;
    this.torso = mk(geo.torso, L.mJersey, chest, 0, 0.3, 0);
    this.numFront = mk(geo.numFront, L.mJersey, chest, 0, 0.3, 0);
    this.numBack = mk(geo.numBack, L.mJersey, chest, 0, 0.3, 0);
    this.numFront.castShadow = this.numBack.castShadow = false;
    this.pads = mk(geo.pads, L.mJersey, chest, 0, 0.6, 0);
    this.neck = mk(geo.neck, L.mSkins[2], chest, 0, 0.75, 0);
    mk(geo.collar, L.mJersey, chest, 0, 0.7, 0);
    const head = new THREE.Group();
    head.position.y = 0.92;
    chest.add(head);
    this.head = head;
    this.helmet = mk(L.mFace ? geo.helmet : geo.bareHead, L.mHelmet, head, 0, 0, 0);
    this.helmet.scale.set(1, 1.02, 1.12);
    mk(geo.stripe, L.mStripe, head, 0, 0, 0).scale.set(1, 1.02, 1.12);
    for (const y of [-0.02, -0.085]) mk(geo.maskBar, L.mMask, head, 0, y, 0.0);
    mk(geo.maskPost, L.mMask, head, 0, -0.055, 0.205);
    for (const side of [1, -1]) {
      const lg = mk(geo.logo, L.mLogo, head, side * 0.181, 0.005, -0.01);
      lg.rotation.y = side * Math.PI / 2;
      lg.castShadow = false;
    }
    this.helmetParts = [...head.children];
    this.helmetOn = true;
    // arms (pivot at shoulder). index 0 = left (+x), 1 = right (-x)
    this.arms = [];
    for (const side of [1, -1]) {
      const sh = new THREE.Group();
      sh.position.set(side * 0.35, 0.58, 0);
      chest.add(sh);
      mk(geo.upperArm, L.mJersey, sh);
      const el = new THREE.Group();
      el.position.y = -0.33;
      sh.add(el);
      const fore = mk(geo.foreArm, L.mSkins[2], el);
      const hand = mk(geo.hand, L.mGlove, el, 0, -0.33, 0);
      this.arms.push({ sh, el, fore, hand });
    }
    // legs (pivot at hip)
    this.legs = [];
    for (const side of [1, -1]) {
      const hp = new THREE.Group();
      hp.position.set(side * 0.12, -0.04, 0);
      body.add(hp);
      mk(geo.thigh, L.mPants, hp);
      mk(geo.pantStripe, L.mPantStripe, hp, side * 0.112, -0.22, 0);
      const kn = new THREE.Group();
      kn.position.y = -0.45;
      hp.add(kn);
      mk(geo.shin, L.mSock, kn);
      mk(geo.shoe, L.mShoe, kn, 0, -0.45, 0);
      this.legs.push({ hp, kn });
    }
    this.phase = Math.random() * 6;
    this.celeKind = Math.floor(Math.random() * 5);
    this.celeOff = Math.random() * 3;
    this.num = -1;
    this.skin = -1;
    this.spinA = 0;
    this.lastState = "";
    this.stateT = 0;
  }

  setPlayer(rp) {
    if (!rp) return;
    if (rp.num !== this.num || rp.last !== this.lastName) {
      this.num = rp.num;
      this.lastName = rp.last;
      this.numFront.material = this.look.numberMat(rp.num);
      // last name over the number on the back
      this.numBack.material = this.look.backMat(rp.num, rp.last);
    }
    if (rp === this.rp) return;
    this.rp = rp;
    const look = lookOf(rp);
    if (look.skin !== this.skin) {
      this.skin = look.skin;
      for (const a of this.arms) a.fore.material = this.look.mSkins[look.skin];
      this.neck.material = this.look.mSkins[look.skin];
    }
    // his height and weight; the head keeps about the same size on everyone
    const { tall, wide } = bodyScale(look);
    this.root.scale.set(wide, tall, wide);
    const head = 1 + (tall - 1) * 0.4 + (wide - 1) * 0.25;
    this.head.scale.set(head / wide, head / tall, head / wide);
    const key = JSON.stringify([look, this.helmetOn], (k, v) => (k === "h" || k === "w" ? undefined : v));
    if (key !== this.faceKey) {
      this.faceKey = key;
      this.disposeFace();
      this.faceMesh = new THREE.Mesh(buildFace(look, this.helmetOn), this.look.mFace);
      this.head.add(this.faceMesh);
    }
  }

  // Takes the helmet off or puts it back on (shown at the next setPlayer with a new player object).
  setHelmet(on) {
    this.helmetOn = on;
    for (const m of this.helmetParts) m.visible = on;
  }
  disposeFace() {
    if (!this.faceMesh) return;
    this.head.remove(this.faceMesh);
    this.faceMesh.geometry.dispose();
    this.faceMesh = null;
  }

  // Pose the model from a body's state. dt in seconds.
  animate(b, dt, carrier) {
    // Legs follow how far he actually moved, not his velocity: a player pushing
    // into a pile keeps his velocity but goes nowhere, and used to run in place.
    let moved = 0;
    if (this.lastX != null && dt > 0) {
      const d = Math.hypot(b.x - this.lastX, b.z - this.lastZ);
      moved = d > 3 ? 0 : d / dt; // a jump of 3+ yards is a reset between plays
    }
    this.lastX = b.x; this.lastZ = b.z;
    if (dt > 0) this.moveSp = (this.moveSp ?? moved) + (Math.min(moved, 12) - (this.moveSp ?? moved)) * Math.min(1, dt * 12);
    const sp = Math.min(Math.hypot(b.vx, b.vz), this.moveSp ?? 0);
    // gait blend: walk reaches full stride by 2.5 yd/s, then it turns into a run
    const walk = Math.min(1, sp / 2.5);
    const run = Math.max(0, Math.min(1, (sp - 2.5) / 6.5));
    if (b.state !== this.lastState) { this.lastState = b.state; this.stateT = 0; }
    this.stateT += dt;
    // steps per second rise with speed, while each stride also gets longer (about 1.7 steps/s walking, 5 sprinting)
    this.phase += (3.6 + sp * 1.25) * Math.min(1, sp / 0.4) * dt;
    const ph = this.phase;
    const s = Math.sin(ph), c = Math.cos(ph);
    const [la, ra] = this.arms;
    const [ll, rl] = this.legs;
    // defaults: walk/run cycle. Hip: negative = thigh forward. A leg swings forward while its hip angle falls.
    const hipAmp = walk * 0.5 + run * 0.42;
    const swing = walk * 0.6 + run * 1.05; // knee lift as the leg swings through
    const kick = run * 0.55;               // heel kick behind a sprinter
    let bodyY = 0.98 - run * 0.07 + Math.abs(c) * (walk * 0.025 + run * 0.045);
    let pitch = walk * 0.06 + run * 0.3, roll = 0, yawExtra = 0;
    let lLeg = s * hipAmp, rLeg = -s * hipAmp;
    let lKnee = 0.1 + Math.max(0, -c) * swing + Math.max(0, s) * kick;
    let rKnee = 0.1 + Math.max(0, c) * swing + Math.max(0, -s) * kick;
    // arms swing against the legs, carried a little forward and bent to 90 degrees when running
    const armAmp = walk * 0.35 + run * 0.75;
    let lSh = -s * armAmp - run * 0.2, rSh = s * armAmp - run * 0.2;
    let lShZ = 0.1 + run * 0.06, rShZ = -0.1 - run * 0.06;
    let lEl = -(0.2 + walk * 0.15 + run * 1.15) - Math.max(0, s) * run * 0.35;
    let rEl = -(0.2 + walk * 0.15 + run * 1.15) - Math.max(0, -s) * run * 0.35;
    // shoulders turn with the arm swing
    let twist = -s * (walk * 0.08 + run * 0.14);
    let headPitch = 0;
    let rootY = 0, rootPitch = 0, rootRoll = 0;
    const idle = sp < 0.15;
    if (idle) { lLeg = 0.05; rLeg = -0.05; lKnee = rKnee = 0.12; lSh = rSh = 0.05; lEl = rEl = -0.35; pitch = 0.05; twist = 0; }
    const st = b.state;
    const lineman = b.pos === "OL" || b.pos === "DL";
    if (st === "stance") {
      if (lineman) {
        bodyY = 0.62; pitch = 1.15; lLeg = -1.5; rLeg = -0.9; lKnee = 1.9; rKnee = 1.5;
        rSh = -1.45; rEl = 0; lSh = -0.4; lEl = -1.2;
      } else if (b.slot === "QB" || b.slot === "H" || b.slot === "P" || b.slot === "K") {
        bodyY = 0.92; pitch = 0.25; lLeg = rLeg = -0.25; lKnee = rKnee = 0.45; lSh = rSh = -0.7; lEl = rEl = -0.8;
      } else {
        bodyY = 0.84; pitch = 0.5; lLeg = -0.6; rLeg = 0.1; lKnee = 0.9; rKnee = 0.5; lSh = -0.4; rSh = 0.3; lEl = rEl = -0.9;
      }
    } else if (b.anim === "block" || b.engaged) {
      pitch = 0.5; bodyY = 0.9; lSh = rSh = -1.35; lEl = rEl = -0.35; lShZ = 0.25; rShZ = -0.25;
      // feet keep driving only while the block is actually moving
      const drive = Math.min(1, (this.moveSp ?? 0) / 1.5) * 0.25;
      lLeg = -0.5 + Math.sin(this.stateT * 9) * drive; rLeg = -0.2 - Math.sin(this.stateT * 9) * drive; lKnee = 0.9; rKnee = 0.7;
    } else if (st === "throw") {
      const t = Math.min(1, this.stateT / 0.32);
      rSh = t < 0.35 ? -2.6 : -2.6 + (t - 0.35) / 0.65 * 2.3; rEl = t < 0.35 ? -1.4 : -0.4; rShZ = -0.2;
      lSh = -1.0; lEl = -0.8; pitch = 0.15 + t * 0.2; yawExtra = (0.4 - t * 0.6);
    } else if (st === "kick") {
      const t = Math.min(1, this.stateT / 0.35);
      rLeg = t < 0.3 ? 0.9 : 0.9 - (t - 0.3) / 0.7 * 2.6; rKnee = t < 0.3 ? 1.3 : 0.1;
      lLeg = 0.1; lKnee = 0.2; lSh = -0.9; rSh = 0.6; pitch = -0.1;
    } else if (st === "dive") {
      rootPitch = Math.min(1.35, this.stateT * 5); rootY = 0.18; lSh = rSh = -2.8; lEl = rEl = -0.1; lLeg = rLeg = 0.2; lKnee = rKnee = 0.2;
    } else if (st === "down") {
      // go down the way the hit sends him: a quick stumble, then the ground
      const back = (b.fall ?? 1) < 0;
      const t0 = Math.min(1, this.stateT * 2.6);
      const t = t0 * t0 * (3 - 2 * t0);
      rootPitch = (back ? -1.45 : 1.5) * t; rootY = 0.22 * t;
      pitch = 0; twist = 0;
      if (back) {
        // on his back: knees up, arms out to the sides
        lSh = rSh = -0.9; lEl = rEl = -0.6; lShZ = 0.7; rShZ = -0.7;
        lLeg = -0.6 * t; rLeg = -0.25 * t; lKnee = 1.1 * t; rKnee = 0.5 * t;
      } else {
        // face down: arms reaching out ahead, one leg trailing bent
        lSh = rSh = -2.5 * t - 0.4 * (1 - t); lEl = rEl = -0.3; lShZ = 0.25; rShZ = -0.25;
        lLeg = 0.1; rLeg = -0.15; lKnee = 0.25 + 0.5 * t; rKnee = 0.2;
      }
      if (carrier) { rSh = back ? -1.0 : -2.2; rEl = -1.8; rShZ = -0.05; }
    } else if (st === "jump") {
      const t = Math.min(1, this.stateT / 0.55);
      rootY = Math.sin(t * Math.PI) * 0.65; lSh = rSh = -2.9; lEl = rEl = -0.15; lLeg = -0.3; rLeg = 0.1; lKnee = rKnee = 0.6; pitch = 0;
    } else if (st === "juke") {
      roll = (b.jukeSide || 1) * 0.35; pitch = 0.3;
    } else if (st === "spin") {
      yawExtra = Math.min(1, this.stateT / 0.45) * Math.PI * 2;
    } else if (st === "stiff") {
      lSh = -1.55; lEl = 0; lShZ = 0.05;
    } else if (st === "stumble") {
      pitch = 0.6 + Math.sin(this.stateT * 12) * 0.1 * Math.min(1, (this.moveSp ?? 0) / 1.5); lSh = -1.8; rSh = 0.8; bodyY = 0.85;
    } else if (st === "celebrate") {
      // each player has his own celebration and his own timing, and switches to another every few seconds
      const T = this.stateT + this.celeOff;
      const kind = (this.celeKind + Math.floor(T / 3.2)) % 5;
      twist = 0; headPitch = 0;
      lLeg = 0.05; rLeg = -0.05; lKnee = rKnee = 0.15; lShZ = 0.15; rShZ = -0.15; pitch = 0;
      if (kind === 0) {
        // jumping with both arms up: crouch, spring up, land soft
        const t = (T * 1.15) % 1;
        const air = t > 0.3 && t < 0.75 ? Math.sin((t - 0.3) / 0.45 * Math.PI) : 0;
        const crouch = t <= 0.3 ? Math.sin(t / 0.3 * Math.PI) : t >= 0.75 ? Math.sin((t - 0.75) / 0.25 * Math.PI) * 0.7 : 0;
        rootY = air * 0.42;
        bodyY = 0.98 - crouch * 0.16;
        lLeg = rLeg = -crouch * 0.6 + air * 0.15; lKnee = rKnee = 0.15 + crouch * 1.1 + air * 0.35;
        lSh = rSh = -2.75 + crouch * 0.9; lEl = rEl = -0.25 - crouch * 0.5; lShZ = 0.3; rShZ = -0.3;
        pitch = crouch * 0.35 - air * 0.1; headPitch = -air * 0.25;
      } else if (kind === 1) {
        // fist pumps with one arm, little hops
        const pump = Math.sin(T * 7);
        const hop = Math.max(0, Math.sin(T * 7));
        rootY = hop * 0.08;
        lKnee = rKnee = 0.2 + (1 - hop) * 0.25; lLeg = rLeg = -(1 - hop) * 0.12; bodyY = 0.96 - (1 - hop) * 0.04;
        rSh = -2.35 - pump * 0.45; rEl = -1.1 + pump * 0.85; rShZ = -0.2;
        lSh = -0.6 - pump * 0.3; lEl = -1.5; pitch = 0.08; headPitch = -0.15;
      } else if (kind === 2) {
        // waving both arms overhead, swaying side to side
        const sway = Math.sin(T * 3);
        roll = sway * 0.12; yawExtra = sway * 0.15;
        lSh = rSh = -2.8; lEl = rEl = -0.35;
        lShZ = 0.35 + sway * 0.3; rShZ = -0.35 + sway * 0.3;
        lLeg = sway * 0.12; rLeg = -sway * 0.12; headPitch = -0.2;
      } else if (kind === 3) {
        // pointing to the sky, head back, a slow bounce
        const b2 = Math.sin(T * 3.2);
        bodyY = 0.96 + b2 * 0.02; lKnee = rKnee = 0.2 - b2 * 0.08;
        rSh = -3.0; rEl = -0.05; rShZ = -0.1;
        lSh = -0.35; lEl = -0.4; lShZ = 0.2; headPitch = -0.45; pitch = -0.12;
      } else {
        // clapping and bouncing on the legs
        const clap = Math.abs(Math.sin(T * 8));
        const bounce = Math.abs(Math.sin(T * 4));
        bodyY = 0.95 - bounce * 0.05; lKnee = rKnee = 0.25 + bounce * 0.35; lLeg = rLeg = -bounce * 0.18;
        lSh = rSh = -1.45; lEl = rEl = -0.45;
        lShZ = -0.05 - (1 - clap) * 0.3 + clap * 0.3; rShZ = 0.05 + (1 - clap) * 0.3 - clap * 0.3;
        pitch = 0.12;
      }
    } else if (st === "dump") {
      // holding the cooler up over the coach's head
      lSh = rSh = -2.85; lEl = rEl = -0.3; lShZ = 0.18; rShZ = -0.18; pitch = -0.12;
    } else if (st === "soaked") {
      // just got the Gatorade: hunched, arms up over the head
      pitch = 0.55; bodyY = 0.9; lSh = rSh = -2.5; lEl = rEl = -1.7; lShZ = 0.3; rShZ = -0.3;
    } else if (st === "dejected") {
      // lost the game: head down, shoulders slumped, arms hanging loose with a small swing as he walks off
      pitch = 0.28; headPitch = 0.4; lSh = -s * 0.2 * walk + 0.05; rSh = s * 0.2 * walk + 0.05; lEl = rEl = -0.18; lShZ = 0.05; rShZ = -0.05;
      twist *= 0.5;
    } else if (st === "signal") {
      // an official's touchdown signal: both arms straight up
      lSh = rSh = -3.05; lEl = rEl = 0; lShZ = 0.06; rShZ = -0.06; pitch = 0;
    } else if (st === "kneel") {
      bodyY = 0.55; lLeg = -1.4; lKnee = 1.5; rLeg = 0.2; rKnee = 1.9; pitch = 0.1;
    }
    if (!(st === "ok" || st === "juke" || st === "stiff" || st === "stumble" || st === "dejected") || b.anim === "block" || b.engaged) twist = 0;
    if (carrier && st !== "throw" && st !== "down" && st !== "dive") { rSh = -0.45; rEl = -1.9; rShZ = -0.05; }
    if (b.slot === "QB" && b.hasBall && st === "ok" && !carrier) { rSh = -0.9; rEl = -1.6; lSh = -0.8; lEl = -1.4; }
    // apply
    const k = Math.min(1, dt * 14);
    const L = (o, v) => o + (v - o) * k;
    this.body.position.y = L(this.body.position.y, bodyY);
    this.body.rotation.x = L(this.body.rotation.x, pitch * 0.55);
    this.chest.rotation.x = L(this.chest.rotation.x, pitch * 0.45);
    this.chest.rotation.z = L(this.chest.rotation.z, roll);
    this.chest.rotation.y = L(this.chest.rotation.y, twist);
    this.head.rotation.y = L(this.head.rotation.y, -twist * 0.8);
    this.head.rotation.x = L(this.head.rotation.x, headPitch);
    la.sh.rotation.x = L(la.sh.rotation.x, lSh); ra.sh.rotation.x = L(ra.sh.rotation.x, rSh);
    la.sh.rotation.z = L(la.sh.rotation.z, lShZ); ra.sh.rotation.z = L(ra.sh.rotation.z, rShZ);
    la.el.rotation.x = L(la.el.rotation.x, lEl); ra.el.rotation.x = L(ra.el.rotation.x, rEl);
    ll.hp.rotation.x = L(ll.hp.rotation.x, lLeg); rl.hp.rotation.x = L(rl.hp.rotation.x, rLeg);
    ll.kn.rotation.x = L(ll.kn.rotation.x, lKnee); rl.kn.rotation.x = L(rl.kn.rotation.x, rKnee);
    this.rootY = L(this.rootY || 0, rootY);
    this.rootPitch = L(this.rootPitch || 0, rootPitch);
    this.rootRoll = rootRoll;
    this.yawExtra = st === "spin" ? yawExtra : L(this.yawExtra || 0, yawExtra);
  }
}
