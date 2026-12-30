// Racing together: rooms of up to 6 and the links between the players in them.
//
// Rooms live in the Realtime Database at raceRooms/{id} (rules in /database.rules.json): who's in it, what the host picked, and how to
// reach each other. The host is in the middle: every other player has a link to the host, who passes on where everyone is. A link is a
// direct WebRTC channel when one can be opened, otherwise messages go through the database (qh: from the host, qg: from a guest).
// Reliable messages are numbered, so they stay in order whichever way they went; where cars are goes by `fast`, which may lose some.
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getDatabase, ref, push, set, get, update, remove, query, orderByChild, equalTo, limitToFirst, onDisconnect, onValue, onChildAdded, serverTimestamp, goOnline, goOffline } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { isInappropriate } from "/auth/name-filter.js?v=2";

const ROOMS = "raceRooms", DB_URL = "https://carzzy-apps-default-rtdb.firebaseio.com", ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", STALE = 10 * 60 * 1000, AWAY = 8000;      // AWAY: how long a dropped player's place is kept
// several guests can be told apart in a room
const GUEST = `Guest ${100 + Math.floor(Math.random() * 900)}`;
export const PARTY = 6;
export const cleanCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
const newCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };

let fb = null, inUse = 0;
function firebase() {
  if (!fb) { const app = getApps().length ? getApp() : initializeApp(window.CARZZY_FIREBASE_CONFIG); fb = { auth: getAuth(app), db: getDatabase(app, DB_URL), fs: getFirestore(app) }; }
  return fb;
}
// The database connection is open only while somebody here is in a room or looking for one.
const idle = () => { if (!inUse && fb) goOffline(fb.db); };
async function connected(fn) { inUse++; goOnline(firebase().db); try { return await fn(); } finally { inUse--; idle(); } }

// The signed-in player, or a guest account when nobody is signed in.
async function whoAmI() {
  const { auth, fs } = firebase();
  await new Promise((done) => { const stop = onAuthStateChanged(auth, () => { stop(); done(); }); });
  const user = auth.currentUser || (await signInAnonymously(auth)).user;
  let name = "";
  if (!user.isAnonymous) {
    try { const d = (await getDoc(doc(fs, "usernames", user.uid))).data(); if (d && typeof d.username === "string" && d.guest !== true) name = d.username.trim(); } catch (err) { console.warn("Could not look up your username.", err); }
    name ||= user.displayName || "";
  }
  return { uid: user.uid, name: name.slice(0, 24) || GUEST };
}

// ---------- Getting into a room ----------
// me: { car, paint, look, stats }, what the others see of you. settings: what a new room starts with.
export const createRoom = (me, settings, open = false) => connected(async () => make(await whoAmI(), me, settings, open));
// Resolves to a Room, or says why not: "none", "full" or "removed".
export const joinRoom = (code, me) => connected(async () => {
  const u = await whoAmI(), found = (await get(query(ref(firebase().db, ROOMS), orderByChild("code"), equalTo(cleanCode(code)), limitToFirst(3)))).val() || {};
  let why = "none";
  for (const [id, r] of Object.entries(found)) { const got = await enter(id, r, u, me); if (got instanceof Room) return got; why = got; }
  return why;
});
// Any open room with a place left, or a new one that others can find.
export const quickRoom = (me, settings) => connected(async () => {
  const u = await whoAmI(), { db } = firebase(), found = (await get(query(ref(db, ROOMS), orderByChild("status"), equalTo("open"), limitToFirst(20)))).val() || {};
  const list = Object.entries(found).sort((a, b) => Object.keys(b[1].players || {}).length - Object.keys(a[1].players || {}).length);
  for (const [id, r] of list) {
    if (!r.players) { if (Date.now() - (r.created || 0) > STALE) remove(ref(db, `${ROOMS}/${id}`)).catch(() => {}); continue; }
    if (r.host === u.uid) continue;
    const got = await enter(id, r, u, me);
    if (got instanceof Room) return got;
  }
  return make(u, me, settings, true);
});
const card = (u, me) => JSON.stringify({ name: u.name, ...me });

