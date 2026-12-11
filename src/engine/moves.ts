// Move definitions. The resolver, the planning UI and the AI all read these records, so a new move is mostly a
// new record here plus its effect art in the client.

import { type Hex, step, distance, hexesWithin, add, dirIndex } from "./hex";
import type { Action, GameMode, MoveId } from "./types";
import type { CardId } from "./cards";

export type Phase = "defend" | "move" | "strike";

export type Targeting =
  | { type: "none" }
  /** Pick one of six directions, and a distance in [min, max]. */
  | { type: "dir-dist"; min: number; max: number }
  /** Pick one of six directions. */
  | { type: "dir" }
  /** Pick a plate at hex distance [min, max]. */
  | { type: "tile"; min: number; max: number };

export type Footprint = "path" | "arc3" | "tile" | "self";

export type Effect =
  | { type: "move" }
  | { type: "damage"; amount: number }
  /** Push every mech hit one plate directly away from the attacker. */
  | { type: "push"; plates: number }
  /** Reduce each hit taken this slot by `amount`, and ignore pushes. */
  | { type: "brace"; amount: number };

export interface MoveDef {
  id: MoveId;
  name: string;
  /** One-line in-fiction description, shown in the move card. */
  flavour: string;
  /** Rules text, shown under the flavour. */
  rules: string;
  hotkey: string;
  phase: Phase;
  targeting: Targeting;
  footprint: Footprint;
  effects: Effect[];
}

export const MAX_HP = 4;
export const BUMP_DAMAGE = 1;

export const MOVES: Record<Exclude<MoveId, "idle">, MoveDef> = {
  dash: {
    id: "dash",
    name: "DASH",
    flavour: "Boost burn. Out of the line of fire, or into someone's face.",
    rules: "Move 1-2 plates in a straight line. Moves happen before strikes, so it dodges.",
    hotkey: "1",
    phase: "move",
    targeting: { type: "dir-dist", min: 1, max: 2 },
    footprint: "path",
    effects: [{ type: "move" }],
  },
  swipe: {
    id: "swipe",
    name: "SWIPE",
    flavour: "Heavy cleave from the arm blade. Clears a whole side.",
    rules: "Hits the 3 plates in front. 1 damage and shoves them 1 plate away. Shove into the drop = ring-out.",
    hotkey: "2",
    phase: "strike",
    targeting: { type: "dir" },
    footprint: "arc3",
    effects: [
      { type: "damage", amount: 1 },
      { type: "push", plates: 1 },
    ],
  },
  missile: {
    id: "missile",
    name: "MISSILE",
    flavour: "Shoulder pod salvo. Lands after everyone moves.",
    rules: "Hits 1 plate 1-2 away for 2 damage.",
    hotkey: "3",
    phase: "strike",
    targeting: { type: "tile", min: 1, max: 2 },
    footprint: "tile",
    effects: [{ type: "damage", amount: 2 }],
  },
  brace: {
    id: "brace",
    name: "BRACE",
    flavour: "Lock the legs, raise the shield. Nobody moves you.",
    rules: "This slot: take 1 less damage from each hit and can't be shoved.",
    hotkey: "4",
    phase: "defend",
    targeting: { type: "none" },
    footprint: "self",
    effects: [{ type: "brace", amount: 1 }],
  },
};

/** Classic mode has no decks; the missile pod reloads once per round instead. */
export const CLASSIC_MISSILES = 1;

/** A move's rules text, as the given mode plays it. */
export function moveRules(id: Exclude<MoveId, "idle">, mode: GameMode = "cards"): string {
  return mode === "classic" && id === "missile" ? `${MOVES.missile.rules} Once per round.` : MOVES[id].rules;
}

export const MOVE_ORDER: Exclude<MoveId, "idle">[] = ["dash", "swipe", "missile", "brace"];

export const IDLE: Action = { kind: "idle" };

/** Is this plate part of the arena right now? */
export type Exists = (h: Hex) => boolean;

/** Where a mech will stand after an action, if nothing gets in its way. */
export function plannedEnd(from: Hex, a: Action, exists: Exists): Hex {
  if (a.kind !== "dash") return from;
  let at = from;
  for (let i = 0; i < a.dist; i++) {
    const next = step(at, a.dir);
    if (!exists(next)) break;
    at = next;
  }
  return at;
}

/** The plates a strike covers, from where the attacker stands. */
export function strikeTiles(from: Hex, a: Action): Hex[] {
  if (a.kind === "swipe") return [-1, 0, 1].map((o) => step(from, dirIndex(a.dir + o)));
  if (a.kind === "missile") return [a.target];
  return [];
}

/**
 * Every legal action from `from` this slot. `kinds` limits it to the cards in hand (undefined: no limit). PASS
 * (idle) is always legal and is included when `withPass` is set.
 */
export function legalActions(from: Hex, exists: Exists, kinds?: ReadonlySet<CardId>, withPass = false): Action[] {
  const ok = (k: CardId) => !kinds || kinds.has(k);
  const out: Action[] = [];
  if (withPass) out.push(IDLE);
  if (ok("brace")) out.push({ kind: "brace" });
  if (ok("dash"))
    for (let dir = 0; dir < 6; dir++) {
      // a dash may only be planned along plates that exist: you never dash yourself off the edge
      let at = from;
      for (let dist = 1; dist <= 2; dist++) {
        at = step(at, dir);
        if (!exists(at)) break;
        out.push({ kind: "dash", dir, dist });
      }
    }
  if (ok("swipe")) for (let dir = 0; dir < 6; dir++) out.push({ kind: "swipe", dir });
  if (ok("missile"))
    for (const d of hexesWithin(2)) {
      const target = add(from, d);
      const n = distance(from, target);
      if (n >= 1 && n <= 2 && exists(target)) out.push({ kind: "missile", target });
    }
  return out;
}

/** Is `a` legal from `from`, ignoring the hand? Used to validate plans from the network. */
export function isLegal(from: Hex, a: Action, exists: Exists): boolean {
  switch (a.kind) {
    case "idle":
    case "brace":
      return true;
    case "dash": {
      if (!Number.isInteger(a.dir) || a.dir < 0 || a.dir > 5 || (a.dist !== 1 && a.dist !== 2)) return false;
      for (let i = 1; i <= a.dist; i++) if (!exists(step(from, a.dir, i))) return false;
      return true;
    }
    case "swipe":
      return Number.isInteger(a.dir) && a.dir >= 0 && a.dir <= 5;
    case "missile": {
      if (!a.target || !Number.isInteger(a.target.q) || !Number.isInteger(a.target.r)) return false;
      const n = distance(from, a.target);
      return n >= 1 && n <= 2 && exists(a.target);
    }
    default:
      return false;
  }
}

export function actionLabel(a: Action): string {
  switch (a.kind) {
    case "dash":
      return `DASH ${a.dist}`;
    case "swipe":
      return "SWIPE";
    case "missile":
      return "MISSILE";
    case "brace":
      return "BRACE";
    default:
      return "PASS";
  }
}
