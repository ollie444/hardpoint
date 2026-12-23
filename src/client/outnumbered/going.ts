// Two spells of each element that carry the hero somewhere: dashes, leaps, rides, and things done at a run. The hero
// does the travelling (see Trip); what happens to everyone on the way, and where it ends, is here.

import * as THREE from "three";
import { hex, type RGB } from "../pixel3d/models";
import { BLADE_DANCE_ART, BURROW_ART, COMET_ART, FLASH_STEP_ART, GRAPNEL_ART, MIRROR_ART, NETHER_ART, RICOCHET_ART, ROCKET_ART, ROLLING_ART, SKATES_ART, SUNFALL_ART, SURF_ART, VAULT_ART, WINGS_ART, WRAITH_ART } from "./art";
import type { Prime } from "./book";
import { VIOLET, type Point } from "./effects";
import { BOLT, FLAME, ORB, SPARK, SPLASH, VAPOUR, WIND } from "./gl";
import type { Trip } from "./hero";
import type { ElementId } from "./heroes";
import { still, type Foe, type Target } from "./horde";
import { FIELD } from "./land";
import type { SpellId } from "./spells";
import { fromBoss, type Cast, type Going, type World } from "./world";

type Spot = { x: number; z: number };
interface Ride { trip: Trip; hit: Set<object>; area: number; damage: number; t: number; along(dt: number, r: Ride): void; end(r: Ride): void }

const GOLD: RGB = hex("#ffe27a"), SUN: RGB = [1.7, 1.35, 0.6], SOUL: RGB = hex("#a35cff"), DUST: RGB = hex("#cdb48c"), FROST: RGB = hex("#c9f3ff"), AIR: RGB = hex("#eef8ff"), STEEL: RGB = hex("#f1f6ff"), IRON: RGB = hex("#aeb8c8"), ROCK: RGB = hex("#8f8078"), DARK_ROCK: RGB = hex("#6d5f5c"), PLAIN: RGB = [1, 1, 1];
const UP = new THREE.Vector3(0, 1, 0);
/** Up and down again, `tall` at the top. */
const hop = (tall: number) => (k: number) => Math.sin(Math.PI * k) * tall;

abstract class Goes implements Going {
  abstract third: Cast;
  abstract fourth: Cast;
  private rides: Ride[] = [];
  constructor(protected w: World, private id: ElementId) {}

  protected far(kind: "third" | "fourth"): number { return this.w.build.far(`${this.id}.${kind}`); }
  /** A place this far ahead, within the field. */
  protected ahead(angle: number, far: number): Spot {
    const { p } = this.w.hero;
    return this.inside({ x: p.x + Math.sin(angle) * far, z: p.z + Math.cos(angle) * far });
  }
  protected inside(at: Spot): Spot { const l = Math.hypot(at.x, at.z), k = Math.min(1, (FIELD - 0.6) / (l || 1)); return { x: at.x * k, z: at.z * k }; }
  protected apart(a: Spot, b: Spot): number { return Math.hypot(a.x - b.x, a.z - b.z); }

  /** Set out, with something to do all the way and something to do at the end of it. */
  protected ride(o: Parameters<World["hero"]["go"]>[0], area: number, damage: number, along: (dt: number, r: Ride) => void, end: (r: Ride) => void = () => {}): void {
    this.rides.push({ trip: this.w.hero.go(o), hit: new Set(), area, damage, t: 0, along, end });
  }
  step(dt: number): void {
    const was = this.rides, { hero } = this.w;
    this.rides = [];
    for (const r of was) {
      r.t += dt;
      if (hero.trip === r.trip) r.along(dt, r), this.rides.push(r);
      else if (hero.alive) r.end(r);
    }
    this.tend(dt);
  }
  /** Whatever stays behind. */
  protected tend(_dt: number): void {}
  reset(): void { this.rides = []; }

  /** Strike one: whatever is on it goes off, and it flies by (vx, vy, vz) unless it is stuck fast. */
  protected strike(f: Foe, id: string, harm: number, vx: number, vy: number, vz: number, sets: boolean): void {
    const { horde, combos } = this.w;
    horde.hurt(f, harm * (sets ? combos.detonate(f, this.id, id, vx, vz) : 1), 0.13);
    if (f.gone || still(f) || !vy) return;
    horde.toss(f, vx, vy, vz);
    f.lifter = id;
  }
  /** Strike everyone about a place and throw them outwards. Returns how many. */
  protected blast(id: string, x: number, z: number, r: number, harm: number, out: number, up: number, boss: number, sets = true): number {
    const { horde, combos, rand } = this.w, near = horde.within(x, z, r, 5);
    combos.touch(x, z, r, this.id);
    for (const f of near) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.max(0.4, Math.hypot(dx, dz)), k = (1.15 - (0.5 * d) / r) * (0.6 + rand() * 0.6);
      this.strike(f, id, harm, (dx / d) * out * k, up + rand() * 5, (dz / d) * out * k, sets);
    }
    if (boss && fromBoss(this.w, x, z) < r) this.boss(id, boss, sets);
    return near.length;
  }
  protected boss(id: string, harm: number, sets: boolean): void {
    const { boss, combos } = this.w;
    boss.hurt(harm * (sets ? combos.strikeBoss(this.id, id) : 1));
    if (harm > 500) boss.rock();
  }
  /** Whoever comes within reach of the hero for the first time on this ride. */
  protected met(r: Ride, reach: number, high = 4, ahead = 0): Foe[] {
    const { hero, horde } = this.w, s = Math.sin(hero.yaw), c = Math.cos(hero.yaw);
    return horde.within(hero.p.x + s * ahead, hero.p.z + c * ahead, reach, high).filter((f) => !r.hit.has(f) && r.hit.add(f));
  }
  /** The boss, the first time it is come up against. */
  protected bumps(r: Ride, reach: number): boolean {
    const { boss, hero } = this.w;
    if (r.hit.has(boss) || fromBoss(this.w, hero.p.x, hero.p.z) > reach) return false;
    r.hit.add(boss);
    return true;
  }
  /** Everyone within `wide` of a line. */
  protected between(a: Spot, b: Spot, wide: number): Foe[] {
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    return this.w.horde.within((a.x + b.x) / 2, (a.z + b.z) / 2, l / 2 + wide, 4).filter((f) => {
      const k = Math.max(0, Math.min(1, ((f.p.x - a.x) * dx + (f.p.z - a.z) * dz) / (l * l)));
      return Math.hypot(f.p.x - a.x - dx * k, f.p.z - a.z - dz * k) < wide + f.size * 0.5;
    });
  }
  protected bossBetween(a: Spot, b: Spot, wide: number): boolean {
    for (let i = 0; i <= 4; i++) if (fromBoss(this.w, a.x + ((b.x - a.x) * i) / 4, a.z + ((b.z - a.z) * i) / 4) < wide) return true;
    return false;
  }
  protected prime(near: Foe[], what: Prime, seconds: number, id: string, r?: number): void {
    const { combos, hero } = this.w;
    for (const f of near) combos.prime(f, what, seconds, id);
    if (r !== undefined && fromBoss(this.w, hero.p.x, hero.p.z) < r) combos.primeBoss(what, seconds, id);
  }
  /** Shove one aside from the way the hero is going. */
  protected aside(f: Foe, id: string, harm: number, on: number, out: number, up: number, sets: boolean): void {
    const { hero, rand } = this.w, s = Math.sin(hero.yaw), c = Math.cos(hero.yaw), side = ((f.p.x - hero.p.x) * c - (f.p.z - hero.p.z) * s > 0 ? 1 : -1) * out * (0.6 + rand() * 0.6);
    this.strike(f, id, harm, s * on + c * side, up + rand() * 5, c * on - s * side, sets);
  }
  protected loop(x: number, y: number, z: number, r: number, from: number, sweep: number, n = 16): Point[] {
    return Array.from({ length: n + 1 }, (_, i) => { const a = from + (sweep * i) / n; return { x: x + Math.sin(a) * r, y, z: z + Math.cos(a) * r }; });
  }
}

