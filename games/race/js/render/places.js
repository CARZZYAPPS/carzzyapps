// The places on the trips: the airport and its volcano island, the space center and the moon. (The other maps are in world.js.)
import * as THREE from "three";
import { clamp, lerp, rng, smooth } from "../engine/util.js";
import { airliner } from "./craft.js";
import * as P from "./props.js";
import { ball, box, cyl, glow, join, put, texture, tint } from "./build.js";

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1));
const VOLCANO = { x: 6, z: -236, r: 165, h: 128 };
const cone = (x, z) => { const q = Math.hypot(x - VOLCANO.x, z - VOLCANO.z), k = clamp(1 - q / VOLCANO.r, 0, 1); return q < 24 ? VOLCANO.h * (1 - 24 / VOLCANO.r) ** 1.7 - (24 - q) * 0.9 : VOLCANO.h * k ** 1.7; };
// Craters: [x, z, radius]
const CRATERS = (() => { const r = rng(91); return Array.from({ length: 90 }, () => [r.range(-620, 580), r.range(-280, 700), 8 + r() ** 3 * 62]); })();

export const PLACES = {
  airport: {
    sky: { top: "#1f6fd0", mid: "#c3e0f2", low: "#9aa889", sun: [0.45, 0.6, 0.45], sunColor: "#fff3d8", clouds: 0.8 },
    fog: ["#c6dcea", 320, 1700], sun: ["#fff2da", 3], env: 0.62, exposure: 0.92, floor: "#93998c",
    road: { base: "#44474c", line: "#ffd02e", edge: "#f7f5ee", rough: 0.92 }, curb: null, wall: "blocks", blocks: ["#e8412f", "#f6f3ea"], arrows: ["#ffd02e", "#17181b"], ramp: ["#e8412f", "#ffffff"],
    shape: (p) => p.base - 0.3 + (p.inside ? 0 : (p.noise(p.x / 130, p.z / 130, 3) + 0.25) * 16 * smooth(120, 300, p.dist)),
    color: (p) => { const n = p.noise(p.x / 28, p.z / 28, 2); return mix("#b4b6b3", "#a7aaa8", 0.5 + n).lerp(mix("#5f9640", "#8fb553", 0.5 + n * 0.8), smooth(18, 23, p.dist + n * 3)); },
  },
  cape: {
    sky: { top: "#1b6ecb", mid: "#bfe3f3", low: "#8fbcc2", sun: [-0.35, 0.6, -0.5], sunColor: "#fff1cf", clouds: 0.75 },
    fog: ["#bfdfec", 340, 1900], sun: ["#fff0d2", 3.1], env: 0.62, exposure: 0.92, floor: "#9fae7c",
    road: { base: "#5f6267", line: "#f7f5ee", edge: "#f7f5ee", rough: 0.92 }, curb: ["#1746a2", "#f6f3ea"], wall: "blocks", blocks: ["#f4f4f0", "#1746a2"], arrows: ["#f6f3ea", "#1746a2"], ramp: ["#1746a2", "#ffffff"],
    shape: (p) => { const n = p.noise(p.x / 95, p.z / 95, 3), wet = smooth(0.02, 0.3, n + (p.inside ? -0.12 : 0.1)) * smooth(34, 62, p.dist) * (pad(p.x, p.z) ? 0 : 1); return lerp(lerp(p.base - 0.5 + n * 0.8, -3, wet), -8, p.inside ? 0 : smooth(210, 320, p.dist)); },
    color: (p) => { const n = p.noise(p.x / 24, p.z / 24, 2); return mix("#d9cb9a", "#c4b37d", 0.5 + n).lerp(mix("#5e9440", "#93b552", 0.5 + n * 0.8), smooth(1.9, 2.9, p.h + n * 0.5)); },
  },
  moon: {
    sky: { top: "#010103", mid: "#020206", low: "#010103", sun: [0.62, 0.34, 0.5], sunColor: "#ffffff", sunGlow: 0.9, sunSize: 0.0009, stars: 1.5 },
    fog: ["#020206", 700, 2600], sun: ["#fffaf0", 3.6], env: 0.5, exposure: 0.95, floor: "#6d6c6b", fill: ["#9fb4d8", "#5c5a58", 0.55],
    road: { base: "#7b7a78", line: "#ffd02e", edge: "#ffd02e", rough: 0.97 }, curb: null, wall: "blocks", blocks: ["#e6e8ea", "#ff7a1c"], arrows: ["#16181d", "#ff7a1c"], ramp: ["#ff7a1c", "#ffffff"], start: false,
    shape: (p) => {
      let h = p.base - 0.5 + p.noise(p.x / 85, p.z / 85, 4) * 11 * smooth(16, 90, p.dist) + smooth(110, 330, p.dist) * 34 * (0.55 + p.noise(p.x / 170 + 4, p.z / 170, 3)) * (p.inside ? 0 : 1);
      for (const [x, z, r] of CRATERS) { const q = Math.hypot(p.x - x, p.z - z) / r; if (q < 1.5) h += r * 0.2 * (q < 1 ? q * q * 1.35 - 1 : 0.35 * (1 - smooth(1, 1.5, q))) * smooth(16, 40, p.dist); }
      return h;
    },
    color: (p) => { const n = p.noise(p.x / 34, p.z / 34, 3), m = p.noise(p.x / 6, p.z / 6, 2); return mix("#6f6e6c", "#a9a7a3", 0.48 + n * 0.7 + m * 0.2 - p.steep * 0.7); },
    cell: 4.6,
  },
};
// The island is the beach map's look, with a volcano in the middle.
export function islandTheme(palm) {
  return {
    ...palm, ramp: ["#12a7a0", "#ffffff"], cell: 5,
    shape: (p) => palm.shape(p) + (p.inside ? (cone(p.x, p.z) + p.noise(p.x / 24, p.z / 24, 3) * 7 * smooth(0, 60, cone(p.x, p.z))) * smooth(20, 80, p.dist) : 0),
    color: (p) => {
      const c = palm.color(p), v = p.inside ? cone(p.x, p.z) * smooth(20, 80, p.dist) : 0; if (v < 6) return c;
      const n = p.noise(p.x / 14, p.z / 14, 3), a = Math.atan2(p.z - VOLCANO.z, p.x - VOLCANO.x), q = Math.hypot(p.x - VOLCANO.x, p.z - VOLCANO.z);
      c.lerp(mix("#4a3b34", "#2c2523", 0.5 + n), smooth(14, 38, v + n * 12));
      const flow = Math.abs(Math.sin(a * 1.5 + n * 0.25 + q * 0.012));
      if (q < 26 || (flow < 0.04 + 5 / (q + 20) && q < 112)) c.lerp(new THREE.Color("#ff5a12"), 0.92);
      return c;
    },
  };
}
const PAD = { x: 169, z: -540 }, pad = (x, z) => Math.hypot(x - PAD.x, z - PAD.z) < 92 || (Math.abs(x + 130) < 90 && Math.abs(z + 215) < 75) || (Math.abs(x + 10) < 90 && Math.abs(z + 82) < 40);

