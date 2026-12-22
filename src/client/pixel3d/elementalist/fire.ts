// Fire: a flamethrower, a pillar of flame out of the ground, and a fireball. Whoever is set alight runs about in a panic.

import { hex, type RGB } from "../models";
import { BALL_ART, FLAMES_ART, PILLAR_ART } from "./art";
import { Column } from "./effects";
import { FLAME, SPARK, VAPOUR } from "./gl";
import { still, type Foe } from "./horde";
import { fromTitan, onTitan, type Cast, type Element, type Held, type World } from "./world";

const JET = { far: 13.5, half: 0.3, harm: 44, titan: 480 };
const PILLAR = { r: 4.4, first: 40, harm: 60, lasts: 2.6, tall: 15, titan: 330 };
const BALL = { r: 5, harm: 58, speed: 30, far: 32, titan: 480 };
const SMOKE: RGB = hex("#4a3b45"), EMBER: RGB = hex("#ffb52e");
interface Pillar { col: Column; x: number; z: number; r: number; t: number; damage: number; on: boolean }
interface Ball { x: number; z: number; dx: number; dz: number; left: number; r: number; damage: number }

export class Fire implements Element {
  readonly id = "fire";
  readonly name = "Fire";
  readonly ink = "#ffc25e";
  private pillars: Pillar[];
  private balls: Ball[] = [];
  private loading = 0;
  private next = 0;

  constructor(private w: World) {
    this.pillars = [0, 1, 2].map(() => ({ col: new Column(w.stage, "fire"), x: 0, z: 0, r: 1, t: 0, damage: 1, on: false }));
  }

  held: Held = {
    id: "flames", name: "Flamethrower", art: FLAMES_ART, part: "prime", leaves: "aflame", steady: true,
    hold: (dt, on, area, damage) => {
      if (!on) return;
      const { hero, horde, titan, cards, rand } = this.w, a = hero.yaw, far = JET.far * Math.pow(area, 0.45), half = Math.min(1.2, JET.half * Math.pow(area, 0.75));
      for (const f of horde.cone(hero.p.x, hero.p.z, a, half, far, 6)) this.burn(f, JET.harm * damage * dt, "flames", Math.sin(a) * 6, Math.cos(a) * 6);
      this.w.combos.sweep(hero.p.x, hero.p.z, a, half, far, "fire");
      if (onTitan(this.w, a, half * 0.4, far)) {
        titan.hurt(JET.titan * damage * dt);
        this.w.combos.primeTitan("aflame", 5, "flames");
        const p = titan.body(rand);
        cards.add(FLAME, p.x, p.y * 0.7, p.z, 0, 5, 0, 0.9, 0.5, { grow: 0.8 });
      }
      // The flames themselves: small and quick at the hands, slowing as they swell and climb.
      const speed = far * 2.9, hx = hero.p.x + Math.sin(a) * 1.15, hz = hero.p.z + Math.cos(a) * 1.15;
      for (this.loading += dt * (105 + 45 * Math.min(area, 3)); this.loading >= 1; this.loading--) {
        const b = a + (rand() + rand() - 1) * half * 1.05, v = speed * (0.75 + rand() * 0.4);
        cards.add(FLAME, hx + Math.sin(b) * rand() * 0.9, 1.8, hz + Math.cos(b) * rand() * 0.9, Math.sin(b) * v, -0.6 + rand() * 2, Math.cos(b) * v, 0.26 + rand() * 0.16, 0.42 + rand() * 0.24, { grow: 3.6 + 2.2 * half, drag: 1.9, fall: -5 });
      }
      if (rand() < dt * 30) cards.add(SPARK, hx, 1.9, hz, Math.sin(a) * speed + (rand() - 0.5) * 14, 3 + rand() * 5, Math.cos(a) * speed + (rand() - 0.5) * 14, 0.11, 0.6, { tint: EMBER, drag: 1, fall: 6 });
    },
  };

