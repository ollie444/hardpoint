// The AI lab: AI variants (tools/ailab/variants.ts) play each other in parallel, on worker threads, until the
// result is clear or the game budget runs out. Every seed is played twice with the sides swapped, so builds,
// seats and spawns cancel out. Results are appended to docs/ai-lab/runs.jsonl.
//
// Usage: npm run ailab -- match <A> <B> [pilots=2] [games=200]     A against B
//        npm run ailab -- gauntlet <A> <B,C,...> [pilots=2] [games=120] A against each of the others
//        npm run ailab -- list                                    the variants
// Env:   WORKERS=n (default: cores), MIN=n games before stopping early (default 60, and only once the 99% interval
//        clears 50%), SEED=n, BUILDS=mirror|mixed,
//        VENUE=id|random, RADIUS=n, TAG=text (stored with the run), QUIET=1, AILAB_OUT=dir/ (where runs.jsonl goes),
//        RULES=old (no LURCH, an empty hand refills: the rules before Dec 2026), ONLY=build,build (play just these builds), CAREER=league|all (rival builds from the career's generator
//        instead of the prebuilts: 3 per maker per league; ONLY then takes ids such as prime-redledger-0).
//
// Duels seat both pilots in the same build (mirror, the default) so only the AI differs. Brawls of 4 seat two
// pilots on each side, in four different builds, and score first place.

import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { appendFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { newMatch, resolveRound, applyPlanning, PREBUILTS, EXAMPLE_BUILDS, VENUE_ORDER, LEAGUE_ORDER, MAKER_ORDER, mulberry32, type Plan, type MatchState, type MatchExtras, type Loadout, type League } from "../src/engine";
import { choosePlan, playInstants, type Personality } from "../src/ai/ai";
import { makeBuild, PERSONA_OF } from "../src/career/career";
import { VARIANTS } from "./ailab/variants";

/** CAREER=pit|regional|national|crucible|all: instead of the prebuilts, play rival builds from the career's own
 *  generator (3 per maker per league, fixed), with their maker's personality. */
function careerBuilds(which: string): { id: string; personality: Personality; loadout: Loadout }[] {
  const leagues = which === "all" ? LEAGUE_ORDER : [which as League];
  if (leagues.some((l) => !LEAGUE_ORDER.includes(l))) throw new Error(`no league "${which}"`);
  const rand = mulberry32(0xca7ee2);
  const out: { id: string; personality: Personality; loadout: Loadout }[] = [];
  for (const league of leagues)
    for (const maker of MAKER_ORDER)
      if (maker !== "circuit")
        for (let k = 0; k < 3; k++) out.push({ id: `${league}-${maker}-${k}`, personality: PERSONA_OF[maker], loadout: makeBuild(rand, league, maker) });
  return out;
}

const BUILDS: { id: string; personality?: Personality; loadout: Loadout }[] = process.env.CAREER ? careerBuilds(process.env.CAREER) : [...PREBUILTS, ...EXAMPLE_BUILDS];
/** ONLY=engine,clockwork: play just these builds. */
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean).map((id) => {
  const i = BUILDS.findIndex((b) => b.id === id);
  if (i < 0) throw new Error(`no build "${id}"`);
  return i;
});

/** The card rules rooms play by default (RULES=old: the ones the lab's rounds up to 30 were played under). */
const RULES: MatchExtras = process.env.RULES === "old" ? {} : { lurch: true, empty: "none" };

interface Game {
  seed: number;
  pilots: number;
  /** Variant per seat. */
  sides: string[];
  /** Build index per seat. */
  builds: number[];
  venue: string;
  radius?: number;
}

interface Result {
  seed: number;
  sides: string[];
  /** Build id per seat. */
  builds: string[];
  /** First place's seat, or -1 for a draw. */
  winner: number;
  /** Finishing place per seat (1 = won). */
  place: number[];
  rounds: number;
  /** Per seat: went out to the cull, shoved off, destroyed. */
  culled: boolean[];
  shoved: boolean[];
  destroyed: boolean[];
  /** Per seat: Instants played, damage dealt to rivals. */
  instants: number[];
  dealt: number[];
  ms: number;
}

