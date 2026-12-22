// Action replays: the moments worth seeing again, found in a round's event log. A clip is just the action that did
// it: the strike that landed (from the shot leaving the barrel), the shove or crash that put a mech over the edge,
// the dash into a mine, the floor falling away. The replay sets the board up exactly as it was just before, then
// plays that action and the knockout.

import type { GameEvent, Resolution } from "../engine";

export interface Clip {
  res: Resolution & { seq: number };
  /** The event the replay starts from: the start of the action that caused the moment. */
  from: number;
  /** The slot (or cull) the moment belongs to, to tell moments apart. */
  slot: number;
  /** The moment itself: the knockout, or the big hit. */
  key: number;
  kind: "ko" | "hit";
  /** Who the camera watches, and who did it (null when nobody did: a fall, a mine). */
  victim: string;
  /** Everyone the moment happened to: more than one for a double knockout. */
  victims: string[];
  attacker: string | null;
  cause: "destroyed" | "ringout" | "hit";
  /** For ordering the highlights: knockouts first, then the heaviest hits. */
  weight: number;
}

/** The slot or cull a moment belongs to: the one before it, or the first event. */
function slotOf(events: GameEvent[], idx: number): number {
  for (let j = idx - 1; j >= 0; j--) if (events[j].t === "slot" || events[j].t === "cull") return j;
  return 0;
}

/** Does this event do something to one of these mechs (hit, shove, crash, move, drop it)? */
function touches(e: GameEvent, ids: ReadonlySet<string>): boolean {
  switch (e.t) {
    case "hits":
      return e.hits.some((h) => ids.has(h.target) && h.note !== "miss");
    case "push":
      return e.fell.some((m) => ids.has(m.id)) || e.moves.some((m) => ids.has(m.id));
    case "bump":
      return e.bumps.some((b) => b.ids.some((id) => ids.has(id)));
    case "mine":
      return ids.has(e.id);
    case "move":
      return e.moves.some((m) => ids.has(m.id)) || e.blocked.some((b) => ids.has(b.id));
    case "cull":
      return e.fell.some((id) => ids.has(id));
    default:
      return false;
  }
}

/** Events that carry a movement on: a dash's later steps, the crashes and shoves and mines along the way. */
const MOVING = new Set<GameEvent["t"]>(["move", "bump", "push", "hits", "mine", "status", "hype"]);

/**
 * Where the replay of a moment at event `idx` starts: the action that did it. A strike's replay starts as the shots
 * fly (its "strikes" event); a crash, a fall or a mine starts at the first step of the movement that led there; a
 * cull is the cull. Never before the moment's own slot.
 */
export function actionStart(events: GameEvent[], idx: number, ids: ReadonlySet<string>): number {
  const slot = slotOf(events, idx);
  if (events[slot]?.t === "cull") return slot;
  let cause = -1;
  for (let j = idx - 1; j > slot; j--)
    if (touches(events[j], ids)) {
      cause = j;
      break;
    }
  if (cause < 0) return slot;
  // the strike phase: back to the volley that started it
  for (let j = cause; j > slot; j--) {
    const t = events[j].t;
    if (t === "strikes") return j;
    if (t === "move" || t === "guard" || t === "slot") break;
  }
  // the move phase: back to the first step of the movement
  let j = cause;
  while (j - 1 > slot && MOVING.has(events[j - 1].t)) j--;
  return j;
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
    const slot = slotOf(res.events, idx);
    const from = actionStart(res.events, idx, new Set(e.elims.map((x) => x.id)));
    const victim = e.elims[0].id;
    out.push({ res, from, slot, key: idx, kind: "ko", victim, victims: e.elims.map((x) => x.id), attacker: blameFor(res.events, slot, idx, victim), cause: e.elims[0].cause, weight: 10 + e.elims.length });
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
    out.push({ res, from: actionStart(res.events, idx + 1, new Set([h.target])), slot: slotOf(res.events, idx), key: idx, kind: "hit", victim: h.target, victims: [h.target], attacker: h.src, cause: "hit", weight: h.amount });
  });
  return out;
}

/** The match's highlight reel: every knockout in order, topped up with the biggest hits when knockouts are few. */
export function highlights(history: (Resolution & { seq: number })[], max = 6): Clip[] {
  const kos = history.flatMap(knockouts);
  const hits = history.flatMap(bigHits).filter((h) => !kos.some((k) => k.res === h.res && k.slot === h.slot));
  const extra = hits.sort((a, b) => b.weight - a.weight).slice(0, Math.max(0, Math.min(3, max - kos.length)));
  const order = (c: Clip) => c.res.seq * 1000 + c.key;
  // keep the knockouts (the last ones if there are too many), and play everything in match order
  return [...kos.slice(-max), ...extra].sort((a, b) => order(a) - order(b));
}
