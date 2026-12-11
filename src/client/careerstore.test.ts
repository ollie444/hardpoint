import { describe, it, expect, vi, afterEach } from "vitest";
import { RemoteCareerStore } from "./careerstore";

afterEach(() => vi.useRealTimers());

function server(answer: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string; method: string; body?: string; auth?: string }[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", body: init?.body as string | undefined, auth: (init?.headers as Record<string, string>)?.authorization });
    return answer(url, init);
  }) as typeof fetch;
  return { calls, fetcher };
}

const flushPromises = () => new Promise((r) => setTimeout(r, 0));

describe("remote career saves", () => {
  it("loads every slot, then writes changes after a pause", async () => {
    const { calls, fetcher } = server((_u, init) => (init?.method === "PUT" ? new Response("{}") : new Response(JSON.stringify({ slots: ["A", null, "C"] }))));
    const s = new RemoteCareerStore("/api", "tok", fetcher);
    expect(s.state).toBe("loading");
    await flushPromises();
    expect(s.state).toBe("ready");
    expect([s.get(1), s.get(2), s.get(3)]).toEqual(["A", null, "C"]);
    expect(calls[0].auth).toBe("Bearer tok");
    vi.useFakeTimers();
    s.set(2, "B1");
    s.set(2, "B2");
    expect(s.get(2)).toBe("B2");
    expect(s.unsaved()).toBe(true);
    await vi.advanceTimersByTimeAsync(1500);
    const puts = calls.filter((c) => c.method === "PUT");
    expect(puts).toEqual([{ url: "/api/career/2", method: "PUT", body: "B2", auth: "Bearer tok" }]);
    expect(s.unsaved()).toBe(false);
  });

  it("keeps a save that failed to send and tries again", async () => {
    let down = true;
    const { calls, fetcher } = server((_u, init) =>
      init?.method === "PUT" ? new Response("", { status: down ? 503 : 200 }) : new Response(JSON.stringify({ slots: [null, null, null] })),
    );
    const s = new RemoteCareerStore("/api", "tok", fetcher);
    await flushPromises();
    vi.useFakeTimers();
    s.set(1, "X");
    await vi.advanceTimersByTimeAsync(1300);
    expect(s.unsaved()).toBe(true);
    expect(s.problem).toMatch(/503/);
    down = false;
    await vi.advanceTimersByTimeAsync(5100);
    expect(s.unsaved()).toBe(false);
    expect(s.problem).toBe("");
    expect(calls.filter((c) => c.method === "PUT").length).toBe(2);
  });

  it("reports a failed load instead of showing empty slots", async () => {
    const { fetcher } = server(() => new Response("", { status: 401 }));
    const s = new RemoteCareerStore("/api", "tok", fetcher);
    await flushPromises();
    expect(s.state).toBe("error");
    expect(s.problem).toMatch(/SIGN-IN/);
  });
});
