import { ring, type Hex } from "./hex";
import { MAX_HP } from "./moves";
import type { GameMode, MatchState, Mech } from "./types";
import { BASIC_DECK, HAND_SIZE, drawCards, newDeck, type CardId } from "./cards";
import { hashString } from "./rng";

export const MAX_PILOTS = 6;

/** Radius 5 (91 plates) for up to 4 pilots, radius 6 (127 plates) for 5-6. */
export const radiusFor = (pilots: number): number => (pilots <= 4 ? 5 : 6);

/** Evenly spaced spawn plates on the ring just inside the edge, facing the centre. */
export function spawnPoints(count: number, radius: number): Hex[] {
  const r = ring(radius - 1);
  const offset = Math.floor(r.length / (count * 2)); // keeps 1v1 spawns on opposite corners-ish
  return Array.from({ length: count }, (_, i) => r[(offset + Math.round((i * r.length) / count)) % r.length]);
}

/**
 * A fresh match. Every pilot gets a shuffled deck (the basic deck unless `decks` names another) and draws an
 * opening hand. `seed` makes the shuffles reproducible.
 */
export function newMatch(
  ids: string[],
  seed = hashString(ids.join("|")),
  decks: Record<string, CardId[]> = {},
  mode: GameMode = "cards",
): MatchState {
  if (ids.length < 2 || ids.length > MAX_PILOTS) throw new Error(`a match needs 2-${MAX_PILOTS} pilots`);
  const radius = radiusFor(ids.length);
  const spawns = spawnPoints(ids.length, radius);
  let rng = seed >>> 0;
  const mechs = ids.map((id, i): Mech => {
    const pos = spawns[i];
    // face roughly toward the centre: pick the direction that reduces the distance most
    const m: Mech = { id, pos, hp: MAX_HP, alive: true, facing: facingToCentre(pos), played: [] };
    if (mode === "cards") {
      const list = decks[id] ?? BASIC_DECK;
      const [cards, r1] = newDeck(list, rng);
      rng = drawCards(cards, HAND_SIZE, r1);
      m.cards = cards;
      m.deckList = [...list].sort();
    }
    return m;
  });
  return {
    mode,
    radius,
    maxRing: radius,
    holes: [],
    flagged: [],
    round: 1,
    over: false,
    winner: null,
    draw: false,
    rng,
    mechs,
  };
}

function facingToCentre(p: Hex): number {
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
