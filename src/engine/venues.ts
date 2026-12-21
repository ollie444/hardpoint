// Venues: the arena shapes. The first six are laid out once at radius 5; smaller arenas (radius 2-4, by head count)
// keep what lies inside their rim. Most of the rest are built for the arena they're fought in (`build`), so a duel
// on a small deck gets the same idea as a six-pilot brawl, scaled to fit: features sit between the spawn ring and
// the middle. A few are new every match (`random`): the layout comes from the match's seed.

import { hexesWithin, ring, ringOf, key, type Hex } from "./hex";
import type { TerrainKind } from "./types";

export type League = "pit" | "regional" | "national" | "crucible";

export interface Layout {
  terrain: { at: Hex; kind: TerrainKind }[];
  voids: Hex[];
}

export interface Venue extends Layout {
  id: string;
  name: string;
  league: League;
  blurb: string;
  /** Lays the venue out for an arena of this radius; `rand` is seeded by the match. Without it, `terrain` and
   *  `voids` (laid out at radius 5) are cropped to the rim. */
  build?: (radius: number, rand: () => number) => Layout;
  /** A new layout every match (the career's fight board, which shows the map in advance, leaves these out). */
  random?: boolean;
}

export const PILLAR_HP = 3;

// ------------------------------------------------------------------------------------------------ helpers

const pts = (s: string): Hex[] =>
  s.split(" ").map((p) => {
    const [q, r] = p.split(",").map(Number);
    return { q, r };
  });

const walls = (hs: Hex[]) => hs.map((at) => ({ at, kind: "wall" as const }));
const pillars = (hs: Hex[]) => hs.map((at) => ({ at, kind: "pillar" as const }));

/** A hex turned k sixths of a turn clockwise about the centre. */
const rot = (h: Hex, k: number): Hex => {
  let { q, r } = h;
  for (let i = 0; i < ((k % 6) + 6) % 6; i++) [q, r] = [-r, q + r];
  return { q: q + 0, r: r + 0 };
};
/** The hexes and their turns: fold 2, 3 or 6 copies spaced evenly about the centre. */
const sym = (hs: Hex[], fold: 1 | 2 | 3 | 6): Hex[] => uniq(hs.flatMap((h) => Array.from({ length: fold }, (_, i) => rot(h, (i * 6) / fold))));
/** The hexes and their mirror images across the vertical axis. */
const mirror = (hs: Hex[]): Hex[] => uniq([...hs, ...hs.map((h) => ({ q: -h.q + 0, r: h.r + h.q }))]);
const uniq = (hs: Hex[]): Hex[] => [...new Map(hs.map((h) => [key(h), h])).values()];
/** Plates of ring n by their place on it (0 is the south-west corner, counting clockwise; wraps). */
const on = (n: number, ...at: number[]): Hex[] => {
  const r = ring(n);
  return at.map((i) => r[((Math.round(i) % r.length) + r.length) % r.length]);
};
/** The ring the pilots start on in an arena of this radius (see match.ts spawnPoints). */
const spawnRing = (R: number): number => (R <= 2 ? R : R - 1);
/** Screen position of a hex, in plate units: x across, y down. */
const xy = (h: Hex) => ({ x: 0.75 * h.q, y: h.r + h.q / 2 });
const within = (R: number, f: (h: Hex, x: number, y: number) => boolean): Hex[] =>
  hexesWithin(R).filter((h) => {
    const p = xy(h);
    return f(h, p.x, p.y);
  });
const lay = (o: Partial<Layout>): Layout => ({ terrain: o.terrain ?? [], voids: o.voids ?? [] });

// ------------------------------------------------------------------------------------------------ the venues

