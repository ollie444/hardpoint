// Shadow: strings that drink the life out of a crowd, hands out of the ground, and a skull that will not stop.

import { hex, type RGB } from "../../pixel3d/models";
import { DEAD_ART, HANDS_ART, HEX_ART, SIPHON_ART } from "../art";
import { SOUL, condition } from "../combos";
import type { Point } from "../effects";
import { FLAME, ORB, SPARK, WIND } from "../gl";
import { PROC } from "../spells";
import { still, type Foe } from "../horde";
import { crowd, fromBoss, onBoss, type Cast, type Element, type Held, type World } from "../world";

const SIPHON = { far: 15, half: 0.75, threads: 8, harm: 58, heal: 1.1, boss: 640 };
const HANDS = { r: 5.6, lasts: 2.6, harm: 24, first: 30, boss: 560 };
const HEXED = { leaps: 9, harm: 62, r: 2.7, speed: 27, leap: 13, boss: 470 };
const DEAD = { n: 34, lasts: 16, r: 16 };
const PINK: RGB = hex("#ff7ad0"), BONE: RGB = hex("#efe6cf"), DEEP: RGB = hex("#2a1540");
interface Skull { x: number; y: number; z: number; to: Foe | null; left: number; damage: number; area: number; hit: Set<Foe>; press: number; dx: number; dz: number; t: number }
interface Grip { x: number; z: number; r: number; t: number; damage: number; foes: Foe[]; boss: boolean }

export class Shadow implements Element {
  readonly id = "shadow";
  private press = 0;
  private on = false;
  private threads: { f: Foe; seed: number }[] = [];
  private grips: Grip[] = [];
  private skulls: Skull[] = [];
  private hum = 0;
  /** How well the feast is going, 0 to 1. */
  private fed = 0;
  private calls: { t: number; n: number } | null = null;

  constructor(private w: World) {}

