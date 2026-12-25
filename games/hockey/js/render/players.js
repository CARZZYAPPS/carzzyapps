// Animated hockey players, goalies and the referee. The legs skate (the planted foot stays on the ice), and the
// arms reach for wherever the stick is, so shots, passes and pokes only have to say where the stick goes.
import * as THREE from "three";
import { DEKE_TIME } from "../engine/data.js";
import { SKIN_TONES, lookOf, bodyScale } from "../../../football/js/engine/looks.js";
import { BONES, joints } from "../../../football/js/render/body.js";
import { buildFace } from "../../../football/js/render/face.js";
import { recolor, shareAttributes } from "../../../football/js/render/mesh.js";
import { contrastText } from "../../../football/js/render/textures.js";
import { jerseyGeometry, gearGeometry, helmetGeometry, visorGeometry, stickGeometry, PARTS, STICK } from "./body.js";
import { jerseyTexture, refereeStripes } from "./textures.js";

const lum = (a) => new THREE.Color(a).getHSL({}).l;
const far = (a, b) => { const p = new THREE.Color(a), q = new THREE.Color(b); return Math.abs(p.r - q.r) + Math.abs(p.g - q.g) + Math.abs(p.b - q.b); };
const WHITE = "#f2f4f6", BLACK = "#15171a";
const shapes = new Map();
const shape = (k, make) => { if (!shapes.has(k)) shapes.set(k, make()); return shapes.get(k); };
const ROUGH = { skin: 0.62, pants: 0.7, stripe: 0.6, sock: 0.9, band: 0.75, boot: 0.35, steel: 0.2, glove: 0.55, palm: 0.75, pad: 0.6, trim: 0.55 };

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
    this.mGear = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, roughnessMap: rt, metalness: 1, metalnessMap: rt, envMap: env, envMapIntensity: 0.55 });
    this.mFace = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, envMap: env, envMapIntensity: 0.4 });
    this.mHelmet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.05, envMap: env, envMapIntensity: 0.9 });
    this.mStick = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, envMap: env, envMapIntensity: 0.6 });
    this.mVisor = new THREE.MeshStandardMaterial({ color: "#cfe3f2", opacity: 0.22, transparent: true, roughness: 0.05, metalness: 0.5, envMap: env, envMapIntensity: 1.4, side: THREE.DoubleSide, depthWrite: false });
    this.helmets = [helmetGeometry(false, this.helmetC), helmetGeometry(true, this.helmetC)];
    this.sticks = [stickGeometry(false, [ref ? "#444" : dark, WHITE, "#1b1d20"]), stickGeometry(true, [pad, BLACK, WHITE])];
    this.visor = visorGeometry();
    this.shirts = new Map(); this.geos = new Map(); this.faces = new Map();
  }
  shirt(p) {
    const k = this.ref ? "ref" : `${p.num}|${p.last}`;
    if (!this.shirts.has(k)) this.shirts.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, envMap: this.env, envMapIntensity: 0.35, map: jerseyTexture({ ...this.jersey, num: this.ref ? null : p.num, name: p.last, W: this.texW }) }));
    return this.shirts.get(k);
  }
  jerseyGeo(g) { const k = "j" + g; if (!this.geos.has(k)) this.geos.set(k, shape(k + this.detail, () => jerseyGeometry(g, this.detail)).clone()); return this.geos.get(k); }
  gearGeo(g, goalie, skin) {
    const k = `g${g}${goalie}`, id = k + skin;
    if (!this.geos.has(id)) {
      const base = shape(k + this.detail, () => gearGeometry(g, goalie, this.detail));
      this.geos.set(id, recolor(shareAttributes(base), base, PARTS.map((p) => (p === "skin" ? skin : this.colors[p]))));
    }
    return this.geos.get(id);
  }
  faceGeo(look, bare = false) {
    const k = [bare, look.skin, look.face, look.hair, look.beard, look.hairC, look.eyeC, look.nose, look.mouth, look.brow, look.eyes, look.ears, look.marks].join();
    if (!this.faces.has(k)) this.faces.set(k, buildFace({ ...look, eyeblack: 0 }, !bare, this.hi));
    return this.faces.get(k);
  }
  // Makes what a player needs before he comes on, so the game doesn't stutter then.
  prepare(p) { const l = lookOf(p), g = buildOf(p, l); this.faceGeo(l); this.shirt(p); this.jerseyGeo(g); this.gearGeo(g, p.pos === "G", SKIN_TONES[l.skin]); }
  dispose() {
    for (const o of [...Object.values(this).flat(), ...this.shirts.values(), ...this.geos.values(), ...this.faces.values()]) {
      if (o?.isMaterial) { o.map?.dispose(); o.roughnessMap?.dispose(); o.dispose(); }
      if (o?.isBufferGeometry) o.dispose();
    }
  }
}
const buildOf = (p, look) => (p.pos === "G" ? 1.2 : Math.round(Math.min(1.25, Math.max(0.95, bodyScale(look).girth + 0.05)) / 0.05) * 0.05).toFixed(2) * 1;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const t1 = V(), t2 = V(), t3 = V(), e1 = V(), e2 = V(), e3 = V(), f1 = V(), f2 = V(), f3 = V(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), inv = new THREE.Matrix4(), q1 = new THREE.Quaternion();
const UPPER = 0.33, FORE = 0.36;

