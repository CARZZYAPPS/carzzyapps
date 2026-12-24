// Rhythm Runner soundtrack and sound effects.
// Every sound is synthesized live with the Web Audio API: there are no audio
// files. The music is a sequencer that plays four "zones" (each 16 bars, with
// its own key, tempo, drum kit and instruments). Melodies are generated from a
// seed, so every run sounds a little different. Tempo rises each time the zones
// loop. The game reads the same tempo map, so obstacles always land on the beat.
//
// During a run the player builds the track: the lead melody only sounds when
// its notes are collected (playLead), and instrument layers join as the
// player's groove level rises (layer 0 = drums only ... 4 = everything).

export const BEATS_PER_ZONE = 64; // 16 bars of 4/4
const MAX_BPM = 176;
const LOOP_BPM_STEP = 10; // tempo added each time all four zones have played
const LOOKAHEAD = 0.14; // seconds of audio scheduled ahead of the play head
const TICK_MS = 25;

const SCALES = {
    minor: [0, 2, 3, 5, 7, 8, 10],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    phrygianDom: [0, 1, 4, 5, 7, 8, 10],
    harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
};

// root: bass tonic (MIDI). lead / arpBase: tonic the melody and arpeggio are
// built from. prog: chord per bar, as scale degrees (0 = tonic).
// bassLine: per 16th note, semitones above the chord root (null = rest).
export const ZONES = [
    {
        name: 'NEON DRIVE', bpm: 116, mix: 1, root: 33, lead: 57, arpBase: 57, scale: 'minor', prog: [0, 5, 2, 6],
        bass: 'saw', pad: 'warm', arp: 'up16', arpVoice: 'square', melody: 'saw',
        drums: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', open: '..............x.' },
        bassLine: [0, null, 0, null, 12, null, 0, null, 0, null, 0, null, 12, null, 7, null],
    },
    {
        name: 'CRYSTAL CAVERNS', bpm: 122, mix: 1.22, root: 40, lead: 64, arpBase: 64, scale: 'dorian', prog: [0, 2, 6, 3],
        bass: 'pluck', pad: 'glass', arp: 'updown8', arpVoice: 'bell', melody: 'bell',
        drums: { kick: 'x...x...x...x...', clap: '....x.......x...', open: '..x...x...x...x.', shaker: 'xxxxxxxxxxxxxxxx' },
        bassLine: [0, null, null, 0, null, null, 12, null, null, 0, null, null, 7, null, 12, null],
    },
    {
        name: 'SOLAR DUNES', bpm: 128, mix: 0.84, root: 38, lead: 62, arpBase: 62, scale: 'phrygianDom', prog: [0, 1, 3, 1],
        bass: 'sub', pad: 'drone', arp: null, arpVoice: null, melody: 'pluck',
        drums: { kick: 'x.....x...x.....', snare: '....x.......x...', tomHi: '..x.......x..x..', tomLo: '.....x.x.....x.x', shaker: 'xxxxxxxxxxxxxxxx' },
        bassLine: [0, null, null, null, 0, null, null, 0, null, null, 0, null, null, null, 12, null],
    },
    {
        name: 'HYPERSPACE', bpm: 134, mix: 1.18, root: 42, lead: 66, arpBase: 66, scale: 'harmonicMinor', prog: [0, 5, 3, 4],
        bass: 'roll', pad: 'supersaw', arp: 'up16', arpVoice: 'square', melody: 'supersaw',
        drums: { kick: 'x...x...x...x...', clap: '....x.......x...', open: '..x...x...x...x.', hat: 'xxxxxxxxxxxxxxxx' },
        bassLine: [null, 0, 0, 0, null, 0, 0, 0, null, 0, 0, 0, null, 0, 0, 12],
    },
];

// Two-bar rhythms for the lead: [start 16th, length in 16ths].
const RHYTHMS = [
    [[0, 4], [4, 2], [6, 2], [8, 4], [12, 4], [16, 6], [22, 2], [24, 4], [28, 4]],
    [[0, 3], [3, 3], [6, 2], [8, 2], [10, 2], [12, 4], [16, 8], [24, 2], [26, 2], [28, 4]],
    [[0, 2], [2, 2], [4, 4], [10, 2], [12, 4], [16, 2], [18, 2], [20, 4], [24, 8]],
    [[0, 2], [2, 2], [4, 2], [6, 2], [8, 4], [12, 2], [14, 2], [16, 4], [20, 4], [24, 8]],
    [[0, 3], [3, 3], [6, 4], [10, 2], [12, 4], [16, 3], [19, 3], [22, 6], [28, 4]],
    [[0, 6], [6, 2], [8, 6], [14, 2], [16, 4], [20, 4], [24, 4], [28, 4]],
];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// MIDI note for a position in the zone's scale, counted from `base` (its tonic).
function scaleNote(zone, base, idx) {
    const scale = SCALES[zone.scale];
    const oct = Math.floor(idx / 7);
    const deg = ((idx % 7) + 7) % 7;
    return base + 12 * oct + scale[deg];
}

function foldInto(note, lo) {
    return lo + ((((note - lo) % 12) + 12) % 12);
}

