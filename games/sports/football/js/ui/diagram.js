// Play-card diagrams drawn on canvas.
import { FORMATIONS, ROUTES, ROUTE_END, DEF_FORMATIONS, COVERAGES, ZONES, underneathZones } from "../engine/playbook.js";

const KEY_COLORS = ["#2f80ed", "#eb5757", "#27ae60", "#f2c94c", "#9b51e0"];

function setup(cv, w = 392, h = 240) {
  cv.width = w; cv.height = h;
  const g = cv.getContext("2d");
  g.fillStyle = "#1f4f2a"; g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(255,255,255,0.12)"; g.lineWidth = 1;
  return g;
}

// map [lat, depth] (yards) to canvas; LOS at 62% height for offense
function mapper(w, h, losFrac = 0.66, depthUp = 22, latSpan = 25) {
  const sx = w / (latSpan * 2), sy = (h * losFrac) / depthUp;
  return (lat, depth) => [w / 2 + lat * sx, h * losFrac - depth * sy];
}

function arrowHead(g, x1, y1, x2, y2, size = 7) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  g.beginPath();
  g.moveTo(x2, y2);
  g.lineTo(x2 - size * Math.cos(a - 0.45), y2 - size * Math.sin(a - 0.45));
  g.lineTo(x2 - size * Math.cos(a + 0.45), y2 - size * Math.sin(a + 0.45));
  g.closePath(); g.fill();
}

function yardLines(g, w, h, M) {
  for (let d = -10; d <= 25; d += 5) {
    const [, y] = M(0, d);
    g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
  }
}

// los: yards from your own goal line. Near the other one the end zone is drawn, and routes stop inside it.
export function drawOffensePlay(cv, play, flip = 1, color = "#ffffff", los = 0) {
  const w = 392, h = 240;
  const g = setup(cv, w, h);
  const M = mapper(w, h, 0.68, 22);
  yardLines(g, w, h, M);
  const room = ROUTE_END + 50 - los;
  if (los > 78) {
    const goal = M(0, 100 - los)[1], back = M(0, 110 - los)[1];
    g.fillStyle = "rgba(0,0,0,0.45)"; g.fillRect(0, back - h, w, h);
    g.fillStyle = "rgba(255,210,63,0.16)"; g.fillRect(0, back, w, goal - back);
    g.fillStyle = "#ffffff"; g.fillRect(0, goal - 1, w, 2); g.fillRect(0, back - 1, w, 2);
  }
  const [, losY] = M(0, 0);
  g.strokeStyle = "rgba(90,160,255,0.9)"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, losY); g.lineTo(w, losY); g.stroke();
  const form = FORMATIONS[play.form];
  if (!form) return;
  const slots = form.slots;
  const lw = 3.2;
  // keys like the engine: progression order first
  const keys = {};
  if (play.type === "pass") {
    let k = 1;
    const order = [...(play.pass?.prog || [])];
    for (const s of Object.keys(play.as || {})) if (!order.includes(s) && play.as[s] !== "block") order.push(s);
    for (const s of order) { const a = play.as?.[s]; if (!a || a === "block" || !slots[s]) continue; keys[s] = k++; if (k > 5) break; }
  }
  // routes
  for (const [slot, pos] of Object.entries(slots)) {
    let a = play.as?.[slot];
    const lat0 = pos[0] * flip, d0 = pos[1];
    if (a === "block" || (!a && /^(WR|TE|RB|FB)/.test(slot) && play.type === "pass")) {
      if (a === "block") {
        const [x, y] = M(lat0, d0);
        g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 9); g.moveTo(x - 6, y - 9); g.lineTo(x + 6, y - 9); g.stroke();
      }
      continue;
    }
    if (!a) continue;
    if (typeof a === "string") a = { r: a };
    const R = ROUTES[a.r];
    if (!R) continue;
    const out = a.d != null ? a.d * flip : Math.abs(lat0) > 0.6 ? Math.sign(lat0) : flip;
    const col = keys[slot] ? KEY_COLORS[keys[slot] - 1] : "#dddddd";
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = lw;
    g.beginPath();
    let [px, py] = M(lat0, d0);
    g.moveTo(px, py);
    let lx = px, ly = py;
    for (const [o, d] of R.pts) {
      const dd = Math.min(d, 21, room - d0);
      const k = d > 21 ? 21 / d : 1;
      const [x, y] = M(Math.max(-24.5, Math.min(24.5, lat0 + o * out * k)), d0 + dd);
      g.lineTo(x, y);
      lx = px; ly = py; px = x; py = y;
      if (d > 21) break;
    }
    g.stroke();
    arrowHead(g, lx, ly, px, py, 9);
  }
  // run path
  if (play.type === "run" && play.run) {
    const c = slots[play.run.carrier || "RB"] || slots.RB || slots.QB;
    if (c) {
      g.strokeStyle = "#ffd23f"; g.fillStyle = "#ffd23f"; g.lineWidth = 4;
      g.beginPath();
      let [px, py] = M(c[0] * flip, c[1]);
      g.moveTo(px, py);
      let lx = px, ly = py;
      const pts = [];
      if (play.run.mesh) pts.push(play.run.mesh);
      for (const p of play.run.path || []) pts.push(p);
      for (const [l, d] of pts) { const [x, y] = M(l * flip, Math.min(d, 12)); g.lineTo(x, y); lx = px; ly = py; px = x; py = y; }
      g.stroke();
      arrowHead(g, lx, ly, px, py, 10);
    }
    if (play.run.pull) for (const pl of play.run.pull) {
      const s = slots[pl.slot];
      if (!s) continue;
      g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 2; g.setLineDash([5, 4]);
      g.beginPath();
      let [x0, y0] = M(s[0] * flip, s[1]);
      g.moveTo(x0, y0);
      for (const [l, d] of pl.path) { const [x, y] = M(l * flip, d); g.lineTo(x, y); }
      g.stroke(); g.setLineDash([]);
    }
  }
  if (play.pass?.boot || play.pass?.pa) {
    const q = slots.QB;
    if (q && play.pass.boot) {
      g.strokeStyle = "rgba(255,255,255,0.8)"; g.setLineDash([4, 4]); g.lineWidth = 2;
      const [x0, y0] = M(q[0] * flip, q[1]);
      const [x1, y1] = M(play.pass.boot[0] * flip, play.pass.boot[1]);
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]);
    }
  }
  // players
  for (const [slot, pos] of Object.entries(slots)) {
    const [x, y] = M(pos[0] * flip, pos[1]);
    g.beginPath(); g.arc(x, y, 6.5, 0, Math.PI * 2);
    g.fillStyle = slot === "C" ? "#ffffff" : color; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = "#111"; g.stroke();
    if (keys[slot]) {
      g.fillStyle = KEY_COLORS[keys[slot] - 1];
      g.beginPath(); g.arc(x + 9, y + 9, 7, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.font = "bold 10px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(keys[slot]), x + 9, y + 9.5);
    }
  }
}