  held: Held = {
    id: "siphon", name: "Soul Siphon", art: SIPHON_ART, part: "both", leaves: "cursed", pose: "pour",
    hold: (dt, on, area, damage) => {
      if (on && !this.on) this.press++;
      this.on = on;
      if (!on) return void (this.threads = []);
      const { hero, horde, boss, combos, cards, rand, ribbons, build } = this.w, hungry = build.has("hungry"), wide = build.has("spread"), feast = build.has("feast"), id = `siphon${this.press}`, a = hero.yaw, most = Math.round(SIPHON.threads * Math.sqrt(area)) + (hungry ? 4 : 0), far = SIPHON.far * Math.pow(area, 0.3) * (wide ? 1.5 : 1), { x, z } = hero.p, hand = { x: x + Math.sin(a) * 1.1, y: 1.9, z: z + Math.cos(a) * 1.1 };
      if ((this.hum -= dt) <= 0) (this.hum = 0.24), this.w.sound("siphon", x, z, 0.5);
      this.threads = this.threads.filter(({ f }) => f.hp > 0 && !f.gone && f.golem <= 0 && Math.hypot(f.p.x - x, f.p.z - z) < far + 3);
      if (this.threads.length < most) {
        const had = new Set(this.threads.map((t) => t.f)), near = horde.cone(x, z, a, wide ? Math.PI : SIPHON.half, far, 12).filter((f) => f.hp > 0 && !had.has(f) && f.poise !== Infinity).sort((p, q) => Math.hypot(p.p.x - x, p.p.z - z) - Math.hypot(q.p.x - x, q.p.z - z));
        for (const f of near.slice(0, most - this.threads.length)) this.threads.push({ f, seed: rand() });
      }
      this.fed = Math.max(0, this.fed - dt * 0.05);
      damage *= build.speed * (feast ? 1 + this.fed : 1);
      const string = (to: Point, seed: number, wide: number) => {
        const points: Point[] = [], n = 10, wave = this.w.stage.motion.clock * 9 + seed * 20;
        for (let i = 0; i <= n; i++) { const k = i / n, bow = Math.sin(k * Math.PI); points.push({ x: hand.x + (to.x - hand.x) * k + Math.sin(wave + k * 7) * bow * 0.7, y: hand.y + (to.y - hand.y) * k + bow * (1.2 + seed), z: hand.z + (to.z - hand.z) * k + Math.cos(wave * 0.8 + k * 6) * bow * 0.7 }); }
        ribbons.add(WIND, points, (k) => wide * (1.3 - 0.7 * k) * (0.8 + 0.3 * Math.sin(k * 14 + wave * 2)), SOUL, 1);
        ribbons.add(WIND, points, (k) => wide * 0.36 * (1.3 - 0.7 * k), PINK, 1);
        if (rand() < dt * 16) { const p = points[Math.floor(rand() * n)]; cards.add(FLAME, p.x, p.y, p.z, (hand.x - to.x) * 1.6, 0.5, (hand.z - to.z) * 1.6, 0.42, 0.3, { tint: SOUL }); }
      };
      for (const { f, seed } of this.threads) {
        string({ x: f.p.x, y: f.p.y + (f.state === "up" ? 1.2 * f.size : 0), z: f.p.z }, seed, 0.24);
        const dead = horde.hurt(f, SIPHON.harm * damage * dt * combos.detonate(f, "shadow", id, f.p.x - x, f.p.z - z), 0, PROC["shadow.held"] * dt);
        if (dead) (this.fed = Math.min(1, this.fed + 0.05)), build.has("burst") && combos.after(0.05, () => { combos.boom(f.p.x, f.p.z, 3.4, 44 * damage, 11); cards.burst(FLAME, f.p.x, 1, f.p.z, 9, 11, 0.7, 0.4, { tint: SOUL, grow: 0.7, drag: 3 }); });
        combos.prime(f, "cursed", 6, id);
        f.slow = Math.max(f.slow, 0.3);
        hero.mine && hero.heal(SIPHON.heal * (hungry ? 1.7 : 1) * dt);
        if (dead && f.state === "up") horde.toss(f, (x - f.p.x) * 0.7, 7 + rand() * 4, (z - f.p.z) * 0.7), cards.burst(FLAME, f.p.x, 1.2, f.p.z, 4, 5, 0.6, 0.5, { tint: SOUL, fall: -5 });
      }
      if (onBoss(this.w, a, 0.2, far)) {
        const p = boss.body(() => 0.5);
        for (let i = 0; i < 3; i++) string({ x: p.x + (i - 1) * 2, y: p.y + i, z: p.z }, i * 0.37, 0.34);
        boss.hurt(SIPHON.boss * damage * dt * combos.strikeBoss("shadow", id));
        combos.primeBoss("cursed", 6, id);
        hero.mine && hero.heal(4 * dt);
      }
      combos.sweep(x, z, a, 0.2, far, "shadow");
    },
  };

  first: Cast = {
    id: "hands", name: "Grave Hands", art: HANDS_ART, part: "both", leaves: "cursed", wait: 4, act: "call", spot: { r: (area) => HANDS.r * area, far: 20 }, say: "Bony hands hold a crowd where it stands.",
    cast: (at, _angle, area, damage) => {
      const { rand } = this.w, r = HANDS.r * area;
      this.w.caught(this.grab(at.x, at.z, r, damage), "held fast");
      if (this.w.build.has("mass")) for (let i = 0; i < 2; i++) { const a = rand() * 6.283, c = crowd(this.w, at.x + Math.sin(a) * 10, at.z + Math.cos(a) * 10, 9, 4), x = c?.x ?? at.x + Math.sin(a) * 9, z = c?.z ?? at.z + Math.cos(a) * 9; this.w.combos.after(0.15 + i * 0.15, () => this.grab(x, z, r * 0.8, damage * 0.8)); }
    },
  };
  private grab(x: number, z: number, r: number, damage: number): number {
    const { horde, boss, combos, spikes, debris, rand, cards } = this.w, caught = horde.within(x, z, r, 2);
    combos.touch(x, z, r, "shadow");
    for (const f of caught) {
      const through = combos.detonate(f, "shadow", "hands", f.p.x - x, f.p.z - z);
      horde.hurt(f, HANDS.first * damage * through, 0.1, PROC["shadow.first"]);
      combos.prime(f, "cursed", 7, "hands");
      if (f.hp > 0 && !f.big) f.stun = Math.max(f.stun, HANDS.lasts);
    }
    for (let i = 0; i < Math.min(40, 9 + r * 3); i++) { const a = rand() * 6.283, d = Math.sqrt(rand()) * r; spikes.add(x + Math.sin(a) * d, z + Math.cos(a) * d, 0.5 + rand() * 0.5, BONE, HANDS.lasts * (0.8 + rand() * 0.3), rand() * 0.14); }
    if (fromBoss(this.w, x, z) < r) boss.hurt(HANDS.boss * damage * combos.strikeBoss("shadow", "hands")), combos.primeBoss("cursed", 7, "hands"), (boss.slow = 2.5);
    debris.burst(x, 0.3, z, 22, 9, "mud", r * 0.6, 1.2);
    cards.burst(FLAME, x, 0.4, z, 16, 9, 0.8, 0.6, { tint: SOUL, fall: -5, grow: 0.5 }, r * 0.7);
    this.grips.push({ x, z, r, t: 0, damage, foes: caught.filter((f) => f.hp > 0), boss: false });
    this.w.ring(x, z, r * 0.6);
    this.w.shake(0.4);
    this.w.sound("rise", x, z);
    return caught.length;
  }

