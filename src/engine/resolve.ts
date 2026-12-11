// The simultaneous resolver. Given every pilot's two-slot plan, it plays the round out and returns the new state
// plus an ordered event log for the client to animate. Nothing here depends on player order, so the same plans
// always give the same result.

import { type Hex, key, eq, step, ring, ringOf, roughDir, dirIndex } from "./hex";
import { MOVES, BUMP_DAMAGE, CLASSIC_MISSILES, IDLE, isLegal, plannedEnd, strikeTiles, type Exists } from "./moves";
import { HAND_SIZE, cloneDeck, discardHand, drawCards, handCounts, redactDeck } from "./cards";
import type {
  Action,
  Blocked,
  Bump,
  DamageNote,
  GameEvent,
  Hit,
  MatchState,
  Mech,
  MoveStep,
  Plan,
  Resolution,
  Strike,
} from "./types";

/** The first round whose end flags the outer ring. With 1, ring R drops at the end of round 2. */
export const FIRST_FLAG_ROUND = 1;
/** The arena never shrinks past this ring: the centre plus ring 1 is 7 plates. */
export const MIN_RING = 1;
/** The ring just outside the minimum drops in two alternating halves over two rounds. */
export const STAGGER_RING = MIN_RING + 1;
/** If nobody has won by the end of this round, the match goes to a decision on Structure. */
export const MAX_ROUNDS = 15;

export function existsIn(s: MatchState): Exists {
  if (!s.holes.length) return (h: Hex) => ringOf(h) <= s.maxRing;
  const holes = new Set(s.holes.map(key));
  return (h: Hex) => ringOf(h) <= s.maxRing && !holes.has(key(h));
}

/** The plates the cull flags next, or null once the arena is at its minimum. */
export function nextCull(s: MatchState): { ring: number; tiles: Hex[] } | null {
  const n = s.maxRing;
  if (n <= MIN_RING) return null;
  if (n > STAGGER_RING) return { ring: n, tiles: ring(n) };
  // the last ring that can fall: every other plate first, then the rest
  const holes = new Set(s.holes.map(key));
  const all = ring(n);
  const left = all.filter((h) => !holes.has(key(h)));
  const tiles = left.length === all.length ? all.filter((_, i) => i % 2 === 0) : left;
  return tiles.length ? { ring: n, tiles } : null;
}

/** Remove plates from the arena, folding a fully dropped outer ring back into maxRing. */
function dropTiles(s: MatchState, tiles: Hex[]): void {
  s.holes = [...s.holes, ...tiles.map((h) => ({ ...h }))];
  const ex = existsIn(s);
  while (s.maxRing > 0 && ring(s.maxRing).every((h) => !ex(h))) {
    const gone = s.maxRing;
    s.maxRing--;
    s.holes = s.holes.filter((h) => ringOf(h) !== gone);
  }
}

export function cloneState(s: MatchState): MatchState {
  return {
    ...s,
    mechs: s.mechs.map((m) => ({ ...m, pos: { ...m.pos }, cards: m.cards && cloneDeck(m.cards), played: [...m.played] })),
  };
}

/** The match as `viewer` may see it: draw piles are face down, and only the viewer's own hand is face up. */
export function redactState(s: MatchState, viewer: string): MatchState {
  return {
    ...s,
    mechs: s.mechs.map((m) => ({
      ...m,
      pos: { ...m.pos },
      cards: m.cards && redactDeck(m.cards, m.id === viewer),
      played: [...m.played],
    })),
  };
}

export function redactResolution(r: Resolution, viewer: string): Resolution {
  return { ...r, before: redactState(r.before, viewer), after: redactState(r.after, viewer) };
}

/** Copies only the fields an action may have, so junk from the network never reaches the resolver. */
export function normalizeAction(a: unknown): Action {
  const x = a as Record<string, unknown> | null;
  if (!x || typeof x !== "object") return IDLE;
  switch (x.kind) {
    case "dash":
      return { kind: "dash", dir: Number(x.dir), dist: Number(x.dist) };
    case "swipe":
      return { kind: "swipe", dir: Number(x.dir) };
    case "missile": {
      const t = x.target as Record<string, unknown> | undefined;
      return { kind: "missile", target: { q: Number(t?.q), r: Number(t?.r) } };
    }
    case "brace":
      return { kind: "brace" };
    default:
      return IDLE;
  }
}

/**
 * Replaces illegal actions with PASS. Slot 2 is checked from slot 1's planned end, as the planner saw it, and every
 * card played must be in the pilot's hand (two copies to play it twice). Classic allows one missile a round.
 */
