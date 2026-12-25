// Procedural canvas textures: field, end zones, crowd, jersey numbers, logos, scoreboard.
import * as THREE from "three";
import { drawLogo } from "./logos.js";

const PX_PER_YD = 24;

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

export function contrastText(hex) {
  const c = new THREE.Color(hex);
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return l > 0.55 ? "#111111" : "#ffffff";
}

// WCAG contrast ratio between two colors (1 = identical, 21 = black on white).
function contrastRatio(a, b) {
  const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return "#" + c.getHexString();
}

const STYLES = {
  classic: { grass: ["#2f7d32", "#2a7530"], line: "rgba(255,255,255,0.92)", num: "rgba(255,255,255,0.9)", apron: "#245f27", noise: 0.06 },
  striped: { grass: ["#358a38", "#27692b"], line: "rgba(255,255,255,0.95)", num: "rgba(255,255,255,0.92)", apron: "#205522", noise: 0.05 },
  vintage: { grass: ["#6a7d3a", "#5f7134"], line: "rgba(250,246,230,0.85)", num: "rgba(250,246,230,0.8)", apron: "#6b5a3a", noise: 0.14 },
  neon: { grass: ["#0d1a22", "#0b161d"], line: "rgba(80,240,255,0.95)", num: "rgba(255,80,220,0.9)", apron: "#060c10", noise: 0.03, glow: true },
};

