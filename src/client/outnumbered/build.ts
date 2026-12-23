// What a hero has picked up on the way: small upgrades, boons that change how they fight, things to put into their
// weapon, chains that set off spells, and relics, which change the rules.

import { armOf, type Arm, type Shape } from "./armoury";
import { BOOK, type Prime, type Row } from "./book";
import { chainOf, percent, oddsOf, restOf, whenText, whatOf, WHATS, type Chain, type When } from "./chains";
import { ELEMENTS, ELEMENT_NAMES, HEROES, type ElementId, type HeroId } from "./heroes";
import { gains, isMove, isPrimary, LEAVES, leaves, spellOf, SPELLS, type Gain, type Spell, type SpellId } from "./spells";

export type Rarity = "common" | "rare" | "epic" | "bargain" | "chain" | "infusion";
/** Numbers a boon adds to. Those that are shares add up: two of 0.15 make 1.3 times. */
export interface Stats {
  power: number; area: number; haste: number; combo: number; prime: number; hp: number; pace: number; ult: number; big: number; crit: number; fury: number; gold: number; armour: number; steal: number; roll: number; rolls: number; regen: number; luck: number;
  /** How much likelier chains are to go off, how much bigger what they cast is, and how much more the primary's blows count towards them. */
  proc: number; cast: number; coef: number;
}
const NONE: Stats = { power: 0, area: 0, haste: 0, combo: 0, prime: 0, hp: 0, pace: 0, ult: 0, big: 0, crit: 0, fury: 0, gold: 0, armour: 0, steal: 0, roll: 0, rolls: 0, regen: 0, luck: 0, proc: 0, cast: 0, coef: 0 };
export interface Boon {
  id: string; name: string; say: string; rarity: Rarity;
  /** Only for someone who deals this. */
  of?: ElementId;
  /** Only for someone who casts this spell, themselves or by a chain. */
  spell?: SpellId;
  /** Changes the primary: any at all, any weapon, or one of a shape. */
  fit?: Shape | "weapon" | "any";
  /** An upgrade of that spell, and what it adds to. */
  gain?: Gain;
  /** What it puts into a weapon, or sets off. */
  infuse?: ElementId; chain?: Chain;
  /** How many can be held. */
  most: number;
  stats?: Partial<Stats>;
}
type Make = (id: string, name: string, say: string, stats?: Partial<Stats>) => Boon;
const boon = (rarity: Rarity, most: number, more: Partial<Boon> = {}): Make => (id, name, say, stats) => ({ id, name, say, rarity, most, stats, ...more });
const common = boon("common", 5), rare = boon("rare", 1), rares = boon("rare", 3), epic = boon("epic", 1), bargain = boon("bargain", 9);
/** Boons that change one spell are of no use without it. */
const on = (spell: SpellId) => ({ rare: boon("rare", 1, { spell }), epic: boon("epic", 1, { spell }) });
const fit = (f: NonNullable<Boon["fit"]>) => ({ rare: boon("rare", 1, { fit: f }), rares: boon("rare", 2, { fit: f }), epic: boon("epic", 1, { fit: f }) });
const any = fit("any"), thrown = fit("throw"), slash = fit("slash"), slam = fit("slam");
const might = (of: ElementId) => boon("common", 3, { of });

