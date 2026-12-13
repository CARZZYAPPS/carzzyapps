// Team logos: a badge shape in the team's colors with an emblem drawn on it.
// Every logo is built from these fixed shapes and emblems (plus the team's
// abbreviation for the "letters" emblem), so custom logos can't show anything
// inappropriate.

export const SHAPES = [
  { id: "circle", name: "Roundel" },
  { id: "shield", name: "Shield" },
  { id: "hex", name: "Hexagon" },
  { id: "diamond", name: "Diamond" },
];

// Emblems are drawn in a 100 x 100 box centered on (0, 0).
// Each draw(g, fg, bg) fills shapes in fg; bg is for cut-outs like eyes.
const P = (d) => new Path2D(d);
const fillPath = (g, d) => g.fill(P(d));

function star(g, n, outer, inner, rot = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = rot + (i * Math.PI) / n;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
}
const circle = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };

export const EMBLEMS = [
  { id: "clover", name: "Clover", draw(g) {
    for (const deg of [-90, 30, 150]) {
      const a = (deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
      for (const s of [-1, 1]) circle(g, ca * 22 + px * s * 9 - 2 * ca, sa * 22 + py * s * 9 - 2 * sa - 6, 13);
      g.beginPath(); g.moveTo(0, -6); g.lineTo(ca * 30 + px * 15, sa * 30 + py * 15 - 6); g.lineTo(ca * 30 - px * 15, sa * 30 - py * 15 - 6); g.fill();
    }
    g.save(); g.lineWidth = 7; g.lineCap = "round"; g.strokeStyle = g.fillStyle;
    g.beginPath(); g.moveTo(2, 10); g.quadraticCurveTo(6, 30, 18, 44); g.stroke(); g.restore();
  } },
  { id: "paw", name: "Paw", draw(g) {
    g.beginPath(); g.ellipse(0, 18, 23, 19, 0, 0, Math.PI * 2); g.fill();
    for (const [x, y, r] of [[-30, -6, 10], [-12, -26, 11], [12, -26, 11], [30, -6, 10]]) { g.beginPath(); g.ellipse(x, y, r * 0.86, r * 1.12, x * 0.012, 0, Math.PI * 2); g.fill(); }
  } },
  { id: "gear", name: "Gear", draw(g, fg, bg) {
    const n = 10;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const w = (Math.PI * 2) / n;
      g.lineTo(Math.cos(a0 - w * 0.22) * 44, Math.sin(a0 - w * 0.22) * 44);
      g.lineTo(Math.cos(a0 + w * 0.22) * 44, Math.sin(a0 + w * 0.22) * 44);
      g.lineTo(Math.cos(a0 + w * 0.32) * 34, Math.sin(a0 + w * 0.32) * 34);
      g.lineTo(Math.cos(a0 + w * 0.68) * 34, Math.sin(a0 + w * 0.68) * 34);
    }
    g.closePath(); g.fill();
    g.fillStyle = bg; circle(g, 0, 0, 15);
  } },
  { id: "badge", name: "Lawman Star", draw(g, fg, bg) {
    star(g, 6, 44, 24); g.fill();
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 3; circle(g, Math.cos(a) * 44, Math.sin(a) * 44, 6.5); }
    g.fillStyle = bg; circle(g, 0, 0, 13);
    g.fillStyle = fg; star(g, 5, 10, 4.2); g.fill();
  } },
  { id: "fish", name: "Fish", draw(g, fg, bg) {
    g.save(); g.rotate(-0.32);
    fillPath(g, "M-48 2C-34-16 8-22 30-8L46-24 44 2 46 26 30 12C8 26-34 22-48 2Z");
    fillPath(g, "M-14-14L-2-32 10-14Z");
    fillPath(g, "M-6 15 2 28 10 15Z");
    g.fillStyle = bg; circle(g, -32, -2, 4);
    g.restore();
  } },
  { id: "derrick", name: "Derrick", draw(g) {
    g.save(); g.lineWidth = 6.5; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = g.fillStyle;
    g.beginPath();
    g.moveTo(-26, 44); g.lineTo(-7, -40); g.lineTo(7, -40); g.lineTo(26, 44);
    g.moveTo(-34, 44); g.lineTo(34, 44);
    g.moveTo(-19, 14); g.lineTo(19, 14);
    g.moveTo(-13, -12); g.lineTo(13, -12);
    g.moveTo(-19, 14); g.lineTo(13, -12); g.moveTo(19, 14); g.lineTo(-13, -12);
    g.moveTo(-26, 44); g.lineTo(19, 14); g.moveTo(26, 44); g.lineTo(-19, 14);
    g.stroke(); g.restore();
    fillPath(g, "M-11-40L0-50 11-40Z");
  } },
  { id: "bull", name: "Horns", draw(g, fg, bg) {
    fillPath(g, "M-48-34C-46-10-30 0-18-2L-16 18C-16 34-8 44 0 44 8 44 16 34 16 18L18-2C30 0 46-10 48-34 40-20 28-14 18-16 12-26-12-26-18-16-28-14-40-20-48-34Z");
    g.fillStyle = bg;
    g.beginPath(); g.ellipse(-8, 6, 4, 5, 0.3, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(8, 6, 4, 5, -0.3, 0, Math.PI * 2); g.fill();
    circle(g, -5, 32, 3); circle(g, 5, 32, 3);
  } },
  { id: "comet", name: "Comet", draw(g) {
    const hx = 16, hy = -16, dx = -0.7071, dy = 0.7071, nx = 0.7071, ny = 0.7071;
    for (const [o, len, w] of [[-14, 46, 6], [0, 68, 9], [14, 46, 6]]) {
      g.beginPath();
      g.moveTo(hx + nx * (o - w), hy + ny * (o - w));
      g.lineTo(hx + nx * (o + w), hy + ny * (o + w));
      g.lineTo(hx + nx * o * 0.6 + dx * len, hy + ny * o * 0.6 + dy * len);
      g.closePath(); g.fill();
    }
    circle(g, hx, hy, 22);
    g.save(); g.translate(-30, -30); star(g, 4, 10, 3, 0); g.fill(); g.restore();
    g.save(); g.translate(36, 34); star(g, 4, 8, 2.5, 0); g.fill(); g.restore();
  } },
  { id: "pine", name: "Pine", draw(g) {
    fillPath(g, "M0-48L20-16H10L28 10H14L34 34H-34L-14 10H-28L-10-16H-20Z");
    g.fillRect(-6, 34, 12, 12);
  } },
  { id: "snake", name: "Snake", draw(g, fg, bg) {
    g.save(); g.lineWidth = 12; g.lineCap = "round"; g.strokeStyle = fg;
    g.beginPath(); g.moveTo(-30, 42); g.bezierCurveTo(34, 44, 34, 6, 0, 4); g.bezierCurveTo(-34, 2, -32, -30, 12, -32); g.stroke();
    g.restore();
    g.beginPath(); g.ellipse(22, -32, 15, 10, 0.1, 0, Math.PI * 2); g.fill();
    g.save(); g.lineWidth = 2.5; g.lineCap = "round"; g.strokeStyle = fg;
    g.beginPath(); g.moveTo(36, -30); g.lineTo(46, -30); g.lineTo(50, -35); g.moveTo(46, -30); g.lineTo(50, -25); g.stroke(); g.restore();
    g.fillStyle = bg; circle(g, 26, -35, 2.6);
    g.fillStyle = fg;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(-36 - i * 6, 42, 3.5, 5.5, 0, 0, Math.PI * 2); g.fill(); }
  } },
  { id: "tail", name: "Whale Tail", draw(g) {
    fillPath(g, "M0 46C-6 24-5 6-3-6C-14-6-34-12-48-34-30-30-14-28 0-18 14-28 30-30 48-34 34-12 14-6 3-6 5 6 6 24 0 46Z");
  } },
  { id: "flame", name: "Flame", draw(g, fg, bg) {
    fillPath(g, "M0 48C-24 48-38 32-38 12-38-10-20-22-14-46-2-36 4-24 2-12 10-18 14-28 14-38 32-24 38-6 38 12 38 32 24 48 0 48Z");
    g.fillStyle = bg;
    fillPath(g, "M0 44C-12 44-18 36-18 26-18 14-8 8-4-4 2 2 6 10 4 18 10 14 12 8 14 2 20 10 18 18 18 26 18 36 12 44 0 44Z");
  } },
  { id: "crown", name: "Crown", draw(g) {
    fillPath(g, "M-40 26L-46-24-22-2 0-36 22-2 46-24 40 26Z");
    g.fillRect(-40, 31, 80, 9);
    circle(g, -46, -28, 6); circle(g, 0, -40, 6); circle(g, 46, -28, 6);
  } },
  { id: "anchor", name: "Anchor", draw(g) {
    g.save(); g.lineWidth = 8; g.lineCap = "round"; g.strokeStyle = g.fillStyle;
    g.beginPath(); g.arc(0, -36, 8, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(0, -28); g.lineTo(0, 42); g.moveTo(-20, -14); g.lineTo(20, -14); g.stroke();
    g.beginPath(); g.moveTo(-38, 12); g.quadraticCurveTo(-30, 42, 0, 42); g.quadraticCurveTo(30, 42, 38, 12); g.stroke();
    g.restore();
    fillPath(g, "M-38 4L-46 18-30 16Z"); fillPath(g, "M38 4L46 18 30 16Z");
  } },
  { id: "mountain", name: "Peaks", draw(g, fg, bg) {
    fillPath(g, "M-48 38L-14-24 2 2 18-36 48 38Z");
    g.fillStyle = bg;
    fillPath(g, "M18-36L29-8 22-14 16-4 10-12 6-6Z");
    fillPath(g, "M-14-24L-5-8-10-12-15-4-20-10Z");
  } },
  { id: "bolt", name: "Bolt", draw(g) { fillPath(g, "M10-48L-30 6H-4L-14 48 30-10H4Z"); } },
  { id: "star", name: "Star", draw(g) { star(g, 5, 46, 19); g.fill(); } },
  { id: "wings", name: "Wing", draw(g) {
    fillPath(g, "M-44 30C-30 6-8-14 34-40 28-28 22-24 14-20 26-22 34-24 42-24 34-12 24-6 12-4 22-2 30-2 38 0 28 12 16 16 2 16 12 20 20 22 26 26 10 34-8 36-24 32-32 30-38 30-44 30Z");
  } },
  { id: "letters", name: "Letters", draw: null },
];

