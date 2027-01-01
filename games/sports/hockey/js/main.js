// Carzzy Hockey: the app. Runs the loop, games, seasons, replays and online play; the menus are in ui/, the game itself in engine/.
import { Match, FOULS } from "./engine/match.js";
import { CelebrationPicker } from "../../football/js/ui/celebration-picker.js";
import { RINK, TEAMS, CELLY, CELLIES, makeTeam, shortName, setPlayerSerial } from "./engine/data.js";
import * as S from "./engine/season.js";
import {
  CLOUD, setStorage, loadProfile, saveProfile, loadSeason, savedText, saveSeason, deleteSeason, loadLiveGame, saveLiveGame, clearLiveGame, recordGame, recordSeasonEvent, isUnlocked, ICE_STYLES, PUCK_FX, HORNS,
} from "./engine/progress.js";
import { Renderer, CAMERAS } from "./render/renderer.js";
import { Input } from "./input.js";
import { TouchControls } from "./touch.js";
import { Audio } from "./audio.js";
import { Booth } from "./commentary.js";
import { Hud } from "./ui/hud.js";
import { Screens } from "./ui/screens.js";
import "./ui/season-screens.js";
import "./ui/league-screens.js";
import { pointsGameFinished } from "./score.js";
import { HockeyOpening } from "./opening.js";
import { findShots, showShots, closeUpFrom, closeUpSpeed } from "./replay-shots.js";
import { Tutorial, LESSONS } from "./tutorial.js";
import { DELAY, Mirror, Predictor, packState, packStats, diffState, mergeState, packInput, unpackInput } from "./online-game.js";
import { clubTeam, teamFromPick, cleanOnlineTeam, teamsClash, lookOfPick } from "./custom-teams.js";
import { h, toast } from "../../football/js/ui/dom.js";
import { fmtClock } from "../../football/js/engine/util.js";
import { setupFullscreen } from "../../football/js/ui/fullscreen.js";
import { stopZoom } from "../../football/js/ui/no-zoom.js";
import { SharedReplay } from "../../football/js/online-replay.js";
import { cloudStore, configureCloud, setCloudErrorHandler, isSignedIn, loadCloudSave, setBeforeHide, shouldShowTutorial, markTutorialShown } from "../../football/js/cloud.js";
import { cleanCode, quickMatch, createPrivate, joinCode, setRooms } from "../../football/js/online.js";
import { loadLogoImage } from "../../football/js/render/logos.js";
import { deleteLogos, uploadedLogoOf } from "../../football/js/logo-upload.js";

const STEP = 1 / 60, NONE = { mx: 0, mz: 0, sprint: false, pressed: new Set(), held: new Set() };
const LIVE_SAVE_EVERY = 5000;                            // ms between saves of a season game in progress
const SEND_LIVE = { direct: 1000 / 60, relay: 1000 / 15 }, SEND_IDLE = { direct: 100, relay: 250 }, KEYFRAME_EVERY = 3000;
const REPLAY_FPS = 30, REPLAY_KEEP = 8 * REPLAY_FPS;
const SLOWMO_FROM = ["net", "post", "above", "shooter", "ice"];   // where slow motion can be filmed from (setCamera in the renderer)
const FAST = 4;                                          // how much faster time goes while your pro is on the bench

// What to say when somebody comes out of the penalty box: it's only even once both teams have as many players.
function penaltyOver({ us, them }, mine) {
  const [a, b] = mine ? [us, them] : [them, us], sides = `${a} on ${b}`;
  if (a === b) return a >= 5 ? [mine ? "BACK TO FULL STRENGTH" : "PENALTY OVER", ""] : ["EVEN STRENGTH", sides];
  if (a > b) return [mine ? "POWER PLAY" : "STILL ON THE POWER PLAY", sides];
  return [mine ? "STILL SHORT-HANDED" : "SHORT-HANDED", sides];
}

