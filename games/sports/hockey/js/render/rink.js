// The arena: ice, boards, glass, nets, benches, stands, crowd and the scoreboard over center ice.
import * as THREE from "three";
import { buildCrowd, makeStepsGeometry } from "../../../football/js/render/crowd.js";
import { RINK, BENCH_Z, netDepth } from "../engine/data.js";
import { iceTexture, boardsTexture, canvas, texture, drawScoreboard, ICE } from "./textures.js";

const { L, W, R, GOAL, NET_W, NET_H, NET_D } = RINK;
export const BOARD_H = 1.17, GLASS_H = 2.75, END_GLASS_H = 3.95, NET_TOP = 8.6;   // the glass is higher behind the goals and around the corners; NET_TOP: how high the netting over it goes

// Points around the rink, `out` yards outside the boards: [x, z, outward x, outward z, distance along].
export function outline(out = 0, seg = 12) {
  const pts = [], cx = W - R, cz = L - R, r = R + out;
  const corners = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]];
  for (const [sx, sz, q] of corners) for (let i = 0; i <= seg; i++) { const a = (q + i / seg) * Math.PI / 2; pts.push([sx * cx + Math.cos(a) * r, sz * cz + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); }
  pts.push(pts[0].slice());
  let d = 0;
  pts.forEach((p, i) => { if (i) d += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); p.push(d); });
  return pts;
}
// There's no glass in front of the benches: this far to each side of a bench's middle.
const OPEN = 4.7, inOpening = (x, z) => x < -W + 0.5 && Math.abs(Math.abs(z) - BENCH_Z) < OPEN;
// A wall following the outline between two heights. open: with the gaps at the benches.
// split: into this many equal parts along it, each with its own copy of the picture and material 0 or 1 by turns.
// part: 1 or -1 for only what's behind that goal and around its corners, "sides" for only the rest.
function wall(out, y0, y1, per, open = false, split = 0, part = 0) {
  const pts = outline(out), pos = [], uv = [], nor = [], idx = [];
  if (open) {
    const i = pts.findIndex((p, n) => n && p[0] < -W && pts[n - 1][0] < -W && pts[n - 1][1] - p[1] > L), a = pts[i - 1];
    pts.splice(i, 0, ...[BENCH_Z + OPEN, BENCH_Z - OPEN, OPEN - BENCH_Z, -OPEN - BENCH_Z].map((z) => [a[0], z, a[2], a[3], a[4] + a[1] - z]));
  }
  const len = pts.at(-1)[4] / (split || 1), groups = [];
  for (let k = 1; k < split; k++) {
    const i = pts.findIndex((p) => p[4] > k * len), a = pts[i - 1], b = pts[i], t = (k * len - a[4]) / (b[4] - a[4]);
    if (t > 1e-4) pts.splice(i, 0, a.map((v, n) => v + (b[n] - v) * t));
  }
  if (split) per = len;
  pts.forEach((p, i) => { if (i && split) { const m = Math.floor((p[4] + pts[i - 1][4]) / 2 / len); (groups[m] ||= [idx.length, 0])[1] += 6; } for (const y of [y0, y1]) { pos.push(p[0], y, p[1]); uv.push(p[4] / per, y === y0 ? 0 : 1); nor.push(-p[2], 0, -p[3]); } const mid = i && (p[1] + pts[i - 1][1]) / 2; if (i && !(part && (Math.abs(mid) > L - R ? Math.sign(mid) : "sides") !== part) && !(open && inOpening(p[0], (p[1] + pts[i - 1][1]) / 2) && Math.abs(p[1] - pts[i - 1][1]) < OPEN * 2 + 0.1)) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  groups.forEach(([from, n], i) => g.addGroup(from, n, i % 2));
  return g;
}
function ledge(a, b, y) {
  const A = outline(a), Bp = outline(b), pos = [], idx = [];
  A.forEach((p, i) => { pos.push(p[0], y, p[1], Bp[i][0], y, Bp[i][1]); if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class Arena {
  constructor(root, { home, away, style = "classic", quality = "high", env, density = 0.95 }) {
    this.root = root;
    const S = ICE[style] || ICE.classic, hi = quality === "high", outdoor = style === "outdoor", neon = !!S.neon;
    this.neon = neon; this.outdoor = outdoor;
    const add = (g, m, shadow) => { const x = new THREE.Mesh(g, m); x.receiveShadow = !!shadow; root.add(x); return x; };
    // ---- ice, cut to the shape of the rink
    const shape = new THREE.Shape(outline(0, 16).map((p) => new THREE.Vector2(p[0], p[1])));
    const ig = new THREE.ShapeGeometry(shape), P = ig.attributes.position, uv = [];
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getY(i); P.setXYZ(i, x, 0, z); uv.push((x + W) / (2 * W), 1 - (z + L) / (2 * L)); }
    ig.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    ig.setIndex([...ig.index.array].reverse()); ig.computeVertexNormals();
    this.ice = add(ig, new THREE.MeshStandardMaterial({ map: iceTexture(home, style, hi), color: neon ? "#ffffff" : "#e4edf5", roughness: Math.max(0.42, S.rough), metalness: 0, envMap: env, envMapIntensity: neon ? 1.2 : 0.6 }), true);
    if (neon) { this.ice.material.emissiveMap = this.ice.material.map; this.ice.material.emissive = new THREE.Color("#ffffff"); this.ice.material.emissiveIntensity = 0.55; }
    // ---- boards and glass
    const sheets = [0, 1].map((n) => { const map = boardsTexture(home, neon, n, hi); return new THREE.MeshStandardMaterial({ map, roughness: 0.32, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.5, ...(neon ? { emissive: 0xffffff, emissiveIntensity: 0.35, emissiveMap: map } : {}) }); });
    this.mirrored = [add(wall(0, 0, BOARD_H, 1, false, 4), sheets, true)];
    add(ledge(0, 0.16, BOARD_H), new THREE.MeshStandardMaterial({ color: home.primary, roughness: 0.35, side: THREE.DoubleSide }), true);
    add(wall(0.16, 0, BOARD_H, 9), new THREE.MeshStandardMaterial({ color: "#2a2f38", side: THREE.DoubleSide }));
    if (!outdoor) {
      const gm = new THREE.MeshBasicMaterial({ color: "#c4e6ff", transparent: true, opacity: 0.24, map: glassTexture(), side: THREE.DoubleSide, depthWrite: false });
      const rm = new THREE.MeshBasicMaterial({ color: "#e3f3ff", transparent: true, opacity: 0.8, side: THREE.DoubleSide });   // the bright top edge
      const pg = new THREE.BoxGeometry(0.05, 1, 0.05), pm = new THREE.MeshStandardMaterial({ color: "#c3d2dd", transparent: true, opacity: 0.85 }), m = new THREE.Matrix4();
      const glass = (g, part, h, posts) => {
        for (const x of [new THREE.Mesh(wall(0.08, BOARD_H, h, 9, true, 0, part), gm), new THREE.Mesh(wall(0.08, h, h + 0.08, 9, true, 0, part), rm)]) { x.renderOrder = 5; g.add(x); }
        const im = new THREE.InstancedMesh(pg, pm, posts.length);
        posts.forEach(([x, z], i) => im.setMatrixAt(i, m.makeScale(1, h - BOARD_H, 1).setPosition(x, (h + BOARD_H) / 2, z)));
        g.add(im);
      };
      const side = [], round = outline(0.08, 5).slice(0, -1);
      for (let i = 1; i < 12; i++) for (const s of [-1, 1]) { const z = -(L - R) + i * (L - R) / 6; if (!inOpening(s * W, z)) side.push([s * (W + 0.08), z]); }
      glass(root, "sides", GLASS_H, side);
      this.screens = [1, -1].map((s) => this.screen(s));
      this.ends = [1, -1].map((s) => {
        const g = new THREE.Group(); root.add(g);
        glass(g, s, END_GLASS_H, [...round.filter((p) => p[1] * s > 0), ...[1, 2, 3].map((i) => [-(W - R) + i * (W - R) / 2, s * (L + 0.08)])]);
        return g;
      });
    }
    // ---- floor, stands and fans
    const floor = add(new THREE.PlaneGeometry(220, 220), new THREE.MeshLambertMaterial({ color: outdoor ? "#dfe8ee" : "#151920" }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.06;
    const ring = (d) => outline(d, 2);
    const sections = [];
    const tier = (d0, y0, d1, y1) => { const a = ring(d0), b = ring(d1); for (let i = 1; i < a.length; i++) if (Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]) > 0.5) sections.push({ p0: [a[i - 1][0], y0, a[i - 1][1]], p1: [a[i][0], y0, a[i][1]], p2: [b[i][0], y1, b[i][1]], p3: [b[i - 1][0], y1, b[i - 1][1]] }); };
    tier(3.4, 1.2, 15.5, 7.4);
    if (hi && !outdoor) tier(19, 11.5, 27, 17.5);
    const steps = new THREE.MeshLambertMaterial({ color: outdoor ? "#8b98a3" : "#262c36", side: THREE.DoubleSide });
    add(joined(sections.map((s) => makeStepsGeometry(s.p0, s.p1, s.p2, s.p3))), steps);
    if (!outdoor) {
      const wm = new THREE.MeshStandardMaterial({ color: neon ? "#2a1c66" : home.primary, roughness: 0.7, side: THREE.DoubleSide, ...(neon ? { emissive: "#3a22b0", emissiveIntensity: 0.6 } : {}) });
      add(wall(3.3, 0, 1.25, 20), wm);
      if (hi) add(wall(18.8, 9.6, 11.6, 20), wm);
      add(wall(hi ? 27.5 : 16, hi ? 17 : 7, 30, 20), new THREE.MeshBasicMaterial({ color: "#10151f", side: THREE.DoubleSide, fog: false }));
    }
    this.crowd = buildCrowd(root, { home, away, night: true, sections, density: quality === "low" ? density * 0.55 : density, light: true, near: 5 });   // the simple fans: they're a long way off, and thousands of better ones slow the game down
    const cm = this.crowd?.blocks[0]?.mesh.material;
    if (cm) cm.color.set(outdoor ? "#b9c0c8" : "#7c818e");
    // ---- nets
    this.nets = [1, -1].map((s) => this.net(s, S.red));
    this.mirrored.push(...this.nets.map((n) => n.g));
    this.lamps = [1, -1].map((s) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 10), new THREE.MeshStandardMaterial({ color: "#5c0d10", emissive: "#ff1a1a", emissiveIntensity: 0.05 }));
      m.position.set(0, END_GLASS_H + 0.25, s * (L + 0.1)); root.add(m);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: glowTexture(), color: "#ff2020", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.position.copy(m.position); root.add(glow);
      return { m, glow, t: 0 };
    });
    // ---- benches (one side) and penalty boxes (the other)
    const dark = new THREE.MeshStandardMaterial({ color: "#1b2029", roughness: 0.8 }), wood = new THREE.MeshStandardMaterial({ color: "#6b4a2d", roughness: 0.7 });
    const boxAt = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); root.add(b); };
    for (const z of [6, -6]) { boxAt(0.6, 0.08, 9, -W - 1.7, 0.62, z, wood); boxAt(3, 0.2, 9.4, -W - 1.7, 0.1, z, dark); }
    for (const z of [3, -3]) { boxAt(0.5, 0.08, 3.4, W + 1.6, 0.62, z, wood); boxAt(2.6, 0.2, 4, W + 1.6, 0.1, z, dark); }
    // ---- scoreboard
    this.board = canvas(512, 256); this.boardTex = texture(this.board, 4);
    this.jumbo = new THREE.Group();
    const bm = new THREE.MeshBasicMaterial({ map: this.boardTex });
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), bm); f.rotation.y = i * Math.PI / 2; f.position.set(Math.sin(i * Math.PI / 2) * 3.55, 0, Math.cos(i * Math.PI / 2) * 3.55); this.jumbo.add(f); }
    const rim = new THREE.MeshStandardMaterial({ color: "#11151c", emissive: home.primary, emissiveIntensity: 0.5 });
    for (const y of [-2, 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.5, 7.6), rim); b.position.y = y; this.jumbo.add(b); }
    this.jumbo.position.y = 14; this.jumbo.visible = !outdoor; root.add(this.jumbo);
    // ---- roof lights, or the evening sky with falling snow
    if (!outdoor) {
      const lm = new THREE.MeshBasicMaterial({ color: neon ? new THREE.Color(1.6, 1.2, 4) : new THREE.Color(3.2, 3.3, 3.5) }), beam = new THREE.MeshStandardMaterial({ color: "#1b2029" });
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.15, 0.7), lm, 40), m = new THREE.Matrix4(); let c = 0;
      for (const x of [-15, -8, 8, 15]) for (let i = 0; i < 10; i++) im.setMatrixAt(c++, m.makeTranslation(x, 24, (i / 4.5 - 1) * (L + 3)));
      root.add(im); this.mirrored.push(im);
      for (const x of [-15, -8, 8, 15]) boxAt(0.3, 0.3, L * 2 + 16, x, 24.4, 0, beam);
    } else {
      const n = hi ? 900 : 350, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 60; pos[i * 3 + 1] = Math.random() * 18; pos[i * 3 + 2] = (Math.random() - 0.5) * 90; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: "#ffffff", size: 0.12, transparent: true, opacity: 0.85 })); this.snow.frustumCulled = false; root.add(this.snow);
      const cone = new THREE.ConeGeometry(2.4, 8, 8), trunk = new THREE.MeshStandardMaterial({ color: "#2b5140", roughness: 1 });
      const im = new THREE.InstancedMesh(cone, trunk, 90), m = new THREE.Matrix4();
      for (let i = 0; i < 90; i++) { const a = i / 90 * 6.283, d = 1 + (i * 37 % 17) / 22, k = 0.8 + (i * 53 % 11) / 9; im.setMatrixAt(i, m.makeScale(k, k, k).setPosition(Math.cos(a) * (W + 23) * d, 4 * k, Math.sin(a) * (L + 21) * d)); }
      root.add(im);
    }
  }

  net(s, red) {
    const g = new THREE.Group(), pipe = new THREE.MeshStandardMaterial({ color: red, roughness: 0.3, metalness: 0.2 });
    const tube = (pts, r, m = pipe) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.02); const t = new THREE.Mesh(new THREE.TubeGeometry(c, 40, r, 8), m); t.castShadow = true; g.add(t); };
    const w = NET_W, h = NET_H, d = NET_D;
    tube([[-w, 0, 0], [-w, h * 0.5, 0], [-w, h, 0]], 0.045); tube([[w, 0, 0], [w, h * 0.5, 0], [w, h, 0]], 0.045); tube([[-w - 0.02, h, 0], [0, h, 0], [w + 0.02, h, 0]], 0.045);
    const white = new THREE.MeshStandardMaterial({ color: "#e8ebee", roughness: 0.4 });
    tube([[-w, 0.03, 0], [-w - 0.08, 0.03, d * 0.6], [-w * 0.6, 0.03, d], [0, 0.03, d], [w * 0.6, 0.03, d], [w + 0.08, 0.03, d * 0.6], [w, 0.03, 0]], 0.035, white);
    // netting: over the top, down the back and the sides, as white cord on see-through sheets
    const pos = [], uv = [], idx = [], N = 20, K = 12, topD = netDepth(h);
    const sheet = (f, a, b, ru, rv) => { const k = pos.length / 3; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { pos.push(...f(i / a, j / b)); uv.push(i / a * ru, j / b * rv); if (i && j) { const q = k + i * (b + 1) + j; idx.push(q, q - 1, q - b - 2, q, q - b - 2, q - b - 1); } } };
    sheet((u, v) => [(-1 + 2 * u) * w, h * (1 - v), netDepth(h * (1 - v)) - (Math.abs(u - 0.5) * 2) ** 4 * 0.2 * v], N, K, 7, 5);
    sheet((u, v) => [(-1 + 2 * u) * w, h, v * topD], N, 4, 7, 2);
    for (const x of [-1, 1]) sheet((u, v) => [x * w, h * (1 - v), u * (netDepth(h * (1 - v)) - 0.2 * v)], 8, K, 4, 5);
    const ng = new THREE.BufferGeometry(); ng.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); ng.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); ng.setIndex(idx);
    ng.computeVertexNormals();
    const net = new THREE.Mesh(ng, new THREE.MeshBasicMaterial({ map: cordTexture(), color: "#dfe4e8", transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    net.renderOrder = 4; g.add(net);
    g.position.z = s * GOAL; if (s < 0) g.rotation.y = Math.PI;
    this.root.add(g);
    return { g, net, t: 0, s, rest: ng.attributes.position.array.slice(), hit: new THREE.Vector3() };
  }
  // The net bulges and the light comes on when a goal goes in at this end (1 or -1).
  goal(end) { const i = end > 0 ? 0 : 1; this.nets[i].t = 1.6; this.nets[i].hit.set(0, 0, 0); this.lamps[i].t = 4; }
  // The netting gives where the puck hits it, shakes and settles.
  shakeNet(n, dt, puck) {
    if (n.t <= 0) return;
    const was = n.t;
    n.t = Math.max(0, n.t - dt);
    if (puck && !n.hit.z && puck.z * n.s > GOAL + netDepth(puck.y) - 0.25) { n.hit.set(puck.x * n.s, puck.y, (puck.z * n.s) - GOAL); n.t = was; }
    if (!n.hit.z) return;
    const u = 1.6 - n.t, k = n.t ? 0.3 * Math.exp(-u * 3.2) * Math.cos(u * 15) : 0, P = n.net.geometry.attributes.position, h = n.hit;
    for (let i = 0; i < P.count; i++) {
      const x = n.rest[i * 3], y = n.rest[i * 3 + 1], z = n.rest[i * 3 + 2], a = k * Math.exp(-((x - h.x) ** 2 + (y - h.y) ** 2 + (z - h.z) ** 2) * 3.5) * Math.min(1, y * 5) * Math.min(1, z * 3);
      P.setXYZ(i, x, y + a * 0.25, z + a);
    }
    P.needsUpdate = true;
  }

  // The netting that hangs over the glass behind a goal and around its corners.
  screen(s) {
    const g = new THREE.Group(), pts = outline(0.12, 10).filter((p) => p[1] * s > L - R - 0.01).sort((a, b) => a[0] - b[0]), pos = [], uv = [], idx = [], hem = [], cords = [];
    let d = 0;
    pts.forEach((p, i) => {
      if (i) d += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      for (const y of [END_GLASS_H, NET_TOP]) { pos.push(p[0], y, p[1]); uv.push(d / 1.5, y / 1.5); hem.push(p[0], y, p[1]); }
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); cords.push(k - 1, k + 1, k - 2, k); }
      if (i % 3 === 0) cords.push(i * 2, i * 2 + 1);
    });
    const ng = new THREE.BufferGeometry(), cg = new THREE.BufferGeometry();
    ng.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); ng.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); ng.setIndex(idx);
    cg.setAttribute("position", new THREE.Float32BufferAttribute(hem, 3)); cg.setIndex(cords);
    const mesh = new THREE.Mesh(ng, new THREE.MeshBasicMaterial({ map: cordTexture(3), color: "#d5e0ea", transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    mesh.renderOrder = 4;
    g.add(mesh, new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: "#f2f7fb", transparent: true, opacity: 0.75 })));
    this.root.add(g);
    return g;
  }
  update(dt, time, excite, camera, v) {
    // from behind it, it would hang in front of everything
    this.screens?.forEach((g, i) => { g.visible = camera.position.z * (i ? -1 : 1) < L - 0.5; });
    // the same for the glass there, unless the camera is high above it
    this.ends?.forEach((g, i) => { g.visible = camera.position.y > 8 || camera.position.z * (i ? -1 : 1) < L - 0.1; });
    this.crowd?.update(time, excite, camera, v?.close);
    for (const n of this.nets) this.shakeNet(n, dt, v?.puck);
    for (const l of this.lamps) { l.t = Math.max(0, l.t - dt); const on = l.t > 0 ? 0.6 + 0.4 * Math.sin(time * 16) : 0; l.m.material.emissiveIntensity = 0.05 + on * 4; l.glow.material.opacity = on * 0.75; l.glow.quaternion.copy(camera.quaternion); l.m.visible = camera.position.distanceTo(l.m.position) > 9; }
    if (this.jumbo.visible) this.jumbo.children.forEach((c) => { c.visible = camera.position.y < 11.5 || Math.hypot(camera.position.x, camera.position.z) > 14; });
    const key = v && [v.score.join(), v.clock, v.period, v.msg].join("|");
    // drawing it is slow, so only while it's in the picture, and the clock no more than twice a second
    if (key && key !== this.boardKey && this.jumbo.visible && (time - this.boardAt > 0.5 || time < this.boardAt || this.boardAt === undefined)) {
      seen.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      if (seen.intersectsSphere(ball.set(this.jumbo.position, 6))) { this.boardKey = key; this.boardAt = time; drawScoreboard(this.board, v); this.boardTex.needsUpdate = true; }
    }
    if (this.snow) { const p = this.snow.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * (0.9 + (i % 5) * 0.12); if (y < 0) y += 18; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(time + i) * dt * 0.25); } p.needsUpdate = true; }
  }
  dispose() { this.crowd?.dispose(); }
}

