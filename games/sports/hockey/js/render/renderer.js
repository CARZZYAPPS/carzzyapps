// Draws a hockey game (a Match, or an online Mirror of one): arena, players, puck, effects and cameras.
import * as THREE from "three";
import { clamp, fmtClock } from "../../../football/js/engine/util.js";
import { RINK, SCALE, TEAMS, DROP_FALL, CELLY, BENCH_Z, BENCH_GAP, makeTeam, lineupOf } from "../engine/data.js";
import { Arena, glowTexture } from "./rink.js";
import { PlayerModel, TeamLook } from "./players.js";
import { Mirror } from "./mirror.js";
import { IceWear } from "./ice-wear.js";
import { LightShow } from "./light-show.js";
import { Zamboni } from "./zamboni.js";
import { canvas, texture } from "./textures.js";

const { L, W, GOAL, NET_W, NET_H } = RINK;
export const CAMERAS = [
  { id: "behind", name: "Behind", desc: "Up the ice, following the puck" }, { id: "close", name: "Close", desc: "Low and right behind the puck" },
  { id: "broadcast", name: "Broadcast", desc: "From the side, like on TV" }, { id: "high", name: "Overhead", desc: "High up, the whole zone in view" },
];
const SNOW = ["#ffffff", "#dce9f4", "#7fa6c6"].map((c) => new THREE.Color(c)), CLOUD = new THREE.Color("#a6c1d8");
function flake() {      // a small, crisp dot
  const c = canvas(32, 32), g = c.getContext("2d"), a = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  a.addColorStop(0, "#fff"); a.addColorStop(0.6, "#fff"); a.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = a; g.fillRect(0, 0, 32, 32);
  return texture(c, 1);
}
const REF = { id: "ref", num: 0, last: "Ref", first: "The", pos: "REF", hand: "L" };

// How to draw less when the computer can't keep up, step by step (see pace):
// the sharpest picture allowed, how many sit on each bench, and how often the shadows are redrawn.
const EASE = [[1.5, 10, 1], [1.25, 8, 1], [1, 6, 2], [0.8, 5, 3], [0.65, 4, 4], [0.5, 3, 4]], EASE_KEY = "carzzyhockey.ease";

export function makeReflections(renderer, neon = false) {
  const scene = new THREE.Scene(), g = new THREE.SphereGeometry(10, 24, 16), P = g.attributes.position, col = [];
  const [sky, low, ground] = (neon ? ["#0a0820", "#2b1f66", "#1a2350"] : ["#1a2230", "#5a6675", "#dfe9f2"]).map((c) => new THREE.Color(c));
  for (let i = 0; i < P.count; i++) { const y = P.getY(i) / 10, c = y > 0 ? low.clone().lerp(sky, Math.min(1, y * 1.8)) : low.clone().lerp(ground, Math.min(1, -y * 4)); col.push(c.r, c.g, c.b); }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const lamp = new THREE.MeshBasicMaterial({ color: neon ? new THREE.Color(9, 6, 20) : new THREE.Color(15, 15, 16) }), box = new THREE.BoxGeometry(1.4, 0.15, 0.4);
  for (const x of [-4, -1.5, 1.5, 4]) for (const z of [-5, -2, 2, 5]) { const m = new THREE.Mesh(box, lamp); m.position.set(x, 6, z); scene.add(m); }
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(scene, 0.02);
  pm.dispose();
  return rt;
}

