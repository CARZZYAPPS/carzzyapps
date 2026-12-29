/*
    Carzzy Apps catalog
    -------------------
    Every game and tool lives in the PROJECTS list below. The home page and
    the category pages (/games/, /tools/, /other/) are all built from it,
    so adding a project here makes it show up everywhere it belongs.

    cats:  the categories it appears in. The first one is its main category,
           and the folder the project lives in (e.g. /games/mastermind/).
    group: puts it on a page of its own inside its category (/games/sports/) instead of
           the category's list, where one card (hub: the group's name) links to that page.
    kind:  the short label under the title.
    titleHtml: optional markup for the visible title (e.g. an SVG icon); title stays plain text for alt text.
    cta:   optional button text on the card (default: Play for games, Open for the rest).
    isNew: shows a "New" badge.
    featured: true on ONE project makes it the big "Featured" card on the home page.
    featureDesc: optional longer description for that card (falls back to desc).
    soon:  shows a "Coming soon" badge (for projects still under construction).
    img:   the card picture (a 16:9 screenshot works best, e.g. /images/my-game.jpg).
           Leave it out and the card shows a teal pattern instead.
*/

var CATEGORIES = [
    { id: 'games', name: 'Games', url: '/games/', blurb: 'Rhythm, sports, puzzles and arcade challenges.' },
    { id: 'tools', name: 'Tools', url: '/tools/', blurb: 'Timers, calculators and everyday utilities.' },
    { id: 'other', name: 'Other', url: '/other/', blurb: 'Fun projects that count in radicals.' }
];

