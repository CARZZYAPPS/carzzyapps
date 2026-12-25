// Saves the coach profile and the season in Firestore under the signed-in
// player's uid (footballSaves/{uid}; Hockey uses this file too, see configureCloud), not in the browser, along with the
// season game in progress (saved as it's played, mid-play included, so it can be continued but not replayed). Signed-out players
// can still play, but nothing is kept once they leave the page.
//
// progress.js reads and writes through a synchronous store, so this loads the
// player's save before the game starts and keeps a copy in memory; writes go
// to memory at once and to Firestore shortly after (batched).
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteField, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import LZ from "https://cdn.jsdelivr.net/npm/lz-string@1.5.0/+esm";

let GAME = "Football";
let COLLECTION = "footballSaves";
let FIELDS = { "carzzyFootball.profile.v1": "profile", "carzzyFootball.season.v1": "season", "carzzyFootball.live.v1": "live",
  "carzzyFootball.proSeason.v1": "proSeason", "carzzyFootball.proLive.v1": "proLive" }; // Be a Pro
const MAX_SIZE = 900000; // matches firestore.rules
const WRITE_DELAY = 1500;
// The season game in progress changes after every play; it's sent at most this often
// (and at once when the page is hidden or closed), to keep Firestore writes down.
let LIVE_KEYS = ["carzzyFootball.live.v1", "carzzyFootball.proLive.v1"];
const LIVE_WRITE_DELAY = 20000;
// Another game's saves (Hockey): call this before loadCloudSave.
export function configureCloud({ game, collection, fields, liveKeys }) { GAME = game; COLLECTION = collection; FIELDS = fields; LIVE_KEYS = liveKeys; }
// Saves are stored compressed (about a third of the size). Compression is synchronous,
// so it still finishes while the page is closing. Older saves are plain JSON.
const PACKED = "lz1:";
const pack = (v) => PACKED + LZ.compressToBase64(v);
function unpack(v) {
  if (!v.startsWith(PACKED)) return v;
  const out = LZ.decompressFromBase64(v.slice(PACKED.length));
  if (typeof out !== "string" || !out) throw new Error("Could not read a compressed save.");
  return out;
}

const mem = new Map();
let db = null;
let uid = null;
let authUser = null;
let hasSave = null; // whether the signed-in player has a save (null: signed out, or it couldn't be read)
let pending = new Set();
let timer = null;
let timerDue = 0;
let onError = () => {};

function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!db || !uid || !pending.size) return;
  const data = { updatedAt: serverTimestamp() };
  for (const key of pending) {
    const field = FIELDS[key];
    if (!field) continue;
    const raw = mem.get(key);
    const v = raw == null ? null : pack(raw);
    if (v != null && v.length > MAX_SIZE) { onError("too-big"); continue; }
    data[field] = v == null ? deleteField() : v;
  }
  pending = new Set();
  setDoc(doc(db, COLLECTION, uid), data, { merge: true }).catch((err) => {
    console.error(`Could not save ${GAME} progress.`, err);
    onError("failed");
  });
}

function queue(key) {
  pending.add(key);
  // the soonest any pending save wants to go (the live game alone can wait longer)
  const due = Date.now() + (LIVE_KEYS.includes(key) ? LIVE_WRITE_DELAY : WRITE_DELAY);
  if (timer && timerDue <= due) return;
  if (timer) clearTimeout(timer);
  timerDue = due;
  timer = setTimeout(flush, due - Date.now());
}

export const cloudStore = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); queue(k); },
  removeItem: (k) => { mem.delete(k); queue(k); },
};

export function setCloudErrorHandler(fn) { onError = fn; }
export function isSignedIn() { return !!uid; }
// The signed-in Firebase user (for uploads), or null.
export function signedInUser() { return uid ? authUser : null; }

// Whether to open the tutorial by itself: signed in, when the player has no save yet; signed out,
// when this browser hasn't shown it before. Call markTutorialShown once it's open.
const tutorialKey = () => `carzzy${GAME}.tutorialShown`;
export function shouldShowTutorial() {
  if (authUser) return hasSave === false;
  try { return !localStorage.getItem(tutorialKey()); } catch { return false; /* storage blocked: it would open on every visit */ }
}
// Signed in, saving the profile (`save`) is what stops it from opening again. While the under-construction
// screen covers the page nobody has seen it, so this waits until that's gone.
export function markTutorialShown(save) {
  const gate = document.getElementById("uc-gate");
  if (gate && !gate.hidden) { setTimeout(() => markTutorialShown(save), 1000); return; }
  if (authUser) { save(); return; }
  try { localStorage.setItem(tutorialKey(), "1"); } catch { /* storage blocked */ }
}

// Resolves once the player's save (if any) is loaded.
export function loadCloudSave() {
  return new Promise((resolve) => {
    let first = true;
    let user0;
    try {
      if (!window.CARZZY_FIREBASE_CONFIG) throw new Error("Firebase configuration is unavailable.");
      const app = getApps().length ? getApp() : initializeApp(window.CARZZY_FIREBASE_CONFIG);
      const auth = getAuth(app);
      db = getFirestore(app);
      onAuthStateChanged(auth, async (user) => {
        const id = user && !user.isAnonymous ? user.uid : null;
        if (id) authUser = user;
        if (!first) {
          // Signed in or out while playing: start again with that player's save.
          if (id !== user0) { flush(); location.reload(); }
          return;
        }
        first = false;
        user0 = id;
        if (id) {
          try {
            const snap = await getDoc(doc(db, COLLECTION, id));
            const d = snap.exists() ? snap.data() : {};
            for (const [key, field] of Object.entries(FIELDS)) if (typeof d[field] === "string") mem.set(key, unpack(d[field]));
            uid = id;
            hasSave = snap.exists();
          } catch (err) {
            // Don't save over a save we couldn't read.
            console.error(`Could not load ${GAME} progress.`, err);
            onError("load-failed");
          }
        }
        resolve();
      });
    } catch (err) {
      console.error(err);
      resolve();
    }
  });
}

// The game can save its latest state (a season game in progress, mid-play
// included) just before the page is hidden or closed.
let beforeHide = () => {};
export function setBeforeHide(fn) { beforeHide = fn; }
function hideFlush() {
  try { beforeHide(); } catch (err) { console.error(err); }
  flush();
}
addEventListener("pagehide", hideFlush);
addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") hideFlush(); });
