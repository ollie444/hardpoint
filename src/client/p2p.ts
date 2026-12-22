// Online rooms with no game server. The host's browser runs the room (the same Room class the server and solo
// play use) and every other pilot connects to it directly over WebRTC. PeerJS's free signalling service introduces
// the browsers to each other, and a TURN relay carries the traffic when two networks can't reach each other.
//
// The public room list works the same way: whichever open copy of the game first claims a well-known peer id
// keeps the list, hosts of public rooms tell it about their rooms, and everyone else reads it. If that browser
// closes, the next one to notice claims the id and the hosts tell it again within a few seconds.

import { Peer, type DataConnection, type PeerOptions } from "peerjs";
import { Room } from "../net/room";
import { frame, Unframer } from "../net/frames";
import type { ClientMsg, RoomPhase, RoomSummary, ServerMsg } from "../net/protocol";
import type { GameMode } from "../engine";
import type { Connection, Status } from "./net";

/** Most people in one online room: pilots and spectators together. */
export const ROOM_CAPACITY = 6;

const PREFIX = ((import.meta.env.VITE_PEER_PREFIX as string | undefined) || "hardpoint-v1").replace(/[^A-Za-z0-9-]/g, "");
const DIRECTORY_ID = `${PREFIX}-directory`;
const roomPeerId = (code: string) => `${PREFIX}-room-${code}`;

const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const randomCode = () => Array.from({ length: 5 }, () => ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]).join("");
export const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);

/** The signalling service: PeerJS's free cloud unless the build names another (VITE_PEER_HOST and friends). */
function peerOptions(): PeerOptions {
  const env = import.meta.env;
  const o: PeerOptions = { debug: 0 };
  if (env.VITE_PEER_HOST) {
    o.host = env.VITE_PEER_HOST as string;
    if (env.VITE_PEER_PORT) o.port = Number(env.VITE_PEER_PORT);
    if (env.VITE_PEER_PATH) o.path = env.VITE_PEER_PATH as string;
    if (env.VITE_PEER_SECURE) o.secure = env.VITE_PEER_SECURE !== "0";
    if (env.VITE_PEER_KEY) o.key = env.VITE_PEER_KEY as string;
  }
  return o;
}

const newPeer = (id?: string) => (id ? new Peer(id, peerOptions()) : new Peer(peerOptions()));

type PeerErr = Error & { type?: string };

/**
 * A data channel carrying framed JSON. WebRTC can take a long time to notice that the other browser has gone (a
 * closed laptop, a killed tab), so both ends send something every few seconds and `heard` says when they last did.
 */
class Wire {
  private unframer: Unframer;
  private seq = 0;
  heard = Date.now();

  constructor(readonly dc: DataConnection, onMsg: (m: unknown) => void, limit?: number) {
    this.unframer = new Unframer(limit);
    dc.on("data", (d) => {
      this.heard = Date.now();
      const m = this.unframer.push(d);
      if (m && typeof m === "object") onMsg(m);
    });
  }

  send(msg: unknown): void {
    if (!this.dc.open) return;
    try {
      for (const piece of frame(msg, (this.seq++ % 46656).toString(36))) this.dc.send(piece);
    } catch {
      /* the channel closed under us: its close event follows */
    }
  }
}

const connectOptions = { serialization: "raw", reliable: true } as const;

/** How often each end of a link speaks up, and how long a silent link lives. */
const BEAT_MS = 5000;
const SILENT_MS = 20_000;

// ============================================================================================ hosting

/** You host: the room runs in this tab and the other pilots connect to it. */
export class PeerHostConnection implements Connection {
  onMessage: (msg: ServerMsg) => void = () => {};
  onStatus: (s: Status) => void = () => {};
  onFail: (why: string) => void = () => {};
  readonly local = false;
  room: Room | null = null;
  code = "";
  private peer: Peer | null = null;
  private guests = new Map<string, { wire: Wire; playerId: string | null; joined: boolean; budget: number; at: number }>();
  private closed = false;
  private tries = 0;
  private lastListing = "";
  private watchdog: ReturnType<typeof setInterval>;
  private readonly unload = () => this.close();

