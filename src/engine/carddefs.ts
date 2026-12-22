// Every card in the game, as data: cost, phase, how it's aimed, and its text at Mk I and Mk II. What a card does
// when it resolves lives in resolve.ts, keyed by id. Aim ranges here are the base ones; frames and passives
// stretch them (see targets.ts).
//
// Some ids are older than the cards they name (FORTIFY's struts, BLINK is TELEPORT, FLUTTER is WINGS, ZIPLINE is
// GRAPPLE HOOK, GRAB is GRAPPLE, HAYMAKER is PUMMEL, CUT is KATANA, QUAKE is EARTHQUAKE, MISSILE is ROCKETS, RAILSHOT
// is RAILGUN, CLUSTER is BOMB, BARRIER is FORCEFIELD, FIELDREPAIR is REPAIR): saved decks keep loading.

import type { CardId } from "./types";

/**
 * When a card goes off in its action: "guard" (DEFEND cards, first), "move" (the Move step), "strike" (the Attack
 * step). FAST, PRIORITY and SLOW tags move it earlier or later. "effects" and "instant" are no longer used by any card.
 */
export type Phase = "guard" | "move" | "strike" | "effects" | "instant";
/**
 * "melee"/"ranged": what kind of attack (passives read these). "line": a straight-line card. "teleport": the move
 * jumps over what's between. "fast": lands before the Move step. "priority": goes before others of its kind. "slow":
 * after the Attack step. "pierce": can't be reduced. "self": costs you Structure. "area": hits all around.
 */
export type Tag = "melee" | "ranged" | "line" | "teleport" | "charge" | "restore" | "self" | "area" | "slow" | "fast" | "priority" | "pierce";
export type MakerId = "basic" | "circuit" | "calder" | "brannock" | "lumen" | "bastion" | "kestrel" | "redledger" | "meridian" | "hagane";
/** What a card is, for the deck builder and the card frame. */
export type CardCat = "move" | "melee" | "ranged" | "defend";

export type Aim =
  | { type: "none" }
  /** One of the six neighbouring plates (a direction). */
  | { type: "dir" }
  /** A direction and a distance. `walk`: every plate on the way must be standable (moves). */
  | { type: "line"; min: number; max: number; walk: boolean }
  /** A plate at hex distance [min, max]. `straight`: in one of the six straight lines. `land`: standable. `empty`: no mech or object. */
  | { type: "tile"; min: number; max: number; straight?: boolean; land?: boolean; empty?: boolean; self?: boolean }
  /** Several different plates (`dup`: one plate may be picked twice). */
  | { type: "tiles"; n: number; min: number; max: number; empty?: boolean; dup?: boolean }
  /** A plate within 2 that you can walk to, turning once (no card uses it now). */
  | { type: "near"; max: number }
  /** An adjacent plate, then a throw direction (no card uses it now). */
  | { type: "grab"; dist: number }
  /** An adjacent plate, then X. */
  | { type: "allin"; max: number }
  /** A move in a line ([min, max]), then `n` plates at range [rmin, rmax] from where it lands (STRAFE). */
  | { type: "strafe"; min: number; max: number; n: number; rmin: number; rmax: number; dup?: boolean }
  /** Plates at range [min, max], then a move in a line from where you stand (SHOOT AND SCOOT). */
  | { type: "scoot"; n: number; min: number; max: number; mmin: number; mmax: number; dup?: boolean }
  /** Whatever the repeated card needs (no card uses it now). */
  | { type: "echo" };

export type FxKind = "slash" | "shell" | "beam" | "pulse" | "zap" | "ram" | "throw" | "none";

