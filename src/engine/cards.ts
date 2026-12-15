// Decks. Every pilot fights with a deck: they hold a hand, play cards from it into their action slots, and draw at
// the end of each round. What each card does is in carddefs.ts and resolve.ts; this file only moves cards between
// piles.

import type { CardId } from "./types";

/** What a viewer sees in place of a card they aren't allowed to see. */
export const HIDDEN = "hidden" as const;
export type CardSlot = CardId | typeof HIDDEN;

export interface Deck {
  /** Top of the pile is the end of the array. The order is secret, even from the owner (bar the top card, when the
   *  match shows it: MatchState.peek). */
  draw: CardSlot[];
  /** Secret from rivals. */
  hand: CardSlot[];
  /** Public. */
  discard: CardId[];
}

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

/** Moves one copy of a card out of the hand. False if the hand doesn't hold it. */
export function takeFromHand(d: Deck, card: CardId): boolean {
  const i = d.hand.indexOf(card);
  if (i < 0) return false;
  d.hand.splice(i, 1);
  return true;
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

/**
 * What `viewer` may see of a deck: the draw order is hidden (but for the top card, to its owner, with `top`), and so
 * is a rival's hand except peeked cards.
 */
export function redactDeck(d: Deck, own: boolean, peek: readonly CardId[] = [], top = false): Deck {
  const shown = [...peek];
  const last = d.draw.length - 1;
  return {
    draw: d.draw.map((c, i) => (own && top && i === last ? c : HIDDEN)),
    hand: own
      ? [...d.hand]
      : d.hand.map((c) => {
          const i = shown.indexOf(c as CardId);
          if (i < 0) return HIDDEN;
          shown.splice(i, 1);
          return c;
        }),
    discard: [...d.discard],
  };
}
