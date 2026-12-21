// The career's story: who talks (with their portraits), and the scenes. The lines themselves are in script.txt, a
// plain-text file anyone can edit (its top explains the format); this reads it. When each scene plays is in story.ts
// and tutorial.ts. scriptProblems() checks the file, and a test runs it, so a typo is caught by line number.

import { BOSSES } from "../engine/bosses";
import { LEAGUE_ORDER, type League } from "../engine/venues";
import { parseScript, type ScriptLine } from "./scriptfile";
import SCRIPT_TEXT from "./script.txt?raw";

export type Speaker =
  | "you"
  | "mechanic"
  | "announcer"
  | "narrator"
  | "system"
  | "boss:gravelking"
  | "boss:metronome"
  | "boss:saintrivet"
  | "boss:nullcrown"
  | "crownpilot";

export interface Character {
  /** The name plate. {pilot} for the player. */
  name: string;
  /** Name plate and placeholder portrait colour. */
  color: string;
  /** Which side of the screen their portrait stands on: you on the left, whoever you talk to on the right. */
  side: "left" | "right";
  /** Portrait art by mood ("" is the default; a mood without art uses it). Without any, a placeholder silhouette. */
  art?: Partial<Record<string, Portrait>>;
  /** Speaks from off stage, with no portrait (the narrator, the tournament's PA). */
  offstage?: boolean;
}

/** A character's portrait: a transparent image in public/portraits/, cut off at the bottom (it rises from behind the
 *  text box). Portraits are drawn at one shared scale and lined up by the eyes, so draw them at matching sizes. */
export interface Portrait {
  file: string;
  /** Which way they look in the file. They're mirrored to face the middle of the screen. */
  faces: "left" | "right";
  /** The middle of the eyes, in the file's pixels. */
  eyes: [x: number, y: number];
  /** The face, for the coach's little box in the first bout: [x, y, w, h] in the file's pixels. */
  face: [x: number, y: number, w: number, h: number];
}

/** The career pilot's looks, picked when the career starts (old saves are "f"). */
export type PilotLook = "f" | "m";
export const PILOT_LOOKS: Record<PilotLook, Portrait> = {
  f: { file: "pilot.webp", faces: "right", eyes: [490, 325], face: [330, 140, 330, 330] },
  m: { file: "pilot-m.webp", faces: "right", eyes: [496, 373], face: [330, 190, 330, 330] },
};
/** Isa, who was inside CROWN-0, by look: the scenes show the opposite of the player's pilot. */
export const ISA_LOOKS: Record<PilotLook, Portrait> = {
  f: { file: "isa-f.webp", faces: "right", eyes: [505, 470], face: [340, 320, 330, 330] },
  m: { file: "isa-m.webp", faces: "right", eyes: [505, 470], face: [340, 320, 330, 330] },
};
let pilotLook: PilotLook = "f";
/** Whose face the player's lines show: set from the career being played. */
export function setPilotLook(look: PilotLook | undefined): void {
  pilotLook = look === "m" ? "m" : "f";
}

const bossName = (id: string): string => BOSSES.find((b) => b.id === id)?.name ?? id.toUpperCase();

export const CHARACTERS: Record<Speaker, Character> = {
  you: { name: "{pilot}", color: "#ffffff", side: "left", art: { "": { file: "pilot.webp", faces: "right", eyes: [490, 325], face: [330, 140, 330, 330] } } }, // see PILOT_LOOKS
  // Tali Voss (script.txt's names block sets the plate)
  mechanic: { name: "TALI", color: "#ffb347", side: "right", art: { "": { file: "mechanic.webp", faces: "right", eyes: [610, 305], face: [460, 140, 330, 330] } } },
  announcer: {
    name: "ANNOUNCER",
    color: "#33c4ff",
    side: "right",
    art: {
      "": { file: "announcer.webp", faces: "left", eyes: [395, 230], face: [270, 90, 330, 330] },
      hype: { file: "announcer-hype.webp", faces: "left", eyes: [410, 210], face: [290, 70, 330, 330] },
    },
  },
  narrator: { name: "", color: "#b8b0d8", side: "right", offstage: true },
  // the Crucible's tournament system: a voice over the PA
  system: { name: "TOURNAMENT SYSTEM", color: "#ff3b4a", side: "right", offstage: true },
  // the champions: Mags Vey, Cassian Rook, Sera Kade, the Crown (names from bosses.ts)
  "boss:gravelking": { name: bossName("boss:gravelking"), color: "#e07a32", side: "right", art: { "": { file: "mags.webp", faces: "right", eyes: [418, 285], face: [253, 120, 330, 330] } } },
  "boss:metronome": { name: bossName("boss:metronome"), color: "#f0d070", side: "right", art: { "": { file: "cassian.webp", faces: "left", eyes: [395, 227], face: [230, 62, 330, 330] } } },
  "boss:saintrivet": { name: bossName("boss:saintrivet"), color: "#5fd6c8", side: "right", art: { "": { file: "sera.webp", faces: "left", eyes: [402, 297], face: [237, 132, 330, 330] } } },
  "boss:nullcrown": { name: bossName("boss:nullcrown"), color: "#ff2a3a", side: "right", art: { "": { file: "crown.webp", faces: "left", eyes: [387, 322], face: [222, 157, 330, 330] } } },
  // who was inside CROWN-0: only ever speaks after the reveal
  crownpilot: { name: "ISA RENN", color: "#ff8a94", side: "right", art: { "": ISA_LOOKS.m } }, // see ISA_LOOKS
};

