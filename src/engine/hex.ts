// Axial hex coordinates for a flat-top hex grid.
//
// Screen mapping (see client/gfx/layout.ts): x = 0.75 * W * q, y = H * (r + q / 2).
// The six directions, clockwise from straight up:
//   0 N (0,-1)  1 NE (1,-1)  2 SE (1,0)  3 S (0,1)  4 SW (-1,1)  5 NW (-1,0)
// Neighbouring direction indices are neighbouring angles, so d-1, d, d+1 form a 60-degree fan.

export interface Hex {
  q: number;
  r: number;
}

export const DIRS: readonly Hex[] = [
  { q: 0, r: -1 },
  { q: 1, r: -1 },
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
];

export const DIR_NAMES = ["N", "NE", "SE", "S", "SW", "NW"] as const;

export const hex = (q: number, r: number): Hex => ({ q, r });
export const key = (h: Hex): string => `${h.q},${h.r}`;
export const eq = (a: Hex, b: Hex): boolean => a.q === b.q && a.r === b.r;
export const add = (a: Hex, b: Hex): Hex => ({ q: a.q + b.q, r: a.r + b.r });
export const scale = (a: Hex, k: number): Hex => ({ q: a.q * k, r: a.r * k });
export const sub = (a: Hex, b: Hex): Hex => ({ q: a.q - b.q, r: a.r - b.r });

/** Wraps any integer into 0..5. */
export const dirIndex = (d: number): number => ((d % 6) + 6) % 6;
export const step = (h: Hex, dir: number, n = 1): Hex => add(h, scale(DIRS[dirIndex(dir)], n));
export const opposite = (dir: number): number => dirIndex(dir + 3);

export const distance = (a: Hex, b: Hex): number => {
  const dq = a.q - b.q, dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
};

/** Ring number = distance from the centre. */
export const ringOf = (h: Hex): number => distance(h, { q: 0, r: 0 });

/** The direction index from a to an adjacent b, or -1 if b is not adjacent. */
export const dirTo = (a: Hex, b: Hex): number => {
  const d = sub(b, a);
  return DIRS.findIndex((v) => v.q === d.q && v.r === d.r);
};

/** All hexes within `radius` of the centre, column by column. */
export function hexesWithin(radius: number): Hex[] {
  const out: Hex[] = [];
  for (let q = -radius; q <= radius; q++)
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) out.push({ q, r });
  return out;
}

/** Hexes exactly `n` away from the centre, walking the ring clockwise from its south-west corner. */
export function ring(n: number, center: Hex = { q: 0, r: 0 }): Hex[] {
  if (n === 0) return [center];
  const out: Hex[] = [];
  // start at the SW corner of the ring and walk each side
  let h = step(center, 4, n);
  for (let side = 0; side < 6; side++)
    for (let i = 0; i < n; i++) {
      out.push(h);
      h = step(h, side);
    }
  return out;
}

/**
 * The general direction from a to b (any distance), as the index of the closest of the six directions.
 * Used for facing and for aiming at non-adjacent tiles.
 */
export function roughDir(a: Hex, b: Hex): number {
  const ax = 0.75 * a.q, ay = a.r + a.q / 2, bx = 0.75 * b.q, by = b.r + b.q / 2;
  const ang = Math.atan2(by - ay, bx - ax); // screen angle, y down
  let best = 0, bestD = Infinity;
  for (let d = 0; d < 6; d++) {
    const v = DIRS[d], vx = 0.75 * v.q, vy = v.r + v.q / 2;
    const da = Math.abs(Math.atan2(Math.sin(ang - Math.atan2(vy, vx)), Math.cos(ang - Math.atan2(vy, vx))));
    if (da < bestD) (bestD = da), (best = d);
  }
  return best;
}
