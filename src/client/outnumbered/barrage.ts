// What the enemy sends from behind its lines: stones, arrows, bones and fire, in patterns that are marked on the ground
// before they land. The host says when, what and where; every page works the same pattern out from the same seed, and
// each answers for its own heroes.

import * as THREE from "three";
import { hex, rng, type RGB } from "../pixel3d/models";
import { MAX_ZONES } from "../pixel3d/shaders";
import { FLAME, SPARK } from "./gl";
import type { World } from "./world";

/** Which host's, where, from what seed, and how hard to dodge, 0 to 3. */
export type Salvo = [host: number, x: number, z: number, seed: number, level: number];
type Ground = Omit<World, "hero" | "build" | "aim" | "ready" | "rest">;
interface Falling { x: number; z: number; t: number; time: number; size: number }
const STONE: RGB = hex("#8b8590"), BONE: RGB = hex("#eee2c0"), SHAFT: RGB = hex("#fff2cf"), TURN = new THREE.Quaternion(), AXIS = new THREE.Vector3(0.5, 0.7, 0.5).normalize();
/** What each takes off a hero, before the act and the threat. */
const HARM = 13;

export class Barrage {
  private falling: Falling[] = [];
  constructor(private w: Ground) {}

  clear(): void { this.falling = []; }

  step(dt: number): void {
    const { debris, stage } = this.w;
    this.falling = this.falling.filter((f) => {
      f.t += dt;
      const left = f.time - f.t;
      if (left <= 0) return false;
      // Seen only for the last of the way down.
      if (left < 0.6) debris.chunks.put({ x: f.x - left * 9, y: 1 + left * 44, z: f.z - left * 5 }, f.size, TURN.setFromAxisAngle(AXIS, stage.motion.clock * 7 + f.x), STONE, 0);
      return true;
    });
  }

  send([host, x, z, seed, level]: Salvo): void {
    const { danger } = this.w;
    if (danger.list.length > MAX_ZONES - 12) return;
    const rand = rng(seed), time = 1.45 - 0.1 * level;
    [this.stones, this.arrows, this.bones, this.fire][host].call(this, x, z, rand, level, time);
    this.w.sound(["throw", "whoosh", "rise", "blaze"][host], x, z, 0.7);
  }
  private get harm(): number { return HARM * this.w.horde.harm; }
  /** Whoever of theirs is standing there is no safer than a hero. */
  private scatter(x: number, z: number, r: number, up: number): void {
    const { horde, rand } = this.w;
    for (const f of horde.within(x, z, r, 1)) if (!f.big) horde.toss(f, (f.p.x - x) * 2.4 + (rand() - 0.5) * 4, up + rand() * 4, (f.p.z - z) * 2.4 + (rand() - 0.5) * 4);
  }

