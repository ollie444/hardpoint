import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mesh, type End } from "./mesh";
import type { Wire } from "./link";

type Fn = (x?: unknown) => void;
class Ears { private all = new Map<string, Fn[]>(); on(e: string, f: Fn): this { this.all.set(e, [...(this.all.get(e) ?? []), f]); return this; } fire(e: string, x?: unknown): void { for (const f of this.all.get(e) ?? []) f(x); } }

/** An introduction service and the lines it makes, all inside this test. `apart` names pairs that cannot meet. */
function net(apart: [string, string][] = []) {
  const here = new Map<string, FakeEnd>(), cut = (a: string, b: string) => apart.some(([x, y]) => (a.endsWith(x) && b.endsWith(y)) || (a.endsWith(y) && b.endsWith(x)));
  class FakeLine extends Ears {
    open = false; other!: FakeLine;
    constructor(readonly peer: string) { super(); }
    send(data: unknown): void { const d = JSON.parse(JSON.stringify(data)); setTimeout(() => this.other.open && this.other.fire("data", d), 20); }
    close(): void { for (const l of [this, this.other]) if (l.open) (l.open = false), setTimeout(() => l.fire("close"), 5); }
  }
  class FakeEnd extends Ears {
    destroyed = false; disconnected = false; lines: FakeLine[] = [];
    constructor(readonly id: string) { super(); setTimeout(() => { if (here.has(id)) return this.fire("error", { type: "unavailable-id" }); here.set(id, this); this.fire("open", id); }, 30); }
    connect(to: string): FakeLine {
      const a = new FakeLine(to), b = new FakeLine(this.id);
      (a.other = b), (b.other = a);
      setTimeout(() => {
        const end = here.get(to);
        if (!end) return this.fire("error", { type: "peer-unavailable", message: `Could not connect to peer ${to}` });
        if (cut(this.id, to) || this.destroyed) return;
        this.lines.push(a), end.lines.push(b);
        end.fire("connection", b);
        a.open = b.open = true;
        a.fire("open"), b.fire("open");
      }, 40);
      return a;
    }
    reconnect(): void {}
    destroy(): void { this.destroyed = true; if (here.get(this.id) === this) here.delete(this.id); for (const l of this.lines) l.close(); }
  }
  /** Gone without a word: its lines stay up, and nothing comes along them. */
  const vanish = (name: string) => { for (const [id, e] of [...here]) if (id.endsWith(name)) { here.delete(id); if (id !== DOOR) here.delete(DOOR); for (const l of e.lines) l.open = false; } };
  return { here, vanish, make: (id: string): End => new FakeEnd(id) as unknown as End };
}
const DOOR = "party-ABCD";
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const settle = async <T>(p: Promise<T>, ms = 12_000): Promise<T> => { p.catch(() => {}); await wait(ms); return p; };
/** Everyone speaks; who hears whom. */
async function round(wires: Record<string, Wire>, say = "x"): Promise<Record<string, string>> {
  for (let i = 0; i < 5; i++) { for (const [n, w] of Object.entries(wires)) w.put(`${say}:${n}`); await wait(66); }
  return Object.fromEntries(Object.entries(wires).map(([n, w]) => [n, w.peers().map((p) => p.text).sort().join(" ")]));
}

describe("a party of browsers", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval", "performance"] }); });
  afterEach(() => { vi.useRealTimers(); });

  it("joins everyone to everyone, even two who come at once", async () => {
    const { make } = net(), a = await settle(mesh(DOOR, true, make, "aaaa")), [b, c] = await settle(Promise.all([mesh(DOOR, false, make, "bbbb"), mesh(DOOR, false, make, "cccc")]));
    await round({ a, b, c });
    await wait(4000);
    expect(await round({ a, b, c }, "y")).toEqual({ a: "y:b y:c", b: "y:a y:c", c: "y:a y:b" });
  });
  it("goes on when whoever began it leaves, and still lets newcomers in", async () => {
    const { make, here } = net(), a = await settle(mesh(DOOR, true, make, "aaaa")), b = await settle(mesh(DOOR, false, make, "bbbb"));
    await round({ a, b });
    const c = await settle(mesh(DOOR, false, make, "cccc"));
    await round({ a, b, c });
    a.close();
    for (let i = 0; i < 6; i++) await round({ b, c }), await wait(700);
    expect(await round({ b, c }, "z")).toEqual({ b: "z:c", c: "z:b" });
    expect(here.has(DOOR)).toBe(true);
    const d = await settle(mesh(DOOR, false, make, "dddd"));
    expect(await round({ b, c, d }, "w")).toEqual({ b: "w:c w:d", c: "w:b w:d", d: "w:b w:c" });
  });
  it("does not wait for the lines of one who vanished", async () => {
    const { make, here, vanish } = net(), a = await settle(mesh(DOOR, true, make, "aaaa")), b = await settle(mesh(DOOR, false, make, "bbbb")), c = await settle(mesh(DOOR, false, make, "cccc"));
    await round({ a, b, c });
    vanish("aaaa");
    for (let i = 0; i < 7; i++) await round({ b, c }), await wait(700);
    expect(here.has(DOOR)).toBe(true);
    const d = await settle(mesh(DOOR, false, make, "dddd"));
    expect(await round({ b, c, d }, "w")).toEqual({ b: "w:c w:d", c: "w:b w:d", d: "w:b w:c" });
  });
  it("passes word on between two who cannot reach each other", async () => {
    const { make } = net([["bbbb", "cccc"]]), a = await settle(mesh(DOOR, true, make, "aaaa")), b = await settle(mesh(DOOR, false, make, "bbbb")), c = await settle(mesh(DOOR, false, make, "cccc"));
    await round({ a, b, c });
    expect(await round({ a, b, c }, "y")).toEqual({ a: "y:b y:c", b: "y:a y:c", c: "y:a y:b" });
    // And nobody comes back from the dead when they go.
    c.close();
    for (let i = 0; i < 8; i++) await round({ a, b }, "z"), await wait(400);
    expect(await round({ a, b }, "z")).toEqual({ a: "z:b", b: "z:a" });
  });
  it("says so when there is no such party, the code is taken, or it is full", async () => {
    const { make } = net();
    await expect(settle(mesh(DOOR, false, make, "aaaa"))).rejects.toThrow("No party with that code");
    const a = await settle(mesh(DOOR, true, make, "aaaa"));
    await expect(settle(mesh(DOOR, true, make, "bbbb"))).rejects.toThrow("taken");
    const more = { a } as Record<string, Wire>;
    for (const n of ["b", "c", "d"]) { more[n] = await settle(mesh(DOOR, false, make, n.repeat(4))); await round(more); }
    await expect(settle(mesh(DOOR, false, make, "eeee"))).rejects.toThrow("full");
  });
});
