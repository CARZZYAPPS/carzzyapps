// Football: app shell. Owns the game loop and wires the engine, renderer, audio, input and UI together.
import { GameRenderer } from "./render/renderer.js";
import { Input } from "./input.js";
import { TouchControls } from "./touch.js";
import { Audio } from "./audio.js";
import { Booth } from "./commentary.js";
import { Match, STEP, EMPTY_INPUT } from "./engine/match.js";
import { TEAMS, TD_CELEBRATIONS, makeTeam, setPlayerSerial } from "./engine/data.js";
import { fmtClock } from "./engine/util.js";
import { pickWeather, isWinter } from "./engine/weather.js";
import { ROUTE_LABELS } from "./engine/playbook.js";
import * as S from "./engine/season.js";
import { loadProfile, saveProfile, recordGame, recordSeasonEvent, saveSeason, loadSeason, deleteSeason, setStorage, loadLiveGame, saveLiveGame, clearLiveGame } from "./engine/progress.js";
import { loadCloudSave, cloudStore, setCloudErrorHandler, setBeforeHide, isSignedIn, shouldShowTutorial, markTutorialShown } from "./cloud.js";
import { FootballOpening } from "./opening.js";
import { pointsGameStarted, pointsGameFinished } from "./score.js";
import { Hud } from "./ui/hud.js";
import { deleteLogos, uploadedLogoOf } from "./logo-upload.js";
import { loadLogoImage, BUILTIN_LOGO_URLS } from "./render/logos.js";
import { teamFromPick, lookOfPick, teamsClash, cleanOnlineTeam, clubTeam } from "./custom-teams.js";
import { Screens } from "./ui/screens.js";
import { h, toast } from "./ui/dom.js";
import { svg } from "./ui/icons.js";
import { setupFullscreen } from "./ui/fullscreen.js";
import { stopZoom } from "./ui/no-zoom.js";
import { SharedReplay } from "./online-replay.js";
import { Tutorial, LESSONS } from "./tutorial.js";
import { goodPlay, clipsFor, speedAt, between } from "./replay.js";
import { quickMatch, createPrivate, joinCode, cleanCode } from "./online.js";
import { CelebrationPicker } from "./ui/celebration-picker.js";
import { packState, packStats, unpackInput, packInput, Mirror, Predictor, DELAY, diffState, mergeState, diffStats, mergeStats } from "./online-game.js";

const PAD_TO_KEY = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", action: "Enter", pause: "Escape", switch: "KeyE", cycle: "KeyQ", spin: "Escape" };
const REPLAY_MAX = 60 * 14;
// what happened during a play that its replay looks for (see clipsFor in replay.js)
const REPLAY_MARKS = new Set(["catch", "int", "fumble", "broken", "blocked", "deflect", "carry", "kick", "fg", "whistle"]);

// how often (ms) a season game in progress is saved while it's being played
const LIVE_SAVE_EVERY = 5000;
// online games: how often the host sends the game (ms) while a play is on, and between plays
const SEND_LIVE = { direct: 1000 / 60, relay: 1000 / 15 };
const SEND_IDLE = { direct: 200, relay: 400 };
// a full packet at least this often on the reliable path (ms), in case a delta can't be used
const KEYFRAME_EVERY = 3000;
// commands a guest's prompts can send to the host
const GUEST_CMDS = new Set(["submitPlay", "callTimeout", "coinToss", "coinChoice", "choosePAT", "continueHalftime", "audible"]);

