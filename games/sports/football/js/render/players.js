// Animated football players: a skeleton with a jersey and a body mesh that bend with it, a sculpted
// head and a helmet. Local +z is the facing direction.
import * as THREE from "three";
import { contrastText, makeLogoTexture } from "./textures.js";
import { SKIN_TONES, lookOf, bodyScale, LOOK_CHOICES } from "../engine/looks.js";
import { BONES, joints } from "./body.js";
import { helmetGeometry, logoGeometry, visorGeometry } from "./helmet.js";
import { Outfit } from "./outfit.js";

const far = (a, b) => Math.abs(new THREE.Color(a).getHSL({}).l - new THREE.Color(b).getHSL({}).l);
const buildOf = (girth) => Math.round(Math.min(1.45, Math.max(0.75, girth)) / 0.05) * 0.05; // a few builds, so shapes can be shared
const hash = (s) => { let x = 7; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };

// A team's uniform. hi: sharper heads and jerseys, for close-ups. env: reflections (makeReflections).
export class TeamLook extends Outfit {
  constructor(team, home, { hi = false, env = null, texW = 512, detail = 1 } = {}) {
    let numFg = home ? contrastText(team.primary) === "#111111" ? "#111111" : "#ffffff" : team.primary;
    if (home && team.secondary && far(team.secondary, team.primary) > 0.3) numFg = team.secondary;
    const second = team.secondary && team.secondary.toLowerCase() !== team.primary.toLowerCase() ? team.secondary : "#ffffff";
    const jersey = home ? team.primary : "#f3f4f6";
    const trim = home ? [second, team.accent && far(team.accent, second) > 0.15 ? team.accent : team.primary] : [team.primary, second];
    super({ pads: true, hi, env, texW, detail, jersey: { bg: jersey, fg: numFg, outline: home ? (team.accent || "#000") : second, trim } });
    this.team = team;
    const white = "#eceef0", black = "#17181a";
    const pants = home ? second : "#e9e9e9";
    this.kit = {
      pants, stripe: far(pants, team.primary) > 0.12 ? team.primary : far(pants, "#ffffff") > 0.4 ? white : black, belt: far(pants, "#000000") > 0.3 ? black : white,
      sock: home ? team.primary : second === "#ffffff" ? team.primary : second, sockLow: white,
      gloves: [far(second, jersey) > 0.12 ? second : white, black, white, team.primary], sleeves: [white, black, team.primary],
      shoes: [black, white, far(team.primary, "#777") > 0 ? team.primary : black],
    };
    const mask = far(team.primary, "#ffffff") < 0.25 ? "#8f969e" : hash(team.id || team.name) % 3 === 0 ? white : hash(team.id || team.name) % 3 === 1 ? "#9aa1a9" : far(second, team.primary) > 0.15 ? second : "#9aa1a9";
    this.helmetColors = { shell: team.primary, stripe: second, mask, pad: "#1b1d21", strap: "#e4e6e8" };
    this.mHelmet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.12, envMap: env, envMapIntensity: 0.9 });
    this.mLogo = new THREE.MeshStandardMaterial({ map: makeLogoTexture(team, 128), roughness: 0.3, transparent: true, alphaTest: 0.2, envMap: env, envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.helmets = [false, true].map((cage) => helmetGeometry(this.helmetColors, cage, detail));
    this.logos = logoGeometry();
    this.visorShape = visorGeometry();
    // clear, smoke, gold, blue
    this.visors = [["#dfe9f2", 0.16], ["#0b0d10", 0.78], ["#d99a2b", 0.8], ["#2d6fd0", 0.75]].map(([color, opacity]) => new THREE.MeshStandardMaterial({ color, opacity, transparent: true, roughness: 0.06, metalness: 0.55, envMap: env, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false }));
  }

  // Makes what a player needs before he comes in, so the game doesn't stutter then. His head takes the longest, so it has a turn of its own.
  prepareFace(rp) { this.faceGeo(lookOf(rp), true); }
  prepare(rp) {
    const face = lookOf(rp), girth = buildOf(bodyScale(face).girth);
    this.jerseyGeo(girth); this.gearGeo(girth, this.kitOf(rp)); this.jerseyMat(rp.num, rp.last);
  }

  // What a player wears: gloves, sleeves, wristbands and cleats go by his position, and otherwise differ from player to player.
  kitOf(rp) {
    const k = this.kit, n = hash(rp.id ?? rp.last), pick = (list, shift) => list[(n >>> shift) % list.length], look = lookOf(rp);
    // what was chosen in the look editor, by its name there; undefined for Automatic
    const { primary, secondary } = this.team;
    const chosen = (key) => ({ None: skin, White: "#eceef0", Black: "#17181a", "Team color": primary, "Second color": secondary || "#ffffff" })[LOOK_CHOICES[key][look[key]]];
    const kicker = rp.pos === "K" || rp.pos === "P", qb = rp.pos === "QB", skin = SKIN_TONES[look.skin];
    const glove = chosen("gloves") ?? (kicker || qb ? skin : pick(k.gloves, 3));
    const sleeve = chosen("sleeves") ?? (!kicker && (n >>> 7) % 5 === 0 ? pick(k.sleeves, 9) : skin);
    const band = chosen("band"), sock = chosen("socks");
    return {
      skin, arm: sleeve, pants: k.pants, stripe: k.stripe, belt: k.belt, sock: sock ?? k.sock, sockLow: sock ?? k.sockLow, shoe: chosen("shoes") ?? pick(k.shoes, 5), sole: "#c9ccd0",
      glove, palm: glove === skin ? skin : new THREE.Color(glove).multiplyScalar(0.72).getStyle(), towel: look.towel ? chosen("towel") : null,
      band: band ? (band === skin ? sleeve : band) : qb || (n >>> 11) % 3 === 0 ? pick(["#eceef0", "#17181a"], 13) : sleeve,
    };
  }
}