export const BOONS: Boon[] = [
  common("might", "Heavy Hand", "12% more damage", { power: 0.12 }),
  common("reach", "Long Reach", "Everything covers 10% more ground", { area: 0.1 }),
  common("haste", "Quick Hands", "Attack 9% faster, and get about sooner", { haste: 0.09 }),
  common("odds", "Lucky Streak", "Your chains are 14% likelier to go off", { proc: 0.14 }),
  common("cast", "Wider Ripples", "What your chains cast does 15% more", { cast: 0.15 }),
  common("chain", "Short Fuse", "Combos do 20% more damage", { combo: 0.2 }),
  common("tinder", "Dry Tinder", "Everything you have primes 25% faster", { prime: 0.25 }),
  common("hide", "Thick Hide", "55 more health", { hp: 55 }),
  common("feet", "Light Feet", "Run 8% faster", { pace: 0.08 }),
  common("inner", "Inner Fire", "Your ultimate charges 25% faster", { ult: 0.25 }),
  common("slayer", "Giant Slayer", "25% more damage to the large and to bosses", { big: 0.25 }),
  common("leech", "Blood Price", "Each kill heals 1 more", { steal: 1 }),

  rares("keen", "Keen Edge", "One blow in ten lands keenly, for two and a half times as much", { crit: 0.1 }),
  rares("rage", "Short Temper", "Fury builds 40% faster", { fury: 0.4 }),
  rares("greed", "Sticky Fingers", "40% more gold", { gold: 0.4 }),
  rares("plate", "Second Skin", "Take 15% less harm", { armour: 0.15 }),
  rare("second", "Second Wind", "One more roll before you must rest", { rolls: 1 }),
  rares("legs", "Long Legs", "Run 14% faster", { pace: 0.14 }),
  rare("fleet", "Fleet", "Run half as fast again for three seconds after a roll"),
  rare("runner", "Running Battle", "Attacking no longer slows you"),
  rare("chase", "The Chase", "Each kill makes you 1% faster for a while, up to 35%"),
  rare("mind", "Clear Mind", "A perfect dodge makes your way about ready, and your chains twice as likely for three seconds"),
  rare("outnumbered", "Outnumbered", "2% more damage for each enemy close to you, up to 50%"),
  rare("last", "Last Stand", "Below 40% health: 50% more damage, a third less harm"),
  rare("mercy", "No Mercy", "Small enemies under a third of their health die at once"),
  rare("bowling", "Bowling", "Enemies you throw knock down whoever they hit"),
  rare("volatile", "Volatile Dead", "One in eight you kill explodes"),
  rare("ward", "Spellward", "Each chain that goes off adds 3 to your shield, up to 60"),
  rare("aftermath", "Aftermath", "Every twelfth combo ends in a great blast"),
  epic("echo", "Double Tap", "One in four spells your chains cast is cast twice"),
  epic("domino", "Domino", "Each spell in a chain hits a quarter harder than the one before it, up to three times as hard"),
  epic("stubborn", "Stubborn Stain", "A third of the time a combo leaves its prime in place"),
  epic("undying", "Undying", "Once a battle, a blow that would kill you leaves you with half your health"),
  epic("quicksilver", "Quicksilver", "Run 20% faster, and one more roll before you must rest", { pace: 0.2, rolls: 1 }),
  epic("encore", "Encore", "Your ultimate is half as strong again, and starts each battle half charged"),

  // Never offered: these come of bargains at shrines.
  bargain("scar", "Scar", "35 less health", { hp: -35 }),
  bargain("oath", "Reckless Oath", "35% more damage. Take a quarter more harm", { power: 0.35, armour: -0.25 }),
  bargain("hurry", "Borrowed Time", "Attack 30% faster. 60 less health", { haste: 0.3, hp: -60 }),
  bargain("sprawl", "Sprawl", "Everything covers 35% more ground, and does 10% less", { area: 0.35, power: -0.1 }),

  // What an element does, whatever casts it.
  might("earth")("e-might", "Bedrock", "Earth does 25% more"),
  might("fire")("f-might", "Kindling", "Fire does 25% more"),
  might("water")("w-might", "Deep Well", "Water does 25% more"),
  might("lightning")("l-might", "High Voltage", "Lightning does 25% more"),
  might("air")("a-might", "Following Wind", "Air does 25% more"),
  might("steel")("s-might", "Whetstone", "Steel does 25% more"),
  might("light")("o-might", "Candlelight", "Light does 25% more"),
  might("shadow")("m-might", "Long Night", "Shadow does 25% more"),

  // Any primary.
  any.rares("p-heavy", "Follow Through", "Your primary is 40% likelier to set off chains", { coef: 0.4 }),
  any.rare("p-open", "First Blood", "Your primary does more than twice as much to whoever is unhurt"),
  any.rare("p-prey", "Finish Them", "Your primary does 60% more to whoever has something on them"),
  any.epic("p-frenzy", "Frenzy", "Your primary is 60% faster, and each blow a sixth weaker"),
  any.epic("p-crescendo", "Crescendo", "Enough blows from your primary set off every chain you have, all at once"),

  // Weapons, by shape.
  thrown.rares("p-more", "Handful", "Two more with every throw"),
  thrown.rares("p-rico", "Ricochet", "Each leaps on to three more after its last"),
  thrown.rare("p-burst", "Burst Tips", "Every hit bursts and takes in whoever is near"),
  thrown.rare("p-back", "Homesick", "Whatever you throw comes back, through all of them again"),
  thrown.rare("p-seek", "Eyes of Its Own", "Whatever you throw turns towards somebody"),
  thrown.rare("p-split", "Splinters", "Each breaks into three more at its first hit"),
  thrown.rare("p-giant", "One Big One", "Every sixth throw is five times the size, and nothing stops it"),
  thrown.rares("p-through", "Clean Through", "Goes through four more, and hits harder after each"),
  thrown.epic("p-ring", "Pinwheel", "Every seventh throw goes out all around you"),
  slash.rare("p-wave", "Crescent", "Every swing sends a blade of wind on ahead"),
  slash.rare("p-spin", "Wide Swing", "Every third swing goes all the way round, and hits harder"),
  slash.rares("p-long", "Long Blade", "Reaches a third further"),
  slash.rare("p-twice", "Afterimage", "Every swing lands again a moment later, half as hard"),
  slash.rare("p-parry", "Return to Sender", "Your swings turn arrows and bolts back"),
  slash.rare("p-red", "Red Harvest", "Heal a little for everyone each swing hits"),
  slash.epic("p-thousand", "Thousand Cuts", "Whoever you hit is cut three more times where they stand"),
  slam.rare("p-after", "Aftershock", "The ground shakes again, half as wide again"),
  slam.rare("p-line", "Fault Line", "Each blow runs on: two more go up beyond it"),
  slam.rares("p-wide", "Broad Side", "Takes in a third more ground"),
  slam.rare("p-pull", "Sinkhole", "Draws everyone near in, then hits them"),
  slam.rare("p-spikes", "Teeth", "Leaves a ring of stone teeth that keep biting"),
  slam.epic("p-meteor", "From on High", "Every fourth blow lands three times as hard and twice as wide"),

  // Primaries that pour.
  on("earth.held").rare("scatter", "Scattershot", "Sprays three times as wide, with twice the stones"),
  on("earth.held").rare("boulders", "Boulder Spray", "Every tenth stone is a boulder that bursts"),
  on("earth.held").rare("skip", "Skipping Stones", "Every stone skips on to somebody else"),
  on("earth.held").epic("gravel", "Gravel Storm", "Stones fly out behind you and to both sides as well"),
  on("fire.held").rare("dragon", "Dragon's Breath", "Reaches 45% further and burns hotter"),
  on("fire.held").rare("wall", "Wall of Flame", "Two and a half times as wide"),
  on("fire.held").rare("backdraft", "Backdraft", "A second jet goes out behind you"),
  on("fire.held").epic("blue", "Blue Flame", "Twice the harm to whoever is already Aflame"),
  on("water.held").rare("trijet", "Fire Hose", "Three jets"),
  on("water.held").rare("coldsnap", "Cold Snap", "Freezes whoever it holds for long"),
  on("water.held").rare("pressure", "Cutting Jet", "Does 80% more, and shoves half as hard again"),
  on("water.held").epic("sprinkler", "Sprinkler", "Three more jets go round and round you"),
  on("lightning.held").rare("forked", "Forked Tongue", "Leaps to six more"),
  on("lightning.held").rare("overload", "Overload", "Every second of it brings a bolt down on whoever is nearest"),
  on("lightning.held").rare("halo", "Live Wire", "It leaps from you to everyone close by, whichever way you look"),
  on("lightning.held").epic("conduit", "Conduit", "Whoever it kills passes the charge to all around"),
  on("air.held").rare("turnback", "Return to Sender", "Turns arrows and bolts back"),
  on("air.held").rare("gale", "Broad Gale", "Twice as wide, and blows a third harder"),
  on("air.held").rare("razor", "Razor Wind", "Twice the harm to whoever is in the air"),
  on("air.held").epic("cyclone", "Cyclone", "Blows out of your back as well, and throws them half as high again"),
  on("light.held").rare("prism", "Prism", "Splits in three"),
  on("light.held").rare("glassy", "Burning Glass", "Grows stronger the longer you hold it, up to twice"),
  on("light.held").rare("wide", "High Noon", "Twice as thick"),
  on("light.held").epic("lighthouse", "Lighthouse", "Two more beams sweep round you"),
  on("shadow.held").rare("hungry", "Hungry", "Drinks from four more, and heals more"),
  on("shadow.held").rare("burst", "Overripe", "Whoever dies on a string bursts"),
  on("shadow.held").rare("spread", "Many Mouths", "Strings go out all around you, half as far again"),
  on("shadow.held").epic("feast", "Feast", "Each kill on a string makes it stronger for a while, up to twice"),

  // Spells, however they are cast.
  on("earth.first").rare("aftershock", "Aftershock", "Stomp shakes the ground again, half as wide again"),
  on("earth.first").epic("faultline", "Fault Line", "Stomp runs on: two more heave up beyond it"),
  on("earth.second").rare("twinwave", "Two Tides of Mud", "Mud Wave rolls both ways"),
  on("earth.second").rare("quicksand", "Quicksand", "The Grounded slowly sink, and are gone at a third of their health"),
  on("fire.first").rare("walker", "Walking Fire", "Flame Pillar follows your pointer"),
  on("fire.second").rare("trident", "Three of a Kind", "Fireball flies as three"),
  on("fire.second").epic("seed", "Seed of Flame", "Fireball leaves a Flame Pillar where it bursts"),
  on("water.first").rare("oasis", "Oasis", "Your Rainstorm heals heroes under it"),
  on("water.first").epic("monsoon", "Monsoon", "Rainstorm is far wider and follows you"),
  on("water.second").rare("undertow", "Undertow", "Tidal Wave comes back"),
  on("lightning.first").rare("triple", "Three Strikes", "Thunderbolt strikes three times"),
  on("lightning.second").rare("binary", "Binary Stars", "Ball Lightning comes in pairs"),
  on("air.first").rare("vacuum", "Vacuum", "Whirlwind draws in from half as far again"),
  on("air.first").epic("twins", "Heavenly Twins", "Whirlwinds come in pairs"),
  on("air.second").rare("downburst", "Downburst", "Lift takes more ground, and they land twice as hard"),
  on("steel.first").rare("quake", "Hard Landing", "Throws up everyone around where it lands, half as wide again"),
  on("steel.second").rare("bull", "Unstoppable", "Bull Rush goes half as far again, and ends in a blast"),
  on("light.first").rare("verdict", "Unanimous", "Judgement falls on three more places"),
  on("light.second").rare("pyre", "Holy Fire", "Sanctuary burns the enemies in it"),
  on("shadow.first").rare("mass", "Mass Grave", "Grave Hands open in two more places"),
  boon("rare", 1, { of: "fire" })("cinders", "Hot Footed", "Your roll leaves a trail of flame"),
  boon("rare", 1, { of: "lightning" })("static", "Static", "Your roll ends in a burst of sparks"),
  boon("rare", 1, { of: "air" })("tailwind", "Tailwind", "Run 12% faster, and roll again sooner", { pace: 0.12, roll: 0.35 }),
  boon("epic", 1, { of: "light" })("martyr", "Overflowing", "Healing that is not needed becomes a shield, up to 80"),
  boon("rare", 1, { of: "shadow" })("plague", "Plague", "When the Cursed die, the curse goes to three more"),
];
/** Those only one hero has a use for. */
const ONLY: Record<string, HeroId> = { restless: "morrow", parting: "morrow", bounding: "brakka" };
BOONS.push(rare("restless", "Restless", "Twice as many of the slain rise"), epic("parting", "Parting Gift", "Shades explode when their time is up"), rare("bounding", "Bounding", "Leap is ready again if it kills five"));

