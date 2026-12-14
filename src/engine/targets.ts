// Aiming: what each card can target from a plate, the path a move takes, and the plates an action covers. The
// planner, the resolver, the AI and the telegraph all use these, so a card is aimed the same way everywhere.

import { type Hex, key, eq, step, distance, hexesWithin, add, dirIndex, opposite, ringOf, roughDir, DIRS } from "./hex";
import type { Action, ArenaObject, CardId, Kit, MatchState, Mech, Terrain } from "./types";
import { CARDS, type Aim } from "./carddefs";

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

export const levelOf = (p: Pilot, card: CardId): number => p.kit?.levels[card] ?? 1;
const passive = (p: Pilot, id: string): number => (p.st?.off.includes(id) ? 0 : p.kit?.passives[id] ?? 0);
export const inRedline = (p: Pilot): boolean => p.hp <= Math.floor(p.maxHp / 2);

/** The card an action plays: Echo plays the card it repeats. */
export const playedCard = (a: Action): CardId => (a.kind === "echo" && a.of ? a.of : a.kind);
/** The level an action plays at. */
/** How far Grab & Throw throws at a level. */
export const throwRange = (level: number): number => (level >= 2 ? 4 : 3);
export const playedLevel = (p: Pilot, a: Action): number => levelOf(p, playedCard(a));

/** Extra range for ranged cards: Rangefinder, and Stabiliser Legs when you held still the slot before. */
function rangeBonus(p: Pilot, movedBefore: boolean): number {
  return (p.kit?.trait === "rangefinder" ? 1 : 0) + (passive(p, "stabiliser") && !movedBefore ? 1 : 0);
}

/** A card's aim for this pilot, with every trait and passive applied. */
export function aimOf(p: Pilot, card: CardId, movedBefore = false, level = levelOf(p, card)): Aim {
  const def = CARDS[card];
  if (!def) return { type: "none" };
  const base = def.aim[level >= 2 ? 1 : 0];
  const ranged = def.tags.includes("ranged");
  if (base.type === "tile" || base.type === "tiles") {
    let max = base.max;
    if (ranged) max += rangeBonus(p, movedBefore) + Math.min(2, passive(p, "visor"));
    if ((card === "potshot" || card === "missile") && p.kit?.trait === "lookout") max += 1;
    return { ...base, max };
  }
  if (base.type === "line") {
    let max = base.max;
    if ((card === "dash" || card === "step") && p.kit?.trait === "light") max += 1;
    if (card === "step" && p.kit?.trait === "nimble") max += 1;
    if (passive(p, "redline") >= 2 && inRedline(p)) max += 1;
    return { ...base, max };
  }
  return base;
}

/** Railshot's reach. */
export const railLength = (p: Pilot, movedBefore = false): number => 6 + rangeBonus(p, movedBefore);
export const HARPOON_RANGE = 3;
export const ZIP_RANGE = 4;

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

function tileOk(b: Board, from: Hex, t: Hex, aim: Extract<Aim, { type: "tile" | "tiles" }>): boolean {
  const n = distance(from, t);
  const self = aim.type === "tile" && aim.self;
  if (!(n >= aim.min && n <= aim.max) && !(self && n === 0)) return false;
  if (!b.exists(t)) return false;
  if (aim.type === "tile" && aim.straight && straightDir(from, t) < 0) return false;
  if (aim.type === "tile" && aim.land && !standable(b, t)) return false;
  if (aim.empty && (b.terrain(t) || b.object(t) || b.mech(t))) return false;
  return true;
}

/** Sidestep Mk II: the path to a plate within 2, turning at most once, or null. */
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

/** Is this action legal for the pilot from `from`? Hand and AP are checked elsewhere. */
export function aimOk(b: Board, p: Pilot, a: Action, from: Hex, movedBefore = false): boolean {
  const card = playedCard(a);
  const aim = aimOf(p, card, movedBefore);
  switch (aim.type) {
    case "none":
      return true;
    case "echo":
      return false;
    case "dir":
      return isDir(a.dir);
    case "line": {
      if (!isDir(a.dir) || !isInt(a.dist) || a.dist < aim.min || a.dist > aim.max) return false;
      const n = aim.walk ? a.dist : 1;
      for (let i = 1; i <= n; i++) if (!standable(b, step(from, a.dir, i))) return false;
      return true;
    }
    case "tile":
      return isHex(a.target) && tileOk(b, from, a.target, aim);
    case "tiles": {
      const ts = a.targets;
      if (!Array.isArray(ts) || ts.length < 1 || ts.length > aim.n) return false;
      const seen = new Set<string>();
      for (const t of ts) {
        if (!isHex(t) || seen.has(key(t)) || !tileOk(b, from, t, aim)) return false;
        seen.add(key(t));
      }
      return true;
    }
    case "near":
      return isHex(a.target) && !!nearPath(b, from, a.target, aim.max);
    case "grab":
      return isDir(a.dir) && isDir(a.dir2);
    case "allin":
      return isDir(a.dir) && isInt(a.x) && a.x >= 1 && a.x <= aim.max;
  }
}