// ---- earth ----

class Earth extends Goes {
  constructor(w: World) { super(w, "earth"); }
  private q = new THREE.Quaternion();
  third: Cast = {
    id: "boulder", name: "Rolling Stone", art: ROLLING_ART, part: "detonate", wait: 7, act: "go", say: "Become a boulder. Steer it over them.",
    cast: (_at, angle, area, damage) => {
      const { hero, debris } = this.w, size = 2.05 * Math.pow(area, 0.4);
      debris.burst(hero.p.x, 0.4, hero.p.z, 20, 10, "rubble", 1);
      this.w.sound("rise", hero.p.x, hero.p.z);
      this.ride({ way: "steer", time: 2.1 * this.far("third"), speed: 15.5, turn: 3.4, heading: angle, guard: 0, unseen: true }, area, damage, (dt, r) => {
        const { p } = hero, s = Math.sin(r.trip.heading), c = Math.cos(r.trip.heading), grow = Math.min(1, r.t * 8) * size;
        this.q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(c, 0, -s), (15.5 * dt) / size));
        debris.chunks.put({ x: p.x, y: size * 0.95, z: p.z }, grow * 2.1, this.q, ROCK, 0);
        for (let i = 0; i < 5; i++) { const o = new THREE.Vector3(Math.sin(i * 2.4), Math.cos(i * 1.7), Math.sin(i * 4.1)).normalize().multiplyScalar(grow * 0.72).applyQuaternion(this.q); debris.chunks.put({ x: p.x + o.x, y: size * 0.95 + o.y, z: p.z + o.z }, grow * 0.95, this.q, i % 2 ? DARK_ROCK : ROCK, 0); }
        for (const f of this.met(r, size * 1.25, 4, 0.5)) this.aside(f, "boulder", 48 * damage, 13, 8, 7, true);
        if (this.bumps(r, size)) this.boss("boulder", 800 * damage, true);
        debris.burst(p.x - s, 0.3, p.z - c, 2, 6, "dust", 0.8);
        this.w.shake(0.13);
      }, (r) => {
        const { p } = hero;
        const n = this.blast("boulder", p.x, p.z, 4 * area, 48 * damage, 12, 7, 500 * damage);
        debris.burst(p.x, 1, p.z, 40, 14, "rubble", 1.2, 1.7);
        debris.burst(p.x, 0.4, p.z, 18, 12, "dust", 1.4, 1.3);
        this.w.ring(p.x, p.z, 3);
        this.w.shake(0.55);
        this.w.sound("shatter", p.x, p.z);
        this.w.caught(r.hit.size + n, "bowled over");
      });
    },
  };
  fourth: Cast = {
    id: "burrow", name: "Burrow", art: BURROW_ART, part: "both", leaves: "airborne", wait: 5.4, act: "go", spot: { r: (area) => 4.6 * area, far: 15 }, say: "Under the ground, where nothing can touch you, and up through it beneath them.",
    cast: (at, _angle, area, damage) => {
      const { hero, debris, spikes, rand } = this.w, to = this.inside(at), d = this.apart(hero.p, to);
      debris.burst(hero.p.x, 0.3, hero.p.z, 26, 11, "rubble", 1);
      this.w.crater(hero.p.x, hero.p.z, 1.6);
      this.w.sound("stomp", hero.p.x, hero.p.z, 0.8);
      this.ride({ way: "line", time: 0.22 + d / 30, to, guard: 0, unseen: true }, area, damage, () => {
        debris.burst(hero.p.x, 0.2, hero.p.z, 3, 7, "rubble", 0.6, 1.2);
        debris.burst(hero.p.x, 0.2, hero.p.z, 2, 6, "dust", 0.8);
        this.w.shake(0.1);
      }, () => {
        const { p } = hero, r = 4.6 * area, n = this.blast("burrow", p.x, p.z, r, 82 * damage, 7, 13, 900 * damage);
        for (let i = 0; i < 9; i++) { const a = i * 0.698, k = r * (0.45 + rand() * 0.35); spikes.add(p.x + Math.sin(a) * k, p.z + Math.cos(a) * k, 0.8 + rand() * 0.4, ROCK, 0.6, rand() * 0.05); }
        debris.burst(p.x, 0.5, p.z, 44, 15, "rubble", 1.6, 1.6);
        this.w.crater(p.x, p.z, r * 0.7);
        this.w.ring(p.x, p.z, r * 0.6);
        this.w.shake(0.65);
        this.w.sound("slam", p.x, p.z);
        this.w.caught(n, "thrown up");
      });
    },
  };
}

// ---- fire ----

