// What a hero has picked up on the way: boons, which change how they fight, and relics, which change the rules.

import type { ElementId } from "./heroes";
import { elementsOf, gains, heldOf, isSpell, PLACES, spellOf, SPELLS, type Gain, type Kind, type SpellId } from "./spells";

export type Rarity = "common" | "rare" | "epic" | "bargain";
/** Numbers a boon adds to. Those that are shares add up: two of 0.15 make 1.3 times. */
export interface Stats {
  power: number; area: number; haste: number; combo: number; prime: number; hp: number; pace: number; ult: number; big: number; crit: number; fury: number; gold: number; armour: number; steal: number; roll: number; rolls: number; regen: number; luck: number;
}
const NONE: Stats = { power: 0, area: 0, haste: 0, combo: 0, prime: 0, hp: 0, pace: 0, ult: 0, big: 0, crit: 0, fury: 0, gold: 0, armour: 0, steal: 0, roll: 0, rolls: 0, regen: 0, luck: 0 };
export interface Boon {
  id: string; name: string; say: string; rarity: Rarity;
  /** Only for someone with a spell of this, or born to it, and for some only with this very spell. */
  of?: ElementId;
  spell?: SpellId;
  /** An upgrade of that spell, and what it adds to. */
  gain?: Gain;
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
  common("chain", "Chain Reaction", "Detonations do 22% more damage", { combo: 0.22 }),
  common("tinder", "Dry Tinder", "Everything you have primes 25% faster", { prime: 0.25 }),
  common("hide", "Thick Hide", "60 more health", { hp: 60 }),
  common("feet", "Light Feet", "Run 9% faster", { pace: 0.09 }),
  common("inner", "Inner Fire", "Your ultimate charges 25% faster", { ult: 0.25 }),
  common("slayer", "Giant Slayer", "30% more damage to the large and to bosses", { big: 0.3 }),
  common("leech", "Blood Price", "Each kill heals 1 more", { steal: 1 }),

