// Builds a map: road, barriers, land, scenery, sky and light. THEMES says how each map looks; `dress` adds what only it has.
import * as THREE from "three";
import { clamp, lerp, mod, rng, smooth } from "../engine/util.js";
import { Ground, strip, stretches } from "./ground.js";
import { makeSky, skyLight } from "./sky.js";
import * as P from "./props.js";
import { DRESS_PLACES, PLACES, islandTheme } from "./places.js";
import { DECKS, Deck } from "./decks.js";
import { rampPaint } from "./craft.js";
import { ball, box, cyl, dispose, glow, join, put, softBox, texture, tint } from "./build.js";

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1));

const THEMES = {
  speedway: {
    sky: { top: "#1f6fd0", mid: "#bfe0f5", low: "#9dbb8c", sun: [0.4, 0.66, 0.52], sunColor: "#fff3d8", clouds: 0.75 },
    fog: ["#c3dcee", 320, 1600], sun: ["#fff2da", 3.1], env: 0.62, exposure: 0.92, floor: "#8aa06a",
    road: { base: "#54575d", line: "#f7f5ee", edge: "#f7f5ee", rough: 0.9, oval: true }, curb: null, wall: "speedway", arrows: null,
    stands: { parts: [[-125, 120, 1]], rows: 13, full: 0.74 },
    shape: (p) => (p.inside ? 2.7 : 2.7 + (p.noise(p.x / 110, p.z / 110, 3) + 0.3) * 16 * smooth(70, 220, p.dist)),
    color: (p) => {
      const n = p.noise(p.x / 30, p.z / 30, 2), mown = p.inside || p.dist < 45 ? (Math.floor((p.x + p.z) / 14) % 2 ? 0.12 : -0.12) : 0;
      return mix("#4f8f35", "#86b34c", 0.45 + n * 0.6 + mown);
    },
  },
  palm: {
    sky: { top: "#1467c8", mid: "#a9ddf5", low: "#7fc4dc", sun: [0.45, 0.62, 0.5], sunColor: "#fff1cf", clouds: 0.85 },
    fog: ["#b4def2", 260, 1500], sun: ["#fff0d2", 3.1], env: 0.62, exposure: 0.92, floor: "#c8b98c",
    road: { base: "#5d6066", line: "#f7f5ee", edge: "#f7f5ee", rough: 0.92 }, curb: ["#e2332d", "#f6f3ea"], wall: "blocks", blocks: ["#f4f1e8", "#12a7a0"], arrows: ["#f6f3ea", "#e2332d"],
    shape: (p) => {
      const n = p.noise(p.x / 90, p.z / 90, 3);
      if (p.inside) return p.base + (n + 0.25) * 9 * smooth(25, 90, p.dist);
      const shore = 46 + n * 22;
      return lerp(p.base - 0.8 + n * 1.2, -9, smooth(shore - 18, shore + 48, p.dist));
    },
    color: (p) => {
      const n = p.noise(p.x / 26, p.z / 26, 2), sand = mix("#e9d6a0", "#d9bf83", 0.5 + n), grass = mix("#5f9e3a", "#8fbf4b", 0.5 + n * 0.9);
      const k = p.inside ? 1 - smooth(0.55, 0.9, p.steep) : smooth(34, 22, p.dist) * smooth(1.2, 2.4, p.h + n);
      return sand.lerp(grass, smooth(0.35, 0.65, k + n * 0.35));
    },
  },
  pine: {
    sky: { top: "#2b5fa8", mid: "#f3cfa0", low: "#b98f6c", sun: [-0.62, 0.3, 0.55], sunColor: "#ffc27a", sunGlow: 1.25, clouds: 0.7 },
    fog: ["#e3c7a4", 140, 1250], sun: ["#ffcf94", 3.3], env: 0.6, exposure: 0.92, floor: "#58623a",
    road: { base: "#54565a", line: "#f0c419", edge: "#f3f1ea", rough: 0.94 }, curb: ["#d6d2c6", "#c23b22"], wall: "rail", arrows: ["#f0c419", "#17181b"],
    shape: (p) => { const n = p.noise(p.x / 120, p.z / 120, 4), lake = smooth(20, 90, -p.z) * smooth(20, 70, p.dist); return p.base + n * 16 * smooth(22, 110, p.dist) + smooth(80, 260, p.dist) * 22 * (1 - lake) - lake * 15; },
    color: (p) => { const n = p.noise(p.x / 22, p.z / 22, 3), g = mix("#4c6b2c", "#8a8f3c", 0.45 + n * 0.8); if (p.h < 3.4) g.lerp(new THREE.Color("#a08a60"), smooth(3.4, 2.2, p.h)); return g.lerp(new THREE.Color("#7a6f63"), smooth(0.22, 0.42, p.steep)); },
  },
  canyon: {
    sky: { top: "#2a6fc4", mid: "#f7d9b0", low: "#c98a5b", sun: [0.5, 0.5, -0.6], sunColor: "#ffe3b0", sunGlow: 1.1, clouds: 0.35 },
    fog: ["#efc99b", 170, 1300], sun: ["#ffe0b4", 3.5], env: 0.62, exposure: 0.9, floor: "#b06a3c",
    road: { base: "#6a5f58", line: "#f7e8c8", edge: "#f7e8c8", rough: 0.96 }, curb: ["#f3e4c5", "#b8441d"], wall: "rail", arrows: ["#f7e8c8", "#a63a16"],
    shape: (p) => {
      const n = p.noise(p.x / 75, p.z / 75, 4), m = p.noise(p.x / 210 + 7, p.z / 210, 2), d = p.dist + n * 34 + m * 26, open = p.inside && m > 0.18;
      let h = p.base + n * 1.5;
      for (const [at, up] of [[34, 13], [54, 12], [84, 17], [130, 15]]) h += up * smooth(at, at + 7, d) * (open ? 0.12 : 1);
      return h + n * 2;
    },
    color: (p) => {
      const band = Math.sin(p.h * 0.95 + p.noise(p.x / 60, p.z / 60, 2) * 2.2) * 0.5 + 0.5, wall = mix("#a5401f", "#e2915a", band), n = p.noise(p.x / 20, p.z / 20, 2);
      if (Math.sin(p.h * 2.7 + 1) > 0.86) wall.lerp(new THREE.Color("#f3d2a4"), 0.5);
      return mix("#d08a50", "#bb6a38", 0.5 + n).lerp(wall, smooth(0.12, 0.34, p.steep));
    },
    flat: true, cell: 4.6,
  },
  neon: {
    sky: { top: "#03040f", mid: "#1c1445", low: "#080612", sun: [-0.3, 0.5, 0.7], sunColor: "#8fa4ff", sunGlow: 0.35, sunSize: 0.0016, stars: 0.5 },
    fog: ["#150f36", 90, 820], sun: ["#8ea2ff", 0.85], env: 2.2, exposure: 1.2, floor: "#2a2140", night: true, fill: ["#8a8fff", "#ff7fc0", 1.5],
    road: { base: "#474a58", line: "#f3f6ff", edge: "#f3f6ff", rough: 0.36 }, curb: ["#ff2e88", "#1b1d26"], wall: "neon", arrows: ["#12131c", "#ff2e88"],
    shape: (p) => p.base - 0.2 - 1.2 * smooth(30, 60, p.dist), color: (p) => mix("#2a2c3a", "#3a3c4e", 0.5 + p.noise(p.x / 9, p.z / 9, 2)), blend: 12, margin: 330, cell: 7,
  },
  frost: {
    sky: { top: "#0f2a63", mid: "#a9c9ec", low: "#8fb0d6", sun: [0.6, 0.42, 0.35], sunColor: "#ffe6d2", sunGlow: 0.9, stars: 0.3, aurora: 0.95 },
    fog: ["#b3cdea", 110, 1250], sun: ["#fff0e0", 3.6], env: 1.1, exposure: 1, floor: "#cfe0f2",
    road: { base: "#8298b0", line: "#ffffff", edge: "#e2574c", rough: 0.62, ice: true }, curb: ["#2f6fd0", "#ffffff"], wall: "snow", arrows: ["#ffffff", "#1f5fc4"],
    shape: (p) => { const n = p.noise(p.x / 100, p.z / 100, 4); return p.base + n * 13 * smooth(20, 90, p.dist) + smooth(70, 240, p.dist) * 34 * (0.8 + n) * (p.inside ? 0.25 : 1); },
    color: (p) => mix("#f4f8ff", "#cfdff2", 0.5 + p.noise(p.x / 30, p.z / 30, 3)).lerp(mix("#6f7f95", "#8ea0b8", 0.5 + p.noise(p.x / 8, p.z / 8, 2)), smooth(0.3, 0.46, p.steep)),
  },
  star: {
    sky: { top: "#05020f", mid: "#0b0620", low: "#05020f", sun: [0.4, 0.35, -0.8], sunColor: "#ffd6a0", sunGlow: 1.1, sunSize: 0.0009, stars: 1.6, nebula: 0.62 },
    fog: ["#0a0518", 500, 2400], sun: ["#cfd8ff", 2], env: 1.7, exposure: 1.05, fill: ["#b9a6ff", "#5a3fb0", 0.8], floor: "#1a1040", night: true,
    road: { star: true }, curb: null, wall: "light", arrows: ["#150b33", "#6bffe6"], space: true,
  },
};

