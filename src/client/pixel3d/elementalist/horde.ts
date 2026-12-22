// The horde: hundreds of soldiers who come at the hero from every side. Each heads straight for its target, queues
// behind whoever is in front, and fights when in reach. They can be thrown, knocked flat, set alight, soaked, frozen,
// baked, held in the air, brought over to the other side and killed.

import * as THREE from "three";
import { ATTACK_TIME, CAST, GRAVITY, MIDDLE, RELEASE, Sight } from "../army";
import { Instances, hex, rng, type RGB } from "../models";
import { UNIT_TYPES, arrowKit, soldierKit, strideOf, type Move, type SoldierKit, type UnitType } from "../soldiers";
import type { Stage } from "../stage";
import type { Debris } from "./effects";

const HEALTH: Record<UnitType, number> = { sword: 40, pike: 36, archer: 26, mage: 30 };
const SPEED: Record<UnitType, number> = { sword: 6.2, pike: 5.6, archer: 5.8, mage: 5 };
/** How close each comes before it fights, and how much further off a few of its kind stand. */
const REACH: Record<UnitType, [number, number]> = { sword: [2, 0], pike: [3.2, 0], archer: [15, 9], mage: [13, 6] };
/** Whether it fights hand to hand. */
const blade = (f: Foe) => f.type === "sword" || f.type === "pike";
const HURT: Record<UnitType, number> = { sword: 3, pike: 3, archer: 3, mage: 7 };
const BLOW: Record<"sword" | "pike", number> = { sword: 0.44, pike: 0.46 };
/** How much slower a soldier in mud or drenched is. */
const SLOW = 0.36;
const CLEAN: RGB = [1, 1, 1], AFLAME: RGB = [1.3, 0.72, 0.5];
export type Coat = "mud" | "wet" | "burnt" | "volt" | "ice" | "clay";
const COATS: Record<Coat, RGB> = { mud: [0.60, 0.46, 0.36], wet: [0.50, 0.74, 1.22], burnt: [0.34, 0.27, 0.29], volt: [0.98, 0.84, 1.42], ice: [0.72, 0.92, 1.06], clay: [0.86, 0.47, 0.30] };
/** Whether it is a statue, of ice or of baked clay. */
export const still = (f: Foe) => f.coat === "ice" || f.coat === "clay";
/** What a hard landing takes, unless something says otherwise. */
const CRASH = 10;
const BOLT = hex("#ff7ae0");
/** How close they stand to each other, and to the hero, who must stay in sight. */
const ROOM = 0.92, ELBOW_ROOM = 1.75;

export interface Foe {
  type: UnitType;
  p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; spin: THREE.Vector3;
  hp: number; yaw: number; phase: number; walk: number; attack: number; seed: number;
  state: "up" | "thrown" | "down";
  /** Seconds left lying down, slowed, held up by a hit, and flashing from one. */
  timer: number; slow: number; stun: number; flash: number;
  /** What covers it, and for how much longer. */
  coat: Coat | null; coated: number;
  /** Seconds left on fire, and the health that takes each second. */
  burn: number; heat: number;
  /** Seconds left with no weight, while something else decides where it goes. */
  float: number;
  /** What the next hard landing takes. */
  crash: number;
  /** How long wind or water has been pushing it. */
  pushed: number;
  /** The skills that last left something on it and last threw it up. */
  primer: string; lifter: string;
  /** Seconds before what is on it can be replaced. */
  set: number;
  /** Something is about to go off on it, or has gone off on this flight. */
  due: boolean; struck: boolean;
  /** What happens where it next comes down. */
  fate: ((f: Foe) => void) | null;
  /** Seconds left fighting for the hero, as clay brought to life. */
  golem: number; foe: Foe | null;
  /** Moving this step, or stopped behind someone. */
  going: boolean;
  gone: boolean;
}
export interface Target { p: THREE.Vector3; alive: boolean; hurt(n: number): void }
interface Shot { from: THREE.Vector3; to: THREE.Vector3; t: number; time: number; type: UnitType }

const SIDE = 200, HALF = SIDE / 2; // the field, in one-unit squares

