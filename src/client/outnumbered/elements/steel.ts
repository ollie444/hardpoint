// Steel: a great axe that goes through a crowd in one swing, a leap into the middle of them, and a charge out again.

import { hex, type RGB } from "../../pixel3d/models";
import { CLEAVE_ART, GIANT_ART, LEAP_ART, RUSH_ART } from "../art";
import type { Point } from "../effects";
import { SPARK, VAPOUR, WIND } from "../gl";
import { still, type Foe } from "../horde";
import { fromBoss, onBoss, type Cast, type Element, type Held, type World } from "../world";

const AXE = { far: 5.4, half: 1.15, harm: 52, boss: 360 };
const LEAP = { r: 5.4, harm: 80, boss: 950 };
const RUSH = { wide: 2.7, harm: 44, far: 15, boss: 850 };
const GIANT = { lasts: 11, step: 5 };
const SHINE: RGB = hex("#f1f6ff"), RED: RGB = hex("#ff9a78"), DUST: RGB = hex("#cdb48c");
interface Arc { t: number; x: number; z: number; from: number; to: number; r: number; y: number; wide: number; of: boolean }
interface Crescent { x: number; z: number; dx: number; dz: number; left: number; r: number; damage: number; id: string }

export class Steel implements Element {
  readonly id = "steel";
  private arcs: Arc[] = [];
  private crescents: Crescent[] = [];
  private swings = 0;
  private was = 0;
  private rush: { hit: Set<object>; damage: number; area: number; x: number; z: number } | null = null;
  private stride = 0;

  constructor(private w: World) {}

