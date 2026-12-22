import { describe, expect, it } from "vitest";
import {
  type Action,
  type Hex,
  type MatchState,
  type Plan,
  type GameEvent,
  resolveRound,
  newMatch,
  hexesWithin,
  ring,
  ringOf,
  aimActions,
  boardOf,
  existsIn,
  freshStatus,
  freshPrivate,
  stockKit,
  MAX_HP,
  MAX_ROUNDS,
  key,
  distance,
  BASIC_DECK,
  HAND_SIZE,
  HIDDEN,
  redactState,
  deckProblem,
  sanitizePlan,
  recalProblem,
  recalPlan,
  echoable,
} from "./index";
import { allPlans, beliefState, dealRivals, playInstants } from "../ai/ai";
import { mulberry32 } from "./rng";

const H = (q: number, r: number): Hex => ({ q, r });
/** A stock kit that may also play the four Circuit cards these tests were written with. */
const testKit = () => {
  const k = stockKit();
  k.levels = { dash: 1, swipe: 1, missile: 1, brace: 1 };
  return k;
};
const idle: Action = { kind: "idle" };
const brace: Action = { kind: "brace" };
const dash = (dir: number, dist = 1): Action => ({ kind: "dash", dir, dist });
const swipe = (dir: number): Action => ({ kind: "swipe", dir });
/** Jab: the stock melee card, 2 damage and PUSH 1 on the tile in front. */
const jab = (dir: number): Action => ({ kind: "jab", dir });
const missile = (q: number, r: number): Action => ({ kind: "missile", target: { q, r } });
const plan = (a: Action, b: Action = idle): Plan => [a, b];
const lurch = (of: string, dir: number): Action => ({ kind: "lurch", of, dir, dist: 1 });

// directions: 0 N (0,-1)  1 NE (1,-1)  2 SE (1,0)  3 S (0,1)  4 SW (-1,1)  5 NW (-1,0)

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
      return { id, pos, hp, maxHp: MAX_HP, alive: true, facing: 0, played: [], kit: testKit(), st: freshStatus(hp), priv: freshPrivate() };
    }),
    ...opts,
  };
}

const mech = (s: MatchState, id: string) => s.mechs.find((m) => m.id === id)!;
const ofType = <T extends GameEvent["t"]>(ev: GameEvent[], t: T) =>
  ev.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);

describe("hex helpers", () => {
  it("counts plates per radius", () => {
    expect(hexesWithin(5).length).toBe(91);
    expect(hexesWithin(6).length).toBe(127);
    for (let n = 1; n <= 6; n++) {
      expect(ring(n).length).toBe(6 * n);
      expect(ring(n).every((h) => ringOf(h) === n)).toBe(true);
    }
  });

  it("offers 31 basic actions from the open middle of the arena", () => {
    const s = state({ a: H(0, 0) });
    const b = boardOf(s);
    const n = (card: string) => aimActions(b, mech(s, "a"), card, H(0, 0)).length;
    expect([n("brace"), n("dash"), n("swipe"), n("missile")]).toEqual([1, 12, 6, 12]);
  });
});

describe("move phase", () => {
  it("dashes 2 plates", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(3, -3) }), { a: plan(dash(3, 2)) });
    expect(mech(r.after, "a").pos).toEqual(H(0, 2));
  });

  it("two mechs entering the same plate both stop and take 1", () => {
    const r = resolveRound(state({ a: H(-1, 0), b: H(1, 0) }), { a: plan(dash(2)), b: plan(dash(5)) });
    // a SE to (0,0); b NW to (0,0)
    expect(mech(r.after, "a").pos).toEqual(H(-1, 0));
    expect(mech(r.after, "b").pos).toEqual(H(1, 0));
    expect(mech(r.after, "a").hp).toBe(MAX_HP - 1);
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 1);
  });

  it("head-on swaps both stop where they started", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 1) }), { a: plan(dash(3)), b: plan(dash(0)) });
    expect(mech(r.after, "a").pos).toEqual(H(0, 0));
    expect(mech(r.after, "b").pos).toEqual(H(0, 1));
    expect(mech(r.after, "a").hp).toBe(MAX_HP - 1);
  });

  it("dashing into a mech that stays put stops short and bumps both", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 2) }), { a: plan(dash(3, 2)), b: plan(idle) });
    expect(mech(r.after, "a").pos).toEqual(H(0, 1));
    expect(mech(r.after, "a").hp).toBe(MAX_HP - 1);
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 1);
  });

  it("following a mech that leaves the same tick is fine", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 1) }), { a: plan(dash(3)), b: plan(dash(3)) });
    expect(mech(r.after, "a").pos).toEqual(H(0, 1));
    expect(mech(r.after, "b").pos).toEqual(H(0, 2));
    expect(mech(r.after, "a").hp).toBe(MAX_HP);
  });

  it("a three-way rotation moves together", () => {
    // a(0,0)->(1,-1) NE, b(1,-1)->(1,0) S, c(1,0)->(0,0) NW
    const r = resolveRound(state({ a: H(0, 0), b: H(1, -1), c: H(1, 0) }), {
      a: plan(dash(1)),
      b: plan(dash(3)),
      c: plan(dash(5)),
    });
    expect(mech(r.after, "a").pos).toEqual(H(1, -1));
    expect(mech(r.after, "b").pos).toEqual(H(1, 0));
    expect(mech(r.after, "c").pos).toEqual(H(0, 0));
  });

  it("a blocked mech blocks the one dashing in behind it", () => {
    // c sits at (0,3). b at (0,2) dashes S into c: blocked. a at (0,1) dashes S into b's plate: blocked too.
    const r = resolveRound(state({ a: H(0, 1), b: H(0, 2), c: H(0, 3) }), { a: plan(dash(3)), b: plan(dash(3)) });
    expect(mech(r.after, "a").pos).toEqual(H(0, 1));
    expect(mech(r.after, "b").pos).toEqual(H(0, 2));
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 2);
  });

  it("an illegal dash off the edge becomes idle", () => {
    const r = resolveRound(state({ a: H(0, -5), b: H(0, 0) }), { a: plan(dash(0)) });
    expect(mech(r.after, "a").pos).toEqual(H(0, -5));
    expect(r.plans.a[0].kind).toBe("idle");
  });
});

