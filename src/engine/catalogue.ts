// The catalogue: makers, frames, modules and the prebuilt mechs, all as data. Kits (kit.ts) are worked out from
// these, and the career shop sells them.

import type { CardId } from "./types";
import { BASIC_DECK, type MakerId } from "./carddefs";

export type SlotType = "head" | "chassis" | "back" | "arm" | "legs" | "generic";
/** A frame's hardpoints. Arm L and Arm R are both "arm"; the side only matters for the art. */
export type Hardpoint = "head" | "chassis" | "back" | "armL" | "armR" | "legs" | "generic";
export type Standing = "walkin" | "customer" | "partner" | "sponsor";

export const STANDING_ORDER: Standing[] = ["walkin", "customer", "partner", "sponsor"];
export const STANDING_REP: Record<Standing, number> = { walkin: 0, customer: 100, partner: 250, sponsor: 500 };
export const STANDING_NAMES: Record<Standing, string> = { walkin: "WALK-IN", customer: "CUSTOMER", partner: "PARTNER", sponsor: "SPONSOR" };

export interface Maker {
  id: Exclude<MakerId, "basic">;
  name: string;
  short: string;
  archetype: string;
  pitch: string;
  rival: MakerId | null;
  /** Main, accent and dark shade, for module art and card stripes. */
  colors: [string, string, string];
}

export const MAKERS: Record<Exclude<MakerId, "basic">, Maker> = {
  circuit: { id: "circuit", name: "Circuit Standard", short: "CIRCUIT", archetype: "Generalist", pitch: "League-issued stock parts, always in stock.", rival: null, colors: ["#8b93a1", "#d8dde6", "#4a505c"] },
  calder: { id: "calder", name: "Calder & Vey Motorworks", short: "CALDER&VEY", archetype: "Skirmish", pitch: "Racing heritage: shoot on the move.", rival: "bastion", colors: ["#e9eef2", "#2fd1c4", "#7d8a96"] },
  brannock: { id: "brannock", name: "Brannock Heavy Industries", short: "BRANNOCK", archetype: "Close combat", pitch: "Demolition gear brought into the ring.", rival: "lumen", colors: ["#f2c230", "#2b2b2b", "#9c7a12"] },
  lumen: { id: "lumen", name: "Lumen Ordnance", short: "LUMEN", archetype: "Ranged", pitch: "Artillery makers who never get close.", rival: "brannock", colors: ["#6f7a45", "#ff8a2a", "#3f4627"] },
  bastion: { id: "bastion", name: "Bastion Foundry", short: "BASTION", archetype: "Bulwark", pitch: "Siege armour: outlast them.", rival: "calder", colors: ["#6b7f96", "#b9c8d8", "#3a4757"] },
  kestrel: { id: "kestrel", name: "Kestrel Systems", short: "KESTREL", archetype: "Agility", pitch: "Flight tech: never where the shot lands.", rival: "redledger", colors: ["#8a5cd6", "#d9c2ff", "#4a2f7a"] },
  redledger: { id: "redledger", name: "Red Ledger Collective", short: "RED LEDGER", archetype: "Self-damage", pitch: "Outlaw tuners: every part costs Structure.", rival: "kestrel", colors: ["#b04a2f", "#ffb36b", "#5e2417"] },
  meridian: { id: "meridian", name: "Meridian Data", short: "MERIDIAN", archetype: "Utility", pitch: "Processing, prediction, card flow.", rival: null, colors: ["#1d2326", "#4dff9a", "#0b0f10"] },
  hagane: { id: "hagane", name: "Hagane Blade Works", short: "HAGANE", archetype: "Duelist", pitch: "Swordsmiths to the Circuit: cut once, never be cut.", rival: "brannock", colors: ["#2a2430", "#ff4b3a", "#0f0b12"] },
};

export const MAKER_ORDER = Object.keys(MAKERS) as (keyof typeof MAKERS)[];

/**
 * Every frame comes with its maker's module built in: no hardpoint, no energy, can't be removed or upgraded. It shows
 * in the mech's module list like any other part. `passive` is the id the rules read (kit.passives).
 */
export interface MakerModule {
  id: string;
  name: string;
  maker: keyof typeof MAKERS;
  passive: string;
  text: string;
}

export const MAKER_MODULES: Record<keyof typeof MAKERS, MakerModule> = {
  circuit: { id: "leaguemount", name: "League Mount", maker: "circuit", passive: "leaguemount", text: "+1 GENERIC hardpoint, which fits any module." },
  kestrel: { id: "reflexcore", name: "Reflex Core", maker: "kestrel", passive: "reflexcore", text: "Your moves have PRIORITY." },
  brannock: { id: "heavyact", name: "Heavy Actuators", maker: "brannock", passive: "heavyact", text: "Your melee attacks deal +1 damage." },
  lumen: { id: "rangefinder", name: "Rangefinder", maker: "lumen", passive: "rangefinder", text: "Your ranged attacks get +1 range." },
  bastion: { id: "shockabsorbers", name: "Shock Absorbers", maker: "bastion", passive: "shockabsorbers", text: "Bumps deal you no damage." },
  calder: { id: "telemetry", name: "Race Telemetry", maker: "calder", passive: "telemetry", text: "After you move, your next ranged attack this round gets +1 range." },
  redledger: { id: "adrenal", name: "Adrenal Loop", maker: "redledger", passive: "adrenal", text: "At half Structure or less, draw 1 extra card at the end of each round." },
  hagane: { id: "kata", name: "Kata Servos", maker: "hagane", passive: "kata", text: "Your DEFEND cards last until the round ends. Each ends early if you take damage, move, or play another DEFEND card." },
  meridian: { id: "datacache", name: "Data Cache", maker: "meridian", passive: "datacache", text: "Draw 1 card at the end of each round, unless your hand is refilling." },
};

