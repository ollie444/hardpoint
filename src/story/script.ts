// The career's story: who talks, and every scene's lines. ALL OF THIS IS PLACEHOLDER TEXT, waiting for the real
// script and character art. To swap it in, change the lines here (scene ids, and when each plays, stay the same: see
// story.ts for the triggers and tutorial.ts for the first bout).
//
// A line is [speaker, text] or [speaker, text, { mood, point }]: `point` names something on screen to point at
// while the line is up (slots, drawpile, hand, recal, lock, flagged, workshop, shop, deck, makers). Text can use {pilot} (the player's callsign), {mech} (the
// player's mech), {champ} (this league's champion), {league} and {next} (the league after this one). The game
// writes everything in capitals, so write lines in any case. "narrator" lines have no portrait: scene directions.

import { BOSSES } from "../engine/bosses";
import type { League } from "../engine/venues";

export type Speaker = "you" | "mechanic" | "announcer" | "narrator" | "boss:gravelking" | "boss:metronome" | "boss:saintrivet" | "boss:nullcrown";

export interface Character {
  /** The name plate. {pilot} for the player. */
  name: string;
  /** Name plate and placeholder portrait colour. */
  color: string;
  /** Which side of the screen their portrait stands on: you on the left, whoever you talk to on the right. */
  side: "left" | "right";
  /** Portrait art by mood ("" is the default; a mood without art uses it). Without any, a placeholder silhouette. */
  art?: Partial<Record<string, Portrait>>;
}

/** A character's portrait: a transparent image in public/portraits/, cut off at the bottom (it rises from behind the
 *  text box). Portraits are drawn at one shared scale and lined up by the eyes, so draw them at matching sizes. */
export interface Portrait {
  file: string;
  /** Which way they look in the file. They're mirrored to face the middle of the screen. */
  faces: "left" | "right";
  /** The middle of the eyes, in the file's pixels. */
  eyes: [x: number, y: number];
  /** The face, for the coach's little box in the first bout: [x, y, w, h] in the file's pixels. */
  face: [x: number, y: number, w: number, h: number];
}

const bossName = (id: string): string => BOSSES.find((b) => b.id === id)?.name ?? id.toUpperCase();

export const CHARACTERS: Record<Speaker, Character> = {
  you: { name: "{pilot}", color: "#ffffff", side: "left", art: { "": { file: "pilot.webp", faces: "right", eyes: [490, 325], face: [330, 140, 330, 330] } } },
  // placeholder name until the script names them
  mechanic: { name: "MECHANIC", color: "#ffb347", side: "right", art: { "": { file: "mechanic.webp", faces: "right", eyes: [610, 305], face: [460, 140, 330, 330] } } },
  announcer: {
    name: "ANNOUNCER",
    color: "#33c4ff",
    side: "right",
    art: {
      "": { file: "announcer.webp", faces: "left", eyes: [395, 230], face: [270, 90, 330, 330] },
      hype: { file: "announcer-hype.webp", faces: "left", eyes: [410, 210], face: [290, 70, 330, 330] },
    },
  },
  narrator: { name: "", color: "#b8b0d8", side: "right" },
  "boss:gravelking": { name: bossName("boss:gravelking"), color: "#c06a2a", side: "right" },
  "boss:metronome": { name: bossName("boss:metronome"), color: "#d6a944", side: "right" },
  "boss:saintrivet": { name: bossName("boss:saintrivet"), color: "#e2dbc6", side: "right" },
  "boss:nullcrown": { name: bossName("boss:nullcrown"), color: "#9a4dff", side: "right" },
};

/** The portrait for a speaker in a mood, if there's art. */
export function portraitOf(who: Speaker, mood = ""): Portrait | null {
  const art = CHARACTERS[who].art;
  return art?.[mood] ?? art?.[""] ?? null;
}

export interface LineOpts {
  /** Which of the speaker's portraits to show (the announcer has "hype"). */
  mood?: string;
  /** Something on screen to point at while the line is up. */
  point?: string;
}

export type Line = [who: Speaker, text: string, opts?: LineOpts];

export interface Scene {
  /** Shown faintly at the top while it plays: where and when. */
  place?: string;
  lines: Line[];
}

// ------------------------------------------------------------------------------------------------ the opening

