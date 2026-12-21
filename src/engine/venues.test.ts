import { describe, expect, it } from "vitest";
import { VENUES, VENUE_ORDER, venueLayout, layoutProblem, venuesFor, LEAGUE_ORDER } from "./venues";
import { newMatch } from "./match";
import { distance, key, ring, ringOf } from "./hex";

// Every size a venue is fought at: a duel (radius 2), 3-4 pilots (3), 5-6 pilots (4).
const SIZES: [number, number[]][] = [[2, [2]], [3, [3, 4]], [4, [5, 6]]];

describe("venues", () => {
  it("have unique ids short enough for the room list", () => {
    expect(new Set(VENUE_ORDER).size).toBe(VENUE_ORDER.length);
    for (const id of VENUE_ORDER) expect(id).toMatch(/^[a-z0-9-]{1,24}$/);
    expect(VENUE_ORDER.length).toBeGreaterThanOrEqual(30);
  });

  it("every league has new venues, and the career never draws a random one", () => {
    for (const l of LEAGUE_ORDER) expect(VENUE_ORDER.filter((id) => VENUES[id].league === l).length).toBeGreaterThanOrEqual(5);
    expect(venuesFor("crucible").some((v) => v.random)).toBe(false);
  });

  for (const id of VENUE_ORDER)
    it(`${id} is fair at every size`, () => {
      const v = VENUES[id];
      const seeds = v.random ? Array.from({ length: 30 }, (_, i) => i * 7919 + 1) : [5];
      for (const seed of seeds)
        for (const [R, counts] of SIZES) {
          const l = venueLayout(v, R, seed);
          expect(layoutProblem(l, R), `${id} at radius ${R}`).toBeNull();
          for (const n of counts) {
            const s = newMatch(Array.from({ length: n }, (_, i) => `p${i}`), seed, {}, "cards", { venue: id });
            expect(s.radius).toBe(R);
            const blocked = new Set([...s.terrain.map((t) => key(t.at)), ...s.voids.map(key)]);
            const pos = s.mechs.map((m) => m.pos);
            expect(new Set(pos.map(key)).size, `${id} ${n} pilots: spawns`).toBe(n);
            for (const p of pos) {
              expect(blocked.has(key(p)), `${id} ${n} pilots: spawn on a free plate`).toBe(false);
              const free = ring(1, p).filter((h) => ringOf(h) <= R && !blocked.has(key(h)));
              expect(free.length, `${id} ${n} pilots: room to move from ${key(p)}`).toBeGreaterThanOrEqual(2);
            }
            for (let i = 0; i < n; i++)
              for (let j = i + 1; j < n; j++) expect(distance(pos[i], pos[j]), `${id} ${n} pilots: spawns apart`).toBeGreaterThanOrEqual(2);
          }
        }
    });

  it("random venues change with the seed, fixed ones don't", () => {
    for (const id of VENUE_ORDER) {
      const a = JSON.stringify(venueLayout(VENUES[id], 3, 1)), b = JSON.stringify(venueLayout(VENUES[id], 3, 2));
      if (VENUES[id].random) expect(a).not.toBe(b);
      else expect(a).toBe(b);
    }
  });
});
