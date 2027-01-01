// Canvas pictures for the hockey game: ice, boards, jerseys, the scoreboard.
import * as THREE from "three";
import { contrastText, drawLogo } from "../../../football/js/render/textures.js";
import { RINK, TRAP } from "../engine/data.js";

export function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
export function texture(c, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}
export const mix = (a, b, t) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
const FONT = `"Arial Narrow", "Roboto Condensed", Impact, Arial, sans-serif`;

export const ICE = {
  classic: { ice: "#eef5fa", red: "#c8202c", blue: "#1f4fa8", crease: "#9fd3ee", scratch: "rgba(120,150,175,0.10)", rough: 0.16 },
  frost: { ice: "#d3ebfa", red: "#d43a55", blue: "#1b57c4", crease: "#6fbdf0", scratch: "rgba(255,255,255,0.35)", rough: 0.1 },
  outdoor: { ice: "#b9d3dc", red: "#a33a3a", blue: "#33608f", crease: "#86b6c9", scratch: "rgba(255,255,255,0.45)", rough: 0.28 },
  vintage: { ice: "#efe6cf", red: "#a83a2a", blue: "#3b5470", crease: "#cdbf98", scratch: "rgba(120,100,70,0.12)", rough: 0.35 },
  neon: { ice: "#0d1226", red: "#ff2f6d", blue: "#23c8ff", crease: "#5b2cff", scratch: "rgba(120,160,255,0.10)", rough: 0.12, neon: true },
};

