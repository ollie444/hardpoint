// AI pilots. Moves are simultaneous, so there is no single right answer: the AI plays each of its ~1,000 plans
// against sampled guesses of what its rivals will do, using the real resolver, and keeps the plans that do well
// on average. Higher difficulties sample more, and smarter, rival plans.

import {
  type Action,
  type MatchState,
  type Mech,
  type Plan,
  legalActions,
  plannedEnd,
  existsIn,
  resolveRound,
  ringOf,
  distance,
  mulberry32,
  key,
  step,
  handCounts,
  type CardId,
} from "../engine";

export type Difficulty = "rookie" | "veteran" | "ace";
export type Personality = "brawler" | "sniper" | "cautious" | "edgehunter";

export const DIFFICULTIES: Difficulty[] = ["rookie", "veteran", "ace"];
export const PERSONALITIES: Personality[] = ["brawler", "sniper", "cautious", "edgehunter"];

interface Weights {
  myHp: number;
  theirHp: number;
  kill: number;
  center: number;
  danger: number;
  proximity: number;
}

const BASE: Weights = { myHp: 40, theirHp: 16, kill: 90, center: 3, danger: 70, proximity: 2 };
const PERSONA: Record<Personality, Partial<Weights>> = {
  brawler: { theirHp: 20, proximity: 5 },
  sniper: { proximity: -2, theirHp: 18 },
  cautious: { myHp: 55, center: 5 },
  edgehunter: { kill: 130 },
};

const PROFILE: Record<Difficulty, { samples: number; greedyShare: number; greedyTop: number; pickTop: number; temp: number }> = {
  rookie: { samples: 2, greedyShare: 0, greedyTop: 1, pickTop: 12, temp: 1.0 },
  veteran: { samples: 10, greedyShare: 0.6, greedyTop: 8, pickTop: 5, temp: 0.5 },
  ace: { samples: 22, greedyShare: 0.75, greedyTop: 5, pickTop: 3, temp: 0.25 },
};

const NO_SECOND_MISSILE: ReadonlySet<CardId> = new Set<CardId>(["dash", "swipe", "brace"]);

/**
 * Every legal two-slot plan for a mech. With a hand, only its cards (and PASS) are used, and a card can fill both
 * slots only if the hand holds two copies. Without one (a rival whose hand is unknown), any basic move is allowed.
 */
export function allPlans(s: MatchState, m: Mech): Plan[] {
  const ex = existsIn(s);
  const hand = m.cards ? handCounts(m.cards.hand) : null;
  const kinds = hand ? new Set<CardId>(hand.keys()) : undefined;
  const out: Plan[] = [];
  for (const a1 of legalActions(m.pos, ex, kinds, !!hand)) {
    const mid = plannedEnd(m.pos, a1, ex);
    let k2: ReadonlySet<CardId> | undefined = kinds;
    if (hand && kinds && a1.kind !== "idle" && (hand.get(a1.kind) ?? 0) < 2) {
      const fewer = new Set(kinds);
      fewer.delete(a1.kind);
      k2 = fewer;
    } else if (s.mode === "classic" && a1.kind === "missile") k2 = NO_SECOND_MISSILE;
    for (const a2 of legalActions(mid, ex, k2, !!hand)) out.push([a1, a2]);
  }
  return out;
}

/** The match as `me` knows it: its own hand, and rivals who could hold anything. Keeps the AI from peeking. */
export function beliefState(s: MatchState, me: string): MatchState {
  return { ...s, mechs: s.mechs.map((m) => (m.id === me ? m : { ...m, cards: undefined })) };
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
  const rivals = after.mechs.filter((m) => m.id !== me);
  for (const r of rivals) {
    if (!r.alive) score += w.kill;
    else {
      score -= w.theirHp * r.hp;
      const d = distance(self.pos, r.pos);
      score -= w.proximity * Math.min(d, 6);
      // being next to someone while low is how you get shoved off
      if (d === 1 && self.hp <= 2) score -= 12;
    }
  }
  const ring = ringOf(self.pos);
  score -= w.center * ring;
  if (after.flagged.some((h) => h.q === self.pos.q && h.r === self.pos.r)) score -= w.danger;
  // edge plates: one shove from a ring-out
  if (ring === after.maxRing) score -= 10;
  else if (after.holes.length) {
    const ex = existsIn(after);
    for (let d = 0; d < 6; d++)
      if (!ex(step(self.pos, d))) {
        score -= 10;
        break;
      }
  }
  return score;
}

const STILL: Plan = [{ kind: "brace" }, { kind: "brace" }];
const IDLE_PLAN: Plan = [{ kind: "idle" }, { kind: "idle" }];

function weightsFor(p: Personality | undefined): Weights {
  return { ...BASE, ...(p ? PERSONA[p] : {}) };
}

/** Plans `id` would pick if everyone else stood still: a cheap model of a rival who goes for it. */
function greedyPlans(s: MatchState, id: string, top: number): Plan[] {
  const m = s.mechs.find((x) => x.id === id)!;
  const others: Record<string, Plan> = {};
  for (const o of s.mechs) if (o.alive && o.id !== id) others[o.id] = IDLE_PLAN;
  const scored = allPlans(s, m).map((p) => ({ p, v: evaluate(resolveRound(s, { ...others, [id]: p }).after, id) }));
  scored.sort((a, b) => b.v - a.v);
  return scored.slice(0, top).map((x) => x.p);
}

export interface AiOptions {
  difficulty: Difficulty;
  personality?: Personality;
  seed: number;
}

export function choosePlan(real: MatchState, id: string, opt: AiOptions): Plan {
  const s = beliefState(real, id);
  const me = s.mechs.find((m) => m.id === id);
  if (!me || !me.alive || s.over) return IDLE_PLAN;
  const prof = PROFILE[opt.difficulty];
  const rand = mulberry32(opt.seed);
  const w = weightsFor(opt.personality);
  const rivals = s.mechs.filter((m) => m.alive && m.id !== id);

  // rival models: their greedy picks, random plans, and plain standing still
  const pools = new Map<string, { greedy: Plan[]; all: Plan[] }>();
  for (const r of rivals)
    pools.set(r.id, {
      greedy: prof.greedyShare > 0 ? greedyPlans(s, r.id, prof.greedyTop) : [],
      all: allPlans(s, r),
    });
  const samples: Record<string, Plan>[] = [];
  for (let k = 0; k < prof.samples; k++) {
    const joint: Record<string, Plan> = {};
    for (const r of rivals) {
      const pool = pools.get(r.id)!;
      const roll = rand();
      if (opt.difficulty === "rookie") joint[r.id] = k === 0 ? IDLE_PLAN : pick(pool.all, rand);
      else if (roll < prof.greedyShare && pool.greedy.length) joint[r.id] = pick(pool.greedy, rand);
      else if (roll < prof.greedyShare + 0.1) joint[r.id] = STILL;
      else joint[r.id] = pick(pool.all, rand);
    }
    samples.push(joint);
  }

  // prefilter with the cheapest sample, then score the best candidates against every sample
  const mine = allPlans(s, me);
  const first = mine.map((p) => ({ p, v: evaluate(resolveRound(s, { ...samples[0], [id]: p }).after, id, w) }));
  first.sort((a, b) => b.v - a.v);
  const shortlist = first.slice(0, opt.difficulty === "rookie" ? 40 : 160);
  const scored = shortlist.map(({ p }) => {
    let total = 0;
    for (const joint of samples) total += evaluate(resolveRound(s, { ...joint, [id]: p }).after, id, w);
    return { p, v: total / samples.length };
  });
  scored.sort((a, b) => b.v - a.v);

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
