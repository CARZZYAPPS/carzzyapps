// Keeps the player's garage: in Firestore (raceSaves/{uid}) when signed in, in this browser when not. What was played signed out is
// added to the account at the next sign-in. Saving to the account is Football's cloud.js.
import { cloudStore, configureCloud, isSignedIn, loadCloudSave, setBeforeHide, setCloudErrorHandler } from "../../sports/football/js/cloud.js";
import { joinProfiles, readProfile } from "./engine/profile.js";

const KEY = "carzzyRace.profile.v1", GUEST = "carzzyRace.guest.v1", SETTINGS = "carzzyRace.settings.v1";
let failed = false;     // signed in, but the save couldn't be read: don't save over it

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
const local = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* storage blocked */ } } };

// onProblem: called with "load-failed", "failed" or "too-big".
export async function loadProfile(onProblem) {
  configureCloud({ game: "Race", collection: "raceSaves", fields: { [KEY]: "profile" }, liveKeys: [] });
  setCloudErrorHandler((why) => { if (why === "load-failed") failed = true; onProblem(why); });
  await loadCloudSave();
  if (failed) return readProfile(null);
  const guest = parse(local.get(GUEST));
  if (!isSignedIn()) return readProfile(guest);
  let mine = readProfile(parse(cloudStore.getItem(KEY)));
  if (guest?.races || guest?.earned) { mine = joinProfiles(mine, readProfile(guest)); saveProfile(mine); }
  local.set(GUEST, null);
  return mine;
}
export function saveProfile(p) {
  if (failed) return;
  if (isSignedIn()) cloudStore.setItem(KEY, JSON.stringify(p)); else local.set(GUEST, JSON.stringify(p));
}
export const canSave = () => !failed;
export { isSignedIn, setBeforeHide };

// Settings belong to the device, not the account.
export function loadSettings() {
  const phone = matchMedia("(pointer: coarse)").matches, s = { quality: phone || (navigator.deviceMemory || 8) < 4 ? "low" : "high", volume: 70, view: "chase", autoGas: true, mouse: true, touchSteer: "buttons", ...parse(local.get(SETTINGS)) };
  if (!["high", "low"].includes(s.quality)) s.quality = "high";
  if (!["buttons", "slide", "tilt"].includes(s.touchSteer)) s.touchSteer = "buttons";
  s.volume = Math.max(0, Math.min(100, Number(s.volume) || 0));
  return s;
}
export const saveSettings = (s) => local.set(SETTINGS, JSON.stringify(s));
