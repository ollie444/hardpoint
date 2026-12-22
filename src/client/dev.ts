// Dev commands: a console for testing (press ` to open it), also callable as window.hpdev("cr 1000").
// Career commands change the loaded career and save it; match commands only work in local fights
// (solo and career), where the room runs in this tab.

import {
  type Career,
  type Tally,
  frameOf,
  refreshBoard,
  startFight,
  topUpDecks,
  finishFight,
  loadoutOf,
  addRep,
  cancelCart,
  titleDue,
  fameText,
  LEAGUES,
  type Fight,
  type Rewards,
  skipTutorial,
} from "../career/career";
import { SCENES } from "../story/script";
import { save as lsSave } from "./store";
import { UNLOCKS_DEV_KEY } from "./careerui";
import { BASIC_DECK, FRAMES, MODULES, EXTRA_SLOTS, MAKER_ORDER, LEAGUE_ORDER, STANDING_REP, kitOf, kitStructure, type League, type MakerId, hypeValue } from "../engine";
import type { Room } from "../net/room";
import type { CareerUI } from "./careerui";

export interface DevHost {
  career: CareerUI;
  /** The room of a local fight on screen, if any. */
  room(): Room | null;
  /** Play a story scene now. */
  play(id: string): void;
}

const HELP = [
  "CAREER: CR <N>  FAME <N>  LEAGUE <NAME/NEXT>  REP <MAKER/ALL> <N>  UNLOCK  SPONSOR <MAKER>",
  "        GIVE <PART/ALL> [MK]  FRAME <ID>  MK <1-2>  UP <E> <S>  HEAL  BOARD  FIGHTWIN [N]  FIGHTLOSE [N]",
  "STORY:  BOSS (CALL THE TITLE BOUT)  BOSSWIN  BOSSLOSE  SKIP [LEAGUES]  AUTO [FIGHTS] [WIN%]",
  "        FINALE (WIN SCREEN)  MECHS <ALL/NONE/EARNED> (CHAMPION MECHS IN MULTIPLAYER)",
  "        SCENE <ID> (PLAY ONE)  SCENES (LIST)  STORY [RESET]  TUTORIAL <FIGHT/WORKSHOP/DONE>",
  "MATCH:  WIN  LOSE  HP <N>  KILL <NAME>  NOW (RESOLVE THE ROUND)",
  "OTHER:  HELP  PARTS  FRAMES",
];