// A flat piece of ground: concrete, a runway.
function slab(W, x, z, w, d, y, draw, size = [1024, 256]) {
  const m = W.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: texture(...size, draw), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }), { receive: true });
  m.position.set(x, y, z); return m;
}
const slabs = (base, gap) => (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { g.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0,.05)" : "rgba(255,255,255,.06)"; g.fillRect(Math.random() * w, Math.random() * h, 3, 2); } g.strokeStyle = "rgba(0,0,0,.2)"; g.lineWidth = 1.5; for (let x = 0; x < w; x += gap) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += gap) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } };
function building(W, x, z, w, h, d, map, { y = 3, a = 0, roof = "#c9ced3" } = {}) {
  const side = new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: 0.15 }), top = new THREE.MeshStandardMaterial({ color: roof, roughness: 0.9 });
  const m = W.add(new THREE.BoxGeometry(w, h, d), [side, side, top, top, side, side], { cast: true, receive: true }); m.position.set(x, y - 0.5 + h / 2, z); m.rotation.y = a; return m;
}
const glass = (a, b, nx, ny) => texture(1024, 256, (g, w, h) => { g.fillStyle = a; g.fillRect(0, 0, w, h); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const v = Math.random(); g.fillStyle = v < 0.5 ? b : v < 0.8 ? "#9cc6df" : "#5d8aa8"; g.fillRect((i + 0.06) * (w / nx), (j + 0.08) * (h / ny), (w / nx) * 0.88, (h / ny) * 0.8); } });
function board(W, text, x, y, z, w, h, a, back, ink) { const m = W.add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture(1024, Math.round((1024 * h) / w), (g, X, Y) => { g.fillStyle = back; g.fillRect(0, 0, X, Y); P.words(g, text, X / 2, Y / 2, X * 0.94, Y * 0.8, ink); }), roughness: 0.6 })); m.position.set(x, y, z); m.rotation.y = a; return m; }
// An open steel tower.
function lattice(w, h, step, color) { const l = [], q = w / 2; for (const x of [-q, q]) for (const z of [-q, q]) l.push(box(w * 0.07, h, w * 0.07, { p: [x, h / 2, z] })); for (let y = 0; y < h - step / 2; y += step) { const a = Math.atan2(step, w), len = Math.hypot(step, w); for (const s of [-q, q]) { l.push(box(len, w * 0.04, w * 0.04, { p: [0, y + step / 2, s], r: [0, 0, a] }), box(w * 0.04, w * 0.04, len, { p: [s, y + step / 2, 0], r: [a, 0, 0] }), box(w, w * 0.05, w * 0.05, { p: [0, y + step, s] }), box(w * 0.05, w * 0.05, w, { p: [s, y + step, 0] })); } } return tint(join(l), color); }
const far = (colors) => ({ seed: 6, radius: 1250, height: 130, colors, y: -26 }), lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

