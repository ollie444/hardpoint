// What is on whom, and what happens when an element meets it. Skills call `prime` to leave a condition and `detonate`
// to set one off; what each of the thirty-five pairs does is in reactions.ts. Reactions wait their turn in a queue and
// can set off others, so a crowd goes up in a ripple rather than all at once.

import { hex, rng, type RGB } from "../models";
import { BOOK, type Prime, type Row } from "./book";
import { VIOLET } from "./effects";
import { FLAME, ORB, SPARK, SPLASH, VAPOUR } from "./gl";
import type { ElementId } from "./hero";
import { still, type Foe } from "./horde";
import { REACT } from "./reactions";
import type { World } from "./world";

const rand = rng(79);
const GOLD: RGB = hex("#ffe45c"), PALE: RGB = hex("#e8f8ff"), MUD: RGB = hex("#6b4630"), CLAY: RGB = hex("#c9744c"), SAND: RGB = hex("#dcbd84"), DUNE: RGB = hex("#b98f58"), ROCK: RGB = hex("#8f8078");
/** How many go off in one step, and how many times one can set off another. */
const AT_ONCE = 22, DEEP = 4;

/** What is on a soldier, leaving aside where it is. */
export function condition(f: Foe): Prime | null {
  return f.coat === "ice" ? "frozen" : f.coat === "clay" ? "baked" : f.burn > 0 ? "aflame" : f.coat === "wet" ? "wet" : f.coat === "mud" ? "grounded" : f.coat === "volt" ? "charged" : null;
}
const flying = (f: Foe) => f.state === "thrown" && f.p.y > 1.8 && !f.struck && (f.hp > 0 || f.lifter !== "");

/** A storm or a whirlwind, which an element can get into. */
export interface Zone { row: "storm" | "whirl"; x: number; z: number; r: number; mix: ElementId | null; age: number }

/** One reaction about to happen. */
export interface Hit { f: Foe; on: Prime; by: ElementId; skill: string; dx: number; dz: number; gen: number; wait: number }
/** Something a reaction leaves behind for a while. */
interface Leftover { kind: "hail" | "sand" | "orb" | "steam"; x: number; z: number; dx: number; dz: number; r: number; t: number; tick: number; seed: number }

export class Combos {
  readonly zones: Zone[] = [];
  /** Told of every reaction. */
  told: (row: Row, by: ElementId, f: Foe | null) => void = () => {};
  /** Area and damage of every reaction, from the sliders. */
  tune: () => { area: number; damage: number } = () => ({ area: 1, damage: 1 });
  private queue: Hit[] = [];
  private later: { wait: number; run: () => void }[] = [];
  private left: Leftover[] = [];
  /** Soldiers drawn with something extra as they fly. */
  private trails: { f: Foe; kind: "rock" | "water" }[] = [];

  constructor(readonly w: World) {
    w.horde.under = (f) => {
      const stain = w.pools.under(f.p.x, f.p.z);
      if (!stain) return;
      if (f.golem <= 0) this.prime(f, stain === "mud" ? "grounded" : "wet", 2.2, "pool");
    };
    // A statue that lands hard breaks.
    w.horde.broke = (f) => this.react({ f, on: f.coat === "ice" ? "frozen" : "baked", by: "earth", skill: "fall", dx: 0, dz: 0, gen: 1, wait: 0 });
  }

  reset(): void {
    this.queue = [];
    this.later = [];
    this.left = [];
    this.trails = [];
    this.zones.length = 0;
  }

  get area(): number { return this.tune().area; }
  get damage(): number { return this.tune().damage; }
  /** How much of its show each reaction can afford when many go off together. */
  get rich(): number { return this.queue.length > 60 ? 0.3 : this.queue.length > 25 ? 0.55 : 1; }

  // ---- priming ----

  /** Leave something on a soldier. It takes the place of what was there, but mud bakes, ice melts and clay softens. */
  prime(f: Foe, what: Prime, seconds: number, skill: string): void {
    if (f.due || f.golem > 0 || f.gone || f.hp <= 0) return;
    const now = condition(f);
    if (now === what) {
      if (what === "aflame") f.burn = Math.max(f.burn, seconds);
      else f.coated = Math.max(f.coated, seconds);
      if (!still(f)) f.slow = Math.max(f.slow, what === "wet" ? 1.5 : what === "grounded" ? seconds : 0);
      return;
    }
    if (now && f.set > 0) return;
    if (now === "frozen") {
      if (what !== "aflame") return;
      what = "wet";
    } else if (now === "baked") {
      if (what !== "wet") return;
      what = "grounded";
    } else if (now === "grounded") {
      if (what === "charged") return;
      if (what === "aflame") (what = "baked"), this.told("grounded", "fire", f);
    } else if (what === "aflame" && now === "wet") this.w.cards.add(VAPOUR, f.p.x, f.p.y + 1.4, f.p.z, 0, 3, 0, 0.4, 0.5, { grow: 1, tint: PALE, see: 1 });
    this.put(f, what, seconds, skill);
    if (what === "wet" || what === "grounded") f.slow = Math.max(f.slow, what === "wet" ? 1.5 : seconds);
  }

