// The stretches on top of a giant plane, rocket or spaceship (`craft` in MAPS): the craft itself, and the world moving around it.
// The craft stands still and everything else moves: FLIGHTS says, by how far along it you are (0 to 1), how high it is, how much its nose
// is up, what the sky looks like and so on. So it has always just got there when you jump off.
import * as THREE from "three";
import { clamp, lerp, mod, rng, smooth } from "../engine/util.js";
import { strip } from "./ground.js";
import { words } from "./props.js";
import { fanFace, fin, loft, wing } from "./craft.js";
import { ball, box, cyl, glow, join, put, texture, tint } from "./build.js";

const base = { fog: ["#c6dcea", 500, 3000], env: 0.62, exposure: 0.92, floor: "#93998c", curb: null, space: true, start: false };
export const DECKS = {
  jet: { ...base, craft: "plane", sky: { top: "#1f6fd0", mid: "#c3e0f2", low: "#b9cfdd", sun: [0.45, 0.6, 0.45], sunColor: "#fff3d8", clouds: 0.8 }, sun: ["#fff2da", 3], road: { base: "#4a4e55", line: "#ffd02e", edge: "#ffffff", rough: 0.85 }, wall: "blocks", blocks: ["#12a7a0", "#f6f3ea"], arrows: ["#ffd02e", "#17181b"], ramp: ["#e8412f", "#ffffff"] },
  stack: { ...base, craft: "rocket", sky: { top: "#1b6ecb", mid: "#bfe3f3", low: "#8fbcc2", sun: [-0.35, 0.6, -0.5], sunColor: "#fff1cf", clouds: 0.5 }, sun: ["#fff0d2", 3.1], fill: ["#a9c4f0", "#5c5a58", 0.5], road: { base: "#3d424b", line: "#ffffff", edge: "#ffd02e", rough: 0.8 }, wall: "blocks", blocks: ["#f4f4f0", "#1746a2"], arrows: ["#16181d", "#ffd02e"], ramp: ["#1746a2", "#ffffff"] },
  liner: { ...base, craft: "ship", sky: { top: "#010103", mid: "#020206", low: "#010103", sun: [0.5, 0.55, 0.3], sunColor: "#ffffff", sunGlow: 0.16, sunSize: 0.0009, stars: 1.5 }, fog: ["#020206", 700, 3000], sun: ["#fffaf0", 3.2], env: 0.5, exposure: 0.95, floor: "#3c4048", fill: ["#9fc0ff", "#3b4460", 0.9], road: { base: "#353b49", line: "#dff1ff", edge: "#7fd4ff", rough: 0.5 }, wall: "neon", arrows: ["#12131c", "#59c8ff"], ramp: ["#1b4ca8", "#a9c8f5"], night: true },
};

// alt: how high above the ground. tip: nose up, in degrees. lean: rolled over. v: how fast the ground goes by. bend: how round the world
// looks (0 is flat). show: how clearly the ground is seen, mix: how much of its second picture. air: streaks going by, hot: on fire.
const FLIGHTS = {
  plane: [
    { at: 0, alt: 66, tip: 0, lean: 0, v: 50, bend: 0, show: 1, mix: 0, air: 0, hot: 0, top: "#1f6fd0", mid: "#c3e0f2", low: "#b9cfdd", stars: 0, clouds: 0.8 },
    { at: 0.13, alt: 66, v: 105, tip: 0, air: 0.3 }, { at: 0.17, alt: 72, tip: 9 }, { at: 0.26, alt: 320, tip: 15, air: 0.6 }, { at: 0.38, alt: 860, tip: 13, mix: 0, v: 130 }, { at: 0.43, alt: 1040, tip: 8, mix: 1, clouds: 0.5, top: "#1459b8" }, { at: 0.55, alt: 1250, tip: 1, v: 150, air: 0.5, bend: 0.0000016, top: "#0d4aa6", mid: "#b6dcf5", clouds: 0.25 },
    { at: 0.72, alt: 1210, tip: -3 }, { at: 0.86, alt: 780, tip: -9, lean: 0 }, { at: 1, alt: 420, tip: -10, v: 150, air: 0.8, top: "#1467c8", mid: "#a9ddf5", clouds: 0.6, bend: 0.0000016 },
  ],
  rocket: [
    { at: 0, alt: 60, tip: 86, lean: 0, v: 0, bend: 0, show: 1, mix: 0, air: 0, hot: 0, top: "#1b6ecb", mid: "#bfe3f3", low: "#8fbcc2", stars: 0, clouds: 0.5 },
    { at: 0.1, alt: 60, tip: 86, air: 0 }, { at: 0.2, alt: 420, tip: 84, air: 0.5 }, { at: 0.34, alt: 1700, tip: 70, air: 1, top: "#0e4a9e", mid: "#8cc4ea", low: "#8fbcd8", clouds: 0.3, mix: 0.2, bend: 0.000002, lean: 0 },
    { at: 0.48, alt: 3000, tip: 46, air: 0.8, top: "#04163f", mid: "#2f6fc0", low: "#6fb0e8", stars: 0.3, clouds: 0, mix: 1, bend: 0.000005, lean: 34 }, { at: 0.62, alt: 4000, tip: 10, air: 0.3, top: "#01030c", mid: "#06142f", low: "#0b2f6a", stars: 1.3, bend: 0.000011, v: 120, lean: 62 },
    { at: 0.8, alt: 4400, tip: -4, top: "#010103", mid: "#020308", low: "#03060f", stars: 1.5, lean: 72, bend: 0.000016 }, { at: 1, alt: 5200, tip: -4, air: 0.5, v: 160, bend: 0.00002, lean: 60 },
  ],
  ship: [
    { at: 0, alt: 50, tip: 30, lean: 0, v: 80, bend: 0.00001, show: 1, mix: 0, air: 0, hot: 0, top: "#010103", mid: "#020206", low: "#010103", stars: 1.5, clouds: 0 },
    { at: 0.1, alt: 90, tip: 40 }, { at: 0.3, alt: 2400, tip: 62, bend: 0.00004, show: 1, air: 0.4 }, { at: 0.38, alt: 4200, tip: 70, show: 0, mix: 0 }, { at: 0.4, alt: 4200, tip: 0, mix: 1, bend: 0.00001 }, { at: 0.64, alt: 4000, tip: -6, show: 0, air: 0.6, hot: 0 },
    { at: 0.72, alt: 3600, tip: -10, show: 1, hot: 0.8, air: 1, v: 200, stars: 1, top: "#020512", mid: "#0d2a5c", low: "#3a7fd0" }, { at: 0.84, alt: 2200, tip: -14, hot: 1, top: "#0b3b86", mid: "#7db8e6", low: "#8fc4e8", stars: 0, clouds: 0 }, { at: 0.94, alt: 1000, hot: 0.1, air: 0.8, tip: -12, bend: 0.000002, top: "#1b6ecb", mid: "#bfe3f3", low: "#8fbcc2", clouds: 0.6 }, { at: 1, alt: 620, tip: -10, hot: 0, bend: 0.000001, v: 200 },
  ],
};
for (const list of Object.values(FLIGHTS)) for (let i = 0; i < list.length; i++) { if (i) list[i] = { ...list[i - 1], ...list[i] }; for (const c of ["top", "mid", "low"]) if (typeof list[i][c] === "string") list[i][c] = new THREE.Color(list[i][c]); }
// What's said on the way: [how far along, words, sound].
export const CUES = {
  plane: [[0.1, "Takeoff!", "spool"], [0.4, "Above the clouds", ""], [0.9, "Jump!", "opened"]],
  rocket: [[0.015, "3", "count"], [0.045, "2", "count"], [0.075, "1", "count"], [0.1, "Liftoff!", "ignite"], [0.5, "Boosters away", "clunk"], [0.63, "You're in space", ""], [0.92, "Jump!", "opened"]],
  ship: [[0.08, "Liftoff!", "spool"], [0.3, "Next stop: Earth", ""], [0.66, "Coming in hot", "ignite"], [0.91, "Jump!", "opened"]],
};
// How hard the engines work, 0 to 1 (for the sound and the shaking).
export function thrust(kind, k) {
  if (kind === "plane") return 0.35 + 0.65 * smooth(0, 0.1, k) - 0.55 * smooth(0.36, 0.5, k);
  if (kind === "rocket") return 0.12 + 0.88 * smooth(0.09, 0.12, k) * (1 - 0.82 * smooth(0.42, 0.62, k));
  return 0.25 + 0.45 * smooth(0.06, 0.1, k) * (1 - smooth(0.25, 0.4, k)) + 0.75 * smooth(0.62, 0.74, k) * (1 - smooth(0.86, 0.96, k));
}

