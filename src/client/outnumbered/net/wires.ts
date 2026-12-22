// Three ways to reach the other pages: the shared room of a claude.ai artifact, browser to browser with PeerJS, and
// between two tabs of one browser.

import type { Wire } from "./link";
import { mesh, type End } from "./mesh";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
export const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
const newId = () => Math.random().toString(36).slice(2, 10);
/** Silent this long, a page has gone. */
const GONE = 5000;

// ---- the room of an artifact ----

interface RoomPeer { peer: string; isMe: boolean; presence?: Record<string, unknown> }
interface RoomCalls {
  presence(patch: Record<string, unknown>): unknown;
  peers(): RoomPeer[];
  onPeers(fn: (e: { peers: RoomPeer[] }) => void): unknown;
}
export interface Room extends RoomCalls { join(name: string): Promise<RoomCalls & { leave(): unknown }> }
/** The room of the page, or null where there is none. */
export async function findRoom(): Promise<Room | null> {
  const claude = (window as unknown as { claude?: { use?: (name: string) => Promise<unknown> } }).claude;
  try { return claude?.use ? ((await claude.use("room")) as Room | null) : null; } catch { return null; }
}
const quietly = (x: unknown) => { (x as Promise<unknown> | undefined)?.catch?.(() => {}); };
/** A room holds 4 KiB from each page, counted as JSON, where every quote inside a text takes two bytes. So quotes go as
 *  backticks, and backticks as quotes. The same again undoes it. */
export const flip = (text: string): string => text.replace(/["`]/g, (c) => (c === '"' ? "`" : '"'));
export async function roomWire(room: Room, code: string): Promise<Wire> {
  const party = await room.join(`party-${code.toLowerCase()}`);
  let all: RoomPeer[] = party.peers() ?? [];
  party.onPeers((e) => { all = e.peers; });
  for (let i = 0; i < 100 && !all.some((p) => p.isMe); i++) { await new Promise((r) => setTimeout(r, 60)); all = party.peers() ?? all; }
  return {
    me: all.find((p) => p.isMe)?.peer ?? newId(),
    put: (text) => { try { quietly(party.presence({ o: flip(text) })); } catch { /* too fast, or gone: the next one says it again */ } },
    peers: () => all.filter((p) => !p.isMe && typeof p.presence?.o === "string").map((p) => ({ id: p.peer, text: flip(p.presence!.o as string) })),
    close: () => quietly(party.leave()),
  };
}
/** Parties that say they are open, on the room everyone with the page is in. */
export interface Open { code: string; name: string; n: number; busy: boolean }
export class Board {
  open: Open[] = [];
  here = 1;
  constructor(private room: Room, changed: () => void) {
    const read = (peers: RoomPeer[]) => {
      this.here = peers.length;
      this.open = peers.filter((p) => !p.isMe).map((p) => p.presence?.party).filter((p): p is string => typeof p === "string" && p.length < 60).map((p) => p.split("|")).filter((p) => p.length === 4 && cleanCode(p[0]).length === 4)
        .map(([code, name, n, busy]) => ({ code: cleanCode(code), name: name.slice(0, 16), n: Math.max(1, Math.min(4, Number(n) || 1)), busy: busy === "1" }));
      changed();
    };
    room.onPeers((e) => read(e.peers));
    read(room.peers() ?? []);
  }
  tell(mine: Open | null): void {
    try { quietly(this.room.presence({ party: mine ? [mine.code, mine.name.replace(/\|/g, ""), mine.n, mine.busy ? 1 : 0].join("|") : "" })); } catch { /* not now */ }
  }
}

// ---- browser to browser ----

const PREFIX = `${((import.meta.env?.VITE_PEER_PREFIX as string | undefined) || "hardpoint-v1").replace(/[^A-Za-z0-9-]/g, "")}-outnumbered-`;
export async function peerWire(code: string, begin: boolean): Promise<Wire> {
  const [{ Peer }, { peerOptions }] = await Promise.all([import("peerjs"), import("../../peer-options")]);
  return mesh(PREFIX + code, begin, (id) => new Peer(id, peerOptions()) as unknown as End, newId());
}

// ---- two tabs ----

export function tabWire(code: string): Wire {
  const me = newId(), channel = new BroadcastChannel(`outnumbered-${code}`), texts = new Map<string, { text: string; at: number }>();
  channel.onmessage = (e: MessageEvent<{ id: string; text: string | null }>) => { const { id, text } = e.data ?? {}; if (typeof text === "string") texts.set(id, { text, at: performance.now() }); else texts.delete(id); };
  const bye = () => channel.postMessage({ id: me, text: null });
  addEventListener("pagehide", bye);
  return {
    me,
    put: (text) => channel.postMessage({ id: me, text }),
    peers: () => { const now = performance.now(); for (const [id, t] of texts) if (now - t.at > GONE) texts.delete(id); return [...texts].map(([id, t]) => ({ id, text: t.text })); },
    close: () => { bye(); removeEventListener("pagehide", bye); channel.close(); },
  };
}
