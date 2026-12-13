// The officiating crew: seven striped officials who set up around the ball, follow the play,
// throw flags and signal touchdowns. Purely visual: the match engine doesn't know they exist.
import * as THREE from "three";
import { PlayerModel } from "./players.js";

const HALF_W = 26.67;
const END = 60;
const SIDE_X = HALF_W + 1.6;
const SKIN = ["#f1c9a5", "#e0ac83", "#c68e63", "#a46b45", "#7a4b2e", "#5a3a26"];

// lat: across the field (in the offense's frame, + is the offense's left), depth: downfield from the ball.
// side: stays on a sideline (x is fixed). kick: depth on kickoffs and punts.
const CREW = [
  { id: "R", lat: -12, depth: -11, kick: -10, cap: "#ffffff" },
  { id: "U", lat: 12, depth: -10, kick: -9 },
  { id: "DJ", side: 1, depth: 0, kick: 0 },
  { id: "LJ", side: -1, depth: 0, kick: 0 },
  { id: "SJ", side: 1, depth: 18, kick: 32 },
  { id: "FJ", side: -1, depth: 18, kick: 32 },
  { id: "BJ", lat: 0, depth: 25, kick: 44 },
];

// One black and one white stripe, about 2 inches each. Each part of the shirt gets its own
// repeat so the stripes are the same width all over: its UVs wrap once around a different size.
const STRIPES_PER_YD = 9;
const stripeTextures = new Map();
function stripes(around) {
  const n = Math.max(1, Math.round(around * STRIPES_PER_YD));
  if (stripeTextures.has(n)) return stripeTextures.get(n);
  const c = document.createElement("canvas");
  c.width = 64; c.height = 4;
  const g = c.getContext("2d");
  g.fillStyle = "#f6f6f6"; g.fillRect(0, 0, 64, 4);
  g.fillStyle = "#111111"; g.fillRect(0, 0, 32, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(n, 1);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.keep = true; // shared by every game: disposeRoot leaves it
  stripeTextures.set(n, t);
  return t;
}
const shirtMat = (around) => new THREE.MeshStandardMaterial({ map: stripes(around), roughness: 0.85 });

// Stands in for a TeamLook so PlayerModel can build an official.
function refLook() {
  const std = (c, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  // distances around each part, in yards (from the geometry in players.js)
  const shirt = shirtMat(1.45);
  const hidden = std("#000");
  return {
    shirt, panel: shirtMat(0.4), sleeve: shirtMat(0.5), yoke: shirtMat(2.6),
    mJersey: shirt, mPants: std("#161616", 0.8), mPantStripe: std("#f2f2f2", 0.7), mHelmet: std(SKIN[2]),
    mStripe: hidden, mMask: hidden, mSock: std("#111", 0.9), mShoe: std("#0c0c0c", 0.6), mGlove: std(SKIN[2]),
    mSkins: SKIN.map((s) => std(s)), mLogo: hidden, numberMat: () => shirt,
  };
}

const capGeo = new THREE.SphereGeometry(0.165, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const brimGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.014, 16).scale(1, 1, 0.75);
const flagGeo = new THREE.BoxGeometry(0.32, 0.03, 0.32);
const flagMat = new THREE.MeshStandardMaterial({ color: "#ffd400", roughness: 0.7 });

export class RefCrew {
  constructor(root, { shadows, blobGeo, blobMat }) {
    this.root = root;
    const look = refLook();
    this.refs = CREW.map((c, i) => {
      const md = new PlayerModel(look, shadows);
      // a bare head under a cap instead of a helmet
      for (const ch of md.head.children) if (ch !== md.helmet) ch.visible = false;
      const skin = look.mSkins[(i * 3 + 1) % SKIN.length];
      md.helmet.material = skin;
      md.helmet.scale.set(0.82, 0.95, 0.9);
      md.neck.material = skin;
      for (const a of md.arms) { a.fore.material = skin; a.hand.material = skin; }
      const capMat = new THREE.MeshStandardMaterial({ color: c.cap || "#111111", roughness: 0.6 });
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.02; cap.castShadow = shadows;
      md.head.add(cap);
      const brim = new THREE.Mesh(brimGeo, capMat);
      brim.position.set(0, 0.025, 0.1);
      md.head.add(brim);
      // stripes the same width everywhere: the number panels, sleeves and shoulders wrap differently
      md.numFront.material = md.numBack.material = look.panel;
      for (const a of md.arms) a.sh.children[0].material = look.sleeve;
      md.pads.material = look.yoke;
      md.pads.scale.set(0.74, 0.62, 0.78);
      md.root.scale.setScalar(0.97);
      root.add(md.root);
      const blob = new THREE.Mesh(blobGeo, blobMat);
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.015;
      root.add(blob);
      const b = { x: 0, z: 0, vx: 0, vz: 0, face: 0, state: "ok", anim: "", pos: "", slot: "", idx: 100 + i, hasBall: false };
      return { def: c, md, blob, b, stT: 0 };
    });
    this.flags = [];
    this.placed = false;
    this.play = null;
    this.penCount = 0;
  }

  // Where each official stands before the snap.
  spots(m) {
    const P = m.play;
    const setUp = P && (m.phase === "presnap" || m.phase === "live") && m.origin;
    const kind = setUp ? P.kind : "scrimmage";
    const f = setUp ? m.origin.f : m.dir[m.poss];
    const z0 = setUp ? m.origin.z : m.zOf(m.poss, m.los);
    const x0 = setUp ? m.origin.x : m.ballX || 0;
    const kick = kind === "kickoff" || kind === "punt";
    return this.refs.map(({ def: c }) => {
      // field goals and PATs: two officials under the posts
      if (kind === "fg" && (c.id === "SJ" || c.id === "BJ")) return { x: c.id === "SJ" ? 3.6 : -3.6, z: f * (END + 1.5) };
      const depth = kick ? c.kick : c.depth;
      const x = c.side ? c.side * SIDE_X * -f : THREE.MathUtils.clamp(x0 - c.lat * f, -HALF_W + 2, HALF_W - 2);
      const z = THREE.MathUtils.clamp(z0 + depth * f, -END - 2, END + 2);
      return { x, z };
    });
  }

  update(dt, m, view, bodies, B, camera, shadows) {
    const P = m.play;
    const hide = !!view.replay || !m.play;
    if (P !== this.play) { this.play = P; this.penCount = 0; this.clearFlags(); }
    const spots = this.spots(m);
    // the players appear in their spots when a play is set up, and so do the officials
    const setUp = m.phase === "presnap" && this.lastPhase !== "presnap";
    this.lastPhase = m.phase;
    if (!this.placed || setUp) {
      for (let i = 0; i < this.refs.length; i++) {
        const r = this.refs[i], s = spots[i];
        if (!this.placed || Math.hypot(r.b.x - s.x, r.b.z - s.z) > 2) { r.b.x = s.x; r.b.z = s.z; r.b.vx = r.b.vz = 0; r.md.lastX = null; }
      }
      this.placed = true;
    }
    const live = m.phase === "live";
    const carrier = B.st === "held" ? B.holder : null;
    const aheadDir = carrier ? m.dir[carrier.team] : (m.origin ? m.origin.f : 1);
    const ballDepth = m.origin ? (B.z - m.origin.z) * m.origin.f : 0;
    const tdSignal = m.phase === "whistle" && P && P.result && P.result.kind === "td" && P.tdScored;
    for (let i = 0; i < this.refs.length; i++) {
      const r = this.refs[i], b = r.b, c = r.def, s = spots[i];
      let tx = s.x, tz = s.z, maxSp = 3.2;
      if (live) {
        maxSp = 7;
        if (c.side) {
          // wing officials run their sideline level with the ball
          if (c.depth === 0 || Math.abs(B.z - s.z) < 18 || (B.z - s.z) * aheadDir > 0) tz = B.z;
        } else if (c.id === "BJ") {
          // the back judge stays deep and only backs up to keep the play in front of him
          if ((s.z - B.z) * aheadDir < 12) tz = B.z + aheadDir * 12;
        } else if (ballDepth > 15 || (carrier && carrier.team !== P.off)) {
          // referee and umpire hold their side of the backfield, and only trail a long gain
          tz = B.z - aheadDir * 15;
        }
        tz = THREE.MathUtils.clamp(tz, -END - 3, END + 3);
      } else if (m.phase === "final") {
        // game over: off to the nearest sideline
        tx = (b.x >= 0 ? 1 : -1) * (SIDE_X + 5); tz = b.z;
      } else if (m.phase === "whistle") {
        tx = b.x; tz = b.z;
      }
      // steer toward the target, out of the way of players
      let dx = tx - b.x, dz = tz - b.z;
      const d = Math.hypot(dx, dz);
      let vx = 0, vz = 0;
      if (d > 0.4) { const sp = Math.min(maxSp, d * 1.6); vx = dx / d * sp; vz = dz / d * sp; }
      for (const p of bodies) {
        if (!p || !p.rp) continue;
        const ox = b.x - p.x, oz = b.z - p.z, od = Math.hypot(ox, oz);
        if (od < 2.2 && od > 0.01) { const push = (2.2 - od) * 3.5; vx += ox / od * push; vz += oz / od * push; }
      }
      const k = Math.min(1, dt * 6);
      b.vx += (vx - b.vx) * k; b.vz += (vz - b.vz) * k;
      b.x += b.vx * dt; b.z += b.vz * dt;
      // watch the ball
      const fx = B.x - b.x, fz = B.z - b.z;
      if (Math.hypot(fx, fz) > 0.5) {
        const want = Math.atan2(fx, fz);
        let diff = want - b.face;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        b.face += diff * Math.min(1, dt * 5);
      }
      // touchdown: the officials nearest the goal line put both arms up
      r.stT -= dt;
      if (tdSignal && Math.abs(b.z - B.z) < 30) b.state = "signal";
      else if (r.stT > 0) b.state = "throw";
      else b.state = "ok";
    }
    // a new flag: the closest official throws it toward the ball
    const pens = P?.penalties?.length || 0;
    if (pens > this.penCount && !view.replay) {
      let best = null, bd = 1e9;
      for (const r of this.refs) { const dd = Math.hypot(r.b.x - B.x, r.b.z - B.z); if (dd < bd) { bd = dd; best = r; } }
      if (best) this.throwFlag(best, B);
    }
    this.penCount = pens;
    this.updateFlags(dt);
    // draw
    for (const r of this.refs) {
      const b = r.b;
      const nearCam = camera && Math.hypot(camera.position.x - b.x, camera.position.z - b.z) < 4;
      r.md.root.visible = !hide && !nearCam;
      r.blob.visible = r.md.root.visible && !shadows;
      if (!r.md.root.visible) continue;
      r.md.animate(b, dt, false);
      r.md.root.position.set(b.x, r.md.rootY, b.z);
      r.md.root.rotation.set(0, b.face, 0);
      r.blob.position.set(b.x, 0.015, b.z);
    }
    for (const fl of this.flags) fl.mesh.visible = !hide;
  }

  throwFlag(r, B) {
    r.stT = 0.4;
    const mesh = new THREE.Mesh(flagGeo, flagMat);
    const sx = r.b.x, sz = r.b.z;
    const tx = B.x + (Math.random() - 0.5) * 3, tz = B.z + (Math.random() - 0.5) * 3;
    const t = 0.9;
    mesh.position.set(sx, 2.2, sz);
    this.root.add(mesh);
    this.flags.push({ mesh, vx: (tx - sx) / t, vz: (tz - sz) / t, vy: 4.5, spin: 8 + Math.random() * 6, landed: false });
  }

  updateFlags(dt) {
    for (const fl of this.flags) {
      if (fl.landed) continue;
      const p = fl.mesh.position;
      fl.vy -= 10.7 * dt;
      p.x += fl.vx * dt; p.y += fl.vy * dt; p.z += fl.vz * dt;
      fl.mesh.rotation.x += fl.spin * dt; fl.mesh.rotation.z += fl.spin * 0.7 * dt;
      if (p.y <= 0.03) { p.y = 0.03; fl.landed = true; fl.mesh.rotation.set(0, fl.mesh.rotation.y, 0); }
    }
  }

  clearFlags() {
    for (const fl of this.flags) this.root.remove(fl.mesh);
    this.flags = [];
  }
}
