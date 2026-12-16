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

const numCache = new Map();
export function numberTexture(num, bg, fg, outline) {
  const key = `${num}|${bg}|${fg}|${outline}`;
  if (numCache.has(key)) return numCache.get(key);
  const c = canvas(128, 128);
  const g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, 128, 128);
  g.font = `900 ${num > 9 ? 78 : 92}px "Arial Black", Impact, sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 8; g.strokeStyle = outline;
  g.strokeText(String(num), 64, 70);
  g.fillStyle = fg;
  g.fillText(String(num), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  numCache.set(key, t);
  return t;
}

// Back of the jersey: the player's last name over his number.
const backCache = new Map();
export function jerseyBackTexture(num, name, bg, fg, outline) {
  const label = String(name || "").toUpperCase();
  const key = `${num}|${label}|${bg}|${fg}|${outline}`;
  if (backCache.has(key)) return backCache.get(key);
  const c = canvas(256, 256);
  const g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
  g.textAlign = "center"; g.textBaseline = "middle";
  if (label) {
    // the name shrinks to fit across the shoulders
    let size = 40;
    g.font = `900 ${size}px "Arial Black", Impact, sans-serif`;
    const w = g.measureText(label).width;
    if (w > 200) { size = Math.max(18, Math.floor(size * 200 / w)); g.font = `900 ${size}px "Arial Black", Impact, sans-serif`; }
    g.lineWidth = 5; g.strokeStyle = outline;
    g.strokeText(label, 128, 40);
    g.fillStyle = fg;
    g.fillText(label, 128, 40);
  }
  g.font = `900 ${num > 9 ? 136 : 160}px "Arial Black", Impact, sans-serif`;
  g.lineWidth = 14; g.strokeStyle = outline;
  g.strokeText(String(num), 128, 158);
  g.fillStyle = fg;
  g.fillText(String(num), 128, 158);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  backCache.set(key, t);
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
