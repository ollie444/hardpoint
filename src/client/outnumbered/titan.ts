// The stone titan: the giant of the test scene, let off its spot. It climbs out of the ground, walks after whoever is
// nearest, and slams, burns or buries whatever is there, its own soldiers included. A smaller one fights for Bao.

import * as THREE from "three";
import { Giant } from "../pixel3d/giant";
import * as GL from "../pixel3d/shaders";
import { calm, raw, u, type Stage } from "../pixel3d/stage";
import { Boss, type Lair, type Moved } from "./boss";
import type { Prime } from "./book";
import type { Debris } from "./effects";
import type { Target } from "./horde";

/** The colour of each condition on the stone, and how much of it that covers. */
const STAINS: Record<Prime, [number, number, number, number]> = {
  wet: [0.30, 0.50, 0.88, 0.55], aflame: [1.0, 0.46, 0.14, 0.44], airborne: [1, 1, 1, 0], grounded: [0.40, 0.25, 0.16, 0.62], charged: [0.52, 0.38, 1.0, 0.48], frozen: [0.80, 0.94, 1.0, 0.70], baked: [0.80, 0.42, 0.26, 0.70],
  judged: [1.0, 0.86, 0.36, 0.5], cursed: [0.44, 0.22, 0.70, 0.6],
};
/** How near and how far off a slam can land, and how wide it is. */
const NEAR = 11, FAR = 18.5, SLAM = 6.6;
const RISING = 3.2, WIND = 1.25, HIT = 1.38, READY = 1.35, SWEEP = 1.8, ARC = 0.85;
const DEPTH = 40;
const ease = (k: number) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The stone figure itself: made whole, stood up, and broken into pieces that fall. */
class Statue {
  giant: Giant;
  readonly charge = u(0);
  readonly stain = u(new THREE.Vector4());
  private pieces: { mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; wait: number }[] = [];
  constructor(private stage: Stage, private debris: Debris, readonly size: number, private shake: (n: number) => void) {
    this.giant = this.build();
  }

  private build(): Giant {
    const { stage } = this, stone = raw(GL.meshVert, GL.meshFrag, { ...stage.light, uCharge: this.charge, uStain: this.stain }), depth = raw(GL.meshDepthVert, GL.depthFrag, {}), giant = new Giant(stone);
    giant.root.visible = false;
    giant.root.scale.setScalar(this.size);
    stage.scene.add(giant.root, giant.beam);
    for (const m of giant.meshes) if (m !== giant.beam) stage.casters.push({ mesh: m, lit: stone, depth });
    stage.uncast.push(giant.beam);
    return giant;
  }
  /** Whole again: it comes apart when it falls, so each fight needs its own. */
  renew(): void {
    if (!this.pieces.length) { this.giant.root.visible = false; this.giant.fire(null); return; }
    const old = new Set<THREE.Object3D>(this.giant.meshes), { casters, uncast, scene } = this.stage;
    for (let i = casters.length - 1; i >= 0; i--) if (old.has(casters[i].mesh)) casters.splice(i, 1);
    uncast.splice(uncast.indexOf(this.giant.beam), 1);
    old.forEach((m) => { m.removeFromParent(); (m as THREE.Mesh).geometry.dispose(); });
    scene.remove(this.giant.root);
    this.giant = this.build();
    this.pieces = [];
  }
  shatter(x: number, z: number): void {
    const { giant, debris, stage, size } = this;
    giant.fire(null);
    for (const mesh of giant.meshes) {
      if (mesh === giant.beam || !mesh.visible) continue;
      stage.scene.attach(mesh);
      const out = V(mesh.position.x - x, 0, mesh.position.z - z).multiplyScalar(0.35 + Math.random() * 0.5);
      this.pieces.push({ mesh, v: out.setY(3 + Math.random() * 7), spin: V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(4), wait: (0.35 + Math.random() * 0.55) * size });
    }
    debris.burst(x, 12 * size, z, 60, 16, "spark", 4, 2.4);
    debris.burst(x, 1, z, 70, 22 * size, "dust", 7 * size, 1.8);
    this.shake(1);
  }
  crumble(dt: number): void {
    const low = 1.2 * this.size;
    for (const p of this.pieces) {
      if ((p.wait -= dt) > 0) { if (!calm) p.mesh.position.x += (Math.random() - 0.5) * 0.12; continue; }
      p.v.y -= 26 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      if (p.mesh.position.y < low && p.v.y < 0) {
        if (p.v.y < -9) this.debris.burst(p.mesh.position.x, 0.4, p.mesh.position.z, 6, 9, "dust", 2, 1.3), this.shake(0.5 * this.size);
        p.mesh.position.y = low;
        p.v.set(p.v.x * 0.35, p.v.y < -6 ? -p.v.y * 0.22 : 0, p.v.z * 0.35);
        p.spin.multiplyScalar(0.3);
      }
    }
  }
  /** Ease the hands, body and feet to where they should be, and stand it at a spot. */
  pose(dt: number, at: THREE.Vector2, yaw: number, sunk: number, time: number, stride: number, walking: boolean, L: THREE.Vector3, R: THREE.Vector3, lean: number, twist: number, power: number, follow: number): void {
    const { giant } = this;
    giant.handL.lerp(L, follow);
    giant.handR.lerp(R, follow);
    giant.lean += (lean - giant.lean) * follow;
    giant.twist += (twist - giant.twist) * follow;
    giant.charge = this.charge.value = power;
    giant.step.forEach((f, k) => {
      const at = (stride + k * 0.5) % 1, swing = at > 0.55 ? (at - 0.55) / 0.45 : 0, z = at <= 0.55 ? 3 - (6 * at) / 0.55 : -3 + 6 * ease(swing);
      f.lerp(walking ? V(0, Math.sin(Math.PI * swing) * 2.6, z) : V(0, 0, 0), Math.min(1, dt * (walking ? 22 : 7)));
    });
    giant.root.visible = true;
    giant.root.position.set(at.x, -sunk, at.y);
    giant.root.rotation.y = yaw;
    giant.pose(time);
  }
}

