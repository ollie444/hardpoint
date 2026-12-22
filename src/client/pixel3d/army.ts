// The army: a plain simulation of a few hundred soldiers holding slots, either on parade or around the giant's feet.
// No pathfinding: each walks straight to its slot, fights there, is thrown when something hits it, and comes back.

import * as THREE from "three";
import { Instances, UNIT_TINT, UNIT_TYPES, rng, soldierModel, type RGB, type UnitType } from "./models";

const GRAVITY = 26;
const UP = new THREE.Vector3(0, 1, 0);

interface Soldier {
  type: UnitType;
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  spin: THREE.Vector3;
  slotX: number;
  slotZ: number;
  yaw: number;
  phase: number;
  walk: number;
  /** Seconds into the current attack, or below 0 while waiting for the next. */
  attack: number;
  speed: number;
  seed: number;
  state: "up" | "thrown" | "down";
  timer: number;
}

export interface Shot {
  from: THREE.Vector3;
  type: UnitType;
}

const ATTACK_TIME: Record<UnitType, number> = { sword: 0.55, pike: 0.65, archer: 0.8, mage: 1.1 };

export class Army {
  readonly draws: Record<UnitType, Instances>;
  soldiers: Soldier[] = [];
  /** Arrows and bolts loosed this step, for the scene to fly. */
  shots: Shot[] = [];
  private fighting = false;
  private rand = rng(7);

  constructor(private boss: THREE.Vector2, capacity: number) {
    this.draws = Object.fromEntries(UNIT_TYPES.map((t) => [t, new Instances(soldierModel(t), capacity)])) as Record<UnitType, Instances>;
  }

  muster(n: number): void {
    this.soldiers = Array.from({ length: n }, (_, i) => ({
      type: UNIT_TYPES[Math.floor((i * 4) / n)],
      p: new THREE.Vector3(),
      v: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      spin: new THREE.Vector3(),
      slotX: 0,
      slotZ: 0,
      yaw: Math.PI,
      phase: this.rand() * 6.28,
      walk: 0,
      attack: -this.rand() * 2,
      speed: 6 + this.rand() * 2.2,
      seed: this.rand(),
      state: "up",
      timer: 0,
    }));
    this.order(this.fighting);
    for (const s of this.soldiers) s.p.set(s.slotX, 0, s.slotZ);
  }

  /** Give everyone a place: blocks of 25 in rows by type, or rings about the giant. */
  order(fight: boolean): void {
    this.fighting = fight;
    let rowZ = this.boss.y + 23, ring = 11.5;
    for (const type of UNIT_TYPES) {
      const men = this.soldiers.filter((s) => s.type === type);
      if (fight) {
        if (type === "archer") ring = Math.max(ring + 5, 25);
        let i = 0;
        while (i < men.length) {
          const arc = ring < 20 ? 2.3 : 1.25, fit = Math.floor((2 * arc * ring) / (ring > 20 ? 1.7 : 1.45)), here = Math.min(fit, men.length - i);
          for (let k = 0; k < here; k++, i++) {
            // Close in they pack tight; the ranks behind stand in loose knots of a dozen.
            const loose = ring > 20, knot = loose ? (Math.sin((i * Math.PI) / 6) * 1.2) / ring : 0;
            const a = here === 1 ? 0 : -arc + (2 * arc * (k + 0.5)) / here + knot, r = ring + (this.rand() - 0.5) * (loose ? 3.4 : 0.8);
            men[i].slotX = this.boss.x + Math.sin(a) * r + (this.rand() - 0.5) * 0.5;
            men[i].slotZ = this.boss.y + Math.cos(a) * r;
          }
          ring += ring > 20 ? 3 : 1.5;
        }
      } else {
        const blocks = Math.ceil(men.length / 25), perRow = Math.min(blocks, blocks > 5 ? 5 : 3);
        men.forEach((s, i) => {
          const b = Math.floor(i / 25), row = Math.floor(b / perRow), inRow = Math.min(perRow, blocks - row * perRow);
          s.slotX = this.boss.x + ((b % perRow) - (inRow - 1) / 2) * 12.5 + ((i % 25) % 5 - 2) * 1.65;
          s.slotZ = rowZ + row * 8 + Math.floor((i % 25) / 5) * 1.5;
        });
        rowZ += Math.ceil(blocks / perRow) * 8;
      }
    }
  }