// ------------------------------------------------------------------------------------------------ frames

export type FrameSize = "light" | "medium" | "heavy";

export interface Frame {
  id: string;
  name: string;
  maker: keyof typeof MAKERS;
  /** 0 the stock Journeyman, 1 entry, 2 line, 3 flagship: sets price and the standing it needs. */
  tier: 0 | 1 | 2 | 3;
  structure: number;
  /** Energy at Mk I (Mk II adds 1). */
  energy: number;
  energyCap: number;
  hardpoints: Hardpoint[];
  /** The frame's own passive, by id ("none" for entry frames). */
  trait: string;
  traitName: string;
  traitText: string;
  /** Kept for older data: passives built into the frame as if a part were fitted. No frame has any now. */
  passives?: Record<string, number>;
  price: number;
  standing: Standing;
  size: FrameSize;
  /** One of a kind: the career's own mech. It takes FrameUps instead of a Mk II, and isn't sold or picked in lobbies. */
  unique?: boolean;
}

export const FRAME_TIER_NAMES = ["STOCK", "ENTRY", "LINE", "FLAGSHIP"];
export const FRAME_TIER_PRICE = [0, 600, 1400, 3500];
export const FRAME_TIER_STANDING: Standing[] = ["walkin", "walkin", "customer", "partner"];

type FrameSpec = Omit<Frame, "id" | "price" | "standing" | "energyCap" | "traitName" | "trait" | "traitText"> & { trait?: string; traitName?: string; traitText?: string };
const F = (id: string, d: FrameSpec): Frame => ({
  id,
  ...d,
  trait: d.trait ?? "none",
  traitName: d.traitName ?? (d.trait ? d.trait.toUpperCase() : "NO PASSIVE"),
  traitText: d.traitText ?? "None.",
  energyCap: d.energy + 1,
  price: FRAME_TIER_PRICE[d.tier],
  standing: FRAME_TIER_STANDING[d.tier],
});

