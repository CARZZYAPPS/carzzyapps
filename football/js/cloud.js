// Saves the coach profile and the CFL season in Firestore under the signed-in
// player's uid (footballSaves/{uid}), not in the browser, along with the
// season game in progress (saved as it's played, mid-play included, so it can be continued but not replayed). Signed-out players
// can still play, but nothing is kept once they leave the page.
//
// progress.js reads and writes through a synchronous store, so this loads the
// player's save before the game starts and keeps a copy in memory; writes go
// to memory at once and to Firestore shortly after (batched).
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteField, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const COLLECTION = "footballSaves";
const FIELDS = { "carzzyFootball.profile.v1": "profile", "carzzyFootball.season.v1": "season", "carzzyFootball.live.v1": "live" };
const MAX_SIZE = 900000; // matches firestore.rules
const WRITE_DELAY = 1500;

const mem = new Map();
let db = null;
let uid = null;
let authUser = null;
let pending = new Set();
let timer = null;
let onError = () => {};

function flush() {
  timer = null;
  if (!db || !uid || !pending.size) return;
  const data = { updatedAt: serverTimestamp() };
  for (const key of pending) {
    const field = FIELDS[key];
    if (!field) continue;
    const v = mem.get(key);
    if (v != null && v.length > MAX_SIZE) { onError("too-big"); continue; }
    data[field] = v == null ? deleteField() : v;
  }
  pending = new Set();
  setDoc(doc(db, COLLECTION, uid), data, { merge: true }).catch((err) => {
    console.error("Could not save Football progress.", err);
    onError("failed");
  });
}

function queue(key) {
  pending.add(key);
  if (!timer) timer = setTimeout(flush, WRITE_DELAY);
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
            for (const [key, field] of Object.entries(FIELDS)) if (typeof d[field] === "string") mem.set(key, d[field]);
            uid = id;
          } catch (err) {
            // Don't save over a save we couldn't read.
            console.error("Could not load Football progress.", err);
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
