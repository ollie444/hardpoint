// AI pilots. Moves are simultaneous, so there is no single right answer: the AI plays each of its plans against
// sampled guesses of what its rivals will do, using the real resolver, and keeps the plans that do well on average.
// Higher difficulties sample more, and smarter, rival plans.

import {
  type Action,
  type CardId,
  type Hex,
  type MatchState,
  type Mech,
  type Plan,
  type PlanningMove,
  aimActions,
  boardOf,
  plannedEnd,
  existsIn,
  resolveRound,
  ringOf,
  distance,
  mulberry32,
  step,
  key,
  handCounts,
  lockedSlots,
  costOf,
  echoable,
  movesYou,
  playedCard,
  cardLevel,
  CARDS,
  BASIC_CARDS,
  CLASSIC_CARDS,
  IDLE,
  WIND,
  CLASSIC_MISSILES,
  freshPrivate,
  instantProblem,
  canRecal,
  recalPlan,
  recalRule,
  emptyRule,
  commitSlots,
  LURCH,
  heldActions,
  handLimit,
  HIDDEN,
  aimOf,
  roughDir,
  pinnedIn,
  inCover,
  extraKind,
  extraAllows,
  aimAfter,
  LINE_REACH,
  lineReach,
  footprint,
  isSlow,
  type AimCtx,
} from "../engine";

export type Difficulty = "rookie" | "veteran" | "ace";
export type Personality = "brawler" | "sniper" | "cautious" | "edgehunter";

export const DIFFICULTIES: Difficulty[] = ["rookie", "veteran", "ace"];
export const PERSONALITIES: Personality[] = ["brawler", "sniper", "cautious", "edgehunter"];

export interface Weights {
  myHp: number;
  theirHp: number;
  kill: number;
  center: number;
  danger: number;
  proximity: number;
  /** Rivals standing on the rim. */
  edge: number;
  /** Each of the first 2 cards in hand after the round: what next round can play without passing. */
  hand: number;
  /** Each card in hand beyond 2. */
  handExtra: number;
  /** Standing on a plate that drops at the end of next round with no move card in hand to step off it. */
  doom: number;
  /** Each plate inward still needed to clear the next ring to drop. */
  escape: number;
  /** Each of those plates beyond the move cards in hand: how stranded the pilot is. */
  strand: number;
  /** A move card kept in hand while the cull is on: next round can still get away. */
  keepMove: number;
  /** A strike card kept in hand: next round can still hit something. */
  keepStrike: number;
  /** A charge already winding whose landing plate is on or next to a rival. */
  chargeAim: number;
  /** Stranded (the cull is coming and no move card in hand): each card in the discard pile, so playing cards to
   *  dig for a move card beats sitting on a full hand. */
  cycle: number;
  /** Each rival a strike card in hand can reach from where the pilot stands: set up next round's hit. */
  reach: number;
  /** Per card short of three at the end of the round, when an empty hand doesn't refill (the rule rooms play by): the
   *  round after next has nothing in it unless the pilot recalibrates. */
  short: number;
  /** A rival within 2 could shove the pilot, straight away from it, onto a plate about to drop or off the arena. */
  brink: number;
}

// Tuned in the AI lab (docs/ai-lab/REVIEW.md): rival damage 26 (was 16), kill 130 (90) and proximity 6 (2) beat
// the old weights about 54-46 over 786 mirror duels, and personalities that kept their distance backed onto the
// rim of the smaller arenas, so every personality now closes in.
export const BASE: Weights = {
  myHp: 40, theirHp: 26, kill: 130, center: 3, danger: 70, proximity: 6, edge: 4, hand: 12, handExtra: 10,
  doom: 160, escape: 10, strand: 20, keepMove: 0, keepStrike: 0, chargeAim: 14, cycle: 6, reach: 0, brink: 0, short: 20,
};
export const PERSONA: Record<Personality, Partial<Weights>> = {
  brawler: { theirHp: 28, proximity: 7 },
  sniper: { proximity: 5 },
  cautious: { myHp: 55, center: 5 },
  edgehunter: { edge: 10 },
};

/** What a level weighs differently. The rookie spends its hand and only then thinks about the next round, as new
 *  pilots do: catch it with one card left. */
export const LEVEL: Partial<Record<Difficulty, Partial<Weights>>> = {
  rookie: { handExtra: 4, short: 0 },
};

/** How hard the AI looks: rival samples, how many of them are greedy guesses, the shortlist scored against every
 *  sample, and how loosely it picks among its best plans. */
export interface Profile {
  samples: number;
  greedyShare: number;
  greedyTop: number;
  pickTop: number;
  temp: number;
  shortlist: number;
  /** Share of samples where a rival just braces. */
  stillShare: number;
  /** 0 scores a plan by its average over the samples; 1 by its worst sample (plays safe). */
  risk: number;
  /** Share of samples where a rival plays its best answer to what this AI would greedily do (thinking one level
   *  deeper than "what would they do if I stood still"). */
  level2: number;
  /** 1: each rival sample also guesses a different order for the pilot's own draw pile, so a plan is scored over
   *  many possible draws instead of one (0: one guessed order for every sample). */
  mixDraws: number;
  /** 1: rule out cards a rival has in its discard pile (public) when guessing its plans. */
  countCards: number;
  /** Lab only, never in the game: see rivals' hands, to measure what better guessing could be worth. */
  cheat?: number;
  /** Deal each rival this many plausible hands (from the cards not in its discard pile) and guess its plans from
   *  each, instead of letting it play anything in its deck. 0: the old way. */
  deals?: number;
  /** With 3 or more rivals: rival samples and dealt hands to use instead (brawls cost far more a turn, and the
   *  lab found them insensitive to both). Unset: the same as duels. */
  brawlSamples?: number;
  brawlDeals?: number;
  /** Lab: with `AiOptions.prev`, deal this many candidate hands per rival and keep `deals` of them, weighted by how
   *  well each explains what the rival played last round. */
  infer?: number;
  /** How sharply `infer` weighs a hand by the score its best plan beat the played one by (default 30). */
  inferT?: number;
  /** Lab: in duels, settle the round as a game of secret simultaneous orders: this many of the pilot's best plans
   *  against the rival's likely answers in each dealt world, mixed by regret matching, instead of the best reply
   *  to the rival model. */
  nash?: number;
  /** Rival answers kept per world for `nash`: its best replies to each of the pilot's top `nashReply` plans. */
  nashReply?: number;
  /** Regret-matching iterations for `nash` (default 300). */
  nashIters?: number;
  /** Lab: re-score this many of the best plans two rounds deep: after each sampled round, every pilot plays its
   *  greedy plan for the next one, and the score blends both rounds (`rolloutWeight` on the second, default 0.5). */
  rollout?: number;
  /** Samples per plan for `rollout` (default 6). */
  rolloutSamples?: number;
  rolloutWeight?: number;
  /** Which plates the AI aims plate-picking attacks at. "reach" (shipped): only plates a rival could actually be on
   *  when the attack lands, from the move cards it may hold and how many actions it has had by then. "wide": the old
   *  way, any plate a step or two from where a rival stands, in any slot (it aimed at plates nobody could reach). */
  aim?: "reach" | "wide";
  /** Share of turns where the AI doesn't try to read the rival's move: it aims at the plate each rival stands on now
   *  and expects the rival to fight from there. The rival can then dodge by moving: the rookie's counterplay. */
  hold?: number;
  /** Lab: share of rival samples where the rival plays what the shipped ace would pick in that dealt world (seeing
   *  only what it could see): an opponent that knows how the ace thinks, to measure how readable the ace is. */
  modelAce?: number;
}

