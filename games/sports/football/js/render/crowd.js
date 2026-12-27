// Stadium crowd: thousands of low-poly 3D fans sitting in real seats on stepped
// stands, drawn with one instanced mesh per block of seats. Each fan has their own
// clothes, skin, hair and hat; the vertex shader makes them fidget, stand up, throw
// their arms up and jump when the crowd gets loud, so nothing is updated per fan
// per frame. Blocks far from the camera use a simpler body.
import * as THREE from "three";

const SKIN = ["#f1c9a5", "#e0ac83", "#c68e63", "#a46b45", "#7a4b2e", "#5a3a26"];
const HAIR = ["#1d1a17", "#3b2a1e", "#6b4a2b", "#b08850", "#d9c08a", "#8a8a8a", "#111"];
const PANTS = ["#26344f", "#1d2026", "#5b5e66", "#8a7a5c"];

const ROW = 1.35;      // yards from one row to the next, measured up the slope
const SPACING = 0.9;   // yards between seats
const NEAR = 22;       // blocks whose edge is closer than this (yards) get the detailed fans
const AISLE = 26;      // yards between aisles
const AISLE_W = 1.3;

// Which part of the fan a vertex belongs to (picks its color in the shader).
const P = { SHIRT: 0, SKIN: 1, HAIR: 2, PANTS: 3, SEAT: 4, TRIM: 5, FACE: 6 };

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return `#${c.getHexString()}`;
}

// How many rows of seats fit up a stand of this depth.
export const standRows = (depth) => Math.max(1, Math.floor(depth / ROW));

// One seated fan, facing +z, with the floor of their row at y = 0. Sizes in yards.
// Every vertex carries aPart = (part, limb): limb 0 moves with the body, 1 is
// planted (feet, knees, seat), 2 and 3 are the left and right arm, 4 is the head,
// 5 is the front of a hat, which only shows on fans wearing one.
const SHOULDER = [0.27, 1.13];
function fanGeometry(detailed) {
  const pos = [], nor = [], part = [];
  // paint(x, y, z) of a triangle's center can pick its part, limb is fixed or per vertex
  const add = (geo, paint, limb = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i += 3) {
      const c = [0, 1, 2].map((k) => (p.array[i * 3 + k] + p.array[i * 3 + 3 + k] + p.array[i * 3 + 6 + k]) / 3);
      const id = typeof paint === "function" ? paint(...c) : paint;
      for (let j = i; j < i + 3; j++) {
        pos.push(p.getX(j), p.getY(j), p.getZ(j));
        nor.push(n.getX(j), n.getY(j), n.getZ(j));
        part.push(id, typeof limb === "function" ? limb(p.getX(j), p.getY(j), p.getZ(j)) : limb);
      }
    }
    geo.dispose();
    if (g !== geo) g.dispose();
  };
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const sides = detailed ? 8 : 5;
  // torso, wider at the shoulders and flatter front to back
  add(new THREE.CylinderGeometry(0.27, 0.22, 0.62, sides, 1, true).scale(1, 1, 0.66).translate(0, 0.86, -0.12), P.SHIRT);
  add(new THREE.ConeGeometry(0.27, 0.12, sides, 1, true).scale(1, 1, 0.66).translate(0, 1.23, -0.12), P.SHIRT);
  if (detailed) {
    add(new THREE.CylinderGeometry(0.07, 0.08, 0.14, 6, 1, true).translate(0, 1.27, -0.11), P.SKIN);
    add(box(0.2, 0.17, 0.02, 0, 0.98, 0.065), P.TRIM); // number or logo on the chest
  }
  // head: the top and back of it are hair (or a hat)
  const hair = (x, y, z) => (y > 1.52 || (z < -0.13 && y > 1.36) ? P.HAIR : P.SKIN);
  const head = detailed ? new THREE.SphereGeometry(0.17, 10, 8) : new THREE.IcosahedronGeometry(0.18, 0);
  add(head.scale(0.92, 1.12, 1).translate(0, 1.46, -0.09), detailed ? hair : (x, y, z) => (y > 1.5 || z < -0.13 ? P.HAIR : P.SKIN), 4);
  if (detailed) {
    add(box(0.035, 0.03, 0.02, -0.06, 1.48, 0.07), P.FACE, 4);
    add(box(0.035, 0.03, 0.02, 0.06, 1.48, 0.07), P.FACE, 4);
    add(box(0.09, 0.02, 0.02, 0, 1.38, 0.065), P.FACE, 4);
    add(box(0.26, 0.03, 0.17, 0, 1.55, 0.13), P.HAIR, 5); // cap brim
  }
  // arms hang from the shoulder; the shader swings them
  const [ax, ay] = SHOULDER;
  for (const s of [-1, 1]) {
    const limb = s < 0 ? 2 : 3;
    add(new THREE.CylinderGeometry(0.075, 0.06, 0.34, detailed ? 6 : 3, 1, !detailed).translate(s * ax, ay - 0.15, -0.12), P.SHIRT, limb);
    add(new THREE.CylinderGeometry(0.055, 0.05, 0.3, detailed ? 6 : 3, 1, !detailed).translate(s * ax, ay - 0.45, -0.12), P.SKIN, limb);
  }
  // thighs run from the hips (which rise when the fan stands) to the planted knees
  const thigh = (x, y, z) => (z > 0.2 ? 1 : 0);
  if (detailed) {
    for (const s of [-1, 1]) {
      add(box(0.17, 0.17, 0.52, s * 0.12, 0.55, 0.14), P.PANTS, thigh);
      add(box(0.14, 0.52, 0.15, s * 0.12, 0.27, 0.34), P.PANTS, 1);
      add(box(0.14, 0.08, 0.26, s * 0.12, 0.04, 0.4), P.TRIM, 1);
    }
    add(box(0.56, 0.06, 0.44, 0, 0.43, -0.12), P.SEAT, 1);
    add(box(0.56, 0.5, 0.05, 0, 0.72, -0.38), P.SEAT, 1);
  } else {
    add(box(0.42, 0.17, 0.52, 0, 0.55, 0.14), P.PANTS, thigh);
    add(new THREE.PlaneGeometry(0.42, 0.52).translate(0, 0.27, 0.38), P.PANTS, 1);
    add(new THREE.PlaneGeometry(0.56, 0.5).translate(0, 0.72, -0.38), P.SEAT, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 2));
  return g;
}