var PROJECTS = [
    {
        id: 'rhythm-runner', img: '/images/rhythm-runner.jpg?v=2',
        title: 'Rhythm Runner', url: '/games/Rhythm-Runner/',
        cats: ['games'], kind: 'Endless runner',
        desc: 'Ride a pulse of light through a 3D tunnel and play the soundtrack as you go: switch colors to pass gates and collect the melody note by note.',
        tags: ['3D', 'Built-in music', 'Mobile friendly']
    },
    {
        id: 'mastermind', img: '/images/mastermind.jpg?v=6',
        title: 'Mastermind', url: '/games/mastermind/',
        cats: ['games'], kind: 'Puzzle',
        desc: 'Play the classic game of Mastermind online and try to crack the code in 10 moves or less.',
        tags: ['Singleplayer', 'Multiplayer']
    },
    {
        id: 'sports', img: '/images/sports.jpg',
        title: 'Sports', url: '/games/sports/',
        cats: ['games'], kind: 'Collection', hub: 'sports', cta: 'Browse',
        desc: 'Football, hockey and basketball, all in one place.',
        tags: ['3D', 'Multiplayer']
    },
    {
        id: 'football', img: '/images/football.jpg?v=2',
        title: 'Football', url: '/games/sports/football/',
        cats: ['games'], group: 'sports', kind: 'Sports',
        desc: 'A 3D football game. Call plays, then lead your team through a season of the CFL, the Carzzy Football League.',
        tags: ['3D', 'Sports', 'Multiplayer', 'Mobile friendly']
    },
    {
        id: 'hockey', img: '/images/hockey.jpg?v=2',
        title: 'Hockey', url: '/games/sports/hockey/',
        cats: ['games'], group: 'sports', kind: 'Sports', isNew: true, featured: true,
        desc: 'A 3D hockey game. Skate, deke, check and score, play a friend online, become a pro as one player, or chase the Carzzy Cup in the CHL, the Carzzy Hockey League.',
        tags: ['3D', 'Sports', 'Multiplayer', 'Mobile friendly']
    },
    {
        id: 'race', img: '/images/race.jpg',
        title: 'Carzzy Racing', url: '/games/race/',
        cats: ['games'], kind: 'Racing', isNew: true,
        desc: 'A 3D racing game. Pick up coins on the road, then spend them on faster cars, upgrades and new maps, from a sunny beach to a road above the planets.',
        tags: ['3D', 'Racing', 'Mobile friendly']
    },
    {
        id: 'decrossybus', img: '/images/decrossybus.jpg',
        title: 'DeCrossyBus', url: '/games/DeCrossyBus/',
        cats: ['games'], kind: 'Arcade',
        desc: 'Why did DeBus cross the road? To save us from copyright infringement, of course.',
        tags: ['Arcade', 'Mobile friendly']
    },
    {
        id: 'right-on-time', img: '/images/right-on-time.jpg',
        title: 'Right On Time', url: '/games/right-on-time/',
        cats: ['games'], kind: 'Reflex challenge',
        desc: 'A stopwatch where you try to stop it exactly on the second.',
        tags: ['Timing', 'Quick play']
    },
    {
        id: 'scymores-games', img: '/images/scymore-shapes.jpg',
        title: "Scymore's Games", url: '/games/scymores-games/',
        cats: ['games'], kind: 'Collection',
        desc: 'New games coming soon!',
        tags: ['Collection']
    },
    {
        id: '2k-hoops', img: '/images/2k-hoops.jpg',
        title: '2K Hoops', url: '/games/sports/Basketball/',
        cats: ['games'], group: 'sports', kind: 'Sports · Made by ACM',
        desc: 'A fun online basketball game.',
        tags: ['Sports', 'Arcade', '❌ Not mobile friendly (yet!)']
    },
    {
        id: 'radical-clicker', img: '/images/radical-clicker.jpg',
        title: 'Radical Clicker', url: '/other/Radical-Clicker/',
        cats: ['other'], kind: 'Clicker', cta: 'Play',
        desc: 'A clicker game that counts in radicals.',
        tags: ['Math', 'Idle']
    },
    {
        id: 'jeopardy', img: '/images/jeopardy.jpg',
        title: 'Jeopardy', url: '/Under-Construction/',
        cats: ['games'], kind: 'Trivia', soon: true,
        desc: 'Have questions you want featured on a Jeopardy game? Send them in via the contact page.',
        tags: ['Trivia', 'Group play']
    },
    {
        id: 'carzzy-chords', img: '/images/carzzy-chords.jpg',
        title: 'Carzzy Chords', url: '/tools/Carzzy-Chords/',
        cats: ['tools'], kind: 'Piano practice', isNew: true,
        desc: 'The perfect tool to practice piano chords.',
        tags: ['Piano', 'Practice']
    },
    {
        id: 'metronome', img: '/images/metronome.jpg',
        title: 'Metronome', url: '/tools/Metronome/',
        cats: ['tools'], kind: 'Music tool',
        desc: 'An online metronome to keep your practice perfectly in time.',
        tags: ['Music', 'Practice']
    },
    {
        id: 'carzzy-countdown', img: '/images/carzzy-countdown.jpg',
        title: 'Carzzy Countdown', url: '/tools/carzzy-countdown/',
        cats: ['tools'], kind: 'Utility', isNew: true,
        desc: 'A simple, customizable countdown timer. Set a countdown for any event, save it, and share it with others.',
        tags: ['Save', 'Share']
    },
    {
        id: 'radical-stopwatch', img: '/images/radical-stopwatch.jpg',
        title: 'Radical Stopwatch', url: '/other/Radical-Stopwatch/',
        cats: ['other'], kind: 'Utility',
        desc: 'A stopwatch that counts in radicals.',
        tags: ['Math', 'Timer']
    },
    {
        id: 'stat-calc', img: '/images/stat-calc.jpg',
        title: 'Statistics Calculator', url: '/tools/Stat-Calc/',
        cats: ['tools'], kind: 'Calculator',
        desc: 'Calculator for mean, median, mode, z-scores, and more.',
        tags: ['Statistics', 'Study']
    },
    {
        id: 'miles-km', img: '/images/miles-km.jpg',
        title: 'Miles to Kilometers', titleHtml: 'Miles <svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8h12M5 5L2 8l3 3M11 5l3 3-3 3"/></svg> Kilometers', url: '/tools/miles-km-convert/',
        cats: ['tools'], kind: 'Converter',
        desc: 'Convert miles to kilometers, and vice versa, easily with our handy converter.',
        tags: ['Units', 'Quick']
    }
];