class App {
  constructor() {
    this.profile = loadProfile();
    this.canvas = document.getElementById("gl");
    this.box = document.getElementById("gp-app");
    this.renderer = new Renderer(this.canvas, this.profile.settings);
    this.input = new Input(this.canvas);
    this.audio = new Audio();
    this.booth = new Booth(this.audio);
    this.hud = new Hud(this);
    this.cellyPicker = new CelebrationPicker(CELLIES, (i) => { this.audio.ui("confirm"); (this.online?.guest ? this.online.presses : this.presses).add(`celly${i}`); });
    this.screens = new Screens(this);
    this.touch = new TouchControls(this);
    this.league = null; this.match = null; this.side = -1;
    this.mode = "menu";                                  // menu, game or post
    this.acc = 0; this.last = performance.now(); this.paused = false;
    this.presses = new Set(); this.replay = null; this.tape = [];
    this.room = null;                                    // the online room (lobby and game)
    this.online = null;                                  // the online game in progress
    this.results = null;                                 // the season's last day
    this.applySettings();
    this.input.onKey((code) => this.onKey(code));
    // phones only allow sound from the end of a touch
    for (const t of ["pointerdown", "keydown", "pointerup"]) addEventListener(t, () => this.audio.ensure());
    this.canvas.addEventListener("pointerdown", () => { if (!this.skipReplay()) this.skipCelly(); });
    addEventListener("resize", () => this.renderer.resize());
    // the rink also changes size without the window doing so (the navbar hides during a game on short screens)
    if (window.ResizeObserver) new ResizeObserver(() => this.renderer.resize()).observe(this.box);
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.booth.hush(); if (document.hidden && this.mode === "game" && !this.online) this.pause(); });
    addEventListener("pagehide", () => { this.booth.hush(); if (!this.room) return; if (this.online) this.room.send({ t: "bye" }); this.leaveOnline(); });
    setupFullscreen(); stopZoom();
    // clubs' picture logos: what already shows them is drawn again once they've loaded
    for (const { id, logo } of TEAMS) if (logo.url) loadLogoImage(logo.url).then((ok) => {
      if (!ok) return;
      if (["quick", "seasonNew", "hub"].includes(this.screens.cur)) this.screens.show(this.screens.cur);
      if (this.mode === "menu" && this.match?.teams.some((t) => t.id === id)) this.startAttract();
    });
    this.startAttract();
    this.screens.show("main");
    this.tick = this.tick.bind(this);
    setInterval(() => this.hostBackground(), 500);
    requestAnimationFrame(this.tick);
    if (new URLSearchParams(location.search).has("fps")) {
      this.fps = { n: 0, sum: 0, worst: 0, el: h("div", { style: { position: "absolute", left: "8px", bottom: "4px", zIndex: 50, font: "12px monospace", color: "#fff", background: "rgba(0,0,0,.7)", padding: "2px 6px", pointerEvents: "none" } }) };
      this.box.append(this.fps.el);
    }
    if (/swiftshader|llvmpipe|software|basic render/i.test(this.renderer.gpu)) toast("Your browser isn't using your graphics chip, so the game will be slow. Turn on graphics (hardware) acceleration in your browser's settings, then restart it.", "bad");
    const boot = document.getElementById("boot");
    boot?.classList.add("gone"); setTimeout(() => boot?.remove(), 700);
  }

  get settings() { return this.profile.settings; }
  get playing() { return this.mode === "game" && !this.paused && !this.replay && !this.opening && !this.hud.modal; }

  applySettings() {
    const st = this.settings, open = (list, id) => (isUnlocked(this.profile, list.find((x) => x.id === id)?.unlock) ? id : list[0].id);
    st.puckFx = open(PUCK_FX, st.puckFx); st.iceStyle = open(ICE_STYLES, st.iceStyle); st.horn = open(HORNS, st.horn);
    this.audio.setVolume(st.volume); this.audio.music = st.music; this.audio.hornStyle = st.horn; this.input.mouseSteer = st.mouseSteer;
    this.booth.configure({ mode: st.commentary, vol: st.commentaryVol });
    this.renderer.settings = st;
    this.renderer.resize();
    if (this.match) { this.match.autoChange = this.autoChange(); this.pickCelebration(); }
  }
  pickCelebration() { if (this.side >= 0) this.match.celebrations[this.side] = this.settings.celebration; }
  autoChange() { const a = [true, true]; if (this.side >= 0 && !this.settings.autoChange && !this.gameCfg?.pro) a[this.side] = false; return a; }

  // Two CPU teams play behind the menus.
  startAttract() {
    const a = Math.floor(Math.random() * TEAMS.length), b = (a + 1 + Math.floor(Math.random() * (TEAMS.length - 1))) % TEAMS.length;
    const home = makeTeam(TEAMS[a]), away = makeTeam(TEAMS[b]);
    this.mode = "menu"; this.side = -1; this.replay = null; this.tutorial?.destroy(); this.tutorial = null;
    this.match = new Match({ home, away, human: [false, false], difficulty: 2, periodMin: 5 });
    this.renderer.build({ home, away, style: this.settings.iceStyle });
    this.renderer.mode = "orbit";
    this.audio.setCrowdSide("neutral"); this.audio.stopHorn(); this.booth.stop();
    this.hud.hide();
  }

  // ---------------------------------------------------------------- starting games
  // cfg: { mode: quick|season|online|tutorial, home, away, side, difficulty, periodMin, rules, playoff, pro, game, resume, seed, online, text }
  startMatch(cfg) {
    this.endOpening();
    this.tutorial?.destroy(); this.tutorial = null;
    const st = this.settings, side = cfg.side;
    this.gameCfg = cfg; this.side = side; this.online = cfg.online || null;
    const mc = {
      home: cfg.home, away: cfg.away, seed: cfg.seed, periodMin: cfg.periodMin, difficulty: cfg.difficulty, playoff: !!cfg.playoff,
      rules: cfg.rules || { penalties: st.penalties, offside: st.offside, icing: st.icing },
      shootoutGoalie: !cfg.online && st.shootoutGoalie, pro: cfg.pro ? { side, id: cfg.pro } : null,
      human: cfg.online ? [true, true] : [side === 0, side === 1],
    };
    let M = null;
    if (cfg.resume) try { M = Match.restore(cfg.resume, cfg.home, cfg.away); } catch (err) { console.error("Couldn't resume the saved game.", err); }
    const resumed = !!M;
    M ||= new Match(mc);
    this.match = M;
    M.autoChange = this.autoChange(); this.pickCelebration();
    if (!resumed && !this.online && cfg.mode !== "tutorial" && st.playGoalie) { M.playGoalie(side, true); M.drain(); }
    if (this.online) {
      Object.assign(this.online, { presses: new Set(), sentAt: 0, sentKey: "", sendAt: 0, ev: [], statsKey: "", statsAt: 0, remote: null, remoteAt: 0, remotePresses: new Set(), remoteN: 0, n: 0, relBase: null, keyAt: 0, rtt: null, pingAt: 0, lagQ: [], share: new SharedReplay(), tapeT: 0 });
      if (cfg.online.guest) { const m = this.online.mirror = new Mirror(M, DELAY[this.room?.linkKind || "relay"]); m.side = side; this.online.predictor = new Predictor(); }
    }
    this.renderer.build({ home: cfg.home, away: cfg.away, style: cfg.style || st.iceStyle });
    this.screens.hide();
    this.hud.build(M, side);
    Object.assign(this, { mode: "game", paused: false, replay: null, tape: [], tapeN: 0, acc: 0, endAt: 0, betweenAt: 0, savedAt: 0, slow: 0, was: null, rivalUp: 0 });
    this.input.clear(); this.presses.clear();
    this.audio.ensure();
    this.audio.setCrowdSide(cfg.neutral ? "neutral" : side === 0 ? "home" : "away");
    this.audio.cheer(0.6);
    this.renderer.mode = null;
    if (!resumed && !this.online && cfg.mode !== "tutorial" && st.opening) this.startOpening();
    else if (cfg.mode !== "tutorial") {
      const T = M.teams;
      this.hud.banner(`${T[1].name} at ${T[0].name}`, resumed ? `Back to the game · ${M.periodName} ${fmtClock(M.clock)}` : cfg.text || "", "", 3);
    }
    if (cfg.mode === "tutorial") this.booth.stop();
    else this.booth.start(M, { resumed, playoff: !!cfg.playoff, final: !!cfg.playoff && this.league?.playoffs?.round === S.ROUND_NAMES.length - 1 });
    if (cfg.mode === "season") this.saveLive();
    if (resumed && M.phase === "live") this.pause();
  }

  // The scene before a game (opening.js). The game waits for it.
  startOpening() {
    const c = this.gameCfg, M = this.match, L = c.mode === "season" ? this.league : null, T = M.teams;
    this.opening = new HockeyOpening({
      M, side: this.side, audio: this.audio, neutral: !!c.neutral, title: c.text || "Carzzy Hockey League", sub: T[0].city ? `Live from ${T[0].city}` : "",
      records: L && L.phase !== "preseason" ? T.map((t) => S.recordText(t.rec)) : null, pro: c.pro ? this.playerOf(c.pro) : null,
      skip: this.input.touchMode ? "tap to skip" : this.input.usingPad ? "any button to skip" : "any key to skip",
    });
    this.renderer.mode = "opening";
  }
  // True if there was one.
  endOpening() {
    if (!this.opening) return false;
    this.opening.destroy(); this.opening = null; this.renderer.mode = null;
    this.input.clear(); this.presses.clear();
    return true;
  }
  stepOpening(dt) {
    const f = this.opening.frame(dt, this.renderer.h > this.renderer.w);
    if (!f) { this.endOpening(); this.openCut = true; return this.match; }
    this.renderer.film = f.film; this.openCut = f.cut;
    return f.view;
  }

  startTutorial(id) {
    const T = (x) => makeTeam(TEAMS.find((t) => t.id === x));
    this.startMatch({ mode: "tutorial", lesson: id, home: T("BOS"), away: T("MIA"), side: 0, difficulty: 0, periodMin: 5, rules: { penalties: false, offside: false, icing: false }, style: "classic" });
    this.tutorial = new Tutorial(this, id);
  }
  lessonDone() {
    const id = this.tutorial.lesson.id, i = LESSONS.findIndex((l) => l.id === id), next = LESSONS[i + 1];
    this.profile.tutorial = { ...this.profile.tutorial, [id]: true };
    saveProfile(this.profile);
    this.paused = true;
    this.hud.showModal("Lesson complete", next ? `You finished ${LESSONS[i].title}.` : "That's every lesson. You're ready for a real game!", [
      next && { label: "Next lesson", sub: next.title, fn: () => this.startTutorial(next.id) }, { label: "Keep practicing", fn: () => this.resume() }, { label: "All lessons", fn: () => this.quitGame() },
    ].filter(Boolean), { onEsc: () => this.resume() });
  }

  rematch() {
    const c = this.gameCfg, fresh = (t) => (!c.league && TEAMS.some((d) => d.id === t.id) ? clubTeam(t.id, this.franchise()) : t);
    this.startMatch({ ...c, seed: undefined, home: fresh(c.home), away: fresh(c.away) });
  }

  // ---------------------------------------------------------------- seasons
  // The franchise season (never the Be a Pro one), open or saved.
  franchise() { return this.league && !this.league.pro ? this.league : loadSeason(); }
  openSeason(L, isNew = false) {
    if (isNew || !this.league || !!this.league.pro !== !!L.pro) { this.results = null; this.screens.tab = "home"; }
    this.league = L;
    for (const T of L.teams) {
      const url = uploadedLogoOf(T);
      if (url) loadLogoImage(url).then((ok) => { if (ok && this.league === L && this.screens.cur === "hub") this.screens.show("hub"); });
    }
    setPlayerSerial(100000 + L.year * 1000);
    if (isNew) clearLiveGame(!!L.pro);
    this.saveLeague();
    this.screens.show("hub");
  }
  deleteLeague(L) {
    deleteSeason(!!L.pro);
    if (this.league && !!this.league.pro === !!L.pro) this.league = null;
    this.dropLogos(...L.teams);
  }
  // Uploaded logos can be shared: a season started from a custom league has the league's. So they're only deleted once
  // nothing saved has them. Call this after saving whatever no longer does, with the teams (or looks) that had them.
  logoInUse = (url) => savedText().includes(url) || JSON.stringify([this.league, this.screens.seasonCfg]).includes(url);
  dropLogos(...looks) { deleteLogos(...looks.map(uploadedLogoOf).filter((url) => url && !this.logoInUse(url))); }
  signedIn() { return isSignedIn(); }
  saveLeague() { if (this.league && !saveSeason(this.league)) toast("Couldn't save your season.", "bad"); }

  // Which game of the season it is, so a saved one is only continued in its place.
  gameKey(g) { const L = this.league, s = L.phase === "playoffs" ? S.userSeries(L) : null; return [L.year, L.phase, L.week, L.playoffs?.round ?? "", s?.n ?? "", g.h, g.a].join("|"); }
  saveLive(force = true) {
    const c = this.gameCfg, now = performance.now();
    if (this.mode !== "game" || c?.mode !== "season" || this.match.phase === "final" || (!force && now - this.savedAt < LIVE_SAVE_EVERY)) return;
    this.savedAt = now;
    saveLiveGame({ key: this.gameKey(c.game), snap: this.match.snapshot() }, !!this.league.pro);
  }
  savedGame() {
    const L = this.league, live = L && loadLiveGame(!!L.pro), g = L && S.userGame(L);
    return live?.snap && g && live.key === this.gameKey(g) ? live : null;
  }
  playSeasonGame() {
    const L = this.league, g = S.userGame(L);
    if (!g) return;
    const po = L.phase === "playoffs", s = po ? S.userSeries(L) : null;
    this.startMatch({
      mode: "season", home: S.teamById(L, g.h), away: S.teamById(L, g.a), side: g.h === L.userTeam ? 0 : 1, difficulty: L.difficulty, periodMin: L.periodMin, rules: L.rules, playoff: po, game: g,
      pro: L.pro?.id, resume: this.savedGame()?.snap, text: po ? `${S.ROUND_NAMES[L.playoffs.round]} · Game ${s.n + 1}` : S.weekLabel(L),
    });
  }
  simSeasonGame(days = 1) {
    const L = this.league, all = { items: [], levelUps: [], unlocked: [], achievements: [], xp: 0 };
    clearLiveGame(!!L.pro);
    let w = 0, n = 0;
    const phase = L.phase, round = L.playoffs?.round;
    // stops at the playoffs, and at the end of a round
    while (n < days && L.phase === phase && L.playoffs?.round === round && ["preseason", "regular", "playoffs"].includes(phase)) {
      const g = S.userGame(L);
      S.simDay(L, true);
      if (g) { n++; const mine = g.h === L.userTeam ? g.hs - g.as : g.as - g.hs; if (mine > 0) w++; if (days === 1) toast(`Simulated: ${mine > 0 ? "win" : "loss"}, ${Math.max(g.hs, g.as)}-${Math.min(g.hs, g.as)}`, mine > 0 ? "good" : "bad"); } else n++;
      const r = this.completeDay();
      for (const k in all) if (k === "xp") all.xp += r.xp; else all[k].push(...r[k]);
      if (phase === "playoffs" && days > 1 && !S.userSeries(L) && g) break;
      if (S.deadlineDay(L)) break; // a last chance to trade
    }
    if (days > 1 && phase !== "playoffs") toast(`Simulated ${n} ${phase === "preseason" ? "preseason " : ""}game${n === 1 ? "" : "s"}: ${w} won, ${n - w} lost.`);
    this.rewardToasts(all);
    this.screens.show("hub");
  }
  // Sims the rest of the playoffs once you're out.
  simToEnd() { const L = this.league; for (let i = 0; i < 60 && L.phase === "playoffs"; i++) { S.simDay(L, true); this.rewardToasts(this.completeDay()); } this.screens.show("hub"); }

  // After your game: the rest of the league plays, and season milestones pay out.
  completeDay() {
    const L = this.league, out = { items: [], levelUps: [], unlocked: [], achievements: [], xp: 0 };
    S.simDay(L);
    this.results = S.weekGames(L).map((g) => ({ h: S.teamAbbr(L, g.h), a: S.teamAbbr(L, g.a), hs: g.hs, as: g.as, x: g.so ? "SO" : g.ot ? "OT" : "", me: S.isUserGame(L, g) }));
    const offers = L.pro?.request?.offers.length || 0, ev = S.advance(L), p = L.pro && S.proPlayer(L);
    if (p) { const c = S.careerLine(p); if (c.g + c.a >= 50) ev.push("pro_100"); }
    for (const e of ev) if (["winning_season", "playoffs", "champion", "sweep", "pro_100"].includes(e)) { const r = recordSeasonEvent(this.profile, e); for (const k in out) if (k === "xp") out.xp += r.xp; else out[k].push(...r[k]); }
    if ((L.pro?.request?.offers.length || 0) > offers) toast("A club made an offer for you! See My Player.", "good", 4500);
    if (ev.includes("deadline")) toast("Trade deadline day: trades close after today's games.", "", 4500);
    if (ev.includes("deadlinePassed")) toast("The trade deadline has passed.", "", 4500);
    this.lastEvents = ev;
    this.saveLeague();
    return out;
  }
  rewardToasts(r) {
    for (const a of r.achievements) toast(`Achievement unlocked: ${a.name}`, "ach", 4500);
    for (const v of r.levelUps) toast(`Coach level up! Level ${v}`, "good", 4500);
    for (const u of r.unlocked) toast(`Unlocked: ${u.name}`, "good", 4500);
  }
  beginOffseason() {
    const L = this.league;
    recordSeasonEvent(this.profile, "season_done");
    S.startOffseason(L);
    if (L.pro) { this.startNextSeason(); return; }       // the club runs its own summer
    this.results = null; this.screens.tab = "home";
    this.saveLeague();
    this.screens.show("hub");
  }
  startNextSeason() {
    S.startNewSeason(this.league);
    this.results = null; this.screens.tab = "home";
    this.saveLeague();
    toast(`Season ${this.league.year} begins!`, "good");
    this.screens.show("hub");
  }

  // ---------------------------------------------------------------- the end of a game
  finishGame() {
    const M = this.match, c = this.gameCfg, u = this.side, won = M.winner === u, L = this.league, season = c.mode === "season";
    const goals = season && L.pro ? S.checkProGoals(L, M.stats[L.pro.id]) : null;
    const rewards = recordGame(this.profile, M, u, { mode: season && L.pro ? "pro" : c.mode, playoff: season && c.playoff, goals: goals?.filter((g) => g.done).map((g) => ({ label: g.text, xp: g.xp })) });
    const points = pointsGameFinished(c, M, u);
    let sub = "";
    if (season) {
      clearLiveGame(!!L.pro);
      S.recordUserGame(L, c.game, M);
      const pre = L.phase === "preseason", x = this.completeDay(), ev = this.lastEvents;
      for (const k in x) if (k === "xp") rewards.xp += x.xp; else rewards[k].push(...x[k]);
      const s = S.userSeries(L), T = S.teamById(L, L.userTeam);
      sub = ev.includes("champion") ? "CARZZY CUP CHAMPIONS!" : ev.includes("eliminated") ? "Your playoff run is over." : ev.includes("wonSeries") ? "You win the series!"
        : c.playoff && s ? `Series: ${s.wa === s.wb ? `tied ${s.wa}-${s.wb}` : `${S.teamAbbr(L, s.wa > s.wb ? s.a : s.b)} lead ${Math.max(s.wa, s.wb)}-${Math.min(s.wa, s.wb)}`}`
        : pre ? `Preseason · ${L.phase === "preseason" ? S.weekLabel(L).replace("Preseason game", "next is game") : "the regular season is next"}` : `${T.city} ${T.name} · ${S.recordText(T.rec)}`;
      if (ev.includes("champion")) this.renderer.confetti(T);
    } else sub = c.mode === "online" ? `Online game vs ${this.online?.oppName || "Guest"}` : "Quick Game";
    this.hud.hide();
    this.mode = "post"; this.paused = false; this.replay = null;
    this.renderer.mode = "orbit";
    if (rewards.levelUps.length) this.audio.ui("level");
    this.screens.show("post", { M, side: u, won, rewards, mode: c.mode, sub, goals, points });
    if (this.online) { this.online = null; if (this.room?.isHost) this.room.setStatus("room"); }
  }
  quitGame() {
    if (this.online) { this.room?.send({ t: "bye" }); this.leaveOnline(); }
    this.saveLive();
    this.paused = false;
    const c = this.gameCfg;
    this.startAttract();
    this.screens.show(c?.mode === "season" && this.league ? "hub" : c?.mode === "tutorial" ? "tutorial" : "main");
  }

  // ---------------------------------------------------------------- pausing
  pause() {
    if (this.mode !== "game" || this.paused) return;
    this.endOpening(); this.skipReplay();
    this.paused = true;
    if (!this.online) this.booth.hush();
    this.audio.ui("back");
    this.pauseMenu();
  }
  resume() { this.paused = false; this.hud.closeOverlay(); this.input.clear(); this.presses.clear(); }
  pauseMenu() {
    const M = this.match, c = this.gameCfg, season = c.mode === "season";
    this.hud.showModal("Paused", h("div", { class: "center muted" }, `${M.teams[1].abbr} ${M.score[1]} – ${M.teams[0].abbr} ${M.score[0]} · ${M.periodName}${M.so ? "" : " " + fmtClock(M.clock)}`,
      this.online ? h("div", { class: "small", style: { marginTop: "6px" } }, "Online game: the clock keeps running while this menu is open.") : null), [
      { label: "Resume", fn: () => this.resume() },
      { label: "Game stats", fn: () => this.subMenu("Game stats", this.screens.boxScore(M), 820) },
      { label: "Controls", fn: () => this.subMenu("Controls", this.screens.helpContent(), 980) },
      { label: "Settings", fn: () => this.subMenu("Settings", this.screens.settingsPanel(), 880) },
      this.online ? { label: "Leave game", sub: "Ends the game for both of you", fn: () => this.quitGame() }
        : { label: season ? "Save and quit" : c.mode === "tutorial" ? "Quit lesson" : "Quit to menu", sub: season ? "Continue this game another time" : "", fn: () => this.quitGame() },
    ], { onEsc: () => this.resume() });
  }
  subMenu(title, body, wide) { this.hud.showModal(title, body, [{ label: "Back", fn: () => this.pauseMenu() }], { wide, onEsc: () => this.pauseMenu() }); }
  showHelp() { if (!this.paused) { this.pause(); } this.subMenu("Controls", this.screens.helpContent(), 980); }
  cycleCamera() {
    const st = this.settings, i = CAMERAS.findIndex((c) => c.id === st.camera), c = CAMERAS[(i + 1) % CAMERAS.length];
    st.camera = c.id; saveProfile(this.profile);
    toast(`Camera: ${c.name}`);
  }

  // ---------------------------------------------------------------- replays
  record() {
    if (++this.tapeN % 2 && !this.online?.guest) return;
    const M = this.match, goal = M.phase === "goal" || M.so?.done === true;
    if (goal && this.tape.length > 24 && this.tape[this.tape.length - 24].goal) return;     // the celebration isn't part of the replay
    this.tape.push({ goal, bodies: M.bodies.map((b) => ({ ...b, act: b.act && { ...b.act } })), puck: { ...M.puck }, phase: M.phase, pt: M.pt });
    if (this.tape.length > REPLAY_KEEP) this.tape.shift();
  }
  startReplay(auto) {
    let to = this.tape.length - 1;
    if ((this.online && !auto) || to < 20) { if (!auto) toast(this.online ? "In online games, goals are replayed by themselves." : "No replay available right now."); return; }
    const at = this.tape.findIndex((f) => f.goal), goal = at > 0, end = Math.sign(this.tape[goal ? at : to].puck.z || 1);
    if (goal) to = Math.min(to, at + 14);
    // the play at full speed, then a close-up of the stick bending and hitting the puck, then the shot again in slow motion
    const shots = findShots(this.tape), scorer = goal ? this.tape[at - 1].puck.shot?.i ?? this.tape[at].puck.shot?.i : -1;
    const hit = shots.filter((s) => s.i <= (goal ? at : to) && (goal ? s.n === scorer && at - s.i < 60 : to - s.i < 4 * REPLAY_FPS)).pop();
    const clips = [{ f: Math.max(0, to - (goal ? 3.2 : 5) * REPLAY_FPS), to, speed: 1, from: "wide", end }];
    if (hit) clips.push({ f: Math.max(0, hit.f - 0.44 * REPLAY_FPS), to: Math.min(to, hit.f + 0.13 * REPLAY_FPS), closeUp: hit.f, speed: 0.3, from: "stick", end, by: hit.n, cam: closeUpFrom(hit, this.tape), slow: true });
    if (goal) {
      let shot = at - 1;
      while (shot > 0 && at - shot < 45 && this.tape[shot].puck.shot) shot--;
      const f = Math.max(0, shot - (hit ? 4 : 10)), by = this.tape[at - 1].puck.shot?.i ?? -1, froms = SLOWMO_FROM.filter((x) => x !== this.lastFrom && (x !== "shooter" || by >= 0));
      const from = this.lastFrom = froms[Math.floor(Math.random() * froms.length)];
      clips.push({ f, to: Math.min(to, at + 9), speed: Math.min(0.35, Math.max(0.16, (at + 9 - f) / REPLAY_FPS / (hit ? 4 : 5))), from, end, by, slow: true });
    } else clips.push({ f: Math.max(0, to - 1.6 * REPLAY_FPS), to, speed: 0.35, from: "ice", end, slow: true });
    this.replay = { clips, auto, shots };
    if (auto) this.booth.replay();
    this.renderer.mode = "replay";
    this.replayM = Object.create(this.match);
    this.presses.clear();
    this.nextClip();
  }
  nextClip() {
    const R = this.replay, c = R.clips.shift();
    if (!c) return false;
    Object.assign(R, c, { slow: !!c.slow, cut: true, closeUp: c.closeUp });
    this.renderer.shot = { from: c.from, end: c.end, by: c.by ?? -1, cam: c.cam, n: this.clipN = (this.clipN || 0) + 1 };
    return true;
  }
  // A goal's replay. Online the game waits until both players have seen it (online-replay.js).
  replayGoal() {
    this.goalReplay = false;
    if (this.online) this.online.share.begin(this.room, performance.now());
    if (!this.online || (this.settings.replays && !document.hidden)) this.startReplay(true);
  }
  // Online, every frame: replays in step with the other player. True while the host's game has to stand still.
  shareReplay(now) {
    const o = this.online, S = o.share;
    if (o.guest) {
      if (S.due(o.mirror, now) && this.settings.replays && !document.hidden) this.startReplay(true);
      if (!this.replay) S.done(this.room);
      return false;
    }
    if (!S.on) return false;
    if (S.wait(this.room, now, !!this.replay)) return true;
    // what was pressed meanwhile isn't for the game
    if (this.replay) this.skipReplay();
    o.lagQ = []; o.lagLast = null; o.remotePresses.clear(); this.presses.clear(); this.acc = 0;
    return false;
  }
  // The celebration can be cut short: straight to the replay, or the next face-off.
  get canSkipCelly() { const M = this.match; return this.mode === "game" && !this.paused && !this.replay && !this.online && !this.tutorial && M.phase === "goal" && M.pt > 1.5 && M.pt < M.goalTime - 0.3; }
  skipCelly() {
    if (!this.canSkipCelly) return false;
    const M = this.match;
    M.pt = M.goalTime - 0.05;
    if (this.goalReplay) { this.goalReplay = false; this.startReplay(true); }
    return true;
  }
  skipReplay() {
    if (this.opening) { if (this.opening.canSkip) { this.endOpening(); this.openCut = true; } return true; }
    if (!this.replay) return false;
    this.replay = null; this.renderer.mode = null;
    return true;
  }
  stepReplay(dt) {
    const R = this.replay;
    if (R.closeUp !== undefined) R.speed = closeUpSpeed((R.f - R.closeUp) / REPLAY_FPS);
    if (!R.cut) R.f += dt * REPLAY_FPS * R.speed;
    if (R.f >= R.to && !this.nextClip()) { this.skipReplay(); return this.match; }
    const i = Math.floor(R.f), k = R.f - i, a = this.tape[i], b = this.tape[i + 1] || a, V = this.replayM, mix = (x, y) => x + (y - x) * k;
    const jump = Math.hypot(b.puck.x - a.puck.x, b.puck.z - a.puck.z) > 4;
    const own = (key, value) => Object.defineProperty(V, key, { value, configurable: true, writable: true });
    own("phase", a.phase); own("pt", a.pt);
    own("bodies", a.bodies.map((p, n) => { const q = b.bodies[n]; return q.p !== p.p || jump ? { ...p } : { ...p, x: mix(p.x, q.x), z: mix(p.z, q.z), wind: p.wind >= 0 && q.wind >= 0 ? mix(p.wind, q.wind) : p.wind, swing: mix(p.swing || 0, q.swing || 0), dekeT: mix(p.dekeT, q.dekeT), act: p.act && q.act?.k === p.act.k && q.act.t > p.act.t ? { ...p.act, t: mix(p.act.t, q.act.t) } : p.act, face: p.face + Math.atan2(Math.sin(q.face - p.face), Math.cos(q.face - p.face)) * k }; }));
    own("puck", jump ? { ...a.puck } : { ...a.puck, x: mix(a.puck.x, b.puck.x), y: mix(a.puck.y, b.puck.y), z: mix(a.puck.z, b.puck.z) });
    showShots(V, R.shots, R.f, a);
    return V;
  }

  // ---------------------------------------------------------------- what happened: sound, banners, camera
  handleEvents(ev) {
    const M = this.match, A = this.audio, game = this.mode === "game", u = this.side, T = M.teams, home = (e) => e.side === 0, crowd = !this.tutorial,   // the fans are the home team's, whichever team you are
      mine = (e) => e.side === u;
    if (this.tutorial) this.tutorial.onEvents(ev);
    if (game) this.booth.onEvents(ev);
    for (const e of ev) {
      this.renderer.event(e, M);
      if (!game) continue;
      if (this.drawn && ["catch", "pickup", "intercept", "steal", "whistle", "goal"].includes(e.t)) {
        this.drawn = false;
        if (e.t !== "whistle" && e.t !== "goal" && !this.tutorial) this.hud.banner(mine(e) ? "FACE-OFF WON" : "FACE-OFF LOST", "", mine(e) ? "good" : "", 1.1);
      }
      const B = (...a) => { if (!this.tutorial) this.hud.banner(...a); };
      switch (e.t) {
        case "shot": A.shot(e.v, e.power > 0.45 || e.oneTimer); if (crowd) A.crowd(home(e) ? (e.v > 30 ? 0.62 : 0.5) : 0.4); break;
        case "pass": A.pass(e.v); break;
        case "catch": A.receive(); break;
        case "pickup": A.tap(); break;
        case "steal": case "intercept": A.receive(); if (mine(e) && M.ctrl[u] === e.i) A.crowd(0.35); break;
        case "hit": A.hit(e.big ? 1 : 0.6); A.boards(e.big ? 16 : 8); if (e.big) { A.ooh(); A.glass(); this.slow = 0.25; if (mine(e)) B("BIG HIT!", shortName(this.playerOf(e.id)), "good", 1.4); } break;
        case "bump": A.thud?.(); break;
        case "block": A.thud?.(); if (mine(e)) B("SHOT BLOCKED", "", "", 1); break;
        case "deke": A.skate(1); break;
        case "save": A.save(e.v); if (home(e) && crowd && !e.great && e.v > 26) A.cheer(0.45); if (e.great) { A.ooh(); B(e.glove ? "GLOVE SAVE!" : "WHAT A SAVE!", shortName(this.playerOf(e.id)), mine(e) ? "good" : "", 1.4); } break;
        case "post": A.post(e.v); setTimeout(() => A.ooh(), 220); B("OFF THE POST!", "", "", 1.3); break;
        case "boards": A.boards(e.v); break;
        case "goal": this.onGoal(e); break;
        case "whistle":
          A.whistle();
          if (e.why === "offside") B("OFFSIDE", `${T[e.side].abbr} crossed the blue line ahead of the puck`); else if (e.why === "icing") B("ICING", `Face-off in ${T[e.side].abbr}'s end`); else if (e.why === "out" && !e.pen) B("PUCK OUT OF PLAY", "Face-off near where it was shot"); else if (e.why === "freeze") B("COVERED", "", "", 1.2);
          if (e.why !== "penalty" && Math.random() < 0.55) A.playOrgan();
          break;
        case "delayed": if (!mine(e)) B("DELAYED PENALTY", "Keep the puck: play goes on until they touch it"); break;
        case "penalty": B(`${T[e.side].abbr} PENALTY`, `${shortName(this.playerOf(e.id))} · 2 minutes for ${FOULS[e.kind].toLowerCase()}${e.kind === "delay" ? " (puck over the glass)" : ""}`, mine(e) ? "bad" : "good", 2.8); if (home(e)) A.boo(); else A.cheer(0.5); break;
        case "faceoff": A.stopHorn(); break;
        case "drop": A.tap(); break;
        case "foWin": this.drawn = !!e.drawn?.[u]; break;      // said once somebody has the puck, below
        case "boxOpen": B(...penaltyOver(e, mine(e)), "", 1.6); break;
        case "period": A.buzzer(); break;
        case "periodStart": B(M.isOT ? "OVERTIME" : `${M.periodName.toUpperCase()} PERIOD`, M.isOT ? "Next goal wins" : ""); break;
        case "shootout": B("SHOOTOUT", "Best of 3, then sudden death", "", 2.6); break;
        case "attempt": B(shortName(this.playerOf(e.id)), `${T[e.side].abbr} shoots`, "", 1.8); break;
        case "soResult": if (e.good) { this.goalReplay = this.online ? !!this.online.host : this.settings.replays; B("GOAL!", "", mine(e) ? "good" : "bad", 1.4); if (home(e)) { A.goalHorn(); A.cheer(1); } else A.groan(); } else { A.ooh(); B("NO GOAL", "", mine(e) ? "bad" : "good", 1.4); } break;
        case "pull": if (mine(e)) B(e.out ? "GOALIE PULLED" : "GOALIE GOING BACK IN", e.out ? "An extra skater comes on when he gets to the bench" : "The net is empty until he gets there", "", 1.6); break;
        case "tend": if (mine(e)) B(e.on ? "YOU'RE IN NET" : "BACK ON THE SKATERS", "", "", 1.4); break;
        case "change": if (mine(e)) A.skate(0.6); break;
        case "final": {
          A.buzzer();
          const won = e.winner === u;
          B(won ? "YOU WIN!" : "FINAL", `${T[1].abbr} ${M.score[1]} – ${T[0].abbr} ${M.score[0]}${e.so ? " · Shootout" : e.ot ? " · Overtime" : ""}`, won ? "good" : "bad", 5);
          if (won) this.renderer.confetti(T[u]);
          if (e.winner === 0) A.cheer(1); else if (crowd) A.groan();
          break;
        }
        default: break;
      }
    }
  }
  playerOf(id) { for (const T of this.match.teams) { const p = T.roster.find((x) => x.id === id); if (p) return p; } return { first: "", last: "" }; }
  onGoal(e) {
    const M = this.match, A = this.audio, mine = e.side === this.side, T = M.teams[e.side], s = this.playerOf(e.id);
    if (e.side === 0) { A.goalHorn(); A.cheer(1); } else if (!this.tutorial) A.groan();   // the horn and the crowd are the home team's
    if (mine) this.renderer.confetti(T);
    const as = (e.as || []).map((id) => shortName(this.playerOf(id))), kind = e.en ? "Empty net" : e.sh ? "Shorthanded" : e.pp ? "Power play" : e.oneTimer ? "One-timer" : "";
    this.hud.banner(`${T.abbr} GOAL!`, `${shortName(s)}${e.n ? ` (${e.n})` : ""}${as.length ? " from " + as.join(" and ") : ", unassisted"}${kind ? " · " + kind : ""}${e.mph ? ` · ${Math.round(e.mph)} mph` : ""}`, mine ? "td" : "bad", 2.2);
    this.goalReplay = this.online ? !!this.online.host : this.settings.replays && !this.tutorial;
  }

  // ---------------------------------------------------------------- keys
  onKey(code) {
    if (document.querySelector(".modal-bg[style*='fixed']")) return; // a dialog on top handles its own keys
    if (this.hud.modal) { this.hud.modalKey(code); return; }
    if (this.mode !== "game") { this.screens.onKey(code); return; }
    if (this.skipReplay()) { this.input.clear(); return; }
    if (!this.paused && this.cellyPicker.key(code)) return;
    if (["Space", "Enter"].includes(code) && this.skipCelly()) { this.input.clear(); return; }
    if (code === "Escape" || code === "KeyP") this.pause();
    else if (code === "KeyH") this.showHelp();
    else if (code === "KeyV") this.cycleCamera();
    else if (code === "KeyM") { this.settings.minimap = !this.settings.minimap; saveProfile(this.profile); }
    else if (code === "KeyY") { if (this.match.phase === "live") toast("Wait for the whistle to watch a replay."); else this.startReplay(false); }
  }

  // ---------------------------------------------------------------- online
  async goOnline(how, code) {
    try {
      const room = how === "find" ? await quickMatch() : how === "create" ? await createPrivate() : await joinCode(code);
      if (!room) return "none";
      this.leaveOnline();
      this.room = room;
      room.onMessage((m) => this.onNet(m));
      room.on((e) => this.onRoom(e));
      this.screens.show("onlineLobby");
      return "ok";
    } catch (err) { console.error("Online matchmaking failed.", err); return "error"; }
  }
  onRoom(e) {
    const room = this.room, o = this.online;
    if (!room) return;
    if (this.mode === "game" && o) {
      // a player missing from the room has usually just lost the connection for a moment: see watchConnection
      if (e.type === "gone") this.opponentLeft(`${o.oppName} left the game.`);
      else if (e.type === "room" && room.data) {
        if (!room.opponentUid) o.missingSince ||= performance.now(); else if (o.missingSince) { o.missingSince = 0; o.warned = false; toast(`${o.oppName} is back.`, "good"); }
      }
      return;
    }
    if (e.type === "gone" || (e.type === "room" && room.data && !room.opponentUid)) {
      if (e.type === "gone" || !room.isHost) {
        this.room = null; room.leave();
        if (this.screens.cur === "onlineLobby") { this.screens.show("online"); toast("The other player left.", "info"); }
        return;
      }
      // the status can arrive just before the list of players, so look again before opening the room to someone else
      if (room.data.status === "room") { clearTimeout(this.reopenTimer); this.reopenTimer = setTimeout(() => { if (this.room === room && this.mode !== "game" && !room.opponentUid && room.data.status === "room") room.reopen(); }, 1500); }
    }
    if (this.screens.cur === "onlineLobby") this.screens.renderLobby?.();
    if (room.isHost && room.opponentUid && room.myReady && room.opponentReady && room.myPick && room.opponentPick && room.data.status === "room" && !this.starting
      && !teamsClash(lookOfPick(room.myPick), lookOfPick(room.opponentPick))) this.hostStart();
  }
  hostStart() {
    const room = this.room, home = teamFromPick(room.myPick, "CUS", room.myLooks), away = teamFromPick(room.opponentPick, "CU2", room.opponentLooks);
    if (!home || !away) return;
    this.starting = true;
    const c = { home, away, seed: Math.floor(Math.random() * 1e9), periodMin: room.qtrMin };
    room.setStatus("play"); room.clearReady();
    room.send({ t: "start", ...c });
    this.starting = false;
    this.startOnline(c, true);
  }
  startOnline(c, host) {
    const side = host ? 0 : 1;
    this.startMatch({ mode: "online", home: c.home, away: c.away, side, seed: c.seed, periodMin: Number(c.periodMin) || 3, difficulty: 1, rules: { penalties: true, offside: true, icing: true }, text: "Online game", online: { host, guest: !host, opp: 1 - side, oppName: this.room.opponentName || "Your opponent" } });
  }
  onNet(m) {
    const o = this.online;
    if (m.t === "start") { if (!this.room?.isHost && this.mode !== "game") this.startOnline({ ...m, home: cleanOnlineTeam(m.home, "HOM"), away: cleanOnlineTeam(m.away, "AWY") }, false); }
    else if (m.t === "bye") { if (o && this.mode === "game" && this.match.phase !== "final") this.opponentLeft(`${o.oppName} left the game.`); }
    else if (o && ["rp", "rpd", "rpe"].includes(m.t)) { if (o.share.heard(m, o.host, o.mirror, performance.now()) === "end" && this.replay) this.skipReplay(); }
    else if (o?.guest) {
      if (m.t === "s") {
        let full = m;
        if (m.dlt) { // a delta on the reliable path: build the whole packet from the one it changes
          if (!o.relBase || o.relBase.T !== m.bT) { if (m.ev?.length) o.mirror.lateEv.push(...m.ev); return; }
          full = mergeState(o.relBase, m);
        }
        if (!m.f) o.relBase = { ...full, ev: [] };
        o.mirror.push(full, performance.now());
      } else if (m.t === "st") o.mirror.applyStats(m);
      else if (m.t === "pg") this.room?.send({ t: "po", c: m.c, d: o.mirror.delay });
    } else if (o?.host) {
      if (m.t === "in") {
        const inp = unpackInput(m), n = typeof m.n === "number" ? m.n : 0;
        // presses always count; steering only from a newer message (fast ones can arrive out of order)
        for (const a of inp.pressed) o.remotePresses.add(a);
        if (n >= o.remoteN) { o.remote = inp; o.remoteN = n; o.remoteAt = performance.now(); this.match.autoChange[1] = !!m.ac; this.match.celebrations[1] = typeof m.ce === "string" ? m.ce : null; }
      } else if (m.t === "po" && typeof m.c === "number") {
        const rtt = Math.min(1500, Math.max(0, performance.now() - m.c));
        o.rtt = o.rtt == null ? rtt : o.rtt * 0.8 + rtt * 0.2;
        if (typeof m.d === "number") o.guestDelay = Math.min(0.4, Math.max(0, m.d));
      }
    }
  }
  // Host: the guest's controls for one step. Presses are used once.
  remoteInput(first) {
    const o = this.online;
    if (!o.remote || performance.now() - o.remoteAt > 3000) return NONE;
    if (!first) return { ...o.remote, pressed: new Set() };
    const pressed = new Set(o.remotePresses); o.remotePresses.clear();
    return { ...o.remote, pressed };
  }
  // Lag balancing: the guest sees the host's players late, so the host's own controls are held back by as much.
  balanced(inp, now) {
    const o = this.online, lag = o.rtt == null || !this.room ? 0 : Math.min(0.3, o.rtt / 2000 + (o.guestDelay ?? DELAY[this.room.linkKind])) * 1000, pressed = new Set();
    o.lagQ.push({ at: now, inp });
    let out = null;
    while (o.lagQ.length && o.lagQ[0].at <= now - lag) { out = o.lagQ.shift().inp; for (const a of out.pressed) pressed.add(a); }
    if (out) o.lagLast = out;
    return { ...(o.lagLast || NONE), pressed };
  }
  hostSend(ev, now) {
    const o = this.online, M = this.match, room = this.room;
    if (!room) return;
    o.ev.push(...ev);
    const busy = ["live", "shootout", "goal", "final"].includes(M.phase), every = (busy ? SEND_LIVE : SEND_IDLE)[room.linkKind];
    if (now - o.sendAt < every && !(o.ev.length && now - o.sendAt > SEND_LIVE.relay)) return;
    o.sendAt = now;
    if (now - o.pingAt > 2000) { o.pingAt = now; room.send({ t: "pg", c: now }); }
    // stats first, so the final score arrives with its box score
    if (now - o.statsAt > 4000 || M.phase === "final") { o.statsAt = now; const st = packStats(M), k = JSON.stringify(st); if (k !== o.statsKey) { o.statsKey = k; room.send(JSON.parse(k)); } }
    const st = packState(M, o.opp, o.ev, o.remoteN);
    // events must arrive: those packets go the reliable way, the rest the fast way
    if (room.hasFast && !o.ev.length && M.phase !== "final") room.sendFast(st);
    else {
      const full = !o.relBase || now - o.keyAt > KEYFRAME_EVERY;
      if (full) o.keyAt = now;
      const copy = JSON.parse(JSON.stringify(st)); // the engine goes on changing what st points at
      room.send(full ? copy : diffState(o.relBase, copy));
      o.relBase = { ...copy, ev: [] };
    }
    o.ev = [];
  }
  // Guest: shows the host's game and sends this player's controls.
  guestTick(now, dt, inp) {
    const o = this.online, room = this.room, ev = o.mirror.step(now), fast = room?.hasFast;
    for (const a of inp.pressed) o.presses.add(a);
    let sent = false;
    if (room && now - o.sentAt >= (fast ? 0 : SEND_LIVE[room.linkKind])) {
      const m = packInput(inp, o.presses, this.settings.autoChange, this.settings.celebration), key = JSON.stringify(m), must = o.presses.size;
      if (must || fast || key !== o.sentKey || now - o.sentAt > 1000) {
        m.n = ++o.n; sent = true;
        if (must) room.send(m); else room.sendFast(m);
        o.sentKey = key; o.sentAt = now; o.presses.clear();
      }
    }
    o.predictor.record(sent ? o.n : o.n + 1, inp, dt);
    o.predictor.apply(this.match, o.mirror, dt);
    if (ev.some((e) => e.t === "faceoff" || e.t === "attempt")) this.tape = [];
    if ((o.tapeT += dt * REPLAY_FPS) >= 1) { o.tapeT %= 1; if (!o.share.on && ["live", "goal", "shootout", "whistle"].includes(this.match.phase)) this.record(); }
    this.handleEvents(ev);
  }
  opponentLeft(text) {
    if (!this.online || this.mode !== "game") return;
    this.leaveOnline();
    this.paused = true;
    this.hud.showModal("GAME OVER", text, [{ label: "Main menu", fn: () => this.quitGame() }], { onEsc: () => this.quitGame() });
  }
  backToLobby() { this.startAttract(); this.screens.show(this.room ? "onlineLobby" : "online"); }
  watchConnection(now) {
    const o = this.online, quiet = now - this.room.lastHeard, gone = o.missingSince ? now - o.missingSince : 0;
    if (quiet > 30000 || gone > 30000) this.opponentLeft(`Lost the connection to ${o.oppName}.`);
    else if ((quiet > 4000 || gone > 2000) && !o.warned) { o.warned = true; toast(`Waiting for ${o.oppName} to reconnect...`, "info", 4000); }
    else if (quiet < 1500 && !o.missingSince) o.warned = false;
  }
  // The host's tab is in the background: the loop stops there, so a timer keeps the game going for the guest.
  hostBackground() {
    if (!this.online?.host || this.mode !== "game" || !document.hidden) return;
    const now = performance.now(), M = this.match;
    if (this.online.share.on) { if (this.replay) this.skipReplay(); this.last = now; this.shareReplay(now); if (this.room) this.watchConnection(now); return; }
    this.acc += Math.min((now - this.last) / 1000, 1.5); this.last = now;
    for (let i = 0; this.acc >= STEP && i < 90; i++, this.acc -= STEP) M.step(STEP, [NONE, this.remoteInput(i === 0)]);
    this.acc = Math.min(this.acc, STEP);
    this.flow(now);
    this.hostSend(M.drain(), now);
    if (this.room) this.watchConnection(now);
  }
  leaveOnline() { const room = this.room; this.room = null; this.online = null; this.starting = false; room?.leave(); }

  // ---------------------------------------------------------------- the loop
  tick(now) {
    requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)), rawMs = now - this.last, M = this.match, game = this.mode === "game";
    this.last = now;
    this.renderer.pace(rawMs);
    if (this.fps) this.showSpeed(rawMs);
    this.touch.update();
    const busy = !game || this.paused || this.hud.modal, raw = this.input.poll(this.renderer.basis(), busy, (x, y) => this.steerTo(x, y)), inp = busy || this.replay || this.opening ? NONE : raw;
    if (raw.pressed.size && this.input.usingPad && (this.replay || this.opening ? this.skipReplay() : (raw.pressed.has("shoot") || raw.pressed.has("pass")) && this.skipCelly())) { raw.pressed.clear(); this.presses.clear(); }
    let view = M, still = false;
    const hold = game && this.online && this.shareReplay(now);
    if (!game) this.idle(dt);
    else if (this.opening) view = this.stepOpening(dt);
    else if (this.replay) { if (this.paused && !this.online) still = true; else view = this.stepReplay(dt); }
    else if (this.online?.guest) { this.guestTick(now, dt, inp); this.flow(now); }
    else if (hold) still = true;
    else if (!this.paused || this.online) this.play(dt, inp, now);
    else still = true;
    if (this.online && this.room && game) this.watchConnection(now);
    const back = view === M ? this.between(M) : null;
    this.draw(dt, view, inp, still);
    back?.();
    const P = this.match?.puck, playing = this.mode === "game" && !this.tutorial && !this.replay && ["live", "shootout"].includes(this.match?.phase), near = playing ? P.z * this.match.att(0) : 0;
    this.audio.buzz = near > RINK.BLUE && (P.owner >= 0 ? P.owner < 6 : P.side === 0) ? 0.45 + 0.55 * Math.min(1, (near - RINK.BLUE) / (RINK.GOAL - RINK.BLUE)) : 0;
    this.booth.update(dt, { inGame: this.mode === "game", watching: this.mode === "game" && !this.replay && !this.opening && (!this.paused || !!this.online), top: !!this.hud.modal || !!this.opening });
    if (this.mode === "game" && !this.replay && !this.opening && !this.tutorial) this.audio.countdown(this.match, this.match.rate);
    this.audio.update(dt);
  }

  // carzzyapps.com/games/sports/hockey/?fps shows how fast it's drawing, for finding out why it's slow somewhere.
  showSpeed(ms) {
    const F = this.fps;
    F.n++; F.sum += ms; F.worst = Math.max(F.worst, ms);
    if (F.sum < 1000) return;
    const R = this.renderer, c = R.gl.domElement;
    F.el.textContent = `${Math.round(F.n * 1000 / F.sum)} frames a second, slowest ${Math.round(F.worst)} ms, level ${R.ease}, ${c.width} x ${c.height}, ${R.gpu}`;
    F.n = F.sum = F.worst = 0;
  }

  // Mouse steering: skate to the pointer, faster the farther away it is. Pointing at the net picks where a shot goes.
  steerTo(px, py) {
    const M = this.match, c = M?.bodies[M.ctrl[this.side]];
    if (!c) return null;
    const g = this.renderer.groundPoint(px, py), dx = g.x - c.x, dz = g.z - c.z, d = Math.hypot(dx, dz) || 1, net = M.isG(c), k = net ? (d < 0.12 ? 0 : Math.min(1, d / 0.9)) : d < 0.7 ? 0 : Math.min(1, 0.3 + (d - 0.7) / 2.5); // he glides while he winds up
    const n = net ? null : M.puck.owner === c.i || M.puck.pass?.to === c.i ? this.renderer.netPoint(px, py, M.att(this.side) * RINK.GOAL) : null;
    const aim = n && Math.abs(n.x) < 2.6 && n.y > -0.9 && n.y < 3 ? [Math.max(-0.92, Math.min(0.92, n.x / RINK.NET_W)), Math.max(0.05, Math.min(0.88, n.y / RINK.NET_H))] : null;
    return { mx: dx / d * k, mz: dz / d * k, sprint: false, aim };
  }

  // The game moves 60 times a second, but screens don't draw at exactly that pace. So everything is drawn
  // part way between the last two steps, or skating would stutter. keep: where things are before a step.
  // between: puts them part way; what it returns puts them back.
  keep(M) {
    const at = (o) => ({ x: o.x, y: o.y, z: o.z, face: o.face, p: o.p });
    this.kept = { M, bodies: M.bodies.map(at), puck: at(M.puck) };
  }
  between(M) {
    const K = this.kept, k = Math.min(1, this.acc / STEP), undo = [];
    if (K?.M !== M) return null;
    const move = (o, a, far) => {
      if (!a || a.p !== o.p || Math.hypot(o.x - a.x, o.z - a.z) > far) return;   // changed places: nothing in between
      const { x, y, z, face } = o;
      undo.push(() => { o.x = x; o.z = z; if (y !== undefined) o.y = y; if (face !== undefined) o.face = face; });
      o.x = a.x + (x - a.x) * k; o.z = a.z + (z - a.z) * k;
      if (y !== undefined) o.y = a.y + (y - a.y) * k;
      if (face !== undefined) o.face = a.face + Math.atan2(Math.sin(face - a.face), Math.cos(face - a.face)) * k;
    };
    M.bodies.forEach((b, i) => move(b, K.bodies[i], 0.6)); move(M.puck, K.puck, 1.5);
    return () => { for (const f of undo) f(); };
  }

  play(dt, inp, now) {
    const M = this.match, bench = M.cfg.pro && M.proOff && ["live", "whistle"].includes(M.phase);
    this.fast = bench;
    this.slow = Math.max(0, this.slow - dt);
    for (const a of inp.pressed) this.presses.add(a); // kept for the next step: fast screens draw frames without one
    this.acc += dt * (bench ? FAST : this.slow > 0 && !this.online ? (this.tutorial ? 0.25 : 0.4) : 1);
    let n = 0;
    for (; this.acc >= STEP && n < 8 * (bench ? FAST : 1); n++, this.acc -= STEP) {
      let me = { ...inp, pressed: n ? new Set() : new Set(this.presses) };
      if (!n) this.presses.clear();
      if (this.online) me = this.balanced(me, now);
      const both = [NONE, NONE];
      both[this.side] = me;
      if (this.online) both[1 - this.side] = this.remoteInput(n === 0);
      this.keep(M);
      M.step(STEP, both);
      if (["live", "goal", "shootout", "whistle"].includes(M.phase)) this.record();
    }
    if (this.acc > STEP) this.acc = 0;
    const ev = M.drain();
    if (ev.some((e) => e.t === "faceoff" || e.t === "attempt")) this.tape = [];
    if (this.online) this.hostSend(ev, now);
    this.handleEvents(ev);
    this.tutorial?.update(dt, inp);
    this.saveLive(false);
    this.flow(now);
  }

  // Goal replays, intermissions and the end of the game.
  flow(now) {
    const M = this.match;
    if (this.mode !== "game") return;
    if (M.phase === "goal") {
      if (M.pt > 0.7 && !this.replay) this.renderer.mode = M.pt > CELLY && M.bodies[M.scorerBody]?.act?.k === "bump" ? "bumps" : "celebrate";
      if (this.goalReplay && M.pt > M.goalTime - 0.1) this.replayGoal();
    } else if (M.so?.done === true && M.phase === "shootout") {
      if (!this.replay) this.renderer.mode = "celebrate";
      if (this.goalReplay && M.so.wait < 0.1) this.replayGoal();
    } else if (["celebrate", "bumps"].includes(this.renderer.mode)) this.renderer.mode = null;
    if (M.phase === "intermission") {
      if (!this.betweenAt) {
        this.betweenAt = now;
        if (this.online) this.hud.banner("INTERMISSION", "The next period starts soon", "", 5);
        else {
          this.saveLive();
          const go = () => { this.hud.closeOverlay(); this.input.clear(); M.nextPeriod(); };
          this.hud.showModal(`END OF ${M.periodName.toUpperCase()}${M.isOT ? "" : " PERIOD"}`, this.screens.boxScore(M), [{ label: M.period >= 3 ? "Start overtime" : `Start ${["2nd", "3rd"][M.period - 1]} period`, fn: go }], { wide: 820, cls: "between" });
        }
      } else if (this.online?.host && now - this.betweenAt > 5000) M.nextPeriod();
      else if (!this.online && !this.hud.modal && !this.paused) this.betweenAt = 0; // back from the pause menu
    } else this.betweenAt = 0;
    if (M.phase === "final") { this.endAt ||= now + 3800; if (now > this.endAt && !this.paused) this.finishGame(); }
  }

  // Behind the menus.
  idle(dt) {
    const M = this.match;
    this.acc += dt;
    for (let i = 0; this.acc >= STEP && i < 6; i++, this.acc -= STEP) { this.keep(M); M.step(STEP, [NONE, NONE]); }
    if (this.acc > STEP) this.acc = 0;
    this.handleEvents(M.drain());
    if (this.mode === "menu") { if (M.phase === "intermission") M.nextPeriod(); if (M.phase === "final") { this.endAt ||= performance.now() + 5000; if (performance.now() > this.endAt) { this.endAt = 0; this.startAttract(); } } }
  }

  draw(dt, view, inp, still) {
    const M = this.match, u = this.side, game = this.mode === "game", c = game && M.ctrl[u] >= 0 ? M.bodies[M.ctrl[u]] : null, live = game && ["live", "shootout"].includes(M.phase) && !this.replay && !this.opening;
    let passTo = -1, aim = null;
    if (live && c && M.puck.owner === c.i) {
      if (M.phase === "live") passTo = M.passTarget(c, inp.mx, inp.mz)?.b.i ?? -1;
      if (c.wind >= 0) {
        const A = M.att(u), [ax, ay] = M.userAim(c, inp, A);
        const a = this.aimAt ||= { x: ax * 0.86, y: ay * 1.2 }, k = Math.min(1, dt * 14);
        a.x += (ax * 0.86 - a.x) * k; a.y += (ay * 1.21 - a.y) * k;
        aim = { x: a.x, y: Math.max(0.12, a.y), z: A * RINK.GOAL, power: c.wind };
      }
    }
    if (!aim) this.aimAt = null;
    this.renderer.dock = !!this.hud.modal;
    const R = this.replay, cut = !!R?.cut || !!this.openCut;
    if (R) R.cut = false;
    this.openCut = false;
    this.renderer.frame(still ? 0 : dt, view, { speed: R ? R.speed : 1, cut: cut || (this.wasReplay && !R),  side: u < 0 ? 0 : u, ctrl: game ? M.ctrl[u] : -1, passTo, aim, still, mark: this.tutorial?.mark });
    this.wasReplay = !!R;
    document.documentElement.classList.toggle("gp-mouse", game && this.input.device === "mouse");
    const scorer = game && !this.tutorial ? M.celebrating(u) : null;
    this.cellyPicker.update({ can: !!scorer, hidden: !!(this.paused || this.replay || this.opening || this.hud.modal), now: scorer?.act.v ?? -1, pad: this.input.usingPad });
    if (!game) return;
    const st = this.settings, skip = this.input.touchMode ? "tap to skip" : "any key to skip";
    const tag = R ? ["replay", R.slow ? "SLOW MOTION" : "REPLAY", skip] : this.online?.share.on && !this.online.share.next ? ["replay", "REPLAY", `waiting for ${this.online.oppName}`] : this.canSkipCelly && this.hud.bannerT <= 0 ? ["replay", "GOAL", this.input.touchMode ? "tap to skip" : "click or press Space to skip"] : this.fast && !this.paused ? ["clock", M.boxed(u).some((q) => q.id === M.cfg.pro.id) ? "SERVING YOUR PENALTY" : "ON THE BENCH", `${FAST}x speed`] : null;
    this.hud.update(dt, {
      touch: this.input.touchMode, pad: this.input.usingPad, hints: st.hints && !this.tutorial, minimap: st.minimap && !this.tutorial && !this.renderer.mode, tag, project: (x, y, z) => this.renderer.project(x, y, z),
      goals: M.cfg.pro && this.league?.pro ? S.checkProGoals(this.league, M.stats[M.cfg.pro.id]) : null,
    });
  }
}

