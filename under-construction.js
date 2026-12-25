// "Under construction" screen for pages that only staff may use for now. It
// looks like the /Under-Construction/ page and leaves the navbar usable.
//
// Usage: put this right after the navbar script, near the top of <body>:
//   <script src="/under-construction.js?v=2" data-feature="Jeopardy"></script>
//
// To show a countdown on the screen and open the page to everyone when it
// ends, add data-countdown with a link to a countdown:
//   data-countdown="https://www.carzzyapps.com/launch-countdowns/?id=abc123"
// Share links from /tools/carzzy-countdown/ (?c=...) work too. The time of a launch
// countdown is read live, so changing it there needs no change here. Once it's
// over the page stays open, as long as that countdown stays published.
//
// Or give the time itself: data-open-at="2026-12-14T00:00:00Z".
//
// Signed-in accounts with a staff role (staffRoles/{uid} { role } in Firestore,
// managed through .github/staff.json) skip the screen. data-roles="owner,admin"
// limits that to those roles.
(function () {
    if (window.self !== window.top) return;

    const data = (document.currentScript && document.currentScript.dataset) || {};
    const feature = data.feature || 'This page';
    const roles = (data.roles || '').split(',').map(r => r.trim()).filter(Boolean);
    const FIREBASE_VERSION = '10.14.0';
    const FIREBASE_CONFIG = {
        apiKey: 'AIzaSyAgu1uiobgixRWcvIja6bI1l6M2KQ36FL4',
        authDomain: 'www.carzzyapps.com',
        projectId: 'carzzy-apps'
    };
    // Launch countdowns live in the admin site's Firebase project; published ones are public.
    const COUNTDOWN_DOCS = 'https://firestore.googleapis.com/v1/projects/ca-feedback-89122/databases/(default)/documents/launchCountdowns/';
    const COUNTDOWN_KEY = 'AIzaSyC-p2GVENAFsrrRU7owYuLcxXx5dlpYUp4';

    let openAt = Date.parse(data.openAt || ''); // NaN = no known opening time
    let isStaff = false;
    const isOpen = () => Number.isFinite(openAt) && Date.now() >= openAt;

    // Read the countdown link.
    let countdownId = '';
    if (data.countdown) {
        try {
            const params = new URL(data.countdown, location.href).searchParams;
            const shared = params.get('c');
            if (shared) {
                // A "+" in the base64 may have been turned into a space.
                const payload = decodeURIComponent(shared).replace(/ /g, '+');
                openAt = Number(JSON.parse(atob(payload)).timestamp) || NaN;
            } else {
                countdownId = params.get('id') || '';
            }
            if (!shared && !countdownId) throw new Error('No countdown in the link.');
        } catch (error) {
            console.warn('Could not read the data-countdown link.', error);
        }
    }

    // The last known time is remembered, so the screen doesn't flash up again
    // on later visits once the countdown is over.
    const cacheKey = 'uc-countdown:' + countdownId;
    if (countdownId) {
        try { openAt = parseInt(localStorage.getItem(cacheKey), 10); } catch (e) { /* ignore */ }
    }
    if (isOpen() && !countdownId) return;

    const style = document.createElement('style');
    style.textContent = `
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap');
        #uc-gate, #uc-gate * { box-sizing: border-box; }
        #uc-gate { position: fixed; inset: 0; z-index: 998; display: flex; flex-direction: column; align-items: center;
            padding: 80px 0 0; overflow: hidden auto; color: #fff; text-align: center; font-family: 'Inter', sans-serif;
            background: radial-gradient(circle at center, #1a1a1a 0%, #0a0a0a 100%); user-select: none; -webkit-user-select: none; }
        #uc-gate[hidden], #uc-gate [hidden] { display: none !important; }
        #uc-gate::before { content: ""; position: fixed; inset: 0; pointer-events: none; opacity: 0.05;
            background-image: radial-gradient(#00d1b2 1px, transparent 1px); background-size: 50px 50px; }
        #uc-gate .uc-box { position: relative; margin: auto 0; padding: 2rem; max-width: 600px; animation: ucFadeIn 1.2s ease-out; }
        #uc-gate .uc-gear { display: block; margin: 0 auto 2.5rem; animation: ucRotate 15s linear infinite;
            filter: drop-shadow(0 0 10px rgba(0, 209, 178, 0.3)); }
        #uc-gate h2 { margin: 0; color: #00d1b2; font: 700 clamp(1.8rem, 5vw, 2.5rem)/1.2 'Inter', sans-serif; text-transform: uppercase;
            letter-spacing: 0.15em; text-shadow: 0 0 20px rgba(0, 209, 178, 0.4); animation: ucPulse 3s ease-in-out infinite; }
        #uc-gate p { margin: 1.5rem 0 3rem; color: #888; font: 400 clamp(0.9rem, 2vw, 1.1rem)/1.6 'Inter', sans-serif; letter-spacing: 0.1em; }
        #uc-gate .uc-timer { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin: -1rem 0 3rem; }
        #uc-gate .uc-unit { padding: 16px 4px 12px; border: 1px solid rgba(0, 209, 178, 0.35); border-radius: 14px; background: rgba(0, 0, 0, 0.45); }
        #uc-gate .uc-unit b { display: block; color: #00d1b2; font-size: clamp(1.7rem, 7vw, 2.8rem); line-height: 1; font-weight: 700;
            font-variant-numeric: tabular-nums; }
        #uc-gate .uc-unit small { display: block; margin-top: 8px; color: #888; font-size: clamp(9px, 2.4vw, 11px); font-weight: 700;
            letter-spacing: 0.08em; text-transform: uppercase; }
        #uc-gate a { display: inline-block; padding: 1.2rem 2.5rem; border: 2px solid #00d1b2; border-radius: 100px; background: transparent;
            color: #00d1b2; font-size: 0.9rem; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; text-decoration: none;
            transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275); }
        #uc-gate a:hover, #uc-gate a:focus-visible { background: #00d1b2; color: #0a0a0a; box-shadow: 0 0 30px rgba(0, 209, 178, 0.6); transform: translateY(-3px); }
        @keyframes ucFadeIn { from { opacity: 0; transform: translateY(30px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes ucPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.8; } }
        @keyframes ucRotate { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { #uc-gate .uc-box, #uc-gate .uc-gear, #uc-gate h2 { animation: none; } }
    `;
    document.head.appendChild(style);

    const gate = document.createElement('div');
    gate.id = 'uc-gate';
    gate.hidden = true;
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.setAttribute('aria-labelledby', 'uc-gate-title');
    gate.innerHTML = `
        <div class="uc-box">
            <svg class="uc-gear" width="100" height="100" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="#00d1b2" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path>
                <circle cx="12" cy="12" r="3"></circle>
            </svg>
            <h2 id="uc-gate-title"></h2>
            <p>We are working hard to bring you something amazing.<br><span id="uc-gate-message"></span></p>
            <div class="uc-timer" role="timer" aria-label="Time until this page opens" hidden>
                <div class="uc-unit"><b></b><small>Days</small></div>
                <div class="uc-unit"><b></b><small>Hours</small></div>
                <div class="uc-unit"><b></b><small>Minutes</small></div>
                <div class="uc-unit"><b></b><small>Seconds</small></div>
            </div>
            <a href="/">View Our Other Games</a>
        </div>`;
    gate.querySelector('#uc-gate-title').textContent = feature + ' is Under Construction';
    const box = gate.querySelector('.uc-box');
    const message = gate.querySelector('#uc-gate-message');
    const timer = gate.querySelector('.uc-timer');
    const values = timer.querySelectorAll('b');

    // Shows or hides the screen and updates the countdown. Runs every second.
    let previousOverflow = '';
    function update() {
        const hide = isStaff || isOpen();
        if (hide !== gate.hidden) {
            gate.hidden = hide;
            if (!hide) previousOverflow = document.documentElement.style.overflow;
            document.documentElement.style.overflow = hide ? previousOverflow : 'hidden';
        }
        if (hide) return;

        const counting = Number.isFinite(openAt);
        timer.hidden = !counting;
        const text = counting ? 'It opens in:' : 'Please come back later!';
        if (message.textContent !== text) message.textContent = text;
        if (!counting) return;
        const seconds = Math.ceil((openAt - Date.now()) / 1000);
        [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60].forEach((n, i) => {
            const value = i ? String(n).padStart(2, '0') : String(n);
            if (values[i].textContent !== value) values[i].textContent = value;
        });
    }

    async function loadCountdown() {
        try {
            const response = await fetch(COUNTDOWN_DOCS + encodeURIComponent(countdownId) + '?key=' + COUNTDOWN_KEY, { cache: 'no-store' });
            if (response.status === 403 || response.status === 404) {
                console.warn('The data-countdown countdown is not published.');
                openAt = NaN;
            } else {
                if (!response.ok) throw new Error('HTTP ' + response.status);
                const fields = (await response.json()).fields || {};
                openAt = Date.parse(fields.targetAt && fields.targetAt.timestampValue);
            }
            try {
                if (Number.isFinite(openAt)) localStorage.setItem(cacheKey, String(openAt));
                else localStorage.removeItem(cacheKey);
            } catch (e) { /* ignore */ }
        } catch (error) {
            console.warn('Could not load the countdown; trying again soon.', error);
            setTimeout(loadCountdown, 15000);
        }
        box.hidden = false;
        update();
    }

    function checkStaff() {
        const base = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/';
        Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')])
            .then(([appSdk, authSdk, fsSdk]) => {
                const app = appSdk.getApps().length ? appSdk.getApp() : appSdk.initializeApp(FIREBASE_CONFIG);
                const db = fsSdk.getFirestore(app);
                authSdk.onAuthStateChanged(authSdk.getAuth(app), async user => {
                    let role = '';
                    if (user && !user.isAnonymous) {
                        try {
                            const snap = await fsSdk.getDoc(fsSdk.doc(db, 'staffRoles', user.uid));
                            role = (snap.exists() && snap.data().role) || '';
                        } catch (error) {
                            console.warn('Could not check staff role.', error);
                        }
                    }
                    isStaff = typeof role === 'string' && role !== '' && (!roles.length || roles.includes(role));
                    update();
                });
            })
            .catch(error => console.warn('Could not check access:', error));
    }

    function mount() {
        document.body.appendChild(gate);
        if (countdownId) {
            // With no remembered time, keep the text back for a moment so the
            // screen doesn't flash up when the countdown is already over.
            if (!Number.isFinite(openAt)) {
                box.hidden = true;
                setTimeout(() => { box.hidden = false; }, 2500);
            }
            loadCountdown();
        }
        update();
        setInterval(update, 1000);
        checkStaff();
    }

    if (document.body) mount();
    else document.addEventListener('DOMContentLoaded', mount);
})();