  first: Cast = {
    id: "pillar", name: "Flame Pillar", art: PILLAR_ART, part: "both", leaves: "aflame", wait: 3, act: "call", spot: { r: (area) => PILLAR.r * area, far: 20 },
    cast: (at, _angle, area, damage) => {
      const { horde, titan, cards, debris, rand, pools, combos } = this.w, r = PILLAR.r * area, p = this.pillars[this.next++ % this.pillars.length], caught = horde.within(at.x, at.z, r, 14);
      combos.touch(at.x, at.z, r, "fire");
      Object.assign(p, { x: at.x, z: at.z, r, t: 0, damage, on: true });
      for (const f of caught) {
        const dx = f.p.x - at.x, dz = f.p.z - at.z, d = Math.hypot(dx, dz) || 1, out = 3 + rand() * 7;
        if (horde.hurt(f, PILLAR.first * damage * combos.detonate(f, "fire", "pillar", dx, dz))) horde.cover(f, "burnt", 9, 0);
        combos.prime(f, "aflame", 4, "pillar");
        horde.toss(f, (dx / d) * out, 14 + rand() * 9, (dz / d) * out);
      }
      if (fromTitan(this.w, at.x, at.z) < r) titan.hurt(PILLAR.titan * damage * combos.strikeTitan("fire", "pillar")), titan.rock(), combos.primeTitan("aflame", 5, "pillar");
      cards.burst(FLAME, at.x, 0.4, at.z, Math.min(70, 20 + r * 5), 13, 0.8, 0.7, { grow: 1.6, drag: 3, fall: -5 }, r * 0.7);
      debris.burst(at.x, 0.4, at.z, 16, 10, "rubble", r * 0.6);
      pools.add("burnt", at.x, at.z, r * 1.02, 9);
      this.w.ring(at.x, at.z, r * 0.7);
      this.w.shake(0.55);
      this.w.caught(caught.length, "blasted");
    },
  };

  second: Cast = {
    id: "fireball", name: "Fireball", art: BALL_ART, part: "detonate", wait: 3.2, act: "push",
    cast: (_at, angle, area, damage) => {
      const { p } = this.w.hero, dx = Math.sin(angle), dz = Math.cos(angle);
      this.balls.push({ x: p.x + dx * 1.6, z: p.z + dz * 1.6, dx, dz, left: BALL.far, r: BALL.r * area, damage });
      this.w.shake(0.25);
    },
  };

  reset(): void {
    this.balls = [];
    for (const p of this.pillars) p.on = false;
  }

  /** Harm someone with heat, and set them alight. */
  private burn(f: Foe, harm: number, skill: string, vx: number, vz: number): void {
    const { horde, rand, combos } = this.w, dead = horde.hurt(f, harm, 0);
    combos.prime(f, "aflame", 4, skill);
    if (!dead) return;
    horde.cover(f, "burnt", 9, 0);
    if (f.state === "up") horde.toss(f, vx * (0.6 + rand()), 5 + rand() * 6, vz * (0.6 + rand()));
  }

