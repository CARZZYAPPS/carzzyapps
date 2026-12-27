// Offensive and defensive playbooks.
// Offense coordinates are [lat, depth] in yards relative to the ball:
//   lat > 0 is the offense's right (as seen from behind the offense), depth < 0 is the backfield.
// Defense coordinates use the same lat; depth > 0 is distance off the line into the defense's side.

export const OL_SLOTS = ["LT", "LG", "C", "RG", "RT"];
const LINE = -0.75;
const OLINE = { LT: [-3.2, LINE], LG: [-1.6, LINE], C: [0, LINE], RG: [1.6, LINE], RT: [3.2, LINE] };

// Which roster position and depth index fills each slot.
export const SLOT_PERSONNEL = {
  QB: ["QB", 0], RB: ["RB", 0], FB: ["RB", 1], WR1: ["WR", 0], WR2: ["WR", 1], WR3: ["WR", 2], WR4: ["WR", 3],
  TE1: ["TE", 0], TE2: ["TE", 1], LT: ["OL", 0], RT: ["OL", 1], C: ["OL", 2], LG: ["OL", 3], RG: ["OL", 4],
  LS: ["OL", 5], OL6: ["OL", 5], OL7: ["OL", 6], K: ["K", 0], P: ["P", 0], H: ["QB", 1],
  DE1: ["DL", 0], DE2: ["DL", 1], DT1: ["DL", 2], DT2: ["DL", 3], NT: ["DL", 4],
  LB1: ["LB", 0], LB2: ["LB", 1], LB3: ["LB", 2], LB4: ["LB", 3],
  CB1: ["CB", 0], CB2: ["CB", 1], NB: ["CB", 2], DB: ["CB", 3], FS: ["S", 0], SS: ["S", 1], S3: ["S", 2],
  KR1: ["RB", 1], KR2: ["WR", 2], PR: ["WR", 2],
};

export const FORMATIONS = {
  gun_spread: { name: "Shotgun Spread", slots: { ...OLINE, QB: [0, -5], RB: [1.4, -5], WR1: [-20, LINE], WR2: [20, -1.6], WR3: [-11, -1.6], WR4: [11, -1.6] } },
  gun_trips: { name: "Shotgun Trips", slots: { ...OLINE, QB: [0, -5], RB: [-1.4, -5], WR1: [-20, LINE], WR2: [20, LINE], WR3: [14, -1.6], TE1: [8.5, -1.6] } },
  singleback: { name: "Singleback Ace", slots: { ...OLINE, QB: [0, -1.3], RB: [0, -7], TE1: [4.8, LINE], WR1: [-20, LINE], WR2: [18, -1.6], WR3: [-11, -1.6] } },
  iform: { name: "I-Form Pro", slots: { ...OLINE, QB: [0, -1.3], FB: [0, -4.4], RB: [0, -7], TE1: [4.8, LINE], WR1: [-20, LINE], WR2: [18, -1.6] } },
  pistol: { name: "Pistol", slots: { ...OLINE, QB: [0, -4], RB: [0, -7], TE1: [-4.8, LINE], WR1: [-20, LINE], WR2: [20, -1.6], WR3: [11, -1.6] } },
  goalline: { name: "Goal Line", slots: { ...OLINE, QB: [0, -1.3], FB: [0, -4], RB: [0, -6.4], TE1: [4.8, LINE], TE2: [-4.8, LINE], WR1: [-13, LINE] } },
  victory: { name: "Victory", slots: { ...OLINE, QB: [0, -1.3], RB: [0, -6], FB: [-1.2, -4], TE1: [4.8, LINE], TE2: [-4.8, LINE], WR1: [-9, LINE] } },
  punt: { name: "Punt", slots: { ...OLINE, C: [0, LINE], P: [0, -14], FB: [0, -5.5], TE1: [4.8, LINE], TE2: [-4.8, LINE], WR1: [-21, LINE], WR2: [21, LINE] }, snapTo: "P" },
  fieldgoal: { name: "Field Goal", slots: { ...OLINE, K: [-1.2, -9.2], H: [0, -7], TE1: [4.8, LINE], TE2: [-4.8, LINE], OL6: [6.2, -1.1], OL7: [-6.2, -1.1] }, snapTo: "H" },
};

