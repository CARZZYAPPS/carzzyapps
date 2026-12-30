// Tiny DOM helpers.
import { svg } from "./icons.js";
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") { for (const [p, x] of Object.entries(v)) if (p.startsWith("--")) el.style.setProperty(p, x); else el.style[p] = x; }
      else if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === "html") el.innerHTML = v;
      else if (k in el && typeof v !== "string") el[k] = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export function mount(el, ...nodes) {
  clear(el);
  for (const n of nodes.flat()) if (n != null && n !== false) el.appendChild(n instanceof Node ? n : document.createTextNode(String(n)));
  return el;
}

export function toast(text, kind = "info", ms = 3200) {
  const box = document.getElementById("toasts");
  if (!box) return;
  const t = h("div", { class: "toast", style: { borderLeftColor: kind === "bad" ? "#ff5a3c" : kind === "good" ? "#4cd685" : kind === "ach" ? "#9b51e0" : "#ffd23f" } }, text);
  box.appendChild(t);
  setTimeout(() => { t.style.transition = "opacity .4s"; t.style.opacity = "0"; setTimeout(() => t.remove(), 450); }, ms);
  while (box.children.length > 4) box.firstChild.remove();
}

export function ovrColor(v) {
  return v >= 88 ? "#2fd17a" : v >= 80 ? "#8bd34a" : v >= 72 ? "#e2c23a" : v >= 64 ? "#e48a33" : "#d9534f";
}

// The coach's level, in a gold hexagon.
export function levelBadge(n) { return h("span", { class: "lvlbadge", role: "img", "aria-label": `Level ${n}` }, n); }

export function ovrBadge(v) { return h("span", { class: "ovr", style: { background: ovrColor(v), color: "#111" } }, v); }

export function seg(options, value, onChange, opts = {}) {
  const wrap = h("div", { class: "seg" });
  for (const o of options) {
    const b = h("button", { class: o.id === value ? "on" : "", disabled: !!o.disabled, title: o.title || "" }, o.name);
    b.addEventListener("click", () => {
      if (o.disabled) return;
      for (const c of wrap.children) c.classList.remove("on");
      b.classList.add("on");
      onChange(o.id);
      opts.audio?.ui("click");
    });
    wrap.appendChild(b);
  }
  return wrap;
}

// A confirm dialog in the game's modal style, in place of window.confirm. Resolves true or false.
export function confirmModal(title, body, { ok = "OK", cancel = "Cancel", danger = false } = {}) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const done = (v) => {
      window.removeEventListener("keydown", onKey, true);
      bg.remove();
      prevFocus?.focus?.();
      resolve(v);
    };
    const cancelBtn = h("button", { class: "btn", on: { click: () => done(false) } }, cancel);
    const okBtn = h("button", { class: "btn " + (danger ? "danger" : "primary"), on: { click: () => done(true) } }, ok);
    const paras = (Array.isArray(body) ? body : [body]).filter(Boolean).map((t) => h("p", { class: "center muted" }, t));
    const bg = h("div", { class: "modal-bg", style: { position: "fixed", zIndex: "1000" }, role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { class: "modal", style: { maxWidth: "480px" } }, h("h2", null, title), ...paras, h("div", { class: "choices" }, cancelBtn, okBtn)));
    bg.addEventListener("click", (e) => { if (e.target === bg) done(false); });
    // Capture keys so the menus underneath don't react while the dialog is open.
    const onKey = (e) => {
      e.stopImmediatePropagation();
      if (e.code === "Escape") { e.preventDefault(); done(false); }
      else if (e.code === "Tab") { e.preventDefault(); (document.activeElement === okBtn ? cancelBtn : okBtn).focus(); }
      else if (["ArrowLeft", "ArrowRight", "KeyA", "KeyD"].includes(e.code)) { e.preventDefault(); (document.activeElement === okBtn ? cancelBtn : okBtn).focus(); }
    };
    window.addEventListener("keydown", onKey, true);
    document.body.appendChild(bg);
    cancelBtn.focus();
  });
}

// Share dialog for a private online game's code: copy the code or an invite
// link, or use the device's share sheet where there is one.
export function shareCodeModal(code, { name = "Carzzy Football", path = "/games/sports/football/" } = {}) {
  const url = `${location.origin}${path}?join=${code}`;
  const text = `Play me in ${name}! Join with code ${code}`;
  const prevFocus = document.activeElement;
  const status = h("p", { class: "center small muted", role: "status", "aria-live": "polite", style: { minHeight: "1.4em", margin: "8px 0 0" } });
  const close = () => { window.removeEventListener("keydown", onKey, true); bg.remove(); prevFocus?.focus?.(); };
  const copy = async (value, done) => {
    try { await navigator.clipboard.writeText(value); status.textContent = done; }
    catch { status.textContent = "Couldn't copy. Select it and copy it yourself."; }
  };
  const ico = (name) => { const s = document.createElement("span"); s.innerHTML = svg(name); return s.firstChild; };
  const btns = [
    h("button", { class: "btn primary", on: { click: () => copy(url, "Invite link copied.") } }, ico("copy"), " Copy invite link"),
    h("button", { class: "btn", on: { click: () => copy(code, "Code copied.") } }, ico("copy"), " Copy code"),
  ];
  if (navigator.share) btns.push(h("button", { class: "btn", on: { click: () => navigator.share({ title: name, text, url }).catch(() => {}) } }, ico("share"), " Share..."));
  const closeBtn = h("button", { class: "btn", on: { click: close } }, "Close");
  btns.push(closeBtn);
  const link = h("input", { type: "text", readonly: true, value: url, "aria-label": "Invite link",
    style: { width: "100%", boxSizing: "border-box", padding: "8px 10px", background: "var(--panel2)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "4px", fontSize: "13px" } });
  link.addEventListener("focus", () => link.select());
  const bg = h("div", { class: "modal-bg", style: { position: "fixed", zIndex: "1000" }, role: "dialog", "aria-modal": "true", "aria-label": "Invite a friend" },
    h("div", { class: "modal", style: { maxWidth: "480px" } },
      h("h2", null, "Invite a friend"),
      h("div", { class: "center", style: { fontFamily: "var(--head)", fontSize: "48px", letterSpacing: "10px", margin: "4px 0 10px" } }, code),
      h("p", { class: "center small muted" }, "Send the link (it joins your game when opened), or have your friend pick Online Multiplayer and enter the code."),
      link, status,
      h("div", { class: "choices", style: { flexWrap: "wrap" } }, btns)));
  bg.addEventListener("click", (e) => { if (e.target === bg) close(); });
  const onKey = (e) => {
    if (e.code === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
    // keep the menus underneath from reacting (buttons and the link field still work)
    e.stopImmediatePropagation();
  };
  window.addEventListener("keydown", onKey, true);
  document.body.appendChild(bg);
  btns[0].focus();
}
