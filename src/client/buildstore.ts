// Where a player's saved builds (lobby templates) live: in this browser outside Discord, and on the game server
// with their Discord account inside it, so they follow them to any device. Reads are synchronous from a cache.

import { MAX_TEMPLATES, cleanTemplateName, parseTemplates, type BuildTemplate } from "../net/templates";
import { load as lsLoad, save as lsSave } from "./store";

export interface BuildStore {
  readonly state: "loading" | "ready" | "error";
  /** One line on where the builds are kept. */
  readonly where: string;
  list(): BuildTemplate[];
  /** Adds a build, or replaces the one with the same name. Returns an error, or null. */
  put(t: BuildTemplate): string | null;
  remove(name: string): void;
}

const KEY = "hp.builds";

function upsert(list: BuildTemplate[], t: BuildTemplate): BuildTemplate[] | string {
  const name = cleanTemplateName(t.name);
  if (!name) return "give the build a name";
  const rest = list.filter((x) => x.name !== name);
  if (rest.length >= MAX_TEMPLATES) return `at most ${MAX_TEMPLATES} saved builds: delete one first`;
  // newest first
  return [{ name, loadout: structuredClone(t.loadout) }, ...rest];
}

export class LocalBuildStore implements BuildStore {
  readonly state = "ready";
  readonly where = "SAVED IN THIS BROWSER";
  private cache: BuildTemplate[] = parseTemplates(lsLoad(KEY) ?? "[]") ?? [];

  list(): BuildTemplate[] {
    return this.cache;
  }
  put(t: BuildTemplate): string | null {
    const next = upsert(this.cache, t);
    if (typeof next === "string") return next;
    this.cache = next;
    lsSave(KEY, JSON.stringify(next));
    return null;
  }
  remove(name: string): void {
    this.cache = this.cache.filter((x) => x.name !== name);
    lsSave(KEY, JSON.stringify(this.cache));
  }
}

/** On the game server: GET /api/builds for the list, PUT /api/builds with the whole list. */
export class RemoteBuildStore implements BuildStore {
  state: "loading" | "ready" | "error" = "loading";
  readonly where = "SAVED WITH YOUR DISCORD ACCOUNT";
  private cache: BuildTemplate[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private base: string,
    private token: string,
    private fetcher: typeof fetch = (...a) => fetch(...a),
  ) {
    void this.fetchAll();
  }

  private headers(): Record<string, string> {
    return { authorization: `Bearer ${this.token}`, "content-type": "application/json" };
  }

  private async fetchAll(): Promise<void> {
    try {
      const r = await this.fetcher(`${this.base}/builds`, { headers: this.headers(), cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { builds?: unknown };
      this.cache = parseTemplates(typeof j.builds === "string" ? j.builds : "[]") ?? [];
      this.state = "ready";
    } catch {
      this.state = "error";
    }
  }

  list(): BuildTemplate[] {
    return this.cache;
  }
  put(t: BuildTemplate): string | null {
    if (this.state === "loading") return "still loading your builds";
    const next = upsert(this.cache, t);
    if (typeof next === "string") return next;
    this.cache = next;
    this.schedule();
    return null;
  }
  remove(name: string): void {
    this.cache = this.cache.filter((x) => x.name !== name);
    this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), 600);
  }

  private async flush(): Promise<void> {
    try {
      const r = await this.fetcher(`${this.base}/builds`, { method: "PUT", headers: this.headers(), body: JSON.stringify(this.cache) });
      if (!r.ok && r.status >= 500) this.timer = setTimeout(() => void this.flush(), 5000);
    } catch {
      this.timer = setTimeout(() => void this.flush(), 5000);
    }
  }
}
