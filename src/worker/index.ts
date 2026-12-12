// HARDPOINT on Cloudflare Workers (free plan): the game server for the Discord Activity. It serves the built
// client, swaps Discord sign-in codes for tokens, runs one room per Activity instance in a Durable Object (the same
// Room class as the Node server), and keeps Discord players' career saves in another Durable Object per player.
// Inside Discord every request arrives through Discord's proxy, sometimes still carrying the "/.proxy" prefix, so
// every route accepts both forms. Deployed by Cloudflare from wrangler.jsonc; see docs/DISCORD_SETUP.md.

import { Room } from "../net/room";
import type { ClientMsg } from "../net/protocol";
import { SAVE_SLOTS } from "../career/career";
import { DiscordAuth, bearer, exchangeCode, saveProblem, MAX_SAVE_BYTES } from "../server/discord";
import { MAX_TEMPLATE_BYTES, templatesProblem } from "../net/templates";

// ------------------------------------------------------------------ the few Workers types used here

interface DurableObjectId {
  toString(): string;
}
interface DurableObjectStub {
  fetch(req: Request | string, init?: RequestInit): Promise<Response>;
}
interface DurableObjectNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): DurableObjectStub;
}
interface DurableObjectState {
  storage: {
    get<T>(keys: string[]): Promise<Map<string, T>>;
    put(key: string, value: unknown): Promise<void>;
    delete(key: string): Promise<boolean>;
  };
}
interface WorkerSocket {
  accept(): void;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "message", fn: (e: { data: unknown }) => void): void;
  addEventListener(type: "close" | "error", fn: () => void): void;
}
declare const WebSocketPair: { new (): { 0: WorkerSocket; 1: WorkerSocket } };

export interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  ROOMS: DurableObjectNamespace;
  SAVES: DurableObjectNamespace;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const stripProxy = (path: string) => path.replace(/^\/\.proxy(?=\/|$)/, "") || "/";

// one per isolate: it caches which token belongs to whom for a few minutes
let auth: DiscordAuth | null = null;
const authFor = (clientId: string) => (auth ??= new DiscordAuth(clientId));

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = stripProxy(url.pathname);
    const clientId = (env.DISCORD_CLIENT_ID ?? "").trim();
    const secret = (env.DISCORD_CLIENT_SECRET ?? "").trim();
    try {
      if (path === "/healthz") return json({ ok: true, discord: !!(clientId && secret) });
      if (path === "/api/config") return json({ discordClientId: clientId || null });
      if (path === "/api/token" && req.method === "POST") {
        if (!clientId || !secret) return json({ error: "Discord is not configured on this server" }, 503);
        let code = "";
        try {
          code = String(((await req.json()) as { code?: unknown }).code ?? "");
        } catch {
          return json({ error: "bad request" }, 400);
        }
        if (!code || code.length > 200) return json({ error: "missing code" }, 400);
        const token = await exchangeCode(clientId, secret, code);
        return token ? json({ access_token: token }) : json({ error: "token exchange failed" }, 502);
      }
      if (path === "/api/career" || path.startsWith("/api/career/")) return await career(req, env, path, clientId);
      if (path === "/api/builds") return await builds(req, env, clientId);
      if (path.startsWith("/api/")) return json({ error: "not found" }, 404);
      if (path === "/ws") {
        if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: "expected a websocket" }, 426);
        const room = (url.searchParams.get("room") ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
        if (!room) return json({ error: "missing room" }, 400);
        const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
        return await stub.fetch(new Request(`https://room/?room=${room}`, req));
      }
      // the game itself
      if (path !== url.pathname) {
        url.pathname = path;
        return await env.ASSETS.fetch(new Request(url.toString(), req));
      }
      return await env.ASSETS.fetch(req);
    } catch (err) {
      console.error(err);
      return json({ error: "server error" }, 500);
    }
  },
};

