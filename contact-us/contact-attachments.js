// Image and video attachments for the contact form.
// People can add files with the + button under the message, by dropping them
// on the message box or by pasting into it. Only the types below are
// accepted; anything else is turned away with a message saying what is.
// Each file uploads to Cloudinary right away; the links go in the hidden
// "Attachments" field, so Formcarry's email includes them, and
// send-message.js saves them as the submission's `images` list (the name the
// Firestore rules and admin site use, for videos too). The admin site deletes
// them from Cloudinary when a submission is deleted (only files tagged
// "contact-us").

import { setBusy } from "./submit-state.js";

const CLOUD_NAME = "u5bvfdsm";
// Unsigned preset for contact attachments (allowed formats are set on it in Cloudinary).
const UPLOAD_PRESET = "Carzzy-Apps-Contact-Form-Pics-Vids";
const UPLOAD_TAG = "contact-us";
const MAX_FILES = 5;
const MB = 1024 * 1024;

// Cloudinary's free plan takes images up to 10 MB and videos up to 100 MB.
const KINDS = {
  image: {
    maxBytes: 10 * MB,
    types: {
      "image/jpeg": "JPG", "image/png": "PNG", "image/gif": "GIF", "image/webp": "WebP",
      "image/heic": "HEIC", "image/heif": "HEIC", "image/avif": "AVIF"
    },
    extensions: { jpg: "JPG", jpeg: "JPG", png: "PNG", gif: "GIF", webp: "WebP", heic: "HEIC", heif: "HEIC", avif: "AVIF" }
  },
  video: {
    maxBytes: 100 * MB,
    types: { "video/mp4": "MP4", "video/quicktime": "MOV", "video/webm": "WebM", "video/x-m4v": "MP4" },
    extensions: { mp4: "MP4", m4v: "MP4", mov: "MOV", webm: "WebM" }
  }
};
// What to tell someone whose file was turned away, by the kind of file it is.
const SUPPORTED = {
  image: "Supported images are JPG, PNG, GIF, WebP, HEIC and AVIF, up to 10 MB.",
  video: "Supported videos are MP4, MOV and WebM, up to 100 MB.",
  other: "You can only attach images and videos."
};
const TOO_BIG = {
  image: "Images can be up to 10 MB.",
  video: "Videos can be up to 100 MB."
};
const OTHER_IMAGE_EXTENSIONS = ["bmp", "tif", "tiff", "svg", "ico", "jfif", "raw", "cr2", "nef", "dng", "psd"];
const OTHER_VIDEO_EXTENSIONS = ["avi", "mkv", "wmv", "flv", "3gp", "mpg", "mpeg", "ogv", "m2ts", "mts"];

// For an unsupported file: is it some other image or video format, or neither?
function categoryOf(file) {
  const extension = (file.name || "").split(".").pop().toLowerCase();
  if (file.type.startsWith("image/") || OTHER_IMAGE_EXTENSIONS.includes(extension)) return "image";
  if (file.type.startsWith("video/") || OTHER_VIDEO_EXTENSIONS.includes(extension)) return "video";
  return "other";
}

const listNames = (names) => names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const form = document.querySelector("form");
const composer = document.getElementById("composer");
const textBox = document.getElementById("textbox");
const fileInput = document.getElementById("attachment-input");
const addButton = document.getElementById("add-attachments");
const thumbs = document.getElementById("thumbs");
const errorBox = document.getElementById("attachment-error");
const field = document.getElementById("attachments-field");

const items = [];
let sendWhenReady = false;

// "image", "video" or null. Uses the file's type, or its extension when the
// browser doesn't know the type (common for HEIC and MOV on Windows).
function kindOf(file) {
  const extension = (file.name || "").split(".").pop().toLowerCase();
  const typeUnknown = !file.type || file.type === "application/octet-stream";
  for (const [kind, spec] of Object.entries(KINDS)) {
    if (spec.types[file.type] || (typeUnknown && spec.extensions[extension])) return kind;
  }
  return null;
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = !message;
}

function syncField() {
  const urls = items.filter((item) => item.status === "done").map((item) => item.url);
  field.value = urls.join("\n");
  // A disabled field isn't sent, so messages without attachments don't get an empty line.
  field.disabled = urls.length === 0;
  addButton.disabled = items.length >= MAX_FILES;
}

function render(item) {
  item.el.className = `thumb is-${item.status} is-${item.kind}`;
  const status = item.el.querySelector(".thumb-status");
  if (item.status === "uploading") {
    status.innerHTML = `<span class="thumb-progress"><span style="width:${item.progress}%"></span></span>`;
  } else if (item.status === "error") {
    status.innerHTML = '<button type="button" class="thumb-retry">Retry</button>';
  } else {
    status.innerHTML = "";
  }
}