export function drawDefensePlay(cv, dp, color = "#ffffff") {
  const w = 392, h = 240;
  const g = setup(cv, w, h);
  // defense view: LOS near the bottom, defense above
  const M = (lat, depth) => [w / 2 + lat * (w / 50), h * 0.82 - depth * (h * 0.78 / 22)];
  for (let d = 0; d <= 20; d += 5) { const [, y] = M(0, d); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  const [, losY] = M(0, 0);
  g.strokeStyle = "rgba(90,160,255,0.9)"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, losY); g.lineTo(w, losY); g.stroke();
  const form = DEF_FORMATIONS[dp.form];
  if (!form) return;
  const cov = COVERAGES[dp.cov] || COVERAGES.cover3;
  const slots = form.slots;
  const dl = new Set(["DE1", "DE2", "DT1", "DT2", "NT"]);
  const blitz = new Set(dp.blitz || []);
  // zones
  const ell = (Z, fill, stroke) => {
    const [x, y] = M(Z.c[0], Math.min(Z.c[1], 19));
    g.beginPath();
    g.ellipse(x, y, Z.rx * (w / 50), Math.min(Z.rz, 8) * (h * 0.78 / 22) * 0.75, 0, 0, Math.PI * 2);
    g.fillStyle = fill; g.fill(); g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke();
  };
  for (const z of cov.deep) ell(ZONES[z], "rgba(47,128,237,0.35)", "rgba(120,180,255,0.9)");
  const coverPlayers = Object.keys(slots).filter((s) => !dl.has(s) && !blitz.has(s));
  const nUnder = coverPlayers.length - cov.deep.length;
  if (!cov.man) for (const z of underneathZones(nUnder)) ell(ZONES[z], "rgba(242,201,76,0.28)", "rgba(242,201,76,0.9)");
  // blitz/rush arrows
  for (const [slot, [lat, depth]] of Object.entries(slots)) {
    const [x, y] = M(lat, depth);
    if (dl.has(slot) || blitz.has(slot)) {
      g.strokeStyle = blitz.has(slot) ? "#ff5a3c" : "rgba(255,255,255,0.55)";
      g.fillStyle = g.strokeStyle;
      g.lineWidth = blitz.has(slot) ? 3 : 2;
      const [tx, ty] = M(lat * 0.6, -3);
      g.beginPath(); g.moveTo(x, y); g.lineTo(tx, ty); g.stroke();
      arrowHead(g, x, y, tx, ty, 8);
    }
  }
  for (const [slot, [lat, depth]] of Object.entries(slots)) {
    const [x, y] = M(lat, depth);
    const c = blitz.has(slot) ? "#ff5a3c" : color;
    g.lineJoin = "round"; g.lineCap = "round";
    if (dl.has(slot)) {
      // defensive linemen: a down-pointing triangle
      g.beginPath(); g.moveTo(x - 6, y - 5); g.lineTo(x + 6, y - 5); g.lineTo(x, y + 6); g.closePath();
      g.lineWidth = 3; g.strokeStyle = "#111"; g.stroke();
      g.fillStyle = c; g.fill();
    } else {
      // everyone else: an X
      g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5);
      g.lineWidth = 5; g.strokeStyle = "#111"; g.stroke();
      g.lineWidth = 2.6; g.strokeStyle = c; g.stroke();
    }
  }
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.font = "bold 13px sans-serif"; g.textAlign = "left";
  g.fillText(cov.man ? `${cov.name} · MAN` : cov.name, 8, 16);
}
