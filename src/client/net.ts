// Two ways to reach a room with the same interface: a WebSocket to the server, or a Room running right here in
// the browser for solo play against the AI.

import type { ClientMsg, ServerMsg } from "../net/protocol";
import { Room, type RoomSetup } from "../net/room";
import type { MatchState, Resolution } from "../engine";

/** A career fight: the room's seats and venue, and hooks that see every round. */
export interface LocalSetup {
  setup: RoomSetup;
  onPlanning(m: MatchState): void;
  onResolved(r: Resolution): void;
}

export type Status = "connecting" | "open" | "closed";

export interface Connection {
  send(msg: ClientMsg): void;
  close(): void;
  onMessage: (msg: ServerMsg) => void;
  onStatus: (s: Status) => void;
  /** The connection gave up for good (a peer-to-peer room that can't be reached, or whose host left). */
  onFail?: (why: string) => void;
  readonly local: boolean;
}

export class LocalConnection implements Connection {
  onMessage: (msg: ServerMsg) => void = () => {};
  onStatus: (s: Status) => void = () => {};
  readonly local = true;
  readonly room: Room;

  constructor(private hello: Extract<ClientMsg, { type: "hello" }>, bots = 3, career?: LocalSetup) {
    this.room = new Room(career ? "career" : "solo");
    if (career) {
      this.room.configure(career.setup);
      this.room.onPlanning = career.onPlanning;
      this.room.onResolved = career.onResolved;
    }
    // single player never runs a turn timer
    this.room.untimed();
    this.room.connect({ id: "local", send: (m) => queueMicrotask(() => this.onMessage(m)) });
    queueMicrotask(() => {
      this.onStatus("open");
      this.room.receive("local", hello);
      if (!career) for (let i = 0; i < bots; i++) this.room.receive("local", { type: "addBot" });
    });
  }

  send(msg: ClientMsg): void {
    this.room.receive("local", msg);
  }

  close(): void {
    this.room.dispose();
  }
}

export class WsConnection implements Connection {
  onMessage: (msg: ServerMsg) => void = () => {};
  onStatus: (s: Status) => void = () => {};
  readonly local = false;
  private ws: WebSocket | null = null;
  private closed = false;
  private retry = 0;
  private queue: ClientMsg[] = [];
  // a quiet socket can be cut by proxies on the way (Discord's, Cloudflare's): say something now and then
  private beat = setInterval(() => this.send({ type: "ping", t: Date.now() }), 25_000);

  constructor(private url: string, private hello: Extract<ClientMsg, { type: "hello" }>) {
    this.open();
  }

  private open(): void {
    this.onStatus("connecting");
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify(this.hello));
      for (const m of this.queue.splice(0)) ws.send(JSON.stringify(m));
      this.onStatus("open");
    };
    ws.onmessage = (e) => {
      try {
        this.onMessage(JSON.parse(String(e.data)));
      } catch {
        /* ignore malformed */
      }
    };
    ws.onclose = () => {
      this.onStatus("closed");
      if (this.closed) return;
      const wait = Math.min(8000, 500 * 2 ** this.retry++);
      setTimeout(() => !this.closed && this.open(), wait);
    };
  }

  send(msg: ClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
    else if (msg.type !== "ping") this.queue.push(msg);
  }

  close(): void {
    this.closed = true;
    clearInterval(this.beat);
    this.ws?.close();
  }
}

/**
 * The game server, when the page is hosted apart from it (the GitHub Pages copy sets VITE_SERVER_URL at build time).
 * Empty: the server is this page's own host.
 */
export const SERVER_URL = ((import.meta.env.VITE_SERVER_URL as string | undefined) ?? "").replace(/\/+$/, "");

/** Wake a free host that sleeps when idle, so it is up by the time a room is opened. */
export function wakeServer(): void {
  if (SERVER_URL) void fetch(`${SERVER_URL}/healthz`, { mode: "no-cors" }).catch(() => {});
}

/** The WebSocket URL for a room, through Discord's proxy prefix when running inside Discord. */
export function wsUrl(room: string, inDiscord: boolean): string {
  if (SERVER_URL && !inDiscord) {
    const u = new URL(SERVER_URL);
    return `${u.protocol === "http:" ? "ws:" : "wss:"}//${u.host}/ws?room=${encodeURIComponent(room)}`;
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}${inDiscord ? "/.proxy" : ""}/ws?room=${encodeURIComponent(room)}`;
}
