# Instructions for Claude

## Git
- Always commit and push directly to the `main` branch. Never create or push to any other branch unless I explicitly ask.
- If a session starts on a different branch, switch to `main` (`git checkout main && git pull`) before committing.
- The repo moved to `https://github.com/CARZZYAPPS/carzzyapps.git`. If `origin` still points to the old `carzzyapps.github.io` URL, update it: `git remote set-url origin https://github.com/CARZZYAPPS/carzzyapps.git`.

## Folders
- There are three categories: Games, Tools and Other (`/other/`, the Radical projects). Every game and tool lives in its main category's folder (`/games/mastermind/`, `/tools/Metronome/`), which is also the first of its `cats` in `/catalog/catalog.js`. Sports games go in `/games/sports/` (`/games/sports/football/`); they get `group: 'sports'` in the catalog, which lists them on the Sports page (`/games/sports/`) instead of `/games/`, where one Sports card links to it. Leaderboards stay in `/games/Leaderboards/`; don't link them from the category pages. If a new one fits more than one category, ask which folder it goes in.
- When a page moves, add its old address to `_redirects` (Cloudflare reads it; both the plain path and the `/*` line are needed) so old and shared links keep working.

## Shared auth scripts
- Pages import `/auth/google.js`, `/auth/username.js`, `/auth/password-rules.js`, `/auth/leaderboards.js` and `/auth/name-filter.js` with a version tag (e.g. `/auth/google.js?v=2`) so browsers don't use a stale cached copy. When you change one of these files, bump the `?v=` number everywhere it's imported (including inside `google.js`).
- To remove a name or photo from a Firebase profile, use `clearProfileFields` in `/auth/google.js`. `updateProfile(user, { displayName: null })` does not remove anything: the server treats null as "unchanged".

## Filtering names and pictures
- Usernames and Football team/player names use the same word filter, `isInappropriate` in `/auth/name-filter.js`. Uploaded profile pictures (`POST /api/profile/photo`) and Football logos (`POST /api/football/logo`) are checked by the same Workers AI picture check in `worker/picture-check.js` before they're uploaded to Cloudinary; add any new picture upload there too.

## Leaderboards
- Each game's top 100 is one Firestore document (`leaderboards/rhythmRunner`, `leaderboards/footballBest`), so a leaderboard page loads with one read. Only the Worker writes it (`worker/leaderboard.js`, `POST /api/leaderboard/sync`). Pages call `syncLeaderboards(user)` from `/auth/leaderboards.js` after a new best score, a username or picture change, or deleting player data; don't read player docs one by one on leaderboard pages.

- The leaderboard pages share `_includes/leaderboard-style.html` and `_includes/leaderboard-board.html`; add a board to `BOARDS` in `worker/leaderboard.js`. Admins edit Rhythm Runner, Football and Hockey scores on `admin.carzzyapps.com` through `POST /api/admin/rhythm-runner`, `/api/admin/football` and `/api/admin/hockey`.
- Football points (score, point differential, difficulty) are defined only in `games/sports/football/js/engine/points.js`, used by both the page and `worker/football.js`, which saves each quick, season and Be a Pro game in `footballScores/{uid}`. The board ranks by `best` (most points in one game), not total points. Online, simulated and tutorial games don't count.
- Hockey points work the same way: `games/sports/hockey/js/engine/points.js`, `POST /api/hockey/score` (also in `worker/football.js`), `hockeyScores/{uid}` and `leaderboards/hockeyBest`. `games/sports/football/js/score.js` (`sendGame`, `pointsMode`) sends both games' scores. The Hockey leaderboard page has the same under-construction gate as the game: when hockey opens, take the gate off both, and the "Coming soon" badge off its card on `/games/Leaderboards/`.

## Writing
- Use American English spelling in everything on the site and in code comments (color, center, favorite, canceled), not British (colour, centre, favourite, cancelled).

## Icons in the UI
- Never use Unicode arrows or symbol characters as icons in page text, buttons or instructions (← → ↑ ↓ ⇄ ▶ ◀ ✕ and the like), including text set from JavaScript. Use an inline SVG instead.
- Match the site's existing icon style: `<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="…"/></svg>`. Paths: right `M3 8h10M9 4l4 4-4 4`, left `M13 8H3M7 4L3 8l4 4`, down `M8 3v10M4 9l4 4 4-4`, up `M8 13V3M4 7l4-4 4 4`, close `M4 4l8 8M12 4l-8 8`. For a filled shape (like a play triangle) use `fill="currentColor"` and no stroke.
- If the icon is the only content of a button or link, give the button an `aria-label`.