describe("strike phase", () => {
  it("swipe hits the 3-plate arc for 2 without a shove; jab shoves the plate it hits straight away", () => {
    // a at centre swipes S (3): arc is SE (1,0), S (0,1), SW (-1,1)
    const r = resolveRound(state({ a: H(0, 0), b: H(1, 0), c: H(0, 1), d: H(-1, 1) }), { a: plan(swipe(3)) });
    expect(mech(r.after, "b").pos).toEqual(H(1, 0));
    expect(mech(r.after, "c").pos).toEqual(H(0, 1));
    expect(["b", "c", "d"].map((id) => mech(r.after, id).hp)).toEqual([MAX_HP - 2, MAX_HP - 2, MAX_HP - 2]);
    const r2 = resolveRound(state({ a: H(0, 0), c: H(0, 1) }), { a: plan(jab(3)) });
    expect(mech(r2.after, "c").pos).toEqual(H(0, 2));
    expect(mech(r2.after, "c").hp).toBe(MAX_HP - 2);
  });

  it("dash resolves before strikes, so dashing out dodges", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 2) }), { a: plan(missile(0, 2)), b: plan(dash(2)) });
    expect(mech(r.after, "b").hp).toBe(MAX_HP);
  });

  it("dashing into a missile's plate gets hit", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 3) }), { a: plan(missile(0, 2)), b: plan(dash(0)) });
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 2);
  });

  it("missile fires twice with two Missile cards, once with one", () => {
    const two = state({ a: H(0, 0), b: H(0, 2) });
    mech(two, "a").cards = { draw: [], hand: ["missile", "missile", "dash", "dash"], discard: [] };
    const r2 = resolveRound(two, { a: plan(missile(0, 2), missile(0, 2)) });
    expect(r2.plans.a[1].kind).toBe("missile");
    expect(mech(r2.after, "b").hp).toBe(MAX_HP - 4);
    const one = state({ a: H(0, 0), b: H(0, 2) });
    mech(one, "a").cards = { draw: [], hand: ["missile", "brace", "dash", "dash"], discard: [] };
    const r1 = resolveRound(one, { a: plan(missile(0, 2), missile(0, 2)) });
    expect(r1.plans.a[1].kind).toBe("idle");
    expect(mech(r1.after, "b").hp).toBe(MAX_HP - 2);
  });

  it("brace takes 1 off each hit and ignores shoves", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 1), c: H(0, 3) }), {
      a: plan(swipe(3)),
      c: plan(missile(0, 1)),
      b: plan(brace),
    });
    expect(mech(r.after, "b").pos).toEqual(H(0, 1));
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 2); // swipe 2-1=1, missile 2-1=1
  });

  it("a shove off the edge is a ring-out whatever the Structure", () => {
    const r = resolveRound(state({ a: H(0, -4), b: H(0, -5) }), { a: plan(jab(0)) });
    expect(mech(r.after, "b").alive).toBe(false);
    expect(r.after.winner).toBe("a");
    expect(ofType(r.events, "elim")[0].elims[0].cause).toBe("ringout");
  });

  it("a shove into an occupied plate doesn't move it and bumps both", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 1), c: H(0, 2) }), { a: plan(jab(3)) });
    expect(mech(r.after, "b").pos).toEqual(H(0, 1));
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 3); // jab 2 + bump
    expect(mech(r.after, "c").hp).toBe(MAX_HP - 1);
  });

  it("shoves from two directions pin the mech for a bump", () => {
    // b at (0,0); a north of it at (0,-1) jabs S; c south at (0,1) jabs N
    const r = resolveRound(state({ a: H(0, -1), b: [H(0, 0), 8], c: H(0, 1) }), { a: plan(jab(3)), c: plan(jab(0)) });
    expect(mech(r.after, "b").pos).toEqual(H(0, 0));
    expect(mech(r.after, "b").hp).toBe(8 - 2 - 2 - 1);
    expect(ofType(r.events, "push")[0].pinned).toEqual(["b"]);
  });

  it("strikes are simultaneous: two 1-Structure mechs trade and the draw is called", () => {
    const r = resolveRound(state({ a: [H(0, 0), 1], b: [H(0, 1), 1] }), { a: plan(swipe(3)), b: plan(swipe(0)) });
    expect(r.after.over).toBe(true);
    expect(r.after.draw).toBe(true);
  });

  it("a mutual kill goes to whoever had more Structure going in", () => {
    const r = resolveRound(state({ a: [H(0, 0), 2], b: [H(0, 2), 1] }), {
      a: plan(missile(0, 2)),
      b: plan(missile(0, 0)),
    });
    expect(r.after.winner).toBe("a");
  });

  it("in a career duel (evenOut) a mutual kill is always a draw, however much Structure they had", () => {
    const r = resolveRound(state({ a: [H(0, 0), 2], b: [H(0, 2), 1] }, { evenOut: true }), {
      a: plan(missile(0, 2)),
      b: plan(missile(0, 0)),
    });
    expect([r.after.over, r.after.winner, r.after.draw]).toEqual([true, null, true]);
    // one mech left standing still wins
    const w = resolveRound(state({ a: [H(0, 0), 3], b: [H(0, 2), 1] }, { evenOut: true }), { a: plan(missile(0, 2)) });
    expect([w.after.winner, w.after.draw]).toEqual(["a", false]);
  });

  it("a mech destroyed in slot 1 does nothing in slot 2", () => {
    const r = resolveRound(state({ a: [H(0, 0), 2], b: H(0, 2), c: H(3, -3) }), {
      b: plan(missile(0, 0), idle),
      a: plan(idle, missile(0, 2)),
    });
    expect(mech(r.after, "a").alive).toBe(false);
    expect(mech(r.after, "b").hp).toBe(MAX_HP);
  });

  it("slot 2 is planned from where slot 1 leaves you", () => {
    // a dashes S twice to (0,2) then missiles (0,4), which is 4 away from the start
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 4) }), { a: plan(dash(3, 2), missile(0, 4)) });
    expect(r.plans.a[1].kind).toBe("missile");
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 2);
  });
});

