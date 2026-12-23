// The bodies of the great ones: jointed pieces that hang from each other in the air, moved by springs. A move is a handful
// of poses (moves.ts); on top of those the feet step where the body goes, the hips follow the feet, the arms reach with two
// joints, the head keeps to whoever is near, and everything loose swings.

import * as THREE from "three";
import { hex, type RGB } from "../pixel3d/models";
import type { Stage } from "../pixel3d/stage";
import type { Lair } from "./boss";
import { finish, forged, forgedShade, forgedStuff, type Piece } from "./forged";
import { SPARK } from "./gl";
import { BODIES, type Body, type Channel, type Clip, type Ease, type Pose, type Step } from "./moves";

const RAD = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0);
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const smooth = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
/** The short way round. */
export const wrap = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const turned = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * RAD, y * RAD, z * RAD, "YXZ"));
/** Something whose length lies along `d`, with its edge as near to `p` as that allows. */
export const aimed = (d: THREE.Vector3, p: THREE.Vector3) => {
  const y = d.clone().normalize(), x = y.clone().cross(p);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
};

// ---- poses over time ----

const EASE: Record<Ease, (u: number) => number> = { s: smooth, l: (u) => u, a: (u) => u * u * u * (0.25 + 0.75 * u), g: (u) => u * u, o: (u) => 1 - (1 - u) ** 3, h: (u) => 0.86 * (1 - (1 - Math.min(1, u / 0.5)) ** 3) + 0.14 * u, b: (u) => 1 + 2.9 * (u - 1) ** 3 + 1.9 * (u - 1) ** 2 };
const SIZES: Record<Channel, number> = { rt: 3, Y: 1, h: 3, hr: 3, cr: 3, nr: 3, R: 3, A: 3, L: 3, P: 3, F: 1, J: 1, W: 2, T: 3, fR: 3, fL: 3, air: 1, K: 1, Z: 1, G: 1 };
const CHANNELS = Object.keys(SIZES) as Channel[], AT = {} as Record<Channel, number>;
let WIDE = 0;
for (const c of CHANNELS) (AT[c] = WIDE), (WIDE += SIZES[c]);
/** The hips begin a move, and the weapon ends it. */
const LEAD: Partial<Record<Channel, number>> = { h: -0.085, hr: -0.085, fR: -0.13, fL: -0.13, cr: -0.05, L: -0.012, R: -0.022, nr: 0.03, J: 0.02, T: 0.09, W: 0.03, F: 0.02 };
type Track = [number, number[], Ease][];
type Tracks = Record<Channel, Track>;
const whole = (guard: Pose, c: Channel): number[] => { const v = guard[c]; return v === undefined ? Array(SIZES[c]).fill(0) : typeof v === "number" ? [v] : v; };

/** Each channel's own keys, moved a little so that no two begin together. */
export function cook(guard: Record<Channel, number[]>, clip: Pick<Clip, "T" | "stay" | "keys">, mass: number): Tracks {
  const all = {} as Tracks;
  for (const c of CHANNELS) all[c] = [[0, guard[c], "s"]];
  for (const [t, ease, pose] of clip.keys) for (const c of Object.keys(pose) as Channel[]) {
    const track = all[c], v = pose[c]!;
    track.push([Math.max(track[track.length - 1][0] + 0.001, t + (LEAD[c] ?? 0) * mass), typeof v === "number" ? [v] : v, ease]);
  }
  if (!clip.stay) for (const c of CHANNELS) { const track = all[c]; if (track.length > 1 && track[track.length - 1][0] < clip.T - 0.02) track.push([clip.T, guard[c], "s"]); }
  return all;
}
function sample(all: Tracks, t: number, out: Float32Array): void {
  for (const c of CHANNELS) {
    const track = all[c], o = AT[c];
    let i = track.length - 1;
    while (i > 0 && track[i][0] > t) i--;
    const a = track[i], b = track[i + 1], k = b ? EASE[b[2]]((t - a[0]) / (b[0] - a[0])) : 0;
    for (let j = 0; j < SIZES[c]; j++) out[o + j] = b ? a[1][j] + (b[1][j] - a[1][j]) * k : a[1][j];
  }
}
/** At a blow the pose sticks for a moment, still creeping, and then catches the clock up. */
function stuck(t: number, stops: Clip["stops"]): number {
  for (const [at, hold] of stops ?? []) if (t > at && t < at + hold * 3.2) return t < at + hold ? at + (t - at) * 0.07 : at + hold * 0.07 + ((t - at - hold) / (hold * 2.2)) * (hold * 3.13);
  return t;
}

/** Follows where it is told to go, with weight. */
export class Spring {
  readonly x: Float32Array;
  readonly v: Float32Array;
  private k: number;
  private c: number;
  constructor(hz: number, damp: number, n = 1) {
    this.k = (hz * 6.283) ** 2;
    this.c = 2 * damp * hz * 6.283;
    this.x = new Float32Array(n);
    this.v = new Float32Array(n);
  }
  to(t: number | ArrayLike<number>, dt: number): Float32Array {
    const { x, v, k, c } = this, n = Math.max(1, Math.ceil(dt * 90)), h = dt / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < x.length; i++) {
      v[i] = (v[i] + h * k * ((typeof t === "number" ? t : t[i]) - x[i])) / (1 + h * c + h * h * k);
      x[i] += v[i] * h;
    }
    return x;
  }
  kick(...by: number[]): void { by.forEach((n, i) => (this.v[i] += n)); }
}

// ---- the smear behind a blade ----

const LASTS = 0.2, MOST = 3600;
interface Slice { b: THREE.Vector3; t: THREE.Vector3; age: number; hot: number }

