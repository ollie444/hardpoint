// What a skill is, and what it has to work with. Each hero has a World of their own: everything in it is shared but the
// hero, where they are pointing, and what they have picked up.

import type * as THREE from "three";
import { hex, type RGB } from "../pixel3d/models";
import type { Stage } from "../pixel3d/stage";
import type { Boss } from "./boss";
import type { Part, Prime } from "./book";
import type { Build } from "./build";
import type { Combos } from "./combos";
import type { Danger } from "./danger";
import type { Arcs, Cards, Debris, Pools, Props, Ribbons, Spikes } from "./effects";
import type { Pose } from "./armoury";
import type { Act, Hero } from "./hero";
import type { ElementId } from "./heroes";
import type { Foe, Horde } from "./horde";
import type { SpellId } from "./spells";

export interface World {
  stage: Stage;
  horde: Horde;
  /** Whoever leads them; somebody who is not there, when nobody does. */
  readonly boss: Boss;
  /** Everyone on this side, in the order of their slots. */
  heroes: Hero[];
  hero: Hero;
  /** A chain is casting this, not the hero: there may be many at once, so its show is kept short. */
  chained?: boolean;
  build: Build;
  /** The spot on the ground this hero is pointing at. */
  aim: THREE.Vector3;
  danger: Danger;
  debris: Debris;
  cards: Cards;
  ribbons: Ribbons;
  pools: Pools;
  arcs: Arcs;
  spikes: Spikes;
  props: Props;
  combos: Combos;
  rand(): number;
  shake(n: number): void;
  /** A shock ring spreading over the ground. */
  ring(x: number, z: number, r: number): void;
  crater(x: number, z: number, r: number): void;
  /** A shadow on the ground, for this frame. */
  shade(x: number, z: number, r: number, dark: number): void;
  /** Tell the player how many something caught. */
  caught(n: number, how: string): void;
  /** One of this hero's spells need not be waited for any longer, or all of them. */
  ready(spell?: SpellId): void;
  /** One of this hero's spells has to be waited for, this long at an ordinary pace. */
  rest(spell: SpellId, seconds: number): void;
  /** Light up the whole picture for an instant. */
  flash(): void;
  sound(name: string, x?: number, z?: number, loud?: number): void;
}

interface Named {
  id: string; name: string; art: string[];
  /** Whether it leaves a condition, sets one off, or both, and the condition. */
  part: Part; leaves?: Prime;
}
/** The one with no wait, for as long as the button is held. */
export interface Held extends Named {
  /** Punches, or a steady stream from both hands. */
  pose: Pose;
  /** Called every step, held or not. */
  hold(dt: number, on: boolean, area: number, damage: number): void;
}
export interface Cast extends Named {
  wait: number;
  act: Act;
  /** For one that lands under the pointer: its radius, and how far from the hero it can be. */
  spot?: { r(area: number): number; far: number };
  say: string;
  cast(at: { x: number; z: number }, angle: number, area: number, damage: number): void;
}
export interface Element {
  id: ElementId;
  /** Steel has none: its heroes strike with weapons. */
  held?: Held;
  first: Cast;
  second: Cast;
  /** What only a hero born to it can do. */
  ult: Cast;
  /** Whatever is still burning, raining or rolling, whoever the hero is now. */
  step(dt: number): void;
  reset(): void;
  /** The hero has just rolled from one place to another. */
  rolled?(from: { x: number; z: number }): void;
}
/** The two of an element's spells that carry a hero somewhere. */
export interface Going {
  third: Cast;
  fourth: Cast;
  step(dt: number): void;
  reset(): void;
}
/** Colour of what each of them throws, and of the marks a weapon leaves in the air with it. */
export const HUES: Record<ElementId, RGB> = { earth: hex("#c99a68"), fire: hex("#ff8a2a"), water: hex("#58b8ff"), lightning: hex("#ffe24a"), air: hex("#e4f4ff"), steel: hex("#eef3fb"), light: hex("#ffd34a"), shadow: hex("#b06cff") };
/** Colour of the ring under the hero and the circle where a skill will land. */
export const INKS: Record<ElementId, string> = { earth: "#fff2c7", fire: "#ffc25e", water: "#bff3ff", lightning: "#fff27a", air: "#e4f3ff", steel: "#ffd0b8", light: "#fff6b0", shadow: "#dcb8ff" };

export const angleTo = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.x - a.x, b.z - a.z);
export const turn = (a: number) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

/** Whether the boss is within `far` of the hero and `half` an angle either side of `angle`. It is wide. */
export function onBoss({ boss, hero }: World, angle: number, half: number, far: number): boolean {
  if (!boss.open) return false;
  const d = Math.hypot(boss.at.x - hero.p.x, boss.at.y - hero.p.z);
  return d - boss.girth < far && Math.abs(turn(angleTo(hero.p, { x: boss.at.x, z: boss.at.y }) - angle)) < half + Math.asin(Math.min(1, boss.girth / d));
}
/** How far a point is from the boss's flanks, below 0 under it. */
export const fromBoss = ({ boss }: Pick<World, "boss">, x: number, z: number) => (boss.open ? Math.hypot(boss.at.x - x, boss.at.y - z) - boss.girth : 1e9);
/** The middle of the thickest crowd about a point, or null if there is nobody. */
export function crowd({ horde, boss }: World, x: number, z: number, far: number, r = 5, worth: (f: Foe) => number = (f) => (f.big ? 5 : 1)): { x: number; z: number; n: number } | null {
  const near = horde.foes.filter((f) => f.hp > 0 && f.rise <= 0 && f.p.y < 3 && Math.hypot(f.p.x - x, f.p.z - z) < far);
  let best: { x: number; z: number; n: number } | null = boss.open && Math.hypot(boss.at.x - x, boss.at.y - z) < far + boss.girth ? { x: boss.at.x, z: boss.at.y, n: 14 } : null;
  for (let i = 0; i < Math.min(14, near.length); i++) {
    const c = near[Math.floor((i * near.length) / Math.min(14, near.length))];
    let n = 0;
    for (const f of near) if (Math.abs(f.p.x - c.p.x) < r && Math.abs(f.p.z - c.p.z) < r) n += worth(f);
    if (!best || n > best.n) best = { x: c.p.x, z: c.p.z, n };
  }
  return best;
}
