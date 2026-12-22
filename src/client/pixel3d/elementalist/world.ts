// What a skill is, and what it has to work with.

import type * as THREE from "three";
import type { Stage } from "../stage";
import type { Part, Prime } from "./book";
import type { Combos } from "./combos";
import type { Arcs, Cards, Debris, Pools, Ribbons, Spikes } from "./effects";
import type { ElementId, Act, Hero } from "./hero";
import type { Horde } from "./horde";
import type { Titan } from "./titan";

export interface World {
  stage: Stage;
  horde: Horde;
  titan: Titan;
  hero: Hero;
  debris: Debris;
  cards: Cards;
  ribbons: Ribbons;
  pools: Pools;
  arcs: Arcs;
  spikes: Spikes;
  combos: Combos;
  rand(): number;
  /** The spot on the ground under the pointer. */
  aim: THREE.Vector3;
  shake(n: number): void;
  /** A shock ring spreading over the ground. */
  ring(x: number, z: number, r: number): void;
  crater(x: number, z: number, r: number): void;
  /** Tell the player how many something caught. */
  caught(n: number, how: string): void;
  /** Light up the whole picture for an instant. */
  flash(): void;
}

interface Named {
  id: string; name: string; art: string[];
  /** Whether it leaves a condition, sets one off, or both, and the condition. */
  part: Part; leaves?: Prime;
}
/** The one with no wait, for as long as the button is held. */
export interface Held extends Named {
  /** A steady stream rather than punches. */
  steady: boolean;
  /** Called every step, held or not. */
  hold(dt: number, on: boolean, area: number, damage: number): void;
}
export interface Cast extends Named {
  wait: number;
  act: Act;
  /** For one that lands under the pointer: its radius, and how far from the hero it can be. */
  spot?: { r(area: number): number; far: number };
  cast(at: { x: number; z: number }, angle: number, area: number, damage: number): void;
}
export interface Element {
  id: ElementId;
  name: string;
  /** Colour of the ring under the hero and the circle where a skill will land. */
  ink: string;
  held: Held;
  first: Cast;
  second: Cast;
  /** Whatever is still burning, raining or rolling, whoever the hero is now. */
  step(dt: number): void;
  reset(): void;
}

export const angleTo = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.x - a.x, b.z - a.z);
export const turn = (a: number) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

/** Whether the titan is within `far` of the hero and `half` an angle either side of `angle`. It is wide. */
export function onTitan({ titan, hero }: World, angle: number, half: number, far: number): boolean {
  if (!titan.there || titan.doing === "rising") return false;
  const d = Math.hypot(titan.at.x - hero.p.x, titan.at.y - hero.p.z);
  return d - 7 < far && Math.abs(turn(angleTo(hero.p, { x: titan.at.x, z: titan.at.y }) - angle)) < half + Math.asin(Math.min(1, 6 / d));
}
/** How far a point is from the titan's flanks, below 0 under it. */
export const fromTitan = ({ titan }: World, x: number, z: number) => (titan.there && titan.doing !== "rising" ? Math.hypot(titan.at.x - x, titan.at.y - z) - 6 : 1e9);