/** What each does once it is in a weapon. */
const INTO: Partial<Record<ElementId, string>> = {
  earth: "Cakes them in mud: Grounded, and slow", fire: "Sets them Aflame: they burn, and run about", water: "Leaves them Wet, slow, and ready for lightning", lightning: "Leaves them Charged: they twitch and stop",
  air: "Throws them Airborne, where anything hits harder", light: "Leaves them Judged: they take half as much again", shadow: "Leaves them Cursed: they wither, and hit softly",
};
export const INFUSIONS: Boon[] = ELEMENTS.filter((e) => e !== "steel").map((e): Boon => ({ id: `infuse.${e}`, name: `${ELEMENT_NAMES[e]} infusion`, say: `Your weapon deals ${ELEMENT_NAMES[e]}. ${INTO[e]}`, rarity: "infusion", most: 1, infuse: e }));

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
  relic("glasshour", "Hourglass", "Attack 20% faster, and get about sooner", 230, { haste: 0.2 }),
  relic("dice", "Loaded Dice", "Better things turn up more often", 170, { luck: 1 }),
  relic("lens", "Burning Lens", "Everything covers a quarter more ground", 230, { area: 0.25 }),
  relic("tooth", "Ogre's Tooth", "Half as much damage again to the large and to bosses", 220, { big: 0.5 }),
  relic("shard", "Cracked Prism", "One kill in ten leaves something on everyone near", 230),
  relic("bell", "Silver Bell", "Every tenth kill sends a shock ring out from you", 210),
  relic("clover", "Four-Leaf Clover", "Every chain gets a second try when the first comes to nothing", 280),
  relic("fork", "Tuning Fork", "What your chains cast is a third wider and does a fifth more", 260),
  relic("bead", "Prayer Beads", "Every fourth chain that goes off heals 4 and adds to your shield", 200),
  relic("salve", "Healer's Salve", "Start each battle 90 stronger, with a shield", 160),
];

