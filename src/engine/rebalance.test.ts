import { describe, expect, it } from "vitest";
import {
  type Action,
  type Hex,
  type MatchState,
  type Mech,
  type Plan,
  type GameEvent,
  resolveRound,
  freshStatus,
  freshPrivate,
  stockKit,
  sanitizePlan,
  key,
  lockedSlots,
  extraKind,
  aimOk,
  aimOf,
  boardOf,
} from "./index";

// directions: 0 N (0,-1)  1 NE (1,-1)  2 SE (1,0)  3 S (0,1)  4 SW (-1,1)  5 NW (-1,0)
const H = (q: number, r: number): Hex => ({ q, r });
const idle: Action = { kind: "idle" };
const A = (kind: string, rest: Partial<Action> = {}): Action => ({ kind, ...rest });
const plan = (a: Action, b: Action = idle, c?: Action): Plan => (c ? [a, b, c] : [a, b]);

interface P {
  at: Hex;
  hp?: number;
  max?: number;
  /** Cards the kit may play, by level. */
  cards?: Record<string, number>;
  passives?: Record<string, number>;
  trait?: string;
  hand?: string[];
}

function mk(id: string, p: P): Mech {
  const kit = stockKit();
  kit.levels = { ...kit.levels, ...(p.cards ?? {}) };
  kit.passives = { ...(p.passives ?? {}) };
  kit.trait = p.trait ?? null;
  const max = p.max ?? 8;
  const hp = p.hp ?? max;
  const m: Mech = { id, pos: p.at, hp, maxHp: max, alive: true, facing: 0, played: [], kit, st: freshStatus(max), priv: freshPrivate() };
  if (p.hand) m.cards = { draw: ["step", "step", "step", "step", "step", "step"], hand: [...p.hand], discard: [] };
  return m;
}

function arena(specs: Record<string, P>, opts: Partial<MatchState> = {}): MatchState {
  return {
    mode: "cards",
    venue: "pit",
    radius: 5,
    maxRing: 5,
    holes: [],
    voids: [],
    terrain: [],
    objects: [],
    flagged: [],
    round: 3,
    over: false,
    winner: null,
    draw: false,
    rng: 7,
    objectSeq: 0,
    mechs: Object.entries(specs).map(([id, p]) => mk(id, p)),
    ...opts,
  };
}

const mech = (s: MatchState, id: string) => s.mechs.find((m) => m.id === id)!;
const hp = (s: MatchState, id: string) => mech(s, id).hp;
const pos = (s: MatchState, id: string) => mech(s, id).pos;
const ofType = <T extends GameEvent["t"]>(ev: GameEvent[], t: T) => ev.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);
const run = (s: MatchState, plans: Record<string, Plan>) => resolveRound(s, plans);

describe("timing: FAST, PRIORITY and SLOW", () => {
  it("a FAST attack lands before the rival moves; a plain one misses a mech that moves away", () => {
    const s = arena({ a: { at: H(0, 0), cards: { grab: 1 } }, b: { at: H(0, 1) } });
    // a plain Jab: b steps away first
    const r = run(s, { a: plan(A("jab", { dir: 3 })), b: plan(A("step", { dir: 3, dist: 1 })) });
    expect(hp(r.after, "b")).toBe(8);
    // GRAPPLE is FAST: it holds b before b can step
    const r2 = run(s, { a: plan(A("grab", { dir: 3 })), b: plan(A("step", { dir: 3, dist: 1 })) });
    expect(pos(r2.after, "b")).toEqual(H(0, 1));
  });

  it("PRIORITY attacks land after moves but before plain attacks: a Stunning Fist cancels a Jab", () => {
    const s = arena({ a: { at: H(0, 0), cards: { stun: 1 } }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("stun", { dir: 3 })), b: plan(A("jab", { dir: 0 })) });
    expect(hp(r.after, "b")).toBe(6);
    expect(hp(r.after, "a")).toBe(8);
  });

  it("SLOW moves go after every attack: Grapple Hook can't dodge, but a plain Dash can", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 2), cards: { zipline: 1, dash: 1 } } });
    const potshot = A("potshot", { targets: [H(0, 2), H(1, 1)] });
    const r = run(s, { a: plan(potshot), b: plan(A("zipline", { dir: 2, dist: 2 })) });
    expect(hp(r.after, "b")).toBe(7);
    expect(pos(r.after, "b")).toEqual(H(2, 2));
    const r2 = run(s, { a: plan(potshot), b: plan(A("dash", { dir: 2, dist: 2 })) });
    expect(hp(r2.after, "b")).toBe(8);
  });

  it("Reflex Core (Kestrel) moves first: it gets out of a plate before a plain mover arrives", () => {
    const s = arena({ a: { at: H(0, 0), passives: { reflexcore: 1 } }, b: { at: H(0, 2) } });
    // b walks into a's plate as a leaves it: both move, as a goes first
    const r = run(s, { a: plan(A("step", { dir: 0, dist: 1 })), b: plan(A("step", { dir: 0, dist: 1 })) });
    expect(pos(r.after, "a")).toEqual(H(0, -1));
    expect(pos(r.after, "b")).toEqual(H(0, 1));
  });

  it("Quickstep makes the next attack this round FAST, and it deals +1 to the first mech it hits", () => {
    const s = arena({ a: { at: H(0, 0), cards: { quickstep: 1 } }, b: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("quickstep", { dir: 3, dist: 1 }), A("jab", { dir: 3 })), b: plan(idle, A("step", { dir: 2, dist: 1 })) });
    expect(hp(r.after, "b")).toBe(5);
    // only the first mech, and only this round
    const s2 = arena({ a: { at: H(0, 0), cards: { quickstep: 1, swipe: 1 } }, b: { at: H(0, 2) }, c: { at: H(1, 1) } });
    const r2 = run(s2, { a: plan(A("quickstep", { dir: 3, dist: 1 }), A("swipe", { dir: 3 })) });
    expect([hp(r2.after, "b"), hp(r2.after, "c")].sort()).toEqual([5, 6]);
    const r3 = run(run(s, { a: plan(A("quickstep", { dir: 3, dist: 1 })) }).after, { a: plan(A("jab", { dir: 3 })) });
    expect(hp(r3.after, "b")).toBe(6);
  });

  it("PUSHes come last in an action, after every hit", () => {
    // a jabs b south while c's potshot covers b's plate: b is hit where it stood, then pushed
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1) }, c: { at: H(0, 3) } });
    const r = run(s, { a: plan(A("jab", { dir: 3 })), c: plan(A("potshot", { targets: [H(0, 1), H(1, 1)] })) });
    expect(hp(r.after, "b")).toBe(5);
    expect(pos(r.after, "b")).toEqual(H(0, 2));
  });
});

