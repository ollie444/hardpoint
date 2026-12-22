import { describe, expect, it } from "vitest";
import { newCareer, finishFight, startFight, migrate, serialize, refreshBoard, topUpDecks, LEAGUES, type Career, type Tally } from "../career/career";
import { newMatch } from "../engine";
import { hubScene, fightScene, finaleScenes, markSeen, markBeat, sceneVars } from "./story";
import { SCENES, CHARACTERS } from "./script";

const finishedRivals = (c: Career) => c.rivals.find((r) => r.id === "cassian")!;
const tally = (): Tally => ({ ringouts: 0, destroyed: 1, minHp: 4, startHp: 4, rounds: 4, played: [] });

/** Play every scene the hub asks for, the way the career screens do. */
function drain(c: Career): string[] {
  const out: string[] = [];
  for (let id = hubScene(c); id; id = hubScene(c)) {
    out.push(id);
    markSeen(c, id);
  }
  return out;
}

describe("the story's scenes", () => {
  it("every scene names real speakers and has lines", () => {
    for (const [id, s] of Object.entries(SCENES)) {
      expect(s.lines.length, id).toBeGreaterThan(0);
      for (const [who] of s.lines) expect(CHARACTERS[who], `${id}: ${who}`).toBeDefined();
    }
  });

  it("a new career opens on the workshop scene, with the first bout the only fight", () => {
    const c = newCareer(1, "ACE", 0, 7, true);
    expect(c.story.tutorial).toBe("fight");
    expect(c.board).toHaveLength(1);
    expect(c.board[0].tutorial).toBe(true);
    expect(drain(c)).toEqual(["opening"]);
  });

  it("winning the first bout moves on to the workshop, then the Pit opens", () => {
    const c = newCareer(1, "ACE", 0, 7, true);
    markSeen(c, "opening");
    startFight(c, c.board[0].id);
    finishFight(c, 1, tally());
    expect(c.story.tutorial).toBe("workshop");
    expect(c.credits).toBeGreaterThanOrEqual(200);
    expect(c.board.length).toBeGreaterThan(1);
    expect(c.board.some((f) => f.tutorial)).toBe(false);
    expect(drain(c)).toEqual([]);
    c.story.tutorial = "done";
    expect(drain(c)).toEqual(["league:pit:intro"]);
  });

  it("each league: intro, the champion halfway to the mark, the challenge, then the end and the next intro", () => {
    const c = newCareer(1, "ACE", 0, 7);
    // with the tutorials off, a new career still opens in the workshop
    expect(drain(c)).toEqual(["opening", "league:pit:intro"]);
    c.fame = LEAGUES.pit.mark / 2;
    expect(drain(c)).toEqual(["league:pit:midway"]);
    c.fame = LEAGUES.pit.mark;
    expect(drain(c)).toEqual(["league:pit:challenge"]);
    // a big jump plays both, in order
    const d = newCareer(2, "ACE", 0, 7);
    markSeen(d, "opening");
    markSeen(d, "league:pit:intro");
    d.fame = LEAGUES.pit.mark;
    expect(drain(d)).toEqual(["league:pit:midway", "league:pit:challenge"]);
    // beat the champion
    refreshBoard(c);
    const title = c.board.find((f) => f.kind === "title")!;
    startFight(c, title.id);
    finishFight(c, 1, tally());
    expect(c.league).toBe("regional");
    expect(drain(c)).toEqual(["league:pit:end", "league:regional:intro"]);
  });

  it("Tali's workshop chats: after the league's 1st, 2nd and 4th fights, one per fight, the last after the midway", () => {
    const c = newCareer(1, "ACE", 0, 7);
    drain(c);
    const fight = (won = true) => {
      refreshBoard(c);
      const f = c.board.find((x) => x.kind !== "title")!;
      startFight(c, f.id);
      finishFight(c, won ? 1 : 2, tally());
    };
    fight();
    expect(drain(c)).toEqual(["talk:pit:1"]);
    expect(drain(c)).toEqual([]);
    c.fame = 0;
    fight();
    expect(drain(c)).toEqual(["talk:pit:2"]);
    // the midway takes this fight's turn; the third chat waits for the 4th fight
    c.fame = LEAGUES.pit.mark / 2;
    fight();
    expect(drain(c)).toEqual(["league:pit:midway"]);
    c.fame = LEAGUES.pit.mark / 2;
    fight();
    expect(drain(c)).toEqual(["talk:pit:3"]);
  });

  it("the first ordinary loss has its scene, once", () => {
    const c = newCareer(1, "ACE", 0, 7);
    drain(c);
    refreshBoard(c);
    const f = c.board.find((x) => x.kind !== "title")!;
    startFight(c, f.id);
    finishFight(c, 2, tally());
    expect(drain(c)).toEqual(["loss:first"]);
    expect(drain(c)).toEqual([]);
  });

  it("the Crucible's end and the finale wait for the champion's screen", () => {
    const c = newCareer(1, "ACE", 0, 7);
    for (const l of ["pit", "regional", "national", "crucible"] as const) c.bosses[l] = { tries: 1, beatenAt: 10 };
    c.league = "crucible";
    topUpDecks(c);
    c.champion = true;
    expect(drain(c)).toEqual(["league:pit:end", "league:regional:end", "league:national:end"]);
    expect(finaleScenes(c)).toEqual(["league:crucible:end", "finale"]);
    markSeen(c, "league:crucible:end");
    expect(finaleScenes(c)).toEqual(["finale"]);
  });

  it("a title bout: the start, the champion's first hit, half Structure, then the end", () => {
    const c = newCareer(1, "ACE", 0, 7);
    c.fame = LEAGUES.pit.mark;
    drain(c);
    refreshBoard(c);
    const title = c.board.find((f) => f.kind === "title")!;
    startFight(c, title.id);
    c.pending!.you = "me";
    const m = newMatch(["me", "boss"], 1);
    const play = () => {
      const id = fightScene(c, m);
      if (id) markBeat(c, id);
      return id;
    };
    expect(play()).toBe("boss:gravelking:start");
    expect(play()).toBe(null);
    const boss = m.mechs[1];
    boss.hp = boss.maxHp - 1;
    expect(play()).toBe("boss:gravelking:hit");
    boss.hp = Math.floor(boss.maxHp / 2);
    expect(play()).toBe("boss:gravelking:half");
    expect(play()).toBe(null);
    m.over = true;
    m.winner = "boss";
    expect(play()).toBe("boss:gravelking:lose");
    expect(play()).toBe(null);
  });

  it("the first bout: a scene as each round starts, and one for the win", () => {
    const c = newCareer(1, "ACE", 0, 7, true);
    startFight(c, c.board[0].id);
    c.pending!.you = "me";
    const m = newMatch(["me", "tin"], 1);
    expect(fightScene(c, m)).toBe("tut:r1");
    markBeat(c, "tut:r1");
    expect(fightScene(c, m)).toBe(null);
    m.round = 4;
    expect(fightScene(c, m)).toBe("tut:r4");
    m.over = true;
    m.winner = "me";
    expect(fightScene(c, m)).toBe("tut:win");
  });

  it("a career from before the story skips the tutorials and what it has lived through", () => {
    const c = newCareer(1, "OLD", 0, 7);
    c.league = "national";
    topUpDecks(c);
    c.bosses = { pit: { tries: 1, beatenAt: 3 }, regional: { tries: 2, beatenAt: 9 } };
    const raw = JSON.parse(serialize(c));
    raw.version = 3;
    delete raw.story;
    const back = migrate(raw);
    expect(back.story.tutorial).toBe("done");
    expect(drain(back)).toEqual(["league:national:intro"]);
  });

  it("fills in the player and the league", () => {
    const c = newCareer(1, "ACE", 0, 7);
    expect(sceneVars(c, "league:pit:end")).toMatchObject({ pilot: "ACE", champ: "MAGS VEY", next: "REGIONAL DIVISION" });
    expect(sceneVars(c, "boss:metronome:start").champ).toBe("CASSIAN ROOK");
    expect(sceneVars(c, "talk:national:1").league).toBe("PRIME DIVISION");
  });
});

