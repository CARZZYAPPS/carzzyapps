// Asks the server to update the signed-in player's entries on the
// leaderboards (one Firestore document per game; see worker/leaderboard.js).
// Call it after anything that changes an entry: a new best score, a new
// username or picture, or deleting the player's data. Works with any
// Firebase SDK version (it only needs user.getIdToken()) and never throws.
export async function syncLeaderboards(user) {
  if (!user || user.isAnonymous) return false;
  try {
    const idToken = await user.getIdToken();
    const res = await fetch("/api/leaderboard/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    if (!res.ok) throw new Error("Leaderboard sync failed (" + res.status + ")");
    return true;
  } catch (e) {
    console.warn("Could not update the leaderboard.", e);
    return false;
  }
}
