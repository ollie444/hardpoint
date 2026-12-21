import type { EmptyRule, GameMode, Loadout, MatchState, Plan, PlanningMove, RecalRule, Resolution } from "../engine";
import type { Difficulty } from "../ai/ai";

export const PILOT_COLORS = ["#ff4d3d", "#33c4ff", "#ffd23d", "#5bff8a", "#d15cff", "#ff8c2e"] as const;
export const COLOR_NAMES = ["RED", "BLUE", "GOLD", "GREEN", "VIOLET", "ORANGE"] as const;

export type RoomPhase = "lobby" | "planning" | "resolving" | "over";

export interface Seat {
  id: string;
  name: string;
  color: number;
  kind: "human" | "ai";
  connected: boolean;
  /** A human seat that the AI is flying because its pilot dropped. */
  autopilot: boolean;
  avatar?: string;
  /** What they fly in a card match: "basic" (a stock frame and the basic deck), a prebuilt id, "frame:<id>" (that frame in stock trim), or "garage". */
  build: string;
  /** Open Garage: the mech they brought (checked by the server against the lobby's caps). */
  loadout?: Loadout;
  /** A career name for the mech, shown in the info panel. */
  mechName?: string;
  /** Lobby: this pilot is ready to start (the host starts the match once every other pilot is). */
  ready?: boolean;
}

export interface Settings {
  /** The turn timer, in seconds; 0 for none. */
  planSeconds: number;
  difficulty: Difficulty;
  /** Decks ("cards") or every move every round ("classic"). */
  mode: GameMode;
  /** A venue id, or "random". */
  venue: string;
  /** "standard": pick a prebuilt or a stock frame. "open": bring your own career mech, within the caps. */
  garage: "standard" | "open";
  /** Open Garage: the highest frame Mk allowed. */
  /** Most upgrades of each kind (energy, Structure) an own frame may have: 0 to 3. */
  upCap: number;
  /** Open Garage: the most module energy a mech may fit. */
  energyCap: number;
  /** Open Garage: the highest part and frame tier (0: the stock Journeyman and no parts). */
  tierCap?: number;
  /** The most a build may cost, in career credits (frame, parts, their Mk IIs), prebuilts included. 0 or unset: no cap. */
  costCap?: number;
  /** Online rooms: shown in the public room list (true) or joined by code only. */
  listed?: boolean;
  /** Card mode: each pilot sees the top card of their own draw pile. Unset means on. */
  peek?: boolean;
  /** Experimental: any card can be flipped and played as LURCH (move 1, SLOW). Off unless set. */
  lurch?: boolean;
  /** Experimental: what an empty hand does (see EmptyRule). Unset means "refill"; old rooms' refill: false is "none". */
  empty?: EmptyRule;
  refill?: boolean;
  /** Experimental: cards drawn at the end of each round, 0 or 1. Unset means 1. */
  roundDraw?: number;
  /** Experimental: how RECALIBRATE works (see RecalRule). Unset means "both". */
  recalRule?: RecalRule;
}

export interface RoomView {
  roomId: string;
  phase: RoomPhase;
  hostId: string | null;
  settings: Settings;
  seats: Seat[];
  spectators: string[];
  match: MatchState | null;
  /** Milliseconds left to plan, measured when the server sent this. */
  planMsLeft: number;
  locked: string[];
  resolution: (Resolution & { seq: number }) | null;
  /** Counts matches in this room, so clients can tell a rematch from the last match. */
  matchNo: number;
}

export type ClientMsg =
  | { type: "hello"; playerId: string; name: string; avatar?: string }
  | { type: "settings"; settings: Partial<Settings> }
  | { type: "addBot" }
  | { type: "removeBot"; id: string }
  | { type: "color"; color: number }
  | { type: "start" }
  /** Lobby: ready to start, or not (opening the hangar takes it back). */
  | { type: "ready"; ready: boolean }
  | { type: "plan"; plan: Plan }
  /** Instants and their follow-ups (Forecast's order, Stash's picks), applied at once during planning. */
  | { type: "planning"; move: PlanningMove }
  /** What to fly: "basic", a prebuilt id, or "frame:<id>" for a frame in stock trim. The host can set a bot's with `id`. */
  | { type: "build"; build: string; id?: string }
  /** Open Garage: the mech you bring (a custom build or a career mech). The host can give a bot one with `id`. */
  | { type: "loadout"; loadout: Loadout; name?: string; id?: string }
  | { type: "unlock" }
  | { type: "animDone"; seq: number }
  | { type: "rematch" }
  | { type: "ping"; t: number };

/** What the public room list shows about an online room. */
export interface RoomSummary {
  phase: RoomPhase;
  /** People connected: pilots and spectators. */
  people: number;
  /** Seats taken, bots included. */
  seats: number;
  hostName: string;
  mode: GameMode;
  venue: string;
  garage: "standard" | "open";
  costCap?: number;
  listed: boolean;
}

export type ServerMsg =
  | { type: "state"; you: string; room: RoomView }
  | { type: "error"; message: string }
  | { type: "pong"; t: number };
