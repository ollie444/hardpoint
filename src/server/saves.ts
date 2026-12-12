// Career saves for Discord players, kept on the game server: one file per save slot under
// <data dir>/careers/<discord user id>/<slot>.json. A save is only stored if the career code can read it,
// and every request must carry a Discord access token issued to this app, which says whose saves they are.

import { mkdir, readFile, writeFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { SAVE_SLOTS } from "../career/career";
import { SNOWFLAKE, saveProblem } from "./discord";

export { DiscordAuth, bearer, MAX_SAVE_BYTES } from "./discord";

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
    const why = saveProblem(user, slot, body);
    if (why) return why;
    const file = this.file(user, slot);
    if (!body) {
      await unlink(file).catch(() => {});
      return null;
    }
    await mkdir(join(this.dir, "careers", user), { recursive: true });
    // write then rename, so a crash never leaves half a save
    const tmp = `${file}.${randomUUID()}.tmp`;
    await writeFile(tmp, body, "utf8");
    await rename(tmp, file);
    return null;
  }
}
