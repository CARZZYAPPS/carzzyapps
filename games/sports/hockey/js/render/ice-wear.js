// What the game does to the ice: every skate leaves its mark, hard stops scrape up snow, and between periods the Zamboni
// takes it all off again. It's kept in a picture of the rink on the graphics chip that marks are added to, so a whole
// period of them costs no more to draw than the first. Red: cuts. Green: snow. Blue: wet, fresh ice.
import * as THREE from "three";
import { RINK } from "../engine/data.js";

const { L, W } = RINK, MAX = 700;
// how cuts look on each kind of ice, and how strongly
const LOOKS = { classic: ["#456a8c", 0.95], frost: ["#ffffff", 0.85], outdoor: ["#54788f", 0.7], vintage: ["#7d6a48", 0.65], neon: ["#8b9fff", 0.55] };

export class IceWear {
  constructor(gl, ice, style, quality, mirrored) {
    this.gl = gl;
    const h = Math.min(gl.capabilities.maxTextureSize, quality === "high" ? 3072 : quality === "medium" ? 2048 : 1280);
    this.rt = new THREE.WebGLRenderTarget(Math.round(h * W / L), h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: quality === "low" ? 1 : 8 });
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-W, W, L, -L, -1, 1);
    const g = this.geo = new THREE.BufferGeometry(), idx = [];
    this.pos = new Float32Array(MAX * 12); this.col = new Float32Array(MAX * 16);
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(this.col, 4));
    for (let i = 0; i < MAX; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    g.setIndex(idx);
    const uv = new Float32Array(MAX * 8); for (let i = 0; i < MAX; i++) uv.set([-1, -1, 1, -1, -1, 1, 1, 1], i * 8);
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    // soft at the sides, and snow (green) at the ends too, crumbling away
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: "attribute vec4 color; varying vec4 c; varying vec2 u; varying vec2 at; void main() { c = color; u = uv; at = position.xy; gl_Position = projectionMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec4 c; varying vec2 u; varying vec2 at;
float grain(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float a = c.a * mix(1.0, 1.0 - u.x * u.x, step(0.01, c.g + c.r));
  if (c.g > 0.9) a *= 1.0 - u.y * u.y;
  if (c.g > 0.01) a *= 0.35 + 0.9 * grain(at * 26.0);
  gl_FragColor = vec4(c.rgb, min(a, 1.0));
}` });
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; this.scene.add(m);
    this.n = 0; this.feet = new Map();
    // the ice shows it
    const [color, k] = LOOKS[style] || LOOKS.classic, before = ice.material.onBeforeCompile;
    ice.material.onBeforeCompile = (sh, r) => {
      before?.call(ice.material, sh, r);
      Object.assign(sh.uniforms, { tWear: { value: this.rt.texture }, uCut: { value: new THREE.Color(color) }, uCutK: { value: k } });
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D tWear; uniform vec3 uCut; uniform float uCutK;")
        .replace("#include <map_fragment>", `#include <map_fragment>
vec3 wear = texture2D(tWear, vMapUv).rgb;
diffuseColor.rgb *= 1.0 - wear.b * 0.1;
diffuseColor.rgb = mix(diffuseColor.rgb, uCut, wear.r * uCutK);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), wear.g * 0.75);`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + wear.r * 0.25 + wear.g * 0.4 - wear.b * 0.24, 0.12, 1.0);");
    };
    ice.material.customProgramCacheKey = () => `ice${mirrored ? 1 : 0}`;
    this.wipe();
  }
  // One stroke, `w` wide. c: [cuts, snow, wet], a: how much of it (0 to 1).
  line(x0, z0, x1, z1, w, c, a) {
    if (this.n >= MAX) this.flush();
    const dx = x1 - x0, dz = z1 - z0, d = Math.hypot(dx, dz) || 1, nx = -dz / d * w / 2, nz = dx / d * w / 2, i = this.n++;
    // the picture's top is the far end (-z), like the ice's own
    this.pos.set([x0 + nx, -z0 - nz, 0, x0 - nx, -z0 + nz, 0, x1 + nx, -z1 - nz, 0, x1 - nx, -z1 + nz, 0], i * 12);
    for (let v = 0; v < 4; v++) this.col.set([c[0], c[1], c[2], a], i * 16 + v * 4);
  }
  // A skate moving over the ice. key: whose; down: it's touching; scrape: 0 to 1, how hard he's stopping.
  skate(key, x, z, down, scrape = 0) {
    const f = this.feet.get(key);
    if (!down) { this.feet.delete(key); return; }
    if (!f) { this.feet.set(key, { x, z }); return; }
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < 0.14) return;
    if (d < 1.2) {
      this.line(f.x, f.z, x, z, 0.075, CUT, 0.45 + Math.random() * 0.5);
      if (scrape > 0.25) this.line(f.x, f.z, x, z, 0.34, SCRAPE, 0.3 * scrape);
    }
    f.x = x; f.z = z;
  }
  // Snow left in a heap where a stop ended.
  pile(x, z, a) { const t = Math.random() * 3.1, r = 0.2 + Math.random() * 0.25, c = Math.cos(t) * r, s = Math.sin(t) * r; this.line(x - c, z - s, x + c, z + s, 0.25 + Math.random() * 0.25, SNOW, a); }
  // Where the Zamboni has just been: from one place to the next, as wide as it cleans.
  resurface(x0, z0, x1, z1, w) { this.line(x0, z0, x1, z1, w, WET, 1); }
  // Marks left by play before you saw it (a saved game, or warmups). k: how much, 0 to 1.
  seed(k) {
    for (let i = 0, n = Math.round(1500 * k); i < n; i++) {
      let x = (Math.random() + Math.random() - 1) * W, z = (Math.random() * 2 - 1) * (L - 2), a = Math.random() * 6.3;
      const turn = (Math.random() - 0.5) * 0.5;
      for (let j = 0; j < 7; j++) { const u = x + Math.sin(a) * 0.5, v = z + Math.cos(a) * 0.5; this.line(x, z, u, v, 0.075, CUT, 0.7); x = u; z = v; a += turn; }
    }
  }
  // Old marks wear away slowly, so a long period doesn't turn the ice gray.
  fade(dt) { if ((this.age = (this.age || 0) + dt) > 10) { this.age = 0; this.line(0, -L, 0, L, W * 4, NONE, 0.05); } }
  flush() {
    if (!this.n) return;
    const { gl, geo } = this, was = gl.getRenderTarget(), auto = gl.autoClear, sh = gl.shadowMap.autoUpdate, need = gl.shadowMap.needsUpdate;
    geo.setDrawRange(0, this.n * 6);
    for (const k of ["position", "color"]) { const a = geo.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4 * a.itemSize); a.needsUpdate = true; }
    gl.autoClear = false; gl.shadowMap.autoUpdate = gl.shadowMap.needsUpdate = false;
    gl.setRenderTarget(this.rt); gl.render(this.scene, this.camera); gl.setRenderTarget(was);
    gl.autoClear = auto; gl.shadowMap.autoUpdate = sh; gl.shadowMap.needsUpdate = need;
    this.n = 0;
  }
  // Fresh ice.
  wipe() {
    const { gl } = this, was = gl.getRenderTarget(), c = gl.getClearColor(new THREE.Color()), a = gl.getClearAlpha();
    this.n = 0; this.feet.clear();
    gl.setRenderTarget(this.rt); gl.setClearColor(0x000000, 1); gl.clear(true, false, false); gl.setRenderTarget(was); gl.setClearColor(c, a);
  }
  dispose() { this.rt.dispose(); this.geo.dispose(); this.mat.dispose(); }
}
const CUT = [1, 0, 0], SCRAPE = [0.7, 0.8, 0], SNOW = [0.2, 1, 0], WET = [0, 0, 1], NONE = [0, 0, 0];