describe("cull protocol", () => {
  it("flags the outer ring after round 1 and drops it after round 2 (radius 5)", () => {
    let s = newMatch(["a", "b"], undefined, {}, "cards", { radius: 5 });
    let r = resolveRound(s, {});
    expect(r.after.flagged.length).toBe(30);
    expect(ofType(r.events, "flag")[0].ring).toBe(5);
    r = resolveRound(r.after, {});
    expect(r.after.maxRing).toBe(4);
    expect(r.after.flagged.length).toBe(24);
    expect(r.after.flagged.every((h) => ringOf(h) === 4)).toBe(true);
    s = r.after;
    expect(s.round).toBe(3);
  });

  it("starts the cull a round later per ring a smaller arena is short of 5", () => {
    let s = newMatch(["a", "b"], undefined, {}, "cards", { radius: 3 });
    expect(s.maxRing).toBe(3);
    s = resolveRound(s, {}).after;
    s = resolveRound(s, {}).after;
    expect(s.flagged.length).toBe(0);
    const r = resolveRound(s, {});
    expect(ofType(r.events, "flag")[0].ring).toBe(3);
  });

  it("rings out a mech standing on a dropping plate", () => {
    const r = resolveRound(state({ a: H(0, -5), b: H(0, 0) }, { flagged: ring(5) }), {});
    expect(mech(r.after, "a").alive).toBe(false);
    expect(r.after.winner).toBe("b");
  });

  it("drops ring 2 in two alternating halves, then stops at 7 plates", () => {
    // a and b sit safely in ring 1 bracing; follow the arena down from ring 3
    let s = state({ a: H(0, -1), b: H(0, 1) }, { maxRing: 3, flagged: ring(3) });
    const plates = () => hexesWithin(5).filter(existsIn(s)).length;
    s = resolveRound(s, { a: plan(brace, brace), b: plan(brace, brace) }).after;
    expect(s.maxRing).toBe(2);
    expect(plates()).toBe(19);
    // first half of ring 2: every other plate, so no two flagged plates touch
    expect(s.flagged.length).toBe(6);
    expect(s.flagged.every((h) => ringOf(h) === 2)).toBe(true);
    for (const x of s.flagged) for (const y of s.flagged) if (x !== y) expect(distance(x, y)).toBeGreaterThan(1);
    const firstHalf = s.flagged.map(key);
    s = resolveRound(s, { a: plan(brace, brace), b: plan(brace, brace) }).after;
    expect(plates()).toBe(13);
    expect(s.maxRing).toBe(2);
    expect(s.flagged.length).toBe(6);
    expect(s.flagged.some((h) => firstHalf.includes(key(h)))).toBe(false);
    s = resolveRound(s, { a: plan(brace, brace), b: plan(brace, brace) }).after;
    expect(plates()).toBe(7);
    expect(s.maxRing).toBe(1);
    expect(s.holes).toEqual([]);
    expect(s.flagged).toEqual([]);
    // nothing more ever falls
    for (let i = 0; i < 3 && !s.over; i++) s = resolveRound(s, { a: plan(brace, brace), b: plan(brace, brace) }).after;
    expect(plates()).toBe(7);
  });

  it("a half-dropped plate is a hole: dashes stop before it and shoves into it ring out", () => {
    // the first half of ring 2 is its six corners, the plates straight out from the centre
    const holes = ring(2).filter((_, i) => i % 2 === 0);
    expect(holes.some((h) => key(h) === "0,2")).toBe(true);
    const s0 = state({ a: H(0, 0), b: H(0, 1) }, { maxRing: 2, holes });
    expect(existsIn(s0)(H(0, 2))).toBe(false);
    const r = resolveRound(s0, { a: plan(jab(3)) });
    expect(mech(r.after, "b").alive).toBe(false);
    expect(r.after.winner).toBe("a");
    // you can't plan a dash into a hole
    const b = boardOf(s0);
    expect(aimActions(b, mech(s0, "a"), "dash", H(0, 1)).some((a) => a.dir === 3)).toBe(false);
    expect(aimActions(b, mech(s0, "a"), "dash", H(0, 0)).some((a) => a.dir === 3 && a.dist === 2)).toBe(false);
  });

  it("goes to a decision on Structure at the final bell", () => {
    let s = state({ a: [H(0, -1), 4], b: [H(0, 1), 3] }, { maxRing: 1, round: MAX_ROUNDS });
    const r = resolveRound(s, { a: plan(brace, brace), b: plan(brace, brace) });
    s = r.after;
    expect(s.over).toBe(true);
    expect(s.winner).toBe("a");
    expect(ofType(r.events, "end")[0].decision).toBe(true);
    const tie = resolveRound(state({ a: H(0, -1), b: H(0, 1) }, { maxRing: 1, round: MAX_ROUNDS }), {}).after;
    expect(tie.draw).toBe(true);
  });
});

