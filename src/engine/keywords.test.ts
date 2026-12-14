import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

describe("multi-AP cards", () => {
  // Mortar and All In are 1 AP cards now; these tests borrow them as 2 AP cards, to check the timing rules
  const ap = { mortar: CARDS.mortar.ap, allin: CARDS.allin.ap };
  beforeAll(() => void (CARDS.mortar.ap = CARDS.allin.ap = [2, 2]));
  afterAll(() => {
    CARDS.mortar.ap = ap.mortar;
    CARDS.allin.ap = ap.allin;
  });
  const mortar = (targets: Hex[]) => A("mortar", { targets });
  const lw = { frame: "spotter", modules: ["artillery", "drone", "rail"] };

  it("a 2 AP card in slot 1 winds up, then fires in slot 2 of the same round", () => {
    const s = arena({ a: { at: H(0, 0), ...lw }, b: { at: H(0, 3), hp: 4 } });
    const r = run(s, { a: plan(mortar([H(0, 3), H(1, 3), H(-1, 3)]), A("dash", { dir: 0, dist: 1 })) });
    expect(r.plans.a.map((x) => x.kind)).toEqual(["mortar", "wind"]);
    const slots = ofType(r.events, "slot");
    const strikeSlot = r.events.findIndex((e) => e.t === "strikes");
    expect(r.events.indexOf(slots[1])).toBeLessThan(strikeSlot);
    expect(mech(r.after, "b").hp).toBe(3);
    expect(mech(r.after, "a").st.charge).toBeNull();
    expect(lockedSlots(r.after, mech(r.after, "a"))).toBe(0);
  });

  it("a 2 AP card in slot 2 runs into the next round: the target is locked and public, and slot 1 next round is taken", () => {
    const s = arena({ a: { at: H(0, 0), ...lw }, b: { at: H(0, 3), hp: 4 } });
    const r1 = run(s, { a: plan(A("dash", { dir: 0, dist: 1 }), mortar([H(0, 3), H(1, 3), H(-1, 3)])) });
    const a1 = mech(r1.after, "a");
    expect(a1.st.charge).toMatchObject({ round: 4, slot: 0, action: { kind: "mortar" } });
    expect(mech(redactState(r1.after, "b"), "a").st.charge?.action.targets?.length).toBe(3);
    expect(lockedSlots(r1.after, a1)).toBe(1);
    // the rival steps out of the locked plates; the mortar fires anyway, at the plates it locked
    const p2 = sanitizePlan(r1.after, a1, [A("dash", { dir: 3, dist: 1 }), A("dash", { dir: 3, dist: 1 })]);
    expect(p2[0].kind).toBe("wind");
    const r2 = run(r1.after, { a: p2, b: plan(A("dash", { dir: 2, dist: 2 })) });
    expect(mech(r2.after, "b").hp).toBe(4);
    expect(ofType(r2.events, "strikes")[0].strikes[0].move).toBe("mortar");
  });

  it("a 3 AP card in slot 1 fires in slot 1 of the next round", () => {
    const s = arena({ a: { at: H(0, 0), frame: "spotter", modules: ["siegecannon"] }, b: { at: H(0, 4), hp: 6 } });
    s.mechs[1].maxHp = 6;
    const r1 = run(s, { a: plan(A("siege", { target: H(0, 4) }), A("dash", { dir: 0, dist: 1 })) });
    expect(r1.plans.a.map((x) => x.kind)).toEqual(["siege", "wind"]);
    expect(mech(r1.after, "a").st.charge).toMatchObject({ round: 4, slot: 0 });
    const r2 = run(r1.after, { a: plan(A("dash", { dir: 0, dist: 1 }), A("dash", { dir: 0, dist: 1 })) });
    expect(r2.plans.a[0].kind).toBe("wind");
    // 5 damage, then shoved 2 away, straight south and over the edge
    expect(mech(r2.after, "b").hp).toBe(1);
    expect(ofType(r2.events, "elim")[0].elims).toMatchObject([{ id: "b", cause: "ringout" }]);
  });

  it("a 3 AP card in slot 2 fires in slot 2 of the next round, holding both slots", () => {
    const s = arena({ a: { at: H(0, 0), frame: "spotter", modules: ["siegecannon"] }, b: { at: H(3, 0) } });
    const r1 = run(s, { a: plan(A("swipe", { dir: 0 }), A("siege", { target: H(3, 0) })) });
    expect(mech(r1.after, "a").st.charge).toMatchObject({ round: 4, slot: 1 });
    expect(lockedSlots(r1.after, mech(r1.after, "a"))).toBe(2);
    const r2 = run(r1.after, { a: plan(A("swipe", { dir: 0 }), A("swipe", { dir: 0 })) });
    expect(r2.plans.a.map((x) => x.kind)).toEqual(["wind", "wind"]);
    expect(mech(r2.after, "b").hp).toBe(0);
  });

  it("you can't start a card while another is charging, and a charging pilot still draws", () => {
    const s = arena({ a: { at: H(0, 0), ...lw, hand: ["mortar", "mortar", "dash", "spot"] }, b: { at: H(0, 3) } });
    const r1 = run(s, { a: plan(A("dash", { dir: 0, dist: 1 }), mortar([H(0, 3)])) });
    const a1 = mech(r1.after, "a");
    expect(a1.cards!.hand.length).toBe(3);
    a1.cards!.hand = ["mortar", "dash", "dash", "spot"];
    const p = sanitizePlan(r1.after, a1, [mortar([H(0, 2)]), mortar([H(0, 2)])]);
    expect(p.map((x) => x.kind)).toEqual(["wind", "mortar"]);
  });

  it("Jam cancels a charging card", () => {
    const s = arena({
      a: { at: H(0, 0), ...lw },
      j: { at: H(2, 0), frame: "weaver", modules: ["emp"] },
      b: { at: H(0, 3) },
    });
    const r1 = run(s, { a: plan(idle, mortar([H(0, 3)])) });
    expect(mech(r1.after, "a").st.charge).not.toBeNull();
    const r2 = run(r1.after, { j: plan(A("jam", { target: H(0, 0) })) });
    // slot 1 is when it fires: the jam lands in the same slot, after the strike, so it is too late
    expect(mech(r2.after, "b").hp).toBe(3);
    // a charge with more time left is cancelled
    const r3 = run(s, { a: plan(idle, A("dash", { dir: 0, dist: 1 })) });
    void r3;
    const s4 = arena({ a: { at: H(0, 0), frame: "spotter", modules: ["siegecannon"] }, j: { at: H(2, 0), frame: "weaver", modules: ["emp"] }, b: { at: H(0, 4) } });
    const r4 = run(s4, { a: plan(A("siege", { target: H(0, 4) })), j: plan(A("jam", { target: H(0, 0) })) });
    expect(mech(r4.after, "a").st.charge).toBeNull();
    expect(ofType(r4.events, "status").some((e) => e.notes.some((n) => n.kind === "cancel" && n.id === "a"))).toBe(true);
  });

  it("Disrupt hits, cancels a charge and Pins its target for the next slot", () => {
    const s = arena({ a: { at: H(0, 0), frame: "spotter", modules: ["siegecannon"] }, d: { at: H(2, 0), frame: "weaver", modules: ["interdictor"] }, b: { at: H(0, 3) } });
    const r = run(s, { a: plan(A("siege", { target: H(0, 3) })), d: plan(A("disrupt", { target: H(0, 0) }), A("disrupt", { target: H(0, 3) })) });
    expect(mech(r.after, "a").st.charge).toBeNull();
    const notes = ofType(r.events, "status").flatMap((e) => e.notes);
    expect(notes.some((n) => n.id === "a" && n.kind === "cancel" && n.card === "siege")).toBe(true);
    expect(notes.some((n) => n.id === "b" && n.kind === "pin")).toBe(true);
    expect([mech(r.after, "a").hp, mech(r.after, "b").hp]).toEqual([2, 2]);
    // Pinned in slot 2, so b can't plan a move in slot 1 of the next round; slot 2 is free again
    const b1 = mech(r.after, "b");
    expect([pinnedIn(r.after, b1, 0), pinnedIn(r.after, b1, 1)]).toEqual([true, false]);
    const dash = A("dash", { dir: 2, dist: 1 });
    expect(sanitizePlan(r.after, b1, [dash, dash]).map((x) => x.kind)).toEqual(["idle", "dash"]);
  });

  it("destruction cancels a charge", () => {
    const s = arena({ a: { at: H(0, 0), hp: 1, ...lw }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(idle, mortar([H(0, 3)])), b: plan(A("missile", { target: H(0, 0) })) });
    expect(mech(r.after, "a").alive).toBe(false);
    expect(mech(r.after, "a").st.charge).toBeNull();
  });

  it("a charging mech that is moved still fires from where it stands, in its locked direction", () => {
    const s = arena({ a: { at: H(0, 0), frame: "journeyman", modules: ["allin"] }, b: { at: H(0, -1) }, c: { at: H(0, 1) } });
    // All In north from slot 1 fires in slot 2; in slot 1 c swipes a north, onto b's... b moved away first
    const r = run(s, {
      a: plan(A("allin", { dir: 0, x: 1 })),
      b: plan(A("dash", { dir: 1, dist: 1 }), A("dash", { dir: 5, dist: 1 })),
      c: plan(A("swipe", { dir: 0 })),
    });
    // a was shoved north one plate in slot 1, then punched north from there in slot 2
    expect(mech(r.after, "a").pos).toEqual(H(0, -1));
    expect(mech(r.after, "b").hp).toBe(0);
  });

  it("Overclock takes 1, draws 1, lifts strikes, gives 1 back on a hit and makes the first 2+ AP card cost 1 less", () => {
    const s = arena({ a: { at: H(0, 0), frame: "pyre", modules: ["overclock", "allin"], hand: ["overclock", "allin", "swipe", "dash"] }, b: { at: H(0, -1), hp: 8 } });
    expect(applyPlanning(s, "a", { kind: "instant", card: "overclock" })).toBeNull();
    expect(mech(s, "a").cards!.hand).toEqual(["allin", "swipe", "dash", "brace"]);
    expect(applyPlanning(s, "a", { kind: "instant", card: "overclock" })).toMatch(/once per round|not in your hand/);
    const r = run(s, { a: plan(A("allin", { dir: 0, x: 1 }), A("swipe", { dir: 0 })) });
    expect(r.plans.a.map((x) => x.cost)).toEqual([1, 1]);
    // overclock 1 + all in 1 = 2 self damage, and 1 back for the hit; b takes 4, +1 Overclock, +1 Furnace, and is
    // shoved out of the swipe
    expect(mech(r.after, "a").hp).toBe(5 - 2 + 1);
    expect(mech(r.after, "b").hp).toBe(8 - 6);
    expect(mech(r.after, "a").played.some((p) => p.card === "overclock" && p.slot === -1)).toBe(true);
  });
});

