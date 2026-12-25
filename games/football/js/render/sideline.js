// Be a Pro: your player on the sideline while he's off the field, and the gold spotlight and
// name tag that pick him out while he's on it. Purely visual.
import * as THREE from "three";
import { PlayerModel } from "./players.js";

const GOLD = 0xffd23f;
// where a few teammates stand around him: [toward the bench, along the sideline]
// (the last two pass in front of the coach, not through him)
const MATES = [[0.9, 2.3], [0.2, 4.2], [0, -4.4], [-0.1, -6.2]];

const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

export class Sideline {
  constructor(root, { look, shadows, blobGeo, blobMat }) {
    this.people = Array.from({ length: MATES.length + 1 }, (_, i) => {
      const md = new PlayerModel(look, shadows);
      root.add(md.root);
      const blob = new THREE.Mesh(blobGeo, blobMat);
      blob.rotation.x = -Math.PI / 2;
      root.add(blob);
      return { md, blob, b: { x: 0, y: 0, z: 0, vx: 0, vz: 0, face: 0, state: "ok", stT: 0, anim: "", pos: "", slot: "", idx: 300 + i, hasBall: false } };
    });
    this.me = this.people[0];
    this.hide();
  }

  hide() {
    this.on = false;
    for (const p of this.people) p.md.root.visible = p.blob.visible = false;
  }

  // Who is standing there: your pro, and teammates who aren't in the play.
  pickPeople(m) {
    const out = new Set(m.bodies.map((b) => b.rp?.id));
    const pro = m.proPlayer();
    const mates = m.teams[m.userTeam].def.roster.filter((p) => p !== pro && !out.has(p.id));
    this.people.forEach((x, i) => { x.rp = i ? mates[i - 1] || null : pro; if (x.rp) x.md.setPlayer(x.rp); });
  }

  update(dt, m, B, shadows) {
    const spot = m.coachSpot(m.userTeam, B.z);
    if (m.play !== this.play || !this.on) { this.play = m.play; this.pickPeople(m); }
    this.people.forEach((p, i) => {
      const b = p.b;
      const [dx, dz] = i ? MATES[i - 1] : [0, 0];
      // the coach stands near the middle: they line up a few yards down from him
      const tx = spot.x - spot.side * (1.4 - dx), tz = spot.z * 0.9 + 6 + dz;
      if (!this.on) { b.x = tx; b.z = tz; b.vx = b.vz = 0; b.face = Math.atan2(-spot.side, 0); }
      // follow the ball up and down the sideline: set off once it's a few yards away (not all at
      // the same moment), jog if it's far, and stop when level with it
      const d = tz - b.z, far = Math.abs(d);
      if (!this.on) p.go = false;
      p.go = far > (p.go ? 0.5 : 2.2 + (i * 0.7) % 1.5);
      const sp = p.go ? Math.sign(d) * Math.min(far > 9 ? 4.5 : 2, 0.4 + far * 0.7) : 0;
      b.vz += (sp - b.vz) * Math.min(1, dt * 3);
      if (!p.go && Math.abs(b.vz) < 0.05) b.vz = 0;
      b.x = tx; b.z += b.vz * dt;
      // he turns the way he's walking and keeps his eyes on the ball
      b.gazeAt = Math.atan2(B.x - b.x, (B.z - b.z) * 0.6);
      const along = wrap((b.vz < 0 ? Math.PI : 0) - b.gazeAt) * Math.min(1, Math.abs(b.vz) / 1.2);
      const want = b.gazeAt + Math.max(-0.95, Math.min(0.95, along));
      b.face += wrap(want - b.face) * Math.min(1, dt * 4);
      b.state = m.phase === "final" && m.winner >= 0 ? (m.winner === m.userTeam ? "celebrate" : "dejected") : "ok";
      p.md.root.visible = !!p.rp;
      p.blob.visible = !!p.rp && !shadows;
      if (!p.rp) return;
      p.md.animate(b, dt, false);
      p.md.root.position.set(b.x, p.md.rootY, b.z);
      p.md.root.rotation.set(0, b.face, 0);
      p.blob.position.set(b.x, 0.015, b.z);
    });
    this.on = true;
  }
}

export class ProSpotlight {
  constructor(root, rp) {
    const basic = (o) => new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o });
    // a column of light that fades out toward the top
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.95, 9, 28, 1, true).translate(0, 4.5, 0),
      basic({ map: fadeTexture(), opacity: 0.5, blending: THREE.AdditiveBlending, fog: false }));
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(1.35, 36).rotateX(-Math.PI / 2), basic({ opacity: 0.38 }));
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.52, 44).rotateX(-Math.PI / 2), basic({ opacity: 0.95 }));
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTexture(rp), depthTest: false, transparent: true }));
    this.tag.scale.set(2.9, 0.58, 1);
    this.tag.renderOrder = 12;
    root.add(this.beam, this.glow, this.ring, this.tag);
    this.hide();
  }

  hide() { this.beam.visible = this.glow.visible = this.ring.visible = this.tag.visible = false; }

  show(x, y, z, time, standing) {
    this.beam.visible = this.glow.visible = this.ring.visible = this.tag.visible = true;
    this.tag.scale.set(2.9, 0.58, 1);
    this.beam.position.set(x, 0.03, z);
    this.glow.position.set(x, 0.028, z);
    this.ring.position.set(x, 0.034, z);
    this.ring.scale.setScalar(1 + Math.sin(time * 5) * 0.07);
    this.beam.material.opacity = 0.45 + Math.sin(time * 5) * 0.08;
    this.tag.position.set(x, (standing ? 3.4 : 1.9) + y, z);
  }

  tagOnly(x, z) {
    this.hide();
    this.tag.visible = true;
    this.tag.scale.set(1.1, 0.22, 1); // the camera is right behind him
    this.tag.position.set(x, 2.2, z);
  }
}

function fadeTexture() {
  const c = document.createElement("canvas");
  c.width = 4; c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, "rgba(255,255,255,0)");
  gr.addColorStop(1, "rgba(255,255,255,1)");
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

function tagTexture(rp) {
  const c = document.createElement("canvas");
  c.width = 480; c.height = 96;
  const g = c.getContext("2d");
  const text = rp ? `#${rp.num} ${rp.last.toUpperCase()}` : "YOU";
  let size = 58;
  do { g.font = `800 ${size}px system-ui, sans-serif`; size -= 2; } while (g.measureText(text).width > 420 && size > 20);
  const w = Math.min(476, g.measureText(text).width + 48);
  g.fillStyle = "#ffd23f";
  g.beginPath(); g.roundRect((480 - w) / 2, 6, w, 84, 16); g.fill();
  g.fillStyle = "#111"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, 240, 51);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
