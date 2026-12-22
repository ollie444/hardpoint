import { describe, expect, it } from "vitest";
import { MAX_ROUNDS, newMatch, resolveRound, startingSpots } from "./index";
import { dropCountdown, dropSchedule, dropsIn } from "./drops";
import { dropsNow, pushPaths } from "./pushes";
import { distance, key, ring, ringOf, type Hex } from "./hex";
import { VENUES, VENUE_ORDER, venueLayout } from "./venues";
import { IDLE } from "./moves";
import type { Action, MatchState, Plan } from "./types";

// What the arena does and when: the plates' schedule, where pushes send people, the round 1 rails, starting spots.

const H = (q: number, r: number): Hex => ({ q, r });
const jab = (dir: number): Action => ({ kind: "jab", dir });
const plan = (a: Action, b: Action = IDLE): Plan => [a, b];

/** A duel in the Pit with both mechs put where the test wants them. */
function duel(a: Hex, b: Hex, over: Partial<MatchState> = {}, extras: Parameters<typeof newMatch>[4] = {}): MatchState {
  const s = newMatch(["a", "b"], 3, {}, "cards", { venue: "pit", lurch: true, empty: "none", ...extras });
  s.mechs[0].pos = a;
  s.mechs[1].pos = b;
  for (const m of s.mechs) m.cards = { hand: ["jab", "jab", "step", "guard"], draw: ["step", "step", "step"], discard: [] };
  return Object.assign(s, over);
}
const pos = (s: MatchState, id: string) => s.mechs.find((m) => m.id === id)!.pos;
const alive = (s: MatchState, id: string) => s.mechs.find((m) => m.id === id)!.alive;

describe("the plates' schedule", () => {
  for (const pilots of [2, 4, 6])
    it(`is what really happens with ${pilots} pilots`, () => {
      const ids = Array.from({ length: pilots }, (_, i) => `p${i}`);
      let s = newMatch(ids, 9, {}, "cards", { venue: "pit" });
      const said = dropSchedule(s);
      expect(said.length).toBeGreaterThan(0);
      const seen: { round: number; tiles: string[] }[] = [];
      while (!s.over && s.round <= MAX_ROUNDS) {
        // everyone huddles in the middle and does nothing, so only the arena changes
        s = { ...s, mechs: s.mechs.map((m, i) => ({ ...m, pos: i === 0 ? H(0, 0) : ring(1)[i - 1], hp: 4 })) };
        const round = s.round;
        const r = resolveRound(s, Object.fromEntries(ids.map((id) => [id, plan(IDLE)])));
        for (const e of r.events) if (e.t === "cull") seen.push({ round, tiles: e.tiles.map(key).sort() });
        s = r.after;
      }
      expect(seen).toEqual(said.map((d) => ({ round: d.round, tiles: d.tiles.map(key).sort() })));
    });

  it("counts down in words, corners first in a duel", () => {
    const s = duel(H(0, 0), H(1, 0));
    expect(dropCountdown(s)).toEqual({ text: `CORNERS DROP IN ${dropSchedule(s)[0].round - 1} ROUNDS`, now: false });
    const due = { ...s, round: dropSchedule(s)[0].round, flagged: dropSchedule(s)[0].tiles };
    expect(dropCountdown(due)).toEqual({ text: "CORNERS DROP THIS ROUND", now: true });
    expect(dropsIn(due, H(2, 0))).toBe(0);
    expect(dropsIn(due, H(1, 1))).toBe(1);
    expect(dropsIn(due, H(0, 0))).toBeNull();
    expect(dropsNow(due, H(2, 0))).toBe(true);
    expect(dropsNow(due, H(1, 1))).toBe(false);
  });
});

