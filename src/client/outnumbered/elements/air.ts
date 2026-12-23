// Air: a gale that bowls soldiers over, a whirlwind that chases the pointer and swallows them, and a lift that hangs
// them in the sky and lets go.

import * as THREE from "three";
import { hex, type RGB } from "../../pixel3d/models";
import { BLOW_ART, EYE_ART, LIFT_ART, WHIRL_ART } from "../art";
import { Column, view, type Point } from "../effects";
import { FLAME, SPARK, SPLASH, VAPOUR, WIND } from "../gl";
import type { Prime } from "../book";
import { SOUL, type Zone } from "../combos";
import type { ElementId } from "../heroes";
import { PROC } from "../spells";
import { still, type Foe } from "../horde";
import { fromBoss, onBoss, type Cast, type Element, type Held, type World } from "../world";

const BLOW = { far: 16, half: 0.42, harm: 64, boss: 450 };
const WHIRL = { r: 6.5, lasts: 6, speed: 9.5, tall: 15, harm: 27, fling: 22, boss: 85 };
const LIFT = { r: 6, rise: 0.55, hang: 2.2, harm: 22, crash: 66, boss: 480 };
const EYE = { r: 15, lasts: 3.4, harm: 26, crash: 95, boss: 300 };
const WHITE: RGB = hex("#ffffff"), PALE: RGB = hex("#d6ebff"), DUST: RGB = hex("#cdb48c"), GOLD: RGB = hex("#ffe45c"), STONE: RGB = hex("#8f8078"), STEEL: RGB = hex("#e6eef8");
/** The order the funnel's shader knows the others by. */
const MIXES = [null, "earth", "fire", "water", "lightning", "air", "steel", "light", "shadow"] as const;
/** What it leaves on whoever is in it, with each of the others mixed in. */
const LEAVES: Partial<Record<ElementId, Prime>> = { earth: "grounded", fire: "aflame", water: "wet", lightning: "charged", light: "judged", shadow: "cursed" };
const TURN = new THREE.Quaternion(), AXIS = new THREE.Vector3(0.6, 0.7, 0.39).normalize();
interface Gust { points: Point[]; vx: number; vz: number; curl: number; left: number; full: number; wide: number; lift: number }
interface Whirl extends Zone { was: Zone["mix"]; col: Column; lasts: number; grown: number; bolt: number; t: number; area: number; damage: number; on: boolean; eaten: number; side: number }
interface Hoist { x: number; z: number; r: number; t: number; damage: number; foes: { f: Foe; high: number }[]; dropped: boolean }

export class Air implements Element {
  readonly id = "air";
  private gusts: Gust[] = [];
  private whirls: Whirl[];
  private hoists: Hoist[] = [];
  private loading = 0;
  private next = 0;
  /** Each press is a blow of its own, which can set off what the last one left. */
  private press = 0;
  private blowing = false;
  private eye: { t: number; damage: number; r: number } | null = null;
  private howl = 0;

  constructor(private w: World) {
    this.whirls = [0, 1].map(() => ({ row: "whirl" as const, by: w.hero.slot, r: WHIRL.r, mix: null, was: null, age: 0, lasts: WHIRL.lasts, grown: 1, bolt: 0, col: new Column(w.stage, "wind"), x: 0, z: 0, t: 0, area: 1, damage: 1, on: false, eaten: 0, side: 0 }));
  }