export class Horde {
  foes: Foe[] = [];
  /** Until this is set they stand on parade. */
  charging = false;
  kills = 0;
  /** Something they can't walk through. */
  block: { x: number; z: number; r: number } | null = null;
  /** Called for each soldier in mud or water, and for each statue that lands hard. */
  under: (f: Foe) => void = () => {};
  broke: (f: Foe) => void = () => {};
  private shots: Shot[] = [];
  private rand = rng(11);
  private clock = 0;
  /** Only archers and mages are left: they come closer. */
  private alone = false;
  private first = new Int32Array(SIDE * SIDE);
  private after = new Int32Array(0);
  private draws: Record<UnitType, Instances>;
  private kits: Record<UnitType, SoldierKit>;
  private arrows: Instances;

  constructor(stage: Stage, private debris: Debris, most: number) {
    this.kits = Object.fromEntries(UNIT_TYPES.map((t) => [t, soldierKit(t)])) as Record<UnitType, SoldierKit>;
    this.draws = Object.fromEntries(UNIT_TYPES.map((t) => [t, stage.addSoldiers(new Instances(this.kits[t].cuts, most), this.kits[t])])) as Record<UnitType, Instances>;
    const kit = arrowKit();
    this.arrows = stage.addSoldiers(new Instances(kit.cuts, 400), kit, false);
  }

  get standing(): number {
    let n = 0;
    for (const f of this.foes) if (f.hp > 0) n++;
    return n;
  }

