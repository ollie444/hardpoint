// The last wave's master: the stone giant, let off its spot. It climbs out of the ground, walks after the hero, and
// slams or burns whatever is there, its own soldiers included.

import * as THREE from "three";
import { Giant } from "../giant";
import * as GL from "../shaders";
import { calm, raw, u, type Stage } from "../stage";
import type { Debris } from "./effects";
import type { Prime } from "./book";
import type { Horde, Target } from "./horde";

const HEALTH = 20000;
/** The colour of each condition on the stone, and how much of it that covers. */
const STAINS: Record<Prime, [number, number, number, number]> = {
  wet: [0.30, 0.50, 0.88, 0.55], aflame: [1.0, 0.46, 0.14, 0.44], airborne: [1, 1, 1, 0], grounded: [0.40, 0.25, 0.16, 0.62], charged: [0.52, 0.38, 1.0, 0.48], frozen: [0.80, 0.94, 1.0, 0.70], baked: [0.80, 0.42, 0.26, 0.70],
};
/** Where it can't be walked through, and how far off a slam can land. */
export const GIRTH = 8;
const NEAR = 11, FAR = 18.5, SLAM = 6.4;
const RISING = 3.2, WIND = 1.25, HIT = 1.38, READY = 1.35, SWEEP = 1.8, ARC = 0.85;
const DEPTH = 40;
const ease = (k: number) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

type Doing = "gone" | "rising" | "walk" | "slam" | "beam" | "reel" | "dead";
interface Piece { mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; wait: number }

export class Titan {
  hp = HEALTH;
  readonly most = HEALTH;
  doing: Doing = "gone";
  readonly at = new THREE.Vector2();
  yaw = 0;
  /** Slowed for this long, by mud, water or a shock. */
  slow = 0;
  /** What is on it, for how much longer, and the skill that left it. */
  prime: Prime | null = null;
  primed = 0;
  primer = "";
  /** Seconds before that can change. */
  set = 0;
  private t = 0;
  private time = 0;
  private stride = 0;
  private rest = 2;
  private slamNext = true;
  private aim = { x: 0, z: 0, right: true, far: 15, mid: 0, way: 1, done: false, burnt: false };
  private giant: Giant;
  private charge = u(0);
  private stain = u(new THREE.Vector4());
  private pieces: Piece[] = [];
  private stones = 7;
  private flinch = 0;

  constructor(private stage: Stage, private debris: Debris) {
    this.giant = this.build();
  }

  /** A whole one: it comes apart when it dies, so each game needs its own. */
  private build(): Giant {
    const { stage } = this, stone = raw(GL.meshVert, GL.meshFrag, { ...stage.light, uCharge: this.charge, uStain: this.stain }), depth = raw(GL.meshDepthVert, GL.depthFrag, {}), giant = new Giant(stone);
    giant.root.visible = false;
    stage.scene.add(giant.root, giant.beam);
    for (const m of giant.meshes) if (m !== giant.beam) stage.casters.push({ mesh: m, lit: stone, depth });
    stage.uncast.push(giant.beam);
    return giant;
  }

  reset(): void {
    if (this.doing === "gone") return;
    const old = new Set<THREE.Object3D>(this.giant.meshes), { casters, uncast, scene } = this.stage;
    for (let i = casters.length - 1; i >= 0; i--) if (old.has(casters[i].mesh)) casters.splice(i, 1);
    uncast.splice(uncast.indexOf(this.giant.beam), 1);
    old.forEach((m) => { m.removeFromParent(); (m as THREE.Mesh).geometry.dispose(); });
    scene.remove(this.giant.root);
    this.giant = this.build();
    this.pieces = [];
    Object.assign(this, { hp: HEALTH, doing: "gone", slow: 0, prime: null, primed: 0, primer: "", set: 0, stones: 7, flinch: 0, rest: 2, slamNext: true });
    this.stage.ground.uTele.value.w = 0;
    this.sweep(0);
  }

  get there(): boolean {
    return this.doing !== "gone" && this.doing !== "dead";
  }

  rise(x: number, z: number, yaw: number): void {
    this.at.set(x, z);
    this.yaw = yaw;
    this.giant.root.visible = true;
    this.go("rising");
  }

