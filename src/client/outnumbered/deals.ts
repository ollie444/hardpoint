// What waits where nobody fights: shrines, which want something for what they give, the market, and the camp.

import { BOONS, Build, boonOf, relicOf } from "./build";
import type { Fighter } from "./fighter";
import { ELEMENTS, ELEMENT_NAMES, type ElementId } from "./heroes";

/** Something a player has to choose. `from` are ids; the rest is made up as it is dealt. */
export type Pick = "boon" | "rare" | "relic" | "attune";
export interface Choice {
  name: string; say: string; can: boolean;
  /** A price in gold, for the market. */
  gold?: number;
  /** What it is, if it is a boon or a relic. */
  id?: string;
  /** Done with once taken, so that a market keeps its other goods. */
  sold?: boolean;
  /** Take it. What comes of it, in words, and what is then to be chosen. */
  take: () => { text: string; then?: Pick } | null;
}
export interface Shrine { name: string; say: string; art: "stone" | "well" | "smith" | "post" | "cards" | "giant" | "idol"; deals: (f: Fighter, rand: () => number) => Choice[] }

const one = <T,>(list: T[], rand: () => number): T | undefined => list[Math.floor(rand() * list.length)];
const deal = (name: string, say: string, take: Choice["take"], can = true): Choice => ({ name, say, can, take });
const pay = (f: Fighter, n: number) => { f.gold = Math.max(0, f.gold - n); };
const scar = (f: Fighter, n: number) => { for (let i = 0; i < n; i++) f.hero.build.add("scar"); f.hero.hp = Math.min(f.hero.hp, f.hero.most); };
const sturdy = (f: Fighter, n: number) => f.hero.most > n + 90;
const give = (f: Fighter, rand: () => number, kind: "any" | "rare" | "epic"): string => {
  const { build, attuned } = f.hero, got = kind === "epic" ? one(BOONS.filter((b) => b.rarity === "epic" && (!b.of || attuned.includes(b.of)) && build.n(b.id) < b.most), rand) : Build.offer(rand, build, attuned, 1, kind)[0];
  if (!got) return "Nothing happens.";
  build.add(got.id);
  return `${got.name}: ${got.say}.`;
};