const OPENING: Scene = {
  place: "THE SCRAPYARD WORKSHOP. NIGHT.",
  lines: [
    ["narrator", "A scrapyard on the edge of town. The workshop lights are still on."],
    ["you", "Come on... come on. Turn over, you heap."],
    ["mechanic", "You'll flood the reactor doing it like that."],
    ["you", "I dug it out from under a ton of scrap. It's a Journeyman. A real one."],
    ["mechanic", "It's a paperweight with legs."],
    ["you", "So you can get it running?"],
    ["mechanic", "...Hand me that spanner. And stop touching things."],
    ["narrator", "Hours later."],
    ["mechanic", "Okay. Try it now."],
    ["narrator", "The Journeyman shudders. Its eye flickers, then glows."],
    ["you", "It's alive! IT'S ALIVE!"],
    ["mechanic", "Barely. What do you even want with a mech?"],
    ["you", "The Pit. Fights every night under the old overpass. I'm going to be famous."],
    ["mechanic", "Famous. In the Pit. Right."],
    ["mechanic", "...Fine. Someone has to keep this thing in one piece. I'm coming with you."],
    ["you", "Then let's go. Tonight."],
  ],
};

// ------------------------------------------------------------------------------------------------ the first bout
// One scene as each round of the scripted bout begins, then the mechanic's short prompts (in tutorial.ts) say what
// to click.

const TUTORIAL: Record<string, Scene> = {
  "tut:r1": {
    place: "THE PIT. YOUR FIRST BOUT.",
    lines: [
      ["announcer", "A fresh face in the Pit tonight, folks! {pilot}... versus TIN CAN!"],
      ["mechanic", "Can you hear me? Good. I'm in your ear the whole fight. Do what I say."],
      ["mechanic", "Every round you get TWO actions: play two cards from your hand into these two slots.", { point: "slots" }],
      ["mechanic", "He plans his two at the same time. Nothing happens until you both lock in, then it all goes off at once."],
      ["mechanic", "Close the gap. STEP forward, then POTSHOT the plate he's about to walk onto."],
    ],
  },
  "tut:r2": {
    lines: [
      ["mechanic", "Ha! You both hit at the same time. Nobody goes first in the Pit."],
      ["mechanic", "See your draw pile? Its top card is face up: that's the card you draw at the end of the round.", { point: "drawpile" }],
      ["mechanic", "That STEP you just drew was sitting there last round. Plan around what's coming."],
      ["mechanic", "Now get in his face. STEP in and JAB him: 2 damage, and it shoves him back a plate."],
    ],
  },
  "tut:r3": {
    lines: [
      ["mechanic", "He shot at where you WERE. Moves happen before strikes, so a STEP can dodge."],
      ["mechanic", "Uh oh. See the glowing plates round the edge? The arena's shrinking. They drop at the end of the round.", { point: "flagged" }],
      ["mechanic", "Anyone standing on one when it drops is out of the fight."],
      ["mechanic", "He's backing off the edge. STEP after him, then GUARD: it takes 1 off every hit in its slot."],
      ["mechanic", "That's the last two cards in your hand. Play them all and you draw back up to full at the end of the round.", { point: "hand" }],
    ],
  },
  "tut:r4": {
    lines: [
      ["mechanic", "A fresh hand. But two POTSHOTs won't do much up close, and there's no STEP in it.", { point: "hand" }],
      ["mechanic", "There's one on top of your pile, though.", { point: "drawpile" }],
      ["mechanic", "So, RECALIBRATE. Mark the cards you don't want. It takes both your actions: at the end of the round you repair 1, discard them and draw back up to full.", { point: "recal" }],
    ],
  },
  "tut:r5": {
    lines: [
      ["mechanic", "Ow. Recalibrating leaves you wide open, and he knew it."],
      ["mechanic", "Worse, he knocked you onto a dropping plate. Good thing you drew that STEP.", { point: "hand" }],
      ["mechanic", "STEP back off it, then JAB him onto the glowing plate behind him. A guard won't stop a shove."],
    ],
  },
  "tut:win": {
    lines: [
      ["announcer", "RING OUT! TIN CAN DROPS OUT OF THE FIGHT! Your winner... {pilot}!", { mood: "hype" }],
      ["mechanic", "Hah! You actually did it. First fight, first win."],
      ["you", "Told you. Famous."],
      ["mechanic", "Twelve people saw it. But it's a start. Let's go spend that purse."],
    ],
  },
  "tut:sd1": {
    lines: [
      ["mechanic", "WHOA. Whoa whoa whoa. What are you doing?"],
      ["mechanic", "I spent all night getting that thing to turn ON. You are not blowing it up in your first fight."],
    ],
  },
  "tut:sd2": { lines: [["mechanic", "Stop. Touching. The skull."]] },
};

