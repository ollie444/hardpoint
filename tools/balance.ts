// Balance: every build against every other, many times, by AI pilots of one skill. Runs in parallel shards.
//
// Usage: npm run balance -- [duel|brawl] [games=12] [skill=veteran] [builds=all] [shards=4]
//   duel:  every pair of builds plays `games` duels (seats swapped half the time), across every venue in turn.
//   brawl: `games` x builds 4-pilot brawls; every build sits in the same number, against varied company.
//   builds: prebuilt, examples, all, or a comma list of build ids.
// TWEAK='{"frames":{"rampart":{"structure":5}},"modules":{...},"decks":{"gatehouse":[["fortify",2]]}}' tries
// changes without editing the catalogue. SEED=n plays a fresh set of matches.

import { spawn } from "node:child_process";
import { PREBUILTS, EXAMPLE_BUILDS, VENUES, FRAMES, MODULES, type Prebuilt, type CardId } from "../src/engine";
import { playMatch, type Skill } from "./headless";

export function applyTweak(): void {
  if (!process.env.TWEAK) return;
  const t = JSON.parse(process.env.TWEAK) as {
    frames?: Record<string, Record<string, unknown>>;
    modules?: Record<string, Record<string, unknown>>;
    decks?: Record<string, [CardId, number][]>;
  };
  for (const [id, o] of Object.entries(t.frames ?? {})) Object.assign(FRAMES[id], o);
  for (const [id, o] of Object.entries(t.modules ?? {})) Object.assign(MODULES[id], o);
  for (const [id, deck] of Object.entries(t.decks ?? {})) {
    const p = [...PREBUILTS, ...EXAMPLE_BUILDS].find((x) => x.id === id)!;
    p.loadout = { ...p.loadout, deck: deck.flatMap(([c, n]) => Array<CardId>(n).fill(c)) };
  }
}

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const shardArg = process.argv.find((a) => a.startsWith("--shard="))?.slice(8);
const mode = (args[0] ?? "duel") as "duel" | "brawl";
const games = Number(args[1] ?? 12);
const skill = (args[2] ?? "veteran") as Skill;
const buildArg = args[3] ?? "all";
const shards = Number(args[4] ?? 4);
/** SEED=n plays a different set of matches, to check a result isn't down to the seeds. */
const SEED = Number(process.env.SEED ?? 0) * 100003;

applyTweak();
const all = [...PREBUILTS, ...EXAMPLE_BUILDS];
const pool: Prebuilt[] =
  buildArg === "prebuilt" ? PREBUILTS : buildArg === "examples" ? EXAMPLE_BUILDS : buildArg === "all" ? all : all.filter((p) => buildArg.split(",").includes(p.id));
const venues = Object.keys(VENUES);

interface Job {
  seats: string[];
  seed: number;
  venue: string;
}
const jobs: Job[] = [];
if (mode === "duel") {
  let n = 0;
  for (let i = 0; i < pool.length; i++)
    for (let j = i + 1; j < pool.length; j++)
      for (let g = 0; g < games; g++) {
        const pair = g % 2 ? [pool[j].id, pool[i].id] : [pool[i].id, pool[j].id];
        jobs.push({ seats: pair, seed: 7000 + n + SEED, venue: venues[n % venues.length] });
        n++;
      }
} else {
  const total = games * pool.length;
  for (let g = 0; g < total; g++) {
    const a = g % pool.length, step = 1 + (Math.floor(g / pool.length) % (pool.length - 1));
    let seats = [0, 1, 2, 3].map((k) => pool[(a + k * step) % pool.length].id);
    if (new Set(seats).size < 4) seats = [0, 1, 2, 3].map((k) => pool[(a + k) % pool.length].id);
    jobs.push({ seats, seed: 9000 + g + SEED, venue: venues[g % venues.length] });
  }
}

interface Result {
  seats: string[];
  winner: string | null;
  rounds: number;
  ringouts: number;
  destroyed: number;
  played: Record<string, Record<string, number>>;
  idle: Record<string, number>;
  landed: Record<string, Record<string, { hits: number; dmg: number }>>;
  reloads: Record<string, number>;
  passes: Record<string, number>;
}

if (shardArg) {
  // a worker: play our share of the jobs and print the results as JSON
  const [i, n] = shardArg.split("/").map(Number);
  const out: Result[] = [];
  jobs.forEach((job, k) => {
    if (k % n !== i) return;
    const pilots = job.seats.map((b, s) => {
      const p = pool.find((x) => x.id === b)!;
      return { id: `${b}#${s}`, loadout: p.loadout, personality: p.personality, skill };
    });
    const r = playMatch(pilots, job.seed, job.venue);
    const strip = (id: string) => id.split("#")[0];
    out.push({
      seats: job.seats,
      winner: r.winner ? strip(r.winner) : null,
      rounds: r.rounds,
      ringouts: r.out.filter((x) => x.cause === "ringout").length,
      destroyed: r.out.filter((x) => x.cause === "destroyed").length,
      played: Object.fromEntries(Object.entries(r.played).map(([k, v]) => [strip(k), v])),
      idle: Object.fromEntries(Object.entries(r.idle).map(([k, v]) => [strip(k), v])),
      landed: Object.fromEntries(Object.entries(r.landed).map(([k, v]) => [strip(k), v])),
      reloads: Object.fromEntries(Object.entries(r.reloads).map(([k, v]) => [strip(k), v])),
      passes: Object.fromEntries(Object.entries(r.passes).map(([k, v]) => [strip(k), v])),
    });
  });
  process.stdout.write(JSON.stringify(out));
} else {
  const t0 = Date.now();
  const parts = await Promise.all(
    Array.from({ length: shards }, (_, i) =>
      new Promise<Result[]>((res, rej) => {
        const ch = spawn(process.execPath, [...process.execArgv, process.argv[1], ...args, `--shard=${i}/${shards}`], { stdio: ["ignore", "pipe", "inherit"], env: process.env });
        let buf = "";
        ch.stdout.on("data", (d) => (buf += d));
        ch.on("close", (code) => (code ? rej(new Error(`shard ${i} failed`)) : res(JSON.parse(buf) as Result[])));
      }),
    ),
  );
  const results = parts.flat();
  report(results, (Date.now() - t0) / 1000);
}