export interface CardDef {
  id: CardId;
  name: string;
  maker: MakerId;
  /** Actions at Mk I and Mk II: 1, or 2 for a card that fills both actions of a round. */
  ap: [number, number];
  phase: Phase;
  cat: CardCat;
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
/** Mk II's rules: the Mk I text, then what the upgrade adds or changes. */
const up = (base: string, mk2: string): [string, string] => [base, `${base} MK II: ${mk2}`];

const C = (d: CardDef): CardDef => d;

export const CARDS: Record<CardId, CardDef> = {
  // ------------------------------------------------------------------------------------------- stock (every mech)
  step: C({
    id: "step", name: "STEP", maker: "basic", ap: [1, 1], phase: "move", cat: "move", tags: [], fx: "none",
    aim: same({ type: "line", min: 1, max: 1, walk: true }),
    rules: same("Move 1 tile."),
    face: ["MOVE 1", "ANY WAY"], flavour: "Stock actuators. One careful plate at a time.",
  }),
  jab: C({
    id: "jab", name: "JAB", maker: "basic", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee"], fx: "slash",
    aim: same(dir),
    rules: same("Hit a tile: 2 damage, PUSH 1."),
    face: ["1 TILE", "2 DMG PUSH"], flavour: "A stock fist. Short, honest, enough.",
  }),
  potshot: C({
    id: "potshot", name: "POTSHOT", maker: "basic", ap: [1, 1], phase: "strike", cat: "ranged", tags: ["ranged"], fx: "shell",
    aim: same({ type: "tiles", n: 2, min: 2, max: 2 }),
    rules: same("Hit up to 2 tiles, each 2 away: 1 damage."),
    face: ["2 TILES", "RANGE 2"], flavour: "Stock sidearm. It reaches, just.",
  }),
  guard: C({
    id: "guard", name: "DEFEND", maker: "basic", ap: [1, 1], phase: "guard", cat: "defend", tags: [], fx: "none",
    aim: same(none),
    rules: same("Take 1 less damage from each hit this action."),
    face: ["-1 DMG", "PER HIT"], flavour: "Arms up. It softens the blow, not the shove.",
  }),

  // ------------------------------------------------------------------------------------------- movement
  dash: C({
    id: "dash", name: "DASH", maker: "circuit", ap: [1, 1], phase: "move", cat: "move", tags: ["line"], fx: "none",
    aim: [{ type: "line", min: 1, max: 2, walk: true }, { type: "line", min: 1, max: 3, walk: true }],
    rules: up("Move 1-2 tiles in a LINE.", "Move 1-3 tiles."),
    face: ["MOVE 1-2", "LINE"], face2: ["MOVE 1-3", "LINE"], flavour: "Jump jets. Out of the line of fire, or into someone's face.",
  }),
  leap: C({
    id: "leap", name: "LEAP", maker: "kestrel", ap: [1, 1], phase: "move", cat: "move", tags: ["teleport"], fx: "none",
    aim: [{ type: "tile", min: 2, max: 2, land: true }, { type: "tile", min: 2, max: 3, land: true }],
    rules: up("Jump to a tile at range 2, over anything in between.", "Range 2-3."),
    face: ["JUMP", "RANGE 2"], face2: ["JUMP", "RANGE 2-3"], flavour: "Spring struts. Over the gap, over the rival.",
  }),
  zipline: C({
    id: "zipline", name: "GRAPPLE HOOK", maker: "calder", ap: [1, 1], phase: "move", cat: "move", tags: ["line", "slow"], fx: "none",
    aim: same({ type: "line", min: 1, max: 3, walk: true }),
    rules: up("SLOW. Move 1-3 tiles in a LINE. Bumps deal you no damage.", "A mech you bump takes 2 instead of 1."),
    face: ["SLOW 1-3", "NO BUMPS"], face2: ["SLOW 1-3", "BUMP 2"], flavour: "Grapple, reel, arrive.",
  }),
  bulldoze: C({
    id: "bulldoze", name: "BARGE", maker: "redledger", ap: [1, 1], phase: "move", cat: "move", tags: [], fx: "none",
    aim: [{ type: "line", min: 1, max: 1, walk: false }, { type: "line", min: 1, max: 2, walk: false }],
    rules: up("Move 1 tile. A mech in the way is PUSHed 1 and takes 1. Bumps deal you no damage.", "Move 1-2 tiles in a LINE."),
    face: ["MOVE 1", "PUSH 1 DMG"], face2: ["MOVE 1-2", "PUSH 1 DMG"], flavour: "The blade drops. Whatever's in front comes along.",
  }),
  ram: C({
    id: "ram", name: "RECKLESS RAM", maker: "redledger", ap: [1, 1], phase: "move", cat: "move", tags: ["line", "self"], fx: "ram",
    aim: same({ type: "line", min: 2, max: 3, walk: false }),
    rules: up("Move 2-3 tiles in a LINE. The first mech you reach takes 2 and is PUSHed 1. If you reach one, you take 1.", "You take no damage."),
    face: ["CHARGE 2-3", "2 DMG PUSH"], face2: ["CHARGE 2-3", "NO RECOIL"], flavour: "Head down, throttle open.",
  }),
  quickstep: C({
    id: "quickstep", name: "QUICKSTEP", maker: "kestrel", ap: [1, 1], phase: "move", cat: "move", tags: [], fx: "none",
    aim: [{ type: "line", min: 1, max: 1, walk: true }, { type: "line", min: 1, max: 2, walk: true }],
    rules: up("Move 1 tile. Your next attack this round is FAST and deals +1 to the first mech it hits.", "Move 1-2 tiles in a LINE."),
    face: ["MOVE 1", "FAST HIT+1"], face2: ["MOVE 1-2", "FAST HIT+1"], flavour: "Reflex greaves. Step in, strike first.",
  }),
  blink: C({
    id: "blink", name: "TELEPORT", maker: "kestrel", ap: [1, 1], phase: "move", cat: "move", tags: ["teleport", "slow"], fx: "none",
    aim: same({ type: "tile", min: 1, max: 4, land: true }),
    rules: up("SLOW. Move to any tile within 4. Cancelled if you take damage this action.", "Damage doesn't cancel it."),
    face: ["SLOW JUMP", "WITHIN 4"], face2: ["SLOW JUMP", "NO CANCEL"], flavour: "One frame here, the next one there.",
  }),
  flutter: C({
    id: "flutter", name: "WINGS", maker: "kestrel", ap: [2, 2], phase: "move", cat: "move", tags: ["teleport"], fx: "none",
    aim: [{ type: "tile", min: 1, max: 1, land: true, self: true }, { type: "tile", min: 1, max: 2, land: true, self: true }],
    rules: up("2 actions. Fly up in action 1: nothing can damage or PUSH you. Land within 1 tile in action 2's Move step.", "Land within 2 tiles."),
    face: ["FLY, THEN", "LAND 1"], face2: ["FLY, THEN", "LAND 2"], flavour: "Hexweave wings flare. The blade cuts air.",
  }),
  trance: C({
    id: "trance", name: "TRANCE", maker: "kestrel", ap: [1, 1], phase: "guard", cat: "move", tags: [], fx: "none",
    aim: same(none),
    rules: up(
      "This action, the first time you'd be hit, take no damage and step to an adjacent tile nearest the centre.",
      "If your next action is empty, it lasts through that one too (still once a round).",
    ),
    face: ["DODGE THE", "FIRST HIT"], face2: ["DODGE THE", "1-2 ACTS"], flavour: "Phantom greaves. The pilot moves before they think.",
  }),

  // ------------------------------------------------------------------------------------------- melee
  kick: C({
    id: "kick", name: "KICK", maker: "brannock", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee"], fx: "slash",
    aim: same(dir),
    rules: up("Hit a tile: 1 damage, PUSH 2.", "PUSH 3."),
    face: ["1 DMG", "PUSH 2"], face2: ["1 DMG", "PUSH 3"], flavour: "Breaker legs. Out of my plate.",
  }),
  shoulder: C({
    id: "shoulder", name: "BODY CHECK", maker: "brannock", ap: [1, 1], phase: "move", cat: "melee", tags: ["melee", "line"], fx: "slash",
    aim: [{ type: "line", min: 1, max: 1, walk: true }, { type: "line", min: 1, max: 2, walk: true }],
    rules: up("Move 1 tile, then hit the next tile in that LINE: 1 damage, PUSH 1. Bumps deal you no damage.", "Move 1-2 tiles."),
    face: ["MOVE, THEN", "PUSH 1 DMG"], face2: ["MOVE 1-2", "PUSH 1 DMG"], flavour: "Lead with the shoulder. The rest follows.",
  }),
  passcut: C({
    id: "passcut", name: "PASSING CUT", maker: "hagane", ap: [1, 1], phase: "move", cat: "melee", tags: ["teleport", "melee", "line"], fx: "slash",
    aim: same({ type: "tile", min: 2, max: 2, straight: true, land: true }),
    rules: up("Move exactly 2 tiles in a LINE, through the tile between. A mech on that tile takes 1.", "2 damage."),
    face: ["DASH 2", "CUT PAST 1"], face2: ["DASH 2", "CUT PAST 2"], flavour: "They see the blade after it's gone by.",
  }),
  grab: C({
    id: "grab", name: "GRAPPLE", maker: "redledger", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "fast"], fx: "throw",
    aim: same(dir),
    rules: up("FAST. Hit 2 tiles side by side: 0 damage. Mechs hit can't move for the rest of the round, or until you take damage or are moved.", "Doesn't end when the round ends."),
    face: ["FAST HOLD", "2 TILES"], face2: ["FAST HOLD", "NO END"], flavour: "Clamp hands close. Nobody's going anywhere.",
  }),
  haymaker: C({
    id: "haymaker", name: "PUMMEL", maker: "brannock", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee"], fx: "slash",
    aim: same(dir),
    rules: up("Hit 2 tiles side by side: 2 damage, PUSH 1.", "Hit 3 tiles in an arc."),
    face: ["2 TILES", "2 DMG PUSH"], face2: ["ARC OF 3", "2 DMG PUSH"], flavour: "Piston fists, left, right, left.",
  }),
  swipe: C({
    id: "swipe", name: "SWIPE", maker: "circuit", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee"], fx: "slash",
    aim: same(dir),
    rules: up("Hit 3 tiles in an arc: 2 damage.", "3 damage."),
    face: ["ARC OF 3", "2 DMG"], face2: ["ARC OF 3", "3 DMG"], flavour: "Heavy cleave from the arm blade. Clears a whole side.",
  }),
  whirl: C({
    id: "whirl", name: "WHIRLING BLADES", maker: "brannock", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "area"], fx: "pulse",
    aim: same(none),
    rules: up("Hit every adjacent tile: 1 damage.", "Played in action 1, it hits again at the end of action 2."),
    face: ["ALL AROUND", "1 DMG"], face2: ["ALL AROUND", "TWICE"], flavour: "The blade ring spins up. Stand back.",
  }),
  cut: C({
    id: "cut", name: "KATANA", maker: "hagane", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "pierce"], fx: "slash",
    aim: same(dir),
    rules: up("Hit a tile: 3 damage that can't be reduced.", "Also hits the tile behind it."),
    face: ["3 DMG", "UNBLUNTED"], face2: ["3 DMG", "REACH 2"], flavour: "One draw, one line, back in the scabbard.",
  }),
  stun: C({
    id: "stun", name: "STUNNING FIST", maker: "hagane", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "priority"], fx: "zap",
    aim: same(dir),
    rules: up("PRIORITY. Hit a tile: 2 damage, and the mech's next action this round is cancelled.", "It also loses its first action next round."),
    face: ["2 DMG", "CANCEL"], face2: ["2 DMG", "CANCEL 2"], flavour: "Shock gauntlet. Every servo locks at once.",
  }),
  allin: C({
    id: "allin", name: "ALL IN", maker: "redledger", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "self"], fx: "slash",
    aim: same({ type: "allin", max: 2 }),
    rules: up("Pick X: 1 or 2. Hit a tile: 2X+1 damage, PUSH X. If it hits a mech, you take X.", "You take 1 less."),
    face: ["TAKE X", "DEAL 2X+1"], face2: ["TAKE X-1", "DEAL 2X+1"], flavour: "Every piston at once. Pay for it later.",
  }),
  scrapburst: C({
    id: "scrapburst", name: "SCRAP BURST", maker: "redledger", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "area", "self"], fx: "pulse",
    aim: same(none),
    rules: up("Hit every adjacent tile: 3 damage, PUSH 1. If it hits a mech, you take 2.", "You take 1."),
    face: ["3 DMG ALL", "TAKE 2"], face2: ["3 DMG ALL", "TAKE 1"], flavour: "Blow the scrap charge. Hold on.",
  }),
  cyclone: C({
    id: "cyclone", name: "CYCLONE", maker: "brannock", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "area", "slow"], fx: "pulse",
    aim: same(none),
    rules: ["SLOW. Hit every adjacent tile: 2 damage, PUSH 1.", "PRIORITY. Hit every adjacent tile: 2 damage, PUSH 1."],
    face: ["SLOW SPIN", "2 DMG PUSH"], face2: ["PRIORITY", "2 DMG PUSH"], flavour: "The flail arm winds up, then everything nearby leaves.",
  }),
  quake: C({
    id: "quake", name: "EARTHQUAKE", maker: "brannock", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "area"], fx: "pulse",
    aim: same(none),
    rules: up("Hit every adjacent tile: 3 damage.", "Also 2 damage at range 2 and 1 damage at range 3."),
    face: ["ALL AROUND", "3 DMG"], face2: ["3, 2, THEN", "1 DMG"], flavour: "Seismic core. The deck jumps.",
  }),
  vendetta: C({
    id: "vendetta", name: "VENDETTA", maker: "redledger", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "self"], fx: "slash",
    aim: same(dir),
    rules: up("Hit a tile: 1 damage, +1 for each Structure you're missing (6 at most), PUSH 1. You take 1, hit or miss.", "PUSH 2."),
    face: ["1+MISSING", "TAKE 1"], face2: ["1+MISSING", "PUSH 2"], flavour: "The grudge hammer remembers every dent.",
  }),
  issen: C({
    id: "issen", name: "ISSEN", maker: "hagane", ap: [1, 1], phase: "strike", cat: "melee", tags: ["melee", "line"], fx: "slash",
    aim: same(dir),
    rules: up("Hit the 2 tiles in a LINE in front: 4 damage each, or 2 each if you've lost Structure this round. Once PARRY or IRON STANCE stops a hit, your next ISSEN deals full damage.", "5 each, or 3."),
    face: ["LINE OF 2", "4 UNHURT"], face2: ["LINE OF 2", "5 UNHURT"], flavour: "One stroke. The rest is ceremony.",
  }),

  // ------------------------------------------------------------------------------------------- ranged
  missile: C({
    id: "missile", name: "ROCKETS", maker: "circuit", ap: [1, 1], phase: "strike", cat: "ranged", tags: ["ranged"], fx: "shell",
    aim: [{ type: "tiles", n: 2, min: 2, max: 2 }, { type: "tiles", n: 2, min: 2, max: 3 }],
    rules: up("Hit 2 tiles at range 2: 2 damage each.", "Range 2-3."),
    face: ["2 TILES", "2 DMG EACH"], face2: ["2 DMG EACH", "RANGE 2-3"], flavour: "Shoulder pod salvo. Lands after everyone moves.",
  }),
  mortar: C({
    id: "mortar", name: "MORTAR", maker: "lumen", ap: [1, 1], phase: "strike", cat: "ranged", tags: ["ranged", "area"], fx: "shell",
    aim: [{ type: "tiles", n: 4, min: 2, max: 3 }, { type: "tiles", n: 4, min: 2, max: 5 }],
    rules: up("Hit 4 tiles at range 2-3: 1 damage each.", "Range 2-5."),
    face: ["4 TILES", "RANGE 2-3"], face2: ["4 TILES", "RANGE 2-5"], flavour: "Shells up. Everybody look up.",
  }),
  mine: C({
    id: "mine", name: "MINE", maker: "calder", ap: [1, 1], phase: "strike", cat: "ranged", tags: ["ranged"], fx: "zap",
    aim: [{ type: "tiles", n: 1, min: 1, max: 2 }, { type: "tiles", n: 2, min: 1, max: 2 }],
    rules: up("Drop a mine at range 1-2: 1 damage if it lands on a mech. Afterwards, a mech that enters its tile takes 3.", "Drop 2 mines."),
    face: ["A TRAP", "3 DMG"], face2: ["2 TRAPS", "3 DMG"], flavour: "Click. Don't step there.",
  }),
  railshot: C({
    id: "railshot", name: "RAILGUN", maker: "calder", ap: [1, 1], phase: "strike", cat: "ranged", tags: ["ranged", "line", "pierce"], fx: "beam",
    aim: same(dir),
    rules: up("Hit the first mech in a LINE within 3: 2 damage that can't be reduced.", "3 damage, and it hits every mech in the line."),
    face: ["LINE OF 3", "2 PIERCE"], face2: ["LINE OF 3", "3 ALL"], flavour: "Longshot rail. The air cracks.",
  }),
  harpoon: C({
    id: "harpoon", name: "HARPOON", maker: "calder", ap: [1, 1], phase: "strike", cat: "ranged", tags: ["ranged", "line"], fx: "beam",
    aim: same(dir),
    rules: up("Hit the first mech in a LINE within 4: 1 damage, PULL 3.", "2 damage."),
    face: ["LINE OF 4", "PULL 3"], face2: ["2 DMG", "PULL 3"], flavour: "Tether harpoon. Come here.",
  }),
  bombard: C({
    id: "bombard", name: "BOMBARDMENT", maker: "lumen", ap: [1, 1], phase: "strike", cat: "ranged", tags: ["ranged", "area"], fx: "shell",
    aim: same({ type: "tiles", n: 3, min: 2, max: 3 }),
    rules: up("Hit 3 tiles at range 2-3: 2 damage each. Lands at the end of the round, before plates drop.", "3 damage each."),
    face: ["3 TILES", "ROUND END"], face2: ["3 DMG X3", "ROUND END"], flavour: "The barrage rack fires high. It comes down later.",
  }),
  cluster: C({
    id: "cluster", name: "BOMB", maker: "lumen", ap: [1, 1], phase: "strike", cat: "ranged", tags: ["ranged", "area"], fx: "shell",
    aim: same({ type: "tile", min: 2, max: 2 }),
    rules: up("Hit a tile at range 2: 3 damage, and 1 to each tile around it.", "4 damage in the middle."),
    face: ["3 MIDDLE", "1 AROUND"], face2: ["4 MIDDLE", "1 AROUND"], flavour: "One bomb, many bomblets.",
  }),
  strafe: C({
    id: "strafe", name: "STRAFE", maker: "calder", ap: [1, 1], phase: "move", cat: "ranged", tags: ["ranged", "line"], fx: "shell",
    aim: same({ type: "strafe", min: 1, max: 2, n: 2, rmin: 2, rmax: 2 }),
    rules: up("Move 1-2 tiles in a LINE, then hit 2 tiles at range 2 from where you land: 1 damage each.", "2 damage each."),
    face: ["MOVE, THEN", "2 TILES"], face2: ["MOVE, THEN", "2 DMG X2"], flavour: "Strafing pods. Never stop to aim.",
  }),
  hellfire: C({
    id: "hellfire", name: "HELLFIRE", maker: "lumen", ap: [2, 2], phase: "strike", cat: "ranged", tags: ["ranged", "area"], fx: "shell",
    aim: same(none),
    rules: up(
      "2 actions. Hit a random half of the tiles within 2 in action 1, and the other half in action 2: 2 damage each. Never hits you.",
      "A third volley hits a random half in action 1 of the next round, at tiles shown while planning. It doesn't use up that action.",
    ),
    face: ["2 VOLLEYS", "WITHIN 2"], face2: ["3 VOLLEYS", "WITHIN 2"], flavour: "The battery empties. Everything nearby burns.",
  }),
  scoot: C({
    id: "scoot", name: "SHOOT AND SCOOT", maker: "calder", ap: [1, 1], phase: "strike", cat: "ranged", tags: ["ranged", "fast", "line"], fx: "shell",
    aim: [{ type: "scoot", n: 2, min: 1, max: 3, mmin: 1, mmax: 2 }, { type: "scoot", n: 3, min: 1, max: 3, mmin: 1, mmax: 2 }],
    rules: up("FAST. Hit 2 tiles at range 1-3: 2 damage each. Then move 1-2 tiles in a LINE (SLOW).", "Hit 3 tiles."),
    face: ["FAST 2 DMG", "THEN MOVE"], face2: ["FAST 3 HIT", "THEN MOVE"], flavour: "Skirmish rig. Fire, then gone.",
  }),

  // ------------------------------------------------------------------------------------------- defend
  fortify: C({
    id: "fortify", name: "FORTIFY", maker: "circuit", ap: [1, 1], phase: "guard", cat: "defend", tags: [], fx: "none",
    aim: same(none),
    rules: up("This action, take 2 less damage from each hit and you can't be moved.", "Take 3 less."),
    face: ["-2 DMG", "NO MOVING"], face2: ["-3 DMG", "NO MOVING"], flavour: "Bracing struts lock the legs. Nobody moves you.",
  }),
  endure: C({
    id: "endure", name: "ENDURE", maker: "bastion", ap: [1, 1], phase: "guard", cat: "defend", tags: [], fx: "none",
    aim: same(none),
    rules: up("Until the round ends, each hit deals you at most 1 damage and PUSHes move you 1 tile less.", "You can't be PUSHed at all."),
    face: ["MAX 1 DMG", "PER HIT"], face2: ["MAX 1 DMG", "NO PUSH"], flavour: "The damping frame soaks it all.",
  }),
  fieldrepair: C({
    id: "fieldrepair", name: "REPAIR", maker: "bastion", ap: [2, 2], phase: "guard", cat: "defend", tags: ["restore"], fx: "none",
    aim: same(none),
    rules: up("2 actions. Repair 1 Structure.", "Repair 2."),
    face: ["REPAIR 1", "2 ACTIONS"], face2: ["REPAIR 2", "2 ACTIONS"], flavour: "The repair rig unfolds mid-fight.",
  }),
  stance: C({
    id: "stance", name: "IRON STANCE", maker: "hagane", ap: [1, 1], phase: "guard", cat: "defend", tags: [], fx: "none",
    aim: same(none),
    rules: up("This action, the first melee hit on you deals no damage. You can't be PUSHed.", "Your next melee attack this round deals +1."),
    face: ["BLOCK 1", "NO PUSH"], face2: ["BLOCK 1", "NEXT +1"], flavour: "Feet planted, blade low. Come, then.",
  }),
  anchor: C({
    id: "anchor", name: "ANCHOR", maker: "bastion", ap: [1, 1], phase: "guard", cat: "defend", tags: [], fx: "none",
    aim: same(none),
    rules: up("Until the round ends, you can't be PUSHed or moved.", "Also take 1 less damage from each hit this action."),
    face: ["NO MOVING", "ALL ROUND"], face2: ["NO MOVING", "-1 DMG"], flavour: "Spikes into the deck plate.",
  }),
  barrier: C({
    id: "barrier", name: "FORCEFIELD", maker: "bastion", ap: [1, 1], phase: "guard", cat: "defend", tags: [], fx: "zap",
    aim: same(none),
    rules: up("This action, ranged attacks deal you no damage.", "Melee hits also deal you 1 less."),
    face: ["BLOCK", "RANGED"], face2: ["BLOCK RNGD", "MELEE -1"], flavour: "Emitter hum, then a hard-light shell.",
  }),
  parry: C({
    id: "parry", name: "PARRY", maker: "hagane", ap: [1, 1], phase: "guard", cat: "defend", tags: [], fx: "none",
    aim: same(none),
    rules: up("This action, melee attacks deal you no damage, and each mech that hits you with one takes 2.", "Ranged attacks deal you no damage too (no damage back)."),
    face: ["MELEE 0", "RIPOSTE 2"], face2: ["ALL 0", "RIPOSTE 2"], flavour: "Steel meets steel, and only one of them was ready.",
  }),
  shieldwall: C({
    id: "shieldwall", name: "SHIELD WALL", maker: "bastion", ap: [1, 1], phase: "guard", cat: "defend", tags: [], fx: "none",
    aim: same(dir),
    rules: up("Pick a facing. This action, attacks from mechs in front of you (the 3 directions you face) deal you no damage.", "Melee attackers you block are PUSHed 1."),
    face: ["BLOCK THE", "FRONT"], face2: ["BLOCK THE", "FRONT PUSH"], flavour: "Tower shield up. Hit it.",
  }),
  lockdown: C({
    id: "lockdown", name: "LOCKDOWN", maker: "bastion", ap: [2, 2], phase: "guard", cat: "defend", tags: [], fx: "none",
    aim: same(none),
    rules: up("2 actions. This round you take no damage and can't be moved. A dropping plate still rings you out.", "Repair 1 at the end of the round."),
    face: ["NO DAMAGE", "ALL ROUND"], face2: ["NO DAMAGE", "REPAIR 1"], flavour: "Every plate slams shut. Wait it out.",
  }),

  // ------------------------------------------------------------------------------------------- classic mode only
  brace: C({
    id: "brace", name: "BRACE", maker: "circuit", ap: [1, 1], phase: "guard", cat: "defend", tags: [], fx: "none",
    aim: same(none),
    rules: same("This action, take 1 less damage from each hit and you can't be moved."),
    face: ["-1 DMG", "NO MOVING"], flavour: "Bracing struts lock the legs. Nobody moves you.",
  }),

  // ------------------------------------------------------------------------------------------- every mech, no deck
  /** Not a card: every mech can always do it, from no hand, as its two actions. Never in a deck, a shop or the AI's plans. */
  selfdestruct: C({
    id: "selfdestruct", name: "SELF DESTRUCT", maker: "basic", ap: [2, 2], phase: "strike", cat: "melee", tags: ["area", "self"], fx: "pulse",
    aim: same(none),
    rules: same("2 actions. Your mech is destroyed, whatever would save it. Every adjacent mech takes 1 and is PUSHed 1. Take the last rival with you and it's a draw."),
    face: ["ALL AROUND", "YOU DIE"], flavour: "The last argument of a cornered pilot.",
  }),
  // the back of every card (in no deck or shop): right-click a card in hand to flip it, then play it as this
  lurch: C({
    id: "lurch", name: "LURCH", maker: "basic", ap: [1, 1], phase: "move", cat: "move", tags: ["slow"], fx: "none",
    aim: same({ type: "line", min: 1, max: 1, walk: true }),
    rules: same("Any card, flipped. SLOW. Move 1 tile."),
    face: ["MOVE 1", "SLOW"], flavour: "Override the gait. Drag the frame one plate, whatever the card said.",
  }),
};