// ------------------------------------------------------------------------------------------------ the workshop
// After the first win. Each plays once, as the player reaches that step.

const WORKSHOP: Record<string, Scene> = {
  "ws:intro": {
    place: "BACK AT THE WORKSHOP.",
    lines: [
      ["mechanic", "Purse money! Good, because that Journeyman is held together with tape."],
      ["mechanic", "Let's get you a proper part. Head into the WORKSHOP.", { point: "workshop" }],
    ],
  },
  "ws:shop": {
    lines: [
      ["mechanic", "Your mech's on the left. Parts for sale are on the right.", { point: "shop" }],
      ["mechanic", "Every part puts new cards in your deck. Pick one you can afford and drag it onto your mech."],
    ],
  },
  "ws:pay": { lines: [["mechanic", "Suits you. Now pay for it before the vendor notices."]] },
  "ws:fit": { lines: [["mechanic", "It's yours, but it's sitting on the bench. Drag it onto one of your hardpoints."]] },
  "ws:deck": {
    lines: [
      ["mechanic", "Most parts bring new cards, and they go straight into your deck."],
      ["mechanic", "Open the DECK and make it yours. Put a card in, take one out. Your call.", { point: "deck" }],
    ],
  },
  "ws:done": {
    lines: [
      ["mechanic", "There. Now it's a fighting machine. Well. A machine that fights."],
      ["mechanic", "That's all I can teach you. Win fights, put on a show, and they'll learn your name."],
    ],
  },
};

// ------------------------------------------------------------------------------------------------ the leagues
// Each league: its intro (with that league's new system), the champion's first look at you (midway to the mark),
// the challenge (the mark reached), and the end (after the title bout is won).

