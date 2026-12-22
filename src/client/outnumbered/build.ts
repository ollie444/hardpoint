// What a hero has picked up on the way: boons, which change how they fight, and relics, which change the rules.

import type { ElementId } from "./heroes";

export type Rarity = "common" | "rare" | "epic" | "bargain";
/** Numbers a boon adds to. Those that are shares add up: two of 0.15 make 1.3 times. */
export interface Stats {
  power: number; area: number; haste: number; combo: number; hp: number; pace: number; ult: number;
  held: number; first: number; second: number; big: number; crit: number; fury: number; gold: number; armour: number; steal: number; roll: number; rolls: number; regen: number; luck: number;
}
const NONE: Stats = { power: 0, area: 0, haste: 0, combo: 0, hp: 0, pace: 0, ult: 0, held: 0, first: 0, second: 0, big: 0, crit: 0, fury: 0, gold: 0, armour: 0, steal: 0, roll: 0, rolls: 0, regen: 0, luck: 0 };
export interface Boon {
  id: string; name: string; say: string; rarity: Rarity;
  /** Only for someone attuned to this. */
  of?: ElementId;
  /** How many can be held. */
  most: number;
  stats?: Partial<Stats>;
}
const boon = (rarity: Rarity, most: number, of?: ElementId) => (id: string, name: string, say: string, stats?: Partial<Stats>): Boon => ({ id, name, say, rarity, most, of, stats });
const common = boon("common", 5), rare = boon("rare", 1), rares = boon("rare", 3), epic = boon("epic", 1), bargain = boon("bargain", 9);
const of = (e: ElementId) => ({ rare: boon("rare", 1, e), epic: boon("epic", 1, e), common: boon("common", 3, e) });
const earth = of("earth"), fire = of("fire"), water = of("water"), lightning = of("lightning"), air = of("air"), steel = of("steel"), light = of("light"), shadow = of("shadow");

