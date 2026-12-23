// One hero in play, with everything that goes with them: their own World, their primary, what carries them about, the
// spells their chains set off, the charge of their ultimate and their Fury. Whoever decides what they do (keys, a gamepad, the computer or another
// page) does it through `pad` or `answer`.

import * as THREE from "three";
import { Air } from "./elements/air";
import { Earth } from "./elements/earth";
import { Fire } from "./elements/fire";
import { Light } from "./elements/light";
import { Lightning } from "./elements/lightning";
import { Shadow } from "./elements/shadow";
import { Steel } from "./elements/steel";
import { Water } from "./elements/water";
import { Fury } from "./fury";
import { GOING } from "./going";
import { Arms } from "./arms";
import { Finals } from "./finals";
import { ACTS, type Hero } from "./hero";
import type { ElementId } from "./heroes";
import { Motes } from "./motes";
import { moves, PLACES, PROC, spellOf, type Kind, type SpellId } from "./spells";
import { Triggers, type Due } from "./triggers";
import { condition } from "./combos";
import { crowd, type Cast, type Element, type Going, type World } from "./world";

const MAKE: Record<ElementId, new (w: World) => Element> = { earth: Earth, fire: Fire, water: Water, lightning: Lightning, air: Air, steel: Steel, light: Light, shadow: Shadow };
/** A skill by its place in its element. */
export type Skill = "first" | "second" | "third" | "fourth" | "ult";
/** In the order other pages know them by. */
export const SKILLS: Skill[] = ["first", "second", "ult", "third", "fourth"];
/** Where the ultimate comes after the primary and the way to get about, for casting by itself. */
export const ULT = PLACES;
/** What somebody wants a hero to do this step. `on`: which places are held down; `hit`: which were pressed, answered once, and kept a moment if they can't be yet. */
export interface Pad { mx: number; mz: number; on: boolean[]; hit: boolean[]; ult: boolean; dodge: boolean }
export const still = (): Pad => ({ mx: 0, mz: 0, on: [false, false], hit: [false, false], ult: false, dodge: false });
type Spot = { x: number; z: number };
/** How far behind the spot some spells have to begin, to be on it when they get going. */
const BEHIND: Partial<Record<SpellId, number>> = { "air.first": 4, "earth.second": 2.5, "water.second": 3, "lightning.second": 2, "shadow.second": 1.4, "fire.second": 1.6 };
/** The coefficient of whatever has none of its own. */
const PLAIN = 0.12;

export class Fighter {
  readonly world: World;
  readonly aim = new THREE.Vector3(0, 0, -10);
  readonly fury = new Fury();
  readonly pad = still();
  readonly elements = new Map<ElementId, Element>();
  readonly going = new Map<ElementId, Going>();
  readonly arms: Arms;
  readonly motes: Motes;
  readonly finals: Finals;
  readonly triggers: Triggers;
  /** Seconds to wait for each place. */
  wait = [0, 0];
  /** Which places cast by themselves, the ultimate's last. */
  auto = [false, false, false];
  /** Whether the primary is going, by place. */
  runs = [false, false];
  /** How strong the last of each element's spells was. */
  private strong = new Map<ElementId, number>();
  /** Where to look when it is not where the player points. */
  private eyes: Spot | null = null;
  private prey: Spot | null = null;
  private look = 0;
  /** The ultimate, from 0 to 1. */
  charge = 0;
  gold = 0;
  /** What common soldiers have paid in this fight. */
  paid = 0;
  /** Counted for the relics and boons that go by numbers. */
  kills = 0;
  combos = 0;
  links = 0;
  best = 0;
  /** Brakka's blood, 0 to 1. */
  rage = 0;
  /** How many stand close. */
  near = 0;
  /** Whether the player here looks through this one's eyes, so that what it does shakes the picture. */
  seen = true;
  private asked: { at: number; left: number } | null = null;
  private dodging = 0;
  private casting: { at: number; part: Skill; of: ElementId } | null = null;
  private readonly mark = { x: 0, z: 0 };
  /** Told of a skill begun here. */
  told: (part: Skill, of: ElementId, at: Spot) => void = () => {};
  /** Told of a spell set off here by a chain. */
  chained: (d: Due) => void = () => {};
  puff: (n: number, speed: number) => void = () => {};

