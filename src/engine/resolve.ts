// The simultaneous resolver. Given every pilot's plan, it plays the round out and returns the new state plus an
// ordered event log for the client to animate. Nothing here depends on player order, so the same plans always give
// the same result.
//
// A round is two actions (plus a frame's extra action: FIRST FLIGHT and READY GUARD go before the first, LAST STAND
// after the second). Each action: DEFEND cards go up, then FAST attacks, then moves (PRIORITY moves first), then
// PRIORITY attacks, then other attacks, then SLOW moves and SLOW attacks, then PUSHes, with eliminations as they
// happen. The round ends with BOMBARDMENT landing, expiries, the cull, the final bell and the card cycle.

import { type Hex, key, eq, step, ring, ringOf, roughDir, distance, dirIndex, opposite, hexesWithin, add } from "./hex";
import { CLASSIC_MISSILES, IDLE, RULES, WIND, recalPlan } from "./moves";
import { cardNum } from "./tuning";
import { CARDS, BASIC_CARDS, CLASSIC_CARDS, SELF_DESTRUCT, LURCH, cardAp, isInstant, isSlow, isDefend, type FxKind } from "./carddefs";
import { CARD_MODULE } from "./catalogue";
import { allowedCards, cardLevel } from "./kit";
import { scoreHype } from "./hype";
import { cloneDeck, drawCards, handCounts, redactDeck, rngNext, shuffle, takeFromHand, HIDDEN } from "./cards";
import {
  aimOk,
  boardOf,
  existsIn,
  footprint,
  inRedline,
  isJump,
  movesYou,
  plannedEnd,
  playedCard,
  standable,
  type AimCtx,
  type Area,
  type Board,
} from "./targets";
import type {
  Action,
  ArenaObject,
  Blocked,
  Bump,
  CardId,
  DamageNote,
  DrawEntry,
  EmptyRule,
  GameEvent,
  GuardKind,
  Hit,
  HypeAward,
  MatchState,
  Mech,
  MoveStep,
  Plan,
  Private,
  RecalRule,
  Resolution,
  Status,
  StatusNote,
  Strike,
} from "./types";

/** The first round whose end flags the outer ring, in a radius 5 arena. With 1, ring 5 drops at the end of round 2. */
export const FIRST_FLAG_ROUND = 1;
/** Smaller arenas start their cull later, one round per ring short of 5, so every arena reaches its last 7 plates
 *  at about the same round and a duel isn't over before it starts. */
export const firstFlagRound = (radius: number): number => FIRST_FLAG_ROUND + Math.max(0, 5 - radius) + cullDelay;
let cullDelay = 0;
/** Lab hook: start every cull this many rounds later (0 in the game). */
export function setCullDelay(rounds: number): void {
  cullDelay = rounds;
}
/** The arena never shrinks past this ring: the centre plus ring 1 is 7 plates. */
export const MIN_RING = 1;
/** The ring just outside the minimum drops in two halves over two rounds: its corners, then its sides. */
export const STAGGER_RING = MIN_RING + 1;
/** If nobody has won by the end of this round, the match goes to a decision on Structure (the game's own value:
 *  play reads RULES.maxRounds). */
export const MAX_ROUNDS = 15;
export const MINE_DAMAGE = 3;
export const MAX_MINES = 3;
/** What RECKLESS RAM deals to the first mech it reaches. */
export const RAM_DAMAGE = 2;
/** What each HELLFIRE volley deals to a mech it hits. */
export const HELLFIRE_DAMAGE = 2;
/** Kept for older call sites. */
export const RAM_MIN = RAM_DAMAGE;
/** The most 0 AP cards a pilot can play in one round (no card is one now). */
export const MAX_FREE_INSTANTS = 2;

export { existsIn };

// ================================================================================================ arena

/** A corner of its ring (in line with the centre), not a plate along one of its sides. */
export const isCorner = (h: Hex): boolean => h.q === 0 || h.r === 0 || h.q === -h.r;

/** The plates the cull flags next, or null once the arena is at its minimum. */
export function nextCull(s: MatchState): { ring: number; tiles: Hex[] } | null {
  const ex = existsIn(s);
  let n = s.maxRing;
  // a ring with no plates left (holes everywhere) folds away without a warning
  while (n > MIN_RING && ring(n).every((h) => !ex(h))) n--;
  if (n <= MIN_RING) return null;
  const all = ring(n).filter((h) => !s.voids.some((v) => eq(v, h)));
  if (n > STAGGER_RING) return { ring: n, tiles: all };
  // the last ring that can fall: its corners first, then its sides
  const left = all.filter((h) => ex(h));
  const corners = left.filter(isCorner);
  const tiles = corners.length ? corners : left;
  return tiles.length ? { ring: n, tiles } : null;
}

/** Remove plates from the arena, with anything standing on them, folding a fully dropped outer ring away. */
export function dropTiles(s: MatchState, tiles: Hex[]): void {
  const keys = new Set(tiles.map(key));
  s.holes = [...s.holes, ...tiles.map((h) => ({ ...h }))];
  s.terrain = s.terrain.filter((t) => !keys.has(key(t.at)));
  s.objects = s.objects.filter((o) => !keys.has(key(o.at)));
  let ex = existsIn(s);
  while (s.maxRing > 0 && ring(s.maxRing).every((h) => !ex(h))) {
    const gone = s.maxRing;
    s.maxRing--;
    s.holes = s.holes.filter((h) => ringOf(h) !== gone);
    ex = existsIn(s);
  }
}

// ================================================================================================ state helpers

export function freshStatus(hp: number): Status {
  return {
    plating: [],
    healCap: hp,
    jammed: false,
    jamSafe: 0,
    pinAt: 0,
    markUntil: 0,
    markN: 1,
    anchorUntil: 0,
    anchorStrike: 0,
    charge: null,
    moved: [false, false, false],
    lastMoved: false,
    furnace: false,
    rangedBonusUsed: false,
    warded: false,
    martyrUsed: false,
    off: [],
    last: null,
    passes: 0,
  };
}

export function freshPrivate(): Private {
  return { discount: 0, strikeUp: 0, siphon: false, instants: [], selfDamage: 0, spent: [], top: [], peek: {} };
}

function cloneMech(m: Mech): Mech {
  return {
    ...m,
    pos: { ...m.pos },
    cards: m.cards && cloneDeck(m.cards),
    deckList: m.deckList,
    played: [...m.played],
    ...(m.hype ? { hype: { ...m.hype } } : {}),
    st: {
      ...m.st,
      plating: m.st.plating.map((p) => ({ ...p })),
      moved: [...m.st.moved],
      off: [...m.st.off],
      charge: m.st.charge && { ...m.st.charge, action: cloneAction(m.st.charge.action) },
      ...(m.st.recals ? { recals: [...m.st.recals] } : {}),
      ...(m.st.defend ? { defend: { ...m.st.defend, at: { ...m.st.defend.at } } } : {}),
      ...(m.st.trance ? { trance: [...m.st.trance] } : {}),
      ...(m.st.volley ? { volley: m.st.volley.map((h) => ({ ...h })) } : {}),
      ...(m.st.salvo ? { salvo: { ...m.st.salvo, tiles: m.st.salvo.tiles.map((h) => ({ ...h })) } } : {}),
      ...(m.st.heldAt ? { heldAt: { ...m.st.heldAt } } : {}),
    },
    priv: {
      ...m.priv,
      instants: [...m.priv.instants],
      spent: [...m.priv.spent],
      ...(m.priv.recal ? { recal: { ...m.priv.recal, toss: [...m.priv.recal.toss] } } : {}),
      ...(m.priv.fixed ? { fixed: m.priv.fixed.map((a) => a && cloneAction(a)) } : {}),
      ...(m.priv.seen ? { seen: { ...m.priv.seen, discard: [...m.priv.seen.discard] } } : {}),
      top: [...m.priv.top],
      peek: { ...m.priv.peek },
    },
  };
}

export function cloneAction(a: Action): Action {
  const out: Action = { ...a };
  if (a.target) out.target = { ...a.target };
  if (a.targets) out.targets = a.targets.map((t) => ({ ...t }));
  if (a.toss) out.toss = [...a.toss];
  return out;
}

export function cloneState(s: MatchState): MatchState {
  return {
    ...s,
    holes: [...s.holes],
    flagged: [...s.flagged],
    terrain: s.terrain.map((t) => ({ ...t })),
    objects: s.objects.map((o) => ({ ...o })),
    mechs: s.mechs.map(cloneMech),
  };
}

/** Does this pilot see the top card of its own draw pile (the lobby's option, or the Oracle's FORESIGHT)? */
export const seesTop = (s: MatchState, m: Mech): boolean => !!s.peek || m.kit?.trait === "foresight";

/**
 * The match as `viewer` may see it: draw piles are face down (bar the viewer's own top card, when the match shows
 * it), only the viewer's own hand is face up (plus cards a Predictive Suite peeked), and every other pilot's planning
 * choices are hidden, along with what they did to their piles this round (an Instant, a RECALIBRATE).
 */
export function redactState(s: MatchState, viewer: string): MatchState {
  const me = s.mechs.find((m) => m.id === viewer);
  return {
    ...s,
    mechs: s.mechs.map((m) => {
      const own = m.id === viewer;
      const c = cloneMech(m);
      c.cards = m.cards && redactDeck(m.cards, own, me?.priv.peek[m.id] ?? [], seesTop(s, m));
      if (!own && c.cards) c.cards = { ...c.cards, ...publicPiles(m, c.cards.hand) };
      if (!own) c.priv = freshPrivate();
      return c;
    }),
  };
}

/**
 * A pilot's piles as rivals see them this round: as they were when planning began (see Private.seen). `hand` is the
 * hand as the rival may see it (face down, bar peeked cards).
 */
export function publicPiles(m: Mech, hand: readonly (CardId | typeof HIDDEN)[]): { hand: (CardId | typeof HIDDEN)[]; draw: (CardId | typeof HIDDEN)[]; discard: CardId[] } {
  const d = m.cards!;
  const seen = m.priv.seen;
  if (!seen) return { hand: [...hand], draw: d.draw.map(() => HIDDEN), discard: [...d.discard] };
  const h = hand.slice(0, seen.hand);
  while (h.length < seen.hand) h.push(HIDDEN);
  return { hand: h, draw: Array.from({ length: seen.draw }, () => HIDDEN), discard: [...seen.discard] };
}

export function redactResolution(r: Resolution, viewer: string): Resolution {
  return { ...r, before: redactState(r.before, viewer), after: redactState(r.after, viewer) };
}

// ================================================================================================ plans

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const hexOf = (v: unknown): Hex | undefined => {
  const h = v as Record<string, unknown> | null;
  return h && typeof h === "object" ? { q: Number(h.q), r: Number(h.r) } : undefined;
};

/** Copies only the fields an action may have, so junk from the network never reaches the resolver. */
export function normalizeAction(a: unknown): Action {
  const x = a as Record<string, unknown> | null;
  if (!x || typeof x !== "object" || typeof x.kind !== "string") return IDLE;
  // half of a RECALIBRATE: sanitizePlan decides whether it stands
  if (x.kind === "idle" && x.recal === true) {
    const toss = Array.isArray(x.toss) ? x.toss.slice(0, 12).filter((c): c is CardId => typeof c === "string" && !!CARDS[c]) : [];
    return { kind: "idle", recal: true, toss };
  }
  if (!CARDS[x.kind]) return IDLE;
  const out: Action = { kind: x.kind };
  if (num(x.dir) !== undefined) out.dir = num(x.dir);
  if (num(x.dist) !== undefined) out.dist = num(x.dist);
  if (num(x.dir2) !== undefined) out.dir2 = num(x.dir2);
  if (num(x.x) !== undefined) out.x = num(x.x);
  if (x.target) out.target = hexOf(x.target);
  if (Array.isArray(x.targets)) out.targets = x.targets.slice(0, 8).map(hexOf).filter((h): h is Hex => !!h);
  if (typeof x.of === "string" && CARDS[x.of]) out.of = x.of;
  return out;
}

/** How many slots at the start of this round a charge from last round holds. */
export function lockedSlots(s: MatchState, m: Mech): number {
  const c = m.st.charge;
  return c && c.round === s.round ? c.slot + 1 : 0;
}

