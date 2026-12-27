// Rhythm Runner: ride a pulse of light through an eight-sided tunnel and play
// the soundtrack as you go. The soundtrack is generated live by music.js.
//
// - Turn left / right to move around the tunnel wall (the tunnel rolls so you
//   stay at the bottom).
// - Shift between two colors: a gate of your color lets you through and
//   plays a chord; a gate of the other color, a block or a hole costs a life.
// - Gold notes are the song's lead melody. Each one you collect is played as
//   you hit it; miss it and that note stays silent. The notes trace the
//   melody's shape around the tunnel: up the scale is one face to the right.
// - Collecting and passing on the beat fills the GROOVE meter. Each level adds
//   an instrument to the track and raises the score multiplier.
//
// Positions are measured in beats: the player is at z = 0 and everything ahead
// sits at z = -(itsBeat - currentBeat) * U, so the world moves with the music.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Music, ZONES, BEATS_PER_ZONE, mulberry32 } from './music.js?v=5';

// ---------- Tuning ----------
const U = 8; // world units per beat
const SIDES = 8;
const STEP = Math.PI * 2 / SIDES;
const R = 4.6; // tunnel radius, axis to the middle of a face
const RIDE = R - 0.95; // the player's distance from the axis
const VIEW_BEATS = 20;
const MAX_LIVES = 3;
const MAX_LEVEL = 4;
const LEVEL_PTS = 20; // groove points per level
const PRISM_S = 8; // seconds a prism lasts
const SECTION = 16; // beats between changes of the track (bend, walls and scenery)
const GRACE_S = 0.1; // seconds after a gate in which a late move or shift still counts
const LOOK_S = 0.07; // seconds before a note or gate at which its sound is scheduled
const SWIPE_PX = 24; // how far a finger moves before it counts as a swipe
const TAP_MS = 350; // a touch longer than this isn't a tap
const HOLD_DELAY_MS = 200; // how long an arrow is held before it starts repeating
const SWIPE_HOLD_DELAY_MS = 260; // the same after a swipe, so a slow swipe is still one turn
const HOLD_REPEAT_MS = 85; // time between turns while holding
const PTS = { note: 25, gate: 30, clear: 10, perfect: 100, good: 40 };

const LAYER_NAMES = ['DRUMS', 'BASS', 'CHORDS', 'CHIMES', 'OVERDRIVE'];
const PHASE_HEX = [0x19e6ff, 0xff2bd6];
// Blue gives off over twice as much light as pink, and the glow made it blinding
// when you were on it. Turned down so both colors glow about the same.
const PHASE_LIGHT = [0.55, 1];
const PHASES = PHASE_HEX.map((c, i) => new THREE.Color(c).multiplyScalar(PHASE_LIGHT[i]));
const BLOCK_HEX = 0xff4a1c;
const NOTE_HEX = 0xffe58a;
const PICKUPS = {
    prism: { color: 0xffffff, glow: 0x9fd8ff, label: 'INVINCIBLE' },
    life: { color: 0xff5c8a, glow: 0xff3d78, label: 'EXTRA LIFE' },
};
// Beats from one pickup to the next, picked at random: one per zone on average.
const PICKUP_GAP = [32, 96];
const FULL_LIVES_PTS = 250; // for a heart when no life is missing

const THEMES = [
    { sky: 0x06011a, horizon: 0xff2e88, fog: 0x14052a, line: 0x7b61ff, line2: 0xff3df2, sunA: 0xffd319, sunB: 0xff2975, stripes: 1, ring: 0, bars: 0x7b61ff, stars: 0.35 },
    { sky: 0x010614, horizon: 0x2d6bff, fog: 0x061430, line: 0xa8e8ff, line2: 0x6f84ff, sunA: 0xf2fbff, sunB: 0x8fdcff, stripes: 0, ring: 0, bars: 0x9bf6ff, stars: 0.8 },
    { sky: 0x1a0500, horizon: 0xff7a00, fog: 0x2e0e00, line: 0xd98a14, line2: 0xff5e00, sunA: 0xfff1a8, sunB: 0xff5e00, stripes: 0.55, ring: 0, bars: 0xffc233, stars: 0.12 },
    { sky: 0x000000, horizon: 0x0c7a48, fog: 0x00140c, line: 0x2fc873, line2: 0x2a9fd0, sunA: 0x6fe3ff, sunB: 0x12a35f, stripes: 0, ring: 1, bars: 0x5cff9d, stars: 1 },
].map((t) => {
    const o = {};
    for (const [k, v] of Object.entries(t)) o[k] = typeof v === 'number' && k !== 'stripes' && k !== 'ring' && k !== 'stars' ? new THREE.Color(v) : v;
    return o;
});
const COLOR_KEYS = ['sky', 'horizon', 'fog', 'line', 'line2', 'sunA', 'sunB', 'bars'];

// ---------- Patterns ----------
// A row is eight cells, one per tunnel face (index 0 = the face you start on,
// counting to the right): '.' empty, 'a' cyan gate, 'b' pink gate, 'X' block,
// 'H' hole. make(rng, g, gAt) gets the face the safe route is on at the row
// (g) and at a later offset (gAt(o)), and returns rows: { o: beat offset,
// cells, kind, spin }. kind 'rotor' rows spin into place; 'pulse' rows swap
// colors every beat until the last one.
const AB = (r) => (r() < 0.5 ? 'a' : 'b');
const other = (c) => (c === 'a' ? 'b' : 'a');
const mod8 = (n) => ((n % SIDES) + SIDES) % SIDES;
function rotStr(s, k) {
    k = mod8(k);
    return s.slice(SIDES - k) + s.slice(0, SIDES - k);
}
function scatter(r, g, ch, n) {
    const cells = '........'.split('');
    const faces = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => f !== g);
    for (let i = 0; i < n && faces.length; i++) {
        const k = Math.floor(r() * faces.length);
        cells[faces.splice(k, 1)[0]] = ch;
    }
    return cells.join('');
}
function keyhole(r, g, fill, width = 2) {
    const cells = 'XXXXXXXX'.split('');
    const start = width === 3 ? g - 1 : (r() < 0.5 ? g : g - 1);
    for (let i = 0; i < width; i++) cells[mod8(start + i)] = fill[i % fill.length];
    return cells.join('');
}
function mixRow(r, g) {
    const cells = scatter(r, g, 'X', 3).split('');
    for (let i = 0; i < SIDES; i++) if (cells[i] === '.') cells[i] = AB(r);
    return cells.join('');
}
const ring = (c) => c.repeat(SIDES);
const spinOf = (r) => (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.6);

const PATTERNS = [
    { id: 'ring', min: 0, w: 5, make: (r) => [{ o: 0, cells: ring(AB(r)) }] },
    { id: 'half', min: 0, w: 4, make: (r) => [{ o: 0, cells: rotStr('aaaabbbb', Math.floor(r() * 8)) }] },
    { id: 'blocks', min: 0, w: 4, make: (r, g) => [{ o: 0, cells: scatter(r, g, 'X', 3 + Math.floor(r() * 2)) }] },
    { id: 'keyhole', min: 0, w: 3, make: (r, g) => [{ o: 0, cells: keyhole(r, g, '..') }] },
    { id: 'ringPair', min: 1, w: 4, make: (r) => { const c = AB(r); return [{ o: 0, cells: ring(c) }, { o: 1, cells: ring(other(c)) }]; } },
    { id: 'checker', min: 1, w: 3, make: (r) => [{ o: 0, cells: r() < 0.5 ? 'abababab' : 'babababa' }] },
    { id: 'gateKey', min: 1, w: 3, make: (r, g) => [{ o: 0, cells: keyhole(r, g, AB(r) + AB(r)) }] },
    { id: 'corridor', min: 1, w: 3, make: (r, g, gAt) => [0, 1, 2, 3].map((o) => ({ o, cells: keyhole(r, gAt(o), '...', 3) })) },
    { id: 'triple', min: 2, w: 3, make: (r) => { const c = AB(r); return [0, 1, 2].map((o) => ({ o, cells: ring(o % 2 ? other(c) : c) })); } },
    { id: 'mixed', min: 2, w: 3, make: (r, g) => [{ o: 0, cells: mixRow(r, g) }] },
    { id: 'offbeat', min: 3, w: 2, make: (r) => { const c = AB(r); return [{ o: 0, cells: ring(c) }, { o: 0.5, cells: ring(other(c)) }, { o: 1, cells: ring(c) }]; } },
    // Crystal Caverns: spinning blocks
    { id: 'rotor', zone: 1, min: 0, w: 4, make: (r, g) => [{ o: 0, cells: scatter(r, g, 'X', 4), kind: 'rotor', spin: spinOf(r) }] },
    { id: 'rotorGates', zone: 1, min: 1, w: 3, make: (r, g) => [{ o: 0, cells: mixRow(r, g), kind: 'rotor', spin: spinOf(r) }] },
    // Solar Dunes: gates that swap color on every beat
    { id: 'pulse', zone: 2, min: 0, w: 4, make: (r) => [{ o: 0, cells: ring(AB(r)), kind: 'pulse' }] },
    { id: 'pulseHalf', zone: 2, min: 1, w: 3, make: (r) => [{ o: 0, cells: rotStr('aaaabbbb', Math.floor(r() * 8)), kind: 'pulse' }] },
    // Hyperspace: holes in the tunnel wall
    { id: 'holes', zone: 3, min: 0, w: 4, make: (r, g) => [{ o: 0, cells: scatter(r, g, 'H', 4) }] },
    { id: 'holeRun', zone: 3, min: 1, w: 3, make: (r, g, gAt) => [0, 1, 2].map((o) => ({ o, cells: scatter(r, gAt(o), 'H', 5) })) },
];

// ---------- Track sections ----------
// Every SECTION beats the track changes: which way it bends, how its walls look
// and what's outside. The order is shuffled for every run. A bend only moves
// what's drawn (see bendable), never the faces or the timing.
// bend(p) returns [sideways, up] for p from 0 to 1 through the section.
const BENDS = {
    straight: () => [0, 0],
    left: () => [-1, 0],
    right: () => [1, 0],
    climb: () => [0, 0.9],
    dive: () => [0, -0.6],
    snake: (p) => [Math.sin(p * Math.PI * 4), 0],
    hills: (p) => [0, Math.sin(p * Math.PI * 4) * 0.65],
    corkscrew: (p) => [Math.sin(p * Math.PI * 2), 0.15 + 0.6 * Math.cos(p * Math.PI * 2)],
};
const BEND_NAMES = Object.keys(BENDS).filter((n) => n !== 'straight');
const BEND_SIZE = 0.0045;
const BEND_GLSL = 'mvPosition.xy += uBend * pow(max(0.0, -mvPosition.z - 8.0), 2.0);';
const bendUniform = { value: new THREE.Vector2() };
// Makes a built-in material follow the bend of the track.
function bendable(mat) {
    if (mat.isShaderMaterial || mat.userData.bends) return;
    mat.userData.bends = true;
    mat.onBeforeCompile = (sh) => {
        sh.uniforms.uBend = bendUniform;
        const project = 'gl_Position = projectionMatrix * mvPosition;';
        const vs = sh.vertexShader;
        // sprites work out their position themselves; everything else uses the chunk
        sh.vertexShader = 'uniform vec2 uBend;\n' + (vs.includes('#include <project_vertex>')
            ? vs.replace('#include <project_vertex>', `#include <project_vertex>\n${BEND_GLSL}\n${project}`)
            : vs.replace(project, `${BEND_GLSL}\n${project}`));
    };
}
const bendAll = (root) => root.traverse((o) => { if (o.material) bendable(o.material); });