export const BOONS: Boon[] = [
  common("might", "Heavy Hand", "15% more damage", { power: 0.15 }),
  common("reach", "Long Reach", "Skills cover 12% more ground", { area: 0.12 }),
  common("haste", "Quick Study", "Skills return 14% sooner", { haste: 0.14 }),
  common("chain", "Chain Reaction", "Combos do 22% more damage", { combo: 0.22 }),
  common("hide", "Thick Hide", "60 more health", { hp: 60 }),
  common("feet", "Light Feet", "Run 8% faster", { pace: 0.08 }),
  common("inner", "Inner Fire", "Your ultimate charges 25% faster", { ult: 0.25 }),
  common("stream", "Steady Stream", "Your left mouse skill does 28% more", { held: 0.28 }),
  common("opener", "Opening Move", "Your Q does 32% more", { first: 0.32 }),
  common("closer", "Closing Argument", "Your E does 32% more", { second: 0.32 }),
  common("slayer", "Giant Slayer", "30% more damage to the large and to bosses", { big: 0.3 }),
  common("leech", "Blood Price", "Each kill heals 1 more", { steal: 1 }),

  rares("keen", "Keen Edge", "One blow in ten does two and a half times as much", { crit: 0.1 }),
  rares("rage", "Short Temper", "Fury builds 40% faster", { fury: 0.4 }),
  rares("greed", "Sticky Fingers", "40% more gold", { gold: 0.4 }),
  rares("plate", "Second Skin", "Take 15% less harm", { armour: 0.15 }),
  rare("second", "Second Wind", "One more roll before you must rest", { rolls: 1 }),
  rare("mind", "Clear Mind", "A perfect dodge also makes Q and E ready"),
  rare("outnumbered", "Outnumbered", "2% more damage for each enemy close to you, up to 50%"),
  rare("last", "Last Stand", "Below 40% health: 50% more damage, a third less harm"),
  rare("mercy", "No Mercy", "Small enemies under a third of their health die at once"),
  rare("bowling", "Bowling", "Enemies you throw knock down whoever they hit"),
  rare("volatile", "Volatile Dead", "One in eight you kill explodes"),
  rare("ward", "Spellward", "Each Q and E puts up a shield of 14"),
  rare("aftermath", "Aftermath", "Every twelfth combo ends in a great blast"),
  epic("echo", "Echo", "Q lands again a moment later, at six tenths strength"),
  epic("stubborn", "Stubborn Stain", "A third of the time a combo leaves its prime in place"),
  epic("undying", "Undying", "Once a battle, a blow that would kill you leaves you with half your health"),
  epic("tempo", "Perfect Tempo", "Every combo takes a little off your waits"),
  epic("encore", "Encore", "Your ultimate is half as strong again, and starts each battle half charged"),

  // Never offered: these come of bargains at shrines.
  bargain("scar", "Scar", "35 less health", { hp: -35 }),
  bargain("oath", "Reckless Oath", "35% more damage. Take a quarter more harm", { power: 0.35, armour: -0.25 }),
  bargain("hurry", "Borrowed Time", "Skills return 35% sooner. 60 less health", { haste: 0.35, hp: -60 }),
  bargain("sprawl", "Sprawl", "Skills cover 35% more ground, and do 10% less", { area: 0.35, power: -0.1 }),

  earth.common("e-might", "Bedrock", "Earth does 25% more"),
  earth.rare("aftershock", "Aftershock", "Stomp shakes the ground again, half as wide again"),
  earth.rare("boulders", "Boulder Spray", "Every tenth stone is a boulder that bursts"),
  earth.rare("twinwave", "Two Tides of Mud", "Mud Wave rolls behind you too"),
  earth.rare("quicksand", "Quicksand", "The Grounded slowly sink, and are gone at a third of their health"),
  earth.epic("faultline", "Fault Line", "Stomp runs on: two more heave up beyond it"),

  fire.common("f-might", "Kindling", "Fire does 25% more"),
  fire.rare("dragon", "Dragon's Breath", "Flamethrower reaches 45% further and burns hotter"),
  fire.rare("trident", "Three of a Kind", "Fireball flies as three"),
  fire.rare("walker", "Walking Fire", "Flame Pillar follows your pointer"),
  fire.rare("cinders", "Hot Footed", "Your roll leaves a trail of flame"),
  fire.epic("seed", "Seed of Flame", "Fireball leaves a Flame Pillar where it bursts"),

  water.common("w-might", "Deep Well", "Water does 25% more"),
  water.rare("trijet", "Fire Hose", "Water Gun has three jets"),
  water.rare("undertow", "Undertow", "Tidal Wave comes back"),
  water.rare("oasis", "Oasis", "Your Rainstorm heals heroes under it"),
  water.rare("coldsnap", "Cold Snap", "Water Gun freezes whoever it holds for long"),
  water.epic("monsoon", "Monsoon", "Rainstorm is far wider and follows you"),

  lightning.common("l-might", "High Voltage", "Lightning does 25% more"),
  lightning.rare("forked", "Forked Tongue", "Zap leaps to six more"),
  lightning.rare("triple", "Three Strikes", "Thunderbolt strikes three times"),
  lightning.rare("static", "Static", "Your roll ends in a burst of sparks"),
  lightning.rare("binary", "Binary Stars", "Ball Lightning comes in pairs"),
  lightning.epic("conduit", "Conduit", "Whoever Zap kills passes the charge to all around"),

  air.common("a-might", "Following Wind", "Air does 25% more"),
  air.rare("turnback", "Return to Sender", "Blow turns arrows and bolts back"),
  air.rare("vacuum", "Vacuum", "Whirlwind draws in from half as far again"),
  air.rare("downburst", "Downburst", "Lift takes more ground, and they land twice as hard"),
  air.rare("tailwind", "Tailwind", "Run 12% faster, and roll again sooner", { pace: 0.12, roll: 0.35 }),
  air.epic("twins", "Heavenly Twins", "Whirlwinds come in pairs"),

  steel.common("s-might", "Whetstone", "Steel does 25% more"),
  steel.rare("reaper", "Wide Swing", "Every third Cleave goes all the way round"),
  steel.rare("quake", "Hard Landing", "Leap throws up everyone around where it lands, half as wide again"),
  steel.rare("bull", "Unstoppable", "Bull Rush goes half as far again, and ends in a blast"),
  steel.rare("sharp", "Crescent", "Cleave sends a blade of wind on ahead"),
  steel.epic("bounding", "Bounding", "Leap is ready again if it kills five"),

  light.common("o-might", "Candlelight", "Light does 25% more"),
  light.rare("prism", "Prism", "Sunbeam splits in three"),
  light.rare("verdict", "Unanimous", "Judgement falls on three more places"),
  light.rare("procession", "Procession", "Sanctuary goes where you go"),
  light.rare("pyre", "Holy Fire", "Sanctuary burns the enemies in it"),
  light.epic("martyr", "Overflowing", "Healing that is not needed becomes a shield, up to 80"),

  shadow.common("m-might", "Long Night", "Shadow does 25% more"),
  shadow.rare("hungry", "Hungry", "Soul Siphon drinks from four more, and heals more"),
  shadow.rare("mass", "Mass Grave", "Grave Hands open in two more places"),
  shadow.rare("plague", "Plague", "When the Cursed die, the curse goes to three more"),
  shadow.rare("restless", "Restless", "Twice as many of the slain rise"),
  shadow.epic("parting", "Parting Gift", "Shades explode when their time is up"),
];

