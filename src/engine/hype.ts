// Hype: what the crowd pays for. Landing a card on a rival scores, landing it on a rival that moved scores more, and
// a knockout scores most. The resolver hands the points out as they happen (see `cheer` and `eliminate`), they add up
// on each mech over the match, and career fights turn them into extra fame and credits.

import type { HypeAward, HypeTally, Mech } from "./types";

/** Points for a card that lands on a rival. Being blocked by a Shield Wall or dodged doesn't count. */
export const HYPE_HIT = 10;
/** Extra when the rival had moved itself off the plate it started the round on: you guessed where it would be. */
export const HYPE_READ = 15;
/** Points for a knockout, to everyone who last got to the rival this round. */
export const HYPE_KO = 40;
/** Extra when the knockout is a ring-out. */
export const HYPE_RINGOUT = 10;

export const freshHype = (): HypeTally => ({ points: 0, hits: 0, reads: 0, kos: 0, ringouts: 0 });

export const hypeValue = (kind: HypeAward["kind"]): number =>
  kind === "hit" ? HYPE_HIT : kind === "read" ? HYPE_HIT + HYPE_READ : kind === "ko" ? HYPE_KO : HYPE_KO + HYPE_RINGOUT;

/** A match's hype, line by line: what earned it and the points it made. The lines add up to the total. */
export function hypeLines(h: HypeTally): { label: string; n: number; points: number }[] {
  return [
    { label: h.hits === 1 ? "HIT" : "HITS", n: h.hits, points: h.hits * HYPE_HIT },
    { label: h.reads === 1 ? "READ" : "READS", n: h.reads, points: h.reads * HYPE_READ },
    { label: h.kos === 1 ? "KO" : "KOS", n: h.kos, points: h.kos * HYPE_KO },
    { label: h.ringouts === 1 ? "RING-OUT" : "RING-OUTS", n: h.ringouts, points: h.ringouts * HYPE_RINGOUT },
  ].filter((l) => l.n > 0);
}

/** Scores one award on the mech that earned it. A read is also a hit, and a ring-out is also a knockout. */
export function scoreHype(m: Mech, kind: HypeAward["kind"], on: string): HypeAward {
  const h = (m.hype ??= freshHype());
  const n = hypeValue(kind);
  h.points += n;
  if (kind === "hit" || kind === "read") h.hits++;
  else h.kos++;
  if (kind === "read") h.reads++;
  if (kind === "ringout") h.ringouts++;
  return { id: m.id, kind, on, n };
}
