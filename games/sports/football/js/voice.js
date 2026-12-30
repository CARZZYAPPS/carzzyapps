// Plays the commentators' recordings: whole phrases, and the player and team names that go
// between them. voice/index.json says where each one is: { key: [file, start, length] },
// in files that are many short MP3s one after the other. Each player's name is a file of
// its own, and so is a likely custom team's, so a game only loads the ones it needs.
const QUIET = 0.0015;      // anything softer at a piece's edges is silence the MP3 added
const JOIN = 0.09;        // seconds between two pieces of a sentence: a short breath
const PAUSE = 0.2;        // and after a sentence
const NEW_NAMES = 40;     // the most typed-in names learned for one game
const LOUD = { lo: 0.115, hi: 0.16 };   // how loud the recordings are, as in voice-src/make-voices.py
// A name the Worker says sounds duller than the recordings around it, most of all in a shout: [kind, Hz, dB, Q].
const TONE = {
  lo: [["lowshelf", 300, -3], ["peaking", 2200, 9, 0.6], ["highshelf", 6500, -6]],
  hi: [["lowshelf", 350, -7], ["peaking", 2600, 15, 0.5]],
};

export class Voice {
  // dir: the folder of the recordings. version: a number that changes when they do.
  // names: how typed-in names are said: { game, rate: { lo, hi } } (faster is also higher, to meet his voice).
  constructor(audio, { dir, version, names }) {
    this.names = names;
    this.url = (f) => `${dir}${f}?v=${version}`;
    this.audio = audio;
    this.index = null;
    this.files = new Map();   // file name -> its bytes, or a promise of them
    this.clips = new Map();   // key -> decoded piece
    this.asked = new Set();   // typed-in names asked for so far ("name:Smith", "team:Dragons"),
    this.learning = new Set(); // the ones on their way
    this.learned = new Set(); // and the ones that can be said
    this.playing = [];
    this.token = 0;
    this.gain = 1;
  }

  // The commentators' own channel: a little less rumble, a little more clarity, and
  // evened out, like a broadcast microphone.
  bus() {
    const ctx = this.audio.ctx;
    if (this.out || !ctx) return this.out;
    const low = ctx.createBiquadFilter(); low.type = "highpass"; low.frequency.value = 90;
    const air = ctx.createBiquadFilter(); air.type = "peaking"; air.frequency.value = 3200; air.gain.value = 3; air.Q.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -22; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.15;
    this.out = low;
    this.level = ctx.createGain();
    this.level.gain.value = this.gain;
    low.connect(air); air.connect(comp); comp.connect(this.level); this.level.connect(this.audio.master);
    return low;
  }

  setGain(g) { this.gain = g; if (this.level) this.level.gain.value = g; }

  contents() {
    return this.coming ||= fetch(this.url("index.json")).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((index) => { this.index = index; }).catch((err) => { this.coming = null; throw err; });
  }

  // Loads the phrases and these names ("name:Smith", "team:Dragons"), a few files at a time.
  async load(names = []) {
    try {
      await this.contents();
      const files = new Set(["cal.bin", "duke.bin"]);
      for (const n of names) { const at = this.index[`${n}:lo`]; if (at) files.add(at[0]); }
      const list = [...files].filter((f) => !this.files.has(f));
      const next = async () => { while (list.length) await this.file(list.shift()); };
      await Promise.all(Array.from({ length: 6 }, next));
    } catch (err) { console.warn("The commentators' voices didn't load.", err); }
  }