function play(g: Game): Result {
  const t0 = performance.now();
  const ids = g.sides.map((_, i) => `s${i}`);
  const loadouts: Record<string, Loadout> = {};
  ids.forEach((id, i) => (loadouts[id] = BUILDS[g.builds[i]].loadout));
  let s: MatchState = newMatch(ids, g.seed, {}, "cards", { loadouts, venue: g.venue, radius: g.radius, ...RULES });
  const culled = ids.map(() => false), shoved = ids.map(() => false), destroyed = ids.map(() => false);
  const instants = ids.map(() => 0), dealt = ids.map(() => 0);
  const outRound: number[] = ids.map(() => Infinity);
  let prev: MatchState | undefined;
  while (!s.over && s.round <= 20) {
    const plans: Record<string, Plan> = {};
    s.mechs.forEach((m, i) => {
      if (!m.alive) return;
      const v = VARIANTS[g.sides[i]];
      if (!v.noInstants) instants[i] += playInstants(s, m.id, (mv) => applyPlanning(s, m.id, mv), v.instants).length;
      const persona: Personality | undefined = v.plain ? undefined : BUILDS[g.builds[i]].personality;
      const weights = { ...v.weights, ...(persona ? v.persona?.[persona] : undefined) };
      plans[m.id] = choosePlan(s, m.id, { difficulty: v.difficulty, personality: persona, seed: g.seed * 131 + s.round * 7 + i, weights, profile: v.profile, prev });
    });
    const r = resolveRound(s, plans);
    for (const e of r.events) {
      if (e.t === "cull") for (const id of e.fell) culled[ids.indexOf(id)] = true;
      if (e.t === "elim")
        for (const x of e.elims) {
          const i = ids.indexOf(x.id);
          outRound[i] = s.round;
          if (x.cause === "destroyed") destroyed[i] = true;
          else if (!culled[i]) shoved[i] = true;
        }
    }
    for (const m of r.after.mechs) {
      const before = s.mechs.find((x) => x.id === m.id)!;
      const lost = Math.max(0, before.hp - m.hp);
      if (!lost) continue;
      // credit damage to the rivals: shared out, as a hit's source isn't tracked here
      const others = ids.filter((id) => id !== m.id && s.mechs.find((x) => x.id === id)!.alive);
      for (const o of others) dealt[ids.indexOf(o)] += lost / others.length;
    }
    prev = s;
    s = r.after;
  }
  const winner = s.winner ? ids.indexOf(s.winner) : -1;
  // places: the winner first, then by how late they went out, then Structure
  const order = ids
    .map((id, i) => ({ i, alive: s.mechs[i].alive, out: outRound[i], hp: s.mechs[i].hp }))
    .sort((a, b) => (a.i === winner ? -1 : b.i === winner ? 1 : 0) || Number(b.alive) - Number(a.alive) || b.out - a.out || b.hp - a.hp);
  const place = ids.map(() => 0);
  order.forEach((o, k) => (place[o.i] = k + 1));
  return { seed: g.seed, sides: g.sides, builds: g.builds.map((b) => BUILDS[b].id), winner, place, rounds: s.round - 1, culled, shoved, destroyed, instants, dealt, ms: performance.now() - t0 };
}

// ------------------------------------------------------------------------------------------------ worker

// (started at the bottom of the file, once every class is defined)

// ------------------------------------------------------------------------------------------------ main

/** The Wilson interval for a share p of n games: 95% by default; early stopping uses 99%, because checking after
 *  every pair would otherwise call too many coin flips. */
function wilson(p: number, n: number, z = 1.96): [number, number] {
  if (!n) return [0, 1];
  const d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
}

function gamesFor(a: string, b: string, pilots: number, pairs: number, seed0: number): Game[] {
  const out: Game[] = [];
  const mirror = (process.env.BUILDS ?? (pilots === 2 ? "mirror" : "mixed")) === "mirror";
  const radius = process.env.RADIUS ? Number(process.env.RADIUS) : undefined;
  for (let k = 0; k < pairs; k++) {
    const seed = seed0 + k;
    const venue = !process.env.VENUE || process.env.VENUE === "random" ? VENUE_ORDER[k % VENUE_ORDER.length] : process.env.VENUE;
    const pool = ONLY.length ? ONLY : BUILDS.map((_, i) => i);
    // step through the builds by a stride that shares no factor with their count, so every build comes up
    const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
    const stride = [7, 11, 13, 17, 19, 23, 29, 31].find((p) => gcd(p, pool.length) === 1) ?? 1;
    const b0 = pool[(k * stride) % pool.length];
    const builds = Array.from({ length: pilots }, (_, i) => (mirror ? b0 : pool[(pool.indexOf(b0) + i * 3) % pool.length]));
    const sides = Array.from({ length: pilots }, (_, i) => (i % 2 === 0 ? a : b));
    const swapped = sides.map((x) => (x === a ? b : a));
    out.push({ seed, pilots, sides, builds, venue, radius }, { seed, pilots, sides: swapped, builds, venue, radius });
  }
  return out;
}

