// Draws the game: the garage with your car on a turntable, and races. Nothing here changes a race, it only shows it.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { clamp, lerp, rng, smooth, turn } from "../engine/util.js";
import { flameById, glowById, paintById } from "../engine/data.js";
import { CarModel } from "./car-model.js";
import { World } from "./world.js";
import { Coins, Flame, Marks, Pads, Particles, Under } from "./effects.js";
import { dispose, glow, softBox, texture, tint } from "./build.js";
import { makeSky, skyLight } from "./sky.js";
import { Rides } from "./rides.js";
import { thrust } from "./decks.js";
import { makeFall } from "./craft.js";
import { MenuRoad } from "./menu-road.js";

// Camera places: distance behind, height, how far ahead it looks, field of view.
export const VIEWS = [
  { id: "chase", name: "Behind", back: 6.4, up: 2.55, look: 7, fov: 64 },
  { id: "far", name: "Far behind", back: 9.6, up: 3.9, look: 8, fov: 60 },
  { id: "hood", name: "On the hood", back: 0, up: 0, look: 16, fov: 74 }, // back and up: `eye` in car-model.js,
];

export class Renderer {
  constructor(canvas, settings) {
    this.settings = settings;
    const r = (this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(60, 1, 0.25, 3200);
    this.time = 0; this.shake = 0; this.slow = 0; this.ease = 1;
    this.eye = new THREE.Vector3(); this.look = new THREE.Vector3(); this.tmp = new THREE.Vector3();
    this.setQuality();
    this.resize();
  }

  get high() { return this.settings.quality === "high"; }

  setQuality() {
    this.gl.shadowMap.enabled = this.high;
    this.composer?.dispose(); this.composer = null; this.bloom = null;
    if (this.high) {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.gl, target);
      this.composer.addPass(new RenderPass(this.scene, this.cam));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 0.95);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    if (this.w) this.resize(true);
  }

