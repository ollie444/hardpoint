// What is on whom, and what happens when an element meets it. Skills call `prime` to leave a condition and `detonate`
// to set one off; what each pair does is in reactions.ts. Reactions wait their turn in a queue and can set off others,
// so a crowd goes up in a ripple rather than all at once. Each belongs to whoever set it off; if somebody else had left
// the condition, that is a Link, and stronger.

import { hex, rng, type RGB } from "../pixel3d/models";
import { BOOK, type Prime, type Row } from "./book";
import { VIOLET } from "./effects";
import { FLAME, ORB, SPARK, SPLASH, VAPOUR } from "./gl";
import type { ElementId } from "./heroes";
import { still, type Coat, type Foe } from "./horde";
import { REACT } from "./reactions";
import type { World } from "./world";
import { signedBy } from "./spells";


const rand = rng(79);
export const SOUL: RGB = hex("#a45cf0");
const GOLD: RGB = hex("#ffe45c"), PALE: RGB = hex("#e8f8ff"), MUD: RGB = hex("#6b4630"), CLAY: RGB = hex("#c9744c"), SAND: RGB = hex("#dcbd84"), DUNE: RGB = hex("#b98f58"), ROCK: RGB = hex("#8f8078");
/** How many go off in one step, and how many times one can set off another. */
const AT_ONCE = 22, DEEP = 4;
/** The coefficient of a combo's blows, and by the second of what one leaves behind. */
const COMBO = 0.1, LEFT = 0.02;

/** What is on a soldier, leaving aside where it is. */
export function condition(f: Foe): Prime | null {
  return f.coat === "gold" ? "judged" : f.coat === "curse" ? "cursed" : f.coat === "ice" ? "frozen" : f.coat === "clay" ? "baked" : f.burn > 0 ? "aflame" : f.coat === "wet" ? "wet" : f.coat === "mud" ? "grounded" : f.coat === "volt" ? "charged" : null;
}
const flying = (f: Foe) => f.state === "thrown" && f.p.y > 1.8 && !f.struck && (f.hp > 0 || f.lifter !== "");

/** A storm or a whirlwind, which an element can get into. */
export interface Zone { row: "storm" | "whirl"; by: number; x: number; z: number; r: number; mix: ElementId | null; age: number }

/** One reaction about to happen. */
export interface Hit { f: Foe; on: Prime; by: ElementId; skill: string; dx: number; dz: number; gen: number; wait: number; owner: number; link: boolean }
/** Something a reaction leaves behind for a while. */
interface Leftover { kind: "hail" | "sand" | "orb" | "steam" | "rot"; by: number; x: number; z: number; dx: number; dz: number; r: number; t: number; tick: number; seed: number }

const WHAT: Record<Leftover["kind"], ElementId> = { hail: "water", sand: "earth", orb: "lightning", steam: "fire", rot: "shadow" };

export class Combos {
  readonly zones: Zone[] = [];
  /** Told of every reaction, and whose it was. */
  told: (row: Row, by: ElementId, f: Foe | null, owner: number, link: boolean) => void = () => {};
  /** Area and damage of the reactions somebody sets off. */
  tune: (owner: number, skill?: string) => { area: number; damage: number } = () => ({ area: 1, damage: 1 });
  /** How many times faster than at first somebody's spell primes. */
  rate: (owner: number, spell: string) => number = () => 1;
  /** Whether a detonation leaves the condition where it was. */
  sticks: (owner: number) => boolean = () => false;
  /** How much harder a Link hits than the same combo alone. */
  linked: (owner: number) => number = () => 1.5;
  private now = { area: 1, damage: 1 };
  private queue: Hit[] = [];
  private later: { wait: number; run: () => void; by: number; of: ElementId; coef: number; main: boolean }[] = [];
  private left: Leftover[] = [];
  /** Soldiers drawn with something extra as they fly. */
  private trails: { f: Foe; kind: "rock" | "water" }[] = [];

  constructor(readonly w: Omit<World, "hero" | "build" | "aim" | "ready" | "rest">) {
    w.horde.under = (f) => {
      const stain = w.pools.under(f.p.x, f.p.z);
      if (!stain) return;
      if (f.golem <= 0) this.prime(f, stain === "mud" ? "grounded" : "wet", 2.2, "pool");
    };
    // A statue that lands hard breaks.
    w.horde.broke = (f) => this.react({ f, on: f.coat === "ice" ? "frozen" : "baked", by: "earth", skill: "fall", dx: 0, dz: 0, gen: 1, wait: 0, owner: f.by, link: false });
  }

