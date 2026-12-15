// Every card in the game, as data: cost, phase, how it's aimed, and its text at Mk I and Mk II. What a card does
// when it resolves lives in resolve.ts, keyed by id. Aim ranges here are the base ones; frame traits and passives
// stretch them (see targets.ts).

import type { CardId } from "./types";

export type Phase = "guard" | "move" | "strike" | "effects" | "instant";
/** "slow": a move that happens after the Strike step instead of before it. */
export type Tag = "melee" | "ranged" | "line" | "teleport" | "charge" | "restore" | "self" | "area" | "slow";
export type MakerId = "basic" | "circuit" | "calder" | "brannock" | "lumen" | "bastion" | "kestrel" | "redledger" | "meridian" | "hagane";

export type Aim =
  | { type: "none" }
  /** One of the six neighbouring plates (a direction). */
  | { type: "dir" }
  /** A direction and a distance. `walk`: every plate on the way must be standable (moves). */
  | { type: "line"; min: number; max: number; walk: boolean }
  /** A plate at hex distance [min, max]. `straight`: in one of the six straight lines. `land`: standable. `empty`: no mech or object. */
  | { type: "tile"; min: number; max: number; straight?: boolean; land?: boolean; empty?: boolean; self?: boolean }
  /** Several different plates. */
  | { type: "tiles"; n: number; min: number; max: number; empty?: boolean }
  /** A plate within 2 that you can walk to, turning once (Sidestep Mk II). */
  | { type: "near"; max: number }
  /** An adjacent plate, then a throw direction. */
  | { type: "grab"; dist: number }
  /** An adjacent plate, then X. */
  | { type: "allin"; max: number }
  /** Whatever the repeated card needs. */
  | { type: "echo" };

export type FxKind = "slash" | "shell" | "beam" | "pulse" | "zap" | "ram" | "throw" | "none";

export interface CardDef {
  id: CardId;
  name: string;
  maker: MakerId;
  /** AP at Mk I and Mk II. */
  ap: [number, number];
  phase: Phase;
  tags: Tag[];
  aim: [Aim, Aim];
  fx: FxKind;
  /** Rules at Mk I and Mk II. */
  rules: [string, string];
  /** Two short lines for the card face at Mk I. Each at most 10 characters. */
  face: [string, string];
  /** The same at Mk II, for a card whose upgrade changes what it does. */
  face2?: [string, string];
  flavour: string;
}

const none: Aim = { type: "none" };
const dir: Aim = { type: "dir" };
const same = <T>(x: T): [T, T] => [x, x];

const C = (d: CardDef): CardDef => d;

