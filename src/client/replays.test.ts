import { describe, expect, it } from "vitest";
import { newMatch, type GameEvent, type Resolution } from "../engine";
import { knockouts, bigHits, highlights } from "./replays";

const res = (seq: number, events: GameEvent[]): Resolution & { seq: number } => {
  const m = newMatch(["a", "b", "c"]);
  return { before: m, after: m, plans: {}, events, seq };
};

const hit = (src: string, target: string, amount: number, braced = false) => ({ src, target, move: "jab" as const, amount, braced, hp: 0 });

describe("action replays", () => {
  it("starts a knockout at its slot and blames the last pilot to hit the victim", () => {
    const r = res(1, [
      { t: "slot", slot: 0 },
      { t: "hits", hits: [hit("a", "b", 1)] },
      { t: "slot", slot: 1 },
      { t: "hits", hits: [hit("c", "b", 1), hit("a", "c", 1)] },
      { t: "elim", elims: [{ id: "b", cause: "destroyed", at: { q: 0, r: 0 } }] },
    ]);
    const [ko] = knockouts(r);
    expect(ko).toMatchObject({ from: 2, key: 4, victim: "b", attacker: "c", cause: "destroyed", kind: "ko" });
  });

  it("starts a ring-out from the cull at the cull, with nobody to blame", () => {
    const r = res(2, [
      { t: "slot", slot: 1 },
      { t: "hits", hits: [hit("a", "c", 1)] },
      { t: "cull", ring: 3, tiles: [], fell: ["b"] },
      { t: "elim", elims: [{ id: "b", cause: "ringout", at: { q: 3, r: 0 } }] },
    ]);
    expect(knockouts(r)[0]).toMatchObject({ from: 2, key: 3, attacker: null, cause: "ringout" });
  });

  it("only counts hits that got through as big", () => {
    const r = res(3, [{ t: "slot", slot: 0 }, { t: "hits", hits: [hit("a", "b", 4, true), hit("c", "a", 3)] }]);
    expect(bigHits(r).map((c) => [c.attacker, c.victim])).toEqual([["c", "a"]]);
  });

  it("plays the highlights in match order, topping up few knockouts with big hits", () => {
    const r1 = res(1, [{ t: "slot", slot: 0 }, { t: "hits", hits: [hit("a", "b", 3)] }]);
    const r2 = res(2, [
      { t: "slot", slot: 0 },
      { t: "hits", hits: [hit("c", "b", 1)] },
      { t: "elim", elims: [{ id: "b", cause: "destroyed", at: { q: 0, r: 0 } }] },
    ]);
    const reel = highlights([r2, r1]);
    expect(reel.map((c) => [c.res.seq, c.kind])).toEqual([
      [1, "hit"],
      [2, "ko"],
    ]);
  });
});