export const FRAMES: Record<string, Frame> = {
  journeyman: F("journeyman", { name: "Journeyman", maker: "circuit", tier: 0, structure: 4, energy: 2, hardpoints: ["head", "chassis", "back", "armR", "generic"], trait: "workhorse", traitName: "WORKHORSE", traitText: "Its Mk II costs 25% less.", size: "medium" }),
  // ---- the career pilot's own mech: never for sale, and nobody else flies one
  revenant: F("revenant", { name: "Revenant", maker: "circuit", tier: 0, structure: 4, energy: 2, hardpoints: ["head", "chassis", "back", "armR", "generic"], trait: "limitless", traitName: "LIMITLESS", traitText: "Upgrade its energy and Structure any number of times, and add extra hardpoints.", size: "medium", unique: true }),
  // ---- entry frames: a cheap way into a maker's style
  contender: F("contender", { name: "Contender", maker: "circuit", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "chassis", "back", "armR", "generic"], size: "medium" }),
  kitehawk: F("kitehawk", { name: "Kitehawk", maker: "kestrel", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "back", "legs"], size: "light" }),
  mule: F("mule", { name: "Mule", maker: "brannock", tier: 1, structure: 5, energy: 2, hardpoints: ["head", "chassis", "armR", "legs"], size: "heavy" }),
  lookout: F("lookout", { name: "Lookout", maker: "lumen", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "back", "armR"], size: "medium" }),
  picket: F("picket", { name: "Picket", maker: "bastion", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "chassis", "armL", "legs"], size: "heavy" }),
  shrike: F("shrike", { name: "Shrike", maker: "calder", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "back", "armL"], size: "medium" }),
  tinder: F("tinder", { name: "Tinder", maker: "redledger", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "chassis", "armR"], size: "medium" }),
  ronin: F("ronin", { name: "Ronin", maker: "hagane", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "chassis", "armR", "legs"], size: "medium" }),
  abacus: F("abacus", { name: "Abacus", maker: "meridian", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "back"], size: "light" }),
  // ---- line frames: the middle of a career
  swiftlet: F("swiftlet", { name: "Swiftlet", maker: "kestrel", tier: 2, structure: 3, energy: 4, hardpoints: ["head", "chassis", "back", "legs"], trait: "light", traitName: "LIGHTWEIGHT", traitText: "Your moves go 1 tile further.", size: "light" }),
  bullhorn: F("bullhorn", { name: "Bullhorn", maker: "brannock", tier: 2, structure: 4, energy: 4, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "bloodrush", traitName: "BLOOD RUSH", traitText: "When a melee attack of yours hits, draw 2.", size: "heavy" }),
  pyre: F("pyre", { name: "Pyre", maker: "redledger", tier: 2, structure: 5, energy: 5, hardpoints: ["head", "chassis", "back", "armR"], trait: "furnace", traitName: "FURNACE", traitText: "After you take self-damage, your next attack this round deals +1.", size: "medium" }),
  spotter: F("spotter", { name: "Spotter", maker: "lumen", tier: 2, structure: 4, energy: 4, hardpoints: ["head", "back", "back", "armR"], trait: "doubletap", traitName: "DOUBLE TAP", traitText: "Your ranged cards can hit the same tile twice.", size: "medium" }),
  rampart: F("rampart", { name: "Rampart", maker: "bastion", tier: 2, structure: 4, energy: 3, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "spiked", traitName: "SPIKED HULL", traitText: "A mech that hits you with melee takes 1.", size: "heavy" }),
  weaver: F("weaver", { name: "Weaver", maker: "calder", tier: 2, structure: 4, energy: 4, hardpoints: ["head", "chassis", "back", "armL"], trait: "longshot", traitName: "LONG SHOT", traitText: "Your hits on mechs 3 or more tiles away deal +1 damage.", size: "medium" }),
  oracle: F("oracle", { name: "Oracle", maker: "meridian", tier: 2, structure: 3, energy: 4, hardpoints: ["head", "chassis", "back"], trait: "foresight", traitName: "FORESIGHT", traitText: "You can see the top card of your deck.", size: "light" }),
  hatamoto: F("hatamoto", { name: "Hatamoto", maker: "hagane", tier: 2, structure: 4, energy: 4, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "flow", traitName: "FLOWING STEEL", traitText: "Your second melee attack in a row is FAST.", size: "medium" }),
  // ---- flagships: what a champion fights in
  peregrine: F("peregrine", { name: "Peregrine", maker: "kestrel", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "back", "legs"], trait: "freemove", traitName: "FIRST FLIGHT", traitText: "Your first move card each round costs 0 actions and happens at the start of the round.", size: "light" }),
  juggernaut: F("juggernaut", { name: "Juggernaut", maker: "brannock", tier: 3, structure: 7, energy: 5, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "juggernaut", traitName: "SCRAP FEED", traitText: "When a melee attack of yours hits, repair 1 Structure.", size: "heavy" }),
  longsight: F("longsight", { name: "Longsight", maker: "lumen", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "back", "back", "armR"], trait: "longsight", traitName: "SATURATION", traitText: "Ranged cards that hit 2 or more tiles hit twice as many.", size: "medium" }),
  citadel: F("citadel", { name: "Citadel", maker: "bastion", tier: 3, structure: 7, energy: 5, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "citadel", traitName: "BULWARK", traitText: "Take 1 less damage from each hit.", size: "heavy" }),
  spindle: F("spindle", { name: "Spindle", maker: "calder", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "back", "armL", "armR"], trait: "runngun", traitName: "RUN AND GUN", traitText: "A ranged attack in the action right after one of your moves is FAST.", size: "medium" }),
  kiln: F("kiln", { name: "Kiln", maker: "redledger", tier: 3, structure: 7, energy: 5, hardpoints: ["head", "chassis", "back", "armR"], trait: "kiln", traitName: "LAST STAND", traitText: "At half Structure or less, you get a third action each round.", size: "medium" }),
  shogun: F("shogun", { name: "Shogun", maker: "hagane", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "shogun", traitName: "READY GUARD", traitText: "Once a round, a 1-action DEFEND card costs 0 actions and goes up at the start of the round.", size: "medium" }),
  sibyl: F("sibyl", { name: "Sibyl", maker: "meridian", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "back", "legs"], trait: "sibyl", traitName: "SECOND SIGHT", traitText: "You can see the hands of mechs next to you.", size: "light" }),
};

export const FRAME_ORDER = [
  "journeyman",
  "contender", "kitehawk", "mule", "lookout", "picket", "shrike", "tinder", "abacus", "ronin",
  "swiftlet", "bullhorn", "pyre", "spotter", "rampart", "weaver", "oracle", "hatamoto",
  "peregrine", "juggernaut", "longsight", "citadel", "spindle", "kiln", "sibyl", "shogun",
];
/** Frames go to Mk II once: +1 energy. */
export const MAX_MK = 2;
export const MK_NAMES = ["", "MK I", "MK II"];
/** Credits for a frame's Mk II: half its price (300 at least; the Journeyman's Workhorse takes 25% off). */
export const frameMkPrice = (f: Frame): number => (f.trait === "workhorse" ? 225 : Math.max(300, Math.round(f.price / 2)));

export const frameEnergy = (f: Frame, mk: number): number => f.energy + (mk >= 2 ? 1 : 0);
/** Mk II adds no Structure. */
export const frameStructure = (f: Frame, _mk = 1): number => f.structure;

/**
 * What a one-of-a-kind frame (the career's Revenant) has been given: energy and Structure upgrades, as many as its
 * pilot pays for. Every other frame has a Mk instead.
 */
export interface FrameUps {
  energy: number;
  hp: number;
}
export type FrameStat = keyof FrameUps;
export const NO_UPS: Readonly<FrameUps> = { energy: 0, hp: 0 };
/** The hardpoints a one-of-a-kind frame can be given, once each. */
export const EXTRA_SLOTS: Hardpoint[] = ["legs", "armL", "back", "generic"];

