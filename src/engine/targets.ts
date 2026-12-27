// Aiming: what each card can target from a plate, the path a move takes, and the plates an action covers. The
// planner, the resolver, the AI and the telegraph all use these, so a card is aimed the same way everywhere.

import { type Hex, key, eq, step, distance, hexesWithin, add, dirIndex, ringOf, roughDir, DIRS } from "./hex";
import type { Action, ArenaObject, CardId, Kit, MatchState, Mech, Terrain } from "./types";
import { CARDS, type Aim } from "./carddefs";
import { cardNum } from "./tuning";

// ------------------------------------------------------------------------------------------------ the board

export type Exists = (h: Hex) => boolean;

export function existsIn(s: MatchState): Exists {
  const gone = new Set<string>();
  for (const h of s.holes) gone.add(key(h));
  for (const h of s.voids ?? []) gone.add(key(h));
  const max = s.maxRing;
  if (!gone.size) return (h: Hex) => ringOf(h) <= max;
  return (h: Hex) => ringOf(h) <= max && !gone.has(key(h));
}

/** What stands where. Reads the state live, so it stays right while the resolver moves things. */
export interface Board {
  s: MatchState;
  exists: Exists;
  terrain(h: Hex): Terrain | undefined;
  object(h: Hex): ArenaObject | undefined;
  mech(h: Hex): Mech | undefined;
}

export function boardOf(s: MatchState): Board {
  return {
    s,
    exists: existsIn(s),
    terrain: (h) => s.terrain.find((t) => t.at.q === h.q && t.at.r === h.r),
    object: (h) => s.objects.find((o) => o.at.q === h.q && o.at.r === h.r),
    mech: (h) => s.mechs.find((m) => m.alive && m.pos.q === h.q && m.pos.r === h.r),
  };
}

/** A plate a mech can stand on: it exists, with no wall, pillar or barrier on it. */
export const standable = (b: Board, h: Hex): boolean => b.exists(h) && !b.terrain(h) && b.object(h)?.kind !== "barrier";
/** Walls and pillars stop line cards (Railshot, Harpoon, Zipline). */
export const blocksLine = (b: Board, h: Hex): boolean => !!b.terrain(h);

// ------------------------------------------------------------------------------------------------ pilots and aims

/** What aiming needs to know about the pilot. A Mech is one. */
export interface Pilot {
  id?: string;
  pos: Hex;
  hp: number;
  maxHp: number;
  kit?: Kit;
  st?: { off: string[] };
}

/**
 * Where an action falls in its pilot's round, for the passives that stretch aims. The planner works it out from the
 * plan (slotFrames); the resolver from what has happened so far.
 */
export interface AimCtx {
  /** Moved under its own power earlier this round (Stabiliser Legs). */
  moved?: boolean;
  /** Moved earlier this round, with no ranged attack since (Race Telemetry). */
  telemetry?: boolean;
  /** A move card earlier this round (Afterburner Mk I only helps the first). */
  movedCard?: boolean;
}

export const levelOf = (p: Pilot, card: CardId): number => p.kit?.levels[card] ?? 1;
const passive = (p: Pilot, id: string): number => (p.st?.off.includes(id) ? 0 : p.kit?.passives[id] ?? 0);
/** At half Structure or less (rounded down). */
export const inRedline = (p: Pilot): boolean => p.hp <= Math.floor(p.maxHp / 2);

/** The card an action plays. */
export const playedCard = (a: Action): CardId => (a.kind === "echo" && a.of ? a.of : a.kind);
/** How far Grab & Throw threw at a level (no card throws now). */
export const throwRange = (level: number): number => (level >= 2 ? 4 : 3);
/** The level an action plays at. */
export const playedLevel = (p: Pilot, a: Action): number => levelOf(p, playedCard(a));

/** Extra range for ranged attacks: Targeting Visor, Rangefinder, Stabiliser Legs and Race Telemetry. */
export function rangeBonus(p: Pilot, ctx: AimCtx = {}): number {
  return (
    Math.min(2, passive(p, "visor")) +
    (passive(p, "rangefinder") ? 1 : 0) +
    (passive(p, "stabiliser") && !ctx.moved ? Math.min(2, passive(p, "stabiliser")) : 0) +
    (passive(p, "telemetry") && ctx.telemetry ? 1 : 0)
  );
}