/** What each step of an upgrade is worth, how many there are, and how it is put. */
export const GAINS: Record<Gain, { by: number; most: number; name: string; say: string }> = {
  power: { by: 0.22, most: 8, name: "Stronger", say: "22% more damage" },
  area: { by: 0.14, most: 5, name: "Wider", say: "Covers 14% more ground" },
  prime: { by: 0.4, most: 4, name: "Quicker to prime", say: "Primes 40% faster" },
  burst: { by: 0.35, most: 5, name: "Bigger bangs", say: "What it detonates does 35% more damage" },
  quick: { by: 0.13, most: 5, name: "Faster", say: "13% faster" },
  far: { by: 0.2, most: 4, name: "Further", say: "Carries you 20% further" },
  luck: { by: 0.25, most: 4, name: "Likelier", say: "Chains cast it 25% more often" },
};
export const UPGRADES: Boon[] = SPELLS.flatMap((s) => gains(s).map((gain): Boon => ({ id: `${s.id}+${gain}`, name: whatOf(s.id)?.name ?? s.name, say: gain === "quick" && s.kind !== "held" ? "Returns 13% sooner" : GAINS[gain].say, rarity: "common", most: GAINS[gain].most, spell: s.id, gain })));
/** Where everything begins: small. */
const START = { damage: 0.78, area: 0.85, burst: 0.75 }, MOVE = { damage: 0.7, area: 0.8 }, CAST = { damage: 0.6, area: 0.7 };
/** How much harder a chain's spell hits for each time it has been taken again. */
const AGAIN = 0.25;
const BOON = new Map([...BOONS, ...UPGRADES, ...INFUSIONS].map((b) => [b.id, b])), RELIC = new Map(RELICS.map((r) => [r.id, r]));
export const relicOf = (id: string) => RELIC.get(id);
const chained = new Map<string, Boon | undefined>();
/** A chain, put as something to pick up. */
function boonOfChain(id: string): Boon | undefined {
  if (!id.includes(">")) return undefined;
  if (!chained.has(id)) {
    const c = chainOf(id);
    if (chained.size > 3000) chained.clear();
    chained.set(id, c ? { id, name: c.what.name, say: `${whenText(c.when)}: ${percent(c.chance)} to cast ${c.what.name} there`, rarity: "chain", most: 4, chain: c } : undefined);
  }
  return chained.get(id);
}
export const boonOf = (id: string): Boon | undefined => BOON.get(id) ?? boonOfChain(id);

