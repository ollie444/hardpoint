// A small staged moment for every card: who stands where and what they play, resolved by the real rules. The
// ability lab (fxlab.ts, open /fxlab.html on the dev server) plays these so each card's animation can be watched on
// its own, and a test checks that every card in the game has one, so no card is left without its animation.

import { type Action, type Hex, type MatchState, type Mech, type Plan, type Resolution, CARDS, freshStatus, freshPrivate, stockKit, resolveRound } from "../engine";

export interface FxScene {
  card: string;
  /** The card player, the rival (and a second rival, for cards that reach several). */
  a: Hex;
  b: Hex;
  c?: Hex;
  act: Action;
  /** What the rival does (default: nothing). */
  bAct?: Action;
  /** The card player's second action. */
  a2?: Action;
  /** Mk II. */
  mk2?: boolean;
  /** Start hurt (VENDETTA, REPAIR). */
  hp?: number;
  lurch?: boolean;
}

const H = (q: number, r: number): Hex => ({ q, r });
const A = (kind: string, rest: Partial<Action> = {}): Action => ({ kind, ...rest });

// directions: 0 N  1 NE  2 SE (right and down)  3 S  4 SW  5 NW
export const FX_SCENES: FxScene[] = [
  // moves
  { card: "step", a: H(-2, 0), b: H(2, 0), act: A("step", { dir: 2, dist: 1 }) },
  { card: "dash", a: H(-2, 0), b: H(2, 0), act: A("dash", { dir: 2, dist: 2 }) },
  { card: "leap", a: H(-2, 0), b: H(2, -1), c: H(-1, 0), act: A("leap", { target: H(0, 0) }) },
  { card: "zipline", a: H(-2, 0), b: H(3, -1), act: A("zipline", { dir: 2, dist: 3 }) },
  { card: "bulldoze", a: H(-1, 0), b: H(0, 0), act: A("bulldoze", { dir: 2, dist: 1 }) },
  { card: "ram", a: H(-2, 0), b: H(1, 0), act: A("ram", { dir: 2, dist: 3 }) },
  { card: "quickstep", a: H(-2, 0), b: H(1, 0), act: A("quickstep", { dir: 2, dist: 1 }), a2: A("jab", { dir: 2 }) },
  { card: "blink", a: H(-2, 0), b: H(2, -1), act: A("blink", { target: H(1, 0) }) },
  { card: "flutter", a: H(-1, 0), b: H(1, 0), act: A("flutter", { target: H(0, 0) }), bAct: A("jab", { dir: 5 }) },
  { card: "trance", a: H(0, 0), b: H(1, 0), act: A("trance"), bAct: A("jab", { dir: 5 }) },
  { card: "shoulder", a: H(-2, 0), b: H(0, 0), act: A("shoulder", { dir: 2, dist: 1 }) },
  { card: "passcut", a: H(-1, 0), b: H(0, 0), act: A("passcut", { target: H(1, 0) }) },
  { card: "strafe", a: H(-2, 0), b: H(1, 0), c: H(1, -1), act: A("strafe", { dir: 2, dist: 1, targets: [H(1, 0), H(1, -1)] }) },
  { card: "lurch", a: H(-1, 0), b: H(2, 0), act: A("lurch", { dir: 2, dist: 1, of: "jab" }), lurch: true },
  // melee
  { card: "jab", a: H(-1, 0), b: H(0, 0), act: A("jab", { dir: 2 }) },
  { card: "kick", a: H(-1, 0), b: H(0, 0), act: A("kick", { dir: 2 }) },
  { card: "grab", a: H(-1, 0), b: H(0, 0), c: H(0, -1), act: A("grab", { dir: 2 }) },
  { card: "haymaker", a: H(-1, 0), b: H(0, 0), c: H(0, -1), act: A("haymaker", { dir: 2 }), mk2: true },
  { card: "swipe", a: H(-1, 0), b: H(0, 0), c: H(-1, 1), act: A("swipe", { dir: 2 }) },
  { card: "whirl", a: H(0, 0), b: H(1, 0), c: H(-1, 0), act: A("whirl") },
  { card: "cut", a: H(-1, 0), b: H(0, 0), c: H(1, 0), act: A("cut", { dir: 2 }), mk2: true },
  { card: "stun", a: H(-1, 0), b: H(0, 0), act: A("stun", { dir: 2 }) },
  { card: "allin", a: H(-1, 0), b: H(0, 0), act: A("allin", { dir: 2, target: H(0, 0), x: 2 }) },
  { card: "scrapburst", a: H(0, 0), b: H(1, 0), c: H(-1, 0), act: A("scrapburst") },
  { card: "cyclone", a: H(0, 0), b: H(1, 0), c: H(-1, 1), act: A("cyclone") },
  { card: "quake", a: H(0, 0), b: H(1, 0), c: H(-2, 0), act: A("quake"), mk2: true },
  { card: "vendetta", a: H(-1, 0), b: H(0, 0), act: A("vendetta", { dir: 2 }), hp: 3 },
  { card: "issen", a: H(-1, 0), b: H(0, 0), c: H(1, 0), act: A("issen", { dir: 2 }) },
  { card: "selfdestruct", a: H(0, 0), b: H(1, 0), c: H(-1, 0), act: A("selfdestruct") },
  // ranged
  { card: "potshot", a: H(-2, 0), b: H(0, 0), c: H(0, -1), act: A("potshot", { targets: [H(0, 0), H(0, -1)] }) },
  { card: "missile", a: H(-2, 0), b: H(0, 0), c: H(0, -1), act: A("missile", { targets: [H(0, 0), H(0, -1)] }) },
  { card: "mortar", a: H(-2, 0), b: H(1, 0), act: A("mortar", { targets: [H(1, 0), H(1, -1), H(0, 0), H(0, 1)] }) },
  { card: "mine", a: H(-2, 0), b: H(2, 0), act: A("mine", { targets: [H(-1, 0)] }), mk2: false },
  { card: "railshot", a: H(-2, 0), b: H(0, 0), c: H(2, 0), act: A("railshot", { dir: 2 }), mk2: true },
  { card: "harpoon", a: H(-2, 0), b: H(1, 0), act: A("harpoon", { dir: 2 }) },
  { card: "bombard", a: H(-2, 0), b: H(1, 0), act: A("bombard", { targets: [H(1, 0), H(1, -1), H(0, 1)] }) },
  { card: "cluster", a: H(-2, 0), b: H(0, 0), c: H(1, 0), act: A("cluster", { target: H(0, 0) }) },
  { card: "hellfire", a: H(0, 0), b: H(1, 0), c: H(-1, -1), act: A("hellfire") },
  { card: "scoot", a: H(-2, 0), b: H(0, 0), c: H(0, -1), act: A("scoot", { targets: [H(0, 0), H(0, -1)], dir: 5, dist: 1 }) },
  // defend: the rival swings at them so the guard has something to stop
  { card: "guard", a: H(0, 0), b: H(1, 0), act: A("guard"), bAct: A("jab", { dir: 5 }) },
  { card: "brace", a: H(0, 0), b: H(1, 0), act: A("brace"), bAct: A("jab", { dir: 5 }) },
  { card: "fortify", a: H(0, 0), b: H(1, 0), act: A("fortify"), bAct: A("jab", { dir: 5 }) },
  { card: "endure", a: H(0, 0), b: H(1, 0), act: A("endure"), bAct: A("swipe", { dir: 5 }) },
  { card: "fieldrepair", a: H(0, 0), b: H(2, 0), act: A("fieldrepair"), hp: 4 },
  { card: "stance", a: H(0, 0), b: H(1, 0), act: A("stance"), bAct: A("jab", { dir: 5 }) },
  { card: "anchor", a: H(0, 0), b: H(1, 0), act: A("anchor"), bAct: A("kick", { dir: 5 }) },
  { card: "barrier", a: H(0, 0), b: H(2, 0), act: A("barrier"), bAct: A("potshot", { targets: [H(0, 0), H(0, 1)] }) },
  { card: "parry", a: H(0, 0), b: H(1, 0), act: A("parry"), bAct: A("jab", { dir: 5 }) },
  { card: "shieldwall", a: H(0, 0), b: H(1, 0), act: A("shieldwall", { dir: 2 }), bAct: A("jab", { dir: 5 }) },
  { card: "lockdown", a: H(0, 0), b: H(1, 0), act: A("lockdown"), bAct: A("kick", { dir: 5 }) },
];