class Fire extends Goes {
  constructor(w: World) { super(w, "fire"); }
  private embers: { x: number; z: number; left: number; r: number; damage: number }[] = [];
  third: Cast = {
    id: "comet", name: "Comet", art: COMET_ART, part: "prime", leaves: "aflame", wait: 4.4, act: "go", say: "Straight ahead in a blaze, and the ground burns behind you.",
    cast: (_at, angle, area, damage) => {
      const { hero, cards, pools } = this.w, wide = 1.9 * Math.sqrt(area), to = this.ahead(angle, 14 * this.far("third")), from = { x: hero.p.x, z: hero.p.z }, scar = pools.add("burnt", from.x, from.z, wide * 0.7, 5, false);
      let last = from;
      this.w.sound("blaze", from.x, from.z);
      this.w.sound("rush", from.x, from.z, 0.7);
      this.ride({ way: "line", time: 0.12 + this.apart(from, to) / 48, to, guard: 0, pose: "rush", at: (k) => k * 2, stuff: [2.2, 1.05, 0.3] }, area, damage, (_dt, r) => {
        const { p } = hero, hit = this.met(r, wide, 4);
        for (const f of hit) this.aside(f, "comet", 34 * damage, 6, 8, 5, false);
        this.prime(hit, "aflame", 5, "comet", wide);
        if (this.bumps(r, wide)) this.boss("comet", 520 * damage, false);
        for (let i = 0; i < 5; i++) cards.add(FLAME, p.x + (Math.random() - 0.5) * wide, 0.5 + Math.random() * 1.8, p.z + (Math.random() - 0.5) * wide, 0, 2.5, 0, 0.7 + Math.random() * 0.6, 0.45, { grow: 0.4 });
        scar.x2 = p.x;
        scar.z2 = p.z;
        for (let d = this.apart(last, p); d >= 1.5; d = this.apart(last, p)) {
          last = { x: last.x + ((p.x - last.x) * 1.5) / d, z: last.z + ((p.z - last.z) * 1.5) / d };
          this.embers.push({ ...last, left: 3.4, r: wide * 0.9, damage });
        }
      }, (r) => { cards.burst(FLAME, hero.p.x, 0.8, hero.p.z, 16, 9, 1, 0.5, { grow: 0.5, drag: 3 }); this.w.caught(r.hit.size, "scorched"); });
    },
  };
  fourth: Cast = {
    id: "rocket", name: "Rocket Jump", art: ROCKET_ART, part: "detonate", wait: 5, act: "go", spot: { r: (area) => 3.4 * area, far: 16 }, say: "Blow up the ground you stand on and ride it over their heads.",
    cast: (at, _angle, area, damage) => {
      const { hero, cards, debris, pools } = this.w, { x, z } = hero.p, to = this.inside(at), go = (px: number, pz: number, r: number, harm: number, boss: number) => {
        const n = this.blast("rocket", px, pz, r, harm * damage, 14, 8, boss * damage);
        cards.burst(FLAME, px, 0.8, pz, 30, 15, 1.5, 0.6, { grow: 0.8, drag: 3 }, r * 0.35);
        cards.burst(SPARK, px, 1, pz, 14, 18, 0.22, 0.6, { fall: 16 });
        debris.burst(px, 0.4, pz, 14, 13, "rubble", 1);
        pools.splash("burnt", px, pz, r * 0.7, 5);
        this.w.ring(px, pz, r * 0.6);
        this.w.sound("boom", px, pz);
        return n;
      }, n = go(x, z, 4.6 * area, 68, 620);
      this.w.shake(0.6);
      this.ride({ way: "line", time: 0.36 + this.apart(hero.p, to) * 0.022, to, guard: 0, height: hop(5.6), pose: "leap", at: (k) => 0.2 + k * 0.6 }, area, damage, () => {
        for (let i = 0; i < 2; i++) cards.add(FLAME, hero.p.x, hero.high + 0.3, hero.p.z, 0, -4, 0, 0.7, 0.35, { grow: 0.3 });
        cards.add(VAPOUR, hero.p.x, hero.high, hero.p.z, 0, 0, 0, 0.6, 0.6, { grow: 0.8, see: 1 });
      }, () => { const m = go(hero.p.x, hero.p.z, 3.4 * area, 50, 460); this.w.shake(0.45); this.w.caught(n + m, "blown up"); });
    },
  };
  protected override tend(dt: number): void {
    const { horde, cards, combos, rand } = this.w;
    this.embers = this.embers.filter((e) => {
      if ((e.left -= dt) <= 0) return false;
      if (rand() < dt * 11) cards.add(FLAME, e.x + (rand() - 0.5) * e.r * 1.4, 0.3, e.z + (rand() - 0.5) * e.r * 1.4, 0, 2.6, 0, 0.45 + rand() * 0.45, 0.5, { grow: 0.3 });
      for (const f of horde.within(e.x, e.z, e.r, 1.5)) horde.hurt(f, 14 * e.damage * dt, 0, 0.1 * dt), combos.prime(f, "aflame", 4, "comet");
      return true;
    });
  }
  override reset(): void { super.reset(); this.embers = []; }
}

// ---- water ----

