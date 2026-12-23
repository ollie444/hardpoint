// What a hero's chains do in a fight: everything they hit, kill, set off or dodge rolls for whatever it might cast, and
// what is cast rolls again. Only the page of whoever plays the hero rolls; the others are told what came of it.

import type { Held } from "./build";
import type { When } from "./chains";
import type { ElementId } from "./heroes";
import type { Foe } from "./horde";
import type { Fighter } from "./fighter";
import { POURS, type SpellId } from "./spells";

export interface Due { id: SpellId; x: number; z: number; yaw: number; n: number; deep: number }
/** So many are cast in one step, and so many can wait. More than anybody could see, and only there so that a page keeps up. */
const AT_ONCE = 5, WAITING = 48;

export class Triggers {
  private queue: Due[] = [];
  private resting = new Map<string, number>();
  private clock = 0;
  /** How many spells deep the last one of each element was. */
  private depth = new Map<ElementId, number>();
  /** Cast so far this fight, and how many without a pause; the longest such run. */
  cast = 0;
  run = 0;
  best = 0;
  private last = -9;
  /** When each chain last went off, for the screen. */
  readonly lit = new Map<string, number>();
  now = 0;

  constructor(private f: Fighter, private chance: () => number = Math.random) {}
  reset(): void { this.queue = []; this.resting.clear(); this.depth.clear(); this.lit.clear(); this.run = this.cast = 0; this.last = -9; }

  /** How deep a blow is: 0 for the hero's own. */
  private deep(of: ElementId, main: boolean): number { return main ? 0 : this.depth.get(of) ?? 0; }

  /** A blow has landed, on somebody or on the boss. */
  harmed(foe: Foe | null, coef: number, of: ElementId, main: boolean, keen: boolean): void {
    const { hero } = this.f, { build } = hero;
    if (!build.chains.length) return;
    if (main) coef *= (1 + build.stat.coef) * (POURS.has(build.primary) ? build.speed : 1);
    const at = foe ? foe.p : { x: this.f.world.boss.at.x, z: this.f.world.boss.at.y };
    this.roll(build.on(`deal.${of}`), coef, at, of, main);
    this.roll(build.on("hit"), coef, at, of, main);
    if (!foe || foe.big) this.roll(build.on("big"), coef, at, of, main);
    if (keen) this.roll(build.on("crit"), coef, at, of, main);
  }
  /** Something else has happened that chains wait for. */
  happened(when: When, at: { x: number; z: number }, of: ElementId, main = false): void { this.roll(this.f.hero.build.on(when), 1, at, of, main); }

  private roll(some: readonly Held[], coef: number, at: { x: number; z: number }, of: ElementId, main: boolean): void {
    for (const h of some) {
      const { hero } = this.f, { build } = hero, { chain } = h, still = hero.focus > 0 ? 1 + (hero.who.id === "ren" ? 1 : 0) + (build.has("mind") ? 1 : 0) : 1;
      let p = Math.min(1, h.odds * still) * (chain.each ? 1 : coef);
      if (build.relic("clover")) p = 1 - (1 - Math.min(1, p)) ** 2;
      if (this.chance() >= p) continue;
      if (chain.rest) {
        if ((this.resting.get(chain.id) ?? -9) > this.clock) continue;
        this.resting.set(chain.id, this.clock + h.rest);
      }
      this.lit.set(chain.id, this.clock);
      this.add(chain.what.id, at, h.n, this.deep(of, main));
    }
  }
  private add(id: SpellId, at: { x: number; z: number }, n: number, deep: number): void {
    if (this.queue.length >= WAITING) return;
    const { p } = this.f.hero, x = at.x - p.x, z = at.z - p.z;
    this.queue.push({ id, x: at.x, z: at.z, yaw: Math.hypot(x, z) > 0.5 ? Math.atan2(x, z) : this.f.hero.yaw, n, deep });
  }
  /** Every one of them at once. */
  all(x: number, z: number): void { for (const h of this.f.hero.build.chains) this.lit.set(h.chain.id, this.clock), this.add(h.chain.what.id, { x, z }, h.n, 1); }

  /** Returns what is to be cast now. */
  step(dt: number): Due[] {
    this.now = this.clock += dt;
    if (this.clock - this.last > 1.1) this.run = 0;
    const out = this.queue.splice(0, AT_ONCE);
    for (const d of out) {
      this.cast++;
      this.best = Math.max(this.best, ++this.run);
      this.last = this.clock;
    }
    return out;
  }
  /** Remember how deep a spell was, for what it will hit. */
  went(of: ElementId, deep: number): void { this.depth.set(of, deep); }
}