  /** Somewhere on its body to aim at. */
  body(rand: () => number): THREE.Vector3 {
    return V((rand() - 0.5) * 11, 4 + rand() * 15, 3.6).applyAxisAngle(V(0, 1, 0), this.yaw).add(V(this.at.x, 0, this.at.y));
  }

  hurt(n: number): void {
    if (!this.there || this.doing === "rising") return;
    this.hp = Math.max(0, this.hp - n);
    // A stone falls from its crown with every seventh of its strength, and it reels at each third of the way down.
    const left = Math.ceil((this.hp / this.most) * 7), was = this.stones;
    if (left < was) {
      this.stones = left;
      for (const p of this.giant.shed(left)) this.debris.burst(p.x, p.y, p.z, 14, 8, "rubble", 1.5, 1.8);
      this.stage.motion.shake = Math.max(this.stage.motion.shake, 0.5);
      if (this.hp > 0 && (left === 5 || left === 3 || left === 1)) this.go("reel");
    }
    if (this.hp <= 0) this.fall();
  }

  /** Knocked off balance by a stomp under its feet. */
  rock(): void {
    this.flinch = 1;
  }

  private go(doing: Doing): void {
    this.doing = doing;
    this.t = 0;
    this.aim.done = this.aim.burnt = false;
    this.stage.ground.uTele.value.w = 0;
    this.sweep(0);
    this.giant.fire(null);
  }

  private sweep(progress: number): void {
    const g = this.stage.ground as unknown as { uSweepAt: { value: THREE.Vector2 }; uSweep: { value: THREE.Vector4 } };
    g.uSweepAt.value.copy(this.at);
    g.uSweep.value.set(this.aim.far, this.aim.mid, ARC, progress);
  }

  private fall(): void {
    this.go("dead");
    const { giant, debris, stage } = this;
    for (const mesh of giant.meshes) {
      if (mesh === giant.beam || !mesh.visible) continue;
      stage.scene.attach(mesh);
      const out = V(mesh.position.x - this.at.x, 0, mesh.position.z - this.at.y).multiplyScalar(0.35 + Math.random() * 0.5);
      this.pieces.push({ mesh, v: out.setY(3 + Math.random() * 7), spin: V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(4), wait: 0.35 + Math.random() * 0.55 });
    }
    debris.burst(this.at.x, 12, this.at.y, 60, 16, "spark", 4, 2.4);
    debris.burst(this.at.x, 1, this.at.y, 70, 22, "dust", 7, 1.8);
    stage.motion.shake = 1;
  }