class App {
  constructor() {
    this.profile = loadProfile();
    this.renderer = new GameRenderer(document.getElementById("gl"));
    this.input = new Input();
    this.audio = new Audio();
    this.booth = new Booth(this.audio);
    this.hud = new Hud(this);
    this.celePicker = new CelebrationPicker(TD_CELEBRATIONS, (i) => { this.audio.ui("confirm"); (this.online?.guest ? this.online.presses : this.heldPresses).add(`celly${i}`); });
    this.screens = new Screens(this);
    this.touch = new TouchControls(this);
    this.league = null;
    this.match = null;
    this.mode = "menu";
    this.acc = 0;
    this.last = performance.now();
    this.paused = false;
    this.prompt = null;
    this.replayBuf = [];
    this.replay = null;
    this.pendingSwitch = false;
    this.heldPresses = new Set();
    this.lastResults = null;
    this.room = null;      // online room (lobby and game)
    this.online = null;    // online game in progress: { host|guest, team, opp, ... }
    this.applySettings();
    this.input.onKeyDown((code, e) => this.onKey(code, e));
    const wake = () => this.audio.ensure();
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    // phones only allow sound from the end of a touch
    window.addEventListener("pointerup", wake);
    window.addEventListener("resize", () => this.renderer.resize());
    // the field also changes size without the window doing so (the navbar hides during a game on short screens)
    if (window.ResizeObserver) new ResizeObserver(() => this.renderer.resize()).observe(document.getElementById("gp-app"));
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.booth.hush(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden && this.mode === "game" && !this.paused && !this.online) this.pause(); });
    // Closing or leaving the page: leave the online room right away, so a host's empty
    // room is deleted and the other player is told at once (not 10 minutes later).
    window.addEventListener("pagehide", () => {
      if (!this.room) return;
      if (this.online) this.room.send({ t: "bye" });
      this.leaveOnline();
    });
    window.addEventListener("pagehide", () => this.booth.hush());
    // clubs' picture logos: menus that show them are redrawn once they've loaded
    for (const url of BUILTIN_LOGO_URLS) loadLogoImage(url).then((ok) => {
      if (!ok) return;
      if (["quick", "seasonNew", "hub"].includes(this.screens.cur)) this.screens.show(this.screens.cur);
      // the stadium behind the menus was built before the picture was ready
      if (this.mode === "menu" && this.match?.teams.some((t) => t.def.id === "TWI")) this.startAttract();
    });
    // a click ends a replay (touches: touch.js)
    this.renderer.canvas.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") this.skipReplay(); });
    setupFullscreen(); stopZoom();
    this.startAttract();
    this.screens.show("main");
    this.tick = this.tick.bind(this);
    setInterval(() => this.hostBackground(), 500);
    requestAnimationFrame(this.tick);
    const boot = document.getElementById("boot");
    if (boot) { boot.classList.add("gone"); setTimeout(() => boot.remove(), 700); }
  }

  get settings() { return this.profile.settings; }

  applySettings() {
    const st = this.settings;
    this.audio.setVolume(st.volume);
    this.booth.configure({ mode: st.commentary, vol: st.commentaryVol });
    this.renderer.setQuality({ shadows: st.shadows, quality: st.quality });
    if (this.mode === "game") this.renderer.setCameraMode(st.camera);
    this.renderer.setDefenseView(st.defenseView);
    this.renderer.setCustomCamera({ h: st.camHeight, d: st.camDist, a: st.camAngle });
  }

  // ---------------------------------------------------------------- attract mode (CPU vs CPU behind the menus)
  startAttract() {
    const ids = TEAMS.map((t) => t.id);
    const a = Math.floor(Math.random() * ids.length);
    let b = Math.floor(Math.random() * (ids.length - 1));
    if (b >= a) b++;
    const home = makeTeam(TEAMS[a]), away = makeTeam(TEAMS[b]);
    const time = ["day", "dusk", "night"][Math.floor(Math.random() * 3)];
    this.match = new Match({ home, away, user: -1, difficulty: 2, qtrMin: 2, weather: Math.random() < 0.8 ? "clear" : "cloudy" });
    this.renderer.build({ home, away, weather: this.match.weather, time, fieldStyle: "classic", ballFx: "none", shadows: this.settings.shadows });
    this.renderer.setCameraMode("behind");
    this.mode = "menu";
    this.booth.stop();
    this.audio.setCrowdSide("neutral");
    this.hud.hide();
  }

  // ---------------------------------------------------------------- starting games
  startMatch(cfg) {
    this.tutorial?.destroy();
    this.tutorial = null;
    this.endOpening();
    this.gameCfg = cfg;
    const st = this.settings;
    this.online = cfg.online || null;
    this.match = new Match({
      home: cfg.home, away: cfg.away, user: cfg.user, difficulty: cfg.difficulty, qtrMin: cfg.qtrMin,
      weather: cfg.weather, night: cfg.time === "night", playoff: !!cfg.playoff, coachLevel: this.profile.level,
      // season playoff games and the championship (quick games also play playoff overtime rules)
      postseason: cfg.mode === "season" && !!cfg.playoff,
      // online: both teams are played by people
      humans: !!cfg.online, seed: cfg.seed,
      // Be a Pro: the one player the user plays as
      pro: cfg.pro || null,
    });
    if (this.online) {
      Object.assign(this.online, { presses: new Set(), click: false, sentAt: 0, sentKey: "", sendAt: 0, pendingEv: [], statsKey: "", statsAt: 0, remote: null, remoteAt: 0, remotePresses: new Set(), remoteClick: false, share: new SharedReplay(), rtt: null, pingAt: 0, lagQ: [], lagLast: null, remoteN: 0, guestDelay: null, n: 0, lastMsg: null, frameAt: 0 });
      if (this.online.guest) {
        this.online.mirror = new Mirror(this.match, DELAY[this.room?.linkKind || "relay"]);
        this.online.predictor = new Predictor();
      }
    }
    this.renderer.build({ home: cfg.home, away: cfg.away, weather: cfg.weather, time: cfg.time, fieldStyle: st.fieldStyle, ballFx: st.ballFx, shadows: st.shadows });
    this.renderer.setCameraMode(st.camera);
    this.renderer.lockCamera(this.match, cfg.user);
    this.screens.hide();
    this.hud.closeOverlay(); // a box from the last game, like "Lesson complete"
    this.hud.build(this.match);
    this.hud.pcState = null;
    this.mode = "game";
    this.paused = false;
    this.prompt = null;
    this.endAt = null;
    this.replayBuf = [];
    this.replay = this.replayFrame = this.replayNext = null;
    this.replayEl?.remove();
    this.acc = 0;
    this.input.clear();
    this.audio.ensure();
    // louder in your own stadium, quieter on the road; the Carzzy Cup is neutral
    this.audio.setCrowdSide(cfg.game?.final ? "neutral" : cfg.user === 0 ? "home" : cfg.user === 1 ? "away" : "neutral");
    this.audio.cheer(0.7);
    this.liveSavedAt = 0;
    let midPlay = false;
    if (cfg.resume) {
      try {
        this.match.restore(cfg.resume);
        const ph = this.match.phase;
        midPlay = ph === "live" || ph === "whistle" || (ph === "presnap" && this.match.play?.kind !== "kickoff");
      } catch (err) { console.error("Couldn't resume the saved game.", err); }
    }
    if (cfg.mode === "season") this.saveLive();
    pointsGameStarted(cfg);
    // the tutorial has its own instructions, so the commentators sit it out
    if (cfg.mode === "tutorial") this.booth.stop();
    else this.booth.start(this.match, { resumed: !!cfg.resume, playoff: cfg.mode === "season" && !!cfg.playoff, final: !!cfg.game?.final, weather: cfg.weather });
    if (!cfg.resume && !this.online && cfg.mode !== "tutorial" && st.opening) this.startOpening();
    const T = this.match.teams;
    if (!this.opening) this.hud.banner({ text: `${T[1].def.name} at ${T[0].def.name}`, sub: `${cfg.mode === "season" ? (cfg.playoff ? "Playoffs" : S.weekLabel(this.league)) + (this.match.proPlayer() ? ` · Be a Pro: #${this.match.proPlayer().num} ${this.match.proPlayer().last}` : "") : cfg.mode === "tutorial" ? "Tutorial" : cfg.mode === "online" ? `Online vs ${this.room?.opponentName || "Guest"}` : "Quick Game"} · ${cfg.weather === "clear" ? "Clear skies" : cfg.weather} · ${cfg.time}`, kind: "info", dur: 3 });
    // Picking up in the middle of a play: start paused so the player can get ready.
    if (midPlay) this.pause();
  }

  // ---------------------------------------------------------------- the opening scene (see opening.js); the game waits for it
  startOpening() {
    const c = this.gameCfg, L = c.mode === "season" ? this.league : null, neutral = !!c.game?.final;
    this.opening = new FootballOpening({
      home: c.home, away: c.away, neutral, renderer: this.renderer, audio: this.audio,
      title: L ? S.weekLabel(L) : "Carzzy Football League", sub: neutral || !c.home.city ? "" : `Live from ${c.home.city}`,
      records: L && L.phase !== "preseason" ? [c.home, c.away].map((T) => S.recordOf(L, T.id)) : null,
      pro: this.match.proPlayer(), proSide: c.pro ? c.user : -1,
      skip: this.skipText(),
    });
  }
  endOpening() {
    if (!this.opening) return;
    this.opening.end();
    this.opening = this.film = null;
    this.renderer.lockCamera(this.match, this.match.userTeam);
    this.replayCut = true;
    this.input.clear();
    this.heldPresses.clear(); this.heldClick = false;
  }
  skipText() { return this.input.touchMode ? "tap to skip" : this.input.usingPad ? "any button to skip" : "any key to skip"; }

  // ---------------------------------------------------------------- tutorial lessons (see tutorial.js)
  startTutorial(id) {
    const team = (tid) => makeTeam(TEAMS.find((t) => t.id === tid));
    this.startMatch({ mode: "tutorial", lesson: id, home: team("LV"), away: team("BOS"), user: 0, difficulty: 0, qtrMin: 15, weather: "clear", time: "day" });
    this.tutorial = new Tutorial(this, id);
    this.tutorial.begin();
  }

  tutorialComplete() {
    const T = this.tutorial;
    if (!T) return;
    const i = LESSONS.findIndex((l) => l.id === T.lesson.id);
    const next = LESSONS[i + 1];
    this.paused = true;
    const choices = [
      next ? { label: "Next lesson", sub: next.title, fn: () => this.startTutorial(next.id) } : null,
      { label: "Keep practicing", sub: "Stay on the field", fn: () => this.resume() },
      { label: "All lessons", fn: () => this.quitGame() },
    ].filter(Boolean);
    this.hud.showModal("Lesson complete", `You finished the ${T.lesson.title} lesson.${next ? "" : " That's every lesson: you're ready for a real game!"}`, choices);
    this.hud.modal.onEsc = () => this.resume();
    this.prompt = "pause";
  }

  rematch() {
    const c = this.gameCfg;
    if (!c) return;
    // fresh copies of the teams so energy and injuries reset
    const fresh = (t) => { const d = TEAMS.find((x) => x.id === t.id); return d ? (c.mode === "quick" ? clubTeam(d.id, this.franchise()) : makeTeam(d)) : t; };
    this.startMatch({ ...c, home: fresh(c.home), away: fresh(c.away) });
  }

  // ---------------------------------------------------------------- season flow
  // Your franchise season (never the Be a Pro one), open or saved.
  franchise() { return this.league && !this.league.pro ? this.league : loadSeason(); }

  openSeason(L, isNew = false) {
    // coming from the other kind of season: its results and tab aren't this one's
    if (isNew || !this.league || !!this.league.pro !== !!L.pro) { this.lastResults = null; this.screens.hubTab = "overview"; }
    this.league = L;
    S.refreshLeagueTeams(L);
    // uploaded team logos: redraw the hub once they've loaded
    for (const T of L.teams) {
      const url = uploadedLogoOf(T);
      if (url) loadLogoImage(url).then((ok) => { if (ok && this.league === L && this.screens.cur === "hub") this.screens.show("hub"); });
    }
    let n = 0;
    for (const t of L.teams) n += t.roster.length;
    setPlayerSerial(100000 + n * 7 + L.year * 1000);
    if (isNew) clearLiveGame(!!L.pro);
    this.saveLeague();
    this.screens.show("hub");
  }

  // Deletes a saved season (and its game in progress) for good.
  deleteLeague(L) {
    if (!L.pro) deleteLogos(uploadedLogoOf(S.teamById(L, L.userTeam)));
    deleteSeason(!!L.pro);
    this.league = null;
    this.lastResults = null;
    this.gameCfg = null;
    this.screens.hubTab = "overview";
  }

  saveLeague() { if (this.league && !saveSeason(this.league)) toast("Couldn't save your season.", "bad"); }

  // ---- season games can be left and continued another time. The game is
  // saved as it's played, mid-play included: the last play call, kickoff or
  // extra point plus every input since (see Match.snapshot). Reloading or
  // leaving during a bad play doesn't undo it.
  saveLive(force = true) {
    const m = this.match, g = this.gameCfg?.game, L = this.league;
    if (this.mode !== "game" || !m || !g || !L || m.final || this.gameCfg.mode !== "season") return;
    const now = performance.now();
    if (!force && now - (this.liveSavedAt || 0) < LIVE_SAVE_EVERY) return;
    const snap = m.snapshot();
    if (!snap) return;
    this.liveSavedAt = now;
    const c = this.gameCfg;
    saveLiveGame({ year: L.year, week: L.week, pre: L.phase === "preseason", home: g.home, away: g.away, weather: c.weather, time: c.time, snap }, !!L.pro);
  }

  // The saved, unfinished season game for this week, if there is one.
  savedSeasonGame() {
    const L = this.league, live = loadLiveGame(!!L?.pro);
    if (!L || !live) return null;
    const g = S.userGame(L);
    if (!g || g.played || live.year !== L.year || live.week !== L.week || !!live.pre !== (L.phase === "preseason") || g.home !== live.home || g.away !== live.away) return null;
    return live;
  }

  playSeasonGame() {
    const L = this.league;
    const g = S.userGame(L);
    if (!g) return;
    const home = S.teamById(L, g.home), away = S.teamById(L, g.away);
    const live = this.savedSeasonGame();
    // Be a Pro: the one player you play as
    const pro = L.pro ? { id: L.pro.id } : null;
    if (live) {
      this.startMatch({
        mode: "season", home, away, user: g.home === L.userTeam ? 0 : 1, difficulty: L.difficulty, qtrMin: L.qtrMin,
        weather: live.weather, time: live.time, playoff: L.phase === "playoffs", game: g, pro, resume: live.snap,
      });
      return;
    }
    // the Carzzy Cup is at a neutral stadium, somewhere warm
    const weather = pickWeather(home, { winter: isWinter(L) && !g.final });
    const time = g.final ? "night" : ["day", "day", "dusk", "night"][Math.floor(Math.random() * 4)];
    this.startMatch({
      mode: "season", home, away, user: g.home === L.userTeam ? 0 : 1, difficulty: L.difficulty, qtrMin: L.qtrMin,
      weather, time, playoff: L.phase === "playoffs", game: g, pro,
    });
  }

  simSeasonGame() {
    const L = this.league;
    clearLiveGame(!!L.pro);
    const g = S.userGame(L);
    S.simWeek(L, true);
    if (g) {
      const us = g.home === L.userTeam ? g.hs : g.as, them = g.home === L.userTeam ? g.as : g.hs;
      toast(`Simulated: ${us > them ? "Win" : us < them ? "Loss" : "Tie"} ${us}-${them}`, us > them ? "good" : us < them ? "bad" : "info");
    }
    const rewards = this.completeWeek();
    this.showRewardToasts(rewards);
    this.screens.show("hub");
  }

  // Sims the preseason games that are left.
  skipPreseason() {
    const L = this.league;
    clearLiveGame(!!L.pro);
    while (L.phase === "preseason") { S.simWeek(L, true); this.showRewardToasts(this.completeWeek()); }
    this.screens.show("hub");
  }

  simWeekOnly() {
    S.simWeek(this.league, true);
    const rewards = this.completeWeek();
    this.showRewardToasts(rewards);
    this.screens.show("hub");
  }

  // After every game of the week is played: advance, award season milestones, save.
  completeWeek() {
    const L = this.league;
    S.simWeek(L);
    this.lastResults = S.weekGames(L).map((g) => ({
      home: S.teamById(L, g.home).abbr, away: S.teamById(L, g.away).abbr, hs: g.hs, as: g.as, ot: g.ot,
      user: g.home === L.userTeam || g.away === L.userTeam,
    }));
    const rep = S.advanceWeek(L);
    const out = { items: [], levelUps: [], unlocked: [], achievements: [], xp: 0 };
    const merge = (r) => { out.items.push(...r.items); out.levelUps.push(...r.levelUps); out.unlocked.push(...r.unlocked); out.achievements.push(...r.achievements); out.xp += r.xp; };
    if (rep?.phaseChange === "playoffs") {
      const r = S.standings(L).find((x) => x.id === L.userTeam);
      if (r.w > r.l) merge(recordSeasonEvent(this.profile, "winning_season"));
      if (r.l === 0 && r.t === 0 && r.w > 0) merge(recordSeasonEvent(this.profile, "perfect"));
      if (S.userInPlayoffs(L)) merge(recordSeasonEvent(this.profile, "playoffs"));
    }
    if (rep?.phaseChange === "champion" && L.champion === L.userTeam) merge(recordSeasonEvent(this.profile, "champion"));
    if (rep?.deadline === "near") toast("Trade deadline week: trades close after these games.", "", 4500);
    if (rep?.deadline === "passed") toast("The trade deadline has passed.", "", 4500);
    if (L.pro) {
      const offers = S.tradeOffers(L);
      if (offers.length) toast(offers.length > 1 ? `${offers.length} clubs want to trade for you! See My Player.` : `The ${S.teamById(L, offers[0].team).name} want to trade for you! See My Player.`, "good", 4500);
    }
    this.saveLeague();
    return out;
  }

  showRewardToasts(r) {
    for (const a of r.achievements) toast(`Achievement unlocked: ${a.name}`, "ach", 4500);
    for (const lv of r.levelUps) toast(`Coach level up! Level ${lv}`, "good", 4500);
    for (const u of r.unlocked) toast(`Unlocked: ${u.name}`, "good", 4500);
  }

  beginOffseason() {
    const L = this.league;
    recordSeasonEvent(this.profile, "season_done");
    const club = L.userTeam;
    const res = S.startOffseason(L);
    if (L.userTeam !== club) toast(`You're now with the ${S.teamName(L, L.userTeam)}!`, "good", 4500);
    // Be a Pro: the club drafts and signs players on its own, so it's straight on to next season
    if (L.pro) { this.startNextSeason(); return; }
    if (res?.retired?.length) toast(`${res.retired.length} of your players retired.`, "info", 4000);
    this.saveLeague();
    this.screens.show("draft");
  }

  startNextSeason() {
    S.startNewSeason(this.league);
    this.lastResults = null;
    this.screens.hubTab = "overview";
    this.saveLeague();
    toast(`Year ${this.league.year} begins! +3 ${this.league.pro ? "skill" : "coach"} points`, "good");
    this.screens.show("hub");
  }

  // ---------------------------------------------------------------- end of a user game
  finishGame() {
    const m = this.match;
    const cfg = this.gameCfg;
    const rewards = recordGame(this.profile, m, { mode: cfg.mode, playoff: cfg.playoff });
    const points = pointsGameFinished(cfg, m);
    let subtitle = "";
    if (cfg.mode === "season") {
      const L = this.league;
      const g = cfg.game;
      clearLiveGame(!!L.pro);
      S.recordUserGame(L, g, m);
      const u = m.userTeam;
      const won = m.winner === u, pre = L.phase === "preseason";
      if (L.phase === "playoffs") subtitle = won ? (g.final ? "CHAMPIONS!" : "On to the Carzzy Cup!") : "Your playoff run is over.";
      const extra = this.completeWeek();
      rewards.items.push(...extra.items);
      rewards.levelUps.push(...extra.levelUps);
      rewards.unlocked.push(...extra.unlocked);
      rewards.achievements.push(...extra.achievements);
      rewards.xp += extra.xp;
      if (pre) subtitle = `Preseason · ${L.phase === "preseason" ? S.weekLabel(L).replace("Preseason game", "next is game") : "the regular season is next"}`;
      if (!subtitle) subtitle = `${S.teamName(L, L.userTeam)} · ${S.recordOf(L, L.userTeam)}`;
    } else if (cfg.mode === "online") {
      subtitle = `Online game vs ${this.room?.opponentName || "Guest"}`;
    } else {
      subtitle = "Quick Game";
    }
    saveProfile(this.profile);
    this.hud.hide();
    this.mode = "post";
    this.paused = false;
    if (rewards.levelUps.length) this.audio.ui("level");
    this.screens.show("post", { match: m, rewards, points, mode: cfg.mode, subtitle });
    if (this.online) this.endOnlineGame();
  }

  quitGame() {
    if (this.online) { this.room?.send({ t: "bye" }); this.leaveOnline(); }
    this.saveLive();
    this.hud.hide();
    this.paused = false;
    const cfg = this.gameCfg;
    this.tutorial?.destroy();
    this.tutorial = null;
    this.startAttract();
    if (cfg?.mode === "season" && this.league) this.screens.show("hub");
    else if (cfg?.mode === "tutorial") this.screens.show("tutorial");
    else this.screens.show("main");
  }

  // ---------------------------------------------------------------- in-game commands
  submitUserPlay(id, flip = 1, tempo = "normal") {
    const m = this.match;
    if (!m || m.phase !== "playcall") return;
    if (this.tutorial && !this.tutorial.allowPlay(id)) return;
    if (this.online?.guest) { this.cmd("submitPlay", id, flip, tempo); this.input.clear(); return; }
    m.submitPlay(id, flip, tempo);
    this.hud.closeOverlay();
    this.prompt = null;
    this.input.clear();
  }

  openAudible() {
    const m = this.match;
    if (this.mode !== "game" || this.paused || this.replay || this.hud.pc || this.hud.modal || !m?.canAudible()) return;
    this.input.clear();
    this.audio.ui("click");
    this.hud.openAudible(m);
  }

  callAudible(id) {
    if (this.tutorial && !this.tutorial.allowPlay(id)) return;
    this.hud.closeOverlay();
    this.cmd("audible", id);
    this.input.clear();
  }

  callTimeout() {
    const m = this.match;
    if (this.mode !== "game" || !m) return;
    const u = m.userTeam;
    if (m.teams[u].timeouts <= 0) { toast("No timeouts left.", "bad"); return; }
    if (this.online?.guest) { this.room?.send({ t: "cmd", n: "callTimeout", a: [] }); return; }
    if (!m.callTimeout(u)) toast("You can't call a timeout right now.", "info");
    else if (this.hud.pc) this.hud.pc.renderFoot();
  }

  // The player under the pointer (his body or the number badge over his head), or -1.
  pickPlayer(sx, sy) {
    const m = this.match;
    if (!m) return -1;
    const r = this.renderer.canvas.getBoundingClientRect();
    let best = -1, bd = 46;
    m.bodies.forEach((b, i) => {
      if (!b.rp) return;
      for (const y of [0.4, 1.2, 2.85]) {
        const p = this.renderer.project(b.x, y, b.z);
        if (!p.vis) continue;
        const d = Math.hypot(p.x + r.left - sx, p.y + r.top - sy);
        if (d < bd) { bd = d; best = i; }
      }
    });
    return best;
  }

  cycleCamera() {
    const modes = ["behind", "broadcast", "high", "custom"];
    const st = this.settings;
    st.camera = modes[(modes.indexOf(st.camera) + 1) % modes.length];
    this.renderer.setCameraMode(st.camera);
    saveProfile(this.profile);
    toast(`Camera: ${{ behind: "Behind the play", broadcast: "Broadcast", high: "All-22 high", custom: "Custom (set it up in Settings)" }[st.camera]}`);
  }

  pause() {
    if (this.mode !== "game" || this.paused) return;
    if (this.replay) this.stopReplay();
    this.endOpening();
    this.paused = true;
    if (!this.online) this.booth.hush();
    this.audio.ui("back");
    this.showPauseMenu();
  }

  resume() {
    this.paused = false;
    this.hud.closeOverlay();
    this.prompt = null;
    this.input.clear();
  }

  showPauseMenu() {
    const m = this.match;
    const cfg = this.gameCfg;
    const body = h("div", { class: "center muted" },
      `${m.teams[1].abbr} ${m.teams[1].score} – ${m.teams[0].abbr} ${m.teams[0].score} · ${m.quarter > 4 ? "OT" : "Q" + m.quarter} ${fmtClock(m.clock)}`,
      this.online ? h("div", { class: "small", style: { marginTop: "6px" } }, "Online game: the clock keeps running while this menu is open.") : null);
    this.hud.showModal("Paused", body, [
      { label: "Resume", fn: () => this.resume() },
      { label: "X-Factors", sub: "Both teams' stars", fn: () => this.showStarsModal() },
      { label: "Controls", fn: () => this.showHelpModal() },
      { label: "Settings", fn: () => this.showSettingsModal() },
      cfg.mode === "online" ? { label: "Leave game", sub: "Ends the game for both of you", fn: () => this.quitGame() }
        : { label: cfg.mode === "season" ? "Save and quit" : cfg.mode === "tutorial" ? "Quit lesson" : "Quit to menu", sub: cfg.mode === "season" ? "Continue this game another time" : "", fn: () => this.quitGame() },
    ], { kind: "pause" });
    this.hud.modal.onEsc = () => this.resume();
    this.prompt = "pause";
  }

  showHelpModal() {
    const wasPaused = this.paused;
    this.paused = true;
    const el = this.hud.showModal("Controls", this.screens.helpContent(), [{ label: "Back", fn: () => (wasPaused ? this.showPauseMenu() : this.resume()) }], { kind: "help" });
    el.querySelector(".modal").style.maxWidth = "980px";
    this.hud.modal.onEsc = () => (wasPaused ? this.showPauseMenu() : this.resume());
    this.prompt = "pause";
  }

  showStarsModal() {
    const el = this.hud.showModal("X-Factors and Superstars", this.hud.starList(this.match), [{ label: "Back", fn: () => this.showPauseMenu() }], { kind: "stars" });
    el.querySelector(".modal").style.maxWidth = "980px";
    this.hud.modal.onEsc = () => this.showPauseMenu();
  }

  showSettingsModal() {
    const el = this.hud.showModal("Settings", this.screens.settingsPanel(), [{ label: "Back", fn: () => this.showPauseMenu() }], { kind: "settings" });
    el.querySelector(".modal").style.maxWidth = "980px";
    this.hud.modal.onEsc = () => this.showPauseMenu();
  }

  // ---------------------------------------------------------------- instant replay
  recordReplayFrame(fill = 1) {
    const m = this.match;
    // (an online guest's play is a new object with every packet, so there a new one is when it goes live)
    const guest = this.online?.guest, fresh = guest ? m.phase === "live" && this.replayPlay !== "live" : m.play !== this.replayPlay;
    if (fresh) this.replayBuf = [];
    this.replayPlay = guest ? m.phase : m.play;
    // the score, down and timeouts as they were when the play started
    if (!this.replayBuf.length) this.replayBoard = this.hud.boardOf(m);
    const bodies = m.bodies.map((b) => ({
      idx: b.idx, team: b.team, rp: b.rp, slot: b.slot, pos: b.pos, x: b.x, y: b.y, z: b.z, vx: b.vx, vz: b.vz, face: b.face,
      state: b.state, stT: b.stT, cele: b.cele, anim: b.anim, engaged: b.engaged, hasBall: b.hasBall, jukeSide: b.jukeSide, fall: b.fall, key: 0, ctrl: false, sprinting: b.sprinting,
    }));
    const B = m.ball;
    const ball = {
      st: B.st, x: B.x, y: B.y, z: B.z, vx: B.vx, vy: B.vy, vz: B.vz, spin: B.spin,
      pass: B.pass ? { kind: B.pass.kind, lateral: B.pass.lateral } : null, holder: B.holder ? bodies[B.holder.idx] : null,
    };
    const f = { bodies, ball, clock: m.clock }, last = this.replayBuf[this.replayBuf.length - 1];
    // the moments that passed since the last one, when the screen is slower than the recording
    if (last) for (let i = 1; i < fill; i++) this.replayBuf.push(between(last, f, i / fill));
    this.replayBuf.push(f);
    while (this.replayBuf.length > REPLAY_MAX) this.replayBuf.shift();
  }

  // Names what just happened on the recorded moment it happened at.
  markReplay(events) {
    const f = this.replayBuf[this.replayBuf.length - 1];
    if (!f) return;
    for (const e of events) if (REPLAY_MARKS.has(e.t)) (f.marks ||= []).push(e.t);
  }

  // The last play, asked for: all of it, slowed down a little.
  startReplay() {
    const m = this.match;
    if (this.online) { toast("In online games, good plays are replayed by themselves."); return; }
    if (this.replayBuf.length < 2 || !["playcall", "whistle", "break", "pat", "halftime"].includes(m.phase)) { toast("No replay available right now."); return; }
    this.audio.ui("click");
    this.runReplay([{ from: 0, to: this.replayBuf.length - 1, keys: null }]);
  }

  // After a good play, once the players have celebrated: its best moments, in slow motion from up close.
  autoReplay() {
    const m = this.match, what = this.replayNext;
    if (!what || m.phase !== "whistle" || m.phaseT < m.whistleDur - 0.25) return;
    this.replayNext = null;
    if (this.online) { this.online.share.begin(this.room, performance.now(), what); if (document.hidden) return; }
    this.showReplay(what);
  }

  showReplay(what) {
    const m = this.match;
    if (!this.settings.replays || this.replayBuf.length < 30) return;
    const clips = clipsFor(this.replayBuf, what, m.dir[m.play.off] || 1, this.lastShot);
    this.lastShot = clips[clips.length - 1].shot;
    this.audio.noiseBurst({ freq: 900, q: 0.6, peak: 0.1, dec: 0.3 });
    this.runReplay(clips);
  }

  // Online, every frame: replays in step with the other player (online-replay.js). True while the host's game has to stand still.
  shareReplay(now) {
    const o = this.online, S = o.share;
    let hold = false;
    if (o.guest) {
      const r = S.due(o.mirror, now);
      if (r && !document.hidden) this.showReplay(r.what);
      if (!this.replay) S.done(this.room);
    } else if (S.on) {
      hold = S.wait(this.room, now, !!this.replay);
      if (!hold) {
        if (this.replay) this.stopReplay();
        // what was pressed meanwhile isn't for the game
        o.lagQ = []; o.lagLast = null; o.remotePresses.clear(); o.remoteClick = false; this.heldPresses.clear(); this.heldClick = false; this.acc = 0;
      }
    }
    const waiting = S.on && !S.next && !this.replay;
    if (waiting && !this.waitEl) document.getElementById("hud").appendChild(this.waitEl = h("div", { class: "replaytag" }, h("span", { html: svg("replay") }), " REPLAY", h("small", null, `waiting for ${o.oppName || "your opponent"}`)));
    else if (!waiting) this.dropWait();
    return hold;
  }
  dropWait() { this.waitEl?.remove(); this.waitEl = null; }

  // clips: [{ from, to, keys, shot, ... }] (see replay.js)
  runReplay(clips) {
    this.replayNext = null;
    this.replay = { clips, c: clips[0], f: clips[0].from, speed: 1, cut: true, at: performance.now() };
    this.replayEl = h("div", { class: "replaytag" }, h("span", { html: svg("replay") }), " REPLAY", h("small", null, this.skipText()));
    document.getElementById("hud").appendChild(this.replayEl);
    this.overlayWasHidden = this.hud.overlay.style.display;
    this.hud.overlay.style.display = "none";
  }

  // Not in the first moment, so a key still being pressed from the play doesn't end it before it's seen.
  skipReplay() {
    if (this.opening?.canSkip) this.endOpening();
    if (this.replay && performance.now() - this.replay.at > 400) this.stopReplay();
  }

  stopReplay() {
    this.replay = this.replayFrame = null;
    this.replayEl?.remove();
    this.hud.overlay.style.display = this.overlayWasHidden || "";
    this.renderer.lockCamera(this.match, this.match.userTeam);
    this.replayCut = true;
    // the press that ended it isn't for the game
    this.input.pressedQ.clear();
    this.input.mouse.clicked = false;
    this.heldPresses.clear(); this.heldClick = false;
  }

  // ---------------------------------------------------------------- user prompts (coin toss, play calls, PAT, halftime)
  managePrompts() {
    const m = this.match;
    const u = m.userTeam;
    if (this.paused) return;
    let want = null;
    const two = !!this.online;
    // online: the visiting team calls the toss and the other player waits
    if (m.phase === "cointoss") want = two ? (u === 1 ? "coin" : "coinwait") : m.userTosses(u) ? "coin" : null;
    else if (m.phase === "coinchoice" && m.coinWinner === u && m.userTosses(u)) want = "choice";
    else if (m.phase === "coinchoice" && two) want = "choicewait";
    else if (m.phase === "playcall") { const need = m.needsUserCall(); if (need) want = `pc-${need}`; }
    else if (m.phase === "pat" && m.patTeam === u && m.userCalls(u)) want = "pat";
    else if (m.phase === "halftime") want = "half";
    if (want === this.prompt) return;
    const opp = this.room?.opponentName || "your opponent";
    if (this.prompt) this.hud.closeOverlay();
    this.prompt = want;
    if (!want) return;
    if (want === "coin") {
      this.hud.showModal("Coin toss", `You're the ${u === 0 ? "home" : "visiting"} team. Call it in the air!`, [
        { label: "Heads", fn: () => this.cmd("coinToss", "heads") },
        { label: "Tails", fn: () => this.cmd("coinToss", "tails") },
      ]);
    } else if (want === "coinwait") {
      this.hud.showModal("Coin toss", `The visiting team calls the toss. Waiting for ${opp}...`, []);
    } else if (want === "choicewait") {
      this.hud.showModal("Coin toss", `${m.teams[m.coinWinner].def.city} ${m.teams[m.coinWinner].def.name} won the toss. Waiting for ${opp} to choose...`, []);
    } else if (want === "choice") {
      this.hud.showModal("You won the toss", "Do you want the ball first?", [
        { label: "Receive", sub: "Get the ball now", fn: () => this.cmd("coinChoice", "receive") },
        { label: "Kick", sub: "Defer: ball to start the 2nd half", fn: () => this.cmd("coinChoice", "kick") },
      ]);
    } else if (want.startsWith("pc-")) {
      this.hud.openPlaycall(want.slice(3), m, { user: u });
    } else if (want === "pat") {
      const d = m.teams[u].score - m.teams[1 - u].score;
      this.hud.showModal("Touchdown! Try for points", `You ${d > 0 ? "lead" : d < 0 ? "trail" : "are tied"}${d ? ` by ${Math.abs(d)}` : ""} · ${m.quarter > 4 ? "OT" : "Q" + m.quarter} ${fmtClock(m.clock)}`, [
        { label: "Kick PAT", sub: "1 point · from the 15", fn: () => this.cmd("choosePAT", "kick") },
        { label: "Go for two", sub: "2 points · from the 2", fn: () => this.cmd("choosePAT", "two") },
      ]);
    } else if (want === "half") {
      const T = m.teams;
      const row = (n, a, b) => h("tr", null, h("td", { class: "num" }, a), h("td", { class: "center muted" }, n), h("td", { class: "num" }, b));
      const body = h("div", null,
        h("div", { class: "center", style: { fontFamily: "var(--head)", fontSize: "34px", margin: "4px 0 10px" } }, `${T[1].abbr} ${T[1].score} – ${T[0].abbr} ${T[0].score}`),
        h("table", { class: "tbl statcmp", style: { minWidth: "360px" } }, h("tbody", null,
          row("Total yards", T[1].stats.totYds, T[0].stats.totYds), row("Passing", T[1].stats.passYds, T[0].stats.passYds),
          row("Rushing", T[1].stats.rushYds, T[0].stats.rushYds), row("First downs", T[1].stats.firstDowns, T[0].stats.firstDowns),
          row("Turnovers", T[1].stats.turnovers, T[0].stats.turnovers))),
        h("div", { class: "small muted center", style: { marginTop: "8px" } }, "Players got a breather: energy restored."));
      this.hud.showModal("Halftime", body, [{ label: "Start 2nd half", fn: () => this.cmd("continueHalftime") }]);
    }
  }

  // ---------------------------------------------------------------- engine events -> sound, camera, HUD
  // The crowd is the home team's, except at the Carzzy Cup, where both teams have fans.
  fansOf(team) { return team === 0 || !!this.gameCfg?.game?.final; }

  handleEvents(events) {
    const m = this.match;
    const user = this.mode === "game" ? m.userTeam : -1;
    const A = this.audio, R = this.renderer;
    const loud = this.mode === "game";
    if (!loud) {
      // attract mode behind the menus: visuals only, no sound
      for (const e of events) {
        if (e.t === "setup") R.lockCamera(m, -1);
        else if (e.t === "td") { const c = m.ball.holder || m.ball; R.celebrate(e.team, c.z); }
      }
      return;
    }
    this.booth.onEvents(this.online ? events.filter((e) => (e.only == null || e.only === user) && (e.side == null || e.side === user)) : events);
    for (const e of events) {
      // online: the other player's own callouts and sounds
      if (this.online && ((e.only != null && e.only !== user) || (e.side != null && e.side !== user))) continue;
      switch (e.t) {
        case "banner": if (loud) this.hud.banner(e); break;
        case "setup": R.lockCamera(m, user); this.replayNext = null; if (e.kind !== "kickoff") this.replayBuf = []; break;
        case "call": this.replayNext = this.online?.guest || this.tutorial ? null : goodPlay(e, m.ot || (m.quarter % 2 === 0 && m.clock <= 120)); break;
        case "snap": A.snap(); break;
        case "throw": A.noiseBurst({ freq: 1500, q: 0.7, peak: 0.12, dec: 0.18 }); break;
        case "catch": A.catch(); R.catchFlash(e.b, e.b && e.b.team === user); if (loud && user >= 0 && m.play && m.play.def === user && this.settings.autoSwitch) this.pendingSwitch = true; break;
        case "hit": A.hit(e.power); if (e.power >= 0.85) { R.shake(0.5 * e.power); A.ooh(); } break;
        case "kick": A.kick(); break;
        case "whistle": A.whistle(); break;
        case "phase": if (this.gameCfg?.mode === "season") this.saveLive(); break;
        case "timeout": A.whistle(); break;
        case "flag": A.flag(); break;
        case "doink": A.doink(); break;
        case "bounce": A.thud(); break;
        case "block": case "shed": case "rushmove": if (Math.random() < 0.25) A.thud(); break;
        case "drop": case "deflect": A.thud(); A.crowd(0.4); break;
        case "td": {
          const fans = this.fansOf(e.team);
          if (fans) { A.cheer(1); A.horn(); } else A.groan();
          const c = m.ball.holder || m.ball;
          R.celebrate(e.team, c.z, fans);
          R.setScoreboardMessage("TOUCHDOWN!", 4);
          break;
        }
        case "score": if (e.kind === "td") break;
          if (this.fansOf(e.team)) { A.cheer(0.7); R.cheer(0.6); }
          else { R.calm(); if (e.kind !== "fg" && e.kind !== "pat") A.groan(); }   // a kick was groaned at as it went through
          break;
        case "fg": if (e.good) R.setScoreboardMessage("IT'S GOOD!", 3);
          if (!this.fansOf(e.team)) { if (e.good) { A.groan(); R.calm(); } else { A.cheer(0.5); R.cheer(0.5); } }
          else if (e.good) { A.cheer(0.8); R.cheer(0.7); } else A.groan();
          break;
        case "int": case "fumble": if (this.fansOf(e.team)) { A.cheer(0.6); R.cheer(0.8); } else { A.groan(); R.calm(); } R.shake(0.3); break;
        case "firstdown": A.crowd(0.45); R.setScoreboardMessage("FIRST DOWN", 2.5); break;
        case "crowd": A.crowd(e.team == null || this.fansOf(e.team) ? e.level : Math.min(e.level, 0.4)); break;
        case "quarter": A.horn(); break;
        case "injury": if (loud) toast(`Injury: ${m.teams[e.team].abbr} ${e.pos} ${e.name} is down.`, "bad"); break;
        case "hot": if (loud) { A.ui("confirm"); toast(`Receiver ${e.key} hot route: ${ROUTE_LABELS[e.route] || e.route}`); } break;
        case "audible": if (loud) { A.ui("confirm"); toast(`Audible: ${e.name}`); } break;
        case "hotsel": if (loud) A.ui("move"); break;
        case "switch": if (loud) A.ui("move"); break;
        case "meter": if (loud) A.ui("meter"); break;
        case "onside": if (loud) toast(e.on ? "Onside kick: ON" : "Onside kick: off"); break;
        case "coin": if (loud) toast(`It's ${e.result}! ${m.teams[e.winner].def.city} ${m.teams[e.winner].def.name} win the toss.`); break;
        case "fair": if (loud) toast("Fair catch signaled."); break;
        case "move": if (e.kind === "hit") A.hit(0.5); break;
        case "xf": this.hud.xfactor(e); if (e.on) A.crowd(0.6); break;
        case "recall": if (loud) toast("Timeout: back to the huddle. Both teams can call a new play."); break;
        default: break;
      }
    }
  }

  // ---------------------------------------------------------------- keyboard
  onKey(code) {
    if (this.mode === "game") {
      if (this.replay || this.opening) { this.skipReplay(); return; }
      if (this.paused) {
        if (this.hud.modalKey(code)) return;
        if (code === "KeyP") this.resume();
        return;
      }
      if (this.hud.pc && this.hud.playcallKey(code)) return;
      if (this.hud.modal && this.hud.modalKey(code)) return;
      if (this.celePicker.key(code)) return;
      if (code === "Escape" || code === "KeyP") { this.pause(); return; }
      if (code === "KeyV") { this.cycleCamera(); return; }
      if (code === "KeyT") { this.callTimeout(); return; }
      if (code === "KeyN") { this.openAudible(); return; }
      if (code === "KeyH") { this.showHelpModal(); return; }
      if (code === "KeyY") { this.startReplay(); return; }
      if (code === "KeyM") { this.settings.minimap = !this.settings.minimap; saveProfile(this.profile); return; }
      return;
    }
    this.screens.onKey(code);
  }

  // The final whistle: celebrate, then the postgame screen.
  checkFinal(now) {
    const m = this.match;
    if (m.phase !== "final") return;
    if (this.endAt == null) {
      this.endAt = now + 3800;
      if (m.winner >= 0) { const fans = this.fansOf(m.winner); this.renderer.celebrate(m.winner, 0, fans); if (fans) this.audio.cheer(1); else this.audio.groan(); }
    } else if (now >= this.endAt) {
      // a playoff win: let the Gatorade shower finish first (but not forever)
      const g = m.gatorade;
      if (!g || g.t >= 3 || now >= this.endAt + 9000) this.finishGame();
    }
  }

  // ---------------------------------------------------------------- online multiplayer
  // A choice from this player's prompts (coin toss, extra point, halftime).
  // An online guest sends it to the host, whose game decides.
  cmd(name, ...args) {
    const m = this.match;
    if (!m) return;
    if (this.online?.guest) {
      this.room?.send({ t: "cmd", n: name, a: args });
      // keep this.prompt so the prompt doesn't open again before the host's answer arrives
      this.hud.closeOverlay();
      return;
    }
    m[name](...args);
  }

  // Lobby buttons. Each resolves once this player is in a room (or failed).
  async goOnline(how, code) {
    try {
      const room = how === "find" ? await quickMatch() : how === "create" ? await createPrivate() : await joinCode(code);
      if (!room) return "none";
      this.enterRoom(room);
      return "ok";
    } catch (err) {
      console.error("Online matchmaking failed.", err);
      return "error";
    }
  }

  enterRoom(room) {
    this.leaveOnline();
    this.room = room;
    room.onMessage((msg) => this.onNetMessage(msg));
    room.on((e) => this.onRoomEvent(e));
    this.screens.show("onlineLobby");
  }

  onRoomEvent(e) {
    const room = this.room;
    if (!room) return;
    // In a game, a player missing from the room has usually just lost the connection for a
    // moment and rejoins when it returns, so the game only ends after a grace period (see tick).
    if (this.mode === "game" && this.online) {
      if (e.type === "gone") { this.opponentLeft(`${this.online.oppName || "Your opponent"} left the game.`); return; }
      if (e.type === "room" && room.data) {
        if (!room.opponentUid && !this.online.missingSince) this.online.missingSince = performance.now();
        else if (room.opponentUid && this.online.missingSince) { this.online.missingSince = 0; this.online.warned = false; toast(`${this.online.oppName || "Your opponent"} is back.`, "good"); }
      }
      return;
    }
    const gone = e.type === "gone" || (e.type === "room" && room.data && !room.opponentUid);
    if (gone) {
      if (e.type === "gone" || !room.isHost) {
        // the host closed the room or left the lobby
        this.room = null;
        room.leave();
        if (this.screens.cur === "onlineLobby") { this.screens.show("online"); toast("The other player left.", "info"); }
        return;
      }
      if (room.isHost && room.data.status === "room") room.reopen();
    }
    if (this.screens.cur === "onlineLobby") this.screens.renderLobby?.();
    // host: kick off once both players are ready with different teams
    if (room.isHost && this.mode !== "game" && room.opponentUid && room.myReady && room.opponentReady
      && room.myPick && room.opponentPick && !teamsClash(lookOfPick(room.myPick), lookOfPick(room.opponentPick)) && room.data.status === "room" && !this.starting) this.hostStartOnline();
  }

  hostStartOnline() {
    const room = this.room;
    // a club, or a custom team's look (custom teams get an average roster)
    const home = teamFromPick(room.myPick, "CUS", room.myLooks), away = teamFromPick(room.opponentPick, "CU2", room.opponentLooks);
    if (!home || !away) return;
    this.starting = true;
    const weather = pickWeather(home);
    const time = ["day", "day", "dusk", "night"][Math.floor(Math.random() * 4)];
    const seed = Math.floor(Math.random() * 1e9);
    const qtrMin = room.qtrMin;
    room.setStatus("play");
    room.clearReady();
    room.send({ t: "start", home, away, weather, time, seed, qtrMin });
    this.starting = false;
    this.startOnlineMatch({ home, away, weather, time, seed, qtrMin }, true);
  }

  startOnlineMatch(c, host) {
    const room = this.room;
    const team = host ? 0 : 1;
    this.startMatch({
      mode: "online", home: c.home, away: c.away, user: team, difficulty: 1, qtrMin: c.qtrMin, weather: c.weather, time: c.time,
      playoff: true, seed: c.seed, online: { host, guest: !host, team, opp: 1 - team, oppName: room.opponentName },
    });
  }

  onNetMessage(msg) {
    const o = this.online;
    switch (msg.t) {
      case "start":
        if (!this.room?.isHost && this.mode !== "game") this.startOnlineMatch({ ...msg, home: cleanOnlineTeam(msg.home, "HOM"), away: cleanOnlineTeam(msg.away, "AWY") }, false);
        break;
      case "s": {
        if (!o?.guest) break;
        let full = msg;
        if (msg.dlt) {
          // a delta on the reliable path: build the whole packet from the one it changes
          if (!o.relBase || o.relBase.T !== msg.bT) { if (msg.ev?.length) o.mirror.lateEv.push(...msg.ev); break; }
          full = mergeState(o.relBase, msg);
        }
        if (!msg.f) o.relBase = { ...full, ev: [] };
        o.mirror.push(full, performance.now());
        break;
      }
      case "st":
        if (o?.guest) {
          const full = msg.dlt ? (o.statsBase ? mergeStats(o.statsBase, msg) : null) : msg;
          if (full) { o.statsBase = full; o.mirror.applyStats(full); }
        }
        break;
      case "in":
        if (o?.host) {
          const inp = unpackInput(msg);
          // presses always count; steering only from a newer message (fast ones can arrive out of order)
          for (const a of inp.pressed) o.remotePresses.add(a);
          if (inp.mouse?.clicked) o.remoteClick = true;
          const n = typeof msg.n === "number" ? msg.n : 0;
          if (n >= o.remoteN) { o.remote = inp; o.remoteN = n; o.remoteAt = performance.now(); this.match.celebrations[1 - this.match.userTeam] = inp.celebration; }
        }
        break;
      case "cmd":
        if (o?.host && GUEST_CMDS.has(msg.n)) this.guestCommand(msg.n, Array.isArray(msg.a) ? msg.a : []);
        break;
      case "pg":
        // host's lag check: answer at once
        if (o?.guest) this.room?.send({ t: "po", c: msg.c, d: o.mirror.delay });
        break;
      case "po":
        if (o?.host && typeof msg.c === "number") {
          const rtt = Math.min(1500, Math.max(0, performance.now() - msg.c));
          o.rtt = o.rtt == null ? rtt : o.rtt * 0.8 + rtt * 0.2;
          if (typeof msg.d === "number") o.guestDelay = Math.min(0.4, Math.max(0, msg.d));
        }
        break;
      case "rp": case "rpd": case "rpe":
        if (o && o.share.heard(msg, o.host, o.mirror, performance.now()) === "end" && this.replay) this.stopReplay();
        break;
      case "bye":
        if (this.mode === "game" && o) this.opponentLeft(`${o.oppName || "Your opponent"} left the game.`);
        break;
      default: break;
    }
  }

  // Host: a choice the guest made, checked here since the host's game decides.
  guestCommand(name, a) {
    const m = this.match, g = this.online.opp;
    if (!m || this.mode !== "game") return;
    if (name === "submitPlay") {
      if (m.phase === "playcall") m.submitPlay(String(a[0]), a[1] === -1 ? -1 : 1, ["normal", "hurry", "chew"].includes(a[2]) ? a[2] : "normal", g);
    } else if (name === "callTimeout") m.callTimeout(g);
    else if (name === "audible") m.audible(String(a[0]), g);
    else if (name === "coinToss") { if (m.phase === "cointoss" && g === 1) m.coinToss(a[0] === "tails" ? "tails" : "heads"); }
    else if (name === "coinChoice") { if (m.phase === "coinchoice" && m.coinWinner === g) m.coinChoice(a[0] === "kick" ? "kick" : "receive"); }
    else if (name === "choosePAT") { if (m.phase === "pat" && m.patTeam === g) m.choosePAT(a[0] === "two" ? "two" : "kick"); }
    else if (name === "continueHalftime") { if (m.phase === "halftime") m.continueHalftime(); }
  }

  // Host: the guest's controls for one sim step. Key presses and clicks are used once.
  takeRemoteInput(first) {
    const o = this.online;
    if (!o.remote || performance.now() - o.remoteAt > 3000) return EMPTY_INPUT;
    const r = o.remote;
    if (!first) return { ...r, pressed: new Set(), mouse: r.mouse ? { ...r.mouse, clicked: false } : null };
    const pressed = new Set(o.remotePresses);
    const clicked = o.remoteClick;
    o.remotePresses.clear();
    o.remoteClick = false;
    return { ...r, pressed, mouse: r.mouse ? { ...r.mouse, clicked } : clicked ? { held: false, clicked: true, pick: -1, x: null, z: null } : null };
  }

  // Lag balancing (host). The guest's own player moves at once (it's predicted), but
  // the guest sees everyone else late: the trip here plus its smoothing buffer. The
  // host's own controls are held back by that much, so neither player reacts to the
  // play faster than the other. Key presses held back still all count.
  lagBalance() {
    const o = this.online;
    if (!o?.host || o.rtt == null || !this.room) return 0;
    const buf = o.guestDelay ?? DELAY[this.room.linkKind];
    return Math.min(0.3, o.rtt / 2000 + buf);
  }

  balancedInput(inp, now) {
    const o = this.online;
    const lag = this.lagBalance() * 1000;
    o.lagQ.push({ at: now, inp });
    let out = null;
    const pressed = new Set();
    let clicked = false;
    while (o.lagQ.length && o.lagQ[0].at <= now - lag) {
      out = o.lagQ.shift().inp;
      for (const a of out.pressed) pressed.add(a);
      if (out.mouse?.clicked) clicked = true;
    }
    if (o.lagQ.length > 600) o.lagQ.splice(0, o.lagQ.length - 600);
    if (!out) {
      // nothing old enough yet: keep doing what the last one said, without its presses
      const last = o.lagLast || EMPTY_INPUT;
      return { ...last, pressed: new Set(), mouse: last.mouse ? { ...last.mouse, clicked: false } : null };
    }
    o.lagLast = out;
    return { ...out, pressed, mouse: out.mouse ? { ...out.mouse, clicked } : clicked ? { held: false, clicked: true, pick: -1, x: 0, z: 0 } : null };
  }

  // Host: send the game to the guest, more often while a play is on.
  hostSend(events, now) {
    const o = this.online, m = this.match, room = this.room;
    if (!room) return;
    o.pendingEv.push(...events);
    const busy = m.phase === "live" || m.phase === "presnap" || m.phase === "whistle" || m.phase === "final";
    const every = busy ? SEND_LIVE[room.linkKind] : SEND_IDLE[room.linkKind];
    if (now - o.sendAt < every && !(o.pendingEv.length && now - o.sendAt > SEND_LIVE.relay)) return;
    o.sendAt = now;
    if (now - o.pingAt > 2000) { o.pingAt = now; room.send({ t: "pg", c: now }); }
    // stats first, so a final score arrives with its box score
    if (now - o.statsAt > 1000 || m.phase === "final") {
      o.statsAt = now;
      const st = packStats(m);
      const key = JSON.stringify(st);
      if (key !== o.statsKey) {
        o.statsKey = key;
        room.send(o.statsBase ? diffStats(o.statsBase, st) : st);
        o.statsBase = st;
      }
    }
    // events must arrive: those packets go the reliable way, the rest the fast way
    const st = packState(m, o.opp, o.pendingEv, o.remoteN);
    if (room.hasFast && !o.pendingEv.length && m.phase !== "final") room.sendFast(st);
    else {
      // reliable path (and the whole database fallback): only what changed
      const full = !o.relBase || now - o.keyAt > KEYFRAME_EVERY;
      if (full) o.keyAt = now;
      room.send(full ? st : diffState(o.relBase, st));
      o.relBase = JSON.parse(JSON.stringify({ ...st, ev: [] }));
    }
    o.pendingEv = [];
  }

  // Guest: show the host's game, send this player's controls, handle prompts.
  guestTick(now, inp, basis) {
    const o = this.online, m = this.match, room = this.room;
    const dt = Math.min(0.1, o.frameAt ? (now - o.frameAt) / 1000 : 0);
    o.frameAt = now;
    m.autoSwitch = !!this.settings.autoSwitch;
    const events = o.mirror.step(now);
    const blocked = this.hud.pc || this.hud.modal || this.paused;
    const live = blocked ? { ...EMPTY_INPUT, screenRight: basis.right } : inp;
    if (!blocked) for (const a of live.pressed) o.presses.add(a);
    if (this.pendingSwitch && m.phase === "live") { o.presses.add("switch"); this.pendingSwitch = false; }
    if (!blocked && live.mouse?.clicked) o.click = true;
    // Controls: every frame over the fast channel (steering changes all the time),
    // otherwise as often as the database path allows. Presses and clicks go reliably.
    const fast = room?.hasFast;
    if (room && now - o.sentAt >= (fast ? 0 : SEND_LIVE[room.linkKind])) {
      const msg = packInput(live, o.presses, o.click, this.settings.autoSwitch, this.settings.celebration);
      const key = JSON.stringify(msg);
      const must = o.presses.size || o.click;
      // (fast: a message every frame, so the host's ack says exactly which steering it has used)
      if (must || fast || key !== o.sentKey || now - o.sentAt > 1000) {
        msg.n = ++o.n;
        if (must) room.send(msg); else room.sendFast(msg);
        o.sentKey = key;
        o.sentAt = now;
        o.lastMsg = msg;
        o.sentNow = true;
        o.presses.clear();
        o.click = false;
      }
    }
    // this player's runner moves right away; the host's packets correct him
    // (a frame between two database sends counts as part of the next message)
    if (o.lastMsg) o.predictor.record(o.sentNow ? o.n : o.n + 1, o.lastMsg, dt);
    o.sentNow = false;
    o.predictor.apply(m, o.mirror, dt);
    if (!o.share.on && (m.phase === "live" || (m.phase === "whistle" && m.phaseT < 1.2))) {
      const n = Math.floor(o.tapeT = (o.tapeT || 0) + dt * 60);
      if (n) { o.tapeT -= n; this.recordReplayFrame(n); }
    }
    this.markReplay(events);
    this.handleEvents(events);
    this.managePrompts();
    this.checkFinal(now);
  }

  // The opponent left or the connection dropped during a game.
  opponentLeft(text) {
    if (!this.online || this.mode !== "game") return;
    if (this.replay) this.stopReplay();
    this.leaveOnline();
    this.booth.stop();
    this.paused = true;
    this.hud.showModal("Game over", text, [{ label: "Main menu", fn: () => { this.paused = false; this.quitGame(); } }]);
    this.prompt = "pause";
  }

  // After an online game: back to the room, where both players can ready up again.
  endOnlineGame() {
    this.online = null;
    const room = this.room;
    if (room?.isHost) room.setStatus("room");
  }

  backToLobby() {
    if (!this.room) { this.screens.show("online"); return; }
    this.startAttract();
    this.screens.show("onlineLobby");
  }

  // Online: end the game only after the opponent has been gone a while (30 seconds).
  watchConnection(now) {
    const o = this.online, room = this.room;
    const quiet = now - room.lastHeard;
    const missing = o.missingSince ? now - o.missingSince : 0;
    if (quiet > 30000 || missing > 30000) { this.opponentLeft(`Lost the connection to ${o.oppName || "your opponent"}.`); return; }
    if ((quiet > 4000 || missing > 2000) && !o.warned) { o.warned = true; toast(`Waiting for ${o.oppName || "your opponent"} to reconnect...`, "info", 4000); }
    else if (quiet < 1500 && !o.missingSince && o.warned) o.warned = false;
  }

  // Host, tab in the background: the game loop stops, so keep the game going from a timer
  // (about once a second there) and keep sending it to the guest.
  hostBackground() {
    const m = this.match, o = this.online;
    if (!o?.host || this.mode !== "game" || !document.hidden || !m) return;
    const now = performance.now();
    if (o.share.on) { if (this.replay) this.stopReplay(); this.last = now; this.shareReplay(now); this.watchConnection(now); return; }
    this.acc += Math.min((now - this.last) / 1000, 1.5);
    this.last = now;
    let steps = 0;
    while (this.acc >= STEP && steps < 90) {
      m.update(STEP, EMPTY_INPUT, this.takeRemoteInput(steps === 0));
      this.acc -= STEP;
      steps++;
    }
    if (steps >= 90) this.acc = 0;
    const events = m.drainEvents();
    this.hostSend(events, now);
    this.watchConnection(now);
  }

  leaveOnline() {
    const room = this.room;
    this.room = null;
    this.online = null;
    this.dropWait();
    this.starting = false;
    room?.leave();
  }

  // ---------------------------------------------------------------- main loop
  tick(now) {
    requestAnimationFrame(this.tick);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.1);
    const m = this.match;
    const basis = this.renderer.cameraBasis();
    const P = m?.play;
    const passMode = this.mode === "game" && P && m.phase === "live" && P.passer && P.passer.team === m.userTeam && P.passer.hasBall && !P.thrown && !P.crossedLOS;
    this.touch.update();
    const inp = this.input.poll({ basis, passMode, turning: this.mode === "game" && this.renderer.cam.turning });
    if (inp.mouse) {
      const g = this.renderer.groundPoint(inp.mouse.sx, inp.mouse.sy);
      inp.mouse = g ? { x: g.x, z: g.z, held: inp.mouse.held, clicked: inp.mouse.clicked, pick: this.pickPlayer(inp.mouse.sx, inp.mouse.sy) } : null;
    }
    // gamepad: navigate menus and overlays
    if (this.input.usingPad && inp.pressed.size && (this.replay || this.opening)) {
      inp.pressed.clear();
      this.skipReplay();
    } else if (this.input.usingPad && inp.pressed.size) {
      const overlayOpen = this.mode !== "game" || this.paused || this.hud.pc || this.hud.modal;
      if (overlayOpen) {
        for (const a of inp.pressed) if (PAD_TO_KEY[a]) this.onKey(PAD_TO_KEY[a]);
        inp.pressed.clear();
      } else {
        if (inp.pressed.has("pause")) this.pause();
        if (inp.pressed.has("timeout")) this.callTimeout();
        // LB at the line (on defense it switches players)
        if (inp.pressed.has("cycle")) this.openAudible();
      }
    }
    if (this.mode === "game" && m) {
      const hold = this.online && this.shareReplay(now);
      if (this.opening) { this.film = this.opening.frame(dt); if (!this.film) this.endOpening(); }
      else if (this.replay) this.stepReplay(dt);
      else if (this.online?.guest) this.guestTick(now, inp, basis);
      else if (hold) { /* the other player is still watching the replay */ }
      else if (!this.paused || this.online) {
        // overlays own the keyboard while open (online, the game goes on behind the pause menu)
        const blocked = this.hud.pc || this.hud.modal || this.paused;
        const live = blocked ? { ...EMPTY_INPUT, screenRight: basis.right } : inp;
        // Key presses wait for the next sim step. On screens faster than 60 Hz
        // some frames run no step, and a press made then used to be lost.
        if (blocked) this.heldPresses.clear();
        else for (const a of live.pressed) this.heldPresses.add(a);
        if (this.pendingSwitch && m.phase === "live") { this.heldPresses.add("switch"); this.pendingSwitch = false; }
        this.acc += dt;
        let steps = 0;
        m.autoSwitch = !!this.settings.autoSwitch;
        if (m.userTeam >= 0) m.celebrations[m.userTeam] = this.settings.celebration;
        if (live.mouse?.clicked) this.heldClick = true;
        const quiet = { ...live, pressed: new Set(), mouse: live.mouse ? { ...live.mouse, clicked: false } : null };
        while (this.acc >= STEP && steps < 8) {
          let stepInput = quiet;
          if (steps === 0) {
            stepInput = { ...live, pressed: new Set(this.heldPresses), mouse: live.mouse ? { ...live.mouse, clicked: !!this.heldClick } : this.heldClick ? { held: false, clicked: true, pick: -1, x: 0, z: 0 } : null };
            this.heldPresses.clear(); this.heldClick = false;
          }
          if (this.online) stepInput = this.balancedInput(stepInput, now);
          m.update(STEP, stepInput, this.online ? this.takeRemoteInput(steps === 0) : undefined);
          this.acc -= STEP;
          steps++;
          // one replay frame per sim step so playback speed doesn't depend on frame rate
          if (m.phase === "live" || (m.phase === "whistle" && m.phaseT < 1.2)) this.recordReplayFrame();
        }
        if (steps >= 8) this.acc = 0;
        const events = m.drainEvents();
        if (this.online) this.hostSend(events, now);
        this.markReplay(events);
        this.handleEvents(events);
        if (this.tutorial) { this.tutorial.onEvents(events); this.tutorial.update(dt, blocked ? null : inp); }
        this.saveLive(false);
        this.managePrompts();
        this.checkFinal(now);
        this.autoReplay();
      }
    } else if (m) {
      // attract mode / postgame backdrop
      if (this.mode === "menu" || (this.mode === "post" && m.phase === "final")) {
        // the postgame screen keeps the celebration going behind it
        this.acc += dt;
        let steps = 0;
        while (this.acc >= STEP && steps < 6) { m.update(STEP, EMPTY_INPUT); this.acc -= STEP; steps++; }
        if (steps >= 6) this.acc = 0;
        this.handleEvents(m.drainEvents());
        if (this.mode === "menu" && m.final && m.phaseT > 4) this.startAttract();
      }
    }
    if (this.tutorial) this.tutorial.setVisible(!this.paused && !this.replay);
    if (this.online && this.mode === "game" && this.room) this.watchConnection(now);
    const view = {
      match: this.match,
      user: this.mode === "game" ? this.match.userTeam : -1,
      showRoutes: this.settings.showRoutes,
      hints: this.settings.hints,
      attract: this.mode === "menu",
      orbit: this.mode === "post",
    };
    if (this.film) Object.assign(view, this.film, { replay: true });
    else if (this.replay && this.replayFrame) { 
      const R = this.replay;
      Object.assign(view, { replay: true, bodies: this.replayFrame.bodies, ball: this.replayFrame.ball, speed: R.speed, shot: R.c.shot ? R.c : null, cut: R.cut, board: { ...this.replayBoard, clock: this.replayFrame.clock } });
      R.cut = false;
    } else if (this.replayCut) { view.cut = true; this.replayCut = false; }
    const scorer = this.mode === "game" && !this.tutorial ? this.match.celebrating(this.match.userTeam) : null;
    this.celePicker.update({ can: !!scorer, hidden: !!(this.paused || this.replay || this.opening || this.hud.modal || this.hud.pc), now: scorer?.cele ?? -1, pad: this.input.usingPad });
    if (this.mode === "game") {
      this.hud.update(dt, { board: view.board, user: this.match.userTeam, basis, hints: this.settings.hints, minimap: this.settings.minimap && !this.replay, fwd: this.renderer.cam.viewFwd, pad: this.input.usingPad, touch: this.input.touchMode, project: this.replay ? null : (x, y, z) => this.renderer.project(x, y, z) });
    }
    this.renderer.frame(dt, view);
    this.booth.update(dt, { inGame: this.mode === "game", watching: this.mode === "game" && !this.replay && !this.opening && (!this.paused || !!this.online), top: !!(this.hud.pc || this.hud.modal || this.opening) });
    if (this.mode === "game" && !this.replay && !this.opening && !this.tutorial) this.audio.countdown(this.match);
    this.audio.update(dt);
  }

  stepReplay(dt) {
    const R = this.replay;
    if (!R.cut) {
      R.speed = R.c.keys ? speedAt(R.c.keys, R.f) : 0.55;
      R.f += dt * 60 * R.speed;
    }
    if (R.f >= R.c.to) {
      R.c = R.clips[R.clips.indexOf(R.c) + 1];
      if (!R.c) { this.stopReplay(); return; }
      R.f = R.c.from; R.cut = true;
    }
    const i = Math.floor(R.f);
    this.replayFrame = between(this.replayBuf[i], this.replayBuf[i + 1], R.f - i);
  }
}

