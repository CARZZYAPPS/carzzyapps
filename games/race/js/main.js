// Hyper Race: puts everything together and runs it.
import { stopZoom } from "../../sports/football/js/ui/no-zoom.js";
import { setupFullscreen } from "../../sports/football/js/ui/fullscreen.js";
import { toast } from "../../sports/football/js/ui/dom.js";
import { carById, diffById, mapById, payout } from "./engine/data.js";
import { DT } from "./engine/physics.js";
import { earn, myStats, owns, recordRace, wonBefore } from "./engine/profile.js";
import { Race, makeTracks } from "./engine/race.js";
import { Sound } from "./audio.js";
import { Input } from "./input.js";
import { Renderer, VIEWS } from "./render/renderer.js";
import { canSave, isSignedIn, loadProfile, loadSettings, saveProfile, saveSettings, setBeforeHide } from "./save.js";
import { Hud } from "./ui/hud.js";
import { Screens } from "./ui/screens.js";

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

class App {
  constructor() {
    this.settings = loadSettings();
    this.sound = new Sound(this.settings.volume);
    this.tracks = {};
    this.race = null; this.racing = false; this.paused = false; this.view = "pebble";
    this.input = new Input({
      wake: () => this.sound.wake(),
      view: () => this.racing && !this.paused && (this.nextView(), true),
      reset: () => this.racing && !this.paused && this.race.phase === "racing" && (this.race.reset(), true),
      pause: () => { if (!this.racing || this.busy) return false; if (this.paused) { if (this.screens.name === "" ) this.resume(); } else this.pause(); return true; },
      mute: () => { this.settings.volume = this.settings.volume ? 0 : 70; this.applySettings("volume"); toast(this.settings.volume ? "Sound on" : "Sound off", "info", 1200); return true; },
    }, () => this.racing && !this.paused, () => this.settings.mouse);
    this.renderer = new Renderer($("gl"), this.settings);
    this.hud = new Hud(this);
    $("hud").append(this.hud.el);
    this.screens = new Screens(this);
    this.input.onDevice = (d) => { document.documentElement.dataset.device = d; if (this.racing) this.hud.showKeys(this.profile.races < 2 && this.race.t < 8); };
    document.documentElement.dataset.device = this.input.device;
    addEventListener("resize", () => { this.renderer.resize(); if (this.paused) this.draw(0); });
    new ResizeObserver(() => this.renderer.resize()).observe($("race-app"));
    document.addEventListener("visibilitychange", () => { this.sound.hide(document.hidden); if (document.hidden && this.racing && !this.paused && this.race.phase !== "done") this.pause(); });
    // drag the car in the garage to turn it
    let drag = null;
    $("ui").addEventListener("pointerdown", (e) => { if (!this.racing && e.target.closest(".g-stage, .home") && !e.target.closest("button, a")) drag = e.clientX; });
    addEventListener("pointermove", (e) => { if (drag != null) { this.renderer.dragGarage(e.clientX - drag); drag = e.clientX; } });
    for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => { drag = null; });
  }
  get canSave() { return canSave(); }
  get signedIn() { return isSignedIn(); }
  save() { saveProfile(this.profile); }

  async boot() {
    stopZoom();
    setupFullscreen();
    this.profile = await loadProfile((why) => { if (why !== "load-failed") toast("Couldn't save your garage. Check your connection.", "bad"); });
    setBeforeHide(() => { if (this.bank()) this.save(); });
    // signs and banners use the site's racing font: wait for it, but not for long
    await Promise.race([Promise.all(["italic 800 40px 'Barlow Condensed'", "800 40px 'Barlow Condensed'"].map((f) => document.fonts.load(f))).catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
    this.screens.home();
    this.draw(0);
    $("boot").classList.add("gone");
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  applySettings(k) {
    saveSettings(this.settings);
    if (k === "volume") this.sound.setVolume(this.settings.volume);
    if (k === "autoGas" || k === "touchSteer") this.hud.setTouch();
    if (k === "touchSteer") this.checkTilt();
    if (k === "mouse" && !this.settings.mouse && this.input.device === "mouse") this.input.setDevice("keys");
    if (k === "view" && this.paused) this.draw(0);
    if (k === "quality") {
      this.renderer.setQuality();
      if (this.race) this.renderer.startRace(this.race);
      else { this.renderer.clearGarage(); }
      this.draw(0);
    }
  }
  // Tilting has to be asked for right after a tap, once each visit. Where it can't be had, it's back to the buttons.
  async checkTilt() {
    if (this.settings.touchSteer !== "tilt" || this.input.device !== "touch" || (await this.input.startTilt()) || this.settings.touchSteer !== "tilt") return;
    this.settings.touchSteer = "buttons"; this.applySettings("touchSteer");
    this.screens.steerChanged?.();
    toast("This device won't share its tilt, so you're steering with the buttons.", "bad", 4500);
  }
  // Keeps a phone's screen from going dark during a race.
  async stayAwake(on) {
    try { if (on) { if (!this.awake || this.awake.released) this.awake = await navigator.wakeLock?.request("screen"); if (!this.racing) this.stayAwake(false); } else { const w = this.awake; this.awake = null; await w?.release(); } } catch { /* not allowed here */ }
  }
  nextView() { const i = VIEWS.findIndex((v) => v.id === this.settings.view), v = VIEWS[(i + 1) % VIEWS.length]; this.settings.view = v.id; this.applySettings("view"); this.hud.note(v.name, 900); }

  // The menus tell when they change, so only what's in sight is drawn.
  onScreen(name) { $("race-app").dataset.screen = name || "race"; }

  // ---------- A race ----------
  async startRace(mapId, diffId) {
    if (this.busy) return;
    this.busy = true;
    this.checkTilt();
    this.sound.wake(); this.sound.click();
    const map = mapById(mapId), p = this.profile, load = $("load");
    this.bank();
    p.map = mapId; p.diff = diffId; this.save();
    load.style.backgroundImage = `url(/games/race/img/${map.id}.jpg?v=2)`;
    $("load-name").textContent = map.name;
    load.hidden = false;
    this.screens.close();
    await nextFrame(); await nextFrame();
    try {
      const tracks = (this.tracks[mapId] ||= makeTracks(map)), paint = p.cars[p.car].paint;
      const race = new Race(tracks, { stats: myStats(p), carId: p.car, paint }, diffId, (Math.random() * 1e9) | 0, map);
      race.banked = 0; race.diffId = diffId;
      this.renderer.startRace(race);
      this.race = race; this.racing = true; this.paused = false; this.acc = 0; this.doneAt = null; this.lamps = -1;
      this.input.release();
      this.screens.hide();
      this.hud.start(race);
      $("hud").hidden = false;
      this.stayAwake(true);
      $("race-app").dataset.czBusy = "";       // keeps the site's popups away
      this.draw(0);
    } catch (err) {
      console.error(err);
      toast("That map couldn't be loaded. Please try again.", "bad", 5000);
      this.leaveRace(); this.screens.maps(mapId);
    }
    await nextFrame();
    load.hidden = true;
    this.last = performance.now();
    this.busy = false;
  }
  // Coins picked up are yours even if you quit.
  bank() { const r = this.race; if (!r || r.paid || r.picked <= r.banked) return false; earn(this.profile, r.picked - r.banked); r.banked = r.picked; return true; }

  pause() { if (!this.racing || this.paused || this.race.phase === "done") return; this.paused = true; this.input.release(); this.sound.quiet(); this.screens.pause(); }
  resume() { this.stayAwake(true); this.checkTilt(); this.screens.close(); this.paused = false; this.last = performance.now(); this.acc = 0; this.input.release(); }
  restart() { const r = this.race; this.startRace(r.map.id, r.diffId); }
  quit() { const id = this.race.map.id; if (this.bank()) this.save(); this.screens.close(); this.leaveRace(); this.screens.maps(id); }
  leaveRace() { this.stayAwake(false); this.racing = false; this.paused = false; this.race = null; this.sound.quiet(); this.hud.message(""); $("hud").hidden = true; delete $("race-app").dataset.czBusy; this.renderer.clearRace(); }

  finish() {
    const r = this.race, p = this.profile, place = r.place, map = r.map, firstWin = place === 1 && !wonBefore(p, map.id);
    const pay = payout(map, diffById(r.diffId), { place, picked: r.picked, driftTime: r.driftTime, firstWin });
    const fresh = recordRace(p, map.id, r.diffId, { place, lap: Math.min(...r.lapTimes), race: r.me.time });
    earn(p, pay.total - r.banked);
    r.paid = true;
    this.save();
    this.sound.finish(place);
    this.hud.message(place === 1 ? "You won!" : `${["", "", "2nd", "3rd", "4th", "5th", "6th"][place]} place`, "end");
    dispatchEvent(new CustomEvent("cz-xp-round-end", { detail: { game: "race", score: pay.total } }));
    this.result = { race: r, pay, place, fresh, mapId: map.id, diffId: r.diffId };
    this.doneAt = this.renderer.time + 2.3;
  }

  react(e) {
    const r = this.race, me = r.me, R = this.renderer, S = this.sound, H = this.hud, near = (c) => (c.track !== me.track || c.ride || me.ride ? Infinity : Math.hypot(c.x - me.x, c.z - me.z));
    switch (e.type) {
      case "count": S.count(); H.message(String(e.n), "count"); break;
      case "go": S.go(); H.message("Go!", "count go", 900); dispatchEvent(new CustomEvent("cz-xp-round-start", { detail: { game: "race" } })); break;
      case "coin": S.coin(e.streak, e.big); R.sparkle(e.coin); if (e.big) H.note(`+${e.worth} coins`, 1100); break;
      case "lap": S.lap(); H.message(e.last ? "Final lap" : `Lap ${e.lap}`, "", 1500); break;
      case "place": break;
      case "ride": if (e.car === me) { S.land(0.6); S.boost(); H.message(""); H.note(""); H.place(true); } break;
      case "drop": if (e.car === me) { S.boost(); H.place(false); H.message(r.leg.name || "", "", 2200); } break;
      case "pad": if (e.car === me) S.boost(); break;
      case "nitro": if (e.car === me) S.boost(); break;
      case "wall": { const d = near(e.car); if (d < 60) R.sparks(e.car, e.hard, e.side * 1); if (e.car === me) { S.scrape(e.hard); R.bump(0.15 + e.hard * 0.7); } break; }
      case "bump": { const mine = e.a === me || e.b === me; if (near(e.a) < 60) R.sparks({ ...e.a, x: (e.a.x + e.b.x) / 2, z: (e.a.z + e.b.z) / 2 }, e.hard * 0.5); if (mine) { S.hit(e.hard); R.bump(0.1 + e.hard * 0.5); } break; }
      case "land": if (e.car === me && e.air > 0.55) H.note(`${e.air.toFixed(1)}-second jump`, 1300); if (e.car === me && e.hard > 0.25) { S.land(e.hard); R.bump(e.hard * 0.5); } break;
      case "finish": this.finish(); break;
    }
  }

  // ---------- Every frame ----------
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const real = (now - this.last) / 1000, dt = Math.min(0.1, Math.max(0, real));
    this.last = now;
    this.input.readPad();
    if (document.hidden || this.busy) return;
    if (this.racing && this.race) { if (!this.paused) { this.play(dt); this.renderer.pace(real); } } else this.draw(dt);
  }

  play(dt) {
    const r = this.race, how = this.input.read(this.settings.autoGas, this.settings.touchSteer);
    r.revving = how.gas > 0;
    this.acc = Math.min(0.1, this.acc + dt);
    while (this.acc >= DT) {
      this.acc -= DT;
      for (const c of r.cars) { const q = (c.prev ||= {}); q.x = c.x; q.y = c.y; q.z = c.z; q.yaw = c.yaw; }
      r.step(how);
    }
    for (const e of r.events.splice(0)) this.react(e);
    if (r !== this.race) return;
    const lit = r.phase === "countdown" ? Math.min(4, Math.max(0, Math.floor((3.75 - r.wait) / 0.9))) : r.t < 4 ? 9 : 0;
    if (lit !== this.lamps) { this.lamps = lit; this.renderer.world.setLamps(lit, lit === 9); }
    if (this.profile.races < 2 && r.t > 8 && !this.hud.$.keys.hidden) this.hud.showKeys(false);
    this.sound.drive(r, false);
    this.renderer.drawRace(dt, this.acc / DT, this.settings.view, how.back);
    this.hud.update(how);
    if (this.doneAt && this.renderer.time > this.doneAt) { this.doneAt = null; $("hud").hidden = true; this.hud.message(""); this.screens.results(this.result); delete $("race-app").dataset.czBusy; }
  }

  // Draws what's in sight outside of play: the garage behind the menus, or a paused race.
  draw(dt) {
    if (this.race) { this.renderer.drawRace(0, 1, this.settings.view, false); return; }
    const s = this.screens.name;
    if (s !== "home" && s !== "garage") return;
    const p = this.profile, id = this.view;
    this.renderer.showGarage(id, owns(p, id) ? p.cars[id].paint : carById(id).paint);
    this.renderer.drawGarage(dt, s === "garage" ? -0.165 : 0.19);
  }
}

try {
  const app = new App();
  window.raceGame = app;
  await app.boot();
} catch (err) {
  console.error("Hyper Race could not start.", err);
  const gl = /WebGL/i.test(String(err?.message));
  $("boot-text").textContent = gl ? "Hyper Race needs WebGL, which this browser or device doesn't support." : "Hyper Race couldn't load. Check your connection and reload the page.";
  $("boot").classList.add("bad");
}