type Doing = "gone" | "rising" | "walk" | "slam" | "beam" | "quake" | "reel" | "dead";

export class Titan extends Boss {
  readonly id = "titan";
  readonly name = "Old Fell, the Hill That Walks";
  doing: Doing = "gone";
  private t = 0;
  private time = 0;
  private stride = 0;
  private rest = 2;
  private slamNext = true;
  private aim = { x: 0, z: 0, right: true, far: 15, mid: 0, way: 1, done: false, tick: 0 };
  private statue: Statue;
  private stones = 7;
  private flinch = 0;

  constructor(lair: Lair) {
    super(lair);
    this.girth = 7;
    this.tall = 22;
    this.statue = new Statue(lair.stage, lair.debris, 1, (n) => lair.shake(n));
  }
  private get giant(): Giant { return this.statue.giant; }

  reset(): void {
    if (this.doing !== "gone") this.statue.renew();
    this.fresh(this.most);
    Object.assign(this, { doing: "gone", stones: 7, flinch: 0, rest: 2, slamNext: true });
    this.sweep(0);
  }

  get there(): boolean { return this.doing !== "gone" && this.doing !== "dead"; }
  get open(): boolean { return this.there && this.doing !== "rising"; }
  get idle(): boolean { return this.doing === "walk"; }
  override settle(): void { if (this.there) this.go("walk"); }
  override extent() { return { high: 28, wide: 27 }; }

  rise(x: number, z: number, yaw: number, health: number): void {
    this.reset();
    this.fresh(health);
    this.at.set(x, z);
    this.yaw = yaw;
    this.go("rising");
    this.lair.sound("quake", x, z, 1.4);
  }

  override body(rand: () => number): THREE.Vector3 {
    return V((rand() - 0.5) * 11, 4 + rand() * 15, 3.6).applyAxisAngle(V(0, 1, 0), this.yaw).add(V(this.at.x, 0, this.at.y));
  }