const EMBLEM_BY_ID = Object.fromEntries(EMBLEMS.map((e) => [e.id, e]));

// Built-in look for each league club (custom teams carry their own `logo`).
export const DEFAULT_LOGOS = {
  BOS: { shape: "shield", emblem: "clover" },
  CHI: { shape: "circle", emblem: "paw" },
  DET: { shape: "hex", emblem: "gear" },
  NSH: { shape: "circle", emblem: "badge" },
  MIA: { shape: "circle", emblem: "fish" },
  HOU: { shape: "shield", emblem: "derrick" },
  DEN: { shape: "shield", emblem: "bull" },
  LV: { shape: "diamond", emblem: "comet" },
  POR: { shape: "hex", emblem: "pine" },
  SA: { shape: "diamond", emblem: "snake" },
  SEA: { shape: "circle", emblem: "tail" },
  PHX: { shape: "shield", emblem: "flame" },
};

export function logoOf(team) {
  const l = team.logo || DEFAULT_LOGOS[team.id] || {};
  return { shape: SHAPES.some((s) => s.id === l.shape) ? l.shape : "circle", emblem: EMBLEM_BY_ID[l.emblem] ? l.emblem : "letters" };
}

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
    g.arc(0, 0, r, 0, Math.PI * 2);
  }
}

