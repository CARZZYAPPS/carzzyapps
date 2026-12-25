// Everything the commentators can say. The voices are recordings made from this file
// (voice-src/make-voices.py), so after changing a line, record again or it's only a caption.
//
// Write it the way people talk in a booth: half sentences, reactions, "you know". A line is
// recorded in pieces, split at "|" and around names, and every piece is a performance of its
// own, so split only where a person would take a breath: "Give it to| {p}." and never
// "{p} is brought down". {p} and {q} are players and {t} and {u} are teams. Any other slot is
// a value from LISTS or a range ({n:4-11}, {n:50/75/100}) and is recorded together with the
// words around it, once for every value. A line whose value isn't in its list is never picked.
// Keys that start with "!" are the big moments: shouted. [laugh] and [chuckle] are heard but not shown.
import { TEAMS, LAST_NAMES } from "./engine/data.js";
import { FIXED_ROSTERS } from "./engine/rosters.js";

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const PLAYERS = [...new Set([...LAST_NAMES, ...Object.values(FIXED_ROSTERS).flatMap((r) => r.players.map((p) => p.last))])].sort();
// custom teams are "the home team" and "the visitors" out loud (their captions have the real name)
export const HOME = "home team", AWAY = "visitors";
export const CLUBS = [...TEAMS.map((t) => t.name), HOME, AWAY];

const TOGO = [...range(1, 20), "goal", "inches", "a long way"];
export const LISTS = {
  dd: ["First", "Second", "Third", "Fourth"].flatMap((d) => TOGO.map((g) => `${d} and ${g}`)),
  pen: ["Delay of game", "False start", "Encroachment", "Offensive holding", "Defensive holding", "Face mask"],
};

