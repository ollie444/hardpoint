import { describe, expect, it } from "vitest";
import { rng } from "../pixel3d/models";
import { Build } from "./build";
import type { Fighter } from "./fighter";
import type { Foe } from "./horde";
import { Triggers } from "./triggers";

const foe = { p: { x: 3, y: 0, z: 4 }, big: false } as unknown as Foe;
function set(chains: string[], chance = rng(3)) {
  const build = new Build("brakka");
  for (const c of chains) build.add(c);
  const f = { hero: { build, p: { x: 0, z: 0 }, yaw: 0, focus: 0, who: { id: "brakka" }, slot: 0 }, world: { boss: { at: { x: 9, y: 9 } } } } as unknown as Fighter;
  return { build, t: new Triggers(f, chance) };
}
/** How many go off from `n` blows, a step after each. */
function count(chains: string[], coef: number, n = 6000, of: "steel" | "earth" = "steel"): number {
  const { t } = set(chains);
  let all = 0;
  for (let i = 0; i < n; i++) { t.harmed(foe, coef, of, true, false); all += t.step(1 / 30).length; }
  return all;
}

describe("what sets a chain off", () => {
  it("goes by the coefficient of the blow", () => {
    const { build } = set(["deal.steel>fire.second"]), odds = build.chains[0].odds;
    expect(count(["deal.steel>fire.second"], 1) / 6000).toBeCloseTo(odds, 1);
    expect(count(["deal.steel>fire.second"], 0.1) / count(["deal.steel>fire.second"], 1)).toBeLessThan(0.2);
  });
  it("is only the element it names", () => { expect(count(["deal.steel>fire.second"], 1, 2000, "earth")).toBe(0); });
  it("casts where the blow landed", () => {
    const { t } = set(["deal.steel>fire.second"], () => 0);
    t.harmed(foe, 0.2, "steel", true, false);
    expect(t.step(0.03)[0]).toMatchObject({ id: "fire.second", x: 3, z: 4, deep: 0 });
  });
  it("rests between two of the same when it is as good as certain", () => {
    const { t } = set(["combo.airborne.steel>lightning.first"], () => 0);
    for (let i = 0; i < 9; i++) t.happened("combo.airborne.steel", foe.p, "steel");
    expect(t.step(0.03).length).toBe(1);
    for (let i = 0; i < 60; i++) t.step(1 / 30);
    t.happened("combo.airborne.steel", foe.p, "steel");
    expect(t.step(0.03).length).toBe(1);
  });
  it("spreads a flood over several steps and counts it as one run", () => {
    const { t } = set(["hit>fire.mote"], () => 0);
    for (let i = 0; i < 500; i++) t.harmed(foe, 1, "steel", true, false);
    let n = 0;
    for (let i = 0; i < 100; i++) { const k = t.step(1 / 30).length; expect(k).toBeLessThanOrEqual(5); n += k; }
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(100);
    expect(t.best).toBe(n);
  });
});
