// What a team runs out of in the opening scene: an inflatable tunnel in its colors by the end zone
// wall, with smoke rolling out of it. Only there during the scene.
import * as THREE from "three";
import { contrastText } from "./textures.js";
import { drawLogo } from "./logos.js";

const R = 2.7, SIDE = 2, DEPTH = 6, THICK = 0.62, PUFFS = 26;
export const TUNNEL = { x: 13, z: 68.2 };   // where its back is (the wall is at 68.7)

let puff = null;
function puffTexture() {
  if (puff) return puff;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4, d = 30 * Math.sqrt(i / 26), x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 20 + (i * 7) % 12, f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, "rgba(255,255,255,0.16)"); f.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = f; g.fillRect(0, 0, 128, 128);
  }
  puff = new THREE.CanvasTexture(c); puff.userData.keep = true;
  return puff;
}
function signTexture(team) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 96;
  const g = c.getContext("2d");
  g.fillStyle = team.primary; g.fillRect(0, 0, 512, 96);
  g.fillStyle = contrastText(team.primary); g.textAlign = "center"; g.textBaseline = "middle"; g.font = '900 64px "Arial Black", Impact, sans-serif';
  g.fillText(team.name.toUpperCase(), 256, 52, 480);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function logoTexture(team) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  drawLogo(c.getContext("2d"), 128, 128, 118, team);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Entrance {
  // end: 1 or -1, which end zone it's at
  constructor(root, team, end, { shadows, night }) {
    const g = this.root = new THREE.Group();
    g.position.set(TUNNEL.x * end, 0, TUNNEL.z * end); g.rotation.y = end > 0 ? Math.PI : 0;   // opens toward the field (its own +z)
    root.add(g);
    const mat = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, side: THREE.DoubleSide, ...more });
    // the arch, seen from the front: two posts and half a circle
    const arch = (r) => { const s = new THREE.Shape(); s.moveTo(-r, 0); s.lineTo(-r, SIDE); s.absarc(0, SIDE, r, Math.PI, 0, true); s.lineTo(r, 0); return s; };
    const shell = new THREE.Mesh(new THREE.ExtrudeGeometry(arch(R + 0.25), { depth: DEPTH - 1.1, bevelEnabled: false, curveSegments: 20 }), [new THREE.MeshBasicMaterial({ color: 0x050608, side: THREE.DoubleSide }), mat(team.primary)]);
    shell.castShadow = shadows; g.add(shell);
    // fat ribs, like it's blown up
    const line = (r) => { const p = []; for (let y = 0; y <= SIDE; y += SIDE / 4) p.push(new THREE.Vector3(-r, y, 0)); for (let i = 1; i <= 16; i++) { const a = Math.PI * (1 - i / 16); p.push(new THREE.Vector3(Math.cos(a) * r, SIDE + Math.sin(a) * r, 0)); } for (let y = SIDE * 0.75; y >= 0; y -= SIDE / 4) p.push(new THREE.Vector3(r, y, 0)); return new THREE.CatmullRomCurve3(p); };
    [[DEPTH - 1, team.secondary], [DEPTH - 2.1, team.primary], [DEPTH - 3.2, team.secondary]].forEach(([z, color], i) => {
      const rib = new THREE.Mesh(new THREE.TubeGeometry(line(R + THICK - i * 0.12), 48, THICK, 14), mat(color, { emissive: night ? color : 0, emissiveIntensity: 0.12 }));
      rib.position.z = z; rib.castShadow = shadows; g.add(rib);
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.05), mat("#ffffff", { map: signTexture(team), side: THREE.FrontSide }));
    sign.position.set(0, SIDE + R + THICK * 2 + 0.75, DEPTH - 1); g.add(sign);
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), new THREE.MeshBasicMaterial({ map: logoTexture(team), transparent: true }));
    badge.position.set(0, SIDE + R + THICK - 0.05, DEPTH - 0.28); g.add(badge);
    // smoke
    const light = new THREE.Color(night ? "#aab4c6" : "#f4f6f8").lerp(new THREE.Color(team.primary), 0.16);
    this.puffs = Array.from({ length: PUFFS }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), color: light, transparent: true, depthWrite: false, opacity: 0 }));
      s.renderOrder = 6; g.add(s);
      return { s, t: i / PUFFS * 2.6 };
    });
    for (const p of this.puffs) this.spawn(p);
  }
  spawn(p) {
    const a = (Math.random() - 0.5) * 1.5;
    Object.assign(p, { x: (Math.random() - 0.5) * 4, y: 0.1 + Math.random() * 0.6, z: DEPTH - 2.5, vx: Math.sin(a) * 2.6, vz: 1.4 + Math.cos(a) * 2.8, vy: 0.1 + Math.random() * 0.5, r: Math.random() * 6, size: 1.6 + Math.random() * 1.2 });
  }
  update(dt) {
    for (const p of this.puffs) {
      p.t += dt;
      if (p.t > 2.6) { p.t %= 2.6; this.spawn(p); }
      const k = p.t / 2.6, d = Math.exp(-dt * 0.7);
      p.vx *= d; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.s.position.set(p.x, p.y, p.z); p.s.scale.setScalar(p.size * (1 + k * 2.2));
      p.s.material.rotation = p.r + k * 0.8;
      p.s.material.opacity = 0.42 * Math.min(1, k * 4) * (1 - k) ** 1.2;
    }
  }
  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); for (const m of [o.material].flat()) if (m) { if (m.map && !m.map.userData.keep) m.map.dispose(); m.dispose(); } });
  }
}