  constructor(base: Omit<World, "hero" | "build" | "aim" | "ready" | "rest">, readonly hero: Hero) {
    this.world = Object.assign(Object.create(base) as World, {
      hero, build: hero.build, aim: this.aim, ready: (id?: SpellId) => { this.wait = this.wait.map((w, i) => (!id || hero.build.spells[i] === id ? 0 : w)); },
      rest: (id: SpellId, seconds: number) => { this.wait = this.wait.map((w, i) => (hero.build.spells[i] === id ? seconds / hero.build.haste(id) : w)); },
    });
    if (base.shake) this.world.shake = (n) => base.shake((this.seen ? n : n * 0.35) * (this.world.chained ? 0.4 : 1));
    this.world.caught = (n, how) => { this.best = Math.max(this.best, n); if (this.seen) base.caught(n, how); };
    this.world.flash = () => { if (this.seen) base.flash(); };
    this.arms = new Arms(this.world);
    this.motes = new Motes(this.world, this.arms);
    this.finals = new Finals(this.world, this.arms);
    this.triggers = new Triggers(this);
    this.arms.crescendo = (x, z) => this.triggers.all(x, z);
  }

  element(id: ElementId): Element {
    let e = this.elements.get(id);
    if (!e) this.elements.set(id, (e = new MAKE[id](this.world)));
    return e;
  }
  /** One of an element's skills. */
  skill(of: ElementId, part: Skill): Cast {
    if (part === "ult") return this.ult;
    if (!moves(part)) return this.element(of)[part];
    const g = this.going.get(of) ?? new GOING[of](this.world);
    this.going.set(of, g);
    return g[part];
  }
  /** How far off the skill in a place can be put, if it has to be put somewhere. */
  range(id: SpellId, cast: Cast): number { return (cast.spot?.far ?? (cast.act === "rush" ? 15 : 20)) * this.hero.build.far(id); }
  /** The skill in a place, if there is one, and what it is called. */
  in(i: number): { id: SpellId; of: ElementId; kind: Kind } | null { const s = spellOf(this.hero.build.spells[i]); return s ? { id: s.id, of: s.of, kind: s.kind } : null; }
  get ult(): Cast { return this.finals.of[this.hero.who.id] ?? this.element(this.hero.who.element).ult; }

  /** At the start of a fight. */
  reset(): void {
    for (const e of [...this.elements.values(), ...this.going.values()]) e.reset();
    for (const e of [this.arms, this.motes, this.finals, this.triggers]) e.reset();
    // Whatever will be set off is made ready now, and not in the middle of the fight.
    for (const { chain } of this.hero.build.chains) { const s = spellOf(chain.what.id)!; if (s.kind === "first" || s.kind === "second") this.element(s.of); }
    if (!this.hero.build.arm) this.element(spellOf(this.hero.build.primary)!.of);
    this.wait = [0, 0];
    this.runs = [false, false];
    this.eyes = this.prey = null;
    this.asked = this.casting = null;
    this.dodging = 0;
    this.rage = this.paid = 0;
    Object.assign(this.pad, still());
    this.fury.floor = this.hero.build.relic("drum") ? 2 : 0;
    this.fury.rate = 1 + this.hero.build.stat.fury;
    this.fury.reset();
    if (this.hero.build.has("encore")) this.charge = Math.max(this.charge, 0.5);
  }

  gain(n: number): void { this.charge = Math.min(1, this.charge + n * (1 + this.hero.build.stat.ult)); }
  hurry(seconds: number): void { this.wait = this.wait.map((w) => Math.max(0, w - seconds)); }