async function make(u, me, settings, open) {
  const { db } = firebase(), r = push(ref(db, ROOMS)), stamp = Date.now();
  await set(r, { host: u.uid, status: open ? "open" : "closed", code: newCode(), created: serverTimestamp(), set: JSON.stringify(settings), players: { [u.uid]: stamp }, who: { [u.uid]: card(u, me) } });
  await onDisconnect(ref(db, `${ROOMS}/${r.key}/players/${u.uid}`)).remove();
  return new Room(r.key, u, true, stamp);
}
async function enter(id, r, u, me) {
  const P = r.players || {}, at = `${ROOMS}/${id}`, stamp = Date.now(), { db } = firebase();
  if (!P[r.host] || r.host === u.uid) return "none";
  if (r.out?.[u.uid]) return "removed";
  if (!P[u.uid] && Object.keys(P).length >= PARTY) return "full";
  try {
    await set(ref(db, `${at}/players/${u.uid}`), stamp);
    await Promise.all([set(ref(db, `${at}/who/${u.uid}`), card(u, me)), ...["ready", "sig", "qh", "qg"].map((k) => remove(ref(db, `${at}/${k}/${u.uid}`)))]);       // (left from an earlier visit)
    await onDisconnect(ref(db, `${at}/players/${u.uid}`)).remove();
  } catch (err) { console.warn("Couldn't join the room.", err); return "none"; }
  return new Room(id, u, false, stamp);
}

// ---------- A link between the host and one guest ----------
class Link {
  // uid: the guest's. stamp: when he came in, so nothing from an earlier visit is mistaken for this one.
  constructor(room, uid, stamp) {
    Object.assign(this, { room, uid, stamp, out: 0, in: 0, late: new Map(), subs: [], heard: performance.now(), closed: false });
    const { db, path, isHost } = room, [mine, theirs] = isHost ? ["qh", "qg"] : ["qg", "qh"];
    this.box = ref(db, `${path}/${mine}/${uid}`);
    this.subs.push(onChildAdded(ref(db, `${path}/${theirs}/${uid}`), (s) => { const v = s.val(); remove(s.ref).catch(() => {}); if (typeof v === "string") this.take(v); }));
    if (typeof RTCPeerConnection !== "undefined") this.connect().catch((err) => console.warn("No direct link; using the database.", err));
  }
  async connect() {
    const { db, path, isHost } = this.room, at = `${path}/sig/${this.uid}`, pc = (this.pc = new RTCPeerConnection({ iceServers: ICE })), wait = [], [mine, theirs] = isHost ? ["ih", "ig"] : ["ig", "ih"];
    pc.onicecandidate = (e) => { if (e.candidate && !this.closed) push(ref(db, `${at}/${mine}`), JSON.stringify({ k: this.stamp, c: e.candidate })).catch(() => {}); };
    const flush = () => { for (const c of wait.splice(0)) pc.addIceCandidate(c).catch(() => {}); };
    this.subs.push(onChildAdded(ref(db, `${at}/${theirs}`), (s) => { const v = parse(s.val()); if (v?.k !== this.stamp) return; if (pc.remoteDescription) pc.addIceCandidate(v.c).catch(() => {}); else wait.push(v.c); }));
    const hear = (key, fn) => this.subs.push(onValue(ref(db, `${at}/${key}`), async (s) => { const v = parse(s.val()); if (v?.k !== this.stamp || pc.remoteDescription || this.closed) return; try { await fn(v.d); flush(); } catch (err) { console.warn("No direct link; using the database.", err); } }));
    const say = (key) => set(ref(db, `${at}/${key}`), JSON.stringify({ k: this.stamp, d: pc.localDescription }));
    if (isHost) {
      this.use(pc.createDataChannel("main", { ordered: true })); this.use(pc.createDataChannel("fast", { ordered: false, maxRetransmits: 0 }));
      await pc.setLocalDescription(await pc.createOffer());
      hear("answer", (d) => pc.setRemoteDescription(d));
      await say("offer");
    } else {
      pc.ondatachannel = (e) => this.use(e.channel);
      hear("offer", async (d) => { await pc.setRemoteDescription(d); await pc.setLocalDescription(await pc.createAnswer()); await say("answer"); });
    }
  }
  use(ch) { this[ch.label === "fast" ? "quick" : "main"] = ch; ch.onmessage = (e) => { if (typeof e.data === "string") this.take(e.data); }; ch.onopen = ch.onclose = () => this.room.emit({ type: "link" }); }
  get direct() { return this.quick?.readyState === "open"; }
  send(m) {
    if (this.closed) return;
    const text = JSON.stringify({ ...m, s: this.out++ });
    if (this.main?.readyState === "open") { try { this.main.send(text); return; } catch { /* the other way, then */ } }
    push(this.box, text).catch((err) => console.warn(err));
  }
  fast(m) { if (this.closed) return; if (this.direct) { if (this.quick.bufferedAmount < 48000) { try { this.quick.send(JSON.stringify(m)); } catch { /* the next one will do */ } } } else this.send(m); }
  take(text) {
    const m = parse(text);
    if (!m || typeof m !== "object" || this.closed) return;
    this.heard = performance.now();
    if (typeof m.s !== "number") { this.room.got(this.uid, m); return; }
    if (m.s < this.in) return;
    this.late.set(m.s, m);
    while (this.late.has(this.in)) { const x = this.late.get(this.in); this.late.delete(this.in++); this.room.got(this.uid, x); }
  }
  close() { this.closed = true; for (const u of this.subs) u(); try { this.pc?.close(); } catch { /* closed already */ } }
}