// Several shapes as one, so they're drawn in one go.
function joined(list) {
  const pos = [], nor = [], idx = [];
  for (const g of list) {
    const at = pos.length / 3;
    for (const v of g.attributes.position.array) pos.push(v);
    for (const v of g.attributes.normal.array) nor.push(v);
    for (const i of g.index.array) idx.push(at + i);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
const seen = new THREE.Frustum(), clip = new THREE.Matrix4(), ball = new THREE.Sphere();
// The cord of a goal net: a diamond mesh, a few holes to a picture.
function cordTexture(width = 7) {
  const c = canvas(256, 256), g = c.getContext("2d");
  g.strokeStyle = "#fff"; g.lineWidth = width; g.lineCap = "round";
  for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 256, 256); g.moveTo(i * 64 + 256, 0); g.lineTo(i * 64, 256); g.stroke(); }
  const t = texture(c, 8);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// Glass: clear, with slanted streaks of light, so it reads as glass.
function glassTexture() {
  const c = canvas(512, 128), g = c.getContext("2d");
  g.fillStyle = "rgba(255,255,255,0.62)"; g.fillRect(0, 0, 512, 128);
  g.fillStyle = "#fff";
  for (const [x, w] of [[40, 34], [92, 10], [300, 52], [372, 14]]) { g.beginPath(); g.moveTo(x + 40, 0); g.lineTo(x + 40 + w, 0); g.lineTo(x + w - 10, 128); g.lineTo(x - 10, 128); g.fill(); }
  const t = texture(c, 4);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}
let glow = null;
export function glowTexture() {
  if (glow) return glow;
  const c = canvas(128, 128), g = c.getContext("2d"), a = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  a.addColorStop(0, "rgba(255,255,255,1)"); a.addColorStop(0.25, "rgba(255,255,255,0.45)"); a.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = a; g.fillRect(0, 0, 128, 128);
  return (glow = texture(c, 1));
}