const V: Venue[] = [
  // ---- the original six
  { id: "pit", name: "THE PIT", league: "pit", blurb: "Open deck. Nowhere to hide.", terrain: [], voids: [] },
  {
    id: "pillars", name: "PILLAR HALL", league: "regional", blurb: "Six pillars to duck behind, until they break.",
    terrain: pillars(pts("3,0 0,3 -3,3 -3,0 0,-3 3,-3")), voids: [],
  },
  {
    id: "causeway", name: "THE CAUSEWAY", league: "regional", blurb: "Two decks and one narrow bridge.",
    terrain: [],
    voids: hexesWithin(5).filter((h) => Math.abs(h.q) <= 1 && Math.abs(h.r + h.q / 2) > 0.5),
  },
  {
    id: "brokenring", name: "BROKEN RING", league: "national", blurb: "Six holes waiting for a shove.",
    terrain: [], voids: pts("2,1 -1,3 -3,2 -2,-1 1,-3 3,-2"),
  },
  {
    id: "gate", name: "THE GATE", league: "national", blurb: "A wall down the middle with one gap.",
    terrain: walls(hexesWithin(5).filter((h) => h.q === 0 && Math.abs(h.r) >= 2)), voids: [],
  },
  {
    id: "crucible", name: "THE CRUCIBLE", league: "crucible", blurb: "Walls at the rim, pillars at the heart.",
    terrain: [...walls(pts("-4,0 -4,1 4,-4 3,-4 0,4 1,3")), ...pillars(pts("2,0 -2,2 0,-2"))], voids: [],
  },

  // ---- the pit league: one idea each
  {
    id: "spire", name: "THE SPIRE", league: "pit", blurb: "One wall dead centre. Circle it.",
    ...lay({}),
    build: (R) => lay({ terrain: walls(R >= 4 ? [{ q: 0, r: 0 }, ...sym(on(2, 1), 3)] : [{ q: 0, r: 0 }]) }),
  },
  {
    id: "tripod", name: "THE TRIPOD", league: "pit", blurb: "Three pillars round the middle. Break them or use them.",
    ...lay({}),
    build: (R) => lay({ terrain: pillars([...sym(on(1, 0), 3), ...(R >= 4 ? sym(on(3, 9), 3) : [])]) }),
  },
  {
    id: "potholes", name: "POTHOLES", league: "pit", blurb: "A worn deck with three holes in it.",
    ...lay({}),
    build: (R) => lay({ voids: sym(on(2, R >= 4 ? 1 : 0), 3) }),
  },
  {
    id: "scrapheap", name: "SCRAP HEAP", league: "pit", blurb: "Junk piled where it fell.",
    ...lay({}),
    build: (R) => lay({ terrain: pillars(sym(R <= 2 ? on(1, 0, 2) : R === 3 ? [...on(1, 1), ...on(2, 2, 7)] : [...on(1, 1), ...on(2, 2, 7), ...on(3, 3, 13)], 2)) }),
  },
  {
    id: "doubletap", name: "DOUBLE TAP", league: "pit", blurb: "Two pillars side by side. Twice the cover, twice the bait.",
    ...lay({}),
    build: (R) => lay({ terrain: pillars(R <= 3 ? pts("-1,0 1,0") : pts("-1,0 1,0 -2,-1 2,1 -2,3 2,-3")) }),
  },
  {
    id: "lanes", name: "THE LANES", league: "pit", blurb: "Short walls split the deck into three lanes.",
    ...lay({}),
    build: (R) => lay({ terrain: walls(within(R, (h) => Math.abs(h.q) === 1 && ringOf(h) >= 2 && ringOf(h) <= Math.max(2, R - 1))) }),
  },

  // ---- the regional league
  {
    id: "colonnade", name: "THE COLONNADE", league: "regional", blurb: "Two rows of pillars and a lane between.",
    ...lay({}),
    build: (R) => lay({ terrain: pillars(within(R, (h, x, y) => Math.abs(h.q) === 2 && Math.abs(Math.round(y)) % 2 === 1 && ringOf(h) < R + (R <= 2 ? 1 : 0))) }),
  },
  {
    id: "hourglass", name: "THE HOURGLASS", league: "regional", blurb: "Holes bite into both flanks. Meet in the waist.",
    ...lay({}),
    build: (R) => lay({ voids: within(R, (h, x, y) => Math.abs(y) <= Math.abs(x) * 0.67 - 0.4 && Math.abs(h.q) >= 2) }),
  },
  {
    id: "spokes", name: "THE SPOKES", league: "regional", blurb: "Three walls run out from the hub.",
    ...lay({}),
    build: (R) => {
      const arm: Hex[] = [];
      for (let n = 2; n <= Math.max(2, R - 1); n++) arm.push(on(n, n * 1.5)[0]);
      return lay({ terrain: walls(sym(arm, 3)) });
    },
  },
  {
    id: "rubble", name: "RUBBLE FIELD", league: "regional", blurb: "Broken pillars everywhere. Shoot your way through.",
    ...lay({}),
    build: (R) => lay({ terrain: pillars([...sym(on(1, 0), 3), ...(R >= 3 ? sym(on(2, 1), 6) : []), ...(R >= 4 ? sym(on(3, 0), 6) : [])]) }),
  },
  {
    id: "tollbooth", name: "THE TOLLBOOTH", league: "regional", blurb: "A walled hub. Pay the toll or knock the door down.",
    ...lay({}),
    build: (R) => {
      if (R <= 2) return lay({ terrain: [...walls(on(1, 1, 4)), ...pillars(on(1, 0, 3))] });
      const shell = ring(2).filter((h) => Math.abs(xy(h).x) > 0.1);
      return lay({ terrain: [...walls(shell.filter((h) => Math.abs(xy(h).y) > 0.6)), ...(R >= 4 ? pillars(shell.filter((h) => Math.abs(xy(h).y) <= 0.6)) : [])] });
    },
  },
  {
    id: "stepping", name: "STEPPING STONES", league: "regional", blurb: "Holes in a ring. Mind where you land.",
    ...lay({}),
    build: (R) => lay({ voids: R <= 2 ? on(2, 0, 4, 8) : sym(on(R - 1, ...Array.from({ length: R - 1 }, (_, i) => i * 2 + 1).filter((i) => i < 2 * (R - 1))), 3).filter((h) => ringOf(h) <= R - 1).slice(0, 3 * (R - 1)) }),
  },

  // ---- the national league
  {
    id: "eye", name: "THE EYE", league: "national", blurb: "A hole where the middle should be.",
    ...lay({}),
    build: (R) => lay({ voids: [{ q: 0, r: 0 }, ...(R >= 4 ? sym(on(3, 1.5), 6).slice(0, 6) : [])] }),
  },
  {
    id: "pinwheel", name: "THE PINWHEEL", league: "national", blurb: "Curved walls turning round the hub.",
    ...lay({}),
    build: (R) => {
      // each arm hooks along the rim: one plate a ring from 2 out to the rim, two on the rim
      const arm: Hex[] = [];
      for (let n = 2; n <= R; n++) arm.push(...on(n, n - 1, ...(n === R ? [n] : [])));
      return lay({ terrain: walls(sym(arm, 3)) });
    },
  },
  {
    id: "fault", name: "THE FAULT LINE", league: "national", blurb: "A crack across the deck, with a few places to cross.",
    ...lay({}),
    build: (R) => lay({ voids: within(R, (h, x, y) => Math.abs(y - x * 0.58) < 0.45 && ringOf(h) >= 1 && ringOf(h) % 2 === (R <= 2 ? 0 : 1)) }),
  },
  {
    id: "archipelago", name: "ARCHIPELAGO", league: "national", blurb: "Islands of deck in a sea of holes.",
    ...lay({}),
    build: (R) => lay({ voids: sym(R <= 2 ? on(2, 1, 2) : R === 3 ? [...on(2, 1), ...on(3, 0, 1)] : [...on(2, 1), ...on(3, 0), ...on(4, 2, 3)], 3) }),
  },
  {
    id: "bastion", name: "BASTIONS", league: "national", blurb: "Every pilot starts behind a wall. Come out swinging.",
    ...lay({}),
    build: (R) => {
      // a short wall one ring inside each likely spawn spot: on the inner side of every corner of the spawn ring
      const n = Math.max(1, spawnRing(R) - 1);
      return lay({ terrain: walls(n === 1 ? on(1, 1, 4) : sym(on(n, n * 0.5), 6)) });
    },
  },
  {
    id: "lattice", name: "THE LATTICE", league: "national", blurb: "A grid of pillars, with lanes to shoot down.",
    ...lay({}),
    build: (R) => lay({ terrain: pillars(within(Math.max(1, R - 1), (h) => ringOf(h) >= 1 && (((h.q - h.r) % 3) + 3) % 3 === 1)) }),
  },
  {
    id: "sawblade", name: "THE SAWBLADE", league: "national", blurb: "Holes cut like teeth round the rim.",
    ...lay({}),
    build: (R) => lay({ voids: sym(on(R, 1, ...(R >= 4 ? [R + 1] : [])), R <= 2 ? 3 : 6) }),
  },
  {
    id: "switchback", name: "SWITCHBACK", league: "national", blurb: "Two walls fold the deck into an S.",
    ...lay({}),
    build: (R) => lay({ terrain: walls(within(R, (h, x, y) => ringOf(h) < R && ((Math.abs(y - 0.5 * Math.sign(x || 1) * Math.min(R - 1, 2) * 0.5) < 0.3 && x * Math.sign(x || 1) > 0.5 && Math.abs(x) <= 0.75 * (R - 1)) ? true : false))) }),
  },

  // ---- the crucible league
  {
    id: "maw", name: "THE MAW", league: "crucible", blurb: "A hole at the heart, ringed with teeth.",
    ...lay({}),
    build: (R) => lay({ voids: [{ q: 0, r: 0 }], terrain: pillars(sym(on(R <= 2 ? 1 : 2, R <= 2 ? 0 : 1), R <= 2 ? 3 : 6)) }),
  },
  {
    id: "citadel", name: "THE CITADEL", league: "crucible", blurb: "A walled keep with three gates. Hold the middle.",
    ...lay({}),
    build: (R) => {
      // where the keep's wall stands on the spawn ring, the pilots start in its gates; inside it, it has three
      if (R <= 2) return lay({ terrain: [...walls(on(1, 0, 3)), ...pillars(on(1, 1, 2, 4, 5))] });
      const n = Math.max(2, R - 2);
      if (n === spawnRing(R)) return lay({ terrain: walls(ring(n).filter((_, i) => i % 2 === 1)) });
      return lay({ terrain: walls(ring(n).filter((_, i) => i % (2 * n) !== 0)) });
    },
  },
  {
    id: "shatter", name: "SHATTERPOINT", league: "crucible", blurb: "Half the deck already gave way.",
    ...lay({}),
    build: (R) => lay({ voids: sym(R <= 2 ? on(2, 1, 5) : R === 3 ? [...on(2, 1), ...on(1, 3)] : [...on(3, 1, 7), ...on(2, 3), ...on(1, 5)], R <= 2 ? 1 : 2).filter((h) => ringOf(h) < Math.max(R, 3)) }),
  },
  {
    id: "throne", name: "THE THRONE", league: "crucible", blurb: "One pillar on a raised dais, walls behind it.",
    ...lay({}),
    build: (R) => lay({ terrain: [...pillars([{ q: 0, r: 0 }]), ...walls(sym(on(R <= 2 ? 2 : 2, 1), 3)), ...(R >= 4 ? walls(sym(on(3, 4), 3)) : [])] }),
  },
  {
    id: "gauntlet", name: "THE GAUNTLET", league: "crucible", blurb: "Holes on one side, walls on the other.",
    ...lay({}),
    build: (R) => lay({ terrain: walls(within(R, (h, x) => x > 0.5 && (ringOf(h) === 1 || (R >= 4 && ringOf(h) === 2)))), voids: R <= 3 ? within(R, (h) => h.q === -R) : within(R - 1, (h, x) => x < -0.5 && ringOf(h) >= 2 && ringOf(h) % 2 === 0) }),
  },

  // ---- new every match
  {
    id: "scrapyard", name: "THE SCRAPYARD", league: "regional", random: true, blurb: "Pillars dumped at random. New junk every match.",
    ...lay({}),
    build: (R, rand) => {
      const pool = hexesWithin(R).filter((h) => ringOf(h) >= 1 && ringOf(h) !== spawnRing(R));
      const pick = pool.filter(() => rand() < 0.3);
      return lay({ terrain: pillars(uniq(sym(pick, 2)).slice(0, R * 4)) });
    },
  },
  {
    id: "sinkhole", name: "SINKHOLE ROULETTE", league: "national", random: true, blurb: "The holes are somewhere new every match.",
    ...lay({}),
    build: (R, rand) => {
      const pool = hexesWithin(R).filter((h) => ringOf(h) >= 2 && ringOf(h) !== spawnRing(R));
      const inner = R <= 2 ? on(1, 0, 1, 2, 3, 4, 5) : [];
      const pick = [...pool, ...inner].filter(() => rand() < 0.28).slice(0, R + 1);
      return lay({ voids: sym(pick, 3) });
    },
  },
  {
    id: "chaos", name: "CHAOS DECK", league: "crucible", random: true, blurb: "Walls, pillars and holes. Nobody knows until the lights come up.",
    ...lay({}),
    build: (R, rand) => {
      const pool = hexesWithin(R).filter((h) => ringOf(h) >= 1 && ringOf(h) !== spawnRing(R));
      const terrain: Layout["terrain"] = [];
      const voids: Hex[] = [];
      for (const h of pool) {
        const d = rand();
        const copies = sym([h], 3);
        if (d < 0.08) voids.push(...copies);
        else if (d < 0.15) terrain.push(...walls(copies));
        else if (d < 0.25) terrain.push(...pillars(copies));
      }
      return lay({ terrain, voids });
    },
  },
];

