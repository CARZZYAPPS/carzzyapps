// Image attachments for the contact form.
// People can add images with the + button under the message, by dropping them
// on the message box or by pasting into it. Each image uploads to Cloudinary
// right away; the links go in the hidden "Images" field, so Formcarry's email
// includes them, and firebase-contact.js saves them as the submission's
// `images` list. The admin site deletes them from Cloudinary when a
// submission is deleted (only images tagged "contact-us").

const CLOUD_NAME = "u5bvfdsm";
const UPLOAD_PRESET = "Carzzy-Apps-Profile-Pictures";
const UPLOAD_TAG = "contact-us";
const MAX_IMAGES = 5;
const MAX_BYTES = 10 * 1024 * 1024;

const form = document.querySelector("form");
const composer = document.getElementById("composer");
const textBox = document.getElementById("textbox");
const fileInput = document.getElementById("image-input");
const addButton = document.getElementById("add-images");
const thumbs = document.getElementById("thumbs");
const errorBox = document.getElementById("image-error");
const field = document.getElementById("images-field");
const submitButton = form.querySelector("button[type=submit]");
const submitLabel = submitButton.textContent;

const items = [];
let nextId = 0;
let sendWhenReady = false;

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = !message;
}

function syncField() {
  const urls = items.filter((item) => item.status === "done").map((item) => item.url);
  field.value = urls.join("\n");
  // A disabled field isn't sent, so messages without images don't get an empty "Images" line.
  field.disabled = urls.length === 0;
  addButton.disabled = items.length >= MAX_IMAGES;
}

function render(item) {
  item.el.className = `thumb is-${item.status}`;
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
  xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`);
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
      console.error("Image upload failed", xhr.status, response);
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
    showError("Some images didn't upload. Retry or remove them.");
  }
  maybeSend();
}

// After "Send" was pressed while images were uploading: send once they're done.
function maybeSend() {
  if (!sendWhenReady || items.some((i) => i.status === "uploading")) return;
  sendWhenReady = false;
  submitButton.disabled = false;
  submitButton.textContent = submitLabel;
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

function addFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;
  const problems = [];

  for (const file of files) {
    if (!file.type.startsWith("image/")) {
      problems.push(`${file.name || "That file"} isn't an image.`);
      continue;
    }
    if (file.size > MAX_BYTES) {
      problems.push(`${file.name || "An image"} is over 10 MB.`);
      continue;
    }
    if (items.length >= MAX_IMAGES) {
      problems.push(`You can add up to ${MAX_IMAGES} images.`);
      break;
    }

    const item = { id: nextId++, file, status: "uploading", progress: 0, url: "", xhr: null };
    item.preview = URL.createObjectURL(file);
    item.el = document.createElement("li");
    item.el.innerHTML = `
      <img alt="">
      <span class="thumb-status"></span>
      <button type="button" class="thumb-remove" aria-label="Remove image">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>`;
    item.el.querySelector("img").src = item.preview;
    item.el.querySelector("img").alt = file.name || "Pasted image";
    item.el.querySelector(".thumb-remove").addEventListener("click", () => remove(item));
    item.el.querySelector(".thumb-status").addEventListener("click", (event) => {
      if (event.target.closest(".thumb-retry")) { showError(""); upload(item); }
    });
    thumbs.append(item.el);
    items.push(item);
    upload(item);
  }

  syncField();
  showError(problems.join(" "));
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
// Dropping an image elsewhere on the page shouldn't navigate away from the form.
window.addEventListener("dragover", (event) => { if (hasFiles(event)) event.preventDefault(); });
window.addEventListener("drop", (event) => { if (hasFiles(event)) event.preventDefault(); });

// Paste into the message box. Pasting text still works as normal.
textBox.addEventListener("paste", (event) => {
  const files = Array.from(event.clipboardData?.files || []).filter((file) => file.type.startsWith("image/"));
  if (files.length === 0) return;
  event.preventDefault();
  addFiles(files);
});

// Hold the submission until uploads finish. This runs before firebase-contact.js's
// submit handler (capture phase on document), so neither Firebase nor Formcarry
// gets a message with images missing.
document.addEventListener("submit", (event) => {
  if (event.target !== form) return;
  const failed = items.some((item) => item.status === "error");
  const uploading = items.some((item) => item.status === "uploading");
  if (!failed && !uploading) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  if (failed) {
    showError("Some images didn't upload. Retry or remove them before sending.");
    return;
  }
  if (!form.reportValidity()) return;
  sendWhenReady = true;
  submitButton.disabled = true;
  submitButton.textContent = "Uploading images…";
}, true);

syncField();
