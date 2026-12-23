// Weapons in use: one hero's blows, whatever they are made of, and everything of theirs that is in the air. What each
// weapon is stands in armoury.ts.

import * as THREE from "three";
import type { RGB } from "../pixel3d/models";
import { BEATS, heft, type Arm, type Look } from "./armoury";
import { condition } from "./combos";
import type { Point, Prop } from "./effects";
import { FLAME, ORB, SPARK, SPLASH, VAPOUR, WIND } from "./gl";
import type { ElementId } from "./heroes";
import { still, type Foe } from "./horde";
import { LEAVES } from "./spells";
import { fromBoss, HUES, onBoss, turn, type World } from "./world";

/** One blow: how hard, made of what, and what it does to whoever it lands on. */
export interface Blow {
  of: ElementId; skill: string; harm: number; coef: number;
  /** Times the harm, to a boss. */
  boss: number;
  push: number; up: number; toss: number;
  /** The hero's own, and not something they set off. */
  main: boolean;
}
/** Something in the air. */
export interface Flight extends Blow {
  look: Look | "rock"; p: THREE.Vector3; v: THREE.Vector3; size: number; wide: number;
  /** How much further it goes, how many more it goes through, and how many it leaps on to after that. */
  left: number; pierce: number; bounce: number;
  /** Thrown at a boss: it goes for that and through its guards. */
  aimed?: boolean;
  /** Comes back to whoever threw it; is on its way back. */
  back: boolean; home: boolean;
  /** How fast it turns towards somebody. */
  seek: number;
  splash: number; split: boolean;
  /** Harder by this much after each it goes through. */
  ramp: number;
  hit: Set<object>; age: number; to: Foe | null;
}
interface Sweep { t: number; at: { x: number; z: number }; from: number; to: number; r: number; y: number; wide: number; tint: RGB; last: number }
interface Cut { x: number; z: number; x2: number; z2: number; wide: number; t: number; tint: RGB }
interface Teeth { x: number; z: number; r: number; t: number; tick: number; blow: Blow }
export interface Double { x: number; z: number; yaw: number; left: number }

const MODEL: Partial<Record<Look | "rock", Prop>> = { star: "star", knife: "knife", arrow: "arrow", spear: "spear", axe: "axe", disc: "disc", grain: "rock", shard: "shard", rock: "rock" };
/** Turns a second about its own middle. */
const SPIN: Partial<Record<Look | "rock", number>> = { star: 5, axe: 3.4, disc: 6, grain: 4, rock: 2 };
const UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), TILT = new THREE.Vector3(1, 0, 0);
/** Blows that make up one crescendo, by their coefficients. */
const CRESCENDO = 16;

export class Arms {
  private flights: Flight[] = [];
  private sweeps: Sweep[] = [];
  private cuts: Cut[] = [];
  private teeth: Teeth[] = [];
  /** Blows so far, and until the next. */
  private n = 0;
  private wait = 0;
  /** Doubles that strike along, for a while. */
  doubles: Double[] = [];
  /** A primary's blow has landed: with what coefficient, and where. */
  landed: (coef: number, x: number, z: number) => void = () => {};
  private built = 0;
  /** Enough blows have landed for everything to go off. */
  crescendo: (x: number, z: number) => void = () => {};

  constructor(private w: World) {}
  reset(): void { this.flights = []; this.sweeps = []; this.cuts = []; this.teeth = []; this.doubles = []; this.wait = this.built = 0; }

  // ---- blows ----