const MIGHT: Record<ElementId, string> = { earth: "e-might", fire: "f-might", water: "w-might", lightning: "l-might", air: "a-might", steel: "s-might", light: "o-might", shadow: "m-might" };
/** A chain as somebody has it: how often it was taken, how likely that makes it, and how long it rests. */
export interface Held { chain: Chain; n: number; odds: number; rest: number }
/** What small upgrades, and what great ones, there are to choose from. */
export type Offer = "up" | "great" | "chain";
const INFUSED = 2;

export class Build {
  /** Ids of all that was picked up but relics, in the order it was found; what is held twice is there twice. */
  held: string[] = [];
  relics: string[] = [];
  /** The primary, and the way to get about. */
  spells: SpellId[] = [];
  readonly stat: Stats = { ...NONE };
  /** The chains, each once. */
  chains: Held[] = [];
  /** What the primary strikes with: turn about, if it is more than one. */
  strikes: ElementId[] = [];
  /** By what sets them off. */
  private when = new Map<When, Held[]>();
  private count = new Map<string, number>();

  constructor(public hero: HeroId) { this.clear(hero); }
  /** What its hero was born to. */
  get own(): ElementId { return HEROES[this.hero].element; }

  clear(hero = this.hero, primary?: SpellId, move?: SpellId): void {
    this.hero = hero;
    this.held = [];
    this.relics = [];
    this.spells = [primary && HEROES[hero].skills.includes(primary) ? primary : HEROES[hero].skills[0], move && HEROES[hero].moves.includes(move) ? move : HEROES[hero].moves[0]];
    this.recount();
  }
  set(held: string[], relics: string[], spells: unknown[] = this.spells): void {
    this.held = held.filter((id) => typeof id === "string" && boonOf(id)).slice(0, 160);
    this.relics = relics.filter((id) => RELIC.has(id)).slice(0, 30);
    const { skills, moves } = HEROES[this.hero];
    this.spells = [isPrimary(spells[0]) ? spells[0] : skills[0], isMove(spells[1]) ? spells[1] : moves[0]];
    this.recount();
  }
  drop(id: string): void {
    const i = this.held.lastIndexOf(id);
    if (i >= 0) this.held.splice(i, 1);
    this.recount();
  }
  add(id: string): void {
    if (RELIC.has(id)) { if (!this.relics.includes(id)) this.relics.push(id); }
    else if (boonOf(id)) this.held.push(id);
    this.recount();
  }
  get primary(): SpellId { return this.spells[0]; }
  get move(): SpellId { return this.spells[1]; }
  get arm(): Arm | undefined { return armOf(this.primary); }
  private get infused(): number { return this.held.filter((id) => boonOf(id)?.infuse).length; }

