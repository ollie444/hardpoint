// Headless AI-vs-AI matches: balance numbers (move usage, how mechs go out, match length) and AI timing.
// Usage: npm run sim -- [matches=40] [pilots=4] [difficulty=veteran] [mode=cards|classic]

import { newMatch, resolveRound, type Plan, type MatchState, type GameMode, MOVE_ORDER } from "../src/engine";
import { choosePlan, PERSONALITIES, type Difficulty } from "../src/ai/ai";

const matches = Number(process.argv[2] ?? 40);
const pilots = Number(process.argv[3] ?? 4);
const difficulty = (process.argv[4] ?? "veteran") as Difficulty;
const mode = (process.argv[5] ?? "cards") as GameMode;

const usage: Record<string, number> = Object.fromEntries([...MOVE_ORDER, "idle"].map((m) => [m, 0]));
const causes = { destroyed: 0, ringout: 0 };
const rounds: number[] = [];
const winsByPersona: Record<string, number> = {};
let draws = 0, aiMs = 0, aiCalls = 0;

for (let g = 0; g < matches; g++) {
  const ids = Array.from({ length: pilots }, (_, i) => `p${i}`);
  const persona = Object.fromEntries(ids.map((id, i) => [id, PERSONALITIES[(i + g) % PERSONALITIES.length]]));
  let s: MatchState = newMatch(ids, 1000 + g, {}, mode);
  while (!s.over && s.round < 20) {
    const plans: Record<string, Plan> = {};
    for (const m of s.mechs)
      if (m.alive) {
        const t0 = performance.now();
        plans[m.id] = choosePlan(s, m.id, { difficulty, personality: persona[m.id], seed: g * 1000 + s.round * 10 + Number(m.id.slice(1)) });
        aiMs += performance.now() - t0;
        aiCalls++;
        for (const a of plans[m.id]) usage[a.kind]++;
      }
    const r = resolveRound(s, plans);
    for (const e of r.events) if (e.t === "elim") for (const x of e.elims) causes[x.cause]++;
    s = r.after;
  }
  rounds.push(s.round - 1);
  if (s.draw) draws++;
  else if (s.winner) winsByPersona[persona[s.winner]] = (winsByPersona[persona[s.winner]] ?? 0) + 1;
}

const total = Object.values(usage).reduce((a, b) => a + b, 0);
console.log(`${matches} matches, ${pilots} pilots, ${difficulty}`);
console.log("move usage:", Object.fromEntries(Object.entries(usage).map(([k, v]) => [k, `${((100 * v) / total).toFixed(1)}%`])));
console.log("eliminations:", causes);
console.log("rounds: avg", (rounds.reduce((a, b) => a + b, 0) / rounds.length).toFixed(2), "min", Math.min(...rounds), "max", Math.max(...rounds));
console.log("wins by personality:", winsByPersona, "draws:", draws);
console.log(`AI: ${(aiMs / aiCalls).toFixed(1)} ms per plan`);
