import { describe, expect, it } from "vitest";
import { resolveRound, eq, type MatchState } from "../engine";
import { RIVAL_SCRIPT, TUTORIAL_ON, TUTORIAL_ROUNDS, TUTORIAL_RIVAL_LOADOUT, planOk, scriptedPlan, tutorialMatch } from "./tutorial";

const YOU = "you", RIVAL = "rival";

/** Play the scripted bout through the real rules, the player doing exactly what the tutor asks. */
function playThrough(): { states: MatchState[]; events: string[][] } {
  let s = tutorialMatch(YOU, RIVAL, { frame: "journeyman", mk: 1, slots: [null, null, null, null, null], deck: [...TUTORIAL_RIVAL_LOADOUT.deck] });
  const states = [s];
  const events: string[][] = [];
  for (let round = 1; round <= TUTORIAL_ROUNDS.length && !s.over; round++) {
    expect(s.round).toBe(round);
    const res = resolveRound(s, { [YOU]: scriptedPlan(round), [RIVAL]: RIVAL_SCRIPT[round - 1] });
    // nothing the script asks for is thrown out as illegal
    expect(res.plans[YOU].map((a) => a.kind)).toEqual(scriptedPlan(round).map((a) => a.kind));
    expect(res.plans[RIVAL].map((a) => a.kind)).toEqual(RIVAL_SCRIPT[round - 1].map((a) => a.kind));
    events.push(res.events.map((e) => e.t));
    s = res.after;
    states.push(s);
  }
  return { states, events };
}

// off with the tutorial itself: the script follows the card rules, which are being rebalanced
describe.skipIf(!TUTORIAL_ON)("the tutorial bout", () => {
  it("plays out as written: five rounds, and you win by ring-out", () => {
    const { states } = playThrough();
    const end = states.at(-1)!;
    expect(end.over).toBe(true);
    expect(end.winner).toBe(YOU);
    expect(states.length - 1).toBe(5);
    const you = (s: MatchState) => s.mechs.find((m) => m.id === YOU)!;
    const foe = (s: MatchState) => s.mechs.find((m) => m.id === RIVAL)!;
    // round 1: both potshots land
    expect([you(states[1]).hp, foe(states[1]).hp]).toEqual([3, 3]);
    // round 2: his potshot misses, your jab shoves him back
    expect(you(states[2]).hp).toBe(3);
    expect(foe(states[2]).hp).toBe(2);
    expect(foe(states[2]).pos).toEqual({ q: 0, r: -2 });
    expect(states[2].flagged.length).toBeGreaterThan(0);
    // round 3: you play out your hand, and it refills to 4 with no STEP; the next card on the pile is one
    expect(you(states[3]).cards!.hand).toHaveLength(4);
    expect(you(states[3]).cards!.hand).not.toContain("step");
    expect(you(states[3]).cards!.hand.filter((c) => c === "potshot")).toHaveLength(2);
    expect(you(states[3]).cards!.draw.at(-1)).toBe("step");
    // round 4: the recalibrate swaps both POTSHOTs for that STEP and more, and you stand on a flagged plate
    const r5 = states[4];
    expect(you(r5).cards!.hand).toHaveLength(4);
    expect(you(r5).cards!.hand).toContain("step");
    expect(you(r5).cards!.hand).not.toContain("potshot");
    expect(r5.flagged.some((h) => eq(h, you(r5).pos))).toBe(true);
    expect(you(r5).hp).toBe(2);
    // round 5: he goes down with the plate
    expect(foe(end).alive).toBe(false);
    expect(you(end).alive).toBe(true);
  });

  it("each round's scripted plan is what the tutor accepts", () => {
    for (const r of TUTORIAL_ROUNDS) expect(planOk(r, scriptedPlan(r.round))).toBe(true);
  });
});
