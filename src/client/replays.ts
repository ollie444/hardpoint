// Action replays: the moments worth seeing again, found in a round's event log. Each clip starts at the slot (or
// the cull) the moment came out of, so the replay sets the board up exactly as it was and plays the blow in full.

import type { GameEvent, Resolution } from "../engine";

export interface Clip {
  res: Resolution & { seq: number };
  /** The event the replay starts from: the slot or cull the moment belongs to. */
  from: number;
  /** The moment itself: the knockout, or the big hit. */
  key: number;
  kind: "ko" | "hit";
  /** Who the camera watches, and who did it (null when nobody did: a fall, a mine). */
  victim: string;
  attacker: string | null;
  cause: "destroyed" | "ringout" | "hit";
  /** For ordering the highlights: knockouts first, then the heaviest hits. */
  weight: number;
}

/** Where a moment's replay starts: the slot or cull before it, or the first event. */
function startOf(events: GameEvent[], idx: number): number {
  for (let j = idx - 1; j >= 0; j--) if (events[j].t === "slot" || events[j].t === "cull") return j;
  return 0;
}

/** The last pilot to land a blow on `victim` before event `idx`, within the clip. */
function blameFor(events: GameEvent[], from: number, idx: number, victim: string): string | null {
  for (let j = idx; j >= from; j--) {
    const e = events[j];
    if (e.t === "hits") {
      const h = [...e.hits].reverse().find((x) => x.target === victim && x.src && x.src !== victim && x.note !== "miss");
      if (h) return h.src;
    }
  }
  return null;
}

/** Every knockout in a round, one clip each (a double knockout is one clip). */
export function knockouts(res: Resolution & { seq: number }): Clip[] {
  const out: Clip[] = [];
  res.events.forEach((e, idx) => {
    if (e.t !== "elim" || !e.elims.length) return;
    const from = startOf(res.events, idx);
    const victim = e.elims[0].id;
    out.push({ res, from, key: idx, kind: "ko", victim, attacker: blameFor(res.events, from, idx, victim), cause: e.elims[0].cause, weight: 10 + e.elims.length });
  });
  return out;
}

/** The heaviest hits of a round (3 or more damage that got through), one clip each. */
export function bigHits(res: Resolution & { seq: number }): Clip[] {
  const out: Clip[] = [];
  res.events.forEach((e, idx) => {
    if (e.t !== "hits") return;
    const h = e.hits.filter((x) => x.amount >= 3 && !x.braced && x.src !== x.target && !x.note).sort((a, b) => b.amount - a.amount)[0];
    if (!h) return;
    out.push({ res, from: startOf(res.events, idx), key: idx, kind: "hit", victim: h.target, attacker: h.src, cause: "hit", weight: h.amount });
  });
  return out;
}

/** The match's highlight reel: every knockout in order, topped up with the biggest hits when knockouts are few. */
export function highlights(history: (Resolution & { seq: number })[], max = 6): Clip[] {
  const kos = history.flatMap(knockouts);
  const hits = history.flatMap(bigHits).filter((h) => !kos.some((k) => k.res === h.res && k.from === h.from));
  const extra = hits.sort((a, b) => b.weight - a.weight).slice(0, Math.max(0, Math.min(3, max - kos.length)));
  const order = (c: Clip) => c.res.seq * 1000 + c.key;
  // keep the knockouts (the last ones if there are too many), and play everything in match order
  return [...kos.slice(-max), ...extra].sort((a, b) => order(a) - order(b));
}
