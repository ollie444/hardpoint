import { describe, expect, it } from "vitest";
import {
  type Action,
  type Hex,
  type MatchState,
  type Mech,
  type Plan,
  type GameEvent,
  type Loadout,
  resolveRound,
  newMatch,
  freshStatus,
  freshPrivate,
  stockKit,
  kitOf,
  kitStructure,
  buildLoadout,
  bareLoadout,
  loadoutProblems,
  fixDeck,
  allowedCards,
  applyPlanning,
  sanitizePlan,
  distance,
  footprint,
  step,
  hypeLines,
  lockedSlots,
  redactState,
  key,
  ring,
  PREBUILTS,
  EXAMPLE_BUILDS,
  VENUES,
  CARDS,
  MODULES,
  FRAMES,
  frameEnergy,
  moduleEnergy,
  modulePrice,
  HIDDEN,
  BASIC_DECK,
  boardOf,
  aimActions,
  buildCost,
  cardTier,
  movesYou,
  pinnedIn,
} from "./index";

const H = (q: number, r: number): Hex => ({ q, r });
const idle: Action = { kind: "idle" };
const plan = (a: Action, b: Action = idle): Plan => [a, b];
const A = (kind: string, rest: Partial<Action> = {}): Action => ({ kind, ...rest });

interface Spec {
  at: Hex;
  hp?: number;
  /** Module ids (Mk I) or [id, mk]; the frame defaults to whatever fits them. */
  frame?: string;
  mk?: number;
  modules?: (string | [string, number])[];
  /** Cards in hand. Omit for no hand limit. */
  hand?: string[];
  draw?: string[];
}

function pilot(id: string, sp: Spec): Mech {
  const frame = sp.frame ?? "journeyman";
  let lo: Loadout = bareLoadout(frame, sp.mk ?? 1);
  if (sp.modules?.length) lo = buildLoadout(frame, sp.mk ?? 1, sp.modules, lo.deck);
  const kit = sp.modules?.length || sp.frame ? kitOf(lo) : stockKit();
  // these tests were written with the four Circuit cards that used to be the basics
  kit.levels = { dash: 1, swipe: 1, missile: 1, brace: 1, ...kit.levels };
  const max = kitStructure(kit);
  const hp = sp.hp ?? max;
  const m: Mech = { id, pos: sp.at, hp, maxHp: max, alive: true, facing: 0, played: [], kit, st: freshStatus(max), priv: freshPrivate() };
  if (sp.hand) m.cards = { draw: [...(sp.draw ?? ["brace", "brace", "brace", "brace", "brace", "brace"])], hand: [...sp.hand], discard: [] };
  return m;
}

function arena(specs: Record<string, Spec>, opts: Partial<MatchState> = {}): MatchState {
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
    mechs: Object.entries(specs).map(([id, sp]) => pilot(id, sp)),
    ...opts,
  };
}

const mech = (s: MatchState, id: string) => s.mechs.find((m) => m.id === id)!;
const ofType = <T extends GameEvent["t"]>(ev: GameEvent[], t: T) => ev.filter((e): e is Extract<GameEvent, { t: T }> => e.t === t);
const run = (s: MatchState, plans: Record<string, Plan>) => resolveRound(s, plans);

// directions: 0 N (0,-1)  1 NE (1,-1)  2 SE (1,0)  3 S (0,1)  4 SW (-1,1)  5 NW (-1,0)

