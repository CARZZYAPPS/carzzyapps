// Square crop dialog for uploaded team logos, using Cropper.js (the same
// cropper as the account page), loaded the first time it's needed.
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { prepareImage, removeBackground } from "./remove-bg.js";

// Largest side of the picture in the cropper (the logo itself is 512 x 512).
const MAX_SIDE = 2048;
const blobUrl = (canvas) => new Promise((res) => canvas.toBlob((b) => res(b ? URL.createObjectURL(b) : null), "image/png"));

const CROPPER = "https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/";
let loading = null;
function loadCropper() {
  if (window.Cropper) return Promise.resolve();
  if (!loading) {
    loading = new Promise((res, rej) => {
      document.head.appendChild(h("link", { rel: "stylesheet", href: CROPPER + "cropper.min.css" }));
      const s = h("script", { src: CROPPER + "cropper.min.js" });
      s.onload = () => res();
      s.onerror = () => { loading = null; rej(new Error("The cropper couldn't load. Check your connection and try again.")); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

// Shows the picture in a square cropper. Resolves to a size x size canvas of
// the chosen area (transparent parts stay transparent), or null if canceled.
export async function cropLogo(file, size = 512) {
  await loadCropper();
  const urls = [URL.createObjectURL(file)];
  try {
    const img = h("img", { src: urls[0], alt: "Your picture", style: { display: "block", maxWidth: "100%" } });
    const loaded = () => new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("That picture couldn't be opened. Try a PNG or JPG.")); });
    await loaded();
    // The picture as a canvas, at most MAX_SIDE across, for background removal.
    // The cropper shows that same size, so swapping pictures keeps the crop box.
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const work = document.createElement("canvas");
    work.width = Math.max(1, Math.round(img.naturalWidth * k));
    work.height = Math.max(1, Math.round(img.naturalHeight * k));
    const wg = work.getContext("2d");
    wg.imageSmoothingQuality = "high";
    wg.drawImage(img, 0, 0, work.width, work.height);
    let origUrl = urls[0];
    if (k < 1) {
      origUrl = await blobUrl(work);
      if (!origUrl) throw new Error("That picture couldn't be opened. Try a PNG or JPG.");
      urls.push(origUrl);
      img.src = origUrl;
      await loaded();
    }
    let prep = null;
    return await new Promise((resolve) => {
      let cropper = null;
      let timer = 0, run = 0;
      const done = (v) => { clearTimeout(timer); run++; window.removeEventListener("keydown", onKey, true); cropper?.destroy(); bg.remove(); resolve(v); };
      // Remove background: a toggle, how much to remove, and whether to clear gaps inside shapes too.
      const bgNote = h("div", { class: "small muted center", role: "status", style: { minHeight: "1.2em" } });
      const bgOn = h("input", { type: "checkbox", id: "crop-rmbg" });
      const bgStrength = h("input", { type: "range", min: "0", max: "100", step: "1", value: "40", disabled: true, "aria-label": "How much background to remove", style: { width: "140px" } });
      const bgInside = h("input", { type: "checkbox", id: "crop-rmbg-in", disabled: true });
      const update = () => {
        clearTimeout(timer);
        const id = ++run;
        bgStrength.disabled = bgInside.disabled = !bgOn.checked;
        timer = setTimeout(async () => {
          if (!bgOn.checked) { bgNote.textContent = ""; cropper.replace(origUrl, true); return; }
          bgNote.textContent = "Removing background…";
          await new Promise((r) => setTimeout(r, 20));
          if (id !== run) return;
          prep ||= prepareImage(work);
          const out = removeBackground(prep, +bgStrength.value, bgInside.checked);
          if (!out) { bgNote.textContent = "This picture's background is already see-through."; return; }
          const url = await blobUrl(out);
          if (id !== run || !url) { if (url) URL.revokeObjectURL(url); return; }
          urls.push(url);
          cropper.replace(url, true);
          bgNote.textContent = "Not quite right? Change the strength.";
        }, 120);
      };
      bgOn.addEventListener("change", update);
      bgStrength.addEventListener("input", update);
      bgInside.addEventListener("change", update);
      const bgControls = h("div", { class: "row", style: { justifyContent: "center", alignItems: "center", flexWrap: "wrap", gap: "6px 14px", marginTop: "10px" } },
        h("label", { for: "crop-rmbg", style: { display: "inline-flex", alignItems: "center", gap: "6px", fontWeight: 700 } }, bgOn, "Remove background"),
        h("label", { style: { display: "inline-flex", alignItems: "center", gap: "6px" }, class: "small" }, "Strength", bgStrength),
        h("label", { for: "crop-rmbg-in", class: "small", style: { display: "inline-flex", alignItems: "center", gap: "6px" } }, bgInside, "Also inside shapes"));
      const btn = (ico, label, fn) => h("button", { class: "btn small", "aria-label": label, title: label, on: { click: fn } }, icon(ico));
      const okBtn = h("button", { class: "btn primary", on: { click: () => {
        const c = cropper.getCroppedCanvas({ width: size, height: size, imageSmoothingQuality: "high" });
        done(c || null);
      } } }, icon("check"), " Use this");
      const cancelBtn = h("button", { class: "btn", on: { click: () => done(null) } }, "Cancel");
      const bg = h("div", { class: "modal-bg cropdlg", style: { position: "fixed", zIndex: "1000" }, role: "dialog", "aria-modal": "true", "aria-label": "Crop your logo" },
        h("div", { class: "modal", style: { width: "min(520px, 92vw)" } },
          h("h2", null, "Crop your logo"),
          h("p", { class: "center muted small" }, "Drag the box to choose what goes in your logo. Drag the picture or scroll to zoom."),
          h("div", { class: "cropbox" }, img),
          h("div", { class: "row", style: { justifyContent: "center", marginTop: "10px", gap: "6px" } },
            btn("plus", "Zoom in", () => cropper.zoom(0.1)),
            h("button", { class: "btn small", "aria-label": "Zoom out", title: "Zoom out", on: { click: () => cropper.zoom(-0.1) } }, h("span", { class: "ic", html: '<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M3 8h10"/></svg>' })),
            btn("replay", "Reset", () => cropper.reset())),
          bgControls, bgNote,
          h("div", { class: "choices" }, cancelBtn, okBtn)));
      const onKey = (e) => { e.stopImmediatePropagation(); if (e.code === "Escape") { e.preventDefault(); done(null); } };
      window.addEventListener("keydown", onKey, true);
      bg.addEventListener("click", (e) => { if (e.target === bg) done(null); });
      document.body.appendChild(bg);
      cropper = new window.Cropper(img, { aspectRatio: 1, viewMode: 0, autoCropArea: 1, background: true, dragMode: "move", toggleDragModeOnDblclick: false });
      okBtn.focus();
    });
  } finally {
    for (const u of urls) URL.revokeObjectURL(u);
  }
}
