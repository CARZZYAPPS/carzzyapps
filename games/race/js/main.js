// Hyper Race: puts everything together and runs it.
import { stopZoom } from "../../sports/football/js/ui/no-zoom.js";
import { setupFullscreen } from "../../sports/football/js/ui/fullscreen.js";
import { toast } from "../../sports/football/js/ui/dom.js";
import { MAPS, carById, mapById, payout } from "./engine/data.js";
import { countDay, diffFor, levelUp, newMedals, today } from "./engine/goals.js";
import { DT } from "./engine/physics.js";
import { earn, hasMap, lookOf, myStats, owns, recordRace, wonBefore } from "./engine/profile.js";
import { Race, makeTracks } from "./engine/race.js";
import { Sound } from "./audio.js";
import { Input } from "./input.js";
import { Renderer, VIEWS } from "./render/renderer.js";
import { MOMENTS } from "./render/rides.js";
import { Party } from "./party.js";
import { canSave, isSignedIn, loadProfile, loadSettings, saveProfile, saveSettings, setBeforeHide } from "./save.js";
import { Hud, nth } from "./ui/hud.js";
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
      pause: () => { if (!this.racing || this.busy) return false; if (this.menuUp) this.resume(); else if (this.paused) { if (this.screens.name === "" ) this.resume(); } else this.pause(); return true; },
      mute: () => { this.settings.volume = this.settings.volume ? 0 : 70; this.applySettings("volume"); toast(this.settings.volume ? "Sound on" : "Sound off", "info", 1200); return true; },
    }, () => this.racing && !this.paused && !this.menuUp, () => this.settings.mouse);
    this.renderer = new Renderer($("gl"), this.settings);
    this.hud = new Hud(this);
    $("hud").append(this.hud.el);
    this.screens = new Screens(this);
    this.party = new Party(this);
    this.input.onDevice = (d) => { document.documentElement.dataset.device = d; if (this.racing && this.race) this.hud.showKeys(this.profile.races < 2 && this.race.t < 8); };
    document.documentElement.dataset.device = this.input.device;
    addEventListener("resize", () => { this.renderer.resize(); if (this.paused) this.draw(0); });
    new ResizeObserver(() => this.renderer.resize()).observe($("race-app"));
    document.addEventListener("visibilitychange", () => { this.sound.hide(document.hidden); if (document.hidden && this.racing && !this.paused && this.race.phase !== "done" && !this.race.online) this.pause(); this.party.hidden(document.hidden); });
    // drag the car in the garage to turn it
    let drag = null;
    $("ui").addEventListener("pointerdown", (e) => { if (!this.racing && e.target.closest(".g-stage, .home") && !e.target.closest("button, a")) drag = e.clientX; });
    addEventListener("pointermove", (e) => { if (drag != null) { this.renderer.dragGarage(e.clientX - drag); drag = e.clientX; } });
    for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => { drag = null; });
  }
  get canSave() { return canSave(); }
  get signedIn() { return isSignedIn(); }
  save() { saveProfile(this.profile); clearTimeout(this.saidT); if (this.party.room) this.saidT = setTimeout(() => this.party.room?.setMe(this.party.me), 250); }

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
    // a friend's link goes straight to the room
    const code = new URLSearchParams(location.search).get("room")?.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code?.length === 5) { history.replaceState(null, "", location.pathname); this.screens.online().join(code); }
  }

  applySettings(k) {
    saveSettings(this.settings);
    if (k === "volume") this.sound.setVolume(this.settings.volume);
    if (k === "autoGas" || k === "touchSteer") this.hud.setTouch();
    if (k === "touchSteer") this.checkTilt();
    if (k === "mouse" && !this.settings.mouse) { this.input.buttons.clear(); if (this.input.device === "mouse") this.input.setDevice("keys"); }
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
  startRace(mapId, diffId) {
    const p = this.profile;
    if (this.busy) return;
    this.bank();
    p.map = mapId; p.diff = diffId; this.save();
    this.checkTilt(); this.sound.wake(); this.sound.click();
    const diff = diffFor(p, mapId, diffId);
    return this.load(mapId, (tracks, map) => new Race(tracks, { stats: myStats(p), carId: p.car, paint: p.cars[p.car].paint, look: lookOf(p) }, diff, (Math.random() * 1e9) | 0, map));
  }
  // Shows the loading picture while a race is put together. Resolves to whether it worked.
  async load(mapId, make) {
    this.busy = true;
    const map = mapById(mapId), load = $("load");
    load.style.backgroundImage = `url(/games/race/img/${map.id}.jpg?v=2)`;
    $("load-name").textContent = map.name;
    load.hidden = false;
    this.screens.close(); this.menuUp = false;
    await nextFrame(); await nextFrame();
    let ok = true;
    try {
      const race = make((this.tracks[mapId] ||= makeTracks(map)), map);
      race.banked = 0; race.air = 0;
      this.renderer.startRace(race);
      this.race = race; this.racing = true; this.paused = false; this.acc = 0; this.doneAt = null; this.lamps = -1; this.rideAt = null;
      this.input.release();
      this.screens.hide();
      this.hud.start(race);
      $("hud").hidden = false;
      this.stayAwake(true);
      $("race-app").dataset.czBusy = "";       // keeps the site's popups away
      this.draw(0);
    } catch (err) {
      console.error(err); ok = false;
      toast("That map couldn't be loaded. Please try again.", "bad", 5000);
      const online = this.race?.online || this.party.room;
      this.leaveRace(); if (online) this.party.leave(); this.screens.maps(mapId);
    }
    await nextFrame();
    load.hidden = true;
    this.last = performance.now();
    this.busy = false;
    return ok;
  }
  // Coins picked up are yours even if you quit.
  bank() { const r = this.race; if (!r || r.paid || r.picked <= r.banked) return false; earn(this.profile, r.picked - r.banked); r.banked = r.picked; return true; }

  skip() { if (this.race?.skip()) { this.sound.click(); this.hud.message(""); } }
  // Online the race goes on behind the menu.
  pause() { if (!this.racing || this.paused || this.menuUp || this.race.phase === "done") return; if (this.race.online) { this.menuUp = true; this.input.release(); this.screens.pause(); return; } this.paused = true; this.input.release(); this.sound.quiet(); this.screens.pause(); }
  resume() { this.stayAwake(true); this.checkTilt(); this.screens.close(); if (this.menuUp) { this.menuUp = false; this.input.release(); return; } this.paused = false; this.last = performance.now(); this.acc = 0; this.input.release(); }
  restart() { const r = this.race; this.startRace(r.map.id, r.diff.id); }
  quit() { const id = this.race.map.id; if (this.bank()) this.save(); this.screens.close(); this.menuUp = false; this.leaveRace(); if (this.party.room) { this.party.leave(); this.screens.online(); } else this.screens.maps(id); }
  leaveRace() { this.stayAwake(false); this.racing = false; this.paused = false; this.menuUp = false; this.race = null; this.sound.quiet(); this.hud.message(""); $("hud").hidden = true; delete $("race-app").dataset.czBusy; this.renderer.clearRace(); }

  // Everything a finished race brings. Online you race for coins, challenges and wins, but not for records: the cars may be lent.
  finish() {
    const r = this.race, p = this.profile, place = r.place, map = r.map, net = !!r.wasOnline, firstWin = !net && place === 1 && !wonBefore(p, map.id), own = r.clock;
    const pay = payout(map, r.diff, { place, picked: r.picked, driftTime: r.driftTime, firstWin, racers: r.cars.length });
    let fresh = {}, medal = null, hyper = null;
    if (net) { p.races++; p.online.races++; if (place === 1) { p.wins++; if (r.cars.filter((c) => c.human || c.wasHuman).length > 1) p.online.wins++; } }
    else {
      fresh = recordRace(p, map.id, r.diff.id, { place, lap: Math.min(...r.lapTimes), race: own });
      if (r.diff.id === "hyper" && place === 1) { // winning by a lot skips a level or two
        const by = r.results()[1].time - r.results()[0].time; p.hyper[map.id] = Math.max(p.hyper[map.id] || 0, r.diff.level + (by > 8 ? 2 : by > 4 ? 1 : 0)); hyper = p.hyper[map.id] + 1; }
      medal = newMedals(p, map.id);
    }
    earn(p, pay.total - r.banked);
    r.paid = true;
    const day = countDay(p, this.myMaps(), { map: map.id, diff: net ? "normal" : r.diff.id, place, coins: r.pickedCount, drift: r.driftTime, air: r.air }), level = levelUp(p);
    this.save();
    this.sound.finish(place);
    this.hud.message(place === 1 ? "You won!" : `${nth(place)} place`, "end");
    dispatchEvent(new CustomEvent("cz-xp-round-end", { detail: { game: "race", score: Math.min(30000, pay.total) } }));
    this.result = { race: r, pay, place, fresh, medal, hyper, day, level, mapId: map.id, diffId: r.diff.id };
    this.doneAt = this.renderer.time + 2.3;
  }
  myMaps() { return MAPS.filter((m) => hasMap(this.profile, m.id)).map((m) => m.id); }
  get day() { return today(this.profile, this.myMaps()); }

  react(e) {
    const r = this.race, me = r.me, R = this.renderer, S = this.sound, H = this.hud, near = (c) => (c.track !== me.track || c.ride || me.ride ? Infinity : Math.hypot(c.x - me.x, c.z - me.z));
    switch (e.type) {
      case "count": S.count(); H.message(String(e.n), "count"); break;
      case "go": S.go(); H.message("Go!", "count go", 900); dispatchEvent(new CustomEvent("cz-xp-round-start", { detail: { game: "race" } })); break;
      case "coin": S.coin(e.streak, e.big); R.sparkle(e.coin); if (e.big) H.note(`+${e.worth} coins`, 1100); break;
      case "lap": S.lap(); H.message(e.last ? "Final lap" : `Lap ${e.lap}`, "", 1500); break;
      case "place": break;
      case "ride": if (e.car === me) { S.land(0.6); S.boost(); H.note(""); H.place(true); H.message(e.place > 1 ? `${nth(e.place)} aboard` : "First aboard!", "", 1500); } else if (me.ride && me.ride.flight === e.car.ride?.flight) S.land(0.35); break;
      case "leave": if (me.ride?.flight === e.flight) H.aboard(null); break;
      case "drop": if (e.car === me) { S.boost(); H.place(false); H.message(r.leg.name || "", "", 2200); } else if (me.ride && me.ride.flight === e.flight) S.gone(); break;
      case "pad": if (e.car === me) S.boost(); break;
      case "nitro": if (e.car === me) S.boost(); break;
      case "wall": { const d = near(e.car); if (d < 60) R.sparks(e.car, e.hard, e.side * 1); if (e.car === me) { S.scrape(e.hard); R.bump(0.15 + e.hard * 0.7); } break; }
      case "bump": { const mine = e.a === me || e.b === me; if (near(e.a) < 60) R.sparks({ ...e.a, x: (e.a.x + e.b.x) / 2, z: (e.a.z + e.b.z) / 2 }, e.hard * 0.5); if (mine) { S.hit(e.hard); R.bump(0.1 + e.hard * 0.5); } break; }
      case "land": if (e.car === me && e.air > 0.55) { r.air += e.air; H.note(`${e.air.toFixed(1)}-second jump`, 1300); } if (e.car === me && e.hard > 0.25) { S.land(e.hard); R.bump(e.hard * 0.5); } break;
      case "finish": if (r.online) this.party.finishing(); else this.finish(); break;
    }
  }

  // The sounds and words of a ride, each as its moment comes. Skipping jumps over them.
  rideCues(R) {
    const F = R.flight, S = this.sound, H = this.hud, M = MOMENTS[F.leg.kind], was = this.rideAt ?? F.off - 0.01, t = F.off;
    this.rideAt = t;
    if (t - was > 0.3) return;
    const at = (x, fn) => { if (was < x && t >= x) fn(); }, big = F.leg.kind === "rocket";
    at(M.shut - 1.3, () => S.alarm()); at(M.shut, () => S.clunk());
    at(M.light, () => (big ? S.ignite() : S.spool()));
    if (big) { for (const n of [5, 4, 3, 2, 1]) at(M.up - n, () => { S.count(); H.message(String(n), "count"); }); at(M.split, () => { S.ignite(); S.clunk(); H.message("Boosters away", "", 1300); }); }
    at(M.up, () => { if (big) S.go(); S.boost(); H.message(big ? "Liftoff!" : "Takeoff!", "", 1500); });
    if (F.leg.kind === "plane") at(M.up + 2.6, () => S.clunk());       // the wheels folding up
    at(F.aboard[0].out - 2.3, () => { S.opened(); H.message("Get ready", "", 1500); });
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
    const r = this.race, how = this.menuUp ? { steer: 0, gas: 0, brake: 0 } : this.input.read(this.settings.autoGas, this.settings.touchSteer);
    r.revving = how.gas > 0;
    // skipping a flight: nitro, pressed anew
    if (how.nitro && !this.nitroWas && r.me.ride && r.me.ride.in > 1) this.skip();
    this.nitroWas = how.nitro;
    // online everyone's race runs by the host's clock
    if (r.online) this.acc = this.party.behind(r); else this.acc = Math.min(0.1, this.acc + dt);
    this.steps(r, how);
    for (const e of r.events.splice(0)) this.react(e);
    if (r.me.ride) this.rideCues(r.me.ride); else this.rideAt = null;
    if (r !== this.race) return;
    const lit = r.phase === "countdown" ? Math.min(4, Math.max(0, Math.floor((3.75 - r.wait) / 0.9))) : r.t < 4 ? 9 : 0;
    if (lit !== this.lamps) { this.lamps = lit; this.renderer.world.setLamps(lit, lit === 9); }
    if (this.profile.races < 2 && r.t > 8 && !this.hud.$.keys.hidden) this.hud.showKeys(false);
    this.sound.drive(r, false);
    this.renderer.drawRace(dt, this.acc / DT, this.settings.view, how.back);
    this.hud.update(how);
    if (this.doneAt && this.renderer.time > this.doneAt && this.result) { this.doneAt = null; $("hud").hidden = true; this.hud.message(""); this.screens.results(this.result); if (!r.wasOnline) delete $("race-app").dataset.czBusy; }
  }

  steps(r, how) {
    while (this.acc >= DT) {
      this.acc -= DT;
      for (const c of r.cars) { const q = (c.prev ||= {}); q.x = c.x; q.y = c.y; q.z = c.z; q.yaw = c.yaw; }
      r.step(how);
    }
    this.party.tell(r);
  }

  // Draws what's in sight outside of play: the garage behind the menus, or a paused race.
  draw(dt) {
    if (this.race) { this.renderer.drawRace(0, 1, this.settings.view, false); return; }
    const s = this.screens.name;
    if (s !== "home" && s !== "garage" && s !== "online" && s !== "lobby") return;
    const p = this.profile, id = this.view;
    this.renderer.showGarage(id, this.trying?.paint || (owns(p, id) ? p.cars[id].paint : carById(id).paint), { ...lookOf(p), ...this.trying }, 0, s === "home" || s === "online");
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
