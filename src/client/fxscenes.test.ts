import { describe, expect, it } from "vitest";
import { FX_SCENES, ALL_CARDS, sceneRound, showsCard } from "./fxscenes";

describe("every card has an animation scene", () => {
  it("each card in the game has a staged scene", () => {
    const staged = new Set(FX_SCENES.map((s) => s.card));
    expect(ALL_CARDS.filter((c) => !staged.has(c))).toEqual([]);
  });
  for (const sc of FX_SCENES)
    it(`${sc.card}: the round plays the card`, () => {
      expect(showsCard(sceneRound(sc), sc.card)).toBe(true);
    });
});