describe("damage rules", () => {
  it("reductions don't stack: the biggest one counts", () => {
    const s = arena({ a: { at: H(0, 0), cards: { cut: 1 } }, b: { at: H(0, 1), trait: "citadel" } });
    // Citadel 1 and DEFEND 1: still 1 off
    const r = run(s, { a: plan(A("jab", { dir: 3 })), b: plan(A("guard")) });
    expect(hp(r.after, "b")).toBe(7);
  });

  it("FORTIFY takes 2 off (3 at Mk II) and holds you in place", () => {
    const s = arena({ a: { at: H(0, 0), cards: { swipe: 2 } }, b: { at: H(0, 1), cards: { fortify: 1 } } });
    const r = run(s, { a: plan(A("swipe", { dir: 3 })), b: plan(A("fortify")) });
    expect(hp(r.after, "b")).toBe(7);
    const r2 = run(s, { a: plan(A("jab", { dir: 3 })), b: plan(A("fortify")) });
    expect(pos(r2.after, "b")).toEqual(H(0, 1));
    expect(hp(r2.after, "b")).toBe(8);
  });

  it("damage that can't be reduced ignores DEFEND and ENDURE, but not blocks", () => {
    const s = arena({ a: { at: H(0, 0), cards: { cut: 1 } }, b: { at: H(0, 1), cards: { endure: 1, parry: 1 } } });
    expect(hp(run(s, { a: plan(A("cut", { dir: 3 })), b: plan(A("guard")) }).after, "b")).toBe(5);
    expect(hp(run(s, { a: plan(A("cut", { dir: 3 })), b: plan(A("endure")) }).after, "b")).toBe(5);
    expect(hp(run(s, { a: plan(A("cut", { dir: 3 })), b: plan(A("parry")) }).after, "b")).toBe(8);
  });

  it("ENDURE: each hit deals at most 1 until the round ends; Mk II can't be PUSHed", () => {
    const s = arena({ a: { at: H(0, 0), cards: { allin: 1 } }, b: { at: H(0, 1), cards: { endure: 2 } } });
    const r = run(s, { a: plan(idle, A("allin", { dir: 3, x: 2 })), b: plan(A("endure")) });
    expect(hp(r.after, "b")).toBe(7);
    expect(pos(r.after, "b")).toEqual(H(0, 1));
  });

  it("ENDURE Mk I: PUSHes move you 1 tile less", () => {
    const s = arena({ a: { at: H(0, 0), cards: { kick: 1 } }, b: { at: H(0, 1), cards: { endure: 1 } } });
    const far = pos(run(s, { a: plan(A("kick", { dir: 3 })) }).after, "b").r;
    expect(far).toBeGreaterThan(1);
    expect(pos(run(s, { a: plan(A("kick", { dir: 3 })), b: plan(A("endure")) }).after, "b")).toEqual(H(0, far - 1));
    // a PUSH 1 doesn't move you at all
    expect(pos(run(s, { a: plan(idle, A("jab", { dir: 3 })), b: plan(A("endure")) }).after, "b")).toEqual(H(0, 1));
  });

  it("a bump deals 1 to both; Shock Absorbers (Bastion) take none", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), passives: { shockabsorbers: 1 } }, c: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("jab", { dir: 3 })) });
    expect(hp(r.after, "b")).toBe(6);
    expect(hp(r.after, "c")).toBe(7);
  });
});