/** Hot at the edge, cooling and narrowing as it ages. */
export class Trail {
  private list: Slice[] = [];
  private last: { b: THREE.Vector3; t: THREE.Vector3; mid: THREE.Vector3 } | null = null;
  private hot = 0;
  private shape = new THREE.BufferGeometry();
  private pos = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3);
  private col = new THREE.BufferAttribute(new Float32Array(MOST * 4), 4);
  private inks: RGB[];
  constructor(stage: Stage, inks: string[]) {
    this.inks = inks.map(hex);
    const { shape } = this;
    shape.setAttribute("position", this.pos);
    shape.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(MOST * 3).fill(0.577), 3));
    shape.setAttribute("aCol", this.col);
    shape.setAttribute("aSeed", new THREE.BufferAttribute(new Float32Array(MOST), 1));
    shape.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(shape, forgedStuff(stage, finish()));
    mesh.frustumCulled = false;
    stage.scene.add(mesh);
    stage.uncast.push(mesh);
  }
  clear(): void {
    this.list = [];
    this.last = null;
    this.shape.setDrawRange(0, 0);
  }
  /** The two ends of the blade, whether it is cutting, and the middle of the body it swings round. */
  feed(dt: number, b: THREE.Vector3, t: THREE.Vector3, on: boolean, mid: THREE.Vector3): void {
    const { last } = this;
    for (const s of this.list) s.age += dt;
    const list = (this.list = this.list.filter((s) => s.age < LASTS));
    if (on && last && dt > 0) {
      const speed = t.distanceTo(last.t) / dt;
      if (speed < 1200) {
        const hot = (this.hot = Math.max(clamp((speed - 34) / 70, 0, 1), this.hot * 0.6)), n = clamp(Math.ceil(t.distanceTo(last.t) / 1.6), 3, 12);
        // Between one frame and the next it went round, not straight across.
        const round = (p: THREE.Vector3, q: THREE.Vector3, k: number) => {
          const a = p.clone().sub(last.mid), z = q.clone().sub(mid), l = a.length() + (z.length() - a.length()) * k;
          a.normalize();
          z.normalize();
          const w = Math.acos(clamp(a.dot(z), -1, 1)), s = Math.sin(w);
          if (s < 0.02) a.lerp(z, k);
          else a.multiplyScalar(Math.sin((1 - k) * w) / s).addScaledVector(z, Math.sin(k * w) / s);
          return a.multiplyScalar(l).add(last.mid.clone().lerp(mid, k));
        };
        for (let i = 1; i <= n; i++) list.push({ b: round(last.b, b, i / n), t: round(last.t, t, i / n), age: dt * (1 - i / n), hot });
      }
    }
    this.last = { b: b.clone(), t: t.clone(), mid: mid.clone() };
    let k = 0;
    const put = (v: THREE.Vector3, ink: RGB, glow: number) => { v.toArray(this.pos.array, k * 3); ink.forEach((n, i) => (this.col.array[k * 4 + i] = n)); this.col.array[k * 4 + 3] = glow; k++; };
    const bands = (s: Slice) => { const w = s.hot * (1 - s.age / LASTS); return [s.t.clone().lerp(s.b, 0.62 * w), s.t.clone().lerp(s.b, 0.2 * w), s.t]; };
    for (let i = 1; i < list.length && k < MOST - 24; i++) {
      const p = list[i - 1], q = list[i];
      if (p.hot < 0.06 || q.hot < 0.06) continue;
      const a = bands(p), z = bands(q);
      for (let j = 0; j < 2; j++) {
        const ink = j ? 0 : p.age > 0.09 ? 2 : 1, glow = ink === 2 ? 3 : 2;
        // Seen from both sides.
        for (const [x, y, w] of [[a[j], a[j + 1], z[j]], [z[j], a[j + 1], z[j + 1]]]) for (const v of [x, y, w, x, w, y]) put(v, this.inks[ink], glow);
      }
    }
    this.shape.setDrawRange(0, k);
    this.pos.needsUpdate = this.col.needsUpdate = true;
  }
}

// ---- the body ----

interface Part extends Piece { mesh: THREE.Mesh; p: THREE.Vector3; q: THREE.Quaternion; over: Part | null; next: Part | null }
interface Foot extends Omit<Step, "rest" | "dur"> { p: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; loc: THREE.Vector3; rest: THREE.Vector3; t: number; dur: number; full: number; far: number; y: number; pitch: number; air: boolean }
interface Bit { part: Part; r: number; c: THREE.Vector3; off: THREE.Vector3; v: THREE.Vector3; spin: THREE.Vector3; wait: number; free: number }
/** How things stand this frame. `prey` is whoever is nearest, `crowns` how many pieces of its crown are left. */
export interface Stance { at: { x: number; y: number }; y: number; yaw: number; time: number; prey: { x: number; z: number } | null; rage: number; glow: number; flap: number; crowns: number }
/** The order in which it loses its crown. */
export const SHED = [3, 0, 6, 1, 5, 2, 4];
const LOOSE = { hz: 2, z: 0.35, g: 0, max: 50 };

export class Colossus {
  readonly k: Body;
  readonly root = new THREE.Group();
  readonly look = finish();
  /** The move it is in, or nothing. */
  name = "";
  /** Not seen yet: it takes its place without any of the springs feeling it. */
  fresh = true;
  /** Once it is in pieces. */
  bits: Bit[] | null = null;
  left = 7;
  glow = 0;
  flap = 0;
  clock = 0;
  private parts: Part[];
  private by: Record<string, Part>;
  private crowns: Part[];
  private arms: { s: "R" | "L"; side: number; a: number; b: number; lift: Spring }[];
  private point: THREE.Vector3;
  private wq: THREE.Quaternion;
  private pq: THREE.Quaternion;
  private guard: Record<Channel, number[]>;
  private clips: Record<string, Tracks> = {};
  private rest: Tracks;
  private src: unknown = null;
  private half = 0.1;
  private swap = false;
  private last = -1;
  private P = new Float32Array(WIDE);
  private raw = new Float32Array(WIDE);
  private off = new Float32Array(WIDE);
  private offv = new Float32Array(WIDE);
  private old = new Float32Array(WIDE);
  private yaw = new Spring(1.5, 0.9);
  private gaze = new Spring(1.7, 0.62, 2);
  private turn = new Spring(0.9, 0.8);
  private jolt = new Spring(7.5, 0.16, 3);
  private flinch = new Spring(3.2, 0.34, 3);
  private sink = new Spring(2.6, 0.42);
  private lean = new Spring(1.3, 0.55, 2);
  private hips = new Spring(1.6, 0.75, 3);
  private fingers = [0, 1, 2, 3].map((i) => new Spring(6.5 - i * 1.1, 0.55));
  private wings = [0, 1, 2, 3].map((i) => new Spring(4.2 - i * 0.65, 0.42, 2));
  private calm = new Spring(1.8, 1);
  private gait = new Spring(2.2, 1);
  private halo: Spring[];
  private feet: Foot[];
  private soft: Record<string, { p: THREE.Vector3; v: THREE.Vector3 }> = {};
  private at = { x: 0, y: 0 };
  private vel = { x: 0, y: 0 };
  private breath = 0;
  private spun = 0;
  private scrape = false;
  private lastTip: THREE.Vector3 | null = null;
  private trail: Trail;

