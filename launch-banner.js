/*
    Launch banners
    --------------
    Shows a big countdown banner at the top of the home page for every upcoming
    countdown published on the Launch Countdowns admin (launchCountdowns docs with
    status "published" and a targetAt in the future). Nothing to edit here when a
    new countdown is made: it appears on its own and disappears once it launches.
    The whole banner links to liveUrl (if the countdown has one), also while it counts
    down: a page that isn't open yet shows its own under-construction screen. If it
    reaches zero while the page is open, it says "Out now".
    Fields used: title, tagline or subtitle, description, category, accent, liveUrl, targetAt.
*/
(function () {
    var box = document.getElementById('launch-banners');
    if (!box) return;

    var URL_QUERY = 'https://firestore.googleapis.com/v1/projects/ca-feedback-89122/databases/(default)/documents:runQuery?key=AIzaSyC-p2GVENAFsrrRU7owYuLcxXx5dlpYUp4';
    var ACCENTS = { teal: '#00d1b2', blue: '#66aaff', violet: '#b49aff', amber: '#f3c779' };
    var ARROW = '<svg width="1em" height="1em" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style="vertical-align:-0.125em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg>';
    var MAX_BANNERS = 3;

    var css = '' +
        '.launch-banners{display:grid;gap:18px;margin:0 0 40px}.launch-banners:empty{display:none}' +
        '.lb,.lb *{box-sizing:border-box}' +
        '.lb{--lb:#00d1b2;position:relative;display:grid;grid-template-columns:1fr auto;align-items:center;gap:28px;padding:28px 32px;border:1.5px solid var(--lb);border-radius:20px;overflow:hidden;color:var(--text,#fff);text-decoration:none;isolation:isolate;' +
            'background:radial-gradient(600px 260px at 100% 0,color-mix(in srgb,var(--lb) 28%,transparent),transparent 70%),linear-gradient(100deg,rgba(10,10,10,.97),rgba(16,16,16,.9));' +
            'animation:lbPulse 2.6s ease-in-out infinite;transition:transform .2s;opacity:0;transform:translateY(-12px)}' +
        '.lb.in{opacity:1;transform:none;transition:opacity .5s,transform .5s}.lb.in[href]:hover{transform:translateY(-3px)}' +
        '.lb::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(115deg,transparent 30%,color-mix(in srgb,var(--lb) 16%,transparent) 50%,transparent 70%);background-size:250% 100%;animation:lbShine 4s linear infinite}' +
        '@keyframes lbPulse{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--lb) 45%,transparent),0 0 40px color-mix(in srgb,var(--lb) 18%,transparent)}50%{box-shadow:0 0 0 8px transparent,0 0 60px color-mix(in srgb,var(--lb) 32%,transparent)}}' +
        '@keyframes lbShine{from{background-position:150% 0}to{background-position:-100% 0}}' +
        '.lb-tag{display:inline-flex;align-items:center;gap:8px;padding:5px 12px;border-radius:999px;background:var(--lb);color:#0a0a0a;font-size:12px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase}' +
        '.lb-tag::before{content:"";width:8px;height:8px;border-radius:50%;background:#0a0a0a;animation:lbBlink 1s steps(2,start) infinite}' +
        '@keyframes lbBlink{to{visibility:hidden}}' +
        '.lb-title{margin:12px 0 6px;color:var(--lb);font:700 clamp(1.9rem,4.4vw,3rem)/1 "Bricolage Grotesque",sans-serif;letter-spacing:-.02em;text-shadow:0 0 30px color-mix(in srgb,var(--lb) 45%,transparent)}' +
        '.lb-sub{margin:0 0 16px;color:#ddd;font-size:1.02rem;line-height:1.5;max-width:460px}' +
        '.lb-cta{display:inline-flex;align-items:center;gap:8px;color:var(--lb);font-weight:700}.lb-cta[hidden]{display:none}' +
        '.lb-timer{display:grid;grid-template-columns:repeat(4,minmax(78px,1fr));gap:10px}.lb-timer[hidden]{display:none}' +
        '.lb-unit{padding:16px 8px 12px;border:1px solid color-mix(in srgb,var(--lb) 35%,transparent);border-radius:14px;background:rgba(0,0,0,.6);text-align:center}' +
        '.lb-unit b{display:block;color:var(--lb);font:700 clamp(2rem,4.2vw,3.1rem)/1 "Bricolage Grotesque",sans-serif;font-variant-numeric:tabular-nums}' +
        '.lb-unit small{display:block;margin-top:8px;color:var(--muted,#aaa);font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase}' +
        '.lb-date{grid-column:2;margin:-16px 0 0;color:var(--muted,#aaa);font-size:13px;text-align:center}.lb-date[hidden]{display:none}' +
        '@media (max-width:860px){.lb{grid-template-columns:1fr;padding:24px 20px;gap:18px}.lb-date{grid-column:1;margin:0}.lb-timer{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.lb-unit{padding:12px 4px 10px}.lb-unit small{font-size:10px;letter-spacing:.6px}}' +
        '@media (prefers-reduced-motion:reduce){.lb,.lb::after,.lb-tag::before{animation:none}}';

    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }
    function str(f, k) { return f[k] && typeof f[k].stringValue === 'string' ? f[k].stringValue.trim() : ''; }
    function safeUrl(v) {
        if (!v) return '';
        try { var u = new URL(v, location.href); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; } catch (e) { return ''; }
    }

    function banner(f, target) {
        var title = str(f, 'title') || 'Upcoming launch';
        var live = safeUrl(str(f, 'liveUrl'));
        var a = el('a', 'lb');
        if (live) a.href = live; // without one it isn't a link
        a.style.setProperty('--lb', ACCENTS[str(f, 'accent')] || ACCENTS.teal);

        var left = el('div');
        var tag = el('span', 'lb-tag', str(f, 'category') || 'Coming soon');
        var sub = str(f, 'tagline') || str(f, 'subtitle') || str(f, 'description');
        var cta = el('span', 'lb-cta');
        var ctaText = el('span', '', 'Take a look');
        cta.hidden = !live;
        cta.appendChild(ctaText);
        var arrow = el('span'); arrow.setAttribute('aria-hidden', 'true'); arrow.innerHTML = ARROW;
        cta.appendChild(arrow);
        left.appendChild(tag);
        left.appendChild(el('h2', 'lb-title', title));
        if (sub) left.appendChild(el('p', 'lb-sub', sub));
        left.appendChild(cta);

        var timer = el('div', 'lb-timer');
        timer.setAttribute('role', 'timer');
        timer.setAttribute('aria-label', 'Time until ' + title + ' launches');
        var values = [];
        ['Days', 'Hours', 'Minutes', 'Seconds'].forEach(function (label) {
            var u = el('div', 'lb-unit');
            var b = el('b', '', '0');
            u.appendChild(b);
            u.appendChild(el('small', '', label));
            timer.appendChild(u);
            values.push(b);
        });
        var date = el('p', 'lb-date', new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' }).format(target));

        a.appendChild(left);
        a.appendChild(timer);
        a.appendChild(date);

        var handle;
        function launched() {
            tag.textContent = 'Out now';
            timer.hidden = true;
            date.hidden = true;
            ctaText.textContent = 'Check it out';
        }
        function tick() {
            var ms = target.getTime() - Date.now();
            if (ms <= 0) { clearInterval(handle); launched(); return; }
            var parts = [Math.floor(ms / 86400000), Math.floor(ms % 86400000 / 3600000), Math.floor(ms % 3600000 / 60000), Math.floor(ms % 60000 / 1000)];
            for (var i = 0; i < 4; i++) {
                var t = i ? String(parts[i]).padStart(2, '0') : String(parts[i]);
                if (values[i].textContent !== t) values[i].textContent = t;
            }
        }
        handle = setInterval(tick, 1000);
        tick();
        return a;
    }

    fetch(URL_QUERY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ structuredQuery: {
            from: [{ collectionId: 'launchCountdowns' }],
            where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'published' } } },
            limit: 100
        } })
    }).then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
        var now = Date.now();
        var upcoming = (rows || []).map(function (row) {
            var d = row.document;
            if (!d || !d.fields) return null;
            var target = new Date(d.fields.targetAt && d.fields.targetAt.timestampValue);
            if (isNaN(target.getTime()) || target.getTime() <= now) return null;
            return { fields: d.fields, target: target };
        }).filter(Boolean).sort(function (a, b) { return a.target - b.target; }).slice(0, MAX_BANNERS);
        if (!upcoming.length) return;

        var style = document.createElement('style');
        style.textContent = css;
        document.head.appendChild(style);
        upcoming.forEach(function (u, i) {
            var b = banner(u.fields, u.target);
            box.appendChild(b);
            setTimeout(function () { b.classList.add('in'); }, 60 + i * 120);
        });
    }).catch(function (error) { console.warn('Could not load launch countdowns.', error); });
})();