function makeMelody(zone, seed) {
    const rnd = mulberry32(seed);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const rA = pick(RHYTHMS);
    const rB = pick(RHYTHMS);
    const LO = 4, HI = 12;
    const notes = new Map();
    let p = 7;

    const chordAt = (bar) => zone.prog[bar % 4];
    const choose = (bar, step) => {
        const c = chordAt(bar);
        if (step % 8 === 0) {
            // Strong beat: nearest chord tone, nudged a little.
            const target = p + Math.round((rnd() - 0.5) * 4);
            let best = p, bestD = 99;
            for (let o = -14; o <= 21; o += 7) {
                for (const t of [c, c + 2, c + 4]) {
                    const cand = t + o;
                    if (cand < LO || cand > HI) continue;
                    const d = Math.abs(cand - target);
                    if (d < bestD) { bestD = d; best = cand; }
                }
            }
            p = best;
        } else {
            p += pick([-2, -1, -1, 1, 1, 2, 0, 1, -1]);
            if (p < LO) p = LO + (LO - p);
            if (p > HI) p = HI - (p - HI);
        }
        return p;
    };

    const place = (rhythm, barOffset, onlySecondBar, endOnRoot) => {
        rhythm.forEach(([start, len], i) => {
            if (onlySecondBar && start < 16) return;
            const bar = barOffset + Math.floor(start / 16);
            const step = start % 16;
            let idx = choose(bar, step);
            const last = i === rhythm.length - 1;
            if (last && endOnRoot) {
                // Resolve the phrase on the chord's root.
                const c = chordAt(bar);
                idx = c + 7 * Math.round((p - c) / 7);
                if (idx < LO) idx += 7;
                if (idx > HI) idx -= 7;
                p = idx;
            }
            notes.set(barOffset * 16 + start, { midi: scaleNote(zone, zone.lead, idx), len });
        });
    };

    // Bars 0-1: phrase A. Bars 2-3: A's first bar again, then a new ending.
    place(rA, 0, false, false);
    for (const [start, len] of rA) {
        if (start >= 16) break;
        const src = notes.get(start);
        if (src) notes.set(32 + start, { midi: src.midi, len });
    }
    place(rB, 2, true, true);
    return notes;
}

export class Music {
    constructor() {
        this.ctx = null;
        this.playing = false;
        this.t0 = 0;
        this.step = 0;
        this.volume = 0.8;
        this.muted = false;
        this.zoneStarts = [0];
        this.tempo = 1; // under 1 slows everything down (set before a run starts)
        this.melodies = new Map();
        this.seed = 1;
        this.timer = null;
        this.freq = null;
        this.lastZoneLookup = 0;
        this.layer = 4; // instrument layers playing (see LAYER_NAMES)
        this.playerLead = false; // true: the lead only plays notes the player collects
    }

    // Create the audio graph. Must run inside a user gesture the first time.
    ensure() {
        if (this.ctx) {
            if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
            return this.ctx;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        let ctx;
        try {
            ctx = new AC({ latencyHint: 'interactive' });
        } catch (e) {
            ctx = new AC();
        }
        this.ctx = ctx;
        // A second, tiny context for the prism sting: the game pauses the main
        // one while it shows "YOU'RE INVINCIBLE", and the sting has to play then.
        // Made here, during a tap or key press, so browsers let it play.
        try {
            this.fxCtx = new AC();
        } catch (e) {
            this.fxCtx = null;
        }

        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 8;
        comp.ratio.value = 8;
        comp.attack.value = 0.004;
        comp.release.value = 0.16;
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 512;
        this.analyser.smoothingTimeConstant = 0.72;
        this.freq = new Uint8Array(this.analyser.frequencyBinCount);
        this.master.connect(comp);
        comp.connect(this.analyser);
        this.analyser.connect(ctx.destination);

        // Music path goes through a filter so hits and game over can muffle it.
        this.filter = ctx.createBiquadFilter();
        this.filter.type = 'lowpass';
        this.filter.frequency.value = 20000;
        this.filter.Q.value = 0.8;
        this.musicGain = ctx.createGain();
        this.zoneMix = ctx.createGain(); // evens out loudness between zones
        this.musicGain.connect(this.zoneMix);
        this.zoneMix.connect(this.filter);
        this.filter.connect(this.master);

        this.sfx = ctx.createGain();
        this.sfx.gain.value = 0.7;
        this.sfx.connect(this.master);

        // Reverb
        this.reverb = ctx.createConvolver();
        this.reverb.buffer = this.makeImpulse(2.6, 2.8);
        this.revSend = ctx.createGain();
        const revReturn = ctx.createGain();
        revReturn.gain.value = 0.32;
        this.revSend.connect(this.reverb);
        this.reverb.connect(revReturn);
        revReturn.connect(this.musicGain);

        // Tempo-synced echo
        this.delay = ctx.createDelay(2);
        this.delay.delayTime.value = 0.39;
        const fb = ctx.createGain();
        fb.gain.value = 0.36;
        const dlp = ctx.createBiquadFilter();
        dlp.type = 'lowpass';
        dlp.frequency.value = 2600;
        this.delaySend = ctx.createGain();
        const delayReturn = ctx.createGain();
        delayReturn.gain.value = 0.42;
        this.delaySend.connect(this.delay);
        this.delay.connect(dlp);
        dlp.connect(fb);
        fb.connect(this.delay);
        dlp.connect(delayReturn);
        delayReturn.connect(this.musicGain);

        // Instrument buses (bass and pad "duck" under the kick)
        this.drumBus = this.bus(0.72);
        this.bassBus = this.bus(0.68);
        this.padBus = this.bus(0.42);
        this.leadBus = this.bus(0.52);

        // Shared noise
        const len = ctx.sampleRate * 2;
        this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

        return ctx;
    }

    bus(gain) {
        const g = this.ctx.createGain();
        g.gain.value = gain;
        g.base = gain;
        g.connect(this.musicGain);
        return g;
    }

    makeImpulse(seconds, decay) {
        const ctx = this.ctx;
        const len = Math.floor(ctx.sampleRate * seconds);
        const buf = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
            const d = buf.getChannelData(ch);
            for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
        }
        return buf;
    }