  /** Only once its pack is here. */
  constructor(kind: keyof typeof BODIES, private lair: Lair) {
    const k = (this.k = BODIES[kind]), { stage } = lair, lit = forgedStuff(stage, this.look), depth = forgedShade();
    this.parts = forged(k.id)!.body.map((n) => {
      const mesh = new THREE.Mesh(n.shape, lit);
      mesh.frustumCulled = false;
      this.root.add(mesh);
      stage.casters.push({ mesh, lit, depth });
      return { ...n, mesh, p: n.at.clone(), q: new THREE.Quaternion(), over: null, next: null };
    });
    for (const n of this.parts) {
      n.over = n.parent >= 0 ? this.parts[n.parent] : null;
      n.next = this.parts.find((o) => this.parts[o.parent] === n && !o.name.startsWith("chn")) ?? null;
    }
    this.by = Object.fromEntries(this.parts.map((n) => [n.name, n]));
    this.root.visible = false;
    stage.scene.add(this.root);
    const long = (a: string, b: string) => this.by[a].at.distanceTo(this.by[b].at);
    this.arms = (["R", "L"] as const).map((s, i) => ({ s, side: i ? 1 : -1, a: long(`up${s}`, `lo${s}`), b: long(`lo${s}`, `hand${s}`), lift: new Spring(3, 0.8) }));
    this.point = V(...k.weapon).normalize();
    this.wq = aimed(this.point, V(...k.edge)).invert();
    this.pq = aimed(V(...k.fingers), V(...k.palm)).invert();
    this.crowns = this.parts.filter((n) => n.name.startsWith("crown"));
    this.halo = this.crowns.map((_, i) => new Spring(2.5 + (i % 3) * 0.4, 0.34, 3));
    this.guard = Object.fromEntries(CHANNELS.map((c) => [c, whole(k.guard, c)])) as Record<Channel, number[]>;
    this.guard.K = [k.knuckle ? 1 : 0];
    for (const m in k.moves) this.clips[m] = cook(this.guard, k.moves[m], k.mass);
    this.rest = cook(this.guard, { T: 1, keys: [] }, 1);
    this.feet = (k.steps ?? []).map((s) => ({ ...s, rest: V(...s.rest), p: V(0, 0, 0), from: V(0, 0, 0), to: V(0, 0, 0), loc: V(0, 0, 0), t: -1, dur: 0, full: s.dur ?? k.stepTime ?? 0.4, far: 0, y: 0, pitch: 0, air: false }));
    this.trail = new Trail(stage, k.trail);
  }
  get(c: Channel, i = 0): number { return this.P[AT[c] + i]; }
  private get moving(): boolean { return !!this.k.moves[this.name]; }

  // ---- what to play ----

  /** Begin a move, or stand and walk if it has no name. Whatever it was doing before melts away with this half life. */
  play(src: unknown, name: string, half: number): void {
    if (src === this.src && name === this.name) return;
    Object.assign(this, { src, name, half, swap: true, last: -1 });
  }
  tick(dt: number, o: Stance): void {
    const { P, raw, off, offv } = this, clip = this.k.moves[this.name] as Clip | undefined, t = o.time;
    this.clock += dt;
    sample(this.clips[this.name] ?? this.rest, clip ? stuck(t, clip.stops) : 0, raw);
    if (this.fresh) off.fill(0), offv.fill(0), (this.swap = false);
    if (this.swap) {
      this.swap = false;
      for (let i = 0; i < WIDE; i++) (off[i] = P[i] - raw[i]), (offv[i] = clamp(dt > 0 ? (P[i] - this.old[i]) / dt : 0, -400, 400) * 0.35);
      for (const i of [AT.Y, AT.A + 2, AT.P + 2]) off[i] = wrap(off[i] * RAD) / RAD;
    }
    this.old.set(P);
    const y = (2 * 0.6931) / this.half, e = Math.exp(-y * dt);
    for (let i = 0; i < WIDE; i++) { const j = offv[i] + off[i] * y; off[i] = e * (off[i] + j * dt); offv[i] = e * (offv[i] - j * y * dt); P[i] = raw[i] + off[i]; }
    if (clip) {
      for (const b of clip.ev) if (b[0] > this.last && b[0] <= t) this.beat(b);
      for (const [at, , hard] of clip.stops ?? []) if (at > this.last && at <= t) this.bang(hard);
      this.last = t;
    }
    this.solve(dt, o);
    this.fresh = false;
  }
  private bang(hard: number): void {
    this.jolt.kick(260 * hard, (Math.random() - 0.5) * 120 * hard, -26 * hard);
    for (const w of this.wings) w.kick(-9 * hard, 5 * hard);
  }
  /** Struck: `share` is how much of it shows. */
  wince(share: number): void { this.flinch.kick((-34 - Math.random() * 22) * share, (Math.random() - 0.5) * 70 * share, (Math.random() - 0.5) * 52 * share); }
  private beat(b: Clip["ev"][number]): void {
    const { lair, k } = this;
    if (b[1] === "say" || b[1] === "snd") { const p = this.where(b[1] === "say" ? "head" : "handR"); lair.sound(b[2], p.x, p.z, b[3]); }
    else if (b[1] === "glint") { const p = this.tip(); lair.cards.add(SPARK, p.x, p.y, p.z, 0, 1, 0, k.glint, 0.24, { tint: b[2], grow: -0.5 }); lair.sound("tell", p.x, p.z, 0.8); }
    else if (b[1] === "shake") lair.shake(b[2]);
    else if (b[1] === "dust" || b[1] === "chips") {
      const p = b[2] === "tip" ? this.tip() : this.root.position;
      if (b[1] === "dust") lair.debris.burst(p.x, 0.3, p.z, b[3], b[4], "dust", 2.4, 1.5);
      else lair.debris.burst(p.x, Math.max(0.4, p.y), p.z, b[3], b[4], k.chip, 1, 1.3);
    }
  }
  private tip(): THREE.Vector3 { const l = this.k.blade[1], { x, y, z } = this.point; return this.where("handR", x * l, y * l, z * l); }
  /** Somewhere on a piece of it, out in the world. */
  where(name: string, x = 0, y = 0, z = 0): THREE.Vector3 { const n = this.by[name]; return V(x, y, z).applyQuaternion(n.q).add(n.p).applyQuaternion(this.root.quaternion).add(this.root.position); }