/** Extra tiles for move cards: Lightweight, Afterburner and Redline Governor Mk II. */
export function moveBonus(p: Pilot, ctx: AimCtx = {}): number {
  const ab = passive(p, "afterburner");
  return (p.kit?.trait === "light" ? 1 : 0) + (ab >= 2 || (ab && !ctx.movedCard) ? 1 : 0) + (passive(p, "redline") >= 2 && inRedline(p) ? 1 : 0);
}

/** Cards whose reach the move passives stretch. */
const stretches = (card: CardId): boolean => card !== "passcut" && card !== "lurch" && (CARDS[card]?.phase === "move" || card === "scoot");

/** A card's aim for this pilot, with every frame passive and module applied. */
export function aimOf(p: Pilot, card: CardId, ctx: AimCtx = {}, level = levelOf(p, card)): Aim {
  const def = CARDS[card];
  if (!def) return { type: "none" };
  const base = def.aim[level >= 2 ? 1 : 0];
  const ranged = def.tags.includes("ranged");
  const more = stretches(card) ? moveBonus(p, ctx) : 0;
  const dup = ranged && p.kit?.trait === "doubletap" ? { dup: true } : {};
  const twice = (n: number) => (ranged && p.kit?.trait === "longsight" && n >= 2 ? n * 2 : n);
  switch (base.type) {
    case "tile":
      if (ranged) return { ...base, max: base.max + rangeBonus(p, ctx) };
      return { ...base, max: base.max + (def.tags.includes("teleport") ? more : 0) };
    case "tiles":
      return { ...base, n: twice(base.n), max: base.max + (ranged ? rangeBonus(p, ctx) : 0), ...dup };
    case "line":
      return { ...base, max: base.max + more };
    case "strafe":
      return { ...base, max: base.max + more, n: twice(base.n), rmax: base.rmax + rangeBonus(p, ctx), ...dup };
    case "scoot":
      return { ...base, mmax: base.mmax + more, n: twice(base.n), max: base.max + rangeBonus(p, ctx), ...dup };
    default:
      return base;
  }
}

/** How far the cards that shoot down a line reach. */
export const LINE_REACH: Partial<Record<CardId, number>> = { railshot: 3, harpoon: 4 };
/** A line card's reach for this pilot: range passives stretch it. 1 for a card that hits next door. */
export const lineReach = (p: Pilot, card: CardId, ctx: AimCtx = {}): number => (LINE_REACH[card] ? LINE_REACH[card]! + rangeBonus(p, ctx) : 1);
export const ZIP_RANGE = 3;

// ------------------------------------------------------------------------------------------------ checks

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
const isDir = (n: unknown): n is number => isInt(n) && n >= 0 && n <= 5;
const isHex = (h: unknown): h is Hex => !!h && isInt((h as Hex).q) && isInt((h as Hex).r);

/** Is `to` on one of the six straight lines from `from`? */
export function straightDir(from: Hex, to: Hex): number {
  const n = distance(from, to);
  if (n === 0) return -1;
  for (let d = 0; d < 6; d++) if (eq(step(from, d, n), to)) return d;
  return -1;
}

type TileAim = { min: number; max: number; straight?: boolean; land?: boolean; empty?: boolean; self?: boolean; type?: string };

function tileOk(b: Board, from: Hex, t: Hex, aim: TileAim): boolean {
  const n = distance(from, t);
  const self = aim.type === "tile" && aim.self;
  if (!(n >= aim.min && n <= aim.max) && !(self && n === 0)) return false;
  if (!b.exists(t)) return false;
  if (aim.straight && straightDir(from, t) < 0) return false;
  if (aim.land && !standable(b, t)) return false;
  if (aim.empty && (b.terrain(t) || b.object(t) || b.mech(t))) return false;
  return true;
}

