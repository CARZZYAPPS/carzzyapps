// Mirrors .github/staff.json ({ staff: { UID: role }, hiddenFromLeaderboards: [UID] })
// into the staffRoles Firestore collection (staffRoles/{uid} { role, hidden }).
// A hidden UID that isn't staff gets { role: "", hidden: true } (no access). UIDs removed from the file
// are deleted. Then puts each player's role on the leaderboards
// (leaderboards/*, entries[].role) so tags change without waiting for the
// player to play again.
const fs = require("fs");
const admin = require("firebase-admin");
const sa = JSON.parse(process.env.SA);
admin.initializeApp({ credential: admin.credential.cert(sa), projectId: sa.project_id || "carzzy-apps" });
const db = admin.firestore();

// Keep in step with the role tags on the leaderboard pages.
const ROLES = ["owner", "admin", "developer", "moderator", "tester", "staff"];
// Roles with staff access but no tag: left off the public leaderboard
// documents. Keep in step with UNTAGGED_ROLES in worker/leaderboard.js.
const UNTAGGED_ROLES = ["staff"];

(async () => {
  const file = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const staff = new Map();
  for (const [uid, role] of Object.entries(file.staff || {})) {
    const id = String(uid).trim();
    const r = String(role).trim().toLowerCase();
    if (!id) continue;
    if (!ROLES.includes(r)) throw new Error(`Unknown role "${role}" for ${id}. Use one of: ${ROLES.join(", ")}`);
    staff.set(id, r);
  }

  const hidden = new Set((file.hiddenFromLeaderboards || []).map((u) => String(u).trim()).filter(Boolean));
  for (const uid of hidden) if (!staff.has(uid)) staff.set(uid, "");

  const col = db.collection("staffRoles");
  for (const d of (await col.get()).docs) {
    if (!staff.has(d.id)) { await d.ref.delete(); console.log("removed", d.id); }
  }
  for (const [uid, role] of staff) {
    try { await admin.auth().getUser(uid); } catch (e) { console.log(`::warning::No Firebase Auth user with UID ${uid} (still added).`); }
    await col.doc(uid).set({ role, hidden: hidden.has(uid), updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    console.log("set", uid, role);
  }

  // The old admin collections, replaced by staffRoles.
  for (const name of ["siteAdmins", "rhythmRunnerAdmins"]) {
    for (const d of (await db.collection(name).get()).docs) { await d.ref.delete(); console.log("removed old", name, d.id); }
  }

  for (const board of (await db.collection("leaderboards").get()).docs) {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(board.ref);
      const entries = Array.isArray(snap.get("entries")) ? snap.get("entries") : [];
      let changed = false;
      const kept = entries.filter((e) => !(e && hidden.has(e.uid)));
      if (kept.length !== entries.length) changed = true;
      const next = kept.map((e) => {
        const staffRole = staff.get(e && e.uid) || "";
        const role = UNTAGGED_ROLES.includes(staffRole) ? "" : staffRole;
        if ((e.role || "") === role) return e;
        changed = true;
        return { ...e, role };
      });
      if (changed) tx.update(board.ref, { entries: next });
      console.log(changed ? "updated roles on" : "roles already right on", board.id);
    });
  }
})().catch((e) => { console.error(e); process.exit(1); });
