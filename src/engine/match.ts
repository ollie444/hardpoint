import { distance, ring, ringOf, eq, key, type Hex } from "./hex";
import { MAX_HP } from "./moves";
import type { CardId, EmptyRule, GameMode, MatchState, Mech, RecalRule } from "./types";
import { newDeck } from "./cards";
import { hashString } from "./rng";
import { BASIC_DECK, allowedCards, deckProblem, fixDeck, kitOf, kitStructure, stockKit } from "./kit";
import type { Loadout } from "./catalogue";
import { VENUES, PILLAR_HP, venueLayout } from "./venues";
import { dealOpening, freshPrivate, freshStatus, startRound } from "./resolve";
import { freshHype } from "./hype";

export const MAX_PILOTS = 6;

/** Arena size by head count: radius 2 (19 plates) for a duel, radius 3 (37) for 3-4 pilots, radius 4 (61) for 5-6.
 *  Smaller arenas start their cull later (see firstFlagRound), so matches last about as long but meet sooner. */
export let radiusFor = (pilots: number): number => (pilots <= 2 ? 2 : pilots <= 4 ? 3 : 4);
/** For experiments (the AI lab, the balance tool): swap the size rule. */
export function setRadiusRule(rule: (pilots: number) => number): void {
  radiusFor = rule;
}

/** Evenly spaced spawn plates on the ring just inside the edge, skipping walls, pillars and holes. In a radius 2
 *  arena that ring would put pilots 2 plates apart, so they start on the edge itself instead. */
export function spawnPoints(count: number, radius: number, blocked: (h: Hex) => boolean = () => false): Hex[] {
  const r = ring(radius <= 2 ? radius : radius - 1).filter((h) => !blocked(h));
  const offset = Math.floor(r.length / (count * 2)); // keeps 1v1 spawns on opposite corners-ish
  return Array.from({ length: count }, (_, i) => r[(offset + Math.round((i * r.length) / count)) % r.length]);
}

/**
 * Every fair way to seat this many pilots here: the usual spots (first), and the same spacing turned round the arena.
 * A turn only counts if nobody starts closer to a rival than usual, everyone has two free plates beside them, and all
 * of them stand next to the edge as much as each other. `turn` picks one, and who gets which of its spots.
 */
export function startingSpots(count: number, radius: number, blocked: (h: Hex) => boolean, turn = 0): Hex[] {
  const usual = spawnPoints(count, radius, blocked);
  if (!turn) return usual;
  const r = ring(radius <= 2 ? radius : radius - 1).filter((h) => !blocked(h));
  const base = Math.floor(r.length / (count * 2));
  const gap = (hs: Hex[]) => Math.min(...hs.flatMap((a, i) => hs.slice(i + 1).map((b) => distance(a, b))));
  const open = (h: Hex) => ring(1, h).filter((n) => ringOf(n) <= radius && !blocked(n)).length;
  const rim = (h: Hex) => ring(1, h).filter((n) => ringOf(n) > radius).length;
  const least = gap(usual), room = Math.min(2, ...usual.map(open)), exposed = Math.max(...usual.map(rim));
  const all = [usual];
  for (let k = 1; k < Math.ceil(r.length / count); k++) {
    const hs = Array.from({ length: count }, (_, i) => r[(base + k + Math.round((i * r.length) / count)) % r.length]);
    if (new Set(hs.map(key)).size < count || gap(hs) < least) continue;
    if (hs.some((h) => open(h) < room || rim(h) > exposed)) continue;
    if (new Set(hs.map(rim)).size > new Set(usual.map(rim)).size) continue;
    all.push(hs);
  }
  const spots = all[turn % all.length], first = Math.floor(turn / all.length) % count;
  return spots.map((_, i) => spots[(i + first) % count]);
}

export interface MatchExtras {
  /** Frame, modules and deck per pilot. Pilots without one fly a stock Journeyman. */
  loadouts?: Record<string, Loadout>;
  /** Venue id (see venues.ts). Default: The Pit. */
  venue?: string;
  /** Arena radius; default by head count (radiusFor). */
  radius?: number;
  /** Which of the fair starting spots, and who gets which (see startingSpots). Default 0: the usual ones. */
  turn?: number;
  /** The rails are up in round 1: nobody can be pushed out of the arena before they've had a round to move. Default off. */
  rails?: boolean;
  /** A duel that both mechs go out of at once is a draw. Default off: whoever had more Structure going in wins it. */
  evenOut?: boolean;
  /** Each pilot sees the top card of their own draw pile. Off by default, here and in rooms (Settings.peek). */
  peek?: boolean;
  /** Experimental: LURCH is allowed. Default off. */
  lurch?: boolean;
  /** Experimental: what an empty hand does. Default "refill". */
  empty?: EmptyRule;
  /** Experimental: cards drawn at the end of each round (0 or 1). Default 1. */
  roundDraw?: number;
  /** Experimental: how RECALIBRATE works. Default "both". */
  recalRule?: RecalRule;
}

