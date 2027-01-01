// Everything there is to buy and win: cars, upgrades, paint, maps, difficulties and prizes.
// Saves go by the ids here, so never change one.

// While the game is being tested, every car and map can be used without buying it. Coins, prices and what each player has really
// bought are kept as they are, so turning this off puts everything back.
export const ALL_FREE = true;

// ---------- Cars ----------
// Stats are points from 0 to 100; physOf in physics.js turns them into speeds and forces.
// up: what the first level of an upgrade costs on this car (later levels cost UPGRADE_STEPS times that).
export const CARS = [
  { id: "pebble", name: "Pebble", kind: "City hatchback", price: 0, up: 120, stats: { speed: 20, accel: 26, grip: 30, nitro: 20 }, paint: "teal",
    blurb: "Small, honest and paid for. Everyone starts somewhere." },
  { id: "dusty", name: "Dusty", kind: "Pickup truck", price: 2400, up: 220, stats: { speed: 31, accel: 38, grip: 30, nitro: 42 }, paint: "orange",
    blurb: "Pulls hard out of corners and carries a big tank of nitro." },
  { id: "comet", name: "Comet", kind: "Sports coupe", price: 7500, up: 400, stats: { speed: 43, accel: 41, grip: 52, nitro: 34 }, paint: "red",
    blurb: "Light and sure-footed. It goes exactly where you point it." },
  { id: "brawler", name: "Brawler", kind: "Muscle car", price: 15000, up: 650, stats: { speed: 60, accel: 60, grip: 40, nitro: 50 }, paint: "yellow",
    blurb: "All engine. Fast on the straights, a handful in the corners." },
  { id: "zephyr", name: "Zephyr", kind: "Roadster", price: 28000, up: 950, stats: { speed: 62, accel: 63, grip: 74, nitro: 54 }, paint: "blue",
    blurb: "Open top, low and glued to the road." },
  { id: "phantom", name: "Phantom", kind: "Supercar", price: 50000, up: 1400, stats: { speed: 80, accel: 75, grip: 72, nitro: 68 }, paint: "purple",
    blurb: "Mid-engined and very, very fast." },
  { id: "vortex", name: "Vortex", kind: "Open-wheel racer", price: 85000, up: 2000, stats: { speed: 85, accel: 86, grip: 88, nitro: 72 }, paint: "white",
    blurb: "Built for one thing. Nothing on the road keeps up with it." },
];
export const carById = (id) => CARS.find((c) => c.id === id) || CARS[0];

export const STATS = [
  { id: "speed", name: "Top speed" },
  { id: "accel", name: "Acceleration" },
  { id: "grip", name: "Handling" },
  { id: "nitro", name: "Nitro" },
];

// ---------- Upgrades ----------
export const UPGRADES = [
  { id: "engine", stat: "speed", name: "Engine", desc: "Raises your top speed" },
  { id: "turbo", stat: "accel", name: "Turbo", desc: "Gets you up to speed sooner" },
  { id: "tires", stat: "grip", name: "Tires", desc: "Takes corners faster" },
  { id: "tank", stat: "nitro", name: "Nitro tank", desc: "Makes nitro last longer" },
];
export const UPGRADE_STEPS = [1, 1.6, 2.4, 3.4, 4.8];
export const MAX_LEVEL = UPGRADE_STEPS.length;
export const POINTS_PER_LEVEL = 3;
export const upgradeCost = (car, level) => (level >= MAX_LEVEL ? null : Math.round(car.up * UPGRADE_STEPS[level] / 10) * 10);

// A car's stats with its upgrades.
export function statsOf(car, up = {}) {
  const out = { ...car.stats };
  for (const u of UPGRADES) out[u.stat] = Math.min(100, out[u.stat] + (up[u.id] || 0) * POINTS_PER_LEVEL);
  return out;
}
// One number for how fast a car is, to compare with a map's rivals.
export const ratingOf = (s) => Math.round(s.speed * 0.34 + s.accel * 0.26 + s.grip * 0.28 + s.nitro * 0.12);

