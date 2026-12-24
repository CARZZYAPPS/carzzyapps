// A player's head: skull, eyes, nose, mouth, hair and beard, merged into one vertex-colored
// mesh so it costs a single draw call. Local +z is the front, sized to fit inside the helmet.
import * as THREE from "three";
import { SKIN_TONES, HAIR_COLORS, EYE_COLORS } from "../engine/looks.js";

const RZ = 0.152, Y0 = -0.012;
// half width, half height, and how wide the jaw is
const SHAPES = [
  { rx: 0.134, ry: 0.168, jaw: 0.98 },
  { rx: 0.146, ry: 0.158, jaw: 1.06 },
  { rx: 0.137, ry: 0.166, jaw: 1.17 },
  { rx: 0.125, ry: 0.182, jaw: 1 },
];

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

// The skull, or a shell over part of it for hair and beards: `edge(x, y, z)` is how far inside
// that part a spot is (negative: outside). The shell dips under the skin there, for a smooth edge.
function skull(S, grow = 1, edge = null) {
  const seg = edge ? 40 : 22;
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.8));
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    x *= S.rx * (1 + (S.jaw - 1) * Math.min(1, Math.max(0, -y) * 1.4)); y *= S.ry; z *= RZ;
    const k = edge ? 0.94 + (grow - 0.94) * THREE.MathUtils.smoothstep(edge(x, y + Y0, z), -0.012, S.fade ?? 0.012) : grow;
    P.setXYZ(i, x * k, y * k + Y0, z * k);
  }
  g.computeVertexNormals();
  return g;
}
// The hairline: high on the forehead, down behind the ears.
const hairline = (x, y, z) => y - (0.088 - (1 - THREE.MathUtils.smoothstep(z, -0.055, 0.075)) * 0.185);
const jawline = (x, y, z) => Math.min(-0.05 - y, z + 0.02);