// ---------- Pictures ----------
const fields = () => texture(1024, 1024, (g, w, h) => {
  const r = rng(4); g.fillStyle = "#7c9a4c"; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h;) { const hh = Math.min(h - y, 50 + r() * 90); for (let x = 0; x < w;) { const ww = Math.min(w - x, 60 + r() * 130); g.fillStyle = r.pick(["#6f9440", "#8fa94e", "#5a8238", "#b8a95c", "#a3b866", "#4b7433", "#c6b673"]); g.fillRect(x, y, ww, hh); g.strokeStyle = "rgba(40,60,20,.5)"; g.lineWidth = 2; g.strokeRect(x, y, ww, hh); g.strokeStyle = "rgba(0,0,0,.07)"; for (let q = 5; q < hh; q += 6) { g.beginPath(); g.moveTo(x, y + q); g.lineTo(x + ww, y + q); g.stroke(); } x += ww; } y += hh; }
  for (let i = 0; i < 1500; i++) { g.fillStyle = r() < 0.5 ? "#335a28" : "#446c30"; g.beginPath(); g.arc(r() * w, r() * h, 1.5 + r() * 4, 0, 7); g.fill(); }
  g.fillStyle = "#a9a79f"; g.fillRect(0, 380, w, 9); g.fillRect(620, 0, 8, h);
  for (let i = 0; i < 160; i++) { g.fillStyle = r.pick(["#c65b42", "#e9e6dd", "#8d6a55"]); g.fillRect(590 + r() * 70, r() * h, 5, 6); }
}, { repeat: true, aniso: 16 });
const sea = () => texture(512, 512, (g, w, h) => { const r = rng(9); g.fillStyle = "#1b76ab"; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h, q = 10 + r() * 50; g.fillStyle = r() < 0.5 ? "rgba(10,80,140,.14)" : "rgba(80,190,210,.1)"; for (const dx of [0, w, -w]) for (const dy of [0, h, -h]) { g.beginPath(); g.ellipse(x + dx, y + dy, q, q * 0.5, 0.3, 0, 7); g.fill(); } } for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${0.1 + r() * 0.3})`; g.fillRect(r() * w, r() * h, 2 + r() * 7, 1.2); } }, { repeat: true, aniso: 16 });
const coast = () => texture(1024, 1024, (g, w, h) => {
  const r = rng(12); g.fillStyle = "#1b76ab"; g.fillRect(0, 0, w, h); const edge = (y) => w * 0.56 + Math.sin((y / h) * Math.PI * 2) * 60 + Math.sin((y / h) * Math.PI * 6) * 22;
  for (const [d, c] of [[26, "#3fa3ba"], [10, "#e3d3a0"], [0, "#6f9a4a"]]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); for (let y = 0; y <= h; y += 8) g.lineTo(edge(y) + d, y); g.lineTo(0, h); g.fill(); }
  for (let i = 0; i < 900; i++) { const y = r() * h, x = r() * (edge(y) - 16); g.fillStyle = r.pick(["rgba(63,110,52,.5)", "rgba(150,170,90,.4)", "rgba(40,120,150,.45)"]); g.beginPath(); g.ellipse(x, y, 4 + r() * 18, 3 + r() * 9, r() * 3, 0, 7); g.fill(); }
  g.fillStyle = "#b9bab6"; g.beginPath(); g.arc(w / 2, h / 2, 17, 0, 7); g.fill(); g.fillRect(w / 2 - 190, h / 2 - 3, 190, 6);
}, { repeat: true, aniso: 16 });
// The Earth, from space. flat: a piece of it that repeats.
export const earthMap = () => texture(1024, 512, (g, w, h) => {
  g.fillStyle = "#1b4f9c"; g.fillRect(0, 0, w, h); const q = rng(8);
  for (const [cx, cy, n, s] of [[210, 170, 26, 46], [290, 330, 20, 34], [560, 260, 26, 44], [560, 150, 18, 34], [730, 150, 34, 56], [860, 350, 14, 30]]) for (let i = 0; i < n; i++) { g.fillStyle = q.pick(["#3f7d3c", "#5b8a43", "#a08a56", "#6f8f4c"]); g.beginPath(); g.ellipse(cx + (q() - 0.5) * s * 2.6, cy + (q() - 0.5) * s * 2.2, 8 + q() * s * 0.6, 6 + q() * s * 0.5, q() * 3, 0, 7); g.fill(); }
  g.fillStyle = "#eef4f8"; g.fillRect(0, 0, w, 26); g.fillRect(0, h - 34, w, 34);
  for (let i = 0; i < 190; i++) { g.fillStyle = `rgba(255,255,255,${0.12 + q() * 0.35})`; g.beginPath(); g.ellipse(q() * w, 30 + q() * (h - 60), 20 + q() * 70, 3 + q() * 11, (q() - 0.5) * 0.6, 0, 7); g.fill(); }
}, { repeat: true });
const fromSpace = () => texture(1024, 1024, (g, w, h) => {
  const r = rng(21), all = (x, y, q, fn) => { for (const dx of [0, w, -w]) for (const dy of [0, h, -h]) if (x + dx > -q && x + dx < w + q && y + dy > -q && y + dy < h + q) fn(x + dx, y + dy); };
  g.fillStyle = "#16539c"; g.fillRect(0, 0, w, h);
  for (const [cx, cy, n, s] of [[240, 300, 60, 120], [700, 720, 50, 110], [820, 180, 24, 60]]) for (let i = 0; i < n; i++) { const x = cx + (r() - 0.5) * s * 2, y = cy + (r() - 0.5) * s * 2, q = 10 + r() * s * 0.35; g.fillStyle = r.pick(["#4b7f3e", "#6b8f48", "#a89258", "#3b6f3a"]); all(x, y, q, (x, y) => { g.beginPath(); g.ellipse(x, y, q, q * 0.7, i, 0, 7); g.fill(); }); }
  for (let k = 0; k < 26; k++) { const cx = r() * w, cy = r() * h, a = r() * 3; for (let i = 0; i < 46; i++) { const t = (r() - 0.5) * 190, q = 6 + r() * 20, x = cx + Math.cos(a) * t + (r() - 0.5) * 36, y = cy + Math.sin(a) * t + (r() - 0.5) * 36; all(x, y, q * 2, (x, y) => { const f = g.createRadialGradient(x, y, 0, x, y, q); f.addColorStop(0, "rgba(255,255,255,.42)"); f.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = f; g.fillRect(x - q, y - q, q * 2, q * 2); }); } }
}, { repeat: true, aniso: 16 });
const moonMap = (w = 1024, h = 1024) => texture(w, h, (g) => { const r = rng(31); g.fillStyle = "#9b9995"; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.fillStyle = "rgba(70,69,68,.13)"; g.beginPath(); g.ellipse(r() * w, r() * h, 40 + r() * 120, 30 + r() * 70, r() * 3, 0, 7); g.fill(); } for (let i = 0; i < 420; i++) { const x = r() * w, y = r() * h, q = 2 + r() ** 3 * 42; g.fillStyle = "rgba(60,59,58,.38)"; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.strokeStyle = "rgba(225,223,218,.55)"; g.lineWidth = 1 + q * 0.12; g.beginPath(); g.arc(x, y, q, 0.6, 3.6); g.stroke(); } }, { repeat: true, aniso: 16 });
// Far-off things are drawn first, behind everything. (`transparent` would put them after the road; their own blending doesn't.)
const FAR = { transparent: false, blending: THREE.CustomBlending, depthTest: false, depthWrite: false, fog: false }, GLOW = { ...FAR, blendDst: THREE.OneFactor };
const puffMap = () => texture(256, 256, (g, w) => { for (let i = 0; i < 46; i++) { const a = Math.random() * 6.28, d = Math.random() ** 0.7 * w * 0.27, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d * 0.62, q = w * (0.09 + Math.random() * 0.13), v = Math.round(255 - 46 * clamp(y / w - 0.3, 0, 1)), f = g.createRadialGradient(x, y, 0, x, y, q); f.addColorStop(0, `rgba(${v},${v},255,.5)`); f.addColorStop(1, `rgba(${v},${v},255,0)`); g.fillStyle = f; g.fillRect(x - q, y - q, q * 2, q * 2); } });

// The world below: a round piece of ground around you, its picture sliding by, bending away at the edges when you're high up.
function makeGlobe(a, b, [sa, sb]) {
  const g = new THREE.BufferGeometry(), P = [], I = [], N = 72, M = 44;
  for (let j = 0; j <= M; j++) for (let i = 0; i < N; i++) { const q = (j / M) ** 2.6, w = (i / N) * Math.PI * 2; P.push(Math.cos(w) * q, 0, Math.sin(w) * q); if (j) { const k = (i + 1) % N, c = (j - 1) * N; I.push(c + i, c + k, j * N + i, c + k, j * N + k, j * N + i); } }
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const u = { a: { value: a }, b: { value: b }, sa: { value: 1 / sa }, sb: { value: 1 / sb }, at: { value: new THREE.Vector2() }, alt: { value: 0 }, bend: { value: 0 }, mixed: { value: 0 }, show: { value: 1 }, haze: { value: new THREE.Color() }, rim: { value: new THREE.Color("#7fc4ff") } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, ...FAR, side: THREE.DoubleSide,
    vertexShader: `uniform float alt, bend; varying vec2 vP; varying float vE;
      void main() { vec2 p = position.xz * 22000.; float r = length(p); vP = p; vec3 q = vec3(p.x, -alt - bend * r * r, p.y);
        vec3 n = normalize(vec3(2. * bend * p.x, 1., 2. * bend * p.y)); vE = dot(n, -normalize(q)); vec4 o = projectionMatrix * vec4(mat3(modelViewMatrix) * q, 1.); gl_Position = o.xyww; }`,
    fragmentShader: `uniform sampler2D a, b; uniform float sa, sb, alt, mixed, show, bend; uniform vec2 at; uniform vec3 haze, rim; varying vec2 vP; varying float vE;
      void main() { if (vE <= 0.) discard; vec2 p = vP + at; vec3 c = mix(texture2D(a, p * sa + .5).rgb, texture2D(b, p * sb).rgb, mixed);
        float d = length(vP), high = smoothstep(.000003, .00001, bend), low = 1. - exp(-pow(d / (900. + alt * 5.), 1.6)); c = mix(c, mix(haze, rim, high), mix(low, pow(1. - vE, 5.) * .95, high));
        gl_FragColor = vec4(c, show * mix(1., smoothstep(0., .03, vE), high)); #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`.replace("); #include", ");\n#include"),
  });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = -9;
  return { node: m, u };
}
// A round world far off in space, ahead.
function makeBall(map, halo) {
  const node = new THREE.Group(), m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshStandardMaterial({ map, roughness: 0.9, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 0.16, ...FAR })); m.renderOrder = -7; node.add(m);
  if (halo) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: halo, opacity: 0.5, ...GLOW })); s.scale.setScalar(3.3); s.renderOrder = -8; node.add(s); }
  return { node, mat: m.material, ball: m };
}

