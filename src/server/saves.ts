// Career saves for Discord players, kept on the game server: one file per save slot under
// <data dir>/careers/<discord user id>/<slot>.json. A save is only stored if the career code can read it,
// and every request must carry a Discord access token issued to this app, which says whose saves they are.

import { mkdir, readFile, writeFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { load, SAVE_SLOTS } from "../career/career";

export const MAX_SAVE_BYTES = 512 * 1024;
const SNOWFLAKE = /^\d{5,25}$/;

export class SaveStore {
  constructor(private dir: string) {}

  private file(user: string, slot: number): string {
    return join(this.dir, "careers", user, `${slot}.json`);
  }

  /** Every slot's save text, or null for an empty slot. */
  async list(user: string): Promise<(string | null)[]> {
    if (!SNOWFLAKE.test(user)) throw new Error("bad user id");
    const out: (string | null)[] = [];
    for (let s = 1; s <= SAVE_SLOTS; s++) out.push(await readFile(this.file(user, s), "utf8").catch(() => null));
    return out;
  }

  /** Stores a save (an empty body clears the slot). Returns why it was refused, or null. */
  async put(user: string, slot: number, body: string): Promise<string | null> {
    if (!SNOWFLAKE.test(user)) return "bad user id";
    if (!Number.isInteger(slot) || slot < 1 || slot > SAVE_SLOTS) return "no such slot";
    const file = this.file(user, slot);
    if (!body) {
      await unlink(file).catch(() => {});
      return null;
    }
    if (Buffer.byteLength(body) > MAX_SAVE_BYTES) return "save too large";
    try {
      load(body);
    } catch {
      return "that isn't a career save";
    }
    await mkdir(join(this.dir, "careers", user), { recursive: true });
    // write then rename, so a crash never leaves half a save
    const tmp = `${file}.${randomUUID()}.tmp`;
    await writeFile(tmp, body, "utf8");
    await rename(tmp, file);
    return null;
  }
}

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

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
    const k = createHash("sha256").update(token).digest("base64");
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

export const bearer = (header: string | undefined): string => /^Bearer ([A-Za-z0-9._~+/=-]{10,200})$/.exec(header ?? "")?.[1] ?? "";
