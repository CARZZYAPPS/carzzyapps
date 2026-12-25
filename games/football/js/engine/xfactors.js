// Star players. An X-Factor has a zone ability: he does what it asks (`how`, `need` times)
// to get in the zone, and keeps the ability until what's in `out` happens to him. X-Factors
// and Superstars also have abilities that are always on.
// Ratings in `boost` are added by ratingsFor (match.js); what an ability does beyond that is
// in sim.js, wherever a body's `zone(id)` or `has(id)` is asked. What counts toward the zone
// is judged by judgeXFactor below.
import { overall } from "./data.js";
import { hashString } from "./util.js";

export const XFACTORS = {
  bazooka: { name: "Bazooka", pos: ["QB"], desc: "Throws 12 yards farther, and faster", boost: { thp: 6 },
    need: 2, how: "Complete passes of 20+ yards", out: "Takes a sack or throws a pick" },
  dime: { name: "Dime Dropper", pos: ["QB"], desc: "Passes land right on the money", boost: { tha: 4 },
    need: 4, how: "Complete passes in a row", streak: true, out: "Takes a sack or throws a pick" },
  onmove: { name: "On the Move", pos: ["QB"], desc: "Pinpoint passes while running", boost: { spd: 3, acc: 5 },
    need: 3, how: "Complete passes or run for 10+ yards", out: "Takes a sack or throws a pick" },
  freight: { name: "Freight Train", pos: ["RB", "TE"], desc: "Runs over the first tackler on every play", boost: { str: 5, btk: 4 },
    need: 2, how: "Gain 8+ yards on a play", out: "Loses 3+ yards or fumbles" },
  ankles: { name: "Ankle Breaker", pos: ["RB", "WR"], desc: "His first juke or spin leaves a tackler grabbing air", boost: { juk: 5, agi: 4 },
    need: 2, how: "Gain 8+ yards on a play", out: "Loses 3+ yards, fumbles or drops a pass" },
  speed: { name: "Speed Demon", pos: ["RB", "WR"], desc: "Extra burst and top speed", boost: { spd: 7, acc: 8 },
    need: 2, how: "Gain 10+ yards on a play", out: "Loses 3+ yards, fumbles or drops a pass" },
  glue: { name: "Glue Hands", pos: ["WR", "TE"], desc: "Wins catches with a defender all over him", boost: { cth: 6 },
    need: 2, how: "Catch passes for 10+ yards", out: "Drops a pass, fumbles or is thrown a pick" },
  yac: { name: "Catch and Go", pos: ["WR", "TE"], desc: "Breaks the first tackle after a catch", boost: { btk: 4, acc: 4 },
    need: 2, how: "Catch passes for 10+ yards", out: "Drops a pass, fumbles or is thrown a pick" },
  wall: { name: "The Wall", pos: ["OL"], desc: "Rushers can hardly get off his blocks", boost: { blk: 6, str: 4 },
    need: 3, how: "Block for gains of 10+ yards", out: "Gives up a sack" },
  unstoppable: { name: "Unstoppable", pos: ["DL"], desc: "Gets off blocks twice as fast", boost: { str: 4, pwm: 5, fnm: 5 },
    need: 4, how: "Beat pass blockers (a sack or tackle for loss counts twice)", cold: 6, out: "Goes 6 plays without doing it again" },
  crusher: { name: "Pocket Crusher", pos: ["DL", "LB"], desc: "Rattles the quarterback even while he's blocked", boost: { pwm: 4, fnm: 4 },
    need: 4, how: "Beat pass blockers (a sack or tackle for loss counts twice)", cold: 8, out: "Goes 8 plays without doing it again" },
  enforcer: { name: "Enforcer", pos: ["LB", "S"], desc: "Nobody shakes off his hits, and they jar the ball loose", boost: { tak: 8, str: 4 },
    need: 2, how: "Make stops of 3 yards or less", out: "Misses a tackle" },
  lockdown: { name: "Lockdown", pos: ["CB", "S"], desc: "Smothers every catch made near him", boost: { cov: 8, zcv: 8, spd: 2 },
    need: 1, how: "Stop a pass thrown at his man", out: "Gives up a catch of 10+ yards" },
  hawk: { name: "Ball Hawk", pos: ["CB", "S", "LB"], desc: "Picks off passes others only knock down", boost: { cth: 8, awr: 5 },
    need: 1, how: "Stop or pick off a pass thrown at his man", out: "Gives up a catch of 10+ yards" },
  leg: { name: "Big Leg", pos: ["K", "P"], desc: "Much more power and a steadier aim", boost: { kpw: 12, kac: 10 },
    need: 2, how: "Make field goals or pin punts inside the 20", out: "Misses a kick or punts it into the end zone" },
};

