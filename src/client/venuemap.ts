// A venue from above, as a small map: plates, walls, pillars and holes, with the rim that drops first in red.
// Used by the lobby's venue picker (the career's fight board draws its own, bigger map with a key).

import { VENUES, venueLayout, hexesWithin, key, ringOf } from "../engine";

/** Draws the venue laid out at `radius`, centred on x = cx with its top at y. `cell` is the plate size in pixels
 *  (a plate is `cell` wide and `cell / 2` tall; 4 is the career board's). Random venues show one roll and a "?". */
export function drawVenueMap(ctx: CanvasRenderingContext2D, cx: number, y: number, venueId: string, radius: number, cell = 4): void {
  const v = VENUES[venueId];
  if (!v) return;
  const l = venueLayout(v, radius, 1);
  const voids = new Set(l.voids.map(key));
  const terrain = new Map(l.terrain.map((t) => [key(t.at), t.kind]));
  const h = Math.max(2, Math.round(cell / 2)), dy = Math.max(2, Math.round((cell * 3) / 4));
  for (const hx of hexesWithin(radius)) {
    if (voids.has(key(hx))) continue;
    const px = Math.round(cx + hx.q * cell);
    const py = Math.round(y + radius * dy + (hx.r + hx.q / 2) * dy);
    const t = terrain.get(key(hx));
    ctx.fillStyle = v.random ? (t ? "#5a5478" : "#2c2942") : t === "wall" ? "#8a83a8" : t === "pillar" ? "#ffd23d" : ringOf(hx) === radius ? "#6a2a22" : "#3a3654";
    ctx.fillRect(px - cell / 2, py - h / 2, cell, h);
  }
}

/** The map's size at this radius and cell, in pixels. */
export const venueMapSize = (radius: number, cell = 4) => ({ w: (2 * radius + 1) * cell, h: (2 * radius + 1) * Math.max(2, Math.round((cell * 3) / 4)) });
