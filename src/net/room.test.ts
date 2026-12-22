import { describe, it, expect, afterEach } from "vitest";
import { Room } from "./room";
import type { ServerMsg, RoomView } from "./protocol";
import { STANDARD_BUILDS, standardLoadout, buildName, buildCost, prebuilt, loadoutProblems, loadoutEnergy, bareLoadout, FRAMES, type Loadout } from "../engine";
import { emptyRule, recalRule, roundDraw } from "../engine/resolve";

const rooms: Room[] = [];
afterEach(() => rooms.splice(0).forEach((r) => r.dispose()));

function lobby(n = 2) {
  const room = new Room("TEST");
  rooms.push(room);
  const inbox: Record<string, ServerMsg[]> = {};
  for (let i = 0; i < n; i++) {
    const id = `c${i}`;
    inbox[id] = [];
    room.connect({ id, send: (m) => inbox[id].push(m) });
    room.receive(id, { type: "hello", playerId: `p${i}`, name: `PILOT ${i}` });
  }
  const view = (): RoomView => room.view("p0");
  const seat = (p: string) => view().seats.find((s) => s.id === p)!;
  const errors = (c: string) => inbox[c].filter((m) => m.type === "error").map((m) => (m as { message: string }).message);
  return { room, inbox, view, seat, errors };
}

const garageMech = (mk = 1): Loadout => {
  const l = structuredClone(prebuilt("ram")!.loadout);
  l.mk = mk;
  return l;
};

describe("lobby builds", () => {
  it("offers stock, every prebuilt and every frame in stock trim, all legal", () => {
    expect(STANDARD_BUILDS).toContain("basic");
    expect(STANDARD_BUILDS).toContain("standard");
    for (const f of Object.keys(FRAMES)) if (f !== "journeyman" && !FRAMES[f].unique) expect(STANDARD_BUILDS).toContain(`frame:${f}`);
    for (const b of STANDARD_BUILDS) {
      expect(buildName(b)).not.toBe("");
      if (b === "basic") continue; // no kit: the stock Journeyman and basic deck
      expect(loadoutProblems(standardLoadout(b)!), b).toEqual([]);
    }
    expect(standardLoadout("frame:nope")).toBeUndefined();
  });

  it("lets a pilot pick any standard build, and nothing else", () => {
    const { room, seat } = lobby();
    room.receive("c1", { type: "build", build: "frame:rampart" });
    expect(seat("p1").build).toBe("frame:rampart");
    room.receive("c1", { type: "build", build: "frame:nope" });
    room.receive("c1", { type: "build", build: "garage" });
    expect(seat("p1").build).toBe("frame:rampart");
  });

  it("starts a match with a stock frame as that frame", () => {
    const { room, view } = lobby();
    room.receive("c1", { type: "build", build: "frame:bullhorn" });
    room.receive("c1", { type: "ready", ready: true });
    room.receive("c0", { type: "start" });
    const m = view().match!;
    expect(m.mechs.find((x) => x.id === "p1")!.kit?.frame).toBe("bullhorn");
  });
});

describe("default rules", () => {
  it("opens with the standard rules: open hangar, random venue, round draw 1, no refill, next card shown, 2-action Recalibrate, Lurch on", () => {
    const { room, view } = lobby();
    const s = view().settings;
    expect(s).toMatchObject({ garage: "open", venue: "random", empty: "none", roundDraw: 1, recalRule: "both", lurch: true, peek: true });
    room.receive("c1", { type: "ready", ready: true });
    room.receive("c0", { type: "start" });
    const m = view().match!;
    expect(m).toMatchObject({ lurch: true, peek: true, empty: "none" });
    expect(roundDraw(m)).toBe(1);
    expect(recalRule(m)).toBe("both");
    expect(emptyRule(m)).toBe("none");
  });
});

