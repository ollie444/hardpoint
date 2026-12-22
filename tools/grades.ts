// How often a mech like yours wins each fight on the board, for tuning the SOFT / EVEN / TOUGH labels (winChance in
// career.ts). Plays random mechs a career could own against fights a board could offer, all by the AI, then
// compares what the labels promised with what happened, and fits the weights again.
//
//   npx tsx tools/grades.ts 2400 4 [out.json]     play 2400 fights over 4 processes, then report
//   npx tsx tools/grades.ts report out.json       report again on fights already played

import { spawn } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  newCareer, frameOf, loadoutOf, buyModule, equip, upgradeStat, statUpgradeCost, addSlot, slotsLeft, energyOf, energyUsed, allowedFor, minDeckFor, shopModules,
  upgradeModule, refreshBoard, mechPower, chanceOf, gradeOf, type Career,
} from "../src/career/career";
import { MODULES, CARDS, moduleEnergy, hardpointsOf, fits, fixDeck, copiesAllowed, isInstant, kitOf, kitStructure, mulberry32, MAKER_ORDER, BASIC_CARDS, LEAGUE_ORDER, FRAMES, type CardId, type League, type Loadout } from "../src/engine";
import type { Difficulty } from "../src/ai/ai";
import { playMatch } from "./headless";

/** What a mech in each league has had spent on it, from arriving to facing the champion. */
const SPENT: Record<League, [number, number]> = { pit: [0, 1500], regional: [1000, 5000], national: [3500, 12000], crucible: [8000, 24000] };

/** What there is to know about a mech before a fight. */
interface MechFacts {
  hp: number;
  /** Fitted parts of each tier, and how many of them are Mk II. */
  tiers: [number, number, number];
  mk2: number;
  energy: number;
  frame: number;
  deck: number;
  maker: string;
  /** What the career's own yardstick makes of it. */
  power: number;
}

const mechFacts = (l: Loadout, pilot?: Difficulty): MechFacts => {
  const parts = l.slots.filter((e) => e !== null);
  const at = (t: number) => parts.filter((e) => MODULES[e.module].tier === t).length;
  return {
    hp: kitStructure(kitOf(l), l.damaged ?? 0), tiers: [at(1), at(2), at(3)], mk2: parts.filter((e) => e.mk >= 2).length,
    energy: parts.reduce((n, e) => n + moduleEnergy(MODULES[e.module], e.mk), 0), frame: FRAMES[l.frame].tier, deck: l.deck.length, maker: FRAMES[l.frame].maker,
    power: mechPower(l, pilot),
  };
};

interface Row {
  league: League;
  me: MechFacts;
  rivals: (MechFacts & { pilot: Difficulty })[];
  won: boolean;
  draw: boolean;
}