export function sanitizePlan(s: MatchState, mech: Mech, plan: unknown): Plan {
  const ex = existsIn(s);
  const raw = Array.isArray(plan) ? plan : [];
  const hand = mech.cards ? handCounts(mech.cards.hand) : null;
  let missiles = s.mode === "classic" ? CLASSIC_MISSILES : Infinity;
  const take = (a: Action): boolean => {
    if (a.kind === "missile" && missiles-- <= 0) return false;
    if (a.kind === "idle" || !hand) return true;
    const n = hand.get(a.kind) ?? 0;
    if (n <= 0) return false;
    hand.set(a.kind, n - 1);
    return true;
  };
  const a1 = normalizeAction(raw[0]);
  const p1 = isLegal(mech.pos, a1, ex) && take(a1) ? a1 : IDLE;
  const mid = plannedEnd(mech.pos, p1, ex);
  const a2 = normalizeAction(raw[1]);
  const p2 = isLegal(mid, a2, ex) && take(a2) ? a2 : IDLE;
  return [p1, p2];
}

interface Intent {
  id: string;
  to: Hex;
}

interface StepResult {
  moved: MoveStep[];
  fell: MoveStep[];
  blocked: Blocked[];
  bumps: Bump[];
}

/**
 * Moves every intent one plate at once. Rules:
 * - two or more mechs entering the same plate all stop and bump;
 * - two mechs swapping plates head-on both stop and bump;
 * - a mech entering a plate whose mech is not leaving stops, and both bump;
 * - entering a plate another mech leaves this tick is fine (chains and rotations move together);
 * - with allowFall, a mech sent onto a missing plate falls.
 */
function runStep(s: MatchState, intents: Intent[], allowFall: boolean): StepResult {
  const ex = existsIn(s);
  const byId = new Map(s.mechs.map((m) => [m.id, m]));
  const occ = new Map<string, string>();
  for (const m of s.mechs) if (m.alive) occ.set(key(m.pos), m.id);
  const to = new Map(intents.map((i) => [i.id, i.to]));
  const blocked = new Set<string>();
  const falling = new Set<string>();
  const bumps: Bump[] = [];

  for (const i of intents) {
    if (!ex(i.to)) (allowFall ? falling : blocked).add(i.id);
  }
  const live = () => intents.filter((i) => !blocked.has(i.id) && !falling.has(i.id));

  // several mechs into one plate
  const groups = new Map<string, string[]>();
  for (const i of live()) {
    const k = key(i.to);
    groups.set(k, [...(groups.get(k) ?? []), i.id]);
  }
  for (const [, ids] of groups)
    if (ids.length > 1) {
      ids.forEach((id) => blocked.add(id));
      bumps.push({ ids: [...ids].sort(), at: to.get(ids[0])! });
    }

  // head-on swaps
  const cur = live();
  for (let a = 0; a < cur.length; a++)
    for (let b = a + 1; b < cur.length; b++) {
      const A = cur[a], B = cur[b];
      if (blocked.has(A.id) || blocked.has(B.id)) continue;
      if (eq(A.to, byId.get(B.id)!.pos) && eq(B.to, byId.get(A.id)!.pos)) {
        blocked.add(A.id);
        blocked.add(B.id);
        bumps.push({ ids: [A.id, B.id].sort(), at: A.to });
      }
    }

  // into a plate whose mech stays put (repeat: a blocked mech can block the one behind it)
  for (let changed = true; changed; ) {
    changed = false;
    for (const i of live()) {
      const occupant = occ.get(key(i.to));
      if (!occupant || occupant === i.id) continue;
      const leaving = to.has(occupant) && !blocked.has(occupant);
      if (!leaving) {
        blocked.add(i.id);
        bumps.push({ ids: [i.id, occupant], at: i.to });
        changed = true;
      }
    }
  }

  const moved: MoveStep[] = [], fell: MoveStep[] = [], blockedOut: Blocked[] = [];
  for (const i of intents) {
    const m = byId.get(i.id)!;
    const from = { ...m.pos };
    if (blocked.has(i.id)) blockedOut.push({ id: i.id, from, toward: i.to });
    else if (falling.has(i.id)) fell.push({ id: i.id, from, to: i.to });
    else moved.push({ id: i.id, from, to: i.to });
  }
  for (const mv of [...moved, ...fell]) byId.get(mv.id)!.pos = { ...mv.to };
  return { moved, fell, blocked: blockedOut, bumps };
}

function applyBumps(s: MatchState, bumps: Bump[], braced: Set<string>): DamageNote[] {
  const byId = new Map(s.mechs.map((m) => [m.id, m]));
  const total = new Map<string, number>();
  for (const b of bumps)
    for (const id of b.ids) {
      const amount = Math.max(0, BUMP_DAMAGE - (braced.has(id) ? 1 : 0));
      total.set(id, (total.get(id) ?? 0) + amount);
    }
  const notes: DamageNote[] = [];
  for (const [id, amount] of total) {
    const m = byId.get(id)!;
    m.hp = Math.max(0, m.hp - amount);
    notes.push({ id, amount, hp: m.hp, braced: braced.has(id) });
  }
  return notes;
}