describe("open garage", () => {
  it("refuses an own mech in a standard lobby", () => {
    const { room, seat } = lobby();
    room.receive("c0", { type: "settings", settings: { garage: "standard" } });
    room.receive("c1", { type: "loadout", loadout: garageMech(), name: "Big Iron" });
    expect(seat("p1").build).not.toBe("garage");
  });

  it("accepts a legal mech under the cap and refuses one over it, with a reason", () => {
    const { room, seat, errors } = lobby();
    room.receive("c0", { type: "settings", settings: { garage: "open", mkCap: 1 } });
    room.receive("c1", { type: "loadout", loadout: garageMech(1), name: "Big Iron" });
    expect(seat("p1").build).toBe("garage");
    expect(seat("p1").mechName).toBe("BIG IRON");
    room.receive("c1", { type: "loadout", loadout: garageMech(2), name: "Too Big" });
    expect(seat("p1").mechName).toBe("BIG IRON");
    expect(errors("c1").at(-1)).toMatch(/Mk 1/);
  });

  it("refuses an illegal deck or a module that doesn't fit", () => {
    const { room, seat, errors } = lobby();
    room.receive("c0", { type: "settings", settings: { garage: "open" } });
    const bad = garageMech();
    bad.deck = [...bad.deck.slice(1), "mortar"];
    room.receive("c1", { type: "loadout", loadout: bad });
    const odd = garageMech();
    odd.slots = odd.slots.map(() => ({ module: "towershield", mk: 1 }));
    room.receive("c1", { type: "loadout", loadout: odd });
    room.receive("c1", { type: "loadout", loadout: "junk" as unknown as Loadout });
    expect(seat("p1").build).not.toBe("garage");
    expect(errors("c1").length).toBe(3);
  });

  it("sends mechs over a lowered cap, and every own mech when the garage closes, back to a fair pick", () => {
    const { room, seat } = lobby(3);
    room.receive("c0", { type: "settings", settings: { garage: "open", mkCap: 2 } });
    room.receive("c1", { type: "loadout", loadout: garageMech(2), name: "Heavy" });
    room.receive("c2", { type: "loadout", loadout: garageMech(1), name: "Light" });
    room.receive("c0", { type: "settings", settings: { mkCap: 1 } });
    expect(seat("p1").build).toBe("standard");
    expect(seat("p1").mechName).toBeUndefined();
    expect(seat("p2").build).toBe("garage");
    room.receive("c0", { type: "settings", settings: { garage: "standard" } });
    expect(seat("p2").build).toBe("standard");
  });

  it("enforces the tier cap on parts and frames", () => {
    const { room, seat, errors } = lobby(2);
    room.receive("c0", { type: "settings", settings: { garage: "open", tierCap: 1 } });
    room.receive("c1", { type: "loadout", loadout: structuredClone(prebuilt("standard")!.loadout), name: "Cheap" });
    expect(seat("p1").build).toBe("garage");
    room.receive("c1", { type: "loadout", loadout: structuredClone(prebuilt("skylark")!.loadout), name: "Line" });
    expect(errors("c1").at(-1)).toMatch(/tier 1/);
    room.receive("c0", { type: "settings", settings: { tierCap: 0 } });
    expect(seat("p1").build).not.toBe("garage");
  });

  it("takes a Revenant with its upgrades and hardpoints, priced under the cost cap, and nobody else's", () => {
    const { room, seat, errors } = lobby();
    room.receive("c0", { type: "settings", settings: { garage: "open" } });
    const l: Loadout = { ...bareLoadout("revenant"), up: { energy: 3, hp: 2 }, extra: ["armL", "legs"], slots: [null, null, null, null, null, { module: "armblade", mk: 1 }, { module: "jumpjets", mk: 2 }] };
    room.receive("c1", { type: "loadout", loadout: l, name: "Mine" });
    expect(seat("p1").build).toBe("garage");
    expect(seat("p1").loadout).toMatchObject({ up: { energy: 3, hp: 2 }, extra: ["armL", "legs"] });
    expect(buildCost(l)).toBe(200 + 275 + 350 + (300 + 500) + 500 + 1000 + 200 + 400);
    // another frame's upgrades are thrown away on the way in
    room.receive("c1", { type: "loadout", loadout: { ...garageMech(), up: { energy: 9, hp: 9 } }, name: "Cheat" });
    expect(seat("p1").loadout?.up).toBeUndefined();
    room.receive("c0", { type: "settings", settings: { costCap: 2000 } });
    room.receive("c1", { type: "loadout", loadout: l, name: "Too Dear" });
    expect(errors("c1").at(-1)).toMatch(/allows 2000/);
    expect(STANDARD_BUILDS).not.toContain("frame:revenant");
  });

  it("prices builds: frame, parts and their Mk IIs", () => {
    expect(buildCost(standardLoadout("standard")!)).toBe(1700); // a Contender Mk II + four Tier 1 parts
    expect(buildCost(standardLoadout("basic")!)).toBe(400); // a Journeyman + two Tier 1 parts
    expect(buildCost(standardLoadout("frame:swiftlet")!)).toBe(1400);
    const l = structuredClone(prebuilt("ram")!.loadout);
    const before = buildCost(l);
    l.mk = 2;
    expect(buildCost(l)).toBe(before + 700); // a 1400 frame's Mk II is half its price
  });

  it("enforces the host's cost cap on prebuilts, own builds and bots", () => {
    const { room, seat, errors, view } = lobby(2);
    room.receive("c0", { type: "settings", settings: { garage: "open", costCap: 2000 } });
    expect(view().settings.costCap).toBe(2000);
    room.receive("c1", { type: "build", build: "bonfire" }); // 3500
    expect(seat("p1").build).not.toBe("bonfire");
    expect(errors("c1").at(-1)).toMatch(/this lobby allows 2000/);
    room.receive("c1", { type: "loadout", loadout: structuredClone(prebuilt("redliner")!.loadout), name: "Hot" });
    expect(seat("p1").build).not.toBe("garage");
    room.receive("c1", { type: "build", build: "frame:swiftlet" });
    expect(seat("p1").build).toBe("frame:swiftlet");
    // bots only get builds within the cap
    room.receive("c0", { type: "addBot" });
    room.receive("c0", { type: "addBot" });
    for (const s of view().seats.filter((x) => x.kind === "ai")) expect(buildCost(standardLoadout(s.build) ?? standardLoadout("standard")!)).toBeLessThanOrEqual(2000);
    // a lower cap sends builds over it back to a fair pick; caps outside the list are ignored
    room.receive("c0", { type: "settings", settings: { costCap: 1000 } });
    expect(seat("p1").build).toBe("basic");
    // and so does anyone who joins under it
    room.connect({ id: "late", send: () => {} });
    room.receive("late", { type: "hello", playerId: "p9", name: "Late" });
    expect(seat("p9").build).toBe("basic");
    room.receive("c0", { type: "settings", settings: { costCap: 1234 } });
    expect(view().settings.costCap).toBe(1000);
  });

  it("lets the host put a saved build on a bot, not on another player", () => {
    const { room, seat, view } = lobby(2);
    room.receive("c0", { type: "settings", settings: { garage: "open" } });
    room.receive("c0", { type: "addBot" });
    const bot = view().seats.find((s) => s.kind === "ai")!;
    room.receive("c0", { type: "loadout", loadout: structuredClone(prebuilt("ram")!.loadout), name: "Bot Ram", id: bot.id });
    expect(seat(bot.id).build).toBe("garage");
    expect(seat(bot.id).mechName).toBe("BOT RAM");
    room.receive("c0", { type: "loadout", loadout: structuredClone(prebuilt("ram")!.loadout), name: "Mine", id: "p1" });
    expect(seat("p1").build).not.toBe("garage");
    room.receive("c1", { type: "loadout", loadout: structuredClone(prebuilt("ram")!.loadout), name: "Hijack", id: bot.id });
    expect(seat(bot.id).mechName).toBe("BOT RAM");
  });

  it("enforces the energy cap", () => {
    const { room, seat, errors } = lobby(2);
    room.receive("c0", { type: "settings", settings: { garage: "open", mkCap: 2, energyCap: 5 } });
    const heavy = structuredClone(prebuilt("redliner")!.loadout); // a Mk II Pyre fitting 6 energy
    expect(loadoutEnergy(heavy)).toBe(6);
    room.receive("c1", { type: "loadout", loadout: heavy, name: "Heavy" });
    expect(seat("p1").build).not.toBe("garage");
    expect(errors("c1").at(-1)).toMatch(/6 energy; this lobby allows 5/);
    room.receive("c0", { type: "settings", settings: { energyCap: 6 } });
    room.receive("c1", { type: "loadout", loadout: heavy, name: "Heavy" });
    expect(seat("p1").build).toBe("garage");
    // lowering the cap sends it back to a fair pick
    room.receive("c0", { type: "settings", settings: { energyCap: 5 } });
    expect(seat("p1").build).toBe("standard");
    room.receive("c0", { type: "settings", settings: { energyCap: 99 } });
    expect(room.view("p0").settings.energyCap).toBe(9);
  });

  it("only lets the host change lobby settings", () => {
    const { room, view } = lobby();
    room.receive("c1", { type: "settings", settings: { garage: "standard" } });
    expect(view().settings.garage).toBe("open");
  });
});