## Carzzy XP
- Every signed-in player earns XP. It's kept and awarded only by the Worker (`worker/xp.js`, `xpPlayers/{uid}`); `/carzzy-xp.js` (loaded by `nav-bar.js`) shows it in the navbar and reports play.
- Every game page earns active-minute XP (`GAME_PAGES` in `worker/xp.js` and `isGamePage` in `/carzzy-xp.js`; keep them in step). Games that also report rounds use `cz-xp-round-start` / `cz-xp-round-end` window events; add a game's id, par score, max score and minimum round length to `GAMES` in `worker/xp.js`. Autoclicker and automated-mouse checks are in `judgeActivity` there.
- The XP leaderboard (`leaderboards/carzzyXp`, page `/games/Leaderboards/XP/`) is one of the `BOARDS` in `worker/leaderboard.js`; `worker/xp.js` updates it after a round and at most every 3 minutes of active play.
- How it works is explained in `_includes/xp-explainer.html` (home page Leaderboards section, the Leaderboards page and the XP leaderboard). Its numbers must match `worker/xp.js`, so change both together.

## Football player looks
- Height, weight, skin and face are cosmetic (never ratings): `games/sports/football/js/engine/looks.js` (choices and defaults), `games/sports/football/js/render/face.js` (the 3D head), `games/sports/football/js/ui/look-editor.js` (the editor). The rest of the model is `render/body.js` (jersey and body shapes, on a skeleton), `render/helmet.js`, `render/outfit.js` (materials and colors), `render/players.js` (animation) and `render/hands.js` (arms reaching for, catching and carrying the ball; it also decides where a held ball is drawn, never the simulation); officials and coaches use the same parts. Online, custom looks travel with the team pick (`onlineLooks` and `wearLooks` in `custom-teams.js`) and are put on a standard roster, so ratings stay fair. Your Be a Pro player joins whichever team you pick online (`wearStar`), as a starter with that spot's ratings; the lobby can turn it off (`settings.onlinePro`). Look choices that aren't part of the head (equipment, height, weight) go in `BODY_KEYS`; in equipment lists, 0 is what the game gives him. Saved players hold choices as list indexes, so only add new ones at the end of a list.

## Football X-Factors
- Star players (X-Factors and Superstars) are in `games/sports/football/js/engine/xfactors.js`: each zone ability's way in (`how`, `need`), way out (`out`, judged in `judgeXFactor` from `playFacts` in `match.js`) and rating boost, plus the always-on abilities. Effects beyond ratings are in `engine/sim.js` where a body's `zone(id)` or `has(id)` is asked, so a new ability needs both. A player's abilities are picked from his name and position, never his id (ids change every quick game).

## Football menus
- Every screen but the main menu is `screen full` (plain dark page, content centered) in `games/sports/football/js/ui/screens.js`, with shared styles in `games/sports/football/css/style.css`: `panel`, `opt` rows with `seg` choices, one-row `tabs`, `btn big` for the main button. Use sentence case, not all caps. Table columns a phone can do without get `wide-only`.

## Phone controls
- Football's touch stick and buttons are in `games/sports/football/js/touch.js`; they press the same actions as the keyboard (`games/sports/football/js/input.js`), so a new key action needs a button there too. `html.gp-touch` is on while a touch screen is in use.
- Rhythm Runner plays the same on phones as on computers (one leaderboard, same difficulty): only the controls differ, arrow and color buttons, plus swipes to turn and taps to switch color; holding an arrow or a swipe keeps turning (`initInput` in `games/Rhythm-Runner/game.js`).

