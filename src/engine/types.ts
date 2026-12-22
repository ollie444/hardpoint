import type { Hex } from "./hex";
import type { Deck } from "./cards";
import type { FrameUps, Hardpoint } from "./catalogue";

/** A card names what it plays. The basic four are always available; modules add the rest. */
export type CardId = string;
/** Kept for older call sites: a card id, or "idle" for an empty slot. */
export type MoveId = CardId;

/** "cards": every pilot fights from a deck. "classic": the four basic moves every round, missile once a round. */
export type GameMode = "cards" | "classic";

/**
 * What an empty hand does (an experimental match option). "refill" (standard): a hand played out to nothing draws
 * back up to the limit at the end of the round, instead of the round's draw. "draw": whenever the hand runs out, even
 * mid-planning, the pilot draws their top card at once. "none": nothing.
 */
export type EmptyRule = "refill" | "draw" | "none";

/**
 * RECALIBRATE (an experimental match option). "both" (standard): both actions; at the end of the round repair 1,
 * discard the marked cards and draw back up to the limit. "now": a planning move that spends the first free slot and
 * discards and draws back up at once, so it can't be taken back (once a round). "slot": either one action; the
 * discard and draw come at the end of the round. Neither of the last two repairs.
 */
export type RecalRule = "both" | "now" | "slot";

/**
 * One slot's order. `kind` is a card id, "idle" (an empty slot: HOLD; with `recal` set, half of a RECALIBRATE, which
 * fills both slots) or "wind" (a slot spent charging a multi-AP card; players never choose it). The other fields are
 * the card's aim, whichever it needs.
 */
export interface Action {
  kind: string;
  /** A direction 0-5. */
  dir?: number;
  /** A distance along `dir`. */
  dist?: number;
  /** One plate. */
  target?: Hex;
  /** Several plates (Salvo, Mortar, two Mines). */
  targets?: Hex[];
  /** A second direction: where Grab & Throw throws. */
  dir2?: number;
  /** A number choice: All In's X. */
  x?: number;
  /** Echo: the card being repeated. LURCH: the hand card flipped to play it. */
  of?: CardId;
  /**
   * RECALIBRATE ("idle"; in both slots, or one, by the match's RecalRule): discards `toss` and draws back up to the hand
   * limit. `now`: it already did, during planning (`drew`: the cards it drew); set by the resolver only.
   */
  recal?: boolean;
  toss?: CardId[];
  now?: boolean;
  drew?: number;
  /** A card committed during planning (the "draw" EmptyRule): it can't be taken back. Set by the resolver only. */
  fixed?: boolean;
  /** The AP this card cost after discounts; set by the resolver, not trusted from players. */
  cost?: number;
  /** A card that fills both actions: its second part (2). Set by the resolver only. */
  part?: number;
}

/**
 * One action per slot. Slot 2 is planned from where slot 1 leaves the mech. A third entry is a frame's extra action
 * (FIRST FLIGHT, READY GUARD: at the start of the round; LAST STAND: after the second action), when it has one.
 */
export type Plan = [Action, Action, ...Action[]];

/** A card (or, in classic, a move) a pilot played. Public once the round resolves. */
export interface PlayedCard {
  round: number;
  slot: number;
  card: CardId;
}

/** What a pilot brought to the fight, worked out from their frame and modules. Public: rivals can scout it. */
export interface Kit {
  frame: string;
  mk: number;
  /** A one-of-a-kind frame's upgrades and added hardpoints. */
  up?: FrameUps;
  extra?: Hardpoint[];
  /** Card id to its level (1 or 2). Basic cards are level 1 and need no entry. */
  levels: Record<CardId, number>;
  /** Passive id to level. */
  passives: Record<string, number>;
  trait: string | null;
  /** Hand limit: the opening hand, and what RECALIBRATE draws back up to. */
  hand: number;
  modules: { id: string; mk: number }[];
  energy: number;
  energyUsed: number;
  /** Malfunction chance (0 to 1) for a Damaged frame's modules; 0 when repaired. */
  faulty: number;
  /** A champion's skin: how it looks, nothing else. */
  skin?: string;
}

/** A multi-AP card waiting to go off. Public: everyone sees what is coming, and where. */
export interface Charge {
  action: Action;
  /** When it resolves. */
  round: number;
  slot: number;
}