export interface Relic { id: string; name: string; say: string; stats?: Partial<Stats>; price: number }
const relic = (id: string, name: string, say: string, price: number, stats?: Partial<Stats>): Relic => ({ id, name, say, stats, price });
export const RELICS: Relic[] = [
  relic("feather", "Phoenix Feather", "Get up by yourself, once an act, in a burst of flame", 260),
  relic("glass", "Glass Heart", "60% more damage. 40% less health", 200, { power: 0.6 }),
  relic("crown", "Gilded Crown", "Twice the gold, but enemies hit you 15% harder", 150, { gold: 1, armour: -0.15 }),
  relic("drum", "War Drum", "Your Fury never falls below its second rank", 220),
  relic("bottle", "Storm in a Bottle", "Every five seconds a bolt strikes the thickest crowd", 240),
  relic("egg", "Dragon's Egg", "Every nine seconds a meteor falls on the thickest crowd", 260),
  relic("magnet", "Lodestone", "A perfect dodge drags everyone near to where you were", 200),
  relic("boots", "Iron Boots", "Your roll throws everyone in the way", 180),
  relic("heart", "Titan's Heart", "150 more health, and heal while you stand and fight", 240, { hp: 150, regen: 4 }),
  relic("candle", "Lich's Candle", "Every twentieth kill rises to fight for you", 220),
  relic("bracelet", "Friendship Bracelet", "Links do twice as much and heal you both", 200),
  relic("thorns", "Cloak of Thorns", "When a heavy blow hits you, everyone near is flung away", 190),
  relic("bag", "Bomb Bag", "Your roll leaves a bomb behind", 210),
  relic("glasshour", "Hourglass", "Skills return a quarter sooner", 230, { haste: 0.3 }),
  relic("dice", "Loaded Dice", "Better boons turn up more often", 170, { luck: 1 }),
  relic("lens", "Burning Lens", "Skills cover a quarter more ground", 230, { area: 0.25 }),
  relic("tooth", "Ogre's Tooth", "Half as much damage again to the large and to bosses", 220, { big: 0.5 }),
  relic("shard", "Cracked Prism", "One kill in ten leaves something on everyone near", 230),
  relic("bell", "Silver Bell", "Every tenth kill sends a shock ring out from you", 210),
  relic("salve", "Healer's Salve", "Start each battle 90 stronger, with a shield", 160),
];
const BOON = new Map(BOONS.map((b) => [b.id, b])), RELIC = new Map(RELICS.map((r) => [r.id, r]));
export const boonOf = (id: string) => BOON.get(id);
export const relicOf = (id: string) => RELIC.get(id);

