// The simultaneous resolver. Given every pilot's two-slot plan, it plays the round out and returns the new state
// plus an ordered event log for the client to animate. Nothing here depends on player order, so the same plans
// always give the same result.
//
// Each slot: choose what every pilot does (charges, jams, faulty parts), then Guard, Move, Strike and Effects, with
// eliminations after the moves and after the effects. The round ends with expiries, the cull, the final bell and
// the card cycle.

import { type Hex, key, eq, step, ring, ringOf, roughDir, distance, dirIndex, opposite, hexesWithin, add } from "./hex";
import { BUMP_DAMAGE, CLASSIC_MISSILES, IDLE, RECAL_REPAIR, WIND, recalPlan } from "./moves";
import { CARDS, BASIC_CARDS, CLASSIC_CARDS, SELF_DESTRUCT, LURCH, cardAp, isInstant, isSlow, type FxKind } from "./carddefs";
import { CARD_MODULE } from "./catalogue";
import { allowedCards, cardLevel } from "./kit";
import { scoreHype } from "./hype";
import { cloneDeck, drawCards, handCounts, redactDeck, rngNext, takeFromHand, HIDDEN } from "./cards";
import {
  aimOk,
  boardOf,
  existsIn,
  footprint,
  inRedline,
  lineTiles,
  movesYou,
  nearPath,
  plannedEnd,
  playedCard,
  throwRange,
  standable,
  zipEnd,
  HARPOON_RANGE,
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
/** The ring just outside the minimum drops in two alternating halves over two rounds. */
export const STAGGER_RING = MIN_RING + 1;
/** If nobody has won by the end of this round, the match goes to a decision on Structure. */
export const MAX_ROUNDS = 15;
export const MINE_DAMAGE = 3;
export const MAX_MINES = 3;
/** Reckless Ram deals 1 per plate moved, and never less than this. */
export const RAM_MIN = 2;
const bulldozeDamage = (level: number): number => (level >= 2 ? 2 : 1);
/** The most 0 AP cards a pilot can play in one round. */
export const MAX_FREE_INSTANTS = 2;

export { existsIn };

// ================================================================================================ arena

/** The plates the cull flags next, or null once the arena is at its minimum. */
export function nextCull(s: MatchState): { ring: number; tiles: Hex[] } | null {
  const ex = existsIn(s);
  let n = s.maxRing;
  // a ring with no plates left (holes everywhere) folds away without a warning
  while (n > MIN_RING && ring(n).every((h) => !ex(h))) n--;
  if (n <= MIN_RING) return null;
  const all = ring(n).filter((h) => !s.voids.some((v) => eq(v, h)));
  if (n > STAGGER_RING) return { ring: n, tiles: all };
  // the last ring that can fall: every other plate first, then the rest
  const left = all.filter((h) => ex(h));
  const tiles = left.length === all.length ? all.filter((_, i) => i % 2 === 0) : left;
  return tiles.length ? { ring: n, tiles } : null;
}

/** Remove plates from the arena, with anything standing on them, folding a fully dropped outer ring away. */
function dropTiles(s: MatchState, tiles: Hex[]): void {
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
    moved: [false, false],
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
      moved: [...m.st.moved] as [boolean, boolean],
      off: [...m.st.off],
      charge: m.st.charge && { ...m.st.charge, action: cloneAction(m.st.charge.action) },
      ...(m.st.recals ? { recals: [...m.st.recals] } : {}),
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
      c.cards = m.cards && redactDeck(m.cards, own, me?.priv.peek[m.id] ?? [], !!s.peek);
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
  if (Array.isArray(x.targets)) out.targets = x.targets.slice(0, 6).map(hexOf).filter((h): h is Hex => !!h);
  if (typeof x.of === "string" && CARDS[x.of]) out.of = x.of;
  return out;
}

/** How many slots at the start of this round a charge from last round holds. */
export function lockedSlots(s: MatchState, m: Mech): number {
  const c = m.st.charge;
  return c && c.round === s.round ? c.slot + 1 : 0;
}

/** A slot's place in the match, for a status that lasts one slot and may run into the next round. */
const slotNo = (round: number, slot: number): number => round * 2 + slot;

/** Is this mech Pinned in that slot of the round? It can't move itself then; it can still be moved. */
export const pinnedIn = (s: MatchState, m: Mech, slot: number): boolean => m.st.pinAt === slotNo(s.round, slot);

/** Is this mech next to one of its own barriers? Each hit deals it 1 less there. */
export const inCover = (s: MatchState, m: Mech): boolean => s.objects.some((o) => o.kind === "barrier" && o.owner === m.id && distance(o.at, m.pos) === 1);

/** The AP a card costs this pilot. */
export const costOf = (m: Mech, card: CardId): number => cardAp(card, cardLevel(m.kit, card));

/** May Echo repeat this card? */
export function echoable(m: Mech, card: CardId | null): boolean {
  if (!card || card === "echo" || card === LURCH || !CARDS[card] || isInstant(card)) return false;
  return costOf(m, card) <= (cardLevel(m.kit, "echo") >= 2 ? 2 : 1);
}

/** What an empty hand does in this match (an experimental option; old matches stored `refill: false` for "none"). */
export const emptyRule = (s: MatchState): EmptyRule => s.empty ?? (s.refill === false ? "none" : "refill");
/** How RECALIBRATE works in this match (an experimental option). */
export const recalRule = (s: MatchState): RecalRule => s.recalRule ?? "both";
/** Cards everyone draws at the end of a round, before kit adds any (an experimental option). */
export const roundDraw = (s: MatchState): number => (s.roundDraw === 0 ? 0 : 1);

/**
 * What already holds this round's free slots, in the order they were spent during planning: AP Instants (Reboot) and
 * a RECALIBRATE made at once (the "now" rule). Each fills the first free slot a charge or a committed card leaves.
 */
export function heldActions(m: Mech): Action[] {
  const out: Action[] = m.priv.spent.map((c) => ({ kind: c, cost: 1 }));
  const r = m.priv.recal;
  if (r) out.splice(Math.min(r.at, out.length), 0, { kind: "idle", recal: true, now: true, toss: [...r.toss], drew: r.drew });
  return out;
}

/** The slots holding cards committed during planning (the "draw" EmptyRule). */
export const fixedCount = (m: Mech): number => (m.priv.fixed ?? []).filter(Boolean).length;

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

/**
 * Replaces illegal actions with an empty slot ("idle") and fills in what the plan implies: windup slots, the slots
 * Instants and a RECALIBRATE already spent, AP after discounts, and the card Echo repeats. Each slot is checked from
 * where the slot before leaves the mech, as the planner saw it. Every card must be in the hand (two copies to play it
 * twice); classic allows one missile a round.
 */
export function sanitizePlan(s: MatchState, mech: Mech, plan: unknown): Plan {
  const b = boardOf(s);
  // cards committed during planning stand in their slots, whatever the plan says
  const fixed = mech.priv.fixed ?? [];
  const given = Array.isArray(plan) ? plan : [];
  const raw = [0, 1].map((k) => fixed[k] ?? given[k]);
  const out: Action[] = [IDLE, IDLE];
  const free = [true, true];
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
      const n = hand.get(c) ?? 0;
      if (n <= 0) continue;
      hand.set(c, n - 1);
      toss.push(c);
    }
    return recalPlan(toss);
  }
  const allowed = classic ? null : mech.kit ? allowedCards(mech.kit) : new Set<CardId>(BASIC_CARDS);
  let missiles = classic ? CLASSIC_MISSILES : Infinity;
  let discount = mech.priv.discount;
  let origin = mech.pos;
  let movedBefore = mech.st.lastMoved;
  let prev: CardId | null = mech.st.last;
  if (locked) {
    // the charge goes off in the last locked slot: plan the next slot from where it leaves you
    const ch = mech.st.charge!.action;
    prev = playedCard(ch);
    origin = plannedEnd(b, mech, ch, origin);
  }
  if (held.length) prev = null;
  let recalAt = -1;
  for (let k = 0; k < 2; k++) {
    if (!free[k]) {
      movedBefore = locked === k + 1 && movesYou(mech, mech.st.charge!.action);
      continue;
    }
    const a = normalizeAction(raw[k]);
    // "slot" RECALIBRATE: one action; its discards are checked once the plays have taken their cards
    if (a.recal && rule === "slot" && hand && recalAt < 0 && !fixed[k]) {
      out[k] = { kind: "idle", recal: true, toss: [] };
      recalAt = k;
      movedBefore = false;
      prev = null;
      continue;
    }
    const ok = (() => {
      if (a.kind === "idle" || a.kind === "wind") return false;
      const def = CARDS[a.kind];
      if (!def || def.phase === "instant") return false;
      // Self Destruct: every mech, any mode, no hand needed; both actions, so the next slot must be free to wind up
      if (a.kind === SELF_DESTRUCT) return k === 0 ? free[1] : true;
      if (classic && (!CLASSIC_CARDS.includes(a.kind) || (a.kind === "missile" && missiles <= 0))) return false;
      // LURCH: any card in the hand, flipped
      if (a.kind === LURCH) {
        if (classic || !s.lurch || !hand || !a.of || (hand.get(a.of) ?? 0) <= 0) return false;
      } else if (allowed && !allowed.has(a.kind)) return false;
      if (hand && a.kind !== LURCH) {
        const n = hand.get(a.kind) ?? 0;
        if (n <= 0) return false;
      }
      if (a.kind === LURCH) {
        // the card it was flipped from stays as `of`
      } else if (a.kind === "echo") {
        if (!echoable(mech, prev)) return false;
        a.of = prev!;
      } else delete a.of;
      // one plate for a card that takes several: a client from before it fired a volley
      if (a.target && !a.targets && CARDS[playedCard(a)]?.aim[0].type === "tiles") {
        a.targets = [a.target];
        delete a.target;
      }
      // Pinned: nothing that moves you goes off in this slot (a card that only starts charging here may)
      if (pinnedIn(s, mech, k) && movesYou(mech, a) && costOf(mech, a.kind) - discount <= 1) return false;
      return aimOk(b, mech, a, origin, movedBefore);
    })();
    if (!ok) {
      movedBefore = false;
      prev = null;
      continue;
    }
    const sd = a.kind === SELF_DESTRUCT;
    const from = a.kind === LURCH ? a.of! : a.kind;
    if (hand && !sd) hand.set(from, hand.get(from)! - 1);
    if (a.kind === "missile") missiles--;
    let cost = sd ? 2 : classic ? 1 : costOf(mech, a.kind);
    if (discount > 0 && cost >= 2 && !sd) {
      cost = Math.max(1, cost - discount);
      discount = 0;
    }
    a.cost = cost;
    if (fixed[k]) a.fixed = true;
    out[k] = a;
    if (cost > 1) {
      for (let j = k + 1; j <= Math.min(1, k + cost - 1); j++) (out[j] = WIND), (free[j] = false);
      prev = null;
      movedBefore = false;
    } else {
      movedBefore = movesYou(mech, a);
      origin = plannedEnd(b, mech, a, origin);
      prev = playedCard(a);
    }
  }
  if (recalAt >= 0 && hand) {
    const toss: CardId[] = [];
    for (const c of asked?.toss ?? []) {
      const n = hand.get(c) ?? 0;
      if (n <= 0) continue;
      hand.set(c, n - 1);
      toss.push(c);
    }
    out[recalAt].toss = toss;
  }
  return [out[0], out[1]];
}

