// Rhythm Runner: a 3D lane runner that moves to a soundtrack generated live by
// music.js. Positions are measured in beats: the player is always at z = 0 and
// everything ahead sits at z = -(itsBeat - currentBeat) * U, so the world
// scrolls in lockstep with the music. The player acts ON the beat; obstacles
// sit half a beat later, so a jump on the kick drum carries you over them.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Music, ZONES, BEATS_PER_ZONE, mulberry32 } from './music.js?v=1';

// ---------- Tuning ----------
const U = 8; // world units per beat
const LANE_W = 2.2;
const LANES = [-LANE_W, 0, LANE_W];
const VIEW_BEATS = 21;
const JUMP_BEATS = 1;
const JUMP_H = 2.3;
const FALL_SPEED = 14; // units per beat when diving out of a jump
const SLIDE_BEATS = 1;
const STAND_H = 1.75;
const SLIDE_H = 0.75;
const P_HALF_W = 0.32;
const P_HALF_D = 0.3;
const MAX_LIVES = 3;
const RUSH_K = 0.9; // rushers approach this much faster than the world
const POWER_BEATS = 16;
const COMBO_TIERS = [0, 10, 25, 45, 70, 100, 140, 190];
const PTS = { orb: 10, clear: 20, perfect: 50, good: 20 };

const JUMP_COLOR = 0xff3355;
const SLIDE_COLOR = 0xffd60a;
const RUSH_COLOR = 0xff8c1a;

// Collision boxes (half width, half depth, bottom, top). Slightly forgiving.
const DIMS = {
    S: { hw: 0.85, hd: 0.3, y0: 0, y1: 0.7 },
    H: { hw: 0.85, hd: 0.8, y0: -5, y1: 0.06 },
    D: { hw: 0.9, hd: 0.15, y0: 1.0, y1: 30 },
    W: { hw: 0.88, hd: 0.4, y0: 0, y1: 30 },
    R: { hw: 0.88, hd: 2.7, y0: 0, y1: 30 },
};

const THEMES = [
    { sky: 0x06011a, horizon: 0xff2e88, fog: 0x1d0632, grid: 0x00e5c4, grid2: 0xff3df2, sunA: 0xffd319, sunB: 0xff2975, stripes: 1, ring: 0, tower: 0x00e5c4, orb: 0x3dfff0, stars: 0.35, mountains: 0xff3df2 },
    { sky: 0x010614, horizon: 0x2d6bff, fog: 0x07142f, grid: 0x7df9ff, grid2: 0xb388ff, sunA: 0xf2fbff, sunB: 0x8fdcff, stripes: 0, ring: 0, tower: 0x9bf6ff, orb: 0xe4ffff, stars: 0.8, mountains: 0x6f84ff },
    { sky: 0x1a0500, horizon: 0xff7a00, fog: 0x3a1200, grid: 0xffb300, grid2: 0xff4d00, sunA: 0xfff1a8, sunB: 0xff5e00, stripes: 0.55, ring: 0, tower: 0xffc233, orb: 0xfff07a, stars: 0.12, mountains: 0xff8a1f },
    { sky: 0x000000, horizon: 0x4b12c9, fog: 0x0d0026, grid: 0xb14bff, grid2: 0x4cc9f0, sunA: 0x6fe3ff, sunB: 0x7a12c4, stripes: 0, ring: 1, tower: 0xc77dff, orb: 0xff5fd7, stars: 1, mountains: 0x8a3cff },
].map((t) => {
    const o = {};
    for (const [k, v] of Object.entries(t)) o[k] = typeof v === 'number' && k !== 'stripes' && k !== 'ring' && k !== 'stars' ? new THREE.Color(v) : v;
    return o;
});
const COLOR_KEYS = ['sky', 'horizon', 'fog', 'grid', 'grid2', 'sunA', 'sunB', 'tower', 'orb', 'mountains'];

const POWERS = {
    shield: { color: 0x4cc9f0, label: 'SHIELD' },
    magnet: { color: 0xff4d6d, label: 'MAGNET' },
    double: { color: 0xffd60a, label: '2X SCORE' },
    heart: { color: 0xff5c8a, label: 'EXTRA LIFE' },
};

// ---------- Obstacle patterns ----------
// Rows: [beat offset, cells for left/centre/right lanes].
// '.' empty, S spikes (jump), H hole (jump), D laser (slide), W wall, R rusher (dodge).
function shuffled(rng, s) {
    const a = s.split('');
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a.join('');
}
const one = (rng, ch) => shuffled(rng, ch + '..');
function gapWalk(rng, count, fill) {
    const rows = [];
    let g = Math.floor(rng() * 3);
    for (let i = 0; i < count; i++) {
        const c = ['W', 'W', 'W'];
        c[g] = fill ? fill[Math.floor(rng() * fill.length)] : '.';
        rows.push([i, c.join('')]);
        g = g === 0 ? 1 : g === 2 ? 1 : (rng() < 0.5 ? 0 : 2);
    }
    return rows;
}

const PATTERNS = [
    { id: 'jump', min: 0, w: 4, make: () => [[0, 'SSS']] },
    { id: 'slide', min: 0, w: 4, make: () => [[0, 'DDD']] },
    { id: 'gap', min: 0, w: 5, make: (r) => [[0, shuffled(r, 'WW.')]] },
    { id: 'gapJump', min: 0, w: 3, make: (r) => [[0, shuffled(r, 'WWS')]] },
    { id: 'gapSlide', min: 0, w: 3, make: (r) => [[0, shuffled(r, 'WWD')]] },
    { id: 'choice', min: 0, w: 3, make: (r) => [[0, shuffled(r, 'SDW')]] },
    { id: 'pair', min: 0, w: 4, make: (r) => [[0, one(r, 'SDW'[Math.floor(r() * 3)])], [2, one(r, 'SDW'[Math.floor(r() * 3)])]] },
    { id: 'jumpSlide', min: 1, w: 3, make: () => [[0, 'SSS'], [1, 'DDD']] },
    { id: 'slideJump', min: 1, w: 3, make: () => [[0, 'DDD'], [1, 'SSS']] },
    { id: 'double', min: 1, w: 2, make: () => [[0, 'SSS'], [1, 'SSS']] },
    { id: 'holes', min: 1, w: 3, make: (r) => [[0, shuffled(r, 'HH.')], [2, shuffled(r, 'HH.')]] },
    { id: 'pit', min: 1, w: 2, make: (r) => [[0, 'HHH'], [2, shuffled(r, 'WW.')]] },
    { id: 'zigzag', min: 1, w: 3, make: (r) => gapWalk(r, 4) },
    { id: 'tunnel', min: 1, w: 2, make: (r) => [[0, 'W.W'], [1, r() < 0.5 ? 'WSW' : 'WDW'], [2, 'W.W'], [3, r() < 0.5 ? 'WSW' : 'WHW']] },
    { id: 'rush', min: 1, w: 3, make: (r) => [[0, one(r, 'R')]] },
    { id: 'rush2', min: 2, w: 3, make: (r) => [[0, shuffled(r, 'RR.')]] },
    { id: 'rushJump', min: 2, w: 2, make: (r) => [[0, shuffled(r, 'RS.')], [2, shuffled(r, 'RD.')]] },
    { id: 'gauntlet', min: 2, w: 3, make: (r) => [[0, shuffled(r, 'WSD')], [1, shuffled(r, 'WSD')], [2, shuffled(r, 'WSD')]] },
    { id: 'stairs', min: 2, w: 2, make: () => [[0, 'SSS'], [1, 'SSS'], [2, 'SSS'], [3, 'SSS']] },
    { id: 'laserJump', min: 2, w: 2, make: () => [[0, 'DDD'], [1, 'SSS'], [2, 'DDD'], [3, 'SSS']] },
    { id: 'zigzagAct', min: 3, w: 3, make: (r) => gapWalk(r, 5, 'SD.') },
];

const BUILDS = [
    { min: 0, max: 0, make: () => [[0, 'SSS'], [2, 'SSS'], [4, 'DDD'], [6, 'SSS']] },
    { min: 1, max: 99, make: () => [[0, 'SSS'], [1, 'SSS'], [2, 'SSS'], [3, 'SSS'], [5, 'DDD'], [6, 'DDD']] },
    { min: 1, max: 99, make: () => [[0, 'HHH'], [1, 'HHH'], [2, 'DDD'], [4, 'SSS'], [5, 'DDD'], [6, 'SSS']] },
    { min: 2, max: 99, make: () => [[0, 'SSS'], [1, 'DDD'], [2, 'SSS'], [3, 'DDD'], [4, 'SSS'], [5, 'SSS'], [6, 'DDD']] },
    { min: 2, max: 99, make: (r) => gapWalk(r, 7, 'SD') },
];

const isSafe = (c) => c !== 'W' && c !== 'R';
const smooth = (x) => x * x * (3 - 2 * x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const hash = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
};
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');

// ---------- Shaders ----------
const TRACK_VS = `
varying vec3 vPos;
varying float vDepth;
void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPos = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
}`;

const TRACK_FS = `
uniform float uDist, uPulse, uFogNear, uFogFar;
uniform vec3 uColor, uColor2, uFog, uBase;
varying vec3 vPos;
varying float vDepth;
float ln(float d, float w) {
    float fw = fwidth(d);
    return 1.0 - smoothstep(w, w + fw * 1.5, abs(d));
}
void main() {
    float x = vPos.x;
    float zb = (uDist - vPos.z) / ${U.toFixed(1)};
    float lanes = ln(abs(x) - 1.1, 0.025);
    float edge = ln(abs(x) - 3.4, 0.05);
    float beatD = (fract(zb + 0.5) - 0.5) * ${U.toFixed(1)};
    float barD = (fract(zb / 4.0 + 0.5) - 0.5) * ${(4 * U).toFixed(1)};
    float beatLine = ln(beatD, 0.04);
    float barLine = ln(barD, 0.12);
    float glowEdge = exp(-abs(abs(x) - 3.4) * 4.0) * 0.12;
    float p = 1.0 + uPulse * 0.9;
    vec3 col = uBase;
    col += uColor * (lanes * 0.36 + beatLine * 0.2 * p + glowEdge);
    col += uColor * edge * 1.15 * p;
    col += uColor2 * barLine * 0.9 * p;
    float shade = 0.85 + 0.15 * step(0.5, fract(zb * 0.5));
    col *= mix(1.0, shade, 0.5);
    float f = smoothstep(uFogNear, uFogFar, vDepth);
    gl_FragColor = vec4(mix(col, uFog, f), 1.0);
    #include <colorspace_fragment>
}`;

const TERRAIN_FS = `
uniform float uDist, uFogNear, uFogFar, uPulse;
uniform vec3 uColor, uFog, uBase;
varying vec3 vPos;
varying float vDepth;
float ln(float d, float w) {
    float fw = fwidth(d);
    return 1.0 - smoothstep(w, w + fw * 1.2, abs(d));
}
void main() {
    vec2 g = vec2(vPos.x / 5.0, (uDist - vPos.z) / 5.0);
    float l = max(ln(fract(g.x + 0.5) - 0.5, 0.012), ln(fract(g.y + 0.5) - 0.5, 0.012));
    float side = smoothstep(3.6, 9.0, abs(vPos.x));
    vec3 col = uBase + uColor * l * (0.32 + uPulse * 0.18) * side;
    float f = smoothstep(uFogNear * 0.6, uFogFar * 1.05, vDepth);
    gl_FragColor = vec4(mix(col, uFog, f), 1.0);
    #include <colorspace_fragment>
}`;