const MIGHT: Record<ElementId, string> = { earth: "e-might", fire: "f-might", water: "w-might", lightning: "l-might", air: "a-might", steel: "s-might", light: "o-might", shadow: "m-might" };

export class Build {
  /** Ids of boons and relics, in the order they were found; a boon held twice is there twice. */
  held: string[] = [];
  relics: string[] = [];
  readonly stat: Stats = { ...NONE };
  private count = new Map<string, number>();

  clear(): void {
    this.held = [];
    this.relics = [];
    this.recount();
  }
  set(held: string[], relics: string[]): void {
    this.held = held.filter((id) => BOON.has(id)).slice(0, 80);
    this.relics = relics.filter((id) => RELIC.has(id)).slice(0, 30);
    this.recount();
  }
  drop(id: string): void {
    const i = this.held.lastIndexOf(id);
    if (i >= 0) this.held.splice(i, 1);
    this.recount();
  }
  add(id: string): void {
    if (BOON.has(id)) this.held.push(id);
    else if (RELIC.has(id) && !this.relics.includes(id)) this.relics.push(id);
    this.recount();
  }
  private recount(): void {
    Object.assign(this.stat, NONE);
    this.count.clear();
    for (const id of this.held) this.count.set(id, (this.count.get(id) ?? 0) + 1);
    for (const id of this.relics) this.count.set(`r-${id}`, 1);
    for (const o of [...this.held.map((id) => BOON.get(id)!), ...this.relics.map((id) => RELIC.get(id)!)]) for (const [k, v] of Object.entries(o.stats ?? {}) as [keyof Stats, number][]) this.stat[k] += v;
  }
  has(id: string): boolean { return this.count.has(id); }
  n(id: string): number { return this.count.get(id) ?? 0; }
  relic(id: string): boolean { return this.count.has(`r-${id}`); }

  /** How much wider and harder a skill of an element is. */
  skill(e: ElementId, slot: "held" | "first" | "second" | "ult"): { area: number; damage: number } {
    const { stat } = this;
    return { area: 1 + stat.area, damage: (1 + stat.power) * (1 + (slot === "ult" ? (this.has("encore") ? 0.5 : 0) : stat[slot])) * (1 + 0.25 * this.n(MIGHT[e])) };
  }

  /** Three things to choose from. */
  static offer(rand: () => number, build: Build, elements: ElementId[], n = 3, kind: "any" | "rare" = "any"): Boon[] {
    const out: Boon[] = [], open = BOONS.filter((b) => b.rarity !== "bargain" && (!b.of || elements.includes(b.of)) && build.n(b.id) < b.most), luck = build.stat.luck;
    for (let i = 0; i < n; i++) {
      const roll = rand(), rarity: Rarity = kind === "rare" ? (roll < 0.3 ? "epic" : "rare") : roll < 0.07 + luck * 0.09 ? "epic" : roll < 0.42 + luck * 0.2 ? "rare" : "common";
      // At least one of the three is the hero's own, while there are any left.
      const own = i === 0 || rand() < 0.35;
      for (const test of [(b: Boon) => b.rarity === rarity && !!b.of === own, (b: Boon) => !!b.of === own && b.rarity !== "epic", () => true]) {
        const left = open.filter((b) => test(b) && !out.includes(b));
        if (!left.length) continue;
        out.push(left[Math.floor(rand() * left.length)]);
        break;
      }
    }
    return out;
  }
  static offerRelics(rand: () => number, build: Build, n = 3): Relic[] {
    const left = RELICS.filter((r) => !build.relic(r.id)), out: Relic[] = [];
    while (out.length < n && left.length) out.push(left.splice(Math.floor(rand() * left.length), 1)[0]);
    return out;
  }
}
