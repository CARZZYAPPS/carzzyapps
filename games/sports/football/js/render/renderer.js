// Three.js stadium renderer: field, stands, players, ball, markers, weather, camera.
import * as THREE from "three";
import { BallHands } from "./hands.js";
import { makeFieldTexture, makeCrowdTexture, badgeTexture, footballIconTexture, starBadgeTexture, makeScoreboardCanvas, drawScoreboard, contrastText } from "./textures.js";
import { TeamLook, PlayerModel } from "./players.js";
import { makeReflections } from "./outfit.js";
import { RefCrew } from "./refs.js";
import { Coaches } from "./coaches.js";
import { Sideline, ProMarker } from "./sideline.js";
import { Entrance } from "./entrance.js";
import { buildCrowd, makeStepsGeometry } from "./crowd.js";
import { ROUTES, ROUTE_END, OFF_PLAY_BY_ID } from "../engine/playbook.js";
import { fmtClock, ordinal } from "../engine/util.js";

const HALF_W = 26.667, END = 60;
export const KEY_COLORS = ["#2f80ed", "#eb5757", "#27ae60", "#f2c94c", "#9b51e0"];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.3, 1500);
    this.camera.position.set(0, 30, -60);
    this.cam = { mode: "behind", fwd: 1, pos: V(0, 30, -60), look: V(0, 0, 0), shake: 0, zoom: 1, orbit: 0, lockFwd: null, yaw: 0, viewFwd: 1, took: false, turning: false, chase: false };
    this.root = null;
    this.models = [];
    this.time = 0;
    this.shadows = true;
    this.excite = 0;
    this.confetti = null;
    this.flash = 0;
    this.resize();
  }

  setQuality({ shadows = true, quality = "high" } = {}) {
    this.shadows = shadows;
    this.quality = quality;
    this.renderer.shadowMap.enabled = shadows;
    const pr = Math.min(window.devicePixelRatio || 1, quality === "low" ? 1 : quality === "medium" || matchMedia("(pointer: coarse)").matches ? 1.5 : 2);
    this.renderer.setPixelRatio(pr);
    if (this.sun) this.sun.castShadow = shadows;
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = this.camera.aspect = w / Math.max(1, h);
    // a phone held upright: widen the view so more than the middle of the field shows
    const half = Math.atan(Math.tan(30 * Math.PI / 180) / aspect) * 180 / Math.PI;
    this.camera.fov = Math.max(48, Math.min(76, half * 2));
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ world building
  build({ home, away, weather = "clear", time = "day", fieldStyle = "classic", ballFx = "none", shadows = true }) {
    if (this.root) { this.setEntrances(); this.disposeRoot(); }
    this.home = home; this.away = away;
    this.weather = weather; this.timeOfDay = time; this.ballFx = ballFx;
    const root = new THREE.Group();
    this.root = root;
    this.scene.add(root);
    const night = time === "night";
    const dusk = time === "dusk";
    // sky + fog
    const skyTop = night ? "#04060d" : dusk ? "#2b3d6b" : weather === "rain" ? "#59636f" : weather === "snow" ? "#9aa4ad" : weather === "cloudy" ? "#7f8b97" : "#3f86d6";
    const skyBot = night ? "#141a2a" : dusk ? "#f0915a" : weather === "rain" ? "#88919b" : weather === "snow" ? "#d7dde2" : weather === "cloudy" ? "#b5bec6" : "#bfe0ff";
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color(skyTop) }, bot: { value: new THREE.Color(skyBot) } },
      vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y*1.6+0.1,0.0,1.0); gl_FragColor = vec4(mix(bot, top, h),1.0);\n#include <colorspace_fragment>\n}",
    }));
    root.add(sky);
    if (night) {
      const g = new THREE.BufferGeometry();
      const pts = [];
      for (let i = 0; i < 900; i++) {
        const th = Math.random() * Math.PI * 2, ph = Math.random() * 1.2 + 0.25;
        pts.push(Math.cos(th) * Math.cos(ph) * 850, Math.sin(ph) * 850, Math.sin(th) * Math.cos(ph) * 850);
      }
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false })));
    }
    const fogCol = weather === "rain" ? 0x7d8690 : weather === "snow" ? 0xc9d1d8 : night ? 0x0b0f18 : dusk ? 0x9a7a6a : 0xaed0ee;
    this.scene.fog = new THREE.Fog(fogCol, weather === "rain" ? 70 : weather === "snow" ? 60 : 180, weather === "rain" || weather === "snow" ? 260 : 700);
    // lights
    const hemi = new THREE.HemisphereLight(night ? 0x8090b0 : 0xd8ecff, night ? 0x1b2a1b : 0x3a5a2a, night ? 0.55 : dusk ? 0.75 : 1.05);
    root.add(hemi);
    const sun = new THREE.DirectionalLight(night ? 0xf2f5ff : dusk ? 0xffc28a : 0xfff6e8, night ? 2.1 : dusk ? 1.9 : weather === "rain" || weather === "cloudy" ? 1.5 : 2.6);
    sun.castShadow = shadows;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -38; sc.right = 38; sc.top = 38; sc.bottom = -38; sc.near = 1; sc.far = 260;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.sunOffset = night ? V(18, 70, 12) : dusk ? V(-60, 35, 40) : V(35, 70, 25);
    root.add(sun); root.add(sun.target);
    this.sun = sun;
    if (night) {
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const l = new THREE.PointLight(0xe9f0ff, 1600, 260, 1.6);
        l.position.set(x * 70, 55, z * 95);
        root.add(l);
      }
    }
    // field
    const ft = makeFieldTexture({ home, away, style: fieldStyle, snow: weather === "snow" });
    const field = new THREE.Mesh(new THREE.PlaneGeometry(ft.W, ft.L), new THREE.MeshStandardMaterial({ map: ft.tex, roughness: weather === "rain" ? 0.55 : 0.95, metalness: 0 }));
    field.rotation.x = -Math.PI / 2;
    field.receiveShadow = true;
    root.add(field);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(420, 460), new THREE.MeshStandardMaterial({ color: fieldStyle === "neon" ? 0x05080a : 0x1f2a22, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.02; outer.receiveShadow = true;
    root.add(outer);
    this.buildStadium(root, home, away, night, fieldStyle);
    this.buildGoalposts(root);
    this.buildMarkers(root);
    this.buildWeather(root, weather);
    // players
    const env = (this.envs ||= {})[night ? "night" : "day"] ||= makeReflections(this.renderer, night);
    const light = matchMedia("(pointer: coarse)").matches || this.quality !== "high";
    const kit = { env, texW: light ? 512 : 768, detail: light ? 0.5 : 1 };
    this.looks = [new TeamLook(home, true, kit), new TeamLook(away, false, kit)];
    // players get their meshes one at a time over the first frames (see frame())
    this.toPrepare = this.looks.flatMap((l) => (l.team.roster || []).flatMap((rp) => [[l, rp, true], [l, rp]]));
    this.models = [];
    for (let i = 0; i < 22; i++) {
      const m = new PlayerModel(this.looks[i < 11 ? 0 : 1], shadows);
      root.add(m.root);
      const blob = new THREE.Mesh(this.blobGeo || (this.blobGeo = new THREE.CircleGeometry(0.55, 16)), this.blobMat || (this.blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })));
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.015;
      root.add(blob);
      m.blob = blob;
      this.models.push(m);
    }
    this.refs = new RefCrew(root, { shadows, blobGeo: this.blobGeo, blobMat: this.blobMat });
    this.coaches = new Coaches(root, { home, away, shadows, blobGeo: this.blobGeo, blobMat: this.blobMat });
    this.sideline = null; this.proMark = null; // Be a Pro: built when they're first needed
    this.buildBall(root, ballFx);
    this.setQuality({ shadows, quality: this.quality || "high" });
  }

  disposeRoot() {
    this.crowd?.dispose();
    this.crowd = null;
    this.scene.remove(this.root);
    for (const m of this.models) m.dispose();
    for (const l of this.looks) l.dispose();
    this.refs.dispose(); this.coaches.dispose();
    this.root.traverse((o) => {
      if (o.geometry && !Object.values(GEO_SHARED).includes(o.geometry)) o.geometry.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) { if (m.map && !m.map.userData?.keep) m.map.dispose?.(); m.dispose?.(); }
    });
    this.root = null;
  }

  buildStadium(root, home, away, night, fieldStyle) {
    // concrete steps under the crowd; on Low quality a painted crowd stands in for the fans
    const low = this.quality === "low";
    this.crowdTex = low ? makeCrowdTexture(home, away, night) : null;
    const crowdMat = new THREE.MeshStandardMaterial({ map: this.crowdTex, color: low ? 0xffffff : night ? 0x30343b : 0x7a7f88, roughness: 1, side: THREE.DoubleSide, emissive: night ? 0x111111 : 0x000000 });
    // Two tiers like a real stadium: a gentle lower bowl (about 22 degrees),
    // a walkway, then an upper deck (about 30 degrees) behind a ribbon board.
    // Distances are yards back from the front wall; heights are yards.
    const TIERS = [{ d0: 0, y0: 2.2, d1: 27, y1: 13.1 }, { d0: 30.5, y0: 17.5, d1: 55, y1: 31.6 }];
    const WALK = { d0: 27, d1: 30.5, y: 13.1 };
    const DEPTH = 55;
    const sx0 = HALF_W + 11, sx1 = sx0 + DEPTH, ez0 = END + 9, ez1 = ez0 + DEPTH, zl = 74, xl = 40;
    const sections = [];
    // A stand from its front edge (p0-p1) to its top edge (p3-p2), built in
    // strips so the crowd texture keeps its size where a corner fans out.
    const section = (p0, p1, p2, p3, mat = crowdMat, seats = true, uvs = null) => {
      if (seats && !low) {
        const steps = new THREE.Mesh(makeStepsGeometry(p0, p1, p2, p3), mat);
        steps.receiveShadow = true;
        root.add(steps);
        sections.push({ p0, p1, p2, p3 });
        return;
      }
      const lerp3 = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
      const depth = Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]);
      const uScale = uvs ? uvs.u : 21, vScale = uvs ? depth : 23.6;
      const strips = Math.max(1, Math.ceil(depth / vScale));
      // text on a ribbon board reads left to right from the field
      const ox = (p0[0] + p1[0]) / 2, oz = (p0[2] + p1[2]) / 2;
      const flip = uvs && (p1[0] - p0[0]) * -oz + (p1[2] - p0[2]) * ox < 0;
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= strips; i++) {
        const t = i / strips, L = lerp3(p0, p3, t), R = lerp3(p1, p2, t);
        const len = Math.hypot(R[0] - L[0], R[1] - L[1], R[2] - L[2]);
        pos.push(...L, ...R);
        const u1 = len / uScale;
        uv.push(flip ? u1 : 0, (t * depth) / vScale, flip ? 0 : u1, (t * depth) / vScale);
        if (i) { const k = (i - 1) * 2; idx.push(k, k + 1, k + 3, k, k + 3, k + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      root.add(m);
    };
    // one call per tier: sideline (x = sx0 + d), end zone (z = ez0 + d) and the corners joining them
    const ring = (d0, y0, d1, y1, mat, seats, uvs) => {
      for (const s of [-1, 1]) {
        // sideline stands (front edge first, listed so the fans face the field)
        if (s > 0) section([sx0 + d0, y0, zl], [sx0 + d0, y0, -zl], [sx0 + d1, y1, -zl], [sx0 + d1, y1, zl], mat, seats, uvs);
        else section([-sx0 - d0, y0, -zl], [-sx0 - d0, y0, zl], [-sx0 - d1, y1, zl], [-sx0 - d1, y1, -zl], mat, seats, uvs);
        // end zone stands
        section([-xl, y0, s * (ez0 + d0)], [xl, y0, s * (ez0 + d0)], [xl, y1, s * (ez0 + d1)], [-xl, y1, s * (ez0 + d1)], mat, seats, uvs);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        section([sx * (sx0 + d0), y0, sz * zl], [sx * xl, y0, sz * (ez0 + d0)], [sx * xl, y1, sz * (ez0 + d1)], [sx * (sx0 + d1), y1, sz * zl], mat, seats, uvs);
      }
    };
    for (const t of TIERS) ring(t.d0, t.y0, t.d1, t.y1, crowdMat, true);
    const concreteMat = new THREE.MeshStandardMaterial({ color: night ? 0x2a2d33 : 0x8a8d92, roughness: 1, side: THREE.DoubleSide });
    // walkway between the tiers, and the back of the upper deck
    ring(WALK.d0, WALK.y, WALK.d1, WALK.y, concreteMat, false);
    ring(DEPTH, TIERS[1].y1, DEPTH, TIERS[1].y1 + 3, concreteMat, false);
    this.standRibbon = { ring, d: WALK.d1, y0: WALK.y, y1: TIERS[1].y0 };
    const phone = matchMedia("(pointer: coarse)").matches;
    this.crowd = low ? null : buildCrowd(root, { home, away, night, sections, density: this.quality === "medium" ? 0.6 : phone ? 0.8 : 1, light: phone || this.quality === "medium" });
    // front walls with banner
    const bc = document.createElement("canvas");
    bc.width = 1024; bc.height = 64;
    const g = bc.getContext("2d");
    g.fillStyle = fieldStyle === "neon" ? "#120a22" : home.primary; g.fillRect(0, 0, 1024, 64);
    g.fillStyle = fieldStyle === "neon" ? "#ff4fd8" : contrastText(home.primary);
    g.font = '900 40px "Arial Black", Impact, sans-serif';
    g.textBaseline = "middle";
    g.textAlign = "center";
    // Two 512px slots, each squeezed to fit so the texts never overlap.
    for (let i = 0; i < 2; i++) g.fillText(i ? `${home.city.toUpperCase()} ${home.name.toUpperCase()}` : "CARZZY FOOTBALL LEAGUE", 256 + i * 512, 34, 480);
    const bt = new THREE.CanvasTexture(bc);
    bt.colorSpace = THREE.SRGBColorSpace;
    bt.wrapS = THREE.RepeatWrapping;
    const wallMat = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.7, emissive: night ? 0x222222 : 0x000000, emissiveMap: night ? bt : null });
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.4, zl * 2), wallMat);
      w.position.set(s * (sx0 - 0.3), 1.2, 0);
      w.material.map.repeat.set(6, 1);
      root.add(w);
      const w2 = new THREE.Mesh(new THREE.BoxGeometry(xl * 2, 2.4, 0.6), wallMat);
      w2.position.set(0, 1.2, s * (ez0 - 0.3));
      root.add(w2);
    }
    // ribbon board along the front of the upper deck
    const ribbonTex = bt.clone();
    ribbonTex.needsUpdate = true;
    ribbonTex.wrapS = THREE.RepeatWrapping;
    ribbonTex.repeat.set(1, 1);
    const ribbonMat = new THREE.MeshStandardMaterial({ map: ribbonTex, roughness: 0.6, side: THREE.DoubleSide, emissive: night ? 0x333333 : 0x000000, emissiveMap: night ? ribbonTex : null });
    const R = this.standRibbon;
    R.ring(R.d, R.y0, R.d, R.y1, ribbonMat, false, { u: (R.y1 - R.y0) * 16 });
    // roof canopies over the upper deck on both sidelines
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.8, metalness: 0.3 });
    const roofMat = new THREE.MeshStandardMaterial({ color: night ? 0x1c1f25 : 0x6f757e, roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(24, 0.8, zl * 2 + 10), roofMat);
      roof.position.set(s * (sx1 - 9), 41, 0);
      roof.rotation.z = -s * 0.1; // tilted up toward the field
      root.add(roof);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2, zl * 2 + 10), rimMat);
      edge.position.set(s * (sx1 - 21), 42.2, 0);
      root.add(edge);
      // back wall holding the roof up
      const back = new THREE.Mesh(new THREE.BoxGeometry(2, 41, zl * 2 + 10), rimMat);
      back.position.set(s * (sx1 + 2), 20.5, 0);
      root.add(back);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(xl * 2 + 30, 5, 3), rimMat);
      r2.position.set(0, TIERS[1].y1 + 2.5, s * (ez1 + 1.5));
      root.add(r2);
    }
    // light towers
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.6, roughness: 0.4 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: night ? 0xfff6dd : 0x555555, emissiveIntensity: night ? 2.4 : 0.4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1, 64, 8), poleMat);
      pole.position.set(sx * (sx1 - 2), 32, sz * (ez0 + 30));
      root.add(pole);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 1.2), lampMat);
      lamp.position.set(sx * (sx1 - 2), 66, sz * (ez0 + 30));
      lamp.lookAt(0, 0, 0);
      root.add(lamp);
      if (night) {
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff3d0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
        glow.scale.set(34, 22, 1);
        glow.position.copy(lamp.position);
        root.add(glow);
      }
    }
    // jumbotrons
    this.sbCanvas = makeScoreboardCanvas();
    this.sbTex = new THREE.CanvasTexture(this.sbCanvas);
    this.sbTex.colorSpace = THREE.SRGBColorSpace;
    const sbMat = new THREE.MeshBasicMaterial({ map: this.sbTex, toneMapped: false });
    for (const s of [-1, 1]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(40, 21, 1.5), rimMat);
      frame.position.set(0, 44, s * (ez1 + 4));
      root.add(frame);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(37, 18.5), sbMat);
      scr.position.set(0, 44, s * (ez1 + 4) - s * 0.8);
      scr.rotation.y = s > 0 ? Math.PI : 0;
      root.add(scr);
    }
    this.sbKey = "";
    // sideline benches area
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.9 });
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 30), benchMat);
      b.position.set(s * (HALF_W + 8), 0.3, 0);
      b.castShadow = true;
      root.add(b);
    }
    // pylons
    const pyMat = new THREE.MeshStandardMaterial({ color: 0xff6a00, roughness: 0.6, emissive: 0x331100 });
    const pyGeo = new THREE.BoxGeometry(0.14, 0.5, 0.14);
    for (const sx of [-1, 1]) for (const z of [-60, -50, 50, 60]) {
      const p = new THREE.Mesh(pyGeo, pyMat);
      p.position.set(sx * (HALF_W + 0.07), 0.25, z);
      root.add(p);
    }
  }

  buildGoalposts(root) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xf6d31c, roughness: 0.35, metalness: 0.2, emissive: 0x2a2000 });
    const cyl = (r, h) => new THREE.CylinderGeometry(r, r, h, 10);
    for (const s of [-1, 1]) {
      const zEnd = s * END;
      const g = new THREE.Group();
      const base = new THREE.Mesh(cyl(0.17, 3.33), mat);
      base.position.set(0, 1.66, zEnd + s * 1.8);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 2.2, 10), new THREE.MeshStandardMaterial({ color: this.home && s > 0 ? this.home.primary : this.away?.primary || "#333", roughness: 0.8 }));
      pad.position.copy(base.position); pad.position.y = 1.1;
      const neck = new THREE.Mesh(cyl(0.12, 1.8), mat);
      neck.rotation.x = Math.PI / 2;
      neck.position.set(0, 3.33, zEnd + s * 0.9);
      const bar = new THREE.Mesh(cyl(0.1, 6.16), mat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 3.33, zEnd);
      g.add(base, pad, neck, bar);
      for (const x of [-3.08, 3.08]) {
        const up = new THREE.Mesh(cyl(0.07, 11.7), mat);
        up.position.set(x, 3.33 + 5.85, zEnd);
        g.add(up);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 1.3), new THREE.MeshBasicMaterial({ color: 0xff3b2f, side: THREE.DoubleSide }));
        flag.position.set(x, 15.4, zEnd);
        g.add(flag);
        (this.windFlags ||= []).push(flag);
      }
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      root.add(g);
    }
  }

  buildMarkers(root) {
    const lineMat = (c, op = 0.85) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false });
    this.losLine = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 0.22), lineMat(0x2f7dff));
    this.losLine.rotation.x = -Math.PI / 2; this.losLine.position.y = 0.025;
    this.fdLine = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 0.22), lineMat(0xffd400));
    this.fdLine.rotation.x = -Math.PI / 2; this.fdLine.position.y = 0.026;
    root.add(this.losLine, this.fdLine);
    // controlled player ring
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
    this.ctrlRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.82, 32), ringMat);
    this.ctrlRing.rotation.x = -Math.PI / 2; this.ctrlRing.position.y = 0.03;
    this.ctrlArrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    this.ctrlArrow.rotation.x = Math.PI;
    root.add(this.ctrlRing, this.ctrlArrow);
    // ball carrier: a ring in his team's side color (green yours, red theirs) and a football over his head
    this.carrierRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    this.carrierRing.rotation.x = -Math.PI / 2; this.carrierRing.position.y = 0.035; this.carrierRing.visible = false;
    this.carrierGlow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }));
    this.carrierGlow.rotation.x = -Math.PI / 2; this.carrierGlow.position.y = 0.032; this.carrierGlow.visible = false;
    this.carrierIcon = new THREE.Sprite(new THREE.SpriteMaterial({ map: footballIconTexture(), depthTest: false, transparent: true }));
    this.carrierIcon.scale.set(0.85, 0.85, 1); this.carrierIcon.renderOrder = 11; this.carrierIcon.visible = false;
    root.add(this.carrierGlow, this.carrierRing, this.carrierIcon);
    // badges on the grass under star players (X-Factors and Superstars)
    this.starTex = { super: starBadgeTexture("super"), xf: starBadgeTexture("xf"), zone: starBadgeTexture("xf", true) };
    const starGeo = new THREE.PlaneGeometry(1, 1);
    this.starMarks = Array.from({ length: 22 }, () => {
      const s = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({ map: this.starTex.super, transparent: true, depthWrite: false }));
      s.rotation.set(-Math.PI / 2, 0, 0, "YXZ"); s.position.y = 0.028; s.visible = false;
      root.add(s);
      return s;
    });
    // catch flash: a ring that bursts out from the player who caught the ball
    this.catchRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.0, 40), new THREE.MeshBasicMaterial({ color: 0x4cd685, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.catchRing.rotation.x = -Math.PI / 2; this.catchRing.position.y = 0.05; this.catchRing.visible = false;
    root.add(this.catchRing);
    this.catchFx = null;
    // pass target / landing marker
    this.target = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    this.target.rotation.x = -Math.PI / 2; this.target.position.y = 0.04;
    this.landMark = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.35, 32), new THREE.MeshBasicMaterial({ color: 0x36e0ff, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }));
    this.landMark.rotation.x = -Math.PI / 2; this.landMark.position.y = 0.045;
    root.add(this.target, this.landMark);
    // receiver badges
    this.badges = KEY_COLORS.map((c, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture(String(i + 1), c), depthTest: false, transparent: true }));
      s.scale.set(0.9, 0.9, 1);
      s.renderOrder = 10;
      s.visible = false;
      root.add(s);
      return s;
    });
    // kick aim arrow
    const ag = new THREE.BufferGeometry();
    ag.setAttribute("position", new THREE.Float32BufferAttribute([-0.35, 0, 0, 0.35, 0, 0, 0.35, 0, 7, 0.9, 0, 7, 0, 0, 9, -0.9, 0, 7, -0.35, 0, 7], 3));
    ag.setIndex([0, 1, 2, 0, 2, 6, 3, 4, 5]);
    this.aimArrow = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    this.aimArrow.position.y = 0.06;
    root.add(this.aimArrow);
    this.routeGroup = new THREE.Group();
    root.add(this.routeGroup);
    this.routeKey = "";
  }

  buildWeather(root, weather) {
    this.precip = null;
    if (weather !== "rain" && weather !== "snow") return;
    const n = weather === "rain" ? 5000 : 3500;
    const pos = new Float32Array(n * (weather === "rain" ? 6 : 3));
    const box = { x: 70, y: 40, z: 70 };
    const seeds = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { seeds[i * 3] = (Math.random() - 0.5) * box.x; seeds[i * 3 + 1] = Math.random() * box.y; seeds[i * 3 + 2] = (Math.random() - 0.5) * box.z; }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    let obj;
    if (weather === "rain") obj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaac4dd, transparent: true, opacity: 0.45 }));
    else obj = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, transparent: true, opacity: 0.9, depthWrite: false }));
    obj.frustumCulled = false;
    root.add(obj);
    this.precip = { obj, seeds, n, box, kind: weather, t: 0 };
  }

  buildBall(root, fx) {
    const g = new THREE.SphereGeometry(0.15, 16, 12);
    // pointed at both ends
    const gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) { const k = Math.max(0, 1 - (gp.getZ(i) / 0.15) ** 2) ** 0.22; gp.setXYZ(i, gp.getX(i) * k, gp.getY(i) * k, gp.getZ(i) * 1.75); }
    g.computeVertexNormals();
    const gold = fx === "gold";
    const ball = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: gold ? 0xd4af37 : 0x7a3b1c, roughness: gold ? 0.25 : 0.55, metalness: gold ? 0.8 : 0 }));
    ball.castShadow = true;
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    lace.position.set(0, 0.148, 0);
    ball.add(lace);
    for (const z of [-0.18, 0.18]) {
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.081, 0.009, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      stripe.position.z = z;
      ball.add(stripe);
    }
    this.hands = new BallHands();
    root.add(ball);
    this.ball = ball;
    this.ballSpin = 0;
    this.trail = null;
    if (fx === "trail") {
      const n = 40;
      const tg = new THREE.BufferGeometry();
      tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const pts = new THREE.Points(tg, new THREE.PointsMaterial({ color: 0xffa640, size: 0.35, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
      pts.frustumCulled = false;
      root.add(pts);
      this.trail = { pts, n, hist: [] };
    }
  }

  // ------------------------------------------------------------------ per-frame
  // view: { match, user, showRoutes, hints, attract }, and for a replay { replay, bodies, ball, speed, shot }
  frame(dt, view) {
    this.time += dt;
    const m = view.match;
    if (!this.root || !m) { this.renderer.render(this.scene, this.camera); return; }
    const bodies = view.bodies || m.bodies;
    const B = view.ball || m.ball;
    const carrier = B.st === "held" ? B.holder : null;
    // slow motion: the players and the ball move slower, not the camera. When the opening scene cuts, everyone is in his new pose at once.
    const pdt = view.film && view.cut ? 0.5 : dt * (view.speed ?? 1);
    const next = this.toPrepare.pop();
    if (next) next[0][next[2] ? "prepareFace" : "prepare"](next[1]);
    // players
    for (let i = 0; i < 22; i++) {
      const b = bodies[i];
      const md = this.models[i];
      if (!b || !b.rp) { md.root.visible = false; md.blob.visible = false; continue; }
      md.root.visible = true;
      md.setPlayer(b.rp);
      md.animate(b, pdt, carrier === b || (carrier && carrier.idx === b.idx));
      md.root.position.set(b.x, md.rootY, b.z);
      md.root.rotation.set(0, b.face + md.yawExtra, 0);
      if (md.rootPitch) md.root.rotateX(md.rootPitch);
      md.blob.visible = !this.shadows;
      md.blob.position.set(b.x, 0.015, b.z);
    }
    this.hands.update(pdt, this.models, bodies, B);
    if (this.refs) this.refs.update(dt, m, view, bodies, B, this.camera, this.shadows);
    if (this.coaches) this.coaches.update(dt, m, view, B, this.shadows);
    this.updateBall(pdt, B, m);
    this.updateMarkers(dt, m, view, bodies, B);
    this.updatePro(dt, m, view, bodies, B);
    for (const e of this.entrances || []) e.update(dt);
    this.updateWeather(dt);
    this.updateConfetti(dt);
    this.updateScoreboard(m, view.board);
    if (this.windFlags && m.wind) {
      const w = m.wind;
      for (const f of this.windFlags) { f.rotation.y = Math.atan2(w.x, w.z) + Math.sin(this.time * 6) * 0.15 * (w.speed || 1); }
    }
    // crowd shimmer
    this.excite = Math.max(0, this.excite - dt * 0.35);
    if (this.crowdTex) this.crowdTex.offset.y = Math.sin(this.time * 18) * 0.004 * this.excite;
    this.updateCamera(dt, m, view, B);
    if (this.crowd) this.crowd.update(this.time, Math.min(1, this.excite), this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  // Be a Pro: a small marker on your player while he's on the field; while he's off it, he
  // stands on his sideline with a few teammates and the camera watches from behind him.
  updatePro(dt, m, view, bodies, B) {
    this.onSideline = false;
    if (!m.pro || view.user < 0 || view.film) {
      if (this.sideline) this.sideline.hide();
      if (this.proMark) this.proMark.hide();
      return;
    }
    if (!this.sideline) {
      const team = m.userTeam;
      this.sideline = new Sideline(this.root, { look: this.looks[team], shadows: this.shadows, blobGeo: this.blobGeo, blobMat: this.blobMat });
      this.proMark = new ProMarker(this.root, m.proPlayer());
    }
    const me = bodies.find((b) => b.rp && b.rp.id === m.pro.id);
    if (me) {
      this.sideline.hide();
      const live = m.phase === "live";
      this.proMark.show(me.x, me.y || 0, me.z, { ring: !view.replay && me.state !== "down" && !this.ctrlRing.visible, named: !view.replay && !live && m.phase !== "final" });
    } else {
      this.sideline.update(dt, m, B, this.shadows);
      this.proMark.tagOnly(this.sideline.me.b.x, this.sideline.me.b.z);
      this.onSideline = m.phase !== "final" && !view.orbit;
    }
  }

  updateBall(dt, B, m) {
    const ball = this.ball;
    ball.visible = B.st !== "dead" || !!m.play;
    const hands = this.hands;
    ball.position.copy(hands.pos);
    ball.scale.setScalar(hands.scale);
    const q = new THREE.Quaternion();
    if (B.st === "air" || B.st === "dead_air") {
      const v = V(B.vx, B.vy, B.vz);
      const sp = v.length();
      const kick = B.pass && B.pass.kind !== "pass";
      if (kick) {
        this.ballSpin += dt * (B.spin || 10);
        const yaw = Math.atan2(B.vx, B.vz);
        q.setFromEuler(new THREE.Euler(this.ballSpin, yaw, 0, "YXZ"));
      } else if (sp > 0.1) {
        v.normalize();
        q.setFromUnitVectors(V(0, 0, 1), v);
        this.ballSpin += dt * 28;
        q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), this.ballSpin));
      }
    } else if (B.st === "held" && B.holder) {
      q.copy(hands.quat);
    } else if (B.st === "placed") {
      q.setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.15, 0, 0));
    } else if (B.st === "loose") {
      this.ballSpin += dt * Math.hypot(B.vx, B.vz) * 3;
      q.setFromEuler(new THREE.Euler(this.ballSpin, this.ballSpin * 0.37, 0));
      ball.position.y = Math.max(0.16, B.y);
    } else {
      q.setFromEuler(new THREE.Euler(0, m.origin ? (m.origin.f > 0 ? 0 : Math.PI) : 0, 0));
    }
    ball.quaternion.copy(q);
    hands.quat.copy(q);
    if (this.trail) {
      const T = this.trail;
      if (B.st === "air") T.hist.unshift(ball.position.clone()); else T.hist.length = Math.max(0, T.hist.length - 2);
      if (T.hist.length > T.n) T.hist.length = T.n;
      const arr = T.pts.geometry.attributes.position.array;
      for (let i = 0; i < T.n; i++) {
        const p = T.hist[i] || ball.position;
        arr[i * 3] = p.x; arr[i * 3 + 1] = T.hist[i] ? p.y : -50; arr[i * 3 + 2] = p.z;
      }
      T.pts.geometry.attributes.position.needsUpdate = true;
    }
  }

  // Before the snap every star has his badge under him; during the play only the ones in the
  // zone keep it, so the field stays easy to read.
  updateStarMarks(m, view, bodies) {
    const presnap = m.phase === "presnap", show = (presnap || m.phase === "live") && !view.attractClean && !view.replay && view.user >= 0;
    const el = this.camera.matrixWorld.elements;
    const yaw = Math.atan2(el[8], el[10]); // turned to be read from where the camera is
    for (let i = 0; i < 22; i++) {
      const s = this.starMarks[i], b = bodies[i];
      const star = show && b?.rp && b.state !== "down" ? m.stars?.[b.rp.id] : null;
      const zone = !!star && !!m.xfState[b.rp.id]?.on;
      s.visible = !!star && (presnap || zone);
      if (!s.visible) continue;
      const tex = this.starTex[zone ? "zone" : star.tier];
      if (s.material.map !== tex) s.material.map = tex;
      s.material.opacity = zone ? 1 : 0.9;
      s.scale.setScalar(zone ? 2 + Math.sin(this.time * 6) * 0.14 : star.tier === "xf" ? 1.6 : 1.3);
      s.rotation.y = yaw;
      // a bit toward the camera, so his legs don't hide it
      s.position.set(b.x + Math.sin(yaw) * 0.45, 0.028, b.z + Math.cos(yaw) * 0.45);
    }
  }

  updateMarkers(dt, m, view, bodies, B) {
    const P = m.play;
    const user = view.user;
    const presnap = m.phase === "presnap";
    const live = m.phase === "live";
    const scrimmage = P && (P.kind === "scrimmage" || P.kind === "punt" || P.kind === "fg");
    // LOS & first down
    const showLines = P && scrimmage && (presnap || live || m.phase === "playcall") && !view.attractClean;
    if (showLines && m.origin) {
      this.losLine.visible = true;
      this.losLine.position.set(0, 0.025, m.zOf(m.poss, m.los));
      const fdy = m.fdYfog;
      this.fdLine.visible = fdy < 100 && P.kind === "scrimmage";
      this.fdLine.position.set(0, 0.026, m.zOf(m.poss, fdy));
    } else { this.losLine.visible = false; this.fdLine.visible = false; }
    // catch flash follows the catcher for a moment
    if (this.catchFx) {
      const fx = this.catchFx;
      fx.t += dt;
      const k = fx.t / 0.7;
      if (k >= 1 || view.replay) { this.catchFx = null; this.catchRing.visible = false; }
      else {
        this.catchRing.visible = true;
        this.catchRing.position.set(fx.b.x, 0.05, fx.b.z);
        this.catchRing.scale.setScalar(1 + k * 2.6);
        this.catchRing.material.opacity = 0.9 * (1 - k);
      }
    }
    this.updateStarMarks(m, view, bodies);
    // controlled player
    const c = m.controlled;
    if (c && user >= 0 && c.team === user && (presnap || live) && c.state !== "down" && !view.replay) {
      this.ctrlRing.visible = true; this.ctrlArrow.visible = true;
      const pulse = 1 + Math.sin(this.time * 7) * 0.06;
      this.ctrlRing.scale.setScalar(pulse * (c.sprinting ? 1.12 : 1));
      this.ctrlRing.position.set(c.x, 0.03, c.z);
      this.ctrlArrow.position.set(c.x, 2.75 + Math.sin(this.time * 5) * 0.08, c.z);
    } else { this.ctrlRing.visible = false; this.ctrlArrow.visible = false; }
    // who has the ball
    const holder = B.st === "held" ? B.holder : null;
    if (holder && live && holder.state !== "down" && !view.replay && !view.attractClean) {
      const col = user < 0 ? 0xffffff : holder.team === user ? 0x4cd685 : 0xff5a3c;
      this.carrierRing.material.color.setHex(col);
      this.carrierGlow.material.color.setHex(col);
      const pulse = 1 + Math.sin(this.time * 6) * 0.07;
      this.carrierRing.scale.setScalar(pulse);
      this.carrierRing.position.set(holder.x, 0.035, holder.z);
      this.carrierGlow.position.set(holder.x, 0.032, holder.z);
      // above the control arrow when it's your player
      const over = this.ctrlArrow.visible && c === holder ? 3.45 : 2.95;
      this.carrierIcon.position.set(holder.x, over + (holder.y || 0) + Math.sin(this.time * 4) * 0.06, holder.z);
      this.carrierRing.visible = this.carrierGlow.visible = this.carrierIcon.visible = true;
    } else this.carrierRing.visible = this.carrierGlow.visible = this.carrierIcon.visible = false;
    // pass target & kick landing marker
    const pass = B.pass;
    this.target.visible = false; this.landMark.visible = false;
    if (B.st === "air" && pass && !view.replay) {
      if (pass.kind === "pass" && !pass.lateral && pass.tx != null) {
        this.target.visible = true;
        this.target.position.set(pass.tx, 0.04, pass.tz);
        this.target.scale.setScalar(1 + Math.sin(this.time * 10) * 0.08);
      } else if ((pass.kind === "punt" || pass.kind === "kickoff") && P?.landPred && user >= 0 && P.def === user) {
        this.landMark.visible = true;
        this.landMark.position.set(P.landPred.x, 0.045, P.landPred.z);
      }
    }
    // receiver badges
    for (const s of this.badges) s.visible = false;
    const userOffPass = user >= 0 && P && P.kind === "scrimmage" && P.off === user && P.offPlay?.type === "pass" && (presnap || (live && !P.thrown && P.passer?.hasBall && !P.crossedLOS));
    if (userOffPass && !view.replay) {
      for (const b of bodies) {
        if (b.team !== user || !b.key || b.key > 5) continue;
        const s = this.badges[b.key - 1];
        s.visible = true;
        let scale = 0.85;
        if (live && view.hints && P.passer && m.openness) {
          const o = m.openness(P.passer, b);
          if (o > 2.8) scale = 1.15 + Math.sin(this.time * 9) * 0.1;
          s.material.opacity = o > 1.2 ? 1 : 0.6;
        } else s.material.opacity = 1;
        if (presnap && m.hotRouteSel === b) scale = 1.25 + Math.sin(this.time * 10) * 0.1;
        s.scale.set(scale, scale, 1);
        s.position.set(b.x, 2.85, b.z);
      }
    }
    // kick aim arrow
    const K = m.kickMeter;
    if (K && presnap && user >= 0 && P.off === user) {
      this.aimArrow.visible = true;
      const f = m.dir[P.off];
      let base = f > 0 ? 0 : Math.PI;
      if (P.kind === "fg") base = Math.atan2(0 - B.x, f * END - B.z);
      const yaw = base - K.aim;
      const spot = P.kind === "kickoff" ? { x: B.x, z: B.z } : { x: m.origin.x, z: m.zOf(P.off, m.los) };
      this.aimArrow.position.set(spot.x, 0.06, spot.z);
      this.aimArrow.rotation.set(0, yaw, 0);
      const pw = K.phase === "aim" ? 1 : 0.6 + K.power * 0.9;
      this.aimArrow.scale.set(1, 1, pw);
    } else this.aimArrow.visible = false;
    // route art
    this.updateRoutes(m, view, bodies);
  }

  updateRoutes(m, view, bodies) {
    const P = m.play;
    const user = view.user;
    const want = view.showRoutes && user >= 0 && P && P.kind === "scrimmage" && P.off === user && m.phase === "presnap" && P.offPlay && !view.replay;
    if (!want) { if (this.routeKey) { this.clearRoutes(); this.routeKey = ""; } return; }
    const key = `${P.offPlay.id}|${P.flip}|${JSON.stringify(P.hot || {})}|${m.los}|${m.ballX}`;
    if (key === this.routeKey) return;
    this.clearRoutes();
    this.routeKey = key;
    const op = P.offPlay;
    const flip = P.flip;
    for (const b of bodies) {
      if (b.team !== P.off) continue;
      let a = (P.hot && P.hot[b.slot]) || op.as?.[b.slot];
      if (!a) continue;
      if (typeof a === "string") a = a === "block" ? null : { r: a };
      if (!a) continue;
      const R = ROUTES[a.r];
      if (!R) continue;
      const lat = m.latOf(b.x), depth = m.depthOf(b.z);
      const out = a.d != null ? a.d * flip : Math.abs(lat) > 0.6 ? Math.sign(lat) : flip;
      const pts = [m.rel(lat, depth)];
      for (const [o, d] of R.pts) {
        const dd = Math.min(d, 24);
        const w = m.rel(lat + o * out * (d > 24 ? 24 / d : 1), depth + dd);
        w.x = Math.max(-HALF_W + 0.5, Math.min(HALF_W - 0.5, w.x));
        w.z = clampN(w.z, -ROUTE_END, ROUTE_END);
        pts.push(w);
        if (d > 24) break;
      }
      const col = b.key ? KEY_COLORS[b.key - 1] : "#ffffff";
      this.routeGroup.add(ribbon(pts, 0.28, col, true));
    }
    if (op.type === "run" && op.run) {
      const carrier = bodies.find((b) => b.team === P.off && b.slot === (op.run.carrier || "RB"));
      if (carrier) {
        const pts = [{ x: carrier.x, z: carrier.z }];
        if (op.run.mesh) pts.push(m.rel(op.run.mesh[0] * flip, op.run.mesh[1]));
        for (const [l, d] of op.run.path || []) pts.push(m.rel(l * flip, Math.min(d, 12)));
        this.routeGroup.add(ribbon(pts, 0.34, "#ffd23f", true));
      }
    }
  }

  clearRoutes() {
    for (const o of [...this.routeGroup.children]) { this.routeGroup.remove(o); o.geometry.dispose(); o.material.dispose(); }
  }

  updateWeather(dt) {
    const W = this.precip;
    if (!W) return;
    W.t += dt;
    const arr = W.obj.geometry.attributes.position.array;
    const cx = this.camera.position.x, cz = this.camera.position.z;
    const fall = W.kind === "rain" ? 26 : 2.2;
    for (let i = 0; i < W.n; i++) {
      let y = W.seeds[i * 3 + 1] - fall * dt;
      if (y < 0) y += W.box.y;
      W.seeds[i * 3 + 1] = y;
      let x = W.seeds[i * 3], z = W.seeds[i * 3 + 2];
      if (W.kind === "snow") { x += Math.sin(W.t * 0.8 + i) * 0.01; W.seeds[i * 3] = x; }
      const wx = ((x + cx) % W.box.x + W.box.x * 1.5) % W.box.x - W.box.x / 2 + cx;
      const wz = ((z + cz) % W.box.z + W.box.z * 1.5) % W.box.z - W.box.z / 2 + cz;
      if (W.kind === "rain") {
        arr[i * 6] = wx; arr[i * 6 + 1] = y; arr[i * 6 + 2] = wz;
        arr[i * 6 + 3] = wx + 0.06; arr[i * 6 + 4] = y + 0.55; arr[i * 6 + 5] = wz + 0.04;
      } else { arr[i * 3] = wx; arr[i * 3 + 1] = y; arr[i * 3 + 2] = wz; }
    }
    W.obj.geometry.attributes.position.needsUpdate = true;
  }

  // The tunnels the teams run out of in the opening scene, as [team, which end]; none: takes them away.
  setEntrances(...list) {
    for (const e of this.entrances || []) e.dispose();
    this.entrances = this.root ? list.map(([team, end]) => new Entrance(this.root, team, end, { shadows: this.shadows, night: this.timeOfDay === "night" })) : [];
  }

  // confetti burst over an end zone in the scoring team's colors; fans: whether the crowd is happy about it
  celebrate(team, z, fans = team === 0) {
    if (!this.root) return;
    const n = 420, T = team ? this.away : this.home;
    if (!this.confetti) {
      const g = new THREE.PlaneGeometry(0.22, 0.12);
      const mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.confetti = { mesh, n, parts: [], dummy: new THREE.Object3D() };
    }
    const C = this.confetti;
    if (C.mesh.parent !== this.root) this.root.add(C.mesh);
    const cols = [new THREE.Color(T.primary), new THREE.Color(T.secondary), new THREE.Color("#ffffff"), new THREE.Color(T.accent || "#ffd23f")];
    C.parts = [];
    for (let i = 0; i < n; i++) {
      C.parts.push({ x: (Math.random() - 0.5) * 50, y: 18 + Math.random() * 16, z: z + (Math.random() - 0.5) * 22, vx: (Math.random() - 0.5) * 2, vy: -2 - Math.random() * 2, rx: Math.random() * 6, ry: Math.random() * 6, sp: 2 + Math.random() * 6 });
      C.mesh.setColorAt(i, cols[i % cols.length]);
    }
    C.mesh.instanceColor.needsUpdate = true;
    C.t = 0;
    if (fans) this.cheer(1); else this.calm();
  }

  updateConfetti(dt) {
    const C = this.confetti;
    if (!C || !C.parts.length) return;
    C.t += dt;
    for (let i = 0; i < C.n; i++) {
      const p = C.parts[i];
      p.x += (p.vx + Math.sin(this.time * 2 + i) * 0.6) * dt; p.y += p.vy * dt; p.rx += p.sp * dt; p.ry += p.sp * 0.7 * dt;
      if (p.y < 0.05) { p.y = 0.05; p.vy = 0; p.vx = 0; p.sp = 0; }
      C.dummy.position.set(p.x, p.y, p.z);
      C.dummy.rotation.set(p.rx, p.ry, 0);
      C.dummy.updateMatrix();
      C.mesh.setMatrixAt(i, C.dummy.matrix);
    }
    C.mesh.instanceMatrix.needsUpdate = true;
    if (C.t > 9) { C.parts = []; this.root.remove(C.mesh); }
  }

  // board: during a replay, what it showed during that play
  updateScoreboard(m, board) {
    if (!this.sbCanvas || !m.teams) return;
    const { quarter, clock } = board || m, [hs, as] = board?.scores || m.teams.map((t) => t.score), msg = board ? "" : this.sbMsg || "";
    const qn = quarter > 4 ? "OT" : ordinal(quarter);
    const key = `${hs}|${as}|${qn}|${Math.ceil(clock)}|${msg}`;
    if (key === this.sbKey) return;
    this.sbKey = key;
    drawScoreboard(this.sbCanvas, this.home, this.away, hs, as, qn, fmtClock(clock), msg);
    this.sbTex.needsUpdate = true;
  }

  setScoreboardMessage(msg, dur = 4) { this.sbMsg = msg; clearTimeout(this.sbT); this.sbT = setTimeout(() => { this.sbMsg = ""; }, dur * 1000); }

  // ------------------------------------------------------------------ camera
  setCameraMode(mode) { this.cam.mode = mode; }
  // On defense: "facing" looks at the offense from behind your defense (the default);
  // "chase" looks the way the offense is going and follows your player, then the pass.
  setDefenseView(v) { this.cam.chase = v === "chase"; }
  setCustomCamera(c) { this.cam.custom = { h: c.h ?? 10, d: c.d ?? 16, a: c.a ?? 0 }; }

  // forward direction (+1/-1 along z) for the "behind" camera; locked per play
  lockCamera(m, user) {
    const team = user >= 0 ? user : m.poss;
    this.cam.fwd = m.dir[team] || 1;
  }

  // Which way the camera looks. It stays put for the whole play. In the chase view it faces the
  // same way as on offense (the way the play is going), so chasing the runner is running
  // forward. It only turns when your defense takes the ball away, to face your end zone.
  // Returns true when the direction changed between plays (cut to it instead of swinging).
  aimCamera(dt, m, view, B) {
    const C = this.cam, P = m.play;
    const facesPlay = C.chase && (C.mode === "behind" || C.mode === "high" || (C.mode === "custom" && (C.custom?.a ?? 0) <= 45));
    const live = m.phase === "live" && !view.replay;
    if (live) { if (view.user >= 0 && P?.def === view.user && B.holder?.team === view.user) C.took = true; }
    else if (m.phase !== "whistle" && !view.replay) C.took = false;
    let f = C.fwd; // the sideline views keep their side of the field
    if (facesPlay && view.user >= 0 && P?.kind === "scrimmage" && !(C.took && !view.replay)) f = m.dir[P.off] || f;
    C.viewFwd = f;
    let d = (f > 0 ? 0 : Math.PI) - C.yaw;
    if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
    C.turning = live && Math.abs(d) > 0.02;
    if (C.turning) C.yaw += Math.max(-4.5 * dt, Math.min(4.5 * dt, d * (1 - Math.exp(-5 * dt))));
    else C.yaw += d;
    return C.chase && !live && Math.abs(d) > 1;
  }

  // On defense in the chase view: the player the camera follows, or null when it follows the ball.
  followed(m, view, B) {
    const c = m.controlled;
    if (!this.cam.chase || view.replay || view.user < 0 || !c || c.team !== view.user) return null;
    if (m.phase !== "live" && m.phase !== "whistle") return null;
    if (m.play?.thrown) return null; // once it's thrown, go with the ball
    return m.play?.def === view.user && B.holder?.team !== view.user && m.play.kind === "scrimmage" ? c : null;
  }

  cameraBasis() {
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    d.y = 0;
    if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
    d.normalize();
    return { fwd: { x: d.x, z: d.z }, right: { x: -d.z, z: d.x } };
  }

  focusPoint(m, B, view) {
    const P = m.play;
    const p = V(B.x, 0, B.z);
    const upright = m.pro && this.camera.aspect < 1; // a phone held upright shows little of the width: stay closer to your pro
    // the Gatorade shower: look at the winning coach
    if (m.phase === "final" && m.gatorade && !view.replay) return V(m.gatorade.x - m.gatorade.side * 4, 0, m.gatorade.z);
    if (!P || view.replay) return p;
    if (m.phase === "presnap" || m.phase === "playcall") {
      const f = this.cam.fwd;
      const pro = m.pro && m.controlled;
      // Be a Pro: lean toward your player, so a wide receiver is in the picture too
      if (pro && m.origin && P.kind === "scrimmage") return V(lerpN(m.origin.x * 0.6, pro.x, upright ? 1 : 0.45), 0, m.origin.z - f * 1);
      // kicks: center on the kicker so he stays in view while you aim
      if (P.kind === "kickoff") return V(B.x, 0, B.z + f * 3);
      if (m.origin && view.user === P.off && (P.kind === "punt" || P.kind === "fg")) return V(m.origin.x * 0.6, 0, m.origin.z - f * (P.kind === "punt" ? 13 : 6));
      return V(m.origin ? m.origin.x * 0.6 : B.x, 0, (m.origin ? m.origin.z : B.z) - f * 1);
    }
    if (B.st === "air" && B.pass) {
      if (B.pass.kind === "pass" && B.pass.tx != null) return V(lerpN(B.x, B.pass.tx, 0.55), 0, lerpN(B.z, B.pass.tz, 0.55));
      if (P.landPred) return V(lerpN(B.x, P.landPred.x, 0.6), 0, lerpN(B.z, P.landPred.z, 0.6));
    }
    if (view.user >= 0 && m.controlled && m.controlled.team === view.user && m.phase === "live" && (m.pro ? B.holder !== m.controlled : B.holder?.team !== view.user)) {
      if (this.cam.chase && P.thrown && P.kind === "scrimmage" && !(m.pro && P.off === view.user)) return p; // (a pro on offense stays in the picture)
      return V(lerpN(B.x, m.controlled.x, upright ? 0.75 : m.pro ? 0.5 : 0.35), 0, lerpN(B.z, m.controlled.z, 0.35));
    }
    return p;
  }

  // Where the camera is for one part of a replay (c, from clipsFor in replay.js).
  shotCamera(c, bodies, B) {
    const who = bodies[c.who] && B.holder?.idx !== c.who ? bodies[c.who] : null; // he doesn't have it yet: watch him
    const x = who ? who.x : B.x, z = who ? who.z : B.z, up = who ? 1.3 : Math.max(1.1, B.y * 0.8);
    const far = this.camera.aspect < 1 ? 1.35 : 1; // a phone held upright shows little of the width
    const s = SHOTS[c.shot] || SHOTS.low;
    const spot = () => V(x + c.side * s.side * far, s.up * far, z + c.dir * s.ahead * far);
    // a kick is watched from where it was kicked
    const pos = s.still ? (c.pos ||= spot()).clone() : spot();
    pos.x = clampN(pos.x, -HALF_W - 6, HALF_W + 6);
    pos.z = clampN(pos.z, -END + 1.5, END - 1.5);
    // up against an edge: over his head instead of on top of him
    pos.y += Math.max(0, 6 - Math.hypot(pos.x - x, pos.z - z)) * 0.7;
    return { pos, look: V(x, up, z) };
  }

  updateCamera(dt, m, view, B) {
    const C = this.cam;
    if (view.attract && C.mode !== "behind") C.mode = "behind";
    const cut = this.aimCamera(dt, m, view, B) || view.cut;
    // the direction the camera looks, and screen right
    const F = { x: Math.sin(C.yaw), z: Math.cos(C.yaw) }, R = { x: -F.z, z: F.x };
    const me = this.followed(m, view, B);
    const focus = this.focusPoint(m, B, view);
    const P = m.play;
    const airKick = B.st === "air" && B.pass && B.pass.kind !== "pass";
    const live = m.phase === "live" || !!view.replay;
    // A pass on defense (chase view): the camera goes with the ball, dropping back a little (5 yards at
    // most) to keep your player in the picture when he's behind it.
    const c = m.controlled;
    const pass = C.chase && live && !view.replay && P?.thrown && P.kind === "scrimmage" && P.def === view.user && c?.team === view.user && B.holder !== c;
    if (pass) {
      // stay with the ball: only a little ahead of it, toward where it's coming down
      focus.x = lerpN(B.x, focus.x, 0.4);
      focus.z = B.z + clampN(focus.z - B.z, -3, 3);
      focus.z -= F.z * clampN((focus.z - c.z) * F.z - 6, 0, 5);
    }
    let pos, look;
    const f = C.fwd;
    const z = C.zoom;
    const side = this.onSideline && !view.shot && !view.film;
    if (side !== !!C.side) { C.side = side; C.sideCut = true; }
    if (view.film) {
      pos = V(...view.film.pos); look = V(...view.film.look); // the opening scene moves the camera itself
    } else if (side) {
      // over his shoulder, watching the ball
      const b = this.sideline.me.b, s = Math.sign(b.x);
      pos = V(b.x + s * 6.2, 3.7, b.z - clampN((B.z - b.z) * 0.12, -2.5, 2.5) - 1.5);
      look = V(clampN(B.x, -HALF_W, HALF_W) * 0.8, -2.2, lerpN(b.z, B.z, 0.85));
    } else if (view.shot) {
      ({ pos, look } = this.shotCamera(view.shot, view.bodies, B));
    } else if (view.orbit) {
      C.orbit += dt * 0.08;
      const r = 70;
      pos = V(Math.sin(C.orbit) * r, 32, Math.cos(C.orbit) * r * 1.2);
      look = V(0, 0, 0);
    } else if (C.mode === "broadcast") {
      const side = -f;
      const zf = clampN(focus.z, -55, 55);
      pos = V(side * (HALF_W + 30) * z, 21 * z, zf - f * 4);
      look = V(focus.x * 0.4, 0, zf + f * 3);
    } else if (C.mode === "custom") {
      // your own view: height, distance and angle (0 = behind the play, 90 = from the sideline)
      const cc = C.custom || { h: 10, d: 16, a: 0 };
      const a = (cc.a * Math.PI) / 180;
      const gap = me ? Math.max(0, (me.z - B.z) * F.z - 2) : 0; // keep the ball in front of the camera
      const zf = clampN(me ? me.z - F.z * gap : focus.z, -55, 55), fx = me ? me.x * 0.75 + B.x * 0.25 : focus.x;
      const sa = Math.sin(a) * cc.d * z, ca = Math.cos(a) * cc.d * z, ahead = 2 + 5 * Math.cos(a);
      pos = V(fx * (1 - Math.sin(a)) + R.x * sa - F.x * ca, cc.h * z, zf + R.z * sa - F.z * ca);
      look = V(fx * (1 - Math.sin(a) * 0.6) + F.x * ahead, 1, zf + F.z * ahead);
      const lim = END + 8;
      if (Math.abs(pos.z) > lim) pos.z = Math.sign(pos.z) * lim;
      if (me) pos.x = clampN(pos.x, -HALF_W - 7, HALF_W + 7);
    } else if (C.mode === "high") {
      pos = V(focus.x * 0.6 - F.x * 22 * z, 30 * z, focus.z - F.z * 22 * z);
      look = V(focus.x * 0.8 + F.x * 8, 0, focus.z + F.z * 8);
      if (Math.abs(pos.z) > END + 4) { const over = Math.abs(pos.z) - END - 4; pos.z = Math.sign(pos.z) * (END + 4); pos.y += over * 0.5; }
    } else if (me) {
      // on defense: behind your player, but never so far up that the ball is behind the camera
      const gap = Math.max(0, (me.z - B.z) * F.z); // how far the ball is behind him
      const back = (14 + Math.max(0, gap - 2)) * z;
      const x = me.x * 0.75 + B.x * 0.25;
      pos = V(x * 0.9 - F.x * back, (8.6 + Math.min(gap, 25) * 0.12) * z, me.z - F.z * back);
      look = V(x * 0.9 - F.x * gap * 0.4, 1, me.z + F.z * (5.5 - gap * 0.4));
      // near the edges, slide up instead of back into the goalposts or the stands
      const lz = END - 2.5, lx = HALF_W + 7;
      const over = Math.max(0, Math.abs(pos.z) - lz) + Math.max(0, Math.abs(pos.x) - lx);
      pos.x = clampN(pos.x, -lx, lx); pos.z = clampN(pos.z, -lz, lz);
      pos.y += over * 0.6;
    } else {
      const far = airKick ? 1.4 : P && P.kind === "kickoff" && m.phase === "presnap" ? 1.25 : 1;
      const pre = !live && P && P.kind !== "kickoff";
      // pre-snap sits higher and looks shorter so the backfield stays in frame above the scorebug
      const back = (pass ? 11.5 : live ? 13.5 : pre ? 17 : 15) * far * z, h = (live ? 8.5 : pre ? 12.5 : 8) * far * z;
      const ahead = pre ? 5 : 7;
      pos = V(focus.x * (pass ? 0.9 : 0.75) - F.x * back, h, focus.z - F.z * back);
      look = V(focus.x * 0.92 + F.x * ahead, 1.2, focus.z + F.z * ahead);
      // Be a Pro: drop back and up when he's nearer than the ball (a cornerback running deep), and
      // slide over when he's out wide, just enough to keep him in the picture
      if (m.pro && live && !view.replay && c?.team === view.user && B.holder !== c) {
        const more = clampN(17 - (c.z - pos.z) * F.z, 0, 32);
        pos.z -= F.z * more; pos.y += more * 0.25;
        const depth = Math.max(10, (c.z - pos.z) * F.z);
        const room = depth * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect * 0.62;
        const off = c.x - lerpN(pos.x, look.x, Math.min(1, depth / Math.max(1, (look.z - pos.z) * F.z)));
        const dx = off - clampN(off, -room, room);
        pos.x += dx; look.x += dx;
      }
      // stay in front of the goalposts: slide up instead of back past the end line
      const lim = END - 2.5;
      if (Math.abs(pos.z) > lim) {
        const over = Math.abs(pos.z) - lim;
        pos.z = Math.sign(pos.z) * lim;
        pos.y += over * 0.6;
      }
    }
    if (cut || C.sideCut || view.film) { C.sideCut = false; C.pos.copy(pos); C.look.copy(look); }
    const k = view.shot ? 9 : live ? 4.2 : 3.2;
    C.pos.x = damp(C.pos.x, pos.x, k, dt); C.pos.y = damp(C.pos.y, pos.y, k, dt); C.pos.z = damp(C.pos.z, pos.z, k * 1.1, dt);
    C.look.x = damp(C.look.x, look.x, k * 1.3, dt); C.look.y = damp(C.look.y, look.y, k, dt); C.look.z = damp(C.look.z, look.z, k * 1.3, dt);
    // on defense: slide sideways with the player or the ball instead of tilting
    if ((me || pass) && !C.turning && (C.mode === "behind" || C.mode === "high")) C.look.x = damp(C.look.x, C.pos.x, k * 4, dt);
    this.camera.position.copy(C.pos);
    if (C.shake > 0) {
      C.shake = Math.max(0, C.shake - dt * 2.5);
      this.camera.position.x += (Math.random() - 0.5) * C.shake * 0.5;
      this.camera.position.y += (Math.random() - 0.5) * C.shake * 0.5;
    }
    this.camera.lookAt(C.look);
    // shadow camera follows the action
    if (this.sun) {
      this.sun.target.position.set(C.look.x, 0, C.look.z);
      this.sun.position.copy(this.sun.target.position).add(this.sunOffset);
    }
  }

  // green burst for your team's catch, red for the other team's
  catchFlash(b, mine) {
    if (!this.catchRing || !b) return;
    this.catchRing.material.color.setHex(mine ? 0x4cd685 : 0xff5a3c);
    this.catchFx = { b, t: 0 };
  }

  shake(a = 0.6) { this.cam.shake = Math.max(this.cam.shake, a); }
  cheer(level = 1) { this.excite = Math.max(this.excite, level); }
  // good for the visitors: only their own few fans get up
  calm() { this.excite = Math.min(Math.max(this.excite, 0.25), 0.3); }

  // screen -> spot on the field (y = 0), or null if the pointer is above the horizon
  groundPoint(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (d.y >= -1e-4) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  // world -> screen (for DOM overlays)
  project(x, y, z) {
    const v = V(x, y, z).project(this.camera);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, vis: v.z < 1 };
  }
}

