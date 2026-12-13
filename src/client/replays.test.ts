import { describe, expect, it } from "vitest";
import { newMatch, type GameEvent, type Resolution } from "../engine";
import { knockouts, bigHits, highlights } from "./replays";

const res = (seq: number, events: GameEvent[]): Resolution & { seq: number } => {
  const m = newMatch(["a", "b", "c"]);
  return { before: m, after: m, plans: {}, events, seq };
};

const hit = (src: string, target: string, amount: number, braced = false) => ({ src, target, move: "jab" as const, amount, braced, hp: 0 });

describe("action replays", () => {
  it("starts a knockout at the blow that did it and blames the last pilot to hit the victim", () => {
    const r = res(1, [
      { t: "slot", slot: 0 },
      { t: "hits", hits: [hit("a", "b", 1)] },
      { t: "slot", slot: 1 },
      { t: "hits", hits: [hit("c", "b", 1), hit("a", "c", 1)] },
      { t: "elim", elims: [{ id: "b", cause: "destroyed", at: { q: 0, r: 0 } }] },
    ]);
    const [ko] = knockouts(r);
    expect(ko).toMatchObject({ from: 3, slot: 2, key: 4, victim: "b", attacker: "c", cause: "destroyed", kind: "ko" });
  });

  const O = { q: 0, r: 0 }, E = { q: 4, r: 0 };

  it("replays only the shove that put a mech off the edge, from the volley", () => {
    const r = res(1, [
      { t: "slot", slot: 0 },
      { t: "guard", guards: [] },
      { t: "move", tick: 0, moves: [{ id: "b", from: O, to: E }], blocked: [] },
      { t: "move", tick: 1, moves: [{ id: "a", from: O, to: E }], blocked: [] },
      { t: "strikes", strikes: [] },
      { t: "hits", hits: [hit("a", "b", 1)] },
      { t: "push", moves: [], fell: [{ id: "b", from: E, to: E }], blocked: [], pinned: [] },
      { t: "elim", elims: [{ id: "b", cause: "ringout", at: E }] },
    ]);
    expect(knockouts(r)[0]).toMatchObject({ from: 4, slot: 0, key: 7, attacker: "a" });
  });

  it("replays a crash from the first step of the dash that led to it", () => {
    const r = res(1, [
      { t: "slot", slot: 1 },
      { t: "guard", guards: [] },
      { t: "move", tick: 0, moves: [{ id: "c", from: O, to: E }], blocked: [] },
      { t: "move", tick: 1, moves: [{ id: "c", from: O, to: E }], blocked: [] },
      { t: "bump", bumps: [{ ids: ["b", "c"], at: E }], damage: [] },
      { t: "elim", elims: [{ id: "b", cause: "destroyed", at: E }] },
      { t: "strikes", strikes: [] },
    ]);
    expect(knockouts(r)[0]).toMatchObject({ from: 2, key: 5 });
  });

  it("starts a ring-out from the cull at the cull, with nobody to blame", () => {
    const r = res(2, [
      { t: "slot", slot: 1 },
      { t: "hits", hits: [hit("a", "c", 1)] },
      { t: "cull", ring: 3, tiles: [], fell: ["b"] },
      { t: "elim", elims: [{ id: "b", cause: "ringout", at: { q: 3, r: 0 } }] },
    ]);
    expect(knockouts(r)[0]).toMatchObject({ from: 2, slot: 2, key: 3, attacker: null, cause: "ringout" });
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
