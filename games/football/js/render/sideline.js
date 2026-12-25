// Be a Pro: your player on the sideline while he's off the field, and the small gold ring
// and name tag that mark him while he's on it. Purely visual.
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

export class ProMarker {
  constructor(root, rp) {
    // the same size as the ring under the player you control in the other modes
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.76, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.7, depthWrite: false }));
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTexture(rp), depthTest: false, transparent: true, opacity: 0.9 }));
    this.tag.renderOrder = 12;
    root.add(this.ring, this.tag);
    this.hide();
  }

  hide() { this.ring.visible = this.tag.visible = false; }

  // ring: he has no ring of his own yet. named: show his name too (between plays).
  show(x, y, z, { ring, named }) {
    this.ring.visible = ring;
    this.ring.position.set(x, 0.034, z);
    this.tag.visible = named;
    this.tag.scale.set(1.7, 0.34, 1);
    this.tag.position.set(x, 3.25 + y, z);
  }

  tagOnly(x, z) {
    this.hide();
    this.tag.visible = true;
    this.tag.scale.set(1.1, 0.22, 1); // the camera is right behind him
    this.tag.position.set(x, 2.2, z);
  }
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
