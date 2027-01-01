// What carries the cars on a trip: a cargo plane, a huge rocket and a spaceship, and the parachutes they come down with.
// Each stands with its way in at z = -6 (the ramp starts at -18) and its nose toward +z, the way the cars drive in.
import * as THREE from "three";
import { RIDES } from "../engine/data.js";
import { words } from "./props.js";
import { ball, box, cyl, glow, join, softBox, texture, tint } from "./build.js";

// A body from cross sections: [z, middle height, half width, half height, how square (2 is round)].
export function loft(sections, { n = 28, caps = [true, true] } = {}) {
  const P = [], idx = [], ring = ([z, cy, w, h, e = 2]) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); P.push(Math.sign(c) * Math.abs(c) ** (2 / e) * w, cy + Math.sign(s) * Math.abs(s) ** (2 / e) * h, z); } };
  sections.forEach(ring);
  for (let j = 1; j < sections.length; j++) for (let i = 0; i < n; i++) { const a = (j - 1) * n + i, b = (j - 1) * n + ((i + 1) % n), c = a + n, d = b + n; idx.push(a, b, c, b, d, c); }
  [0, sections.length - 1].forEach((j, k) => { if (!caps[k]) return; const m = P.length / 3; P.push(0, sections[j][1], sections[j][0]); for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); k ? idx.push(a, b, m) : idx.push(b, a, m); } });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// A flat wing or fin from its corners [x, z] (or [z, y] standing up), t thick.
function blade(pts, t, turn) { const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }); return turn(g); }
const wing = (pts, t, y) => blade(pts, t, (g) => g.rotateX(Math.PI / 2).translate(0, y + t, 0));
const fin = (pts, t, x) => blade(pts, t, (g) => g.rotateY(-Math.PI / 2).translate(x + t / 2, 0, 0));

export function airliner(body = "#f4f6f8", tail = "#1d6fd1") {
  const list = [tint(loft([[-19, 5.2, 0.4, 0.5], [-14, 4.6, 1.3, 1.4], [-7, 4.1, 2, 2.1], [14, 4, 2, 2.1], [18, 3.8, 1.5, 1.6], [20.5, 3.5, 0.3, 0.4]], { n: 18 }), (x, y, z) => (y < 3 ? "#aeb7c1" : Math.abs(y - 4.7) < 0.35 && z < 15 && z > -13 && Math.abs(x) > 1 ? "#2a3442" : z > 17.5 && y > 4.2 ? "#2a3442" : body))];
  for (const s of [1, -1]) {
    list.push(tint(wing([[s * 1.5, 5], [s * 18, -6], [s * 18, -8], [s * 1.5, -3]], 0.35, 3.2), "#cfd6dd"), tint(wing([[s * 0.6, -14], [s * 7, -18], [s * 7, -19.4], [s * 0.6, -18]], 0.2, 5.3), "#cfd6dd"));
    list.push(tint(cyl(0.95, 0.75, 3.6, 14, { p: [s * 6.5, 2.2, 2.4], r: [Math.PI / 2, 0, 0] }), tail), tint(cyl(0.7, 0.7, 0.1, 14, { p: [s * 6.5, 2.2, 4.25], r: [Math.PI / 2, 0, 0] }), "#15181d"), tint(cyl(0.5, 0.5, 0.7, 10, { p: [s * 2, 0.5, -1], r: [0, 0, Math.PI / 2] }), "#17191d"), tint(box(0.2, 1.8, 0.2, { p: [s * 2, 1.4, -1] }), "#8d959d"));
  }
  list.push(tint(fin([[-13, 5.6], [-17, 12], [-19.6, 12], [-18.6, 5.4]], 0.35, 0), tail), tint(cyl(0.4, 0.4, 0.6, 10, { p: [0, 0.4, 14], r: [0, 0, Math.PI / 2] }), "#17191d"), tint(box(0.2, 1.8, 0.2, { p: [0, 1.3, 14] }), "#8d959d"));
  return join(list);
}

const paint = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12, side: THREE.DoubleSide });

