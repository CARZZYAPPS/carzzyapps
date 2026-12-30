// Everything Hockey's commentators can say. The voices are recordings made from this file
// (football/voice-src/make-voices.py hockey), so after changing a line, record again or it's only a caption.
//
// Written like Football's (see the top of its commentary-lines.js): the way people talk in a booth,
// split at "|" only where a person would take a breath. {p} and {q} are players, {t} and {u} teams,
// any other slot is a range or a list ({n:4-11}, {n:10/20}) recorded with the words around it. Keys that
// start with "!" are shouted. [laugh] and [chuckle] are heard but not shown.
//
// Hockey never stops, so what's said while the puck is moving has to be short: a name, a few words.
import { TEAMS, LAST_NAMES } from "./engine/data.js";
import { fill, slotValues } from "../../football/js/booth-lines.js";
import { MORE_NAMES } from "../../football/js/more-names.js";
import { MORE_TEAMS } from "../../football/js/more-teams.js";

export const PLAYERS = [...new Set([...[...LAST_NAMES].sort(), ...MORE_NAMES])];
// A custom team whose name can't be said is "the home team" or "the visitors". TEAM_NAMES: the ones every game may need.
export const HOME = "home team", AWAY = "visitors";
export const TEAM_NAMES = [...TEAMS.map((t) => t.name), HOME, AWAY];
export const CLUBS = [...new Set([...TEAM_NAMES, ...MORE_TEAMS])];