// ---------- Paint (free) ----------
export const PAINTS = [
  { id: "teal", name: "Teal", color: "#00b8a0" },
  { id: "red", name: "Red", color: "#d3121f" },
  { id: "orange", name: "Orange", color: "#f0640a" },
  { id: "yellow", name: "Yellow", color: "#f5b800" },
  { id: "green", name: "Green", color: "#1f8f3a" },
  { id: "blue", name: "Blue", color: "#0f56d6" },
  { id: "purple", name: "Purple", color: "#5b21b6" },
  { id: "pink", name: "Pink", color: "#e83e8c" },
  { id: "white", name: "White", color: "#e9edf2" },
  { id: "black", name: "Black", color: "#15181d" },
];

// ---------- Style ----------
// Only looks, for coins. level: the driver level it takes. gift: can't be bought. shine: how a finish differs from plain paint.
export const FINISHES = [
  { id: "candy", name: "Candy red", color: "#b0040f", price: 12000, shine: { metalness: 0.75, roughness: 0.22 } },
  { id: "midnight", name: "Midnight", color: "#101d66", price: 15000, shine: { metalness: 0.85, roughness: 0.24 } },
  { id: "pearl", name: "Pearl", color: "#efe9f7", price: 22000, shine: { iridescence: 1, iridescenceIOR: 1.6, metalness: 0.15 } },
  { id: "chrome", name: "Chrome", color: "#eef2f6", price: 45000, level: 15, shine: { metalness: 1, roughness: 0.06 } },
  { id: "gold", name: "Solid gold", color: "#ffb21f", price: 80000, level: 25, shine: { metalness: 1, roughness: 0.16 } },
  { id: "prism", name: "Prism", color: "#ff4fa0", price: 160000, level: 50, shift: true, shine: { metalness: 0.7, roughness: 0.2 } },
  { id: "sunrise", name: "Sunrise", color: "#ff6a3d", gift: "Finish all three daily challenges 7 days in a row", shine: { metalness: 0.65, roughness: 0.2, iridescence: 1, iridescenceIOR: 1.9 } },
];
// Nitro flames: outside and middle. (shift: goes through every color)
export const FLAMES = [
  { id: "blue", name: "Blue", colors: ["#2f7bff", "#9be8ff"], price: 0 },
  { id: "orange", name: "Orange", colors: ["#ff6a1c", "#ffe08a"], price: 4000 },
  { id: "green", name: "Green", colors: ["#18c653", "#c8ffb0"], price: 7000 },
  { id: "pink", name: "Pink", colors: ["#ff2f92", "#ffc4e4"], price: 10000 },
  { id: "violet", name: "Violet", colors: ["#7a2fff", "#d9b8ff"], price: 18000 },
  { id: "white", name: "White hot", colors: ["#cfe4ff", "#ffffff"], price: 35000, level: 12 },
  { id: "rainbow", name: "Rainbow", colors: ["#ff2f2f", "#ffffff"], price: 90000, level: 30, shift: true },
];
// Lights under the car.
export const GLOWS = [
  { id: "none", name: "None", color: null, price: 0 },
  { id: "blue", name: "Blue", color: "#2f8bff", price: 6000 },
  { id: "red", name: "Red", color: "#ff2a2a", price: 6000 },
  { id: "green", name: "Green", color: "#1fe06a", price: 9000 },
  { id: "purple", name: "Purple", color: "#a03bff", price: 14000 },
  { id: "gold", name: "Gold", color: "#ffb31f", price: 28000, level: 10 },
  { id: "rainbow", name: "Rainbow", color: "#ff2f2f", price: 110000, level: 40, shift: true },
];
export const paintById = (id) => PAINTS.find((p) => p.id === id) || FINISHES.find((p) => p.id === id) || PAINTS[0];
export const flameById = (id) => FLAMES.find((p) => p.id === id) || FLAMES[0];
export const glowById = (id) => GLOWS.find((p) => p.id === id) || GLOWS[0];
export const STYLE = { paint: FINISHES, flame: FLAMES, glow: GLOWS };