describe("online room summary", () => {
  it("counts people, follows the host's public/private choice and ignores guests'", () => {
    const { room, view } = lobby(3);
    expect(room.summary()).toMatchObject({ phase: "lobby", people: 3, seats: 3, hostName: "PILOT 0", listed: false });
    room.receive("c1", { type: "settings", settings: { listed: true } });
    expect(view().settings.listed).toBeFalsy();
    room.receive("c0", { type: "settings", settings: { listed: true } });
    expect(room.summary().listed).toBe(true);
    room.receive("c0", { type: "addBot" });
    expect(room.summary()).toMatchObject({ people: 3, seats: 4 });
    room.disconnect("c2");
    expect(room.summary()).toMatchObject({ people: 2, seats: 3 });
  });
});

describe("lobby ready-up and the turn timer", () => {
  it("starts only once every other pilot is ready, and building a mech unreadies you", () => {
    const { room, view, seat } = lobby(3);
    room.receive("c0", { type: "start" });
    expect(view().phase).toBe("lobby");
    room.receive("c1", { type: "ready", ready: true });
    room.receive("c0", { type: "start" });
    expect(view().phase).toBe("lobby"); // p2 isn't ready
    room.receive("c2", { type: "ready", ready: true });
    room.receive("c1", { type: "build", build: "frame:rampart" });
    expect(seat("p1").ready).toBe(false);
    room.receive("c0", { type: "start" });
    expect(view().phase).toBe("lobby");
    room.receive("c1", { type: "ready", ready: true });
    room.receive("c0", { type: "start" });
    expect(view().phase).toBe("planning");
    expect(view().seats.every((s) => !s.ready)).toBe(true);
  });

  it("can run without a turn timer", () => {
    const { room, view } = lobby(1);
    room.receive("c0", { type: "settings", settings: { planSeconds: 0 } });
    room.receive("c0", { type: "addBot" });
    expect(view().settings.planSeconds).toBe(0);
    room.receive("c0", { type: "start" });
    expect(view().phase).toBe("planning");
    expect(view().planMsLeft).toBe(0);
    room.receive("c0", { type: "settings", settings: { planSeconds: 7 } });
    expect(view().settings.planSeconds).toBe(0); // settings lock once the match is on
  });
});
