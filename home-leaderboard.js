// The live Rhythm Runner top 5 in the home page's Leaderboards section.
// Reads the public leaderboards/rhythmRunner document (one read, kept up to
// date by worker/leaderboard.js) over Firestore's REST API, so the home page
// doesn't have to load the Firebase SDK. It waits until the section is near
// the screen.
(function () {
    var list = document.getElementById('hlb-list');
    var status = document.getElementById('hlb-status');
    if (!list || !status) return;

    function el(tag, className, text) {
        var e = document.createElement(tag);
        e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    function avatar(name, photo) {
        var box = el('span', 'hlb-avatar');
        var initial = Array.from(name)[0] || '?';
        box.setAttribute('aria-hidden', 'true');
        if (/^https:\/\/[^\s"<>]+$/.test(photo) && photo.length <= 2048) {
            var img = document.createElement('img');
            img.alt = '';
            img.referrerPolicy = 'no-referrer';
            img.onerror = function () { box.textContent = initial; };
            img.src = photo;
            box.appendChild(img);
        } else {
            box.textContent = initial;
        }
        return box;
    }

    function text(field) { return (field && field.stringValue) || ''; }

    function showStatus(message) {
        list.hidden = true;
        status.textContent = message;
        status.hidden = false;
    }

    function render(data) {
        var entries = data.fields && data.fields.entries && data.fields.entries.arrayValue;
        var players = ((entries && entries.values) || []).map(function (v) {
            var f = (v.mapValue && v.mapValue.fields) || {};
            var score = f.score || {};
            return {
                name: text(f.name) || 'Player',
                photo: text(f.photo),
                score: Number(score.integerValue !== undefined ? score.integerValue : score.doubleValue)
            };
        }).filter(function (p) { return isFinite(p.score); }).slice(0, 5);

        list.removeAttribute('aria-busy');
        if (!players.length) return showStatus('No scores yet. Be the first on the board!');
        list.textContent = '';
        players.forEach(function (p, i) {
            var li = el('li', i === 0 ? 'hlb-first' : '');
            li.appendChild(el('span', 'hlb-rank', String(i + 1)));
            li.appendChild(avatar(p.name, p.photo));
            li.appendChild(el('span', 'hlb-name', p.name));
            li.appendChild(el('span', 'hlb-score', p.score.toLocaleString()));
            list.appendChild(li);
        });
    }

    function load() {
        var config = window.CARZZY_FIREBASE_CONFIG;
        if (!config) return showStatus("The top scores couldn't load. Try the full leaderboard.");
        fetch('https://firestore.googleapis.com/v1/projects/' + config.projectId +
            '/databases/(default)/documents/leaderboards/rhythmRunner?key=' + config.apiKey)
            .then(function (res) {
                if (!res.ok) throw new Error('Leaderboard request failed (' + res.status + ')');
                return res.json();
            })
            .then(render)
            .catch(function (err) {
                console.warn('Could not load the top scores.', err);
                showStatus("The top scores couldn't load. Try the full leaderboard.");
            });
    }

    if (!('IntersectionObserver' in window)) return load();
    var io = new IntersectionObserver(function (seen) {
        if (!seen.some(function (e) { return e.isIntersecting; })) return;
        io.disconnect();
        load();
    }, { rootMargin: '400px' });
    io.observe(list);
})();
