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

  it("turns the file into scenes the cutscene player uses", () => {
    expect(SCENES.opening.lines[0][0]).toBe("narrator");
    expect(SCENES["boss:gravelking:start"].lines.some((l) => l[0] === "boss:gravelking")).toBe(true);
    expect(CHARACTERS.mechanic.name).toBe("TALI");
    expect(SCENES["league:crucible:end"].lines.some((l) => l[0] === "crownpilot")).toBe(true);
  });
});