class Water extends Goes {
  constructor(w: World) { super(w, "water"); }
  private frost: { x: number; z: number; left: number; r: number; damage: number }[] = [];
  third: Cast = {
    id: "surf", name: "Surf", art: SURF_ART, part: "prime", leaves: "wet", wait: 6.8, act: "go", say: "Ride a wave through them, and go on fighting from the top of it.",
    cast: (_at, angle, area, damage) => {
      const { hero, cards, ribbons, pools, horde, rand } = this.w, wide = 2.7 * Math.sqrt(area);
      let wet = 0;
      this.w.sound("wave", hero.p.x, hero.p.z);
      this.ride({ way: "steer", time: 2.4 * this.far("third"), speed: 14, turn: 2.7, heading: angle, guard: 0.3, free: true, height: (k) => 0.95 * Math.min(1, k * 10, (1 - k) * 8), pose: null }, area, damage, (dt, r) => {
        const { p } = hero, s = Math.sin(r.trip.heading), c = Math.cos(r.trip.heading), rise = Math.min(1, r.t * 7) * Math.min(1, (r.trip.time - r.trip.t) * 5);
        const hit = this.met(r, wide, 4);
        for (const f of hit) if (f.big) this.strike(f, "surf", 34 * damage, 0, 0, 0, false);
        else this.strike(f, "surf", 34 * damage, s * 14 + (rand() - 0.5) * 9, 5 + rand() * 4, c * 14 + (rand() - 0.5) * 9, false);
        this.prime(horde.within(p.x, p.z, wide, 4), "wet", 6, "surf", wide);
        if (this.bumps(r, wide)) this.boss("surf", 480 * damage, false);
        // Three crests, the front one the tallest.
        for (const [back, y, w] of [[-1.5, 1.05, 1.5], [0, 0.75, 1.4], [1.7, 0.4, 1.1]] as const) {
          const points = Array.from({ length: 11 }, (_, i) => { const q = i / 5 - 1, bend = back + q * q * 1.9; return { x: p.x - s * bend + c * q * wide, y: (y * (1 - q * q * 0.55) + 0.1 * Math.sin(r.t * 14 + i)) * rise + 0.08, z: p.z - c * bend - s * q * wide }; });
          ribbons.add(1, points, (k) => w * rise * (0.35 + Math.sin(Math.PI * k) * 0.8), PLAIN, 0, r.t * 6);
        }
        for (let i = 0; i < 4; i++) { const q = (rand() - 0.5) * 2 * wide; cards.add(SPLASH, p.x + s * 1.3 + c * q, 0.5 + rand() * 0.9, p.z + c * 1.3 - s * q, s * 5 + c * q * 1.6, 2 + rand() * 4, c * 5 - s * q * 1.6, 0.35 + rand() * 0.45, 0.45, { fall: 16 }); }
        if ((wet -= dt) <= 0) (wet = 0.16), pools.splash("water", p.x, p.z, wide * 0.8, 4);
      }, (r) => {
        const { p } = hero, near = horde.within(p.x, p.z, 4 * area, 4);
        this.blast("surf", p.x, p.z, 4 * area, 30 * damage, 12, 5, 0, false);
        this.prime(near, "wet", 6, "surf");
        cards.burst(SPLASH, p.x, 0.8, p.z, 34, 14, 0.8, 0.6, { fall: 20 }, 1.6);
        this.w.sound("wave", p.x, p.z, 0.7);
        this.w.caught(r.hit.size, "washed away");
      });
    },
  };
  fourth: Cast = {
    id: "skates", name: "Frost Skates", art: SKATES_ART, part: "prime", leaves: "frozen", wait: 8.5, act: "go", say: "Run far faster for a while, freezing the ground behind you. You can cast as you go.",
    cast: (_at, _angle, area, damage) => {
      const { hero, cards, pools, rand } = this.w;
      let last = { x: hero.p.x, z: hero.p.z };
      cards.burst(VAPOUR, last.x, 0.5, last.z, 14, 9, 0.6, 0.6, { grow: 0.9, drag: 3, tint: FROST, see: 1 });
      this.w.sound("chill", last.x, last.z);
      this.ride({ way: "walk", time: 4 * this.far("fourth"), speed: 1.65, free: true }, area, damage, (dt) => {
        const { p } = hero;
        if (this.apart(last, p) > 1.3) {
          last = { x: p.x, z: p.z };
          const r = 1.9 * Math.sqrt(area);
          this.frost.push({ ...last, left: 3.2, r, damage });
          pools.splash("ice", p.x, p.z, r, 3.4);
        }
        if (rand() < dt * 26) cards.add(SPARK, p.x + (rand() - 0.5) * 0.8, 0.2, p.z + (rand() - 0.5) * 0.8, (rand() - 0.5) * 4, 2 + rand() * 2, (rand() - 0.5) * 4, 0.16, 0.4, { tint: FROST, fall: 10 });
      });
    },
  };
  protected override tend(dt: number): void {
    const { horde, combos, cards, rand } = this.w;
    this.frost = this.frost.filter((e) => {
      if ((e.left -= dt) <= 0) return false;
      if (rand() < dt * 3) cards.add(VAPOUR, e.x + (rand() - 0.5) * e.r, 0.2, e.z + (rand() - 0.5) * e.r, 0, 0.8, 0, 0.35, 0.7, { grow: 0.6, tint: FROST, see: 1 });
      for (const f of horde.within(e.x, e.z, e.r, 1)) horde.hurt(f, 11 * e.damage * dt, 0, 0.1 * dt), combos.prime(f, "frozen", 3.4, "skates");
      if (fromBoss(this.w, e.x, e.z) < 0.5) combos.primeBoss("frozen", 4, "skates");
      return true;
    });
  }
  override reset(): void { super.reset(); this.frost = []; }
}

// ---- lightning ----