  /** A stone falls from its crown with every seventh of its strength, and it reels at each third of the way down. */
  protected override worn(): void {
    const left = Math.ceil((this.hp / this.most) * 7);
    if (left >= this.stones) return;
    this.stones = left;
    for (const p of this.giant.shed(left)) this.lair.debris.burst(p.x, p.y, p.z, 14, 8, "rubble", 1.5, 1.8);
    this.lair.shake(0.5);
    if ((left === 5 || left === 3 || left === 1) && this.lair.host()) this.begin("reel", null);
  }

  /** Knocked off balance by a stomp under its feet. */
  override rock(): void { this.flinch = 1; }

  private begin(move: string, to: Target | null): void {
    if (this.led) return;
    const m: Moved = { move, x: this.at.x, z: this.at.y, tx: to?.p.x ?? this.at.x, tz: to?.p.z ?? this.at.y, yaw: this.yaw, seed: Math.floor(Math.random() * 1e6) };
    this.lair.begun(m);
    this.play(m);
  }
  play(m: Moved): void {
    if (!this.there) return;
    this.at.set(m.x, m.z);
    this.yaw = m.yaw;
    this.go(m.move as Doing);
    const { aim, lair } = this, dx = m.tx - m.x, dz = m.tz - m.z, d = Math.hypot(dx, dz) || 1, bearing = Math.atan2(dx, dz), mad = this.hp < this.most / 2;
    let off = (bearing - m.yaw) % (Math.PI * 2);
    if (off > Math.PI) off -= Math.PI * 2;
    if (off < -Math.PI) off += Math.PI * 2;
    if (m.move === "slam") {
      const reach = Math.min(FAR, Math.max(NEAR, d)), x = m.x + (dx / d) * reach, z = m.z + (dz / d) * reach;
      Object.assign(aim, { x, z, right: off < 0 });
      this.mark("disc", x, z, SLAM, HIT, 70, () => this.impact(x, z));
      for (let i = 1; i <= (mad ? 3 : 1); i++) this.mark("ring", x, z, SLAM - 0.4 + i * 4.4, HIT + i * 0.42, 36, () => this.wave(x, z, SLAM - 0.4 + i * 4.4), 1.3);
      this.slamNext = false;
    } else if (m.move === "beam") Object.assign(aim, { far: Math.min(30, Math.max(12, d)), mid: bearing, way: m.seed % 2 ? 1 : -1, tick: 0 }), (this.slamNext = true);
    else if (m.move === "quake") {
      // Both fists down at once, and the ground answers all over the field.
      const x = m.x + Math.sin(m.yaw) * 11, z = m.z + Math.cos(m.yaw) * 11, n = mad ? 14 : 9;
      Object.assign(aim, { x, z });
      this.mark("disc", x, z, SLAM + 1.4, HIT, 70, () => this.impact(x, z));
      for (let i = 0; i < n; i++) {
        const r = (k: number) => { const v = Math.sin((m.seed % 977) * 0.13 + i * k) * 43758.5453; return v - Math.floor(v); }, a = r(12.99) * 6.283, q = i % 3 ? 4 + r(78.23) * 15 : r(3.1) * 2, px = m.tx + Math.sin(a) * q, pz = m.tz + Math.cos(a) * q;
        this.mark("disc", px, pz, 3.3, HIT + 0.35 + i * 0.13, 44, () => { lair.spikes.add(px, pz, 1.5, [0.66, 0.65, 0.7], 1.2); for (let k = 0; k < 3; k++) lair.spikes.add(px + (Math.random() - 0.5) * 4, pz + (Math.random() - 0.5) * 4, 0.9, [0.5, 0.48, 0.54], 1.1, 0.03); lair.debris.burst(px, 0.5, pz, 14, 13, "rubble", 1.2, 1.5); lair.horde.blast(px, pz, 3, 14, 0); lair.shake(0.35); lair.sound("thud", px, pz, 0.6); });
      }
      lair.sound("roar", m.x, m.z, 1);
    } else if (m.move === "reel") lair.sound("quake", m.x, m.z, 0.8);
  }
  private mark(shape: "disc" | "ring", x: number, z: number, r: number, time: number, harm: number, land: () => void, half = 1): void {
    this.lair.danger.add({ shape, x, z, r, half, time, harm: harm * this.lair.horde.harm, of: this, land });
  }
  private wave(x: number, z: number, r: number): void {
    for (let k = 0; k < 18; k++) this.lair.debris.burst(x + Math.sin(k * 0.349) * r, 0.3, z + Math.cos(k * 0.349) * r, 2, 10, "rubble", 0.8, 1.2);
    this.lair.shake(0.3);
  }