describe("spawns", () => {
  it("places every pilot on a distinct plate inside the arena", () => {
    for (let n = 2; n <= 6; n++) {
      const s = newMatch(Array.from({ length: n }, (_, i) => `p${i}`));
      const keys = new Set(s.mechs.map((m) => key(m.pos)));
      expect(keys.size).toBe(n);
      expect(s.mechs.every((m) => ringOf(m.pos) === (s.radius <= 2 ? s.radius : s.radius - 1))).toBe(true);
    }
  });
});

describe("decks", () => {
  const total = (s: MatchState, id: string) => {
    const c = mech(s, id).cards!;
    return c.draw.length + c.hand.length + c.discard.length;
  };

  it("deals every pilot the basic deck and an opening hand of 4", () => {
    const s = newMatch(["a", "b"], 7);
    for (const m of s.mechs) {
      expect(m.cards!.hand.length).toBe(HAND_SIZE);
      expect(m.cards!.draw.length).toBe(BASIC_DECK.length - HAND_SIZE);
      expect([...m.cards!.hand, ...m.cards!.draw].sort()).toEqual([...BASIC_DECK].sort());
    }
  });

  it("shuffles the same way for the same seed and differently for another", () => {
    const hands = (seed: number) => newMatch(["a", "b"], seed).mechs.map((m) => m.cards!.draw.join()).join("/");
    expect(hands(42)).toBe(hands(42));
    const seen = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(hands));
    expect(seen.size).toBeGreaterThan(1);
  });

  it("turns a card that isn't in hand into PASS", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    mech(s, "a").cards = { draw: [], hand: ["brace", "brace", "swipe", "swipe"], discard: [] };
    const r = resolveRound(s, { a: plan(dash(3), swipe(3)) });
    expect(r.plans.a[0].kind).toBe("idle");
    expect(r.plans.a[1].kind).toBe("swipe");
  });

  it("keeps the hand between rounds and draws 1 a round, up to the limit", () => {
    let s = newMatch(["a", "b"], 3);
    expect(mech(s, "a").cards!.hand.length).toBe(4);
    // a full hand that plays nothing draws nothing
    s = resolveRound(s, { a: plan(idle, idle), b: plan(idle, idle) }).after;
    expect(mech(s, "a").cards!.hand.length).toBe(4);
    expect(mech(s, "a").cards!.discard.length).toBe(0);
  });

  it("played cards go to the discard pile, the rest stay in hand, and 1 card is drawn", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    mech(s, "a").cards = { draw: ["guard", "brace", "brace", "brace"], hand: ["dash", "swipe", "missile", "missile"], discard: [] };
    const r = resolveRound(s, { a: plan(dash(3), missile(0, 3)) });
    const c = mech(r.after, "a").cards!;
    expect([...c.discard].sort()).toEqual(["dash", "missile"]);
    expect([...c.hand].sort()).toEqual(["brace", "missile", "swipe"]);
    const d = ofType(r.events, "draw")[0].draws.find((x) => x.id === "a")!;
    expect(d).toMatchObject({ kind: "one", n: 1, hand: 3 });
  });

  it("a hand played out to nothing draws back up to the limit at the end of the round (auto-refill)", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    mech(s, "a").cards = { draw: ["brace", "brace", "brace", "brace", "brace"], hand: ["dash", "missile"], discard: [] };
    const r = resolveRound(s, { a: plan(dash(3), missile(0, 3)) });
    expect(mech(r.after, "a").cards!.hand.length).toBe(4);
    expect(mech(r.after, "a").st.reloads).toBe(1);
    expect(ofType(r.events, "draw")[0].draws.find((x) => x.id === "a")).toMatchObject({ kind: "clean", n: 4, hand: 4 });
    // a RECALIBRATE with an empty hand is still a RECALIBRATE: it repairs, and draws up to the limit
    const s2 = state({ a: [H(0, 0), 3], b: H(0, 3) });
    mech(s2, "a").cards = { draw: ["brace", "brace", "brace", "brace", "brace"], hand: [], discard: [] };
    const r2 = resolveRound(s2, { a: recalPlan() });
    expect(ofType(r2.events, "draw")[0].draws.find((x) => x.id === "a")).toMatchObject({ kind: "pass", n: 4, repaired: 1 });
  });

  it("with auto-refill off, an empty hand at the end of the round draws 1, like any other", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) }, { refill: false });
    mech(s, "a").cards = { draw: ["brace", "brace", "brace", "brace", "brace"], hand: ["dash", "missile"], discard: [] };
    const r = resolveRound(s, { a: plan(dash(3), missile(0, 3)) });
    expect(mech(r.after, "a").cards!.hand.length).toBe(1);
    expect(ofType(r.events, "draw")[0].draws.find((x) => x.id === "a")).toMatchObject({ kind: "one", n: 1, hand: 1 });
  });

  it("RECALIBRATE takes both actions; at the end of the round it repairs 1, discards the marked cards and draws back up", () => {
    const s = state({ a: [H(0, 0), 3], b: H(0, 3) });
    const a = mech(s, "a");
    a.cards = { draw: ["guard", "guard", "guard", "guard"], hand: ["dash", "missile", "swipe"], discard: [] };
    // nothing changes during planning
    const p = sanitizePlan(s, a, recalPlan(["swipe", "missile"]));
    expect(p).toEqual(recalPlan(["swipe", "missile"]));
    expect(a.cards.hand).toHaveLength(3);
    const r = resolveRound(s, { a: recalPlan(["swipe", "missile"]) });
    const after = mech(r.after, "a");
    expect(after.hp).toBe(4);
    expect([...after.cards!.hand].sort()).toEqual(["dash", "guard", "guard", "guard"]);
    expect([...after.cards!.discard].sort()).toEqual(["missile", "swipe"]);
    expect(after.st.passes).toBe(1);
    expect(after.st.recals).toEqual([3]);
    expect(ofType(r.events, "draw")[0].draws.find((x) => x.id === "a")).toEqual({
      id: "a", kind: "pass", n: 3, hand: 4, tossed: ["swipe", "missile"], repaired: 1, hp: 4,
    });
  });

  it("RECALIBRATE repairs no higher than full Structure, and a plan that also names a card is just the RECALIBRATE", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    const a = mech(s, "a");
    a.cards = { draw: ["guard"], hand: ["dash", "swipe"], discard: [] };
    // half a RECALIBRATE claims the other slot too
    expect(sanitizePlan(s, a, [{ kind: "idle", recal: true }, swipe(3)])).toEqual(recalPlan());
    expect(sanitizePlan(s, a, [dash(3), { kind: "idle", recal: true, toss: ["dash"] }])).toEqual(recalPlan(["dash"]));
    const r = resolveRound(s, { a: recalPlan() });
    expect(mech(r.after, "a").hp).toBe(MAX_HP);
    expect(ofType(r.events, "draw")[0].draws.find((x) => x.id === "a")).toMatchObject({ kind: "pass", repaired: 0, n: 1, hand: 3 });
  });

  it("RECALIBRATE only discards cards in the hand, and needs both actions free", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    const a = mech(s, "a");
    a.cards = { draw: ["guard", "guard", "guard", "guard"], hand: ["dash", "missile", "swipe", "brace"], discard: [] };
    expect(recalProblem(s, a)).toBeNull();
    expect(sanitizePlan(s, a, recalPlan(["jam", "swipe", "swipe"]))).toEqual(recalPlan(["swipe"]));
    // a charge from last round holds a slot: no RECALIBRATE, the slot it asked for stays empty
    a.st.charge = { action: { kind: "dash", dir: 0, dist: 1 }, round: 3, slot: 0 };
    expect(recalProblem(s, a)).toMatch(/both actions/);
    const p = sanitizePlan(s, a, recalPlan());
    expect(p[0].kind).toBe("wind");
    expect(p[1]).toEqual({ kind: "idle" });
    // so does an AP Instant spent this round
    a.st.charge = null;
    a.priv.spent = ["reboot"];
    expect(recalProblem(s, a)).toMatch(/both actions/);
    expect(sanitizePlan(s, a, recalPlan()).some((x) => x.recal)).toBe(false);
  });

  it("LURCH is off unless the match turns it on", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    const a = mech(s, "a");
    a.cards = { draw: ["guard"], hand: ["missile", "brace"], discard: [] };
    expect(sanitizePlan(s, a, plan(lurch("missile", 0)))[0].kind).toBe("idle");
    a.cards.hand = ["brace", "swipe"];
    expect(allPlans(s, a).some((p) => p.some((x) => x.kind === "lurch"))).toBe(false);
  });

  it("LURCH plays any card in the hand as a 1 plate move, and discards that card", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) }, { lurch: true });
    const a = mech(s, "a");
    a.cards = { draw: ["guard"], hand: ["missile", "brace"], discard: [] };
    const r = resolveRound(s, { a: plan(lurch("missile", 0), lurch("missile", 0)) });
    expect(r.plans.a[0]).toMatchObject({ kind: "lurch", of: "missile", cost: 1 });
    // one missile, one LURCH
    expect(r.plans.a[1].kind).toBe("idle");
    const after = mech(r.after, "a");
    expect(after.pos).toEqual(H(0, -1));
    expect(after.cards!.discard).toEqual(["missile"]);
    expect([...after.cards!.hand].sort()).toEqual(["brace", "guard"]);
    expect(after.played.at(-1)).toMatchObject({ card: "lurch" });
    // not a card that isn't held, and not in classic
    expect(sanitizePlan(s, a, plan(lurch("swipe", 0)))[0].kind).toBe("idle");
    expect(sanitizePlan({ ...s, mode: "classic" }, a, plan(lurch("missile", 0)))[0].kind).toBe("idle");
  });

  it("LURCH is SLOW: it moves after the Strike step, so it can't dodge a strike, and Echo can't repeat it", () => {
    const s = state({ a: H(0, 0), b: H(0, 1) }, { lurch: true });
    mech(s, "a").cards = { draw: [], hand: ["brace", "brace"], discard: [] };
    const r = resolveRound(s, { a: plan(lurch("brace", 5)), b: plan(jab(0)) });
    expect(mech(r.after, "a").hp).toBe(MAX_HP - 2);
    // it moves before the Effects step: the jab's shove then takes it one more plate north
    expect(mech(r.after, "a").pos).toEqual(H(-1, -1));
    // the move comes after the hits in the log
    const kinds = r.events.map((e) => e.t);
    expect(kinds.lastIndexOf("move")).toBeGreaterThan(kinds.indexOf("hits"));
    // a plain move, by contrast, gets out of the way
    const s2 = state({ a: H(0, 0), b: H(0, 1) });
    const r2 = resolveRound(s2, { a: plan(dash(5)), b: plan(jab(0)) });
    expect(mech(r2.after, "a").hp).toBe(MAX_HP);
    expect(echoable(mech(s, "a"), "lurch")).toBe(false);
  });

  it("with the top card shown, a pilot sees their own next draw, and only theirs", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) }, { peek: true });
    mech(s, "a").cards = { draw: ["guard", "missile"], hand: ["dash"], discard: [] };
    mech(s, "b").cards = { draw: ["swipe", "brace"], hand: ["dash"], discard: [] };
    const view = redactState(s, "a");
    expect(mech(view, "a").cards!.draw).toEqual([HIDDEN, "missile"]);
    expect(mech(view, "b").cards!.draw).toEqual([HIDDEN, HIDDEN]);
    // off: nothing shown
    expect(mech(redactState({ ...s, peek: false }, "a"), "a").cards!.draw).toEqual([HIDDEN, HIDDEN]);
  });

  it("reshuffles the discard pile when the draw pile runs out, and never loses a card", () => {
    let s = newMatch(["a", "b"], 3);
    for (let i = 0; i < 8; i++) {
      const a = mech(s, "a");
      const hand = a.cards!.hand.filter((c) => c === "brace");
      // play Braces when there are any, else pass: cards keep cycling through the piles
      const p = hand.length >= 2 ? plan(brace, brace) : hand.length ? plan(brace, idle) : plan(idle, idle);
      s = resolveRound(s, { a: p, b: plan(idle, idle) }).after;
      if (s.over) break;
      expect(total(s, "a")).toBe(BASIC_DECK.length);
    }
  });

  it("hides rivals' hands and every draw order from a viewer", () => {
    const s = newMatch(["a", "b"], 9);
    const v = redactState(s, "a");
    expect(mech(v, "a").cards!.hand).toEqual(mech(s, "a").cards!.hand);
    expect(mech(v, "b").cards!.hand.every((c) => c === HIDDEN)).toBe(true);
    expect(mech(v, "a").cards!.draw.every((c) => c === HIDDEN)).toBe(true);
    expect(mech(v, "b").cards!.hand.length).toBe(HAND_SIZE);
    // the real state is untouched
    expect(mech(s, "b").cards!.hand.includes(HIDDEN)).toBe(false);
  });

  it("checks deck lists against the deck-building rules", () => {
    const basics = new Set(["step", "jab", "potshot", "guard"] as const);
    expect(deckProblem(BASIC_DECK, basics)).toBeNull();
    expect(deckProblem(BASIC_DECK.slice(1), basics)).toMatch(/at least 8/);
    // stock cards go to 4 copies, so a bare 5-energy frame can still fill its 14-card minimum
    expect(deckProblem([...BASIC_DECK, "step"], basics)).toBeNull();
    expect(deckProblem([...BASIC_DECK, "step", "step"], basics)).toMatch(/at most 4/);
    expect(deckProblem([...BASIC_DECK, "dash"], basics)).toMatch(/needs its module/);
  });
});

