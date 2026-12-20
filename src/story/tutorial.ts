// The career's first bout: a fully scripted five-round duel against TIN CAN in a small Pit. Every card both pilots
// hold and draw is fixed, the rival plays a set plan each round, and the player is walked through theirs one click at
// a time (the client's tutor gates every card, plate and button against TUTORIAL_ROUNDS). It plays under the standard
// rules (draw 1 a round, no refill, next card shown, RECALIBRATE takes both actions and repairs 1, LURCH on) and
// teaches them in order: two actions a round, simultaneous resolution, the next card, moves before strikes, the
// shrinking arena, the hand running dry, RECALIBRATE and LURCH, ending with the player ringing TIN CAN out.
//
// The plan, round by round (you start at 0,2 facing north, TIN CAN at 0,-2):
//   1. You STEP to 0,1 and POTSHOT 0,-1; he STEPs to 0,-1 and POTSHOTs 0,1. Both hit: 3 each.
//   2. You STEP to the centre and JAB him; his POTSHOT hits where you were and he GUARDs: he drops to 2 and is
//      shoved back to 0,-2. The outer ring is flagged.
//   3. You STEP to 1,-1 and GUARD; he STEPs off the edge to 0,-1 and GUARDs. The outer ring drops; ring 2's
//      corners are flagged. You draw 1: one card left in hand.
//   4. RECALIBRATE. He JABs you onto 2,-1 (you're at 1, then repair to 2). The corners drop and the rest of ring 2
//      is flagged, under you, and the full hand you draw has no STEP.
//   5. You flip a card to LURCH back to 1,-1 (after his strikes), then JAB him onto the flagged -1,-1. Guarding, he
//      takes 1, and drops with the plate: a ring-out.

import { LURCH, IDLE, newMatch, eq, type Action, type CardId, type Hex, type Loadout, type MatchState, type Plan } from "../engine";

/** The tutorials: this scripted first bout and the workshop walk-through after it. Off, a new career starts with
 *  them done and a save still in one skips it on load. */
export const TUTORIAL_ON = true;

export const TUTORIAL_RIVAL = { name: "TIN CAN", mechName: "TIN CAN" };
export const TUTORIAL_VENUE = "pit";
export const TUTORIAL_RADIUS = 3;
/** The outer ring is flagged at the end of this round. */
export const TUTORIAL_CULL = 2;

const h = (q: number, r: number): Hex => ({ q, r });

export const TUTORIAL_START = { you: h(0, 2), rival: h(0, -2) };

/** Your opening hand, and then your draw pile, the next card first. */
export const YOUR_HAND: CardId[] = ["step", "potshot", "jab", "guard"];
export const YOUR_DRAWS: CardId[] = ["step", "step", "potshot", "jab", "guard", "potshot", "step", "jab"];
const RIVAL_HAND: CardId[] = ["step", "potshot", "potshot", "guard"];
const RIVAL_DRAWS: CardId[] = ["step", "guard", "jab", "guard", "step", "jab"];

/** TIN CAN's plan each round. */
export const RIVAL_SCRIPT: Plan[] = [
  [{ kind: "step", dir: 3, dist: 1 }, { kind: "potshot", targets: [h(0, 1), h(1, 0)] }],
  [{ kind: "potshot", targets: [h(0, 1), h(1, 0)] }, { kind: "guard" }],
  [{ kind: "step", dir: 3, dist: 1 }, { kind: "guard" }],
  [{ kind: "jab", dir: 2 }, IDLE],
  [IDLE, { kind: "guard" }],
];

/** A stock Journeyman with the stock deck: TIN CAN's mech. */
export const TUTORIAL_RIVAL_LOADOUT: Loadout = { frame: "journeyman", mk: 1, slots: [null, null, null, null, null], deck: ["step", "step", "step", "jab", "jab", "potshot", "potshot", "guard"] };

/** One card the player must play, and the coach's prompts for it. */
export interface TutorMove {
  card: CardId;
  /** Moves and JAB: the direction. */
  dir?: number;
  /** POTSHOT: the plate to pick first (then any second plate, or the same one again to fire). */
  first?: Hex;
  /** Before the card is picked up. */
  say: string;
  /** Once it's picked up: where to put it. */
  aim?: string;
}

export interface TutorRound {
  round: number;
  /** The two cards to play, or "recal" for a RECALIBRATE. */
  moves: [TutorMove, TutorMove] | "recal";
  recal?: string;
  /** A RECALIBRATE: the cards to mark to discard, and what to say while some are left to mark. */
  toss?: CardId[];
  tossSay?: string;
  lock: string;
}

