// HARDPOINT game server: serves the built client, exchanges Discord OAuth codes, and hosts match rooms over
// WebSockets. Inside Discord every request arrives through Discord's proxy, sometimes still carrying the
// "/.proxy" prefix, so every route accepts both forms.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import { Room } from "../net/room";
import type { ClientMsg } from "../net/protocol";
import { SaveStore, DiscordAuth, MAX_SAVE_BYTES, bearer } from "./saves";
import { exchangeCode } from "./discord";
import { MAX_TEMPLATE_BYTES } from "../net/templates";

const PORT = Number(process.env.PORT ?? 8787);
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? "dist");
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID ?? "";
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET ?? "";
const DATA_DIR = resolve(process.env.DATA_DIR ?? "data");
const ROOM_IDLE_MS = 10 * 60_000;
const MAX_ROOMS = 500;

const rooms = new Map<string, Room>();
const saves = new SaveStore(DATA_DIR);
const auth = new DiscordAuth(DISCORD_CLIENT_ID);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

const stripProxy = (path: string) => path.replace(/^\/\.proxy(?=\/|$)/, "") || "/";

function json(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage, limit = 8192): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new Error("body too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function exchangeToken(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET) return json(res, 503, { error: "Discord is not configured on this server" });
  let code = "";
  try {
    code = String(JSON.parse(await readBody(req)).code ?? "");
  } catch {
    return json(res, 400, { error: "bad request" });
  }
  if (!code) return json(res, 400, { error: "missing code" });
  const token = await exchangeCode(DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, code);
  if (!token) return json(res, 502, { error: "token exchange failed" });
  json(res, 200, { access_token: token });
}

/** Career saves for Discord players: GET every slot, PUT one (an empty body clears it). */
async function careerApi(req: IncomingMessage, res: ServerResponse, slot: number | null): Promise<void> {
  if (!DISCORD_CLIENT_ID) return json(res, 503, { error: "Discord is not configured on this server" });
  let user: string | null;
  try {
    user = await auth.userId(bearer(req.headers.authorization));
  } catch {
    return json(res, 503, { error: "Discord can't be reached" });
  }
  if (!user) return json(res, 401, { error: "sign in through Discord" });
  if (slot === null) return json(res, 200, { slots: await saves.list(user) });
  let body: string;
  try {
    body = await readBody(req, MAX_SAVE_BYTES);
  } catch {
    return json(res, 413, { error: "save too large" });
  }
  const why = await saves.put(user, slot, body);
  if (why) return json(res, 400, { error: why });
  json(res, 200, { ok: true });
}

/** A Discord player's saved builds for lobbies: GET the list, PUT a new one (JSON). */
async function buildsApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!DISCORD_CLIENT_ID) return json(res, 503, { error: "Discord is not configured on this server" });
  let user: string | null;
  try {
    user = await auth.userId(bearer(req.headers.authorization));
  } catch {
    return json(res, 503, { error: "Discord can't be reached" });
  }
  if (!user) return json(res, 401, { error: "sign in through Discord" });
  if (req.method === "GET") return json(res, 200, { builds: await saves.builds(user) });
  let body: string;
  try {
    body = await readBody(req, MAX_TEMPLATE_BYTES);
  } catch {
    return json(res, 413, { error: "too many builds" });
  }
  const why = await saves.putBuilds(user, body);
  if (why) return json(res, 400, { error: why });
  json(res, 200, { ok: true });
}

async function serveStatic(path: string, res: ServerResponse): Promise<void> {
  const safe = normalize(decodeURIComponent(path)).replace(/^(\.\.[/\\])+/, "");
  let file = join(STATIC_DIR, safe);
  if (!file.startsWith(STATIC_DIR)) return json(res, 403, { error: "forbidden" });
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
  } catch {
    file = join(STATIC_DIR, "index.html"); // single-page app fallback
  }
  try {
    const body = await readFile(file);
    const hashed = /assets\//.test(file);
    res.writeHead(200, {
      "content-type": MIME[extname(file)] ?? "application/octet-stream",
      "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
    });
    res.end(body);
  } catch {
    json(res, 404, { error: "not found" });
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const path = stripProxy(url.pathname);
  try {
    if (path === "/healthz") return json(res, 200, { ok: true, rooms: rooms.size });
    if (path === "/api/config") return json(res, 200, { discordClientId: DISCORD_CLIENT_ID || null });
    if (path === "/api/token" && req.method === "POST") return await exchangeToken(req, res);
    if (path === "/api/career" && req.method === "GET") return await careerApi(req, res, null);
    const slot = /^\/api\/career\/(\d)$/.exec(path);
    if (slot && req.method === "PUT") return await careerApi(req, res, Number(slot[1]));
    if (path === "/api/builds" && (req.method === "GET" || req.method === "PUT")) return await buildsApi(req, res);
    if (path.startsWith("/api/")) return json(res, 404, { error: "not found" });
    if (req.method === "GET" || req.method === "HEAD") return await serveStatic(path, res);
    json(res, 405, { error: "method not allowed" });
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: "server error" });
  }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (stripProxy(url.pathname) !== "/ws") return socket.destroy();
  const roomId = (url.searchParams.get("room") ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  if (!roomId) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => joinRoom(ws, roomId));
});

function joinRoom(ws: WebSocket, roomId: string): void {
  let room = rooms.get(roomId);
  if (!room) {
    if (rooms.size >= MAX_ROOMS) return ws.close(1013, "server full");
    room = new Room(roomId);
    rooms.set(roomId, room);
  }
  const r = room;
  const connId = randomUUID();
  r.connect({ id: connId, send: (msg) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg)) });
  let alive = true;
  ws.on("pong", () => (alive = true));
  const beat = setInterval(() => {
    if (!alive) return ws.terminate();
    alive = false;
    ws.ping();
  }, 20_000);
  ws.on("message", (data) => {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    r.receive(connId, msg);
  });
  ws.on("close", () => {
    clearInterval(beat);
    r.disconnect(connId);
  });
}

setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms)
    if (room.empty && now - room.lastActive > ROOM_IDLE_MS) {
      room.dispose();
      rooms.delete(id);
    }
}, 60_000).unref();

server.listen(PORT, () => {
  console.log(`HARDPOINT server on :${PORT} (static: ${STATIC_DIR}, saves: ${DATA_DIR}, discord: ${DISCORD_CLIENT_ID ? "on" : "off"})`);
});