  held: Held = {
    id: "blow", name: "Blow", art: BLOW_ART, part: "both", leaves: "airborne", pose: "pour",
    hold: (dt, on, area, damage) => {
      if (on && !this.blowing) this.press++;
      this.blowing = on;
      if (!on) return;
      if ((this.howl -= dt) <= 0) (this.howl = 0.2), this.w.sound("wind", this.w.hero.p.x, this.w.hero.p.z, 0.6);
      const { hero, horde, boss, debris, cards, rand, combos } = this.w, id = `blow${this.press}`, build = this.w.build, cyclone = build.has("cyclone"), gale = build.has("gale"), razor = build.has("razor"), hard = gale ? 1.33 : 1, far = BLOW.far * Math.pow(area, 0.45), half = Math.min(1.35, BLOW.half * Math.pow(area, 0.75) * (gale ? 2 : 1));
      damage *= build.speed;
      for (const a of cyclone ? [hero.yaw, hero.yaw + Math.PI] : [hero.yaw]) {
      for (const f of horde.cone(hero.p.x, hero.p.z, a, half, far, 14)) {
        const dx = f.p.x - hero.p.x, dz = f.p.z - hero.p.z, d = Math.hypot(dx, dz) || 1, near = (1.15 - 0.75 * Math.min(1, d / far)) * hard, x = Math.sin(a) * 0.6 + (dx / d) * 0.4, z = Math.cos(a) * 0.6 + (dz / d) * 0.4;
        const dead = horde.hurt(f, BLOW.harm * damage * dt * (0.6 + near) * (razor && f.state === "thrown" ? 2 : 1) * combos.detonate(f, "air", id, x, z), 0, PROC["air.held"] * dt);
        if (f.due || still(f) || f.fate) continue;
        f.stun = Math.max(f.stun, 0.12);
        if (f.state === "up") {
          f.p.x += x * 15 * near * dt;
          f.p.z += z * 15 * near * dt;
          f.pushed += dt * (0.5 + 1.4 * near);
          if (dead || f.pushed > 0.34 + 0.3 * f.seed) (f.pushed = 0), horde.toss(f, x * (15 + rand() * 10) * near, (7 + rand() * 7 * near) * (cyclone ? 1.5 : 1), z * (15 + rand() * 10) * near), (f.crash = 24 * damage), (f.lifter = id);
        } else {
          // Those already in the air are kept there and carried on.
          f.v.x += x * 46 * near * dt;
          f.v.z += z * 46 * near * dt;
          f.v.y += 17 * near * dt;
        }
      }
      if (this.w.build.has("turnback")) horde.turnBack(hero.p.x, hero.p.z, a, half + 0.25, far + 4, hero.slot);
      if (onBoss(this.w, a, half * 0.4, far)) boss.hurt(BLOW.boss * damage * dt * combos.strikeBoss("air", id)), (boss.slow = 0.3);
      combos.sweep(hero.p.x, hero.p.z, a, half * 0.7, far, "air");
      const hx = hero.p.x + Math.sin(a) * 1.3, hz = hero.p.z + Math.cos(a) * 1.3;
      for (this.loading += dt * (34 + 14 * Math.min(3, area)); this.loading >= 1; this.loading--) {
        const b = a + (rand() + rand() - 1) * half, v = far * (2.3 + rand() * 0.9), y = 0.7 + rand() * 2.2, side = (rand() - 0.5) * 0.9;
        this.gust(hx + Math.cos(b) * side, y, hz - Math.sin(b) * side, Math.sin(b) * v, Math.cos(b) * v, (rand() - 0.5) * 7, 0.4 + rand() * 0.12, 0.2 + rand() * 0.16);
        if (rand() < 0.5) cards.add(VAPOUR, hx + Math.sin(b) * 2, 0.4, hz + Math.cos(b) * 2, Math.sin(b) * v * 0.7, 0.5 + rand() * 2, Math.cos(b) * v * 0.7, 0.24 + rand() * 0.22, 0.5, { grow: 1.8, drag: 1.2, tint: DUST, see: 1 });
        if (rand() < 0.25) debris.fling(hx + Math.sin(b) * (2 + rand() * 6), 0.4, hz + Math.cos(b) * (2 + rand() * 6), "leaf", Math.sin(b) * v * 0.6, 4 + rand() * 5, Math.cos(b) * v * 0.6, 0.6);
      }
      }
    },
  };

  first: Cast = {
    id: "whirlwind", name: "Whirlwind", art: WHIRL_ART, part: "prime", leaves: "airborne", wait: 6.5, act: "call", say: "Chases your pointer and swallows whoever is in the way.",
    cast: (_at, angle, area, damage) => {
      const { p, slot } = this.w.hero;
      for (const off of this.w.build.has("twins") ? [-0.8, 0.8] : [0]) {
      const w = this.whirls[this.next++ % this.whirls.length];
      Object.assign(w, { x: p.x + Math.sin(angle + off) * 4, z: p.z + Math.cos(angle + off) * 4, side: off * 7, by: slot, t: 0, area, damage, on: true, eaten: 0, mix: null, was: null, age: 0, lasts: WHIRL.lasts, grown: 1, bolt: 0 });
      if (!this.w.combos.zones.includes(w)) this.w.combos.zones.push(w);
      }
      this.w.shake(0.3);
      this.w.sound("gale", p.x, p.z);
    },
  };