/*
    Favorites
    ---------
    The heart on each game's card. Signed in, they're kept in Firestore
    (favorites/{uid}, one list of project ids in "games") so they follow the
    player to every device; signed out, in this browser. Favorites made while
    signed out are added to the account at the next sign-in.
    Firestore is used over its REST API, so these pages don't load the SDK;
    the signed-in user comes from nav-bar.js (cz-nav-user).
*/
var Favorites = (function () {
    var DOCS = 'projects/carzzy-apps/databases/(default)/documents';
    var API = 'https://firestore.googleapis.com/v1/';
    var GUEST_KEY = 'czFavorites';

    var user;             // undefined: not known yet, null: signed out
    var list = [];
    var pending = [];     // changes not saved to the account yet: { id, on }
    var queue = Promise.resolve();
    var onChange = function () {};
    var onError = function () {};

    function read(key) {
        try {
            var saved = JSON.parse(localStorage.getItem(key));
            return Array.isArray(saved) ? saved.filter(function (id) { return typeof id === 'string'; }) : [];
        } catch (e) { return []; }
    }
    function write(key, ids) {
        try { ids.length ? localStorage.setItem(key, JSON.stringify(ids)) : localStorage.removeItem(key); } catch (e) { /* storage blocked */ }
    }
    function apply(ids, change) {
        var rest = ids.filter(function (id) { return id !== change.id; });
        if (!change.on) return rest;
        return rest.length === ids.length ? ids.concat(change.id) : ids;
    }
    // A copy of each account's list is kept here so hearts show before it loads.
    function keyFor(u) { return u ? GUEST_KEY + ':' + u.uid : GUEST_KEY; }
    function setList(ids) {
        list = ids;
        if (user !== undefined) write(keyFor(user), list);
        onChange();
    }

    function request(u, path, body) {
        return u.getIdToken().then(function (token) {
            return fetch(API + path, {
                method: body ? 'POST' : 'GET',
                headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                body: body ? JSON.stringify(body) : undefined,
                keepalive: !!body   // still sent if they open the game right away
            });
        }).then(function (res) {
            if (res.status === 404 && !body) return null;   // no favorites saved yet
            if (!res.ok) throw new Error('Favorites request failed (' + res.status + ')');
            return res.json();
        });
    }

    // Adds or removes one game without touching the rest, so two devices can't undo each other.
    function save(u, change) {
        var transform = { fieldPath: 'games' };
        transform[change.on ? 'appendMissingElements' : 'removeAllFromArray'] = { values: [{ stringValue: change.id }] };
        return request(u, DOCS + ':commit', {
            writes: [{ update: { name: DOCS + '/favorites/' + u.uid }, updateMask: { fieldPaths: [] }, updateTransforms: [transform] }]
        });
    }

    function sendChange(u, change) {
        queue = queue.then(function () { return save(u, change); }).then(function () {
            pending = pending.filter(function (c) { return c !== change; });
        }, function (err) {
            console.warn('Could not save a favorite:', err);
            pending = pending.filter(function (c) { return c !== change; });
            if (user !== u) return;
            // Put it back, unless they've changed it again since.
            if (!pending.some(function (c) { return c.id === change.id; })) setList(apply(list, { id: change.id, on: !change.on }));
            onError();
        });
    }

    function load(u) {
        queue = queue.then(function () { return request(u, DOCS + '/favorites/' + u.uid); }).then(function (doc) {
            if (user !== u) return;
            var games = doc && doc.fields && doc.fields.games && doc.fields.games.arrayValue;
            var ids = ((games && games.values) || []).map(function (v) { return v.stringValue; }).filter(Boolean);
            setList(pending.reduce(apply, ids));
        }).catch(function (err) { console.warn('Could not load favorites:', err); });
    }

    function setUser(u) {
        u = u || null;
        if (user !== undefined && (user && user.uid) === (u && u.uid)) return;
        var early = user === undefined ? pending : [];   // clicked before sign-in was known
        user = u;
        pending = [];
        if (!u) return setList(early.reduce(apply, read(GUEST_KEY)));

        var guest = read(GUEST_KEY);
        write(GUEST_KEY, []);
        load(u);
        pending = guest.map(function (id) { return { id: id, on: true }; }).concat(early);
        setList(pending.reduce(apply, read(keyFor(u))));
        pending.forEach(function (change) { sendChange(u, change); });
    }

    function toggle(id) {
        var change = { id: id, on: list.indexOf(id) === -1 };
        if (user !== null) pending.push(change);
        // Sign-in not known yet: keep it in this browser in case they leave first (setUser picks it up).
        if (user === undefined) write(GUEST_KEY, apply(read(GUEST_KEY), change));
        setList(apply(list, change));
        if (user) sendChange(user, change);
        return change.on;
    }

    function start(changed, failed) {
        onChange = changed;
        onError = failed;
        // First guess, from who the navbar last saw signed in here.
        var last = null;
        try { last = JSON.parse(localStorage.getItem('czNavUser')); } catch (e) { /* ignore */ }
        list = read(keyFor(last && last.uid ? last : null));
        window.addEventListener('cz-nav-user', function (e) { setUser(e.detail); });
        if (window.czNavFirebaseUser !== undefined) setUser(window.czNavFirebaseUser);
    }

    return { start: start, toggle: toggle, has: function (id) { return list.indexOf(id) !== -1; }, all: function () { return list.slice(); } };
})();