  reset(): void {
    this.queue = [];
    this.later = [];
    this.left = [];
    this.trails = [];
    this.zones.length = 0;
  }

  get area(): number { return this.now.area; }
  get damage(): number { return this.now.damage; }
  /** Do something as somebody: what it hurts is their doing, and as strong as they are. */
  as(owner: number, link: boolean, run: () => void, skill?: string, of = this.w.horde.of, coef = COMBO, main = false): void {
    const { horde } = this.w, by = horde.by, { deep, of: made, coef: each, main: first } = horde, was = this.now, t = this.tune(owner, skill);
    const linked = horde.link;
    horde.by = owner;
    horde.deep = true;
    horde.link = link;
    horde.of = of;
    horde.coef = coef;
    horde.main = main;
    this.now = link ? { area: t.area * 1.15, damage: t.damage * this.linked(owner) } : t;
    run();
    this.now = was;
    horde.by = by;
    horde.deep = deep;
    horde.link = linked;
    horde.of = made;
    horde.coef = each;
    horde.main = first;
  }
  /** How much of its show each reaction can afford when many go off together. */
  get rich(): number { return this.queue.length > 60 ? 0.3 : this.queue.length > 25 ? 0.55 : 1; }

  // ---- priming ----

  /** Leave something on a soldier. It takes the place of what was there, but mud bakes, ice melts and clay softens. */
  prime(f: Foe, what: Prime, seconds: number, skill: string): void {
    if (f.due || f.golem > 0 || f.gone || f.hp <= 0 || f.poise === Infinity) return;
    const now = condition(f);
    if (now === what) {
      if (what === "aflame") f.burn = Math.max(f.burn, seconds);
      else f.coated = Math.max(f.coated, seconds);
      if (!still(f)) f.slow = Math.max(f.slow, what === "wet" ? 1.5 : what === "grounded" ? seconds : 0);
      return;
    }
    if ((now && f.set > 0) || !this.soaks(f, skill, f.big ? 0.6 : 1)) return;
    if (now === "frozen") {
      if (what !== "aflame") return;
      what = "wet";
    } else if (now === "baked") {
      if (what !== "wet") return;
      what = "grounded";
    } else if (now === "grounded") {
      if (what === "charged") return;
      if (what === "aflame") (what = "baked"), this.told("grounded", "fire", f, this.w.horde.by, false);
    } else if (what === "aflame" && now === "wet") this.w.cards.add(VAPOUR, f.p.x, f.p.y + 1.4, f.p.z, 0, 3, 0, 0.4, 0.5, { grow: 1, tint: PALE, see: 1 });
    this.put(f, what, seconds, skill);
    if (what === "wet" || what === "grounded") f.slow = Math.max(f.slow, what === "wet" ? 1.5 : seconds);
  }

  /** A spell primes by building up: each touch adds to it, and the readier the spell, the more. Everything else primes at once. */
  private soaks(on: { soak: number; soaked: number; seed: number }, skill: string, k: number): boolean {
    const s = signedBy(skill);
    if (!s?.rate) return true;
    const { clock } = this.w.stage.motion, gap = clock - on.soaked;
    on.soaked = clock;
    on.soak = (gap > 3 ? 0 : on.soak) + s.rate * k * this.rate(this.w.horde.by, s.id) * (s.kind === "held" ? Math.min(gap, 0.15) * 2.6 : Math.min(1, gap * 1.6));
    if (on.soak < 0.06 + 0.94 * ((on.seed * 7.3) % 1)) return false;
    on.soak = 0;
    return true;
  }

  /** Put it on, whatever was there. */
  put(f: Foe, what: Prime, seconds: number, skill: string): void {
    this.clean(f);
    f.primer = skill;
    f.primed = this.w.horde.by;
    f.set = 0.45;
    if (what === "aflame") (f.burn = seconds), (f.heat = Math.max(f.heat, 15));
    else if (what !== "airborne") (f.coat = ({ wet: "wet", grounded: "mud", charged: "volt", frozen: "ice", baked: "clay", judged: "gold", cursed: "curse" } as const)[what]), (f.coated = seconds);
    if (what === "judged") f.frail = Math.max(f.frail, seconds);
    if (what === "frozen" || what === "baked") this.w.horde.cancel(f), (f.slow = 0), (f.pushed = 0);
  }
  private clean(f: Foe): void {
    if (f.coat === "gold") f.frail = 0;
    f.coat = null;
    f.coated = f.burn = f.heat = 0;
    f.primer = "";
  }

