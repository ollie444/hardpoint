// Headless AI-vs-AI matches: balance numbers (card usage, how mechs go out, match length, win rates per build),
// AI timing, and a hunt for 0 AP loops.
//
// Usage: npm run sim -- [matches=40] [pilots=4] [difficulty=veteran] [mode=cards|classic] [builds=basic] [venue=pit]
//   builds: basic (everyone stock), prebuilt (the 8 prebuilt mechs), examples (the career doc's builds),
//           all (both), or a comma list of build ids.
// With builds, every match seats different builds (no mirrors) and win rates are reported per build.

import {
  newMatch,
  resolveRound,
  applyPlanning,
  PREBUILTS,
  EXAMPLE_BUILDS,
  VENUES,
  type Plan,
  type MatchState,
  type GameMode,
  type Loadout,
  type Prebuilt,
} from "../src/engine";
import { choosePlanWithMoves, playInstants, PERSONALITIES, type Difficulty, type Personality } from "../src/ai/ai";
import { FRAMES, type CardId, type EmptyRule, type RecalRule } from "../src/engine";

// Balance experiments without editing the catalogue: TWEAK='{"frames":{"rampart":{"structure":5}},"decks":{"gatehouse":[["fortify",2],["swipe",3]]}}'
if (process.env.TWEAK) {
  const t = JSON.parse(process.env.TWEAK) as { frames?: Record<string, Record<string, number>>; decks?: Record<string, [CardId, number][]> };
  for (const [id, o] of Object.entries(t.frames ?? {})) Object.assign(FRAMES[id], o);
  for (const [id, deck] of Object.entries(t.decks ?? {})) {
    const p = [...PREBUILTS, ...EXAMPLE_BUILDS].find((x) => x.id === id)!;
    p.loadout = { ...p.loadout, deck: deck.flatMap(([c, n]) => Array<CardId>(n).fill(c)) };
  }
  console.log("tweak:", process.env.TWEAK);
}

const matches = Number(process.argv[2] ?? 40);
const pilots = Number(process.argv[3] ?? 4);
const difficulty = (process.argv[4] ?? "veteran") as Difficulty;
const mode = (process.argv[5] ?? "cards") as GameMode;
const buildArg = process.argv[6] ?? "basic";
const venueArg = process.argv[7] ?? "pit";

const pool: Prebuilt[] =
  buildArg === "basic"
    ? []
    : buildArg === "prebuilt"
      ? PREBUILTS
      : buildArg === "examples"
        ? EXAMPLE_BUILDS
        : buildArg === "all"
          ? [...PREBUILTS, ...EXAMPLE_BUILDS]
          : [...PREBUILTS, ...EXAMPLE_BUILDS].filter((p) => buildArg.split(",").includes(p.id));
if (buildArg !== "basic" && pool.length < pilots) throw new Error(`need at least ${pilots} builds, got ${pool.length}`);

const usage: Record<string, number> = {};
/** LURCH: the cards flipped to play it. */
const lurched: Record<string, number> = {};
const causes = { destroyed: 0, ringout: 0 };
const rounds: number[] = [];
const wins: Record<string, number> = {};
const seats: Record<string, number> = {};
const pairWins: Record<string, Record<string, number>> = {};
const pairGames: Record<string, Record<string, number>> = {};
let draws = 0, aiMs = 0, aiCalls = 0, maxHand = 0, maxInstants = 0, freeCards = 0;

