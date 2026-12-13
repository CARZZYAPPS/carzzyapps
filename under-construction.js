// "Under construction" gate for pages that only staff may use for now.
//
// Usage: put this right after the navbar script, near the top of <body>:
//   <script src="/under-construction.js" data-feature="Jeopardy"></script>
//
// Everyone sees an "Under construction" screen over the page. Accounts with a
// staff role (staffRoles/{uid} { role } in Firestore, managed through
// .github/staff.json) can use the page normally. The navbar stays usable.
//
// Optional data-countdown="<launchCountdowns doc id>" shows that published
// launch countdown (from the launch countdowns project) on the gate, so
// everyone who opens the page can see when it comes out.
(function () {
    if (window.self !== window.top) return;

    const script = document.currentScript;
    const feature = (script && script.dataset.feature) || 'This page';
    // Optional data-roles="owner,admin" limits the page to those staff roles.
    const roles = ((script && script.dataset.roles) || '').split(',').map(r => r.trim()).filter(Boolean);
    const countdownId = (script && script.dataset.countdown) || '';
    const FIREBASE_VERSION = '10.14.0';
    const FIREBASE_CONFIG = {
        apiKey: 'AIzaSyAgu1uiobgixRWcvIja6bI1l6M2KQ36FL4',
        authDomain: 'www.carzzyapps.com',
        projectId: 'carzzy-apps'
    };

    const style = document.createElement('style');
    style.textContent = `
        #uc-gate { position: fixed; inset: 0; z-index: 998; display: flex; align-items: center; justify-content: center;
            padding: 96px 16px 16px; background: rgba(10, 10, 10, 0.97); color: #fff; text-align: center;
            font-family: 'Segoe UI', system-ui, sans-serif; }
        #uc-gate[hidden] { display: none; }
        #uc-gate .uc-box { max-width: 440px; padding: 30px 26px; border: 1px solid #00d1b2; border-radius: 16px;
            background: #111; box-shadow: 0 0 40px rgba(0, 209, 178, 0.15); }
        #uc-gate .uc-icon { font-size: 34px; line-height: 1; margin-bottom: 10px; }
        #uc-gate h2 { margin: 0 0 12px; color: #00d1b2; letter-spacing: 2px; font-size: 24px; }
        #uc-gate p { margin: 0 0 20px; line-height: 1.5; color: #ddd; }
        #uc-gate p.uc-warn { color: #ff6b6b; }
        #uc-gate .uc-actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
        #uc-gate a { display: inline-block; padding: 10px 20px; border-radius: 999px; font-weight: 700;
            text-decoration: none; border: 1.5px solid #00d1b2; }
        #uc-gate a.uc-primary { background: #00d1b2; color: #0a0a0a; }
        #uc-gate a.uc-secondary { color: #00d1b2; }
        #uc-gate a:hover { box-shadow: 0 0 18px rgba(0, 209, 178, 0.45); }
        #uc-gate .uc-countdown { margin: 0 0 20px; }
        #uc-gate .uc-countdown[hidden] { display: none; }
        #uc-gate .uc-countdown-label { margin: 0 0 10px; color: #aaa; font-size: 13px; font-weight: 700;
            letter-spacing: 1.2px; text-transform: uppercase; }
        #uc-gate .uc-timer { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
        #uc-gate .uc-unit { padding: 12px 4px 10px; border: 1px solid #2f3c37; border-radius: 10px; background: #0c1110; }
        #uc-gate .uc-unit strong { display: block; color: #00d1b2; font-size: 28px; line-height: 1;
            font-variant-numeric: tabular-nums; }
        #uc-gate .uc-unit span { display: block; margin-top: 6px; color: #888; font-size: 11px; font-weight: 600;
            letter-spacing: .8px; text-transform: uppercase; }
        #uc-gate .uc-countdown-date { margin: 10px 0 0; color: #aaa; font-size: 13px; }
        #uc-gate .uc-countdown-done { margin: 0; color: #00d1b2; font-weight: 700; }
    `;
    document.head.appendChild(style);

    const gate = document.createElement('div');
    gate.id = 'uc-gate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.setAttribute('aria-labelledby', 'uc-gate-title');
    gate.innerHTML = `
        <div class="uc-box">
            <div class="uc-icon" aria-hidden="true">🚧</div>
            <h2 id="uc-gate-title">UNDER CONSTRUCTION</h2>
            <p id="uc-gate-message">Checking access…</p>
            <div class="uc-countdown" id="uc-gate-countdown" hidden></div>
            <div class="uc-actions">
                <a class="uc-primary" id="uc-gate-signin" href="/auth/sign-in/" hidden>Sign in</a>
                <a class="uc-secondary" href="/">Back to home</a>
            </div>
        </div>`;

    const previousOverflow = document.documentElement.style.overflow;
    function show() {
        gate.hidden = false;
        document.documentElement.style.overflow = 'hidden';
    }
    function hide() {
        gate.hidden = true;
        document.documentElement.style.overflow = previousOverflow;
    }

    function mount() {
        document.body.appendChild(gate);
        show();
        const message = gate.querySelector('#uc-gate-message');
        const signIn = gate.querySelector('#uc-gate-signin');
        signIn.addEventListener('click', () => {
            try { sessionStorage.setItem('prevPage', location.href); } catch (e) { /* ignore */ }
        });

        function signedOut() {
            message.className = '';
            message.textContent = feature + ' is being worked on. Sign in with a staff account to use it.';
            signIn.textContent = 'Sign in';
            signIn.hidden = false;
        }
        function notAdmin() {
            message.className = 'uc-warn';
            message.textContent = "You're signed in, but your account doesn't have " + (roles.length ? 'access' : 'a staff role') + '. ' + feature + ' is only available to ' + (roles.length ? roles.join(' and ') + 's' : 'staff') + ' while it’s under construction.';
            signIn.textContent = 'Sign in with a different account';
            signIn.hidden = false;
        }

        if (countdownId) showCountdown(gate.querySelector('#uc-gate-countdown'));

        const base = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/';
        Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')])
            .then(([appSdk, authSdk, fsSdk]) => {
                const app = appSdk.getApps().length ? appSdk.getApp() : appSdk.initializeApp(FIREBASE_CONFIG);
                const db = fsSdk.getFirestore(app);
                authSdk.onAuthStateChanged(authSdk.getAuth(app), async user => {
                    if (!user || user.isAnonymous) { show(); return signedOut(); }
                    try {
                        const snap = await fsSdk.getDoc(fsSdk.doc(db, 'staffRoles', user.uid));
                        if (snap.exists() && typeof snap.data().role === 'string' && snap.data().role
                            && (!roles.length || roles.includes(snap.data().role))) return hide();
                    } catch (error) {
                        console.warn('Could not check staff role.', error);
                    }
                    show();
                    notAdmin();
                });
            })
            .catch(error => {
                console.warn('Could not check access:', error);
                signedOut();
            });
    }

    // Reads the public launch countdown with Firestore's REST API, so it
    // doesn't need a second Firebase app on the page. Only published
    // countdowns are shown.
    function showCountdown(box) {
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(countdownId)) return;
        const url = 'https://firestore.googleapis.com/v1/projects/ca-feedback-89122/databases/(default)/documents/launchCountdowns/'
            + countdownId + '?key=AIzaSyC-p2GVENAFsrrRU7owYuLcxXx5dlpYUp4';
        fetch(url)
            .then(response => response.ok ? response.json() : null)
            .then(data => {
                const fields = data && data.fields;
                if (!fields || !fields.status || fields.status.stringValue !== 'published') return;
                const target = new Date(fields.targetAt && fields.targetAt.timestampValue);
                if (Number.isNaN(target.getTime())) return;
                renderCountdown(box, target);
            })
            .catch(error => console.warn('Could not load the launch countdown.', error));
    }

    function renderCountdown(box, target) {
        box.replaceChildren();
        if (target.getTime() <= Date.now()) {
            const done = document.createElement('p');
            done.className = 'uc-countdown-done';
            done.textContent = feature + ' is launching now. Refresh the page in a moment to play.';
            box.append(done);
            box.hidden = false;
            return;
        }
        const label = document.createElement('p');
        label.className = 'uc-countdown-label';
        label.textContent = feature + ' launches in';
        const timer = document.createElement('div');
        timer.className = 'uc-timer';
        timer.setAttribute('role', 'timer');
        const values = ['Days', 'Hours', 'Minutes', 'Seconds'].map(name => {
            const unit = document.createElement('div');
            unit.className = 'uc-unit';
            const value = document.createElement('strong');
            const unitLabel = document.createElement('span');
            unitLabel.textContent = name;
            unit.append(value, unitLabel);
            timer.append(unit);
            return value;
        });
        const date = document.createElement('p');
        date.className = 'uc-countdown-date';
        date.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' }).format(target);
        box.append(label, timer, date);
        box.hidden = false;

        const tick = () => {
            const remaining = target.getTime() - Date.now();
            if (remaining <= 0) {
                clearInterval(interval);
                renderCountdown(box, target);
                return;
            }
            const parts = [
                Math.floor(remaining / 86400000),
                Math.floor((remaining % 86400000) / 3600000),
                Math.floor((remaining % 3600000) / 60000),
                Math.floor((remaining % 60000) / 1000)
            ];
            parts.forEach((part, index) => {
                const text = index ? String(part).padStart(2, '0') : String(part);
                if (values[index].textContent !== text) values[index].textContent = text;
            });
        };
        const interval = setInterval(tick, 1000);
        tick();
    }

    if (document.body) mount();
    else document.addEventListener('DOMContentLoaded', mount);
})();