// ---------- The crafts ----------
const at = (z, cy, w, h, e = 5) => [z, cy, w, h, e];
// The hangar everyone comes out of.
function tunnel(W, z1, [skin, trim], lamp) {
  const w = W.track.wall + 1.5, h = 9, z0 = -40, L = z1 - z0, solid = [], lights = [];
  const inner = loft([at(z0, 0, w, h, 4), at(z1, 0, w, h, 4)], { n: 48, caps: [true, false] }), outer = loft([at(z0 - 1, 0, w + 1.6, h + 1.6, 4), at(z1, 0, w + 1.6, h + 1.6, 4)], { n: 48, caps: [true, false] });
  const arch = (r0, r1, z, d) => { const s = new THREE.Shape(), p = new THREE.Path(), pt = (o, r, i) => { const a = (i / 30) * Math.PI, c = Math.cos(a), q = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** 0.5 * (w + r), Math.abs(q) ** 0.5 * (h + r)]; }; for (let i = 0; i <= 30; i++) s[i ? "lineTo" : "moveTo"](...pt(s, r1, i)); for (let i = 30; i >= 0; i--) s.lineTo(...pt(p, r0, i)); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, z); };
  solid.push(tint(inner, "#3a414c"), tint(outer, skin));
  for (let z = z0 + 6; z < z1 - 3; z += 9) { solid.push(tint(arch(-0.55, 0.02, z, 0.8), "#59626f")); lights.push(tint(box(5, 0.12, 0.5, { p: [0, h - 0.75, z + 4.5] }), lamp)); for (const s of [1, -1]) lights.push(tint(box(0.1, 0.22, 5, { p: [s * (w - 0.35), 3.2, z + 4.5] }), lamp)); }
  solid.push(tint(arch(-0.7, 2.4, z1 - 0.6, 1.8), trim));
  W.add(join(solid), W.matte, { cast: true, receive: true });
  W.add(join(lights), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
}
// A picture lying flat.
function decal(W, text, x, y, z, w, h, a, ink, geo) {
  const map = texture(1024, Math.max(32, Math.round((1024 * h) / w)), (g, X, Y) => { g.clearRect(0, 0, X, Y); words(g, text, X / 2, Y / 2, X * 0.96, Y * 0.9, ink); });
  const m = W.add(geo || new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.y = a; return m;
}
function flame(colors, r, len) {
  const f = new THREE.Group();
  for (const [color, k] of [[colors[0], 1], [colors[1], 0.55]]) f.add(new THREE.Mesh(new THREE.ConeGeometry(r * k, len * k, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, (-len * k) / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })));
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: colors[0], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8, fog: false })); s.scale.setScalar(r * 5); f.add(s);
  return f;
}

