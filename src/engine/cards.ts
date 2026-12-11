// Decks. Every pilot fights with a deck: each round they draw a hand, play cards into their action slots (or PASS),
// and discard the rest. A card is a move: playing it is the same as planning that move, so the resolver itself only
// needs to know which moves a hand allows.

import type { MoveId } from "./types";

/** A card names the move it plays. PASS is not a card: it is the idle action, always available. */
export type CardId = Exclude<MoveId, "idle">;

/** What a viewer sees in place of a card they aren't allowed to see. */
export const HIDDEN = "hidden" as const;
export type CardSlot = CardId | typeof HIDDEN;

export interface Deck {
  /** Top of the pile is the end of the array. The order is secret, even from the owner. */
  draw: CardSlot[];
  /** Secret from rivals. */
  hand: CardSlot[];
  /** Public. */
  discard: CardId[];
}

export const HAND_SIZE = 4;
export const MIN_DECK = 8;
export const MAX_DECK = 20;
export const MAX_COPIES = 3;

/** The deck every pilot starts with: two of each basic card. */
export const BASIC_DECK: CardId[] = ["dash", "dash", "swipe", "swipe", "missile", "missile", "brace", "brace"];

// ---------------------------------------------------------------------------------------- seeded randomness

/** One step of mulberry32 with explicit state, so the match can carry its RNG and stay a pure value. */
export function rngNext(state: number): [value: number, next: number] {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

/** Fisher-Yates with the match RNG. Returns the shuffled copy and the RNG state after it. */
export function shuffle<T>(xs: readonly T[], rng: number): [T[], number] {
  const out = [...xs];
  let s = rng;
  for (let i = out.length - 1; i > 0; i--) {
    let v: number;
    [v, s] = rngNext(s);
    const j = Math.floor(v * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return [out, s];
}

// ---------------------------------------------------------------------------------------- deck operations

export function newDeck(cards: readonly CardId[], rng: number): [Deck, number] {
  const [draw, next] = shuffle(cards, rng);
  return [{ draw, hand: [], discard: [] }, next];
}

export function cloneDeck(d: Deck): Deck {
  return { draw: [...d.draw], hand: [...d.hand], discard: [...d.discard] };
}

/** Draws up to `n` cards into the hand, shuffling the discard pile into a new draw pile when it runs out. */
export function drawCards(d: Deck, n: number, rng: number): number {
  let s = rng;
  for (let i = 0; i < n; i++) {
    if (!d.draw.length) {
      if (!d.discard.length) break;
      [d.draw, s] = shuffle(d.discard, s);
      d.discard = [];
    }
    d.hand.push(d.draw.pop()!);
  }
  return s;
}

/** End of round: the played cards and the rest of the hand all go to the discard pile. */
export function discardHand(d: Deck): void {
  for (const c of d.hand) if (c !== HIDDEN) d.discard.push(c);
  d.hand = [];
}

/** How many of each card a hand holds. */
export function handCounts(hand: readonly CardSlot[]): Map<CardId, number> {
  const out = new Map<CardId, number>();
  for (const c of hand) if (c !== HIDDEN) out.set(c, (out.get(c) ?? 0) + 1);
  return out;
}

/** True if the hand holds every card in `plays` (repeats need repeated copies). */
export function handAllows(hand: readonly CardSlot[], plays: readonly CardId[]): boolean {
  const left = handCounts(hand);
  for (const p of plays) {
    const n = left.get(p) ?? 0;
    if (n <= 0) return false;
    left.set(p, n - 1);
  }
  return true;
}

/** Checks a deck list against the deck-building rules. Returns a reason, or null if it is legal. */
export function deckProblem(cards: readonly CardId[], allowed: ReadonlySet<CardId>): string | null {
  if (cards.length < MIN_DECK) return `a deck needs at least ${MIN_DECK} cards`;
  if (cards.length > MAX_DECK) return `a deck holds at most ${MAX_DECK} cards`;
  const counts = handCounts(cards);
  for (const [c, n] of counts) {
    if (!allowed.has(c)) return `${c} isn't available to this mech`;
    if (n > MAX_COPIES) return `at most ${MAX_COPIES} copies of ${c}`;
  }
  return null;
}

/** What `viewer` may see of a deck: the draw order is always hidden, and so is a rival's hand. */
export function redactDeck(d: Deck, own: boolean): Deck {
  return {
    draw: d.draw.map(() => HIDDEN),
    hand: own ? [...d.hand] : d.hand.map(() => HIDDEN),
    discard: [...d.discard],
  };
}
