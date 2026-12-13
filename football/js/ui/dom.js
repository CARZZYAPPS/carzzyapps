// Tiny DOM helpers.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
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