  constructor(private hello: Extract<ClientMsg, { type: "hello" }>, private listed: boolean, private lobby: Lobby) {
    this.claim();
    window.addEventListener("pagehide", this.unload);
    // guests ping every few seconds: one that falls silent has gone (the room's autopilot takes over its mech)
    this.watchdog = setInterval(() => {
      const now = Date.now();
      for (const g of this.guests.values()) if (now - g.wire.heard > SILENT_MS + 10_000) g.wire.dc.close();
    }, BEAT_MS);
  }

  private claim(): void {
    this.onStatus("connecting");
    const code = randomCode();
    const peer = newPeer(roomPeerId(code));
    this.peer = peer;
    peer.on("open", () => {
      if (this.closed) return;
      this.code = code;
      const room = new Room(code);
      this.room = room;
      room.connect({
        id: "host",
        send: (m) =>
          queueMicrotask(() => {
            if (this.closed) return;
            this.onMessage(m);
            this.publish();
          }),
      });
      room.receive("host", this.hello);
      room.receive("host", { type: "settings", settings: { listed: this.listed } });
      this.onStatus("open");
    });
    peer.on("connection", (dc) => this.accept(dc));
    // the signalling link dropped: pilots already here keep playing; reconnect so new ones can join
    peer.on("disconnected", () => setTimeout(() => !this.closed && !peer.destroyed && peer.disconnected && peer.reconnect(), 3000));
    peer.on("error", (err: PeerErr) => {
      if (this.closed) return;
      if (this.room) return; // after the room opened, errors are about single guests or a passing signalling blip
      peer.destroy();
      if (err.type === "unavailable-id" && this.tries++ < 5) return this.claim(); // that code is taken: try another
      this.fail(
        err.type === "browser-incompatible"
          ? "THIS BROWSER CAN'T HOST ONLINE ROOMS (NO WEBRTC)."
          : "CAN'T REACH THE MATCHMAKING SERVICE. CHECK YOUR CONNECTION AND TRY AGAIN.",
      );
    });
  }

  private accept(dc: DataConnection): void {
    const room = this.room;
    if (!room || this.closed) return void dc.close();
    const id = `g:${dc.connectionId}`;
    // a guest sends small orders, never megabytes
    const wire = new Wire(dc, (m) => this.fromGuest(id, m as ClientMsg), 64 * 1024);
    const g = { wire, playerId: null as string | null, joined: false, budget: 60, at: Date.now() };
    this.guests.set(id, g);
    const hush = setTimeout(() => !g.joined && dc.close(), 20_000); // never said hello
    const gone = () => {
      clearTimeout(hush);
      if (this.guests.get(id) !== g) return;
      this.guests.delete(id);
      if (g.joined) room.disconnect(id);
    };
    dc.on("close", gone);
    dc.on("error", gone);
  }

  private fromGuest(id: string, msg: ClientMsg): void {
    const g = this.guests.get(id), room = this.room;
    if (!g || !room || !msg || typeof msg.type !== "string") return;
    // a rate limit: 60 messages to spend, 20 more each second
    const now = Date.now();
    g.budget = Math.min(60, g.budget + ((now - g.at) / 1000) * 20);
    g.at = now;
    if (g.budget < 1) return;
    g.budget--;
    if (g.joined) return room.receive(id, msg);
    if (msg.type !== "hello") return;
    const playerId = String(msg.playerId ?? "").slice(0, 64);
    if (!playerId) return void g.wire.dc.close();
    const here = room.people();
    // the same pilot again (a reconnect, or a second tab): the old link gives way
    const old = [...this.guests].find(([oid, o]) => oid !== id && o.playerId === playerId);
    if (!here.has(playerId) && here.size >= ROOM_CAPACITY) {
      g.wire.send({ type: "kick", reason: `THIS ROOM IS FULL (${ROOM_CAPACITY} OF ${ROOM_CAPACITY}).` });
      setTimeout(() => g.wire.dc.close(), 800);
      return;
    }
    g.playerId = playerId;
    g.joined = true;
    room.connect({ id, send: (m) => g.wire.send(m) });
    room.receive(id, msg);
    if (old) {
      this.guests.delete(old[0]);
      room.disconnect(old[0]);
      old[1].wire.dc.close();
    }
  }

