// Shared site script: loads the feedback, poll and announcement popups and runs the navbar
// (current-page highlight, account dropdown, mobile drawer, sign-in state).
// The navbar markup itself is built into each page by Jekyll from
// _includes/navbar.html, so it shows up without waiting for this script.

// Subdomains (e.g. support.carzzyapps.com) load this script from
// www.carzzyapps.com. SITE is where it came from, so links and redirects
// below go to the main site; on the main site it's just this origin.
const CZ_SITE = document.currentScript ? new URL(document.currentScript.src).origin : location.origin;
const CZ_ON_MAIN_SITE = CZ_SITE === location.origin;

// The feedback form only works on the main site (it talks to its parent
// page with same-origin messages); elsewhere the footer link just opens it.
if (CZ_ON_MAIN_SITE) {
    // When this browser first visited, so /poll-popup.js can skip brand-new
    // visitors. Must run before feedback-popup.js, which saves its own keys on
    // a first visit. People who visited before this was added are recognized
    // by the date in tracker.js's userToken or by the feedback popup's key.
    try {
        if (!localStorage.getItem('carzzyFirstSeenAt')) {
            const tokenTime = /^user_(\d{13})_/.exec(localStorage.getItem('userToken') || '');
            const visitedBefore = localStorage.getItem('carzzyFeedbackSubmitted') !== null;
            localStorage.setItem('carzzyFirstSeenAt', tokenTime ? tokenTime[1] : visitedBefore ? '1' : String(Date.now()));
        }
    } catch (error) { /* storage blocked: polls stay hidden */ }

    const announcementPopupScript = document.createElement('script');
    announcementPopupScript.src = '/announcement-popup.js';
    document.head.appendChild(announcementPopupScript);

    const pollPopupScript = document.createElement('script');
    pollPopupScript.src = '/poll-popup.js';
    document.head.appendChild(pollPopupScript);

    const feedbackPopupScript = document.createElement('script');
    feedbackPopupScript.src = '/feedback-popup.js';
    document.head.appendChild(feedbackPopupScript);
}