describe("keywords", () => {
  it("Plating absorbs damage until the end of the round", () => {
    const s = arena({ a: { at: H(0, 0), frame: "rampart", modules: ["ablative"] }, b: { at: H(0, 2) } });
    const r = run(s, { a: plan(A("fortify")), b: plan(A("missile", { target: H(0, 0) }), A("missile", { target: H(0, 0) })) });
    // Plating 1 soaks 1 of the first missile's 2; the second lands whole
    expect(mech(r.after, "a").hp).toBe(4 - 3);
    expect(mech(r.after, "a").st.plating).toEqual([]);
    const hits = ofType(r.events, "hits").flatMap((e) => e.hits);
    expect(hits[0]).toMatchObject({ amount: 1, braced: true });
  });

  it("Restore never goes more than 1 above the lowest Structure since the last hit", () => {
    const s = arena({ a: { at: H(0, 0), modules: ["arcwelder"] }, b: { at: H(0, 3) } });
    mech(s, "a").hp = 1;
    mech(s, "a").st.healCap = 2;
    const r = run(s, { a: plan(A("patch")) });
    expect(mech(r.after, "a").hp).toBe(2);
    const r2 = run(r.after, { a: plan(A("patch")) });
    expect(mech(r2.after, "a").hp).toBe(2);
  });

  it("Pull moves a mech toward the source and stops at the first blocked plate, never over the edge", () => {
    const s = arena({ a: { at: H(0, 0), frame: "weaver", modules: ["harpoon"] }, b: { at: H(0, 3) } });
    const r = run(s, { a: plan(A("harpoon", { dir: 3 })) });
    // Weaver's Leverage: pull 3, stopping next to a
    expect(mech(r.after, "b").pos).toEqual(H(0, 1));
    const s2 = arena({ a: { at: H(0, 0), modules: [] }, b: { at: H(0, 3) }, c: { at: H(0, 1) } });
    mech(s2, "a").kit = kitOf(buildLoadout("journeyman", 1, [], []));
    mech(s2, "a").kit!.levels.harpoon = 1;
    const r2 = run(s2, { a: plan(A("harpoon", { dir: 3 })) });
    expect(mech(r2.after, "c").pos).toEqual(H(0, 1)); // c was first in line and is already adjacent
  });

  it("Jam turns the next action into PASS", () => {
    const s = arena({ j: { at: H(0, 0), frame: "weaver", modules: ["emp"] }, b: { at: H(0, 2) } });
    const r = run(s, { j: plan(A("jam", { target: H(0, 2) })), b: plan(idle, A("missile", { target: H(0, 0) })) });
    expect(mech(r.after, "j").hp).toBe(4);
    expect(ofType(r.events, "status").some((e) => e.notes.some((n) => n.kind === "jammed" && n.id === "b"))).toBe(true);
  });

  it("Jams can't chain: a Jammed mech is safe from Jam until the end of next round", () => {
    const s = arena({ j: { at: H(0, 0), frame: "weaver", modules: ["emp"] }, b: { at: H(0, 3), hp: 8 } });
    const jam = A("jam", { target: H(0, 3) });
    const kinds = (ev: GameEvent[]) => ofType(ev, "status").flatMap((e) => e.notes.map((n) => n.kind));
    const r = run(s, { j: plan(jam, jam) });
    expect(kinds(r.events)).toEqual(["jam", "ward"]);
    expect(mech(r.after, "b").hp).toBe(8 - 2); // the second Jam still hits for 1
    const r2 = run(r.after, { j: plan(jam), b: plan(A("guard")) });
    expect(kinds(r2.events)).toEqual(["jammed", "ward"]);
    const r3 = run(r2.after, { j: plan(jam) });
    expect(kinds(r3.events)).toEqual(["jam"]);
  });

  it("a Pinned mech can't move itself in the next slot, but can be shoved", () => {
    const s = arena({ d: { at: H(0, 0), frame: "weaver", modules: ["interdictor"] }, b: { at: H(0, 1), hp: 6 } });
    const r = run(s, { d: plan(A("disrupt", { target: H(0, 1) }), A("jab", { dir: 3 })), b: plan(idle, A("dash", { dir: 2, dist: 2 })) });
    expect(ofType(r.events, "status").some((e) => e.notes.some((n) => n.kind === "pinned" && n.id === "b"))).toBe(true);
    // the dash failed, so the jab landed: 2 + 2 damage, and Leverage shoves 2
    expect(mech(r.after, "b").hp).toBe(6 - 4);
    expect(mech(r.after, "b").pos).toEqual(H(0, 3));
  });

  it("Spot hits for 1, then its Mark adds 1 to the next hit (2 at Mk II), up to the end of next round", () => {
    const s = arena({ a: { at: H(0, 0), frame: "spotter", modules: ["drone"] }, b: { at: H(0, 3), hp: 8 } });
    const spot = A("spot", { target: H(0, 3) }), missile = A("missile", { target: H(0, 3) });
    const r = run(s, { a: plan(spot, missile) });
    // Spotter Rangefinder: missile reaches 3
    expect(mech(r.after, "b").hp).toBe(8 - 1 - 3);
    expect(mech(r.after, "b").st.markUntil).toBe(0);
    const s2 = arena({ a: { at: H(0, 0), frame: "spotter", modules: [["drone", 2]] }, b: { at: H(0, 3), hp: 8 } });
    const r2 = run(run(s2, { a: plan(idle, spot) }).after, { a: plan(missile, missile) });
    expect(mech(r2.after, "b").hp).toBe(8 - 1 - 4 - 2);
  });

  it("Reckless Ram stops at the first mech and hits it for the plates it moved", () => {
    const s = arena({ a: { at: H(0, -2), frame: "bullhorn", modules: ["tusk"] }, b: { at: H(0, 2) } });
    s.mechs[1].maxHp = 4;
    const r = run(s, { a: plan(A("ram", { dir: 3, dist: 5 })) });
    expect(mech(r.after, "a").pos).toEqual(H(0, 1));
    // 3 plates moved = 3 damage, shoved 1; the ram costs 1
    expect(mech(r.after, "b").hp).toBe(1);
    expect(mech(r.after, "b").pos).toEqual(H(0, 3));
    expect(mech(r.after, "a").hp).toBe(4 - 1);
  });

  it("Teleports ignore what is between, but can't land on a mech, terrain or a hole", () => {
    const s = arena({ a: { at: H(0, 0), frame: "swiftlet", modules: ["blinkdrive"] }, b: { at: H(0, 1) } }, { terrain: [{ at: H(2, 0), kind: "wall", hp: 0 }] });
    const r = run(s, { a: plan(A("blink", { target: H(0, 2) })) });
    expect(mech(r.after, "a").pos).toEqual(H(0, 2));
    const p = sanitizePlan(s, mech(s, "a"), [A("blink", { target: H(2, 0) })]);
    expect(p[0].kind).toBe("idle");
    const r2 = run(s, { a: plan(A("blink", { target: H(0, -2) })), b: plan(A("dash", { dir: 0, dist: 2 })) });
    // b dashes through where a was; a lands two plates north
    expect(mech(r2.after, "a").pos).toEqual(H(0, -2));
  });

  it("mines go off for 3 under whoever steps on them, and a pilot keeps at most 3", () => {
    const s = arena({ k: { at: H(0, 0), frame: "weaver", modules: ["minelayer"] }, b: { at: H(2, 0) } });
    const r = run(s, { k: plan(A("mine", { target: H(1, 0) })), b: plan(idle, A("dash", { dir: 5, dist: 1 })) });
    expect(mech(r.after, "b").hp).toBe(4 - 3);
    expect(r.after.objects).toEqual([]);
    const lay = (st: MatchState, t: Hex) => run(st, { k: plan(A("mine", { target: t })) }).after;
    let st = s;
    for (const t of [H(-1, 0), H(-1, 1), H(0, -1), H(1, -1)]) st = lay(st, t);
    expect(st.objects.filter((o) => o.kind === "mine").map((o) => key(o.at))).toEqual(["-1,1", "0,-1", "1,-1"]);
  });

  it("barriers block movement until the end of next round, and a shove into one is a bump", () => {
    const s = arena({ k: { at: H(0, 0), modules: ["emitter"] }, b: { at: H(0, 2) } });
    const r = run(s, { k: plan(A("barrier", { target: H(0, 1) })), b: plan(idle, A("dash", { dir: 0, dist: 2 })) });
    expect(mech(r.after, "b").pos).toEqual(H(0, 2));
    expect(r.after.objects.length).toBe(1);
    const r2 = run(r.after, {});
    expect(r2.after.objects.length).toBe(0);
  });

  it("next to your own barrier each hit deals 1 less, and it doesn't add to Guard", () => {
    const shot = (second: Action, own = true) => {
      const s = arena({ k: { at: H(0, 0), modules: ["emitter"] }, b: { at: H(0, -2), modules: ["emitter"] } });
      const wall = A("barrier", { target: H(0, -1) });
      return mech(run(s, { k: plan(own ? wall : idle, second), b: plan(own ? idle : wall, A("missile", { target: H(0, 0) })) }).after, "k").hp;
    };
    expect(shot(idle)).toBe(4 - 1);
    expect(shot(A("guard"))).toBe(4 - 1);
    expect(shot(idle, false)).toBe(4 - 2); // a rival's barrier is no cover
  });

  it("two pilots placing on the same plate at once both fail, whoever is listed first", () => {
    const s = arena({ a: { at: H(0, 0), modules: ["emitter"] }, b: { at: H(0, 2), frame: "weaver", modules: ["minelayer"] } });
    const at = { target: H(0, 1) };
    expect(run(s, { a: plan(A("barrier", at)), b: plan(A("mine", at)) }).after.objects).toEqual([]);
    expect(run(s, { a: plan(A("barrier", at)) }).after.objects.length).toBe(1);
  });

  it("Bite hits for 2 and restores 1; Repulse hits for 1 and shoves 2 plates", () => {
    const s = arena({ a: { at: H(0, 0), hp: 3, modules: ["jaws"] }, b: { at: H(0, -1) } });
    const r = run(s, { a: plan(A("bite", { dir: 0 })) });
    expect([mech(r.after, "a").hp, mech(r.after, "b").hp]).toEqual([4, 2]);
    const s2 = arena({ a: { at: H(0, 0), modules: ["repulsor"] }, b: { at: H(0, -1) }, c: { at: H(1, 0) } });
    const r2 = run(s2, { a: plan(A("repulse")) });
    expect([mech(r2.after, "b").pos, mech(r2.after, "c").pos]).toEqual([H(0, -3), H(3, 0)]);
    expect([mech(r2.after, "b").hp, mech(r2.after, "c").hp]).toEqual([3, 3]);
  });

  it("All In only costs Structure when it hits, 1 less at Mk II", () => {
    const swing = (mk: number, x: number, b: Hex, guard: Action = idle) => {
      const s = arena({ a: { at: H(0, 0), modules: [["allin", mk]] }, b: { at: b, hp: 8, frame: "swiftlet", modules: ["wings"] } });
      const r = run(s, { a: plan(A("allin", { dir: 0, x })), b: plan(guard) });
      return [mech(r.after, "a").hp, mech(r.after, "b").hp];
    };
    expect(swing(1, 2, H(0, -1))).toEqual([4 - 2, 8 - 6]);
    expect(swing(2, 3, H(0, -1))).toEqual([4 - 2, 0]);
    expect(swing(1, 3, H(0, -1))).toEqual([4, 8]); // X stops at 2 at Mk I: not a legal play
    expect(swing(1, 2, H(0, -3))).toEqual([4, 8]);
    // Flutter Dodge into the fist: a dodged hit is a miss
    expect(swing(1, 2, H(0, -2), A("flutter", { dir: 3, dist: 1 }))).toEqual([4, 8]);
  });

  it("Fault Tolerance shrugs off the first shove each round, holds 1 more card, and draws 1 more at Mk II", () => {
    const s = arena({ a: { at: H(0, 0), hp: 6, modules: ["faulttol"] }, b: { at: H(0, -1) } });
    const r = run(s, { b: plan(A("swipe", { dir: 3 }), A("swipe", { dir: 3 })) });
    expect(ofType(r.events, "status").some((e) => e.notes.some((n) => n.kind === "ward" && n.id === "a"))).toBe(true);
    expect(mech(r.after, "a").pos).toEqual(H(0, 1));
    expect(mech(r.after, "a").hp).toBe(6 - 4);
    expect(mech(r.after, "a").st.warded).toBe(false);
    expect(mech(s, "a").kit!.hand).toBe(5);
    const hold = (mk: number) => {
      const t = arena({ a: { at: H(0, 0), modules: [["faulttol", mk]], hand: ["guard", "guard", "jab"] }, b: { at: H(0, 4) } });
      return mech(run(t, { a: plan(A("guard"), A("guard")) }).after, "a").cards!.hand.length;
    };
    expect([hold(1), hold(2)]).toEqual([2, 3]);
  });

  it("Instant cards: Quick Draw draws 2, Recalibrate reorders the draw, Reboot redraws and takes a slot", () => {
    const s = arena({
      a: { at: H(0, 0), frame: "oracle", modules: ["cache", "uplink", ["epu", 2]], hand: ["stash", "recalibrate", "missile", "dash", "reboot"], draw: ["swipe", "brace", "dash", "missile", "brace", "swipe"] },
      b: { at: H(0, 3) },
    });
    expect(applyPlanning(s, "a", { kind: "instant", card: "recalibrate" })).toBeNull();
    expect(mech(s, "a").priv.top).toEqual(["swipe", "brace", "missile"]);
    expect(applyPlanning(s, "a", { kind: "order", order: [2, 0, 1] })).toBeNull();
    expect(mech(s, "a").priv.top).toEqual(["missile", "swipe", "brace"]);
    expect(applyPlanning(s, "a", { kind: "instant", card: "stash" })).toBeNull();
    // Quick Draw took the top two cards, in the order Recalibrate set
    const hand = mech(s, "a").cards!.hand;
    expect(hand.slice(-2)).toEqual(["missile", "swipe"]);
    expect(hand.length).toBe(5);

    const s2 = arena({ a: { at: H(0, 0), frame: "oracle", modules: [["epu", 2]], hand: ["reboot", "brace", "brace", "brace"], draw: ["missile", "missile", "swipe"] }, b: { at: H(0, 3) } });
    expect(applyPlanning(s2, "a", { kind: "instant", card: "reboot" })).toBeNull();
    expect(mech(s2, "a").cards!.hand).toEqual(["swipe", "missile", "missile"]);
    const p = sanitizePlan(s2, mech(s2, "a"), [A("missile", { target: H(0, 2) }), A("missile", { target: H(0, 2) })]);
    expect(p.map((x) => x.kind)).toEqual(["reboot", "missile"]);
  });

  it("Echo repeats the card from the slot before with new aim", () => {
    const s = arena({ a: { at: H(0, 0), frame: "oracle", modules: ["echo"], hand: ["missile", "echo"] }, b: { at: H(0, 2) }, c: { at: H(2, 0) } });
    const r = run(s, { a: plan(A("missile", { target: H(0, 2) }), A("echo", { target: H(2, 0) })) });
    expect(r.plans.a[1].of).toBe("missile");
    expect(mech(r.after, "b").hp).toBe(2);
    expect(mech(r.after, "c").hp).toBe(4 - 3); // the repeat hits 1 harder
  });

  it("Shield Wall stops strikes from the front, Flutter Dodge makes melee miss", () => {
    const s = arena({ a: { at: H(0, 0), frame: "rampart", modules: ["towershield"] }, b: { at: H(0, -1) }, c: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("shieldwall", { dir: 0 })), b: plan(A("swipe", { dir: 3 })), c: plan(A("swipe", { dir: 0 })) });
    // b is in front, c behind: only c's swipe lands; its shove bumps a into b, and Stubborn takes no bump damage
    expect(mech(r.after, "a").hp).toBe(4 - 2);
    expect(mech(r.after, "a").pos).toEqual(H(0, 0));
    expect(mech(r.after, "b").hp).toBe(3);
    const f = arena({ a: { at: H(0, 0), frame: "swiftlet", modules: ["wings"] }, b: { at: H(0, -1) } });
    const step = A("flutter", { dir: 5, dist: 1 });
    const r2 = run(f, { a: plan(step), b: plan(A("swipe", { dir: 3 })) });
    expect(mech(r2.after, "a").pos).toEqual(H(-1, 0));
    expect(mech(r2.after, "a").hp).toBe(3);
    expect(ofType(r2.events, "hits")[0].hits[0].note).toBe("miss");
    // Mk II: ranged hits deal 1 less as well
    const shoot = (mk: number) => {
      const g = arena({ a: { at: H(0, 0), frame: "swiftlet", modules: [["wings", mk]] }, b: { at: H(0, -1) } });
      return mech(run(g, { a: plan(step), b: plan(A("missile", { target: H(-1, 0) })) }).after, "a").hp;
    };
    expect([shoot(1), shoot(2)]).toEqual([1, 2]);
  });

  it("Anchor holds you in place and takes 1 off each hit all round; at Mk II the next strike hits harder", () => {
    const s = arena({ a: { at: H(0, 0), hp: 5, frame: "rampart", modules: ["anchorspikes"] }, b: { at: H(0, -1) } });
    const r = run(s, { a: plan(A("anchor")), b: plan(A("swipe", { dir: 3 }), A("swipe", { dir: 3 })) });
    expect(mech(r.after, "a").pos).toEqual(H(0, 0));
    expect(mech(r.after, "a").hp).toBe(5 - 1 - 1);
    const s2 = arena({ a: { at: H(0, 0), frame: "rampart", modules: [["anchorspikes", 2]] }, b: { at: H(0, -1) } });
    const r2 = run(s2, { a: plan(A("anchor"), A("swipe", { dir: 0 })) });
    expect(mech(r2.after, "b").hp).toBe(4 - 3);
  });

  it("Grab & Throw lands its target 3 plates away, or bumps it into whoever is there", () => {
    const s = arena({ a: { at: H(0, 0), frame: "bullhorn", modules: ["clamps"] }, b: { at: H(0, -1) } });
    const r = run(s, { a: plan(A("grab", { dir: 0, dir2: 2 })) });
    expect(mech(r.after, "b").pos).toEqual(H(3, -1));
    expect(mech(r.after, "b").hp).toBe(4 - 3);
  });

  it("Martyr Engine keeps you in the fight once, and burns your neighbours", () => {
    const s = arena({ a: { at: H(0, 0), hp: 1, frame: "pyre", modules: ["martyr"] }, b: { at: H(0, -1) } });
    const r = run(s, { b: plan(A("swipe", { dir: 3 })) });
    expect(mech(r.after, "a").alive).toBe(true);
    expect(mech(r.after, "a").hp).toBe(1);
    expect(mech(r.after, "b").hp).toBe(2);
  });
});