  /** Stones out of the sky: one on the hero, and the rest where they might run to. */
  private stones(x: number, z: number, rand: () => number, level: number, time: number): void {
    const { danger, debris, shake, sound } = this.w, n = 4 + level * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n - 1)) * 6.283 + rand() * 0.8, far = i ? 4.6 + rand() * (3 + level * 1.4) : 0, r = i ? 2.5 + rand() * 0.7 : 3.1, sx = x + Math.sin(a) * far, sz = z + Math.cos(a) * far, wait = time + i * 0.13;
      this.falling.push({ x: sx, z: sz, t: 0, time: wait, size: r * 0.95 });
      danger.add({ shape: "disc", x: sx, z: sz, r, time: wait, harm: this.harm, land: () => {
        debris.burst(sx, 0.5, sz, 12, 11, "rubble", 0.9, 1.5);
        debris.burst(sx, 0.3, sz, 8, 10, "dust", 1.2, 1.2);
        this.scatter(sx, sz, r, 8);
        if (i % 2 === 0) shake(0.28), sound("thud", sx, sz, 0.8);
      } });
    }
  }

  /** Volleys in rows, one after another, with a way between them. */
  private arrows(x: number, z: number, rand: () => number, level: number, time: number): void {
    const { danger, cards, debris, sound } = this.w, yaw = rand() * 6.283, s = Math.sin(yaw), c = Math.cos(yaw), n = 3 + level, half = 1.45, room = 5.1 - level * 0.2, way = rand() < 0.5 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const off = (i - Math.floor(n / 2)) * room * way, sx = x + c * off - s * 17, sz = z - s * off - c * 17, wait = time + i * 0.26;
      danger.add({ shape: "lane", x: sx, z: sz, r: 34, half, yaw, time: wait, harm: this.harm * 0.85, land: () => {
        for (let k = 0; k < 34; k += 1.5) {
          const side = (rand() - 0.5) * half * 2, px = sx + s * k + c * side, pz = sz + c * k - s * side;
          this.w.arcs.add({ x: px - 1.2, y: 6 + rand() * 4, z: pz - 0.6 }, { x: px, y: 0.1, z: pz }, 0.09, 0, 0.1, SHAFT);
          if (rand() < 0.4) debris.burst(px, 0.2, pz, 1, 5, "dust", 0.3);
        }
        for (let k = 3; k < 34; k += 6) this.scatter(sx + s * k, sz + c * k, 1.6, 5);
        cards.add(SPARK, x, 0.5, z, 0, 3, 0, 0.1, 0.2, { tint: SHAFT });
        sound("blade", sx + s * 17, sz + c * 17, 0.7);
      } });
    }
  }

  /** Bones out of the ground in rings, outwards; or, later, inwards. */
  private bones(x: number, z: number, rand: () => number, level: number, time: number): void {
    const { danger, spikes, debris, sound } = this.w, rings = [0, 5.4, 9.6, 13.6].slice(0, 3 + (level > 1 ? 1 : 0)), inwards = level > 0 && rand() < 0.4;
    rings.forEach((r, i) => {
      const wait = time + (inwards ? rings.length - 1 - i : i) * 0.46;
      danger.add({ shape: r ? "ring" : "disc", x, z, r: r || 2.8, half: 1.25, time: wait, harm: this.harm, land: () => {
        const n = r ? Math.round(r * 2.6) : 7;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * 6.283, d = r ? r + (rand() - 0.5) * 1.4 : Math.sqrt(rand()) * 2.4;
          spikes.add(x + Math.sin(a) * d, z + Math.cos(a) * d, 0.9 + rand() * 0.7, BONE, 0.7);
          if (k % 3 === 0) this.scatter(x + Math.sin(a) * d, z + Math.cos(a) * d, 1.3, 8);
        }
        debris.burst(x, 0.3, z, 6, 8, "dust", r + 1);
        sound("shatter", x, z, 0.6);
      } });
    });
  }

  /** Fire along the ground in a star, then between the arms of it. */
  private fire(x: number, z: number, rand: () => number, level: number, time: number): void {
    const { danger, cards, pools, sound } = this.w, arms = 2 + (level > 1 ? 1 : 0), turn = rand() * 3.14;
    for (let wave = 0; wave < (level > 0 ? 2 : 1); wave++) for (let i = 0; i < arms; i++) {
      const yaw = turn + ((i + wave * 0.5) / arms) * 3.1416, s = Math.sin(yaw), c = Math.cos(yaw), sx = x - s * 14, sz = z - c * 14;
      danger.add({ shape: "lane", x: sx, z: sz, r: 28, half: 1.35, yaw, time: time + wave * 0.75, harm: this.harm, land: () => {
        for (let k = 0; k < 28; k += 2) {
          cards.add(FLAME, sx + s * k, 0.6, sz + c * k, (rand() - 0.5) * 3, 7 + rand() * 6, (rand() - 0.5) * 3, 0.9 + rand() * 0.5, 0.45, { grow: 0.5, drag: 1.5 });
          if (k % 6 === 0) this.scatter(sx + s * k, sz + c * k, 1.7, 8);
        }
        if (!i) pools.splash("burnt", x, z, 2, 5), sound("boom", x, z, 0.5);
      } });
    }
  }
}