// Always on. The ones without a boost do their work in sim.js.
export const ABILITIES = {
  poise: { name: "Poise", pos: ["QB"], desc: "Pressure bothers his throws half as much" },
  gunslinger: { name: "Gunslinger", pos: ["QB"], desc: "Faster passes" },
  redarm: { name: "Red Zone Passer", pos: ["QB"], desc: "More accurate inside the 20" },
  slippery: { name: "Slippery", pos: ["QB"], desc: "Harder to sack", boost: { bsk: 8, agi: 3 } },
  grip: { name: "Vise Grip", pos: ["RB", "TE", "WR"], desc: "Hardly ever fumbles" },
  goalback: { name: "Goal Line Back", pos: ["RB"], desc: "Hard to stop inside the 10" },
  shifty: { name: "Shifty", pos: ["RB", "WR"], desc: "Sharper jukes and spins", boost: { juk: 6, agi: 3 } },
  redtarget: { name: "Red Zone Threat", pos: ["WR", "TE"], desc: "Wins tight catches inside the 20" },
  deep: { name: "Deep Threat", pos: ["WR"], desc: "Wins tight catches 20+ yards downfield" },
  hands: { name: "Sure Hands", pos: ["WR", "TE", "RB"], desc: "Better hands", boost: { cth: 6 } },
  passpro: { name: "Pass Protector", pos: ["OL"], desc: "Holds pass blocks longer" },
  mauler: { name: "Mauler", pos: ["OL"], desc: "Holds run blocks longer" },
  rusher: { name: "Pass Rusher", pos: ["DL", "LB"], desc: "Gets off pass blocks faster" },
  stuffer: { name: "Run Stuffer", pos: ["DL", "LB"], desc: "Gets off run blocks faster" },
  swat: { name: "Swatter", pos: ["DL"], desc: "Bats down more passes at the line" },
  strip: { name: "Strip Artist", pos: ["DL", "LB", "CB", "S"], desc: "Knocks the ball loose more often" },
  suretak: { name: "Sure Tackler", pos: ["LB", "S"], desc: "Misses fewer tackles", boost: { tak: 6 } },
  shadow: { name: "Shadow", pos: ["CB", "S"], desc: "Tighter in man coverage", boost: { cov: 5 } },
  zoner: { name: "Zone Reader", pos: ["CB", "S", "LB"], desc: "Tighter in zone coverage", boost: { zcv: 5 } },
  boomer: { name: "Boomer", pos: ["K", "P"], desc: "More kicking power", boost: { kpw: 5 } },
  steady: { name: "Steady Foot", pos: ["K", "P"], desc: "Steadier aim", boost: { kac: 6 } },
};

const XF_COUNT = 3, SUPER_COUNT = 4; // stars per team
const XF_MIN = 76, SUPER_MIN = 74;   // and how good they have to be

// Picked from who he is, not his id: a club's players get new ids every quick game. The hash is
// stirred so that players spread evenly over the abilities.
const roll = (what, p) => { let h = hashString(`${what} ${p.first} ${p.last} ${p.pos}`); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };
const fits = (table, p) => Object.keys(table).filter((k) => table[k].pos.includes(p.pos));

// The X-Factor a player gets (the same one every game).
export function xfactorFor(p) {
  const ids = fits(XFACTORS, p);
  return ids.length ? ids[roll("zone", p) % ids.length] : null;
}

