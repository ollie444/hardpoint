import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { cook } from "./colossus";
import { unpack } from "./forged";
import { BODIES } from "./moves";
import { plan } from "./ramparts";
import { TAPES } from "./recorded";

// The stage asks the page about motion as soon as it is loaded.
vi.hoisted(() => { (globalThis as Record<string, unknown>).matchMedia = () => ({ matches: false }); });

const models = new URL("./models/", import.meta.url), read = (id: string) => { const b = readFileSync(new URL(`${id}.bin`, models)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

describe("the packs of models", () => {
  it("open whole, with every joint where the bodies look for it", () => {
    for (const body of Object.values(BODIES)) {
      const parts = unpack(read(body.id)).body, names = new Set(parts.map((p) => p.name));
      const wanted = [...body.trunk, "head", ...(body.jaw[1] ? ["jaw"] : []), "upR", "loR", "handR", "upL", "loL", "handL", ...[0, 1, 2, 3, 4, 5, 6].map((i) => `crown${i}`), ...(body.floats ? ["tail", "tail2", "drape", "orbitA", "orbitB"] : body.legs ? ["legL", "legR"] : ["thL", "shL", "ftL", "thR", "shR", "ftR"])];
      expect(wanted.filter((n) => !names.has(n)), body.id).toEqual([]);
      for (const p of parts) expect(p.parent).toBeLessThan(parts.indexOf(p));
      for (const p of parts) expect([...p.shape.getAttribute("position").array].every(Number.isFinite)).toBe(true);
    }
  });
  it("hold every piece of each castle", () => {
    for (const kit of ["goblin", "undead", "knight", "demon"]) expect(Object.keys(unpack(read(kit))).sort()).toEqual(["broken", "corner", "end", "gate", "prop", "rubble", "tower", "wall"]);
  });
});

describe("what the great ones do", () => {
  it("comes with a sound for every sound it asks for", () => {
    const missing = Object.values(BODIES).flatMap((b) => [b.tread, ...Object.values(b.moves).flatMap((m) => m.ev.flatMap((e) => (e[1] === "say" || e[1] === "snd" ? [e[2]] : [])))]).filter((n) => !(n in TAPES) && !["blaze", "pebble"].includes(n));
    expect(missing).toEqual([]);
  });
  it("runs forward in time and ends at the guard", () => {
    const guard = Object.fromEntries(["rt", "Y", "h", "hr", "cr", "nr", "R", "A", "L", "P", "F", "J", "W", "T", "fR", "fL", "air", "K", "Z", "G"].map((c) => [c, [0, 0, 0]])) as Parameters<typeof cook>[0];
    for (const b of Object.values(BODIES)) for (const [name, m] of Object.entries(b.moves)) {
      expect(m.keys.every((k, i) => !i || k[0] >= m.keys[i - 1][0]), `${b.id} ${name}`).toBe(true);
      for (const track of Object.values(cook(guard, m, b.mass))) {
        expect(track.every((k, i) => !i || k[0] > track[i - 1][0])).toBe(true);
        if (!m.stay && track.length > 1) expect(track[track.length - 1][0]).toBeGreaterThan(m.T - 0.12);
      }
    }
  });
});

describe("the ring of walls", () => {
  it("is the same for the same seed, and out of everyone's way", () => {
    expect(plan(12)).toEqual(plan(12));
    for (let seed = 0; seed < 60; seed++) {
      const all = plan(seed);
      expect(all.length).toBeLessThan(52);
      for (const p of all) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(57);
    }
  });
});

it("every recording is a file that is really there", () => {
  expect(Object.values(TAPES).flat().length).toBe(readdirSync(new URL("./recorded/", import.meta.url)).filter((f) => f.endsWith(".mp3")).length);
});