/** Plates a tile or tiles aim may pick, one at a time. */
export function aimTiles(b: Board, p: Pilot, card: CardId, from: Hex, movedBefore = false): Hex[] {
  const aim = aimOf(p, card, movedBefore);
  if (aim.type === "tile" || aim.type === "tiles") {
    const out: Hex[] = [];
    for (const d of hexesWithin(aim.max)) {
      const t = add(from, d);
      if (tileOk(b, from, t, aim)) out.push(t);
    }
    return out;
  }
  if (aim.type === "near") return hexesWithin(aim.max).map((d) => add(from, d)).filter((t) => !!nearPath(b, from, t, aim.max));
  return [];
}

/**
 * Every legal aim for a card from `from`. Multi-plate aims can have thousands of choices, so they are built from
 * `focus`: plates worth hitting (the AI passes where rivals could be). Without focus, each valid plate is tried alone.
 */
export function aimActions(b: Board, p: Pilot, card: CardId, from: Hex, movedBefore = false, focus?: Hex[]): Action[] {
  const aim = aimOf(p, card, movedBefore);
  const out: Action[] = [];
  switch (aim.type) {
    case "none":
      out.push({ kind: card });
      break;
    case "dir":
      for (let dir = 0; dir < 6; dir++) out.push({ kind: card, dir });
      break;
    case "line":
      for (let dir = 0; dir < 6; dir++)
        for (let dist = aim.min; dist <= aim.max; dist++) {
          const a = { kind: card, dir, dist };
          if (aimOk(b, p, a, from, movedBefore)) out.push(a);
        }
      break;
    case "tile":
    case "near": {
      const tiles = aimTiles(b, p, card, from, movedBefore);
      const pick = focus && aim.type === "tile" && !aim.land && !aim.empty ? tiles.filter((t) => focus.some((f) => eq(f, t))) : tiles;
      for (const target of pick) out.push({ kind: card, target });
      break;
    }
    case "tiles": {
      const tiles = aimTiles(b, p, card, from, movedBefore);
      if (!tiles.length) break;
      if (aim.empty) {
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
      const hot = focus?.length ? tiles.filter((t) => focus.some((f) => eq(f, t))) : [];
      const around = focus?.length ? tiles.filter((t) => focus.some((f) => distance(f, t) === 1)) : [];
      if (!hot.length) {
        // nowhere to aim: one volley will do. Not told where to look: every plate, with the ones beside it
        for (const h of focus ? tiles.slice(0, 1) : tiles)
          out.push({ kind: card, targets: [...tiles].sort((x, y) => distance(x, h) - distance(y, h)).slice(0, aim.n) });
        break;
      }
      // every focus plate as the centre of the spread, filled out with the plates closest to it: focus lists the
      // likeliest plates first, so a short volley covers "it goes there" and "it stays put"
      const rank = new Map(focus!.map((f, i) => [key(f), i]));
      for (const h of hot) {
        const byNear = (x: Hex, y: Hex) => distance(x, h) - distance(y, h) || (rank.get(key(x)) ?? 999) - (rank.get(key(y)) ?? 999);
        const rest = [...hot.filter((x) => !eq(x, h)).sort(byNear), ...around.sort(byNear)];
        out.push({ kind: card, targets: dedupe([h, ...rest]).slice(0, aim.n) });
      }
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
  // Flutter Dodge is a guard card that also steps
  return card === "flutter" || CARDS[card]?.phase === "move";
}

/** Zipline: where the reel ends from `from`, and the mech it reached (if any). */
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
 * The plates a move action walks through, in order, as planned (no mechs in the way). Teleports return just the
 * landing plate. Non-moves return [].
 */
export function movePath(b: Board, p: Pilot, a: Action, from: Hex): Hex[] {
  if (!movesYou(p, a)) return [];
  const card = playedCard(a);
  if (card === "blink" || card === "leap" || card === "passcut") return a.target && standable(b, a.target) ? [a.target] : [];
  if (card === "sidestep" && playedLevel(p, a) >= 2) return (a.target && nearPath(b, from, a.target)) || [];
  if (card === "zipline") {
    if (!isDir(a.dir)) return [];
    const z = zipEnd(b, from, a.dir, p.id);
    return Array.from({ length: z.dist }, (_, i) => step(from, a.dir!, i + 1));
  }
  if (!isDir(a.dir)) return [];
  const dist = card === "flutter" ? 1 : a.dist ?? 0;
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
}

/**
 * The plates a strike, effect or guard card covers from `from`, with damage and shoves, before any target
 * modifiers. The resolver's blows and the telegraph both come from this.
 */
export function footprint(b: Board, p: Pilot, a: Action, from: Hex, movedBefore = false): Area[] {
  const card = playedCard(a);
  const lv = playedLevel(p, a);
  const mk2 = lv >= 2;
  const dir = isDir(a.dir) ? a.dir : 0;
  const adj = (d: number) => step(from, d);
  const around = () => [0, 1, 2, 3, 4, 5].map((d) => adj(d));
  switch (card) {
    case "swipe":
      return [0, -1, 1].map((o) => ({ at: adj(dirIndex(dir + o)), dmg: o === 0 && mk2 ? 3 : 2, shove: { dir: dirIndex(dir + o), n: 1 } }));
    case "jab":
      return [{ at: adj(dir), dmg: 2, shove: { dir, n: 1 } }];
    case "potshot":
    case "salvo":
    case "spot":
      return (a.targets ?? []).map((t) => ({ at: t, dmg: 1 }));
    case "missile":
      return (a.targets ?? []).map((t) => ({ at: t, dmg: 2 }));
    case "furnace":
      return (a.targets ?? []).map((t) => ({ at: t, dmg: 3 }));
    case "jam":
    case "mortar":
      return (a.targets ?? []).map((t) => ({ at: t, dmg: mk2 ? 2 : 1 }));
    case "disrupt":
      return (a.targets ?? []).map((t) => ({ at: t, dmg: mk2 ? 3 : 2 }));
    case "haymaker":
      // the punch carries through to the plate beyond, unless a wall stops it
      return lineTiles(b, from, dir, 2).map((at, i) => ({ at, dmg: i > 0 ? 2 : mk2 ? 4 : 3, shove: { dir, n: mk2 ? 2 : 1 } }));
    case "cleave":
      return [0, -1, 1, -2, 2].map((o) => ({ at: adj(dirIndex(dir + o)), dmg: o === 0 && mk2 ? 3 : 2, shove: { dir: dirIndex(dir + o), n: 1 } }));
    case "grab":
      return [{ at: adj(dir), dmg: mk2 ? 4 : 3 }];
    case "quake":
      return [0, 1, 2, 3, 4, 5].map((d) => ({ at: adj(d), dmg: 3, shove: { dir: d, n: mk2 ? 2 : 1 } }));
    case "scrapburst":
      return [0, 1, 2, 3, 4, 5].map((d) => ({ at: adj(d), dmg: 4, shove: { dir: d, n: 1 } }));
    case "railshot":
      return railTiles(b, from, dir, railLength(p, movedBefore)).map((at) => ({ at, dmg: mk2 ? 3 : 2 }));
    case "cluster":
      return a.target ? [a.target, ...[0, 1, 2, 3, 4, 5].map((d) => step(a.target!, d))].map((at, i) => ({ at, dmg: i === 0 ? 2 : 1 })) : [];
    case "siege": {
      if (!a.target) return [];
      const away = roughDir(from, a.target);
      return [{ at: a.target, dmg: 5, shove: { dir: away, n: 2 } }, ...[0, 1, 2, 3, 4, 5].map((d) => ({ at: step(a.target!, d), dmg: 3 }))];
    }
    case "bite":
      return [0, -1, 1].map((o) => ({ at: adj(dirIndex(dir + o)), dmg: o !== 0 ? 1 : mk2 ? 3 : 2 }));
    case "allin": {
      const x = isInt(a.x) ? a.x : 1;
      return [{ at: adj(dir), dmg: 2 * x + 2, shove: { dir, n: x } }];
    }
    case "barrier":
    case "mine":
      return (a.targets ?? (a.target ? [a.target] : [])).map((at) => ({ at, dmg: 0 }));
    case "harpoon":
      return lineTiles(b, from, dir, HARPOON_RANGE).map((at) => ({ at, dmg: mk2 ? 3 : 2, shove: { dir: opposite(dir), n: 2 } }));
    case "repulse":
      return around().map((at, d) => ({ at, dmg: 1, shove: { dir: d, n: mk2 ? 3 : 2 } }));
    case "selfdestruct":
      return around().map((at, d) => ({ at, dmg: 1, shove: { dir: d, n: 1 } }));
    case "singularity": {
      if (!a.target) return [];
      const c = a.target;
      return hexesWithin(2).map((d) => add(c, d)).map((at) => ({ at, dmg: distance(at, c) <= 1 ? 2 : 0 }));
    }
    case "leap":
      return a.target ? [0, 1, 2, 3, 4, 5].map((d) => ({ at: step(a.target!, d), dmg: mk2 ? 2 : 1, shove: { dir: d, n: 1 } })) : [];
    case "shieldwall":
      return [-1, 0, 1].map((o) => ({ at: adj(dirIndex(dir + o)), dmg: 0 }));
    case "cut":
      return [{ at: adj(dir), dmg: mk2 ? 3 : 2 }];
    case "issen":
      return lineTiles(b, from, dir, 2).map((at) => ({ at, dmg: mk2 ? 5 : 4 }));
    case "passcut":
      // the plate between you and where you land
      return a.target && distance(from, a.target) === 2 ? [{ at: step(from, roughDir(from, a.target)), dmg: mk2 ? 2 : 1 }] : [];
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

const railTiles = lineTiles;

/** The six neighbours of a plate. */
export const neighbours = (h: Hex): Hex[] => DIRS.map((d) => add(h, d));
