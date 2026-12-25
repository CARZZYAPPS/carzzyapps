// Background removal for uploaded team logos, done in the browser.
//
// Logos usually sit on a plain background, so this finds the most common color
// along the picture's edges and clears every pixel of about that color that's
// connected to the edges (like a magic wand from each side). With `inside`, the
// same color is cleared everywhere, which also empties gaps inside letters and
// shapes. Pixels just outside the tolerance fade out so edges stay smooth.

// Picture data to work on: the opaque border color is found once.
export function prepareImage(canvas) {
  const w = canvas.width, hgt = canvas.height;
  const src = canvas.getContext("2d").getImageData(0, 0, w, hgt);
  return { w, hgt, src, bg: borderColor(src.data, w, hgt) };
}

// The most common opaque color along the edges, or null if the edges are
// already transparent.
function borderColor(d, w, hgt) {
  const counts = new Map();
  const add = (x, y) => {
    const i = (y * w + x) * 4;
    if (d[i + 3] < 128) return;
    const key = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    const c = counts.get(key);
    if (c) { c.n++; c.r += d[i]; c.g += d[i + 1]; c.b += d[i + 2]; } else counts.set(key, { n: 1, r: d[i], g: d[i + 1], b: d[i + 2] });
  };
  for (let x = 0; x < w; x++) { add(x, 0); add(x, hgt - 1); }
  for (let y = 1; y < hgt - 1; y++) { add(0, y); add(w - 1, y); }
  let best = null;
  for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  return best ? [best.r / best.n, best.g / best.n, best.b / best.n] : null;
}

// A canvas of the picture with its background cleared. strength: 0 to 100.
// Returns null if no background color was found.
export function removeBackground(prep, strength = 40, inside = false) {
  const { w, hgt, src, bg } = prep;
  if (!bg) return null;
  const n = w * hgt;
  const s = src.data;
  const out = new ImageData(new Uint8ClampedArray(s), w, hgt);
  const d = out.data;
  const tol = 12 + strength * 1.4;
  const feather = 10 + tol * 0.5;
  const dist = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const dr = s[i] - bg[0], dg = s[i + 1] - bg[1], db = s[i + 2] - bg[2];
    dist[p] = Math.sqrt(dr * dr + dg * dg + db * db);
  }
  const passable = (p) => dist[p] <= tol || s[p * 4 + 3] < 128;
  // 1 = cleared
  const gone = new Uint8Array(n);
  if (inside) {
    for (let p = 0; p < n; p++) if (passable(p)) gone[p] = 1;
  } else {
    const queue = new Int32Array(n);
    let head = 0, tail = 0;
    const seed = (p) => { if (!gone[p] && passable(p)) { gone[p] = 1; queue[tail++] = p; } };
    for (let x = 0; x < w; x++) { seed(x); seed((hgt - 1) * w + x); }
    for (let y = 0; y < hgt; y++) { seed(y * w); seed(y * w + w - 1); }
    while (head < tail) {
      const p = queue[head++], x = p % w;
      if (x > 0) seed(p - 1);
      if (x < w - 1) seed(p + 1);
      if (p >= w) seed(p - w);
      if (p < n - w) seed(p + w);
    }
  }
  for (let p = 0; p < n; p++) {
    if (gone[p]) { d[p * 4 + 3] = 0; continue; }
    // soften pixels next to a cleared one that are close to the background color
    if (dist[p] >= tol + feather) continue;
    const x = p % w;
    const near = (x > 0 && gone[p - 1]) || (x < w - 1 && gone[p + 1]) || (p >= w && gone[p - w]) || (p < n - w && gone[p + w]);
    if (near) d[p * 4 + 3] = Math.round(s[p * 4 + 3] * Math.max(0, (dist[p] - tol) / feather));
  }
  const c = document.createElement("canvas");
  c.width = w; c.height = hgt;
  c.getContext("2d").putImageData(out, 0, 0);
  return c;
}
