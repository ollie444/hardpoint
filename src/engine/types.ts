import type { Hex } from "./hex";
import type { CardId, Deck } from "./cards";

/** "cards": every pilot fights from a deck. "classic": every move is always available, missile once a round. */
export type GameMode = "cards" | "classic";

/** A card (or, in classic, a move) a pilot played. Public once the round resolves. */
export interface PlayedCard {
  round: number;
  slot: number;
  card: CardId;
}

export type MoveId = "dash" | "swipe" | "missile" | "brace" | "idle";

export type Action =
  | { kind: "dash"; dir: number; dist: number }
  | { kind: "swipe"; dir: number }
  | { kind: "missile"; target: Hex }
  | { kind: "brace" }
  | { kind: "idle" };

/** One action per slot. Slot 2 is planned from where slot 1 leaves the mech. */
export type Plan = [Action, Action];

export interface Mech {
  id: string;
  pos: Hex;
  hp: number;
  alive: boolean;
  /** Direction index the mech last faced; purely cosmetic. */
  facing: number;
  /** The pilot's cards. Absent means no deck limit: used for hypothetical rivals whose hands are unknown. */
  cards?: Deck;
  /** Every card the pilot brought, sorted. Public: rivals can see your whole loadout, not its order. */
  deckList?: CardId[];
  /** Everything played so far this match, oldest first. */
  played: PlayedCard[];
}

export interface MatchState {
  mode: GameMode;
  /** Starting radius of the arena. */
  radius: number;
  /** Outermost ring that still has plates. Plates exist where ring <= maxRing and the plate is not a hole. */
  maxRing: number;
  /** Plates already dropped inside maxRing (the last ring falls in two halves). */
  holes: Hex[];
  /** Plates that drop at the end of this round (empty when none). */
  flagged: Hex[];
  /** 1-based; the round about to be planned. */
  round: number;
  mechs: Mech[];
  over: boolean;
  winner: string | null;
  draw: boolean;
  /** Seeded RNG state for shuffles. The rules use no other randomness. */
  rng: number;
}

export interface MoveStep {
  id: string;
  from: Hex;
  to: Hex;
}

export interface Blocked {
  id: string;
  from: Hex;
  toward: Hex;
}

export interface Bump {
  /** Every mech involved takes bump damage. */
  ids: string[];
  at: Hex;
}

export interface DamageNote {
  id: string;
  amount: number;
  hp: number;
  braced: boolean;
}

export interface Strike {
  id: string;
  move: "swipe" | "missile";
  dir: number;
  target: Hex;
  tiles: Hex[];
}

export interface Hit {
  target: string;
  src: string;
  move: "swipe" | "missile";
  amount: number;
  braced: boolean;
  hp: number;
}

export type GameEvent =
  | { t: "slot"; slot: number }
  | { t: "brace"; ids: string[] }
  | { t: "move"; tick: number; moves: MoveStep[]; blocked: Blocked[] }
  | { t: "bump"; bumps: Bump[]; damage: DamageNote[] }
  | { t: "strikes"; strikes: Strike[] }
  | { t: "hits"; hits: Hit[] }
  | { t: "push"; moves: MoveStep[]; fell: MoveStep[]; blocked: Blocked[]; pinned: string[] }
  | { t: "elim"; elims: { id: string; cause: "destroyed" | "ringout"; at: Hex }[] }
  | { t: "cull"; ring: number; tiles: Hex[]; fell: string[] }
  | { t: "flag"; ring: number; tiles: Hex[] }
  | { t: "end"; winner: string | null; draw: boolean; decision?: boolean };

export interface Resolution {
  before: MatchState;
  after: MatchState;
  plans: Record<string, Plan>;
  events: GameEvent[];
}
