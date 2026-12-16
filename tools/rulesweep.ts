// Every mix of the lobby's EXPERIMENTAL SETTINGS (empty hand x round draw x RECALIBRATE x LURCH x NEXT CARD), played
// headless by AI pilots: four-pilot veteran brawls for how a match runs, and veteran-vs-rookie duels for how much
// skill the rules reward.
//
// Usage: npx tsx tools/rulesweep.ts [brawls=16] [duels=16] [shard=0] [shards=1]
// Prints one JSON line per mix.

import { newMatch, resolveRound, applyPlanning, CARDS, type MatchState, type Plan, type EmptyRule, type RecalRule } from "../src/engine";
import { allPlans, choosePlanWithMoves, playInstants, PERSONALITIES, type Difficulty } from "../src/ai/ai";
import { movesYou } from "../src/engine/targets";

const brawls = Number(process.argv[2] ?? 16);
const duels = Number(process.argv[3] ?? 16);
const shard = Number(process.argv[4] ?? 0);
const shards = Number(process.argv[5] ?? 1);

interface Mix { empty: EmptyRule; roundDraw: number; recal: RecalRule; lurch: boolean; peek: boolean }
const mixes: Mix[] = [];
for (const empty of ["refill", "draw", "none"] as EmptyRule[])
  for (const roundDraw of [1, 0])
    for (const recal of ["both", "now", "slot"] as RecalRule[])
      for (const lurch of [false, true]) for (const peek of [true, false]) mixes.push({ empty, roundDraw, recal, lurch, peek });

function run(mix: Mix, ids: string[], skills: Difficulty[], seed: number) {
  let s: MatchState = newMatch(ids, seed, {}, "cards", { peek: mix.peek, lurch: mix.lurch, empty: mix.empty, roundDraw: mix.roundDraw, recalRule: mix.recal });
  const t = { pilotRounds: 0, idle: 0, recal: 0, lurch: 0, stranded: 0, hand: 0, options: 0, emptyHand: 0, cards: 0, ringouts: 0, destroyed: 0 };
  while (!s.over && s.round <= 20) {
    const plans: Record<string, Plan> = {};
    s.mechs.forEach((m, i) => {
      if (!m.alive) return;
      playInstants(s, m.id, (mv) => applyPlanning(s, m.id, mv));
      const hand = m.cards!.hand;
      t.pilotRounds++;
      t.hand += hand.length;
      if (!hand.length) t.emptyHand++;
      if (!hand.some((c) => movesYou(m, { kind: c }))) t.stranded++;
      if (m.id === ids[0]) t.options += allPlans(s, m, s.round).length;
      const p = choosePlanWithMoves(s, m.id, { difficulty: skills[i], personality: PERSONALITIES[(seed + i) % PERSONALITIES.length], seed: seed * 100 + s.round * 10 + i }, (mv) => applyPlanning(s, m.id, mv));
      plans[m.id] = p;
      if (p.some((a) => a.recal) || m.priv.recal) t.recal++;
      else if (p.every((a) => a.kind === "idle")) t.idle++;
      for (const a of p) {
        if (a.kind === "lurch") t.lurch++;
        if (a.kind !== "idle" && a.kind !== "wind" && CARDS[a.kind]) t.cards++;
      }
    });
    const r = resolveRound(s, plans);
    for (const e of r.events) if (e.t === "elim") for (const x of e.elims) x.cause === "ringout" ? t.ringouts++ : t.destroyed++;
    s = r.after;
  }
  return { s, t };
}

// DONE=<file of earlier output lines>: skip the mixes already in it
import { existsSync, readFileSync } from "node:fs";
const tag = (m: Mix) => [m.empty, m.roundDraw, m.recal, m.lurch, m.peek].join("|");
const done = new Set(
  process.env.DONE && existsSync(process.env.DONE)
    ? readFileSync(process.env.DONE, "utf8").split("\n").filter(Boolean).map((l) => tag(JSON.parse(l)))
    : [],
);
mixes.filter((m) => !done.has(tag(m))).forEach((mix, mi) => {
  if (mi % shards !== shard) return;
  const agg = { pilotRounds: 0, idle: 0, recal: 0, lurch: 0, stranded: 0, hand: 0, options: 0, optionSamples: 0, emptyHand: 0, cards: 0, ringouts: 0, destroyed: 0 };
  let rounds = 0, draws = 0;
  for (let g = 0; g < brawls; g++) {
    const { s, t } = run(mix, ["p0", "p1", "p2", "p3"], ["veteran", "veteran", "veteran", "veteran"], 5000 + g);
    rounds += s.round - 1;
    if (!s.winner) draws++;
    for (const k of Object.keys(t) as (keyof typeof t)[]) agg[k] += t[k];
    agg.optionSamples += s.round - 1;
  }
  let vetWins = 0, duelRounds = 0;
  for (let g = 0; g < duels; g++) {
    // the veteran takes each seat in turn
    const vetFirst = g % 2 === 0;
    const { s } = run(mix, ["d0", "d1"], vetFirst ? ["veteran", "rookie"] : ["rookie", "veteran"], 9000 + g);
    duelRounds += s.round - 1;
    if (s.winner === (vetFirst ? "d0" : "d1")) vetWins++;
    else if (!s.winner) vetWins += 0.5;
  }
  const pr = agg.pilotRounds;
  console.log(
    JSON.stringify({
      ...mix,
      rounds: +(rounds / brawls).toFixed(2),
      draws,
      ringoutShare: +(agg.ringouts / Math.max(1, agg.ringouts + agg.destroyed)).toFixed(2),
      idle: +(agg.idle / pr).toFixed(3),
      recalRate: +(agg.recal / pr).toFixed(3),
      lurchRate: +(agg.lurch / pr).toFixed(3),
      stranded: +(agg.stranded / pr).toFixed(3),
      emptyHand: +(agg.emptyHand / pr).toFixed(3),
      hand: +(agg.hand / pr).toFixed(2),
      cardsPerRound: +(agg.cards / pr).toFixed(2),
      options: +(agg.options / Math.max(1, agg.optionSamples)).toFixed(0),
      vetWin: +(vetWins / duels).toFixed(2),
      duelRounds: +(duelRounds / duels).toFixed(2),
    }),
  );
});
