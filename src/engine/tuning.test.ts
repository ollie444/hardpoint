import { afterEach, describe, expect, it } from "vitest";
import { CARDS, FRAMES, MODULES, RULES, TIER_PRICE, FRAME_UP_PRICE, applyTuning, cardNum, footprint, boardOf, frameUpPrice, slotPrice, type MatchState } from "./index";
import { newMatch } from "./index";

afterEach(() => applyTuning());

describe("balance tuning", () => {
  it("changes a card's numbers, and what it hits for", () => {
    applyTuning({ cards: { jab: { nums: { dmg: [5, 6], push: [2, 2] } } } });
    expect(cardNum("jab", "dmg", 1)).toBe(5);
    expect(cardNum("jab", "dmg", 2)).toBe(6);
    const s: MatchState = newMatch(["a", "b"], 1);
    const a = s.mechs[0];
    const area = footprint(boardOf(s), a, { kind: "jab", dir: 0 }, a.pos);
    expect(area[0].dmg).toBe(5);
    expect(area[0].shove?.n).toBe(2);
  });

  it("changes modules, frames, prices and rules, and puts them all back", () => {
    applyTuning({
      cards: { dash: { ap: [2, 2], rules: ["X", "Y"] } },
      modules: { katana: { energy: 3, tier: 3 } },
      frames: { mule: { structure: 9, energy: 4, hardpoints: ["head", "legs"] }, kitehawk: { tier: 2 } },
      prices: { moduleTier: [0, 1, 2, 3], energyUp: { first: 10, more: 1 }, slot: 7 },
      rules: { bump: 2, maxRounds: 20 },
    });
    expect(CARDS.dash.ap).toEqual([2, 2]);
    expect(CARDS.dash.rules[0]).toBe("X");
    expect(MODULES.katana.energy).toBe(3);
    expect(MODULES.katana.standing).toBe("partner");
    expect(FRAMES.mule.structure).toBe(9);
    expect(FRAMES.mule.energyCap).toBe(5);
    expect(FRAMES.mule.hardpoints).toEqual(["head", "legs"]);
    expect(FRAMES.kitehawk.price).toBe(1400);
    expect(TIER_PRICE[2]).toBe(2);
    expect(frameUpPrice("energy", 2)).toBe(12);
    expect(slotPrice(1)).toBe(14);
    expect(RULES.bump).toBe(2);
    applyTuning();
    expect(CARDS.dash.ap).toEqual([1, 1]);
    expect(MODULES.katana.energy).toBe(1);
    expect(MODULES.katana.standing).toBe("customer");
    expect(FRAMES.mule.structure).toBe(5);
    expect(FRAMES.mule.hardpoints).toEqual(["head", "chassis", "armR", "legs"]);
    expect(FRAMES.kitehawk.price).toBe(600);
    expect(TIER_PRICE).toEqual([0, 200, 600, 1500]);
    expect(FRAME_UP_PRICE.energy).toEqual({ first: 200, more: 75 });
    expect(slotPrice(1)).toBe(1000);
    expect(RULES).toEqual({ bump: 1, recalRepair: 1, maxRounds: 15 });
  });

  it("skips ids it doesn't know and values of the wrong kind", () => {
    applyTuning({ cards: { nope: { name: "X" }, jab: { nums: { dmg: ["a", 1] as never, nope: [1, 1] } } }, modules: { nope: { energy: 1 } } });
    expect(cardNum("jab", "dmg")).toBe(2);
  });
});
