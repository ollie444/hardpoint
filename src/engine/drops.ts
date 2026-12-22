// When each plate drops, worked out ahead of time so players can plan around it. The arena falls from the outside
// in, one step a round: whole rings first, then the last ring's corners, then its sides (see nextCull).

import { key, ring, ringOf, type Hex } from "./hex";
import type { MatchState } from "./types";
import { cloneState, dropTiles, firstFlagRound, isCorner, nextCull } from "./resolve";

export interface Drop {
  /** The round whose end drops these plates. */
  round: number;
  tiles: Hex[];
}

/** Every drop still to come, in order. The first is the plates glowing now, if any are. */
export function dropSchedule(s: MatchState): Drop[] {
  if (s.over) return [];
  const w = cloneState(s);
  const out: Drop[] = [];
  let round = s.flagged.length ? s.round : Math.max(s.round, s.cullFrom ?? firstFlagRound(s.radius)) + 1;
  let tiles: Hex[] | undefined = s.flagged.length ? s.flagged : nextCull(w)?.tiles;
  while (tiles?.length && out.length < 12) {
    out.push({ round, tiles });
    dropTiles(w, tiles);
    tiles = nextCull(w)?.tiles;
    round++;
  }
  return out;
}

/** What to call a set of plates that drop together. */
export function dropName(tiles: Hex[]): string {
  const n = tiles.length ? ringOf(tiles[0]) : 0;
  if (n < 2 || tiles.length === ring(n).length) return "OUTER RING";
  if (tiles.every(isCorner)) return "CORNERS";
  if (!tiles.some(isCorner)) return "SIDES";
  return "OUTER RING";
}

/** "OUTER RING DROPS", "CORNERS DROP". */
export const dropPhrase = (tiles: Hex[]): string => (dropName(tiles) === "OUTER RING" ? "OUTER RING DROPS" : `${dropName(tiles)} DROP`);

/** The next drop in words, as seen while planning round `s.round`: "CORNERS DROP IN 3 ROUNDS". Null once no more fall. */
export function dropCountdown(s: MatchState): { text: string; now: boolean } | null {
  const d = dropSchedule(s)[0];
  if (!d) return null;
  const n = d.round - s.round;
  return { text: `${dropPhrase(d.tiles)} ${n <= 0 ? "THIS ROUND" : n === 1 ? "NEXT ROUND" : `IN ${n} ROUNDS`}`, now: n <= 0 };
}

/** Rounds until this plate drops (0: at the end of this one), or null if it never does. */
export function dropsIn(s: MatchState, h: Hex): number | null {
  const d = dropSchedule(s).find((x) => x.tiles.some((t) => key(t) === key(h)));
  return d ? d.round - s.round : null;
}