  resize(force) {
    const box = this.gl.domElement.parentElement.getBoundingClientRect(), w = Math.max(2, Math.round(box.width)), h = Math.max(2, Math.round(box.height));
    const ratio = Math.min(window.devicePixelRatio || 1, this.high ? 2 : 1.25) * this.ease;
    if (!force && w === this.w && h === this.h && ratio === this.ratio) return;
    Object.assign(this, { w, h, ratio });
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(w, h, false);
    if (this.composer) { this.composer.setPixelRatio(ratio); this.composer.setSize(w, h); }
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  // Sharpness goes down while frames are slow, and back up when there's time to spare.
  pace(dt) {
    if (dt > 0.2) return;
    this.avg = lerp(this.avg ?? 0.016, dt, 0.03);
    this.wait = (this.wait ?? 2) - dt;
    if (this.wait > 0) return;
    if (this.avg > 0.024 && this.ease > 0.55) { this.ease = Math.max(0.55, this.ease - 0.15); this.wait = 1.6; this.resize(); }
    else if (this.avg < 0.0172 && this.ease < 1 && !this.settled) { this.ease = Math.min(1, this.ease + 0.1); this.wait = 6; this.settled = (this.ups = (this.ups || 0) + 1) > 4; this.resize(); }
  }

  render() {
    if (this.composer) this.composer.render(); else this.gl.render(this.scene, this.cam);
    this.letGo();
  }
  letGo() { const go = this.melt; this.melt = null; go?.(); }
  // Keeps the picture as it is now on top, and lets it melt away once the next scene has been drawn.
  // rush: it also comes closer as it goes, for when you're driving on through.
  hold(ms, rush = false) {
    this.melt = null; this.render();
    const el = (this.was ||= document.getElementById("was")), from = this.gl.domElement, k = Math.min(1, 1280 / from.width);
    el.width = from.width * k; el.height = from.height * k;
    el.getContext("2d").drawImage(from, 0, 0, el.width, el.height);
    this.melting?.cancel(); el.hidden = false;
    const grow = rush && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "scale(1.22)" : "none";
    this.melt = () => { const a = (this.melting = el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: grow }], { duration: ms, easing: "ease-in-out", fill: "forwards" })); a.onfinish = () => { el.hidden = true; }; };
  }

  // ---------- Garage ----------
  // look: { flame, glow }. burn: seconds to show the nitro for. road: out on the coast road (the main menu), not in the garage.
  showGarage(carId, paintId, look = {}, burn = 0, road = false) {
    if (this.garage && this.shown && !!this.outside !== road) this.hold(550);
    if (!this.garage) {
      this.clearRace();
      const g = (this.garage = new THREE.Group());
      const sky = makeSky({ top: "#2c3542", mid: "#8b98a8", low: "#20242b", sun: [0.4, 0.9, 0.3], sunColor: "#ffffff", sunGlow: 1.6, sunSize: 0.02 });
      this.garageLight = skyLight(this.gl, sky, "#2a2e35"); dispose(sky);
      const room = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 14, 48, 1, true), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: texture(64, 256, (c) => { const f = c.createLinearGradient(0, 0, 0, 256); f.addColorStop(0, "#0a0c10"); f.addColorStop(0.62, "#1b2029"); f.addColorStop(0.9, "#3b4452"); f.addColorStop(1, "#20252d"); c.fillStyle = f; c.fillRect(0, 0, 64, 256); }), fog: false }));
      room.position.y = 7;
      const floor = new THREE.Mesh(new THREE.CircleGeometry(26, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.25, map: texture(1024, 1024, (c) => {
        c.fillStyle = "#30353e"; c.fillRect(0, 0, 1024, 1024);
        const r = rng(3); for (let i = 0; i < 9000; i++) { c.fillStyle = r() < 0.5 ? "rgba(0,0,0,.12)" : "rgba(255,255,255,.05)"; c.fillRect(r() * 1024, r() * 1024, 2, 2); }
        const f = c.createRadialGradient(512, 512, 60, 512, 512, 512); f.addColorStop(0, "rgba(255,255,255,.14)"); f.addColorStop(0.4, "rgba(0,0,0,0)"); f.addColorStop(1, "rgba(0,0,0,.75)"); c.fillStyle = f; c.fillRect(0, 0, 1024, 1024);
      }) }));
      floor.receiveShadow = true;
      // the turntable, with a striped rim
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.35, 0.16, 72, 1, true), new THREE.MeshStandardMaterial({ roughness: 0.5, map: texture(1024, 16, (c) => { for (let i = 0; i < 32; i++) { c.fillStyle = i % 2 ? "#e9ecef" : "#d8321f"; c.fillRect(i * 32, 0, 32, 16); } }) }));
      rim.position.y = 0.08;
      const plate = new THREE.Mesh(new THREE.CircleGeometry(3.25, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#3a4049", roughness: 0.35, metalness: 0.5 }));
      plate.position.y = 0.16; plate.receiveShadow = true;
      const key = new THREE.SpotLight("#fff4e4", 900, 40, 0.55, 0.7, 2); key.position.set(6, 11, 7); key.target.position.set(0, 0.4, 0);
      key.castShadow = this.high; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.radius = 5;
      const back = new THREE.SpotLight("#7fb4ff", 420, 40, 0.7, 0.8, 2); back.position.set(-8, 6, -8); back.target.position.set(0, 0.6, 0);
      // strip lamps overhead, seen in the paint
      for (const x of [-2.4, 2.4]) { const m = new THREE.Mesh(softBox(0.4, 0.12, 8, 0.04), new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false })); m.position.set(x, 8.6, 0); g.add(m); }
      this.table = new THREE.Group(); this.table.position.y = 0.16; this.table.rotation.y = 0.75;
      const studio = (this.studio = new THREE.Group()); studio.add(...g.children, room, floor, rim, plate, key, key.target, back, back.target);
      g.add(studio, this.table);
      this.garageParts = { rim, plate };
      this.scene.add(g);
      this.spin = 0.35; this.outside = null;
    }
    if (this.outside !== road) {
      this.outside = road; this.studio.visible = !road;
      if (road && !this.menuRoad) { this.menuRoad = new MenuRoad(this.gl, this.high); this.garage.add(this.menuRoad.node); }
      if (this.menuRoad) this.menuRoad.node.visible = road;
      const S = this.scene, M = this.menuRoad;
      if (road) { this.garage.add(M.sky); S.environment = M.light.texture; S.environmentIntensity = 0.8; S.fog = M.fog; this.gl.toneMappingExposure = 1.08; } else { M?.sky.removeFromParent(); S.environment = this.garageLight.texture; S.environmentIntensity = 0.75; S.fog = null; this.gl.toneMappingExposure = 1.05; }
      if (this.bloom) Object.assign(this.bloom, road ? { strength: 0.2, threshold: 1 } : { strength: 0.12, threshold: 1 });
      this.table.position.y = road ? 0 : 0.16; this.table.rotation.y = road ? 0 : 0.75; this.look3 = 0;
    }
    if (burn) this.burn = burn;
    const key = [carId, paintId, look.flame, look.glow].join();
    if (this.shown === key) return;
    const color = paintById(paintId);
    if (this.shownCar?.id === carId) this.shownCar.model.setPaint(color);
    else {
      if (this.shownCar) { this.table.remove(this.shownCar.model.root); this.shownCar.model.dispose(); }
      const model = new CarModel(carId, color);
      this.table.add(model.root);
      this.shownCar = { id: carId, model };
      this.drop = 1;
    }
    const S = this.shownCar;
    if (S.flameId !== look.flame) { if (S.flame) { S.model.root.remove(S.flame.node); dispose(S.flame.node); } S.flameId = look.flame; S.flame = new Flame(S.model, flameById(look.flame)); S.flame.halo?.scale.setScalar(0.95); }
    if (S.glowId !== look.glow) { S.under?.dispose(); S.glowId = look.glow; const g = glowById(look.glow); S.under = g.color ? new Under(S.model, g) : null; }
    this.shown = key;
  }
  dragGarage(dx) { if (this.outside) { this.look3 = clamp((this.look3 || 0) - dx * 0.004, -0.75, 0.75); this.held = 1.4; return; } if (this.table) { this.table.rotation.y += dx * 0.009; this.spin = dx * 0.25; this.held = 1.4; } }

  drawGarage(dt, side) {
    this.time += dt;
    if (!this.garage) return;
    this.held = Math.max(0, (this.held || 0) - dt);
    if (this.outside) { this.drawRoad(dt); return; }
    if (!this.held) this.spin = lerp(this.spin, 0.32, Math.min(1, dt));
    this.table.rotation.y += this.held ? 0 : this.spin * dt;
    this.garageParts.rim.rotation.y = this.table.rotation.y;
    this.drop = Math.max(0, (this.drop || 0) - dt * 2.6);
    const m = this.shownCar?.model;
    if (m) { m.root.position.y = this.drop ** 2 * 0.5; m.update(dt, { steer: 0.35 }); this.burn = Math.max(0, (this.burn || 0) - dt); this.shownCar.flame?.update(dt, this.burn > 0); this.shownCar.under?.update(true); }
    // the car sits beside the menu: to the right of it on wide screens, above it on tall ones
    const wide = this.w > this.h * 1.05, far = wide ? clamp(11.2 / Math.min(1.75, this.w / this.h) * 1.42, 8.4, 12.5) : clamp(8.6 / (this.w / this.h), 9, 15);
    this.cam.fov = 34; this.cam.position.set(0, wide ? 2.7 : 3.4, far); this.cam.lookAt(0, wide ? 0.72 : 0.7, 0);
    this.cam.setViewOffset(this.w, this.h, wide ? -this.w * (side ?? 0.17) : 0, wide ? 0 : this.h * 0.24, this.w, this.h);
    this.cam.updateProjectionMatrix();
    this.render();
  }

  // The main menu: driving along, seen from ahead.
  drawRoad(dt) {
    const m = this.shownCar?.model, t = this.time, wide = this.w > this.h * 1.05;
    if (!this.held) this.look3 = lerp(this.look3 || 0, 0, Math.min(1, dt * 1.5));
    this.menuRoad.update(Math.min(dt, 0.1)); this.menuRoad.sky.position.set(0, 0, 0);
    this.drop = 0;
    if (m) {
      m.root.position.set(Math.sin(t * 0.35) * 0.25, 0, Math.sin(t * 0.5) * 0.3); m.root.rotation.y = Math.cos(t * 0.35) * 0.012;
      m.update(dt, { speed: this.menuRoad.speed * 0.6, steer: Math.sin(t * 0.35) * 0.08, lean: Math.sin(t * 1.3) * 0.15, push: 0.25 + Math.sin(t * 2.1) * 0.1 });
      this.burn = Math.max(0, (this.burn || 0) - dt); this.shownCar.flame?.update(dt, t % 9 > 7.4); this.shownCar.under?.update(true);
    }
    const a = -0.56 + this.look3 + Math.sin(t * 0.21) * 0.05, far = wide ? clamp(15.4 / Math.min(2, this.w / this.h), 7.6, 10.5) : clamp(6.6 / (this.w / this.h), 7, 17), shake = 0.006;
    this.cam.fov = 36; this.cam.position.set(Math.sin(a) * far + Math.sin(t * 31) * shake, 1.15 + Math.sin(t * 0.3) * 0.08 + Math.sin(t * 43) * shake, Math.cos(a) * far); this.cam.lookAt(0, 0.95, 0);
    this.cam.setViewOffset(this.w, this.h, wide ? -this.w * 0.1 : 0, this.h * (wide ? (this.h < 480 ? 0.17 : this.h < 720 ? 0.13 : 0.06) : 0.175), this.w, this.h);
    this.cam.updateProjectionMatrix();
    this.render();
  }

  clearGarage() {
    if (!this.garage) return;
    if (this.menuRoad) { this.menuRoad.node.removeFromParent(); dispose(this.menuRoad.node); dispose(this.menuRoad.sky); this.menuRoad.light.dispose(); this.menuRoad = null; }
    if (this.shownCar) { this.table.remove(this.shownCar.model.root); this.shownCar.model.dispose(); }
    this.scene.remove(this.garage); dispose(this.garage); this.garageLight.dispose();
    this.garage = this.shownCar = this.shown = null;
    this.cam.clearViewOffset();
  }

  // ---------- Race ----------
  startRace(race) {
    this.clearGarage();
    this.clearRace(true);
    if (this.worldsOf !== race.map.id || this.worlds[0].high !== this.high) { for (const w of this.worlds || []) w.dispose(); this.scene.clear(); this.worldsOf = null; this.worlds = race.tracks.map((t) => new World(t, this.gl, { high: this.high })); this.worldsOf = race.map.id; }
    this.world = this.worlds[0];
    this.race = race;
    this.stage = new THREE.Group();
    this.smoke = new Particles(this.high ? 700 : 300);
    this.marks = new Marks(this.high ? 1200 : 500, race.map.id === "frost" ? "#4f6d8f" : race.map.id === "star" ? "#6bffe6" : "#0e0f12");
    this.items = race.tracks.map((t, i) => ({ coins: new Coins(race.coinSets[i]), pads: new Pads(t) }));
    for (const o of this.items) this.stage.add(o.coins.node, o.pads.node);
    this.rides = race.legs.length > 1 ? new Rides(race) : null;
    this.stage.add(this.smoke.node, this.marks.node);
    this.models = race.cars.map((c, i) => {
      const m = new CarModel(c.carId, paintById(c.paint), { number: c.human ? null : [7, 12, 23, 44, 58, 81][i] }), under = glowById(c.look?.glow);
      m.car = c; m.flame = new Flame(m, flameById(c.look?.flame)); m.under = under.color ? new Under(m, under) : null; m.lastV = 0; m.leanTo = 0;
      m.root.rotation.order = "YXZ";
      if (this.rides) { m.falls = [makeFall(false, paintById(c.paint).color), makeFall(true)]; for (const f of m.falls) m.root.add(f.node); }
      if (race.map.id === "frost") m.addSnow();
      this.stage.add(m.root);
      return m;
    });
    // headlights at night
    if (this.world.theme.night) {
      this.beam = new THREE.SpotLight("#fff1d6", 17, 70, 0.52, 0.75, 0.5); this.stage.add(this.beam, this.beam.target);
      this.fill = new THREE.PointLight("#cfd6ff", 26, 16, 1.6); this.stage.add(this.fill);
    }
    this.scene.add(this.stage);
    this.started = false; this.at = null;
    this.camYaw = race.me.yaw; this.shake = 0; this.zoom = 0;
    // draw everything once now, so nothing is slow the first time it's seen
    this.worlds.forEach((w, i) => this.rides?.fill(w, i));
    for (let i = this.worlds.length - 1; i >= 0; i--) { this.enter(i); if (this.rides) for (const n of this.rides.nodes) n.userData.was = n.visible, (n.visible = true); this.gl.compile(this.scene, this.cam); if (this.rides) for (const n of this.rides.nodes) n.visible = n.userData.was; }
  }
  // Shows one of a trip's places.
  enter(at) {
    if (this.at === at) return;
    for (const w of this.worlds) this.scene.remove(w.root);
    this.at = at; this.world = this.worlds[at]; this.world.deck?.begin(); this.started = false; this.settle = 1;
    this.scene.add(this.world.root); this.world.apply(this.scene, this.gl);
    if (this.bloom) Object.assign(this.bloom, this.world.theme.night ? { strength: 0.42, threshold: 0.9, radius: 0.6 } : { strength: 0.14, threshold: 1, radius: 0.4 });
    this.items.forEach((o, i) => { o.coins.node.visible = o.pads.node.visible = i === at; });
    this.coins = this.items[at].coins; this.pads = this.items[at].pads;
    this.smoke.clear(); this.marks.clear();
  }

  clearRace(keepWorld) {
    if (this.stage) { this.scene.remove(this.stage); for (const m of this.models) { m.dispose(); } this.smoke.dispose(); this.marks.dispose(); for (const o of this.items) { o.coins.dispose(); o.pads.dispose(); } if (this.rides) { this.rides.clear(); for (const n of this.rides.nodes) dispose(n); this.rides = null; } this.beam?.dispose(); this.fill?.dispose(); this.beam = this.fill = null; this.stage = null; this.models = []; this.race = null; }
    if (!keepWorld && this.world) this.scene.remove(this.world.root);
  }

  bump(power) { this.shake = Math.min(1, this.shake + power); }

  // a: how far between the last two steps of the race to draw (so motion is even at any frame rate).
  drawRace(dt, a, viewId, ahead) {
    const R = this.race;
    if (!R) return;
    this.time += dt;
    const me = R.me, stop = dt === 0;
    if (this.rides) { if (this.at !== R.leg.at) { if (this.started) this.hold(900, true); this.enter(R.leg.at); } this.rides.move(this.time, dt); }
    const here = R.tracks[this.at];
    for (const m of this.models) {
      const c = m.car, p = c.prev || c, x = lerp(p.x, c.x, a), y = lerp(p.y, c.y, a), z = lerp(p.z, c.z, a), yaw = p.yaw + turn(p.yaw, c.yaw) * a;
      const along = Math.sin(yaw) * c.at.tx + Math.cos(yaw) * c.at.tz, across = -Math.sin(yaw) * -c.at.tz + -Math.cos(yaw) * c.at.tx;
      // out of sight: in another place
      m.hide = c.track !== here;
      if (m.hide) { m.root.visible = false; m.root.position.set(0, -999, 0); m.x = m.z = 1e5; m.lastV = 0; continue; }
      m.root.visible = true;
      const pitch = c.ground ? -Math.atan((c.at.slope + c.tilt) * along) : clamp(-c.vy * 0.022, -0.22, 0.2), roll = c.ground ? c.at.bank * along : 0;
      m.pitch = lerp(m.pitch ?? pitch, pitch, Math.min(1, dt * 14)); m.roll = lerp(m.roll ?? roll, roll, Math.min(1, dt * 14));
      m.root.position.set(x, y, z);
      m.root.rotation.set(m.pitch, yaw, m.roll);
      m.x = x; m.y = y; m.z = z; m.yaw = yaw;
      if (m.falls) { const space = R.legs[c.leg - 1]?.craft === "rocket", k = c.fall ? smooth(0, 0.9, c.air) : 0; m.falls[0].set(space ? 0 : k); m.falls[1].set(space ? k : 0); if (k && c !== me && Math.hypot(x - this.cam.position.x, y + 4.8 - this.cam.position.y, z - this.cam.position.z) < 8) m.falls[0].node.visible = false; }     // (a parachute right in front of you would hide the road)
      if (!stop) {
        const push = clamp((c.speed - m.lastV) / Math.max(dt, 1 / 240) / 22, -1.6, 1.4); m.lastV = c.speed;
        const lean = -clamp(turn(p.yaw, c.yaw) * 120 * c.speed / 26, -1.5, 1.5);
        m.update(dt, { speed: c.speed, steer: c.drift ? clamp(-c.slide * 1.6, -1, 1) : c.steer, lean, push, brake: c.brake > 0 || (R.phase === "countdown") });
        m.flame.update(dt, c.burning || c.pad > 0.4); m.under?.update(c.ground);
        if (m.snow != null) this.packSnow(m, dt);
        this.trail(m, dt);
      }
    }
    if (!stop) this.smoke.update(dt);
    const M = this.models.find((m) => m.car === me);
    this.smoke.node.material.uniforms.scale.value = (this.h * this.ratio) / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
    this.coins.update(this.time, dt, M);
    this.pads.update(this.time);
    if (this.beam) {
      const fx = Math.sin(M.yaw), fz = Math.cos(M.yaw);
      this.beam.position.set(M.x + fx * 1.6, M.y + 1.1, M.z + fz * 1.6); this.beam.target.position.set(M.x + fx * 24, M.y - 1 + 24 * me.at.slope, M.z + fz * 24);
      this.fill.position.set(M.x - fx * 3.4, M.y + 3.2, M.z - fz * 3.4);
    }
    const fly = this.world.deck;
    if (fly) this.shake = Math.max(this.shake, thrust(fly.kind, R.flown) * (fly.kind === "plane" ? 0.16 : 0.3));
    this.placeCamera(dt, M, viewId, ahead);
    this.world.update(this.time, dt, Object.assign(this.tmp.set(M.x, M.y, M.z), { s: me.s }), R.flown);
    this.world.sky.position.copy(this.cam.position);
    this.render();
  }

  // Snow builds up on the tires as they roll, most of all off the road. Sliding and nitro throw some of it off again, in clumps.
  packSnow(m, dt) {
    const c = m.car, v = Math.abs(c.speed), deep = c.off && c.ground, loose = c.ground && v > 9 && (Math.abs(c.slide) > 0.14 || c.burning), to = deep ? 1 : loose ? 0.45 : 0.68, was = m.snow;
    if (c.ground) m.snow += (to - m.snow) * (1 - Math.exp(-dt * v * (to < m.snow ? 0.012 : deep ? 0.045 : 0.007)));
    if (!c.ground || v < 9 || Math.hypot(m.x - this.cam.position.x, m.z - this.cam.position.z) > 50) return;
    m.clump = (m.clump || 0) + dt * (m.snow < was ? 46 : deep ? 30 : 12) * m.snow;
    for (; m.clump >= 1; m.clump--) {
      const I = m.shapes.info, s = Math.random() < 0.5 ? 1 : -1, fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), back = I.ax[1] - I.wheel, side = s * I.tr + (Math.random() - 0.5) * 0.25;
      this.smoke.add({ x: m.x + fx * back - fz * side, y: m.y + 0.15 + Math.random() * 0.3, z: m.z + fz * back + fx * side, vx: c.vx * 0.6 + (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 2.5, vz: c.vz * 0.6 + (Math.random() - 0.5) * 2, size: 0.09 + Math.random() * 0.13, grow: -0.05, life: 0.3 + Math.random() * 0.35, fall: 11, drag: 0.5, color: "#f4f9ff" });
    }
  }

  // Smoke, dust and tire marks behind a car.
  trail(m, dt) {
    const c = m.car, id = this.world.map.id, sliding = c.ground && Math.abs(c.slide) > 0.14 && c.speed > 9, dirt = c.off && c.ground && Math.abs(c.speed) > 8, far = c !== this.race.me && Math.hypot(m.x - this.cam.position.x, m.z - this.cam.position.z) > 90;
    if (far) return;
    const I = m.shapes.info, fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), rx = -fz, rz = fx;
    const launch = c.ground && c.gas && c.speed < 9 && this.race.phase !== "countdown" && c.speed > 0.5;
    m.puff = (m.puff || 0) + dt * (sliding || launch ? 44 : dirt ? 34 : 0);
    for (const s of [1, -1]) {
      const wx = m.x + fx * I.ax[1] + rx * s * I.tr, wz = m.z + fz * I.ax[1] + rz * s * I.tr, wy = m.y + 0.035 - s * I.tr * Math.tan(c.at.bank) + I.ax[1] * (c.at.slope + c.tilt);
      this.marks.draw(c.id + "/" + s, wx, wy, wz, rx, rz, (sliding && !c.off) || launch || (c.brake > 0.6 && c.speed > 20 && c === this.race.me) ? clamp(Math.abs(c.slide) * 2.2 + 0.25, 0, 0.85) : 0);
      if (m.puff >= 1) {
        const color = dirt ? { canyon: "#c98552", palm: "#cdb98a", pine: "#8f8156", frost: "#ffffff", neon: "#6b6f80", moon: "#9b9995", island: "#cdb98a", cape: "#cdbf92" }[id] || "#bbb" : id === "frost" ? "#f2f8ff" : id === "neon" || id === "star" ? "#8d92ab" : "#dfe2e6";
        this.smoke.add({ x: wx + (Math.random() - 0.5) * 0.3, y: wy + 0.2, z: wz + (Math.random() - 0.5) * 0.3, vx: c.vx * 0.25 + (Math.random() - 0.5) * 2.4, vy: 0.8 + Math.random() * 1.2, vz: c.vz * 0.25 + (Math.random() - 0.5) * 2.4, size: dirt ? 1 : 0.8, grow: dirt ? 3.4 : 4.2, life: 0.55 + Math.random() * 0.5, alpha: dirt ? 0.5 : 0.34, color });
      }
    }
    if (m.puff >= 1) m.puff = 0;
  }

  sparks(c, hard, side = 0) {
    const n = Math.round(6 + hard * 22), rx = -Math.cos(c.yaw), rz = Math.sin(c.yaw);
    for (let i = 0; i < n; i++) this.smoke.add({ x: c.x + rx * side, y: c.y + 0.5, z: c.z + rz * side, vx: c.vx * 0.7 + (Math.random() - 0.5) * 11, vy: 1 + Math.random() * 6, vz: c.vz * 0.7 + (Math.random() - 0.5) * 11, size: 0.16 + Math.random() * 0.14, grow: -0.1, life: 0.3 + Math.random() * 0.45, fall: 15, drag: 0.6, color: i % 3 ? "#ffb347" : "#fff3c4" });
  }
  sparkle(q) {
    const night = this.world.theme.night;   // the glow at night would turn bright ones into a flash
    for (let i = 0; i < (q.big ? 22 : 8); i++) this.smoke.add({ x: q.x, y: q.y + 1.1, z: q.z, vx: this.race.me.vx * 0.75 + (Math.random() - 0.5) * 8, vy: 1.5 + Math.random() * 5, vz: this.race.me.vz * 0.75 + (Math.random() - 0.5) * 8, size: 0.26, grow: -0.2, life: 0.35 + Math.random() * 0.3, fall: 9, drag: 1, alpha: night ? 0.7 : 1, color: night ? (i % 2 ? "#a87a22" : "#b8a368") : i % 2 ? "#ffd45e" : "#fff6cf" });
  }

  placeCamera(dt, M, viewId, back) {
    const R = this.race, c = R.me, V = VIEWS.find((v) => v.id === viewId) || VIEWS[0], hood = V.id === "hood" && R.phase !== "done";
    const travel = Math.hypot(c.vx, c.vz) > 6 ? Math.atan2(c.vx, c.vz) : c.yaw, aim = M.yaw + turn(M.yaw, travel) * (hood ? 0 : 0.42);
    this.camYaw = !this.started ? aim : this.camYaw + turn(this.camYaw, aim) * Math.min(1, dt * (hood ? 30 : 7.5));
    const fast = smooth(18, 78, c.speed), boost = c.burning || c.pad > 0.3 ? 1 : 0;
    this.zoom = lerp(this.zoom, boost, Math.min(1, dt * 4));
    let yaw = this.camYaw + (back ? Math.PI : 0), dist = (hood ? -M.shapes.eye[0] : V.back) + (hood ? 0 : fast * 0.7 + this.zoom * 0.9), up = hood ? M.shapes.eye[1] : V.up, look = V.look, fov = V.fov + fast * 13 + this.zoom * 8;
    if (this.world.deck && !hood) { dist += 1.7; up += 1.25; }        // a better look at what he's driving on
    // in a new place the camera starts further back and catches up
    this.settle = Math.max(0, (this.settle || 0) - dt / 1.6);
    if (!hood && R.phase === "racing") { const k = smooth(0, 1, this.settle); dist += k * 3.6; up += k * 1.3; fov += k * 7; }
    // before the start the camera swings around from the front of the car
    if (R.phase === "countdown" && !hood) { const k = 1 - smooth(1.1, 3.6, R.wait); yaw += (1 - k) * 2.5; dist = lerp(5.6, dist, k); up = lerp(1.5, up, k); look = lerp(0, look, k); }
    if (R.phase === "done") { this.after = (this.after || 0) + dt; const k = smooth(0, 1.6, this.after); yaw += this.after * 0.32 * k; dist = lerp(dist, 7.4, k); up = lerp(up, 2.1, k); look = lerp(look, 0, k); fov = lerp(fov, 55, k); } else this.after = 0;
    if (this.w < this.h) fov = Math.min(88, fov + 14);
    const fx = Math.sin(yaw), fz = Math.cos(yaw), slope = c.at.slope * (Math.cos(turn(yaw, Math.atan2(c.at.tx, c.at.tz))));
    this.eye.set(M.x - fx * dist, M.y + up - slope * dist * 0.75, M.z - fz * dist);
    // stay over the road and the land
    const floor = R.track.height(R.track.locate(this.eye.x, this.eye.z, c.s).at, clamp(-(this.eye.x - c.at.x) * c.at.tz + (this.eye.z - c.at.z) * c.at.tx, -R.track.wall, R.track.wall));
    if (this.eye.y < floor + 0.9) this.eye.y = floor + 0.9;
    if (c.fall) { this.eye.y += 0.9; this.eye.x -= fx * 1.4; this.eye.z -= fz * 1.4; }
    this.look.set(M.x + fx * look, M.y + (hood ? 1.1 : 1.05) + slope * look * 0.85 - (c.fall && !hood ? 2.4 : 0), M.z + fz * look);
    if (!this.started || hood) this.height = this.eye.y; else this.height = lerp(this.height, this.eye.y, Math.min(1, dt * 14));
    this.eye.y = this.height;
    this.started = true;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    const q = this.shake ** 2 * 0.5 + (boost ? 0.018 : 0) + (c.off ? 0.03 * smooth(8, 30, c.speed) : 0), t = this.time * 47;
    this.cam.position.set(this.eye.x + Math.sin(t) * q, this.eye.y + Math.sin(t * 1.3 + 1) * q, this.eye.z + Math.cos(t * 0.9) * q);
    this.cam.lookAt(this.look);
    // a rival right on the camera would fill the screen with his insides
    for (const m of this.models) if (m !== M) m.root.visible = !m.hide && Math.hypot(m.x - this.eye.x, m.y + 0.7 - this.eye.y, m.z - this.eye.z) > 2.3;
    if (hood) this.cam.rotateZ(M.roll * 0.6);
    if (Math.abs(this.cam.fov - fov) > 0.01) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
  }

  // Where over a car its name goes on screen: [x, y, how clear], or null when it's out of sight.
  spot(c) {
    const m = this.models.find((q) => q.car === c);
    if (!m || m.hide || !m.root.visible) return null;
    const d = Math.hypot(m.x - this.cam.position.x, m.z - this.cam.position.z), v = this.tmp.set(m.x, m.y + 1.9, m.z).project(this.cam);
    return d > 160 || v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1 ? null : [((v.x + 1) / 2) * this.w, ((1 - v.y) / 2) * this.h, smooth(160, 110, d).toFixed(2)];
  }

  // The picture on screen (for screenshots in tests).
  get info() { return this.gl.info.render; }
}
