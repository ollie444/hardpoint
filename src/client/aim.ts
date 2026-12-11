// Aiming a card on the board, one click at a time. Most cards take one plate; some take several (Salvo, Mortar,
// two Mines) or two steps (Grab & Throw: who, then where; All In: who, then how hard). Each step offers a set of
// plates to click; plates off the arena (a shove into the drop) show as ghost outlines so they can still be picked.

import {
  type Action,
  type Board,
  type CardId,
  type Hex,
  type Pilot,
  aimActions,
  aimOf,
  aimTiles,
  eq,
  lineTiles,
  railLength,
  step,
  HARPOON_RANGE,
  ZIP_RANGE,
  CARDS,
  movesYou,
  plannedEnd,
} from "../engine";

export interface Choice {
  at: Hex;
  action: Action;
  /** True when this click completes the action; false when it's a step towards it. */
  done: boolean;
  /** The plate isn't on the arena (it's the drop): drawn as an outline. */
  ghost: boolean;
}

/** The card an action really plays: Echo plays the card before it. */
export const realCard = (card: CardId, of?: CardId | null): CardId | null => (card === "echo" ? of ?? null : card);

/** Does this card need the board to aim? Cards that don't (Brace, Quake) play straight from the hand. */
export function needsAim(p: Pilot, card: CardId, of?: CardId | null): boolean {
  const real = realCard(card, of);
  if (!real) return false;
  return aimOf(p, real).type !== "none";
}

/** How many clicks a card needs (for the hint). */
export function aimSteps(p: Pilot, card: CardId, of?: CardId | null): number {
  const real = realCard(card, of);
  if (!real) return 0;
  const aim = aimOf(p, real);
  if (aim.type === "none") return 0;
  if (aim.type === "tiles") return aim.n;
  if (aim.type === "grab" || aim.type === "allin") return 2;
  return 1;
}

/** Plates to click for the next step of aiming, given what has been picked so far (`partial`). */
export function aimChoices(b: Board, p: Pilot, card: CardId, from: Hex, movedBefore: boolean, partial: Action | null, of?: CardId | null): Choice[] {
  const real = realCard(card, of);
  if (!real || !CARDS[real]) return [];
  const aim = aimOf(p, real, movedBefore);
  const mk = (fields: Partial<Action>): Action => ({ kind: card, ...(card === "echo" ? { of: real } : {}), ...fields });
  const out: Choice[] = [];
  const push = (at: Hex, action: Action, done = true) => out.push({ at, action, done, ghost: !b.exists(at) });
  switch (aim.type) {
    case "none":
    case "echo":
      return [];
    case "dir": {
      const reach = real === "railshot" ? railLength(p, movedBefore) : real === "harpoon" ? HARPOON_RANGE : real === "zipline" ? ZIP_RANGE : 1;
      for (let d = 0; d < 6; d++) {
        if (reach <= 1) {
          push(step(from, d), mk({ dir: d }));
          continue;
        }
        // line cards: any plate along the line picks the direction
        const tiles = lineTiles(b, from, d, reach).filter((t) => b.exists(t));
        if (!tiles.length) push(step(from, d), mk({ dir: d }));
        for (const t of tiles) push(t, mk({ dir: d }));
      }
      return out;
    }
    case "line":
      for (const a of aimActions(b, p, real, from, movedBefore)) push(step(from, a.dir!, a.dist!), mk({ dir: a.dir, dist: a.dist }));
      return out;
    case "tile":
    case "near":
      for (const t of aimTiles(b, p, real, from, movedBefore)) push(t, mk({ target: t }));
      return out;
    case "tiles": {
      const chosen = partial?.targets ?? [];
      for (const t of aimTiles(b, p, real, from, movedBefore)) {
        // a plate already picked fires early with what's picked
        if (chosen.some((c) => eq(c, t))) push(t, mk({ targets: chosen }), true);
        else {
          const next = [...chosen, t];
          push(t, mk({ targets: next }), next.length >= aim.n);
        }
      }
      return out;
    }
    case "grab":
    case "allin": {
      if (partial?.dir === undefined) {
        for (let d = 0; d < 6; d++) push(step(from, d), mk({ dir: d }), false);
        return out;
      }
      const d = partial.dir;
      const adj = step(from, d);
      if (aim.type === "grab")
        for (let d2 = 0; d2 < 6; d2++) {
          const at = step(adj, d2);
          if (!eq(at, from)) push(at, mk({ dir: d, dir2: d2 }));
        }
      else for (let x = 1; x <= aim.max; x++) push(step(adj, d, x), mk({ dir: d, x }));
      return out;
    }
  }
}

/** The plate an action points at: where the badge and reticle go. */
export function mainPlate(b: Board, p: Pilot, a: Action, from: Hex): Hex {
  if (a.target) return a.target;
  if (a.targets?.length) return a.targets[0];
  if (movesYou(p, a)) return plannedEnd(b, p, a, from);
  if (a.dir !== undefined) return step(from, a.dir);
  return from;
}