interface Tally {
  a: string;
  b: string;
  pilots: number;
  games: number;
  aWins: number;
  bWins: number;
  draws: number;
  rounds: number;
  aPlace: number;
  bPlace: number;
  aCulled: number;
  bCulled: number;
  aShoved: number;
  bShoved: number;
  aDealt: number;
  bDealt: number;
  aInstants: number;
  bInstants: number;
  ms: number;
  /** Duels: A's points (win 1, draw 0.5) and games per build. */
  byBuild: Record<string, [number, number]>;
}

async function runMatch(a: string, b: string, pilots: number, budget: number, pool: Pool): Promise<Tally> {
  const min = Number(process.env.MIN ?? 60);
  const seed0 = Number(process.env.SEED ?? 1) * 100000;
  const games = gamesFor(a, b, pilots, Math.ceil(budget / 2), seed0);
  const t: Tally = { a, b, pilots, games: 0, aWins: 0, bWins: 0, draws: 0, rounds: 0, aPlace: 0, bPlace: 0, aCulled: 0, bCulled: 0, aShoved: 0, bShoved: 0, aDealt: 0, bDealt: 0, aInstants: 0, bInstants: 0, ms: 0, byBuild: {} };
  const share = () => (t.aWins + t.draws / 2) / Math.max(1, t.aWins + t.bWins + t.draws);
  const t0 = performance.now();
  // a pair's two games both finish before the result is checked, so stopping never splits a pair
  const pending = new Map<number, Result[]>();
  let stop = false;
  await pool.run(games, (r) => {
    const list = pending.get(r.seed) ?? [];
    list.push(r);
    pending.set(r.seed, list);
    if (list.length < 2) return stop;
    pending.delete(r.seed);
    for (const x of list) {
      t.games++;
      if (pilots === 2) {
        // career builds are reported by maker (league-maker-k)
        const bb = (t.byBuild[process.env.CAREER ? x.builds[0].split("-")[1] : x.builds[0]] ??= [0, 0]);
        bb[1]++;
        bb[0] += x.winner < 0 ? 0.5 : x.sides[x.winner] === a ? 1 : 0;
      }
      t.rounds += x.rounds;
      if (x.winner < 0) t.draws++;
      else if (x.sides[x.winner] === a) t.aWins++;
      else t.bWins++;
      const tt = t as unknown as Record<string, number>;
      x.sides.forEach((v, i) => {
        const side = v === a ? "a" : "b";
        const per = 1 / (pilots / 2);
        tt[`${side}Place`] += x.place[i] * per;
        tt[`${side}Culled`] += x.culled[i] ? per : 0;
        tt[`${side}Shoved`] += x.shoved[i] ? per : 0;
        tt[`${side}Dealt`] += x.dealt[i] * per;
        tt[`${side}Instants`] += x.instants[i] * per;
      });
    }
    const n = t.aWins + t.bWins + t.draws;
    const [lo, hi] = wilson(share(), n, 2.576);
    if (n >= min && (lo > 0.5 || hi < 0.5)) stop = true;
    if (!process.env.QUIET && t.games % 20 === 0) process.stdout.write(`  ${a} vs ${b}: ${t.games} games, ${a} ${(share() * 100).toFixed(0)}%\r`);
    return stop;
  });
  t.ms = performance.now() - t0;
  return t;
}

function report(t: Tally): string {
  const n = Math.max(1, t.aWins + t.bWins + t.draws);
  const p = (t.aWins + t.draws / 2) / n;
  const [lo, hi] = wilson(p, n);
  const g = Math.max(1, t.games);
  const verdict = lo > 0.5 ? `${t.a} better` : hi < 0.5 ? `${t.b} better` : "no clear difference";
  const f = (x: number) => (x / g).toFixed(2);
  return [
    `${t.a} vs ${t.b} (${t.pilots} pilots): ${t.games} games in ${(t.ms / 1000).toFixed(0)}s`,
    `  ${t.a} ${(p * 100).toFixed(1)}% [${(lo * 100).toFixed(0)}-${(hi * 100).toFixed(0)}]  wins ${t.aWins}-${t.bWins}, ${t.draws} draws: ${verdict}`,
    ...(Object.keys(t.byBuild).length
      ? [
          `  by build (${t.a}'s share): ` + Object.entries(t.byBuild).sort((x, y) => y[1][0] / y[1][1] - x[1][0] / x[1][1]).map(([b, [w, n]]) => `${b} ${Math.round((100 * w) / n)}`).join(" "),
          `  by personality: ` + Object.entries(byPersona(t.byBuild)).map(([p, [w, n]]) => `${p} ${Math.round((100 * w) / n)}% of ${n}`).join("  "),
        ]
      : []),
    `  rounds ${(t.rounds / g).toFixed(2)}; place ${f(t.aPlace)} vs ${f(t.bPlace)}; culled ${f(t.aCulled)} vs ${f(t.bCulled)}; shoved off ${f(t.aShoved)} vs ${f(t.bShoved)}; dealt ${f(t.aDealt)} vs ${f(t.bDealt)}; instants ${f(t.aInstants)} vs ${f(t.bInstants)}`,
  ].join("\n");
}