  private go(doing: Doing): void {
    this.doing = doing;
    this.t = 0;
    this.sweep(0);
    this.giant.fire(null);
  }
  private sweep(progress: number): void {
    const g = this.lair.stage.ground as unknown as { uSweepAt: { value: THREE.Vector2 }; uSweep: { value: THREE.Vector4 } };
    g.uSweepAt.value.copy(this.at);
    g.uSweep.value.set(this.aim.far, this.aim.mid, ARC, progress);
  }

  protected fall(): void {
    this.go("dead");
    this.statue.shatter(this.at.x, this.at.y);
    this.lair.sound("quake", this.at.x, this.at.y, 1.5);
  }

  step(dt: number, targets: Target[]): void {
    const { giant, aim, lair } = this, { debris, horde } = lair;
    if (this.doing === "gone") return;
    this.time += dt;
    this.t += dt;
    if (this.doing === "dead") { this.statue.charge.value = Math.max(0, 1 - this.t * 2); return this.statue.crumble(dt); }
    this.wear(dt);
    this.reeling = this.doing === "reel";
    // Patches of what is on it spread over the stone, and shrink away when it is gone.
    const s = this.statue.stain.value, [r, g, b, much] = this.prime ? STAINS[this.prime] : [s.x, s.y, s.z, 0];
    s.set(r, g, b, much ? s.w + (much - s.w) * Math.min(1, dt * 9) : Math.max(0, s.w - dt * 2.4));
    this.flinch = Math.max(0, this.flinch - dt * 1.6);
    const { t } = this, sway = Math.sin(this.time * 0.9), to = this.pick(targets, dt * 0.2);
    const dx = (to?.p.x ?? 0) - this.at.x, dz = (to?.p.z ?? 0) - this.at.y, d = Math.hypot(dx, dz) || 1, bearing = Math.atan2(dx, dz);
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
      lair.shake(0.35 * (1 - k) + 0.15);
      debris.burst(this.at.x, 0.4, this.at.y, 4, 10, "rubble", 9, 1.6);
      debris.burst(this.at.x, 0.4, this.at.y, 3, 9, "dust", 10, 1.4);
      if (t < 0.6) horde.blast(this.at.x, this.at.y, 11, 13, 25);
      if (t > RISING) this.go("walk"), (this.rest = 1.2);
    } else if (this.doing === "walk") {
      this.rest -= dt * (this.slow > 0 ? 0.6 : 1);
      const drag = this.slow > 0 ? 0.4 : 1;
      this.yaw += Math.max(-1, Math.min(1, off * 3)) * 0.85 * drag * dt;
      if (to && d > NEAR + 2 && Math.abs(off) < 0.9) {
        walking = true;
        const v = 5.4 * drag, was = Math.floor(this.stride * 2);
        this.at.x += Math.sin(this.yaw) * v * dt;
        this.at.y += Math.cos(this.yaw) * v * dt;
        this.stride += (v * dt) / 11;
        if (Math.floor(this.stride * 2) !== was) {
          const s = was % 2 ? -1 : 1, x = this.at.x + Math.cos(this.yaw) * 6.2 * s + Math.sin(this.yaw) * 3, z = this.at.y - Math.sin(this.yaw) * 6.2 * s + Math.cos(this.yaw) * 3;
          lair.shake(0.42);
          lair.sound("step", x, z, 1);
          debris.burst(x, 0.4, z, 9, 11, "dust", 3, 1.2);
          horde.blast(x, z, 4.6, 9, 0);
        }
      }
      if (to && this.rest <= 0 && Math.abs(off) < 0.6 && lair.host()) {
        if (Math.random() < 0.28 && d < 32) this.begin("quake", to);
        else if (d < FAR + 1.5 && (this.slamNext || d < NEAR + 1.5)) this.begin("slam", to);
        else if (d < 34) this.begin("beam", to);
      }
    } else if (this.doing === "slam" || this.doing === "quake") {
      const both = this.doing === "quake", wx = aim.x - this.at.x, wz = aim.z - this.at.y, c = Math.cos(this.yaw), s = Math.sin(this.yaw), lx = wx * c - wz * s, lz = wx * s + wz * c;
      const turn = both ? 0 : Math.atan2(lx, lz) * 0.55;
      for (const [hand, side] of (both ? [[L, -1], [R, 1]] : [aim.right ? [R, 1] : [L, -1]]) as [THREE.Vector3, number][]) {
        const start = hand.clone(), up = V(11 * side, 34, 3), down = V(both ? lx + side * 3 : lx, 2.2, lz);
        if (t < WIND) hand.lerpVectors(start, up, ease(t / 0.8));
        else hand.lerpVectors(up, down, Math.min(1, (t - WIND) / (HIT - WIND)) ** 2).lerp(start, ease((t - HIT - 0.55) / 1.1));
      }
      if (t < WIND) {
        const k = ease(t / 0.8);
        lean = mix(lean, -0.12, k);
        twist = mix(twist, both ? 0 : turn - (aim.right ? 0.35 : -0.35), k);
      } else {
        const k = Math.min(1, (t - WIND) / (HIT - WIND)), back = ease((t - HIT - 0.55) / 1.1);
        lean = mix(mix(-0.12, 0.86, k * k), 0.28, back);
        twist = mix(turn, twist, back);
      }
      if (t > HIT + 1.7) this.go("walk"), (this.rest = this.hp < this.most / 2 ? 0.7 : 1.1);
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
        horde.blast(x, z, 2.4, 12, 0);
        if ((aim.tick -= dt) <= 0) (aim.tick = 0.13), this.mark("disc", x, z, 2.7, 0.01, 30, () => {});
        debris.burst(x, 0.4, z, 3, 9, "spark");
        if (Math.random() < 0.5) debris.burst(x, 0.4, z, 2, 7, "dust");
        if (Math.random() < 0.3) lair.crater(x, z, 2.2);
        lair.shake(0.25);
      }
      if (t > READY + SWEEP + 0.7) this.go("walk"), (this.rest = 1.2);
    } else if (this.doing === "reel") {
      const k = ease(t / 0.35) * (1 - ease((t - 2) / 0.8));
      lean = mix(lean, 0.95, k);
      twist += Math.sin(t * 9) * 0.05 * k;
      L.lerp(V(-9, 2.4, 11), k);
      R.lerp(V(9, 2.4, 11), k);
      if (t > 2.8) this.go("walk"), (this.rest = 0.6);
    }
    const now = this.doing, blow = (now === "slam" || now === "quake") && t > 1.2 && t < 2;
    this.statue.pose(dt, this.at, this.yaw, sunk, this.time, this.stride, walking, L, R, lean + this.flinch * 0.35 * Math.sin(this.flinch * 9), twist, power, blow ? 1 : 1 - Math.exp(-dt * 10));
    giant.fire(now === "beam" ? giant.beamAt : null, this.time);
  }

  private impact(x: number, z: number): void {
    const { lair } = this;
    lair.horde.blast(x, z, SLAM, 14, 0);
    lair.crater(x, z, 5.2);
    lair.debris.burst(x, 0.6, z, 46, 20, "dust", 1.5, 1.3);
    lair.debris.burst(x, 0.8, z, 40, 13, "rubble", 1.5, 1.5);
    lair.ring(x, z, 4);
    lair.shake(1);
    lair.sound("slam", x, z, 1.2);
  }
}

