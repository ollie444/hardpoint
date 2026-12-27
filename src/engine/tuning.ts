// Balance values that can be changed without touching the rules code: each card's numbers, the cards' actions,
// aims and text, every module and frame, the prices and a few match rules. The game's own values are in the files
// they always were (carddefs.ts, catalogue.ts, moves.ts); a Tuning is a list of changes laid on top of them.
//
// Two layers of changes:
// - tuning.json, committed: applied for everyone (server, browser, tools), as soon as the engine loads.
// - the balance editor (/tuning.html) keeps its own in the browser; the game lays those on top when it starts
//   (main.ts). They change only games run in that browser: solo, career, and rooms that browser hosts.
// The editor's EXPORT gives a Tuning to paste into tuning.json, which makes the changes everyone's.

import type { CardId } from "./types";
import { CARDS, type Aim } from "./carddefs";
import {
  FRAMES,
  FRAME_TIER_PRICE,
  FRAME_TIER_STANDING,
  FRAME_UP_PRICE,
  MAKER_MODULES,
  MODULES,
  SLOT_PRICE,
  STANDING_REP,
  TIER_PRICE,
  TIER_STANDING,
  CARD_MODULE,
  type Hardpoint,
  type SlotType,
  type Standing,
  type Tier,
} from "./catalogue";
import { RULES } from "./moves";
import COMMITTED from "./tuning.json";

// ================================================================================================ card numbers

/** One number a card's rules read, at Mk I and Mk II. */
export interface CardNum {
  label: string;
  v: [number, number];
}

const n = (label: string, mk1: number, mk2 = mk1): CardNum => ({ label, v: [mk1, mk2] });
const DMG = (mk1: number, mk2 = mk1) => n("damage", mk1, mk2);
const PUSH = (mk1: number, mk2 = mk1) => n("push", mk1, mk2);

/**
 * The numbers each card's rules use (ranges and how many tiles live in its aim, in carddefs.ts). The resolver and
 * the telegraph read these through cardNum, so a change here changes the fight and what the board shows.
 */
export const CARD_NUMS: Partial<Record<CardId, Record<string, CardNum>>> = {
  // stock
  jab: { dmg: DMG(2), push: PUSH(1) },
  potshot: { dmg: DMG(1) },
  guard: { reduce: n("less damage per hit", 1) },
  // movement
  bulldoze: { dmg: DMG(1), push: PUSH(1) },
  ram: { dmg: DMG(2), push: PUSH(1), self: n("damage to you (Mk II: none)", 1, 0) },
  quickstep: { bonus: n("next attack +damage", 1) },
  zipline: { bump: n("extra bump damage to a mech you bump", 0, 1) },
  // melee
  kick: { dmg: DMG(1), push: PUSH(2, 3) },
  shoulder: { dmg: DMG(1), push: PUSH(1) },
  passcut: { dmg: DMG(1, 2) },
  haymaker: { dmg: DMG(2), push: PUSH(1) },
  swipe: { dmg: DMG(2, 3) },
  whirl: { dmg: DMG(1) },
  cut: { dmg: DMG(3) },
  stun: { dmg: DMG(2) },
  allin: { perX: n("damage per X", 2), base: n("damage on top", 1), cut: n("less damage to you", 0, 1) },
  scrapburst: { dmg: DMG(3), push: PUSH(1), self: n("damage to you", 2, 1) },
  cyclone: { dmg: DMG(2), push: PUSH(1) },
  quake: { dmg: n("damage next to you (1 less each ring out)", 3), radius: n("rings hit", 1, 3) },
  vendetta: { base: n("damage before missing Structure", 1), max: n("most damage", 6), push: PUSH(1, 2), self: n("damage to you", 1) },
  issen: { dmg: DMG(4, 5), hurt: n("less damage if you lost Structure", 2) },
  // ranged
  missile: { dmg: DMG(2) },
  mortar: { dmg: DMG(1) },
  mine: { dmg: n("damage when dropped on a mech", 1), trap: n("damage to a mech that walks in", 3) },
  railshot: { dmg: DMG(2, 3) },
  harpoon: { dmg: DMG(1, 2), pull: n("pull", 3) },
  bombard: { dmg: DMG(2, 3) },
  cluster: { dmg: n("damage in the middle", 3, 4), splash: n("damage around it", 1) },
  strafe: { dmg: DMG(1, 2) },
  hellfire: { dmg: DMG(2) },
  scoot: { dmg: DMG(2) },
  // defend
  fortify: { reduce: n("less damage per hit", 2, 3) },
  anchor: { reduce: n("less damage per hit (Mk II only)", 0, 1) },
  barrier: { melee: n("less melee damage (Mk II only)", 0, 1) },
  fieldrepair: { repair: n("repair", 1, 2) },
  parry: { riposte: n("damage back", 2) },
  lockdown: { repair: n("repair at round end (Mk II only)", 0, 1) },
  brace: { reduce: n("less damage per hit", 1) },
  selfdestruct: { dmg: DMG(1), push: PUSH(1) },
};