export const CAL = {
  "!welcome": ["Hello everybody, and it is game day! It's| {t}!| And they've got company today.| {u}!| Oh, this is gonna be fun!",
    "Alright, here we go! Listen to this place! It's| {t}!| Taking on| {u}!| I've got goosebumps, Tank, I'm not even kidding!"],
  "!welcomeCup": ["This is it! The Carzzy Cup! One game, winner takes it all!| {t}!| {u}!| Oh man, I barely slept last night!"],
  "!welcomePlayoff": ["It's playoff football, everybody! You lose, you go home!| {t}!| {u}!| Buckle up!"],
  back: ["And we're back! Alright, where were we...", "Welcome back, everybody. Did you miss us?"],
  scoreless: ["Still nothing on the board. Somebody's gotta break through sooner or later.", "Zero, zero. We're still waiting on that first score."],
  lead: ["{t}... |they're out in front.| {a:0-59}| to {b:0-59}.", "So here's where we are.| {t}... |they've got the lead.| {a:0-59}| to {b:0-59}."],
  tied: ["And we are all tied up!| {a:0-59} apiece.", "How about that, we've got a tie ball game.| {a:0-59} apiece."],
  coin: ["{t}... |they win the toss.", "And it's| {t}! |They get the coin flip."],

  kickoff: ["Okay, we're about ready to kick this thing off.", "Kicker's got his hand up. Here we go."],
  punting: ["Yeah, they're gonna have to give it back. Here comes the punt team.", "Well, that drive's going nowhere. They'll punt it.", "And out comes the punter."],
  tryFg: ["So they'll send out the kicker. This is from| {n:19-65} yards.", "Alright, let's see if they can get three out of this.| {n:19-65} yards."],
  tryShort: ["They'll take the easy three here. Well, you'd think it's easy.", "Short one here. Shouldn't be any trouble."],
  "!goForTwo": ["Wait a minute, they're going for two! Oh, I love it!"],
  "!goForIt": ["Hold on, hold on. They're going for it!", "They're not punting! They're leaving the offense out there!", "Oh boy, here we go. Fourth down, and they are going for it!"],
  dd: ["{dd}."],
  ddSpot: ["{dd}.| Ball's at the {y:1-50}.", "Ball's at the {y:1-50}.| {dd}."],
  thirdLong: ["{dd}.| Yeah, that's a long way to go.", "{dd}.| They need a big one here."],
  thirdShort: ["{dd}.| Just need a little push here.", "{dd}.| Everybody in the building's leaning forward."],
  redzone: ["They're knocking on the door now!", "Getting close. You can feel it.", "They can smell the end zone from here."],
  backedUp: ["Uh oh, they're backed up way down by their own goal line.", "Not a lot of room to work with back there."],

  "!hail": ["He's just gonna heave it! Up for grabs!", "Here it goes! Everybody's down there!"],
  "!deep": ["He's going deep!", "Ooh, he's airing it out!", "He's taking a shot!| {q}!", "Way downfield!| {q}!"],
  throw: ["{p}... |back to throw.", "{p}... |looking, looking...", "{p}... |lets it go.", "He's got time...", "Dumps it off..."],
  keeper: ["Oh, he kept it!| {p}!", "He pulled it! He's keeping it himself!"],
  run: ["Give it to| {p}.", "{p}... |he's got it.", "There's the handoff.| {p}.", "On the ground.| {p}.", "{p}... |looking for a hole..."],
  "!scramble": ["He's gonna run for it!", "Uh oh, he's on the move!| {p}!", "Nobody open, so he takes off!"],
  caught: ["{p}! |Got it!", "He's got| {p}!", "Caught!| {p}!", "Oh, nice grab!", "{p}... |makes the catch."],
  "!int": ["Oh no! It's picked off!| {p}!", "INTERCEPTED!| {p}!| Oh my goodness!", "He threw it right to him!| {p}!| Are you kidding me?!"],
  fields: ["{p}... |here he comes.", "{p}... |let's see what he's got."],
  "!scoop": ["He scoops it up!| {p}!", "And it's| {p}!| He's got the football!"],
  "!broken": ["Oh! Broke a tackle!", "Shook him right off!", "Oh, he's still going!", "They can't bring him down!", "Ooh, bounced right off him!", "Get off me!"],
  "!fumble": ["Fumble! FUMBLE! It's loose!", "Oh! He dropped it! The ball is out!", "It's on the ground! Everybody's going for it!"],
  "!block": ["BLOCKED! Oh, they blocked it!| {p}!"],
  "!doink": ["Ohhh! Off the upright! Are you serious?!"],
  "!onside": ["Oh! Onside kick! They tried to sneak one by 'em!"],
  kickUp: ["It's up... it's got a chance...", "Kick's away...", "Here's the kick..."],
  pat: ["And the extra point's good.", "Yep, tacks on the extra point.", "Right through. Easy enough."],
  "!noPat": ["He missed it! He missed the extra point! Oh, that could come back to bite 'em!"],
  "!fg": ["It's good! He nailed it!", "Right down the middle! Beautiful!", "Yes sir! That's three points!"],
  "!noFg": ["No! He missed it! Oh, he can't believe it!", "It's no good! Ohh, that one's gonna sting!"],
  "!clear": ["He's got room! There's nobody in front of him! GO, GO, GO!", "Uh oh! Uh oh! He's gone! Nobody's gonna catch him!", "{p}! |He's in the clear! Look at him go!"],

  preFlag: ["Ah, we've got a flag before the snap.| {pen}.", "Hang on, somebody jumped the gun.| {pen}."],
  flag: ["Oh, wait a second, there's laundry on the field.| {pen}.| {t}.", "Hold on, hold on. Flag's down.| {pen}.| {t}."],
  timeout: ["And we've got a timeout.| {t}.", "{t}... |they wanna talk this one over."],
  twoMin: ["And there's the two-minute warning. Oh, this is where it gets good."],
  half: ["And that'll do it for the first half! Whew. I need a hot dog.", "That's halftime, folks. Go stretch your legs."],
  quarterEnd1: ["And that's the end of the first quarter. Flew right by, didn't it?"],
  quarterEnd3: ["That's three quarters in the books. One more to settle this thing."],
  "!overtime": ["We're going to OVERTIME! Oh, you gotta be kidding me! Next score wins it!"],
  "!tie": ["And it's gonna end in a tie! Can you believe that?"],
  "!final": ["And that's it! It's over!| {t}!| They win it!", "Ball game! That is your ball game!| {t}!| What a day!"],
  "!finalClose": ["It's over! Oh my goodness, they held on!| {t}!| They survive!"],
  finalScore: ["Your final score...| {a:0-59}| to {b:0-59}."],

  "!td": ["TOUCHDOWN!| {t}!", "He's in! He is in! TOUCHDOWN!| {t}!", "TOUCHDOWN! Oh, listen to this crowd!| {t}!"],
  "!tdLate": ["TOUCHDOWN! Oh my goodness! I don't believe it!| {t}!"],
  "!tdBack": ["He took it all the way back!| {p}!| Unbelievable!"],
  "!tdPass": ["{p}! |He found his man!| {q}!| What a connection!", "What a throw!| {p}!| And what a catch!| {q}!", "{q}! |Oh, he made that look easy!"],
  "!tdRun": ["{p}! |You couldn't stop him with a truck!", "{p}! |He just would not be denied!", "{p}! |Walks right in!"],
  "!tdFar": ["{p}! |From {n:20-99} yards out!| Oh my goodness!", "{n:20-99} yards!| {p}!| Can you believe what we just saw?!"],
  "!tdKick": ["{p}! |All the way! He took it all the way! WOW!"],
  "!tdBlock": ["They picked up the blocked kick and ran it in! What is happening right now?!"],
  "!twoGood": ["They got it! They got the two! How about that!"],
  "!twoBad": ["No! They stuffed it! No good on the two-point try!"],
  "!safety": ["That's a SAFETY! They got him in his own end zone! Oh, wow!"],
  ball: ["So now it's| {t}. |Their ball.", "{t}... |they'll take it from here.", "And the ball goes over to| {t}."],
  touchback: ["And he'll just let that one go. Touchback.", "That's a touchback. No fun, but it's smart."],
  "!downs": ["They stopped 'em! They stopped 'em on fourth down! What a stand!", "Turnover on downs! Oh, the defense is going crazy!"],
  "!sack": ["Sacked! Oh, he got crushed!| {p}!", "Down he goes!| {p}!| Got him!", "{p}! |He came in there like a freight train!", "Oh! He never saw him coming!| {p}!"],
  sackAny: ["And they got him! He had nowhere to go!"],
  away: ["Yeah, he's just gonna throw that one away.", "Nothing there, so he gets rid of it."],
  drop: ["Oh, he dropped it! It was right there!", "It's... oh no. Right through his hands.", "He had it! He had it, and he dropped it!"],
  brokenUp: ["Knocked away!| {p}!", "Oh, great play by the defense!| {p}!", "Got a hand in there!| {p}."],
  inc: ["And that's incomplete.", "Nope. Couldn't hook up on that one.", "Just out of reach.", "Oh, not even close.", "That one hits the grass."],
  incRow: ["Incomplete again. Man, he just can't find it right now.", "Another one on the ground. That's getting ugly."],
  kneel: ["And he takes a knee.", "They'll just kneel on it. Nothing fancy."],
  spike: ["He spikes it. That'll stop the clock."],
  loss: ["Oh, he got swallowed up back there!| Loss of {n:1-15}.", "Nope! Nothing doing!| Loss of {n:1-15}.", "Ooh, they were waiting on him.| Loss of {n:1-15}."],
  none: ["And he goes absolutely nowhere.", "Stuffed! Right at the line!", "Nothing. Not an inch.", "Ran right into a wall there."],
  short: ["Eh, not much there.| Maybe {n:1-3}.", "He'll scratch out a couple.", "They bring him down right away.", "Falls forward for a little something.", "Just kind of a pile of bodies in there.", "Ooh, he got popped right there!", "Yeah, they were ready for that one.", "And that's about all he's gonna get."],
  mid: ["Nice little pickup.| Gain of {n:4-11}.", "Yeah, that'll work.| Gain of {n:4-11}.", "Good, tough yards.", "Not bad at all.| Gain of {n:4-11}.", "He'll take that all day long.", "There you go, that's a nice solid play.", "He'll pick up a few there. Good hard work."],
  nice: ["Ooh, he found a seam!| Gain of {n:12-19}!", "Look out! Good chunk of yards there!| Gain of {n:12-19}!", "Oh, that's a nice play!| Gain of {n:12-19}!"],
  again: ["{p} again.| They just keep feeding him.", "There he is again.| {p}.", "{p}... |he's all over the place today."],
  "!huge": ["Oh, WOW!| {n:20-99} yards!| {p}!", "What a play!| {p}!| Are you kidding me?!", "{p}! |Holy smokes!| {n:20-99} yards!", "Oh my goodness, look at that!| {p}!"],
  first: ["And that's a first down.", "Moves the chains!", "That's enough for the first.", "And they've got themselves a fresh set of downs."],
  firstBig: ["And they needed every bit of that. First down!", "On third down! That is huge!"],
  "!kickingTeam": ["They got it back! The kicking team's got the ball!| {t}!"],
  "!onsideGot": ["They got it! They recovered the onside kick!| {t}!| I don't believe it!"],
  start: ["{t}... |they'll take over.| Ball's at the {y:1-50}.", "So here come| {t}. |Ball's at the {y:1-50}.", "Alright. {t}. |Let's see what they've got."],
  kickOut: ["Oh, he kicked it out of bounds. You can't do that."],
  fair: ["He's waving his arm... and that's a fair catch.", "Fair catch. He wanted no part of that."],
  downed: ["And they let it roll... and they'll down it there."],
  "!return": ["What a return!| {p}!| He almost took it all the way!", "Look at this return!| {p}!| Somebody finally got him!"],
  hurt: ["Oh, hang on. We've got a man down.| {p}.| Boy, you hate to see that."],
  rushing: ["{p}... |he's over {n:50/75/100/125/150/200} on the ground now.", "By the way,| {p}... |he's over {n:50/75/100/125/150/200} on the ground now."],
  receiving: ["{p}... |he's got over {n:50/75/100/125/150/200} receiving yards.", "By the way,| {p}... |he's got over {n:50/75/100/125/150/200} receiving yards."],
  zoneIn: ["{p}... |oh, he's feeling it right now.", "You can see it.| {p}... |he is locked in."],
  zoneOut: ["{p}... |well, he's cooled off a little."],
};

