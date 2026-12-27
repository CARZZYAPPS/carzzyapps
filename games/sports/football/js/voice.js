// Plays the commentators' recordings: whole phrases, and the player and team names that go
// between them. voice/index.json says where each one is: { key: [file, start, length] },
// in files that are many short MP3s one after the other. Each player's name is a file of
// its own, so a game only loads the names on its two rosters.
const QUIET = 0.0015;      // anything softer at a piece's edges is silence the MP3 added
const JOIN = 0.09;        // seconds between two pieces of a sentence: a short breath
const PAUSE = 0.2;        // and after a sentence

export class Voice {
  // dir: the folder of the recordings. version: a number that changes when they do.
  constructor(audio, { dir, version }) {
    this.url = (f) => `${dir}${f}?v=${version}`;
    this.audio = audio;
    this.index = null;
    this.files = new Map();   // file name -> its bytes, or a promise of them
    this.clips = new Map();   // key -> decoded piece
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

  // Loads the phrases and these players' names, a few files at a time.
  async load(names = []) {
    try {
      await this.contents();
      const files = new Set(["cal.bin", "duke.bin"]);
      for (const n of names) { const at = this.index[`name:${n}:lo`]; if (at) files.add(at[0]); }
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

  // Recorded (as far as we know), but still on its way?
  loading(keys) { return this.index ? keys.every((k) => this.index[k]) && !this.has(keys) : !!this.coming; }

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
    const c = { buf, from: a / buf.sampleRate, dur: (b - a + 1) / buf.sampleRate };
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
      src.buffer = c.buf;
      src.connect(g); g.connect(out);
      src.start(t, c.from, c.dur);
      this.playing.push({ src, g });
      t += c.dur + (pieces[i].end ? PAUSE : JOIN);
    });
    return t - t0;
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