// Hagane Blade Works: Untouched, Parry, Iron Stance, Deflect, Riposte Servos, Passing Cut, Issen, the Mempo.
// a stands at the centre; b is the plate north of it (direction 0), and strikes south (direction 3) to hit a.
describe("Hagane Blade Works", () => {
  const swordsman = { frame: "hatamoto", modules: ["katana", "bracer", "mempo"] };

  it("Clean Cut deals 2, or 3 while the striker is Untouched", () => {
    const s = arena({ a: { at: H(0, 0), ...swordsman }, b: { at: H(0, -1), hp: 4 } });
    expect(mech(run(s, { a: plan(A("cut", { dir: 0 })) }).after, "b").hp).toBe(1);
    // b loses Structure to a missile in slot 1, then cuts in slot 2
    const s2 = arena({ a: { at: H(0, 0) }, b: { at: H(0, -1), hp: 6, frame: "journeyman", modules: ["katana"] } });
    const r = run(s2, { a: plan(A("missile", { targets: [H(0, -1), H(1, -1)] })), b: plan(A("guard"), A("cut", { dir: 3 })) });
    // b lost 1 through Guard in slot 1, so its cut deals the plain 2
    expect(mech(r.after, "b").hp).toBe(5);
    expect(mech(r.after, "a").hp).toBe(mech(s2, "a").hp - 2);
  });

  it("Parry turns every melee strike aside for nothing and cuts back 2 with a shove", () => {
    const s = arena({ a: { at: H(0, 0), ...swordsman }, b: { at: H(0, -1), hp: 5 } });
    const r = run(s, { a: plan(A("parry")), b: plan(A("jab", { dir: 3 })) });
    expect(mech(r.after, "a").hp).toBe(mech(s, "a").hp);
    expect(mech(r.after, "b").hp).toBe(3);
    expect(mech(r.after, "b").pos).toEqual(H(0, -2));
    const hits = ofType(r.events, "hits").flatMap((e) => e.hits);
    expect(hits.some((h) => h.target === "a" && h.note === "parry")).toBe(true);
    expect(hits.some((h) => h.target === "b" && h.note === "riposte" && h.amount === 2)).toBe(true);
  });

  it("Parry does nothing against ranged hits at Mk I", () => {
    const s = arena({ a: { at: H(0, 0), ...swordsman }, b: { at: H(0, -2), hp: 5 } });
    const r = run(s, { a: plan(A("parry")), b: plan(A("missile", { targets: [H(0, 0), H(-1, 0)] })) });
    expect(mech(r.after, "a").hp).toBe(mech(s, "a").hp - 2);
    expect(mech(r.after, "b").hp).toBe(5);
  });

  it("Iron Stance blocks the next melee hit this round, once, and holds against shoves", () => {
    const s = arena({ a: { at: H(0, 0), frame: "ronin", modules: ["lamellar"] }, b: { at: H(0, -1), hp: 5 } });
    const r = run(s, { a: plan(A("stance")), b: plan(A("jab", { dir: 3 }), A("jab", { dir: 3 })) });
    const a = mech(r.after, "a");
    // the first jab is blocked, the second lands; neither moves it
    expect(a.hp).toBe(mech(s, "a").hp - 2);
    expect(a.pos).toEqual(H(0, 0));
  });

  it("Deflect: a Shogun's first melee hit each round deals 0, and the next one lands", () => {
    const s = arena({ a: { at: H(0, 0), frame: "shogun", modules: ["katana"] }, b: { at: H(0, -1), hp: 5 } });
    const r = run(s, { b: plan(A("jab", { dir: 3 }), A("jab", { dir: 3 })) });
    const hp = mech(s, "a").hp;
    // jab 1 is deflected (no damage, no shove, and the built-in servos cut back 1), jab 2 lands
    expect(mech(r.after, "a").hp).toBe(hp - 2);
    expect(mech(r.after, "b").hp).toBe(4);
    expect(ofType(r.events, "hits").flatMap((e) => e.hits).filter((h) => h.target === "a").map((h) => h.note ?? "")).toEqual(["block", ""]);
  });

  it("Deflect only holds if the Shogun has not moved yet this round", () => {
    const s = arena({ a: { at: H(0, 1), frame: "shogun", modules: ["katana"] }, b: { at: H(0, -1), hp: 5 } });
    const r = run(s, { a: plan(A("step", { dir: 0, dist: 1 })), b: plan(idle, A("jab", { dir: 3 })) });
    // it stepped up in slot 1, so the jab in slot 2 lands, and the servos stay quiet
    expect(mech(r.after, "a").hp).toBe(mech(s, "a").hp - 2);
    expect(mech(r.after, "b").hp).toBe(5);
    expect(ofType(r.events, "hits").flatMap((e) => e.hits).filter((h) => h.target === "a").map((h) => h.note ?? "")).toEqual([""]);
  });

  it("Warding: a Hatamoto's Guard turns every melee strike that slot aside", () => {
    const s = arena({ a: { at: H(0, 0), frame: "hatamoto", modules: ["katana"] }, b: { at: H(0, -1), hp: 5 }, c: { at: H(0, 1), hp: 5 } });
    const r = run(s, { a: plan(A("guard")), b: plan(A("jab", { dir: 3 })), c: plan(A("jab", { dir: 0 })) });
    expect(mech(r.after, "a").hp).toBe(mech(s, "a").hp);
    expect(mech(r.after, "a").pos).toEqual(H(0, 0));
  });

  it("Riposte Servos cut back whenever a melee strike deals nothing", () => {
    const s = arena({ a: { at: H(0, 0), frame: "shogun", modules: [["riposte", 2]] }, b: { at: H(0, -1), hp: 5 } });
    // Shogun's built-in servos are Mk I; a Mk II part in the slot makes it 2
    const r = run(s, { b: plan(A("jab", { dir: 3 })) });
    expect(mech(r.after, "a").hp).toBe(mech(s, "a").hp);
    expect(mech(r.after, "b").hp).toBe(3);
  });

  it("Passing Cut dashes 2 through a rival's plate and cuts it on the way", () => {
    const s = arena({ a: { at: H(0, 0), frame: "hatamoto", modules: ["wingstep"] }, b: { at: H(0, -1), hp: 5 } });
    const r = run(s, { a: plan(A("passcut", { target: H(0, -2) })) });
    expect(mech(r.after, "a").pos).toEqual(H(0, -2));
    expect(mech(r.after, "b").hp).toBe(4);
    expect(mech(r.after, "b").pos).toEqual(H(0, -1));
  });

  it("Parry turns a Passing Cut aside too", () => {
    const s = arena({ a: { at: H(0, 0), frame: "hatamoto", modules: ["wingstep"] }, b: { at: H(0, -1), hp: 5, ...swordsman } });
    const r = run(s, { a: plan(A("passcut", { target: H(0, -2) })), b: plan(A("parry")) });
    expect(mech(r.after, "b").hp).toBe(5);
    expect(mech(r.after, "a").hp).toBe(mech(s, "a").hp - 2);
  });

  it("Issen cuts 2 plates for 4, or 2 once the striker has lost Structure", () => {
    const sam = { frame: "shogun", modules: ["nodachi"] };
    const s = arena({ a: { at: H(0, 0), ...sam }, b: { at: H(0, -1), hp: 6 }, c: { at: H(0, -2), hp: 6 } });
    const r = run(s, { a: plan(A("issen", { dir: 0 })) });
    expect([mech(r.after, "b").hp, mech(r.after, "c").hp]).toEqual([2, 2]);
    const s2 = arena({ a: { at: H(0, 0), ...sam }, b: { at: H(0, -1), hp: 6 }, c: { at: H(0, -2), hp: 6 }, d: { at: H(0, 2), hp: 6 } });
    // d shells a in slot 1 (Deflect only stops melee); a's Issen in slot 2 is weaker
    const r2 = run(s2, { a: plan(A("guard"), A("issen", { dir: 0 })), d: plan(A("missile", { targets: [H(0, 0), H(1, 0)] })) });
    expect([mech(r2.after, "b").hp, mech(r2.after, "c").hp]).toEqual([4, 4]);
  });

  it("Ronin's Keen Edge adds 1 to its first melee hit while Untouched", () => {
    const s = arena({ a: { at: H(0, 0), frame: "ronin", modules: ["katana"] }, b: { at: H(0, -1), hp: 6 } });
    // Clean Cut 2, +1 Untouched, +1 Keen Edge
    expect(mech(run(s, { a: plan(A("cut", { dir: 0 })) }).after, "b").hp).toBe(2);
  });

  it("the Mempo draws 1 extra after a round without a scratch, and Mk II readies the next strike", () => {
    const deckOf = (hp: number, mk: number) =>
      arena({ a: { at: H(0, 0), frame: "hatamoto", modules: [["mempo", mk], "katana"], hand: ["step", "step", "step"], draw: ["cut", "cut", "cut", "cut"] }, b: { at: H(3, -3), hp } });
    const two = plan(A("step", { dir: 3, dist: 1 }), A("step", { dir: 3, dist: 1 }));
    const r = run(deckOf(5, 1), { a: two });
    // two cards played, one left, two drawn: 1 + the Mempo's 1
    expect(mech(r.after, "a").cards!.hand.length).toBe(3);
    expect(mech(r.after, "a").st.calm).toBe(false);
    const r2 = run(deckOf(5, 2), { a: two });
    expect(mech(r2.after, "a").st.calm).toBe(true);
  });
});