const BUILD = {
  plane(W, D) {
    const H = [], white = "#cbd2d9", grey = "#8e9aa6", teal = "#12a7a0", top = -0.16;
    H.push(tint(loft([at(-150, 0, 3, 5, 2), at(-90, -14, 16, 15, 3), at(-30, -26.16, 23, 26, 5), at(120, -28.16, 25, 28, 6), at(700, -28.16, 25, 28, 6), at(730, -31, 23, 26, 4), at(768, -37, 18, 19, 3), at(795, -44, 9, 9, 2), at(800, -45, 1, 1, 2)], { n: 72 }), (x, y, z) => (y < -44 ? grey : y < -22 && y > -32 ? teal : white)));
    for (const s of [1, -1]) {
      H.push(tint(wing([[s * 12, 228], [s * 12, 488], [s * 52, 452], [s * 264, 424], [s * 264, 304], [s * 70, 296]], 6, top - 6), (x, y, z) => (y < top - 1 ? grey : white)));
      H.push(tint(wing([[s * 2, -46], [s * 92, -96], [s * 92, -124], [s * 2, -104]], 3, 6), white), tint(fin([[300, -3], [286, 30], [322, 34], [420, -3]], 2.4, s * 263), teal));
      for (const x of [95, 180]) {
        H.push(tint(cyl(15, 12.5, 62, 36, { p: [s * x, -24, 452], r: [Math.PI / 2, 0, 0] }), teal), tint(cyl(15.4, 15.4, 5, 36, { p: [s * x, -24, 482], r: [Math.PI / 2, 0, 0] }), "#dfe4e8"), tint(box(3, 10, 44, { p: [s * x, -8, 436] }), white));
        const f = new THREE.Mesh(new THREE.CircleGeometry(13.6, 40), new THREE.MeshStandardMaterial({ map: fanFace(), roughness: 0.6 })); f.position.set(s * x, -24, 485); W.root.add(f); D.turning.push((dt) => { f.rotation.z -= dt * 26; });
      }
      // windows, panel lines and flaps
      for (let z = 130; z < 700; z += 9) if (z < 240 || z > 480) H.push(tint(box(0.5, 4.4, 3.4, { p: [s * 24.9, -16, z] }), "#1d2733"));
      for (const [x0, x1, z] of [[90, 165, 288], [172, 250, 289]]) H.push(tint(box(x1 - x0, 0.1, 0.5, { p: [s * (x0 + x1) / 2, top + 0.03, z + 16] }), "#aab3bd"), tint(box(0.5, 0.1, 22, { p: [s * x0, top + 0.03, z + 5] }), "#aab3bd"), tint(box(0.5, 0.1, 22, { p: [s * x1, top + 0.03, z + 5] }), "#aab3bd"));
      H.push(tint(box(196, 0.12, 2.6, { p: [s * 156, top + 0.03, 432], r: [0, s * 0.13, 0] }), teal));
      D.blink(s * 264, 34, 304, s > 0 ? "#ff2a2a" : "#2aff6a", 12); D.blink(s * 23, 2, 520, "#ffffff", 7);
    }
    H.push(tint(fin([[40, 9], [-50, 112], [-98, 112], [-96, 2]], 5, 0), teal), tint(fin([[-22, 80], [-50, 112], [-98, 112], [-97, 80]], 5.4, 0), white));
    // the cockpit's windows, down ahead of the last ramp
    H.push(tint(loft([at(746, -20.5, 17, 8, 3), at(770, -27, 12, 8.4, 3)], { n: 40 }), "#1a2634"));
    for (let z = 500; z < 690; z += 38) for (const s of [1, -1]) H.push(tint(box(0.3, 5, 2.6, { p: [s * 20, 1.4, z] }), "#e8412f"));
    W.add(join(H), W.shine, { cast: true, receive: true });
    decal(W, "HYPER AIR", 126, -0.06, 362, 130, 42, Math.PI, "#0b6f6a"); decal(W, "HYPER AIR", -130, -0.06, 362, 170, 54, Math.PI, "#0b6f6a");
    tunnel(W, 120, [white, teal], "#fff4d8");

    // the airfield, until it's out of sight: a runway, its lights, trees and buildings
    const P = 1500, field = (D.field = new THREE.Group()), r = rng(3), bits = [], trees = [], strips = [];
    for (let z = 0; z < P; z += 50) { strips.push(tint(box(3.4, 0.1, 26, { p: [0, 0.3, z] }), "#f4f4f0")); for (const s of [1, -1]) { strips.push(tint(box(2, 0.1, 50, { p: [s * 88, 0.3, z + 25] }), "#f4f4f0")); bits.push(tint(box(1.6, 3, 1.6, { p: [s * 96, 1.5, z] }), "#ffe7a0")); } }
    for (let z = 20; z < P; z += r.range(60, 130)) for (const s of [1, -1]) { const w = r.range(40, 90), h = r.range(18, 44), d = r.range(36, 60); bits.push(tint(box(d, h, w, { p: [s * r.range(330, 470), h / 2, z] }), r.pick(["#c9d0d6", "#e9edf0", "#a9b4be", "#8fb3c8", "#d8cdbb"]))); }
    for (let i = 0; i < 260; i++) { const s = r.chance(0.5) ? 1 : -1, k = r.range(0.8, 1.7), x = s * r.range(520, 1100), z = r() * P; trees.push(tint(ball(9 * k, 7, 5, { p: [x, 11 * k, z] }), r.pick(["#3f6b2d", "#4f7f35", "#5d8c3b"]))); }
    const all = join([tint(box(190, 0.1, P, { p: [0, 0.1, P / 2] }), "#565a60"), ...strips, ...bits, ...trees]);
    for (let i = -1; i < 2; i++) { const m = new THREE.Mesh(all, W.matte); m.position.z = i * P; m.frustumCulled = false; field.add(m); }
    D.around.add(field);
    // the island, ahead
    const isle = (D.isle = new THREE.Group()), flat = (geo, color, o) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, vertexColors: color === "#ffffff", ...FAR })); m.renderOrder = o; isle.add(m); return m; };
    flat(new THREE.CircleGeometry(640, 40).rotateX(-Math.PI / 2).scale(1.15, 1, 1), "#7fd6d6", -8.6).material.opacity = 0.6; flat(new THREE.CircleGeometry(520, 40).rotateX(-Math.PI / 2).scale(1.15, 1, 1), "#ecdcaa", -8.5); flat(new THREE.CircleGeometry(460, 40).rotateX(-Math.PI / 2).scale(1.15, 1, 1), "#6d9c4a", -8.4);
    flat(tint(new THREE.CylinderGeometry(38, 290, 270, 40, 8).translate(0, 135, 0), (x, y, z) => (y > 236 ? "#ff6a2a" : new THREE.Color("#5f7f3f").lerp(new THREE.Color("#4a3b36"), smooth(40, 130, y + Math.sin(Math.atan2(z, x) * 9) * 14)).multiplyScalar(x > 0 ? 1.15 : 0.82))), "#ffffff", -8.3);
    const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: D.puff, color: "#8d8580", opacity: 0.85, ...FAR })); smoke.scale.set(330, 300, 1); smoke.position.set(50, 370, 0); smoke.renderOrder = -8.2; isle.add(smoke);
    D.around.add(isle);
  },

  rocket(W, D) {
    const H = [], orange = "#e07a2b", white = "#dfe3e7", black = "#1b1f26", top = -0.16, h = 34;
    const L = (list, color) => H.push(tint(loft(list.map(([z, w, e = 5, drop = 0]) => at(z, top - h - drop, w, h - drop * 0.3, e)), { n: 72 }), color));
    L([[-60, 37], [610, 37]], orange); L([[610, 34], [664, 34]], black); L([[664, 36], [1244, 36]], white); L([[1244, 36], [1290, 30, 4, 4], [1340, 17, 3, 14], [1375, 4, 2, 26]], white);
    for (const z of [126, 250, 372, 494, 602]) H.push(tint(loft([at(z, top - h, 37.3, h + 0.1), at(z + 3, top - h, 37.3, h + 0.1)], { n: 72 }), "#b85c1a"));
    for (const z of [680, 812, 950, 1090, 1236]) H.push(tint(loft([at(z, top - h, 36.3, h + 0.1), at(z + 5, top - h, 36.3, h + 0.1)], { n: 72 }), black));
    for (let z = 612; z < 664; z += 8) for (const s of [1, -1]) H.push(tint(box(1.2, 1.2, 11, { p: [s * 24, 0.6, z + 4], r: [0, 0.7 * s, 0] }), "#ffcf24"));
    for (const s of [1, -1]) {
      H.push(tint(box(2.6, 2.4, 1100, { p: [s * 28.6, -1.6, 600] }), "#c9ced4"));
      for (let z = 140; z < 1240; z += 46) H.push(tint(box(3.6, 3.2, 2.4, { p: [s * 28.6, -1.3, z] }), "#8d959d"));
      for (const z of [760, 1010, 1180]) H.push(tint(box(4, 5, 7, { p: [s * 27, 1.4, z] }), white), ...[-2, 2].map((q) => tint(cyl(1.4, 0.7, 3, 12, { p: [s * 30, 2, z + q], r: [0, 0, s * 1.57] }), "#4b535e")));
      // a booster: it lets go halfway up
      const B = [], R = 21, b = new THREE.Group();
      for (const [z0, z1, r0, r1, c] of [[-60, 560, R, R, white], [560, 640, R, 2, white], [40, 52, R + 0.2, R + 0.2, black], [300, 306, R + 0.2, R + 0.2, black], [540, 560, R + 0.2, R + 0.2, orange], [-76, -60, R - 3, R, "#4b535e"]]) B.push(tint(new THREE.CylinderGeometry(r1, r0, z1 - z0, 40).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2), c));
      for (const z of [150, 420]) B.push(tint(box(14, 2.4, 4, { p: [-s * 22, 4, z] }), "#8d959d"));
      const m = new THREE.Mesh(join(B), W.shine); m.castShadow = W.high; b.add(m); b.position.set(s * 64, -15, 0);
      const text = decal(W, "HYPER SPACE", 0, 0, 0, 240, 25, 0, "#1746a2", new THREE.PlaneGeometry(240, 25, 1, 10)); { const q = text.geometry.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), a = s * (0.75 - q.getY(i) / R); q.setXYZ(i, Math.sin(-a) * (R + 0.25), Math.cos(a) * (R + 0.25), x * s); } text.geometry.computeVertexNormals(); } text.position.set(0, 0, 250); b.add(text);
      const f = flame(["#ff7a1c", "#ffe9a8"], 15, 190); f.position.z = -72; b.add(f); D.fires.push(f);
      W.root.add(b); D.boosters.push({ b, s, f });
    }
    const f = flame(["#ff7a1c", "#ffe9a8"], 28, 300); f.position.set(0, -34, -58); W.root.add(f); D.fires.push(f);
    W.add(join(H), W.shine, { cast: true, receive: true });
    tunnel(W, 124, [orange, black], "#ffe2b8");
    // the launch tower, going by as it rises
    const T = [], tw = 30, X = -140; for (const x of [-tw / 2, tw / 2]) for (const y of [-tw / 2, tw / 2]) T.push(box(2.4, 2.4, 1300, { p: [X + x, y - 6, 560] }));
    for (let z = -90; z < 1210; z += 26) { for (const q of [-tw / 2, tw / 2]) T.push(box(tw * 1.32, 1.3, 1.3, { p: [X, q - 6, z + 13], r: [0, 0.71, 0] }), box(1.3, tw * 1.32, 1.3, { p: [X + q, -6, z + 13], r: [0.71, 0, 0] }), box(tw, 1.4, 1.4, { p: [X, q - 6, z] })); }
    const arms = [260, 520, 800, 1080].map((z) => tint(box(40, 5, 9, { p: [X + 34, 4, z] }), "#d7dce0")), tower = (D.tower = new THREE.Mesh(join([tint(join(T), "#c8452f"), ...arms]), W.matte)); W.root.add(tower);
  },

  ship(W, D) {
    const H = [], white = "#b9c1cc", dark = "#232a36", blue = "#2f7bff", top = -0.16;
    H.push(tint(loft([at(-60, -11.16, 18, 9), at(-20, -14.16, 22, 14), at(880, -14.16, 22, 14), at(915, -16, 17, 11, 4), at(960, -20, 6, 5, 2), at(970, -20, 0.5, 0.5, 2)], { n: 60 }), (x, y) => (y < -18 ? dark : white)));
    for (const s of [1, -1]) {
      const R = 25, x = s * 76, side = (list, c) => H.push(tint(loft(list, { n: 48 }).translate(x, 0, 0), c));
      side([at(168, -R + top, 17, R - 8, 3), at(190, -R + top, 24, R, 4), at(700, -R + top, 24, R, 4), at(740, -R + top, 17, R - 7, 3), at(764, -R + top, 3, 4, 2)], (x, y) => (y < -30 ? dark : white));
      for (const z of [214, 450, 690]) side([at(z, -R + top, 24.3, R + 0.06, 4), at(z + 7, -R + top, 24.3, R + 0.06, 4)], blue);
      H.push(tint(wing([[s * 14, 210], [s * 14, 760], [s * 70, 640], [s * 70, 250]], 4, -17), dark), tint(wing([[s * 92, 330], [s * 92, 600], [s * 190, 380], [s * 190, 290]], 4, -25), white), tint(fin([[290, -28], [250, 26], [300, 26], [400, -28]], 3, s * 190), blue));
      H.push(tint(cyl(15, 21, 24, 32, { p: [x, -R, 158], r: [Math.PI / 2, 0, 0] }), "#4b535e"));
      const f = flame(["#3d7bff", "#cfe9ff"], 15, 120); f.position.set(x, -R, 146); W.root.add(f); D.fires.push(f);
      for (let z = 230; z < 700; z += 15) D.dot(x + s * 21, -3.2, z, "#7fd4ff", 2.4);
      D.blink(s * 190, 27, 275, s > 0 ? "#ff2a2a" : "#2aff6a", 10);
    }
    for (let z = 130; z < 870; z += 24) for (const s of [1, -1]) H.push(tint(box(0.5, 3, 8, { p: [s * 21.9, -12, z] }), "#8fd8ff"));
    for (const [x, z, k] of [[14, 250, 1], [-15, 590, 1], [14, 655, 0.7]]) H.push(tint(cyl(7 * k, 1, 3 * k, 24, { p: [x, 7 * k, z], r: [0.5, 0, 0.3] }), white), tint(cyl(0.6, 0.9, 7 * k, 8, { p: [x, 3 * k, z] }), "#8d959d"));
    W.add(join(H), W.shine, { cast: true, receive: true });
    // a ring to drive through, turning
    const ring = new THREE.Group(), body = [tint(new THREE.TorusGeometry(40, 4.6, 14, 72), white)]; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; body.push(tint(box(11, 7, 12, { p: [Math.cos(a) * 40, Math.sin(a) * 40, 0], r: [0, 0, a] }), i % 3 ? "#cfd6de" : blue)); }
    const shell = new THREE.Mesh(join(body), W.shine), lit = new THREE.Mesh(tint(new THREE.TorusGeometry(35.3, 0.5, 6, 72), "#7fe0ff"), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })); ring.add(shell, lit); ring.position.set(0, -4, 482); W.root.add(ring); D.turning.push((dt) => { ring.rotation.z += dt * 0.35; });
    tunnel(W, 108, [white, blue], "#bfe6ff");
  },
};