  /** Begin what is in a place, if it can be begun. Without a spot it goes where the player points. */
  use(i: number, spot?: Spot): boolean {
    const { hero } = this, s = i === ULT ? null : this.in(i);
    if (!hero.alive || hero.act || hero.roll || (i === ULT ? this.charge < 1 : !s || s.kind === "held" || this.wait[i] > 0)) return false;
    const of = s?.of ?? hero.who.element, part = (s?.kind ?? "ult") as Skill, { trip } = hero;
    // On the way somewhere they can only set out again; on their own feet some can cast as well. Nobody walks out of a chain.
    if (trip && (trip.way === "line" || (!moves(part) && !(trip.free && trip.way === "walk")))) return false;
    if (moves(part) && hero.bound) return false;
    const skill = this.skill(of, part);
    this.asked = null;
    this.eyes = spot ?? null;
    const at = this.reach(s ? this.range(s.id, skill) : skill.spot?.far ?? 20, spot);
    this.answer(part, of, at, !!spot);
    this.casting!.at = i;
    this.told(part, of, at);
    if (s) this.wait[i] = skill.wait / hero.build.haste(s.id);
    else this.charge = 0;
    return true;
  }
  /** Play a skill, wherever it was begun. */
  answer(part: Skill, of: ElementId, at: Spot, light = false): void {
    const { hero } = this, skill = this.skill(of, part);
    this.casting = { at: -1, part, of };
    Object.assign(this.mark, at);
    hero.begin(skill.act, at, light);
    if (part === "ult") hero.grace = Math.max(hero.grace, 1.3);
    if (!hero.mine) hero.yaw = Math.atan2(at.x - hero.p.x, at.z - hero.p.z) || hero.yaw;
  }

  /** The pointer's spot, or as near to it as a skill can reach. */
  reach(far: number, aim: Spot = this.aim): Spot {
    const { hero, world } = this, x = aim.x - hero.p.x, z = aim.z - hero.p.z, k = Math.min(1, far / (Math.hypot(x, z) || 1)), at = { x: hero.p.x + x * k, z: hero.p.z + z * k }, { boss } = world;
    if (!boss.there) return at;
    // Not underneath the boss, where nobody would see it, but against the side of it that faces the camera.
    const a = world.stage.look.angle, s = Math.sin(a), c = Math.cos(a), g = boss.girth, tx = at.x - boss.at.x, tz = at.z - boss.at.y;
    if (Math.hypot(tx, tz) < g) { const side = tx * c - tz * s, edge = Math.sqrt(Math.max(0, g * g - side * side)), front = tx * s + tz * c; at.x += s * (edge - front); at.z += c * (edge - front); }
    return at;
  }

  dodge(mx: number, mz: number): boolean {
    const { hero } = this, cut = hero.act && !hero.act.done ? this.casting : null;
    if (!hero.dodge(mx, mz)) return false;
    this.dodging = 0;
    // It never went off, so it is not spent.
    if (cut) { if (cut.at === ULT) this.charge = 1; else if (cut.at >= 0) this.wait[cut.at] = 0; }
    this.asked = null;
    this.puff(7, 4);
    this.world.sound("roll", hero.p.x, hero.p.z, 0.6);
    return true;
  }

  /** The way to look: at whatever a spell has found for itself, or where the player points. */
  get face(): number { const { p } = this.hero, to = this.eyes ?? this.aim; return Math.atan2(to.x - p.x, to.z - p.z); }

