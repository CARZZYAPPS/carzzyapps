// Online multiplayer: matchmaking rooms and the link between the two players.
//
// Rooms live in the Realtime Database at footballRooms/{id} (rules in
// /database.rules.json). Status: "wait" (public, waiting for an opponent),
// "code-XXXXX" (private, joined with a code), "room" (both players in) and
// "play" (a game is on).
//
// The host runs the game and sends its state to the guest, who sends back
// its controls. Messages go over a direct WebRTC data channel when one can be
// opened, otherwise through the database (footballRooms/{id}/qh and /qg). Every
// message is numbered, so switching from one path to the other keeps them in
// order. Positions and steering that are replaced a moment later anyway go by
// sendFast: on a second direct channel that doesn't resend lost messages or
// hold later ones back for them (unnumbered; the receiver drops stale ones).
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  getDatabase, ref, push, set, get, update, remove, query, orderByChild, equalTo, limitToFirst,
  runTransaction, onDisconnect, onValue, onChildAdded, serverTimestamp, goOnline, goOffline,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

let ROOMS = "footballRooms";
// Another game's rooms (Hockey uses hockeyRooms, with the same rules): call this before anything else here.
export function setRooms(path) { ROOMS = path; }
// the room fields players see in the lobby (not the message queues qh/qg or the connection setup sig)
const ROOM_FIELDS = ["host", "status", "created", "players", "names", "photos", "picks", "looks", "ready", "qtr"];
const DB_URL = "https://carzzy-apps-default-rtdb.firebaseio.com";
const ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
// a waiting room older than this is treated as abandoned
const STALE_MS = 10 * 60 * 1000;

let fb = null;
function firebase() {
  if (fb) return fb;
  const app = getApps().length ? getApp() : initializeApp(window.CARZZY_FIREBASE_CONFIG);
  fb = { app, auth: getAuth(app), db: getDatabase(app, DB_URL), fs: getFirestore(app) };
  return fb;
}

// The Realtime Database connection is only open while this page is looking for a
// game or is in a room (inUse counts them), so idle players don't use up the
// database's connections.
let inUse = 0;
function disconnectIfIdle() { if (inUse === 0 && fb) goOffline(fb.db); }
// Runs a matchmaking step with the connection open.
async function connected(fn) {
  inUse++;
  goOnline(firebase().db);
  try { return await fn(); } finally { inUse--; disconnectIfIdle(); }
}

// The signed-in player, or a guest (anonymous) account if no one is signed in.
async function ensureUser() {
  const { auth } = firebase();
  await new Promise((resolve) => { const stop = onAuthStateChanged(auth, () => { stop(); resolve(); }); });
  return auth.currentUser || (await signInAnonymously(auth)).user;
}

async function playerName(user) {
  if (!user.isAnonymous) {
    try {
      const snap = await getDoc(doc(firebase().fs, "usernames", user.uid));
      const d = snap.exists() ? snap.data() : null;
      if (d && typeof d.username === "string" && d.username.trim() && d.guest !== true) return d.username.trim().slice(0, 24);
    } catch (err) { console.warn("Could not look up your username.", err); }
    if (user.displayName) return user.displayName.slice(0, 24);
  }
  return "Guest";
}