// ---- the walk and run cycle. Speeds are yards per second.
const TAU = Math.PI * 2;
const STEPS = [[0, 0.9], [0.5, 1.2], [1, 1.6], [1.5, 2], [2.5, 2.7], [5, 3.5], [7, 4.1], [10, 4.8]]; // steps per second
const DUTY = [[0, 0.66], [1, 0.62], [1.5, 0.6], [2.5, 0.5], [5, 0.36], [7, 0.32], [10, 0.29]]; // share of the cycle a foot is down
const GAIT = new Set(["ok", "throw", "juke", "spin", "stiff", "stumble", "dejected", "dump", "soaked", "signal"]);
const THIGH = 0.45, SHIN = 0.49, HIP = 0.04; // hip to knee, knee to sole, and how far the hips are below the body's origin

const wrap = (a) => a - TAU * Math.round(a / TAU);

function curveAt(pts, x) {
  let i = 1;
  while (i < pts.length - 1 && x > pts[i][0]) i++;
  const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
  return y0 + (y1 - y0) * Math.max(0, Math.min(1, (x - x0) / (x1 - x0)));
}

// Where a foot is in its cycle: [distance ahead of the hips, height]. On the ground it moves
// back exactly as fast as he goes forward, so it stays put on the field.
function footAt(u, duty, reach, lift) {
  u += duty / 2;
  u -= Math.floor(u);
  if (u < duty) return [reach * (1 - 2 * u / duty), 0];
  const t = (u - duty) / (1 - duty), m = -Math.min(1.6, 2 * (1 - duty) / duty) * reach;
  const t2 = t * t, t3 = t2 * t;
  // leaves and lands at the speed of the ground
  const x = reach * (6 * t2 - 4 * t3 - 1) + m * (2 * t3 - 3 * t2 + t);
  return [x, lift * Math.sin(Math.PI * Math.pow(t, 0.8))];
}

// The hip and knee angles that put a foot there: [hip, knee, hip sideways].
// way: the direction he's going, from where his hips point.
function legTo([dist, up], way, bodyY, lean) {
  const x = dist * Math.cos(way), side = dist * Math.sin(way);
  // rolling onto the toes behind him, and onto the heel ahead
  const h = bodyY - HIP - up - (x < 0 ? -x * 0.17 : x * 0.07);
  const d = Math.min(THIGH + SHIN - 0.004, Math.max(0.3, Math.hypot(x, h, side)));
  const bend = Math.acos((d * d - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN));
  const fwd = Math.acos((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d));
  return [-(Math.atan2(x, h) + fwd) - lean, bend, Math.atan2(side, h)];
}

