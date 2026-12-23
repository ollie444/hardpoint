// Everything that can be cast. A hero carries two: the primary, which is held down, and one to get about with. All the
// rest are set off by those and by one another (see chains.ts).

import { ARMS, type ArmId } from "./armoury";
import type { Part, Prime } from "./book";
import { ELEMENTS, type ElementId } from "./heroes";

/** `held` is poured out for as long as the button is down; `third` and `fourth` carry the hero; `mote` and `dart` are small, and only ever set off by something else. */
export type Kind = "held" | "first" | "second" | "third" | "fourth" | "mote" | "dart";
/** Whether it is one of the two that are nothing but a way to get about. */
export const moves = (kind: Kind | "ult"): kind is "third" | "fourth" => kind === "third" || kind === "fourth";
export type SpellId = `${ElementId}.${Kind}` | ArmId;
/** Where a spell can go: the primary's place and the one to get about with. */
export const PLACES = 2;
/** What an upgrade adds to. */
export type Gain = "power" | "area" | "prime" | "burst" | "quick" | "far" | "luck";

export interface Spell {
  id: SpellId; of: ElementId; kind: Kind; name: string; part: Part;
  /** How far it reaches, for whoever aims it by themselves. */
  far: number;
  /** How readily it primes: the share primed by one touch, or, for one that is held, by most of a second of it. 0 for those that only throw. */
  rate: number;
}
/** What each element leaves on whoever it touches. Steel leaves nothing. */
export const LEAVES: Record<ElementId, Prime | null> = { earth: "grounded", fire: "aflame", water: "wet", lightning: "charged", air: "airborne", steel: null, light: "judged", shadow: "cursed" };
/** The few that leave something other than their element does. */
const OTHER: Partial<Record<SpellId, Prime>> = { "earth.first": "airborne", "steel.first": "airborne", "steel.second": "airborne", "steel.third": "airborne", "earth.fourth": "airborne", "water.fourth": "frozen" };
export const leaves = (s: Spell): Prime | null => (s.part === "detonate" ? null : OTHER[s.id] ?? LEAVES[s.of]);

