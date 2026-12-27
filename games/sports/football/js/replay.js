// Instant replays: which plays earn one, which moments of the play it shows, and the picture between two
// recorded moments. main.js records the play and runs the replay; the camera angles are in renderer.js (SHOTS).
const FPS = 60; // recorded moments per second (one for every step of the game)
const SLOW = 0.35;

// Is the play that just ended (a "call" event, see callOf in engine/match.js) worth another look?
// Either team's: a big play against you counts too. late: the last two minutes of a half, or overtime.
export function goodPlay(e, late = false) {
  if (e.penOk) return ""; // it was called back
  if (e.kind === "td") return "td";
  if (e.pat) return "";
  if (e.kind === "safety") return "safety";
  if (e.blocked) return "blocked";
  if (e.play === "fg") return e.kind === "fg_good" && (e.dist >= 45 || late) ? "fg" : "";
  if (e.play !== "scrimmage") {
    if (e.team === e.off) return e.kind === "tackle" || e.kind === "oob" || e.kind === "recovered" ? "fumble" : ""; // the kicking team got it back
    return e.ret >= (e.play === "punt" ? 20 : 35) ? "run" : "";
  }
  if (e.int) return "int";
  if (e.fum) return "fumble";
  if (e.sack) return "sack";
  if (e.downs) return "stop";
  if (e.team !== e.off || e.two) return "";
  return e.yds >= (e.pass ? 20 : 12) || (e.first && e.down === 4) ? (e.pass ? "catch" : "run") : "";
}

// The parts to show: [{ from, to, keys, who, dir, side, shot }]. Frames carry the names of what happened then
// (marks). fwd: which way the offense was going. last: the angle used last time, so it isn't the same one again.
export function clipsFor(frames, what, fwd, last) {
  const n = frames.length, find = (...names) => { for (let i = n - 1; i >= 0; i--) if (frames[i].marks?.some((m) => names.includes(m))) return i; return -1; };
  const over = find("whistle"), end = over < 0 ? n - 1 : over;
  // key moments, each with how long before it the clip starts (seconds)
  const keys = [], add = (at, lead = 1.5) => { if (at >= 0) keys.push({ at, lead }); };
  // the best part of a run: the last tackle he broke, or about the middle of it
  const run = () => { const b = find("broken"), c = Math.max(0, find("carry", "catch")); add(b > c ? b : Math.round((c + end) / 2)); };
  const caught = find("catch"), taken = find("int"), loose = find("fumble");
  if (what === "td") { add(Math.max(taken, loose, caught, find("blocked"))); add(end, 1.8); if (keys.length < 2) run(); }
  else if (what === "catch") { add(caught); if (end - caught > 2.5 * FPS) run(); }
  else if (what === "run") run();
  else if (what === "int") add(taken);
  else if (what === "fumble") add(loose >= 0 ? loose : end);
  else if (what === "blocked") add(find("blocked"));
  else if (what === "stop") add(find("deflect") >= 0 ? find("deflect") : end);
  else if (what === "fg") { const k = find("kick"), good = find("fg"); add(good, k >= 0 ? (good - k) / FPS + 0.6 : 2); }
  if (!keys.length) add(end, 1.8);
  keys.sort((a, b) => a.at - b.at);
  const clips = [];
  for (const k of keys) {
    const from = Math.max(0, Math.round(k.at - k.lead * FPS)), to = Math.min(n - 1, Math.round(k.at + 0.9 * FPS)), c = clips[clips.length - 1];
    if (c && from < c.to + 0.5 * FPS) { c.to = Math.max(c.to, to); c.keys.push(k.at); }
    else clips.push({ from, to, keys: [k.at] });
  }
  for (const c of clips) {
    const k = c.keys[0], ball = (i) => frames[Math.max(0, Math.min(n - 1, i))].ball;
    // a pass: watch the man it ends up with, not the ball on its way
    c.who = -1;
    const pass = ball(k - 6);
    if (what !== "fg" && what !== "blocked" && pass.st === "air" && pass.pass?.kind === "pass") {
      const b = ball(k), near = frames[k].bodies.filter((o) => o.rp).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
      c.who = (ball(k + 2).holder || near)?.idx ?? -1;
    }
    const dz = ball(c.to).z - ball(k - 20).z;
    // a sack is seen from behind the quarterback, with the rush coming at him
    const pocket = what === "sack" || what === "fumble" || what === "blocked";
    c.dir = pocket || Math.abs(dz) < 1 ? fwd : Math.sign(dz);
    c.side = ball(k).x > 0 ? -1 : 1;
    const shots = what === "fg" ? ["kick"] : ["low", "front", "chase"].filter((s) => s !== last && !(pocket && s === "front"));
    last = c.shot = shots[Math.floor(Math.random() * shots.length)];
  }
  return clips;
}

// How fast to play it: full speed, slowing down around the key moments.
export function speedAt(keys, f) {
  let s = 1;
  for (const k of keys) {
    const d = (f - k) / FPS, away = Math.max(-0.4 - d, d - 0.3, 0); // seconds outside the slow part
    s = Math.min(s, SLOW + (1 - SLOW) * Math.min(1, away / 0.25));
  }
  return s;
}

// The picture k (0 to 1) of the way from one recorded moment to the next, so slow motion is smooth.
export function between(a, b, k) {
  if (!b || k <= 0) return a;
  const mix = (o, p) => {
    if (Math.hypot(p.x - o.x, p.z - o.z) > 3) return { ...o };
    return { ...o, x: o.x + (p.x - o.x) * k, y: o.y + (p.y - o.y) * k, z: o.z + (p.z - o.z) * k };
  };
  const bodies = a.bodies.map((o, i) => {
    const p = b.bodies[i];
    if (!p || p.rp !== o.rp) return o;
    const turn = Math.atan2(Math.sin(p.face - o.face), Math.cos(p.face - o.face));
    return { ...mix(o, p), face: o.face + turn * k };
  });
  return { bodies, clock: a.clock, ball: { ...mix(a.ball, b.ball), holder: a.ball.holder ? bodies[a.ball.holder.idx] : null } };
}