/** Self Destruct: always on offer, never a card in hand. */
export const SELF_DESTRUCT: CardId = "selfdestruct";
/** LURCH: any card in hand, flipped and played as a SLOW 1-tile move. Its action names the card it uses in `of`. */
export const LURCH: CardId = "lurch";
/** Is this a SLOW move (it happens after the Attack step)? SHOOT AND SCOOT's move part is SLOW too. */
export const isSlow = (a: { kind: string }): boolean => !!CARDS[a.kind]?.tags.includes("slow") || a.kind === "scoot";
/** The two short lines on a card's face at a level. */
export const faceOf = (id: CardId, level = 1): [string, string] => {
  const d = CARDS[id];
  return !d ? ["", ""] : level >= 2 && d.face2 ? d.face2 : d.face;
};

/** The stock cards every deck may hold: move, hit, shoot, defend. */
export const BASIC_CARDS: CardId[] = ["step", "jab", "potshot", "guard"];
/** The deck every pilot starts with: the 8-card minimum, heavy on movement so a stock mech can outrun the cull. */
export const BASIC_DECK: CardId[] = ["step", "step", "step", "jab", "jab", "potshot", "potshot", "guard"];
/** Classic mode's four moves, every round. */
export const CLASSIC_CARDS: CardId[] = ["dash", "swipe", "missile", "brace"];

export const cardDef = (id: CardId): CardDef | undefined => CARDS[id];

/** The actions a card takes at a level (1, or 2 for a card that fills a whole round). */
export const cardAp = (id: CardId, level = 1): number => CARDS[id]?.ap[level >= 2 ? 1 : 0] ?? 1;

export const isInstant = (id: CardId): boolean => CARDS[id]?.phase === "instant";
/** Attack cards: MELEE and RANGED. */
export const isAttack = (id: CardId): boolean => CARDS[id]?.cat === "melee" || CARDS[id]?.cat === "ranged";
export const isDefend = (id: CardId): boolean => CARDS[id]?.phase === "guard" && CARDS[id]?.cat === "defend";
