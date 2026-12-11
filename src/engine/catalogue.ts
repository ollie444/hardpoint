// The catalogue: makers, frames, modules and the prebuilt mechs, all as data. Kits (kit.ts) are worked out from
// these, and the career shop sells them.

import type { CardId } from "./types";
import type { MakerId } from "./carddefs";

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
};

export const MAKER_ORDER = Object.keys(MAKERS) as (keyof typeof MAKERS)[];

// ------------------------------------------------------------------------------------------------ frames

export type FrameSize = "light" | "medium" | "heavy";

export interface Frame {
  id: string;
  name: string;
  maker: keyof typeof MAKERS;
  structure: number;
  /** Energy at Mk I, and the most it can reach. */
  energy: number;
  energyCap: number;
  hardpoints: Hardpoint[];
  trait: string;
  traitName: string;
  traitText: string;
  price: number;
  size: FrameSize;
}

export const FRAMES: Record<string, Frame> = {
  journeyman: { id: "journeyman", name: "Journeyman", maker: "circuit", structure: 4, energy: 3, energyCap: 7, hardpoints: ["head", "chassis", "back", "armR", "generic"], trait: "workhorse", traitName: "WORKHORSE", traitText: "Mk upgrades cost 25% less.", price: 0, size: "medium" },
  swiftlet: { id: "swiftlet", name: "Swiftlet", maker: "calder", structure: 3, energy: 4, energyCap: 8, hardpoints: ["head", "chassis", "back", "legs", "generic"], trait: "light", traitName: "LIGHT", traitText: "Dash moves up to 3 plates.", price: 1200, size: "light" },
  bullhorn: { id: "bullhorn", name: "Bullhorn", maker: "brannock", structure: 4, energy: 4, energyCap: 7, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "heavy", traitName: "HEAVY", traitText: "Your collisions deal +1 to the other mech.", price: 1200, size: "heavy" },
  pyre: { id: "pyre", name: "Pyre", maker: "redledger", structure: 5, energy: 5, energyCap: 9, hardpoints: ["head", "chassis", "back", "armR", "generic"], trait: "furnace", traitName: "FURNACE", traitText: "After you take self-damage, your next strike this round deals +1.", price: 1300, size: "medium" },
  spotter: { id: "spotter", name: "Spotter", maker: "lumen", structure: 4, energy: 4, energyCap: 8, hardpoints: ["head", "back", "back", "armR", "generic"], trait: "rangefinder", traitName: "RANGEFINDER", traitText: "Ranged cards get +1 maximum range.", price: 1400, size: "medium" },
  rampart: { id: "rampart", name: "Rampart", maker: "bastion", structure: 4, energy: 3, energyCap: 6, hardpoints: ["head", "chassis", "armL", "armR", "legs"], trait: "stubborn", traitName: "STUBBORN", traitText: "The first bump each round deals you no damage.", price: 1400, size: "heavy" },
  weaver: { id: "weaver", name: "Weaver", maker: "kestrel", structure: 4, energy: 4, energyCap: 8, hardpoints: ["head", "chassis", "back", "armL", "generic"], trait: "leverage", traitName: "LEVERAGE", traitText: "Your shoves and pulls move targets 1 extra plate.", price: 1400, size: "medium" },
  oracle: { id: "oracle", name: "Oracle", maker: "meridian", structure: 3, energy: 4, energyCap: 8, hardpoints: ["head", "chassis", "back", "generic", "generic"], trait: "foresight", traitName: "FORESIGHT", traitText: "Draw 5 cards instead of 4.", price: 1500, size: "light" },
};

export const FRAME_ORDER = ["journeyman", "swiftlet", "bullhorn", "pyre", "spotter", "rampart", "weaver", "oracle"];
export const MAX_MK = 5;
export const MK_NAMES = ["", "MK I", "MK II", "MK III", "MK IV", "MK V"];
/** Credits to reach each Mk from the one before (index = target Mk). */
export const FRAME_MK_PRICE = [0, 0, 300, 500, 800, 1200];

export const frameEnergy = (f: Frame, mk: number): number => Math.min(f.energyCap, f.energy + mk - 1);
export const frameStructure = (f: Frame, mk: number): number => f.structure + (mk >= 3 ? 1 : 0);
export const hardpointType = (h: Hardpoint): SlotType => (h === "armL" || h === "armR" ? "arm" : h);