function hexToRgb(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c || "");
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lum(c) {
  const [r, g, b] = hexToRgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

// Draws the team's logo centered at (x, y) with radius r.
export function drawLogo(g, x, y, r, team, neon = false) {
  const { shape, emblem } = logoOf(team);
  const bg = neon ? "#0b0d10" : team.primary;
  // emblem color: the secondary, unless it's too close to the badge color
  let fg = neon ? team.primary : team.secondary;
  if (contrast(fg, bg) < 1.8) fg = lum(bg) > 0.4 ? "#111111" : "#ffffff";
  const trim = team.accent && contrast(team.accent, bg) >= 1.4 ? team.accent : fg;
  g.save();
  g.translate(x, y);
  // drop shadow under the badge
  g.save();
  g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = r * 0.08; g.shadowOffsetY = r * 0.04;
  shapePath(g, shape, r);
  g.fillStyle = bg; g.fill();
  g.restore();
  // outer rim and inner keyline
  shapePath(g, shape, r * 0.95);
  g.lineWidth = r * 0.1; g.strokeStyle = fg; g.lineJoin = "round"; g.stroke();
  shapePath(g, shape, r * 0.8);
  g.lineWidth = r * 0.035; g.strokeStyle = trim; g.stroke();
  // soft highlight on the top half
  g.save();
  shapePath(g, shape, r * 0.78); g.clip();
  const grad = g.createLinearGradient(0, -r, 0, r * 0.2);
  grad.addColorStop(0, "rgba(255,255,255,0.16)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(-r, -r, r * 2, r * 1.2);
  g.restore();
  const E = EMBLEM_BY_ID[emblem];
  const s = (r * (shape === "diamond" ? 0.54 : shape === "shield" ? 0.58 : 0.6)) / 50;
  g.save();
  if (shape === "shield") g.translate(0, -r * 0.04);
  if (E && E.draw) {
    // a drop shade in the trim color, then the emblem itself
    const shade = trim === fg ? "rgba(0,0,0,0.4)" : trim;
    g.save();
    g.scale(s, s);
    g.save(); g.translate(0, 3); g.fillStyle = shade; g.strokeStyle = shade; E.draw(g, shade, shade); g.restore();
    g.fillStyle = fg; g.strokeStyle = fg;
    E.draw(g, fg, bg);
    g.restore();
  } else {
    const txt = team.abbr || team.id || "";
    g.font = `900 ${Math.round(r * (txt.length > 3 ? 0.5 : txt.length > 2 ? 0.62 : 0.8))}px "Arial Black", Impact, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = r * 0.07; g.strokeStyle = trim; g.lineJoin = "round";
    g.strokeText(txt, 0, r * 0.05);
    g.fillStyle = fg; g.fillText(txt, 0, r * 0.05);
  }
  g.restore();
  g.restore();
}