export function iceTexture(home, style = "classic", big = true) {
  const S = ICE[style] || ICE.classic, { L, W, GOAL, BLUE } = RINK;
  const k = big ? Math.min(60, 4096 / (L * 2)) : 32, // 4096: as big as every graphics chip can take
     w = Math.round(W * 2 * k), h = Math.round(L * 2 * k), c = canvas(w, h), g = c.getContext("2d");
  const X = (x) => (x + W) * k, Z = (z) => (z + L) * k;
  g.fillStyle = S.ice; g.fillRect(0, 0, w, h);
  // cloudy patches and skate marks
  let n = 7;
  const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  for (let i = 0; i < 90; i++) {
    const x = r() * w, y = r() * h, q = (2 + r() * 6) * k, a = g.createRadialGradient(x, y, 0, x, y, q);
    a.addColorStop(0, S.neon ? "rgba(70,90,190,0.10)" : r() < 0.5 ? "rgba(255,255,255,0.22)" : "rgba(140,175,205,0.10)"); a.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = a; g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  g.lineWidth = k * 0.025; g.strokeStyle = S.scratch;
  for (let i = 0; i < 1100; i++) { const x = r() * w, y = r() * h, q = (1 + r() * 7) * k, a = r() * 6.3; g.beginPath(); g.arc(x, y, q, a, a + 0.15 + r() * 0.6); g.stroke(); }
  if (S.neon) { g.shadowBlur = k * 0.35; }
  const line = (z, t, col) => { g.shadowColor = col; g.fillStyle = col; g.fillRect(0, Z(z) - t * k / 2, w, t * k); };
  const circle = (x, z, q, col, t = 0.11) => { g.shadowColor = col; g.strokeStyle = col; g.lineWidth = t * k; g.beginPath(); g.arc(X(x), Z(z), q * k, 0, 7); g.stroke(); };
  const dot = (x, z, q, col) => { g.shadowColor = col; g.fillStyle = col; g.beginPath(); g.arc(X(x), Z(z), q * k, 0, 7); g.fill(); };
  // the home team's logo at center, under the lines
  g.save(); g.globalAlpha = S.neon ? 0.9 : 0.92; g.shadowBlur = 0;
  // drawn to read from the near end
  g.translate(X(0), Z(0)); g.rotate(Math.PI); drawLogo(g, 0, 0, RINK.CIRCLE * 0.82 * k, home, S.neon);
  g.restore();
  // words in the neutral zone
  const words = (text, x, z, size, rot) => { g.save(); g.shadowBlur = 0; g.translate(X(x), Z(z)); g.rotate(rot); g.font = `900 ${size * k}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = S.neon ? "#8fa8ff" : mix(home.primary, S.ice, 0.12); g.fillText(text, 0, 0); g.restore(); };
  words("CARZZY", W * 0.68, 0, 2, Math.PI / 2); words("HOCKEY", -W * 0.68, 0, 2, -Math.PI / 2);
  line(0, 0.33, S.red);
  g.shadowBlur = 0; g.fillStyle = "rgba(255,255,255,0.9)";
  for (let x = -W; x < W; x += 0.8) g.fillRect(X(x), Z(0) - k * 0.05, k * 0.35, k * 0.1);
  if (S.neon) g.shadowBlur = k * 0.35;
  line(BLUE, 0.4, S.blue); line(-BLUE, 0.4, S.blue);
  line(GOAL, 0.08, S.red); line(-GOAL, 0.08, S.red);
  circle(0, 0, RINK.CIRCLE, S.blue); dot(0, 0, 0.17, S.blue);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * RINK.DOT_X, z = sz * RINK.DOT_Z;
    circle(x, z, RINK.CIRCLE, S.red); dot(x, z, 0.33, S.red); dot(x, sz * RINK.NDOT_Z, 0.33, S.red);
    g.fillStyle = S.red;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { g.fillRect(X(x + a * 0.28) - (a < 0 ? k * 0.9 : 0), Z(z + b * 0.65) - k * 0.03, k * 0.9, k * 0.06); g.fillRect(X(x + a * 0.28) - k * 0.03, b < 0 ? Z(z - 0.65) - k * 1.2 : Z(z + 0.65), k * 0.06, k * 1.2); }
    for (const a of [-1, 1]) for (const b of [-1, 1]) g.fillRect(a < 0 ? X(x - RINK.CIRCLE) - k * 0.65 : X(x + RINK.CIRCLE), Z(z + b * 0.55) - k * 0.03, k * 0.65, k * 0.06);
  }
  for (const s of [-1, 1]) {      // creases and the trapezoid
    g.shadowColor = S.crease; g.fillStyle = S.crease; g.beginPath(); g.arc(X(0), Z(s * GOAL), RINK.CREASE * k, s > 0 ? Math.PI : 0, s > 0 ? 0 : Math.PI); g.fill();
    g.strokeStyle = S.red; g.shadowColor = S.red; g.lineWidth = 0.06 * k; g.stroke();
    g.beginPath(); for (const a of [-1, 1]) { g.moveTo(X(a * TRAP[0]), Z(s * GOAL)); g.lineTo(X(a * TRAP[1]), Z(s * L)); } g.stroke();
  }
  g.strokeStyle = S.red; g.beginPath(); g.arc(X(W), Z(0), 3.33 * k, Math.PI / 2, Math.PI * 1.5); g.stroke();
  return texture(c, 16);
}

// The boards' picture: ads from around the site. Repeats along the wall.
// Two pictures (sheet 0 and 1) of four ads each, so the letters stay sharp up close.
export function boardsTexture(home, neon = false, sheet = 0, big = true) {
  const c = canvas(big ? 4096 : 2048, big ? 256 : 128), g = c.getContext("2d");
  g.scale(c.width / 2048, c.height / 128);
  g.fillStyle = neon ? "#141a34" : "#eef1f4"; g.fillRect(0, 0, 2048, 128);
  const ads = [["CARZZY APPS", home.primary, home.secondary], ["MASTERMIND", "#1f6f54", "#ffffff"], ["RHYTHM RUNNER", "#5a2bd0", "#7df9ff"], [`${home.city} ${home.name}`.toUpperCase(), home.secondary, home.primary], ["CARZZY FOOTBALL", "#7a1e1e", "#ffd34d"], ["METRONOME", "#17395c", "#ffffff"], ["JEOPARDY", "#0a1f9c", "#ffcf3f"], ["CARZZY CUP", "#111418", "#e8c04a"]];
  ads.slice(sheet * 4, sheet * 4 + 4).forEach(([t, bg, fg], i) => {
    const x = i * 512 + 16;
    g.fillStyle = bg; g.fillRect(x, 16, 480, 84);
    g.fillStyle = new THREE.Color(bg).getHSL({}).l > 0.6 && new THREE.Color(fg).getHSL({}).l > 0.6 ? "#111" : fg;
    let s = 62;
    do { g.font = `900 ${s}px ${FONT}`; s -= 3; } while (g.measureText(t).width > 440 && s > 16);
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x + 240, 60);
  });
  g.fillStyle = "#e8b820"; g.fillRect(0, 110, 2048, 18);
  g.fillStyle = "#1c4aa0"; g.fillRect(0, 0, 2048, 8);
  // seams between the panels, puck marks and scuffs, and shade under the ledge
  g.fillStyle = "rgba(20,30,45,0.35)"; for (let x = 0; x < 2048; x += 256) g.fillRect(x, 8, 1.5, 102);
  let n = 11 + sheet;
  const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(15,18,24,${0.12 + r() * 0.25})`; g.save(); g.translate(r() * 2048, 12 + (1 - r() * r()) * 108); g.rotate((r() - 0.5) * 0.5); g.fillRect(0, 0, 3 + r() * 16, 1 + r() * 1.4); g.restore(); }
  const sh = g.createLinearGradient(0, 0, 0, 128); sh.addColorStop(0, "rgba(0,0,0,0.3)"); sh.addColorStop(0.16, "rgba(0,0,0,0)"); sh.addColorStop(0.84, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,0.22)");
  g.fillStyle = sh; g.fillRect(0, 0, 2048, 128);
  const t = texture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// Bumps for the jerseys: soft wrinkles, and the holes of the mesh they're made of. Shared by everyone.
let cloth = null;
export function clothTexture() {
  if (cloth) return cloth;
  const N = 512, h = new Float32Array(N * N), T = Math.PI * 2 / N, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x * T, v = y * T, bend = Math.sin(v + Math.sin(u * 2) * 0.9) * 1.6 + Math.sin(v * 2 - u) * 0.7;
    const fold = 1 - Math.abs(Math.sin(u * 2 + bend)), fine = 1 - Math.abs(Math.sin(u * 3 - v * 2 + Math.sin(v * 3) * 1.3));
    h[y * N + x] = fold ** 3 * 5.5 + fine ** 4 * 2.6 + (Math.sin(u * 64) * Math.sin(v * 64) > 0.35 ? -0.35 : 0);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const at = (a, b) => h[((y + b + N) % N) * N + (x + a + N) % N], dx = (at(-1, 0) - at(1, 0)) * 1.6, dy = (at(0, -1) - at(0, 1)) * 1.6, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    d[i] = (dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  cloth = new THREE.DataTexture(d, N, N);
  cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping; cloth.repeat.set(4, 2); cloth.magFilter = THREE.LinearFilter; cloth.minFilter = THREE.LinearMipmapLinearFilter; cloth.generateMipmaps = true; cloth.anisotropy = 4; cloth.needsUpdate = true;
  return cloth;
}

// A jersey, split like football's: front [0, .42], back [.42, .84] and sleeves [.84, 1] of its width.
// Heights run from the hem to the collar. pattern: draws something of its own (the referee's stripes).
export const JERSEY = { y0: 0.86, y1: 1.8, half: 0.42, front: [0, 0.42], back: [0.42, 0.84], sleeve: [0.84, 1] };
// The paint on a goalie's mask, seen from straight ahead and spread out flat (see MASK_R in body.js): up is the top of his head.
export function maskTexture(team, base, one, two, W = 1024) {
  const c = canvas(W, W), g = c.getContext("2d"), R = W * 0.47 / Math.PI;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, W);
  g.translate(W / 2, W / 2);
  g.beginPath(); g.arc(0, 0, W * 0.49, 0, 7); g.clip();
  g.fillStyle = base; g.fillRect(-W / 2, -W / 2, W, W);
  const P = (out, turn) => [Math.sin(turn) * out * R, -Math.cos(turn) * out * R], shape = (list, color) => { g.fillStyle = color; g.beginPath(); list.forEach(([a, b, c1, d], i) => { if (!i) g.moveTo(...P(a, b)); else if (c1 === undefined) g.lineTo(...P(a, b)); else g.quadraticCurveTo(...P(a, b), ...P(c1, d)); }); g.closePath(); g.fill(); };
  for (const s of [1, -1]) {
    // two blades of color sweep back from over his eyes, and two from his chin
    for (const [color, k] of [[two, 0.09], [one, 0]]) {
      shape([[0.3, s * (0.02 - k)], [0.9, s * (0.3 - k), 2.3, s * (0.62 - k)], [2.4, s * (0.98 + k)], [1.3, s * (0.8 + k), 0.55, s * (0.95 + k)]], color);
      shape([[0.45, s * 3.14], [0.8, s * (2.5 - k), 2.2, s * (2.25 - k)], [2.2, s * (2.75 + k)], [1.4, s * 2.95, 1.25, s * 3.14]], color);
    }
  }
  // a stripe over the top
  for (const [color, w] of [[two, 0.17], [base, 0.12]]) { g.fillStyle = color; g.beginPath(); g.moveTo(-w * R * 0.35, -0.5 * R); g.lineTo(-w * R, -2.9 * R); g.lineTo(w * R, -2.9 * R); g.lineTo(w * R * 0.35, -0.5 * R); g.fill(); }
  // the logo on both sides, upright when seen from the side
  if (team.id || team.logo || team.name) for (const s of [1, -1]) { g.save(); g.translate(...P(1.36, s * 1.6)); g.scale(1, 1.25); drawLogo(g, 0, 0, 0.36 * R, team); g.restore(); }
  // a little shade where the shell turns away, so its shape reads
  const a = g.createRadialGradient(0, 0, R * 0.4, 0, 0, R * 3); a.addColorStop(0, "rgba(255,255,255,0.08)"); a.addColorStop(0.5, "rgba(0,0,0,0)"); a.addColorStop(1, "rgba(0,0,0,0.3)");
  g.fillStyle = a; g.fillRect(-W / 2, -W / 2, W, W);
  return texture(c, 4);
}
export function jerseyTexture({ team, num, name, letter, bg, fg, outline, trim, W = 512, pattern }) {
  const H = W / 2, c = canvas(W, H), g = c.getContext("2d");
  const span = JERSEY.y1 - JERSEY.y0, px = H / span, Y = (y) => H * (1 - (y - JERSEY.y0) / span), sx = (W * 0.42 / (JERSEY.half * 2)) / px;
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (pattern) pattern(g, W, H);
  if (trim) {
    const band = (x, w, y0, y1, col) => { g.fillStyle = col; g.fillRect(x, H * (1 - y1), w, H * (y1 - y0)); };
    band(0, W * 0.84, 0.03, 0.065, trim[0]); band(0, W * 0.84, 0.065, 0.12, trim[1]); band(0, W * 0.84, 0.12, 0.155, trim[0]);
    band(0, W * 0.84, 0.955, 1, trim[0]);
    band(W * 0.84, W * 0.16, 0.16, 0.22, trim[0]); band(W * 0.84, W * 0.16, 0.22, 0.34, trim[1]); band(W * 0.84, W * 0.16, 0.34, 0.4, trim[0]);
    band(W * 0.84, W * 0.16, 0.86, 1, trim[0]);
  }
  if (team) {
    g.save(); g.translate(W * 0.21, Y(1.37)); g.scale(sx, 1); drawLogo(g, 0, 0, 0.165 * px, team); g.restore();
  }
  if (num != null) {
    const text = (s, x, y, size, max, wt = 0.16, wide = sx) => {
      g.save(); g.translate(x, y); g.scale(wide, 1); g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      g.font = `900 ${size}px ${FONT}`;
      const w = g.measureText(s).width;
      if (w > max) g.scale(max / w, 1);
      g.lineWidth = size * wt; g.strokeStyle = outline; g.strokeText(s, 0, 0); g.fillStyle = fg; g.fillText(s, 0, 0);
      g.restore();
    };
    if (letter) text(letter, W * (0.21 + 0.075), Y(1.57), 0.1 * px, 0.12 * px, 0.12);      // over his heart
    text(String(num), W * 0.63, Y(1.33), 0.36 * px, 0.4 * px, 0.1);
    text(String(name || "").toUpperCase(), W * 0.63, Y(1.585), 0.092 * px, 0.42 * px, 0.12);
    text(String(num), W * 0.92, Y(1.45), 0.13 * px, 0.16 * px, 0.14, sx * 0.65);      // the sleeve's picture is stretched around his arm
  }
  // soft folds
  for (let i = 0; i < 26; i++) { const x = (i * 97.3 % 100) / 100 * W; const a = g.createLinearGradient(x - W * 0.012, 0, x + W * 0.012, 0); a.addColorStop(0, "rgba(0,0,0,0)"); a.addColorStop(0.5, i % 2 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.05)"); a.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = a; g.fillRect(x - W * 0.012, H * 0.3, W * 0.024, H * 0.7); }
  return texture(c, 4);
}
export const refereeStripes = (g, W, H) => { g.fillStyle = "#15171a"; for (let x = 0; x < W * 0.84; x += W * 0.042) g.fillRect(x, 0, W * 0.021, H); for (let y = 0; y < H; y += H / 9) g.fillRect(W * 0.84, y, W * 0.16, H / 18); };

export function drawScoreboard(c, v) {
  const g = c.getContext("2d"), { width: w, height: h } = c, side = w * 0.325, foot = h * 0.2, body = h - foot;
  const say = (text, x, y, size, color, weight = 900) => { g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.fillText(text, x, y); };
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "#070a10"; g.fillRect(0, 0, w, h);
  for (const [i, T] of v.teams.entries()) {
    const x = i ? w - side : 0, mid = x + side / 2;
    g.fillStyle = T.primary; g.fillRect(x, 0, side, body);
    const shade = g.createLinearGradient(0, 0, 0, body); shade.addColorStop(0, "rgba(255,255,255,.18)"); shade.addColorStop(0.45, "rgba(255,255,255,0)"); shade.addColorStop(1, "rgba(0,0,0,.35)");
    g.fillStyle = shade; g.fillRect(x, 0, side, body);
    g.fillStyle = T.secondary; g.fillRect(i ? x : side - w * 0.012, 0, w * 0.012, body);
    drawLogo(g, mid, h * 0.2, h * 0.17, T);
    // the score, in a dark box so it reads on any color
    g.fillStyle = "rgba(5,8,13,.85)"; g.beginPath(); g.roundRect(mid - side * 0.34, h * 0.4, side * 0.68, h * 0.36, h * 0.03); g.fill();
    say(v.score[i], mid, h * 0.59, h * 0.35, "#ffffff");
  }
  say(v.period, w / 2, h * 0.17, h * 0.15, "#ffd34d", 800);
  say(v.clock, w / 2, h * 0.42, h * 0.25, "#ffffff");
  g.fillStyle = "#26303d"; g.fillRect(w * 0.37, h * 0.58, w * 0.26, h * 0.012);
  say(v.shots?.[0] ?? 0, w * 0.385, h * 0.69, h * 0.13, "#ffffff"); say("SHOTS", w / 2, h * 0.69, h * 0.062, "#9fb0c4", 800); say(v.shots?.[1] ?? 0, w * 0.615, h * 0.69, h * 0.13, "#ffffff");
  // what's going on, along the bottom
  g.fillStyle = v.msg ? "#c4161c" : "#121822"; g.fillRect(0, body, w, foot);
  const text = v.msg || "CARZZY HOCKEY LEAGUE"; let s = foot * (v.msg ? 0.72 : 0.5);
  do { g.font = `900 ${s}px ${FONT}`; s -= 2; } while (g.measureText(text).width > w * 0.92 && s > 8);
  g.fillStyle = v.msg ? "#ffffff" : "#8b97a6"; g.fillText(text, w / 2, body + foot / 2);
}
