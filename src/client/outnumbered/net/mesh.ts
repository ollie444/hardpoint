// A party of browsers joined straight to each other, each to every other, so that it goes on whoever leaves. One of them
// also minds the door: a well-known address made from the party's code, where newcomers are told who is here. If that one
// goes, another takes the door. Where two networks cannot reach each other, whoever can reach both passes it on.

import type { Wire } from "./link";

/** As much of a PeerJS connection as is used here. */
export interface Line { readonly peer: string; readonly open: boolean; send(data: unknown): unknown; close(): void; on(event: string, fn: (x: never) => void): unknown }
/** As much of a PeerJS peer as is used here. */
export interface End { readonly destroyed: boolean; readonly disconnected: boolean; on(event: string, fn: (x: never) => void): unknown; connect(id: string, options: object): Line | undefined; reconnect(): void; destroy(): void }

/** Silent this long, a page has gone. */
const GONE = 5000;
/** A line that closed may only have been a hiccup: how long somebody else has to pass their word on. */
const GRACE = 1500;
const PAGES = 4;
const isId = (x: unknown): x is string => typeof x === "string" && /^[a-z0-9]{4,12}$/.test(x);
const idsOf = (x: unknown): string[] => (Array.isArray(x) ? x.filter(isId).slice(0, 8) : []);