/** Was a mech Pinned in a slot? Nothing pins now: GRAPPLE holds instead (see heldNow). */
export const pinnedIn = (_s: MatchState, _m: Mech, _slot: number): boolean => false;

/** Barriers are gone: nothing gives cover now. */
export const inCover = (_s: MatchState, _m: Mech): boolean => false;

/** The actions a card takes this pilot (1, or 2 for a card that fills the round). */
export const costOf = (m: Mech, card: CardId): number => cardAp(card, cardLevel(m.kit, card));

/** Echo is gone: nothing repeats a card now. */
export function echoable(_m: Mech, _card: CardId | null): boolean {
  return false;
}

/** What an empty hand does in this match (an experimental option; old matches stored `refill: false` for "none"). */
export const emptyRule = (s: MatchState): EmptyRule => s.empty ?? (s.refill === false ? "none" : "refill");
/** How RECALIBRATE works in this match (an experimental option). */
export const recalRule = (s: MatchState): RecalRule => s.recalRule ?? "both";
/** Cards everyone draws at the end of a round, before kit adds any (an experimental option). */
export const roundDraw = (s: MatchState): number => (s.roundDraw === 0 ? 0 : 1);

/**
 * A frame's extra action this round: "pre" (FIRST FLIGHT: a move card; READY GUARD: a 1-action DEFEND card), at the
 * start of the round; "post" (LAST STAND, at half Structure or less as the round is planned), after the second action.
 */
export function extraKind(s: MatchState, m: Mech): "pre" | "post" | null {
  if (s.mode === "classic" || !m.alive) return null;
  const t = m.kit?.trait;
  if (t === "freemove" || t === "shogun") return "pre";
  if (t === "kiln" && inRedline(m)) return "post";
  return null;
}

/** May this card go in the frame's extra slot? */
export function extraAllows(m: Mech, card: CardId): boolean {
  const t = m.kit?.trait;
  if (costOf(m, card) !== 1 || card === SELF_DESTRUCT || card === LURCH) return false;
  if (t === "freemove") return CARDS[card]?.cat === "move";
  if (t === "shogun") return isDefend(card);
  return true;
}

/** The plan's slots in the order they happen: the extra slot (2) first or last. */
export function slotOrder(s: MatchState, m: Mech): number[] {
  const x = extraKind(s, m);
  return x === "pre" ? [2, 0, 1] : x === "post" ? [0, 1, 2] : [0, 1];
}

/**
 * What already holds this round's free slots, in the order they were spent during planning: AP Instants (none now)
 * and a RECALIBRATE made at once (the "now" rule). Each fills the first free slot a charge or a committed card leaves.
 */
export function heldActions(m: Mech): Action[] {
  const out: Action[] = m.priv.spent.map((c) => ({ kind: c, cost: 1 }));
  const r = m.priv.recal;
  if (r) out.splice(Math.min(r.at, out.length), 0, { kind: "idle", recal: true, now: true, toss: [...r.toss], drew: r.drew });
  return out;
}

/** The slots holding cards committed during planning (the "draw" EmptyRule). */
export const fixedCount = (m: Mech): number => (m.priv.fixed ?? []).slice(0, 2).filter(Boolean).length;

/**
 * May this pilot RECALIBRATE this round? By the match's rule: both actions free ("both"); or one free slot ("slot",
 * "now"; "now" only once a round).
 */
export function canRecal(s: MatchState, m: Mech): boolean {
  if (!m.cards) return false;
  const rule = recalRule(s);
  const taken = lockedSlots(s, m) + heldActions(m).length + fixedCount(m);
  if (rule === "both") return taken === 0;
  if (rule === "now" && m.priv.recal) return false;
  return taken < 2;
}

/** The aim context after an action, from the one before it. */
export function aimAfter(m: Mech, ctx: AimCtx, a: Action): AimCtx {
  const card = playedCard(a);
  const def = CARDS[card];
  if (!def) return ctx;
  const out = { ...ctx };
  if (def.tags.includes("ranged")) out.telemetry = false;
  if (movesYou(m, a)) {
    out.moved = true;
    out.movedCard = true;
    if (def.cat === "move" || card === "scoot") out.telemetry = true;
  }
  return out;
}

/**
 * Replaces illegal actions with an empty slot ("idle") and fills in what the plan implies: windup slots, the slots
 * a RECALIBRATE already spent, and each card's actions. Each slot is checked from where the slot before it (in the
 * order they happen) leaves the mech, as the planner saw it. Every card must be in the hand (two copies to play it
 * twice); classic allows one missile a round. A card that takes 2 actions fills both actions of the round, so it
 * goes in the first slot with the second free. The extra slot (index 2) takes only what the frame allows.
 */
export function sanitizePlan(s: MatchState, mech: Mech, plan: unknown): Plan {
  const b = boardOf(s);
  const extra = extraKind(s, mech);
  const n = extra ? 3 : 2;
  // cards committed during planning stand in their slots, whatever the plan says
  const fixed = mech.priv.fixed ?? [];
  const given = Array.isArray(plan) ? plan : [];
  const raw = Array.from({ length: n }, (_, k) => fixed[k] ?? given[k]);
  const out: Action[] = Array.from({ length: n }, () => IDLE);
  const free = Array.from({ length: n }, () => true);
  const locked = lockedSlots(s, mech);
  for (let k = 0; k < locked; k++) (out[k] = WIND), (free[k] = false);
  const held = heldActions(mech);
  for (const a of held) {
    const k = [0, 1].find((j) => free[j] && !fixed[j]) ?? -1;
    if (k < 0) break;
    out[k] = a;
    free[k] = false;
  }
  const classic = s.mode === "classic";
  const hand = mech.cards ? handCounts(mech.cards.hand) : null;
  const rule = recalRule(s);
  // RECALIBRATE, by the match's rule. "both": both actions or nothing; "slot": one slot, below; "now": never in a plan
  // (it was made during planning, and holds its slot). The discards must be in the hand.
  const asked = [0, 1].map((k) => normalizeAction(raw[k])).find((a) => a.recal);
  if (asked && hand && rule === "both" && canRecal(s, mech)) {
    const toss: CardId[] = [];
    for (const c of asked.toss ?? []) {
      const left = hand.get(c) ?? 0;
      if (left <= 0) continue;
      hand.set(c, left - 1);
      toss.push(c);
    }
    const rp: Plan = recalPlan(toss);
    if (extra) rp.push(IDLE);
    return rp;
  }
  const allowed = classic ? null : mech.kit ? allowedCards(mech.kit) : new Set<CardId>(BASIC_CARDS);
  let missiles = classic ? CLASSIC_MISSILES : Infinity;
  let origin = mech.pos;
  let ctx: AimCtx = {};
  if (locked) {
    // the charge goes off in the first slot: plan the next from where it leaves you
    const ch = mech.st.charge!.action;
    origin = plannedEnd(b, mech, ch, origin);
  }
  let recalAt = -1;
  for (const k of extra === "pre" ? [2, 0, 1] : extra === "post" ? [0, 1, 2] : [0, 1]) {
    if (!free[k]) continue;
    const a = normalizeAction(raw[k]);
    // "slot" RECALIBRATE: one action; its discards are checked once the plays have taken their cards
    if (a.recal && rule === "slot" && hand && recalAt < 0 && !fixed[k] && k < 2) {
      out[k] = { kind: "idle", recal: true, toss: [] };
      recalAt = k;
      continue;
    }
    const ok = (() => {
      if (a.kind === "idle" || a.kind === "wind") return false;
      const def = CARDS[a.kind];
      if (!def || def.phase === "instant") return false;
      const cost = a.kind === SELF_DESTRUCT ? 2 : classic ? 1 : costOf(mech, a.kind);
      // a card that takes both actions goes in the first, with the second free
      if (cost > 1 && (k !== 0 || !free[1])) return false;
      if (k === 2 && (cost !== 1 || !extraAllows(mech, a.kind))) return false;
      // Self Destruct: every mech, any mode, no hand needed
      if (a.kind === SELF_DESTRUCT) return true;
      if (classic && (!CLASSIC_CARDS.includes(a.kind) || (a.kind === "missile" && missiles <= 0))) return false;
      // LURCH: any card in the hand, flipped
      if (a.kind === LURCH) {
        if (classic || !s.lurch || !hand || !a.of || (hand.get(a.of) ?? 0) <= 0) return false;
      } else if (allowed && !allowed.has(a.kind)) return false;
      if (hand && a.kind !== LURCH && (hand.get(a.kind) ?? 0) <= 0) return false;
      if (a.kind !== LURCH) delete a.of;
      // one plate for a card that takes several: a client from before it fired a volley
      if (a.target && !a.targets && ["tiles", "strafe", "scoot"].includes(CARDS[playedCard(a)]?.aim[0].type)) {
        a.targets = [a.target];
        delete a.target;
      }
      return aimOk(b, mech, a, origin, ctx);
    })();
    if (!ok) continue;
    const sd = a.kind === SELF_DESTRUCT;
    const from = a.kind === LURCH ? a.of! : a.kind;
    if (hand && !sd) hand.set(from, hand.get(from)! - 1);
    if (a.kind === "missile") missiles--;
    const cost = sd ? 2 : classic ? 1 : costOf(mech, a.kind);
    a.cost = cost;
    if (fixed[k]) a.fixed = true;
    out[k] = a;
    if (cost > 1) {
      out[1] = WIND;
      free[1] = false;
    }
    ctx = aimAfter(mech, ctx, a);
    origin = plannedEnd(b, mech, a, origin);
  }
  if (recalAt >= 0 && hand) {
    const toss: CardId[] = [];
    for (const c of asked?.toss ?? []) {
      const left = hand.get(c) ?? 0;
      if (left <= 0) continue;
      hand.set(c, left - 1);
      toss.push(c);
    }
    out[recalAt].toss = toss;
  }
  return out as Plan;
}

/** What the planner needs to aim one slot: where the mech starts it, and what came before. */
export interface SlotFrame {
  origin: Hex;
  /** Moved under its own power earlier this round (kept for older call sites: aim.moved). */
  movedBefore: boolean;
  /** What stretches this slot's aims (Stabiliser Legs, Race Telemetry, Afterburner). */
  aim: AimCtx;
  /** Echo is gone: always null. */
  prev: CardId | null;
  /** Can the pilot put a card here? False when a charge, a windup, a RECALIBRATE made during planning or a committed
   *  card holds it. */
  open: boolean;
  /** What holds the slot when it isn't open ("spent": an AP Instant or a RECALIBRATE made during planning; "fixed": a
   *  card committed when it emptied the hand). */
  held: "charge" | "wind" | "spent" | "fixed" | null;
}

/** Walks a sanitized plan the way sanitizePlan does, and returns each slot's starting point (one per plan slot). */
export function slotFrames(s: MatchState, mech: Mech, plan: Plan | (Action | null)[]): SlotFrame[] {
  const b = boardOf(s);
  const locked = lockedSlots(s, mech);
  const extra = extraKind(s, mech);
  let origin = mech.pos;
  let ctx: AimCtx = {};
  const ch = locked ? mech.st.charge!.action : null;
  if (ch) origin = plannedEnd(b, mech, ch, origin);
  let spent = heldActions(mech).length;
  const out: SlotFrame[] = [];
  for (const k of extra === "pre" ? [2, 0, 1] : extra === "post" ? [0, 1, 2] : [0, 1]) {
    const a = plan[k] ?? IDLE;
    const held = k < locked ? "charge" : a.kind === "wind" ? "wind" : spent > 0 && k < 2 && (isInstant(a.kind) || (!!a.recal && !!a.now)) ? "spent" : a.fixed ? "fixed" : null;
    out[k] = { origin, movedBefore: !!ctx.moved, aim: { ...ctx }, prev: null, open: !held, held };
    if (held === "charge" || held === "wind") continue;
    if (held === "spent") {
      spent--;
      continue;
    }
    if (a.kind === "idle") continue;
    ctx = aimAfter(mech, ctx, a);
    origin = plannedEnd(b, mech, a, origin);
  }
  return out;
}

// ================================================================================================ resolution context

/** When an attack lands in its action. */
type Timing = "fast" | "priority" | "normal" | "slow";

