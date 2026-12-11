import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SaveStore, DiscordAuth, bearer, MAX_SAVE_BYTES } from "./saves";
import { newCareer, serialize } from "../career/career";

const USER = "123456789012345678";
let dir = "";
beforeEach(async () => (dir = await mkdtemp(join(tmpdir(), "hp-saves-"))));
afterEach(async () => rm(dir, { recursive: true, force: true }));

describe("server career saves", () => {
  it("stores, lists and clears a save per slot", async () => {
    const s = new SaveStore(dir);
    expect(await s.list(USER)).toEqual([null, null, null]);
    const raw = serialize(newCareer(2, "ACE", 1, 7));
    expect(await s.put(USER, 2, raw)).toBeNull();
    expect(await s.list(USER)).toEqual([null, raw, null]);
    expect(await s.put(USER, 2, "")).toBeNull();
    expect(await s.list(USER)).toEqual([null, null, null]);
    // no temp files left behind
    expect((await readdir(join(dir, "careers", USER))).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("refuses what isn't a career save, a bad slot, a bad user or a huge body", async () => {
    const s = new SaveStore(dir);
    const raw = serialize(newCareer(1, "ACE", 1, 7));
    expect(await s.put(USER, 1, "{\"hello\":1}")).toMatch(/career/);
    expect(await s.put(USER, 1, "not json")).toMatch(/career/);
    expect(await s.put(USER, 4, raw)).toMatch(/slot/);
    expect(await s.put(USER, 0, raw)).toMatch(/slot/);
    expect(await s.put("../etc", 1, raw)).toMatch(/user/);
    await expect(s.list("../../x")).rejects.toThrow();
    expect(await s.put(USER, 1, "x".repeat(MAX_SAVE_BYTES + 1))).toMatch(/large/);
    expect(await s.list(USER)).toEqual([null, null, null]);
  });
});

describe("Discord token check", () => {
  const ok = (app: string, user: string) => new Response(JSON.stringify({ application: { id: app }, user: { id: user } }), { status: 200 });

  it("accepts a token Discord issued to this app, and caches it", async () => {
    let calls = 0;
    const a = new DiscordAuth("999", async () => (calls++, ok("999", USER)));
    expect(await a.userId("token-abcdefghij")).toBe(USER);
    expect(await a.userId("token-abcdefghij")).toBe(USER);
    expect(calls).toBe(1);
  });

  it("refuses a token from another app or a rejected one", async () => {
    expect(await new DiscordAuth("999", async () => ok("111", USER)).userId("token-abcdefghij")).toBeNull();
    expect(await new DiscordAuth("999", async () => new Response("", { status: 401 })).userId("token-abcdefghij")).toBeNull();
    expect(await new DiscordAuth("", async () => ok("", USER)).userId("token-abcdefghij")).toBeNull();
  });

  it("throws rather than refuse when Discord itself is down", async () => {
    await expect(new DiscordAuth("999", async () => new Response("", { status: 503 })).userId("token-abcdefghij")).rejects.toThrow();
  });

  it("reads only well-formed bearer headers", () => {
    expect(bearer("Bearer abcdefghijkl")).toBe("abcdefghijkl");
    expect(bearer("Basic abcdefghijkl")).toBe("");
    expect(bearer("Bearer short")).toBe("");
    expect(bearer(undefined)).toBe("");
  });
});
