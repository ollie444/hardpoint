// What heroes strike with when it is not a stream of their own element: things thrown, blades swung and weights brought
// down. Every one is a few numbers here; how they fly and land is in arms.ts.

import type { ElementId } from "./heroes";

export type Shape = "throw" | "slash" | "slam";
/** How the body moves with it. */
export type Pose = "punch" | "pour" | "cleave" | "throw" | "hurl" | "bow" | "slash" | "twin" | "palm" | "slam" | "shiko";
/** How many blows there are in one turn of each, and how far into its share of the turn each lands. */
export const BEATS: Record<Pose, { n: number; hit: number }> = { punch: { n: 2, hit: 0.44 }, pour: { n: 1, hit: 0 }, cleave: { n: 2, hit: 0.36 }, throw: { n: 2, hit: 0.44 }, hurl: { n: 1, hit: 0.42 }, bow: { n: 1, hit: 0.7 }, slash: { n: 3, hit: 0.5 }, twin: { n: 2, hit: 0.42 }, palm: { n: 2, hit: 0.44 }, slam: { n: 1, hit: 0.46 }, shiko: { n: 1, hit: 0.46 } };
/** What is seen flying. */
export type Look = "star" | "knife" | "arrow" | "spear" | "axe" | "disc" | "orb" | "grain" | "crescent" | "shard" | "wisp";
export type ArmId = `arm.${string}`;
export interface Arm {
  id: ArmId; name: string; say: string;
  /** What it does harm with until something is put into it. */
  of: ElementId;
  shape: Shape; pose: Pose;
  /** Blows a second. */
  rate: number;
  harm: number;
  /** The coefficient of each blow: how much of a chance it gives whatever it might set off. */
  coef: number;
  /** How far it reaches. For a swing also half the angle it covers; for a weight the circle it shakes, `far` ahead. */
  far: number; half: number; r: number;
  /** Thrown: how many, spread over how wide an angle, how fast, how many each goes through, how wide it is, and how big it looks. */
  n: number; spread: number; speed: number; pierce: number; wide: number; size: number; look: Look;
  /** Leaps on to this many more; comes back; turns towards them by so much a second; bursts this wide. */
  bounce: number; back: boolean; seek: number; splash: number;
  /** How hard it shoves, throws up, and how often it throws. */
  push: number; up: number; toss: number;
  /** Every so many blows one is this much harder and wider. */
  every: number; heavy: number;
  /** A swing straight ahead, through everything in a line. */
  line: boolean;
}
const arm = (id: string, name: string, of: ElementId, shape: Shape, pose: Pose, say: string, o: Partial<Arm>): Arm => ({
  id: `arm.${id}`, name, say, of, shape, pose, rate: 2, harm: 40, coef: 0.4, far: 20, half: 0.9, r: 4, n: 1, spread: 0, speed: 44, pierce: 0, wide: 0.7, size: 1, look: "star", bounce: 0, back: false, seek: 0, splash: 0, push: 6, up: 5, toss: 0.3, every: 0, heavy: 1, line: false, ...o,
});
export const ARMS: Arm[] = [
  arm("shuriken", "Shuriken", "steel", "throw", "throw", "Quick, flat and straight through half a dozen.", { rate: 4, harm: 62, coef: 0.36, far: 27, speed: 50, pierce: 5, wide: 0.95, size: 1.15, look: "star" }),
  arm("kunai", "Kunai Fan", "steel", "throw", "throw", "Five knives at once, spread like a hand.", { rate: 1.8, harm: 50, coef: 0.26, far: 18, speed: 44, n: 5, spread: 0.62, pierce: 3, size: 1, look: "knife", push: 8 }),
  arm("sickle", "Chain Sickle", "steel", "slash", "cleave", "Round and round on its chain, for everyone near.", { rate: 1.6, harm: 32, coef: 0.2, far: 7.4, half: Math.PI, push: 7, toss: 0.25 }),

  arm("longbow", "Longbow", "steel", "throw", "bow", "One arrow, a whole file of them.", { rate: 1.7, harm: 135, coef: 0.6, far: 40, speed: 70, pierce: 14, wide: 0.95, size: 1.5, look: "arrow", push: 12, toss: 0.6 }),
  arm("volley", "Hunter's Volley", "steel", "throw", "bow", "Arrow after arrow, and they know where to go.", { rate: 4.4, harm: 60, coef: 0.4, far: 30, speed: 52, pierce: 3, seek: 3.2, spread: 0.12, size: 1.1, look: "arrow" }),
  arm("spear", "Boar Spear", "steel", "throw", "hurl", "Slow to throw, and nothing stops it.", { rate: 0.95, harm: 175, coef: 1, far: 24, speed: 40, pierce: 99, wide: 1.1, size: 1.7, look: "spear", push: 17, up: 7, toss: 0.9 }),

  arm("katana", "Katana", "steel", "slash", "slash", "Two quick cuts and a great one.", { rate: 2.5, harm: 40, coef: 0.28, far: 5.3, half: 1, every: 3, heavy: 1.9, push: 6, toss: 0.35 }),
  arm("iai", "Quickdraw", "steel", "slash", "slash", "One cut, as long as a street.", { rate: 0.95, harm: 150, coef: 0.8, far: 14, r: 1.7, line: true, push: 9, up: 6, toss: 0.7 }),
  arm("twin", "Two Heavens", "steel", "slash", "twin", "Two swords, and no pause between them.", { rate: 4.8, harm: 24, coef: 0.16, far: 4.6, half: 0.95, push: 3, toss: 0.2 }),

  arm("palms", "Hundred Hands", "steel", "slash", "palm", "Open hands, faster than they can fall.", { rate: 5.2, harm: 25, coef: 0.18, far: 4.7, half: 0.62, push: 14, up: 5, toss: 0.34 }),
  arm("shiko", "Great Stomp", "steel", "slam", "shiko", "Foot up, foot down, and the ground does the rest.", { rate: 1.15, harm: 62, coef: 0.42, far: 2, r: 5, push: 6, up: 12, toss: 0.9 }),
  arm("salt", "Salt Throw", "steel", "throw", "throw", "A fistful of it, right in their faces.", { rate: 2, harm: 26, coef: 0.13, far: 13, speed: 36, n: 11, spread: 0.95, pierce: 2, wide: 0.6, size: 0.55, look: "grain", push: 6 }),

  arm("cleave", "Cleave", "steel", "slash", "cleave", "Everyone in front of you, at once.", { rate: 2.9, harm: 40, coef: 0.24, far: 5.4, half: 1.15, push: 9, up: 6, toss: 0.5 }),
  arm("axe", "Throwing Axe", "steel", "throw", "hurl", "Out through them and back through the rest.", { rate: 1.15, harm: 72, coef: 0.45, far: 15, speed: 30, pierce: 99, wide: 1.1, back: true, size: 1.9, look: "axe", push: 10, toss: 0.6 }),
  arm("maul", "Earthshaker", "steel", "slam", "slam", "A hammer the size of a door.", { rate: 1, harm: 104, coef: 0.6, far: 3.2, r: 4.3, push: 11, up: 10, toss: 0.9 }),

  arm("fists", "Stone Fists", "earth", "slash", "punch", "Knuckles of granite. Every fourth punch goes through them.", { rate: 3.6, harm: 34, coef: 0.24, far: 4.8, half: 0.7, every: 4, heavy: 2.2, push: 11, toss: 0.4 }),
  arm("bolts", "Firebolts", "fire", "throw", "throw", "Small fires that burst where they land.", { rate: 3, harm: 34, coef: 0.24, far: 26, speed: 36, splash: 2, seek: 1.6, size: 1, look: "orb" }),
  arm("trident", "Trident", "water", "throw", "hurl", "Goes out with the tide and comes back with it.", { rate: 1.2, harm: 78, coef: 0.45, far: 18, speed: 36, pierce: 99, wide: 1, back: true, size: 1.6, look: "spear", push: 9, toss: 0.5 }),
  arm("discs", "Spark Discs", "lightning", "throw", "throw", "Each one leaps from head to head.", { rate: 2.3, harm: 44, coef: 0.34, far: 22, speed: 40, bounce: 5, size: 1.1, look: "disc" }),
  arm("fan", "War Fan", "air", "throw", "slash", "Every wave of it is a wall of wind.", { rate: 2.1, harm: 50, coef: 0.2, far: 17, speed: 34, pierce: 99, wide: 2.2, size: 2.2, look: "crescent", push: 14, up: 8, toss: 0.6 }),
  arm("star", "Morning Star", "light", "slam", "slam", "The sun on a stick, and it is heavy.", { rate: 1.3, harm: 76, coef: 0.46, far: 3, r: 4, push: 9, up: 9, toss: 0.8 }),
  arm("scythe", "Scythe", "shadow", "slash", "cleave", "Wide, low, and patient.", { rate: 1.7, harm: 54, coef: 0.32, far: 6.4, half: 1.45, push: 6, up: 4, toss: 0.4 }),
];
/** How much more a blow does to a boss, so that all of them get through one in about the same time; from close up, sooner. */
export const heft = (a: Arm): number => (a.shape === "throw" ? 780 : a.line ? 720 : 900) / (a.rate * a.n * a.harm * (a.every ? 1 + (a.heavy - 1) / a.every : 1) * (a.back ? 1.6 : 1));
const BY = new Map(ARMS.map((a) => [a.id as string, a]));
export const armOf = (id: string | null | undefined): Arm | undefined => (id ? BY.get(id) : undefined);