interface Ctx {
  s: MatchState;
  b: Board;
  events: GameEvent[];
  byId: Map<string, Mech>;
  /** The plan slot resolving now: 0, 1, or 2 for a frame's extra action. */
  slot: number;
  /** This action's orders, by mech. */
  acts: Map<string, Action>;
  /** When each mech's attack lands this action. */
  timing: Map<string, Timing>;
  /** Mechs whose unresolved part of this action a STUNNING FIST cancelled. */
  cancelled: Set<string>;
  /** Mechs that lost Structure this action (a TELEPORT is cancelled by it). */
  hurtNow: Set<string>;
  /** This action: bumps deal these movers no damage (GRAPPLE HOOK, BARGE). */
  noBump: Set<string>;
  /** This action: a mech these movers bump takes 2 instead of 1 (GRAPPLE HOOK Mk II). */
  hardBump: Map<string, number>;
  /** BOMBARDMENT: lands at the end of the round, before plates drop. */
  late: Blow[];
  /** Where everyone stood when the round began, for hype: hitting a mech that has left its plate is a read. */
  start: Map<string, Hex>;
  /** Counts the round's phases: hits and shoves in the same one share the credit for a knockout. */
  beat: number;
  /** Who last got to each mech this round, and in which phase. */
  touched: Map<string, { beat: number; by: Set<string> }>;
  /** Mechs that self-destructed this round: nothing saves them, and taking the last rival with them is a draw. */
  scuttled: Set<string>;
}

// ================================================================================================ hype

/** `src` did something to `target` (a hit, a shove, a crash): it gets the knockout if nobody gets there after it. */
function touch(c: Ctx, src: string, target: string): void {
  if (src === target) return;
  const t = c.touched.get(target);
  if (t && t.beat === c.beat) t.by.add(src);
  else c.touched.set(target, { beat: c.beat, by: new Set([src]) });
}

/** Has this mech moved itself off the plate it started the round on? Hitting it now took a guess. */
function wentElsewhere(c: Ctx, m: Mech): boolean {
  const from = c.start.get(m.id);
  return m.st.moved.some(Boolean) && !!from && !eq(from, m.pos);
}

/** Whoever sent a mech into a crash did it to everyone in it. `by` says who is behind a mech's movement, if anyone. */
function blameBumps(c: Ctx, bumps: Bump[], by: (id: string) => string | undefined): void {
  for (const bp of bumps)
    for (const o of bp.ids) {
      const src = by(o);
      if (src) for (const id of bp.ids) touch(c, src, id);
    }
}

const byName = (x: HypeAward, y: HypeAward): number => (x.id < y.id ? -1 : x.id > y.id ? 1 : x.on < y.on ? -1 : x.on > y.on ? 1 : 0);

/** The crowd scores cards that landed: once per rival for each card, with the extra for a read. */
function cheer(c: Ctx, landed: { src: string; target: string; read: boolean }[]): void {
  const awards: HypeAward[] = [];
  const seen = new Set<string>();
  for (const l of landed) {
    const k = `${l.src}|${l.target}`;
    if (l.src === l.target || seen.has(k)) continue;
    seen.add(k);
    touch(c, l.src, l.target);
    awards.push(scoreHype(c.byId.get(l.src)!, l.read ? "read" : "hit", l.target));
  }
  if (awards.length) c.events.push({ t: "hype", awards: awards.sort(byName) });
}

// ================================================================================================ defences

const passive = (m: Mech, id: string): number => (m.st.off.includes(id) ? 0 : m.kit?.passives[id] ?? 0);
const level = (m: Mech, card: CardId): number => cardLevel(m.kit, card);
/** Untouched: has lost no Structure this round. */
export const untouched = (s: MatchState, m: Mech): boolean => (m.st.scar ?? 0) !== s.round;

/** The DEFEND card up on a mech right now, if it still holds (a Kata Servos one breaks when the mech moves). */
export function defendUp(m: Mech): NonNullable<Status["defend"]> | null {
  const d = m.st.defend;
  if (!d) return null;
  if (d.kata && !eq(d.at, m.pos)) {
    m.st.defend = null;
    return null;
  }
  return d;
}

/** LOCKDOWN: no damage and no moving this round. */
const lockedDown = (s: MatchState, m: Mech): boolean => (m.st.lockUntil ?? 0) >= s.round;
/** Nothing can damage it right now (WINGS in the air, LOCKDOWN). */
const untouchable = (s: MatchState, m: Mech): boolean => !!m.st.flying || lockedDown(s, m);

/** Can this mech be moved by anything but itself (FORTIFY, ANCHOR, LOCKDOWN, WINGS)? */
export function canBeMoved(s: MatchState, m: Mech): boolean {
  if (untouchable(s, m) || m.st.anchorUntil >= s.round) return false;
  const d = defendUp(m);
  return !(d && (d.card === "fortify" || d.card === "brace"));
}

/** Can this mech be PUSHed (also IRON STANCE, ENDURE Mk II)? */
export function canBePushed(s: MatchState, m: Mech): boolean {
  if (!canBeMoved(s, m) || (m.st.endurePush ?? 0) >= s.round) return false;
  return defendUp(m)?.card !== "stance";
}

/** How many tiles shorter PUSHes on this mech are (ENDURE). */
export const pushCut = (s: MatchState, m: Mech): number => ((m.st.endureUntil ?? 0) >= s.round ? 1 : 0);

/** How much less each hit deals: the biggest reduction up, as reductions don't stack. */
function reduction(c: Ctx, m: Mech, melee: boolean): number {
  let r = m.kit?.trait === "citadel" ? 1 : 0;
  const d = defendUp(m);
  if (d) {
    if (d.card === "guard" || d.card === "brace" || d.card === "fortify" || d.card === "anchor") r = Math.max(r, cardNum(d.card, "reduce", d.level));
    if (d.card === "barrier" && melee) r = Math.max(r, cardNum("barrier", "melee", d.level));
  }
  return r;
}

/** Is this mech held by a GRAPPLE right now? A hold ends when its holder is hurt or moved, or (Mk I) the round ends. */
export function heldNow(s: MatchState, m: Mech): boolean {
  if (!m.st.heldBy) return false;
  const by = s.mechs.find((o) => o.id === m.st.heldBy);
  const live = !!by && by.alive && !!m.st.heldAt && eq(by.pos, m.st.heldAt) && (!m.st.heldUntil || m.st.heldUntil >= s.round);
  if (!live) {
    m.st.heldBy = undefined;
    m.st.heldAt = undefined;
    m.st.heldUntil = undefined;
  }
  return live;
}

interface Hurt {
  amount: number;
  braced: boolean;
  absorbed: number;
}

interface HurtOpts {
  /** Your own card's cost: nothing softens it. */
  self?: boolean;
  melee?: boolean;
  /** Can't be reduced: skips reductions and ENDURE, not blocks. */
  pierce?: boolean;
}

/** Deals damage through blocks, reductions and ENDURE. Self-inflicted costs skip all of them. */
function hurt(c: Ctx, m: Mech, amount: number, o: HurtOpts = {}): Hurt {
  let n = Math.max(0, amount);
  let braced = false;
  if (!o.self && n > 0) {
    if (untouchable(c.s, m)) {
      n = 0;
      braced = true;
    } else if (!o.pierce) {
      const r = reduction(c, m, !!o.melee);
      if (r > 0) {
        n = Math.max(0, n - r);
        braced = true;
      }
      if ((m.st.endureUntil ?? 0) >= c.s.round && n > 1) {
        n = 1;
        braced = true;
      }
    }
  }
  if (n > 0) {
    m.st.scar = c.s.round;
    m.hp = Math.max(0, m.hp - n);
    m.st.healCap = Math.min(m.maxHp, m.hp + 1);
    c.hurtNow.add(m.id);
    if (o.self && m.kit?.trait === "furnace") m.st.furnace = true;
    // a Kata Servos guard breaks when it lets damage through
    if (m.st.defend?.kata) m.st.defend = null;
    // a grapple lets go when its holder is hurt
    for (const o2 of c.s.mechs) if (o2.st.heldBy === m.id) (o2.st.heldBy = undefined), (o2.st.heldAt = undefined), (o2.st.heldUntil = undefined);
  }
  return { amount: n, braced, absorbed: 0 };
}

/** Repairs Structure, never past the max. */
function repair(m: Mech, n: number): number {
  const gained = Math.max(0, Math.min(m.maxHp, m.hp + n) - m.hp);
  m.hp += gained;
  m.st.healCap = Math.max(m.st.healCap, Math.min(m.maxHp, m.hp + 1));
  return gained;
}

const hitOf = (target: Mech, src: string, move: CardId, h: Hurt, note?: Hit["note"]): Hit => ({
  target: target.id,
  src,
  move,
  amount: h.amount,
  braced: h.braced || h.absorbed > 0,
  hp: target.hp,
  ...(note ? { note } : {}),
});

function face(m: Mech, a: Action): void {
  if (typeof a.dir === "number") m.facing = a.dir;
  else if (a.target && !eq(a.target, m.pos)) m.facing = roughDir(m.pos, a.target);
  else if (a.targets?.length) m.facing = roughDir(m.pos, a.targets[0]);
}

/** Are the rails up? In round 1 (of a match with them) a push stops at the edge, so nobody goes out where they started. */
export const railsUp = (s: MatchState): boolean => !!s.rails && s.round === 1;

/** May this mech go over the edge now? The rails stop it, or its MAG BOOTS do (which spends a use). */
function mayFall(c: Ctx, m: Mech): boolean {
  if (railsUp(c.s)) return false;
  const n = passive(m, "magboots");
  if (!n || (m.st.magUsed ?? 0) >= (n >= 2 ? 2 : 1)) return true;
  m.st.magUsed = (m.st.magUsed ?? 0) + 1;
  return false;
}

// ================================================================================================ movement steps

interface Intent {
  id: string;
  to: Hex;
  /** May fall off the arena (shoves). Walking and pulls stop at the edge instead. */
  fall: boolean;
  /** Shoved: running into a wall, barrier or mech is a bump. */
  shove: boolean;
  /** Pulled: stops quietly at anything in the way. */
  soft?: boolean;
}

interface Block extends Blocked {
  by?: string;
  why: "edge" | "wall" | "crowd" | "swap" | "occupied";
}

interface StepResult {
  moved: MoveStep[];
  fell: MoveStep[];
  blocked: Block[];
}

/**
 * Moves every intent one plate at once. Rules:
 * - two or more mechs entering the same plate all stop;
 * - two mechs swapping plates head-on both stop;
 * - a mech entering a plate whose mech is not leaving stops;
 * - entering a plate another mech leaves this tick is fine (chains and rotations move together);
 * - walls, pillars and barriers stop movers; a mech that may fall goes over the edge.
 */
function runStep(c: Ctx, intents: Intent[]): StepResult {
  const { b, byId } = c;
  const occ = new Map<string, string>();
  for (const m of c.s.mechs) if (m.alive) occ.set(key(m.pos), m.id);
  const to = new Map(intents.map((i) => [i.id, i.to]));
  const blocked = new Map<string, Block>();
  const falling = new Set<string>();
  const block = (i: Intent, why: Block["why"], by?: string) => {
    if (!blocked.has(i.id)) blocked.set(i.id, { id: i.id, from: { ...byId.get(i.id)!.pos }, toward: i.to, why, by });
  };

  for (const i of intents) {
    if (!b.exists(i.to)) i.fall ? falling.add(i.id) : block(i, "edge");
    else if (!standable(b, i.to)) block(i, "wall");
  }
  const live = () => intents.filter((i) => !blocked.has(i.id) && !falling.has(i.id));

  const groups = new Map<string, Intent[]>();
  for (const i of live()) groups.set(key(i.to), [...(groups.get(key(i.to)) ?? []), i]);
  for (const [, g] of groups) if (g.length > 1) g.forEach((i) => block(i, "crowd", g.find((o) => o !== i)!.id));

  const cur = live();
  for (let x = 0; x < cur.length; x++)
    for (let y = x + 1; y < cur.length; y++) {
      const A = cur[x], B = cur[y];
      if (blocked.has(A.id) || blocked.has(B.id)) continue;
      if (eq(A.to, byId.get(B.id)!.pos) && eq(B.to, byId.get(A.id)!.pos)) {
        block(A, "swap", B.id);
        block(B, "swap", A.id);
      }
    }

  for (let changed = true; changed; ) {
    changed = false;
    for (const i of live()) {
      const occupant = occ.get(key(i.to));
      if (!occupant || occupant === i.id) continue;
      const leaving = to.has(occupant) && !blocked.has(occupant) && !falling.has(occupant);
      if (!leaving) {
        block(i, "occupied", occupant);
        changed = true;
      }
    }
  }

  const moved: MoveStep[] = [], fell: MoveStep[] = [];
  for (const i of intents) {
    if (blocked.has(i.id)) continue;
    const m = byId.get(i.id)!;
    (falling.has(i.id) ? fell : moved).push({ id: i.id, from: { ...m.pos }, to: { ...i.to } });
  }
  for (const mv of [...moved, ...fell]) byId.get(mv.id)!.pos = { ...mv.to };
  return { moved, fell, blocked: [...blocked.values()] };
}