  /** Keep the public room list up to date (the list's own link sends a heartbeat). */
  private publish(): void {
    if (!this.room || this.closed) return;
    const s = this.room.summary();
    const listing = s.listed ? toListing(this.code, s) : null;
    const key = JSON.stringify(listing);
    if (key === this.lastListing) return;
    this.lastListing = key;
    this.lobby.publish(listing);
  }

  private fail(why: string): void {
    if (this.closed) return;
    this.close();
    this.onFail(why);
  }

  send(msg: ClientMsg): void {
    if (!this.closed) this.room?.receive("host", msg);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener("pagehide", this.unload);
    clearInterval(this.watchdog);
    this.lobby.publish(null);
    for (const g of this.guests.values()) g.wire.send({ type: "bye" });
    const peer = this.peer;
    // let the goodbyes go out before the channels close
    setTimeout(() => {
      for (const g of this.guests.values()) g.wire.dc.close();
      this.guests.clear();
      peer?.destroy();
    }, 300);
    this.room?.dispose();
  }
}

// ============================================================================================ joining

/** You join someone else's room by its code. */
export class PeerGuestConnection implements Connection {
  onMessage: (msg: ServerMsg) => void = () => {};
  onStatus: (s: Status) => void = () => {};
  onFail: (why: string) => void = () => {};
  readonly local = false;
  private peer: Peer | null = null;
  private wire: Wire | null = null;
  private closed = false;
  private everOpen = false;
  private retries = 0;
  private queue: ClientMsg[] = [];
  private timeout: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly code: string, private hello: Extract<ClientMsg, { type: "hello" }>) {
    this.open();
  }

  private open(): void {
    if (this.closed) return;
    this.onStatus("connecting");
    if (!this.peer || this.peer.destroyed) {
      const peer = newPeer();
      this.peer = peer;
      peer.on("open", () => this.dial());
      peer.on("disconnected", () => setTimeout(() => !this.closed && !peer.destroyed && peer.disconnected && peer.reconnect(), 2000));
      peer.on("error", (err: PeerErr) => this.peerError(err));
    } else if (this.peer.open) this.dial();
    else if (this.peer.disconnected) this.peer.reconnect();
  }

  private dial(): void {
    if (this.closed || !this.peer) return;
    if (this.wire?.dc.open) return;
    const dc = this.peer.connect(roomPeerId(this.code), connectOptions);
    if (!dc) return this.lost();
    const wire = new Wire(dc, (m) => this.fromHost(m as ServerMsg | { type: "kick"; reason: string } | { type: "bye" }));
    this.wire = wire;
    // WebRTC can hang while it looks for a route: give it a while, then try again
    this.setTimeout(20_000, () => {
      if (this.wire === wire && !dc.open) {
        this.lost();
        dc.close();
      }
    });
    let beat: ReturnType<typeof setInterval> | null = null;
    dc.on("open", () => {
      if (this.closed || this.wire !== wire) return void dc.close();
      this.clearTimeout();
      this.everOpen = true;
      this.retries = 0;
      wire.heard = Date.now();
      wire.send(this.hello);
      for (const m of this.queue.splice(0)) wire.send(m);
      this.onStatus("open");
      // ping the host; if it stops answering, it has gone
      beat = setInterval(() => {
        if (this.wire !== wire) return beat && clearInterval(beat);
        if (Date.now() - wire.heard > SILENT_MS) {
          this.lost();
          return dc.close();
        }
        wire.send({ type: "ping", t: Date.now() });
      }, BEAT_MS);
    });
    const gone = () => {
      if (beat) clearInterval(beat);
      if (this.wire === wire) this.lost();
    };
    dc.on("close", gone);
    dc.on("error", gone);
  }

  private fromHost(m: ServerMsg | { type: "kick"; reason: string } | { type: "bye" }): void {
    if (this.closed) return;
    if (m.type === "kick") return this.fail(String(m.reason ?? "THE HOST TURNED YOU AWAY.").toUpperCase().slice(0, 120));
    if (m.type === "bye") return this.fail("THE HOST CLOSED THE ROOM.");
    if (m.type === "pong") return;
    this.onMessage(m);
  }

  private peerError(err: PeerErr): void {
    if (this.closed) return;
    if (err.type === "peer-unavailable") {
      // we only dial again once the game link has gone quiet: if the host isn't on the service either, it has left
      return this.fail(this.everOpen ? "THE HOST HAS GONE: THEIR BROWSER CLOSED OR LOST ITS CONNECTION." : `NO ROOM ${this.code}. CHECK THE CODE, OR THE HOST MAY HAVE LEFT.`);
    }
    if (err.type === "browser-incompatible") return this.fail("THIS BROWSER CAN'T JOIN ONLINE ROOMS (NO WEBRTC).");
    if (["network", "server-error", "socket-error", "socket-closed"].includes(err.type ?? "")) {
      if (!this.everOpen) return this.fail("CAN'T REACH THE MATCHMAKING SERVICE. CHECK YOUR CONNECTION AND TRY AGAIN.");
      // the game link may well be fine: only the introductions are down
      return;
    }
  }

  /** The link to the host dropped: try again a few times (the room keeps your seat), then give up. */
  private lost(): void {
    if (this.closed) return;
    this.clearTimeout();
    this.wire = null;
    this.onStatus("closed");
    if (this.retries >= (this.everOpen ? 6 : 1)) {
      return this.fail(this.everOpen ? "LOST THE LINK TO THE HOST." : "COULDN'T LINK UP WITH THE HOST. ONE OF YOUR NETWORKS MAY BE BLOCKING IT.");
    }
    const wait = Math.min(6000, 1000 * 2 ** this.retries++);
    this.setTimeout(wait, () => this.open());
  }

  private setTimeout(ms: number, fn: () => void): void {
    this.clearTimeout();
    this.timeout = setTimeout(fn, ms);
  }

  private clearTimeout(): void {
    if (this.timeout) clearTimeout(this.timeout);
    this.timeout = null;
  }

  private fail(why: string): void {
    if (this.closed) return;
    this.close();
    this.onFail(why);
  }

  send(msg: ClientMsg): void {
    if (this.wire?.dc.open) this.wire.send(msg);
    else if (msg.type !== "ping" && msg.type !== "hello") this.queue.push(msg);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearTimeout();
    const peer = this.peer, dc = this.wire?.dc;
    this.wire = null;
    dc?.close();
    setTimeout(() => peer?.destroy(), 200);
  }
}

