// The army: a plain simulation of hundreds or thousands of soldiers holding slots, either on parade or around the giant's feet.
// No pathfinding: each walks straight to its slot, fights there, is thrown when something hits it, and comes back.

import * as THREE from "three";
import { Instances, rng, type RGB } from "./models";
import { UNIT_TYPES, soldierKit, strideOf, type Move, type SoldierKit, type UnitType } from "./soldiers";

export const GRAVITY = 26;
const UP = new THREE.Vector3(0, 1, 0);
const PLAIN: RGB = [1, 1, 1];
/** Thrown and fallen soldiers turn about their middle, this far above their feet. */
export const MIDDLE = 0.95;

interface Soldier {
  type: UnitType;
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  spin: THREE.Vector3;
  slotX: number;
  slotZ: number;
  yaw: number;
  /** Strides run, in whole turns. */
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

export const ATTACK_TIME: Record<UnitType, number> = { sword: 0.8, pike: 0.85, archer: 1.5, mage: 1.4 };
/** When in its attack an archer looses, or a mage casts. */
export const RELEASE = 0.72, CAST = 0.62;
/** Whether a soldier is in view, casts a shadow into it, or neither. */
export enum Sight { None, Shadow, Seen }
/** Runners closer than this shoulder each other apart. */
const ELBOW_ROOM = 0.85;
/** More soldiers than this are a host: they form up closer, all round the giant when they fight, and need a bigger field. */
const HOST = 2000;
/** How a parade forms up: men across and deep in a block, blocks side by side, and the room for each man and block. */
interface Drill { files: number; ranks: number; across: number; man: [number, number]; block: [number, number] }
const COMPANY: Drill = { files: 5, ranks: 5, across: 5, man: [1.65, 1.5], block: [12.5, 8] };
const REGIMENT: Drill = { files: 10, ranks: 7, across: 9, man: [1.45, 1.4], block: [16, 12.2] };
/** How far round the giant soldiers stand, to either side of straight ahead of it. */
const AROUND = 2.3;

export class Army {
  readonly draws: Record<UnitType, Instances>;
  readonly kits: Record<UnitType, SoldierKit>;
  soldiers: Soldier[] = [];
  /** Arrows and bolts loosed this step, for the scene to fly. */
  shots: Shot[] = [];
  private fighting = false;
  private rand = rng(7);
  private clock = 0;
  /** How far behind the giant's front the fallen's replacements walk on. */
  private camp = 72;