function mech(id: string, at: Hex, cards: Record<string, number>, hp = 8): Mech {
  const kit = stockKit();
  kit.levels = { ...kit.levels, ...cards };
  kit.passives = {};
  kit.trait = null;
  return { id, pos: at, hp, maxHp: 8, alive: true, facing: id === "a" ? 2 : 5, played: [], kit, st: freshStatus(8), priv: freshPrivate() };
}

/** The scene's match, before the round. */
export function sceneMatch(sc: FxScene): MatchState {
  const lv = sc.mk2 ? 2 : 1;
  const cardsOf = (acts: (Action | undefined)[]) => Object.fromEntries(acts.filter((x): x is Action => !!x).map((x) => [x.kind === "lurch" ? (x.of ?? "jab") : x.kind, lv]));
  const mechs = [mech("a", sc.a, cardsOf([sc.act, sc.a2]), sc.hp), mech("b", sc.b, cardsOf([sc.bAct]))];
  if (sc.c) mechs.push(mech("c", sc.c, {}));
  // LURCH flips a card from the hand
  if (sc.lurch) mechs[0].cards = { draw: ["step", "step", "step", "step"], hand: [sc.act.of ?? "jab", "step"], discard: [] };
  return {
    mode: "cards",
    venue: "pit",
    radius: 4,
    maxRing: 4,
    holes: [],
    voids: [],
    terrain: [],
    objects: [],
    flagged: [],
    // early enough that no plates are flagged to drop
    round: 1,
    over: false,
    winner: null,
    draw: false,
    rng: 7,
    objectSeq: 0,
    mechs,
    ...(sc.lurch ? { lurch: true } : {}),
  };
}

/** Plays the scene's round by the rules. */
export function sceneRound(sc: FxScene): Resolution {
  const plans: Record<string, Plan> = { a: [sc.act, sc.a2 ?? { kind: "idle" }] };
  if (sc.bAct) plans.b = [sc.bAct, sc.bAct];
  return resolveRound(sceneMatch(sc), plans);
}

/** True when the round shows the card: it struck, moved or went up as a guard. */
export function showsCard(res: Resolution, card: string): boolean {
  return res.events.some(
    (e) =>
      (e.t === "strikes" && e.strikes.some((s) => s.id === "a" && s.move === card)) ||
      (e.t === "guard" && e.guards.some((g) => g.id === "a" && g.card === card)) ||
      (e.t === "move" && e.cards?.a === card),
  );
}

export const ALL_CARDS = Object.keys(CARDS);
