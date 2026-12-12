// Discord sign-in and save rules shared by both game servers (Node and Cloudflare): nothing here touches Node's
// file system, so it runs anywhere that has fetch and Web Crypto.

import { load, SAVE_SLOTS } from "../career/career";

export const MAX_SAVE_BYTES = 512 * 1024;
export const SNOWFLAKE = /^\d{5,25}$/;

/** Why a career save can't be stored in that slot, or null if it can (an empty body clears the slot). */
export function saveProblem(user: string, slot: number, body: string): string | null {
  if (!SNOWFLAKE.test(user)) return "bad user id";
  if (!Number.isInteger(slot) || slot < 1 || slot > SAVE_SLOTS) return "no such slot";
  if (!body) return null;
  if (new TextEncoder().encode(body).length > MAX_SAVE_BYTES) return "save too large";
  try {
    load(body);
  } catch {
    return "that isn't a career save";
  }
  return null;
}

/** Swaps the code from the Activity's sign-in for an access token. */
export async function exchangeCode(clientId: string, clientSecret: string, code: string): Promise<string | null> {
  const r = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "authorization_code", code }),
  });
  if (!r.ok) return null;
  const data = (await r.json()) as { access_token?: string };
  return data.access_token ?? null;
}

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(d)));
}

/** Turns a Discord access token into the user id it belongs to, if Discord issued it to this app. */
export class DiscordAuth {
  private cache = new Map<string, { id: string | null; until: number }>();

  constructor(
    private clientId: string,
    private fetcher: Fetcher = (u, i) => fetch(u, i),
    private ttl = 10 * 60_000,
    private max = 5000,
  ) {}

  async userId(token: string): Promise<string | null> {
    if (!this.clientId || !token || token.length > 200) return null;
    // the cache keys on a hash: tokens themselves are never kept
    const k = await sha256(token);
    const hit = this.cache.get(k);
    if (hit && hit.until > Date.now()) return hit.id;
    let id: string | null = null;
    const r = await this.fetcher("https://discord.com/api/oauth2/@me", { headers: { authorization: `Bearer ${token}` } });
    // Discord being down isn't the token's fault: throw (a 503 to the player) and don't remember it
    if (r.status >= 500 || r.status === 429) throw new Error(`discord answered ${r.status}`);
    if (r.ok) {
      const info = (await r.json()) as { application?: { id?: string }; user?: { id?: string } };
      const uid = info.user?.id;
      if (info.application?.id === this.clientId && typeof uid === "string" && SNOWFLAKE.test(uid)) id = uid;
    }
    if (this.cache.size >= this.max) this.cache.clear();
    // a bad token is remembered briefly too, so it can't be used to hammer Discord
    this.cache.set(k, { id, until: Date.now() + (id ? this.ttl : 60_000) });
    return id;
  }
}

export const bearer = (header: string | null | undefined): string => /^Bearer ([A-Za-z0-9._~+/=-]{10,200})$/.exec(header ?? "")?.[1] ?? "";
