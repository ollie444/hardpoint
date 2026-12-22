// Headless matches for the balance and playtest tools: every pilot is an AI at some skill, played with the real
// engine and resolver, round by round, as a Room would.

import { newMatch, resolveRound, applyPlanning, mulberry32, type Plan, type MatchState, type Loadout, type CardId } from "../src/engine";
import { choosePlan, playInstants, allPlans, type Difficulty, type Personality } from "../src/ai/ai";

/** How well a pilot plays: the AI's difficulties, plus "noob", who half the time plays any legal plan. */
export type Skill = "noob" | Difficulty;

export interface Pilot {
  id: string;
  loadout?: Loadout;
  personality: Personality;
  skill: Skill;
}

export interface MatchStats {
  winner: string | null;
  draw: boolean;
  rounds: number;
  /** Order pilots went out in, first out first; and how. */
  out: { id: string; cause: "destroyed" | "ringout"; round: number }[];
  /** Cards played per pilot. */
  played: Record<string, Record<string, number>>;
  /** Lowest Structure each pilot reached, and what they started with. */
  minHp: Record<string, number>;
  startHp: Record<string, number>;
  /** Rounds a pilot had nothing useful to do (only Idle in its plan). */
  idle: Record<string, number>;
  /** Who went out, a group per elimination event, in order (as the career's placeOf reads it). */
  groups: string[][];
  /** Per pilot and card: hits that landed on a rival, and the damage they did. */
  landed: Record<string, Record<string, { hits: number; dmg: number }>>;
  /** Per pilot: RECALIBRATEs. */
  passes: Record<string, number>;
  state: MatchState;
}

export function playMatch(pilots: Pilot[], seed: number, venue = "pit", maxRounds = 25, evenOut = false): MatchStats {
  const loadouts: Record<string, Loadout> = {};
  for (const p of pilots) if (p.loadout) loadouts[p.id] = p.loadout;
  let s: MatchState = newMatch(
    pilots.map((p) => p.id),
    seed,
    {},
    "cards",
    // the rules a room plays by
    { loadouts, venue, turn: seed % 997, rails: true, evenOut, lurch: true, empty: "none" },
  );
  const by = new Map(pilots.map((p) => [p.id, p]));
  const out: MatchStats["out"] = [];
  const played: MatchStats["played"] = {};
  const minHp: Record<string, number> = {};
  const startHp: Record<string, number> = {};
  const idle: Record<string, number> = {};
  const landed: MatchStats["landed"] = {};
  const groups: string[][] = [];
  for (const m of s.mechs) (minHp[m.id] = m.hp), (startHp[m.id] = m.hp), (played[m.id] = {}), (idle[m.id] = 0);
  const rand = mulberry32(seed ^ 0x5bd1e995);
  while (!s.over && s.round <= maxRounds) {
    const plans: Record<string, Plan> = {};
    for (const m of s.mechs) {
      if (!m.alive) continue;
      const p = by.get(m.id)!;
      // (this used to count an Instant only when playing it failed, so Instants looked unplayed in every report)
      for (const mv of playInstants(s, m.id, (x) => applyPlanning(s, m.id, x)))
        if (mv.kind === "instant") played[m.id][mv.card] = (played[m.id][mv.card] ?? 0) + 1;
      const pseed = seed * 977 + s.round * 31 + pilots.indexOf(p);
      if (p.skill === "noob" && rand() < 0.5) {
        const all = allPlans(s, m, pseed);
        const pick = all.length ? all[Math.floor(rand() * all.length)] : null;
        plans[m.id] = pick ?? choosePlan(s, m.id, { difficulty: "rookie", personality: p.personality, seed: pseed });
      } else plans[m.id] = choosePlan(s, m.id, { difficulty: p.skill === "noob" ? "rookie" : p.skill, personality: p.personality, seed: pseed });
      const kinds = plans[m.id].map((a) => a.kind);
      // a round spent recalibrating isn't an idle one
      if (!plans[m.id][0].recal && (!kinds.length || kinds.every((k) => k === "idle"))) idle[m.id]++;
      for (const k of kinds) if (k !== "idle") played[m.id][k] = (played[m.id][k] ?? 0) + 1;
    }
    const r = resolveRound(s, plans);
    for (const e of r.events)
      if (e.t === "hits")
        for (const h of e.hits) {
          if (h.target === h.src || h.note === "miss" || h.note === "self") continue;
          const t = ((landed[h.src] ??= {})[h.move] ??= { hits: 0, dmg: 0 });
          t.hits++;
          t.dmg += h.amount;
        }
    for (const e of r.events) if (e.t === "elim") groups.push(e.elims.map((x) => x.id));
    for (const e of r.events) if (e.t === "elim") for (const x of e.elims) out.push({ id: x.id, cause: x.cause, round: s.round });
    s = r.after;
    for (const m of s.mechs) minHp[m.id] = Math.min(minHp[m.id], Math.max(0, m.hp));
  }
  const passes = Object.fromEntries(s.mechs.map((m) => [m.id, m.st.passes]));
  return { winner: s.winner ?? null, draw: !!s.draw || !s.winner, rounds: s.round - 1, out, played, minHp, startHp, idle, landed, groups, passes, state: s };
}