export const SHRINES: Shrine[] = [
  { name: "The Warm Stone", say: "It has a bowl cut into the top. The bowl is not for water.", art: "stone", deals: (f, rand) => [
    deal("A little", "35 health, for good. In return a rare boon", () => (scar(f, 1), { text: "It takes no time at all.", then: "rare" }), sturdy(f, 35)),
    deal("A lot", "70 health, for good. In return a relic", () => (scar(f, 2), { text: "The bowl is full. Something at the bottom of it glints.", then: "relic" }), sturdy(f, 70)),
  ] },
  { name: "The King's Well", say: "People throw coins in. Now and then something is thrown back.", art: "well", deals: (f, rand) => [
    deal("Throw in 40 gold", "Half the time, a boon comes back", () => (pay(f, 40), { text: rand() < 0.5 ? give(f, rand, rand() < 0.4 ? "rare" : "any") : "A splash. Nothing else." }), f.gold >= 40),
    deal("Throw in 130 gold", "An epic boon comes back, always", () => (pay(f, 130), { text: give(f, rand, "epic") }), f.gold >= 130),
  ] },
  { name: "The Smith Who Never Left", say: "Dead some years, by the look of it. Still working.", art: "smith", deals: (f, rand) => {
    const commons = f.hero.build.held.filter((id) => boonOf(id)?.rarity === "common"), melt = one(commons, rand), copy = one(commons.filter((id) => f.hero.build.n(id) < boonOf(id)!.most), rand);
    return [
      deal("Melt one down", melt ? `${boonOf(melt)!.name} becomes something rare` : "You have nothing common to melt", () => (f.hero.build.drop(melt!), { text: give(f, rand, "rare") }), !!melt),
      deal("Make another", copy ? `A second ${boonOf(copy)!.name}` : "You have nothing the smith can copy", () => (f.hero.build.add(copy!), { text: `${boonOf(copy!)!.name}, still hot.` }), !!copy),
    ];
  } },
  { name: "The Signpost", say: "None of the arms point anywhere you have heard of.", art: "post", deals: (f, rand) => {
    const e = one(ELEMENTS.filter((x) => !f.hero.attuned.includes(x)), rand);
    return [
      deal(e ? `Follow ${ELEMENT_NAMES[e]}` : "Follow it", e ? `Learn ${ELEMENT_NAMES[e]}. It costs 35 health, for good` : "You know every road there is", () => (scar(f, 1), f.hero.attuned.push(e as ElementId), { text: `You are attuned to ${ELEMENT_NAMES[e!]}.` }), !!e && sturdy(f, 35) && f.hero.attuned.length < 5),
      deal("Sit under it", "Rest until your wounds close", () => (f.hero.heal(9999), { text: "Nobody comes by." })),
    ];
  } },
  { name: "The Card Players", say: "Three ghosts and an empty chair.", art: "cards", deals: (f, rand) => {
    const id = one(f.hero.build.held.filter((b) => boonOf(b)!.rarity === "common" && f.hero.build.n(b) < boonOf(b)!.most), rand), all = Math.floor(f.gold);
    return [
      deal("Bet your gold", `${all} gold, double or nothing`, () => (rand() < 0.5 ? ((f.gold *= 2), { text: "You win. They seem pleased for you." }) : ((f.gold = 0), { text: "You lose. They seem pleased about that too." })), all >= 20),
      deal("Bet a boon", id ? `${boonOf(id)!.name}: win a second and a rare, or lose it` : "You have nothing they want", () => (rand() < 0.55 ? (f.hero.build.add(id!), { text: `Another ${boonOf(id!)!.name}. And ${give(f, rand, "rare")}` }) : (f.hero.build.drop(id!), { text: `${boonOf(id!)!.name} is theirs now.` })), !!id),
    ];
  } },
  { name: "The Sleeping Giant", say: "Across the whole road. Snoring.", art: "giant", deals: (f, rand) => [
    deal("Take the purse", "140 gold. One finger comes down on you: 35 health, for good", () => (scar(f, 1), (f.gold += 140), { text: "Heavier than it looked." }), sturdy(f, 35)),
    deal("Sleep there too", "Heal fully, and 60 more health", () => (f.hero.build.add("hide"), f.hero.heal(9999), { text: "The best night's sleep in weeks." })),
  ] },
  { name: "The Idol", say: "It offers. It does not explain.", art: "idol", deals: (f) => {
    const d = (id: string) => deal(boonOf(id)!.name, boonOf(id)!.say, () => (f.hero.build.add(id), (f.hero.hp = Math.min(f.hero.hp, f.hero.most)), { text: "It is done." }), id !== "hurry" || sturdy(f, 60));
    return [d("oath"), d("hurry"), d("sprawl")];
  } },
];

/** Prices rise along the road, as purses do. */
export function market(f: Fighter, rand: () => number, depth: number, lives: { can: boolean; buy: () => void }): Choice[] {
  const { build, attuned } = f.hero, dear = 1 + depth * 0.085, out: Choice[] = [], price = (n: number) => Math.round((n * dear * (0.9 + rand() * 0.2)) / 5) * 5;
  const goods = (id: string, name: string, say: string, gold: number, take: () => string): void => { const c: Choice = { id, name, say, gold, can: true, take: () => { if (f.gold < gold) return null; pay(f, gold); c.sold = true; return { text: take() }; } }; out.push(c); };
  for (const b of [...Build.offer(rand, build, attuned, 3), ...Build.offer(rand, build, attuned, 1, "rare")].filter((b, i, all) => all.indexOf(b) === i)) goods(b.id, b.name, b.say, price({ common: 80, rare: 155, epic: 260, bargain: 0 }[b.rarity]), () => (build.add(b.id), b.name));
  for (const r of Build.offerRelics(rand, build, 2)) goods(r.id, r.name, r.say, price(r.price), () => (build.add(r.id), relicOf(r.id)!.name));
  goods("stew", "Hot stew", "Heals you fully", price(35), () => (f.hero.heal(9999), "Better"));
  if (lives.can) goods("chance", "A second chance", "Once, when all of you are down, get up again", price(170), () => (lives.buy(), "For later"));
  return out;
}

export function camp(f: Fighter): Choice[] {
  return [
    deal("Rest", "Heal fully, and 60 more health", () => (f.hero.build.add("hide"), f.hero.heal(9999), { text: "Rested" })),
    deal("Train", "Choose a rare boon", () => ({ text: "Trained", then: "rare" })),
    deal("Dig", "Something is buried here: 120 gold", () => ((f.gold += 120), { text: "120 gold, and a boot" })),
  ];
}