for (let g = 0; g < matches; g++) {
  const ids = Array.from({ length: pilots }, (_, i) => `p${i}`);
  const venue = venueArg === "random" ? Object.keys(VENUES)[g % Object.keys(VENUES).length] : venueArg;
  // every build meets every other in turn; no two seats share a build
  const builds: Record<string, Prebuilt | undefined> = {};
  if (pool.length) {
    const order = [...pool.keys()];
    const a = g % pool.length, step = 1 + (Math.floor(g / pool.length) % (pool.length - 1));
    ids.forEach((id, i) => (builds[id] = pool[order[(a + i * step) % pool.length]]));
    if (new Set(Object.values(builds)).size < pilots) ids.forEach((id, i) => (builds[id] = pool[(a + i) % pool.length]));
  }
  const persona: Record<string, Personality> = Object.fromEntries(
    ids.map((id, i) => [id, builds[id]?.personality ?? PERSONALITIES[(i + g) % PERSONALITIES.length]]),
  );
  const loadouts: Record<string, Loadout> = {};
  for (const id of ids) if (builds[id]) loadouts[id] = builds[id]!.loadout;
  for (const id of ids) seats[label(id)] = (seats[label(id)] ?? 0) + 1;
  let s: MatchState = newMatch(ids, 1000 + g, {}, mode, { loadouts, venue, radius: process.env.RADIUS ? Number(process.env.RADIUS) : undefined, lurch: process.env.LURCH === "1", empty: (process.env.EMPTY as EmptyRule) || "refill", roundDraw: process.env.ROUNDDRAW === "0" ? 0 : 1, recalRule: (process.env.RECAL as RecalRule) || "both" });
  while (!s.over && s.round < 20) {
    const plans: Record<string, Plan> = {};
    for (const m of s.mechs)
      if (m.alive) {
        const t0 = performance.now();
        freeCards += playInstants(s, m.id, (mv) => applyPlanning(s, m.id, mv)).length;
        maxInstants = Math.max(maxInstants, m.priv.instants.length);
        maxHand = Math.max(maxHand, m.cards?.hand.length ?? 0);
        plans[m.id] = choosePlanWithMoves(s, m.id, { difficulty, personality: persona[m.id], seed: g * 1000 + s.round * 10 + Number(m.id.slice(1)) }, (mv) => applyPlanning(s, m.id, mv));
        aiMs += performance.now() - t0;
        aiCalls++;
        for (const a of plans[m.id]) {
          const k = a.recal ? "RECALIBRATE" : a.kind;
          usage[k] = (usage[k] ?? 0) + 1;
          if (a.kind === "lurch" && a.of) lurched[a.of] = (lurched[a.of] ?? 0) + 1;
        }
        for (const c of m.priv.instants) usage[c] = (usage[c] ?? 0) + 1;
      }
    const r = resolveRound(s, plans);
    for (const e of r.events) if (e.t === "elim") for (const x of e.elims) causes[x.cause]++;
    s = r.after;
  }
  rounds.push(s.round - 1);
  if (s.draw) draws++;
  else if (s.winner) wins[label(s.winner)] = (wins[label(s.winner)] ?? 0) + 1;
  if (pilots === 2 && pool.length) {
    const [x, y] = ids.map(label);
    for (const [p, q] of [[x, y], [y, x]]) {
      (pairGames[p] ??= {})[q] = (pairGames[p][q] ?? 0) + 1;
      if (s.winner && label(s.winner) === p) (pairWins[p] ??= {})[q] = ((pairWins[p] ??= {})[q] ?? 0) + 1;
    }
  }

  function label(id: string): string {
    return builds[id]?.id ?? persona[id] ?? id;
  }
}

const total = Object.values(usage).reduce((a, b) => a + b, 0);
console.log(`${matches} matches, ${pilots} pilots, ${difficulty}, ${mode}, builds=${buildArg}, venue=${venueArg}`);
console.log(
  "card usage:",
  Object.fromEntries(Object.entries(usage).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, `${((100 * v) / total).toFixed(1)}%`])),
  "\nLURCH flipped from:",
  Object.fromEntries(Object.entries(lurched).sort((a, b) => b[1] - a[1])),
);
console.log("eliminations:", causes);
console.log("rounds: avg", (rounds.reduce((a, b) => a + b, 0) / rounds.length).toFixed(2), "min", Math.min(...rounds), "max", Math.max(...rounds));
console.log("draws:", draws);
console.log("win rate per build (share of matches it was seated in):");
for (const [k, n] of Object.entries(seats).sort((a, b) => (wins[b[0]] ?? 0) / b[1] - (wins[a[0]] ?? 0) / a[1]))
  console.log(`  ${k.padEnd(12)} ${(((wins[k] ?? 0) / n) * 100).toFixed(0).padStart(3)}%  (${wins[k] ?? 0}/${n})`);
if (Object.keys(pairGames).length) {
  console.log("duel win rates (row beats column):");
  const keys = Object.keys(pairGames).sort();
  console.log("              " + keys.map((k) => k.slice(0, 7).padStart(8)).join(""));
  for (const p of keys)
    console.log(
      `  ${p.padEnd(12)}` +
        keys.map((q) => (pairGames[p][q] ? `${Math.round((100 * (pairWins[p]?.[q] ?? 0)) / pairGames[p][q])}%`.padStart(8) : "       -")).join(""),
    );
}
console.log(`0 AP loop hunt: most cards in a hand ${maxHand}, most 0 AP cards in a round ${maxInstants}, instants played ${freeCards}`);
console.log(`AI: ${(aiMs / aiCalls).toFixed(1)} ms per plan`);