// Sully Donovan
export const CAL = {
  "!welcome": ["Good evening, everybody, and welcome to the rink! It's| {t}!| And in the other corner,| {u}!| Oh, I love this sport!",
    "Hello, hockey fans! The ice is fresh, the building is loud!| {t}!| Hosting| {u}!| Let's drop the puck already!",
    "Here we go, here we go! It is hockey night, my friends!| {t}!| Up against| {u}!| Frankie, I am fired up!"],
  "!welcomePlayoff": ["It's playoff hockey, everybody! There is nothing like it!| {t}!| {u}!| Hold on to your seats!"],
  "!welcomeCup": ["This is the one! The Carzzy Cup Final!| {t}!| {u}!| I have had six cups of coffee, and I didn't need any of 'em!"],
  back: ["And we're back at the rink! Alright, where'd we leave off...", "Welcome back, everybody! You didn't think we'd start without you, did you?"],

  // the score
  scoreless: ["Still no score. The goalies are having themselves a night.", "Nothing, nothing. Somebody's gotta get one sooner or later."],
  lead: ["{t}... |they've got the lead.| {a:2-15}| to {b:1-14}.", "{t}... |still on top.| {a:2-15}| to {b:1-14}."],
  leadZero: ["{t}... |they've got the lead.| {a:1-15}, nothing.", "{t}... |still on top.| {a:1-15}, nothing."],
  tied: ["We are all tied up!| {a:1-14} apiece.", "And just like that, it's even.| {a:1-14} apiece."],

  // face-offs
  faceoff: ["Okay, here comes the draw.", "They'll line it up.", "Centers coming in. Sticks down.", "Alright, let's get this thing going again."],
  draw: ["{p}... |wins it.", "Won by| {p}.", "{p}... |gets it back.", "Clean win there."],

  // moving the puck
  name: ["{p}.", "And it's| {p}.", "{p}... |with it now.", "{p}... |looking around.", "{p}... |takes his time."],
  to: ["Over to| {p}.", "Across to| {p}.", "Gets it to| {p}.", "Nice feed.| {p}.", "{p}.", "Finds| {p}."],
  up: ["{p}... |brings it up.", "{p}... |here he comes.", "Up the middle.| {p}.", "{p}... |picks up some speed.", "Here they come the other way.", "Out of their own end now."],
  entry: ["{p}... |over the line.", "In they come.| {p}.", "{p}... |carries it in.", "Into the zone.", "{p}... |he's got some room."],
  work: ["Moving it around, looking for something.", "They're just hunting for a shot here.", "Digging for it in the corner...", "Lots of traffic in front.", "Looking, looking... nothing there yet.", "Everybody's jammed up in front of that net.", "Down low, along the boards.", "He's got a man in front, if he can get it there."],
  mid: ["Nobody's giving an inch out there.", "Back and forth we go.", "They'll try to set something up here.", "Taking a second to think about it.", "Not a lot of room out there right now.", "They're skating, boy. Look at 'em go.", "Looking for somebody to break up ice.", "Okay, let's see what they've got cooking."],
  point: ["Back to the point.", "Up top.| {p}.", "Out to the blue line.| {p}."],
  dump: ["Dumps it in.", "Chips it in deep.", "Flips it in, and they'll go chase it.", "Just throws it in the corner."],
  clear: ["And they get it out.", "Cleared away.", "Out of trouble, for now.", "Finally, they get it out of there."],
  goalieOut: ["{p}... |he'll come out and play it himself.", "The goalie's out to get it. I always hold my breath."],
  "!pressure": ["They can't get it out!", "They are all over 'em!", "They're hemmed in!", "Oh, they're buzzing now!"],
  steal: ["Stolen away!| {p}.", "{p}... |picks his pocket!", "Ooh, stripped him!| {p}.", "Knocked off his stick!"],
  cut: ["Picked off!| {p}.", "Bad pass.| {p}.", "Right to| {p}.", "{p}... |reads it perfectly.", "Oh, he gave that one away."],
  hit: ["Bumped off it.", "Good hit there.", "Finishes his check.", "Sent him into the boards.", "Lots of bodies flying around."],
  "!hit": ["OH! What a hit!| {p}!", "Crushed him!| {p}!", "BOOM!| {p}!", "Oh, what a wallop!| {p}!"],
  deke: ["Ooh, nice move!", "Around him!", "Look at those hands!"],

  // shots
  "!shot": ["Shoots!", "He shoots!", "Lets it go!", "Fires!", "Here's a shot!", "{p}! |Shoots!"],
  "!slap": ["Big shot!", "He winds up! Fires!", "Slap shot!", "Hammers it!"],
  "!oneTimer": ["One-timer!", "Right off the pass!", "He rips it!"],
  save: ["Save.| {p}.", "Stopped by| {p}.", "Kicked away.", "Turned aside.", "{p}... |says no.", "Right into the pads.", "No problem for| {p}.", "{p}... |he had that all the way.", "Stick save.", "He smothers it."],
  "!save": ["Save!| {p}!", "Denied!| {p}!", "What a stop!", "Kicked out!", "He got a piece of it!"],
  "!great": ["Oh, what a SAVE!| {p}!", "ROBBED him!| {p}!| Are you kidding me?!", "How did he stop that?!| {p}!| Unbelievable!", "{p}! |Oh my goodness! He took that one away!"],
  "!glove": ["Snagged it! What a glove save!| {p}!", "With the glove!| {p}!| Oh, that is larceny!"],
  "!rebound": ["Scramble in front!", "Rebound!", "There's a rebound!", "It's loose in front!", "Still there! Still there!"],
  "!post": ["Off the POST! Oh, did you hear that?!", "He hit the post! Ohhh! That close!", "CLANG! Off the iron!"],
  wide: ["Just wide.", "Missed the net.", "Ooh, not by much.", "Sails it wide.", "High and wide."],
  block: ["Blocked!", "Blocked by| {p}.", "Gets in the way of it.", "{p}... |throws himself in front of it.", "Never got through."],
  "!alone": ["He's all alone!| {p}!", "Breakaway!| {p}!| Nobody back!", "He's in behind 'em!| {p}!", "Uh oh! {p}! |In on goal!"],
  "!odd": ["It's a two on one! Look out!", "Odd-man rush! They've got numbers!", "Here they come! Two on one!"],

  // goals
  "!goal": ["SCORES! HE SCORES!| {p}!", "HE SCORES!| {p}!| Oh my goodness!", "It's in! IT'S IN THE NET!| {p}!", "GOAL!| {p}!| Listen to this place!", "SCORES!| {p}!| How about that!", "{p}! |SCORES!| Oh, what a goal!"],
  "!goalAway": ["SCORES!| {p}!| And you can hear a pin drop in here!", "He scores!| {p}!| Oh, that quiets 'em down!"],
  "!goalOT": ["HE SCORES! IT'S OVER! IT'S OVER!| {p}!| He wins it in overtime! UNBELIEVABLE!", "SCORES! That's the game! THAT IS THE GAME!| {p}!| Oh, they're pouring off the bench!"],
  "!goalLate": ["HE SCORES! Oh my goodness! In the final minutes!| {p}!| I don't believe it!"],
  "!goalTie": ["And we're tied! We are TIED!", "That ties it! Brand new hockey game!"],
  "!goalLead": ["And they take the lead!", "That puts 'em out in front!"],
  "!goalPP": ["They cash in on the power play!", "And that's what you do with a power play!"],
  "!goalSH": ["Shorthanded! They scored SHORTHANDED! How does that even happen?!"],
  "!goalEN": ["Into the empty net! And that oughta do it!"],
  "!goalOne": ["Right off the pass! What a rip!", "One touch and it's gone!"],
  "!goalFar": ["From way out there! It had eyes!"],
  "!second": ["That's two tonight! He can't miss!"],
  "!hat": ["That's three! It's a HAT TRICK! Here come the hats!"],
  "!four": ["Somebody cover this guy! He's got four! FOUR!"],
  assist: ["{q}... |with the helper.", "Set up by| {q}.", "Great look by| {q}.", "And give an assist to| {q}."],

  // whistles
  offside: ["Whistle. Offside.", "Ah, somebody's in early. Offside.", "Offside. A little too eager there."],
  icing: ["That'll be icing.", "Icing. They'll bring it all the way back.", "Nobody can catch up to it. That's icing."],
  freeze: ["He'll hang on to it for the whistle.", "Covered up. Everybody take a breath.", "Smothered. That's a whistle."],
  out: ["Up, and out of play.", "And that one's over the glass. We'll get a new puck.", "Out of play. Somebody's going home with a souvenir."],
  dead: ["And the whistle goes. They'll drop it again."],
  arm: ["Uh oh. The arm's up. There's a penalty coming.", "Hang on, the ref's got his arm in the air."],
  penalty: ["{p}... |he's off to the box.| Two minutes for {pen:tripping/hooking/boarding/interference/charging/delay of game}.", "And they've got| {p}.| Two minutes for {pen:tripping/hooking/boarding/interference/charging/delay of game}.", "Oh, here we go. Penalty.| {p}.| Two minutes for {pen:tripping/hooking/boarding/interference/charging/delay of game}."],
  powerPlay: ["So here comes the power play.| {t}.", "{t}... |they've got the extra man."],
  // the same lines, for a two-man advantage, when one penalty ends but not the other, and for four a side
  powerPlayTwo: ["So here comes the power play.| {t}."],
  extraMan: ["{t}... |they've got the extra man."],
  killedFour: ["Penalty's over. They survived it."],
  killed: ["And they killed it off! We're back to even strength.", "Penalty's over. They survived it."],
  "!pulled": ["They've pulled the goalie! The net is empty!", "The goalie's coming out! Six skaters! Here we go!"],

  // the clock
  under: ["We're under {n:2/5} minutes to go in this one.", "{n:2/5} minutes left, folks."],
  "!lastMinute": ["Final minute! Everybody's on their feet!", "Under a minute to go! Hang on!"],
  periodLate: ["Not much time left here in the {o:first/second}.", "We're winding down the {o:first/second} period.", "Clock's getting low, folks. Not much left in the {o:first/second}."],
  periodMinute: ["Final minute of the {o:first/second} period.", "Last minute here in the {o:first/second}."],
  minuteFar: ["Final minute, and this one's all but over.", "Under a minute left. They're just playing it out now."],
  "!minuteOT": ["Final minute of overtime! Nobody wants to go to a shootout!"],
  seconds: ["Under {n:5/10/20/30} seconds on the clock.", "Less than {n:5/10/20/30} seconds left."],
  "!hurry": ["Clock's running out!", "Hurry, hurry, hurry!", "Time's almost gone!"],
  runsOut: ["And the clock's gonna run out.", "That'll just about do it for the period."],
  period1: ["There's the horn! That's one period in the books.", "And that's the end of the first. Boy, that went by quick."],
  period2: ["That'll do it for the second. Twenty minutes to settle it.", "And there's the horn. Two down, one to go."],
  "!period3": ["There's the horn, and we're not done! We are going to OVERTIME!"],
  periodMore: ["Still nobody can win it! Get comfortable, folks. We're gonna keep going."],
  start2: ["Alright, second period. Everybody's got their snacks."],
  start3: ["Third period. This is where you find out who wants it."],
  "!startOT": ["Overtime! Next goal wins! My hands are sweating!"],
  "!shootout": ["We're going to a SHOOTOUT! One shooter, one goalie, nowhere to hide!"],
  attempt: ["{p}... |here he comes.", "Next up.| {p}.", "Here's| {p}.| Everybody's standing.", "{p}... |starts in, nice and slow..."],
  "!soGood": ["HE SCORES!| {p}!| Oh, he froze him!", "It's in!| {p}!| What a move!", "Beats him clean!| {p}!"],
  "!soBad": ["No! He stopped him!", "Denied! No good!", "He couldn't finish! Oh, he had him!"],
  "!final": ["And that's it! It's over!| {t}!| They win it!", "There's the horn! That's your hockey game!| {t}!| What a night!"],
  "!finalClose": ["It's over! They held on! Oh, my heart!| {t}!| They win it!"],
  "!finalOT": ["What a finish!| {t}!| They take it in extra time!"],
  "!finalSO": ["And that wins it! That wins the shootout!| {t}!"],
  finalScore: ["Your final...| {a:2-15}| to {b:1-14}."],
  finalZero: ["Your final...| {a:1-15}, nothing.| That's a shutout, folks."],

  // little facts
  shots: ["{t}... |they're up to {n:10/15/20/25/30/35/40} shots now."],
  saves: ["{p}... |that's {n:10/15/20/25/30/35} saves for him already.", "By the way,| {p}... |he's stopped {n:10/15/20/25/30/35} tonight."],
};

