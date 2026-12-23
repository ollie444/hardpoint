// The small spells, which nobody casts by hand: chains set them off, often, wherever something was hit.

import * as THREE from "three";
import { hex } from "../pixel3d/models";
import type { Arms, Blow } from "./arms";
import { FLAME, SPARK, VAPOUR } from "./gl";
import type { ElementId } from "./heroes";
import { still, type Foe } from "./horde";
import { PROC, type SpellId } from "./spells";
import { fromBoss, HUES, type World } from "./world";

interface Rock { x: number; z: number; t: number; r: number; blow: Blow }
interface Bomb { on: Foe | null; x: number; z: number; y: number; t: number; r: number; blow: Blow }
const ROCK = { fall: 0.42, r: 2.7, harm: 92 }, BOMB = { fuse: 0.7, r: 3.4, harm: 84 }, FORK = { n: 5, far: 9, harm: 62 }, GUST = { r: 5.4, harm: 30 }, LANCE = { far: 13, wide: 1, harm: 66 };
const Q = new THREE.Quaternion(), AXIS = new THREE.Vector3(0.7, 0.2, 0.68).normalize();

export class Motes {
  private rocks: Rock[] = [];
  private bombs: Bomb[] = [];
  constructor(private w: World, private arms: Arms) {}
  reset(): void { this.rocks = []; this.bombs = []; }

  private blow(id: SpellId, of: ElementId, harm: number, boss: number, push = 8, up = 7, toss = 0.5): Blow { return { of, skill: id === "steel.dart" ? "dart" : `mote${of}`, harm, coef: PROC[id], boss, push, up, toss, main: false }; }

  cast(id: SpellId, at: { x: number; z: number }, yaw: number, area: number, damage: number): void {
    const { arcs, horde, cards, combos, sound, rand } = this.w, { x, z } = at, wide = Math.sqrt(area), arms = this.arms;
    const shot = (a: number, off: number, speed: number) => ({ p: new THREE.Vector3(x + Math.sin(a) * off, 1.6, z + Math.cos(a) * off), v: new THREE.Vector3(Math.sin(a) * speed, 0, Math.cos(a) * speed) });
    const plain = { bounce: 0, back: false, splash: 0, split: false, ramp: 0 };
    switch (id) {
      case "earth.mote": this.rocks.push({ x, z, t: ROCK.fall, r: ROCK.r * area * 1.2, blow: this.blow(id, "earth", ROCK.harm * damage, 3, 9, 10, 0.8) }); break;
      case "fire.mote": {
        const on = horde.within(x, z, 3, 6).find((f) => f.hp > 0 && !f.gone) ?? null;
        this.bombs.push({ on, x, z, y: 1, t: BOMB.fuse, r: BOMB.r * area * 1.2, blow: this.blow(id, "fire", BOMB.harm * damage, 3, 13, 10, 0.9) });
        break;
      }
      case "water.mote":
        for (let i = 0, n = 8; i < n; i++) this.arms.fly({ ...this.blow(id, "water", 44 * damage, 2, 7, 5, 0.3), ...plain, look: "shard", ...shot(yaw + (i / n) * 6.283, 0.4, 27), size: 1.1 * wide, wide: 0.8 * wide, left: 8 * wide, pierce: 2, seek: 0 });
        sound("shatter", x, z, 0.4);
        break;
      case "steel.mote":
        for (let i = 0, n = 6; i < n; i++) this.arms.fly({ ...this.blow(id, "steel", 40 * damage, 2, 7, 5, 0.3), ...plain, look: "star", ...shot(yaw + (i / n) * 6.283, 0.4, 30), size: 0.95 * wide, wide: 0.8 * wide, left: 9.5 * wide, pierce: 3, seek: 0 });
        sound("star", x, z, 0.5);
        break;
      case "steel.dart":
        // They go up out of the hero's quiver, wherever it was set off, and come down on somebody.
        for (let i = 0; i < 3; i++) this.arms.fly({ ...this.blow(id, "steel", 78 * damage, 2.4, 8, 6, 0.5), ...plain, look: "arrow", ...shot(yaw + (i - 1) * 1.2 + (rand() - 0.5) * 0.5, 0.5, 30), size: 1.15 * wide, wide: 0.8 * wide, left: 26, pierce: 0, seek: 7 });
        sound("bow", x, z, 0.4);
        break;
      case "shadow.mote":
        for (let i = 0; i < 3; i++) this.arms.fly({ ...this.blow(id, "shadow", 56 * damage, 2.4, 4, 4, 0.2), ...plain, look: "wisp", ...shot(yaw + i * 2.094 + rand(), 0.5, 17), size: 1 * wide, wide: 0.8 * wide, left: 30, pierce: 1, seek: 5 });
        sound("siphon", x, z, 0.4);
        break;
      case "lightning.mote": {
        const some = horde.within(x, z, FORK.far * wide * 1.1, 9).filter((f) => f.hp > 0).sort((a, b) => Math.hypot(a.p.x - x, a.p.z - z) - Math.hypot(b.p.x - x, b.p.z - z)).slice(0, Math.round(FORK.n * Math.max(1, area))), blow = this.blow(id, "lightning", FORK.harm * damage, 4, 6, 6, 0.35);
        for (const f of some) arcs.add({ x, y: 1.6, z }, { x: f.p.x, y: f.p.y + 1.1, z: f.p.z }, 0.5, 0.7, 0.14), arms.blow(f, blow, f.p.x - x, f.p.z - z);
        if (fromBoss(this.w, x, z) < FORK.far) { const p = this.w.boss.body(rand); arcs.add({ x, y: 1.6, z }, p, 0.6, 0.8, 0.14), arms.boss(blow); }
        cards.burst(SPARK, x, 1.4, z, 9, 13, 0.18, 0.4, { tint: HUES.lightning, fall: 12 });
        sound("zap", x, z, 0.8);
        break;
      }
      case "air.mote": {
        const r = GUST.r * area * 1.2, blow = this.blow(id, "air", GUST.harm * damage, 3, 15, 8, 0.95);
        combos.touch(x, z, r, "air");
        for (const f of horde.within(x, z, r, 7)) if (!still(f) || f.p.y < 4) arms.blow(f, blow, f.p.x - x, f.p.z - z);
        if (fromBoss(this.w, x, z) < r) arms.boss(blow);
        cards.burst(VAPOUR, x, 0.8, z, 14, 19, 0.6, 0.4, { grow: 1.3, drag: 3, see: 1 }, 0.5);
        sound("whoosh", x, z, 0.5);
        break;
      }
      case "light.mote": {
        const s = Math.sin(yaw), c = Math.cos(yaw), far = LANCE.far * wide, half = LANCE.wide * area * 1.2, bx = x - s * 1.5, bz = z - c * 1.5, blow = this.blow(id, "light", LANCE.harm * damage, 4, 8, 8, 0.6);
        for (const f of horde.cone(bx, bz, yaw, 0.04, far, 6)) if (Math.abs((f.p.x - bx) * c - (f.p.z - bz) * s) < half + 0.4 * f.size) arms.blow(f, blow, s, c);
        if (fromBoss(this.w, x + s * 3, z + c * 3) < 3) arms.boss(blow);
        combos.sweep(bx, bz, yaw, 0.05, far, "light");
        arcs.add({ x: bx, y: 1.5, z: bz }, { x: bx + s * far, y: 1.5, z: bz + c * far }, half * 1.2, 0, 0.16, HUES.light);
        arcs.add({ x: bx, y: 1.5, z: bz }, { x: bx + s * far, y: 1.5, z: bz + c * far }, half * 0.5, 0, 0.22, [1, 1, 1]);
        sound("beam", x, z, 1.4);
        break;
      }
    }
  }

