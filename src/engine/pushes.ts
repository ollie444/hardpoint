// Where an attack's PUSH would send whoever is on the plates it hits, as the board stands: along the line, off the
// edge, or into something. The board draws it while you aim. The resolver still decides (everyone moves at once).

import { eq, key, step, type Hex } from "./hex";
import { CARDS } from "./carddefs";
import { canBePushed, pushCut, railsUp } from "./resolve";
import { boardOf, footprint, playedCard, standable, type AimCtx } from "./targets";
import type { Action, MatchState, Mech } from "./types";

export interface PushPath {
  /** The mech standing there now, or null: what would happen to one that walks into it. */
  id: string | null;
  from: Hex;
  dir: number;
  /** Plates it slides over, in order. */
  path: Hex[];
  /** It stops standing, goes over the edge, or runs into a wall or another mech (1 damage to each mech in the crash). */
  end: "stands" | "falls" | "crash";
  /** The plate (or the drop) it ends on, or crashes into. */
  at: Hex;
  /** It would have gone over the edge, but it's round 1 and the rails are up. */
  railed?: boolean;
}

export function pushPaths(s: MatchState, me: Mech, a: Action, from: Hex, ctx: AimCtx = {}): PushPath[] {
  const b = boardOf(s);
  // you'll be standing where you strike from, not where you are now
  const mechAt = (h: Hex): Mech | undefined => (eq(h, from) ? me : s.mechs.find((m) => m.alive && m.id !== me.id && eq(m.pos, h)));
  const card = playedCard(a);
  const def = CARDS[card];
  if (!def) return [];
  const on = (id: string): number => (me.st.off.includes(id) ? 0 : me.kit?.passives[id] ?? 0);
  const more = def.tags.includes("melee") && on("hydraulics") ? 1 : 0;
  let shoves = footprint(b, me, a, from, ctx).flatMap((ar) => (ar.shove ? [{ at: ar.at, dir: ar.shove.dir, n: ar.shove.n + more }] : []));
  // BARGE and RECKLESS RAM push the first mech they reach
  if ((card === "bulldoze" || card === "ram") && a.dir !== undefined)
    for (let i = 1; i <= (a.dist ?? 0); i++) {
      const at = step(from, a.dir, i);
      if (!standable(b, at)) break;
      if (!mechAt(at)) continue;
      shoves = [{ at, dir: a.dir, n: 1 }];
      break;
    }
  const out: PushPath[] = [];
  for (const sh of shoves) {
    if (!b.exists(sh.at)) continue;
    const who = mechAt(sh.at);
    if (who && (who.id === me.id || !canBePushed(s, who))) continue;
    const boots = who ? (who.st.off.includes("magboots") ? 0 : who.kit?.passives.magboots ?? 0) > 0 : false;
    const p: PushPath = { id: who?.id ?? null, from: sh.at, dir: sh.dir, path: [], end: "stands", at: sh.at };
    const n = who ? sh.n - pushCut(s, who) : sh.n;
    for (let i = 0; i < n; i++) {
      const next = step(p.at, sh.dir);
      if (!b.exists(next)) {
        if (railsUp(s)) p.railed = true;
        else if (!boots) (p.end = "falls"), (p.at = next), p.path.push(next);
        break;
      }
      const hit = mechAt(next);
      if (!standable(b, next) || (hit && hit.id !== who?.id)) {
        p.end = "crash";
        break;
      }
      p.at = next;
      p.path.push(next);
    }
    out.push(p);
  }
  return out;
}

/** Will this plate be gone by the end of the round? */
export const dropsNow = (s: MatchState, h: Hex): boolean => s.flagged.some((f) => key(f) === key(h));
