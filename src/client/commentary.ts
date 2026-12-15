// What the announcer says during a match. The big centred title cards say only what happened ("RING OUT"); the
// colour comes from him, in a speech box by his portrait in the corner. PLACEHOLDER lines until the script.
//
// {name} is the pilot the moment is about, {other} the one who did it.

export type CallKind =
  | "start"
  | "bigHit"
  | "lastLegs"
  | "guarded"
  | "miss"
  | "parry"
  | "selfHit"
  | "bump"
  | "mine"
  | "pillar"
  | "read"
  | "flag"
  | "cull"
  | "recal"
  | "ringout"
  | "destroyed"
  | "double"
  | "replay"
  | "ringoutReplay"
  | "highlights"
  | "win"
  | "decision"
  | "draw";

/** How much a moment matters: a bigger one talks over a smaller one. */
export const PRIORITY: Record<CallKind, number> = {
  start: 2,
  bigHit: 2,
  lastLegs: 3,
  guarded: 1,
  miss: 1,
  parry: 2,
  selfHit: 2,
  bump: 1,
  mine: 2,
  pillar: 1,
  read: 1,
  flag: 1,
  cull: 1,
  recal: 1,
  ringout: 4,
  destroyed: 4,
  double: 4,
  replay: 5,
  ringoutReplay: 5,
  highlights: 5,
  win: 6,
  decision: 6,
  draw: 6,
};

/** The hyped portrait for these. */
const HYPE = new Set<CallKind>(["bigHit", "lastLegs", "parry", "mine", "ringout", "destroyed", "double", "replay", "ringoutReplay", "win"]);

const LINES: Record<CallKind, string[]> = {
  start: ["Pilots, get your orders in!", "Let's get it on!", "Lights up, folks! Here we go!", "The crowd's on its feet!"],
  bigHit: ["That one's gonna sting!", "Oof! Felt that from up here!", "Right in the armour!", "{name} is seeing stars!", "What a wallop from {other}!"],
  lastLegs: ["{name} is hanging on by a thread!", "One more like that and {name}'s done!", "{name} is running on fumes!"],
  guarded: ["{name} shrugs it off!", "Good guard from {name}!", "Barely a scratch!"],
  miss: ["Swing and a miss!", "Whiff! Nothing but air!", "{name} wasn't there!"],
  parry: ["Parried! What reflexes!", "Steel on steel! {name} turns it aside!"],
  selfHit: ["Ouch! That's self-inflicted!", "{name} hurt themselves in the confusion!"],
  bump: ["Head-on collision!", "Bumper cars, folks!", "Nobody gives an inch!"],
  mine: ["Boom! Watch your step, {name}!", "{name} found the mine the hard way!"],
  pillar: ["There goes the scenery!", "Somebody's paying for that pillar!"],
  read: ["{other} saw that coming a mile off!", "Read like a book!", "{other} is a mind reader!"],
  flag: ["The floor's going! Mind your feet!", "The edge is closing in!"],
  cull: ["Down goes the outer ring!", "Less room to run now!"],
  recal: ["{name} takes a breather!", "{name} is reloading. Brave or desperate?"],
  ringout: ["Off the edge and out!", "See you next week, {name}!", "{name} takes the long way down!"],
  destroyed: ["Scrap metal!", "{name} is a wreck!", "Somebody call a tow truck for {name}!"],
  double: ["Two down at once! Unbelievable!", "A double! The crowd goes wild!"],
  replay: ["Let's get a replay of that!", "Roll the tape!", "We have got to see that again!", "One more time, folks!", "Oh, you need to see this!"],
  ringoutReplay: ["Right off the edge! Roll the tape!", "Let's see that fall again!"],
  highlights: ["Let's relive the big moments!", "What a night! Here are the highlights!"],
  win: ["What a fight! {name} takes it!", "{name} is the last one standing!", "Give it up for {name}!"],
  decision: ["It goes to the judges... and it's {name}!", "Down to the final bell! {name} wins on Structure!"],
  draw: ["Nobody wins tonight!", "A dead heat! I don't believe it!"],
};

const turn = new Map<CallKind, number>();

/** The next line for a moment (they take turns), filled in, in capitals, with its mood. */
export function callLine(kind: CallKind, vars: { name?: string; other?: string } = {}): { text: string; mood: "" | "hype"; pri: number } {
  const pool = LINES[kind];
  const k = turn.get(kind) ?? Math.floor(Math.random() * pool.length);
  turn.set(kind, k + 1);
  const text = pool[k % pool.length].replace(/\{(\w+)\}/g, (_, v: string) => (vars as Record<string, string | undefined>)[v] ?? "SOMEONE");
  return { text: text.toUpperCase(), mood: HYPE.has(kind) ? "hype" : "", pri: PRIORITY[kind] };
}