/** What the first upgrade of each kind costs, and how much more each one after it does. The two rise apart. */
export const FRAME_UP_PRICE: Record<FrameStat, { first: number; more: number }> = {
  energy: { first: 200, more: 75 },
  hp: { first: 300, more: 200 },
};
/** The price of the next +1 `stat` after `done` of that kind. */
export const frameUpPrice = (stat: FrameStat, done: number): number => FRAME_UP_PRICE[stat].first + FRAME_UP_PRICE[stat].more * done;
/** The first extra hardpoint's price; each one after it costs that much more. */
export const SLOT_PRICE = { base: 500 };
/** The next hardpoint's price after `done` of them. */
export const slotPrice = (done: number): number => SLOT_PRICE.base * (done + 1);
/** Everything paid for upgrades and hardpoints so far. */
export function frameUpsCost(up: FrameUps = NO_UPS, slots = 0): number {
  let n = 0;
  for (const stat of ["energy", "hp"] as const) for (let k = 0; k < up[stat]; k++) n += frameUpPrice(stat, k);
  for (let k = 0; k < slots; k++) n += slotPrice(k);
  return n;
}

/** A mech's frame and what was done to it: enough to know its hardpoints and energy. */
export interface FrameFit {
  frame: string;
  mk?: number;
  up?: FrameUps;
  extra?: Hardpoint[];
}
/** The hardpoints a mech has: its frame's, then any it was given. */
export const hardpointsOf = (l: FrameFit): Hardpoint[] => [...(FRAMES[l.frame] ?? FRAMES.journeyman).hardpoints, ...(l.extra ?? [])];
/** The energy a mech has for its parts. */
export const energyCapOf = (l: FrameFit): number => frameEnergy(FRAMES[l.frame] ?? FRAMES.journeyman, l.mk ?? 1) + (l.up?.energy ?? 0);
/** "SWIFTLET MK II"; a one-of-a-kind frame has no Mk, so it shows its upgrades: "REVENANT E+2 S+1". */
export function frameTitle(l: FrameFit): string {
  const f = FRAMES[l.frame];
  if (!f) return "?";
  const up = l.up ?? NO_UPS;
  const more = f.unique ? [up.energy ? `E+${up.energy}` : "", up.hp ? `S+${up.hp}` : ""] : [MK_NAMES[l.mk ?? 1] ?? ""];
  return [f.name.toUpperCase(), ...more].filter(Boolean).join(" ");
}

/** A frame's passives, as "NAME: TEXT" lines: its maker's built-in module, then its own passive, if it has one. */
export function frameLines(f: Frame, inFight = false): string[] {
  const mm = MAKER_MODULES[f.maker as keyof typeof MAKER_MODULES];
  const out = mm && !f.unique && !(inFight && f.maker === "circuit") ? [`${mm.name.toUpperCase()} (BUILT IN): ${mm.text.toUpperCase()}`] : [];
  // (extra hardpoints and cheap upgrades are no business of whoever has to fight it)
  if (f.trait !== "none" && !(inFight && (f.trait === "workhorse" || f.trait === "limitless"))) out.push(`${f.traitName}: ${f.traitText.toUpperCase()}`);
  return out;
}

/** The frame's passive name, or its maker module's when it has none of its own. */
export const frameTag = (f: Frame): string => (f.trait !== "none" ? f.traitName : MAKER_MODULES[f.maker as keyof typeof MAKER_MODULES]?.name ?? "");
export const hardpointType = (h: Hardpoint): SlotType => (h === "armL" || h === "armR" ? "arm" : h);

// ------------------------------------------------------------------------------------------------ modules

/** A part's tier sets its price, the standing it needs and how many copies of its card a deck holds. */
export type Tier = 1 | 2 | 3;
export const TIER_NAMES = ["", "CHEAP", "STANDARD", "SIGNATURE"];
export const TIER_PRICE = [0, 200, 600, 1500];
export const TIER_STANDING: Standing[] = ["walkin", "walkin", "customer", "partner"];

export interface ModuleDef {
  id: string;
  name: string;
  maker: keyof typeof MAKERS;
  slot: SlotType;
  tier: Tier;
  /** Energy at Mk I. Mk II costs 1 more. */
  energy: number;
  standing: Standing;
  /** Cards it unlocks. */
  cards: CardId[];
  /** Cards only Mk II unlocks. */
  mk2Cards?: CardId[];
  /** Passive effect id, if any. */
  passive?: string;
  /** Rules text for passives at Mk I and Mk II (cards carry their own). */
  text?: [string, string];
  /** The art to draw it with, when it borrows another part's look. */
  art?: string;
}

const M = (d: Omit<ModuleDef, "standing">): ModuleDef => ({ ...d, standing: TIER_STANDING[d.tier] });
/** A passive's Mk II text: the Mk I text, then what the upgrade adds. */
const pt = (mk1: string, mk2: string): [string, string] => [mk1, `${mk1} MK II: ${mk2}`];