// Replay camera angles, in yards from the player: to the side, off the ground, and ahead of him (behind: negative).
const SHOTS = {
  low: { side: 7.5, up: 2.6, ahead: 1.5 },
  front: { side: 3, up: 2.8, ahead: 10 },
  chase: { side: 1.5, up: 3.9, ahead: -8 },
  kick: { side: 2, up: 3.2, ahead: -7, still: true },
};
const GEO_SHARED = {};
function lerpN(a, b, t) { return a + (b - a) * t; }
function clampN(v, a, b) { return v < a ? a : v > b ? b : v; }

let _glow = null;
function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.3, "rgba(255,245,220,0.5)");
  gr.addColorStop(1, "rgba(255,240,200,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _glow = new THREE.CanvasTexture(c);
  _glow.userData.keep = true;
  return _glow;
}

// flat ribbon along ground points [{x,z}], with an arrow head
function ribbon(pts, w, color, arrow) {
  const pos = [], idx = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b.x - a.x, dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    pos.push(p.x - dz * w / 2, 0.05, p.z + dx * w / 2, p.x + dz * w / 2, 0.05, p.z - dx * w / 2);
    if (i < n - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  if (arrow && n >= 2) {
    const p = pts[n - 1], q = pts[n - 2];
    let dx = p.x - q.x, dz = p.z - q.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const k = pos.length / 3;
    const s = w * 2.2;
    pos.push(p.x - dz * s, 0.05, p.z + dx * s, p.x + dz * s, 0.05, p.z - dx * s, p.x + dx * s * 1.4, 0.05, p.z + dz * s * 1.4);
    idx.push(k, k + 1, k + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  mesh.renderOrder = 5;
  return mesh;
}

export { OFF_PLAY_BY_ID };