  /** Whom a spell that casts itself would go for: the thickest crowd in its reach, those with something to set off first, or those without anything on them. */
  private find(far: number, part: "prime" | "detonate" | "both", r = 4): (Spot & { n: number }) | null {
    const { p } = this.hero;
    return crowd(this.world, p.x, p.z, far, r, (f) => { const on = condition(f) !== null; return (f.big ? 5 : 1) * (part === "detonate" ? (on ? 2 : 0.8) : part === "prime" ? (on ? 0.4 : 1) : 1); });
  }
  /** Cast whatever is set to cast itself and has somebody to go for. */
  private itself(dt: number, manual: boolean): void {
    const { hero, auto, world, pad } = this, { boss } = world, free = !hero.act && !hero.roll && !hero.trip && hero.alive;
    const big = (f: Spot & { n: number }) => f.n >= 4 || (boss.open && Math.hypot(boss.at.x - f.x, boss.at.y - f.z) < 1);
    if ((this.look -= dt) <= 0) {
      this.look = 0.12;
      // The held ones all go one way, so they share a target: the nearest thing worth the while.
      const far = Math.max(0, auto[0] ? spellOf(hero.build.primary)!.far : 0);
      this.prey = far ? this.find(far, "both", 2.5) : null;
      if (free && !this.asked) for (const i of [ULT, 1]) {
        if (!auto[i]) continue;
        if (i === ULT) {
          if (this.charge < 1) continue;
          const c = this.find(20, "both", 8);
          if (c && (c.n >= 14 || boss.open) && this.use(ULT, c)) break;
          continue;
        }
        const s = this.in(i);
        if (!s || s.kind === "held" || this.wait[i] > 0) continue;
        const { far, part } = spellOf(s.id)!, c = this.find(far * 0.95, part, 4.5);
        if (c && big(c) && this.use(i, c)) break;
        // Nothing thick enough: whoever is near will do, after a while.
        if (c && Math.hypot(c.x - hero.p.x, c.z - hero.p.z) < 9 && Math.random() < 0.12 && this.use(i, c)) break;
      }
    }
    if (!hero.act) this.eyes = !manual && this.prey && !pad.on.some(Boolean) ? this.prey : null;
  }

  /** Everything this hero does in a step but walking. Call with the horde's `by` set to their slot. */
  step(dt: number, live: boolean): void {
    const { hero, pad, world } = this, { build } = hero;
    if (hero.mine) {
      if (live) {
        for (let i = 0; i < PLACES; i++) if ((pad.hit[i] || (pad.on[i] && this.wait[i] <= 0)) && this.in(i) && this.in(i)!.kind !== "held") this.asked = { at: i, left: 0.65 };
        if (pad.ult) this.asked = { at: ULT, left: 0.65 };
        if (pad.dodge && hero.bound) hero.bound.left -= 0.75, this.puff(5, 5), world.sound("nick", hero.p.x, hero.p.z, 0.7);
        else if (pad.dodge) this.dodging = 0.3;
      }
      pad.hit.fill(false);
      pad.ult = pad.dodge = false;
      if (this.dodging > 0) this.dodge(pad.mx, pad.mz), (this.dodging -= dt);
      if (this.asked) this.use(this.asked.at);
      if (this.asked && (this.asked.left -= dt) <= 0) this.asked = null;
      const by = [pad.on[0], false], manual = by[0];
      if (live) this.itself(dt, manual);
      const free = live && hero.alive && !hero.act && !hero.roll && (!hero.trip || hero.trip.free);
      this.runs = by.map((on, i) => free && i === 0 && (on || (this.auto[i] && !!this.prey)));
      hero.spraying = this.runs.some(Boolean);
    } else if (!hero.spraying) this.runs.fill(false);
    this.wait = this.wait.map((w) => Math.max(0, w - dt));
    this.rage = Math.max(0, this.rage - dt * 0.12);
    hero.swift = 2.6;

    const { act } = hero, { horde } = world;
    if (act && !act.done && act.t >= ACTS[act.move].at && this.casting) {
      act.done = true;
      const { part, of } = this.casting, skill = this.skill(of, part), { area, damage } = part === "ult" ? build.ult : build.moving, at = { ...this.mark }, { yaw } = hero;
      this.strong.set(of, damage);
      this.under(of, part === "ult" ? PLAIN : PROC[build.move] ?? PLAIN, damage, () => skill.cast(at, yaw, area, damage));
    }
    // The primary: a weapon, or a stream of the hero's own element.
    const on = this.runs[0], { arm } = build, native = spellOf(build.primary)!, { area, damage } = build.strike();
    if (on) hero.pose = arm?.pose ?? this.element(native.of).held?.pose ?? "pour";
    this.under(build.strikes[0], PLAIN, damage, () => this.arms.hold(dt, on, 1 + this.rage * 0.8), true);
    hero.doubles = this.arms.doubles;
    this.under(build.strikes[0], PLAIN, damage, () => this.arms.step(dt));
    for (const [id, e] of this.elements) {
      if (e.held) this.under(id, PLAIN, damage, () => e.held!.hold(dt, on && !arm && id === native.of, area, damage), true);
      this.under(id, PLAIN, this.strong.get(id) ?? damage, () => e.step(dt));
    }
    for (const [id, g] of this.going) this.under(id, PROC[build.move] ?? PLAIN, this.strong.get(id) ?? damage, () => g.step(dt));
    this.under("steel", PLAIN, damage, () => { this.motes.step(dt); this.finals.step(dt); });
    if (hero.mine) for (const d of this.triggers.step(dt)) {
      this.release(d);
      this.chained(d);
      if (build.has("echo") && Math.random() < 0.25) world.combos.after(0.22, () => { this.release(d); this.chained(d); });
      if (build.has("ward")) hero.shield = Math.max(hero.shield, Math.min(60, hero.shield + 3));
      if (build.relic("bead") && this.triggers.cast % 4 === 0) hero.heal(4), (hero.shield = Math.max(hero.shield, Math.min(40, hero.shield + 3)));
    }
    if (hero.mine) this.fury.step(dt);
  }