export function buildFace(look, helmet) {
  const S = SHAPES[look.face];
  const skin = SKIN_TONES[look.skin], hair = HAIR_COLORS[look.hairC];
  const parts = [];
  const add = (g, color, x = 0, y = 0, z = 0) => { parts.push([g.translate(x, y, z), new THREE.Color(color)]); };
  const ball = (sx, sy, sz) => new THREE.SphereGeometry(1, 10, 8).scale(sx, sy, sz);
  // the front of the face at a spot
  const front = (x, y) => {
    const v = (y - Y0) / S.ry, u = x / (S.rx * (1 + (S.jaw - 1) * Math.min(1, Math.max(0, -v) * 1.4)));
    return RZ * Math.sqrt(Math.max(0.05, 1 - u * u - v * v));
  };
  add(skull(S), skin);

  // eyes and eyebrows
  const [ew, eh] = [[0.024, 0.0135], [0.026, 0.018], [0.025, 0.0095]][look.eyes];
  const [bt, tilt] = [[0.0055, 0.06], [0.0032, 0.06], [0.0085, 0.04], [0.006, -0.28]][look.brow];
  for (const s of [1, -1]) {
    const x = s * 0.05, y = 0.022, z = front(x, y);
    add(ball(ew, eh, 0.01), "#f4f1ec", x, y, z);
    add(ball(0.0105, Math.min(0.0105, eh), 0.006), EYE_COLORS[look.eyeC], x, y, z + 0.0075);
    add(ball(0.005, Math.min(0.005, eh), 0.004), "#0b0b0b", x, y, z + 0.0115);
    add(new THREE.CapsuleGeometry(bt, 0.034, 2, 6).rotateZ(Math.PI / 2 - s * tilt).rotateY(s * 0.3), mix(hair, skin, 0.12), x, 0.05, front(x, 0.05) + 0.003);
  }
  // nose
  const [nw, nh, nl] = [[0.019, 0.017, 0.022], [0.0145, 0.013, 0.016], [0.028, 0.018, 0.022], [0.018, 0.021, 0.032]][look.nose];
  const nose = mix(skin, "#a0472f", 0.07);
  add(ball(nw, nh, nl), nose, 0, -0.032, front(0, -0.032) + 0.004);
  add(ball(nw * 0.55, 0.036, nl * 0.7), nose, 0, -0.006, front(0, 0) - 0.002);
  // mouth
  const lips = mix(skin, "#8a2f2a", 0.5), my = -0.082;
  const mz = front(0, my) + (look.beard === 5 ? 0.006 : 0.001);
  if (look.mouth === 1) add(new THREE.TorusGeometry(0.036, 0.0058, 5, 12, 1.7).rotateZ(-Math.PI / 2 - 0.85), lips, 0, my + 0.03, mz);
  else add(new THREE.CapsuleGeometry(look.mouth === 2 ? 0.0045 : 0.0065, look.mouth === 2 ? 0.052 : 0.04, 2, 6).rotateZ(Math.PI / 2), lips, 0, my, mz);

  // beard
  if (look.beard === 1) add(skull(S, 1.012, jawline), mix(skin, hair, 0.32));
  // (a full beard leaves room for the mouth)
  if (look.beard === 5) add(skull(S, 1.07, (x, y, z) => Math.min(jawline(x, y, z), z > 0 ? (Math.hypot(x / 0.044, (y - my) / 0.017) - 1) * 0.017 : 1)), hair);
  if (look.beard === 4) add(skull(S, 1.045, (x, y, z) => Math.min(z + 0.02, Math.max(-0.142 - y, Math.min(0.05 - z, -y)))), hair);
  if (look.beard === 3) add(ball(0.03, 0.03, 0.016), hair, 0, -0.128, front(0, -0.128));
  if (look.beard === 2 || look.beard === 3 || look.beard === 5) {
    for (const s of [1, -1]) add(new THREE.CapsuleGeometry(0.0075, 0.026, 2, 6).rotateZ(Math.PI / 2 + s * 0.22), hair, s * 0.02, -0.062, front(0.02, -0.062) + 0.003);
  }

  // hair that hangs out of the back of the helmet, and everything else with the helmet off
  if (look.hair === 5) {
    add(new THREE.CapsuleGeometry(0.1, 0.1, 4, 14).scale(1.38, 1, 0.5), hair, 0, -0.1, -0.1);
  }
  if (look.hair === 6) {
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (0.98 + (i / 10) * 1.04); // ear to ear around the back
      const r = 0.148;
      add(new THREE.CapsuleGeometry(0.0155, 0.19 - Math.abs(i - 5) * 0.012, 2, 6), hair, Math.cos(a) * r, -0.14 + Math.abs(i - 5) * 0.004, Math.sin(a) * r * 0.95);
    }
  }
  if (!helmet) {
    for (const s of [1, -1]) add(ball(0.014, 0.032, 0.022), skin, s * (S.rx + 0.004), -0.01, -0.005);
    const tight = { 1: 1.025, 2: 1.1, 3: 1.05, 5: 1.09, 6: 1.07 }[look.hair];
    if (tight) add(skull(S, tight, hairline), look.hair === 1 ? mix(hair, skin, 0.25) : hair);
    if (look.hair === 4) add(skull({ ...S, fade: 0.075 }, 1.5, hairline), hair);
    if (look.hair === 3) {
      for (let i = 0; i < 64; i++) {
        // evenly spread curls over the scalp
        const v = 1 - (i + 0.5) / 64 * 1.45, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - v * v));
        const x = Math.cos(a) * r * S.rx * 1.06, y = v * S.ry * 1.06 + Y0, z = Math.sin(a) * r * RZ * 1.06;
        if (hairline(x, y, z) > 0) add(new THREE.SphereGeometry(0.027, 6, 5), hair, x, y, z);
      }
    }
    if (look.hair === 7) {
      add(skull(S, 1.015, hairline), mix(hair, skin, 0.6));
      for (let i = 0; i < 10; i++) {
        const a = 0.75 + i * 0.235;
        add(ball(0.02, 0.05, 0.034).rotateX(Math.PI / 2 - a), hair, 0, Math.sin(a) * (S.ry + 0.018) + Y0, Math.cos(a) * (RZ + 0.018));
      }
    }
  }
  return merge(parts);
}

function merge(parts) {
  const pos = [], nor = [], col = [], idx = [];
  for (const [g, c] of parts) {
    const base = pos.length / 3;
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length; i++) { pos.push(P[i]); nor.push(N[i]); }
    for (let i = 0; i < P.length; i += 3) col.push(c.r, c.g, c.b);
    for (const i of g.index.array) idx.push(base + i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}
