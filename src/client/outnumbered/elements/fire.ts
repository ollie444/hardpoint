// Fire: a flamethrower, a pillar of flame out of the ground, and a fireball. Whoever is set alight runs about in a panic.

import { hex, type RGB } from "../../pixel3d/models";
import { BALL_ART, FLAMES_ART, PILLAR_ART, STAR_ART } from "../art";
import { Column } from "../effects";
import { FLAME, SPARK, VAPOUR } from "../gl";
import { PROC } from "../spells";
import { still, type Foe } from "../horde";
import { crowd, fromBoss, onBoss, type Cast, type Element, type Held, type World } from "../world";

const BLUE: RGB = hex("#7fc8ff");
const JET = { far: 13.5, half: 0.3, harm: 44, boss: 480 };
const PILLAR = { r: 4.4, first: 40, harm: 60, lasts: 2.6, tall: 15, boss: 330 };
const BALL = { r: 5, harm: 58, speed: 30, far: 32, boss: 480 };
const STARS = { n: 30, over: 4.4, r: 4.4, harm: 80, boss: 170 };
const EMBERS = { r: 1.9, lasts: 3.2, harm: 34 };
const SMOKE: RGB = hex("#4a3b45"), EMBER: RGB = hex("#ffb52e");
interface Pillar { col: Column; x: number; z: number; r: number; t: number; damage: number; on: boolean; brief: boolean }
interface Star { x: number; z: number; t: number; damage: number; area: number }
interface Ball { x: number; z: number; dx: number; dz: number; left: number; r: number; damage: number }

export class Fire implements Element {
  readonly id = "fire";
  private pillars: Pillar[];
  private balls: Ball[] = [];
  private loading = 0;
  private next = 0;
  /** Meteors on their way, what is left of the shower, and patches of flame left by a roll. */
  private stars: Star[] = [];
  private shower = { left: 0, tick: 0, area: 1, damage: 1 };
  private embers: { x: number; z: number; left: number }[] = [];
  private roar = 0;

  constructor(private w: World) {
    this.pillars = [0, 1, 2, 3, 4, 5].map(() => ({ col: new Column(w.stage, "fire"), x: 0, z: 0, r: 1, t: 0, damage: 1, on: false, brief: false }));
  }

  held: Held = {
    id: "flames", name: "Flamethrower", art: FLAMES_ART, part: "prime", leaves: "aflame", pose: "pour",
    hold: (dt, on, area, damage) => {
      if (!on) return;
      const { hero, horde, boss, cards, rand, build } = this.w, dragon = build.has("dragon"), a = hero.yaw, far = JET.far * Math.pow(area, 0.45) * (dragon ? 1.45 : 1), half = Math.min(1.35, JET.half * Math.pow(area, 0.75) * (build.has("wall") ? 2.5 : 1)), blue = build.has("blue"), hot = this.w.combos;
      if (dragon) damage *= 1.3;
      damage *= build.speed;
      if ((this.roar -= dt) <= 0) (this.roar = 0.16), this.w.sound("flame", hero.p.x, hero.p.z, 0.6);
      const ways = build.has("backdraft") ? [a, a + Math.PI] : [a];
      for (const a of ways) for (const f of horde.cone(hero.p.x, hero.p.z, a, half, far, 6)) this.burn(f, JET.harm * damage * dt * (blue && hot.lit(f) ? 2 : 1), "flames", Math.sin(a) * 6, Math.cos(a) * 6, PROC["fire.held"] * dt);
      this.w.combos.sweep(hero.p.x, hero.p.z, a, half, far, "fire");
      if (onBoss(this.w, a, half * 0.4, far)) {
        boss.hurt(JET.boss * damage * dt);
        this.w.combos.primeBoss("aflame", 5, "flames");
        const p = boss.body(rand);
        cards.add(FLAME, p.x, p.y * 0.7, p.z, 0, 5, 0, 0.9, 0.5, { grow: 0.8 });
      }
      // The flames themselves: small and quick at the hands, slowing as they swell and climb.
      for (const a of ways) {
      const speed = far * 2.9, hx = hero.p.x + Math.sin(a) * 1.15, hz = hero.p.z + Math.cos(a) * 1.15;
      for (this.loading += (dt * (105 + 45 * Math.min(area, 3) + 60 * half)) / ways.length; this.loading >= 1; this.loading--) {
        const b = a + (rand() + rand() - 1) * half * 1.05, v = speed * (0.75 + rand() * 0.4);
        cards.add(FLAME, hx + Math.sin(b) * rand() * 0.9, 1.8, hz + Math.cos(b) * rand() * 0.9, Math.sin(b) * v, -0.6 + rand() * 2, Math.cos(b) * v, 0.26 + rand() * 0.16, 0.42 + rand() * 0.24, { grow: 3.6 + 1.5 * half, drag: 1.9, fall: -5, tint: blue ? BLUE : undefined });
      }
      if (rand() < dt * 30) cards.add(SPARK, hx, 1.9, hz, Math.sin(a) * speed + (rand() - 0.5) * 14, 3 + rand() * 5, Math.cos(a) * speed + (rand() - 0.5) * 14, 0.11, 0.6, { tint: EMBER, drag: 1, fall: 6 });
      }
    },
  };

