import { describe, expect, it } from "vitest";
import { Link, MOST, type Wire } from "./link";

/** Wires that lose, delay and skip texts the way the real ones do. */
function world(loss: number, seed = 1) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647), seen = new Map<string, Map<string, string>>();
  const wire = (me: string): Wire => {
    seen.set(me, new Map());
    return {
      me,
      put(text) { expect(text.length).toBeLessThanOrEqual(MOST); for (const [id, box] of seen) if (id !== me && rand() > loss) box.set(me, text); },
      peers: () => [...seen.get(me)!].map(([id, text]) => ({ id, text })),
      close() { seen.delete(me); for (const box of seen.values()) box.delete(me); },
    };
  };
  return { wire };
}

describe("messages between the pages of a party", () => {
  it("arrive once and in order over wires that drop two in three", () => {
    let now = 0;
    const { wire } = world(0.66), links = ["a", "b", "c"].map((id, i) => Object.assign(new Link(wire(id), () => now), { order: i })), got = links.map(() => new Map<string, number[]>());
    links.forEach((l, i) => (l.heard = (from, m) => got[i].set(from, [...(got[i].get(from) ?? []), m as number])));
    const tick = () => { now += 66; for (const l of links) l.tick({ t: now }); };
    for (let i = 0; i < 20; i++) tick();
    for (let i = 0; i < 300; i++) { for (const l of links) if (i % 2) l.say(i); tick(); }
    for (let i = 0; i < 120; i++) tick();
    const want = Array.from({ length: 150 }, (_, i) => i * 2 + 1);
    for (const g of got) for (const list of g.values()) expect(list).toEqual(want);
    expect(links.map((l) => l.behind)).toEqual([0, 0, 0]);
  });

  it("splits a burst that is too long for one text", () => {
    let now = 0;
    const { wire } = world(0), a = new Link(wire("a"), () => now), b = new Link(wire("b"), () => now), got: string[] = [];
    b.heard = (_, m) => got.push(m as string);
    for (let i = 0; i < 3; i++) (now += 66), a.tick(0), b.tick(0);
    for (let i = 0; i < 12; i++) a.say(`${i}`.padEnd(900, "~"));
    for (let i = 0; i < 30; i++) (now += 66), a.tick(0), b.tick(0);
    expect(got.map((g) => parseInt(g))).toEqual([...Array(12).keys()]);
  });

  it("hands the party to whoever came next when the first page goes", () => {
    let now = 0;
    const { wire } = world(0), wires = ["z", "b", "c"].map(wire), links = wires.map((w, i) => Object.assign(new Link(w, () => now), { order: i })), gone: string[] = [];
    links[1].left = (id) => gone.push(id);
    const tick = () => { now += 66; for (const l of links) l.tick(0); };
    for (let i = 0; i < 4; i++) tick();
    expect(links.map((l) => l.host)).toEqual(["z", "z", "z"]);
    wires[0].close();
    links.shift();
    for (let i = 0; i < 4; i++) tick();
    expect(links.map((l) => l.host)).toEqual(["b", "b"]);
    expect(gone).toEqual(["z"]);
  });

  it("starts a newcomer from now, not from the beginning", () => {
    let now = 0;
    const { wire } = world(0), a = new Link(wire("a"), () => now), b = new Link(wire("b"), () => now), late: unknown[] = [];
    for (let i = 0; i < 9; i++) a.say(`old ${i}`), (now += 66), a.tick(0), b.tick(0);
    const c = new Link(wire("c"), () => now);
    c.heard = (from, m) => from === "a" && late.push(m);
    a.met = (id) => id === "c" && a.say("all of it");
    for (let i = 0; i < 6; i++) (now += 66), a.tick(0), b.tick(0), c.tick(0);
    a.say("new");
    for (let i = 0; i < 6; i++) (now += 66), a.tick(0), b.tick(0), c.tick(0);
    expect(late.slice(-2)).toEqual(["all of it", "new"]);
    expect(late.length).toBeLessThan(4);
  });

  it("shrugs off nonsense", () => {
    const texts = ["", "null", "[]", "[1,2,3]", '[0,"x",1,[["a",9]],[1,2],null]', "{", '[0,"x",-5,[],[],0]', '["0","x",1,[],[],0]'], a = new Link({ me: "a", put() {}, peers: () => texts.map((text, i) => ({ id: `p${i}`, text })), close() {} }), got: unknown[] = [];
    a.heard = (_, m) => got.push(m);
    a.tick(0);
    expect(a.peers.size).toBe(1);
    expect(got).toEqual([1, 2]);
  });
});