/** Several plates for one card: each legal, none picked more than once (twice with `dup`, one plate only). */
function tilesOk(b: Board, from: Hex, ts: unknown, aim: TileAim & { n: number; dup?: boolean }): boolean {
  if (!Array.isArray(ts) || ts.length < 1 || ts.length > aim.n) return false;
  const seen = new Map<string, number>();
  for (const t of ts) {
    if (!isHex(t) || !tileOk(b, from, t, aim)) return false;
    seen.set(key(t), (seen.get(key(t)) ?? 0) + 1);
  }
  const twice = [...seen.values()].filter((n) => n === 2).length;
  return [...seen.values()].every((n) => n <= (aim.dup ? 2 : 1)) && twice <= 1;
}

/** A walk in a straight line: every plate on the way standable (`walk`), or just the first. */
function lineOk(b: Board, from: Hex, d: unknown, dist: unknown, min: number, max: number, walk: boolean): boolean {
  if (!isDir(d) || !isInt(dist) || dist < min || dist > max) return false;
  const n = walk ? dist : 1;
  for (let i = 1; i <= n; i++) if (!standable(b, step(from, d, i))) return false;
  return true;
}

/** Sidestep Mk II's old path: a plate within 2, turning at most once, or null. */
export function nearPath(b: Board, from: Hex, t: Hex, max = 2): Hex[] | null {
  const n = distance(from, t);
  if (n < 1 || n > max || !standable(b, t)) return null;
  if (n === 1) return [t];
  for (let d = 0; d < 6; d++) {
    const mid = step(from, d);
    if (distance(mid, t) === 1 && standable(b, mid)) return [mid, t];
  }
  return null;
}

/** Where a STRAFE lands, as planned. */
export const strafeLanding = (from: Hex, a: Action): Hex => (isDir(a.dir) && isInt(a.dist) ? step(from, a.dir, a.dist) : from);

/** Is this action legal for the pilot from `from`? Hand and actions are checked elsewhere. */
export function aimOk(b: Board, p: Pilot, a: Action, from: Hex, ctx: AimCtx = {}): boolean {
  const card = playedCard(a);
  const aim = aimOf(p, card, ctx);
  switch (aim.type) {
    case "none":
      return true;
    case "echo":
      return false;
    case "dir":
      return isDir(a.dir);
    case "line":
      return lineOk(b, from, a.dir, a.dist, aim.min, aim.max, aim.walk);
    case "tile":
      return isHex(a.target) && tileOk(b, from, a.target, aim);
    case "tiles":
      return tilesOk(b, from, a.targets, aim);
    case "near":
      return isHex(a.target) && !!nearPath(b, from, a.target, aim.max);
    case "grab":
      return isDir(a.dir) && isDir(a.dir2);
    case "allin":
      return isDir(a.dir) && isInt(a.x) && a.x >= 1 && a.x <= aim.max;
    case "strafe":
      return lineOk(b, from, a.dir, a.dist, aim.min, aim.max, true) && tilesOk(b, strafeLanding(from, a), a.targets, { min: aim.rmin, max: aim.rmax, n: aim.n, dup: aim.dup });
    case "scoot":
      return tilesOk(b, from, a.targets, aim) && lineOk(b, from, a.dir, a.dist, aim.mmin, aim.mmax, true);
  }
}

/** Plates a tile or tiles aim may pick, one at a time (STRAFE: from where it lands, `from` being that plate). */
export function aimTiles(b: Board, p: Pilot, card: CardId, from: Hex, ctx: AimCtx = {}): Hex[] {
  const aim = aimOf(p, card, ctx);
  const pick = (t: TileAim) => hexesWithin(t.max).map((d) => add(from, d)).filter((h) => tileOk(b, from, h, t));
  if (aim.type === "tile" || aim.type === "tiles" || aim.type === "scoot") return pick(aim);
  if (aim.type === "strafe") return pick({ min: aim.rmin, max: aim.rmax });
  if (aim.type === "near") return hexesWithin(aim.max).map((d) => add(from, d)).filter((t) => !!nearPath(b, from, t, aim.max));
  return [];
}

/** The straight-line moves an aim allows from `from`. */
function lineMoves(b: Board, from: Hex, min: number, max: number, walk: boolean): { dir: number; dist: number }[] {
  const out: { dir: number; dist: number }[] = [];
  for (let d = 0; d < 6; d++) for (let n = min; n <= max; n++) if (lineOk(b, from, d, n, min, max, walk)) out.push({ dir: d, dist: n });
  return out;
}