  file(f) {
    if (!this.files.has(f)) {
      this.files.set(f, fetch(this.url(f)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
        .then((b) => { this.files.set(f, b); return b; })
        .catch((err) => { this.files.delete(f); throw err; }));
    }
    return this.files.get(f);
  }

  // Is every one of these recorded and already here? (A call that has to load is too late.)
  has(keys) { return !!this.index && keys.every((k) => this.index[k] && this.files.get(this.index[k][0]) instanceof ArrayBuffer); }

  // Names somebody typed in aren't recorded, so the Worker (worker/names.js) says them, in a voice close to this
  // one. Until one is here, or if it can't be said, he goes by his number (a team is "the home team"). Only for
  // signed-in players. names: "name:Smith" or "team:Dragons".
  async learn(names) {
    const list = [...new Set(names)].filter((n) => n && !this.asked.has(n)).slice(0, NEW_NAMES);
    if (!list.length) return;
    const all = [...list];
    for (const n of all) this.learning.add(n);
    try {
      const { signedInUser } = await import("./cloud.js"), user = signedInUser();
      if (!user) return;
      await this.contents();
      const next = async () => { while (list.length) await this.teach(list.shift(), user); };
      await Promise.all([next(), next(), next()]);
    } catch (err) { console.warn("Some names can't be said.", err); }
    finally { for (const n of all) this.learning.delete(n); }
  }

  async teach(name, user) {
    this.asked.add(name);
    try {
      const got = await Promise.all(["lo", "hi"].map((tone) => this.fetchName(name, tone, user)));
      ["lo", "hi"].forEach((tone, i) => {
        const f = `said:${name}:${tone}`;
        this.files.set(f, got[i]);
        this.index[`${name}:${tone}`] = [f, 0, got[i].byteLength];
      });
      this.learned.add(name);
    } catch (err) { if (err.again) this.asked.delete(name); }
    this.learning.delete(name);
  }

  // Kept on this device, so a name is only asked for once.
  async fetchName(id, tone, user) {
    const [kind, name] = id.split(":"), team = kind === "team";
    const at = `/api/voice/name?v=1&game=${this.names.game}&tone=${tone}&name=${encodeURIComponent(name)}${team ? "&team=1" : ""}`;
    const store = await globalThis.caches?.open("cz-names").catch(() => null), have = await store?.match(at);
    if (have) return have.arrayBuffer();
    const again = (m) => Object.assign(new Error(m), { again: true });      // worth another try next game
    const r = await fetch("/api/voice/name", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: await user.getIdToken(), name, game: this.names.game, tone, team }) }).catch(() => { throw again("offline"); });
    if (!r.ok) throw r.status === 429 || r.status >= 500 ? again(`HTTP ${r.status}`) : new Error(`HTTP ${r.status}`);
    store?.put(at, r.clone()).catch(() => {});
    return r.arrayBuffer();
  }

  // Recorded (as far as we know), but still on its way?
  loading(keys) {
    if (!this.index) return !!this.coming;
    return keys.every((k) => this.index[k] || this.learning.has(k.slice(0, -3))) && !this.has(keys);
  }

  ready() { return !!this.index && this.audio.ready(); }

  async clip(key) {
    const have = this.clips.get(key);
    if (have) return have;
    const [f, start, len] = this.index[key];
    const data = (await this.file(f)).slice(start, start + len);
    const buf = await new Promise((ok, no) => this.audio.ctx.decodeAudioData(data, ok, no));
    const d = buf.getChannelData(0);
    let a = 0, b = d.length - 1;
    while (a < b && Math.abs(d[a]) < QUIET) a++;
    while (b > a && Math.abs(d[b]) < QUIET) b--;
    const c = { buf, from: a / buf.sampleRate, dur: (b - a + 1) / buf.sampleRate, vol: 1, rate: 1 };
    if (f.startsWith("said:")) {      // as loud and as high as his own recordings
      const hi = f.endsWith(":hi");
      let sum = 0, n = 0;
      for (let i = a; i <= b; i++) if (Math.abs(d[i]) > 0.02) { sum += d[i] * d[i]; n++; }
      if (n) c.vol = Math.min(4, (hi ? LOUD.hi : LOUD.lo) / Math.sqrt(sum / n));
      c.tone = hi ? "hi" : "lo";
      c.vol *= hi ? 0.7 : 0.85;       // what the brighter tone adds
      c.rate = this.names.rate[c.tone];
      c.len = c.dur / c.rate;
    }
    if (this.clips.size > 150) this.clips.delete(this.clips.keys().next().value);
    this.clips.set(key, c);
    return c;
  }

  // Says the pieces ({ key, end }) as one line. Resolves to how long it takes (seconds),
  // or 0 if it was stopped before it started.
  async say(prefix, pieces) {
    this.stop();
    const mine = this.token;
    const clips = await Promise.all(pieces.map((p) => this.clip(prefix(p.key))));
    if (mine !== this.token) return 0;
    const ctx = this.audio.ctx, out = this.bus(), t0 = ctx.currentTime + 0.02;
    let t = t0;
    clips.forEach((c, i) => {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = c.buf; src.playbackRate.value = c.rate; g.gain.value = c.vol;
      src.connect(g); this.tone(g, c.tone).connect(out);
      src.start(t, c.from, c.dur);
      this.playing.push({ src, g });
      t += (c.len || c.dur) + (pieces[i].end ? PAUSE : JOIN);
    });
    return t - t0;
  }

  tone(node, tone) {
    for (const [type, hz, db, q = 1] of TONE[tone] || []) {
      const f = this.audio.ctx.createBiquadFilter();
      f.type = type; f.frequency.value = hz; f.gain.value = db; f.Q.value = q;
      node.connect(f); node = f;
    }
    return node;
  }

  stop() {
    this.token++;
    if (!this.playing.length) return;
    const t = this.audio.ctx.currentTime;
    for (const { src, g } of this.playing) {
      g.gain.setTargetAtTime(0, t, 0.015);
      try { src.stop(t + 0.08); } catch { /* already over */ }
    }
    this.playing = [];
  }
}
