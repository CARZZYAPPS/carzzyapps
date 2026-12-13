// Low-poly animated football players built from primitives. Local +z is the facing direction.
import * as THREE from "three";
import { numberTexture, contrastText } from "./textures.js";

const SKIN = ["#f1c9a5", "#e0ac83", "#c68e63", "#a46b45", "#7a4b2e", "#5a3a26"];

const geo = {
  torso: new THREE.BoxGeometry(0.5, 0.58, 0.3),
  pads: new THREE.BoxGeometry(0.76, 0.2, 0.42),
  helmet: new THREE.SphereGeometry(0.175, 14, 10),
  mask: new THREE.BoxGeometry(0.22, 0.12, 0.05),
  upperArm: new THREE.BoxGeometry(0.14, 0.34, 0.15),
  foreArm: new THREE.BoxGeometry(0.12, 0.32, 0.12),
  hand: new THREE.BoxGeometry(0.1, 0.1, 0.1),
  thigh: new THREE.BoxGeometry(0.2, 0.46, 0.23),
  shin: new THREE.BoxGeometry(0.16, 0.44, 0.17),
  shoe: new THREE.BoxGeometry(0.15, 0.08, 0.28),
  hips: new THREE.BoxGeometry(0.44, 0.2, 0.28),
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
    this.mHelmet = std(team.primary, 0.28, 0.35);
    this.mMask = std("#9aa1a8", 0.4, 0.6);
    this.mSock = std(home ? team.primary : team.primary, 0.9);
    this.mShoe = std("#111", 0.6);
    this.mGlove = std(home ? team.secondary : team.primary, 0.7);
    this.mSkins = SKIN.map((s) => std(s, 0.8));
    this.numMats = new Map();
  }
  numberMat(num) {
    if (!this.numMats.has(num)) {
      const t = numberTexture(num, this.jersey, this.numFg, this.numOutline);
      this.numMats.set(num, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
    }
    return this.numMats.get(num);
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
    this.torsoMats = [L.mJersey, L.mJersey, L.mJersey, L.mJersey, L.mJersey, L.mJersey];
    this.torso = mk(geo.torso, this.torsoMats, chest, 0, 0.3, 0);
    this.pads = mk(geo.pads, L.mJersey, chest, 0, 0.62, 0);
    mk(geo.neck, L.mSkins[2], chest, 0, 0.75, 0);
    const head = new THREE.Group();
    head.position.y = 0.92;
    chest.add(head);
    this.head = head;
    this.helmet = mk(geo.helmet, L.mHelmet, head, 0, 0, 0);
    this.helmet.scale.set(1, 1.02, 1.12);
    mk(geo.mask, L.mMask, head, 0, -0.05, 0.17);
    // arms (pivot at shoulder). index 0 = left (+x), 1 = right (-x)
    this.arms = [];
    for (const side of [1, -1]) {
      const sh = new THREE.Group();
      sh.position.set(side * 0.36, 0.6, 0);
      chest.add(sh);
      mk(geo.upperArm, L.mJersey, sh);
      const el = new THREE.Group();
      el.position.y = -0.33;
      sh.add(el);
      const fore = mk(geo.foreArm, L.mSkins[2], el);
      const hand = mk(geo.hand, L.mGlove, el, 0, -0.34, 0);
      this.arms.push({ sh, el, fore, hand });
    }
    // legs (pivot at hip)
    this.legs = [];
    for (const side of [1, -1]) {
      const hp = new THREE.Group();
      hp.position.set(side * 0.12, -0.04, 0);
      body.add(hp);
      mk(geo.thigh, L.mPants, hp);
      const kn = new THREE.Group();
      kn.position.y = -0.45;
      hp.add(kn);
      mk(geo.shin, L.mSock, kn);
      mk(geo.shoe, L.mShoe, kn, 0, -0.45, 0);
      this.legs.push({ hp, kn });
    }
    this.phase = Math.random() * 6;
    this.num = -1;
    this.skin = -1;
    this.spinA = 0;
    this.lastState = "";
    this.stateT = 0;
  }

  setPlayer(rp) {
    if (!rp) return;
    if (rp.num !== this.num) {
      this.num = rp.num;
      const m = this.look.numberMat(rp.num);
      this.torso.material = [this.look.mJersey, this.look.mJersey, this.look.mJersey, this.look.mJersey, m, m];
    }
    const sk = hashSkin(rp.id);
    if (sk !== this.skin) {
      this.skin = sk;
      for (const a of this.arms) a.fore.material = this.look.mSkins[sk];
    }
    // linemen are bigger
    const big = rp.pos === "OL" || rp.pos === "DL" ? 1.12 : rp.pos === "TE" || rp.pos === "LB" ? 1.05 : rp.pos === "K" || rp.pos === "P" ? 0.94 : 1;
    this.root.scale.set(big, 1 + (big - 1) * 0.3, big);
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
    const run = Math.min(1, sp / 8.5);
    if (b.state !== this.lastState) { this.lastState = b.state; this.stateT = 0; }
    this.stateT += dt;
    this.phase += sp * dt * 2.35;
    const ph = this.phase;
    const s = Math.sin(ph), c = Math.cos(ph);
    const [la, ra] = this.arms;
    const [ll, rl] = this.legs;
    // defaults: running cycle
    let bodyY = 0.98 - run * 0.06 + Math.abs(c) * 0.05 * run;
    let pitch = run * 0.28, roll = 0, yawExtra = 0;
    let lLeg = s * 0.85 * run, rLeg = -s * 0.85 * run;
    let lKnee = 0.15 + Math.max(0, -s) * 1.2 * run, rKnee = 0.15 + Math.max(0, s) * 1.2 * run;
    let lSh = -s * 0.9 * run, rSh = s * 0.9 * run, lShZ = 0.12, rShZ = -0.12;
    let lEl = -0.5 - run * 0.7, rEl = -0.5 - run * 0.7;
    let rootY = 0, rootPitch = 0, rootRoll = 0;
    const idle = run < 0.05;
    if (idle) { lLeg = 0.05; rLeg = -0.05; lKnee = rKnee = 0.12; lSh = rSh = 0.05; lEl = rEl = -0.35; pitch = 0.05; }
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
      lLeg = -0.5 + Math.sin(this.stateT * 9) * 0.25; rLeg = -0.2 - Math.sin(this.stateT * 9) * 0.25; lKnee = 0.9; rKnee = 0.7;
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
      const t = Math.min(1, this.stateT * 4);
      rootPitch = (b.idx % 2 ? 1.5 : -1.45) * t; rootY = 0.22 * t; lSh = -0.6; rSh = 0.3; lEl = rEl = -0.4;
      lLeg = 0.1; rLeg = -0.2; lKnee = 0.4; rKnee = 0.2; pitch = 0;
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
      pitch = 0.6 + Math.sin(this.stateT * 12) * 0.1; lSh = -1.8; rSh = 0.8; bodyY = 0.85;
    } else if (st === "celebrate") {
      rootY = Math.abs(Math.sin(this.stateT * 6)) * 0.35; lSh = rSh = -2.9 + Math.sin(this.stateT * 12) * 0.2; lEl = rEl = -0.2; pitch = -0.1;
    } else if (st === "kneel") {
      bodyY = 0.55; lLeg = -1.4; lKnee = 1.5; rLeg = 0.2; rKnee = 1.9; pitch = 0.1;
    }
    if (carrier && st !== "throw" && st !== "down" && st !== "dive") { rSh = -0.45; rEl = -1.9; rShZ = -0.05; }
    if (b.slot === "QB" && b.hasBall && st === "ok" && !carrier) { rSh = -0.9; rEl = -1.6; lSh = -0.8; lEl = -1.4; }
    // apply
    const k = Math.min(1, dt * 14);
    const L = (o, v) => o + (v - o) * k;
    this.body.position.y = L(this.body.position.y, bodyY);
    this.body.rotation.x = L(this.body.rotation.x, pitch * 0.55);
    this.chest.rotation.x = L(this.chest.rotation.x, pitch * 0.45);
    this.chest.rotation.z = L(this.chest.rotation.z, roll);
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

function hashSkin(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) >>> 0;
  return h % SKIN.length;
}
