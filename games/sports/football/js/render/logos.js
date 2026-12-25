// Team logos: a mascot or emblem, either on a badge in the team's colors or
// on its own with a sticker outline. Every logo is built from these fixed
// shapes and emblems (plus the team's own checked name and abbreviation), so
// custom logos can't show anything inappropriate.

export const SHAPES = [
  { id: "none", name: "Mascot only" },
  { id: "seal", name: "Seal" },
  { id: "circle", name: "Roundel" },
  { id: "shield", name: "Shield" },
  { id: "hex", name: "Hexagon" },
  { id: "diamond", name: "Diamond" },
];

// ------------------------------------------------------------------ drawing helpers
// Emblems draw in a 100 x 100 box centered on (0, 0), y pointing down.
// Colors: C.a body, C.b shade, C.l light, C.c accent, C.k dark (eyes, noses).
const TAU = Math.PI * 2;
function poly(g, pts, color) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  if (color) { g.fillStyle = color; g.fill(); }
}
// Right half from the top center down to the bottom center, mirrored into a whole outline.
function mirror(pts) {
  return pts.concat(pts.slice().reverse().filter(([x]) => x !== 0).map(([x, y]) => [-x, y]));
}
const sym = (g, pts, color) => poly(g, mirror(pts), color);
const flip = (pts, s) => pts.map(([x, y]) => [x * s, y]);
function both(fn) { fn(1); fn(-1); }
function circle(g, x, y, r, color) { g.beginPath(); g.arc(x, y, r, 0, TAU); if (color) g.fillStyle = color; g.fill(); }
function ell(g, x, y, rx, ry, rot, color) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); if (color) g.fillStyle = color; g.fill(); }
function path(g, d, color) { if (color) g.fillStyle = color; g.fill(new Path2D(d)); }
function line(g, d, color, w, dash) {
  g.save();
  g.strokeStyle = color; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round";
  if (dash) g.setLineDash(dash);
  g.stroke(new Path2D(d));
  g.restore();
}
// Punch a hole through everything drawn so far.
function cut(g, fn) { g.save(); g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000"; g.strokeStyle = "#000"; fn(); g.restore(); }
function star(g, n, outer, inner, x = 0, y = 0, rot = -Math.PI / 2, color) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = rot + (i * Math.PI) / n;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.closePath();
  if (color) g.fillStyle = color;
  g.fill();
}
const sparkle = (g, x, y, r, color) => star(g, 4, r, r * 0.3, x, y, 0, color);

