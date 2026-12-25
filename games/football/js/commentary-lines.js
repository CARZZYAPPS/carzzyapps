// Everything the commentators can say. The voices are recordings made from this file
// (voice-src/make-voices.py), so after changing a line, record again or it's only a caption.
//
// A line is recorded in pieces. {p} and {q} are players and {t} and {u} are teams: each has
// its own recordings, and the words between them are recorded once. Any other slot is a
// value from LISTS (or a range of numbers, {n:4-11}) and is recorded together with the
// words around it, once for every value. "|" cuts a line into two pieces, so the values on
// each side don't multiply. A line whose value isn't in its list is never picked.
// Keys that start with "!" are the big moments, said faster.
import { TEAMS, LAST_NAMES } from "./engine/data.js";
import { FIXED_ROSTERS } from "./engine/rosters.js";

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const PLAYERS = [...new Set([...LAST_NAMES, ...Object.values(FIXED_ROSTERS).flatMap((r) => r.players.map((p) => p.last))])].sort();
// custom teams are "the home team" and "the visitors" out loud (their captions have the real name)
export const HOME = "home team", AWAY = "visitors";
export const CLUBS = [...TEAMS.map((t) => t.name), HOME, AWAY];

const TOGO = [...range(1, 20), "goal", "inches", "a long way"];
export const LISTS = {
  city: TEAMS.map((t) => t.city),
  club: CLUBS,
  dd: ["First", "Second", "Third", "Fourth"].flatMap((d) => TOGO.map((g) => `${d} and ${g}`)),
  dd4: TOGO.map((g) => `Fourth and ${g}`),
  spot: ["at midfield", ...range(1, 49).flatMap((n) => [`at their own ${n}`, `at the opposing ${n}`])],
  pen: ["Delay of game", "False start", "Encroachment", "Offensive holding", "Defensive holding", "Face mask"],
  quarter: ["first", "third"],
};

