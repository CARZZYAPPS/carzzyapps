# Firebase setup

The site remains hosted on GitHub Pages. Contact submissions are stored in the
Firebase project used by the feedback form so they appear in the admin dashboard;
the existing Formcarry service continues to email each submission.

## Shared contact and feedback project

1. Select the Firebase project used by the admin dashboard and configure its Web App in `feedback/firebase-config.js`.
2. Create a Firestore database in that project and deploy `feedback/firestore.rules` in that project's Firestore Rules editor. These rules allow public submissions, signed-in reads, and deny updates and deletes for both collections.
3. Enable **Email/Password** under **Authentication > Sign-in method** for the admin app. Create admin accounts through the Firebase console or a trusted administrative process; do not add a public sign-up flow.
4. Sign in to `admin.carzzyapps.com` and open the **Contact Form** tab to view documents from `contactSubmissions`.

Each valid contact submission is first saved to Firestore, then submitted to Formcarry for email delivery. If the Firestore save fails, the form still submits to Formcarry and shows a warning.

The Firebase web configuration is public client configuration. Do not put service-account JSON, private keys, or other server credentials in this repository.

## Crema Rush cloud saves

Crema Rush (`/games/Crema-Rush/`, `/games/Crema-Rush/no-graphics.html`, and
`/games/Crema-Rush/yes-graphics.html`) uses the Firebase project configured in
`games/Crema-Rush/firebase-config.js`, which can differ from the site-wide
`firebase-config.js`. It uses Firebase Authentication and Firestore directly;
Cloud Functions are not required. Enable **Email/Password** and **Anonymous**
under **Authentication > Sign-in method**, then deploy the root
`firestore.rules` file to this project's Firestore database.

When signed out, both games offer three choices: continue as a guest, sign up,
or sign in. Guest mode uses Firebase Anonymous Authentication and claims a
unique username in the public `usernames` collection using a Firestore
transaction. Each username mapping stores the UID, guest flag, and
display-cased username for leaderboard display. Guest progress is saved to
Firestore under the anonymous UID, as
well as locally on the device. Firebase Auth keeps the guest session on that
browser so it can load the same UID after a reload; a guest username is not a
password and cannot sign in on another device. Choosing **Switch account** and
then signing up links the guest session to the new email account without
changing its UID or losing the saves.

Players can also create a registered account with a unique username, email
address, and password. The email is the account's Firebase Authentication
email; sign-in uses that email and password. Username-based sign-in is not
available without a trusted backend, because securely resolving a username to
an email address cannot be done from public client code. Username uniqueness
is enforced by Firestore transactions and the `usernames` security rules.
The sign-in form's **Forgot password?** button sends a reset email to the
account email; player accounts do not need admin access to save usernames or
reset passwords.
Deploy the updated Firestore rules to the Crema Rush project:

```powershell
firebase deploy --only firestore:rules --project carzzy-apps
```

This works on Firebase Spark; no Cloud Functions billing plan or deployment is
needed. The Firebase web config is public client configuration and contains no
server credentials.

The admin workspace's **Crema Rush scores** section uses the same email and
password entered in its single admin sign-in form to sign in to this project;
there is no separate Crema Rush login. Enable Email/Password sign-in and make
sure the same admin email/password can sign in to both Firebase projects.
Firebase Auth users and UIDs are scoped to each project, so allowlist the UID
for this admin login in this project's Firestore console by creating
`adminUsers/{UID}` with `{ "enabled": true }`. Deploy the root rules after
adding the allowlist entry:

```powershell
firebase deploy --only firestore:rules --project carzzy-apps
```

The admin workspace must also be listed under **Authentication → Settings →
Authorized domains** in `carzzy-apps`. The rules allow the allowlisted admin
login to read progress and update only the `best` score and its timestamp;
other players can still edit only their own progress. Admin edits increment a
revision so a corrected score is not replaced by an older local high score the
next time that player opens the game.

Crema Rush saves each player's display username on their progress document and
adds an immutable `cremaRushScoreEvents` record for each successful game save
or admin correction. The admin **Recent score activity** panel shows the latest
20 events, including the player name, score, timestamp, and admin email for
corrections. Score and event writes are committed together, so failed saves
don't produce misleading activity records.

Sign-in has an optional **Stay signed in on this device** choice. When selected,
Firebase Auth uses browser-local persistence and the site records
`localStorage.signIn` as `"true"`. When unchecked, Firebase Auth uses
browser-session persistence and the site removes that local-storage marker.
Firebase Auth remains the source of truth for authentication. Signed-in
username accounts can change their username after confirming their password.
The rename updates the Firestore username mappings while retaining the same
Firebase Auth email, UID, and saved game progress.

The graphics version of Crema Rush stores Tycoon saves in
`cremaRushYesGraphicsSaves/{uid}`. The no-graphics version stores best scores
and shift summaries in `cremaRushNoGraphicsProgress/{uid}`. Both include
anonymous guest UIDs and are separate collections. Existing saves in the legacy
`cremaTycoonSaves` and `cremaRushProgress` collections are read as a fallback
and copied into their matching version-specific collection on the player's next
game load. The admin score editor can still view and edit legacy score records
until players have loaded the updated game. Each collection can only be read or
changed by its matching authenticated user, except for the configured
Crema Rush score administrator.
Local browser saves remain available as an offline fallback; Tycoon saves are
isolated by account on the same device, and Crema Rush progress is namespaced
by account. Username password recovery is not available yet, so players should
keep their password safe.

## Rhythm Runner Firebase leaderboard

