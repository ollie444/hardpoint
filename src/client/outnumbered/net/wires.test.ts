import { describe, expect, it } from "vitest";
import { MOST } from "./link";
import { flip } from "./wires";

describe("texts sent through a room", () => {
  it("come back as they were", () => {
    for (const t of ["", '["u",1,["a","b"]]', "a `quoted` \"thing\"", '``""']) expect(flip(flip(t))).toBe(t);
  });
  it("fit in the 4 KiB a page may hold, however many quotes they carry", () => {
    const full = JSON.stringify(Array.from({ length: 2000 }, () => "a")).slice(0, MOST);
    expect(JSON.stringify({ o: full }).length).toBeGreaterThan(4096);
    expect(JSON.stringify({ o: flip(full) }).length).toBeLessThanOrEqual(4096);
  });
});
