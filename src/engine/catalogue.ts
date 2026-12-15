// The catalogue: makers, frames, modules and the prebuilt mechs, all as data. Kits (kit.ts) are worked out from
// these, and the career shop sells them.

import type { CardId } from "./types";
import { BASIC_DECK, isInstant, type MakerId } from "./carddefs";

export type SlotType = "head" | "chassis" | "back" | "arm" | "legs" | "generic";
/** A frame's hardpoints. Arm L and Arm R are both "arm"; the side only matters for the art. */
export type Hardpoint = "head" | "chassis" | "back" | "armL" | "armR" | "legs" | "generic";
export type Standing = "walkin" | "customer" | "partner" | "sponsor";

export const STANDING_ORDER: Standing[] = ["walkin", "customer", "partner", "sponsor"];
export const STANDING_REP: Record<Standing, number> = { walkin: 0, customer: 100, partner: 300, sponsor: 700 };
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
  calder: { id: "calder", name: "Calder & Vey Motorworks", short: "CALDER&VEY", archetype: "Agility", pitch: "Racing heritage: speed is armour.", rival: "bastion", colors: ["#e9eef2", "#2fd1c4", "#7d8a96"] },
  brannock: { id: "brannock", name: "Brannock Heavy Industries", short: "BRANNOCK", archetype: "Close combat", pitch: "Demolition gear brought into the ring.", rival: "lumen", colors: ["#f2c230", "#2b2b2b", "#9c7a12"] },
  lumen: { id: "lumen", name: "Lumen Ordnance", short: "LUMEN", archetype: "Ranged", pitch: "Artillery makers who never get close.", rival: "brannock", colors: ["#6f7a45", "#ff8a2a", "#3f4627"] },
  bastion: { id: "bastion", name: "Bastion Foundry", short: "BASTION", archetype: "Bulwark", pitch: "Siege armour: outlast them.", rival: "calder", colors: ["#6b7f96", "#b9c8d8", "#3a4757"] },
  kestrel: { id: "kestrel", name: "Kestrel Systems", short: "KESTREL", archetype: "Control", pitch: "Field tech that moves other people.", rival: "redledger", colors: ["#8a5cd6", "#d9c2ff", "#4a2f7a"] },
  redledger: { id: "redledger", name: "Red Ledger Collective", short: "RED LEDGER", archetype: "Self-damage", pitch: "Outlaw tuners: every part costs Structure.", rival: "kestrel", colors: ["#b04a2f", "#ffb36b", "#5e2417"] },
  meridian: { id: "meridian", name: "Meridian Data", short: "MERIDIAN", archetype: "Utility", pitch: "Processing, prediction, card flow.", rival: null, colors: ["#1d2326", "#4dff9a", "#0b0f10"] },
  hagane: { id: "hagane", name: "Hagane Blade Works", short: "HAGANE", archetype: "Duelist", pitch: "Swordsmiths to the Circuit: cut once, never be cut.", rival: "brannock", colors: ["#2a2430", "#ff4b3a", "#0f0b12"] },
};

export const MAKER_ORDER = Object.keys(MAKERS) as (keyof typeof MAKERS)[];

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
  trait: string;
  traitName: string;
  traitText: string;
  /** A flagship's second trait: a passive built in, as if a part were fitted. */
  passives?: Record<string, number>;
  price: number;
  standing: Standing;
  size: FrameSize;
}

export const FRAME_TIER_NAMES = ["STOCK", "ENTRY", "LINE", "FLAGSHIP"];
const FRAME_TIER_PRICE = [0, 600, 1400, 3500];
const FRAME_TIER_STANDING: Standing[] = ["walkin", "walkin", "customer", "partner"];

type FrameSpec = Omit<Frame, "id" | "price" | "standing" | "energyCap" | "traitName"> & { traitName?: string };
const F = (id: string, d: FrameSpec): Frame => ({
  id,
  ...d,
  traitName: d.traitName ?? d.trait.toUpperCase(),
  energyCap: d.energy + 1,
  price: FRAME_TIER_PRICE[d.tier],
  standing: FRAME_TIER_STANDING[d.tier],
});

