// One hero in play, with everything that goes with them: their own World, their elements, the waits on their skills, the
// charge of their ultimate and their Fury. Whoever decides what they do (keys, a gamepad, the computer or another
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
import { ACTS, type Hero } from "./hero";
import type { ElementId } from "./heroes";
import type { Cast, Element, World } from "./world";

const MAKE: Record<ElementId, new (w: World) => Element> = { earth: Earth, fire: Fire, water: Water, lightning: Lightning, air: Air, steel: Steel, light: Light, shadow: Shadow };
export type Slot = "first" | "second" | "ult";
export const SLOTS: Slot[] = ["first", "second", "ult"];
/** What somebody wants a hero to do this step. The asks are answered once, and kept a moment if they can't be yet. */
export interface Pad {
  mx: number; mz: number; hold: boolean;
  first: boolean; second: boolean; ult: boolean; dodge: boolean;
  /** Which of their elements to change to: a place in the list, or -1. */
  swap: number;
}
export const still = (): Pad => ({ mx: 0, mz: 0, hold: false, first: false, second: false, ult: false, dodge: false, swap: -1 });
/** Swings a second of a weapon in hands that have not killed yet. */
const SWINGS = 1.45;

export class Fighter {
  readonly world: World;
  readonly aim = new THREE.Vector3(0, 0, -10);
  readonly fury = new Fury();
  readonly pad = still();
  readonly elements = new Map<ElementId, Element>();
  wait = new Map<ElementId, { first: number; second: number }>();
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
  private asked: { slot: Slot; left: number } | null = null;
  private dodging = 0;
  private casting: { slot: Slot; of: ElementId } | null = null;
  private readonly mark = { x: 0, z: 0 };
  /** Told of a skill begun here. */
  told: (slot: Slot, of: ElementId, at: { x: number; z: number }) => void = () => {};
  puff: (n: number, speed: number) => void = () => {};

  constructor(base: Omit<World, "hero" | "build" | "aim" | "ready">, readonly hero: Hero) {
    this.world = Object.assign(Object.create(base) as World, {
      hero, build: hero.build, aim: this.aim, ready: (slot: "first" | "second") => { for (const w of this.wait.values()) w[slot] = 0; },
    });
    if (base.shake) this.world.shake = (n) => base.shake(this.seen ? n : n * 0.35);
    this.world.caught = (n, how) => { this.best = Math.max(this.best, n); if (this.seen) base.caught(n, how); };
    this.world.flash = () => { if (this.seen) base.flash(); };
  }

  element(id: ElementId): Element {
    let e = this.elements.get(id);
    if (!e) this.elements.set(id, (e = new MAKE[id](this.world)));
    return e;
  }
  waits(id: ElementId): { first: number; second: number } {
    let w = this.wait.get(id);
    if (!w) this.wait.set(id, (w = { first: 0, second: 0 }));
    return w;
  }
  get now(): Element { return this.element(this.hero.element); }
  get ult(): Cast { return this.element(this.hero.who.element).ult; }

  /** At the start of a fight. */
  reset(): void {
    for (const e of this.elements.values()) e.reset();
    for (const w of this.wait.values()) w.first = w.second = 0;
    this.asked = this.casting = null;
    this.dodging = 0;
    this.rage = this.paid = 0;
    Object.assign(this.pad, still());
    this.fury.floor = this.hero.build.relic("drum") ? 2 : 0;
    this.fury.rate = 1 + this.hero.build.stat.fury;
    this.fury.reset();
    this.hero.pose = this.now.held.pose;
    if (this.hero.build.has("encore")) this.charge = Math.max(this.charge, 0.5);
  }

  choose(i: number): boolean {
    const { hero } = this, id = hero.attuned[i];
    if (!id || id === hero.element) return false;
    hero.element = id;
    hero.pose = this.now.held.pose;
    this.puff(14, 6);
    return true;
  }

  gain(n: number): void { this.charge = Math.min(1, this.charge + n * (1 + this.hero.build.stat.ult)); }
  hurry(seconds: number): void { for (const w of this.wait.values()) (w.first = Math.max(0, w.first - seconds)), (w.second = Math.max(0, w.second - seconds)); }