  rares("keen", "Keen Edge", "One blow in ten does two and a half times as much", { crit: 0.1 }),
  rares("rage", "Short Temper", "Fury builds 40% faster", { fury: 0.4 }),
  rares("greed", "Sticky Fingers", "40% more gold", { gold: 0.4 }),
  rares("plate", "Second Skin", "Take 15% less harm", { armour: 0.15 }),
  rare("second", "Second Wind", "One more roll before you must rest", { rolls: 1 }),
  rares("legs", "Long Legs", "Run 14% faster", { pace: 0.14 }),
  rare("fleet", "Fleet", "Run half as fast again for three seconds after a roll"),
  rare("runner", "Running Battle", "Casting and spraying no longer slow you"),
  rare("chase", "The Chase", "Each kill makes you 1% faster for a while, up to 35%"),
  rare("mind", "Clear Mind", "A perfect dodge makes every spell ready"),
  rare("outnumbered", "Outnumbered", "2% more damage for each enemy close to you, up to 50%"),
  rare("last", "Last Stand", "Below 40% health: 50% more damage, a third less harm"),
  rare("mercy", "No Mercy", "Small enemies under a third of their health die at once"),
  rare("bowling", "Bowling", "Enemies you throw knock down whoever they hit"),
  rare("volatile", "Volatile Dead", "One in eight you kill explodes"),
  rare("ward", "Spellward", "Each spell you cast puts up a shield of 14"),
  rare("aftermath", "Aftermath", "Every twelfth combo ends in a great blast"),
  epic("echo", "Echo", "Every second spell you cast lands again a moment later, at six tenths strength"),
  epic("stubborn", "Stubborn Stain", "A third of the time a combo leaves its prime in place"),
  epic("undying", "Undying", "Once a battle, a blow that would kill you leaves you with half your health"),
  epic("tempo", "Perfect Tempo", "Every combo takes a little off your waits"),
  epic("quicksilver", "Quicksilver", "Run 20% faster, and one more roll before you must rest", { pace: 0.2, rolls: 1 }),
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
  relic("sandals", "Winged Sandals", "Run a quarter faster", 210, { pace: 0.25 }),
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
/** Boons that change one spell are of no use without it. */
const NEEDS: Record<string, SpellId> = {
  aftershock: "earth.first", boulders: "earth.held", twinwave: "earth.second", quicksand: "earth.second", faultline: "earth.first",
  dragon: "fire.held", trident: "fire.second", walker: "fire.first", seed: "fire.second",
  trijet: "water.held", undertow: "water.second", oasis: "water.first", coldsnap: "water.held", monsoon: "water.first",
  forked: "lightning.held", triple: "lightning.first", binary: "lightning.second", conduit: "lightning.held",
  turnback: "air.held", vacuum: "air.first", downburst: "air.second", twins: "air.first",
  reaper: "steel.held", quake: "steel.first", bull: "steel.second", sharp: "steel.held", bounding: "steel.first",
  prism: "light.held", verdict: "light.first", procession: "light.second", pyre: "light.second",
  hungry: "shadow.held", mass: "shadow.first",
};
for (const b of BOONS) b.spell = NEEDS[b.id];

/** What each step of an upgrade is worth, how many there are, and how it is put. */
export const GAINS: Record<Gain, { by: number; most: number; name: string; say: string }> = {
  power: { by: 0.32, most: 6, name: "Stronger", say: "32% more damage" },
  area: { by: 0.17, most: 5, name: "Wider", say: "Covers 17% more ground" },
  prime: { by: 0.45, most: 4, name: "Quicker to prime", say: "Primes 45% faster" },
  burst: { by: 0.4, most: 5, name: "Bigger bangs", say: "What it detonates does 40% more damage" },
  quick: { by: 0.2, most: 4, name: "Sooner", say: "Returns 20% sooner" },
  far: { by: 0.2, most: 4, name: "Further", say: "Carries you 20% further" },
};
export const UPGRADES: Boon[] = SPELLS.flatMap((s) => gains(s).map((gain): Boon => ({ id: `${s.id}+${gain}`, name: s.name, say: GAINS[gain].say, rarity: "common", most: GAINS[gain].most, of: s.of, spell: s.id, gain })));
/** Where every spell begins: small. What a hero was born to does a quarter more, and primes a quarter faster. */
const START = { damage: 0.6, area: 0.78, burst: 0.7 }, KIN = 1.25;
const BOON = new Map([...BOONS, ...UPGRADES].map((b) => [b.id, b])), RELIC = new Map(RELICS.map((r) => [r.id, r]));
export const boonOf = (id: string) => BOON.get(id);
export const relicOf = (id: string) => RELIC.get(id);

const MIGHT: Record<ElementId, string> = { earth: "e-might", fire: "f-might", water: "w-might", lightning: "l-might", air: "a-might", steel: "s-might", light: "o-might", shadow: "m-might" };

export class Build {
  /** Ids of boons and relics, in the order they were found; a boon held twice is there twice. */
  held: string[] = [];
  relics: string[] = [];
  /** What is in the left button, the right button and E. */
  spells: (SpellId | null)[] = [];
  readonly stat: Stats = { ...NONE };
  private count = new Map<string, number>();

  /** `own` is the element its hero was born to. */
  constructor(public own: ElementId) { this.clear(own); }

