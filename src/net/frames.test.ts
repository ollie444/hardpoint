import { describe, it, expect } from "vitest";
import { frame, Unframer, PIECE } from "./frames";

describe("peer-to-peer framing", () => {
  it("sends a small message whole", () => {
    const parts = frame({ type: "ping", t: 1 }, "a");
    expect(parts).toHaveLength(1);
    expect(new Unframer().push(parts[0])).toEqual({ type: "ping", t: 1 });
  });

  it("splits a big message and puts it back together, in any order", () => {
    const msg = { type: "state", big: "X".repeat(PIECE * 3 + 17), list: Array.from({ length: 500 }, (_, i) => ({ i })) };
    const parts = frame(msg, "b7");
    expect(parts.length).toBeGreaterThan(3);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(PIECE + 20);
    const u = new Unframer();
    const shuffled = [...parts].reverse();
    const out = shuffled.map((p) => u.push(p));
    expect(out.slice(0, -1).every((x) => x === undefined)).toBe(true);
    expect(out.at(-1)).toEqual(msg);
  });

  it("keeps two messages in flight apart", () => {
    const a = frame({ s: "A".repeat(PIECE * 2) }, "a"), b = frame({ s: "B".repeat(PIECE * 2) }, "b");
    const u = new Unframer();
    const got = [a[0], b[0], a[1], b[1], a[2], b[2]].map((p) => u.push(p)).filter(Boolean);
    expect(got).toEqual([{ s: "A".repeat(PIECE * 2) }, { s: "B".repeat(PIECE * 2) }]);
  });

  it("drops junk and anything over the limit", () => {
    const u = new Unframer(PIECE * 2);
    expect(u.push("not json")).toBeUndefined();
    expect(u.push(42)).toBeUndefined();
    expect(u.push("\u0000zz:9:2:x")).toBeUndefined();
    const parts = frame({ s: "Z".repeat(PIECE * 4) }, "c");
    expect(parts.map((p) => u.push(p)).filter(Boolean)).toEqual([]);
  });
});
