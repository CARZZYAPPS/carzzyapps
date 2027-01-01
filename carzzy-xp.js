// Carzzy XP on the page: shows the player's XP in the navbar, and reports
// play to the server (worker/xp.js), which decides what earns XP.
// Every signed-in player earns XP; for guests the server answers 403 and
// this script stays out of the way.
//
// nav-bar.js loads this once someone is signed in on the main site.
//
// Games report rounds with events (nothing happens unless XP is on):
//   window.dispatchEvent(new CustomEvent('cz-xp-round-start', { detail: { game: 'mastermind' } }));
//   window.dispatchEvent(new CustomEvent('cz-xp-round-end', { detail: { game: 'mastermind', score: 7 } }));
// Game ids and their scoring are in GAMES in worker/xp.js.
(function () {
    if (window.czXpLoaded || window.self !== window.top) return;
    window.czXpLoaded = true;

    const TIER_COLORS = ['#a3a3a3', '#e8a274', '#f87171', '#4ade80', '#38bdf8', '#b794ff', '#ff7a59', '#ffd166', '#6bffe6'];
    const TIER_NAMES = ['Rookie', 'Amateur', 'Contender', 'Challenger', 'Pro', 'Elite', 'Master', 'Champion', 'Legend'];
    // Badge icon for each rank (same order; keep in step with leaderboard-board.html).
    const TIER_ICONS = [
        ['M8 3.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9z', false],
        ['M8 14.5V8M8 8C8 5 6.2 3 3 3c0 3.2 1.8 5 5 5zM8 10c0-2.6 1.7-4.3 5-4.3 0 2.6-1.7 4.3-5 4.3z', false],
        ['M5.2 1.5L8 6.2l2.8-4.7M8 6.6a3.9 3.9 0 1 0 0 7.8a3.9 3.9 0 1 0 0-7.8z', false],
        ['M8 1.5l5 2v4c0 3.2-2.2 5.6-5 6.9-2.8-1.3-5-3.7-5-6.9v-4z', true],
        ['M8 1.3l2 4.2 4.6.6-3.4 3.2.9 4.6L8 11.7l-4.1 2.2.9-4.6L1.4 6.1 6 5.5z', true],
        ['M4.5 2h7L15 6l-7 8.5L1 6z', true],
        ['M8 1c.6 2.8 4.5 4.6 4.5 8.5a4.5 4.5 0 0 1-9 0c0-2 1-3.4 1.8-4.5.7 1.3 1.5 1.8 2.2 1.6C8.3 5.3 8.4 3.3 8 1z', true],
        ['M1.5 4.5L5 7.5l3-5 3 5 3.5-3-1 8h-11zM2.5 13.5h11', true],
        ['M8 .8c.6 3.6 1.6 4.6 5.2 5.2-3.6.6-4.6 1.6-5.2 5.2-.6-3.6-1.6-4.6-5.2-5.2C6.4 5.4 7.4 4.4 8 .8zM13 10.3c.3 1.5.7 1.9 2.2 2.2-1.5.3-1.9.7-2.2 2.2-.3-1.5-.7-1.9-2.2-2.2 1.5-.3 1.9-.7 2.2-2.2z', true]
    ];
    const MINUTE = 60000;
    const SLICE = 10000;
    const MAX_PER_SLICE = 60;
    const MAX_ROUND_EVENTS = 600;

    let user = window.czNavFirebaseUser || null;
    let allowed = null;        // can this account earn XP? null: not known yet
    let ready = null;          // promise of the first status check
    let tracking = false;

    // ---------- Server ----------

    async function call(path, data) {
        if (!user) throw new Error('Signed out');
        const idToken = await user.getIdToken();
        const res = await fetch('/api/xp/' + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken, tz: new Date().getTimezoneOffset(), ...data })
        });
        if (res.status === 403) {
            allowed = false;
            remember(user.uid, null);
            show(null);
            throw new Error('This account can\'t earn XP');
        }
        if (!res.ok) throw new Error('XP request failed (' + res.status + ')');
        return res.json();
    }

    function cacheKey(uid) { return 'czXp:' + uid; }

    function remember(uid, status) {
        try {
            if (status) localStorage.setItem(cacheKey(uid), JSON.stringify(status));
            else localStorage.removeItem(cacheKey(uid));
            sessionStorage.setItem('czXpAllowed:' + uid, status ? '1' : '0');
        } catch (e) { /* ignore */ }
    }

    function start(u) {
        user = u;
        allowed = null;
        show(null);
        if (!user) return;
        let known = null;
        try {
            if (sessionStorage.getItem('czXpAllowed:' + user.uid) === '0') { allowed = false; return; }
            known = JSON.parse(localStorage.getItem(cacheKey(user.uid)));
        } catch (e) { /* ignore */ }
        if (known) show(known);   // last known numbers straight away
        const uid = user.uid;
        ready = call('status', {}).then(status => {
            if (!user || user.uid !== uid) return;
            allowed = true;
            remember(uid, status);
            show(status);
            startTracking();
        }).catch(() => {});
    }

    // after: what earned it, 'round' or 'minute'. A round's XP is celebrated;
    // minutes come in during play, so they only get a small note.
    function update(status, gained, note, after) {
        if (!user) return;
        remember(user.uid, status);
        if (gained > 0 && after === 'round') { celebrate(status, gained, note); return; }
        show(status, gained > 0);
        if (gained > 0) toast('+' + gained.toLocaleString('en-US') + ' XP' + (note ? ' \u00b7 ' + note : ''));
    }

    // ---------- Navbar ----------

    function compact(xp) {
        if (xp >= 1e6) return (Math.floor(xp / 1e4) / 100).toFixed(2).replace(/\.?0+$/, '') + 'M';
        if (xp >= 1e4) return (Math.floor(xp / 100) / 10).toFixed(1).replace(/\.0$/, '') + 'K';
        return xp.toLocaleString('en-US');
    }

    function show(status, bump) {
        const pills = document.querySelectorAll('[data-cz-xp]');
        const cards = document.querySelectorAll('[data-cz-xp-card]');
        if (!status) {
            pills.forEach(el => { el.hidden = true; });
            cards.forEach(el => { el.hidden = true; });
            return;
        }
        const color = TIER_COLORS[TIER_NAMES.indexOf(status.tier.name)] || TIER_COLORS[0];
        const full = status.xp.toLocaleString('en-US');
        pills.forEach(el => {
            el.hidden = false;
            el.style.setProperty('--cz-xp-color', color);
            const rank = el.querySelector('[data-cz-xp-rank]');
            if (rank) {
                const [path, filled] = TIER_ICONS[TIER_NAMES.indexOf(status.tier.name)] || TIER_ICONS[0];
                const NS = 'http://www.w3.org/2000/svg';
                const svg = document.createElementNS(NS, 'svg');
                const attrs = { viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' };
                if (filled) attrs.fill = 'currentColor';
                else Object.assign(attrs, { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
                for (const k in attrs) svg.setAttribute(k, attrs[k]);
                const d = document.createElementNS(NS, 'path');
                d.setAttribute('d', path);
                svg.appendChild(d);
                rank.replaceChildren(svg, document.createTextNode(status.tier.name));
                rank.className = 'cz-xp-rank cz-xp-rank-' + status.tier.name.toLowerCase();
            }
            const text = el.querySelector('[data-cz-xp-text]');
            if (text) {
                text.textContent = compact(status.xp);
                const unit = document.createElement('span');
                unit.className = 'cz-xp-unit';
                unit.textContent = ' XP';
                text.appendChild(unit);
            }
            el.title = status.tier.name + ': ' + full + ' XP';
            el.setAttribute('aria-label', status.tier.name + ', ' + full + ' XP');
            if (bump) {
                el.classList.remove('cz-xp-bump');
                void el.offsetWidth;
                el.classList.add('cz-xp-bump');
            }
        });
        const next = status.tier.next;
        const progress = next ? (status.xp - status.tier.min) / (next.min - status.tier.min) : 1;
        const sub = next
            ? (next.min - status.xp).toLocaleString('en-US') + ' XP to ' + next.name
            : 'Top rank reached';
        const streak = status.streak > 0
            ? status.streak + '-day streak \u00b7 ' + status.multiplier.toFixed(2).replace(/0$/, '') + 'x round XP'
            : 'Play today to start a streak';
        cards.forEach(el => {
            el.hidden = false;
            el.style.setProperty('--cz-xp-color', color);
            el.innerHTML = '';
            const top = document.createElement('div');
            top.className = 'cz-xp-card-top';
            const tier = document.createElement('span');
            tier.className = 'cz-xp-card-tier';
            tier.textContent = status.tier.name;
            const amount = document.createElement('span');
            amount.textContent = full + ' XP';
            top.append(tier, amount);
            const bar = document.createElement('div');
            bar.className = 'cz-xp-bar';
            bar.setAttribute('role', 'progressbar');
            bar.setAttribute('aria-label', 'Progress to ' + (next ? next.name : 'the top rank'));
            bar.setAttribute('aria-valuemin', '0');
            bar.setAttribute('aria-valuemax', '100');
            bar.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
            const fill = document.createElement('span');
            fill.style.width = (progress * 100).toFixed(1) + '%';
            bar.appendChild(fill);
            const line1 = document.createElement('div');
            line1.className = 'cz-xp-card-sub';
            line1.textContent = sub;
            const line2 = document.createElement('div');
            line2.className = 'cz-xp-card-sub';
            line2.textContent = streak;
            el.append(top, bar, line1, line2);
        });
    }

    function toast(text) {
        const el = document.createElement('div');
        el.className = 'cz-xp-toast';
        el.setAttribute('role', 'status');
        el.textContent = text;
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 2700);
    }

    // ---------- After a round ----------
    // The XP pops up big, then its symbols rush to the navbar, where the
    // total counts up as they land. Nothing here can be clicked, so it's
    // never in the way of the game's own buttons.

    const TOKEN = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 1l7.8 4.5v9L10 19l-7.8-4.5v-9z" fill="#b76cff"/><path d="M10 3.2l5.9 3.4v6.8L10 16.8l-5.9-3.4V6.6z" fill="#4ff5dc"/><path d="M10 3.2l5.9 3.4L10 10 4.1 6.6z" fill="#fff" opacity=".45"/></svg>';
    const wait = ms => new Promise(done => setTimeout(done, ms));

    // The XP bubble, if it can be seen (games hide the navbar during play
    // and in full screen).
    function pillInView() {
        return [...document.querySelectorAll('[data-cz-xp]')].find(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden';
        });
    }

    // Is a dialog's backdrop over it?
    function covered(el) {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!top && !el.contains(top);
    }

    async function celebrate(status, gained, note) {
        // Many games show the navbar again a moment after the last play.
        for (let i = 0; i < 20 && !pillInView() && !document.fullscreenElement; i++) await wait(150);
        const who = user;
        const layer = document.createElement('div');
        layer.className = 'cz-xp-win';
        const card = document.createElement('div');
        card.className = 'cz-xp-win-card';
        card.setAttribute('role', 'status');
        card.setAttribute('aria-label', '+' + gained.toLocaleString('en-US') + ' XP' + (note ? ', ' + note : ''));
        card.innerHTML = TOKEN;
        const amount = document.createElement('b');
        card.appendChild(amount);
        if (note) {
            const line = document.createElement('small');
            line.textContent = note;
            card.appendChild(line);
        }
        layer.appendChild(card);

        // With no navbar to fly to, or one behind a dialog, a bubble of its
        // own shows the total.
        let goal = pillInView();
        const spot = goal && covered(goal) ? goal.getBoundingClientRect() : null;
        if (spot) goal = null;
        let goalText = goal && goal.querySelector('[data-cz-xp-text]');
        if (!goal) {
            goal = document.createElement('div');
            goal.className = 'cz-xp cz-xp-win-pill';
            goal.style.setProperty('--cz-xp-color', TIER_COLORS[TIER_NAMES.indexOf(status.tier.name)] || TIER_COLORS[0]);
            goal.innerHTML = TOKEN;
            goalText = document.createElement('span');
            goal.appendChild(goalText);
            if (spot) Object.assign(goal.style, { left: spot.left + 'px', top: spot.top + 'px', translate: 'none' });
            layer.appendChild(goal);
        }
        const before = status.xp - gained;
        const total = xp => {
            if (!goalText) return;
            goalText.textContent = compact(Math.round(xp));
            const unit = document.createElement('span');
            unit.className = 'cz-xp-unit';
            unit.textContent = ' XP';
            goalText.appendChild(unit);
        };
        total(before);
        (document.fullscreenElement || document.body).appendChild(layer);

        // Count up.
        const began = performance.now();
        (function count() {
            const k = Math.min(1, (performance.now() - began) / 650);
            amount.textContent = '+' + Math.round(gained * (1 - (1 - k) ** 3)).toLocaleString('en-US') + ' XP';
            if (k < 1) requestAnimationFrame(count);
        })();
        await wait(900);

        // Burst out of the card, then rush to the bubble.
        const from = card.getBoundingClientRect();
        const to = goal.getBoundingClientRect();
        const n = Math.max(12, Math.min(28, Math.round(10 + gained / 45)));
        const x1 = to.width ? to.left + Math.min(22, to.width / 2) : innerWidth - 60;
        const y1 = to.width ? to.top + to.height / 2 : -20;
        const flights = [];
        let landed = 0;
        for (let i = 0; i < n; i++) {
            const token = document.createElement('div');
            token.className = 'cz-xp-win-token';
            token.innerHTML = TOKEN;
            layer.appendChild(token);
            const x0 = from.left + from.width * (0.2 + Math.random() * 0.6);
            const y0 = from.top + from.height / 2;
            const angle = Math.random() * Math.PI * 2;
            const out = 50 + Math.random() * 80;
            const bx = Math.max(16, Math.min(innerWidth - 16, x0 + Math.cos(angle) * out * 1.4));
            const by = y0 + Math.sin(angle) * out;
            const at = (x, y, size, turn) => 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%) rotate(' + turn + 'deg) scale(' + size + ')';
            const turn = (Math.random() - 0.5) * 240;
            const flight = token.animate([
                { transform: at(x0, y0, 0.3, 0), opacity: 0, easing: 'cubic-bezier(.1,.8,.3,1)' },
                { transform: at(bx, by, 1.15, turn * 0.5), opacity: 1, offset: 0.38, easing: 'cubic-bezier(.6,0,.85,.5)' },
                { transform: at(x1, y1, 0.55, turn), opacity: 1 }
            ], { duration: 950 + Math.random() * 150, delay: i * 38, fill: 'both' });
            flights.push(flight.finished.then(() => {
                token.remove();
                landed++;
                total(before + gained * landed / n);
                goal.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.14)', boxShadow: '0 0 20px #6bffe6' }, { transform: 'scale(1)' }], 170);
            }).catch(() => {}));
        }
        await Promise.all(flights);
        if (user === who) show(status, true);
        await wait(650);
        layer.classList.add('cz-xp-win-out');
        await wait(350);
        layer.remove();
    }

    // ---------- Input sampling ----------
    // Each sample: { t, k, x, y, key }, plus mouse-stroke summaries
    // { k: 'p', len, disp, cv } and cursor jumps { k: 'j' }. The server
    // judges whether a person made them (see judgeActivity in worker/xp.js).

    let windowStart = performance.now();
    let windowEvents = [];
    let windowUntrusted = 0;
    let visibleMs = 0;
    let visibleSince = document.visibilityState === 'visible' ? performance.now() : null;

    let round = null;   // { game, startedAt, events, untrusted }
    let lastMove = 0;

    function keyCode(code) {
        let h = 0;
        for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) | 0;
        return h;
    }

    function record(e, kind, extra) {
        if (!tracking) return;
        const now = performance.now();
        const sample = {
            k: kind,
            x: e.clientX !== undefined ? Math.round(e.clientX / Math.max(1, innerWidth) * 1000) / 1000 : 0,
            y: e.clientY !== undefined ? Math.round(e.clientY / Math.max(1, innerHeight) * 1000) / 1000 : 0,
            ...extra
        };
        const synthetic = !e.isTrusted;

        const t = Math.round(now - windowStart);
        if (synthetic) windowUntrusted++;
        const slice = Math.floor(t / SLICE);
        if (windowEvents.filter(s => Math.floor(s.t / SLICE) === slice).length < MAX_PER_SLICE) {
            windowEvents.push({ t, ...sample });
        }

        if (round) {
            if (synthetic) round.untrusted++;
            round.events.push({ t: Math.round(now - round.startedAt), ...sample });
            if (round.events.length > MAX_ROUND_EVENTS) round.events.shift();
        }
    }

    function onPointerDown(e) {
        if (stroke) endStroke();
        record(e, e.pointerType === 'mouse' ? 'c' : 't');
    }
    function onKeyDown(e) { if (!e.repeat) record(e, 'k', { key: keyCode(e.code || e.key || '') }); }
    function onPointerMove(e) {
        if (!tracking) return;
        if (e.pointerType === 'mouse') trackStroke(e);
        const now = performance.now();
        if (now - lastMove < 250) {
            if (!e.isTrusted) countSynthetic();
            return;
        }
        lastMove = now;
        record(e, 'm');
    }

    function countSynthetic() {
        windowUntrusted++;
        if (round) round.untrusted++;
    }

    // Mouse strokes: a run of moves with no pause over 120 ms. A hand's
    // strokes curve and change speed; software tends to move in dead-straight
    // lines in even steps, or to jump the cursor straight to a spot.
    let stroke = null;   // { x, y, sx, sy, at, len, steps }
    let lastPos = null;  // where the cursor last was, across strokes

    function trackStroke(e) {
        const now = performance.now();
        // A big jump in one move with no path in between: the cursor was
        // placed by software. (Leaving the window forgets the position, so
        // coming back in elsewhere doesn't count.)
        if (lastPos && Math.hypot(e.clientX - lastPos.x, e.clientY - lastPos.y) > 300) {
            if (stroke) endStroke();
            record(e, 'j');
        }
        lastPos = { x: e.clientX, y: e.clientY };
        if (stroke && now - stroke.at > 120) endStroke();
        if (!stroke) {
            stroke = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, at: now, len: 0, steps: [] };
            return;
        }
        const step = Math.hypot(e.clientX - stroke.x, e.clientY - stroke.y);
        stroke.len += step;
        if (step > 0) stroke.steps.push(step);
        stroke.x = e.clientX;
        stroke.y = e.clientY;
        stroke.at = now;
    }

    function endStroke() {
        const s = stroke;
        stroke = null;
        if (!s || s.len < 80 || s.steps.length < 5) return;
        // How much the step sizes vary: a hand speeds up and slows down.
        const mean = s.steps.reduce((a, b) => a + b, 0) / s.steps.length;
        const sd = Math.sqrt(s.steps.reduce((a, v) => a + (v - mean) ** 2, 0) / s.steps.length);
        record({ isTrusted: true, clientX: s.x, clientY: s.y }, 'p', {
            len: Math.round(s.len),
            disp: Math.round(Math.hypot(s.x - s.sx, s.y - s.sy)),
            cv: mean > 0 ? Math.round(sd / mean * 1000) / 1000 : 0
        });
    }
    function onWheel(e) {
        const now = performance.now();
        if (now - lastMove < 250) return;
        lastMove = now;
        record(e, 's');
    }

    function onVisibility() {
        const now = performance.now();
        if (document.visibilityState === 'visible') {
            if (visibleSince === null) visibleSince = now;
        } else if (visibleSince !== null) {
            visibleMs += now - visibleSince;
            visibleSince = null;
        }
    }

    function isGamePage() {
        // Rhythm Runner, Mastermind singleplayer and Football earn XP by rounds instead.
        // Keep in step with GAME_PAGES in worker/xp.js.
        return /^\/(games\/(rhythm-runner|mastermind\/singleplayer|sports\/(football|basketball|hockey)|mastermind\/multiplayer|decrossybus|crema-rush|card-games|trivia|right-on-time|jeopardy|race)|tools\/carzzy-chords|other\/radical-clicker)\//i
            .test(location.pathname);
    }

    function startTracking() {
        if (tracking) return;
        tracking = true;
        const opts = { capture: true, passive: true };
        window.addEventListener('pointerdown', onPointerDown, opts);
        window.addEventListener('keydown', onKeyDown, opts);
        window.addEventListener('pointermove', onPointerMove, opts);
        window.addEventListener('wheel', onWheel, opts);
        document.documentElement.addEventListener('pointerleave', () => { lastPos = null; });
        window.addEventListener('blur', () => { lastPos = null; });
        document.addEventListener('visibilitychange', onVisibility);
        windowStart = performance.now();
        if (isGamePage()) setInterval(sendMinute, MINUTE);
    }

    function sendMinute() {
        const now = performance.now();
        if (visibleSince !== null) { visibleMs += now - visibleSince; visibleSince = now; }
        const payload = {
            path: location.pathname,
            visibleMs: Math.round(visibleMs),
            untrusted: windowUntrusted,
            events: windowEvents
        };
        windowStart = now;
        windowEvents = [];
        windowUntrusted = 0;
        visibleMs = 0;
        if (!allowed || document.visibilityState !== 'visible') return;
        call('minute', payload)
            .then(r => update(r, r.counted ? r.gained : 0))
            .catch(() => {});
    }

    // ---------- Rounds ----------

    window.addEventListener('cz-xp-round-start', e => {
        const game = e.detail && e.detail.game;
        if (!game || !ready) return;
        round = { game, startedAt: performance.now(), events: [], untrusted: 0 };
        ready.then(() => { if (allowed) call('round-start', { game }).catch(() => {}); });
    });

    window.addEventListener('cz-xp-round-end', e => {
        const d = e.detail || {};
        if (!round || round.game !== d.game || !allowed) return;
        const finished = round;
        round = null;
        call('round-end', {
            game: d.game,
            score: Math.max(0, Math.floor(Number(d.score) || 0)),
            topWin: d.topWin === true, // always a personal best (Hyper Race's hardest race won)
            noBest: d.noBest === true, // never one (online races)
            untrusted: finished.untrusted,
            events: finished.events
        }).then(r => {
            update(r, r.counted ? r.gained : 0, r.counted && r.newBest ? 'New personal best' : '', 'round');
        }).catch(() => {});
    });

    // The XP bubble opens the account menu (the drawer on small screens),
    // where the full XP card is.
    document.querySelectorAll('[data-cz-xp]').forEach(el => el.addEventListener('click', e => {
        e.stopPropagation();
        const small = window.matchMedia('(max-width: 960px)').matches;
        const target = document.querySelector(small ? '.cz-menu-button' : '.cz-account-button');
        if (target) target.click();
    }));

    // ---------- Sign-in changes ----------

    window.addEventListener('cz-nav-user', e => {
        const u = e.detail || null;
        if ((u && u.uid) === (user && user.uid) && allowed !== null) return;
        start(u);
    });

    start(user);
})();
