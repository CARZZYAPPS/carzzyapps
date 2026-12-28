// A player's head: a sculpted face with eyes, lids, brows, lips, ears, hair and beard in one
// vertex-colored mesh, so it costs a single draw call. Local +z is the front, y = 0 is just below the eyes.
import * as THREE from "three";
import { MeshBuilder } from "./mesh.js";
import { SKIN_TONES, HAIR_COLORS, EYE_COLORS } from "../engine/looks.js";

const ss = THREE.MathUtils.smoothstep;
const G = (v, s) => Math.exp(-((v / s) ** 2));
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
const noise = (x, y, z) => Math.sin(x * 410 + y * 170) * Math.sin(y * 390 - z * 230) * Math.sin(z * 430 + x * 190);

const TOP = 0.133, MID = 0.045, LOW = -0.121, CHIN = -0.14;
// height, half width, front depth, back depth from the forehead down to the chin
const PROFILE = [
  [0.045, 0.0855, 0.1, 0.106], [0.02, 0.085, 0.1, 0.106], [-0.005, 0.084, 0.0985, 0.1], [-0.03, 0.0815, 0.0965, 0.09],
  [-0.055, 0.0765, 0.095, 0.074], [-0.08, 0.0695, 0.0935, 0.054], [-0.1, 0.0595, 0.092, 0.038], [-0.121, 0.047, 0.09, 0.026], [-0.14, 0.036, 0.086, 0.018],
];
// Oval, round, square, long, heart, slim, wide: width, height and how wide the jaw is
const SHAPES = [{ w: 1, h: 1, jaw: 1 }, { w: 1.06, h: 0.97, jaw: 1.09 }, { w: 1.02, h: 0.99, jaw: 1.16 }, { w: 0.96, h: 1.06, jaw: 1 }, { w: 1.03, h: 1.01, jaw: 0.91 }, { w: 0.94, h: 1.02, jaw: 0.95 }, { w: 1.08, h: 1, jaw: 1.1 }];
// Medium, small, wide, long, button, broad, narrow: half width, how far it sticks out, length
const NOSES = [[1, 1, 1], [0.85, 0.8, 0.94], [1.22, 0.98, 1], [0.96, 1.16, 1.1], [1, 0.95, 0.88], [1.34, 1.04, 1.04], [0.8, 1.06, 1.03]];

function profile(y, S) {
  let r;
  if (y >= MID) { const k = Math.sqrt(Math.max(0, 1 - ((y - MID) / (TOP - MID)) ** 2)); r = [0.0855 * k, 0.1 * k, 0.106 * k]; } else {
    let i = 0;
    while (i < PROFILE.length - 2 && y < PROFILE[i + 1][0]) i++;
    const a = PROFILE[Math.max(0, i - 1)], b = PROFILE[i], c = PROFILE[i + 1], d = PROFILE[Math.min(PROFILE.length - 1, i + 2)], t = (b[0] - y) / (b[0] - c[0]);
    r = [1, 2, 3].map((k) => b[k] + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))));
    if (y < LOW) { const k = Math.sqrt(Math.max(0, 1 - ((LOW - y) / (LOW - CHIN)) ** 2)); r = [r[0] * k, r[1] * (0.45 + 0.55 * k), r[2] * k]; }
  }
  const jaw = 1 + (S.jaw - 1) * ss(-y, 0.02, 0.09);
  return [r[0] * S.w * jaw, r[1], r[2]];
}

