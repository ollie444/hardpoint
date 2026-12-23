import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { BEASTS, cast, OF_LAND, type BeastId } from "./beasts";
import { cook } from "./colossus";
import { unpack } from "./forged";
import { BODIES } from "./moves";
import { plan } from "./ramparts";
import { TAPES } from "./recorded";
import { Run } from "./run";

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

describe("the beasts", () => {
  const all = Object.entries(BEASTS) as [BeastId, (typeof BEASTS)[BeastId]][];
  it("are one great and six lesser to a land, each with a pack that opens", () => {
    for (const ids of Object.values(OF_LAND)) expect(ids.map((id) => !!BEASTS[id].far)).toEqual([true, false, false, false, false, false, false]);
    for (const [id] of all) for (const p of unpack(read(id)).body) expect([...p.shape.getAttribute("position").array].every(Number.isFinite), `${id} ${p.name}`).toBe(true);
  });
  it("move only what they have, and hold a pose for every attack", () => {
    for (const [id, kind] of all) {
      const names = new Set(unpack(read(id)).body.map((p) => p.name)), feet = new Set((kind.legs ?? []).map((l) => l.n)), missing = new Set<string>();
      for (const clip of Object.values(kind.clips)) for (const [, , pose] of clip.keys) for (const c of Object.keys(pose)) if (!["at", "Y", "J", "G"].includes(c) && !(c[0] === "@" ? feet.has(c.slice(1)) : names.has(c.replace(/^[+*]/, "")))) missing.add(c);
      for (const l of kind.legs ?? []) for (const half of ["u", "l"]) if (!names.has(l.n + half)) missing.add(l.n + half);
      expect([...missing], id).toEqual([]);
      expect(["arrive", "reel", "die", ...Object.keys(kind.atk)].filter((m) => !kind.clips[m]), id).toEqual([]);
    }
  });
  it("wait at the same places for everyone with the same seed, without coming back early", () => {
    for (let seed = 1; seed < 200; seed++) {
      const a = new Run(seed), b = new Run(seed);
      expect(a.acts).toEqual(b.acts);
      cast(seed, b.acts);
      expect(a.acts).toEqual(b.acts);
      for (const act of a.acts) {
        const met = act.stops.flatMap((s) => s.beast ?? []);
        expect(act.stops.every((s) => !!s.beast === (s.goal === "elite" || s.goal === "warlord"))).toBe(true);
        expect(met.every((id) => OF_LAND[act.land].indexOf(id) > 0)).toBe(true);
        expect(new Set(met.slice(0, 6)).size).toBe(Math.min(6, met.length));
      }
    }
  });
});
