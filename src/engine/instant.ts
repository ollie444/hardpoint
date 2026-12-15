// Planning moves resolve during planning, as they are made: the Instant cards (Overclock, Quick Draw, Forecast and
// Reboot) and RECALIBRATE. They change the pilot's hand and private state right away, so the server (or the solo
// room) applies them and sends the pilot their updated view. Rivals see none of it until the reveal: their view of
// the pilot's piles stays as it was when planning began (Private.seen).

import type { CardId, MatchState, Mech } from "./types";
import { CARDS, cardAp } from "./carddefs";
import { allowedCards, cardLevel } from "./kit";
import { drawCards, handCounts, takeFromHand, HIDDEN } from "./cards";
import { handLimit, lockedSlots, MAX_FREE_INSTANTS } from "./resolve";

export type PlanningMove =
  /** Play an Instant card from the hand. */
  | { kind: "instant"; card: CardId }
  /** Forecast: the new order of the cards it showed, as indexes into priv.top (top card first). */
  | { kind: "order"; order: number[] }
  /**
   * RECALIBRATE: spend the next free slot (normally slot 1) to discard `toss` from the hand and draw back up to the
   * hand limit, at once. It shows new cards, so it can't be taken back. Once a round.
   */
  | { kind: "recal"; toss: CardId[] };

/** Free slots left this round for cards that cost AP. */
export function freeSlots(s: MatchState, m: Mech): number {
  return Math.max(0, 2 - lockedSlots(s, m) - m.priv.spent.length - (m.priv.recal ? 1 : 0));
}

/**
 * Why this pilot can't RECALIBRATE right now, or null if they can. With `toss` (the cards to discard), it must also
 * do something: discard a card, or draw at least one.
 */
export function recalProblem(s: MatchState, m: Mech, toss?: readonly CardId[]): string | null {
  if (s.mode !== "cards" || !m.cards || !m.alive || s.over) return "no cards in play";
  if (m.priv.recal) return "already recalibrated this round";
  if (freeSlots(s, m) < 1) return "no free slot";
  if (!toss) return null;
  const left = handCounts(m.cards.hand);
  for (const c of toss) {
    const n = left.get(c) ?? 0;
    if (n <= 0) return "can only discard cards in your hand";
    left.set(c, n - 1);
  }
  if (!toss.length && m.cards.hand.length >= handLimit(m)) return "hand full: mark cards to discard";
  if (!toss.length && recalDraws(m, 0) === 0) return "no cards left to draw";
  return null;
}

/** How many cards a RECALIBRATE that discards `toss` would draw (the piles can run short of the limit). */
export function recalDraws(m: Mech, toss: number): number {
  const d = m.cards;
  if (!d) return 0;
  const keep = d.hand.length - toss;
  return Math.max(0, Math.min(handLimit(m) - keep, d.draw.length + d.discard.length + toss));
}

/** Why an Instant can't be played right now, or null if it can. */
export function instantProblem(s: MatchState, m: Mech, card: CardId): string | null {
  const def = CARDS[card];
  if (!def || def.phase !== "instant") return "not an Instant card";
  if (s.mode !== "cards" || !m.cards || !m.alive || s.over) return "no cards in play";
  if (!m.kit || !allowedCards(m.kit).has(card)) return "that card needs its module";
  if (!(handCounts(m.cards.hand).get(card) ?? 0)) return "not in your hand";
  const ap = cardAp(card, cardLevel(m.kit, card));
  if (ap === 0) {
    if (m.priv.instants.includes(card)) return "each 0 AP card once per round";
    if (m.priv.instants.length >= MAX_FREE_INSTANTS) return `at most ${MAX_FREE_INSTANTS} 0 AP cards per round`;
  } else if (freeSlots(s, m) < ap) return "no free slot";
  return null;
}

/** Applies a planning move for pilot `id`, changing `s` in place. Returns an error, or null. */
export function applyPlanning(s: MatchState, id: string, mv: PlanningMove): string | null {
  const m = s.mechs.find((x) => x.id === id);
  if (!m || !m.cards) return "no such pilot";
  const d = m.cards;
  // rivals keep seeing the piles as they were when planning began
  const pubSnapshot = () => {
    if (!m.priv.seen) m.priv.seen = { hand: d.hand.length, draw: d.draw.length, discard: [...d.discard] };
  };
  if (mv.kind === "recal") {
    const toss = Array.isArray(mv.toss) ? mv.toss.filter((c): c is CardId => typeof c === "string").slice(0, 12) : [];
    const why = recalProblem(s, m, toss);
    if (why) return why;
    pubSnapshot();
    for (const c of toss) if (takeFromHand(d, c)) d.discard.push(c);
    const had = d.hand.length;
    s.rng = drawCards(d, Math.max(0, handLimit(m) - d.hand.length), s.rng);
    const drew = d.hand.length - had;
    m.priv.recal = { toss, drew, at: m.priv.spent.length };
    // Forecast's look at the top of the pile: what's left of it
    m.priv.top = m.priv.top.slice(drew);
    return null;
  }
  if (mv.kind === "order") {
    const top = m.priv.top;
    const order = Array.isArray(mv.order) ? mv.order.map(Number) : [];
    if (!top.length || order.length !== top.length || [...order].sort().some((v, i) => v !== i)) return "bad order";
    const next = order.map((i) => top[i]);
    // the top card is the end of the draw array
    d.draw.splice(d.draw.length - top.length, top.length, ...[...next].reverse());
    m.priv.top = next;
    return null;
  }
  const card = mv.card;
  const why = instantProblem(s, m, card);
  if (why) return why;
  pubSnapshot();
  const lv = cardLevel(m.kit, card);
  takeFromHand(d, card);
  const draw = (n: number) => (s.rng = drawCards(d, n, s.rng));
  switch (card) {
    case "overclock":
      m.priv.instants.push(card);
      m.priv.discount = 1;
      m.priv.selfDamage += 1;
      m.priv.strikeUp = lv >= 2 ? 2 : 1;
      m.priv.siphon = true;
      draw(1);
      break;
    case "stash":
      // Quick Draw (the card id is still "stash", so old decks and saves keep working)
      m.priv.instants.push(card);
      draw(lv >= 2 ? 3 : 2);
      break;
    case "recalibrate": { // Forecast
      m.priv.instants.push(card);
      if (lv >= 2) draw(1);
      const n = Math.min(3, d.draw.length);
      m.priv.top = d.draw.slice(d.draw.length - n).reverse().filter((c): c is CardId => c !== HIDDEN);
      break;
    }
    case "reboot": {
      m.priv.spent.push(card);
      const rest = d.hand.filter((c): c is CardId => c !== HIDDEN);
      d.hand = [];
      d.discard.push(...rest);
      draw(rest.length);
      m.priv.top = [];
      break;
    }
  }
  return null;
}