const spell = (id: SpellId, name: string, part: Part, far: number, rate = 0): Spell => { const [of, kind] = id.split(".") as [ElementId, Kind]; return { id, of, kind, name, part, far, rate }; };
/** How readily a weapon with something in it primes, at each blow. */
const DIPPED = 0.42;
export const SPELLS: Spell[] = [
  // Poured out.
  spell("earth.held", "Pellet Spray", "detonate", 22),
  spell("fire.held", "Flamethrower", "prime", 10.5, 0.42),
  spell("water.held", "Water Gun", "prime", 20, 0.42),
  spell("lightning.held", "Zap", "both", 14.5, 0.36),
  spell("air.held", "Blow", "both", 12.5),
  spell("light.held", "Sunbeam", "both", 20, 0.36),
  spell("shadow.held", "Soul Siphon", "both", 12.5, 0.36),
  // Struck with.
  ...ARMS.map((a): Spell => ({ id: a.id, of: a.of, kind: "held", name: a.name, part: a.of === "steel" ? "detonate" : "both", far: a.shape === "throw" ? a.far * 0.8 : a.shape === "slam" ? a.far + a.r * 0.7 : a.far * 0.9, rate: DIPPED })),
  // Set off by others.
  spell("earth.first", "Stomp", "both", 15),
  spell("earth.second", "Mud Wave", "prime", 20, 0.55),
  spell("earth.mote", "Falling Rock", "detonate", 20),
  spell("fire.first", "Flame Pillar", "both", 20, 0.5),
  spell("fire.second", "Fireball", "detonate", 26),
  spell("fire.mote", "Fire Bomb", "both", 20, 0.4),
  spell("water.first", "Rainstorm", "prime", 20, 0.4),
  spell("water.second", "Tidal Wave", "both", 24, 0.5),
  spell("water.mote", "Ice Shards", "both", 20, 0.5),
  spell("lightning.first", "Thunderbolt", "detonate", 22),
  spell("lightning.second", "Ball Lightning", "prime", 18, 0.45),
  spell("lightning.mote", "Forked Spark", "both", 20, 0.5),
  spell("air.first", "Whirlwind", "prime", 20),
  spell("air.second", "Lift", "prime", 20),
  spell("air.mote", "Gust", "both", 20),
  spell("steel.first", "Leap", "both", 16),
  spell("steel.second", "Bull Rush", "prime", 14),
  spell("steel.mote", "Blade Ring", "detonate", 20),
  spell("steel.dart", "Seeking Arrows", "detonate", 20),
  spell("light.first", "Judgement", "detonate", 22),
  spell("light.second", "Sanctuary", "prime", 6, 0.6),
  spell("light.mote", "Sun Lance", "both", 20, 0.5),
  spell("shadow.first", "Grave Hands", "both", 20, 0.5),
  spell("shadow.second", "Hex", "detonate", 22),
  spell("shadow.mote", "Wisps", "both", 20, 0.5),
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
/**
 * The coefficient of each: how much of a chance one of its blows gives whatever it might set off. Many small blows have
 * little each, a few great ones have a lot. For what burns, pours or drinks it is for a second of it.
 */
export const PROC: Record<string, number> = {
  "earth.held": 0.08, "fire.held": 0.36, "water.held": 0.4, "lightning.held": 0.05, "air.held": 0.32, "light.held": 0.045, "shadow.held": 0.85,
  "earth.first": 0.2, "earth.second": 0.16, "earth.mote": 0.25, "fire.first": 0.18, "fire.second": 0.2, "fire.mote": 0.2, "water.first": 0.04, "water.second": 0.14, "water.mote": 0.16,
  "lightning.first": 0.24, "lightning.second": 0.03, "lightning.mote": 0.3, "air.first": 0.05, "air.second": 0.18, "air.mote": 0.12, "steel.first": 0.22, "steel.second": 0.3, "steel.mote": 0.16, "steel.dart": 0.5,
  "light.first": 0.26, "light.second": 0.08, "light.mote": 0.3, "shadow.first": 0.14, "shadow.second": 0.22, "shadow.mote": 0.35,
  "earth.third": 0.35, "earth.fourth": 0.4, "fire.third": 0.35, "fire.fourth": 0.4, "water.third": 0.3, "water.fourth": 0.25, "lightning.third": 0.4, "lightning.fourth": 0.3,
  "air.third": 0.4, "air.fourth": 0.3, "steel.third": 0.4, "steel.fourth": 0.2, "light.third": 0.4, "light.fourth": 0.5, "shadow.third": 0.25, "shadow.fourth": 0.4,
};
for (const a of ARMS) PROC[a.id] = a.coef;
/** What is measured by the second. */
export const POURS = new Set<string>(["fire.held", "water.held", "air.held", "shadow.held", "water.first", "air.first", "light.second"]);

const BY = new Map(SPELLS.map((s) => [s.id as string, s]));
export const spellOf = (id: string | null | undefined): Spell | undefined => (id ? BY.get(id) : undefined);
export const isSpell = (id: unknown): id is SpellId => typeof id === "string" && BY.has(id);
export const isPrimary = (id: unknown): id is SpellId => isSpell(id) && BY.get(id)!.kind === "held";
/** Steel has two more ways to get about: it leaps, and it charges. */
export const isMove = (id: unknown): id is SpellId => isSpell(id) && (moves(BY.get(id)!.kind) || id === "steel.first" || id === "steel.second");

/** Skills sign what they do with a name of their own, sometimes with a number after it for each press. */
const SIGNED: Record<string, SpellId> = {
  spray: "earth.held", stomp: "earth.first", aftershock: "earth.first", wave: "earth.second",
  flames: "fire.held", pillar: "fire.first", fireball: "fire.second",
  watergun: "water.held", rain: "water.first", tide: "water.second",
  zap: "lightning.held", thunderbolt: "lightning.first", ball: "lightning.second",
  blow: "air.held", whirlwind: "air.first", lift: "air.second",
  leap: "steel.first", bull: "steel.second", rush: "steel.second",
  beam: "light.held", judgement: "light.first", sanctuary: "light.second",
  siphon: "shadow.held", hands: "shadow.first", hex: "shadow.second",
  boulder: "earth.third", burrow: "earth.fourth", comet: "fire.third", rocket: "fire.fourth", surf: "water.third", skates: "water.fourth",
  flash: "lightning.third", ricochet: "lightning.fourth", vault: "air.third", wing: "air.fourth", grapnel: "steel.third", dance: "steel.fourth",
  sunfall: "light.third", mirror: "light.fourth", wraith: "shadow.third", door: "shadow.fourth",
};
for (const e of ELEMENTS) SIGNED[`mote${e}`] = `${e}.mote`;
SIGNED.dart = "steel.dart";
const signed = new Map<string, Spell | undefined>();
/** Which spell a signature belongs to, if it is one. A weapon signs with its own id and what is in it: "arm.katana-fire". */
export function signedBy(skill: string): Spell | undefined {
  if (!signed.has(skill)) { if (signed.size > 4000) signed.clear(); signed.set(skill, spellOf(skill.startsWith("arm.") ? skill.split("-")[0] : SIGNED[/^[a-z]*/.exec(skill)![0]])); }
  return signed.get(skill);
}

/** What there is to improve about a spell. */
export function gains(s: Spell): Gain[] {
  const out: Gain[] = ["power", "area"];
  if (s.kind === "held") return [...out, "quick", ...(s.rate ? ["prime" as const] : []), ...(s.part !== "prime" ? ["burst" as const] : [])];
  if (isMove(s.id)) out.push("quick", "far");
  // Leap and Shockwave are the same spell, one cast by hand and one by a chain.
  if (!moves(s.kind) && s.id !== "steel.second") out.push("luck");
  return out;
}