Object.assign(THEMES, PLACES, DECKS, { island: islandTheme(THEMES.palm) });

export class World {
  constructor(track, renderer, { high = true } = {}) {
    const map = track.map, T = (this.theme = THEMES[map.id] || THEMES.palm);
    Object.assign(this, { track, map, high, r: rng(map.seed), root: new THREE.Group(), moving: [] });
    this.shine = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 });
    this.matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
    this.facet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true });
    this.sky = makeSky(T.sky);
    this.root.add(this.sky);
    this.light = skyLight(renderer, this.sky, T.floor);
    const sun = (this.sun = new THREE.DirectionalLight(...T.sun));
    this.sunDir = new THREE.Vector3(...T.sky.sun).normalize();
    if (high) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -58, right: 58, top: 58, bottom: -58, near: 1, far: 320 });
      sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
    }
    this.root.add(sun, sun.target);
    if (T.fill) this.root.add(new THREE.HemisphereLight(...T.fill));
    if (!T.space) {
      this.ground = new Ground(track, { shape: T.shape, color: T.color, seed: map.seed, blend: T.blend, margin: T.margin, cell: (T.cell || 5) * (high ? 1 : 1.35), flat: T.flat });
      this.root.add(this.ground.mesh);
    }
    this.buildRoad();
    this.buildBarrier();
    this.buildRamps();
    this.lamps = [];
    if (T.start !== false) this.buildStart();
    this.buildArrows();
    if (T.craft) this.deck = new Deck(this); else this.dress();
  }

  apply(scene, renderer) {
    const T = this.theme;
    scene.environment = this.light.texture; scene.environmentIntensity = T.env;
    scene.fog = this.fog = new THREE.Fog(...T.fog);
    scene.background = null;
    renderer.toneMappingExposure = T.exposure;
  }

  add(geo, mat, { cast = false, receive = false, order } = {}) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast && this.high; m.receiveShadow = receive; if (order) m.renderOrder = order; this.root.add(m); return m; }

  // Mountains far away, all around the map.
  range(opts, mat) { const m = this.add(P.mountains(opts), mat), [x, z] = this.ground.middle; m.position.set(x, 0, z); return m; }

  // Many copies of one shape. spots: { x, y, z, a (angle), s (size or [x, y, z]), color }
  copies(geo, mat, spots, { cast = true, receive = false } = {}) {
    if (!spots.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, spots.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
    spots.forEach((p, i) => {
      const s = p.s ?? 1;
      m.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromEuler(E.set(p.tx || 0, p.a || 0, p.tz || 0)), Array.isArray(s) ? S.set(...s) : S.set(s, s, s)));
      if (p.color) m.setColorAt(i, C.set(p.color));
    });
    m.castShadow = cast && this.high; m.receiveShadow = receive;
    m.computeBoundingSphere();
    this.root.add(m);
    return m;
  }

  // Random places on the land, away from the road. ok: (x, z, distance, height) => keep it?
  scatter(count, min, max, ok = () => true, size = [0.8, 1.3]) {
    const G = this.ground, r = this.r, out = [];
    for (let i = 0; i < count * 14 && out.length < count; i++) {
      const x = r.range(G.x0 + 8, G.x1 - 8), z = r.range(G.z0 + 8, G.z1 - 8), d = G.distance(x, z);
      if (d < this.track.wall + min || d > max) continue;
      const y = G.height(x, z);
      if (ok(x, z, d, y)) out.push({ x, y: y - 0.12, z, a: r() * 6.28, s: r.range(...size) });
    }
    return out;
  }
  // Places beside the road, every `gap` meters. fn: (s, side) => distance from the middle, or null for none.
  beside(gap, fn, { start = 0, sides = [1, -1] } = {}) {
    const T = this.track, out = [];
    for (let s = start; s < T.length - gap * 0.5; s += gap) for (const side of sides) {
      const d = T.here(s) ? fn(s, side) : null;
      if (d == null) continue;
      const p = T.point(s, d * side), y = this.ground ? Math.abs(d) > T.wall + 1.5 ? this.ground.height(p.x, p.z) : p.y : p.y;
      out.push({ x: p.x, y, z: p.z, a: p.yaw, side, s_: s });
    }
    return out;
  }

  // ---------- Road ----------
  buildRoad() {
    const T = this.track, th = this.theme, R = th.road, hw = T.hw;
    if (R.star) return this.buildStarRoad();
    const W = 512, H = 1024, meters = 24, px = W / (hw * 2);
    const tex = texture(W, H, (g) => {
      g.fillStyle = R.base; g.fillRect(0, 0, W, H);
      const r = rng(5);
      for (let i = 0; i < 26000; i++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.05 + r() * 0.14})` : `rgba(255,255,255,${0.02 + r() * 0.09})`; g.fillRect(r() * W, r() * H, 1 + r() * 2.2, 1 + r() * 2.2); }
      for (const x of [0.27, 0.42, 0.58, 0.73]) { const f = g.createLinearGradient((x - 0.06) * W, 0, (x + 0.06) * W, 0); f.addColorStop(0, "rgba(0,0,0,0)"); f.addColorStop(0.5, R.ice ? "rgba(30,60,95,.16)" : "rgba(0,0,0,.17)"); f.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = f; g.fillRect((x - 0.06) * W, 0, 0.12 * W, H); }
      if (R.ice) for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.2})`; g.beginPath(); g.ellipse(r() * W, r() * H, 8 + r() * 60, 5 + r() * 26, r() * 3, 0, 7); g.fill(); }
      else if (!R.oval) for (let i = 0; i < 9; i++) { g.strokeStyle = "rgba(0,0,0,.2)"; g.lineWidth = 1.5; g.beginPath(); let x = r() * W, y = r() * H; g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (r() - 0.5) * 50; y += r() * 40; g.lineTo(x, y); } g.stroke(); }
      g.fillStyle = R.edge; g.globalAlpha = 0.92;
      for (const x of [0.55, hw * 2 - 0.55]) g.fillRect((x - 0.12) * px, 0, 0.24 * px, H);
      if (R.oval) { g.fillStyle = "#f5c518"; for (const x of [2.1, 2.6]) g.fillRect((x - 0.12) * px, 0, 0.24 * px, H); }   // the double line along the inside
      g.fillStyle = R.line;
      if (!R.oval) for (let i = 0; i < 2; i++) g.fillRect(W / 2 - 0.1 * px, (i / 2) * H, 0.2 * px, H * 0.18);
      g.globalAlpha = 1;
    }, { repeat: true, aniso: 16 });
    this.roadMat = new THREE.MeshStandardMaterial({ map: tex, roughness: R.rough, metalness: R.rough < 0.5 ? 0.12 : 0 });
    this.add(strip(T, [[-hw, 0], [hw, 0]], { v: meters }), this.roadMat, { receive: true });
    // curbs through the corners
    if (th.curb) this.buildCurbs();
    this.buildVerge();
  }

  buildCurbs() {
    const T = this.track, th = this.theme, hw = T.hw, [a, b] = th.curb, curb = texture(8, 64, (g) => { g.fillStyle = a; g.fillRect(0, 0, 8, 32); g.fillStyle = b; g.fillRect(0, 32, 8, 32); }, { repeat: true });
    curb.magFilter = THREE.NearestFilter;
    const curbMat = new THREE.MeshStandardMaterial({ map: curb, roughness: 0.7, side: THREE.DoubleSide, ...(th.night ? { emissive: "#ffffff", emissiveMap: curb, emissiveIntensity: 0.5 } : {}) });
    const bits = stretches(T, (i) => Math.abs(T.k[i]) > 0.0062, 7).flatMap(([from, to]) => [1, -1].map((s) => { const p = [[hw - 0.15, 0.015], [hw + 0.3, 0.075], [hw + 0.95, 0.09], [hw + 1.02, -0.05]]; return strip(T, s > 0 ? p : p.map(([d, h]) => [-d, h]).reverse(), { from, to, v: 3.6 }); }));
    if (bits.length) this.add(join(bits, { uv: true }), curbMat, { receive: true });
  }

  // The edge between road and barrier.
  buildVerge() {
    const T = this.track, th = this.theme, hw = T.hw, G = this.ground, w = T.wall;
    if (G) {
      const color = (i, d, x, y, z) => (th.road.oval && Math.abs(d) < w + 0.5 ? new THREE.Color("#6b6e73") : Math.abs(d) < hw + 0.1 && !th.night ? G.colorAt(x, z, 3, 0, Math.abs(d), false).clone().multiplyScalar(0.86) : G.colorAt(x, z, 3, 0, Math.abs(d), false).clone());
      const geo = join([1, -1].map((s) => { const p = [[hw - 0.05, -0.03], [lerp(hw, w, 0.5), -0.015], [w + 1.2, -0.03], [w + 2.4, -0.9]]; const g = strip(T, s > 0 ? p : p.map(([d, h]) => [-d, h]).reverse(), { color }), P2 = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < P2.count; i++) U.setXY(i, P2.getX(i) / 14, P2.getZ(i) / 14); return g; }), { uv: true });
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: G.grain, roughness: th.night ? 0.5 : 0.95 });
      this.add(geo, mat, { receive: true });
    }
  }

  buildStarRoad() {
    const T = this.track, hw = T.hw, hue = (i, l = 0.6) => new THREE.Color().setHSL(mod(0.48 + (i / T.n) * 2, 1), 0.95, l);
    const tex = texture(256, 256, (g) => {
      const f = g.createLinearGradient(0, 0, 256, 0); f.addColorStop(0, "#241a5e"); f.addColorStop(0.5, "#120a35"); f.addColorStop(1, "#241a5e"); g.fillStyle = f; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = "rgba(150,170,255,.55)"; g.lineWidth = 2; for (let i = 0; i <= 6; i++) { g.beginPath(); g.moveTo((i / 6) * 256, 0); g.lineTo((i / 6) * 256, 256); g.stroke(); } for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke(); }
    }, { repeat: true, aniso: 16 });
    this.roadMat = new THREE.MeshStandardMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.55, roughness: 0.46, metalness: 0.1, side: THREE.DoubleSide });
    this.add(strip(T, [[-hw - 0.4, 0], [hw + 0.4, 0]], { v: 11 }), this.roadMat, { receive: true });
    const line = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    const edge = [-1, 1].map((s) => strip(T, [[s * (hw - 0.1) - 0.16, 0.03], [s * (hw - 0.1) + 0.16, 0.03]], { color: (i) => hue(i) }));
    edge.push(strip(T, [[-hw - 0.4, -0.02], [-hw - 0.4, -0.5], [hw + 0.4, -0.5], [hw + 0.4, -0.02]], { color: (i) => hue(i, 0.16) }));
    this.add(join(edge), line);
    // a hoop over the road now and then
    const hoops = [];
    for (let s = 60, k = 0; s < T.length - 30; s += T.length / 14, k++) { const p = T.point(s, 0); hoops.push({ x: p.x, y: p.y, z: p.z, a: p.yaw, color: hue(Math.floor(s / T.step), 0.62) }); }
    this.copies(tint(new THREE.TorusGeometry(hw + 2.6, 0.2, 8, 44), "#ffffff"), new THREE.MeshBasicMaterial({ toneMapped: false }), hoops, { cast: false });
  }

  // ---------- Ramps ----------
  // A slope on the road with arrows on it, and solid sides. (The ones at the door of a plane or rocket are part of it.)
  buildRamps() {
    const T = this.track, bumps = T.bumps.filter((b) => b.kind === "jump" || b.kind === "ramp"), [back, ink] = this.theme.ramp || ["#ff7a1c", "#ffffff"];
    if (!bumps.length) return;
    const tops = [], sides = [], n = 12, quad = (P, a, b, c, d) => P.push(...a, ...b, ...c, ...b, ...d, ...c);
    for (const b of bumps) {
      const at = (u, e, up) => { const p = T.point(b.s + u * b.len, b.d + e * (b.half - 0.3)); return [p.x, p.y + (up ? b.h * u ** b.curve + 0.02 : -0.4), p.z]; }, top = [], uv = [], side = [];
      for (let i = 0; i < n; i++) {
        const u = i / n, v = (i + 1) / n;
        quad(top, at(u, -1, 1), at(u, 1, 1), at(v, -1, 1), at(v, 1, 1)); uv.push(0, u, 1, u, 0, v, 1, u, 1, v, 0, v);
        for (const e of [-1, 1]) quad(side, at(u, e, 1), at(u, e, 0), at(v, e, 1), at(v, e, 0));
      }
      quad(side, at(1, -1, 1), at(1, 1, 1), at(1, -1, 0), at(1, 1, 0));
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(top, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); tops.push(g);
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(side, 3)); q.computeVertexNormals(); sides.push(q);
    }
    const map = rampPaint(back, ink), lit = this.theme.night ? { emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 0.55 } : {};
    this.add(join(tops, { uv: true }), new THREE.MeshStandardMaterial({ map, roughness: 0.7, side: THREE.DoubleSide, ...lit }), { cast: true, receive: true });
    this.add(tint(join(sides), "#2b2f36"), this.matte, { cast: true, receive: true });
  }

  // ---------- Barriers ----------
  buildBarrier() {
    const T = this.track, th = this.theme, w = T.wall, kind = th.wall, L = T.length;
    const twoSides = (pts, opts) => join([1, -1].map((s) => strip(T, pts.map(([d, h]) => [s * (w + d), h]), { ...opts, hug: true })), { uv: true });
    if (kind === "blocks" || kind === "neon") {
      const [a, b] = th.blocks || ["#2b2d38", "#2b2d38"], tex = texture(128, 64, (g) => { g.fillStyle = a; g.fillRect(0, 0, 128, 64); g.fillStyle = b; g.fillRect(0, 32, 128, 32); g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 0, 128, 1.5); g.fillRect(0, 32, 128, 1.5); g.fillStyle = "rgba(0,0,0,.1)"; for (let i = 0; i < 160; i++) g.fillRect(Math.random() * 128, Math.random() * 64, 3, 1); }, { repeat: true });
      this.add(twoSides([[0, -0.1], [0.12, 0.32], [0.26, 0.95], [0.56, 0.95], [0.7, 0.32], [0.8, -0.3]], { v: 7 }), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, side: THREE.DoubleSide }), { cast: true, receive: true });
      if (kind === "neon") {
        const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
        this.add(join([1, -1].map((s) => strip(T, [[s * (w + 0.18), 0.66], [s * (w + 0.22), 0.84]], { color: () => (s > 0 ? "#ff2e88" : "#19d3ff") }))), mat);
        // its light on the road's edge
        const spill = new THREE.MeshBasicMaterial({ map: texture(64, 4, (g) => { const f = g.createLinearGradient(0, 0, 64, 0); f.addColorStop(0, "rgba(255,255,255,.75)"); f.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = f; g.fillRect(0, 0, 64, 4); }), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4, side: THREE.DoubleSide });
        this.add(join([1, -1].map((s) => strip(T, [[s * w, 0.05], [s * (w - 5.5), 0.05]], { color: () => (s > 0 ? "#ff2e88" : "#19d3ff") })), { uv: true }), spill, { order: 2 });
      }
    } else if (kind === "speedway") {
      // outside: a white wall with sponsors and a fence that leans in over it. Inside: a low white wall.
      const names = texture(64, 2048, (g) => {
        g.fillStyle = "#f3f4f2"; g.fillRect(0, 0, 64, 2048); g.fillStyle = "#c81e1e"; g.fillRect(0, 0, 5, 2048); g.fillStyle = "#1746a2"; g.fillRect(59, 0, 5, 2048);
        P.ADS.slice(0, 6).forEach(([t], i) => { g.save(); g.translate(32, 170 + i * 341); g.rotate(Math.PI / 2); P.words(g, t, 0, 1, 270, 34, i % 2 ? "#1746a2" : "#c81e1e"); g.restore(); });
      }, { repeat: true });
      this.add(strip(T, [[w, -0.1], [w + 0.02, 1.25]], { v: 58 }), new THREE.MeshStandardMaterial({ map: names, roughness: 0.6, side: THREE.DoubleSide }), { cast: true, receive: true });
      this.add(join([strip(T, [[w + 0.02, 1.25], [w + 0.5, 1.25], [w + 0.55, -0.4]]), strip(T, [[-w - 0.45, -0.4], [-w - 0.4, 0.85], [-w, 0.85], [-w, -0.1]])]), new THREE.MeshStandardMaterial({ color: "#e9ebe8", roughness: 0.65, side: THREE.DoubleSide }), { cast: true, receive: true });
      const net = texture(128, 128, (g) => { g.clearRect(0, 0, 128, 128); g.strokeStyle = "rgba(200,208,216,.75)"; g.lineWidth = 2; for (let i = 0; i <= 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } }, { repeat: true });
      this.add(strip(T, [[w + 0.35, 1.2], [w + 0.35, 4.4], [w - 0.35, 5.3]], { v: 4 }), new THREE.MeshBasicMaterial({ map: net, color: "#b9c0c8", transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }), { order: 3 });
      const post = tint(join([box(0.12, 3.4, 0.12, { p: [0, 2.9, 0] }), box(0.1, 1.2, 0.1, { p: [0.35, 4.95, 0], r: [0, 0, -0.68] })]), "#8d959d");
      this.copies(post, this.matte, this.beside(L / Math.round(L / 7), () => w + 0.42, { sides: [1] }), { cast: false });
    } else if (kind === "rail") {
      this.add(twoSides([[0, 0.42], [0.09, 0.5], [0, 0.6], [0.09, 0.7], [0, 0.8]], {}), new THREE.MeshStandardMaterial({ color: "#c3c9cf", metalness: 0.75, roughness: 0.42, side: THREE.DoubleSide }), { cast: true });
      this.copies(tint(box(0.12, 1, 0.16, { p: [0, 0.32, 0] }), "#8a9097"), this.matte, this.beside(4, () => w + 0.16));
      this.copies(join([tint(box(0.1, 0.12, 0.05, { p: [0, 0.9, 0] }), "#ff5a2c")]), this.matte, this.beside(12, () => w + 0.1), { cast: false });
    } else if (kind === "snow") {
      const n = this.ground.noise;
      this.add(twoSides([[-0.35, -0.1], [0, 0.5], [0.45, 0.95], [1.1, 1.05], [1.9, 0.7], [2.7, -0.4]], { lift: (i) => 0.18 * n(i * 0.21, 3, 2), color: (i, d) => (Math.abs(d) < w + 0.2 ? "#c9dcf1" : "#f6faff") }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), { cast: true, receive: true });
      this.copies(join([tint(cyl(0.05, 0.05, 2.4, 6, { p: [0, 1.2, 0] }), "#e2432d"), tint(cyl(0.056, 0.056, 0.35, 6, { p: [0, 2.05, 0] }), "#ffffff")]), this.matte, this.beside(16, () => w + 0.7), { cast: false });
    } else if (kind === "light") {
      const hue = (i) => new THREE.Color().setHSL(mod(0.48 + (i / T.n) * 2, 1), 0.95, 0.6), t = 0.09;
      const ring = [[t, 0.75], [0, 0.75 + t], [-t, 0.75], [0, 0.75 - t], [t, 0.75]];
      this.add(join([1, -1].map((s) => strip(T, ring.map(([d, h]) => [s * w + d, h]), { color: hue }))), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }));
      this.add(join([1, -1].map((s) => strip(T, [[s * w, 0], [s * w, 0.72]], { color: hue }))), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), { order: 3 });
      this.copies(tint(cyl(0.05, 0.05, 0.8, 6, { p: [0, 0.38, 0] }), "#8f9bd6"), this.shine, this.beside(L / Math.round(L / 9), () => w), { cast: false });
    }
  }

  // ---------- The start ----------
  buildStart() {
    const T = this.track, hw = T.hw, w = T.wall, p = T.point(0, 0), node = new THREE.Group(), night = this.theme.night;
    // checkered line and grid slots, lying on the road
    const line = strip(T, [[-hw + 0.7, 0.035], [hw - 0.7, 0.035]], { from: -1, to: 1, v: 4 });
    this.add(line, new THREE.MeshStandardMaterial({ map: texture(512, 128, (g) => P.checker(g, 0, 0, 512, 128, 4), { repeat: true }), roughness: 0.8 }), { receive: true });
    const slot = [];
    for (let i = 0; i < 6; i++) { const q = T.point(-(9 + i * 7.5) + 2.9, (i % 2 ? 1 : -1) * 3.2); for (const g of [box(2.6, 0.012, 0.16), box(0.16, 0.012, 1.4, { p: [1.3, 0, -0.65] }), box(0.16, 0.012, 1.4, { p: [-1.3, 0, -0.65] })]) slot.push(tint(put(g, { p: [q.x, q.y + 0.04, q.z], r: [0, q.yaw, 0] }), "#ffffff")); }
    this.add(join(slot), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
    // the gantry
    node.position.set(p.x, p.y, p.z); node.rotation.y = p.yaw;
    const span = w + 1.6, frame = [];
    for (const s of [1, -1]) { for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) frame.push(cyl(0.09, 0.09, 8.2, 8, { p: [s * span + dx, 3.7, dz] })); for (let y = 0.6; y < 7.4; y += 1.15) frame.push(box(0.9, 0.07, 0.07, { p: [s * span, y, 0.4], r: [0, 0, 0.8] }), box(0.9, 0.07, 0.07, { p: [s * span, y, -0.4], r: [0, 0, -0.8] })); }
    frame.push(softBox(span * 2 + 1.6, 1.9, 0.9, 0.08, { p: [0, 7, 0] }));
    const f = new THREE.Mesh(tint(join(frame), night ? "#2a2c3a" : "#24272d"), this.shine);
    f.castShadow = this.high;
    const banner = texture(1536, 128, (g, W, H) => { g.fillStyle = "#c81e1e"; g.fillRect(0, 0, W, H); P.checker(g, 0, 0, 260, H, 4); P.checker(g, W - 256, 0, 260, H, 4); P.words(g, "HYPER RACE", W / 2, H / 2 + 2, W - 640, H * 0.72, "#ffffff"); });
    const bm = new THREE.MeshStandardMaterial({ map: banner, roughness: 0.6, ...(night ? { emissive: "#ffffff", emissiveMap: banner, emissiveIntensity: 0.8 } : {}) });
    for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(span * 2 + 1.2, 1.5), bm); m.position.set(0, 7, s * 0.47); if (s < 0) m.rotation.y = Math.PI; node.add(m); }
    // start lights, facing the grid
    this.lamps = [];
    const rack = new THREE.Mesh(tint(softBox(5.4, 1.1, 0.4, 0.1, { p: [0, 5.35, -0.2] }), "#101216"), this.shine);
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.38, 24), new THREE.MeshBasicMaterial({ color: "#2a0a0a", toneMapped: false })); m.position.set(1.8 - i * 1.2, 5.35, -0.42); m.rotation.y = Math.PI; node.add(m); this.lamps.push(m.material); }
    node.add(f, rack);
    this.root.add(node);
    if (this.theme.space) return;
    // stands full of people
    const seats = [], crowd = [[], [], []], r = this.r, step = 5;
    const { parts = [[-58, 6, 1], [18, 66, 1], [-46, 10, -1]], rows = 6, full = 0.86 } = this.theme.stands || {}, high = this.high ? rows : Math.min(rows, 8);
    for (const [from, to, side] of parts) {
      for (let s = from; s < to; s += step) {
        const q = T.point(s + step / 2, side * (w + 7)), y0 = this.ground.height(q.x, q.z) - 0.3;
        for (let k = 0; k < high; k++) {
          const at = T.point(s + step / 2, side * (w + 4.4 + k * 1.15)), h = 0.9 + k * 0.72;
          seats.push(tint(box(1.17, h, step + 0.02, { p: [at.x, y0 + h / 2, at.z], r: [0, at.yaw, 0] }), k % 2 ? "#9aa3ad" : "#b8c0c8"));
          for (let m = 0; m < 5; m++) if (r.chance(full)) { const o = T.point(s + 0.5 + m, side * (w + 4.5 + k * 1.15)); crowd[r.int(0, 2)].push({ x: o.x, y: y0 + h, z: o.z, a: o.yaw + r.range(-0.3, 0.3), s: r.range(0.88, 1.1), color: r.pick(["#e23b3b", "#2f7de0", "#f2c230", "#f4f4f4", "#2fae66", "#8e4bd0", "#ef7d23", "#27303c", "#e86aa6"]) }); }
        }
      }
    }
    this.add(join(seats), this.matte, { cast: true, receive: true });
    const person = join([tint(cyl(0.17, 0.24, 0.66, 6, { p: [0, 0.33, 0] }), "#ffffff"), tint(ball(0.16, 6, 4, { p: [0, 0.84, 0] }), "#f0c7a4")]);
    crowd.forEach((c, i) => { const m = this.copies(person, this.matte, c, { cast: false }); if (m) this.moving.push((t) => { m.position.y = Math.max(0, Math.sin(t * (4.6 + i * 0.7) + i * 2.1)) ** 2 * 0.24; }); });
  }

  // ---------- Corner arrows ----------
  buildArrows() {
    if (!this.theme.arrows) return;
    const T = this.track, th = this.theme, right = [], left = [];
    for (let s = 0; s < T.length; s += 9) {
      const a = T.at(s + 6);
      if (Math.abs(a.k) < 0.0125 || !T.here(s)) continue;
      const side = a.k > 0 ? -1 : 1, p = T.point(s, side * (T.wall + (th.wall === "snow" ? 2.3 : 0.9)));
      if (this.map.id === "star" && s < 60) continue;
      (a.k > 0 ? right : left).push({ x: p.x, y: p.y, z: p.z, a: p.yaw + Math.PI + side * 0.42 });
    }
    const tex = P.arrowTexture(...th.arrows), mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide, ...(th.night ? { emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 1.1 } : {}) });
    const board = (flip) => { const g = new THREE.PlaneGeometry(1.7, 1.7).translate(0, 1.75, 0); if (flip) { const u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setX(i, 1 - u.getX(i)); } return g; };
    this.copies(board(false), mat, right); this.copies(board(true), mat, left);
    if (!th.space) this.copies(tint(cyl(0.05, 0.05, 1.5, 6, { p: [0, 0.5, 0] }), "#8b9097"), this.matte, [...right, ...left], { cast: false });
  }

  // Billboards beside the road.
  ads(gap, start, offset = 5, lit = false) {
    const spots = this.beside(gap, (s, side) => (Math.floor(s / gap) % 2 === (side > 0 ? 1 : 0) && Math.abs(this.track.at(s).k) < 0.012 && s < this.track.length - 70 && !this.track.gates.some((g) => s > g.s - 90 && s < g.s + 220) ? this.track.wall + offset : null), { start });
    const all = [];
    spots.forEach((p, i) => {
      const ad = P.ADS[(i + this.map.seed) % P.ADS.length], tex = P.adTexture(ad, lit), g = new THREE.Group(), face = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 3.6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, ...(lit ? { emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 1.2 } : {}) }));
      g.position.set(p.x, p.y, p.z); g.rotation.y = p.a + Math.PI + p.side * 0.35;
      face.position.set(0, 5.4, 0.16);
      g.add(face); this.root.add(g); g.updateMatrixWorld();
      all.push(join([softBox(10, 4, 0.28, 0.05, { p: [0, 5.4, 0] }), cyl(0.16, 0.16, 5, 8, { p: [-3, 1.6, -0.1] }), cyl(0.16, 0.16, 5, 8, { p: [3, 1.6, -0.1] })]).applyMatrix4(g.matrixWorld));
    });
    if (all.length) this.add(tint(join(all), "#2c3038"), this.matte, { cast: true });
  }

  // Soft lights in the dark: { x, y, z, color, size }, all in one go.
  glows(list, size = 7) {
    if (!list.length) return;
    const g = new THREE.BufferGeometry(), C = new THREE.Color();
    g.setAttribute("position", new THREE.Float32BufferAttribute(list.flatMap((p) => [p.x, p.y, p.z]), 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(list.flatMap((p) => { C.set(p.color); return [C.r, C.g, C.b]; }), 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ map: glow(), size, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.8 }));
    m.renderOrder = 5;
    this.root.add(m);
  }
  // Pools of light on the road: { s, d, r, color }
  pools(list, opacity = 0.4) {
    const T = this.track, geos = list.map((p) => { const g = new THREE.PlaneGeometry(2, 2, 4, 4), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const o = T.point(p.s + q.getY(i) * p.r, clamp(p.d + q.getX(i) * p.r, -T.wall, T.wall)); q.setXYZ(i, o.x, o.y + 0.06, o.z); } return tint(g, p.color); });
    if (geos.length) this.add(join(geos, { uv: true }), new THREE.MeshBasicMaterial({ map: glow(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity, side: THREE.DoubleSide }), { order: 2 });
  }

  water(level, { deep, shallow, foam = 1, reach = 2600, ice = false }) {
    const G = this.ground, data = new THREE.DataTexture(G.h.slice(), G.nx, G.nz, THREE.RedFormat, THREE.FloatType);
    data.needsUpdate = true;
    const u = { tH: { value: data }, box: { value: new THREE.Vector4(G.x0, G.z0, G.x1 - G.x0, G.z1 - G.z0) }, grid: { value: new THREE.Vector2(G.nx, G.nz) }, time: { value: 0 }, deep: { value: new THREE.Color(deep) }, shallow: { value: new THREE.Color(shallow) }, level: { value: level }, foam: { value: foam } };
    const mat = new THREE.MeshStandardMaterial({ roughness: ice ? 0.16 : 0.12, metalness: 0.05, transparent: true });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <fog_vertex>", "#include <fog_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vW; uniform sampler2D tH; uniform vec4 box; uniform vec2 grid; uniform float time, level, foam; uniform vec3 deep, shallow;
        float landAt(vec2 p) { vec2 q = (p - box.xy) / box.zw * (grid - 1.), i = floor(q), f = q - i;
          if (q.x < 0. || q.y < 0. || q.x > grid.x - 1. || q.y > grid.y - 1.) return -30.;
          ivec2 a = ivec2(i), m = ivec2(grid) - 1;
          return mix(mix(texelFetch(tH, min(a, m), 0).r, texelFetch(tH, min(a + ivec2(1, 0), m), 0).r, f.x), mix(texelFetch(tH, min(a + ivec2(0, 1), m), 0).r, texelFetch(tH, min(a + 1, m), 0).r, f.x), f.y); }
        vec2 waves(vec2 p) { return vec2(sin(p.x * .31 + time) + sin(p.x * .17 - p.y * .23 + time * 1.3) + .6 * sin(p.x * .83 + p.y * .59 - time * 2.1), cos(p.y * .29 - time * .9) + cos(p.x * .21 + p.y * .13 + time * 1.1) + .6 * cos(p.y * .77 - p.x * .48 + time * 1.8)); }`)
        .replace("#include <color_fragment>", `#include <color_fragment>
        float dep = max(0., level - landAt(vW.xz)), k = 1. - exp(-dep * .42);
        diffuseColor.rgb = mix(shallow, deep, k);
        float edge = dep + sin(vW.x * .4 + vW.z * .33 + time * 1.2) * .16;
        float fo = foam * (smoothstep(.55, .12, edge) * .85 + smoothstep(.1, .0, abs(edge - 1.15 - .35 * sin(time * .6))) * .35);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), clamp(fo, 0., 1.));
        diffuseColor.a = clamp(.35 + k * .75 + fo, 0., 1.);`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { vec2 w = waves(vW.xz) * ${ice ? "0.004" : "0.045"} / (1. + length(vViewPosition) * .012); normal = normalize((viewMatrix * vec4(normalize(vec3(w.x, 1., w.y)), 0.)).xyz); }`);
    };
    const m = this.add(new THREE.PlaneGeometry(reach * 2, reach * 2).rotateX(-Math.PI / 2), mat, { order: 1 });
    m.position.y = level;
    if (!ice) this.moving.push((t) => { u.time.value = t; });
    this.waterTex = data;
  }

  // ---------- What each map has of its own ----------
  dress() { (DRESS[this.map.id] || DRESS.palm)(this, DRESS); }

  // red: how many start lamps are on. go: they've turned green.
  setLamps(red, go) { this.lamps.forEach((m, i) => m.color.set(go ? "#2bff6a" : i < red ? "#ff2020" : "#2a0a0a")); }

  // along: how far along you are on top of a plane or rocket (0 to 1)
  update(t, dt, focus, along = 0) {
    this.sky.position.copy(focus);
    this.sky.material.uniforms.time.value = t;
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 150);
    this.sun.target.position.copy(focus);
    for (const f of this.moving) f(t, dt, focus);
    this.deck?.update(t, dt, focus, along);
  }

  dispose() { this.waterTex?.dispose(); this.deck?.dispose(); this.light.dispose(); dispose(this.root); this.sun.dispose(); }
}