  /** Whether somebody is burning. */
  lit(f: Foe): boolean { return condition(f) === "aflame"; }

  // ---- detonating ----

  /** Set off whatever is on a soldier. Returns how much of the skill's own harm gets through: less when it was a mistake. */
  detonate(f: Foe, by: ElementId, skill: string, dx = 0, dz = 0, gen = 0): number {
    if (f.golem > 0 || f.gone || gen > DEEP) return 1;
    const owner = this.w.horde.by, on = f.due ? null : condition(f), wait = gen ? 0.05 + rand() * 0.09 : rand() * 0.07;
    let through = 1;
    if (on && f.primer !== skill) {
      f.due = true;
      this.queue.push({ f, on, by, skill, dx, dz, gen, wait, owner, link: f.primed >= 0 && f.primed !== owner && owner >= 0 && !BOOK[on][by].bad });
      if (BOOK[on][by].bad) through = 0.35;
    }
    if (flying(f) && f.lifter !== skill) {
      f.struck = true;
      this.queue.push({ f, on: "airborne", by, skill, dx, dz, gen, wait: wait + (on ? 0.12 : 0), owner, link: f.by >= 0 && f.by !== owner && owner >= 0 && f.lifter !== "chain" });
    }
    return through;
  }

  private react(h: Hit): void {
    const { f, on, by } = h;
    if (on !== "airborne") {
      f.due = false;
      if (condition(f) === on) {
        if (!BOOK[on][by].bad && h.gen === 0 && f.hp > 0 && this.sticks(h.owner)) f.primer = "";
        else this.clean(f);
      }
    }
    if (f.gone) return;
    this.told(on, by, f, h.owner, h.link);
    this.as(h.owner, h.link, () => REACT[on][by](this, h), h.skill, by);
  }

  /** Do something a little later. */
  after(wait: number, run: () => void): void {
    if (this.later.length < 400) this.later.push({ wait, run, by: this.w.horde.by, of: this.w.horde.of, coef: this.w.horde.coef, main: this.w.horde.main });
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
    this.hurtBoss(x, z, r, harm * 2);
    return near;
  }
  hurtBoss(x: number, z: number, r: number, harm: number): void {
    const { boss } = this.w;
    if (boss.open && Math.hypot(boss.at.x - x, boss.at.y - z) - boss.girth < r * this.area) boss.hurt(harm * this.damage);
  }
  trail(f: Foe, kind: "rock" | "water"): void {
    this.trails.push({ f, kind });
  }
  leave(kind: Leftover["kind"], x: number, z: number, r: number, t: number, dx = 0, dz = 0): void {
    const near = kind === "orb" ? undefined : this.left.find((l) => l.kind === kind && Math.hypot(l.x - x, l.z - z) < l.r * 0.8);
    if (near) (near.t = Math.max(near.t, t)), (near.r = Math.min(near.r + 0.12, r * 1.5));
    else if (this.left.filter((l) => l.kind === kind).length < (kind === "orb" ? 7 : 5)) this.left.push({ kind, by: this.w.horde.by, x, z, dx, dz, r: r * this.area, t, tick: 0, seed: rand() });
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
    this.told(o.row, by, null, this.w.horde.by, o.by !== this.w.horde.by && o.by >= 0);
    this.w.sound("mix", o.x, o.z);
  }

  // ---- the boss ----

  primeBoss(what: Prime, seconds: number, skill: string): void {
    const { boss } = this.w, now = boss.prime;
    if (!boss.open || what === "airborne") return;
    if (now !== what) {
      if (boss.set > 0 || (now === "frozen" && what !== "aflame") || (now === "baked" && what !== "wet") || (now === "grounded" && what === "charged") || !this.soaks(boss, skill, 0.55)) return;
      if (now === "frozen") what = "wet";
      else if (now === "baked") what = "grounded";
      else if (now === "grounded" && what === "aflame") (what = "baked"), this.told("grounded", "fire", null, this.w.horde.by, false);
      (boss.prime = what), (boss.primer = skill), (boss.primedBy = this.w.horde.by), (boss.set = 0.45);
    }
    boss.primed = Math.max(boss.primed, seconds);
    if (what === "frozen" || what === "baked") boss.slow = Math.max(boss.slow, seconds);
  }