  /** Land one. Returns whether it killed. */
  blow(f: Foe, b: Blow, dx: number, dz: number, k = 1): boolean {
    const { horde, combos, build, rand } = this.w, l = Math.hypot(dx, dz) || 1, x = dx / l, z = dz / l, was = horde.main, of = horde.of;
    horde.main = b.main;
    horde.of = b.of;
    if (b.main) {
      if (build.has("p-open") && f.hp >= f.most * 0.98) k *= 2.2;
      if (build.has("p-prey") && condition(f)) k *= 1.6;
    }
    const dead = horde.hurt(f, b.harm * k * combos.detonate(f, b.of, b.skill, x, z), 0.11, b.coef);
    const leaves = LEAVES[b.of];
    if (leaves && leaves !== "airborne") combos.prime(f, leaves, 6, b.skill);
    horde.main = was;
    horde.of = of;
    if (b.main) this.count(b.coef, f.p.x, f.p.z);
    if (f.gone || still(f) || f.due) return dead;
    // Air throws nearly everybody.
    if (dead || rand() < (b.of === "air" ? Math.max(0.6, b.toss) : b.toss)) {
      const p = b.push * (0.7 + rand() * 0.6) * (dead ? 1.35 : 1);
      if (f.p.y < 4) horde.toss(f, x * p, b.up * (0.8 + rand() * 0.8) + (b.of === "air" ? 5 : 0), z * p, dead ? 1.4 : 1), (f.lifter = b.skill);
    } else if (!f.big && !f.kind.thing) (f.stun = Math.max(f.stun, 0.25)), (f.p.x += x * b.push * 0.05), (f.p.z += z * b.push * 0.05);
    return dead;
  }
  boss(b: Blow, k = 1): void {
    const { boss, combos, horde } = this.w, was = horde.main, of = horde.of, leaves = LEAVES[b.of];
    horde.main = b.main;
    horde.of = b.of;
    boss.hurt(b.harm * b.boss * k * combos.strikeBoss(b.of, b.skill));
    if (leaves) combos.primeBoss(leaves, 6, b.skill);
    horde.main = was;
    horde.of = of;
    if (b.main) this.count(b.coef * 2, boss.at.x, boss.at.y);
  }
  private count(coef: number, x: number, z: number): void {
    if (!this.w.build.has("p-crescendo") || !this.w.hero.mine || (this.built += coef) < CRESCENDO) return;
    this.built = 0;
    this.crescendo(x, z);
  }

  // ---- the primary ----

  /** Called every step, held or not. `quick`: how many times faster than usual. */
  hold(dt: number, on: boolean, quick: number): void {
    const { hero, build } = this.w, { arm } = build;
    this.doubles = this.doubles.filter((d) => (d.left -= dt) > 0);
    if (!arm) return;
    const pace = arm.rate * build.speed * quick, { n, hit } = BEATS[arm.pose];
    hero.swift = 0;
    if (!on) { this.wait = Math.max(0, this.wait - dt * pace); return; }
    for (this.wait -= dt * pace; this.wait <= 0; this.wait++) this.strike(arm);
    hero.swing = (this.n - 1 + (1 - this.wait) + hit) / n;
  }

  private strike(arm: Arm): void {
    const { hero, build } = this.w, i = this.n++, of = build.strikes[i % build.strikes.length], { area, damage } = build.strike(of), big = hero.big > 1.3 ? 2 : 1, heavy = arm.every > 0 && i % arm.every === arm.every - 1;
    const b: Blow = { of, skill: `${arm.id}-${of}`, harm: arm.harm * damage * big * (heavy ? arm.heavy : 1) * (build.has("p-frenzy") ? 0.84 : 1), coef: arm.coef * (heavy ? 1.5 : 1), boss: heft(arm) / big ** 0.5, push: arm.push * (heavy ? 1.4 : 1), up: arm.up, toss: heavy ? 1 : arm.toss, main: true };
    for (const at of [{ x: hero.p.x, z: hero.p.z, yaw: hero.yaw, left: 0 }, ...this.doubles]) {
      // A double strikes wherever its master looks.
      if (at.left) at.yaw = Math.atan2(this.w.aim.x - at.x, this.w.aim.z - at.z);
      const o = at.left ? { ...b, harm: b.harm * 0.6, coef: b.coef * 0.5 } : b;
      if (arm.shape === "throw") this.throw(arm, o, at, area * big ** 0.5, i);
      else if (arm.shape === "slash") this.slash(arm, o, at, area, big, i, heavy);
      else this.slam(arm, o, at, area * big, i);
    }
  }