class Lightning extends Goes {
  constructor(w: World) { super(w, "lightning"); }
  third: Cast = {
    id: "flash", name: "Flash Step", art: FLASH_STEP_ART, part: "prime", leaves: "charged", wait: 3.2, act: "go", spot: { r: () => 1.3, far: 13 }, say: "Be somewhere else. A bolt goes through everyone on the way.",
    cast: (at, _angle, area, damage) => {
      const { hero, arcs, cards, combos } = this.w, from = { x: hero.p.x, z: hero.p.z }, to = this.inside(at), wide = 1.8 * Math.sqrt(area), hit = this.between(from, to, wide);
      let was: Point = { x: from.x, y: 1.3, z: from.z };
      for (const f of hit.sort((a, b) => this.apart(a.p, from) - this.apart(b.p, from))) {
        this.strike(f, "flash", 36 * damage, (Math.random() - 0.5) * 7, 4 + Math.random() * 3, (Math.random() - 0.5) * 7, false);
        const now = { x: f.p.x, y: f.p.y + 1, z: f.p.z };
        arcs.add(was, now, 0.4, 0.5, 0.2);
        was = now;
      }
      this.prime(hit, "charged", 6, "flash");
      if (this.bossBetween(from, to, wide)) this.boss("flash", 480 * damage, false), combos.primeBoss("charged", 6, "flash");
      for (let i = 0; i < 3; i++) arcs.add({ ...from, y: 1.3 }, { ...to, y: 1.3 }, 0.75 - i * 0.2, 0.7 + i * 0.4, 0.22, i ? VIOLET : GOLD);
      cards.burst(SPARK, from.x, 1.2, from.z, 16, 14, 0.2, 0.45, { tint: GOLD, fall: 10 });
      this.w.sound("blink", from.x, from.z);
      this.w.sound("zap", to.x, to.z, 0.8);
      this.ride({ way: "line", time: 0.09, to, guard: 0, unseen: true }, area, damage, () => {}, () => {
        cards.burst(SPARK, hero.p.x, 1.2, hero.p.z, 20, 16, 0.22, 0.5, { tint: GOLD, fall: 10 });
        this.w.shake(0.25);
        this.w.caught(hit.length, "charged");
      });
    },
  };
  fourth: Cast = {
    id: "ricochet", name: "Ricochet", art: RICOCHET_ART, part: "detonate", wait: 5.6, act: "go", say: "Zip from one to the next, up to six of them, setting off whatever is on each.",
    cast: (at, angle, area, damage) => {
      const hit = new Set<object>(), most = Math.round(6 * this.far("fourth"));
      this.w.sound("blink", this.w.hero.p.x, this.w.hero.p.z);
      if (!this.next(at, 11, most, hit, area, damage)) this.zip(this.ahead(angle, 9), 0, hit, area, damage);
    },
  };
  /** On to the nearest to a place that has not been struck yet, if there is one: those with something to set off first. */
  private next(by: Spot, far: number, left: number, hit: Set<object>, area: number, damage: number): boolean {
    const { horde, boss, hero } = this.w;
    if (left <= 0) return false;
    let best: Foe | null = null, least = far;
    for (const f of horde.within(by.x, by.z, far, 6)) {
      if (hit.has(f) || f.hp <= 0) continue;
      const d = this.apart(f.p, by) + (this.apart(f.p, by) < 2 && hit.size ? 4 : 0) - (f.coat || f.burn > 0 ? 3 : 0) - (f.big ? 2 : 0);
      if (d < least) (least = d), (best = f);
    }
    if (boss.open && !hit.has(boss) && fromBoss(this.w, by.x, by.z) < far && (!best || !hit.size)) {
      hit.add(boss);
      const dx = hero.p.x - boss.at.x, dz = hero.p.z - boss.at.y, l = Math.hypot(dx, dz) || 1, g = boss.girth + 0.8;
      this.zip(this.inside({ x: boss.at.x + (dx / l) * g, z: boss.at.y + (dz / l) * g }), left - 1, hit, area, damage);
      return true;
    }
    if (!best) return false;
    hit.add(best);
    this.zip(this.inside({ x: best.p.x, z: best.p.z }), left - 1, hit, area, damage);
    return true;
  }
  private zip(to: Spot, left: number, hit: Set<object>, area: number, damage: number): void {
    const { hero, arcs, cards } = this.w, from = { x: hero.p.x, z: hero.p.z };
    this.ride({ way: "line", time: 0.05 + this.apart(from, to) / 85, to, guard: 0, pose: "rush", stuff: [1.7, 1.5, 2.3] }, area, damage, () => {}, () => {
      const { p } = hero, r = 2.3 * Math.sqrt(area);
      for (let i = 0; i < 2; i++) arcs.add({ ...from, y: 1.2 }, { x: p.x, y: 1.2, z: p.z }, 0.7 - i * 0.3, 0.6, 0.3, i ? VIOLET : GOLD);
      this.blast("ricochet", p.x, p.z, r, 58 * damage, 9, 6, 420 * damage);
      cards.burst(SPARK, p.x, 1.2, p.z, 14, 16, 0.2, 0.45, { tint: GOLD, fall: 12 });
      this.w.shake(0.22);
      this.w.sound("zap", p.x, p.z, 0.8);
      if (!this.next(p, 9, left, hit, area, damage)) hero.grace = Math.max(hero.grace, 0.25);
    });
  }
}

// ---- air ----

class Air extends Goes {
  constructor(w: World) { super(w, "air"); }
  private gusts: { t: number; x: number; z: number; a: number; far: number }[] = [];
  protected override tend(dt: number): void {
    // Curved fronts of wind, one behind another.
    this.gusts = this.gusts.filter((o) => {
      o.t += dt;
      for (let i = 0; i < 4; i++) {
        const k = (o.t - i * 0.05) / 0.34;
        if (k > 0 && k < 1) this.w.ribbons.add(WIND, this.loop(o.x, 0.9 + i * 0.25, o.z, 1.5 + (o.far - 1) * k, o.a - 0.75, 1.5, 12), (q) => 1.1 * (1 - k) * Math.sin(Math.PI * Math.min(0.97, 0.03 + q * 0.94)), AIR, 0.6);
      }
      return o.t < 0.55;
    });
  }
  override reset(): void { super.reset(); this.gusts = []; }
  third: Cast = {
    id: "vault", name: "Vault", art: VAULT_ART, part: "both", leaves: "airborne", wait: 3.6, act: "go", say: "Spring back out of trouble. What was in front of you is blown the other way.",
    cast: (_at, angle, area, damage) => {
      const { hero, horde, combos, cards, ribbons, rand } = this.w, { x, z } = hero.p, s = Math.sin(angle), c = Math.cos(angle), far = 9 * Math.sqrt(area), near = horde.cone(x, z, angle, 0.75, far, 5);
      for (const f of near) {
        const dx = f.p.x - x, dz = f.p.z - z, d = Math.hypot(dx, dz) || 1, k = (1.25 - (0.5 * d) / far) * (0.7 + rand() * 0.5);
        this.strike(f, "vault", 30 * damage, ((dx / d) * 0.6 + s * 0.6) * 19 * k, 7 + rand() * 5, ((dz / d) * 0.6 + c * 0.6) * 19 * k, true);
      }
      combos.sweep(x, z, angle, 0.75, far, "air");
      if (fromBoss(this.w, x + s * 3, z + c * 3) < 4) this.boss("vault", 460 * damage, true);
      for (let i = 0; i < 18; i++) { const a = angle + (rand() - 0.5) * 1.4, v = 12 + rand() * 16; cards.add(VAPOUR, x + s, 0.4 + rand() * 1.4, z + c, Math.sin(a) * v, 1 + rand() * 2, Math.cos(a) * v, 0.25 + rand() * 0.3, 0.4, { grow: 0.6, drag: 2, tint: AIR, see: 1 }); }
      this.gusts.push({ t: 0, x, z, a: angle, far });
      this.w.shake(0.3);
      this.w.sound("gale", x, z);
      this.w.caught(near.length, "blown away");
      const to = this.ahead(angle + Math.PI, 10 * this.far("third"));
      this.ride({ way: "line", time: 0.5, to, guard: 0, height: hop(3), back: true, pose: "roll", at: () => 0 }, area, damage, (_dt, r) => {
        const back = (n: number) => ({ x: hero.p.x + s * n, y: 0.8 + hero.high * Math.max(0, 1 - n * 0.16), z: hero.p.z + c * n });
        ribbons.add(WIND, [0.4, 1.2, 2, 2.8, 3.6].map(back), (k) => 0.9 * (1 - k) * Math.min(1, r.t * 10), AIR, 0.4);
      }, () => cards.burst(VAPOUR, hero.p.x, 0.3, hero.p.z, 8, 7, 0.4, 0.4, { grow: 0.8, drag: 3, tint: AIR, see: 1 }));
    },
  };
  fourth: Cast = {
    id: "wing", name: "Take Wing", art: WINGS_ART, part: "prime", leaves: "airborne", wait: 9, act: "go", say: "Fly over their heads, casting as you please. The wind picks up whoever is below.",
    cast: (_at, _angle, area, damage) => {
      const { hero, cards, ribbons, horde, rand } = this.w, lift = (r: number, harm: number) => {
        const { p } = hero;
        for (const f of horde.within(p.x, p.z, r, 1)) if (!f.big) { const dx = f.p.x - p.x, dz = f.p.z - p.z; this.strike(f, "wing", harm * damage, dx * 2.5, 9 + rand() * 4, dz * 2.5, false); }
      };
      let tick = 0.3;
      lift(4.4 * area, 26);
      cards.burst(VAPOUR, hero.p.x, 0.4, hero.p.z, 26, 15, 0.7, 0.6, { grow: 1, drag: 2.5, tint: AIR, see: 1 });
      this.w.sound("gale", hero.p.x, hero.p.z);
      this.ride({ way: "walk", time: 3 * this.far("fourth"), speed: 1.6, free: true, guard: 0.2, height: (k) => 2.7 * Math.min(1, k * 8, (1 - k) * 7) }, area, damage, (dt, r) => {
        const { p } = hero, y = hero.high, s = Math.sin(hero.yaw), c = Math.cos(hero.yaw), beat = Math.sin(r.t * 13);
        this.w.shade(p.x, p.z, 1.2, 0.5);
        // A pair of wings of wind.
        for (const side of [-1, 1]) for (const [w, drop] of [[2.5, 0], [2, 0.4], [1.4, 0.75]]) {
          const points = Array.from({ length: 7 }, (_, i) => { const q = i / 6; return { x: p.x - s * (0.3 + q * q * 0.9) + c * side * (0.2 + q * w), y: y + 1.75 - drop + Math.sin(q * 2.2) * (0.5 + 0.55 * beat) - q * 0.25, z: p.z - c * (0.3 + q * q * 0.9) - s * side * (0.2 + q * w) }; });
          ribbons.add(WIND, points, (k) => 1.05 * (1 - k * 0.7), AIR, 0.6);
        }
        ribbons.add(WIND, this.loop(p.x, 0.5, p.z, 1.8 * Math.sqrt(area), r.t * 9, 4.4), (k) => 0.5 * Math.sin(Math.PI * k), AIR, 0.3);
        if ((tick -= dt) <= 0) (tick = 0.3), lift(2.5 * Math.sqrt(area), 12);
      }, () => cards.burst(VAPOUR, hero.p.x, 0.3, hero.p.z, 10, 8, 0.5, 0.5, { grow: 0.8, drag: 3, tint: AIR, see: 1 }));
    },
  };
}