/** Turns blocked hard movers into bumps. Pairs are listed once. `skip` ids take part but aren't listed. */
function bumpsOf(r: StepResult, intents: Intent[], skip: (b: Block) => boolean = () => false): Bump[] {
  const byId = new Map(intents.map((i) => [i.id, i]));
  const out: Bump[] = [];
  const seen = new Set<string>();
  for (const bl of r.blocked) {
    const i = byId.get(bl.id)!;
    if (i.soft || skip(bl)) continue;
    if (bl.why === "edge") continue;
    if (bl.why === "wall") {
      if (i.shove) out.push({ ids: [bl.id], at: bl.toward });
      continue;
    }
    if (!i.shove && bl.why !== "crowd" && bl.why !== "swap" && bl.why !== "occupied") continue;
    const other = bl.by;
    if (!other) continue;
    const ids = bl.why === "crowd" ? r.blocked.filter((x) => x.why === "crowd" && eq(x.toward, bl.toward)).map((x) => x.id) : [bl.id, other];
    const k = [...ids].sort().join("|");
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ ids: [...ids].sort(), at: { ...bl.toward } });
  }
  return out;
}

/**
 * Bump damage: 1 to each mech in the crash, plus 1 for each other mech in it with a Counterweight Core or Hydraulic
 * Pistons Mk II, and 2 instead of 1 from a GRAPPLE HOOK Mk II mover. A Shock Absorbers frame, a mech in the air or in
 * LOCKDOWN, and this action's GRAPPLE HOOK and BARGE movers take none. `by`: who pushed a mech, for a crash into a wall.
 */
function applyBumps(c: Ctx, bumps: Bump[], by: (id: string) => string | undefined = () => undefined): DamageNote[] {
  const notes = new Map<string, DamageNote>();
  for (const bp of bumps)
    for (const id of bp.ids) {
      const m = c.byId.get(id)!;
      if (!m.alive) continue;
      let amount = RULES.bump;
      for (const o of bp.ids) {
        if (o === id) continue;
        const om = c.byId.get(o)!;
        if (passive(om, "counterweight")) amount++;
        if (passive(om, "hydraulics") >= 2) amount++;
        amount += c.hardBump.get(o) ?? 0;
      }
      const pusher = by(id);
      if (bp.ids.length === 1 && pusher && pusher !== id && passive(c.byId.get(pusher)!, "hydraulics") >= 2) amount++;
      if (passive(m, "shockabsorbers") || c.noBump.has(id)) amount = 0;
      const h = hurt(c, m, amount);
      const prev = notes.get(id);
      notes.set(id, { id, amount: (prev?.amount ?? 0) + h.amount, hp: m.hp, braced: (prev?.braced ?? false) || h.braced || h.absorbed > 0 });
    }
  return [...notes.values()];
}

/** Mines go off under any mech that ends a step on them. */
function checkMines(c: Ctx, ids: string[]): void {
  for (const id of ids) {
    const m = c.byId.get(id)!;
    if (!m.alive) continue;
    const i = c.s.objects.findIndex((o) => o.kind === "mine" && eq(o.at, m.pos));
    if (i < 0) continue;
    const { owner, at: where } = c.s.objects[i];
    const at = { ...where };
    c.s.objects.splice(i, 1);
    const h = hurt(c, m, cardNum("mine", "trap"));
    c.events.push({ t: "mine", at, id, amount: h.amount, hp: m.hp });
    if (c.byId.has(owner)) cheer(c, [{ src: owner, target: id, read: wentElsewhere(c, m) }]);
  }
}

// ================================================================================================ eliminations

const hpMap = (s: MatchState) => new Map(s.mechs.map((m) => [m.id, m.hp]));

/** Removes wrecks and fallen mechs (after Martyr Engines go off), logs it, and settles the match if one or none is left. */
function eliminate(c: Ctx, hpBefore: Map<string, number>, fell: string[] = []): void {
  const fellIds = new Set(fell);
  for (let guard = 0; guard < 6; guard++) {
    const saves = c.s.mechs.filter((m) => m.alive && m.hp <= 0 && !fellIds.has(m.id) && !c.scuttled.has(m.id) && passive(m, "martyr") && !m.st.martyrUsed);
    if (!saves.length) break;
    const hits: Hit[] = [];
    const notes: StatusNote[] = [];
    for (const m of saves) {
      m.st.martyrUsed = true;
      m.hp = passive(m, "martyr") >= 2 ? 2 : 1;
      m.st.healCap = m.hp;
      notes.push({ id: m.id, kind: "martyr", hp: m.hp });
      for (const o of c.s.mechs)
        if (o.alive && o.id !== m.id && distance(o.pos, m.pos) === 1) {
          hits.push(hitOf(o, m.id, "martyr", hurt(c, o, 2), "martyr"));
          touch(c, m.id, o.id);
        }
    }
    c.events.push({ t: "status", notes });
    if (hits.length) c.events.push({ t: "hits", hits });
  }
  const elims: { id: string; cause: "destroyed" | "ringout"; at: Hex }[] = [];
  for (const m of c.s.mechs) {
    if (!m.alive) continue;
    if (fellIds.has(m.id)) elims.push({ id: m.id, cause: "ringout", at: { ...m.pos } });
    else if (m.hp <= 0) elims.push({ id: m.id, cause: "destroyed", at: { ...m.pos } });
  }
  if (!elims.length) return;
  const gone = new Set(elims.map((e) => e.id));
  for (const m of c.s.mechs)
    if (gone.has(m.id)) {
      m.alive = false;
      m.st.charge = null;
      m.st.salvo = undefined;
    }
  c.events.push({ t: "elim", elims });
  const awards: HypeAward[] = [];
  for (const e of elims) for (const by of c.touched.get(e.id)?.by ?? []) awards.push(scoreHype(c.byId.get(by)!, e.cause === "ringout" ? "ringout" : "ko", e.id));
  if (awards.length) c.events.push({ t: "hype", awards: awards.sort(byName) });
  settle(c.s, c.events, [...gone], hpBefore, c.scuttled);
}

function settle(s: MatchState, events: GameEvent[], justGone: string[], hpBefore: Map<string, number>, scuttled: ReadonlySet<string> = new Set()): void {
  const alive = s.mechs.filter((m) => m.alive);
  if (alive.length > 1) return;
  s.over = true;
  if (alive.length === 1) {
    s.winner = alive[0].id;
  } else if (justGone.some((id) => scuttled.has(id))) {
    // a self-destruct took the last rival down with it: nobody wins
    s.draw = true;
  } else if (s.evenOut) {
    s.draw = true;
  } else {
    // everyone left went down together: most Structure at the start of that phase wins
    const best = Math.max(...justGone.map((id) => hpBefore.get(id) ?? 0));
    const top = justGone.filter((id) => (hpBefore.get(id) ?? 0) === best);
    if (top.length === 1) s.winner = top[0];
    else s.draw = true;
  }
  events.push({ t: "end", winner: s.winner, draw: s.draw });
}

// ================================================================================================ choosing acts

function rollFault(c: Ctx, m: Mech): boolean {
  if (!m.kit?.faulty) return false;
  const [v, next] = rngNext(c.s.rng);
  c.s.rng = next;
  return v < m.kit.faulty;
}

/**
 * What each pilot does in plan slot `k`: a charge going off, a plan card, the second half of a card that takes both
 * actions, or nothing (HOLD, cancelled by a STUNNING FIST, a malfunction). `who`: the extra slot only acts for frames
 * whose extra action falls here.
 */
function chooseActs(c: Ctx, plans: Record<string, Plan>, k: number, who: (m: Mech) => boolean = () => true): Map<string, Action> {
  const acts = new Map<string, Action>();
  const notes: StatusNote[] = [];
  const { s } = c;
  for (const m of s.mechs) {
    if (!m.alive || m.hp <= 0 || !who(m)) continue;
    let a: Action | null = null;
    const ch = m.st.charge;
    if (ch && ch.round === s.round && ch.slot === k) {
      a = ch.action;
      m.st.charge = null;
    } else {
      const p = plans[m.id]?.[k];
      if (!p || p.kind === "idle" || isInstant(p.kind)) continue;
      if (p.kind === "wind") {
        // the second action of a card that fills the round
        const first = plans[m.id]?.[0];
        if (k !== 1 || !first || (first.cost ?? 1) < 2) continue;
        a = { ...cloneAction(first), part: 2 };
      } else a = p;
    }
    if (m.st.jammed && a.kind !== SELF_DESTRUCT) {
      m.st.jammed = false;
      notes.push({ id: m.id, kind: "jammed", card: a.kind });
      continue;
    }
    // a Damaged frame's parts can fail (basic cards come with the frame and always work)
    if (CARD_MODULE[a.kind] && !a.part && rollFault(c, m)) {
      notes.push({ id: m.id, kind: "malfunction", card: a.kind });
      continue;
    }
    if ((a.cost ?? 1) > 1 && !a.part) notes.push({ id: m.id, kind: "charge", card: a.kind });
    acts.set(m.id, a);
  }
  if (notes.length) c.events.push({ t: "status", notes });
  return acts;
}

// ================================================================================================ guard

/** DEFEND cards go up, and the guard-like halves of other cards (WINGS takes off, TRANCE). */
function guardPhase(c: Ctx, acts: Map<string, Action>, plans: Record<string, Plan>): void {
  const guards: Extract<GameEvent, { t: "guard" }>["guards"] = [];
  const add = (m: Mech, kind: GuardKind, card: CardId, extra: { amount?: number; dir?: number } = {}) =>
    guards.push({ id: m.id, kind, card, ...extra, hp: m.hp });
  const round = c.s.round;
  for (const [id, a] of acts) {
    const m = c.byId.get(id)!;
    const card = playedCard(a);
    const lv = level(m, card);
    if (card === "flutter" && !a.part) {
      m.st.flying = true;
      add(m, "dodge", card);
      continue;
    }
    if (CARDS[card]?.phase !== "guard" || a.part) continue;
    // a new DEFEND card ends the one before it
    if (isDefend(card)) m.st.defend = null;
    const up = (kind: GuardKind, extra: { dir?: number } = {}) => {
      // READY GUARD: one put up before the round's first action holds through that action
      const pre = c.slot === 2 && extraKind(c.s, m) === "pre";
      m.st.defend = { card, level: lv, ...(extra.dir !== undefined ? { dir: extra.dir } : {}), kata: !!passive(m, "kata"), at: { ...m.pos }, ...(pre ? { pre: true } : {}) };
      add(m, kind, card, extra);
    };
    switch (card) {
      case "guard":
        up("guard");
        break;
      case "brace":
      case "fortify":
        up("brace");
        break;
      case "barrier":
        up("shield");
        break;
      case "parry":
        up("parry");
        break;
      case "shieldwall": {
        const d = a.dir ?? m.facing;
        m.facing = d;
        up("shield", { dir: d });
        break;
      }
      case "stance":
        up("stance");
        if (lv >= 2) m.st.stanceUp = true;
        break;
      case "anchor":
        m.st.anchorUntil = round;
        if (lv >= 2) up("anchor");
        else add(m, "anchor", card);
        break;
      case "endure":
        m.st.endureUntil = round;
        if (lv >= 2) m.st.endurePush = round;
        add(m, "steady", card);
        break;
      case "fieldrepair":
        add(m, "restore", card, { amount: repair(m, cardNum("fieldrepair", "repair", lv)) });
        break;
      case "lockdown":
        m.st.lockUntil = round;
        if (cardNum("lockdown", "repair", lv) > 0) m.st.lockRepair = true;
        add(m, "anchor", card);
        break;
      case "trance": {
        if (m.st.tranceUsed) break;
        // Mk II: an empty action straight after it keeps it up
        const order = slotOrder(c.s, m);
        const next = order[order.indexOf(c.slot) + 1];
        const nextIdle = next !== undefined && (plans[id]?.[next]?.kind ?? "idle") === "idle" && !plans[id]?.[next]?.recal;
        m.st.trance = lv >= 2 && nextIdle ? [c.slot, next] : [c.slot];
        add(m, "dodge", card);
        break;
      }
    }
  }
  if (guards.length) c.events.push({ t: "guard", guards });
}