// ============================================================================================ the room list

export interface Listing {
  code: string;
  host: string;
  people: number;
  seats: number;
  phase: RoomPhase;
  mode: GameMode;
  venue: string;
  garage: "standard" | "open";
}

function toListing(code: string, s: RoomSummary): Listing {
  return { code, host: s.hostName, people: s.people, seats: s.seats, phase: s.phase, mode: s.mode, venue: s.venue, garage: s.garage };
}

const PHASES: RoomPhase[] = ["lobby", "planning", "resolving", "over"];

/** A listing from someone else's browser: keep only what fits. */
export function cleanListing(raw: unknown): Listing | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const code = cleanCode(String(r.code ?? ""));
  if (code.length < 4) return null;
  const num = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  return {
    code,
    host: String(r.host ?? "")
      .toUpperCase()
      .replace(/[^A-Z0-9 \-!?.]/g, "")
      .trim()
      .slice(0, 12) || "PILOT",
    people: num(r.people, ROOM_CAPACITY),
    seats: num(r.seats, 6),
    phase: PHASES.includes(r.phase as RoomPhase) ? (r.phase as RoomPhase) : "lobby",
    mode: r.mode === "classic" ? "classic" : "cards",
    venue: String(r.venue ?? "").replace(/[^a-z0-9-]/g, "").slice(0, 24),
    garage: r.garage === "open" ? "open" : "standard",
  };
}

/** Open rooms first, then the busiest. */
function sortRooms(rooms: Listing[]): Listing[] {
  const rank = (l: Listing) => (l.people >= ROOM_CAPACITY ? 2 : l.phase === "lobby" ? 0 : 1);
  return rooms.sort((a, b) => rank(a) - rank(b) || b.people - a.people || a.code.localeCompare(b.code));
}

type LobbyStatus = "connecting" | "ready" | "down";
type LobbyMsg = { type: "publish"; listing: unknown } | { type: "unpublish" } | { type: "rooms"; rooms: unknown[] };

const LISTING_TTL_MS = 45_000;
const MAX_LISTINGS = 100;

/**
 * The public room list. Every open copy of the game runs one: it either keeps the list (if it got the directory id
 * first) or reads it from whoever does.
 */