export const MODULES: Record<string, ModuleDef> = {
  // ---- movement
  jumpjets: M({ id: "jumpjets", name: "Jump Jets", maker: "circuit", slot: "legs", tier: 1, energy: 1, cards: ["dash"] }),
  leapstruts: M({ id: "leapstruts", name: "Leap Struts", maker: "kestrel", slot: "legs", tier: 1, energy: 1, cards: ["leap"], art: "sprint" }),
  grapple: M({ id: "grapple", name: "Grapple Line", maker: "calder", slot: "arm", tier: 1, energy: 2, cards: ["zipline"] }),
  bulldozer: M({ id: "bulldozer", name: "Bulldozer Blade", maker: "redledger", slot: "chassis", tier: 1, energy: 1, cards: ["bulldoze"] }),
  rampistons: M({ id: "rampistons", name: "Ram Pistons", maker: "redledger", slot: "legs", tier: 1, energy: 1, cards: ["ram"], art: "stomp" }),
  reflex: M({ id: "reflex", name: "Reflex Greaves", maker: "kestrel", slot: "legs", tier: 2, energy: 1, cards: ["quickstep"], art: "servolegs" }),
  blinkdrive: M({ id: "blinkdrive", name: "Blink Drive", maker: "kestrel", slot: "chassis", tier: 2, energy: 2, cards: ["blink"] }),
  wings: M({ id: "wings", name: "Hexweave Wings", maker: "kestrel", slot: "back", tier: 2, energy: 2, cards: ["flutter"] }),
  phantom: M({ id: "phantom", name: "Phantom Greaves", maker: "kestrel", slot: "legs", tier: 3, energy: 3, cards: ["trance"], art: "wingstep" }),
  // ---- melee
  breaker: M({ id: "breaker", name: "Breaker Legs", maker: "brannock", slot: "legs", tier: 1, energy: 1, cards: ["kick"], art: "stomp" }),
  shoulderplate: M({ id: "shoulderplate", name: "Shoulder Plate", maker: "brannock", slot: "chassis", tier: 1, energy: 1, cards: ["shoulder"], art: "bulldozer" }),
  wingstep: M({ id: "wingstep", name: "Windstep Greaves", maker: "hagane", slot: "legs", tier: 1, energy: 1, cards: ["passcut"] }),
  clamps: M({ id: "clamps", name: "Clamp Hands", maker: "redledger", slot: "arm", tier: 1, energy: 1, cards: ["grab"] }),
  piston: M({ id: "piston", name: "Piston Fists", maker: "brannock", slot: "arm", tier: 1, energy: 1, cards: ["haymaker"] }),
  armblade: M({ id: "armblade", name: "Arm Blade", maker: "circuit", slot: "arm", tier: 1, energy: 1, cards: ["swipe"] }),
  bladering: M({ id: "bladering", name: "Blade Ring", maker: "brannock", slot: "chassis", tier: 1, energy: 2, cards: ["whirl"], art: "repulsor" }),
  katana: M({ id: "katana", name: "Katana Arm", maker: "hagane", slot: "arm", tier: 2, energy: 1, cards: ["cut"] }),
  shockgauntlet: M({ id: "shockgauntlet", name: "Shock Gauntlet", maker: "hagane", slot: "arm", tier: 2, energy: 2, cards: ["stun"], art: "bracer" }),
  allin: M({ id: "allin", name: "All-In Pistons", maker: "redledger", slot: "arm", tier: 2, energy: 1, cards: ["allin"] }),
  scrapcharge: M({ id: "scrapcharge", name: "Scrap Charge", maker: "redledger", slot: "chassis", tier: 2, energy: 2, cards: ["scrapburst"] }),
  flail: M({ id: "flail", name: "Flail Arm", maker: "brannock", slot: "arm", tier: 2, energy: 3, cards: ["cyclone"], art: "cleaver" }),
  stomp: M({ id: "stomp", name: "Seismic Core", maker: "brannock", slot: "chassis", tier: 3, energy: 3, cards: ["quake"], art: "overclock" }),
  grudge: M({ id: "grudge", name: "Grudge Hammer", maker: "redledger", slot: "arm", tier: 3, energy: 2, cards: ["vendetta"], art: "piston" }),
  nodachi: M({ id: "nodachi", name: "Nodachi", maker: "hagane", slot: "arm", tier: 3, energy: 2, cards: ["issen"] }),
  // ---- ranged
  missilepod: M({ id: "missilepod", name: "Missile Pod", maker: "circuit", slot: "back", tier: 1, energy: 1, cards: ["missile"] }),
  artillery: M({ id: "artillery", name: "Artillery Mount", maker: "lumen", slot: "back", tier: 1, energy: 1, cards: ["mortar"] }),
  minelayer: M({ id: "minelayer", name: "Mine Layer", maker: "calder", slot: "back", tier: 1, energy: 1, cards: ["mine"] }),
  rail: M({ id: "rail", name: "Longshot Rail", maker: "calder", slot: "arm", tier: 1, energy: 2, cards: ["railshot"] }),
  harpoon: M({ id: "harpoon", name: "Tether Harpoon", maker: "calder", slot: "arm", tier: 2, energy: 1, cards: ["harpoon"] }),
  barrage: M({ id: "barrage", name: "Barrage Rack", maker: "lumen", slot: "back", tier: 2, energy: 1, cards: ["bombard"], art: "twinrack" }),
  clusterpod: M({ id: "clusterpod", name: "Bomb Bay", maker: "lumen", slot: "back", tier: 2, energy: 2, cards: ["cluster"] }),
  strafing: M({ id: "strafing", name: "Strafing Pods", maker: "calder", slot: "back", tier: 2, energy: 2, cards: ["strafe"], art: "twinrack" }),
  hellfire: M({ id: "hellfire", name: "Hellfire Battery", maker: "lumen", slot: "back", tier: 3, energy: 2, cards: ["hellfire"], art: "siegecannon" }),
  skirmish: M({ id: "skirmish", name: "Skirmish Rig", maker: "calder", slot: "back", tier: 3, energy: 2, cards: ["scoot"], art: "missilepod" }),
  // ---- defend
  bracingstruts: M({ id: "bracingstruts", name: "Bracing Struts", maker: "circuit", slot: "chassis", tier: 1, energy: 1, cards: ["fortify"] }),
  damping: M({ id: "damping", name: "Damping Frame", maker: "bastion", slot: "chassis", tier: 1, energy: 1, cards: ["endure"], art: "ablative" }),
  repairrig: M({ id: "repairrig", name: "Repair Rig", maker: "bastion", slot: "chassis", tier: 1, energy: 1, cards: ["fieldrepair"] }),
  lamellar: M({ id: "lamellar", name: "Lamellar Core", maker: "hagane", slot: "chassis", tier: 1, energy: 1, cards: ["stance"] }),
  anchorspikes: M({ id: "anchorspikes", name: "Anchor Spikes", maker: "bastion", slot: "legs", tier: 1, energy: 1, cards: ["anchor"] }),
  emitter: M({ id: "emitter", name: "Barrier Emitter", maker: "bastion", slot: "back", tier: 2, energy: 1, cards: ["barrier"] }),
  bracer: M({ id: "bracer", name: "Parrying Bracer", maker: "hagane", slot: "arm", tier: 2, energy: 2, cards: ["parry"] }),
  towershield: M({ id: "towershield", name: "Tower Shield", maker: "bastion", slot: "arm", tier: 2, energy: 2, cards: ["shieldwall"] }),
  lockdowncore: M({ id: "lockdowncore", name: "Lockdown Core", maker: "bastion", slot: "chassis", tier: 3, energy: 3, cards: ["lockdown"], art: "counterweight" }),
  // ---- passives
  reinforced: M({ id: "reinforced", name: "Reinforced Plating", maker: "circuit", slot: "chassis", tier: 1, energy: 1, cards: [], passive: "reinforced", text: pt("+1 max Structure.", "+2 max Structure.") }),
  visor: M({ id: "visor", name: "Targeting Visor", maker: "circuit", slot: "head", tier: 1, energy: 1, cards: [], passive: "visor", text: pt("Your ranged attacks get +1 range.", "+2 range.") }),
  afterburner: M({ id: "afterburner", name: "Afterburner", maker: "kestrel", slot: "back", tier: 1, energy: 1, cards: [], passive: "afterburner", text: pt("Your first move each round goes 1 tile further.", "Every move goes 1 tile further."), art: "overdrive" }),
  hydraulics: M({ id: "hydraulics", name: "Hydraulic Pistons", maker: "brannock", slot: "arm", tier: 2, energy: 1, cards: [], passive: "hydraulics", text: pt("Your melee PUSHes move mechs 1 tile further.", "Bumps you cause also deal 1 extra."), art: "piston" }),
  stabiliser: M({ id: "stabiliser", name: "Stabiliser Legs", maker: "lumen", slot: "legs", tier: 1, energy: 1, cards: [], passive: "stabiliser", text: pt("If you haven't moved this round, your ranged attacks get +1 range.", "+2 range.") }),
  firecontrol: M({ id: "firecontrol", name: "Fire Control Unit", maker: "lumen", slot: "head", tier: 2, energy: 2, cards: [], passive: "firecontrol", text: pt("Your first ranged hit each round deals +1.", "Your first 2 ranged hits each round."), art: "drone" }),
  retaliation: M({ id: "retaliation", name: "Retaliation Plate", maker: "bastion", slot: "chassis", tier: 2, energy: 2, cards: [], passive: "retaliation", text: pt("A mech that hits you with melee takes 1.", "Takes 2.") }),
  magboots: M({ id: "magboots", name: "Mag Boots", maker: "bastion", slot: "legs", tier: 2, energy: 2, cards: [], passive: "magboots", text: pt("The first PUSH each round that would ring you out stops at the edge instead.", "The first 2 each round."), art: "anchorspikes" }),
  counterweight: M({ id: "counterweight", name: "Counterweight Core", maker: "bastion", slot: "chassis", tier: 3, energy: 3, cards: [], passive: "counterweight", text: pt("+2 max Structure. Mechs that bump into you take 1 extra.", "+3 max Structure.") }),
  momentum: M({ id: "momentum", name: "Momentum Governor", maker: "calder", slot: "head", tier: 2, energy: 2, cards: [], passive: "momentum", text: pt("After you move, your next attack this round deals +1 to the first mech it hits.", "+1 to every mech it hits.") }),
  redlinegov: M({ id: "redlinegov", name: "Redline Governor", maker: "redledger", slot: "head", tier: 2, energy: 2, cards: [], passive: "redline", text: pt("At half Structure or less, your attacks deal +1 to the first mech they hit.", "Your moves also go 1 tile further.") }),
  martyr: M({ id: "martyr", name: "Martyr Engine", maker: "redledger", slot: "chassis", tier: 3, energy: 3, cards: [], passive: "martyr", text: pt("Once a match, when you'd be destroyed (not rung out), stay at 1 Structure and deal 2 to every adjacent mech.", "Stay at 2 Structure.") }),
  mempo: M({ id: "mempo", name: "Mempo Faceplate", maker: "hagane", slot: "head", tier: 1, energy: 1, cards: [], passive: "zanshin", text: pt("If you lost no Structure this round, draw 1 extra card at the end of it.", "Your first attack next round also deals +1.") }),
  riposte: M({ id: "riposte", name: "Riposte Servos", maker: "hagane", slot: "arm", tier: 2, energy: 2, cards: [], passive: "riposte", text: pt("When a melee attack on you deals no damage, its attacker takes 1.", "Takes 2.") }),
};