/** A number a card's rules use, at a level. `fallback` if the card has no such number. */
export const cardNum = (card: CardId, key: string, level = 1, fallback = 0): number => CARD_NUMS[card]?.[key]?.v[level >= 2 ? 1 : 0] ?? fallback;

// ================================================================================================ the changes

export interface CardTune {
  name?: string;
  ap?: [number, number];
  aim?: [Aim, Aim];
  rules?: [string, string];
  face?: [string, string];
  face2?: [string, string];
  flavour?: string;
  nums?: Record<string, [number, number]>;
}
export interface ModuleTune {
  name?: string;
  slot?: SlotType;
  tier?: Tier;
  energy?: number;
  text?: [string, string];
}
export interface FrameTune {
  name?: string;
  tier?: 0 | 1 | 2 | 3;
  structure?: number;
  energy?: number;
  hardpoints?: Hardpoint[];
  price?: number;
  standing?: Standing;
  traitText?: string;
}
export interface Tuning {
  cards?: Record<string, CardTune>;
  modules?: Record<string, ModuleTune>;
  frames?: Record<string, FrameTune>;
  makerModules?: Record<string, { text?: string }>;
  prices?: {
    moduleTier?: number[];
    frameTier?: number[];
    energyUp?: { first: number; more: number };
    hpUp?: { first: number; more: number };
    slot?: number;
    standing?: Partial<Record<Standing, number>>;
  };
  rules?: Partial<typeof RULES>;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** The game's own values, as they were before any change: what RESET goes back to. */
const BASE = clone({
  cards: CARDS,
  nums: CARD_NUMS,
  modules: MODULES,
  frames: FRAMES,
  makerModules: MAKER_MODULES,
  moduleTier: TIER_PRICE,
  frameTier: FRAME_TIER_PRICE,
  up: FRAME_UP_PRICE,
  slot: SLOT_PRICE,
  standing: STANDING_REP,
  rules: RULES,
});

/** The game's own values, untouched by any tuning (for the editor, to show what changed). */
export const baseValues = () => BASE;

const copyInto = <T extends object>(to: T, from: T) => {
  for (const k of Object.keys(to)) if (!(k in from)) delete (to as Record<string, unknown>)[k];
  Object.assign(to, clone(from));
};
const setNums = (to: number[], from: number[]) => from.forEach((v, i) => (to[i] = v));

/** Puts every value back to the game's own. */
function restore(): void {
  for (const id of Object.keys(CARDS)) copyInto(CARDS[id], BASE.cards[id]);
  for (const id of Object.keys(CARD_NUMS) as CardId[]) copyInto(CARD_NUMS[id]!, BASE.nums[id]!);
  for (const id of Object.keys(MODULES)) copyInto(MODULES[id], BASE.modules[id]);
  for (const id of Object.keys(FRAMES)) copyInto(FRAMES[id], BASE.frames[id]);
  for (const id of Object.keys(MAKER_MODULES) as (keyof typeof MAKER_MODULES)[]) copyInto(MAKER_MODULES[id], BASE.makerModules[id]);
  setNums(TIER_PRICE, BASE.moduleTier);
  setNums(FRAME_TIER_PRICE, BASE.frameTier);
  copyInto(FRAME_UP_PRICE.energy, BASE.up.energy);
  copyInto(FRAME_UP_PRICE.hp, BASE.up.hp);
  SLOT_PRICE.base = BASE.slot.base;
  Object.assign(STANDING_REP, BASE.standing);
  Object.assign(RULES, BASE.rules);
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const pair = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every(num);
const strs = (x: unknown): x is [string, string] => Array.isArray(x) && x.length === 2 && x.every((s) => typeof s === "string");

/** Lays changes on top of the game's own values (any earlier changes are dropped first). Unknown ids are skipped. */
function lay(t: Tuning): void {
  for (const [id, c] of Object.entries(t.cards ?? {})) {
    const d = CARDS[id];
    if (!d || !c) continue;
    if (typeof c.name === "string") d.name = c.name;
    if (pair(c.ap)) d.ap = [...c.ap];
    if (Array.isArray(c.aim) && c.aim.length === 2) d.aim = clone(c.aim);
    if (strs(c.rules)) d.rules = [...c.rules];
    if (strs(c.face)) d.face = [...c.face];
    if (strs(c.face2)) d.face2 = [...c.face2];
    if (typeof c.flavour === "string") d.flavour = c.flavour;
    for (const [k, v] of Object.entries(c.nums ?? {})) {
      const slot = CARD_NUMS[id]?.[k];
      if (slot && pair(v)) slot.v = [...v];
    }
  }
  for (const [id, m] of Object.entries(t.modules ?? {})) {
    const d = MODULES[id];
    if (!d || !m) continue;
    if (typeof m.name === "string") d.name = m.name;
    if (m.slot) d.slot = m.slot;
    if (m.tier && [1, 2, 3].includes(m.tier)) {
      d.tier = m.tier;
      d.standing = TIER_STANDING[m.tier];
    }
    if (num(m.energy)) d.energy = m.energy;
    if (strs(m.text) && d.text) d.text = [...m.text];
  }
  // tier prices first: a frame's price follows its tier unless it was given one of its own
  const p = t.prices ?? {};
  if (Array.isArray(p.moduleTier)) setNums(TIER_PRICE, p.moduleTier.filter(num));
  if (Array.isArray(p.frameTier)) setNums(FRAME_TIER_PRICE, p.frameTier.filter(num));
  if (p.energyUp && num(p.energyUp.first) && num(p.energyUp.more)) Object.assign(FRAME_UP_PRICE.energy, p.energyUp);
  if (p.hpUp && num(p.hpUp.first) && num(p.hpUp.more)) Object.assign(FRAME_UP_PRICE.hp, p.hpUp);
  if (num(p.slot)) SLOT_PRICE.base = p.slot;
  for (const [k, v] of Object.entries(p.standing ?? {})) if (k in STANDING_REP && num(v)) STANDING_REP[k as Standing] = v;
  for (const f of Object.values(FRAMES)) {
    f.price = FRAME_TIER_PRICE[f.tier];
    f.standing = FRAME_TIER_STANDING[f.tier];
  }
  for (const [id, f] of Object.entries(t.frames ?? {})) {
    const d = FRAMES[id];
    if (!d || !f) continue;
    if (typeof f.name === "string") d.name = f.name;
    if (num(f.tier) && f.tier >= 0 && f.tier <= 3) {
      d.tier = f.tier;
      d.price = FRAME_TIER_PRICE[f.tier];
      d.standing = FRAME_TIER_STANDING[f.tier];
    }
    if (num(f.structure)) d.structure = f.structure;
    if (num(f.energy)) {
      d.energy = f.energy;
      d.energyCap = f.energy + 1;
    }
    if (Array.isArray(f.hardpoints)) d.hardpoints = [...f.hardpoints];
    if (num(f.price)) d.price = f.price;
    if (f.standing) d.standing = f.standing;
    if (typeof f.traitText === "string") d.traitText = f.traitText;
  }
  for (const [id, m] of Object.entries(t.makerModules ?? {})) {
    const d = MAKER_MODULES[id as keyof typeof MAKER_MODULES];
    if (d && typeof m?.text === "string") d.text = m.text;
  }
  for (const [k, v] of Object.entries(t.rules ?? {})) if (k in RULES && num(v)) RULES[k as keyof typeof RULES] = v;
}

let local: Tuning = {};

/** The browser's own changes (from the balance editor), laid on top of tuning.json. */
export function applyTuning(t: Tuning = {}): void {
  local = clone(t);
  restore();
  lay(COMMITTED as Tuning);
  lay(local);
  // a card can have moved to another module's list only through code, but keep the lookup whole
  for (const m of Object.values(MODULES)) for (const c of [...m.cards, ...(m.mk2Cards ?? [])]) CARD_MODULE[c] = m.id;
}

/** The changes in tuning.json (everyone's). */
export const committedTuning = (): Tuning => clone(COMMITTED as Tuning);
/** The browser's own changes now in play. */
export const localTuning = (): Tuning => clone(local);
/** Does this browser play with changes of its own? */
export const hasLocalTuning = (): boolean => JSON.stringify(local) !== "{}";

applyTuning();