describe("2-action cards", () => {
  it("fill both actions of one round, from the first slot only", () => {
    const s = arena({ a: { at: H(0, 0), hp: 5, cards: { fieldrepair: 1 }, hand: ["fieldrepair", "step", "jab"] } });
    const a = mech(s, "a");
    expect(sanitizePlan(s, a, [A("fieldrepair"), A("step", { dir: 0, dist: 1 })]).map((x) => x.kind)).toEqual(["fieldrepair", "wind"]);
    expect(sanitizePlan(s, a, [A("step", { dir: 0, dist: 1 }), A("fieldrepair")])[1].kind).toBe("idle");
    const r = run(s, { a: [A("fieldrepair"), idle] });
    expect(hp(r.after, "a")).toBe(6);
    expect(mech(r.after, "a").st.charge).toBeNull();
    expect(lockedSlots(r.after, mech(r.after, "a"))).toBe(0);
  });

  it("WINGS: nothing can damage or PUSH you in the air, and you land in the second action's Move step", () => {
    const s = arena({ a: { at: H(0, 0), cards: { flutter: 1 } }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("flutter", { target: H(1, -1) })), b: plan(A("jab", { dir: 0 }), A("jab", { dir: 0 })) });
    expect(hp(r.after, "a")).toBe(8);
    expect(pos(r.after, "a")).toEqual(H(1, -1));
  });

  it("LOCKDOWN: no damage and no moving all round; Mk II repairs 1 at the end", () => {
    const s = arena({ a: { at: H(0, 0), hp: 6, cards: { lockdown: 2 } }, b: { at: H(0, 1), cards: { allin: 1 } } });
    const r = run(s, { a: plan(A("lockdown")), b: plan(A("allin", { dir: 0, x: 2 }), A("jab", { dir: 0 })) });
    expect(hp(r.after, "a")).toBe(7);
    expect(pos(r.after, "a")).toEqual(H(0, 0));
  });

  it("HELLFIRE hits a random half of the plates within 2, then the rest, and never you", () => {
    const s = arena({ a: { at: H(0, 0), cards: { hellfire: 1 } }, b: { at: H(0, 1) }, c: { at: H(2, 0) } });
    const r = run(s, { a: plan(A("hellfire")) });
    const tiles = ofType(r.events, "strikes").flatMap((e) => e.strikes).filter((x) => x.move === "hellfire").map((x) => x.tiles.map(key));
    expect(tiles.length).toBe(2);
    expect(tiles[0].length + tiles[1].length).toBe(18);
    expect(new Set([...tiles[0], ...tiles[1]]).size).toBe(18);
    expect(hp(r.after, "a")).toBe(8);
    expect(hp(r.after, "b")).toBe(6);
    expect(hp(r.after, "c")).toBe(6);
  });

  it("HELLFIRE Mk II: a third volley lands next round at plates everyone can see now, and you still take both actions", () => {
    const s = arena({ a: { at: H(0, 0), cards: { hellfire: 2 } }, b: { at: H(0, 4) } });
    const r = run(s, { a: plan(A("hellfire")) });
    const a1 = mech(r.after, "a");
    expect(a1.st.charge).toBeNull();
    expect(a1.st.salvo).toMatchObject({ round: 4 });
    expect(a1.st.salvo!.tiles.length).toBe(9);
    expect(lockedSlots(r.after, a1)).toBe(0);
    const r2 = run(r.after, { a: plan(A("step", { dir: 0, dist: 1 }), A("step", { dir: 0, dist: 1 })) });
    expect(r2.plans.a.map((x) => x.kind)).toEqual(["step", "step"]);
    expect(pos(r2.after, "a")).toEqual(H(0, -2));
    const vol = ofType(r2.events, "strikes").flatMap((e) => e.strikes).filter((x) => x.move === "hellfire");
    expect(vol.map((x) => x.tiles.map(key).sort())).toEqual([a1.st.salvo!.tiles.map(key).sort()]);
    // it lands once, and it hits a mech that stays on one of those plates for 2, whatever its owner does
    expect(mech(r2.after, "a").st.salvo).toBeUndefined();
    const stand = structuredClone(r.after);
    mech(stand, "b").pos = { ...a1.st.salvo!.tiles[0] };
    const r3 = run(stand, { a: plan(A("guard"), A("guard")) });
    expect(hp(r3.after, "b")).toBe(6);
    // a mech destroyed before then never fires it
    mech(stand, "a").alive = false;
    expect(hp(run(stand, {}).after, "b")).toBe(8);
  });
});

