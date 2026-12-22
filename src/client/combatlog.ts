// What happened in a round, in plain words: who hit whom with what, crashes, falls, and who gets the credit for a
// knockout. Worked out from the event log, for the LOG panel, the "what hit you" lines after a round and the results.

import { CARDS, dropPhrase, isInstant, isRecal, LURCH, type GameEvent, type Hit, type Resolution } from "../engine";

export interface LogLine {
  /** The action it happened in (0, 1, or 2 for a frame's extra one), or -1 for the end of the round. */
  slot: number;
  text: string;
  /** "order": what a pilot played. "hurt": someone lost Structure. "ko": someone is out. "note": the rest. */
  kind: "order" | "hurt" | "ko" | "note";
  /** Who it's about: the one it happened to first, then who did it. */
  who: string[];
  /** Structure the first of `who` lost. */
  loss?: number;
}

type Name = (id: string) => string;

/** What dealt a hit that isn't a card. */
const SOURCES: Record<string, string> = { retaliation: "SPIKES", riposte: "RIPOSTE", martyr: "MARTYR ENGINE" };
const cardName = (id: string): string => SOURCES[id] ?? CARDS[id]?.name ?? id.toUpperCase();
/** "VOLT'S", or "YOUR" when it's the player ("YOU"). */
const own = (n: string): string => (n === "YOU" ? "YOUR" : `${n}'S`);
const and = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} AND ${xs[xs.length - 1]}`);

function hitLine(h: Hit, slot: number, name: Name): LogLine {
  const t = name(h.target), s = name(h.src), card = cardName(h.move);
  const who = [h.target, h.src];
  if (h.note === "self" || h.src === h.target) return { slot, text: `${own(t)} OWN ${card}: -${h.amount}`, kind: "hurt", who: [h.target], loss: h.amount };
  if (h.note === "miss") return { slot, text: `${own(s)} ${card} MISSED ${t}`, kind: "note", who };
  if (h.note === "effect") return { slot, text: `${own(s)} ${card} CAUGHT ${t}`, kind: "note", who };
  if (h.amount <= 0) return { slot, text: `${t} BLOCKED ${own(s)} ${card}`, kind: "note", who };
  return { slot, text: `${own(s)} ${card} HIT ${t}: -${h.amount}`, kind: "hurt", who, loss: h.amount };
}

/** Who gets the credit for each knockout of an "elim" event: the hype awards that follow it. */
export function koCredit(events: GameEvent[], idx: number): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const next = events[idx + 1];
  if (next?.t === "hype") for (const a of next.awards) if (a.kind === "ko" || a.kind === "ringout") out.set(a.on, [...(out.get(a.on) ?? []), a.id]);
  return out;
}

export function roundLog(res: Resolution, name: Name): LogLine[] {
  const out: LogLine[] = [];
  const ev = res.events;
  let slot = -1;
  let struck: { id: string; card: string; slot: number }[] = [];
  const whiffs = () => {
    for (const s of struck) out.push({ slot: s.slot, text: `${own(name(s.id))} ${cardName(s.card)} HIT NOBODY`, kind: "note", who: [s.id] });
    struck = [];
  };
  ev.forEach((e, i) => {
    if (e.t !== "hits" && e.t !== "strikes" && e.t !== "hype" && e.t !== "status" && e.t !== "terrain") whiffs();
    switch (e.t) {
      case "slot":
        slot = e.slot;
        for (const [id, plan] of Object.entries(res.plans)) {
          const a = plan[e.slot];
          if (!a || a.kind === "wind" || isInstant(a.kind)) continue;
          if (isRecal(a)) {
            if (e.slot === 0) out.push({ slot, text: `${name(id)}: RECALIBRATE`, kind: "order", who: [id] });
          } else if (a.kind !== "idle") out.push({ slot, text: `${name(id)}: ${a.kind === LURCH ? "LURCH" : cardName(a.kind)}`, kind: "order", who: [id] });
        }
        break;
      case "strikes":
        whiffs();
        // (a MINE only lies there, and a move that strikes says its piece as a move)
        struck = e.strikes.filter((s) => CARDS[s.move]?.phase === "strike" && s.move !== "mine").map((s) => ({ id: s.id, card: s.move, slot }));
        break;
      case "hits":
        for (const h of e.hits) {
          struck = struck.filter((s) => !(s.id === h.src && s.card === h.move && h.note !== "self"));
          out.push(hitLine(h, slot, name));
        }
        break;
      case "move":
        for (const b of e.blocked) if (ev[i + 1]?.t !== "bump") out.push({ slot, text: `${own(name(b.id))} MOVE WAS BLOCKED`, kind: "note", who: [b.id] });
        break;
      case "bump":
        for (const b of e.bumps) {
          const loss = (id: string) => e.damage.find((d) => d.id === id)?.amount ?? 0;
          const names = b.ids.map(name);
          if (b.ids.length === 1) out.push({ slot, text: `${names[0]} CRASHED: -${loss(b.ids[0])}`, kind: "hurt", who: b.ids, loss: loss(b.ids[0]) });
          // one line for each mech, so everyone's own losses read the same way
          else for (const id of b.ids) out.push({ slot, text: `${name(id)} CRASHED INTO ${and(b.ids.filter((o) => o !== id).map(name))}: -${loss(id)}`, kind: "hurt", who: [id, ...b.ids.filter((o) => o !== id)], loss: loss(id) });
        }
        break;
      case "mine":
        out.push({ slot, text: `${name(e.id)} HIT A MINE: -${e.amount}`, kind: "hurt", who: [e.id], loss: e.amount });
        break;
      case "status":
        for (const n of e.notes) {
          if (n.kind === "cancel" || n.kind === "malfunction") out.push({ slot, text: `${own(name(n.id))} ${n.card ? cardName(n.card) : "ACTION"} ${n.kind === "cancel" ? "WAS CANCELLED" : "MALFUNCTIONED"}`, kind: "note", who: [n.id] });
          if (n.kind === "jammed") out.push({ slot, text: `${own(name(n.id))} ${n.card ? cardName(n.card) : "ACTION"} WAS JAMMED`, kind: "note", who: [n.id] });
        }
        break;
      case "cull":
        slot = -1;
        out.push({ slot, text: dropPhrase(e.tiles), kind: "note", who: [] });
        break;
      case "elim": {
        const credit = koCredit(ev, i);
        for (const x of e.elims) {
          const by = credit.get(x.id) ?? [];
          const what = x.cause === "ringout" ? "RINGED OUT" : "KNOCKED OUT";
          const alone = x.cause === "ringout" ? "WENT DOWN WITH THE PLATE" : "WENT DOWN";
          out.push({ slot, text: by.length ? `${and(by.map(name))} ${what} ${name(x.id)}` : `${name(x.id)} ${alone}`, kind: "ko", who: [x.id, ...by] });
        }
        break;
      }
      case "draw":
        for (const d of e.draws) if (d.kind === "pass") out.push({ slot: -1, text: `${name(d.id)} RECALIBRATED:${d.repaired ? ` +${d.repaired} STRUCTURE,` : ""} DREW ${d.n}`, kind: "note", who: [d.id] });
        break;
      default:
        break;
    }
  });
  whiffs();
  return out;
}

/** What cost this pilot Structure (or the match) in a round: the lines worth reading while planning the next one. */
export const hurtsOf = (log: LogLine[], id: string): LogLine[] => log.filter((l) => l.who[0] === id && ((l.kind === "hurt" && !!l.loss) || l.kind === "ko"));

/** How this pilot went out, or null if they never did. */
export function howOut(history: Resolution[], id: string, name: Name): string | null {
  for (const res of [...history].reverse()) {
    const log = roundLog(res, name);
    const ko = log.find((l) => l.kind === "ko" && l.who[0] === id);
    if (!ko) continue;
    const last = [...log.slice(0, log.indexOf(ko))].reverse().find((l) => l.kind === "hurt" && l.who[0] === id && l.slot === ko.slot);
    return `ROUND ${res.before.round}. ${last ? `${last.text}. ` : ""}${ko.text}`;
  }
  return null;
}