describe("terrain", () => {
  it("walls block movement; a shove into one is a bump", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1) } }, { terrain: [{ at: H(0, 2), kind: "wall", hp: 0 }] });
    const r = run(s, { a: plan(A("swipe", { dir: 3 })), b: plan(idle, A("dash", { dir: 3, dist: 2 })) });
    expect(mech(r.after, "b").pos).toEqual(H(0, 1));
    expect(mech(r.after, "b").hp).toBe(4 - 2 - 1);
  });

  it("pillars take damage from strikes and break into plain plates", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(3, 0) } }, { terrain: [{ at: H(0, 2), kind: "pillar", hp: 3 }] });
    let st = s;
    for (let i = 0; i < 2; i++) st = run(st, { a: plan(A("missile", { target: H(0, 2) })) }).after;
    expect(st.terrain).toEqual([]);
  });

  it("line cards stop at walls; lobbed cards pass over", () => {
    const s = arena({ a: { at: H(0, 0), frame: "spotter", modules: ["rail"] }, b: { at: H(0, 3) } }, { terrain: [{ at: H(0, 2), kind: "wall", hp: 0 }] });
    const r = run(s, { a: plan(A("railshot", { dir: 3 })) });
    expect(mech(r.after, "b").hp).toBe(4);
    const r2 = run(s, { a: plan(A("missile", { target: H(0, 3) })) });
    expect(mech(r2.after, "b").hp).toBe(2);
  });

  it("holes ring out what is shoved in, and line cards pass over them", () => {
    const s = arena({ a: { at: H(0, 0), frame: "spotter", modules: ["rail"] }, b: { at: H(0, 3), hp: 5 } }, { voids: [H(0, 2)] });
    const r = run(s, { a: plan(A("railshot", { dir: 3 })) });
    expect(mech(r.after, "b").hp).toBe(3);
    const s2 = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1) } }, { voids: [H(0, 2)] });
    const r2 = run(s2, { a: plan(A("swipe", { dir: 3 })) });
    expect(mech(r2.after, "b").alive).toBe(false);
  });

  it("every venue spawns pilots on free plates, and terrain falls with its plates", () => {
    for (const v of Object.keys(VENUES))
      for (const n of [2, 4, 6]) {
        const s = newMatch(Array.from({ length: n }, (_, i) => `p${i}`), 5, {}, "cards", { venue: v });
        const bad = new Set([...s.terrain.map((t) => key(t.at)), ...s.voids.map(key)]);
        expect(new Set(s.mechs.map((m) => key(m.pos))).size).toBe(n);
        expect(s.mechs.some((m) => bad.has(key(m.pos)))).toBe(false);
      }
    let s = newMatch(["a", "b"], 3, {}, "cards", { venue: "crucible" });
    const walls = s.terrain.length;
    for (let i = 0; i < 3 && !s.over; i++) {
      for (const m of s.mechs) m.pos = { q: 0, r: 0 };
      s.mechs[1].pos = { q: 1, r: 0 };
      s = run(s, {}).after;
    }
    expect(s.terrain.length).toBeLessThan(walls);
    expect(s.terrain.every((t) => Math.max(Math.abs(t.at.q), Math.abs(t.at.r), Math.abs(t.at.q + t.at.r)) <= s.maxRing)).toBe(true);
    void ring;
  });
});