export class Lobby {
  rooms: Listing[] = [];
  status: LobbyStatus = "connecting";
  private started = false;
  private mine: Listing | null = null;
  // reading the list from another browser
  private client: Peer | null = null;
  private link: Wire | null = null;
  // keeping the list ourselves
  private server: Peer | null = null;
  private held = new Map<string, { wire: Wire | null; listing: Listing; seen: number }>();
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  /** Nobody is looking at the list (career and solo play): a failed connection waits instead of trying again. */
  private paused = false;
  private waiting = false;

  /** Set while the room list isn't on show. Links that work stay up; broken ones are mended once it's needed. */
  set quiet(on: boolean) {
    if (on === this.paused) return;
    this.paused = on;
    if (!on && this.waiting) {
      this.waiting = false;
      this.claim();
    }
  }

  /** Start looking for public rooms (once; it keeps going while the page is open). */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.claim();
    setInterval(() => this.sweep(), BEAT_MS);
    window.addEventListener("pagehide", () => {
      this.server?.destroy();
      this.client?.destroy();
    });
  }

  /** Your hosted room's line in the list, or null to take it down. */
  publish(listing: Listing | null): void {
    this.mine = listing;
    if (this.server?.open) {
      if (listing) this.held.set("self", { wire: null, listing, seen: Date.now() });
      else this.held.delete("self");
      this.schedulePush();
    } else if (this.link?.dc.open) this.link.send(listing ? { type: "publish", listing } : { type: "unpublish" });
  }

  /** Try to become the keeper of the list; if someone already is, read it from them. */
  private claim(): void {
    this.retryTimer = null;
    if (this.server && !this.server.destroyed) return;
    const peer = newPeer(DIRECTORY_ID);
    this.server = peer;
    let opened = false;
    peer.on("open", () => {
      opened = true;
      this.failures = 0;
      this.status = "ready";
      this.dropClient();
      this.held.clear();
      if (this.mine) this.held.set("self", { wire: null, listing: this.mine, seen: Date.now() });
      this.schedulePush();
    });
    peer.on("connection", (dc) => this.serve(dc));
    peer.on("disconnected", () => setTimeout(() => !peer.destroyed && peer.disconnected && peer.reconnect(), 2000));
    peer.on("error", (err: PeerErr) => {
      if (err.type === "unavailable-id") {
        if (opened) return this.abdicate(); // lost the id while reconnecting: someone else keeps the list now
        peer.destroy();
        if (this.server === peer) this.server = null;
        return this.read();
      }
      if (!opened && ["network", "server-error", "socket-error", "socket-closed", "browser-incompatible"].includes(err.type ?? "")) {
        peer.destroy();
        if (this.server === peer) this.server = null;
        this.status = "down";
        this.retryLater();
      }
    });
  }

  /** Someone else holds the directory id now: hand over to them. */
  private abdicate(): void {
    const peer = this.server;
    this.server = null;
    for (const h of this.held.values()) h.wire?.dc.close();
    this.held.clear();
    peer?.destroy();
    this.read();
  }

  // ---------------------------------------------------------------- keeping the list

  private serve(dc: DataConnection): void {
    const id = dc.connectionId;
    const wire = new Wire(dc, (raw) => {
      const m = raw as LobbyMsg;
      if (m.type === "publish") {
        const listing = cleanListing(m.listing);
        if (!listing) return;
        // one listing per code: a host who reconnects replaces their old line
        for (const [k, h] of this.held) if (k !== id && h.listing.code === listing.code && k !== "self") this.held.delete(k);
        if (!this.held.has(id) && this.held.size >= MAX_LISTINGS) return;
        this.held.set(id, { wire, listing, seen: Date.now() });
        this.schedulePush();
      } else if (m.type === "unpublish") {
        if (this.held.delete(id)) this.schedulePush();
      }
    }, 16 * 1024);
    this.readers.set(id, wire);
    dc.on("open", () => wire.send({ type: "rooms", rooms: this.list() }));
    const gone = () => {
      this.readers.delete(id);
      if (this.held.delete(id)) this.schedulePush();
    };
    dc.on("close", gone);
    dc.on("error", gone);
  }

  private readers = new Map<string, Wire>();

  private list(): Listing[] {
    return sortRooms([...this.held.values()].map((h) => h.listing));
  }

  private schedulePush(): void {
    if (this.pushTimer) return;
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      const rooms = this.list();
      this.rooms = rooms;
      for (const w of this.readers.values()) w.send({ type: "rooms", rooms });
    }, 250);
  }

  private sweep(): void {
    if (!this.server?.open) return;
    const now = Date.now();
    // the list goes out to every reader now and then: it doubles as the keeper's heartbeat
    for (const w of this.readers.values()) {
      if (now - w.heard > SILENT_MS * 2) w.dc.close();
      else w.send({ type: "rooms", rooms: this.rooms });
    }
    let changed = false;
    for (const [k, h] of this.held)
      if (k !== "self" && now - h.seen > LISTING_TTL_MS) {
        this.held.delete(k);
        changed = true;
      }
    if (changed) this.schedulePush();
  }

  // ---------------------------------------------------------------- reading the list

  private read(): void {
    if (!this.client || this.client.destroyed) {
      const peer = newPeer();
      this.client = peer;
      peer.on("open", () => this.dialDirectory());
      peer.on("disconnected", () => setTimeout(() => !peer.destroyed && peer.disconnected && peer.reconnect(), 2000));
      peer.on("error", (err: PeerErr) => {
        if (err.type === "peer-unavailable") return this.readerLost(); // the keeper just left: claim the id
        if (["network", "server-error", "socket-error", "socket-closed", "browser-incompatible"].includes(err.type ?? "") && !peer.open) {
          peer.destroy();
          this.client = null;
          this.status = "down";
          this.retryLater();
        }
      });
    } else if (this.client.open) this.dialDirectory();
  }

  private dialDirectory(): void {
    if (!this.client?.open || this.link?.dc.open) return;
    const dc = this.client.connect(DIRECTORY_ID, connectOptions);
    if (!dc) return this.readerLost();
    const wire = new Wire(dc, (raw) => {
      const m = raw as LobbyMsg;
      if (m.type === "rooms" && Array.isArray(m.rooms)) this.rooms = sortRooms(m.rooms.slice(0, MAX_LISTINGS).map(cleanListing).filter((l): l is Listing => !!l));
    }, 1 << 20);
    this.link = wire;
    const stuck = setTimeout(() => this.link === wire && !dc.open && (dc.close(), this.readerLost()), 15_000);
    dc.on("open", () => {
      clearTimeout(stuck);
      wire.heard = Date.now();
      // the browser often sees the keeper vanish well before the heartbeat does
      dc.peerConnection?.addEventListener("connectionstatechange", () => {
        const s = dc.peerConnection?.connectionState;
        if ((s === "disconnected" || s === "failed") && this.link === wire) this.readerLost();
      });
      this.failures = 0;
      this.status = "ready";
      if (this.mine) wire.send({ type: "publish", listing: this.mine });
    });
    // speak up now and then (a host's listing doubles as its heartbeat); a keeper that stops answering has gone
    const beat = setInterval(() => {
      if (this.link !== wire) return clearInterval(beat);
      if (!dc.open) return;
      if (Date.now() - wire.heard > SILENT_MS - BEAT_MS) {
        clearInterval(beat);
        return this.readerLost();
      }
      wire.send(this.mine ? { type: "publish", listing: this.mine } : { type: "ping" });
    }, BEAT_MS);
    const gone = () => {
      clearTimeout(stuck);
      if (this.link === wire) this.readerLost();
    };
    dc.on("close", gone);
    dc.on("error", gone);
  }

  /** The keeper of the list went away (or never answered): after a short random wait, try to take over. */
  private readerLost(): void {
    this.link?.dc.close();
    this.link = null;
    this.failures++;
    this.retryLater(300 + Math.random() * 1500);
  }

  private retryLater(ms = Math.min(30_000, 2000 * 2 ** Math.min(4, this.failures++))): void {
    if (this.retryTimer) return;
    if (this.paused && !this.mine) {
      this.waiting = true;
      return;
    }
    this.retryTimer = setTimeout(() => {
      if (this.paused && !this.mine) {
        this.retryTimer = null;
        this.waiting = true;
      } else this.claim();
    }, ms);
  }

  private dropClient(): void {
    this.link?.dc.close();
    this.link = null;
    this.client?.destroy();
    this.client = null;
  }
}

/** The one room list for this page. */
export const lobby = new Lobby();