const LEAGUE_SCENES: Record<string, Scene> = {
  "league:pit:intro": {
    place: "THE PIT.",
    lines: [
      ["announcer", "Welcome to the Pit! No rules, no refunds, no mercy!", { mood: "hype" }],
      ["mechanic", "Every win gets you fame. Win with style and the crowd gives you more. Lose and they forget you."],
      ["mechanic", "Get famous enough and {champ} has to notice you. He runs this place."],
      ["you", "Then I'll make him notice."],
    ],
  },
  "league:pit:midway": {
    lines: [
      ["boss:gravelking", "So you're the new kid everyone's whispering about."],
      ["you", "And you are?"],
      ["boss:gravelking", "The one who owns this pit. Enjoy the cheering while it lasts, {pilot}."],
      ["boss:gravelking", "I'll be watching."],
    ],
  },
  "league:pit:challenge": {
    lines: [
      ["announcer", "The crowd wants it! {champ} has accepted a challenge from... {pilot}!", { mood: "hype" }],
      ["boss:gravelking", "You've made enough noise. Come down to the ring and I'll shut you up myself."],
      ["mechanic", "That's a title bout. One on one. Win it and we're out of this hole."],
      ["mechanic", "Lose it and the crowd turns on you. Get the mech ready first."],
    ],
  },
  "league:pit:end": {
    lines: [
      ["mechanic", "Champion of the Pit. I never thought I'd say that."],
      ["narrator", "A message arrives. A league scout was in the crowd."],
      ["mechanic", "The {next} wants you. Real arenas. Real sponsors."],
      ["you", "Then let's go."],
    ],
  },

  "league:regional:intro": {
    place: "THE REGIONAL LEAGUE.",
    lines: [
      ["announcer", "Welcome to the Regional League! Tonight's card is stacked, folks!", { mood: "hype" }],
      ["mechanic", "Bigger crowds, bigger purses. A win's worth ten times the fame now."],
      ["mechanic", "And the makers are watching. Every part maker in the region wants winners flying their gear."],
      ["mechanic", "Fly their parts and win, and they'll like you. Like you enough and you get better parts, discounts... a sponsor."],
      ["mechanic", "Take a look at the MAKERS board.", { point: "makers" }],
    ],
  },
  "rep:makers": {
    lines: [
      ["mechanic", "This is your standing with each maker. Buy their parts and win with them to earn reputation."],
      ["mechanic", "CUSTOMER unlocks their better parts. PARTNER takes 10% off. At the top, they'll offer to sponsor you."],
      ["mechanic", "A sponsor pays you every fight, but their rival won't like you much. Choose carefully."],
      ["mechanic", "Makers post CONTRACTS on the fight board too: win their way for a bonus."],
    ],
  },
  "league:regional:midway": {
    lines: [
      ["boss:metronome", "One. Two. One. Two. You fight like a drum with a hole in it."],
      ["you", "Who are you?"],
      ["boss:metronome", "The regional champion. I have watched every fight you've had. You are off the beat."],
      ["boss:metronome", "Keep winning. I want to see if you find the rhythm before I find you."],
    ],
  },
  "league:regional:challenge": {
    lines: [
      ["announcer", "It's official! {champ} will defend the regional title against {pilot}!"],
      ["boss:metronome", "You have the fame. Now let's see if you have the timing."],
    ],
  },
  "league:regional:end": {
    lines: [
      ["mechanic", "Regional champion! The sponsors are calling. The papers are calling. My mother called."],
      ["narrator", "An invitation arrives from the {next}."],
      ["you", "Nationals. This is it."],
    ],
  },

  "league:national:intro": {
    place: "THE NATIONAL LEAGUE.",
    lines: [
      ["announcer", "The National League! The brightest lights! The biggest names!", { mood: "hype" }],
      ["mechanic", "Every fight's on national broadcast now. Ten times the fame again."],
      ["mechanic", "The pilots here are pros. They scout you and they counter you. Don't get predictable."],
      ["mechanic", "And they hold grudges. Beat someone here and they'll be back for you."],
    ],
  },
  "rivals:intro": {
    lines: [
      ["announcer", "Bad blood on tonight's card! Someone's been asking for {pilot} by name!"],
      ["mechanic", "That's a GRUDGE MATCH. A named rival, and they've been watching your fights.", { point: "fights" }],
      ["mechanic", "Beat them and they come back built to counter whatever parts you lean on most."],
      ["you", "So I keep beating them."],
      ["mechanic", "Or you keep changing it up. Rivals have long memories."],
    ],
  },
  "league:national:midway": {
    lines: [
      ["boss:saintrivet", "Child. Your name is in every prayer the crowd says."],
      ["boss:saintrivet", "Pride is a cracked plate, {pilot}. I have watched greater pilots fall through it."],
      ["boss:saintrivet", "Win, if you must. I will be waiting at the end."],
    ],
  },
  "league:national:challenge": {
    lines: [
      ["announcer", "The Saint descends! {champ} will face {pilot} for the national crown!"],
      ["boss:saintrivet", "Come, then. Let us see what you are made of."],
    ],
  },
  "league:national:end": {
    lines: [
      ["mechanic", "National champion. Kid... you're famous. Actually famous."],
      ["you", "Not yet. There's one more."],
      ["narrator", "{next}. The global league. The best pilots on the planet."],
    ],
  },

  "league:crucible:intro": {
    place: "THE CRUCIBLE.",
    lines: [
      ["announcer", "Live from the Crucible, broadcasting to the whole world!"],
      ["mechanic", "This is it. The best pilots alive, and every one of them wants your head."],
      ["mechanic", "Win here and they'll never forget your name."],
      ["mechanic", "And there's the Hall of Champions. The greatest pilots who ever lived, and their mechs, kept running."],
    ],
  },
  "hall:intro": {
    place: "THE HALL OF CHAMPIONS.",
    lines: [
      ["announcer", "Ladies and gentlemen... the Hall of Champions is OPEN!", { mood: "hype" }],
      ["announcer", "Legends of the arena, back in the ring for one night only. Who dares?"],
      ["mechanic", "Every world champion's mech is kept here, and their pilots still fly them in exhibitions.", { point: "fights" }],
      ["mechanic", "One legend at a time. Beat one and your name goes up beside theirs, and the crowd pays you twice."],
      ["you", "Then let's make some history."],
    ],
  },
  "league:crucible:midway": {
    lines: [
      ["boss:nullcrown", "..."],
      ["you", "Are you going to say something?"],
      ["boss:nullcrown", "Your name. It is loud. Names that loud are always silenced."],
      ["boss:nullcrown", "I will see you soon, {pilot}."],
    ],
  },
  "league:crucible:challenge": {
    lines: [
      ["announcer", "The one we've all been waiting for! {champ} defends the world title against {pilot}!", { mood: "hype" }],
      ["boss:nullcrown", "Come. Be forgotten."],
    ],
  },
  "league:crucible:end": {
    lines: [
      ["announcer", "{pilot} is the champion of the world!", { mood: "hype" }],
      ["mechanic", "We did it. From a scrap heap to the top of the world."],
    ],
  },
};

// ------------------------------------------------------------------------------------------------ title bouts
// They play during the champion's duel, on every try: as it starts, when the champion first takes damage, when they
// fall to half Structure, and when it ends.