  /** Put it on, whatever was there. */
  put(f: Foe, what: Prime, seconds: number, skill: string): void {
    this.clean(f);
    f.primer = skill;
    f.set = 0.45;
    if (what === "aflame") (f.burn = seconds), (f.heat = Math.max(f.heat, 15));
    else if (what !== "airborne") (f.coat = ({ wet: "wet", grounded: "mud", charged: "volt", frozen: "ice", baked: "clay" } as const)[what]), (f.coated = seconds);
    if (what === "frozen" || what === "baked") f.attack = Math.min(f.attack, 0), (f.slow = 0), (f.pushed = 0);
  }
  private clean(f: Foe): void {
    f.coat = null;
    f.coated = f.burn = f.heat = 0;
    f.primer = "";
  }

  // ---- detonating ----

  /** Set off whatever is on a soldier. Returns how much of the skill's own harm gets through: less when it was a mistake. */
  detonate(f: Foe, by: ElementId, skill: string, dx = 0, dz = 0, gen = 0): number {
    if (f.golem > 0 || f.gone || gen > DEEP) return 1;
    const on = f.due ? null : condition(f), wait = gen ? 0.05 + rand() * 0.09 : rand() * 0.07;
    let through = 1;
    if (on && f.primer !== skill) {
      f.due = true;
      this.queue.push({ f, on, by, skill, dx, dz, gen, wait });
      if (BOOK[on][by].bad) through = 0.35;
    }
    if (flying(f) && f.lifter !== skill) {
      f.struck = true;
      this.queue.push({ f, on: "airborne", by, skill, dx, dz, gen, wait: wait + (on ? 0.12 : 0) });
    }
    return through;
  }

  private react(h: Hit): void {
    const { f, on, by } = h;
    if (on !== "airborne") {
      f.due = false;
      if (condition(f) === on) this.clean(f);
    }
    if (f.gone) return;
    this.told(on, by, f);
    REACT[on][by](this, h);
  }

  /** Do something a little later. */
  after(wait: number, run: () => void): void {
    if (this.later.length < 400) this.later.push({ wait, run });
    else run();
  }

  // ---- what reactions are made of ----