export const CARDS: Record<CardId, CardDef> = {
  // ------------------------------------------------------------------------------------------- basic (the stock deck)
  step: C({
    id: "step", name: "STEP", maker: "basic", ap: [1, 1], phase: "move", tags: [], fx: "none",
    aim: same({ type: "line", min: 1, max: 1, walk: true }),
    rules: same("Move 1 plate in any direction. Moves happen before strikes, so it dodges."),
    face: ["MOVE 1", "ANY WAY"], flavour: "Stock actuators. One careful plate at a time.",
  }),
  jab: C({
    id: "jab", name: "JAB", maker: "basic", ap: [1, 1], phase: "strike", tags: ["melee"], fx: "slash",
    aim: same(dir),
    rules: same("Hits the plate in front: 2 damage and shoves it 1 plate away. Shove into the drop = ring-out."),
    face: ["1 PLATE", "2 DMG PUSH"], flavour: "A stock fist. Short, honest, enough.",
  }),
  potshot: C({
    id: "potshot", name: "POTSHOT", maker: "basic", ap: [1, 1], phase: "strike", tags: ["ranged"], fx: "shell",
    aim: same({ type: "tiles", n: 2, min: 2, max: 2 }),
    rules: same("2 different plates exactly 2 away: 1 damage each."),
    face: ["2 PLATES", "RANGE 2"], flavour: "Stock sidearm. It reaches, just.",
  }),
  guard: C({
    id: "guard", name: "GUARD", maker: "basic", ap: [1, 1], phase: "guard", tags: [], fx: "none",
    aim: same(none),
    rules: same("This slot: take 1 less damage from each hit. You can still be shoved."),
    face: ["-1 DMG/HIT", "THIS SLOT"], flavour: "Arms up. It softens the blow, not the shove.",
  }),

  // ------------------------------------------------------------------------------------------- Circuit Standard
  dash: C({
    id: "dash", name: "DASH", maker: "circuit", ap: [1, 1], phase: "move", tags: [], fx: "none",
    aim: [{ type: "line", min: 1, max: 2, walk: true }, { type: "line", min: 1, max: 3, walk: true }],
    rules: ["Move 1-2 plates in a straight line. Moves happen before strikes, so it dodges.", "Move 1-3 plates in a straight line."],
    face: ["MOVE 1-2", "IN A LINE"], face2: ["MOVE 1-3", "IN A LINE"], flavour: "Jump jets. Out of the line of fire, or into someone's face.",
  }),
  swipe: C({
    id: "swipe", name: "SWIPE", maker: "circuit", ap: [1, 1], phase: "strike", tags: ["melee"], fx: "slash",
    aim: same(dir),
    rules: ["The 3 plates in front: 2 damage each, shoved 1. Shove into the drop = ring-out.", "The 3 plates in front: 2 damage each (3 in the middle), shoved 1. Shove into the drop = ring-out."],
    face: ["ARC OF 3", "2 DMG PUSH"], face2: ["ARC OF 3", "MID 3 PUSH"], flavour: "Heavy cleave from the arm blade. Clears a whole side.",
  }),
  missile: C({
    id: "missile", name: "MISSILE", maker: "circuit", ap: [1, 1], phase: "strike", tags: ["ranged"], fx: "shell",
    aim: [{ type: "tiles", n: 2, min: 1, max: 2 }, { type: "tiles", n: 2, min: 1, max: 3 }],
    rules: ["2 different plates at range 1-2: 2 damage each.", "2 different plates at range 1-3: 2 damage each."],
    face: ["2 PLATES", "2 DMG EACH"], face2: ["2 DMG EACH", "RANGE 1-3"], flavour: "Shoulder pod salvo. Lands after everyone moves.",
  }),
  brace: C({
    id: "brace", name: "BRACE", maker: "circuit", ap: [1, 1], phase: "guard", tags: [], fx: "none",
    aim: same(none),
    rules: ["This slot: take 1 less damage from each hit and can't be shoved.", "This slot: take 1 less damage from each hit and can't be shoved. Gain Plating 1 until the round ends."],
    face: ["-1 DMG/HIT", "NO SHOVES"], face2: ["-1 DMG/HIT", "PLATING 1"], flavour: "Bracing struts lock the legs. Nobody moves you.",
  }),
  salvo: C({
    id: "salvo", name: "SALVO", maker: "circuit", ap: [1, 1], phase: "strike", tags: ["ranged"], fx: "shell",
    aim: [{ type: "tiles", n: 4, min: 1, max: 2 }, { type: "tiles", n: 4, min: 1, max: 3 }],
    rules: ["4 different plates at range 1-2: 1 damage each.", "4 different plates at range 1-3: 1 damage each."],
    face: ["4 PLATES", "1 DMG EACH"], face2: ["4 PLATES", "RANGE 1-3"], flavour: "Twin rack, four rockets, four guesses.",
  }),
  sidestep: C({
    id: "sidestep", name: "SIDESTEP", maker: "circuit", ap: [1, 1], phase: "move", tags: [], fx: "none",
    aim: [{ type: "line", min: 1, max: 1, walk: true }, { type: "near", max: 2 }],
    rules: ["Move 1 plate in any direction. You can't be shoved this slot.", "Move 1-2 plates, turning once. You can't be shoved this slot."],
    face: ["MOVE 1", "NO SHOVES"], face2: ["MOVE 1-2", "NO SHOVES"], flavour: "Servo legs plant and step. Small, sure, unshakeable.",
  }),
  patch: C({
    id: "patch", name: "PATCH", maker: "circuit", ap: [2, 1], phase: "guard", tags: ["restore"], fx: "none",
    aim: same(none),
    rules: ["Restore 1 Structure (never more than 1 above your lowest since you were last hit).", "Costs 1 AP. Restore 1 Structure (capped as usual)."],
    face: ["RESTORE 1", "2 AP"], face2: ["RESTORE 1", "1 AP"], flavour: "Arc welder on the hull, sparks in the stands.",
  }),

  // ------------------------------------------------------------------------------------------- Calder & Vey
  blink: C({
    id: "blink", name: "BLINK", maker: "calder", ap: [1, 1], phase: "move", tags: ["teleport"], fx: "none",
    aim: [{ type: "tile", min: 2, max: 2, straight: true, land: true }, { type: "tile", min: 2, max: 2, land: true }],
    rules: ["Teleport to the plate exactly 2 away in a straight line, over anything in between.", "Teleport to any plate exactly 2 away."],
    face: ["TELEPORT", "2 PLATES"], face2: ["TELEPORT", "ANY 2 AWAY"], flavour: "One frame here, the next one there.",
  }),
  flutter: C({
    id: "flutter", name: "FLUTTER DODGE", maker: "calder", ap: [1, 1], phase: "guard", tags: [], fx: "none",
    aim: same({ type: "line", min: 1, max: 1, walk: true }),
    rules: ["Move 1 plate. This slot, melee strikes against you miss.", "Move 1 plate. This slot, melee strikes against you miss and ranged hits deal you 1 less."],
    face: ["MELEE MISS", "MOVE 1"], face2: ["MELEE MISS", "RANGED -1"], flavour: "Hexweave wings flare. The blade cuts air.",
  }),
  sprint: C({
    id: "sprint", name: "SPRINT", maker: "calder", ap: [1, 1], phase: "move", tags: [], fx: "none",
    aim: [{ type: "line", min: 3, max: 3, walk: true }, { type: "line", min: 2, max: 4, walk: true }],
    rules: ["Move exactly 3 plates in a straight line.", "Move 2-4 plates in a straight line."],
    face: ["MOVE 3", "IN A LINE"], face2: ["MOVE 2-4", "IN A LINE"], flavour: "Actuators at redline. Gone.",
  }),
  zipline: C({
    id: "zipline", name: "ZIPLINE", maker: "calder", ap: [1, 1], phase: "move", tags: ["line"], fx: "none",
    aim: same(dir),
    rules: [
      "Fire a line up to 4 plates. Reel in to the plate before the first mech, or the last plate before a gap or wall.",
      "Fire a line up to 4 plates. Reel in to the plate before the first mech (and shove it 1), or the last plate before a gap or wall.",
    ],
    face: ["REEL UP", "TO 4"], face2: ["REEL UP", "TO 4 SHOVE"], flavour: "Grapple, reel, arrive.",
  }),
  leap: C({
    id: "leap", name: "LEAP", maker: "calder", ap: [2, 2], phase: "move", tags: ["teleport"], fx: "none",
    aim: same({ type: "tile", min: 1, max: 4, land: true }),
    rules: ["Teleport to any plate within 4. On landing, every adjacent mech takes 1 and is shoved 1.", "Teleport to any plate within 4. On landing, every adjacent mech takes 2 and is shoved 1."],
    face: ["JUMP 4", "HIT ALL"], face2: ["JUMP 4", "2 DMG ALL"], flavour: "Overdrive thrusters. The crowd stands up.",
  }),

  // ------------------------------------------------------------------------------------------- Brannock
  ram: C({
    id: "ram", name: "RECKLESS RAM", maker: "brannock", ap: [1, 1], phase: "move", tags: ["charge", "self"], fx: "ram",
    aim: same({ type: "line", min: 3, max: 5, walk: false }),
    rules: [
      "Charge 3-5 plates and take 1. Stop at the first mech: it takes 1 damage per plate you moved (min 2) and is shoved 1.",
      "Charge 3-5 plates. Stop at the first mech: it takes 1 damage per plate you moved (min 2) and is shoved 1. Take 1 only if you hit nothing.",
    ],
    face: ["CHARGE 3-5", "DMG=DIST"], face2: ["CHARGE 3-5", "NO RECOIL"], flavour: "Tusk down, throttle open.",
  }),
  haymaker: C({
    id: "haymaker", name: "HAYMAKER", maker: "brannock", ap: [1, 1], phase: "strike", tags: ["melee"], fx: "slash",
    aim: same(dir),
    rules: ["The plate in front takes 3 and the one beyond it takes 2. Both are shoved 1.", "The plate in front takes 4 and the one beyond it takes 2. Both are shoved 2."],
    face: ["3 DMG PUSH", "REACH 2"], face2: ["4 DMG PUSH", "REACH 2"], flavour: "Piston fist, all the way back, all the way through.",
  }),
  cleave: C({
    id: "cleave", name: "CLEAVE", maker: "brannock", ap: [1, 1], phase: "strike", tags: ["melee", "area"], fx: "slash",
    aim: same(dir),
    rules: ["Every adjacent plate except the one behind you takes 2 and is shoved 1.", "Every adjacent plate except the one behind you takes 2 (3 straight ahead) and is shoved 1."],
    face: ["5 PLATES", "2 DMG PUSH"], face2: ["5 PLATES", "MID 3 PUSH"], flavour: "The hydraulic cleaver doesn't aim. It sweeps.",
  }),
  bulldoze: C({
    id: "bulldoze", name: "BULLDOZE", maker: "brannock", ap: [1, 1], phase: "move", tags: [], fx: "none",
    aim: [{ type: "line", min: 1, max: 1, walk: false }, { type: "line", min: 1, max: 2, walk: false }],
    rules: [
      "Move 1 plate. A mech in the way is pushed ahead of you and takes 1, and you take no bump damage.",
      "Move 1-2 plates in a line, pushing mechs ahead of you. Pushed mechs take 2.",
    ],
    face: ["MOVE 1", "PUSH 1 DMG"], face2: ["MOVE 1-2", "PUSH 2 DMG"], flavour: "The blade drops. Whatever's in front comes along.",
  }),
  grab: C({
    id: "grab", name: "GRAB & THROW", maker: "brannock", ap: [1, 1], phase: "strike", tags: ["melee"], fx: "throw",
    aim: [{ type: "grab", dist: 2 }, { type: "grab", dist: 3 }],
    rules: [
      "Grab an adjacent mech and throw it 3 plates in any direction. It takes 3, plus a bump if it lands on a mech.",
      "Grab an adjacent mech and throw it 4 plates in any direction. It takes 4, plus a bump if it lands on a mech.",
    ],
    face: ["THROW 3", "3 DMG"], face2: ["THROW 4", "4 DMG"], flavour: "Clamp hands close. The rival leaves the ground.",
  }),
  quake: C({
    id: "quake", name: "QUAKE", maker: "brannock", ap: [1, 1], phase: "strike", tags: ["area"], fx: "pulse",
    aim: same(none),
    rules: ["Every adjacent mech takes 3 and is shoved 1.", "Every adjacent mech takes 3 and is shoved 2."],
    face: ["ALL AROUND", "3 DMG PUSH"], face2: ["3 DMG ALL", "SHOVE 2"], flavour: "Seismic stomp. The deck jumps.",
  }),

  // ------------------------------------------------------------------------------------------- Lumen
  mortar: C({
    id: "mortar", name: "MORTAR BATTERY", maker: "lumen", ap: [1, 1], phase: "strike", tags: ["ranged", "area"], fx: "shell",
    aim: same({ type: "tiles", n: 4, min: 2, max: 4 }),
    rules: ["4 plates at range 2-4: 1 damage each.", "4 plates at range 2-4: 2 damage each."],
    face: ["4 PLATES", "RANGE 2-4"], face2: ["2 DMG X4", "RANGE 2-4"], flavour: "Shells up. Everybody look up.",
  }),
  spot: C({
    id: "spot", name: "SPOT", maker: "lumen", ap: [1, 1], phase: "effects", tags: [], fx: "zap",
    aim: same({ type: "tiles", n: 2, min: 1, max: 4 }),
    rules: [
      "2 plates within 4: mechs there as the slot ends take 1 and are Marked until next round ends (the next hit on them deals +1).",
      "2 plates within 4: mechs there as the slot ends take 1 and are Marked until next round ends (the next hit on them deals +2).",
    ],
    face: ["2 PLATES", "1 DMG MARK"], face2: ["2 PLATES", "MARK +2"], flavour: "The drone paints a target. The battery listens.",
  }),
  railshot: C({
    id: "railshot", name: "RAILSHOT", maker: "lumen", ap: [1, 1], phase: "strike", tags: ["ranged", "line"], fx: "beam",
    aim: same(dir),
    rules: ["A straight line of 6 plates: every mech in it takes 2, and guards and cover take nothing off it. Stops at walls and pillars.", "A straight line of 6 plates: every mech in it takes 3, and guards and cover take nothing off it. Stops at walls and pillars."],
    face: ["LINE OF 6", "2 PIERCE"], face2: ["LINE OF 6", "3 PIERCE"], flavour: "Longshot rail. The air cracks.",
  }),
  cluster: C({
    id: "cluster", name: "CLUSTER", maker: "lumen", ap: [1, 1], phase: "strike", tags: ["ranged", "area"], fx: "shell",
    aim: [{ type: "tile", min: 3, max: 4 }, { type: "tile", min: 2, max: 4 }],
    rules: ["A plate at range 3-4 takes 2 and its 6 neighbours take 1.", "A plate at range 2-4 takes 2 and its 6 neighbours take 1."],
    face: ["7 PLATES", "2 MIDDLE"], face2: ["7 PLATES", "RANGE 2-4"], flavour: "One shell, many bomblets.",
  }),
  siege: C({
    id: "siege", name: "SIEGE SHOT", maker: "lumen", ap: [3, 2], phase: "strike", tags: ["ranged", "area"], fx: "shell",
    aim: same({ type: "tile", min: 3, max: 6 }),
    rules: ["A plate at range 3-6 takes 5 and is shoved 2 away from you. Its neighbours take 3.", "Costs 2 AP."],
    face: ["5 DMG", "RANGE 3-6"], flavour: "The siege cannon needs a while. Then it needs a new arena.",
  }),

  // ------------------------------------------------------------------------------------------- Bastion
  fortify: C({
    id: "fortify", name: "FORTIFY", maker: "bastion", ap: [1, 1], phase: "guard", tags: [], fx: "none",
    aim: same(none),
    rules: ["Gain Plating 1: it absorbs the next 1 damage this round.", "Gain Plating 2."],
    face: ["PLATING 1", "THIS ROUND"], face2: ["PLATING 2", "THIS ROUND"], flavour: "Ablative plates slam into place.",
  }),
  anchor: C({
    id: "anchor", name: "ANCHOR", maker: "bastion", ap: [1, 1], phase: "guard", tags: [], fx: "none",
    aim: same(none),
    rules: [
      "This round you can't be shoved, pulled or thrown, bumps deal you 0, and each hit deals 1 less (doesn't add to Guard).",
      "This round you can't be shoved, pulled or thrown, bumps deal you 0, and each hit deals 1 less (doesn't add to Guard). Your next strike this round deals +1.",
    ],
    face: ["NO SHOVES", "-1 DMG/HIT"], face2: ["NO SHOVES", "NEXT HIT+1"], flavour: "Spikes into the deck plate.",
  }),
  shieldwall: C({
    id: "shieldwall", name: "SHIELD WALL", maker: "bastion", ap: [1, 1], phase: "guard", tags: [], fx: "none",
    aim: same(dir),
    rules: ["Pick a direction. This slot, strikes from mechs in your front 3 directions deal you 0.", "Pick a direction. This slot, strikes from mechs in your front 3 directions deal you 0, and each blocked attacker takes 1."],
    face: ["BLOCK THE", "FRONT"], face2: ["BLOCK THE", "HIT BACK 1"], flavour: "Tower shield up. Hit it.",
  }),
  barrier: C({
    id: "barrier", name: "BARRIER", maker: "bastion", ap: [1, 1], phase: "effects", tags: [], fx: "zap",
    aim: [{ type: "tile", min: 1, max: 2, empty: true, land: true }, { type: "tiles", n: 2, min: 1, max: 2, empty: true }],
    rules: [
      "Blocks an empty plate within 2 until next round ends. Beside your own, each hit deals you 1 less (doesn't add to Guard).",
      "Place 2 barriers.",
    ],
    face: ["WALL OFF", "TAKE COVER"], face2: ["2 WALLS", "TAKE COVER"], flavour: "Emitter hum, then a hard-light wall.",
  }),
  fieldrepair: C({
    id: "fieldrepair", name: "FIELD REPAIR", maker: "bastion", ap: [2, 2], phase: "guard", tags: ["restore"], fx: "none",
    aim: same(none),
    rules: ["Restore 1 Structure, and gain Plating 1 until the end of next round.", "Restore 1 Structure, and gain Plating 2 until the end of next round."],
    face: ["RESTORE 1", "PLATING 1"], face2: ["RESTORE 1", "PLATING 2"], flavour: "The repair rig unfolds mid-fight.",
  }),

  // ------------------------------------------------------------------------------------------- Kestrel
  mine: C({
    id: "mine", name: "MINE", maker: "kestrel", ap: [1, 1], phase: "effects", tags: [], fx: "zap",
    aim: [{ type: "tile", min: 1, max: 2, empty: true, land: true }, { type: "tiles", n: 2, min: 1, max: 2, empty: true }],
    rules: ["A visible mine on an empty plate within 2. A mech entering it takes 3. At most 3 of yours at once.", "Place 2 mines."],
    face: ["A TRAP", "3 DMG"], face2: ["2 TRAPS", "3 DMG"], flavour: "Click. Don't step there.",
  }),
  harpoon: C({
    id: "harpoon", name: "HARPOON", maker: "kestrel", ap: [1, 1], phase: "effects", tags: ["line"], fx: "beam",
    aim: same(dir),
    rules: ["The first mech in a straight line within 3 takes 2 and is pulled 2 toward you. Stops at walls and pillars.", "The first mech in a straight line within 3 takes 3 and is pulled 2 toward you. Stops at walls and pillars."],
    face: ["PULL 2", "LINE OF 3"], face2: ["PULL 2", "3 DMG"], flavour: "Tether harpoon. Come here.",
  }),
  jam: C({
    id: "jam", name: "JAM", maker: "kestrel", ap: [1, 1], phase: "strike", tags: ["ranged"], fx: "zap",
    aim: same({ type: "tiles", n: 2, min: 1, max: 3 }),
    rules: [
      "2 plates within 3: a mech takes 1 and is Jammed: it loses its charge, or else its next action. Then no more Jams until next round ends.",
      "2 plates within 3: a mech takes 2 and is Jammed: it loses its charge, or else its next action. Then no more Jams until next round ends.",
    ],
    face: ["2 PLATES", "LOSE NEXT"], face2: ["2 DMG JAM", "LOSE NEXT"], flavour: "EMP crackle. Systems blank for a beat.",
  }),
  repulse: C({
    id: "repulse", name: "REPULSE", maker: "kestrel", ap: [1, 1], phase: "effects", tags: ["area"], fx: "pulse",
    aim: same(none),
    rules: ["Every adjacent mech takes 1 and is shoved 2.", "Every adjacent mech takes 1 and is shoved 3."],
    face: ["SHOVE 2", "1 DMG ALL"], face2: ["SHOVE 3", "1 DMG ALL"], flavour: "Repulsor field. Personal space.",
  }),
  disrupt: C({
    id: "disrupt", name: "DISRUPT", maker: "kestrel", ap: [1, 1], phase: "strike", tags: ["ranged"], fx: "zap",
    aim: same({ type: "tiles", n: 2, min: 1, max: 3 }),
    rules: ["2 plates within 3: a mech takes 2, loses its charging card and is Pinned (it can't move itself in the next slot).", "2 plates within 3: a mech takes 3, loses its charging card and is Pinned (it can't move itself in the next slot)."],
    face: ["2 PLATES", "2 DMG PIN"], face2: ["2 PLATES", "3 DMG PIN"], flavour: "The interdictor finds the capacitor and empties it.",
  }),
  singularity: C({
    id: "singularity", name: "SINGULARITY", maker: "kestrel", ap: [2, 2], phase: "effects", tags: ["area"], fx: "pulse",
    aim: same({ type: "tile", min: 1, max: 3, self: true }),
    rules: ["A plate within 3: every mech within 2 of it is pulled 1 toward it, then every mech within 1 takes 2.", "A plate within 3: every mech within 2 of it is pulled 2 toward it, then every mech within 1 takes 2."],
    face: ["PULL IN", "THEN 2 DMG"], face2: ["PULL IN 2", "THEN 2 DMG"], flavour: "Gravity well. Everyone falls inward.",
  }),

  // ------------------------------------------------------------------------------------------- Red Ledger
  overclock: C({
    id: "overclock", name: "OVERCLOCK", maker: "redledger", ap: [0, 0], phase: "instant", tags: ["self"], fx: "none",
    aim: same(none),
    rules: [
      "Instant. Take 1, draw 1. This round your strikes deal +1, the first to hit restores 1, and your first 2+ AP card costs 1 less.",
      "Instant. Take 1, draw 1. This round your strikes deal +2, the first to hit restores 1, and your first 2+ AP card costs 1 less.",
    ],
    face: ["STRIKES +1", "TAKE 1"], face2: ["STRIKES +2", "TAKE 1"], flavour: "Pull the limiter. Feel it.",
  }),
  bite: C({
    id: "bite", name: "BITE", maker: "redledger", ap: [1, 1], phase: "strike", tags: ["melee", "restore"], fx: "slash",
    aim: same(dir),
    rules: ["The 3 plates in front: 2 damage in the middle, 1 either side. If it hits a mech, restore 1 Structure.", "The 3 plates in front: 3 damage in the middle, 1 either side. If it hits a mech, restore 1 Structure."],
    face: ["ARC OF 3", "RESTORE 1"], face2: ["ARC, MID 3", "RESTORE 1"], flavour: "Salvage jaws. Their plating, your plating.",
  }),
  furnace: C({
    id: "furnace", name: "FURNACE SHOT", maker: "redledger", ap: [1, 1], phase: "strike", tags: ["ranged", "self"], fx: "shell",
    aim: [{ type: "tiles", n: 2, min: 1, max: 3 }, { type: "tiles", n: 2, min: 1, max: 4 }],
    rules: [
      "2 different plates at range 1-3: 3 damage each. You take 1 if you miss everyone.",
      "2 different plates at range 1-4: 3 damage each. You take 1 if you miss everyone.",
    ],
    face: ["3 DMG EACH", "MISS: -1"], face2: ["3 DMG EACH", "RANGE 1-4"], flavour: "The cannon runs hot. So does the pilot.",
  }),
  scrapburst: C({
    id: "scrapburst", name: "SCRAP BURST", maker: "redledger", ap: [1, 1], phase: "strike", tags: ["area", "self"], fx: "pulse",
    aim: same(none),
    rules: ["Every adjacent mech takes 4 and is shoved 1. You take 2 if you miss everyone.", "Every adjacent mech takes 4 and is shoved 1. You take 1 if you miss everyone."],
    face: ["4 DMG ALL", "MISS: -2"], face2: ["4 DMG ALL", "MISS: -1"], flavour: "Blow the scrap charge. Hold on.",
  }),
  allin: C({
    id: "allin", name: "ALL IN", maker: "redledger", ap: [1, 1], phase: "strike", tags: ["melee", "self"], fx: "slash",
    aim: [{ type: "allin", max: 2 }, { type: "allin", max: 3 }],
    rules: ["Pick X from 1 to 2. An adjacent plate takes 2X+2 and is shoved X. If it hits a mech, take X.", "X from 1 to 3, and you take 1 less than X."],
    face: ["TAKE X", "DEAL 2X+2"], face2: ["X UP TO 3", "TAKE X-1"], flavour: "Every piston at once. Pay for it later.",
  }),

  // ------------------------------------------------------------------------------------------- Meridian
  reboot: C({
    id: "reboot", name: "REBOOT", maker: "meridian", ap: [1, 1], phase: "instant", tags: [], fx: "none",
    aim: same(none),
    rules: same("Instant, 1 AP. Discard your hand and draw that many cards."),
    face: ["NEW HAND", "1 AP"], flavour: "Clear the cache. Again.",
  }),
  stash: C({
    id: "stash", name: "QUICK DRAW", maker: "meridian", ap: [0, 0], phase: "instant", tags: [], fx: "none",
    aim: same(none),
    rules: ["Instant. Draw 2 cards now.", "Instant. Draw 3 cards now."],
    face: ["DRAW 2", "CARDS"], face2: ["DRAW 3", "CARDS"], flavour: "Cache module. Never run dry.",
  }),
  // FORECAST keeps the id from when it was called Recalibrate, so saved decks still load. RECALIBRATE is now the
  // empty-slot order every pilot has (discard, then draw back up).
  recalibrate: C({
    id: "recalibrate", name: "FORECAST", maker: "meridian", ap: [0, 0], phase: "instant", tags: [], fx: "none",
    aim: same(none),
    rules: ["Instant. Look at the top 3 cards of your draw pile and put them back in any order.", "Instant. Draw 1 card, then look at the top 3 cards of your draw pile and put them back in any order."],
    face: ["ORDER TOP", "3 CARDS"], face2: ["DRAW 1 AND", "ORDER TOP"], flavour: "Uplink sync. Now you know.",
  }),
  echo: C({
    id: "echo", name: "ECHO", maker: "meridian", ap: [1, 1], phase: "strike", tags: [], fx: "none",
    aim: same({ type: "echo" }),
    rules: ["Repeat the 1 AP card you played in the previous slot, with new targets. Its first hit deals +1.", "Repeat the 1 or 2 AP card you played in the previous slot, with new targets. Its first hit deals +2."],
    face: ["LAST CARD", "AGAIN, +1"], face2: ["LAST CARD", "AGAIN, +2"], flavour: "The echo processor already knows the move.",
  }),
  // ------------------------------------------------------------------------------------------- Hagane Blade Works
  // Duelists. Their blades hit hardest while the pilot is Untouched (has lost no Structure this round), and their
  // guards turn a melee strike aside for nothing, and often cut back.
  cut: C({
    id: "cut", name: "CLEAN CUT", maker: "hagane", ap: [1, 1], phase: "strike", tags: ["melee"], fx: "slash",
    aim: same(dir),
    rules: [
      "The plate in front takes 2. Untouched (you've lost no Structure this round): it takes 3. No shove: a clean cut.",
      "The plate in front takes 3. Untouched (you've lost no Structure this round): it takes 4. No shove: a clean cut.",
    ],
    face: ["2 DMG", "UNHURT: 3"], face2: ["3 DMG", "UNHURT: 4"], flavour: "One draw, one line, back in the scabbard.",
  }),
  parry: C({
    id: "parry", name: "PARRY", maker: "hagane", ap: [1, 1], phase: "guard", tags: [], fx: "none",
    aim: same(none),
    rules: [
      "This slot, melee strikes on you deal 0. Each mech you parry takes 2 and is shoved 1.",
      "This slot, melee strikes on you deal 0 and ranged hits deal you 1 less. Each mech you parry takes 3 and is shoved 1.",
    ],
    face: ["MELEE 0", "RIPOSTE 2"], face2: ["MELEE 0", "RIPOSTE 3"], flavour: "Steel meets steel, and only one of them was ready.",
  }),
  stance: C({
    id: "stance", name: "IRON STANCE", maker: "hagane", ap: [1, 1], phase: "guard", tags: [], fx: "none",
    aim: same(none),
    rules: [
      "Until the round ends: you can't be shoved, and the next melee hit on you deals 0.",
      "Until the round ends: you can't be shoved, and the next melee hit on you deals 0. Your next strike this round deals +1.",
    ],
    face: ["NO SHOVES", "BLOCK NEXT"], face2: ["BLOCK NEXT", "NEXT HIT+1"], flavour: "Feet planted, blade low. Come, then.",
  }),
  passcut: C({
    id: "passcut", name: "PASSING CUT", maker: "hagane", ap: [1, 1], phase: "move", tags: ["teleport", "melee"], fx: "slash",
    aim: same({ type: "tile", min: 2, max: 2, straight: true, land: true }),
    rules: [
      "Dash to the plate exactly 2 away in a straight line, through the plate between. A mech there takes 1.",
      "Dash to the plate exactly 2 away in a straight line, through the plate between. A mech there takes 2.",
    ],
    face: ["DASH 2", "CUT PAST 1"], face2: ["DASH 2", "CUT PAST 2"], flavour: "They see the blade after it's gone by.",
  }),
  issen: C({
    id: "issen", name: "ISSEN", maker: "hagane", ap: [1, 1], phase: "strike", tags: ["melee", "line"], fx: "slash",
    aim: same(dir),
    rules: [
      "The 2 plates in a straight line in front take 4 each. If you've lost Structure this round, 2 each instead.",
      "The 2 plates in a straight line in front take 5 each. If you've lost Structure this round, 3 each instead.",
    ],
    face: ["LINE OF 2", "4 UNHURT"], face2: ["LINE OF 2", "5 UNHURT"], flavour: "One stroke. The rest is ceremony.",
  }),
  // ------------------------------------------------------------------------------------------- every mech, no deck
  /** Not a card: every mech can always do it, from no hand, at 2 AP. Never in a deck, a shop or the AI's plans. */
  selfdestruct: C({
    id: "selfdestruct", name: "SELF DESTRUCT", maker: "basic", ap: [2, 2], phase: "strike", tags: ["area", "self"], fx: "pulse",
    aim: same(none),
    rules: same("Takes both actions. Your mech is destroyed, whatever would save it. Every adjacent mech takes 1 and is shoved 1. Take the last rival with you and it's a draw."),
    face: ["ALL AROUND", "YOU DIE"], flavour: "The last argument of a cornered pilot.",
  }),
  // the back of every card (in no deck or shop): right-click a card in hand to flip it, then play it as this
  lurch: C({
    id: "lurch", name: "LURCH", maker: "basic", ap: [1, 1], phase: "move", tags: ["slow"], fx: "none",
    aim: same({ type: "line", min: 1, max: 1, walk: true }),
    rules: same("Any card, flipped. Move 1 plate. SLOW: after the Strike step."),
    face: ["MOVE 1", "SLOW"], flavour: "Override the gait. Drag the frame one plate, whatever the card said.",
  }),
};

