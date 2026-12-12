import { describe, it, expect } from "vitest";
import worker, { SavesObject, type Env } from "./index";
import { newCareer, serialize } from "../career/career";
import { prebuilt } from "../engine";
import { parseTemplates } from "../net/templates";

const USER = "123456789012345678";

function memoryState() {
  const m = new Map<string, unknown>();
  return {
    storage: {
      async get<T>(keys: string[]) {
        return new Map(keys.filter((k) => m.has(k)).map((k) => [k, m.get(k) as T]));
      },
      async put(k: string, v: unknown) {
        m.set(k, v);
      },
      async delete(k: string) {
        return m.delete(k);
      },
    },
  };
}

describe("Cloudflare saves", () => {
  it("stores, lists and clears a save per slot, and refuses junk", async () => {
    const saves = new SavesObject(memoryState(), {} as Env);
    const list = async () => ((await (await saves.fetch(new Request(`https://saves/?user=${USER}`))).json()) as { slots: unknown[] }).slots;
    const put = (slot: number, body: string) => saves.fetch(new Request(`https://saves/?user=${USER}&slot=${slot}`, { method: "PUT", body }));
    expect(await list()).toEqual([null, null, null]);
    const raw = serialize(newCareer(2, "ACE", 1, 7));
    expect((await put(2, raw)).status).toBe(200);
    expect(await list()).toEqual([null, raw, null]);
    expect((await put(1, "{\"hello\":1}")).status).toBe(400);
    expect((await put(9, raw)).status).toBe(400);
    expect((await put(2, "")).status).toBe(200);
    expect(await list()).toEqual([null, null, null]);
  });
});

describe("saved builds", () => {
  it("stores a player's list of legal builds and refuses junk", async () => {
    const saves = new SavesObject(memoryState(), {} as Env);
    const get = async () => ((await (await saves.fetch(new Request(`https://saves/?user=${USER}&builds=1`))).json()) as { builds: string }).builds;
    const put = (body: string) => saves.fetch(new Request(`https://saves/?user=${USER}&builds=1`, { method: "PUT", body }));
    expect(parseTemplates(await get())).toEqual([]);
    const list = [{ name: "big iron", loadout: prebuilt("ram")!.loadout }];
    expect((await put(JSON.stringify(list))).status).toBe(200);
    expect(parseTemplates(await get())).toEqual([{ name: "BIG IRON", loadout: prebuilt("ram")!.loadout }]);
    expect((await put("{\"not\":\"a list\"}")).status).toBe(400);
    expect((await put("x".repeat(60_000))).status).toBe(400);
    // an illegal build is dropped when read back, never trusted
    const bad = [{ name: "cheat", loadout: { ...prebuilt("ram")!.loadout, deck: ["swipe"] } }];
    expect(parseTemplates(JSON.stringify(bad))).toEqual([]);
    // the career slots are untouched
    const slots = ((await (await saves.fetch(new Request(`https://saves/?user=${USER}`))).json()) as { slots: unknown[] }).slots;
    expect(slots).toEqual([null, null, null]);
  });
});

describe("Cloudflare routes", () => {
  const env = (vars: Partial<Env> = {}): Env =>
    ({
      ASSETS: { fetch: async (r: Request) => new Response(`asset ${new URL(r.url).pathname}`) },
      ROOMS: { idFromName: () => ({}), get: () => ({ fetch: async () => new Response("room") }) },
      SAVES: { idFromName: () => ({}), get: () => ({ fetch: async () => new Response("saves") }) },
      ...vars,
    }) as unknown as Env;
  const get = (path: string, e: Env, init?: RequestInit) => worker.fetch(new Request(`https://hp.example${path}`, init), e);

  it("answers through Discord's /.proxy prefix and without it", async () => {
    expect(await (await get("/.proxy/api/config", env({ DISCORD_CLIENT_ID: "42" }))).json()).toEqual({ discordClientId: "42" });
    expect(await (await get("/api/config", env())).json()).toEqual({ discordClientId: null });
    expect(await (await get("/.proxy/assets/x.js", env())).text()).toBe("asset /assets/x.js");
    expect(await (await get("/healthz", env({ DISCORD_CLIENT_ID: "42", DISCORD_CLIENT_SECRET: "s" }))).json()).toEqual({ ok: true, discord: true });
  });

  it("needs a websocket and a room for /ws, and a Discord token for saves", async () => {
    expect((await get("/ws?room=abc", env())).status).toBe(426);
    expect((await get("/.proxy/ws", env(), { headers: { upgrade: "websocket" } })).status).toBe(400);
    expect(await (await get("/.proxy/ws?room=i-1", env(), { headers: { upgrade: "websocket" } })).text()).toBe("room");
    expect((await get("/api/career", env())).status).toBe(503);
    expect((await get("/api/career", env({ DISCORD_CLIENT_ID: "42" }))).status).toBe(401);
    expect((await get("/api/token", env(), { method: "POST", body: "{}" })).status).toBe(503);
  });
});