describe("movement cards", () => {
  it("Dash goes 1-2 tiles in a LINE (1-3 at Mk II); Leap jumps exactly 2 over anything", () => {
    const s = arena({ a: { at: H(0, 0), cards: { dash: 2, leap: 1 } }, b: { at: H(0, -1) } });
    const b = boardOf(s);
    const a = mech(s, "a");
    expect(aimOk(b, a, A("dash", { dir: 3, dist: 3 }), a.pos)).toBe(true);
    expect(aimOk(b, a, A("leap", { target: H(0, -2) }), a.pos)).toBe(true);
    expect(aimOk(b, a, A("leap", { target: H(0, 1) }), a.pos)).toBe(false);
    const r = run(s, { a: plan(A("leap", { target: H(0, -2) })) });
    expect(pos(r.after, "a")).toEqual(H(0, -2));
  });

  it("Grapple Hook: bumps deal you no damage; Mk II, the mech you bump takes 2", () => {
    const s = arena({ a: { at: H(0, 0), cards: { zipline: 2 } }, b: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("zipline", { dir: 3, dist: 3 })) });
    expect(pos(r.after, "a")).toEqual(H(0, 1));
    expect(hp(r.after, "a")).toBe(8);
    expect(hp(r.after, "b")).toBe(6);
  });

  it("Barge pushes a mech in the way 1 and hurts it for 1", () => {
    const s = arena({ a: { at: H(0, 0), cards: { bulldoze: 1 } }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("bulldoze", { dir: 3, dist: 1 })) });
    expect(pos(r.after, "a")).toEqual(H(0, 1));
    expect(pos(r.after, "b")).toEqual(H(0, 2));
    expect(hp(r.after, "b")).toBe(7);
    expect(hp(r.after, "a")).toBe(8);
  });

  it("Ram hits the first mech it reaches for 2 and PUSHes it 1; you take 1 only if you reach one (Mk II: never)", () => {
    const s = arena({ a: { at: H(0, 0), cards: { ram: 1 } }, b: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("ram", { dir: 3, dist: 3 })) });
    expect(pos(r.after, "a")).toEqual(H(0, 1));
    expect(hp(r.after, "b")).toBe(6);
    expect(pos(r.after, "b")).toEqual(H(0, 3));
    expect(hp(r.after, "a")).toBe(7);
    expect(hp(run(s, { a: plan(A("ram", { dir: 0, dist: 3 })) }).after, "a")).toBe(8);
    mech(s, "a").kit!.levels.ram = 2;
    expect(hp(run(s, { a: plan(A("ram", { dir: 3, dist: 3 })) }).after, "a")).toBe(8);
    expect(hp(run(s, { a: plan(A("ram", { dir: 0, dist: 3 })) }).after, "a")).toBe(8);
  });

  it("Teleport is SLOW and cancelled by damage that action (Mk II: not)", () => {
    const s = arena({ a: { at: H(0, 0), cards: { blink: 1 } }, b: { at: H(0, 2) } });
    const shot = A("potshot", { targets: [H(0, 0), H(2, 0)] });
    const r = run(s, { a: plan(A("blink", { target: H(3, -3) })), b: plan(shot) });
    expect(hp(r.after, "a")).toBe(7);
    expect(pos(r.after, "a")).toEqual(H(0, 0));
    mech(s, "a").kit!.levels.blink = 2;
    const r2 = run(s, { a: plan(A("blink", { target: H(3, -3) })), b: plan(shot) });
    expect(pos(r2.after, "a")).toEqual(H(3, -3));
  });

  it("Trance: the first hit that action deals nothing, and you step toward the centre", () => {
    const s = arena({ a: { at: H(0, 2), cards: { trance: 1 } }, b: { at: H(0, 3) } });
    const r = run(s, { a: plan(A("trance")), b: plan(A("jab", { dir: 0 })) });
    expect(hp(r.after, "a")).toBe(8);
    expect(pos(r.after, "a")).toEqual(H(0, 1));
  });

  it("Trance Mk II also covers an empty action straight after it", () => {
    const s = arena({ a: { at: H(0, 2), cards: { trance: 2 } }, b: { at: H(0, 3) } });
    const r = run(s, { a: plan(A("trance")), b: plan(idle, A("jab", { dir: 0 })) });
    expect(hp(r.after, "a")).toBe(8);
    mech(s, "a").kit!.levels.trance = 1;
    expect(hp(run(s, { a: plan(A("trance")), b: plan(idle, A("jab", { dir: 0 })) }).after, "a")).toBe(6);
  });
});