  near(x: number, z: number, r: number, high = 7): Foe[] {
    return this.w.horde.within(x, z, r * this.area, high);
  }
  hit(f: Foe, n: number, flash = 0.09): boolean {
    return this.w.horde.hurt(f, n * this.damage, flash);
  }
  /** Hurt everyone near a point and throw them outwards. */
  boom(x: number, z: number, r: number, harm: number, power: number, not?: Foe): Foe[] {
    const near = this.near(x, z, r).filter((f) => f !== not), wide = r * this.area;
    for (const f of near) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.max(0.4, Math.hypot(dx, dz)), k = power * (1.1 - (0.5 * d) / wide);
      this.hit(f, harm);
      if (!still(f)) this.w.horde.toss(f, (dx / d) * k * (0.6 + rand() * 0.5), k * (0.5 + rand() * 0.45), (dz / d) * k * (0.6 + rand() * 0.5));
    }
    this.hurtTitan(x, z, r, harm * 2);
    return near;
  }
  hurtTitan(x: number, z: number, r: number, harm: number): void {
    const { titan } = this.w;
    if (titan.there && Math.hypot(titan.at.x - x, titan.at.y - z) - 6 < r * this.area) titan.hurt(harm * this.damage);
  }
  trail(f: Foe, kind: "rock" | "water"): void {
    this.trails.push({ f, kind });
  }
  leave(kind: Leftover["kind"], x: number, z: number, r: number, t: number, dx = 0, dz = 0): void {
    const near = kind === "orb" ? undefined : this.left.find((l) => l.kind === kind && Math.hypot(l.x - x, l.z - z) < l.r * 0.8);
    if (near) (near.t = Math.max(near.t, t)), (near.r = Math.min(near.r + 0.12, r * 1.5));
    else if (this.left.filter((l) => l.kind === kind).length < (kind === "orb" ? 7 : 5)) this.left.push({ kind, x, z, dx, dz, r: r * this.area, t, tick: 0, seed: rand() });
  }

  // ---- storms and whirlwinds ----

  /** An element has reached a place: if a storm or whirlwind is there, it gets into it. `not` is one that is there itself. */
  touch(x: number, z: number, r: number, by: ElementId, not?: Zone): void {
    for (const o of this.zones) if (o !== not && Math.hypot(o.x - x, o.z - z) < r + o.r * 0.8 && !(not && o.mix)) this.mix(o, by);
  }
  /** The same for a spray, from a point and a way. */
  sweep(x: number, z: number, angle: number, half: number, far: number, by: ElementId): void {
    for (const o of this.zones) {
      const dx = o.x - x, dz = o.z - z, ahead = dx * Math.sin(angle) + dz * Math.cos(angle), side = Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle));
      if (ahead > -o.r * 0.5 && ahead < far + o.r * 0.7 && side < o.r * 0.7 + Math.max(0, ahead) * Math.tan(Math.min(1.3, half))) this.mix(o, by);
    }
  }
  private mix(o: Zone, by: ElementId): void {
    if (o.mix === by || o.age < (o.mix ? 1.2 : 0.3)) return;
    o.mix = by;
    o.age = 0;
    this.told(o.row, by, null);
  }

  // ---- the titan ----

  primeTitan(what: Prime, seconds: number, skill: string): void {
    const { titan } = this.w, now = titan.prime;
    if (!titan.there || titan.doing === "rising" || what === "airborne") return;
    if (now !== what) {
      if (titan.set > 0 || (now === "frozen" && what !== "aflame") || (now === "baked" && what !== "wet") || (now === "grounded" && what === "charged")) return;
      if (now === "frozen") what = "wet";
      else if (now === "baked") what = "grounded";
      else if (now === "grounded" && what === "aflame") (what = "baked"), this.told("grounded", "fire", null);
      (titan.prime = what), (titan.primer = skill), (titan.set = 0.45);
    }
    titan.primed = Math.max(titan.primed, seconds);
    if (what === "frozen" || what === "baked") titan.slow = Math.max(titan.slow, seconds);
  }

  /** Set off what is on the titan. It takes a good deal more than a soldier would. */
  strikeTitan(by: ElementId, skill: string): number {
    const { titan, cards, arcs, debris, horde, stage } = this.w, on = titan.prime;
    if (!on || !titan.there || titan.set > 0 || titan.primer === skill) return 1;
    const cell = BOOK[on][by];
    (titan.prime = null), (titan.set = 0.35);
    this.told(on, by, null);
    const next: Partial<Record<Prime, Partial<Record<ElementId, Prime>>>> = { wet: { air: "frozen", earth: "grounded" }, grounded: { fire: "baked", water: "wet" }, frozen: { fire: "wet" }, baked: { water: "grounded" } }, then = next[on]?.[by];
    if (then) (titan.prime = then), (titan.primer = skill), (titan.primed = 6), (titan.slow = 3);
    if (cell.bad) return 0.35;
    titan.hurt((then ? 160 : 400) * this.damage);
    this.w.shake(0.4);
    if (!then) titan.rock();
    for (let i = 0; i < 9; i++) {
      const p = this.skin(), q = this.skin();
      if (by === "fire" || on === "aflame") cards.burst(FLAME, p.x, p.y, p.z, 7, 11, 1.2, 0.6, { grow: 0.9, drag: 3, fall: -4 });
      if (by === "water" || on === "wet") cards.burst(SPLASH, p.x, p.y, p.z, 6, 13, 0.8, 0.55, { fall: 20 });
      if (by === "lightning" || on === "charged") arcs.add(p, q, 0.7, 1, 0.2), cards.burst(SPARK, p.x, p.y, p.z, 7, 16, 0.24, 0.5, { tint: GOLD, fall: 12 });
      if (by === "earth" || on === "baked") debris.burst(p.x, p.y, p.z, 6, 10, on === "baked" ? "clay" : "rubble", 0.6, 1.9);
      if (on === "frozen") debris.burst(p.x, p.y, p.z, 9, 13, "ice", 0.6, 2);
      if (by === "air") cards.burst(VAPOUR, p.x, p.y, p.z, 4, 13, 0.9, 0.6, { grow: 1, drag: 2, see: 1 });
    }
    if (on === "baked" && by === "lightning") {
      // Clay soldiers drop off it, alive.
      const { foes } = horde, a = stage.look.angle, was = foes.length, { kills } = horde;
      horde.spawn("sword", 6, titan.at.x + Math.sin(a) * 10, titan.at.y + Math.cos(a) * 10, a, 6);
      for (const f of foes.slice(was)) horde.enlist(f, 11);
      horde.kills = kills;
    }
    return 1;
  }

  /** Somewhere on the side of the titan that the camera sees. */
  private skin(): { x: number; y: number; z: number } {
    const { titan, stage } = this.w, a = stage.look.angle, side = (rand() - 0.5) * 11;
    return { x: titan.at.x + Math.sin(a) * 6 + Math.cos(a) * side, y: 6 + rand() * 15, z: titan.at.y + Math.cos(a) * 6 - Math.sin(a) * side };
  }

  // ---- run ----

  step(dt: number): void {
    const { horde } = this.w;
    for (const o of this.zones) o.age += dt;
    let n = 0;
    const waiting: Hit[] = [], queue = this.queue;
    this.queue = [];
    for (const h of queue) {
      if ((h.wait -= dt) > 0 || n >= AT_ONCE) waiting.push(h);
      else n++, this.react(h);
    }
    this.queue = [...waiting, ...this.queue];
    const later = this.later;
    this.later = [];
    for (const l of later) if ((l.wait -= dt) <= 0) l.run();
      else this.later.push(l);
    this.left = this.left.filter((l) => this.linger(l, dt));
    this.trails = this.trails.filter((t) => this.fly(t));
    this.show(dt, horde.foes);
  }

  private fly({ f, kind }: { f: Foe; kind: "rock" | "water" }): boolean {
    if (f.state !== "thrown" || !f.fate || f.gone) return false;
    const { debris, cards, horde } = this.w;
    if (kind === "rock") {
      debris.chunks.put({ x: f.p.x, y: f.p.y, z: f.p.z }, 2.5, f.q, ROCK, 0);
      cards.add(FLAME, f.p.x, f.p.y + 1, f.p.z, (rand() - 0.5) * 3, 4, (rand() - 0.5) * 3, 0.6, 0.3, { grow: -0.3 });
    } else {
      for (let i = 0; i < 2; i++) cards.add(SPLASH, f.p.x, f.p.y, f.p.z, (rand() - 0.5) * 5, rand() * 4, (rand() - 0.5) * 5, 0.5 + rand() * 0.3, 0.35, { fall: 14 });
      for (const g of horde.within(f.p.x, f.p.z, 1.5, 3)) if (g !== f && g.state === "up" && !still(g)) this.hit(g, 24), horde.toss(g, f.v.x * 0.45 + (rand() - 0.5) * 8, 5 + rand() * 5, f.v.z * 0.45 + (rand() - 0.5) * 8);
    }
    return true;
  }

  private linger(l: Leftover, dt: number): boolean {
    const { horde, cards, debris, arcs, stage } = this.w, { clock } = stage.motion;
    if ((l.t -= dt) <= 0) return false;
    if (l.kind === "orb") {
      l.x += l.dx * 8.5 * dt;
      l.z += l.dz * 8.5 * dt;
      const y = 2.2 + Math.sin(clock * 5 + l.seed * 9) * 0.3;
      cards.show(ORB, l.x, y, l.z, 0.75, 0, l.seed, VIOLET);
      if ((l.tick -= dt) > 0) return true;
      l.tick = 0.13;
      for (const f of this.near(l.x, l.z, 4.2).filter((g) => g.hp > 0).slice(0, 2)) arcs.add({ x: l.x, y, z: l.z }, { x: f.p.x, y: f.p.y + 1.1, z: f.p.z }, 0.3, 0.4, 0.08), this.hit(f, 13), (f.stun = Math.max(f.stun, 0.25));
      this.hurtTitan(l.x, l.z, 4, 12);
      return true;
    }
    const thin = Math.min(1, l.t / 0.5), spin = l.kind !== "steam";
    for (let k = Math.min(7, l.r * 1.1) * thin * dt * 30; k > rand(); k--) {
      const a = rand() * 6.283, r = Math.sqrt(rand()) * l.r, x = l.x + Math.sin(a) * r, z = l.z + Math.cos(a) * r, v = spin ? 11 : 1;
      if (l.kind === "hail") {
        debris.fling(x, 0.6 + rand() * 3.4, z, "ice", Math.cos(a) * v, 3 + rand() * 4, -Math.sin(a) * v, 0.75);
        if (rand() < 0.4) cards.add(VAPOUR, x, 0.6 + rand() * 2, z, Math.cos(a) * v, 0.5, -Math.sin(a) * v, 0.6, 0.45, { grow: 0.8, tint: PALE, see: 1 });
      } else if (l.kind === "sand") cards.add(VAPOUR, x, 0.4 + rand() * 2.6, z, Math.cos(a) * v, 0.6, -Math.sin(a) * v, 0.6 + rand() * 0.5, 0.5, { grow: 0.7, tint: rand() < 0.5 ? SAND : DUNE, see: rand() < 0.7 ? 1 : 0 });
      else cards.add(VAPOUR, x, 0.4 + rand() * 1.4, z, (rand() - 0.5) * 2, 2 + rand() * 2, (rand() - 0.5) * 2, 0.7 + rand() * 0.6, 0.8, { grow: 0.7, tint: PALE, see: 1 });
    }
    if ((l.tick -= dt) > 0) return true;
    l.tick = 0.2;
    for (const f of horde.within(l.x, l.z, l.r, 6)) {
      this.hit(f, l.kind === "hail" ? 6 : l.kind === "sand" ? 4 : 5, 0.04);
      if (l.kind === "sand") f.stun = Math.max(f.stun, 0.45); // can't see a thing
      else if (l.kind === "hail") this.prime(f, "wet", 1.5, "hail");
    }
    this.hurtTitan(l.x, l.z, l.r / this.area, 14);
    return true;
  }

  /** Small signs of what is on whom. */
  private show(dt: number, foes: Foe[]): void {
    const { cards, arcs, debris, titan } = this.w, count = { wet: 0, volt: 0, mud: 0, ice: 0, clay: 0, burnt: 0 };
    for (const f of foes) if (f.coat) count[f.coat]++;
    const often = (k: keyof typeof count, most: number, each: number) => Math.min(each, most / Math.max(1, count[k])) * dt;
    const drip = often("wet", 70, 1.6), fizz = often("volt", 60, 2.6), glint = often("ice", 26, 0.6);
    for (const f of foes) {
      if (f.golem > 0) { if (rand() < dt * 5) this.spark(f); continue; }
      if (!f.coat || f.hp <= 0 || f.state === "down") continue;
      if (f.coat === "wet") { if (rand() < drip) cards.add(SPLASH, f.p.x + (rand() - 0.5) * 0.6, f.p.y + 0.5 + rand() * 1.2, f.p.z + (rand() - 0.5) * 0.6, 0, 0, 0, 0.13, 0.35, { fall: 12 }); }
      else if (f.coat === "volt") {
        if (rand() < fizz) this.spark(f);
        if (rand() < dt * 0.7) f.stun = Math.max(f.stun, 0.4);
      } else if (f.coat === "ice") { if (rand() < glint) cards.add(SPARK, f.p.x + (rand() - 0.5) * 0.7, f.p.y + 0.6 + rand() * 1.3, f.p.z + (rand() - 0.5) * 0.7, 0, 0.4, 0, 0.14, 0.4, { tint: PALE }); }
    }
    if (!titan.there || !titan.prime || titan.doing === "rising") return;
    if (rand() < dt * 34) {
      const p = this.skin();
      if (titan.prime === "aflame") cards.add(FLAME, p.x, p.y, p.z, 0, 5, 0, 0.9 + rand() * 0.5, 0.5, { grow: 0.5 }), titan.hurt(9);
      else if (titan.prime === "wet") cards.add(SPLASH, p.x, p.y, p.z, 0, 0, 0, 0.35, 0.6, { fall: 14 });
      else if (titan.prime === "charged") arcs.add(p, { x: p.x + (rand() - 0.5) * 4, y: p.y + (rand() - 0.5) * 4, z: p.z + (rand() - 0.5) * 4 }, 0.35, 0.5, 0.07);
      else if (titan.prime === "frozen") cards.add(VAPOUR, p.x, p.y, p.z, 0, -1.5, 0, 0.8, 0.8, { grow: 0.8, tint: PALE, see: 1 }), debris.fling(p.x, p.y, p.z, "ice", 0, 0, 0, 0.9);
      else cards.add(VAPOUR, p.x, p.y, p.z, 0, -4, 0, 0.5, 0.6, { fall: 9, tint: titan.prime === "baked" ? CLAY : MUD });
    }
  }
  private spark(f: Foe): void {
    const a = { x: f.p.x + (rand() - 0.5) * 0.9, y: f.p.y + 0.3 + rand() * 1.5, z: f.p.z + (rand() - 0.5) * 0.9 };
    this.w.arcs.add(a, { x: f.p.x + (rand() - 0.5) * 1.1, y: f.p.y + 0.3 + rand() * 1.7, z: f.p.z + (rand() - 0.5) * 1.1 }, 0.16, 0.22, 0.06);
  }
}