describe("frames, modules and kits", () => {
  it("every prebuilt and example build is legal", () => {
    for (const p of [...PREBUILTS, ...EXAMPLE_BUILDS]) expect([p.id, loadoutProblems(p.loadout)]).toEqual([p.id, []]);
  });

  it("prebuilt decks average Tier 1 or better, are at most half stock cards, can move, and keep their price", () => {
    const price: Record<string, number> = { standard: 600, skylark: 2600, ram: 2400, longwatch: 2400, gatehouse: 2000, snare: 2400, bonfire: 3500, duelist: 2600, clockwork: 2200 };
    for (const { id, loadout } of PREBUILTS) {
      const kit = kitOf(loadout);
      const n = loadout.deck.length;
      const tiers = loadout.deck.map((c) => cardTier(c) + (kit.levels[c] === 2 ? 1 : 0));
      expect([id, tiers.reduce((a, b) => a + b, 0) >= n]).toEqual([id, true]);
      expect([id, tiers.filter((t) => t === 0).length <= n / 2]).toEqual([id, true]);
      expect([id, loadout.deck.filter((c) => movesYou(mech(arena({ a: { at: H(0, 0) } }), "a"), A(c))).length >= 2]).toEqual([id, true]);
      expect([id, buildCost(loadout)]).toEqual([id, price[id]]);
    }
  });

  it("the catalogue has 26 frames (stock, 9 entry, 8 line, 8 flagships), 60 modules, and every module card exists", () => {
    expect(Object.keys(FRAMES).length).toBe(26);
    expect([0, 1, 2, 3].map((t) => Object.values(FRAMES).filter((f) => f.tier === t).length)).toEqual([1, 9, 8, 8]);
    for (const f of Object.values(FRAMES)) if (f.tier === 3) expect([f.structure >= 6, f.energy, f.hardpoints.length, f.price]).toEqual([true, 5, 6, 3500]);
    expect(Object.keys(MODULES).length).toBe(60);
    for (const m of Object.values(MODULES)) for (const c of [...m.cards, ...(m.mk2Cards ?? [])]) expect(CARDS[c]).toBeDefined();
  });

  it("checks energy, slots and decks", () => {
    const over = buildLoadout("journeyman", 1, ["visor", "twinrack"]);
    expect(over.deck.filter((c) => c === "salvo").length).toBe(2);
    expect(loadoutProblems(over)).toEqual([]);
    over.slots[0] = { module: "visor", mk: 2 };
    expect(loadoutProblems(over)).toEqual([]);
    over.slots[3] = { module: "arcwelder", mk: 1 };
    expect(loadoutProblems(over).join()).toMatch(/energy/);
    const wrong = bareLoadout("journeyman");
    wrong.slots[0] = { module: "twinrack", mk: 1 };
    expect(loadoutProblems(wrong).join()).toMatch(/doesn't fit/);
    const deck = bareLoadout("journeyman");
    deck.deck = ["salvo", ...deck.deck];
    expect(loadoutProblems(deck).join()).toMatch(/needs its module/);
  });

  it("frames grow with Mk; Mk II modules cost no more energy and level their cards; a part's tier sets energy, price and standing", () => {
    expect([1, 2].map((mk) => frameEnergy(FRAMES.rampart, mk))).toEqual([3, 4]);
    expect(kitStructure(kitOf(bareLoadout("journeyman", 2)))).toBe(5);
    expect(loadoutProblems(bareLoadout("journeyman", 3)).join()).toMatch(/Mk must be I or II/);
    expect(moduleEnergy(MODULES.blinkdrive, 2)).toBe(2);
    expect([MODULES.tusk, MODULES.piston, MODULES.clamps].map((m) => [m.tier, m.energy, m.standing, modulePrice(m)])).toEqual([
      [1, 1, "walkin", 200],
      [2, 2, "customer", 600],
      [3, 3, "partner", 1500],
    ]);
    // a signature card is 1 copy
    const sig = buildLoadout("bullhorn", 3, ["clamps"]);
    expect(sig.deck.filter((c) => c === "grab").length).toBe(1);
    sig.deck.push("grab");
    expect(loadoutProblems(sig).join()).toMatch(/signature/);
    expect(kitOf(buildLoadout("swiftlet", 1, [["blinkdrive", 2]], [])).levels.blink).toBe(2);
  });

  it("the stock deck: Step, Jab, Potshot and Guard; the old basics are Circuit Tier 1 parts", () => {
    expect(BASIC_DECK).toEqual(["step", "step", "step", "jab", "jab", "potshot", "potshot", "guard"]);
    const stock = allowedCards(stockKit());
    expect([...stock].sort()).toEqual(["guard", "jab", "potshot", "step"]);
    expect(stockKit().energy).toBe(2);
    for (const [part, card] of [["jumpjets", "dash"], ["armblade", "swipe"], ["missilepod", "missile"], ["bracingstruts", "brace"]]) {
      expect(MODULES[part]).toMatchObject({ maker: "circuit", energy: 1, standing: "walkin", cards: [card] });
      // every one of them fits the stock Journeyman
      expect(loadoutProblems(buildLoadout("journeyman", 1, [part]))).toEqual([]);
    }
    expect(loadoutProblems(buildLoadout("journeyman", 1, ["jumpjets", "missilepod", "armblade"])).join()).toMatch(/energy/);
  });

  it("Step goes 1 plate any way; Jab hits the plate in front for 2 and shoves; Potshot hits 2 plates exactly 2 away for 1", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1) }, c: { at: H(2, 0) } });
    const r = run(s, { a: plan(A("jab", { dir: 3 }), A("potshot", { target: H(2, 0) })), c: plan(A("step", { dir: 0, dist: 1 })) });
    expect(mech(r.after, "b").pos).toEqual(H(0, 2));
    expect(mech(r.after, "b").hp).toBe(4 - 2);
    // c stepped out of the Potshot's plate before strikes
    expect(mech(r.after, "c").pos).toEqual(H(2, -1));
    expect(mech(r.after, "c").hp).toBe(4);
    const b = boardOf(s);
    const shots = aimActions(b, mech(s, "a"), "potshot", H(0, 0));
    expect(shots.length).toBe(12);
    expect(shots.every((x) => x.targets!.length === 2 && x.targets!.every((t) => distance(t, H(0, 0)) === 2))).toBe(true);
    // the second shot covers the plate c steps to; a client from before Potshot had two still gets its one plate
    const both = run(s, { a: plan(idle, A("potshot", { targets: [H(2, 0), H(2, -1)] })), c: plan(A("step", { dir: 0, dist: 1 })) });
    expect(mech(both.after, "c").hp).toBe(4 - 1);
    expect(sanitizePlan(s, mech(s, "a"), [A("potshot", { target: H(2, 0) })])[0].targets).toEqual([H(2, 0)]);
    expect(sanitizePlan(s, mech(s, "a"), [A("potshot", { targets: [H(2, 0), H(2, 0)] })])[0].kind).toBe("idle");
    expect(aimActions(b, mech(s, "a"), "step", H(0, 0)).length).toBe(6);
  });

  it("Guard takes 1 off each hit but can be shoved; Brace Mk II also gives Plating 1", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1) } });
    const r = run(s, { a: plan(A("swipe", { dir: 3 })), b: plan(A("guard")) });
    expect(mech(r.after, "b").hp).toBe(4 - 1);
    expect(mech(r.after, "b").pos).toEqual(H(0, 2));
    const s2 = arena({ a: { at: H(0, 0) }, b: { at: H(0, 2), modules: [["bracingstruts", 2]] } });
    const r2 = run(s2, { a: plan(A("missile", { target: H(0, 2) }), A("missile", { target: H(0, 2) })), b: plan(A("brace")) });
    // slot 1: 2 - 1 (brace) - 1 (plating) = 0; slot 2: the plating lasts the round but is spent, so 2
    expect(mech(r2.after, "b").hp).toBe(4 - 2);
  });

  it("Targeting Visor stretches every ranged card that targets plates", () => {
    const s = arena({ a: { at: H(0, 0), modules: ["visor", "twinrack"] }, b: { at: H(0, 3) } });
    const b = boardOf(s);
    const reach = (card: string) => Math.max(...aimActions(b, mech(s, "a"), card, H(0, 0)).flatMap((x) => [x.target, ...(x.targets ?? [])]).filter(Boolean).map((t) => Math.max(Math.abs(t!.q), Math.abs(t!.r), Math.abs(t!.q + t!.r))));
    expect([reach("potshot"), reach("missile")]).toEqual([3, 3]);
  });

  it("tops a deck back up with basic cards when a module comes off", () => {
    const allowed = allowedCards(kitOf(bareLoadout("journeyman")));
    const fixed = fixDeck(["salvo", "salvo", "salvo", "missile", "dash", "swipe"], allowed);
    expect(fixed.length).toBe(8);
    expect(fixed.includes("salvo")).toBe(false);
  });

  it("Foresight and the Processing Unit draw more; Predictive Suite peeks at rivals' hands", () => {
    const s = newMatch(["o", "b"], 11, {}, "cards", {
      loadouts: { o: buildLoadout("oracle", 1, ["epu", "predictive"], ["missile", "missile", "missile", "dash", "dash", "dash", "swipe", "swipe", "swipe", "brace"]) },
    });
    expect(mech(s, "o").cards!.hand.length).toBe(6);
    expect(mech(s, "o").priv.peek.b.length).toBe(1);
    const v = redactState(s, "o");
    expect(mech(v, "b").cards!.hand.filter((c) => c !== HIDDEN).length).toBe(1);
    expect(mech(redactState(s, "b"), "o").priv.peek).toEqual({});
  });

  it("new frame traits: Nimble, Lookout, Picket, Juggernaut, Citadel, Warm-up, and flagships' built-in parts", () => {
    const b0 = (fr: string) => {
      const s = arena({ a: { at: H(0, 0), frame: fr }, b: { at: H(0, 4) } });
      return { s, b: boardOf(s) };
    };
    const reach = (fr: string, card: string) => {
      const { s, b } = b0(fr);
      return Math.max(...aimActions(b, mech(s, "a"), card, H(0, 0)).map((x) => x.dist ?? Math.max(...x.targets!.map((t) => distance(t, H(0, 0))))));
    };
    expect([reach("kitehawk", "step"), reach("journeyman", "step")]).toEqual([2, 1]);
    expect([reach("lookout", "potshot"), reach("lookout", "missile")]).toEqual([3, 3]);
    // Picket halves the first bump; Juggernaut's collisions deal +2
    const jug = arena({ a: { at: H(0, 0), frame: "juggernaut" }, b: { at: H(0, 2), frame: "picket" } });
    const rj = run(jug, { a: plan(A("dash", { dir: 3, dist: 2 })) });
    expect(mech(rj.after, "b").hp).toBe(4 - Math.floor(3 / 2));
    // Citadel: Guard stops the shove too
    const cit = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), frame: "citadel" } });
    const rc = run(cit, { a: plan(A("swipe", { dir: 3 })), b: plan(A("guard")) });
    expect(mech(rc.after, "b").pos).toEqual(H(0, 1));
    expect(mech(rc.after, "b").hp).toBe(7 - 1);
    // flagships carry a part's passive, and Sibyl holds 6
    expect(kitOf(bareLoadout("peregrine")).passives.momentum).toBe(1);
    expect(kitOf(bareLoadout("sibyl")).hand).toBe(6);
    // Abacus: 2 cards instead of 1 at the end of rounds 1 and 2
    const ab = newMatch(["a", "b"], 5, {}, "cards", { loadouts: { a: bareLoadout("abacus"), b: bareLoadout("journeyman") } });
    for (const m of ab.mechs) m.cards!.hand = ["step", "step", "jab", "guard"];
    const play = plan(A("guard"), A("jab", { dir: 0 }));
    const r1 = resolveRound(ab, { a: play, b: play });
    expect(r1.after.mechs.map((m) => m.cards!.hand.length)).toEqual([4, 3]);
  });

  it("frame traits: Light dashes 3, Heavy bumps harder, Rangefinder reaches further, Leverage shoves further, Stubborn shrugs off bumps", () => {
    const light = arena({ a: { at: H(0, 0), frame: "swiftlet" }, b: { at: H(3, 0) } });
    expect(run(light, { a: plan(A("dash", { dir: 3, dist: 3 })) }).after.mechs[0].pos).toEqual(H(0, 3));
    const heavy = arena({ a: { at: H(0, 0), frame: "bullhorn" }, b: { at: H(0, 2) } });
    const r = run(heavy, { a: plan(A("dash", { dir: 3, dist: 2 })) });
    expect(mech(r.after, "b").hp).toBe(4 - 2);
    expect(mech(r.after, "a").hp).toBe(4 - 1);
    const lev = arena({ a: { at: H(0, 0), frame: "weaver" }, b: { at: H(0, 1) } });
    expect(mech(run(lev, { a: plan(A("swipe", { dir: 3 })) }).after, "b").pos).toEqual(H(0, 3));
    // Stubborn: a Rampart takes no bump damage, the mech that runs into it does
    const wall = arena({ a: { at: H(0, 0), frame: "rampart" }, b: { at: H(0, 2) } });
    const r3 = run(wall, { b: plan(A("dash", { dir: 0, dist: 2 })) });
    expect(mech(r3.after, "a").hp).toBe(4);
    expect(mech(r3.after, "b").hp).toBe(4 - 1);
  });
});