describe("melee cards", () => {
  it("Kick: 1 damage, PUSH 2 (3 at Mk II)", () => {
    const s = arena({ a: { at: H(0, 0), cards: { kick: 2 } }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("kick", { dir: 3 })) });
    expect(hp(r.after, "b")).toBe(7);
    expect(pos(r.after, "b")).toEqual(H(0, 4));
  });

  it("Pass Cut moves exactly 2 and hits the mech it passes for 1", () => {
    const s = arena({ a: { at: H(0, 0), cards: { passcut: 1 } }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("passcut", { target: H(0, 2) })) });
    expect(pos(r.after, "a")).toEqual(H(0, 2));
    expect(hp(r.after, "b")).toBe(7);
  });

  it("Clamp Hands: mechs hit can't move under their own power until the round ends, or the holder is hurt", () => {
    const s = arena({ a: { at: H(0, 0), cards: { grab: 1 } }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("grab", { dir: 3 })), b: plan(A("step", { dir: 3, dist: 1 }), A("step", { dir: 3, dist: 1 })) });
    expect(pos(r.after, "b")).toEqual(H(0, 1));
    // the hold ends with the round (Mk I)
    const r2 = run(r.after, { b: plan(A("step", { dir: 3, dist: 1 })) });
    expect(pos(r2.after, "b")).toEqual(H(0, 2));
    // a hurt holder lets go
    const c = arena({ a: { at: H(0, 0), cards: { grab: 1 } }, b: { at: H(0, 1) }, c: { at: H(0, -2) } });
    const r3 = run(c, { a: plan(A("grab", { dir: 3 })), c: plan(A("potshot", { targets: [H(0, 0), H(1, -1)] })), b: plan(idle, A("step", { dir: 3, dist: 1 })) });
    expect(pos(r3.after, "b")).toEqual(H(0, 2));
  });

  it("Pummel hits 2 tiles side by side (an arc of 3 at Mk II) for 2 and PUSH 1", () => {
    // side by side: the tile it faces and the next one clockwise (S and SW here)
    const s = arena({ a: { at: H(0, 0), cards: { haymaker: 1 } }, b: { at: H(0, 1) }, c: { at: H(1, 0) } });
    const r = run(s, { a: plan(A("haymaker", { dir: 3 })) });
    expect([hp(r.after, "b"), hp(r.after, "c")]).toEqual([6, 8]);
    mech(s, "a").kit!.levels.haymaker = 2;
    const r2 = run(s, { a: plan(A("haymaker", { dir: 3 })) });
    expect([hp(r2.after, "b"), hp(r2.after, "c")]).toEqual([6, 6]);
  });

  it("Whirling Blades Mk II, played first, hits again as the second action ends", () => {
    const s = arena({ a: { at: H(0, 0), cards: { whirl: 2 } }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("whirl")) });
    expect(hp(r.after, "b")).toBe(6);
    mech(s, "a").kit!.levels.whirl = 1;
    expect(hp(run(s, { a: plan(A("whirl")) }).after, "b")).toBe(7);
  });

  it("Katana: 3 damage that can't be reduced; Mk II also hits the tile behind", () => {
    const s = arena({ a: { at: H(0, 0), cards: { cut: 2 } }, b: { at: H(0, 1) }, c: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("cut", { dir: 3 })), b: plan(A("guard")) });
    expect(hp(r.after, "b")).toBe(5);
    expect(hp(r.after, "c")).toBe(5);
  });

  it("Stunning Fist cancels what's left of the mech's action, or its next one; Mk II takes its first action next round", () => {
    const s = arena({ a: { at: H(0, 0), cards: { stun: 2 } }, b: { at: H(0, 1) } });
    // b's first action was a move that already went: the stun takes its second action
    const r = run(s, { a: plan(A("stun", { dir: 3 })), b: plan(A("guard"), A("jab", { dir: 0 })) });
    expect(hp(r.after, "a")).toBe(8);
    expect(mech(r.after, "b").st.jammed).toBe(true);
  });

  it("All In: pick X, 2X+1 damage and PUSH X; you take X only if it hits (1 less at Mk II)", () => {
    const s = arena({ a: { at: H(0, 0), cards: { allin: 1 } }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("allin", { dir: 3, x: 2 })) });
    expect(hp(r.after, "b")).toBe(3);
    expect(pos(r.after, "b")).toEqual(H(0, 3));
    expect(hp(r.after, "a")).toBe(6);
    expect(hp(run(s, { a: plan(A("allin", { dir: 0, x: 2 })) }).after, "a")).toBe(8);
  });

  it("Scrap Burst hits every neighbour for 3 and PUSH 1, and costs you 2 if it hits a mech (1 at Mk II)", () => {
    const s = arena({ a: { at: H(0, 0), cards: { scrapburst: 1 } }, b: { at: H(0, 1) }, c: { at: H(1, -1) } });
    const r = run(s, { a: plan(A("scrapburst")) });
    expect([hp(r.after, "b"), hp(r.after, "c"), hp(r.after, "a")]).toEqual([5, 5, 6]);
    expect(pos(r.after, "b")).toEqual(H(0, 2));
    // nobody next to you: it costs nothing
    const alone = arena({ a: { at: H(0, 0), cards: { scrapburst: 1 } }, b: { at: H(0, 3) } });
    expect(hp(run(alone, { a: plan(A("scrapburst")) }).after, "a")).toBe(8);
    mech(s, "a").kit!.levels.scrapburst = 2;
    expect(hp(run(s, { a: plan(A("scrapburst")) }).after, "a")).toBe(7);
  });

  it("Cyclone is SLOW (PRIORITY at Mk II)", () => {
    const s = arena({ a: { at: H(0, 0), cards: { cyclone: 1 } }, b: { at: H(0, 1) } });
    // b steps away before the SLOW spin lands
    expect(hp(run(s, { a: plan(A("cyclone")), b: plan(A("step", { dir: 3, dist: 1 })) }).after, "b")).toBe(8);
    mech(s, "a").kit!.levels.cyclone = 2;
    // PRIORITY still lands after moves, but before b's own Jab
    const r = run(s, { a: plan(A("cyclone")), b: plan(A("jab", { dir: 0 })) });
    expect(hp(r.after, "b")).toBe(6);
  });

  it("Earthquake Mk II reaches 2 damage at range 2 and 1 at range 3", () => {
    const s = arena({ a: { at: H(0, 0), cards: { quake: 2 } }, b: { at: H(0, 1) }, c: { at: H(0, -2) }, d: { at: H(3, 0) } });
    const r = run(s, { a: plan(A("quake")) });
    expect([hp(r.after, "b"), hp(r.after, "c"), hp(r.after, "d")]).toEqual([5, 6, 7]);
  });

  it("Vendetta: 1 damage +1 per missing Structure (6 at most), and you take 1", () => {
    const s = arena({ a: { at: H(0, 0), hp: 5, cards: { vendetta: 1 } }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("vendetta", { dir: 3 })) });
    expect(hp(r.after, "b")).toBe(4);
    expect(hp(r.after, "a")).toBe(4);
  });

  it("Issen: 4 to each of the 2 tiles in front, or 2 once you've lost Structure this round", () => {
    const s = arena({ a: { at: H(0, 0), cards: { issen: 1 } }, b: { at: H(0, 1) }, c: { at: H(0, 2) }, d: { at: H(0, -2) } });
    const r = run(s, { a: plan(A("issen", { dir: 3 })) });
    expect([hp(r.after, "b"), hp(r.after, "c")]).toEqual([4, 4]);
    const r2 = run(s, { a: plan(idle, A("issen", { dir: 3 })), d: plan(A("potshot", { targets: [H(0, 0), H(1, -1)] })) });
    expect(hp(r2.after, "b")).toBe(6);
  });

  it("Issen: once PARRY or IRON STANCE stops a hit, the next one deals full damage even if you've lost Structure", () => {
    for (const block of ["parry", "stance"]) {
      const s = arena({ a: { at: H(0, 0), cards: { issen: 1, [block]: 1 } }, b: { at: H(0, 1) }, d: { at: H(0, -2) } });
      const shoot = A("potshot", { targets: [H(0, 0), H(1, -1)] });
      const after = run(s, { a: plan(A(block)), b: plan(A("jab", { dir: 0 })) }).after;
      expect(mech(after, "a").st.focus).toBe(true);
      mech(after, "b").pos = H(0, 1);
      const r = run(after, { a: plan(idle, A("issen", { dir: 3 })), d: plan(shoot) });
      expect([block, hp(r.after, "a") < mech(after, "a").hp, mech(after, "b").hp - hp(r.after, "b")]).toEqual([block, true, 4]);
      // one ISSEN only
      expect(mech(r.after, "a").st.focus).toBe(false);
      // a stance that stopped nothing gives nothing
      expect(mech(run(s, { a: plan(A(block)) }).after, "a").st.focus).toBeFalsy();
    }
  });

  it("Body Check: move 1, then hit the next tile in that LINE for 1 and PUSH 1; bumps deal you nothing", () => {
    const s = arena({ a: { at: H(0, 0), cards: { shoulder: 1 } }, b: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("shoulder", { dir: 3, dist: 1 })) });
    expect(pos(r.after, "a")).toEqual(H(0, 1));
    expect(pos(r.after, "b")).toEqual(H(0, 3));
    expect([hp(r.after, "a"), hp(r.after, "b")]).toEqual([8, 7]);
    // someone already next to you: you bump them (1), and the hit still lands (1)
    const near = arena({ a: { at: H(0, 0), cards: { shoulder: 1 } }, b: { at: H(0, 1) } });
    const r2 = run(near, { a: plan(A("shoulder", { dir: 3, dist: 1 })) });
    expect([pos(r2.after, "a"), pos(r2.after, "b")]).toEqual([H(0, 0), H(0, 2)]);
    expect([hp(r2.after, "a"), hp(r2.after, "b")]).toEqual([8, 6]);
    // nobody there: it's a plain step
    const far = arena({ a: { at: H(0, 0), cards: { shoulder: 1 } }, b: { at: H(0, 4) } });
    expect(pos(run(far, { a: plan(A("shoulder", { dir: 3, dist: 1 })) }).after, "a")).toEqual(H(0, 1));
    // Mk I goes 1, Mk II up to 2
    const b = boardOf(far);
    expect(aimOk(b, mech(far, "a"), A("shoulder", { dir: 3, dist: 2 }), H(0, 0))).toBe(false);
    mech(far, "a").kit!.levels.shoulder = 2;
    expect(aimOk(b, mech(far, "a"), A("shoulder", { dir: 3, dist: 2 }), H(0, 0))).toBe(true);
    // it's a melee PUSH, so Hydraulic Pistons carry it further
    const hyd = arena({ a: { at: H(0, 0), cards: { shoulder: 1 }, passives: { hydraulics: 1 } }, b: { at: H(0, 2) } });
    expect(pos(run(hyd, { a: plan(A("shoulder", { dir: 3, dist: 1 })) }).after, "b")).toEqual(H(0, 4));
  });
});

