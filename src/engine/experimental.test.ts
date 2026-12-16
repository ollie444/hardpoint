// The experimental card rules a lobby host can set: what an empty hand does, the round's draw, and the three
// versions of RECALIBRATE.
import { describe, expect, it } from "vitest";
import {
  type Action,
  type Hex,
  type MatchState,
  type Plan,
  type GameEvent,
  applyPlanning,
  commitSlots,
  freshPrivate,
  freshStatus,
  recalProblem,
  resolveRound,
  sanitizePlan,
  slotFrames,
  stockKit,
  MAX_HP,
} from "./index";
import { choosePlanWithMoves } from "../ai/ai";

const H = (q: number, r: number): Hex => ({ q, r });
const idle: Action = { kind: "idle" };
const dash = (dir: number, dist = 1): Action => ({ kind: "dash", dir, dist });
const swipe = (dir: number): Action => ({ kind: "swipe", dir });
const plan = (a: Action, b: Action = idle): Plan => [a, b];
const kit = () => {
  const k = stockKit();
  k.levels = { dash: 1, swipe: 1, missile: 1, brace: 1 };
  return k;
};

function state(mechs: Record<string, Hex | [Hex, number]>, opts: Partial<MatchState> = {}): MatchState {
  return {
    venue: "pit",
    voids: [],
    terrain: [],
    objects: [],
    objectSeq: 0,
    radius: 5,
    maxRing: 5,
    holes: [],
    flagged: [],
    round: 3,
    over: false,
    winner: null,
    draw: false,
    mode: "cards",
    rng: 1,
    mechs: Object.entries(mechs).map(([id, v]) => {
      const [pos, hp] = Array.isArray(v) ? v : [v, MAX_HP];
      return { id, pos, hp, maxHp: MAX_HP, alive: true, facing: 0, played: [], kit: kit(), st: freshStatus(hp), priv: freshPrivate() };
    }),
    ...opts,
  };
}
const mech = (s: MatchState, id: string) => s.mechs.find((m) => m.id === id)!;
const drawOf = (ev: GameEvent[], id: string) => ev.filter((e) => e.t === "draw").flatMap((e) => (e.t === "draw" ? e.draws : [])).find((d) => d.id === id);

describe("empty hand: draw 1 at once", () => {
  it("playing the last card commits it and draws the top card, which can go in the next slot", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) }, { empty: "draw" });
    const a = mech(s, "a");
    a.cards = { draw: ["guard", "guard", "brace", "swipe"], hand: ["dash"], discard: [] };
    // not yet: nothing planned
    expect(commitSlots(s, a, plan(idle)).some(Boolean)).toBe(false);
    expect(applyPlanning(s, "a", { kind: "commit", plan: plan(dash(0)) })).toBeNull();
    expect(a.cards.hand).toEqual(["dash", "swipe"]);
    expect(a.priv.fixed?.[0]).toMatchObject({ kind: "dash", dir: 0 });
    // the committed card stands, whatever the plan says; it can't be taken back
    const p = sanitizePlan(s, a, plan(idle, swipe(0)));
    expect(p[0]).toMatchObject({ kind: "dash", fixed: true });
    // slot 2 aims from where the dash leaves the mech
    expect(slotFrames(s, a, p)[1].origin).toEqual(H(0, -1));
    expect(slotFrames(s, a, p)[0]).toMatchObject({ open: false, held: "fixed" });
    expect(p[1]).toMatchObject({ kind: "swipe" });
    // that empties the hand again: commit, draw again
    expect(applyPlanning(s, "a", { kind: "commit", plan: plan(idle, swipe(0)) })).toBeNull();
    expect(a.cards.hand).toEqual(["dash", "swipe", "brace"]);
    const r = resolveRound(s, { a: plan(idle, idle) });
    const after = mech(r.after, "a");
    expect(after.pos).toEqual(H(0, -1));
    expect([...after.cards!.discard].sort()).toEqual(["dash", "swipe"]);
    // the round's draw as usual
    expect(after.cards!.hand).toEqual(["brace", "guard"]);
  });

  it("can't commit a plan that leaves cards in hand, and Reboot can't discard committed cards", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) }, { empty: "draw" });
    const a = mech(s, "a");
    a.cards = { draw: ["brace"], hand: ["dash", "swipe"], discard: [] };
    expect(applyPlanning(s, "a", { kind: "commit", plan: plan(dash(0)) })).toMatch(/empty/);
    expect(a.cards.hand).toHaveLength(2);
    // not in another match
    const t = state({ a: H(0, 0), b: H(0, 3) });
    mech(t, "a").cards = { draw: ["brace"], hand: ["dash"], discard: [] };
    expect(applyPlanning(t, "a", { kind: "commit", plan: plan(dash(0)) })).not.toBeNull();
  });

  it("a hand still empty at the end of the round draws 1 even with no round draw", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) }, { empty: "draw", roundDraw: 0 });
    mech(s, "a").cards = { draw: ["brace", "brace"], hand: ["dash"], discard: [] };
    const r = resolveRound(s, { a: plan(dash(0)) });
    expect(mech(r.after, "a").cards!.hand).toEqual(["brace"]);
  });
});