export const FRAMES: Record<string, Frame> = {
  journeyman: F("journeyman", { name: "Journeyman", maker: "circuit", tier: 0, structure: 4, energy: 2, hardpoints: ["head", "chassis", "back", "armR", "generic"], trait: "workhorse", traitText: "Its Mk II costs 25% less.", size: "medium" }),
  // ---- entry frames: a cheap way into a maker's style
  contender: F("contender", { name: "Contender", maker: "circuit", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "chassis", "back", "armR", "generic"], trait: "none", traitName: "NO TRAIT", traitText: "Five hardpoints and nothing else.", size: "medium" }),
  kitehawk: F("kitehawk", { name: "Kitehawk", maker: "calder", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "back", "legs", "generic"], trait: "nimble", traitText: "Step moves up to 2 plates.", size: "light" }),
  mule: F("mule", { name: "Mule", maker: "brannock", tier: 1, structure: 5, energy: 2, hardpoints: ["head", "chassis", "armR", "legs"], trait: "heavy", traitText: "Your collisions deal +1 to the other mech.", size: "heavy" }),
  lookout: F("lookout", { name: "Lookout", maker: "lumen", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "back", "armR", "generic"], trait: "lookout", traitText: "Potshot and Missile reach 1 plate further.", size: "medium" }),
  picket: F("picket", { name: "Picket", maker: "bastion", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "chassis", "armL", "legs"], trait: "picket", traitText: "The first bump each round deals you half (rounded down).", size: "heavy" }),
  shrike: F("shrike", { name: "Shrike", maker: "kestrel", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "back", "armL", "generic"], trait: "shrike", traitText: "Your pulls move targets 1 extra plate.", size: "medium" }),
  tinder: F("tinder", { name: "Tinder", maker: "redledger", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "chassis", "armR", "generic"], trait: "furnace", traitText: "After you take self-damage, your next strike this round deals +1.", size: "medium" }),
  ronin: F("ronin", { name: "Ronin", maker: "hagane", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "chassis", "armR", "legs"], trait: "keen", traitName: "KEEN EDGE", traitText: "While you're Untouched (no Structure lost this round), your melee strikes' first hit deals +1.", size: "medium" }),
  abacus: F("abacus", { name: "Abacus", maker: "meridian", tier: 1, structure: 4, energy: 3, hardpoints: ["head", "back", "generic", "generic"], trait: "warmup", traitName: "WARM-UP", traitText: "Draw 2 instead of 1 at the end of rounds 1 and 2.", size: "light" }),
  // ---- line frames: the middle of a career
  swiftlet: F("swiftlet", { name: "Swiftlet", maker: "calder", tier: 2, structure: 3, energy: 4, hardpoints: ["head", "chassis", "back", "legs", "generic"], trait: "light", traitText: "Dash and Step move 1 plate further.", size: "light" }),
  bullhorn: F("bullhorn", { name: "Bullhorn", maker: "brannock", tier: 2, structure: 4, energy: 4, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "heavy", traitText: "Your collisions deal +1 to the other mech.", size: "heavy" }),
  pyre: F("pyre", { name: "Pyre", maker: "redledger", tier: 2, structure: 5, energy: 5, hardpoints: ["head", "chassis", "back", "armR", "generic"], trait: "furnace", traitText: "After you take self-damage, your next strike this round deals +1.", size: "medium" }),
  spotter: F("spotter", { name: "Spotter", maker: "lumen", tier: 2, structure: 4, energy: 4, hardpoints: ["head", "back", "back", "armR", "generic"], trait: "rangefinder", traitText: "Ranged cards get +1 maximum range.", size: "medium" }),
  rampart: F("rampart", { name: "Rampart", maker: "bastion", tier: 2, structure: 4, energy: 3, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "stubborn", traitText: "The first bump each round deals you no damage.", size: "heavy" }),
  weaver: F("weaver", { name: "Weaver", maker: "kestrel", tier: 2, structure: 4, energy: 4, hardpoints: ["head", "chassis", "back", "armL", "generic"], trait: "leverage", traitText: "Your shoves and pulls move targets 1 extra plate.", size: "medium" }),
  oracle: F("oracle", { name: "Oracle", maker: "meridian", tier: 2, structure: 3, energy: 4, hardpoints: ["head", "chassis", "back", "generic", "generic"], trait: "foresight", traitText: "Hand limit 5 instead of 4.", size: "light" }),
  hatamoto: F("hatamoto", { name: "Hatamoto", maker: "hagane", tier: 2, structure: 4, energy: 4, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "warding", traitText: "Your Guard turns melee strikes aside: they deal you 0 that slot.", size: "medium" }),
  // ---- flagships: what a champion fights in
  peregrine: F("peregrine", { name: "Peregrine", maker: "calder", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "back", "legs", "generic", "generic"], trait: "light", traitText: "Dash and Step move 1 plate further. Built-in Momentum Governor: after a move, your next strike's first hit deals +1.", passives: { momentum: 1 }, size: "light" }),
  juggernaut: F("juggernaut", { name: "Juggernaut", maker: "brannock", tier: 3, structure: 7, energy: 5, hardpoints: ["head", "chassis", "armL", "armR", "legs", "generic"], trait: "juggernaut", traitText: "Your collisions deal +2 to the other mech. Built-in Retaliation Plate: melee strikes on you cost the striker 1.", passives: { retaliation: 1 }, size: "heavy" }),
  longsight: F("longsight", { name: "Longsight", maker: "lumen", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "back", "back", "armR", "generic"], trait: "rangefinder", traitText: "Ranged cards get +1 maximum range. Built-in Stabiliser Legs Mk II: hold still for +1 more, and your first ranged hit each round deals +1.", passives: { stabiliser: 2 }, size: "medium" }),
  citadel: F("citadel", { name: "Citadel", maker: "bastion", tier: 3, structure: 7, energy: 5, hardpoints: ["head", "chassis", "armL", "armR", "legs", "generic"], trait: "citadel", traitText: "The first bump each round deals you no damage, and Guard also stops shoves.", size: "heavy" }),
  spindle: F("spindle", { name: "Spindle", maker: "kestrel", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "back", "armL", "armR", "generic"], trait: "leverage", traitText: "Your shoves and pulls move targets 1 extra plate. Built-in Fault Tolerance: ignore each round's first shove, pull, throw or status. +1 hand.", passives: { faulttol: 1 }, size: "medium" }),
  kiln: F("kiln", { name: "Kiln", maker: "redledger", tier: 3, structure: 7, energy: 5, hardpoints: ["head", "chassis", "back", "armR", "generic", "generic"], trait: "furnace", traitText: "After you take self-damage, your next strike this round deals +1. Built-in Redline Governor: in Redline, your strikes' first hit deals +1.", passives: { redline: 1 }, size: "medium" }),
  shogun: F("shogun", { name: "Shogun", maker: "hagane", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "armL", "armR", "legs", "generic"], trait: "deflect", traitText: "Your first melee hit taken each round deals 0 if you haven't moved yet. Built-in Riposte Servos: a melee strike that deals you 0 costs its striker 1.", passives: { riposte: 1 }, size: "medium" }),
  sibyl: F("sibyl", { name: "Sibyl", maker: "meridian", tier: 3, structure: 6, energy: 5, hardpoints: ["head", "chassis", "back", "legs", "generic", "generic"], trait: "sibyl", traitName: "FORESIGHT+", traitText: "Hand limit 6. Built-in Predictive Suite: each round, see 1 random card in each rival's hand.", passives: { predictive: 1 }, size: "light" }),
};

