// Instant cards resolve during planning, as they are played: Overclock, Stash, Recalibrate and Reboot. They change
// the pilot's hand and private state right away, so the server (or the solo room) applies them and sends the pilot
// their updated view. Rivals see only that the hand got smaller.

import type { CardId, MatchState, Mech } from "./types";
import { CARDS, cardAp } from "./carddefs";
import { allowedCards, cardLevel } from "./kit";
import { drawCards, handCounts, takeFromHand, HIDDEN } from "./cards";
import { lockedSlots, MAX_FREE_INSTANTS } from "./resolve";

export type PlanningMove =
  /** Play an Instant card from the hand. */
  | { kind: "instant"; card: CardId }
  /** Recalibrate: the new order of the cards it showed, as indexes into priv.top (top card first). */
  | { kind: "order"; order: number[] }
  /** Stash: which cards to keep (at most priv.keep). */
  | { kind: "keep"; cards: CardId[] };

/** Free slots left this round for cards that cost AP. */
export function freeSlots(s: MatchState, m: Mech): number {
  return Math.max(0, 2 - lockedSlots(s, m) - m.priv.spent.length);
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
  if (mv.kind === "keep") {
    if (!m.priv.keep) return "play Stash first";
    const cards = Array.isArray(mv.cards) ? mv.cards.filter((c) => typeof c === "string" && CARDS[c]).slice(0, m.priv.keep) : [];
    m.priv.kept = cards;
    return null;
  }
  const card = mv.card;
  const why = instantProblem(s, m, card);
  if (why) return why;
  const lv = cardLevel(m.kit, card);
  takeFromHand(d, card);
  const draw = (n: number) => (s.rng = drawCards(d, n, s.rng));
  switch (card) {
    case "overclock":
      m.priv.instants.push(card);
      m.priv.discount = 1;
      m.priv.selfDamage += 1;
      if (lv >= 2) draw(1);
      break;
    case "stash":
      m.priv.instants.push(card);
      m.priv.keep = lv >= 2 ? 3 : 2;
      break;
    case "recalibrate": {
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