  step(dt: number, hero: Target, horde: Horde): void {
    const { giant, aim, stage, debris } = this;
    if (this.doing === "gone") return;
    this.time += dt;
    this.t += dt;
    if (this.doing === "dead") return this.crumble(dt);
    this.slow = Math.max(0, this.slow - dt);
    this.set = Math.max(0, this.set - dt);
    if (this.prime && (this.primed -= dt) <= 0) this.prime = null;
    // Patches of it spread over the stone, and shrink away when it is gone.
    const s = this.stain.value, [r, g, b, much] = this.prime && this.there ? STAINS[this.prime] : [s.x, s.y, s.z, 0];
    s.set(r, g, b, much ? s.w + (much - s.w) * Math.min(1, dt * 9) : Math.max(0, s.w - dt * 2.4));
    this.flinch = Math.max(0, this.flinch - dt * 1.6);
    const { t } = this, sway = Math.sin(this.time * 0.9), shake = (n: number) => (stage.motion.shake = Math.max(stage.motion.shake, n));
    const dx = hero.p.x - this.at.x, dz = hero.p.z - this.at.y, d = Math.hypot(dx, dz) || 1, bearing = Math.atan2(dx, dz);
    let off = (bearing - this.yaw) % (Math.PI * 2);
    if (off > Math.PI) off -= Math.PI * 2;
    if (off < -Math.PI) off += Math.PI * 2;
    let lean = 0.28, twist = sway * 0.06, power = 0, sunk = 0, walking = false;
    const L = V(-11.6, 4 + sway * 0.4, 5.5), R = V(11.6, 4 - sway * 0.4, 5.5);

    if (this.doing === "rising") {
      const k = ease(t / RISING);
      sunk = DEPTH * (1 - k);
      L.lerp(V(-13, 22, 8), 1 - k);
      R.lerp(V(13, 22, 8), 1 - k);
      shake(0.35 * (1 - k) + 0.15);
      debris.burst(this.at.x, 0.4, this.at.y, 4, 10, "rubble", 9, 1.6);
      debris.burst(this.at.x, 0.4, this.at.y, 3, 9, "dust", 10, 1.4);
      if (t < 0.6) horde.blast(this.at.x, this.at.y, 11, 13, 25);
      if (t > RISING) this.go("walk"), (this.rest = 1.2);
    } else if (this.doing === "walk") {
      this.rest -= dt * (this.slow > 0 ? 0.6 : 1);
      const drag = this.slow > 0 ? 0.4 : 1;
      this.yaw += Math.max(-1, Math.min(1, off * 3)) * 0.85 * drag * dt;
      if (d > NEAR + 2 && Math.abs(off) < 0.9) {
        walking = true;
        const v = 5.4 * drag;
        this.at.x += Math.sin(this.yaw) * v * dt;
        this.at.y += Math.cos(this.yaw) * v * dt;
        const was = Math.floor(this.stride * 2);
        this.stride += (v * dt) / 11;
        if (Math.floor(this.stride * 2) !== was) {
          const s = was % 2 ? -1 : 1, x = this.at.x + Math.cos(this.yaw) * 6.2 * s + Math.sin(this.yaw) * 3, z = this.at.y - Math.sin(this.yaw) * 6.2 * s + Math.cos(this.yaw) * 3;
          shake(0.42);
          debris.burst(x, 0.4, z, 9, 11, "dust", 3, 1.2);
          horde.blast(x, z, 4.6, 9, 25);
        }
      }
      if (hero.alive && this.rest <= 0 && Math.abs(off) < 0.6) {
        if (d < FAR + 1.5 && (this.slamNext || d < NEAR + 1.5)) {
          this.go("slam");
          const reach = Math.min(FAR, Math.max(NEAR, d));
          Object.assign(aim, { x: this.at.x + (dx / d) * reach, z: this.at.y + (dz / d) * reach, right: off < 0 });
          this.slamNext = false;
        } else if (d < 34) {
          this.go("beam");
          Object.assign(aim, { far: Math.min(30, Math.max(12, d)), mid: bearing, way: Math.random() < 0.5 ? 1 : -1 });
          this.slamNext = true;
        }
      }
    } else if (this.doing === "slam") {
      const wx = aim.x - this.at.x, wz = aim.z - this.at.y, c = Math.cos(this.yaw), s = Math.sin(this.yaw), lx = wx * c - wz * s, lz = wx * s + wz * c;
      const turn = Math.atan2(lx, lz) * 0.55, hand = aim.right ? R : L, start = hand.clone(), up = V(aim.right ? 11 : -11, 34, 3), down = V(lx, 2.2, lz);
      if (t < HIT) stage.ground.uTele.value.set(aim.x, aim.z, SLAM, Math.min(1, t / HIT));
      else stage.ground.uTele.value.w = 0;
      if (t < WIND) {
        const k = ease(t / 0.8);
        hand.lerpVectors(start, up, k);
        lean = mix(lean, -0.12, k);
        twist = mix(twist, turn - (aim.right ? 0.35 : -0.35), k);
      } else {
        const k = Math.min(1, (t - WIND) / (HIT - WIND)), back = ease((t - HIT - 0.55) / 1.1);
        hand.lerpVectors(up, down, k * k).lerp(start, back);
        lean = mix(mix(-0.12, 0.86, k * k), 0.28, back);
        twist = mix(turn, twist, back);
      }
      if (t >= HIT && !aim.done) {
        aim.done = true;
        horde.blast(aim.x, aim.z, SLAM, 14, 60);
        if (Math.hypot(hero.p.x - aim.x, hero.p.z - aim.z) < SLAM + 0.3) hero.hurt(70);
        this.impact(aim.x, aim.z);
      }
      if (t > HIT + 1.7) this.go("walk"), (this.rest = 1.1);
    } else if (this.doing === "beam") {
      const k = ease(t / 0.9), over = ease((t - READY - SWEEP) / 0.7), part = Math.min(1, Math.max(0, (t - READY) / SWEEP));
      power = k * (1 - over);
      lean = mix(lean, 0.02, power);
      L.lerp(V(-17, 12, 6), power);
      R.lerp(V(17, 12, 6), power);
      this.sweep(t < READY + SWEEP ? aim.way * Math.max(0.001, Math.min(1, t / READY)) : 0);
      const a = aim.mid + aim.way * mix(-ARC, ARC, part);
      twist = mix(twist, (a - this.yaw) * 0.5, power);
      giant.beamAt = null;
      if (t > READY && t < READY + SWEEP) {
        const x = this.at.x + Math.sin(a) * aim.far, z = this.at.y + Math.cos(a) * aim.far;
        giant.beamAt = V(x, 0, z);
        horde.blast(x, z, 2.4, 12, 60);
        if (!aim.burnt && Math.hypot(hero.p.x - x, hero.p.z - z) < 2.6) (aim.burnt = true), hero.hurt(60);
        debris.burst(x, 0.4, z, 3, 9, "spark");
        if (Math.random() < 0.5) debris.burst(x, 0.4, z, 2, 7, "dust");
        shake(0.25);
      }
      if (t > READY + SWEEP + 0.7) this.go("walk"), (this.rest = 1.4);
    } else if (this.doing === "reel") {
      const k = ease(t / 0.35) * (1 - ease((t - 2) / 0.8));
      lean = mix(lean, 0.95, k);
      twist += Math.sin(t * 9) * 0.05 * k;
      L.lerp(V(-9, 2.4, 11), k);
      R.lerp(V(9, 2.4, 11), k);
      if (t > 2.8) this.go("walk"), (this.rest = 0.6);
    }

    // Pose it: hands ease to where they should be, planted feet slide back under a walking body.
    const follow = this.doing === "slam" && t > 1.2 && t < 2 ? 1 : 1 - Math.exp(-dt * 10);
    giant.handL.lerp(L, follow);
    giant.handR.lerp(R, follow);
    giant.lean += (lean + this.flinch * 0.35 * Math.sin(this.flinch * 9) - giant.lean) * follow;
    giant.twist += (twist - giant.twist) * follow;
    giant.charge = this.charge.value = power;
    giant.step.forEach((f, k) => {
      const at = (this.stride + k * 0.5) % 1, swing = at > 0.55 ? (at - 0.55) / 0.45 : 0;
      const z = at <= 0.55 ? 3 - (6 * at) / 0.55 : -3 + 6 * ease(swing);
      f.lerp(walking ? V(0, Math.sin(Math.PI * swing) * 2.6, z) : V(0, 0, 0), Math.min(1, dt * (walking ? 22 : 7)));
    });
    giant.root.position.set(this.at.x, -sunk, this.at.y);
    giant.root.rotation.y = this.yaw;
    giant.pose(this.time);
    giant.fire(this.doing === "beam" ? giant.beamAt : null, this.time);
  }