describe("play record", () => {
  it("records every card played, with round and slot, and keeps it public", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    mech(s, "a").cards = { draw: ["brace", "brace", "brace", "brace"], hand: ["dash", "swipe", "missile", "missile"], discard: [] };
    const r = resolveRound(s, { a: plan(dash(3), missile(0, 3)), b: plan(idle, brace) });
    expect(mech(r.after, "a").played).toEqual([
      { round: 3, slot: 0, card: "dash" },
      { round: 3, slot: 1, card: "missile" },
    ]);
    expect(mech(r.after, "b").played).toEqual([{ round: 3, slot: 1, card: "brace" }]);
    expect(mech(s, "a").played).toEqual([]); // the input is untouched
    expect(mech(redactState(r.after, "b"), "a").played.length).toBe(2);
  });

  it("lists each pilot's whole deck, sorted, for everyone to see", () => {
    const v = redactState(newMatch(["a", "b"], 4), "a");
    expect(mech(v, "b").deckList).toEqual([...BASIC_DECK].sort());
  });
});

describe("classic mode", () => {
  it("deals no cards and allows every move", () => {
    const s = newMatch(["a", "b"], 5, {}, "classic");
    expect(s.mode).toBe("classic");
    expect(s.mechs.every((m) => !m.cards && !m.deckList)).toBe(true);
    const r = resolveRound(s, { a: plan(swipe(0), swipe(0)) });
    expect(r.plans.a.map((x) => x.kind)).toEqual(["swipe", "swipe"]);
  });

  it("fires the missile once per round", () => {
    const s = state({ a: H(0, 0), b: H(0, 2) }, { mode: "classic" });
    const r = resolveRound(s, { a: plan(missile(0, 2), missile(0, 2)) });
    expect(r.plans.a[1].kind).toBe("idle");
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 2);
    const plans = allPlans(s, mech(s, "a"));
    expect(plans.some((p) => p[0].kind === "missile" && p[1].kind === "missile")).toBe(false);
    expect(plans.some((p) => p[0].kind === "missile" && p[1].kind === "swipe")).toBe(true);
  });
});