// Routes: points are [outward, depth] relative to the receiver's start, where outward > 0 heads to his sideline.
// brk = seconds until the route is "ready" for a read. end: what to do after the last point.
// How far from midfield (yards) a route may go: 2 yards inside the back of the end zone, so a receiver has room to stop.
export const ROUTE_END = 58;

export const ROUTES = {
  go: { pts: [[0.6, 7], [0.6, 60]], end: "continue", brk: 2.2, deep: true },
  fade: { pts: [[2, 5], [5, 60]], end: "continue", brk: 1.8, deep: true },
  seam: { pts: [[0, 6], [-0.6, 60]], end: "continue", brk: 1.9, deep: true },
  slant: { pts: [[0, 1.8], [-8, 8], [-22, 16]], end: "continue", brk: 0.6 },
  quickout: { pts: [[0, 4.5], [7, 4.2]], end: "continue", brk: 0.8, sideline: true },
  out: { pts: [[0, 10], [8, 9.5]], end: "continue", brk: 1.6, sideline: true },
  in: { pts: [[0, 12], [-14, 12]], end: "continue", brk: 1.7 },
  post: { pts: [[0, 11], [-9, 26], [-12, 60]], end: "continue", brk: 1.9, deep: true },
  corner: { pts: [[0, 11], [8, 22], [12, 40]], end: "continue", brk: 1.9, deep: true, sideline: true },
  curl: { pts: [[0, 12], [-1, 10]], end: "settle", brk: 1.7 },
  hitch: { pts: [[0, 6], [0, 5]], end: "settle", brk: 0.95 },
  comeback: { pts: [[0, 16], [3, 13]], end: "settle", brk: 2.2, sideline: true },
  drag: { pts: [[-1, 2], [-14, 3.5], [-40, 4.5]], end: "continue", brk: 1.1 },
  shallow: { pts: [[-1, 4], [-14, 6], [-40, 7]], end: "continue", brk: 1.3 },
  cross: { pts: [[0, 8], [-14, 14], [-40, 17]], end: "continue", brk: 1.9 },
  flat: { pts: [[4, 1.5], [12, 3.5], [24, 4]], end: "continue", brk: 0.8, sideline: true },
  swing: { pts: [[5, -1], [11, 1], [20, 3]], end: "continue", brk: 0.8, sideline: true },
  wheel: { pts: [[6, 0], [10, 4], [11, 60]], end: "continue", brk: 2.3, deep: true },
  stick: { pts: [[0, 6], [0.3, 5.5]], end: "settle", brk: 0.9 },
  bubble: { pts: [[3, -1.6], [6, -1.4]], end: "settle", brk: 0.25 },
  check: { pts: [[2.5, 2], [4, 4.5]], end: "settle", brk: 1.6 },
  dig: { pts: [[0, 15], [-14, 15]], end: "continue", brk: 2.0 },
};

export const ROUTE_LABELS = {
  go: "Go", fade: "Fade", seam: "Seam", slant: "Slant", quickout: "Quick Out", out: "Out", in: "In", post: "Post",
  corner: "Corner", curl: "Curl", hitch: "Hitch", comeback: "Comeback", drag: "Drag", shallow: "Shallow", cross: "Cross",
  flat: "Flat", swing: "Swing", wheel: "Wheel", stick: "Stick", bubble: "Bubble", check: "Check-down", dig: "Dig",
  block: "Block",
};