  // ---- how pieces hang together ----

  /** Joined to the piece above it, turned by `q` and moved by `d`. */
  private hang(name: string, q?: THREE.Quaternion, d?: THREE.Vector3): void {
    const n = this.by[name];
    if (!n) return;
    n.p.copy(n.at);
    if (n.over) n.p.sub(n.over.at).applyQuaternion(n.over.q).add(n.over.p);
    if (d) n.p.add(d);
    if (n.over) n.q.copy(n.over.q);
    else n.q.identity();
    if (q) n.q.multiply(q);
  }
  /** Laid from one joint to the next, bending towards `pole`; `was` is the way it bends as it was made. */
  private lay(n: Part, from: THREE.Vector3, to: THREE.Vector3, pole: THREE.Vector3, was: THREE.Vector3): void {
    const along = (n.next ? n.next.at : n.tip).clone().sub(n.at);
    n.p.copy(from);
    n.q.copy(aimed(to.clone().sub(from), pole)).multiply(aimed(along, was).invert());
  }
  /** The way from a shoulder that is this far out and up, and what is up and out from there. */
  private ball(side: number, out: number, up: number, q: THREE.Quaternion) {
    const ce = Math.cos(up * RAD), se = Math.sin(up * RAD), sa = Math.sin(out * RAD) * side, ca = Math.cos(out * RAD);
    return { d: V(sa * ce, se, ca * ce).applyQuaternion(q), u: V(-sa * se, ce, -ca * se).applyQuaternion(q), o: V(ca * side, 0, -Math.sin(out * RAD)).applyQuaternion(q) };
  }
  /** The turn of something held. Rolled by nothing its edge leads down, and by 90 outward. It doesn't go through the floor. */
  private held(side: number, v: [number, number, number], q: THREE.Quaternion, floor?: { y: number; long: number }): THREE.Quaternion {
    const { d, u: above, o } = this.ball(side, v[0], v[1], q), r = v[2] * RAD, edge = above.clone().multiplyScalar(-Math.cos(r)).addScaledVector(o, Math.sin(r));
    if (floor && floor.y + d.y * floor.long < 0.25) {
      const y = clamp((0.25 - floor.y) / floor.long, -1, 0.6), s = Math.sqrt(1 - y * y) / (Math.hypot(d.x, d.z) || 1);
      d.set(d.x * s, y, d.z * s);
      this.scrape = true;
    }
    return aimed(d, edge);
  }
  /** A loose piece swings from its joint like a weight on a spring. */
  private dangle(name: string, dt: number, how: Partial<typeof LOOSE> = {}): void {
    const n = this.by[name];
    if (!n) return;
    const { hz, z, g, max } = { ...LOOSE, ...how }, rq = this.root.quaternion, from = n.p.clone().applyQuaternion(rq).add(this.root.position), arm = n.tip.clone().sub(n.at), len = arm.length(), goal = arm.applyQuaternion(n.q).applyQuaternion(rq).add(from);
    let s = this.soft[name];
    if (!s || this.fresh || s.p.distanceTo(goal) > len * 2.6 + 6) s = this.soft[name] = { p: goal.clone(), v: V(0, 0, 0) };
    const w = hz * 6.283, m = Math.max(1, Math.ceil(dt * 90)), h = dt / m;
    for (let i = 0; i < m; i++) {
      for (const a of ["x", "y", "z"] as const) s.v[a] = (s.v[a] + h * (w * w * (goal[a] - s.p[a]) - (a === "y" ? g : 0))) / (1 + h * 2 * z * w + h * h * w * w);
      s.p.addScaledVector(s.v, h);
    }
    const a = goal.sub(from).normalize(), b = s.p.clone().sub(from).normalize(), dq = new THREE.Quaternion().setFromUnitVectors(a, b), ang = (2 * Math.acos(clamp(Math.abs(dq.w), 0, 1))) / RAD;
    if (ang > max) dq.slerp(new THREE.Quaternion(), 1 - max / ang), b.copy(a).applyQuaternion(dq);
    s.p.copy(from).addScaledVector(b, len);
    n.q.premultiply(rq.clone().invert().multiply(dq).multiply(rq));
  }

  // ---- feet ----