describe("ranged cards", () => {
  it("Rockets: 2 tiles at range 2 for 2 each", () => {
    const s = arena({ a: { at: H(0, 0), cards: { missile: 1 } }, b: { at: H(0, 2) }, c: { at: H(2, 0) } });
    const r = run(s, { a: plan(A("missile", { targets: [H(0, 2), H(2, 0)] })) });
    expect([hp(r.after, "b"), hp(r.after, "c")]).toEqual([6, 6]);
  });

  it("Mines: 1 if it lands on a mech, then 3 to whoever walks onto it", () => {
    const s = arena({ a: { at: H(0, 0), cards: { mine: 1 } }, b: { at: H(2, 0) } });
    const laid = run(s, { a: plan(A("mine", { targets: [H(1, 0)] })) }).after;
    const r = run(laid, { b: plan(A("step", { dir: 5, dist: 1 })) });
    expect(hp(r.after, "b")).toBe(5);
  });

  it("Railgun hits the first mech in the line for 2 that can't be reduced; Mk II, 3 to every mech", () => {
    const s = arena({ a: { at: H(0, 0), cards: { railshot: 1 } }, b: { at: H(0, 1) }, c: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("railshot", { dir: 3 })), b: plan(A("guard")) });
    expect([hp(r.after, "b"), hp(r.after, "c")]).toEqual([6, 8]);
    mech(s, "a").kit!.levels.railshot = 2;
    const r2 = run(s, { a: plan(A("railshot", { dir: 3 })) });
    expect([hp(r2.after, "b"), hp(r2.after, "c")]).toEqual([5, 5]);
  });

  it("Harpoon hits the first mech within 4 in the line for 1 and PULLs it 3, right up to you", () => {
    const s = arena({ a: { at: H(0, 0), cards: { harpoon: 1 } }, b: { at: H(0, 4) } });
    const r = run(s, { a: plan(A("harpoon", { dir: 3 })) });
    expect(hp(r.after, "b")).toBe(7);
    expect(pos(r.after, "b")).toEqual(H(0, 1));
  });

  it("Bombardment lands at the end of the round, after both actions' moves", () => {
    const s = arena({ a: { at: H(0, 0), cards: { bombard: 1 } }, b: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("bombard", { targets: [H(0, 3), H(1, 2), H(-1, 3)] })), b: plan(idle, A("step", { dir: 3, dist: 1 })) });
    expect(hp(r.after, "b")).toBe(6);
  });

  it("Bomb: 3 in the middle and 1 around it", () => {
    const s = arena({ a: { at: H(0, 0), cards: { cluster: 1 } }, b: { at: H(0, 2) }, c: { at: H(0, 3) } });
    const r = run(s, { a: plan(A("cluster", { target: H(0, 2) })) });
    expect([hp(r.after, "b"), hp(r.after, "c")]).toEqual([5, 7]);
  });

  it("Strafe moves, then fires from where it lands", () => {
    const s = arena({ a: { at: H(0, 0), cards: { strafe: 1 } }, b: { at: H(0, 4) } });
    const a = mech(s, "a");
    const strafe = A("strafe", { dir: 3, dist: 2, targets: [H(0, 4), H(1, 3)] });
    expect(aimOk(boardOf(s), a, strafe, a.pos)).toBe(true);
    const r = run(s, { a: plan(strafe) });
    expect(pos(r.after, "a")).toEqual(H(0, 2));
    expect(hp(r.after, "b")).toBe(7);
  });

  it("Skirmish fires FAST, then moves SLOW", () => {
    const s = arena({ a: { at: H(0, 0), cards: { scoot: 1 } }, b: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("scoot", { targets: [H(0, 2), H(1, 1)], dir: 0, dist: 2 })), b: plan(A("step", { dir: 3, dist: 1 })) });
    expect(hp(r.after, "b")).toBe(6);
    expect(pos(r.after, "a")).toEqual(H(0, -2));
  });
});