const fatal = (msg) => { const b = document.getElementById("boot"); b?.classList.remove("gone"); const s = b?.querySelector(".boot-sub"); if (s) s.textContent = msg; };

configureCloud(CLOUD);
setRooms("hockeyRooms");
setCloudErrorHandler((why) => toast(why === "load-failed" ? "Couldn't load your saved progress, so this session won't be saved. Reload to try again."
  : why === "too-big" ? "Your season is too big to save." : "Couldn't save your progress. Check your connection.", "bad"));
await loadCloudSave();
setStorage(cloudStore);
setBeforeHide(() => window.carzzyHockey?.saveLive());
try {
  const app = window.carzzyHockey = new App();
  // invite link: /games/sports/hockey/?join=CODE joins that private online game
  const join = cleanCode(new URLSearchParams(location.search).get("join"));
  if (join.length === 5) {
    history.replaceState(null, "", location.pathname);
    app.screens.show("online");
    toast(`Joining game ${join}...`);
    app.goOnline("join", join).then((r) => { if (r !== "ok") toast(r === "none" ? "That game is no longer open. Ask your friend for a new code." : "Couldn't join the game. Check your connection and try again.", "bad", 4500); });
  } else if (shouldShowTutorial()) {
    // first time playing: open the tutorial (once; signed in, the saved profile remembers it)
    app.screens.show("tutorial", { first: true });
    markTutorialShown(() => saveProfile(app.profile));
  }
  if (!isSignedIn()) toast("Sign in to save your progress and seasons.", "info");
} catch (err) {
  console.error("Hockey could not start.", err);
  fatal(/WebGL/i.test(String(err?.message)) ? "Hockey needs WebGL, which this browser or device doesn't support." : "Hockey couldn't start. Reload the page to try again.");
}
