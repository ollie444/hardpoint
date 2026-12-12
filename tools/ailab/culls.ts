// Why do AIs go out to the cull? Plays duels (one variant on both seats) and, for every pilot the cull takes,
// prints what it had going into that round: where it stood, how far the safe plates were, its move cards and the
// plan it chose. Usage: npx tsx tools/ailab/culls.ts [variant=pro] [games=120] [seed=1]
// EXTRA=step (or any card ids, comma-separated) adds those cards to every deck: a design experiment.
// CULL_DELAY=n starts the cull n rounds later.

import { newMatch, resolveRound, applyPlanning, mulberry32, PREBUILTS, EXAMPLE_BUILDS, VENUE_ORDER, type CardId, type Plan, type MatchState, type Loadout } from "../../src/engine";
import { choosePlan, playInstants } from "../../src/ai/ai";
import { setCullDelay } from "../../src/engine/resolve";
import { CARDS } from "../../src/engine/carddefs";
import { movesYou } from "../../src/engine/targets";
import { ringOf } from "../../src/engine/hex";
import { VARIANTS } from "./variants";

const BUILDS = [...PREBUILTS, ...EXAMPLE_BUILDS];
const [vid = "pro", gamesArg = "120", seedArg = "1"] = process.argv.slice(2);
const v = VARIANTS[vid];
if (!v) throw new Error(`no variant ${vid}`);
const games = Number(gamesArg);
const base = Number(seedArg) * 100000;
const EXTRA = (process.env.EXTRA ?? "").split(",").filter(Boolean);
const DELAY = Number(process.env.CULL_DELAY ?? 0);
setCullDelay(DELAY);

interface Case {
  build: string;
  round: number;
  ring: number;
  maxRing: number;
  flagged: number;
  onFlag: boolean;
  hp: number;
  hand: string[];
  moveCards: number;
  plan: string;
  /** The same pilot's two rounds before. */
  past: string[];
  endRing: number;
  /** Did the plan move the pilot at all? */
  moved: boolean;
  shoved: boolean;
}