export const DUKE = {
  rain: ["Oh, it's a mess out there, Chip. That ball's gonna be like a bar of soap. I love it."],
  snow: ["Look at that snow! That's football, baby. I'd be out there making snow angels."],
  wind: ["You feel that wind? I about lost my hat walking in here. Kickers are gonna hate this."],
  intro: ["I had two breakfasts for this one, Chip. I am ready.", "Yeah, I'll tell you what, these two teams do not like each other, and I am here for it.", "Well, it comes down to who hits who first. That's all football is, Chip. That's my whole job."],
  longFg: ["Boy, that's a long one. I couldn't drive that far.", "Ooh. He's gonna have to put everything he's got into this one."],
  goForIt: ["Oh, I like it. I like it a lot. Go get it!", "You know what? Why not. Life's short, Chip."],
  preFlag: ["Come on, man. You know when the ball's getting snapped. You were in the huddle!", "That's just silly. That one drives coaches nuts."],
  twoMin: ["This is my favorite part, Chip. Everybody's tired, everybody's yelling. It's beautiful."],
  zone: ["Yeah, when a guy gets like that, you just give him the ball and get out of the way."],
  finalClose: ["Oh, man. I'm sweating, and all I did was sit here!"],
  finalRout: ["Whew. That was a whooping, Chip. There's just no nice way to say it."],
  final: ["Yeah, that's a good win. They earned that. Now somebody get me a sandwich."],
  halfClose: ["Hey, it's anybody's game, Chip. I wouldn't go anywhere if I were you."],
  halfFar: ["Well, somebody's getting yelled at in that locker room. I've been there. It's loud."],
  penOff: ["Oh, that's a killer. You do all that work, and then you give it right back.", "He's gonna say he didn't do it. They always say they didn't do it.", "Aw, come on. You can't do that there."],
  penDef: ["Oh, that's just a gift. Here you go, have some free yards.", "You can't help 'em out like that. They're trying hard enough already."],
  "!tdDef": ["The defense scored! The big fellas are gonna be talking about that one for years!"],
  "!tdFar": ["Did you see that?! He was gone! I mean, GONE! See ya!", "Oh, man! Nobody was catching him! Not today, not tomorrow!"],
  "!tdPass": ["Oh, what a ball! You could not have walked over and handed it to him any better!", "Ha! That's just playing catch in the backyard right there! I love it!"],
  "!tdRun": ["Oh, that's big boy football! They just moved everybody out of the way!", "He wanted that! You could see it! He was not going down!"],
  "!tdSpecial": ["Special teams! Nobody ever talks about 'em, and look at that! Look at that!"],
  "!tdBlock": ["I have been doing this a long time, Chip, and I have never... wow!"],
  safety: ["Oh, that's embarrassing. You don't wanna be on that highlight."],
  int: ["What was he looking at? No, seriously. What was he looking at?", "Oh, he's gonna want that one back. You just can't throw that, Chip.", "That defender read it like the Sunday paper."],
  fumble: ["You gotta hold on to the football! That's the first thing they teach you!", "Oh, that's a heartbreaker. Two hands, buddy. Two hands."],
  sack: ["Ooh, I felt that one up here.", "He held on to it way too long. You can't just stand there and admire the view!", "Who was supposed to block him? Anybody? Anybody?", "That's gonna hurt tomorrow. Shoot, that hurts me right now."],
  away: ["That's smart. Nobody claps for it, but that's smart.", "Yeah, live to fight another day."],
  drop: ["Aw, you gotta catch that. My grandma catches that.", "He was already running before he had the ball. Happens all the time.", "Oh, he knows it, too. Look at him. He knows it."],
  covered: ["He was all over him! You couldn't fit a piece of paper in there.", "That's great coverage. That's just sticky."],
  inc: ["Yeah, I don't know what that was, to be honest with you.", "One guy went one way, the ball went the other way. That'll happen.", "He rushed it. He had more time than he thought."],
  loss: ["Oh, they knew it was coming. They were back there before he was!", "Yikes. That play was dead before it even got started."],
  none: ["Yeah, there's about nine guys standing there. That's not gonna work.", "I mean, where's he supposed to go? There's no hole!"],
  short: ["Hey, sometimes that's all you get.", "[chuckle] It's not pretty, but, you know, neither am I.", "They were all over that.", "Well, it beats going backwards, Chip."],
  mid: ["That's good, honest football right there.", "Do that a few more times, and you're in business.", "See, that's all you need. Nothing crazy.", "Yeah, I'd go right back to that one if I were them."],
  nicePass: ["Oh, that's pretty. That is a pretty throw.", "He just found the soft spot and sat down in it. Smart kid."],
  niceRun: ["Look at that hole! I could've run through that hole! Well, maybe not anymore.", "See how he waited? He waited, he waited, and then, boom, he's gone."],
  "!hugePass": ["Oh, where was the safety?! Where was anybody?!", "Wow! He dropped that in there like a letter in a mailbox!"],
  "!hugeRun": ["Whoa! He hit the gas and that was it! Good night!", "Ha! They were grabbing at air! Did you see that?!"],
  turnAround: ["Oh, now that changes things. You can feel it in here. That changes everything."],
  kickOut: ["Well, that's just free yards. I like free stuff, but not when I'm giving it away."],
  pinned: ["Oh, that's a beauty. Go ahead, try starting from there."],
  bigReturn: ["Now that's how you wake everybody up!"],
  leg: ["What a leg! I can't even throw it that far!"],
  empty: ["Oof. All that work, and you get nothing. That's a long walk back to the bench."],
  chat: ["I'll tell you what, Chip, I could sit here and watch this all day.", "Listen to this crowd. Woo! They are into it.", "Boy, they are hitting hard out there today.",
    "You know what I love about this game? Everything. I love everything about this game.", "I'll tell you, those guys up front, nobody says their name, and they do all the work."],
};