describe("buffed attacks", () => {
  const at = (hs: Hex[]) => ({ targets: hs });
  const hp = (r: { after: MatchState }, id: string) => mech(r.after, id).hp;

  it("Missile and Furnace Shot fire at 2 plates, full damage on each; Furnace only burns you when it misses", () => {
    const s = arena({ a: { at: H(0, 0), hp: 4, modules: ["furnacecannon"] }, b: { at: H(0, 2) }, c: { at: H(2, 0) } });
    const r = run(s, { a: plan(A("missile", at([H(0, 2), H(2, 0)]))) });
    expect([hp(r, "b"), hp(r, "c")]).toEqual([2, 2]);
    const r2 = run(s, { a: plan(A("furnace", at([H(0, 2), H(2, 0)]))) });
    expect([hp(r2, "a"), hp(r2, "b"), hp(r2, "c")]).toEqual([4, 1, 1]);
    const r3 = run(s, { a: plan(A("furnace", at([H(0, 3), H(1, 1)]))) });
    expect([hp(r3, "a"), hp(r3, "b"), hp(r3, "c")]).toEqual([3, 4, 4]);
  });

  it("Scrap Burst hits everyone around for 4, and costs you 2 only if nobody is there", () => {
    const s = arena({ a: { at: H(0, 0), frame: "kiln", modules: ["scrapcharge"] }, b: { at: H(0, -1), hp: 6 }, c: { at: H(1, 0), hp: 6 } });
    const full = mech(s, "a").hp;
    const r = run(s, { a: plan(A("scrapburst")) });
    expect([hp(r, "a"), hp(r, "b"), hp(r, "c")]).toEqual([full, 2, 2]);
    const alone = run(s, { a: plan(idle, A("scrapburst")), b: plan(A("step", { dir: 0, dist: 1 })), c: plan(A("step", { dir: 2, dist: 1 })) });
    expect(hp(alone, "a")).toBe(full - 2);
  });

  it("Haymaker carries through to the plate beyond, shoving both, unless a wall is in the way", () => {
    const specs = { a: { at: H(0, 0), frame: "bullhorn", modules: ["piston"] }, b: { at: H(0, -1), hp: 6 }, c: { at: H(0, -2), hp: 6 } };
    const r = run(arena(specs), { a: plan(A("haymaker", { dir: 0 })) });
    expect([hp(r, "b"), hp(r, "c")]).toEqual([3, 4]);
    expect([mech(r.after, "b").pos, mech(r.after, "c").pos]).toEqual([H(0, -2), H(0, -3)]);
    const walled = arena({ a: specs.a, c: specs.c }, { terrain: [{ at: H(0, -1), kind: "wall", hp: 0 }] });
    expect(hp(run(walled, { a: plan(A("haymaker", { dir: 0 })) }), "c")).toBe(6);
  });

  it("Bite feeds you once, however many it hits", () => {
    const s = arena({ a: { at: H(0, 0), hp: 2, modules: ["jaws"] }, b: { at: H(0, -1) }, c: { at: H(1, -1) } });
    mech(s, "a").st.healCap = 4;
    expect(hp(run(s, { a: plan(A("bite", { dir: 0 })) }), "a")).toBe(3);
  });

  it("Railshot goes through Guard, Brace and cover, but not Plating", () => {
    const shot = (guard: string, card = "railshot") => {
      const s = arena({ a: { at: H(0, 0), modules: ["rail"] }, b: { at: H(0, 2), frame: "rampart", modules: ["ablative"], hp: 6 } });
      const a = card === "railshot" ? A("railshot", { dir: 3 }) : A("missile", at([H(0, 2)]));
      return 6 - hp(run(s, { a: plan(a), b: plan(A(guard)) }), "b");
    };
    expect([shot("idle"), shot("guard"), shot("brace"), shot("fortify")]).toEqual([2, 2, 2, 1]);
    expect(shot("guard", "missile")).toBe(1);
  });

  it("Jam and Disrupt reach a mech on either of their 2 plates, and Spot Marks both", () => {
    const s = arena({ a: { at: H(0, 0), frame: "weaver", modules: ["emp"] }, b: { at: H(0, 2) }, c: { at: H(2, 0) } });
    const r = run(s, { a: plan(A("jam", at([H(0, 2), H(2, 0)]))) });
    expect([hp(r, "b"), hp(r, "c")]).toEqual([3, 3]);
    expect(ofType(r.events, "status").flatMap((e) => e.notes).filter((n) => n.kind === "jam").map((n) => n.id).sort()).toEqual(["b", "c"]);
    const t = arena({ a: { at: H(0, 0), frame: "spotter", modules: ["drone"] }, b: { at: H(0, 3) }, c: { at: H(3, 0) } });
    const r2 = run(t, { a: plan(A("spot", at([H(0, 3), H(3, 0)]))) });
    expect([hp(r2, "b"), hp(r2, "c")]).toEqual([3, 3]);
    expect([mech(r2.after, "b").st.markUntil, mech(r2.after, "c").st.markUntil]).toEqual([4, 4]);
  });

  it("Bite, Cluster and Siege hit harder in the middle", () => {
    const s = arena({ a: { at: H(0, 0), hp: 3, modules: ["jaws"] }, b: { at: H(0, -1) }, c: { at: H(1, -1) } });
    const r = run(s, { a: plan(A("bite", { dir: 0 })) });
    expect([hp(r, "a"), hp(r, "b"), hp(r, "c")]).toEqual([4, 2, 3]);
    const b = boardOf(s);
    const dmg = (card: string) => footprint(b, mech(s, "a"), A(card, { target: H(0, 3) }), H(0, 0)).map((t) => t.dmg);
    expect(dmg("cluster")).toEqual([2, 1, 1, 1, 1, 1, 1]);
    expect(dmg("siege")).toEqual([5, 3, 3, 3, 3, 3, 3]);
  });

  it("two Spots on one Fault Tolerance mech: the stronger Mark is ignored, whoever is listed first", () => {
    const specs = {
      a: { at: H(0, -2), frame: "spotter", modules: ["drone"] },
      b: { at: H(0, 0), hp: 6, modules: ["faulttol"] },
      c: { at: H(0, 2), frame: "spotter", modules: [["drone", 2]] as [string, number][] },
    };
    const go = (flip: boolean) => {
      const s = arena(specs);
      if (flip) s.mechs.reverse();
      return mech(run(s, { a: plan(A("spot", at([H(0, 0)]))), c: plan(A("spot", at([H(0, 0)]))) }).after, "b").st.markN;
    };
    expect([go(false), go(true)]).toEqual([1, 1]);
  });

  it("the AI is offered volleys that cover where a rival goes and where it stands", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 2) } });
    const here = H(0, 2);
    const focus = [here, ...[0, 1, 2, 3, 4, 5].map((d) => step(here, d))];
    const shots = aimActions(boardOf(s), mech(s, "a"), "missile", H(0, 0), false, focus);
    expect(shots.length).toBeGreaterThan(2);
    for (const x of shots) expect(x.targets!.some((t) => key(t) === key(here))).toBe(true);
  });
});