// The player's profile picture, the same one the navbar shows: none for
// guests, and a Google photo only if they chose it as their picture.
function photoOf(user) {
  if (!user || user.isAnonymous || !user.photoURL || !/^https:\/\//i.test(user.photoURL)) return null;
  const google = user.providerData.find((p) => p.providerId === "google.com");
  let choseGoogle = false;
  try { choseGoogle = localStorage.getItem("czGooglePhoto:" + user.uid) === "1"; } catch { /* storage blocked */ }
  if (google && user.photoURL === google.photoURL && !choseGoogle) return null;
  return user.photoURL.slice(0, 1000);
}
const safePhoto = (url) => (typeof url === "string" && /^https:\/\//i.test(url) ? url : null);

const newCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
export const cleanCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);

// ---------------------------------------------------------------- matchmaking
// Each returns a Room once this player is in one.

export const quickMatch = () => connected(findOrCreate);
export const createPrivate = () => connected(makePrivate);
export const joinCode = (code) => connected(() => joinWithCode(code));

async function findOrCreate() {
  const user = await ensureUser();
  const name = await playerName(user);
  const { db } = firebase();
  const snap = await get(query(ref(db, ROOMS), orderByChild("status"), equalTo("wait"), limitToFirst(10)));
  const rooms = snap.val() || {};
  for (const id of Object.keys(rooms).sort()) {
    const r = rooms[id];
    // clear away rooms whose players are long gone (a closed tab)
    if (!r.players && Date.now() - (r.created || 0) > STALE_MS) { remove(ref(db, `${ROOMS}/${id}`)).catch(() => {}); continue; }
    if (r.host === user.uid || Date.now() - (r.created || 0) > STALE_MS) continue;
    const room = await tryJoin(id, user, name, "wait");
    if (room) return room;
  }
  return createRoom(user, name, "wait");
}

async function makePrivate() {
  const user = await ensureUser();
  const name = await playerName(user);
  return createRoom(user, name, "code-" + newCode());
}

// Resolves to a Room, or null if there's no open game with that code.
async function joinWithCode(code) {
  code = cleanCode(code);
  if (code.length !== 5) return null;
  const user = await ensureUser();
  const name = await playerName(user);
  const { db } = firebase();
  const snap = await get(query(ref(db, ROOMS), orderByChild("status"), equalTo("code-" + code), limitToFirst(3)));
  const rooms = snap.val() || {};
  for (const id of Object.keys(rooms)) {
    const room = await tryJoin(id, user, name, "code-" + code);
    if (room) return room;
  }
  return null;
}

async function createRoom(user, name, status) {
  const { db } = firebase();
  const r = push(ref(db, ROOMS));
  await set(r, {
    host: user.uid, status, created: serverTimestamp(),
    players: { [user.uid]: true }, names: { [user.uid]: name },
    ...(photoOf(user) ? { photos: { [user.uid]: photoOf(user) } } : {}),
  });
  // dropped connection: out of the room until it comes back (see Room.rejoin)
  await onDisconnect(ref(db, `${ROOMS}/${r.key}/players/${user.uid}`)).remove();
  return new Room(r.key, user.uid, name, true, status);
}

async function tryJoin(id, user, name, status) {
  const { db } = firebase();
  const res = await runTransaction(ref(db, `${ROOMS}/${id}`), (l) => {
    // (the first try can run before the room has loaded: hand back what was given and it's retried with the room)
    if (!l) return l;
    if (l.status !== status) return;
    const players = l.players || {};
    if (!players[l.host] || Object.keys(players).length >= 2) return;
    l.players = { ...players, [user.uid]: true };
    l.names = { ...(l.names || {}), [user.uid]: name };
    const photo = photoOf(user);
    if (photo) l.photos = { ...(l.photos || {}), [user.uid]: photo };
    l.status = "room";
    return l;
  });
  const v = res.snapshot.val();
  if (!res.committed || !v || !v.players?.[user.uid] || v.status !== "room") return null;
  await onDisconnect(ref(db, `${ROOMS}/${id}/players/${user.uid}`)).remove();
  return new Room(id, user.uid, name, false);
}

// ---------------------------------------------------------------- a room
export class Room {
  constructor(id, uid, name, isHost, openStatus = null) {
    this.id = id;
    // the host's room goes back to this status if the opponent leaves
    this.openStatus = openStatus;
    this.uid = uid;
    this.name = name;
    this.isHost = isHost;
    this.data = null;
    this.closed = false;
    this.listeners = new Set();
    this.msgHandler = null;
    this.unsubs = [];
    this.sendSeq = 0;
    this.recvSeq = 0;
    this.recvBuf = new Map();
    this.lastHeard = performance.now();
    this.lastSent = 0;
    this.pc = null;
    this.dc = null;
    this.fast = null;
    this.direct = false;
    inUse++;
    const { db } = firebase();
    this.db = db;
    this.path = `${ROOMS}/${id}`;
    // Listen to the room's lobby fields one by one, not the whole room: the room also
    // holds the message queues and connection setup, and a listener on the whole room
    // would download all of it again for every message.
    this.data = {};
    const seen = new Set();
    for (const k of ROOM_FIELDS) {
      this.unsubs.push(onValue(ref(db, `${this.path}/${k}`), (snap) => {
        const v = snap.val();
        if (v == null) delete this.data[k]; else this.data[k] = v;
        seen.add(k);
        if (seen.size < ROOM_FIELDS.length) return;
        // the host field goes when the room is deleted
        if (!this.data.host) { if (!this.closed) this.emit({ type: "gone" }); return; }
        if (this.isHost && !this.pc && this.opponentUid) this.startDirect();
        this.emit({ type: "room" });
      }));
    }
    // A dropped connection takes us out of the room (onDisconnect); put us back when it returns.
    let first = true;
    this.unsubs.push(onValue(ref(db, ".info/connected"), (snap) => {
      if (snap.val() !== true) return;
      if (first) { first = false; return; }
      this.rejoin();
    }));
    // Keep messages going while this tab is in the background (its game loop stops), so the
    // other player can tell we're still here. Timers still run then, about once a second.
    this.beat = setInterval(() => {
      if (!this.closed && this.opponentUid && performance.now() - this.lastSent > 1000) this.send({ t: "hb" });
    }, 1000);
    // database message path (the fallback)
    const inbox = ref(db, `${this.path}/${isHost ? "qg" : "qh"}`);
    this.unsubs.push(onChildAdded(inbox, (snap) => {
      const v = snap.val();
      remove(snap.ref).catch(() => {});
      if (v && typeof v.d === "string") this.receive(v.d);
    }));
    if (!isHost) this.listenForOffer();
  }

  get code() { const s = this.data?.status || ""; return s.startsWith("code-") ? s.slice(5) : null; }
  get opponentUid() { return Object.keys(this.data?.players || {}).find((u) => u !== this.uid) || null; }
  get opponentName() { const u = this.opponentUid; return u ? this.data?.names?.[u] || "Guest" : null; }
  get myPhoto() { return safePhoto(this.data?.photos?.[this.uid]); }
  get opponentPhoto() { const u = this.opponentUid; return u ? safePhoto(this.data?.photos?.[u]) : null; }
  get myPick() { return this.data?.picks?.[this.uid] || null; }
  get opponentPick() { const u = this.opponentUid; return u ? this.data?.picks?.[u] || null : null; }
  // the customized players that go with each pick (see onlineLooks in custom-teams.js), as JSON
  looksOf(uid) { try { return JSON.parse(this.data?.looks?.[uid] || "null"); } catch { return null; } }
  get myLooks() { return this.looksOf(this.uid); }
  get opponentLooks() { const u = this.opponentUid; return u ? this.looksOf(u) : null; }
  get myReady() { return !!this.data?.ready?.[this.uid]; }
  get opponentReady() { const u = this.opponentUid; return !!(u && this.data?.ready?.[u]); }
  get qtrMin() { return this.data?.qtr || 4; }
  // "direct" or "relay"
  get linkKind() { return this.direct ? "direct" : "relay"; }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(e) { for (const fn of [...this.listeners]) { try { fn(e); } catch (err) { console.error(err); } } }
  onMessage(fn) { this.msgHandler = fn; }

  setPick(teamId, looks = null) {
    return update(ref(this.db, this.path), { [`picks/${this.uid}`]: teamId, [`looks/${this.uid}`]: looks ? JSON.stringify(looks) : null }).catch((e) => console.warn(e));
  }
  setReady(on) { return update(ref(this.db, `${this.path}/ready`), { [this.uid]: on ? true : null }).catch((e) => console.warn(e)); }
  setQtr(min) { if (this.isHost) return set(ref(this.db, `${this.path}/qtr`), min).catch((e) => console.warn(e)); }
  setStatus(s) { if (this.isHost) return set(ref(this.db, `${this.path}/status`), s).catch((e) => console.warn(e)); }
  clearReady() { if (this.isHost) return remove(ref(this.db, `${this.path}/ready`)).catch((e) => console.warn(e)); }

  // ---------------------------------------------------------------- messages
  send(msg) {
    if (this.closed) return;
    msg.s = this.sendSeq++;
    this.lastSent = performance.now();
    const str = JSON.stringify(msg);
    if (this.dc && this.dc.readyState === "open") {
      try { this.dc.send(str); return; } catch (err) { console.warn("Direct link failed; using the database.", err); }
    }
    push(ref(this.db, `${this.path}/${this.isHost ? "qh" : "qg"}`), { d: str }).catch((e) => console.warn(e));
  }

  // Fast path: a message that may be lost or overtaken, since a newer one replaces it.
  // Without the fast channel it goes the reliable way.
  sendFast(msg) {
    if (this.closed) return;
    if (this.fast && this.fast.readyState === "open" && this.fast.bufferedAmount < 64000) {
      msg.f = 1;
      try { this.fast.send(JSON.stringify(msg)); this.lastSent = performance.now(); return; } catch { /* use the reliable path */ }
      delete msg.f;
    }
    this.send(msg);
  }

  get hasFast() { return !!(this.fast && this.fast.readyState === "open"); }

  // Delivers messages in the order they were sent, whichever path they took.
  receive(str) {
    let msg;
    try { msg = JSON.parse(str); } catch { return; }
    this.lastHeard = performance.now();
    if (msg.f) { try { this.msgHandler?.(msg); } catch (err) { console.error(err); } return; }
    if (typeof msg.s !== "number" || msg.s < this.recvSeq) return;
    this.recvBuf.set(msg.s, msg);
    while (this.recvBuf.has(this.recvSeq)) {
      const m = this.recvBuf.get(this.recvSeq);
      this.recvBuf.delete(this.recvSeq);
      this.recvSeq++;
      try { this.msgHandler?.(m); } catch (err) { console.error(err); }
    }
  }

  // ---------------------------------------------------------------- direct (WebRTC) link
  // Signaling goes through footballRooms/{id}/sig. If it never connects, the database path is used.
  makePeer() {
    if (typeof RTCPeerConnection === "undefined") return null;
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const mine = ref(this.db, `${this.path}/sig/${this.isHost ? "ih" : "ig"}`);
    pc.onicecandidate = (e) => { if (e.candidate) push(mine, JSON.stringify(e.candidate)).catch(() => {}); };
    const pending = [];
    this.addRemoteIce = (c) => { if (pc.remoteDescription) pc.addIceCandidate(c).catch(() => {}); else pending.push(c); };
    this.flushIce = () => { for (const c of pending.splice(0)) pc.addIceCandidate(c).catch(() => {}); };
    this.unsubs.push(onChildAdded(ref(this.db, `${this.path}/sig/${this.isHost ? "ig" : "ih"}`), (snap) => {
      try { this.addRemoteIce(JSON.parse(snap.val())); } catch { /* ignore a bad candidate */ }
    }));
    this.pc = pc;
    return pc;
  }

  useChannel(dc) {
    if (dc.label === "fast") {
      this.fast = dc;
      dc.onopen = () => this.emit({ type: "link" });
      dc.onclose = () => this.emit({ type: "link" });
      dc.onmessage = (e) => { if (typeof e.data === "string") this.receive(e.data); };
      return;
    }
    this.dc = dc;
    dc.onopen = () => { this.direct = true; this.emit({ type: "link" }); };
    dc.onclose = () => { this.direct = false; this.emit({ type: "link" }); };
    dc.onmessage = (e) => { if (typeof e.data === "string") this.receive(e.data); };
  }

  async startDirect() {
    try {
      const pc = this.makePeer();
      if (!pc) return;
      this.useChannel(pc.createDataChannel("game", { ordered: true }));
      this.useChannel(pc.createDataChannel("fast", { ordered: false, maxRetransmits: 0 }));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await set(ref(this.db, `${this.path}/sig/offer`), JSON.stringify(pc.localDescription));
      this.unsubs.push(onValue(ref(this.db, `${this.path}/sig/answer`), async (snap) => {
        const v = snap.val();
        if (!v || pc.remoteDescription) return;
        try { await pc.setRemoteDescription(JSON.parse(v)); this.flushIce(); } catch (err) { console.warn(err); }
      }));
    } catch (err) { console.warn("Couldn't open a direct link; using the database.", err); }
  }

  listenForOffer() {
    this.unsubs.push(onValue(ref(this.db, `${this.path}/sig/offer`), async (snap) => {
      const v = snap.val();
      if (!v || this.pc) return;
      try {
        const pc = this.makePeer();
        if (!pc) return;
        pc.ondatachannel = (e) => this.useChannel(e.channel);
        await pc.setRemoteDescription(JSON.parse(v));
        this.flushIce();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await set(ref(this.db, `${this.path}/sig/answer`), JSON.stringify(pc.localDescription));
      } catch (err) { console.warn("Couldn't open a direct link; using the database.", err); }
    }));
  }

  // Host: the opponent left before a game, so open the room to a new one.
  reopen() {
    if (!this.isHost || this.closed) return;
    try { this.dc?.close(); this.fast?.close(); this.pc?.close(); } catch { /* already closed */ }
    this.pc = null; this.dc = null; this.fast = null; this.direct = false;
    this.sendSeq = 0; this.recvSeq = 0; this.recvBuf.clear();
    const opp = Object.keys(this.data?.picks || {}).filter((u) => u !== this.uid);
    const upd = { status: this.openStatus, sig: null, qh: null, qg: null, ready: null };
    for (const u of opp) upd[`picks/${u}`] = null;
    for (const u of Object.keys(this.data?.looks || {})) if (u !== this.uid) upd[`looks/${u}`] = null;
    for (const u of Object.keys(this.data?.names || {})) if (u !== this.uid) upd[`names/${u}`] = null;
    for (const u of Object.keys(this.data?.photos || {})) if (u !== this.uid) upd[`photos/${u}`] = null;
    return update(ref(this.db, this.path), upd).catch((e) => console.warn(e));
  }

  rejoin() {
    if (this.closed) return;
    const me = ref(this.db, `${this.path}/players/${this.uid}`);
    set(me, true)
      .then(() => onDisconnect(me).remove())
      .catch((err) => console.warn("Couldn't rejoin the room.", err));
  }

  // ---------------------------------------------------------------- leaving
  leave() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.beat);
    for (const u of this.unsubs) { try { u(); } catch { /* already gone */ } }
    this.unsubs = [];
    try { this.dc?.close(); this.fast?.close(); this.pc?.close(); } catch { /* already closed */ }
    const r = this.isHost ? ref(this.db, this.path) : ref(this.db, `${this.path}/players/${this.uid}`);
    inUse--;
    // close the connection once these last writes have gone out
    Promise.allSettled([remove(r), onDisconnect(r).cancel()]).then(disconnectIfIdle);
    this.listeners.clear();
  }
}
