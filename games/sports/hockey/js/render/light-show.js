// The lights in the opening scene: the arena goes dark, and spotlights in a team's colors sweep the ice.
// They're drawn as light rather than being lamps, because adding a lamp makes everything slow for a moment.
import * as THREE from "three";
import { RINK } from "../engine/data.js";
import { glowTexture } from "./rink.js";

const TOP = 23, N = 7, DOWN = new THREE.Vector3(0, -1, 0), v = new THREE.Vector3();

// The round side of a cone turned away from the camera is its edge: that's where it fades.
const BEAM_V = "varying float down; varying float edge; void main() { down = -position.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(mat3(modelViewMatrix) * vec3(position.x, 0.0, position.z)); vec3 a = normalize(mat3(modelViewMatrix) * vec3(0.0, 1.0, 0.0)), e = normalize(p.xyz); e = normalize(e - a * dot(e, a)); edge = abs(dot(n, e)); gl_Position = projectionMatrix * p; }";
const BEAM_F = "uniform vec3 color; uniform float bright; varying float down; varying float edge; void main() { gl_FragColor = vec4(color * bright * edge * edge * (1.0 - 0.9 * down), 1.0); }";

export class LightShow {
  constructor(root) {
    // a beam: a cone from the roof, with soft edges, bright at the lamp and nearly gone by the time it's at the ice
    const g = new THREE.CylinderGeometry(0.16, 2.1, 1, 28, 1, true).translate(0, -0.5, 0);
    const pool = new THREE.PlaneGeometry(8.4, 8.4).rotateX(-Math.PI / 2), add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
    this.group = new THREE.Group(); this.group.visible = false; root.add(this.group);
    this.beams = Array.from({ length: N }, (_, i) => {
      const beam = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide, vertexShader: BEAM_V, fragmentShader: BEAM_F, uniforms: { color: { value: new THREE.Color() }, bright: { value: 0 } } })), spot = new THREE.Mesh(pool, new THREE.MeshBasicMaterial({ ...add, map: glowTexture() }));
      beam.position.set((i % 2 ? 1 : -1) * (i ? 8 : 0), TOP, i ? (Math.ceil(i / 2) - 2) * RINK.L * 0.55 : 0);
      beam.renderOrder = 7; spot.renderOrder = 1; beam.frustumCulled = false;
      this.group.add(beam, spot);
      return { beam, spot };
    });
  }
  // at: where the first one points ({ x, z }), or null for all of them to sweep. teams: whose colors.
  update(time, k, at, teams) {
    this.group.visible = k > 0.01;
    if (!this.group.visible) return;
    this.beams.forEach(({ beam, spot }, i) => {
      const lead = at && !i, T = teams[i % teams.length], a = time * (0.55 + i * 0.07) + i * 1.9;
      const x = lead ? at.x : Math.sin(a) * (RINK.W - 4), z = lead ? at.z : (at ? at.z * 0.7 : 0) + Math.cos(a * 0.8 + i) * RINK.L * (at ? 0.4 : 0.75);
      if (lead) { beam.position.x = at.x * 0.4; beam.position.z = at.z * 0.55; }
      v.set(x, 0, Math.max(-RINK.L + 2, Math.min(RINK.L - 2, z))).sub(beam.position);
      const len = v.length();
      beam.scale.set(1, len, 1); beam.quaternion.setFromUnitVectors(DOWN, v.divideScalar(len));
      spot.position.set(beam.position.x + v.x * len, 0.02, beam.position.z + v.z * len);
      // dark colors make no light: brighten them
      const c = spot.material.color.set(lead ? "#fff4e0" : i % 3 === 2 ? T.secondary : T.primary), { h, s, l } = c.getHSL({});
      c.setHSL(h, s, Math.max(0.5, l));
      const B = beam.material.uniforms;
      B.color.value.copy(c); B.bright.value = (lead ? 0.3 : 0.5) * k; spot.material.opacity = (lead ? 0.6 : 0.5) * k;
    });
  }
}