/** A titan of a hero's own, less than half the size, that lumbers after the thickest crowd and pounds it. */
export class Colossus {
  readonly at = new THREE.Vector2();
  left = 0;
  private statue: Statue;
  private yaw = 0;
  private t = 9;
  private time = 0;
  private stride = 0;
  private born = 0;
  private spot: { x: number; z: number } | null = null;
  private done = true;
  private broken = -1;
  static readonly size = 0.42;

  constructor(stage: Stage, private debris: Debris, private shake: (n: number) => void) {
    this.statue = new Statue(stage, debris, Colossus.size, shake);
  }
  reset(): void { this.left = 0; this.broken = -1; this.statue.renew(); }
  rise(x: number, z: number, yaw: number, seconds: number): void {
    this.statue.renew();
    this.at.set(x, z);
    Object.assign(this, { yaw, left: seconds, t: 9, born: 0, spot: null, done: true, broken: -1 });
  }
  /** `find` says where to go; `land` is called where a fist comes down. */
  step(dt: number, find: () => { x: number; z: number } | null, land: (x: number, z: number) => void): void {
    if (this.broken >= 0) { this.statue.crumble(dt); if ((this.broken += dt) > 5) this.reset(); return; }
    if (this.left <= 0) return;
    this.time += dt;
    this.t += dt;
    this.born += dt;
    this.left -= dt;
    const S = Colossus.size, k = ease(this.born / 1.1), sway = Math.sin(this.time * 1.4), L = V(-11.6, 4 + sway * 0.4, 5.5), R = V(11.6, 4 - sway * 0.4, 5.5), pace = 1.15;
    if (k < 1) this.shake(0.25), this.debris.burst(this.at.x, 0.4, this.at.y, 4, 9, "rubble", 3.4, 1.2);
    let lean = 0.28, walking = false;
    if (this.t > pace && k >= 1) this.spot = find();
    const to = this.spot;
    if (to && k >= 1) {
      const dx = to.x - this.at.x, dz = to.z - this.at.y, d = Math.hypot(dx, dz) || 1, want = Math.atan2(dx, dz), reach = 13 * S + 1;
      let off = (want - this.yaw) % (Math.PI * 2);
      if (off > Math.PI) off -= Math.PI * 2;
      if (off < -Math.PI) off += Math.PI * 2;
      if (this.t > pace) {
        this.yaw += Math.max(-1, Math.min(1, off * 4)) * 3.4 * dt;
        if (d > reach + 1.5) {
          walking = true;
          const v = 8.5, was = Math.floor(this.stride * 2);
          this.at.x += Math.sin(this.yaw) * v * dt;
          this.at.y += Math.cos(this.yaw) * v * dt;
          this.stride += (v * dt) / (11 * S);
          if (Math.floor(this.stride * 2) !== was) this.shake(0.14), this.debris.burst(this.at.x, 0.3, this.at.y, 4, 7, "dust", 2);
        } else if (Math.abs(off) < 0.6) (this.t = 0), (this.done = false);
      }
    }
    const at = 0.62;
    if (this.t < pace && k >= 1) {
      const right = Math.floor(this.time) % 2 > 0, hand = right ? R : L, start = hand.clone(), up = V(right ? 10 : -10, 34, 3), down = V(right ? 2 : -2, 2.2, 13);
      if (this.t < at - 0.1) hand.lerpVectors(start, up, ease(this.t / 0.42));
      else hand.lerpVectors(up, down, Math.min(1, (this.t - at + 0.1) / 0.1) ** 2).lerp(start, ease((this.t - at - 0.14) / 0.36));
      lean = this.t < at - 0.1 ? -0.1 : mix(0.86, 0.28, ease((this.t - at - 0.14) / 0.36));
      if (!this.done && this.t >= at) (this.done = true), land(this.at.x + Math.sin(this.yaw) * 13 * S, this.at.y + Math.cos(this.yaw) * 13 * S);
    }
    if (this.left <= 0) { this.broken = 0; this.statue.shatter(this.at.x, this.at.y); return; }
    this.statue.pose(dt, this.at, this.yaw, (1 - k) * DEPTH * S * 0.7, this.time, this.stride, walking, L, R, lean, sway * 0.06, 0.25, this.t > at - 0.12 && this.t < at + 0.2 ? 1 : 1 - Math.exp(-dt * 14));
  }
}