/** Energy a part takes: its energy, +1 at Mk II. */
export const moduleEnergy = (m: ModuleDef, mk = 1): number => m.energy + (mk >= 2 ? 1 : 0);
export const modulePrice = (m: ModuleDef): number => TIER_PRICE[m.tier];
/** Mk II costs the part's price again. */
export const upgradePrice = (m: ModuleDef): number => TIER_PRICE[m.tier];
/** Copies of a part's card a deck may hold: two of a Tier 3 signature card. */
export const tierCopies = (t: Tier): number => (t >= 3 ? 2 : 3);
/** The tier of the part that unlocks a card (0 for the stock cards). */
export const cardTier = (card: CardId): number => (CARD_MODULE[card] ? MODULES[CARD_MODULE[card]].tier : 0);
export const moduleCards = (m: ModuleDef, mk: number): CardId[] => [...m.cards, ...(mk >= 2 ? m.mk2Cards ?? [] : [])];
/** The art a part is drawn with. */
export const moduleArt = (id: string): string => MODULES[id]?.art ?? id;

/** Which module unlocks a card (basic cards: none). */
export const CARD_MODULE: Record<CardId, string> = {};
for (const m of Object.values(MODULES)) for (const c of [...m.cards, ...(m.mk2Cards ?? [])]) CARD_MODULE[c] = m.id;