/** Volleys of up to `n` plates from `tiles`, built around `focus` (or one per plate without it). */
function volleys(tiles: Hex[], n: number, focus?: Hex[]): Hex[][] {
  if (!tiles.length) return [];
  const hot = focus?.length ? tiles.filter((t) => focus.some((f) => eq(f, t))) : [];
  const around = focus?.length ? tiles.filter((t) => focus.some((f) => distance(f, t) === 1)) : [];
  if (!hot.length) return (focus ? tiles.slice(0, 1) : tiles).map((h) => [...tiles].sort((x, y) => distance(x, h) - distance(y, h)).slice(0, n));
  // every focus plate as the centre of the spread, filled out with the plates closest to it: focus lists the likeliest
  // plates first, so a short volley covers "it goes there" and "it stays put"
  const rank = new Map(focus!.map((f, i) => [key(f), i]));
  return hot.map((h) => {
    const byNear = (x: Hex, y: Hex) => distance(x, h) - distance(y, h) || (rank.get(key(x)) ?? 999) - (rank.get(key(y)) ?? 999);
    const rest = [...hot.filter((x) => !eq(x, h)).sort(byNear), ...around.sort(byNear)];
    return dedupe([h, ...rest]).slice(0, n);
  });
}

/**
 * Every legal aim for a card from `from`. Multi-plate aims can have thousands of choices, so they are built from
 * `focus`: plates worth hitting (the AI passes where rivals could be). Without focus, each valid plate is tried alone.
 */
export function aimActions(b: Board, p: Pilot, card: CardId, from: Hex, ctx: AimCtx = {}, focus?: Hex[]): Action[] {
  const aim = aimOf(p, card, ctx);
  const out: Action[] = [];
  switch (aim.type) {
    case "none":
      out.push({ kind: card });
      break;
    case "dir":
      for (let dir = 0; dir < 6; dir++) out.push({ kind: card, dir });
      break;
    case "line":
      for (const m of lineMoves(b, from, aim.min, aim.max, aim.walk)) out.push({ kind: card, ...m });
      break;
    case "tile":
    case "near": {
      const tiles = aimTiles(b, p, card, from, ctx);
      const pick = focus && aim.type === "tile" && !aim.land && !aim.empty ? tiles.filter((t) => focus.some((f) => eq(f, t))) : tiles;
      for (const target of pick) out.push({ kind: card, target });
      break;
    }
    case "tiles": {
      const tiles = aimTiles(b, p, card, from, ctx);
      if (!tiles.length) break;
      if (card === "mine") {
        // placements: a few spread-out choices near the focus, or around you
        const near = focus?.length ? tiles.filter((t) => focus.some((f) => distance(f, t) <= 1)) : tiles;
        const pool = (near.length ? near : tiles).slice(0, 8);
        for (let i = 0; i < pool.length; i++) {
          const targets = [pool[i]];
          for (let j = 1; j < aim.n && j < pool.length; j++) targets.push(pool[(i + j * 3) % pool.length]);
          out.push({ kind: card, targets: dedupe(targets) });
        }
        break;
      }
      for (const targets of volleys(tiles, aim.n, focus)) out.push({ kind: card, targets });
      break;
    }
    case "strafe":
      for (const m of lineMoves(b, from, aim.min, aim.max, true)) {
        const land = step(from, m.dir, m.dist);
        const tiles = hexesWithin(aim.rmax).map((d) => add(land, d)).filter((h) => tileOk(b, land, h, { min: aim.rmin, max: aim.rmax }));
        const vs = volleys(tiles, aim.n, focus ?? []);
        if (vs.length) out.push({ kind: card, ...m, targets: vs[0] });
      }
      break;
    case "scoot": {
      const tiles = aimTiles(b, p, card, from, ctx);
      const vs = volleys(tiles, aim.n, focus ?? []).slice(0, 3);
      for (const targets of vs) for (const m of lineMoves(b, from, aim.mmin, aim.mmax, true)) out.push({ kind: card, targets, ...m });
      break;
    }
    case "grab":
      for (let dir = 0; dir < 6; dir++) {
        if (focus && !focus.some((f) => eq(f, step(from, dir)))) continue;
        for (let dir2 = 0; dir2 < 6; dir2++) out.push({ kind: card, dir, dir2 });
      }
      break;
    case "allin":
      for (let dir = 0; dir < 6; dir++) {
        if (focus && !focus.some((f) => eq(f, step(from, dir)))) continue;
        for (let x = 1; x <= aim.max; x++) out.push({ kind: card, dir, x });
      }
      break;
    case "echo":
      break;
  }
  return out;
}