const VERT_COMMON = `
attribute vec2 aPart;
attribute vec4 aFan;    // personality 0-1, wears a hat, here (0 = empty seat), height
attribute vec3 aShirt;
attribute vec3 aSkin;
attribute vec3 aHair;
attribute vec3 aPants;
uniform float uTime;
uniform float uExcite;
uniform vec3 uSeat;
uniform vec3 uTrim;
varying vec3 vFan;
mat2 fanRot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }`;

// Runs before the normal is transformed; the pose is reused for the position below.
const VERT_POSE = `
float fanP = aFan.x, fanPh = aFan.x * 6.2831 * 7.0;
float fanLimb = aPart.y;
float fanUp = smoothstep(fanP * 0.8 - 0.04, fanP * 0.8 + 0.14, uExcite - 0.08);   // arms up
float fanStand = max(smoothstep(fanP * 0.7 - 0.04, fanP * 0.7 + 0.12, uExcite - 0.02), step(0.95, fanP));
float fanSide = fanLimb == 2.0 ? -1.0 : 1.0;
bool fanArm = fanLimb == 2.0 || fanLimb == 3.0;
bool fanHead = fanLimb == 4.0 || fanLimb == 5.0;
// arms rest in the lap, or wave overhead
float fanSwing = mix(-0.75 - 0.12 * sin(uTime * 0.9 + fanPh), -2.75 + 0.35 * sin(uTime * (6.0 + fanP * 3.0) + fanPh + fanSide), fanUp);
float fanSpread = fanSide * mix(-0.12, 0.3, fanUp);
float fanLook = 0.55 * sin(uTime * (0.25 + fanP * 0.3) + fanPh);
if (fanArm) {
  objectNormal.yz = fanRot(fanSwing) * objectNormal.yz;
  objectNormal.xy = fanRot(fanSpread * -1.0) * objectNormal.xy;
} else if (fanHead) {
  objectNormal.xz = fanRot(fanLook) * objectNormal.xz;
}`;

