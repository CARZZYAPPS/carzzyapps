// Each team's head coach on his sideline, and the Gatorade shower after a playoff or
// championship win. Purely visual: the match engine plans the dump (Match.gatorade).
import * as THREE from "three";
import { PlayerModel } from "./players.js";
import { Outfit } from "./outfit.js";
import { capGeometry } from "./helmet.js";
import { SKIN_TONES, lookOf } from "../engine/looks.js";

const DROPS = 160;

const headsetGeo = new THREE.TorusGeometry(0.112, 0.007, 6, 20, Math.PI);
const micGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.1, 5);

export class Coaches {
  constructor(root, { home, away, shadows, blobGeo, blobMat }) {
    this.root = root;
    this.coaches = [home, away].map((team, i) => {
      const skin = i ? 4 : 1, s = SKIN_TONES[skin], light = "#c8b48a", trim = team.secondary || "#ffffff";
      const look = new Outfit({ detail: 0.5, jersey: { bg: team.primary, trim: [trim, team.primary] } }); // team polo, khakis, cap
      const md = new PlayerModel(look, shadows);
      md.dress({ girth: 1.15, bare: true, face: lookOf({ id: "coach" + i, pos: "S", num: 0, skin, look: { ...lookOf({ id: "coach" + i, pos: "S", skin }), hair: 2, hairC: 6, beard: i ? 5 : 0 } }), kit: {
        skin: s, arm: s, glove: s, palm: s, band: s, pants: light, stripe: light, belt: "#3a2a1c", sock: light, sockLow: light, shoe: "#1a1a1a", sole: "#e8e8e8" } });
      const cap = new THREE.Mesh(capGeometry(trim, team.primary), look.mFace);
      cap.castShadow = shadows;
      md.head.add(cap);
      const dark = new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.5 });
      const band = new THREE.Mesh(headsetGeo, dark);
      band.position.y = 0.0; band.rotation.y = Math.PI / 2;
      md.head.add(band);
      const mic = new THREE.Mesh(micGeo, dark);
      mic.position.set(0.075, -0.06, 0.075); mic.rotation.set(Math.PI / 2.4, 0, -0.5);
      md.head.add(mic);
      root.add(md.root);
      const blob = new THREE.Mesh(blobGeo, blobMat);
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.015;
      root.add(blob);
      const b = { x: (i === 0 ? -1 : 1) * 31.2, z: 0, vx: 0, vz: 0, face: 0, state: "ok", anim: "", pos: "", slot: "", idx: 200 + i, hasBall: false };
      return { md, look, blob, b };
    });
    // the orange cooler
    const cooler = new THREE.Group();
    const orange = new THREE.MeshStandardMaterial({ color: "#ff7a00", roughness: 0.45 });
    const white = new THREE.MeshStandardMaterial({ color: "#f5f5f5", roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.25, 0.52, 18, 1, true), orange);
    body.material.side = THREE.DoubleSide;
    cooler.add(body);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.25, 18), orange);
    bottom.rotation.x = Math.PI / 2; bottom.position.y = -0.26;
    cooler.add(bottom);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.025, 6, 18), white);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.26;
    cooler.add(rim);
    for (const s of [-1, 1]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.14), white);
      handle.position.set(s * 0.29, 0.14, 0);
      cooler.add(handle);
    }
    cooler.traverse((o) => { if (o.isMesh) o.castShadow = shadows; });
    cooler.visible = false;
    root.add(cooler);
    this.cooler = cooler;
    // the Gatorade
    const pos = new Float32Array(DROPS * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.drops = new THREE.Points(g, new THREE.PointsMaterial({ color: "#ffb11f", size: 0.16, transparent: true, opacity: 0.85, depthWrite: false }));
    this.drops.frustumCulled = false;
    this.drops.visible = false;
    root.add(this.drops);
    this.dv = new Float32Array(DROPS * 3);
    this.dropLive = new Uint8Array(DROPS);
    this.spawned = 0;
    this.soakT = 0;
  }

  dispose() { for (const c of this.coaches) { c.md.dispose(); c.look.dispose(); } }

  update(dt, m, view, B, shadows) {
    const GT = m.gatorade;
    const hide = !!view.replay;
    for (let i = 0; i < 2; i++) {
      const c = this.coaches[i], b = c.b;
      const spot = m.coachSpot ? m.coachSpot(i, B.z) : { x: (i ? 1 : -1) * 31.2, z: 0, side: i ? 1 : -1 };
      let tx = spot.x, tz = spot.z;
      const winner = GT && GT.team === i;
      if (m.phase === "final" && GT) { if (winner) { tx = GT.x; tz = GT.z; } else { tx = b.x; tz = b.z; } }
      // pace the sideline
      const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
      const sp = d > 0.3 ? Math.min(d > 9 ? 4.5 : 2.6, d * 1.5) : 0; // he jogs if the ball is far down the field
      const k = Math.min(1, dt * 5);
      b.vx += ((d > 0.3 ? dx / d * sp : 0) - b.vx) * k;
      b.vz += ((d > 0.3 ? dz / d * sp : 0) - b.vz) * k;
      b.x += b.vx * dt; b.z += b.vz * dt;
      // face the field, turned a little toward the ball
      b.gazeAt = Math.atan2(-spot.side * 3, (B.z - b.z) * 0.15);
      // while walking, he turns partway the way he's going
      let along = Math.atan2(b.vx, b.vz) - b.gazeAt;
      along -= Math.PI * 2 * Math.round(along / (Math.PI * 2));
      const want = b.gazeAt + Math.max(-0.95, Math.min(0.95, along)) * Math.min(1, Math.hypot(b.vx, b.vz) / 1.2);
      let diff = want - b.face;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      b.face += diff * Math.min(1, dt * 3);
      if (m.phase === "final" && m.winner >= 0) {
        if (winner && GT.t >= 0.75) b.state = GT.t < 2.3 ? "soaked" : "celebrate";
        else b.state = m.winner === i ? (winner ? "ok" : "celebrate") : "dejected";
      } else b.state = "ok";
      c.md.root.visible = !hide;
      c.blob.visible = !hide && !shadows;
      if (hide) continue;
      c.md.animate(b, dt, false);
      c.md.root.position.set(b.x, c.md.rootY, b.z);
      c.md.root.rotation.set(0, b.face, 0);
      c.blob.position.set(b.x, 0.015, b.z);
    }
    this.updateDump(dt, m, view, GT);
  }

  updateDump(dt, m, view, GT) {
    const on = GT && m.phase === "final" && !view.replay;
    this.cooler.visible = !!on;
    if (!on) { this.drops.visible = false; this.spawned = 0; return; }
    const bodies = m.bodies;
    const [a, c] = GT.dumpers.map((i) => bodies[i]);
    const C = this.cooler;
    const t = GT.t;
    const inward = -GT.side; // from the players toward the coach and the field
    if (t < 0) {
      // waiting on the ground behind the coach
      C.position.set(GT.x + GT.side * 1.9, 0.26, GT.z);
      C.rotation.set(0, 0, 0);
    } else {
      const mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2;
      const lift = Math.min(1, t / 0.45);
      const tip = THREE.MathUtils.clamp((t - 0.45) / 0.4, 0, 1);
      if (t < 1.9) {
        // lift overhead, then tip it over toward the coach's head
        C.position.set(mx + inward * (0.2 + tip * 0.55), 0.6 + lift * 1.75 + tip * 0.1, mz);
        C.rotation.set(0, 0, -inward * tip * 2.3);
      } else {
        // dropped, upside down
        const f = Math.min(1, (t - 1.9) / 0.3);
        C.position.set(mx + inward * 0.75, 2.45 - f * 2.15, mz + 0.9 * f);
        C.rotation.set(0, 0, -inward * (2.3 + f * 0.84));
      }
    }
    // the shower
    const P = this.drops.geometry.attributes.position;
    const arr = P.array, dv = this.dv;
    if (t >= 0.55 && t < 1.25) {
      const want = Math.floor(((t - 0.55) / 0.7) * DROPS);
      while (this.spawned < Math.min(DROPS, want)) {
        const i = this.spawned++;
        const ox = C.position.x + inward * 0.2, oy = C.position.y - 0.1, oz = C.position.z;
        arr[i * 3] = ox + (Math.random() - 0.5) * 0.3; arr[i * 3 + 1] = oy; arr[i * 3 + 2] = oz + (Math.random() - 0.5) * 0.4;
        dv[i * 3] = inward * (0.6 + Math.random() * 1.2); dv[i * 3 + 1] = -0.5 - Math.random() * 1.5; dv[i * 3 + 2] = (Math.random() - 0.5) * 1.4;
        this.dropLive[i] = 1;
      }
    }
    if (t < 0.55) {
      for (let i = 0; i < DROPS; i++) { this.dropLive[i] = 0; arr[i * 3 + 1] = -10; }
      this.spawned = 0;
    }
    let any = false;
    for (let i = 0; i < DROPS; i++) {
      if (!this.dropLive[i]) continue;
      any = true;
      dv[i * 3 + 1] -= 10.7 * dt;
      arr[i * 3] += dv[i * 3] * dt; arr[i * 3 + 1] += dv[i * 3 + 1] * dt; arr[i * 3 + 2] += dv[i * 3 + 2] * dt;
      if (arr[i * 3 + 1] <= 0.03) { arr[i * 3 + 1] = 0.03; dv[i * 3] = dv[i * 3 + 1] = dv[i * 3 + 2] = 0; }
    }
    P.needsUpdate = true;
    this.drops.visible = any || t >= 0.55;
    this.drops.material.opacity = t > 3 ? Math.max(0, 0.85 - (t - 3) * 0.4) : 0.85;
  }
}
