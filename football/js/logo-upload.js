// Uploaded team logos for custom teams in a season.
//
// A player crops their picture to a square (ui/crop.js), which becomes a
// 512 x 512 PNG (transparent parts stay transparent). It's checked on this device by an image-safety model (nsfwjs, loaded only when
// someone uploads), then uploaded to Cloudinary with the unsigned
// "Carzzy-Apps-Football-Logos" preset. The uploader's UID goes in the image's
// context, so /api/profile/delete-photo (worker/cloudinary.js) can delete it
// when it's replaced or the season is deleted.
//
// Football saves are private (footballSaves/{uid}), so an uploaded logo is
// only ever shown to the player who uploaded it.
import { signedInUser } from "./cloud.js";
import { isUploadedLogoUrl } from "./render/logos.js";

const CLOUD_NAME = "u5bvfdsm";
const UPLOAD_PRESET = "Carzzy-Apps-Football-Logos";
const UPLOAD_TAG = "football-logo";
const MAX_BYTES = 10 * 1024 * 1024;
const SIZE = 512;
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"];

export const LOGO_UPLOAD_HELP = "PNG, JPG, WebP, GIF or AVIF, up to 10 MB. A square picture with a transparent background looks best.";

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

// ---- image safety check
let modelPromise = null;
function loadModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      await import("https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/+esm");
      const nsfwjs = await import("https://cdn.jsdelivr.net/npm/nsfwjs@4.2.1/+esm");
      return nsfwjs.load("MobileNetV2");
    })();
    modelPromise.catch(() => { modelPromise = null; });
  }
  return modelPromise;
}

// Throws if the picture looks like adult content. The check runs on the
// picture over white and over black, so transparent areas can't hide anything.
async function checkSafe(canvas) {
  let model;
  try { model = await loadModel(); } catch { throw new Error("The picture check couldn't load. Check your connection and try again."); }
  for (const back of ["#ffffff", "#000000"]) {
    const c = document.createElement("canvas");
    c.width = c.height = 224;
    const g = c.getContext("2d");
    g.fillStyle = back; g.fillRect(0, 0, 224, 224);
    g.drawImage(canvas, 0, 0, 224, 224);
    const p = Object.fromEntries((await model.classify(c)).map((x) => [x.className, x.probability]));
    if ((p.Porn || 0) > 0.3 || (p.Hentai || 0) > 0.35 || (p.Sexy || 0) > 0.5 || (p.Porn || 0) + (p.Hentai || 0) + (p.Sexy || 0) > 0.6) {
      throw new Error("That picture isn't allowed. Please upload a logo that's fine for everyone.");
    }
  }
}

// Throws if the file can't be used as a logo picture.
export function checkLogoFile(file) {
  if (!signedInUser()) throw new Error("Sign in to upload a logo.");
  if (!file || !TYPES.includes(file.type)) throw new Error(`Please choose a picture file. ${LOGO_UPLOAD_HELP}`);
  if (file.size > MAX_BYTES) throw new Error("That picture is over 10 MB.");
}

// Starts loading the picture check early (while the player crops).
export function warmUpLogoCheck() { loadModel().catch(() => {}); }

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
  await checkSafe(canvas);
  onStatus("Uploading…");
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (!blob) throw new Error("That picture couldn't be prepared.");
  const form = new FormData();
  form.append("file", blob, "logo.png");
  form.append("upload_preset", UPLOAD_PRESET);
  form.append("tags", UPLOAD_TAG);
  form.append("context", "uid=" + user.uid);
  let resp;
  try { resp = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, { method: "POST", body: form }); } catch { throw new Error("Upload failed. Check your connection and try again."); }
  if (!resp.ok) throw new Error("Upload failed. Please try again.");
  const url = (await resp.json()).secure_url;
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