/** Can a module go in this hardpoint? A GENERIC hardpoint (Circuit's League Mount) takes any module. */
export const fits = (m: ModuleDef, h: Hardpoint): boolean => h === "generic" || hardpointType(h) === m.slot;

// ------------------------------------------------------------------------------------------------ loadouts

/** One equipped module: which hardpoint (index into the frame's list) and its Mk. */
export interface Equip {
  module: string;
  mk: number;
}

export interface Loadout {
  frame: string;
  mk: number;
  /** A one-of-a-kind frame's upgrades and added hardpoints. */
  up?: FrameUps;
  extra?: Hardpoint[];
  /** One entry per hardpoint (hardpointsOf), in order; null for an empty slot. */
  slots: (Equip | null)[];
  deck: CardId[];
  /** Unpaid repair bills (0-2): -1 Structure each, and modules turn faulty. */
  damaged?: number;
  /** A champion's own look (a boss id), drawn instead of the frame and its parts. Only the champions' prebuilts carry one. */
  skin?: string;
}

export interface Prebuilt {
  id: string;
  name: string;
  blurb: string;
  loadout: Loadout;
  personality: "brawler" | "sniper" | "cautious" | "edgehunter";
}

/** The stock deck plus two copies of each card the modules unlock, topped up with stock
 *  cards to `min`. */
export function partsDeck(modules: (string | [string, number])[], min = 8): CardId[] {
  const out = [...BASIC_DECK];
  for (const entry of modules) {
    const [id, mmk] = typeof entry === "string" ? [entry, 1] : entry;
    const def = MODULES[id];
    if (!def) continue;
    for (const c of moduleCards(def, mmk)) out.push(...Array<CardId>(2).fill(c));
  }
  // top up to the minimum: stock cards with the fewest copies first, then more copies of the parts' cards
  const count = (c: CardId) => out.filter((x) => x === c).length;
  const most = (c: CardId) => (cardTier(c) >= 3 ? tierCopies(3) : BASIC_DECK.includes(c) ? 4 : 3);
  const pool: CardId[] = ["step", "guard", "jab", "potshot", ...new Set(out.filter((c) => !BASIC_DECK.includes(c)))];
  while (out.length < min) {
    const next = pool.filter((c) => count(c) < most(c)).sort((a, b) => count(a) - count(b))[0];
    if (!next) break;
    out.push(next);
  }
  return out;
}

/** Builds a loadout from module ids, putting each in the first free hardpoint that fits (its own slot before a
 *  GENERIC one). No deck: stock + parts. */
export function buildLoadout(frame: string, mk: number, modules: (string | [string, number])[], deck?: CardId[]): Loadout {
  const f = FRAMES[frame];
  const slots: (Equip | null)[] = f.hardpoints.map(() => null);
  for (const entry of modules) {
    const [id, mmk] = typeof entry === "string" ? [entry, 1] : entry;
    const def = MODULES[id];
    if (!def) throw new Error(`unknown module ${id}`);
    let i = f.hardpoints.findIndex((h, j) => !slots[j] && h !== "generic" && fits(def, h));
    if (i < 0) i = f.hardpoints.findIndex((h, j) => !slots[j] && fits(def, h));
    if (i < 0) throw new Error(`${id} doesn't fit ${frame}`);
    slots[i] = { module: id, mk: mmk };
  }
  return { frame, mk, slots, deck: deck ?? partsDeck(modules) };
}

/** A deck from how many copies it holds of each card. */
const deckOf = (counts: Record<CardId, number>): CardId[] => Object.entries(counts).flatMap(([card, n]) => Array<CardId>(n).fill(card));

/**
 * The multiplayer prebuilts. Their decks are tuned by hand.
 * Meridian's builds need UTILITY cards, which are on hold: CLOCKWORK flies a placeholder deck of Circuit parts.
 */
/** The Standard lobby's STOCK pick, and what a low cost cap leaves you with: a Journeyman with two cheap Circuit parts. */
export const STOCK_LOADOUT: Loadout = buildLoadout("journeyman", 1, ["missilepod", "jumpjets"], deckOf({ dash: 3, missile: 3, step: 1, guard: 1 }));