  step(dt: number): void {
    const { props, cards, debris, sound, shake, rand, horde, combos } = this.w;
    this.rocks = this.rocks.filter((o) => {
      if ((o.t -= dt) <= 0) return this.arms.quake(o.x, o.z, o.r, o.blow, 0.75), false;
      Q.setFromAxisAngle(AXIS, o.t * 14);
      props.put("rock", { x: o.x + o.t * 3, y: 0.6 + o.t * 34, z: o.z - o.t * 2 }, 1.1 * o.r, Q, ROCKY);
      this.w.shade(o.x, o.z, o.r * 0.6, 0.6 * (1 - o.t / ROCK.fall));
      return true;
    });
    this.bombs = this.bombs.filter((o) => {
      if (o.on && !o.on.gone) (o.x = o.on.p.x), (o.z = o.on.p.z), (o.y = o.on.p.y + 1.5 * o.on.size); else o.y = Math.max(0.4, o.y - 12 * dt);
      if ((o.t -= dt) > 0) {
        Q.identity();
        props.put("bomb", o, 0.8 + 0.25 * Math.sin(o.t * 40) ** 2, Q, [1, 1, 1], Math.sin(o.t * 30) > 0.3 ? 0.4 : 0);
        if (rand() < dt * 40) cards.add(SPARK, o.x, o.y + 0.6, o.z, (rand() - 0.5) * 5, 4, (rand() - 0.5) * 5, 0.14, 0.25, { fall: 12 });
        return true;
      }
      combos.touch(o.x, o.z, o.r, "fire");
      for (const f of horde.within(o.x, o.z, o.r, 8)) this.arms.blow(f, o.blow, f.p.x - o.x, f.p.z - o.z);
      if (fromBoss(this.w, o.x, o.z) < o.r) this.arms.boss(o.blow);
      cards.burst(FLAME, o.x, o.y, o.z, 16, 15, 0.8, 0.45, { grow: 0.8, drag: 3.4 }, o.r * 0.2);
      debris.burst(o.x, o.y, o.z, 6, 11, "rubble", 0.5);
      shake(0.18);
      sound("boom", o.x, o.z, 0.45);
      return false;
    });
  }
}
const ROCKY = hex("#a59a94");