// His always-on abilities: n different ones.
export function abilitiesFor(p, n) {
  const ids = fits(ABILITIES, p);
  const from = roll("ability", p);
  return ids.map((_, i) => ids[(from + i) % ids.length]).slice(0, n);
}

// A team's stars: player id -> { tier: "xf" | "super", id: his X-Factor (or null), ab: his abilities }.
// The best players are X-Factors (one per position) and the next best Superstars, if they're good
// enough. Kickers have to stand out more to make it.
// proId: this player (Be a Pro) is always an X-Factor.
export function starsOf(team, proId = null) {
  const out = {};
  const add = (p, xf) => { out[p.id] = { tier: xf ? "xf" : "super", id: xf ? xfactorFor(p) : null, ab: abilitiesFor(p, xf ? 2 : 1) }; };
  const rate = (p) => overall(p) - (p.pos === "K" || p.pos === "P" ? 8 : 0);
  const best = team.roster.filter((p) => !p.inj && rate(p) >= SUPER_MIN).sort((a, b) => rate(b) - rate(a));
  const top = [];
  for (const p of best) if (top.length < XF_COUNT && rate(p) >= XF_MIN && !top.some((q) => q.pos === p.pos)) top.push(p);
  for (const p of top) add(p, true);
  for (const p of best.filter((q) => !top.includes(q)).slice(0, SUPER_COUNT)) add(p, false);
  const pro = proId != null && team.roster.find((p) => p.id === proId);
  if (pro) add(pro, true);
  return out;
}

// What the play that just ended means for one X-Factor on the field: { good: steps toward the
// zone, bad: it knocks him out of it, reset: his streak is over (but he stays in the zone) }.
// F: the facts of the play (playFacts in match.js); b: his body.
export function judgeXFactor(id, b, F) {
  const NONE = { good: 0, bad: false };
  if (F.kick) {
    if (id !== "leg" || b !== F.kicker) return NONE;
    return { good: F.kickGood ? 1 : 0, bad: F.kickBad };
  }
  if (!F.scrimmage) return NONE;
  const mine = b === F.carrier && !F.turnover;             // he ended the play with the ball
  const lost = b === F.fumbler || (mine && F.gain <= -3);
  const drop = b === F.dropper;
  const stopped = b === F.stopper;
  switch (id) {
    case "bazooka": return { good: b === F.passer && F.complete && F.gain >= 20 ? 1 : 0, bad: b === F.passer && (F.sack || F.int) };
    case "dime": return { good: b === F.passer && F.complete ? 1 : 0, bad: b === F.passer && (F.sack || F.int), reset: b === F.passer && F.incomplete };
    case "onmove": return { good: b === F.passer && F.gain >= 10 && (F.complete || mine) ? 1 : 0, bad: b === F.passer && (F.sack || F.int) };
    case "freight": return { good: mine && F.gain >= 8 ? 1 : 0, bad: lost };
    case "ankles": return { good: mine && F.gain >= 8 ? 1 : 0, bad: lost || drop };
    case "speed": return { good: mine && F.gain >= 10 ? 1 : 0, bad: lost || drop };
    case "glue": case "yac":
      return { good: b === F.receiver && F.complete && F.gain >= 10 ? 1 : 0, bad: drop || b === F.fumbler || (F.int && b === F.target) };
    case "wall": return { good: b.team === F.off && !F.turnover && F.gain >= 10 ? 1 : 0, bad: F.sack && b === F.beaten };
    case "unstoppable": case "crusher":
      return { good: stopped && (F.sack || F.gain < 0) ? 2 : F.pass && b.team !== F.off && b.beatBy ? 1 : 0, bad: false };
    case "enforcer": return { good: stopped && F.gain <= 3 ? 1 : 0, bad: F.missed.has(b) };
    case "lockdown": case "hawk": {
      const pick = b === F.picker;
      return { good: pick || b === F.breaker || (F.incomplete && b === F.cover) ? 1 : 0, bad: F.complete && b === F.cover && F.gain >= 10 };
    }
    default: return NONE;
  }
}