describe("league mechanics scenes", () => {
  it("Cassian is the first rival in Prime: his callout at the hub, then his lines in the grudge match, once a career", () => {
    const c = newCareer(1, "ACE", 0, 7);
    c.league = "national";
    topUpDecks(c);
    c.fame = LEAGUES.national.floor;
    c.credits = 5000;
    c.story.seen.push("league:national:intro");
    refreshBoard(c);
    expect(c.board.some((f) => f.kind === "grudge")).toBe(false);
    // after the first fight in Prime he calls you out
    const f0 = c.board.find((f) => f.kind === "duel")!;
    startFight(c, f0.id);
    finishFight(c, 1, tally());
    refreshBoard(c);
    const g = c.board.find((f) => f.kind === "grudge")!;
    expect(g.rivals[0]).toMatchObject({ name: "CASSIAN ROOK", mechName: "AURELIUS", rival: "cassian" });
    expect(g.rivals[0].loadout.skin).toBe("boss:metronome");
    expect(drain(c)).toContain("rivals:intro");
    startFight(c, g.id);
    c.pending!.you = "me";
    const m = newMatch(["me", "cassian"], 1);
    const play = () => {
      const id = fightScene(c, m);
      if (id) markBeat(c, id);
      return id;
    };
    expect(play()).toBe("rival:cassian:start");
    expect(play()).toBe(null);
    m.over = true;
    m.winner = "me";
    expect(play()).toBe("rival:cassian:win");
    finishFight(c, 1, tally());
    // the next time, no lines (they've been said), and he's rebuilt
    const again = finishedRivals(c);
    expect(again.losses).toBe(1);
  });


  it("the Crucible's intro is followed by the Hall of Champions' the first time a legend is on the board", () => {
    const c = newCareer(1, "ACE", 0, 7);
    c.league = "crucible";
    topUpDecks(c);
    c.fame = LEAGUES.crucible.floor;
    c.story.seen.push("league:crucible:intro");
    refreshBoard(c);
    expect(hubScene(c)).toBe("hall:intro");
    markSeen(c, "hall:intro");
    expect(hubScene(c)).toBe(null);
  });

  it("every scene's portraits that have art name a file and a mood that exists", () => {
    for (const ch of Object.values(CHARACTERS)) for (const p of Object.values(ch.art ?? {})) expect(p!.file).toMatch(/\.(webp|png)$/);
    for (const s of Object.values(SCENES)) for (const [who, , o] of s.lines) if (o?.mood) expect(CHARACTERS[who].art?.[o.mood], `${who} ${o.mood}`).toBeDefined();
  });
});