const hpMap = (s: MatchState) => new Map(s.mechs.map((m) => [m.id, m.hp]));

/** Removes wrecks and fallen mechs, logs it, and settles the match if one mech or none is left. */
function eliminate(s: MatchState, events: GameEvent[], hpBefore: Map<string, number>, fell: MoveStep[] = []): void {
  const fellIds = new Set(fell.map((f) => f.id));
  const elims: { id: string; cause: "destroyed" | "ringout"; at: Hex }[] = [];
  for (const m of s.mechs) {
    if (!m.alive) continue;
    if (fellIds.has(m.id)) elims.push({ id: m.id, cause: "ringout", at: { ...m.pos } });
    else if (m.hp <= 0) elims.push({ id: m.id, cause: "destroyed", at: { ...m.pos } });
  }
  if (!elims.length) return;
  const gone = new Set(elims.map((e) => e.id));
  for (const m of s.mechs) if (gone.has(m.id)) m.alive = false;
  events.push({ t: "elim", elims });
  settle(s, events, [...gone], hpBefore);
}

function settle(s: MatchState, events: GameEvent[], justGone: string[], hpBefore: Map<string, number>): void {
  const alive = s.mechs.filter((m) => m.alive);
  if (alive.length > 1) return;
  s.over = true;
  if (alive.length === 1) {
    s.winner = alive[0].id;
  } else {
    // everyone left went down together: most Structure at the start of that phase wins
    const best = Math.max(...justGone.map((id) => hpBefore.get(id) ?? 0));
    const top = justGone.filter((id) => (hpBefore.get(id) ?? 0) === best);
    if (top.length === 1) s.winner = top[0];
    else s.draw = true;
  }
  events.push({ t: "end", winner: s.winner, draw: s.draw });
}

function face(m: Mech, a: Action): void {
  if (a.kind === "dash" || a.kind === "swipe") m.facing = a.dir;
  else if (a.kind === "missile") m.facing = roughDir(m.pos, a.target);
}