    // ---------- Tempo map ----------

    bpmOf(z) {
        const base = ZONES[z % ZONES.length].bpm;
        return Math.round(Math.min(MAX_BPM, base + Math.floor(z / ZONES.length) * LOOP_BPM_STEP) * this.tempo);
    }

    zoneStart(z) {
        while (this.zoneStarts.length <= z) {
            const i = this.zoneStarts.length - 1;
            this.zoneStarts.push(this.zoneStarts[i] + BEATS_PER_ZONE * 60 / this.bpmOf(i));
        }
        return this.zoneStarts[z];
    }

    timeAtBeat(b) {
        if (b < 0) return this.t0 + b * 60 / this.bpmOf(0);
        const z = Math.floor(b / BEATS_PER_ZONE);
        return this.t0 + this.zoneStart(z) + (b - z * BEATS_PER_ZONE) * 60 / this.bpmOf(z);
    }

    beatAt(t) {
        const s = t - this.t0;
        if (s < 0) return s * this.bpmOf(0) / 60;
        let z = this.lastZoneLookup;
        if (this.zoneStart(z) > s) z = 0;
        while (this.zoneStart(z + 1) <= s) z++;
        this.lastZoneLookup = z;
        return z * BEATS_PER_ZONE + (s - this.zoneStart(z)) * this.bpmOf(z) / 60;
    }