  second: Cast = {
    id: "hex", name: "Hex", art: HEX_ART, part: "detonate", wait: 4.8, act: "push", say: "A laughing skull that leaps from one to the next, and bursts on each.",
    cast: (_at, angle, area, damage) => {
      const { p } = this.w.hero, dx = Math.sin(angle), dz = Math.cos(angle);
      this.skulls.push({ x: p.x + dx * 1.4, y: 1.8, z: p.z + dz * 1.4, to: null, left: HEXED.leaps, damage, area, hit: new Set(), press: 0, dx, dz, t: 0 });
      this.w.sound("laugh", p.x, p.z);
    },
  };

  ult: Cast = {
    id: "dead", name: "Army of the Dead", art: DEAD_ART, part: "both", leaves: "cursed", wait: 0, act: "raise", say: "They come up out of the ground by the dozen, on your side.",
    cast: (_at, _angle, _area, damage) => {
      const { hero, horde, combos } = this.w;
      this.calls = { t: 0, n: Math.round(DEAD.n * Math.min(1.8, damage)) };
      for (const f of horde.within(hero.p.x, hero.p.z, DEAD.r, 3)) combos.prime(f, "cursed", 8, "dead"), horde.hurt(f, 30 * damage);
      this.w.shake(0.8);
      this.w.sound("laugh", hero.p.x, hero.p.z, 1.3);
      this.w.sound("rise", hero.p.x, hero.p.z, 1.2);
    },
  };

  reset(): void { this.threads = []; this.grips = []; this.skulls = []; this.calls = null; }