// hi: finest everywhere, for close-ups in menus. fine: the plain head with a finer mouth, jaw and beard, quick enough to make during a game.
export function buildFace(look, helmet, hi = false, fine = false) {
  const M = new MeshBuilder();
  const S = SHAPES[look.face];
  const skin = new THREE.Color(SKIN_TONES[look.skin]), hair = new THREE.Color(HAIR_COLORS[look.hairC]);
  const up = new THREE.Matrix4().makeScale(1, S.h, 1);
  const [nw, nl, nh] = NOSES[look.nose];

  // the mouth: half width, how full the lips are, how much it smiles and how far the corners turn
  const smile = [0, 0.55, 0, 1, 0, 0, 0.3][look.mouth], my = -0.0825;
  const w = [0.0255, 0.0285, 0.025, 0.0315, 0.0265, 0.0255, 0.0265][look.mouth], full = [1, 0.95, 0.82, 0.86, 1.4, 0.62, 0.92][look.mouth];
  const seam = (u) => my + [0.0003, 0.0036, -0.0016, 0.005, 0.0003, 0, 0.0014][look.mouth] * u * u + (look.mouth === 6 ? 0.0026 * u : 0) + 0.0007 * Math.cos(u * 8) * Math.max(0, 1 - u * u);
  const gape = (u) => (look.mouth === 3 ? 0.0036 * Math.max(0, 1 - (u / 0.86) ** 2) ** 0.6 : 0); // a big smile shows his teeth
  const upLip = (u) => 0.0074 * full * Math.max(0, 1 - u * u) ** 0.75 * (1 - 0.16 * G(u, 0.13) + 0.08 * G(Math.abs(u) - 0.27, 0.16)) + 0.0002;
  const lowLip = (u) => 0.0088 * full * Math.max(0, 1 - u * u) ** 0.7 + 0.0002;
  // where a spot is on the lips: 0 at the parting, 1 at the edge of the lip, more past it
  const lipAt = (x, y) => { const u = Math.max(-1, Math.min(1, x / w)), d = y - seam(u), g = gape(u); return d >= 0 ? [u, Math.max(0, d - g * 0.45) / upLip(u), 1, d < g * 0.45] : [u, Math.max(0, -d - g * 0.55) / lowLip(u), -1, -d < g * 0.55]; };
  const lips = (x, y) => {
    const [u, t, up2, open] = lipAt(x, y), X = Math.abs(x), k = Math.max(0, 1 - u * u) ** 0.5, d = y - seam(u);
    const past = G(Math.max(0, X - w), 0.004);
    if (open) return -0.0012;
    const roll = up2 > 0 ? 0.0021 * Math.sin(Math.min(1, 0.15 + t * 0.75) * Math.PI) : 0.0034 * Math.sin(Math.min(1, 0.1 + t * 0.72) * Math.PI) ;
    return roll * full ** 0.5 * k * past * (t > 1 ? G(t - 1, 0.5) : 1) - (gape(0) ? 0 : 0.0021 * G(d, 0.0012) * past * (0.35 + 0.65 * k))
      - (0.0016 + 0.0014 * smile) * G(X - w - 0.0015, 0.0036) * G(d - 0.0003, 0.0042);
  };

  // the features, as how far the face stands out at a spot
  const relief = (x, y) => {
    const X = Math.abs(x), ny = y / nh;
    // the nose: a rounded bridge that widens to a soft tip, with the wings beside it
    const out = ny > -0.0435 ? 0.0032 + 0.0205 * nl * ss(-ny, -0.022, 0.05) : 0.0032 + 0.0205 * nl * ss(0.0435, -0.022, 0.05) * (1 - ss(-ny, 0.0405, 0.0665));
    const brow = ss(-ny, -0.03, -0.004), wide = (0.0094 + 0.0036 * ss(-ny, 0.018, 0.043)) * (0.5 + 0.5 * nw);
    const fold = X - 0.0215 - 0.42 * Math.max(0, -y - 0.05);
    return out * brow * Math.exp(-((X / wide) ** 2.3))
      + 0.0034 * nl * G(X, 0.0098 * nw) * G(ny + 0.0425, 0.0095)
      + 0.0104 * G(X - 0.0136 * nw, 0.0062) * G(ny + 0.0482, 0.0084)
      // eye sockets, brow ridge, cheekbones and the hollows under them
      - 0.0088 * G(X - 0.0315, 0.0185) * G(y - 0.007, 0.0125) - 0.0034 * G(X - 0.0165, 0.0065) * G(y - 0.007, 0.011)
      + 0.0042 * G(X - 0.03, 0.023) * G(y - 0.0275, 0.0095)
      + 0.0052 * G(X - 0.052, 0.019) * G(y + 0.027, 0.0165)
      + 0.003 * smile * G(X - 0.041, 0.013) * G(y + 0.046, 0.014)
      - 0.0026 * G(X - 0.052, 0.016) * G(y + 0.072, 0.022)
      // the fold from the nose to the corner of the mouth
      - (0.0009 + 0.0016 * smile) * G(fold, 0.0042) * ss(-y, 0.047, 0.056) * (1 - ss(-y, 0.074, 0.09))
      // the lips sit on the curve of the teeth; a groove above and below them, then the chin
      + 0.0046 * G(x, 0.027) * G(y + 0.081, 0.019)
      - 0.0011 * G(x, 0.0032) * G(y + 0.0665, 0.0062)
      - 0.0034 * G(x, 0.023) * G(y + 0.1025, 0.0062)
      + 0.0058 * G(x, 0.021) * G(y + 0.1215, 0.0125)
      + lips(x, y);
  };
  // the front of the face at a spot
  const curve = (q, y) => { const n = 2 + 0.16 * ss(y, -0.12, -0.05) * (1 - ss(y, 0.05, 0.11)); return Math.max(0, 1 - Math.abs(q) ** n) ** (1 / n); };
  const front = (x, y) => { const [rx, rf] = profile(y, S); return rf * Math.max(0.14, curve(Math.min(1, Math.abs(x / rx)), y)) + relief(x, y); };

  // ---- the head as a grid, finer at the front
  const nTop = hi ? 16 : 7, nMid = hi ? 62 : fine ? 42 : 22, nLow = hi ? 8 : fine ? 5 : 3, rows = nTop + nMid + nLow, cols = hi ? 96 : fine ? 72 : 38;
  const down = (t) => (fine && !hi ? (t < 0.24 ? t * 1.75 : 0.42 + (t - 0.24) * (0.58 / 0.76)) : t); // fine: most rows go from the nose down
  const rowY = (i) => (i <= nTop ? MID + (TOP - MID) * Math.cos((i / nTop) * Math.PI / 2) : i <= nTop + nMid ? MID + (LOW - MID) * down((i - nTop) / nMid) : LOW + (CHIN - LOW) * Math.sin(((i - nTop - nMid) / nLow) * Math.PI / 2));
  const colA = (j) => { let t = j / cols; if (t > 0.5) t -= 1; return Math.PI * 2 * (0.5 * t + 2 * t * t * t); };
  const spots = [];
  const at = (i, j) => (spots[i * (cols + 1) + j] ||= spot(i, j)).slice(); // hair and beards go over the same spots again
  const spot = (i, j) => {
    const y = rowY(i), a = colA(j), [rx, rf, rb] = profile(y, S), s = Math.sin(a), c = Math.cos(a);
    const x = rx * s;
    const z = c > 0 ? curve(s, y) * rf + (c > 0.12 ? relief(x, y) * ss(c, 0.12, 0.45) : 0) : c * rb;
    return [x, y + 0.03 * ss(-y, 0.07, 0.14) * (1 - ss(z, -0.03, 0.062)), z]; // the jaw rises toward the ears
  };
  // which way the skin faces at a spot, so the pieces below meet without a seam
  const facing = (x, y) => { const e = 0.0008; return [(front(x - e, y) - front(x + e, y)) / (2 * e), (front(x, y - e) - front(x, y + e)) / (2 * e) / S.h, 1]; };
  // The mouth and the eyes are finer pieces of skin laid over the head, which drops away under them.
  const MX = w + 0.011, MU = 0.0165, MD = 0.0205, EX = 0.0335, EY = 0.0045, EW = 0.0262, EH = 0.0165;
  const under = (x, y) => {
    const m = Math.min(MX - Math.abs(x), y > my ? my + MU - y : y - my + MD), e = (1 - Math.hypot((Math.abs(x) - EX) / EW, (y - EY) / EH)) * EH;
    return 0.007 * (hi ? ss(Math.max(m, e), 0.0028, 0.0065) : ss(Math.max(m, e), 0, 0.007));
  };
  const line = (x, y, z) => { // how far inside the hair a spot is
    const h = 0.079 - 0.006 * G(x, 0.02) - 0.034 * (1 - ss(z, 0.035, 0.07)) - 0.05 * (1 - ss(z, 0.018, 0.036)) + 0.03 * (1 - ss(z, -0.012, 0.012)) - 0.085 * (1 - ss(z, -0.062, -0.026));
    return y - h;
  };
  const jaw = (x, y, z) => Math.min(-0.045 - 0.032 * ss(z, 0.03, 0.075) + 0.018 * (1 - ss(z, -0.005, 0.03)) - y, z + 0.004);
  const warm = mix(skin, "#a33a26", 0.16), deep = mix(skin, "#2a0f0a", 0.28), scalp = mix(skin, hair, 0.72);
  // Stubble and a short beard are only color on the skin: how thickly the hair grows at a spot (0 to 1)
  const close = look.beard === 1 || look.beard === 6, short = look.beard === 6, whisker = hair.clone().multiplyScalar(short ? 0.8 : 0.5);
  const grown = (x, y, z) => {
    const X = Math.abs(x), lip = z > 0.03 ? Math.min(0.037 - X, -0.0605 - 0.12 * Math.max(0, X - 0.01) - 14 * Math.max(0, X - 0.014) ** 2 - y) : -1; // over the lip and down past the mouth
    return ss(Math.max(jaw(x, y, z), lip), short ? -0.003 : -0.007, short ? 0.004 : 0.008);
  };
  const speck = (x, y, z) => { const n = Math.sin(x * 9127 + y * 7411 + z * 5303) * 4375.5; return n - Math.floor(n); };
  const skinAt = (x, y, z) => {
    const X = Math.abs(x), c = skin.clone();
    if (z > 0) {
      c.lerp(warm, 0.55 * G(X - 0.048, 0.022) * G(y + 0.034, 0.02) + 0.5 * G(X, 0.018) * G(y + 0.047, 0.011));
      c.lerp(deep, 0.42 * G(X - 0.032, 0.021) * G(y - 0.006, 0.012) + 0.1 * G(X, 0.013) * G(y / nh + 0.0585, 0.0036) + 0.16 * G(X, 0.02) * G(y + 0.1025, 0.005));
    }
    if (z > 0) c.multiplyScalar(1 + 0.75 * G(X, 0.017 * nw) * G(y / nh + 0.0575, 0.0052)); // light bounced up under the nose
    c.lerp(deep, 0.6 * ss(-y, 0.118, 0.14));
    if (close) {
      const n = hi ? speck(x, y, z) : 0.5; // single hairs only show up close
      c.lerp(whisker.clone().multiplyScalar(0.75 + 0.5 * n), grown(x, y, z) * (short ? 0.98 - 0.12 * n : 0.7 - 0.26 * n));
    }
    if (look.hair && !helmet) c.lerp(scalp, ss(line(x, y, z), -0.004, 0.006));
    return c.multiplyScalar(1 + noise(x, y, z) * 0.02);
  };
  M.grid(rows, cols, (i, j) => { const p = at(i, j); if (p[2] > 0) p[2] -= under(p[0], p[1]); return p; }, { m: up, normal: (i, j, [x, y, z]) => (z > 0.062 && Math.abs(x) < 0.066 && y > -0.106 && y < 0.03 ? facing(x, y) : null), color: (i, j, [x, y, z]) => skinAt(x, y, z) });

  // ---- lips: the same skin, tinted, with soft edges
  const pale = look.skin === 6 || look.skin === 0, lip = mix(skin, "#a5423c", pale ? 0.42 : 0.3), inner = mix(lip, "#1c0605", 0.72), upper = mix(lip, deep, 0.3);
  const mr = hi ? 34 : fine ? 28 : 14, mc = hi ? 42 : fine ? 36 : 18, lift = hi ? 0.0004 : 0.0011;
  M.grid(mr, mc, (i, j) => {
    const x = -MX + (2 * MX * j) / mc, y = my + MU - ((MU + MD) * i) / mr;
    return [x, y, front(x, y) + (i && j && i < mr && j < mc ? lift : -0.0009)];
  }, { m: up, normal: (i, j, [x, y]) => (i < 5 || j < 5 || i > mr - 5 || j > mc - 5 ? facing(x, y) : null), color: (i, j, [x, y, z]) => {
    const [u, t, up2, open] = lipAt(x, y), side = 1 - ss(Math.abs(x), w * 0.93, w * 1.02);
    if (open) return mix("#e9e2d6", "#4a1f1a", 0.12 + 0.8 * ss(Math.abs(u), 0.55, 0.9));
    const c = skinAt(x, y, z).lerp(up2 > 0 ? upper : lip, side * (1 - ss(t, up2 > 0 ? 0.8 : 0.62, up2 > 0 ? 1.12 : 1.15)));
    return c.lerp(inner, side * (gape(0) ? 0.8 * G(t, 0.12) : 0.95 * G(y - seam(u), hi || fine ? 0.0009 : 0.0016)) + 0.35 * G(Math.abs(x) - w, 0.002) * G(y - seam(u), 0.0016));
  } });

  // ---- eyes with lids
  // how far the upper and lower lids open, and how much the outer corner tips up
  const [uo, lo, tip] = [[0.0058, 0.0048, 0.0012], [0.0071, 0.0056, 0.0012], [0.0044, 0.0039, 0.0012], [0.0036, 0.005, -0.0004], [0.0056, 0.0045, 0.0034], [0.0056, 0.0048, -0.0022]][look.eyes];
  const eyeC = new THREE.Color(EYE_COLORS[look.eyeC]), lash = mix(skin, "#0b0705", 0.86), rim = mix(skin, "#a5564a", 0.35);
  for (const s of [1, -1]) {
    const ex = s * EX, ey = EY, R = 0.0185, ez = front(ex, ey) + 0.0016 - R, HW = 0.0162, n = hi ? 32 : 16;
    const ball = (x, y, r) => ez + Math.sqrt(Math.max(0, r * r - (x - ex) ** 2 - (y - ey) ** 2));
    const ring = [0, 0.13, 0.15, 0.24, 0.32, 0.355, 0.4, 0.75, 1.2];
    M.grid(ring.length - 1, hi ? 24 : 12, (i, j) => { const t = ring[i], a = (j / (hi ? 24 : 12)) * Math.PI * 2; return [ex + Math.sin(t) * Math.sin(a) * R, ey + 0.0004 - Math.sin(t) * Math.cos(a) * R, ez + Math.cos(t) * R]; }, {
      m: up, color: (i, j, p) => new THREE.Color(i <= 1 ? "#070606" : i === 2 ? mix(eyeC, "#000", 0.35) : i === 3 ? eyeC : i === 4 ? mix(eyeC, "#000", 0.3) : i === 5 ? mix(eyeC, "#1a1513", 0.75) : mix("#e4ddd6", "#a8766a", 0.75 * ss(Math.abs(p[0] - ex), 0.008, 0.016))).multiplyScalar(1 - 0.45 * ss(p[1], ey, ey + 0.007)) });
    // the light in his eye
    M.ball(ex + 0.0024, ey + 0.0026, ez + R - 0.0001, 0.0011, 0.0011, 0.0007, { rows: 4, cols: 6, color: "#ffffff", m: up });
    // the lids: skin from the edge of the eye out to the socket, over the curve of the eyeball
    const steps = hi ? [0, 0, 0.05, 0.12, 0.2, 0.28, 0.36, 0.45, 0.56, 0.68, 0.8, 0.9, 1] : [0, 0, 0.12, 0.3, 0.6, 1], last = steps.length - 1;
    M.grid(last, n, (i, j) => {
      const a = (j / n) * Math.PI * -2, q = Math.sin(a), v = Math.cos(a), t = steps[i];
      const x0 = q * HW, y0 = (v > 0 ? uo : -lo) * Math.abs(v) ** 1.35 + tip * q * s;
      const x = ex + x0 + (q * EW - x0) * t, y = ey + y0 + (v * EH - y0) * t;
      if (i === 0) return [ex + x0, ey + y0, ball(ex + x0, ey + y0, R) - 0.0012];
      const lid = ball(x, y, R + 0.0013) + 0.0006 * G(t, 0.12), b = ss(t, 0.02, v > 0 ? 0.62 : 0.85);
      const crease = v > 0 ? 0.0014 * G(t - 0.4, 0.09) * v ** 0.5 : 0.0005 * G(t - 0.55, 0.12) * Math.abs(v) ** 0.5;
      return [x, y, Math.max(lid, front(x, y) - 0.002) * (1 - b) + front(x, y) * b - crease + (i === last ? -0.0009 : lift)];
    }, { m: up, normal: (i, j, [x, y]) => (steps[i] >= 0.8 ? facing(x, y) : null), color: (i, j, [x, y, z]) => {
      const v = Math.cos((j / n) * Math.PI * 2), t = steps[i], c = skinAt(x, y, z);
      if (i <= (hi ? 2 : 1)) return v > -0.05 ? (i === 2 ? mix(c, lash, 0.55) : lash) : i === 2 ? mix(c, rim, 0.4) : mix(rim, lash, 0.25);
      return c.lerp(deep, (v > 0 ? 0.55 * G(t - 0.4, 0.08) : 0.18 * G(t - 0.5, 0.15)) * Math.abs(v) ** 0.5);
    } });
    // eyebrow
    // half thickness, how much the inner end dips, how high it arches
    const [bt, tilt, arch] = [[0.0052, 0, 0.0042], [0.0032, 0, 0.0042], [0.0076, 0.0005, 0.0042], [0.0056, 0.0045, 0.0042], [0.0096, 0.001, 0.003], [0.0046, 0.001, 0.0092], [0.0048, -0.0045, 0.003]][look.brow];
    const bc = mix(hair, skin, 0.2), bn = hi ? 26 : 7;
    M.grid(4, bn, (i, j) => {
      const t = s > 0 ? j / bn : 1 - j / bn, x = 0.0145 + t * 0.041, v = i / 2 - 1; // t: inner end to outer end
      const y = 0.0232 + arch * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.6) - 0.016 * Math.max(0, t - 0.62) - tilt * (1 - t) - v * bt * 0.92 * (1 - 0.72 * t * t) * (0.6 + 0.4 * Math.min(1, t * 5)) * (hi ? 1 + 0.1 * Math.sin(j * 5) : 1);
      return [s * x, y, front(s * x, y) + (Math.abs(v) === 1 ? 0.0001 : v ? 0.0009 : 0.0013)];
    }, { m: up, color: (i, j, [x, y, z]) => { const t = s > 0 ? j / bn : 1 - j / bn; return bc.clone().multiplyScalar(0.88 + 0.24 * ((j * 7) % 3) / 2).lerp(skinAt(x, y, z), Math.min(0.9, (i % 4 ? 0 : 0.55) + 0.45 * (1 - ss(t, 0, 0.14)) + 0.4 * ss(t, 0.85, 1))); } });
    // nostril and ear
    M.ball(s * 0.0076 * nw, -0.0562 * nh, front(s * 0.0076 * nw, -0.0562 * nh) - 0.0002, 0.0028 * nw, 0.0008, 0.0016, { rows: 4, cols: 8, color: mix(skin, "#1a0a07", 0.55), m: up });
    if (!helmet) {
      const big = [1, 0.82, 1.25][look.ears];
      const E = up.clone().multiply(new THREE.Matrix4().makeTranslation(s * (0.0825 * S.w), -0.006, -0.012)).multiply(new THREE.Matrix4().makeRotationY(-s * 0.32)).multiply(new THREE.Matrix4().makeRotationX(-0.12)).multiply(new THREE.Matrix4().makeScale(big, big, big));
      M.grid(hi ? 16 : 8, hi ? 20 : 10, (i, j) => {
        const t = (i / (hi ? 16 : 8)) * Math.PI, a = (j / (hi ? 20 : 10)) * Math.PI * 2;
        const z = Math.sin(t) * Math.cos(a), y = Math.cos(t), x = Math.sin(t) * Math.sin(a), r = Math.hypot(y * 0.95, z);
        const cup = x * s > 0 ? 1 - 0.85 * G(r, 0.5) + 0.35 * G(Math.hypot(y + 0.05, z + 0.12), 0.24) : 1;
        return [x * 0.0125 * cup, y * 0.031 * (y < 0 ? 0.95 : 1), z * (y < -0.3 ? 0.0165 : 0.0205) - (y > 0 ? 0.003 * y : 0)];
      }, { m: E, color: (i, j, p) => mix(skin, deep, 0.75 * G(Math.hypot(p[1] / 0.031, p[2] / 0.02), 0.55)).lerp(warm, 0.35) });
    }
  }

  // ---- marks and eye black: thin patches on the skin
  const patch = (cx, cy, hx, hy, color, { turn = 0, ragged = 0, lift = 0.0009 } = {}) => {
    const c = Math.cos(turn), q = Math.sin(turn), nx = hi ? 12 : 6;
    M.grid(2, nx, (i, j) => {
      const u = (j / nx) * 2 - 1, v = 1 - i, t = hy * Math.sqrt(Math.max(0.04, 1 - u ** 4)) * (v < 0 ? 1 + ragged * Math.abs(Math.sin(j * 2.3)) : 1);
      const x = cx + u * hx * c - v * t * q, y = cy + u * hx * q + v * t * c;
      return [x, y, front(x, y) + (i === 1 ? lift : 0.0003)];
    }, { m: up, color });
  };
  if (look.eyeblack) for (const s of [1, -1]) patch(s * 0.036, -0.0225, 0.0135, look.eyeblack === 1 ? 0.0042 : 0.005, "#0c0c0d", { ragged: look.eyeblack === 2 ? 2.2 : 0, turn: s * 0.1 });
  if (look.marks === 1 && hi) for (let i = 0; i < 46; i++) {
    const r = (k) => ((Math.sin(i * 37.7 + k * 91.3) * 4375.5) % 1 + 1) % 1, x = (r(1) * 2 - 1) * 0.056, y = -0.012 - r(2) * 0.034, d = 0.0007 + r(3) * 0.0008;
    patch(x, y, d, d, mix(skin, "#6e3418", 0.42), { lift: 0.0004 });
  }
  if (look.marks === 2) M.ball(0.034, -0.062, front(0.034, -0.062), 0.0021, 0.0021, 0.0016, { rows: 4, cols: 8, color: mix(skin, "#24100a", 0.75), m: up });
  if (look.marks === 3) patch(-0.047, -0.042, 0.0185, 0.0013, mix(skin, look.skin === 6 || look.skin === 0 ? "#b0503f" : "#f0c8ac", 0.5), { turn: -0.9, lift: 0.0012 });
  if (look.marks === 4) patch(-0.043, 0.024, 0.0125, 0.0016, mix(skin, "#e8b89c", 0.35), { turn: 1.25, lift: 0.0034 });

  // ---- hair and beards: a shell over part of the head. `edge` is how far inside that part a spot is.
  const shell = (edge, thick, color, { fade = 0.012, rough = 0, tint = 0.16 } = {}) => {
    const E = [];
    const inside = (i, j) => { const q = at(i, j); return edge(q[0], q[1], q[2]); };
    for (let i = 0; i <= rows; i++) { E.push([]); for (let j = 0; j <= cols; j++) E[i].push(inside(i, j)); }
    M.grid(rows, cols, (i, j) => {
      const p = at(i, j);
      if (E[i][j] < -0.03) return p; // nowhere near the hair: never drawn
      const t = typeof thick === "function" ? thick(p[0], p[1], p[2]) : thick;
      const f = ss(E[i][j], -0.004, fade), d = -0.0025 + (t + 0.0025) * f + rough * f * noise(p[0], p[1], p[2]);
      const v = [p[0], p[1] - 0.012, p[2]], l = Math.hypot(...v) || 1;
      return [p[0] + (v[0] / l) * d, p[1] + (v[1] / l) * d, p[2] + (v[2] / l) * d];
    }, { m: up, color: (i, j, p) => color.clone().multiplyScalar(1 + tint * noise(p[0] * 1.7, p[1] * 1.7, p[2] * 1.7) - 0.25 * (1 - ss(E[i][j], 0, 0.02))),
      keep: (i, j) => Math.max(E[i][j], E[i + 1][j], E[i][j + 1], E[i + 1][j + 1]) > -0.008 });
  };
  const mouthGap = (x, y) => (Math.hypot(x / (w + 0.004), (y - my) / 0.013) - 1) * 0.013;
  const stache = (x, y) => Math.min(0.0066 * (1 - 0.6 * Math.min(1, Math.abs(x) / 0.031) ** 2) - Math.abs(y + 0.0672 + 0.32 * Math.max(0, Math.abs(x) - 0.012)), 0.031 - Math.abs(x));
  if (look.beard === 5 || look.beard === 7) shell((x, y, z) => Math.max(z > 0 ? Math.min(jaw(x, y, z), mouthGap(x, y)) : jaw(x, y, z), z > 0 ? stache(x, y) : -1), (x, y, z) => 0.006 + 0.009 * ss(-y, 0.08, 0.13) + (look.beard === 7 ? 0.045 * ss(-y, 0.1, 0.136) * ss(z, 0, 0.05) * (1 - 0.6 * ss(Math.abs(x), 0.01, 0.05)) : 0), hair, { rough: 0.0022, tint: 0.3, fade: 0.008 });
  if (look.beard === 4) shell((x, y, z) => Math.min(jaw(x, y, z), z > 0.02 ? Math.max(-0.114 - y, Math.abs(x) - 0.05 - 0.4 * (0.114 + y)) : 1), 0.0045, hair, { rough: 0.0012, tint: 0.3, fade: 0.007 });
  if (look.beard === 3) shell((x, y, z) => (z < 0 ? -1 : Math.max(stache(x, y), Math.min(0.022 - Math.abs(x), -0.097 - y), Math.min(0.0048 - Math.abs(Math.hypot(x, (y + 0.086) * 0.95) - 0.0305), -0.062 - y))), 0.006, hair, { rough: 0.0014, tint: 0.3, fade: 0.006 });
  if (look.beard === 8) shell((x, y, z) => (z < 0 ? -1 : 0.0085 * (1 - Math.hypot(x / 0.0085, (y + 0.1) / 0.0105))), 0.005, hair, { rough: 0.0012, tint: 0.3, fade: 0.005 });
  if (look.beard === 9) shell((x, y, z) => (z < 0.04 ? -1 : Math.max(stache(x, y), Math.min(0.0052 - Math.abs(Math.abs(x) - 0.0335), y + 0.116, -0.064 - y))), 0.0065, hair, { rough: 0.0014, tint: 0.3, fade: 0.005 });
  if (look.beard === 2) shell((x, y, z) => (z < 0 ? -1 : stache(x, y)), 0.0055, hair, { rough: 0.0012, tint: 0.3, fade: 0.005 });

  // hair that hangs out of the back of the helmet, and everything else with the helmet off
  if (look.hair === 5 || look.hair === 13) {
    const cs = hi ? 40 : 16, wide = look.hair === 5 ? 1.08 : 0.8, drop = look.hair === 5 ? 0.215 : 0.185;
    for (const inner of [false, true]) M.grid(hi ? 14 : 7, cs, (i, j) => {
      if (inner) j = cs - j; // the side toward the neck
      const t = i / (hi ? 14 : 7), a = Math.PI * (1 + wide * (j / cs - 0.5)), r = (inner ? 0.93 + 0.07 * t : 1) + 0.12 * Math.sin(t * 2.6) + 0.035 * Math.sin(j * 2.4);
      return [Math.sin(a) * 0.09 * r, 0.03 - t * drop - 0.012 * Math.cos(j * 1.7) * t, Math.cos(a) * 0.107 * r - 0.004];
    }, { color: (i, j) => hair.clone().multiplyScalar(0.8 + 0.3 * ((j * 5) % 4) / 3) });
  }
  if (look.hair === 11) M.bar([[0, helmet ? -0.07 : 0.055, -0.1], [0, helmet ? -0.09 : 0.06, -0.142], [0.004, -0.06, -0.162], [-0.004, -0.15, -0.15], [0.003, -0.235, -0.148]], (t) => 0.004 + 0.023 * Math.sin(Math.min(1, 0.12 + t * 0.9) * Math.PI) ** 0.7, { rows: hi ? 26 : 10, cols: hi ? 14 : 7, color: (i, j) => hair.clone().multiplyScalar(0.8 + 0.35 * ((j * 5) % 4) / 3) });
  if (look.hair === 6) {
    const rnd = (i) => ((Math.sin(i * 91.7) * 4375.5) % 1 + 1) % 1;
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (0.5 + (i % 13) / 12), low = i < 13, r = low ? 0.092 : 0.1, len = (low ? 0.15 : 0.12) + rnd(i) * 0.045, x = Math.sin(a) * r, z = Math.cos(a) * r * 1.12;
      M.bar([[x * 0.92, low ? 0.0 : 0.03, z * 0.92], [x * 1.12, -0.045, z * 1.1], [x * 1.13, -0.05 - len * 0.55, z * 1.12], [x * (1.06 + rnd(i + 3) * 0.12), -0.05 - len, z * 1.1]], (t) => (t > 0.96 ? 0.003 : 0.0088 + 0.0012 * Math.sin(t * 40)), { rows: hi ? 16 : 7, cols: hi ? 7 : 5, color: (k) => hair.clone().multiplyScalar(k % 2 ? 0.8 : 1.15) });
    }
  }
  if (!helmet) {
    const curl = (x, y, z) => Math.sin(x * 300 + y * 60) * Math.sin(y * 280) * Math.sin(z * 290 + x * 40);
    if (look.hair === 1) shell(line, 0.0022, hair, { fade: 0.016, rough: 0.0006 });
    if (look.hair === 2) shell(line, (x, y, z) => 0.005 + 0.013 * ss(y, 0.03, 0.1) + 0.004 * ss(z, 0.02, 0.08) + 0.0016 * Math.sin(x * 420 + z * 60), hair, { fade: 0.018, tint: 0.28 });
    if (look.hair === 3) shell(line, (x, y, z) => 0.012 + 0.01 * ss(y, 0.02, 0.1) + 0.0055 * curl(x, y, z), hair, { fade: 0.014, tint: 0.45 });
    if (look.hair === 4) {
      // a round afro, tucked into the head around the face and neck
      const k = hi ? 44 : 18;
      M.grid(k, k * 2, (i, j) => {
        const t = (i / k) * Math.PI, a = (j / (k * 2)) * Math.PI * 2, x = Math.sin(t) * Math.sin(a), y = Math.cos(t), z = Math.sin(t) * Math.cos(a);
        const n = Math.sin(x * 23 + y * 9) * Math.sin(y * 21 - z * 8) * Math.sin(z * 24 + x * 7) + 0.6 * Math.sin(x * 47) * Math.sin(y * 45 + x * 20) * Math.sin(z * 49);
        const py = 0.045 + y * 0.15, pz = -0.014 + z * 0.15;
        const show = (1 - (1 - ss(py, 0.045, 0.135)) * ss(pz, -0.025, 0.07)) * ss(py, -0.1, -0.03);
        const r = 0.07 + 0.083 * show + 0.0045 * n * show;
        return [x * r, 0.045 + y * r, -0.014 + z * r];
      }, { m: up, color: (i, j) => hair.clone().multiplyScalar(0.82 + 0.3 * Math.abs(Math.sin(i * 12.9 + j * 78.2) * 43.7 % 1)) });
    }
    if (look.hair === 8) shell(line, (x, y, z) => 0.0014 + (0.0155 + 0.0025 * curl(x, y, z)) * ss(y, 0.05, 0.088), hair, { fade: 0.016, tint: 0.3 });
    if (look.hair === 9) shell(line, (x, y, z) => 0.0055 + 0.009 * ss(y, 0.05, 0.11) + 0.0013 * Math.sin(x * 620), hair, { fade: 0.014, tint: 0.12 });
    if (look.hair === 10 || look.hair === 11) shell(line, (x) => 0.0045 + 0.001 * Math.sin(x * 620), hair, { fade: 0.014, tint: 0.12 });
    if (look.hair === 10) M.ball(0, 0.118, -0.092, 0.036, 0.033, 0.036, { rows: hi ? 16 : 7, cols: hi ? 26 : 10, m: up, color: (i, j) => hair.clone().multiplyScalar(0.8 + 0.35 * Math.abs(Math.sin(i * 0.9 + j * 0.5))) });
    if (look.hair === 12) {
      // braids from the hairline over the head to the neck
      shell(line, 0.0012, mix(hair, skin, 0.3), { fade: 0.012, tint: 0.2 });
      for (let k = -4; k <= 4; k++) {
        const a = k * 0.345, from = 0.4 + Math.abs(k) * 0.19, pts = [];
        for (let i = 0; i <= 9; i++) {
          const t = from + (2.75 - from) * (i / 9), r = Math.sin(t);
          pts.push([Math.sin(a) * r * 0.088, 0.045 + Math.cos(a) * r * 0.091, Math.cos(t) * (t < Math.PI / 2 ? 0.1 : 0.109)]);
        }
        pts.push([Math.sin(a) * 0.045, -0.02, -0.1], [Math.sin(a) * 0.05, -0.062, -0.092]);
        M.bar(pts, (t) => (t > 0.98 ? 0.002 : 0.0082 + 0.0016 * Math.sin(t * 150)), { rows: hi ? 90 : 14, cols: hi ? 8 : 5, m: up, color: (i) => hair.clone().multiplyScalar(i % 4 < 2 ? 0.75 : 1.2) });
      }
    }
    if (look.hair === 13) shell(line, (x, y, z) => 0.006 + 0.014 * ss(y, 0.03, 0.1) + 0.0016 * Math.sin(x * 420 + z * 60), hair, { fade: 0.018, tint: 0.28 });
    if (look.hair === 14) shell(line, (x, y, z) => { // up to a level top
      const v = Math.max(0.03, y - 0.012), l = Math.hypot(x, v, z);
      const sides = l * (1 / Math.max(0.01, Math.hypot(x / 0.093, z / 0.114)) - 1);
      return 0.002 + Math.max(0, Math.min(0.06, (0.162 - y) * l / v, sides)) * ss(y, 0.05, 0.08) + 0.0012 * curl(x, y, z);
    }, hair, { fade: 0.014, tint: 0.35 });
    if (look.hair === 5) shell(line, (x) => 0.012 - 0.005 * G(x, 0.006) + 0.0014 * Math.sin(x * 500), hair, { fade: 0.014, tint: 0.2 });
    if (look.hair === 6) shell(line, (x, y, z) => 0.009 + 0.004 * Math.abs(Math.sin(Math.atan2(x, z) * 8)), hair, { fade: 0.012, tint: 0.4 });
    if (look.hair === 7) shell(line, (x, y, z) => 0.0018 + (0.044 + 0.004 * Math.sin(y * 260 + z * 260)) * (1 - ss(Math.abs(x), 0.009, 0.021)) * ss(y, 0.0, 0.05), hair, { fade: 0.014, tint: 0.3 });
  }
  return M.build();
}
