// Planning moves resolve during planning, as they are made: the Instant cards (Overclock, Quick Draw, Forecast and
// Reboot). They change the pilot's hand and private state right away, so the server (or the solo room) applies them
// and sends the pilot their updated view. Rivals see none of it until the reveal: their view of the pilot's piles
// stays as it was when planning began (Private.seen). Two experimental match rules add planning moves of their own: a
// RECALIBRATE made at once (the "now" RecalRule), and committing the cards that empty the hand, which draws the top
// card (the "draw" EmptyRule). Otherwise RECALIBRATE is a plan order that does its work at the end of the round.

import type { Action, CardId, MatchState, Mech } from "./types";
import { CARDS, cardAp } from "./carddefs";
import { allowedCards, cardLevel } from "./kit";
import { drawCards, handCounts, takeFromHand, HIDDEN } from "./cards";
import { canRecal, cloneAction, emptyRule, fixedCount, handLimit, heldActions, lockedSlots, recalRule, sanitizePlan, MAX_FREE_INSTANTS } from "./resolve";
import { SELF_DESTRUCT } from "./carddefs";

export type PlanningMove =
  /** Play an Instant card from the hand. */
  | { kind: "instant"; card: CardId }
  /** Forecast: the new order of the cards it showed, as indexes into priv.top (top card first). */
  | { kind: "order"; order: number[] }
  /** The "now" RecalRule: RECALIBRATE at once, discarding these cards. */
  | { kind: "recal"; toss: CardId[] }
  /** The "draw" EmptyRule: this plan plays every card in the hand; commit those cards and draw the top card. */
  | { kind: "commit"; plan: Action[] };

/** Free slots left this round for cards that cost AP. */
export function freeSlots(s: MatchState, m: Mech): number {
  return Math.max(0, 2 - lockedSlots(s, m) - heldActions(m).length - fixedCount(m));
}

/** Why this pilot can't RECALIBRATE this round, or null if they can (see RecalRule). */
export function recalProblem(s: MatchState, m: Mech): string | null {
  if (s.mode !== "cards" || !m.cards || !m.alive || s.over) return "no cards in play";
  if (canRecal(s, m)) return null;
  const rule = recalRule(s);
  if (rule === "both") return "needs both actions";
  if (rule === "now" && m.priv.recal) return "once a round";
  return "no free action";
}

/**
 * How many cards a RECALIBRATE that discards `toss` cards would draw (the piles can run short of the limit).
 * `leaving`: other cards that leave the hand before it draws (a "slot" RECALIBRATE's other slot).
 */
export function recalDraws(m: Mech, toss: number, leaving = 0): number {
  const d = m.cards;
  if (!d) return 0;
  const keep = d.hand.length - toss - leaving;
  return Math.max(0, Math.min(handLimit(m) - keep, d.draw.length + d.discard.length + toss + leaving));
}

/**
 * The "draw" EmptyRule: the cards a plan would commit, by slot, when it plays every card left in the hand (none when
 * it doesn't, or when it plays nothing new).
 */
export function commitSlots(s: MatchState, m: Mech, plan: unknown): (Action | null)[] {
  if (emptyRule(s) !== "draw" || s.mode !== "cards" || !m.cards || !m.alive || s.over) return [null, null];
  const fixed = m.priv.fixed ?? [];
  const sane = sanitizePlan(s, m, plan);
  const out: (Action | null)[] = [null, null];
  let used = 0;
  for (let k = 0; k < 2; k++) {
    const a = sane[k];
    if (a.kind === "idle" || a.kind === "wind" || a.kind === SELF_DESTRUCT || CARDS[a.kind]?.phase === "instant" || a.now) continue;
    used++;
    if (fixed[k]) continue;
    const c = cloneAction(a);
    delete c.cost;
    delete c.fixed;
    out[k] = c;
  }
  if (!out.some(Boolean) || used !== m.cards.hand.length) return [null, null];
  return out;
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
  // Reboot discards the hand: not with cards committed out of it
  else if (fixedCount(m)) return "your planned cards are committed";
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
  const draw = (n: number) => (s.rng = drawCards(d, n, s.rng));
  // the "draw" EmptyRule: a hand that runs out draws its top card at once
  const refillEmpty = () => {
    if (emptyRule(s) === "draw" && d.hand.length === 0) draw(1);
  };
  if (mv.kind === "recal") {
    if (recalRule(s) !== "now") return "not this match's RECALIBRATE";
    const why = recalProblem(s, m);
    if (why) return why;
    pubSnapshot();
    const toss: CardId[] = [];
    for (const c of Array.isArray(mv.toss) ? mv.toss.slice(0, 12) : [])
      if (typeof c === "string" && takeFromHand(d, c as CardId)) d.discard.push(c as CardId), toss.push(c as CardId);
    const had = d.hand.length;
    draw(Math.max(0, handLimit(m) - had));
    m.priv.recal = { toss, drew: d.hand.length - had, at: heldActions(m).length };
    m.priv.top = [];
    refillEmpty();
    return null;
  }
  if (mv.kind === "commit") {
    const add = commitSlots(s, m, mv.plan);
    if (!add.some(Boolean)) return "those cards don't empty your hand";
    pubSnapshot();
    const fixed = m.priv.fixed ?? [null, null];
    m.priv.fixed = [0, 1].map((k) => add[k] ?? fixed[k] ?? null);
    draw(1);
    m.priv.top = [];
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
  refillEmpty();
  return null;
}
