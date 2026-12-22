// Aiming a card on the board, one click at a time. Most cards take one plate; some take several (Rockets, Mortar,
// two Mines) or two steps (All In: who, then how hard; Strafe: where to, then what to hit; Skirmish: what to hit,
// then where to). Each step offers a set of
// plates to click; plates off the arena (a shove into the drop) show as ghost outlines so they can still be picked.

import {
  type Action,
  type AimCtx,
  type Board,
  type CardId,
  type Hex,
  type Pilot,
  aimActions,
  aimOf,
  aimTiles,
  eq,
  footprint,
  lineReach,
  lineTiles,
  standable,
  step,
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
  if (aim.type === "strafe" || aim.type === "scoot") return aim.n + 1;
  if (aim.type === "grab" || aim.type === "allin") return 2;
  return 1;
}

/**
 * The next pick of a several-plate aim: a new plate adds to the volley (done once it holds `n`); a plate already
 * picked fires early with what's picked, or (where the card may hit one plate twice) is picked again.
 */
function volleyPicks(b: Board, tiles: Hex[], chosen: Hex[], n: number, dup: boolean, done: (next: Hex[], full: boolean) => [Action, boolean], push: (at: Hex, a: Action, done: boolean) => void): void {
  const doubled = chosen.some((c, i) => chosen.findIndex((x) => eq(x, c)) !== i);
  for (const t of tiles) {
    const times = chosen.filter((c) => eq(c, t)).length;
    const again = dup && times === 1 && !doubled && chosen.length < n;
    const next = times === 0 || again ? [...chosen, t] : chosen;
    const [a, d] = done(next, next.length >= n || (times > 0 && !again));
    push(t, a, d);
  }
  void b;
}

/** Plates to click for the next step of aiming, given what has been picked so far (`partial`). */
export function aimChoices(b: Board, p: Pilot, card: CardId, from: Hex, ctx: AimCtx, partial: Action | null, of?: CardId | null): Choice[] {
  const real = realCard(card, of);
  if (!real || !CARDS[real]) return [];
  const aim = aimOf(p, real, ctx);
  const mk = (fields: Partial<Action>): Action => ({ kind: card, ...(card === "echo" ? { of: real } : {}), ...fields });
  const out: Choice[] = [];
  const push = (at: Hex, action: Action, done = true) => {
    const ghost = !b.exists(at);
    // a direction off the edge is only worth offering when the card still covers a plate that way (SWIPE's arc)
    if (ghost && done && !movesYou(p, action) && !footprint(b, p, action, from, ctx).some((ar) => b.exists(ar.at))) return;
    out.push({ at, action, done, ghost });
  };
  /** Straight-line moves of `min`-`max` plates, every plate on the way standable. */
  const lineMoves = (min: number, max: number, fields: Partial<Action>) => {
    for (let d = 0; d < 6; d++)
      for (let n = 1; n <= max; n++) {
        const at = step(from, d, n);
        if (!standable(b, at)) break;
        if (n >= min) push(at, mk({ ...fields, dir: d, dist: n }));
      }
  };
  switch (aim.type) {
    case "none":
    case "echo":
      return [];
    case "dir": {
      const reach = real === "railshot" || real === "harpoon" ? lineReach(p, ctx) : 1;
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
      for (const a of aimActions(b, p, real, from, ctx)) push(step(from, a.dir!, a.dist!), mk({ dir: a.dir, dist: a.dist }));
      return out;
    case "tile":
    case "near":
      for (const t of aimTiles(b, p, real, from, ctx)) push(t, mk({ target: t }));
      return out;
    case "tiles":
      volleyPicks(b, aimTiles(b, p, real, from, ctx), partial?.targets ?? [], aim.n, !!aim.dup, (next, full) => [mk({ targets: next }), full], push);
      return out;
    case "strafe": {
      // first where it moves, then the plates it fires at from there
      if (partial?.dir === undefined || partial.dist === undefined) {
        for (const a of aimActions(b, p, real, from, ctx)) {
          const at = step(from, a.dir!, a.dist!);
          if (!out.some((c) => eq(c.at, at))) push(at, mk({ dir: a.dir, dist: a.dist }), false);
        }
        return out;
      }
      const land = step(from, partial.dir, partial.dist);
      const base = { dir: partial.dir, dist: partial.dist };
      volleyPicks(b, aimTiles(b, p, real, land, ctx), partial.targets ?? [], aim.n, !!aim.dup, (next, full) => [mk({ ...base, targets: next }), full], push);
      return out;
    }
    case "scoot": {
      // first the plates it fires at, then where it moves (dist 0 marks a volley fired early)
      const chosen = partial?.targets ?? [];
      if (!chosen.length || (chosen.length < aim.n && partial?.dist !== 0)) {
        volleyPicks(b, aimTiles(b, p, real, from, ctx), chosen, aim.n, !!aim.dup, (next, full) => [mk({ targets: next, ...(full ? { dist: 0 } : {}) }), false], push);
        return out;
      }
      lineMoves(aim.mmin, aim.mmax, { targets: chosen });
      return out;
    }
    case "grab":
    case "allin": {
      if (partial?.dir === undefined) {
        for (let d = 0; d < 6; d++) if (b.exists(step(from, d))) push(step(from, d), mk({ dir: d }), false);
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
    default:
      return [];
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