export const PROFILE: Record<Difficulty, Profile> = {
  // the rookie mostly swings at where you stand now (hold), so stepping away is how you beat it; on the other turns
  // it guesses from a random plan, as before
  rookie: { samples: 2, greedyShare: 0, greedyTop: 1, pickTop: 8, temp: 1.0, shortlist: 40, stillShare: 0.1, risk: 0, level2: 0, mixDraws: 0, countCards: 0, deals: 0, hold: 0.8 },
  // the lab's weights went to every difficulty and left the veteran level with the ace; a thinner rival model (6
  // samples) and a freer pick among its top 6 put it back at about 40% against the ace and 60% against the rookie.
  // Since round 44 (10 samples, top 4): 41% and 63%, under the rules rooms play by
  veteran: { samples: 10, greedyShare: 0.6, greedyTop: 8, pickTop: 4, temp: 0.6, shortlist: 120, stillShare: 0.1, risk: 0, level2: 0, mixDraws: 0, countCards: 0, deals: 0 },
  // the lab found a near-greedy pick (top 2, low temperature) plays as well as always taking the best plan while
  // staying a little harder to read; halving the samples looked free in three tests but cost about 4 points in a
  // fourth, so the ace keeps 22
  // and it guesses rival plans from 4 hands dealt from what the table can see (each rival's deck less its discard
  // pile), not from a rival that may play any card left in its deck: 56-61% against the ace without it
  // against 3+ rivals a turn costs 4-5 times a duel's: 16 samples and 2 dealt hands there halve it (worst turn in a
  // 6-pilot match 1.2 s -> 0.5 s on the lab machine) at no measurable cost in brawls
  ace: {
    samples: 22, greedyShare: 0.75, greedyTop: 5, pickTop: 2, temp: 0.15, shortlist: 120, stillShare: 0.1, risk: 0, level2: 0, mixDraws: 0, countCards: 0, deals: 4,
    brawlSamples: 16, brawlDeals: 2,
  },
};

/** Most plans scored in the cheap first pass. Bigger hands are sampled down to this. */
const MAX_PLANS = 1400;

/** Plates worth aiming at: where each rival stands, could step to, or dash to. */
function focusFor(s: MatchState, me: Mech): Hex[] {
  const ex = existsIn(s);
  const out = new Map<string, Hex>();
  for (const r of s.mechs) {
    if (!r.alive || r.id === me.id) continue;
    const add = (h: Hex) => ex(h) && out.set(key(h), h);
    add(r.pos);
    for (let d = 0; d < 6; d++) {
      add(step(r.pos, d));
      add(step(r.pos, d, 2));
    }
    // a charge going off lands where it was locked
    if (r.st.charge?.action.target) add(r.st.charge.action.target);
  }
  return [...out.values()];
}

/**
 * Where the AI may aim, per moment of the round. A round's actions happen in order: a frame's extra action before
 * the first (time 0), the two actions (1 and 2), and an extra action after them (3). In each action normal moves
 * happen before most attacks and SLOW moves after them, so `mid[t]` is where rivals can be when an action's normal
 * attacks land and `end[t]` where they can be once it's over (and when its SLOW attacks land).
 */
interface Aims {
  mid: Hex[][];
  end: Hex[][];
  /** The old focus: a step or two from each rival. For attacks that land in a later round (charges) and mines. */
  wide: Hex[];
}

/** Which of a rival's slots happens at time `t`, or null when it has no action then. */
function slotAt(s: MatchState, r: Mech, t: number): number | null {
  if (t === 1) return 0;
  if (t === 2) return 1;
  const extra = extraKind(s, r);
  return (t === 0 && extra === "pre") || (t === 3 && extra === "post") ? 2 : null;
}

/** The time of a plan slot for its owner: slot 2 is the extra action, before or after the other two. */
function timeOf(s: MatchState, m: Mech, slot: number): number {
  return slot === 0 ? 1 : slot === 1 ? 2 : extraKind(s, m) === "pre" ? 0 : 3;
}

/**
 * The plates a rival can be on at each moment of the round, from what the table can see: the move cards it may hold
 * (its hand if known, else its deck list), how many cards it holds, LURCH when the match allows it, a charge that
 * holds its slots, and a frame's extra action. Pushes from other pilots aren't counted (the AI adds its own).
 */
export function rivalReach(s: MatchState, r: Mech): { mid: Map<string, Hex>[]; end: Map<string, Hex>[] } {
  const b = boardOf(s);
  const counts = movable(s, r);
  const moves = [...counts].filter(([c, n]) => n > 0 && CARDS[c] && CARDS[c].phase !== "instant" && movesYou(r, { kind: c }));
  const cards = s.mode === "classic" ? Infinity : r.cards ? r.cards.hand.length : r.handSize ?? Infinity;
  const lurch = s.mode === "cards" && !!s.lurch;
  const locked = lockedSlots(s, r);
  type St = { at: Hex; used: string[]; ctx: AimCtx };
  const id = (x: St) => `${key(x.at)}|${[...x.used].sort().join()}|${x.ctx.moved ? 1 : 0}`;
  let cur: St[] = [{ at: r.pos, used: [], ctx: {} }];
  const mid: Map<string, Hex>[] = [], end: Map<string, Hex>[] = [];
  for (let t = 0; t < 4; t++) {
    const slot = slotAt(s, r, t);
    const normal = new Map<string, St>(), slow = new Map<string, St>();
    const put = (into: Map<string, St>, x: St) => into.set(id(x), x);
    if (slot !== null && slot < 2 && slot < locked) {
      // a charge holds this slot: it goes off where it was locked, or the slot is spent winding it
      const ch = r.st.charge?.action;
      const fires = r.st.charge?.slot === slot && ch && movesYou(r, ch);
      for (const x of cur) put(fires && isSlow(ch) ? slow : normal, fires ? { ...x, at: plannedEnd(b, r, ch, x.at) } : x);
      if (fires && isSlow(ch)) for (const x of cur) put(normal, x);
    } else {
      for (const x of cur) put(normal, x);
      if (slot !== null)
        for (const x of cur) {
          if (x.used.length >= cards) continue;
          for (const [card, n] of moves) {
            if (x.used.filter((c) => c === card).length >= n) continue;
            if (slot === 2 && !extraAllows(r, card)) continue;
            if (slot === 1 && s.mode !== "classic" && costOf(r, card) > 1) continue;
            for (const a of aimActions(b, r, card, x.at, x.ctx)) put(isSlow(a) ? slow : normal, { at: plannedEnd(b, r, a, x.at), used: [...x.used, card], ctx: aimAfter(r, x.ctx, a) });
          }
          // LURCH turns any card into a slow step
          if (lurch && slot !== 2)
            for (const a of aimActions(b, r, LURCH, x.at, x.ctx)) put(slow, { at: plannedEnd(b, r, { ...a, kind: LURCH }, x.at), used: [...x.used, "*"], ctx: x.ctx });
        }
    }
    const m = new Map<string, Hex>();
    for (const x of normal.values()) m.set(key(x.at), x.at);
    const e = new Map(m);
    for (const x of slow.values()) e.set(key(x.at), x.at);
    mid.push(m);
    end.push(e);
    cur = [...normal.values(), ...slow.values()];
    // keep the walk small: one state per plate and cards used
    const seen = new Set<string>();
    cur = cur.filter((x) => (seen.has(id(x)) ? false : (seen.add(id(x)), true)));
  }
  return { mid, end };
}

/** Plates worth aiming at for `me`, per moment of the round. "now": where each rival stands (and where a charge it
 *  locked will carry it), whenever the attack lands. */
function aimsFor(s: MatchState, me: Mech, mode: "reach" | "wide" | "now"): Aims {
  const wide = focusFor(s, me);
  if (mode === "wide") return { mid: [wide, wide, wide, wide], end: [wide, wide, wide, wide], wide };
  const mid = [0, 1, 2, 3].map(() => new Map<string, Hex>()), end = [0, 1, 2, 3].map(() => new Map<string, Hex>());
  const b = boardOf(s);
  for (const r of s.mechs) {
    if (!r.alive || r.id === me.id) continue;
    if (mode === "now") {
      const ch = r.st.charge?.round === s.round ? r.st.charge.action : null;
      const land = ch && movesYou(r, ch) ? plannedEnd(b, r, ch, r.pos) : null;
      for (let t = 0; t < 4; t++) {
        for (const g of [mid[t], end[t]]) {
          g.set(key(r.pos), r.pos);
          if (land && t >= 1) g.set(key(land), land);
        }
      }
      continue;
    }
    const rr = rivalReach(s, r);
    for (let t = 0; t < 4; t++) {
      for (const [k, h] of rr.mid[t]) mid[t].set(k, h);
      for (const [k, h] of rr.end[t]) end[t].set(k, h);
    }
  }
  return { mid: mid.map((g) => [...g.values()]), end: end.map((g) => [...g.values()]), wide };
}