  private impact(x: number, z: number): void {
    const { stage, debris } = this;
    stage.ground.uDecal.value[Math.floor(Math.random() * GL.MAX_DECALS)].set(x, z, 5.2, 1);
    debris.burst(x, 0.6, z, 46, 20, "dust", 1.5, 1.3);
    debris.burst(x, 0.8, z, 40, 13, "rubble", 1.5, 1.5);
    stage.motion.shake = 1;
  }

  private crumble(dt: number): void {
    this.charge.value = Math.max(0, 1 - this.t * 2);
    for (const p of this.pieces) {
      if ((p.wait -= dt) > 0) { if (!calm) p.mesh.position.x += (Math.random() - 0.5) * 0.12; continue; }
      p.v.y -= 26 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      if (p.mesh.position.y < 1.2 && p.v.y < 0) {
        if (p.v.y < -9) this.debris.burst(p.mesh.position.x, 0.4, p.mesh.position.z, 6, 9, "dust", 2, 1.3), (this.stage.motion.shake = Math.max(this.stage.motion.shake, 0.5));
        p.mesh.position.y = 1.2;
        p.v.set(p.v.x * 0.35, p.v.y < -6 ? -p.v.y * 0.22 : 0, p.v.z * 0.35);
        p.spin.multiplyScalar(0.3);
      }
    }
  }
}