  /** Everything they cast, themselves or by a chain, with what it is made of. */
  private get casts(): { spell: Spell; of: ElementId; own: boolean }[] {
    return [...this.strikes.map((of) => ({ spell: spellOf(this.primary)!, of, own: true })), { spell: spellOf(this.move)!, of: spellOf(this.move)!.of, own: true }, ...this.chains.map(({ chain }) => ({ spell: spellOf(chain.what.id)!, of: chain.what.id.split(".")[0] as ElementId, own: false }))];
  }
  /** All they can do harm with. */
  get deals(): ElementId[] { const all = this.casts.map((c) => c.of); return ELEMENTS.filter((e) => all.includes(e)); }
  /** Which combos they can set off all by themselves. */
  get reach(): [Row, ElementId][] {
    const all = this.casts, primes: { what: Prime; by: number }[] = [], out = new Map<string, [Row, ElementId]>();
    all.forEach(({ spell, of }, by) => {
      const what = spell.id.startsWith("arm.") ? LEAVES[of] : leaves(spell);
      if (what) primes.push({ what, by });
    });
    const add = (row: Row, e: ElementId) => { if (!BOOK[row][e].bad) out.set(`${row}.${e}`, [row, e]); };
    for (const p of primes) all.forEach(({ spell, of }, by) => {
      // Nothing sets off what it left itself, but for what is done anew each time the button is pressed.
      if (by === p.by) return;
      const strikes = spell.part !== "prime" || spell.id.startsWith("arm.");
      if (strikes || (p.what === "grounded" && of === "fire")) add(p.what, of);
      if (p.what === "wet" && of === "air" && strikes) all.forEach((c, i) => { if (i !== by && c.spell.part !== "prime") add("frozen", c.of); });
      if (p.what === "grounded" && of === "fire") all.forEach((c, i) => { if (i !== by && c.spell.part !== "prime") add("baked", c.of); });
    });
    for (const { spell } of all) if (spell.id === "water.first" || spell.id === "air.first") for (const c of all) if (c.spell !== spell) add(spell.id === "water.first" ? "storm" : "whirl", c.of);
    return [...out.values()];
  }
  /** Whether something would do anything for them. */
  suits(b: Boon): boolean {
    if (this.n(b.id) >= b.most || (ONLY[b.id] && ONLY[b.id] !== this.hero)) return false;
    if (b.of && !this.deals.includes(b.of)) return false;
    if (b.infuse) return !!this.arm && this.infused < INFUSED && !this.strikes.includes(b.infuse);
    if (b.fit) return b.fit === "any" ? b.id !== "p-crescendo" || this.chains.length > 1 : !!this.arm && (b.fit === "weapon" || this.arm.shape === b.fit) && !(b.id === "p-back" && this.arm.back) && !(b.id === "p-spin" && this.arm.half > 3) && !(b.id === "p-through" && this.arm.pierce > 50) && !(b.id === "p-seek" && this.arm.seek > 2);
    if (b.id === "bounding") return this.move === "steel.first";
    if (!b.spell) return true;
    const mine = this.spells.includes(b.spell), cast = this.chains.some((c) => c.chain.what.id === b.spell);
    return b.gain === "luck" ? cast : b.gain === "quick" || b.gain === "far" ? mine : mine || cast;
  }

  private recount(): void {
    Object.assign(this.stat, NONE);
    this.count.clear();
    for (const id of this.held) this.count.set(id, (this.count.get(id) ?? 0) + 1);
    for (const id of this.relics) this.count.set(`r-${id}`, 1);
    for (const o of [...this.held.map((id) => boonOf(id)!), ...this.relics.map((id) => RELIC.get(id)!)]) for (const [k, v] of Object.entries(o.stats ?? {}) as [keyof Stats, number][]) this.stat[k] += v;
    if (this.hero === "jin") this.stat.crit += 0.1;
    if (this.hero === "goro") this.stat.armour += 0.25;
    if (this.hero === "volta") this.stat.proc += 0.33;
    const into = this.held.map((id) => boonOf(id)!.infuse).filter((e): e is ElementId => !!e), native = this.arm?.of ?? spellOf(this.primary)!.of;
    this.strikes = !into.length ? [native] : native === "steel" ? into : [native, ...into];
    this.chains = [...new Set(this.held)].filter((id) => id.includes(">")).map((id) => {
      const chain = chainOf(id)!, n = this.n(id);
      return { chain, n, odds: oddsOf(chain, n, this.stat.proc + this.up(chain.what.id, "luck")), rest: restOf(chain, n) };
    });
    this.when.clear();
    for (const c of this.chains) this.when.set(c.chain.when, [...(this.when.get(c.chain.when) ?? []), c]);
  }
  /** The chains that something sets off. */
  on(when: When): readonly Held[] { return this.when.get(when) ?? NOTHING; }
  has(id: string): boolean { return this.count.has(id); }
  n(id: string): number { return this.count.get(id) ?? 0; }
  relic(id: string): boolean { return this.count.has(`r-${id}`); }
  private up(id: string, gain: Gain): number { return this.n(`${id}+${gain}`) * GAINS[gain].by; }
  private more(e: ElementId): number { return (1 + this.stat.power) * (1 + 0.25 * this.n(MIGHT[e])); }

