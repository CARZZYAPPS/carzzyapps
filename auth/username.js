// Shared username helpers for the /auth pages (sign-up, Google sign-in,
// choose-username). Usernames live in Firestore at usernames/{uid}; see the
// usernames rules in /firestore.rules.
//
// Must use the same Firebase SDK version as the pages that import it, so the
// app/auth objects they pass in come from the same SDK copy.

import {
  getFirestore, doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, limit, runTransaction
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { syncLeaderboards } from "/auth/leaderboards.js?v=1";
import { isInappropriate } from "/auth/name-filter.js?v=1";

export const USERNAME_MAX = 20;

// Returns an error message, or "" if the username is fine.
export function validateUsername(username) {
  if (!username) return "Please choose a username.";
  if (username.length > USERNAME_MAX) return `Username must be ${USERNAME_MAX} characters or fewer.`;
  if (username.includes("/")) return "Username can't contain a slash (/).";
  // The same word filter as Carzzy Football team names (/auth/name-filter.js).
  if (isInappropriate(username)) return "That username isn't allowed. Please pick something else.";
  return "";
}

// The user's saved username, or null if they haven't chosen one yet.
export async function findUsername(app, uid) {
  return (await getProfile(app, uid)).username;
}

// { username, useGooglePhoto, uploadedPhotoURL } from the user's record.
// username is null if they haven't chosen one; useGooglePhoto is false unless
// they turned it on; uploadedPhotoURL is the picture they uploaded ("" for
// none), kept so it comes back when they stop using their Google photo;
// originalPhotoURL is the full-size image it was cropped from ("" if none), so
// they can crop it again without uploading it again.
export async function getProfile(app, uid) {
  const db = getFirestore(app);
  const snap = await getDoc(doc(db, "usernames", uid));
  if (snap.exists()) {
    const data = snap.data();
    if (typeof data.username === "string" && data.username.trim()) {
      return {
        username: data.username,
        useGooglePhoto: data.useGooglePhoto === true,
        uploadedPhotoURL: typeof data.uploadedPhotoURL === "string" ? data.uploadedPhotoURL : "",
        originalPhotoURL: typeof data.originalPhotoURL === "string" ? data.originalPhotoURL : ""
      };
    }
  }

  // Older accounts stored the username under a doc named after the username.
  const legacy = await getDocs(query(collection(db, "usernames"), where("uid", "==", uid), limit(1)));
  let legacyName = null;
  legacy.forEach((d) => {
    const n = d.data().username;
    if (typeof n === "string" && n.trim()) legacyName = n;
  });
  return { username: legacyName, useGooglePhoto: false, uploadedPhotoURL: "", originalPhotoURL: "" };
}

// Saves the picture the person uploaded ("" for none) in usernames/{uid}, so
// it can be put back after they stop using their Google photo, and the
// full-size image it was cropped from. Older accounts without a
// usernames/{uid} record can't save them: never throws.
export async function setUploadedPhoto(app, uid, url, originalUrl) {
  try {
    await updateDoc(doc(getFirestore(app), "usernames", uid), { uploadedPhotoURL: url || "", originalPhotoURL: originalUrl || "" });
  } catch (e) {
    console.warn("Could not save the uploaded picture.", e);
  }
}

// Saves whether a Google user's Google photo is their profile picture.
export async function setUseGooglePhoto(app, user, username, useGooglePhoto) {
  const db = getFirestore(app);
  await setDoc(doc(db, "usernames", user.uid), {
    uid: user.uid,
    guest: false,
    username: username,
    usernameLower: username.toLowerCase(),
    useGooglePhoto: !!useGooglePhoto
  }, { merge: true });
}

// Copies the person's profile picture (user.photoURL, or "" for none) to
// photoURL in their public usernames/{uid} record, so leaderboards can show
// it. A Google photo only counts if they chose it (useGooglePhoto). Does
// nothing for older accounts without a usernames/{uid} record, and never
// throws: a missing picture on a leaderboard isn't worth an error.
export async function publishProfilePhoto(app, user, useGooglePhoto = false) {
  if (!user || user.isAnonymous) return;
  try {
    const google = user.providerData.find((p) => p.providerId === "google.com");
    let photo = user.photoURL || "";
    if (google && photo === google.photoURL && !useGooglePhoto) photo = "";
    if (!/^https:\/\/[^\s"<>]+$/.test(photo) || photo.length > 2048) photo = "";
    const db = getFirestore(app);
    const ref = doc(db, "usernames", user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists() || (snap.data().photoURL || "") === photo) return;
    await updateDoc(ref, { photoURL: photo });
    await syncLeaderboards(user);
  } catch (e) {
    console.warn("Could not publish the profile picture.", e);
  }
}

// Saves the username for this user. Throws an error with code
// "already-exists" if someone else has it.
export async function claimUsername(app, user, username) {
  const db = getFirestore(app);
  const lowercaseUsername = username.toLowerCase();

  const taken = await getDocs(query(collection(db, "usernames"), where("usernameLower", "==", lowercaseUsername)));
  let isTaken = false;
  taken.forEach((docSnap) => {
    if (docSnap.data().uid !== user.uid) isTaken = true;
  });
  if (isTaken) {
    const e = new Error("taken"); e.code = "already-exists"; throw e;
  }

  const ref = doc(db, "usernames", user.uid);
  await runTransaction(db, async (tx) => {
    // merge keeps other settings (like useGooglePhoto) when the name changes.
    tx.set(ref, {
      uid: user.uid,
      guest: false,
      username: username,
      usernameLower: lowercaseUsername
    }, { merge: true });
  });
  await syncLeaderboards(user);   // show the new name there too
}