// ---- steel ----

class Steel extends Goes {
  constructor(w: World) { super(w, "steel"); }
  third: Cast = {
    id: "grapnel", name: "Grapnel", art: GRAPNEL_ART, part: "both", leaves: "airborne", wait: 4.4, act: "go", spot: { r: (area) => 3.8 * area, far: 17 }, say: "Hook the spot: everyone about it is dragged in, and you arrive axe first.",
    cast: (at, _angle, area, damage) => {
      const { hero, horde, debris, cards, rand } = this.w, to = this.inside(at), r = 3.8 * area, lead = 0.16, time = lead + 0.1 + this.apart(hero.p, to) / 42;
      let hooked = false;
      this.w.sound("swing", hero.p.x, hero.p.z);
      this.ride({ way: "line", time, lead, to, guard: 0, pose: "rush", at: (k) => k * 2, height: (k) => hop(1.1)(Math.max(0, (k - 0.3) / 0.7)) }, area, damage, (_dt, o) => {
        const { p } = hero, out = Math.min(1, o.trip.t / lead), hx = p.x + (to.x - p.x) * out, hz = p.z + (to.z - p.z) * out, l = Math.hypot(hx - p.x, hz - p.z), n = Math.floor(l / 0.55);
        for (let i = 1; i < n; i++) debris.chunks.put({ x: p.x + ((hx - p.x) * i) / n, y: 1.3 + hero.high * (1 - i / n) - (i / n) * 0.8, z: p.z + ((hz - p.z) * i) / n }, i % 2 ? 0.5 : 0.36, new THREE.Quaternion().setFromAxisAngle(UP, i), IRON, 0);
        debris.chunks.put({ x: hx, y: 0.6, z: hz }, 1.1, new THREE.Quaternion().setFromAxisAngle(UP, o.t * 9), STEEL, 0);
        if (out < 1 || hooked) return;
        hooked = true;
        // Into the middle, to be there when the axe is.
        const left = Math.max(0.2, time - lead);
        for (const f of horde.within(to.x, to.z, r * 1.6, 3)) if (!f.big && !still(f)) horde.toss(f, ((to.x - f.p.x) / left) * 0.7, 5 + rand() * 2, ((to.z - f.p.z) / left) * 0.7), (f.lifter = "grapnel");
        debris.burst(to.x, 0.4, to.z, 12, 11, "spark", 0.5);
        this.w.sound("nick", to.x, to.z);
      }, () => {
        const { p } = hero, n = this.blast("grapnel", p.x, p.z, r, 78 * damage, 13, 8, 950 * damage);
        debris.burst(p.x, 0.5, p.z, 24, 14, "rubble", 1, 1.2);
        cards.burst(VAPOUR, p.x, 0.4, p.z, 12, 12, 0.6, 0.5, { grow: 1, drag: 3, tint: DUST, see: 1 });
        this.spins.push({ t: 0, a: hero.yaw, r: r * 0.8 });
        this.w.ring(p.x, p.z, r * 0.6);
        this.w.shake(0.55);
        this.w.sound("slam", p.x, p.z);
        this.w.caught(n, "reeled in");
      });
    },
  };
  fourth: Cast = {
    id: "dance", name: "Blade Dance", art: BLADE_DANCE_ART, part: "detonate", wait: 7, act: "go", say: "Spin through them, half as fast again, cutting all the way round.",
    cast: (_at, _angle, area, damage) => {
      const { hero, ribbons, debris } = this.w, r = 3.5 * Math.sqrt(area);
      let tick = 0, n = 0;
      this.w.sound("swing", hero.p.x, hero.p.z);
      this.ride({ way: "walk", time: 1.9 * this.far("fourth"), speed: 1.55, guard: 0.35, pose: "cleave", at: () => 0.22, spin: 17 }, area, damage, (dt, o) => {
        const { p } = hero, fade = Math.min(1, o.t * 8, (o.trip.time - o.trip.t) * 6);
        for (const [turn, y, w] of [[0, 1.25, 1.3], [Math.PI, 1.6, 0.8]] as const) ribbons.add(WIND, this.loop(p.x, y, p.z, r * 0.86, hero.yaw + o.t * 17 + turn, 3), (k) => w * fade * k * (1.15 - k) * 2.6, STEEL, 0.6);
        if ((tick -= dt) > 0) return;
        tick = 0.2;
        n += this.blast("dance", p.x, p.z, r, 27 * damage, 9, 4, 130 * damage);
        debris.burst(p.x, 0.3, p.z, 5, 8, "dust", 1.6);
        this.w.shake(0.12);
        this.w.sound("swing", p.x, p.z, 0.55);
      }, () => this.w.caught(n, "cut down"));
    },
  };
  private spins: { t: number; a: number; r: number }[] = [];
  protected override tend(dt: number): void {
    const { hero, ribbons } = this.w;
    this.spins = this.spins.filter((o) => {
      const k = Math.min(1, (o.t += dt) / 0.12), fade = Math.max(0, 1 - Math.max(0, o.t - 0.1) / 0.14);
      ribbons.add(WIND, this.loop(hero.p.x, 1.3, hero.p.z, o.r, o.a, 6.1 * k, 20), (q) => 1.5 * fade * q, STEEL, 0.6);
      return o.t < 0.24;
    });
  }
  override reset(): void { super.reset(); this.spins = []; }
}

