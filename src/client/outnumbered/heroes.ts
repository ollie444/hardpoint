// The eight who can be played: who they are and what they are good at. How they look is in hero.ts.

export type ElementId = "earth" | "fire" | "water" | "lightning" | "air" | "steel" | "light" | "shadow";
export const ELEMENTS: ElementId[] = ["earth", "fire", "water", "lightning", "air", "steel", "light", "shadow"];
export const ELEMENT_NAMES: Record<ElementId, string> = { earth: "Earth", fire: "Fire", water: "Water", lightning: "Lightning", air: "Air", steel: "Steel", light: "Light", shadow: "Shadow" };

export type HeroId = "bao" | "cinder" | "nerin" | "volta" | "wren" | "brakka" | "oriel" | "morrow";
export interface Who {
  id: HeroId; name: string; title: string; element: ElementId;
  hp: number; pace: number; rolls: number;
  /** What they alone can do, in a line. */
  gift: string; say: string;
  /** How hard they are to play well, 1 to 3. */
  hard: number;
}
const who = (id: HeroId, name: string, title: string, element: ElementId, hp: number, pace: number, rolls: number, hard: number, gift: string, say: string): Who => ({ id, name, title, element, hp, pace, rolls, hard, gift, say });
export const HEROES: Record<HeroId, Who> = {
  bao: who("bao", "Bao", "Monk of the Mountain", "earth", 320, 9.2, 1, 1, "Rooted: takes half harm while casting", "Lifts the ground under them. Mud, stone and patience."),
  cinder: who("cinder", "Cinder", "Runaway of the Red Order", "fire", 270, 9.5, 1, 1, "Contagious: the burning set fire to others as they die", "Sets the front rank alight and lets them run back to the rest."),
  nerin: who("nerin", "Nerin", "Tide Priest", "water", 290, 9.4, 1, 2, "Drink Deep: killing the Wet heals", "Soaks a whole army, then carries it off."),
  volta: who("volta", "Volta", "Storm Scholar", "lightning", 250, 9.7, 1, 2, "Feedback: every combo hurries your spells", "The more it chains, the sooner it strikes again."),
  wren: who("wren", "Wren", "Wanderer on the Wind", "air", 260, 10.4, 2, 2, "Weightless: two rolls in a row", "Dozens in the air, and never where the arrows land."),
  brakka: who("brakka", "Brakka", "Jarl of the Broken Shield", "steel", 380, 9.6, 1, 2, "Blood Up: kills quicken the axe", "Jumps into the middle of them and stays there."),
  oriel: who("oriel", "Oriel", "Priest of the Morning", "light", 280, 9.3, 1, 2, "Grace: heals heroes near by", "Marks the guilty, mends the rest, and calls down the sun."),
  morrow: who("morrow", "Morrow", "Keeper of the Dead", "shadow", 260, 9.3, 1, 3, "Company: some of the slain rise to fight", "The bigger their army, the bigger his."),
};
export const HERO_IDS = Object.keys(HEROES) as HeroId[];