// ------------------------------------------------------------------------------------------------ modules

export interface ModuleDef {
  id: string;
  name: string;
  maker: keyof typeof MAKERS;
  slot: SlotType;
  /** Energy at Mk I; Mk II costs 1 more. */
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

const M = (d: ModuleDef): ModuleDef => d;

export const MODULES: Record<string, ModuleDef> = {
  // Circuit Standard
  reinforced: M({ id: "reinforced", name: "Reinforced Plating", maker: "circuit", slot: "chassis", energy: 1, standing: "walkin", cards: [], passive: "reinforced", text: ["+1 max Structure.", "+2 max Structure."] }),
  twinrack: M({ id: "twinrack", name: "Twin Rack", maker: "circuit", slot: "back", energy: 1, standing: "walkin", cards: ["salvo"] }),
  servolegs: M({ id: "servolegs", name: "Servo Legs", maker: "circuit", slot: "legs", energy: 1, standing: "walkin", cards: ["sidestep"] }),
  arcwelder: M({ id: "arcwelder", name: "Arc Welder", maker: "circuit", slot: "arm", energy: 1, standing: "walkin", cards: ["patch"] }),
  visor: M({ id: "visor", name: "Targeting Visor", maker: "circuit", slot: "head", energy: 1, standing: "walkin", cards: [], passive: "visor", text: ["Missile reaches range 1-3.", "Missile reaches range 1-4."] }),
  // Calder & Vey
  blinkdrive: M({ id: "blinkdrive", name: "Blink Drive", maker: "calder", slot: "chassis", energy: 2, standing: "walkin", cards: ["blink"] }),
  wings: M({ id: "wings", name: "Hexweave Wings", maker: "calder", slot: "back", energy: 2, standing: "walkin", cards: ["flutter"] }),
  sprint: M({ id: "sprint", name: "Sprint Actuators", maker: "calder", slot: "legs", energy: 1, standing: "walkin", cards: ["sprint"] }),
  grapple: M({ id: "grapple", name: "Grapple Line", maker: "calder", slot: "arm", energy: 2, standing: "walkin", cards: ["zipline"] }),
  momentum: M({ id: "momentum", name: "Momentum Governor", maker: "calder", slot: "generic", energy: 2, standing: "partner", cards: [], passive: "momentum", text: ["If you moved in the slot before, your next strike's first hit deals +1.", "As Mk I, and draw 1 extra card next round if you moved in both slots."] }),
  overdrive: M({ id: "overdrive", name: "Overdrive Leap", maker: "calder", slot: "back", energy: 3, standing: "sponsor", cards: ["leap"] }),
  // Brannock
  tusk: M({ id: "tusk", name: "Tusk Ram", maker: "brannock", slot: "head", energy: 1, standing: "walkin", cards: ["ram"] }),
  piston: M({ id: "piston", name: "Piston Fist", maker: "brannock", slot: "arm", energy: 1, standing: "walkin", cards: ["haymaker"] }),
  cleaver: M({ id: "cleaver", name: "Hydraulic Cleaver", maker: "brannock", slot: "arm", energy: 2, standing: "walkin", cards: ["cleave"] }),
  bulldozer: M({ id: "bulldozer", name: "Bulldozer Blade", maker: "brannock", slot: "chassis", energy: 2, standing: "walkin", cards: ["bulldoze"] }),
  clamps: M({ id: "clamps", name: "Clamp Hands", maker: "brannock", slot: "arm", energy: 2, standing: "partner", cards: ["grab"] }),
  stomp: M({ id: "stomp", name: "Seismic Stomp", maker: "brannock", slot: "legs", energy: 3, standing: "sponsor", cards: ["quake"] }),
  // Lumen
  artillery: M({ id: "artillery", name: "Artillery Mount", maker: "lumen", slot: "back", energy: 1, standing: "walkin", cards: ["mortar"] }),
  drone: M({ id: "drone", name: "Spotter Drone", maker: "lumen", slot: "head", energy: 1, standing: "walkin", cards: ["spot"] }),
  stabiliser: M({ id: "stabiliser", name: "Stabiliser Legs", maker: "lumen", slot: "legs", energy: 1, standing: "walkin", cards: [], passive: "stabiliser", text: ["If you didn't move in the slot before, ranged cards get +1 max range.", "As Mk I, and your first ranged hit each round deals +1 if you haven't moved yet this round."] }),
  rail: M({ id: "rail", name: "Longshot Rail", maker: "lumen", slot: "arm", energy: 2, standing: "walkin", cards: ["railshot"] }),
  clusterpod: M({ id: "clusterpod", name: "Cluster Pod", maker: "lumen", slot: "back", energy: 3, standing: "partner", cards: ["cluster"] }),
  siegecannon: M({ id: "siegecannon", name: "Siege Cannon", maker: "lumen", slot: "back", energy: 3, standing: "sponsor", cards: ["siege"] }),
  // Bastion
  ablative: M({ id: "ablative", name: "Ablative Plates", maker: "bastion", slot: "chassis", energy: 1, standing: "walkin", cards: ["fortify"] }),
  anchorspikes: M({ id: "anchorspikes", name: "Anchor Spikes", maker: "bastion", slot: "legs", energy: 2, standing: "walkin", cards: ["anchor"] }),
  towershield: M({ id: "towershield", name: "Tower Shield", maker: "bastion", slot: "arm", energy: 2, standing: "walkin", cards: ["shieldwall"] }),
  emitter: M({ id: "emitter", name: "Barrier Emitter", maker: "bastion", slot: "back", energy: 2, standing: "walkin", cards: ["barrier"] }),
  repairrig: M({ id: "repairrig", name: "Repair Rig", maker: "bastion", slot: "chassis", energy: 2, standing: "partner", cards: ["fieldrepair"] }),
  retaliation: M({ id: "retaliation", name: "Retaliation Plate", maker: "bastion", slot: "generic", energy: 2, standing: "partner", cards: [], passive: "retaliation", text: ["A mech that hits you with a melee strike takes 1.", "A mech that hits you with a melee strike takes 2."] }),
  counterweight: M({ id: "counterweight", name: "Counterweight Core", maker: "bastion", slot: "chassis", energy: 3, standing: "sponsor", cards: [], passive: "counterweight", text: ["+2 max Structure. Mechs that bump into you take +1.", "+3 max Structure. Mechs that bump into you take +1."] }),
  // Kestrel
  minelayer: M({ id: "minelayer", name: "Mine Layer", maker: "kestrel", slot: "back", energy: 1, standing: "walkin", cards: ["mine"] }),
  harpoon: M({ id: "harpoon", name: "Tether Harpoon", maker: "kestrel", slot: "arm", energy: 2, standing: "walkin", cards: ["harpoon"] }),
  emp: M({ id: "emp", name: "EMP Emitter", maker: "kestrel", slot: "head", energy: 2, standing: "walkin", cards: ["jam"] }),
  repulsor: M({ id: "repulsor", name: "Repulsor Field", maker: "kestrel", slot: "chassis", energy: 2, standing: "walkin", cards: ["repulse"] }),
  interdictor: M({ id: "interdictor", name: "Interdictor", maker: "kestrel", slot: "generic", energy: 2, standing: "partner", cards: ["disrupt"] }),
  gravitywell: M({ id: "gravitywell", name: "Gravity Well", maker: "kestrel", slot: "back", energy: 3, standing: "sponsor", cards: ["singularity"] }),
  // Red Ledger
  overclock: M({ id: "overclock", name: "Overclock Coil", maker: "redledger", slot: "chassis", energy: 1, standing: "walkin", cards: ["overclock"] }),
  jaws: M({ id: "jaws", name: "Salvage Jaws", maker: "redledger", slot: "head", energy: 1, standing: "walkin", cards: ["bite"] }),
  furnacecannon: M({ id: "furnacecannon", name: "Furnace Cannon", maker: "redledger", slot: "arm", energy: 2, standing: "walkin", cards: ["furnace"] }),
  scrapcharge: M({ id: "scrapcharge", name: "Scrap Burst Charge", maker: "redledger", slot: "chassis", energy: 2, standing: "walkin", cards: ["scrapburst"] }),
  redlinegov: M({ id: "redlinegov", name: "Redline Governor", maker: "redledger", slot: "generic", energy: 2, standing: "partner", cards: [], passive: "redline", text: ["In Redline, your strikes' first hit deals +1.", "As Mk I, and in Redline your move cards go 1 plate further."] }),
  allin: M({ id: "allin", name: "All-In Pistons", maker: "redledger", slot: "arm", energy: 2, standing: "partner", cards: ["allin"] }),
  martyr: M({ id: "martyr", name: "Martyr Engine", maker: "redledger", slot: "chassis", energy: 3, standing: "sponsor", cards: [], passive: "martyr", text: ["Once per match, when you would be destroyed (not rung out), stay at 1 Structure and deal 2 to every adjacent mech.", "As Mk I, but stay at 2 Structure."] }),
  // Meridian
  epu: M({ id: "epu", name: "Expanded Processing Unit", maker: "meridian", slot: "generic", energy: 1, standing: "walkin", cards: [], mk2Cards: ["reboot"], passive: "epu", text: ["Draw 1 extra card each round.", "Draw 1 extra card each round, and unlocks Reboot."] }),
  cache: M({ id: "cache", name: "Cache Module", maker: "meridian", slot: "generic", energy: 1, standing: "walkin", cards: ["stash"] }),
  predictive: M({ id: "predictive", name: "Predictive Suite", maker: "meridian", slot: "head", energy: 2, standing: "walkin", cards: [], passive: "predictive", text: ["Each round, see 1 random card in each rival's hand.", "Each round, see 2 random cards in each rival's hand."] }),
  uplink: M({ id: "uplink", name: "Tactical Uplink", maker: "meridian", slot: "back", energy: 2, standing: "walkin", cards: ["recalibrate"] }),
  faulttol: M({ id: "faulttol", name: "Fault Tolerance", maker: "meridian", slot: "generic", energy: 2, standing: "partner", cards: [], passive: "faulttol", text: ["Ignore the first Jam on you each round.", "As Mk I, and a charging card you lose comes back to your hand next round."] }),
  echo: M({ id: "echo", name: "Echo Processor", maker: "meridian", slot: "chassis", energy: 3, standing: "sponsor", cards: ["echo"] }),
};

export const moduleEnergy = (m: ModuleDef, mk: number): number => m.energy + (mk >= 2 ? 1 : 0);
export const modulePrice = (m: ModuleDef): number => 150 * m.energy;
export const upgradePrice = (m: ModuleDef): number => 250 * (m.energy + 1);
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
}