    // Audio time the listener is hearing right now (accounts for output latency).
    now() {
        const ctx = this.ctx;
        if (!ctx) return performance.now() / 1000;
        if (ctx.getOutputTimestamp && ctx.state === 'running') {
            const ts = ctx.getOutputTimestamp();
            if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
                const t = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
                if (Math.abs(t - ctx.currentTime) < 0.5) return t;
            }
        }
        return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    }

    chordAt(beat) {
        const b = Math.max(0, beat);
        const z = Math.floor(b / BEATS_PER_ZONE);
        const zone = ZONES[z % ZONES.length];
        const bar = Math.floor((b - z * BEATS_PER_ZONE) / 4);
        return { zone, deg: zone.prog[bar % 4] };
    }

    // ---------- Transport ----------

    start({ playerLead = false, layer = 4 } = {}) {
        const ctx = this.ensure();
        if (!ctx) return false;
        const now = ctx.currentTime;
        this.filter.frequency.cancelScheduledValues(now);
        this.filter.frequency.setValueAtTime(20000, now);
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(1, now);
        this.seed = (Math.random() * 1e9) >>> 0;
        this.melodies.clear();
        this.lastZoneLookup = 0;
        this.t0 = now + 0.2 + 4 * 60 / this.bpmOf(0); // one bar of count-in
        this.step = -16;
        this.playing = true;
        this.playerLead = playerLead;
        this.layer = layer;
        this.delay.delayTime.setValueAtTime(0.75 * 60 / this.bpmOf(0), now);
        this.zoneMix.gain.cancelScheduledValues(now);
        this.zoneMix.gain.setValueAtTime(ZONES[0].mix, now);
        clearInterval(this.timer);
        this.timer = setInterval(() => this.tick(), TICK_MS);
        this.tick();
        return true;
    }

    stop(powerDown) {
        this.playing = false;
        clearInterval(this.timer);
        this.timer = null;
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        if (powerDown) {
            this.filter.frequency.cancelScheduledValues(now);
            this.filter.frequency.setValueAtTime(8000, now);
            this.filter.frequency.exponentialRampToValueAtTime(90, now + 1.4);
            this.musicGain.gain.cancelScheduledValues(now);
            this.musicGain.gain.setValueAtTime(1, now);
            this.musicGain.gain.linearRampToValueAtTime(0, now + 1.6);
            this.powerDownSfx();
        } else {
            this.musicGain.gain.cancelScheduledValues(now);
            this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, now);
            this.musicGain.gain.linearRampToValueAtTime(0, now + 0.15);
        }
    }

    pause() {
        if (this.ctx && this.ctx.state === 'running') return this.ctx.suspend();
        return Promise.resolve();
    }

    resume() {
        if (this.ctx && this.ctx.state !== 'running') return this.ctx.resume();
        return Promise.resolve();
    }

    setVolume(v) {
        this.volume = v;
        if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, 0.03);
    }

    setMuted(m) {
        this.muted = m;
        this.setVolume(this.volume);
    }

    // Spectrum for the visualizer (0-255 per bin), or null before audio starts.
    spectrum() {
        if (!this.analyser || !this.playing) return null;
        this.analyser.getByteFrequencyData(this.freq);
        return this.freq;
    }

    tick() {
        if (!this.playing || !this.ctx) return;
        const ctx = this.ctx;
        const horizon = ctx.currentTime + LOOKAHEAD;
        for (let guard = 0; guard < 64; guard++) {
            const t = this.timeAtBeat(this.step / 4);
            if (t > horizon) break;
            if (t >= ctx.currentTime - 0.03) this.playStep(this.step, t);
            this.step++;
        }
    }

    melodyFor(z) {
        let m = this.melodies.get(z);
        if (!m) {
            m = makeMelody(ZONES[z % ZONES.length], this.seed + z * 7919);
            this.melodies.set(z, m);
        }
        return m;
    }

    // The lead's notes for zone z, as { step: { midi, len } }, where step counts
    // 16ths from the start of a four-bar phrase that repeats in bars 4-13.
    phraseFor(z) {
        return this.melodyFor(z);
    }

    // Play one collected melody note at audio time t.
    playLead(t, midi, beats, z) {
        if (!this.ctx) return;
        const zone = ZONES[z % ZONES.length];
        const dur = Math.max(0.08, beats * 60 / this.bpmOf(z));
        this.lead(Math.max(t, this.ctx.currentTime), midi, dur, zone.melody, 1.15);
    }

    // A bright chime an octave above a collected note.
    sparkle(t, midi) {
        if (!this.ctx) return;
        this.bell(Math.max(t, this.ctx.currentTime), mtof(midi + 24), 0.035, 0.35, this.sfx, 0.25, 0.2);
    }

    // A short chord when the player phases through a gate.
    stab(t, beat) {
        if (!this.ctx) return;
        const { zone, deg } = this.chordAt(beat);
        const at = Math.max(t, this.ctx.currentTime);
        [deg, deg + 2, deg + 4].forEach((i, k) => {
            this.bell(at + k * 0.012, mtof(scaleNote(zone, zone.lead, i + 7)), 0.05, 0.3, this.sfx, 0.2, 0.15);
        });
    }

    playStep(step, t) {
        if (step < 0) {
            // Count-in: four rim clicks.
            if (step % 4 === 0) this.rim(t, step === -4 ? 1 : 0.7, step === -4 ? 2100 : 1600);
            return;
        }
        const z = Math.floor(step / (BEATS_PER_ZONE * 4));
        const zone = ZONES[z % ZONES.length];
        const local = step - z * BEATS_PER_ZONE * 4;
        const bar = Math.floor(local / 16);
        const s = local % 16;
        const bpm = this.bpmOf(z);
        const stepDur = 60 / bpm / 4;
        const deg = zone.prog[bar % 4];
        const chordRoot = zone.root + SCALES[zone.scale][deg];
        const breakdown = bar === 12 || bar === 13;
        const build = bar >= 14;
        const full = bar >= 4 && !breakdown && !build;
        const d = zone.drums;
        const on = (pat) => pat && pat[s] === 'x';

        if (bar === 0 && s === 0) {
            this.delay.delayTime.setValueAtTime(0.75 * 60 / bpm, t);
            this.zoneMix.gain.setTargetAtTime(zone.mix, t - 0.05, 0.03);
            this.crash(t, 1);
            if (z > 0) this.boom(t);
        }
        if (bar === 4 && s === 0) this.crash(t, 0.7);
        if (bar === 14 && s === 0) this.riser(t, 32 * stepDur);

        // Drums
        if (!breakdown) {
            const lastBeats = bar === 15 && s >= 14;
            if (build) {
                if (s % 4 === 0 && !lastBeats) this.kick(t, 1);
                const every = bar === 14 ? 2 : 1;
                if (s % every === 0 && !lastBeats) {
                    const prog = (bar - 14) * 16 + s;
                    this.snare(t, 0.25 + 0.6 * prog / 32, 0.15);
                }
            } else {
                if (on(d.kick)) this.kick(t, 1);
                if (bar >= 2) {
                    if (on(d.snare)) this.snare(t, 0.9, zone.name === 'NEON DRIVE' ? 0.55 : 0.2);
                    if (on(d.clap)) this.clap(t, 0.9);
                }
                if (on(d.hat)) this.hat(t, s % 4 === 0 ? 0.9 : 0.55, false);
                if (on(d.open)) this.hat(t, 0.8, true);
                if (on(d.shaker)) this.shaker(t, s % 2 === 0 ? 0.9 : 0.55);
                if (bar >= 2) {
                    if (on(d.tomHi)) this.tom(t, mtof(zone.root + 19), 0.8);
                    if (on(d.tomLo)) this.tom(t, mtof(zone.root + 12), 0.9);
                }
            }
        }

        // Bass
        if (!breakdown && bar >= 2 && this.layer >= 1 && !(bar === 15 && s >= 12)) {
            const off = zone.bassLine[s];
            if (off !== null && off !== undefined) {
                let len = 1;
                while (len < 4 && s + len < 16 && zone.bassLine[s + len] === null) len++;
                this.bass(t, chordRoot + off, len * stepDur * 0.92, zone.bass);
            }
        }

        // Pad: one chord per bar
        if (s === 0) {
            const tones = [deg, deg + 2, deg + 4].map((i) => foldInto(scaleNote(zone, zone.root, i), 55));
            this.pad(t, tones, 16 * stepDur, zone.pad, (breakdown ? 1.2 : 1) * (this.layer >= 2 ? 1 : 0.5));
        }

        // Arpeggio
        if (zone.arp && (full || breakdown) && this.layer >= 2) {
            const rate = zone.arp === 'updown8' ? 2 : 1;
            if (s % rate === 0) {
                const n = s / rate;
                const order = zone.arp === 'updown8' ? [0, 1, 2, 3, 2, 1, 0, 1] : [0, 1, 2, 3, 1, 2, 3, 4];
                const steps = [deg, deg + 2, deg + 4, deg + 7, deg + 9];
                const idx = steps[order[n % order.length]];
                this.arp(t, scaleNote(zone, zone.arpBase, idx), zone.arpVoice, breakdown ? 0.7 : 1);
            }
        }

        // Chimes: chord tones on the off-beats once the groove reaches layer 3.
        if (full && this.layer >= 3 && s % 4 === 2) {
            const tones = [deg + 7, deg + 9, deg + 11, deg + 9];
            const idx = tones[(s >> 2) % 4];
            this.bell(t, mtof(scaleNote(zone, zone.lead, idx)), 0.045, 0.45, this.leadBus, 0.3, 0.35);
        }
        // Overdrive (layer 4): extra claps and sixteenth hats.
        if (full && this.layer >= 4) {
            if (!d.clap && (s === 4 || s === 12)) this.clap(t, 0.55);
            if (!d.hat && s % 2 === 1) this.hat(t, 0.4, false);
            if (s === 0 && bar % 2 === 0) this.crash(t, 0.35);
        }

        // Lead melody (during a run the player plays it by collecting notes)
        if ((full || breakdown) && !this.playerLead) {
            const mel = this.melodyFor(z);
            const ev = mel.get((bar % 4) * 16 + s);
            if (ev) this.lead(t, ev.midi, ev.len * stepDur, zone.melody);
        }
        // Solar Dunes: a plucked drone keeps the groove going.
        if (zone.melody === 'pluck' && !full && !build && s % 8 === 4) {
            this.lead(t, zone.lead + (s === 4 ? 0 : 7), stepDur * 2, 'pluck', 0.45);
        }
    }

    // ---------- Helpers ----------

    o(type, freq, t) {
        const o = this.ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(freq, t);
        return o;
    }

    g(v = 0) {
        const g = this.ctx.createGain();
        g.gain.value = v;
        return g;
    }

    f(type, freq, q = 0.7) {
        const f = this.ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q;
        return f;
    }

    noiseSrc(t, dur) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noise;
        src.start(t, Math.random() * 1.4, dur + 0.05);
        return src;
    }

    send(node, rev = 0, del = 0) {
        if (rev > 0) {
            const g = this.g(rev);
            node.connect(g);
            g.connect(this.revSend);
        }
        if (del > 0) {
            const g = this.g(del);
            node.connect(g);
            g.connect(this.delaySend);
        }
    }

    duck(t) {
        for (const bus of [this.padBus, this.bassBus]) {
            const base = bus.base;
            bus.gain.setValueAtTime(base * 0.3, t);
            bus.gain.linearRampToValueAtTime(base, t + 0.2);
        }
    }

    // ---------- Drums ----------

    kick(t, v) {
        const o = this.o('sine', 160, t);
        o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
        const g = this.g(0.0001);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(1.0 * v, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        o.connect(g).connect(this.drumBus);
        o.start(t);
        o.stop(t + 0.45);
        const n = this.noiseSrc(t, 0.02);
        const hp = this.f('highpass', 2500);
        const ng = this.g(0);
        ng.gain.setValueAtTime(0.25 * v, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
        n.connect(hp).connect(ng).connect(this.drumBus);
        this.duck(t);
    }

    snare(t, v, verb) {
        const n = this.noiseSrc(t, 0.25);
        const hp = this.f('highpass', 1300);
        const g = this.g(0);
        g.gain.setValueAtTime(0.55 * v, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        n.connect(hp).connect(g).connect(this.drumBus);
        this.send(g, verb);
        const o = this.o('triangle', 200, t);
        o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
        const og = this.g(0);
        og.gain.setValueAtTime(0.45 * v, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        o.connect(og).connect(this.drumBus);
        o.start(t);
        o.stop(t + 0.14);
    }

    clap(t, v) {
        const n = this.noiseSrc(t, 0.3);
        const bp = this.f('bandpass', 1150, 0.9);
        const g = this.g(0);
        for (let i = 0; i < 3; i++) {
            g.gain.setValueAtTime(0.6 * v, t + i * 0.011);
            g.gain.exponentialRampToValueAtTime(0.05, t + i * 0.011 + 0.01);
        }
        g.gain.setValueAtTime(0.5 * v, t + 0.033);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        n.connect(bp).connect(g).connect(this.drumBus);
        this.send(g, 0.3);
    }

    hat(t, v, open) {
        const len = open ? 0.26 : 0.045;
        const n = this.noiseSrc(t, len);
        const hp = this.f('highpass', 7600);
        const g = this.g(0);
        g.gain.setValueAtTime(0.22 * v, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + len);
        n.connect(hp).connect(g).connect(this.drumBus);
    }

    shaker(t, v) {
        const n = this.noiseSrc(t, 0.08);
        const bp = this.f('bandpass', 6200, 1.4);
        const g = this.g(0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.13 * v, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        n.connect(bp).connect(g).connect(this.drumBus);
    }

    tom(t, freq, v) {
        const o = this.o('sine', freq * 1.35, t);
        o.frequency.exponentialRampToValueAtTime(freq, t + 0.1);
        const g = this.g(0);
        g.gain.setValueAtTime(0.42 * v, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        o.connect(g).connect(this.drumBus);
        this.send(g, 0.25);
        o.start(t);
        o.stop(t + 0.36);
    }

    crash(t, v) {
        const n = this.noiseSrc(t, 1.9);
        const hp = this.f('highpass', 3800);
        const g = this.g(0);
        g.gain.setValueAtTime(0.3 * v, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
        n.connect(hp).connect(g).connect(this.drumBus);
        this.send(g, 0.5);
    }

    rim(t, v, freq) {
        const o = this.o('square', freq, t);
        const bp = this.f('bandpass', freq, 3);
        const g = this.g(0);
        g.gain.setValueAtTime(0.35 * v, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        o.connect(bp).connect(g).connect(this.drumBus);
        o.start(t);
        o.stop(t + 0.06);
    }

    boom(t) {
        const o = this.o('sine', 95, t);
        o.frequency.exponentialRampToValueAtTime(30, t + 0.9);
        const g = this.g(0);
        g.gain.setValueAtTime(0.8, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
        o.connect(g).connect(this.drumBus);
        this.send(g, 0.4);
        o.start(t);
        o.stop(t + 1.2);
    }

    riser(t, dur) {
        const n = this.noiseSrc(t, dur);
        const bp = this.f('bandpass', 300, 3.5);
        bp.frequency.setValueAtTime(300, t);
        bp.frequency.exponentialRampToValueAtTime(7000, t + dur);
        const g = this.g(0);
        g.gain.setValueAtTime(0.001, t);
        g.gain.exponentialRampToValueAtTime(0.22, t + dur * 0.97);
        g.gain.linearRampToValueAtTime(0, t + dur);
        n.connect(bp).connect(g).connect(this.musicGain);
        this.send(g, 0.4);
    }

    // ---------- Instruments ----------

    bass(t, midi, dur, style) {
        const freq = mtof(midi);
        const out = this.g(0);
        const end = t + dur;
        if (style === 'saw' || style === 'roll') {
            const o = this.o('sawtooth', freq, t);
            const lp = this.f('lowpass', 180, style === 'roll' ? 4 : 6);
            const peak = style === 'roll' ? 1900 : 1300;
            lp.frequency.setValueAtTime(180, t);
            lp.frequency.linearRampToValueAtTime(peak, t + 0.008);
            lp.frequency.exponentialRampToValueAtTime(style === 'roll' ? 350 : 280, t + (style === 'roll' ? 0.09 : 0.22));
            o.connect(lp).connect(out);
            o.start(t);
            o.stop(end + 0.06);
            const sub = this.o('sine', freq / (style === 'roll' ? 1 : 2), t);
            const sg = this.g(0.5);
            sub.connect(sg).connect(out);
            sub.start(t);
            sub.stop(end + 0.06);
        } else if (style === 'pluck') {
            const o = this.o('triangle', freq * 2, t);
            const s = this.o('sine', freq, t);
            const lp = this.f('lowpass', 1100, 2);
            lp.frequency.setValueAtTime(1600, t);
            lp.frequency.exponentialRampToValueAtTime(300, t + 0.25);
            o.connect(lp).connect(out);
            s.connect(out);
            o.start(t); s.start(t);
            o.stop(end + 0.06); s.stop(end + 0.06);
        } else {
            const o = this.o('sine', freq, t);
            const h = this.o('triangle', freq * 2, t);
            const hg = this.g(0.18);
            o.connect(out);
            h.connect(hg).connect(out);
            o.start(t); h.start(t);
            o.stop(end + 0.08); h.stop(end + 0.08);
        }
        const peak = style === 'sub' ? 0.48 : 0.5;
        out.gain.setValueAtTime(0.0001, t);
        out.gain.exponentialRampToValueAtTime(peak, t + 0.006);
        if (style === 'pluck' || style === 'roll') {
            out.gain.exponentialRampToValueAtTime(0.001, t + Math.min(dur, style === 'roll' ? 0.14 : 0.32));
        } else {
            out.gain.setValueAtTime(peak * 0.85, end - 0.01);
            out.gain.exponentialRampToValueAtTime(0.001, end + 0.05);
        }
        out.connect(this.bassBus);
    }

    pad(t, notes, dur, style, level = 1) {
        const out = this.g(0);
        const cut = { warm: 1500, glass: 3000, drone: 700, supersaw: 2600 }[style] || 1500;
        const lp = this.f('lowpass', cut, 0.8);
        const attack = style === 'supersaw' ? 0.04 : style === 'glass' ? 0.5 : 0.35;
        const vol = (style === 'drone' ? 0.055 : style === 'glass' ? 0.095 : 0.075) * level;
        out.gain.setValueAtTime(0.0001, t);
        out.gain.linearRampToValueAtTime(vol, t + attack);
        out.gain.setValueAtTime(vol, t + dur - 0.05);
        out.gain.linearRampToValueAtTime(0.0001, t + dur + 0.4);
        lp.connect(out);
        out.connect(this.padBus);
        this.send(out, 0.5);
        const stop = t + dur + 0.45;
        const list = style === 'drone' ? [notes[0] - 12, notes[0] - 5] : notes;
        for (const m of list) {
            const freq = mtof(m);
            if (style === 'glass') {
                const a = this.o('sine', freq, t);
                const b = this.o('triangle', freq * 2, t);
                const bg = this.g(0.35);
                a.connect(lp);
                b.connect(bg).connect(lp);
                a.start(t); b.start(t); a.stop(stop); b.stop(stop);
            } else {
                const detunes = style === 'supersaw' ? [-16, 0, 16] : [-8, 8];
                for (const dt of detunes) {
                    const o = this.o('sawtooth', freq, t);
                    o.detune.value = dt;
                    o.connect(lp);
                    o.start(t);
                    o.stop(stop);
                }
            }
        }
    }

    bell(t, freq, vol, decay, dest, rev = 0.3, del = 0.3) {
        const c = this.o('sine', freq, t);
        const m = this.o('sine', freq * 4, t);
        const mg = this.g(0);
        mg.gain.setValueAtTime(freq * 1.8, t);
        mg.gain.exponentialRampToValueAtTime(freq * 0.1, t + decay * 0.6);
        m.connect(mg).connect(c.frequency);
        const g = this.g(0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, t + decay);
        c.connect(g).connect(dest);
        this.send(g, rev, del);
        c.start(t); m.start(t);
        c.stop(t + decay + 0.05); m.stop(t + decay + 0.05);
    }

    arp(t, midi, voice, level) {
        const freq = mtof(midi);
        if (voice === 'bell') {
            this.bell(t, freq, 0.11 * level, 0.5, this.leadBus, 0.3, 0.3);
            return;
        }
        const o = this.o('square', freq, t);
        const lp = this.f('lowpass', 2400, 1.5);
        const g = this.g(0);
        g.gain.setValueAtTime(0.07 * level, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        o.connect(lp).connect(g).connect(this.leadBus);
        this.send(g, 0.1, 0.35);
        o.start(t);
        o.stop(t + 0.15);
    }

    lead(t, midi, dur, style, level = 1) {
        const freq = mtof(midi);
        if (style === 'bell') {
            this.bell(t, freq, 0.2 * level, Math.max(0.6, dur * 1.5), this.leadBus, 0.35, 0.3);
            return;
        }
        const out = this.g(0);
        const end = t + dur;
        if (style === 'pluck') {
            const o = this.o('sawtooth', freq * 1.012, t);
            o.frequency.exponentialRampToValueAtTime(freq, t + 0.04);
            const lp = this.f('lowpass', 5000, 9);
            lp.frequency.setValueAtTime(5000, t);
            lp.frequency.exponentialRampToValueAtTime(500, t + 0.35);
            o.connect(lp).connect(out);
            o.start(t);
            o.stop(t + 0.9);
            out.gain.setValueAtTime(0.0001, t);
            out.gain.exponentialRampToValueAtTime(0.2 * level, t + 0.004);
            out.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
            out.connect(this.leadBus);
            this.send(out, 0.35, 0.25);
            return;
        }
        const lp = this.f('lowpass', style === 'supersaw' ? 3600 : 2800, 1.5);
        const voices = style === 'supersaw'
            ? [['sawtooth', -14, 1], ['sawtooth', 0, 1], ['sawtooth', 14, 1], ['sawtooth', 1200, 0.35]]
            : [['sawtooth', -6, 1], ['square', 6, 0.6]];
        const lfo = this.o('sine', 5.5, t);
        const lfoG = this.g(0);
        lfoG.gain.setValueAtTime(0, t);
        lfoG.gain.linearRampToValueAtTime(9, t + Math.min(0.4, dur));
        lfo.connect(lfoG);
        for (const [type, det, v] of voices) {
            const o = this.o(type, freq, t);
            o.detune.value = det;
            lfoG.connect(o.detune);
            const vg = this.g(v);
            o.connect(vg).connect(lp);
            o.start(t);
            o.stop(end + 0.2);
        }
        lfo.start(t);
        lfo.stop(end + 0.2);
        lp.connect(out);
        const vol = (style === 'supersaw' ? 0.05 : 0.08) * level;
        out.gain.setValueAtTime(0.0001, t);
        out.gain.exponentialRampToValueAtTime(vol, t + 0.012);
        out.gain.setValueAtTime(vol * 0.8, Math.max(t + 0.02, end - 0.02));
        out.gain.exponentialRampToValueAtTime(0.0005, end + 0.15);
        out.connect(this.leadBus);
        this.send(out, 0.3, 0.32);
    }

    // ---------- Sound effects (played immediately) ----------

    get t() {
        return this.ctx ? this.ctx.currentTime : 0;
    }

    // Phase shift: a quick zap that rises into one color and falls into the other.
    shift(up) {
        if (!this.ctx) return;
        const t = this.t;
        const o = this.o('sawtooth', up ? 300 : 900, t);
        o.frequency.exponentialRampToValueAtTime(up ? 900 : 300, t + 0.08);
        const bp = this.f('bandpass', 1200, 2);
        const g = this.g(0);
        g.gain.setValueAtTime(0.07, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        o.connect(bp).connect(g).connect(this.sfx);
        o.start(t);
        o.stop(t + 0.12);
    }

    // Groove level changed: a rising chord when a layer joins, a fall when one drops.
    layerChange(up, beat) {
        if (!this.ctx) return;
        const t = this.t;
        if (up) {
            const { zone, deg } = this.chordAt(beat);
            [0, 2, 4, 7].forEach((i, k) => {
                this.bell(t + k * 0.045, mtof(scaleNote(zone, zone.lead, deg + i + 7)), 0.06, 0.4, this.sfx, 0.3, 0.2);
            });
        } else {
            const o = this.o('triangle', 600, t);
            o.frequency.exponentialRampToValueAtTime(120, t + 0.35);
            const g = this.g(0);
            g.gain.setValueAtTime(0.12, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
            o.connect(g).connect(this.sfx);
            o.start(t);
            o.stop(t + 0.4);
        }
    }

    lane() {
        if (!this.ctx) return;
        const t = this.t;
        const n = this.noiseSrc(t, 0.07);
        const bp = this.f('bandpass', 3000, 1.2);
        const g = this.g(0);
        g.gain.setValueAtTime(0.06, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        n.connect(bp).connect(g).connect(this.sfx);
    }

    perfect() {
        if (!this.ctx) return;
        const t = this.t;
        this.bell(t, 1760, 0.05, 0.25, this.sfx, 0.1, 0);
        this.bell(t + 0.05, 2637, 0.04, 0.3, this.sfx, 0.1, 0);
    }

    // Prism pickup: a whoosh up into a sparkling major arpeggio over a shimmering
    // chord and a riser, filling the 1.4 s pickup pause. Plays on its own context (see ensure()).
    prismSting() {
        const ctx = this.fxCtx;
        if (!ctx || this.muted) return;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const t = ctx.currentTime + 0.02;
        const out = ctx.createGain();
        out.gain.value = this.volume * 2;
        const lim = ctx.createDynamicsCompressor();
        lim.threshold.value = -8;
        lim.ratio.value = 12;
        out.connect(lim).connect(ctx.destination);
        // Echoes for sparkle.
        const dl = ctx.createDelay(1);
        dl.delayTime.value = 0.14;
        const fb = ctx.createGain();
        fb.gain.value = 0.35;
        const wet = ctx.createGain();
        wet.gain.value = 0.4;
        dl.connect(fb).connect(dl);
        dl.connect(wet).connect(out);
        const voice = (type, freq, start, dur, vol, echo = true) => {
            const o = ctx.createOscillator();
            o.type = type;
            o.frequency.value = freq;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0, start);
            g.gain.linearRampToValueAtTime(vol, start + 0.01);
            g.gain.exponentialRampToValueAtTime(0.001, start + dur);
            o.connect(g).connect(out);
            if (echo) g.connect(dl);
            o.start(start);
            o.stop(start + dur + 0.05);
            return o;
        };
        // Whoosh: a sawtooth sweeping up through an opening filter.
        const sw = ctx.createOscillator();
        sw.type = 'sawtooth';
        sw.frequency.setValueAtTime(110, t);
        sw.frequency.exponentialRampToValueAtTime(880, t + 0.35);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(300, t);
        lp.frequency.exponentialRampToValueAtTime(6000, t + 0.35);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.001, t);
        sg.gain.exponentialRampToValueAtTime(0.18, t + 0.3);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        sw.connect(lp).connect(sg).connect(out);
        sw.start(t);
        sw.stop(t + 0.5);
        // Sparkling arpeggio, two octaves up...
        [72, 76, 79, 84, 88, 91, 96].forEach((m, i) => {
            const st = t + 0.3 + i * 0.055;
            voice('triangle', mtof(m), st, 0.5, 0.08);
            voice('sine', mtof(m + 12), st, 0.3, 0.025);
        });
        // ...then glitter tumbling back down through the rest of the pause.
        [96, 91, 88, 84, 91, 88, 84, 79, 88, 84, 79, 76].forEach((m, i) => {
            const st = t + 0.75 + i * 0.05;
            voice('sine', mtof(m), st, 0.35, 0.035 * (1 - i / 16));
        });
        // Shimmering chord under all of it, held for the whole pause (the game
        // waits 1.4 s) and fading out as the music comes back in.
        const trem = ctx.createOscillator();
        trem.frequency.value = 9;
        const tg = ctx.createGain();
        tg.gain.value = 0.012;
        const pad = ctx.createGain();
        pad.gain.setValueAtTime(0, t + 0.3);
        pad.gain.linearRampToValueAtTime(0.035, t + 0.45);
        pad.gain.setValueAtTime(0.035, t + 1.3);
        pad.gain.exponentialRampToValueAtTime(0.001, t + 2.1);
        trem.connect(tg).connect(pad.gain);
        pad.connect(out);
        pad.connect(dl);
        trem.start(t + 0.3);
        trem.stop(t + 2.15);
        [48, 60, 64, 67, 72].forEach((m) => {
            [-6, 6].forEach((cents) => {
                const o = ctx.createOscillator();
                o.type = m < 50 ? 'sine' : 'triangle';
                o.frequency.value = mtof(m);
                o.detune.value = cents;
                o.connect(pad);
                o.start(t + 0.3);
                o.stop(t + 2.15);
            });
        });
        // Riser: filtered noise building up into the moment the music restarts.
        const len = Math.floor(ctx.sampleRate * 0.7);
        const nb = ctx.createBuffer(1, len, ctx.sampleRate);
        const nd = nb.getChannelData(0);
        for (let k = 0; k < len; k++) nd[k] = Math.random() * 2 - 1;
        const ns = ctx.createBufferSource();
        ns.buffer = nb;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2;
        bp.frequency.setValueAtTime(800, t + 0.75);
        bp.frequency.exponentialRampToValueAtTime(7000, t + 1.42);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.001, t + 0.75);
        ng.gain.exponentialRampToValueAtTime(0.09, t + 1.38);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 1.45);
        ns.connect(bp).connect(ng).connect(out);
        ns.start(t + 0.75);
    }

    powerup() {
        if (!this.ctx) return;
        const t = this.t;
        [0, 4, 7, 12].forEach((s, i) => {
            const o = this.o('square', mtof(72 + s), t + i * 0.05);
            const g = this.g(0);
            g.gain.setValueAtTime(0.07, t + i * 0.05);
            g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.16);
            o.connect(g).connect(this.sfx);
            this.send(g, 0.2, 0);
            o.start(t + i * 0.05);
            o.stop(t + i * 0.05 + 0.18);
        });
    }

    hit() {
        if (!this.ctx) return;
        const t = this.t;
        const n = this.noiseSrc(t, 0.35);
        const lp = this.f('lowpass', 1400, 1);
        const g = this.g(0);
        g.gain.setValueAtTime(0.5, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        n.connect(lp).connect(g).connect(this.sfx);
        const o = this.o('sawtooth', 180, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.3);
        const og = this.g(0);
        og.gain.setValueAtTime(0.25, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        o.connect(og).connect(this.sfx);
        o.start(t);
        o.stop(t + 0.32);
        // Muffle the music for a moment.
        this.filter.frequency.cancelScheduledValues(t);
        this.filter.frequency.setValueAtTime(650, t);
        this.filter.frequency.exponentialRampToValueAtTime(20000, t + 0.9);
    }

    powerDownSfx() {
        const t = this.t;
        const o = this.o('sawtooth', 420, t);
        o.frequency.exponentialRampToValueAtTime(35, t + 1.3);
        const lp = this.f('lowpass', 2000, 2);
        lp.frequency.setValueAtTime(2000, t);
        lp.frequency.exponentialRampToValueAtTime(150, t + 1.3);
        const g = this.g(0);
        g.gain.setValueAtTime(0.18, t);
        g.gain.linearRampToValueAtTime(0, t + 1.4);
        o.connect(lp).connect(g).connect(this.sfx);
        o.start(t);
        o.stop(t + 1.45);
    }
}