  /** Where a foot belongs, out in the world. */
  private home(f: Foot, o: Stance, yq: THREE.Quaternion): THREE.Vector3 {
    const i = AT[f.c], fist = f.c === "L", h = V(f.rest.x + (fist ? 0 : this.P[i]), 0, f.rest.z + (fist ? 0 : this.P[i + 2])).applyQuaternion(yq);
    h.x += o.at.x;
    h.z += o.at.y;
    return h;
  }
  private walk(dt: number, o: Stance, yq: THREE.Quaternion): void {
    const { k, vel } = this, speed = Math.hypot(vel.x, vel.y), air = this.get("air") > 0.5 || o.y > 1.5, going = speed > 1.2 && speed < 40 && !this.moving, stride = k.stride ?? 6;
    for (const f of this.feet) {
      const home = this.home(f, o, yq), high = f.c === "L" ? 0 : this.P[AT[f.c] + 1];
      if (this.fresh || air || f.p.distanceTo(home) > 16) {
        const was = f.air;
        Object.assign(f, { air, y: air ? high : 0, t: -1, pitch: air ? 18 : 0 });
        f.p.copy(home);
        if (was && !air) this.tread(f, 1.5);
        continue;
      }
      if (f.air) Object.assign(f, { air: false, t: -1, y: 0 }), this.tread(f, 1.4);
      if (f.t < 0) {
        f.y = Math.max(0, f.y - dt * 40);
        f.pitch = 0;
        const d = home.clone().sub(f.p), behind = (e: THREE.Vector3) => (e.x * vel.x + e.z * vel.y) / speed;
        // It walks when the body has left this foot behind, and shuffles back under it otherwise. The hindmost goes first.
        const need = going ? behind(d) > stride * 0.5 : d.length() > (this.moving ? 0.7 : 1.5);
        if (need && !this.feet.some((q) => q !== f && q.t >= 0 && q.t < (k.overlap ?? 0.8) * q.dur) && !(going && this.feet.some((q) => q !== f && q.t < 0 && behind(this.home(q, o, yq).sub(q.p)) > behind(d) + 0.01))) {
          f.t = 0;
          f.from.copy(f.p);
          f.dur = f.full * (going ? clamp(7.5 / speed, 0.55, 1) : 0.72);
          f.far = d.length();
        }
      }
      if (f.t < 0) continue;
      f.t += dt;
      const u = clamp(f.t / f.dur, 0, 1), lead = going ? stride * 0.5 : 0;
      f.to.copy(home);
      if (going) { const left = Math.max(0, f.dur - f.t) + lead / speed; f.to.x += vel.x * left; f.to.z += vel.y * left; }
      f.p.lerpVectors(f.from, f.to, smooth(u ** 0.9));
      f.y = (u < 0.62 ? Math.sin(((u / 0.62) * Math.PI) / 2) : 1 - ((u - 0.62) / 0.38) ** 2.2) * Math.min(f.high ?? k.high ?? 3, 0.8 + (f.far + lead) * 0.42);
      f.pitch = u < 0.55 ? 26 * Math.sin((u / 0.55) * Math.PI) : -16 * Math.sin(((u - 0.55) / 0.45) * Math.PI);
      if (u >= 1) (f.t = -1), (f.y = 0), this.tread(f, going ? 1 : 0.55);
    }
  }
  private tread(f: Foot, hard: number): void {
    const { lair, k } = this, { x, z } = f.p;
    this.sink.kick(-7.5 * hard * k.mass);
    this.jolt.kick(26 * hard, 0, 0);
    lair.shake(0.3 * hard);
    lair.debris.burst(x, 0.3, z, Math.round(9 * hard), 9 + 3 * hard, "dust", 2.2, 1.3);
    if (hard > 0.8) lair.debris.burst(x, 0.4, z, Math.round(3 * hard), 8, "rubble", 2, 0.8);
    lair.sound(k.tread, x, z, 0.55 + 0.45 * hard);
  }

  // ---- the whole of it ----

  private solve(dt: number, o: Stance): void {
    const { by, k, root } = this, v = (c: Channel, i = 0) => this.P[AT[c] + i], act = this.moving, calm = this.calm.to(act ? 0 : 1, dt)[0], cl = this.clock;
    // Its heading has weight, so the body swings round after the mind is made up.
    if (this.fresh) (this.yaw.x[0] = o.yaw), (this.yaw.v[0] = 0), Object.assign(this.at, { x: o.at.x, y: o.at.y });
    this.yaw.x[0] = o.yaw + wrap(this.yaw.x[0] - o.yaw);
    const heading = this.yaw.to(o.yaw, dt)[0] + v("Y") * RAD, yq = new THREE.Quaternion().setFromAxisAngle(UP, heading), back = yq.clone().invert();
    if (dt > 0) {
      let vx = (o.at.x - this.at.x) / dt, vz = (o.at.y - this.at.y) / dt;
      if (Math.hypot(vx, vz) > 90) vx = vz = 0;
      const m = 1 - Math.exp(-dt * 14);
      this.vel.x += (vx - this.vel.x) * m;
      this.vel.y += (vz - this.vel.y) * m;
    }
    Object.assign(this.at, { x: o.at.x, y: o.at.y });
    const speed = Math.hypot(this.vel.x, this.vel.y), fwd = this.vel.x * Math.sin(heading) + this.vel.y * Math.cos(heading), aside = this.vel.x * Math.cos(heading) - this.vel.y * Math.sin(heading), gait = this.gait.to(clamp(speed / 5, 0, 1) * (act ? 0 : 1), dt)[0];
    this.breath += dt * (1.25 + o.rage * 1.15);
    const br = Math.sin(this.breath), br2 = Math.sin(this.breath - 0.7), drift = Math.sin(cl * 0.47) + 0.5 * Math.sin(cl * 0.83 + 1), hover = k.floats ? 0.8 + Math.sin(cl * 1.25) * 0.65 : 0, slid = V(v("rt"), v("rt", 1), v("rt", 2)).applyQuaternion(yq);
    root.position.set(o.at.x + slid.x, o.y + hover + slid.y, o.at.y + slid.z);
    root.quaternion.copy(yq);
    this.walk(dt, o, yq);
    // What the body feels: blows, its own and others', its steps, and its own speed.
    const jo = this.jolt.to(0, dt), fl = this.flinch.to(0, dt), sk = this.sink.to(0, dt)[0], acc = this.lean.to([clamp(fwd, -14, 14), clamp(aside, -14, 14)], dt);
    const rel = o.prey ? wrap(Math.atan2(o.prey.x - o.at.x, o.prey.z - o.at.y) - heading) / RAD : 0, far = o.prey ? Math.hypot(o.prey.x - o.at.x, o.prey.z - o.at.y) : 20, eye = act ? 0.35 : 1;
    const look = this.gaze.to([clamp(rel, -62, 62) * eye, clamp(26 - far, -6, 16) * eye], dt), turn = this.turn.to(clamp(rel, -50, 50) * (act ? 0 : 1), dt)[0];
    // The feet drive the hips: weight goes over the planted one, the side that swings drops, and the chest turns the other way.
    let shift = [0, 0, 0];
    for (const f of this.feet) f.loc.set(f.p.x - o.at.x - slid.x, f.p.y, f.p.z - o.at.y - slid.z).applyQuaternion(back);
    if (this.feet.length) { const [a, b] = this.feet, up = clamp((b.y - a.y) / (k.high || 1), -1, 1); shift = [up * k.rock * -1.5, clamp(b.loc.z - b.rest.z - (a.loc.z - a.rest.z), -12, 12), up]; }
    const hp = this.hips.to(shift, dt), twist = hp[1];
    const hip = V(v("h") + hp[0] + drift * 0.45 * calm * (k.floats ? 0.6 : 1), v("h", 1) + sk * (k.waddle ? 1.5 : 1) + jo[2] * 0.12 + br2 * 0.24 * calm - gait * 0.35, v("h", 2) + fl[0] * 0.02);
    const hr = [v("hr") + fwd * 0.25 * gait, v("hr", 1) + twist * 1.1 + turn * 0.12, v("hr", 2) - hp[2] * 3.2 + drift * 1.1 * calm];
    const cr = [v("cr") + br * 2 * calm + acc[0] * (k.floats ? 1.5 : 0.75) * (act ? 0.3 : 1) + jo[0] * 0.22 + fl[0], v("cr", 1) - twist * (k.waddle ? -1.2 : 2.3) + turn * 0.38 + look[0] * 0.16 + jo[1] * 0.12 + fl[1], v("cr", 2) + hp[2] * (k.waddle ?? 4.2) - drift * 1.5 * calm - acc[1] * (k.floats ? 1.4 : 0.6) + fl[2]];
    if (k.trunk.length > 1) this.hang(k.trunk[0], turned(hr[0], hr[1], hr[2]), hip), this.hang(k.trunk[1], turned(cr[0], cr[1], cr[2]));
    else this.hang(k.trunk[0], turned(hr[0] + cr[0], hr[1] + cr[1], hr[2] + cr[2]), hip);
    const trunk = by[k.trunk[k.trunk.length - 1]];
    // The head stays on its target while the body moves under it, a beat late.
    this.hang("head", turned(clamp(v("nr") - cr[0] * 0.45 + look[1] - br2 * 1.6 * calm + jo[0] * -0.3 - fl[0] * 0.8, -60, 50), clamp(v("nr", 1) + look[0] * 0.72 - cr[1] * 0.3, -75, 75), v("nr", 2) - cr[2] * 0.55 + (k.tilt ? Math.sin(cl * 0.6) * 7 * calm : 0)));
    this.hang("jaw", turned(k.jaw[0] + (k.jaw[1] - k.jaw[0]) * clamp(v("J") + (br2 > 0 ? br2 * 0.12 * calm : 0) + (v("J") > 0.5 ? Math.sin(cl * 47) * 0.09 : 0), -0.1, 1.2), 0, 0));
    this.reach(dt, o, { hold: trunk.q, twist, gait, br, br2, calm, sk, jolt: jo[0], slidY: slid.y });
    this.stand(o, hip, slid.y);
    this.swing(dt, o, { cr, twist, br2, calm });
    this.crown(dt, o, yq, back, jo[0]);
    this.gather(clamp(v("Z"), 0, 1), trunk);
    this.cut(dt, o, trunk);
  }