// Frankie Monroe, who used to play goal
export const DUKE = {
  intro: ["I'll tell you right now, Sully, the goalies are gonna decide this one. And I'm not just saying that because I was one.", "I got here early and just stood by the glass. You smell that? That's the best smell in the world.", "These two don't like each other. I saw 'em in warm-ups. Nobody said hi to anybody."],
  introCup: ["You dream about this one as a kid, Sully. In the driveway, in the dark, with your mom yelling that dinner's ready."],

  "!goal": ["Oh, that is so pretty! I want that one framed!", "He picked his spot! There was about this much room, and he found it!", "Nobody touched him! You cannot leave a guy alone like that!", "Ha! He made that look like practice!", "Oh, I love that! That is just a hockey play, right there!"],
  "!goalOne": ["You can't stop that, Sully! The goalie's still moving, and it's already behind him!", "That's just perfect timing! Oh, I hated those!"],
  "!goalPP": ["You give 'em an extra man, and that's what you get! Too much room out there!"],
  "!goalSH": ["You have more guys, and they still scored! Oh, that coach is gonna lose his voice!"],
  "!goalEN": ["My favorite kind of goal, Sully! Nobody can blame the goalie!"],
  "!goalOT": ["Oh, wow! Oh, WOW! I've got chills! Look at 'em! They're like little kids out there!"],
  "!hat": ["I'm throwing my hat! Sully, give me your hat! I'm throwing that one, too!"],
  replay: ["Okay, watch this again. See the goalie? He's leaning. He's leaning, and that's all it takes.", "Look at this. He never even looks at the net. He just knows.", "Here it is again. Watch the stick. Up, and gone.", "See, right there. He's got a half a second, and that's plenty.", "Oh, I could watch this one all night. Run it back again!", "And look at the poor goalie. I know that face. I've made that face."],

  "!great": ["Oh, that is a thief! Somebody call the police!", "Come ON! You don't get to stop that! That's not fair!", "See, that's why goalies are weird, Sully! We think that's fun!", "He had no business getting there! None!"],
  save: ["He made that look easy. It's not easy.", "Good positioning. He just let it hit him.", "See how square he was? That's textbook.", "Yeah, he'll take that shot all night long."],
  "!post": ["The goalie's best friend, Sully! I used to say thank you to mine!", "Oh, that sound! Every goalie in the world just flinched!"],
  "!hit": ["Oh, my! I felt that in my teeth!", "Keep your head up, buddy! Keep your head up!", "He's gonna be looking for his helmet, his stick, and his lunch!"],
  block: ["That's gonna leave a mark. Good for him.", "He just ate that puck. Somebody buy that man dinner."],
  wide: ["Gotta hit the net. The net's not moving, Sully.", "He was picking the corner. He picked the wrong building."],
  "!alone": ["How'd they lose him?! How do you lose a guy that big?!"],

  offside: ["Half a second. That's all. Just wait half a second.", "His skates got there before his brain did."],
  icing: ["Well, now they're tired, and they can't change. That's no fun.", "They just wanted a breather, and they didn't even get one."],
  out: ["Heads up, folks! Keep your eyes on the game!", "I caught one of those once. In the soup."],
  delay: ["You can't shoot it over the glass from back there. It's an automatic two minutes.", "He didn't mean to. Doesn't matter. It's over the glass, so you go sit."],
  freeze: ["Smart. When it gets crazy like that, you just sit on it.", "I used to do that just to get a drink of water."],
  penalty: ["Oh, come on, you can't do that. You just can't.", "He's gonna tell the ref he didn't do it. He did it, Sully. We all saw it.", "That's a lazy one. Move your feet, and you don't have to do that.", "Two minutes to sit there and think about it. It's a long two minutes."],
  powerPlay: ["Watch 'em move it around out here. Somebody's gonna be open. It's just math."],
  killed: ["That's hard work, killing a penalty. Look at 'em, they're exhausted.", "That's a big one. That'll wake up the whole bench."],
  pulled: ["This is terrifying, Sully. I used to sit on the bench and watch through my fingers."],
  lastMinute: ["I can't look. Tell me what happens."],

  close: ["This is so tight. One bounce. That's all it's gonna be, one goofy bounce."],
  far: ["Somebody's getting an earful in that locker room. I'd stay in the hallway."],
  periodLate: ["You do not wanna give one up right before the horn. Trust me.", "This is when I'd start looking at the clock. Every two seconds.", "Don't fall asleep now, fellas. Lots of goals go in late."],
  overtime: ["Free hockey, Sully! Free hockey! Is there anything better?"],
  shootout: ["Just you and the shooter. Everybody's staring at you. I loved it. I threw up every time, but I loved it."],
  soGood: ["He waited, and waited, and the goalie bit on it. You just can't bite."],
  soBad: ["Patience! He just stood there and said, go ahead. That's how you do it!"],
  final: ["That's a good, hard win. They earned every bit of that one.", "Well, that was fun. Can we stay for another one?"],
  finalClose: ["Oh, I need to sit down. I am sitting down. I need to lie down."],
  finalRout: ["Well. That was a long night for somebody. Go home, get some soup."],
  finalZero: ["A shutout! Oh, that's the good stuff. He's gonna sleep with that puck."],

  chat: ["You see how fast they're moving? On knives! They're doing that on knives!", "This is good hockey, Sully. Up and down, up and down. I love it.", "Listen to that. You hear the skates? There's no better sound.",
    "The ice is getting a little chewed up. Watch for some funny bounces.", "They're getting tired out there. You can see it in the shoulders.", "Everybody watches the puck. Watch the guys without it. That's where the good stuff is.",
    "See that? He's talking to his goalie. You always talk to your goalie. We get lonely.", "Boy, they are working hard for every inch.", "Look at him tapping the posts. That's so he knows where he is. I did it, too.",
    "Somebody's just gotta get to the front of the net and be annoying.", "I like this line. They play like they had too much sugar.", "He's cheating a little to the glove side. I see you, buddy."],
};