  step(dt: number): void {
    const { horde, hero, rand, cards, debris, boss, combos, stage } = this.w;
    if (this.calls) {
      const c = this.calls, was = Math.floor((c.t / 1.3) * c.n);
      c.t += dt;
      for (let i = was; i < Math.min(c.n, Math.floor((c.t / 1.3) * c.n)); i++) {
        const a = i * 2.4, d = 3 + Math.sqrt(i / c.n) * 10, x = hero.p.x + Math.sin(a) * d, z = hero.p.z + Math.cos(a) * d;
        horde.shade(x, z, DEAD.lasts * (0.8 + rand() * 0.4), hero.slot, i % 9 === 8 ? "crypt" : i % 4 === 3 ? "boneguard" : "rattler");
        debris.burst(x, 0.3, z, 5, 7, "mud", 0.5);
        cards.burst(FLAME, x, 0.6, z, 4, 5, 0.7, 0.5, { tint: SOUL, fall: -6 });
      }
      if (c.t > 1.4) this.calls = null;
    }
    this.grips = this.grips.filter((g) => {
      g.t += dt;
      for (const f of g.foes) if (f.hp > 0 && f.state === "up" && !f.gone) {
        if (horde.hurt(f, HANDS.harm * g.damage * dt, 0, PROC["shadow.first"] * 0.4 * dt)) horde.toss(f, (rand() - 0.5) * 3, 3, (rand() - 0.5) * 3), (f.p.y = Math.min(f.p.y, 0.4));
        else if (rand() < dt * 1.5) cards.add(FLAME, f.p.x, 0.4, f.p.z, 0, 4, 0, 0.5, 0.4, { tint: SOUL });
      }
      return g.t < HANDS.lasts;
    });
    this.skulls = this.skulls.filter((k) => {
      k.t += dt;
      if (!k.to || k.to.gone || k.to.hp <= 0) {
        let least = (k.press ? HEXED.leap : 26) ** 2;
        k.to = null;
        for (const f of horde.foes) {
          if (f.hp <= 0 || f.golem > 0 || f.rise > 0 || f.p.y > 9 || k.hit.has(f) || f.poise === Infinity) continue;
          const dx = f.p.x - k.x, dz = f.p.z - k.z, s = dx * dx + dz * dz;
          if (!k.press && dx * k.dx + dz * k.dz < Math.sqrt(s) * 0.5) continue; // the first one is ahead
          const rank = s * (condition(f) ? 0.5 : 1);
          if (rank < least) (least = rank), (k.to = f);
        }
      }
      const at = boss.open && (!k.to || rand() < 0.01) && Math.hypot(boss.at.x - k.x, boss.at.y - k.z) < 26 ? { x: boss.at.x, y: boss.tall * 0.4, z: boss.at.y } : null, to = at ?? (k.to ? { x: k.to.p.x, y: k.to.p.y + 1.2, z: k.to.p.z } : { x: k.x + k.dx * 5, y: 1.8, z: k.z + k.dz * 5 });
      const dx = to.x - k.x, dy = to.y - k.y, dz = to.z - k.z, d = Math.hypot(dx, dy, dz) || 1, go = HEXED.speed * dt;
      k.x += (dx / d) * go;
      k.y += (dy / d) * go;
      k.z += (dz / d) * go;
      cards.show(ORB, k.x, k.y, k.z, 0.95, 0, 0.5, SOUL);
      for (const s of [-1, 1]) cards.show(ORB, k.x + Math.cos(stage.look.angle) * 0.24 * s + Math.sin(stage.look.angle) * 0.5, k.y + 0.12, k.z - Math.sin(stage.look.angle) * 0.24 * s + Math.cos(stage.look.angle) * 0.5, 0.2, 0, 0.1, DEEP);
      for (let i = 0; i < 2; i++) cards.add(FLAME, k.x + (rand() - 0.5) * 0.5, k.y + (rand() - 0.3) * 0.6, k.z + (rand() - 0.5) * 0.5, -(dx / d) * 5, 2 + rand() * 2, -(dz / d) * 5, 0.6, 0.35, { tint: SOUL, grow: -0.3 });
      combos.touch(k.x, k.z, 0.7, "shadow");
      const there = at ? fromBoss(this.w, k.x, k.z) < 0.5 : d < 1.1;
      if (there && (at || k.to)) {
        const r = HEXED.r * k.area;
        if (at) boss.hurt(HEXED.boss * k.damage * combos.strikeBoss("shadow", "hex")), (k.x -= (dx / d) * 6), (k.z -= (dz / d) * 6);
        for (const f of horde.within(k.x, k.z, r, 10)) {
          const x = f.p.x - k.x, z = f.p.z - k.z, l = Math.hypot(x, z) || 1;
          horde.hurt(f, HEXED.harm * k.damage * combos.detonate(f, "shadow", `hex${k.press}`, x, z), 0.13, PROC["shadow.second"]);
          if (!still(f) && !f.gone && f.p.y < 4) horde.toss(f, (x / l) * 9 + (rand() - 0.5) * 4, 7 + rand() * 6, (z / l) * 9 + (rand() - 0.5) * 4);
        }
        if (k.to) k.hit.add(k.to);
        k.to = null;
        k.press++;
        k.left--;
        cards.burst(FLAME, k.x, k.y, k.z, 13, 13, 0.9, 0.5, { tint: SOUL, grow: 0.7, drag: 3, fall: -4 });
        cards.burst(SPARK, k.x, k.y, k.z, 6, 14, 0.2, 0.5, { tint: PINK, fall: 12 });
        this.w.shake(0.25);
        this.w.sound("pop", k.x, k.z);
      }
      return k.left > 0 && k.t < 7 && (k.press > 0 || k.to || at || k.t < 1.4);
    });
  }
}
