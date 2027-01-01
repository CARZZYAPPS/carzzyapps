// Behind the main menu: your car on a coast road at sunset. The car stays put and everything else goes by.
import * as THREE from "three";
import { rng } from "../engine/util.js";
import { box, cyl, join, texture, tint } from "./build.js";
import { mountains, palmTree, rock } from "./props.js";
import { makeSky, skyLight } from "./sky.js";

const LONG = 260, SPEED = 46, W = 11;      // yards of road, yards a second, how wide

export class MenuRoad {
  constructor(gl, high) {
    const g = (this.node = new THREE.Group()), r = rng(11);
    this.sky = makeSky({ top: "#2b2f86", mid: "#ff8d78", low: "#6a3f66", sun: [0.34, 0.15, -1], sunColor: "#ffb765", sunGlow: 1.05, sunSize: 0.0016, clouds: 0.85, stars: 0.25 });
    this.light = skyLight(gl, this.sky, "#3a2c38");
    this.fog = new THREE.Fog("#f08a7a", 110, 760);
    const road = texture(512, 1024, (c, w, h) => {
      c.fillStyle = "#3b3a42"; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 15000; i++) { c.fillStyle = r() < 0.5 ? "rgba(0,0,0,.16)" : "rgba(255,255,255,.06)"; c.fillRect(r() * w, r() * h, 2, 3); }
      for (const x of [0.3, 0.7]) { const f = c.createLinearGradient((x - 0.1) * w, 0, (x + 0.1) * w, 0); f.addColorStop(0, "rgba(0,0,0,0)"); f.addColorStop(0.5, "rgba(0,0,0,.22)"); f.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = f; c.fillRect(0, 0, w, h); }
      c.fillStyle = "#f3ece0"; c.fillRect(w * 0.035, 0, 9, h); c.fillRect(w * 0.965 - 9, 0, 9, h); for (let i = 0; i < 2; i++) c.fillRect(w / 2 - 5, i * h * 0.5, 10, h * 0.22);
    }, { repeat: [1, LONG / 26] });
    this.road = road;
    const flat = (w, x, y, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, LONG * 2.4).rotateX(-Math.PI / 2), mat); m.position.set(x, y, -LONG * 0.8); m.receiveShadow = true; g.add(m); return m; };
    road.repeat.set(1, (LONG * 2.4) / 26);
    flat(W, -2.2, 0, new THREE.MeshStandardMaterial({ map: road, roughness: 0.78 }));
    flat(5, -2.2 - W / 2 - 2.5, -0.03, new THREE.MeshStandardMaterial({ color: "#8a6a4c", roughness: 1 }));
    flat(3, -2.2 + W / 2 + 1.5, -0.03, new THREE.MeshStandardMaterial({ color: "#8a6a4c", roughness: 1 }));
    // the sea on one side, hills on the other
    this.waves = texture(256, 256, (c, w) => { c.fillStyle = "#808080"; c.fillRect(0, 0, w, w); for (let i = 0; i < 900; i++) { const v = (r() * 255) | 0; c.fillStyle = `rgba(${v},${v},${v},.3)`; c.fillRect(r() * w - 20, r() * w, 20 + r() * 50, 1 + r() * 3); } }, { repeat: [90, 90], srgb: false });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#3b4a86", roughness: 0.2, metalness: 0.75, bumpMap: this.waves, bumpScale: 2.5 }));
    sea.position.set(1305.4, -3.5, -500); g.add(sea);
    const land = new THREE.Mesh(new THREE.PlaneGeometry(1600, 2600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#5b4a3c", roughness: 1 })); land.position.set(-811, -0.4, -500); g.add(land);
    // far coast across the water, and the hills behind the palms
    for (const [o, x] of [[{ seed: 4, radius: 1500, height: 130, y: -6, colors: ["#8d5a86", "#c27a90"] }, 0], [{ seed: 9, radius: 600, height: 66, y: -6, colors: ["#4b3357", "#7a4a6c"] }, -960]]) { const m = mountains(o), mesh = m.isObject3D ? m : new THREE.Mesh(m); if (!m.isObject3D || x) mesh.material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }); mesh.position.x = x; g.add(mesh); }
    // what goes by: [thing, how far apart, where it can stand]
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    this.rows = [];
    const row = (geo, gap, place) => { const n = Math.floor((LONG * 1.25) / gap), m = new THREE.InstancedMesh(geo, mat, n), at = Array.from({ length: n }, (_, i) => place(i)); m.castShadow = false; m.frustumCulled = false; g.add(m); this.rows.push({ m, gap, n, at }); };
    const left = -2.2 + W / 2, right = -2.2 - W / 2;       // the sea's side and the hills'
    row(join([tint(box(0.08, 0.13, 4.02, { p: [0, 0.72, 0] }), "#b9bcc8"), tint(box(0.08, 0.13, 4.02, { p: [0, 0.5, 0] }), "#9a9dab"), tint(box(0.04, 0.12, 4.02, { p: [-0.03, 0.61, 0] }), "#6e7180"), tint(box(0.14, 0.8, 0.14, { p: [-0.1, 0.4, 0] }), "#767c86")]), 4, () => ({ x: left + 1.1, k: 1, a: Math.PI }));
    row(join([tint(box(0.5, 0.2, 2, { p: [0, 0.05, -1] }), "#d8321f"), tint(box(0.5, 0.2, 2, { p: [0, 0.05, 1] }), "#f2efe8")]), 4, () => ({ x: right - 0.25, k: 1, a: 0 }));
    row(join([tint(cyl(0.07, 0.12, 8, 8, { p: [0, 4, 0] }), "#4a4f58"), tint(box(2.4, 0.1, 0.16, { p: [-1.1, 7.95, 0] }), "#4a4f58"), tint(box(0.8, 0.09, 0.3, { p: [-2, 7.86, 0] }), "#fff1c8")]), 40, () => ({ x: right - 1.5, k: 1, a: Math.PI }));
    for (const s of [1, 2, 3]) row(palmTree(s), 34, (i) => ({ x: right - 4 - r() * 16, k: 0.9 + r() * 0.5, a: r() * 6, z: s * 11 + r() * 8 }));
    row(palmTree(5), 65, () => ({ x: left + 2.5, k: 0.9 + r() * 0.3, a: r() * 6, z: r() * 20 }));
    row(rock(2, ["#6a4f42", "#94705a"]), 15, () => ({ x: right - 7 - r() * 22, k: 0.8 + r() * 2.2, a: r() * 6, z: r() * 9 }));
    row(rock(5, ["#4d3d40", "#7a5c55"]), 9, () => ({ x: left + 3.6 + r() * 2, k: 0.8 + r() * 1.1, a: r() * 6, z: r() * 9, y: -2.4 }));
    // the low sun behind, and some light on the side you see
    const sun = new THREE.DirectionalLight("#ffa060", 2.4); sun.position.set(10, 6, -28); sun.castShadow = high; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 5, far: 60 }); sun.shadow.bias = -0.0005; sun.shadow.radius = 4;
    const fill = new THREE.DirectionalLight("#ffe3d6", 2.3); fill.position.set(-5, 5, 10);
    g.add(sun, sun.target, fill);
    this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3();
    this.far = 0; this.update(0);
  }
  get speed() { return SPEED; }
  update(dt) {
    this.far += SPEED * dt;
    this.road.offset.y = (this.far / 26) % 1;
    this.waves.offset.y = (this.far / 29) % 1;
    for (const { m, gap, n, at } of this.rows) {
      const all = n * gap;
      at.forEach((o, i) => { const z = ((((i * gap + (o.z || 0) - this.far) % all) + all) % all) - all + 30; this.M.compose(this.p.set(o.x, o.y || 0, z), this.q.setFromEuler(this.e.set(0, o.a, 0)), this.s.setScalar(o.k)); m.setMatrixAt(i, this.M); });
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