export const DRESS_PLACES = {
  airport(W) {
    const r = W.r, G = W.ground;
    slab(W, -25, -372, 640, 60, 2.93, (g, w, h) => {
      slabs("#5b5e62", 64)(g, w, h); g.fillStyle = "#f4f4f0";
      for (const x of [22, w - 72]) for (let i = 0; i < 10; i++) g.fillRect(x, 14 + i * (h - 28) / 10, 50, (h - 28) / 10 - 9);
      for (const x of [150, 250, w - 200, w - 300]) for (const y of [34, h - 58]) g.fillRect(x, y, 52, 22);
      g.fillRect(0, 5, w, 3); g.fillRect(0, h - 8, w, 3);
      for (const [x, t, a] of [[112, "09", Math.PI / 2], [w - 112, "27", -Math.PI / 2]]) for (const y of [52, h - 52]) { g.save(); g.translate(x, y); g.rotate(a); P.words(g, t, 0, 0, 60, 48, "#f4f4f0"); g.restore(); }
    }, [2048, 192]);
    slab(W, -120, -104, 236, 106, 2.8, slabs("#b9bbb9", 32), [1024, 512]);
    slab(W, 196, -306, 170, 62, 2.8, slabs("#aeb0ae", 32), [1024, 384]);
    building(W, -120, -66, 200, 13, 26, glass("#e9edf0", "#6fa5c6", 60, 3), { roof: "#eef1f3" });
    W.add(tint(join([box(208, 0.9, 34, { p: [-120, 16, -66] }), ...[-200, -160, -120, -80, -40].map((x) => box(1, 13, 1, { p: [x, 9, -50.5] }))]), "#f7f8f8"), W.matte, { cast: true });
    board(W, "HYPER INTERNATIONAL AIRPORT", -120, 18.8, -50, 74, 4.6, 0, "#14304f", "#ffffff");
    const kinds = [["#f4f6f8", "#1d6fd1"], ["#ffffff", "#e8412f"], ["#f4f6f8", "#12a7a0"]];
    const parked = [-196, -145, -94, -43].map((x) => ({ x, y: 2.8, z: -112, a: 0 })), extra = [[-250, 70, 1.2], [-190, 78, 1.2], [260, 66, -1.4], [-140, -190, 2.2], [-210, -240, 0.6], [-90, -285, 1.7]].map(([x, z, a]) => ({ x, y: G.height(x, z) + 0.1, z, a }));
    [0, 1, 2].forEach((k) => W.copies(airliner(...kinds[k]), W.shine, [...parked, ...extra].filter((_, i) => i % 3 === k)));
    W.copies(tint(join([box(2.6, 2.8, 20, { p: [0, 4.6, 8] }), box(0.6, 4, 0.6, { p: [0, 2, 1] })]), "#dfe3e6"), W.matte, parked.map((p) => ({ ...p, x: p.x + 4.4, z: -101 })));
    // the control tower
    W.add(put(join([tint(cyl(3.2, 4.4, 34, 20, { p: [0, 17, 0] }), "#eceff1"), tint(cyl(7.4, 5, 3, 20, { p: [0, 35.5, 0] }), "#c9d0d6"), tint(cyl(8.2, 7, 5, 20, { p: [0, 39.4, 0] }), "#22384c"), tint(cyl(8.8, 8.8, 0.9, 20, { p: [0, 42.3, 0] }), "#eceff1"), tint(cyl(0.12, 0.2, 10, 6, { p: [0, 47, 0] }), "#e8412f")]), { p: [70, 2.6, -56] }), W.shine, { cast: true });
    // hangars
    const steel = texture(512, 256, (g, w, h) => { for (let i = 0; i < 64; i++) { g.fillStyle = i % 2 ? "#c3cad0" : "#d8dde1"; g.fillRect(i * 8, 0, 8, h); } g.fillStyle = "#3b4652"; g.fillRect(w * 0.12, h * 0.22, w * 0.76, h); g.fillStyle = "#4d5966"; for (let i = 0; i < 6; i++) g.fillRect(w * (0.13 + i * 0.125), h * 0.25, w * 0.115, h); });
    for (const x of [140, 194, 248]) building(W, x, -300, 44, 17, 32, steel, { roof: "#8d98a3" });
    // carts and trucks on the concrete
    const truck = (c) => join([tint(box(2.2, 1.7, 4.4, { p: [0, 1.6, -0.6] }), c), tint(box(2.1, 1.3, 1.5, { p: [0, 1.35, 2.4] }), "#f4f4f0"), tint(box(2.3, 0.5, 6.2, { p: [0, 0.5, 0.2] }), "#22262c")]);
    ["#ffb21c", "#e8412f", "#2f7de0"].forEach((c, k) => W.copies(truck(c), W.matte, Array.from({ length: 6 }, () => ({ x: r.range(-225, -15), y: 2.8, z: r.range(-152, -132), a: r() * 6 }))));
    // one coming over every so often
    const fly = new THREE.Mesh(airliner("#ffffff", "#e8412f"), W.shine); W.root.add(fly); fly.rotation.order = "YXZ";
    W.moving.push((t) => { const k = (t % 26) / 26; fly.position.set(lerp(900, -900, k), 74 + (k - 0.5) ** 2 * 260, 150); fly.rotation.set(lerp(-0.08, 0.05, k) * -1, -Math.PI / 2, 0); });
    const green = (x, z, d, y) => !(Math.abs(z + 372) < 48 && x > -370 && x < 320) && !G.isInside(x, z);
    [1, 2].forEach((s) => W.copies(P.leafTree(s), W.facet, W.scatter(W.high ? 120 : 60, 26, 250, green, [1.1, 2.1])));
    W.range(far(["#5f8a63", "#94b08e", "#fff"]), lambert());
    W.ads(200, 90);
  },
  island(W, D) {
    D.palm(W);
    const { x, z } = VOLCANO, top = cone(x + 24, z) - 12 + W.track.y[0];
    const lake = W.add(new THREE.CircleGeometry(20, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ff6a1a", toneMapped: false })); lake.position.set(x, top, z);
    const shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: "#ff6a1a", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6, fog: false })); shine.scale.setScalar(110); shine.position.set(x, top + 14, z); W.root.add(shine);
    const puffs = Array.from({ length: 12 }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: i % 3 ? "#5b5350" : "#7d726c", transparent: true, depthWrite: false })); W.root.add(s); return s; });
    W.moving.push((t) => puffs.forEach((s, i) => { const k = (t * 0.035 + i / 12) % 1; s.position.set(x + k * k * 120 + Math.sin(i * 2.3) * 9, top + 10 + k * 150, z + Math.cos(i * 1.7) * 9 + k * 30); s.scale.setScalar(36 + k * 120); s.material.opacity = Math.sin(k * Math.PI) ** 0.7 * 0.75; }));
  },
  cape(W, D) {
    const G = W.ground, r = W.r;
    W.water(1.1, { deep: "#11688f", shallow: "#56b9b4", foam: 0.6 });
    // the launch pad, its tower and lightning masts
    const pads = W.add(new THREE.CircleGeometry(74, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: texture(1024, 1024, (g, w, h) => { slabs("#a9aba8", 40)(g, w, h); const f = g.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, 380); f.addColorStop(0, "rgba(20,18,16,.6)"); f.addColorStop(1, "rgba(20,18,16,0)"); g.fillStyle = f; g.fillRect(0, 0, w, h); }), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }), { receive: true }); pads.position.set(PAD.x, 3.93, PAD.z);
    W.copies(lattice(13, 108, 9, "#c8452f"), W.matte, [{ x: PAD.x, y: 3, z: PAD.z + 36 }]);
    W.add(tint(join([34, 62, 88].map((y) => box(3, 3, 17, { p: [PAD.x, y, PAD.z + 22] }))), "#d7dce0"), W.matte, { cast: true });
    W.copies(join([lattice(6, 96, 8, "#e3e6e8"), tint(cyl(0.25, 0.6, 34, 8, { p: [0, 112, 0] }), "#f5f6f7")]), W.matte, [[104, -478], [236, -470], [170, -612]].map(([x, z]) => ({ x, y: 2.5, z })), { cast: false });
    W.copies(join([tint(ball(9, 20, 14, { p: [0, 15, 0] }), "#f5f6f7"), ...[0, 1, 2, 3, 4, 5].map((i) => tint(cyl(0.4, 0.4, 14, 6, { p: [Math.cos(i * 1.047) * 7.5, 6, Math.sin(i * 1.047) * 7.5] }), "#aab3bb"))]), W.shine, [{ x: 62, y: 3, z: -470 }, { x: 34, y: 3, z: -470 }]);
    // the building where rockets are put together
    const vab = texture(1024, 1024, (g, w, h) => {
      g.fillStyle = "#e7eaec"; g.fillRect(0, 0, w, h); g.fillStyle = "#6f7b87"; for (const x of [0, 0.31, 0.62, 0.93]) g.fillRect(x * w, 0, w * 0.07, h);
      g.fillStyle = "#a8b1b9"; g.fillRect(w * 0.36, h * 0.12, w * 0.21, h); g.strokeStyle = "#88929c"; g.lineWidth = 5; for (let i = 0; i < 11; i++) { g.beginPath(); g.moveTo(w * 0.36, h * (0.12 + i * 0.08)); g.lineTo(w * 0.57, h * (0.12 + i * 0.08)); g.stroke(); }
      const X = w * 0.09, Y = h * 0.1, q = w * 0.2, l = q * 1.75; for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? "#ffffff" : "#c22531"; g.fillRect(X + (i * q) / 7, Y, q / 7 + 1, l); } g.fillStyle = "#1c3578"; g.fillRect(X + (q * 3) / 7, Y, (q * 4) / 7, l * 0.42); g.fillStyle = "#fff"; for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) g.fillRect(X + (q * 3) / 7 + 12 + i * 27, Y + 12 + j * 28, 7, 7);
      P.words(g, "KENNEDY", w * 0.78, h * 0.2, w * 0.25, h * 0.1, "#1c3578"); P.words(g, "SPACE CENTER", w * 0.78, h * 0.27, w * 0.25, h * 0.08, "#1c3578");
    });
    building(W, -130, -215, 96, 104, 78, vab, { y: 3, roof: "#cfd5d9" });
    building(W, -62, -205, 42, 26, 52, glass("#eceff1", "#6f97b0", 22, 5), { y: 3 });
    // old rockets on show
    const show = (h, R, a, b) => join([tint(cyl(R, R, h, 18, { p: [0, h / 2 + 1, 0] }), (x, y) => (y > h * 0.62 && y < h * 0.68 ? b : y < 3 ? b : a)), tint(cyl(0.1, R, R * 4, 18, { p: [0, h + 1 + R * 2, 0] }), b), ...[0, 1, 2, 3].map((i) => tint(box(0.2, 4, R * 1.8, { p: [Math.sin(i * 1.571) * R * 1.5, 2.6, Math.cos(i * 1.571) * R * 1.5], r: [0, i * 1.571, 0] }), b))]);
    [[26, 1.4, "#f5f6f7", "#1b1f26"], [34, 1.9, "#f5f6f7", "#c22531"], [20, 1.1, "#c9cfd4", "#1746a2"], [30, 1.6, "#f5f6f7", "#e07a2b"], [40, 2.3, "#f5f6f7", "#1b1f26"]].forEach(([h, R, a, b], i) => W.copies(show(h, R, a, b), W.shine, [{ x: -62 + i * 26, y: 3, z: -70 - (i % 2) * 12 }]));
    board(W, "KENNEDY SPACE CENTER", -4, 8.4, -46, 38, 5, 0, "#0c2340", "#ffffff"); W.add(tint(join([-14, 6].map((x) => box(1, 6, 1, { p: [x, 5, -46.6] }))), "#8d959d"), W.matte);
    const dry = (x, z, d, y) => y > 2.6 && !pad(x, z);
    [1, 2, 3].forEach((s) => W.copies(P.palmTree(s), W.matte, W.scatter(W.high ? 50 : 26, 5, 190, dry, [0.9, 1.4])));
    W.copies(P.bush(3, "#4a7f35", "#8fb552"), W.facet, W.scatter(170, 3, 170, (x, z, d, y) => y > 1.7 && !pad(x, z), [0.8, 2]), { cast: false });
    W.ads(230, 110);
  },
  moon(W) {
    const r = W.r, G = W.ground, put3 = (x, z, more) => ({ x, y: G.height(x, z), z, ...more });
    // the Earth, up in the sky
    const map = texture(1024, 512, (g, w, h) => {
      g.fillStyle = "#1b4f9c"; g.fillRect(0, 0, w, h); const q = rng(8);
      for (const [cx, cy, n, s] of [[210, 170, 26, 46], [290, 330, 20, 34], [560, 260, 26, 44], [560, 150, 18, 34], [730, 150, 34, 56], [860, 350, 14, 30]]) for (let i = 0; i < n; i++) { g.fillStyle = q.pick(["#3f7d3c", "#5b8a43", "#a08a56", "#6f8f4c"]); g.beginPath(); g.ellipse(cx + (q() - 0.5) * s * 2.6, cy + (q() - 0.5) * s * 2.2, 8 + q() * s * 0.6, 6 + q() * s * 0.5, q() * 3, 0, 7); g.fill(); }
      g.fillStyle = "#eef4f8"; g.fillRect(0, 0, w, 26); g.fillRect(0, h - 34, w, 34);
      for (let i = 0; i < 190; i++) { g.fillStyle = `rgba(255,255,255,${0.12 + q() * 0.35})`; g.beginPath(); g.ellipse(q() * w, 30 + q() * (h - 60), 20 + q() * 70, 3 + q() * 11, (q() - 0.5) * 0.6, 0, 7); g.fill(); }
    });
    const earth = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 32), new THREE.MeshStandardMaterial({ map, roughness: 0.8, fog: false, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 0.12 })); earth.position.set(1350, 560, 260); earth.rotation.set(0.3, 2.4, 0.3);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: "#5fa8ff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4, fog: false })); halo.scale.setScalar(480); halo.position.copy(earth.position); W.root.add(halo, earth);
    W.moving.push((t) => { earth.rotation.y = 2.4 + t * 0.01; });
    W.copies(P.rock(4, ["#5c5b59", "#a8a6a2"]), W.facet, W.scatter(W.high ? 260 : 140, 2, 220, undefined, [0.4, 2.6])); W.copies(P.rock(7, ["#55534f", "#9b9995"], 0.9), W.facet, W.scatter(40, 20, 260, undefined, [3, 8]));
    // a base: domes, tubes, solar panels
    const X = -30, Z = 110, dome = (R) => join([tint(new THREE.SphereGeometry(R, 26, 10, 0, 7, 0, Math.PI / 2), (x, y, z) => (Math.abs(y / R - 0.45) < 0.09 ? "#2b3a4c" : "#eef1f3")), tint(cyl(R * 1.02, R * 1.06, 1.6, 26, { p: [0, 0.2, 0] }), "#ff7a1c")]);
    W.copies(dome(11), W.shine, [put3(X, Z)]); W.copies(dome(7), W.shine, [put3(X + 26, Z + 8), put3(X - 22, Z + 12), put3(X + 6, Z + 28)]);
    W.add(tint(join([[X + 13, Z + 4, 26, 1.25], [X - 11, Z + 6, 22, -1.1], [X + 3, Z + 14, 26, 0.2]].map(([x, z, l, a]) => cyl(1.7, 1.7, l, 14, { p: [x, G.height(x, z) + 1.6, z], r: [Math.PI / 2, 0, -a] }))), "#d5dade"), W.shine, { cast: true });
    W.copies(join([tint(box(9, 0.2, 4.6, { p: [0, 3.4, 0], r: [0.6, 0, 0] }), "#1a3a86"), tint(box(9.3, 0.1, 4.9, { p: [0, 3.32, -0.03], r: [0.6, 0, 0] }), "#dfe4e8"), tint(cyl(0.15, 0.2, 3.4, 8, { p: [0, 1.6, 0] }), "#aab3bb")]), W.shine, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => put3(X - 34 + (i % 4) * 11, Z - 34 - Math.floor(i / 4) * 9, { a: 0.4 })));
    // a lander, flags and rovers
    const leg = (a) => cyl(0.16, 0.16, 5, 6, { p: [Math.cos(a) * 3.4, 2, Math.sin(a) * 3.4], r: [Math.sin(a) * 0.6, 0, -Math.cos(a) * -0.6] });
    W.copies(join([tint(cyl(3, 3.2, 2.4, 8, { p: [0, 3.4, 0] }), "#d9a441"), tint(cyl(1.5, 2.6, 2.8, 8, { p: [0, 6, 0] }), "#dfe3e7"), tint(join([0.8, 2.37, 3.94, 5.5].map(leg)), "#d9a441"), tint(cyl(0.6, 1.2, 1.2, 12, { p: [0, 1.7, 0] }), "#4b535e")]), W.shine, [put3(60, 74, { s: 1.5 }), put3(-150, 88, { s: 1.4, a: 2 })]);
    const flag = join([tint(cyl(0.07, 0.07, 6, 6, { p: [0, 3, 0] }), "#dfe3e7"), tint(box(3.4, 2, 0.06, { p: [1.75, 4.9, 0] }), "#c22531"), tint(box(3.42, 0.3, 0.08, { p: [1.75, 4.9, 0] }), "#ffffff"), tint(box(1.4, 1, 0.1, { p: [0.75, 5.4, 0] }), "#1c3578")]);
    W.copies(flag, W.matte, [put3(48, 66, { a: 0.5 }), put3(X - 12, Z - 14, { a: 2.7 }), ...W.beside(150, (s, side) => (side > 0 ? W.track.wall + 3 : null)).map((p) => ({ ...p, a: p.a + 0.4 }))]);
    W.copies(join([tint(box(2.2, 0.4, 3.6, { p: [0, 1.1, 0] }), "#dfe3e7"), tint(box(1.6, 0.8, 0.5, { p: [0, 1.7, -0.4] }), "#d9a441"), tint(cyl(1, 0.2, 0.4, 14, { p: [0, 3, 1.2], r: [0.6, 0, 0] }), "#f5f6f7"), tint(cyl(0.06, 0.06, 1.8, 6, { p: [0, 2.1, 1.3] }), "#8d959d"), ...[-1, 1].flatMap((s) => [-1.3, 0, 1.3].map((q) => tint(cyl(0.55, 0.55, 0.45, 12, { p: [s * 1.3, 0.55, q], r: [0, 0, Math.PI / 2] }), "#3b424c")))]), W.shine, [put3(40, 48, { a: 1 }), put3(X + 14, Z - 18, { a: 2 }), put3(150, 120, { a: 4 })]);
    W.ads(260, 60);
  },
};