function upload(item) {
  item.status = "uploading";
  item.progress = 0;
  render(item);

  const data = new FormData();
  data.append("file", item.file);
  data.append("upload_preset", UPLOAD_PRESET);
  data.append("tags", UPLOAD_TAG);

  const xhr = new XMLHttpRequest();
  item.xhr = xhr;
  xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${item.kind}/upload`);
  xhr.upload.addEventListener("progress", (event) => {
    if (!event.lengthComputable) return;
    item.progress = Math.round((event.loaded / event.total) * 100);
    const bar = item.el.querySelector(".thumb-progress span");
    if (bar) bar.style.width = `${item.progress}%`;
  });
  xhr.addEventListener("load", () => {
    let response = null;
    try { response = JSON.parse(xhr.responseText); } catch { /* handled below */ }
    if (xhr.status >= 200 && xhr.status < 300 && response?.secure_url) {
      item.status = "done";
      item.url = response.secure_url;
    } else {
      console.error("Upload failed", xhr.status, response);
      item.status = "error";
    }
    finish(item);
  });
  xhr.addEventListener("error", () => { item.status = "error"; finish(item); });
  xhr.send(data);
}

function finish(item) {
  item.xhr = null;
  render(item);
  syncField();
  if (items.some((i) => i.status === "error")) {
    showError("Some files didn't upload. Retry or remove them.");
  }
  maybeSend();
}

// After "Send" was pressed while files were uploading: send once they're done.
function maybeSend() {
  if (!sendWhenReady || items.some((i) => i.status === "uploading")) return;
  sendWhenReady = false;
  setBusy("attachments", null);
  if (!items.some((i) => i.status === "error")) form.requestSubmit();
}

function remove(item) {
  item.xhr?.abort();
  URL.revokeObjectURL(item.preview);
  item.el.remove();
  items.splice(items.indexOf(item), 1);
  syncField();
  if (!items.some((i) => i.status === "error")) showError("");
  maybeSend();
}

function preview(item) {
  if (item.kind === "image") {
    const img = document.createElement("img");
    img.src = item.preview;
    img.alt = item.file.name || "Pasted image";
    // Most browsers can't show HEIC; show its type instead of a broken image.
    img.addEventListener("error", () => {
      const label = document.createElement("span");
      label.className = "thumb-file";
      label.textContent = (item.file.name || "").split(".").pop().toUpperCase().slice(0, 5) || "IMAGE";
      label.title = item.file.name || "";
      img.replaceWith(label);
    });
    return img;
  }
  const video = document.createElement("video");
  // "#t=0.1" makes Safari show the first frame instead of a blank box.
  video.src = `${item.preview}#t=0.1`;
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.setAttribute("aria-label", item.file.name || "Video");
  return video;
}

function addFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;
  const unsupported = { image: [], video: [], other: [] };
  const tooBig = { image: [], video: [] };
  const problems = [];

  for (const file of files) {
    const kind = kindOf(file);
    const name = file.name || (kind === "video" ? "That video" : "That file");
    if (!kind) {
      unsupported[categoryOf(file)].push(file.name || "That file");
      continue;
    }
    if (file.size > KINDS[kind].maxBytes) {
      tooBig[kind].push(name);
      continue;
    }
    if (items.length >= MAX_FILES) {
      problems.push(`You can attach up to ${MAX_FILES} files.`);
      break;
    }

    const item = { kind, file, status: "uploading", progress: 0, url: "", xhr: null };
    item.preview = URL.createObjectURL(file);
    item.el = document.createElement("li");
    item.el.append(preview(item));
    item.el.insertAdjacentHTML("beforeend", `
      ${kind === "video" ? '<span class="thumb-play" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>' : ""}
      <span class="thumb-status"></span>
      <button type="button" class="thumb-remove" aria-label="Remove ${kind}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>`);
    item.el.querySelector(".thumb-remove").addEventListener("click", () => remove(item));
    item.el.querySelector(".thumb-status").addEventListener("click", (event) => {
      if (event.target.closest(".thumb-retry")) { showError(""); upload(item); }
    });
    thumbs.append(item.el);
    items.push(item);
    upload(item);
  }

  // One sentence per kind of problem, each saying what's allowed for that kind of file.
  const messages = [];
  for (const category of ["image", "video", "other"]) {
    const names = unsupported[category];
    if (names.length) messages.push(`${listNames(names)} can't be attached. ${SUPPORTED[category]}`);
  }
  for (const kind of ["image", "video"]) {
    const names = tooBig[kind];
    if (names.length) messages.push(`${listNames(names)} ${names.length === 1 ? "is" : "are"} too large. ${TOO_BIG[kind]}`);
  }
  problems.unshift(...messages);
  syncField();
  showError(problems.join(" "));
}

// Removes every attachment (after a message is sent).
export function clearAttachments() {
  for (const item of [...items]) remove(item);
  showError("");
}

// Button
addButton.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  addFiles(fileInput.files);
  fileInput.value = "";
});

// Drag and drop onto the message box.
const hasFiles = (event) => Array.from(event.dataTransfer?.types || []).includes("Files");
let dragDepth = 0;

composer.addEventListener("dragenter", (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth++;
  composer.classList.add("is-dragging");
});
composer.addEventListener("dragover", (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
});
composer.addEventListener("dragleave", (event) => {
  if (!hasFiles(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) composer.classList.remove("is-dragging");
});
composer.addEventListener("drop", (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  composer.classList.remove("is-dragging");
  addFiles(event.dataTransfer.files);
});
// Dropping a file elsewhere on the page shouldn't navigate away from the form.
window.addEventListener("dragover", (event) => { if (hasFiles(event)) event.preventDefault(); });
window.addEventListener("drop", (event) => { if (hasFiles(event)) event.preventDefault(); });

// Paste into the message box. Pasting text still works as normal; pasted
// files go through the same checks as the button.
textBox.addEventListener("paste", (event) => {
  const files = Array.from(event.clipboardData?.files || []);
  if (files.length === 0) return;
  event.preventDefault();
  addFiles(files);
});

// Hold the submission until uploads finish. This runs before send-message.js's
// submit handler (capture phase on document), so neither Firebase nor Formcarry
// gets a message with files missing.
document.addEventListener("submit", (event) => {
  if (event.target !== form) return;
  const failed = items.some((item) => item.status === "error");
  const uploading = items.some((item) => item.status === "uploading");
  if (!failed && !uploading) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  if (failed) {
    showError("Some files didn't upload. Retry or remove them before sending.");
    return;
  }
  if (!form.reportValidity()) return;
  sendWhenReady = true;
  setBusy("attachments", "Uploading files…");
}, true);

syncField();