const VERT_MOVE = `
if (fanArm) {
  vec3 pivot = vec3(fanSide * ${SHOULDER[0].toFixed(3)}, ${SHOULDER[1].toFixed(3)}, -0.12);
  transformed -= pivot;
  transformed.yz = fanRot(fanSwing) * transformed.yz;
  transformed.xy = fanRot(fanSpread * -1.0) * transformed.xy;
  transformed += pivot;
} else if (fanHead) {
  transformed.z += 0.09;
  transformed.xz = fanRot(fanLook) * transformed.xz;
  transformed.z -= 0.09;
}
if (fanLimb != 1.0) {
  // standing up lifts the hips and brings them over the knees
  transformed.y += fanStand * 0.42;
  transformed.z += fanStand * 0.3;
  transformed.x += sin(uTime * (0.6 + fanP) + fanPh) * 0.03 * (transformed.y - 0.4);
}
if (aPart.x != 4.0) {
  transformed *= aFan.w;
  transformed.y += max(0.0, sin(uTime * (7.0 + fanP * 3.0) + fanPh)) * 0.2 * fanUp;
  if (aFan.z < 0.5 || (fanLimb == 5.0 && aFan.y < 0.5)) transformed = vec3(0.0, 0.3, 0.0);
}
int fanPart = int(aPart.x + 0.5);
vFan = fanPart == 0 ? aShirt : fanPart == 1 ? aSkin : fanPart == 2 ? aHair : fanPart == 3 ? aPants
  : fanPart == 4 ? uSeat : fanPart == 5 ? uTrim : aSkin * 0.25;
// less light reaches down between the rows
vFan *= mix(0.4, 1.3, smoothstep(0.1, 1.25, transformed.y));`;

