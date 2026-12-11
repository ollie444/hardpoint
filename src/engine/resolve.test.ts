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
  legalActions,
  existsIn,
  MAX_HP,
  MAX_ROUNDS,
  key,
  distance,
} from "./index";

const H = (q: number, r: number): Hex => ({ q, r });
const idle: Action = { kind: "idle" };
const brace: Action = { kind: "brace" };
const dash = (dir: number, dist = 1): Action => ({ kind: "dash", dir, dist });
const swipe = (dir: number): Action => ({ kind: "swipe", dir });
const missile = (q: number, r: number): Action => ({ kind: "missile", target: { q, r } });
const plan = (a: Action, b: Action = idle): Plan => [a, b];

// directions: 0 N (0,-1)  1 NE (1,-1)  2 SE (1,0)  3 S (0,1)  4 SW (-1,1)  5 NW (-1,0)

function state(mechs: Record<string, Hex | [Hex, number]>, opts: Partial<MatchState> = {}): MatchState {
  return {
    radius: 5,
    maxRing: 5,
    holes: [],
    flagged: [],
    round: 3,
    over: false,
    winner: null,
    draw: false,
    mechs: Object.entries(mechs).map(([id, v]) => {
      const [pos, hp] = Array.isArray(v) ? v : [v, MAX_HP];
      return { id, pos, hp, alive: true, facing: 0 };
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

  it("offers 31 actions from the open middle of the arena, 30 when the missile is spent", () => {
    const s = state({ a: H(0, 0) });
    expect(legalActions(H(0, 0), existsIn(s), false).length).toBe(1 + 12 + 6 + 18);
    expect(legalActions(H(0, 0), existsIn(s), true).length).toBe(1 + 12 + 6);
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
  it("swipe hits the 3-plate arc for 1 and shoves each plate straight away", () => {
    // a at centre swipes S (3): arc is SE (1,0), S (0,1), SW (-1,1)
    const r = resolveRound(state({ a: H(0, 0), b: H(1, 0), c: H(0, 1), d: H(-1, 1) }), { a: plan(swipe(3)) });
    expect(mech(r.after, "b").pos).toEqual(H(2, 0));
    expect(mech(r.after, "c").pos).toEqual(H(0, 2));
    expect(mech(r.after, "d").pos).toEqual(H(-2, 2));
    for (const id of ["b", "c", "d"]) expect(mech(r.after, id).hp).toBe(MAX_HP - 1);
  });

  it("dash resolves before strikes, so dashing out dodges", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 2) }), { a: plan(missile(0, 2)), b: plan(dash(2)) });
    expect(mech(r.after, "b").hp).toBe(MAX_HP);
  });

  it("dashing into a missile's plate gets hit", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 3) }), { a: plan(missile(0, 2)), b: plan(dash(0)) });
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 2);
  });

  it("missile can only fire once per round", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 2) }), { a: plan(missile(0, 2), missile(0, 2)) });
    expect(r.plans.a[1].kind).toBe("idle");
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 2);
  });

  it("brace takes 1 off each hit and ignores shoves", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 1), c: H(0, 3) }), {
      a: plan(swipe(3)),
      c: plan(missile(0, 1)),
      b: plan(brace),
    });
    expect(mech(r.after, "b").pos).toEqual(H(0, 1));
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 1); // swipe 1-1=0, missile 2-1=1
  });

  it("a shove off the edge is a ring-out whatever the Structure", () => {
    const r = resolveRound(state({ a: H(0, -4), b: H(0, -5) }), { a: plan(swipe(0)) });
    expect(mech(r.after, "b").alive).toBe(false);
    expect(r.after.winner).toBe("a");
    expect(ofType(r.events, "elim")[0].elims[0].cause).toBe("ringout");
  });

  it("a shove into an occupied plate doesn't move it and bumps both", () => {
    const r = resolveRound(state({ a: H(0, 0), b: H(0, 1), c: H(0, 2) }), { a: plan(swipe(3)) });
    expect(mech(r.after, "b").pos).toEqual(H(0, 1));
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 2); // swipe + bump
    expect(mech(r.after, "c").hp).toBe(MAX_HP - 1);
  });

  it("shoves from two directions pin the mech for a bump", () => {
    // b at (0,0); a north of it at (0,-1) swipes S; c south at (0,1) swipes N
    const r = resolveRound(state({ a: H(0, -1), b: H(0, 0), c: H(0, 1) }), { a: plan(swipe(3)), c: plan(swipe(0)) });
    expect(mech(r.after, "b").pos).toEqual(H(0, 0));
    expect(mech(r.after, "b").hp).toBe(MAX_HP - 3);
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
  it("flags the outer ring after round 1 and drops it after round 2", () => {
    let s = newMatch(["a", "b"]);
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
    const r = resolveRound(s0, { a: plan(swipe(3)) });
    expect(mech(r.after, "b").alive).toBe(false);
    expect(r.after.winner).toBe("a");
    // you can't plan a dash into a hole
    const ex = existsIn(s0);
    expect(legalActions(H(0, 1), ex, false).some((a) => a.kind === "dash" && a.dir === 3)).toBe(false);
    expect(legalActions(H(0, 0), ex, false).some((a) => a.kind === "dash" && a.dir === 3 && a.dist === 2)).toBe(false);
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
      expect(s.mechs.every((m) => ringOf(m.pos) === s.radius - 1)).toBe(true);
    }
  });
});
