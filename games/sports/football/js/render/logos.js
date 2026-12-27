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
// Colors: C.a body, C.b shade, C.l light, C.m its shade, C.c accent, C.k dark (eyes, noses; pale on a
// very dark body), C.p the main color, and C.ink and C.w, always near black and white.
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
  // ---- hockey's mascots
  { id: "lantern", name: "Lantern", draw(g, C) {
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i * Math.PI) / 6;
      line(g, `M${Math.cos(a) * 36} ${4 + Math.sin(a) * 36}L${Math.cos(a) * (i % 2 ? 44 : 49)} ${4 + Math.sin(a) * (i % 2 ? 44 : 49)}`, C.c, 3.6);
    }
    g.beginPath(); g.arc(0, -29, 10, 0, TAU); g.lineWidth = 4.5; g.strokeStyle = C.a; g.stroke();
    // glass and flame
    sym(g, [[0, -12], [17, -12], [23, 32], [0, 32]], C.k);
    path(g, "M0 29C-11 29 -15 20 -12 11C-10 4 -3 1 -2 -9C7 -3 13 6 13 15C13 24 8 29 0 29Z", C.a);
    path(g, "M0 28C-6 28 -8 22 -6 17C-5 13 -1 11 0 5C5 9 7 14 7 19C7 24 4 28 0 28Z", C.w);
    // roof, frame and foot
    sym(g, [[0, -31], [7, -29], [11, -22], [25, -13], [25, -8], [0, -8]], C.a);
    both((s) => {
      poly(g, flip([[17, -9], [21, -9], [28, 34], [23, 34]], s), C.a);
      poly(g, flip([[0, -31], [7, -29], [11, -22], [25, -13], [0, -13]], s), s > 0 ? C.b : C.a);
    });
    sym(g, [[0, 31], [30, 31], [33, 38], [33, 45], [0, 45]], C.a);
    poly(g, [[-33, 40], [33, 40], [33, 45], [-33, 45]], C.b);
  } },
  { id: "gargoyle", name: "Gargoyle", draw(g, C) {
    both((s) => {
      // bat wings
      poly(g, flip([[10, 18], [14, -14], [30, -36], [50, -46], [47, -26], [50, -4], [41, -5], [40, 14], [31, 11], [26, 28]], s), C.a);
      line(g, `M${16 * s} 8L${48 * s} -42M${18 * s} 10L${48 * s} -6M${18 * s} 14L${39 * s} 11`, C.b, 2.4);
      // horns
      path(g, s > 0 ? "M5 -20C8 -34 16 -38 17 -52C28 -42 27 -26 17 -14Z" : "M-5 -20C-8 -34 -16 -38 -17 -52C-28 -42 -27 -26 -17 -14Z", C.b);
      line(g, `M${13 * s} -30L${21 * s} -26M${17 * s} -38L${23 * s} -35`, C.l, 1.8);
      poly(g, flip([[17, -12], [35, -17], [27, 2], [18, 8]], s), C.l);
      poly(g, flip([[20, -8], [30, -12], [25, -1], [20, 3]], s), C.b);
    });
    sym(g, [[0, -24], [9, -23], [18, -17], [22, -4], [21, 9], [25, 17], [21, 32], [10, 44], [0, 48]], C.l);
    both((s) => {
      poly(g, flip([[22, -4], [21, 9], [25, 17], [21, 32], [10, 44], [16, 24], [14, 10]], s), C.m);
      poly(g, flip([[2, -3], [21, -14], [21, -3], [15, 1], [5, 3]], s), C.ink);
      poly(g, flip([[6, 0], [18, -7], [16, -1], [9, 1.5]], s), C.c);
      poly(g, flip([[0, -7], [6, -12], [21, -18], [21, -12], [3, -1]], s), C.m);
    });
    sym(g, [[0, -24], [4, -23], [2, -10], [0, -6]], C.m);
    sym(g, [[0, 0], [3, 2], [7, 13], [0, 16]], C.m);
    both((s) => ell(g, 3.4 * s, 12.5, 1.7, 1.3, 0, C.ink));
    sym(g, [[0, 23], [8, 21], [18, 18], [15, 31], [6, 37], [0, 38]], C.ink);
    both((s) => { poly(g, flip([[8, 21], [14, 19.5], [11.5, 31]], s), C.w); poly(g, flip([[1, 37.5], [6, 36.5], [4, 30]], s), C.w); });
  } },
  { id: "lynx", name: "Lynx", draw(g, C) {
    both((s) => {
      poly(g, flip([[8, -26], [32, -54], [36, -26], [30, -10]], s), C.a);
      poly(g, flip([[16, -24], [29, -40], [31, -22]], s), C.l);
      poly(g, flip([[25, -45], [35, -58], [35, -36]], s), C.ink);
      // cheek ruff
      poly(g, flip([[26, -18], [39, -6], [50, 12], [41, 12], [47, 27], [37, 25], [38, 38], [27, 34], [22, 47], [8, 40]], s), C.l);
      line(g, `M${35 * s} 4L${43 * s} 11M${33 * s} 14L${41 * s} 23M${29 * s} 23L${34 * s} 32`, C.a, 3);
    });
    sym(g, [[0, -32], [12, -29], [28, -20], [34, -4], [30, 12], [18, 24], [0, 30]], C.a);
    both((s) => {
      poly(g, flip([[34, -4], [30, 12], [18, 24], [20, 8]], s), C.b);
      poly(g, flip([[4, -3], [26, -16], [29, -8], [22, 4], [10, 5]], s), C.l);
      poly(g, flip([[5, -1], [28, -13], [22, 1], [11, 3]], s), C.ink);
      poly(g, flip([[9, -1], [24, -9], [20, 0], [12, 1.5]], s), C.c);
      ell(g, 17 * s, -3, 1.6, 3.6, 0, C.ink);
      line(g, `M${8 * s} -26L${6 * s} -14M${16 * s} -23L${13 * s} -15`, C.b, 3);
    });
    sym(g, [[0, -29], [2, -28], [1.5, -14], [0, -12]], C.b);
    sym(g, [[0, 9], [7, 10], [17, 21], [17, 32], [9, 39], [0, 40]], C.l);
    sym(g, [[0, 34], [6, 35], [8, 42], [0, 48]], C.l);
    sym(g, [[0, 10], [8, 10], [6, 16], [0, 20]], C.ink);
    line(g, "M0 19L0 26M0 26Q-6 32 -13 28M0 26Q6 32 13 28", C.ink, 2.4);
    for (const [x, y] of [[8, 23], [12, 24], [10, 20]]) both((s) => circle(g, x * s, y, 1, C.ink));
  } },
  { id: "owl", name: "Owl", draw(g, C) {
    sym(g, [[0, -28], [14, -31], [44, -50], [41, -26], [46, -6], [43, 14], [35, 30], [20, 43], [0, 50]], C.a);
    both((s) => {
      poly(g, flip([[41, -26], [46, -6], [43, 14], [35, 30], [20, 43], [33, 14]], s), C.b);
      ell(g, 18 * s, 1, 21, 21, 0, C.l);
      for (let i = 0; i < 6; i++) { const a = 0.05 + i * 0.36; line(g, `M${(18 + Math.cos(a) * 15) * s} ${1 + Math.sin(a) * 15}L${(18 + Math.cos(a) * 20) * s} ${1 + Math.sin(a) * 20}`, C.m, 2); }
      circle(g, 17 * s, 0, 13, C.ink); circle(g, 17 * s, 0, 10.6, C.c);
      circle(g, 15.5 * s, 0.5, 5.6, C.ink); circle(g, 15.5 * s + 2, -2, 1.9, C.w);
      // heavy brows run up into the ear tufts
      poly(g, flip([[0, 5], [0, -14], [14, -26], [44, -50], [39, -25], [31, -12], [14, -8]], s), C.a);
      poly(g, flip([[3, -4], [10, -14], [37, -38], [34, -23], [27, -15], [12, -11]], s), C.l);
    });
    sym(g, [[0, -28], [6, -29], [3, -18], [0, -14]], C.b);
    sym(g, [[0, 2], [7, 9], [5, 18], [0, 29]], C.ink);
    sym(g, [[0, 4], [5, 10], [3.5, 17], [0, 25]], C.c);
    line(g, "M-20 31L-14 36L-8 31M20 31L14 36L8 31M-6 38L0 43L6 38", C.l, 3);
  } },
  { id: "gearhead", name: "Gearhead", draw(g, C) {
    const n = 12, w = TAU / n;
    g.beginPath();
    for (let i = 0; i < n; i++) for (const [k, r] of [[-0.24, 50], [0.24, 50], [0.34, 41], [0.66, 41]]) g.lineTo(Math.cos((i + k) * w) * r, Math.sin((i + k) * w) * r);
    g.closePath(); g.fillStyle = C.a; g.fill();
    circle(g, 0, 0, 34, C.k);
    // a goalie mask
    const mask = "M0 -33C16 -33 25 -22 25 -6C25 8 22 20 14 29C9 34 5 35 0 35C-5 35 -9 34 -14 29C-22 20 -25 8 -25 -6C-25 -22 -16 -33 0 -33Z";
    path(g, mask, C.w);
    g.save(); g.clip(new Path2D(mask));
    g.fillStyle = C.p; g.fillRect(-5, -36, 10, 24);
    both((s) => poly(g, flip([[11, -36], [27, -20], [27, -14], [9, -28]], s), C.p));
    g.restore();
    path(g, "M0 -9C9 -14 17 -14 19 -9C20 4 16 17 9 23C5 26 -5 26 -9 23C-16 17 -20 4 -19 -9C-17 -14 -9 -14 0 -9Z", C.ink);
    both((s) => poly(g, flip([[4, 0], [16, -7], [14, 2], [7, 4]], s), C.w));
    line(g, "M-18 9L18 9M-14 17L14 17M-7 8L-6 24M7 8L6 24M0 -8L0 25", C.a, 2);
    both((s) => { for (const y of [22, 28]) circle(g, (y === 22 ? 15 : 10) * s, y + 1, 1.2, C.ink); });
  } },
  { id: "flamingo", name: "Flamingo", draw(g, C) {
    // legs, then a stick on the ice
    line(g, "M-14 26L-10 48L-2 48", C.c, 3.6);
    line(g, "M-6 26L6 34L-9 38", C.c, 3.6);
    poly(g, [[-50, 12], [-36, -4], [-16, -8], [6, 0], [12, 14], [2, 27], [-16, 30], [-30, 24]], C.a);
    line(g, "M2 14C22 18 32 4 20 -8C8 -19 2 -32 14 -40", C.a, 12);
    ell(g, 19, -38, 13, 11, 0.2, C.a);
    // beak
    path(g, "M27 -45C38 -44 45 -36 44 -26C43 -20 40 -16 36 -14C36 -22 33 -28 25 -30Z", C.w);
    path(g, "M44.5 -29C44.5 -21 41 -15 35.5 -12.5C36 -19 35 -24 32 -27Z", C.ink);
    line(g, "M27 -34C33 -33 37 -29 38 -23", C.ink, 1.5);
    circle(g, 21, -40, 4, C.w); circle(g, 22.3, -39.6, 2.2, C.ink);
    poly(g, [[14, -46], [27, -43], [26, -40.5], [15, -42]], C.ink);
    // wing feathers
    poly(g, [[-50, 12], [-30, 2], [-8, 0], [2, 8], [-8, 18], [-24, 16]], C.b);
    line(g, "M-40 10L-12 6M-28 14L-8 11", C.a, 2.6);
    line(g, "M22 6C25 0 22 -5 17 -9", C.b, 2.4);
  } },
  { id: "bison", name: "Bison", draw(g, C) {
    both((s) => {
      path(g, s > 0 ? "M20 -22C34 -16 40 -26 38 -46C54 -30 54 -4 24 -4Z" : "M-20 -22C-34 -16 -40 -26 -38 -46C-54 -30 -54 -4 -24 -4Z", C.l);
      path(g, s > 0 ? "M24 -8C40 -6 48 -18 46 -34C54 -20 50 -2 24 -3Z" : "M-24 -8C-40 -6 -48 -18 -46 -34C-54 -20 -50 -2 -24 -3Z", C.m);
      poly(g, flip([[22, 0], [42, 0], [35, 10], [22, 12]], s), C.a);
    });
    // beard, face, then the shaggy crown
    sym(g, [[0, 20], [22, 14], [19, 31], [13, 32], [12, 42], [5, 43], [0, 52]], C.b);
    sym(g, [[0, -20], [24, -14], [25, 6], [18, 26], [13, 35], [0, 38]], C.a);
    both((s) => poly(g, flip([[25, -4], [25, 6], [18, 26], [13, 35], [13, 14]], s), C.b));
    sym(g, [[0, -46], [9, -50], [12, -43], [22, -44], [22, -36], [30, -32], [26, -25], [31, -16], [24, -13], [22, -3], [15, -8], [11, 3], [6, -5], [0, 6]], C.b);
    both((s) => {
      line(g, `M${7 * s} -40L${9 * s} -14M${16 * s} -36L${19 * s} -16`, C.a, 3);
      poly(g, flip([[8, 4], [22, -2], [20, 7], [11, 8]], s), C.ink);
      poly(g, flip([[11, 5], [20, 1], [18, 6], [13, 7]], s), C.l);
    });
    line(g, "M0 -42L0 -12", C.a, 3);
    sym(g, [[0, 21], [12, 20], [14, 28], [9, 36], [0, 38]], C.l);
    both((s) => ell(g, 6.5 * s, 27, 3.2, 2.4, -0.5 * s, C.ink));
    line(g, "M-6 34Q0 32 6 34", C.ink, 1.8);
  } },
  { id: "hawk", name: "Skyhawk", draw(g, C) {
    // swept feathers, the head, a hooked beak
    poly(g, [[8, -34], [-20, -40], [-50, -36], [-34, -26], [-54, -16], [-36, -10], [-52, 6], [-32, 6], [-44, 24], [-24, 18], [-30, 42], [-8, 28], [-4, 46], [12, 24], [20, 4]], C.a);
    poly(g, [[-34, -26], [-6, -18], [-36, -10], [-10, -4], [-32, 6], [-6, 8], [-24, 18], [2, 16], [-8, 28], [14, 14], [20, 0], [4, -26]], C.b);
    poly(g, [[-22, -32], [2, -38], [22, -33], [32, -22], [30, -6], [18, 4], [12, 18], [2, 6], [-10, 8], [-6, -4], [-20, -8], [-8, -16]], C.c);
    path(g, "M24 -31C40 -32 51 -20 47 6C43 -3 37 -6 28 -5C22 -4 20 0 16 4C16 -8 20 -16 24 -31Z", "#e09a1f");
    path(g, "M24 -31C40 -32 51 -20 47 6C46 -10 40 -18 25 -19Z", "#ffc83d");
    line(g, "M31 -7Q24 -10 17 -4", C.ink, 2.4);
    ell(g, 34, -21, 2.4, 1.4, 0.4, C.ink);
    poly(g, [[4, -25], [25, -20], [20, -12], [11, -14]], C.ink);
    circle(g, 17, -17.5, 2.4, C.l);
    poly(g, [[0, -30], [27, -23], [25, -19], [4, -24]], C.a);
  } },
  { id: "reaper", name: "Reaper", draw(g, C) {
    // a hockey stick for a scythe
    line(g, "M-40 48L25 -42", C.l, 5.5);
    path(g, "M20 -40C32 -58 48 -44 52 -20C44 -32 36 -36 24 -34Z", C.l);
    line(g, "M-36 43L-28 32", C.c, 5.5);
    path(g, "M0 -48C16 -40 28 -26 30 -6C32 10 38 22 44 34L30 32L32 48L14 42L0 50L-14 42L-32 48L-30 32L-44 34C-38 22 -32 10 -30 -6C-28 -26 -16 -40 0 -48Z", C.a);
    path(g, "M0 -48C16 -40 28 -26 30 -6C32 10 38 22 44 34L30 32L32 48L14 42C26 20 26 -20 0 -48Z", C.b);
    path(g, "M0 -34C15 -26 21 -14 21 2C21 18 13 30 0 38C-13 30 -21 18 -21 2C-21 -14 -15 -26 0 -34Z", C.ink);
    // skull
    path(g, "M0 -22C12 -22 17 -13 17 -3C17 5 14 9 11 12L10 25C5 29 -5 29 -10 25L-11 12C-14 9 -17 5 -17 -3C-17 -13 -12 -22 0 -22Z", C.l);
    both((s) => {
      poly(g, flip([[3, 2], [15, -6], [14, 4], [8, 8], [4, 6]], s), C.ink);
      poly(g, flip([[6, 3], [13, -1], [11.5, 4], [8, 5.5]], s), C.c);
      poly(g, flip([[17, -3], [11, 12], [10, 25], [6, 27], [8, 12]], s), C.m);
    });
    sym(g, [[0, 7], [3, 13], [0, 14]], C.ink);
    line(g, "M-9 19L9 19M-5 16L-5 25M0 16L0 26M5 16L5 25", C.ink, 1.7);
  } },
  { id: "lumberjack", name: "Lumberjack", draw(g, C) {
    // crossed axes
    both((s) => {
      line(g, `M${-36 * s} 46L${34 * s} -32`, C.b, 5.5);
      poly(g, flip([[25, -34], [37, -21], [50, -22], [51, -38], [43, -49], [28, -47], [31, -40]], s), C.a);
      poly(g, flip([[50, -22], [51, -38], [43, -49], [28, -47], [40, -41], [46, -34]], s), C.w);
    });
    both((s) => ell(g, 24 * s, -1, 5, 7, 0, C.a));
    sym(g, [[0, -20], [22, -18], [23, 8], [0, 20]], C.a);
    // beard and mustache
    sym(g, [[0, 9], [14, 7], [20, 0], [25, -8], [28, 10], [25, 24], [18, 26], [18, 36], [10, 37], [6, 45], [0, 50]], C.c);
    sym(g, [[0, 17], [8, 16], [6, 22], [0, 24]], C.k);
    line(g, "M-9 28L-7 38M9 28L7 38M0 29L0 42M-18 16L-17 24M18 16L17 24", C.k, 1.8);
    path(g, "M0 9C6 4 14 7 18 16C10 14 6 19 0 16C-6 19 -10 14 -18 16C-14 7 -6 4 0 9Z", C.w);
    sym(g, [[0, -6], [4, 3], [5, 8], [0, 10]], C.b);
    both((s) => { circle(g, 10 * s, -2, 2.7, C.ink); poly(g, flip([[3, -5], [17, -11], [18, -7], [5, -2]], s), C.c); });
    // toque
    path(g, "M-24 -16C-24 -38 -13 -45 0 -45C13 -45 24 -38 24 -16Z", C.c);
    line(g, "M-10 -40Q-13 -30 -12 -22M10 -40Q13 -30 12 -22M0 -42L0 -22", C.k, 1.8);
    poly(g, [[-27, -21], [27, -21], [27, -11], [-27, -11]], C.w);
    line(g, "M-18 -20L-18 -12M-9 -20L-9 -12M0 -20L0 -12M9 -20L9 -12M18 -20L18 -12", C.b, 1.6);
    circle(g, 0, -47, 7, C.w);
  } },
  { id: "yeti", name: "Yeti", draw(g, C) {
    sym(g, [[0, -42], [7, -54], [12, -43], [22, -49], [24, -38], [35, -38], [33, -27], [44, -21], [38, -12], [49, -1], [40, 5], [48, 18], [37, 20], [40, 33], [28, 32], [26, 44], [16, 40], [8, 52], [0, 45]], C.l);
    both((s) => {
      poly(g, flip([[38, -12], [49, -1], [40, 5], [48, 18], [37, 20], [40, 33], [28, 32], [26, 44], [16, 40], [30, 16]], s), C.m);
      line(g, `M${8 * s} -42L${7 * s} -34M${19 * s} -38L${16 * s} -31`, C.m, 2.6);
    });
    // face
    sym(g, [[0, -18], [10, -27], [24, -22], [30, -8], [26, 8], [25, 26], [13, 37], [0, 39]], C.a);
    both((s) => {
      poly(g, flip([[30, -8], [26, 8], [25, 26], [13, 37], [20, 16]], s), C.b);
      poly(g, flip([[3, -4], [25, -16], [24, -4], [14, 2], [6, 1]], s), C.ink);
      poly(g, flip([[8, -3], [22, -11], [20, -4], [13, -0.5]], s), C.w);
      circle(g, 14.5 * s, -4.4, 2, C.ink);
      poly(g, flip([[0, -6], [6, -12], [28, -24], [27, -15], [4, -2]], s), C.l);
    });
    sym(g, [[0, 2], [4, 3], [7, 9], [0, 11]], C.ink);
    sym(g, [[0, 17], [10, 14], [21, 13], [19, 26], [11, 33], [0, 34]], C.ink);
    sym(g, [[0, 28], [8, 28], [7, 32.5], [0, 33.5]], C.c);
    both((s) => {
      poly(g, flip([[1, 17], [6, 15.5], [5, 21], [1.5, 21]], s), C.w);
      poly(g, flip([[8, 15], [15, 13.7], [12, 25]], s), C.w);
      poly(g, flip([[10, 33], [16, 28.5], [14, 22]], s), C.w);
    });
  } },
  { id: "serpent", name: "Sea Serpent", draw(g, C) {
    // humps behind, neck and head in front
    line(g, "M-46 30C-46 6 -26 6 -24 30", C.b, 11);
    path(g, "M-48 10L-46 -4L-37 5L-32 -7L-27 7Z", C.c);
    const neck = "M-6 42C-22 22 14 10 2 -10C-3 -18 0 -30 12 -32";
    for (const [x, y, a] of [[-7, -16, 3.3], [-5, -4, 3], [-3, 8, 2.7], [-14, 18, 3], [-19, 29, 3.2]]) { g.save(); g.translate(x, y); g.rotate(a); poly(g, [[-6, -6], [13, 0], [-6, 6]], C.c); g.restore(); }
    line(g, neck, C.a, 17);
    line(g, "M0 40C-13 24 20 10 8 -9", C.l, 4, [2.5, 5]);
    // crest and head
    poly(g, [[12, -26], [-10, -28], [2, -34], [-10, -44], [8, -42], [6, -53], [20, -43]], C.c);
    poly(g, [[2, -32], [12, -43], [26, -43], [36, -35], [48, -32], [50, -25], [46, -21], [28, -21], [20, -16], [6, -17]], C.a);
    poly(g, [[12, -18], [24, -19], [44, -12], [40, -6], [24, -6], [12, -10]], C.a);
    poly(g, [[36, -35], [48, -32], [50, -25], [46, -21], [38, -21], [32, -29]], C.l);
    poly(g, [[22, -20], [45, -21], [42, -13], [26, -16]], C.k);
    for (const x of [30, 36, 42]) poly(g, [[x, -21.5], [x + 4, -21.5], [x + 2, -15.5]], C.w);
    poly(g, [[17, -35], [30, -31], [26, -27], [19, -28]], C.w); circle(g, 24.5, -30.5, 1.9, C.ink);
    poly(g, [[14, -39], [32, -33], [30, -30.5], [15, -35]], C.k);
    ell(g, 45, -29, 1.5, 1, 0.4, C.ink);
    // water
    path(g, "M-52 34C-44 26 -36 26 -28 34C-20 42 -12 42 -4 34C4 26 12 26 20 34C28 42 38 40 48 30C44 44 26 52 0 52C-26 52 -44 46 -52 34Z", C.l);
    line(g, "M-36 41Q-26 48 -14 44M4 42Q14 38 24 45", C.b, 2.4);
  } },
  { id: "steelhead", name: "Steelhead", draw(g, C) {
    // leaping out of the water
    for (const [x, y, r] of [[-44, 10, 3], [-10, 38, 3.4], [6, 46, 2.4], [-48, 26, 2.2], [20, 40, 2]]) circle(g, x, y, r, C.c);
    const body = "M49 -25C40 -42 16 -47 -4 -33C-20 -22 -26 -4 -27 14L-46 20C-38 26 -34 32 -34 46C-24 40 -18 34 -15 25C2 24 16 14 26 0C32 -9 38 -11 45 -14L35 -21Z";
    path(g, "M0 -34C-8 -46 -16 -48 -24 -46C-20 -38 -20 -32 -22 -18Z", C.b);
    path(g, "M-24 -6L-36 -8L-27 6Z", C.b);
    path(g, "M14 8C18 20 14 28 6 32C6 24 4 18 0 14Z", C.b);
    path(g, "M-6 20C-4 28 -8 34 -12 36C-12 30 -14 26 -16 22Z", C.b);
    path(g, body, C.a);
    g.save(); g.clip(new Path2D(body));
    path(g, "M50 -20L35 -21C22 -14 14 2 -2 12C-12 18 -20 18 -28 24L-14 34L30 14L52 -8Z", C.l);
    line(g, "M20 -23C4 -14 -8 0 -22 22", C.c, 4.5);
    for (const [x, y] of [[14, -37], [4, -33], [-3, -27], [6, -25], [-10, -18], [-3, -18], [-17, -6], [-11, -8], [-20, 4]]) circle(g, x, y, 1.7, C.k);
    line(g, "M20 -38C26 -30 26 -20 18 -10", C.k, 2.4);
    line(g, "M-29 22L-38 24M-26 26L-32 36M-22 28L-24 36", C.b, 2);
    g.restore();
    line(g, "M49 -25L34 -21L43 -14", C.k, 2.2);
    circle(g, 33, -31, 4, C.w); circle(g, 34, -30.6, 2.2, C.ink);
    line(g, "M27 -37L39 -33", C.k, 2.6);
  } },
  { id: "polar", name: "Polar Bear", draw(g, C) {
    const fur = mix(C.l, C.ink, 0.16);
    both((s) => { circle(g, 28 * s, -33, 10.5, C.l); circle(g, 28 * s, -32, 5.5, C.a); });
    sym(g, [[0, -42], [16, -41], [29, -32], [36, -16], [44, 0], [38, 3], [42, 16], [34, 18], [34, 30], [24, 32], [16, 46], [0, 50]], C.l);
    both((s) => {
      poly(g, flip([[36, -16], [44, 0], [38, 3], [42, 16], [34, 18], [34, 30], [24, 32], [16, 46], [20, 16], [26, -2]], s), fur);
      poly(g, flip([[6, -8], [25, -18], [25, -8], [15, -3], [8, -3]], s), C.ink);
      poly(g, flip([[11, -7], [22, -13], [21, -8], [15, -5]], s), C.c);
      poly(g, flip([[3, -36], [9, -36], [6, -16], [3, -12]], s), fur);
      poly(g, flip([[8, 2], [15, 0], [20, 12], [14, 14]], s), fur);
    });
    sym(g, [[0, -4], [6, -4], [11, 4], [9, 11], [0, 14]], C.ink);
    sym(g, [[0, -2], [5, -2], [6, 0.5], [0, 1]], C.w);
    // roaring mouth
    sym(g, [[0, 19], [10, 16], [22, 18], [21, 31], [12, 42], [0, 44]], C.ink);
    sym(g, [[0, 32], [9, 33], [8, 40], [0, 42]], C.a);
    both((s) => {
      poly(g, flip([[9, 16.5], [16, 17], [12.5, 30]], s), C.w);
      poly(g, flip([[1, 19], [7, 17.4], [6, 22], [1.5, 22.5]], s), C.w);
      poly(g, flip([[10, 42], [16, 37], [14, 29]], s), C.w);
    });
  } },
  { id: "outlaw", name: "Outlaw", draw(g, C) {
    both((s) => poly(g, flip([[14, -8], [25, -8], [24, 10], [14, 14]], s), "#e3b084"));
    sym(g, [[0, -14], [23, -12], [23, 10], [0, 14]], "#e3b084");
    // bandana
    both((s) => poly(g, flip([[22, 4], [38, 2], [33, 10], [40, 18], [24, 16]], s), C.c));
    sym(g, [[0, 3], [12, 6], [25, 4], [23, 24], [10, 38], [0, 50]], C.c);
    line(g, "M-15 12L-9 30M15 12L9 30M0 11L0 40", C.ink, 1.8);
    for (const [x, y] of [[-7, 16], [7, 16], [-5, 25], [5, 25], [-17, 18], [17, 18]]) circle(g, x, y, 1.6, C.w);
    both((s) => {
      poly(g, flip([[4, -3], [19, -7], [17, 0], [8, 1]], s), C.w);
      circle(g, 11.5 * s, -2.6, 2.6, C.ink);
      poly(g, flip([[2, -4], [21, -12], [21, -7], [4, -1]], s), C.ink);
    });
    // hat
    path(g, "M-23 -16C-22 -34 -20 -48 -10 -48C-5 -48 -4 -44 0 -44C4 -44 5 -48 10 -48C20 -48 22 -34 23 -16Z", C.a);
    path(g, "M0 -44C4 -44 5 -48 10 -48C20 -48 22 -34 23 -16L8 -16C10 -28 8 -38 0 -44Z", C.b);
    path(g, "M-23 -26Q0 -18 23 -26L23 -16L-23 -16Z", C.c);
    path(g, "M-52 -30C-44 -16 -26 -20 0 -20C26 -20 44 -16 52 -30C52 -12 30 -7 0 -7C-30 -7 -52 -12 -52 -30Z", C.a);
    path(g, "M-52 -30C-44 -16 -26 -20 0 -20C26 -20 44 -16 52 -30C46 -13 28 -15 0 -15C-28 -15 -46 -13 -52 -30Z", C.b);
    star(g, 5, 6, 2.6, 0, -24, -Math.PI / 2, C.w);
  } },
  { id: "direwolf", name: "Dire Wolf", draw(g, C) {
    // mane
    poly(g, [[4, -34], [-6, -52], [-14, -36], [-34, -46], [-30, -30], [-50, -28], [-38, -14], [-54, -2], [-38, 4], [-50, 22], [-32, 20], [-38, 42], [-20, 32], [-16, 50], [-2, 34], [10, 44], [12, 20]], C.l);
    poly(g, [[8, -34], [-4, -46], [-10, -30], [-26, -36], [-22, -22], [-38, -20], [-28, -8], [-40, 0], [-27, 6], [-34, 18], [-20, 17], [-22, 30], [-10, 24], [-8, 38], [2, 26], [10, 32], [16, 10]], C.a);
    // head and open jaws
    poly(g, [[-12, -28], [-4, -46], [8, -32], [20, -27], [28, -17], [46, -12], [51, -5], [48, 2], [28, 4], [14, 10], [0, 12], [-14, 0]], C.a);
    poly(g, [[-2, 8], [12, 10], [20, 17], [37, 18], [36, 27], [22, 32], [8, 28], [-4, 20]], C.a);
    poly(g, [[8, 9], [28, 3], [47, 2], [36, 19], [20, 18]], C.ink);
    poly(g, [[14, 14], [24, 11], [31, 16], [22, 18]], C.l);
    for (const [x, y, h] of [[41, 1.5, 11], [33, 2.5, 6], [26, 4, 6], [19, 6, 5]]) poly(g, [[x, y], [x + 5.5, y - 0.5], [x + 2, y + h]], C.w);
    for (const [x, y, h] of [[32, 19, 9], [25, 19, 5]]) poly(g, [[x, y], [x + 4.5, y], [x + 2.6, y - h]], C.w);
    poly(g, [[-6, -28], [-3, -40], [3, -30]], C.l);
    poly(g, [[20, -27], [28, -17], [46, -12], [40, -7], [24, -9], [12, -20]], C.b);
    ell(g, 48, -6, 4.6, 4, 0.5, C.ink); ell(g, 47.4, -7.4, 1.6, 1, 0.3, C.w);
    poly(g, [[8, -19], [24, -12], [18, -7], [11, -10]], C.l); circle(g, 16.6, -11.6, 1.6, C.ink);
    line(g, "M26 -4L38 -3M28 0L36 0", C.b, 1.8);
    poly(g, [[-14, -6], [2, 2], [-6, 6], [4, 14], [-8, 14], [-2, 24], [-16, 14]], C.b);
  } },
  { id: "wave", name: "Wave", draw(g, C) {
    // a breaking wave: the back, the hollow under the lip, streaks up its face, foam on the crest
    const body = "M-50 40C-44 4 -28 -40 8 -44C32 -46 47 -30 45 -8C40 -20 30 -25 20 -22C6 -18 0 -4 6 10C13 26 32 30 50 24L50 40C30 52 -28 52 -50 40Z";
    path(g, body, C.a);
    g.save(); g.clip(new Path2D(body));
    path(g, "M20 -22C2 -24 -14 -6 -10 16C-7 32 8 42 30 42L52 38L50 24C32 30 13 26 6 10C0 -4 6 -18 20 -22Z", C.b);
    line(g, "M-40 38C-36 8 -20 -26 8 -34M-28 42C-28 14 -14 -14 6 -26M-14 44C-20 24 -14 4 -6 -8", C.l, 3.4);
    line(g, "M-2 18C2 32 18 38 40 34", C.l, 3);
    g.restore();
    // foam: fingers curling off the lip
    path(g, "M-14 -36C-8 -48 6 -53 18 -50C32 -50 44 -42 48 -29C53 -22 53 -12 47 -4C48 -10 46 -14 43 -16C43 -8 39 -2 33 1C36 -6 35 -12 32 -16C29 -10 24 -7 18 -7C23 -11 25 -16 24 -21C18 -20 13 -18 9 -14C11 -22 16 -28 22 -30C10 -36 -2 -38 -14 -36Z", C.w);
    line(g, "M20 -42C30 -40 37 -34 40 -25", C.l, 2.6);
    // spray and the sea in front
    for (const [x, y, r] of [[30, 9, 2.6], [41, 6, 2], [23, 2, 1.8], [-24, -38, 2.6], [-32, -28, 1.8]]) circle(g, x, y, r, C.w);
    path(g, "M-54 34C-46 26 -36 28 -30 35C-22 42 -14 40 -8 34C0 28 10 30 16 36C24 42 32 38 38 33C44 29 50 30 54 33C50 46 28 53 0 53C-28 53 -50 46 -54 34Z", C.w);
    path(g, "M-49 42C-42 36 -36 38 -30 43C-20 49 -12 46 -6 42C2 37 8 40 14 44C24 49 34 45 48 40C40 49 20 53 0 53C-22 53 -40 50 -49 42Z", C.a);
  } },
  { id: "minuteman", name: "Minuteman", draw(g, C) {
    // coat, collar and neckcloth
    sym(g, [[0, 26], [16, 24], [34, 34], [40, 50], [0, 52]], C.a);
    both((s) => { poly(g, flip([[12, 26], [24, 26], [31, 40], [10, 50], [4, 44]], s), C.l); poly(g, flip([[14, 30], [22, 30], [26, 38], [12, 45], [8, 42]], s), C.a); });
    // tied-back hair and the face
    both((s) => { path(g, s > 0 ? "M18 -14C32 -14 34 0 30 8C34 14 32 24 24 28C22 20 20 10 18 -14Z" : "M-18 -14C-32 -14 -34 0 -30 8C-34 14 -32 24 -24 28C-22 20 -20 10 -18 -14Z", C.w); line(g, `M${25 * s} -4L${26 * s} 4M${26 * s} 11L${26 * s} 20`, "#b9c0cc", 2.2); });
    sym(g, [[0, -16], [22, -16], [23, 4], [20, 20], [11, 33], [0, 36]], "#eab78c");
    both((s) => {
      poly(g, flip([[22, -14], [23, 4], [20, 20], [11, 33], [0, 36], [0, 32], [10, 26], [15, 12], [16, -6]], s), "#c98a5e");
      poly(g, flip([[3, 1], [18, -5], [17, 4], [9, 6]], s), C.w);
      circle(g, 11 * s, 1.6, 2.7, C.ink);
      poly(g, flip([[1, 0], [3, -5], [21, -12], [21, -5], [6, 1.5]], s), C.ink);
    });
    poly(g, [[-2, -4], [2, -4], [6, 14], [0, 17], [-6, 14]], "#c98a5e"); poly(g, [[-1.5, -4], [1.5, -4], [3, 13], [-3, 13]], "#f4cba6");
    poly(g, [[-10, 21], [0, 19], [10, 21], [8, 27], [-8, 27]], C.ink); poly(g, [[-7.5, 21.5], [0, 20.5], [7.5, 21.5], [6.5, 24], [-6.5, 24]], C.w);
    sym(g, [[0, 35], [9, 33], [12, 42], [0, 50]], C.w); line(g, "M-4 39L-2 46M4 39L2 46", "#b9c0cc", 1.8);
    // three-cornered hat, edged in gold
    path(g, "M-20 -26C-18 -46 -10 -52 0 -52C10 -52 18 -46 20 -26Z", mix(C.a, "#000000", 0.35));
    path(g, "M0 -5C-14 -14 -34 -14 -54 -26C-40 -32 -24 -44 -12 -42C-6 -41 -2 -36 0 -30C2 -36 6 -41 12 -42C24 -44 40 -32 54 -26C34 -14 14 -14 0 -5Z", C.a);
    line(g, "M-51 -26C-38 -32 -24 -42 -12 -40C-6 -39 -2 -34 0 -28C2 -34 6 -39 12 -40C24 -42 38 -32 51 -26", C.l, 3.6);
    line(g, "M-44 -22C-28 -16 -14 -15 0 -8C14 -15 28 -16 44 -22", C.b, 2.2);
    circle(g, -24, -26, 7.5, C.c); circle(g, -24, -26, 4.6, C.w); star(g, 5, 4, 1.7, -24, -26, -Math.PI / 2, C.c);
  } },
  { id: "rhino", name: "Rhino", draw(g, C) {
    const hide = mix(C.l, C.ink, 0.2), deep = mix(C.l, C.ink, 0.42);
    // far ear and horn
    poly(g, [[-8, -34], [-4, -54], [6, -42], [4, -28]], deep);
    const head = "M-52 -20C-44 -36 -28 -42 -12 -36C-2 -32 6 -22 14 -16C24 -10 34 -4 42 6C50 14 51 26 45 33C40 38 32 36 26 34C18 34 12 34 6 38C0 44 -4 48 -8 52L-46 52C-40 40 -50 34 -44 22C-52 12 -46 2 -52 -20Z";
    path(g, head, C.l);
    g.save(); g.clip(new Path2D(head));
    // shade under the jaw, and armor folds on the neck
    path(g, "M-54 54L-54 -30C-38 -22 -34 0 -30 14C-22 28 -8 32 8 30C22 28 34 30 48 26L48 54Z", hide);
    path(g, "M-54 54L-54 -10C-46 6 -42 24 -30 34C-20 42 -8 42 6 38L-6 54Z", deep);
    line(g, "M-26 -40C-16 -20 -26 -4 -20 12C-16 22 -8 26 -2 26M-38 -38C-30 -16 -38 2 -32 18C-28 30 -18 36 -8 38", C.ink, 2.4);
    line(g, "M20 -8L16 -1M27 -4L24 3M33 0L31 7", C.ink, 2);
    g.restore();
    // horns
    path(g, "M27 -6C38 -14 46 -28 49 -54C58 -30 57 -6 45 13C40 6 34 0 27 -6Z", C.w);
    path(g, "M49 -54C58 -30 57 -6 45 13L40 7C50 -10 52 -30 49 -54Z", hide);
    path(g, "M8 -20C16 -26 20 -34 20 -46C29 -34 30 -18 24 -7C19 -11 14 -15 8 -20Z", C.w);
    path(g, "M20 -46C29 -34 30 -18 24 -7L19.5 -11C25 -22 24 -34 20 -46Z", hide);
    line(g, "M34 -8Q42 -4 47 6M11 -19Q18 -16 24 -10", deep, 2.2);
    // near ear
    poly(g, [[-26, -32], [-30, -56], [-14, -48], [-8, -30], [-16, -24]], C.l); poly(g, [[-22, -33], [-25, -49], [-16, -43], [-13, -31]], C.p);
    // eye, brow, nostril, mouth
    poly(g, [[-1, -14], [16, -4], [11, 3], [2, 1], [-4, -6]], C.ink);
    poly(g, [[3, -7], [13, -2.5], [9, 0.5], [4, -1]], C.p); circle(g, 8, -2.6, 1.3, C.w);
    line(g, "M-2 5Q4 9 11 7", deep, 2.4);
    path(g, "M36 14C41 12 45 16 44 21C40 22 36 19 36 14Z", C.ink);
    line(g, "M47 27C38 25 28 28 17 22", C.ink, 2.8); line(g, "M17 22L13 18", C.ink, 2.4);
  } },
  { id: "blizzard", name: "Blizzard", draw(g, C) {
    // a charging bison with a mane of driven snow
    poly(g, [[14, -30], [2, -48], [-4, -36], [-26, -52], [-22, -38], [-48, -40], [-36, -28], [-58, -18], [-40, -13], [-60, 2], [-40, 4], [-56, 20], [-36, 18], [-44, 36], [-24, 30], [-24, 50], [-8, 36], [2, 54], [8, 34], [20, 22]], C.l);
    poly(g, [[12, -26], [0, -38], [-6, -27], [-22, -39], [-20, -26], [-38, -27], [-26, -16], [-44, -8], [-26, -4], [-42, 9], [-24, 9], [-32, 23], [-15, 20], [-16, 36], [-3, 24], [4, 40], [12, 20]], C.w);
    poly(g, [[12, -22], [-2, -29], [-6, -18], [-18, -26], [-15, -14], [-28, -14], [-16, -5], [-28, 3], [-12, 5], [-18, 17], [-3, 13], [-1, 26], [10, 26], [16, 0]], C.a);
    // far horn, face
    path(g, "M20 -22C30 -24 38 -30 38 -46C49 -34 46 -16 30 -11Z", C.m);
    path(g, "M2 -22C10 -30 24 -28 30 -18C36 -6 42 8 50 20C54 28 50 36 42 39C34 42 26 38 20 32C12 30 4 24 0 14Z", C.a);
    path(g, "M22 -12C30 -4 38 10 46 22C49 28 47 33 42 35C36 36 32 33 29 28C32 18 28 2 22 -12Z", C.b);
    path(g, "M33 17C40 13 46 15 50 21C54 28 50 36 42 39C36 41 30 39 27 35C32 32 34 25 33 17Z", C.l);
    path(g, "M41 21C46 20 48 24 47 28C43 29 40 26 41 21Z", C.ink); line(g, "M50 31Q42 36 34 34", C.ink, 2.2);
    // shaggy brow, eye
    poly(g, [[2, -24], [12, -32], [18, -26], [26, -26], [26, -18], [32, -14], [24, -11], [22, -4], [15, -8], [8, -2], [6, -10], [-4, -10]], C.w);
    poly(g, [[13, -3], [27, 5], [23, 11], [15, 8]], C.ink); poly(g, [[17, 2], [25, 6.5], [21.5, 9], [18, 7]], C.l);
    // near horn
    path(g, "M-8 -8C-14 -26 2 -28 8 -34C14 -40 14 -48 12 -58C28 -46 30 -26 16 -14C8 -6 -2 -4 -8 -8Z", C.ink);
    path(g, "M-4 -9C-9 -22 4 -24 11 -31C16 -37 17 -44 16 -51C25 -40 25 -26 13 -17C6 -10 1 -8 -4 -9Z", C.w);
    path(g, "M16 -51C25 -40 25 -26 13 -17C6 -10 1 -8 -4 -9C8 -14 20 -26 16 -51Z", C.m);
  } },
  { id: "gorilla", name: "Gorilla", draw(g, C) {
    sym(g, [[0, -54], [9, -52], [20, -46], [28, -36], [33, -22], [44, -16], [47, -4], [41, 8], [50, 18], [41, 21], [45, 33], [34, 33], [33, 45], [22, 43], [12, 52], [0, 54]], C.a);
    both((s) => {
      ell(g, 39 * s, -5, 5.5, 8, 0.2 * s, C.l); ell(g, 39 * s, -4, 2.8, 5, 0.2 * s, C.b);
      poly(g, flip([[34, 6], [41, 8], [50, 18], [41, 21], [45, 33], [34, 33], [33, 45], [22, 43], [12, 52], [24, 26]], s), C.b);
      line(g, `M${5 * s} -46L${6 * s} -31M${14 * s} -42L${15 * s} -31M${22 * s} -34L${22 * s} -27`, C.b, 3);
    });
    // face, heavy brow, eyes
    sym(g, [[0, -24], [14, -27], [27, -22], [31, -10], [26, 4], [29, 18], [26, 34], [14, 45], [0, 47]], C.l);
    both((s) => {
      poly(g, flip([[31, -10], [26, 4], [29, 18], [26, 34], [14, 45], [22, 24], [20, 6]], s), C.m);
      poly(g, flip([[1, -8], [28, -15], [25, -1], [16, 4], [5, 3]], s), C.ink);
      poly(g, flip([[8, -3], [23, -9], [20, -2], [13, 1]], s), C.c); circle(g, 15 * s, -3.4, 2.1, C.ink);
      poly(g, flip([[0, -8], [0, -17], [12, -25], [28, -23], [33, -13], [29, -9], [16, -9], [5, -2]], s), C.a);
      line(g, `M${6 * s} -14Q${16 * s} -20 ${28 * s} -16`, C.b, 2.4);
      line(g, `M${17 * s} 7L${24 * s} 12M${17 * s} 12L${23 * s} 17`, C.ink, 1.8);
    });
    // broad nose
    sym(g, [[0, 0], [5, 1], [13, 9], [13, 15], [6, 18], [0, 16]], C.m);
    both((s) => ell(g, 7 * s, 11.5, 4.6, 3.2, 0.4 * s, C.ink));
    line(g, "M0 4L0 10", C.ink, 1.6);
    // bared teeth
    sym(g, [[0, 21], [10, 20], [22, 23], [20, 35], [11, 42], [0, 43]], C.ink);
    sym(g, [[0, 32], [8, 32], [9, 37], [0, 39]], "#c9405a");
    both((s) => {
      poly(g, flip([[11.5, 20.5], [18.5, 22], [14.5, 35]], s), C.w); poly(g, flip([[11, 41.5], [17.5, 37], [17.5, 28]], s), C.w);
      poly(g, flip([[0.7, 21.3], [5, 21], [4.8, 26], [0.7, 26]], s), C.w); poly(g, flip([[5.8, 21], [10.4, 20.6], [9.6, 26], [5.8, 26]], s), C.w);
      poly(g, flip([[0.7, 42.5], [5, 42], [4.6, 38], [0.7, 38]], s), C.w); poly(g, flip([[5.8, 42], [10, 41.5], [9.2, 37.6], [5.8, 38]], s), C.w);
    });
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
  // a picture logo that ships with the game (see isBuiltinLogoUrl)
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
export const isBuiltinLogoUrl = (url) => typeof url === "string" && /^\/games\/sports\/(football|hockey)\/img\/[\w-]+\.png$/.test(url);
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
  if (l.emblem === "upload" && (isUploadedLogoUrl(l.url) || isBuiltinLogoUrl(l.url))) return { shape, emblem: "upload", url: l.url };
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
  C.m = mix(C.l, lum(C.l) > lum(a) ? a : "#000000", 0.32);
  C.p = P; C.ink = "#0d0f12"; C.w = "#ffffff";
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
function stamp(g, img, x, y, rad, steps = Math.min(72, Math.max(20, Math.ceil(rad * 4)))) {   // more for a big logo, or its edge looks jagged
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