function dedupe(hs: Hex[]): Hex[] {
  const seen = new Set<string>();
  return hs.filter((h) => (seen.has(key(h)) ? false : (seen.add(key(h)), true)));
}

// ------------------------------------------------------------------------------------------------ paths

/** True for cards that move you under your own power. */
export function movesYou(_p: Pilot, a: Action): boolean {
  const card = playedCard(a);
  return CARDS[card]?.phase === "move" || card === "scoot";
}

/** Cards that jump straight to their plate. */
export const isJump = (card: CardId): boolean => card === "blink" || card === "leap" || card === "passcut" || card === "flutter";

/** Zipline's old reel (no card reels now): where it ends, and the mech it reached. */
export function zipEnd(b: Board, from: Hex, dir: number, selfId?: string): { end: Hex; dist: number; reached: Mech | null } {
  let at = from, dist = 0;
  for (let i = 1; i <= ZIP_RANGE; i++) {
    const next = step(from, dir, i);
    const m = b.mech(next);
    if (m && m.id !== selfId) return { end: at, dist, reached: m };
    if (!standable(b, next)) break;
    at = next;
    dist = i;
  }
  return { end: at, dist, reached: null };
}

/**
 * The plates a move action walks through, in order, as planned (no mechs in the way). Jumps return just the
 * landing plate. Non-moves return [].
 */
export function movePath(b: Board, p: Pilot, a: Action, from: Hex): Hex[] {
  if (!movesYou(p, a)) return [];
  const card = playedCard(a);
  if (isJump(card)) return a.target && standable(b, a.target) && !eq(a.target, from) ? [a.target] : [];
  if (!isDir(a.dir)) return [];
  const dist = a.dist ?? 0;
  const out: Hex[] = [];
  for (let i = 1; i <= dist; i++) {
    const next = step(from, a.dir, i);
    if (!standable(b, next)) break;
    out.push(next);
  }
  return out;
}

/** Where a mech will stand after an action, if nothing gets in its way. */
export function plannedEnd(b: Board, p: Pilot, a: Action, from: Hex): Hex {
  const path = movePath(b, p, a, from);
  return path.length ? path[path.length - 1] : from;
}

// ------------------------------------------------------------------------------------------------ footprints

/** One plate an action affects, and how. */
export interface Area {
  at: Hex;
  dmg: number;
  /** Shove direction and plates, if any. */
  shove?: { dir: number; n: number };
  /** Pulled this many plates toward the attacker. */
  pull?: number;
}

/** The plates two side by side from `from`, starting at `dir` and turning clockwise. */
const pair = (from: Hex, dir: number): { at: Hex; d: number }[] => [dir, dirIndex(dir + 1)].map((d) => ({ at: step(from, d), d }));
const arc = (from: Hex, dir: number): { at: Hex; d: number }[] => [dirIndex(dir - 1), dir, dirIndex(dir + 1)].map((d) => ({ at: step(from, d), d }));

/**
 * The plates an attack (or a guard card that faces somewhere) covers from `from`, with damage and pushes, before any
 * bonuses. The resolver's blows and the telegraph both come from this. STRAFE fires from where it lands: pass
 * that plate as `from`.
 */