(function () {
    // Same Firebase project the /auth pages sign people in to. The navbar uses
    // its own SDK version so its app never clashes with a page's own
    // initializeApp() call; sign-in state is still shared (same site storage).
    const FIREBASE_VERSION = '10.14.0';
    const FIREBASE_CONFIG = {
        apiKey: 'AIzaSyAgu1uiobgixRWcvIja6bI1l6M2KQ36FL4',
        authDomain: 'www.carzzyapps.com',
        projectId: 'carzzy-apps'
    };
    const CACHE_KEY = 'czNavUser';

    let auth = null;
    let firebaseAuth = null;

    // ---------- Sign-in shared by all carzzyapps.com subdomains ----------
    // Firebase keeps sign-in per origin (www.carzzyapps.com and
    // games.carzzyapps.com each have their own), so the site also keeps a
    // sign-in cookie for the whole domain (worker/shared-session.js) and
    // this keeps the two in step:
    // - signed in here, no cookie yet: start the shared session;
    // - cookie for someone this page isn't signed in as: sign in as them
    //   with a custom token (and on www, reload so the page's own Firebase
    //   sees it; see reloadForSharedSignIn);
    // - this origin's user was signed out (here or by another page's own
    //   Firebase), or the cookie went away: end it on the other side too.
    // SHARED_KEY remembers which user this origin last matched to the cookie,
    // which tells "signed out elsewhere" apart from "just signed in here".
    const SHARED_KEY = 'czSharedUid';
    const SHARED_REFRESHED_KEY = 'czSharedRefreshed';
    const SHARED_ADOPT_KEY = 'czSharedAdopt';
    const NAV_COOKIE = 'cz_nav';
    const SHARED_API = (() => {
        const src = document.currentScript && document.currentScript.src;
        const origin = src ? new URL(src).origin : location.origin;
        // Only on the real site: the API isn't there on localhost. Not on
        // admin.carzzyapps.com, which signs in to a separate Firebase project.
        return /^https:\/\/([a-z0-9-]+\.)*carzzyapps\.com$/.test(origin) && location.hostname !== 'admin.carzzyapps.com'
            ? 'https://www.carzzyapps.com/api/auth/' : null;
    })();
    let sharedBusy = false;
    let tokenPrefetch = null;

    // After signing in or out from the shared session, www pages reload so
    // their own Firebase (a separate copy from the navbar's) sees it. Other
    // subdomains only reload if the page asks with
    // <meta name="cz-reload-on-shared-sign-in">; either way the navbar fires
    // a "cz-shared-sign-in" event on window.
    function reloadForSharedSignIn() {
        window.dispatchEvent(new Event('cz-shared-sign-in'));
        if (!CZ_ON_MAIN_SITE && !document.querySelector('meta[name="cz-reload-on-shared-sign-in"]')) return false;
        location.reload();
        return true;
    }

    function recentlyAdopted() {
        const last = storageGet(sessionStorage, SHARED_ADOPT_KEY);
        return !!last && Date.now() - Number(last) < 15000;
    }

    // On a page that's about to sign in from the shared session, ask for the
    // custom token while Firebase is still loading instead of after.
    function prefetchSharedToken() {
        if (!SHARED_API || recentlyAdopted()) return;
        const cookie = readSharedCookie();
        if (cookie && storageGet(localStorage, SHARED_KEY) !== cookie.uid) {
            tokenPrefetch = sharedPost('custom-token').catch(() => null);
        }
    }

    function storageGet(store, key) { try { return store.getItem(key); } catch (e) { return null; } }
    function storageSet(store, key, value) {
        try { value === null ? store.removeItem(key) : store.setItem(key, value); } catch (e) { /* ignore */ }
    }

    // { uid, remember } from the cz_uid cookie, or null.
    function readSharedCookie() {
        const c = document.cookie.split(/;\s*/).find(c => c.startsWith('cz_uid='));
        const value = c ? decodeURIComponent(c.slice(7)) : '';
        const i = value.lastIndexOf(':');
        if (i < 1) return null;
        return { uid: value.slice(0, i), remember: value.slice(i + 1) === '1' };
    }

    function sharedPost(path, body) {
        return fetch(SHARED_API + path, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {})
        }).then(r => r.json().then(data => ({ ok: r.ok, data })));
    }

    function wantsRemember() { return storageGet(localStorage, 'signIn') === 'true'; }

    function startSharedSession(u) {
        return u.getIdToken()
            .then(idToken => sharedPost('session', { idToken, remember: wantsRemember() }))
            .then(({ ok }) => {
                if (!ok) return;
                storageSet(localStorage, SHARED_KEY, u.uid);
                storageSet(localStorage, SHARED_REFRESHED_KEY, String(Date.now()));
            });
    }

    function endSharedSession() {
        storageSet(localStorage, SHARED_KEY, null);
        if (!SHARED_API || !readSharedCookie()) return Promise.resolve();
        return sharedPost('sign-out').catch(() => {});
    }

    // Signs this origin in as the cookie's user, then reloads.
    // Returns true if the page is reloading.
    function adoptSharedSession(cookie) {
        // Don't loop if signing in keeps failing.
        const prefetched = tokenPrefetch;
        tokenPrefetch = null;
        if (!prefetched && recentlyAdopted()) return Promise.resolve(false);
        storageSet(sessionStorage, SHARED_ADOPT_KEY, String(Date.now()));
        return (prefetched || sharedPost('custom-token')).then(result => {
            const { ok, data } = result || {};
            if (!ok || !data.customToken) return false;
            const signOutFirst = auth.currentUser ? firebaseAuth.signOut(auth) : Promise.resolve();
            return signOutFirst
                .then(() => firebaseAuth.signInWithCustomToken(auth, data.customToken))
                .then(() => {
                    storageSet(localStorage, SHARED_KEY, data.uid);
                    storageSet(localStorage, SHARED_REFRESHED_KEY, String(Date.now()));
                    storageSet(localStorage, 'signIn', data.remember ? 'true' : null);
                    return reloadForSharedSignIn();
                });
        });
    }

    // Brings this origin and the shared cookie in step. Resolves true if the
    // page is about to reload.
    function syncSharedSession(u) {
        if (!SHARED_API || sharedBusy) return Promise.resolve(false);
        if (u && u.isAnonymous) return Promise.resolve(false);   // guests stay on this origin
        const cookie = readSharedCookie();
        const known = storageGet(localStorage, SHARED_KEY);
        let work = null;

        if (u && cookie && cookie.uid === u.uid) {
            storageSet(localStorage, SHARED_KEY, u.uid);
            // Keep "Stay signed in" sessions alive, and follow a change to it.
            const refreshed = Number(storageGet(localStorage, SHARED_REFRESHED_KEY)) || 0;
            const remember = wantsRemember();
            if (remember !== cookie.remember || Date.now() - refreshed > 86400000) {
                work = () => sharedPost('session/refresh', { remember }).then(({ ok }) => {
                    if (ok) storageSet(localStorage, SHARED_REFRESHED_KEY, String(Date.now()));
                    return false;
                });
            }
        } else if (u && !cookie) {
            work = known === u.uid
                // Signed out on another subdomain (or the session ran out).
                ? () => firebaseAuth.signOut(auth).then(() => {
                    storageSet(localStorage, SHARED_KEY, null);
                    writeCache(null);
                    storageSet(localStorage, 'signIn', null);
                    return reloadForSharedSignIn();
                })
                // Signed in here.
                : () => startSharedSession(u).then(() => false);
        } else if (u && cookie) {
            work = known === cookie.uid
                // Switched account here.
                ? () => startSharedSession(u).then(() => false)
                // Switched account on another subdomain.
                : () => adoptSharedSession(cookie);
        } else if (cookie) {
            work = known === cookie.uid
                // Signed out here.
                ? () => endSharedSession().then(() => false)
                // Signed in on another subdomain.
                : () => adoptSharedSession(cookie);
        } else if (known) {
            storageSet(localStorage, SHARED_KEY, null);
        }

        if (!work) return Promise.resolve(false);
        sharedBusy = true;
        return work()
            .catch(error => { console.warn('Could not sync sign-in across subdomains:', error); return false; })
            .then(reloading => { if (!reloading) sharedBusy = false; return reloading; });
    }

    // ---------- Return-to page ----------
    // Every page saves itself as prevPage (per tab), so signing in or up
    // brings people back to the last page they were on. Pages that are part
    // of signing in don't, and nor does any page with
    // <meta name="cz-no-return"> (e.g. the 404 page).
    const NO_RETURN_PATHS = [
        '/auth/sign-in', '/auth/sign-up', '/auth/choose-username',
        '/auth/action', '/auth/reset-password', '/auth/verify-email'
    ];

    // Pages on other subdomains can't share sessionStorage with www, so their
    // links to the /auth pages carry the page in ?return=, and www saves it
    // as prevPage. Only carzzyapps.com addresses are taken (not admin).
    const RETURN_PARAM = 'return';
    function isReturnableUrl(url) {
        try {
            const u = new URL(url);
            return u.protocol === 'https:' && /(^|\.)carzzyapps\.com$/.test(u.hostname) &&
                !/(^|\.)admin\.carzzyapps\.com$/.test(u.hostname);
        } catch (e) { return false; }
    }
    function takeReturnParam() {
        const params = new URLSearchParams(location.search);
        const target = params.get(RETURN_PARAM);
        if (target === null) return;
        if (isReturnableUrl(target)) {
            try { sessionStorage.setItem('prevPage', target); } catch (e) { /* ignore */ }
        }
        params.delete(RETURN_PARAM);
        const query = params.toString();
        history.replaceState(history.state, '', location.pathname + (query ? '?' + query : '') + location.hash);
    }
    function withReturn(url) {
        const u = new URL(url, location.href);
        u.searchParams.set(RETURN_PARAM, location.href);
        return u.href;
    }
    function addReturnToAuthLinks() {
        if (CZ_ON_MAIN_SITE) return;
        document.querySelectorAll('a[href]').forEach(a => {
            const u = new URL(a.href, location.href);
            if (u.origin === CZ_SITE && u.pathname.startsWith('/auth/')) a.href = withReturn(u.href);
        });
    }
    if (CZ_ON_MAIN_SITE) takeReturnParam();

    function rememberPage() {
        const here = location.pathname.toLowerCase();
        if (NO_RETURN_PATHS.some(path => here.startsWith(path))) return;
        if (document.querySelector('meta[name="cz-no-return"]')) return;
        try { sessionStorage.setItem('prevPage', location.href); } catch (e) { /* ignore */ }
    }
    rememberPage();

    function normalisePath(path) {
        path = decodeURIComponent(path).toLowerCase().replace(/index\.html$/, '');
        return path.endsWith('/') ? path : path + '/';
    }

    function markCurrentPage() {
        const here = normalisePath(location.pathname);
        // Only the closest match in each menu: on /games/Leaderboards/ that's
        // Leaderboards, not Games as well.
        ['.cz-link', '.cz-drawer-link'].forEach(selector => {
            let best = null;
            let bestLength = 0;
            document.querySelectorAll(selector).forEach(link => {
                if (new URL(link.href).origin !== location.origin) return;
                const target = normalisePath(new URL(link.href).pathname);
                const isCurrent = target === '/' ? here === '/' : here.startsWith(target);
                if (isCurrent && target.length > bestLength) { best = link; bestLength = target.length; }
            });
            if (best) best.setAttribute('aria-current', 'page');
        });
    }

    // ---------- Signed-in state ----------

    // The navbar's name, email and photo are also kept in the cz_nav cookie
    // for all of carzzyapps.com, so another subdomain can show them (and the
    // photo the person chose) straight away, before Firebase has loaded.
    function readNavCookie() {
        const c = document.cookie.split(/;\s*/).find(c => c.startsWith(NAV_COOKIE + '='));
        try { return c ? JSON.parse(decodeURIComponent(c.slice(NAV_COOKIE.length + 1))) : null; } catch (e) { return null; }
    }

    function writeNavCookie(user) {
        if (!SHARED_API) return;
        const value = user ? encodeURIComponent(JSON.stringify(user)) : '';
        document.cookie = NAV_COOKIE + '=' + value + '; Domain=carzzyapps.com; Path=/; Secure; SameSite=Lax; Max-Age=' +
            (user ? 30 * 86400 : 0);
    }

    function readCache() {
        let cached = null;
        try { cached = JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (e) { /* ignore */ }
        if (!SHARED_API) return cached;
        const shared = readSharedCookie();
        if (!shared) return cached;   // e.g. signed in here a moment ago, cookie not set yet
        const nav = readNavCookie();
        if (nav && nav.uid === shared.uid) return nav;
        return cached && cached.uid === shared.uid ? cached : null;
    }

    function writeCache(user) {
        try {
            if (user) localStorage.setItem(CACHE_KEY, JSON.stringify(user));
            else localStorage.removeItem(CACHE_KEY);
        } catch (e) { /* storage blocked: the navbar still works, it just can't remember */ }
        writeNavCookie(user);
    }

    function showUser(user) {
        const state = user ? 'in' : 'out';
        document.querySelectorAll('.cz-nav, .cz-drawer-backdrop').forEach(el => { el.dataset.auth = state; });
        if (!user) return;

        const name = user.name || 'Account';
        document.querySelectorAll('[data-cz-name]').forEach(el => { el.textContent = name; });
        document.querySelectorAll('[data-cz-email]').forEach(el => {
            el.textContent = user.email || '';
            el.hidden = !user.email;
        });
        document.querySelectorAll('[data-cz-avatar]').forEach(el => {
            el.textContent = '';
            if (user.photo) {
                const img = document.createElement('img');
                img.src = user.photo;
                img.alt = '';
                img.referrerPolicy = 'no-referrer';
                img.onerror = () => { el.textContent = name.charAt(0); };
                el.appendChild(img);
            } else {
                el.textContent = name.charAt(0);
            }
        });
        const button = document.querySelector('.cz-account-button');
        if (button) button.setAttribute('aria-label', 'Account menu for ' + name);
    }

    function userFromFirebase(u) {
        if (!u || u.isAnonymous) return null;
        // Right after Google sign-in, the Google name is on the profile for a
        // moment until /auth/google.js swaps in the username. That only
        // happens on /auth pages, so hide it there, unless it's also the
        // person's username (remembered by /auth/google.js).
        const google = u.providerData.find(p => p.providerId === 'google.com');
        const onAuthPage = location.pathname.startsWith('/auth/');
        let knownUsername = null;
        try { knownUsername = localStorage.getItem('czUsername:' + u.uid); } catch (e) { /* ignore */ }
        const isGoogleName = google && u.displayName === google.displayName && u.displayName !== knownUsername;
        const name = onAuthPage && isGoogleName ? '' : u.displayName;
        // The Google photo shows only for people who chose it as their
        // picture (saved by /auth/google.js). A browser that doesn't know yet
        // hides it until findChosenPhoto has looked the choice up.
        // On another subdomain that choice isn't stored, so go by the photo
        // the main site put in the cz_nav cookie.
        let choseGooglePhoto = false;
        const savedChoice = storageGet(localStorage, 'czGooglePhoto:' + u.uid);
        if (savedChoice !== null) {
            choseGooglePhoto = savedChoice === '1';
        } else if (google) {
            const nav = readNavCookie();
            choseGooglePhoto = !!(nav && nav.uid === u.uid && nav.photo && nav.photo === google.photoURL);
        }
        const photo = google && u.photoURL === google.photoURL && !choseGooglePhoto ? '' : u.photoURL;
        return {
            uid: u.uid,
            name: name || (u.email ? u.email.split('@')[0] : 'Account'),
            email: u.email || '',
            photo: photo || ''
        };
    }

    // The choice to use a Google photo is remembered per browser, so one the
    // person just signed in on may not have it, or has an old one. When their
    // Google photo is being hidden, look the choice up in their public
    // usernames/{uid} record and draw the right picture.
    function findChosenPhoto(u, user) {
        if (!user || user.photo || !u.photoURL) return;
        const hiddenPhoto = u.photoURL;
        fetch('https://firestore.googleapis.com/v1/projects/' + FIREBASE_CONFIG.projectId +
            '/databases/(default)/documents/usernames/' + encodeURIComponent(u.uid) +
            '?mask.fieldPaths=useGooglePhoto&mask.fieldPaths=uploadedPhotoURL')
            .then(response => response.ok ? response.json() : null)
            .then(record => {
                const fields = (record && record.fields) || {};
                const usesGoogle = !!fields.useGooglePhoto && fields.useGooglePhoto.booleanValue === true;
                const photo = usesGoogle ? u.photoURL : fields.uploadedPhotoURL && fields.uploadedPhotoURL.stringValue;
                // Signed out, or the picture changed, while that was loading.
                if (!photo || auth.currentUser !== u || u.photoURL !== hiddenPhoto) return;
                if (usesGoogle) storageSet(localStorage, 'czGooglePhoto:' + u.uid, '1');
                const updated = Object.assign({}, userFromFirebase(u), { photo });
                writeCache(updated);
                showUser(updated);
            })
            .catch(() => {});   // offline: the initial stays until next time
    }

    // Anyone signed in without a username (Google accounts start without one;
    // their Google name is removed on purpose, see /auth/google.js) is sent to
    // choose-username from any page, then brought back to it. Only the pages
    // needed to finish signing in are skipped.
    // (Don't compare against the Google name here: a username can match it,
    // and choose-username would send them straight back, in a loop.)
    const USERNAME_NOT_REQUIRED = ['/auth/sign-in', '/auth/sign-up', '/auth/choose-username', '/auth/action', '/auth/verify-email'];

    function needsUsername(u) {
        if (!u || u.isAnonymous) return false;
        const here = location.pathname.toLowerCase();
        if (USERNAME_NOT_REQUIRED.some(path => here.startsWith(path))) return false;
        if (!u.displayName) return true;
        // /auth/google.js notes the username at Google sign-in ("" = none yet),
        // which catches a Google name still sitting on the profile.
        let knownUsername = null;
        try { knownUsername = localStorage.getItem('czUsername:' + u.uid); } catch (e) { /* ignore */ }
        return knownUsername === '';
    }

    // Anyone signed in with an email address they haven't verified is sent to
    // verify-email from any page, then brought back to it. The server refuses
    // them too (firestore.rules, database.rules.json and isUnverified in
    // worker/shared-session.js). The pages for signing in, getting help and
    // reading the terms stay open. Guests have no email to verify.
    const VERIFIED_NOT_REQUIRED = [
        '/auth/sign-in', '/auth/sign-up', '/auth/choose-username', '/auth/action',
        '/auth/reset-password', '/auth/verify-email',
        '/contact-us', '/privacy-policy', '/terms-of-use'
    ];

    function needsVerifiedEmail(u) {
        if (!u || u.isAnonymous || u.emailVerified) return Promise.resolve(false);
        const here = location.pathname.toLowerCase();
        if (location.hostname === 'support.carzzyapps.com') return Promise.resolve(false);
        if (VERIFIED_NOT_REQUIRED.some(path => here.startsWith(path))) return Promise.resolve(false);
        // They may have verified on another device since this was saved here.
        return u.reload().then(() => {
            if (!u.emailVerified) return true;
            return u.getIdToken(true).then(() => false);   // the server goes by the token
        }).catch(() => false);   // offline: the server still checks
    }

    function sendToAuthPage(path) {
        try { sessionStorage.setItem('prevPage', location.href); } catch (e) { /* ignore */ }
        location.replace(CZ_ON_MAIN_SITE ? path : withReturn(CZ_SITE + path));
    }

    function watchSignIn() {
        prefetchSharedToken();
        const base = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/';
        Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')])
            .then(([appSdk, authSdk]) => {
                const app = appSdk.getApps().length ? appSdk.getApp() : appSdk.initializeApp(FIREBASE_CONFIG);
                firebaseAuth = authSdk;
                // Watch sign-in state only. getAuth() would also handle Google's
                // full-window sign-in and could take the result before the
                // sign-in page does, so leave out the popup/redirect handler.
                try {
                    auth = authSdk.initializeAuth(app, {
                        persistence: [authSdk.indexedDBLocalPersistence, authSdk.browserLocalPersistence, authSdk.browserSessionPersistence]
                    });
                } catch (e) {
                    auth = authSdk.getAuth(app);
                }
                // The /auth pages change the name and photo with their own copy
                // of Firebase; reload and redraw when they say so.
                window.addEventListener('cz-profile-changed', () => {
                    const u = auth.currentUser;
                    if (!u) return;
                    u.reload().catch(() => {}).then(() => {
                        const user = userFromFirebase(auth.currentUser);
                        writeCache(user);
                        showUser(user);
                        findChosenPhoto(auth.currentUser, user);
                    });
                });
                authSdk.onAuthStateChanged(auth, u => {
                    // While syncing, changes are our own sign-in/out (the page then reloads).
                    if (sharedBusy) return showAuthState(u);
                    syncSharedSession(u).then(reloading => { if (!reloading) showAuthState(auth.currentUser); });
                });
            })
            .catch(error => console.warn('Navbar could not check sign-in state:', error));
    }

    function showAuthState(u) {
        needsVerifiedEmail(u).then(unverified => {
            if (unverified) return sendToAuthPage('/auth/verify-email/');
            // Signed out or switched account while that was being checked.
            if (auth.currentUser !== u) return;
            showSignedIn(u);
        });
    }

    function showSignedIn(u) {
        if (needsUsername(u)) return sendToAuthPage('/auth/choose-username/');
        const user = userFromFirebase(u);
        writeCache(user);
        showUser(user);
        findChosenPhoto(u, user);
        shareSignedInUser(u);
    }

    // Carzzy XP (/carzzy-xp.js, staff-only testing for now) needs the
    // signed-in Firebase user for its requests. Main site only: the XP API
    // takes same-origin requests.
    let xpScriptAdded = false;
    function shareSignedInUser(u) {
        const user = u && !u.isAnonymous ? u : null;
        window.czNavFirebaseUser = user;
        window.dispatchEvent(new CustomEvent('cz-nav-user', { detail: user }));
        if (user && CZ_ON_MAIN_SITE && !xpScriptAdded) {
            xpScriptAdded = true;
            const script = document.createElement('script');
            script.src = '/carzzy-xp.js?v=16';
            document.head.appendChild(script);
        }
    }

    function signOut() {
        const done = () => {
            writeCache(null);
            try { localStorage.removeItem('signIn'); } catch (e) { /* ignore */ }
            if (location.pathname.startsWith('/auth/account')) location.href = CZ_SITE + '/';
            else location.reload();
        };
        sharedBusy = true;   // signing out on purpose: don't let sync undo it
        endSharedSession().then(() => {
            if (auth && firebaseAuth) firebaseAuth.signOut(auth).then(done, done);
            else done();
        });
    }

    // ---------- Menus ----------

    function initializeNavbar() {
        const nav = document.querySelector('.cz-nav');
        const backdrop = document.querySelector('.cz-drawer-backdrop');
        if (!nav || !backdrop || nav.dataset.ready) return;
        nav.dataset.ready = 'true';

        markCurrentPage();
        addReturnToAuthLinks();
        showUser(readCache());   // instant guess from last visit, confirmed by Firebase below
        watchSignIn();

        document.querySelectorAll('[data-cz-sign-out]').forEach(b => b.addEventListener('click', signOut));

        // Account dropdown (desktop) — on small screens the avatar opens the drawer.
        const accountButton = nav.querySelector('.cz-account-button');
        const accountMenu = nav.querySelector('.cz-account-menu');
        const smallScreen = window.matchMedia('(max-width: 960px)');

        let accountCloseTimer = null;

        function accountMenuOpen() {
            return !accountMenu.hidden && !accountMenu.classList.contains('cz-closing');
        }

        function finishAccountClose() {
            clearTimeout(accountCloseTimer);
            accountCloseTimer = null;
            accountMenu.removeEventListener('animationend', finishAccountClose);
            accountMenu.classList.remove('cz-closing');
            accountMenu.hidden = true;
        }

        function setAccountMenu(open) {
            accountButton.setAttribute('aria-expanded', String(open));
            if (open) {
                if (accountMenu.classList.contains('cz-closing')) finishAccountClose();
                accountMenu.hidden = false;   // the pop-in animation plays as it appears
                return;
            }
            if (!accountMenuOpen()) return;
            // Animate it closed, then hide it.
            accountMenu.classList.add('cz-closing');
            accountMenu.addEventListener('animationend', finishAccountClose);
            accountCloseTimer = setTimeout(finishAccountClose, 300); // in case animationend never fires
        }

        accountButton.addEventListener('click', () => {
            if (smallScreen.matches) return openDrawer();
            setAccountMenu(!accountMenuOpen());
        });
        document.addEventListener('click', event => {
            if (accountMenuOpen() && !event.target.closest('.cz-account')) setAccountMenu(false);
        });

        // Drawer (small screens)
        const menuButton = nav.querySelector('.cz-menu-button');
        const closeButton = backdrop.querySelector('.cz-drawer-close');
        let previousOverflow = '';
        let opener = null;

        const drawer = backdrop.querySelector('.cz-drawer');
        let closeTimer = null;

        function finishClosing() {
            clearTimeout(closeTimer);
            closeTimer = null;
            drawer.removeEventListener('animationend', finishClosing);
            backdrop.classList.remove('cz-closing');
            backdrop.hidden = true;
        }

        function openDrawer() {
            if (backdrop.classList.contains('cz-closing')) finishClosing();
            if (!backdrop.hidden) return;
            opener = document.activeElement;
            previousOverflow = document.body.style.overflow;
            backdrop.hidden = false;
            menuButton.setAttribute('aria-expanded', 'true');
            document.body.style.overflow = 'hidden';
            closeButton.focus();
        }

        function closeDrawer() {
            if (backdrop.hidden || backdrop.classList.contains('cz-closing')) return;
            menuButton.setAttribute('aria-expanded', 'false');
            // Put back whatever the page had, instead of forcing "auto".
            document.body.style.overflow = previousOverflow;
            if (opener && opener.focus) opener.focus();

            // Slide back out the way it came in, then hide it.
            backdrop.classList.add('cz-closing');
            drawer.addEventListener('animationend', finishClosing);
            closeTimer = setTimeout(finishClosing, 400); // in case animationend never fires
        }

        menuButton.addEventListener('click', openDrawer);
        closeButton.addEventListener('click', closeDrawer);
        backdrop.addEventListener('click', event => {
            if (event.target === backdrop || event.target.closest('.cz-drawer-link')) closeDrawer();
        });
        smallScreen.addEventListener('change', () => { closeDrawer(); setAccountMenu(false); });

        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            if (accountMenuOpen()) { setAccountMenu(false); accountButton.focus(); }
            closeDrawer();
        });
    }

    // Fallback for a page that loads this script but wasn't built with the
    // include (for example a page missing its front matter): fetch the navbar.
    function ensureNavbar() {
        // Inside an iframe (e.g. the feedback form in the "Send Feedback"
        // popup) the page is part of another page that already has a navbar.
        if (window.self !== window.top) {
            document.documentElement.classList.add('cz-framed');
            document.querySelectorAll('.cz-nav, .cz-drawer-backdrop').forEach(el => el.remove());
            return;
        }
        if (document.querySelector('.cz-nav')) return initializeNavbar();
        fetch('/nav-bar.html')
            .then(response => {
                if (!response.ok) throw new Error('HTTP ' + response.status);
                return response.text();
            })
            .then(html => {
                if (html.includes('{% include')) throw new Error('nav-bar.html was not built by Jekyll');
                document.body.insertAdjacentHTML('afterbegin', html);
                initializeNavbar();
            })
            .catch(error => console.warn('Could not load the site navbar:', error));
    }

    if (document.body) ensureNavbar();
    else document.addEventListener('DOMContentLoaded', ensureNavbar);
})();