const DARK = [0.17, 0.2, 1.3];   // how much of the main light, the light from all around and the light from behind is left in the opening scene
export class Renderer {
  constructor(el, settings) {
    this.settings = settings;
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: settings.quality !== "low", powerPreference: "high-performance" });
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.02;
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 260);
    this.cam = new THREE.Vector3(0, 12, -30); this.look = new THREE.Vector3();
    this.scene = new THREE.Scene();
    this.time = 0; this.shake = 0; this.excite = 0.15;
    this.ease = 0; this.quality = settings.quality; this.pacing = { n: 0, sum: 0, good: 0, climbs: 0, from: 0, off: false };
    try { this.ease = clamp(Math.round(+localStorage.getItem(EASE_KEY)) || 0, 0, EASE.length - 1); } catch { /* storage blocked */ }
    this.resize();
  }
  resize() {
    const box = this.gl.domElement.parentElement, w = box.clientWidth || innerWidth, h = box.clientHeight || innerHeight, q = this.settings.quality;
    if (q !== this.quality) { this.quality = q; this.setEase(0); this.pacing = { n: 0, sum: 0, good: 0, climbs: 0, from: 0, off: false }; }
    this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, q === "high" ? 1.5 : q === "medium" ? 1.25 : 0.9, EASE[this.ease][0]));
    this.gl.setSize(w, h, false);
    this.w = w; this.h = h;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // The graphics chip, or the program standing in for one.
  get gpu() { const g = this.gl.getContext(), x = g.getExtension("WEBGL_debug_renderer_info"); return String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); }
  setEase(n) {
    this.ease = n;
    try { localStorage.setItem(EASE_KEY, n); } catch { /* storage blocked */ }
  }
  // Watches how long frames take (ms: since the last one) and draws less while they're slow, or more again once there's room.
  pace(ms) {
    const P = this.pacing;
    if (P.off || !this.root || ms <= 0) return;
    P.sum += Math.min(ms, 60); P.n++;   // one long wait shouldn't count for much
    if (P.sum < 1000) return;
    const avg = P.sum / P.n, was = this.ease;
    P.sum = P.n = 0;
    if (this.settle) { this.settle--; return; }
    if (avg > 19) {
      P.good = 0;
      if (P.up) { P.climbs++; P.up = false; }
      P.from ||= avg;
      if (this.ease < EASE.length - 1) this.ease = Math.min(EASE.length - 1, this.ease + (avg > 34 ? 2 : 1));
      else if (avg > P.from * 0.85) { this.ease = 2; P.off = true; }   // drawing less didn't help (a 30 Hz screen, or saving battery)
    } else {
      P.from = 0;
      if (++P.good > 45) { P.good = 0; P.up = false; if (this.ease && P.climbs < 1) { this.ease--; P.up = true; } }
    }
    if (this.ease !== was) { this.setEase(this.ease); this.resize(); }
  }

  clear() {
    if (!this.root) return;
    this.arena?.dispose(); this.mirror?.dispose(); this.mirror = null; this.wear?.dispose(); this.wear = null;
    for (const m of [...this.players, ...this.extras]) m.dispose();
    for (const l of this.looks) l.dispose();
    this.root.traverse((o) => { if (o.isMesh || o.isPoints || o.isLineSegments) { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { if (m.map && m.map !== glowTexture()) m.map.dispose(); m.dispose(); } } });
    this.env?.dispose();
    this.scene.remove(this.root); this.root = null;
  }

  // Sets up an arena for two teams.
  build({ home, away, style = "classic" }) {
    this.clear();
    this.settle = 2; this.prep = [];   // the first seconds are always slow
    const q = this.settings.quality, hi = q === "high", shadows = this.settings.shadows && q !== "low";
    this.style = style;
    const root = this.root = new THREE.Group(); this.scene.add(root);
    const neon = style === "neon", outdoor = style === "outdoor";
    this.gl.shadowMap.enabled = shadows;
    this.env = makeReflections(this.gl, neon); const env = this.env.texture;
    this.scene.background = new THREE.Color(outdoor ? "#31486b" : "#07090e");
    this.scene.fog = outdoor ? new THREE.Fog("#31486b", 50, 130) : new THREE.Fog("#07090e", 60, 140);
    root.add(this.sky = new THREE.HemisphereLight(neon ? "#8f8cff" : "#eaf2ff", neon ? "#1b1d4a" : "#b9c6d2", neon ? 1.7 : 0.72));
    const sun = this.sun = new THREE.DirectionalLight(neon ? "#c9b8ff" : outdoor ? "#ffe3bd" : "#ffffff", neon ? 2.6 : 2.75);
    sun.castShadow = shadows; sun.shadow.mapSize.setScalar(hi ? 2048 : 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -W - 4, right: W + 4, top: 28, bottom: -28, near: 1, far: 66 }); sun.shadow.radius = 3;
    root.add(sun, sun.target);
    // light from the other side of the roof, low and cool, so players stand out from the ice
    const rim = this.rim = new THREE.DirectionalLight(neon ? "#7df9ff" : "#cfe2ff", outdoor ? 0.5 : 0.9); rim.position.set(-14, 9, 20); root.add(rim);
    this.show = outdoor ? null : new LightShow(root); this.house = 1; this.iceC = null; this.lamps = [sun, this.sky, rim].map((l) => [l, l.intensity]); // (under the open sky there are no lights to turn off)
    this.teams = [home, away];
    this.arena = new Arena(root, { home, away, style, quality: q, env });
    const o = { hi, env, texW: hi ? 768 : 384, detail: q === "low" ? 0.45 : 0.7 };
    this.looks = [new TeamLook(home, true, o), new TeamLook(away, false, o), new TeamLook(home, false, { ...o, texW: 256, ref: true })];
    this.players = [];
    for (let i = 0; i < 12; i++) { const m = new PlayerModel(this.looks[i < 6 ? 0 : 1], shadows); m.root.visible = false; root.add(m.root); this.players.push(m); }
    this.ref = new PlayerModel(this.looks[2], shadows); this.ref.setPlayer(REF, false); root.add(this.ref.root);
    this.refB = { x: 3, z: 3, vx: 0, vz: 0, face: 0, k: 9, act: null, wind: -1, blockT: 0, dekeT: 0, down: 0 };
    this.extras = [this.ref];
    // whoever isn't on the ice sits on his team's bench (as many as fit), or in the penalty box
    this.benchUp = [false, false]; this.seats = hi ? 10 : q === "low" ? 5 : 8;
    const sitter = (s, p, x, z, turn) => { const m = new PlayerModel(this.looks[s], false); root.add(m.root); m.seat = { x, z, turn }; m.far = true; m.setPlayer(p); this.sit(m); this.extras.push(m); return m; };
    this.benches = this.teams.map((T, s) => { const L = lineupOf(T), out = [...[1, 2, 3].flatMap((n) => [L.LW[n], L.C[n], L.RW[n]]), ...L.D.slice(2)].filter(Boolean); return Array.from({ length: this.seats }, (_, i) => sitter(s, i ? out[(i - 1) % out.length] : L.G[1] || out[0], -W - 1.65, 0, Math.PI / 2)); });
    this.boxes = this.teams.map((T, s) => [0, 1].map((i) => sitter(s, T.roster[i], W + 1.55, 0, -Math.PI / 2)));
    // soft shade right under everyone, where the skates meet the ice
    const sg = new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), sm = new THREE.MeshBasicMaterial({ map: glowTexture(), color: "#0a1424", transparent: true, opacity: neon ? 0.5 : 0.34, depthWrite: false });
    this.shade = [...this.players, this.ref].map(() => { const m = new THREE.Mesh(sg, sm); m.renderOrder = 1; root.add(m); return m; });
    // ---- the puck, a halo so it's easy to follow, and its trail
    const fx = this.settings.puckFx, gold = fx === "gold";
    this.puck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.045, 24), new THREE.MeshStandardMaterial(gold ? { color: "#ffc93a", metalness: 0.9, roughness: 0.2, envMap: env, emissive: "#6b4a00", emissiveIntensity: 0.6 } : { color: neon ? "#ffffff" : "#0b0c0e", roughness: 0.55, emissive: neon ? "#7df9ff" : "#000", emissiveIntensity: 0.9 }));
    this.puck.castShadow = shadows; root.add(this.puck);
    const flat = (r0, r1, color, op) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; root.add(m); return m; };
    this.halo = flat(0.2, 0.27, gold ? "#ffb300" : "#ff5a1f", 0.55);
    const TR = this.trailN = 22, tg = new THREE.BufferGeometry(), idx = [];
    tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TR * 6), 3)); tg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(TR * 8), 4));
    for (let i = 0; i < TR - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    tg.setIndex(idx);
    this.trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: fx === "none" && !neon ? THREE.NormalBlending : THREE.AdditiveBlending })); this.trail.frustumCulled = false; root.add(this.trail);
    this.trailPts = []; this.held = new THREE.Vector3(); this.off = new THREE.Vector3(); this.offT = 0;
    this.trailC = fx === "fire" ? [new THREE.Color("#ffd44a"), new THREE.Color("#ff2a00")] : fx === "comet" || neon ? [new THREE.Color("#c8f4ff"), new THREE.Color("#2d7dff")] : gold ? [new THREE.Color("#fff0a8"), new THREE.Color("#ffb000")] : [new THREE.Color("#5b6d7d"), new THREE.Color("#8aa0b2")];
    // ---- markers: who you control, who gets a pass, where the shot is aimed
    this.ring = flat(0.62, 0.74, "#ffffff", 0.95); this.ring2 = flat(0.62, 0.7, "#ffffff", 0.45);
    const arrow = new THREE.Shape([new THREE.Vector2(0, 0.42), new THREE.Vector2(0.24, 0.08), new THREE.Vector2(-0.24, 0.08)]);
    this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(arrow), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false })); this.arrow.renderOrder = 9; root.add(this.arrow);
    this.puckArrow = new THREE.Mesh(this.arrow.geometry, new THREE.MeshBasicMaterial({ color: "#ff7a1f", transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false })); this.puckArrow.renderOrder = 9; root.add(this.puckArrow);
    this.passRing = flat(0.5, 0.6, "#ffd34d", 0.8);
    const rc = canvas(128, 128), g = rc.getContext("2d"); g.strokeStyle = "#ffdf5a"; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 42, 0, 7); g.moveTo(64, 4); g.lineTo(64, 40); g.moveTo(64, 88); g.lineTo(64, 124); g.moveTo(4, 64); g.lineTo(40, 64); g.moveTo(88, 64); g.lineTo(124, 64); g.stroke();
    this.aim = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), new THREE.MeshBasicMaterial({ map: texture(rc, 1), transparent: true, depthTest: false })); this.aim.renderOrder = 10; root.add(this.aim);
    // the tutorial's "over here": a ring and a beam of light
    this.mark = new THREE.Group(); this.mark.visible = false; root.add(this.mark);
    const mm = (o) => new THREE.MeshBasicMaterial({ color: "#ffd23f", transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o });
    this.markRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), mm({ opacity: 0.95 })); this.markRing.rotation.x = -Math.PI / 2; this.markRing.position.y = 0.03; this.markRing.renderOrder = 3;
    this.markBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 7, 32, 1, true), mm({ opacity: 0.2 })); this.markBeam.position.y = 3.5; this.markBeam.renderOrder = 6;
    this.mark.add(this.markRing, this.markBeam);
    // ---- snow from the skates, and confetti
    this.bits = this.pool(q === "low" ? 220 : 900, 0.1, "#ffffff", 0.95, flake()); this.mist = this.pool(q === "low" ? 60 : 260, 0.95, "#ffffff", 0.7); this.paper = this.pool(q === "low" ? 150 : 700, 0.17, null, 1);
    this.seen = {}; this.lastPhase = null;
    for (let s = 0; s < 2; s++) for (const p of this.teams[s].roster) this.prep.push([s, p, true], [s, p], [s, p, "far"]);
    if (q !== "low") {
      const m = this.mirror = new Mirror(this.gl, this.arena.ice, this.mirrorK = outdoor ? 0.55 : neon ? 1 : 0.85);
      m.show(...this.arena.mirrored, ...this.players.map((p) => p.root), this.ref.root, this.puck, this.arena.jumbo);
      for (const o of root.children) if (o.isLight) o.layers.enable(1);
    }
    this.wear = new IceWear(this.gl, this.arena.ice, style, q, !!this.mirror); this.wearOf = null;
    this.zam = new Zamboni(root, home, shadows); this.mirror?.show(this.zam.root);
    this.warm();
  }
  // Marks on the ice: fresh at the start of every period, but a game picked up in the middle has been skated on.
  wearIn(M) {
    const w = this.wear, key = `${M.period}`;
    if (this.wearOf !== key || M.clock > this.wearClock + 60) {
      w.wipe(); w.seed(M.phase === "intermission" ? 1 : 0.1 + 0.8 * clamp(1 - M.clock / 1200, 0, 1)); this.wearOf = key;
    }
    this.wearClock = M.clock;
  }
  // Sits him down: leaning on his knees, his stick standing next to him.
  sit(m) {
    const n = m.seat, own = (m.p.num || 0) % 5, side = m.p.hand === "R" ? -1 : 1;
    m.cut();
    m.animate({ face: n.turn, vx: 0, vz: 0, k: 1, wind: -1, blockT: 0, dekeT: 0, down: 0, act: null }, 1);
    m.legs.forEach((l, i) => { l.hp.rotation.set(-1.45, 0, (i ? -1 : 1) * (0.12 + own * 0.03)); l.kn.rotation.set(1.5, 0, 0); l.ft.rotation.set(0, 0, 0); });
    m.arms.forEach((a, i) => { const s = i ? -1 : 1; a.sh.rotation.set(-0.5 - own * 0.04, 0, s * 0.16); a.el.rotation.set(-0.75, 0, -s * 0.1); a.wa.rotation.set(0, 0, 0); });
    m.lean0 = 0.16 + own * 0.05; m.body.position.y = 1.0; m.body.rotation.set(m.lean0, 0, 0); m.chest.rotation.set(0.1, 0, 0); m.look0 = 0;
    m.stick.position.set(side * 0.36, 0.42, 0.62); m.stick.rotation.set(Math.PI - 0.12, side * 1.3, 0);
    m.root.rotation.y = n.turn; m.root.position.set(n.x, n.x > 0 ? 0.1 : -0.2, n.z);
  }
  // Someone sitting down watches the puck.
  watch(m, dt, M) {
    const n = m.seat, own = m.p.num, d = Math.atan2(M.puck.x - n.x, M.puck.z - n.z) - n.turn, to = clamp(Math.atan2(Math.sin(d), Math.cos(d)), -1.15, 1.15);
    m.look0 += (to - m.look0) * (1 - Math.exp(-dt * (2.5 + own % 4)));
    m.head.rotation.set(-m.lean0 + 0.05, m.look0 * 0.75, 0); m.chest.rotation.y = m.look0 * 0.2;
    m.body.rotation.x = m.lean0 + Math.sin(this.time * (0.5 + own % 7 * 0.06) + own) * 0.025;
  }
  // The benches and penalty boxes. When a line changes, whoever comes off takes the seat of a man who went on. They sit
  // until their team scores: then they jump up and cheer, and hold their fists out over the boards as the line that
  // scored comes past.
  moveBenches(dt, M) {
    const film = this.mode === "opening" || M.phase === "intermission", replay = this.mode === "replay";
    const up = M.phase === "goal" && M.scorerBody >= 0 && !replay ? Math.floor(M.scorerBody / 6) : -1, passing = up >= 0 && M.pt > CELLY ? M.bodies.filter((b) => b.on && b.act?.k === "bump") : [];
    const seats = Math.min(this.seats, EASE[this.ease][1]), jailed = M.box || [], was = this.wasOut || new Set(), out = new Set(jailed.map((q) => q.id));
    for (const b of M.bodies) if (b.on && b.p) out.add(b.p.id);
    if (!replay) this.wasOut = out;
    this.benchGap = seats > 1 ? Math.min(BENCH_GAP, 8 / (seats - 1)) : 0;
    this.benches.forEach((list, s) => {
      const on = s === up, sitting = new Set(list.slice(0, seats).map((m) => m.p.id)), T = this.teams[s];
      let free = null;
      list.forEach((m, i) => {
        m.root.visible = !film && i < seats;
        if (!m.root.visible) return;
        m.seat.z = (s ? -BENCH_Z : BENCH_Z) + (i - (seats - 1) / 2) * this.benchGap;
        // his seat goes to someone else once he's on the ice or in the box (in a replay everyone stays put)
        if (out.has(m.p.id) && !replay) {
          free ||= T.roster.filter((p) => !p.inj && !out.has(p.id) && !sitting.has(p.id)).sort((a, b) => was.has(b.id) - was.has(a.id));      // first whoever just came off
          const p = free.find((q) => !this.prep.some((w) => w[1] === q));      // someone who's ready to be drawn
          if (!p) { m.root.visible = false; return; }
          free.splice(free.indexOf(p), 1); sitting.add(p.id); m.setPlayer(p); this.sit(m);
        }
        if (!on) { if (this.benchUp[s]) { m.setFar(true); this.sit(m); } m.root.position.z = m.seat.z; this.watch(m, dt, M); return; }
        const z = m.seat.z, near = Math.min(9, ...passing.map((b) => Math.abs(b.z - z)));
        if (!this.benchUp[s]) { m.cut(); if (!this.prep.some((w) => w[1] === m.p)) m.setFar(false); }
        const act = passing.length ? { k: "bump", t: M.pt, v: i % 2 ? 1 : -1, front: true } : { k: "cheer", t: M.pt - i * 0.13, v: i % 3 ? 12 : 0 };
        m.animate({ i, face: Math.PI / 2, vx: 0, vz: 0, k: 1, wind: -1, blockT: 0, dekeT: 0, down: 0, act }, dt, { time: this.time, reach: near < 2.4 ? 0.45 + 0.55 * Math.exp(-near * near * 5) : 0.2 });
        m.root.rotation.y = Math.PI / 2; m.root.position.set(-W - 0.72, m.root.position.y + 0.2, z);
      });
      for (const m of list) m.stick.visible = !on;
      this.benchUp[s] = on;
      // the penalty box: on the side he comes back on from
      const mine = jailed.filter((q) => q.side === s);
      this.boxes[s].forEach((m, i) => {
        const p = mine[i] && T.roster.find((q) => q.id === mine[i].id), z = -3 * M.att(s) + (i - 0.5) * 1.3;
        m.root.visible = !film && !!p;
        if (!p) return;
        if (m.p !== p || m.seat.z !== z) { m.seat.z = z; m.setPlayer(p); this.sit(m); }
        this.watch(m, dt, M);
      });
    });
  }
  // Draws everything once, very small: the first time something is drawn is slow, and that shouldn't be in the middle of a play.
  warm() {
    const all = [];
    this.players.forEach((m, i) => { const T = this.teams[i < 6 ? 0 : 1].roster, g = T.filter((p) => p.pos === "G"), o = T.filter((p) => p.pos !== "G"); m.setPlayer(i % 6 === 5 ? g[0] : o[i % 6], i % 6 === 5); });
    this.root.traverse((o) => { all.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    this.mirror?.draw(this.scene, this.camera);
    this.gl.setViewport(0, 0, 8, 8);
    this.gl.shadowMap.needsUpdate = true;
    this.gl.render(this.scene, this.camera);
    for (const [o, v, f] of all) { o.visible = v; o.frustumCulled = f; }
    this.gl.setViewport(0, 0, this.w, this.h);
  }
  pool(n, size, color, opacity, map) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3).fill(-50);
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size, color: color || "#fff", vertexColors: true, transparent: true, opacity, depthWrite: false, map: map || (color ? glowTexture() : null) })); m.frustumCulled = false; this.root.add(m);
    return { m, n, i: 0, v: new Float32Array(n * 3), life: new Float32Array(n), pos };
  }
  emit(P, x, y, z, vx, vy, vz, life, color) {
    const i = P.i = (P.i + 1) % P.n;
    P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z; P.v[i * 3] = vx; P.v[i * 3 + 1] = vy; P.v[i * 3 + 2] = vz; P.life[i] = life;
    if (color) { P.m.geometry.attributes.color.setXYZ(i, color.r, color.g, color.b); P.m.geometry.attributes.color.needsUpdate = true; }
  }
  stepPool(P, dt, grav, drag) {
    for (let i = 0; i < P.n; i++) {
      if (P.life[i] <= 0) continue;
      P.life[i] -= dt;
      const k = i * 3;
      if (P.life[i] <= 0) { P.pos[k + 1] = -50; continue; }
      P.v[k + 1] -= grav * dt; const d = Math.max(0, 1 - drag * dt); P.v[k] *= d; P.v[k + 1] *= drag > 1 ? d : 1; P.v[k + 2] *= d;
      P.pos[k] += P.v[k] * dt; P.pos[k + 1] = Math.max(0.03, P.pos[k + 1] + P.v[k + 1] * dt); P.pos[k + 2] += P.v[k + 2] * dt;
    }
    P.m.geometry.attributes.position.needsUpdate = true;
  }
  spray(x, z, vx, vz, n = 10, up = 2.2) { for (let i = 0; i < n; i++) this.emit(this.bits, x + (Math.random() - 0.5) * 0.3, 0.05, z + (Math.random() - 0.5) * 0.3, vx * (0.3 + Math.random() * 0.6) + (Math.random() - 0.5) * 2, Math.random() * up, vz * (0.3 + Math.random() * 0.6) + (Math.random() - 0.5) * 2, 0.3 + Math.random() * 0.4, SNOW[i % 3]); }
  // White snow over white ice can't be seen, so it's shaded: a cool, darker cloud with bright flakes in it.
  stopSpray(b, sp, k, dt) {
    const dx = b.vx / sp, dz = b.vz / sp, low = this.settings.quality === "low" ? 0.4 : 1, hard = k * Math.min(1, sp / 5);
    const from = (P, out, up, life, color) => {
      const s = (Math.random() - 0.5) * 0.9, w = s * 2.4 + (Math.random() - 0.5) * 1.2;
      this.emit(P, b.x + dx * 0.25 - dz * s, 0.06, b.z + dz * 0.25 + dx * s, dx * out - dz * w, up, dz * out + dx * w, life, color);
    };
    for (let i = 0; i < 520 * hard * dt * low + Math.random() - 0.5; i++) from(this.bits, sp * (0.9 + Math.random() * 0.9) + 1.5, 1 + Math.random() * (1.6 + sp * 0.4), 0.4 + Math.random() * 0.45, SNOW[i % 3]);
    for (let i = 0; i < 170 * hard * dt * low + Math.random() - 0.5; i++) from(this.mist, sp * (0.95 + Math.random() * 0.7) + 1.2, 0.8 + Math.random() * (1.2 + sp * 0.3), 0.35 + Math.random() * 0.35, CLOUD);
  }
  confetti(team, n = 500) { const C = [team.primary, team.secondary, "#ffffff", team.accent || "#ffd34d"].map((c) => new THREE.Color(c)); for (let i = 0; i < n; i++) this.emit(this.paper, (Math.random() - 0.5) * 26, 11 + Math.random() * 9, this.look.z + (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 3, -Math.random() * 2, (Math.random() - 0.5) * 3, 5 + Math.random() * 4, C[i % 4]); }

  // Effects for something that happened (an event from the match).
  event(e, M) {
    const p = M.puck;
    if (e.t === "goal") { const A = M.att(e.side); this.arena.goal(A); this.shake = 0.5; this.excite = e.side === 0 ? 1 : Math.min(this.excite, 0.3); this.spray(p.x, A * GOAL, 0, 0, 24, 5); }
    else if (e.t === "hit") { this.shake = Math.max(this.shake, e.big ? 0.4 : 0.18); this.spray(e.x, e.z, 0, 0, e.big ? 34 : 16, 3); this.excite = Math.max(this.excite, e.big ? 0.75 : 0.5); }
    else if (e.t === "save") { this.excite = Math.max(this.excite, e.great ? 0.8 : 0.5); this.spray(p.x, p.z, 0, 0, 8); }
    else if (e.t === "post") { this.excite = Math.max(this.excite, 0.8); this.shake = Math.max(this.shake, 0.15); }
    else if (e.t === "shot" && e.v > 30) this.excite = Math.max(this.excite, 0.45);
    else if (e.t === "boards" && e.v > 14) { this.shake = Math.max(this.shake, 0.06); this.spray(e.x, e.z, 0, 0, 6); }
    else if (e.t === "final" && M.winner === 0) this.excite = 1;
  }

  // mode: a camera id, or "orbit" (menus), "opening" (this.film says from where: see opening.js), "replay" (this.shot says from where), "celebrate", "bumps" (the scorers passing their bench).
  setCamera(dt, M, side, ctrl) {
    const p = M.puck, o = this.settings, A = side < 0 ? 1 : M.att(side), c = ctrl >= 0 ? M.bodies[ctrl] : null, portrait = this.h > this.w;
    let mode = this.mode || o.camera, tx, ty, tz, lx, ly = 0.4, lz, fov = 46, snap = false, rate = 4.5;
    // Behind a goalie you're playing, the camera follows him only part of the way out of his net (end: which one). Following
    // all the way, a still mouse would keep pushing him out, and there'd never be room on the screen to point behind him.
    const inNet = (z, end) => { const home = end * (GOAL - 1.2); return home + (z - home) * 0.5; };
    if (this.zam.on) {        // riding along beside the Zamboni, which stays clear of the box score (dock: where that is)
      mode = "zam";
      const z = this.zam.at, f = 2.5 + Math.sin(this.time * 0.11 + 1) * 6, d = portrait ? 12 : 9, lim = W - 0.8;      // from the middle of the rink, now ahead of it and now behind
      tx = clamp(z.x + z.dx * f - z.dz * d, -lim, lim); tz = clamp(z.z + z.dz * f + z.dx * d, -L + 1, L - 1); ty = 3.1; fov = portrait ? 58 : 52; rate = 4;
      const ux = z.x - this.cam.x, uz = z.z - this.cam.z, u = Math.hypot(ux, uz) || 1, off = this.dock && !portrait ? u * 0.46 : 0;
      lx = z.x - uz / u * off; lz = z.z + ux / u * off; ly = this.dock && portrait ? -1.8 : 1;
    } else if (mode === "orbit") {
      const a = this.time * 0.05; tx = Math.sin(a) * 26; tz = Math.cos(a) * 37; ty = 10.5; lx = p.x * 0.2; lz = p.z * 0.35; fov = 42; rate = 2;
    } else if (mode === "opening") {
      [tx, ty, tz] = this.film.pos; [lx, ly, lz] = this.film.look; fov = portrait ? 62 : 46;
    } else if (mode === "bumps") {      // from the ice, looking into the bench as they come by
      const dir = M.bodies[M.scorerBody]?.vz < 0 ? -1 : 1, z = (M.scorerBody < 6 ? 1 : -1) * BENCH_Z;
      tx = -W + 3.6; ty = 1.75; tz = z + dir * (3.1 + (M.pt - CELLY) * 0.2); lx = -W; ly = 1.2; lz = z + dir * 0.3; fov = portrait ? 66 : 50; rate = 6;
    } else if (mode === "celebrate" && M.scorerBody >= 0) {
      // around him toward his face, the short way, so it never sweeps over his head
      const s = M.bodies[M.scorerBody], at = Math.atan2(this.cam.x - s.x, this.cam.z - s.z), d = s.face + (s.i % 2 ? 0.45 : -0.45) - at, a = at + clamp(Math.atan2(Math.sin(d), Math.cos(d)), -0.9, 0.9), lim = W - 0.6;
      tx = clamp(s.x + Math.sin(a) * 5.4, -lim, lim); tz = clamp(s.z + Math.cos(a) * 5.4, -L + 1, L - 1); ty = 2; lx = s.x; lz = s.z; ly = 1.25; rate = 3.4;
    } else if (mode === "replay" || mode === "celebrate") {
      const { from = "wide", end = Math.sign(p.z || 1), by = -1 } = this.shot || {}, s = by >= 0 ? M.bodies[by] : null;
      lx = p.x; lz = p.z; ly = 0.5; rate = 9;
      if (from === "stick" && s) { const c = this.shot.cam; tx = s.x + c.x; tz = s.z + c.z; ty = 0.95; lx = s.x + c.lx; lz = s.z + c.lz; ly = 0.62; fov = portrait ? 62 : 44; }      // close up on the stick (closeUpFrom in replay-shots.js)
      else if (from === "net") { tx = p.x * 0.25; ty = 2.5; tz = end * (GOAL + 3.6); fov = 52; }
      else if (from === "post") { tx = (p.x > 0 ? -1 : 1) * 4.5; ty = 1.5; tz = end * (GOAL + 1.6); fov = 50; }
      else if (from === "above") { const q = Math.abs(end * GOAL - p.z); tx = lx = p.x * 0.5; ty = 7 + q * 0.95; lz = (end * GOAL + p.z) / 2; tz = lz - end * 2.5; fov = 46; }
      else if (from === "shooter" && s) { tx = s.x * 1.06 + 0.7; ty = 1.9; tz = s.z - end * 3.6; lx = p.x * 0.4; ly = 0.8; lz = end * GOAL; fov = 46; }
      else if (from === "ice") { tx = (p.x > 0 ? -1 : 1) * (W - 5); ty = 1.6; tz = end * (GOAL - 6); fov = 34; }
      else { tx = -W - 6; ty = 8.5; tz = p.z * 0.85; lx = p.x * 0.8; fov = 34; rate = 6; }
    } else if (M.phase === "shootout") {
      const T = M.att(M.so.turn), mine = side >= 0 && M.so.turn !== side && ctrl >= 0, s = M.bodies[M.so.turn * 6];
      if (mine) { const g = M.bodies[ctrl], z = inNet(g.z, T); tx = g.x * 0.6; ty = 3.4; tz = z + T * 4.2; lx = s.x * 0.5; lz = z - T * 4.5; ly = 0.2; }   // from behind your goalie
      else { const u = clamp(s.z * T, -4, GOAL - 9); tx = s.x * 0.6; ty = 4.6; tz = T * (u - 7); lx = s.x * 0.4; lz = T * (u + 9); }
    } else {
      // follow the puck (the pointers show where your own player is)
      // low: with the puck deep in your own end the camera backs up a little, just enough to have your goalie in the picture
      const low = (v, floor) => v + (Math.min(v, floor) - v) * clamp((-GOAL + 18 - v) / 9, 0, 1);
      const fx = clamp(p.x, -W, W), fz = clamp(p.z, -L, L), lead = clamp((p.owner >= 0 ? M.bodies[p.owner].vz : p.vz) * 0.28, -3, 3);
      const u = fz * A;
      if (mode === "broadcast") { const z = clamp(fz + lead, -21.5 * SCALE, 21.5 * SCALE); tx = -A * (W + 15); ty = 14.5; tz = z * 0.88; lx = fx * 0.35 - A * 1.2; lz = z; fov = portrait ? 60 : 37; }
      else if (mode === "high") { const v = low(Math.min(u + lead * A, 20 * SCALE), -GOAL + 8); tx = fx * 0.3; ty = 23; tz = A * (v - 10); lx = fx * 0.45; lz = A * (v + 1.5); fov = portrait ? 62 : 44; }
      else if (mode === "close") { const v = low(Math.min(u + lead * A * 0.5, 26 * SCALE), -GOAL + 1.5); tx = fx * 0.86; ty = 4.3 + clamp(-v - 30, 0, 12) * 0.1; tz = A * (v - 8.2); lx = fx * 0.94; lz = A * (v + 5.5); fov = portrait ? 66 : 54; }
      else { const v = low(Math.min(u + lead * A, 21 * SCALE), -GOAL + 4.6); tx = fx * 0.58; ty = 7.6; tz = A * (v - 10.4); lx = fx * 0.68; lz = A * (v + 3.8); fov = portrait ? 67 : 48; }
    }
    // Playing in net: from behind it, looking up the ice.
    const net = !this.mode && c && M.isG(c) && M.phase !== "shootout" && M.phase !== "faceoff";
    if (net) { const far = clamp((Math.abs(p.z - c.z) - 12) / 40, 0, 1); 
      // near his net the camera follows only part of the way, and further out all the way. Behind the net it rises to look over the boards.
      const side = clamp(c.x, -3, 3), out = GOAL + c.z * A, z = -A * (GOAL - (out > 7 ? out - 2.9 : out > 1.2 ? 1.2 + (out - 1.2) * 0.5 : out)), back = clamp(-out / 4.6, 0, 1);
      tx = c.x - side * 0.45; ty = 4.1 + back * 2.6; tz = z - A * (6 - back * 4); lx = c.x - side * 0.3 + clamp(p.x - c.x, -9, 9) * 0.3; ly = 0.2 + far * 1.1; lz = z + A * 3; fov = portrait ? 70 : 54; rate = 7; }
    // A face-off: close in and off to the side, so the referee's hand and the dot aren't hidden behind your center.
    const face = !this.mode && side >= 0 && M.phase === "faceoff" && M.fo;
    if (face) { const r = this.refSide(face); tx = face.x - r * 5.2; ty = 3.5; tz = face.z - A * 2.9; lx = face.x + r * 0.3; ly = 0.7; lz = face.z; fov = portrait ? 62 : 44; }
    const key = `${mode === "orbit" ? "o" : this.mode === "replay" ? `replay${this.shot?.n}` : M.phase === "shootout" ? "s" + M.so.turn : net ? "net" : mode}${A}`;
    if (key !== this.camKey) { snap = this.camKey === undefined || mode === "replay" || mode === "bumps" || mode === "zam" || this.camKey.startsWith("zam") || this.wasReplay || net !== !!this.wasNet || M.phase === "shootout" || this.camKey.slice(-1) !== key.slice(-1); this.camKey = key; this.wasReplay = mode === "replay" || mode === "bumps"; this.wasNet = !!net; }
    if (face) snap = this.faceKey !== `${face.x},${face.z},${face.drop}`;
    this.faceKey = face ? `${face.x},${face.z},${face.drop}` : "";
    this.faceDir = face ? (o.camera === "broadcast" ? { fx: A, fz: 0, rx: 0, rz: A } : { fx: 0, fz: A, rx: -A, rz: 0 }) : null;
    const k = snap || mode === "opening" ? 1 : 1 - Math.exp(-dt * rate);
    this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k; this.cam.z += (tz - this.cam.z) * k;
    this.look.x += (lx - this.look.x) * k; this.look.y += (ly - this.look.y) * k; this.look.z += (lz - this.look.z) * k;
    this.shake = Math.max(0, this.shake - dt * 1.2);
    const q = o.shake ? this.shake * 0.35 : 0;
    this.camera.position.set(this.cam.x + (Math.random() - 0.5) * q, this.cam.y + (Math.random() - 0.5) * q, this.cam.z + (Math.random() - 0.5) * q);
    this.camera.lookAt(this.look);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * k; this.camera.updateProjectionMatrix(); }
    this.camera.updateMatrixWorld();
  }
  // Which way "up" and "right" on the screen are, on the ice. During a face-off, the same as in the play that follows.
  basis() { if (this.faceDir) return this.faceDir; const fx = this.look.x - this.cam.x, fz = this.look.z - this.cam.z, d = Math.hypot(fx, fz) || 1; return { fx: fx / d, fz: fz / d, rx: -fz / d, rz: fx / d }; }
  // A point of the page, seen on the ice: { x, z }. Above the far boards it's a long way off in that direction.
  ray(px, py) {
    const r = this.gl.domElement.getBoundingClientRect(), o = this.camera.position;
    return { o, d: new THREE.Vector3((px - r.left) / r.width * 2 - 1, 1 - (py - r.top) / r.height * 2, 0.5).unproject(this.camera).sub(o).normalize() };
  }
  groundPoint(px, py) {
    const { o, d } = this.ray(px, py), t = d.y < -0.02 ? Math.min(90, -o.y / d.y) : 90;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }
  // The same on the upright plane of a goal mouth: { x, y }, or null if it's behind the camera.
  netPoint(px, py, z) { const { o, d } = this.ray(px, py), t = (z - o.z) / d.z; return t > 0 && Number.isFinite(t) ? { x: o.x + d.x * t, y: o.y + d.y * t } : null; }
  project(x, y, z) { const v = new THREE.Vector3(x, y, z).project(this.camera); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h, behind: v.z > 1 }; }

  // o: { side (whose view, -1 for nobody's), ctrl, passTo, aim, still (draw without moving anything on), msg,
  //   speed (how fast the players move, for slow motion), cut (the picture just cut to another moment) }
  frame(dt, M, o = {}) {
    if (!this.root) return;
    const real = dt;
    this.time += dt; dt *= o.speed ?? 1;
    const side = o.side ?? -1, ctrl = o.ctrl ?? -1, still = o.still;
    // players still on the bench are made ready one at a time, mostly while the puck isn't in play
    if (this.prep.length && (this.mode || M.phase !== "live" || this.time - this.prepAt > 0.4)) {
      const [s, p, face] = this.prep.pop(); this.prepAt = this.time;
      if (!this.teams[s].roster.includes(p)) { /* he left the team */ } else if (face) this.looks[s].prepareFace(p, face === "far");
      else { this.looks[s].prepare(p); this.gl.initTexture(this.looks[s].shirt(p).map); }
    }
    const pre = M.phase === "faceoff";
    // Between periods the teams are in their dressing rooms, the nets are off, and the Zamboni comes out.
    const between = M.phase === "intermission" && this.mode !== "orbit";
    if (this.mode !== "replay") this.wearIn(M);
    if (between !== this.zam.on) { if (between) this.zam.start(); else this.zam.stop(); for (const n of this.arena.nets) n.g.visible = !between; }
    const scored = M.phase === "goal" && M.scorerBody >= 0 ? Math.floor(M.scorerBody / 6) : -1;
    M.bodies.forEach((b, i) => {
      const m = this.players[i];
      if (o.cut || (b.act?.k === "bump" && !m.bumping)) m.cut();
      m.bumping = b.act?.k === "bump";
      m.root.visible = b.on && !!b.p && !between;
      if (this.shot?.cam && this.mode === "replay" && i !== this.shot.by && Math.hypot(b.x - this.cam.x, b.z - this.cam.z) < 1.5) m.root.visible = false;      // nobody blocks the close-up of a shot
      if (!m.root.visible) return;
      m.setPlayer(b.p);      // goalie gear goes by who he is, so a replay is right even across a goalie change
      if (!still) m.animate(b, dt, { has: M.puck.owner === i, hit: M.puck.owner === i || M.puck.fromX === undefined ? M.puck : { x: M.puck.fromX, z: M.puck.from }, eta: b.ot ? Math.max(0, Math.hypot(M.puck.x - b.x, M.puck.z - b.z) - 0.9) / Math.max(4, Math.hypot(M.puck.vx, M.puck.vz)) : 9, time: this.time, pre: pre && b.k === 0, celebrate: M.phase === "final" && b.side === M.winner ? M.pt - (i % 3) * 0.3 : -1, sad: scored === 1 - b.side,
        reach: m.bumping ? Math.max(0, ...(this.benches[scored] || []).map((q) => (q.root.visible ? Math.exp(-((b.z - q.seat.z) ** 2) * 9) : 0))) : 0 });
      const slide = m.goalie ? m.inner || 0 : 0;
      m.root.position.x = b.x + Math.cos(b.face) * slide; m.root.position.z = b.z - Math.sin(b.face) * slide;
      m.root.rotation.y = b.face + (still ? 0 : m.turn || 0);
      // his skates mark the ice (read from where they were last drawn)
      const sp0 = Math.hypot(b.vx, b.vz), stop = clamp((-(m.accel || 0) - 5) / 6, 0, 1) * (sp0 > 1 ? 1 : 0);
      if (!still && dt > 0 && this.mode !== "replay") {
        m.legs.forEach((l, n) => { const e = l.ft.matrixWorld.elements; this.wear.skate(i * 2 + n, e[12], e[14], m.root.visible && b.down <= 0 && e[13] < 0.2, stop); });
        if (stop > 0.4 && Math.random() < 0.5) this.wear.pile(b.x + b.vx * 0.06, b.z + b.vz * 0.06, 0.4 * stop);
      }
      // a hard stop throws up a sheet of snow ahead of him
      if (!still && dt > 0 && stop > 0.25 && sp0 > 1.6) this.stopSpray(b, sp0, stop, dt);
      // snow off the blades in sharp turns
      const sp = Math.hypot(b.vx, b.vz), was = this.seen[i] || { vx: 0, vz: 0 }, dv = Math.hypot(b.vx - was.vx, b.vz - was.vz) / (dt || 1);
      if (!still && dt > 0 && sp > 3 && dv > 11 && dv < 80 && stop < 0.25 && Math.random() < 0.55) this.spray(b.x, b.z, was.vx * 0.5, was.vz * 0.5, 3, 1.4);
      // and a little puff at the end of each stride
      if (!still && m.kick && sp > 3) { const c = Math.cos(b.face), s = Math.sin(b.face), x = m.kick * 0.5; this.spray(b.x + c * x - s * 0.3, b.z - s * x - c * 0.3, c * m.kick * 1.6 - b.vx * 0.1, -s * m.kick * 1.6 - b.vz * 0.1, 3, 1); }
      this.seen[i] = { vx: b.vx, vz: b.vz };
    });
    this.moveRef(dt, M, still);
    if (!still) this.moveBenches(dt, M);
    // puck
    const p = M.puck, sp = Math.hypot(p.vx, p.vz);
    const fo = pre && M.fo;
    this.puck.visible = !(p.y < 1.7 && Math.abs(p.x) > W + 0.3);      // gone into the seats
    // On a stick, it's drawn against the blade itself. When it leaves, it slides over to where the game has it.
    const o1 = p.owner >= 0 ? M.bodies[p.owner] : null, m1 = o1 && this.players[p.owner];
    if (o1?.on && (!m1.goalie || o1.play) && m1.strike?.k !== "slap" && !(Math.abs(p.z) > GOAL - 0.6 && Math.abs(p.x) < NET_W + 0.7) && !(p.y > 0.2)) {
      m1.bladePoint(this.held); this.held.x -= p.x; this.held.y = 0; this.held.z -= p.z;
      if (this.held.length() > 0.8) this.held.setLength(0.8);
      this.off.lerp(this.held, still || m1.strike?.d > 0 ? 1 : 1 - Math.exp(-dt * 30));
    } else if (fo && this.ref.hold && this.refHolds) {     // in the referee's fingers until he lets go
      this.ref.palm(this.off, this.puck.quaternion); this.off.x -= p.x; this.off.y -= p.y; this.off.z -= p.z;
    } else this.off.multiplyScalar(Math.exp(-dt * (fo ? 22 : 14)));
    const px = p.x + this.off.x, pz = p.z + this.off.z, far = this.camera.position.distanceTo(this.puck.position), big = fo ? 0.75 : clamp(0.62 + far * 0.03, 0.75, 1.25);      // bigger from far away, or it would be a dot
    this.puck.scale.set(big, big * 1.15, big);
    this.puck.position.set(px, p.y + this.off.y + (fo && this.refHolds ? 0 : 0.027 * big), pz);
    if (!fo) { this.puck.rotation.x = 0; this.puck.rotation.y += dt * sp * 0.4; this.puck.rotation.z = p.y > 0.15 ? Math.sin(this.time * 18) * 0.3 : 0; }
    else if (!this.refHolds) this.puck.rotation.set(0, this.puck.rotation.y, 0);      // it drops flat
    this.halo.visible = !p.hide && !(this.mode === "replay" && this.shot?.cam);      // not in a close-up, where it would hide the blade meeting the puck
    if (fo) { this.halo.position.copy(this.puck.position); this.halo.quaternion.copy(this.camera.quaternion); }   // around the puck itself, so it shows against a dark logo
    else { this.halo.position.set(px, 0.015, pz); this.halo.rotation.set(-Math.PI / 2, 0, 0); }
    this.halo.material.opacity = p.owner >= 0 || (fo && M.pt < fo.drop) ? 0.3 : 0.65; this.halo.scale.setScalar(fo ? 0.6 : 1 + (p.owner < 0 ? 0.35 : 0) + Math.sin(this.time * 6) * 0.06);
    this.drawTrail(p, sp, still);
    // markers
    const c = ctrl >= 0 && M.phase !== "final" && !this.mode ? M.bodies[ctrl] : null, T = c && this.teams[c.side];
    this.ring.visible = this.arrow.visible = !!c?.on;
    if (c) {
      const col = new THREE.Color(T.primary), l = col.getHSL({}).l; if (l < 0.3) col.offsetHSL(0, 0, 0.3); this.ring.material.color.copy(col); this.arrow.material.color.copy(col);
      if (pre) this.arrow.visible = false;
      this.ring.position.set(c.x, 0.02, c.z);
      this.arrow.position.set(c.x, 2.35 + Math.sin(this.time * 5) * 0.06, c.z); this.arrow.quaternion.copy(this.camera.quaternion); this.arrow.rotateZ(Math.PI);
    }
    this.ring2.visible = false;
    this.puckArrow.visible = !!c?.on && !pre && !p.hide;      // the puck's own pointer, in the orange of its ring
    if (this.puckArrow.visible) { this.puckArrow.position.set(px, p.y + 0.55 + Math.sin(this.time * 5 + 1) * 0.04, pz); this.puckArrow.quaternion.copy(this.camera.quaternion); this.puckArrow.rotateZ(Math.PI); this.puckArrow.scale.setScalar(0.85); }
    const pt = o.passTo >= 0 && !this.mode ? M.bodies[o.passTo] : null;
    this.passRing.visible = !!pt; if (pt) this.passRing.position.set(pt.x, 0.02, pt.z);
    this.aim.visible = !!o.aim && !this.mode; if (o.aim) { this.aim.position.set(o.aim.x, o.aim.y, o.aim.z); this.aim.quaternion.copy(this.camera.quaternion); this.aim.scale.setScalar(1.35 - (o.aim.power || 0) * 0.45); }
    const mk = !this.mode && o.mark;
    this.mark.visible = !!mk;
    if (mk) { this.mark.position.set(mk.x, 0, mk.z); const k = (mk.r || 1) * (1 + Math.sin(this.time * 6) * 0.08); this.mark.scale.set(k, 1, k); for (const m of [this.markRing, this.markBeam]) m.material.color.set(mk.color || "#ffd23f"); }
    if (between) { this.halo.visible = this.puck.visible = this.puckArrow.visible = this.ring.visible = this.arrow.visible = this.trail.visible = this.ref.root.visible = false; } else this.trail.visible = true;
    this.zam.update(still ? 0 : dt, this.wear); if (!still && !between) this.wear.fade(dt);
    if (this.mode !== "replay" && (this.wearN = (this.wearN || 0) + 1) % (this.ease > 1 ? 6 : 3) === 0 || between) this.wear.flush();
    this.stepPool(this.mist, dt, 3.5, 0.9); this.stepPool(this.bits, dt, 7, 0.8); this.stepPool(this.paper, dt, 2.2, 1.4);
    dt = real;
    this.setCamera(dt, M, side, ctrl);
    // the fans are the home team's: when the visitors score or win, only a few get up
    const happy = M.phase === "goal" ? M.scorerBody < 6 : M.winner === 0;
    if (this.mode === "opening") this.excite += (this.film.happy - this.excite) * Math.min(1, dt * 2);
    else this.excite += ((M.phase === "goal" || M.phase === "final" ? (happy ? 0.95 : 0.2) : 0.16 + (Math.abs(p.z) > 14 * SCALE ? 0.12 : 0)) - this.excite) * Math.min(1, dt * (M.phase === "goal" ? 3 : 0.7));
    this.arena.update(dt, this.time, this.excite, this.camera, { puck: p, close: !!this.mode && this.mode !== "orbit" && this.settings.quality === "high" && this.ease < 2, teams: this.teams, score: M.score, shots: M.tstats?.map((t) => t.shots), clock: M.so ? "SO" : fmtClock(M.clock), period: M.periodName, msg: o.msg || (M.phase === "goal" ? "GOAL!" : M.onPP?.(0) || M.onPP?.(1) ? "POWER PLAY" : "") });
    this.lights(real);
    const cz = clamp(this.look.z, -L + 11, L - 11);
    this.sun.position.set(6, 30, cz + 5); this.sun.target.position.set(0, 0, cz);
    const [, , every] = EASE[this.ease], sm = this.gl.shadowMap;
    sm.autoUpdate = every === 1; if (every > 1 && (this.tickN = (this.tickN || 0) + 1) % every === 0) sm.needsUpdate = true;
    [...this.players, this.ref].forEach((m, i) => { const q = this.shade[i]; q.visible = m.root.visible; q.position.set(m.root.position.x, 0.012, m.root.position.z); });
    this.mirror?.draw(this.scene, this.camera, this.ease < 2);
    this.gl.render(this.scene, this.camera);
  }
  // The house lights go down for the opening scene, and come back up when it's over.
  lights(dt) {
    if (!this.show) return;
    const F = this.mode === "opening" ? this.film : null;
    this.house = F ? 0 : Math.min(1, this.house + dt / 1.1);
    if (this.house === 1 && !this.show.group.visible) return;
    this.lamps.forEach(([l, full], i) => { l.intensity = full * (DARK[i] + (1 - DARK[i]) * this.house); });
    // in the dark the ice is nearly black, and shines
    const ice = this.arena.ice.material; this.iceC ||= ice.color.clone();
    ice.color.copy(this.iceC).multiplyScalar(0.3 + 0.7 * this.house);
    if (this.mirror) this.mirror.strength = this.mirrorK * (1 + 0.9 * (1 - this.house));
    if (F) this.lit = F;
    this.show.update(this.time, 1 - this.house, this.lit.at, this.lit.teams);
  }
  // Which side of the dot the referee stands on: toward the middle of the ice.
  refSide(fo) { return fo.x > 0 ? -1 : 1; }
  moveRef(dt, M, still) {
    const b = this.refB, p = M.puck, fo = M.phase === "faceoff" && M.fo;
    this.ref.root.visible = M.phase !== "shootout" && this.mode !== "opening" && !this.mode?.startsWith("r");
    if (still || !dt) return;
    let tx, tz;
    if (fo) { tx = M.fo.x + this.refSide(M.fo) * 1.05; tz = M.fo.z; if (M.pt < 0.1) { b.x = tx; b.z = tz; b.vx = b.vz = 0; } }
    else { tx = clamp((p.x > 0 ? -1 : 1) * (W - 2.2), -W + 1.5, W - 1.5); tz = clamp(p.z * 0.85, -26 * SCALE, 26 * SCALE); }
    const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz), v = Math.min(7.5, d * 1.4), k = Math.min(1, dt * 3);
    b.vx += ((d > 0.3 ? dx / d * v : 0) - b.vx) * k; b.vz += ((d > 0.3 ? dz / d * v : 0) - b.vz) * k;
    // out of the way of the play
    for (const o of M.bodies) if (o.on) { const q = Math.hypot(b.x - o.x, b.z - o.z); if (q < 0.9 && q > 0) { b.x += (b.x - o.x) / q * (0.9 - q); b.z += (b.z - o.z) / q * (0.9 - q); } }
    b.x += b.vx * dt; b.z += b.vz * dt;
    const want = Math.atan2(p.x - b.x, p.z - b.z); let a = want - b.face; a = Math.atan2(Math.sin(a), Math.cos(a)); b.face += a * Math.min(1, dt * 6);
    // He holds the puck out over the dot, throws it down with a bend of his back, lets go halfway and pulls his hand up out of the way.
    const s = this.ref.tall || 1, t = fo ? M.pt - fo.drop : 0, holding = this.refHolds = !!fo && t < DROP_FALL * 0.6;
    this.ref.hold = !fo ? null : holding ? [0.02, (p.y + 0.07) / s, 0.98 / s] : [-0.16, 1.12 / s, 0.42 / s];
    this.ref.bend = t < -0.3 ? 0.62 : t < 0 ? 0.5 : t < DROP_FALL ? 1.15 : 0.45;
    this.ref.quick = t < -0.3 ? 14 : holding ? 70 : 12;
    this.ref.animate(b, dt, { time: this.time });
    this.ref.root.position.x = b.x; this.ref.root.position.z = b.z; this.ref.root.rotation.y = b.face;
  }
  drawTrail(p, sp, still) {
    const T = this.trailPts, n = this.trailN;
    if (!still) { T.unshift([p.x, p.y + 0.04, p.z, p.owner < 0 && sp > 10 ? Math.min(1, (sp - 10) / 14) : 0]); if (T.length > n) T.pop(); if (T[1] && Math.hypot(T[0][0] - T[1][0], T[0][2] - T[1][2]) > 3) T.length = 1; }
    const P = this.trail.geometry.attributes.position, C = this.trail.geometry.attributes.color, fancy = this.settings.puckFx !== "none";
    for (let i = 0; i < n; i++) {
      const a = T[Math.min(i, T.length - 1)] || [0, -5, 0, 0], b = T[Math.min(i + 1, T.length - 1)] || a, dx = a[0] - b[0], dz = a[2] - b[2], d = Math.hypot(dx, dz) || 1, w = (fancy ? 0.17 : 0.1) * (1 - i / n);
      P.setXYZ(i * 2, a[0] - dz / d * w, a[1], a[2] + dx / d * w); P.setXYZ(i * 2 + 1, a[0] + dz / d * w, a[1], a[2] - dx / d * w);
      const c = this.trailC[0].clone().lerp(this.trailC[1], i / n), al = a[3] * (1 - i / n) * (fancy ? 0.95 : 0.55);
      C.setXYZW(i * 2, c.r, c.g, c.b, al); C.setXYZW(i * 2 + 1, c.r, c.g, c.b, al);
    }
    P.needsUpdate = C.needsUpdate = true;
  }
}
export { NET_W, NET_H, TEAMS, makeTeam };