  private reach(dt: number, o: Stance, m: { hold: THREE.Quaternion; twist: number; gait: number; br: number; br2: number; calm: number; sk: number; jolt: number; slidY: number }): void {
    const { by, k } = this, { hold, sk } = m, floor = this.root.position.y, v = (c: Channel, i = 0) => this.P[AT[c] + i];
    this.scrape = false;
    for (const arm of this.arms) {
      const right = arm.side < 0, c = arm.s, up = by[`up${c}`], lo = by[`lo${c}`], hand = by[`hand${c}`], swing = (right ? 1 : -1) * m.twist * (k.swing ?? 2) * m.gait;
      const el = v(c, 1) + swing * (right ? 0.5 : 1) + m.br2 * 1.5 * m.calm - sk * 1.6, az = v(c) + m.br * 1.2 * m.calm, far = v(c, 2);
      this.hang(up.name);
      const rise = arm.lift.to(clamp((el + 10) / 110, 0, 1.2), dt)[0];
      up.p.add(V(-arm.side * rise * 0.5, rise * k.shrug, rise * 0.25 + Math.max(0, far - 1) * 1.5).applyQuaternion(hold));
      const b = this.ball(arm.side, az, el, hold), from = up.p.clone(), t = from.clone().addScaledVector(b.d, Math.min(far, 1) * (arm.a + arm.b)), fist = this.feet[2], K = !right && k.knuckle && o.y <= 1.5 ? v("K") : 0;
      if (K > 0.01 && fist) t.lerp(V(fist.loc.x, 3.1 + fist.y - floor + m.slidY, fist.loc.z), smooth(K));
      t.y = Math.max(t.y, (k.floats ? 1 : k.palmHigh) - floor);
      if (right && !k.floats && v("A", 1) < -62) t.y = Math.max(t.y, 8.6 - floor);
      if (right && k.butt) { const dy = this.ball(-1, v("A"), v("A", 1), hold).d.y; if (dy > 0.3) t.y = Math.max(t.y, k.butt * dy + 0.3 - floor); }
      const d = t.clone().sub(from), len = clamp(d.length(), Math.abs(arm.a - arm.b) + 0.4, (arm.a + arm.b) * 0.992);
      d.normalize();
      const cc = (arm.a * arm.a - arm.b * arm.b + len * len) / (2 * len), h = Math.sqrt(Math.max(0, arm.a * arm.a - cc * cc)), was = lo.at.clone().sub(up.at), straight = hand.at.clone().sub(up.at).normalize();
      was.addScaledVector(straight, -was.dot(straight)).normalize();
      const pole = b.u.clone().multiplyScalar(-1).addScaledVector(V(arm.side, 0, -0.25).applyQuaternion(hold), k.elbow);
      pole.addScaledVector(d, -pole.dot(d)).normalize();
      const elbow = from.clone().addScaledVector(d, cc).addScaledVector(pole, h), wrist = from.clone().addScaledVector(d, len);
      this.lay(up, from, elbow, pole, was);
      this.lay(lo, elbow, wrist, pole, was);
      hand.p.copy(wrist);
      if (right) {
        hand.q.copy(this.held(-1, [v("A"), v("A", 1) - sk * 2 + m.jolt * 0.12 + swing * 0.4, v("A", 2)], hold, v("A", 1) > -62 ? { y: hand.p.y + floor, long: k.blade[1] } : undefined)).multiply(this.wq);
        continue;
      }
      hand.q.copy(this.held(1, [v("P"), v("P", 1), v("P", 2)], hold)).multiply(this.pq);
      if (K > 0.01) hand.q.slerp(aimed(V(0.05, -0.8, 0.45), V(-0.25, -0.5, -0.85)).multiply(this.pq), smooth(K));
      const curl = v("F") * (1 - K) + K * 0.9;
      for (let i = 0; i < 4; i++) {
        const bent = this.fingers[i].to(curl, dt)[0] + (k.ripple ?? 0.05) * Math.sin(this.clock * 2.1 - i * 0.9) * (1 - K), near = by[`handL${i}a`], end = by[`handL${i}b`], thumb = i === 3 ? 0.72 : 1;
        if (near) this.hang(near.name, new THREE.Quaternion().setFromAxisAngle(near.axis!, bent * 66 * thumb * RAD));
        if (end) this.hang(end.name, new THREE.Quaternion().setFromAxisAngle(end.axis!, Math.max(-0.25, bent) * 72 * thumb * RAD));
      }
    }
  }