## Football commentators
- Chip Gallagher (play-by-play, `cal` in the code) and Tank Kowalski (analyst, `duke`) are in `games/sports/football/js/commentary.js`. They only react to engine events: `call` (made in `callOf` in `engine/match.js`) after every play, and `carry`, `throw` and the like during it. Event values must stay plain (names, numbers) so an online guest gets them too, and lines must never give away what only one side knows (the play called, hot routes, an onside kick before it's kicked).
- Everything they can say is in `games/sports/football/js/commentary-lines.js`. The voices are recordings of it in `games/sports/football/voice/`, played by `js/voice.js`. After changing a line, a club's name, or a name in `LAST_NAMES` or a fixed roster, record again with `games/sports/football/voice-src/make-voices.py` and raise `VERSION` in `js/voice.js`; until then that line is only a caption. With `changed` after the cache folder it records only new and changed lines. A name they say wrong goes in `SAY` in that script, or as a hand-picked take in `voice-src/takes/`. Write lines the way people talk (half sentences, reactions, the two of them chatting in `TALK`), and split them only where a person would take a breath: every piece is a performance of its own. The calm and shouting samples the voices copy are in `voice-src/refs/`. Names people type in are said as the player's number, and custom teams as "the home team" and "the visitors".

## Football saves
- Be a Pro is a career over many seasons: a second league saved next to the franchise, marked by `L.pro` (`games/sports/football/js/engine/season.js`). A trade request can change `L.userTeam` mid-season, so never assume it is the club he started with. Signed-in saves are fields of `footballSaves/{uid}` (`profile`, `season`, `live`, `proSeason`, `proLive`); a new field must be added to `games/sports/football/js/cloud.js` and `firestore.rules`.

## Preseason (football and hockey)
- Every season starts with 3 preseason games (`L.phase === "preseason"`, `L.preseason`, `PRESEASON_GAMES` in each game's `engine/season.js`), then `week` starts over at 0 for the regular season. They never count in standings, stats or season records, and nobody gets hurt. Seasons saved before this have no `L.preseason` until their next year.

## Hockey
- `/games/sports/hockey/` is its own game (`js/engine/` rules, AI and seasons, `js/render/`, `js/ui/`, `js/main.js`), but it imports these from `games/sports/football/js/`, so check both games after changing one: `cloud.js` (`configureCloud`), `online.js` (`setRooms`), `net-buffer.js`, `team-identity.js`, `logo-upload.js`, `audio.js`, `engine/names.js`, `engine/looks.js`, `engine/util.js`, `render/body.js`, `render/crowd.js`, `render/face.js`, `render/logos.js`, `render/mesh.js`, `render/textures.js`, `ui/dom.js`, `ui/fullscreen.js`, `ui/icons.js`, `ui/team-editor.js`, `ui/look-editor.js`, and the stylesheet (hockey's own is `css/style.css`; when you bump the version of football's, bump it in hockey's `index.html` too).
- Saves are fields of `hockeySaves/{uid}` (the same names as football's); online rooms are `hockeyRooms`, with the same rules as `footballRooms`. Be a Pro is a second league marked `L.pro`, skaters only, and a trade can change `L.userTeam`.
- The rink (`RINK` in `js/engine/data.js`) is an NHL sheet drawn `SCALE` times bigger, because at true size it felt cramped. Take distances from `RINK`, never typed-in numbers; the AI's positions (`js/engine/ai.js`) are worked out at true size and scaled, except close to the net, where `NEAR` keeps them in shooting range. After changing `SCALE`, play computer games against each other and check that scoring is still about 4 goals a game.
- Ties aren't a setting: 5 minutes of 3-on-3 overtime and then a shootout everywhere but the playoffs and Carzzy Cup Final, which are played until someone scores (`playoff` in the match config).
- The mouse only steers: sprinting is always the Shift key (or its button), and the tutorial teaches the mouse and keys together. The mouse steers toward the pointer (`steerTo` in `js/main.js`, `device` in `js/input.js`) until a movement key is pressed. Anything that names a button needs a label for mouse, keys, gamepad and touch (`KEYS` and `TOUCH` in `js/tutorial.js`, `MOUSE_KEYS` in `js/ui/hud.js`).
- Q and E deke left and right (`dekeL`, `dekeR`; `deke` is the one-button version touch uses), and right click or R passes and switches. A deke moves only the stick and puck to the side (`dekeCut` in `js/engine/data.js`), never the player, and can fool computer defenders (`fooled`).
- One shoot press is a wrist shot, two fast ones are a slap shot on every kind of controls (`press` in `js/input.js` adds the `slap` action; `control` in `js/engine/match.js` waits 0.3 seconds for it). Holding only gives time to aim: every shot leaves with the shot bar full (`WRIST_MAX`, `SLAP_MAX`). Winding up, he glides instead of braking. Only a press made with the puck starts a shot, never a button still down from a poke. `b.swing` (0 to 1) is a slap shot coming down on the puck, after the windup and before the puck leaves.
- Passes (`passing` in `js/engine/match.js`): a tap on pass goes when it's let go, holding it is a harder pass (`PASS_TAP` to `PASS_MAX`, `b.passT`), and `cancel` (Alt, B on a gamepad, or sliding the thumb off the button) keeps the puck. `saucer` (Ctrl and right click, T, Y on a gamepad, or its button) flies over sticks: only the teammate it's for can take it in the air. `js/input.js` keeps Ctrl and Alt from setting off browser shortcuts during play.
- Computer players take the puck to the net: in `carry` (`js/engine/ai.js`), `far` and `room` make them pickier from far out. After changing it, check where shots come from (most should be from inside 10) along with goals a game.
- Lines change by themselves by default, your own player's too when he's away from the puck (`chooseChanges` in `js/engine/ai.js`).
- Face-offs (`stepFaceoff` in `js/engine/match.js`): the first press after the referee drops the puck counts, the sooner the better; each early press costs a little but doesn't lock you out. The winner's puck goes to a teammate and the other side can't take it first; the banner names whoever ends up with it. The camera moves in beside the dot (`face` in `setCamera`), and the HUD's `drawCue` says when to press.
- After a goal (`goalTime` in `js/engine/match.js`): the scorer's celebration for `CELLY` seconds, then his line past the bench for fist bumps (`startBumps`, `BUMPS`), then the replay, first at full speed and then in slow motion (`startReplay` in `js/main.js`; the angles are in `setCamera`). Celebrations are `CELLIES` in `js/engine/data.js` (how he moves) and `js/render/cellies.js` (the poses), matched by place in the list, so only add at the end of `CELLIES`, and move `FISTS` and `HUG` along with it. Never the same one twice in a row.
- Playing in net (`tend`, `playGoalie` and `controlGoalie` in `js/engine/match.js`): X goes in and out, Shift is the butterfly (held `fly`), Q and E dive, Space pokes, F covers, pass sends it out. What each does to a save is in `trySave`. A pro can't.
- The camera follows the puck, not your player. Only when the puck is deep in your own end does it back up a little (`low` in `setCamera`), just enough to show your goalie, so players never get small. Pointers show both: arrows over each (`arrow` and `puckArrow` in `js/render/renderer.js`), and `pointers` in `js/ui/hud.js` at the edge of the screen when one is out of the picture.
- Skating strides are worked out from where each foot should be (`legTo` in `js/render/players.js`), with crossovers in turns (`cross`), sideways stops (`brake`) and a pumping arm without the puck (`free`), and hockey's skeleton has ankles the football one doesn't (`BONES` in `js/render/body.js`).
- Tutorial lessons say one thing to press at a time (`now` in `js/tutorial.js`); `cfg.easy` is only for them. Crowds and goal horns are hockey's own recordings in `audio/` (sources in `js/audio.js`); raise the `?v=` there when one changes. The stick sounds are layered from recordings of wood by `audio/make-sticks.py`, and their echo is `arena` in `js/audio.js`. The fans are the home team's whichever team the player is: the horn and cheers are only for home goals, groans and boos only for what hurts the home team. The hum, steady cheering, roars and "ohhh"s are cut from real hockey games by `audio/make-crowd.py` (`murmur.mp3` is several layers, so no single voice stands out). The crowd is always clearly there and gets louder as the home team nears the net (`buzz` and `update` in `js/audio.js`).
- The puck is carried out to the side of his stick (`carrySide` in `js/engine/data.js`) so his body doesn't hide it, and while he has it it's drawn against the blade itself (`bladePoint` in `js/render/players.js`), bigger from far away. The netting's shape is `netDepth`, used for how a goal stops in the net and for drawing it, so change them together.
- The netting over the glass behind each goal (`screen` in `js/render/rink.js`) is hidden while the camera is behind it.
- The ice reflects players, boards, nets and lamps (`js/render/mirror.js`): add anything new that should show in it to `show`. It's off on Low quality and when frames are slow (`ease`).
- Keeping it smooth: the match moves in 1/60-second steps, and `keep`/`between` in `js/main.js` draw everything part way between the last two (then put it back), so skating is even on any screen. `pace` in `js/render/renderer.js` draws less (`EASE`: sharpness, empty benches, fewer shadow updates) while frames are slow, and `warm` draws everything once before a game, because the first time is slow. `/games/sports/hockey/?fps` shows the speed and the graphics chip. Nothing slow may happen during play: faces, jerseys and textures are made ahead by `prep`, and the arena scoreboard is only redrawn while it's in the picture.
- Online, the host runs the game (`js/online-game.js`): anything new that the guest has to see must be added to `packState` and `Mirror`. The match must stay repeatable from its seed and snapshot (use its own random numbers, never `Math.random`), since saved games depend on it.

## Rhythm Runner track
- Every 16 beats the track changes its bend, walls and scenery at random (`BENDS`, `sectionAt`, `updateTrack` in `games/Rhythm-Runner/game.js`). Bends are only drawn, in the vertex shaders: any new material in the tunnel must go through `bendable`/`bendAll`, or it won't follow the track.

## Realtime Database
- Rules live in `database.rules.json` and are deployed by `.github/workflows/staff-roles.yml` (with `firestore.rules`). Deploying replaces every Realtime Database rule, so any new path must be added there. `lobbies` is Mastermind multiplayer; `footballRooms` is Football online multiplayer (`games/sports/football/js/online.js`).

## Staff roles
- Staff are listed in `.github/staff.json` (UID → role: owner, admin, developer, moderator, tester, staff), synced to `staffRoles/{uid}` by `.github/workflows/staff-roles.yml`. Any role passes the under-construction gates and shows a tag on leaderboards, except `staff`, which has the same access but no tag (`UNTAGGED_ROLES` in `worker/leaderboard.js` and the sync script; keep them in step). UIDs in its `hiddenFromLeaderboards` list never appear on any leaderboard (enforced in `worker/leaderboard.js` and the sync). The sync deletes `staffRoles` docs not in the file, so never add staff any other way. That workflow also runs on every `firestore.rules` change.

## Site footer
- The footer lives in `/_includes/site-footer.html` (styles in `/site-footer.css`). Pages add it with `{% include site-footer.html %}` just before `</body>`; edit the include, not individual pages.
- It goes on every page except the games and tools themselves (hub pages like `/games/mastermind/` and `/games/jeopardy/` keep it).

## Hosting
- The site is hosted on Cloudflare Workers, not GitHub Pages. `.github/workflows/deploy-cloudflare.yml` builds it with Jekyll (`bundle exec jekyll build` → `_site/`) on every push to `main` and deploys with `wrangler deploy` (config in `wrangler.jsonc`).
- Server-side code goes in `worker/index.js`; only `/api/*` requests run it. Secrets go in Cloudflare (`npx wrangler secret put NAME`), never in the repo.
- Repo-only files (docs, Firebase config, worker code) are listed under `exclude:` in `_config.yml` so they aren't published.
- Link to pages with site-relative paths (`/games/mastermind/`), not `carzzyapps.github.io` URLs.
- `admin.carzzyapps.com` uses a separate Firebase project: never share sign-in with it (excluded in `nav-bar.js` and `worker/shared-session.js`).
- Subdomains are separate repos with their own Workers: `admin`, `support` (CARZZYAPPS org) and `code` (CarzzyCoder). `support` builds with Jekyll and copies `_includes/navbar.html` and `site-footer.html` from this repo when it builds; `.github/workflows/update-subdomains.yml` starts that build whenever either changes, and loads `https://www.carzzyapps.com/nav-bar.js`, so keep `nav-bar.js` working when loaded from another origin (use `CZ_SITE` for links and redirects to the main site).
- Sign-in is shared across subdomains (`worker/shared-session.js` + the shared-session code in `nav-bar.js`). The navbar's name/photo go in the `cz_nav` cookie so subdomains can show them instantly. After a shared sign-in, only www pages reload; a subdomain page with its own Firebase should add `<meta name="cz-reload-on-shared-sign-in">` or listen for the `cz-shared-sign-in` event.

## Announcements
- Written in the Announcements workspace on `admin.carzzyapps.com` and shown on the home page by `/announcement-popup.js` (loaded by `nav-bar.js`). The admin page's preview copies its `.ap-*` styles, so change both together.

## Polls
- Polls are made in the Polls workspace on `admin.carzzyapps.com` (admin repo) and stored in the `ca-feedback-89122` project. `/poll-popup.js` (loaded by `nav-bar.js`) shows open ones on the home page to returning visitors who haven't answered. Each answer is saved with the visitor's username, or "Guest" if they're signed out; the popup tells signed-in visitors ("Sending as …") and the privacy policy covers it, so keep both in step. Never sign visitors in to that project (every account there is an admin).
- A game in progress should set `data-cz-busy` on an element so the feedback and poll popups don't interrupt it.

## Dialogs
- Never use `alert()`, `confirm()` or `prompt()`. Use an in-page modal instead, unless I say otherwise.