/** The stock cards every deck may hold: move, hit, shoot, guard. */
/** Self Destruct: always on offer, never a card in hand. */
export const SELF_DESTRUCT: CardId = "selfdestruct";
/** LURCH: any card in hand, flipped and played as a SLOW 1-plate move. Its action names the card it uses in `of`. */
export const LURCH: CardId = "lurch";
/** Does this action move after the Strike step (SLOW)? */
export const isSlow = (a: { kind: string }): boolean => !!CARDS[a.kind]?.tags.includes("slow");
/** The two short lines on a card's face at a level. */
export const faceOf = (id: CardId, level = 1): [string, string] => {
  const d = CARDS[id];
  return !d ? ["", ""] : level >= 2 && d.face2 ? d.face2 : d.face;
};

export const BASIC_CARDS: CardId[] = ["step", "jab", "potshot", "guard"];
/** The deck every pilot starts with: the 8-card minimum, heavy on movement so a stock mech can outrun the cull. */
export const BASIC_DECK: CardId[] = ["step", "step", "step", "jab", "jab", "potshot", "potshot", "guard"];
/** Classic mode's four moves, every round. */
export const CLASSIC_CARDS: CardId[] = ["dash", "swipe", "missile", "brace"];

export const cardDef = (id: CardId): CardDef | undefined => CARDS[id];

/** The AP a card costs at a level. */
export const cardAp = (id: CardId, level = 1): number => CARDS[id]?.ap[level >= 2 ? 1 : 0] ?? 1;

/** A card's phase, or "strike" for Echo, which takes the phase of what it repeats. */
export const isInstant = (id: CardId): boolean => CARDS[id]?.phase === "instant";
