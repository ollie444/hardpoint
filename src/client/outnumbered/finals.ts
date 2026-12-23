// The ultimates of those who fight with weapons. They strike with whatever is in the weapon.

import * as THREE from "three";
import type { RGB } from "../pixel3d/models";
import { hex } from "../pixel3d/models";
import { BLACKRAIN_ART, HORIZON_ART, SHAKER_ART, SIX_ART } from "./art";
import type { Arms, Blow } from "./arms";
import { FLAME, SPARK, VAPOUR } from "./gl";
import type { HeroId } from "./heroes";
import { crowd, fromBoss, HUES, type Cast, type World } from "./world";

const CUTS = { lasts: 3.4, every: 0.055, far: 21, r: 2.3, harm: 72, boss: 190 }, RAIN = { lasts: 4.6, every: 0.028, r: 11, hit: 1.7, harm: 58, boss: 120 }, FIVE = { n: 5, lasts: 9 }, SHAKER = { n: 4, every: 0.55, harm: 88 };
const PETAL: RGB = hex("#ffb3cf"), DOWN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
interface Going { t: number; tick: number; n: number; damage: number; area: number; x: number; z: number }

export class Finals {
  private on: { cuts?: Going; rain?: Going; shaker?: Going } = {};
  private falling: { x: number; z: number; t: number }[] = [];
  constructor(private w: World, private arms: Arms) {}
  reset(): void { this.on = {}; this.falling = []; }

  private blow(harm: number, boss: number, push: number, up: number, toss: number): Blow { const { build } = this.w; return { of: build.strikes[Math.floor(this.w.rand() * build.strikes.length)], skill: `final${Math.floor(this.w.stage.motion.clock * 3)}`, harm, coef: 0.12, boss: boss / harm, push, up, toss, main: false }; }
  private go = (at: { x: number; z: number }, area: number, damage: number): Going => ({ t: 0, tick: 0, n: 0, damage, area, x: at.x, z: at.z });

  readonly of: Partial<Record<HeroId, Cast>> = {
    ren: {
      id: "horizon", name: "Ten Thousand Petals", art: HORIZON_ART, part: "both", wait: 0, act: "raise", say: "Three seconds in which everyone around you is cut, again and again.",
      cast: (at, _angle, area, damage) => { this.on.cuts = this.go(at, area, damage); this.w.sound("blade", at.x, at.z, 1.4); this.w.flash(); },
    },
    tarn: {
      id: "blackrain", name: "Black Rain", art: BLACKRAIN_ART, part: "both", wait: 0, act: "raise", spot: { r: (area) => RAIN.r * Math.sqrt(area), far: 24 }, say: "The sky goes dark, and it is arrows. It follows your pointer.",
      cast: (at, _angle, area, damage) => { this.on.rain = this.go(at, area, damage); this.w.sound("horn", at.x, at.z, 0.8); },
    },
    jin: {
      id: "five", name: "Six of Him", art: SIX_ART, part: "both", wait: 0, act: "raise", say: "Five shadows step out of yours, and throw whatever you throw.",
      cast: () => {
        const { hero, cards, sound } = this.w;
        this.arms.doubles = Array.from({ length: FIVE.n }, (_, i) => { const a = hero.yaw + (i / FIVE.n) * 6.283 + 0.6, d = 5.5; return { x: hero.p.x + Math.sin(a) * d, z: hero.p.z + Math.cos(a) * d, yaw: hero.yaw, left: FIVE.lasts }; });
        for (const d of this.arms.doubles) cards.burst(FLAME, d.x, 0.8, d.z, 12, 8, 0.9, 0.5, { tint: HUES.shadow, grow: 0.8, drag: 2, fall: -4 });
        sound("laugh", hero.p.x, hero.p.z, 1);
      },
    },
    goro: {
      id: "shaker", name: "The Mountain Bows", art: SHAKER_ART, part: "both", wait: 0, act: "raise", say: "Four stomps, each wider than the last, at twice your size.",
      cast: (at, _angle, area, damage) => { this.on.shaker = this.go(at, area, damage); this.w.hero.giant = 4; this.w.sound("roar", at.x, at.z, 1.2); },
    },
  };