// ---- light ----

class Light extends Goes {
  constructor(w: World) { super(w, "light"); }
  third: Cast = {
    id: "sunfall", name: "Sunfall", art: SUNFALL_ART, part: "prime", leaves: "judged", wait: 8, act: "go", spot: { r: (area) => 5 * area, far: 20 }, say: "Rise out of sight and come down as a pillar of light. Friends near it are healed.",
    cast: (at, _angle, area, damage) => {
      const { hero, heroes, arcs, cards, horde } = this.w, from = { x: hero.p.x, z: hero.p.z }, to = this.inside(at);
      arcs.add({ ...from, y: 0 }, { ...from, y: 40 }, 1.6, 0, 0.3, GOLD);
      cards.burst(SPARK, from.x, 1, from.z, 18, 9, 0.24, 0.8, { tint: GOLD, fall: -6 });
      this.w.sound("bless", from.x, from.z);
      this.ride({ way: "line", time: 0.95, lead: 0.2, to, guard: 0, pose: "raise", at: () => 0.5, stuff: SUN, height: (k) => (k < 0.22 ? (k / 0.22) ** 2 : k > 0.8 ? (1 - k) / 0.2 : 1) * 26 }, area, damage, (_dt, o) => {
        // Where it is coming down, for whoever is in the way to see.
        cards.show(ORB, to.x, 0.3, to.z, 0.6 + o.trip.t * 1.6, 0.4, 0.3, GOLD);
        if (o.trip.t > 0.7) arcs.add({ ...to, y: 40 }, { ...to, y: 0 }, (o.trip.t - 0.6) * 5, 0, 0.03, GOLD);
      }, () => {
        const { p } = hero, r = 5 * area, near = horde.within(p.x, p.z, r, 5), n = this.blast("sunfall", p.x, p.z, r, 74 * damage, 12, 6, 850 * damage, false);
        this.prime(near, "judged", 7, "sunfall", r);
        for (const h of heroes) if (h.mine && h.alive && this.apart(h.p, p) < r + 2) h.heal(h.most * 0.12);
        arcs.add({ x: p.x, y: 44, z: p.z }, { x: p.x, y: 0, z: p.z }, 3.4, 0, 0.22, GOLD);
        for (let i = 0; i < 10; i++) { const a = i * 0.628; arcs.add({ x: p.x, y: 0.6, z: p.z }, { x: p.x + Math.sin(a) * r, y: 0.4, z: p.z + Math.cos(a) * r }, 0.45, 0, 0.2, GOLD); }
        cards.burst(SPARK, p.x, 1, p.z, 40, 16, 0.3, 0.8, { tint: GOLD, fall: -2, drag: 1.5 }, 1.5);
        this.w.ring(p.x, p.z, r * 0.7);
        this.w.shake(0.6);
        this.w.sound("judge", p.x, p.z);
        this.w.caught(n, "judged");
      });
    },
  };
  private double: { at: Target & { share: number }; left: number; area: number; damage: number } | null = null;
  fourth: Cast = {
    id: "mirror", name: "Mirror Image", art: MIRROR_ART, part: "detonate", wait: 7.5, act: "go", spot: { r: () => 1.3, far: 12 }, say: "Slip away and leave a double of light. They go for it until it bursts.",
    cast: (at, angle, area, damage) => {
      const { hero, cards, arcs, horde } = this.w, { x, z } = hero.p, to = this.inside(at);
      this.pop();
      hero.image = { x, z, yaw: angle };
      this.double = { at: { p: new THREE.Vector3(x, 0, z), alive: true, mine: true, share: 0.8, hurt: () => {} }, left: 2.6, area, damage };
      horde.lure = this.double.at;
      cards.burst(SPARK, x, 1.2, z, 18, 9, 0.24, 0.7, { tint: GOLD, fall: -3 });
      arcs.add({ x, y: 1.2, z }, { ...to, y: 1.2 }, 0.8, 0, 0.16, GOLD);
      this.w.sound("blink", x, z);
      this.ride({ way: "line", time: 0.1, to, guard: 0, unseen: true }, area, damage, () => {}, () => cards.burst(SPARK, hero.p.x, 1.2, hero.p.z, 14, 9, 0.22, 0.6, { tint: GOLD, fall: -3 }));
    },
  };
  /** The double goes off. */
  private pop(quiet = false): void {
    const d = this.double, { hero, horde, cards, arcs } = this.w;
    if (!d) return;
    this.double = null;
    hero.image = null;
    d.at.alive = false;
    if (horde.lure === d.at) horde.lure = null;
    if (quiet) return;
    const { x, z } = d.at.p, r = 5.4 * d.area, n = this.blast("mirror", x, z, r, 92 * d.damage, 14, 7, 900 * d.damage);
    for (let i = 0; i < 12; i++) { const a = i * 0.524; arcs.add({ x, y: 1.2, z }, { x: x + Math.sin(a) * r, y: 0.5 + (i % 3), z: z + Math.cos(a) * r }, 0.5, 0, 0.18, GOLD); }
    cards.burst(SPARK, x, 1.2, z, 44, 18, 0.32, 0.8, { tint: GOLD, drag: 1.5 }, 1);
    this.w.ring(x, z, r * 0.6);
    this.w.shake(0.5);
    this.w.sound("judge", x, z);
    this.w.caught(n, "dazzled");
  }
  protected override tend(dt: number): void {
    const d = this.double, { cards, rand } = this.w;
    if (!d) return;
    if (rand() < dt * 22) cards.add(SPARK, d.at.p.x + (rand() - 0.5) * 1.2, rand() * 2, d.at.p.z + (rand() - 0.5) * 1.2, 0, 2, 0, 0.18, 0.5, { tint: GOLD });
    if ((d.left -= dt) <= 0) this.pop();
  }
  override reset(): void { super.reset(); this.pop(true); }
}