  /** How wide and how hard the primary is. */
  strike(e: ElementId = this.strikes[0]): { area: number; damage: number } {
    const id = this.primary;
    return { area: START.area * (1 + this.stat.area + this.up(id, "area")), damage: START.damage * this.more(e) * (1 + this.up(id, "power")) };
  }
  /** How many times faster than at first the primary is. */
  get speed(): number { return (1 + this.stat.haste + this.up(this.primary, "quick")) * (this.has("p-frenzy") ? 1.6 : 1); }
  /** The same for what carries them, and for the ultimate. */
  get moving(): { area: number; damage: number } {
    const id = this.move;
    return { area: MOVE.area * (1 + this.stat.area + this.up(id, "area")), damage: MOVE.damage * this.more(spellOf(id)!.of) * (1 + this.up(id, "power")) };
  }
  get ult(): { area: number; damage: number } { return { area: 1 + this.stat.area, damage: this.more(this.own) * (this.has("encore") ? 1.5 : 1) }; }
  /** What a chain casts, so many spells into it. */
  cast(id: SpellId, n: number, deep = 0): { area: number; damage: number } {
    const fork = this.relic("fork");
    return {
      area: CAST.area * (1 + this.stat.area + this.up(id, "area")) * (fork ? 1.33 : 1),
      damage: CAST.damage * this.more(spellOf(id)!.of) * (1 + this.stat.cast + this.up(id, "power")) * (1 + AGAIN * (n - 1)) * (fork ? 1.2 : 1) * (this.has("domino") ? Math.min(3, 1.25 ** deep) : 1),
    };
  }
  /** How many times faster a spell primes than it does at first, and how many times harder what it detonates hits. */
  rate(id: string): number { return 1 + this.stat.prime + this.up(id, "prime"); }
  burst(id: string): number { return START.burst * (1 + this.up(id, "burst")); }
  /** How many times further than at first a spell carries its hero. */
  far(id: string): number { return 1 + this.up(id, "far"); }
  /** What a wait is divided by. */
  haste(id: string): number { return 1 + this.stat.haste + this.up(id, "quick"); }

  // ---- what they are offered ----

  static offer(rand: () => number, build: Build, n = 3, kind: Offer = "up"): Boon[] { return kind === "up" ? build.small(rand, n) : kind === "chain" ? build.links(rand, n) : build.great(rand, n); }

  /** Something small: upgrades of what they cast, the primary first, and plain boons. */
  private small(rand: () => number, n: number): Boon[] {
    const out: Boon[] = [], luck = this.stat.luck, open = [...UPGRADES, ...BOONS.filter((b) => b.rarity === "common" || SIMPLE.has(b.id))].filter((b) => this.suits(b));
    const heavy = (b: Boon): number => {
      if (out.some((o) => o === b || (o.spell && o.spell === b.spell && b.spell !== this.primary) || (o.gain && o.gain === b.gain))) return 0;
      if (b.spell === this.primary) return out.some((o) => o.spell === b.spell) ? 0.5 : 5;
      if (b.id === "odds" || b.id === "cast") return this.chains.length ? 1.2 : 0;
      if (b.of) return 0.5;
      return b.spell ? (b.spell === this.move ? 0.8 : 1.2 / Math.max(1, this.chains.length * 0.6)) : b.rarity === "rare" ? 0.28 + luck * 0.3 : 0.62;
    };
    while (out.length < n) {
      const b = drawn(rand, open, heavy);
      if (!b) break;
      out.push(b);
    }
    return out;
  }