const BOSS_SCENES: Record<string, Scene> = {
  "boss:gravelking:start": {
    lines: [
      ["boss:gravelking", "Welcome to my throne room, {pilot}."],
      ["you", "Nice chair. I'll take it."],
      ["boss:gravelking", "Hah! Come and try."],
    ],
  },
  "boss:gravelking:hit": { lines: [["boss:gravelking", "You scratched the paint. Nobody scratches the paint."]] },
  "boss:gravelking:half": {
    lines: [
      ["boss:gravelking", "Enough playing. NOW you get the King!"],
      ["mechanic", "He's hurt! Keep the pressure on!"],
    ],
  },
  "boss:gravelking:win": {
    lines: [
      ["boss:gravelking", "...The crown's yours, kid. For what it's worth down here."],
      ["announcer", "A new champion of the Pit!", { mood: "hype" }],
    ],
  },
  "boss:gravelking:lose": {
    lines: [
      ["boss:gravelking", "Back to the bottom of the card. Come back when you've grown up."],
      ["mechanic", "Shake it off. We fix the mech, we win some fights, we come back."],
    ],
  },

  "boss:metronome:start": {
    lines: [
      ["boss:metronome", "Every fight has a tempo. I set it."],
      ["you", "Then I'll break it."],
    ],
  },
  "boss:metronome:hit": { lines: [["boss:metronome", "...Off the beat. Interesting."]] },
  "boss:metronome:half": { lines: [["boss:metronome", "Fine. Double time."]] },
  "boss:metronome:win": { lines: [["boss:metronome", "You found the rhythm. Go on. The nationals are waiting."]] },
  "boss:metronome:lose": {
    lines: [
      ["boss:metronome", "Too slow. Come back when you can keep time."],
      ["mechanic", "We'll get the next one. Back to the board."],
    ],
  },

  "boss:saintrivet:start": {
    lines: [
      ["boss:saintrivet", "Kneel, and this ends quickly."],
      ["you", "I don't kneel."],
    ],
  },
  "boss:saintrivet:hit": { lines: [["boss:saintrivet", "A crack in the reliquary. You will pay for that."]] },
  "boss:saintrivet:half": { lines: [["boss:saintrivet", "The faithful do not fall! Not yet!"]] },
  "boss:saintrivet:win": { lines: [["boss:saintrivet", "...Go, then. The world is yours to lose."]] },
  "boss:saintrivet:lose": {
    lines: [
      ["boss:saintrivet", "Return when you have learned humility."],
      ["mechanic", "Humility my foot. Fix the mech, we go again."],
    ],
  },

  "boss:nullcrown:start": {
    lines: [
      ["boss:nullcrown", "Every champion before you is a name nobody remembers."],
      ["you", "They'll remember mine."],
    ],
  },
  "boss:nullcrown:hit": { lines: [["boss:nullcrown", "Hm."]] },
  "boss:nullcrown:half": { lines: [["boss:nullcrown", "So. You are real."]] },
  "boss:nullcrown:win": { lines: [["boss:nullcrown", "...Remembered. For now."]] },
  "boss:nullcrown:lose": {
    lines: [
      ["boss:nullcrown", "Forgotten. As promised."],
      ["mechanic", "Not forgotten. Not by me. Get up, we go again."],
    ],
  },
};

// ------------------------------------------------------------------------------------------------ the end

const FINALE: Scene = {
  place: "THE SCRAPYARD WORKSHOP. NIGHT.",
  lines: [
    ["narrator", "Back at the scrapyard. The workshop lights are still on."],
    ["mechanic", "Remember when this thing wouldn't even turn on?"],
    ["you", "I remember you calling it a paperweight."],
    ["mechanic", "It was a paperweight. You made it something else."],
    ["mechanic", "So. What now, champ?"],
    ["you", "Now everyone wants a shot at the title."],
    ["you", "Let them come."],
  ],
};

export const SCENES: Record<string, Scene> = {
  opening: OPENING,
  ...TUTORIAL,
  ...WORKSHOP,
  ...LEAGUE_SCENES,
  ...BOSS_SCENES,
  finale: FINALE,
};

/** The scene ids for one league, in the order they play. */
export const leagueScene = (league: League, beat: "intro" | "midway" | "challenge" | "end"): string => `league:${league}:${beat}`;
/** A title bout scene: the champion's id is a boss id (boss:gravelking). */
export const bossScene = (bossId: string, beat: "start" | "hit" | "half" | "win" | "lose"): string => `${bossId}:${beat}`;