// Offensive plays. type: run | pass. tags guide the CPU play caller.
export const OFF_PLAYS = [
  // ---- Shotgun Spread
  { id: "four_verts", form: "gun_spread", name: "Four Verticals", type: "pass", tags: ["deep", "long"],
    pass: { drop: 5, prog: ["WR3", "WR4", "WR1", "WR2", "RB"] },
    as: { WR1: "go", WR2: "go", WR3: "seam", WR4: "seam", RB: { r: "check", d: -1 } } },
  { id: "mesh", form: "gun_spread", name: "Mesh", type: "pass", tags: ["short", "medium"],
    pass: { drop: 3, prog: ["WR3", "WR4", "RB", "WR1", "WR2"] },
    as: { WR1: "corner", WR2: "post", WR3: "drag", WR4: "shallow", RB: { r: "swing", d: 1 } } },
  { id: "slants", form: "gun_spread", name: "Slants", type: "pass", tags: ["quick", "short"],
    pass: { drop: 1, prog: ["WR1", "WR2", "WR3", "WR4"] },
    as: { WR1: "slant", WR2: "slant", WR3: "quickout", WR4: "quickout", RB: "block" } },
  { id: "smash", form: "gun_spread", name: "Smash", type: "pass", tags: ["medium", "sideline"],
    pass: { drop: 3, prog: ["WR3", "WR1", "WR4", "WR2", "RB"] },
    as: { WR1: "hitch", WR2: "hitch", WR3: "corner", WR4: "corner", RB: { r: "flat", d: 1 } } },
  { id: "hb_draw", form: "gun_spread", name: "HB Draw", type: "run", tags: ["run", "long"],
    run: { carrier: "RB", mesh: [0.7, -5.4], delay: 0.55, path: [[0.6, -2], [0.8, 3], [1, 10]], fakePass: true },
    as: {} },
  { id: "bubble_screen", form: "gun_spread", name: "Bubble Screen", type: "pass", tags: ["quick", "short", "screen"],
    pass: { drop: 0, prog: ["WR4", "WR3"], screen: true },
    as: { WR4: "bubble", WR2: "block", WR3: { r: "bubble" }, WR1: "block", RB: "block" } },

  // ---- Shotgun Trips
  { id: "flood", form: "gun_trips", name: "Trips Flood", type: "pass", tags: ["medium", "sideline"],
    pass: { drop: 5, prog: ["WR3", "TE1", "WR2", "WR1"] },
    as: { WR2: "go", WR3: "out", TE1: "flat", WR1: "post", RB: "block" } },
  { id: "y_cross", form: "gun_trips", name: "Y-Cross", type: "pass", tags: ["medium", "long"],
    pass: { drop: 5, prog: ["TE1", "WR3", "WR1", "RB", "WR2"] },
    as: { TE1: "cross", WR2: "go", WR3: "curl", WR1: "in", RB: { r: "check", d: 1 } } },
  { id: "stick", form: "gun_trips", name: "Stick", type: "pass", tags: ["quick", "short"],
    pass: { drop: 1, prog: ["TE1", "WR3", "WR1", "RB", "WR2"] },
    as: { TE1: "stick", WR3: "flat", WR2: "go", WR1: "slant", RB: { r: "swing", d: -1 } } },
  { id: "trips_zone", form: "gun_trips", name: "Inside Zone", type: "run", tags: ["run", "short"],
    run: { carrier: "RB", mesh: [-0.4, -4.6], path: [[0.4, -2.5], [1.2, 1], [1.6, 8]] },
    as: {} },
  { id: "qb_draw", form: "gun_trips", name: "QB Draw", type: "run", tags: ["run", "long"],
    run: { carrier: "QB", delay: 0.75, path: [[0, -5.4], [-0.6, -1], [-1, 8]], fakePass: true },
    as: { RB: "block" } },

  // ---- Singleback
  { id: "sb_zone", form: "singleback", name: "Inside Zone", type: "run", tags: ["run", "short", "clock"],
    run: { carrier: "RB", mesh: [0.5, -4.2], path: [[1, -2.5], [1.7, 1], [2, 8]] },
    as: {} },
  { id: "sb_stretch", form: "singleback", name: "Outside Stretch", type: "run", tags: ["run", "clock"],
    run: { carrier: "RB", mesh: [1.2, -4.8], path: [[4, -4.2], [7.5, -2], [9.5, 2], [10, 9]] },
    as: {} },
  { id: "sb_counter", form: "singleback", name: "Counter Trey", type: "run", tags: ["run", "clock"],
    run: { carrier: "RB", mesh: [0.6, -4.6], path: [[-1.2, -3.5], [-3.4, -0.6], [-4.2, 8]], pull: [{ slot: "RG", path: [[0.8, -2.2], [-3.4, -1.8], [-4.2, 1.5]] }] },
    as: {} },
  { id: "pa_boot", form: "singleback", name: "PA Boot Left", type: "pass", tags: ["medium", "playaction"],
    pass: { drop: 5, pa: true, boot: [-7, -6.5], prog: ["TE1", "WR3", "RB", "WR1", "WR2"] },
    as: { TE1: "cross", WR3: "corner", WR1: "comeback", WR2: "post", RB: { r: "flat", d: -1, delay: 0.9 } } },
  { id: "curl_flat", form: "singleback", name: "Curl Flat", type: "pass", tags: ["short", "medium"],
    pass: { drop: 3, prog: ["WR1", "WR3", "WR2", "TE1"] },
    as: { WR1: "curl", WR3: "flat", WR2: "curl", TE1: "flat", RB: "block" } },
  { id: "dagger", form: "singleback", name: "Dagger", type: "pass", tags: ["medium", "long"],
    pass: { drop: 5, prog: ["WR1", "TE1", "WR3", "WR2"] },
    as: { WR3: "seam", WR1: "dig", WR2: "go", TE1: "stick", RB: "block" } },

  // ---- I-Form
  { id: "power_o", form: "iform", name: "Power O", type: "run", tags: ["run", "short", "clock"],
    run: { carrier: "RB", mesh: [0.4, -4.6], path: [[1.6, -3.2], [3.6, -0.6], [3.9, 8]], lead: { slot: "FB", path: [[2.6, -2.2], [4, 0.6]] }, pull: [{ slot: "LG", path: [[-0.6, -2.2], [2.6, -2.2], [3.8, 0.8]] }] },
    as: {} },
  { id: "iso", form: "iform", name: "Iso", type: "run", tags: ["run", "short", "goal", "clock"],
    run: { carrier: "RB", mesh: [-0.3, -4.2], path: [[-0.8, -2], [-0.9, 1], [-1, 8]], lead: { slot: "FB", path: [[-0.8, -1.4], [-0.9, 1.5]] } },
    as: {} },
  { id: "toss", form: "iform", name: "Toss Sweep", type: "run", tags: ["run", "clock"],
    run: { carrier: "RB", toss: true, path: [[-4, -7], [-8.5, -5], [-11, -1], [-12, 8]], lead: { slot: "FB", path: [[-5.5, -3.5], [-9.5, -0.5], [-10.5, 2]] }, pull: [{ slot: "LT", path: [[-6, -2], [-9.5, 0.5]] }] },
    as: {} },
  { id: "pa_post", form: "iform", name: "PA Deep Post", type: "pass", tags: ["deep", "playaction", "long"],
    pass: { drop: 7, pa: true, prog: ["WR2", "TE1", "WR1"] },
    as: { WR2: "post", WR1: "dig", TE1: "seam", FB: "block", RB: { r: "flat", d: 1, delay: 1.0 } } },
  { id: "fb_dive", form: "iform", name: "FB Dive", type: "run", tags: ["run", "short", "goal"],
    run: { carrier: "FB", mesh: [0.35, -2.6], path: [[0.5, -1], [0.6, 6]] },
    as: { RB: "block" } },

  // ---- Pistol
  { id: "pistol_zone", form: "pistol", name: "Zone Read", type: "run", tags: ["run", "short", "clock"],
    run: { carrier: "RB", mesh: [0.6, -4.8], path: [[1.4, -2.5], [2, 1], [2.4, 8]] },
    as: {} },
  { id: "spacing", form: "pistol", name: "Spacing", type: "pass", tags: ["quick", "short"],
    pass: { drop: 1, prog: ["WR3", "WR2", "TE1", "WR1", "RB"] },
    as: { WR1: "hitch", WR3: "stick", WR2: "quickout", TE1: "flat", RB: { r: "check", d: 1 } } },
  { id: "pistol_pa_verts", form: "pistol", name: "PA Verticals", type: "pass", tags: ["deep", "playaction", "long"],
    pass: { drop: 5, pa: true, prog: ["WR3", "TE1", "WR1", "WR2"] },
    as: { WR1: "go", WR2: "go", WR3: "seam", TE1: "seam", RB: "block" } },
  { id: "shallow_cross", form: "pistol", name: "Shallow Cross", type: "pass", tags: ["short", "medium"],
    pass: { drop: 3, prog: ["WR3", "TE1", "WR1", "RB", "WR2"] },
    as: { WR3: "shallow", TE1: "drag", WR1: "dig", WR2: "go", RB: { r: "check", d: -1 } } },
  { id: "pistol_stretch", form: "pistol", name: "Stretch Left", type: "run", tags: ["run", "clock"],
    run: { carrier: "RB", mesh: [-1.2, -5.2], path: [[-4, -4.4], [-7.5, -2], [-9.5, 2], [-10, 9]] },
    as: {} },

  // ---- Goal line
  { id: "qb_sneak", form: "goalline", name: "QB Sneak", type: "run", tags: ["run", "short", "goal", "sneak"],
    run: { carrier: "QB", path: [[0.2, -0.4], [0.4, 4]] },
    as: { RB: "block", FB: "block" } },
  { id: "gl_dive", form: "goalline", name: "HB Dive", type: "run", tags: ["run", "short", "goal"],
    run: { carrier: "RB", mesh: [0.5, -3.6], path: [[1.4, -1.5], [1.7, 1], [1.8, 6]], lead: { slot: "FB", path: [[1.6, -1], [1.7, 1.5]] } },
    as: {} },
  { id: "gl_pa_flat", form: "goalline", name: "PA TE Flat", type: "pass", tags: ["short", "goal", "playaction"],
    pass: { drop: 3, pa: true, prog: ["TE1", "TE2", "WR1", "FB"] },
    as: { TE1: "flat", TE2: "drag", WR1: "fade", FB: { r: "flat", d: -1, delay: 0.6 }, RB: "block" } },
  { id: "gl_fade", form: "goalline", name: "Jumbo Fade", type: "pass", tags: ["goal"],
    pass: { drop: 3, prog: ["WR1", "TE1", "TE2"] },
    as: { WR1: "fade", TE1: "corner", TE2: "out", RB: "block", FB: "block" } },
  { id: "gl_toss", form: "goalline", name: "Power Toss", type: "run", tags: ["run", "goal"],
    run: { carrier: "RB", toss: true, path: [[3.5, -6.2], [7.5, -4], [9, -0.5], [9.5, 6]], lead: { slot: "FB", path: [[5, -2.5], [8.5, 0.5]] } },
    as: {} },

  // ---- Special / situational
  { id: "hail_mary", form: "gun_spread", name: "Hail Mary", type: "pass", tags: ["special", "hail"],
    pass: { drop: 7, prog: ["WR3", "WR1", "WR4", "WR2"], hail: true },
    as: { WR1: "go", WR2: "go", WR3: "seam", WR4: "seam", RB: "block" } },
  { id: "kneel", form: "victory", name: "QB Kneel", type: "kneel", tags: ["special"], as: {} },
  { id: "spike", form: "gun_spread", name: "Spike Ball", type: "spike", tags: ["special"], as: {} },
  { id: "punt", form: "punt", name: "Punt", type: "punt", tags: ["special"], as: {} },
  { id: "fg", form: "fieldgoal", name: "Field Goal", type: "fg", tags: ["special"], as: {} },

  // ---- Trick plays (unlocked by coach level)
  { id: "flea_flicker", form: "iform", name: "Flea Flicker", type: "pass", tags: ["deep", "trick"], unlock: 3,
    pass: { drop: 3, flea: true, prog: ["WR2", "TE1", "WR1"] },
    run: { carrier: "RB", mesh: [0.4, -4.4], path: [[0.6, -2.6]] },
    as: { WR2: "post", WR1: "go", TE1: "seam", FB: "block" } },
  { id: "wr_reverse", form: "singleback", name: "WR Reverse", type: "run", tags: ["trick", "run"], unlock: 5,
    run: { carrier: "RB", mesh: [-0.5, -4.4], path: [[-3.5, -5.5]], reverse: { slot: "WR2", path: [[12, -4], [2, -6.5], [-5, -5.8], [-10, -2], [-12, 6]] } },
    as: { WR2: "reverse" } },
  { id: "fake_punt", form: "punt", name: "Fake Punt Pass", type: "pass", tags: ["trick"], unlock: 7,
    pass: { drop: 0, prog: ["WR1", "WR2", "FB"] },
    as: { WR1: "go", WR2: "go", FB: { r: "flat", d: 1 } } },
];

