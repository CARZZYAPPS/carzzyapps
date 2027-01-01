// The custom team editor (name, colors, badge) and team logos as images. Football and Hockey both use it.
import { h, mount, clear, toast, seg } from "./dom.js";
import { icon } from "./icons.js";
import { makeLogoDataURL } from "../render/textures.js";
import { SHAPES, EMBLEMS, logoOf, logoImageReady, loadLogoImage } from "../render/logos.js";
import { uploadLogo, deleteLogos, canUploadLogos, uploadedLogoOf, checkLogoFile, LOGO_UPLOAD_HELP } from "../logo-upload.js";
import { cropLogo } from "./crop.js";
import { validateTeamIdentity, tidyName, LIMITS } from "../engine/names.js";

const logoCache = new Map();
export function logo(team, size = 96) {
  const t = team.abbr ? team : { ...team, abbr: team.id };
  const L0 = logoOf(t);
  const src = () => {
    const k = JSON.stringify([t.id, t.abbr, t.city, t.name, t.primary, t.secondary, t.accent, L0, L0.url ? logoImageReady(L0.url) : 0, size]);
    if (!logoCache.has(k)) logoCache.set(k, makeLogoDataURL(t, size));
    return logoCache.get(k);
  };
  const img = h("img", { src: src(), width: size, height: size, alt: t.abbr });
  // a picture logo may still be on its way (the main menu is drawn right away): put it in when it's here
  if (L0.url && !logoImageReady(L0.url)) loadLogoImage(L0.url).then((ok) => { if (ok) img.src = src(); });
  return img;
}

// Team colors offered in the team editor.
const PALETTE = [
  "#111111", "#3d4249", "#8a9099", "#f2f2f2", "#7a1f2b", "#b5121b", "#e8641e", "#f28c28", "#d4af37", "#fbd14b",
  "#1f5f3a", "#2e8b57", "#6cc04a", "#00838f", "#2fb7c9", "#1d6fb8", "#1b2a4a", "#4b2a7b", "#7a4fd6", "#c2185b",
  "#ff7b5c", "#4e3220", "#a9743c", "#e9d8b4",
];

