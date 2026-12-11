// Where career saves live. Outside Discord they stay in this browser's storage; Discord players keep theirs
// on the game server, tied to their Discord account, so they follow them to any device. Both keep the raw
// save text in memory: the career screens read it every frame.

import { SAVE_SLOTS, saveKey } from "../career/career";
import { load as lsLoad, save as lsSave } from "./store";

export type StoreState = "loading" | "ready" | "error";

export interface CareerStore {
  /** Saves can only be read (and new ones made) once this is "ready". */
  readonly state: StoreState;
  /** Shown under the slots. */
  readonly where: string;
  /** Why the last load or save failed, if it did. */
  readonly problem: string;
  get(slot: number): string | null;
  /** Writes a save; an empty string clears the slot. */
  set(slot: number, raw: string): void;
  /** Keeps a save we couldn't read aside instead of losing it. */
  keepBad(slot: number, raw: string): void;
  /** True while a write hasn't reached its storage yet. */
  unsaved(): boolean;
  retry(): void;
}

export class LocalCareerStore implements CareerStore {
  readonly state = "ready";
  readonly where = "SAVES LIVE IN THIS BROWSER. EXPORT ONE TO BACK IT UP OR MOVE IT TO ANOTHER DEVICE.";
  readonly problem = "";
  private cache = new Map<number, string | null>();

  get(slot: number): string | null {
    if (!this.cache.has(slot)) this.cache.set(slot, lsLoad(saveKey(slot)) || null);
    return this.cache.get(slot)!;
  }
  set(slot: number, raw: string): void {
    this.cache.set(slot, raw || null);
    lsSave(saveKey(slot), raw);
  }
  keepBad(slot: number, raw: string): void {
    const k = `${saveKey(slot)}.bad`;
    if (!lsLoad(k)) lsSave(k, raw);
  }
  unsaved(): boolean {
    return false;
  }
  retry(): void {}
}

/** Saves on the game server: GET /api/career for all slots, PUT /api/career/<slot> for one (empty clears it). */
export class RemoteCareerStore implements CareerStore {
  state: StoreState = "loading";
  readonly where = "SAVES ARE KEPT ON THE GAME SERVER WITH YOUR DISCORD ACCOUNT.";
  problem = "";
  private cache = new Map<number, string | null>();
  private dirty = new Map<number, string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private busy = false;
  private bad = new Map<number, string>();

  constructor(
    private base: string,
    private token: string,
    private fetcher: typeof fetch = (...a) => fetch(...a),
  ) {
    void this.fetchAll();
    if (typeof addEventListener === "function") addEventListener("pagehide", () => void this.flush(true));
  }

  private headers(): Record<string, string> {
    return { authorization: `Bearer ${this.token}`, "content-type": "text/plain; charset=utf-8" };
  }

  private async fetchAll(): Promise<void> {
    try {
      const r = await this.fetcher(`${this.base}/career`, { headers: this.headers(), cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 401 ? "DISCORD SIGN-IN EXPIRED: REOPEN THE ACTIVITY" : `SAVE SERVER ERROR ${r.status}`);
      const j = (await r.json()) as { slots?: unknown[] };
      for (let s = 1; s <= SAVE_SLOTS; s++) {
        const v = j.slots?.[s - 1];
        if (!this.dirty.has(s)) this.cache.set(s, typeof v === "string" && v ? v : null);
      }
      this.state = "ready";
      this.problem = "";
    } catch (e) {
      this.state = "error";
      this.problem = e instanceof TypeError || !(e instanceof Error) ? "CAN'T REACH THE SAVE SERVER" : e.message;
    }
  }

  get(slot: number): string | null {
    return this.cache.get(slot) ?? null;
  }

  set(slot: number, raw: string): void {
    this.cache.set(slot, raw || null);
    this.dirty.set(slot, raw);
    this.schedule(1200);
  }

  keepBad(slot: number, raw: string): void {
    // the server only stores saves it can read, so a bad one can only be kept for this session
    if (!this.bad.has(slot)) this.bad.set(slot, raw);
  }

  unsaved(): boolean {
    return this.dirty.size > 0 || this.busy;
  }

  retry(): void {
    if (this.state === "error") {
      this.state = "loading";
      void this.fetchAll();
    } else if (this.dirty.size) void this.flush();
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  /** Sends every changed slot. Network and server errors try again later; a refused save is dropped. */
  async flush(leaving = false): Promise<void> {
    if (!this.dirty.size) return;
    if (this.busy && !leaving) return this.schedule(500);
    clearTimeout(this.timer);
    const jobs = [...this.dirty];
    this.dirty.clear();
    this.busy = true;
    let again = false;
    await Promise.all(
      jobs.map(async ([slot, raw]) => {
        try {
          const r = await this.fetcher(`${this.base}/career/${slot}`, {
            method: "PUT",
            headers: this.headers(),
            body: raw,
            // a page that's closing can still send a small save
            keepalive: leaving && raw.length < 60_000,
          });
          if (r.ok) return;
          if (r.status >= 500 || r.status === 429) throw new Error(`SAVE SERVER ERROR ${r.status}`);
          this.problem = r.status === 401 ? "DISCORD SIGN-IN EXPIRED: REOPEN THE ACTIVITY" : `THE SERVER REFUSED SLOT ${slot}'S SAVE`;
        } catch (e) {
          if (!this.dirty.has(slot)) this.dirty.set(slot, raw);
          this.problem = e instanceof Error && e.message.startsWith("SAVE") ? e.message : "CAN'T REACH THE SAVE SERVER";
          again = true;
        }
      }),
    );
    this.busy = false;
    if (again) this.schedule(5000);
    else if (!this.dirty.size) this.problem = this.problem.startsWith("THE SERVER REFUSED") || this.problem.startsWith("DISCORD") ? this.problem : "";
  }
}