  held: Held = {
    id: "cleave", name: "Cleave", art: CLEAVE_ART, part: "detonate", pose: "cleave",
    hold: (_dt, on, area, damage) => {
      const { hero } = this.w, half = Math.floor(hero.swing * 2 + 0.6);
      if (on && half !== this.was) this.swing(area, damage, half % 2 ? 1 : -1);
      this.was = half;
    },
  };
  private swing(area: number, damage: number, side: number): void {
    const { hero, horde, boss, combos, rand, build, debris } = this.w, big = hero.big, a = hero.yaw, all = build.has("reaper") && ++this.swings % 3 === 0;
    const far = AXE.far * Math.sqrt(area) * (big > 1.3 ? 2 : 1) * (all ? 1.25 : 1), half = all ? Math.PI : AXE.half, id = `cleave${this.was}`, harm = AXE.harm * damage * (big > 1.3 ? 2 : 1) * (all ? 1.4 : 1), { x, z } = hero.p;
    let n = 0;
    for (const f of all ? horde.within(x, z, far, 5) : horde.cone(x, z, a, half, far, 5)) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.hypot(dx, dz) || 1;
      if (d > far + f.size) continue;
      n++;
      const vx = (dx / d) * 0.75 + (dz / d) * 0.65 * side, vz = (dz / d) * 0.75 - (dx / d) * 0.65 * side, dead = horde.hurt(f, harm * combos.detonate(f, "steel", id, vx, vz), 0.13);
      if (f.gone || still(f)) continue;
      const k = (dead ? 13 : 8) + rand() * 7;
      if (dead || rand() < 0.55 || f.big) horde.toss(f, vx * k, 5 + rand() * 6, vz * k, dead ? 1.5 : 1);
      else if (!f.kind.thing) (f.stun = 0.35), (f.p.x += vx * 0.7), (f.p.z += vz * 0.7);
    }
    combos.sweep(x, z, a, half, far, "steel");
    if (all ? fromBoss(this.w, x, z) < far : onBoss(this.w, a, 0.5, far)) boss.hurt((AXE.boss * harm) / AXE.harm * combos.strikeBoss("steel", id)), debris.burst(x + Math.sin(a) * far * 0.8, 2.4, z + Math.cos(a) * far * 0.8, 6, 12, "spark", 0.3);
    this.arcs.push({ t: 0, x, z, from: a - (all ? 3.3 : 1.35) * side, to: a + (all ? 3.0 : 1.35) * side, r: far * 0.86, y: 1.35 * big, wide: (all ? 1.7 : 1.35) * Math.sqrt(big), of: true });
    if (build.has("sharp")) this.crescents.push({ x, z, dx: Math.sin(a), dz: Math.cos(a), left: 17, r: 2.4 * Math.sqrt(area) * (big > 1.3 ? 1.6 : 1), damage: harm * 0.55, id: `${id}w` });
    this.w.sound("swing", x, z, 0.8);
    if (n) this.w.sound("chop", x, z, Math.min(1, 0.3 + n * 0.05)), this.w.shake(Math.min(0.3, 0.06 + n * 0.02));
    if (n > 7) this.w.caught(n, "cut down");
  }

  first: Cast = {
    id: "leap", name: "Leap", art: LEAP_ART, part: "both", leaves: "airborne", wait: 3.4, act: "leap", spot: { r: (area) => LEAP.r * area, far: 16 }, say: "Over their heads, and down on them.",
    cast: (at, _angle, area, damage) => {
      const { horde, boss, combos, rand, debris, build, hero } = this.w, quake = build.has("quake"), r = LEAP.r * area * (quake ? 1.5 : 1) * (hero.big > 1.3 ? 1.5 : 1), caught = horde.within(at.x, at.z, r, 5);
      let slain = 0;
      combos.touch(at.x, at.z, r, "steel");
      for (const f of caught) {
        const dx = f.p.x - at.x, dz = f.p.z - at.z, d = Math.max(0.4, Math.hypot(dx, dz)), k = 1.15 - (0.55 * d) / r;
        if (horde.hurt(f, LEAP.harm * damage * combos.detonate(f, "steel", "leap", dx, dz), 0.14)) slain++;
        if (f.gone || still(f) || f.p.y > 4) continue;
        horde.toss(f, (dx / d) * 13 * k * (0.5 + rand() * 0.6), (quake ? 15 : 10) + rand() * 6, (dz / d) * 13 * k * (0.5 + rand() * 0.6));
        f.lifter = "leap";
      }
      if (fromBoss(this.w, at.x, at.z) < r) boss.hurt(LEAP.boss * damage * combos.strikeBoss("steel", "leap")), boss.rock();
      debris.burst(at.x, 0.5, at.z, 34, 14, "rubble", 1.2, 1.3);
      debris.burst(at.x, 0.4, at.z, 30, 17, "dust", 1.4, 1.2);
      for (let i = 0; i < 9; i++) { const a = i * 0.698; this.w.spikes.add(at.x + Math.sin(a) * r * 0.62, at.z + Math.cos(a) * r * 0.62, 0.7, hex("#8f8078"), 0.5, 0.03); }
      this.w.crater(at.x, at.z, r * 0.7);
      this.w.ring(at.x, at.z, r * 0.6);
      this.w.shake(0.75);
      this.w.sound("slam", at.x, at.z);
      this.w.caught(caught.length, "sent flying");
      if (slain >= 5 && build.has("bounding")) this.w.ready("steel.first");
    },
  };

  second: Cast = {
    id: "rush", name: "Bull Rush", art: RUSH_ART, part: "prime", leaves: "airborne", wait: 4.6, act: "rush", say: "Head down, straight through all of them.",
    cast: (_at, _angle, area, damage) => {
      const { hero } = this.w, l = Math.hypot(hero.act!.to.x - hero.p.x, hero.act!.to.z - hero.p.z) || 1, far = RUSH.far * (this.w.build.has("bull") ? 1.5 : 1);
      hero.act!.to = { x: hero.p.x + ((hero.act!.to.x - hero.p.x) / l) * far, z: hero.p.z + ((hero.act!.to.z - hero.p.z) / l) * far };
      hero.act!.from.copy(hero.p);
      this.rush = { hit: new Set(), damage, area, x: hero.p.x, z: hero.p.z };
      this.w.sound("rush", hero.p.x, hero.p.z);
    },
  };

  ult: Cast = {
    id: "giant", name: "Giant", art: GIANT_ART, part: "both", leaves: "airborne", wait: 0, act: "raise", say: "Twice the height, twice the axe, and the ground shakes at every step.",
    cast: (_at, _angle, _area, damage) => {
      const { hero, horde, cards } = this.w;
      hero.giant = GIANT.lasts;
      hero.heal(hero.most * 0.35);
      this.might = damage;
      horde.blast(hero.p.x, hero.p.z, 9, 20, 60 * damage);
      cards.burst(VAPOUR, hero.p.x, 1, hero.p.z, 26, 18, 0.9, 0.7, { grow: 1.4, drag: 3, tint: DUST, see: 1 });
      this.w.ring(hero.p.x, hero.p.z, 6);
      this.w.shake(1);
      this.w.sound("roar", hero.p.x, hero.p.z, 1.2);
    },
  };
  private might = 1;

  reset(): void { this.arcs = []; this.crescents = []; this.rush = null; }

  step(dt: number): void {
    const { hero, horde, ribbons, cards, combos, boss, rand, debris } = this.w;
    this.arcs = this.arcs.filter((o) => {
      o.t += dt;
      const k = Math.min(1, o.t / 0.09), fade = Math.max(0, 1 - Math.max(0, o.t - 0.07) / 0.13), n = 14, points: Point[] = [], x = hero.p.x, z = hero.p.z;
      for (let i = 0; i <= n; i++) { const a = o.from + (o.to - o.from) * k * (i / n); points.push({ x: x + Math.sin(a) * o.r, y: o.y + 0.5 * Math.sin((i / n) * 3), z: z + Math.cos(a) * o.r }); }
      ribbons.add(WIND, points, (q) => o.wide * fade * Math.sin(Math.PI * Math.min(0.97, 0.05 + q * 0.95)) * (0.4 + q), this.w.hero.focus > 0 ? RED : SHINE, 0.6);
      return o.t < 0.2;
    });
    this.crescents = this.crescents.filter((c) => {
      const go = 34 * dt;
      c.x += c.dx * go;
      c.z += c.dz * go;
      const points: Point[] = [];
      for (let i = -5; i <= 5; i++) { const s = (i / 5) * c.r, b = (i / 5) ** 2 * 1.5; points.push({ x: c.x + c.dz * s - c.dx * b, y: 1.2, z: c.z - c.dx * s - c.dz * b }); }
      ribbons.add(WIND, points, (q) => 0.95 * Math.sin(Math.PI * Math.min(0.97, 0.03 + q * 0.94)), SHINE, 0.6);
      for (const f of horde.within(c.x, c.z, c.r * 0.8, 3)) {
        if (f.lifter === c.id || f.primer === c.id) continue;
        const dead = horde.hurt(f, c.damage * combos.detonate(f, "steel", c.id, c.dx, c.dz));
        if (!still(f) && !f.gone && (dead || rand() < 0.4)) horde.toss(f, c.dx * (10 + rand() * 6), 5 + rand() * 4, c.dz * (10 + rand() * 6));
        f.lifter = c.id;
      }
      if (fromBoss(this.w, c.x, c.z) < 0) return boss.hurt(c.damage * 3), false;
      return (c.left -= go) > 0;
    });
    this.charge();
    if (hero.giant > 0 && hero.alive) {
      // Every step comes down on somebody.
      const was = this.stride;
      this.stride += dt * (hero.walk > 0.5 ? 3 : 0.8);
      if (Math.floor(this.stride) !== Math.floor(was)) {
        const { x, z } = hero.p;
        for (const f of horde.within(x, z, GIANT.step, 2)) { const dx = f.p.x - x, dz = f.p.z - z, d = Math.hypot(dx, dz) || 1; horde.hurt(f, 34 * this.might * combos.detonate(f, "steel", "giant", dx, dz)); if (!still(f)) horde.toss(f, (dx / d) * 9, 10 + rand() * 5, (dz / d) * 9), (f.lifter = "giant"); }
        debris.burst(x, 0.3, z, 12, 12, "dust", 1.6, 1.3);
        this.w.shake(0.35);
        this.w.sound("step", x, z, 1);
      }
      if (rand() < dt * 20) cards.add(SPARK, hero.p.x + (rand() - 0.5) * 3, rand() * 4, hero.p.z + (rand() - 0.5) * 3, 0, 4, 0, 0.16, 0.5, { tint: RED });
    }
  }

  /** Everybody in the way of the charge goes to one side or the other. */
  private charge(): void {
    const r = this.rush;
    if (!r) return;
    const { hero, horde, boss, combos, rand, debris, cards } = this.w, on = hero.act?.move === "rush", { x, z } = hero.p, s = Math.sin(hero.yaw), c = Math.cos(hero.yaw), wide = RUSH.wide * Math.sqrt(r.area) * (hero.big > 1.3 ? 1.6 : 1);
    for (const f of horde.within(x + s * 0.8, z + c * 0.8, wide, 4)) {
      if (r.hit.has(f)) continue;
      r.hit.add(f);
      const side = (f.p.x - x) * c - (f.p.z - z) * s > 0 ? 1 : -1, k = 8 + rand() * 6;
      horde.hurt(f, RUSH.harm * r.damage, 0.12);
      if (!still(f)) horde.toss(f, s * 13 + c * side * k, 8 + rand() * 6, c * 13 - s * side * k), (f.lifter = "rush");
    }
    if (boss.open && !r.hit.has(boss) && fromBoss(this.w, x, z) < 1.6) r.hit.add(boss), boss.hurt(RUSH.boss * r.damage), boss.rock();
    debris.burst(x - s, 0.3, z - c, 2, 7, "dust", 0.7);
    for (let i = 0; i < 2; i++) cards.add(VAPOUR, x - s + (rand() - 0.5) * 2, 0.5 + rand() * 2, z - c + (rand() - 0.5) * 2, -s * 6, 1, -c * 6, 0.4 + rand() * 0.4, 0.4, { grow: 1, tint: DUST, see: 1 });
    this.w.shake(0.16);
    if (on) return;
    this.rush = null;
    this.w.caught(r.hit.size, "trampled");
    if (!this.w.build.has("bull")) return;
    const near = horde.within(x, z, 6 * r.area, 4) as Foe[];
    for (const f of near) { const dx = f.p.x - x, dz = f.p.z - z, d = Math.hypot(dx, dz) || 1; horde.hurt(f, 60 * r.damage * combos.detonate(f, "steel", "bull", dx, dz)); if (!still(f)) horde.toss(f, (dx / d) * 15, 11 + rand() * 5, (dz / d) * 15); }
    debris.burst(x, 0.5, z, 30, 15, "rubble", 1, 1.3);
    this.w.ring(x, z, 4);
    this.w.shake(0.7);
    this.w.sound("slam", x, z);
  }
}
