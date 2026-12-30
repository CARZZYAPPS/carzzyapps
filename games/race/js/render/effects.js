// Things that come and go: coins, boost pads, smoke, sparks, tire marks and nitro flames.
import * as THREE from "three";
import { clamp } from "../engine/util.js";
import { cyl, glow, join, put, texture, tint } from "./build.js";

// Little soft or bright dots: smoke, dust, snow, sparks.
export class Particles {
  constructor(max = 700) {
    this.max = max; this.next = 0; this.live = [];
    const g = (this.geo = new THREE.BufferGeometry());
    for (const [name, n] of [["position", 3], ["tone", 4], ["size", 1]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage));
    const mat = (glowing) => new THREE.ShaderMaterial({
      uniforms: { map: { value: glow() }, scale: { value: 500 } }, transparent: true, depthWrite: false, blending: glowing ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: "attribute vec4 tone; attribute float size; varying vec4 vT; uniform float scale; void main() { vT = tone; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = size * scale / max(.4, -p.z); }",
      fragmentShader: `varying vec4 vT; uniform sampler2D map; void main() { float a = texture2D(map, gl_PointCoord).a * vT.a; if (a < .004) discard; gl_FragColor = vec4(vT.rgb, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    });
    this.node = new THREE.Points(g, mat(false));
    this.node.frustumCulled = false; this.node.renderOrder = 6;
    this.p = Array.from({ length: max }, () => ({ life: 0 }));
    this.c = new THREE.Color();
  }
  add(o) { const p = this.p[this.next]; this.next = (this.next + 1) % this.max; Object.assign(p, { vx: 0, vy: 0, vz: 0, grow: 0, drag: 1.5, fall: 0, alpha: 1, ...o }); p.life = p.full = o.life; this.c.set(o.color); p.r = this.c.r; p.g = this.c.g; p.b = this.c.b; }
  update(dt) {
    const { position: P, tone: T, size: S } = this.geo.attributes;
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i];
      if (p.life > 0) {
        p.life -= dt;
        const k = Math.exp(-p.drag * dt);
        p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.fall * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      }
      const on = p.life > 0, f = on ? clamp(p.life / p.full, 0, 1) : 0;
      P.setXYZ(i, on ? p.x : 0, on ? p.y : -999, on ? p.z : 0); T.setXYZW(i, p.r || 0, p.g || 0, p.b || 0, on ? p.alpha * f : 0); S.setX(i, on ? p.size : 0);
    }
    P.needsUpdate = T.needsUpdate = S.needsUpdate = true;
  }
  clear() { for (const p of this.p) p.life = 0; }
  dispose() { this.geo.dispose(); this.node.material.dispose(); }
}

// Dark lines the tires leave.
export class Marks {
  constructor(max = 900, color = "#101114") {
    this.max = max; this.i = 0;
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 12), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("dark", new THREE.BufferAttribute(new Float32Array(max * 4), 1).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let k = 0; k < max; k++) idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 1, k * 4 + 3, k * 4 + 2);
    g.setIndex(idx);
    this.node = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { color: { value: new THREE.Color(color) } },
      vertexShader: "attribute float dark; varying float vD; void main() { vD = dark; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "varying float vD; uniform vec3 color; void main() { gl_FragColor = vec4(color, vD * .6); }",
    }));
    this.node.frustumCulled = false; this.node.renderOrder = 1;
    this.last = new Map();
  }
  clear() { this.last.clear(); const D = this.geo.attributes.dark; D.array.fill(0); D.needsUpdate = true; }
  // Adds a bit of line for one wheel (key) up to this spot. on: how dark, 0 lifts it.
  draw(key, x, y, z, rx, rz, on) {
    const w = 0.13, now = { l: [x - rx * w, y, z - rz * w], r: [x + rx * w, y, z + rz * w], on, x, z }, was = this.last.get(key);
    if (!on) { this.last.delete(key); return; }
    if (was) {
      const far = Math.hypot(was.x - x, was.z - z);
      if (far < 0.45) return;
      if (far < 6) {
        const P = this.geo.attributes.position, D = this.geo.attributes.dark, k = this.i * 4;
        P.setXYZ(k, ...was.l); P.setXYZ(k + 1, ...was.r); P.setXYZ(k + 2, ...now.l); P.setXYZ(k + 3, ...now.r);
        D.setX(k, was.on); D.setX(k + 1, was.on); D.setX(k + 2, on); D.setX(k + 3, on);
        P.needsUpdate = D.needsUpdate = true;
        this.i = (this.i + 1) % this.max;
      }
    }
    this.last.set(key, now);
  }
  dispose() { this.geo.dispose(); this.node.material.dispose(); }
}

// Coins on the road, turning; the ones picked up fly up and vanish.
export class Coins {
  constructor(coins) {
    this.coins = coins;
    const edge = "#d98a00", face = "#ffc21f", coin = (r, t) => put(join([tint(cyl(r, r, t, 26), edge), tint(cyl(r * 0.97, r * 0.97, t * 1.04, 26), face), tint(new THREE.TorusGeometry(r * 0.86, r * 0.09, 8, 28).rotateX(Math.PI / 2).translate(0, t * 0.5, 0), "#ffe07a"), tint(new THREE.TorusGeometry(r * 0.86, r * 0.09, 8, 28).rotateX(Math.PI / 2).translate(0, -t * 0.5, 0), "#ffe07a"), ...[1, -1].map((s) => tint(star(r * 0.5).rotateX((-s * Math.PI) / 2).translate(0, s * t * 0.62, 0), "#fff0b5"))]), { r: [Math.PI / 2, 0, 0] });
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.62, roughness: 0.24, emissive: "#ff9d00", emissiveIntensity: 0.34 });
    this.sets = [false, true].map((big) => { const list = coins.filter((c) => c.big === big), m = new THREE.InstancedMesh(coin(big ? 1.05 : 0.6, big ? 0.22 : 0.15), mat, Math.max(1, list.length)); m.count = list.length; m.frustumCulled = false; m.castShadow = true; return { list, m, big }; });
    // the big ones glow
    const g = new THREE.BufferGeometry(); this.bigs = coins.filter((c) => c.big);
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.bigs.flatMap((c) => [c.x, c.y + 1.35, c.z]), 3));
    this.halo = new THREE.Points(g, new THREE.PointsMaterial({ map: glow(), color: "#ffb52e", size: 6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
    this.halo.frustumCulled = false; this.halo.renderOrder = 4;
    this.node = new THREE.Group(); this.node.add(...this.sets.map((s) => s.m), this.halo);
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.V = new THREE.Vector3(); this.S = new THREE.Vector3(); this.Y = new THREE.Vector3(0, 1, 0);
  }
  update(t, dt, eye) {
    for (const { list, m, big } of this.sets) {
      list.forEach((c, i) => {
        c.pop = c.taken ? Math.min(1, (c.pop || 0) + dt * 3.4) : 0;
        const near = (c.x - eye.x) ** 2 + (c.z - eye.z) ** 2 < 160 * 160, s = c.taken ? (1 - c.pop) * 0.9 : near ? 1 : 0.999;
        if (!near && c.was === s) return;
        c.was = s;
        this.Q.setFromAxisAngle(this.Y, t * (big ? 2 : 2.8) + c.s * 0.12 + c.pop * 9);
        m.setMatrixAt(i, this.M.compose(this.V.set(c.x, c.y + (big ? 1.4 : 0.95) + Math.sin(t * 2.4 + c.s) * 0.07 + c.pop * 2.6, c.z), this.Q, this.S.setScalar(Math.max(0.001, s))));
        m.instanceMatrix.needsUpdate = true;
      });
    }
    const P = this.halo.geometry.attributes.position;
    this.bigs.forEach((c, i) => P.setY(i, c.taken ? -999 : c.y + 1.35)); P.needsUpdate = true;
  }
  dispose() { for (const { m } of this.sets) { m.geometry.dispose(); m.dispose(); } this.sets[0].m.material.dispose(); this.halo.geometry.dispose(); this.halo.material.dispose(); }
}
function star(r) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, q = i % 2 ? r * 0.45 : r; s[i ? "lineTo" : "moveTo"](Math.cos(a) * q, Math.sin(a) * q); } return new THREE.ShapeGeometry(s); }

// Boost pads: moving arrows on the road.
export class Pads {
  constructor(track) {
    this.tex = texture(128, 256, (g) => { g.fillStyle = "#07242c"; g.fillRect(0, 0, 128, 256); g.lineWidth = 22; g.lineJoin = "miter"; for (let i = -1; i < 4; i++) { g.strokeStyle = i % 2 ? "#19e0ff" : "#a8f6ff"; g.beginPath(); g.moveTo(8, i * 64 + 66); g.lineTo(64, i * 64 + 22); g.lineTo(120, i * 64 + 66); g.stroke(); } }, { repeat: true });
    const geos = track.pads.map((p) => { const g = new THREE.PlaneGeometry(3.8, 7, 2, 6), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const q = track.point(p.s + P.getY(i), p.d - P.getX(i)); P.setXYZ(i, q.x, q.y + 0.05, q.z); } return g.toNonIndexed(); });
    this.node = new THREE.Mesh(join(geos, { uv: true }), new THREE.MeshBasicMaterial({ map: this.tex, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.node.renderOrder = 1;
  }
  update(t) { this.tex.offset.y = -(t * 1.4) % 1; }
  dispose() { this.tex.dispose(); this.node.geometry.dispose(); this.node.material.dispose(); }
}

// The flame behind a car on nitro.
let flameGeo = null;
export class Flame {
  constructor(model, look = { colors: ["#2f7bff", "#9be8ff"] }) {
    flameGeo ||= new THREE.ConeGeometry(0.17, 1.5, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.75);
    this.node = new THREE.Group();
    this.parts = [[look.colors[0], 1], [look.colors[1], 0.55]].map(([color, s]) => { const m = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.scale.set(s, s, s); return m; });
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: look.colors[0], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 })); this.halo.scale.setScalar(1.9);
    this.pairs = [-0.3, 0.3].map((x) => { const g = new THREE.Group(); g.position.x = x; g.add(...this.parts.map((p) => p.clone())); return g; });
    this.node.add(...this.pairs, this.halo);
    this.node.position.set(0, model.exhaust.y, model.exhaust.z);
    this.node.visible = false;
    this.k = 0; this.shift = look.shift && [this.parts[0].material, this.halo.material];
    model.root.add(this.node);
  }
  update(dt, on) { this.k += ((on ? 1 : 0) - this.k) * Math.min(1, dt * 12); this.node.visible = this.k > 0.03; if (this.node.visible) { if (this.shift) for (const m of this.shift) m.color.setHSL((performance.now() / 700) % 1, 1, 0.55); for (const g of this.pairs) g.scale.set(this.k, this.k, this.k * (0.8 + Math.random() * 0.5)); this.halo.material.opacity = this.k * (0.55 + Math.random() * 0.2); } }
}

// Light under a car, on the road.
let underGeo = null;
export class Under {
  constructor(model, look) {
    underGeo ||= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ map: glow(), color: look.color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.node = new THREE.Mesh(underGeo, this.mat); this.node.scale.set(4.4, 1, 7.4); this.node.position.y = 0.05; this.node.renderOrder = 2;
    this.shift = look.shift;
    model.root.add(this.node);
  }
  update(on) { this.node.visible = on; if (this.shift) this.mat.color.setHSL((performance.now() / 3600) % 1, 1, 0.55); }
  dispose() { this.node.removeFromParent(); this.mat.dispose(); }
}