/** What the planner needs to aim one slot: where the mech starts it, and what came before. */
export interface SlotFrame {
  origin: Hex;
  movedBefore: boolean;
  /** The card Echo would repeat here, or null. */
  prev: CardId | null;
  /** Can the pilot put a card here? False when a charge, a windup, a spent Instant, a RECALIBRATE made during planning
   *  or a committed card holds it. */
  open: boolean;
  /** What holds the slot when it isn't open ("spent": an AP Instant or a RECALIBRATE made during planning; "fixed": a
   *  card committed when it emptied the hand). */
  held: "charge" | "wind" | "spent" | "fixed" | null;
}

/** Walks a sanitized plan the way sanitizePlan does, and returns each slot's starting point. */
export function slotFrames(s: MatchState, mech: Mech, plan: Plan): [SlotFrame, SlotFrame] {
  const b = boardOf(s);
  const locked = lockedSlots(s, mech);
  let origin = mech.pos;
  let movedBefore = mech.st.lastMoved;
  let prev: CardId | null = mech.st.last;
  const ch = locked ? mech.st.charge!.action : null;
  if (ch) {
    prev = playedCard(ch);
    origin = plannedEnd(b, mech, ch, origin);
  }
  let spent = heldActions(mech).length;
  if (spent) prev = null;
  const out: SlotFrame[] = [];
  for (let k = 0; k < 2; k++) {
    const a = plan[k];
    const held = k < locked ? "charge" : a.kind === "wind" ? "wind" : spent > 0 && (isInstant(a.kind) || (!!a.recal && !!a.now)) ? "spent" : a.fixed ? "fixed" : null;
    out.push({ origin, movedBefore, prev, open: !held, held });
    if (held === "charge") {
      movedBefore = locked === k + 1 && movesYou(mech, ch!);
      continue;
    }
    if (held === "spent") {
      spent--;
      movedBefore = false;
      continue;
    }
    if (held === "wind") continue;
    if (a.kind === "idle") {
      movedBefore = false;
      prev = null;
      continue;
    }
    if ((a.cost ?? costOf(mech, a.kind)) > 1) {
      prev = null;
      movedBefore = false;
    } else {
      movedBefore = movesYou(mech, a);
      origin = plannedEnd(b, mech, a, origin);
      prev = playedCard(a);
    }
  }
  return [out[0], out[1]];
}

// ================================================================================================ resolution context

