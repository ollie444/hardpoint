// Counts AI attacks aimed at plates the target could not have reached when the attack landed (from its real hand).
import { newMatch, resolveRound, applyPlanning, PREBUILTS, VENUE_ORDER, isSlow, costOf, CARDS, key, footprint, boardOf, plannedEnd, movesYou, type Plan, type MatchState } from "../../src/engine";
import { choosePlan, playInstants, rivalReach, beliefState, type Difficulty, type Profile } from "../../src/ai/ai";

const [diff, aim, n] = [process.argv[2] as Difficulty, process.argv[3], Number(process.argv[4] ?? 20)];
const profile: Partial<Profile> = aim === "old" ? { aim: "wide", hold: 0, pickTop: 12 } : {};
const tally: Record<string, number> = {};
let aimed = 0, bad = 0, atNow = 0, hits = 0;
for (let g = 0; g < n; g++) {
  const b = PREBUILTS[g % PREBUILTS.length];
  let s: MatchState = newMatch(["a", "b"], 1000 + g, {}, "cards", { loadouts: { a: b.loadout, b: b.loadout }, venue: VENUE_ORDER[g % VENUE_ORDER.length], lurch: true } as never);
  while (!s.over && s.round <= 20) {
    const plans: Record<string, Plan> = {};
    for (const m of s.mechs) {
      if (!m.alive) continue;
      playInstants(s, m.id, (mv) => applyPlanning(s, m.id, mv));
      plans[m.id] = choosePlan(s, m.id, { difficulty: diff, seed: g * 131 + s.round * 7 + (m.id === "a" ? 0 : 1), profile: m.id === "a" ? profile : {} });
    }
    const me = s.mechs.find((m) => m.id === "a")!;
    const r = s.mechs.find((m) => m.id === "b")!;
    if (me.alive && r.alive && plans.a) {
      const reach = rivalReach(s, r);
      const bs = beliefState(s, "a", 1);
      const breach = rivalReach(bs, bs.mechs.find((m) => m.id === "b")!);
      let from = me.pos;
      const kinds: Record<string, number> = {};
      plans.a.forEach((a, slot) => {
        if (slot > 1) return;
        const def = CARDS[a.kind];
        if (def?.phase === "strike" && a.kind !== "mine" && costOf(me, a.kind) <= 1) {
          const fp = footprint(boardOf(s), me, a, from).filter((x) => x.dmg > 0 || x.shove || x.pull);
          if (fp.length) {
            aimed++;
            const set = isSlow(a) ? reach.end[slot + 1] : reach.mid[slot + 1];
            const bset = isSlow(a) ? breach.end[slot + 1] : breach.mid[slot + 1];
            if (!fp.some((x) => set.has(key(x.at)))) { bad++; tally[a.kind] = (tally[a.kind] ?? 0) + 1; if (!fp.some((x) => bset.has(key(x.at)))) tally["!belief:" + a.kind] = (tally["!belief:" + a.kind] ?? 0) + 1; }
            if (fp.some((x) => key(x.at) === key(r.pos))) atNow++;
          }
        }
        if (movesYou(me, a)) from = plannedEnd(boardOf(s), me, a, from);
      });
    }
    const res = resolveRound(s, plans);
    s = res.after;
  }
}
console.log(JSON.stringify(tally));
console.log(`${diff} ${aim}: ${aimed} plate-aimed attacks, ${bad} at unreachable plates (${((100 * bad) / Math.max(1, aimed)).toFixed(1)}%), ${atNow} at the rival's current plate (${((100 * atNow) / Math.max(1, aimed)).toFixed(1)}%)`);