/** A mech somebody could have at this point in a career: a share of the money on Structure, the rest on parts from a maker or two. */
function randomMech(league: League, rand: () => number, seed: number): Career {
  const c = newCareer(1, "X", 0, seed, false);
  const [lo, hi] = SPENT[league];
  c.league = league;
  c.credits = lo + rand() * (hi - lo);
  for (const m of [...MAKER_ORDER, "circuit"]) c.rep[m] = league === "pit" ? 0 : league === "regional" ? 100 : 500;
  const f = frameOf(c)!;
  const up = (stat: "energy" | "hp", keep = 0) => c.credits - statUpgradeCost(f, stat)! >= keep && !upgradeStat(c, f.uid, stat);
  const keep = c.credits * (1 - rand() * 0.7);
  while (up("hp", keep));
  const makers = [...MAKER_ORDER].sort(() => rand() - 0.5).slice(0, rand() < 0.6 ? 1 : 2);
  const pool = Object.values(MODULES).filter((m) => makers.includes(m.maker as never) || m.maker === "circuit");
  const wanted = pool.map((m) => ({ m, k: rand() + (m.maker === "circuit" ? 0.5 : 0) + (rand() < 0.5 ? -0.15 * m.tier : 0) })).sort((a, b) => a.k - b.k).map((x) => x.m);
  const most = 1 + Math.floor(rand() * 7);
  let fitted = 0;
  for (const def of wanted) {
    if (fitted >= most) break;
    if (shopModules(c).find((i) => i.id === def.id)!.locked) continue;
    // a dry run first: the part, and the energy and the hardpoint it needs
    const t = structuredClone(c), tf = frameOf(t)!;
    if (buyModule(t, def.id)) continue;
    const uid = t.modules.at(-1)!.uid;
    if (rand() < 0.3) upgradeModule(t, uid);
    const mk = t.modules.at(-1)!.mk;
    let ok = true;
    while (ok && energyUsed(t, tf) + moduleEnergy(def, mk) > energyOf(tf)) ok = !upgradeStat(t, tf.uid, "energy");
    if (!ok) continue;
    const seat = () => hardpointsOf(tf).findIndex((h, i) => tf.slots[i] === null && fits(def, h));
    if (seat() < 0) {
      const h = slotsLeft(tf).find((x) => fits(def, x));
      if (!h || addSlot(t, tf.uid, h)) continue;
    }
    if (equip(t, tf.uid, seat(), uid)) continue;
    c.credits = t.credits;
    c.modules = t.modules;
    c.nextUid = t.nextUid;
    Object.assign(f, tf);
    fitted++;
  }
  while (up("hp"));
  // the parts' cards, then stock cards to round them out
  const allowed = allowedFor(c), deck: CardId[] = [];
  for (const card of allowed) if (!BASIC_CARDS.includes(card)) for (let k = 0; k < Math.min(copiesAllowed(card), isInstant(card) || CARDS[card].cat === "defend" ? 1 : CARDS[card].ap[0] >= 2 ? 2 : 3); k++) deck.push(card);
  const count = (phase: string) => deck.filter((x) => CARDS[x].phase === phase).length;
  for (let k = count("move"); k < 3; k++) deck.push("step");
  for (let k = count("strike"); k < 4; k++) deck.push(k % 2 ? "potshot" : "jab");
  for (const x of ["jab", "step", "potshot", "guard", "jab", "step", "potshot"]) if (deck.length < minDeckFor(c) && deck.filter((y) => y === x).length < 4) deck.push(x);
  f.deck = fixDeck(deck, allowed, minDeckFor(c));
  return c;
}

function playShard(shard: number, shards: number, n: number, out: string): void {
  const rows: Row[] = [];
  const styles = ["brawler", "sniper", "cautious", "edgehunter"] as const;
  for (let k = shard; k < n; k += shards) {
    const rand = mulberry32(1000 + k * 7919);
    const league = LEAGUE_ORDER[Math.floor(rand() * LEAGUE_ORDER.length)];
    const c = randomMech(league, rand, 1 + k);
    c.board = [];
    c.stats.fights = 1;
    refreshBoard(c);
    const open = c.board.filter((f) => f.kind === "duel" || f.kind === "brawl" || f.kind === "contract");
    const f = open[Math.floor(rand() * open.length)];
    const st = playMatch(
      [
        { id: "you", loadout: loadoutOf(c), personality: styles[Math.floor(rand() * 4)], skill: "veteran" },
        ...f.rivals.map((r, i) => ({ id: `r${i}`, loadout: r.loadout, personality: r.personality, skill: r.difficulty })),
      ],
      k * 31 + 7, f.venue, 25, true,
    );
    rows.push({ league, me: mechFacts(loadoutOf(c)), rivals: f.rivals.map((r) => ({ ...mechFacts(r.loadout, r.difficulty), pilot: r.difficulty })), won: st.winner === "you", draw: st.draw });
    if (rows.length % 10 === 0) writeFileSync(out, JSON.stringify(rows));
  }
  writeFileSync(out, JSON.stringify(rows));
}

// ================================================================================================ the report

const NAMES = ["structure (per ln)", "each part's tier", "rookie pilot", "ace pilot"];
const features = (m: MechFacts & { pilot?: Difficulty }): number[] => [Math.log(m.hp), m.tiers.reduce((n, k, i) => n + k * (i + 1), 0), Number(m.pilot === "rookie"), Number(m.pilot === "ace")];

const chances = (w: number[], x: number[][]): number[] => {
  const s = x.map((v) => v.reduce((n, k, i) => n + k * w[i], 0)), top = Math.max(...s), e = s.map((k) => Math.exp(k - top)), sum = e.reduce((a, b) => a + b, 0);
  return e.map((k) => k / sum);
};