/** Plates an attack shoves or pulls a rival onto, from the plates it could be on: so a shove then a shot at where
 *  the shove left it stays in the plan list. */
function pushedTo(s: MatchState, m: Mech, a: Action, from: Hex, ctx: AimCtx, onto: Hex[]): Hex[] {
  const card = playedCard(a);
  if (CARDS[card]?.phase !== "strike" && card !== "strafe" && card !== "shoulder") return [];
  const at = new Set(onto.map(key));
  const out: Hex[] = [];
  const ex = existsIn(s);
  for (const area of footprint(boardOf(s), m, a, from, ctx)) {
    if (!at.has(key(area.at))) continue;
    const dests: Hex[] = [];
    if (area.shove) for (let n = 1; n <= area.shove.n; n++) dests.push(step(area.at, area.shove.dir, n));
    if (area.pull) {
      const d = roughDir(area.at, from);
      for (let n = 1; n <= area.pull; n++) dests.push(step(area.at, d, n));
    }
    // and a step from there, for the rival's next move
    for (const h of dests) {
      out.push(h);
      for (let d = 0; d < 6; d++) out.push(step(h, d));
    }
  }
  return out.filter(ex);
}

/** What a rival with a hidden hand can hold this round, from what the table sees: its deck less its discard pile.
 *  Kept beside the belief state (which keeps the whole deck list for guessing plans) for `rivalReach`. */
const canHold = new WeakMap<Mech, CardId[]>();

/** The cards a pilot may move with this round, for `rivalReach`: like `playable`, but a hidden hand holds only cards
 *  that aren't in its discard pile, and no more copies than are left. */
function movable(s: MatchState, m: Mech): Map<CardId, number> {
  const list = !m.cards || m.cards.hand.includes(HIDDEN) ? canHold.get(m) : undefined;
  if (s.mode === "classic" || !list) return playable(s, m);
  const out = new Map<CardId, number>();
  for (const c of list) out.set(c, (out.get(c) ?? 0) + 1);
  return out;
}

/** The cards a pilot may play into slots this round: its hand, or for a rival with a hidden hand, its deck list. */
function playable(s: MatchState, m: Mech): Map<CardId, number> {
  if (s.mode === "classic") return new Map(CLASSIC_CARDS.map((c) => [c, c === "missile" ? CLASSIC_MISSILES : 2]));
  if (m.cards && !m.cards.hand.includes(HIDDEN)) return handCounts(m.cards.hand);
  const out = new Map<CardId, number>();
  for (const c of m.deckList ?? BASIC_CARDS) out.set(c, Math.min(2, (out.get(c) ?? 0) + 1));
  return out;
}

/**
 * Plans worth trying for a mech: every card it may play (or nothing) in each free slot, aimed at plates near rivals
 * for the cards that pick plates. Charges and Instants already paid for hold their slots; a RECALIBRATE takes both.
 */
/** How many options for an extra action at the start of the round the AI weighs, besides none. */
const EXTRA_OPTIONS = 8;