// ------------------------------------------------------------------ emblems
export const EMBLEMS = [
  // ---- the league's mascots
  { id: "wheel", name: "Ship's Wheel", draw(g, C) {
    // wheel behind, anchor in front
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8 + TAU / 16;
      line(g, `M${Math.cos(a) * 8} ${Math.sin(a) * 8}L${Math.cos(a) * 42} ${Math.sin(a) * 42}`, C.c, 5);
      ell(g, Math.cos(a) * 44, Math.sin(a) * 44, 5.5, 5.5, 0, C.c);
    }
    g.beginPath(); g.arc(0, 0, 30, 0, TAU); g.lineWidth = 8; g.strokeStyle = C.c; g.stroke();
    g.beginPath(); g.arc(0, 0, 30, 0, TAU); g.lineWidth = 2; g.strokeStyle = C.b; g.stroke();
    const anchor = (color, w) => {
      line(g, "M0 -30L0 38", color, 8 + w);
      line(g, "M-17 -20L17 -20", color, 7 + w);
      g.beginPath(); g.arc(0, -36, 6, 0, TAU); g.lineWidth = 5 + w; g.strokeStyle = color; g.stroke();
      line(g, "M-32 12Q-27 40 0 40Q27 40 32 12", color, 8 + w);
      for (const s of [1, -1]) {
        g.save(); g.lineJoin = "round"; g.lineWidth = w; g.strokeStyle = color;
        poly(g, flip([[30, 2], [40, 20], [22, 17]], s), color); if (w) g.stroke();
        g.restore();
      }
    };
    anchor(C.k, 5);
    anchor(C.a, 0);
    line(g, "M-2 -28L-2 30", C.l, 2);
  } },
  { id: "summit", name: "Summit", draw(g, C) {
    // rising sun behind two ranges, a planted flag on the top peak and a trail up the face
    g.save(); g.beginPath(); g.rect(-50, -50, 100, 70); g.clip();
    circle(g, 4, 8, 34, C.c);
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + (i + 0.5) * (Math.PI / 9);
      line(g, `M${4 + Math.cos(a) * 38} ${8 + Math.sin(a) * 38}L${4 + Math.cos(a) * 46} ${8 + Math.sin(a) * 46}`, C.c, 3);
    }
    g.restore();
    poly(g, [[-50, 40], [-30, -2], [-20, 8], [-4, -14], [12, 4], [30, -10], [50, 40]], C.b);
    const peak = [[-46, 42], [-6, -34], [8, -16], [18, -24], [46, 42]];
    poly(g, peak, C.a);
    g.save(); poly(g, peak); g.clip();
    poly(g, [[-6, -34], [8, -16], [18, -24], [46, 42], [16, 42], [2, -6]], C.b);
    poly(g, [[-6, -34], [5, -20], [-1, -21], [-5, -13], [-10, -21], [-17, -15]], C.l);
    poly(g, [[18, -24], [26, -10], [21, -13], [17, -7], [13, -14]], C.l);
    line(g, "M-30 42L-12 28L-22 18L-8 6L-14 -6", C.l, 1.8, [3, 3]);
    g.restore();
    line(g, "M-6 -34L-6 -50", C.k, 2.2);
    poly(g, [[-6, -50], [9, -46], [-6, -42]], C.c);
  } },
  { id: "hound", name: "Hound", draw(g, C) {
    const head = [[-8, -38], [10, -36], [22, -29], [40, -22], [49, -14], [50, -3], [43, 6], [32, 13], [20, 15], [17, 30], [22, 48], [-28, 48], [-33, 22], [-28, -16]];
    poly(g, head, C.a);
    // snout highlight and a studded collar
    poly(g, [[22, -29], [40, -22], [49, -14], [44, -8], [28, -14], [18, -22]], C.l);
    g.save(); poly(g, head); g.clip();
    poly(g, [[-36, 30], [20, 26], [22, 38], [-36, 42]], C.c);
    for (let i = 0; i < 5; i++) circle(g, -26 + i * 11, 34.5 - i * 0.8, 2.2, C.l);
    g.restore();
    // long droopy ear
    poly(g, [[-12, -33], [0, -31], [5, -12], [4, 16], [-4, 26], [-15, 21], [-21, -4]], C.b);
    line(g, "M-6 -24Q-2 0 -6 20", C.k, 1.6);
    // eye, brow, nose, mouth
    poly(g, [[13, -22], [24, -25], [22, -19], [15, -18]], C.k);
    poly(g, [[10, -28], [26, -31], [26, -27], [12, -25]], C.b);
    ell(g, 47, -11, 5, 4.5, 0.3, C.k);
    line(g, "M49 0Q40 6 29 5", C.k, 2.5);
  } },
  { id: "wolf", name: "Wolf", draw(g, C) {
    sym(g, [[0, -24], [9, -26], [28, -50], [34, -30], [36, -14], [49, -8], [41, 0], [50, 13], [36, 15], [33, 27], [16, 37], [8, 48], [0, 48]], C.a);
    both((s) => {
      poly(g, flip([[12, -25], [27, -44], [31, -22]], s), C.b);
      poly(g, flip([[20, -6], [36, -14], [49, -8], [41, 0], [50, 13], [36, 15], [26, 8]], s), C.b);
      poly(g, flip([[7, -8], [22, -14], [19, -4], [10, -3]], s), C.c);
      poly(g, flip([[12, -7], [17, -9], [15, -4]], s), C.k);
      poly(g, flip([[5, -12], [25, -20], [24, -15], [7, -8]], s), C.k);
    });
    sym(g, [[0, -2], [7, 2], [13, 22], [15, 34], [8, 44], [0, 46]], C.l);
    sym(g, [[0, -24], [6, -24], [2, -6], [0, -3]], C.b);
    sym(g, [[0, 24], [7, 23], [6, 28], [0, 32]], C.k);
    line(g, "M0 32L0 37M-7 40Q0 36 7 40", C.k, 2);
  } },
  { id: "stallion", name: "Stallion", draw(g, C) {
    poly(g, [[-4, -36], [-22, -42], [-16, -31], [-38, -31], [-25, -21], [-46, -13], [-31, -6], [-48, 9], [-33, 12], [-45, 29], [-31, 30], [-38, 48], [-18, 48], [-20, 0], [-12, -24]], C.b);
    const head = [[-2, -53], [6, -37], [16, -31], [30, -11], [42, 5], [48, 13], [46, 23], [36, 26], [28, 30], [16, 22], [6, 26], [2, 48], [-26, 48], [-24, 12], [-16, -18], [-8, -35]];
    poly(g, head, C.a);
    poly(g, [[-1, -47], [3, -39], [-4, -37]], C.b);
    poly(g, [[10, -31], [16, -29], [41, 8], [43, 17], [36, 14]], C.l);
    g.beginPath(); g.arc(13, 8, 12, 0.15 * Math.PI, 1.25 * Math.PI); g.lineWidth = 2.4; g.strokeStyle = C.b; g.stroke();
    poly(g, [[12, -17], [23, -20], [20, -13], [14, -13]], C.k);
    poly(g, [[9, -22], [24, -26], [24, -22], [11, -19]], C.b);
    ell(g, 42, 13, 2.5, 4, 0.4, C.k);
    line(g, "M46 22L36 22", C.k, 2);
    // mane strands
    line(g, "M-14 -22Q-24 -4 -26 20M-8 -30Q-28 -20 -36 -4", C.k, 1.4);
  } },
  { id: "ram", name: "Bighorn", draw(g, C) {
    both((s) => {
      const d = `M${9 * s} -28C${23 * s} -48 ${50 * s} -40 ${48 * s} -14C${46 * s} 8 ${26 * s} 14 ${22 * s} 0C${20 * s} -9 ${29 * s} -14 ${34 * s} -7`;
      line(g, d, C.l, 14);
      line(g, d, C.b, 14, [2, 5]);
    });
    sym(g, [[0, -36], [10, -35], [17, -24], [19, -4], [16, 16], [12, 32], [8, 44], [0, 47]], C.a);
    both((s) => {
      poly(g, flip([[17, -24], [19, -4], [16, 16], [10, 4]], s), C.b);
      poly(g, flip([[6, -8], [17, -12], [15, -4]], s), C.c);
      poly(g, flip([[10, -8], [13, -9], [12, -5]], s), C.k);
      poly(g, flip([[4, -13], [19, -19], [19, -15], [6, -10]], s), C.k);
    });
    sym(g, [[0, -36], [6, -35], [0, -20]], C.b);
    sym(g, [[0, 8], [4, 10], [7, 28], [0, 30]], C.b);
    ell(g, 0, 39, 10, 8.5, 0, C.l);
    ell(g, 4, 38, 1.8, 3, 0.3, C.k); ell(g, -4, 38, 1.8, 3, -0.3, C.k);
  } },
  { id: "bear", name: "Grizzly", draw(g, C) {
    both((s) => { circle(g, 28 * s, -30, 12, C.a); circle(g, 28 * s, -30, 6, C.b); });
    sym(g, [[0, -37], [16, -36], [30, -25], [38, -9], [41, 7], [35, 24], [22, 38], [0, 46]], C.a);
    both((s) => {
      poly(g, flip([[28, -6], [41, 7], [35, 24], [24, 31], [24, 12]], s), C.b);
      circle(g, 14 * s, -5, 3.6, C.k);
      circle(g, 13 * s, -6.2, 1.1, C.l);
      poly(g, flip([[5, -11], [23, -18], [23, -13], [7, -8]], s), C.k);
    });
    sym(g, [[0, -37], [8, -36], [4, -22], [0, -18]], C.b);
    ell(g, 0, 24, 17, 14, 0, C.l);
    ell(g, 0, 15, 9, 6, 0, C.k);
    line(g, "M0 20L0 28M0 28Q-6 33 -11 29M0 28Q6 33 11 29", C.k, 2.4);
  } },
  { id: "scorpion", name: "Scorpion", draw(g, C) {
    const segs = [[0, 22, 8], [6, 32, 7.6], [16, 40, 7.2], [28, 40, 6.8], [37, 32, 6.2], [41, 20, 5.8], [40, 8, 5.4]];
    for (const [x, y, r] of segs) { circle(g, x, y, r, C.a); g.beginPath(); g.arc(x, y, r, 0, TAU); g.lineWidth = 1.4; g.strokeStyle = C.b; g.stroke(); }
    path(g, "M43 6C48 -6 40 -16 28 -15C35 -9 36 -3 34 4Z", C.c);
    both((s) => {
      for (let i = 0; i < 4; i++) line(g, `M${8 * s} ${2 + i * 5}L${22 * s} ${-2 + i * 8}L${27 * s} ${7 + i * 9}`, C.b, 3);
      poly(g, flip([[6, -6], [16, -15], [22, -25], [29, -22], [22, -9], [10, 0]], s), C.a);
      ell(g, 26 * s, -35, 9, 14, 0.35 * s, C.a);
      cut(g, () => poly(g, flip([[25, -31], [19, -52], [31, -52]], s)));
      ell(g, 27 * s, -33, 4, 7, 0.35 * s, C.b);
    });
    ell(g, 0, 23, 9, 5, 0, C.a); ell(g, 0, 16, 10.5, 6, 0, C.a); ell(g, 0, 8, 12, 7, 0, C.a);
    line(g, "M-9 12.5L9 12.5M-8 19.5L8 19.5", C.b, 1.5);
    ell(g, 0, -4, 11, 12, 0, C.a);
    ell(g, 0, -4, 5, 8, 0, C.b);
    circle(g, -3, -10, 1.9, C.k); circle(g, 3, -10, 1.9, C.k);
  } },
  { id: "orca", name: "Orca", draw(g, C) {
    line(g, "M-46 42C-30 32-14 32 0 40C14 48 30 48 46 38", C.c, 5);
    const body = "M48 -12C40 -30 8 -34 -10 -24C-24 -16 -33 -2 -37 14L-49 6L-45 24L-50 38L-35 30C-28 22 -20 8 -6 2C10 -4 30 -2 48 -12Z";
    path(g, body, C.a);
    path(g, "M2 -28C-2 -42 -8 -50 -14 -52C-10 -40 -12 -30 -16 -20Z", C.a);
    g.save(); g.clip(new Path2D(body));
    path(g, "M48 -12C30 -2 10 -4 -6 2C-16 6 -24 14 -30 24L-40 40L-20 40C-14 18 0 8 20 6C34 4 44 0 52 -8Z", C.l);
    path(g, "M-4 -28C-14 -24 -20 -18 -22 -12C-14 -16 -6 -18 2 -18Z", C.b);
    g.restore();
    ell(g, 26, -18, 7, 3, -0.25, C.l);
    circle(g, 34, -17, 1.8, C.k);
    path(g, "M12 -6C10 4 4 12 -4 16C2 6 2 0 0 -2Z", C.a);
    line(g, "M48 -12Q42 -9 37 -9", C.k, 1.6);
  } },
  { id: "fish", name: "Barracuda", draw(g, C) {
    g.save(); g.rotate(-0.3);
    line(g, "M-50 -10L-60 -10M-50 0L-64 0M-50 10L-60 10", C.c, 3);
    poly(g, [[-4, -13], [-14, -26], [-19, -12]], C.b);
    poly(g, [[-26, -9], [-33, -19], [-33, -7]], C.b);
    const body = [[50, -8], [32, -14], [14, -16], [-20, -12], [-36, -5], [-50, -21], [-43, 0], [-50, 21], [-36, 5], [-12, 11], [20, 10], [48, 4], [28, -2]];
    poly(g, body, C.a);
    g.save(); poly(g, body); g.clip();
    for (let i = 0; i < 4; i++) poly(g, [[14 - i * 11, -16], [8 - i * 11, -16], [2 - i * 11, -2], [8 - i * 11, -2]], C.b);
    poly(g, [[48, 4], [20, 10], [-12, 11], [-36, 5], [-30, 3], [0, 4], [30, 2]], C.l);
    g.restore();
    for (let i = 0; i < 4; i++) { const x = 46 - i * 4.5; poly(g, [[x, -7 + i * 1.3], [x - 2.5, -6.5 + i * 1.3], [x - 1.5, -2.5 + i * 1.2]], C.l); }
    for (let i = 0; i < 3; i++) { const x = 44 - i * 4.5; poly(g, [[x, 3.5 - i * 1.2], [x - 2.5, 3 - i * 1.2], [x - 1.5, -0.5 - i * 1.1]], C.l); }
    poly(g, [[6, 6], [-4, 16], [-2, 6]], C.b);
    circle(g, 31, -9, 3.6, C.l); circle(g, 31.6, -9, 2, C.k);
    g.restore();
  } },
  { id: "snake", name: "Rattlesnake", draw(g, C) {
    const body = "M4 -12C-34 -6 -38 22 -12 26C12 30 24 20 34 34";
    line(g, body, C.l, 16);
    line(g, body, C.a, 12);
    line(g, body, C.b, 6, [3, 5]);
    for (let i = 0; i < 4; i++) ell(g, 37 + i * 3, 38 + i * 4, 4.5 - i * 0.5, 3.4 - i * 0.3, 0.9, i % 2 ? C.b : C.l);
    // forked tongue, then the head with an open mouth
    line(g, "M38 -9L52 -6M52 -6L56 -10M52 -6L56 -2", C.c, 2);
    poly(g, [[44, -20], [24, -32], [4, -29], [-4, -16], [6, -8], [18, -12]], C.a);
    poly(g, [[18, -9], [40, -2], [38, 3], [16, 5], [2, -2]], C.a);
    poly(g, [[34, -19], [36, -10], [32, -18]], C.l);
    poly(g, [[24, -15], [26, -6], [22, -14]], C.l);
    poly(g, [[44, -20], [24, -32], [12, -31], [26, -24]], C.b);
    ell(g, 26, -23, 4.5, 3.2, -0.3, C.c);
    ell(g, 26, -23, 1.1, 2.8, -0.3, C.k);
    poly(g, [[18, -29], [34, -25], [32, -23], [20, -26]], C.k);
  } },
  { id: "comet", name: "Comet", draw(g, C) {
    path(g, "M2 -27Q-30 -14 -48 22Q-20 0 14 -12Z", C.c);
    path(g, "M10 -6Q-14 16 -24 48Q-2 20 28 -1Z", C.b);
    path(g, "M5 -31Q-20 -4 -44 44Q-6 12 31 -5Z", C.a);
    circle(g, 18, -18, 18, C.a);
    g.beginPath(); g.arc(18, -18, 12, -2.4, -0.6); g.lineWidth = 3.5; g.strokeStyle = C.l; g.lineCap = "round"; g.stroke();
    sparkle(g, -32, -30, 9, C.l); sparkle(g, 36, 34, 7, C.l); sparkle(g, -6, -44, 4.5, C.l);
  } },
  { id: "derrick", name: "Derrick", draw(g, C) {
    line(g, "M-24 44L-7 -32L7 -32L24 44M-19 14L19 14M-14 -10L14 -10M-19 14L14 -10M19 14L-14 -10M-24 44L19 14M24 44L-19 14", C.a, 6.5);
    line(g, "M-38 45L38 45", C.b, 7);
    star(g, 5, 15, 6.2, 0, -38, -Math.PI / 2, C.c);
    star(g, 5, 8, 3.3, 0, -38, -Math.PI / 2, C.l);
  } },
  // ---- more emblems for custom teams
  { id: "clover", name: "Clover", draw(g, C) {
    for (const deg of [-90, 30, 150]) {
      const a = (deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
      for (const s of [-1, 1]) circle(g, ca * 20 + px * s * 9, sa * 20 + py * s * 9 - 6, 13, C.a);
      g.beginPath(); g.moveTo(0, -6); g.lineTo(ca * 30 + px * 15, sa * 30 + py * 15 - 6); g.lineTo(ca * 30 - px * 15, sa * 30 - py * 15 - 6); g.fill();
      line(g, `M0 -6L${ca * 26} ${sa * 26 - 6}`, C.b, 2);
    }
    line(g, "M2 10Q6 30 18 44", C.a, 7);
  } },
  { id: "paw", name: "Paw", draw(g, C) {
    ell(g, 0, 18, 23, 19, 0, C.a);
    for (const [x, y, r] of [[-30, -6, 10], [-12, -26, 11], [12, -26, 11], [30, -6, 10]]) ell(g, x, y, r * 0.86, r * 1.12, x * 0.012, C.a);
    ell(g, 0, 22, 14, 10, 0, C.b);
  } },
  { id: "gear", name: "Gear", draw(g, C) {
    const n = 10, w = TAU / n;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a0 = i * w;
      for (const [k, r] of [[-0.22, 44], [0.22, 44], [0.32, 34], [0.68, 34]]) g.lineTo(Math.cos(a0 + w * k) * r, Math.sin(a0 + w * k) * r);
    }
    g.closePath(); g.fillStyle = C.a; g.fill();
    g.beginPath(); g.arc(0, 0, 25, 0, TAU); g.lineWidth = 3; g.strokeStyle = C.b; g.stroke();
    cut(g, () => circle(g, 0, 0, 14));
  } },
  { id: "badge", name: "Lawman Star", draw(g, C) {
    star(g, 6, 44, 24, 0, 0, -Math.PI / 2, C.a);
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 3; circle(g, Math.cos(a) * 44, Math.sin(a) * 44, 6.5, C.a); }
    circle(g, 0, 0, 14, C.b);
    star(g, 5, 11, 4.6, 0, 0, -Math.PI / 2, C.l);
  } },
  { id: "pine", name: "Pine", draw(g, C) {
    poly(g, [[0, -48], [20, -16], [10, -16], [28, 10], [14, 10], [34, 34], [-34, 34], [-14, 10], [-28, 10], [-10, -16], [-20, -16]], C.a);
    poly(g, [[0, -48], [20, -16], [10, -16], [28, 10], [14, 10], [34, 34], [0, 34]], C.b);
    g.fillStyle = C.k; g.fillRect(-6, 34, 12, 12);
  } },
  { id: "flame", name: "Flame", draw(g, C) {
    path(g, "M0 48C-24 48-38 32-38 12-38-10-20-22-14-46-2-36 4-24 2-12 10-18 14-28 14-38 32-24 38-6 38 12 38 32 24 48 0 48Z", C.a);
    path(g, "M0 44C-12 44-18 36-18 26-18 14-8 8-4-4 2 2 6 10 4 18 10 14 12 8 14 2 20 10 18 18 18 26 18 36 12 44 0 44Z", C.c);
    path(g, "M0 42C-6 42-9 38-9 33-9 27-4 24-2 18 1 22 3 26 2 30 5 28 7 26 8 24 10 28 9 32 9 35 9 39 6 42 0 42Z", C.l);
  } },
  { id: "crown", name: "Crown", draw(g, C) {
    poly(g, [[-40, 26], [-46, -24], [-22, -2], [0, -36], [22, -2], [46, -24], [40, 26]], C.a);
    g.fillStyle = C.a; g.fillRect(-40, 31, 80, 9);
    circle(g, -46, -28, 6, C.l); circle(g, 0, -40, 6, C.l); circle(g, 46, -28, 6, C.l);
    for (const x of [-22, 0, 22]) poly(g, [[x, 8], [x + 5, 14], [x, 20], [x - 5, 14]], C.c);
  } },
  { id: "anchor", name: "Anchor", draw(g, C) {
    g.beginPath(); g.arc(0, -36, 8, 0, TAU); g.lineWidth = 8; g.strokeStyle = C.a; g.stroke();
    line(g, "M0 -28L0 42M-20 -14L20 -14M-38 12Q-30 42 0 42Q30 42 38 12", C.a, 8);
    poly(g, [[-38, 4], [-46, 18], [-30, 16]], C.a); poly(g, [[38, 4], [46, 18], [30, 16]], C.a);
    line(g, "M-2 -26L-2 38", C.l, 2);
  } },
  { id: "mountain", name: "Peaks", draw(g, C) {
    poly(g, [[-48, 38], [-14, -24], [2, 2], [18, -36], [48, 38]], C.a);
    poly(g, [[18, -36], [48, 38], [26, 38], [14, 0]], C.b);
    poly(g, [[18, -36], [29, -8], [22, -14], [16, -4], [10, -12], [6, -6]], C.l);
    poly(g, [[-14, -24], [-5, -8], [-10, -12], [-15, -4], [-20, -10]], C.l);
  } },
  { id: "bolt", name: "Bolt", draw(g, C) {
    poly(g, [[10, -48], [-30, 6], [-4, 6], [-14, 48], [30, -10], [4, -10]], C.a);
    poly(g, [[10, -48], [-4, 6], [-14, 48], [4, -10]], C.b);
  } },
  { id: "star", name: "Star", draw(g, C) {
    star(g, 5, 46, 19, 0, 0, -Math.PI / 2, C.a);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * TAU) / 5, b = a + Math.PI / 5;
      poly(g, [[0, 0], [Math.cos(a) * 46, Math.sin(a) * 46], [Math.cos(b) * 19, Math.sin(b) * 19]], C.b);
    }
  } },
  { id: "wings", name: "Wing", draw(g, C) {
    path(g, "M-44 30C-30 6-8-14 34-40 28-28 22-24 14-20 26-22 34-24 42-24 34-12 24-6 12-4 22-2 30-2 38 0 28 12 16 16 2 16 12 20 20 22 26 26 10 34-8 36-24 32-32 30-38 30-44 30Z", C.a);
    line(g, "M-30 26C-14 10 6-6 28-30M-20 28C0 18 16 10 30 0", C.b, 2);
  } },
  { id: "bull", name: "Bull", draw(g, C) {
    path(g, "M-48-34C-46-10-30 0-18-2L-16 18C-16 34-8 44 0 44 8 44 16 34 16 18L18-2C30 0 46-10 48-34 40-20 28-14 18-16 12-26-12-26-18-16-28-14-40-20-48-34Z", C.a);
    path(g, "M-48-34C-46-10-30 0-18-2L-18-16C-28-14-40-20-48-34ZM48-34C46-10 30 0 18-2L18-16C28-14 40-20 48-34Z", C.l);
    ell(g, -8, 6, 4, 5, 0.3, C.k); ell(g, 8, 6, 4, 5, -0.3, C.k);
    ell(g, 0, 32, 11, 9, 0, C.b);
    circle(g, -5, 32, 2.6, C.k); circle(g, 5, 32, 2.6, C.k);
  } },
  { id: "tail", name: "Whale Tail", draw(g, C) {
    path(g, "M0 46C-6 24-5 6-3-6C-14-6-34-12-48-34-30-30-14-28 0-18 14-28 30-30 48-34 34-12 14-6 3-6 5 6 6 24 0 46Z", C.a);
    path(g, "M0-18C14-28 30-30 48-34 34-12 14-6 3-6Z", C.b);
  } },
  { id: "letters", name: "Letters", draw: null },
];

