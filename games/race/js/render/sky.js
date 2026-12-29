// The sky, and what shines from it: also used to light everything and for reflections.
import * as THREE from "three";

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 top, mid, low, sunColor, sunDir, haze;
uniform float sunSize, stars, clouds, aurora, nebula, time;
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 c = mix(mid, top, pow(clamp(y, 0., 1.), .52));
  c = mix(c, low, smoothstep(0., -.25, y));
  float s = max(dot(d, sunDir), 0.);
  c += sunColor * (pow(s, 10.) * .22 + pow(s, 90.) * .35);
  c += sunColor * smoothstep(1. - sunSize, 1. - sunSize * .72, s) * 5.;
  if (nebula > 0.) {
    float n = fbm(d * 2.2 + 3.), m = fbm(d * 3.1 + 11. + n);
    c += nebula * (vec3(.42, .08, .6) * pow(n, 3.) * 2.4 + vec3(.05, .3, .75) * pow(m, 4.) * 3.4 + vec3(.9, .25, .3) * pow(max(n * m * 2.1 - .35, 0.), 2.) * 2.6);
  }
  if (clouds > 0. && y > .01) {
    vec2 q = d.xz / (y + .16);
    float n = fbm(vec3(q * 1.5 + time * .006, 1.3)), k = smoothstep(.5, .78, n) * smoothstep(.02, .22, y);
    c = mix(c, mix(haze, vec3(1.), .6) * (.86 + .3 * n), k * clouds);
  }
  if (aurora > 0. && y > 0.) {
    vec2 q = d.xz / (y + .3);
    float w = sin(q.x * 2.4 + noise(vec3(q * 1.3, time * .06)) * 4.2 + time * .05), b = pow(1. - abs(w), 5.) * (.45 + .55 * noise(vec3(q.x * 9., q.y * 2., time * .25)));
    c += aurora * b * smoothstep(.04, .3, y) * smoothstep(1., .35, y) * mix(vec3(.08, .95, .5), vec3(.5, .2, .95), smoothstep(.15, .6, y));
  }
  if (stars > 0.) {
    vec3 g = floor(d * 190.); float h = hash(g);
    float r = length(fract(d * 190.) - .5);
    c += stars * smoothstep(.0045, 0., 1. - h) * smoothstep(.5, .05, r) * (.6 + 2.2 * hash(g + 5.)) * smoothstep(-.05, .2, y + nebula);
  }
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeSky(o) {
  const C = (v) => new THREE.Color(v), mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: "varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }",
    fragmentShader: FRAG,
    uniforms: {
      top: { value: C(o.top) }, mid: { value: C(o.mid) }, low: { value: C(o.low) }, haze: { value: C(o.mid) }, sunColor: { value: C(o.sunColor || "#fff").multiplyScalar(o.sunGlow ?? 1) }, sunDir: { value: new THREE.Vector3(...o.sun).normalize() },
      sunSize: { value: o.sunSize ?? 0.0012 }, stars: { value: o.stars || 0 }, clouds: { value: o.clouds || 0 }, aurora: { value: o.aurora || 0 }, nebula: { value: o.nebula || 0 }, time: { value: 0 },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 40, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

// Reflections and soft light for a map, from its sky over a patch of ground.
export function skyLight(renderer, sky, ground) {
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(sky.geometry, sky.material), floor = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: ground }));
  floor.position.y = -4;
  scene.add(mesh, floor);
  const gen = new THREE.PMREMGenerator(renderer), map = gen.fromScene(scene, 0.02, 0.5, 200);
  gen.dispose(); floor.geometry.dispose(); floor.material.dispose();
  return map;
}