// On the workers.dev mirror, tell visitors the main site is carzzyapps.com.
// The mirror is only for people who can't reach the .com; choosing to stay
// is remembered so the notice doesn't show again.
(function () {
    const MIRROR_HOST = 'carzzyapps.carzzyapps.workers.dev';
    const DISMISS_KEY = 'czMirrorNoticeDismissed';
    if (location.hostname !== MIRROR_HOST || window.self !== window.top) return;
    try { if (localStorage.getItem(DISMISS_KEY) === 'true') return; } catch (e) { /* ignore */ }

    function show() {
        const mainUrl = 'https://www.carzzyapps.com' + location.pathname + location.search + location.hash;
        const style = document.createElement('style');
        style.textContent = `
            .cz-mirror-backdrop { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgb(0 0 0 / 78%); backdrop-filter: blur(4px); font-family: 'Segoe UI', system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif; }
            .cz-mirror-modal { position: relative; max-width: 420px; width: 100%; background: #161616; color: #f2f2f2; border: 1px solid #2c2c2c; border-radius: 16px; padding: 28px 24px 24px; box-shadow: 0 18px 50px rgb(0 0 0 / 55%); text-align: center; }
            .cz-mirror-modal h2 { margin: 0 0 12px; font-size: 1.35rem; font-weight: 700; }
            .cz-mirror-modal p { margin: 0 0 22px; line-height: 1.5; color: #a6a6a6; }
            .cz-mirror-modal strong { color: #00d1b2; }
            .cz-mirror-actions { display: flex; flex-direction: column; gap: 10px; }
            .cz-mirror-actions a, .cz-mirror-actions button { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 0 18px; border: 1.5px solid transparent; border-radius: 999px; font: inherit; font-size: 15px; font-weight: 700; text-decoration: none; cursor: pointer; transition: background-color 0.2s, color 0.2s, border-color 0.2s, box-shadow 0.2s, transform 0.15s; }
            .cz-mirror-actions a:active, .cz-mirror-actions button:active { transform: translateY(1px) scale(0.98); }
            .cz-mirror-go, .cz-mirror-go:visited { background: #00d1b2; color: #04100e; }
            .cz-mirror-go:hover { background: #2ef0d1; box-shadow: 0 0 0 3px rgba(0, 209, 178, 0.25), 0 6px 22px rgba(0, 209, 178, 0.55); transform: translateY(-1px); }
            .cz-mirror-stay { background: none; color: #f2f2f2; border-color: #2c2c2c !important; }
            .cz-mirror-stay:hover { border-color: #00d1b2 !important; background: rgba(0, 209, 178, 0.12); color: #00d1b2; }
        `;
        document.head.appendChild(style);

        const backdrop = document.createElement('div');
        backdrop.className = 'cz-mirror-backdrop';
        backdrop.innerHTML = `
            <div class="cz-mirror-modal" role="dialog" aria-modal="true" aria-labelledby="cz-mirror-title">
                <h2 id="cz-mirror-title">You're on a backup site</h2>
                <p>The main site is <strong>carzzyapps.com</strong>. This address is only for people who can't open carzzyapps.com for some reason.</p>
                <div class="cz-mirror-actions">
                    <a class="cz-mirror-go" href="${mainUrl}">Go to carzzyapps.com <svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg></a>
                    <button type="button" class="cz-mirror-stay">Stay here</button>
                </div>
            </div>`;
        backdrop.querySelector('.cz-mirror-stay').addEventListener('click', () => {
            try { localStorage.setItem(DISMISS_KEY, 'true'); } catch (e) { /* ignore */ }
            backdrop.remove();
            style.remove();
        });
        document.body.appendChild(backdrop);
        backdrop.querySelector('.cz-mirror-go').focus();
    }

    if (document.body) show();
    else document.addEventListener('DOMContentLoaded', show);
})();