// ================================================================================================ blows

/** One attack, ready to land. */
interface Blow {
  src: string;
  card: CardId;
  fx: FxKind;
  dir: number;
  target: Hex;
  tiles: Area[];
  melee: boolean;
  ranged: boolean;
  /** An attack card: attack bonuses ride on it. */
  attack: boolean;
  /** HELLFIRE Mk II's third volley, landing beside whatever its mech plays: it takes no attack bonuses. */
  flat?: boolean;
  self?: number;
  /** The self-damage is only paid if the blow lands on a mech (ALL IN, SCRAP BURST). */
  selfOnHit?: boolean;
  /** Can't be reduced. */
  pierce?: boolean;
  /** Only the first mech in the line. */
  firstOnly?: boolean;
  /** GRAPPLE: mechs hit can't move. */
  hold?: boolean;
  /** STUNNING FIST: cancels the mech's next action. */
  stun?: boolean;
  /** MINE: leaves a mine on each plate. */
  mine?: boolean;
}

/** When a mech's attack this action lands. Spends QUICKSTEP's FAST. */
function timingOf(c: Ctx, m: Mech, a: Action): Timing | null {
  const card = playedCard(a);
  const def = CARDS[card];
  if (!def || (def.cat !== "melee" && def.cat !== "ranged") || card === "passcut") return card === SELF_DESTRUCT && a.part === 2 ? "normal" : null;
  if (card === SELF_DESTRUCT && a.part !== 2) return null;
  const lv = level(m, card);
  if (card === "strafe" || card === "shoulder" || card === "bombard" || card === "hellfire") return "normal";
  let t: Timing = def.tags.includes("fast") ? "fast" : def.tags.includes("priority") ? "priority" : def.tags.includes("slow") ? "slow" : "normal";
  if (card === "cyclone") t = lv >= 2 ? "priority" : "slow";
  if (t === "normal" || t === "slow") {
    const prev = m.st.last ? CARDS[m.st.last] : undefined;
    if (m.st.quick) {
      m.st.quick = false;
      t = "fast";
    } else if (m.kit?.trait === "runngun" && def.cat === "ranged" && prev && movesYou(m, { kind: m.st.last! })) t = "fast";
    else if (m.kit?.trait === "flow" && def.cat === "melee" && prev?.cat === "melee") t = "fast";
  }
  return t;
}

/** The random half of the plates within 2 that a HELLFIRE volley hits, and the rest. */
function hellfireSplit(c: Ctx, at: Hex): [Hex[], Hex[]] {
  const all = hexesWithin(2).map((d) => add(at, d)).filter((h) => !eq(h, at));
  const [mixed, next] = shuffle(all, c.s.rng);
  c.s.rng = next;
  const half = Math.ceil(mixed.length / 2);
  return [mixed.slice(0, half), mixed.slice(half)];
}

/** An attack card as a blow, from where the attacker stands now. */
function blowOf(c: Ctx, m: Mech, a: Action): Blow | null {
  const card = playedCard(a);
  const def = CARDS[card];
  if (!def) return null;
  const lv = level(m, card);
  let tiles: Area[];
  if (card === "hellfire") {
    if (a.part === 2) tiles = (m.st.volley ?? []).map((at) => ({ at, dmg: cardNum("hellfire", "dmg", lv) }));
    else {
      const [first, rest] = hellfireSplit(c, m.pos);
      m.st.volley = rest;
      tiles = first.map((at) => ({ at, dmg: cardNum("hellfire", "dmg", lv) }));
    }
  }
  // BODY CHECK has done its moving by now: it hits the next plate from here
  else tiles = footprint(c.b, m, card === "shoulder" ? { ...a, dist: 0 } : a, m.pos, { telemetry: !!m.st.telemetry });
  if (def.tags.includes("ranged")) m.st.telemetry = false;
  if (!tiles.length) return null;
  const target = a.target ? { ...a.target } : tiles[0]?.at ?? m.pos;
  const blow: Blow = {
    src: m.id,
    card,
    fx: def.fx,
    dir: typeof a.dir === "number" ? a.dir : roughDir(m.pos, target),
    target,
    tiles,
    melee: def.tags.includes("melee"),
    ranged: def.tags.includes("ranged"),
    attack: card !== SELF_DESTRUCT,
    pierce: def.tags.includes("pierce"),
  };
  switch (card) {
    case "allin":
      blow.self = Math.max(0, (a.x ?? 1) - cardNum("allin", "cut", lv));
      blow.selfOnHit = true;
      break;
    case "scrapburst":
      blow.self = cardNum("scrapburst", "self", lv);
      blow.selfOnHit = true;
      break;
    case "vendetta":
      blow.self = cardNum("vendetta", "self", lv);
      break;
    case "issen":
      if (!untouched(c.s, m) && !m.st.focus) for (const t of blow.tiles) t.dmg = Math.max(0, t.dmg - cardNum("issen", "hurt", lv));
      m.st.focus = false;
      break;
    case "railshot":
      blow.firstOnly = lv < 2;
      break;
    case "harpoon":
      blow.firstOnly = true;
      break;
    case "grab":
      blow.hold = true;
      break;
    case "stun":
      blow.stun = true;
      break;
    case "mine":
      blow.mine = true;
      break;
    case "whirl":
      if (lv >= 2 && c.slot === 0) m.st.whirl = true;
      break;
  }
  return blow;
}

/** Does a Shield Wall on `m` face the attacker? Its front is the 120 degrees around its direction. */
function shieldBlocks(m: Mech, dir: number, attacker: Mech): boolean {
  if (eq(attacker.pos, m.pos)) return false;
  const ax = 0.75 * (attacker.pos.q - m.pos.q), ay = attacker.pos.r - m.pos.r + (attacker.pos.q - m.pos.q) / 2;
  const angles = [-90, -30, 30, 90, 150, -150];
  const a = (Math.atan2(ay, ax) * 180) / Math.PI;
  let diff = Math.abs(a - angles[dir]) % 360;
  if (diff > 180) diff = 360 - diff;
  return diff <= 60.5;
}

interface Displace {
  id: string;
  kind: "shove" | "pull" | "throw";
  dir: number;
  n: number;
  /** Pulls toward a plate re-aim every step. */
  toward?: Hex;
  src: string;
}

interface Queued {
  displace: Displace[];
  /** MINE: plates to lay a mine on, once the PUSHes are done. */
  places: { at: Hex; owner: string }[];
}

/** A block that stops this attack on `tm` dead: "deals you no damage". */
function blockOf(c: Ctx, tm: Mech, blow: Blow, src: Mech): Hit["note"] | null {
  if (untouchable(c.s, tm)) return "block";
  const d = defendUp(tm);
  if (d) {
    if (d.card === "barrier" && blow.ranged) return "shield";
    if (d.card === "parry" && (blow.melee || (blow.ranged && d.level >= 2))) {
      tm.st.focus = true;
      return "parry";
    }
    if (d.card === "shieldwall" && shieldBlocks(tm, d.dir ?? tm.facing, src)) return "shield";
    if (d.card === "stance" && blow.melee && !d.spent) {
      d.spent = true;
      tm.st.focus = true;
      return "block";
    }
  }
  return null;
}

/** TRANCE's step: the adjacent plate nearest the centre that's free, or null. */
function tranceStep(c: Ctx, m: Mech): Hex | null {
  let best: Hex | null = null;
  for (let d = 0; d < 6; d++) {
    const h = step(m.pos, d);
    if (!standable(c.b, h) || c.b.mech(h)) continue;
    if (!best || ringOf(h) < ringOf(best)) best = h;
  }
  return best;
}

