// What the AI does round by round, under the rules rooms play by default: how varied its openings are, how dry it runs
// its hand, when it recalibrates and Lurches, and how often a duel is over before it starts.
//
// Usage: npx tsx tools/ailab/habits.ts [variant=veteran] [games=40] [builds=basic|prebuilt] [seed=1]
import { newMatch, resolveRound, applyPlanning, PREBUILTS, distance, isRecal, CARDS, LURCH, type Plan, type MatchState, type CardId, type Action } from "../../src/engine";
import { choosePlan, playInstants, PERSONALITIES } from "../../src/ai/ai";
import { VARIANTS } from "./variants";

const [variant = "veteran", n = "40", which = "basic", seed0 = "1"] = process.argv.slice(2);
const v = VARIANTS[variant];
if (!v) throw new Error(`no variant "${variant}"`);

const openings: Record<string, number> = {};
let games = 0, rounds = 0, turns = 0, dry = 0, dryRecal = 0, recals = 0, recalNear = 0, noStrike = 0, unspent = 0, handSum = 0;
let lurches = [0, 0], draws = 0;
const ends: number[] = [];
const how = { destroyed: 0, ringout: 0 };
const word = (a: Action) => (isRecal(a) ? "RECAL" : `${a.kind}${a.dir !== undefined ? `:${a.dir}` : ""}${a.targets ? `@${a.targets.map((t) => `${t.q},${t.r}`).join("+")}` : ""}`);

for (let g = 0; g < Number(n); g++) {
  const build = which === "basic" ? undefined : PREBUILTS[g % PREBUILTS.length].loadout;
  const seed = Number(seed0) * 1000 + g;
  let s: MatchState = newMatch(["a", "b"], seed, {}, "cards", { loadouts: build ? { a: build, b: build } : undefined, lurch: true, empty: "none" });
  games++;
  while (!s.over && s.round <= 20) {
    const plans: Record<string, Plan> = {};
    for (const [i, m] of s.mechs.entries()) {
      if (!m.alive) continue;
      const personality = PERSONALITIES[(g + i) % PERSONALITIES.length];
      playInstants(s, m.id, (mv) => applyPlanning(s, m.id, mv));
      const plan = choosePlan(s, m.id, { difficulty: v.difficulty, personality, seed: seed * 131 + s.round * 7 + i, weights: v.weights, profile: v.profile });
      plans[m.id] = plan;
      const hand = m.cards!.hand as CardId[], foe = s.mechs[1 - i];
      if (s.round === 1) {
        const k = plan.slice(0, 2).map(word).join(" | ");
        openings[`${m.id} ${k}`] = (openings[`${m.id} ${k}`] ?? 0) + 1;
      }
      turns++;
      handSum += hand.length;
      const rec = plan.some(isRecal);
      if (hand.length <= 1) (dry++, rec && dryRecal++);
      if (rec) (recals++, foe.alive && distance(m.pos, foe.pos) === 1 && recalNear++);
      else plan.slice(0, 2).forEach((a, k) => (a.kind === LURCH ? lurches[k]++ : a.kind === "idle" && unspent++));
      if (!hand.some((c) => CARDS[c]?.phase === "strike")) noStrike++;
    }
    const r = resolveRound(s, plans);
    rounds++;
    for (const e of r.events) if (e.t === "elim") for (const x of e.elims) how[x.cause === "destroyed" ? "destroyed" : "ringout"]++;
    if (r.after.over) (ends.push(s.round), r.after.draw && draws++);
    s = r.after;
  }
}
const pct = (a: number, b: number) => `${b ? Math.round((100 * a) / b) : 0}%`;
const ops = Object.entries(openings).sort((a, b) => b[1] - a[1]);
const sideTop = (side: string) => ops.filter(([k]) => k.startsWith(side))[0];
console.log(`${variant}, ${games} duels (${which}): ${(rounds / games).toFixed(1)} rounds, over in R1 ${pct(ends.filter((e) => e === 1).length, games)}, by R2 ${pct(ends.filter((e) => e <= 2).length, games)}, draws ${pct(draws, games)}, destroyed ${how.destroyed}, rung out ${how.ringout}`);
console.log(`  openings: ${ops.length} different in ${games * 2}; commonest ${sideTop("a")} / ${sideTop("b")}`);
console.log(`  hand ${(handSum / turns).toFixed(2)}; 0-1 cards ${pct(dry, turns)} of turns, recalibrating ${pct(dryRecal, dry)} of those; no attack in hand ${pct(noStrike, turns)}`);
console.log(`  recalibrates ${pct(recals, turns)} of turns, ${pct(recalNear, recals)} of them next to the rival; Lurch in action 1 ${lurches[0]}, action 2 ${lurches[1]}; actions left empty ${(unspent / turns).toFixed(2)} a turn`);