export function runDev(host: DevHost, line: string): string[] {
  const [cmd = "", ...args] = line.trim().toLowerCase().split(/\s+/);
  const num = (i: number, d = 0) => (args[i] !== undefined && !Number.isNaN(Number(args[i])) ? Number(args[i]) : d);
  const ui = host.career;
  const c: Career | null = ui.career;
  const room = host.room();
  const needCareer = (): Career => {
    if (!c) throw new Error("open a career first");
    return c;
  };
  const done = (msg: string): string[] => {
    if (c) ui.persist();
    return [msg.toUpperCase()];
  };
  try {
    switch (cmd) {
      case "":
      case "help":
      case "?":
        return HELP;
      case "parts":
        return chunk(Object.keys(MODULES).join(" "));
      case "frames":
        return chunk(Object.keys(FRAMES).join(" "));
      // ---------------------------------------------------------------------------- career
      case "cr":
      case "credits": {
        const k = needCareer();
        k.credits = Math.max(0, k.credits + num(0, 1000));
        return done(`credits: ${k.credits}`);
      }
      case "fame": {
        const k = needCareer();
        k.fame = Math.max(0, k.fame + num(0, 50));
        return done(`fame: ${k.fame}`);
      }
      case "league": {
        const k = needCareer();
        const want = args[0] === "next" ? LEAGUE_ORDER[Math.min(LEAGUE_ORDER.length - 1, LEAGUE_ORDER.indexOf(k.league) + 1)] : (LEAGUE_ORDER.find((l) => l.startsWith(args[0] ?? "")) as League | undefined);
        if (!want) return [`LEAGUES: ${LEAGUE_ORDER.join(" ").toUpperCase()}`];
        k.league = want;
        topUpDecks(k);
        k.fame = Math.max(k.fame, LEAGUES[want].floor);
        refreshBoard(k);
        return done(`league: ${LEAGUES[want].name}`);
      }
      case "rep": {
        const k = needCareer();
        const who = args[0] === "all" ? MAKER_ORDER.filter((m) => m !== "circuit") : [maker(args[0])];
        for (const m of who) addRep(k, m, num(1, 100));
        return done(who.map((m) => `${m} ${k.rep[m]}`).join(", "));
      }
      case "unlock": {
        const k = needCareer();
        for (const m of MAKER_ORDER) if (m !== "circuit") k.rep[m] = Math.max(k.rep[m] ?? 0, STANDING_REP.sponsor);
        if (args[0]) k.sponsor = maker(args[0]);
        return done(`every maker at ${STANDING_REP.sponsor} rep${k.sponsor ? `, sponsor ${k.sponsor}` : ""}`);
      }
      case "sponsor": {
        const k = needCareer();
        k.sponsor = maker(args[0]);
        k.rep[k.sponsor] = Math.max(k.rep[k.sponsor] ?? 0, STANDING_REP.sponsor);
        return done(`sponsor: ${k.sponsor}`);
      }
      case "give": {
        const k = needCareer();
        const mk = Math.max(1, Math.min(2, num(1, 1)));
        const ids = args[0] === "all" ? Object.keys(MODULES) : [args[0]];
        for (const id of ids) {
          if (!MODULES[id ?? ""]) return [`NO PART '${id ?? ""}'. TRY: PARTS`];
          k.modules.push({ uid: k.nextUid++, id, mk });
        }
        return done(`gave ${ids.length === 1 ? MODULES[ids[0]].name : `${ids.length} parts`} (mk ${mk})`);
      }
      case "frame": {
        const k = needCareer();
        const id = args[0] ?? "";
        if (!FRAMES[id]) return [`NO FRAME '${id}'. TRY: FRAMES`];
        const uid = k.nextUid++;
        const def = FRAMES[id];
        k.frames.push({ uid, frame: id, mk: 1, slots: def.hardpoints.map(() => null), deck: [...BASIC_DECK], bills: 0, owed: 0, name: def.name.toUpperCase() });
        k.active = uid;
        return done(`new ${def.name}, now active`);
      }
      case "mk": {
        const k = needCareer();
        const f = frameOf(k)!;
        if (FRAMES[f.frame].unique) return ["THE REVENANT HAS NO MK. TRY: UP <ENERGY> <STRUCTURE>"];
        f.mk = Math.max(1, Math.min(2, num(0, f.mk + 1)));
        return done(`${f.name}: mk ${f.mk}`);
      }
      case "up": {
        // the Revenant's upgrades, set outright, and every hardpoint
        const k = needCareer();
        const f = frameOf(k)!;
        if (!FRAMES[f.frame].unique) return ["ONLY THE REVENANT TAKES UPGRADES. TRY: MK <1-2>"];
        f.up = { energy: Math.max(0, num(0, (f.up?.energy ?? 0) + 1)), hp: Math.max(0, num(1, (f.up?.hp ?? 0) + 1)) };
        for (const h of EXTRA_SLOTS) if (!f.extra?.includes(h)) (f.extra = [...(f.extra ?? []), h]), f.slots.push(null);
        return done(`${f.name}: energy +${f.up.energy}, structure +${f.up.hp}, every hardpoint`);
      }
      case "heal": {
        const k = needCareer();
        for (const f of k.frames) (f.bills = 0), (f.owed = 0);
        return done("repaired every frame");
      }
      case "board": {
        const k = needCareer();
        refreshBoard(k);
        return done(`new fight board: ${k.board.length} fights`);
      }
      case "fightwin":
      case "fightlose": {
        const k = needCareer();
        if (k.pending) return ["FINISH OR FORFEIT THE FIGHT IN PROGRESS FIRST"];
        const f = k.board[Math.max(0, num(0, 1) - 1)];
        if (!f) return ["NO SUCH FIGHT ON THE BOARD"];
        const r = devFight(k, f, cmd === "fightwin");
        ui.persist();
        if (typeof r === "string") return [r.toUpperCase()];
        ui.showResults(r);
        return [cmd === "fightwin" ? "WON IT" : "LOST IT"];
      }
      // ---------------------------------------------------------------------------- the story
      case "boss": {
        const k = needCareer();
        if (k.champion) return ["ALREADY WORLD CHAMPION: THERE IS NO TITLE BOUT IN ENDLESS MODE"];
        k.fame = Math.max(k.fame, LEAGUES[k.league].mark);
        refreshBoard(k);
        return done(`${LEAGUES[k.league].champion} is waiting: title bout on the board`);
      }
      case "bosswin":
      case "bosslose": {
        const k = needCareer();
        if (k.pending) return ["FINISH OR FORFEIT THE FIGHT IN PROGRESS FIRST"];
        if (k.champion) return ["ALREADY WORLD CHAMPION"];
        const r = bossFight(k, cmd === "bosswin");
        ui.persist();
        if (typeof r === "string") return [r.toUpperCase()];
        ui.showResults(r);
        return [cmd === "bosswin" ? `BEAT ${r.fight.rivals[0].name}` : `LOST TO ${r.fight.rivals[0].name}`];
      }
      case "skip": {
        // beat this league's champion (and the next n-1), with a few wins first so the fame chart has a climb
        const k = needCareer();
        if (k.pending) return ["FINISH OR FORFEIT THE FIGHT IN PROGRESS FIRST"];
        let last: Rewards | string = "already world champion";
        for (let i = 0; i < Math.max(1, num(0, 1)) && !k.champion; i++) {
          for (let j = 0; j < 40 && !titleDue(k); j++) devFight(k, k.board.find((f) => f.kind !== "title") ?? k.board[0], true);
          last = bossFight(k, true);
        }
        ui.persist();
        if (typeof last === "string") return [last.toUpperCase()];
        ui.showResults(last);
        return done(k.champion ? "world champion" : `now in ${LEAGUES[k.league].name}, ${fameText(k.fame)} fame`);
      }
      case "auto": {
        // play n fights from the board at once, won at the given rate, taking the title bout whenever it's up
        const k = needCareer();
        if (k.pending) return ["FINISH OR FORFEIT THE FIGHT IN PROGRESS FIRST"];
        const n = Math.max(1, Math.min(500, num(0, 20)));
        const rate = Math.max(0, Math.min(100, num(1, 70))) / 100;
        let w = 0, played = 0;
        const crowned = k.champion;
        for (; played < n; played++) {
          const f = k.board.find((x) => x.kind === "title") ?? k.board.find((x) => x.entry <= k.credits) ?? k.board[0];
          const win = Math.random() < rate;
          const r = devFight(k, f, win);
          if (typeof r === "string") return [r.toUpperCase()];
          if (win) w++;
          if (!crowned && k.champion) {
            played++;
            break;
          }
        }
        ui.persist();
        if (!crowned && k.champion) ui.showFinale();
        return done(`${played} fights, ${w} won. ${LEAGUES[k.league].name}, ${fameText(k.fame)} fame, ${k.credits} cr`);
      }
      case "finale": {
        const k = needCareer();
        if (!k.champion) return ["NOT WORLD CHAMPION YET. TRY SKIP 4 OR AUTO 200"];
        ui.showFinale();
        return ["THE CHAMPION'S SCREEN"];
      }
      case "scene": {
        const id = Object.keys(SCENES).find((k) => k === args[0]) ?? Object.keys(SCENES).find((k) => k.startsWith(args[0] ?? "~"));
        if (!id) return ["NO SUCH SCENE. TRY: SCENES"];
        host.play(id);
        return [`PLAYING ${id.toUpperCase()}`];
      }
      case "scenes":
        return chunk(Object.keys(SCENES).join(" "), 100);
      case "story": {
        const k = needCareer();
        if (args[0] === "reset") {
          k.story.seen = [];
          if (k.pending) k.pending.beats = [];
          return done("every scene unseen: they play again as they come up");
        }
        return [`TUTORIAL: ${k.story.tutorial.toUpperCase()}. ${k.story.seen.length} SCENES SEEN: ${k.story.seen.join(" ").toUpperCase()}`.slice(0, 200)];
      }
      case "tutorial": {
        const k = needCareer();
        if (k.pending) return ["FINISH OR FORFEIT THE FIGHT IN PROGRESS FIRST"];
        const want = args[0] ?? "";
        if (want === "done" || want === "skip") skipTutorial(k);
        else if (want === "fight" || want === "workshop") {
          k.story.tutorial = want;
          k.story.seen = k.story.seen.filter((id) => !id.startsWith("ws:") && id !== "opening" && id !== "league:pit:intro");
          if (want === "fight") k.board = [];
          refreshBoard(k);
        } else return ["TUTORIAL FIGHT, WORKSHOP OR DONE"];
        return done(`tutorial: ${k.story.tutorial}`);
      }
      case "mechs": {
        const v = args[0] === "all" || args[0] === "none" ? args[0] : "";
        lsSave(UNLOCKS_DEV_KEY, v);
        return [v ? `CHAMPION MECHS: ${v.toUpperCase()}` : "CHAMPION MECHS: THE ONES YOUR CAREERS EARNED"];
      }
      // ---------------------------------------------------------------------------- match
      case "win":
      case "lose":
      case "hp":
      case "kill":
      case "now": {
        if (!room) return ["ONLY IN A LOCAL FIGHT (SOLO OR CAREER)"];
        const you = room.devYou();
        const msg = room.devPoke((m) => {
          if (cmd === "win") for (const x of m.mechs) if (x.alive && x.id !== you) x.hp = 0;
          if (cmd === "lose") for (const x of m.mechs) if (x.id === you) x.hp = 0;
          if (cmd === "hp") for (const x of m.mechs) if (x.id === you) x.hp = Math.max(1, num(0, 6));
          if (cmd === "kill") {
            const seats = room.view().seats;
            const s = seats.find((x) => x.name.toLowerCase().startsWith(args[0] ?? "~"));
            const x = s && m.mechs.find((y) => y.id === s.id);
            if (!x) throw new Error(`no pilot '${args[0] ?? ""}'`);
            x.hp = 0;
          }
        }, cmd !== "hp");
        return [msg.toUpperCase()];
      }
      default:
        return [`UNKNOWN COMMAND '${cmd.toUpperCase()}'. TYPE HELP`];
    }
  } catch (e) {
    return [String((e as Error).message ?? e).toUpperCase()];
  }
}