/** Lands a set of blows at once: blocks, bonuses, reductions, then the side effects. */
function landBlows(c: Ctx, blows: Blow[], q: Queued): void {
  if (!blows.length) return;
  c.events.push({
    t: "strikes",
    strikes: blows.map((bw): Strike => ({ id: bw.src, move: bw.card, fx: bw.fx, dir: bw.dir, target: { ...bw.target }, tiles: bw.tiles.map((t) => ({ ...t.at })) })),
  });
  interface Landed {
    blow: Blow;
    target: Mech;
    area: Area;
    amount: number;
  }
  const landed: Landed[] = [];
  const hits: Hit[] = [];
  const pillarHits = new Map<string, number>();
  /** Melee attacks a block or a parry turned aside: the defender may hit back. */
  const turned: { src: Mech; by: Mech; parry: boolean; shield: boolean }[] = [];
  const trances: Mech[] = [];
  for (const blow of [...blows].sort((x, y) => (x.src < y.src ? -1 : x.src > y.src ? 1 : 0))) {
    const src = c.byId.get(blow.src)!;
    // what the attacker brings to this attack: some to the first mech it hits, some to every hit
    let first = 0;
    let every = 0;
    if (blow.attack && !blow.flat) {
      if (src.st.quickHit) first += cardNum("quickstep", "bonus", level(src, "quickstep"), 1);
      if (src.st.momentum) {
        if (passive(src, "momentum") >= 2) every++;
        else if (passive(src, "momentum")) first++;
      }
      if (passive(src, "redline") && inRedline(src)) first++;
      if (src.kit?.trait === "furnace" && src.st.furnace) first++;
      if (src.st.calm) first++;
      if (blow.melee && src.st.stanceUp) first++;
      if (blow.melee && passive(src, "heavyact")) every++;
      src.st.quickHit = false;
      src.st.momentum = false;
      src.st.furnace = false;
      src.st.calm = false;
      if (blow.melee) src.st.stanceUp = false;
    }
    let firstLeft = first > 0;
    let mechs = 0;
    for (const area of blow.tiles) {
      const t = c.b.terrain(area.at);
      if (t?.kind === "pillar" && area.dmg > 0) pillarHits.set(key(t.at), (pillarHits.get(key(t.at)) ?? 0) + area.dmg);
      const tm = c.b.mech(area.at);
      if (!tm || tm.id === blow.src || !tm.alive) continue;
      if (blow.firstOnly && mechs > 0) continue;
      mechs++;
      const block = area.dmg > 0 || blow.hold || blow.stun ? blockOf(c, tm, blow, src) : null;
      if (block) {
        hits.push({ target: tm.id, src: blow.src, move: blow.card, amount: 0, braced: true, hp: tm.hp, note: block });
        if (blow.melee) turned.push({ src, by: tm, parry: block === "parry" && defendUp(tm)?.card === "parry", shield: defendUp(tm)?.card === "shieldwall" && (defendUp(tm)?.level ?? 1) >= 2 });
        continue;
      }
      // TRANCE: the first hit this round misses, and the mech steps toward the centre
      if (blow.attack && tm.st.trance?.includes(c.slot) && !tm.st.tranceUsed) {
        tm.st.tranceUsed = true;
        hits.push({ target: tm.id, src: blow.src, move: blow.card, amount: 0, braced: true, hp: tm.hp, note: "miss" });
        trances.push(tm);
        if (blow.melee) turned.push({ src, by: tm, parry: false, shield: false });
        continue;
      }
      let amount = area.dmg;
      if (amount > 0 && blow.attack && !blow.flat) {
        amount += every;
        if (firstLeft) {
          amount += first;
          firstLeft = false;
        }
        if (src.kit?.trait === "longshot" && distance(src.pos, tm.pos) >= 3) amount++;
        const fc = passive(src, "firecontrol");
        if (blow.ranged && fc && (src.st.fireUsed ?? 0) < (fc >= 2 ? 2 : 1)) {
          amount++;
          src.st.fireUsed = (src.st.fireUsed ?? 0) + 1;
        }
      }
      landed.push({ blow, target: tm, area, amount });
    }
  }
  for (const l of landed) {
    if (l.amount > 0 || l.area.dmg > 0) hits.push(hitOf(l.target, l.blow.src, l.blow.card, hurt(c, l.target, l.amount, { melee: l.blow.melee, pierce: l.blow.pierce })));
    else hits.push({ target: l.target.id, src: l.blow.src, move: l.blow.card, amount: 0, braced: false, hp: l.target.hp, note: "effect" });
  }
  // what landing does besides damage
  const notes: StatusNote[] = [];
  const fed = new Set<Blow>();
  for (const l of landed) {
    const src = c.byId.get(l.blow.src)!;
    const tm = l.target;
    if (l.blow.melee && l.blow.attack && !fed.has(l.blow)) {
      fed.add(l.blow);
      // BLOOD RUSH and SCRAP FEED: a melee attack that hits
      if (src.kit?.trait === "bloodrush") src.st.rush = (src.st.rush ?? 0) + 2;
      if (src.kit?.trait === "juggernaut" && src.alive && src.hp > 0) {
        const g = repair(src, 1);
        if (g) notes.push({ id: src.id, kind: "restore", amount: g, hp: src.hp, card: l.blow.card });
      }
    }
    if (l.blow.melee) {
      const thorns = (passive(tm, "retaliation") ? (passive(tm, "retaliation") >= 2 ? 2 : 1) : 0) + (tm.kit?.trait === "spiked" ? 1 : 0);
      if (thorns) {
        hits.push(hitOf(src, tm.id, "retaliation", hurt(c, src, thorns), "retaliate"));
        touch(c, tm.id, src.id);
      }
    }
    if (l.area.shove) {
      const extra = l.blow.melee && passive(src, "hydraulics") ? 1 : 0;
      q.displace.push({ id: tm.id, kind: "shove", dir: l.area.shove.dir, n: l.area.shove.n + extra, src: src.id });
    }
    if (l.area.pull) q.displace.push({ id: tm.id, kind: "pull", dir: opposite(l.blow.dir), n: l.area.pull, src: src.id });
    if (l.blow.hold && tm.alive) {
      tm.st.heldBy = src.id;
      tm.st.heldAt = { ...src.pos };
      tm.st.heldUntil = level(src, "grab") >= 2 ? 0 : c.s.round;
      notes.push({ id: tm.id, kind: "pin", card: "grab" });
    }
    if (l.blow.stun && tm.alive) {
      // a part of this action it hasn't done yet is cancelled; else its next action
      const t = c.timing.get(tm.id);
      const a = c.acts.get(tm.id);
      const pending = (t === "normal" || t === "slow") || (!!a && isSlow(a) && movesYou(tm, a));
      if (pending && !c.cancelled.has(tm.id)) {
        c.cancelled.add(tm.id);
        notes.push({ id: tm.id, kind: "cancel", card: a ? playedCard(a) : undefined });
      } else {
        tm.st.jammed = true;
        notes.push({ id: tm.id, kind: "jam", amount: 1 });
      }
      if (level(src, "stun") >= 2) tm.st.stunNext = true;
    }
  }
  // blocks that hit back: PARRY, Riposte Servos, SHIELD WALL Mk II
  for (const { src, by, parry, shield } of turned) {
    if (!by.alive || by.hp <= 0 || src.id === by.id) continue;
    const servos = passive(by, "riposte");
    const n = (parry ? cardNum("parry", "riposte", level(by, "parry")) : 0) + (servos ? (servos >= 2 ? 2 : 1) : 0);
    if (n > 0) {
      hits.push(hitOf(src, by.id, parry ? "parry" : "riposte", hurt(c, src, n), "riposte"));
      touch(c, by.id, src.id);
    }
    if (shield && !eq(src.pos, by.pos)) q.displace.push({ id: src.id, kind: "shove", dir: roughDir(by.pos, src.pos), n: 1, src: by.id });
  }
  for (const blow of blows) {
    if (!blow.self) continue;
    const hit = landed.some((l) => l.blow === blow && l.target.id !== blow.src);
    if (blow.selfOnHit && !hit) continue;
    const src = c.byId.get(blow.src)!;
    hits.push(hitOf(src, src.id, blow.card, hurt(c, src, blow.self, { self: true }), "self"));
  }
  for (const blow of blows) if (blow.mine) for (const t of blow.tiles) q.places.push({ at: { ...t.at }, owner: blow.src });
  if (hits.length) c.events.push({ t: "hits", hits });
  cheer(c, landed.filter((l) => l.amount > 0 || l.blow.hold || l.blow.stun).map((l) => ({ src: l.blow.src, target: l.target.id, read: wentElsewhere(c, l.target) })));
  if (notes.length) c.events.push({ t: "status", notes });
  // TRANCE steps
  if (trances.length) {
    const moves: MoveStep[] = [];
    for (const m of trances) {
      const to = tranceStep(c, m);
      if (!to || !m.alive) continue;
      moves.push({ id: m.id, from: { ...m.pos }, to: { ...to } });
      m.pos = { ...to };
    }
    if (moves.length) {
      c.events.push({ t: "move", tick: 0, moves, blocked: [], teleports: moves.map((mv) => mv.id), cards: Object.fromEntries(moves.map((mv) => [mv.id, "trance"])) });
      checkMines(c, moves.map((mv) => mv.id));
    }
  }
  for (const [k, dmg] of pillarHits) {
    const t = c.s.terrain.find((x) => key(x.at) === k);
    if (!t) continue;
    t.hp = Math.max(0, t.hp - dmg);
    const broken = t.hp <= 0;
    if (broken) c.s.terrain = c.s.terrain.filter((x) => x !== t);
    c.events.push({ t: "terrain", at: { ...t.at }, hp: t.hp, broken });
  }
}

/** The attacks in `acts` that land at this timing, as blows. */
function attacksAt(c: Ctx, acts: Map<string, Action>, t: Timing): Blow[] {
  const out: Blow[] = [];
  for (const [id, a] of acts) {
    const m = c.byId.get(id)!;
    if (!m.alive || m.hp <= 0 || c.timing.get(id) !== t || c.cancelled.has(id)) continue;
    face(m, a);
    const bw = blowOf(c, m, a);
    if (!bw) continue;
    if (bw.card === "bombard") c.late.push(bw);
    else out.push(bw);
  }
  return out;
}

/** HELLFIRE Mk II's third volleys, from last round: they land in the first action, after its attacks, whatever their mechs do. */
function salvos(c: Ctx): Blow[] {
  if (c.slot !== 0) return [];
  const out: Blow[] = [];
  for (const m of c.s.mechs) {
    const v = m.st.salvo;
    if (!v || v.round !== c.s.round) continue;
    m.st.salvo = undefined;
    if (!v.tiles.length) continue;
    const at = v.tiles[0];
    out.push({
      src: m.id, card: "hellfire", fx: "shell", dir: roughDir(m.pos, at), target: { ...at }, tiles: v.tiles.map((t) => ({ at: { ...t }, dmg: cardNum("hellfire", "dmg", 2) })),
      melee: false, ranged: true, attack: true, flat: true,
    });
  }
  return out;
}

// ================================================================================================ move

interface Walker {
  id: string;
  steps: number[];
  i: number;
  card: CardId;
  ram?: { dir: number; hit: boolean; level: number };
  dozer?: { pushed: Set<string>; hurt: Set<string> };
}

/** When a move goes this action: SLOW after the attacks, PRIORITY (Reflex Core) before the other moves. */
function moveTiming(m: Mech, a: Action): "priority" | "normal" | "slow" {
  if (isSlow(a)) return "slow";
  return passive(m, "reflexcore") ? "priority" : "normal";
}

/** A Move step: the moves of this timing. Jumps land first, then walkers go a plate at a time together. */
function movePhase(c: Ctx, acts: Map<string, Action>, blows: Blow[], when: "priority" | "normal" | "slow"): string[] {
  const walkers: Walker[] = [];
  const jumps: { id: string; to: Hex; card: CardId; level: number; from: Hex }[] = [];
  const fellAll: string[] = [];
  const notes: StatusNote[] = [];
  for (const [id, a] of acts) {
    const m = c.byId.get(id)!;
    if (!movesYou(m, a) || moveTiming(m, a) !== when || !m.alive || m.hp <= 0) continue;
    const card = playedCard(a);
    // WINGS takes off in the first action and lands in the second
    if (card === "flutter" && a.part !== 2) continue;
    if (c.cancelled.has(id)) continue;
    const lv = level(m, card);
    if (heldNow(c.s, m)) {
      notes.push({ id, kind: "pinned", card });
      continue;
    }
    // TELEPORT: damage this action cancels it (Mk II: not)
    if (card === "blink" && lv < 2 && c.hurtNow.has(id)) {
      notes.push({ id, kind: "cancel", card });
      continue;
    }
    face(m, a);
    if (card === "zipline") {
      c.noBump.add(id);
      const extra = cardNum("zipline", "bump", lv);
      if (extra) c.hardBump.set(id, extra);
    }
    if (card === "bulldoze" || card === "shoulder") c.noBump.add(id);
    if (card === "quickstep") (m.st.quick = true), (m.st.quickHit = true);
    if (isJump(card)) {
      if (card === "flutter") m.st.flying = false;
      if (a.target && !eq(a.target, m.pos)) jumps.push({ id, to: { ...a.target }, card, level: lv, from: { ...m.pos } });
      continue;
    }
    const steps = Array(Math.max(0, a.dist ?? 0)).fill(a.dir ?? 0);
    const w: Walker = { id, steps, i: 0, card };
    if (card === "ram") w.ram = { dir: a.dir ?? 0, hit: false, level: lv };
    if (card === "bulldoze") w.dozer = { pushed: new Set(), hurt: new Set() };
    walkers.push(w);
  }
  if (notes.length) c.events.push({ t: "status", notes });
  const moved = (m: Mech, card: CardId) => {
    m.st.moved[c.slot] = true;
    // moving under your own power sets up Momentum Governor and Race Telemetry (a move card's own move, not an attack's)
    if (CARDS[card]?.cat === "move" || card === "scoot") {
      m.st.momentum = true;
      m.st.telemetry = true;
    }
  };

  // jumps land first, all at once: a plate two of them pick, or one with a mech on it, refuses them
  if (jumps.length) {
    const moves: MoveStep[] = [], blocked: Blocked[] = [];
    for (const t of jumps) {
      const m = c.byId.get(t.id)!;
      const clash = jumps.some((o) => o !== t && eq(o.to, t.to));
      if (clash || !standable(c.b, t.to) || c.b.mech(t.to)) blocked.push({ id: t.id, from: { ...m.pos }, toward: t.to });
      else moves.push({ id: t.id, from: { ...m.pos }, to: { ...t.to } });
    }
    for (const mv of moves) {
      const m = c.byId.get(mv.id)!;
      m.pos = { ...mv.to };
      moved(m, jumps.find((t) => t.id === mv.id)!.card);
    }
    c.events.push({ t: "move", tick: 0, moves, blocked, teleports: jumps.map((t) => t.id), cards: Object.fromEntries(jumps.map((t) => [t.id, t.card])) });
    checkMines(c, moves.map((mv) => mv.id));
    for (const t of jumps)
      if (t.card === "passcut" && moves.some((mv) => mv.id === t.id)) {
        // the cut lands on the plate it passed through
        const m = c.byId.get(t.id)!;
        const tiles = footprint(c.b, m, { kind: "passcut", target: t.to }, t.from);
        blows.push({ src: t.id, card: "passcut", fx: "slash", dir: m.facing, target: tiles[0]?.at ?? { ...m.pos }, tiles, melee: true, ranged: false, attack: true });
      }
  }

  const selfHits: Hit[] = [];
  const maxSteps = Math.max(0, ...walkers.map((w) => w.steps.length));
  for (let tick = 1; tick <= maxSteps; tick++) {
    const intents: Intent[] = [];
    const active: Walker[] = [];
    for (const w of walkers) {
      const m = c.byId.get(w.id)!;
      if (w.i >= w.steps.length || !m.alive || m.hp <= 0) continue;
      const next = step(m.pos, w.steps[w.i]);
      if (!standable(c.b, next)) {
        w.i = w.steps.length; // walking stops at edges, walls and barriers; it never carries you off
        continue;
      }
      intents.push({ id: w.id, to: next, fall: false, shove: false });
      active.push(w);
    }
    if (!intents.length) break;
    // bulldozers push whatever stands still in front of them
    const moving = new Set(intents.map((i) => i.id));
    const dozedBy = new Map<string, string>();
    for (const w of active) {
      if (!w.dozer) continue;
      const dir = w.steps[w.i];
      const chain: Mech[] = [];
      let at = step(c.byId.get(w.id)!.pos, dir);
      for (let o = c.b.mech(at); o && !moving.has(o.id); o = c.b.mech(at)) {
        chain.push(o);
        at = step(at, dir);
      }
      if (!chain.length) continue;
      if (chain.some((o) => !canBePushed(c.s, o) || pushCut(c.s, o) >= 1)) continue; // can't push: the bulldozer is blocked
      for (const o of chain) {
        const to = step(o.pos, dir);
        intents.push({ id: o.id, to, fall: c.b.exists(to) || mayFall(c, o), shove: true });
        moving.add(o.id);
        w.dozer.pushed.add(o.id);
        dozedBy.set(o.id, w.id);
      }
    }
    const r = runStep(c, intents);
    const walkerOf = new Map(walkers.map((w) => [w.id, w]));
    for (const mv of r.moved) {
      const w = walkerOf.get(mv.id);
      if (w && moving.has(mv.id) && w.i < w.steps.length && eq(mv.to, step(mv.from, w.steps[w.i]))) {
        w.i++;
        moved(c.byId.get(mv.id)!, w.card);
      }
    }
    // rams that reach a mech hit it instead of bumping
    const ramHits = new Set<string>();
    for (const bl of r.blocked) {
      const w = walkerOf.get(bl.id);
      if (w && active.includes(w)) w.i = w.steps.length;
      if (w?.ram && active.includes(w) && !w.ram.hit && bl.by && (bl.why === "occupied" || bl.why === "swap")) {
        const target = c.byId.get(bl.by)!;
        w.ram.hit = true;
        ramHits.add(bl.id);
        blows.push({
          src: w.id, card: "ram", fx: "ram", dir: w.ram.dir, target: { ...target.pos },
          tiles: [{ at: { ...target.pos }, dmg: cardNum("ram", "dmg", w.ram.level), shove: { dir: w.ram.dir, n: cardNum("ram", "push", w.ram.level) } }],
          melee: false, ranged: false, attack: false,
        });
      }
    }
    const bumps = bumpsOf(r, intents, (bl) => ramHits.has(bl.id) || (!!bl.by && ramHits.has(bl.by) && walkerOf.get(bl.by)?.ram?.hit === true && r.blocked.some((x) => x.id === bl.by && x.by === bl.id)));
    c.events.push({ t: "move", tick, moves: r.moved, blocked: r.blocked.map(({ id, from, toward }) => ({ id, from, toward })), cards: Object.fromEntries(active.map((w) => [w.id, w.card])) });
    if (r.fell.length) {
      c.events.push({ t: "push", moves: [], fell: r.fell, blocked: [], pinned: [] });
      fellAll.push(...r.fell.map((f) => f.id));
    }
    if (bumps.length) {
      const walking = new Set(active.map((w) => w.id));
      const by = (id: string) => dozedBy.get(id) ?? (walking.has(id) ? id : undefined);
      c.events.push({ t: "bump", bumps, damage: applyBumps(c, bumps, by) });
      blameBumps(c, bumps, by);
    }
    // BARGE hurts everything it pushes, once
    const dozed: Hit[] = [];
    const shunted: { src: string; target: string; read: boolean }[] = [];
    for (const w of walkers)
      if (w.dozer)
        for (const id of w.dozer.pushed) {
          const o = c.byId.get(id)!;
          if (w.dozer.hurt.has(id)) continue;
          const fell = r.fell.some((f) => f.id === id);
          if (!fell && !r.moved.some((mv) => mv.id === id)) continue;
          w.dozer.hurt.add(id);
          shunted.push({ src: w.id, target: id, read: false });
          if (fell) continue;
          dozed.push(hitOf(o, w.id, "bulldoze", hurt(c, o, cardNum("bulldoze", "dmg", level(c.byId.get(w.id)!, "bulldoze")))));
        }
    if (dozed.length) c.events.push({ t: "hits", hits: dozed });
    cheer(c, shunted);
    checkMines(c, r.moved.map((mv) => mv.id));
  }

  // RECKLESS RAM costs 1 if it reached someone (Mk II: nothing)
  for (const w of walkers)
    if (w.ram?.hit && cardNum("ram", "self", w.ram.level) > 0) {
      const m = c.byId.get(w.id)!;
      if (m.alive) selfHits.push(hitOf(m, m.id, "ram", hurt(c, m, cardNum("ram", "self", w.ram.level), { self: true }), "self"));
    }
  if (selfHits.length) c.events.push({ t: "hits", hits: selfHits });
  return fellAll;
}