// ---------- Maps ----------
// path: corners of the middle of the road as [x, z, height], in order, closed; the first two are on the start straight.
// width: half the road. shoulder: from the edge of the road to the barrier. bank: how much corners lean.
// oval: a speedway. Its corners rise from a level inside edge, and the inside is flat.
// ramps: how many jumps, put on the straightest stretches.
// more, legs: a trip over several places. `more` are the places after the first (each a road of its own), legs what's driven in
// order: `at` is the place, from and to are where on it ([x, z], or left out for the start line), ride what they drive into there. craft: a stretch on top of a giant plane or rocket, which takes off and flies meanwhile. Only what's
// between from and to is there; the rest of its path just closes the loop. lip: where its last ramp ends ([x, z] is z), jumps: the
// others, sway: where it leans and everything slides a little: [from, to, how fast], in meters from the start.
// gravity: how fast things fall (22 without it).
// pay: how many times the first map's prizes. rivals: the middle rating of the other cars on Normal.
export const MAPS = [
  {
    id: "speedway", name: "Carzzy Speedway", price: 0, pay: 1, rivals: 24, laps: 5, seed: 17, width: 11, shoulder: 0.8, bank: 2.2, grip: 1.12, oval: true,
    blurb: "Stock car country: steep banks, a full grandstand and nothing but left turns.",
    path: [[-60, 0, 3], [60, 0, 3], [132, -14, 3], [186, -37, 3], [208, -91, 3], [186, -145, 3], [132, -168, 3], [0, -168, 3], [-132, -168, 3], [-186, -145, 3], [-208, -91, 3], [-186, -37, 3], [-132, -14, 3]],
  },
  {
    id: "palm", name: "Palm Coast", price: 1200, pay: 1.25, rivals: 28, laps: 3, seed: 11, width: 8, shoulder: 5, bank: 0.5, ramps: 2, grip: 1,
    blurb: "Wide, sunny and forgiving, along the beach.",
    path: [[-70, 0, 3], [70, 0, 3], [205, -8, 3], [305, -58, 4], [318, -160, 6], [245, -226, 8], [138, -220, 9], [66, -276, 8], [-22, -345, 6], [-150, -345, 4], [-220, -270, 3], [-190, -172, 3], [-250, -92, 3], [-196, -12, 3]],
  },
  {
    id: "pine", name: "Pine Ridge", price: 2800, pay: 1.6, rivals: 34, laps: 3, seed: 27, width: 7.5, shoulder: 4, bank: 0.6, ramps: 2, grip: 1,
    blurb: "Hills, blind crests and tall trees close to the road.",
    path: [[-80, 0, 6], [60, 0, 6], [190, 10, 10], [280, 70, 18], [270, 170, 27], [170, 205, 31], [90, 150, 28], [0, 130, 22], [-70, 190, 20], [-60, 290, 26], [-150, 350, 32], [-255, 310, 30], [-262, 205, 22], [-205, 130, 14], [-262, 55, 8], [-205, -8, 6]],
  },
  {
    id: "canyon", name: "Red Canyon", price: 8500, pay: 2, rivals: 46, laps: 3, seed: 5, width: 8, shoulder: 5, bank: 0.7, ramps: 3, grip: 1,
    blurb: "Long, fast bends between walls of red rock.",
    path: [[-120, 0, 4], [60, 0, 4], [240, 0, 5], [370, -50, 9], [400, -170, 14], [320, -262, 16], [190, -250, 11], [95, -180, 8], [-15, -205, 12], [-40, -310, 19], [-140, -385, 23], [-265, -350, 19], [-290, -230, 12], [-215, -150, 7], [-250, -55, 4]],
  },
  {
    id: "airport", name: "Airport", price: 12000, pay: 3.2, rivals: 49, laps: 1, seed: 31, width: 8, shoulder: 3, bank: 0.35, ramps: 1, grip: 1, trip: "Airport to volcano island",
    blurb: "Drive into a giant plane, race along its back and out on its wing as it takes off, then parachute down to a volcano island.",
    path: [[-80, 0, 3], [80, 0, 3], [200, 0, 3], [262, -50, 3], [240, -122, 3], [160, -142, 3], [90, -116, 3], [22, -134, 3], [4, -200, 3], [62, -250, 3], [170, -256, 3], [290, -240, 3], [366, -280, 3], [352, -352, 3], [280, -372, 3], [120, -372, 3], [-120, -372, 3], [-330, -372, 3], [-405, -310, 3], [-395, -120, 3], [-325, -24, 3], [-200, 0, 3]],
    legs: [{ at: 0, to: [60, -372], ride: "plane" }, { at: 2, from: [0, 0], to: [0, 716], craft: "plane" }, { at: 1, from: [14, 0], name: "Volcano island" }],
    more: [{
      id: "island", seed: 63, width: 8, shoulder: 4, bank: 0.55, ramps: 2, grip: 1,
      path: [[-70, 0, 5], [70, 0, 5], [200, -12, 7], [292, -90, 11], [288, -200, 15], [330, -300, 13], [284, -410, 7], [150, -462, 5], [20, -432, 7], [-70, -470, 9], [-196, -450, 7], [-292, -378, 11], [-272, -270, 17], [-312, -160, 13], [-272, -52, 7], [-170, -2, 5]],
    }, {
      // the back of the plane and its left wing
      id: "jet", seed: 19, width: 8, shoulder: 1.6, bank: 0, grip: 1, craft: "plane", lip: 700, sway: [[135, 235, 2.4], [470, 560, -2], [860, 980, 2.2]],
      path: [[0, -60, 0], [0, 50, 0], [0, 130, 0], [-11, 185, 0], [7, 245, 0], [20, 294, 0], [64, 320, 0], [130, 321, 0], [188, 322, 0], [226, 343, 0], [226, 385, 0], [186, 405, 0], [120, 404, 0], [60, 405, 0], [18, 428, 0], [-4, 480, 0], [-11, 535, 0], [0, 595, 0], [0, 660, 0], [0, 730, 0], [-60, 830, 0], [-300, 830, 0], [-420, 700, 0], [-420, 0, 0], [-300, -160, 0], [-60, -160, 0]],
    }],
  },
  {
    id: "neon", name: "Neon City", price: 17000, pay: 2.8, rivals: 58, laps: 3, seed: 42, width: 8, shoulder: 2.5, bank: 0.35, ramps: 2, grip: 1,
    blurb: "Midnight streets with tight corners and nowhere to run wide.",
    path: [[-130, 0, 2], [70, 0, 2], [255, 0, 2], [330, 45, 3], [332, 160, 6], [280, 222, 8], [165, 224, 8], [112, 280, 6], [112, 385, 3], [50, 440, 2], [-75, 440, 2], [-128, 385, 2], [-128, 285, 4], [-190, 235, 6], [-300, 232, 6], [-352, 175, 4], [-350, 52, 2], [-290, 0, 2]],
  },
  {
    id: "frost", name: "Frostpeak", price: 30000, pay: 3.6, rivals: 69, laps: 3, seed: 8, width: 8.5, shoulder: 5, bank: 0.7, ramps: 3, grip: 0.82,
    blurb: "Ice and packed snow. Everything slides, so slide on purpose.",
    path: [[-110, 0, 8], [80, 0, 8], [250, -15, 12], [390, 30, 20], [440, 150, 30], [370, 260, 38], [235, 280, 36], [140, 220, 28], [30, 230, 22], [-30, 330, 26], [-130, 400, 34], [-270, 385, 40], [-350, 285, 34], [-325, 160, 22], [-370, 60, 13], [-275, -5, 8]],
  },
  {
    id: "cape", name: "Kennedy Space Center", price: 40000, pay: 7, rivals: 71, laps: 1, seed: 45, width: 9, shoulder: 4, bank: 0.45, ramps: 1, grip: 1, trip: "Florida to the moon and back",
    blurb: "Race up the side of a giant rocket as it blasts off, across the moon, and over a spaceship on the way home.",
    path: [[-90, 0, 4], [90, 0, 4], [230, -4, 4], [324, -60, 4], [322, -150, 4], [244, -204, 4], [150, -196, 4], [92, -240, 4], [116, -314, 4], [204, -350, 4], [304, -372, 4], [364, -444, 4], [332, -520, 4], [240, -540, 4], [100, -540, 4], [-80, -540, 4], [-260, -540, 4], [-352, -490, 4], [-362, -390, 4], [-292, -310, 4], [-284, -200, 4], [-352, -110, 4], [-292, -12, 4]],
    legs: [{ at: 0, to: [176, -540], ride: "rocket" }, { at: 2, from: [0, 0], to: [0, 1256], craft: "rocket" }, { at: 1, from: [60, 0], to: [-34, 0], ride: "ship", name: "The moon" }, { at: 3, from: [0, 0], to: [0, 876], craft: "ship" }, { at: 0, from: [40, -540], name: "Back on Earth" }],
    more: [{
      id: "moon", seed: 12, width: 10, shoulder: 5, bank: 0.7, ramps: 3, grip: 0.92, gravity: 9,
      path: [[-80, 0, 6], [80, 0, 6], [220, 8, 8], [312, 70, 12], [292, 170, 15], [190, 204, 12], [112, 264, 8], [146, 352, 7], [86, 430, 10], [-34, 420, 14], [-94, 330, 11], [-66, 232, 7], [-146, 164, 5], [-256, 194, 8], [-344, 140, 9], [-344, 44, 7], [-250, -2, 6]],
    }, {
      // up the side of the rocket
      id: "stack", seed: 23, width: 8.5, shoulder: 1.6, bank: 0, grip: 1, gravity: 15, craft: "rocket", lip: 1240, jumps: [618],
      path: [[0, -60, 0], [0, 50, 0], [0, 125, 0], [-13, 190, 0], [-10, 240, 0], [13, 305, 0], [13, 355, 0], [-12, 420, 0], [-10, 480, 0], [0, 540, 0], [0, 620, 0], [0, 740, 0], [13, 805, 0], [12, 850, 0], [-13, 915, 0], [-12, 965, 0], [12, 1030, 0], [8, 1085, 0], [0, 1130, 0], [0, 1200, 0], [0, 1280, 0], [-60, 1370, 0], [-300, 1370, 0], [-420, 1240, 0], [-420, 0, 0], [-300, -160, 0], [-60, -160, 0]],
    }, {
      // the ship home: out on one of its engines, across to the other and back to the middle
      id: "liner", seed: 37, width: 8.5, shoulder: 1.6, bank: 0, grip: 1, gravity: 13, craft: "ship", lip: 860, jumps: [310],
      path: [[0, -60, 0], [0, 50, 0], [0, 115, 0], [-20, 175, 0], [-62, 232, 0], [-76, 290, 0], [-76, 370, 0], [-60, 432, 0], [0, 482, 0], [60, 532, 0], [76, 592, 0], [62, 655, 0], [20, 715, 0], [0, 775, 0], [0, 830, 0], [0, 890, 0], [-60, 990, 0], [-300, 990, 0], [-420, 860, 0], [-420, 0, 0], [-300, -160, 0], [-60, -160, 0]],
    }],
  },
  {
    id: "star", name: "Starway", price: 52000, pay: 5, rivals: 82, hard: 84, laps: 3, seed: 99, width: 9, shoulder: 0.6, bank: 1.1, ramps: 3, grip: 1.05,
    blurb: "A road of light above the planets. It even crosses over itself.",
    path: [[-140, 0, 20], [80, 0, 20], [290, 0, 24], [450, 60, 36], [480, 215, 50], [370, 325, 56], [215, 290, 50], [90, 180, 40], [-10, 30, 47], [-110, -120, 50], [-250, -180, 44], [-390, -120, 32], [-440, 30, 24], [-520, 150, 28], [-480, 300, 40], [-340, 350, 46], [-215, 270, 36], [-250, 130, 22], [-300, 40, 18]],
  },
];
export const mapById = (id) => MAPS.find((m) => m.id === id) || MAPS[0];