  private stand(o: Stance, hip: THREE.Vector3, slidY: number): void {
    const { by, k } = this;
    for (const f of this.feet) {
      if (f.c === "L") continue;
      const s = f.c[1], side = s === "L" ? 1 : -1, y = f.y - (o.y > 0 ? 0 : slidY);
      if (k.legs) {
        const n = by[`leg${s}`], x = f.loc.x - f.rest.x, z = f.loc.z - f.rest.z;
        n.p.set((x + n.at.x) * 0.78 + (n.at.x + hip.x) * 0.22, n.at.y + y + Math.max(-0.7, hip.y * 0.25), (z + n.at.z) * 0.78 + (n.at.z + hip.z) * 0.22);
        n.q.copy(turned(f.pitch + clamp((hip.z - z) * 4, -26, 26), clamp(x, -2, 2) * 4, 0));
        continue;
      }
      const thigh = by[`th${s}`], shin = by[`sh${s}`], foot = by[`ft${s}`];
      this.hang(thigh.name);
      const from = thigh.p.clone(), d = V(f.loc.x, foot.at.y + y + Math.max(0, f.pitch) * 0.05, f.loc.z).sub(from), a = thigh.at.distanceTo(shin.at), b = shin.at.distanceTo(foot.at), len = clamp(d.length(), 2, (a + b) * 0.995);
      d.normalize();
      const c = (a * a - b * b + len * len) / (2 * len), h = Math.sqrt(Math.max(0, a * a - c * c)), pole = V(side * 0.42, 0, 1);
      pole.addScaledVector(d, -pole.dot(d)).normalize();
      const knee = from.clone().addScaledVector(d, c).addScaledVector(pole, h), ankle = from.clone().addScaledVector(d, len), was = V(0, 0, 1);
      this.lay(thigh, from, knee, pole, was);
      this.lay(shin, knee, ankle, pole, was);
      foot.p.copy(ankle);
      foot.q.copy(turned(f.pitch, side * 14, 0));
    }
  }

  /** Wings, tails, robes, chains. */
  private swing(dt: number, o: Stance, m: { cr: number[]; twist: number; br2: number; calm: number }): void {
    const { by, k } = this, cl = this.clock, v = (c: Channel, i = 0) => this.P[AT[c] + i], sw = (late: number, much: number) => Math.sin(cl * 1.55 - late) * much;
    if (by.wingL0) for (let i = 0; i < 4; i++) {
      const w = this.wings[i].to([v("W") + m.br2 * 0.05, v("W", 1)], dt), beat = o.flap * Math.sin(cl * 10 - i * 0.35);
      for (const s of ["L", "R"]) {
        const side = s === "L" ? 1 : -1;
        this.hang(`wing${s}${i}`, turned(0, -side * (w[1] * 34 + beat * 20), side * (w[0] * (46 - i * 4) + sw(i * 0.5, 2.4) + beat * 34)));
        this.dangle(`wing${s}${i}`, dt, { hz: 3.4 - i * 0.3, z: 0.4, max: 20 });
      }
    }
    if (k.floats) {
      this.hang("tail", turned(v("T") + sw(0, 4), v("T", 1) + sw(0.5, 6), sw(1, 3)));
      this.dangle("tail", dt, { hz: 1.15, z: 0.34, g: 6, max: 58 });
      this.hang("tail2", turned(v("T", 2) + sw(1, 7), sw(1.4, 12), sw(1.8, 6)));
      this.dangle("tail2", dt, { hz: 0.95, z: 0.26, g: 4, max: 64 });
      this.hang("drape", turned(sw(0.6, 3) - m.cr[0] * 0.4, 0, sw(1.2, 2.4) - m.cr[2] * 0.4));
      this.dangle("drape", dt, { hz: 1.25, z: 0.3, g: 14, max: 40 });
      this.spun += dt * (24 + o.glow * 110);
      this.hang("orbitA", turned(0, this.spun, 0), V(0, sw(0, 0.35), 0));
      this.hang("orbitB", turned(0, -this.spun * 1.3, 0), V(0, sw(1.4, 0.4), 0));
    } else if (by.tail1) {
      this.hang("tail1", turned(v("T") + sw(0, 3), v("T", 1) + sw(0.4, 7) - m.twist * 1.6, 0));
      this.dangle("tail1", dt, { hz: 2.1, z: 0.42, max: 40 });
      this.hang("tail2", turned(v("T") * 0.7 + sw(0.8, 4), v("T", 1) * 0.8 + sw(1.1, 11), 0));
      this.dangle("tail2", dt, { hz: 1.7, z: 0.32, max: 52 });
      this.hang("tail3", turned(v("T", 2) + sw(1.6, 5), v("T", 1) * 0.8 + sw(1.9, 15), 0));
      this.dangle("tail3", dt, { hz: 1.4, z: 0.24, max: 62 });
    }
    for (const s of ["chnL", "chnR"]) if (by[s]) { this.hang(s); by[s].q.identity(); this.dangle(s, dt, { hz: 1.5, z: 0.13, g: 6, max: 85 }); }
  }