export const CAL = {
  welcome: ["Welcome to {city}!| {t} host {u}."],
  welcomeAny: ["Welcome to the stadium!| {t} host {u}."],
  "!welcomeCup": ["Welcome to the Carzzy Cup! Winner takes it all.| It's {u} against {t}."],
  "!welcomePlayoff": ["It's playoff football, and the loser goes home!| {u} visit {t}."],
  back: ["Welcome back to the ball game!"],
  scoreless: ["Still no score."],
  lead: ["{t} lead,| {a:0-70} to| {b:0-70}."],
  tied: ["We're tied at| {b:0-70}."],
  coin: ["{t} win the toss."],

  kickoff: ["{t} will kick it away.", "{t} are ready to kick it off."],
  punting: ["{t} will punt it away.", "Here comes the punt team for {t}."],
  tryFg: ["{t} will try| a {n:19-70}-yard field goal."],
  tryShort: ["{t} will try a short field goal."],
  "!goForTwo": ["{t} are going for two!"],
  "!goForIt": ["They're going for it!| {dd4}."],
  down: ["{dd}| {spot}."],

  "!hail": ["{p} heaves it toward the end zone!"],
  deep: ["{p} goes deep for {q}!", "{p} airs it out, looking for {q}!", "Going deep, looking for {q}!"],
  throw: ["{p} throws.", "{p} looking for {q}.", "{p} fires.", "{p} steps up and throws."],
  keeper: ["{p} keeps it himself!"],
  run: ["Handoff to {p}.", "{p} takes the handoff.", "Here's {p} on the ground.", "They give it to {p}."],
  "!scramble": ["{p} takes off running!", "{p} pulls it down and goes!"],
  caught: ["Caught by {p}.", "{p} has it.", "Complete to {p}."],
  "!int": ["Intercepted!| {p} picks it off!", "Picked off by {p}!"],
  fields: ["{p} fields it.", "{p} has it, and here he comes."],
  "!scoop": ["{p} picks it up!", "{p} comes up with the football!"],
  "!broken": ["Breaks a tackle!", "Shakes him off!", "Still on his feet!", "He won't go down!"],
  "!fumble": ["The ball is loose!", "Fumble! It's on the ground!"],
  "!block": ["It's blocked!| {p} got a hand on it!"],
  "!doink": ["Off the upright!"],
  "!onside": ["It's an onside kick!"],
  kickUp: ["The kick is up."],
  pat: ["The extra point is good.", "And he adds the extra point."],
  "!noPat": ["He missed the extra point!"],
  "!fg": ["It's good!", "Right down the middle!", "He got it!"],
  "!noFg": ["No good!", "He missed it!"],
  "!clear": ["{p} is in the clear! He could go all the way!", "There's nobody in front of him!"],

  preFlag: ["Flag before the snap.| {pen} on {t}."],
  flag: ["There's a flag on the play.| {pen} on {t}."],
  timeout: ["Timeout called by {t}."],
  twoMin: ["That's the two-minute warning."],
  half: ["And that's the end of the half."],
  quarterEnd: ["That's the end of the {quarter} quarter."],
  "!overtime": ["We're going to overtime! Next score wins it."],
  "!tie": ["And it ends in a tie!"],
  "!final": ["That's the ball game!| {t} win it,| {a:0-70} to| {b:0-70}."],

  "!td": ["Touchdown, {t}!", "Touchdown for {t}!"],
  "!tdBack": ["{p} takes it all the way back!"],
  "!tdPass": ["{p} finds {q}!| {n:2-99} yards!"],
  "!tdPass1": ["{p} finds {q} from a yard out!"],
  "!tdRun": ["{p} runs it in!| {n:2-99} yards!"],
  "!tdRun1": ["{p} punches it in!"],
  "!tdPunt": ["{p} takes the punt all the way!"],
  "!tdKick": ["{p} takes the kick all the way!"],
  "!tdBlock": ["They return the blocked kick!"],
  "!twoGood": ["They got it! The two-point try is good."],
  "!twoBad": ["No good! The defense stops the two-point try."],
  "!safety": ["Safety! He's down in his own end zone!"],
  ball: ["{t} take over| {spot}."],
  touchback: ["That's a touchback."],
  "!downs": ["That's a turnover on downs!| {t} take over."],
  "!sack": ["Sacked!| {p} brings him down!", "{p} gets to the quarterback!", "Sacked by {p}!"],
  sackAny: ["And he goes down for a sack!"],
  away: ["{p} throws it away.", "He throws it away."],
  drop: ["Dropped by {p}!", "Oh, he dropped it!"],
  brokenUp: ["Broken up by {p}!", "Nice coverage by {p}. Incomplete."],
  inc: ["Incomplete.", "Incomplete, intended for {p}.", "That one falls incomplete."],
  kneel: ["{p} takes a knee."],
  spike: ["{p} spikes it to stop the clock."],
  loss: ["{p} is stopped| for a loss of {n:1-20}.", "{p} goes down| for a loss of {n:1-20}."],
  none: ["No gain for {p}.", "{p} is stopped at the line."],
  short: ["{p} gets| {n:1-11}.", "Just a short gain for {p}."],
  mid: ["{p} picks up| {n:1-11}.", "{p} is good for| {n:1-11}."],
  nice: ["Nice gain for {p}!| He picks up {n:12-19}.", "{p} finds some room!| He picks up {n:12-19}."],
  "!huge": ["What a play!| {p} goes for| {n:2-99} yards!", "Look at {p} go!| {n:2-99} yards!"],
  first: ["First down!", "That moves the chains.", "And that's a first down."],
  "!kickingTeam": ["{t} have the football back!"],
  "!onsideGot": ["{t} recover the onside kick!"],
  start: ["{t} will start| {spot}."],
  kickOut: ["That kick goes out of bounds."],
  fair: ["Fair catch| {spot}."],
  downed: ["It's down| {spot}."],
  "!return": ["What a return by {p}!| {n:2-99} yards!"],
  hurt: ["And {p} is down on the field. Let's hope he's all right."],
  rushing: ["{p} is up to| {n:50-199} yards| on the ground."],
  receiving: ["{p} is up to| {n:50-199} yards| receiving."],
  zoneIn: ["{p} is in the zone right now.", "{p} just got in the zone."],
  zoneOut: ["That knocks {p} out of the zone.", "And {p} cools off."],
  close: ["This is anybody's game."],
};