// Someone standing around on the sideline (`calm`): how he holds his arms, switching every so often.
// [shoulder, out, elbow, inward twist] for his left arm, then his right one if it's different.
const REST = [
  [[0.06, 0.13, -0.3, 0.15]], // hanging loose
  [[0.4, 0.62, -1.75, -0.95]], // hands on his hips
  [[-0.52, 0.02, -2.12, -0.75]], // holding his collar
  [[0.06, 0.12, -0.25, 0.1], [0.4, 0.62, -1.75, -0.95]], // one hand on his hip
  [[-0.5, 0.2, -1.62, -1.2]], // arms folded
];

// Running out in the opening scene (`b.jog`, from js/opening.js): no two run alike. From three numbers between 0 and 1:
// steps per second (times), arm swing, elbow bend, elbows out, lean, bounce, shoulder roll and heel kick.
const jogStyle = ([a, b, c], big) => ({ cad: 1.07 - a * 0.17 - big * 0.03, arms: 0.7 + b * 0.35, elbow: 1.2 + c * 0.45, out: 0.12 + a * 0.13 + big * 0.1, lean: b * 0.12 - 0.02, bounce: 0.035 + c * 0.025, roll: 0.035 + a * 0.035 + big * 0.02, kick: 1.05 + c * 0.35 });
const LEAP = 0.62; // seconds in the air
// What his arms do when he fires up the crowd on the run, t seconds in: [shoulder, out, elbow] for the arm on his good side, then the other (null: it keeps swinging).
const HYPE = {
  pump: (t) => [[-2.5 - Math.sin(t * 10) * 0.3, 0.22, -1 + Math.sin(t * 10) * 0.6], null],
  lift: (t) => { const u = Math.sin(t * 7.5), v = Math.sin(t * 7.5 - 0.35); return [[-0.45, 1.15 + u * 0.5, -0.5 - u * 0.25], [-0.4, 1.1 + v * 0.45, -0.6 - v * 0.25]]; },
  point: (t) => [[-1.95 + Math.sin(t * 4) * 0.08, 0.6, -0.12], null],
  clap: (t) => { const u = Math.sin(t * 13) * 0.17; return [[-1.3, -0.12 + u, -0.75], [-1.22, -0.12 + u, -0.85]]; },
  leap: (t) => [[-2.75, 0.2, -0.45 + Math.sin(Math.min(1, t / LEAP) * Math.PI) * 0.3], [-0.5, 0.65, -0.9]],
};
const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

