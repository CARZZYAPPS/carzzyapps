// The helmet (shell, stripe, padding, facemask and chin strap in one mesh, team logos in another)
// and the caps officials and coaches wear.
import * as THREE from "three";
import { MeshBuilder, spline } from "./mesh.js";

const CY = 0.012, CZ = -0.008, RX = 0.146, RY = 0.158, RF = 0.17, RB = 0.182;
// the shell's lower edge, going around from the front (degrees): over the brow, down in front of the ears, around the back
const EDGE = [[0, 0.064], [10, 0.064], [20, 0.063], [30, 0.061], [40, 0.056], [46, 0.046], [49, 0.026], [51.5, -0.006], [54, -0.044], [56, -0.078], [58.5, -0.104], [62, -0.12], [68, -0.129], [77, -0.133], [88, -0.131], [100, -0.122], [113, -0.108], [128, -0.1], [145, -0.098], [162, -0.098], [180, -0.098]];
// The shell's surface: an angle around it and a height.
function shell(a, y, k = 1) {
  const t = Math.max(-1, Math.min(1, (y - CY) / RY)), s = Math.sqrt(1 - t * t);
  const r = t < 0 ? s ** 0.55 : s ** 0.92, c = Math.cos(a), sn = Math.sin(a);
  const e = 0.92; // a little squarer than an ellipse
  return [Math.sign(sn) * Math.abs(sn) ** e * RX * r * k, CY + (y - CY) * k, CZ + Math.sign(c) * Math.abs(c) ** e * (c > 0 ? RF : RB) * r * k];
}

// C: { shell, stripe, mask, pad, strap }; cage: the bars linemen wear
export function helmetGeometry(C, cage, detail = 1) {
  const M = new MeshBuilder(detail);
  const ring = [...EDGE.map(([d, y]) => [d * Math.PI / 180, y]), ...EDGE.slice(0, -1).reverse().map(([d, y]) => [Math.PI * 2 - d * Math.PI / 180, y])];
  const rows = 14, cols = ring.length - 1, pad = new THREE.Color(C.pad);
  const yAt = (i, e) => { const te = Math.acos(Math.max(-1, Math.min(1, (e - CY) / RY))); return CY + RY * Math.cos((te * i) / rows); };
  // outside, a rounded lip, then the padded inside
  M.grid(rows, cols, (i, j) => shell(ring[j][0], yAt(i, ring[j][1])), { color: C.shell });
  M.grid(3, cols, (i, j) => { const [a, e] = ring[j]; return shell(a, e - (i === 1 ? 0.003 : 0), [1, 0.985, 0.95, 0.92][i]); }, { color: (i) => (i < 2 ? C.shell : pad) });
  M.grid(6, cols, (i, j) => { const [a, e] = ring[j]; return shell(a, yAt(rows * (1 - i / 6), e), 0.92); }, { color: pad });
  // the stripe from the brow over the top to the back
  const sag = [];
  for (let i = 0; i <= 26; i++) {
    const front = 0.066, back = -0.092, t0 = Math.acos((front - CY) / RY), t1 = Math.acos((back - CY) / RY), t = -t0 + ((t0 + t1) * i) / 26;
    sag.push([t <= 0 ? 0 : Math.PI, CY + RY * Math.cos(t)]);
  }
  if (C.stripe) M.grid(26, 4, (i, j) => {
    const [a, y] = sag[i], p = shell(a, y, 1.011), u = (j / 2 - 1) * 0.019; // (runs front to back, so columns go toward -x to face out)
    return [-u, p[1] - (u * u) / (2 * RX), p[2]];
  }, { color: C.stripe });
  for (const s of [1, -1]) {
    // ear hole, jaw pad, and the screws where the mask is held on
    const hole = shell(s * 1.62, -0.03, 1.002);
    M.ball(hole[0], hole[1], hole[2], 0.003, 0.014, 0.014, { rows: 6, cols: 10, color: "#0a0a0a" });
    M.ball(s * 0.097, -0.06, 0.036, 0.017, 0.042, 0.034, { rows: 6, cols: 8, color: pad });
    for (const [a, y] of [[s * 0.42, 0.079], [s * 1.12, -0.03]]) { const p = shell(a, y, 1.01); M.ball(p[0], p[1], p[2], 0.007, 0.007, 0.007, { rows: 4, cols: 6, color: "#8b9097" }); }
    // chin strap
    const top = shell(s * 1.14, -0.086, 1.01);
    M.bar([top, [s * 0.1, -0.108, 0.075], [s * 0.05, -0.128, 0.108], [0, -0.131, 0.114]], 0.0075, { rows: 10, cols: 6, color: C.strap });
  }
  M.ball(0, -0.127, 0.094, 0.034, 0.02, 0.022, { rows: 6, cols: 10, color: C.strap });
  // ---- facemask
  const r = 0.0055;
  const bar = (pts, rr = r) => M.bar(pts, rr, { rows: pts.length * 3, cols: 6, color: C.mask });
  const cross = (y, z, side, sideZ, sideY = y) => bar([[-side, sideY, sideZ], [-side * 0.86, y, z * 0.76], [-0.05, y, z * 0.985], [0, y, z], [0.05, y, z * 0.985], [side * 0.86, y, z * 0.76], [side, sideY, sideZ]]);
  cross(-0.044, 0.208, 0.13, 0.072, -0.034);
  cross(-0.082, 0.207, 0.127, 0.074, -0.082);
  cross(-0.121, 0.195, 0.112, 0.07, -0.112);
  for (const s of [1, -1]) {
    bar([[s * 0.036, -0.044, 0.206], [s * 0.037, -0.083, 0.206], [s * 0.034, -0.121, 0.192]]);
    bar([[s * 0.134, -0.03, 0.066], [s * 0.129, 0.02, 0.105], [s * 0.1, 0.062, 0.128], [s * 0.062, 0.078, 0.152]]); // up to the brow
    if (cage) bar([[s * 0.086, -0.04, 0.178], [s * 0.088, -0.083, 0.178], [s * 0.078, -0.118, 0.165]]);
  }
  bar([[-0.064, 0.077, 0.154], [0, 0.081, 0.17], [0.064, 0.077, 0.154]]);
  if (cage) { cross(-0.006, 0.2, 0.128, 0.09, -0.004); bar([[0, 0.08, 0.168], [0, 0.045, 0.194], [0, -0.006, 0.202], [0, -0.044, 0.208]]); }
  return M.build();
}