const cases: Case[] = [];
let culls = 0, total = 0, ringouts = 0, destroyed = 0, roundsTotal = 0;
for (let k = 0; k < games; k++) {
  const b = BUILDS[(k * 7) % BUILDS.length];
  const ids = ["s0", "s1"];
  const loadouts: Record<string, Loadout> = { s0: b.loadout, s1: b.loadout };
  let s: MatchState = newMatch(ids, base + k, {}, "cards", { loadouts, venue: VENUE_ORDER[k % VENUE_ORDER.length], radius: undefined });
  // the deck rules cap a basic card at 3 copies, so extra cards go straight into the shuffled draw pile
  if (EXTRA.length) {
    const rand = mulberry32(base + k);
    for (const m of s.mechs) {
      // reshuffle the opening hand back in with the extra cards, and deal it again
      const cards = m.cards!;
      const pile = [...cards.hand, ...cards.draw, ...(EXTRA as CardId[])];
      for (let i = pile.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [pile[i], pile[j]] = [pile[j], pile[i]];
      }
      const n = cards.hand.length;
      cards.hand = pile.slice(pile.length - n);
      cards.draw = pile.slice(0, pile.length - n);
      m.deckList = [...(m.deckList ?? []), ...(EXTRA as CardId[])].sort();
    }
  }
  total++;
  const hist: Record<string, string[]> = { s0: [], s1: [] };
  while (!s.over && s.round <= 20) {
    const plans: Record<string, Plan> = {};
    s.mechs.forEach((m, i) => {
      if (!m.alive) return;
      playInstants(s, m.id, (mv) => applyPlanning(s, m.id, mv));
      const weights = { ...v.weights, ...v.persona?.[b.personality] };
      plans[m.id] = choosePlan(s, m.id, { difficulty: v.difficulty, personality: v.plain ? undefined : b.personality, seed: (base + k) * 131 + s.round * 7 + i, weights, profile: v.profile });
    });
    const before = s;
    const r = resolveRound(s, plans);
    const line = (id: string): string => {
      const m = before.mechs.find((x) => x.id === id)!;
      const hand = (m.cards?.hand ?? []).filter((c) => typeof c === "string") as string[];
      const onFlag = before.flagged.some((h) => h.q === m.pos.q && h.r === m.pos.r);
      const a = r.after.mechs.find((x) => x.id === id)!;
      const ah = (a.cards?.hand ?? []).filter((c) => typeof c === "string") as string[];
      return `r${before.round} ring ${ringOf(m.pos)}/${before.maxRing} fl ${before.flagged.length}${onFlag ? " ON" : ""} [${hand.join(" ")}] -> ${plans[id]?.map((x) => x.kind).join("+")} -> ring ${ringOf(a.pos)}/${r.after.maxRing} fl ${r.after.flagged.length} [${ah.join(" ")}]`;
    };
    for (const e of r.events) {
      if (e.t === "elim")
        for (const x of e.elims) {
          if (x.cause === "destroyed") destroyed++;
          else if (!r.events.some((c) => c.t === "cull" && c.fell.includes(x.id))) ringouts++;
        }
      if (e.t !== "cull") continue;
      for (const id of e.fell) {
        culls++;
        const m = before.mechs.find((x) => x.id === id)!;
        const after = r.after.mechs.find((x) => x.id === id)!;
        const hand = (m.cards?.hand ?? []).filter((c) => typeof c === "string") as string[];
        const moveCards = hand.filter((c) => CARDS[c as keyof typeof CARDS]?.phase === "move" || movesYou(m, { kind: c } as never)).length;
        const plan = plans[id].map((a) => a.kind).join("+");
        const moved = plans[id].some((a) => CARDS[a.kind as keyof typeof CARDS]?.phase === "move" || movesYou(m, a));
        const shovedEv = r.events.some((x) => x.t === "push" && x.moves.some((mv) => mv.id === id));
        cases.push({
          build: b.id,
          round: before.round,
          ring: ringOf(m.pos),
          maxRing: before.maxRing,
          flagged: before.flagged.length,
          onFlag: before.flagged.some((h) => h.q === m.pos.q && h.r === m.pos.r),
          hp: m.hp,
          hand,
          moveCards,
          plan,
          past: hist[id].slice(-2),
          endRing: ringOf(after.pos),
          moved,
          shoved: shovedEv,
        });
      }
    }
    for (const m of before.mechs) if (m.alive) hist[m.id].push(line(m.id));
    s = r.after;
  }
  roundsTotal += s.round - 1;
}

console.log(`${vid}${EXTRA.length ? ` (decks + ${EXTRA.join(" ")})` : ""}${DELAY ? ` (cull ${DELAY} later)` : ""}: ${culls} pilots culled in ${total} duels; ${ringouts} shoved off, ${destroyed} destroyed, ${(roundsTotal / total).toFixed(2)} rounds a duel`);
const tally = (f: (c: Case) => string) => {
  const t: Record<string, number> = {};
  for (const c of cases) t[f(c)] = (t[f(c)] ?? 0) + 1;
  return Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ");
};
console.log(`  move cards in hand: ${tally((c) => String(c.moveCards))}`);
console.log(`  stood on a flagged plate: ${tally((c) => (c.onFlag ? "yes" : "no"))}`);
console.log(`  plan moved it: ${tally((c) => (c.moved ? "yes" : "no"))}`);
console.log(`  pushed that round: ${tally((c) => (c.shoved ? "yes" : "no"))}`);
console.log(`  rings from the edge at the start: ${tally((c) => String(c.maxRing - c.ring))}`);
console.log(`  builds: ${tally((c) => c.build)}`);
for (const c of cases)
  console.log(
    `  r${c.round} ${c.build.padEnd(10)} ring ${c.ring}/${c.maxRing} flagged ${c.flagged}${c.onFlag ? " ON" : ""} hp ${c.hp} hand [${c.hand.join(" ")}] moves ${c.moveCards} -> ${c.plan} end ring ${c.endRing}${c.shoved ? " (pushed)" : ""}\n` + c.past.map((x) => `      ${x}`).join("\n"),
  );
