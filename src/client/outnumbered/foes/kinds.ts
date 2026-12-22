// Everyone who can turn up on the other side: what each is made of, how it fights and what it is worth.

import { STRIDE } from "../../pixel3d/skeleton";
import { soldierKit, type SoldierKit } from "../../pixel3d/soldiers";
import { demons } from "./demons";
import { goblins } from "./goblins";
import { greats } from "./greats";
import { skeletons } from "./skeletons";
import { things } from "./things";

export type KindId =
  | "grunt" | "slinger" | "bomber" | "shaman" | "ogre"
  | "sword" | "pike" | "archer" | "mage" | "champion"
  | "rattler" | "boneguard" | "bonebow" | "gravecaller" | "wraith" | "crypt"
  | "imp" | "fiend" | "cultist" | "tormentor" | "brute"
  | "keg" | "totem" | "obelisk" | "drum" | "rift" | "wagon" | "gilded"
  | "ironhide" | "bastion" | "gravebound" | "warden" | "barehide";
/** What is needed to beat one of the great ones: detonations to break its plates, somebody behind it, both of the two down at once, or a friend to break its chain. */
export type Trick = "plates" | "wall" | "twin" | "chain";
/** What it does when it is near enough. Those from `smash` on are marked on the ground before they land. */
export type Strike = "blade" | "arrow" | "bolt" | "fire" | "bomb" | "ward" | "raise" | "smash" | "sweep" | "lunge" | "dash" | "mark" | "quake" | "ram" | "reap" | "chain" | "none";
export interface Kind {
  name: string; kit: () => SoldierKit;
  hp: number; speed: number;
  /** How close it comes, and how much further off some of its kind stand. */
  near: number; spread: number;
  hurt: number; strike: Strike;
  /** Seconds a blow takes, the share of them before it lands, and the wait after: at least, and up to so much more. */
  time: number; at: number; rest: [number, number];
  /** How tall, as a multiple of a soldier, and how long a step. */
  size: number; stride: number;
  /** How hard it must be hit before it leaves the ground. 0 for anyone. */
  poise: number;
  /** It takes little from the front while it stands. */
  shield?: boolean;
  great?: Trick;
  /** How much gold and fury it is worth. */
  worth: number;
  /** Not one of the enemy, only among them: it is not counted, and most of these never move. */
  thing?: boolean;
}
const kind = (name: string, kit: () => SoldierKit, hp: number, speed: number, hurt: number, strike: Strike, more: Partial<Kind> = {}): Kind => ({
  name, kit, hp, speed, hurt, strike, near: 2, spread: 0, time: 0.8, at: 0.44, rest: [0.5, 0.9], size: 1, stride: STRIDE, poise: 0, worth: 1, ...more,
});
const BOW: Partial<Kind> = { near: 15, spread: 9, time: 1.5, at: 0.72, rest: [1.5, 3] };
const CASTS: Partial<Kind> = { near: 13, spread: 6, time: 1.4, at: 0.62, rest: [3, 4], stride: STRIDE * 0.7, worth: 3 };
const THING: Partial<Kind> = { thing: true, poise: Infinity, worth: 6, size: 1.7 };
const HEAVY: Partial<Kind> = { near: 3.6, time: 2, at: 0.62, rest: [0.9, 1], worth: 14 };
const GREAT: Partial<Kind> = { poise: 170, time: 2, at: 0.62, rest: [1, 1.2], worth: 40 };