// ================================================================================================ pushes

/**
 * PUSHes and PULLs, all at once. FORTIFY, ANCHOR, LOCKDOWN and WINGS hold you still, IRON STANCE and ENDURE Mk II
 * shrug off PUSHes (ENDURE Mk I makes them 1 shorter), Mag Boots stop a ring-out at the edge, and being pushed two different ways pins you for a bump.
 * Returns the mechs that went over the edge.
 */
function displace(c: Ctx, reqs: Displace[]): string[] {
  if (!reqs.length) return [];
  const pinned: string[] = [];
  const byMech = new Map<string, Displace[]>();
  for (const r of reqs) {
    const m = c.byId.get(r.id)!;
    if (!m.alive || m.hp <= 0) continue; // wrecks stay where they fell
    if (!canBeMoved(c.s, m)) continue;
    if (r.kind === "shove" && !canBePushed(c.s, m)) continue;
    const n = r.kind === "shove" ? r.n - pushCut(c.s, m) : r.n;
    if (n <= 0) continue;
    byMech.set(m.id, [...(byMech.get(m.id) ?? []), { ...r, n }]);
  }
  const plan: Displace[] = [];
  for (const [id, rs] of byMech) {
    const dirs = new Set(rs.map((r) => r.dir));
    if (dirs.size > 1) pinned.push(id);
    else {
      const kind = rs.some((r) => r.kind === "throw") ? "throw" : rs.some((r) => r.kind === "shove") ? "shove" : "pull";
      const best = rs.filter((r) => r.kind === kind).sort((x, y) => y.n - x.n)[0];
      plan.push(best);
    }
  }
  const pushedBy = (id: string) => plan.find((p) => p.id === id)?.src;
  const fell: string[] = [];

  if (pinned.length) {
    c.events.push({ t: "push", moves: [], fell: [], blocked: [], pinned: [...pinned].sort() });
    const pb = pinned.map((id) => ({ ids: [id], at: { ...c.byId.get(id)!.pos } }));
    c.events.push({ t: "bump", bumps: pb, damage: applyBumps(c, pb) });
  }

  // pushes and pulls go a plate at a time, together
  const left = new Map(plan.map((p) => [p.id, p]));
  const remaining = new Map([...left].map(([id, p]) => [id, p.n]));
  const pulls: string[] = [];
  for (let tick = 0; tick < 8 && [...remaining.values()].some((n) => n > 0); tick++) {
    const intents: Intent[] = [];
    for (const [id, p] of left) {
      if ((remaining.get(id) ?? 0) <= 0) continue;
      const m = c.byId.get(id)!;
      if (!m.alive || fell.includes(id)) continue;
      let dir = p.dir;
      if (p.toward) {
        if (eq(m.pos, p.toward)) {
          remaining.set(id, 0);
          continue;
        }
        dir = roughDir(m.pos, p.toward);
        if (distance(step(m.pos, dir), p.toward) >= distance(m.pos, p.toward)) {
          remaining.set(id, 0);
          continue;
        }
      }
      const to = step(m.pos, dir);
      if (p.kind === "pull" && (!standable(c.b, to) || (c.b.mech(to) && !left.has(c.b.mech(to)!.id)))) {
        remaining.set(id, 0);
        continue;
      }
      const shove = p.kind !== "pull";
      intents.push({ id, to, fall: shove && (c.b.exists(to) || mayFall(c, m)), shove, soft: !shove });
      if (!shove) pulls.push(id);
    }
    if (!intents.length) break;
    const r = runStep(c, intents);
    for (const mv of r.moved) remaining.set(mv.id, (remaining.get(mv.id) ?? 1) - 1);
    for (const bl of r.blocked) remaining.set(bl.id, 0);
    for (const f of r.fell) {
      remaining.set(f.id, 0);
      fell.push(f.id);
    }
    const tickBumps = bumpsOf(r, intents);
    c.events.push({
      t: "push",
      moves: r.moved,
      fell: r.fell,
      blocked: r.blocked.map(({ id, from, toward }) => ({ id, from, toward })),
      pinned: [],
      ...(pulls.length ? { pulls: [...new Set(pulls)] } : {}),
    });
    if (tickBumps.length) {
      c.events.push({ t: "bump", bumps: tickBumps, damage: applyBumps(c, tickBumps, pushedBy) });
      blameBumps(c, tickBumps, pushedBy);
    }
    checkMines(c, r.moved.map((mv) => mv.id));
  }
  return fell;
}

/** MINEs land on plates that can hold one. A plate two pilots pick at once refuses both. */
function placeMines(c: Ctx, places: Queued["places"]): void {
  if (!places.length) return;
  const placed: ArenaObject[] = [];
  const picks = places.map((p) => key(p.at));
  const clashes = new Set(picks.filter((k, i) => picks.indexOf(k) !== i && places[i].owner !== places[picks.indexOf(k)].owner));
  const seen = new Set<string>();
  for (const p of places) {
    const k = key(p.at);
    if (clashes.has(k) || seen.has(k) || !c.b.exists(p.at) || c.b.terrain(p.at) || c.b.object(p.at)) continue;
    seen.add(k);
    const o: ArenaObject = { kind: "mine", at: p.at, owner: p.owner, until: 0, n: ++c.s.objectSeq };
    c.s.objects.push(o);
    placed.push({ ...o });
    const mine = c.s.objects.filter((x) => x.kind === "mine" && x.owner === p.owner).sort((x, y) => x.n - y.n);
    if (mine.length > MAX_MINES) c.s.objects = c.s.objects.filter((x) => x !== mine[0]);
  }
  if (placed.length) c.events.push({ t: "place", objects: placed });
}

// ================================================================================================ one action

/** Plays one action out for everyone in `acts`. */
function runAction(c: Ctx, acts: Map<string, Action>, plans: Record<string, Plan>): void {
  const { s } = c;
  c.acts = acts;
  c.timing = new Map();
  c.cancelled = new Set();
  c.hurtNow = new Set();
  c.noBump = new Set();
  c.hardBump = new Map();
  guardPhase(c, acts, plans);
  for (const [id, a] of acts) {
    const t = timingOf(c, c.byId.get(id)!, a);
    if (t) c.timing.set(id, t);
  }
  const hp0 = hpMap(s);
  const q: Queued = { displace: [], places: [] };
  const step = (f: () => string[] | void) => {
    if (s.over) return;
    const hp = hpMap(s);
    c.beat++;
    const fell = f() ?? [];
    eliminate(c, hp, fell);
  };
  // FAST attacks, then moves (PRIORITY first), then PRIORITY attacks, then the rest, then SLOW moves and attacks
  step(() => landBlows(c, attacksAt(c, acts, "fast"), q));
  const moveBlows: Blow[] = [];
  step(() => movePhase(c, acts, moveBlows, "priority"));
  step(() => movePhase(c, acts, moveBlows, "normal"));
  step(() => landBlows(c, attacksAt(c, acts, "priority"), q));
  step(() => {
    const blows = [...attacksAt(c, acts, "normal"), ...moveBlows];
    landBlows(c, blows.filter((bw) => c.byId.get(bw.src)!.alive), q);
    // Self Destruct: the blast has landed; now the mech that set it off is gone, whatever would have saved it
    const bombs = blows.filter((bw) => bw.card === SELF_DESTRUCT && c.byId.get(bw.src)!.alive);
    if (bombs.length) {
      const hits: Hit[] = [];
      for (const bw of bombs) {
        const m = c.byId.get(bw.src)!;
        c.scuttled.add(m.id);
        const n = m.hp;
        m.hp = 0;
        hits.push({ target: m.id, src: m.id, move: SELF_DESTRUCT, amount: n, braced: false, hp: 0, note: "self" });
      }
      c.events.push({ t: "hits", hits });
    }
  });
  // a HELLFIRE Mk II's third volley, on top of whatever its mech played
  const volleys = salvos(c);
  if (volleys.length) step(() => landBlows(c, volleys.filter((bw) => c.byId.get(bw.src)!.alive), q));
  step(() => movePhase(c, acts, [], "slow"));
  step(() => landBlows(c, attacksAt(c, acts, "slow"), q));
  // then the PUSHes, and the mines land
  if (!s.over) {
    c.beat++;
    const fell = displace(c, q.displace);
    placeMines(c, q.places);
    eliminate(c, hp0, fell);
  }
}