const some = (list, n) => { const out = Array.from({ length: n }, () => []); list.forEach((p, i) => out[i % n].push(p)); return out; };

const DRESS = {
  speedway(W) {
    const T = W.track, w = T.wall, r = W.r, G = W.ground, flat = 2.72, at = (s, d) => { const p = T.point(s, d); return { x: p.x, y: flat, z: p.z, a: p.yaw }; };
    const COLORS = ["#d3121f", "#1746a2", "#f5b800", "#1f9d55", "#f0640a", "#5b21b6", "#15181d", "#00a3b4"];
    // pit road: a level strip along the inside of the front straight
    const lay = (d0, d1, y, from, to) => { const g = strip(T, [[d0, 0], [d1, 0]], { from: Math.round(from / T.step), to: Math.round(to / T.step) }), P2 = g.attributes.position; for (let i = 0; i < P2.count; i++) P2.setY(i, flat + y); g.computeVertexNormals(); return g; };
    const pit = -w - 5, far = pit - 12, paint = [lay(pit - 0.4, pit - 0.15, 0.1, -110, 110), lay(pit - 7.2, pit - 7, 0.1, -110, 110)], stalls = [], boxes = [];
    W.add(join([tint(lay(far, pit, 0.06, -110, 110), "#66696f"), tint(lay(far - 9, far, 0.04, -110, 110), "#a9acae")]), W.matte, { receive: true });
    for (let i = 0; i <= 14; i++) { const p = at(-98 + i * 14, pit - 9.5); paint.push(put(box(5, 0.02, 0.2), { p: [p.x, flat + 0.1, p.z], r: [0, p.a, 0] })); if (i < 14) { stalls.push({ ...at(-91 + i * 14, far - 2.4), color: COLORS[i % 8] }); boxes.push({ ...at(-91 + i * 14, far - 5), color: COLORS[(i * 3 + 1) % 8] }); } }
    W.add(tint(join(paint), "#f5f5f0"), W.matte, { receive: true });
    W.copies(join([tint(box(0.3, 0.8, 13.6, { p: [2, 0.4, 0] }), "#ffffff"), tint(softBox(1.4, 1.5, 3, 0.1, { p: [0, 0.8, -2] }), "#ffffff"), ...[[-0.6, 0], [-0.6, 0.5], [0.2, 0], [0.2, 0.5]].map(([x, z], i) => tint(cyl(0.34, 0.34, 0.26, 12, { p: [x, 0.16 + (i % 2) * 0.27, 2 + z * 0.2] }), "#1b1d21"))]), W.shine, stalls);
    W.copies(join([tint(box(3.4, 0.14, 5, { p: [0, 3.5, 0] }), "#ffffff"), ...[[-1.5, -2.3], [1.5, -2.3], [-1.5, 2.3], [1.5, 2.3]].map(([x, z]) => tint(cyl(0.06, 0.06, 3.5, 6, { p: [x, 1.75, z] }), "#777777")), tint(softBox(2, 1.3, 4, 0.1, { p: [0, 0.65, 0] }), "#dddddd")]), W.matte, boxes);
    const crew = join([tint(cyl(0.2, 0.26, 1.1, 7, { p: [0, 0.7, 0] }), "#ffffff"), tint(ball(0.19, 8, 6, { p: [0, 1.45, 0] }), "#e8bd99"), tint(ball(0.21, 8, 4, { p: [0, 1.52, 0] }), "#f4f4f4")]), men = [];
    for (let i = 0; i < 14; i++) for (let k = 0; k < 4; k++) men.push({ ...at(-91 + i * 14 + r.range(-5, 5), far - 0.6 - r() * 2), a: r() * 6.28, color: COLORS[i % 8] });
    W.copies(crew, W.matte, men);
    // garages, haulers and campers in the infield
    const garage = join([tint(box(46, 5, 13, { p: [0, 2.5, 0] }), "#e4e2da"), tint(box(48, 0.5, 15, { p: [0, 5.2, 0] }), "#b3202a"), ...Array.from({ length: 9 }, (_, i) => tint(box(3.8, 3.4, 0.2, { p: [-20 + i * 5, 1.7, 6.5] }), i % 3 ? "#59616b" : "#2c3138"))]);
    W.copies(garage, W.matte, [{ x: -58, y: flat, z: -78 }, { x: 58, y: flat, z: -78 }], { receive: true });
    const hauler = join([tint(softBox(2.7, 3, 11, 0.12, { p: [0, 2.3, 0] }), "#ffffff"), tint(softBox(2.5, 2.7, 2.6, 0.3, { p: [0, 1.8, 7.3] }), "#ffffff"), tint(box(2.2, 0.8, 0.1, { p: [0, 2.3, 8.6] }), "#20262e"), ...[-4, -2.8, 4, 7.4].flatMap((z) => [-1.1, 1.1].map((x) => tint(cyl(0.5, 0.5, 0.4, 12, { p: [x, 0.5, z], r: [0, 0, 1.571] }), "#17191c")))]);
    W.copies(hauler, W.shine, Array.from({ length: 16 }, (_, i) => ({ x: -88 + (i % 8) * 6 + (i > 7 ? 134 : 0), y: flat, z: -103, color: COLORS[(i * 5) % 8] })));
    const camper = join([tint(softBox(2.6, 2.5, 7.4, 0.25, { p: [0, 1.75, 0] }), "#f6f4ee"), tint(box(2.64, 0.35, 7.2, { p: [0, 1.3, 0] }), "#8a6b4a"), tint(box(2.66, 0.7, 4.6, { p: [0, 2.2, -0.4] }), "#2c3640"), tint(box(2.4, 0.4, 7.2, { p: [0, 0.4, 0] }), "#33363b")]), camps = [];
    for (let x = -120; x <= 120; x += 7.5) for (const z of [-126, -140]) if (r.chance(0.72)) camps.push({ x: x + r.range(-1, 1), y: flat, z, a: r.range(-0.1, 0.1) });
    W.copies(camper, W.matte, camps);
    // the scoring tower: who's running where
    const board = texture(128, 1024, (g) => { g.fillStyle = "#0c0e12"; g.fillRect(0, 0, 128, 1024); for (let i = 0; i < 12; i++) { g.fillStyle = "#1b1f27"; g.fillRect(6, 90 + i * 77, 116, 70); P.words(g, String(i + 1), 28, 126 + i * 77, 34, 44, "#8f98a5"); P.words(g, String([4, 24, 9, 48, 11, 22, 3, 18, 88, 43, 20, 5][i]), 84, 126 + i * 77, 62, 58, "#ffcf3a"); } P.words(g, "CARZZY", 64, 44, 112, 60, "#ffffff"); });
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.4, 34, 4.4), new THREE.MeshStandardMaterial({ map: board, emissive: "#ffffff", emissiveMap: board, emissiveIntensity: 0.5, roughness: 0.6 }));
    tower.position.set(6, flat + 17, -66); tower.rotation.y = 0.5; tower.castShadow = W.high; W.root.add(tower);
    // floodlights, flags over the stands, trees and hills
    const lamp = join([tint(cyl(0.22, 0.42, 30, 8, { p: [0, 15, 0] }), "#aab1b8"), tint(box(0.5, 3.4, 6.4, { p: [0, 30, 0] }), "#4b5158"), ...Array.from({ length: 12 }, (_, i) => tint(ball(0.52, 8, 6, { p: [0.35, 29 + (i % 3) * 1.1, -2.4 + Math.floor(i / 3) * 1.6] }), "#fff9e2"))]);
    W.copies(lamp, W.matte, W.beside(T.length / 14, (s) => (s < 135 || s > T.length - 140 ? w + 24 : w + 9), { sides: [1], start: 20 }));
    const flags = []; for (let s = -120; s <= 116; s += 11.8) { const p = T.point(s, w + 20.4); flags.push({ x: p.x, y: G.height(p.x, p.z), z: p.z, a: p.yaw }); }
    W.copies(tint(cyl(0.07, 0.09, 15, 6, { p: [0, 7.5, 0] }), "#dfe3e6"), W.matte, flags, { cast: false });
    const cloth = new THREE.PlaneGeometry(3.2, 1.8, 8, 1).translate(1.6, 14, 0), wave = W.copies(tint(cloth.toNonIndexed(), "#ffffff"), W.matte.clone(), flags.map((p, i) => ({ ...p, a: p.a + 1.2, color: COLORS[i % 8] })), { cast: false }), wind = { value: 0 };
    wave.material.onBeforeCompile = (s) => { s.uniforms.wind = wind; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float wind;").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.z += sin(position.x * 2.2 - wind * 7.) * .14 * position.x;"); };
    W.moving.push((t) => { wind.value = t % 1000; });
    const out = (x, z, d) => !G.isInside(x, z) && d > 45;
    some(W.scatter(W.high ? 340 : 170, 34, 250, out, [1, 1.9]), 2).forEach((l, i) => W.copies(P.leafTree(i + 3), W.facet, l));
    W.range({ seed: 6, radius: 900, height: 130, colors: ["#4b7a4a", "#8fb07c", "#fff"], y: -20 }, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    // a blimp going around overhead
    const side = texture(1024, 256, (g) => { g.fillStyle = "#f4f5f6"; g.fillRect(0, 0, 1024, 256); g.fillStyle = "#c81e1e"; g.fillRect(0, 168, 1024, 26); for (const x of [256, 768]) P.words(g, "CARZZY APPS", x, 128, 250, 50, "#1746a2"); });
    const blimp = new THREE.Group(), hull = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 18), new THREE.MeshStandardMaterial({ map: side, roughness: 0.5 }));
    hull.scale.set(16, 5, 5);
    const parts = new THREE.Mesh(join([tint(softBox(6, 1.8, 2, 0.3, { p: [1, -5.4, 0] }), "#39404a"), ...[0, 1.571, 3.142, 4.712].map((a) => tint(box(4.4, 4, 0.3, { p: [-13.5, 4, 0] }).rotateX(a), "#1746a2"))]), W.shine);
    blimp.add(hull, parts); W.root.add(blimp);
    W.moving.push((t) => { const a = t * 0.025 + 1; blimp.position.set(Math.cos(a) * 210, 88, -85 + Math.sin(a) * 210); blimp.rotation.y = -a - Math.PI / 2; });
  },

  palm(W) {
    const G = W.ground, r = W.r, hw = W.track.wall;
    W.water(0, { deep: "#0a6fa8", shallow: "#4fd6d2" });
    const trees = [...W.scatter(W.high ? 170 : 90, 3, 70, (x, z, d, y) => y > 1.3, [0.8, 1.3]), ...W.beside(22, (s) => (s > 80 && s < W.track.length - 70 && r.chance(0.75) ? hw + r.range(3, 7) : null)).map((p) => ({ ...p, a: r() * 6.28, s: r.range(0.9, 1.3) }))];
    some(trees, 3).forEach((l, i) => W.copies(P.palmTree(i + 1), W.matte, l));
    W.copies(P.bush(3, "#3c7a2c", "#86b84a"), W.facet, W.scatter(150, 2, 90, (x, z, d, y) => y > 2, [0.7, 1.7]), { cast: false });
    W.copies(P.rock(4, ["#8d8270", "#cfc4ac"]), W.facet, W.scatter(60, 3, 90, (x, z, d, y) => y > -1.5, [0.7, 2.6]));
    const beach = (x, z, d, y) => y > 0.7 && y < 2.4 && !G.isInside(x, z);
    W.copies(P.umbrella("#e8402f", "#fff6e6"), W.matte, W.scatter(26, 7, 70, beach, [1, 1.15]));
    W.copies(P.umbrella("#1287c8", "#fff6e6"), W.matte, W.scatter(26, 7, 70, beach, [1, 1.15]));
    for (const [wall, roof] of [["#f6e3b8", "#d9583b"], ["#bfe6e4", "#2e7f86"], ["#f7c9b6", "#6d4a35"]]) W.copies(P.hut(wall, roof), W.matte, W.scatter(6, 12, 75, (x, z, d, y) => y > 2.4, [1, 1.35]));
    const boats = []; for (let i = 0; i < 9; i++) { const a = r() * 6.28, R = r.range(420, 640); boats.push({ x: Math.cos(a) * R, y: 0, z: -170 + Math.sin(a) * R, a: r() * 6, s: r.range(1.3, 2.2) }); }
    const fleet = W.copies(P.sailboat(), W.matte, boats, { cast: false }); W.moving.push((t) => { fleet.position.y = Math.sin(t * 0.9) * 0.25; });
    // a lighthouse on a rock out in the bay
    const lx = 210, lz = 118; W.copies(P.lighthouse(), W.matte, [{ x: lx, y: 1.6, z: lz, s: 1.25 }]); W.copies(P.rock(9, ["#7d7566", "#b8ad97"], 0.5), W.facet, [{ x: lx, y: -1.2, z: lz, s: [13, 7, 12] }, { x: lx + 11, y: -1.5, z: lz + 5, s: 5 }, { x: lx - 10, y: -1.5, z: lz + 7, s: 4 }]);
    W.range({ seed: 4, radius: 1050, height: 170, colors: ["#3f7f63", "#7fb08a", "#fff"], y: -30 }, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    W.ads(210, 120);
  },

  pine(W) {
    const r = W.r, hw = W.track.wall, L = W.track.length;
    W.water(1.6, { deep: "#1f4f63", shallow: "#5b9aa0", foam: 0.4, reach: 700 });
    const near = W.beside(8.5, (s) => (s > 75 && s < L - 65 && r.chance(0.8) ? hw + r.range(2.6, 8) : null)).map((p) => ({ ...p, a: r() * 6.28, s: r.range(0.85, 1.45) }));
    some([...near, ...W.scatter(W.high ? 620 : 300, 5, 230, (x, z, d, y) => y > 3.2, [0.85, 1.8])], 3).forEach((l, i) => W.copies(P.pineTree(i + 2), W.facet, l));
    W.copies(P.leafTree(5, ["#b3551c", "#f0a530"]), W.facet, W.scatter(54, 4, 90, (x, z, d, y) => y > 3.4, [0.9, 1.4]));
    W.copies(P.leafTree(8, ["#a8862a", "#e8cf55"]), W.facet, W.scatter(40, 4, 90, (x, z, d, y) => y > 3.4, [0.9, 1.3]));
    W.copies(P.rock(3, ["#6d6a66", "#a7a296"]), W.facet, W.scatter(110, 2.5, 160, (x, z, d, y) => y > 0.5, [0.6, 3]));
    W.copies(P.bush(2, "#445f26", "#8d9a45"), W.facet, W.scatter(160, 1.8, 80, (x, z, d, y) => y > 3, [0.5, 1.2]), { cast: false });
    W.copies(P.cabin(), W.matte, W.scatter(8, 14, 90, (x, z, d, y) => y > 3.4, [1, 1.3]));
    W.range({ seed: 12, radius: 640, height: 300, colors: ["#4b5a4a", "#7d7270", "#fff6ea"], snowline: 0.56, y: -30 }, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    W.ads(260, 150);
  },

  canyon(W) {
    const r = W.r, G = W.ground, T = W.track;
    const flat = (x, z, d, y) => Math.abs(G.height(x + 3, z) - y) < 1 && Math.abs(G.height(x, z + 3) - y) < 1;
    some(W.scatter(130, 2.5, 220, flat, [0.7, 1.35]), 2).forEach((l, i) => W.copies(P.cactus(i + 3), W.facet, l));
    W.copies(P.rock(2, ["#a4502a", "#e0935c"], 0.9), W.facet, W.scatter(150, 2.4, 150, () => true, [0.5, 3.2]));
    W.copies(P.rock(7, ["#93431f", "#d98852"], 1.2), W.facet, W.scatter(24, 9, 70, flat, [3, 7]));
    W.copies(P.bush(4, "#7f7a3a", "#b7ab5b"), W.facet, W.scatter(190, 1.8, 120, flat, [0.35, 0.9]), { cast: false });
    // rock arches over the road
    const arch = (seed) => { const n = G.noise, g = new THREE.TorusGeometry(T.wall + 7, 4.4, 9, 26, Math.PI), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), k = 1 + 0.16 * n(x * 0.2 + seed, y * 0.2 + z * 0.3, 2); q.setXYZ(i, x * k, y * k * 0.88 - 2, z * (1.15 + 0.4 * n(x * 0.15, y * 0.15 + seed, 2))); } const f = g.toNonIndexed(); f.computeVertexNormals(); return tint(f, (x, y) => mix("#a5401f", "#e2915a", Math.sin(y * 1.3 + seed) * 0.5 + 0.5)); };
    for (const s of [0.24, 0.52, 0.79]) { let at = s * T.length; for (let k = 0; k < 40 && Math.abs(T.at(at).k) > 0.006; k++) at += 5; const p = T.point(at, 0); W.copies(arch(s * 40), W.facet, [{ x: p.x, y: p.y, z: p.z, a: p.yaw }]); }
    const tb = P.turbine(), spots = W.scatter(7, 60, 240, flat, [0.8, 1.05]).map((p) => ({ ...p, a: 0.6 }));
    W.copies(tb.pole, W.matte, spots);
    for (const p of spots) { const m = W.add(tb.blades, W.matte); m.position.set(p.x + Math.sin(0.6) * 2.6 * p.s, p.y + 30.4 * p.s, p.z + Math.cos(0.6) * 2.6 * p.s); m.scale.setScalar(p.s); m.rotation.order = "YXZ"; m.rotation.y = 0.6; const v = r.range(0.7, 1.1); W.moving.push((t) => { m.rotation.z = t * v; }); }
    const mesas = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283 + r.range(-0.15, 0.15), R = r.range(720, 980); mesas.push({ x: 60 + Math.cos(a) * R, y: 0, z: -180 + Math.sin(a) * R, a: r() * 6, s: [r.range(60, 130), r.range(70, 150), r.range(60, 110)] }); }
    const mesa = new THREE.CylinderGeometry(0.72, 1, 1, 14, 7), q = mesa.attributes.position; for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getZ(i), q.getX(i)), k = 1 + 0.16 * G.noise(Math.cos(a) * 2 + 5, Math.sin(a) * 2, 2) + 0.05 * Math.sin(q.getY(i) * 19); q.setX(i, q.getX(i) * k); q.setZ(i, q.getZ(i) * k); }
    W.copies(tint(mesa.toNonIndexed(), (x, y) => mix("#a24a28", "#dd945f", Math.sin(y * 34) * 0.5 + 0.5)), W.facet, mesas, { cast: false });
    W.ads(280, 170);
  },

  neon(W) {
    const r = W.r, G = W.ground, T = W.track, geos = [], roofs = [], signs = [], glowing = [], COLORS = ["#ff2e88", "#19d3ff", "#ffd23f", "#8b5cff", "#3dff9e"];
    const cell = 33;
    for (let x = G.x0; x < G.x1; x += cell) for (let z = G.z0; z < G.z1; z += cell) {
      const w = r.range(17, 27), d = r.range(17, 27), cx = x + cell / 2, cz = z + cell / 2, reach = Math.max(w, d) / 2 + 3;
      const near = Math.min(...[[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => G.distance(clamp(cx + a * reach, G.x0, G.x1), clamp(cz + b * reach, G.z0, G.z1))));
      if (near < T.wall + 5) continue;
      const h = near < 40 ? r.range(14, 40) : r.range(28, 74) + smooth(70, 220, near) * r.range(0, 70), y = G.height(cx, cz) - 1;
      const g = new THREE.BoxGeometry(w, h, d).translate(cx, y + h / 2, cz), U = g.attributes.uv, N = g.attributes.normal, ou = r.int(0, 7) / 8, ov = r.int(0, 15) / 16;
      for (let i = 0; i < U.count; i++) { if (Math.abs(N.getY(i)) > 0.5) U.setXY(i, 0.001, 0.001); else U.setXY(i, ou + (U.getX(i) * Math.round((Math.abs(N.getX(i)) > 0.5 ? d : w) / 2.4)) / 8, ov + (U.getY(i) * Math.round(h / 3)) / 16); }
      geos.push(tint(g, mix("#5b6180", "#8d7fa8", r())));
      if (r.chance(0.5)) { const c = r.pick(COLORS); for (const [a, b, lw, ld] of [[0, d / 2, w, 0.25], [0, -d / 2, w, 0.25], [w / 2, 0, 0.25, d], [-w / 2, 0, 0.25, d]]) roofs.push(tint(box(lw + 0.3, 0.35, ld + 0.3, { p: [cx + a, y + h, cz + b] }), c)); }
      if (h > 60) { roofs.push(tint(cyl(0.08, 0.2, 12, 5, { p: [cx, y + h + 6, cz] }), "#3b3f55")); glowing.push({ x: cx, y: y + h + 12, z: cz, color: "#ff3030" }); }
    }
    const win = texture(256, 512, (g) => { g.fillStyle = "#0d0f19"; g.fillRect(0, 0, 256, 512); for (let i = 0; i < 8; i++) for (let j = 0; j < 16; j++) { if (!r.chance(0.36)) { g.fillStyle = "#141826"; g.fillRect(i * 32 + 8, j * 32 + 8, 16, 17); continue; } g.fillStyle = r.pick(["#ffdf9e", "#ffe9c4", "#bfe4ff", "#ffc36b", "#d8c8ff", "#8fd8ff"]); g.globalAlpha = r.range(0.25, 0.9); g.fillRect(i * 32 + 8, j * 32 + 8, 16, 17); g.globalAlpha = 1; } }, { repeat: true });
    W.add(join(geos, { uv: true }), new THREE.MeshStandardMaterial({ map: win, emissive: "#ffffff", emissiveMap: win, emissiveIntensity: 0.8, vertexColors: true, roughness: 0.6 }));
    const bright = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    if (roofs.length) W.add(join(roofs), bright);
    // street lamps with a pool of light under each
    const lamps = W.beside(27, (s, side) => (Math.round(s / 27) % 2 === (side > 0 ? 1 : 0) ? T.wall + 1.3 : null), { start: 13 }), pools = [];
    W.copies(join([tint(cyl(0.08, 0.13, 8, 8, { p: [0, 4, 0] }), "#3a3f52"), tint(box(2.6, 0.12, 0.14, { p: [1.2, 8, 0] }), "#3a3f52")]), W.shine, lamps.map((p) => ({ ...p, a: p.a + (p.side > 0 ? 0 : Math.PI) })), { cast: false });
    for (const p of lamps) { const q = T.point(p.s_, p.side * (T.wall - 1.2)); signs.push(tint(box(1.3, 0.12, 0.3, { p: [q.x, p.y + 7.92, q.z], r: [0, p.a, 0] }), "#fff2d8")); glowing.push({ x: q.x, y: p.y + 7.8, z: q.z, color: "#ffd9a0" }); pools.push({ s: p.s_, d: p.side * (T.hw - 2.6), r: 8, color: "#ffcf8f" }); }
    // light arches over the road
    for (let s = 105, i = 0; s < T.length - 60; s += T.length / 11, i++) {
      const p = T.point(s, 0), c = COLORS[i % COLORS.length], w = T.wall + 1.4, g = join([box(0.28, 7.6, 0.28, { p: [w, 3.8, 0] }), box(0.28, 7.6, 0.28, { p: [-w, 3.8, 0] }), box(w * 2 + 0.28, 0.28, 0.28, { p: [0, 7.6, 0] }), box(w * 2 - 1.6, 0.12, 0.12, { p: [0, 6.9, 0] })]);
      signs.push(tint(put(g, { p: [p.x, p.y, p.z], r: [0, p.yaw, 0] }), c)); pools.push({ s, d: 0, r: 11, color: c });
    }
    W.add(join(signs), bright);
    W.glows(glowing, 7);
    W.pools(pools, 0.5);
    // neon signs on tall frames
    const TEXT = ["NITRO", "GARAGE", "DINER", "24 HOURS", "ARCADE", "CARZZY", "MOTEL", "DRIFT", "TURBO", "CINEMA", "NOODLES", "HOTEL"];
    W.beside(58, (s, side) => (r.chance(0.78) && (s > 70 && s < T.length - 60) ? T.wall + 3.4 : null), { start: 30 }).forEach((p, i) => {
      const c = COLORS[(i * 2 + 1) % COLORS.length], tall = i % 3 === 0, text = TEXT[(i * 5) % TEXT.length], tw = tall ? 96 : 384, th = tall ? 512 : 128;
      const tex = texture(tw, th, (g) => { g.fillStyle = "#0b0b14"; g.fillRect(0, 0, tw, th); g.strokeStyle = c; g.lineWidth = 6; g.shadowColor = c; g.shadowBlur = 18; g.strokeRect(9, 9, tw - 18, th - 18); if (tall) [...text.replace(" ", "")].forEach((ch, k, a) => P.words(g, ch, tw / 2, ((k + 0.5) / a.length) * (th - 50) + 25, 64, Math.min(66, (th - 60) / a.length), "#ffffff")); else P.words(g, text, tw / 2, th / 2, tw - 60, 74, "#ffffff"); });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(tall ? 2 : 7.2, tall ? 10.6 : 2.4), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
      m.position.set(p.x, p.y + (tall ? 8 : 7 + (i % 2) * 2), p.z); m.rotation.y = p.a + Math.PI + p.side * 0.3;
      W.root.add(m);
    });
    W.ads(310, 190, 5.5, true);
  },

  frost(W) {
    const r = W.r, L = W.track.length, hw = W.track.wall;
    const near = W.beside(12, (s) => (s > 75 && s < L - 65 && r.chance(0.6) ? hw + r.range(4, 10) : null)).map((p) => ({ ...p, a: r() * 6.28, s: r.range(0.85, 1.5) }));
    some([...near, ...W.scatter(W.high ? 460 : 230, 5, 200, () => true, [0.9, 1.9])], 3).forEach((l, i) => W.copies(P.pineTree(i + 5, { snow: true, dark: "#1f4a52" }), W.facet, l));
    W.copies(P.crystal(3), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.1, flatShading: true, emissive: "#1b5f9a", emissiveIntensity: 0.35 }), W.scatter(75, 3, 110, () => true, [0.7, 2]));
    W.copies(P.rock(3, ["#66758a", "#f2f7ff"]), W.facet, W.scatter(110, 3.4, 160, () => true, [0.8, 3.6]));
    W.copies(P.cabin(), W.matte, W.scatter(6, 15, 80, () => true, [1, 1.3]));
    W.range({ seed: 21, radius: 700, height: 340, colors: ["#4f6a92", "#93add0", "#ffffff"], snowline: 0.42, y: -20 }, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    W.ads(280, 130, 6);
    // falling snow, around the camera
    const n = W.high ? 1400 : 600, pos = new Float32Array(n * 3), box3 = 70;
    for (let i = 0; i < n * 3; i++) pos[i] = Math.random() * box3;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const u = { time: { value: 0 }, eye: { value: new THREE.Vector3() } }, m = new THREE.PointsMaterial({ color: "#ffffff", map: glow(), size: 0.34, transparent: true, depthWrite: false, opacity: 0.85 });
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float time; uniform vec3 eye;").replace("#include <begin_vertex>", `vec3 fall = position + vec3(sin(time * .7 + position.z) * 1.2, -time * 5., cos(time * .6 + position.x) * 1.2); vec3 transformed = eye + mod(fall - eye, ${box3}.) - ${box3 / 2}.;`); };
    const flakes = new THREE.Points(g, m); flakes.frustumCulled = false; W.root.add(flakes);
    W.moving.push((t, dt, eye) => { u.time.value = t; u.eye.value.copy(eye); });
  },

  star(W) {
    const r = W.r, planet = (R, x, y, z, a, b, bands, ring) => {
      const tex = texture(512, 256, (g) => { for (let j = 0; j < 256; j++) { const v = Math.sin(j * bands + Math.sin(j * 0.05) * 3) * 0.5 + 0.5; g.fillStyle = "#" + mix(a, b, v).getHexString(); g.fillRect(0, j, 512, 1); } for (let i = 0; i < 90; i++) { g.fillStyle = r.chance(0.5) ? "rgba(255,255,255,.07)" : "rgba(0,0,0,.1)"; g.beginPath(); g.ellipse(r() * 512, r() * 256, 10 + r() * 50, 2 + r() * 8, 0, 0, 7); g.fill(); } });
      const m = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, fog: false })); m.position.set(x, y, z); m.rotation.z = 0.35; W.root.add(m);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: b, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35, fog: false })); halo.scale.setScalar(R * 3.3); halo.position.copy(m.position); W.root.add(halo);
      if (ring) { const rt = texture(256, 4, (g) => { for (let i = 0; i < 256; i++) { g.fillStyle = `rgba(255,${200 + (i % 40)},${170 + (i % 60)},${0.25 + 0.6 * Math.abs(Math.sin(i * 0.19) * Math.sin(i * 0.053))})`; g.fillRect(i, 0, 1, 4); } }), g = new THREE.RingGeometry(R * 1.35, R * 2.2, 80, 1), q = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < q.count; i++) U.setXY(i, (Math.hypot(q.getX(i), q.getY(i)) / R - 1.35) / 0.85, 0.5); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: rt, side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false })); o.position.copy(m.position); o.rotation.set(1.25, 0.35, 0); W.root.add(o); }
      W.moving.push((t) => { m.rotation.y = t * 0.012; });
    };
    planet(210, 700, 60, 900, "#c9713a", "#f3cf97", 0.11, true);
    planet(330, -900, -330, -700, "#1a4a8c", "#6fc3e8", 0.05);
    planet(70, -260, 230, 620, "#7a2f8f", "#e58fd0", 0.16);
    planet(120, 880, 260, -620, "#3a7d5c", "#c9f0b4", 0.09);
    const rocks = []; for (let i = 0; i < 260; i++) { const x = r.range(-760, 760), z = r.range(-460, 640), y = r.range(-120, 190), q = W.track.locate(x, z); if (Math.hypot(x - q.at.x, z - q.at.z) < 32 && y > -25) continue; rocks.push({ x, y, z, a: r() * 6, tx: r() * 6, s: r.range(1.5, 11) }); }
    W.copies(P.rock(5, ["#3d3460", "#8d7fc4"], 1), W.facet, rocks, { cast: false });
    W.ads(420, 210, 9, true);
  },
};
Object.assign(DRESS, DRESS_PLACES);