  first: Cast = {
    id: "pillar", name: "Flame Pillar", art: PILLAR_ART, part: "both", leaves: "aflame", wait: 3, act: "call", spot: { r: (area) => PILLAR.r * area, far: 20 },
    say: "Blows a crowd into the sky, then keeps burning.",
    cast: (at, _angle, area, damage) => this.w.caught(this.erupt(at.x, at.z, PILLAR.r * area, damage), "blasted"),
  };
  private erupt(x: number, z: number, r: number, damage: number): number {
    const { horde, boss, cards, debris, rand, pools, combos } = this.w, brief = !!this.w.chained, p = (brief && this.pillars.find((o) => o.on && o.brief && Math.hypot(o.x - x, o.z - z) < o.r)) || this.pillars[this.next++ % this.pillars.length], caught = horde.within(x, z, r, 14);
    combos.touch(x, z, r, "fire");
    Object.assign(p, { x, z, r, t: 0, damage, on: true, brief });
    for (const f of caught) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.hypot(dx, dz) || 1, out = 3 + rand() * 7;
      if (horde.hurt(f, PILLAR.first * damage * combos.detonate(f, "fire", "pillar", dx, dz), undefined, PROC["fire.first"])) horde.cover(f, "burnt", 9, 0);
      combos.prime(f, "aflame", 4, "pillar");
      horde.toss(f, (dx / d) * out, 14 + rand() * 9, (dz / d) * out);
    }
    if (fromBoss(this.w, x, z) < r) boss.hurt(PILLAR.boss * damage * combos.strikeBoss("fire", "pillar")), boss.rock(), combos.primeBoss("aflame", 5, "pillar");
    cards.burst(FLAME, x, 0.4, z, Math.min(70, 20 + r * 5), 13, 0.8, 0.7, { grow: 1.6, drag: 3, fall: -5 }, r * 0.7);
    debris.burst(x, 0.4, z, 16, 10, "rubble", r * 0.6);
    pools.add("burnt", x, z, r * 1.02, 9);
    this.w.ring(x, z, r * 0.7);
    this.w.shake(0.55);
    this.w.sound("blaze", x, z);
    return caught.length;
  }

  second: Cast = {
    id: "fireball", name: "Fireball", art: BALL_ART, part: "detonate", wait: 3.2, act: "push", say: "Flies until it hits, then clears the ground around.",
    cast: (_at, angle, area, damage) => {
      const { p } = this.w.hero, three = this.w.build.has("trident");
      for (const a of three ? [angle, angle - 0.24, angle + 0.24] : [angle]) {
        const dx = Math.sin(a), dz = Math.cos(a);
        this.balls.push({ x: p.x + dx * 1.6, z: p.z + dz * 1.6, dx, dz, left: BALL.far, r: BALL.r * area, damage: damage * (three ? 0.72 : 1) });
      }
      this.w.shake(0.25);
      this.w.sound("throw", p.x, p.z);
    },
  };

  ult: Cast = {
    id: "starfall", name: "Starfall", art: STAR_ART, part: "both", leaves: "aflame", wait: 0, act: "raise", say: "Thirty meteors, wherever they stand thickest.",
    cast: (_at, _angle, area, damage) => { this.shower = { left: STARS.n, tick: 0, area, damage }; this.w.sound("roar", this.w.hero.p.x, this.w.hero.p.z, 1); },
  };
  rolled(from: { x: number; z: number }): void {
    if (!this.w.build.has("cinders")) return;
    const { p } = this.w.hero;
    for (let i = 0; i <= 5; i++) this.embers.push({ x: from.x + ((p.x - from.x) * i) / 5, z: from.z + ((p.z - from.z) * i) / 5, left: EMBERS.lasts });
  }
  /** Meteors come down on the thickest of them, near where the hero points. */
  private fallen(dt: number): void {
    const { cards, rand, hero, aim, horde } = this.w, s = this.shower;
    if (s.left > 0 && (s.tick -= dt) <= 0) {
      s.tick += STARS.over / STARS.n;
      s.left--;
      const c = rand() < 0.75 ? crowd(this.w, (hero.p.x + aim.x) / 2, (hero.p.z + aim.z) / 2, 26, 4) : null, a = rand() * 6.283, d = rand() * (c ? 3.5 : 15);
      this.stars.push({ x: (c?.x ?? hero.p.x) + Math.sin(a) * d, z: (c?.z ?? hero.p.z) + Math.cos(a) * d, t: 0.62, damage: s.damage, area: s.area });
    }
    this.stars = this.stars.filter((m) => {
      if ((m.t -= dt) <= 0) {
        this.explode({ x: m.x, z: m.z, dx: 0, dz: 1, left: 0, r: STARS.r * m.area, damage: (m.damage * STARS.harm) / BALL.harm }, "starfall", STARS.boss / BALL.boss);
        for (const f of horde.within(m.x, m.z, STARS.r * m.area, 3)) this.w.combos.prime(f, "aflame", 4, "starfall");
        this.w.crater(m.x, m.z, 2.6);
        return false;
      }
      const y = m.t * 62, x = m.x + m.t * 20, z = m.z - m.t * 9;
      for (let i = 0; i < 3; i++) cards.show(FLAME, x + (rand() - 0.5) * 0.5, y + (rand() - 0.5) * 0.5, z, 1.9 - i * 0.4, 0.1 * (2 - i), rand());
      for (let i = 0; i < 5; i++) cards.add(FLAME, x + rand(), y + rand() * 2, z - rand() * 0.5, 9, 26, -4, 0.7 + rand() * 0.7, 0.3 + rand() * 0.2, { grow: -0.3 });
      this.w.shade(m.x, m.z, 2.2 * (1 - m.t), 0.7);
      return true;
    });
    this.embers = this.embers.filter((e) => {
      if ((e.left -= dt) <= 0) return false;
      if (rand() < dt * 14) cards.add(FLAME, e.x + (rand() - 0.5) * 2, 0.3, e.z + (rand() - 0.5) * 2, 0, 4 + rand() * 3, 0, 0.5 + rand() * 0.4, 0.4, { grow: 0.5 });
      for (const f of horde.within(e.x, e.z, EMBERS.r, 2)) this.burn(f, EMBERS.harm * (1 + this.w.build.stat.power) * dt, "cinders", 0, 4, 0.1 * dt);
      return true;
    });
  }

  reset(): void {
    this.balls = [];
    this.stars = [];
    this.embers = [];
    this.shower.left = 0;
    for (const p of this.pillars) (p.on = false), p.col.set(0, 0, 1, 1, 0, 0);
  }

  /** Harm someone with heat, and set them alight. */
  private burn(f: Foe, harm: number, skill: string, vx: number, vz: number, coef: number): void {
    const { horde, rand, combos } = this.w, dead = horde.hurt(f, harm, 0, coef);
    combos.prime(f, "aflame", 4, skill);
    if (!dead) return;
    horde.cover(f, "burnt", 9, 0);
    if (f.state === "up") horde.toss(f, vx * (0.6 + rand()), 5 + rand() * 6, vz * (0.6 + rand()));
  }

  step(dt: number): void {
    const { horde, boss, cards, rand, aim, build } = this.w, walks = build.has("walker");
    this.fallen(dt);
    for (const p of this.pillars) {
      if (!p.on) continue;
      p.t += dt;
      if (walks && p.t > 0.3) { const dx = aim.x - p.x, dz = aim.z - p.z, d = Math.hypot(dx, dz) || 1, go = Math.min(d, 7.5 * dt); p.x += (dx / d) * go; p.z += (dz / d) * go; }
      // One set off by a chain is low and soon over: there may be many.
      const lasts = PILLAR.lasts * (p.brief ? 0.4 : 1), strength = Math.min(1, p.t / 0.14) * Math.min(1, Math.max(0, (lasts + 0.35 - p.t) / 0.5));
      p.on = p.t < lasts + 0.35;
      p.col.set(p.x, p.z, p.r * 0.92, PILLAR.tall * (0.8 + 0.2 * Math.min(2, p.r / PILLAR.r)) * (p.brief ? 0.5 : 1), p.on ? strength : 0, dt);
      if (!p.on) continue;
      for (const f of horde.within(p.x, p.z, p.r, 9)) {
        const d = Math.hypot(f.p.x - p.x, f.p.z - p.z) || 1;
        this.burn(f, PILLAR.harm * p.damage * dt, "pillar", ((f.p.x - p.x) / d) * 8, ((f.p.z - p.z) / d) * 8, PROC["fire.first"] * 0.5 * dt);
        if (f.state === "thrown") f.v.y += 30 * dt; // the draught holds them up
      }
      if (fromBoss(this.w, p.x, p.z) < p.r) boss.hurt(PILLAR.boss * 0.5 * p.damage * dt);
      for (let k = p.r * (p.brief ? 0.5 : 1.6) * strength; k > rand(); k--) {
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
      if (b.left <= 0 || horde.within(b.x, b.z, 1.3, 8)[0] || fromBoss(this.w, b.x, b.z) < 1) return this.explode(b), false;
      const size = 1.15 * Math.sqrt(b.r / BALL.r);
      for (let i = 0; i < 3; i++) cards.show(FLAME, b.x + (rand() - 0.5) * 0.3, 1.9 + (rand() - 0.5) * 0.3, b.z + (rand() - 0.5) * 0.3, size * (1.15 - i * 0.22), 0.02 + 0.16 * (2 - i) * 0.5, rand());
      for (let i = 0; i < 4; i++) cards.add(FLAME, b.x - b.dx * rand(), 1.9 + (rand() - 0.5) * size, b.z - b.dz * rand(), -b.dx * 3 + (rand() - 0.5) * 3, 1 + rand() * 2, -b.dz * 3 + (rand() - 0.5) * 3, size * (0.4 + rand() * 0.4), 0.35 + rand() * 0.3, { grow: -0.2 });
      return true;
    });
  }

  private explode(b: Ball, skill = "fireball", share = 1): void {
    const { horde, boss, cards, debris, pools, rand, combos } = this.w, { x, z, r } = b, caught = horde.within(x, z, r, 14);
    combos.touch(x, z, r, "fire");
    for (const f of caught) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.max(0.3, Math.hypot(dx, dz)), k = 17 * (1.15 - (0.55 * d) / r);
      if (horde.hurt(f, BALL.harm * b.damage * combos.detonate(f, "fire", skill, dx, dz), undefined, PROC["fire.second"])) horde.cover(f, "burnt", 9, 0);
      if (f.p.y < 4 && !still(f)) horde.toss(f, (dx / d) * k * (0.6 + rand() * 0.5), k * (0.6 + rand() * 0.5), (dz / d) * k * (0.6 + rand() * 0.5));
    }
    if (fromBoss(this.w, x, z) < r) boss.hurt(BALL.boss * share * b.damage * combos.strikeBoss("fire", skill)), boss.rock();
    const big = Math.sqrt(r / BALL.r);
    cards.burst(FLAME, x, 1.2, z, Math.min(130, 50 * big * big), 20 * big, 1.15 * big, 0.62, { grow: 0.9, drag: 4.2, fall: -7 }, r * 0.25);
    cards.burst(SPARK, x, 1.5, z, 26, 24, 0.14, 0.8, { tint: EMBER, drag: 1.2, fall: 14 });
    cards.burst(VAPOUR, x, 1.5, z, 12, 9, 1.1, 1.5, { grow: 1.4, drag: 2, fall: -3, tint: SMOKE }, r * 0.5);
    debris.burst(x, 0.5, z, 24, 13, "rubble", 1.2);
    pools.add("burnt", x, z, r * 0.8, 8);
    this.w.ring(x, z, r * 0.5);
    this.w.shake(0.75);
    this.w.sound("boom", x, z);
    if (skill === "fireball" && this.w.build.has("seed")) this.erupt(x, z, r * 0.7, b.damage * 0.7);
    this.w.caught(caught.length, "blown away");
  }
}