  /** Begin a skill, if it can be begun. */
  use(slot: Slot): boolean {
    const { hero } = this, of = slot === "ult" ? hero.who.element : hero.element, skill = this.element(of)[slot];
    if (!hero.alive || hero.act || hero.roll || (slot === "ult" ? this.charge < 1 : this.waits(of)[slot] > 0)) return false;
    this.asked = null;
    const at = this.reach(skill.spot?.far ?? (skill.act === "rush" ? 15 : 20));
    this.answer(slot, of, at);
    this.told(slot, of, at);
    if (slot === "ult") this.charge = 0;
    else this.waits(of)[slot] = skill.wait / (1 + hero.build.stat.haste);
    return true;
  }
  /** Play a skill, wherever it was begun. */
  answer(slot: Slot, of: ElementId, at: { x: number; z: number }): void {
    const { hero } = this, skill = this.element(of)[slot];
    this.casting = { slot, of };
    Object.assign(this.mark, at);
    hero.begin(skill.act, at);
    if (slot === "ult") hero.grace = Math.max(hero.grace, 1.3);
    if (!hero.mine) hero.yaw = Math.atan2(at.x - hero.p.x, at.z - hero.p.z) || hero.yaw;
  }

  /** The pointer's spot, or as near to it as a skill can reach. */
  reach(far: number): { x: number; z: number } {
    const { hero, aim, world } = this, x = aim.x - hero.p.x, z = aim.z - hero.p.z, k = Math.min(1, far / (Math.hypot(x, z) || 1)), at = { x: hero.p.x + x * k, z: hero.p.z + z * k }, { boss } = world;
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
    if (cut) { if (cut.slot === "ult") this.charge = 1; else this.waits(cut.of)[cut.slot] = 0; }
    this.asked = null;
    this.puff(7, 4);
    this.world.sound("roll", hero.p.x, hero.p.z, 0.6);
    return true;
  }

  /** Everything this hero does in a step but walking. Call with the horde's `by` set to their slot. */
  step(dt: number, live: boolean): void {
    const { hero, pad, world } = this, { build } = hero;
    if (hero.mine) {
      if (live) {
        for (const slot of SLOTS) if (pad[slot]) this.asked = { slot, left: 0.65 };
        if (pad.dodge) this.dodging = 0.3;
        if (pad.swap >= 0) this.choose(pad.swap);
      }
      pad.first = pad.second = pad.ult = pad.dodge = false;
      pad.swap = -1;
      if (this.dodging > 0) this.dodge(pad.mx, pad.mz), (this.dodging -= dt);
      hero.spraying = live && hero.alive && !hero.act && !hero.roll && pad.hold;
      if (this.asked) this.use(this.asked.slot);
      if (this.asked && (this.asked.left -= dt) <= 0) this.asked = null;
    }
    for (const w of this.wait.values()) (w.first = Math.max(0, w.first - dt)), (w.second = Math.max(0, w.second - dt));
    this.rage = Math.max(0, this.rage - dt * 0.12);
    hero.swift = SWINGS * (1 + this.rage * 0.9) * (1 + build.stat.haste * 0.4);

    const { act } = hero;
    if (act && !act.done && act.t >= ACTS[act.move].at && this.casting) {
      act.done = true;
      const { slot, of } = this.casting, skill = this.element(of)[slot], { area, damage } = build.skill(of, slot), at = { ...this.mark }, { yaw } = hero;
      skill.cast(at, yaw, area, damage);
      if (slot !== "ult" && build.has("ward")) hero.shield = Math.max(hero.shield, Math.min(70, hero.shield + 14));
      if (slot === "first" && build.has("echo")) world.combos.after(0.42, () => skill.cast(at, yaw, area, damage * 0.6));
    }
    const { area, damage } = build.skill(hero.element, "held");
    this.now.held.hold(dt, hero.spraying, area, damage);
    for (const [id, e] of this.elements) {
      if (id !== hero.element) e.held.hold(dt, false, 1, 1);
      e.step(dt);
    }
    if (hero.mine) this.fury.step(dt);
  }

  rolled(from: { x: number; z: number }): void {
    for (const id of this.hero.attuned) this.elements.get(id)?.rolled?.(from);
  }
}