interface Ctx {
  s: MatchState;
  b: Board;
  events: GameEvent[];
  byId: Map<string, Mech>;
  slot: number;
  /** This slot: Brace (-1 per hit, can't be moved). */
  braced: Set<string>;
  /** This slot: Guard (-1 per hit, can still be shoved). */
  guarded: Set<string>;
  /** This slot: Sidestep (can't be shoved). */
  noShove: Set<string>;
  /** This slot: Flutter Dodge (melee misses). */
  dodge: Set<string>;
  /** This slot: Flutter Dodge Mk II (ranged hits deal 1 less). */
  veiled: Set<string>;
  shields: Map<string, { dir: number; level: number }>;
  /** This slot: Parry, by level (melee strikes deal 0 and are cut back). */
  parry: Map<string, number>;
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
  return (m.st.moved[0] || m.st.moved[1]) && !!from && !eq(from, m.pos);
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

const passive = (m: Mech, id: string): number => (m.st.off.includes(id) ? 0 : m.kit?.passives[id] ?? 0);
const level = (m: Mech, card: CardId): number => cardLevel(m.kit, card);
const anchored = (c: Ctx, m: Mech): boolean => m.st.anchorUntil >= c.s.round;
/** Untouched: has lost no Structure this round. */
export const untouched = (s: MatchState, m: Mech): boolean => (m.st.scar ?? 0) !== s.round;

interface Hurt {
  amount: number;
  braced: boolean;
  absorbed: number;
}

/** Does each hit deal this mech 1 less right now? Guard, Brace, Anchor, cover and Flutter Dodge don't add up. */
const softened = (c: Ctx, m: Mech, ranged: boolean): boolean =>
  c.braced.has(m.id) || c.guarded.has(m.id) || anchored(c, m) || (ranged && c.veiled.has(m.id)) || inCover(c.s, m);

/** Fault Tolerance: shrugs off the first shove, pull, throw, Jam, Mark or Pin each round. True if this one is ignored. */
function wardOff(m: Mech): boolean {
  if (!passive(m, "faulttol") || m.st.warded) return false;
  m.st.warded = true;
  return true;
}

/** What an Echo adds to the first hit of the card it repeats. */
const echoBonus = (m: Mech, a: Action): number => (a.kind !== "echo" ? 0 : level(m, "echo") >= 2 ? 2 : 1);

/** Deals damage through whatever softens it and Plating. Self-inflicted costs skip both; a piercing hit skips the first. */
function hurt(c: Ctx, m: Mech, amount: number, self = false, ranged = false, pierce = false): Hurt {
  let n = Math.max(0, amount);
  let braced = false;
  if (!self && !pierce && n > 0 && softened(c, m, ranged)) {
    n -= 1;
    braced = true;
  }
  let absorbed = 0;
  if (!self && n > 0) {
    for (const p of m.st.plating) {
      const t = Math.min(p.n, n);
      p.n -= t;
      n -= t;
      absorbed += t;
    }
    m.st.plating = m.st.plating.filter((p) => p.n > 0);
  }
  if (n > 0) {
    m.st.scar = c.s.round;
    m.hp = Math.max(0, m.hp - n);
    m.st.healCap = Math.min(m.maxHp, m.hp + 1);
    if (self && m.kit?.trait === "furnace") m.st.furnace = true;
  }
  return { amount: n, braced, absorbed };
}

/** Restore: never past max Structure, and never more than 1 above the lowest since the last hit. */
function restore(m: Mech, n: number): number {
  const cap = Math.min(m.maxHp, m.st.healCap);
  const gained = Math.max(0, Math.min(cap, m.hp + n) - m.hp);
  m.hp += gained;
  return gained;
}

function addPlating(m: Mech, n: number, until: number): void {
  m.st.plating.push({ n, until });
  m.st.plating.sort((a, b) => a.until - b.until);
}

const hitOf = (target: Mech, src: string, move: CardId, h: Hurt, note?: Hit["note"]): Hit => ({
  target: target.id,
  src,
  move,
  amount: h.amount,
  braced: h.braced || h.absorbed > 0,
  hp: target.hp,
  ...(note ? { note } : h.absorbed > 0 && h.amount === 0 ? { note: "plating" as const } : {}),
});

function face(m: Mech, a: Action): void {
  if (typeof a.dir === "number") m.facing = a.dir;
  else if (a.target && !eq(a.target, m.pos)) m.facing = roughDir(m.pos, a.target);
  else if (a.targets?.length) m.facing = roughDir(m.pos, a.targets[0]);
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

/** Bump damage: 1 each, +1 from a Heavy frame or Counterweight Core on the other side; Anchor takes none, Stubborn shrugs off one a round. */
function applyBumps(c: Ctx, bumps: Bump[], immune: ReadonlySet<string> = new Set()): DamageNote[] {
  const notes = new Map<string, DamageNote>();
  for (const bp of bumps)
    for (const id of bp.ids) {
      const m = c.byId.get(id)!;
      if (!m.alive) continue;
      let amount = BUMP_DAMAGE;
      for (const o of bp.ids) {
        if (o === id) continue;
        const om = c.byId.get(o)!;
        if (om.kit?.trait === "heavy") amount++;
        if (om.kit?.trait === "juggernaut") amount += 2;
        if (passive(om, "counterweight")) amount++;
      }
      if (anchored(c, m) || immune.has(id)) amount = 0;
      else if ((m.kit?.trait === "stubborn" || m.kit?.trait === "citadel") && !m.st.stubbornUsed && amount > 0) {
        m.st.stubbornUsed = true;
        amount = 0;
      } else if (m.kit?.trait === "picket" && !m.st.stubbornUsed && amount > 0) {
        m.st.stubbornUsed = true;
        amount = Math.floor(amount / 2);
      }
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
    const h = hurt(c, m, MINE_DAMAGE);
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

/** What each pilot does this slot: a charge going off, a plan card, or nothing (PASS, windup, jammed, malfunction). */
function chooseActs(c: Ctx, plans: Record<string, Plan>): Map<string, Action> {
  const acts = new Map<string, Action>();
  const notes: StatusNote[] = [];
  const { s, slot } = c;
  for (const m of s.mechs) {
    if (!m.alive || m.hp <= 0) continue;
    let a: Action | null = null;
    const ch = m.st.charge;
    if (ch) {
      if (ch.round !== s.round || ch.slot !== slot) continue; // winding up
      a = ch.action;
      m.st.charge = null;
    } else {
      const p = plans[m.id]?.[slot];
      if (!p || p.kind === "idle" || p.kind === "wind" || isInstant(p.kind)) continue;
      if (m.st.jammed && p.kind !== SELF_DESTRUCT) {
        m.st.jammed = false;
        notes.push({ id: m.id, kind: "jammed", card: p.kind });
        continue;
      }
      const cost = p.cost ?? 1;
      if (cost > 1) {
        const g = slot + cost - 1;
        m.st.charge = { action: cloneAction(p), round: g <= 1 ? s.round : s.round + 1, slot: g <= 1 ? g : g - 2 };
        notes.push({ id: m.id, kind: "charge", card: p.kind });
        face(m, p);
        continue;
      }
      a = p;
    }
    // Pinned: a move fails and its card is spent, as with a Jam
    if (pinnedIn(s, m, slot) && movesYou(m, a)) {
      notes.push({ id: m.id, kind: "pinned", card: a.kind });
      continue;
    }
    // a Damaged frame's parts can fail (basic cards come with the frame and always work)
    if (CARD_MODULE[a.kind] && rollFault(c, m)) {
      notes.push({ id: m.id, kind: "malfunction", card: a.kind });
      continue;
    }
    acts.set(m.id, a);
  }
  if (notes.length) c.events.push({ t: "status", notes });
  return acts;
}

// ================================================================================================ guard

function guardPhase(c: Ctx, acts: Map<string, Action>): void {
  const guards: Extract<GameEvent, { t: "guard" }>["guards"] = [];
  const add = (m: Mech, kind: GuardKind, card: CardId, extra: { amount?: number; dir?: number } = {}) =>
    guards.push({ id: m.id, kind, card, ...extra, hp: m.hp });
  for (const [id, a] of acts) {
    const m = c.byId.get(id)!;
    const card = playedCard(a);
    const lv = level(m, card);
    switch (card) {
      case "brace":
        c.braced.add(id);
        add(m, "brace", card);
        if (lv >= 2) {
          addPlating(m, 1, c.s.round);
          add(m, "plating", card, { amount: 1 });
        }
        break;
      case "guard":
        // Citadel: Guard also holds you in place
        if (m.kit?.trait === "citadel") c.braced.add(id);
        else c.guarded.add(id);
        add(m, "guard", card);
        break;
      case "fortify":
        addPlating(m, lv >= 2 ? 2 : 1, c.s.round);
        add(m, "plating", card, { amount: lv >= 2 ? 2 : 1 });
        break;
      case "anchor":
        m.st.anchorUntil = c.s.round;
        if (lv >= 2) m.st.anchorStrike = 1;
        add(m, "anchor", card);
        break;
      case "shieldwall":
        c.shields.set(id, { dir: a.dir ?? m.facing, level: lv });
        m.facing = a.dir ?? m.facing;
        add(m, "shield", card, { dir: a.dir });
        break;
      case "flutter":
        c.dodge.add(id);
        if (lv >= 2) c.veiled.add(id);
        add(m, "dodge", card);
        break;
      case "patch":
        add(m, "restore", card, { amount: restore(m, 1) });
        break;
      case "fieldrepair": {
        const gained = restore(m, 1);
        addPlating(m, lv >= 2 ? 2 : 1, c.s.round + 1);
        add(m, "restore", card, { amount: gained });
        add(m, "plating", card, { amount: lv >= 2 ? 2 : 1 });
        break;
      }
      case "sidestep":
        c.noShove.add(id);
        add(m, "steady", card);
        break;
      case "parry":
        c.parry.set(id, lv);
        if (lv >= 2) c.veiled.add(id);
        add(m, "parry", card);
        break;
      case "stance":
        m.st.stanceUntil = c.s.round;
        m.st.stanceBlock = true;
        if (lv >= 2) m.st.anchorStrike = Math.max(m.st.anchorStrike, 1);
        add(m, "stance", card);
        break;
    }
  }
  if (guards.length) c.events.push({ t: "guard", guards });
}

// ================================================================================================ blows

/** One strike, or one effect that touches plates, ready to land. */
interface Blow {
  src: string;
  card: CardId;
  fx: FxKind;
  dir: number;
  target: Hex;
  tiles: Area[];
  melee: boolean;
  ranged: boolean;
  /** Counts as a strike for Momentum, Redline, Furnace and Stabiliser bonuses. */
  strike: boolean;
  self?: number;
  /** The self-damage is only paid if the blow lands on a mech (All In). */
  selfOnHit?: boolean;
  /** The self-damage is only paid when nothing is hit (Furnace Shot, Scrap Burst). */
  selfOnMiss?: boolean;
  /** Echo: added to the first hit. */
  echo?: number;
  jam?: boolean;
  /** Guard, Brace, Anchor and cover don't take 1 off it. */
  pierce?: boolean;
  disrupt?: boolean;
  bite?: boolean;
  throwDir?: number;
  throwN?: number;
  /** Railshot Mk I: only the first mech in the line. */
  firstOnly?: boolean;
}

/** A strike-phase card as a blow, from where the striker stands now. */
function blowOf(c: Ctx, m: Mech, a: Action): Blow | null {
  const card = playedCard(a);
  const def = CARDS[card];
  if (!def) return null;
  const lv = level(m, card);
  const tiles = footprint(c.b, m, a, m.pos, slotMovedBefore(c, m));
  if (!tiles.length && card !== "echo") return null;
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
    strike: true,
    echo: echoBonus(m, a),
  };
  switch (card) {
    case "furnace":
      blow.self = 1;
      blow.selfOnMiss = true;
      break;
    case "scrapburst":
      blow.self = lv >= 2 ? 1 : 2;
      blow.selfOnMiss = true;
      break;
    case "allin":
      blow.self = (a.x ?? 1) - (lv >= 2 ? 1 : 0);
      blow.selfOnHit = true;
      break;
    case "bite":
      blow.bite = true;
      break;
    case "cut":
      // a clean cut bites deeper from a pilot who hasn't been touched yet
      if (untouched(c.s, m)) for (const t of blow.tiles) t.dmg += 1;
      break;
    case "issen":
      if (!untouched(c.s, m)) for (const t of blow.tiles) t.dmg = Math.max(0, t.dmg - 2);
      break;
    case "railshot":
      blow.pierce = true;
      break;
    case "jam":
      blow.jam = true;
      blow.strike = false;
      break;
    case "disrupt":
      blow.disrupt = true;
      blow.strike = false;
      break;
    case "grab":
      blow.throwDir = a.dir2 ?? 0;
      blow.throwN = throwRange(lv);
      break;
    case SELF_DESTRUCT:
      // a flat 1 all round: no strike bonuses ride on it
      blow.strike = false;
      break;
  }
  return blow;
}

function slotMovedBefore(c: Ctx, m: Mech): boolean {
  return c.slot === 0 ? m.st.lastMoved : m.st.moved[0];
}

/** The +1s a striker brings to its first hit. Returns the bonus and a function that spends it. */
function strikeBonus(c: Ctx, m: Mech, blow: Blow): { n: number; spend: () => void } {
  // Echo's bonus belongs to the card, so it counts on anything that deals damage
  let n = blow.echo ?? 0;
  if (!blow.strike) return { n, spend: () => {} };
  const spends: (() => void)[] = [];
  n += m.priv.strikeUp;
  if (m.st.anchorStrike) {
    n += m.st.anchorStrike;
    spends.push(() => (m.st.anchorStrike = 0));
  }
  if (passive(m, "momentum") && slotMovedBefore(c, m)) n++;
  if (blow.melee && m.kit?.trait === "keen" && untouched(c.s, m)) n++;
  if (m.st.calm) {
    n++;
    spends.push(() => (m.st.calm = false));
  }
  if (passive(m, "redline") && inRedline(m)) n++;
  if (m.kit?.trait === "furnace" && m.st.furnace) {
    n++;
    spends.push(() => (m.st.furnace = false));
  }
  if (blow.ranged && passive(m, "stabiliser") >= 2 && !m.st.rangedBonusUsed && !m.st.moved[0] && !m.st.moved[1]) {
    n++;
    spends.push(() => (m.st.rangedBonusUsed = true));
  }
  return { n, spend: () => spends.forEach((f) => f()) };
}

/** Does a Shield Wall on `m` face the attacker? Its front is the 120 degrees around its direction. */
function shieldBlocks(c: Ctx, m: Mech, attacker: Mech): boolean {
  const sh = c.shields.get(m.id);
  if (!sh || eq(attacker.pos, m.pos)) return false;
  const ax = 0.75 * (attacker.pos.q - m.pos.q), ay = attacker.pos.r - m.pos.r + (attacker.pos.q - m.pos.q) / 2;
  const angles = [-90, -30, 30, 90, 150, -150];
  const a = (Math.atan2(ay, ax) * 180) / Math.PI;
  let diff = Math.abs(a - angles[sh.dir]) % 360;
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
  status: { target: string; src: string; jam?: boolean; disrupt?: boolean }[];
}

const leverage = (m: Mech | undefined): number => (m?.kit?.trait === "leverage" ? 1 : 0);
/** Pulls: Leverage, or the Shrike's pull-only version. */
const pullBonus = (m: Mech | undefined): number => (m?.kit?.trait === "leverage" || m?.kit?.trait === "shrike" ? 1 : 0);

/** Does a guard turn this melee hit aside for nothing? Parry and a Hatamoto's Guard hold all slot; Iron Stance and Deflect spend themselves; Deflect only holds until the Shogun moves itself. */
function meleeBlock(c: Ctx, m: Mech): "parry" | "stance" | "deflect" | null {
  if (c.parry.has(m.id)) return "parry";
  if (m.kit?.trait === "warding" && c.guarded.has(m.id)) return "stance";
  if ((m.st.stanceUntil ?? 0) >= c.s.round && m.st.stanceBlock) {
    m.st.stanceBlock = false;
    return "stance";
  }
  if (m.kit?.trait === "deflect" && !m.st.deflectUsed && !m.st.moved[0] && !m.st.moved[1]) {
    m.st.deflectUsed = true;
    return "deflect";
  }
  return null;
}

/** Lands a set of blows at once: misses, shields, bonuses, Mark, Brace, Plating, then the side effects. */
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
  const shieldBack: { src: Mech; by: Mech }[] = [];
  /** Melee strikes turned aside: the defender may cut back. */
  const turned: { src: Mech; by: Mech; parry: number }[] = [];
  for (const blow of [...blows].sort((x, y) => (x.src < y.src ? -1 : x.src > y.src ? 1 : 0))) {
    const src = c.byId.get(blow.src)!;
    const bonus = strikeBonus(c, src, blow);
    let bonusLeft = bonus.n > 0;
    let first = true;
    for (const area of blow.tiles) {
      const t = c.b.terrain(area.at);
      if (t?.kind === "pillar" && area.dmg > 0) pillarHits.set(key(t.at), (pillarHits.get(key(t.at)) ?? 0) + area.dmg);
      const tm = c.b.mech(area.at);
      if (!tm || tm.id === blow.src) continue;
      if (blow.firstOnly && !first) continue;
      first = false;
      if (blow.melee && c.dodge.has(tm.id)) {
        hits.push({ target: tm.id, src: blow.src, move: blow.card, amount: 0, braced: true, hp: tm.hp, note: "miss" });
        turned.push({ src, by: tm, parry: 0 });
        continue;
      }
      if (shieldBlocks(c, tm, src)) {
        hits.push({ target: tm.id, src: blow.src, move: blow.card, amount: 0, braced: true, hp: tm.hp, note: "shield" });
        if ((c.shields.get(tm.id)?.level ?? 1) >= 2) shieldBack.push({ src, by: tm });
        if (blow.melee) turned.push({ src, by: tm, parry: 0 });
        continue;
      }
      const block = blow.melee && area.dmg > 0 ? meleeBlock(c, tm) : null;
      if (block) {
        hits.push({ target: tm.id, src: blow.src, move: blow.card, amount: 0, braced: true, hp: tm.hp, note: block === "parry" ? "parry" : "block" });
        turned.push({ src, by: tm, parry: block === "parry" ? (c.parry.get(tm.id) ?? 1) : 0 });
        continue;
      }
      let amount = area.dmg;
      if (amount > 0 && bonusLeft) {
        amount += bonus.n;
        bonusLeft = false;
        bonus.spend();
      }
      landed.push({ blow, target: tm, area, amount });
    }
  }
  // Mark: the next hit on a marked mech deals more (its biggest hit this phase)
  const byTarget = new Map<string, Landed[]>();
  for (const l of landed) byTarget.set(l.target.id, [...(byTarget.get(l.target.id) ?? []), l]);
  for (const [id, ls] of byTarget) {
    const m = c.byId.get(id)!;
    const dmg = ls.filter((l) => l.amount > 0);
    if (m.st.markUntil >= c.s.round && dmg.length) {
      dmg.sort((x, y) => y.amount - x.amount)[0].amount += m.st.markN;
      m.st.markUntil = 0;
      m.st.markN = 1;
    }
  }
  for (const l of landed) {
    if (l.amount > 0 || l.area.dmg > 0) hits.push(hitOf(l.target, l.blow.src, l.blow.card, hurt(c, l.target, l.amount, false, l.blow.ranged, l.blow.pierce)));
    else hits.push({ target: l.target.id, src: l.blow.src, move: l.blow.card, amount: 0, braced: false, hp: l.target.hp, note: "effect" });
  }
  // what landing does besides damage
  const restores: StatusNote[] = [];
  const fed = new Set<Blow>();
  for (const l of landed) {
    const src = c.byId.get(l.blow.src)!;
    if (l.blow.bite && !fed.has(l.blow)) {
      fed.add(l.blow);
      const g = restore(src, 1);
      if (g) restores.push({ id: src.id, kind: "restore", amount: g, hp: src.hp, card: "bite" });
    }
    if (l.blow.melee && passive(l.target, "retaliation")) {
      const n = passive(l.target, "retaliation") >= 2 ? 2 : 1;
      hits.push(hitOf(src, l.target.id, "retaliation", hurt(c, src, n), "retaliate"));
      touch(c, l.target.id, src.id);
    }
    if (l.area.shove) q.displace.push({ id: l.target.id, kind: "shove", dir: l.area.shove.dir, n: l.area.shove.n + leverage(src), src: src.id });
    if (l.blow.throwDir !== undefined) q.displace.push({ id: l.target.id, kind: "throw", dir: l.blow.throwDir, n: l.blow.throwN ?? 2, src: src.id });
    if (l.blow.jam) q.status.push({ target: l.target.id, src: src.id, jam: true });
    if (l.blow.disrupt) q.status.push({ target: l.target.id, src: src.id, disrupt: true });
  }
  // Overclock: the first strike that hits a mech this round gives 1 back (it doesn't save a wreck)
  for (const id of new Set(landed.filter((l) => l.blow.strike).map((l) => l.blow.src))) {
    const src = c.byId.get(id)!;
    if (!src.priv.siphon || src.hp <= 0) continue;
    src.priv.siphon = false;
    const g = restore(src, 1);
    if (g) restores.push({ id, kind: "restore", amount: g, hp: src.hp, card: "overclock" });
  }
  for (const { src, by } of shieldBack) {
    hits.push(hitOf(src, by.id, "shieldwall", hurt(c, src, 1), "shield"));
    touch(c, by.id, src.id);
  }
  // Parry and Riposte Servos: the blade that was turned aside cuts back
  for (const { src, by, parry } of turned) {
    if (!by.alive || by.hp <= 0 || src.id === by.id) continue;
    const servos = passive(by, "riposte");
    const n = (parry ? (parry >= 2 ? 3 : 2) : 0) + (servos ? (servos >= 2 ? 2 : 1) : 0);
    if (n <= 0) continue;
    hits.push(hitOf(src, by.id, parry ? "parry" : "riposte", hurt(c, src, n), "riposte"));
    touch(c, by.id, src.id);
    if (parry && !eq(src.pos, by.pos)) q.displace.push({ id: src.id, kind: "shove", dir: roughDir(by.pos, src.pos), n: 1, src: by.id });
  }
  for (const blow of blows) {
    if (!blow.self) continue;
    const hit = landed.some((l) => l.blow === blow);
    if ((blow.selfOnHit && !hit) || (blow.selfOnMiss && hit)) continue;
    const src = c.byId.get(blow.src)!;
    hits.push(hitOf(src, src.id, blow.card, hurt(c, src, blow.self, true), "self"));
  }
  if (hits.length) c.events.push({ t: "hits", hits });
  cheer(c, landed.map((l) => ({ src: l.blow.src, target: l.target.id, read: wentElsewhere(c, l.target) })));
  if (restores.length) c.events.push({ t: "status", notes: restores });
  for (const [k, dmg] of pillarHits) {
    const t = c.s.terrain.find((x) => key(x.at) === k);
    if (!t) continue;
    t.hp = Math.max(0, t.hp - dmg);
    const broken = t.hp <= 0;
    if (broken) c.s.terrain = c.s.terrain.filter((x) => x !== t);
    c.events.push({ t: "terrain", at: { ...t.at }, hp: t.hp, broken });
  }
}

// ================================================================================================ move

interface Walker {
  id: string;
  steps: number[];
  i: number;
  card: CardId;
  /** What Echo adds to the first hit. */
  echo: number;
  ram?: { dir: number; hit: boolean; level: number };
  dozer?: { level: number; pushed: Set<string>; hurt: Set<string> };
}

/** The Move step. `slow`: the SLOW step instead, after the Strike step, for SLOW moves (LURCH) only. */
function movePhase(c: Ctx, acts: Map<string, Action>, blows: Blow[], slow = false): string[] {
  const walkers: Walker[] = [];
  const teleports: { id: string; to: Hex; card: CardId; level: number; echo: number; from: Hex }[] = [];
  const zips: { id: string; dir: number; reached: boolean }[] = [];
  const fellAll: string[] = [];
  for (const [id, a] of acts) {
    const m = c.byId.get(id)!;
    if (!movesYou(m, a) || isSlow(a) !== slow) continue;
    const card = playedCard(a);
    const lv = level(m, card);
    face(m, a);
    if (card === "blink" || card === "leap" || card === "passcut") {
      if (a.target) teleports.push({ id, to: { ...a.target }, card, level: lv, echo: echoBonus(m, a), from: { ...m.pos } });
      continue;
    }
    let steps: number[];
    if (card === "sidestep" && lv >= 2) {
      const path = (a.target && nearPath(c.b, m.pos, a.target)) || [];
      let at = m.pos;
      steps = path.map((h) => {
        const d = [0, 1, 2, 3, 4, 5].find((x) => eq(step(at, x), h))!;
        at = h;
        return d;
      });
    } else if (card === "zipline") {
      const z = zipEnd(c.b, m.pos, a.dir ?? 0, id);
      steps = Array(z.dist).fill(a.dir ?? 0);
      if (lv >= 2) zips.push({ id, dir: a.dir ?? 0, reached: !!z.reached });
    } else if (card === "flutter") steps = [a.dir ?? 0];
    else steps = Array(Math.max(0, a.dist ?? 0)).fill(a.dir ?? 0);
    const w: Walker = { id, steps, i: 0, card, echo: echoBonus(m, a) };
    if (card === "ram") w.ram = { dir: a.dir ?? 0, hit: false, level: lv };
    if (card === "bulldoze") w.dozer = { level: lv, pushed: new Set(), hurt: new Set() };
    walkers.push(w);
  }

  // teleports land first, all at once: a plate two of them pick, or one with a mech on it, refuses them
  if (teleports.length) {
    const moves: MoveStep[] = [], blocked: Blocked[] = [];
    for (const t of teleports) {
      const m = c.byId.get(t.id)!;
      const clash = teleports.some((o) => o !== t && eq(o.to, t.to));
      if (clash || !standable(c.b, t.to) || c.b.mech(t.to)) blocked.push({ id: t.id, from: { ...m.pos }, toward: t.to });
      else moves.push({ id: t.id, from: { ...m.pos }, to: { ...t.to } });
    }
    for (const mv of moves) {
      const m = c.byId.get(mv.id)!;
      m.pos = { ...mv.to };
      m.st.moved[c.slot] = true;
    }
    c.events.push({ t: "move", tick: 0, moves, blocked, teleports: teleports.map((t) => t.id) });
    checkMines(c, moves.map((mv) => mv.id));
    for (const t of teleports)
      if (t.card === "leap" && moves.some((mv) => mv.id === t.id)) {
        const m = c.byId.get(t.id)!;
        blows.push({
          src: t.id, card: "leap", fx: "pulse", dir: m.facing, target: { ...m.pos },
          tiles: footprint(c.b, m, { kind: "leap", target: m.pos }, m.pos),
          melee: false, ranged: false, strike: false, echo: t.echo,
        });
      } else if (t.card === "passcut" && moves.some((mv) => mv.id === t.id)) {
        // the cut lands on the plate it passed through
        const m = c.byId.get(t.id)!;
        const tiles = footprint(c.b, m, { kind: "passcut", target: t.to }, t.from);
        blows.push({ src: t.id, card: "passcut", fx: "slash", dir: m.facing, target: tiles[0]?.at ?? { ...m.pos }, tiles, melee: true, ranged: false, strike: false, echo: t.echo });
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
      if (chain.some((o) => c.braced.has(o.id) || anchored(c, o))) continue; // can't push: the bulldozer is blocked
      for (const o of chain) {
        intents.push({ id: o.id, to: step(o.pos, dir), fall: true, shove: true });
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
        c.byId.get(mv.id)!.st.moved[c.slot] = true;
      }
    }
    // rams that reach a mech strike it instead of bumping
    const ramHits = new Set<string>();
    for (const bl of r.blocked) {
      const w = walkerOf.get(bl.id);
      const done = w ? w.i : 0;
      if (w && active.includes(w)) w.i = w.steps.length;
      if (w?.ram && active.includes(w) && bl.by && (bl.why === "occupied" || bl.why === "swap")) {
        const target = c.byId.get(bl.by)!;
        w.ram.hit = true;
        ramHits.add(bl.id);
        const moved = Math.max(RAM_MIN, done);
        blows.push({
          src: w.id, card: "ram", fx: "ram", dir: w.ram.dir, target: { ...target.pos },
          tiles: [{ at: { ...target.pos }, dmg: moved, shove: { dir: w.ram.dir, n: 1 } }],
          melee: true, ranged: false, strike: true, echo: w.echo,
        });
      }
    }
    const immune = new Set(walkers.filter((w) => w.dozer).map((w) => w.id));
    const bumps = bumpsOf(r, intents, (bl) => ramHits.has(bl.id) || (!!bl.by && ramHits.has(bl.by) && walkerOf.get(bl.by)?.ram?.hit === true && r.blocked.some((x) => x.id === bl.by && x.by === bl.id)));
    c.events.push({ t: "move", tick, moves: r.moved, blocked: r.blocked.map(({ id, from, toward }) => ({ id, from, toward })) });
    if (r.fell.length) {
      c.events.push({ t: "push", moves: [], fell: r.fell, blocked: [], pinned: [] });
      fellAll.push(...r.fell.map((f) => f.id));
    }
    if (bumps.length) {
      c.events.push({ t: "bump", bumps, damage: applyBumps(c, bumps, immune) });
      const walking = new Set(active.map((w) => w.id));
      blameBumps(c, bumps, (id) => dozedBy.get(id) ?? (walking.has(id) ? id : undefined));
    }
    // Bulldoze hurts everything it pushes, once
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
          dozed.push(hitOf(o, w.id, "bulldoze", hurt(c, o, bulldozeDamage(w.dozer.level) + w.echo)));
          w.echo = 0;
        }
    if (dozed.length) c.events.push({ t: "hits", hits: dozed });
    cheer(c, shunted);
    checkMines(c, r.moved.map((mv) => mv.id));
  }

  // Reckless Ram costs 1 (Mk II: only on a miss)
  for (const w of walkers)
    if (w.ram && (w.ram.level < 2 || !w.ram.hit)) {
      const m = c.byId.get(w.id)!;
      if (m.alive) selfHits.push(hitOf(m, m.id, "ram", hurt(c, m, 1, true), "self"));
    }
  if (selfHits.length) c.events.push({ t: "hits", hits: selfHits });
  // Zipline Mk II shoves the mech it reached
  for (const z of zips) {
    if (!z.reached) continue;
    const m = c.byId.get(z.id)!;
    const at = step(m.pos, z.dir);
    if (!c.b.mech(at)) continue;
    blows.push({ src: z.id, card: "zipline", fx: "pulse", dir: z.dir, target: at, tiles: [{ at, dmg: 0, shove: { dir: z.dir, n: 1 } }], melee: false, ranged: false, strike: false });
  }
  return fellAll;
}

// ================================================================================================ effects

function effectsPhase(c: Ctx, acts: Map<string, Action>, q: Queued): string[] {
  const visuals: Strike[] = [];
  const afterHits: { m: Mech; src: string; card: CardId; n: number }[] = [];
  const singularities: { src: string; at: Hex; dmg: number; echo: number }[] = [];
  // for hype: who each card reached, and whether they had moved there themselves (read before anything shifts them)
  const reads = new Set(c.s.mechs.filter((m) => wentElsewhere(c, m)).map((m) => m.id));
  const reached: { src: string; target: string; read: boolean }[] = [];
  const reach = (src: string, target: string) => reached.push({ src, target, read: reads.has(target) });
  const places: { kind: "mine" | "barrier"; at: Hex; owner: string; until: number }[] = [];
  const spots: { tiles: Area[]; src: string; echo: number; mark: number }[] = [];
  for (const [id, a] of acts) {
    const m = c.byId.get(id)!;
    const card = playedCard(a);
    if (CARDS[card]?.phase !== "effects" || !m.alive || m.hp <= 0) continue;
    const lv = level(m, card);
    face(m, a);
    const tiles = footprint(c.b, m, a, m.pos);
    visuals.push({ id, move: card, fx: CARDS[card].fx, dir: m.facing, target: a.target ? { ...a.target } : tiles[0]?.at ?? { ...m.pos }, tiles: tiles.map((t) => ({ ...t.at })) });
    switch (card) {
      case "spot":
        spots.push({ tiles, src: id, echo: echoBonus(m, a), mark: lv >= 2 ? 2 : 1 });
        break;
      case "mine":
      case "barrier":
        for (const t of a.targets ?? (a.target ? [a.target] : [])) places.push({ kind: card, at: { ...t }, owner: id, until: card === "barrier" ? c.s.round + 1 : 0 });
        break;
      case "harpoon": {
        const line = lineTiles(c.b, m.pos, a.dir ?? 0, HARPOON_RANGE);
        const hitM = line.map((h) => c.b.mech(h)).find((x) => x && x.id !== id);
        if (hitM) {
          q.displace.push({ id: hitM.id, kind: "pull", dir: opposite(a.dir ?? 0), n: 2 + pullBonus(m), src: id });
          afterHits.push({ m: hitM, src: id, card, n: tiles[0].dmg + echoBonus(m, a) });
          reach(id, hitM.id);
        }
        break;
      }
      case "repulse": {
        let echo = echoBonus(m, a);
        for (const t of tiles) {
          const o = c.b.mech(t.at);
          if (!o) continue;
          q.displace.push({ id: o.id, kind: "shove", dir: t.shove!.dir, n: t.shove!.n + leverage(m), src: id });
          if (t.dmg + echo > 0) afterHits.push({ m: o, src: id, card, n: t.dmg + echo });
          echo = 0;
          reach(id, o.id);
        }
        break;
      }
      case "singularity": {
        if (!a.target) break;
        const at = a.target;
        for (const o of c.s.mechs) {
          if (!o.alive || o.id === id || o.hp <= 0) continue;
          const d = distance(o.pos, at);
          if (d >= 1 && d <= 2) q.displace.push({ id: o.id, kind: "pull", dir: roughDir(o.pos, at), n: (lv >= 2 ? 2 : 1) + pullBonus(m), toward: { ...at }, src: id });
          if (d <= 2) reach(id, o.id);
        }
        singularities.push({ src: id, at: { ...at }, dmg: Math.max(...tiles.map((t) => t.dmg)), echo: echoBonus(m, a) });
        break;
      }
    }
  }
  if (visuals.length) c.events.push({ t: "strikes", strikes: visuals });

  const fell = displace(c, q.displace);

  // damage that follows the pulls
  const hits: Hit[] = [];
  for (const sg of singularities)
    for (const h of hexesWithin(1)) {
      const o = c.b.mech(add(sg.at, h));
      if (!o || o.id === sg.src || fell.includes(o.id)) continue;
      hits.push(hitOf(o, sg.src, "singularity", hurt(c, o, sg.dmg + sg.echo)));
      sg.echo = 0;
      reach(sg.src, o.id);
    }
  for (const h of afterHits) if (h.m.alive && !fell.includes(h.m.id)) hits.push(hitOf(h.m, h.src, h.card, hurt(c, h.m, h.n)));
  if (hits.length) c.events.push({ t: "hits", hits });
  cheer(c, reached);

  // Jams and Pins from this slot's strikes
  const notes: StatusNote[] = [];
  for (const st of q.status) {
    const m = c.byId.get(st.target)!;
    if (!m.alive) continue;
    if (st.disrupt) {
      if (m.st.charge) cancelCharge(m, notes);
      if (wardOff(m)) notes.push({ id: m.id, kind: "ward" });
      else {
        m.st.pinAt = slotNo(c.s.round, c.slot) + 1;
        notes.push({ id: m.id, kind: "pin" });
      }
    }
    if (st.jam) {
      if (m.st.jamSafe >= c.s.round || wardOff(m)) {
        notes.push({ id: m.id, kind: "ward" });
        continue;
      }
      m.st.jamSafe = c.s.round + 1;
      if (m.st.charge) cancelCharge(m, notes);
      else {
        m.st.jammed = true;
        notes.push({ id: m.id, kind: "jam", amount: 1 });
      }
    }
  }

  // placements: barriers and mines on plates that are still empty. A plate two pilots pick at once refuses both, as it
  // does for teleports.
  const placed: ArenaObject[] = [];
  const picks = places.map((p) => key(p.at));
  const clashes = new Set(picks.filter((k, i) => picks.indexOf(k) !== i));
  const free = places.filter((p) => !clashes.has(key(p.at)) && c.b.exists(p.at) && !c.b.terrain(p.at) && !c.b.object(p.at) && !c.b.mech(p.at));
  for (const p of free) {
    const o: ArenaObject = { kind: p.kind, at: p.at, owner: p.owner, until: p.until, n: ++c.s.objectSeq };
    c.s.objects.push(o);
    placed.push({ ...o });
    if (p.kind === "mine") {
      const mine = c.s.objects.filter((x) => x.kind === "mine" && x.owner === p.owner).sort((x, y) => x.n - y.n);
      if (mine.length > MAX_MINES) c.s.objects = c.s.objects.filter((x) => x !== mine[0]);
    }
  }
  if (placed.length) c.events.push({ t: "place", objects: placed });

  // Spot: whoever stands on the plate at the end of the slot is hit, then Marked until the end of next round
  const spotted: Hit[] = [];
  const seen: { src: string; target: string; read: boolean }[] = [];
  // strongest Mark first, so Fault Tolerance ignores that one, whoever is listed first
  spots.sort((x, y) => y.mark - x.mark || (x.src < y.src ? -1 : 1));
  for (const sp of spots)
    for (const t of sp.tiles) {
      const m = c.b.mech(t.at);
      if (!m || m.id === sp.src) continue;
      spotted.push(hitOf(m, sp.src, "spot", hurt(c, m, t.dmg + sp.echo)));
      sp.echo = 0;
      seen.push({ src: sp.src, target: m.id, read: reads.has(m.id) });
      if (wardOff(m)) {
        notes.push({ id: m.id, kind: "ward" });
        continue;
      }
      m.st.markN = Math.max(m.st.markUntil >= c.s.round ? m.st.markN : 1, sp.mark);
      m.st.markUntil = c.s.round + 1;
      notes.push({ id: m.id, kind: "mark" });
    }
  if (spotted.length) c.events.push({ t: "hits", hits: spotted });
  cheer(c, seen);
  if (notes.length) c.events.push({ t: "status", notes });
  return fell;
}

function cancelCharge(m: Mech, notes: StatusNote[]): void {
  const card = m.st.charge ? playedCard(m.st.charge.action) : undefined;
  if (card === SELF_DESTRUCT) return; // nothing stops it once it's counting down
  m.st.charge = null;
  notes.push({ id: m.id, kind: "cancel", card });
}

/**
 * Shoves, pulls and throws, all at once. Brace and Anchor hold you still, Sidestep shrugs off shoves, Fault Tolerance
 * the strongest of them once a round, and being pushed two different ways pins you for a bump. Returns the mechs that
 * went over the edge.
 */
function displace(c: Ctx, reqs: Displace[]): string[] {
  if (!reqs.length) return [];
  const pinned: string[] = [];
  const byMech = new Map<string, Displace[]>();
  for (const r of reqs) {
    const m = c.byId.get(r.id)!;
    if (!m.alive || m.hp <= 0) continue; // wrecks stay where they fell
    if (c.braced.has(m.id) || anchored(c, m)) continue;
    if (r.kind === "shove" && (c.noShove.has(m.id) || (m.st.stanceUntil ?? 0) >= c.s.round)) continue;
    byMech.set(m.id, [...(byMech.get(m.id) ?? []), r]);
  }
  const wards: StatusNote[] = [];
  for (const [id, rs] of [...byMech]) {
    if (!wardOff(c.byId.get(id)!)) continue;
    wards.push({ id, kind: "ward" });
    const rest = [...rs].sort((x, y) => y.n - x.n || x.dir - y.dir || (x.kind < y.kind ? -1 : 1)).slice(1);
    if (rest.length) byMech.set(id, rest);
    else byMech.delete(id);
  }
  if (wards.length) c.events.push({ t: "status", notes: wards });
  const plan: Displace[] = [];
  for (const [id, rs] of byMech) {
    const m = c.byId.get(id)!;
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
  const moves: MoveStep[] = [], fellSteps: MoveStep[] = [], blocked: Blocked[] = [];
  const bumps: Bump[] = [];
  const throws: string[] = [], pulls: string[] = [];

  // throws fly over everything and land all at once
  for (const t of plan.filter((p) => p.kind === "throw")) {
    const m = c.byId.get(t.id)!;
    const from = { ...m.pos };
    const landing = step(from, t.dir, t.n);
    throws.push(m.id);
    if (!c.b.exists(landing)) {
      m.pos = landing;
      fellSteps.push({ id: m.id, from, to: landing });
      fell.push(m.id);
      continue;
    }
    if (standable(c.b, landing) && !c.b.mech(landing)) {
      m.pos = landing;
      moves.push({ id: m.id, from, to: landing });
      continue;
    }
    const other = c.b.mech(landing);
    bumps.push({ ids: other ? [m.id, other.id].sort() : [m.id], at: landing });
    for (let i = t.n - 1; i >= 0; i--) {
      const h = step(from, t.dir, i);
      if (i === 0 || (standable(c.b, h) && !c.b.mech(h))) {
        m.pos = h;
        if (i > 0) moves.push({ id: m.id, from, to: h });
        else blocked.push({ id: m.id, from, toward: landing });
        break;
      }
    }
  }
  if (throws.length) {
    c.events.push({ t: "push", moves: [...moves], fell: [...fellSteps], blocked: [...blocked], pinned: [], throws });
    if (bumps.length) {
      c.events.push({ t: "bump", bumps: [...bumps], damage: applyBumps(c, bumps) });
      blameBumps(c, bumps, pushedBy);
    }
    checkMines(c, moves.map((m) => m.id));
    moves.length = 0;
    fellSteps.length = 0;
    blocked.length = 0;
    bumps.length = 0;
  }

  if (pinned.length) {
    c.events.push({ t: "push", moves: [], fell: [], blocked: [], pinned: [...pinned].sort() });
    const pb = pinned.map((id) => ({ ids: [id], at: { ...c.byId.get(id)!.pos } }));
    c.events.push({ t: "bump", bumps: pb, damage: applyBumps(c, pb) });
  }

  // shoves and pulls go a plate at a time, together
  const left = new Map(plan.filter((p) => p.kind !== "throw").map((p) => [p.id, p]));
  const remaining = new Map([...left].map(([id, p]) => [id, p.n]));
  for (let tick = 0; tick < 6 && [...remaining.values()].some((n) => n > 0); tick++) {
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
      intents.push({ id, to, fall: p.kind === "shove", shove: p.kind === "shove", soft: p.kind === "pull" });
      if (p.kind === "pull") pulls.push(id);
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
      c.events.push({ t: "bump", bumps: tickBumps, damage: applyBumps(c, tickBumps) });
      blameBumps(c, tickBumps, pushedBy);
    }
    checkMines(c, r.moved.map((mv) => mv.id));
  }
  return fell;
}

// ================================================================================================ the round

export function resolveRound(state: MatchState, plans: Record<string, Plan | undefined>): Resolution {
  const before = cloneState(state);
  const s = cloneState(state);
  const events: GameEvent[] = [];
  const sane: Record<string, Plan> = {};
  for (const m of s.mechs) if (m.alive) sane[m.id] = sanitizePlan(s, m, plans[m.id]);
  const c: Ctx = {
    s,
    b: boardOf(s),
    events,
    byId: new Map(s.mechs.map((m) => [m.id, m])),
    slot: 0,
    braced: new Set(),
    guarded: new Set(),
    noShove: new Set(),
    dodge: new Set(),
    veiled: new Set(),
    shields: new Map(),
    parry: new Map(),
    start: new Map(s.mechs.map((m) => [m.id, { ...m.pos }])),
    beat: 0,
    touched: new Map(),
    scuttled: new Set(),
  };

  // ---- Overclock's cost comes due as the round starts
  const costs: Hit[] = [];
  for (const m of s.mechs)
    if (m.alive && m.priv.selfDamage > 0) costs.push(hitOf(m, m.id, "overclock", hurt(c, m, m.priv.selfDamage, true), "self"));
  if (costs.length) {
    const hp0 = hpMap(s);
    events.push({ t: "hits", hits: costs });
    eliminate(c, hp0);
  }

  for (let slot = 0; slot < 2 && !s.over; slot++) {
    c.slot = slot;
    c.braced = new Set();
    c.guarded = new Set();
    c.noShove = new Set();
    c.dodge = new Set();
    c.veiled = new Set();
    c.shields = new Map();
    c.parry = new Map();
    events.push({ t: "slot", slot });
    const acts = chooseActs(c, sane);

    guardPhase(c, acts);

    let hpBefore = hpMap(s);
    c.beat++;
    const blows: Blow[] = [];
    const fellMove = movePhase(c, acts, blows);
    eliminate(c, hpBefore, fellMove);
    if (s.over) break;

    hpBefore = hpMap(s);
    c.beat++;
    for (const [id, a] of acts) {
      const m = c.byId.get(id)!;
      if (!m.alive || m.hp <= 0 || CARDS[playedCard(a)]?.phase !== "strike") continue;
      face(m, a);
      const bw = blowOf(c, m, a);
      if (bw) blows.push(bw);
    }
    const q: Queued = { displace: [], status: [] };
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
        m.st.plating = [];
        hits.push({ target: m.id, src: m.id, move: SELF_DESTRUCT, amount: n, braced: false, hp: 0, note: "self" });
      }
      c.events.push({ t: "hits", hits });
    }
    // the SLOW step: LURCH and its kind move now, after the blows have landed
    if (!s.over && [...acts].some(([id, a]) => isSlow(a) && c.byId.get(id)!.alive)) {
      const hpSlow = hpMap(s);
      c.beat++;
      eliminate(c, hpSlow, movePhase(c, acts, [], true));
      if (s.over) break;
    }
    const fellFx = effectsPhase(c, acts, q);
    eliminate(c, hpBefore, fellFx);