/** Settle a fight from the board as a win or a loss without playing it (the entry fee is waived). */
function devFight(k: Career, f: Fight, win: boolean): Rewards | string {
  cancelCart(k);
  k.credits += f.entry;
  const started = startFight(k, f.id, 1234);
  if (typeof started === "string") return started;
  const l = loadoutOf(k);
  const hp = kitStructure(kitOf(l), l.damaged ?? 0);
  const t: Tally = { ringouts: win ? f.rivals.length : 0, destroyed: 0, minHp: win ? hp : 0, startHp: hp, rounds: 6, played: [] };
  // enough hype to fill in the summary
  const n = win ? f.rivals.length : 0;
  t.hype = { hits: 3 + n, reads: 2, kos: n, ringouts: n, points: hypeValue("hit") * (1 + n) + hypeValue("read") * 2 + hypeValue("ringout") * n };
  return finishFight(k, win ? 1 : f.rivals.length + 1, t) ?? "no fight to settle";
}

/** Call the title bout if it isn't up yet, and settle it. */
function bossFight(k: Career, win: boolean): Rewards | string {
  if (!titleDue(k)) k.fame = LEAGUES[k.league].mark;
  refreshBoard(k);
  const f = k.board.find((x) => x.kind === "title");
  if (!f) return "no title bout";
  return devFight(k, f, win);
}

function maker(s: string | undefined): Exclude<MakerId, "basic"> {
  const m = MAKER_ORDER.find((x) => x.startsWith(s ?? "~"));
  if (!m || m === "circuit") throw new Error(`makers: ${MAKER_ORDER.filter((x) => x !== "circuit").join(" ")}`);
  return m;
}

function chunk(text: string, w = 90): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.toUpperCase().split(" ")) {
    if ((line + " " + word).length > w) (out.push(line), (line = word));
    else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out;
}