/** Everything that lasts longer than one phase. Public. Reset rules are in the resolver. */
export interface Status {
  /** Plating: each entry absorbs damage until the end of round `until`. */
  plating: { n: number; until: number }[];
  /** The most Structure a Restore can bring you to: 1 above your lowest since you last took damage. */
  healCap: number;
  /** The next action becomes PASS. */
  jammed: boolean;
  /** Can't be Jammed again until the end of this round (0: can be). Set by a Jam, so Jams can't chain into a lockout. */
  jamSafe: number;
  /** Pinned: can't move itself in this slot, counted as round x 2 + slot (0: never). */
  pinAt: number;
  /** Marked until the end of this round (0: not marked). The next hit on you deals +`markN`. */
  markUntil: number;
  /** What the Mark adds: 1, or 2 from Spot Mk II. */
  markN: number;
  /** Anchored until the end of this round (0: not anchored). */
  anchorUntil: number;
  /** Anchor Mk II: your next strike this round deals this much more (0: nothing waiting). */
  anchorStrike: number;
  /** A multi-AP card winding up. */
  charge: Charge | null;
  /** Moved under your own power in each slot this round (index 2: the frame's extra action). */
  moved: boolean[];
  /** Moved in the last slot of the round before. */
  lastMoved: boolean;
  /** Furnace trait: self-damage this round makes your next strike hit harder. */
  furnace: boolean;
  /** Stabiliser Legs Mk II: the first ranged hit this round has had its bonus. */
  rangedBonusUsed: boolean;
  /** Stubborn has shrugged off its one bump this round. */
  stubbornUsed?: boolean;
  /** Fault Tolerance: the first shove, pull, throw, Jam, Mark or Pin this round has been ignored. */
  warded: boolean;
  martyrUsed: boolean;
  /** Passive modules switched off this round by a malfunction. */
  off: string[];
  /** The card that resolved in the last slot, for Echo. */
  last: CardId | null;
  /** RECALIBRATEs this match. */
  passes: number;
  /** Auto-refills this match: an empty hand drawn back up to the limit at round end. */
  reloads?: number;
  /** The rounds this pilot spent recalibrating. Public once the round resolves. */
  recals?: number[];
  /** The last round this mech lost Structure (0: never). A mech is Untouched in any other round. */
  scar?: number;
  /** Iron Stance: holds until the end of this round (0: none). */
  stanceUntil?: number;
  /** Iron Stance: the next melee hit is still waiting to be blocked. */
  stanceBlock?: boolean;
  /** Deflect trait: the round's free block has been spent. */
  deflectUsed?: boolean;
  /** Mempo Faceplate Mk II: ended last round Untouched, so the first strike this round deals +1. */
  calm?: boolean;
  /** The DEFEND card up right now: until its action ends, or (Kata Servos) the round, unless it breaks first. */
  defend?: { card: CardId; level: number; dir?: number; kata: boolean; at: Hex; spent?: boolean; pre?: boolean } | null;
  /** ENDURE: each hit deals at most 1 until the end of this round (0: none). */
  endureUntil?: number;
  /** ENDURE Mk II: can't be PUSHed until the end of this round. */
  endurePush?: number;
  /** LOCKDOWN: no damage and can't be moved until the end of this round. */
  lockUntil?: number;
  /** LOCKDOWN Mk II: repair 1 at the end of this round. */
  lockRepair?: boolean;
  /** WINGS: in the air (nothing can damage or PUSH it) until it lands. */
  flying?: boolean;
  /** TRANCE: the first hit is dodged while this is the slot (or the slot after, for a Mk II with an empty one). */
  trance?: number[];
  /** TRANCE has been spent this round. */
  tranceUsed?: boolean;
  /** GRAPPLE: held by this mech; can't move itself. */
  heldBy?: string;
  /** Where the holder stood when it grabbed: the hold ends if it moves. */
  heldAt?: Hex;
  /** The hold ends with this round (0: when the holder is hurt or moved). */
  heldUntil?: number;
  /** QUICKSTEP: your next attack this round is FAST... */
  quick?: boolean;
  /** ...and deals +1 to the first mech it hits. */
  quickHit?: boolean;
  /** MOMENTUM GOVERNOR: you've moved, so your next attack this round deals +1. */
  momentum?: boolean;
  /** RACE TELEMETRY: you've moved, so your next ranged attack this round gets +1 range. */
  telemetry?: boolean;
  /** IRON STANCE Mk II: your next melee attack this round deals +1. */
  stanceUp?: boolean;
  /** FIRE CONTROL UNIT: ranged hits this round that have had the bonus. */
  fireUsed?: number;
  /** MAG BOOTS: ring-out PUSHes stopped this round. */
  magUsed?: number;
  /** STUNNING FIST Mk II: the first action next round is lost. */
  stunNext?: boolean;
  /** WHIRLING BLADES Mk II: hits again at the end of the second action. */
  whirl?: boolean;
  /** HELLFIRE: the plates its second volley hits. */
  volley?: Hex[];
  /** HELLFIRE Mk II: the plates its third volley hits in the first action of round `round`. Public. Takes no action. */
  salvo?: { tiles: Hex[]; round: number };
  /** PARRY or IRON STANCE stopped a hit: your next ISSEN deals full damage even if you've been hurt. */
  focus?: boolean;
  /** BLOOD RUSH: cards to draw at the end of the round for melee hits. */
  rush?: number;
  /** TELEPORT: damage taken this action cancels it. */
  hurtAt?: number;
}

