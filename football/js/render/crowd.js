// Stadium crowd: thousands of fans as camera-facing cards on tiered seating,
// drawn with one instanced mesh. Each fan picks a look from a small sprite sheet
// (shirt color, hair, hat) and the vertex shader makes them bounce and throw
// their arms up when the crowd gets loud, so nothing is updated per fan per frame.
import * as THREE from "three";

const COLS = 8;        // sprite sheet: 8 looks across...
const ROWS = 2;        // ...and 2 poses (sitting, arms up)
const CW = 64, CH = 96;

const SKIN = ["#f1c9a5", "#e0ac83", "#c68e63", "#a46b45", "#7a4b2e", "#5a3a26"];
const HAIR = ["#1d1a17", "#3b2a1e", "#6b4a2b", "#b08850", "#d9c08a", "#8a8a8a", "#111"];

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

// One fan, seen from the front, sitting (pose 0) or with arms up (pose 1).
function drawFan(g, x, y, shirt, skin, hair, hat, pose, r) {
  const cx = x + CW / 2;
  const top = y + 10;
  // arms up behind the body so the shirt covers the shoulders
  g.fillStyle = shirt;
  if (pose === 1) {
    g.save();
    g.lineCap = "round";
    g.strokeStyle = shirt; g.lineWidth = 9;
    g.beginPath(); g.moveTo(cx - 13, top + 40); g.lineTo(cx - 22, top + 6); g.stroke();
    g.beginPath(); g.moveTo(cx + 13, top + 40); g.lineTo(cx + 22, top + 6); g.stroke();
    g.fillStyle = skin;
    g.beginPath(); g.arc(cx - 23, top + 3, 5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + 23, top + 3, 5, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  // torso (rounded shoulders)
  g.fillStyle = shirt;
  g.beginPath();
  g.moveTo(cx - 20, CH + y);
  g.lineTo(cx - 20, top + 44);
  g.quadraticCurveTo(cx - 20, top + 32, cx - 8, top + 31);
  g.lineTo(cx + 8, top + 31);
  g.quadraticCurveTo(cx + 20, top + 32, cx + 20, top + 44);
  g.lineTo(cx + 20, CH + y);
  g.closePath();
  g.fill();
  // shirt shading and a stripe or logo blob now and then
  g.fillStyle = "rgba(0,0,0,0.18)";
  g.fillRect(cx + 8, top + 36, 12, CH + y - top - 36);
  if (r() < 0.45) { g.fillStyle = shade(shirt, 0.25); g.fillRect(cx - 8, top + 44, 16, 9); }
  // arms down
  if (pose === 0) {
    g.fillStyle = shade(shirt, -0.08);
    g.fillRect(cx - 25, top + 38, 7, 30);
    g.fillRect(cx + 18, top + 38, 7, 30);
    g.fillStyle = skin;
    g.beginPath(); g.arc(cx - 21.5, top + 70, 4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + 21.5, top + 70, 4, 0, Math.PI * 2); g.fill();
  }
  // neck and head
  g.fillStyle = skin;
  g.fillRect(cx - 4, top + 24, 8, 9);
  g.beginPath(); g.ellipse(cx, top + 15, 10.5, 12.5, 0, 0, Math.PI * 2); g.fill();
  // hair or hat
  if (hat) {
    g.fillStyle = hat;
    g.beginPath(); g.ellipse(cx, top + 8, 11.5, 8, 0, Math.PI, Math.PI * 2); g.fill();
    g.fillRect(cx - 11.5, top + 6, 23, 4);
    g.fillRect(cx - 4, top + 8, 17, 3); // brim
  } else {
    g.fillStyle = hair;
    g.beginPath(); g.ellipse(cx, top + 8, 11, 8, 0, Math.PI, Math.PI * 2); g.fill();
    g.fillRect(cx - 11, top + 6, 3, 9);
    g.fillRect(cx + 8, top + 6, 3, 9);
  }
  // face hint
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.fillRect(cx - 5, top + 14, 3, 2);
  g.fillRect(cx + 2, top + 14, 3, 2);
}

function makeFanSheet(home, away, seed) {
  const c = document.createElement("canvas");
  c.width = CW * COLS; c.height = CH * ROWS;
  const g = c.getContext("2d");
  const r = rng(seed);
  // mostly home colors, some visitors and neutral clothes
  // a dark team color (black, navy) gets lifted a little so the stands don't turn into a dark smear
  const lift = (c) => (new THREE.Color(c).getHSL({}).l < 0.2 ? shade(c, 0.14) : c);
  const shirts = [lift(home.primary), home.secondary, lift(home.primary), home.secondary, lift(away.primary), "#f2f2f2", "#c9ccd2", "#b8463a"];
  for (let i = 0; i < COLS; i++) {
    const skin = SKIN[Math.floor(r() * SKIN.length)];
    const hair = HAIR[Math.floor(r() * HAIR.length)];
    const hat = r() < 0.35 ? (r() < 0.6 ? home.primary : home.secondary) : null;
    // pose 0 on the bottom row, pose 1 (arms up) on the top row (texture v goes up)
    const rr = rng(seed + i * 31);
    drawFan(g, i * CW, CH, shirts[i], skin, hair, hat, 0, rr);
    const rr2 = rng(seed + i * 31);
    drawFan(g, i * CW, 0, shirts[i], skin, hair, hat, 1, rr2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Seats under the fans: rows of team-colored seats with concrete steps.
export function makeSeatTexture(home, night) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = night ? "#23262c" : "#5a5e66";
  g.fillRect(0, 0, 256, 256);
  const rows = 8, rh = 256 / rows;
  const seat = shade(home.primary, -0.18);
  for (let i = 0; i < rows; i++) {
    const y = i * rh;
    g.fillStyle = night ? "#30343b" : "#7a7f88"; // step
    g.fillRect(0, y + rh * 0.72, 256, rh * 0.28);
    g.fillStyle = seat;
    for (let x = 2; x < 256; x += 16) g.fillRect(x, y + rh * 0.25, 12, rh * 0.45);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// sections: [{ p0, p1, p2, p3 }] with p0-p1 the front (low) edge and p3-p2 the top edge.
// density: 0 = no fans, 1 = full
export function buildCrowd(root, { home, away, night, sections, density = 1 }) {
  if (density <= 0) return null;
  const tex = makeFanSheet(home, away, 7);
  const spacing = 0.9 / Math.sqrt(density), rowStep = 1.35 / Math.sqrt(density);
  const fanW = 0.95 * Math.max(1, spacing / 0.9), fanH = fanW * 1.5;
  const r = rng(12345);
  const mats = [], attrs = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(fanW, fanH, 1), pos = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  for (const s of sections) {
    const fx = (s.p0[0] + s.p1[0]) / 2 - (s.p3[0] + s.p2[0]) / 2, fz = (s.p0[2] + s.p1[2]) / 2 - (s.p3[2] + s.p2[2]) / 2;
    q.setFromAxisAngle(up, Math.atan2(fx, fz));
    const depth = Math.hypot(s.p3[0] - s.p0[0], s.p3[1] - s.p0[1], s.p3[2] - s.p0[2]);
    const nRows = Math.max(1, Math.floor(depth / rowStep));
    for (let ri = 0; ri < nRows; ri++) {
      const v = (ri + 0.5) / nRows;
      const L = lerp3(s.p0, s.p3, v), R = lerp3(s.p1, s.p2, v);
      const len = Math.hypot(R[0] - L[0], R[2] - L[2]);
      const n = Math.floor(len / spacing);
      for (let i = 0; i < n; i++) {
        if (r() < 0.07) continue; // empty seat
        const u = (i + 0.5 + (r() - 0.5) * 0.25) / n;
        const p = lerp3(L, R, u);
        pos.set(p[0], p[1] + fanH * 0.42, p[2]);
        const k = 0.92 + r() * 0.16;
        sc.set(fanW * k, fanH * k, 1);
        m4.compose(pos, q, sc);
        mats.push(m4.clone());
        attrs.push(Math.floor(r() * COLS), r()); // look, personality (bounce phase, how easily they stand)
      }
    }
  }
  const count = mats.length;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute("aFan", new THREE.InstancedBufferAttribute(new Float32Array(attrs), 2));
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, emissive: night ? 0x1a1a1a : 0x000000 });
  const uniforms = { uTime: { value: 0 }, uExcite: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.uniforms.uExcite = uniforms.uExcite;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aFan;\nuniform float uTime;\nuniform float uExcite;")
      .replace("#include <uv_vertex>", `#include <uv_vertex>
        float armsUp = step(aFan.y, uExcite * 0.9 - 0.05);
        vMapUv = (vMapUv + vec2(aFan.x, armsUp)) * vec2(${(1 / COLS).toFixed(6)}, ${(1 / ROWS).toFixed(6)});`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float ph = aFan.y * 6.2831;
        float idle = sin(uTime * (1.3 + aFan.y) + ph) * 0.02;
        float jump = max(0.0, sin(uTime * (7.0 + aFan.y * 3.0) + ph)) * 0.16 * uExcite;
        transformed.y += idle + jump;`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, mats[i]);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  root.add(mesh);
  return {
    mesh,
    count,
    update(time, excite) { uniforms.uTime.value = time; uniforms.uExcite.value = excite; },
  };
}
