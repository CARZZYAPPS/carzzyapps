// Saves each contact message to Firestore (contactSubmissions, shown on
// admin.carzzyapps.com), then lets the form post to Formcarry, which emails it.
//
// The submit handler is registered as soon as this small file runs, and the
// Firebase SDK is loaded in the background; a message sent before it finishes
// loading waits for it instead of going only to Formcarry.

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
const SAVE_TIMEOUT_MS = 12000;

const config = window.CARZZY_FEEDBACK_FIREBASE_CONFIG;
const isConfigured = config && Object.values(config).every(
  (value) => typeof value === "string" && value.length > 0 && !value.startsWith("REPLACE_WITH")
);

const form = document.querySelector("form");
const submitButton = form?.querySelector("button[type=submit]");
const submitLabel = submitButton?.textContent;

let firestore = null;
function loadFirestore() {
  firestore ??= Promise.all([import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-firestore.js`)])
    .then(([{ initializeApp }, fs]) => ({ fs, database: fs.getFirestore(initializeApp(config)) }));
  return firestore;
}

// Firestore keeps retrying when it can't reach the server, so don't let a
// blocked or very slow connection stop the email from being sent.
function withTimeout(promise) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Timed out saving to Firestore")), SAVE_TIMEOUT_MS); })
  ]).finally(() => clearTimeout(timer));
}

async function save(formData) {
  const { fs, database } = await loadFirestore();
  const submission = {
    username: String(formData.get("Username") || "").trim(),
    email: String(formData.get("Email address") || "").trim(),
    comments: String(formData.get("Comments") || "").trim(),
    createdAt: fs.serverTimestamp()
  };
  // Cloudinary links from contact-images.js, one per line.
  const images = String(formData.get("Images") || "").split("\n").filter(Boolean);
  const submissions = fs.collection(database, "contactSubmissions");
  if (!images.length) return fs.addDoc(submissions, submission);
  try {
    return await fs.addDoc(submissions, { ...submission, images });
  } catch (error) {
    // Firestore rules without the `images` field: keep the links in the message instead.
    if (error.code !== "permission-denied") throw error;
    const withLinks = `${submission.comments}\n\nImages:\n${images.join("\n")}`.slice(0, 5000);
    return fs.addDoc(submissions, { ...submission, comments: withLinks });
  }
}

if (!isConfigured || !form) {
  console.info("Firebase is not configured; the contact form will use Formcarry.");
} else {
  loadFirestore().catch((error) => console.error("Couldn't load Firebase", error));

  // The rules reject blank (only spaces) messages and names, so catch them here.
  for (const field of form.querySelectorAll("input[required], textarea[required]")) {
    field.addEventListener("input", () => field.setCustomValidity(""));
  }

  let sendingToFormcarry = false;
  form.addEventListener("submit", async (event) => {
    if (sendingToFormcarry) return;
    event.preventDefault();

    for (const field of form.querySelectorAll("input[required], textarea[required]")) {
      field.setCustomValidity(field.value.trim() ? "" : "Please fill out this field.");
    }
    if (!form.reportValidity()) return;
    if (submitButton.disabled) return;

    submitButton.disabled = true;
    submitButton.textContent = "Sending…";
    try {
      await withTimeout(save(new FormData(form)));
    } catch (error) {
      console.error("Unable to save contact submission", error);
    }
    // If saving finished (or failed) instantly, this submit event may still be
    // dispatching, and browsers ignore requestSubmit() until it's done.
    await new Promise((resolve) => setTimeout(resolve));

    // Post to Formcarry. requestSubmit() fires "submit" right away, so the flag
    // only lets that one through; it's reset straight after, so coming back to
    // this page (Back button) and sending again still saves to Firestore.
    sendingToFormcarry = true;
    try {
      form.requestSubmit();
    } finally {
      sendingToFormcarry = false;
    }
  });

  // Coming back with the Back button can restore the page as it was; re-enable it.
  window.addEventListener("pageshow", () => {
    submitButton.disabled = false;
    submitButton.textContent = submitLabel;
  });
}