    for (const m of s.mechs) if (m.alive) m.st.last = acts.has(m.id) ? playedCard(acts.get(m.id)!) : null;
  }

  // ---- end of round: what wears off
  for (const m of s.mechs) {
    m.st.plating = m.st.plating.filter((p) => p.until > s.round);
    if (m.st.markUntil <= s.round) {
      m.st.markUntil = 0;
      m.st.markN = 1;
    }
    if (m.st.anchorUntil <= s.round) m.st.anchorUntil = 0;
    m.st.anchorStrike = 0;
  }
  s.objects = s.objects.filter((o) => o.kind !== "barrier" || o.until > s.round);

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
  if (!s.over && s.round >= MAX_ROUNDS) {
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
  // hand carries over. Then everyone draws 1, up to their hand limit. A RECALIBRATE instead repairs 1, discards what
  // it marked and draws back up to the limit; so does a hand played out to nothing (the auto-refill, unless the
  // match turned it off).
  const draws: DrawEntry[] = [];
  for (const m of s.mechs) {
    const momentum = passive(m, "momentum") >= 2 && m.st.moved[0] && m.st.moved[1] ? 1 : 0;
    m.st.lastMoved = m.st.moved[1];
    m.st.moved = [false, false];
    m.st.furnace = false;
    m.st.rangedBonusUsed = false;
    m.st.stubbornUsed = false;
    m.st.warded = false;
    m.st.deflectUsed = false;
    m.st.stanceBlock = false;
    // Mempo Faceplate: a round without a scratch
    const calm = passive(m, "zanshin") && untouched(s, m) && m.alive ? 1 : 0;
    m.st.calm = calm > 0 && passive(m, "zanshin") >= 2;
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
      if (recalRule(s) === "both") m.hp = Math.min(m.maxHp, m.hp + RECAL_REPAIR);
      const had = d.hand.length;
      s.rng = drawCards(d, Math.max(0, limit - had), s.rng);
      draws.push({ id: m.id, kind: "pass", n: d.hand.length - had, hand: d.hand.length, tossed, repaired: m.hp - hp0, hp: m.hp });
      continue;
    }
    // Abacus's Warm-up: 2 instead of 1 at the end of rounds 1 and 2
    const warm = m.kit?.trait === "warmup" && s.round <= 2 ? 1 : 0;
    const spare = passive(m, "faulttol") >= 2 ? 1 : 0;
    const want = Math.min(roundDraw(s) + momentum + warm + spare + calm, Math.max(0, limit - d.hand.length));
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

/** The most cards a pilot draws up to: the frame's hand, less one for each faulty part that adds to it while it is off. */
export function handLimit(m: Mech): number {
  return (m.kit?.hand ?? 4) - (m.kit ? ["epu", "faulttol"].filter((id) => m.st.off.includes(id)).length : 0);
}

/** The opening hand: every pilot draws up to their hand limit. */
export function dealOpening(s: MatchState): void {
  for (const m of s.mechs) if (m.alive && m.cards) s.rng = drawCards(m.cards, handLimit(m), s.rng);
}

/**
 * The start of a round for every pilot still fighting: faulty passives roll and Predictive Suites take their peek.
 * Cards are drawn at the end of the round before (and at the start of the match), not here.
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
    if (!m.alive || !passive(m, "predictive")) continue;
    const per = passive(m, "predictive") >= 2 ? 2 : 1;
    for (const o of s.mechs) {
      if (o === m || !o.alive || !o.cards) continue;
      const pool = o.cards.hand.filter((x): x is CardId => x !== HIDDEN);
      const seen: CardId[] = [];
      for (let i = 0; i < per && pool.length; i++) {
        const [v, next] = rngNext(s.rng);
        s.rng = next;
        seen.push(pool.splice(Math.floor(v * pool.length), 1)[0]);
      }
      m.priv.peek[o.id] = seen;
    }
  }
}

/** For tests and tools: every plate within the arena's starting radius. */
export const arenaPlates = (s: MatchState): Hex[] => hexesWithin(s.radius).filter(existsIn(s));
export { dirIndex, add };
