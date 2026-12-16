// What the announcer says during a match. The big centred title cards say only what happened ("RING OUT"); the
// colour comes from him, in a speech box by his portrait in the corner. His lines are in story/script.txt ("call"
// blocks); this decides which moments he reacts to and which matter most.
//
// {name} is the pilot the moment is about, {other} the one who did it.

import { CALLS } from "../story/script";

export type CallKind =
  | "start"
  | "bigHit"
  | "lastLegs"
  | "guarded"
  | "miss"
  | "parry"
  | "selfHit"
  | "bump"
  | "mine"
  | "pillar"
  | "read"
  | "flag"
  | "cull"
  | "recal"
  | "ringout"
  | "destroyed"
  | "double"
  | "replay"
  | "ringoutReplay"
  | "highlights"
  | "win"
  | "decision"
  | "draw";

/** How much a moment matters: a bigger one talks over a smaller one. */
export const PRIORITY: Record<CallKind, number> = {
  start: 2,
  bigHit: 2,
  lastLegs: 3,
  guarded: 1,
  miss: 1,
  parry: 2,
  selfHit: 2,
  bump: 1,
  mine: 2,
  pillar: 1,
  read: 1,
  flag: 1,
  cull: 1,
  recal: 1,
  ringout: 4,
  destroyed: 4,
  double: 4,
  replay: 5,
  ringoutReplay: 5,
  highlights: 5,
  win: 6,
  decision: 6,
  draw: 6,
};

/** The hyped portrait for these. */
const HYPE = new Set<CallKind>(["bigHit", "lastLegs", "parry", "mine", "ringout", "destroyed", "double", "replay", "ringoutReplay", "win"]);

/** Every moment the announcer reacts to (script.txt has a "call" block of lines for each). */
export const CALL_KINDS = Object.keys(PRIORITY) as CallKind[];

const turn = new Map<CallKind, number>();

/** The next line for a moment (they take turns), filled in, in capitals, with its mood. */
export function callLine(kind: CallKind, vars: { name?: string; other?: string } = {}): { text: string; mood: "" | "hype"; pri: number } {
  const pool = CALLS[kind]?.length ? CALLS[kind] : ["..."];
  const k = turn.get(kind) ?? Math.floor(Math.random() * pool.length);
  turn.set(kind, k + 1);
  const text = pool[k % pool.length].replace(/\{(\w+)\}/g, (_, v: string) => (vars as Record<string, string | undefined>)[v] ?? "SOMEONE");
  return { text: text.toUpperCase(), mood: HYPE.has(kind) ? "hype" : "", pri: PRIORITY[kind] };
}