  /** Something great: a chain, something that changes the primary, something to put into a weapon. */
  private great(rand: () => number, n: number): Boon[] {
    const out: Boon[] = [], infusions = INFUSIONS.filter((b) => this.suits(b)), plain = !!this.arm && this.strikes[0] === "steel";
    const put = (b: Boon | undefined) => { if (b && !out.includes(b)) out.push(b); return !!b; };
    // A bare weapon wants something in it before anything else.
    if (plain && !this.held.some((id) => { const b = boonOf(id); return b?.chain || b?.fit; })) { while (out.length < n && put(drawn(rand, infusions, (b) => (out.includes(b) ? 0 : 1)))); return out; }
    const shapes = BOONS.filter((b) => b.rarity !== "common" && (b.fit || b.spell === this.primary) && this.suits(b)), rests = BOONS.filter((b) => b.rarity !== "common" && b.rarity !== "bargain" && !b.fit && b.spell !== this.primary && !SIMPLE.has(b.id) && this.suits(b)), luck = this.stat.luck;
    const heavy = (b: Boon) => (out.includes(b) ? 0 : b.rarity === "epic" ? 0.4 + luck * 0.5 : b.spell && !b.fit ? 1.6 : 1);
    const chain = () => put(this.someChain(rand, out)), shape = () => put(drawn(rand, shapes, heavy)), rest = () => put(drawn(rand, rests, heavy)), infuse = () => put(drawn(rand, infusions, (b) => (out.includes(b) ? 0 : 1)));
    chain();
    if (n > 1 && !shape()) chain();
    for (let i = 0; out.length < n && i < 40; i++) {
      if (plain && !out.some((b) => b.infuse)) { infuse(); continue; }
      const roll = rand();
      if (roll < 0.36) chain(); else if (roll < 0.62) shape(); else if (roll < 0.74) infuse(); else rest();
    }
    // In no order that says which is which.
    for (let i = out.length - 1; i > 0; i--) { const k = Math.floor(rand() * (i + 1)); [out[i], out[k]] = [out[k], out[i]]; }
    return out;
  }
  /** Nothing but chains. */
  private links(rand: () => number, n: number): Boon[] {
    const out: Boon[] = [];
    for (let i = 0; out.length < n && i < 30; i++) { const b = this.someChain(rand, out); if (b) out.push(b); }
    return out;
  }
  /** A chain that something they do can set off. */
  someChain(rand: () => number, not: readonly Boon[] = []): Boon | undefined {
    const again = this.chains.filter((c) => c.n < 4 && c.odds < 1);
    if (again.length && rand() < 0.14 + 0.03 * again.length) { const b = boonOf(again[Math.floor(rand() * again.length)].chain.id)!; if (!not.includes(b)) return b; }
    const { deals, reach } = this, often = this.casts.filter((c) => c.spell.id !== this.move).map((c) => c.of);
    // What is only dealt in passing, by the way they get about, sets little off.
    const whens: [When, number][] = deals.map((e) => [`deal.${e}`, ((this.strikes.includes(e) ? 5.4 : often.includes(e) ? 3.6 : 0.25) / Math.sqrt(deals.length)) / Math.max(1, this.on(`deal.${e}`).length)]);
    for (const [row, e] of reach) whens.push([`combo.${row}.${e}`, 3.6 / reach.length]);
    whens.push(["hit", 0.9], ["kill", 0.9], ["big", 0.6], ["roll", 0.55], ["dodge", 0.45], ["wound", 0.35], ["combo", reach.length ? 0.6 : 0], ["crit", this.stat.crit ? 1 : 0]);
    for (let i = 0; i < 12; i++) {
      const when = drawn(rand, whens, ([w, k]) => (not.some((b) => b.chain?.when === w) ? k * 0.15 : k))?.[0], of = when?.split(".") ?? [];
      // Most go on to something new; now and then one comes round to itself.
      const to = drawn(rand, WHATS, (w) => (not.some((b) => b.chain?.what === w) || this.n(`${when}>${w.id}`) ? 0 : (w.id.startsWith(`${of[of.length - 1]}.`) ? 0.3 : 1) * (this.chains.some((c) => c.chain.what === w) ? 0.35 : 1) * (w.weight > 1.7 ? 0.7 : 1)));
      const b = to && boonOf(`${when}>${to.id}`);
      if (b && !not.includes(b)) return b;
    }
    return undefined;
  }
  static offerRelics(rand: () => number, build: Build, n = 3): Relic[] {
    const left = RELICS.filter((r) => !build.relic(r.id) && (r.id !== "clover" && r.id !== "fork" && r.id !== "bead" || build.chains.length > 0)), out: Relic[] = [];
    while (out.length < n && left.length) out.push(left.splice(Math.floor(rand() * left.length), 1)[0]);
    return out;
  }
}
const NOTHING: readonly Held[] = [];
/** Rare ones that are nothing but numbers: they come along with the small upgrades. */
const SIMPLE = new Set(["keen", "rage", "greed", "plate", "second", "legs", "fleet", "runner", "chase"]);
/** One of a list, by weight. */
function drawn<T>(rand: () => number, list: readonly T[], heavy: (t: T) => number): T | undefined {
  const weights = list.map(heavy), all = weights.reduce((a, b) => a + b, 0);
  if (all <= 0) return undefined;
  let at = rand() * all;
  for (let i = 0; i < list.length; i++) if (weights[i] > 0 && (at -= weights[i]) <= 0) return list[i];
  return list[weights.findIndex((w) => w > 0)];
}