  /** The crown keeps a place of its own in the air and catches the head up. */
  private crown(dt: number, o: Stance, yq: THREE.Quaternion, back: THREE.Quaternion, jolt: number): void {
    const head = this.crowns[0].over!, hq = new THREE.Quaternion().slerp(head.q, 0.45), { position } = this.root, out = o.glow * 1.15 + Math.max(0, jolt) * 0.02;
    this.crowns.forEach((n, i) => {
      const t = (i - 3) * 0.33, goal = n.at.clone().sub(head.at).applyQuaternion(hq).add(head.p).applyQuaternion(yq).add(position).toArray(), s = this.halo[i];
      if (this.fresh || Math.hypot(s.x[0] - goal[0], s.x[1] - goal[1], s.x[2] - goal[2]) > 9) s.x.set(goal), s.v.fill(0);
      s.to(goal, dt * Math.max(1, this.k.crownHz));
      goal.forEach((q, j) => (s.x[j] = q + clamp(s.x[j] - q, -2.2, 2.2)));
      n.p.set(s.x[0], s.x[1], s.x[2]).sub(position).applyQuaternion(back).add(V(Math.sin(t) * out, Math.sin(this.clock * 1.4 + i * 0.9) * 0.32 + Math.cos(t) * out, 0));
      n.q.copy(hq).multiply(turned(0, Math.sin(this.clock * 1.55 - i) * 16, -t * o.glow * 14));
      n.mesh.visible = SHED.indexOf(i) >= 7 - o.crowns;
    });
  }

  /** Put every piece where it is to be seen; at 1 they have all gone in to a point in its chest. */
  private gather(much: number, trunk: Part): void {
    const core = much > 0 ? trunk.p.clone().add(V(0, 3.2, 1).applyQuaternion(trunk.q)) : null;
    for (const n of this.parts) {
      const z = core ? smooth(clamp(much * 1.5 - (n.at.distanceTo(trunk.at) % 5) / 10, 0, 1)) : 0;
      n.mesh.position.copy(n.p);
      if (z > 0) n.mesh.position.sub(core!).applyAxisAngle(UP, z * 3.2).multiplyScalar(1 - z).add(core!);
      n.mesh.quaternion.copy(n.q);
      n.mesh.scale.setScalar(Math.max(0.001, 1 - z * 0.97));
    }
    this.root.visible = much < 0.995;
  }

  /** What its blade leaves in the air, and what it throws up where it drags along the ground. */
  private cut(dt: number, o: Stance, trunk: Part): void {
    const { root, k, lair } = this, hand = this.by.handR, [near, tip] = k.blade.map((l) => this.point.clone().multiplyScalar(l).applyQuaternion(hand.q).add(hand.p).applyQuaternion(root.quaternion).add(root.position)), track = this.clips[this.name]?.R;
    let i = track ? track.length - 1 : 0;
    while (track && i > 0 && track[i][0] > o.time - 0.03) i--;
    const next = track?.[i + 1], on = !!next && "agl".includes(next[2]) && next[0] > 0.3;
    this.trail.feed(dt, near, tip, on && this.get("Z") < 0.1 && !this.fresh, this.where(trunk.name, 0, 3, 0));
    if (this.scrape && o.y < 0.5 && tip.distanceTo(this.lastTip ?? tip) > dt * 9 && Math.random() < dt * 34) {
      lair.debris.burst(tip.x, 0.35, tip.z, 2, 7, Math.random() < 0.5 ? "dust" : k.chip, 0.6, 0.9);
      if (Math.random() < dt * 5) lair.sound("scrape", tip.x, tip.z, 0.5);
    }
    this.lastTip = tip;
  }

  // ---- the end ----

  /** Come apart: the lich drifts away, the others fall in a heap. */
  shatter(): void {
    const { drifts } = this.k, some = () => Math.random() - 0.5;
    this.bits = this.parts.filter((n) => n.mesh.visible).map((n) => {
      const { center, radius } = n.shape.boundingSphere!, c = center.clone().applyQuaternion(n.q).add(n.p), out = V(c.x, 0, c.z).multiplyScalar(0.35 + Math.random() * 0.5);
      return {
        part: n, r: Math.min(3.2, radius * 0.55), c, off: center, v: drifts ? out.multiplyScalar(0.22).setY(1.4 + Math.random() * 2.2) : out.setY(2 + Math.random() * 5), spin: V(some(), some(), some()).multiplyScalar(drifts ? 1.4 : 3.4),
        wait: drifts ? 0 : 0.02 + (1 - n.at.y / 22) * 0.18 + Math.random() * 0.16, free: drifts ? 0.2 + Math.random() * 0.5 : 0,
      };
    });
    this.trail.clear();
  }
  /** `t` is how long ago it came apart; after a while what is left sinks into the ground. */
  crumble(dt: number, t: number): void {
    const { root, lair } = this, sunk = Math.max(0, t - 2.4) * 3.4;
    for (const b of this.bits ?? []) {
      const { part } = b;
      if ((b.wait -= dt) <= 0) {
        if ((b.free -= dt) <= 0) b.v.y -= 34 * dt;
        b.c.addScaledVector(b.v, dt);
        part.q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(b.spin.x * dt, b.spin.y * dt, b.spin.z * dt)));
        if (b.c.y + root.position.y < b.r && b.v.y < 0) {
          if (b.v.y < -9) {
            const w = b.c.clone().applyQuaternion(root.quaternion).add(root.position);
            lair.debris.burst(w.x, 0.4, w.z, 6, 9, "dust", 2, 1.3);
            lair.shake(0.35);
            lair.sound(b.r > 1.4 ? "rubble" : "pebble", w.x, w.z, Math.min(1, 0.35 + b.r * 0.25));
          }
          b.c.y = b.r - root.position.y;
          b.v.set(b.v.x * 0.4, b.v.y < -6 ? -b.v.y * 0.22 : 0, b.v.z * 0.4);
          b.spin.multiplyScalar(0.3);
        }
      }
      part.p.copy(b.c).sub(b.off.clone().applyQuaternion(part.q));
      part.mesh.position.set(part.p.x, part.p.y - sunk, part.p.z);
      part.mesh.quaternion.copy(part.q);
    }
  }
  /** How much room it takes up now, from its own middle. */
  extent(): { high: number; wide: number } {
    let high = 0, wide = 0;
    for (const n of this.parts) {
      const ball = n.shape.boundingSphere;
      if (!ball || !n.mesh.visible) continue;
      const c = ball.center.clone().applyQuaternion(n.q).add(n.p);
      high = Math.max(high, c.y + ball.radius * 0.7);
      wide = Math.max(wide, Math.hypot(c.x, c.z) + ball.radius * 0.6);
    }
    return { high, wide: wide * 1.8 };
  }
  hide(): void {
    this.root.visible = false;
    Object.assign(this, { bits: null, fresh: true, src: null, name: "" });
    this.trail.clear();
  }
}