export function allPlans(s: MatchState, m: Mech, seed = 1, aim: "reach" | "wide" | "now" = "reach"): Plan[] {
  const b = boardOf(s);
  const aims = aimsFor(s, m, aim);
  /** Where a card played in `slot` should aim: the plates rivals can be on when it lands. Cards that fill the round
   *  or land later, and mines (which wait), keep the wide focus. */
  const focusAt = (card: CardId, slot: number, more: Hex[]): Hex[] => {
    if (card === "mine" || (s.mode !== "classic" && costOf(m, card) > 1)) return aims.wide;
    const t = timeOf(s, m, slot);
    const base = isSlow({ kind: card }) ? aims.end[t] : aims.mid[t];
    return more.length ? [...base, ...more] : base;
  };
  const counts = playable(s, m);
  const locked = lockedSlots(s, m);
  const extra = extraKind(s, m);
  const fixed: (Action | null)[] = [null, null];
  for (let k = 0; k < locked; k++) fixed[k] = WIND;
  // cards committed during planning (the "draw" EmptyRule) keep their slots; Instants and a RECALIBRATE made at once
  // take the first free ones
  const committed = m.priv.fixed ?? [];
  for (let k = 0; k < 2; k++) if (!fixed[k] && committed[k]) fixed[k] = { ...committed[k]!, fixed: true };
  for (const a of heldActions(m)) {
    const k = fixed.indexOf(null);
    if (k >= 0) fixed[k] = a;
  }
  let origin0 = m.pos;
  if (locked && m.st.charge) origin0 = plannedEnd(b, m, m.st.charge.action, m.pos);
  const hand = m.cards ? m.cards.hand.filter((c): c is CardId => c !== HIDDEN) : [];
  const known = !!m.cards && hand.length === m.cards.hand.length;
  // LURCH is the AI's way out with no move card in hand; with one, it moves with that
  const lurchOk = s.mode === "cards" && !!s.lurch && known && !hand.some((c) => movesYou(m, { kind: c }));
  const optionsAt = (from: Hex, ctx: AimCtx, left: Map<CardId, number>, slot: number, more: Hex[] = []): Action[] => {
    const out: Action[] = [IDLE];
    for (const [card, n] of left) {
      if (n <= 0) continue;
      const def = CARDS[card];
      if (!def || def.phase === "instant") continue;
      // a card that takes both actions goes in the first, with the second free
      if (s.mode !== "classic" && costOf(m, card) > 1 && slot !== 0) continue;
      if (slot === 2 && !extraAllows(m, card)) continue;
      const f = focusAt(card, slot, more);
      const acts = aimActions(b, m, card, from, ctx, f);
      if (aim === "wide" || def.phase !== "strike" || f === aims.wide) out.push(...acts);
      else {
        // an attack that can't touch a plate any rival could be on when it lands is a wasted card: leave it out
        const can = new Set(f.map(key));
        for (const a of acts) if (footprint(b, m, a, from, ctx).some((x) => can.has(key(x.at)))) out.push(a);
      }
    }
    // LURCH: flip the card it would miss least (not a move card: that only makes it slower)
    if (lurchOk && slot !== 2) {
      let of: CardId | null = null, worst = Infinity;
      for (const [card, n] of left) {
        if (n <= 0 || movesYou(m, { kind: card })) continue;
        const v = topValue(m, card, hand);
        if (v < worst) (worst = v), (of = card);
      }
      if (of) for (const a of aimActions(b, m, LURCH, from, ctx, focusAt(LURCH, slot, more))) out.push({ ...a, kind: LURCH, of });
    }
    return out;
  };
  const minus = (left: Map<CardId, number>, a: Action) => {
    if (a.kind === "idle" || a.kind === "wind") return left;
    const card = a.kind === LURCH && a.of ? a.of : a.kind;
    const next = new Map(left);
    if (next.has(card)) next.set(card, next.get(card)! - 1);
    return next;
  };
  const after = (from: Hex, ctx: AimCtx, a: Action): [Hex, AimCtx] =>
    a.kind === "idle" || a.kind === "wind" || a.recal ? [from, ctx] : [plannedEnd(b, m, a, from), aimAfter(m, ctx, a)];
  const plans: Plan[] = [];
  const rule = recalRule(s);
  // an extra action multiplies every plan by its options: weigh none, and a seeded handful of the rest
  const pickRand = mulberry32(seed * 7919 + 13);
  const few = (opts: Action[], n: number): Action[] => {
    const rest = opts.filter((a) => a.kind !== "idle");
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(pickRand() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    return [IDLE, ...rest.slice(0, n)];
  };
  // the extra action at the start (FIRST FLIGHT, READY GUARD): each option, then the rest from where it leaves the mech
  const starts: { pre: Action; from: Hex; ctx: AimCtx; left: Map<CardId, number> }[] =
    extra === "pre" && !locked
      ? few(optionsAt(origin0, {}, counts, 2), EXTRA_OPTIONS).map((pre) => ({ pre, ...((([f, x]) => ({ from: f, ctx: x }))(after(origin0, {}, pre))), left: minus(counts, pre) }))
      : [{ pre: IDLE, from: origin0, ctx: {}, left: counts }];
  /** A plan's last slot: the extra action at the end (LAST STAND), when the frame has one. */
  const finish = (p: [Action, Action], pre: Action, from: Hex, ctx: AimCtx, left: Map<CardId, number>) => {
    if (extra === "pre") return void plans.push([p[0], p[1], pre]);
    if (extra !== "post") return void plans.push(p);
    for (const e of few(optionsAt(from, ctx, left, 2), 3)) plans.push([p[0], p[1], e]);
  };
  if (fixed[0] && fixed[1]) {
    const [f, x] = after(origin0, {}, fixed[0].fixed ? fixed[0] : IDLE);
    const [f2, x2] = after(f, x, fixed[1].fixed ? fixed[1] : IDLE);
    finish([fixed[0], fixed[1]], IDLE, f2, x2, minus(minus(counts, fixed[0]), fixed[1]));
    return plans;
  }
  // RECALIBRATE: both actions; it repairs 1 and draws back up at the end of the round
  if (known && rule === "both" && canRecal(s, m)) {
    const rp: Plan = recalPlan(chooseToss(m, hand));
    if (extra) rp.push(IDLE);
    plans.push(rp);
  }
  // a one-action RECALIBRATE ("slot"; "now" is weighed as one too, then made during planning): in the first free slot
  const oneRecal: Action | null = known && rule !== "both" && canRecal(s, m) ? { kind: "idle", recal: true, toss: chooseToss(m, hand) } : null;
  const leftAfterToss = (left: Map<CardId, number>) => {
    const next = new Map(left);
    for (const c of oneRecal?.toss ?? []) if ((next.get(c) ?? 0) > 0) next.set(c, next.get(c)! - 1);
    return next;
  };
  for (const st of starts) {
    if (fixed[0]) {
      // a committed card plays from where it leaves the mech; a charge or a spent slot from where the charge does
      const [from, ctx] = fixed[0].fixed ? after(st.from, st.ctx, fixed[0]) : [st.from, st.ctx];
      const left = minus(st.left, fixed[0]);
      for (const a of optionsAt(from, ctx, left, 1)) {
        const [f2, x2] = after(from, ctx, a);
        finish([fixed[0], a], st.pre, f2, x2, minus(left, a));
      }
      if (oneRecal) finish([fixed[0], oneRecal], st.pre, from, ctx, leftAfterToss(left));
      continue;
    }
    if (fixed[1]) {
      // only the first slot is free (a card committed into the second)
      for (const a of optionsAt(st.from, st.ctx, minus(st.left, fixed[1]), 1)) finish([a, fixed[1]], st.pre, st.from, st.ctx, minus(minus(st.left, fixed[1]), a));
      if (oneRecal) finish([oneRecal, fixed[1]], st.pre, st.from, st.ctx, st.left);
      continue;
    }
    if (oneRecal) for (const a of optionsAt(st.from, st.ctx, leftAfterToss(st.left), 1)) finish([oneRecal, a], st.pre, st.from, st.ctx, minus(leftAfterToss(st.left), a));
    for (const a1 of optionsAt(st.from, st.ctx, st.left, 0)) {
      if (a1.kind !== "idle" && costOf(m, a1.kind) > 1 && s.mode !== "classic") {
        finish([a1, WIND], st.pre, st.from, st.ctx, minus(st.left, a1));
        continue;
      }
      const [mid, ctx1] = after(st.from, st.ctx, a1);
      const left = minus(st.left, a1);
      const shoved = aim === "wide" || a1.kind === "idle" ? [] : pushedTo(s, m, a1, movesYou(m, a1) ? mid : st.from, st.ctx, aims.mid[timeOf(s, m, 0)]);
      for (const a2 of optionsAt(mid, ctx1, left, 1, shoved)) {
        const [end, ctx2] = after(mid, ctx1, a2);
        finish([a1, a2], st.pre, end, ctx2, minus(left, a2));
      }
    }
  }
  // a rival whose hand is hidden can still only play as many cards as it holds
  if (!m.cards && m.handSize !== undefined && s.mode === "cards") {
    const n = m.handSize;
    const fits = plans.filter((p) => p.filter((a) => a.kind !== "idle" && a.kind !== "wind").length <= n);
    // (no spread: a big list would overflow the stack)
    if (fits.length) {
      plans.length = 0;
      for (const p of fits) plans.push(p);
    }
  }
  if (plans.length <= MAX_PLANS) return plans;
  // too many: keep every plan built only from non-aimed cards and a seeded sample of the rest
  const rand = mulberry32(seed);
  const out: Plan[] = [];
  const keep = MAX_PLANS / plans.length;
  for (const p of plans) if (rand() < keep) out.push(p);
  return out;
}

/** A rival's hand size and discard pile as the table sees them this round: as they were when planning began, before
 *  any Instant it has played since (those show at the reveal). */
function seenOf(m: Mech): { hand: number; discard: CardId[] } {
  const seen = m.priv.seen;
  return seen ? { hand: seen.hand, discard: seen.discard } : { hand: m.cards?.hand.length ?? 0, discard: m.cards?.discard ?? [] };
}

/** The match as `me` knows it: its own hand and choices, its draw pile in an order it can't know (bar the cards a
 *  Forecast, or the match's face-up top card, showed it), and rivals whose hands and choices are unknown. */
export function beliefState(s: MatchState, me: string, seed = s.round, count = false, cheat = false): MatchState {
  if (cheat) return { ...s, mechs: s.mechs.map((m) => (m.id === me ? hideDraw(m, seed, !!s.peek) : { ...m, priv: freshPrivate() })) };
  return {
    ...s,
    mechs: s.mechs.map((m) => {
      if (m.id === me) return hideDraw(m, seed, !!s.peek);
      const out: Mech = { ...m, cards: undefined, handSize: m.cards ? seenOf(m).hand : undefined, priv: freshPrivate(), deckList: count ? unplayed(m) : m.deckList };
      const left = unplayed(m);
      if (left && m.cards) canHold.set(out, left);
      return out;
    }),
  };
}

/** The belief state with each rival holding a hand dealt at random from the cards it may hold (its deck less its
 *  public discard pile), the rest as its draw pile. Uses only what a player at the table can see. */
export function dealRivals(real: MatchState, s: MatchState, me: string, rand: () => number): MatchState {
  return {
    ...s,
    mechs: s.mechs.map((m) => {
      const r = real.mechs.find((x) => x.id === m.id)!;
      if (m.id === me || !m.alive || !r.cards) return m;
      return { ...m, cards: { ...dealOne(real, me, r, rand), discard: [...seenOf(r).discard] } };
    }),
  };
}

/** One plausible hand for rival `r` (and the rest of what it may hold as its draw pile). */
function dealOne(real: MatchState, me: string, r: Mech, rand: () => number): { hand: CardId[]; draw: CardId[] } {
  const pool = [...(unplayed(r) ?? [])];
  // cards a Predictive Suite peeked are known to be in the hand
  const known: CardId[] = [];
  for (const c of real.mechs.find((x) => x.id === me)?.priv.peek[r.id] ?? []) {
    const i = pool.indexOf(c);
    if (i >= 0) known.push(...pool.splice(i, 1));
  }
  shuffleIn(pool, rand);
  const n = Math.max(0, Math.min(seenOf(r).hand - known.length, pool.length));
  return { hand: [...known, ...pool.slice(0, n)], draw: pool.slice(n) };
}

function shuffleIn<T>(a: T[], rand: () => number): void {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

/** How much the rival's last round fits it having held `hand` (this round's hand) then: the cards it kept plus the
 *  cards it played. A hand that held a much better plan than the one it played is less likely. Public info only. */
function handFit(prev: MatchState, r: Mech, hand: CardId[], rand: () => number, temp = 30): number {
  const pm = prev.mechs.find((x) => x.id === r.id);
  if (!pm?.alive || !pm.cards) return 1;
  const played = r.played.filter((p) => p.round === prev.round && p.slot >= 0).map((p) => p.card);
  if (!played.length) return 1;
  const kept = pm.cards.hand.length - played.length;
  if (kept < 0 || kept > hand.length) return 1;
  const pool = [...hand];
  shuffleIn(pool, rand);
  const then = [...pool.slice(0, kept), ...played];
  const ps: MatchState = {
    ...prev,
    mechs: prev.mechs.map((x) =>
      x.id === r.id ? { ...x, cards: { hand: then, draw: [], discard: [] }, priv: freshPrivate() } : { ...x, cards: undefined, handSize: x.cards?.hand.length, priv: freshPrivate() },
    ),
  };
  const rm = ps.mechs.find((x) => x.id === r.id)!;
  const others: Record<string, Plan> = {};
  for (const o of ps.mechs) if (o.alive && o.id !== r.id) others[o.id] = IDLE_PLAN;
  let plans = allPlans(ps, rm, 1);
  if (plans.length > 150) plans = plans.filter(() => rand() < 150 / plans.length);
  const want = [...played].sort().join();
  let best = -Infinity, act = -Infinity;
  for (const p of plans) {
    const v = evaluate(resolveRound(ps, { ...others, [r.id]: p }).after, r.id);
    best = Math.max(best, v);
    if (p.filter((a) => a.kind !== "idle" && a.kind !== "wind").map((a) => a.kind).sort().join() === want) act = Math.max(act, v);
  }
  if (act === -Infinity) return best === -Infinity ? 1 : 0.2;
  return Math.exp(-Math.max(0, best - act) / temp);
}

/** Lab: `keep` worlds, each rival's hand drawn from `cands` dealt hands weighted by how well each explains its
 *  last round. */
function inferRivals(real: MatchState, s: MatchState, me: string, rand: () => number, prev: MatchState, cands: number, keep: number, temp?: number): MatchState[] {
  const per = new Map<string, { hands: { hand: CardId[]; draw: CardId[] }[]; w: number[] }>();
  for (const m of s.mechs) {
    const r = real.mechs.find((x) => x.id === m.id)!;
    if (m.id === me || !m.alive || !r.cards) continue;
    const hands = [], w = [];
    for (let c = 0; c < cands; c++) {
      const h = dealOne(real, me, r, rand);
      hands.push(h);
      w.push(handFit(prev, r, h.hand, rand, temp));
    }
    per.set(m.id, { hands, w });
  }
  const out: MatchState[] = [];
  for (let d = 0; d < keep; d++)
    out.push({
      ...s,
      mechs: s.mechs.map((m) => {
        const pr = per.get(m.id);
        if (!pr) return m;
        const sum = pr.w.reduce((a, b) => a + b, 0);
        let roll = rand() * sum, k = 0;
        while (k < pr.w.length - 1 && (roll -= pr.w[k]) > 0) k++;
        return { ...m, cards: { ...pr.hands[k], discard: [...seenOf(real.mechs.find((x) => x.id === m.id)!).discard] } };
      }),
    });
  return out;
}

/** A rival's deck less its discard pile (public): the cards its hand can hold. */
function unplayed(m: Mech): CardId[] | undefined {
  if (!m.deckList || !m.cards) return m.deckList;
  const left = [...m.deckList];
  for (const c of seenOf(m).discard) {
    const i = left.indexOf(c);
    if (i >= 0) left.splice(i, 1);
  }
  return left.length ? left : m.deckList;
}

function hideDraw(m: Mech, seed: number, peek = false): Mech {
  if (!m.cards || m.cards.draw.length < 2) return m;
  const draw = [...m.cards.draw];
  // the top of the pile is the end of the array; cards a Forecast showed (or the face-up top card) stay put
  const cut = draw.length - Math.min(draw.length, Math.max(m.priv.top.length, peek ? 1 : 0));
  const rand = mulberry32(seed ^ 0x2c1b3c6d);
  for (let i = cut - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [draw[i], draw[j]] = [draw[j], draw[i]];
  }
  return { ...m, cards: { ...m.cards, draw } };
}

/** How good a finished round looks from `me`'s seat. */
export function evaluate(after: MatchState, me: string, w: Weights = BASE): number {
  const self = after.mechs.find((m) => m.id === me)!;
  if (after.over) {
    if (after.winner === me) return 10000;
    if (after.draw && self.alive === false) return -3000;
  }
  if (!self.alive) return -10000 + self.hp;
  let score = w.myHp * self.hp;
  // cards in hand: two fill next round's slots without a RECALIBRATE; more give choice
  const rivals = after.mechs.filter((m) => m.id !== me);
  const cullOn = after.flagged.length > 0 || after.maxRing < after.radius;
  let moveCards = 2; // a pilot whose hand we can't see is assumed to have a way to move
  let reachLo = Infinity, reachHi = -1;
  if (self.cards && after.mode === "cards") {
    const hand = self.cards.hand.filter((c): c is CardId => c !== HIDDEN);
    const h = self.cards.hand.length;
    score += w.hand * Math.min(h, 2) + w.handExtra * Math.max(0, Math.min(h, 6) - 2);
    if (w.short && emptyRule(after) === "none") score -= w.short * Math.max(0, 3 - h);
    moveCards = hand.filter((c) => CARDS[c]?.phase === "move" || movesYou(self, { kind: c })).length;
    if (cullOn && moveCards > 0) score += w.keepMove;
    if (hand.some((c) => CARDS[c]?.phase === "strike")) score += w.keepStrike;
    if (w.reach) {
      for (const c of hand) {
        if (CARDS[c]?.phase !== "strike") continue;
        const [lo, hi] = reachOf(self, c);
        reachLo = Math.min(reachLo, lo);
        reachHi = Math.max(reachHi, hi);
      }
    }
  } else if (after.mode === "classic") moveCards = 2;
  // armour still on, and a big card already winding up, are worth something
  for (const p of self.st.plating) score += 12 * p.n;
  if (self.st.charge) {
    score += 10 * Math.max(1, costOf(self, playedCard(self.st.charge.action)));
    const at = self.st.charge.action.target;
    if (at && rivals.some((r) => r.alive && distance(r.pos, at) <= 1)) score += w.chargeAim;
  }
  if (self.st.salvo) score += 10;
  if (self.st.jammed) score -= 15;
  if (pinnedIn(after, self, 0)) score -= 12;
  // a barrier beside you softens the next hits
  if (inCover(after, self)) score += 8;
  for (const r of rivals) {
    if (!r.alive) score += w.kill;
    else {
      score -= w.theirHp * r.hp;
      for (const p of r.st.plating) score -= 6 * p.n;
      if (r.st.markUntil >= after.round) score += 6 * r.st.markN;
      if (r.st.jammed) score += 10;
      if (pinnedIn(after, r, 0)) score += 8;
      const d = distance(self.pos, r.pos);
      score -= w.proximity * Math.min(d, 6);
      if (d >= reachLo && d <= reachHi) score += w.reach;
      // being next to someone while low is how you get shoved off
      if (d === 1 && self.hp <= 2) score -= 12;
      // standing where a locked charge lands
      const ch = r.st.charge?.action;
      if (ch?.target && distance(ch.target, self.pos) <= 1) score -= 25;
    }
  }
  const ring = ringOf(self.pos);
  score -= w.center * ring;
  const onFlag = after.flagged.some((h) => h.q === self.pos.q && h.r === self.pos.r);
  if (onFlag) score -= w.danger + (moveCards === 0 ? w.doom : 0);
  // the cull takes a ring a round: plates still to walk to be clear of the next one, harder with fewer move cards
  if (cullOn) {
    // with a ring flagged, the one inside it is flagged next: be clear of both
    const safe = Math.max(1, after.maxRing - (after.flagged.length ? 2 : 1));
    const need = Math.max(0, ring - safe);
    score -= w.escape * need + w.strand * Math.max(0, need - moveCards);
    if (need > 0 && moveCards === 0 && self.cards) score += w.cycle * self.cards.discard.length;
  }
  // edge plates: one shove from a ring-out
  const ex = existsIn(after);
  if (ring === after.maxRing) score -= 10;
  else
    for (let d = 0; d < 6; d++)
      if (!ex(step(self.pos, d))) {
        score -= 10;
        break;
      }
  if (w.brink) {
    // a rival within 2 whose shove, straight away from it, lands on a plate about to drop or off the arena
    const flags = new Set(after.flagged.map(key));
    for (const r of rivals) {
      if (!r.alive || distance(r.pos, self.pos) > 2) continue;
      const beyond = step(self.pos, roughDir(r.pos, self.pos));
      if (flags.has(key(beyond)) || !ex(beyond)) {
        score -= w.brink;
        break;
      }
    }
  }
  for (const o of after.objects) {
    if (o.kind !== "mine") continue;
    if (o.owner !== me) {
      if (distance(o.at, self.pos) === 1) score -= 3;
      continue;
    }
    // my mines are worth something when they sit where a rival will have to step
    let best = 9;
    for (const r of rivals) if (r.alive) best = Math.min(best, distance(o.at, r.pos));
    score += best <= 1 ? 6 : best === 2 ? 2 : 0;
  }
  // a rival on the rim is one shove from a ring-out
  for (const r of rivals) {
    if (!r.alive) continue;
    const rr = ringOf(r.pos);
    if (rr === after.maxRing) score += w.edge;
    if (after.flagged.some((h) => h.q === r.pos.q && h.r === r.pos.r)) score += w.edge;
  }
  return score;
}

/** Rough distances a strike card can hit at from where the pilot stands (ignores lines and walls). */
function reachOf(m: Mech, card: CardId): [number, number] {
  const aim = aimOf(m, card);
  switch (aim.type) {
    case "tile":
    case "tiles":
    case "line":
    case "scoot":
      return [Math.max(1, aim.min), aim.max];
    case "strafe":
      return [Math.max(1, aim.rmin - aim.max), aim.rmax + aim.max];
    case "near":
      return [1, aim.max];
    case "dir":
      return LINE_REACH[card] ? [1, lineReach(m, card)] : card === "cut" && cardLevel(m.kit, card) >= 2 ? [1, 2] : card === "issen" ? [1, 2] : [1, 1];
    case "echo":
      return [Infinity, -1];
    default:
      return [1, 1];
  }
}

const STILL: Plan = [{ kind: "brace" }, { kind: "brace" }];

/** A rival's plans that keep it where it stands (it fights from there), or all of them if none do. */
function staying(s: MatchState, r: Mech, plans: Plan[]): Plan[] {
  const still = plans.filter((p) => p.every((a) => !movesYou(r, a)));
  return still.length ? still : plans;
}
const IDLE_PLAN: Plan = [IDLE, IDLE];

function weightsFor(p: Personality | undefined, d?: Difficulty): Weights {
  return { ...BASE, ...(d ? LEVEL[d] : {}), ...(p ? PERSONA[p] : {}) };
}

/** Plans `id` would pick if everyone else stood still (or played `fixed`): a cheap model of a rival who goes
 *  for it. */
function greedyPlans(s: MatchState, id: string, top: number, seed: number, fixed: Record<string, Plan> = {}): Plan[] {
  const m = s.mechs.find((x) => x.id === id)!;
  const others: Record<string, Plan> = {};
  for (const o of s.mechs) if (o.alive && o.id !== id) others[o.id] = fixed[o.id] ?? IDLE_PLAN;
  const pool = allPlans(s, m, seed);
  const rand = mulberry32(seed ^ 0x5bd1);
  // greedy guesses don't need the whole space
  const sample = pool.length > 300 ? pool.filter(() => rand() < 300 / pool.length) : pool;
  const scored = sample.map((p) => ({ p, v: evaluate(resolveRound(s, { ...others, [id]: p }).after, id) }));
  scored.sort((a, b) => b.v - a.v);
  return scored.slice(0, top).map((x) => x.p);
}

export interface AiOptions {
  difficulty: Difficulty;
  personality?: Personality;
  seed: number;
  /** Lab overrides: weights on top of the personality's, and search settings on top of the difficulty's. */
  weights?: Partial<Weights>;
  profile?: Partial<Profile>;
  /** The state at the start of last round, for `Profile.infer`. */
  prev?: MatchState;
}

export function choosePlan(real: MatchState, id: string, opt: AiOptions): Plan {
  return planFor(real, id, opt);
}

/**
 * choosePlan, with the planning moves two experimental rules call for, made through `apply` (the room's): a
 * RECALIBRATE made at once (the "now" RecalRule: weighed as a one-action RECALIBRATE, then made, and the rest planned
 * with the new hand), and committing the cards that empty the hand (the "draw" EmptyRule: they're committed, the top
 * card drawn, and the plan made again with it).
 */
export function choosePlanWithMoves(real: MatchState, id: string, opt: AiOptions, apply: (mv: PlanningMove) => string | null): Plan {
  for (let i = 0; i < 3; i++) {
    const m = real.mechs.find((x) => x.id === id);
    if (!m || !m.alive || real.over) break;
    if (recalRule(real) === "now" && canRecal(real, m)) {
      const r = choosePlan({ ...real, recalRule: "slot" }, id, opt).find((a) => a.recal);
      if (r && !apply({ kind: "recal", toss: r.toss ?? [] })) continue;
    }
    const plan = choosePlan(real, id, opt);
    if (commitSlots(real, m, plan).some(Boolean) && !apply({ kind: "commit", plan })) continue;
    return plan;
  }
  return choosePlan(real, id, opt);
}

/**
 * RECALIBRATE: what the AI discards before it draws back up. A card goes when a fresh draw is likely better: it's
 * worth clearly less than the deck's average card, or it's a spare copy of a below-average one.
 */
export function chooseToss(m: Mech, hand: CardId[]): CardId[] {
  if (!hand.length) return [];
  const deck = m.deckList?.length ? m.deckList : hand;
  const avg = deck.reduce((t, c) => t + topValue(m, c, deck), 0) / deck.length;
  const keep = [...hand];
  const toss: CardId[] = [];
  for (const c of [...hand].sort((a, b) => topValue(m, a, deck) - topValue(m, b, deck))) {
    const i = keep.indexOf(c);
    const rest = keep.filter((_, j) => j !== i);
    // clearly below a fresh draw goes; so does a spare copy of a below-average card
    const v = topValue(m, c, rest);
    if (v >= avg - 0.75 && !(rest.includes(c) && v < avg)) continue;
    keep.splice(i, 1);
    toss.push(c);
  }
  return toss;
}

function planFor(real: MatchState, id: string, opt: AiOptions): Plan {
  const prof = { ...PROFILE[opt.difficulty], ...opt.profile };
  if (real.mechs.filter((m) => m.alive && m.id !== id).length >= 3) {
    if (prof.brawlSamples !== undefined) prof.samples = prof.brawlSamples;
    if (prof.brawlDeals !== undefined) prof.deals = prof.brawlDeals;
  }
  const s = beliefState(real, id, opt.seed, !!prof.countCards, !!prof.cheat);
  const me = s.mechs.find((m) => m.id === id);
  if (!me || !me.alive || s.over) return IDLE_PLAN;
  const rand = mulberry32(opt.seed);
  const w = { ...weightsFor(opt.personality, opt.difficulty), ...opt.weights };
  const rivals = s.mechs.filter((m) => m.alive && m.id !== id);
  // a turn where the AI doesn't read the rival's move: it aims at where each rival stands and expects it to stay
  const hold = (prof.hold ?? 0) > 0 && mulberry32(opt.seed ^ 0x3a9f12c5)() < (prof.hold ?? 0);
  const aim = hold ? "now" : prof.aim ?? "reach";

  // rival hands: either "anything left in its deck" (one world), or a few dealt hands, each a world of its own
  const dealt: MatchState[] = [];
  if ((prof.deals ?? 0) > 0 && s.mode === "cards") {
    const drand = mulberry32(opt.seed ^ 0x1d872b41);
    if (prof.infer && opt.prev && opt.prev.round === real.round - 1) dealt.push(...inferRivals(real, s, id, drand, opt.prev, prof.infer, prof.deals ?? 4, prof.inferT));
    else for (let d = 0; d < (prof.deals ?? 0); d++) dealt.push(dealRivals(real, s, id, drand));
  }
  const nWorlds = Math.max(1, dealt.length);
  // rival models in each world: their greedy picks, random plans, and plain standing still
  const pools = new Map<string, { greedy: Plan[]; all: Plan[] }>();
  for (let d = 0; d < nWorlds; d++) {
    const sd = dealt[d] ?? s;
    for (const r0 of rivals) {
      const r = sd.mechs.find((m) => m.id === r0.id)!;
      pools.set(`${d}:${r.id}`, {
        greedy: prof.greedyShare > 0 ? greedyPlans(sd, r.id, prof.greedyTop, opt.seed) : [],
        all: hold ? staying(sd, r, allPlans(sd, r, opt.seed)) : allPlans(sd, r, opt.seed, prof.aim),
      });
    }
  }
  // one level deeper: each rival's best answers to what this AI would greedily do
  const answers = new Map<string, Plan[]>();
  if (prof.level2 > 0) {
    const mine0 = greedyPlans(s, id, 1, opt.seed ^ 0x77)[0];
    if (mine0) for (const r of rivals) answers.set(r.id, greedyPlans(s, r.id, prof.greedyTop, opt.seed, { [id]: mine0 }));
  }
  // an opponent that knows the ace: what the ace would pick in the rival's seat, in each dealt world
  const aceGuess = new Map<string, Plan>();
  if (prof.modelAce)
    for (let d = 0; d < nWorlds; d++)
      for (const r of rivals) aceGuess.set(`${d}:${r.id}`, choosePlan(dealt[d] ?? s, r.id, { difficulty: "ace", personality: opt.personality, seed: opt.seed + 17 * d + 1 }));
  // the pilot's own draw pile, guessed afresh per sample (or one guess for all)
  const worlds = Array.from({ length: prof.samples }, (_, k) =>
    dealt.length ? dealt[k % dealt.length] : prof.mixDraws && k > 0 ? beliefState(real, id, opt.seed + 7919 * k, !!prof.countCards, !!prof.cheat) : s,
  );
  const samples: Record<string, Plan>[] = [];
  for (let k = 0; k < prof.samples; k++) {
    const joint: Record<string, Plan> = {};
    for (const r of rivals) {
      const pool = pools.get(`${k % nWorlds}:${r.id}`)!;
      const guess = aceGuess.get(`${k % nWorlds}:${r.id}`);
      if (guess && rand() < (prof.modelAce ?? 0)) {
        joint[r.id] = guess;
        continue;
      }
      const ans = answers.get(r.id);
      if (ans?.length && rand() < prof.level2) {
        joint[r.id] = pick(ans, rand);
        continue;
      }
      const roll = rand();
      if (opt.difficulty === "rookie") joint[r.id] = k === 0 ? IDLE_PLAN : pick(pool.all, rand);
      else if (roll < prof.greedyShare && pool.greedy.length) joint[r.id] = pick(pool.greedy, rand);
      else if (roll < prof.greedyShare + prof.stillShare) joint[r.id] = STILL;
      else joint[r.id] = pick(pool.all, rand);
    }
    samples.push(joint);
  }

  // prefilter with the cheapest sample, then score the best candidates against every sample
  const mine = allPlans(s, me, opt.seed, aim);
  if (!mine.length) return IDLE_PLAN;
  const first = mine.map((p) => ({ p, v: evaluate(resolveRound(worlds[0], { ...samples[0], [id]: p }).after, id, w) }));
  first.sort((a, b) => b.v - a.v);
  const shortlist = first.slice(0, prof.shortlist);
  const scored = shortlist.map(({ p }) => {
    let total = 0, worst = Infinity;
    for (let k = 0; k < samples.length; k++) {
      const v = evaluate(resolveRound(worlds[k], { ...samples[k], [id]: p }).after, id, w);
      total += v;
      worst = Math.min(worst, v);
    }
    return { p, v: (1 - prof.risk) * (total / samples.length) + prof.risk * worst };
  });
  scored.sort((a, b) => b.v - a.v);

  if (prof.rollout && scored.length > 1) {
    const R = Math.min(prof.rolloutSamples ?? 6, samples.length), lam = prof.rolloutWeight ?? 0.5;
    const top = scored.slice(0, prof.rollout);
    for (const c of top) {
      let v2 = 0;
      for (let k = 0; k < R; k++) {
        const after = resolveRound(worlds[k], { ...samples[k], [id]: c.p }).after;
        const meAfter = after.mechs.find((m) => m.id === id);
        if (after.over || !meAfter?.alive) {
          v2 += evaluate(after, id, w);
          continue;
        }
        const next: Record<string, Plan> = {};
        for (const m of after.mechs) if (m.alive) next[m.id] = greedyPlans(after, m.id, 1, opt.seed + 31 * k)[0] ?? IDLE_PLAN;
        v2 += evaluate(resolveRound(after, next).after, id, w);
      }
      c.v = (1 - lam) * c.v + lam * (v2 / R);
    }
    top.sort((a, b) => b.v - a.v);
    scored.splice(0, top.length, ...top);
  }

  if (prof.nash && rivals.length === 1 && scored.length > 1 && s.mode === "cards") {
    const mineTop = scored.slice(0, prof.nash).map((x) => x.p);
    return clonePlan(nashPick(dealt.length ? dealt : [s], id, rivals[0].id, mineTop, pools, w, prof, rand));
  }

  // softmax over the top few, so the AI can't be read
  const top = scored.slice(0, prof.pickTop);
  const best = top[0].v;
  const spread = Math.max(1, Math.abs(best) * 0.05 + 10);
  const ws = top.map((c) => Math.exp((c.v - best) / (spread * prof.temp)));
  const sum = ws.reduce((a, b) => a + b, 0);
  let roll = rand() * sum;
  for (let i = 0; i < top.length; i++) {
    roll -= ws[i];
    if (roll <= 0) return clonePlan(top[i].p);
  }
  return clonePlan(top[0].p);
}

/**
 * Lab: the round as a simultaneous game. The pilot's candidate plans against, in each dealt world, the rival's
 * greedy picks, bracing, and its best replies to the pilot's top plans; both sides' payoffs from `evaluate`
 * (the rival with base weights). Regret matching (RM+, linear averaging) finds a mix for the pilot that the
 * rival's answers can't exploit, then the pilot draws its plan from that mix.
 */
function nashPick(
  worlds: MatchState[], id: string, rid: string, mine: Plan[], pools: Map<string, { greedy: Plan[]; all: Plan[] }>,
  w: Weights, prof: Profile, rand: () => number,
): Plan {
  const K = mine.length, n = worlds.length;
  const replies = prof.nashReply ?? 2;
  const mePay: number[][][] = [], rPay: number[][][] = [];
  worlds.forEach((sd, d) => {
    const pool = pools.get(`${d}:${rid}`)!;
    const list: Plan[] = [...pool.greedy, STILL];
    const sub = pool.all.length > 200 ? pool.all.filter(() => rand() < 200 / pool.all.length) : pool.all;
    for (const my of mine.slice(0, replies)) {
      const sc = sub.map((p) => ({ p, v: evaluate(resolveRound(sd, { [id]: my, [rid]: p }).after, rid, BASE) }));
      sc.sort((a, b) => b.v - a.v);
      list.push(...sc.slice(0, 3).map((x) => x.p));
    }
    const seen = new Set<string>();
    const cands = list.filter((p) => {
      const k = JSON.stringify(p);
      return seen.has(k) ? false : (seen.add(k), true);
    });
    mePay[d] = [];
    rPay[d] = [];
    for (let i = 0; i < K; i++) {
      mePay[d][i] = [];
      rPay[d][i] = [];
      for (const rp of cands) {
        const after = resolveRound(sd, { [id]: mine[i], [rid]: rp }).after;
        mePay[d][i].push(evaluate(after, id, w));
        rPay[d][i].push(evaluate(after, rid, BASE));
      }
    }
  });
  const strat = (r: number[]) => {
    const tot = r.reduce((a, v) => a + Math.max(0, v), 0);
    return tot > 0 ? r.map((v) => Math.max(0, v) / tot) : r.map(() => 1 / r.length);
  };
  const rx = new Array(K).fill(0), ax = new Array(K).fill(0);
  const ry = rPay.map((m) => new Array(m[0].length).fill(0));
  const T = prof.nashIters ?? 300;
  for (let t = 1; t <= T; t++) {
    const x = strat(rx), ys = ry.map(strat);
    const ux = new Array(K).fill(0);
    for (let d = 0; d < n; d++) for (let i = 0; i < K; i++) for (let j = 0; j < ys[d].length; j++) ux[i] += (ys[d][j] * mePay[d][i][j]) / n;
    const vx = x.reduce((a, xi, i) => a + xi * ux[i], 0);
    for (let i = 0; i < K; i++) rx[i] = Math.max(0, rx[i] + ux[i] - vx);
    for (let d = 0; d < n; d++) {
      const uy = ys[d].map((_, j) => x.reduce((a, xi, i) => a + xi * rPay[d][i][j], 0));
      const vy = ys[d].reduce((a, yj, j) => a + yj * uy[j], 0);
      for (let j = 0; j < uy.length; j++) ry[d][j] = Math.max(0, ry[d][j] + uy[j] - vy);
    }
    for (let i = 0; i < K; i++) ax[i] += t * x[i];
  }
  const tot = ax.reduce((a, v) => a + v, 0);
  const mix = ax.map((v) => (v / tot >= 0.05 ? v : 0));
  let roll = rand() * mix.reduce((a, v) => a + v, 0);
  for (let i = 0; i < K; i++) {
    roll -= mix[i];
    if (roll <= 0 && mix[i] > 0) return mine[i];
  }
  return mine[0];
}

/** How much the AI wants a card: on top of its draw pile (Forecast), or kept through a RECALIBRATE. */
function topValue(m: Mech, card: CardId, hand: CardId[]): number {
  const def = CARDS[card];
  if (!def) return 0;
  let v = def.phase === "strike" ? 3 : def.phase === "instant" ? 0 : 1;
  if (movesYou(m, { kind: card }) && !hand.some((c) => movesYou(m, { kind: c }))) v += 4;
  if (def.phase === "strike" && !hand.some((c) => CARDS[c]?.phase === "strike")) v += 3;
  v += Math.min(2, costOf(m, card) - 1) * 0.5;
  return v;
}

/** The next Instant worth playing right now, or null. */
/** Lab: when to play Quick Draw. "always" (shipped since round 36): as soon as it's held; "low": once the hand is
 *  down to 3 (before round 36); "stranded": "low", or with no move card in hand. */
export interface InstantPolicy {
  stash?: "low" | "stranded" | "always";
  /** Lab: when to play Reboot. "noStrike" (shipped): no strike card in hand; "stuck": no strike and no move card;
   *  "never". */
  reboot?: "noStrike" | "stuck" | "never";
  /** Lab: when to play Overclock. "strike" (shipped): Structure 3+ and a strike or a 2+ AP card in hand to use it on;
   *  "always": whenever Structure is 3+; "never". */
  overclock?: "strike" | "always" | "never";
}

function nextInstant(s: MatchState, m: Mech, policy: InstantPolicy = {}): PlanningMove | null {
  const hand = m.cards!.hand.filter((c): c is CardId => c !== HIDDEN);
  const can = (c: CardId) => hand.includes(c) && !instantProblem(s, m, c);
  // Forecast first: it sets up the draws that follow
  if (can("recalibrate")) return { kind: "instant", card: "recalibrate" };
  // Quick Draw: as soon as it's held. Cards in hand now beat cards later: it beat holding it for a low hand
  // 59-41 on the builds that carry it (lab rounds 35-36)
  const when = policy.stash ?? "always";
  const noMove = !hand.some((c) => CARDS[c]?.phase === "move" || movesYou(m, { kind: c }));
  if (can("stash") && (when === "always" || hand.length - 1 <= 2 || (when === "stranded" && noMove))) return { kind: "instant", card: "stash" };
  const useful = hand.some((c) => CARDS[c]?.phase === "strike" || (costOf(m, c) >= 2 && CARDS[c]?.phase !== "instant"));
  const oc = policy.overclock ?? "strike";
  if (can("overclock") && oc !== "never" && m.hp >= 3 && (oc === "always" || useful))
    return { kind: "instant", card: "overclock" };
  const rb = policy.reboot ?? "noStrike";
  if (can("reboot") && rb !== "never" && !hand.some((c) => CARDS[c]?.phase === "strike") && (rb === "noStrike" || noMove))
    return { kind: "instant", card: "reboot" };
  return null;
}

/**
 * Instant cards the AI plays before it plans, one at a time against the live state: Forecast (then the best card
 * on top), Quick Draw when the hand runs low, Overclock when there is a strike to use it on and Structure can spare it,
 * Reboot when the hand has nothing to hit with. (RECALIBRATE is a plan, weighed with the rest.) `apply` plays a move
 * and returns an error or null.
 */
export function playInstants(s: MatchState, id: string, apply: (mv: PlanningMove) => string | null, policy?: InstantPolicy): PlanningMove[] {
  const m = s.mechs.find((x) => x.id === id);
  if (!m?.cards || s.mode !== "cards" || !m.alive) return [];
  const done: PlanningMove[] = [];
  for (let i = 0; i < 4; i++) {
    const mv = nextInstant(s, m, policy);
    if (!mv || apply(mv)) break;
    done.push(mv);
    if (mv.kind === "instant" && mv.card === "recalibrate" && m.priv.top.length > 1) {
      const hand = m.cards.hand.filter((c): c is CardId => c !== HIDDEN);
      const order = m.priv.top.map((c, k) => ({ k, v: topValue(m, c, hand) })).sort((a, b) => b.v - a.v).map((x) => x.k);
      const ord: PlanningMove = { kind: "order", order };
      if (!apply(ord)) done.push(ord);
    }
  }
  return done;
}

/** Kept for older callers: the Instants the AI would open with, without playing them. */
export function chooseInstants(s: MatchState, id: string): PlanningMove[] {
  const m = s.mechs.find((x) => x.id === id);
  if (!m?.cards || s.mode !== "cards") return [];
  const mv = nextInstant(s, m);
  return mv ? [mv] : [];
}

function pick<T>(xs: T[], rand: () => number): T {
  return xs[Math.floor(rand() * xs.length)];
}

function clonePlan(p: Plan): Plan {
  return p.map((a) => JSON.parse(JSON.stringify(a)) as Action) as Plan;
}

const CALLSIGNS = [
  "RUST BUCKET", "HALFLIFE", "VANTAGE", "COLD OPEN", "DEADLIFT", "MAGPIE", "STATIC", "LONGSHOT",
  "BRICKWALL", "SALVO", "FERRYMAN", "KETTLE", "OVERPASS", "GRAVELY", "SIDEBAR", "NINEPIN",
];

export function aiCallsign(seed: number, taken: string[]): string {
  const rand = mulberry32(seed);
  const free = CALLSIGNS.filter((c) => !taken.includes(c));
  return free.length ? pick(free, rand) : `BOT ${Math.floor(rand() * 90 + 10)}`;
}

export { cardLevel };
