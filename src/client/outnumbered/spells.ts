// The spells a hero can carry. Each element has five that anyone may find: one to hold down, two that must be waited
// for, and two that carry the hero somewhere. A hero starts with the first of their own, in the left mouse button, and finds up to two more on the way.

import type { Part } from "./book";
import { ELEMENTS, type ElementId } from "./heroes";

export type Kind = "held" | "first" | "second" | "third" | "fourth";
/** Whether it carries whoever casts it somewhere. */
export const moves = (kind: Kind | "ult"): kind is "third" | "fourth" => kind === "third" || kind === "fourth";
export type SpellId = `${ElementId}.${Kind}`;
/** Where a spell can go: the left button, the right button and E. */
export const PLACES = 3;
/** What an upgrade adds to. */
export type Gain = "power" | "area" | "prime" | "burst" | "quick" | "far";

export interface Spell {
  id: SpellId; of: ElementId; kind: Kind; name: string; part: Part;
  /** How far it reaches, for whoever aims it by themselves. */
  far: number;
  /** How readily it primes: the share primed by one touch, or, for one that is held, by most of a second of it. 0 for those that only throw. */
  rate: number;
}
const spell = (id: SpellId, name: string, part: Part, far: number, rate = 0): Spell => { const [of, kind] = id.split(".") as [ElementId, Kind]; return { id, of, kind, name, part, far, rate }; };
export const SPELLS: Spell[] = [
  spell("earth.held", "Pellet Spray", "detonate", 22),
  spell("earth.first", "Stomp", "both", 15),
  spell("earth.second", "Mud Wave", "prime", 20, 0.55),
  spell("fire.held", "Flamethrower", "prime", 10.5, 0.42),
  spell("fire.first", "Flame Pillar", "both", 20, 0.5),
  spell("fire.second", "Fireball", "detonate", 26),
  spell("water.held", "Water Gun", "prime", 20, 0.42),
  spell("water.first", "Rainstorm", "prime", 20, 0.4),
  spell("water.second", "Tidal Wave", "both", 24, 0.5),
  spell("lightning.held", "Zap", "both", 14.5, 0.36),
  spell("lightning.first", "Thunderbolt", "detonate", 22),
  spell("lightning.second", "Ball Lightning", "prime", 18, 0.45),
  spell("air.held", "Blow", "both", 12.5),
  spell("air.first", "Whirlwind", "prime", 20),
  spell("air.second", "Lift", "prime", 20),
  spell("steel.held", "Cleave", "detonate", 5),
  spell("steel.first", "Leap", "both", 16),
  spell("steel.second", "Bull Rush", "prime", 14),
  spell("light.held", "Sunbeam", "both", 20, 0.36),
  spell("light.first", "Judgement", "detonate", 22),
  spell("light.second", "Sanctuary", "prime", 6, 0.6),
  spell("shadow.held", "Soul Siphon", "both", 12.5, 0.36),
  spell("shadow.first", "Grave Hands", "both", 20, 0.5),
  spell("shadow.second", "Hex", "detonate", 22),
  // Ways to get about.
  spell("earth.third", "Rolling Stone", "detonate", 20),
  spell("earth.fourth", "Burrow", "both", 19),
  spell("fire.third", "Comet", "prime", 17, 0.6),
  spell("fire.fourth", "Rocket Jump", "detonate", 17),
  spell("water.third", "Surf", "prime", 20, 0.6),
  spell("water.fourth", "Frost Skates", "prime", 12, 0.5),
  spell("lightning.third", "Flash Step", "prime", 15, 0.65),
  spell("lightning.fourth", "Ricochet", "detonate", 16),
  spell("air.third", "Vault", "both", 9),
  spell("air.fourth", "Take Wing", "prime", 14),
  spell("steel.third", "Grapnel", "both", 19),
  spell("steel.fourth", "Blade Dance", "detonate", 8),
  spell("light.third", "Sunfall", "prime", 22, 0.65),
  spell("light.fourth", "Mirror Image", "detonate", 13),
  spell("shadow.third", "Wraith Walk", "prime", 10, 0.5),
  spell("shadow.fourth", "Nether Door", "detonate", 16),
];
const BY = new Map(SPELLS.map((s) => [s.id as string, s]));
export const spellOf = (id: string | null | undefined): Spell | undefined => (id ? BY.get(id) : undefined);
export const isSpell = (id: unknown): id is SpellId => typeof id === "string" && BY.has(id);
export const heldOf = (e: ElementId): SpellId => `${e}.held`;

/** Skills sign what they do with a name of their own, sometimes with a number after it for each press. */
const SIGNED: Record<string, SpellId> = {
  spray: "earth.held", stomp: "earth.first", aftershock: "earth.first", wave: "earth.second",
  flames: "fire.held", pillar: "fire.first", fireball: "fire.second",
  watergun: "water.held", rain: "water.first", tide: "water.second",
  zap: "lightning.held", thunderbolt: "lightning.first", ball: "lightning.second",
  blow: "air.held", whirlwind: "air.first", lift: "air.second",
  cleave: "steel.held", leap: "steel.first", bull: "steel.second", rush: "steel.second",
  beam: "light.held", judgement: "light.first", sanctuary: "light.second",
  siphon: "shadow.held", hands: "shadow.first", hex: "shadow.second",
  boulder: "earth.third", burrow: "earth.fourth", comet: "fire.third", rocket: "fire.fourth", surf: "water.third", skates: "water.fourth",
  flash: "lightning.third", ricochet: "lightning.fourth", vault: "air.third", wing: "air.fourth", grapnel: "steel.third", dance: "steel.fourth",
  sunfall: "light.third", mirror: "light.fourth", wraith: "shadow.third", door: "shadow.fourth",
};
const signed = new Map<string, Spell | undefined>();
/** Which spell a signature belongs to, if it is one. */
export function signedBy(skill: string): Spell | undefined {
  if (!signed.has(skill)) { if (signed.size > 4000) signed.clear(); signed.set(skill, spellOf(SIGNED[/^[a-z]*/.exec(skill)![0]])); }
  return signed.get(skill);
}

/** What there is to improve about a spell. */
export function gains(s: Spell): Gain[] {
  const out: Gain[] = ["power", "area"];
  if (s.rate) out.push("prime");
  if (s.part !== "prime") out.push("burst");
  if (s.kind !== "held") out.push("quick");
  if (moves(s.kind)) out.push("far");
  return out;
}

/** Some spells a hero does not have yet: of any element, but each of their own is many times likelier. Of several, one at least is a way to get about, until they have one. */
const KIN = 7;
export function findSpells(rand: () => number, own: ElementId, had: readonly (SpellId | null)[], n = 3): SpellId[] {
  const left = SPELLS.filter((s) => !had.includes(s.id)), out: SpellId[] = [];
  const still = n > 1 && !had.some((id) => id && moves(spellOf(id)!.kind));
  while (out.length < n && left.length) {
    const must = still && out.length === n - 1 && !out.some((id) => moves(spellOf(id)!.kind)), heavy = (s: Spell) => (must && !moves(s.kind) ? 0 : s.of === own ? KIN : 1);
    let at = rand() * left.reduce((sum, s) => sum + heavy(s), 0), i = 0;
    while (i < left.length - 1 && (at -= heavy(left[i])) > 0) i++;
    out.push(left.splice(i, 1)[0].id);
  }
  return out;
}
export const elementsOf = (own: ElementId, spells: readonly (SpellId | null)[]): ElementId[] => ELEMENTS.filter((e) => e === own || spells.some((s) => s?.startsWith(`${e}.`)));