(function () {
    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    // The cards a category page shows: its projects, with each group as its one hub card.
    function inCat(catId) {
        return PROJECTS.filter(function (p) { return p.cats.indexOf(catId) !== -1 && !p.group; });
    }

    function inGroup(group) {
        return PROJECTS.filter(function (p) { return p.group === group; });
    }

    // How many projects there really are, in a category or in all: grouped ones count, hub cards don't.
    function countIn(catId) {
        return PROJECTS.filter(function (p) { return !p.hub && (!catId || p.cats.indexOf(catId) !== -1); }).length;
    }

    function catById(id) {
        for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].id === id) return CATEGORIES[i];
        return null;
    }

    // Anything you play gets a heart; pages that only list other games don't.
    function canFavorite(p) {
        return (p.cats[0] === 'games' || p.cta === 'Play') && !p.hub && p.kind !== 'Collection';
    }

    function heartHTML(p) {
        if (!canFavorite(p)) return '';
        return '<button type="button" class="cz-heart" data-fav="' + esc(p.id) + '" aria-pressed="' + Favorites.has(p.id) + '" aria-label="Favorite ' + esc(p.title) + '" title="Favorite">' +
            '<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13.5S2 10 2 5.9A3.2 3.2 0 0 1 8 4.4a3.2 3.2 0 0 1 6 1.5C14 10 8 13.5 8 13.5z"/></svg>' +
            '</button>';
    }

    // The heart sits beside the link, not in it: a button can't go inside a link.
    function itemHTML(p, i) {
        return '<div class="cz-item">' + cardHTML(p, i) + heartHTML(p) + '</div>';
    }

    function cardHTML(p, i) {
        var main = catById(p.cats[0]);
        var glow = (i * 37 + 15) % 100;
        var badges = '<span>' + esc(main ? main.name : '') + '</span>' + (p.isNew ? '<span class="new">New</span>' : '') + (p.soon ? '<span class="soon">Coming soon</span>' : '');
        var tags = (p.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');
        var cta = p.cta || (p.cats[0] === 'games' ? 'Play' : 'Open');
        return '' +
            '<a class="cz-card" href="' + esc(p.url) + '" data-cover="' + esc(p.cats[0]) + '" style="--glow:' + glow + '%">' +
                '<span class="cz-cover' + (p.img ? ' has-img' : '') + '">' +
                    (p.img ? '<img class="cz-shot" src="' + esc(p.img) + '" alt="' + esc(p.title) + (p.hub ? '' : ' screenshot') + '" loading="lazy" decoding="async">' : '') +
                    '<span class="cz-badges">' + badges + '</span>' +
                '</span>' +
                '<span class="cz-body">' +
                    '<span class="cz-kind">' + esc(p.kind) + '</span>' +
                    '<span class="cz-title">' + (p.titleHtml || esc(p.title)) + '</span>' +
                    '<span class="cz-desc">' + esc(p.desc) + '</span>' +
                    '<span class="cz-foot">' +
                        '<span class="cz-tags">' + tags + '</span>' +
                        '<span class="cz-play">' + cta + ' <span aria-hidden="true"><svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg></span></span>' +
                    '</span>' +
                '</span>' +
            '</a>';
    }

    // The big hero card on the home page: the project marked featured: true.
    function featureHTML(p) {
        var badges = p.cats.map(function (id) { var c = catById(id); return c ? '<span>' + esc(c.name) + '</span>' : ''; }).join('') +
            (p.isNew ? '<span class="new">New</span>' : '') + (p.soon ? '<span class="soon">Coming soon</span>' : '');
        var cta = p.cats[0] === 'games' ? 'Play now' : 'Open';
        return '' +
            '<span class="cz-cover' + (p.img ? ' has-img' : '') + '">' +
                (p.img ? '<img class="cz-shot" src="' + esc(p.img) + '" alt="' + esc(p.title) + ' screenshot">' : '') +
                '<span class="cz-badges">' + badges + '</span>' +
            '</span>' +
            '<span class="feature-body">' +
                '<span class="label">Featured</span>' +
                '<h3>' + (p.titleHtml || esc(p.title)) + '</h3>' +
                '<p>' + esc(p.featureDesc || p.desc) + '</p>' +
                '<span class="cz-play">' + cta + ' <span aria-hidden="true"><svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg></span></span>' +
            '</span>';
    }

    function catTileHTML(c, current) {
        var n = countIn(c.id);
        return '' +
            '<a class="cz-cat' + (c.id === current ? ' is-current' : '') + '" href="' + c.url + '" data-cover="' + c.id + '"' +
                (c.id === current ? ' aria-current="page"' : '') + '>' +
                '<span class="cz-cat-count">' + n + ' ' + (n === 1 ? 'project' : 'projects') + '</span>' +
                '<span class="cz-cat-name">' + esc(c.name) + '</span>' +
                '<span class="cz-cat-blurb">' + esc(c.blurb) + '</span>' +
                '<span class="cz-cat-go" aria-hidden="true"><svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg></span>' +
            '</a>';
    }

    // Brings every heart and the favorites rows in step with the list.
    function showFavorites() {
        document.querySelectorAll('[data-fav]').forEach(function (b) {
            b.setAttribute('aria-pressed', String(Favorites.has(b.getAttribute('data-fav'))));
        });
        var mine = Favorites.all().map(function (id) {
            return PROJECTS.filter(function (p) { return p.id === id && canFavorite(p); })[0];
        }).filter(Boolean);
        var ids = mine.map(function (p) { return p.id; }).join(' ');
        document.querySelectorAll('[data-cz-favorites]').forEach(function (section) {
            var row = section.querySelector('[data-cz="favorites"]');
            if (row.getAttribute('data-ids') !== ids) {
                row.setAttribute('data-ids', ids);
                row.innerHTML = mine.map(itemHTML).join('');
            }
            section.hidden = !mine.length;
        });
    }

    function onHeartClick(e) {
        var heart = e.target.closest && e.target.closest('[data-fav]');
        if (!heart) return;
        var id = heart.getAttribute('data-fav');
        var row = heart.closest('[data-cz="favorites"]');
        var root = document.documentElement;
        var top = heart.getBoundingClientRect().top;
        // The favorites row appearing or going away moves the page; keep the heart
        // where it was clicked. (Off for a moment: the browser's own version of this.)
        root.style.overflowAnchor = 'none';
        Favorites.toggle(id);
        if (!row) {
            var moved = heart.getBoundingClientRect().top - top;
            if (moved) window.scrollBy({ top: moved, behavior: 'instant' });
        } else {
            // Its card is gone from the row: move on to the next heart that's left.
            var next = row.querySelector('[data-fav]') || document.querySelector('[data-fav="' + id + '"]');
            if (next) next.focus({ preventScroll: true });
        }
        requestAnimationFrame(function () { requestAnimationFrame(function () { root.style.overflowAnchor = ''; }); });
    }

    var noteTimer = null;
    function showNote(message) {
        var note = document.querySelector('.cz-note');
        if (!note) {
            note = document.createElement('div');
            note.className = 'cz-note';
            note.setAttribute('role', 'status');
            document.body.appendChild(note);
        }
        note.textContent = message;
        note.classList.add('on');
        clearTimeout(noteTimer);
        noteTimer = setTimeout(function () { note.classList.remove('on'); }, 4000);
    }

    // <div data-cz="grid" data-cat="games"></div>   all projects in a category
    // <div data-cz="grid" data-group="sports"></div> all projects in a group
    // <div data-cz="shelf" data-cat="games"></div>  scrolling row of a category
    // <section data-cz-favorites hidden> with a <div data-cz="favorites"> in it: the visitor's favorites, hidden while there are none
    // <div data-cz="cats" data-current="games"></div> category tiles
    // <a data-cz="feature"></a>                 the featured project's hero card
    // <span data-cz="count" data-cat="games"></span> number of projects (no data-cat = all); data-group works too
    function render() {
        document.querySelectorAll('[data-cz]').forEach(function (el) {
            var type = el.getAttribute('data-cz');
            var cat = el.getAttribute('data-cat');
            var group = el.getAttribute('data-group');
            if (type === 'grid' || type === 'shelf') {
                el.innerHTML = (group ? inGroup(group) : inCat(cat)).map(itemHTML).join('');
            } else if (type === 'cats') {
                var cur = el.getAttribute('data-current');
                el.innerHTML = CATEGORIES.map(function (c) { return catTileHTML(c, cur); }).join('');
            } else if (type === 'feature') {
                var f = PROJECTS.filter(function (p) { return p.featured; })[0] || PROJECTS[0];
                el.href = f.url;
                el.setAttribute('data-cover', f.cats[0]);
                el.innerHTML = featureHTML(f);
                el.insertAdjacentHTML('afterend', heartHTML(f));
            } else if (type === 'count') {
                el.textContent = group ? inGroup(group).length : countIn(cat);
            } else if (type === 'year') {
                el.textContent = new Date().getFullYear();
            }
        });

        // Shelf arrows
        document.querySelectorAll('[data-shelf-btn]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var shelf = document.getElementById(btn.getAttribute('aria-controls'));
                if (!shelf) return;
                var dir = btn.getAttribute('data-shelf-btn') === 'next' ? 1 : -1;
                shelf.scrollBy({ left: dir * shelf.clientWidth * 0.85, behavior: 'smooth' });
            });
        });

        // Cursor-follow glow
        document.addEventListener('pointermove', function (e) {
            var card = e.target.closest && e.target.closest('.cz-card, .cz-cat');
            if (!card) return;
            var r = card.getBoundingClientRect();
            card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
            card.style.setProperty('--my', (e.clientY - r.top) + 'px');
        });

        Favorites.start(showFavorites, function () { showNote("Couldn't save that favorite. Please try again."); });
        showFavorites();
        document.addEventListener('click', onHeartClick);

        // Reveal on scroll
        var els = document.querySelectorAll('.reveal');
        if (!('IntersectionObserver' in window)) {
            els.forEach(function (el) { el.classList.add('in'); });
            return;
        }
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) { entry.target.classList.add('in'); io.unobserve(entry.target); }
            });
        }, { rootMargin: '0px 0px -40px 0px', threshold: 0.06 });
        els.forEach(function (el) { io.observe(el); });
    }

    window.CarzzyCatalog = { projects: PROJECTS, categories: CATEGORIES, inCat: inCat };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
    else render();
})();