  private throw(arm: Arm, b: Blow, at: Double, area: number, i: number): void {
    const { build, rand, sound } = this.w, big = Math.sqrt(area / 0.85), giant = build.has("p-giant") && i % 6 === 5, ring = build.has("p-ring") && i % 7 === 6, n = giant ? 1 : ring ? Math.max(12, arm.n * 3) : arm.n + 2 * build.n("p-more"), through = build.n("p-through");
    const spread = arm.n > 1 ? arm.spread * Math.pow(n / arm.n, 0.7) : 0.12 * (n - 1);
    for (let k = 0; k < n; k++) {
      const a = at.yaw + (ring ? (k / n) * 6.283 : n > 1 ? (k / (n - 1) - 0.5) * spread : 0) + (rand() - 0.5) * (arm.spread && arm.n > 6 ? 0.12 : arm.n === 1 ? arm.spread : 0.02);
      this.fly({
        ...b, look: arm.look, harm: b.harm * (giant ? 4.5 : 1), coef: giant ? Math.min(1.5, b.coef * 3) : b.coef, push: b.push * (giant ? 1.8 : 1), toss: giant ? 1 : b.toss,
        p: new THREE.Vector3(at.x + Math.sin(a) * 1.2, arm.look === "crescent" ? 1.3 : 1.7, at.z + Math.cos(a) * 1.2), v: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(arm.speed * (arm.n > 6 ? 0.8 + rand() * 0.4 : 1)),
        size: arm.size * big * (giant ? 3.2 : 1), wide: arm.wide * big * (giant ? 3 : 1), left: arm.far * (giant ? 1.2 : 1), pierce: giant ? 99 : arm.pierce + 4 * through, bounce: arm.bounce + 3 * build.n("p-rico"), back: arm.back || build.has("p-back"),
        seek: ring ? 0 : Math.max(arm.seek, build.has("p-seek") ? 5 : 0), splash: Math.max(arm.splash, build.has("p-burst") ? 2.1 : 0) * big, split: build.has("p-split"), ramp: 0.18 * through, aimed: !ring && onBoss(this.w, a, 0.08, arm.far + 2),
      });
    }
    sound(arm.pose === "bow" ? "bow" : arm.look === "orb" ? "flick" : giant ? "throw" : "star", at.x, at.z, 0.7);
  }
  /** Let something go. */
  fly(o: Omit<Flight, "hit" | "age" | "to" | "home">): void {
    if (this.flights.length > 260) this.flights.shift();
    this.flights.push({ ...o, hit: new Set(), age: 0, to: null, home: false });
  }