export const DUKE = {
  rain: ["That ball is going to be slick today. Whoever holds on to it wins this one."],
  snow: ["Look at that snow! Footing is going to be a problem for everybody."],
  wind: ["Watch that wind. It'll push around the kicks and the deep balls."],
  intro: ["Two hungry teams, Cal. I can't wait for this one.", "Win the line of scrimmage and you win this game. Simple as that.", "I've had this one circled all week, Cal."],
  longFg: ["That's a long way. He'll need all of it."],
  goForIt: ["I like the guts. You have to trust your guys here.", "This tells you what the coach thinks of his offense."],
  preFlag: ["You can't give yards away like that.", "That's just a lack of focus."],
  twoMin: ["Now the clock matters as much as the yards."],
  zone: ["Watch out, Cal. He can take over a game."],
  finalClose: ["What a finish. Both teams left everything out there."],
  finalRout: ["That was a statement, Cal. Total domination."],
  final: ["They made the big plays when it counted. Good, tough win."],
  halfTurnovers: ["Turnovers are the story. The {club} have to take better care of the ball."],
  halfYards: ["The {club} are moving the ball. Let's see who adjusts."],
  halfEven: ["Dead even so far. Somebody has to make a play in the second half."],
  penOff: ["That's a drive killer.", "They'll have to do it all over again.", "Now they're playing uphill."],
  penDef: ["You can't hand them free yards.", "That's a big break for the offense."],
  tdDef: ["The defense puts points on the board! That can change a whole game."],
  tdFar: ["You are not catching him from behind. What a play!", "He hit the open field, and that was that."],
  tdPass: ["Perfect throw, and he finished the job.", "The quarterback put it right where it had to be."],
  tdRun: ["Give that one to the offensive line. That was a huge hole.", "He wanted that one more than anybody."],
  tdSpecial: ["Special teams win football games, Cal!"],
  tdBlock: ["You will not see that very often!"],
  safety: ["Two points and the ball. You can't let that happen."],
  int: ["He never saw the defender. You can't throw that one.", "He read it the whole way. Great play by the defense."],
  fumble: ["You have to protect the football!", "That's just great effort by the defense."],
  sack: ["Nobody picked him up. That's a jailbreak.", "He held it too long. You have to get rid of that.", "That pocket collapsed in a hurry."],
  away: ["Smart. Live to play another down."],
  drop: ["He has to have that one, Cal.", "It hit him right in the hands."],
  covered: ["Tight coverage. There was nowhere to go with it."],
  inc: ["They just weren't on the same page.", "He was a little late with that one."],
  loss: ["Great read by the defense. They were in the backfield before the play got going."],
  none: ["There was nowhere to go."],
  short: ["The defense will take that every time.", "Good, solid tackling."],
  nicePass: ["He found the soft spot in that coverage.", "That's pitch and catch right there."],
  niceRun: ["Look at that blocking up front!", "Great vision. He saw the hole and hit it."],
  hugePass: ["The defense lost him, and they paid for it."],
  hugeRun: ["Once he got to the second level, he was gone."],
  turnAround: ["That could turn this whole game around."],
  kickOut: ["That's just free field position."],
  pinned: ["What a punt! They're pinned way back there."],
  bigReturn: ["Great field position. The offense has to cash that in."],
  leg: ["What a leg! That had room to spare."],
  empty: ["They came away with nothing. That one hurts."],
  longDrive: ["This is a long drive. That defense is getting tired."],
  sacks: ["They have to find a way to block that pass rush!"],
  chat: ["Feel the crowd, Cal. This is what it's all about.", "Whoever controls the line controls this game.", "It only takes one big play to change everything.",
    "You can see both sidelines making adjustments out there.", "This is where conditioning shows up. Who's fresher in the fourth quarter?", "Every yard matters in a game like this."],
};

// The values a slot is recorded with.
export function valuesOf(slot) {
  const m = /:(\d+)-(\d+)$/.exec(slot);
  return m ? range(+m[1], +m[2]).map(String) : LISTS[slot].map(String);
}

// A line with its slots filled in, as pieces to play one after the other, or null when a
// value is missing or was never recorded. Each piece: { key, cap, end } (end: the pause
// after it, if it closes a sentence). vars: { p: { cap, say }, n: 7, ... }.
export function fillLine(tpl, vars) {
  const out = [];
  let buf = { say: "", cap: "" };
  const flush = () => {
    const say = buf.say.trim(), cap = buf.cap.trim();
    if (say) out.push({ key: say, cap, end: /[.!?]$/.test(say) });
    buf = { say: "", cap: "" };
  };
  const parts = tpl.split(/(\{[^}]+\}|\|)/);
  for (let i = 0; i < parts.length; i++) {
    const s = parts[i];
    if (s === "|") { flush(); continue; }
    if (s[0] !== "{") { buf.say += s; buf.cap += s; continue; }
    const slot = s.slice(1, -1), v = vars[slot.split(":")[0]];
    if (v == null || v === "" || v.say === "") return null;
    const say = String(v.say ?? v), cap = String(v.cap ?? v);
    if (/^[pqtu]$/.test(slot)) {
      flush();
      // the punctuation after a name decides which of its recordings is used
      const mark = /^[.!?,]/.exec(parts[i + 1] || "")?.[0] || "";
      if (mark) parts[i + 1] = parts[i + 1].slice(1);
      const role = mark === "!" ? "x" : mark ? "e" : "s";
      const team = slot === "t" || slot === "u";
      const the = !out.length || out[out.length - 1].end ? "The " : "the ";
      out.push({ key: `${team ? "team" : "name"}:${say}:${role}`, cap: (team ? the : "") + cap + mark, end: mark !== "" && mark !== "," });
      continue;
    }
    if (!valuesOf(slot).includes(say)) return null;
    buf.say += say; buf.cap += cap;
  }
  flush();
  return out;
}