describe("empty hand: nothing, and the round's draw", () => {
  it("with no refill an empty hand draws only the round's card; with a round draw of 0, nothing", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) }, { empty: "none" });
    mech(s, "a").cards = { draw: ["brace", "brace", "brace", "brace"], hand: ["dash"], discard: [] };
    expect(mech(resolveRound(s, { a: plan(dash(0)) }).after, "a").cards!.hand).toHaveLength(1);
    const t = state({ a: H(0, 0), b: H(0, 3) }, { empty: "none", roundDraw: 0 });
    mech(t, "a").cards = { draw: ["brace", "brace", "brace", "brace"], hand: ["dash", "swipe"], discard: [] };
    expect(mech(resolveRound(t, { a: plan(dash(0)) }).after, "a").cards!.hand).toEqual(["swipe"]);
  });
});

describe("RECALIBRATE, one action, at the end of the round", () => {
  it("takes either slot, leaves the other free, discards and draws up at the end of the round, and doesn't repair", () => {
    const s = state({ a: [H(0, 0), 3], b: H(0, 3) }, { recalRule: "slot" });
    const a = mech(s, "a");
    a.cards = { draw: ["guard", "guard", "guard", "guard"], hand: ["dash", "missile", "swipe"], discard: [] };
    expect(recalProblem(s, a)).toBeNull();
    const want: Plan = [dash(0), { kind: "idle", recal: true, toss: ["missile", "dash"] }];
    const p = sanitizePlan(s, a, want);
    // the dash is played, so it can't be discarded too
    expect(p).toEqual([{ kind: "dash", dir: 0, dist: 1, cost: 1 }, { kind: "idle", recal: true, toss: ["missile"] }]);
    const r = resolveRound(s, { a: want });
    const after = mech(r.after, "a");
    expect(after.pos).toEqual(H(0, -1));
    expect(after.hp).toBe(3);
    expect([...after.cards!.hand].sort()).toEqual(["guard", "guard", "guard", "swipe"]);
    expect(drawOf(r.events, "a")).toMatchObject({ kind: "pass", n: 3, repaired: 0, tossed: ["missile"] });
  });
});

describe("RECALIBRATE at once", () => {
  it("spends the first free slot, discards and draws up during planning, once a round; the round's draw still comes", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) }, { recalRule: "now" });
    const a = mech(s, "a");
    a.cards = { draw: ["brace", "guard", "guard", "guard", "dash"], hand: ["missile", "swipe"], discard: [] };
    // not as a plan order
    expect(sanitizePlan(s, a, [{ kind: "idle", recal: true, toss: ["missile"] }, idle])[0].recal).toBeFalsy();
    expect(applyPlanning(s, "a", { kind: "recal", toss: ["missile"] })).toBeNull();
    expect(a.cards.hand).toEqual(["swipe", "dash", "guard", "guard"]);
    expect(a.cards.discard).toEqual(["missile"]);
    expect(recalProblem(s, a)).toMatch(/once/);
    // it holds slot 1, so the next card goes in slot 2
    const p = sanitizePlan(s, a, [idle, dash(0)]);
    expect(p[0]).toMatchObject({ kind: "idle", recal: true, now: true, drew: 3 });
    expect(slotFrames(s, a, p)[0]).toMatchObject({ open: false, held: "spent" });
    // the new dash goes in slot 2
    expect(p[1]).toMatchObject({ kind: "dash" });
    const r = resolveRound(s, { a: [idle, dash(0)] });
    expect(mech(r.after, "a").pos).toEqual(H(0, -1));
    expect(drawOf(r.events, "a")).toMatchObject({ kind: "one", n: 1 });
    expect(mech(r.after, "a").st.passes).toBe(1);
  });

  it("the AI makes it during planning when it judges a one-action RECALIBRATE best", () => {
    const s = state({ a: H(0, 0), b: H(0, 4) }, { recalRule: "now" });
    const a = mech(s, "a");
    a.deckList = ["dash", "dash", "swipe", "swipe", "missile", "missile", "brace", "brace"];
    a.cards = { draw: ["dash", "swipe", "missile", "dash"], hand: ["brace"], discard: [] };
    mech(s, "b").cards = { draw: [], hand: ["brace"], discard: [] };
    const moves: string[] = [];
    const p = choosePlanWithMoves(s, "a", { difficulty: "veteran", seed: 3 }, (mv) => {
      moves.push(mv.kind);
      return applyPlanning(s, "a", mv);
    });
    expect(p).toHaveLength(2);
    if (moves.includes("recal")) expect(a.priv.recal).toBeTruthy();
  });
});