export function makeCraft(kind) {
  const node = new THREE.Group(), deck = RIDES[kind].deck, list = [], solid = (g, c) => list.push(tint(g, c)), flames = [];
  const wheels = [], fans = [], blinks = [];
  const boosts = [];       // the rocket's boosters, which come off on the way up
  const flame = (x, y, z, r, len, back, on = node) => {
    const f = new THREE.Group();
    for (const [color, k] of [["#ff7a1c", 1], ["#ffe9a8", 0.55]]) { const g = new THREE.ConeGeometry(r * k, len * k, 18, 1, true).rotateX(Math.PI).translate(0, (-len * k) / 2, 0); f.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: kind === "ship" ? (k === 1 ? "#3d7bff" : "#cfe9ff") : color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))); }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: kind === "ship" ? "#5b93ff" : "#ff9a3c", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 })); halo.scale.setScalar(r * 6); f.add(halo);
    f.position.set(x, y, z); if (back) f.rotation.x = Math.PI / 2;
    f.visible = false; on.add(f); flames.push(f);
  };
  const sign = (text, w, h, back, ink, place, geo) => { const m = new THREE.Mesh(geo || new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture(1024, Math.round((1024 * h) / w), (g, W, H) => { g.fillStyle = back; g.fillRect(0, 0, W, H); words(g, text, W / 2, H / 2, W * 0.92, H * 0.86, ink); }), roughness: 0.5 })); place(m); node.add(m); };
  // the floor inside, and lamps
  const lamps = [];
  const inside = (len, top) => { solid(box(10.6, 0.35, len, { p: [0, deck - 0.18, -6 + len / 2] }), "#59616b"); for (const s of [1, -1]) lamps.push(tint(box(0.25, 0.12, len - 3, { p: [s * 2.6, top, -5 + len / 2] }), "#fff4d8")); for (let z = 0; z < len - 6; z += 5) for (const s of [1, -1]) solid(box(0.12, 0.02, 2.4, { p: [s * 3.9, deck + 0.02, z - 2] }), "#ffd02e"); };

  if (kind === "plane") {
    const skin = (x, y, z) => (y < 4.2 ? "#8e9aa6" : Math.abs(y - 5) < 0.75 ? "#12a7a0" : z > 33 && y > 7.4 ? "#1d2733" : "#f1f4f6");
    solid(loft([[-6, 6.4, 5.9, 5.3, 3.4], [22, 6.4, 5.9, 5.3, 3.4], [30, 6.2, 5.3, 4.8, 2.8], [36, 5.8, 3.6, 3.4, 2.3], [39.5, 5.2, 0.8, 0.9]], { n: 48, caps: [false, true] }), skin);
    solid(loft([[-5.8, 9.4, 5.5, 2.3, 2.8], [-18, 10.1, 3.9, 1.8], [-34, 11, 0.9, 0.7]], { n: 24 }), (x, y) => (y < 8.6 ? "#8e9aa6" : "#f1f4f6"));
    for (const s of [1, -1]) {
      solid(wing([[s * 2, 17], [s * 33, 5], [s * 33, 1.5], [s * 2, 6]], 0.8, 11), "#dfe4e8"); solid(wing([[s * 0.4, -25], [s * 11, -31], [s * 11, -34], [s * 0.4, -32]], 0.4, 21.4), "#dfe4e8");
      for (const x of [12, 22]) { solid(cyl(1.75, 1.4, 6.5, 20, { p: [s * x, 9.4, 13.5 - x * 0.35], r: [Math.PI / 2, 0, 0] }), "#12a7a0"); { const f = new THREE.Mesh(new THREE.CircleGeometry(1.45, 28), new THREE.MeshStandardMaterial({ map: fanFace(), roughness: 0.6 })); f.position.set(s * x, 9.4, 16.86 - x * 0.35); node.add(f); fans.push(f); } solid(box(0.5, 1.6, 3, { p: [s * x, 10.8, 12 - x * 0.35] }), "#dfe4e8"); }
      solid(softBox(1.8, 2.2, 13, 0.5, { p: [s * 6.1, 2.1, 8] }), "#8e9aa6");
      for (const z of [3, 6, 10, 13]) wheels.push(tint(cyl(0.75, 0.75, 0.7, 14, { p: [s * 6.2, 0.75, z], r: [0, 0, Math.PI / 2] }), "#17191d"), tint(box(0.3, 1.1, 0.3, { p: [s * 6.2, 1.5, z] }), "#aeb7c1"));
      for (const [x, y, z, color, at] of [[s * 32.6, 11.6, 3.2, s > 0 ? "#ff2a2a" : "#2aff6a", -1], [s * 32.6, 11.6, 1.2, "#ffffff", 0]]) { const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); b.position.set(x, y, z); b.scale.setScalar(at < 0 ? 2 : 5); node.add(b); if (at >= 0) blinks.push(b); }
      sign("HYPER CARGO", 20, 2.6, "#f1f4f6", "#1d2733", (m) => { m.position.set(s * 5.96, 7.6, 10); m.rotation.y = (s * Math.PI) / 2; });
    }
    wheels.push(tint(cyl(0.6, 0.6, 0.6, 12, { p: [0, 0.6, 31], r: [0, 0, Math.PI / 2] }), "#17191d"), tint(box(0.25, 1.8, 0.25, { p: [0, 1.5, 31] }), "#aeb7c1"));
    solid(fin([[-17, 11], [-27, 21.8], [-33.5, 21.8], [-31.5, 11]], 0.7, 0), "#12a7a0");
    inside(34, 10.6);
  } else if (kind === "rocket") {
    const R = 13, C = 7, gap = 0.43, upright = (g) => g.translate(0, 0, C);
    const lower = new THREE.CylinderGeometry(R, R, 9.5, 48, 1, true, Math.PI + gap, Math.PI * 2 - gap * 2); solid(upright(lower.translate(0, 7, 0)), "#e8ebee");
    const band = (y) => (y > 58 && y < 63 ? "#1b1f26" : y > 88 && y < 90 ? "#1b1f26" : y > 63 ? "#f5f6f7" : y > 12.5 ? "#e07a2b" : "#e8ebee");
    const at = [[11.7, R], [12.5, R], [12.6, R], [57.9, R], [58, R], [63, 10.5], [63.1, 10.5], [88, 10.5], [88.1, 10.5], [90, 10.1], [91, 10], [101, 8], [110, 4.6], [116, 1], [122, 0.12]];
    for (let i = 1; i < at.length; i++) { const [y0, r0] = at[i - 1], [y1, r1] = at[i]; solid(upright(new THREE.CylinderGeometry(r1, r0, y1 - y0, 48, 1, true).translate(0, (y0 + y1) / 2, 0)), band((y0 + y1) / 2)); }
    solid(upright(new THREE.CylinderGeometry(R - 0.1, R - 0.1, 0.3, 40).translate(0, 11.7, 0)), "#3a414b");
    solid(box(0.8, 9.6, 0.8, { p: [-5.5, 7, -5] }), "#ffcf24"); solid(box(0.8, 9.6, 0.8, { p: [5.5, 7, -5] }), "#ffcf24"); solid(box(11.8, 0.9, 0.9, { p: [0, 11.6, -5.1] }), "#ffcf24");
    for (const s of [1, -1]) {
      const b = new THREE.Group(), parts = [];
      for (const [y0, y1, r0, r1, c] of [[3, 56, 4.4, 4.4, "#f5f6f7"], [56, 64, 4.4, 0.4, "#f5f6f7"], [2, 3, 4.8, 4.8, "#1b1f26"], [30, 31.4, 4.45, 4.45, "#1b1f26"], [0.4, 3, 3.8, 2.4, "#4b535e"]]) parts.push(tint(new THREE.CylinderGeometry(r1, r0, y1 - y0, 26).translate(0, (y0 + y1) / 2, 0), c));
      b.position.set(s * 17.7, 0, C); b.add(new THREE.Mesh(join(parts), paint())); b.children[0].castShadow = true; node.add(b); boosts.push({ b, s });
      flame(0, 0.5, 0, 3.6, 30, false, b);
      const curve = new THREE.CylinderGeometry(R + 0.06, R + 0.06, 9, 24, 1, true, -0.62, 1.24);
      sign("HYPER SPACE", 16, 9, "#e07a2b", "#ffffff", (m) => { m.position.set(0, 34, C); m.rotation.y = s > 0 ? Math.PI : (3 * Math.PI) / 2; }, curve);
    }
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, x = Math.sin(a) * 7.4 * (i ? 1 : 1), z = C + Math.cos(a) * 7.4; solid(new THREE.CylinderGeometry(1.4, 2.5, 2.8, 20, 1, true).translate(x, 1.4, z), "#4b535e"); flame(x, 0.3, z, 3, 26); }
    inside(22, 11.3);
  } else {
    const skin = (x, y, z) => (y < 4.6 ? "#20252e" : z > 25 && y > 6.4 && z < 31 ? "#16202e" : Math.abs(x) > 5 && Math.abs(y - 6) < 0.35 ? "#2f7bff" : "#eef1f4");
    solid(loft([[-6, 6, 5.8, 5, 3.4], [16, 6, 5.8, 5, 3.4], [24, 5.7, 4.9, 4.3, 2.7], [31, 5, 2.8, 2.5], [35, 4.3, 0.5, 0.5]], { n: 48, caps: [false, true] }), skin);
    for (const s of [1, -1]) {
      solid(wing([[s * 5, 18], [s * 17, -4], [s * 17, -9], [s * 5, -7]], 0.7, 3.2), "#d5dbe1"); solid(fin([[2, 9], [-8, 17], [-12, 17], [-8, 9]], 0.5, s * 5), "#2f7bff");
      solid(cyl(1.7, 2.1, 9, 20, { p: [s * 9, 5.4, -1], r: [Math.PI / 2, 0, 0] }), "#aab3bd"); solid(cyl(1.5, 2.2, 2, 20, { p: [s * 9, 5.4, -6.4], r: [-Math.PI / 2, 0, 0] }), "#3b424c"); flame(s * 9, 5.4, -7.2, 1.7, 13, true);
      sign("HYPER SPACE", 14, 1.8, "#eef1f4", "#20252e", (m) => { m.position.set(s * 5.86, 7.7, 7); m.rotation.y = (s * Math.PI) / 2; });
      for (const z of [-3, 18]) { solid(cyl(0.22, 0.28, 3.4, 8, { p: [s * 6.8, 1.6, z], r: [0, 0, s * 0.35] }), "#8d959d"); solid(cyl(0.9, 1.1, 0.25, 14, { p: [s * 7.4, 0.12, z] }), "#8d959d"); }
    }
    inside(27, 10.2);
  }
  const hull = new THREE.Mesh(join(list), paint()); hull.castShadow = hull.receiveShadow = true;
  node.add(hull, new THREE.Mesh(join(lamps), new THREE.MeshBasicMaterial({ vertexColors: true })));
  const gear = wheels.length ? new THREE.Mesh(join(wheels), paint()) : null;
  if (gear) { gear.castShadow = true; node.add(gear); }
  // the ramp cars drive in on, which folds up
  const door = new THREE.Group(), len = Math.hypot(12, deck), slope = Math.atan2(deck, 12), plate = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.24, len).translate(0, -0.12, -len / 2), new THREE.MeshStandardMaterial({ map: turned(rampPaint("#4c5560", "#ffd02e")), roughness: 0.7 }));
  door.position.set(0, deck + 0.02, -6); door.add(plate); door.rotation.x = -slope; plate.castShadow = plate.receiveShadow = true;
  node.add(door);
  return {
    node, kind, deck,
    // wheels: 0 down, 1 folded away
    gear: (k) => { if (gear) { gear.position.y = 2.6 * k; gear.scale.y = 1 - 0.6 * k; gear.visible = k < 0.99; } },
    // engines turning at `v` (0 to 1), and the lights at the wingtips
    run: (v, time, dt) => { for (const f of fans) f.rotation.z -= v * dt * 34; for (const b of blinks) b.visible = time % 1.1 < 0.07 || (time % 1.1 > 0.16 && time % 1.1 < 0.22); },
    // seconds since the boosters let go (below 0: still on)
    split: (t) => { for (const { b, s } of boosts) { const k = Math.max(0, t); b.position.set(s * (17.7 + 11 * k), -14 * k * k, 7); b.rotation.z = -s * 0.42 * k * k; b.children[1].visible &&= t < 0; } },
    door: (k) => { door.rotation.x = -slope + k * (Math.PI / 2 + slope - 0.02); },      // 0: down, 1: shut
    fire: (k) => { for (const f of flames) { f.visible = k > 0.02; f.scale.set(1, k * (0.85 + Math.random() * 0.3), 1); } },
  };
}

