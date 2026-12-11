import type { GameMode, MatchState, Plan, Resolution } from "../engine";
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
}

export interface Settings {
  planSeconds: number;
  difficulty: Difficulty;
  /** Decks ("cards") or every move every round ("classic"). */
  mode: GameMode;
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
  | { type: "plan"; plan: Plan }
  | { type: "unlock" }
  | { type: "animDone"; seq: number }
  | { type: "rematch" }
  | { type: "ping"; t: number };

export type ServerMsg =
  | { type: "state"; you: string; room: RoomView }
  | { type: "error"; message: string }
  | { type: "pong"; t: number };