// Getting from one place to the next. deck: how high the floor is that you jump onto (never anybody waits there: the race goes straight on
// on top of it). drop: how high above the road you come off its nose, speed: going how fast, fall: the fastest you come down until you land.
export const RIDES = {
  plane: { drop: 46, speed: 40, fall: 12, deck: 2.2 },
  rocket: { drop: 34, speed: 42, fall: 9, deck: 3 },
  ship: { drop: 58, speed: 46, fall: 14, deck: 2.2 },
};

// ---------- Difficulty ----------
// rivals: added to every rival's rating. skill: how close to the limit they corner. pay: times the finish prize (not the
// coins on the road, or coming last on Hard would pay as well as winning on Normal).
export const DIFFICULTIES = [
  { id: "easy", name: "Easy", rivals: -9, skill: 0.86, catchUp: 1.4, pay: 0.6 },
  { id: "normal", name: "Normal", rivals: 0, skill: 0.93, catchUp: 1, pay: 1 },
  { id: "hard", name: "Hard", rivals: 9, skill: 0.985, catchUp: 0.6, pay: 1.8 },
  { id: "hyper", name: "Hyper", rivals: 12, skill: 0.984, catchUp: 0.5, pay: 2 },       // see hyperDiff in goals.js
];
// The rivals' rating on a map. (`hard` on a map is its own for Hard, where the usual would be too fast for even the best car.)
export const rivalsOn = (map, diff) => (diff.id === "hard" && map.hard) || map.rivals + diff.rivals;
export const diffById = (id) => DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[1];