  second: Cast = {
    id: "lift", name: "Lift", art: LIFT_ART, part: "prime", leaves: "airborne", wait: 4.4, act: "call", say: "Hangs them in the sky, then slams them down.", spot: { r: (area) => LIFT.r * area, far: 20 },
    cast: (at, _angle, area, damage) => {
      const { horde, boss, rand, build } = this.w, down = build.has("downburst"), r = LIFT.r * area * (down ? 1.3 : 1), caught = horde.within(at.x, at.z, r, 3);
      for (const f of caught) {
        horde.hurt(f, LIFT.harm * damage, undefined, PROC["air.second"]);
        horde.toss(f, 0, 0, 0, 0.22);
        f.lifter = "lift";
        f.struck = false;
      }
      this.w.combos.touch(at.x, at.z, r, "air");
      this.hoists.push({ x: at.x, z: at.z, r, t: 0, damage: damage * (down ? 2 : 1), dropped: false, foes: caught.map((f) => ({ f, high: 8 + rand() * 5 })) });
      if (fromBoss(this.w, at.x, at.z) < r) boss.hurt(LIFT.boss * damage), boss.rock(), (boss.slow = 2);
      this.w.ring(at.x, at.z, r * 0.7);
      this.w.shake(0.3);
      this.w.caught(caught.length, "lifted");
      this.w.sound("lift", at.x, at.z);
    },
  };