/** The portrait for a speaker in a mood, if there's art. */
export function portraitOf(who: Speaker, mood = ""): Portrait | null {
  if (who === "you") return PILOT_LOOKS[pilotLook];
  if (who === "crownpilot") return ISA_LOOKS[pilotLook === "f" ? "m" : "f"];
  const art = CHARACTERS[who].art;
  return art?.[mood] ?? art?.[""] ?? null;
}

export interface LineOpts {
  /** Which of the speaker's portraits to show (the announcer has "hype"). */
  mood?: string;
  /** Something on screen to point at while the line is up. */
  point?: string;
  /** The player picks one of these (the line is the player's, with no text); the pick's lines play next. */
  choice?: Option[];
  /** Not a line but something that happens, with no text box (see CUES). */
  cue?: string;
  /** A cue that happens as this line comes up. */
  fire?: string;
}

export interface Option {
  text: string;
  lines: Line[];
}

export type Line = [who: Speaker, text: string, opts?: LineOpts];

export interface Scene {
  /** Shown faintly at the top while it plays: where and when. */
  place?: string;
  /** Played in front of a backdrop instead of the screen underneath (see BACKDROPS). */
  backdrop?: string;
  /** How the backdrop is staged (see STAGINGS): "alone" leaves only the pilot's mech in it. */
  staging?: string[];
  lines: Line[];
}

// ------------------------------------------------------------------------------------------------ the script

/** The speakers' names in script.txt. */
const SPEAKER_OF: Record<string, Speaker> = {
  you: "you",
  tali: "mechanic",
  announcer: "announcer",
  narrator: "narrator",
  system: "system",
  mags: "boss:gravelking",
  cassian: "boss:metronome",
  sera: "boss:saintrivet",
  crown: "boss:nullcrown",
  isa: "crownpilot",
};

/** The name plates the script's names block may set. */
const NAMEABLE = ["tali", "announcer"];

/** What a line can point at (the career screens and the first bout name these on screen). */
export const POINTS = ["slots", "drawpile", "hand", "recal", "lock", "flagged", "fights", "workshop", "makers", "shop", "deck", "pay", "hardpoints", "hub", "row", "fight"];

const PARSED = parseScript(SCRIPT_TEXT);

for (const [who, name] of Object.entries(PARSED.names)) {
  const sp = SPEAKER_OF[who];
  if (sp && NAMEABLE.includes(who)) CHARACTERS[sp].name = name.toUpperCase();
}

const toLines = (ls: ScriptLine[]): Line[] =>
  ls
    .filter((l) => SPEAKER_OF[l.who] || l.who === "cue")
    .map((l): Line => {
      if (l.who === "cue") return ["narrator", "", { cue: l.text.toLowerCase() }];
      const choice = l.choice?.map((o) => ({ text: o.text, lines: toLines(o.lines) }));
      return [SPEAKER_OF[l.who], l.text, l.mood || l.point || choice || l.cue ? { mood: l.mood, point: l.point, choice, fire: l.cue } : undefined];
    });

/** Every scene, from script.txt. */
export const SCENES: Record<string, Scene> = Object.fromEntries(
  Object.entries(PARSED.scenes).map(([id, sc]) => {
    const [backdrop, ...staging] = (sc.backdrop ?? "").split(/[\s,]+/).filter(Boolean);
    return [id, { place: sc.place, backdrop, staging, lines: toLines(sc.lines) }];
  }),
);

/** The backdrops a scene can have: the workshop is the career hub's hangar, with the pilot's mech in it. */
export const BACKDROPS = ["workshop"];
/** Ways to stage a backdrop, after its name: "alone" (no other mechs, nobody working). */
export const STAGINGS = ["alone"];
/** Things a "cue:" line (or a [cue X] tag) can make happen: "wait" is a pause; "clunk" and "sputter" are an old
 *  reactor trying to start; "power on" is it catching, and the pilot's mech starts to idle. */
export const CUES = ["wait", "clunk", "sputter", "power on"];

