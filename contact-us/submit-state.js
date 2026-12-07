// Controls the contact form's Send button for contact-attachments.js and
// send-message.js: it's disabled while a required field is empty or
// invalid, or while something is in progress (setBusy shows what).

const form = document.querySelector("form");
const button = form.querySelector("button[type=submit]");
const label = button.textContent;
const busy = new Map();
const required = Array.from(form.querySelectorAll("input[required], textarea[required]"));

// A field with a custom error (e.g. "only spaces") is fine again once edited.
const filled = () => required.every((field) => field.value.trim() !== "" && (field.validity.valid || field.validity.customError));

export function refresh() {
  const status = Array.from(busy.values()).pop();
  button.disabled = Boolean(status) || !filled();
  button.textContent = status || label;
}

// setBusy("attachments", "Uploading files…") … setBusy("attachments", null)
export function setBusy(reason, text) {
  if (text) busy.set(reason, text);
  else busy.delete(reason);
  refresh();
}

form.addEventListener("input", refresh);
form.addEventListener("change", refresh);
// Coming back with the Back button can restore the page mid-send.
window.addEventListener("pageshow", () => { busy.clear(); refresh(); });
// Browser autofill doesn't always fire input events.
setTimeout(refresh, 500);
refresh();
