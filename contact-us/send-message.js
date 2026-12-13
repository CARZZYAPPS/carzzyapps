// Sends a contact message without leaving the page: it's saved to Firestore
// (contactSubmissions, shown on admin.carzzyapps.com) and posted to Formcarry
// (which emails it, through /api/contact so the Formcarry URL stays
// private: see worker/contact.js) at the same time. If at least one of them gets it, the
// form is replaced with a thank-you message; if both fail, the form stays
// filled in with an error so the person can try again.
//
// Without JavaScript the form still posts to /api/contact the normal way.

import { setBusy, refresh } from "./submit-state.js";
import { clearAttachments } from "./contact-attachments.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
const TIMEOUT_MS = 15000;

const config = window.CARZZY_FEEDBACK_FIREBASE_CONFIG;
const firebaseConfigured = config && Object.values(config).every(
  (value) => typeof value === "string" && value.length > 0 && !value.startsWith("REPLACE_WITH")
);

const form = document.querySelector("form");
const card = document.getElementById("message-card");
const thanks = document.getElementById("contact-thanks");
const errorBox = document.getElementById("send-error");

let firestore = null;
function loadFirestore() {
  firestore ??= Promise.all([import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-firestore.js`)])
    .then(([{ initializeApp }, fs]) => ({ fs, database: fs.getFirestore(initializeApp(config)) }));
  return firestore;
}

// Firestore keeps retrying when it can't reach the server, and a request can
// hang; give each service a time limit so the person always gets an answer.
function withTimeout(promise, what) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} timed out`)), TIMEOUT_MS); })
  ]).finally(() => clearTimeout(timer));
}

async function saveToFirebase(formData) {
  if (!firebaseConfigured) throw new Error("Firebase isn't configured");
  const { fs, database } = await loadFirestore();
  const submission = {
    username: String(formData.get("Username") || "").trim(),
    email: String(formData.get("Email address") || "").trim(),
    comments: String(formData.get("Message") || "").trim(),
    createdAt: fs.serverTimestamp()
  };
  // Cloudinary links (images and videos) from contact-attachments.js, one per line.
  const images = String(formData.get("Attachments") || "").split("\n").filter(Boolean);
  const submissions = fs.collection(database, "contactSubmissions");
  if (!images.length) return fs.addDoc(submissions, submission);
  try {
    return await fs.addDoc(submissions, { ...submission, images });
  } catch (error) {
    // Firestore rules without the `images` field: keep the links in the message instead.
    if (error.code !== "permission-denied") throw error;
    const withLinks = `${submission.comments}\n\nAttachments:\n${images.join("\n")}`.slice(0, 5000);
    return fs.addDoc(submissions, { ...submission, comments: withLinks });
  }
}

// Formcarry answers JSON when asked to; anything but success (an error, or
// the plan's monthly limit) counts as not sent.
async function sendToFormcarry(formData) {
  const response = await fetch(form.action, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: formData
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || (result.code && result.code !== 200) || (result.status && result.status !== "success")) {
    throw new Error(`Formcarry: ${result.message || result.title || response.status}`);
  }
  return result;
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = !message;
}

function showThanks(formData) {
  const name = String(formData.get("Username") || "").trim();
  const email = String(formData.get("Email address") || "").trim();
  document.getElementById("thanks-name").textContent = name ? `, ${name}` : "";
  document.getElementById("thanks-email").textContent = email;
  card.hidden = true;
  thanks.hidden = false;
  thanks.focus();
}

if (form) {
  if (firebaseConfigured) loadFirestore().catch((error) => console.error("Couldn't load Firebase", error));

  // The rules reject blank (only spaces) messages and names, so catch them here.
  const required = form.querySelectorAll("input[required], textarea[required]");
  for (const field of required) field.addEventListener("input", () => field.setCustomValidity(""));

  let sending = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) return;

    for (const field of required) {
      field.setCustomValidity(field.value.trim() ? "" : "Please fill out this field.");
    }
    if (!form.reportValidity()) return;

    sending = true;
    showError("");
    setBusy("sending", "Sending…");
    const formData = new FormData(form);
    const [firebase, formcarry] = await Promise.allSettled([
      withTimeout(saveToFirebase(formData), "Firebase"),
      withTimeout(sendToFormcarry(formData), "Formcarry")
    ]);
    sending = false;
    setBusy("sending", null);

    if (firebase.status === "rejected") console.error("Couldn't save to Firebase", firebase.reason);
    if (formcarry.status === "rejected") console.error("Couldn't send to Formcarry", formcarry.reason);

    if (firebase.status === "fulfilled" || formcarry.status === "fulfilled") {
      showThanks(formData);
    } else {
      showError("Your message couldn't be sent. Check your internet connection and try again, or email us at support@carzzyapps.com.");
    }
  });

  document.getElementById("send-another").addEventListener("click", () => {
    // Keep the name and email for a second message.
    document.getElementById("textbox").value = "";
    clearAttachments();
    showError("");
    thanks.hidden = true;
    card.hidden = false;
    refresh();
    document.getElementById("textbox").focus();
  });
}