describe("where a push sends them", () => {
  const path = (s: MatchState, dir: number, from = H(0, 0)) => pushPaths(s, s.mechs[0], jab(dir), from)[0];

  it("onto the next plate, off the edge, or into someone", () => {
    expect(path(duel(H(0, 0), H(0, 1), { round: 3 }), 3)).toMatchObject({ id: "b", end: "stands", at: H(0, 2) });
    expect(path(duel(H(0, 1), H(0, 2), { round: 3 }), 3, H(0, 1))).toMatchObject({ id: "b", end: "falls", at: H(0, 3) });
    const wall = duel(H(0, 0), H(0, 1), { round: 3, terrain: [{ at: H(0, 2), kind: "wall", hp: 0 }] });
    expect(path(wall, 3)).toMatchObject({ id: "b", end: "crash" });
  });

  it("agrees with the round as it plays out", () => {
    for (const [a, b, dir] of [[H(0, 0), H(0, 1), 3], [H(0, 1), H(0, 2), 3], [H(0, 0), H(1, 0), 2], [H(1, 0), H(2, 0), 2]] as const) {
      const s = duel(a, b, { round: 3 });
      const p = path(s, dir, a);
      const after = resolveRound(s, { a: plan(jab(dir)), b: plan(IDLE) }).after;
      expect(alive(after, "b")).toBe(p.end !== "falls");
      if (p.end !== "falls") expect(pos(after, "b")).toEqual(p.at);
    }
  });
});

describe("the rails in round 1", () => {
  const shove = (rails: boolean, round: number) => {
    const s = duel(H(0, 1), H(0, 2), { round }, { rails });
    return { path: pushPaths(s, s.mechs[0], jab(3), H(0, 1))[0], after: resolveRound(s, { a: plan(jab(3)), b: plan(IDLE) }).after };
  };

  it("hold a mech pushed at the edge, who still takes the hit", () => {
    const { path, after } = shove(true, 1);
    expect(path).toMatchObject({ end: "stands", railed: true, at: H(0, 2) });
    expect(alive(after, "b")).toBe(true);
    expect(pos(after, "b")).toEqual(H(0, 2));
    expect(after.mechs[1].hp).toBe(after.mechs[1].maxHp - 2);
  });

  it("are gone from round 2, and in a match without them", () => {
    expect(alive(shove(true, 2).after, "b")).toBe(false);
    expect(shove(true, 2).path.end).toBe("falls");
    expect(alive(shove(false, 1).after, "b")).toBe(false);
  });
});

describe("starting spots", () => {
  const sizes: [number, number][] = [[2, 2], [3, 3], [4, 3], [5, 4], [6, 4]];

  it("turn 0 is the usual seating, and other turns move duels round the arena", () => {
    const open = () => false;
    const duels = Array.from({ length: 12 }, (_, t) => startingSpots(2, 2, open, t).map(key).join(" "));
    expect(duels[0]).toBe("-1,-1 1,1");
    expect(new Set(duels).size).toBe(6);
    expect(newMatch(["a", "b"], 1, {}, "cards", {}).mechs.map((m) => key(m.pos)).join(" ")).toBe("-1,-1 1,1");
  });

  for (const id of VENUE_ORDER)
    it(`every turn is fair in ${id}`, () => {
      for (const seed of VENUES[id].random ? [1, 2, 3, 4, 5] : [5])
        for (const [n, R] of sizes) {
          const l = venueLayout(VENUES[id], R, seed);
          const blocked = new Set([...l.voids, ...l.terrain.map((t) => t.at)].map(key));
          const spots = (turn: number) => startingSpots(n, R, (h) => blocked.has(key(h)), turn);
          const near = (hs: Hex[]) => Math.min(...hs.flatMap((a, i) => hs.slice(i + 1).map((b) => distance(a, b))));
          for (let turn = 1; turn <= 24; turn++) {
            const hs = spots(turn);
            expect(new Set(hs.map(key)).size).toBe(n);
            expect(near(hs)).toBeGreaterThanOrEqual(near(spots(0)));
            for (const h of hs) {
              expect(blocked.has(key(h))).toBe(false);
              expect(ring(1, h).filter((x) => ringOf(x) <= R && !blocked.has(key(x))).length).toBeGreaterThanOrEqual(2);
            }
          }
        }
    });
});