// ---------- Coins ----------
export const COIN = 5;                                  // one coin on the road, times the map's pay
export const BIG_COIN = 5;                              // a big coin is worth this many
export const PRIZES = [500, 330, 220, 150, 100, 70];    // by finishing place, times the map's pay
export const DRIFT_COINS = 8;                           // for each second of drifting, times the map's pay
export const FIRST_WIN = 500;                           // the first win on a map, times the map's pay

// What a finished race pays. picked is the coins already picked up on the road, racers how many were in it (fewer pay less).
export function payout(map, diff, { place, picked, driftTime, firstWin, racers = 6 }) {
  const prize = Math.round(PRIZES[place - 1] * map.pay * diff.pay * (racers < 6 ? 0.4 + racers * 0.1 : 1)), drift = Math.round(driftTime * DRIFT_COINS * map.pay);
  const first = firstWin ? Math.round(FIRST_WIN * map.pay) : 0;
  return { picked, prize, drift, first, total: picked + prize + drift + first };
}

// ---------- Rivals ----------
export const RIVALS = [
  { name: "Vera", paint: "red" }, { name: "Otto", paint: "white" }, { name: "Piper", paint: "pink" }, { name: "Dash", paint: "yellow" }, { name: "Milo", paint: "green" },
  { name: "Nova", paint: "purple" }, { name: "Gus", paint: "orange" }, { name: "Ines", paint: "blue" }, { name: "Rocco", paint: "black" }, { name: "Juno", paint: "teal" },
];