describe("hype", () => {
  const hypeOf = (r: { after: MatchState }, id: string) => mech(r.after, id).hype;
  const tally = (over: object) => ({ points: 0, hits: 0, reads: 0, kos: 0, ringouts: 0, ...over });
  const volley = (...targets: Hex[]) => A("missile", { targets });

  it("a hit scores 10, and 25 when the rival had moved onto that plate", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 2) } });
    const still = run(s, { a: plan(volley(H(0, 2))) });
    expect(hypeOf(still, "a")).toEqual(tally({ points: 10, hits: 1 }));
    const read = run(s, { a: plan(volley(H(1, 1))), b: plan(A("dash", { dir: 1, dist: 1 })) });
    expect(hypeOf(read, "a")).toEqual(tally({ points: 25, hits: 1, reads: 1 }));
    expect(ofType(read.events, "hype").flatMap((e) => e.awards)).toEqual([{ id: "a", kind: "read", on: "b", n: 25 }]);
    const miss = run(s, { a: plan(volley(H(0, 2))), b: plan(A("dash", { dir: 1, dist: 1 })) });
    expect(hypeOf(miss, "a")?.points ?? 0).toBe(0);
  });

  it("being shoved or standing still is not a read, and neither is a move that went nowhere", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1) }, c: { at: H(0, 5) } });
    // the swipe shoves b to (0,2); the missile then finds it there
    const r = run(s, { a: plan(A("swipe", { dir: 3 }), volley(H(0, 2))) });
    expect(hypeOf(r, "a")).toEqual(tally({ points: 60, hits: 2, kos: 1 }));
    const back = arena({ a: { at: H(0, 0) }, b: { at: H(0, 2) } });
    const r2 = run(back, { a: plan(idle, volley(H(0, 2))), b: plan(A("dash", { dir: 1, dist: 1 }), A("dash", { dir: 4, dist: 1 })) });
    expect(hypeOf(r2, "a")).toEqual(tally({ points: 10, hits: 1 }));
  });

  it("a guarded hit still scores; a blocked or dodged one doesn't", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), frame: "rampart", modules: ["towershield"] } });
    expect(hypeOf(run(s, { a: plan(A("jab", { dir: 3 })), b: plan(A("guard")) }), "a")!.points).toBe(10);
    expect(hypeOf(run(s, { a: plan(A("jab", { dir: 3 })), b: plan(A("shieldwall", { dir: 0 })) }), "a")?.points ?? 0).toBe(0);
    const f = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1), frame: "swiftlet", modules: ["wings"] } });
    expect(hypeOf(run(f, { a: plan(A("swipe", { dir: 3 })), b: plan(A("flutter", { dir: 1, dist: 1 })) }), "a")?.points ?? 0).toBe(0);
  });

  it("a knockout scores 40, a ring-out 50, and a knockout by two pilots pays both", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 2), hp: 2 }, c: { at: H(0, 4) } });
    const solo = run(s, { a: plan(volley(H(0, 2))) });
    expect(hypeOf(solo, "a")).toEqual(tally({ points: 50, hits: 1, kos: 1 }));
    const both = run(s, { a: plan(volley(H(0, 2))), c: plan(volley(H(0, 2))) });
    expect([hypeOf(both, "a")!.points, hypeOf(both, "c")!.points]).toEqual([50, 50]);
    const edge = arena({ a: { at: H(0, -4) }, b: { at: H(0, -5) } });
    expect(hypeOf(run(edge, { a: plan(A("jab", { dir: 0 })) }), "a")).toEqual(tally({ points: 60, hits: 1, kos: 1, ringouts: 1 }));
  });

  it("walking off the edge of a cull alone pays nobody; being shoved onto a falling plate pays the shover", () => {
    const drop = { flagged: [H(0, 5)] } as Partial<MatchState>;
    const stay = arena({ a: { at: H(0, 0) }, b: { at: H(0, 5) } }, drop);
    const r = run(stay, {});
    expect(mech(r.after, "b").alive).toBe(false);
    expect(hypeOf(r, "a")?.points ?? 0).toBe(0);
    const shoved = run(arena({ a: { at: H(0, 3) }, b: { at: H(0, 4) } }, drop), { a: plan(idle, A("jab", { dir: 3 })) });
    expect(mech(shoved.after, "b").alive).toBe(false);
    expect(hypeOf(shoved, "a")).toEqual(tally({ points: 60, hits: 1, kos: 1, ringouts: 1 }));
  });

  it("a mine scores for whoever laid it, whenever it goes off", () => {
    const s = arena({ k: { at: H(0, 0), frame: "weaver", modules: ["minelayer"] }, b: { at: H(2, 0) } });
    const laid = run(s, { k: plan(A("mine", { target: H(1, 0) })) }).after;
    const r = run(laid, { b: plan(A("dash", { dir: 5, dist: 1 })) });
    expect(hypeOf(r, "k")).toEqual(tally({ points: 25, hits: 1, reads: 1 }));
  });

  it("one card scores once per rival, adds up over the match, and doesn't depend on the order pilots are listed", () => {
    const specs = { a: { at: H(0, 0) }, b: { at: H(0, 1), hp: 3 }, c: { at: H(1, 0), hp: 3 } };
    const plans = { a: plan(A("swipe", { dir: 2 }), volley(H(0, 2), H(2, 0))), b: plan(A("swipe", { dir: 0 })), c: plan(idle, A("swipe", { dir: 5 })) };
    const r1 = run(arena(specs), plans);
    const flipped = arena(specs);
    flipped.mechs.reverse();
    const r2 = run(flipped, plans);
    for (const id of ["a", "b", "c"]) expect(hypeOf(r2, id)).toEqual(hypeOf(r1, id));
    const sum = ofType(r1.events, "hype").flatMap((e) => e.awards).filter((x) => x.id === "a").reduce((n, x) => n + x.n, 0);
    expect(hypeOf(r1, "a")!.points).toBe(sum);
    expect(hypeLines(hypeOf(r1, "a")!).reduce((n, l) => n + l.points, 0)).toBe(sum);
  });
});