/** Planning-time choices that only the pilot sees until the reveal. */
export interface Private {
  /** Overclock: the first card this round that costs 2+ AP costs this much less. */
  discount: number;
  /** Overclock: the first hit of every strike this round deals this much more. */
  strikeUp: number;
  /** Overclock: the first strike that hits a mech this round restores 1. */
  siphon: boolean;
  /** 0 AP Instant cards played this round. */
  instants: CardId[];
  /** Overclock self-damage, taken when the round starts to resolve. */
  selfDamage: number;
  /** Instant cards that cost AP (Reboot). Each fills the first free slot. */
  spent: CardId[];
  /** A RECALIBRATE made during planning (the "now" RecalRule): what it discarded and drew; `at`, its place among the
   *  slots `spent` holds. */
  recal?: { toss: CardId[]; drew: number; at: number } | null;
  /** The "draw" EmptyRule: orders committed during planning when they emptied the hand, by slot. */
  fixed?: (Action | null)[];
  /**
   * What rivals see of this pilot's piles this round: their sizes (and the face-up discard pile) as planning began.
   * Set by the first planning move that changes them, so an Instant shows only at the reveal.
   */
  seen?: { hand: number; draw: number; discard: CardId[] };
  /** Forecast: the top of the draw pile, top card first, face up for the owner. */
  top: CardId[];
  /** Predictive Suite: cards seen in each rival's hand this round. */
  peek: Record<string, CardId[]>;
}

export interface Mech {
  id: string;
  pos: Hex;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Direction index the mech last faced. Cleave and Shield Wall read it; otherwise cosmetic. */
  facing: number;
  /** The pilot's cards. Absent means no deck limit: used for hypothetical rivals whose hands are unknown. */
  cards?: Deck;
  /** Every card the pilot brought, sorted. Public: rivals can see your whole loadout, not its order. */
  deckList?: CardId[];
  /** Everything played so far this match, oldest first. */
  played: PlayedCard[];
  /** Frame and modules. Absent means the stock Journeyman with no modules. */
  kit?: Kit;
  /** AI belief states only: how many cards a rival holds, when their hand itself is unknown. */
  handSize?: number;
  st: Status;
  priv: Private;
  /** Hype earned this match. Public. Absent in matches saved before hype was scored. */
  hype?: HypeTally;
}

/** What a pilot's match was worth to the crowd (points in hype.ts). */
export interface HypeTally {
  points: number;
  /** Cards that landed on a rival (reads included). */
  hits: number;
  /** Hits on a rival that had moved itself this round. */
  reads: number;
  /** Knockouts (ring-outs included). */
  kos: number;
  ringouts: number;
}

/** Hype as it is earned: `id` scored `n` points off `on`. */
export interface HypeAward {
  id: string;
  kind: "hit" | "read" | "ko" | "ringout";
  on: string;
  n: number;
}

export type TerrainKind = "wall" | "pillar";

export interface Terrain {
  at: Hex;
  kind: TerrainKind;
  /** Pillars: Structure left. Walls can't be destroyed. */
  hp: number;
}

export interface ArenaObject {
  kind: "mine" | "barrier";
  at: Hex;
  owner: string;
  /** Barriers: gone at the end of this round. Mines last until something steps on them. */
  until: number;
  /** Placement order, so the oldest mine goes when a fourth is laid. */
  n: number;
}