// scr: the menu screens object it's shown on (root, audio, keyHandler).
// opts: { title, team, others (teams it can't share a name with), original, save(identity), reset(), back(), shownOn, inUse(url) }
// inUse: says if an uploaded logo this team no longer has is still used somewhere else, so it isn't deleted.
export function teamEditScreen(scr, opts) {
  const t = opts.team;
  const cur = { city: t.city, name: t.name, abbr: t.abbr || t.id, primary: t.primary, secondary: t.secondary, accent: t.accent, logo: { ...logoOf(t) } };
  const pal = [...new Set([...PALETTE, t.primary, t.secondary, t.accent].filter((c) => /^#[0-9a-f]{6}$/i.test(c || "")))];
  const look = () => ({ ...cur, id: t.id, abbr: cur.abbr || t.id });
  const preview = h("div", { class: "center" });
  const previewName = h("div", { style: { fontWeight: 800, fontSize: "20px", marginTop: "6px" } });
  const err = h("div", { class: "small red", role: "alert", style: { minHeight: "1.2em" } });
  const emblemGrid = h("div", { class: "emblems" });
  // Logos uploaded while this editor is open; the ones not kept are deleted when it closes.
  const oldUpload = uploadedLogoOf(t);
  const uploads = [];
  const close = (kept) => { deleteLogos(...uploads.filter((u) => u !== kept)); opts.back(); };
  const upStatus = h("div", { class: "small", role: "status", style: { minHeight: "1.2em" } });
  const fileIn = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", style: { display: "none" } });
  let busy = false;
  const upBtn = h("button", { class: "btn", disabled: !canUploadLogos(), on: { click: () => fileIn.click() } }, icon("up"), " Upload a logo");
  const useFile = async (file) => {
    if (!file || busy) return;
    busy = true; upBtn.disabled = true; err.textContent = "";
    try {
      checkLogoFile(file);
      upStatus.textContent = "Opening cropper…";
      const cropped = await cropLogo(file);
      if (!cropped) { upStatus.textContent = ""; return; }
      const url = await uploadLogo(cropped, (m) => { upStatus.textContent = m; });
      uploads.push(url);
      upStatus.textContent = "Loading…";
      await loadLogoImage(url);
      cur.logo = { shape: cur.logo.emblem === "upload" ? cur.logo.shape : "none", emblem: "upload", url };
      upStatus.textContent = "Uploaded! Save to use it.";
      scr.audio.ui("confirm");
      renderPreview();
    } catch (e) {
      upStatus.textContent = "";
      err.textContent = e.message || "Upload failed. Please try again.";
      scr.audio.ui("back");
    } finally {
      busy = false; upBtn.disabled = !canUploadLogos();
    }
  };
  fileIn.addEventListener("change", () => { const file = fileIn.files[0]; fileIn.value = ""; useFile(file); });
  // Pictures can also be dragged onto the Badge box.
  const dropZone = (el) => {
    if (!canUploadLogos()) return el;
    el.addEventListener("dragover", (e) => { if (!busy && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); el.style.outline = "2px dashed #ffd23f"; } });
    el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.style.outline = ""; });
    el.addEventListener("drop", (e) => { e.preventDefault(); el.style.outline = ""; useFile(e.dataTransfer.files[0]); });
    return el;
  };
  const renderPreview = () => {
    mount(preview, logo(look(), 150));
    previewName.textContent = `${tidyName(cur.city) || "City"} ${tidyName(cur.name) || "Team"}`;
    clear(emblemGrid);
    const lastUpload = cur.logo.url || uploads[uploads.length - 1] || oldUpload;
    if (lastUpload) {
      const on = cur.logo.emblem === "upload";
      emblemGrid.appendChild(h("button", { class: `emb${on ? " on" : ""}`, title: "Your logo", "aria-label": "Your uploaded logo", "aria-pressed": on ? "true" : "false", on: { click: () => { cur.logo = { shape: cur.logo.shape, emblem: "upload", url: lastUpload }; scr.audio.ui("click"); renderPreview(); } } },
        logo({ ...look(), logo: { shape: cur.logo.shape, emblem: "upload", url: lastUpload } }, 54), h("span", { class: "small" }, "Your logo")));
    }
    for (const e of EMBLEMS) {
      const b = h("button", { class: `emb${cur.logo.emblem === e.id ? " on" : ""}`, title: e.name, "aria-label": e.name, "aria-pressed": cur.logo.emblem === e.id ? "true" : "false", on: { click: () => { cur.logo = { shape: cur.logo.shape, emblem: e.id }; scr.audio.ui("click"); renderPreview(); } } },
        logo({ ...look(), logo: { shape: cur.logo.shape, emblem: e.id } }, 54), h("span", { class: "small" }, e.name));
      emblemGrid.appendChild(b);
    }
  };
  const text = (key, label, max, transform) => {
    const inp = h("input", { type: "text", value: cur[key] || "", maxlength: String(max), "aria-label": label, autocomplete: "off", spellcheck: "false", style: { width: "220px" } });
    inp.addEventListener("input", () => {
      if (transform) { const v = transform(inp.value); if (v !== inp.value) inp.value = v; }
      cur[key] = key === "abbr" ? inp.value : inp.value.replace(/\s+/g, " ").trim();
      err.textContent = "";
      renderPreview();
    });
    return h("div", { class: "opt" }, h("label", null, label), inp);
  };
  const swatches = (key, label) => {
    const wrap = h("div", { class: "swatches", role: "radiogroup", "aria-label": label });
    const render = () => {
      clear(wrap);
      for (const c of pal) {
        wrap.appendChild(h("button", { class: `sw${cur[key] === c ? " on" : ""}`, role: "radio", "aria-checked": cur[key] === c ? "true" : "false", "aria-label": `${label} ${c}`, title: c, style: { background: c },
          on: { click: () => { cur[key] = c; scr.audio.ui("click"); render(); renderPreview(); } } }));
      }
      // any color: the browser's color picker, shown as one more swatch
      const own = !pal.includes(cur[key]);
      const face = h("span", { class: `sw pick${own ? " on" : ""}`, "aria-hidden": "true", style: own ? { background: cur[key] } : {} }, own ? null : icon("plus"));
      const input = h("input", { type: "color", value: cur[key], title: "Pick any color", "aria-label": `${label}: pick any color` });
      input.addEventListener("input", () => {
        cur[key] = input.value.toLowerCase();
        for (const b of wrap.querySelectorAll("button.sw")) { b.classList.remove("on"); b.setAttribute("aria-checked", "false"); }
        face.classList.add("on"); face.style.background = cur[key]; clear(face);
        renderPreview();
      });
      input.addEventListener("change", () => { scr.audio.ui("click"); render(); });
      wrap.appendChild(h("label", { class: "swpick" }, face, input));
    };
    render();
    return h("div", { class: "opt" }, h("label", null, label), wrap);
  };
  const save = () => {
    const ident = { ...cur, city: tidyName(cur.city), name: tidyName(cur.name), abbr: (cur.abbr || "").toUpperCase(), logo: { ...cur.logo } };
    const msg = validateTeamIdentity(ident, opts.others || []);
    if (msg) { err.textContent = msg; scr.audio.ui("back"); return; }
    if (busy) { err.textContent = "Wait for the upload to finish."; return; }
    opts.save(ident);
    const kept = uploadedLogoOf(ident);
    if (oldUpload && oldUpload !== kept && !opts.inUse?.(oldUpload)) deleteLogos(oldUpload);
    scr.audio.ui("confirm");
    toast(`Say hello to the ${ident.city} ${ident.name}!`, "good");
    close(kept);
  };
  renderPreview();
  const el = h("div", { class: "screen full" },
    h("div", { class: "topbar" }, h("button", { class: "back", on: { click: () => { scr.audio.ui("back"); close(oldUpload); } } }, icon("left"), " Back"), h("h1", null, opts.title || "Customize team")),
    h("div", { class: "grid2" },
      h("div", { class: "col" },
        h("div", { class: "panel" }, h("h3", null, "Name"),
          text("city", "City or region", LIMITS.city),
          text("name", "Team name", LIMITS.name),
          text("abbr", "Abbreviation", LIMITS.abbrMax, (v) => v.toUpperCase().replace(/[^A-Z]/g, "")),
          h("div", { class: "small muted" }, `Letters only for the ${LIMITS.abbrMin} to ${LIMITS.abbrMax} letter abbreviation. Keep it friendly: rude, hateful or adult names are blocked.`)),
        h("div", { class: "panel" }, h("h3", null, "Colors"),
          swatches("primary", "Main color"), swatches("secondary", "Logo color"), swatches("accent", "Trim color")),
        dropZone(h("div", { class: "panel" }, h("h3", null, "Badge"),
          h("div", { class: "opt" }, h("label", null, "Shape"), seg(SHAPES, cur.logo.shape, (v) => { cur.logo.shape = v; renderPreview(); }, { audio: scr.audio })),
          h("div", { class: "small muted", style: { margin: "6px 0" } }, "Emblem"),
          h("div", { class: "row", style: { alignItems: "center", flexWrap: "wrap" } }, upBtn, fileIn, upStatus),
          h("div", { class: "small muted", style: { margin: "6px 0" } }, canUploadLogos()
            ? `${LOGO_UPLOAD_HELP} Pictures are checked before they upload, and anything adult, hateful or rude (including words) is turned away. You can also drag a picture here. Your opponent sees it in online games.`
            : "Sign in to upload your own logo."),
          emblemGrid))),
      h("div", { class: "col" },
        h("div", { class: "panel center", style: { position: "sticky", top: "0" } },
          h("h3", null, "Preview"), preview, previewName,
          h("div", { class: "small muted" }, opts.shownOn || "Shown on helmets, midfield, the scoreboard and around the league."),
          err,
          h("div", { class: "row", style: { justifyContent: "center", marginTop: "10px", flexWrap: "wrap" } },
            h("button", { class: "btn primary", on: { click: save } }, icon("check"), " Save"),
            opts.original ? h("button", { class: "btn", on: { click: () => { if (busy) return; opts.reset(); if (!opts.inUse?.(oldUpload)) deleteLogos(oldUpload); scr.audio.ui("click"); toast(`Back to the ${opts.original.city} ${opts.original.name}.`); close(null); } } }, `Use the ${opts.original.name}`) : null)))));
  scr.root.appendChild(el);
  scr.keyHandler = (code) => { if (code === "Escape" && !busy) { close(oldUpload); return true; } return false; };
}