  step(dt: number): void {
    const { horde, titan, cards, rand } = this.w;
    for (const p of this.pillars) {
      if (!p.on) continue;
      p.t += dt;
      const strength = Math.min(1, p.t / 0.14) * Math.min(1, Math.max(0, (PILLAR.lasts + 0.35 - p.t) / 0.5));
      p.on = p.t < PILLAR.lasts + 0.35;
      p.col.set(p.x, p.z, p.r * 0.92, PILLAR.tall * (0.8 + 0.2 * Math.min(2, p.r / PILLAR.r)), p.on ? strength : 0, dt);
      if (!p.on) continue;
      for (const f of horde.within(p.x, p.z, p.r, 9)) {
        const d = Math.hypot(f.p.x - p.x, f.p.z - p.z) || 1;
        this.burn(f, PILLAR.harm * p.damage * dt, "pillar", ((f.p.x - p.x) / d) * 8, ((f.p.z - p.z) / d) * 8);
        if (f.state === "thrown") f.v.y += 30 * dt; // the draught holds them up
      }
      if (fromTitan(this.w, p.x, p.z) < p.r) titan.hurt(PILLAR.titan * 0.5 * p.damage * dt);
      for (let k = p.r * 1.6 * strength; k > rand(); k--) {
        const a = rand() * 6.283, r = p.r * (0.7 + rand() * 0.35);
        cards.add(FLAME, p.x + Math.sin(a) * r, 0.3 + rand() * 1.5, p.z + Math.cos(a) * r, Math.sin(a) * 2, 7 + rand() * 9, Math.cos(a) * 2, 0.5 + rand() * 0.5, 0.45 + rand() * 0.4, { grow: 0.6 });
      }
      if (rand() < dt * 14) cards.add(VAPOUR, p.x + (rand() - 0.5) * p.r, PILLAR.tall * 0.85, p.z + (rand() - 0.5) * p.r, 0, 5, 0, 1.2, 1.2, { grow: 1.2, tint: SMOKE });
      this.w.shake(0.12);
    }
    this.balls = this.balls.filter((b) => {
      const go = BALL.speed * dt;
      b.x += b.dx * go;
      b.z += b.dz * go;
      b.left -= go;
      if (b.left <= 0 || horde.within(b.x, b.z, 1.3, 8)[0] || fromTitan(this.w, b.x, b.z) < 1) return this.explode(b), false;
      const size = 1.15 * Math.sqrt(b.r / BALL.r);
      for (let i = 0; i < 3; i++) cards.show(FLAME, b.x + (rand() - 0.5) * 0.3, 1.9 + (rand() - 0.5) * 0.3, b.z + (rand() - 0.5) * 0.3, size * (1.15 - i * 0.22), 0.02 + 0.16 * (2 - i) * 0.5, rand());
      for (let i = 0; i < 4; i++) cards.add(FLAME, b.x - b.dx * rand(), 1.9 + (rand() - 0.5) * size, b.z - b.dz * rand(), -b.dx * 3 + (rand() - 0.5) * 3, 1 + rand() * 2, -b.dz * 3 + (rand() - 0.5) * 3, size * (0.4 + rand() * 0.4), 0.35 + rand() * 0.3, { grow: -0.2 });
      return true;
    });
    // Those on fire trail flames.
    let alight = 0;
    for (const f of horde.foes) if (f.burn > 0 && f.p.y > -0.2 && rand() < Math.min(0.27, 60 / (alight + 60)) * dt * 30) {
      alight++;
      cards.add(FLAME, f.p.x + (rand() - 0.5) * 0.5, f.p.y + (f.state === "up" ? 0.6 + rand() * 1.1 : rand() * 0.4), f.p.z + (rand() - 0.5) * 0.5, 0, 3 + rand() * 2.5, 0, 0.3 + rand() * 0.22, 0.3 + rand() * 0.25, { grow: 0.5 });
    }
  }

  private explode(b: Ball): void {
    const { horde, titan, cards, debris, pools, rand, combos } = this.w, { x, z, r } = b, caught = horde.within(x, z, r, 14);
    combos.touch(x, z, r, "fire");
    for (const f of caught) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.max(0.3, Math.hypot(dx, dz)), k = 17 * (1.15 - (0.55 * d) / r);
      if (horde.hurt(f, BALL.harm * b.damage * combos.detonate(f, "fire", "fireball", dx, dz))) horde.cover(f, "burnt", 9, 0);
      if (f.p.y < 4 && !still(f)) horde.toss(f, (dx / d) * k * (0.6 + rand() * 0.5), k * (0.6 + rand() * 0.5), (dz / d) * k * (0.6 + rand() * 0.5));
    }
    if (fromTitan(this.w, x, z) < r) titan.hurt(BALL.titan * b.damage * combos.strikeTitan("fire", "fireball")), titan.rock();
    const big = Math.sqrt(r / BALL.r);
    cards.burst(FLAME, x, 1.2, z, Math.min(130, 50 * big * big), 20 * big, 1.15 * big, 0.62, { grow: 0.9, drag: 4.2, fall: -7 }, r * 0.25);
    cards.burst(SPARK, x, 1.5, z, 26, 24, 0.14, 0.8, { tint: EMBER, drag: 1.2, fall: 14 });
    cards.burst(VAPOUR, x, 1.5, z, 12, 9, 1.1, 1.5, { grow: 1.4, drag: 2, fall: -3, tint: SMOKE }, r * 0.5);
    debris.burst(x, 0.5, z, 24, 13, "rubble", 1.2);
    pools.add("burnt", x, z, r * 0.8, 8);
    this.w.ring(x, z, r * 0.5);
    this.w.shake(0.75);
    this.w.caught(caught.length, "blown away");
  }
}