/** Begin a party at an address, or join the one that is there. */
export async function mesh(door: string, begin: boolean, make: (id: string) => End, me: string, now: () => number = () => performance.now()): Promise<Wire> {
  const own = `${door}-`, lines = new Map<string, Line>(), knows = new Map<string, string[]>();
  const texts = new Map<string, { n: number; text: string; at: number }>(), lost = new Map<string, number>(), strangers = new Map<string, { next: number; tries: number }>();
  let n = 0, mine = "", keeper = "", kept = now(), minded: End | null = null, claiming = false, over = false, again = 0;
  const self = make(own + me);

  const word = () => [me, n, mine, [...lines.keys()], minded ? 1 : 0];
  const give = (l: Line, data: unknown) => { if (l.open) try { l.send(data); } catch { /* closing */ } };
  const take = (id: string, k: number, text: string) => {
    if (id === me || k <= (texts.get(id)?.n ?? lost.get(id) ?? -1) || (!texts.has(id) && texts.size >= 8)) return;
    texts.set(id, { n: k, text, at: now() });
  };
  const hear = (from: string, data: unknown) => {
    if (!Array.isArray(data)) return;
    const [id, k, text, direct, holds] = data as unknown[];
    if (!isId(id) || typeof k !== "number" || !Number.isFinite(k) || typeof text !== "string" || text.length > 6000) return;
    if (id === from) {
      const theirs = idsOf(direct);
      knows.set(from, theirs);
      if (holds) (keeper = from), (kept = now());
      for (const other of theirs) if (other !== me && !lines.has(other) && !strangers.has(other)) strangers.set(other, { next: now() + (me < other ? 0 : 3000), tries: 0 });
      for (const [to, l] of lines) if (to !== from && knows.has(to) && !knows.get(to)!.includes(from)) give(l, [id, k, text, [], 0]);
    }
    take(id, k, text);
  };
  /** Mind a line, whichever end called. */
  const tend = (l: Line | undefined) => {
    const id = l?.peer.startsWith(own) ? l.peer.slice(own.length) : "";
    if (!l || !isId(id) || id === me) return;
    l.on("open", () => {
      if (over || (!lines.has(id) && lines.size >= PAGES + 1)) return l.close();
      lines.set(id, l);
      strangers.delete(id);
      if (mine) give(l, word());
      joined();
    });
    l.on("data", (d: never) => { if (lines.get(id) === l || !lines.has(id)) hear(id, d); });
    l.on("close", () => {
      if (lines.get(id) !== l) return;
      lines.delete(id);
      knows.delete(id);
      if (keeper === id) (keeper = ""), (kept = -Infinity);
      const t = texts.get(id);
      if (t) t.at = Math.min(t.at, now() - GONE + GRACE);
    });
    l.on("error", () => {});
  };
  const call = (id: string) => { if (!over && id !== me && !lines.has(id)) tend(self.connect(own + id, { serialization: "json", reliable: false })); };

  /** Take the door. Says whether it was free. */
  const mind = () => new Promise<boolean>((done, fail) => {
    claiming = true;
    const d = make(door), end = (won: boolean) => { claiming = false; kept = now(); if (!won || over) d.destroy(); done(won); };
    d.on("open", () => { if (!minded && !over) (minded = d), end(true); });
    d.on("connection", ((l: Line) => l.on("open", () => { l.send(["who", lines.size + 1 >= PAGES ? [] : [me, ...lines.keys()]]); setTimeout(() => l.close(), 3000); })) as (x: never) => void);
    d.on("error", ((e: { type?: string }) => { if (minded === d) return; if (e.type === "unavailable-id") end(false); else { claiming = false; kept = now(); d.destroy(); fail(new Error("The introduction service can't be reached")); } }) as (x: never) => void);
  });

  let joined: () => void = () => {};
  self.on("connection", ((l: Line) => tend(l)) as (x: never) => void);
  const close = () => { over = true; clearInterval(beat); globalThis.removeEventListener?.("pagehide", close); self.destroy(); minded?.destroy(); };
  const beat = setInterval(() => {
    const t = now();
    for (const [id, s] of strangers) if (t >= s.next && s.tries < 5) (s.tries++), (s.next = t + 6000), call(id);
    if (t > again) for (const e of [self, minded]) if (e?.disconnected && !e.destroyed) (again = t + 4000), e.reconnect();
    // Nobody has the door: whoever is first by name takes it, of those still heard from. A line can stay up long after
    // the page at its other end has gone.
    if (!minded && !claiming && lines.size && t - kept > 4000 && [...lines.keys()].every((id) => me < id || t - (texts.get(id)?.at ?? -Infinity) > 4000)) void mind().catch(() => {});
  }, 500);
  globalThis.addEventListener?.("pagehide", close);

  try {
    await new Promise<void>((done, fail) => {
      const late = setTimeout(() => fail(new Error("Nobody answered. Check the code, or ask for a new link")), 20_000), stop = (e?: Error) => { clearTimeout(late); e ? fail(e) : done(); };
      let asked = false;
      const knock = () => {
        const l = over ? undefined : self.connect(door, { serialization: "json", reliable: true });
        l?.on("data", ((d: unknown) => {
          if (!Array.isArray(d) || d[0] !== "who") return;
          const here = idsOf(d[1]);
          if (!here.length) return stop(new Error("That party is full"));
          here.forEach(call);
        }) as (x: never) => void);
        l?.on("error", () => {});
      };
      joined = () => { if (!begin) stop(); };
      self.on("open", () => { if (asked) return; asked = true; if (begin) mind().then((won) => stop(won ? undefined : new Error("That code is taken. Try again")), stop); else knock(); });
      self.on("error", ((e: { type?: string; message?: string }) => {
        // The service holds a knock for some seconds before it says this, long enough for somebody to take the door.
        if (e.type === "peer-unavailable") { if (e.message?.endsWith(door)) stop(new Error("No party with that code")); }
        else if (!asked) stop(new Error("The introduction service can't be reached"));
      }) as (x: never) => void);
    });
  } catch (e) { close(); throw e; }

  return {
    me,
    put(text) { mine = text; n++; const w = word(); for (const l of lines.values()) give(l, w); },
    peers() {
      const t = now();
      for (const [id, x] of texts) if (t - x.at > GONE) lost.set(id, x.n), texts.delete(id);
      return [...texts].map(([id, x]) => ({ id, text: x.text }));
    },
    close,
  };
}