// ================================================================================================ the round

export function resolveRound(state: MatchState, plans: Record<string, Plan | undefined>): Resolution {
  const before = cloneState(state);
  const s = cloneState(state);
  const events: GameEvent[] = [];
  const sane: Record<string, Plan> = {};
  for (const m of s.mechs) if (m.alive) sane[m.id] = sanitizePlan(s, m, plans[m.id]);
  const extra = new Map(s.mechs.map((m) => [m.id, extraKind(s, m)]));
  const c: Ctx = {
    s,
    b: boardOf(s),
    events,
    byId: new Map(s.mechs.map((m) => [m.id, m])),
    slot: 0,
    acts: new Map(),
    timing: new Map(),
    cancelled: new Set(),
    hurtNow: new Set(),
    noBump: new Set(),
    hardBump: new Map(),
    late: [],
    start: new Map(s.mechs.map((m) => [m.id, { ...m.pos }])),
    beat: 0,
    touched: new Map(),
    scuttled: new Set(),
  };

  // the round's actions: the extra ones at the start, the two everyone has, the extra ones at the end
  const beats: { k: number; who: (m: Mech) => boolean }[] = [
    { k: 2, who: (m) => extra.get(m.id) === "pre" },
    { k: 0, who: () => true },
    { k: 1, who: () => true },
    { k: 2, who: (m) => extra.get(m.id) === "post" },
  ];
  for (const { k, who } of beats) {
    if (s.over) break;
    const main = k < 2;
    if (!main && !s.mechs.some((m) => m.alive && who(m) && sane[m.id]?.[2] && sane[m.id][2].kind !== "idle")) continue;
    c.slot = k;
    // a DEFEND card lasts its action, unless Kata Servos keep it up
    for (const m of s.mechs) if (m.st.defend && !m.st.defend.kata && !(k === 0 && m.st.defend.pre)) m.st.defend = null;
    events.push({ t: "slot", slot: k });
    const acts = chooseActs(c, sane, k, who);
    runAction(c, acts, sane);
    // WHIRLING BLADES Mk II: played in the first action, it hits again as the second ends
    if (k === 1 && !s.over) {
      const again: Blow[] = [];
      for (const m of s.mechs) {
        if (!m.st.whirl) continue;
        m.st.whirl = false;
        if (!m.alive || m.hp <= 0) continue;
        const bw = blowOf(c, m, { kind: "whirl" });
        if (bw) again.push(bw);
      }
      if (again.length) {
        const hp = hpMap(s);
        c.beat++;
        landBlows(c, again, { displace: [], places: [] });
        eliminate(c, hp);
      }
    }
    for (const m of s.mechs) if (m.alive && who(m)) m.st.last = acts.has(m.id) ? playedCard(acts.get(m.id)!) : null;
  }

  // ---- BOMBARDMENT lands as the round ends, before plates drop
  if (!s.over && c.late.length) {
    const hp = hpMap(s);
    c.beat++;
    const q: Queued = { displace: [], places: [] };
    landBlows(c, c.late, q);
    const fell = displace(c, q.displace);
    eliminate(c, hp, fell);
  }

  // ---- HELLFIRE Mk II: a third volley next round, at plates everyone sees while planning. It takes no action.
  if (!s.over)
    for (const m of s.mechs) {
      const p = sane[m.id];
      if (!m.alive || !p || p[0].kind !== "hellfire" || level(m, "hellfire") < 2 || !m.st.volley) continue;
      const [tiles] = hellfireSplit(c, m.pos);
      m.st.salvo = { tiles, round: s.round + 1 };
    }

  // ---- LOCKDOWN Mk II repairs as the round ends
  const repairs: StatusNote[] = [];
  for (const m of s.mechs)
    if (m.alive && m.st.lockRepair) {
      m.st.lockRepair = false;
      const g = repair(m, cardNum("lockdown", "repair", 2));
      if (g) repairs.push({ id: m.id, kind: "restore", amount: g, hp: m.hp, card: "lockdown" });
    }
  if (repairs.length) events.push({ t: "status", notes: repairs });

  // ---- end of round: what wears off
  for (const m of s.mechs) {
    m.st.plating = [];
    if (m.st.anchorUntil <= s.round) m.st.anchorUntil = 0;
    m.st.anchorStrike = 0;
    m.st.defend = null;
    m.st.flying = false;
    m.st.trance = [];
    m.st.volley = undefined;
    m.st.whirl = false;
    if (m.st.heldBy && m.st.heldUntil && m.st.heldUntil <= s.round) (m.st.heldBy = undefined), (m.st.heldAt = undefined), (m.st.heldUntil = undefined);
  }

  // ---- the cull
  if (!s.over) {
    const hpBefore = hpMap(s);
    let dropped = false;
    if (s.flagged.length) {
      dropped = true;
      const tiles = s.flagged;
      const keys = new Set(tiles.map(key));
      const fellMechs = s.mechs.filter((m) => m.alive && keys.has(key(m.pos)));
      const r = ringOf(tiles[0]);
      s.flagged = [];
      dropTiles(s, tiles);
      events.push({ t: "cull", ring: r, tiles, fell: fellMechs.map((m) => m.id) });
      eliminate(c, hpBefore, fellMechs.map((m) => m.id));
    }
    if (!s.over && (dropped || s.round >= (s.cullFrom ?? firstFlagRound(s.radius)))) {
      const next = nextCull(s);
      if (next) {
        s.flagged = next.tiles;
        events.push({ t: "flag", ring: next.ring, tiles: next.tiles });
      }
    }
  }
  // ---- the final bell: a match can't stall forever on the minimum arena
  if (!s.over && s.round >= RULES.maxRounds) {
    const alive = s.mechs.filter((m) => m.alive);
    const best = Math.max(...alive.map((m) => m.hp));
    const top = alive.filter((m) => m.hp === best);
    s.over = true;
    if (top.length === 1) s.winner = top[0].id;
    else s.draw = true;
    events.push({ t: "end", winner: s.winner, draw: s.draw, decision: true });
  }
  // ---- the record: what everyone played is public from now on
  for (const m of s.mechs) {
    for (const card of [...m.priv.instants, ...m.priv.spent]) m.played.push({ round: before.round, slot: -1, card });
    const p = sane[m.id];
    if (p) p.forEach((a, i) => a.kind !== "idle" && a.kind !== "wind" && !isInstant(a.kind) && m.played.push({ round: before.round, slot: i, card: a.kind }));
    if (p && p.some((a) => a.recal)) m.st.recals = [...(m.st.recals ?? []), before.round];
  }
  // ---- cards: played cards go to the discard pile (a LURCH discards the card it was flipped from); the rest of the
  // hand carries over. Then everyone draws 1 (and what their kit adds), up to their hand limit. A RECALIBRATE instead
  // repairs 1, discards what it marked and draws back up to the limit; so does a hand played out to nothing (the
  // auto-refill, unless the match turned it off).
  const draws: DrawEntry[] = [];
  for (const m of s.mechs) {
    // Mempo Faceplate: a round without a scratch
    const calm = passive(m, "zanshin") && untouched(s, m) && m.alive ? 1 : 0;
    const adrenal = passive(m, "adrenal") && inRedline(m) ? 1 : 0;
    const cache = passive(m, "datacache") ? 1 : 0;
    const rush = m.st.rush ?? 0;
    m.st.calm = calm > 0 && passive(m, "zanshin") >= 2;
    m.st.lastMoved = !!m.st.moved[1];
    m.st.moved = [false, false, false];
    m.st.furnace = false;
    m.st.rangedBonusUsed = false;
    m.st.stubbornUsed = false;
    m.st.warded = false;
    m.st.deflectUsed = false;
    m.st.stanceBlock = false;
    m.st.tranceUsed = false;
    m.st.quick = false;
    m.st.quickHit = false;
    m.st.momentum = false;
    m.st.telemetry = false;
    m.st.stanceUp = false;
    m.st.fireUsed = 0;
    m.st.magUsed = 0;
    m.st.rush = 0;
    m.st.last = null;
    // a STUNNING FIST's cancel lasts the round; Mk II's carries into the first action of the next
    m.st.jammed = !!m.st.stunNext;
    m.st.stunNext = false;
    if (!m.cards) continue;
    const d = m.cards;
    const p = sane[m.id];
    if (p)
      for (const a of p) {
        if (a.kind === "idle" || a.kind === "wind" || isInstant(a.kind)) continue;
        const card = a.kind === LURCH && a.of ? a.of : a.kind;
        if (takeFromHand(d, card)) d.discard.push(card);
      }
    d.discard.push(...m.priv.instants, ...m.priv.spent);
    const ra = p?.find((a) => a.recal) ?? null;
    if (ra) m.st.passes++;
    if (!m.alive || s.over) continue;
    const limit = handLimit(m);
    const empty = emptyRule(s);
    if (!ra && d.hand.length === 0 && empty === "refill") {
      s.rng = drawCards(d, limit, s.rng);
      m.st.reloads = (m.st.reloads ?? 0) + 1;
      draws.push({ id: m.id, kind: "clean", n: d.hand.length, hand: d.hand.length });
      continue;
    }
    // a RECALIBRATE made during planning already discarded and drew: the round's draw follows as usual
    if (ra && !ra.now) {
      const tossed: CardId[] = [];
      for (const card of ra.toss ?? []) if (takeFromHand(d, card)) d.discard.push(card), tossed.push(card);
      const hp0 = m.hp;
      if (recalRule(s) === "both") m.hp = Math.min(m.maxHp, m.hp + RULES.recalRepair);
      const had = d.hand.length;
      s.rng = drawCards(d, Math.max(0, limit - had), s.rng);
      draws.push({ id: m.id, kind: "pass", n: d.hand.length - had, hand: d.hand.length, tossed, repaired: m.hp - hp0, hp: m.hp });
      continue;
    }
    const want = Math.min(roundDraw(s) + calm + adrenal + cache + rush, Math.max(0, limit - d.hand.length));
    const had = d.hand.length;
    s.rng = drawCards(d, want, s.rng);
    // the "draw" EmptyRule: a hand still empty draws its top card
    if (d.hand.length === 0 && empty === "draw") s.rng = drawCards(d, 1, s.rng);
    draws.push({ id: m.id, kind: "one", n: d.hand.length - had, hand: d.hand.length });
  }
  if (draws.length) events.push({ t: "draw", draws });
  s.round++;
  if (!s.over) startRound(s);
  else for (const m of s.mechs) m.priv = freshPrivate();
  return { before, after: s, plans: sane, events };
}

/** The most cards a pilot draws up to. */
export function handLimit(m: Mech): number {
  return m.kit?.hand ?? 4;
}

/** The opening hand: every pilot draws up to their hand limit. */
export function dealOpening(s: MatchState): void {
  for (const m of s.mechs) if (m.alive && m.cards) s.rng = drawCards(m.cards, handLimit(m), s.rng);
}

/**
 * The start of a round for every pilot still fighting: faulty passives roll, and a Sibyl sees the hands of the
 * mechs next to it. Cards are drawn at the end of the round before (and at the start of the match), not here.
 */
export function startRound(s: MatchState): void {
  for (const m of s.mechs) {
    m.priv = freshPrivate();
    m.st.off = [];
    if (!m.alive) continue;
    if (m.kit?.faulty)
      for (const [id] of Object.entries(m.kit.passives)) {
        const [v, next] = rngNext(s.rng);
        s.rng = next;
        if (v < m.kit.faulty) m.st.off.push(id);
      }
  }
  for (const m of s.mechs) {
    if (!m.alive || m.kit?.trait !== "sibyl") continue;
    for (const o of s.mechs) {
      if (o === m || !o.alive || !o.cards || distance(o.pos, m.pos) !== 1) continue;
      m.priv.peek[o.id] = o.cards.hand.filter((x): x is CardId => x !== HIDDEN);
    }
  }
}

/** For tests and tools: every plate within the arena's starting radius. */
export const arenaPlates = (s: MatchState): Hex[] => hexesWithin(s.radius).filter(existsIn(s));
export { dirIndex, add };