  /** Do something with the horde knowing what it is made of. */
  private under(of: ElementId, coef: number, scale: number, run: () => void, main = false): void {
    const { horde } = this.world, was = [horde.of, horde.coef, horde.scale, horde.main] as const;
    (horde.of = of), (horde.coef = coef), (horde.scale = Math.max(0.05, scale)), (horde.main = main);
    run();
    [horde.of, horde.coef, horde.scale, horde.main] = was;
  }

  /** Cast a spell somewhere, as a chain does: as if the hero stood there. */
  release(d: Due): void {
    const { hero, world } = this, s = spellOf(d.id)!, { area, damage } = hero.build.cast(d.id, d.n, d.deep), at = { x: d.x, z: d.z }, { horde } = world, by = horde.by;
    horde.by = hero.slot;
    this.triggers.went(s.of, d.deep + 1);
    this.strong.set(s.of, damage);
    this.under(s.of, PROC[d.id] ?? PLAIN, damage, () => {
      if (s.kind === "mote" || s.kind === "dart") return this.motes.cast(d.id, at, d.yaw, area, damage);
      const back = BEHIND[d.id] ?? 0, there = Object.assign(Object.create(hero) as Hero, { p: new THREE.Vector3(d.x - Math.sin(d.yaw) * back, 0, d.z - Math.cos(d.yaw) * back), yaw: d.yaw, big: 1, heal: (n: number) => hero.heal(n) });
      const element = this.element(s.of);
      world.hero = there;
      world.chained = true;
      element[s.kind as "first" | "second"].cast(at, d.yaw, area, damage);
      world.hero = hero;
      world.chained = false;
    });
    horde.by = by;
  }

  rolled(from: Spot): void {
    const { build } = this.hero, some: [string, ElementId][] = [["cinders", "fire"], ["static", "lightning"]];
    for (const [id, of] of some) if (build.has(id)) this.under(of, 0.15, 1, () => this.element(of).rolled?.(from));
  }
}