describe("defend cards", () => {
  it("Iron Stance: the first melee hit deals nothing, and you can't be PUSHed", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), cards: { stance: 1 } }, c: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("jab", { dir: 3 })), c: plan(A("jab", { dir: 0 })), b: plan(A("stance")) });
    expect(hp(r.after, "b")).toBe(6);
    expect(pos(r.after, "b")).toEqual(H(0, 1));
  });

  it("Anchor: can't be PUSHed until the round ends", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), cards: { anchor: 1 } } });
    const r = run(s, { a: plan(idle, A("jab", { dir: 3 })), b: plan(A("anchor")) });
    expect(pos(r.after, "b")).toEqual(H(0, 1));
    expect(hp(r.after, "b")).toBe(6);
  });

  it("Forcefield stops ranged damage; Parry stops melee and hits back for 2", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 2), cards: { barrier: 1, parry: 1 } } });
    expect(hp(run(s, { a: plan(A("potshot", { targets: [H(0, 2), H(1, 1)] })), b: plan(A("barrier")) }).after, "b")).toBe(8);
    const m = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), cards: { parry: 1 } } });
    const r = run(m, { a: plan(A("jab", { dir: 3 })), b: plan(A("parry")) });
    expect(hp(r.after, "b")).toBe(8);
    expect(hp(r.after, "a")).toBe(6);
  });

  it("Shield Wall stops attacks from the 3 directions in front", () => {
    // facing north: a's Jab from the north is stopped, c's Potshot from behind is not
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), cards: { shieldwall: 1 } }, c: { at: H(0, 3) } });
    const r = run(s, { a: plan(A("jab", { dir: 3 })), c: plan(A("potshot", { targets: [H(0, 1), H(1, 1)] })), b: plan(A("shieldwall", { dir: 0 })) });
    expect(hp(r.after, "b")).toBe(7);
    expect(pos(r.after, "b")).toEqual(H(0, 1));
  });
});