export const FRAME_ORDER = [
  "journeyman",
  "contender", "kitehawk", "mule", "lookout", "picket", "shrike", "tinder", "abacus", "ronin",
  "swiftlet", "bullhorn", "pyre", "spotter", "rampart", "weaver", "oracle", "hatamoto",
  "peregrine", "juggernaut", "longsight", "citadel", "spindle", "kiln", "sibyl", "shogun",
];
/** Frames go to Mk II once: +1 energy and +1 Structure. */
export const MAX_MK = 2;
export const MK_NAMES = ["", "MK I", "MK II"];
/** Credits for a frame's Mk II: half its price (300 at least; the Journeyman's Workhorse takes 25% off). */
export const frameMkPrice = (f: Frame): number => (f.trait === "workhorse" ? 225 : Math.max(300, Math.round(f.price / 2)));

export const frameEnergy = (f: Frame, mk: number): number => f.energy + (mk >= 2 ? 1 : 0);
export const frameStructure = (f: Frame, mk: number): number => f.structure + (mk >= 2 ? 1 : 0);
export const hardpointType = (h: Hardpoint): SlotType => (h === "armL" || h === "armR" ? "arm" : h);

// ------------------------------------------------------------------------------------------------ modules

/** A part's tier sets its energy, price, the standing it needs and how many copies of its card a deck holds. */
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
  /** Energy: the tier. Mk II costs no more. */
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
}

