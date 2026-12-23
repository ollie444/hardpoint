// Chains: what sets off what. One is a thing that happens ("when you deal Earth damage") and a spell cast where it
// happened. How likely it is goes by the blow's coefficient, so a hail of pebbles sets off no more than one great blow.
// What a chain casts deals damage too, and can set off another. Nothing stops them from going round.

import { BOOK, ROWS, type Row } from "./book";
import { ELEMENTS, ELEMENT_NAMES, type ElementId } from "./heroes";
import { spellOf, type SpellId } from "./spells";

export type When = `deal.${ElementId}` | `combo.${Row}.${ElementId}` | "hit" | "kill" | "big" | "crit" | "roll" | "dodge" | "wound" | "combo";
/** What a chain can cast, how likely one blow with a coefficient of 1 is to do it, and how heavy a thing it is to have go off. */
export interface What { id: SpellId; name: string; chance: number; weight: number }
const what = (id: SpellId, chance: number, weight = 1, name = spellOf(id)!.name): What => ({ id, name, chance, weight });
export const WHATS: What[] = [
  what("earth.first", 0.1), what("earth.second", 0.07, 1.4), what("earth.mote", 0.2, 0.5),
  what("fire.first", 0.09, 1.2), what("fire.second", 0.11), what("fire.mote", 0.2, 0.5),
  what("water.first", 0.05, 2), what("water.second", 0.07, 1.6), what("water.mote", 0.18, 0.5),
  what("lightning.first", 0.11), what("lightning.second", 0.05, 1.8), what("lightning.mote", 0.22, 0.4),
  what("air.first", 0.045, 2), what("air.second", 0.09), what("air.mote", 0.2, 0.5),
  what("steel.first", 0.1, 1, "Shockwave"), what("steel.mote", 0.18, 0.5), what("steel.dart", 0.2, 0.5),
  what("light.first", 0.11), what("light.second", 0.05, 1.4), what("light.mote", 0.2, 0.5),
  what("shadow.first", 0.09), what("shadow.second", 0.1), what("shadow.mote", 0.2, 0.5),
];
const WHAT = new Map(WHATS.map((w) => [w.id as string, w]));
export const whatOf = (id: string): What | undefined => WHAT.get(id);
/** In the order other pages know them by. */
export const CAST_IDS = WHATS.map((w) => w.id);

export type ChainId = `${string}>${string}`;
export interface Chain {
  id: ChainId; when: When; what: What;
  /** From 0 to 1, before the coefficient. */
  chance: number;
  /** Whether it goes by the coefficient of a blow, or is as likely every time. */
  each: boolean;
  /** Seconds before it can go off again. Only for what would otherwise never stop. */
  rest: number;
}
/** How much likelier than from any blow of one element, and the shortest time between two. */
const HOW: Record<Exclude<When, `deal.${string}` | `combo.${string}`>, { k: number; least?: number; most?: number; each: boolean; rest: number }> = {
  hit: { k: 0.6, each: false, rest: 0 },
  big: { k: 2.6, each: false, rest: 0 },
  crit: { k: 3.4, each: false, rest: 0 },
  kill: { k: 0.4, each: true, rest: 0 },
  combo: { k: 0.35, each: true, rest: 0 },
  roll: { k: 0, least: 1, each: true, rest: 1.2 },
  dodge: { k: 0, least: 1, each: true, rest: 0 },
  wound: { k: 0, least: 1, each: true, rest: 1.5 },
};
const isElement = (e: string): e is ElementId => (ELEMENTS as string[]).includes(e);
const made = new Map<string, Chain | null>();
/** Read a chain from its id, or null if there is no such thing. */
export function chainOf(id: string): Chain | null {
  const known = made.get(id);
  if (known !== undefined) return known;
  const [when, to, more] = id.split(">"), w = WHAT.get(to ?? ""), [kind, a, b] = when.split(".");
  let c: Chain | null = null;
  if (w && more === undefined) {
    const base = { id: id as ChainId, when: when as When, what: w };
    if (kind === "deal" && a && isElement(a) && !b) c = { ...base, chance: w.chance, each: false, rest: 0 };
    else if (kind === "combo" && a && b && Object.hasOwn(ROWS, a) && isElement(b) && !BOOK[a as Row][b].bad) c = { ...base, chance: Math.min(1, Math.max(0.5, w.chance * 6)), each: true, rest: w.weight > 1.3 ? 1.6 : 1 };
    else if (!a && Object.hasOwn(HOW, kind)) { const h = HOW[kind as keyof typeof HOW]; c = { ...base, chance: Math.min(1, Math.max(h.least ?? 0, w.chance * h.k)), each: h.each, rest: h.rest }; }
  }
  if (made.size > 3000) made.clear();
  made.set(id, c);
  return c;
}
/** How likely it is once it has been taken `n` times, and how long it rests then. */
export const oddsOf = (c: Chain, n: number, luck = 0): number => Math.min(1, c.chance * (1 + 0.5 * (n - 1)) * (1 + luck));
export const restOf = (c: Chain, n: number): number => c.rest / (1 + 0.35 * (n - 1));

export function whenText(when: When): string {
  const [kind, a, b] = when.split(".") as [string, Row & ElementId, ElementId];
  if (kind === "deal") return `When you deal ${ELEMENT_NAMES[a]} damage`;
  if (kind === "combo" && a) return `When you set off ${BOOK[a as Row][b].name}`;
  return { hit: "When you hit anything", kill: "When you kill", big: "When you hit something large", crit: "When a blow lands keenly", combo: "When you set off any combo", roll: "When you roll", dodge: "On a perfect dodge", wound: "When a heavy blow hits you" }[kind as "hit"] ?? "";
}
/** A few words for where there is no room for more. */
export function whenShort(when: When): string {
  const [kind, a, b] = when.split(".") as [string, Row & ElementId, ElementId];
  if (kind === "deal") return ELEMENT_NAMES[a];
  if (kind === "combo" && a) return BOOK[a as Row][b].name;
  return { hit: "Any hit", kill: "Kill", big: "Large", crit: "Keen blow", combo: "Any combo", roll: "Roll", dodge: "Perfect dodge", wound: "Wound" }[kind as "hit"] ?? "";
}
export const percent = (k: number): string => { const p = k * 100; return `${p < 10 ? Math.round(p * 10) / 10 : Math.round(p)}%`; };
