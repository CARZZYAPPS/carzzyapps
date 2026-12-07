import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  addDoc,
  collection,
  getFirestore,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const config = window.CARZZY_FEEDBACK_FIREBASE_CONFIG;
const isConfigured = config && Object.values(config).every(
  (value) => typeof value === "string" && value.length > 0 && !value.startsWith("REPLACE_WITH")
);

if (!isConfigured) {
  console.info("Firebase is not configured; the contact form will use Formcarry.");
} else {
  const app = initializeApp(config);
  const database = getFirestore(app);
  const form = document.querySelector("form");
  const submitButton = form?.querySelector("button[type=submit]");
  let submittingToEmailService = false;

  form?.addEventListener("submit", async (event) => {
    if (submittingToEmailService) return;

    event.preventDefault();

    if (!form.reportValidity()) return;

    const formData = new FormData(form);
    submitButton.disabled = true;

    try {
      const submission = {
        username: String(formData.get("Username") || "").trim(),
        email: String(formData.get("Email address") || "").trim(),
        comments: String(formData.get("Comments") || "").trim(),
        createdAt: serverTimestamp()
      };
      // Cloudinary links from contact-images.js, one per line.
      const images = String(formData.get("Images") || "").split("\n").filter(Boolean);
      const submissions = collection(database, "contactSubmissions");
      if (!images.length) {
        await addDoc(submissions, submission);
      } else {
        try {
          await addDoc(submissions, { ...submission, images });
        } catch (error) {
          // Firestore rules without the `images` field: keep the links in the message instead.
          if (error.code !== "permission-denied") throw error;
          const withLinks = `${submission.comments}\n\nImages:\n${images.join("\n")}`.slice(0, 5000);
          await addDoc(submissions, { ...submission, comments: withLinks });
        }
      }
    } catch (error) {
      console.error("Unable to save contact submission", error);
      alert("Your message will still be sent by email, but could not be added to the admin contact list.");
    } finally {
      submitButton.disabled = false;
    }

    submittingToEmailService = true;
    form.requestSubmit();
  });
}