export const PREBUILTS: Prebuilt[] = [
  {
    id: "standard", name: "STANDARD ISSUE", blurb: "League stock, fully kitted: dash in, slash, fire, take a hit.", personality: "cautious",
    loadout: buildLoadout("contender", 2, ["missilepod", "jumpjets", "armblade", "reinforced"], deckOf({ dash: 3, missile: 3, swipe: 3, guard: 1 })),
  },
  {
    id: "skylark", name: "SKYLARK", blurb: "Never where the shot lands.", personality: "sniper",
    loadout: buildLoadout("swiftlet", 1, ["leapstruts", "blinkdrive", "afterburner"], deckOf({ leap: 3, blink: 3, jab: 3, potshot: 2, step: 1 })),
  },
  {
    id: "ram", name: "BATTERING RAM", blurb: "Closes in and kicks you out of the ring.", personality: "brawler",
    loadout: buildLoadout("bullhorn", 1, ["piston", "breaker", "hydraulics"], deckOf({ haymaker: 3, kick: 3, step: 3, jab: 2, guard: 1 })),
  },
  {
    id: "longwatch", name: "LONG WATCH", blurb: "Shells the plate you're on, and the one you'll run to.", personality: "sniper",
    loadout: buildLoadout("spotter", 1, ["artillery", "barrage", "rail"], deckOf({ mortar: 3, bombard: 3, railshot: 3, step: 3 })),
  },
  {
    id: "gatehouse", name: "GATEHOUSE", blurb: "Holds the centre and waits for the cull.", personality: "cautious",
    loadout: buildLoadout("rampart", 1, ["damping", "armblade", "anchorspikes"], deckOf({ endure: 2, swipe: 3, anchor: 2, step: 2, guard: 1 })),
  },
  {
    id: "snare", name: "SNARE", blurb: "Mines the edge, then reels you over it.", personality: "edgehunter",
    loadout: buildLoadout("weaver", 1, ["minelayer", "harpoon", "reinforced"], deckOf({ harpoon: 3, mine: 3, step: 3, potshot: 2, guard: 1 })),
  },
  {
    id: "bonfire", name: "BONFIRE", blurb: "Burns itself down, then hits like a furnace.", personality: "brawler",
    loadout: buildLoadout("pyre", 1, ["scrapcharge", "allin", "redlinegov"], deckOf({ scrapburst: 3, allin: 3, step: 3, jab: 2, potshot: 2, guard: 1 })),
  },
  {
    id: "duelist", name: "DUELIST", blurb: "Stands firm, then cuts you in half.", personality: "brawler",
    loadout: buildLoadout("hatamoto", 1, [["katana", 2], "wingstep", "lamellar"], deckOf({ cut: 3, passcut: 3, stance: 2, step: 2, guard: 2 })),
  },
  {
    id: "clockwork", name: "CLOCKWORK", blurb: "Always knows what it draws next.", personality: "cautious",
    loadout: buildLoadout("oracle", 1, [["missilepod", 2], "bracingstruts", "visor"], deckOf({ missile: 3, fortify: 3, step: 3, potshot: 2, guard: 1 })),
  },
];

/** The career doc's example builds, used by the simulator and as career rivals. */
export const EXAMPLE_BUILDS: Prebuilt[] = [
  {
    id: "hitrun", name: "HIT AND RUN", blurb: "Dodge every telegraph, then Rockets from range 3.", personality: "sniper",
    loadout: buildLoadout("swiftlet", 2, ["blinkdrive", "leapstruts", "missilepod", "visor"]),
  },
  {
    id: "wrecker", name: "WRECKING BALL", blurb: "Close in, then spin rivals out of the ring.", personality: "brawler",
    loadout: buildLoadout("bullhorn", 2, ["piston", "breaker", "flail"]),
  },
  {
    id: "gunline", name: "GUN LINE", blurb: "Shells every plate you could run to.", personality: "sniper",
    loadout: buildLoadout("spotter", 2, ["artillery", "barrage", "visor", "rail"]),
  },
  {
    id: "fortress", name: "FORTRESS", blurb: "Hold the centre and let the cull do the work.", personality: "cautious",
    loadout: buildLoadout("rampart", 2, ["damping", "anchorspikes", "towershield"]),
  },
  {
    id: "puppeteer", name: "PUPPETEER", blurb: "Mine the edge, then pull rivals across it.", personality: "edgehunter",
    loadout: buildLoadout("weaver", 2, ["harpoon", "minelayer", "momentum"]),
  },
  {
    id: "redliner", name: "REDLINER", blurb: "Burn down to half, then swing the hammer.", personality: "brawler",
    loadout: buildLoadout("pyre", 2, ["scrapcharge", "redlinegov", "grudge"]),
  },
  {
    id: "untouch", name: "UNTOUCHABLE", blurb: "Never takes the hit, never misses the opening.", personality: "brawler",
    loadout: buildLoadout("hatamoto", 2, ["bracer", "katana", "wingstep", "mempo"]),
  },
  {
    id: "engine", name: "CARD ENGINE", blurb: "A placeholder until Meridian's cards return.", personality: "cautious",
    loadout: buildLoadout("oracle", 2, ["missilepod", "bracingstruts", "visor"]),
  },
];

export const prebuilt = (id: string): Prebuilt | undefined => [...PREBUILTS, ...EXAMPLE_BUILDS].find((p) => p.id === id);