export const TUTORIAL_ROUNDS: TutorRound[] = [
  {
    round: 1,
    moves: [
      { card: "step", dir: 0, say: "PLAY STEP: DRAG IT ONTO THE MARKED PLATE, OR CLICK IT AND THEN THE PLATE.", aim: "NOW CLICK THE MARKED PLATE." },
      { card: "potshot", first: h(0, -1), say: "NOW POTSHOT. AIM WHERE HE'S GOING, NOT WHERE HE IS.", aim: "PICK THE MARKED PLATE. CLICK IT AGAIN TO FIRE, OR PICK A SECOND PLATE." },
    ],
    lock: "BOTH SLOTS ARE FULL. LOCK IN.",
  },
  {
    round: 2,
    moves: [
      { card: "step", dir: 0, say: "STEP INTO THE MIDDLE.", aim: "CLICK THE MARKED PLATE." },
      { card: "jab", dir: 0, say: "NOW JAB HIM.", aim: "CLICK HIM TO JAB: 2 DAMAGE AND A SHOVE." },
    ],
    lock: "LOCK IN.",
  },
  {
    round: 3,
    moves: [
      { card: "step", dir: 1, say: "STEP AFTER HIM. STAY OFF THE GLOWING RING.", aim: "CLICK THE MARKED PLATE." },
      { card: "guard", say: "NOW GUARD: 1 LESS DAMAGE FROM EACH HIT THIS SLOT.", aim: "CLICK ABOVE YOUR HAND TO PLAY IT." },
    ],
    lock: "LOCK IN.",
  },
  { round: 4, moves: "recal", recal: "ONE CARD LEFT. PRESS RECALIBRATE.", lock: "LOCK IN. IT ALL HAPPENS AT THE END OF THE ROUND." },
  {
    round: 5,
    moves: [
      { card: LURCH, dir: 5, say: "RIGHT-CLICK ANY CARD TO FLIP IT TO LURCH (ON TOUCH: PRESS AND HOLD).", aim: "LURCH ONTO THE MARKED PLATE." },
      { card: "jab", dir: 5, say: "NOW JAB HIM ONTO THE GLOWING PLATE.", aim: "CLICK HIM TO JAB." },
    ],
    lock: "LOCK IN AND FINISH IT.",
  },
];

export const tutorRound = (round: number): TutorRound | null => TUTORIAL_ROUNDS.find((r) => r.round === round) ?? null;

/** Is this the card the move asks for? (A LURCH is flipped from any card: the tutor checks that itself.) */
export const cardOk = (m: TutorMove, id: CardId): boolean => m.card === id;

/** Does this order (or, for a POTSHOT being aimed, the picks so far) do what the move asks? */
export function actionOk(m: TutorMove, a: Action | null | undefined): boolean {
  if (!a || a.kind !== m.card) return false;
  if (m.dir !== undefined && a.dir !== m.dir) return false;
  if (m.first && !(a.targets ?? []).some((t) => eq(t, m.first!))) return false;
  return true;
}

/** Does the plan as it stands match the round? */
export function planOk(r: TutorRound, slots: readonly (Action | null)[]): boolean {
  if (r.moves === "recal") return !!slots[0]?.recal && tossLeft(r, slots[0]?.toss ?? []).length === 0 && (slots[0]?.toss ?? []).length === (r.toss ?? []).length;
  return r.moves.every((m, k) => actionOk(m, slots[k]));
}

/** A RECALIBRATE round's cards still to mark, given those marked so far. */
export function tossLeft(r: TutorRound, marked: readonly CardId[]): CardId[] {
  const left = [...(r.toss ?? [])];
  for (const c of marked) {
    const i = left.indexOf(c);
    if (i >= 0) left.splice(i, 1);
  }
  return left;
}

/** The scripted match, ready to resume from round 1. `you` and `rival` are the two seats' ids. */
export function tutorialMatch(you: string, rival: string, yours: Loadout): MatchState {
  const s = newMatch([you, rival], 1, {}, "cards", {
    loadouts: { [you]: yours, [rival]: TUTORIAL_RIVAL_LOADOUT },
    venue: TUTORIAL_VENUE,
    radius: TUTORIAL_RADIUS,
    peek: true,
    lurch: true,
    empty: "none",
    roundDraw: 1,
    recalRule: "both",
  });
  s.cullFrom = TUTORIAL_CULL;
  const [me, foe] = s.mechs;
  me.pos = { ...TUTORIAL_START.you };
  me.facing = 0;
  foe.pos = { ...TUTORIAL_START.rival };
  foe.facing = 3;
  const deal = (hand: CardId[], draws: CardId[]) => ({ hand: [...hand], draw: [...draws].reverse(), discard: [] as CardId[] });
  me.cards = deal(YOUR_HAND, YOUR_DRAWS);
  me.deckList = [...YOUR_HAND, ...YOUR_DRAWS].sort();
  foe.cards = deal(RIVAL_HAND, RIVAL_DRAWS);
  foe.deckList = [...RIVAL_HAND, ...RIVAL_DRAWS].sort();
  return s;
}

/** The player's plan for a round, as the tutor will have them play it (for tests and the dev autopilot). */
export function scriptedPlan(round: number): Plan {
  const r = tutorRound(round);
  if (!r) return [IDLE, IDLE];
  if (r.moves === "recal") return [{ kind: "idle", recal: true, toss: [...(r.toss ?? [])] }, { kind: "idle", recal: true }];
  return r.moves.map((m): Action => {
    if (m.card === LURCH) return { kind: LURCH, dir: m.dir, dist: 1, of: "guard" };
    if (m.first) return { kind: m.card, targets: [m.first] };
    if (m.card === "step") return { kind: "step", dir: m.dir, dist: 1 };
    return m.dir !== undefined ? { kind: m.card, dir: m.dir } : { kind: m.card };
  }) as Plan;
}