  private slash(arm: Arm, b: Blow, at: Double, area: number, big: number, i: number, heavy: boolean, again = false): void {
    const { hero, horde, combos, build, debris, sound, shake } = this.w, { x, z, yaw: a } = at, spin = !arm.line && (arm.half > 3 || (build.has("p-spin") && i % 3 === 2)), extra = spin && arm.half <= 3, long = 1 + 0.33 * build.n("p-long");
    const far = arm.far * Math.sqrt(area / 0.85) * big * long * (heavy ? 1.18 : 1) * (extra ? 1.15 : 1), half = spin ? Math.PI : Math.min(2.4, arm.half * (heavy ? 1.3 : 1)), side = i % 2 ? 1 : -1, s = Math.sin(a), c = Math.cos(a), k = (extra ? 1.5 : 1) * (again ? 0.5 : 1), wide = arm.r * Math.sqrt(area / 0.85) * big;
    const caught = (spin ? horde.within(x, z, far + 0.4, 5) : arm.line ? horde.cone(x, z, a, 0.05, far, 5).filter((f) => Math.abs((f.p.x - x) * c - (f.p.z - z) * s) < wide + 0.3 * f.size) : horde.cone(x, z, a, half, far, 5)) as Foe[];
    let n = 0;
    for (const f of caught) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.hypot(dx, dz) || 1;
      if (d > far + f.size) continue;
      n++;
      this.blow(f, b, (dx / d) * 0.8 + (dz / d) * 0.5 * side, (dz / d) * 0.8 - (dx / d) * 0.5 * side, k);
      if (build.has("p-thousand") && n <= 14 && !again) for (let j = 1; j <= 3; j++) combos.after(j * 0.09, () => {
        if (f.gone || f.hp <= 0) return;
        this.cut(f.p.x, f.p.z, j * 2.1 + f.seed * 6, 1.3 * f.size, HUES[b.of], f.p.y);
        this.blow(f, { ...b, coef: b.coef * 0.3, toss: 0 }, dx, dz, 0.28);
      });
    }
    combos.sweep(x, z, a, spin ? 1.3 : half, far, b.of);
    if (spin ? fromBoss(this.w, x, z) < far : onBoss(this.w, a, 0.5, far)) this.boss(b, k), debris.burst(x + s * far * 0.8, 2.4, z + c * far * 0.8, 5, 12, "spark", 0.3);
    if (n && build.has("p-red") && hero.mine) hero.heal(Math.min(7, n * 0.6));
    if (build.has("p-parry") && !again) horde.turnBack(x, z, a, spin ? 3.2 : half + 0.35, far + 2.5, hero.slot);
    // What is seen of it.
    const tint = HUES[b.of];
    if (arm.line) this.cuts.push({ x: x + s, z: z + c, x2: x + s * far, z2: z + c * far, wide: wide * 1.1, t: 0, tint });
    else this.sweeps.push({ t: 0, at: again ? { x, z } : at.left ? { x, z } : hero.p, from: a - (spin ? 3.3 : half * 1.1) * side, to: a + (spin ? 3 : half * 1.1) * side, r: far * 0.84, y: 1.35 * Math.sqrt(big), wide: (heavy || extra ? 1.8 : arm.half < 0.8 ? 0.95 : 1.25) * Math.sqrt(big) * (again ? 0.6 : 1), tint, last: Math.min(0.2, 0.55 / arm.rate) });
    this.glitter(b.of, x + s * far * 0.7, 1.4, z + c * far * 0.7, heavy ? 7 : 3);
    if (build.has("p-wave") && !again) this.fly({ ...b, look: "crescent", harm: b.harm * 0.55, coef: b.coef * 0.4, p: new THREE.Vector3(x + s * 1.5, 1.2, z + c * 1.5), v: new THREE.Vector3(s, 0, c).multiplyScalar(34), size: 2.2 * Math.sqrt(area) * Math.sqrt(big), wide: 1.9 * Math.sqrt(area) * Math.sqrt(big), left: 15, pierce: 99, bounce: 0, back: false, seek: 0, splash: 0, split: false, ramp: 0 });
    if (build.has("p-twice") && !again) combos.after(0.15, () => this.slash(arm, { ...b, coef: b.coef * 0.5 }, { ...at }, area, big, i + 1, heavy, true));
    if (again) return;
    sound(arm.pose === "palm" || arm.pose === "punch" ? "slap" : "swing", x, z, arm.rate > 4 ? 0.5 : 0.8);
    if (n) sound("chop", x, z, Math.min(1, 0.25 + n * 0.05)), shake(Math.min(0.32, (heavy ? 0.12 : 0.05) + n * 0.018));
    if (n > 7) this.w.caught(n, arm.pose === "palm" ? "shoved" : "cut down");
  }

  private slam(arm: Arm, b: Blow, at: Double, area: number, i: number): void {
    const { build, combos } = this.w, meteor = build.has("p-meteor") && i % 4 === 3, r = arm.r * Math.sqrt(area / 0.85) * (1 + 0.33 * build.n("p-wide")) * (meteor ? 1.9 : 1), s = Math.sin(at.yaw), c = Math.cos(at.yaw), x = at.x + s * arm.far, z = at.z + c * arm.far, hard = meteor ? { ...b, harm: b.harm * 3, coef: b.coef * 1.6, up: b.up * 1.4 } : b;
    if (build.has("p-pull")) for (const f of this.w.horde.within(x, z, r * 1.9, 3)) if (!still(f) && !f.big) { const dx = x - f.p.x, dz = z - f.p.z, d = Math.hypot(dx, dz) || 1, go = Math.min(d * 0.75, r * 0.9); (f.p.x += (dx / d) * go), (f.p.z += (dz / d) * go); }
    this.quake(x, z, r, hard, meteor ? 1.6 : 1);
    if (build.has("p-line")) for (let j = 1; j <= 2; j++) combos.after(j * 0.13, () => this.quake(x + s * r * 1.35 * j, z + c * r * 1.35 * j, r * 0.8, { ...b, harm: b.harm * 0.65, coef: b.coef * 0.5 }, 0.6));
    if (build.has("p-after")) combos.after(0.42, () => this.quake(x, z, r * 1.5, { ...b, harm: b.harm * 0.5, coef: b.coef * 0.5 }, 0.7));
    if (build.has("p-spikes")) {
      if (this.teeth.length > 3) this.teeth.shift();
      this.teeth.push({ x, z, r: r * 0.95, t: 0, tick: 0, blow: { ...b, harm: b.harm * 0.16, coef: b.coef * 0.16, toss: 0.1 } });
      for (let j = 0; j < 14; j++) { const a = j * 0.449, d = r * (0.45 + 0.5 * ((j * 0.618) % 1)); this.w.spikes.add(x + Math.sin(a) * d, z + Math.cos(a) * d, 0.7, HUES[b.of === "steel" ? "earth" : b.of], 2.8, 0.05); }
    }
  }
  /** The ground jumps. */
  quake(x: number, z: number, r: number, b: Blow, show = 1): void {
    const { horde, debris, combos, ring, shake, sound, crater, spikes } = this.w, caught = horde.within(x, z, r, 5);
    combos.touch(x, z, r, b.of);
    for (const f of caught) this.blow(f, b, f.p.x - x, f.p.z - z, 1.1 - 0.35 * Math.min(1, Math.hypot(f.p.x - x, f.p.z - z) / r));
    if (fromBoss(this.w, x, z) < r) this.boss(b);
    debris.burst(x, 0.4, z, Math.round(12 * show), 10, "rubble", r * 0.5, 1.1);
    debris.burst(x, 0.3, z, Math.round(16 * show), 14, "dust", r * 0.6, 1.2);
    for (let i = 0; i < 7 * show; i++) { const a = (i / (7 * show)) * 6.283; spikes.add(x + Math.sin(a) * r * 0.7, z + Math.cos(a) * r * 0.7, 0.45 + 0.3 * show * 0.5, b.of === "steel" ? HUES.earth : HUES[b.of], 0.35, 0.02); }
    this.glitter(b.of, x, 0.6, z, Math.round(12 * show), r * 0.6);
    if (show >= 1) crater(x, z, r * 0.6), ring(x, z, r * 0.6);
    shake(0.28 * show + 0.1);
    sound(show > 1.2 ? "slam" : "stomp", x, z, 0.5 + 0.3 * show);
    if (caught.length > 7) this.w.caught(caught.length, "shaken off their feet");
  }

  /** Sparks of whatever it is. */
  glitter(of: ElementId, x: number, y: number, z: number, n: number, spread = 0.5): void {
    const { cards, debris, arcs, rand } = this.w;
    if (of === "fire" || of === "light" || of === "shadow") cards.burst(FLAME, x, y, z, n, 6, 0.55, 0.35, { tint: of === "fire" ? undefined : HUES[of], fall: -5, drag: 2, grow: 0.5 }, spread);
    else if (of === "water") cards.burst(SPLASH, x, y, z, n, 7, 0.34, 0.35, { fall: 18 }, spread);
    else if (of === "lightning") { cards.burst(SPARK, x, y, z, n, 11, 0.16, 0.35, { tint: HUES.lightning, fall: 12 }, spread); if (rand() < 0.6) { const a = rand() * 6.283, d = 1 + spread + rand(); arcs.add({ x, y, z }, { x: x + Math.sin(a) * d, y: y * rand(), z: z + Math.cos(a) * d }, 0.24, 0.5, 0.08); } }
    else if (of === "air") cards.burst(VAPOUR, x, y, z, n, 8, 0.4, 0.4, { grow: 1, drag: 2, see: 1 }, spread);
    else debris.burst(x, y, z, Math.ceil(n * 0.6), 8, of === "earth" ? "rubble" : "spark", spread, 0.7);
  }
  /** One bright line across somebody. */
  cut(x: number, z: number, a: number, l: number, tint: RGB, y = 0): void { void y; this.cuts.push({ x: x - Math.sin(a) * l, z: z - Math.cos(a) * l, x2: x + Math.sin(a) * l, z2: z + Math.cos(a) * l, wide: 0.4, t: 0.02, tint }); }

  // ---- every step ----

  step(dt: number): void {
    const { ribbons, stage } = this.w;
    this.flights = this.flights.filter((o) => { for (let i = 0; i < 2; i++) if (!this.move(o, dt / 2)) return false; this.show(o, dt); return true; });
    this.sweeps = this.sweeps.filter((o) => {
      o.t += dt;
      const k = Math.min(1, o.t / (o.last * 0.45)), fade = Math.max(0, 1 - Math.max(0, o.t - o.last * 0.35) / (o.last * 0.65)), n = 14, points: Point[] = [];
      for (let i = 0; i <= n; i++) { const a = o.from + (o.to - o.from) * k * (i / n); points.push({ x: o.at.x + Math.sin(a) * o.r, y: o.y + 0.5 * Math.sin((i / n) * 3), z: o.at.z + Math.cos(a) * o.r }); }
      ribbons.add(WIND, points, (q) => o.wide * fade * Math.sin(Math.PI * Math.min(0.97, 0.05 + q * 0.95)) * (0.4 + q), o.tint, 0.7);
      return o.t < o.last;
    });
    this.cuts = this.cuts.filter((o) => {
      o.t += dt;
      const k = Math.max(0, 1 - o.t / 0.2), points: Point[] = [0, 0.25, 0.5, 0.75, 1].map((q) => ({ x: o.x + (o.x2 - o.x) * q, y: 1.45, z: o.z + (o.z2 - o.z) * q }));
      ribbons.add(WIND, points, (q) => o.wide * k * Math.sin(Math.PI * Math.min(0.96, 0.06 + q * 0.9)) * 1.3, o.tint, 0.9);
      ribbons.add(WIND, points, (q) => o.wide * 0.4 * k * Math.sin(Math.PI * Math.min(0.96, 0.06 + q * 0.9)), [1, 1, 1], 1);
      return o.t < 0.2;
    });
    this.teeth = this.teeth.filter((o) => {
      o.t += dt;
      for (o.tick -= dt; o.tick <= 0; o.tick += 0.4) for (const f of this.w.horde.within(o.x, o.z, o.r, 1.5)) this.blow(f, o.blow, f.p.x - o.x, f.p.z - o.z), (f.slow = Math.max(f.slow, 0.5));
      return o.t < 2.8;
    });
    // The doubles, as dark as what they came out of.
    for (const d of this.doubles) if (this.w.rand() < dt * 14) this.w.cards.add(FLAME, d.x + (this.w.rand() - 0.5), 0.4, d.z + (this.w.rand() - 0.5), 0, 3, 0, 0.5, 0.4, { tint: HUES.shadow });
    void stage;
  }

  private move(o: Flight, dt: number): boolean {
    const { horde, boss, hero, combos, rand } = this.w, speed = o.v.length() || 1;
    o.age += dt;
    if (o.home) {
      const dx = hero.p.x - o.p.x, dz = hero.p.z - o.p.z, d = Math.hypot(dx, dz) || 1;
      if (d < 1.4 || o.age > 6) return false;
      o.v.set((dx / d) * speed, 0, (dz / d) * speed);
    } else if (o.seek) {
      if (o.to && (o.to.hp <= 0 || o.to.gone || o.hit.has(o.to))) o.to = null;
      if (!o.to && !o.aimed) o.to = this.nearest(o.p.x, o.p.z, 13, o.hit, o.v.x / speed, o.v.z / speed);
      const at = o.to ? { x: o.to.p.x, y: o.to.p.y + 1, z: o.to.p.z } : boss.open && !o.hit.has(boss) && fromBoss(this.w, o.p.x, o.p.z) < (o.aimed ? 40 : 12) ? { x: boss.at.x, y: 1.8, z: boss.at.y } : null;
      if (at) {
        const want = Math.atan2(at.x - o.p.x, at.z - o.p.z), now = Math.atan2(o.v.x, o.v.z), by = turn(want - now), max = o.seek * dt * 2.2, a = now + Math.max(-max, Math.min(max, by)), d = Math.hypot(at.x - o.p.x, at.z - o.p.z);
        o.v.set(Math.sin(a) * speed, 0, Math.cos(a) * speed);
        o.p.y += Math.max(-14, Math.min(14, (at.y - o.p.y) / Math.max(0.08, d / speed))) * dt;
      }
    }
    o.p.addScaledVector(o.v, dt);
    o.left -= speed * dt;
    const { x, z } = o.p, ux = o.v.x / speed, uz = o.v.z / speed;
    if (o.age > 0.05) combos.touch(x, z, 0.4, o.of);
    if (boss.open && !o.hit.has(boss) && fromBoss(this.w, x, z) < 0.3 * o.wide) {
      o.hit.add(boss);
      this.boss(o);
      this.w.debris.burst(x, 2, z, 3, 8, "spark", 0.3);
      if (!o.back) return false;
      if (!o.home) (o.home = true), o.hit.clear(), o.hit.add(boss);
    }
    for (const f of horde.within(x, z, o.wide, Math.max(3.6, o.p.y + 1.6))) {
      if (o.hit.has(f) || f.hp <= 0 || f.p.y < o.p.y - 3.4) continue;
      o.hit.add(f);
      // Tarn's arrows do more the longer they fly.
      const far = o.main && hero.who.id === "tarn" ? 1 + 0.5 * Math.min(1, Math.hypot(x - hero.p.x, z - hero.p.z) / 24) : 1;
      this.blow(f, o, ux, uz, far);
      this.glitter(o.of, x, o.p.y, z, 2, 0.2);
      if (o.splash) this.burst(o, x, z, f);
      if (o.split) { o.split = false; for (let i = 0; i < 3; i++) { const a = Math.atan2(ux, uz) + (i - 1) * 0.9 + (rand() - 0.5) * 0.4; this.fly({ ...o, p: o.p.clone(), v: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(32), harm: o.harm * 0.4, coef: o.coef * 0.4, size: o.size * 0.6, left: 8, pierce: 1, bounce: 0, back: false, splash: 0, split: false, aimed: false }); this.flights[this.flights.length - 1].hit.add(f); } }
      o.harm *= 1 + o.ramp;
      if (o.home || o.aimed || o.pierce-- > 0) continue;
      const next = o.bounce-- > 0 ? this.nearest(x, z, 9, o.hit) : null;
      if (next) { o.pierce = 0; o.left = 11; o.to = next; o.v.set(next.p.x - x, 0, next.p.z - z).setLength(speed); if (o.look === "disc") this.w.arcs.add({ x, y: 1.4, z }, { x: next.p.x, y: 1.2, z: next.p.z }, 0.3, 0.4, 0.09); return true; }
      if (!o.back) return false;
      (o.home = true), o.hit.clear(), o.hit.add(f), (o.pierce = 99);
      return true;
    }
    if (o.left > 0 || o.home) return true;
    if (!o.back) return false;
    (o.home = true), o.hit.clear();
    return true;
  }
  /** Whoever is nearest and not yet hit, ahead if a way is given. */
  private nearest(x: number, z: number, r: number, not: Set<object>, ux?: number, uz?: number): Foe | null {
    let best: Foe | null = null, least = r * r;
    for (const f of this.w.horde.foes) {
      if (f.hp <= 0 || f.golem > 0 || f.rise > 0 || f.gone || f.p.y > 9 || not.has(f)) continue;
      const dx = f.p.x - x, dz = f.p.z - z, s = dx * dx + dz * dz;
      if (s >= least || (ux !== undefined && dx * ux + dz * uz! < Math.sqrt(s) * 0.25)) continue;
      (least = s), (best = f);
    }
    return best;
  }
  private burst(o: Flight, x: number, z: number, not: Foe): void {
    for (const f of this.w.horde.within(x, z, o.splash, 4)) if (f !== not && f.hp > 0) this.blow(f, { ...o, coef: o.coef * 0.4 }, f.p.x - x, f.p.z - z, 0.55);
    this.glitter(o.of, x, 1.2, z, 7, o.splash * 0.4);
    this.w.sound("pop", x, z, 0.35);
  }

  private show(o: Flight, dt: number): void {
    const { props, cards, ribbons, rand } = this.w, { x, y, z } = o.p, a = Math.atan2(o.v.x, o.v.z), tint = HUES[o.of], plain = o.of === "steel", what = MODEL[o.look];
    if (o.look === "crescent") {
      const s = Math.sin(a), c = Math.cos(a), points: Point[] = [];
      for (let i = -5; i <= 5; i++) { const w = (i / 5) * o.wide, b = (i / 5) ** 2 * 1.5; points.push({ x: x + c * w - s * b, y, z: z - s * w - c * b }); }
      ribbons.add(WIND, points, (q) => (o.main ? 0.95 : 0.7) * Math.sin(Math.PI * Math.min(0.97, 0.03 + q * 0.94)) * Math.min(1, o.left / 3 + 0.2), tint, 0.7);
      return;
    }
    if (o.look === "orb" || o.look === "wisp") {
      cards.show(o.of === "fire" ? FLAME : ORB, x, y, z, 0.62 * o.size, 0.05, 0.4, o.of === "fire" ? undefined : tint);
      if (o.look === "wisp") cards.show(ORB, x, y, z, 0.3 * o.size, 0, 0.5, [1, 0.9, 1]);
      if (rand() < dt * 50) cards.add(FLAME, x, y, z, -o.v.x * 0.1, 1, -o.v.z * 0.1, 0.36 * o.size, 0.28, { tint: o.of === "fire" ? undefined : tint, grow: -0.3 });
    } else if (what) {
      Q.setFromAxisAngle(UP, a + o.age * (SPIN[o.look] ?? 0) * 6.283);
      if (o.look === "rock" || o.look === "grain") Q.multiply(Q2.setFromAxisAngle(TILT, o.age * 9));
      props.put(what, o.p, o.size, Q, o.look === "grain" && plain ? WHITE : tint, plain ? 0 : 0.55);
    }
    // A streak behind, so that the eye can follow.
    if (o.look !== "grain" && o.look !== "orb") { const l = Math.min(2.6, o.age * 40) * Math.min(1.6, o.size) / Math.hypot(o.v.x, o.v.z); ribbons.add(WIND, [{ x: x - o.v.x * l, y, z: z - o.v.z * l }, { x: x - o.v.x * l * 0.5, y, z: z - o.v.z * l * 0.5 }, { x, y, z }], (q) => (o.look === "spear" || o.look === "axe" ? 0.42 : 0.24) * o.size * q, tint, plain ? 0.35 : 0.9); }
    if (!plain && o.look !== "wisp" && rand() < dt * 18) this.glitter(o.of, x, y, z, 1, 0.1);
  }
}
const WHITE: RGB = [1, 1, 1];