// Chip (cal) and Tank (duke) just talking, when there's a moment. Said in turns; about: when it fits
// (see talk() in commentary.js), "any" is any time.
export const TALK = {
  any: [
    [["duke", "You ever play, Chip?"], ["cal", "I played the trombone, Tank."], ["duke", "[laugh] Yeah, that tracks."]],
    [["duke", "Hey, are you gonna finish those nachos?"], ["cal", "Tank. We're on the air."], ["duke", "So... is that a no?"]],
    [["cal", "What do you think they're talking about in that huddle?"], ["duke", "[chuckle] Honestly? Probably dinner."]],
    [["duke", "My knees hurt just watching this."], ["cal", "Your knees hurt getting out of the car."], ["duke", "[laugh] Well, that's true too."]],
    [["cal", "You're awful quiet over there, Tank."], ["duke", "I'm thinking."], ["cal", "Oh. Uh oh."]],
    [["duke", "Look at that guy in the third row. He painted his whole face!"], ["cal", "That's commitment. I hope it washes off by Monday."]],
    [["cal", "How would you slow these guys down?"], ["duke", "Me? I'd ask nicely. Then I'd blitz everybody."]],
    [["duke", "You know, back when I played, we didn't have all these fancy gloves."], ["cal", "Did you have shoes, Tank?"], ["duke", "Barely!"]],
    [["cal", "You hear that? That's a good football crowd."], ["duke", "Oh yeah. I can't even hear myself chew."]],
    [["duke", "Coach looks mad."], ["cal", "He always looks like that."], ["duke", "I think that's just his face."]],
    [["cal", "Is it just me, or are these guys getting faster every year?"], ["duke", "No, it's not you. We're just getting slower."]],
    [["duke", "You smell that, Chip?"], ["cal", "Is that... is that popcorn?"], ["duke", "[laugh] That's football. And also popcorn."]],
    [["cal", "What would you tell those guys in the huddle right now?"], ["duke", "I'd say, hey, just go get open. It's not that hard."], ["cal", "Now that is coaching."]],
    [["duke", "I tried to do one of those spin moves in my kitchen last night."], ["cal", "How'd that go?"], ["duke", "We need a new lamp."]],
    [["cal", "Good to be back up here with you, Tank."], ["duke", "Aw. You're just saying that because I brought donuts."]],
    [["duke", "I got a good feeling about this next one."], ["cal", "You say that before every play."], ["duke", "[chuckle] And I'm right about half the time!"]],
  ],
  close: [
    [["cal", "This one's tight, Tank. This one is really tight."], ["duke", "I can't sit down, Chip. I'm standing up. I'm doing this standing up."]],
    [["duke", "This is what it's all about right here."], ["cal", "One play. That's all it's gonna take. One play."]],
    [["cal", "My heart is pounding, and I'm just talking."], ["duke", "Imagine being that quarterback!"]],
  ],
  blowout: [
    [["cal", "Well, this one's gotten a little out of hand."], ["duke", "A little? Chip, it's out of hand, down the street, and around the corner."]],
    [["duke", "You gotta find something positive when you're losing like this."], ["cal", "Like what?"], ["duke", "Uh... nice uniforms?"]],
  ],
  drive: [
    [["cal", "This has turned into quite a drive."], ["duke", "Look at that defense. Hands on their hips. They are gassed."]],
    [["duke", "They're just marching right down the field, Chip."], ["cal", "Four yards here, six yards there. It adds up."]],
  ],
  stuck: [
    [["cal", "They just can't get anything going, can they?"], ["duke", "No. It's like watching me try to parallel park."]],
    [["duke", "You gotta give that defense credit. They're not giving 'em anything."], ["cal", "Not an inch."]],
  ],
  sacks: [
    [["cal", "That quarterback has been on his back all day."], ["duke", "He's gonna need an ice bath and a hug."]],
  ],
  turnovers: [
    [["cal", "Boy, we have seen some turnovers in this one."], ["duke", "Nobody wants the ball! It's like it's hot!"]],
  ],
};