export interface Prebuilt {
  id: string;
  name: string;
  blurb: string;
  loadout: Loadout;
  personality: "brawler" | "sniper" | "cautious" | "edgehunter";
}

const rep = (pairs: [CardId, number][]): CardId[] => pairs.flatMap(([c, n]) => Array<CardId>(n).fill(c));

/** Builds a loadout from module ids, putting each in the first free hardpoint that fits. */
export function buildLoadout(frame: string, mk: number, modules: (string | [string, number])[], deck: CardId[]): Loadout {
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

export const PREBUILTS: Prebuilt[] = [
  {
    id: "standard", name: "STANDARD ISSUE", blurb: "League stock. Does everything a bit.", personality: "cautious",
    loadout: buildLoadout("journeyman", 1, ["visor", "twinrack", "arcwelder"], rep([["missile", 3], ["salvo", 1], ["dash", 3], ["swipe", 2], ["brace", 2], ["patch", 1]])),
  },
  {
    id: "skylark", name: "SKYLARK", blurb: "Never where the shot lands.", personality: "sniper",
    loadout: buildLoadout("swiftlet", 1, ["blinkdrive", "wings"], rep([["blink", 3], ["flutter", 2], ["dash", 2], ["swipe", 2], ["missile", 3]])),
  },
  {
    id: "ram", name: "BATTERING RAM", blurb: "Closes fast and shoves you out.", personality: "brawler",
    loadout: buildLoadout("bullhorn", 1, ["tusk", "piston", "servolegs", "reinforced"], rep([["ram", 3], ["haymaker", 2], ["sidestep", 2], ["swipe", 2], ["dash", 1]])),
  },
  {
    id: "longwatch", name: "LONG WATCH", blurb: "Lines up the long shot, then shells the plate.", personality: "sniper",
    loadout: buildLoadout("spotter", 1, ["visor", "artillery", "rail"], rep([["railshot", 2], ["missile", 2], ["dash", 3], ["swipe", 2], ["mortar", 1], ["brace", 2]])),
  },
  {
    id: "gatehouse", name: "GATEHOUSE", blurb: "Holds the centre and waits for the cull.", personality: "cautious",
    loadout: buildLoadout("rampart", 1, ["ablative", "anchorspikes"], rep([["fortify", 2], ["anchor", 1], ["swipe", 3], ["dash", 3], ["brace", 1], ["missile", 1]])),
  },
  {
    id: "snare", name: "SNARE", blurb: "Mines the edge, then reels you over it.", personality: "edgehunter",
    loadout: buildLoadout("weaver", 1, ["minelayer", "harpoon", "visor"], rep([["mine", 2], ["harpoon", 2], ["swipe", 3], ["missile", 2], ["dash", 3], ["brace", 1]])),
  },
  {
    id: "bonfire", name: "BONFIRE", blurb: "Burns its own Structure for huge hits.", personality: "brawler",
    loadout: buildLoadout("pyre", 1, ["scrapcharge", "furnacecannon", "jaws"], rep([["scrapburst", 2], ["furnace", 2], ["bite", 3], ["swipe", 2], ["dash", 3], ["brace", 1]])),
  },
  {
    id: "clockwork", name: "CLOCKWORK", blurb: "Always holds the right card.", personality: "cautious",
    loadout: buildLoadout("oracle", 1, ["epu", "cache", "predictive"], rep([["missile", 3], ["dash", 3], ["swipe", 3], ["brace", 1], ["stash", 2]])),
  },
];

/** The career doc's example builds, used by the simulator and as career rivals. */
export const EXAMPLE_BUILDS: Prebuilt[] = [
  {
    id: "hitrun", name: "HIT AND RUN", blurb: "Dodge every telegraph, Missile from range 3.", personality: "sniper",
    loadout: buildLoadout("swiftlet", 3, ["blinkdrive", "wings", "sprint", "visor"], rep([["blink", 3], ["flutter", 1], ["sprint", 1], ["missile", 3], ["swipe", 2], ["dash", 2]])),
  },
  {
    id: "wrecker", name: "WRECKING BALL", blurb: "Close fast, then shove rivals out of the ring.", personality: "brawler",
    loadout: buildLoadout("bullhorn", 3, ["tusk", "piston", "bulldozer", "servolegs"], rep([["ram", 3], ["haymaker", 2], ["bulldoze", 2], ["sidestep", 2], ["swipe", 2]])),
  },
  {
    id: "gunline", name: "GUN LINE", blurb: "Mark, then cover the escape plates with Mortar.", personality: "sniper",
    loadout: buildLoadout("spotter", 3, ["artillery", "twinrack", "visor", "rail", "epu"], rep([["mortar", 1], ["railshot", 2], ["salvo", 1], ["missile", 3], ["dash", 3], ["swipe", 2], ["brace", 1]])),
  },
  {
    id: "fortress", name: "FORTRESS", blurb: "Hold the centre and let the cull do the work.", personality: "cautious",
    loadout: buildLoadout("rampart", 3, ["ablative", "anchorspikes", "towershield"], rep([["fortify", 2], ["anchor", 1], ["shieldwall", 2], ["swipe", 3], ["dash", 3], ["missile", 2]])),
  },
  {
    id: "puppeteer", name: "PUPPETEER", blurb: "Mine the edge, then pull rivals across it.", personality: "edgehunter",
    loadout: buildLoadout("weaver", 3, ["harpoon", "emp", "minelayer"], rep([["harpoon", 3], ["jam", 1], ["mine", 3], ["swipe", 2], ["brace", 1], ["dash", 3]])),
  },
  {
    id: "redliner", name: "REDLINER", blurb: "Burn down to Redline, then heal by biting.", personality: "brawler",
    loadout: buildLoadout("pyre", 3, ["scrapcharge", "furnacecannon", "jaws", "redlinegov"], rep([["scrapburst", 2], ["furnace", 2], ["bite", 3], ["swipe", 2], ["dash", 3], ["brace", 1]])),
  },
  {
    id: "engine", name: "CARD ENGINE", blurb: "Read rivals' hands and always hold the right answer.", personality: "cautious",
    loadout: buildLoadout("oracle", 3, [["epu", 2], "predictive", "cache"], rep([["reboot", 1], ["stash", 2], ["missile", 3], ["dash", 3], ["swipe", 3], ["brace", 2]])),
  },
];

export const prebuilt = (id: string): Prebuilt | undefined => [...PREBUILTS, ...EXAMPLE_BUILDS].find((p) => p.id === id);