export interface MatchState {
  mode: GameMode;
  /** Venue id (see venues.ts). */
  venue: string;
  /** Starting radius of the arena. */
  radius: number;
  /** Outermost ring that still has plates. Plates exist where ring <= maxRing and the plate is not a hole. */
  maxRing: number;
  /** Plates already dropped inside maxRing (the last ring falls in two halves). */
  holes: Hex[];
  /** The venue's own holes, there from the start. */
  voids: Hex[];
  terrain: Terrain[];
  objects: ArenaObject[];
  /** Plates that drop at the end of this round (empty when none). */
  flagged: Hex[];
  /** 1-based; the round about to be planned. */
  round: number;
  mechs: Mech[];
  over: boolean;
  winner: string | null;
  draw: boolean;
  /** Each pilot sees the top card of their own draw pile (a lobby option). */
  peek?: boolean;
  /** Experimental: any card can be flipped and played as LURCH (move 1, SLOW). Off unless set. */
  lurch?: boolean;
  /** Nobody can be pushed out of the arena in round 1 (rooms turn this on). */
  rails?: boolean;
  /** A duel that both mechs go out of at once is a draw, whoever had more Structure (career duels). */
  evenOut?: boolean;
  /** What an empty hand does (an experimental lobby option); default "refill". */
  empty?: EmptyRule;
  /** Old matches: false meant no refill ("none"). */
  refill?: boolean;
  /** Cards everyone draws at the end of a round, before kit adds any (an experimental lobby option: 0 or 1); default 1. */
  roundDraw?: number;
  /** How RECALIBRATE works (an experimental lobby option); default "both". */
  recalRule?: RecalRule;
  /** A scripted match (the career's first bout): the round whose end first flags the outer ring, in place of the
   *  usual firstFlagRound. */
  cullFrom?: number;
  /** Seeded RNG state for shuffles and malfunctions. The rules use no other randomness. */
  rng: number;
  /** Counter for object placement order. */
  objectSeq: number;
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

/** How a card looks when it goes off. The client picks the animation from this. */
export type Fx = "slash" | "shell" | "beam" | "pulse" | "zap" | "ram" | "throw" | "none";

export interface Strike {
  id: string;
  /** The card that struck. */
  move: CardId;
  fx: Fx;
  dir: number;
  /** The main plate: the aim point of the animation. */
  target: Hex;
  tiles: Hex[];
}

export interface Hit {
  target: string;
  src: string;
  move: CardId;
  amount: number;
  /** True when a defence took the edge off: Brace, Plating, Shield Wall or a dodge. */
  braced: boolean;
  hp: number;
  /** What happened, when it isn't plain damage. */
  note?: "miss" | "shield" | "plating" | "self" | "mine" | "retaliate" | "martyr" | "effect" | "parry" | "block" | "riposte";
}

export type GuardKind = "brace" | "guard" | "plating" | "anchor" | "shield" | "dodge" | "restore" | "steady" | "parry" | "stance";

export interface StatusNote {
  id: string;
  kind: "jam" | "jammed" | "mark" | "cancel" | "malfunction" | "martyr" | "restore" | "charge" | "pin" | "pinned" | "ward";
  card?: CardId;
  amount?: number;
  hp?: number;
}

export type GameEvent =
  | { t: "slot"; slot: number }
  | { t: "guard"; guards: { id: string; kind: GuardKind; card: CardId; amount?: number; dir?: number; hp?: number }[] }
  /** Kept for the classic replay: the ids that braced this slot. */
  | { t: "brace"; ids: string[] }
  /** `cards`: the card each mover played, so the client can animate it (absent in older replays). */
  | { t: "move"; tick: number; moves: MoveStep[]; blocked: Blocked[]; teleports?: string[]; cards?: Record<string, CardId> }
  | { t: "bump"; bumps: Bump[]; damage: DamageNote[] }
  | { t: "strikes"; strikes: Strike[] }
  | { t: "hits"; hits: Hit[] }
  | { t: "push"; moves: MoveStep[]; fell: MoveStep[]; blocked: Blocked[]; pinned: string[]; pulls?: string[]; throws?: string[] }
  | { t: "status"; notes: StatusNote[] }
  | { t: "place"; objects: ArenaObject[] }
  | { t: "mine"; at: Hex; id: string; amount: number; hp: number }
  | { t: "terrain"; at: Hex; hp: number; broken: boolean }
  | { t: "hype"; awards: HypeAward[] }
  | { t: "elim"; elims: { id: string; cause: "destroyed" | "ringout"; at: Hex }[] }
  | { t: "cull"; ring: number; tiles: Hex[]; fell: string[] }
  | { t: "flag"; ring: number; tiles: Hex[] }
  | { t: "end"; winner: string | null; draw: boolean; decision?: boolean }
  /**
   * End of round draws: everyone still fighting draws 1 (some kit draws more), up to their hand limit; a RECALIBRATE
   * ("pass") repairs 1, discards `tossed` and draws back up to the limit instead.
   */
  | { t: "draw"; draws: DrawEntry[] };

export interface DrawEntry {
  id: string;
  /** "one": the steady draw (and, by the "draw" EmptyRule, 1 more for an empty hand). "pass": a RECALIBRATE. "clean":
   *  the auto-refill of an empty hand (the "refill" EmptyRule). */
  kind: "clean" | "pass" | "one";
  /** Cards drawn. */
  n: number;
  /** Hand size after the draw. */
  hand: number;
  /** RECALIBRATE: the cards it discarded (public, like the discard pile), and the Structure it repaired. */
  tossed?: CardId[];
  repaired?: number;
  /** Structure after the repair. */
  hp?: number;
}

export interface Resolution {
  before: MatchState;
  after: MatchState;
  plans: Record<string, Plan>;
  events: GameEvent[];
}
