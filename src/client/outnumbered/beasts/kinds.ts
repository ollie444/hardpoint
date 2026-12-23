// What a beast is made of, written down: its shape and habits, its moves, and what each move does to the ground. The rig
// (rig.ts) and the attacks (monster.ts) work from this alone, so a new one is a model and a page of numbers.

import type { RGB } from "../../pixel3d/models";
import type { Kind as Grit, Stain } from "../effects";
import type { KindId } from "../foes/kinds";

export type Vec = [number, number, number];
/** How a key is reached: s smooth, h settle then creep, a slow then violent, g falling, o fast then soft, b past it and back, l even. */
export type Ease = "s" | "h" | "a" | "g" | "o" | "b" | "l";
/**
 * Only what differs from its guard. A part's name turns it (degrees), `+part` slides it, `*part` scales it and `@leg` moves a
 * foot; `at` moves the whole body, `Y` spins it, `J` opens the jaw and `G` lights it up. Null is back to its guard.
 */
export type Pose = Record<string, number | number[] | null>;
export type Beat =
  | [number, "say" | "snd", string, number?]
  | [number, "glint", string?]
  | [number, "dust" | "chips" | "puff", string, number?, number?, (Grit | number)?]
  | [number, "shake", number];
/** When, how it is reached, and what. */
export type Frame = [number, Ease, Pose];
/** `stops` are when a blow lands: time, how long it sticks there, how hard. `stay` holds the last pose. */
export interface Clip { T: number; stay?: number; stops?: [number, number, number?][]; keys: Frame[]; ev?: Beat[] }

/** A number, or one for when it is calm and one for when it is below half its health. */
export type Rage = number | [number, number];
export type Mark = "dust" | "spikes" | "bolt" | "pop";
interface Shared { rage?: number }
/** What an attack is built from. `t` is when it lands, `h` its harm, `r` or `l` and `w` how far it reaches. */
export interface Effects {
  slam: { d: number; s?: number; y?: number; t: number; r: number; h: number; k?: number; g?: Mark; rings?: Rage; gap?: number };
  fan: { t: number; r: number; a: number; h: number; y?: number; dust?: number; snd?: string };
  lanes: { n?: Rage; sp?: number; t: number; gap?: number; l: number; w: number; h: number; o?: number; y?: number; g?: Mark; snd?: string; beam?: string };
  rush: { a: number; b: number; l: number; min?: number; over?: number; w: number; h: number; y?: number; g?: Mark; pool?: number; end?: number };
  bounce: { n: Rage; a: number; v: number; l: number; w: number; h: number; rest?: number; chip?: Grit };
  leap: { a: number; b: number; r: number; h: number; hop?: number; rings?: Rage; gap?: number; max?: number; g?: Mark };
  burrow: { a: number; b: number; r: number; h: number; g?: Mark; rings?: Rage };
  lob: { n: Rage; t: number; fly?: number; gap?: number; r: number; sp?: number; min?: number; wide?: number; h: number; src?: string | string[]; size?: number; lit?: number; arc?: number; col?: string; g?: Mark; pool?: Stain; snd?: string; hatch?: Partial<Record<KindId, number>> };
  rain: { n: Rage; t: number; r: number; h: number; gap?: number; sp?: number; size?: number; col?: string; lit?: number; g?: Mark; snd?: string; fallers?: number };
  rings: { n: Rage; r: number; gap: number; t: number; dt?: number; h: number; w?: number; g?: Mark; snd?: string };
  volley: { n: Rage; t: number; l: number; w: number; h: number; waves?: Rage; y?: number; turn?: number; snd?: string };
  sweep: { a: number; b: number; n?: number; y0: number; y1: number; l: number; w: number; h: number; src?: string; o?: number; snd?: string };
  pull: { t: number; l: number; w: number };
  call: { t: number; who: Partial<Record<KindId, number>>; at?: string; how?: "rise" | "ring" | "edge"; snd?: string; say?: string };
  blink: { t: number; d?: number };
  guard: { a: number; b: number };
}
export type Effect = { [K in keyof Effects]: [K, Effects[K] & Shared] }[keyof Effects];
/** `near` and `far` are how far off its target may be, `lost` how much health it must have lost, `w` how often. */
export interface Attack { T: Rage; near?: number; far?: number; lost?: number; w?: number; once?: number; tail?: number; fx: Effect[] }

export interface Bounce { hz?: number; z?: number; g?: number; max?: number }
/** A piece that hangs in the air near where it belongs: bobbing, or going round (`orbit`, `r`, `gap`). */
export interface Loose { hz?: number; bob?: number; b2?: number; out?: number; lag?: number; face?: number; orbit?: number; r?: number; gap?: number; up?: number }
export interface Leg { n: string; g: number; back?: number }

export interface Kind {
  name: string;
  hue: string; hue2?: string; tint?: RGB;
  girth: number; tall: number; pace: number;
  /** One of the great, not a lesser one. */
  far?: number;
  mass?: number; quick?: number;
  chip?: Grit; spike?: RGB;
  voice?: string; cry?: string; tread?: string;
  /** How it arrives (out of the sky if it doesn't say), and how it comes apart. */
  enter?: "rise" | "stay" | "fall"; fall?: "drift";
  /** It has seven pieces called crown0 to crown6, and loses one with every seventh of its health. */
  crowns?: number;
  floats?: number;
  stride?: number; high?: number; step?: number; overlap?: number; pitch?: number;
  breath?: number; puff?: number; rock?: number; lean?: number;
  legs?: Leg[];
  /** How far a part turns to look at whoever is near: across, and up and down. */
  look?: Record<string, number[]>;
  jaw?: Record<string, number[]>;
  guard?: Pose;
  hide?: string[]; still?: string[]; rolls?: string[];
  /** Turn about x, y and z, how quickly, how far behind, and how much more when it attacks. */
  sway?: Record<string, number[]>;
  spin?: Record<string, number[]>; spinBoost?: number;
  swing?: Record<string, number>;
  soft?: Record<string, Bounce>;
  loose?: Record<string, Loose | number[]>;
  wheels?: Record<string, number[]>;
  /** A rod between two places: part and point, part and point. */
  ties?: Record<string, [string, Vec, string, Vec]>;
  trail?: { n: string; a: Vec; b: Vec; c: [string, string, string] };
  /** Sparks from a part: how many a second, over how wide a space. */
  embers?: [string, number, number][];
  atk: Record<string, Attack>;
  clips: Record<string, Clip>;
}