// The concrete steps the seats stand on, for a stand from its front edge (p0-p1)
// to its top edge (p3-p2). Returns a geometry of treads and risers.
export function makeStepsGeometry(p0, p1, p2, p3) {
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const rows = standRows(Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]));
  const pos = [], idx = [];
  const quad = (a, b, c, d) => { const k = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  for (let i = 0; i < rows; i++) {
    const L0 = lerp3(p0, p3, i / rows), R0 = lerp3(p1, p2, i / rows), L1 = lerp3(p0, p3, (i + 1) / rows), R1 = lerp3(p1, p2, (i + 1) / rows);
    const Lt = [L1[0], L0[1], L1[2]], Rt = [R1[0], R0[1], R1[2]];
    quad(L0, R0, Rt, Lt);
    quad(Lt, Rt, R1, L1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// sections: [{ p0, p1, p2, p3 }] with p0-p1 the front (low) edge and p3-p2 the top edge.
// density: the share of seats with someone in them (0 = no fans)
// light: for phones and Medium quality; always the simple fans, and no empty seats
// near: with light, how close a block gets the detailed fans while update() is told the camera is close (hockey's replays)
export function buildCrowd(root, { home, away, night, sections, density = 1, light = false, near = 0 }) {
  if (density <= 0) return null;
  // a dark team color (black, navy) gets lifted a little so the stands don't turn into a dark smear
  const lift = (c) => (new THREE.Color(c).getHSL({}).l < 0.2 ? shade(c, 0.14) : c);
  const rgb = (c) => new THREE.Color(c).toArray();
  // mostly home colors, some visitors and neutral clothes
  const shirts = [lift(home.primary), home.secondary, lift(home.primary), home.secondary, lift(home.primary), lift(away.primary), "#f2f2f2", "#c9ccd2", "#b8463a", "#3d5a80"]
    .flatMap((c) => [rgb(c), rgb(shade(c, -0.05))]);
  const skins = SKIN.map(rgb), hairs = HAIR.map(rgb), pants = PANTS.map(rgb), hats = [rgb(lift(home.primary)), rgb(home.secondary)];
  const r = rng(12345);
  const any = (list) => list[Math.floor(r() * list.length)];
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const uniforms = {
    uTime: { value: 0 }, uExcite: { value: 0 },
    uSeat: { value: new THREE.Color(shade(home.primary, -0.08)) }, uTrim: { value: new THREE.Color("#e9e9ec") },
  };
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: night ? 0x141414 : 0x000000 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_COMMON}`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${VERT_POSE}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_MOVE}`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFan;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vFan;");
  };
  const shapes = [fanGeometry(true), fanGeometry(false)];
  const blocks = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let count = 0;
  for (const s of sections) {
    const fx = (s.p0[0] + s.p1[0]) / 2 - (s.p3[0] + s.p2[0]) / 2, fz = (s.p0[2] + s.p1[2]) / 2 - (s.p3[2] + s.p2[2]) / 2;
    q.setFromAxisAngle(up, Math.atan2(fx, fz));
    const depth = Math.hypot(s.p3[0] - s.p0[0], s.p3[1] - s.p0[1], s.p3[2] - s.p0[2]);
    const rows = standRows(depth);
    const wide = (Math.hypot(s.p1[0] - s.p0[0], s.p1[2] - s.p0[2]) + Math.hypot(s.p2[0] - s.p3[0], s.p2[2] - s.p3[2])) / 2;
    // aisles split a stand into blocks; each block is its own mesh so the ones off screen are skipped
    const cols = Math.max(1, Math.round(wide / AISLE));
    for (let ci = 0; ci < cols; ci++) {
      const mats = [], fan = [], shirt = [], skin = [], hair = [], leg = [];
      for (let ri = 0; ri < rows; ri++) {
        // front edge of this step, a little back so there's leg room
        const v = (ri + 0.62) / rows, y = s.p0[1] + (s.p3[1] - s.p0[1]) * (ri / rows);
        const L0 = lerp3(s.p0, s.p3, v), R0 = lerp3(s.p1, s.p2, v);
        const L = lerp3(L0, R0, ci / cols), R = lerp3(L0, R0, (ci + 1) / cols);
        const len = Math.hypot(R[0] - L[0], R[2] - L[2]) - AISLE_W;
        const n = Math.floor(len / SPACING);
        for (let i = 0; i < n; i++) {
          const here = r() < 0.94 * density;
          if (light && !here) continue;
          const u = (AISLE_W / 2 + ((i + 0.5) / n) * len) / (len + AISLE_W);
          const p = lerp3(L, R, u);
          pos.set(p[0], y, p[2]);
          mats.push(m4.compose(pos, q, one).clone());
          const hat = r() < 0.35;
          fan.push(r(), hat ? 1 : 0, here ? 1 : 0, 0.98 + r() * 0.2);
          shirt.push(...any(shirts)); skin.push(...any(skins)); hair.push(...(hat ? any(hats) : any(hairs))); leg.push(...any(pants));
        }
      }
      if (!mats.length) continue;
      const attrs = { aFan: [fan, 4], aShirt: [shirt, 3], aSkin: [skin, 3], aHair: [hair, 3], aPants: [leg, 3] };
      for (const k in attrs) attrs[k] = new THREE.InstancedBufferAttribute(new Float32Array(attrs[k][0]), attrs[k][1]);
      const lods = shapes.map((shape) => {
        const g = new THREE.BufferGeometry();
        for (const k in shape.attributes) g.setAttribute(k, shape.attributes[k]);
        for (const k in attrs) g.setAttribute(k, attrs[k]);
        return g;
      });
      const mesh = new THREE.InstancedMesh(lods[1], mat, mats.length);
      mats.forEach((m, i) => mesh.setMatrixAt(i, m));
      const sphere = new THREE.Sphere().setFromPoints(mats.map((m) => new THREE.Vector3().setFromMatrixPosition(m)));
      sphere.radius += 2.5; // arms and jumps
      mesh.boundingSphere = sphere;
      root.add(mesh);
      blocks.push({ mesh, lods, sphere });
      count += mats.length;
    }
  }
  return {
    blocks,
    count,
    update(time, excite, camera, close = false) {
      uniforms.uTime.value = time;
      uniforms.uExcite.value = excite;
      for (const b of blocks) b.mesh.geometry = b.lods[(!light || close) && b.sphere.distanceToPoint(camera.position) < (light ? near : NEAR) ? 0 : 1];
    },
    dispose() {
      for (const b of blocks) { b.lods.forEach((g) => g.dispose()); b.mesh.dispose(); }
      shapes.forEach((g) => g.dispose());
    },
  };
}
