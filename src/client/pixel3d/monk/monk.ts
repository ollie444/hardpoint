// The earthbender: a shaven-headed monk in ivory robes and a long mantle striped with jade, with stone bracers and heavy wooden
// beads. This file is the figure and its movements; what the skills do to the world is in main.ts.

import * as THREE from "three";
import { Instances, hex, type RGB } from "../models";
import { B, ELBOW, HAND, KNEE, ANKLE, SHOULDER, STAND, STRIDE, bake, blend, keyed, running, type Clip, type Pose, type V3 } from "../skeleton";
import { CUTS, FALLEN, Figure, SIDES, SKIN, breathe, cap, cloth, face, headScale, onHead, side, skirt, torso, type SoldierKit } from "../soldiers";
import type { Stage } from "../stage";

const IVORY = cloth("#f4e9cd"), SAND = cloth("#d2bb8c"), JADE = cloth("#17936b"), JADE_DEEP = cloth("#0e6350"), BROWN = cloth("#5f3d28");
const STONE = cloth("#9a97a0"), SLATE = cloth("#6b6876"), BEAD = cloth("#6d2f1c"), WRAP = cloth("#e2cfa2"), HAIR = cloth("#2a2028"), GOLD = cloth("#eabb52");

function body(f: Figure): THREE.BufferGeometry {
  const k = headScale(f), all = !f.shadow;
  // Loose trousers gathered into wrapped shins, and sandals.
  for (const [s, , , t, n, foot] of SIDES) {
    f.limb([s * 0.092, 1.0, 0], side(KNEE, s), 0.105, 0.094, t, BROWN);
    f.limb(side(KNEE, s, 0, 0.01), side(KNEE, s, 0, -0.14), 0.094, 0.06, n, BROWN);
    f.limb(side(KNEE, s, 0, -0.14), side(ANKLE, s, 0, 0.02), 0.06, 0.046, n, WRAP);
    f.limb(side(ANKLE, s, 0, -0.025, -0.03), side(ANKLE, s, 0, -0.045, 0.13), 0.05, 0.042, foot, SKIN);
    f.block(side(ANKLE, s, 0, -0.075, 0.05), [0.11, 0.03, 0.25], foot, BROWN);
  }
  torso(f, IVORY, 1.08);
  // An open collar over the chest.
  if (all) f.plate(shapeOf([[-0.075, 0.12], [0.075, 0.12], [0, -0.13]]), 0.02, B.chest, SKIN, [0, 1.42, 0.123], [-0.1, 0, 0]);
  skirt(f, IVORY, 0.66, 0.232);
  f.turned([[0.224, 0.72], [0.238, 0.655], [0.222, 0.655]], B.skirt, JADE, { flat: 0.84 });
  // A broad jade sash, knotted at the side.
  f.turned([[0.134, 1.02], [0.152, 1.04], [0.152, 1.13], [0.134, 1.15]], B.pelvis, JADE, { flat: 0.8 });
  f.turned([[0.15, 1.075], [0.158, 1.08], [0.158, 1.1], [0.15, 1.105]], B.pelvis, GOLD, { flat: 0.8 });
  f.ball([0.12, 1.08, 0.09], [0.045, 0.045, 0.04], B.pelvis, JADE_DEEP);
  f.sheet((x, v) => [0.13 + x * 0.045 + 0.02 * v, 1.07 - v * 0.42, 0.12 + 0.05 * v], B.skirt, JADE, JADE_DEEP, 2, 3);
  // Right arm bare, left in a wide sleeve; a bracer of banded stone on each.
  for (const [s, a, e] of SIDES) {
    if (s < 0) f.limb(side(SHOULDER, s), side(ELBOW, s), 0.072, 0.054, a, SKIN);
    else f.limb(side(SHOULDER, s), side(ELBOW, s), 0.092, 0.088, a, IVORY);
    f.limb(side(ELBOW, s), side(HAND, s, 0, 0.05), 0.05, 0.04, e, SKIN);
    f.turned([[0.056, 1.17], [0.078, 1.15], [0.07, 1.09], [0.076, 1.03], [0.066, 0.985], [0.05, 0.98]], e, STONE, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    f.turned([[0.074, 1.1], [0.084, 1.095], [0.084, 1.065], [0.074, 1.06]], e, SLATE, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    f.ball(side(HAND, s), [0.047, 0.055, 0.05], e, SKIN);
  }
  f.ball([SHOULDER[0], 1.505, -0.005], [0.105, 0.08, 0.105], B.chest, IVORY);
  // The mantle: round the neck and streaming away behind.
  f.turned([[0.085, 1.6], [0.125, 1.575], [0.19, 1.505], [0.196, 1.47], [0.16, 1.48]], B.chest, JADE, { flat: 0.82 });
  const fall = (x: number, v: number): V3 => {
    const out = Math.min(1, v * 5), fold = Math.cos(x * 7);
    return [x * (0.12 + 0.05 * out + 0.05 * v), 1.55 * (1 - v) + (0.5 + 0.02 * fold) * v, -0.08 - 0.062 * out - 0.05 * v + 0.026 * v * fold];
  };
  const low = (v: number) => (v < 0.5 ? B.cape : B.capeLow);
  const over = (x: number, v: number): V3 => { const p = fall(x, v); return [p[0], p[1], p[2] - 0.012]; };
  f.sheet(fall, low, IVORY, SAND, 10, 8);
  f.sheet((x, v) => over(x * 0.3, v), low, JADE, JADE_DEEP, 3, 8);
  f.sheet((x, v) => over(x, 0.84 + v * 0.16), B.capeLow, JADE, JADE_DEEP, 10, 1);
  face(f);
  // Brows, a short pointed beard and a small topknot; the rest is shaven.
  if (all) {
    for (const s of [-1, 1]) f.block(onHead(f, s * 0.04, 0.04, 0.098), [0.05, 0.014, 0.02], B.head, HAIR, [0, 0, s * 0.25]);
    f.limb(onHead(f, 0, -0.085, 0.085), onHead(f, 0, -0.19, 0.1), 0.04 * k, 0.01, B.head, HAIR);
    for (const s of [-1, 1]) f.ball(onHead(f, s * 0.098, 0, 0), [0.016, 0.035, 0.024], B.head, SKIN);
  }
  f.limb(onHead(f, 0, 0.115, -0.03), onHead(f, 0, 0.185, -0.045), 0.034, 0.046, B.head, HAIR);
  f.turned(cap(f, [[0.026, 0.112], [0.04, 0.115], [0.04, 0.132], [0.026, 0.135]]), B.head, GOLD, { at: [0, 0, -0.035] });
  // Beads as big as plums, hanging lower in front.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, front = Math.max(0, Math.cos(a));
    f.ball([Math.sin(a) * 0.158, 1.565 - 0.17 * front * front, Math.cos(a) * 0.115 + 0.012 + 0.03 * front], i ? 0.034 : 0.046, B.chest, i ? BEAD : GOLD);
  }
  f.sheet((x, v) => [x * 0.05, 1.12 - v * 0.44, 0.13 + 0.075 * v], B.skirt, SAND, SAND, 2, 3);
  return f.build();
}
function shapeOf(points: [number, number][]): THREE.Shape {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

// ---- how the monk moves ----

export type MonkMove = "stand" | "run" | "spray" | "runspray" | "stomp" | "wave" | "fallen";

const HORSE: Pose = {
  ...STAND, hip: [0, 0.84, 0], hipRot: [4, -20, 0], chest: [4, -8, 0], head: [-4, 26, 0], footR: [-0.27, 0.09, -0.16], footL: [0.22, 0.09, 0.24],
  handR: [-0.2, 1.12, 0.24], handL: [0.12, 1.4, 0.5], cape: [10, 0, 0],
};
/** Punches, right then left, twice a second each: how far out a fist is at a point in the turn. */
const out = (t: number) => { t = ((t % 1) + 1) % 1; return t < 0.22 ? 1 - (1 - t / 0.22) ** 2 : t < 0.36 ? 1 : t < 0.8 ? 1 - (t - 0.36) / 0.44 : 0; };
const mix = (a: V3, b: V3, k: number) => a.map((x, i) => x + (b[i] - x) * k) as V3;
const punch = (p: Pose, t: number): Pose => {
  const r = out(t), l = out(t + 0.5);
  return { ...p, chest: [10, (l - r) * -26, 0], head: [-6, (l - r) * 20 - p.hipRot[1], 0], handR: mix([-0.25, 1.12, 0.06], [-0.05, 1.42, 0.62], r), handL: mix([0.25, 1.12, 0.06], [0.05, 1.42, 0.62], l) };
};
const stepping = running({ handR: [-0.32, 1.12, 0.12], handL: [0.32, 1.12, 0.12] });
const STOMP = keyed(HORSE, [
  [0, {}],
  [0.24, { hip: [0.08, 0.96, 0], hipRot: [-6, 0, 0], chest: [-10, 0, 0], head: [6, 0, 0], footR: [-0.16, 0.66, 0.34], toes: [-10, 0, 0], footL: [0.13, 0.09, 0], handR: [-0.46, 1.62, 0.02], handL: [0.46, 1.62, 0.02], cape: [20, 14, 0] }],
  [0.36, { hip: [0, 0.68, 0.06], hipRot: [10, 0, 0], chest: [16, 0, 0], head: [-14, 0, 0], footR: [-0.34, 0.09, 0.24], toes: [0, 0, 0], footL: [0.3, 0.09, -0.12], handR: [-0.38, 0.82, 0.34], handL: [0.38, 0.82, 0.34], cape: [44, -30, 0] }, true],
  [0.48, {}],
  [0.62, { hip: [0, 0.86, 0], hipRot: [0, 0, 0], chest: [-12, 0, 0], head: [2, 0, 0], handR: [-0.36, 1.78, 0.3], handL: [0.36, 1.78, 0.3], cape: [8, 10, 0] }, true],
  [0.82, {}],
  [1, HORSE],
]);
const WAVE = keyed(HORSE, [
  [0, {}],
  [0.34, { hip: [-0.06, 0.78, -0.14], hipRot: [6, -44, 0], chest: [10, -34, 0], head: [-6, 66, 0], handR: [-0.46, 0.92, -0.26], handL: [-0.2, 1.02, 0.02], cape: [16, 10, -10] }],
  [0.52, { hip: [0.02, 0.72, 0.2], hipRot: [12, 14, 0], chest: [20, 12, 0], head: [-20, -14, 0], footL: [0.18, 0.09, 0.5], handR: [-0.14, 1.36, 0.66], handL: [0.14, 1.28, 0.66], cape: [48, 24, 0] }, true],
  [0.78, {}],
  [1, HORSE],
]);

export const TALL = 1.5;
/** Seconds each skill takes, and when in it the earth answers. */
export const STOMPING = { time: 0.62, at: 0.35 }, WAVING = { time: 0.62, at: 0.48 };
const PACE = 9.4;
const FLASH: RGB = hex("#ffffff");

export class Monk {
  readonly p = new THREE.Vector3();
  yaw = Math.PI;
  hp = 300;
  readonly most = 300;
  alive = true;
  /** Nothing hurts the monk, for the test tools and the moment of victory. */
  safe = false;
  spraying = false;
  act: { move: "stomp" | "wave"; t: number; done: boolean } | null = null;
  /** Seconds since last hurt. */
  calm = 9;
  private walk = 0;
  private phase = 0;
  private clock = 0;
  private punches = 0;
  private flash = 0;
  private inst: Instances;
  private kit: { bones: THREE.DataTexture; clips: Record<MonkMove, Clip> };

  constructor(stage: Stage) {
    const { texture, clips } = bake<MonkMove>({
      stand: [10, true, breathe(HORSE, 1.6)],
      run: [16, true, stepping],
      spray: [16, true, (t) => punch(HORSE, t)],
      runspray: [16, true, (t) => punch(stepping(t), t * 2)],
      stomp: [28, false, STOMP],
      wave: [28, false, WAVE],
      fallen: [1, false, () => blend(FALLEN[0], FALLEN[0], 0)],
    });
    this.kit = { bones: texture, clips };
    this.inst = stage.addSoldiers(new Instances([body(new Figure(CUTS[0])), body(new Figure(CUTS[2], true))], 1), this.kit as unknown as SoldierKit);
  }

  reset(x: number, z: number): void {
    this.p.set(x, 0, z);
    Object.assign(this, { yaw: Math.PI, hp: this.most, alive: true, safe: false, spraying: false, act: null, calm: 9, walk: 0, flash: 0 });
  }

  hurt(n: number): void {
    if (!this.alive || this.safe) return;
    this.hp = Math.max(0, this.hp - n);
    this.calm = 0;
    this.flash = Math.max(this.flash, Math.min(0.14, n * 0.015));
    if (this.hp <= 0) this.alive = this.spraying = false, this.act = null;
  }

  /** Walk by (mx, mz), no longer than 1, looking towards `face`. */
  step(dt: number, mx: number, mz: number, face: number): void {
    this.clock += dt;
    this.calm += dt;
    this.flash = Math.max(0, this.flash - dt);
    if (!this.alive) return;
    if (this.calm > 2.5) this.hp = Math.min(this.most, this.hp + dt * 22);
    if (this.act && (this.act.t += dt) >= (this.act.move === "stomp" ? STOMPING : WAVING).time) this.act = null;
    const pace = PACE * (this.act ? 0.3 : this.spraying ? 0.78 : 1), going = Math.hypot(mx, mz) > 0.05;
    this.p.x += mx * pace * dt;
    this.p.z += mz * pace * dt;
    const want = this.spraying || this.act || !going ? face : Math.atan2(mx, mz);
    let dy = (want - this.yaw) % (Math.PI * 2);
    if (dy > Math.PI) dy -= Math.PI * 2;
    if (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, dt * 18);
    // Backing away while spraying, the legs run backwards.
    const back = going && Math.sin(this.yaw) * mx + Math.cos(this.yaw) * mz < -0.2 ? -1 : 1;
    this.phase += (back * Math.hypot(mx, mz) * pace * dt) / (STRIDE * TALL);
    this.walk += ((going ? 1 : 0) - this.walk) * Math.min(1, dt * 16);
    this.punches += dt * 2.6;
  }

  draw(): void {
    const { act, inst } = this, running = this.walk > 0.5;
    const [move, part]: [MonkMove, number] = !this.alive ? ["fallen", 0]
      : act ? [act.move, Math.min(0.999, act.t / (act.move === "stomp" ? STOMPING : WAVING).time)]
      : this.spraying ? (running ? ["runspray", this.phase] : ["spray", this.punches])
      : running ? ["run", this.phase] : ["stand", this.clock * 0.5];
    const clip = this.kit.clips[move], frame = clip.row + Math.floor((((part % 1) + 1) % 1) * clip.frames);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw), at = this.p.clone();
    if (!this.alive) {
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
      at.y = 0.2;
      at.sub(new THREE.Vector3(0, 0.95 * TALL, 0).applyQuaternion(q));
    }
    inst.count = 0;
    inst.put(at, TALL, q, FLASH, this.flash > 0 ? 0.6 : 0, 0.02, frame);
    inst.flush();
  }
}