export function footprint(b: Board, p: Pilot, a: Action, from: Hex, ctx: AimCtx = {}): Area[] {
  const card = playedCard(a);
  const lv = playedLevel(p, a);
  const mk2 = lv >= 2;
  const dir = isDir(a.dir) ? a.dir : 0;
  const adj = (d: number) => step(from, d);
  const around = () => [0, 1, 2, 3, 4, 5].map((d) => ({ at: adj(d), d }));
  const each = (dmg: number) => (a.targets ?? []).map((t) => ({ at: t, dmg }));
  // the card's numbers at this level (tuning.ts)
  const v = (k: string) => cardNum(card, k, lv);
  switch (card) {
    case "jab":
      return [{ at: adj(dir), dmg: v("dmg"), shove: { dir, n: v("push") } }];
    case "potshot":
    case "mortar":
    case "missile":
    case "scoot":
    case "strafe":
    case "bombard":
    case "hellfire":
    case "mine":
      return each(v("dmg"));
    case "cluster":
      return a.target ? [a.target, ...[0, 1, 2, 3, 4, 5].map((d) => step(a.target!, d))].map((at, i) => ({ at, dmg: i === 0 ? v("dmg") : v("splash") })) : [];
    case "railshot":
      return lineTiles(b, from, dir, lineReach(p, card, ctx)).map((at) => ({ at, dmg: v("dmg") }));
    case "harpoon":
      return lineTiles(b, from, dir, lineReach(p, card, ctx)).map((at) => ({ at, dmg: v("dmg"), pull: v("pull") }));
    case "kick":
      return [{ at: adj(dir), dmg: v("dmg"), shove: { dir, n: v("push") } }];
    case "grab":
      return pair(from, dir).map(({ at }) => ({ at, dmg: 0 }));
    case "haymaker":
      return (mk2 ? arc(from, dir) : pair(from, dir)).map(({ at, d }) => ({ at, dmg: v("dmg"), shove: { dir: d, n: v("push") } }));
    case "swipe":
      return arc(from, dir).map(({ at }) => ({ at, dmg: v("dmg") }));
    case "whirl":
      return around().map(({ at }) => ({ at, dmg: v("dmg") }));
    case "cut":
      return (mk2 ? [adj(dir), step(from, dir, 2)] : [adj(dir)]).map((at) => ({ at, dmg: v("dmg") }));
    case "stun":
      return [{ at: adj(dir), dmg: v("dmg") }];
    case "allin": {
      const x = isInt(a.x) ? a.x : 1;
      return [{ at: adj(dir), dmg: v("perX") * x + v("base"), shove: { dir, n: x } }];
    }
    case "scrapburst":
    case "cyclone":
      return around().map(({ at, d }) => ({ at, dmg: v("dmg"), shove: { dir: d, n: v("push") } }));
    case "quake":
      return hexesWithin(v("radius"))
        .map((d) => add(from, d))
        .filter((at) => distance(at, from) >= 1)
        .map((at) => ({ at, dmg: Math.max(0, v("dmg") + 1 - distance(at, from)) }));
    case "vendetta": {
      const missing = Math.max(0, p.maxHp - p.hp);
      return [{ at: adj(dir), dmg: Math.min(v("max"), v("base") + missing), shove: { dir, n: v("push") } }];
    }
    case "issen":
      return lineTiles(b, from, dir, 2).map((at) => ({ at, dmg: v("dmg") }));
    case "shoulder": {
      // the plate past where it ends up: a mech in the way stops it short, and takes the hit there
      let at = from;
      for (let i = 0; i < (a.dist ?? 0); i++) {
        const next = step(at, dir), who = b.mech(next);
        if (!standable(b, next) || (who && who.id !== p.id)) break;
        at = next;
      }
      return [{ at: step(at, dir), dmg: v("dmg"), shove: { dir, n: v("push") } }];
    }
    case "passcut":
      // the plate between you and where you land
      return a.target && distance(from, a.target) === 2 ? [{ at: step(from, roughDir(from, a.target)), dmg: v("dmg") }] : [];
    case "shieldwall":
      return arc(from, dir).map(({ at }) => ({ at, dmg: 0 }));
    case "selfdestruct":
      return around().map(({ at, d }) => ({ at, dmg: v("dmg"), shove: { dir: d, n: v("push") } }));
    default:
      return [];
  }
}

/** A straight line from `from`, up to `n` plates, stopping at (and including) the first wall or pillar. */
export function lineTiles(b: Board, from: Hex, dir: number, n: number): Hex[] {
  const out: Hex[] = [];
  for (let i = 1; i <= n; i++) {
    const t = step(from, dir, i);
    out.push(t);
    if (blocksLine(b, t)) break;
  }
  return out;
}


/** The six neighbours of a plate. */
export const neighbours = (h: Hex): Hex[] => DIRS.map((d) => add(h, d));
