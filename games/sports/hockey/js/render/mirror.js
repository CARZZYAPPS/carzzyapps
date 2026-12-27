// The ice is a dull mirror: players, boards, nets and lamps are drawn again upside down, small, and blurred into it.
import * as THREE from "three";

const LAYER = 1;          // what shows in the ice (the lights are on it too, or it would all be black)

export class Mirror {
  constructor(gl, ice, strength = 1) {
    this.gl = gl; this.ice = ice;
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.camera = new THREE.PerspectiveCamera(); this.camera.layers.set(LAYER);
    this.size = new THREE.Vector2(); this.pos = new THREE.Vector3(); this.at = new THREE.Vector3();
    this.u = { tMirror: { value: this.rt.texture }, uMirror: { value: 0 }, uScreen: { value: new THREE.Vector2(1, 1) } };
    this.strength = strength;
    ice.material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D tMirror; uniform float uMirror; uniform vec2 uScreen;")
        .replace("#include <opaque_fragment>", `
if (uMirror > 0.0) {
  vec2 at = gl_FragCoord.xy / uScreen; at.x = 1.0 - at.x;
  float look = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), fres = 0.16 + 0.5 * pow(1.0 - look, 3.0);
  // the ice is scratched, so what's in it is smeared, up and down most of all
  vec4 m = texture2D(tMirror, at, 0.6) * 0.34;
  m += (texture2D(tMirror, at + vec2(0.0, 0.006), 1.4) + texture2D(tMirror, at - vec2(0.0, 0.006), 1.4)) * 0.2;
  m += (texture2D(tMirror, at + vec2(0.001, 0.015), 2.2) + texture2D(tMirror, at - vec2(0.001, 0.015), 2.2)) * 0.13;
  outgoingLight = outgoingLight * (1.0 - fres * m.a * uMirror) + min(m.rgb, vec3(2.2)) * fres * uMirror;
}
#include <opaque_fragment>`);
    };
  }
  show(...list) { for (const o of list) o.traverse((q) => q.layers.enable(LAYER)); }
  // Draws the mirrored picture for this camera. on: false leaves the ice plain (when the computer is struggling).
  draw(scene, camera, on = true) {
    this.u.uMirror.value = on ? this.strength : 0;
    if (!on) return;
    const { gl, rt } = this, c = this.camera, s = gl.getDrawingBufferSize(this.size), w = Math.max(8, Math.round(s.x / 2)), h = Math.max(8, Math.round(s.y / 2));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    this.u.uScreen.value.copy(s);
    // seen from as far below the ice as the camera is above it. That flips left and right, which the shader undoes.
    camera.updateMatrixWorld();
    c.position.copy(camera.position); c.position.y *= -1;
    camera.getWorldDirection(this.at); this.at.y *= -1; this.at.add(c.position);
    c.up.set(0, -1, 0); c.lookAt(this.at); c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    const bg = scene.background, auto = gl.shadowMap.autoUpdate, need = gl.shadowMap.needsUpdate;
    scene.background = null; gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = false;
    gl.setRenderTarget(rt); gl.setClearColor(0x000000, 0); gl.clear(); gl.render(scene, c); gl.setRenderTarget(null);
    scene.background = bg; gl.shadowMap.autoUpdate = auto; gl.shadowMap.needsUpdate = need;
  }
  dispose() { this.rt.dispose(); }
}