// Sully (cal) and Frankie (duke) just talking, when there's a moment. about: when it fits (chat() in
// commentary.js), "any" is any time.
export const TALK = {
  any: [
    [["duke", "You ever put on the pads, Sully?"], ["cal", "Once. I fell over and couldn't get up."], ["duke", "[laugh] That's most of the job, actually."]],
    [["cal", "How many times did you get hit in the mask, Frankie?"], ["duke", "What's today?"], ["cal", "[laugh] Okay. That explains a lot."]],
    [["duke", "I used to talk to my goalposts."], ["cal", "What'd you say?"], ["duke", "That's between me and the posts."]],
    [["duke", "You know they freeze the pucks before the game?"], ["cal", "I did not know that."], ["duke", "Same freezer as my lunch."]],
    [["cal", "You ever get in a fight, Frankie?"], ["duke", "With a vending machine."], ["cal", "Who won?"], ["duke", "I'd rather not say."]],
    [["duke", "These guys play forty-five seconds, and then they sit down. I could do that."], ["cal", "Frankie, you got winded on the stairs."], ["duke", "There were a lot of stairs!"]],
    [["cal", "What goes through your head when it's coming at you that fast?"], ["duke", "Honestly? The puck, sometimes."]],
    [["cal", "Is it cold up here, or is it just me?"], ["duke", "It's a hockey rink, Sully."], ["cal", "I'm just saying, a blanket would be nice."]],
    [["duke", "I'm gonna drive the ice machine one day. That's the dream."], ["cal", "They'd never let you."], ["duke", "They don't have to know."]],
    [["cal", "What do they even say to each other on the bench?"], ["duke", "Mostly, scooch over."]],
    [["duke", "Look at that kid banging on the glass! He's having the time of his life."], ["cal", "That's his dad, Frankie."]],
    [["cal", "Did you bring any snacks?"], ["duke", "I've got half a pretzel."], ["cal", "I'll take it."]],
    [["duke", "You know what the hardest thing about playing goal is?"], ["cal", "The pucks?"], ["duke", "The laundry. You have no idea."]],
    [["cal", "You're getting loud over there, Frankie."], ["duke", "I'm not loud. I'm enthusiastic."]],
    [["duke", "My mom still thinks I should've been a dentist."], ["cal", "In this sport? You'd have been rich!"]],
    [["cal", "How do they stop that fast? I can't stop that fast in my car."], ["duke", "I've seen you drive. You don't stop at all."]],
    [["duke", "I wore the same socks for two years."], ["cal", "Frankie. No."], ["duke", "We were winning!"]],
    [["cal", "If you were down there right now, what would you do?"], ["duke", "Complain, mostly. Then I'd make the save."]],
    [["cal", "I tried skating last winter, you know."], ["duke", "How'd that go?"], ["cal", "I held on to a very nice eight-year-old."]],
    [["duke", "Coach just threw his gum."], ["cal", "Is that good or bad?"], ["duke", "Depends on the gum."]],
  ],
  close: [
    [["cal", "Frankie, I'm running out of fingernails."], ["duke", "You want one of mine? I've got two left."]],
    [["duke", "You feel that? The whole building's holding its breath."], ["cal", "I've been holding mine since the second period."]],
    [["cal", "One goal. That's all that's between 'em. One goal."], ["duke", "And neither one of those goalies is gonna give it to you."]],
  ],
  blowout: [
    [["cal", "This one's gotten away from 'em a little bit."], ["duke", "A little bit? Sully, it's gotten away, moved out, and changed its name."]],
    [["duke", "When you're down like this, you just try to win one shift."], ["cal", "And after that?"], ["duke", "You try to find the bus."]],
  ],
  goalies: [
    [["cal", "These goalies have been ridiculous tonight."], ["duke", "Finally! Somebody said it! Thank you!"]],
    [["duke", "He's seeing it like a beach ball right now."], ["cal", "It looks like a pea from up here."]],
  ],
  penalties: [
    [["cal", "That penalty box is getting crowded."], ["duke", "They should put a coffee machine in there."]],
  ],
  goals: [
    [["cal", "Goals, goals, goals! It's raining goals tonight!"], ["duke", "I'm going to pretend I'm not watching. As a goalie, this hurts me."]],
  ],
};

export const valuesOf = slotValues;
export const fillLine = fill;