  clear(own = this.own): void {
    this.own = own;
    this.held = [];
    this.relics = [];
    this.spells = [heldOf(own), null, null];
    this.recount();
  }
  set(held: string[], relics: string[], spells: unknown[] = this.spells): void {
    this.held = held.filter((id) => BOON.has(id)).slice(0, 120);
    this.relics = relics.filter((id) => RELIC.has(id)).slice(0, 30);
    const ids = Array.from({ length: PLACES }, (_, i) => (isSpell(spells[i]) && spells.indexOf(spells[i]) === i ? spells[i] : null));
    this.spells = ids.some(Boolean) ? ids : [heldOf(this.own), null, null];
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
  /** Put a spell somewhere. What was there moves over while there is room; after that it is gone, and leaves its upgrades to the new one. */
  place(id: SpellId, at: number): void {
    const was = this.spells[at], free = this.spells.indexOf(null), can = gains(spellOf(id)!);
    if (at < 0 || at >= PLACES || this.spells.includes(id)) return;
    if (was && free >= 0) this.spells[free] = was;
    else if (was) this.held = this.held.map((b) => { const o = BOON.get(b); return o?.gain && o.spell === was ? `${id}+${can.includes(o.gain) ? o.gain : "power"}` : b; });
    this.spells[at] = id;
    this.recount();
  }
  /** Whether it may go there: one spell that needs no waiting for has to be left. */
  may(id: SpellId, at: number): boolean {
    if (this.spells.includes(null) || spellOf(id)?.kind === "held") return true;
    return this.spells.some((s, i) => i !== at && spellOf(s)?.kind === "held");
  }
  get elements(): ElementId[] { return elementsOf(this.own, this.spells); }
  /** Whether a boon would do anything. */
  suits(b: Boon): boolean { return (!b.of || this.elements.includes(b.of)) && (!b.spell || this.spells.includes(b.spell)) && this.n(b.id) < b.most; }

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
  private up(id: string, gain: Gain): number { return this.n(`${id}+${gain}`) * GAINS[gain].by; }

  /** How wide and how hard a skill of an element is. */
  skill(e: ElementId, kind: Kind | "ult"): { area: number; damage: number } {
    const { stat } = this, more = (1 + stat.power) * (1 + 0.25 * this.n(MIGHT[e]));
    if (kind === "ult") return { area: 1 + stat.area, damage: more * (this.has("encore") ? 1.5 : 1) };
    const id = `${e}.${kind}`;
    return { area: START.area * (1 + stat.area + this.up(id, "area")), damage: START.damage * more * (1 + this.up(id, "power")) * (e === this.own ? KIN : 1) };
  }
  /** How many times faster a spell primes than it does at first, and how many times harder what it detonates hits. */
  rate(id: string): number { return (1 + this.stat.prime + this.up(id, "prime")) * (id.startsWith(this.own) ? KIN : 1); }
  burst(id: string): number { return START.burst * (1 + this.up(id, "burst")) * (id.startsWith(this.own) ? KIN : 1); }
  /** How many times further than at first a spell carries its hero. */
  far(id: string): number { return 1 + this.up(id, "far"); }
  /** What a wait is divided by. */
  haste(id: string): number { return 1 + this.stat.haste + this.up(id, "quick"); }

  /** Three things to choose from: any boon, something rare, or upgrades of the spells they have. */
  static offer(rand: () => number, build: Build, n = 3, kind: "any" | "rare" | "up" = "any"): Boon[] {
    if (kind === "up") return build.sharpen(rand, n);
    const out: Boon[] = [], open = BOONS.filter((b) => b.rarity !== "bargain" && build.suits(b)), luck = build.stat.luck;
    for (let i = 0; i < n; i++) {
      const roll = rand(), rarity: Rarity = kind === "rare" ? (roll < 0.3 ? "epic" : "rare") : roll < 0.07 + luck * 0.09 ? "epic" : roll < 0.42 + luck * 0.2 ? "rare" : "common";
      // At least one of the three is about their own spells, while there are any left.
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
  /** Upgrades: a different spell each, then a different use each, as far as they go. */
  private sharpen(rand: () => number, n: number): Boon[] {
    const out: Boon[] = [], open = UPGRADES.filter((b) => this.suits(b));
    while (out.length < n && open.length) {
      const cost = (b: Boon) => out.filter((o) => o.spell === b.spell).length * 2 + out.filter((o) => o.gain === b.gain).length * 3 + rand();
      const best = open.reduce((a, b) => (cost(b) < cost(a) ? b : a));
      out.push(best);
      open.splice(open.indexOf(best), 1);
    }
    return out;
  }
  static offerRelics(rand: () => number, build: Build, n = 3): Relic[] {
    const left = RELICS.filter((r) => !build.relic(r.id)), out: Relic[] = [];
    while (out.length < n && left.length) out.push(left.splice(Math.floor(rand() * left.length), 1)[0]);
    return out;
  }
}