function fatal(msg) {
  const boot = document.getElementById("boot");
  if (boot) {
    boot.classList.remove("gone");
    const sub = boot.querySelector(".boot-sub");
    if (sub) sub.textContent = msg;
  }
}

setCloudErrorHandler((why) => toast(
  why === "load-failed" ? "Couldn't load your saved progress, so this session won't be saved. Reload to try again."
    : why === "too-big" ? "Your season is too big to save." : "Couldn't save your progress. Check your connection.", "bad"));
await loadCloudSave();
setStorage(cloudStore);
setBeforeHide(() => window.carzzyFootball?.saveLive());

try {
  window.carzzyFootball = new App();
  // invite link: /games/sports/football/?join=CODE joins that private online game
  const join = cleanCode(new URLSearchParams(location.search).get("join"));
  if (join.length === 5) {
    history.replaceState(null, "", location.pathname);
    const app = window.carzzyFootball;
    app.screens.show("online");
    toast(`Joining game ${join}...`);
    app.goOnline("join", join).then((res) => {
      if (res === "none") toast("That game is no longer open. Ask your friend for a new code.", "bad", 4500);
      else if (res === "error") toast("Couldn't join the game. Check your connection and try again.", "bad", 4500);
    });
  } else if (shouldShowTutorial()) {
    // first time playing: open the tutorial (once; signed in, the saved profile remembers it)
    window.carzzyFootball.screens.show("tutorial", { first: true });
    markTutorialShown(() => saveProfile(window.carzzyFootball.profile));
  }
  if (!isSignedIn()) toast("Sign in to save your progress and seasons.", "info");
} catch (err) {
  console.error("Football could not start.", err);
  fatal(/WebGL/i.test(String(err && err.message)) ? "Football needs WebGL, which this browser or device doesn't support." : "Football couldn't start. Reload the page to try again.");
}