  ult: Cast = {
    id: "eye", name: "Eye of the Storm", art: EYE_ART, part: "both", leaves: "airborne", wait: 0, act: "raise", say: "Everyone near you goes round you, and then away.",
    cast: (_at, _angle, area, damage) => { this.eye = { t: 0, damage, r: EYE.r * Math.pow(area, 0.6) }; this.w.sound("gale", this.w.hero.p.x, this.w.hero.p.z, 1.4); },
  };
  /** They go round the hero, faster and faster, wherever the hero goes; then all are let go at once. */
  private orbit(dt: number): void {
    const e = this.eye!, { hero, horde, boss, rand, combos, cards, debris } = this.w, { x: cx, z: cz } = hero.p, k = Math.min(1, e.t / 0.5);
    e.t += dt;
    const over = e.t > EYE.lasts || !hero.alive;
    combos.touch(cx, cz, e.r * 0.7, "air");
    let n = 0;
    for (const f of horde.foes) {
      const x = f.p.x - cx, z = f.p.z - cz, l = Math.hypot(x, z) || 1;
      if (l > e.r + 2 || f.state === "down" || f.golem > 0 || f.gone || f.rise > 0 || still(f) || f.fate) continue;
      if (over) {
        if (f.state !== "thrown") continue;
        n++;
        horde.hurt(f, 40 * e.damage * combos.detonate(f, "air", "eye", x, z));
        const v = 26 + rand() * 16;
        f.v.set((x / l) * v + (z / l) * 8, 9 + rand() * 9, (z / l) * v - (x / l) * 8);
        f.float = 0;
        f.crash = EYE.crash * e.damage;
        f.struck = false;
        continue;
      }
      if (f.state === "up") { horde.toss(f, 0, 7, 0); if ((f.state as string) !== "thrown") { horde.hurt(f, 40 * e.damage * dt, 0, 0.1 * dt); continue; } f.lifter = "eye"; }
      if (f.struck) continue;
      const want = 4.5 + f.seed * (e.r - 6), high = 1.6 + ((f.seed * 7.3) % 1) * 8, round = (13 + 9 * (e.t / EYE.lasts)) * k;
      f.float = 0.08;
      f.v.set((z / l) * round + (x / l) * Math.max(-12, Math.min(12, (want - l) * 4)), Math.max(-9, Math.min(14, (high - f.p.y) * 5)), -(x / l) * round + (z / l) * Math.max(-12, Math.min(12, (want - l) * 4)));
      horde.hurt(f, EYE.harm * e.damage * dt, 0, 0.1 * dt);
    }
    if (fromBoss(this.w, cx, cz) < e.r) boss.hurt(over ? 900 * e.damage : EYE.boss * e.damage * dt), (boss.slow = 0.5);
    for (let i = 0; i < [5, 3, 2][view.calm]; i++) {
      const a = rand() * 6.283, r = 3 + rand() * (e.r - 3), v = 24;
      this.gust(cx + Math.sin(a) * r, 0.4 + rand() * 9, cz + Math.cos(a) * r, Math.cos(a) * v, -Math.sin(a) * v, -v / r, 0.4, 0.22 + rand() * 0.16, 1);
      if (i < 2) cards.add(VAPOUR, cx + Math.sin(a) * r, 0.4, cz + Math.cos(a) * r, Math.cos(a) * 13, 1 + rand() * 2, -Math.sin(a) * 13, 0.4 + rand() * 0.4, 0.5, { grow: 1.2, tint: DUST, see: 1 });
      if (rand() < 0.3) debris.fling(cx + Math.sin(a) * r, 1 + rand() * 5, cz + Math.cos(a) * r, "leaf", Math.cos(a) * 18, 5, -Math.sin(a) * 18, 0.8);
    }
    this.w.shake(0.06);
    if (!over) return;
    this.eye = null;
    for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.283; this.gust(cx + Math.sin(a) * 4, 0.6 + rand() * 4, cz + Math.cos(a) * 4, Math.sin(a) * 50, Math.cos(a) * 50, 2, 0.4, 0.4); }
    this.w.ring(cx, cz, 6);
    this.w.shake(1);
    this.w.sound("boom", cx, cz, 1);
    this.w.caught(n, "hurled away");
  }

  reset(): void {
    this.gusts = [];
    this.hoists = [];
    this.eye = null;
    for (const w of this.whirls) (w.on = false), w.col.set(0, 0, 1, 1, 0, 0);
  }

  /** A streak of moving air. */
  private gust(x: number, y: number, z: number, vx: number, vz: number, curl: number, left: number, wide: number, lift = 0): void {
    if (this.gusts.length < 160) this.gusts.push({ points: [{ x, y, z }], vx, vz, curl, left, full: left, wide, lift });
  }

  step(dt: number): void {
    const { ribbons } = this.w;
    this.gusts = this.gusts.filter((g) => {
      if ((g.left -= dt) <= 0) return false;
      const head = g.points[g.points.length - 1], a = g.curl * dt, c = Math.cos(a), s = Math.sin(a);
      [g.vx, g.vz] = [g.vx * c - g.vz * s, g.vx * s + g.vz * c];
      g.points.push({ x: head.x + g.vx * dt, y: Math.max(0.2, head.y + g.lift * dt), z: head.z + g.vz * dt });
      if (g.points.length > 9) g.points.shift();
      const k = Math.min(1, (g.left / g.full) * 2.2);
      ribbons.add(WIND, g.points, (q) => g.wide * k * Math.sin(Math.PI * Math.min(0.94, 0.08 + q * 0.9)), g.wide > 0.27 ? WHITE : PALE);
      return true;
    });
    if (this.eye) this.orbit(dt);
    for (const w of this.whirls) if (w.on) this.spin(w, dt);
    this.hoists = this.hoists.filter((h) => this.hold(h, dt));
  }

  private spin(w: Whirl, dt: number): void {
    const { horde, boss, aim, cards, debris, rand, combos } = this.w, { mix } = w;
    w.grown += ((mix === "air" ? 1.35 : 1) - w.grown) * Math.min(1, dt * 4);
    if (mix !== w.was) (w.was = mix), (w.lasts = Math.max(w.lasts, w.t + (mix === "air" ? 7 : 4.5)));
    const wide = Math.pow(w.area, 0.75) * w.grown, reach = WHIRL.r * wide * (this.w.build.has("vacuum") ? 1.5 : 1) * (mix === "shadow" ? 1.4 : 1), tall = WHIRL.tall * Math.min(1.5, Math.sqrt(Math.max(1, w.area)));
    w.t += dt;
    const strength = Math.min(1, w.t / 0.5) * Math.min(1, Math.max(0, (w.lasts - w.t) / 0.6)), dx = aim.x + w.side * Math.cos(this.w.hero.yaw) - w.x, dz = aim.z - w.side * Math.sin(this.w.hero.yaw) - w.z, d = Math.hypot(dx, dz), go = Math.min(WHIRL.speed * dt, d);
    w.on = w.t < w.lasts;
    w.r = reach;
    w.col.mix.value = MIXES.indexOf(mix);
    const nx = w.x + (dx / (d || 1)) * go, nz = w.z + (dz / (d || 1)) * go;
    if (fromBoss(this.w, nx, nz) > Math.min(1, fromBoss(this.w, w.x, w.z))) (w.x = nx), (w.z = nz); // it stays against the boss, not under it
    w.col.set(w.x, w.z, 4 * Math.min(1.6, wide) * (0.4 + 0.6 * strength), tall, w.on ? strength : 0, dt);
    if (!w.on) return combos.zones.splice(combos.zones.indexOf(w), 1), this.w.caught(w.eaten, "swallowed");
    combos.touch(w.x, w.z, reach * 0.4, "air", w);
    this.stir(w, reach, tall, dt);
    for (const f of horde.foes) {
      const x = f.p.x - w.x, z = f.p.z - w.z, l = Math.hypot(x, z) || 1;
      if (l > reach || f.p.y > tall + 2 || f.state === "down" || f.golem > 0 || (f.state === "thrown" && (f.struck || f.fate))) continue;
      if (f.state === "up") {
        // Dragged in along the ground, then snatched up.
        const pull = 13 * (1 - l / reach) + 4;
        f.p.x += (-(x / l) * pull + (z / l) * pull * 0.8) * dt;
        f.p.z += (-(z / l) * pull - (x / l) * pull * 0.8) * dt;
        f.stun = 0.15;
        if (l > reach * 0.62) continue;
        w.eaten++;
        horde.toss(f, 0, 6, 0);
        f.lifter = "whirlwind";
      }
      if (f.p.y > tall * (0.62 + 0.3 * f.seed)) { // out of the top
        const k = 15 + rand() * 9;
        f.v.set((x / l) * k * 0.6 + (z / l) * k, 5 + rand() * 6, (z / l) * k * 0.6 - (x / l) * k);
        f.crash = WHIRL.fling * w.damage;
        f.float = 0;
        f.p.y = Math.max(f.p.y, tall + 2.1); // and past its reach
        continue;
      }
      const orbit = (1.1 + (f.p.y / tall) * 3.4) * wide * (0.8 + 0.4 * f.seed), round = 15 + 5 * f.seed, inward = Math.max(-14, Math.min(14, (orbit - l) * 6));
      f.float = 0.08;
      f.v.set((z / l) * round + (x / l) * inward, 5.5 + 4 * f.seed, -(x / l) * round + (z / l) * inward);
      horde.hurt(f, WHIRL.harm * w.damage * dt * (mix === "earth" || mix === "steel" ? 3.4 : mix ? 1.7 : 1), 0, PROC["air.first"] * dt);
      const left = LEAVES[mix ?? "air"];
      if (left && left !== "grounded") combos.prime(f, left, 6, "whirlwind");
      f.crash = WHIRL.fling * w.damage;
    }
    if (fromBoss(this.w, w.x, w.z) < reach) boss.hurt(WHIRL.boss * w.damage * dt * (mix ? 1.5 : 1)), (boss.slow = 0.5), LEAVES[mix ?? "air"] && combos.primeBoss(LEAVES[mix ?? "air"]!, 5, "whirlwind");
    for (let k = 0; k < 2; k++) if (rand() < [1, 0.4, 0.2][view.calm]) {
      const a = rand() * 6.283, r = reach * (0.35 + rand() * 0.5), v = 17, y = 0.3 + rand() * 1.4;
      this.gust(w.x + Math.sin(a) * r, y + (k ? rand() * tall * 0.7 : 0), w.z + Math.cos(a) * r, Math.cos(a) * v, -Math.sin(a) * v, -v / r, 0.42, 0.24, k ? 5 : 1.5);
      cards.add(VAPOUR, w.x + Math.sin(a) * r * 0.8, 0.4, w.z + Math.cos(a) * r * 0.8, Math.cos(a) * 9, 2 + rand() * 3, -Math.sin(a) * 9, 0.32 + rand() * 0.4, 0.55, { grow: 1.3, tint: DUST, see: 1 });
    }
    if (rand() < dt * 9) { const a = rand() * 6.283; debris.fling(w.x + Math.sin(a) * 2, 1, w.z + Math.cos(a) * 2, "leaf", Math.cos(a) * 12, 12 + rand() * 8, -Math.sin(a) * 12, 0.8); }
  }

  /** What another element adds to it. */
  private stir(w: Whirl, reach: number, tall: number, dt: number): void {
    const { horde, cards, debris, arcs, rand, combos, stage } = this.w, { mix } = w, { clock } = stage.motion;
    if (mix === "earth") for (let i = 0; i < 10; i++) {
      // Boulders going round, higher the further out.
      const k = (i * 0.618) % 1, up = 0.6 + k * tall * 0.8, r = (2.2 + k * 3.8) * Math.min(2, reach / WHIRL.r), a = clock * (6.5 - k * 2.4) + i * 2.4;
      TURN.setFromAxisAngle(AXIS, clock * 5 + i);
      debris.chunks.put({ x: w.x + Math.sin(a) * r, y: up, z: w.z + Math.cos(a) * r }, 0.8 + ((i * 0.37) % 1) * 1.2, TURN, STONE, 0);
    }
    if (mix === "fire") for (let i = 0; i < 2; i++) {
      const a = rand() * 6.283, k = rand(), r = reach * (0.25 + 0.4 * k), v = 15;
      cards.add(FLAME, w.x + Math.sin(a) * r, 0.5 + k * tall * 0.8, w.z + Math.cos(a) * r, Math.cos(a) * v, 5, -Math.sin(a) * v, 0.6 + rand() * 0.6, 0.35, { grow: 0.4 });
    }
    if (mix === "water") for (let i = 0; i < 2; i++) {
      const a = rand() * 6.283, k = rand(), r = reach * (0.25 + 0.45 * k), v = 15;
      cards.add(SPLASH, w.x + Math.sin(a) * r, 0.3 + k * tall * 0.8, w.z + Math.cos(a) * r, Math.cos(a) * v + Math.sin(a) * 5, 3 + rand() * 5, -Math.sin(a) * v + Math.cos(a) * 5, 0.35 + rand() * 0.45, 0.45, { fall: 16 });
    }
    if (mix === "steel") for (let i = 0; i < 9; i++) {
      // Blades going round, flashing as they pass.
      const k = (i * 0.618) % 1, up = 0.7 + k * tall * 0.6, r = (2.4 + k * 3.6) * Math.min(2, reach / WHIRL.r), a = clock * (11 - k * 3) + i * 2.4, b = a - 0.42;
      arcs.add({ x: w.x + Math.sin(b) * r, y: up, z: w.z + Math.cos(b) * r }, { x: w.x + Math.sin(a) * r, y: up + 0.25, z: w.z + Math.cos(a) * r }, 0.34, 0, 0.01, STEEL);
    }
    if (mix === "light") for (let i = 0; i < 3; i++) { const a = clock * 5 + i * 2.094, r = reach * 0.6; cards.add(FLAME, w.x + Math.sin(a) * r, 1 + i * 2.4, w.z + Math.cos(a) * r, Math.cos(a) * 12, 3, -Math.sin(a) * 12, 0.9, 0.3, { tint: GOLD, grow: 0.3 }); }
    if (mix === "shadow") for (let i = 0; i < 3; i++) { const a = rand() * 6.283, r = reach * (0.5 + rand() * 0.6); cards.add(FLAME, w.x + Math.sin(a) * r, 0.5 + rand() * tall * 0.6, w.z + Math.cos(a) * r, Math.cos(a) * 14 - Math.sin(a) * 8, 2, -Math.sin(a) * 14 - Math.cos(a) * 8, 0.7, 0.4, { tint: SOUL }); }
    if ((w.bolt -= dt) > 0) return;
    w.bolt = 0.12;
    if (mix === "water") for (const f of horde.within(w.x, w.z, reach * 1.35, 3)) combos.prime(f, "wet", 6, "whirlwind");
    if (mix !== "lightning") return;
    const near = horde.within(w.x, w.z, reach * 1.5, 4), y = 1.5 + rand() * tall * 0.5, a = rand() * 6.283, from = { x: w.x + Math.sin(a) * 1.4, y, z: w.z + Math.cos(a) * 1.4 };
    for (let i = 0; i < 2; i++) {
      const f = near[Math.floor(rand() * near.length)], b = rand() * 6.283;
      arcs.add(from, f ? { x: f.p.x, y: f.p.y + 1, z: f.p.z } : { x: w.x + Math.sin(b) * reach, y: 0.2, z: w.z + Math.cos(b) * reach }, 0.42, 0.7, 0.12);
      if (!f) continue;
      horde.of = "lightning";
      horde.hurt(f, 26 * w.damage, 0.1, 0.06);
      horde.of = "air";
      combos.prime(f, "charged", 6, "whirlwind");
      f.stun = Math.max(f.stun, 0.5);
      cards.burst(SPARK, f.p.x, f.p.y + 1, f.p.z, 3, 9, 0.15, 0.35, { tint: GOLD, fall: 12 });
    }
  }

  /** Up they go, there they hang, and down they come. */
  private hold(h: Hoist, dt: number): boolean {
    const { horde, cards, debris, rand } = this.w;
    h.t += dt;
    if (h.t < LIFT.hang) {
      for (const { f, high } of h.foes) {
        if (f.state !== "thrown" || f.struck || f.fate) continue;
        f.float = 0.08;
        const want = high * Math.min(1, h.t / LIFT.rise) + Math.sin(h.t * 5 + f.seed * 20) * 0.4;
        f.v.set(f.v.x * 0.9, Math.max(-6, Math.min(22, (want - f.p.y) * 9)), f.v.z * 0.9);
      }
      if (h.t < LIFT.hang - 0.35) for (let k = Math.min(5, h.r * 0.4) * dt * 30; k > rand(); k--) {
        const a = rand() * 6.283, r = h.r * (0.25 + 0.75 * rand()), v = 9;
        this.gust(h.x + Math.sin(a) * r, 0.2 + rand() * 2, h.z + Math.cos(a) * r, Math.cos(a) * v, -Math.sin(a) * v, -v / r, 0.5, 0.17 + rand() * 0.14, 13 + rand() * 5);
      }
      return true;
    }
    if (!h.dropped) {
      h.dropped = true;
      for (const { f } of h.foes) if (f.state === "thrown" && !f.struck && !f.fate) (f.float = 0), (f.crash = LIFT.crash * h.damage), f.v.set((rand() - 0.5) * 3, -40, (rand() - 0.5) * 3);
    }
    if (h.t < LIFT.hang + 0.2) return true;
    // The gust that slams them down spreads over the ground.
    for (const f of horde.within(h.x, h.z, h.r * 1.4, 1)) if (f.state === "up" && !still(f)) horde.toss(f, (f.p.x - h.x) * 1.4, 5 + rand() * 3, (f.p.z - h.z) * 1.4);
    for (let i = 0; i < Math.min(60, h.r * 5); i++) {
      const a = rand() * 6.283, r = h.r * (0.5 + rand() * 0.5), k = 9 + rand() * 8;
      cards.add(VAPOUR, h.x + Math.sin(a) * r, 0.4, h.z + Math.cos(a) * r, Math.sin(a) * k, 1 + rand() * 2, Math.cos(a) * k, 0.4 + rand() * 0.45, 0.7, { grow: 1.5, drag: 3, tint: DUST, see: rand() < 0.5 ? 1 : 0 });
    }
    debris.burst(h.x, 0.4, h.z, 24, 10, "rubble", h.r * 0.8);
    this.w.ring(h.x, h.z, h.r * 0.8);
    this.w.shake(0.7);
    return false;
  }
}
