import { describe, expect, it } from "vitest";
import { type Hex, type MatchState, type Mech, key, stockKit, freshStatus, freshPrivate, MAX_HP, footprint, boardOf } from "../engine";
import { allPlans, rivalReach } from "./ai";

const H = (q: number, r: number): Hex => ({ q, r });
const kit = () => {
  const k = stockKit();
  k.levels = { dash: 1, swipe: 1, missile: 1, brace: 1 };
  return k;
};

function state(mechs: Record<string, Hex>, opts: Partial<MatchState> = {}): MatchState {
  return {
    venue: "pit", voids: [], terrain: [], objects: [], objectSeq: 0, radius: 5, maxRing: 5, holes: [], flagged: [],
    round: 3, over: false, winner: null, draw: false, mode: "cards", rng: 1,
    mechs: Object.entries(mechs).map(([id, pos]) => ({ id, pos, hp: MAX_HP, maxHp: MAX_HP, alive: true, facing: 0, played: [], kit: kit(), st: freshStatus(MAX_HP), priv: freshPrivate() })),
    ...opts,
  } as MatchState;
}
const mech = (s: MatchState, id: string): Mech => s.mechs.find((m) => m.id === id)!;
const keys = (m: Map<string, Hex>) => new Set(m.keys());

describe("where the AI thinks a rival can be", () => {
  it("counts the rival's move cards and the order of the round", () => {
    const s = state({ a: H(0, -3), b: H(0, 0) });
    mech(s, "b").cards = { draw: [], hand: ["step", "guard"], discard: [] };
    const r = rivalReach(s, mech(s, "b"));
    // one STEP: a plate away by the first action's attacks, never two
    expect(keys(r.mid[1]).has(key(H(0, -1)))).toBe(true);
    expect(keys(r.mid[1]).has(key(H(0, -2)))).toBe(false);
    expect(keys(r.mid[2]).has(key(H(0, -2)))).toBe(false);
    // with two STEPs, two plates away only by the second action
    mech(s, "b").cards!.hand = ["step", "step"];
    const r2 = rivalReach(s, mech(s, "b"));
    expect(keys(r2.mid[1]).has(key(H(0, -2)))).toBe(false);
    expect(keys(r2.mid[2]).has(key(H(0, -2)))).toBe(true);
    // no move card: it stays put
    mech(s, "b").cards!.hand = ["jab", "guard"];
    expect([...rivalReach(s, mech(s, "b")).end[2].keys()]).toEqual([key(H(0, 0))]);
  });

  it("knows a LURCH is slow: it lands after the action's normal attacks", () => {
    const s = state({ a: H(0, -3), b: H(0, 0) }, { lurch: true });
    mech(s, "b").cards = { draw: [], hand: ["jab", "guard"], discard: [] };
    const r = rivalReach(s, mech(s, "b"));
    expect(keys(r.mid[1]).has(key(H(0, -1)))).toBe(false);
    expect(keys(r.end[1]).has(key(H(0, -1)))).toBe(true);
  });

  it("never aims at a plate the rival can't reach, nor swings at nothing", () => {
    const s = state({ a: H(0, 0), b: H(0, 2) });
    const a = mech(s, "a");
    mech(s, "b").cards = { draw: [], hand: ["jab", "guard"], discard: [] };
    a.cards = { draw: [], hand: ["missile", "swipe"], discard: [] };
    const plans = allPlans(s, a);
    const b = boardOf(s);
    for (const p of plans)
      for (const x of p) if (x.kind === "missile") expect(footprint(b, a, x, a.pos).some((f) => key(f.at) === key(H(0, 2)))).toBe(true);
    expect(plans.some((p) => p.some((x) => x.kind === "missile"))).toBe(true);
    // the rival is two plates off and can't move: a SWIPE can't touch it
    expect(plans.some((p) => p.some((x) => x.kind === "swipe"))).toBe(false);
    // the lab's old way still offers them
    expect(allPlans(s, a, 1, "wide").some((p) => p.some((x) => x.kind === "swipe"))).toBe(true);
  });

  it("aims at where the rival stands now when it holds (the rookie's way)", () => {
    const s = state({ a: H(0, 0), b: H(0, 2) });
    const a = mech(s, "a");
    mech(s, "b").cards = { draw: [], hand: ["dash", "dash"], discard: [] };
    a.cards = { draw: [], hand: ["missile", "guard"], discard: [] };
    const b = boardOf(s);
    const shots = allPlans(s, a, 1, "now").flat().filter((x) => x.kind === "missile");
    expect(shots.length).toBeGreaterThan(0);
    for (const x of shots) expect(footprint(b, a, x, a.pos).some((f) => key(f.at) === key(H(0, 2)))).toBe(true);
    // reading the dashes, it also covers plates the rival could dash to
    const read = allPlans(s, a, 1, "reach").flat().filter((x) => x.kind === "missile");
    expect(read.some((x) => !footprint(b, a, x, a.pos).some((f) => key(f.at) === key(H(0, 2))))).toBe(true);
  });
});