// The visor, just inside the facemask.
export function visorGeometry() {
  const M = new MeshBuilder();
  M.grid(6, 20, (i, j) => {
    const a = (j / 20 - 0.5) * 2.05, t = i / 6; // from the brow down
    return [Math.sin(a) * 0.129, 0.066 - t * 0.102 + 0.012 * Math.sin(a) ** 2 * t, -0.008 + Math.cos(a) * (0.153 + 0.04 * Math.sin(t * 1.9))];
  });
  return M.build();
}

// A logo patch on each side, following the shell.
export function logoGeometry() {
  const M = new MeshBuilder();
  for (const s of [1, -1]) {
    M.grid(8, 8, (i, j) => {
      const u = (j / 8 - 0.5) * 0.145, v = (0.5 - i / 8) * 0.145;
      const p = shell(s * (Math.PI / 2 + 0.24) - u / 0.165, 0.028 + v, 1.006);
      return p;
    }, { uv: (i, j) => [1 - j / 8, 1 - i / 8] });
  }
  const g = M.build();
  // both patches face out
  const P = g.attributes.position, N = g.attributes.normal, ix = g.index.array;
  for (let t = 0; t < ix.length; t += 3) {
    if (N.getX(ix[t]) * P.getX(ix[t]) < 0) [ix[t + 1], ix[t + 2]] = [ix[t + 2], ix[t + 1]];
  }
  for (let i = 0; i < N.count; i++) if (N.getX(i) * P.getX(i) < 0) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  return g;
}

// A baseball cap for the bare heads in face.js.
export function capGeometry(color, brim = color) {
  const M = new MeshBuilder(), c = new THREE.Color(color), seam = c.clone().multiplyScalar(0.75);
  const dome = spline([[0.152, 0.004], [0.149, 0.045], [0.134, 0.078], [0.1, 0.097], [0.06, 0.1025], [0.045, 0.102]], 3); // height, half width
  M.grid(dome.length - 1, 24, (i, j) => { const a = (j / 24) * Math.PI * 2, r = dome[i][1]; return [Math.sin(a) * r * 0.985, dome[i][0], Math.cos(a) * r * 1.14 - 0.002]; }, { color: (i, j) => (j % 4 === 0 ? seam : c) });
  for (const top of [true, false]) {
    M.grid(4, 12, (i, j) => {
      const a = (j / 12 - 0.5) * 2.1, t = top ? i / 4 : 1 - i / 4, r = 1 + 0.62 * t * Math.cos(a * 0.9);
      return [Math.sin(a) * 0.1 * (1 + 0.1 * t), 0.052 - 0.016 * t - 0.03 * t * Math.sin(a) ** 2 - (top ? 0 : 0.004), Math.cos(a) * 0.113 * r - 0.002];
    }, { color: top ? brim : seam });
  }
  return M.build();
}
