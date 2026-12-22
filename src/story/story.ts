// When the story's scenes play. Pure rules on the career save, so they can be tested without a screen: the career
// screens ask hubScene() whenever nothing is playing, the arena asks fightScene() between rounds of a career fight,
// and the champion's screen plays finaleScenes() first.
//
// A new career opens with the opening (before the first bout when the tutorial is on, else before the Pit).
// Each league's scenes, in order:
//   intro      on reaching the league (the Pit's plays once the tutorials are done)
//   midway     fame halfway from the league's floor to its mark: the champion takes note
//   challenge  fame at the mark: the title bout is on
//   (the title bout: start, the champion's first hit, the champion at half Structure, and the win or the loss)
//   end        back at the hub after winning the title bout; the next league's intro follows
// and in between, at the hub: the first ordinary loss (loss:first), and the workshop chats (talk:L:n) after the
// league's 1st, 2nd and 4th fights. A chat waits for a fight after any other scene, so two never play back to back.
// and after the Crucible's end, the finale, then the champion's screen.

import { CASSIAN, LEAGUES, nextLeague, titleDue, type Career } from "../career/career";
import { LEAGUE_ORDER, bossById, type League, type MatchState } from "../engine";
import { SCENES, TALKS, bossScene, leagueScene, talkScene } from "./script";

export const seen = (c: Career, id: string): boolean => c.story.seen.includes(id);

export function markSeen(c: Career, id: string): void {
  if (!c.story.seen.includes(id)) c.story.seen.push(id);
  c.story.at = c.stats.fights;
}

/** The scene the career screens should play now, if any. The workshop tutorial's scenes are the hub's own (they follow
 *  what's on screen); this covers the opening and the leagues. */
export function hubScene(c: Career): string | null {
  const st = c.story;
  if (st.tutorial === "fight") return seen(c, "opening") ? null : "opening";
  if (st.tutorial === "workshop") return null;
  // with the tutorials off (or skipped), a new career still opens in the workshop
  if (!seen(c, "opening") && c.stats.fights === 0 && c.league === "pit") return "opening";
  // a title won: that league's end, then (below) the next one's intro
  for (const l of LEAGUE_ORDER) {
    if (c.bosses[l]?.beatenAt === undefined) break;
    // the Crucible's end plays on the champion's screen, before the finale
    if (l === "crucible") break;
    if (!seen(c, leagueScene(l, "end"))) return leagueScene(l, "end");
  }
  if (c.champion) return null;
  const intro = leagueScene(c.league, "intro");
  if (!seen(c, intro)) return intro;
  // each league's new thing, the first time it's on the board: named rivals (National), the Hall (the Crucible)
  if (c.board.some((f) => f.kind === "grudge") && !seen(c, "rivals:intro")) return "rivals:intro";
  if (c.board.some((f) => f.kind === "legend") && !seen(c, "hall:intro")) return "hall:intro";
  const L = LEAGUES[c.league];
  const midway = leagueScene(c.league, "midway");
  if (c.fame >= L.floor + (L.mark - L.floor) / 2 && !seen(c, midway)) return midway;
  const challenge = leagueScene(c.league, "challenge");
  if (titleDue(c) && !seen(c, challenge)) return challenge;
  // the first ordinary fight lost (a lost title bout has its own scene)
  if (!seen(c, "loss:first") && c.history.some((h) => !h.won && !h.drawn && h.kind !== "title")) return "loss:first";
  // a chat in the workshop, at most one after each fight, and none once the title bout's been called
  if (st.at === c.stats.fights || seen(c, challenge)) return null;
  const fights = c.history.filter((h) => h.league === c.league).length;
  for (let i = 0; i < TALKS.length; i++) {
    const id = talkScene(c.league, i + 1);
    // the last chat can bring in the champion, so it waits until they've introduced themselves (midway)
    if (i === TALKS.length - 1 && !seen(c, midway)) break;
    if (fights >= TALKS[i] && !seen(c, id)) return id;
  }
  return null;
}

/** Before the champion's screen: the Crucible's end and the finale, the ones not seen yet. */
export function finaleScenes(c: Career): string[] {
  return [leagueScene("crucible", "end"), "finale"].filter((id) => !seen(c, id));
}

/**
 * The scene to play now in a career fight, between rounds (call it only when no replay is running). The first bout
 * has one as each round begins and one for the win; a title bout has the champion's start, first hit, half
 * Structure, and the win or the loss; Cassian's first grudge match has his start, win and loss. Each plays once a
 * fight: the caller marks it with markBeat.
 */
export function fightScene(c: Career, m: MatchState): string | null {
  const p = c.pending;
  if (!p) return null;
  const beats = p.beats ?? [];
  const fresh = (id: string) => (SCENES[id] && !beats.includes(id) ? id : null);
  const you = p.you ?? "";
  if (p.fight.tutorial) {
    if (m.over) return m.winner === you ? fresh("tut:win") : null;
    return fresh(`tut:r${m.round}`);
  }
  // Cassian's grudge matches: his own lines, once each across the career
  if (p.fight.kind === "grudge" && p.fight.rivals[0]?.rival === CASSIAN) {
    const once = (id: string) => (seen(c, id) ? null : fresh(id));
    if (m.over) return m.draw ? null : once(`rival:cassian:${m.winner === you ? "win" : "lose"}`);
    return once("rival:cassian:start");
  }
  if (p.fight.kind !== "title") return null;
  const bossId = p.fight.rivals[0]?.boss;
  const boss = m.mechs.find((x) => x.id !== you);
  if (!bossId || !boss) return null;
  if (m.over) return fresh(bossScene(bossId, m.winner === you && !m.draw ? "win" : "lose"));
  const start = fresh(bossScene(bossId, "start"));
  if (start) return start;
  if (boss.hp < boss.maxHp) {
    const hit = fresh(bossScene(bossId, "hit"));
    if (hit) return hit;
  }
  if (boss.hp * 2 <= boss.maxHp) return fresh(bossScene(bossId, "half"));
  return null;
}

export function markBeat(c: Career, id: string): void {
  const p = c.pending;
  if (p && !(p.beats ??= []).includes(id)) p.beats.push(id);
  // a rival's lines play once a career, not once a fight (without counting as a hub scene)
  if (id.startsWith("rival:") && !c.story.seen.includes(id)) c.story.seen.push(id);
}

/** What a scene's {words} stand for: the player, and the league it belongs to (a league's end names the next one). */
export function sceneVars(c: Career, id: string, mech = ""): Record<string, string> {
  const lm = /^(?:league|talk):(\w+):/.exec(id);
  const bm = /^(boss:\w+):/.exec(id);
  const l: League = (lm && lm[1] in LEAGUES ? (lm[1] as League) : bm ? bossById(bm[1])?.league : undefined) ?? c.league;
  const next = nextLeague(l);
  return { pilot: c.pilot, mech, champ: LEAGUES[l].champion, league: LEAGUES[l].name, next: next ? LEAGUES[next].name : "" };
}
