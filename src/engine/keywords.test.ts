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
  sanitizePlan,
  hypeLines,
  key,
  ring,
  PREBUILTS,
  EXAMPLE_BUILDS,
  VENUES,
  CARDS,
  CARD_MODULE,
  MODULES,
  MAKER_MODULES,
  FRAMES,
  BASIC_CARDS,
  BASIC_DECK,
  frameEnergy,
  frameMinDeck,
  minDeckOf,
  moduleEnergy,
  modulePrice,
  fits,
  buildCost,
  movesYou,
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
  /** Frame upgrades. */
  up?: { energy?: number; hp?: number };
  modules?: (string | [string, number])[];
  /** Cards in hand. Omit for no hand limit. */
  hand?: string[];
  draw?: string[];
}

function pilot(id: string, sp: Spec): Mech {
  const frame = sp.frame ?? "journeyman";
  let lo: Loadout = bareLoadout(frame);
  if (sp.modules?.length) lo = buildLoadout(frame, sp.up ?? {}, sp.modules, lo.deck);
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

describe("terrain", () => {
  it("walls block movement; a shove into one is a bump", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1) } }, { terrain: [{ at: H(0, 2), kind: "wall", hp: 0 }] });
    const r = run(s, { a: plan(A("jab", { dir: 3 })), b: plan(idle, A("step", { dir: 3, dist: 1 })) });
    expect(mech(r.after, "b").pos).toEqual(H(0, 1));
    expect(mech(r.after, "b").hp).toBe(4 - 2 - 1);
  });

  it("pillars take damage from strikes and break into plain plates", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(3, 0) } }, { terrain: [{ at: H(0, 2), kind: "pillar", hp: 3 }] });
    let st = s;
    for (let i = 0; i < 2; i++) st = run(st, { a: plan(A("missile", { targets: [H(0, 2), H(1, 1)] })) }).after;
    expect(st.terrain).toEqual([]);
  });

  it("line cards stop at walls; lobbed cards pass over", () => {
    const s = arena({ a: { at: H(0, 0), frame: "shrike", modules: ["rail"] }, b: { at: H(0, 3) } }, { terrain: [{ at: H(0, 2), kind: "wall", hp: 0 }] });
    const r = run(s, { a: plan(A("railshot", { dir: 3 })) });
    expect(mech(r.after, "b").hp).toBe(4);
    const lob = arena({ a: { at: H(0, 0) }, b: { at: H(0, 2) } }, { terrain: [{ at: H(0, 1), kind: "wall", hp: 0 }] });
    const r2 = run(lob, { a: plan(A("missile", { targets: [H(0, 2), H(1, 1)] })) });
    expect(mech(r2.after, "b").hp).toBe(2);
  });

  it("holes ring out what is shoved in, and line cards pass over them", () => {
    const s = arena({ a: { at: H(0, 0), frame: "shrike", modules: ["rail"] }, b: { at: H(0, 3), hp: 5 } }, { voids: [H(0, 2)] });
    const r = run(s, { a: plan(A("railshot", { dir: 3 })) });
    expect(mech(r.after, "b").hp).toBe(3);
    const s2 = arena({ a: { at: H(0, 0) }, b: { at: H(0, 1) } }, { voids: [H(0, 2)] });
    const r2 = run(s2, { a: plan(A("jab", { dir: 3 })) });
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
    let s = newMatch(["a", "b"], 3, {}, "cards", { venue: "crucible", radius: 4 });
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

  it("prebuilt decks meet their frame's minimum, can move, and keep their price", () => {
    const price: Record<string, number> = { standard: 400, skylark: 2400, ram: 2400, longwatch: 2400, gatehouse: 2000, snare: 2400, bonfire: 3200, duelist: 3000, clockwork: 2200 };
    for (const { id, loadout } of PREBUILTS) {
      expect([id, loadout.deck.length >= frameMinDeck(FRAMES[loadout.frame])]).toEqual([id, true]);
      expect([id, loadout.deck.filter((c) => movesYou(mech(arena({ a: { at: H(0, 0) } }), "a"), A(c))).length >= 2]).toEqual([id, true]);
      expect([id, buildCost(loadout)]).toEqual([id, price[id]]);
    }
  });

  it("the catalogue has 26 frames (stock, 9 entry, 8 line, 8 flagships), 56 modules, and every module card exists", () => {
    expect(Object.keys(FRAMES).length).toBe(26);
    expect([0, 1, 2, 3].map((t) => Object.values(FRAMES).filter((f) => f.tier === t).length)).toEqual([1, 9, 8, 8]);
    for (const f of Object.values(FRAMES)) if (f.tier === 3) expect([f.id, f.structure >= 6, f.energy, f.price]).toEqual([f.id, true, 5, 3500]);
    expect(Object.keys(MODULES).length).toBe(56);
    for (const m of Object.values(MODULES)) for (const c of [...m.cards, ...(m.mk2Cards ?? [])]) expect(CARDS[c]).toBeDefined();
    // every card but the stock four, the classic-only Brace, Self Destruct and LURCH comes from one module
    const loose = Object.keys(CARDS).filter((c) => !CARD_MODULE[c] && !BASIC_CARDS.includes(c));
    expect(loose.sort()).toEqual(["brace", "lurch", "selfdestruct"]);
  });

  it("no card takes more than 2 actions", () => {
    for (const d of Object.values(CARDS)) expect([d.id, Math.max(...d.ap) <= 2]).toEqual([d.id, true]);
  });

  it("only Circuit frames have a GENERIC hardpoint, from their League Mount", () => {
    for (const f of Object.values(FRAMES)) expect([f.id, f.hardpoints.includes("generic")]).toEqual([f.id, f.maker === "circuit"]);
    expect(fits(MODULES.katana, "generic")).toBe(true);
    expect(fits(MODULES.katana, "back")).toBe(false);
  });

  it("every frame comes with its maker's module built in, for free", () => {
    for (const f of Object.values(FRAMES)) {
      const kit = kitOf(bareLoadout(f.id));
      expect([f.id, kit.passives[MAKER_MODULES[f.maker].passive]]).toEqual([f.id, 1]);
      expect(kit.energyUsed).toBe(0);
    }
  });

  it("a deck needs 4 + 2 cards per energy of the frame at Mk I", () => {
    expect(["journeyman", "rampart", "swiftlet", "pyre"].map((f) => frameMinDeck(FRAMES[f]))).toEqual([8, 10, 12, 14]);
    // Mk II adds energy, not deck size
    expect(minDeckOf({ frame: "swiftlet" })).toBe(12);
    for (const f of Object.values(FRAMES)) expect([f.id, bareLoadout(f.id).deck.length]).toEqual([f.id, frameMinDeck(f)]);
    const short = bareLoadout("swiftlet");
    short.deck = short.deck.slice(0, 11);
    expect(loadoutProblems(short).join()).toMatch(/at least 12/);
  });

  it("frame upgrades add 1 energy or 1 Structure each, up to 3 of each; a module's Mk II costs 1 more energy", () => {
    expect([0, 1, 3].map((n) => frameEnergy(FRAMES.rampart, { energy: n, hp: 0 }))).toEqual([3, 4, 6]);
    const base = kitStructure(kitOf(bareLoadout("journeyman")));
    expect(kitStructure(kitOf({ ...bareLoadout("journeyman"), up: { energy: 3, hp: 0 } }))).toBe(base);
    expect(kitStructure(kitOf({ ...bareLoadout("journeyman"), up: { energy: 0, hp: 2 } }))).toBe(base + 2);
    expect(kitOf({ ...bareLoadout("journeyman"), up: { energy: 2, hp: 0 } }).energy).toBe(4);
    expect(loadoutProblems({ ...bareLoadout("journeyman"), up: { energy: 4, hp: 0 } }).join()).toMatch(/0 to 3/);
    expect(loadoutProblems({ ...bareLoadout("journeyman"), up: { energy: 3, hp: 3 } })).toEqual([]);
    expect([1, 2].map((mk) => moduleEnergy(MODULES.blinkdrive, mk))).toEqual([2, 3]);
    expect(kitOf(buildLoadout("swiftlet", {}, [["blinkdrive", 2]], [])).levels.blink).toBe(2);
  });

  it("a part's tier sets its price and standing, apart from its energy; a Tier 3 card is 1 copy", () => {
    expect([MODULES.armblade, MODULES.katana, MODULES.nodachi].map((m) => [m.tier, m.energy, m.standing, modulePrice(m)])).toEqual([
      [1, 1, "walkin", 200],
      [2, 1, "customer", 600],
      [3, 2, "partner", 1500],
    ]);
    const sig = buildLoadout("hatamoto", {}, ["nodachi"]);
    expect(sig.deck.filter((c) => c === "issen").length).toBe(1);
    sig.deck.push("issen");
    expect(loadoutProblems(sig).join()).toMatch(/signature/);
  });

  it("checks energy, slots and decks", () => {
    const lo = buildLoadout("journeyman", {}, ["visor", "missilepod"]);
    expect(lo.deck.filter((c) => c === "missile").length).toBe(2);
    expect(loadoutProblems(lo)).toEqual([]);
    lo.slots[0] = { module: "visor", mk: 2 };
    expect(loadoutProblems(lo).join()).toMatch(/energy/);
    const wrong = bareLoadout("swiftlet");
    wrong.slots[0] = { module: "missilepod", mk: 1 };
    expect(loadoutProblems(wrong).join()).toMatch(/doesn't fit/);
    const deck = bareLoadout("journeyman");
    deck.deck = ["missile", ...deck.deck];
    expect(loadoutProblems(deck).join()).toMatch(/needs its module/);
  });

  it("the stock deck: Step, Jab, Potshot and Defend, and a hand of 4", () => {
    expect(BASIC_DECK).toEqual(["step", "step", "step", "jab", "jab", "potshot", "potshot", "guard"]);
    expect([...allowedCards(stockKit())].sort()).toEqual(["guard", "jab", "potshot", "step"]);
    expect(stockKit().energy).toBe(2);
    expect(stockKit().hand).toBe(4);
    for (const [part, card] of [["jumpjets", "dash"], ["armblade", "swipe"], ["missilepod", "missile"], ["bracingstruts", "fortify"]]) {
      expect(MODULES[part]).toMatchObject({ maker: "circuit", energy: 1, standing: "walkin", cards: [card] });
      expect(loadoutProblems(buildLoadout("journeyman", {}, [part]))).toEqual([]);
    }
    expect(loadoutProblems(buildLoadout("journeyman", {}, ["jumpjets", "missilepod", "armblade"])).join()).toMatch(/energy/);
  });

  it("tops a deck back up with stock cards when a module comes off", () => {
    const lo = buildLoadout("journeyman", {}, ["missilepod"]);
    const fixed = fixDeck(lo.deck, allowedCards(stockKit()), 8);
    expect(fixed.length).toBe(8);
    expect(fixed.every((c) => BASIC_CARDS.includes(c))).toBe(true);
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
    // the jab shoves b to (0,2); the missile then finds it there
    const r = run(s, { a: plan(A("jab", { dir: 3 }), volley(H(0, 2))) });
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
    expect(hypeOf(run(f, { a: plan(A("jab", { dir: 3 })), b: plan(A("flutter", { target: H(1, 0) })) }), "a")?.points ?? 0).toBe(0);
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
    const laid = run(s, { k: plan(A("mine", { targets: [H(1, 0)] })) }).after;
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

  it("goes off even through a Martyr Engine or a cancelled action", () => {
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

  it("can't be planned in the second slot: it takes both actions of one round", () => {
    const s = arena({ a: { at: H(0, 0) }, b: { at: H(3, -3) } });
    const p = sanitizePlan(s, mech(s, "a"), [A("guard"), sd]);
    expect(p.map((x) => x.kind)).toEqual(["guard", "idle"]);
  });
});

describe("card faces", () => {
  it("every face line fits the card, at Mk I and Mk II", () => {
    for (const d of Object.values(CARDS)) for (const l of [...d.face, ...(d.face2 ?? [])]) expect(l.length, `${d.id}: ${l}`).toBeLessThanOrEqual(10);
  });
});