  /** Set off what is on the boss. It takes a good deal more than a soldier would. */
  strikeBoss(by: ElementId, skill: string): number {
    const { boss, cards, arcs, debris, horde } = this.w, on = boss.prime;
    if (!on || !boss.open || boss.set > 0 || boss.primer === skill) return 1;
    const cell = BOOK[on][by], owner = horde.by, link = !cell.bad && boss.primedBy >= 0 && boss.primedBy !== owner;
    (boss.prime = null), (boss.set = 0.35);
    this.told(on, by, null, owner, link);
    const next: Partial<Record<Prime, Partial<Record<ElementId, Prime>>>> = { wet: { air: "frozen", earth: "grounded" }, grounded: { fire: "baked", water: "wet" }, frozen: { fire: "wet" }, baked: { water: "grounded" } }, then = next[on]?.[by];
    if (then) (boss.prime = then), (boss.primer = skill), (boss.primed = 6), (boss.slow = 3);
    if (cell.bad) return 0.35;
    const deep = horde.deep;
    horde.deep = true;
    boss.hurt((then ? 160 : 400) * this.tune(owner, skill).damage * (link ? this.linked(owner) : 1));
    horde.deep = deep;
    this.w.shake(0.4);
    if (!then) boss.rock();
    for (let i = 0; i < 9; i++) {
      const p = this.skin(), q = this.skin();
      if (by === "fire" || on === "aflame") cards.burst(FLAME, p.x, p.y, p.z, 7, 11, 1.2, 0.6, { grow: 0.9, drag: 3, fall: -4 });
      if (by === "water" || on === "wet") cards.burst(SPLASH, p.x, p.y, p.z, 6, 13, 0.8, 0.55, { fall: 20 });
      if (by === "lightning" || on === "charged") arcs.add(p, q, 0.7, 1, 0.2), cards.burst(SPARK, p.x, p.y, p.z, 7, 16, 0.24, 0.5, { tint: GOLD, fall: 12 });
      if (by === "earth" || on === "baked") debris.burst(p.x, p.y, p.z, 6, 10, on === "baked" ? "clay" : "rubble", 0.6, 1.9);
      if (on === "frozen") debris.burst(p.x, p.y, p.z, 9, 13, "ice", 0.6, 2);
      if (by === "air") cards.burst(VAPOUR, p.x, p.y, p.z, 4, 13, 0.9, 0.6, { grow: 1, drag: 2, see: 1 });
      if (by === "steel") debris.burst(p.x, p.y, p.z, 5, 14, "spark", 0.5, 1.4);
      if (by === "light" || on === "judged") arcs.add(p, { x: q.x * 2 - p.x, y: q.y + 6, z: q.z * 2 - p.z }, 0.5, 0, 0.25, GOLD), cards.burst(SPARK, p.x, p.y, p.z, 6, 12, 0.3, 0.7, { tint: GOLD, fall: -2 });
      if (by === "shadow" || on === "cursed") cards.burst(FLAME, p.x, p.y, p.z, 6, 9, 1.1, 0.7, { grow: 0.8, drag: 3, fall: -5, tint: SOUL });
    }
    return 1;
  }