const EMBLEM_BY_ID = Object.fromEntries(EMBLEMS.map((e) => [e.id, e]));

// Built-in look for each league club (custom teams carry their own `logo`).
export const DEFAULT_LOGOS = {
  BOS: { shape: "seal", emblem: "wheel" },
  CHI: { shape: "shield", emblem: "hound" },
  DET: { shape: "none", emblem: "wolf" },
  NSH: { shape: "none", emblem: "stallion" },
  MIA: { shape: "circle", emblem: "fish" },
  HOU: { shape: "shield", emblem: "derrick" },
  DEN: { shape: "shield", emblem: "summit" },
  LV: { shape: "diamond", emblem: "comet" },
  POR: { shape: "hex", emblem: "bear" },
  SA: { shape: "none", emblem: "snake" },
  SEA: { shape: "seal", emblem: "orca" },
  PHX: { shape: "none", emblem: "scorpion" },
  // a picture logo that ships with the game (see BUILTIN_PREFIX)
  TWI: { shape: "none", emblem: "upload", url: "/games/sports/football/img/boca-twisters.png" },
  ATL: { shape: "shield", emblem: "flame" },
  KC: { shape: "circle", emblem: "bolt" },
  SD: { shape: "seal", emblem: "crown" },
};

// ------------------------------------------------------------------ uploaded logos
// Custom teams can use a picture uploaded to Cloudinary (see logo-upload.js).
const UPLOAD_PREFIX = "https://res.cloudinary.com/u5bvfdsm/image/upload/";
export function isUploadedLogoUrl(url) {
  return typeof url === "string" && url.length < 400 && url.startsWith(UPLOAD_PREFIX) && !/[\s"'<>\\]/.test(url);
}
// Clubs' own picture logos, served with the game.
const BUILTIN_PREFIX = "/games/sports/football/img/";
export const isBuiltinLogoUrl = (url) => typeof url === "string" && url.startsWith(BUILTIN_PREFIX) && /^[\w/.-]+\.png$/.test(url);
export const BUILTIN_LOGO_URLS = Object.values(DEFAULT_LOGOS).filter((l) => isBuiltinLogoUrl(l.url)).map((l) => l.url);

const images = new Map(); // url -> { img, ready, promise }
// Starts loading an uploaded (or built-in) logo; resolves (true if it loaded) when done.
export function loadLogoImage(url) {
  if (!isUploadedLogoUrl(url) && !isBuiltinLogoUrl(url)) return Promise.resolve(false);
  let e = images.get(url);
  if (!e) {
    const img = new Image();
    img.crossOrigin = "anonymous"; // so canvases that draw it can still be used as textures
    e = { img, ready: false };
    e.promise = new Promise((res) => {
      img.onload = () => { e.ready = true; res(true); };
      img.onerror = () => { images.delete(url); res(false); };
    });
    img.src = url;
    images.set(url, e);
  }
  return e.promise;
}
export const logoImageReady = (url) => !!images.get(url)?.ready;

export function logoOf(team) {
  const l = team.logo || DEFAULT_LOGOS[team.id] || {};
  const shape = SHAPES.some((s) => s.id === l.shape) ? l.shape : "circle";
  if (l.emblem === "upload" && (isUploadedLogoUrl(l.url) || (!team.logo && isBuiltinLogoUrl(l.url)))) return { shape, emblem: "upload", url: l.url };
  return { shape, emblem: EMBLEM_BY_ID[l.emblem] ? l.emblem : "letters" };
}

// ------------------------------------------------------------------ colors
function hexToRgb(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c || "");
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
function lum(c) {
  const [r, g, b] = hexToRgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
const away = (c, from, min) => (contrast(c, from) >= min ? c : lum(from) > 0.35 ? "#15171b" : "#f4f4f4");

// Emblem colors for a team. On a badge the emblem takes the second color;
// as a mascot on its own it takes the main color.
function palette(team, onBadge) {
  const P = team.primary, S2 = team.secondary, A = team.accent || "#ffffff";
  const a = onBadge ? away(S2, P, 1.8) : P;
  const dark = lum(a) < 0.06;
  const C = { a };
  C.b = dark ? mix(a, onBadge ? P : S2, 0.3) : mix(a, "#000000", 0.28);
  C.l = onBadge ? mix(a, "#ffffff", 0.6) : away(S2, a, 1.6);
  if (contrast(C.l, a) < 1.25) C.l = lum(a) > 0.5 ? mix(a, "#000000", 0.45) : mix(a, "#ffffff", 0.7);
  C.k = away(mix(onBadge ? P : a, "#000000", 0.6), a, 2.4);
  C.c = contrast(A, a) >= 1.5 ? A : C.l;
  return C;
}

// ------------------------------------------------------------------ badges
function shapePath(g, shape, r) {
  g.beginPath();
  if (shape === "shield") {
    g.moveTo(-r * 0.86, -r * 0.9);
    g.quadraticCurveTo(0, -r * 1.06, r * 0.86, -r * 0.9);
    g.lineTo(r * 0.86, -r * 0.1);
    g.bezierCurveTo(r * 0.86, r * 0.5, r * 0.4, r * 0.82, 0, r);
    g.bezierCurveTo(-r * 0.4, r * 0.82, -r * 0.86, r * 0.5, -r * 0.86, -r * 0.1);
    g.closePath();
  } else if (shape === "hex") {
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 3; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath();
  } else if (shape === "diamond") {
    // rounded corners; start mid-edge so the outline has no seam at a corner
    const k = r * 0.11;
    const pts = [[0, -r], [r, 0], [0, r], [-r, 0]];
    g.moveTo(r / 2, -r / 2);
    for (let i = 1; i <= 4; i++) {
      const [x, y] = pts[i % 4];
      g.arcTo(x, y, pts[(i + 1) % 4][0], pts[(i + 1) % 4][1], k);
    }
    g.closePath();
  } else {
    g.arc(0, 0, r, 0, TAU);
  }
}

// Text set around a circle: along the top reading clockwise, or along the bottom reading left to right.
function arcText(g, text, R, size, top) {
  g.font = `900 ${size}px "Arial Black", Impact, sans-serif`;
  const gap = size * 0.12;
  const widths = [...text].map((ch) => g.measureText(ch).width + gap);
  let total = widths.reduce((s, w) => s + w, 0) / R;
  const max = Math.PI * 0.8;
  if (total > max) { const k = max / total; g.font = `900 ${size * k}px "Arial Black", Impact, sans-serif`; for (let i = 0; i < widths.length; i++) widths[i] *= k; total = max; }
  g.textAlign = "center"; g.textBaseline = "middle";
  let a = top ? -Math.PI / 2 - total / 2 : Math.PI / 2 + total / 2;
  [...text].forEach((ch, i) => {
    const half = widths[i] / 2 / R;
    a += top ? half : -half;
    g.save();
    g.translate(Math.cos(a) * R, Math.sin(a) * R);
    g.rotate(top ? a + Math.PI / 2 : a - Math.PI / 2);
    g.fillText(ch, 0, 0);
    g.restore();
    a += top ? half : -half;
  });
}

function drawBadge(g, shape, r, team, bg, fg, trim) {
  // drop shadow under the badge
  g.save();
  g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = r * 0.08; g.shadowOffsetY = r * 0.04;
  shapePath(g, shape === "seal" ? "circle" : shape, r);
  g.fillStyle = shape === "seal" ? mix(bg, "#000000", 0.35) : bg; g.fill();
  g.restore();
  if (shape === "seal") {
    g.beginPath(); g.arc(0, 0, r * 0.955, 0, TAU); g.lineWidth = r * 0.07; g.strokeStyle = fg; g.stroke();
    g.beginPath(); g.arc(0, 0, r * 0.66, 0, TAU); g.fillStyle = bg; g.fill();
    g.lineWidth = r * 0.04; g.strokeStyle = fg; g.stroke();
    g.beginPath(); g.arc(0, 0, r * 0.6, 0, TAU); g.lineWidth = r * 0.015; g.strokeStyle = trim; g.stroke();
    if (r >= 34) {
      g.fillStyle = fg;
      const size = r * 0.17;
      arcText(g, (team.city || "").toUpperCase(), r * 0.79, size, true);
      arcText(g, (team.name || "").toUpperCase(), r * 0.79, size, false);
      star(g, 5, r * 0.06, r * 0.025, -r * 0.79, 0, -Math.PI / 2, trim);
      star(g, 5, r * 0.06, r * 0.025, r * 0.79, 0, -Math.PI / 2, trim);
    }
  } else {
    shapePath(g, shape, r * 0.95);
    g.lineWidth = r * 0.1; g.strokeStyle = fg; g.lineJoin = "round"; g.stroke();
    shapePath(g, shape, r * 0.8);
    g.lineWidth = r * 0.035; g.strokeStyle = trim; g.stroke();
  }
  // soft highlight on the top half
  g.save();
  shapePath(g, shape === "seal" ? "circle" : shape, shape === "seal" ? r * 0.64 : r * 0.78); g.clip();
  const grad = g.createLinearGradient(0, -r, 0, r * 0.2);
  grad.addColorStop(0, "rgba(255,255,255,0.14)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(-r, -r, r * 2, r * 1.2);
  g.restore();
}

// ------------------------------------------------------------------ emblem with outline
function makeCanvas(w) {
  const c = document.createElement("canvas");
  c.width = c.height = w;
  return c;
}
function tinted(src, color) {
  const c = makeCanvas(src.width);
  const g = c.getContext("2d");
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}
function stamp(g, img, x, y, rad, steps = 20) {
  if (rad <= 0) { g.drawImage(img, x, y); return; }
  for (let i = 0; i < steps; i++) { const a = (i / steps) * TAU; g.drawImage(img, x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
}

function drawEmblem(g, E, C, unit, outlines) {
  const pad = 12;
  const W = Math.max(8, Math.ceil((100 + pad * 2) * unit));
  const e = makeCanvas(W);
  const eg = e.getContext("2d");
  eg.translate(W / 2, W / 2); eg.scale(unit, unit);
  eg.fillStyle = C.a; eg.strokeStyle = C.a;
  E.draw(eg, C);
  const o = -W / 2;
  // outlines from the outside in, each a tinted copy of the emblem stamped around a circle
  for (const { color, width, dy = 0 } of outlines) stamp(g, tinted(e, color), o, o + dy * unit, width * unit);
  g.drawImage(e, o, o);
}

// ------------------------------------------------------------------ main entry
// Draws the team's logo centered at (x, y) with radius r.
export function drawLogo(g, x, y, r, team, neon = false) {
  const { shape, emblem, url } = logoOf(team);
  const onBadge = shape !== "none";
  const bg = neon ? "#0b0d10" : team.primary;
  const fg = away(neon ? team.primary : team.secondary, bg, 1.8);
  const trim = team.accent && contrast(team.accent, bg) >= 1.4 ? team.accent : fg;
  g.save();
  g.translate(x, y);
  if (onBadge) drawBadge(g, shape, r, team, bg, fg, trim);
  const E = EMBLEM_BY_ID[emblem];
  const pic = url ? images.get(url) : null;
  if (pic && pic.ready) {
    const img = pic.img;
    const box = onBadge ? r * ({ seal: 0.98, diamond: 0.92, shield: 1.06, hex: 1.12, circle: 1.14 }[shape]) : r * 1.96;
    const k = Math.min(box / img.naturalWidth, box / img.naturalHeight);
    const w = img.naturalWidth * k, hh = img.naturalHeight * k;
    g.save();
    if (shape === "shield") g.translate(0, -r * 0.04);
    if (!onBadge) { g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = r * 0.06; g.shadowOffsetY = r * 0.03; }
    g.drawImage(img, -w / 2, -hh / 2, w, hh);
    g.restore();
  } else if (E && E.draw) {
    const C = palette(neon ? { ...team, secondary: team.primary, primary: "#0b0d10" } : team, onBadge);
    const scale = { none: 0.84, seal: 0.47, diamond: 0.52, shield: 0.56, hex: 0.58, circle: 0.6 }[shape];
    const unit = (r * scale) / 50;
    g.save();
    if (shape === "shield") g.translate(0, -r * 0.04);
    if (onBadge) {
      drawEmblem(g, E, C, unit, [{ color: "rgba(0,0,0,0.3)", width: 2.5, dy: 3 }, { color: mix(bg, "#000000", 0.45), width: 2.2 }]);
    } else {
      const edge = away(team.secondary, team.primary, 1.6);
      drawEmblem(g, E, C, unit, [
        { color: "rgba(0,0,0,0.35)", width: 7, dy: 3.5 },
        { color: "#0d0f12", width: 7 },
        { color: edge, width: 4.6 },
        { color: mix(team.primary, "#000000", 0.5), width: 1.6 },
      ]);
    }
    g.restore();
  } else {
    if (!onBadge) drawBadge(g, "circle", r, team, bg, fg, trim);
    const txt = team.abbr || team.id || "";
    const k = shape === "seal" ? 0.75 : 1;
    g.font = `900 ${Math.round(r * k * (txt.length > 3 ? 0.5 : txt.length > 2 ? 0.62 : 0.8))}px "Arial Black", Impact, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = r * 0.07; g.strokeStyle = trim; g.lineJoin = "round";
    g.strokeText(txt, 0, r * 0.05);
    g.fillStyle = fg; g.fillText(txt, 0, r * 0.05);
  }
  g.restore();
}