let fan = null;
// The front of a jet engine: blades around a spinner with its swirl.
function fanFace() {
  return (fan ||= texture(256, 256, (g, W) => {
    const c = W / 2; g.fillStyle = "#0c0f13"; g.fillRect(0, 0, W, W); g.translate(c, c);
    for (let i = 0; i < 22; i++) { g.rotate((Math.PI * 2) / 22); g.fillStyle = i % 2 ? "#59636e" : "#47505a"; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(c * 0.5, -c * 0.06, c * 0.97, -c * 0.2); g.lineTo(c * 0.97, c * 0.02); g.quadraticCurveTo(c * 0.5, c * 0.07, 0, 0); g.fill(); }
    g.fillStyle = "#20262d"; g.beginPath(); g.arc(0, 0, c * 0.3, 0, 7); g.fill(); g.strokeStyle = "#f4f6f8"; g.lineWidth = 9; g.beginPath(); for (let i = 0; i < 40; i++) { const a = i * 0.16, q = i * 0.9; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.stroke();
  }));
}

// The other way up, for the top of a box.
function turned(t) { t.center.set(0.5, 0.5); t.rotation = Math.PI; return t; }

// Arrows pointing up a ramp.
export function rampPaint(back, ink) {
  return texture(256, 512, (g, W, H) => {
    g.fillStyle = back; g.fillRect(0, 0, W, H);
    g.strokeStyle = ink; g.lineWidth = 34; g.lineJoin = "miter"; for (let i = 0; i < 3; i++) { const y = 60 + i * 155; g.beginPath(); g.moveTo(46, y + 74); g.lineTo(128, y); g.lineTo(210, y + 74); g.stroke(); }
    g.fillStyle = ink; g.fillRect(0, 0, 12, H); g.fillRect(W - 12, 0, 12, H);
    g.fillStyle = "rgba(0,0,0,.12)"; for (let i = 0; i < 900; i++) g.fillRect(Math.random() * W, Math.random() * H, 3, 2);
  });
}

// What holds a car up on its way down: a parachute, or thrusters where there's no air.
export function makeFall(space, color) {
  const node = new THREE.Group(); node.visible = false;
  if (space) {
    for (const x of [-0.8, 0.8]) for (const z of [-1.3, 1.3]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.22, 2.2, 10, 1, true).rotateX(Math.PI).translate(x, -0.9, z), new THREE.MeshBasicMaterial({ color: "#7db4ff", transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); node.add(f); }
    return { node, set: (k) => { node.visible = k > 0; node.scale.set(1, k * (0.8 + Math.random() * 0.4), 1); } };
  }
  const top = new THREE.SphereGeometry(3.6, 20, 8, 0, Math.PI * 2, 0, 1.25).scale(1, 0.75, 1).translate(0, 4.6, 0), c = new THREE.Color(color);
  const canopy = new THREE.Mesh(tint(top, (x, y, z) => (Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 10 + 0.01) % 2 ? "#ffffff" : c)), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }));
  const P = []; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; P.push(Math.cos(a) * 3.4, 5.45, Math.sin(a) * 3.4, Math.sign(Math.cos(a)) * 0.6, 1.1, Math.sign(Math.sin(a) + 0.01) * 1.1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  node.add(canopy, new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: "#e8e8e8" })));
  canopy.castShadow = true;
  return { node, set: (k) => { node.visible = k > 0; node.scale.set(0.2 + k * 0.8, 0.4 + k * 0.6, 0.2 + k * 0.8); } };
}
