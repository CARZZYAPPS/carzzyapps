// Uploaded team logos for custom teams (in a season, or saved for quick games).
//
// A player crops their picture to a square (ui/crop.js), which becomes a
// 512 x 512 PNG (transparent parts stay transparent). It's sent to
// the Worker (worker/picture-check.js), which checks it for adult, hateful or rude
// content and words, then uploads it to Cloudinary with the uploader's UID, so
// /api/profile/delete-photo (worker/cloudinary.js) can delete it when it's
// replaced or the season is deleted.
//
// Football saves are private (footballSaves/{uid}). An uploaded logo is shown
// to the player who uploaded it, and to their opponent when they play the
// team online (see custom-teams.js).

import { signedInUser } from "./cloud.js";
import { isUploadedLogoUrl } from "./render/logos.js";

const MAX_BYTES = 10 * 1024 * 1024;
const SIZE = 512;
const TYPES = ["image/png", "image/jpeg", "image/webp"];

export const LOGO_UPLOAD_HELP = "PNG, JPG or WebP, up to 10 MB. A square picture looks best; you can remove its background before it uploads.";

export { isUploadedLogoUrl };

export function canUploadLogos() { return !!signedInUser(); }

// The picture fitted into a square canvas.
async function fitToSquare(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error("That picture couldn't be opened. Try a PNG or JPG."); }
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const g = c.getContext("2d");
  const k = Math.min(SIZE / bitmap.width, SIZE / bitmap.height);
  const w = Math.round(bitmap.width * k), hgt = Math.round(bitmap.height * k);
  g.imageSmoothingQuality = "high";
  g.drawImage(bitmap, (SIZE - w) / 2, (SIZE - hgt) / 2, w, hgt);
  bitmap.close();
  return c;
}

// The picture over white and over black, side by side, for the server's check
// (so transparent areas can't hide anything).
function checkImage(canvas) {
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 512, 512);
  g.fillStyle = "#000000"; g.fillRect(512, 0, 512, 512);
  g.drawImage(canvas, 0, 0, 512, 512);
  g.drawImage(canvas, 512, 0, 512, 512);
  return new Promise((res) => c.toBlob(res, "image/jpeg", 0.9));
}

// Throws if the file can't be used as a logo picture.
export function checkLogoFile(file) {
  if (!signedInUser()) throw new Error("Sign in to upload a logo.");
  if (!file || !TYPES.includes(file.type)) throw new Error(`Please choose a picture file. ${LOGO_UPLOAD_HELP}`);
  if (file.size > MAX_BYTES) throw new Error("That picture is over 10 MB.");
}

// Checks and uploads a logo: a File (fitted into a square) or an already
// cropped square canvas. Resolves to its Cloudinary URL. onStatus(text) reports progress.
export async function uploadLogo(source, onStatus = () => {}) {
  const user = signedInUser();
  if (!user) throw new Error("Sign in to upload a logo.");
  let canvas = source;
  if (!(source instanceof HTMLCanvasElement)) {
    checkLogoFile(source);
    onStatus("Preparing picture…");
    canvas = await fitToSquare(source);
  } else if (source.width !== SIZE || source.height !== SIZE) {
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    c.getContext("2d").drawImage(source, 0, 0, SIZE, SIZE);
    canvas = c;
  }
  onStatus("Checking picture…");
  const [blob, check] = await Promise.all([new Promise((res) => canvas.toBlob(res, "image/png")), checkImage(canvas)]);
  if (!blob || !check) throw new Error("That picture couldn't be prepared.");
  let idToken;
  try { idToken = await user.getIdToken(); } catch { throw new Error("Sign in again to upload a logo."); }
  const form = new FormData();
  form.append("idToken", idToken);
  form.append("logo", blob, "logo.png");
  form.append("check", check, "check.jpg");
  let resp;
  try { resp = await fetch("/api/football/logo", { method: "POST", body: form }); } catch { throw new Error("Upload failed. Check your connection and try again."); }
  const data = await resp.json().catch(() => ({}));
  if (data.error === "not-allowed") throw new Error("That picture isn't allowed. Please upload a logo that's fine for everyone, with no rude words or hateful symbols.");
  if (data.error === "check-failed") throw new Error("The picture check isn't working right now. Please try again in a moment.");
  if (!resp.ok) { console.warn("Logo upload failed", resp.status, data); throw new Error("Upload failed. Please try again."); }
  const url = data.url;
  if (!isUploadedLogoUrl(url)) throw new Error("Upload failed. Please try again.");
  return url;
}

// Deletes uploaded logos from Cloudinary. Never throws.
export async function deleteLogos(...urls) {
  const user = signedInUser();
  const list = [...new Set(urls.filter(isUploadedLogoUrl))];
  if (!user || !list.length) return;
  let idToken;
  try { idToken = await user.getIdToken(); } catch { return; }
  for (const url of list) {
    try {
      const res = await fetch("/api/profile/delete-photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken, url }) });
      if (!res.ok) console.warn("Could not delete an uploaded logo.", res.status);
    } catch (err) { console.warn("Could not delete an uploaded logo.", err); }
  }
}

// The uploaded logo URL in a team look, if any.
export const uploadedLogoOf = (team) => (team && team.logo && team.logo.emblem === "upload" && isUploadedLogoUrl(team.logo.url) ? team.logo.url : null);