  /** Somewhere on the side of the boss that the camera sees. */
  private skin(): { x: number; y: number; z: number } {
    const { boss, stage } = this.w, a = stage.look.angle, g = boss.girth, side = (rand() - 0.5) * 1.8 * g;
    return { x: boss.at.x + Math.sin(a) * g + Math.cos(a) * side, y: boss.tall * (0.2 + rand() * 0.6), z: boss.at.y + Math.cos(a) * g - Math.sin(a) * side };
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
    for (const l of later) if ((l.wait -= dt) <= 0) this.as(l.by, false, l.run, undefined, l.of, l.coef, l.main);
      else this.later.push(l);
    this.left = this.left.filter((l) => { let on = false; this.as(l.by, false, () => (on = this.linger(l, dt)), undefined, WHAT[l.kind], LEFT); return on; });
    this.trails = this.trails.filter((t) => { let on = false; this.as(t.f.by, false, () => (on = this.fly(t)), undefined, t.kind === "rock" ? "earth" : "water"); return on; });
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
      this.hurtBoss(l.x, l.z, 4, 12);
      return true;
    }
    const thin = Math.min(1, l.t / 0.5), spin = l.kind !== "steam";
    for (let k = Math.min(7, l.r * 1.1) * thin * dt * 30; k > rand(); k--) {
      const a = rand() * 6.283, r = Math.sqrt(rand()) * l.r, x = l.x + Math.sin(a) * r, z = l.z + Math.cos(a) * r, v = spin ? 11 : 1;
      if (l.kind === "hail") {
        debris.fling(x, 0.6 + rand() * 3.4, z, "ice", Math.cos(a) * v, 3 + rand() * 4, -Math.sin(a) * v, 0.75);
        if (rand() < 0.4) cards.add(VAPOUR, x, 0.6 + rand() * 2, z, Math.cos(a) * v, 0.5, -Math.sin(a) * v, 0.6, 0.45, { grow: 0.8, tint: PALE, see: 1 });
      } else if (l.kind === "rot") cards.add(FLAME, x, 0.3 + rand(), z, (rand() - 0.5) * 2, 1.5 + rand() * 2.5, (rand() - 0.5) * 2, 0.5 + rand() * 0.5, 0.8, { grow: 0.8, tint: SOUL });
      else if (l.kind === "sand") cards.add(VAPOUR, x, 0.4 + rand() * 2.6, z, Math.cos(a) * v, 0.6, -Math.sin(a) * v, 0.6 + rand() * 0.5, 0.5, { grow: 0.7, tint: rand() < 0.5 ? SAND : DUNE, see: rand() < 0.7 ? 1 : 0 });
      else cards.add(VAPOUR, x, 0.4 + rand() * 1.4, z, (rand() - 0.5) * 2, 2 + rand() * 2, (rand() - 0.5) * 2, 0.7 + rand() * 0.6, 0.8, { grow: 0.7, tint: PALE, see: 1 });
    }
    if ((l.tick -= dt) > 0) return true;
    l.tick = 0.2;
    for (const f of horde.within(l.x, l.z, l.r, 6)) {
      this.hit(f, l.kind === "hail" ? 6 : l.kind === "sand" ? 4 : 5, 0.04);
      if (l.kind === "sand") f.stun = Math.max(f.stun, 0.45); // can't see a thing
      else if (l.kind === "hail") this.prime(f, "wet", 1.5, "hail");
      else if (l.kind === "rot") this.prime(f, "cursed", 4, "rot");
    }
    this.hurtBoss(l.x, l.z, l.r / this.area, 14);
    return true;
  }

  /** Small signs of what is on whom. */
  private show(dt: number, foes: Foe[]): void {
    const { cards, arcs, debris, boss, horde } = this.w, count: Record<Coat, number> = { wet: 0, volt: 0, mud: 0, ice: 0, clay: 0, burnt: 0, gold: 0, curse: 0, shade: 0, charm: 0 };
    for (const f of foes) if (f.coat) count[f.coat]++;
    const often = (k: Coat, most: number, each: number) => Math.min(each, most / Math.max(1, count[k])) * dt;
    const drip = often("wet", 70, 1.6), fizz = often("volt", 60, 2.6), glint = often("ice", 26, 0.6), shine = often("gold", 50, 1.2), creep = often("curse", 46, 1.5);
    for (const f of foes) {
      if (f.golem > 0) {
        if (rand() < dt * 5) f.coat === "clay" ? this.spark(f) : cards.add(FLAME, f.p.x, f.p.y + 0.6 + rand(), f.p.z, 0, 2.5, 0, 0.3, 0.4, { tint: SOUL });
        continue;
      }
      if (!f.coat || f.hp <= 0 || f.state === "down") continue;
      if (f.coat === "wet") { if (rand() < drip) cards.add(SPLASH, f.p.x + (rand() - 0.5) * 0.6, f.p.y + 0.5 + rand() * 1.2, f.p.z + (rand() - 0.5) * 0.6, 0, 0, 0, 0.13, 0.35, { fall: 12 }); }
      else if (f.coat === "volt") {
        if (rand() < fizz) this.spark(f);
        if (rand() < dt * 0.7) f.stun = Math.max(f.stun, 0.4);
      } else if (f.coat === "ice") { if (rand() < glint) cards.add(SPARK, f.p.x + (rand() - 0.5) * 0.7, f.p.y + 0.6 + rand() * 1.3, f.p.z + (rand() - 0.5) * 0.7, 0, 0.4, 0, 0.14, 0.4, { tint: PALE }); }
      else if (f.coat === "gold") { if (rand() < shine) cards.add(SPARK, f.p.x + (rand() - 0.5) * 0.7, f.p.y + 0.8 + rand() * 1.4, f.p.z + (rand() - 0.5) * 0.7, 0, 2.2, 0, 0.13, 0.5, { tint: GOLD }); }
      else if (f.coat === "curse") {
        if (rand() < creep) cards.add(FLAME, f.p.x + (rand() - 0.5) * 0.5, f.p.y + 0.6 + rand() * 1.2, f.p.z + (rand() - 0.5) * 0.5, 0, 2, 0, 0.24, 0.45, { tint: SOUL });
        if (!f.due && rand() < dt * 2) this.as(f.primed, false, () => horde.hurt(f, f.big ? 12 : 5, 0), undefined, "shadow", 0.04);
      }
    }
    // Those on fire trail flames.
    let alight = 0;
    for (const f of horde.foes) if (f.burn > 0 && f.p.y > -0.2 && rand() < Math.min(0.27, 60 / (alight + 60)) * dt * 30) {
      alight++;
      cards.add(FLAME, f.p.x + (rand() - 0.5) * 0.5, f.p.y + (f.state === "up" ? 0.6 + rand() * 1.1 : rand() * 0.4), f.p.z + (rand() - 0.5) * 0.5, 0, 3 + rand() * 2.5, 0, (0.3 + rand() * 0.22) * Math.max(1, f.size * 0.8), 0.3 + rand() * 0.25, { grow: 0.5 });
    }
    if (!boss.open || !boss.prime) return;
    if (rand() < dt * 34) {
      const p = this.skin();
      if (boss.prime === "aflame") cards.add(FLAME, p.x, p.y, p.z, 0, 5, 0, 0.9 + rand() * 0.5, 0.5, { grow: 0.5 }), this.as(boss.primedBy, false, () => boss.hurt(9), undefined, "fire");
      else if (boss.prime === "wet") cards.add(SPLASH, p.x, p.y, p.z, 0, 0, 0, 0.35, 0.6, { fall: 14 });
      else if (boss.prime === "charged") arcs.add(p, { x: p.x + (rand() - 0.5) * 4, y: p.y + (rand() - 0.5) * 4, z: p.z + (rand() - 0.5) * 4 }, 0.35, 0.5, 0.07);
      else if (boss.prime === "frozen") cards.add(VAPOUR, p.x, p.y, p.z, 0, -1.5, 0, 0.8, 0.8, { grow: 0.8, tint: PALE, see: 1 }), debris.fling(p.x, p.y, p.z, "ice", 0, 0, 0, 0.9);
      else if (boss.prime === "judged") cards.add(SPARK, p.x, p.y, p.z, 0, 4, 0, 0.3, 0.6, { tint: GOLD });
      else if (boss.prime === "cursed") cards.add(FLAME, p.x, p.y, p.z, 0, 4, 0, 0.8, 0.6, { tint: SOUL }), rand() < 0.4 && this.as(boss.primedBy, false, () => boss.hurt(14), undefined, "shadow");
      else cards.add(VAPOUR, p.x, p.y, p.z, 0, -4, 0, 0.5, 0.6, { fall: 9, tint: boss.prime === "baked" ? CLAY : MUD });
    }
  }
  private spark(f: Foe): void {
    const a = { x: f.p.x + (rand() - 0.5) * 0.9, y: f.p.y + 0.3 + rand() * 1.5, z: f.p.z + (rand() - 0.5) * 0.9 };
    this.w.arcs.add(a, { x: f.p.x + (rand() - 0.5) * 1.1, y: f.p.y + 0.3 + rand() * 1.7, z: f.p.z + (rand() - 0.5) * 1.1 }, 0.16, 0.22, 0.06);
  }
}