// ---- shadow ----

class Shadow extends Goes {
  constructor(w: World) { super(w, "shadow"); }
  third: Cast = {
    id: "wraith", name: "Wraith Walk", art: WRAITH_ART, part: "prime", leaves: "cursed", wait: 7, act: "go", say: "Nothing can touch you, you run far faster, and whoever you pass through is cursed.",
    cast: (_at, _angle, area, damage) => {
      const { hero, cards, horde, rand } = this.w, wide = 2.3 * Math.sqrt(area);
      cards.burst(FLAME, hero.p.x, 1, hero.p.z, 18, 8, 0.9, 0.7, { tint: SOUL, fall: -4, drag: 3 });
      this.w.sound("siphon", hero.p.x, hero.p.z);
      this.w.sound("whoosh", hero.p.x, hero.p.z, 0.7);
      this.ride({ way: "walk", time: 2.4 * this.far("third"), speed: 1.6, guard: 0, stuff: [0.62, 0.36, 1.05] }, area, damage, (_dt, r) => {
        const { p } = hero;
        for (const f of this.met(r, wide, 4)) horde.hurt(f, 26 * damage, 0.12), (f.stun = Math.max(f.stun, 0.5));
        this.prime(horde.within(p.x, p.z, wide, 4), "cursed", 7, "wraith", wide);
        for (let i = 0; i < 2; i++) cards.add(FLAME, p.x + (rand() - 0.5) * 0.9, 0.3 + rand() * 1.6, p.z + (rand() - 0.5) * 0.9, 0, 1.6, 0, 0.5 + rand() * 0.5, 0.55, { tint: SOUL, grow: 0.3 });
      }, (r) => { cards.burst(FLAME, hero.p.x, 1, hero.p.z, 12, 7, 0.8, 0.5, { tint: SOUL, fall: -4, drag: 3 }); this.w.caught(r.hit.size, "cursed"); });
    },
  };
  /** Left open behind them. */
  private door: { x: number; z: number; left: number; t: number } | null = null;
  fourth: Cast = {
    id: "door", name: "Nether Door", art: NETHER_ART, part: "detonate", wait: 7.5, act: "go", spot: { r: () => 1.3, far: 15 }, say: "Step ahead and leave a door open. Cast it again to be pulled back, tearing through everyone between.",
    cast: (at, _angle, area, damage) => {
      const { hero, cards, arcs } = this.w, from = { x: hero.p.x, z: hero.p.z }, { door } = this, to = door ?? this.inside(at), puff = (o: Spot) => cards.burst(FLAME, o.x, 1.1, o.z, 16, 8, 0.9, 0.6, { tint: SOUL, fall: -3, drag: 3 });
      this.door = null;
      puff(from);
      this.w.sound("blink", from.x, from.z);
      if (door) {
        const wide = 2.8 * Math.sqrt(area), hit = this.between(from, door, wide), a = Math.atan2(door.x - from.x, door.z - from.z);
        for (const f of hit) this.strike(f, "door", 84 * damage, Math.sin(a) * 12 + (Math.random() - 0.5) * 9, 7 + Math.random() * 5, Math.cos(a) * 12 + (Math.random() - 0.5) * 9, true);
        if (this.bossBetween(from, door, wide)) this.boss("door", 950 * damage, true);
        for (let i = 0; i < 3; i++) arcs.add({ ...from, y: 0.8 + i * 0.5 }, { x: door.x, y: 0.8 + i * 0.5, z: door.z }, 1 - i * 0.25, 0.5, 0.25, SOUL);
        this.w.shake(0.45);
        this.w.sound("chop", door.x, door.z);
        this.w.caught(hit.length, "torn through");
      } else {
        // Somebody else's stays a little longer, for word that they have used it to get here.
        this.door = { ...from, left: hero.mine ? 4 : 4.7, t: 0 };
        this.w.rest("shadow.fourth" as SpellId, 0.35);
      }
      this.ride({ way: "line", time: 0.12, to: { x: to.x, z: to.z }, guard: 0, unseen: true }, area, damage, () => {}, () => puff(hero.p));
    },
  };
  protected override tend(dt: number): void {
    const d = this.door, { ribbons, cards, rand, hero } = this.w;
    if (!d) return;
    d.t += dt;
    if ((d.left -= dt) <= 0 || !hero.alive) return (this.door = null), this.w.rest("shadow.fourth" as SpellId, this.fourth.wait - d.t);
    // An upright ring of dark fire that turns to the camera, closing as its time runs out.
    const a = this.w.stage.look.angle, open = Math.min(1, d.t * 6, d.left * 2), s = Math.sin(a), c = Math.cos(a);
    for (const [r, w, tint] of [[1.35, 1, SOUL], [0.85, 1.5, hex("#2a1040")]] as [number, number, RGB][]) {
      const points = Array.from({ length: 19 }, (_, i) => { const q = (i / 18) * 6.283 + d.t * 2; return { x: d.x + c * Math.sin(q) * r * open, y: 1.8 + Math.cos(q) * r * 1.3 * open, z: d.z - s * Math.sin(q) * r * open }; });
      ribbons.add(BOLT, points, () => w * 0.5 * open, tint, 0.6);
    }
    if (rand() < dt * 20) cards.add(FLAME, d.x + (rand() - 0.5) * 1.6, 0.3 + rand() * 2.4, d.z + (rand() - 0.5) * 1.6, 0, 1.5, 0, 0.4, 0.5, { tint: SOUL });
  }
  override reset(): void { super.reset(); this.door = null; }
}

export const GOING: Record<ElementId, new (w: World) => Going> = { earth: Earth, fire: Fire, water: Water, lightning: Lightning, air: Air, steel: Steel, light: Light, shadow: Shadow };