describe("maker modules and frame passives", () => {
  it("Heavy Actuators (Brannock): +1 to every melee hit", () => {
    const s = arena({ a: { at: H(0, 0), passives: { heavyact: 1 } }, b: { at: H(0, 1) } });
    expect(hp(run(s, { a: plan(A("jab", { dir: 3 })) }).after, "b")).toBe(5);
  });

  it("Rangefinder (Lumen) and Race Telemetry (C&V) stretch ranged aims", () => {
    const s = arena({ a: { at: H(0, 0), passives: { rangefinder: 1 } }, b: { at: H(0, 0), passives: { telemetry: 1 } } });
    expect(aimOf(mech(s, "a"), "potshot")).toMatchObject({ min: 2, max: 3 });
    expect(aimOf(mech(s, "b"), "potshot")).toMatchObject({ max: 2 });
    expect(aimOf(mech(s, "b"), "potshot", { telemetry: true })).toMatchObject({ max: 3 });
  });

  it("Adrenal Loop (Red Ledger) and Data Cache draw an extra card", () => {
    const s = arena({ a: { at: H(0, 0), hp: 4, passives: { adrenal: 1 }, hand: ["step"] }, b: { at: H(3, 0), passives: { datacache: 1 }, hand: ["step"] } });
    const r = run(s, {});
    expect(mech(r.after, "a").cards!.hand.length).toBe(3);
    expect(mech(r.after, "b").cards!.hand.length).toBe(3);
  });

  it("Kata Servos (Hagane): a DEFEND card lasts until it lets damage through", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), passives: { kata: 1 }, cards: { parry: 1 } } });
    const r = run(s, { b: plan(A("parry")), a: plan(idle, A("jab", { dir: 3 })) });
    expect(hp(r.after, "b")).toBe(8);
    expect(hp(r.after, "a")).toBe(6);
  });

  it("Long Shot (Weaver): hits on mechs 3 or more tiles away deal +1", () => {
    const s = arena({ a: { at: H(0, 0), trait: "longshot", cards: { mortar: 1 } }, b: { at: H(0, 3) }, c: { at: H(2, 0) } });
    const r = run(s, { a: plan(A("mortar", { targets: [H(0, 3), H(2, 0), H(-2, 0), H(0, -2)] })) });
    expect([hp(r.after, "b"), hp(r.after, "c")]).toEqual([6, 7]);
  });

  it("Run and Gun (Spindle): a ranged attack right after a move is FAST", () => {
    const s = arena({ a: { at: H(0, 0), trait: "runngun" }, b: { at: H(0, 3) } });
    const r = run(s, { a: plan(A("step", { dir: 3, dist: 1 }), A("potshot", { targets: [H(0, 3), H(1, 2)] })), b: plan(idle, A("step", { dir: 2, dist: 1 })) });
    expect(hp(r.after, "b")).toBe(7);
  });

  it("First Flight (Peregrine): a move card in an extra action at the start of the round", () => {
    const s = arena({ a: { at: H(0, 0), trait: "freemove" } });
    const a = mech(s, "a");
    expect(extraKind(s, a)).toBe("pre");
    const p = sanitizePlan(s, a, [A("jab", { dir: 0 }), idle, A("step", { dir: 3, dist: 1 })]);
    expect(p.map((x) => x.kind)).toEqual(["jab", "idle", "step"]);
    expect(sanitizePlan(s, a, [idle, idle, A("guard")])[2].kind).toBe("idle");
    // a MOVEMENT card: Strafe moves, but it's a ranged card
    a.kit!.levels.strafe = 1;
    expect(sanitizePlan(s, a, [idle, idle, A("strafe", { dir: 3, dist: 1, targets: [H(0, 3), H(1, 2)] })])[2].kind).toBe("idle");
    const r = run(s, { a: p });
    expect(pos(r.after, "a")).toEqual(H(0, 1));
  });

  it("Ready Guard (Shogun): a 1-action DEFEND card goes up before the first action", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), trait: "shogun" } });
    const r = run(s, { a: plan(A("jab", { dir: 3 })), b: plan(A("jab", { dir: 0 }), idle, A("guard")) });
    expect(hp(r.after, "b")).toBe(7);
  });

  it("Last Stand (Kiln): a third action at half Structure or less", () => {
    const s = arena({ a: { at: H(0, 0), trait: "kiln", hp: 4 } });
    expect(extraKind(s, mech(s, "a"))).toBe("post");
    mech(s, "a").hp = 5;
    expect(extraKind(s, mech(s, "a"))).toBeNull();
  });

  it("Mempo Faceplate: a round without a scratch draws 1 more; Mk II's next attack deals +1", () => {
    const s = arena({ a: { at: H(0, 0), passives: { zanshin: 2 }, hand: ["jab"] }, b: { at: H(0, 1) } });
    const r = run(s, {});
    expect(mech(r.after, "a").cards!.hand.length).toBe(3);
    expect(hp(run(r.after, { a: plan(A("jab", { dir: 3 })) }).after, "b")).toBe(5);
  });

  it("Flowing Steel (Hatamoto): a second melee attack in a row is FAST", () => {
    const s = arena({ a: { at: H(0, 0), trait: "flow" }, b: { at: H(0, 2) } });
    // the second Jab lands before b's step takes it out of reach
    const r = run(s, { a: plan(A("jab", { dir: 0 }), A("jab", { dir: 3 })), b: plan(A("step", { dir: 0, dist: 1 }), A("step", { dir: 3, dist: 1 })) });
    expect(hp(r.after, "b")).toBe(6);
  });

  it("Spiked Hull (Rampart): melee attackers take 1", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), trait: "spiked" } });
    expect(hp(run(s, { a: plan(A("jab", { dir: 3 })) }).after, "a")).toBe(7);
  });
});
