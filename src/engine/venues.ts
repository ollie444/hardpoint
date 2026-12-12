// Venues: the arena shapes. Each is laid out at radius 5; smaller arenas (radius 4 for up to 4 pilots) keep
// what lies inside their rim.

import { hexesWithin, type Hex } from "./hex";
import type { TerrainKind } from "./types";

export type League = "undercard" | "regional" | "prime" | "crucible";

export interface Venue {
  id: string;
  name: string;
  league: League;
  blurb: string;
  terrain: { at: Hex; kind: TerrainKind }[];
  voids: Hex[];
}

export const PILLAR_HP = 3;

const pts = (s: string): Hex[] =>
  s.split(" ").map((p) => {
    const [q, r] = p.split(",").map(Number);
    return { q, r };
  });

const walls = (hs: Hex[]) => hs.map((at) => ({ at, kind: "wall" as const }));
const pillars = (hs: Hex[]) => hs.map((at) => ({ at, kind: "pillar" as const }));

export const VENUES: Record<string, Venue> = {
  pit: { id: "pit", name: "THE PIT", league: "undercard", blurb: "Open deck. Nowhere to hide.", terrain: [], voids: [] },
  pillars: {
    id: "pillars", name: "PILLAR HALL", league: "regional", blurb: "Six pillars to duck behind, until they break.",
    terrain: pillars(pts("3,0 0,3 -3,3 -3,0 0,-3 3,-3")), voids: [],
  },
  causeway: {
    id: "causeway", name: "THE CAUSEWAY", league: "regional", blurb: "Two decks and one narrow bridge.",
    terrain: [],
    voids: hexesWithin(5).filter((h) => Math.abs(h.q) <= 1 && Math.abs(h.r + h.q / 2) > 0.5),
  },
  brokenring: {
    id: "brokenring", name: "BROKEN RING", league: "prime", blurb: "Six holes waiting for a shove.",
    terrain: [], voids: pts("2,1 -1,3 -3,2 -2,-1 1,-3 3,-2"),
  },
  gate: {
    id: "gate", name: "THE GATE", league: "prime", blurb: "A wall down the middle with one gap.",
    terrain: walls(hexesWithin(5).filter((h) => h.q === 0 && Math.abs(h.r) >= 2)), voids: [],
  },
  crucible: {
    id: "crucible", name: "THE CRUCIBLE", league: "crucible", blurb: "Walls at the rim, pillars at the heart.",
    terrain: [...walls(pts("-4,0 -4,1 4,-4 3,-4 0,4 1,3")), ...pillars(pts("2,0 -2,2 0,-2"))], voids: [],
  },
};

export const VENUE_ORDER = ["pit", "pillars", "causeway", "brokenring", "gate", "crucible"];
export const LEAGUE_ORDER: League[] = ["undercard", "regional", "prime", "crucible"];

/** Venues a league's fight board draws from: its own and every earlier league's. */
export function venuesFor(league: League): Venue[] {
  const n = LEAGUE_ORDER.indexOf(league);
  return VENUE_ORDER.map((id) => VENUES[id]).filter((v) => LEAGUE_ORDER.indexOf(v.league) <= n);
}