const M = (d: Omit<ModuleDef, "energy" | "standing">): ModuleDef => ({ ...d, energy: d.tier, standing: TIER_STANDING[d.tier] });

export const MODULES: Record<string, ModuleDef> = {
  // Circuit Standard: the old basic cards, and the first parts a new pilot buys
  jumpjets: M({ id: "jumpjets", name: "Jump Jets", maker: "circuit", slot: "generic", tier: 1, cards: ["dash"] }),
  armblade: M({ id: "armblade", name: "Arm Blade", maker: "circuit", slot: "arm", tier: 1, cards: ["swipe"] }),
  missilepod: M({ id: "missilepod", name: "Missile Pod", maker: "circuit", slot: "back", tier: 1, cards: ["missile"] }),
  bracingstruts: M({ id: "bracingstruts", name: "Bracing Struts", maker: "circuit", slot: "chassis", tier: 1, cards: ["brace"] }),
  reinforced: M({ id: "reinforced", name: "Reinforced Plating", maker: "circuit", slot: "chassis", tier: 1, cards: [], passive: "reinforced", text: ["+1 max Structure.", "+2 max Structure."] }),
  twinrack: M({ id: "twinrack", name: "Twin Rack", maker: "circuit", slot: "back", tier: 1, cards: ["salvo"] }),
  servolegs: M({ id: "servolegs", name: "Servo Legs", maker: "circuit", slot: "legs", tier: 1, cards: ["sidestep"] }),
  arcwelder: M({ id: "arcwelder", name: "Arc Welder", maker: "circuit", slot: "arm", tier: 1, cards: ["patch"] }),
  visor: M({ id: "visor", name: "Targeting Visor", maker: "circuit", slot: "head", tier: 1, cards: [], passive: "visor", text: ["Ranged cards that target a plate reach 1 further.", "Ranged cards that target a plate reach 2 further."] }),
  // Calder & Vey
  blinkdrive: M({ id: "blinkdrive", name: "Blink Drive", maker: "calder", slot: "chassis", tier: 2, cards: ["blink"] }),
  wings: M({ id: "wings", name: "Hexweave Wings", maker: "calder", slot: "back", tier: 2, cards: ["flutter"] }),
  sprint: M({ id: "sprint", name: "Sprint Actuators", maker: "calder", slot: "legs", tier: 1, cards: ["sprint"] }),
  grapple: M({ id: "grapple", name: "Grapple Line", maker: "calder", slot: "arm", tier: 2, cards: ["zipline"] }),
  momentum: M({ id: "momentum", name: "Momentum Governor", maker: "calder", slot: "generic", tier: 2, cards: [], passive: "momentum", text: ["If you moved in the slot before, your next strike's first hit deals +1.", "If you moved in the slot before, your next strike's first hit deals +1. If you moved in both slots, draw 1 extra card next round."] }),
  overdrive: M({ id: "overdrive", name: "Overdrive Leap", maker: "calder", slot: "back", tier: 3, cards: ["leap"] }),
  // Brannock
  tusk: M({ id: "tusk", name: "Tusk Ram", maker: "brannock", slot: "head", tier: 1, cards: ["ram"] }),
  piston: M({ id: "piston", name: "Piston Fist", maker: "brannock", slot: "arm", tier: 2, cards: ["haymaker"] }),
  cleaver: M({ id: "cleaver", name: "Hydraulic Cleaver", maker: "brannock", slot: "arm", tier: 2, cards: ["cleave"] }),
  bulldozer: M({ id: "bulldozer", name: "Bulldozer Blade", maker: "brannock", slot: "chassis", tier: 2, cards: ["bulldoze"] }),
  clamps: M({ id: "clamps", name: "Clamp Hands", maker: "brannock", slot: "arm", tier: 3, cards: ["grab"] }),
  stomp: M({ id: "stomp", name: "Seismic Stomp", maker: "brannock", slot: "legs", tier: 3, cards: ["quake"] }),
  // Lumen
  artillery: M({ id: "artillery", name: "Artillery Mount", maker: "lumen", slot: "back", tier: 1, cards: ["mortar"] }),
  drone: M({ id: "drone", name: "Spotter Drone", maker: "lumen", slot: "head", tier: 1, cards: ["spot"] }),
  stabiliser: M({ id: "stabiliser", name: "Stabiliser Legs", maker: "lumen", slot: "legs", tier: 1, cards: [], passive: "stabiliser", text: ["If you didn't move in the slot before, ranged cards get +1 max range.", "If you didn't move in the slot before, ranged cards get +1 max range. Your first ranged hit each round deals +1 if you haven't moved yet this round."] }),
  rail: M({ id: "rail", name: "Longshot Rail", maker: "lumen", slot: "arm", tier: 2, cards: ["railshot"] }),
  clusterpod: M({ id: "clusterpod", name: "Cluster Pod", maker: "lumen", slot: "back", tier: 3, cards: ["cluster"] }),
  siegecannon: M({ id: "siegecannon", name: "Siege Cannon", maker: "lumen", slot: "back", tier: 3, cards: ["siege"] }),
  // Bastion
  ablative: M({ id: "ablative", name: "Ablative Plates", maker: "bastion", slot: "chassis", tier: 1, cards: ["fortify"] }),
  anchorspikes: M({ id: "anchorspikes", name: "Anchor Spikes", maker: "bastion", slot: "legs", tier: 1, cards: ["anchor"] }),
  towershield: M({ id: "towershield", name: "Tower Shield", maker: "bastion", slot: "arm", tier: 2, cards: ["shieldwall"] }),
  emitter: M({ id: "emitter", name: "Barrier Emitter", maker: "bastion", slot: "back", tier: 2, cards: ["barrier"] }),
  repairrig: M({ id: "repairrig", name: "Repair Rig", maker: "bastion", slot: "chassis", tier: 3, cards: ["fieldrepair"] }),
  retaliation: M({ id: "retaliation", name: "Retaliation Plate", maker: "bastion", slot: "generic", tier: 2, cards: [], passive: "retaliation", text: ["A mech that hits you with a melee strike takes 1.", "A mech that hits you with a melee strike takes 2."] }),
  counterweight: M({ id: "counterweight", name: "Counterweight Core", maker: "bastion", slot: "chassis", tier: 3, cards: [], passive: "counterweight", text: ["+2 max Structure. Mechs that bump into you take +1.", "+3 max Structure. Mechs that bump into you take +1."] }),
  // Kestrel
  minelayer: M({ id: "minelayer", name: "Mine Layer", maker: "kestrel", slot: "back", tier: 1, cards: ["mine"] }),
  harpoon: M({ id: "harpoon", name: "Tether Harpoon", maker: "kestrel", slot: "arm", tier: 2, cards: ["harpoon"] }),
  emp: M({ id: "emp", name: "EMP Emitter", maker: "kestrel", slot: "head", tier: 1, cards: ["jam"] }),
  repulsor: M({ id: "repulsor", name: "Repulsor Field", maker: "kestrel", slot: "chassis", tier: 2, cards: ["repulse"] }),
  interdictor: M({ id: "interdictor", name: "Interdictor", maker: "kestrel", slot: "generic", tier: 3, cards: ["disrupt"] }),
  gravitywell: M({ id: "gravitywell", name: "Gravity Well", maker: "kestrel", slot: "back", tier: 3, cards: ["singularity"] }),
  // Red Ledger
  overclock: M({ id: "overclock", name: "Overclock Coil", maker: "redledger", slot: "chassis", tier: 1, cards: ["overclock"] }),
  jaws: M({ id: "jaws", name: "Salvage Jaws", maker: "redledger", slot: "head", tier: 1, cards: ["bite"] }),
  furnacecannon: M({ id: "furnacecannon", name: "Furnace Cannon", maker: "redledger", slot: "arm", tier: 2, cards: ["furnace"] }),
  scrapcharge: M({ id: "scrapcharge", name: "Scrap Burst Charge", maker: "redledger", slot: "chassis", tier: 3, cards: ["scrapburst"] }),
  redlinegov: M({ id: "redlinegov", name: "Redline Governor", maker: "redledger", slot: "generic", tier: 2, cards: [], passive: "redline", text: ["In Redline, your strikes' first hit deals +1.", "In Redline, your strikes' first hit deals +1 and your move cards go 1 plate further."] }),
  allin: M({ id: "allin", name: "All-In Pistons", maker: "redledger", slot: "arm", tier: 2, cards: ["allin"] }),
  martyr: M({ id: "martyr", name: "Martyr Engine", maker: "redledger", slot: "chassis", tier: 3, cards: [], passive: "martyr", text: ["Once per match, when you would be destroyed (not rung out), stay at 1 Structure and deal 2 to every adjacent mech.", "Once per match, when you would be destroyed (not rung out), stay at 2 Structure and deal 2 to every adjacent mech."] }),
  // Meridian
  epu: M({ id: "epu", name: "Expanded Processing Unit", maker: "meridian", slot: "generic", tier: 1, cards: [], mk2Cards: ["reboot"], passive: "epu", text: ["Draw 1 extra card each round.", "Draw 1 extra card each round, and unlocks Reboot."] }),
  cache: M({ id: "cache", name: "Cache Module", maker: "meridian", slot: "generic", tier: 1, cards: ["stash"] }),
  predictive: M({ id: "predictive", name: "Predictive Suite", maker: "meridian", slot: "head", tier: 2, cards: [], passive: "predictive", text: ["Each round, see 1 random card in each rival's hand.", "Each round, see 2 random cards in each rival's hand."] }),
  uplink: M({ id: "uplink", name: "Tactical Uplink", maker: "meridian", slot: "back", tier: 2, cards: ["recalibrate"] }),
  faulttol: M({ id: "faulttol", name: "Fault Tolerance", maker: "meridian", slot: "generic", tier: 2, cards: [], passive: "faulttol", text: ["Ignore the first shove, pull, throw, Jam, Mark or Pin on you each round. Hand limit +1.", "Ignore the first shove, pull, throw, Jam, Mark or Pin on you each round. Hand limit +1, and draw 1 extra card each round."] }),
  echo: M({ id: "echo", name: "Echo Processor", maker: "meridian", slot: "chassis", tier: 2, cards: ["echo"] }),
  // Hagane
  katana: M({ id: "katana", name: "Katana Arm", maker: "hagane", slot: "arm", tier: 1, cards: ["cut"] }),
  mempo: M({ id: "mempo", name: "Mempo Faceplate", maker: "hagane", slot: "head", tier: 1, cards: [], passive: "zanshin", text: ["End a round Untouched (no Structure lost): draw 1 extra card.", "End a round Untouched (no Structure lost): draw 1 extra card, and your first strike next round deals +1."] }),
  lamellar: M({ id: "lamellar", name: "Lamellar Core", maker: "hagane", slot: "chassis", tier: 1, cards: ["stance"] }),
  bracer: M({ id: "bracer", name: "Parrying Bracer", maker: "hagane", slot: "arm", tier: 2, cards: ["parry"] }),
  wingstep: M({ id: "wingstep", name: "Windstep Greaves", maker: "hagane", slot: "legs", tier: 2, cards: ["passcut"] }),
  riposte: M({ id: "riposte", name: "Riposte Servos", maker: "hagane", slot: "generic", tier: 2, cards: [], passive: "riposte", text: ["When a melee strike on you deals nothing (a parry, dodge, shield or block), its striker takes 1.", "When a melee strike on you deals nothing (a parry, dodge, shield or block), its striker takes 2."] }),
  nodachi: M({ id: "nodachi", name: "Nodachi", maker: "hagane", slot: "arm", tier: 3, cards: ["issen"] }),
};