describe("self destruct", () => {
  const sd = A("selfdestruct");
  it("takes both actions, needs no card, and blasts every neighbour for 1 and a shove", () => {
    const s = arena({ a: { at: H(0, 0), hand: ["brace"] }, b: { at: H(0, -1) }, c: { at: H(1, 0) }, d: { at: H(3, -3) } });
    const p = sanitizePlan(s, mech(s, "a"), [sd, A("brace")]);
    expect(p.map((x) => x.kind)).toEqual(["selfdestruct", "wind"]);
    const r = run(s, { a: p });
    expect(mech(r.after, "a").alive).toBe(false);
    expect(mech(r.after, "b").hp).toBe(mech(s, "b").hp - 1);
    expect(mech(r.after, "b").pos).toEqual(H(0, -2));
    expect(mech(r.after, "c").pos).toEqual(H(2, 0));
    expect(mech(r.after, "d").hp).toBe(mech(s, "d").hp);
    // it never leaves the hand short
    expect(mech(r.after, "a").cards?.hand).toContain("brace");
    expect(r.after.over).toBe(false);
  });

  it("goes off even through a Martyr Engine, a Jam or a Disrupt", () => {
    const s = arena({ a: { at: H(0, 0), frame: "pyre", modules: ["martyr"] }, b: { at: H(0, -2) } });
    mech(s, "a").st.jammed = true;
    const r = run(s, { a: plan(sd) });
    expect(mech(r.after, "a").alive).toBe(false);
    expect(ofType(r.events, "status").flatMap((e) => e.notes).some((n) => n.kind === "martyr")).toBe(false);
  });

  it("taking the last rival down with it is a draw, however much Structure it had", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, -1), hp: 1 } });
    const r = run(s, { a: plan(sd) });
    expect(r.after.over).toBe(true);
    expect(r.after.draw).toBe(true);
    expect(r.after.winner).toBeNull();
  });

  it("if the last rival survives the blast, they win", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, -1) } });
    const r = run(s, { a: plan(sd) });
    expect(r.after.winner).toBe("b");
  });

  it("planned in the second slot, it winds up into next round like any 2 AP card", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(3, -3) } });
    const p = sanitizePlan(s, mech(s, "a"), [A("brace"), sd]);
    expect(p[1].kind).toBe("selfdestruct");
    const r = run(s, { a: p });
    expect(mech(r.after, "a").alive).toBe(true);
    expect(mech(r.after, "a").st.charge?.action.kind).toBe("selfdestruct");
  });
});

describe("card faces", () => {
  it("every face line fits the card, at Mk I and Mk II", () => {
    for (const d of Object.values(CARDS)) for (const l of [...d.face, ...(d.face2 ?? [])]) expect(l.length, `${d.id}: ${l}`).toBeLessThanOrEqual(10);
  });
});
