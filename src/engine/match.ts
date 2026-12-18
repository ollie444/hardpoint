import { ring, ringOf, eq, key, type Hex } from "./hex";
import { MAX_HP } from "./moves";
import type { CardId, EmptyRule, GameMode, MatchState, Mech, RecalRule } from "./types";
import { newDeck } from "./cards";
import { hashString } from "./rng";
import { BASIC_DECK, allowedCards, deckProblem, fixDeck, kitOf, kitStructure, stockKit } from "./kit";
import type { Loadout } from "./catalogue";
import { VENUES, PILLAR_HP } from "./venues";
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

export interface MatchExtras {
  /** Frame, modules and deck per pilot. Pilots without one fly a stock Journeyman. */
  loadouts?: Record<string, Loadout>;
  /** Venue id (see venues.ts). Default: The Pit. */
  venue?: string;
  /** Arena radius; default by head count (radiusFor). */
  radius?: number;
  /** Each pilot sees the top card of their own draw pile. Default off here; rooms turn it on (Settings.peek). */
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
  // venues are laid out at radius 5: a smaller arena keeps what's inside its rim
  const inside = (h: Hex) => ringOf(h) <= radius;
  const terrain = venue.terrain.filter((t) => inside(t.at)).map((t) => ({ at: { ...t.at }, kind: t.kind, hp: t.kind === "pillar" ? PILLAR_HP : 0 }));
  const voids = venue.voids.filter(inside).map((h) => ({ ...h }));
  const blockedKeys = new Set([...terrain.map((t) => key(t.at)), ...voids.map(key)]);
  const spawns = spawnPoints(ids.length, radius, (h) => blockedKeys.has(key(h)));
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
      if (deckProblem(list, allowed, kit.minDeck)) list = fixDeck(list, allowed, kit.minDeck);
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