describe("AI planning", () => {
  it("plans a 2-action card only as both actions of a round", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    const a = mech(s, "a");
    a.kit!.levels.fieldrepair = 1;
    a.cards = { draw: [], hand: ["fieldrepair", "step", "jab"], discard: [] };
    const plans = allPlans(s, a);
    expect(plans.some((p) => p[0].kind === "fieldrepair" && p[1].kind === "wind")).toBe(true);
    expect(plans.some((p) => p[0].kind === "fieldrepair" && p[1].kind !== "wind")).toBe(false);
    expect(plans.some((p) => p[1].kind === "fieldrepair")).toBe(false);
  });

  it("can't see its own draw order, bar the cards a Recalibrate put on top", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    const a = mech(s, "a");
    const draw = ["step", "jab", "potshot", "guard", "step", "jab", "potshot", "guard", "swipe", "brace"] as Action["kind"][];
    a.cards = { draw: [...draw], hand: [], discard: [] };
    a.priv.top = ["brace", "swipe"];
    const seen = new Set<string>();
    for (let seed = 1; seed <= 6; seed++) {
      const d = beliefState(s, "a", seed).mechs.find((m) => m.id === "a")!.cards!.draw;
      expect(d.slice(-2)).toEqual(["swipe", "brace"]);
      expect([...d].sort()).toEqual([...draw].sort());
      seen.add(d.join());
    }
    expect(seen.size).toBeGreaterThan(1);
    expect(a.cards.draw).toEqual(draw);
  });

  it("can rule out cards in a rival's discard pile (it is public)", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) });
    const b = mech(s, "b");
    b.deckList = ["jab", "railshot", "railshot", "step", "step"] as Action["kind"][];
    b.cards = { draw: ["step"], hand: ["jab", "step"], discard: ["railshot", "railshot"] };
    const seen = (count: boolean) => beliefState(s, "a", 1, count).mechs.find((m) => m.id === "b")!;
    expect(seen(false).deckList).toEqual(b.deckList);
    expect(seen(true).deckList).toEqual(["jab", "step", "step"]);
    expect(seen(true).cards).toBeUndefined();
  });

  it("deals a rival a hand from what the table can see, never from its real hand", () => {
    const make = (hand: Action["kind"][], draw: Action["kind"][]) => {
      const s = state({ a: H(0, 0), b: H(0, 3) });
      const b = mech(s, "b");
      b.deckList = ["jab", "railshot", "railshot", "step", "step", "guard"] as Action["kind"][];
      b.cards = { draw, hand, discard: ["railshot"] };
      return s;
    };
    const s1 = make(["step", "step"], ["jab", "railshot", "guard"]);
    const s2 = make(["jab", "guard"], ["step", "railshot", "step"]);
    const deal = (s: ReturnType<typeof make>) => dealRivals(s, beliefState(s, "a", 1), "a", mulberry32(7)).mechs.find((m) => m.id === "b")!.cards!;
    const d1 = deal(s1);
    expect(d1).toEqual(deal(s2));
    expect(d1.hand.length).toBe(2);
    expect([...d1.hand, ...d1.draw].sort()).toEqual(["guard", "jab", "railshot", "step", "step"]);
  });

  it("weighs a RECALIBRATE among its plans, with the cards it would discard", () => {
    const s = state({ a: [H(0, 0), 2], b: H(0, 4) });
    const a = mech(s, "a");
    a.cards = { draw: ["swipe", "dash", "brace", "missile"], hand: ["brace"], discard: [] };
    const plans = allPlans(s, a);
    expect(plans.some((p) => p[0].recal && p[1].recal)).toBe(true);
    // a charge holding a slot rules it out
    a.st.charge = { action: { kind: "dash", dir: 0, dist: 1 }, round: 3, slot: 0 };
    expect(allPlans(s, a).some((p) => p.some((x) => x.recal))).toBe(false);
  });

  it("plans a LURCH when it has no move card, flipping the card it would miss least", () => {
    const s = state({ a: H(0, 0), b: H(0, 3) }, { lurch: true });
    const a = mech(s, "a");
    a.cards = { draw: [], hand: ["brace", "swipe"], discard: [] };
    // first from the brace; a second LURCH can then only flip the swipe
    const lurches = allPlans(s, a).filter((p) => p[0].kind === "lurch").map((p) => p[0]);
    expect(lurches.length).toBeGreaterThan(0);
    expect(lurches.every((x) => x.of === "brace")).toBe(true);
    // and never two from one card
    expect(allPlans(s, a).some((p) => p[0].kind === "lurch" && p[1].kind === "brace")).toBe(false);
    // with a move card in hand it moves with that instead
    a.cards.hand = ["brace", "dash"];
    expect(allPlans(s, a).some((p) => p.some((x) => x.kind === "lurch"))).toBe(false);
  });
});