  /** A block of soldiers in ranks about a point, facing `yaw`. */
  spawn(type: UnitType, n: number, x: number, z: number, yaw: number, files = 5): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < n; i++) {
      const a = ((i % files) - (files - 1) / 2) * 1.45, b = -(Math.floor(i / files) - (Math.ceil(n / files) - 1) / 2) * 1.45;
      this.foes.push({
        type, p: new THREE.Vector3(x + a * c + b * s, 0, z - a * s + b * c), v: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3(),
        hp: HEALTH[type], yaw, phase: this.rand(), walk: 0, attack: -this.rand() * 0.8, seed: this.rand(), state: "up", timer: 0, slow: 0, stun: 0, flash: 0, coat: null, coated: 0, burn: 0, heat: 0, float: 0, crash: CRASH, pushed: 0, primer: "", lifter: "", set: 0, due: false, struck: false, fate: null, golem: 0, foe: null, going: false, gone: false,
      });
    }
  }

  clear(): void {
    this.foes = [];
    this.shots = [];
    this.kills = 0;
  }

  /** Everyone on their feet, or in the air no higher than `high`, within r of a point. */
  within(x: number, z: number, r: number, high = 0.5): Foe[] {
    return this.foes.filter((f) => f.p.y <= high && f.state !== "down" && !f.gone && f.golem <= 0 && (f.p.x - x) ** 2 + (f.p.z - z) ** 2 < r * r);
  }

  /** Everyone within `far` of a point and `half` an angle either side of `angle`. */
  cone(x: number, z: number, angle: number, half: number, far: number, high = 4): Foe[] {
    const s = Math.sin(angle), c = Math.cos(angle), t = Math.tan(Math.min(1.4, half));
    return this.foes.filter((f) => {
      const dx = f.p.x - x, dz = f.p.z - z, ahead = dx * s + dz * c;
      return ahead > -0.5 && ahead < far && f.p.y < high && f.state !== "down" && !f.gone && f.golem <= 0 && Math.abs(dx * c - dz * s) < 0.9 + Math.max(0, ahead) * t;
    });
  }

  /** Take health off a soldier. Returns whether that finished it. */
  hurt(f: Foe, n: number, flash = 0.09): boolean {
    f.flash = Math.max(f.flash, flash);
    if (f.hp <= 0) return false;
    f.hp -= n;
    if (f.hp > 0) return false;
    this.kills++;
    return true;
  }

  /** Cover a soldier in something. Mud and water slow it. */
  cover(f: Foe, coat: Coat, seconds: number, slow = seconds): void {
    f.coat = coat;
    f.coated = seconds;
    f.slow = Math.max(f.slow, slow);
    if (coat === "wet") f.burn = 0;
  }
  /** Make one of ours of it. It counts as beaten. */
  enlist(f: Foe, seconds: number): void {
    if (f.hp > 0) this.hurt(f, 9999);
    Object.assign(f, { golem: seconds, state: "up", hp: 0, coat: "clay", coated: 99, burn: 0, attack: -0.2, stun: 0.35, float: 0, fate: null });
    f.p.y = 0;
  }

  /** Send a soldier flying. */
  toss(f: Foe, vx: number, vy: number, vz: number, spin = 1): void {
    if (f.state !== "thrown") f.p.y += MIDDLE;
    f.state = "thrown";
    f.v.set(vx, vy, vz);
    f.spin.set((this.rand() - 0.5) * 15 * spin, (this.rand() - 0.5) * 8 * spin, (this.rand() - 0.5) * 15 * spin);
    f.attack = -0.6 - this.rand();
  }

  /** Throw everyone near a point outwards. */
  blast(x: number, z: number, r: number, power: number, harm: number): number {
    const caught = this.within(x, z, r, 3);
    for (const f of caught) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.max(0.3, Math.hypot(dx, dz)), k = power * (1.15 - (0.6 * d) / r);
      this.hurt(f, harm);
      this.toss(f, (dx / d) * k * (0.5 + this.rand() * 0.5), k * (0.7 + this.rand() * 0.6), (dz / d) * k * (0.5 + this.rand() * 0.5));
    }
    return caught.length;
  }

  private square(x: number, z: number): number {
    const i = Math.min(SIDE - 1, Math.max(0, Math.floor(x) + HALF)), j = Math.min(SIDE - 1, Math.max(0, Math.floor(z) + HALF));
    return i * SIDE + j;
  }

  step(dt: number, hero: Target): void {
    this.clock += dt;
    const { foes, first } = this;
    if (this.after.length < foes.length) this.after = new Int32Array(foes.length + 256);
    first.fill(-1);
    this.alone = !foes.some((f) => blade(f) && f.hp > 0);
    foes.forEach((f, i) => {
      if (f.state !== "up") return;
      const c = this.square(f.p.x, f.p.z);
      this.after[i] = first[c];
      first[c] = i;
    });
    for (const f of foes) {
      f.flash = Math.max(0, f.flash - dt);
      f.slow = Math.max(0, f.slow - dt);
      f.pushed = Math.max(0, f.pushed - dt * 0.5);
      f.set = Math.max(0, f.set - dt);
      if ((f.coated -= dt) <= 0) f.coat = null;
      if (f.burn > 0) {
        f.burn -= dt;
        if (f.hp > 0 && this.hurt(f, f.heat * dt, 0)) f.coat = "burnt", (f.coated = 9);
        if (f.burn <= 0) f.heat = 0;
      }
      if (f.state === "thrown") this.fall(f, dt);
      else if (f.state === "down") this.lie(f, dt);
      else if (f.golem > 0) this.march(f, dt);
      else this.advance(f, dt, hero);
    }
    if (foes.some((f) => f.gone)) this.foes = foes.filter((f) => !f.gone);
    this.fly(dt, hero);
  }

  private turn = new THREE.Quaternion();
  private axis = new THREE.Vector3();
  private fall(f: Foe, dt: number): void {
    if (f.float > 0) f.float -= dt;
    else f.v.y -= GRAVITY * dt;
    f.p.addScaledVector(f.v, dt);
    const w = f.spin.length();
    if (w > 0.01) f.q.premultiply(this.turn.setFromAxisAngle(this.axis.copy(f.spin).divideScalar(w), w * dt)).normalize();
    if (f.p.y >= 0.3 || f.v.y >= 0) return;
    f.p.y = 0.3;
    if (f.v.y < -11) this.hurt(f, f.crash), (f.crash = CRASH); // a hard landing
    if (f.fate) {
      const { fate } = f;
      f.fate = null;
      fate(f);
      if (f.gone || f.v.y > 0) return;
    }
    if (still(f) && f.v.y < -9) {
      this.broke(f);
      if (f.gone) return;
    }
    if (f.v.y < -6) {
      if (this.rand() < 0.3) this.debris.burst(f.p.x, 0.2, f.p.z, 1, 3, "dust", 0.3, 0.7);
      f.v.set(f.v.x * 0.5, -f.v.y * 0.28, f.v.z * 0.5);
      f.spin.multiplyScalar(0.5);
      return;
    }
    f.state = "down";
    f.struck = false;
    f.lifter = "";
    f.p.y = 0.17;
    f.timer = f.hp > 0 ? 0.9 + this.rand() * 0.9 : 1.6 + this.rand() * 1.6;
    f.q.setFromEuler(new THREE.Euler(this.rand() < 0.5 ? Math.PI / 2 : -Math.PI / 2, this.rand() * 6.28, 0, "YXZ"));
  }

  private lie(f: Foe, dt: number): void {
    if (still(f) && f.hp > 0) return;
    f.timer -= dt;
    if (f.hp <= 0) {
      if (f.timer < 0.6) f.p.y -= dt * 1.2;
      f.gone = f.timer <= 0;
    } else if (f.timer <= 0) {
      f.state = "up";
      f.p.y = 0;
      f.stun = 0.25;
      f.walk = 0;
    }
  }

  /** A clay soldier on our side runs at the nearest of the others and knocks it flying. */
  private march(f: Foe, dt: number): void {
    f.golem -= dt;
    if (f.golem <= 0) {
      this.debris.burst(f.p.x, 0.8, f.p.z, 14, 7, "clay", 0.4, 1.1);
      f.gone = true;
      return;
    }
    if ((f.stun -= dt) > 0) return;
    if (!f.foe || f.foe.hp <= 0 || f.foe.state !== "up" || this.rand() < dt * 2) {
      let least = 900;
      f.foe = null;
      for (const o of this.foes) {
        if (o.hp <= 0 || o.state !== "up") continue;
        const s = (o.p.x - f.p.x) ** 2 + (o.p.z - f.p.z) ** 2 + this.rand() * 8;
        if (s < least) (least = s), (f.foe = o);
      }
    }
    const o = f.foe, dx = o ? o.p.x - f.p.x : 0, dz = o ? o.p.z - f.p.z : 0, d = Math.hypot(dx, dz) || 1, near = d < 2;
    f.walk += ((o && !near && f.attack <= 0 ? 1 : 0) - f.walk) * Math.min(1, dt * 12);
    if (!o) return;
    f.yaw = Math.atan2(dx, dz);
    f.q.set(0, Math.sin(f.yaw / 2), 0, Math.cos(f.yaw / 2));
    if (!near && f.attack <= 0) {
      f.p.x += (dx / d) * 10.5 * dt;
      f.p.z += (dz / d) * 10.5 * dt;
      f.phase += (10.5 * dt) / strideOf(f.type);
      return;
    }
    const was = f.attack, at = ATTACK_TIME[f.type] * 0.45;
    f.attack = Math.max(0, f.attack) + dt * 1.8;
    if (was < at && f.attack >= at) for (const g of this.within(f.p.x + (dx / d) * 1.4, f.p.z + (dz / d) * 1.4, 1.9)) {
      this.hurt(g, 34);
      this.toss(g, (dx / d) * (9 + this.rand() * 6), 6 + this.rand() * 5, (dz / d) * (9 + this.rand() * 6));
    }
    if (f.attack > ATTACK_TIME[f.type]) f.attack = -0.05;
  }

  private advance(f: Foe, dt: number, hero: Target): void {
    if (f.hp <= 0) return this.toss(f, 0, 4, 0, 0.5);
    f.stun = Math.max(0, f.stun - dt);
    this.under(f);
    if (still(f)) return;
    let dx = hero.p.x - f.p.x, dz = hero.p.z - f.p.z;
    const d = Math.hypot(dx, dz) || 1, near = (REACH[f.type][0] + REACH[f.type][1] * f.seed) * (this.alone ? 0.5 : 1), busy = f.attack > 0;
    dx /= d;
    dz /= d;
    if (f.burn > 0) { // on fire, it runs anywhere but here
      const way = f.seed * 40 + Math.sin(this.clock * 2.6 + f.seed * 90) * 1.7;
      dx = Math.sin(way);
      dz = Math.cos(way);
    }
    // Make room for others, and wait behind anyone who has stopped; but blades push on through archers who stand and shoot.
    let px = 0, pz = 0, held = false;
    const ci = Math.min(SIDE - 2, Math.max(1, Math.floor(f.p.x) + HALF)), cj = Math.min(SIDE - 2, Math.max(1, Math.floor(f.p.z) + HALF));
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (let k = this.first[i * SIDE + j]; k >= 0; k = this.after[k]) {
      const o = this.foes[k], x = f.p.x - o.p.x, z = f.p.z - o.p.z, s = Math.hypot(x, z);
      if (o === f || s > 1.25) continue;
      if (s < ROOM) {
        const push = s > 0.01 ? (ROOM - s) / s : 0;
        px += x * push + (s > 0.01 ? 0 : f.seed - 0.5);
        pz += z * push + (s > 0.01 ? 0 : 0.5 - f.seed);
      }
      if (!o.going && !still(o) && (blade(o) || !blade(f)) && -(x * dx + z * dz) > 0.6 * s) held = true;
    }
    const go = this.charging && f.stun <= 0 && (f.burn > 0 || (hero.alive && !busy && d > near + (f.going ? 0 : 0.35) && !(held && d < 40)));
    f.going = go;
    const speed = SPEED[f.type] * (0.88 + 0.24 * f.seed) * (f.slow > 0 ? SLOW : f.burn > 0 ? 1.3 : 1), ease = Math.min(1, dt * 9);
    if (go) {
      f.p.x += dx * speed * dt;
      f.p.z += dz * speed * dt;
      f.phase += (speed * dt) / strideOf(f.type);
    }
    f.p.x += px * ease * 0.5;
    f.p.z += pz * ease * 0.5;
    if (d < ELBOW_ROOM) { // shouldered aside
      f.p.x += ((f.p.x - hero.p.x) / d) * (ELBOW_ROOM - d) * 0.5;
      f.p.z += ((f.p.z - hero.p.z) / d) * (ELBOW_ROOM - d) * 0.5;
    }
    const b = this.block;
    if (b) {
      const x = f.p.x - b.x, z = f.p.z - b.z, s = Math.hypot(x, z) || 1;
      if (s < b.r) {
        // Round it rather than into it.
        const way = dx * z - dz * x > 0 ? 1 : -1;
        f.p.x += (x / s) * (b.r - s) * ease + (z / s) * way * speed * dt;
        f.p.z += (z / s) * (b.r - s) * ease - (x / s) * way * speed * dt;
      }
    }
    f.walk += ((go ? 1 : 0) - f.walk) * Math.min(1, dt * 12);
    const face = this.charging ? Math.atan2(dx, dz) : f.yaw;
    let dy = (face - f.yaw) % (Math.PI * 2);
    if (dy > Math.PI) dy -= Math.PI * 2;
    if (dy < -Math.PI) dy += Math.PI * 2;
    f.yaw += dy * ease;
    f.q.set(0, Math.sin(f.yaw / 2), 0, Math.cos(f.yaw / 2));

    // Fight.
    if (!this.charging || !hero.alive || f.stun > 0 || f.burn > 0 || (!busy && (go || d > near + 0.6))) {
      f.attack = Math.min(f.attack, f.attack > 0 ? -0.4 : f.attack);
      return;
    }
    const was = f.attack, len = ATTACK_TIME[f.type], melee = blade(f);
    f.attack += dt * (f.slow > 0 ? 0.6 : 1);
    const at = len * (f.type === "archer" ? RELEASE : f.type === "mage" ? CAST : BLOW[f.type]);
    if (was < at && f.attack >= at) {
      if (melee) { if (d < near + 0.8) hero.hurt(HURT[f.type]); }
      else {
        const mage = f.type === "mage", miss = mage ? 0.5 : 2.4, time = mage ? d / 13 : 0.55 + d / 34;
        this.shots.push({
          from: new THREE.Vector3(f.p.x + dx * (mage ? 1.2 : 0.7), mage ? 2 : 1.75, f.p.z + dz * (mage ? 1.2 : 0.7)),
          to: new THREE.Vector3(hero.p.x + (this.rand() - 0.5) * miss * 2, 1, hero.p.z + (this.rand() - 0.5) * miss * 2), t: 0, time, type: f.type,
        });
      }
    }
    if (f.attack > len) f.attack = -(melee ? 0.5 + this.rand() * 0.9 : f.type === "archer" ? 1.5 + this.rand() * 3 : 3 + this.rand() * 4);
  }

  private fly(dt: number, hero: Target): void {
    this.arrows.count = 0;
    const p = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), ahead = new THREE.Vector3(0, 0, 1);
    this.shots = this.shots.filter((s) => {
      s.t += dt;
      const k = s.t / s.time, mage = s.type === "mage", arc = mage ? 0 : s.time * s.time * 11 * 0.5;
      if (k >= 1) {
        if (hero.alive && Math.hypot(hero.p.x - s.to.x, hero.p.z - s.to.z) < (mage ? 1.5 : 1)) hero.hurt(HURT[s.type]);
        if (mage) this.debris.burst(s.to.x, 0.8, s.to.z, 3, 4, "rubble", 0.3);
        return false;
      }
      p.lerpVectors(s.from, s.to, k);
      p.y += arc * 4 * k * (1 - k);
      d.copy(s.to).sub(s.from).setY(s.to.y - s.from.y + arc * 4 * (1 - 2 * k)).normalize();
      if (mage) for (let i = 0; i < 3; i++) this.debris.chunks.put({ x: p.x - d.x * i * 0.5, y: p.y - d.y * i * 0.5, z: p.z - d.z * i * 0.5 }, 0.95 - i * 0.26, q.identity(), BOLT, 1);
      else this.arrows.put(p, 1, q.setFromUnitVectors(ahead, d), CLEAN);
      return true;
    });
    this.arrows.flush();
  }

  /** Write the place and pose of everyone in view, then of those who only cast a shadow into it. */
  draw(sight: (p: THREE.Vector3) => Sight): void {
    for (const t of UNIT_TYPES) this.draws[t].count = 0;
    const at = new THREE.Vector3(), middle = new THREE.Vector3(), shadows: Foe[] = [];
    const put = (f: Foe) => {
      const kit = this.kits[f.type], hit = Math.max(0, f.attack) / ATTACK_TIME[f.type];
      const [move, part]: [Move, number] =
        f.state === "thrown" ? ["flail", still(f) ? f.seed : this.clock * 1.8 + f.seed]
        : f.state === "down" ? ["fallen", f.seed * 0.999]
        : f.walk > 0.5 ? ["run", f.phase]
        : hit > 0 ? ["attack", Math.min(hit, 0.999)]
        : [this.charging ? "guard" : "parade", still(f) ? f.seed : this.clock * 0.38 + f.seed];
      const clip = kit.clips[move], frame = clip.row + Math.floor((part % 1) * clip.frames);
      at.copy(f.p);
      if (f.state !== "up") at.sub(middle.set(0, MIDDLE, 0).applyQuaternion(f.q));
      const charge = move === "attack" && f.type === "mage" && hit < CAST + 0.06 ? hit / CAST : 0;
      this.draws[f.type].put(at, 0.97 + 0.06 * f.seed, f.q, f.coat ? COATS[f.coat] : f.burn > 0 ? AFLAME : CLEAN, f.flash > 0 ? 0.75 : still(f) ? -1 : 0, f.seed, frame, f.golem > 0 ? 1 : charge);
    };
    for (const f of this.foes) {
      const how = sight(f.p);
      if (how === Sight.Seen) put(f);
      else if (how === Sight.Shadow) shadows.push(f);
    }
    const seen = UNIT_TYPES.map((t) => this.draws[t].count);
    shadows.forEach(put);
    UNIT_TYPES.forEach((t, i) => this.draws[t].flush(seen[i]));
  }
}