function report(results: Result[], secs: number): void {
  const seats: Record<string, number> = {}, wins: Record<string, number> = {};
  const pw: Record<string, Record<string, number>> = {}, pg: Record<string, Record<string, number>> = {};
  const rounds: Record<string, number[]> = {};
  const usage: Record<string, Record<string, number>> = {};
  const idle: Record<string, number> = {};
  const reloads: Record<string, number> = {}, passes: Record<string, number> = {};
  let ring = 0, dest = 0, draws = 0;
  for (const r of results) {
    ring += r.ringouts;
    dest += r.destroyed;
    if (!r.winner) draws++;
    for (const b of r.seats) {
      seats[b] = (seats[b] ?? 0) + 1;
      (rounds[b] ??= []).push(r.rounds);
      idle[b] = (idle[b] ?? 0) + (r.idle[b] ?? 0);
      reloads[b] = (reloads[b] ?? 0) + (r.reloads?.[b] ?? 0);
      passes[b] = (passes[b] ?? 0) + (r.passes?.[b] ?? 0);
      for (const [k, v] of Object.entries(r.played[b] ?? {})) (usage[b] ??= {})[k] = ((usage[b] ??= {})[k] ?? 0) + v;
    }
    if (r.winner) wins[r.winner] = (wins[r.winner] ?? 0) + 1;
    if (r.seats.length === 2) {
      const [a, b] = r.seats;
      for (const [p, q] of [[a, b], [b, a]]) {
        (pg[p] ??= {})[q] = (pg[p][q] ?? 0) + 1;
        if (r.winner === p) (pw[p] ??= {})[q] = ((pw[p] ??= {})[q] ?? 0) + 1;
      }
    }
  }
  const par = mode === "duel" ? 50 : 25;
  console.log(`${results.length} ${mode}s, ${skill}, ${pool.length} builds, ${secs.toFixed(0)}s. Par ${par}%. ${draws} draws. Ring-outs ${ring}, destroyed ${dest}.`);
  const rows = Object.keys(seats).sort((a, b) => (wins[b] ?? 0) / seats[b] - (wins[a] ?? 0) / seats[a]);
  for (const b of rows) {
    const wr = (100 * (wins[b] ?? 0)) / seats[b];
    const avg = rounds[b].reduce((x, y) => x + y, 0) / rounds[b].length;
    const u = usage[b] ?? {};
    const tot = Object.values(u).reduce((x, y) => x + y, 0) || 1;
    const top = Object.entries(u).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, v]) => `${k} ${Math.round((100 * v) / tot)}%`).join(", ");
    const flag = Math.abs(wr - par) > (mode === "duel" ? 8 : 6) ? (wr > par ? "  HIGH" : "  LOW") : "";
    const per = (n: number) => (n / seats[b]).toFixed(1);
    console.log(`  ${b.padEnd(10)} ${wr.toFixed(0).padStart(3)}%  (${wins[b] ?? 0}/${seats[b]})  ${avg.toFixed(1)} rds  clean ${per(reloads[b] ?? 0)} pass ${per(passes[b] ?? 0)}  ${top}${flag}`);
  }
  if (mode === "duel") {
    const keys = rows;
    console.log("duel win rates (row beats column):");
    console.log("            " + keys.map((k) => k.slice(0, 6).padStart(7)).join(""));
    for (const p of keys) console.log(`  ${p.padEnd(10)}` + keys.map((q) => (pg[p]?.[q] ? `${Math.round((100 * (pw[p]?.[q] ?? 0)) / pg[p][q])}`.padStart(7) : "      -")).join(""));
  }
  // every card: how often it is played, how often it lands on a rival, and the damage it does per play
  const cards: Record<string, { played: number; hits: number; dmg: number }> = {};
  for (const r of results)
    for (const b of r.seats) {
      for (const [k, v] of Object.entries(r.played[b] ?? {})) (cards[k] ??= { played: 0, hits: 0, dmg: 0 }).played += v;
      for (const [k, v] of Object.entries(r.landed?.[b] ?? {})) {
        const c = (cards[k] ??= { played: 0, hits: 0, dmg: 0 });
        c.hits += v.hits;
        c.dmg += v.dmg;
      }
    }
  if (process.env.CARDS) {
    console.log("cards (played, hits that landed on a rival per play, damage per play):");
    for (const [k, v] of Object.entries(cards).sort((a, b) => b[1].played - a[1].played))
      if (v.hits || ["haymaker", "railshot", "mortar", "grab", "allin", "ram", "missile", "swipe", "jab", "potshot", "furnace", "bite", "salvo", "cleave", "quake", "siege", "cluster", "scrapburst", "harpoon"].includes(k))
        console.log(`  ${k.padEnd(11)} ${String(v.played).padStart(5)}  ${(v.hits / Math.max(1, v.played)).toFixed(2)}  ${(v.dmg / Math.max(1, v.played)).toFixed(2)}`);
  }
  const spread = rows.map((b) => (100 * (wins[b] ?? 0)) / seats[b]);
  console.log(`spread: ${Math.min(...spread).toFixed(0)}% - ${Math.max(...spread).toFixed(0)}%`);
}