  /** Throw everyone within r of a point. Returns how many were caught. */
  blast(x: number, z: number, r: number, power: number): number {
    let hit = 0;
    for (const s of this.soldiers) {
      if (s.state !== "up") continue;
      const dx = s.p.x - x, dz = s.p.z - z, d = Math.hypot(dx, dz);
      if (d > r) continue;
      hit++;
      const k = power * (1.15 - (0.6 * d) / r), n = Math.max(d, 0.3);
      s.state = "thrown";
      s.v.set((dx / n) * k * (0.5 + this.rand() * 0.5), k * (0.7 + this.rand() * 0.6), (dz / n) * k * (0.5 + this.rand() * 0.5));
      s.spin.set((this.rand() - 0.5) * 16, (this.rand() - 0.5) * 8, (this.rand() - 0.5) * 16);
      s.attack = -1;
    }
    return hit;
  }

  /** Someone near the middle of a crowd in reach of the giant's fist. */
  target(maxYaw: number, near: number, far: number): THREE.Vector2 | null {
    const pool = this.soldiers.filter((s) => {
      const x = s.p.x - this.boss.x, z = s.p.z - this.boss.y, d = Math.hypot(x, z);
      return s.state === "up" && d > near && d < far && Math.abs(Math.atan2(x, z)) < maxYaw;
    });
    if (!pool.length) return null;
    const s = pool[Math.floor(this.rand() * pool.length)];
    return new THREE.Vector2(s.p.x, s.p.z);
  }

  step(dt: number): void {
    this.shots.length = 0;
    const turn = new THREE.Quaternion(), e = new THREE.Vector3();
    for (const s of this.soldiers) {
      if (s.state === "thrown") {
        s.v.y -= GRAVITY * dt;
        s.p.addScaledVector(s.v, dt);
        const w = s.spin.length();
        if (w > 0.01) s.q.premultiply(turn.setFromAxisAngle(e.copy(s.spin).divideScalar(w), w * dt)).normalize();
        if (s.p.y < 0.25 && s.v.y < 0) {
          s.p.y = 0.25;
          if (s.v.y < -5) {
            s.v.set(s.v.x * 0.5, -s.v.y * 0.32, s.v.z * 0.5);
            s.spin.multiplyScalar(0.5);
          } else {
            // Come to rest flat on the ground, whichever way it was facing.
            s.state = "down";
            s.timer = 2.5 + this.rand() * 3;
            s.q.setFromEuler(new THREE.Euler(this.rand() < 0.5 ? Math.PI / 2 : -Math.PI / 2, this.rand() * 6.28, 0, "YXZ"));
          }
        }
        continue;
      }
      if (s.state === "down") {
        s.timer -= dt;
        if (s.timer < 0.6) s.p.y -= dt * 1.2;
        if (s.timer <= 0) {
          // A fresh soldier walks on from the camp to take the empty place.
          s.state = "up";
          s.p.set(this.boss.x + (this.rand() - 0.5) * 50, 0, this.boss.y + 72 + this.rand() * 8);
          s.attack = -this.rand();
        }
        continue;
      }
      const dx = s.slotX - s.p.x, dz = s.slotZ - s.p.z, d = Math.hypot(dx, dz);
      const face = d > 0.4 ? Math.atan2(dx, dz) : this.fighting ? Math.atan2(this.boss.x - s.p.x, this.boss.y - s.p.z) : Math.PI;
      if (d > 0.05) {
        const go = Math.min(d, s.speed * dt * Math.min(1, 0.35 + d * 0.5));
        s.p.x += (dx / d) * go;
        s.p.z += (dz / d) * go;
        s.phase += go * 2.3;
      }
      s.walk += ((d > 0.4 ? 1 : 0) - s.walk) * Math.min(1, dt * 12);
      let dy = (face - s.yaw) % (Math.PI * 2);
      if (dy > Math.PI) dy -= Math.PI * 2;
      if (dy < -Math.PI) dy += Math.PI * 2;
      s.yaw += dy * Math.min(1, dt * 9);
      s.q.setFromAxisAngle(UP, s.yaw);
      if (this.fighting && d < 1) {
        const was = s.attack, len = ATTACK_TIME[s.type];
        s.attack += dt;
        if (was < len * 0.45 && s.attack >= len * 0.45 && (s.type === "archer" || s.type === "mage")) this.shots.push({ from: s.p.clone().setY(s.type === "mage" ? 2.3 : 1.35), type: s.type });
        if (s.attack > len) s.attack = -(0.3 + this.rand() * (s.type === "archer" ? 2 : s.type === "mage" ? 7 : 0.8));
      } else s.attack = Math.min(s.attack, 0);
    }
  }

  draw(): void {
    for (const t of UNIT_TYPES) this.draws[t].count = 0;
    for (const s of this.soldiers) {
      const t: RGB = UNIT_TINT[s.type];
      this.draws[s.type].put(s.p, 1, s.q, t, 0, s.phase, s.state === "up" ? s.walk : 0.8, s.state === "up" ? Math.max(0, s.attack / ATTACK_TIME[s.type]) : 0, s.seed);
    }
    for (const t of UNIT_TYPES) this.draws[t].flush();
  }
}