// ---------- A room ----------
const FIELDS = ["host", "status", "code", "set", "racing", "players", "who", "ready", "out"];
export class Room {
  // Tells its listeners: { type: "room" } (something changed), "link", "gone" (the host left), "removed", "left" (uid) and "msg" (from, m).
  constructor(id, u, isHost, stamp) {
    Object.assign(this, { id, uid: u.uid, name: u.name, isHost, stamp, path: `${ROOMS}/${id}`, db: firebase().db, data: {}, links: new Map(), away: new Map(), listeners: new Set(), subs: [], pings: [], offset: 0, closed: false });
    inUse++;
    this.loaded = new Promise((done) => { this.isLoaded = done; });        // whether the room could be read
    const seen = new Set();
    // field by field: a listener on the whole room would download every message again
    for (const k of FIELDS) this.subs.push(onValue(ref(this.db, `${this.path}/${k}`), (s) => { const v = s.val(); if (v == null) delete this.data[k]; else this.data[k] = v; seen.add(k); if (seen.size === FIELDS.length) this.changed(); }, () => this.lost("gone")));
    // a dropped connection takes us out (onDisconnect); back in when it returns
    let first = true;
    this.subs.push(onValue(ref(this.db, ".info/connected"), (s) => { if (s.val() !== true) return; if (first) { first = false; return; } const me = ref(this.db, `${this.path}/players/${this.uid}`); set(me, this.stamp).then(() => onDisconnect(me).remove()).catch(() => this.lost("gone")); }));
    if (!isHost) this.links.set("host", new Link(this, this.uid, stamp));
    this.beat = setInterval(() => this.tick(), 1000);
    this.bye = () => this.leave();
    addEventListener("pagehide", this.bye);
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(e) { for (const fn of [...this.listeners]) { try { fn(e); } catch (err) { console.error(err); } } }
  lost(type) { this.isLoaded(false); if (this.closed) return; this.emit({ type }); this.leave(); }

  changed() {
    if (this.closed) return;
    const D = this.data, P = D.players || {}, now = performance.now();
    if (!D.host) { this.lost("gone"); return; }
    if (D.out?.[this.uid]) { this.lost("removed"); return; }
    if (this.isHost) {
      for (const [uid, stamp] of Object.entries(P)) {
        if (uid === this.uid) continue;
        this.away.delete(uid);
        const l = this.links.get(uid);
        if (l && l.stamp === stamp) continue;
        if (!l && this.links.size >= PARTY - 1) { this.remove(uid); continue; }
        if (l) { l.close(); this.emit({ type: "left", uid }); }
        this.links.set(uid, new Link(this, uid, stamp));
      }
      for (const uid of this.links.keys()) if (!P[uid] && !this.away.has(uid)) this.away.set(uid, now);
    } else if (P[D.host]) this.away.delete(D.host); else if (!this.away.has(D.host)) this.away.set(D.host, now);
    this.isLoaded(true);
    this.emit({ type: "room" });
  }
  tick() {
    const now = performance.now();
    for (const [uid, at] of [...this.away]) {
      if (now - at < AWAY) continue;
      this.away.delete(uid);
      if (!this.isHost) { this.lost("gone"); return; }
      this.links.get(uid)?.close(); this.links.delete(uid);
      update(ref(this.db, this.path), Object.fromEntries(["who", "ready", "sig", "qh", "qg"].map((k) => [`${k}/${uid}`, null]))).catch(() => {});
      this.emit({ type: "left", uid }); this.emit({ type: "room" });
    }
    if (!this.isHost) { this.fast({ t: "ping", a: now }); if (now - this.links.get("host").heard > 20000) this.lost("gone"); }
  }
  got(uid, m) {
    if (m.t === "ping") { this.links.get(uid)?.fast({ t: "pong", a: m.a, b: performance.now() }); return; }
    // how far the host's clock is from ours: the quickest answer lately says it best
    if (m.t === "pong") { if (!Number.isFinite(m.a) || !Number.isFinite(m.b)) return; const now = performance.now(); this.pings.push([now - m.a, m.b + (now - m.a) / 2 - now]); if (this.pings.length > 12) this.pings.shift(); [this.ping, this.offset] = this.pings.reduce((a, b) => (b[0] < a[0] ? b : a)); return; }
    this.emit({ type: "msg", from: this.isHost ? uid : this.data.host, m });
  }
  // The host's clock, in milliseconds.
  now() { return performance.now() + this.offset; }

  // Everyone here, the host first and then as they came.
  get people() {
    const D = this.data, P = D.players || {}, here = Object.keys(D.who || {}).filter((uid) => P[uid] || uid === this.uid || this.away.has(uid));
    return here.map((uid) => { const w = parse(D.who[uid]) || {}, name = typeof w.name === "string" ? w.name.slice(0, 24) : ""; return { ...w, uid, name: name && !isInappropriate(name) ? name : "Racer", host: uid === D.host, me: uid === this.uid, ready: uid === D.host || !!D.ready?.[uid], since: P[uid] || Infinity }; }).sort((a, b) => b.host - a.host || a.since - b.since).slice(0, PARTY);
  }
  get settings() { return parse(this.data.set) || {}; }
  get open() { return this.data.status === "open"; }
  get code() { return this.data.code || ""; }
  get racing() { return !!this.data.racing; }
  put(key, v) { return set(ref(this.db, `${this.path}/${key}`), v).catch((err) => console.warn(err)); }
  setSettings(o) { if (this.isHost) return this.put("set", JSON.stringify(o)); }
  setOpen(on) { if (this.isHost) return this.put("status", on ? "open" : "closed"); }
  setRacing(on) { if (this.isHost) return this.put("racing", on || null); }
  setReady(on) { return this.put(`ready/${this.uid}`, on || null); }
  setMe(me) { return this.put(`who/${this.uid}`, card({ name: this.name }, me)); }
  clearReady() { if (this.isHost) return this.put("ready", null); }
  remove(uid) { if (this.isHost && uid !== this.uid) return update(ref(this.db, this.path), { [`out/${uid}`]: true, [`players/${uid}`]: null, [`who/${uid}`]: null, [`ready/${uid}`]: null }).then(() => { this.links.get(uid)?.close(); this.links.delete(uid); this.away.delete(uid); this.emit({ type: "left", uid }); this.emit({ type: "room" }); }).catch((err) => console.warn(err)); }

  // To everyone this player is linked to (a guest: the host). but: not to him.
  send(m, but = null) { for (const [uid, l] of this.links) if (uid !== but) l.send(m); }
  fast(m, but = null) { for (const [uid, l] of this.links) if (uid !== but) l.fast(m); }
  sendTo(uid, m) { this.links.get(uid)?.send(m); }
  // Whether anyone here is reached only through the database, which can't take as many messages.
  get slow() { return [...this.links.values()].some((l) => !l.direct); }

  leave() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.beat); removeEventListener("pagehide", this.bye);
    for (const u of this.subs) u();
    for (const l of this.links.values()) l.close();
    const mine = ref(this.db, `${this.path}/players/${this.uid}`), at = this.isHost ? ref(this.db, this.path) : mine;
    inUse--;
    Promise.allSettled([onDisconnect(mine).cancel(), remove(at), ...(this.isHost ? [] : ["who", "ready", "sig", "qh", "qg"].map((k) => remove(ref(this.db, `${this.path}/${k}/${this.uid}`))))]).then(idle);
    this.listeners.clear();
  }
}