export const OFF_PLAY_BY_ID = Object.fromEntries(OFF_PLAYS.map((p) => [p.id, p]));

export const OFF_GROUPS = [
  { id: "gun_spread", name: "Shotgun Spread" },
  { id: "gun_trips", name: "Shotgun Trips" },
  { id: "singleback", name: "Singleback" },
  { id: "iform", name: "I-Form" },
  { id: "pistol", name: "Pistol" },
  { id: "goalline", name: "Goal Line" },
  { id: "special", name: "Special" },
];

export function playsInGroup(group, coachLevel = 99) {
  if (group === "special") return OFF_PLAYS.filter((p) => p.tags.includes("special") || p.tags.includes("trick"));
  return OFF_PLAYS.filter((p) => p.form === group && !p.tags.includes("special") && !p.tags.includes("trick"));
}

// Plays an offense can audible to at the line: runs and passes from the formation it's already in.
export function audiblePlays(play) {
  const ok = (p) => p.type === "run" || p.type === "pass";
  return play && ok(play) ? OFF_PLAYS.filter((p) => p.form === play.form && p !== play && ok(p)) : [];
}

// ---- Defense
// Base alignments; CBs / nickel are moved over receivers at the snap.
const DL4 = { DE1: [-4.3, 1], DT1: [-1.1, 1], DT2: [1.1, 1], DE2: [4.3, 1] };
export const DEF_FORMATIONS = {
  "43": { name: "4-3", slots: { ...DL4, LB1: [-4, 4.6], LB2: [0, 5], LB3: [4, 4.6], CB1: [-18, 6], CB2: [18, 6], FS: [-5, 13], SS: [5, 11] } },
  "34": { name: "3-4", slots: { DE1: [-3, 1], DT1: [0, 1], DE2: [3, 1], LB1: [-6, 1.6], LB2: [-2, 5], LB3: [2, 5], LB4: [6, 1.6], CB1: [-18, 6], CB2: [18, 6], FS: [-5, 13], SS: [5, 11] },
    personnel: { DT1: ["DL", 2], LB4: ["LB", 3] } },
  nickel: { name: "Nickel", slots: { ...DL4, LB1: [-2.4, 5], LB2: [2.4, 5], CB1: [-18, 6], CB2: [18, 6], NB: [10, 5], FS: [-5, 13], SS: [5, 12] } },
  dime: { name: "Dime", slots: { ...DL4, LB2: [0, 6], CB1: [-18, 6], CB2: [18, 6], NB: [10, 5], DB: [-10, 5], FS: [-5, 14], SS: [5, 13] } },
  goalline: { name: "Goal Line", slots: { DE1: [-4.8, 1], DT1: [-2.2, 1], NT: [0, 1], DT2: [2.2, 1], DE2: [4.8, 1], LB1: [-3.5, 3.6], LB2: [0, 4], LB3: [3.5, 3.6], CB1: [-13, 3], CB2: [13, 3], SS: [0, 7] } },
  // special teams
  punt_ret: { name: "Punt Return", slots: { DE1: [-4.3, 1], DT1: [-1.1, 1], DT2: [1.1, 1], DE2: [4.3, 1], LB1: [-3, 4], LB2: [3, 4], CB1: [-19, 1.5], CB2: [19, 1.5], NB: [-17, 3], DB: [17, 3], PR: [0, 42] } },
  fg_block: { name: "FG Block", slots: { DE1: [-5.2, 1], DT1: [-2.2, 1], NT: [0, 1], DT2: [2.2, 1], DE2: [5.2, 1], LB1: [-3.6, 3], LB2: [0, 3.4], LB3: [3.6, 3], CB1: [-8, 2.4], CB2: [8, 2.4], SS: [0, 9] } },
};