/** Energy a part takes: its tier, at any Mk (Mk II costs credits and standing, not energy). */
export const moduleEnergy = (m: ModuleDef, _mk = 1): number => m.energy;
export const modulePrice = (m: ModuleDef): number => TIER_PRICE[m.tier];
/** Mk II costs the part's price again. */
export const upgradePrice = (m: ModuleDef): number => TIER_PRICE[m.tier];
/** Copies of a part's card a deck may hold: one of a Tier 3 signature card. */
export const tierCopies = (t: Tier): number => (t >= 3 ? 1 : 3);
/** The tier of the part that unlocks a card (0 for the stock cards). */
export const cardTier = (card: CardId): number => (CARD_MODULE[card] ? MODULES[CARD_MODULE[card]].tier : 0);
export const moduleCards = (m: ModuleDef, mk: number): CardId[] => [...m.cards, ...(mk >= 2 ? m.mk2Cards ?? [] : [])];

/** Which module unlocks a card (basic cards: none). */
export const CARD_MODULE: Record<CardId, string> = {};
for (const m of Object.values(MODULES)) for (const c of [...m.cards, ...(m.mk2Cards ?? [])]) CARD_MODULE[c] = m.id;

/** Can a module go in this hardpoint? */
export const fits = (m: ModuleDef, h: Hardpoint): boolean => hardpointType(h) === m.slot;