export class PlayerModel {
  constructor(look, shadows) {
    this.look = look; this.shadows = shadows;
    const root = this.root = new THREE.Group();
    const bone = (parent) => { const b = new THREE.Bone(); parent.add(b); return b; };
    this.body = bone(root); this.chest = bone(this.body); this.head = bone(this.chest);
    this.arms = [0, 1].map(() => { const sh = bone(this.chest); return { sh, el: bone(sh) }; });
    this.legs = [0, 1].map(() => { const hp = bone(this.body); return { hp, kn: bone(hp) }; });
    const [l, r] = this.arms, [ll, rl] = this.legs, b = this.bones = [];
    b[BONES.body] = this.body; b[BONES.chest] = this.chest; b[BONES.head] = this.head;
    b[BONES.shL] = l.sh; b[BONES.elL] = l.el; b[BONES.shR] = r.sh; b[BONES.elR] = r.el;
    b[BONES.hpL] = ll.hp; b[BONES.knL] = ll.kn; b[BONES.hpR] = rl.hp; b[BONES.knR] = rl.kn;
    const skinned = (mat) => { const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mat); m.castShadow = shadows; m.boundingSphere = new THREE.Sphere(V(0, 1.1, 0), 2.4); root.add(m); return m; };
    this.gear = skinned(look.mGear); this.jersey = skinned(look.mGear);
    this.helmet = new THREE.Mesh(look.helmets[0], look.mHelmet); this.helmet.castShadow = shadows;
    this.visor = new THREE.Mesh(look.visor, look.mVisor);
    this.face = new THREE.Mesh(new THREE.BufferGeometry(), look.mFace);
    this.head.add(this.helmet, this.visor, this.face);
    this.stick = new THREE.Mesh(look.sticks[0], look.mStick); this.stick.castShadow = shadows;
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
      this.arms.forEach((a, i) => { a.sh.position.set(i ? -J.sh[0] : J.sh[0], J.sh[1], J.sh[2]); a.el.position.set(...J.el); });
      this.legs.forEach((k, i) => { k.hp.position.set(i ? -J.hp[0] : J.hp[0], J.hp[1], J.hp[2]); k.kn.position.set(...J.kn); });
      const at = (b) => (b === this.root ? V() : at(b.parent).add(b.position));
      this.skeleton?.dispose();
      this.skeleton = new THREE.Skeleton(this.bones, this.bones.map((b) => { const v = at(b); return new THREE.Matrix4().makeTranslation(-v.x, -v.y, -v.z); }));
      for (const m of [this.gear, this.jersey]) m.bind(this.skeleton, new THREE.Matrix4());
      this.jersey.geometry = this.look.jerseyGeo(g);
    }
    this.gear.geometry = this.look.gearGeo(g, goalie, SKIN_TONES[look.skin]);
    this.jersey.material = this.look.shirt(p);
    this.face.geometry = this.look.faceGeo(look, this.bare);
    this.helmet.geometry = this.look.helmets[goalie ? 1 : 0];
    this.visor.visible = !goalie && !this.bare;
    this.stick.geometry = this.look.sticks[goalie ? 1 : 0];
    this.stick.visible = !this.look.ref;
  }
  // The look editor shows him with and without a helmet.
  setHelmet(on) { this.bare = !on; this.helmet.visible = on; this.p = null; }
  dispose() { this.skeleton?.dispose(); }

  // b: a body from the match (or a snapshot of one); has: he has the puck.
  animate(b, dt, { has = false, time = 0, pre = false, celebrate = false } = {}) {
    const cos = Math.cos(b.face), sin = Math.sin(b.face);
    const fwd = b.vx * sin + b.vz * cos, side = b.vx * cos - b.vz * sin, sp = Math.hypot(b.vx, b.vz);
    const P = { bodyY: 0, pitch: 0.42, roll: 0, twist: 0, headX: -0.32, headY: 0, rx: 0, ry: 0 };
    // turning hard: lean into it
    const turn = dt > 0 ? THREE.MathUtils.clamp(((b.face - (this.lastFace ?? b.face) + Math.PI * 3) % (Math.PI * 2) - Math.PI) / dt, -5, 5) : 0;
    this.lastFace = b.face;
    this.lean += ((turn * Math.min(1, sp / 7) * 0.09) - this.lean) * Math.min(1, dt * 7);
    this.speed += (sp - this.speed) * Math.min(1, dt * 8);
    const accel = dt > 0 ? (sp - (this.lastSp ?? sp)) / dt : 0; this.lastSp = sp;
    this.push = (this.push ?? 0) + (((b.sprint && sp > 1 || accel > 2 ? 1 : sp > 3 ? 0.45 : 0.15) * (b.wind >= 0 ? 0.2 : 1)) - (this.push ?? 0)) * Math.min(1, dt * 5);
    const w = this.push * Math.min(1, sp / 1.5);
    this.phase += (4.2 + sp * 0.42) * dt * (sp > 0.4 ? 1 : 0);
    const s = Math.sin(this.phase), hand = b.p?.hand === "R" || this.p?.hand === "R" ? -1 : 1;
    // a stride: one leg pushes out and back while the other glides under him
    const crouch = b.k === 5 && this.goalie ? 0.62 : 0.42 + Math.min(1, sp / 8) * 0.22;
    const leg = (k) => { const p = Math.max(0, k) * w; return { x: -crouch * 1.15 + p * 1.0, z: 0.09 + p * 0.42, kn: crouch * 1.3 - p * 0.7 }; };
    let L = leg(s), R = leg(-s);
    P.pitch += Math.min(1, sp / 8) * 0.22 - (fwd < -1 ? 0.18 : 0);
    P.twist = s * w * 0.13; P.roll = -s * w * 0.06;
    // where the stick is: blade on the ice in front, butt by the far hip
    const blade = t1.set(hand * 0.24, 0.0, 0.92), butt = t2.set(-hand * 0.24, 1.02, 0.3);
    if (has && sp > 1) blade.x += Math.sin(time * 9 + (b.i || 0)) * 0.05;
    if (b.dekeT > 0) { const k = Math.sin((1 - b.dekeT / DEKE_TIME) * Math.PI) * b.dekeDir; blade.x += k * 0.95; P.roll -= k * 0.42; butt.x += k * 0.25; }
    const a = b.act, k = a ? a.t : 0;
    let quick = 14;
    if (b.wind >= 0) {              // winding up
      const u = Math.min(1, b.wind * 1.6);
      blade.set(hand * (0.3 + 0.6 * u), 1.15 * u, 0.7 - 1.25 * u); butt.set(-hand * 0.1, 1.15, 0.35); P.twist = -hand * 0.55 * u; P.headY = hand * 0.5 * u;
    } else if (a?.k === "slap" || a?.k === "wrist") {
      const u = Math.min(1, k / 0.12), f = Math.max(0, Math.min(1, (k - 0.1) / 0.2)), big = a.k === "slap" ? 1 : 0.6;
      blade.set(hand * (0.25 - 0.75 * f), 0.05 + 1.05 * f * big, 0.6 + 0.6 * u + 0.1 * f); butt.set(-hand * 0.15, 1.05 + 0.08 * f, 0.35); P.twist = hand * 0.45 * u * big; P.pitch += 0.12 * u; quick = 30;
      if (hand > 0) R = { x: -0.1 + 0.4 * u, z: 0.18, kn: 0.7 }; else L = { x: -0.1 + 0.4 * u, z: 0.18, kn: 0.7 };
    } else if (a?.k === "pass") { const u = Math.sin(Math.min(1, k / 0.35) * Math.PI); blade.z += 0.3 * u; blade.x -= hand * 0.35 * u; blade.y += 0.18 * u; quick = 25; }
    else if (a?.k === "poke") { const u = Math.sin(Math.min(1, k / 0.4) * Math.PI); blade.z += 0.6 * u; blade.x *= 1 - u * 0.6; butt.z += 0.42 * u; butt.y -= 0.12 * u; P.pitch += 0.28 * u; quick = 25; }
    else if (a?.k === "check") { const u = Math.sin(Math.min(1, k / 0.4) * Math.PI); P.pitch += 0.3 * u; P.roll += 0.35 * u * hand; P.twist = hand * 0.5 * u; blade.set(hand * 0.7, 0.35, 0.65); butt.set(-hand * 0.3, 1.15, 0.45); }
    else if (a?.k === "cheer" && k > 0 || celebrate) {
      const u = time * 7 + (b.i || 0);
      blade.set(hand * 0.55, 2.55 + Math.sin(u) * 0.12, 0.35); butt.set(hand * 0.3, 1.5 + Math.sin(u) * 0.12, 0.42); P.pitch = 0.02; P.headX = -0.25; P.single = true;
      P.wave = -2.7 + Math.sin(u) * 0.25; L = { x: -0.3, z: 0.14, kn: 0.5 }; R = { x: -0.25, z: 0.14, kn: 0.5 };
      P.hop = Math.abs(Math.sin(u * 0.5)) * 0.1;
    }
    if (pre) { P.pitch += 0.16; blade.x *= 0.5; }
    if (b.blockT > 0) { P.pitch += 0.1; L = { x: -1.5, z: 0.35, kn: 2.0 }; R = { x: -0.4, z: 0.4, kn: 1.9 }; blade.set(hand * 0.9, 0, 0.55); butt.set(-hand * 0.1, 0.75, 0.35); }
    if (this.goalie) {
      // stick across the crease, glove out, pads square
      blade.set(-0.12, 0, 0.75); butt.set(-0.42, 1.0, 0.36); P.pitch = 0.5; P.headX = -0.42; P.single = true; P.hand = -1; P.glove = [0.52, 0.95, 0.38];
      const shuffle = Math.sin(time * 14) * Math.min(1, Math.abs(side) / 3) * 0.16;
      L = { x: -0.75, z: 0.2 + shuffle, kn: 0.86 }; R = { x: -0.75, z: 0.2 - shuffle, kn: 0.86 };
      if (a?.k === "save") {
        const u = Math.min(1, k / 0.1) * (k > 0.55 ? Math.max(0.3, 1 - (k - 0.55) / 0.2) : 1), off = THREE.MathUtils.clamp(a.off || 0, -1, 1);
        quick = 32;
        if (a.hi && off > 0) { P.glove = [0.55 + off * 0.35, 1.25, 0.4]; P.roll = -off * 0.4 * u; }
        else if (a.hi) { blade.set(-0.75, 0.5, 0.5); butt.set(-0.5 + off * 0.35, 1.25, 0.42); P.roll = -off * 0.4 * u; }
        else P.fly = u;           // butterfly
        P.slide = off * 0.35 * u;
      }
      if (a?.k === "poke") { blade.z = 1.5; blade.y = 0; butt.z = 0.75; P.pitch = 0.85; quick = 26; }
      if (has) { P.glove = [0.2, 1.05, 0.42]; P.fly = b.holdHigh ? 0 : 0.8; }
    }
    if (b.down > 0) {               // knocked over
      if (!this.wasDown) { this.wasDown = true; this.fallT = 0; const rel = (b.fell ?? 0) - b.face; this.fallDir = [Math.cos(rel), Math.sin(rel)]; }
      this.fallT += dt;
      const u = Math.min(1, this.fallT / 0.28) * (b.down < 0.35 ? b.down / 0.35 : 1);
      P.rx = this.fallDir[0] * 1.45 * u; P.rz = -this.fallDir[1] * 1.45 * u; P.lift = 0.2 * u;
      P.pitch = 0.1; blade.set(hand * 0.8, 0.9, 0.7); butt.set(-hand * 0.2, 1.3, 0.45); L = { x: -0.5, z: 0.3, kn: 0.9 }; R = { x: 0.1, z: 0.2, kn: 0.5 };
    } else this.wasDown = false;
    if (this.look.ref) { P.pitch = 0.18; P.headX = -0.1; P.noStick = true; }
    this.apply(P, L, R, blade, butt, hand, dt, quick);
  }

  apply(P, L, R, blade, butt, hand, dt, quick) {
    const k = 1 - Math.exp(-dt * 13), kq = 1 - Math.exp(-dt * quick), S = this.pose;
    const go = (n, v, r = k) => (S[n] = S[n] === undefined ? v : S[n] + (v - S[n]) * r);
    const fly = go("fly", P.fly || 0, kq);
    const lx = go("lx", L.x), lz = go("lz", L.z), lk = go("lk", L.kn), rx = go("rx", R.x), rz = go("rz", R.z), rk = go("rk", R.kn);
    const [ll, rl] = this.legs, tilt = go("pitch", P.pitch);
    this.body.rotation.set(tilt * 0.35, 0, 0);
    // butterfly: knees together on the ice, lower legs out flat to the sides
    const mix = THREE.MathUtils.lerp;
    ll.hp.rotation.set(mix(lx, -0.35, fly) - tilt * 0.35, 0, mix(lz, 0.1, fly)); rl.hp.rotation.set(mix(rx, -0.35, fly) - tilt * 0.35, 0, -mix(rz, 0.1, fly));
    ll.kn.rotation.set(mix(lk, 0.25, fly), mix(0, 0.2, fly), mix(-lz * 0.45, 1.35, fly)); rl.kn.rotation.set(mix(rk, 0.25, fly), -mix(0, 0.2, fly), -mix(-rz * 0.45, 1.35, fly));
    // stand on whichever foot reaches lower
    const drop = (x, z, kn) => 0.45 * Math.cos(x) * Math.cos(z) + 0.485 * Math.cos(x + kn);
    this.body.position.y = 0.04 + mix(Math.max(drop(lx, lz, lk), drop(rx, rz, rk)), 0.53, fly);
    this.chest.rotation.set(tilt * 0.65, go("twist", P.twist, kq), go("roll", P.roll) + 0);
    this.head.rotation.set(go("hx", P.headX) - tilt * 0.25, go("hy", P.headY) - this.chest.rotation.y * 0.7, 0);
    // whole-body tilt: leaning into turns, or falling
    const r = this.root;
    r.rotation.order = "YXZ";
    r.rotation.x = go("frx", P.rx, kq); r.rotation.z = go("frz", P.rz || 0, kq) - this.lean;
    r.position.y = go("lift", P.lift || 0, kq) + (P.hop || 0);
    this.inner = go("slide", P.slide || 0, kq);
    this.blade.lerp(blade, kq); this.butt.lerp(butt, kq);
    if (this.blade.y < 0) this.blade.y = 0;
    // the stick
    const dir = e1.copy(this.blade).sub(this.butt), len = dir.length();
    dir.divideScalar(len || 1);
    f3.set(dir.x, 0, dir.z); if (f3.lengthSq() < 0.01) f3.set(0, 0, 1);
    f3.addScaledVector(dir, -f3.dot(dir)).normalize();
    f2.copy(dir).negate(); f1.crossVectors(f2, f3);
    m1.makeBasis(f1, f2, f3);
    this.stick.quaternion.setFromRotationMatrix(m1);
    // the blade end sits right on its spot; the butt slides through the top hand
    this.stick.position.copy(this.blade).addScaledVector(dir, -STICK * 0.985);
    // arms reach for it (or swing, for the referee)
    this.body.updateMatrix(); this.chest.updateMatrix();
    inv.multiplyMatrices(this.body.matrix, this.chest.matrix).invert();
    const top = t1.copy(this.stick.position).addScaledVector(dir, 0.1), low = t2.copy(this.stick.position).addScaledVector(dir, 0.55);
    // top hand on the side away from the blade
    const [la, ra] = this.arms;
    if (P.noStick) { la.sh.rotation.set(-0.2 + P.twist, 0, 0.12); ra.sh.rotation.set(-0.2 - P.twist, 0, -0.12); la.el.rotation.set(-0.5, 0, 0); ra.el.rotation.set(-0.5, 0, 0); if (this.drop) { ra.sh.rotation.set(-1.1, 0, 0.2); ra.el.rotation.x = -0.25; } return; }
    const one = P.single, h = P.hand ?? hand;
    if (one) {
      const near = this.goalie ? t2.copy(this.stick.position).addScaledVector(dir, 0.6) : top;
      const [holds, free] = h > 0 ? [la, ra] : [ra, la];
      this.reach(holds, near, h);
      const g = P.glove || S.glove;
      if (P.glove) this.reach(free, t3.set(go("gx", P.glove[0], kq), go("gy", P.glove[1], kq), go("gz", P.glove[2], kq)), -h);
      else { free.sh.rotation.set(P.wave ?? -0.4, 0, -h * -0.25 * -1); free.el.rotation.set(-0.5, 0, 0); }
      void g;
    } else {
      this.reach(hand > 0 ? la : ra, low, hand);
      this.reach(hand > 0 ? ra : la, top, -hand);
    }
  }

  // Bends one arm so the hand gets to a point (in the player's own space). side: 1 left, -1 right.
  reach(arm, point, side) {
    const t = t3.copy(point).applyMatrix4(inv).sub(arm.sh.position);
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
    f2.set(side * 0.75, -0.55, -0.5); f2.addScaledVector(t, -f2.dot(t)).normalize(); f3.crossVectors(t, f2);
    m1.makeBasis(e1, e2, e3).transpose(); m2.makeBasis(t, f2, f3).multiply(m1);
    arm.sh.quaternion.copy(q1.setFromRotationMatrix(m2));
  }
}