  /** Up to `most` soldiers. */
  constructor(private boss: THREE.Vector2, most: number) {
    const capacity = Math.ceil(most / UNIT_TYPES.length);
    this.kits = Object.fromEntries(UNIT_TYPES.map((t) => [t, soldierKit(t)])) as Record<UnitType, SoldierKit>;
    this.draws = Object.fromEntries(UNIT_TYPES.map((t) => [t, new Instances(this.kits[t].cuts, capacity)])) as Record<UnitType, Instances>;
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
      phase: this.rand(),
      walk: 0,
      attack: -this.rand() * 2,
      speed: (6 + this.rand() * 2.2) * (UNIT_TYPES[Math.floor((i * 4) / n)] === "mage" ? 0.8 : 1),
      seed: this.rand(),
      state: "up",
      timer: 0,
    }));
    this.order(this.fighting);
    for (const s of this.soldiers) s.p.set(s.slotX, 0, s.slotZ);
  }

  get host(): boolean {
    return this.soldiers.length > HOST;
  }

  /** Whether a host needs this spot, on parade or fighting. A smaller army fits the meadow as it is. */
  needs(x: number, z: number): boolean {
    const dx = Math.abs(x - this.boss.x), dz = z - this.boss.y;
    return this.host && ((dx < 75 && dz > 17 && dz < 124) || (Math.hypot(dx, dz) < 84 && Math.atan2(dx, dz) < AROUND + 0.1));
  }

  /** Give everyone a place: blocks in rows by type, or rings about the giant. */
  order(fight: boolean): void {
    this.fighting = fight;
    const { host } = this;
    let rowZ = this.boss.y + 23, ring = 11.5;
    for (const type of UNIT_TYPES) {
      const men = this.soldiers.filter((s) => s.type === type);
      if (fight) {
        if (type === "archer") ring = Math.max(ring + 5, 25);
        const shooters = type === "archer" || type === "mage";
        let i = 0;
        while (i < men.length) {
          // Close in they pack tight; the ranks behind stand in loose knots of a dozen.
          const loose = host ? shooters : ring > 20, arc = host || !loose ? AROUND : 1.25;
          const fit = Math.floor((2 * arc * ring) / (loose ? 1.7 : 1.45)), here = Math.min(fit, men.length - i);
          for (let k = 0; k < here; k++, i++) {
            const knot = loose ? (Math.sin((i * Math.PI) / 6) * 1.2) / ring : 0;
            const a = here === 1 ? 0 : -arc + (2 * arc * (k + 0.5)) / here + knot, r = ring + (this.rand() - 0.5) * (!loose ? 0.8 : host ? 1.4 : 3.4);
            men[i].slotX = this.boss.x + Math.sin(a) * r + (this.rand() - 0.5) * 0.5;
            men[i].slotZ = this.boss.y + Math.cos(a) * r;
          }
          ring += !loose ? 1.5 : host ? 1.9 : 3;
        }
      } else {
        const { files, ranks, across, man, block } = host ? REGIMENT : COMPANY, size = files * ranks;
        const blocks = Math.ceil(men.length / size), perRow = Math.min(blocks, blocks > across ? across : host ? across : 3);
        men.forEach((s, i) => {
          const b = Math.floor(i / size), n = i % size, row = Math.floor(b / perRow), inRow = Math.min(perRow, blocks - row * perRow);
          s.slotX = this.boss.x + ((b % perRow) - (inRow - 1) / 2) * block[0] + ((n % files) - (files - 1) / 2) * man[0];
          s.slotZ = rowZ + row * block[1] + Math.floor(n / files) * man[1];
        });
        rowZ += Math.ceil(blocks / perRow) * block[1];
      }
    }
    this.camp = Math.max(72, fight ? ring + 3 : 0);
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
      s.p.y += MIDDLE;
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
    this.clock += dt;
    this.shots.length = 0;
    const turn = new THREE.Quaternion(), e = new THREE.Vector3();
    for (const s of this.soldiers) {
      if (s.state === "thrown") {
        s.v.y -= GRAVITY * dt;
        s.p.addScaledVector(s.v, dt);
        const w = s.spin.length();
        if (w > 0.01) s.q.premultiply(turn.setFromAxisAngle(e.copy(s.spin).divideScalar(w), w * dt)).normalize();
        if (s.p.y < 0.3 && s.v.y < 0) {
          s.p.y = 0.3;
          if (s.v.y < -5) {
            s.v.set(s.v.x * 0.5, -s.v.y * 0.32, s.v.z * 0.5);
            s.spin.multiplyScalar(0.5);
          } else {
            // Come to rest flat on the ground, whichever way it was facing.
            s.state = "down";
            s.p.y = 0.17;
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
          s.p.set(this.boss.x + (this.rand() - 0.5) * 50, 0, this.boss.y + this.camp + this.rand() * 8);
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
        s.phase += go / strideOf(s.type);
      }
      s.walk += ((d > 0.15 ? 1 : 0) - s.walk) * Math.min(1, dt * 12);
      let dy = (face - s.yaw) % (Math.PI * 2);
      if (dy > Math.PI) dy -= Math.PI * 2;
      if (dy < -Math.PI) dy += Math.PI * 2;
      s.yaw += dy * Math.min(1, dt * 9);
      s.q.setFromAxisAngle(UP, s.yaw);
      if (this.fighting && d < 1) {
        const was = s.attack, len = ATTACK_TIME[s.type];
        s.attack += dt;
        const at = len * (s.type === "archer" ? RELEASE : CAST);
        if (was < at && s.attack >= at && (s.type === "archer" || s.type === "mage")) {
          const mage = s.type === "mage", out = mage ? 1.2 : 0.7;
          this.shots.push({ from: new THREE.Vector3(s.p.x + Math.sin(s.yaw) * out, mage ? 2 : 1.75, s.p.z + Math.cos(s.yaw) * out), type: s.type });
        }
        if (s.attack > len) s.attack = -(0.3 + this.rand() * (s.type === "archer" ? 2 : s.type === "mage" ? (this.host ? 20 : 7) : 0.8)); // a host's bolts would hide the giant
      } else s.attack = Math.min(s.attack, 0);
    }
    this.jostle();
  }

  /** Keep runners from passing through each other, or through anyone standing in their way. */
  private jostle(): void {
    const cells = new Map<number, Soldier[]>(), key = (x: number, z: number) => Math.floor(x) * 4096 + Math.floor(z);
    const up = this.soldiers.filter((s) => s.state === "up");
    for (const s of up) {
      const k = key(s.p.x, s.p.z), cell = cells.get(k);
      if (cell) cell.push(s);
      else cells.set(k, [s]);
    }
    for (const s of up) {
      // Close to its own place a soldier just steps in, or two with neighbouring places would shuffle for ever.
      if (Math.hypot(s.slotX - s.p.x, s.slotZ - s.p.z) < 1.2) continue;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of cells.get(key(s.p.x + i, s.p.z + j)) ?? []) {
        const x = s.p.x - o.p.x, z = s.p.z - o.p.z, d = Math.hypot(x, z);
        if (o === s || d > ELBOW_ROOM || d < 1e-4) continue;
        const push = ((ELBOW_ROOM - d) * 0.12) / d;
        // A little to one side as well, so that two who meet head on slip past.
        s.p.x += (x + z * 0.4) * push;
        s.p.z += (z - x * 0.4) * push;
      }
    }
  }

  /** Write the place and pose of every soldier in view, then of those who only cast a shadow into it. */
  draw(sight: (p: THREE.Vector3) => Sight = () => Sight.Seen): void {
    for (const t of UNIT_TYPES) this.draws[t].count = 0;
    const at = new THREE.Vector3(), middle = new THREE.Vector3(), shadows: Soldier[] = [];
    const put = (s: Soldier) => {
      const kit = this.kits[s.type], hit = Math.max(0, s.attack) / ATTACK_TIME[s.type];
      const [move, part]: [Move, number] =
        s.state === "thrown" ? ["flail", this.clock * 1.8 + s.seed]
        : s.state === "down" ? ["fallen", s.seed * 0.999]
        : s.walk > 0.5 ? ["run", s.phase]
        : hit > 0 ? ["attack", Math.min(hit, 0.999)]
        : [this.fighting ? "guard" : "parade", this.clock * 0.38 + s.seed];
      const clip = kit.clips[move], frame = clip.row + Math.floor((part % 1) * clip.frames);
      at.copy(s.p);
      if (s.state !== "up") at.sub(middle.set(0, MIDDLE, 0).applyQuaternion(s.q));
      const charge = move === "attack" && s.type === "mage" && hit < CAST + 0.06 ? hit / CAST : 0;
      this.draws[s.type].put(at, 0.97 + 0.06 * s.seed, s.q, PLAIN, 0, s.seed, frame, charge);
    };
    for (const s of this.soldiers) {
      const how = sight(s.p);
      if (how === Sight.Seen) put(s);
      else if (how === Sight.Shadow) shadows.push(s);
    }
    const seen = UNIT_TYPES.map((t) => this.draws[t].count);
    shadows.forEach(put);
    UNIT_TYPES.forEach((t, i) => this.draws[t].flush(seen[i]));
  }
}
