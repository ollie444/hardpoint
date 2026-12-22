import { describe, expect, it } from "vitest";
import { newMatch, resolveRound, IDLE, type Action, type Hex, type MatchState, type Plan } from "../engine";
import { howOut, hurtsOf, roundLog } from "./combatlog";

const H = (q: number, r: number): Hex => ({ q, r });
const NAMES: Record<string, string> = { a: "YOU", b: "VOLT", c: "BRICK" };
const name = (id: string) => NAMES[id];
const act = (kind: string, more: Partial<Action> = {}): Action => ({ kind, ...more });

function fight(at: Hex[], hands: string[][], hp: number[] = []): MatchState {
  const ids = ["a", "b", "c"].slice(0, at.length);
  const s = newMatch(ids, 3, {}, "cards", { venue: "pit", radius: 3, lurch: true, empty: "none" });
  s.round = 2;
  s.mechs.forEach((m, i) => {
    m.pos = at[i];
    m.hp = hp[i] ?? m.hp;
    m.cards = { hand: [...hands[i]], draw: ["step", "step"], discard: [] };
  });
  return s;
}
const play = (s: MatchState, plans: Record<string, Plan>) => ({ ...resolveRound(s, plans), seq: 1 });
const texts = (r: ReturnType<typeof play>) => roundLog(r, name).map((l) => l.text);

describe("the combat log", () => {
  it("says who hit whom, with what and for how much", () => {
    const r = play(fight([H(0, 0), H(0, 1)], [["jab"], ["guard"]]), { a: [act("jab", { dir: 3 }), IDLE], b: [IDLE, IDLE] });
    expect(texts(r)).toContain("YOUR JAB HIT VOLT: -2");
    expect(hurtsOf(roundLog(r, name), "b").map((l) => l.loss)).toEqual([2]);
    expect(hurtsOf(roundLog(r, name), "a")).toEqual([]);
  });

  it("says when an attack hits nobody, and when a crash cost both", () => {
    const r = play(fight([H(0, 0), H(0, 2)], [["jab", "step"], ["step"]]), { a: [act("jab", { dir: 0 }), act("step", { dir: 3, dist: 1 })], b: [IDLE, act("step", { dir: 0, dist: 1 })] });
    expect(texts(r)).toContain("YOUR JAB HIT NOBODY");
    expect(texts(r)).toContain("YOU CRASHED INTO VOLT: -1");
    expect(texts(r)).toContain("VOLT CRASHED INTO YOU: -1");
  });

  it("gives a push off the edge to whoever pushed, and tells the loser how", () => {
    const r = play(fight([H(0, 2), H(0, 3)], [["jab"], ["guard"]]), { a: [act("jab", { dir: 3 }), IDLE], b: [IDLE, IDLE] });
    expect(texts(r)).toContain("YOU PUT VOLT OUT OF THE RING");
    expect(howOut([r], "b", name)).toBe("ROUND 2. YOUR JAB HIT VOLT: -2. YOU PUT VOLT OUT OF THE RING");
    expect(howOut([r], "a", name)).toBeNull();
  });

  it("shares a knockout between everyone who landed it", () => {
    const s = fight([H(0, 0), H(0, 1), H(0, 2)], [["jab"], ["guard"], ["jab"]], [4, 2, 4]);
    const r = play(s, { a: [act("jab", { dir: 3 }), IDLE], b: [IDLE, IDLE], c: [act("jab", { dir: 0 }), IDLE] });
    const ko = roundLog(r, name).find((l) => l.kind === "ko")!;
    expect(ko.who[0]).toBe("b");
    expect([...ko.who.slice(1)].sort()).toEqual(["a", "c"]);
  });
});