export const VENUES: Record<string, Venue> = Object.fromEntries(V.map((v) => [v.id, v]));
for (const v of V) if (v.build && !v.random) Object.assign(v, venueLayout(v, 5));

export const VENUE_ORDER = V.map((v) => v.id);
export const LEAGUE_ORDER: League[] = ["pit", "regional", "national", "crucible"];

/** Venues a league's fight board draws from: its own and every earlier league's. The career shows the map before
 *  the fight, so venues with a new layout every match stay out of it. */
export function venuesFor(league: League): Venue[] {
  const n = LEAGUE_ORDER.indexOf(league);
  return VENUE_ORDER.map((id) => VENUES[id]).filter((v) => !v.random && LEAGUE_ORDER.indexOf(v.league) <= n);
}

/** A venue laid out for an arena of this radius: only what lies inside the rim, a plate at most one thing (a hole
 *  wins), and the centre plate never a hole unless the venue means it. `seed` picks the layout of a random venue. */
export function venueLayout(v: Venue, radius: number, seed = 0): Layout {
  let r = (seed ^ 0x2545f491) >>> 0;
  const rand = () => {
    r = (r + 0x6d2b79f5) >>> 0;
    let t = r;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const clean = (raw: Layout): Layout => {
    const inside = (h: Hex) => ringOf(h) <= radius;
    const voids = uniq(raw.voids.filter(inside));
    const hole = new Set(voids.map(key));
    const terrain = [...new Map(raw.terrain.filter((t) => inside(t.at) && !hole.has(key(t.at))).map((t) => [key(t.at), t])).values()];
    return { terrain: terrain.map((t) => ({ at: { ...t.at }, kind: t.kind })), voids: voids.map((h) => ({ ...h })) };
  };
  if (!v.build) return clean(v);
  // a random venue rolls again until its deck is fair; a fixed one is checked by the tests
  for (let tries = 0; tries < (v.random ? 40 : 1); tries++) {
    const l = clean(v.build(radius, rand));
    if (!v.random || !layoutProblem(l, radius)) return l;
  }
  return { terrain: [], voids: [] };
}

/** What's wrong with a layout, or null: every plate a mech can stand on (pillars break, so they count) must join
 *  up, the last 7 plates must leave room to fight (at most 2 walls or holes), and no more than 45% of the plates may
 *  be taken. */
export function layoutProblem(l: Layout, radius: number): string | null {
  const hole = new Set(l.voids.map(key));
  const wall = new Set(l.terrain.filter((t) => t.kind === "wall").map((t) => key(t.at)));
  const all = hexesWithin(radius);
  const open = all.filter((h) => !hole.has(key(h)) && !wall.has(key(h)));
  if (hexesWithin(1).filter((h) => hole.has(key(h)) || wall.has(key(h))).length > 2) return "the last 7 plates are too blocked";
  if (l.voids.length + l.terrain.length > all.length * 0.45) return "too crowded";
  const left = new Set(open.map(key));
  const todo = [open[0]];
  left.delete(key(open[0]));
  while (todo.length) {
    const h = todo.pop()!;
    for (const n of ring(1, h)) if (left.delete(key(n))) todo.push(n);
  }
  return left.size ? "the deck is split in two" : null;
}