const SKY_VS = `
varying vec3 vDir;
void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FS = `
uniform vec3 uTop, uHorizon, uFog;
varying vec3 vDir;
void main() {
    float h = vDir.y;
    vec3 c = mix(uHorizon, uTop, smoothstep(0.0, 0.42, h));
    c = mix(uFog, c, smoothstep(-0.06, 0.03, h));
    c += uHorizon * 0.35 * exp(-abs(h) * 16.0);
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
}`;

const SUN_VS = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SUN_FS = `
uniform vec3 uA, uB;
uniform float uStripes, uRing, uTime, uPulse;
varying vec2 vUv;
void main() {
    vec2 p = (vUv - 0.5) * vec2(260.0, 170.0) / 52.0;
    float r = length(p);
    float disk = 1.0 - smoothstep(0.985, 1.0, r);
    vec3 col = mix(uB, uA, smoothstep(-0.9, 0.85, p.y));
    float stripes = 1.0;
    if (p.y < 0.2) {
        float k = 0.2 - p.y;
        float s = fract(p.y * 6.5 + uTime * 0.2);
        stripes = step(clamp(k * 0.75, 0.0, 0.9), s);
    }
    stripes = mix(1.0, stripes, uStripes);
    float a = disk * stripes;
    float glow = exp(-max(r - 1.0, 0.0) * 2.6) * (0.5 + uPulse * 0.15) * (1.0 - disk);
    float tilt = p.y + p.x * 0.16;
    float er = length(vec2(p.x, tilt / 0.26));
    float ring = smoothstep(1.45, 1.5, er) * (1.0 - smoothstep(2.0, 2.06, er));
    ring *= 0.55 + 0.45 * smoothstep(1.5, 2.0, er);
    ring *= 1.0 - step(0.0, tilt) * disk;
    ring *= uRing;
    vec3 outc = col * a + uB * glow + mix(uA, uB, 0.3) * ring;
    gl_FragColor = vec4(outc, clamp(a + glow + ring, 0.0, 1.0));
    #include <colorspace_fragment>
}`;

// ---------- Helpers for geometry ----------
function frameGeometry(w, h, d, t) {
    const parts = [];
    const add = (sx, sy, sz, x, y, z) => parts.push(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(t, h, t, sx * w / 2, h / 2, sz * d / 2);
    for (const y of [0, h]) {
        for (const sz of [-1, 1]) add(w + t, t, t, 0, y, sz * d / 2);
        for (const sx of [-1, 1]) add(t, t, d + t, sx * w / 2, y, 0);
    }
    return mergeGeometries(parts);
}

function glowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function iconTexture(kind) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const col = '#' + new THREE.Color(POWERS[kind].color).getHexString();
    g.fillStyle = 'rgba(8,10,20,0.85)';
    g.beginPath();
    g.arc(64, 64, 58, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = col;
    g.stroke();
    g.fillStyle = col;
    g.strokeStyle = col;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if (kind === 'shield') {
        g.beginPath();
        g.moveTo(64, 26); g.lineTo(96, 38); g.lineTo(92, 70);
        g.quadraticCurveTo(86, 92, 64, 104); g.quadraticCurveTo(42, 92, 36, 70);
        g.lineTo(32, 38); g.closePath(); g.fill();
    } else if (kind === 'magnet') {
        g.lineWidth = 16;
        g.beginPath();
        g.arc(64, 58, 24, Math.PI, 0, true);
        g.moveTo(40, 58); g.lineTo(40, 34);
        g.moveTo(88, 58); g.lineTo(88, 34);
        g.stroke();
        g.fillStyle = '#fff';
        g.fillRect(32, 26, 16, 12); g.fillRect(80, 26, 16, 12);
    } else if (kind === 'double') {
        g.font = 'bold 54px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('2X', 64, 68);
    } else {
        g.beginPath();
        g.moveTo(64, 98);
        g.bezierCurveTo(20, 70, 28, 30, 64, 46);
        g.bezierCurveTo(100, 30, 108, 70, 64, 98);
        g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

// ======================================================================
export class RhythmRunner {
    constructor() {
        this.root = $('rr-app');
        this.canvas = $('rr-canvas');
        this.music = new Music();
        this.state = 'menu';
        this.time = 0;
        this.beat = 0;
        this.zone = 0;
        this.lastFrame = performance.now();
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const coarse = window.matchMedia('(pointer: coarse)').matches;
        this.touchDevice = coarse;
        this.quality = localStorage.getItem('rr_quality') || (coarse ? 'low' : 'high');
        this.best = parseInt(localStorage.getItem('rr_best_pro'), 10) || 0;
        const vol = parseFloat(localStorage.getItem('rr_volume'));
        this.music.setVolume(Number.isFinite(vol) ? vol : 0.8);
        this.frameTimes = [];
        this.autoLowered = false;
        this.px = this.prevX = this.py = 0;
        this.lane = 1;
        this.air = null;
        this.isSliding = false;
        this.slideUntil = -1;
        this.invulnUntil = -99;
        this.magnetUntil = this.doubleUntil = -1;
        this.shield = false;
        this.gold = new THREE.Color(0xffd60a);

        this.initRenderer();
        this.initScene();
        this.initPlayer();
        this.initObjects();
        this.initUI();
        this.initInput();
        this.resetRun();
        this.onResize();
        if (window.ResizeObserver) new ResizeObserver(() => this.onResize()).observe(this.root);
        window.addEventListener('resize', () => this.onResize());
        this.loop = this.loop.bind(this);
        requestAnimationFrame(this.loop);

        // Browsers only start audio from a user gesture: set it up on the first one.
        const unlock = () => {
            this.music.ensure();
            window.removeEventListener('pointerdown', unlock, true);
            window.removeEventListener('keydown', unlock, true);
        };
        window.addEventListener('pointerdown', unlock, true);
        window.addEventListener('keydown', unlock, true);
    }

    // ------------------------------------------------------------------
    // Rendering setup
    // ------------------------------------------------------------------
    initRenderer() {
        const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
        renderer.setClearColor(0x05010d, 1);
        this.renderer = renderer;
        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.Fog(0x1d0632, 28, 165);
        this.camera = new THREE.PerspectiveCamera(66, 1, 0.1, 1200);
        this.camera.position.set(0, 3.3, 6.2);

        this.composer = new EffectComposer(renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.32, 0.62);
        this.composer.addPass(this.bloom);
        this.composer.addPass(new OutputPass());
    }

    setQuality(q) {
        this.quality = q;
        localStorage.setItem('rr_quality', q);
        document.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('is-on', b.dataset.quality === q));
        this.onResize();
    }

    onResize() {
        const w = Math.max(1, this.root.clientWidth);
        const h = Math.max(1, this.root.clientHeight);
        const pr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1);
        this.renderer.setPixelRatio(pr);
        this.renderer.setSize(w, h, false);
        this.composer.setPixelRatio(Math.min(pr, 1.5));
        this.composer.setSize(w, h);
        this.aspect = w / h;
        this.camera.aspect = this.aspect;
        // Keep all three lanes in view on tall screens.
        const hHalf = 30 * Math.PI / 180;
        const needed = 2 * Math.atan(Math.tan(hHalf) / this.aspect) * 180 / Math.PI;
        this.baseFov = clamp(Math.max(64, needed), 64, 92);
        this.camera.fov = this.baseFov;
        this.camera.updateProjectionMatrix();
        this.viewW = w;
        this.viewH = h;
    }

    initScene() {
        const scene = this.scene;
        this.cur = {};
        for (const k of COLOR_KEYS) this.cur[k] = THEMES[0][k].clone();
        this.cur.stripes = 1;
        this.cur.ring = 0;
        this.cur.stars = 0.35;

        // Sky dome
        this.skyMat = new THREE.ShaderMaterial({
            uniforms: { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uFog: { value: new THREE.Color() } },
            vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false,
        });
        this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), this.skyMat);
        this.sky.renderOrder = -10;
        scene.add(this.sky);

        // Stars
        const starGeo = new THREE.BufferGeometry();
        const sp = new Float32Array(1400 * 3);
        const rnd = mulberry32(7);
        for (let i = 0; i < 1400; i++) {
            const th = rnd() * Math.PI * 2;
            const ph = Math.acos(rnd() * 0.95);
            sp[i * 3] = Math.sin(ph) * Math.cos(th) * 450;
            sp[i * 3 + 1] = Math.cos(ph) * 450 + 10;
            sp[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 450;
        }
        starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
        this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.4, depthWrite: false, fog: false });
        this.stars = new THREE.Points(starGeo, this.starMat);
        this.stars.renderOrder = -9;
        scene.add(this.stars);

        // Sun / moon / planet
        this.sunMat = new THREE.ShaderMaterial({
            uniforms: {
                uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() },
                uStripes: { value: 1 }, uRing: { value: 0 }, uTime: { value: 0 }, uPulse: { value: 0 },
            },
            vertexShader: SUN_VS, fragmentShader: SUN_FS, transparent: true, depthWrite: false, fog: false,
        });
        this.sun = new THREE.Mesh(new THREE.PlaneGeometry(260, 170), this.sunMat);
        this.sun.position.set(0, 34, -420);
        this.sun.renderOrder = -8;
        scene.add(this.sun);

        // Mountains: a wireframe height field on both sides of the horizon
        const mg = new THREE.PlaneGeometry(640, 150, 96, 22);
        mg.rotateX(-Math.PI / 2);
        const mp = mg.attributes.position;
        const mr = mulberry32(42);
        for (let i = 0; i < mp.count; i++) {
            const x = mp.getX(i);
            const z = mp.getZ(i);
            const side = smooth(clamp((Math.abs(x) - 22) / 70, 0, 1));
            const back = smooth(clamp((75 - z) / 150, 0, 1));
            const n = Math.sin(x * 0.045) * 0.5 + Math.sin(x * 0.11 + z * 0.07) * 0.35 + Math.sin(z * 0.09 - x * 0.025) * 0.35 + mr() * 0.25;
            mp.setY(i, Math.max(0, n + 0.55) * 34 * side * (0.35 + 0.65 * back));
        }
        mg.computeVertexNormals();
        this.mountainFill = new THREE.MeshBasicMaterial({ color: 0x0a0214, fog: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        this.mountainWire = new THREE.MeshBasicMaterial({ color: 0xff3df2, wireframe: true, fog: false, transparent: true, opacity: 0.55 });
        const mFill = new THREE.Mesh(mg, this.mountainFill);
        const mWire = new THREE.Mesh(mg, this.mountainWire);
        mFill.position.z = mWire.position.z = -300;
        mFill.position.y = mWire.position.y = -0.5;
        scene.add(mFill, mWire);

        // Terrain grid
        this.terrainMat = new THREE.ShaderMaterial({
            uniforms: {
                uDist: { value: 0 }, uPulse: { value: 0 }, uFogNear: { value: 28 }, uFogFar: { value: 165 },
                uColor: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uBase: { value: new THREE.Color(0x020106) },
            },
            vertexShader: TRACK_VS, fragmentShader: TERRAIN_FS,
        });
        const terrain = new THREE.Mesh(new THREE.PlaneGeometry(700, 260), this.terrainMat);
        terrain.rotation.x = -Math.PI / 2;
        terrain.position.set(0, -0.04, -110);
        scene.add(terrain);

        // Track
        this.trackMat = new THREE.ShaderMaterial({
            uniforms: {
                uDist: { value: 0 }, uPulse: { value: 0 }, uFogNear: { value: 28 }, uFogFar: { value: 165 },
                uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() },
                uFog: { value: new THREE.Color() }, uBase: { value: new THREE.Color(0x05050d) },
            },
            vertexShader: TRACK_VS, fragmentShader: TRACK_FS,
        });
        const track = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 230), this.trackMat);
        track.rotation.x = -Math.PI / 2;
        track.position.set(0, 0, -95);
        scene.add(track);

        // Lights
        this.hemi = new THREE.HemisphereLight(0xff2e88, 0x080810, 1.4);
        scene.add(this.hemi);
        const dir = new THREE.DirectionalLight(0xffffff, 1.8);
        dir.position.set(3, 9, 8);
        scene.add(dir);

        this.glowTex = glowTexture();
        this.initSideScenery();
        this.initParticles();
        this.initSpeedLines();
    }

    initSideScenery() {
        const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
        const frame = frameGeometry(1, 1, 1, 0.025);
        const octa = new THREE.OctahedronGeometry(1, 0).translate(0, 1, 0).scale(1, 0.5, 1);
        const cone = new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0);
        const defs = [
            { solid: box, glow: frame, wire: false, dark: 0x04060a },
            { solid: octa, glow: octa, wire: true, dark: 0x061226 },
            { solid: cone, glow: cone, wire: true, dark: 0x160700 },
            { solid: box, glow: frame, wire: false, dark: 0x07021a },
        ];
        this.SLOTS = 28;
        this.SLOT_D = 7;
        const count = this.SLOTS * 2;
        this.towers = defs.map((d, i) => {
            const solid = new THREE.InstancedMesh(d.solid, new THREE.MeshBasicMaterial({ color: d.dark }), count);
            const glowMat = new THREE.MeshBasicMaterial({ color: THEMES[i].tower.clone(), wireframe: d.wire });
            const glow = new THREE.InstancedMesh(d.glow, glowMat, count);
            solid.frustumCulled = glow.frustumCulled = false;
            solid.count = glow.count = 0;
            this.scene.add(solid, glow);
            return { solid, glow, glowMat, base: THEMES[i].tower.clone().multiplyScalar(0.85) };
        });

        // Bar gates: one shape per zone (square, hexagon, triangle, ring)
        const gateGeos = [
            new THREE.TorusGeometry(5.1, 0.09, 6, 4).rotateZ(Math.PI / 4).translate(0, 3.6, 0),
            new THREE.TorusGeometry(4.3, 0.09, 6, 6).translate(0, 3.72, 0),
            new THREE.TorusGeometry(6.2, 0.1, 6, 3).rotateZ(Math.PI / 2).translate(0, 3.1, 0),
            new THREE.TorusGeometry(4.6, 0.08, 8, 48).translate(0, 2.4, 0),
        ];
        this.gates = gateGeos.map((g, i) => {
            const mat = new THREE.MeshBasicMaterial({ color: THEMES[i].grid2.clone() });
            const m = new THREE.InstancedMesh(g, mat, 10);
            m.frustumCulled = false;
            m.count = 0;
            this.scene.add(m);
            return { mesh: m, mat, base: THEMES[i].grid2.clone() };
        });
        this.tmpM = new THREE.Matrix4();
        this.tmpQ = new THREE.Quaternion();
        this.tmpE = new THREE.Euler();
        this.tmpV = new THREE.Vector3();
        this.tmpS = new THREE.Vector3();
    }

    initParticles() {
        const N = 700;
        this.pN = N;
        this.pPos = new Float32Array(N * 3);
        this.pCol = new Float32Array(N * 3);
        this.pVel = new Float32Array(N * 3);
        this.pLife = new Float32Array(N);
        this.pMax = new Float32Array(N);
        this.pBase = new Float32Array(N * 3);
        this.pWorld = new Uint8Array(N);
        this.pNext = 0;
        for (let i = 0; i < N; i++) this.pPos[i * 3 + 1] = -999;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
        const mat = new THREE.PointsMaterial({
            size: 0.32, map: this.glowTex, vertexColors: true, transparent: true,
            blending: THREE.AdditiveBlending, depthWrite: false,
        });
        this.particles = new THREE.Points(geo, mat);
        this.particles.frustumCulled = false;
        this.scene.add(this.particles);
    }

    burst(x, y, z, color, n, speed = 5, life = 0.7, world = true) {
        const c = new THREE.Color(color);
        for (let k = 0; k < n; k++) {
            const i = this.pNext;
            this.pNext = (this.pNext + 1) % this.pN;
            const th = Math.random() * Math.PI * 2;
            const ph = Math.random() * Math.PI;
            const s = speed * (0.4 + Math.random() * 0.8);
            this.pPos[i * 3] = x;
            this.pPos[i * 3 + 1] = y;
            this.pPos[i * 3 + 2] = z;
            this.pVel[i * 3] = Math.sin(ph) * Math.cos(th) * s;
            this.pVel[i * 3 + 1] = Math.cos(ph) * s + speed * 0.3;
            this.pVel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * s;
            this.pLife[i] = this.pMax[i] = life * (0.6 + Math.random() * 0.6);
            this.pBase[i * 3] = c.r;
            this.pBase[i * 3 + 1] = c.g;
            this.pBase[i * 3 + 2] = c.b;
            this.pWorld[i] = world ? 1 : 0;
        }
    }

    updateParticles(dt, worldSpeed) {
        const P = this.pPos, V = this.pVel, C = this.pCol, B = this.pBase;
        for (let i = 0; i < this.pN; i++) {
            if (this.pLife[i] <= 0) continue;
            this.pLife[i] -= dt;
            const j = i * 3;
            if (this.pLife[i] <= 0) {
                P[j + 1] = -999;
                C[j] = C[j + 1] = C[j + 2] = 0;
                continue;
            }
            V[j + 1] -= 7 * dt;
            P[j] += V[j] * dt;
            P[j + 1] = Math.max(0.05, P[j + 1] + V[j + 1] * dt);
            P[j + 2] += (V[j + 2] + (this.pWorld[i] ? worldSpeed : 0)) * dt;
            const a = this.pLife[i] / this.pMax[i];
            C[j] = B[j] * a;
            C[j + 1] = B[j + 1] * a;
            C[j + 2] = B[j + 2] * a;
        }
        this.particles.geometry.attributes.position.needsUpdate = true;
        this.particles.geometry.attributes.color.needsUpdate = true;
    }

    initSpeedLines() {
        const N = 70;
        this.slN = N;
        this.slData = [];
        const pos = new Float32Array(N * 6);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        for (let i = 0; i < N; i++) this.slData.push(this.newSpeedLine(true));
        this.slMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
        this.speedLines = new THREE.LineSegments(geo, this.slMat);
        this.speedLines.frustumCulled = false;
        this.scene.add(this.speedLines);
    }

    newSpeedLine(anywhere) {
        let x = (Math.random() * 2 - 1) * 16;
        let y = Math.random() * 9;
        if (Math.abs(x) < 4.5 && y < 4.5) y += 4.5;
        return { x, y, z: anywhere ? -Math.random() * 140 : -120 - Math.random() * 30 };
    }

    updateSpeedLines(dt, speed) {
        const pos = this.speedLines.geometry.attributes.position.array;
        const len = speed * 0.12;
        for (let i = 0; i < this.slN; i++) {
            const s = this.slData[i];
            s.z += speed * 1.6 * dt;
            if (s.z > 10) this.slData[i] = this.newSpeedLine(false);
            const d = this.slData[i];
            pos.set([d.x, d.y, d.z, d.x, d.y, d.z - len], i * 6);
        }
        this.speedLines.geometry.attributes.position.needsUpdate = true;
    }

    // ------------------------------------------------------------------
    // Player
    // ------------------------------------------------------------------
    initPlayer() {
        const dark = new THREE.MeshStandardMaterial({ color: 0x1d2230, metalness: 0.55, roughness: 0.32, emissive: 0x000000 });
        const light = new THREE.MeshStandardMaterial({ color: 0xaab6cf, metalness: 0.45, roughness: 0.35, emissive: 0x000000 });
        this.playerGlow = new THREE.MeshBasicMaterial({ color: 0x00e5c4 });
        this.playerMats = [dark, light];
        const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);

        const root = new THREE.Group();
        const body = new THREE.Group();
        body.position.y = 0.86;
        root.add(body);

        const torso = new THREE.Mesh(cap(0.2, 0.3), light);
        torso.position.y = 0.33;
        torso.scale.set(1.1, 1, 0.8);
        body.add(torso);
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.14), dark);
        pack.position.set(0, 0.38, 0.17);
        body.add(pack);
        const spine = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.3, 0.03), this.playerGlow);
        spine.position.set(0, 0.38, 0.25);
        body.add(spine);
        const belt = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 6, 20), this.playerGlow);
        belt.rotation.x = Math.PI / 2;
        belt.position.y = 0.12;
        belt.scale.set(1.08, 0.82, 1);
        body.add(belt);

        const head = new THREE.Group();
        head.position.y = 0.78;
        body.add(head);
        const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 14), dark);
        head.add(skull);
        const visor = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 24, Math.PI * 1.3), this.playerGlow);
        visor.rotation.set(Math.PI / 2, 0, Math.PI * 0.85 + Math.PI);
        visor.position.y = 0.02;
        head.add(visor);
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.26), this.playerGlow);
        fin.position.set(0, 0.18, 0.02);
        head.add(fin);

        const limb = (parent, x, y, upper, lower, r, mat, footed) => {
            const pivot = new THREE.Group();
            pivot.position.set(x, y, 0);
            parent.add(pivot);
            const a = new THREE.Mesh(cap(r, upper), mat);
            a.position.y = -upper / 2 - r * 0.5;
            pivot.add(a);
            const joint = new THREE.Group();
            joint.position.y = -upper - r;
            pivot.add(joint);
            const b = new THREE.Mesh(cap(r * 0.9, lower), mat === light ? dark : light);
            b.position.y = -lower / 2 - r * 0.4;
            joint.add(b);
            if (footed) {
                const foot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.28), dark);
                foot.position.set(0, -lower - r * 1.2, -0.05);
                joint.add(foot);
                const sole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.29), this.playerGlow);
                sole.position.set(0, -lower - r * 1.2 - 0.05, -0.05);
                joint.add(sole);
            } else {
                const hand = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 10, 8), dark);
                hand.position.y = -lower - r;
                joint.add(hand);
            }
            return { pivot, joint };
        };
        this.legL = limb(body, -0.12, 0.02, 0.34, 0.34, 0.085, dark, true);
        this.legR = limb(body, 0.12, 0.02, 0.34, 0.34, 0.085, dark, true);
        this.armL = limb(body, -0.3, 0.58, 0.24, 0.22, 0.065, light, false);
        this.armR = limb(body, 0.3, 0.58, 0.24, 0.22, 0.065, light, false);

        // Shield bubble, magnet ring and blob shadow
        this.shieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), new THREE.MeshBasicMaterial({
            color: 0x4cc9f0, wireframe: true, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        this.shieldMesh.position.y = 0.95;
        this.shieldMesh.visible = false;
        root.add(this.shieldMesh);
        this.magnetMesh = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.04, 6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4d6d).multiplyScalar(1.5) }));
        this.magnetMesh.rotation.x = Math.PI / 2;
        this.magnetMesh.position.y = 0.08;
        this.magnetMesh.visible = false;
        root.add(this.magnetMesh);

        this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
        this.shadow.rotation.x = -Math.PI / 2;
        this.shadow.position.y = 0.015;
        this.scene.add(this.shadow);

        this.player = root;
        this.pBody = body;
        this.pHead = head;
        this.scene.add(root);
        this.pose = { lean: 0, bodyY: 0.86, thighL: 0, thighR: 0, kneeL: 0, kneeR: 0, armL: 0, armR: 0, elbowL: 0, elbowR: 0, flip: 0 };
    }

    animatePlayer(dt, beat, running) {
        const P = this.pose;
        const phase = beat * Math.PI * 2;
        const s = Math.sin(phase);
        const t = {};
        const air = this.air;
        const sliding = this.isSliding;
        if (this.state === 'dying' || this.state === 'over') {
            Object.assign(t, { lean: -1.35, bodyY: 0.3, thighL: 0.4, thighR: -0.2, kneeL: -0.4, kneeR: -0.8, armL: 2.2, armR: 1.6, elbowL: 0.4, elbowR: 0.8 });
        } else if (sliding) {
            Object.assign(t, { lean: 1.2, bodyY: 0.34, thighL: -0.15, thighR: -0.3, kneeL: -0.2, kneeR: -0.5, armL: -0.9, armR: -0.7, elbowL: 0.6, elbowR: 0.4 });
        } else if (air) {
            Object.assign(t, { lean: -0.2, bodyY: 0.86, thighL: 1.25, thighR: 0.5, kneeL: -1.7, kneeR: -1.1, armL: 2.5, armR: 2.2, elbowL: 0.5, elbowR: 0.4 });
        } else if (running) {
            const kneeBase = -0.35;
            Object.assign(t, {
                lean: -0.18, bodyY: 0.86 + Math.abs(Math.cos(phase)) * 0.06,
                thighL: s * 0.95, thighR: -s * 0.95,
                kneeL: kneeBase - 1.15 * Math.max(0, -Math.cos(phase - 0.6)),
                kneeR: kneeBase - 1.15 * Math.max(0, Math.cos(phase - 0.6)),
                armL: -s * 0.85, armR: s * 0.85, elbowL: 1.35, elbowR: 1.35,
            });
        } else {
            const b = Math.sin(this.time * 2) * 0.02;
            Object.assign(t, { lean: 0, bodyY: 0.86 + b, thighL: 0.05, thighR: -0.05, kneeL: -0.08, kneeR: -0.08, armL: 0.1, armR: -0.1, elbowL: 0.3, elbowR: 0.3 });
        }
        const k = 1 - Math.exp(-dt * (air || sliding ? 22 : 16));
        for (const key of Object.keys(t)) P[key] += (t[key] - P[key]) * k;

        let flip = 0;
        if (air && air.mode === 'jump' && air.flip) {
            const p = clamp((beat - air.start) / JUMP_BEATS, 0, 1);
            flip = -Math.PI * 2 * smooth(p);
        }
        this.pBody.rotation.x = P.lean + flip;
        this.pBody.position.y = P.bodyY;
        this.legL.pivot.rotation.x = P.thighL;
        this.legR.pivot.rotation.x = P.thighR;
        this.legL.joint.rotation.x = P.kneeL;
        this.legR.joint.rotation.x = P.kneeR;
        this.armL.pivot.rotation.x = P.armL;
        this.armR.pivot.rotation.x = P.armR;
        this.armL.joint.rotation.x = P.elbowL;
        this.armR.joint.rotation.x = P.elbowR;
        this.armL.pivot.rotation.z = -0.12;
        this.armR.pivot.rotation.z = 0.12;
    }

    // ------------------------------------------------------------------
    // Obstacles, orbs and pickups
    // ------------------------------------------------------------------
    initObjects() {
        const glow = (hex, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });
        this.mat = {
            spike: new THREE.MeshStandardMaterial({ color: 0x40061a, emissive: JUMP_COLOR, emissiveIntensity: 0.7, metalness: 0.3, roughness: 0.35, flatShading: true }),
            jumpGlow: glow(JUMP_COLOR, 1.8),
            hole: new THREE.MeshBasicMaterial({ color: 0x000000 }),
            holeInner: new THREE.MeshBasicMaterial({ color: new THREE.Color(JUMP_COLOR).multiplyScalar(0.35), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
            metal: new THREE.MeshStandardMaterial({ color: 0x1c1f2b, metalness: 0.7, roughness: 0.3 }),
            laser: glow(SLIDE_COLOR, 1.5),
            field: new THREE.MeshBasicMaterial({ color: SLIDE_COLOR, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
            eye: glow(0xff2244, 2.5),
            wallBody: new THREE.MeshStandardMaterial({ color: 0x0a0d18, metalness: 0.4, roughness: 0.25, emissive: 0x00e5c4, emissiveIntensity: 0.1 }),
            wallFrame: glow(0x00e5c4, 1.7),
            rushBody: new THREE.MeshStandardMaterial({ color: 0x161924, metalness: 0.6, roughness: 0.3, emissive: RUSH_COLOR, emissiveIntensity: 0.06 }),
            rushGlow: glow(RUSH_COLOR, 2),
            rushLight: glow(0xfff2d0, 2.4),
            orb: glow(0x3dfff0, 1.5),
            ring: {},
        };
        this.haloMat = new THREE.SpriteMaterial({ map: this.glowTex, color: 0x3dfff0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
        for (const k of Object.keys(POWERS)) this.mat.ring[k] = glow(POWERS[k].color, 1.6);
        this.iconMats = {};
        for (const k of Object.keys(POWERS)) this.iconMats[k] = new THREE.SpriteMaterial({ map: iconTexture(k), transparent: true, depthWrite: false });

        const cone = (x) => new THREE.ConeGeometry(0.3, 0.95, 4, 1).rotateY(Math.PI / 4).translate(x, 0.535, 0);
        const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
        this.geo = {
            spikes: mergeGeometries([cone(-0.66), cone(0), cone(0.66), cone(-0.33).translate(0, 0, 0.32), cone(0.33).translate(0, 0, 0.32)]),
            spikeBase: mergeGeometries([box(2.0, 0.06, 0.06, 0, 0.04, -0.45), box(2.0, 0.06, 0.06, 0, 0.04, 0.75), box(0.06, 0.06, 1.2, -1.0, 0.04, 0.15), box(0.06, 0.06, 1.2, 1.0, 0.04, 0.15)]),
            holeFill: new THREE.PlaneGeometry(2.1, 2.2).rotateX(-Math.PI / 2).translate(0, 0.02, 0),
            holeInner: new THREE.PlaneGeometry(1.9, 2.0).rotateX(-Math.PI / 2).translate(0, 0.025, 0),
            holeRim: mergeGeometries([box(2.1, 0.06, 0.08, 0, 0.03, -1.1), box(2.1, 0.06, 0.08, 0, 0.03, 1.1), box(0.06, 0.06, 2.2, -1.05, 0.03, 0), box(0.06, 0.06, 2.2, 1.05, 0.03, 0)]),
            posts: mergeGeometries([box(0.12, 1.55, 0.12, -1.02, 0.775, 0), box(0.12, 1.55, 0.12, 1.02, 0.775, 0)]),
            beam: mergeGeometries([
                new THREE.CylinderGeometry(0.06, 0.06, 2.04, 8).rotateZ(Math.PI / 2).translate(0, 1.22, 0),
                new THREE.CylinderGeometry(0.03, 0.03, 2.04, 6).rotateZ(Math.PI / 2).translate(0, 1.5, 0),
                box(0.18, 0.08, 0.18, -1.02, 1.58, 0), box(0.18, 0.08, 0.18, 1.02, 1.58, 0),
            ]),
            field: new THREE.PlaneGeometry(2.04, 2.0).translate(0, 2.4, 0),
            droneBody: new THREE.SphereGeometry(0.45, 18, 10).scale(1, 0.38, 1),
            droneRing: new THREE.TorusGeometry(0.66, 0.035, 6, 28).rotateX(Math.PI / 2),
            droneEye: new THREE.SphereGeometry(0.11, 10, 8).translate(0, -0.05, 0.36),
            wall: box(2.0, 2.8, 0.9, 0, 1.4, 0),
            wallFrame: mergeGeometries([frameGeometry(2.0, 2.8, 0.9, 0.07), box(2.02, 0.08, 0.92, 0, 1.0, 0), box(2.02, 0.08, 0.92, 0, 1.9, 0)]),
            rushBody: mergeGeometries([box(1.9, 1.45, 5.6, 0, 1.05, 0), box(1.6, 0.6, 0.6, 0, 1.45, -2.4)]),
            rushGlow: mergeGeometries([box(0.04, 0.1, 5.4, -0.97, 0.62, 0), box(0.04, 0.1, 5.4, 0.97, 0.62, 0), box(1.7, 0.05, 5.0, 0, 0.3, 0)]),
            rushLight: mergeGeometries([box(1.55, 0.14, 0.06, 0, 1.45, 2.82), box(0.34, 0.22, 0.06, -0.6, 0.72, 2.82), box(0.34, 0.22, 0.06, 0.6, 0.72, 2.82)]),
            orb: new THREE.IcosahedronGeometry(0.27, 0),
            ring: new THREE.TorusGeometry(0.72, 0.05, 6, 32),
        };

        this.pools = { S: [], H: [], D: [], W: [], R: [], orb: [], shield: [], magnet: [], double: [], heart: [] };
    }

    buildMesh(type) {
        const g = new THREE.Group();
        const M = this.mat, G = this.geo;
        const add = (geo, mat) => {
            const m = new THREE.Mesh(geo, mat);
            g.add(m);
            return m;
        };
        if (type === 'S') {
            add(G.spikes, M.spike);
            add(G.spikeBase, M.jumpGlow);
        } else if (type === 'H') {
            add(G.holeFill, M.hole);
            add(G.holeInner, M.holeInner);
            add(G.holeRim, M.jumpGlow);
        } else if (type === 'D') {
            add(G.posts, M.metal);
            add(G.beam, M.laser);
            add(G.field, M.field);
            const drone = new THREE.Group();
            drone.position.y = 3.65;
            drone.add(new THREE.Mesh(G.droneBody, M.metal), new THREE.Mesh(G.droneRing, M.laser), new THREE.Mesh(G.droneEye, M.eye));
            g.add(drone);
            g.userData.drone = drone;
        } else if (type === 'W') {
            add(G.wall, M.wallBody);
            add(G.wallFrame, M.wallFrame);
        } else if (type === 'R') {
            add(G.rushBody, M.rushBody);
            add(G.rushGlow, M.rushGlow);
            add(G.rushLight, M.rushLight);
        } else if (type === 'orb') {
            add(G.orb, M.orb);
            const halo = new THREE.Sprite(this.haloMat);
            halo.scale.setScalar(1.3);
            g.add(halo);
        } else {
            const icon = new THREE.Sprite(this.iconMats[type]);
            icon.scale.setScalar(1.05);
            g.add(icon);
            const ring = add(G.ring, M.ring[type]);
            g.userData.ring = ring;
            const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: POWERS[type].color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
            halo.scale.setScalar(2.4);
            g.add(halo);
        }
        this.scene.add(g);
        return g;
    }

    acquire(type) {
        const pool = this.pools[type];
        const m = pool.length ? pool.pop() : this.buildMesh(type);
        m.visible = true;
        m.scale.setScalar(1);
        m.rotation.set(0, 0, 0);
        return m;
    }

    release(e) {
        if (!e.mesh) return;
        e.mesh.visible = false;
        this.pools[e.type].push(e.mesh);
        e.mesh = null;
    }

    // ------------------------------------------------------------------
    // Level generation
    // ------------------------------------------------------------------
    resetRun() {
        for (const list of [this.obstacles, this.orbs, this.pickups]) {
            if (list) for (const e of list) this.release(e);
        }
        this.rng = mulberry32((Math.random() * 1e9) >>> 0);
        this.obstacles = [];
        this.orbs = [];
        this.pickups = [];
        this.rows = [];
        this.rowAt = new Map();
        this.pickupAt = new Map();
        this.weave = [];
        this.cursor = 8;
        this.lastRowBeat = -99;
        this.reach = [true, true, true];
        this.lastPattern = '';
        this.orbBeat = 2;
        this.path = 1;
        this.orbStreak = 6;
        this.orbGap = 0;
        this.rowPtr = 0;
        this.passPtr = 0;
        this.nextRandomPickup = 24 + Math.floor(this.rng() * 24);
    }

    addRow(b, cellStr) {
        const cells = cellStr.split('');
        const gap = b - this.lastRowBeat;
        const move = gap >= 2 ? 2 : 1;
        const reachable = (y) => [0, 1, 2].some((x) => this.reach[x] && Math.abs(x - y) <= move);
        let next = [0, 1, 2].map((y) => isSafe(cells[y]) && reachable(y));
        if (!next.some(Boolean)) {
            const opts = [0, 1, 2].filter(reachable);
            const y = opts[Math.floor(this.rng() * opts.length)];
            cells[y] = this.rng() < 0.5 ? '.' : 'S';
            next = [0, 1, 2].map((yy) => isSafe(cells[yy]) && reachable(yy));
        }
        this.reach = next;
        this.lastRowBeat = b;
        const row = { b, cells, hit: false, judged: false, passed: false };
        this.rows.push(row);
        this.rowAt.set(b, row);
        for (let lane = 0; lane < 3; lane++) {
            const c = cells[lane];
            if (c !== '.') this.obstacles.push({ beat: b + 0.5, lane, type: c, row, mesh: null, hit: false });
        }
    }

    placeRows(start, rows) {
        for (const [o, cells] of rows) this.addRow(start + o, cells);
    }

    genChunk() {
        const c = this.cursor;
        const z = Math.floor(c / BEATS_PER_ZONE);
        const zs = z * BEATS_PER_ZONE;
        const local = c - zs;
        const d = z;
        const r = this.rng;

        if (local < 2) {
            this.cursor = zs + 2;
            return;
        }
        if (local >= 48 && local < 56) {
            // Breakdown: the drums drop out, orbs weave, a power-up appears.
            const bs = zs + 48;
            this.weave.push([bs, bs + 8]);
            this.pickupAt.set(bs + 2, this.randomPower());
            if (d >= 1 && r() < 0.6) this.addRow(Math.max(bs + 5, this.lastRowBeat + 2), shuffled(r, d >= 2 ? 'WW.' : 'W..'));
            this.cursor = bs + 8;
            return;
        }
        if (local >= 56) {
            // Build-up into the next zone: obstacles on every beat of the snare roll.
            const options = BUILDS.filter((b) => d >= b.min && d <= b.max);
            const pick = options[Math.floor(r() * options.length)];
            const start = Math.max(zs + 56, this.lastRowBeat + 2);
            this.placeRows(start, pick.make(r).filter(([o]) => start + o < zs + 63));
            this.cursor = zs + BEATS_PER_ZONE;
            return;
        }

        // Main section
        const limit = zs + 47;
        const pool = PATTERNS.filter((p) => p.min <= d && p.id !== this.lastPattern);
        let total = 0;
        const weights = pool.map((p) => {
            let w = p.w;
            if (p.min === 0 && d >= 2) w *= 0.5;
            if (p.min >= 2 && d >= 3) w *= 1.4;
            total += w;
            return w;
        });
        let roll = r() * total;
        let pat = pool[0];
        for (let i = 0; i < pool.length; i++) {
            roll -= weights[i];
            if (roll <= 0) { pat = pool[i]; break; }
        }
        let rows = pat.make(r);
        let start = Math.max(c, this.lastRowBeat + (d >= 2 ? 1 : 2));
        const span = rows[rows.length - 1][0];
        if (start + span > limit) {
            if (start + 0 <= limit) {
                rows = [[0, shuffled(r, 'WW.')]];
            } else {
                this.cursor = zs + 48;
                return;
            }
        }
        this.lastPattern = pat.id;
        this.placeRows(start, rows);
        const rest = d === 0 ? 2 + Math.floor(r() * 2) : d < 3 ? 1 + Math.floor(r() * 2) : 1;
        this.cursor = this.lastRowBeat + rest;
        if (this.cursor >= limit) this.cursor = zs + 48;

        if (this.lastRowBeat > this.nextRandomPickup) {
            this.pickupAt.set(this.cursor, this.randomPower());
            this.nextRandomPickup = this.lastRowBeat + 40 + Math.floor(r() * 30);
        }
    }

    randomPower() {
        const r = this.rng();
        if (r < 0.32) return 'shield';
        if (r < 0.62) return 'magnet';
        if (r < 0.9) return 'double';
        return 'heart';
    }

    inWeave(k) {
        return this.weave.some(([a, b]) => k >= a && k < b);
    }

    nextRowFrom(k) {
        while (this.rowPtr < this.rows.length && this.rows[this.rowPtr].b < k) this.rowPtr++;
        return this.rows[this.rowPtr] || null;
    }

    pathTarget(row) {
        const safe = [0, 1, 2].filter((y) => isSafe(row.cells[y]));
        if (!safe.length) return this.path;
        // Prefer lanes that keep the following row reachable.
        const idx = this.rows.indexOf(row);
        const after = this.rows[idx + 1];
        let opts = safe;
        if (after && after.b - row.b < 2) {
            const safe2 = [0, 1, 2].filter((y) => isSafe(after.cells[y]));
            const good = safe.filter((y) => safe2.some((z) => Math.abs(y - z) <= 1));
            if (good.length) opts = good;
        }
        let best = opts[0];
        for (const y of opts) if (Math.abs(y - this.path) < Math.abs(best - this.path)) best = y;
        return best;
    }

    rushNear(k, lane) {
        for (let i = Math.max(0, this.rowPtr - 2); i < this.rows.length; i++) {
            const row = this.rows[i];
            if (row.b > k + 2) break;
            if (Math.abs(row.b + 0.5 - k) < 1.6 && row.cells[lane] === 'R') return true;
        }
        return false;
    }

    addOrb(beat, lane, y) {
        this.orbs.push({ beat, lane, y, x: LANES[lane], y0: y, mesh: null, taken: false, type: 'orb' });
    }

    placeOrbs(limit) {
        while (this.orbBeat < limit) {
            const k = this.orbBeat;
            const row = this.rowAt.get(k);
            const next = this.nextRowFrom(k);
            const weave = this.inWeave(k);
            if (next && next.b - k <= 3) {
                const target = this.pathTarget(next);
                if (target !== this.path) this.path += target > this.path ? 1 : -1;
            } else if (weave && k % 2 === 0) {
                this.path = [0, 1, 2, 1][(k / 2) % 4];
            }
            const lane = this.path;
            if (row) {
                const c = row.cells[lane];
                if (c === 'S' || c === 'H') {
                    this.addOrb(k + 0.25, lane, 1.55);
                    this.addOrb(k + 0.5, lane, 2.25);
                    this.addOrb(k + 0.75, lane, 1.55);
                } else if (c === 'D') {
                    this.addOrb(k + 0.5, lane, 0.42);
                } else if (c === '.') {
                    this.addOrb(k + 0.5, lane, 0.65);
                }
            } else if (this.pickupAt.has(k)) {
                const type = this.pickupAt.get(k);
                if (!this.rushNear(k, lane)) this.pickups.push({ beat: k, lane, type, mesh: null, taken: false });
            } else if (!this.rushNear(k, lane)) {
                if (weave) {
                    this.addOrb(k, lane, 0.65);
                    if (!this.rowAt.has(k)) this.addOrb(k + 0.5, lane, 0.65);
                } else if (this.orbStreak > 0) {
                    this.addOrb(k, lane, 0.65);
                    this.orbStreak--;
                    if (this.orbStreak === 0) this.orbGap = 1 + Math.floor(this.rng() * 3);
                } else if (--this.orbGap <= 0) {
                    this.orbStreak = 4 + Math.floor(this.rng() * 6);
                }
            }
            this.orbBeat++;
        }
    }

    generate(until) {
        let guard = 0;
        while (this.cursor < until && guard++ < 50) this.genChunk();
        // Orbs need to know the next row, so only fill up to the last known one.
        this.placeOrbs(Math.min(this.cursor, this.lastRowBeat));
    }

    // ------------------------------------------------------------------
    // UI
    // ------------------------------------------------------------------
    initUI() {
        this.ui = {
            hud: $('rr-hud'), fx: $('rr-fx'), flash: $('hud-flash'),
            score: $('hud-score'), mult: $('hud-mult'), combo: $('hud-combo'), lives: $('hud-lives'),
            powers: $('hud-powers'), zoneName: $('hud-zone-name'), bpm: $('hud-bpm'), progress: $('hud-progress-fill'),
            banner: $('hud-banner'), beat: $('hud-beat'), warnings: $('hud-warnings'), hint: $('hud-hint'),
            menu: $('rr-menu'), pause: $('rr-pause'), over: $('rr-over'), best: $('best-score'),
        };
        this.ui.ticks = Array.from(this.ui.beat.querySelectorAll('.beat-tick'));
        this.ui.core = this.ui.beat.querySelector('.beat-core');
        this.ui.warn = [0, 1, 2].map(() => {
            const el = document.createElement('div');
            el.className = 'hud-warn';
            el.textContent = '!';
            this.ui.warnings.appendChild(el);
            return el;
        });
        this.ui.best.textContent = fmt(this.best);
        this.shown = {};

        $('startBtn').addEventListener('click', () => this.requestStart());
        $('againBtn').addEventListener('click', () => this.requestStart());
        $('menuBtn').addEventListener('click', () => this.toMenu());
        $('resumeBtn').addEventListener('click', () => this.resume());
        $('restartBtn').addEventListener('click', () => this.requestStart());
        $('quitBtn').addEventListener('click', () => this.toMenu());
        $('hud-pause').addEventListener('click', () => this.pause());
        document.querySelectorAll('[data-quality]').forEach((b) => {
            b.classList.toggle('is-on', b.dataset.quality === this.quality);
            b.addEventListener('click', () => this.setQuality(b.dataset.quality));
        });
        document.querySelectorAll('.rr-volume').forEach((input) => {
            input.value = Math.round(this.music.volume * 100);
            input.addEventListener('input', () => {
                const v = input.value / 100;
                this.music.setVolume(v);
                localStorage.setItem('rr_volume', String(v));
                document.querySelectorAll('.rr-volume').forEach((o) => { if (o !== input) o.value = input.value; });
            });
        });
        this.setScreen('menu');
    }

    setScreen(name) {
        this.ui.menu.hidden = name !== 'menu';
        this.ui.pause.hidden = name !== 'pause';
        this.ui.over.hidden = name !== 'over';
        const inRun = name === 'play' || name === 'pause';
        this.ui.hud.classList.toggle('is-hidden', !inRun);
        this.root.classList.toggle('is-playing', name === 'play');
        // Keep the site's feedback button and auto-opening form out of the way mid-run.
        document.body.classList.toggle('rr-in-run', inRun);
        this.root.toggleAttribute('data-cz-busy', inRun);
    }

    setText(key, el, value) {
        if (this.shown[key] === value) return;
        this.shown[key] = value;
        el.textContent = value;
    }

    banner(text, sub, cls = '') {
        const b = this.ui.banner;
        b.className = 'hud-banner';
        b.innerHTML = '';
        const t = document.createElement('div');
        t.className = 'hud-banner-title';
        t.textContent = text;
        b.appendChild(t);
        if (sub) {
            const s = document.createElement('div');
            s.className = 'hud-banner-sub';
            s.textContent = sub;
            b.appendChild(s);
        }
        void b.offsetWidth;
        b.className = 'hud-banner is-on ' + cls;
    }

    popup(text, cls) {
        const v = this.tmpV.set(this.player.position.x, this.player.position.y + 2.3, 0).project(this.camera);
        const el = document.createElement('div');
        el.className = 'fx-pop ' + cls;
        el.textContent = text;
        el.style.left = ((v.x + 1) / 2 * this.viewW) + 'px';
        el.style.top = ((1 - v.y) / 2 * this.viewH) + 'px';
        this.ui.fx.appendChild(el);
        el.addEventListener('animationend', () => el.remove());
        setTimeout(() => el.remove(), 1500);
    }

    flash(cls) {
        const f = this.ui.flash;
        f.className = '';
        void f.offsetWidth;
        f.className = cls;
    }

    renderLives() {
        const html = [];
        for (let i = 0; i < MAX_LIVES; i++) html.push(`<span class="heart${i < this.lives ? '' : ' is-lost'}"></span>`);
        this.ui.lives.innerHTML = html.join('');
    }

    renderPowers(beat) {
        const items = [];
        if (this.shield) items.push(['shield', 1]);
        if (this.magnetUntil > beat) items.push(['magnet', (this.magnetUntil - beat) / POWER_BEATS]);
        if (this.doubleUntil > beat) items.push(['double', (this.doubleUntil - beat) / POWER_BEATS]);
        const key = items.map((i) => i[0]).join(',');
        if (this.shown.powers !== key) {
            this.shown.powers = key;
            this.ui.powers.innerHTML = items.map(([k]) => `<div class="power power-${k}"><span>${POWERS[k].label}</span><i><b></b></i></div>`).join('');
        }
        const bars = this.ui.powers.querySelectorAll('b');
        items.forEach(([, f], i) => { if (bars[i]) bars[i].style.transform = `scaleX(${clamp(f, 0, 1)})`; });
    }

    // ------------------------------------------------------------------
    // Input
    // ------------------------------------------------------------------
    initInput() {
        const gameKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyS']);
        window.addEventListener('keydown', (e) => {
            const tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
            if (this.dialogOpen()) return;
            if (this.state === 'playing') {
                if (gameKeys.has(e.code)) e.preventDefault();
                if (e.repeat && e.code !== 'ArrowDown' && e.code !== 'KeyS') return;
                const ts = e.timeStamp;
                switch (e.code) {
                    case 'ArrowLeft': case 'KeyA': this.moveLane(-1, ts); break;
                    case 'ArrowRight': case 'KeyD': this.moveLane(1, ts); break;
                    case 'ArrowUp': case 'KeyW': case 'Space': this.jump(ts); break;
                    case 'ArrowDown': case 'KeyS': this.downHeld = true; if (!e.repeat) this.slide(ts); break;
                    case 'Escape': case 'KeyP': this.pause(); break;
                    case 'KeyM': this.toggleMute(); break;
                }
            } else if (this.state === 'paused') {
                if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); this.resume(); }
            } else if ((this.state === 'menu' || this.state === 'over') && (e.code === 'Enter' || e.code === 'Space')) {
                if (this.state === 'over' && performance.now() - this.overAt < 700) return;
                const active = document.activeElement;
                if (active && (active.tagName === 'BUTTON' || active.tagName === 'A')) return;
                e.preventDefault();
                this.requestStart();
            }
        });
        window.addEventListener('keyup', (e) => {
            if (e.code === 'ArrowDown' || e.code === 'KeyS') this.downHeld = false;
        });

        // Swipes (touch or mouse drag) and taps
        const stage = $('rr-stage');
        let sx = 0, sy = 0, st = 0, done = false, active = false, pid = null;
        stage.addEventListener('pointerdown', (e) => {
            if (this.state !== 'playing') return;
            active = true;
            done = false;
            pid = e.pointerId;
            sx = e.clientX;
            sy = e.clientY;
            st = e.timeStamp;
        });
        stage.addEventListener('pointermove', (e) => {
            if (!active || done || e.pointerId !== pid || this.state !== 'playing') return;
            const dx = e.clientX - sx;
            const dy = e.clientY - sy;
            const th = Math.max(24, Math.min(this.viewW, this.viewH) * 0.05);
            if (Math.abs(dx) < th && Math.abs(dy) < th) return;
            done = true;
            if (Math.abs(dx) > Math.abs(dy)) this.moveLane(dx > 0 ? 1 : -1, e.timeStamp);
            else if (dy < 0) this.jump(e.timeStamp);
            else this.slide(e.timeStamp);
        });
        const end = (e) => {
            if (!active || e.pointerId !== pid) return;
            active = false;
            if (!done && this.state === 'playing' && e.pointerType !== 'mouse' && e.timeStamp - st < 300) this.jump(st);
        };
        stage.addEventListener('pointerup', end);
        stage.addEventListener('pointercancel', () => { active = false; });

        document.addEventListener('visibilitychange', () => {
            if (document.hidden && this.state === 'playing') this.pause();
        });
        window.addEventListener('blur', () => {
            if (this.state === 'playing') this.pause();
        });
    }

    dialogOpen() {
        const p = $('usernamePrompt');
        if (p && p.style.display === 'block') return true;
        const uc = $('uc-overlay');
        return !!(uc && !uc.hidden);
    }

    toggleMute() {
        this.music.setMuted(!this.music.muted);
        this.banner(this.music.muted ? 'MUTED' : 'SOUND ON', 'Press M to toggle', 'is-small');
    }

    // Beat at the moment an input event happened.
    beatAtEvent(ts) {
        const dt = clamp(((ts || performance.now()) - this.clockPerf) / 1000, -0.2, 0.1);
        return this.music.beatAt(this.clock + dt);
    }

    findRow(b, lane, kinds) {
        for (let i = Math.max(0, this.passPtr - 1); i < this.rows.length; i++) {
            const row = this.rows[i];
            if (row.b > b + 0.5) break;
            if (row.judged || Math.abs(row.b - b) > 0.5) continue;
            if (kinds.includes(row.cells[lane])) return row;
        }
        return null;
    }

    judge(b, lane, kinds) {
        const row = this.findRow(b, lane, kinds);
        if (!row) return false;
        row.judged = true;
        const err = b - row.b;
        const secs = Math.abs(err) * 60 / this.music.bpmOf(this.zoneAt(row.b));
        const m = this.scoreMult();
        if (secs <= 0.075) {
            this.perfects++;
            this.addScore(PTS.perfect * m);
            this.addCombo(1);
            this.popup('PERFECT', 'is-perfect');
            this.music.perfect();
            return true;
        }
        if (secs <= 0.15) {
            this.goods++;
            this.addScore(PTS.good * m);
            this.popup('GOOD', 'is-good');
        } else {
            this.popup(err < 0 ? 'EARLY' : 'LATE', 'is-off');
        }
        return false;
    }

    jump(ts) {
        if (this.state !== 'playing' || this.beat < -0.5) return;
        const b = this.beatAtEvent(ts);
        if (this.air) {
            // Buffer a jump pressed just before landing.
            if (this.air.mode === 'jump' && this.air.start + JUMP_BEATS - b < 0.3) this.jumpQueued = b;
            return;
        }
        this.startJump(b, this.judge(b, this.lane, ['S', 'H']));
    }

    startJump(b, perfect) {
        this.air = { mode: 'jump', start: b, flip: perfect };
        this.slideUntil = -1;
        this.jumps++;
        this.music.jump();
    }

    slide(ts) {
        if (this.state !== 'playing' || this.beat < -0.5) return;
        const b = this.beatAtEvent(ts);
        this.judge(b, this.lane, ['D']);
        if (this.air) {
            this.air = { mode: 'fall', start: b, y0: this.py };
            this.slideQueued = true;
            return;
        }
        this.slideUntil = b + SLIDE_BEATS;
        this.music.slide();
    }

    moveLane(dir, ts) {
        if (this.state !== 'playing') return;
        const nl = clamp(this.lane + dir, 0, 2);
        if (nl === this.lane) return;
        if (this.beat >= -0.5) this.judge(this.beatAtEvent(ts), this.lane, ['W', 'R']);
        this.lane = nl;
        this.music.lane();
    }

    // ------------------------------------------------------------------
    // Game flow
    // ------------------------------------------------------------------
    requestStart() {
        const bridge = window.rrBridge || {};
        if (typeof bridge.beforeStart === 'function' && !bridge.beforeStart()) return;
        this.startRun();
    }

    startRun() {
        if (!this.music.start()) {
            this.banner('NO AUDIO', 'This browser cannot play Web Audio', 'is-small');
            return;
        }
        this.resetRun();
        this.state = 'playing';
        this.setScreen('play');
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.orbCount = 0;
        this.perfects = 0;
        this.goods = 0;
        this.jumps = 0;
        this.lives = MAX_LIVES;
        this.shield = false;
        this.magnetUntil = -1;
        this.doubleUntil = -1;
        this.invulnUntil = -99;
        this.lane = 1;
        this.px = 0;
        this.prevX = 0;
        this.py = 0;
        this.air = null;
        this.slideUntil = -1;
        this.downHeld = false;
        this.jumpQueued = null;
        this.slideQueued = false;
        this.zone = 0;
        this.lastCount = -99;
        this.shake = 0;
        this.hitTint = 0;
        this.clockInit = false;
        this.clock = this.music.now();
        this.clockPerf = performance.now();
        this.beat = this.music.beatAt(this.clock);
        this.multTier = 0;
        this.frameTimes = [];
        this.shown = {};
        this.renderLives();
        this.ui.hint.classList.add('is-on');
        this.player.visible = true;
        this.generate(VIEW_BEATS + 12);
    }

    pause() {
        if (this.state !== 'playing') return;
        this.state = 'paused';
        this.music.pause();
        this.setScreen('pause');
        clearTimeout(this.resumeTimer);
    }

    resume() {
        if (this.state !== 'paused') return;
        this.setScreen('play');
        this.state = 'resuming';
        let n = 3;
        const step = () => {
            if (this.state !== 'resuming') return;
            if (n > 0) {
                this.banner(String(n), null, 'is-count');
                n--;
                this.resumeTimer = setTimeout(step, 450);
            } else {
                this.music.resume().then(() => {
                    if (this.state !== 'resuming') return;
                    this.clockInit = false;
                    this.state = 'playing';
                    this.lastFrame = performance.now();
                });
            }
        };
        step();
    }

    toMenu() {
        clearTimeout(this.resumeTimer);
        if (this.state === 'paused' || this.state === 'resuming') {
            this.music.resume();
            this.music.stop(false);
        }
        this.state = 'menu';
        for (const list of [this.obstacles, this.orbs, this.pickups]) for (const e of list) this.release(e);
        this.obstacles = [];
        this.orbs = [];
        this.pickups = [];
        this.air = null;
        this.slideUntil = -1;
        this.player.visible = true;
        this.ui.best.textContent = fmt(this.best);
        this.setScreen('menu');
    }

    scoreMult() {
        return (this.multTier + 1) * (this.doubleUntil > this.beat ? 2 : 1);
    }

    addScore(n) {
        this.score += n;
    }

    addCombo(n) {
        this.combo += n;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        let tier = 0;
        for (let i = 0; i < COMBO_TIERS.length; i++) if (this.combo >= COMBO_TIERS[i]) tier = i;
        if (tier > this.multTier) {
            this.multTier = tier;
            this.ui.mult.classList.remove('is-bump');
            void this.ui.mult.offsetWidth;
            this.ui.mult.classList.add('is-bump');
        }
    }

    takeHit(o) {
        if (this.beat < this.invulnUntil) return;
        o.row.hit = true;
        if (o.mesh) {
            this.burst(o.mesh.position.x, 1, o.mesh.position.z, o.type === 'D' ? SLIDE_COLOR : o.type === 'R' ? RUSH_COLOR : o.type === 'W' ? this.cur.grid : JUMP_COLOR, 40, 7, 0.9);
            this.release(o);
        }
        o.hit = true;
        this.shake = 0.5;
        if (this.shield) {
            this.shield = false;
            this.invulnUntil = this.beat + 1;
            this.music.shieldBreak();
            this.burst(this.px, 1, 0, 0x4cc9f0, 50, 6, 0.8);
            this.popup('SHIELD SAVED YOU', 'is-power');
            return;
        }
        this.lives--;
        this.combo = 0;
        this.multTier = 0;
        this.invulnUntil = this.beat + 2.5;
        this.music.hit();
        this.flash('is-hit');
        this.renderLives();
        if (this.lives <= 0) this.die();
    }

    die() {
        this.state = 'dying';
        this.deathAt = performance.now();
        this.music.stop(true);
        this.air = null;
        this.slideUntil = -1;
        this.burst(this.px, 1, 0, this.cur.grid, 80, 8, 1.2);
        this.ui.hud.classList.add('is-hidden');
    }

    gameOver() {
        this.state = 'over';
        this.overAt = performance.now();
        const score = Math.floor(this.score);
        const newBest = score > this.best;
        if (newBest) {
            this.best = score;
            localStorage.setItem('rr_best_pro', String(score));
        }
        this.ui.best.textContent = fmt(this.best);
        const z = Math.max(0, Math.floor(Math.max(0, this.beat) / BEATS_PER_ZONE));
        $('over-score').textContent = fmt(score);
        $('over-best').hidden = !newBest;
        $('over-best-val').textContent = fmt(this.best);
        $('over-zone').textContent = `${z + 1} · ${ZONES[z % ZONES.length].name}`;
        $('over-combo').textContent = fmt(this.maxCombo);
        $('over-orbs').textContent = fmt(this.orbCount);
        $('over-perfect').textContent = fmt(this.perfects);
        const secs = Math.max(0, this.music.timeAtBeat(Math.max(0, this.beat)) - this.music.t0);
        $('over-time').textContent = `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
        const save = $('over-save');
        save.textContent = '';
        save.className = 'rr-save';
        this.setScreen('over');
        const bridge = window.rrBridge || {};
        if (typeof bridge.saveScore === 'function' && score > 0) {
            save.textContent = 'Saving score…';
            Promise.resolve(bridge.saveScore(score)).then((status) => {
                if (status === 'saved') {
                    save.textContent = 'Score saved to the leaderboard.';
                    save.classList.add('is-ok');
                } else if (status === 'signed-out') {
                    save.textContent = 'Sign in to save your scores to the leaderboard.';
                } else {
                    save.textContent = 'Your score could not be saved. Check your connection and try again.';
                    save.classList.add('is-err');
                }
            });
        }
    }

    // ------------------------------------------------------------------
    // Main loop
    // ------------------------------------------------------------------
    loop(now) {
        requestAnimationFrame(this.loop);
        const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
        this.lastFrame = now;
        this.time += dt;
        if (this.state === 'playing') this.updatePlaying(now, dt);
        else if (this.state === 'dying') this.updateDying(now, dt);
        else if (this.state === 'menu' || this.state === 'over') this.updateAttract(dt);
        this.render(dt);
    }

    zoneAt(beat) {
        return Math.max(0, Math.floor(beat / BEATS_PER_ZONE));
    }

    updatePlaying(now, dt) {
        const target = this.music.now();
        if (!this.clockInit || Math.abs(target - this.clock) > 0.06) {
            this.clock = target;
            this.clockInit = true;
        } else {
            this.clock += dt;
            this.clock += (target - this.clock) * 0.08;
        }
        this.clockPerf = now;
        const prevBeat = this.beat;
        this.beat = Math.max(prevBeat, this.music.beatAt(this.clock));
        const beat = this.beat;

        // Count-in and zone banners
        const whole = Math.floor(beat);
        if (whole !== this.lastCount && whole >= -4 && whole <= 0) {
            this.lastCount = whole;
            if (whole < 0) this.banner(whole === -4 ? 'READY' : String(-whole), null, 'is-count');
            else {
                this.banner('GO!', ZONES[0].name, 'is-count');
                setTimeout(() => this.ui.hint.classList.remove('is-on'), 2500);
            }
        }
        const z = this.zoneAt(beat);
        if (beat >= 0 && z > this.zone) {
            this.zone = z;
            const bonus = 500 * z;
            this.addScore(bonus);
            const loop = Math.floor(z / ZONES.length);
            this.banner(ZONES[z % ZONES.length].name, `ZONE ${z + 1}${loop ? ' · LOOP ' + (loop + 1) : ''} · ${this.music.bpmOf(z)} BPM · +${fmt(bonus)}`, 'is-zone');
        }

        this.generate(beat + VIEW_BEATS + 10);
        this.updatePlayerState(beat, dt);
        this.checkCollisions(prevBeat, beat);
        this.collect(prevBeat, beat, dt);
        this.passRows(beat);
        this.updateHud(beat);
        this.trackFps(dt);
    }

    updatePlayerState(beat, dt) {
        this.prevX = this.px;
        this.px += (LANES[this.lane] - this.px) * (1 - Math.exp(-dt * 20));
        if (this.air) {
            if (this.air.mode === 'jump') {
                const p = (beat - this.air.start) / JUMP_BEATS;
                if (p >= 1) this.land(this.air.start + JUMP_BEATS);
                else this.py = 4 * JUMP_H * p * (1 - p);
            } else {
                const y = this.air.y0 - (beat - this.air.start) * FALL_SPEED;
                if (y <= 0) this.land(beat);
                else this.py = y;
            }
        }
        if (this.downHeld && this.isSliding && !this.air) this.slideUntil = Math.max(this.slideUntil, beat + 0.15);
        this.isSliding = !this.air && beat < this.slideUntil;
    }

    land(b) {
        this.air = null;
        this.py = 0;
        if (this.slideQueued) {
            this.slideQueued = false;
            this.slideUntil = b + SLIDE_BEATS;
            this.music.slide();
        }
        if (this.jumpQueued !== null) {
            const q = this.jumpQueued;
            this.jumpQueued = null;
            this.startJump(b, this.judge(q, this.lane, ['S', 'H']));
        }
    }

    playerYAt(b) {
        const a = this.air;
        if (!a) return 0;
        if (a.mode === 'jump') {
            const p = (b - a.start) / JUMP_BEATS;
            return p <= 0 || p >= 1 ? 0 : 4 * JUMP_H * p * (1 - p);
        }
        return Math.max(0, a.y0 - (b - a.start) * FALL_SPEED);
    }

    checkCollisions(prevBeat, beat) {
        if (beat < this.invulnUntil) return;
        const span = Math.max(0, beat - prevBeat);
        // A long stall (e.g. the browser froze) shouldn't count as running into everything.
        if (span > 1.5) return;
        const n = clamp(Math.ceil(span * U / 0.3), 1, 14);
        const h = this.isSliding ? SLIDE_H : STAND_H;
        for (const o of this.obstacles) {
            if (o.beat > beat + 1) break;
            if (o.hit || o.beat < prevBeat - 1) continue;
            const D = DIMS[o.type];
            const k = o.type === 'R' ? 1 + RUSH_K : 1;
            const lx = LANES[o.lane];
            for (let i = 1; i <= n; i++) {
                const f = i / n;
                const b = prevBeat + span * f;
                const dz = (o.beat - b) * U * k;
                if (Math.abs(dz) > D.hd + P_HALF_D) continue;
                const x = this.prevX + (this.px - this.prevX) * f;
                if (Math.abs(x - lx) > D.hw + P_HALF_W) continue;
                const y0 = this.playerYAt(b);
                if (y0 + h <= D.y0 || y0 >= D.y1) continue;
                this.takeHit(o);
                if (this.state !== 'playing') return;
                return;
            }
        }
    }

    collect(prevBeat, beat, dt) {
        const magnet = this.magnetUntil > beat;
        const h = this.isSliding ? SLIDE_H : STAND_H;
        for (const o of this.orbs) {
            if (o.beat > beat + 3) break;
            if (o.taken) continue;
            if (magnet && o.beat < beat + 2.2 && o.beat > beat - 0.2) {
                const kk = 1 - Math.exp(-dt * 14);
                o.x += (this.px - o.x) * kk;
                o.y += (this.py + 0.9 - o.y) * kk;
            }
            const dzNow = (o.beat - beat) * U;
            const dzPrev = (o.beat - prevBeat) * U;
            if (dzNow > 0.6 || dzPrev < -0.6) continue;
            if (Math.abs(o.x - this.px) > (magnet ? 1.2 : 0.75)) continue;
            if (o.y < this.py - 0.4 || o.y > this.py + h + 0.4) continue;
            o.taken = true;
            this.orbCount++;
            this.addScore(PTS.orb * this.scoreMult());
            this.addCombo(1);
            this.music.orb(beat, this.combo);
            if (o.mesh) this.burst(o.mesh.position.x, o.mesh.position.y, o.mesh.position.z, this.cur.orb, 8, 3, 0.45);
            this.release(o);
        }
        for (const p of this.pickups) {
            if (p.beat > beat + 2) break;
            if (p.taken) continue;
            const dzNow = (p.beat - beat) * U;
            const dzPrev = (p.beat - prevBeat) * U;
            if (!(dzPrev >= -0.8 && dzNow <= 0.8)) continue;
            if (Math.abs(LANES[p.lane] - this.px) > 0.95) continue;
            p.taken = true;
            this.applyPower(p.type, beat);
            if (p.mesh) this.burst(p.mesh.position.x, 1.2, p.mesh.position.z, POWERS[p.type].color, 30, 5, 0.8);
            this.release(p);
        }
    }

    applyPower(type, beat) {
        this.music.powerup();
        if (type === 'shield') this.shield = true;
        if (type === 'magnet') this.magnetUntil = beat + POWER_BEATS;
        if (type === 'double') this.doubleUntil = beat + POWER_BEATS;
        if (type === 'heart') {
            if (this.lives < MAX_LIVES) {
                this.lives++;
                this.renderLives();
            } else {
                this.addScore(250 * this.scoreMult());
            }
        }
        this.popup(POWERS[type].label, 'is-power');
        this.flash('is-power');
    }

    passRows(beat) {
        while (this.passPtr < this.rows.length && this.rows[this.passPtr].b + 0.5 < beat - 0.45) {
            const row = this.rows[this.passPtr++];
            if (row.hit) continue;
            row.passed = true;
            this.addScore(PTS.clear * this.scoreMult());
            this.addCombo(1);
        }
        // Drop old entities
        for (const list of [this.obstacles, this.orbs, this.pickups]) {
            let n = 0;
            while (n < list.length && list[n].beat < beat - 3) {
                this.release(list[n]);
                n++;
            }
            if (n) list.splice(0, n);
        }
        if (this.rows.length > 400) {
            const cut = Math.min(this.passPtr, this.rowPtr, 200);
            if (cut > 0) {
                for (const row of this.rows.slice(0, cut)) this.rowAt.delete(row.b);
                this.rows.splice(0, cut);
                this.passPtr -= cut;
                this.rowPtr -= cut;
            }
        }
    }

    updateHud(beat) {
        const ui = this.ui;
        this.setText('score', ui.score, fmt(this.score));
        this.setText('mult', ui.mult, 'x' + this.scoreMult());
        ui.mult.classList.toggle('is-double', this.doubleUntil > beat);
        this.setText('combo', ui.combo, String(this.combo));
        const z = this.zoneAt(beat);
        this.setText('zone', ui.zoneName, ZONES[z % ZONES.length].name);
        this.setText('bpm', ui.bpm, this.music.bpmOf(z) + ' BPM');
        const prog = beat < 0 ? 0 : (beat - z * BEATS_PER_ZONE) / BEATS_PER_ZONE;
        ui.progress.style.transform = `scaleX(${clamp(prog, 0, 1)})`;
        this.renderPowers(beat);

        // Beat ticks slide into the centre on every beat.
        const fr = beat - Math.floor(beat);
        for (let i = 0; i < 3; i++) {
            const d = (i + 1 - fr);
            const x = d * 34;
            const op = clamp(1 - d / 3, 0, 1);
            ui.ticks[i].style.transform = `translateX(${-x}px)`;
            ui.ticks[i].style.opacity = op;
            ui.ticks[i + 3].style.transform = `translateX(${x}px)`;
            ui.ticks[i + 3].style.opacity = op;
        }
        const pulse = beat >= -4 ? Math.exp(-fr * 6) : 0;
        ui.core.style.transform = `rotate(45deg) scale(${1 + pulse * 0.45})`;

        // Rusher warnings
        const warn = [false, false, false];
        for (const o of this.obstacles) {
            if (o.beat > beat + 7) break;
            if (o.type === 'R' && o.beat - beat > 0.4) warn[o.lane] = true;
        }
        for (let i = 0; i < 3; i++) {
            const el = ui.warn[i];
            el.classList.toggle('is-on', warn[i]);
            if (warn[i]) {
                const v = this.tmpV.set(LANES[i], 0, -26).project(this.camera);
                el.style.left = ((v.x + 1) / 2 * this.viewW) + 'px';
            }
        }
    }

    trackFps(dt) {
        if (this.quality !== 'high' || this.autoLowered) return;
        this.frameTimes.push(dt);
        if (this.frameTimes.length < 150) return;
        const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
        this.frameTimes = [];
        if (avg > 1 / 38) {
            this.autoLowered = true;
            this.setQuality('low');
            this.banner('GRAPHICS: LOW', 'Switched for smoother play', 'is-small');
        }
    }

    updateDying(now, dt) {
        const t = (now - this.deathAt) / 1000;
        this.py = Math.max(0, this.py - dt * 4);
        this.player.rotation.z += dt * 2 * Math.max(0, 1 - t);
        if (t > 1.5) this.gameOver();
    }

    updateAttract(dt) {
        if (this.state === 'menu') {
            this.beat += dt * 100 / 60;
            this.px += (0 - this.px) * (1 - Math.exp(-dt * 4));
            this.py = 0;
            this.player.rotation.z = 0;
        }
    }

    // ------------------------------------------------------------------
    // Drawing
    // ------------------------------------------------------------------
    applyTheme(beat) {
        const z = this.zoneAt(beat);
        const local = beat - z * BEATS_PER_ZONE;
        const to = THEMES[z % THEMES.length];
        const from = z > 0 ? THEMES[(z - 1) % THEMES.length] : to;
        const t = smooth(clamp(local / 3, 0, 1));
        const c = this.cur;
        for (const k of COLOR_KEYS) c[k].copy(from[k]).lerp(to[k], t);
        c.stripes = from.stripes + (to.stripes - from.stripes) * t;
        c.ring = from.ring + (to.ring - from.ring) * t;
        c.stars = from.stars + (to.stars - from.stars) * t;

        this.skyMat.uniforms.uTop.value.copy(c.sky);
        this.skyMat.uniforms.uHorizon.value.copy(c.horizon);
        this.skyMat.uniforms.uFog.value.copy(c.fog);
        this.scene.fog.color.copy(c.fog);
        this.trackMat.uniforms.uColor.value.copy(c.grid);
        this.trackMat.uniforms.uColor2.value.copy(c.grid2);
        this.trackMat.uniforms.uFog.value.copy(c.fog);
        this.terrainMat.uniforms.uColor.value.copy(c.grid2);
        this.terrainMat.uniforms.uFog.value.copy(c.fog);
        this.sunMat.uniforms.uA.value.copy(c.sunA);
        this.sunMat.uniforms.uB.value.copy(c.sunB);
        this.sunMat.uniforms.uStripes.value = c.stripes;
        this.sunMat.uniforms.uRing.value = c.ring;
        this.starMat.opacity = c.stars;
        this.mountainWire.color.copy(c.mountains);
        this.mountainFill.color.copy(c.fog).multiplyScalar(0.55);
        this.hemi.color.copy(c.horizon);
        this.mat.orb.color.copy(c.orb).multiplyScalar(1.5);
        this.haloMat.color.copy(c.orb);
        this.mat.wallFrame.color.copy(c.grid).multiplyScalar(1.7);
        this.mat.wallBody.emissive.copy(c.grid);
        const doubled = this.state === 'playing' && this.doubleUntil > beat;
        this.playerGlow.color.copy(doubled ? this.gold : c.grid).multiplyScalar(1.6);
    }

    render(dt) {
        const beat = this.beat;
        const playing = this.state === 'playing' || this.state === 'paused' || this.state === 'resuming';
        const frozen = this.state === 'paused' || this.state === 'resuming';
        const z = this.zoneAt(beat);
        const bpm = this.state === 'menu' ? 100 : this.music.bpmOf(z);
        const speed = this.state === 'dying' || this.state === 'over' || frozen ? 0 : U * bpm / 60;
        const fr = beat - Math.floor(beat);
        const pulse = beat >= -4 ? Math.exp(-fr * 5) : 0;
        const dist = beat * U;

        this.applyTheme(beat);
        this.trackMat.uniforms.uDist.value = dist;
        this.trackMat.uniforms.uPulse.value = pulse;
        this.terrainMat.uniforms.uDist.value = dist;
        this.terrainMat.uniforms.uPulse.value = pulse;
        this.sunMat.uniforms.uTime.value = this.time;
        this.sunMat.uniforms.uPulse.value = pulse;

        const spec = this.state === 'playing' ? this.music.spectrum() : null;
        this.updateScenery(beat, spec, pulse);

        if (playing || this.state === 'dying' || this.state === 'over') this.placeEntities(beat);
        if (!frozen) {
            this.updateParticles(dt, speed);
            this.updateSpeedLines(dt, speed);
        }
        this.slMat.opacity = clamp((bpm - 100) / 120, 0.08, 0.4) * (speed > 0 ? 1 : 0);

        // Player
        const running = this.state === 'playing' || this.state === 'menu' || frozen;
        if (!frozen) this.animatePlayer(dt, beat, running && beat >= -4 || this.state === 'menu');
        this.player.position.set(this.px, this.py, 0);
        if (this.state !== 'dying' && this.state !== 'over') this.player.rotation.z = clamp((this.prevX - this.px) * 2.2, -0.35, 0.35);
        const blink = this.state === 'playing' && beat < this.invulnUntil;
        this.player.visible = !(blink && Math.floor(this.time * 14) % 2 === 0);
        this.shieldMesh.visible = this.state === 'playing' && !!this.shield;
        this.shieldMesh.rotation.y += dt * 1.5;
        this.shieldMesh.scale.setScalar(1 + pulse * 0.06);
        this.magnetMesh.visible = this.state === 'playing' && this.magnetUntil > beat;
        this.magnetMesh.rotation.z += dt * 4;
        this.shadow.position.x = this.px;
        const sh = 1 - clamp(this.py / 3.5, 0, 0.7);
        this.shadow.scale.set(sh, sh * (this.isSliding ? 1.6 : 1), 1);
        if (this.state === 'playing' && !this.air && Math.random() < 0.5) {
            this.burst(this.px + (Math.random() - 0.5) * 0.3, 0.1, 0.35, this.cur.grid, 1, 0.6, 0.35);
        }

        this.updateCamera(dt, pulse, bpm);
        if (this.quality === 'high') this.composer.render(dt);
        else this.renderer.render(this.scene, this.camera);
    }

    updateCamera(dt, pulse, bpm) {
        const cam = this.camera;
        if (this.state === 'menu') {
            const t = this.time * 0.25;
            cam.position.set(Math.sin(t) * 4.2, 1.9 + Math.sin(t * 0.7) * 0.35, 4.6 + Math.cos(t) * 0.8);
            cam.lookAt(0, 1.25, -2.5);
            cam.fov = this.baseFov;
        } else if (this.state === 'dying' || this.state === 'over') {
            const t = this.state === 'over' ? (performance.now() - this.overAt) / 1000 + 1.5 : (performance.now() - this.deathAt) / 1000;
            const a = t * 0.22;
            cam.position.set(this.px + Math.sin(a) * 5, 2.4 + Math.min(t, 2) * 0.4, Math.cos(a) * 5.5);
            cam.lookAt(this.px, 0.8, 0);
        } else {
            const tx = this.px * 0.6;
            const ty = 2.75 + this.py * 0.3 + pulse * 0.04;
            const tz = 5.4 + (this.aspect < 0.8 ? 1.2 : 0);
            const k = 1 - Math.exp(-dt * 10);
            cam.position.x += (tx - cam.position.x) * k;
            cam.position.y += (ty + (this.aspect < 0.8 ? 0.7 : 0) - cam.position.y) * k;
            cam.position.z += (tz - cam.position.z) * k;
            if (this.shake > 0 && !this.reducedMotion) {
                cam.position.x += (Math.random() - 0.5) * this.shake;
                cam.position.y += (Math.random() - 0.5) * this.shake;
            }
            this.shake = Math.max(0, (this.shake || 0) - dt * 1.4);
            cam.lookAt(this.px * 0.4, 1.15 + this.py * 0.2, -9);
            cam.fov = this.baseFov + clamp((bpm - 116) * 0.12, 0, 8) + pulse * 0.6;
        }
        cam.updateProjectionMatrix();
        this.sky.position.copy(cam.position);
        this.stars.position.copy(cam.position);
    }

    updateScenery(beat, spec, pulse) {
        const dist = beat * U;
        const D = this.SLOT_D;
        const k0 = Math.floor((dist - 16) / D);
        const counts = [0, 0, 0, 0];
        const M = this.tmpM, Q = this.tmpQ, E = this.tmpE, V = this.tmpV, S = this.tmpS;
        for (let k = k0; k < k0 + this.SLOTS; k++) {
            const slotBeat = k * D / U;
            const type = this.zoneAt(slotBeat) % 4;
            const zPos = -(k * D - dist);
            for (const side of [-1, 1]) {
                const n = k * 2 + (side > 0 ? 1 : 0);
                const h1 = hash(n);
                const h2 = hash(n + 91.7);
                let amp;
                if (spec) {
                    const bin = 2 + ((k * 7 + (side > 0 ? 23 : 0)) % 60 + 60) % 60;
                    amp = spec[bin] / 255;
                } else {
                    amp = 0.35 + 0.3 * Math.sin(this.time * 2.4 + k * 0.9 + side);
                }
                let sx, sy, sz, y = 0, rx = 0, ry = 0, rz = 0;
                if (type === 0) {
                    sx = 2 + h2 * 1.6; sz = 2 + h1 * 1.4; sy = 2.5 + h2 * 7 + amp * 7;
                } else if (type === 1) {
                    sx = sz = 0.7 + h2 * 0.8; sy = 3 + h1 * 6 + amp * 6; rz = (h2 - 0.5) * 0.5; ry = h1 * 3;
                } else if (type === 2) {
                    sx = sz = 2.4 + h2 * 2.2; sy = 2.5 + h1 * 5 + amp * 5;
                } else {
                    sx = sy = sz = 0.9 + h2 * 1.3 + amp * 0.8;
                    y = 1.5 + h1 * 6 + amp * 1.5;
                    rx = this.time * (0.4 + h1) + k;
                    ry = this.time * (0.3 + h2);
                }
                const x = side * (8.5 + h1 * 6 + Math.max(sx, sz) * 0.6);
                V.set(x, y, zPos);
                Q.setFromEuler(E.set(rx, ry, rz));
                S.set(sx, sy, sz);
                M.compose(V, Q, S);
                const t = this.towers[type];
                const i = counts[type]++;
                t.solid.setMatrixAt(i, M);
                t.glow.setMatrixAt(i, M);
            }
        }
        this.towers.forEach((t, i) => {
            t.solid.count = t.glow.count = counts[i];
            t.solid.instanceMatrix.needsUpdate = true;
            t.glow.instanceMatrix.needsUpdate = true;
            t.glowMat.color.copy(t.base).multiplyScalar(1 + pulse * 0.6);
        });

        // Bar gates
        const gc = [0, 0, 0, 0];
        const m0 = Math.floor(beat / 4) - 1;
        for (let m = m0; m < m0 + 7; m++) {
            const gb = m * 4;
            const zPos = -(gb - beat) * U;
            if (zPos > 12 || zPos < -175) continue;
            const type = this.zoneAt(gb) % 4;
            V.set(0, 0, zPos);
            Q.identity();
            S.set(1, 1, 1);
            M.compose(V, Q, S);
            this.gates[type].mesh.setMatrixAt(gc[type]++, M);
        }
        const barPulse = Math.exp(-(beat / 4 - Math.floor(beat / 4)) * 4 * 3);
        this.gates.forEach((g, i) => {
            g.mesh.count = gc[i];
            g.mesh.instanceMatrix.needsUpdate = true;
            g.mat.color.copy(g.base).multiplyScalar(1.1 + barPulse * 1.2);
        });
    }

    placeEntities(beat) {
        const t = this.time;
        const pulse = Math.exp(-(beat - Math.floor(beat)) * 5);
        for (const o of this.obstacles) {
            if (o.beat > beat + VIEW_BEATS) break;
            if (o.hit) continue;
            if (!o.mesh) o.mesh = this.acquire(o.type);
            const k = o.type === 'R' ? 1 + RUSH_K : 1;
            o.mesh.position.set(LANES[o.lane], 0, -(o.beat - beat) * U * k);
            if (o.type === 'D' && o.mesh.userData.drone) {
                o.mesh.userData.drone.position.y = 3.65 + Math.sin(t * 3 + o.beat) * 0.1;
                o.mesh.userData.drone.rotation.y = t * 2;
            }
        }
        for (const o of this.orbs) {
            if (o.beat > beat + VIEW_BEATS) break;
            if (o.taken) continue;
            if (!o.mesh) o.mesh = this.acquire('orb');
            o.mesh.position.set(o.x, o.y + Math.sin(t * 4 + o.beat * 2) * 0.06, -(o.beat - beat) * U);
            o.mesh.rotation.set(t * 1.3, t * 2 + o.beat, 0);
            o.mesh.scale.setScalar(1 + pulse * 0.3);
        }
        for (const p of this.pickups) {
            if (p.beat > beat + VIEW_BEATS) break;
            if (p.taken) continue;
            if (!p.mesh) p.mesh = this.acquire(p.type);
            p.mesh.position.set(LANES[p.lane], 1.2 + Math.sin(t * 3) * 0.12, -(p.beat - beat) * U);
            if (p.mesh.userData.ring) p.mesh.userData.ring.rotation.set(Math.PI / 2 + Math.sin(t) * 0.3, t * 2, 0);
            p.mesh.scale.setScalar(1 + pulse * 0.15);
        }
    }
}