Rhythm Runner saves each signed-in player's best score directly from the browser
to `carzzyPlayers/{UID}` in the field `RRBest` (no Cloud Function). Firestore
rules let a player write only their own document, only the `RRBest` field, and
only to raise it. The public leaderboard (`/games/Leaderboards/RR/`) reads the top 100
`RRBest` values and shows each player's name from `usernames/{UID}`. Players who
are not signed in don't save scores.

The older `rhythmRunnerScores` collection is no longer written or shown on the
leaderboard; its data and admin-edit rule are kept.

## Football leaderboard

After each quick, CFL season or Be a Pro game the page sends the final score to
`POST /api/football/score` (`worker/football.js`), which works out the points and
saves them in `footballScores/{UID}`. Only the Worker writes that document. The
leaderboard ranks players by `best`, the most points earned in one game
(`leaderboards/footballBest`), and admins can edit it in the Football workspace on
`admin.carzzyapps.com` (`POST /api/admin/football`). The public leaderboard is at `/games/Leaderboards/Football/`.

Hockey works the same way: `POST /api/hockey/score`, `hockeyScores/{UID}`,
`leaderboards/hockeyBest`, `POST /api/admin/hockey` and `/games/Leaderboards/Hockey/`.

So does Hyper Race: `POST /api/race/score` (`worker/race.js`), `raceScores/{UID}`,
`leaderboards/raceBest`, `POST /api/admin/race` and `/games/Leaderboards/Race/`.

## Verify

After publishing the files to GitHub Pages and deploying the rules, submit the
contact form once and confirm a document appears under `contactSubmissions` in
the admin dashboard and an email is delivered by Formcarry. Submit feedback at
`/feedback/` and confirm a document with the username, email, rating, reason,
and timestamp appears under `feedbackSubmissions`. The username should match
the one shown on the Rhythm Runner leaderboard.

For Rhythm Runner, sign in, finish a game, and confirm `RRBest` appears under
`carzzyPlayers/{UID}` and on the public leaderboard.

Open either game while signed out and verify the three choices are shown.
Continue as a guest and confirm a generated username appears in `usernames`.
Play each game and confirm documents appear in `cremaRushYesGraphicsSaves` and
`cremaRushNoGraphicsProgress` under the guest's anonymous UID. Reload and verify
the same guest session and saves load. For a test account with legacy saves,
verify the next game load creates a corresponding version-specific document
without changing the original legacy document. Use **Switch account**, sign
up, and verify registered saves use the new account UID. Sign out and sign in
with the account email, then verify the same saves load. Confirm a different
account cannot read or overwrite either user's documents.

## Feedback admin access

Feedback documents are created publicly and can be read only by signed-in users.
Updates and deletes are denied. The separate admin app should use the feedback
project's Firebase Authentication email/password sign-in only
(`signInWithEmailAndPassword`), with no public sign-up UI. Create accounts
through the Firebase console or another trusted process, and use the feedback
project's Firebase config in the admin app.

The `api/score.js` endpoint remains an in-memory stub for other potential game
integrations; Rhythm Runner uses its Firebase callable and Firestore collection.
## Staff roles

Staff live in the `staffRoles/{UID}` collection (`{ "role": "admin" }`),
separate from `adminUsers` (the Crema Rush allowlist). Each signed-in user can
read only their own entry. Any role gets past the "Under construction" screen
(`/under-construction.js`, Rhythm Runner and its leaderboard), and leaderboards
show the role as a tag next to the name (except `staff`, which has the same
access but no tag).

Roles: `owner`, `admin`, `developer`, `moderator`, `tester`, `staff` (the list is in
`.github/scripts/sync-staff-roles.js`; the tag styles are in
`_includes/leaderboard-style.html`).

The list is managed in `.github/staff.json` (`"staff": { "UID": "role" }`).
Pushing a change to that file on `main` runs the **Firestore rules & staff
roles** workflow, which deploys the Firestore rules, syncs the collection (adds
listed UIDs, removes unlisted ones) and updates the roles on the leaderboards,
using the `FIREBASE_SERVICE_ACCOUNT` secret. Anything added to `staffRoles` by
hand is removed the next time it runs, so always use the file. Find a UID in the
Firebase console under **Authentication → Users**.

To check for a staff role on another page (after initializing Firebase Auth/Firestore):

```js
const snap = await getDoc(doc(db, "staffRoles", user.uid));
const role = snap.exists() ? snap.data().role : null;   // e.g. "admin", or null
```

## Sign-in shared across subdomains

Firebase keeps sign-in separately for each origin, so `www.carzzyapps.com` and
e.g. `games.carzzyapps.com` don't see each other's sign-in on their own. The
site bridges them with a sign-in cookie for all of `carzzyapps.com`
(`worker/shared-session.js`, kept in step by `/nav-bar.js`): sign in or out on
one subdomain and every other subdomain follows the next time it's opened. Any
page that loads `https://www.carzzyapps.com/nav-bar.js` takes part.

One-time setup (the Worker needs these two Cloudflare secrets):

1. Firebase console → Project settings → Service accounts → **Generate new
   private key**. Store the whole JSON file as a secret, then delete the file:
   ```bash
   npx wrangler secret put FIREBASE_SERVICE_ACCOUNT < carzzy-apps-key.json
   ```
2. A random string for signing the cookie:
   ```bash
   openssl rand -base64 48 | npx wrangler secret put SESSION_SECRET
   ```
3. If the Firebase API key has website restrictions (Google Cloud console →
   APIs & Services → Credentials), allow `https://*.carzzyapps.com/*`.

Changing `SESSION_SECRET` signs everyone out.