// The values a slot is recorded with.
export function valuesOf(slot) {
  if (slot.includes("/")) return slot.split(":")[1].split("/");
  const m = /:(\d+)-(\d+)$/.exec(slot);
  return m ? range(+m[1], +m[2]).map(String) : LISTS[slot].map(String);
}

// A line with its slots filled in, as pieces to play one after the other, or null when a
// value is missing or was never recorded. Each piece: { key, cap, end } (end: it closes a
// sentence, so a longer pause follows). vars: { p: { cap, say }, n: 7, ... }. loud: the line
// is a big moment, so the names in it are shouted.
export function fillLine(tpl, vars, loud = false) {
  const out = [];
  let buf = { say: "", cap: "" };
  const add = (key, cap) => out.push({ key, cap, end: /[.!?]$/.test(cap) && !cap.endsWith("...") });
  const flush = () => {
    if (buf.say.trim()) add(buf.say.trim(), buf.cap.replace(/\[\w+\] ?/g, "").trim());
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
      // punctuation after a name is only for the caption
      const mark = /^[.!?,]+/.exec(parts[i + 1] || "")?.[0] || "";
      parts[i + 1] = (parts[i + 1] || "").slice(mark.length);
      const team = slot === "t" || slot === "u";
      add(`${team ? "team" : "name"}:${say}:${loud || mark === "!" ? "hi" : "lo"}`, (team ? "the " : "") + cap + mark);
      continue;
    }
    if (!valuesOf(slot).includes(say)) return null;
    buf.say += say; buf.cap += cap;
  }
  flush();
  // a team that opens a sentence gets its capital
  out.forEach((p, i) => { if (!i || out[i - 1].end) p.cap = p.cap[0].toUpperCase() + p.cap.slice(1); });
  return out;
}