// Zones in defense coordinates [lat, depth] with lateral/vertical radius.
export const ZONES = {
  deepL3: { c: [-15, 18], rx: 10, rz: 12, deep: true }, deepM3: { c: [0, 20], rx: 9, rz: 12, deep: true }, deepR3: { c: [15, 18], rx: 10, rz: 12, deep: true },
  deepL2: { c: [-12, 18], rx: 14, rz: 12, deep: true }, deepR2: { c: [12, 18], rx: 14, rz: 12, deep: true },
  deepL4o: { c: [-18, 16], rx: 8, rz: 12, deep: true }, deepL4i: { c: [-6, 17], rx: 7, rz: 12, deep: true },
  deepR4i: { c: [6, 17], rx: 7, rz: 12, deep: true }, deepR4o: { c: [18, 16], rx: 8, rz: 12, deep: true },
  deepM: { c: [0, 20], rx: 14, rz: 14, deep: true },
  flatL: { c: [-17, 5], rx: 7, rz: 6 }, flatR: { c: [17, 5], rx: 7, rz: 6 },
  curlL: { c: [-12, 9], rx: 6, rz: 6 }, curlR: { c: [12, 9], rx: 6, rz: 6 },
  hookL: { c: [-6, 9], rx: 6, rz: 6 }, hookR: { c: [6, 9], rx: 6, rz: 6 },
  mid: { c: [0, 10], rx: 6, rz: 6 },
};

