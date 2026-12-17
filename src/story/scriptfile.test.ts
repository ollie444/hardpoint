import { describe, expect, it } from "vitest";
import { parseScript } from "./scriptfile";
import { scriptProblems, SCENES, CHARACTERS } from "./script";
import { CALL_KINDS } from "../client/commentary";

describe("script.txt", () => {
  it("has every scene and match moment the game needs, and nothing it can't read", () => {
    // a problem here names the line in src/story/script.txt to fix
    expect(scriptProblems(CALL_KINDS)).toEqual([]);
  });

  it("reads speakers, tags, places, names and comments", () => {
    const p = parseScript(["# a comment", "== names ==", "mechanic: Rook", "", "== opening ==", "place: A yard.", "you: Hi.", "mechanic [hype, point slots]: Ho.", "== call win ==", "announcer: Yes!"].join("\n"));
    expect(p.errors).toEqual([]);
    expect(p.names).toEqual({ mechanic: "Rook" });
    expect(p.scenes.opening.place).toBe("A yard.");
    expect(p.scenes.opening.lines.map((l) => [l.who, l.text, l.mood, l.point])).toEqual([
      ["you", "Hi.", undefined, undefined],
      ["mechanic", "Ho.", "hype", "slots"],
    ]);
    expect(p.calls.win).toEqual(["Yes!"]);
  });

  it("reports what it can't read by line number, and keeps going", () => {
    const p = parseScript(["you: before any scene", "== opening ==", "just some words", "you:", "you [point]: x", "you: fine"].join("\n"));
    expect(p.errors.map((e) => e.split(":")[0])).toEqual(["line 1", "line 3", "line 4", "line 5"]);
    expect(p.scenes.opening.lines.map((l) => l.text)).toEqual(["x", "fine"]);
  });

  it("reads a choice: '-' options, each with its indented answer, then the scene carries on", () => {
    const p = parseScript(["== opening ==", "tali: Where?", "- Here.", "    tali: Oh.", "    you: Yes.", "- There.", "  tali: Ah.", "- Nowhere.", "tali: Anyway."].join("\n"));
    expect(p.errors).toEqual([]);
    const ls = p.scenes.opening.lines;
    expect(ls.map((l) => l.text)).toEqual(["Where?", "", "Anyway."]);
    expect(ls[1].who).toBe("you");
    expect(ls[1].choice!.map((o) => [o.text, o.lines.map((l) => l.text)])).toEqual([
      ["Here.", ["Oh.", "Yes."]],
      ["There.", ["Ah."]],
      ["Nowhere.", []],
    ]);
  });

  it("turns the file into scenes the cutscene player uses", () => {
    expect(SCENES.opening).toMatchObject({ backdrop: "workshop", staging: ["alone"] });
    expect(SCENES.opening.lines[0][2]?.cue).toBe("wait");
    expect(SCENES.opening.lines.map((l) => l[2]?.fire).filter(Boolean)).toEqual(["clunk", "sputter", "power on"]);
    expect(SCENES.opening.lines.find((l) => l[2]?.choice)?.[2]?.choice).toHaveLength(3);
    expect(SCENES["boss:gravelking:start"].lines.some((l) => l[0] === "boss:gravelking")).toBe(true);
    expect(CHARACTERS.mechanic.name).toBe("TALI");
    expect(SCENES["league:crucible:end"].lines.some((l) => l[0] === "crownpilot")).toBe(true);
  });
});
