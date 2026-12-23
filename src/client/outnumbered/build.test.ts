import { describe, expect, it } from "vitest";
import { rng } from "../pixel3d/models";
import { Build, boonOf, type Offer } from "./build";
import { chainOf, oddsOf, restOf } from "./chains";
import { HERO_IDS, HEROES } from "./heroes";
import { PROC, spellOf } from "./spells";

const offers = (build: Build, kind: Offer, times = 60, seed = 5) => { const rand = rng(seed); return Array.from({ length: times }, () => Build.offer(rand, build, 3, kind)); };
const ways = HERO_IDS.flatMap((id) => HEROES[id].skills.map((s) => [id, s] as const));

describe("chains", () => {
  it("are read from what sets them off and what they cast", () => {
    const c = chainOf("deal.earth>water.second")!;
    expect([c.when, c.what.id, c.each]).toEqual(["deal.earth", "water.second", false]);
    expect(chainOf("combo.aflame.earth>lightning.first")!.each).toBe(true);
    for (const id of ["", "deal.earth", "deal.cheese>water.second", "deal.earth>water.held", "deal.earth>water.second>x", "combo.aflame>fire.first", "toString>fire.first"]) expect(chainOf(id)).toBeNull();
  });
  it("go off far more often from a combo than from a blow, and grow likelier when taken again", () => {
    const deal = chainOf("deal.fire>lightning.first")!, combo = chainOf("combo.aflame.earth>lightning.first")!;
    expect(deal.chance).toBeLessThan(0.25);
    expect(combo.chance).toBeGreaterThanOrEqual(0.5);
    expect(combo.rest).toBeGreaterThan(0);
    expect(oddsOf(deal, 2)).toBeGreaterThan(oddsOf(deal, 1));
    expect(oddsOf(combo, 4, 5)).toBe(1);
    expect(restOf(combo, 3)).toBeLessThan(combo.rest);
  });
  it("cast spells whose own blows count for less than a hero's great ones", () => {
    for (const b of offers(new Build("ren"), "chain", 200).flat()) expect(PROC[b.chain!.what.id] ?? 0).toBeLessThan(0.7);
  });
});

describe("what a hero is offered", () => {
  it.each(ways)("suits %s with %s", (hero, skill) => {
    const build = new Build(hero);
    build.clear(hero, skill);
    const rand = rng(11);
    for (let i = 0; i < 24; i++) for (const kind of ["great", "chain", "up"] as const) {
      const three = Build.offer(rand, build, 3, kind), { deals, reach } = build;
      expect(three.length).toBe(3);
      expect(new Set(three.map((b) => b.id)).size).toBe(3);
      for (const b of three) {
        const [when, a, by] = (b.chain?.when ?? "").split(".");
        if (when === "deal") expect(deals).toContain(a);
        if (when === "combo" && by) expect(reach.map((r) => r.join("."))).toContain(`${a}.${by}`);
        // Nobody is handed a second thing to press.
        if (b.spell && !b.chain) expect([...build.spells, ...build.chains.map((c) => c.chain.what.id)]).toContain(b.spell);
      }
      if (kind === "chain") expect(three.every((b) => b.chain)).toBe(true);
      build.add(three[Math.floor(rand() * 3)].id);
      expect(build.spells.length).toBe(2);
    }
  });
  it("puts something into a bare weapon first", () => {
    for (const three of offers(new Build("ren"), "great")) expect(three.every((b) => b.infuse)).toBe(true);
    for (const three of offers(new Build("cinder"), "great")) expect(three.some((b) => b.chain)).toBe(true);
  });
  it("does not speak of earth to those who never deal it, until they do", () => {
    const build = new Build("cinder"), speaks = () => offers(build, "chain", 200).flat().some((b) => b.chain!.when === "deal.earth");
    expect(build.deals).not.toContain("earth");
    expect(speaks()).toBe(false);
    build.add("hit>earth.first");
    expect(speaks()).toBe(true);
  });
});

describe("a build", () => {
  it("deals what its weapon is infused with", () => {
    const build = new Build("ren");
    expect(build.strikes).toEqual(["steel"]);
    build.add("infuse.lightning");
    expect(build.strikes).toEqual(["lightning"]);
    expect(build.deals).toContain("lightning");
  });
  it("comes back as it was, without what there is no longer such a thing as", () => {
    const build = new Build("goro"), again = new Build("goro");
    for (const id of ["infuse.water", "deal.water>earth.first", "deal.water>earth.first", "might"]) build.add(id);
    again.set([...build.held, "nonsense", "deal.cheese>fire.first"], build.relics, build.spells);
    expect(again.held).toEqual(build.held);
    expect(again.chains.map((c) => [c.chain.id, c.n])).toEqual([["deal.water>earth.first", 2]]);
  });
  it("names only things that are there", () => {
    for (const [hero, skill] of ways) { const w = HEROES[hero]; expect(spellOf(skill)).toBeTruthy(); for (const m of w.moves) expect(spellOf(m)).toBeTruthy(); }
    expect(boonOf("deal.fire>water.second")!.name).toBe("Tidal Wave");
  });
});