/** Career saves for Discord players: GET every slot, PUT one (an empty body clears it). */
async function career(req: Request, env: Env, path: string, clientId: string): Promise<Response> {
  if (!clientId) return json({ error: "Discord is not configured on this server" }, 503);
  const slot = /^\/api\/career\/(\d)$/.exec(path)?.[1];
  if (!(path === "/api/career" && req.method === "GET") && !(slot && req.method === "PUT")) return json({ error: "not found" }, 404);
  let user: string | null;
  try {
    user = await authFor(clientId).userId(bearer(req.headers.get("authorization")));
  } catch {
    return json({ error: "Discord can't be reached" }, 503);
  }
  if (!user) return json({ error: "sign in through Discord" }, 401);
  const stub = env.SAVES.get(env.SAVES.idFromName(user));
  if (!slot) return stub.fetch(`https://saves/?user=${user}`);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_SAVE_BYTES) return json({ error: "save too large" }, 413);
  const body = await req.text();
  return stub.fetch(`https://saves/?user=${user}&slot=${slot}`, { method: "PUT", body });
}

/** A Discord player's saved builds for lobbies: GET the list, PUT a new one (JSON). */
async function builds(req: Request, env: Env, clientId: string): Promise<Response> {
  if (!clientId) return json({ error: "Discord is not configured on this server" }, 503);
  if (req.method !== "GET" && req.method !== "PUT") return json({ error: "not found" }, 404);
  let user: string | null;
  try {
    user = await authFor(clientId).userId(bearer(req.headers.get("authorization")));
  } catch {
    return json({ error: "Discord can't be reached" }, 503);
  }
  if (!user) return json({ error: "sign in through Discord" }, 401);
  const stub = env.SAVES.get(env.SAVES.idFromName(user));
  if (req.method === "GET") return stub.fetch(`https://saves/?user=${user}&builds=1`);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_TEMPLATE_BYTES) return json({ error: "too many builds" }, 413);
  return stub.fetch(`https://saves/?user=${user}&builds=1`, { method: "PUT", body: await req.text() });
}

/** One match room: everyone in the same Activity instance connects to the same one. */
export class RoomObject {
  private room: Room | null = null;

  constructor(_state: DurableObjectState, _env: Env) {}

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: "expected a websocket" }, 426);
    const id = new URL(req.url).searchParams.get("room") || "room";
    const room = (this.room ??= new Room(id));
    const pair = new WebSocketPair();
    const client = pair[0], socket = pair[1];
    socket.accept();
    const connId = crypto.randomUUID();
    room.connect({
      id: connId,
      send: (m) => {
        try {
          socket.send(JSON.stringify(m));
        } catch {
          /* closing: its close event follows */
        }
      },
    });
    socket.addEventListener("message", (e) => {
      if (typeof e.data !== "string" || e.data.length > 16 * 1024) return;
      let msg: ClientMsg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      room.receive(connId, msg);
    });
    let gone = false;
    const leave = () => {
      if (gone) return;
      gone = true;
      try {
        socket.close(1000, "bye");
      } catch {
        /* already closed */
      }
      room.disconnect(connId);
      // everyone has gone: drop the room so the object can sleep (the next visitor starts a fresh lobby)
      if (room.empty) {
        room.dispose();
        if (this.room === room) this.room = null;
      }
    };
    socket.addEventListener("close", leave);
    socket.addEventListener("error", leave);
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }
}

/** One Discord player's career save slots. */
export class SavesObject {
  constructor(private state: DurableObjectState, _env: Env) {}

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const user = url.searchParams.get("user") ?? "";
    // saved builds sit beside the career slots, under one key
    if (url.searchParams.get("builds")) {
      if (req.method === "GET") {
        const got = await this.state.storage.get<string>(["builds"]);
        return json({ builds: got.get("builds") ?? "[]" });
      }
      const body = await req.text();
      const why = templatesProblem(body);
      if (why) return json({ error: why }, 400);
      await this.state.storage.put("builds", body);
      return json({ ok: true });
    }
    const keys = Array.from({ length: SAVE_SLOTS }, (_, i) => `slot${i + 1}`);
    if (req.method === "GET") {
      const got = await this.state.storage.get<string>(keys);
      return json({ slots: keys.map((k) => got.get(k) ?? null) });
    }
    const slot = Number(url.searchParams.get("slot"));
    const body = await req.text();
    const why = saveProblem(user, slot, body);
    if (why) return json({ error: why }, 400);
    if (body) await this.state.storage.put(`slot${slot}`, body);
    else await this.state.storage.delete(`slot${slot}`);
    return json({ ok: true });
  }
}