export class Deck {
  constructor(W) {
    const T = W.track, kind = (this.kind = W.theme.craft), w = T.wall;
    Object.assign(this, { W, turning: [], blinks: [], dots: [], fires: [], boosters: [], around: new THREE.Group(), puff: puffMap(), frames: FLIGHTS[kind], now: { top: new THREE.Color(), mid: new THREE.Color(), low: new THREE.Color() }, cut: -1 });
    this.around.rotation.order = "ZXY"; W.root.add(this.around);
    // what's under the road's edges
    W.add(strip(T, [[-w - 1, -4], [-w - 1, -0.05], [w + 1, -0.05], [w + 1, -4]]), new THREE.MeshStandardMaterial({ color: kind === "ship" ? "#4a5364" : "#a7b0b9", roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }), { cast: true, receive: true });
    BUILD[kind](W, this);
    if (this.dots.length) W.glows(this.dots, 2.4);
    this.globe = kind === "plane" ? makeGlobe(fields(), sea(), [1500, 700]) : kind === "rocket" ? makeGlobe(coast(), fromSpace(), [5200, 9000]) : makeGlobe(moonMap(), fromSpace(), [1900, 9000]);
    this.around.add(this.globe.node);
    if (kind === "rocket") this.ahead = makeBall(moonMap(1024, 512), null); else if (kind === "ship") this.ahead = makeBall(earthMap(), "#5fa8ff");
    if (this.ahead) W.root.add(this.ahead.node);
    // clouds to fly up through (or down), and the air going by
    const r = rng(5), sprite = (o) => new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puff, transparent: true, depthWrite: false, fog: false, ...o }));
    this.clouds = Array.from({ length: W.high ? 90 : 50 }, (_, i) => { const s = sprite({ color: i % 3 ? "#ffffff" : "#e6edf6" }), k = r.range(0.8, 1.7); s.scale.set(430 * k, 250 * k, 1); s.userData = { x: r.range(-1500, 1500), z: r() * 3000, h: r.range(-70, 70) }; this.around.add(s); return s; });
    this.smoke = kind === "rocket" ? Array.from({ length: W.high ? 56 : 30 }, (_, i) => { const s = sprite({ color: i % 4 ? "#f1ece4" : "#ffc48a" }); s.userData = { z: r() * 700, k: r.range(60, 130), y: r.range(-60, 30) }; s.userData.x = (i % 2 ? 1 : -1) * (26 + s.userData.k * 0.8 + r() ** 2 * 120); W.root.add(s); return s; }) : [];
    const n = (this.n = W.high ? 90 : 46); this.streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 1), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.5, depthWrite: false, fog: false }), n); this.streaks.frustumCulled = false; W.root.add(this.streaks);
    this.lines = Array.from({ length: n }, () => { const a = r.range(-0.35, Math.PI + 0.35), d = r.range(17, 74); return [Math.cos(a) * d, Math.max(3, Math.sin(a) * d * 0.8), r() * 260, r.range(0.7, 1.4)]; });
    this.hot = Array.from({ length: kind === "ship" ? 44 : 0 }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: i % 3 ? "#ff6a1c" : "#ffb45a", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.userData = { a: r.range(-0.5, Math.PI + 0.5), d: r.range(19, 46), z: r() * 230, k: r.range(14, 34) }; W.root.add(s); return s; });
    this.M = new THREE.Matrix4(); this.begin();
  }
  blink(x, y, z, color, size) { const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); b.position.set(x, y, z); b.scale.setScalar(size); this.W.root.add(b); this.blinks.push(b); }
  dot(x, y, z, color) { this.dots.push({ x, y, z, color }); }
  begin() { this.k = 0; this.gone = 0; this.far = 0; this.away = 0; }

  // k: how far along, 0 to 1. focus: where you are.
  update(t, dt, focus, k) {
    const W = this.W, F = this.frames, N = this.now, kind = this.kind;
    this.k = k = k < this.k - 0.2 ? k : Math.max(this.k, lerp(this.k, k, Math.min(1, dt * 6)));      // (going backward doesn't undo it)
    let i = 1; while (i < F.length - 1 && k > F[i].at) i++;
    const a = F[i - 1], b = F[i], q = clamp((k - a.at) / (b.at - a.at), 0, 1);
    for (const n in b) if (b[n].isColor) N[n].copy(a[n]).lerp(b[n], q); else N[n] = lerp(a[n], b[n], q);
    this.gone += N.v * dt; this.far += (60 + 260 * N.air) * dt;
    const A = this.around, sway = W.track.swayAt(W.track.locate(focus.x, focus.z, focus.s).s), D2 = Math.PI / 180;
    this.roll = lerp(this.roll || 0, sway * 7 + N.lean, Math.min(1, dt * 2.5) || 1);
    A.position.copy(focus); A.rotation.set((N.tip + Math.sin(t * 0.7) * 0.25) * D2, 0, (this.roll + Math.sin(t * 0.5) * 0.3) * D2);
    W.sky.quaternion.copy(A.quaternion);
    const S = W.sky.material.uniforms; S.top.value.copy(N.top); S.mid.value.copy(N.mid); S.low.value.copy(N.low); S.haze.value.copy(N.mid); S.stars.value = N.stars; S.clouds.value = N.clouds;
    if (W.fog) W.fog.color.copy(N.mid);
    const U = this.globe.u; U.alt.value = N.alt; U.bend.value = N.bend; U.mixed.value = N.mix; U.show.value = N.show; U.haze.value.copy(N.mid).lerp(N.low, 0.4); U.at.value.set(kind === "plane" ? focus.x : 0, this.gone + (kind === "plane" ? focus.z : 0)); this.globe.node.visible = N.show > 0.01;

    // clouds: a layer at 950, and for the rocket a second one higher up
    for (const c of this.clouds) { const o = c.userData, y = 950 + o.h - N.alt, z = mod(o.z - this.gone - focus.z + 1500, 3000) - 1500; c.visible = kind === "ship" ? k > 0.86 : Math.abs(y) < 2600 && (kind === "plane" || k < 0.5); if (!c.visible) continue; c.position.set(o.x, y, z); const up = N.tip * D2, near = Math.hypot(o.x, y * Math.cos(up) - z * Math.sin(up)); c.material.opacity = 0.9 * smooth(110, 330, near) * smooth(30, 170, Math.hypot(o.x, y, z)) * smooth(1500, 1000, Math.abs(z)) * smooth(2600, 1500, Math.abs(y)); }
    for (const s of this.smoke) { const o = s.userData, on = smooth(0.06, 0.1, k) * (1 - smooth(0.16, 0.25, k)); s.visible = on > 0.01; if (!s.visible) continue; const z = mod(o.z - this.far * 0.9 - focus.z, 700) - 260; s.position.set(o.x, o.y, focus.z + z); s.scale.setScalar(o.k * (1.5 - z / 900)); s.material.opacity = 0.8 * on * smooth(440, 250, z) * smooth(-260, -120, z); }
    const fast = N.air; this.streaks.visible = fast > 0.05; this.streaks.material.opacity = 0.42 * fast;
    if (this.streaks.visible) { for (let j = 0; j < this.n; j++) { const [x, y, z, v] = this.lines[j], len = (6 + 22 * fast) * v; this.M.makeScale(1, 1, len); this.M.setPosition(focus.x + x, focus.y + y, focus.z + mod(z - this.far * v * 1.6 - focus.z, 260) - 60); this.streaks.setMatrixAt(j, this.M); } this.streaks.instanceMatrix.needsUpdate = true; this.streaks.material.color.set(N.hot > 0.3 ? "#ffb070" : "#ffffff"); }
    for (const s of this.hot) { const o = s.userData; s.visible = N.hot > 0.02; if (!s.visible) continue; const z = mod(o.z - this.far * 1.1 - focus.z, 230) - 30; s.position.set(focus.x + Math.cos(o.a) * o.d, focus.y + 2 + Math.sin(o.a) * o.d * 0.7, focus.z + z); s.scale.set(o.k * 1.1, o.k, 1); s.material.opacity = 0.42 * N.hot * smooth(200, 120, z) * (0.7 + 0.3 * Math.sin(t * 23 + o.z)); }

    for (const f of this.turning) f(dt); for (const b2 of this.blinks) b2.visible = t % 1.1 < 0.09 || (t % 1.1 > 0.18 && t % 1.1 < 0.27);
    const T = thrust(kind, k); for (const f of this.fires) { f.visible = T > 0.2; f.scale.set(1, 1, T * (0.85 + Math.random() * 0.3)); }
    if (this.field) { this.field.visible = k < 0.5 && N.alt < 900; this.field.position.set(-focus.x, -N.alt, -mod(this.gone + focus.z, 1500)); }
    if (this.isle) { this.isle.visible = k > 0.5; this.isle.position.set(lerp(-500, 0, k), -N.alt, lerp(9000, 900, smooth(0.5, 1.02, k))); }
    if (this.tower) { const up = Math.max(0, N.alt - 60); this.tower.position.z = -up * 2.2; this.tower.visible = up < 900; }
    if (this.boosters.length) { this.away = k > 0.5 ? this.away + dt : 0; const u = this.away; for (const o of this.boosters) { o.b.visible = u < 9; o.b.position.set(o.s * (64 + 9 * u + 5 * u * u), -15 - 3 * u * u, -10 * u - 26 * u * u); o.b.rotation.set(0.02 * u * u, o.s * 0.045 * u * u, o.s * -0.1 * u); if (u > 0.3) o.f.visible = false; } }
    if (this.ahead) {
      const rocket = kind === "rocket", size = rocket ? lerp(60, 620, smooth(0.5, 1.05, k) ** 2) : lerp(190, 1500, smooth(0.1, 0.76, k) ** 2.2), y = rocket ? lerp(900, 330, smooth(0.55, 1, k)) : lerp(430, -700, smooth(0.25, 0.78, k));
      this.ahead.node.position.set(focus.x + (rocket ? -300 : 0), focus.y + y, focus.z + 1900); this.ahead.node.scale.setScalar(size); this.ahead.ball.rotation.y = 2.2 + t * 0.012;
      const on = rocket ? smooth(0.42, 0.58, k) : 1 - smooth(0.68, 0.78, k); this.ahead.node.visible = on > 0.01; this.ahead.mat.opacity = on; if (this.ahead.node.children[1]) this.ahead.node.children[1].material.opacity = 0.5 * on;
    }
  }
  dispose() { this.puff.dispose(); for (const n of ["a", "b"]) this.globe.u[n].value.dispose(); }
}