export const KINDS: Record<KindId, Kind> = {
  grunt: kind("Goblin", goblins.grunt, 30, 6.6, 3, "blade", { size: 0.88, stride: STRIDE * 0.86 }),
  slinger: kind("Slinger", goblins.slinger, 22, 6, 4, "arrow", { ...BOW, size: 0.86, stride: STRIDE * 0.86 }),
  bomber: kind("Bomber", goblins.bomber, 26, 7.6, 24, "bomb", { size: 0.9, near: 2.6, time: 1.05, at: 0.86, stride: STRIDE * 0.86, worth: 2 }),
  shaman: kind("Shaman", goblins.shaman, 60, 5, 0, "ward", { ...CASTS, size: 0.96, worth: 5 }),
  ogre: kind("Ogre", goblins.ogre, 620, 4.6, 34, "smash", { ...HEAVY, size: 2.15, poise: 70, stride: STRIDE * 1.9 }),

  sword: kind("Man-at-arms", () => soldierKit("sword"), 42, 6.2, 4, "blade"),
  pike: kind("Pikeman", () => soldierKit("pike"), 38, 5.6, 4, "blade", { near: 3.2, time: 0.85, at: 0.46 }),
  archer: kind("Archer", () => soldierKit("archer"), 28, 5.8, 4, "arrow", BOW),
  mage: kind("Court mage", () => soldierKit("mage"), 34, 5, 9, "bolt", CASTS),
  champion: kind("Champion", demons.champion, 900, 5, 36, "sweep", { ...HEAVY, near: 4, size: 1.8, poise: 85, stride: STRIDE * 1.6 }),

  rattler: kind("Rattler", skeletons.rattler, 34, 6, 4, "blade"),
  boneguard: kind("Boneguard", skeletons.boneguard, 60, 4.6, 5, "blade", { near: 2.8, time: 1, shield: true, worth: 2 }),
  bonebow: kind("Bone archer", skeletons.bonebow, 26, 5.4, 4, "arrow", BOW),
  gravecaller: kind("Gravecaller", skeletons.gravecaller, 130, 4.4, 0, "raise", { ...CASTS, near: 17, time: 1.8, rest: [5, 3], size: 1.12, worth: 8 }),
  wraith: kind("Wraith", skeletons.wraith, 64, 7.4, 20, "lunge", { near: 7.5, spread: 2, time: 1.15, at: 0.6, rest: [1.2, 1.6], size: 1.1, worth: 4 }),
  crypt: kind("Crypt knight", skeletons.crypt, 1100, 4.8, 40, "sweep", { ...HEAVY, near: 4, size: 2, poise: 95, stride: STRIDE * 1.8 }),

  imp: kind("Imp", demons.imp, 40, 7.4, 5, "blade", { size: 0.86, time: 0.65, rest: [0.35, 0.7], stride: STRIDE * 0.86 }),
  fiend: kind("Fiend", demons.fiend, 58, 5.6, 12, "fire", { ...BOW, near: 13, spread: 7, time: 1.5, rest: [2, 2.6], worth: 3 }),
  cultist: kind("Cultist", demons.cultist, 46, 5.4, 10, "bolt", { ...CASTS, worth: 2 }),
  tormentor: kind("Tormentor", demons.tormentor, 220, 4.6, 26, "mark", { ...CASTS, near: 15, time: 1.7, rest: [2.4, 1.4], size: 1.3, worth: 8 }),
  brute: kind("Brute", demons.brute, 1300, 5.2, 40, "dash", { ...HEAVY, near: 11, time: 1.9, size: 2.2, poise: 100, stride: STRIDE * 1.9 }),

  keg: kind("Powder keg", things.keg, 8, 0, 0, "none", { ...THING, size: 1.5, worth: 0 }),
  totem: kind("War totem", things.totem, 900, 0, 0, "none", THING),
  obelisk: kind("Grave obelisk", things.obelisk, 900, 0, 0, "none", THING),
  drum: kind("War drum", things.drum, 900, 0, 0, "none", { ...THING, size: 1.5 }),
  rift: kind("Rift", things.rift, 900, 0, 0, "none", THING),
  wagon: kind("Wagon", things.wagon, 1100, 3, 0, "none", { ...THING, size: 1.9 }),
  gilded: kind("Gilded goblin", things.gilded, 420, 9.6, 0, "none", { thing: true, poise: 60, size: 1.05, worth: 25 }),

  ironhide: kind("Ironhide", greats.ironhide, 1150, 4.4, 34, "quake", { ...GREAT, great: "plates", near: 4.6, size: 2.75, stride: STRIDE * 2.4 }),
  bastion: kind("Bastion", greats.bastion, 850, 4.4, 38, "ram", { ...GREAT, great: "wall", near: 9, time: 2.1, at: 0.62, size: 2.4, stride: STRIDE * 2 }),
  gravebound: kind("Gravebound", greats.gravebound, 620, 4.8, 34, "reap", { ...GREAT, great: "twin", near: 4.4, size: 2.3, stride: STRIDE * 2 }),
  warden: kind("Warden", greats.warden, 1000, 4.2, 16, "chain", { ...GREAT, great: "chain", near: 14, time: 2.2, at: 0.6, rest: [1.8, 1.4], size: 2.55, stride: STRIDE * 2.2 }),
  barehide: kind("Ironhide", greats.barehide, 1150, 4.4, 34, "quake", { ...GREAT, size: 2.75 }),
};
/** By host, and what to know about each. */
export const GREATS: { id: KindId; n: number; say: string }[] = [
  { id: "ironhide", n: 1, say: "Its plates turn everything aside but detonations" },
  { id: "bastion", n: 1, say: "Nothing gets through the shield. Get behind it" },
  { id: "gravebound", n: 2, say: "Each raises the other. Bring both down together" },
  { id: "warden", n: 1, say: "Hurt it to free whoever it has on its chain" },
];
export const CALLERS: KindId[] = ["totem", "drum", "obelisk", "rift"];
export const KIND_IDS = Object.keys(KINDS) as KindId[];
export const hostOf = (id: KindId): number => { const g = GREATS.findIndex((o) => o.id === id), i = KIND_IDS.indexOf(id); return g >= 0 ? g : i < 5 ? 0 : i < 10 ? 1 : i < 16 ? 2 : 3; };

/** What makes one of them more than the rest. */
export type Affix = "swift" | "warding" | "volatile" | "splitting" | "raging";
export const AFFIXES: Record<Affix, { name: string; say: string; ink: string }> = {
  swift: { name: "the Swift", say: "Half as fast again", ink: "#8fe3f5" },
  warding: { name: "the Warden", say: "Shields all around it", ink: "#8dff6a" },
  volatile: { name: "the Volatile", say: "Goes off when it dies", ink: "#ff8a1f" },
  splitting: { name: "the Many", say: "Breaks into a crowd when it dies", ink: "#d9a7ff" },
  raging: { name: "the Furious", say: "Hits twice as hard below half health", ink: "#ff5a3c" },
};
export const AFFIX_IDS = Object.keys(AFFIXES) as Affix[];