// Turns a color's hue without making it look brighter (green and cyan look much
// brighter than purple, and would wash the screen out through the glow).
const luma = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
function shiftHue(c, by) {
    if (!by) return c;
    const before = luma(c);
    c.offsetHSL(by, 0, 0);
    const after = luma(c);
    return after > before ? c.multiplyScalar(Math.max(0.45, before / after)) : c;
}

const smooth = (x) => x * x * (3 - 2 * x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const hash = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
};
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const faceAngle = (f) => f * STEP - Math.PI / 2;

// ---------- Shaders ----------
const TUNNEL_VS = `
attribute float face;
uniform vec2 uBend;
varying float vU, vZ, vFace, vDepth;
void main() {
    vU = uv.x;
    vZ = position.z;
    vFace = face;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    ${BEND_GLSL}
    vDepth = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
}`;

const TUNNEL_FS = `
uniform float uDist, uPulse, uFogNear, uFogFar, uFace, uOpacity, uBar, uSection;
uniform vec3 uWalls;
uniform vec3 uColor, uColor2, uFog, uBase, uPhase;
varying float vU, vZ, vFace, vDepth;
float ln(float d, float w) {
    float fw = fwidth(d);
    return 1.0 - smoothstep(w, w + fw * 1.5, abs(d));
}
void main() {
    float zb = (uDist - vZ) / ${U.toFixed(1)};
    float edge = ln(min(vU, 1.0 - vU), 0.01);
    float beatD = (fract(zb + 0.5) - 0.5) * ${U.toFixed(1)};
    float barD = (fract(zb / 4.0 + 0.5) - 0.5) * ${(4 * U).toFixed(1)};
    float beatLine = ln(beatD, 0.05);
    float barLine = ln(barD, 0.13);
    float mine = 1.0 - step(0.5, abs(vFace - uFace));
    float center = exp(-pow((vU - 0.5) * 4.0, 2.0));
    float p = 1.0 + uPulse;
    vec3 col = uBase;
    col += uColor * (edge * 1.1 * p + beatLine * 0.2 * p);
    col += uColor2 * barLine * (0.7 + uBar) * p;
    col += uPhase * mine * (0.05 + center * 0.05 + beatLine * 0.35 + edge * 0.3);
    // The walls' look in this section and the next two.
    float sec = floor(zb / ${SECTION.toFixed(1)}) - uSection;
    float wall = sec < 0.5 ? uWalls.x : sec < 1.5 ? uWalls.y : uWalls.z;
    float opacity = uOpacity;
    if (wall > 2.5) { // arrows pointing ahead
        float d = abs(fract(zb * 0.5 + abs(vU - 0.5) * 0.8) - 0.5) * 2.0;
        col += uColor2 * smoothstep(0.62, 0.7, d) * 0.13 * p;
    } else if (wall > 1.5) { // tiles
        col += uColor * mod(floor(zb) + vFace, 2.0) * 0.12 * p;
    } else if (wall > 0.5) { // glass
        opacity = 0.3;
    }
    float f = smoothstep(uFogNear, uFogFar, vDepth);
    float a = mix(opacity, 1.0, max(edge, barLine));
    gl_FragColor = vec4(mix(col, uFog, f), a);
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
    c = mix(uFog, c, smoothstep(-0.25, 0.03, h));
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

// ---------- Geometry helpers ----------
function tunnelGeometry(zNear, zFar) {
    const rc = R / Math.cos(STEP / 2);
    const SEGS = 72; // along its length, so it can bend
    const pos = [], uv = [], face = [], index = [];
    for (let f = 0; f < SIDES; f++) {
        const a0 = faceAngle(f) - STEP / 2;
        const a1 = a0 + STEP;
        const base = pos.length / 3;
        for (const [a, u] of [[a0, 0], [a1, 1]]) {
            for (let i = 0; i <= SEGS; i++) {
                pos.push(rc * Math.cos(a), rc * Math.sin(a), zNear + (zFar - zNear) * i / SEGS);
                uv.push(u, 0);
                face.push(f);
            }
        }
        for (let i = 0; i < SEGS; i++) {
            const a = base + i, b = a + SEGS + 1;
            index.push(a, a + 1, b, b, a + 1, b + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('face', new THREE.Float32BufferAttribute(face, 1));
    g.setIndex(index);
    return g;
}

// A wedge filling one face's slice of the tunnel, pointing along +x.
const WEDGE_R0 = 0.9;
const WEDGE_R1 = R - 0.04;
function wedgePoints(inset) {
    const tn = Math.tan(STEP / 2 - 0.035);
    const d = inset * 1.08;
    const x0 = WEDGE_R0 + inset, x1 = WEDGE_R1 - inset;
    return [[x0, -(x0 * tn - d)], [x1, -(x1 * tn - d)], [x1, x1 * tn - d], [x0, x0 * tn - d]];
}
function shapeFrom(pts) {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    return s;
}
function wedgeFill(depth) {
    const s = shapeFrom(wedgePoints(0));
    if (!depth) return new THREE.ShapeGeometry(s);
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}
function wedgeFrame(t, depth, z = 0) {
    const s = shapeFrom(wedgePoints(0));
    const hole = new THREE.Path();
    const pts = wedgePoints(t);
    hole.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) hole.lineTo(pts[i][0], pts[i][1]);
    hole.closePath();
    s.holes.push(hole);
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, z - depth / 2);
}
// A hole in the wall: a dark patch lying on the face, with a glowing rim.
function holeGeometries() {
    const w = 2 * R * Math.tan(STEP / 2) * 0.92;
    const L = 0.55 * U;
    const x = R - 0.03;
    const fill = new THREE.PlaneGeometry(L, w).rotateY(-Math.PI / 2).translate(x, 0, 0);
    const t = 0.12;
    const parts = [
        new THREE.BoxGeometry(0.04, t, L).translate(x - 0.01, w / 2, 0),
        new THREE.BoxGeometry(0.04, t, L).translate(x - 0.01, -w / 2, 0),
        new THREE.BoxGeometry(0.04, w, t).translate(x - 0.01, 0, L / 2),
        new THREE.BoxGeometry(0.04, w, t).translate(x - 0.01, 0, -L / 2),
    ];
    return { fill, rim: mergeGeometries(parts) };
}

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

// A pickup's picture: a heart (extra life) or a shield (invincible), with its
// name under it. The shapes are drawn in a 24 x 22 box.
const ICON_PATHS = {
    life: 'M12 21C5 16 1 12.5 1 7.5 1 4 3.7 1.5 7 1.5c2 0 3.8 1 5 2.6 1.2-1.6 3-2.6 5-2.6 3.3 0 6 2.5 6 6 0 5-4 8.5-11 13.5z',
    prism: 'M12 1L21 4V10.5C21 16 17.3 19.6 12 21.5 6.7 19.6 3 16 3 10.5V4Z',
};
function iconTexture(kind) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const draw = () => {
        g.clearRect(0, 0, 256, 256);
        const shape = new Path2D(ICON_PATHS[kind]);
        const grd = g.createLinearGradient(0, 0, 24, 22);
        const colors = kind === 'life' ? ['#ff6f97', '#ff1f5a'] : ['#19e6ff', '#7b61ff', '#ff2bd6'];
        colors.forEach((col, i) => grd.addColorStop(i / (colors.length - 1), col));
        g.save();
        g.translate(32, 8);
        g.scale(8, 8);
        g.lineJoin = 'round';
        g.strokeStyle = '#0a0a18';
        g.lineWidth = 2;
        g.stroke(shape);
        g.fillStyle = grd;
        g.fill(shape);
        g.strokeStyle = '#fff';
        g.lineWidth = 1;
        g.stroke(shape);
        if (kind === 'life') { // a shine
            g.fillStyle = 'rgba(255,255,255,0.75)';
            g.beginPath();
            g.ellipse(6.6, 6, 2.3, 1.4, -0.7, 0, Math.PI * 2);
            g.fill();
        } else { // a star
            g.fillStyle = '#fff';
            g.beginPath();
            for (let i = 0; i < 10; i++) {
                const a = -Math.PI / 2 + i * Math.PI / 5;
                const r = i % 2 ? 2.4 : 5.6;
                g.lineTo(12 + Math.cos(a) * r, 11 + Math.sin(a) * r);
            }
            g.fill();
        }
        g.restore();
        g.font = '800 32px Orbitron, Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 9;
        g.strokeStyle = '#0a0a18';
        g.strokeText(PICKUPS[kind].label, 128, 222, 244);
        g.fillStyle = '#fff';
        g.fillText(PICKUPS[kind].label, 128, 222, 244);
        tex.needsUpdate = true;
    };
    draw();
    // Again in the game's own font once it has loaded.
    if (document.fonts) document.fonts.load('800 32px Orbitron').then(draw).catch(() => {});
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
        // Best score comes from the leaderboard database (via window.rrBridge in
        // index.html); null while signed out or not loaded yet.
        this.best = null;
        const vol = parseFloat(localStorage.getItem('rr_volume'));
        this.music.setVolume(Number.isFinite(vol) ? vol : 0.8);
        this.frameTimes = [];
        this.autoLowered = false;
        this.faceU = 0;
        this.face = 0;
        this.viewAngle = 0;
        this.phase = 0;
        this.phaseMix = 0;
        this.level = 0;
        this.prismUntil = -1;
        this.invulnUntil = -99;
        this.lives = MAX_LIVES;

        this.initRenderer();
        this.initScene();
        this.initPlayer();
        this.initObjects();
        this.initUI();
        this.holds = []; // turns being held down: { id, dir }, newest last
        this.nextTurnAt = 0;
        this.initInput();
        this.initFullscreen();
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
        this.scene.fog = new THREE.Fog(0x14052a, 30, 160);
        this.camera = new THREE.PerspectiveCamera(72, 1, 0.1, 1200);
        this.camera.position.set(0, -RIDE + 1.9, 6.2);

        this.composer = new EffectComposer(renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.32, 0.7);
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
        // On tall screens widen the view so the faces either side stay visible.
        const hHalf = 40 * Math.PI / 180;
        const needed = 2 * Math.atan(Math.tan(hHalf) / this.aspect) * 180 / Math.PI;
        this.baseFov = clamp(Math.max(70, needed), 70, 100);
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

        // Everything except the player and camera lives in `world`, which rolls
        // around the tunnel's axis so the face you're on is always at the bottom.
        this.world = new THREE.Group();
        scene.add(this.world);

        this.skyMat = new THREE.ShaderMaterial({
            uniforms: { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uFog: { value: new THREE.Color() } },
            vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false,
        });
        this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), this.skyMat);
        this.sky.renderOrder = -10;
        this.world.add(this.sky);

        const starGeo = new THREE.BufferGeometry();
        const sp = new Float32Array(1400 * 3);
        const rnd = mulberry32(7);
        for (let i = 0; i < 1400; i++) {
            const th = rnd() * Math.PI * 2;
            const ph = Math.acos(rnd() * 2 - 1);
            sp[i * 3] = Math.sin(ph) * Math.cos(th) * 450;
            sp[i * 3 + 1] = Math.cos(ph) * 450;
            sp[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 450;
        }
        starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
        this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.4, depthWrite: false, fog: false });
        this.stars = new THREE.Points(starGeo, this.starMat);
        this.stars.renderOrder = -9;
        this.world.add(this.stars);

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
        this.world.add(this.sun);

        // The tunnel
        this.tunnelMat = new THREE.ShaderMaterial({
            uniforms: {
                uDist: { value: 0 }, uPulse: { value: 0 }, uBar: { value: 0 }, uFogNear: { value: 30 }, uFogFar: { value: 160 },
                uBend: bendUniform, uSection: { value: 0 }, uWalls: { value: new THREE.Vector3() },
                uFace: { value: 0 }, uOpacity: { value: 0.86 },
                uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() },
                uFog: { value: new THREE.Color() }, uBase: { value: new THREE.Color(0x04030a) }, uPhase: { value: new THREE.Color() },
            },
            vertexShader: TUNNEL_VS, fragmentShader: TUNNEL_FS,
            transparent: true, depthWrite: false, side: THREE.DoubleSide,
        });
        this.tunnel = new THREE.Mesh(tunnelGeometry(14, -200), this.tunnelMat);
        this.tunnel.renderOrder = -1;
        this.tunnel.frustumCulled = false;
        this.world.add(this.tunnel);

        this.hemi = new THREE.HemisphereLight(0xff2e88, 0x080810, 1.4);
        scene.add(this.hemi);
        const dir = new THREE.DirectionalLight(0xffffff, 1.6);
        dir.position.set(2, 6, 8);
        scene.add(dir);

        this.glowTex = glowTexture();
        this.tmpM = new THREE.Matrix4();
        this.tmpQ = new THREE.Quaternion();
        this.tmpQ2 = new THREE.Quaternion();
        this.tmpE = new THREE.Euler();
        this.tmpV = new THREE.Vector3();
        this.tmpS = new THREE.Vector3();
        this.zAxis = new THREE.Vector3(0, 0, 1);
        this.initOutside();
        this.initParticles();
        this.initSpeedLines();
        bendAll(this.world);
        bendAll(this.speedLines);
    }

    // Outside the tunnel: rings of bars that move with the music, a different
    // shape in each section, and a frame at every bar line.
    initOutside() {
        const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
        const frame = frameGeometry(1, 1, 1, 0.03);
        const spike = new THREE.OctahedronGeometry(1, 0).translate(0, 1, 0).scale(1, 0.5, 1);
        const cone = new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0);
        const cube = new THREE.BoxGeometry(1, 1, 1);
        const defs = [
            { solid: box, glow: frame, wire: false, dark: 0x05030c },
            { solid: spike, glow: spike, wire: true, dark: 0x061226 },
            { solid: cone, glow: cone, wire: true, dark: 0x160700 },
            { solid: cube, glow: frameGeometry(1, 1, 1, 0.03).translate(0, -0.5, 0), wire: false, dark: 0x001208 },
        ];
        this.SLOTS = 28;
        this.SLOT_D = 6.5;
        this.PER_RING = 12;
        const count = this.SLOTS * this.PER_RING;
        this.bars = defs.map((d, i) => {
            const solid = new THREE.InstancedMesh(d.solid, new THREE.MeshBasicMaterial({ color: d.dark }), count);
            const glowMat = new THREE.MeshBasicMaterial({ color: THEMES[i].bars.clone(), wireframe: d.wire });
            const glow = new THREE.InstancedMesh(d.glow, glowMat, count);
            solid.frustumCulled = glow.frustumCulled = false;
            solid.count = glow.count = 0;
            this.world.add(solid, glow);
            return { solid, glow, glowMat };
        });

        const rc = R / Math.cos(STEP / 2);
        const frames = [
            new THREE.TorusGeometry(rc + 0.05, 0.07, 6, 8).rotateZ(STEP / 2 - Math.PI / 2),
            new THREE.TorusGeometry(rc + 0.9, 0.06, 6, 6),
            new THREE.TorusGeometry(rc + 1.6, 0.08, 6, 3).rotateZ(Math.PI / 2),
            new THREE.TorusGeometry(rc + 0.7, 0.05, 8, 48),
        ];
        this.frames = frames.map((g, i) => {
            const mat = new THREE.MeshBasicMaterial({ color: THEMES[i].line2.clone() });
            const m = new THREE.InstancedMesh(g, mat, 10);
            m.frustumCulled = false;
            m.count = 0;
            this.world.add(m);
            return { mesh: m, mat };
        });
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
            size: 0.3, map: this.glowTex, vertexColors: true, transparent: true,
            blending: THREE.AdditiveBlending, depthWrite: false,
        });
        this.particles = new THREE.Points(geo, mat);
        this.particles.frustumCulled = false;
        this.scene.add(this.particles);
    }

    burst(x, y, z, color, n, speed = 5, life = 0.7, world = true) {
        const c = color instanceof THREE.Color ? color : new THREE.Color(color);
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
            this.pVel[i * 3 + 1] = Math.cos(ph) * s;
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
        const drag = Math.exp(-dt * 2.5);
        const floor = -R + 0.1;
        for (let i = 0; i < this.pN; i++) {
            if (this.pLife[i] <= 0) continue;
            this.pLife[i] -= dt;
            const j = i * 3;
            if (this.pLife[i] <= 0) {
                P[j + 1] = -999;
                C[j] = C[j + 1] = C[j + 2] = 0;
                continue;
            }
            V[j] *= drag;
            V[j + 1] *= drag;
            V[j + 2] *= drag;
            P[j] += V[j] * dt;
            P[j + 1] = Math.max(floor, P[j + 1] + V[j + 1] * dt);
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
        const N = 60;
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
        const a = Math.random() * Math.PI * 2;
        const r = 1.2 + Math.random() * (R - 1.8);
        return { x: Math.cos(a) * r, y: Math.sin(a) * r, z: anywhere ? -Math.random() * 140 : -120 - Math.random() * 30 };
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
    // Player: a crystal of light with two orbiting rings
    // ------------------------------------------------------------------
    initPlayer() {
        const root = new THREE.Group();
        root.position.set(0, -RIDE, 0);
        this.coreMat = new THREE.MeshStandardMaterial({ color: 0x0b0f1a, metalness: 0.3, roughness: 0.25, emissive: PHASES[0].clone(), emissiveIntensity: 1.1, flatShading: true });
        this.core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0).scale(1, 1.25, 1), this.coreMat);
        root.add(this.core);
        this.innerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), this.innerMat);
        root.add(inner);
        this.ringMat = new THREE.MeshBasicMaterial({ color: PHASES[0].clone() });
        this.rings = [0, 1].map((i) => {
            const m = new THREE.Mesh(new THREE.TorusGeometry(0.68 + i * 0.14, 0.028, 6, 40), this.ringMat);
            root.add(m);
            return m;
        });
        this.haloMat = new THREE.SpriteMaterial({ map: this.glowTex, color: PHASES[0].clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.75 });
        this.halo = new THREE.Sprite(this.haloMat);
        this.halo.scale.setScalar(2.4);
        root.add(this.halo);
        // Light pool on the floor
        this.poolMat = new THREE.MeshBasicMaterial({ map: this.glowTex, color: PHASES[0].clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.42 });
        this.pool = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.4).rotateX(-Math.PI / 2), this.poolMat);
        this.pool.position.y = -(R - RIDE) + 0.03;
        root.add(this.pool);
        // Shockwaves: one for color switches, one for collected notes.
        this.shocks = [0, 1].map(() => {
            const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
            const m = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 48), mat);
            m.visible = false;
            root.add(m);
            return { mesh: m, mat, t: 0, size: 1 };
        });
        this.player = root;
        this.scene.add(root);
        this.playerColor = PHASES[0].clone();
    }

    shockwave(i, color, size) {
        const s = this.shocks[i];
        s.t = 1;
        s.size = size;
        s.mat.color.set(color);
    }

    updateShocks(dt) {
        for (const s of this.shocks) {
            if (s.t <= 0) { s.mesh.visible = false; continue; }
            s.t = Math.max(0, s.t - dt * 3.2);
            const p = 1 - s.t;
            s.mesh.visible = true;
            s.mesh.scale.setScalar(1 + p * 3.2 * s.size);
            s.mat.opacity = s.t * s.t * 1.2;
        }
    }

    // ------------------------------------------------------------------
    // Pooled meshes for gates, blocks, holes, notes and pickups
    // ------------------------------------------------------------------
    initObjects() {
        this.geo = {
            gateFill: wedgeFill(0),
            gateFrame: wedgeFrame(0.14, 0.18),
            blockFill: wedgeFill(0.5),
            blockFrame: wedgeFrame(0.12, 0.06, 0.28),
            note: new THREE.OctahedronGeometry(0.3, 0),
            ...(() => { const h = holeGeometries(); return { holeFill: h.fill, holeRim: h.rim }; })(),
        };
        this.mat = {
            blockFill: new THREE.MeshStandardMaterial({ color: 0x120a0a, metalness: 0.5, roughness: 0.4, emissive: 0x2a0800 }),
            blockFrame: new THREE.MeshBasicMaterial({ color: new THREE.Color(BLOCK_HEX).multiplyScalar(1.4) }),
            holeFill: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 1, depthWrite: false }),
            holeRim: new THREE.MeshBasicMaterial({ color: new THREE.Color(BLOCK_HEX).multiplyScalar(1.5), transparent: true, depthWrite: false }),
            note: new THREE.MeshBasicMaterial({ color: new THREE.Color(NOTE_HEX).multiplyScalar(1.6) }),
            noteHalo: new THREE.SpriteMaterial({ map: this.glowTex, color: NOTE_HEX, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 }),
        };
        this.icons = { prism: iconTexture('prism'), life: iconTexture('life') };
        this.pools = {};
        this.rows = [];
        this.notes = [];
        this.pickups = [];
    }

    buildMesh(type) {
        const g = new THREE.Group();
        if (type === 'gate') {
            const fillMat = new THREE.MeshBasicMaterial({ color: PHASES[0].clone(), transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false });
            const frameMat = new THREE.MeshBasicMaterial({ color: PHASES[0].clone() });
            const fill = new THREE.Mesh(this.geo.gateFill, fillMat);
            const frame = new THREE.Mesh(this.geo.gateFrame, frameMat);
            g.add(fill, frame);
            g.userData.fillMat = fillMat;
            g.userData.frameMat = frameMat;
            g.userData.frame = frame;
        } else if (type === 'X') {
            g.add(new THREE.Mesh(this.geo.blockFill, this.mat.blockFill), new THREE.Mesh(this.geo.blockFrame, this.mat.blockFrame));
        } else if (type === 'H') {
            const fill = new THREE.Mesh(this.geo.holeFill, this.mat.holeFill);
            const rim = new THREE.Mesh(this.geo.holeRim, this.mat.holeRim);
            fill.renderOrder = rim.renderOrder = 1;
            g.add(fill, rim);
        } else if (type === 'note') {
            const inner = new THREE.Group();
            inner.position.x = RIDE;
            const gem = new THREE.Mesh(this.geo.note, this.mat.note);
            const halo = new THREE.Sprite(this.mat.noteHalo);
            halo.scale.setScalar(1.5);
            inner.add(gem, halo);
            g.add(inner);
            g.userData.inner = inner;
            g.userData.gem = gem;
        } else {
            // Sprites, so the picture and its name always face you, right way up.
            const inner = new THREE.Group();
            const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: PICKUPS[type].glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35 }));
            halo.scale.setScalar(4);
            halo.renderOrder = 2;
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.icons[type], transparent: true, depthWrite: false }));
            sprite.scale.setScalar(2.5);
            sprite.renderOrder = 3;
            inner.add(halo, sprite);
            g.add(inner);
            g.userData.inner = inner;
        }
        g.userData.type = type;
        bendAll(g);
        return g;
    }

    acquire(type) {
        const pool = this.pools[type] || (this.pools[type] = []);
        const m = pool.pop() || this.buildMesh(type);
        m.visible = true;
        this.world.add(m);
        return m;
    }

    release(m) {
        if (!m) return;
        this.world.remove(m);
        this.pools[m.userData.type].push(m);
    }

    releaseRow(row) {
        if (!row.meshes) return;
        for (const m of row.meshes) if (m) this.release(m);
        row.meshes = null;
    }

    // ------------------------------------------------------------------
    // Level generation: one zone (64 beats) at a time
    // ------------------------------------------------------------------
    resetRun() {
        for (const row of this.rows || []) this.releaseRow(row);
        for (const n of this.notes || []) { this.release(n.mesh); n.mesh = null; }
        for (const p of this.pickups || []) { this.release(p.mesh); p.mesh = null; }
        this.rows = [];
        this.notes = [];
        this.pickups = [];
        this.rowPtr = 0;
        this.notePtr = 0;
        this.guides = new Map();
        this.guideEnd = 0;
        this.genZone = 0;
        this.sections = new Map();
        this.hues = new Map();
        this.rng = mulberry32((Math.random() * 1e9) >>> 0);
        this.nextPickup = 16 + Math.floor(this.rng() * 48);
        this.pickupTypes = []; // the last two, newest first
    }

    // The safe route's face (0-7) at a beat.
    guideAt(b) {
        if (b < 0) return 0;
        const z = Math.floor(b / BEATS_PER_ZONE);
        const g = this.guides.get(z);
        if (!g) return mod8(this.guideEnd);
        const st = clamp(Math.floor((b - z * BEATS_PER_ZONE) * 4 + 1e-6), 0, 255);
        return mod8(g[st]);
    }

    // How the track looks in section i (see BENDS). It never repeats the bend or
    // walls of the section before; the run starts straight, and each zone opens
    // with its own scenery.
    sectionAt(i) {
        if (i <= 0) return { bend: 'straight', wall: 0, scenery: 0 };
        let s = this.sections.get(i);
        if (!s) {
            const prev = this.sections.get(i - 1) || { bend: 'straight', wall: 0, scenery: 0 };
            const pick = (list) => list[Math.floor(Math.random() * list.length)];
            const perZone = BEATS_PER_ZONE / SECTION;
            s = {
                bend: pick(BEND_NAMES.filter((n) => n !== prev.bend)),
                // 0 solid, 1 glass, 2 tiles, 3 arrows (TUNNEL_FS draws them)
                wall: pick([0, 1, 2, 3].filter((n) => n !== prev.wall)),
                scenery: i % perZone === 0 ? (i / perZone) % 4 : pick([0, 1, 2, 3].filter((n) => n !== prev.scenery)),
            };
            this.sections.set(i, s);
        }
        return s;
    }

    // Colors shift halfway through each zone, and again on every loop.
    hueAt(half) {
        if (half < 8 && half % 2 === 0) return 0;
        if (!this.hues.has(half)) this.hues.set(half, (Math.random() < 0.5 ? -1 : 1) * (0.1 + Math.random() * 0.15));
        return this.hues.get(half);
    }

    updateTrack(beat) {
        const i = Math.max(0, Math.floor(beat / SECTION));
        const local = Math.max(0, beat - i * SECTION);
        const from = BENDS[this.sectionAt(i - 1).bend](1);
        const to = BENDS[this.sectionAt(i).bend](local / SECTION);
        const t = smooth(clamp(local / 5, 0, 1));
        const size = BEND_SIZE * (this.reducedMotion ? 0.3 : 1);
        bendUniform.value.set((from[0] + (to[0] - from[0]) * t) * size, (from[1] + (to[1] - from[1]) * t) * size);
        const u = this.tunnelMat.uniforms;
        u.uSection.value = i;
        u.uWalls.value.set(this.sectionAt(i).wall, this.sectionAt(i + 1).wall, this.sectionAt(i + 2).wall);
        for (const k of this.sections.keys()) if (k < i - 2) this.sections.delete(k);
    }

    generate(until) {
        while (this.genZone * BEATS_PER_ZONE < until) this.genZoneChunk(this.genZone++);
    }

    genZoneChunk(z) {
        const r = this.rng;
        const base = z * BEATS_PER_ZONE;
        const type = z % 4;
        const diff = Math.min(z, 4);
        const phrase = this.music.phraseFor(z);

        // 1. The safe route, in 16th notes. In bars 4-13 it follows the lead
        //    melody (a higher note is one face to the right); elsewhere it drifts.
        const guide = new Array(256);
        let g = this.guideEnd;
        let prevMidi = null;
        for (let st = 0; st < 256; st++) {
            const bar = st >> 4;
            if (bar >= 4 && bar <= 13) {
                const ev = phrase.get(st % 64);
                if (ev) {
                    if (prevMidi !== null && ev.midi !== prevMidi) g += ev.midi > prevMidi ? 1 : -1;
                    prevMidi = ev.midi;
                    this.notes.push({ b: base + st / 4, face: mod8(g), midi: ev.midi, len: ev.len / 4, z, state: 0, mesh: null });
                }
            } else if (st % 8 === 0 && st > 0 && r() < 0.4) {
                g += r() < 0.5 ? -1 : 1;
            }
            guide[st] = g;
        }
        this.guides.set(z, guide);
        this.guideEnd = g;

        // 2. Rows
        const rows = [];
        const put = (lb, row) => rows.push({
            b: base + lb, cells: row.cells.split(''), kind: row.kind || '', spin: row.spin || 0,
            done: false, judged: false, stabbed: false, meshes: null,
        });
        const gAtLocal = (lb) => this.guideAt(base + lb);
        const options = PATTERNS.filter((p) => {
            if (p.zone !== undefined) return p.zone === type ? p.min <= diff : z >= 4;
            return p.min <= diff;
        }).map((p) => ({ p, w: p.zone !== undefined ? (p.zone === type ? p.w * 2 : p.w * 0.6) : p.w }));
        const total = options.reduce((s, o) => s + o.w, 0);
        const pick = () => {
            let x = r() * total;
            for (const o of options) { x -= o.w; if (x <= 0) return o.p; }
            return options[0].p;
        };
        const fill = (from, to) => {
            let lb = from;
            while (lb < to) {
                const p = pick();
                const made = p.make(r, gAtLocal(lb), (o) => gAtLocal(lb + o));
                let last = 0;
                for (const row of made) {
                    if (lb + row.o >= to) break;
                    put(lb + row.o, row);
                    last = row.o;
                }
                const gap = diff === 0 ? 2 : (r() < (diff >= 2 ? 0.65 : 0.4) ? 1 : 2);
                lb += Math.ceil(last) + gap;
            }
        };
        fill(z === 0 ? 6 : 2, 16); // bars 0-3: warm-up
        fill(16, 48); // bars 4-11: the main section, with the melody
        // Bars 12-13: the melody alone
        // Bars 14-15: the build. Rings swap color every beat (every two in zone 1).
        let c = AB(r);
        const every = z === 0 ? 2 : 1;
        for (let lb = 56; lb <= 61; lb += every) {
            put(lb, { cells: diff >= 3 && lb >= 60 ? rotStr('aaaabbbb', Math.floor(r() * 8)) : ring(c) });
            c = other(c);
        }

        // 3. Keep the safe route open: no block or hole on it near a row.
        for (const row of rows) {
            for (let t = row.b - 0.5; t <= row.b + 0.1 + 1e-9; t += 0.25) {
                const f = this.guideAt(t);
                if (row.cells[f] === 'X' || row.cells[f] === 'H') row.cells[f] = r() < 0.5 ? '.' : AB(r);
            }
        }
        rows.sort((a, b) => a.b - b.b);
        this.rows.push(...rows);
        this.notes.sort((a, b) => a.b - b.b);

        // 4. Pickups, at random moments
        while (this.nextPickup < base + BEATS_PER_ZONE) {
            this.placePickup(this.nextPickup, rows);
            this.nextPickup += PICKUP_GAP[0] + Math.floor(r() * (PICKUP_GAP[1] - PICKUP_GAP[0] + 1));
        }
    }

    // Puts a random pickup between two rows at about beat `at`, on the safe route
    // or up to two faces from it, clear of blocks, holes and notes.
    placePickup(at, rows) {
        const r = this.rng;
        let b = Math.floor(at) + 0.5;
        let faces = [];
        for (let tries = 0; tries < 8 && !faces.length; tries++) {
            if (tries) b++; // nowhere clear: a beat later
            const near = rows.filter((row) => Math.abs(row.b - b) <= 1);
            faces = [-2, -1, 0, 1, 2].map((d) => mod8(this.guideAt(b) + d))
                .filter((f) => !near.some((row) => row.cells[f] === 'X' || row.cells[f] === 'H')
                    && !this.notes.some((n) => n.face === f && Math.abs(n.b - b) < 0.5));
        }
        const face = faces.length ? faces[Math.floor(r() * faces.length)] : this.guideAt(b);
        // Either kind, but never the same one three times in a row.
        const [last, before] = this.pickupTypes;
        let type = r() < 0.5 ? 'prism' : 'life';
        if (type === last && type === before) type = type === 'prism' ? 'life' : 'prism';
        this.pickupTypes = [type, last];
        this.pickups.push({ b, face, type, taken: false, mesh: null });
    }

    // ------------------------------------------------------------------
    // UI
    // ------------------------------------------------------------------
    initUI() {
        this.ui = {
            hud: $('rr-hud'), fx: $('rr-fx'), flash: $('hud-flash'), phase: $('hud-phase'), shift: $('hud-shift'),
            prism: $('hud-prism'), prismLeft: $('hud-prism-left'), prismColor: $('hud-prism-color'),
            score: $('hud-score'), mult: $('hud-mult'), layer: $('hud-layer'), meter: $('hud-meter-fill'),
            combo: $('hud-combo'), lives: $('hud-lives'),
            powers: $('hud-powers'), zoneName: $('hud-zone-name'), bpm: $('hud-bpm'), progress: $('hud-progress-fill'),
            banner: $('hud-banner'), beat: $('hud-beat'), hint: $('hud-hint'),
            menu: $('rr-menu'), pause: $('rr-pause'), over: $('rr-over'), best: $('best-score'),
        };
        this.ui.ticks = Array.from(this.ui.beat.querySelectorAll('.beat-tick'));
        this.ui.core = this.ui.beat.querySelector('.beat-core');
        this.shown = {};
        const bridge = window.rrBridge;
        this.setBest(bridge && Number.isFinite(bridge.best) ? bridge.best : null);
        window.addEventListener('rr-best', (e) => this.setBest(e.detail));

        $('startBtn').addEventListener('click', () => this.requestStart());
        $('againBtn').addEventListener('click', () => this.requestStart());
        $('menuBtn').addEventListener('click', () => this.toMenu());
        $('resumeBtn').addEventListener('click', () => this.resume());
        $('restartBtn').addEventListener('click', () => this.requestStart());
        $('quitBtn').addEventListener('click', () => this.toMenu());
        $('hud-pause').addEventListener('click', () => this.pause());
        // How to play modal (a native <dialog>: Esc closes it)
        const howto = $('rr-howto');
        document.querySelectorAll('[data-howto]').forEach((b) => b.addEventListener('click', () => howto.showModal()));
        howto.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => howto.close()));
        howto.addEventListener('click', (e) => { if (e.target === howto) howto.close(); });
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
        const v = this.tmpV.copy(this.player.position).setY(this.player.position.y + 1.5).project(this.camera);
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
        const on = this.prismUntil > beat;
        // Countdown above the beat marker: seconds left, and the color you'll be after.
        const el = this.ui.prism;
        el.classList.toggle('is-on', on);
        if (on) {
            const secs = Math.max(0, this.music.timeAtBeat(this.prismUntil) - this.music.timeAtBeat(beat));
            this.setText('prismLeft', this.ui.prismLeft, secs.toFixed(1) + 's');
            this.setText('prismColor', this.ui.prismColor, this.phase === 0 ? 'BLUE' : 'PINK');
            el.classList.toggle('is-ending', secs <= 1.5);
            el.classList.toggle('is-b', this.phase === 1);
        }
        if (this.shown.prism !== on) {
            this.shown.prism = on;
            this.ui.powers.innerHTML = on ? '<div class="power power-prism"><span>INVINCIBLE</span><i><b></b></i></div>' : '';
        }
        if (on) {
            const bar = this.ui.powers.querySelector('b');
            if (bar) bar.style.transform = `scaleX(${clamp((this.prismUntil - beat) / this.prismSpan, 0, 1)})`;
        }
    }

    // ------------------------------------------------------------------
    // Input
    // ------------------------------------------------------------------
    initInput() {
        const turnKeys = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
        const shiftKeys = new Set(['Space', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyJ', 'KeyK']);
        window.addEventListener('keydown', (e) => {
            const tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
            if (this.dialogOpen()) return;
            if (this.state === 'playing') {
                if (turnKeys[e.code] || shiftKeys.has(e.code)) e.preventDefault();
                if (e.repeat) return;
                if (turnKeys[e.code]) this.holdTurn(e.code, turnKeys[e.code], e.timeStamp, HOLD_DELAY_MS);
                else if (shiftKeys.has(e.code)) this.shift(e.timeStamp);
                else if (e.code === 'Escape' || e.code === 'KeyP') this.pause();
                else if (e.code === 'KeyM') this.toggleMute();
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

        // Keep listening while paused, so a key let go then doesn't keep turning later.
        window.addEventListener('keyup', (e) => {
            if (turnKeys[e.code]) this.releaseTurn(e.code);
        });

        // Touch: the arrow and color buttons act as soon as they're touched. Anywhere else,
        // a tap switches color, a sideways swipe turns, and an up or down swipe also
        // switches color. A swipe counts once it has gone SWIPE_PX, without waiting for the
        // finger to lift, to keep it in time with the music. Holding an arrow, or keeping
        // the finger down after a sideways swipe, keeps turning.
        const stage = $('rr-stage');
        const pads = [[$('pad-left'), -1], [$('pad-right'), 1], [$('pad-color'), 0]];
        const touches = new Map(); // pointerId -> { pad }, or { x, y, ts, dir } for a tap or swipe
        const inside = (el, e) => {
            const r = el.getBoundingClientRect();
            return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        };
        stage.addEventListener('pointerdown', (e) => {
            if (this.state !== 'playing') return;
            if (e.target.closest && e.target.closest('button')) return; // the pause button
            const hit = this.touchDevice && pads.find(([el]) => inside(el, e));
            if (hit) {
                if (hit[1]) this.holdTurn(e.pointerId, hit[1], e.timeStamp, HOLD_DELAY_MS);
                else this.shift(e.timeStamp);
                hit[0].classList.add('is-down');
                touches.set(e.pointerId, { pad: hit[0] });
            } else touches.set(e.pointerId, { x: e.clientX, y: e.clientY, ts: e.timeStamp, dir: 0 });
            this.root.classList.add('touched');
        });
        window.addEventListener('pointermove', (e) => {
            const t = touches.get(e.pointerId);
            if (!t || t.pad) return;
            const dx = e.clientX - t.x, dy = e.clientY - t.y;
            if (t.dir) {
                // Already turning: measure from the furthest point, so swiping back reverses.
                if (dx * t.dir > 0) t.x = e.clientX;
                else if (Math.abs(dx) >= SWIPE_PX) {
                    t.dir = -t.dir;
                    t.x = e.clientX;
                    this.holdTurn(e.pointerId, t.dir, e.timeStamp, SWIPE_HOLD_DELAY_MS);
                }
                return;
            }
            if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
            if (Math.abs(dx) > Math.abs(dy)) {
                t.dir = dx < 0 ? -1 : 1;
                t.x = e.clientX;
                this.holdTurn(e.pointerId, t.dir, e.timeStamp, SWIPE_HOLD_DELAY_MS);
            } else {
                touches.delete(e.pointerId); // one switch per swipe
                this.shift(e.timeStamp);
            }
        });
        const lift = (e) => {
            const t = touches.get(e.pointerId);
            if (!t) return;
            touches.delete(e.pointerId);
            this.releaseTurn(e.pointerId);
            if (t.pad) t.pad.classList.remove('is-down');
            else if (!t.dir && e.type === 'pointerup' && e.pointerType !== 'mouse' && e.timeStamp - t.ts <= TAP_MS) {
                this.shift(t.ts); // timed from when the finger came down
            }
        };
        window.addEventListener('pointerup', lift);
        window.addEventListener('pointercancel', lift);
        stage.addEventListener('contextmenu', (e) => { if (this.touchDevice) e.preventDefault(); });

        document.addEventListener('visibilitychange', () => {
            if (document.hidden && this.state === 'playing') this.pause();
        });
        window.addEventListener('blur', () => {
            if (this.state === 'playing') this.pause();
        });
    }

    // Full screen: the corner button and the F key. The whole page goes full screen (not
    // just the game) so dialogs still show; style.css hides the navbar. Where the browser
    // can't do it (iPhone), the game fills the browser window instead.
    initFullscreen() {
        const page = document.documentElement;
        const btn = $('rr-fs');
        const active = () => document.fullscreenElement || document.webkitFullscreenElement;
        let filled = false; // filling the window without the browser's full screen
        const sync = () => {
            const on = !!active() || filled;
            page.classList.toggle('rr-fullscreen', on);
            const label = on ? 'Exit full screen' : 'Full screen';
            btn.setAttribute('aria-label', label);
            btn.title = `${label} (F)`;
        };
        const toggle = async () => {
            if (active()) {
                await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
                return;
            }
            if (filled) {
                filled = false;
                sync();
                return;
            }
            const request = page.requestFullscreen || page.webkitRequestFullscreen;
            try {
                if (!request) throw new Error('no full screen here');
                await request.call(page, { navigationUI: 'hide' });
            } catch {
                filled = true;
                sync();
                return;
            }
            // Where the browser allows it, Esc keeps pausing the game (holding it leaves full screen).
            navigator.keyboard?.lock?.(['Escape']).catch(() => {});
        };
        btn.addEventListener('click', () => {
            btn.blur(); // so Space and Enter go back to the game
            toggle().catch(() => {});
        });
        document.addEventListener('fullscreenchange', sync);
        document.addEventListener('webkitfullscreenchange', sync);
        window.addEventListener('keydown', (e) => {
            if (e.code !== 'KeyF' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
            const el = e.target;
            if (el && (/^(TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable
                || (el.tagName === 'INPUT' && el.type !== 'range'))) return;
            e.preventDefault();
            toggle().catch(() => {});
        });
        sync();
    }

    dialogOpen() {
        return $('rr-howto').open;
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

    secsPerBeat(b) {
        return 60 / this.music.bpmOf(this.zoneAt(b));
    }

    // Turn now, and keep turning until releaseTurn(id). With several held at
    // once, the newest one wins. id is a key code or a pointerId.
    holdTurn(id, dir, ts, delay) {
        this.holds = this.holds.filter((h) => h.id !== id);
        this.holds.push({ id, dir });
        this.nextTurnAt = performance.now() + delay;
        this.turn(dir, ts);
    }

    releaseTurn(id) {
        const active = this.holds[this.holds.length - 1];
        this.holds = this.holds.filter((h) => h.id !== id);
        if (active && active.id === id) this.nextTurnAt = performance.now() + HOLD_DELAY_MS;
    }

    repeatTurn() {
        const now = performance.now();
        if (!this.holds.length || now < this.nextTurnAt) return;
        // At most one turn per frame, without catching up after a stall.
        this.nextTurnAt = Math.max(this.nextTurnAt + HOLD_REPEAT_MS, now + HOLD_REPEAT_MS / 2);
        this.turn(this.holds[this.holds.length - 1].dir, now);
    }

    turn(dir, ts) {
        if (this.state !== 'playing') return;
        this.faceU += dir;
        this.face = mod8(this.faceU);
        this.music.lane();
        this.lastTurn = this.time;
        this.lastTurnDir = dir;
    }

    shift(ts) {
        if (this.state !== 'playing') return;
        this.phase = 1 - this.phase;
        $('pad-color').classList.toggle('is-b', this.phase === 1);
        this.music.shift(this.phase === 1);
        this.burst(0, -RIDE, 0, PHASES[this.phase], 22, 4.5, 0.45, false);
        this.shockwave(0, PHASES[this.phase], 1);
        this.corePunch = 1;
        const fx = this.ui.shift;
        fx.className = '';
        void fx.offsetWidth;
        fx.className = this.phase === 0 ? 'to-a' : 'to-b';
        if (this.beat < -0.5) return;
        // Timing bonus: a shift that lands on a gate that needed it.
        const b = this.beatAtEvent(ts);
        const want = this.phase === 0 ? 'a' : 'b';
        for (let i = Math.max(0, this.rowPtr - 1); i < this.rows.length; i++) {
            const row = this.rows[i];
            if (row.b > b + 0.5) break;
            if (row.done || row.judged || Math.abs(row.b - b) > 0.5) continue;
            if (row.cells[this.face] !== want) continue;
            row.judged = true;
            const err = b - row.b;
            const secs = Math.abs(err) * this.secsPerBeat(row.b);
            const m = this.mult();
            if (secs <= 0.075) {
                this.perfects++;
                this.score += PTS.perfect * m;
                this.addGroove(2);
                this.popup('PERFECT', 'is-perfect');
                this.music.perfect();
            } else if (secs <= 0.15) {
                this.score += PTS.good * m;
                this.addGroove(1);
                this.popup('GOOD', 'is-good');
            } else {
                this.popup(err < 0 ? 'EARLY' : 'LATE', 'is-off');
            }
            break;
        }
    }

    // ------------------------------------------------------------------
    // Game flow
    // ------------------------------------------------------------------
    requestStart() {
        this.startRun();
    }

    startRun() {
        if (!this.music.start({ playerLead: true, layer: 0 })) {
            this.banner('NO AUDIO', 'This browser cannot play Web Audio', 'is-small');
            return;
        }
        this.resetRun();
        this.state = 'playing';
        // Carzzy XP (/carzzy-xp.js)
        window.dispatchEvent(new CustomEvent('cz-xp-round-start', { detail: { game: 'rhythmRunner' } }));
        this.setScreen('play');
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        this.score = 0;
        this.streak = 0;
        this.maxStreak = 0;
        this.notesHit = 0;
        this.notesSeen = 0;
        this.perfects = 0;
        this.lives = MAX_LIVES;
        this.level = 0;
        this.groove = 0;
        this.prismUntil = -1;
        this.invulnUntil = -99;
        this.faceU = 0;
        this.face = 0;
        this.viewAngle = 0;
        this.holds = [];
        this.phase = 0;
        $('pad-color').classList.remove('is-b');
        this.zone = 0;
        this.lastCount = -99;
        this.shake = 0;
        this.clockInit = false;
        this.clock = this.music.now();
        this.clockPerf = performance.now();
        this.beat = this.music.beatAt(this.clock);
        this.frameTimes = [];
        this.shown = {};
        this.renderLives();
        this.root.classList.remove('touched');
        this.ui.hint.classList.add('is-on');
        this.player.visible = true;
        this.player.scale.setScalar(1);
        this.generate(VIEW_BEATS + 12);
    }

    // Picking up a prism stops the game (and music) for a moment and says
    // you're invincible, with how long it lasts and the color you'll be after.
    prismFreeze(beat) {
        this.state = 'frozen';
        this.music.pause();
        this.music.prismSting();
        this.renderPowers(beat);
        const secs = this.music.timeAtBeat(this.prismUntil) - this.music.timeAtBeat(beat);
        this.banner("YOU'RE INVINCIBLE", `NOTHING CAN HURT YOU FOR ${secs.toFixed(1)}s`, 'is-prism');
        clearTimeout(this.resumeTimer);
        this.resumeTimer = setTimeout(() => {
            if (this.state !== 'frozen') return;
            this.music.resume().then(() => {
                if (this.state !== 'frozen') return;
                this.clockInit = false;
                this.state = 'playing';
                this.lastFrame = performance.now();
                if (document.hidden) this.pause();
            });
        }, 1400);
    }

    pause() {
        if (this.state !== 'playing') return;
        this.state = 'paused';
        this.holds = [];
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
        if (this.state === 'paused' || this.state === 'resuming' || this.state === 'frozen') {
            this.music.resume();
            this.music.stop(false);
        }
        this.state = 'menu';
        this.resetRun();
        this.player.visible = true;
        this.player.scale.setScalar(1);
        this.setBest(this.best);
        this.setScreen('menu');
    }

    // Shows the best score from the database, or a dash when there is none.
    setBest(value) {
        this.best = Number.isFinite(value) ? Math.max(value, this.best || 0) : null;
        const text = this.best === null ? '–' : fmt(this.best);
        this.ui.best.textContent = text;
        $('over-best-val').textContent = text;
    }

    mult() {
        return this.level + 1;
    }

    addStreak() {
        this.streak++;
        if (this.streak > this.maxStreak) this.maxStreak = this.streak;
    }

    addGroove(n) {
        this.groove += n;
        while (this.groove >= LEVEL_PTS && this.level < MAX_LEVEL) {
            this.groove -= LEVEL_PTS;
            this.level++;
            this.music.layer = this.level;
            this.music.layerChange(true, this.beat);
            this.banner(LAYER_NAMES[this.level], `GROOVE ${this.level + 1} · x${this.mult()} SCORE`, 'is-small');
            this.ui.mult.classList.remove('is-bump');
            void this.ui.mult.offsetWidth;
            this.ui.mult.classList.add('is-bump');
        }
        if (this.level >= MAX_LEVEL) this.groove = Math.min(this.groove, LEVEL_PTS);
    }

    loseGroove() {
        this.groove = 0;
        if (this.level > 0) {
            this.level--;
            this.music.layer = this.level;
            this.music.layerChange(false, this.beat);
        }
    }

    takeHit(what) {
        if (this.beat < this.invulnUntil) return;
        this.lives--;
        this.streak = 0;
        this.loseGroove();
        this.invulnUntil = this.beat + 2;
        this.shake = 0.45;
        this.music.hit();
        this.flash('is-hit');
        this.popup(what, 'is-off');
        this.burst(0, -RIDE, 0, BLOCK_HEX, 40, 7, 0.8, false);
        this.renderLives();
        if (this.lives <= 0) this.die();
    }

    die() {
        this.state = 'dying';
        this.deathAt = performance.now();
        this.music.stop(true);
        this.burst(0, -RIDE, 0, this.playerColor, 90, 9, 1.3, false);
        this.ui.hud.classList.add('is-hidden');
    }

    gameOver() {
        this.state = 'over';
        this.overAt = performance.now();
        const score = Math.floor(this.score);
        window.dispatchEvent(new CustomEvent('cz-xp-round-end', { detail: { game: 'rhythmRunner', score } }));
        // Only a signed-in player has a best score (it's kept in the database).
        const newBest = this.best !== null && score > this.best;
        if (newBest) this.setBest(score);
        const z = Math.max(0, Math.floor(Math.max(0, this.beat) / BEATS_PER_ZONE));
        $('over-score').textContent = fmt(score);
        $('over-best').hidden = !newBest;
        $('over-zone').textContent = `${z + 1} · ${ZONES[z % ZONES.length].name}`;
        $('over-combo').textContent = fmt(this.maxStreak);
        $('over-notes').textContent = this.notesSeen ? `${Math.round(100 * this.notesHit / this.notesSeen)}%` : '–';
        $('over-perfect').textContent = fmt(this.perfects);
        const secs = Math.max(0, this.music.timeAtBeat(Math.max(0, this.beat)) - this.music.t0);
        $('over-time').textContent = `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
        const save = $('over-save');
        save.textContent = '';
        save.className = 'rr-save';
        this.setScreen('over');
        const bridge = window.rrBridge || {};
        if (typeof bridge.saveScore === 'function' && score > 0) {
            if (newBest) save.textContent = 'Saving score…';
            Promise.resolve(bridge.saveScore(score)).then((status) => {
                // Only a new record changes the leaderboard, so only say so then.
                if (status === 'record') {
                    save.textContent = 'New record saved to the leaderboard.';
                    save.classList.add('is-ok');
                } else if (status === 'saved') {
                    save.textContent = '';
                } else if (status === 'signed-out') {
                    save.textContent = "You're not signed in, so this score wasn't saved. Sign in to save your scores to the leaderboard.";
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
        this.repeatTurn();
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
                setTimeout(() => this.ui.hint.classList.remove('is-on'), 4000);
            }
        }
        const z = this.zoneAt(beat);
        if (beat >= 0 && z > this.zone) {
            this.zone = z;
            const bonus = 500 * z * this.mult();
            this.score += bonus;
            const loop = Math.floor(z / ZONES.length);
            this.banner(ZONES[z % ZONES.length].name, `ZONE ${z + 1}${loop ? ' · LOOP ' + (loop + 1) : ''} · ${this.music.bpmOf(z)} BPM · +${fmt(bonus)}`, 'is-zone');
        }
        const local = beat - z * BEATS_PER_ZONE;
        if (beat >= 0 && Math.floor(local) === 48 && this.shown.solo !== z) {
            this.shown.solo = z;
            this.banner('SOLO', 'Play the melody', 'is-small');
        }

        this.generate(beat + VIEW_BEATS + 10);
        // A long stall (the browser froze) shouldn't count as hitting everything.
        const stalled = beat - prevBeat > 1.5;
        this.updateNotes(beat, stalled);
        this.updateRows(beat, stalled);
        this.updatePickups(beat);
        this.cleanup(beat);
        this.updateHud(beat);
        this.trackFps(dt);
    }

    updateNotes(beat, stalled) {
        const spb = this.secsPerBeat(beat);
        const look = LOOK_S / spb;
        const grace = GRACE_S / spb;
        for (let i = this.notePtr; i < this.notes.length; i++) {
            const n = this.notes[i];
            if (n.b > beat + look) break;
            if (n.state !== 0) continue;
            if (n.face === this.face && beat >= n.b - look && !stalled) {
                n.state = 1;
                this.notesHit++;
                this.notesSeen++;
                this.music.playLead(this.music.timeAtBeat(n.b), n.midi, n.len, n.z);
                this.music.sparkle(this.music.timeAtBeat(n.b), n.midi);
                this.score += PTS.note * this.mult();
                this.addStreak();
                this.addGroove(1);
                this.burst(0, -RIDE, -0.5, NOTE_HEX, 16, 3.5, 0.5, false);
                // A streak of gold that trails away behind the player.
                for (let k = 0; k < 6; k++) this.burst((Math.random() - 0.5) * 0.3, -RIDE + 0.2 + Math.random() * 0.4, -0.2, NOTE_HEX, 1, 0.8, 0.6);
                this.shockwave(1, NOTE_HEX, 0.55);
                this.noteGlow = 1;
                continue;
            }
            if (beat > n.b + grace) {
                n.state = 2;
                this.notesSeen++;
                this.streak = 0;
                this.groove = Math.max(0, this.groove - 1);
            }
        }
        while (this.notePtr < this.notes.length && this.notes[this.notePtr].state !== 0) this.notePtr++;
    }

    updateRows(beat, stalled) {
        const spb = this.secsPerBeat(beat);
        const look = LOOK_S / spb;
        const grace = GRACE_S / spb;
        const want = this.phase === 0 ? 'a' : 'b';
        for (let i = this.rowPtr; i < this.rows.length; i++) {
            const row = this.rows[i];
            if (row.b > beat + look) break;
            if (row.done) continue;
            const cell = row.cells[this.face];
            // Schedule the gate's chord so it sounds exactly on the beat.
            const prism = this.prismUntil >= row.b;
            if (!row.stabbed && (cell === 'a' || cell === 'b') && (cell === want || prism)) {
                row.stabbed = true;
                this.music.stab(this.music.timeAtBeat(row.b), row.b);
            }
            if (beat < row.b + grace) continue;
            row.done = true;
            if (stalled) continue;
            if (prism && (cell === 'X' || cell === 'H')) {
                // The prism smashes through blocks and carries you over holes.
                this.score += PTS.gate * this.mult();
                this.addStreak();
                this.burst(0, -RIDE + 0.4, -0.3, BLOCK_HEX, 26, 7, 0.6, false);
                this.gateFlash = 1;
            } else if (cell === 'X') this.takeHit('BLOCKED');
            else if (cell === 'H') this.takeHit('FELL');
            else if (cell === 'a' || cell === 'b') {
                if (cell === want || prism) {
                    this.score += PTS.gate * this.mult();
                    this.addStreak();
                    this.addGroove(1);
                    this.burst(0, -RIDE + 0.4, -0.3, PHASES[cell === 'a' ? 0 : 1], 18, 5, 0.5, false);
                    this.gateFlash = 1;
                } else {
                    this.takeHit(cell === 'a' ? 'NEEDED BLUE' : 'NEEDED PINK');
                }
            } else {
                this.score += PTS.clear * this.mult();
            }
            if (this.state !== 'playing') return;
        }
        while (this.rowPtr < this.rows.length && this.rows[this.rowPtr].done) this.rowPtr++;
    }

    updatePickups(beat) {
        const grace = GRACE_S / this.secsPerBeat(beat);
        for (const p of this.pickups) {
            if (p.b > beat + 0.1) break;
            if (p.taken || beat > p.b + grace) continue;
            if (p.face !== this.face) continue;
            p.taken = true;
            let label = PICKUPS[p.type].label;
            if (p.type === 'prism') {
                this.prismUntil = this.music.beatAt(this.music.timeAtBeat(beat) + PRISM_S);
                this.prismSpan = this.prismUntil - beat;
                this.prismFreeze(beat);
            } else {
                this.music.powerup();
                if (this.lives < MAX_LIVES) {
                    this.lives++;
                    this.renderLives();
                } else {
                    const pts = FULL_LIVES_PTS * this.mult();
                    this.score += pts;
                    label = `LIVES FULL +${fmt(pts)}`;
                }
            }
            this.popup(label, 'is-power');
            this.flash('is-power');
            this.burst(0, -RIDE, 0, PICKUPS[p.type].color, 30, 5, 0.8, false);
            if (p.mesh) { this.release(p.mesh); p.mesh = null; }
        }
    }

    cleanup(beat) {
        const cut = (list, getB) => {
            let n = 0;
            while (n < list.length && getB(list[n]) < beat - 3) n++;
            return n;
        };
        let n = cut(this.rows, (r) => r.b);
        if (n && n <= this.rowPtr) {
            for (let i = 0; i < n; i++) this.releaseRow(this.rows[i]);
            this.rows.splice(0, n);
            this.rowPtr -= n;
        }
        n = cut(this.notes, (x) => x.b);
        if (n && n <= this.notePtr) {
            for (let i = 0; i < n; i++) { this.release(this.notes[i].mesh); this.notes[i].mesh = null; }
            this.notes.splice(0, n);
            this.notePtr -= n;
        }
        n = cut(this.pickups, (p) => p.b);
        if (n) {
            for (let i = 0; i < n; i++) { this.release(this.pickups[i].mesh); this.pickups[i].mesh = null; }
            this.pickups.splice(0, n);
        }
        for (const z of this.guides.keys()) if ((z + 2) * BEATS_PER_ZONE < beat) this.guides.delete(z);
    }

    updateHud(beat) {
        const ui = this.ui;
        this.setText('score', ui.score, fmt(this.score));
        this.setText('mult', ui.mult, 'x' + this.mult());
        this.setText('layer', ui.layer, LAYER_NAMES[this.level]);
        ui.meter.style.transform = `scaleX(${this.level >= MAX_LEVEL ? 1 : clamp(this.groove / LEVEL_PTS, 0, 1)})`;
        ui.mult.classList.toggle('is-max', this.level >= MAX_LEVEL);
        this.setText('combo', ui.combo, String(this.streak));
        const z = this.zoneAt(beat);
        this.setText('zone', ui.zoneName, ZONES[z % ZONES.length].name);
        this.setText('bpm', ui.bpm, this.music.bpmOf(z) + ' BPM');
        const prog = beat < 0 ? 0 : (beat - z * BEATS_PER_ZONE) / BEATS_PER_ZONE;
        ui.progress.style.transform = `scaleX(${clamp(prog, 0, 1)})`;
        this.renderPowers(beat);
        const ph = this.phase === 0 ? 'a' : 'b';
        if (this.shown.phase !== ph) {
            this.shown.phase = ph;
            ui.phase.className = 'is-' + ph;
        }

        // Beat ticks slide into the center on every beat.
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
        this.player.scale.setScalar(Math.max(0.001, 1 - t * 1.5));
        if (t > 1.5) this.gameOver();
    }

    updateAttract(dt) {
        if (this.state === 'menu') {
            this.beat += dt * 100 / 60;
            this.faceU = Math.round(this.time * 0.15) % 64;
            this.face = mod8(this.faceU);
            this.phase = Math.floor(this.beat / 4) % 2;
            this.level = 2;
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
        const second = local >= BEATS_PER_ZONE / 2;
        const half = z * 2 + (second ? 1 : 0);
        const hueTo = this.hueAt(half);
        const hueFrom = half > 0 ? this.hueAt(half - 1) : 0;
        const ht = smooth(clamp((local - (second ? BEATS_PER_ZONE / 2 : 0)) / 3, 0, 1));
        // A new zone blends from the old one's shifted colors; the second half turns the hue.
        const a = this.tmpC || (this.tmpC = new THREE.Color());
        for (const k of COLOR_KEYS) {
            if (second) shiftHue(c[k].copy(to[k]), hueFrom + (hueTo - hueFrom) * ht);
            else shiftHue(c[k].copy(from[k]), hueFrom).lerp(shiftHue(a.copy(to[k]), hueTo), t);
        }
        c.stripes = from.stripes + (to.stripes - from.stripes) * t;
        c.ring = from.ring + (to.ring - from.ring) * t;
        c.stars = from.stars + (to.stars - from.stars) * t;

        this.skyMat.uniforms.uTop.value.copy(c.sky);
        this.skyMat.uniforms.uHorizon.value.copy(c.horizon);
        this.skyMat.uniforms.uFog.value.copy(c.fog);
        this.scene.fog.color.copy(c.fog);
        this.tunnelMat.uniforms.uColor.value.copy(c.line);
        this.tunnelMat.uniforms.uColor2.value.copy(c.line2);
        this.tunnelMat.uniforms.uFog.value.copy(c.fog);
        this.sunMat.uniforms.uA.value.copy(c.sunA);
        this.sunMat.uniforms.uB.value.copy(c.sunB);
        this.sunMat.uniforms.uStripes.value = c.stripes;
        this.sunMat.uniforms.uRing.value = c.ring;
        this.starMat.opacity = c.stars;
        this.hemi.color.copy(c.horizon);
    }

    render(dt) {
        const beat = this.beat;
        const playing = this.state === 'playing' || this.state === 'paused' || this.state === 'resuming' || this.state === 'frozen';
        const frozen = this.state === 'paused' || this.state === 'resuming';
        const z = this.zoneAt(beat);
        const bpm = this.state === 'menu' ? 100 : this.music.bpmOf(z);
        const speed = this.state === 'dying' || this.state === 'over' || frozen ? 0 : U * bpm / 60;
        const fr = beat - Math.floor(beat);
        const pulse = beat >= -4 ? Math.exp(-fr * 5) : 0;
        const barPulse = Math.exp(-(beat / 4 - Math.floor(beat / 4)) * 12);

        // Roll the tunnel so the player's face is at the bottom.
        if (!frozen) {
            const target = this.faceU * STEP;
            const k = this.state === 'menu' ? 1 - Math.exp(-dt * 2) : 1 - Math.exp(-dt * 22);
            this.viewAngle += (target - this.viewAngle) * k;
        }
        this.world.rotation.z = -this.viewAngle;

        this.applyTheme(beat);
        this.updateTrack(beat);
        const tu = this.tunnelMat.uniforms;
        tu.uDist.value = beat * U;
        tu.uPulse.value = pulse * (0.45 + this.level * 0.08);
        tu.uBar.value = barPulse;
        tu.uFace.value = this.face;
        this.sunMat.uniforms.uTime.value = this.time;
        this.sunMat.uniforms.uPulse.value = pulse;

        // Player color is always your real color (blue or pink), even with a
        // prism, so you know what you'll be when it runs out. The prism shows
        // as rainbow rings, which blink during its last two beats.
        const prismLeft = this.state === 'playing' || this.state === 'frozen' ? this.prismUntil - beat : 0;
        this.phaseMix += ((this.phase) - this.phaseMix) * (1 - Math.exp(-dt * 18));
        this.playerColor.copy(PHASES[0]).lerp(PHASES[1], this.phaseMix);
        tu.uPhase.value.copy(this.playerColor);

        const spec = this.state === 'playing' ? this.music.spectrum() : null;
        this.updateOutside(beat, spec, pulse, barPulse);

        if (playing || this.state === 'dying' || this.state === 'over') this.placeEntities(beat);
        if (!frozen) {
            this.updateParticles(dt, speed);
            this.updateSpeedLines(dt, speed);
        }
        this.slMat.opacity = clamp((bpm - 100) / 120, 0.08, 0.4) * (speed > 0 ? 1 : 0);

        // Player
        const blink = this.state === 'playing' && beat < this.invulnUntil;
        this.player.visible = this.state !== 'over' && !(blink && Math.floor(this.time * 14) % 2 === 0);
        if (!frozen) {
            this.core.rotation.y += dt * (2 + pulse * 3);
            this.rings[0].rotation.set(Math.PI / 2 + Math.sin(this.time * 1.7) * 0.5, this.time * 2.2, 0);
            this.rings[1].rotation.set(Math.PI / 2 + Math.cos(this.time * 1.3) * 0.6, -this.time * 1.6, 0.4);
        }
        const glow = 1 + pulse * 0.35 + (this.noteGlow || 0) * 0.6;
        this.coreMat.emissive.copy(this.playerColor);
        this.coreMat.emissiveIntensity = 0.75 * glow;
        if (prismLeft > 0) {
            const blinkOff = prismLeft < 2 && Math.floor(this.time * 10) % 2 === 0;
            this.ringMat.color.setHSL((this.time * 0.8) % 1, 1, 0.6).multiplyScalar(blinkOff ? 0.25 : 1.4);
            this.rings.forEach((r) => r.scale.setScalar(1.25));
        } else {
            this.ringMat.color.copy(this.playerColor).multiplyScalar(1.3);
            this.rings.forEach((r) => r.scale.setScalar(1));
        }
        this.haloMat.color.copy(this.playerColor);
        this.haloMat.opacity = 0.38 + pulse * 0.2;
        this.poolMat.color.copy(this.playerColor);
        this.corePunch = Math.max(0, (this.corePunch || 0) - dt * 6);
        this.core.scale.setScalar(1 + pulse * 0.12 + this.corePunch * 0.35);
        this.core.rotation.z = this.corePunch * 0.8;
        this.updateShocks(frozen ? 0 : dt);
        this.noteGlow = Math.max(0, (this.noteGlow || 0) - dt * 4);
        this.gateFlash = Math.max(0, (this.gateFlash || 0) - dt * 4);
        this.player.position.y = -RIDE + Math.sin(this.time * 3) * 0.05;
        if (this.state === 'playing' && Math.random() < 0.7) {
            this.burst((Math.random() - 0.5) * 0.25, -RIDE + (Math.random() - 0.5) * 0.25, 0.35, this.playerColor, 1, 0.5, 0.4);
        }

        this.updateCamera(dt, pulse, bpm);
        if (this.quality === 'high') {
            this.bloom.strength = 0.48 + this.level * 0.04;
            this.composer.render(dt);
        } else {
            this.renderer.render(this.scene, this.camera);
        }
    }

    updateCamera(dt, pulse, bpm) {
        const cam = this.camera;
        const tall = this.aspect < 0.8;
        if (this.state === 'dying' || this.state === 'over') {
            const t = this.state === 'over' ? (performance.now() - this.overAt) / 1000 + 1.5 : (performance.now() - this.deathAt) / 1000;
            const back = Math.min(t, 2.5);
            cam.position.set(Math.sin(t * 0.3) * 1.2, -RIDE + 1.9 + back * 0.4, 6.2 + back * 1.6);
            cam.lookAt(0, -RIDE + 0.6, -8);
            cam.updateProjectionMatrix();
            return;
        }
        const ty = -RIDE + 1.9 + (tall ? 0.5 : 0) + pulse * 0.03;
        const tz = 6.2 + (tall ? 1.4 : 0);
        const k = 1 - Math.exp(-dt * 10);
        cam.position.x += (0 - cam.position.x) * k;
        cam.position.y += (ty - cam.position.y) * k;
        cam.position.z += (tz - cam.position.z) * k;
        if (this.shake > 0 && !this.reducedMotion) {
            cam.position.x += (Math.random() - 0.5) * this.shake;
            cam.position.y += (Math.random() - 0.5) * this.shake;
        }
        this.shake = Math.max(0, (this.shake || 0) - dt * 1.4);
        cam.lookAt(0, -RIDE + 1.2, -12);
        // Lean into turns.
        const lag = this.faceU * STEP - this.viewAngle;
        if (!this.reducedMotion) cam.rotateZ(clamp(lag * 0.25, -0.2, 0.2));
        cam.fov = this.baseFov + clamp((bpm - 116) * 0.12, 0, 8) + pulse * 0.5;
        cam.updateProjectionMatrix();
    }

    updateOutside(beat, spec, pulse, barPulse) {
        const dist = beat * U;
        const D = this.SLOT_D;
        const k0 = Math.floor((dist - 14) / D);
        const counts = [0, 0, 0, 0];
        const M = this.tmpM, Q = this.tmpQ, Q2 = this.tmpQ2, E = this.tmpE, V = this.tmpV, S = this.tmpS;
        const rc = R / Math.cos(STEP / 2);
        for (let k = k0; k < k0 + this.SLOTS; k++) {
            const slotBeat = k * D / U;
            const type = this.sectionAt(Math.floor(slotBeat / SECTION)).scenery;
            const zPos = -(k * D - dist);
            for (let j = 0; j < this.PER_RING; j++) {
                const n = k * this.PER_RING + j;
                const h1 = hash(n);
                const h2 = hash(n + 91.7);
                let amp;
                if (spec) {
                    const bin = 2 + ((j * 5 + k * 3) % 60 + 60) % 60;
                    amp = spec[bin] / 255;
                } else {
                    amp = 0.35 + 0.3 * Math.sin(this.time * 2.4 + k * 0.9 + j);
                }
                const a = (j + (k % 2) * 0.5) * Math.PI * 2 / this.PER_RING;
                let sx, sy, sz, out = 0;
                Q2.identity();
                if (type === 0) {
                    sx = 0.9 + h2 * 0.8; sz = 1.2 + h1 * 1.2; sy = 1.5 + h2 * 4 + amp * 9;
                } else if (type === 1) {
                    sx = sz = 0.5 + h2 * 0.6; sy = 2 + h1 * 4 + amp * 7;
                    Q2.setFromEuler(E.set(0, h1 * 3, (h2 - 0.5) * 0.5));
                } else if (type === 2) {
                    sx = sz = 1.4 + h2 * 1.6; sy = 1.5 + h1 * 3 + amp * 6;
                } else {
                    sx = sy = sz = 0.7 + h2 * 1.1 + amp * 0.9;
                    out = 2 + h1 * 6 + amp * 2;
                    Q2.setFromEuler(E.set(this.time * (0.4 + h1) + k, this.time * (0.3 + h2), 0));
                }
                const r0 = rc + 0.5 + out;
                V.set(Math.cos(a) * r0, Math.sin(a) * r0, zPos);
                Q.setFromAxisAngle(this.zAxis, a - Math.PI / 2).multiply(Q2);
                S.set(sx, sy, sz);
                M.compose(V, Q, S);
                const t = this.bars[type];
                const i = counts[type]++;
                t.solid.setMatrixAt(i, M);
                t.glow.setMatrixAt(i, M);
            }
        }
        this.bars.forEach((t, i) => {
            t.solid.count = t.glow.count = counts[i];
            t.solid.instanceMatrix.needsUpdate = true;
            t.glow.instanceMatrix.needsUpdate = true;
            t.glowMat.color.copy(this.cur.bars).multiplyScalar(0.72 + pulse * 0.54);
        });

        // A frame around the tunnel at every bar line
        const gc = [0, 0, 0, 0];
        const m0 = Math.floor(beat / 4) - 1;
        for (let m = m0; m < m0 + 7; m++) {
            const gb = m * 4;
            const zPos = -(gb - beat) * U;
            if (zPos > 12 || zPos < -175) continue;
            const type = this.sectionAt(Math.floor(gb / SECTION)).scenery;
            V.set(0, 0, zPos);
            Q.setFromAxisAngle(this.zAxis, type === 0 || type === 3 ? 0 : gb * 0.05);
            S.set(1, 1, 1);
            M.compose(V, Q, S);
            this.frames[type].mesh.setMatrixAt(gc[type]++, M);
        }
        this.frames.forEach((g, i) => {
            g.mesh.count = gc[i];
            g.mesh.instanceMatrix.needsUpdate = true;
            g.mat.color.copy(this.cur.line2).multiplyScalar(1 + barPulse * 1.2);
        });
    }

    placeEntities(beat) {
        const t = this.time;
        const pulse = Math.exp(-(beat - Math.floor(beat)) * 5);
        const prism = this.prismUntil > beat;
        // Rows
        for (let i = 0; i < this.rows.length; i++) {
            const row = this.rows[i];
            if (row.b > beat + VIEW_BEATS) break;
            const zPos = -(row.b - beat) * U;
            if (zPos > 0.9) { // passed: make way for the camera
                this.releaseRow(row);
                continue;
            }
            if (!row.meshes) {
                row.meshes = row.cells.map((c) => (c === '.' ? null : this.acquire(c === 'a' || c === 'b' ? 'gate' : c)));
            }
            const ahead = row.b - beat;
            const spinOff = row.kind === 'rotor' ? row.spin * Math.max(0, ahead) * STEP * 0.5 : 0;
            const flip = row.kind === 'pulse' && ahead > 0 && Math.floor(ahead) % 2 === 1;
            for (let f = 0; f < SIDES; f++) {
                const m = row.meshes[f];
                if (!m) continue;
                m.position.set(0, 0, zPos);
                m.rotation.z = faceAngle(f) + spinOff;
                const c = row.cells[f];
                if (c === 'a' || c === 'b') {
                    let p = c === 'a' ? 0 : 1;
                    if (flip) p = 1 - p;
                    const col = PHASES[p];
                    const near = clamp(1 - ahead / 3, 0, 1);
                    // Gates you can pass right now glow and pulse; the others dim.
                    const open = this.prismUntil >= row.b || p === this.phase;
                    m.userData.frameMat.color.copy(col).multiplyScalar(open ? 1.35 + pulse * 0.55 : 0.6 + pulse * 0.1);
                    m.userData.frame.scale.setScalar(open ? 1 + pulse * 0.025 : 1);
                    m.userData.fillMat.color.copy(col);
                    // Fade the fill as the gate reaches the camera so it never floods the screen.
                    const close = clamp(ahead / 0.6, 0, 1);
                    m.userData.fillMat.opacity = ((open ? 0.16 : 0.07) + near * 0.06 + (row.kind === 'pulse' ? pulse * 0.1 : 0)) * close;
                }
            }
        }
        // Notes
        for (const n of this.notes) {
            if (n.b > beat + VIEW_BEATS) break;
            const zPos = -(n.b - beat) * U;
            if (n.state !== 0 || zPos > 0.9) {
                if (n.mesh) { this.release(n.mesh); n.mesh = null; }
                continue;
            }
            if (!n.mesh) n.mesh = this.acquire('note');
            n.mesh.position.set(0, 0, zPos);
            n.mesh.rotation.z = faceAngle(n.face);
            n.mesh.userData.gem.rotation.set(t * 1.3, t * 2 + n.b, 0);
            n.mesh.userData.inner.scale.setScalar(1 + pulse * 0.25);
        }
        // Pickups
        for (const p of this.pickups) {
            if (p.b > beat + VIEW_BEATS) break;
            const zPos = -(p.b - beat) * U;
            if (p.taken || zPos > 0.9) {
                if (p.mesh) { this.release(p.mesh); p.mesh = null; }
                continue;
            }
            if (!p.mesh) p.mesh = this.acquire(p.type);
            p.mesh.position.set(0, 0, zPos);
            p.mesh.rotation.z = faceAngle(p.face);
            // Bigger far away, so you can tell what it is in time to go for it.
const size = (1 + pulse * 0.08) * (1 + clamp((p.b - beat - 1) / 4, 0, 1) * 0.7);
            p.mesh.userData.inner.scale.setScalar(size);
            p.mesh.userData.inner.position.x = R - 0.15 - 1.2 * size; // standing on the wall
        }
    }
}