/** Solves a small symmetric system by elimination. */
function solve(a: number[][], b: number[]): number[] {
  const m = a.map((r, i) => [...r, b[i]]), n = b.length;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const k = m[j][i] / m[i][i];
      for (let c = i; c <= n; c++) m[j][c] -= k * m[i][c];
    }
  return m.map((r, i) => r[n] / r[i]);
}

/** Every pilot's share of the power in the fight is their chance: the weights that make the results likeliest. */
function fitWeights(rows: Row[]): number[] {
  const X = rows.map((r) => [features(r.me), ...r.rivals.map(features)]), n = NAMES.length, ridge = 0.5;
  let w = Array<number>(n).fill(0);
  for (let it = 0; it < 40; it++) {
    const g = w.map((k) => -ridge * k), H = w.map((_, i) => w.map((_, j) => (i === j ? ridge : 0)));
    rows.forEach((r, k) => {
      const p = chances(w, X[k]), p0 = Math.min(1 - 1e-6, Math.max(1e-6, p[0]));
      const d = w.map((_, i) => X[k][0][i] - X[k].reduce((s, x, j) => s + p[j] * x[i], 0));
      for (let i = 0; i < n; i++) {
        g[i] += ((Number(r.won) - p0) / (1 - p0)) * d[i];
        for (let j = 0; j < n; j++) H[i][j] += (p0 / (1 - p0)) * d[i] * d[j];
      }
    });
    const step = solve(H, g);
    w = w.map((k, i) => k + 0.8 * step[i]);
  }
  return w;
}

function report(rows: Row[]): void {
  const pct = (list: Row[]) => (list.length ? `${Math.round((100 * list.filter((r) => r.won).length) / list.length)}% of ${list.length}` : "none");
  console.log(`${rows.length} fights, ${pct(rows)} won, ${rows.filter((r) => r.draw).length} drawn`);
  // what the board says now
  const said = new Map(rows.map((r) => [r, chanceOf(r.me.power, r.rivals.map((x) => x.power))]));
  console.log("\nlabel    promised   won        duels         brawls");
  for (const g of ["SOFT", "EVEN", "TOUGH"] as const) {
    const list = rows.filter((r) => gradeOf(said.get(r)!) === g);
    const mean = list.reduce((n, r) => n + said.get(r)!, 0) / Math.max(1, list.length);
    console.log(`${g.padEnd(8)} ${`${Math.round(100 * mean)}%`.padEnd(10)} ${pct(list).padEnd(12)} ${pct(list.filter((r) => r.rivals.length === 1)).padEnd(13)} ${pct(list.filter((r) => r.rivals.length > 1))}`);
  }
  console.log("\nleague     " + ["SOFT", "EVEN", "TOUGH"].map((g) => g.padEnd(13)).join(""));
  for (const l of LEAGUE_ORDER) console.log(l.padEnd(11) + ["SOFT", "EVEN", "TOUGH"].map((g) => pct(rows.filter((r) => r.league === l && gradeOf(said.get(r)!) === g)).padEnd(13)).join(""));
  console.log("\nweights that fit these fights best (POWER in career.ts):");
  fitWeights(rows).forEach((k, i) => console.log(`  ${NAMES[i].padEnd(20)} ${k.toFixed(2)}`));
}

const args = process.argv.slice(2);
if (args[0] === "shard") playShard(Number(args[1]), Number(args[2]), Number(args[3]), args[4]);
else if (args[0] === "report") report(args.slice(1).flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as Row[]));
else {
  const n = Number(args[0] ?? 2400), shards = Number(args[1] ?? 4), out = args[2] ?? join(tmpdir(), "grades.json");
  const parts = Array.from({ length: shards }, (_, i) => `${out}.${i}`);
  await Promise.all(parts.map((file, i) => new Promise<void>((ok) => spawn(process.execPath, [...process.execArgv, process.argv[1], "shard", String(i), String(shards), String(n), file], { stdio: "inherit" }).on("exit", () => ok()))));
  const rows = parts.flatMap((file) => JSON.parse(readFileSync(file, "utf8")) as Row[]);
  writeFileSync(out, JSON.stringify(rows));
  parts.forEach((file) => rmSync(file));
  report(rows);
}