const UNDER = {
  1: ["mid"], 2: ["hookL", "hookR"], 3: ["hookL", "mid", "hookR"], 4: ["flatL", "hookL", "hookR", "flatR"],
  5: ["flatL", "hookL", "mid", "hookR", "flatR"], 6: ["flatL", "curlL", "hookL", "hookR", "curlR", "flatR"],
  7: ["flatL", "curlL", "hookL", "mid", "hookR", "curlR", "flatR"],
};
export function underneathZones(n) { return UNDER[Math.max(1, Math.min(7, n))] || []; }

export const COVERAGES = {
  cover0: { name: "Cover 0", man: true, deep: [] },
  cover1: { name: "Cover 1", man: true, deep: ["deepM"] },
  cover2: { name: "Cover 2", man: false, deep: ["deepL2", "deepR2"] },
  cover2man: { name: "2 Man Under", man: true, deep: ["deepL2", "deepR2"] },
  cover3: { name: "Cover 3", man: false, deep: ["deepL3", "deepM3", "deepR3"] },
  cover4: { name: "Cover 4", man: false, deep: ["deepL4o", "deepL4i", "deepR4i", "deepR4o"] },
};

export const DEF_PLAYS = [
  { id: "43_c2", form: "43", name: "Cover 2", cov: "cover2", blitz: [], tags: ["base", "pass"] },
  { id: "43_c3", form: "43", name: "Cover 3", cov: "cover3", blitz: [], tags: ["base", "run", "pass"] },
  { id: "43_c1", form: "43", name: "Cover 1 Robber", cov: "cover1", blitz: [], tags: ["base", "man"] },
  { id: "43_mike", form: "43", name: "Mike Blitz", cov: "cover1", blitz: ["LB2"], tags: ["blitz", "run"] },
  { id: "43_c4", form: "43", name: "Cover 4", cov: "cover4", blitz: [], tags: ["base", "deep"] },
  { id: "43_stuff", form: "43", name: "Run Stuff", cov: "cover3", blitz: ["LB1", "LB3"], aggressive: true, tags: ["run", "short", "blitz"] },

  { id: "34_c3", form: "34", name: "Cover 3 Sky", cov: "cover3", blitz: [], tags: ["base", "run"] },
  { id: "34_c2", form: "34", name: "Cover 2", cov: "cover2", blitz: [], tags: ["base", "pass"] },
  { id: "34_olb", form: "34", name: "OLB Fire", cov: "cover1", blitz: ["LB1", "LB4"], tags: ["blitz", "pass"] },
  { id: "34_ilb", form: "34", name: "Inside Twist", cov: "cover3", blitz: ["LB2"], tags: ["blitz", "run"] },
  { id: "34_c4", form: "34", name: "Quarters", cov: "cover4", blitz: [], tags: ["base", "deep"] },

  { id: "nk_c2m", form: "nickel", name: "2 Man Under", cov: "cover2man", blitz: [], tags: ["pass", "long"] },
  { id: "nk_c3", form: "nickel", name: "Cover 3", cov: "cover3", blitz: [], tags: ["pass"] },
  { id: "nk_blitz", form: "nickel", name: "Nickel Blitz", cov: "cover1", blitz: ["NB"], tags: ["blitz", "pass"] },
  { id: "nk_c4", form: "nickel", name: "Cover 4", cov: "cover4", blitz: [], tags: ["pass", "deep", "long"] },
  { id: "nk_zero", form: "nickel", name: "Cover 0 Blitz", cov: "cover0", blitz: ["LB1", "LB2", "SS"], tags: ["blitz", "allout"] },

  { id: "dm_c4", form: "dime", name: "Cover 4 Prevent", cov: "cover4", blitz: [], prevent: true, tags: ["long", "deep", "prevent"] },
  { id: "dm_c2", form: "dime", name: "Cover 2 Sink", cov: "cover2", blitz: [], tags: ["long", "pass"] },
  { id: "dm_blitz", form: "dime", name: "Dime Fire", cov: "cover1", blitz: ["DB", "LB2"], tags: ["blitz", "long"] },
  { id: "dm_c3", form: "dime", name: "Cover 3 Buzz", cov: "cover3", blitz: [], tags: ["long", "pass"] },

  { id: "gl_man", form: "goalline", name: "GL Man", cov: "cover0", blitz: ["LB1", "LB3"], aggressive: true, tags: ["goal", "short", "run"] },
  { id: "gl_zone", form: "goalline", name: "GL Zone", cov: "cover3", blitz: [], aggressive: true, tags: ["goal", "short"] },
  { id: "gl_plug", form: "goalline", name: "Plug the Gaps", cov: "cover1", blitz: ["LB1", "LB2", "LB3"], aggressive: true, tags: ["goal", "short", "run", "blitz"] },
];
export const DEF_PLAY_BY_ID = Object.fromEntries(DEF_PLAYS.map((p) => [p.id, p]));

export const DEF_GROUPS = [
  { id: "43", name: "4-3" }, { id: "34", name: "3-4" }, { id: "nickel", name: "Nickel" },
  { id: "dime", name: "Dime" }, { id: "goalline", name: "Goal Line" },
];

export function defPlaysInGroup(group) { return DEF_PLAYS.filter((p) => p.form === group); }

export function defPersonnel(form, slot) {
  const f = DEF_FORMATIONS[form];
  if (f.personnel && f.personnel[slot]) return f.personnel[slot];
  return SLOT_PERSONNEL[slot];
}
