// Those who can be played: who they are, what they start with and what they can learn to start with instead. How they
// look is in hero.ts.

import type { SpellId } from "./spells";

export type ElementId = "earth" | "fire" | "water" | "lightning" | "air" | "steel" | "light" | "shadow";
export const ELEMENTS: ElementId[] = ["earth", "fire", "water", "lightning", "air", "steel", "light", "shadow"];
export const ELEMENT_NAMES: Record<ElementId, string> = { earth: "Earth", fire: "Fire", water: "Water", lightning: "Lightning", air: "Air", steel: "Steel", light: "Light", shadow: "Shadow" };

export type HeroId = "ren" | "tarn" | "jin" | "goro" | "brakka" | "bao" | "cinder" | "nerin" | "volta" | "wren" | "oriel" | "morrow";
export interface Who {
  id: HeroId; name: string; title: string;
  /** What sort of fighter, in a word or two. */
  kind: string; element: ElementId;
  hp: number; pace: number; rolls: number;
  /** What they alone can do, in a line. */
  gift: string; say: string;
  /** How hard they are to play well, 1 to 3. */
  hard: number;
  /** What they can start with, first the one they know from the beginning, and the same for how they get about. */
  skills: SpellId[]; moves: SpellId[];
}
const who = (id: HeroId, name: string, kind: string, title: string, element: ElementId, hp: number, pace: number, rolls: number, hard: number, skills: SpellId[], moves: SpellId[], gift: string, say: string): Who => ({ id, name, kind, title, element, hp, pace, rolls, hard, gift, say, skills, moves });
export const HEROES: Record<HeroId, Who> = {
  ren: who("ren", "Ren", "Samurai", "Last Sword of the Valley", "steel", 330, 10, 1, 1, ["arm.katana", "arm.twin", "arm.iai"], ["steel.fourth", "lightning.third"], "Still Water: after a perfect dodge, every blow counts twice towards your chains", "Two cuts to make room, and one to fill it."),
  tarn: who("tarn", "Tarn", "Archer", "Warden of the Long Wood", "steel", 270, 10.1, 1, 1, ["arm.longbow", "arm.volley", "arm.spear"], ["air.third", "steel.third"], "Far Sight: the further off they are, the harder it hits, up to half as much again", "One arrow a head is wasteful. One arrow a file is better."),
  jin: who("jin", "Jin", "Ninja", "Nobody You Saw", "steel", 250, 10.6, 2, 2, ["arm.shuriken", "arm.kunai", "arm.sickle"], ["shadow.third", "lightning.third"], "Quick Hands: two rolls in a row, and one blow in ten does two and a half times as much", "By the time they look up there is only smoke."),
  goro: who("goro", "Goro", "Sumo", "Grand Champion", "steel", 440, 9, 1, 1, ["arm.palms", "arm.shiko", "arm.salt"], ["steel.second", "earth.third"], "Immovable: takes a quarter less harm, and those thrown knock down whoever they hit", "Bows first. Then pushes an army out of the ring."),
  brakka: who("brakka", "Brakka", "Viking", "Jarl of the Broken Shield", "steel", 380, 9.6, 1, 2, ["arm.cleave", "arm.axe", "arm.maul"], ["steel.first", "steel.third"], "Blood Up: kills quicken every blow", "Jumps into the middle of them and stays there."),
  bao: who("bao", "Bao", "Earth monk", "Monk of the Mountain", "earth", 330, 9.2, 1, 1, ["earth.held", "arm.fists"], ["earth.third", "earth.fourth"], "Rooted: takes a third less harm while attacking", "Mud, stone and patience."),
  cinder: who("cinder", "Cinder", "Fire mage", "Runaway of the Red Order", "fire", 280, 9.5, 1, 1, ["fire.held", "arm.bolts"], ["fire.fourth", "fire.third"], "Contagious: the burning set fire to others as they die", "Sets the front rank alight and lets them run back to the rest."),
  nerin: who("nerin", "Nerin", "Tide priest", "Tide Priest", "water", 290, 9.4, 1, 2, ["water.held", "arm.trident"], ["water.third", "water.fourth"], "Drink Deep: killing the Wet heals", "Soaks a whole army, then carries it off."),
  volta: who("volta", "Volta", "Storm mage", "Storm Scholar", "lightning", 260, 9.7, 1, 2, ["lightning.held", "arm.discs"], ["lightning.third", "lightning.fourth"], "Feedback: your chains are a third likelier to go off", "The more it chains, the sooner it chains again."),
  wren: who("wren", "Wren", "Wind walker", "Wanderer on the Wind", "air", 260, 10.4, 2, 2, ["air.held", "arm.fan"], ["air.third", "air.fourth"], "Weightless: two rolls in a row", "Dozens in the air, and never where the arrows land."),
  oriel: who("oriel", "Oriel", "Sun priest", "Priest of the Morning", "light", 290, 9.3, 1, 2, ["light.held", "arm.star"], ["light.third", "light.fourth"], "Grace: heals heroes near by", "Marks the guilty, mends the rest, and calls down the sun."),
  morrow: who("morrow", "Morrow", "Necromancer", "Keeper of the Dead", "shadow", 270, 9.3, 1, 3, ["shadow.held", "arm.scythe"], ["shadow.third", "shadow.fourth"], "Company: some of the slain rise to fight", "The bigger their army, the bigger his."),
};
export const HERO_IDS = Object.keys(HEROES) as HeroId[];