// Field texture covering x in [-HALF_W-apron, HALF_W+apron], z in [-60-apron, 60+apron].
export function makeFieldTexture({ home, away, style = "classic", snow = false, apron = 6 }) {
  const S = STYLES[style] || STYLES.classic;
  const W = 53.333 + apron * 2, L = 120 + apron * 2;
  const cw = Math.round(W * PX_PER_YD), ch = Math.round(L * PX_PER_YD);
  const c = canvas(cw, ch);
  const g = c.getContext("2d");
  // canvas: x -> field x (left = -x), y -> field z (top = +z end)
  const X = (x) => (x + W / 2) * PX_PER_YD;
  const Z = (z) => (L / 2 + z) * PX_PER_YD; // canvas top = -z (matches a plane rotated -90deg about X)
  g.fillStyle = S.apron;
  g.fillRect(0, 0, cw, ch);
  // mowing stripes every 5 yards (field of play), end zones darker
  for (let z = -50; z < 50; z += 5) {
    g.fillStyle = S.grass[((z + 50) / 5) % 2];
    g.fillRect(X(-26.667), Z(z), 53.333 * PX_PER_YD, 5 * PX_PER_YD);
  }
  // end zones in team colors
  const ez = (z0, team) => {
    const bg = style === "neon" ? "#05080b" : shade(team.primary, -0.05);
    g.fillStyle = bg;
    g.fillRect(X(-26.667), Z(z0), 53.333 * PX_PER_YD, 10 * PX_PER_YD);
    // a custom team can pick a logo color that matches its main color: keep the name readable
    const ink = contrastRatio(team.secondary, bg) >= 1.6 ? team.secondary : contrastText(bg);
    g.save();
    g.translate(X(0), Z(z0 + 5));
    g.rotate(z0 > 0 ? Math.PI : 0);
    g.font = `900 ${Math.round(6.2 * PX_PER_YD)}px "Arial Black", Impact, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 0.5 * PX_PER_YD;
    g.strokeStyle = style === "neon" ? team.primary : shade(ink, -0.1);
    const word = team.name.toUpperCase();
    const sx = Math.min(1, (44 * PX_PER_YD) / g.measureText(word).width);
    g.scale(sx, 1);
    g.strokeText(word, 0, 0);
    g.fillStyle = style === "neon" ? "#ffffff" : ink;
    g.fillText(word, 0, 0);
    g.restore();
  };
  ez(50, home);   // +z end zone: home
  ez(-60, away);  // -z end zone: away
  // grass noise
  const noise = g.getImageData(0, 0, cw, ch);
  const d = noise.data;
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 255 * S.noise;
    d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.6;
  }
  g.putImageData(noise, 0, 0);
  // lines
  g.strokeStyle = S.line;
  g.fillStyle = S.line;
  if (S.glow) { g.shadowColor = S.line; g.shadowBlur = 10; }
  const lw = 0.13 * PX_PER_YD;
  g.lineWidth = lw * 1.6;
  g.strokeRect(X(-26.667), Z(-60), 53.333 * PX_PER_YD, 120 * PX_PER_YD);
  g.lineWidth = lw;
  for (let z = -50; z <= 50; z += 5) {
    g.lineWidth = z === -50 || z === 50 ? lw * 2.2 : lw;
    g.beginPath(); g.moveTo(X(-26.667), Z(z)); g.lineTo(X(26.667), Z(z)); g.stroke();
  }
  // hash marks + sideline ticks every yard
  for (let z = -49; z <= 49; z++) {
    if (z % 5 === 0) continue;
    for (const hx of [-3.08, 3.08]) { g.fillRect(X(hx) - lw / 2, Z(z) - lw / 2, 0.66 * PX_PER_YD * (hx > 0 ? 1 : -1), lw); }
    g.fillRect(X(-26.667), Z(z) - lw / 2, 0.66 * PX_PER_YD, lw);
    g.fillRect(X(26.667) - 0.66 * PX_PER_YD, Z(z) - lw / 2, 0.66 * PX_PER_YD, lw);
    for (const hx of [-17.8, 17.8]) g.fillRect(X(hx) - 0.33 * PX_PER_YD, Z(z) - lw / 2, 0.66 * PX_PER_YD, lw);
  }
  // two-point / PAT marks
  g.fillRect(X(-0.5), Z(47) - lw / 2, PX_PER_YD, lw);
  g.fillRect(X(-0.5), Z(-47) - lw / 2, PX_PER_YD, lw);
  g.shadowBlur = 0;
  // numbers
  g.fillStyle = S.num;
  g.font = `bold ${Math.round(2 * PX_PER_YD)}px "Arial Black", Impact, sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  for (let z = -40; z <= 40; z += 10) {
    const yard = 50 - Math.abs(z);
    const txt = String(yard);
    for (const side of [-1, 1]) {
      g.save();
      g.translate(X(side * 17.3), Z(z));
      g.rotate(side > 0 ? -Math.PI / 2 : Math.PI / 2);
      g.fillText(txt.split("").join(" "), 0, 0);
      // direction arrows
      if (yard !== 50) {
        const ax = (z > 0 ? 1 : -1) * (side > 0 ? -1 : 1) * 1.9 * PX_PER_YD;
        g.beginPath();
        g.moveTo(ax + (ax > 0 ? 0.5 : -0.5) * PX_PER_YD, 0);
        g.lineTo(ax, -0.32 * PX_PER_YD);
        g.lineTo(ax, 0.32 * PX_PER_YD);
        g.fill();
      }
      g.restore();
    }
  }
  // midfield logo: turned to read from the sideline, like a real field
  g.save();
  g.translate(X(0), Z(0));
  g.rotate(-Math.PI / 2);
  drawLogo(g, 0, 0, 5.2 * PX_PER_YD, home, style === "neon");
  g.restore();
  if (snow) {
    g.globalAlpha = 0.45;
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.5})`;
      const r = (0.5 + rnd() * 3) * PX_PER_YD;
      g.beginPath(); g.arc(rnd() * cw, rnd() * ch, r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, W, L };
}

export { drawLogo };

export function makeLogoTexture(team, size = 256) {
  const c = canvas(size, size);
  drawLogo(c.getContext("2d"), size / 2, size / 2, size * 0.46, team);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeLogoDataURL(team, size = 96) {
  const c = canvas(size, size);
  drawLogo(c.getContext("2d"), size / 2, size / 2, size * 0.46, team);
  return c.toDataURL();
}

// Crowd: rows of fans in mixed team colors.
export function makeCrowdTexture(home, away, night = false) {
  const w = 1024, h = 256;
  const c = canvas(w, h);
  const g = c.getContext("2d");
  g.fillStyle = night ? "#121418" : "#2a2d33";
  g.fillRect(0, 0, w, h);
  let seed = 99;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const palette = [home.primary, home.primary, home.secondary, home.primary, away.primary, away.secondary, "#e8e8e8", "#3b3f46", "#b8b0a0", "#c94f3d", home.primary];
  const rows = 16;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    g.fillStyle = night ? "#1a1c20" : "#41454c";
    g.fillRect(0, r * rh + rh * 0.82, w, rh * 0.18);
    for (let x = rnd() * 6; x < w; x += 6 + rnd() * 3) {
      if (rnd() < 0.06) continue;
      const col = palette[Math.floor(rnd() * palette.length)];
      const bw = 4.2, bh = rh * 0.55;
      g.fillStyle = col;
      g.fillRect(x, r * rh + rh * 0.3, bw, bh);
      g.fillStyle = ["#f1c9a5", "#c68e63", "#8d5a3b", "#5a3a26", "#e0b48f"][Math.floor(rnd() * 5)];
      g.beginPath(); g.arc(x + bw / 2, r * rh + rh * 0.22, 2.1, 0, Math.PI * 2); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---- jerseys
// Block digits, as the center lines of their strokes in a box 1 wide and 1.6 tall.
const D0 = [[0.24, 0], [0.76, 0], [1, 0.24], [1, 1.36], [0.76, 1.6], [0.24, 1.6], [0, 1.36], [0, 0.24], "z"];
const DIGITS = [
  [D0],
  [[[0.1, 0.3], [0.54, 0], [0.54, 1.6]], [[0.12, 1.6], [0.96, 1.6]]],
  [[[0, 0.42], [0, 0.24], [0.24, 0], [0.76, 0], [1, 0.24], [1, 0.62], [0, 1.4], [0, 1.6], [1.06, 1.6]]],
  [[[0, 0.38], [0, 0.24], [0.24, 0], [0.76, 0], [1, 0.24], [1, 0.58], [0.78, 0.78], [0.4, 0.78]], [[0.78, 0.78], [1, 0.98], [1, 1.36], [0.76, 1.6], [0.24, 1.6], [0, 1.36], [0, 1.2]]],
  [[[0.74, 1.72], [0.74, 0], [0, 1.08], [0, 1.18], [1.1, 1.18]]],
  [[[1, 0], [0.06, 0], [0.06, 0.66], [0.76, 0.66], [1, 0.9], [1, 1.36], [0.76, 1.6], [0.24, 1.6], [0, 1.36], [0, 1.24]]],
  [[[1, 0.38], [1, 0.24], [0.76, 0], [0.24, 0], [0, 0.24], [0, 1.36], [0.24, 1.6], [0.76, 1.6], [1, 1.36], [1, 0.94], [0.76, 0.7], [0.1, 0.7]]],
  [[[0, 0], [1, 0], [1, 0.24], [0.42, 1.72]]],
  [[[0.24, 0], [0.76, 0], [1, 0.24], [1, 0.56], [0.78, 0.76], [0.22, 0.76], [0, 0.56], [0, 0.24], "z"], [[0.22, 0.76], [0.78, 0.76], [1, 0.98], [1, 1.36], [0.76, 1.6], [0.24, 1.6], [0, 1.36], [0, 0.98], "z"]],
  [[[0, 1.22], [0, 1.36], [0.24, 1.6], [0.76, 1.6], [1, 1.36], [1, 0.24], [0.76, 0], [0.24, 0], [0, 0.24], [0, 0.66], [0.24, 0.9], [0.9, 0.9]]],
];
// A number h tall (in canvas pixels), centered at x, y; sx squeezes it to undo the jersey picture's stretch.
function drawNumber(g, num, x, y, h, sx, fg, outline) {
  const s = h / 1.98, digits = String(num).split("").map(Number), step = 1.56;
  g.save();
  g.translate(x, y); g.scale(s * sx, s); g.translate(-0.5 - ((digits.length - 1) * step) / 2, -0.8);
  g.lineJoin = "miter"; g.miterLimit = 3; g.lineCap = "butt";
  // more: how much longer open ends are (so the outline goes around them too)
  const draw = (color, width, more) => {
    const path = new Path2D();
    digits.forEach((d, i) => {
      for (const line of DIGITS[d]) {
        const pts = line.filter((p) => p !== "z"), n = pts.length - 1, closed = line.at(-1) === "z";
        const past = ([x, y], [x0, y0]) => { const l = Math.hypot(x - x0, y - y0); return [x + ((x - x0) / l) * more, y + ((y - y0) / l) * more]; };
        pts.map((p, k) => (closed || (k && k < n) ? p : k ? past(p, pts[n - 1]) : past(p, pts[1]))).forEach((p, k) => path[k ? "lineTo" : "moveTo"](p[0] + i * step, p[1]));
        if (closed) path.closePath();
      }
    });
    g.strokeStyle = color; g.lineWidth = width; g.stroke(path);
  };
  draw(outline, 0.54, 0.08);
  draw(fg, 0.38, 0);
  g.restore();
}

// Soft folds and shading in the cloth, drawn over every jersey.
let folds = null;
function foldsCanvas() {
  if (folds) return folds;
  const W = 1024, H = 512, c = folds = canvas(W, H), g = c.getContext("2d");
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.filter = "blur(5px)";
  g.lineCap = "round";
  for (let k = 0; k < 90; k++) {
    // mostly near the belt and under the arms, pulling up toward the shoulders
    const x = rnd() * W * 0.84, y = H * (0.35 + 0.65 * Math.sqrt(rnd())), len = 40 + rnd() * 90, lean = (rnd() - 0.5) * 110;
    for (const [col, off] of [["rgba(0,0,0,0.17)", 0], ["rgba(255,255,255,0.12)", 7]]) {
      g.strokeStyle = col; g.lineWidth = 4 + rnd() * 5;
      g.beginPath(); g.moveTo(x + off, y); g.quadraticCurveTo(x + off + lean * 0.2, y - len * 0.5, x + off + lean, y - len); g.stroke();
    }
  }
  return c;
}

// The whole jersey in one picture: the front (0 to 42% across), the back (42 to 84%) and the
// sleeves (the rest). body.js maps it on.
export function jerseyTexture({ num, name, bg, fg, outline, trim, W = 512, pattern = null }) {
  const H = W / 2, c = canvas(W, H), g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (pattern) pattern(g, W, H);
  const yOf = (y) => H * (1 - (y - 1.02) / 0.77); // a height on the player, in yards
  const px = H / 0.77, sx = (W * 0.42 / 0.8) / px;
  if (num != null) {
    const front = W * 0.21, back = W * 0.63;
    drawNumber(g, num, front, yOf(1.395), 0.245 * px, sx, fg, outline);
    drawNumber(g, num, back, yOf(1.375), 0.29 * px, sx, fg, outline);
    const label = String(name || "").toUpperCase();
    if (label) {
      // the name shrinks to fit across the shoulders
      let size = 0.082 * px;
      const font = () => { g.font = `900 ${size}px "Arial Narrow", "Roboto Condensed", Arial, sans-serif`; };
      font();
      const w = g.measureText(label).width, max = 0.4 * px;
      if (w > max) { size = Math.max(size * 0.45, size * max / w); font(); }
      g.save();
      g.translate(back, yOf(1.605)); g.scale(sx, 1);
      g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      g.lineWidth = size * 0.14; g.strokeStyle = outline; g.strokeText(label, 0, 0);
      g.fillStyle = fg; g.fillText(label, 0, 0);
      g.restore();
    }
  }
  // sleeve stripes and the collar
  if (trim) {
    for (const [y0, y1, col] of [[0.0, 0.07, trim[0]], [0.2, 0.32, trim[0]], [0.32, 0.4, trim[1]], [0.4, 0.52, trim[0]]]) { g.fillStyle = col; g.fillRect(W * 0.84, H * (1 - y1), W * 0.16, H * (y1 - y0)); }
    g.fillStyle = trim[0]; g.fillRect(0, 0, W * 0.84, H * 0.024);
  }
  g.drawImage(foldsCanvas(), 0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Small round badge used for receiver keys and markers.
export function badgeTexture(label, color, textColor = "#fff") {
  const c = canvas(128, 128);
  const g = c.getContext("2d");
  g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2);
  g.fillStyle = color; g.fill();
  g.lineWidth = 8; g.strokeStyle = "rgba(0,0,0,0.55)"; g.stroke();
  g.fillStyle = textColor;
  g.font = `900 ${label.length > 2 ? 40 : 66}px "Arial Black", Impact, sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(label, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A football in a dark circle: floats over the player who has the ball.
export function footballIconTexture() {
  const c = canvas(128, 128);
  const g = c.getContext("2d");
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fillStyle = "rgba(10,14,20,0.82)"; g.fill();
  g.lineWidth = 7; g.strokeStyle = "#ffffff"; g.stroke();
  g.save();
  g.translate(64, 64); g.rotate(-0.5);
  g.beginPath(); g.ellipse(0, 0, 40, 25, 0, 0, Math.PI * 2);
  g.fillStyle = "#8a4b22"; g.fill();
  g.lineWidth = 3; g.strokeStyle = "#3d1f0c"; g.stroke();
  // white end stripes and laces
  g.strokeStyle = "#ffffff"; g.lineWidth = 4;
  for (const x of [-27, 27]) { g.beginPath(); g.moveTo(x, -17); g.lineTo(x, 17); g.stroke(); }
  g.lineWidth = 3.5;
  g.beginPath(); g.moveTo(-13, 0); g.lineTo(13, 0); g.stroke();
  for (let x = -9; x <= 9; x += 6) { g.beginPath(); g.moveTo(x, -6); g.lineTo(x, 6); g.stroke(); }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The badge on the grass under a star player: a hexagon with an X (X-Factor, `lit` in the zone)
// or a star (Superstar).
export function starBadgeTexture(kind, lit = false) {
  const c = canvas(128, 128);
  const g = c.getContext("2d");
  const poly = (n, r, turn, r2 = r) => {
    g.beginPath();
    for (let i = 0; i < n; i++) { const a = turn + i / n * Math.PI * 2, q = i % 2 ? r2 : r; g.lineTo(64 + Math.cos(a) * q, 64 + Math.sin(a) * q); }
    g.closePath();
  };
  g.lineJoin = g.lineCap = "round";
  if (kind === "xf") {
    poly(6, 56, Math.PI / 6);
    g.fillStyle = lit ? "#ff3d14" : "rgba(10,14,20,0.8)"; g.fill();
    g.lineWidth = 8; g.strokeStyle = lit ? "#ffe9a8" : "#e8edf4"; g.stroke();
    g.beginPath(); g.moveTo(42, 40); g.lineTo(86, 88); g.moveTo(86, 40); g.lineTo(42, 88);
    g.lineWidth = 15; g.strokeStyle = "#ffffff"; g.stroke();
  } else {
    poly(10, 58, -Math.PI / 2, 25);
    g.fillStyle = "#7cc4ff"; g.fill();
    g.lineWidth = 6; g.strokeStyle = "rgba(10,14,20,0.85)"; g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeScoreboardCanvas() { return canvas(1024, 512); }

export function drawScoreboard(c, home, away, hs, as, q, clock, msg = "") {
  const g = c.getContext("2d");
  const w = c.width, h = c.height;
  g.fillStyle = "#07090c"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#11161d"; g.fillRect(16, 16, w - 32, h - 32);
  const half = (x, team, score) => {
    g.fillStyle = team.primary;
    g.fillRect(x, 40, w / 2 - 56, 120);
    g.fillStyle = contrastText(team.primary);
    g.font = '900 84px "Arial Black", Impact, sans-serif';
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(team.abbr, x + (w / 2 - 56) / 2, 102);
    g.fillStyle = "#ffcf3a";
    g.font = '900 170px "Arial Black", Impact, sans-serif';
    g.fillText(String(score), x + (w / 2 - 56) / 2, 270);
  };
  half(36, away, as);
  half(w / 2 + 20, home, hs);
  g.fillStyle = "#e9edf2";
  g.font = 'bold 54px "Arial", sans-serif';
  g.textAlign = "center";
  g.fillText(`${q}   ${clock}`, w / 2, 400);
  if (msg) {
    g.fillStyle = "#ff5a3c";
    g.font = '900 58px "Arial Black", Impact, sans-serif';
    g.fillText(msg, w / 2, 462);
  }
}
