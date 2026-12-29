// Small math helpers and repeatable random numbers.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mod = (v, n) => ((v % n) + n) % n;
// The shortest way from angle a to angle b.
export const turn = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
// Moves v toward t by at most step.
export const toward = (v, t, step) => (v < t ? Math.min(t, v + step) : Math.max(t, v - step));

// mulberry32
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.int = (lo, hi) => Math.floor(next.range(lo, hi + 1));
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.chance = (p) => next() < p;
  return next;
}

// Smooth value noise, about -1 to 1.
export function makeNoise(seed) {
  const r = rng(seed), size = 256, table = Float32Array.from({ length: size * size }, () => r() * 2 - 1);
  const at = (x, y) => table[(y & 255) * size + (x & 255)];
  const one = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return lerp(lerp(at(xi, yi), at(xi + 1, yi), u), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
  };
  return (x, y, octaves = 3) => {
    let sum = 0, amp = 1, total = 0;
    for (let o = 0; o < octaves; o++) { sum += one(x, y) * amp; total += amp; amp *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; }
    return sum / total;
  };
}
