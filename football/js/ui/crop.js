// Square crop dialog for uploaded team logos, using Cropper.js (the same
// cropper as the account page), loaded the first time it's needed.
import { h } from "./dom.js";
import { icon } from "./icons.js";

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
  const src = URL.createObjectURL(file);
  try {
    const img = h("img", { src, alt: "Your picture", style: { display: "block", maxWidth: "100%" } });
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("That picture couldn't be opened. Try a PNG or JPG.")); });
    return await new Promise((resolve) => {
      let cropper = null;
      const done = (v) => { window.removeEventListener("keydown", onKey, true); cropper?.destroy(); bg.remove(); resolve(v); };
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
          h("div", { class: "choices" }, cancelBtn, okBtn)));
      const onKey = (e) => { e.stopImmediatePropagation(); if (e.code === "Escape") { e.preventDefault(); done(null); } };
      window.addEventListener("keydown", onKey, true);
      bg.addEventListener("click", (e) => { if (e.target === bg) done(null); });
      document.body.appendChild(bg);
      cropper = new window.Cropper(img, { aspectRatio: 1, viewMode: 0, autoCropArea: 1, background: true, dragMode: "move", toggleDragModeOnDblclick: false });
      okBtn.focus();
    });
  } finally {
    URL.revokeObjectURL(src);
  }
}