/** The announcer's lines during matches, by moment (commentary.ts names the moments). */
export const CALLS: Record<string, string[]> = PARSED.calls;

/** The workshop chats between fights: talk:L:n plays at the hub once you've had TALKS[n - 1] fights in league L. */
export const TALKS = [1, 2, 4];
export const talkScene = (league: League, n: number): string => `talk:${league}:${n}`;

/** Every scene the game plays at some point: script.txt needs each of them. */
export const REQUIRED_SCENES: string[] = [
  "opening",
  ...["r1", "r2", "r3", "r4", "r5", "win", "sd1", "sd2"].map((k) => `tut:${k}`),
  ...["intro", "shop", "pay", "fit", "deck", "done"].map((k) => `ws:${k}`),
  ...LEAGUE_ORDER.flatMap((l) => (["intro", "midway", "challenge", "end"] as const).map((b) => `league:${l}:${b}`)),
  ...LEAGUE_ORDER.flatMap((l) => TALKS.map((_, i) => talkScene(l, i + 1))),
  "loss:first",
  "rep:makers",
  "rivals:intro",
  ...["start", "win", "lose"].map((k) => `rival:cassian:${k}`),
  "hall:intro",
  ...BOSSES.flatMap((b) => (["start", "hit", "half", "win", "lose"] as const).map((k) => `${b.id}:${k}`)),
  "finale",
];

/**
 * Everything wrong with script.txt, by line: lines it couldn't read, unknown speakers, moods with no art, pointers
 * to nothing, scenes the game needs that aren't there, and ones it never plays. `calls` are the announcer's moments.
 */
export function scriptProblems(calls: readonly string[] = []): string[] {
  const out = [...PARSED.errors];
  for (const [id, sc] of Object.entries(PARSED.scenes)) {
    if (!REQUIRED_SCENES.includes(id)) out.push(`line ${sc.at}: the game never plays a scene called "${id}"`);
    if (!sc.lines.length) out.push(`line ${sc.at}: scene "${id}" has no lines`);
    const [bd, ...stg] = (sc.backdrop ?? "").split(/[\s,]+/).filter(Boolean);
    if (bd && !BACKDROPS.includes(bd)) out.push(`line ${sc.at}: scene "${id}" has no backdrop called "${bd}" (${BACKDROPS.join(", ")})`);
    for (const s of stg) if (!STAGINGS.includes(s)) out.push(`line ${sc.at}: a backdrop can't be "${s}" (${STAGINGS.join(", ")})`);
    const all = (ls: ScriptLine[]): ScriptLine[] => ls.flatMap((l) => [l, ...(l.choice ?? []).flatMap((o) => all(o.lines))]);
    for (const l of all(sc.lines)) {
      if (l.choice?.length === 1) out.push(`line ${l.at}: a choice with only one option`);
      if (l.who === "cue") {
        if (!CUES.includes(l.text.toLowerCase())) out.push(`line ${l.at}: no cue called "${l.text}" (${CUES.join(", ")})`);
        continue;
      }
      const sp = SPEAKER_OF[l.who];
      if (!sp) {
        out.push(`line ${l.at}: unknown speaker "${l.who}" (${Object.keys(SPEAKER_OF).join(", ")})`);
        continue;
      }
      if (l.mood && !CHARACTERS[sp].art?.[l.mood]) out.push(`line ${l.at}: ${l.who} has no "${l.mood}" portrait`);
      if (l.cue && !CUES.includes(l.cue)) out.push(`line ${l.at}: no cue called "${l.cue}" (${CUES.join(", ")})`);
      if (l.point && !POINTS.includes(l.point)) out.push(`line ${l.at}: can't point at "${l.point}" (${POINTS.join(", ")})`);
    }
  }
  for (const id of REQUIRED_SCENES) if (!PARSED.scenes[id]) out.push(`scene "${id}" is missing`);
  for (const who of Object.keys(PARSED.names)) if (!NAMEABLE.includes(who)) out.push(`names: only ${NAMEABLE.join(" and ")}'s name plates are set here, not "${who}"`);
  for (const k of calls) if (!PARSED.calls[k]?.length) out.push(`"call ${k}" is missing (the announcer would say nothing)`);
  for (const k of Object.keys(PARSED.calls)) if (calls.length && !calls.includes(k)) out.push(`there's no match moment called "call ${k}" (${calls.join(", ")})`);
  return out;
}

/** The scene ids for one league, in the order they play. */
export const leagueScene = (league: League, beat: "intro" | "midway" | "challenge" | "end"): string => `league:${league}:${beat}`;
/** A title bout scene: the champion's id is a boss id (boss:gravelking). */
export const bossScene = (bossId: string, beat: "start" | "hit" | "half" | "win" | "lose"): string => `${bossId}:${beat}`;