/**
 * A fresh match. Every pilot gets their kit and a shuffled deck (the loadout's, else `decks`, else the basic deck)
 * and draws an opening hand. `seed` makes the shuffles reproducible.
 */
export function newMatch(
  ids: string[],
  seed = hashString(ids.join("|")),
  decks: Record<string, CardId[]> = {},
  mode: GameMode = "cards",
  extras: MatchExtras = {},
): MatchState {
  if (ids.length < 2 || ids.length > MAX_PILOTS) throw new Error(`a match needs 2-${MAX_PILOTS} pilots`);
  const radius = extras.radius ?? radiusFor(ids.length);
  const venue = VENUES[extras.venue ?? "pit"] ?? VENUES.pit;
  // the venue laid out for this size of arena (and, for a random venue, this seed)
  const layout = venueLayout(venue, radius, seed);
  const terrain = layout.terrain.map((t) => ({ at: t.at, kind: t.kind, hp: t.kind === "pillar" ? PILLAR_HP : 0 }));
  const voids = layout.voids;
  const blockedKeys = new Set([...terrain.map((t) => key(t.at)), ...voids.map(key)]);
  const spawns = startingSpots(ids.length, radius, (h) => blockedKeys.has(key(h)), extras.turn);
  let rng = seed >>> 0;
  const mechs = ids.map((id, i): Mech => {
    const pos = spawns[i];
    const loadout = mode === "cards" ? extras.loadouts?.[id] : undefined;
    const kit = loadout ? kitOf(loadout) : stockKit();
    const hp = mode === "classic" ? MAX_HP : kitStructure(kit, loadout?.damaged ?? 0);
    const m: Mech = {
      id,
      pos,
      hp,
      maxHp: hp,
      alive: true,
      facing: facingToCentre(pos),
      played: [],
      hype: freshHype(),
      kit,
      st: freshStatus(hp),
      priv: freshPrivate(),
    };
    if (mode === "cards") {
      const allowed = allowedCards(kit);
      let list = loadout?.deck ?? decks[id] ?? BASIC_DECK;
      if (deckProblem(list, allowed)) list = fixDeck(list, allowed);
      const [cards, r1] = newDeck(list, rng);
      rng = r1;
      m.cards = cards;
      m.deckList = [...list].sort();
    }
    return m;
  });
  const s: MatchState = {
    mode,
    venue: venue.id,
    radius,
    maxRing: radius,
    holes: [],
    voids,
    terrain,
    objects: [],
    flagged: [],
    round: 1,
    over: false,
    winner: null,
    draw: false,
    rng,
    objectSeq: 0,
    mechs,
    ...(extras.peek ? { peek: true } : {}),
    ...(extras.lurch ? { lurch: true } : {}),
    ...(extras.rails ? { rails: true } : {}),
    ...(extras.evenOut && ids.length === 2 ? { evenOut: true } : {}),
    ...(extras.empty && extras.empty !== "refill" ? { empty: extras.empty } : {}),
    ...(extras.roundDraw === 0 ? { roundDraw: 0 } : {}),
    ...(extras.recalRule && extras.recalRule !== "both" ? { recalRule: extras.recalRule } : {}),
  };
  dealOpening(s);
  startRound(s);
  return s;
}

function facingToCentre(p: Hex): number {
  if (eq(p, { q: 0, r: 0 })) return 3;
  const sx = 0.75 * p.q, sy = p.r + p.q / 2;
  const a = Math.atan2(-sy, -sx);
  // direction angles in screen space (y down): N=-90, NE=-30, SE=30, S=90, SW=150, NW=-150
  const dirs = [-90, -30, 30, 90, 150, -150].map((d) => (d * Math.PI) / 180);
  let best = 0, bd = Infinity;
  dirs.forEach((d, i) => {
    const diff = Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d)));
    if (diff < bd) (bd = diff), (best = i);
  });
  return best;
}