  step(dt: number): void {
    const { hero, horde, aim, rand, cards, props, sound, shake, combos } = this.w, { cuts, rain, shaker } = this.on, { x, z } = hero.p;
    if (cuts) {
      cuts.t += dt;
      const tint = HUES[this.w.build.strikes[0]], far = CUTS.far * Math.pow(cuts.area, 0.4);
      for (cuts.tick -= dt; cuts.tick <= 0; cuts.tick += CUTS.every) {
        const near = horde.foes.filter((f) => f.hp > 0 && f.golem <= 0 && f.rise <= 0 && Math.hypot(f.p.x - x, f.p.z - z) < far), f = near[Math.floor(rand() * near.length)], a = rand() * 6.283, d = 3 + rand() * far * 0.8, on = f ? { x: f.p.x, z: f.p.z } : { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d }, blow = this.blow(CUTS.harm * cuts.damage, CUTS.boss * cuts.damage, 7, 9, 0.6);
        this.arms.cut(on.x, on.z, rand() * 3.14, 3.4, tint);
        for (const g of horde.within(on.x, on.z, CUTS.r * Math.sqrt(cuts.area), 14)) this.arms.blow(g, blow, g.p.x - x, g.p.z - z);
        if (fromBoss(this.w, x, z) < far && rand() < 0.5) this.arms.boss(blow);
        if (rand() < 0.3) sound("blade", on.x, on.z, 0.5);
      }
      for (let i = 0; i < 2; i++) { const a = rand() * 6.283, d = Math.sqrt(rand()) * far; cards.add(SPARK, x + Math.sin(a) * d, 4 + rand() * 3, z + Math.cos(a) * d, 4, -2, 2, 0.24, 0.9, { tint: PETAL, fall: 2, drag: 0.6 }); }
      shake(0.14);
      if (cuts.t > CUTS.lasts) this.on.cuts = undefined;
    }
    if (rain) {
      rain.t += dt;
      const k = Math.min(1, (8 * dt) / (Math.hypot(aim.x - rain.x, aim.z - rain.z) || 1)), r = RAIN.r * Math.sqrt(rain.area);
      rain.x += (aim.x - rain.x) * k;
      rain.z += (aim.z - rain.z) * k;
      this.w.shade(rain.x, rain.z, r * 1.05, 0.85);
      for (rain.tick -= dt; rain.tick <= 0 && rain.t < RAIN.lasts; rain.tick += RAIN.every) {
        const c = rand() < 0.5 ? crowd(this.w, rain.x, rain.z, r, 2) : null, a = rand() * 6.283, d = Math.sqrt(rand()) * (c ? 2 : r);
        this.falling.push({ x: (c?.x ?? rain.x) + Math.sin(a) * d, z: (c?.z ?? rain.z) + Math.cos(a) * d, t: 0.4 });
      }
      if (rain.t > RAIN.lasts + 0.5) this.on.rain = undefined;
    }
    if (this.falling.length) {
      const o = rain ?? { damage: 1, area: 1 }, tint = HUES[this.w.build.strikes[0]], blow = this.blow(RAIN.harm * o.damage, RAIN.boss * o.damage, 5, 6, 0.35);
      this.falling = this.falling.filter((q) => {
        if ((q.t -= dt) > 0) return props.put("arrow", { x: q.x + q.t * 6, y: q.t * 52, z: q.z }, 1.5, DOWN, tint, blow.of === "steel" ? 0 : 0.5), true;
        for (const f of horde.within(q.x, q.z, RAIN.hit, 5)) this.arms.blow(f, blow, f.p.x - q.x, f.p.z - q.z);
        if (fromBoss(this.w, q.x, q.z) < 0.5) this.arms.boss(blow);
        combos.touch(q.x, q.z, 1, blow.of);
        if (rand() < 0.4) this.arms.glitter(blow.of, q.x, 0.4, q.z, 3);
        if (rand() < 0.2) sound("star", q.x, q.z, 0.4);
        return false;
      });
    }
    if (shaker) {
      shaker.t += dt;
      if (shaker.t >= shaker.n * SHAKER.every && shaker.n < SHAKER.n) {
        const n = shaker.n++, r = (6.5 + n * 3.6) * Math.pow(shaker.area, 0.5);
        this.arms.quake(x, z, r, this.blow(SHAKER.harm * shaker.damage * (1 + n * 0.25), 900 * shaker.damage, 12, 15 + n * 2, 1), 2);
        cards.burst(VAPOUR, x, 0.6, z, 26, 20 + n * 5, 0.9, 0.7, { grow: 1.5, drag: 2.6, tint: hex("#cdb48c"), see: 1 });
        shake(1);
      }
      if (shaker.n >= SHAKER.n) this.on.shaker = undefined;
    }
  }
}