export function resolveRound(state: MatchState, plans: Record<string, Plan | undefined>): Resolution {
  const before = cloneState(state);
  const s = cloneState(state);
  const events: GameEvent[] = [];
  const sane: Record<string, Plan> = {};
  for (const m of s.mechs) if (m.alive) sane[m.id] = sanitizePlan(s, m, plans[m.id]);
  const byId = new Map(s.mechs.map((m) => [m.id, m]));

  for (let slot = 0; slot < 2 && !s.over; slot++) {
    events.push({ t: "slot", slot });
    const acts = new Map<string, Action>();
    for (const m of s.mechs) if (m.alive) acts.set(m.id, sane[m.id][slot]);
    const braced = new Set([...acts].filter(([, a]) => a.kind === "brace").map(([id]) => id));
    if (braced.size) events.push({ t: "brace", ids: [...braced].sort() });

    // ---- move phase: dashes advance a plate per tick
    let hpBefore = hpMap(s);
    const dashing = new Map<string, { dir: number; left: number }>();
    for (const [id, a] of acts)
      if (a.kind === "dash") {
        dashing.set(id, { dir: a.dir, left: a.dist });
        face(byId.get(id)!, a);
      }
    const ex = existsIn(s);
    for (let tick = 1; tick <= 2; tick++) {
      const intents: Intent[] = [];
      for (const [id, d] of dashing) {
        const m = byId.get(id)!;
        if (d.left <= 0 || !m.alive) continue;
        const next = step(m.pos, d.dir);
        if (!ex(next)) {
          d.left = 0; // a dash stops at the edge, it never carries you off
          continue;
        }
        intents.push({ id, to: next });
      }
      if (!intents.length) break;
      const r = runStep(s, intents, false);
      for (const mv of r.moved) dashing.get(mv.id)!.left--;
      for (const b of r.blocked) dashing.get(b.id)!.left = 0;
      events.push({ t: "move", tick, moves: r.moved, blocked: r.blocked });
      if (r.bumps.length) events.push({ t: "bump", bumps: r.bumps, damage: applyBumps(s, r.bumps, braced) });
    }
    eliminate(s, events, hpBefore);
    if (s.over) break;

    // ---- strike phase: every footprint is measured after the moves, all damage lands at once
    hpBefore = hpMap(s);
    const strikes: Strike[] = [];
    for (const [id, a] of acts) {
      const m = byId.get(id)!;
      if (!m.alive || (a.kind !== "swipe" && a.kind !== "missile")) continue;
      face(m, a);
      strikes.push({
        id,
        move: a.kind,
        dir: a.kind === "swipe" ? a.dir : roughDir(m.pos, a.target),
        target: a.kind === "swipe" ? step(m.pos, a.dir) : { ...a.target },
        tiles: strikeTiles(m.pos, a),
      });
    }
    if (!strikes.length) continue;
    events.push({ t: "strikes", strikes });

    const at = new Map<string, string>();
    for (const m of s.mechs) if (m.alive) at.set(key(m.pos), m.id);
    const hits: Hit[] = [];
    const pushDirs = new Map<string, Set<number>>();
    for (const st of strikes) {
      const def = MOVES[st.move];
      let dmg = 0, push = 0;
      for (const e of def.effects) {
        if (e.type === "damage") dmg += e.amount;
        if (e.type === "push") push = e.plates;
      }
      st.tiles.forEach((tile, i) => {
        const tid = at.get(key(tile));
        if (!tid || tid === st.id) return;
        const br = braced.has(tid);
        hits.push({ target: tid, src: st.id, move: st.move, amount: Math.max(0, dmg - (br ? 1 : 0)), braced: br, hp: 0 });
        if (push && !br && st.move === "swipe") {
          const dir = dirIndex(st.dir + (i - 1)); // each plate of the arc is shoved straight away from the swiper
          pushDirs.set(tid, (pushDirs.get(tid) ?? new Set()).add(dir));
        }
      });
    }
    if (!hits.length) continue;
    for (const h of hits) {
      const m = byId.get(h.target)!;
      m.hp = Math.max(0, m.hp - h.amount);
      h.hp = m.hp;
    }
    events.push({ t: "hits", hits });

    // shoves: one direction moves you, shoves from different directions pin you in place for a bump
    const intents: Intent[] = [];
    const pinned: string[] = [];
    for (const [id, dirs] of pushDirs) {
      const m = byId.get(id)!;
      if (m.hp <= 0) continue; // wrecks stay where they fell
      if (dirs.size === 1) intents.push({ id, to: step(m.pos, [...dirs][0]) });
      else pinned.push(id);
    }
    let fell: MoveStep[] = [];
    if (intents.length || pinned.length) {
      const r = intents.length ? runStep(s, intents, true) : { moved: [], fell: [], blocked: [], bumps: [] };
      fell = r.fell;
      events.push({ t: "push", moves: r.moved, fell: r.fell, blocked: r.blocked, pinned: pinned.sort() });
      const bumps = [...r.bumps, ...pinned.map((id) => ({ ids: [id], at: { ...byId.get(id)!.pos } }))];
      if (bumps.length) events.push({ t: "bump", bumps, damage: applyBumps(s, bumps, braced) });
    }
    eliminate(s, events, hpBefore, fell);
  }

  // ---- end of round: Cull Protocol
  if (!s.over) {
    const hpBefore = hpMap(s);
    let dropped = false;
    if (s.flagged.length) {
      dropped = true;
      const tiles = s.flagged;
      const keys = new Set(tiles.map(key));
      const fellMechs = s.mechs.filter((m) => m.alive && keys.has(key(m.pos)));
      const r = ringOf(tiles[0]);
      s.flagged = [];
      dropTiles(s, tiles);
      events.push({ t: "cull", ring: r, tiles, fell: fellMechs.map((m) => m.id) });
      eliminate(s, events, hpBefore, fellMechs.map((m) => ({ id: m.id, from: m.pos, to: m.pos })));
    }
    if (!s.over && (dropped || s.round >= FIRST_FLAG_ROUND)) {
      const next = nextCull(s);
      if (next) {
        s.flagged = next.tiles;
        events.push({ t: "flag", ring: next.ring, tiles: next.tiles });
      }
    }
  }
  // ---- the final bell: a match can't stall forever on the minimum arena
  if (!s.over && s.round >= MAX_ROUNDS) {
    const alive = s.mechs.filter((m) => m.alive);
    const best = Math.max(...alive.map((m) => m.hp));
    const top = alive.filter((m) => m.hp === best);
    s.over = true;
    if (top.length === 1) s.winner = top[0].id;
    else s.draw = true;
    events.push({ t: "end", winner: s.winner, draw: s.draw, decision: true });
  }
  // ---- the record: what everyone played is public from now on
  for (const m of s.mechs) {
    const p = sane[m.id];
    if (p) p.forEach((a, i) => a.kind !== "idle" && m.played.push({ round: before.round, slot: i, card: a.kind }));
  }
  // ---- cards: the whole hand goes to the discard pile, then everyone still fighting draws a new one
  if (!s.over)
    for (const m of s.mechs)
      if (m.alive && m.cards) {
        discardHand(m.cards);
        s.rng = drawCards(m.cards, HAND_SIZE, s.rng);
      }
  s.round++;
  return { before, after: s, plans: sane, events };
}