function byPersona(byBuild: Record<string, [number, number]>): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const [b, [w, n]] of Object.entries(byBuild)) {
    const p = (process.env.CAREER ? PERSONA_OF[b] : BUILDS.find((x) => x.id === b)?.personality) ?? "?";
    const o = (out[p] ??= [0, 0]);
    o[0] += w;
    o[1] += n;
  }
  return out;
}

function store(t: Tally): void {
  const dir = process.env.AILAB_OUT ?? fileURLToPath(new URL("../docs/ai-lab/", import.meta.url));
  mkdirSync(dir, { recursive: true });
  const n = Math.max(1, t.aWins + t.bWins + t.draws);
  const p = (t.aWins + t.draws / 2) / n;
  const [lo, hi] = wilson(p, n);
  const row = {
    at: new Date().toISOString(),
    tag: process.env.TAG ?? "",
    seed: Number(process.env.SEED ?? 1),
    builds: process.env.BUILDS ?? (t.pilots === 2 ? "mirror" : "mixed"),
    radius: process.env.RADIUS ? Number(process.env.RADIUS) : "default",
    ...(process.env.CAREER ? { career: process.env.CAREER } : {}),
    ...(process.env.ONLY ? { only: process.env.ONLY } : {}),
    ...t,
    share: Number(p.toFixed(4)),
    lo: Number(lo.toFixed(4)),
    hi: Number(hi.toFixed(4)),
    variantA: VARIANTS[t.a],
    variantB: VARIANTS[t.b],
  };
  appendFileSync(dir + "runs.jsonl", JSON.stringify(row) + "\n");
}

class Pool {
  workers: Worker[] = [];
  constructor(n: number) {
    for (let i = 0; i < n; i++) this.workers.push(new Worker(fileURLToPath(import.meta.url), { workerData: { i } }));
  }
  /** Plays games on free workers, one each at a time; `done` returns true to stop handing out more. */
  run(games: Game[], done: (r: Result) => boolean): Promise<void> {
    return new Promise((resolve) => {
      let next = 0, busy = 0, stopped = false;
      const feed = (w: Worker) => {
        if (stopped || next >= games.length) {
          if (busy === 0) resolve();
          return;
        }
        busy++;
        w.postMessage(games[next++]);
      };
      for (const w of this.workers) {
        w.removeAllListeners("message");
        w.on("message", (r: Result) => {
          busy--;
          if (done(r)) stopped = true;
          feed(w);
        });
      }
      for (const w of this.workers) feed(w);
    });
  }
  close(): void {
    for (const w of this.workers) w.postMessage(null);
  }
}

async function main(): Promise<void> {
  void workerData;
  const [cmd, a, b, pilotsArg, gamesArg] = process.argv.slice(2);
  if (!cmd || cmd === "list") {
    for (const [id, v] of Object.entries(VARIANTS)) console.log(`${id.padEnd(10)} ${v.difficulty.padEnd(8)} ${v.note}`);
    return;
  }
  const pilots = Number(pilotsArg ?? 2);
  const budget = Number(gamesArg ?? (cmd === "gauntlet" ? 120 : 200));
  const names = cmd === "gauntlet" ? b.split(",") : [b];
  for (const id of [a, ...names]) if (!VARIANTS[id]) throw new Error(`no variant "${id}" (npm run ailab -- list)`);
  const pool = new Pool(Number(process.env.WORKERS ?? availableParallelism()));
  try {
    for (const other of names) {
      const t = await runMatch(a, other, pilots, budget, pool);
      if (!process.env.QUIET) process.stdout.write(" ".repeat(60) + "\r");
      console.log(report(t));
      store(t);
    }
  } finally {
    pool.close();
  }
}

if (!isMainThread) {
  parentPort!.on("message", (g: Game | null) => {
    if (!g) process.exit(0);
    parentPort!.postMessage(play(g));
  });
} else {
  await main();
}