export class PlayerModel {
  // look: a TeamLook, or an Outfit for someone without a helmet (dress() him)
  constructor(look, shadows) {
    this.look = look;
    this.shadows = shadows;
    const root = new THREE.Group();
    this.root = root;
    const bone = (parent) => { const b = new THREE.Bone(); parent.add(b); return b; };
    this.body = bone(root); // pelvis pivot
    this.chest = bone(this.body);
    this.head = bone(this.chest);
    // arms (pivot at shoulder) and legs (pivot at hip). index 0 = left (+x), 1 = right (-x)
    this.arms = [0, 1].map(() => { const sh = bone(this.chest); return { sh, el: bone(sh) }; });
    this.legs = [0, 1].map(() => { const hp = bone(this.body); return { hp, kn: bone(hp) }; });
    const [l, r] = this.arms, [ll, rl] = this.legs;
    const bones = [];
    bones[BONES.body] = this.body; bones[BONES.chest] = this.chest; bones[BONES.head] = this.head;
    bones[BONES.shL] = l.sh; bones[BONES.elL] = l.el; bones[BONES.shR] = r.sh; bones[BONES.elR] = r.el;
    bones[BONES.hpL] = ll.hp; bones[BONES.knL] = ll.kn; bones[BONES.hpR] = rl.hp; bones[BONES.knR] = rl.kn;
    this.bones = bones;
    const skinned = (material) => {
      const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), material);
      m.castShadow = shadows;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2);
      m.visible = false;
      root.add(m);
      return m;
    };
    this.gear = skinned(look.mGear);
    this.jersey = skinned(look.mPlain);
    this.helmetParts = [];
    if (look.helmets) {
      this.helmet = new THREE.Mesh(look.helmets[0], look.mHelmet);
      this.helmet.castShadow = shadows;
      this.helmetParts = [this.helmet, new THREE.Mesh(look.logos, look.mLogo)];
      this.head.add(...this.helmetParts);
      this.visor = new THREE.Mesh(look.visorShape, look.visors[0]);
      this.visor.visible = false;
      this.head.add(this.visor);
    }
    this.faceMesh = new THREE.Mesh(new THREE.BufferGeometry(), look.mFace);
    this.head.add(this.faceMesh);
    this.helmetOn = true;
    this.phase = Math.random() * 6;
    this.celeKind = Math.floor(Math.random() * 5);
    this.celeOff = Math.random() * 3;
    this.spinA = 0;
    this.lastState = "";
    this.stateT = 0;
  }

  // Sets his build (girth: 1 = average), colors and head. bare: no helmet.
  dress({ girth = 1, kit, face, bare = false }) {
    girth = buildOf(girth);
    if (girth !== this.girth) {
      this.girth = girth;
      // the skeleton for this build; the pose is put back after
      const J = joints(girth, this.look.pads), pose = this.bones.map((b) => b.rotation.clone()), y = this.body.position.y;
      for (const b of this.bones) b.rotation.set(0, 0, 0);
      this.body.position.y = J.bodyY; this.chest.position.set(...J.chest); this.head.position.set(...J.head);
      this.arms.forEach((a, i) => { a.sh.position.set(i ? -J.sh[0] : J.sh[0], J.sh[1], J.sh[2]); a.el.position.set(...J.el); });
      this.legs.forEach((g, i) => { g.hp.position.set(i ? -J.hp[0] : J.hp[0], J.hp[1], J.hp[2]); g.kn.position.set(...J.kn); });
      // where each joint is at rest, relative to his feet
      const at = (b) => (b === this.root ? new THREE.Vector3() : at(b.parent).add(b.position));
      const inv = this.bones.map((b) => { const p = at(b); return new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z); });
      this.skeleton?.dispose();
      this.skeleton = new THREE.Skeleton(this.bones, inv);
      for (const m of [this.gear, this.jersey]) m.bind(this.skeleton, new THREE.Matrix4());
      this.bones.forEach((b, i) => b.rotation.copy(pose[i]));
      if (y) this.body.position.y = y;
      this.jersey.geometry = this.look.jerseyGeo(girth);
      this.jersey.visible = this.gear.visible = true;
    }
    this.gear.geometry = this.look.gearGeo(girth, kit);
    this.faceMesh.geometry = this.look.faceGeo(face, !bare);
    this.faceMesh.castShadow = this.shadows && bare;
  }

  setPlayer(rp) {
    if (!rp) return;
    if (rp.num !== this.num || rp.last !== this.lastName) {
      this.num = rp.num;
      this.lastName = rp.last;
      this.jersey.material = this.look.jerseyMat(rp.num, rp.last);
    }
    if (rp === this.rp) return;
    this.rp = rp;
    const look = lookOf(rp);
    // his height and weight; the head keeps about the same size on everyone
    const { tall, girth } = bodyScale(look);
    this.root.scale.setScalar(tall);
    this.head.scale.setScalar((1.04 + (tall - 1) * 0.4 + (girth - 1) * 0.2) / tall);
    this.dress({ girth, kit: this.look.kitOf(rp), face: look, bare: !this.helmetOn });
    if (this.helmet) {
      const cage = look.mask ? look.mask === 2 : rp.pos === "OL" || rp.pos === "DL" || rp.pos === "LB";
      this.helmet.geometry = this.look.helmets[cage ? 1 : 0];
      this.visor.visible = this.helmetOn && look.visor > 0;
      if (look.visor) this.visor.material = this.look.visors[look.visor - 1];
    }
  }

  // Takes the helmet off or puts it back on (shown at the next setPlayer with a new player object).
  setHelmet(on) {
    this.helmetOn = on;
    for (const m of this.helmetParts) m.visible = on;
    if (!on && this.visor) this.visor.visible = false;
  }
  dispose() { this.skeleton?.dispose(); }

  // Pose the model from a body's state. dt in seconds.
  animate(b, dt, carrier) {
    // Legs follow how far he actually moved, not his velocity: a player pushing
    // into a pile keeps his velocity but goes nowhere, and used to run in place.
    let moved = 0;
    const D = this.dir || (this.dir = [0, 0]); // which way he's going, smoothed
    if (this.lastX != null && dt > 0) {
      const mx = b.x - this.lastX, mz = b.z - this.lastZ, d = Math.hypot(mx, mz);
      moved = d > 3 ? 0 : d / dt; // a jump of 3+ yards is a reset between plays
      if (d <= 3) { const q = Math.min(1, dt * 12); D[0] += (mx / dt - D[0]) * q; D[1] += (mz / dt - D[1]) * q; }
    }
    this.lastX = b.x; this.lastZ = b.z;
    const jog = b.jog && b.state === "ok" ? b.jog : null;
    if (jog && this.jogger !== b.rp) { this.jogger = b.rp; this.jogS = jogStyle(jog.like, b.pos === "OL" || b.pos === "DL" ? 1 : 0); this.jogOn = false; }
    // when the scene cuts to him, he's already in full stride
    if (jog && !this.jogOn) { moved = this.moveSp = Math.hypot(b.vx, b.vz); D[0] = b.vx; D[1] = b.vz; }
    this.jogOn = !!jog;
    const J = jog && this.jogS;
    if (dt > 0) this.moveSp = (this.moveSp ?? moved) + (Math.min(moved, 12) - (this.moveSp ?? moved)) * Math.min(1, dt * 12);
    const sp = Math.min(Math.hypot(b.vx, b.vz), this.moveSp ?? 0);
    // gait blend: walk reaches full stride by 2.5 yd/s, then it turns into a run
    const walk = Math.min(1, sp / 2.5);
    const run = Math.max(0, Math.min(1, (sp - 2.5) / 6.5));
    if (b.state !== this.lastState) { this.lastState = b.state; this.stateT = 0; }
    this.stateT += dt;
    if (b.anim !== this.lastAnim) { this.lastAnim = b.anim; this.animT = 0; }
    this.animT += dt;
    const st = b.state;
    // steps per second, and the share of each step cycle a foot spends on the ground
    const pace = sp / this.root.scale.x; // measured in his own size: tall players take longer steps
    const rate = curveAt(STEPS, pace) * (J ? J.cad : 1), duty = curveAt(DUTY, pace);
    this.phase += rate * Math.PI * Math.min(1, sp / 0.3) * dt;
    const ph = this.phase;
    const s = Math.sin(ph), c = Math.cos(ph);
    const [la, ra] = this.arms;
    const [ll, rl] = this.legs;
    // Walk/run cycle. Hip: negative = thigh forward. The left foot is under him at phase 0.
    let bodyY = 0.98 - walk * 0.035 - run * 0.045 + Math.cos(ph * 2) * (walk * 0.018 - run * 0.03);
    let pitch = walk * 0.06 + run * 0.3, roll = 0, yawExtra = 0;
    let pelvis = 0, drop = 0; // his hips turning with each stride, and dipping on the side of the leg in the air
    if (J) {
      bodyY = 0.98 - walk * 0.035 - run * 0.05 - Math.cos(ph * 2 - 0.35) * J.bounce * walk;
      pitch += J.lean * walk; pelvis = s * 0.15 * walk; drop = c * 0.05 * walk;
    }
    // Hips turn the way he's going while his chest and eyes stay where he's facing. Going
    // backward they turn the other way around and he backpedals.
    let way = sp > 0.3 && st !== "spin" ? wrap(Math.atan2(D[0], D[1]) - b.face) : 0;
    this.back = Math.abs(way) > (this.back ? 1.5 : 1.9);
    const turn = Math.max(-0.85, Math.min(0.85, this.back ? wrap(way + Math.PI) : way));
    way -= this.hipYaw || 0;
    // each foot stays where it lands and is lifted ahead to its next spot
    const reach = pace * duty / rate, lift = Math.min(1, sp / 0.8) * (0.07 + run * 0.34) * (J ? J.kick : 1);
    const lF = footAt(ph / TAU, duty, reach, lift), rF = footAt(ph / TAU + 0.5, duty, reach, lift);
    const lean = pitch * 0.55;
    let [lLeg, lKnee, lOut] = legTo(lF, way - pelvis, bodyY, lean), [rLeg, rKnee, rOut] = legTo(rF, way - pelvis, bodyY, lean);
    // arms swing against the legs, carried a little forward and bent to 90 degrees when running
    const armAmp = (walk * 0.35 + run * 0.75) * (this.back ? -0.6 : 1);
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
    } else if (/^(swim|rushSpin|bull)/.test(b.anim)) {
      // a pass-rush move (engine/line.js): one arm over the blocker's shoulder, a full turn, or a low hard push
      const t = Math.min(1, this.animT / 0.36), right = b.anim.endsWith("R");
      bodyY = 0.92; lLeg = -0.5; rLeg = -0.1; lKnee = 0.8; rKnee = 0.6; pitch = 0.3;
      if (b.anim === "bull") {
        const drive = Math.sin(this.animT * 16) * 0.35;
        pitch = 0.72; bodyY = 0.82; lSh = rSh = -1.5; lEl = rEl = -0.1; lShZ = 0.12; rShZ = -0.12;
        lLeg = -0.55 + drive; rLeg = -0.55 - drive; lKnee = 1 - drive * 0.6; rKnee = 1 + drive * 0.6;
      } else if (b.anim.startsWith("swim")) {
        const over = -1.2 - Math.sin(t * Math.PI) * 1.8, club = -1.25 + t * 0.9;
        roll = (right ? 1 : -1) * 0.3 * Math.sin(t * Math.PI);
        if (right) { lSh = over; lEl = -0.25; rSh = club; rEl = -0.7; } else { rSh = over; rEl = -0.25; lSh = club; lEl = -0.7; }
      } else {
        yawExtra = Math.min(1, this.animT / 0.42) * Math.PI * 2 * (right ? -1 : 1);
        lSh = rSh = -0.8; lEl = rEl = -1.4;
      }
    } else if (b.anim === "block" || b.engaged) {
      pitch = 0.5; bodyY = 0.9; lSh = rSh = -1.35; lEl = rEl = -0.35; lShZ = 0.25; rShZ = -0.25;
      // feet keep driving only while the block is actually moving
      const drive = Math.min(1, (this.moveSp ?? 0) / 1.5) * 0.25;
      lLeg = -0.5 + Math.sin(this.stateT * 9) * drive; rLeg = -0.2 - Math.sin(this.stateT * 9) * drive; lKnee = 0.9; rKnee = 0.7;
    } else if (st === "throw") {
      // the ball leaves from up by his ear, then the arm follows through across his body
      const t = Math.min(1, this.stateT / 0.32), f = Math.max(0, (t - 0.25) / 0.75);
      rSh = -2.55 + f * 1.9; rEl = -1.1 + Math.min(1, f * 2) * 0.85; rShZ = -0.25 + f * 0.5;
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
      // each player has his own celebration and his own timing, and switches to another every few seconds,
      // unless the person playing picked one (b.cele)
      const picked = b.cele >= 0, T = this.stateT + (picked ? 0 : this.celeOff);
      const kind = picked ? b.cele : (this.celeKind + Math.floor(T / 3.2)) % 5;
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
    if (carrier && st === "jump") { lSh = -0.9; lEl = -0.9; lShZ = 0.35; } // he has it: the free arm comes down for balance
    // the states that keep the legs walking or running; the others pose them
    const gait = !idle && !b.engaged && b.anim !== "block" && GAIT.has(st);
    if (!gait) lOut = rOut = 0;
    let sway = 0, lTw = 0, rTw = 0;
    if (J && gait) {
      const T = (this.jogT = (this.jogT ?? this.celeOff * 9) + dt), much = J.arms * (1 + Math.sin(T * 1.3) * 0.12) * walk;
      // elbows drive back past his ribs and the hands come up in front, a little across him; one arm always does a bit more
      const arm = (q, k) => [-q * much * k - (q > 0 ? 0.05 : -0.1) - 0.1, J.out - q * 0.05, -J.elbow - q * 0.4 * k, 0.25 + q * 0.3];
      const more = this.celeOff > 1.5 ? 1.1 : 0.9;
      let [lA, rA] = [arm(Math.sin(ph - 0.12), more), arm(-Math.sin(ph - 0.12), 2 - more)];
      twist = -s * 0.24 * walk; roll = -c * J.roll * walk; sway = c * 0.022 * walk;
      // his feet land close to one line
      lOut -= 0.075 * walk + drop + sway; rOut += 0.075 * walk - drop - sway;
      headPitch = -pitch * 0.6 + Math.cos(ph * 2 - 1.1) * 0.035; // eyes up, helmet nodding a little with each step
      const act = jog.act;
      if (act) {
        const w = smooth(act.t / 0.28) * smooth((act.len - act.t) / 0.35), [one, two] = HYPE[act.kind](act.t);
        const blend = (A, P) => (P ? A.map((v, i) => v + ((P[i] ?? 0) - v) * w) : A);
        if (act.left) { lA = blend(lA, one); rA = blend(rA, two); } else { rA = blend(rA, one); lA = blend(lA, two); }
        if (act.kind === "leap") {
          // off one foot, that knee trailing and the other one up, and he sinks a little as he lands
          const t = act.t / LEAP, air = t < 1 ? 4 * t * (1 - t) : 0, a = smooth(act.t / 0.12) * smooth((LEAP + 0.1 - act.t) / 0.16);
          const land = t >= 1 ? Math.sin(Math.min(1, (act.t - LEAP) / 0.3) * Math.PI) : 0;
          rootY = air * 0.5; bodyY -= land * 0.07; pitch = pitch * (1 - a * 0.7) + land * 0.12; twist *= 1 - a;
          const to = (v, p) => v + (p - v) * a, up = [-1.25, 1.5], back = [0.2, 0.75], [lP, rP] = act.left ? [back, up] : [up, back];
          lLeg = to(lLeg, lP[0]); lKnee = to(lKnee, lP[1]); rLeg = to(rLeg, rP[0]); rKnee = to(rKnee, rP[1]);
        }
      }
      [lSh, lShZ, lEl, lTw] = lA; [rSh, rShZ, rEl, rTw] = rA; rShZ = -rShZ; rTw = -rTw;
    } else pelvis = drop = 0;
    const calm = b.calm && st === "ok";
    if (calm) {
      const T = (this.calmT = (this.calmT ?? this.celeOff * 9) + dt);
      const spin = dt > 0 && this.lastFace != null ? Math.abs(wrap(b.face - this.lastFace)) / dt : 0;
      this.spinR = (this.spinR || 0) + (Math.min(spin, 6) - (this.spinR || 0)) * Math.min(1, dt * 8);
      const breath = Math.sin(T * 1.5);
      if (idle) {
        // his weight on one leg, then the other, with the free knee bent; he breathes
        const q = Math.sin(T * 0.42 + this.celeOff * 5), on = Math.sign(q) * Math.min(1, Math.abs(q) * 3);
        sway = on * 0.055;
        bodyY = 0.965 + breath * 0.003; pitch = 0.04 + breath * 0.012; roll = -on * 0.035;
        const free = (o) => 0.1 + Math.max(0, o) * 0.24;
        lKnee = free(-on); rKnee = free(on); lLeg = -lKnee * 0.52; rLeg = -rKnee * 0.52;
        lOut = 0.09 - sway / 0.93; rOut = -0.09 - sway / 0.93;
        const pose = REST[Math.floor(T / (7 + this.celeKind) + this.celeKind) * 3 % REST.length], [L1, R1 = L1] = pose;
        const move = Math.sin(T * 0.9) * 0.03;
        [lSh, lShZ, lEl, lTw] = L1; [rSh, rShZ, rEl, rTw] = R1; rShZ = -rShZ; rTw = -rTw;
        lSh += move; rSh -= move; lEl += breath * 0.015; rEl += breath * 0.015;
        // turning on the spot, he picks up his feet
        const steps = Math.min(1, Math.max(0, this.spinR - 0.25) / 1.2);
        if (steps > 0) {
          this.phase += Math.PI * 1.9 * dt;
          const up = Math.sin(this.phase), lU = Math.max(0, up) * steps, rU = Math.max(0, -up) * steps;
          lKnee += lU * 0.55; lLeg -= lU * 0.33; rKnee += rU * 0.55; rLeg -= rU * 0.33;
          sway = (rU - lU) * 0.03; lOut = 0.07 - sway; rOut = -0.07 - sway;
        }
      } else {
        // an easy walk: his weight rolls over the foot that's down, and his arms just hang and swing
        const easy = 1 - run;
        sway = c * 0.022 * easy; roll = c * 0.03 * easy;
        lEl += easy * 0.08; rEl += easy * 0.08; lSh += 0.05 * easy; rSh += 0.05 * easy;
        pitch -= walk * 0.02;
        lSh *= 1.25; rSh *= 1.25;
      }
    }
    this.lastFace = b.face;
    // apply
    // (a runner's arms and bounce are quick: smoothed as much as everything else, they'd lag behind his legs and shrink)
    const k = Math.min(1, dt * (calm && idle ? 5 : J ? 45 : 14));
    // legs keep up closely once he's in stride, so a planted foot doesn't drift
    this.gaitT = gait ? (this.gaitT || 0) + dt : 0;
    const kl = Math.min(1, dt * ((calm && idle ? 8 : 14) + Math.min(1, this.gaitT / 0.25) * 30));
    const G = (o, v) => o + (v - o) * kl;
    this.hipYaw = (this.hipYaw || 0) + ((gait ? turn : 0) - (this.hipYaw || 0)) * Math.min(1, dt * 8);
    const L = (o, v) => o + (v - o) * k;
    this.body.position.x = L(this.body.position.x, sway);
    this.body.rotation.z = L(this.body.rotation.z, drop);
    this.body.position.y = L(this.body.position.y, bodyY);
    this.body.rotation.x = L(this.body.rotation.x, pitch * 0.55);
    this.chest.rotation.x = L(this.chest.rotation.x, pitch * 0.45);
    this.chest.rotation.z = L(this.chest.rotation.z, roll - drop);
    const hips = this.hipYaw + (this.pelvis = L(this.pelvis || 0, pelvis));
    this.body.rotation.y = hips;
    this.twist = L(this.twist || 0, twist);
    this.chest.rotation.y = this.twist - hips;
    const N = this.headPose || (this.headPose = [0, 0]);
    N[0] = L(N[0], headPitch); N[1] += ((b.gazeAt == null ? 0 : Math.max(-1.1, Math.min(1.1, wrap(b.gazeAt - b.face)))) - twist * 0.8 - N[1]) * (b.gazeAt == null ? k : Math.min(1, dt * 6));
    this.head.rotation.set(N[0], N[1], 0, "YXZ");
    // kept apart from the bones: hands.js moves the arms on from here to reach for the ball
    const A = this.armPose || (this.armPose = [0, 0.1, -0.3, 0, -0.1, -0.3]), ka = st === "throw" ? Math.min(1, dt * 26) : k;
    [lSh, lShZ, lEl, rSh, rShZ, rEl].forEach((v, i) => { A[i] += (v - A[i]) * ka; });
    if (b.calm || J) {
      const W = this.armTwist || (this.armTwist = [0, 0]); // about the arm itself
      W[0] = L(W[0], lTw); W[1] = L(W[1], rTw);
      la.sh.rotation.set(A[0], W[0], A[1], "XZY"); ra.sh.rotation.set(A[3], W[1], A[4], "XZY");
      la.el.rotation.set(A[2], 0, 0); ra.el.rotation.set(A[5], 0, 0);
    } else {
      la.sh.rotation.set(A[0], 0, A[1]); la.el.rotation.set(A[2], 0, 0);
      ra.sh.rotation.set(A[3], 0, A[4]); ra.el.rotation.set(A[5], 0, 0);
    }
    ll.hp.rotation.x = G(ll.hp.rotation.x, lLeg); rl.hp.rotation.x = G(rl.hp.rotation.x, rLeg);
    ll.hp.rotation.z = G(ll.hp.rotation.z, lOut); rl.hp.rotation.z = G(rl.hp.rotation.z, rOut);
    ll.kn.rotation.x = G(ll.kn.rotation.x, lKnee); rl.kn.rotation.x = G(rl.kn.rotation.x, rKnee);
    this.rootY = L(this.rootY || 0, rootY);
    this.rootPitch = L(this.rootPitch || 0, rootPitch);
    this.rootRoll = rootRoll;
    const turning = st === "spin" || /^rushSpin/.test(b.anim);
    if (this.turning && !turning) this.yawExtra = 0; // a full turn ends where it began
    this.turning = turning && st !== "spin";
    this.yawExtra = turning ? yawExtra : L(this.yawExtra || 0, yawExtra);
  }
}