// ------------------------------------------------------------------------------------------------ loadouts

/** One equipped module: which hardpoint (index into the frame's list) and its Mk. */
export interface Equip {
  module: string;
  mk: number;
}

export interface Loadout {
  frame: string;
  mk: number;
  /** One entry per frame hardpoint, in the frame's order; null for an empty slot. */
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

/** The stock deck plus two copies of each card the modules unlock (one of an Instant's). */
export function partsDeck(modules: (string | [string, number])[]): CardId[] {
  const out = [...BASIC_DECK];
  for (const entry of modules) {
    const [id, mmk] = typeof entry === "string" ? [entry, 1] : entry;
    const def = MODULES[id];
    if (!def) continue;
    for (const c of moduleCards(def, mmk)) out.push(...Array<CardId>(isInstant(c) || def.tier >= 3 ? 1 : 2).fill(c));
  }
  return out;
}

/** Builds a loadout from module ids, putting each in the first free hardpoint that fits. No deck: stock + parts. */
export function buildLoadout(frame: string, mk: number, modules: (string | [string, number])[], deck: CardId[] = partsDeck(modules)): Loadout {
  const f = FRAMES[frame];
  const slots: (Equip | null)[] = f.hardpoints.map(() => null);
  for (const entry of modules) {
    const [id, mmk] = typeof entry === "string" ? [entry, 1] : entry;
    const def = MODULES[id];
    const i = f.hardpoints.findIndex((h, j) => !slots[j] && fits(def, h));
    if (i < 0) throw new Error(`${id} doesn't fit ${frame}`);
    slots[i] = { module: id, mk: mmk };
  }
  return { frame, mk, slots, deck };
}

/** A deck from how many copies it holds of each card. */
const deckOf = (counts: Record<CardId, number>): CardId[] => Object.entries(counts).flatMap(([card, n]) => Array<CardId>(n).fill(card));

/**
 * The multiplayer prebuilts. Their decks are tuned by hand: the cards average Tier 1 or better (stock cards count 0,
 * a Mk II part's cards one more than its tier), stock cards are at most half the deck, and every deck can move.
 */
export const PREBUILTS: Prebuilt[] = [
  {
    id: "standard", name: "STANDARD ISSUE", blurb: "League stock. Does everything a bit.", personality: "cautious",
    loadout: buildLoadout("journeyman", 1, ["missilepod", ["jumpjets", 2]], deckOf({ dash: 3, missile: 3, step: 2, guard: 1 })),
  },
  {
    id: "skylark", name: "SKYLARK", blurb: "Never where the shot lands.", personality: "sniper",
    loadout: buildLoadout("swiftlet", 1, ["blinkdrive", "wings"], deckOf({ blink: 2, flutter: 3, step: 1, jab: 3 })),
  },
  {
    id: "ram", name: "BATTERING RAM", blurb: "Closes fast and shoves you out.", personality: "brawler",
    loadout: buildLoadout("bullhorn", 1, ["tusk", "piston", "servolegs"], deckOf({ ram: 2, haymaker: 2, sidestep: 3, guard: 2 })),
  },
  {
    id: "longwatch", name: "LONG WATCH", blurb: "Lines up the long shot, then shells the plate.", personality: "sniper",
    loadout: buildLoadout("spotter", 1, ["drone", "artillery", "rail"], deckOf({ spot: 2, mortar: 3, railshot: 3, step: 2 })),
  },
  {
    id: "gatehouse", name: "GATEHOUSE", blurb: "Holds the centre and waits for the cull.", personality: "cautious",
    loadout: buildLoadout("rampart", 1, ["ablative", ["armblade", 2]], deckOf({ fortify: 2, swipe: 3, step: 2, guard: 1 })),
  },
  {
    id: "snare", name: "SNARE", blurb: "Mines the edge, then reels you over it.", personality: "edgehunter",
    loadout: buildLoadout("weaver", 1, ["minelayer", "harpoon", "drone"], deckOf({ harpoon: 3, mine: 2, spot: 2, step: 3 })),
  },
  {
    id: "bonfire", name: "BONFIRE", blurb: "Huge hits, and it only burns when it misses.", personality: "brawler",
    loadout: buildLoadout("pyre", 1, ["scrapcharge", "furnacecannon"], deckOf({ scrapburst: 1, furnace: 3, step: 3, guard: 1 })),
  },
  {
    id: "duelist", name: "DUELIST", blurb: "Turns your blade aside, then cuts you in half.", personality: "brawler",
    loadout: buildLoadout("hatamoto", 1, [["katana", 2], "wingstep", "lamellar"], deckOf({ cut: 3, passcut: 2, stance: 2, step: 2, guard: 1 })),
  },
  {
    id: "clockwork", name: "CLOCKWORK", blurb: "Always holds the right card.", personality: "cautious",
    loadout: buildLoadout("oracle", 1, [["missilepod", 2], "cache", "epu"], deckOf({ missile: 3, stash: 2, step: 3 })),
  },
];

/** The career doc's example builds, used by the simulator and as career rivals. */
export const EXAMPLE_BUILDS: Prebuilt[] = [
  {
    id: "hitrun", name: "HIT AND RUN", blurb: "Dodge every telegraph, Missile from range 3.", personality: "sniper",
    loadout: buildLoadout("swiftlet", 2, ["blinkdrive", "wings", "sprint"]),
  },
  {
    id: "wrecker", name: "WRECKING BALL", blurb: "Close fast, then shove rivals out of the ring.", personality: "brawler",
    loadout: buildLoadout("bullhorn", 2, ["tusk", "piston", "bulldozer"]),
  },
  {
    id: "gunline", name: "GUN LINE", blurb: "Mark, then cover the escape plates with Mortar.", personality: "sniper",
    loadout: buildLoadout("spotter", 2, ["artillery", "twinrack", "visor", "rail"]),
  },
  {
    id: "fortress", name: "FORTRESS", blurb: "Hold the centre and let the cull do the work.", personality: "cautious",
    loadout: buildLoadout("rampart", 2, ["ablative", "anchorspikes", "armblade"]),
  },
  {
    id: "puppeteer", name: "PUPPETEER", blurb: "Mine the edge, then pull rivals across it.", personality: "edgehunter",
    loadout: buildLoadout("weaver", 2, ["harpoon", "emp", "minelayer"]),
  },
  {
    id: "redliner", name: "REDLINER", blurb: "Burn down to Redline, then heal by biting.", personality: "brawler",
    loadout: buildLoadout("pyre", 2, ["scrapcharge", "redlinegov", "jaws"]),
  },
  {
    id: "untouch", name: "UNTOUCHABLE", blurb: "Never takes the hit, never misses the opening.", personality: "brawler",
    loadout: buildLoadout("hatamoto", 2, ["bracer", "katana", "wingstep"]),
  },
  {
    id: "engine", name: "CARD ENGINE", blurb: "Read rivals' hands and always hold the right answer.", personality: "cautious",
    loadout: buildLoadout("oracle", 2, [["epu", 2], "cache", "uplink"]),
  },
];

export const prebuilt = (id: string): Prebuilt | undefined => [...PREBUILTS, ...EXAMPLE_BUILDS].find((p) => p.id === id);
