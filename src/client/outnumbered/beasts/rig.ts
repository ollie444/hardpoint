// A body for creatures of any shape: any number of legs, or none, wheels, wings, chains and pieces that hang in the air.
// Its poses come from the clips in its Kind; everything loose, planted or watching is worked out here as it goes.

import * as THREE from "three";
import { hex, type RGB } from "../../pixel3d/models";
import type { Lair } from "../boss";
import { aimed, clamp, smooth, Spring, Trail, turned, wrap } from "../colossus";
import type { Kind as Grit } from "../effects";
import { finish, forged, forgedShade, forgedStuff, type Finish, type PackId, type Piece } from "../forged";
import { FLAME, SPARK } from "../gl";
import type { Beat, Bounce, Clip, Ease, Kind, Leg, Loose } from "./kinds";

const RAD = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, 1);
export const between = (a: number, b: number) => a + Math.random() * (b - a);
const EASE: Record<Ease, (u: number) => number> = {
  s: smooth,
  l: (u) => u,
  a: (u) => u * u * u * (0.25 + 0.75 * u),
  g: (u) => u * u,
  o: (u) => 1 - (1 - u) ** 3,
  h: (u) => 0.86 * (1 - (1 - Math.min(1, u / 0.5)) ** 3) + 0.14 * u,
  b: (u) => 1 + 2.9 * (u - 1) ** 3 + 1.9 * (u - 1) ** 2,
};
/** At a blow the pose sticks for a moment, still creeping, and then catches the clock up. */
const stuck = (t: number, stops: Clip["stops"]) => {
  for (const [at, hold] of stops ?? []) if (t > at && t < at + hold * 3.2) return t < at + hold ? at + (t - at) * 0.07 : at + hold * 0.07 + ((t - at - hold) / (hold * 2.2)) * (hold * 3.13);
  return t;
};
/** The order in which a crown is lost. */
export const SHED = [3, 0, 6, 1, 5, 2, 4];

interface Part extends Piece {
  mesh: THREE.Mesh;
  q: THREE.Quaternion;
  p: THREE.Vector3;
  up: Part | null;
  dep: number;
  spun?: number;
  roll?: number;
  str?: number;
}
interface Limb extends Leg {
  i: number;
  u: Part;
  lo: Part;
  f?: Part;
  end: THREE.Vector3;
  a: number;
  b: number;
  pole: THREE.Vector3;
  rest: THREE.Vector3;
  sx: number;
  p: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  loc: THREE.Vector3;
  t: number;
  dur: number;
  y: number;
  lift: number;
  pitch: number;
  air: boolean;
  far: number;
}
interface Adrift {
  n: Part;
  o: Loose;
  i: number;
  s: Spring;
  ph: number;
}
interface Bit {
  n: Part;
  r: number;
  c: THREE.Vector3;
  off: THREE.Vector3;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  wait: number;
  free: number;
}
/** Where a channel's numbers start, how many there are, and its keys. */
type Track = [number, number, [number, number[], Ease?][]];
/** How things stand this frame. */
export interface Stance {
  at: THREE.Vector2;
  y: number;
  yaw: number;
  time: number;
  prey: { x: number; z: number } | null;
  rage: number;
  glow: number;
  crowns: number;
  steer: boolean;
  spin: number;
}

export class Beast {
  readonly S: number;
  readonly root = new THREE.Group();
  readonly look: Finish = finish();
  readonly nodes: Part[];
  bits: Bit[] | null = null;
  clock = 0;
  glow = 0;
  hitAt = -9;
  /** Pieces of its crown still on. */
  left = 7;
  private by: Record<string, Part>;
  private ch: Record<string, [number, number]> = {};
  private n = 0;
  private guard: Float32Array;
  private clips: Record<string, Track[]> = {};
  private P: Float32Array;
  private raw: Float32Array;
  private off: Float32Array;
  private offv: Float32Array;
  private old: Float32Array;
  private src: unknown = null;
  private name = "";
  private half = 0.1;
  private fresh = true;
  private swap = false;
  private last = -1;
  private breath = 0;
  private rolled = 0;
  /** It was moved, and did not walk. */
  private tele = false;
  private at = new THREE.Vector2();
  private vel = new THREE.Vector2();
  private soft: Record<string, { p: THREE.Vector3 | null; v: THREE.Vector3 }> = {};
  private yaw: Spring;
  private gaze: Spring;
  private turn: Spring;
  private jolt = new Spring(7.5, 0.16, 3);
  private flinch = new Spring(3.4, 0.34, 3);
  private sink = new Spring(2.8, 0.42);
  private lean = new Spring(1.4, 0.55, 2);
  private hips = new Spring(2, 0.75, 3);
  private calm = new Spring(1.8, 1);
  private gait = new Spring(2.4, 1);
  private looseBy: Map<Part, Adrift>;
  private legs: Limb[];
  private legOf = new Map<Part, [Limb, 0 | 1 | 2]>();
  private tr: { n: Part; a: THREE.Vector3; b: THREE.Vector3 } | null = null;
  private trail: Trail;

  constructor(
    private readonly lair: Lair,
    readonly id: PackId,
    readonly k: Kind,
  ) {
    const { stage } = lair;
    this.S = k.tall / 20;
    this.root.visible = false;
    const lit = forgedStuff(stage, this.look);
    const depth = forgedShade();
    this.nodes = forged(id)!.body.map((n): Part => {
      const mesh = new THREE.Mesh(n.shape, lit);
      mesh.frustumCulled = false;
      this.root.add(mesh);
      stage.casters.push({ mesh, lit, depth });
      return { ...n, mesh, q: new THREE.Quaternion(), p: n.at.clone(), up: null, dep: 0 };
    });
    for (const n of this.nodes) {
      n.up = n.parent >= 0 ? this.nodes[n.parent] : null;
      n.dep = n.up ? n.up.dep + 1 : 0;
    }
    this.by = Object.fromEntries(this.nodes.map((n) => [n.name, n]));
    stage.scene.add(this.root);
    // channels: every part any clip touches
    const add = (c: string) => {
      if (!(c in this.ch)) {
        const w = c === "Y" || c === "J" || c === "G" ? 1 : 3;
        this.ch[c] = [this.n, w];
        this.n += w;
      }
    };
    ["at", "Y", "J", "G"].forEach(add);
    for (const m of Object.values(k.clips))
      for (const q of m.keys)
        for (const c in q[2]) {
          const w = c.replace(/^[+*@]/, "");
          if (w.length > 2 && !this.by[w] && !(c[0] === "@")) throw Error(id + " has no part " + c);
          add(c);
        }
    for (const c in k.guard ?? {}) add(c);
    for (const c of k.hide ?? []) add("*" + c);
    this.guard = new Float32Array(this.n);
    for (const c in this.ch) {
      const [o, w] = this.ch[c];
      const g = k.guard?.[c] ?? (c[0] === "*" ? (k.hide?.includes(c.slice(1)) ? 0.001 : 1) : 0);
      for (let i = 0; i < w; i++) this.guard[o + i] = Array.isArray(g) ? g[i] : g;
    }
    for (const m in k.clips) this.clips[m] = this.cook(k.clips[m]);
    [this.P, this.raw, this.off, this.offv, this.old] = Array.from({ length: 5 }, () => new Float32Array(this.n));
    const s = k.quick ?? 1;
    this.yaw = new Spring(1.6 * s, 0.9);
    this.gaze = new Spring(1.8 * s, 0.62, 2);
    this.turn = new Spring(0.9 * s, 0.8);
    const loose = Object.entries(k.loose ?? {}).map(([n, o], i): Adrift => ({
      ph: 0,
      n: this.by[n],
      o: Array.isArray(o) ? { hz: o[0], bob: o[1] } : o,
      i,
      s: new Spring((Array.isArray(o) ? o[0] : o.hz) ?? 2.5, 0.36, 3),
    }));
    this.looseBy = new Map(loose.map((l) => [l.n, l]));
    this.legs = (k.legs ?? []).map((l, i): Limb => {
      const u = this.by[l.n + "u"];
      const lo = this.by[l.n + "l"];
      const f = this.by[l.n + "f"] as Part | undefined;
      const e = (f ? f.at : lo.tip).clone();
      const d = e.clone().sub(u.at);
      const kn = lo.at.clone().sub(u.at);
      const dn = d.clone().normalize();
      kn.addScaledVector(dn, -kn.dot(dn));
      kn.lengthSq() < 1e-3 && kn.set(0, 0, l.back ? -1 : 1);
      return {
        ...l,
        i,
        u,
        lo,
        f,
        end: e,
        a: u.at.distanceTo(lo.at),
        b: lo.at.distanceTo(e),
        pole: kn.normalize(),
        rest: new THREE.Vector3(e.x, 0, e.z),
        sx: Math.sign(e.x),
        p: new THREE.Vector3(),
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        loc: new THREE.Vector3(),
        t: -1,
        dur: 0.3,
        y: 0,
        lift: 0,
        pitch: 0,
        air: false,
        far: 0,
      };
    });
    for (const l of this.legs) {
      this.legOf.set(l.u, [l, 0]);
      this.legOf.set(l.lo, [l, 1]);
      l.f && this.legOf.set(l.f, [l, 2]);
    }
    if (k.trail) {
      const b = this.by[k.trail.n];
      this.tr = { n: b, a: new THREE.Vector3(...k.trail.a).sub(b.at), b: new THREE.Vector3(...k.trail.b).sub(b.at) };
    }
    this.trail = new Trail(stage, k.trail?.c ?? ["#fffbe8", k.hue, k.hue2 ?? k.hue]);
  }
  private cook(clip: Clip): Track[] {
    const tr: Track[] = [];
    const { ch, guard, k } = this;
    for (const c in ch) {
      const [o, w] = ch[c];
      const g = Array.from(guard.subarray(o, o + w));
      const q: Track[2] = [[0, g]];
      const nm = c.replace(/^[+*@]/, "");
      const n = this.by[nm] as Part | undefined;
      const lead = (c === "at" || c === "Y" ? -0.07 : c[0] === "@" ? -0.1 : n ? -0.05 + 0.028 * Math.min(5, n.dep) : 0) * (k.mass ?? 1);
      for (const [t, e, p] of clip.keys)
        if (c in p) {
          let v = p[c];
          v = v === null || (v === 0 && w > 1) ? g : Array.isArray(v) ? v : Array(w).fill(v);
          if (v.length !== w) throw Error(c + " needs " + w);
          q.push([Math.max(q[q.length - 1][0] + 0.001, t + lead), v, e]);
        }
      if (!clip.stay && q.length > 1 && q[q.length - 1][0] < clip.T - 0.02) q.push([clip.T, c === "Y" ? [Math.round(q[q.length - 1][1][0] / 360) * 360] : g, "s"]);
      q.length > 1 && tr.push([o, w, q]);
    }
    return tr;
  }
  private sample(tr: Track[] | undefined, t: number, out: Float32Array): void {
    out.set(this.guard);
    for (const [o, w, q] of tr ?? []) {
      let i = q.length - 1;
      while (i > 0 && q[i][0] > t) i--;
      const A = q[i];
      const B = q[i + 1];
      if (!B) for (let j = 0; j < w; j++) out[o + j] = A[1][j];
      else {
        const u = EASE[B[2]!]((t - A[0]) / (B[0] - A[0]));
        for (let j = 0; j < w; j++) out[o + j] = A[1][j] + (B[1][j] - A[1][j]) * u;
      }
    }
  }
  v(c: string, i = 0): number {
    const q = this.ch[c] as [number, number] | undefined;
    return q ? this.P[q[0] + i] : c[0] === "*" ? 1 : 0;
  }
  play(src: unknown, name: string, half: number): void {
    if (src === this.src && name === this.name) return;
    Object.assign(this, { src, name, half, swap: true, last: -1 });
  }
  tick(dt: number, o: Stance): void {
    const { P, raw, off, offv, old, n } = this;
    const clip = this.k.clips[this.name] as Clip | undefined;
    const t = o.time;
    this.clock += dt;
    this.sample(this.clips[this.name], clip ? stuck(t, clip.stops) : 0, raw);
    if (this.fresh) {
      off.fill(0);
      offv.fill(0);
      this.swap = false;
    }
    if (this.swap) {
      this.swap = false;
      for (let i = 0; i < n; i++) {
        off[i] = P[i] - raw[i];
        offv[i] = clamp(dt > 0 ? (P[i] - old[i]) / dt : 0, -400, 400) * 0.35;
      }
      const y = this.ch.Y[0];
      off[y] = wrap(off[y] * RAD) / RAD;
      for (const c in this.ch) {
        const [o, w] = this.ch[c];
        if (w === 3 && c !== "at" && !"+*@".includes(c[0])) for (let j = o; j < o + 3; j++) if (Math.abs(off[j]) > 300) off[j] -= 360 * Math.round(off[j] / 360);
      }
    }
    old.set(P);
    const y = 1.3862 / this.half;
    const e = Math.exp(-y * dt);
    for (let i = 0; i < n; i++) {
      const j = offv[i] + off[i] * y;
      off[i] = e * (off[i] + j * dt);
      offv[i] = e * (offv[i] - j * y * dt);
      P[i] = raw[i] + off[i];
    }
    if (clip) {
      for (const v of clip.ev ?? []) v[0] > this.last && v[0] <= t && this.event(v);
      for (const [a, , m] of clip.stops ?? []) a > this.last && a <= t && this.bang(m ?? 1);
      this.last = t;
    }
    this.solve(dt, o);
    this.fresh = false;
  }
  private bang(a: number): void {
    this.jolt.kick(220 * a, between(-55, 55) * a, -22 * a * this.S);
  }
  wince(a: number): void {
    this.flinch.kick(between(-52, -30) * a, between(-34, 34) * a, between(-26, 26) * a);
  }
  private event(beat: Beat): void {
    const { lair: l, S } = this;
    const X = (n?: string) => (n === "tip" && this.tr ? this.tip()! : n === "foot" || !n ? this.root.position.clone() : this.where(n));
    if (beat[1] === "say") {
      const [, , a, b] = beat;
      const h = X(this.by.head ? "head" : "body");
      l.sound(a, h.x, h.z, b ?? 1);
    } else if (beat[1] === "snd") {
      const [, , a, b] = beat;
      const h = X("body");
      l.sound(a, h.x, h.z, b ?? 1);
    } else if (beat[1] === "glint") {
      const w = X(beat[2] ?? "tip");
      l.cards.add(SPARK, w.x, w.y, w.z, 0, 1, 0, 1.6 + 2 * S, 0.24, { tint: this.tint, grow: -0.5 });
      l.sound("tell", w.x, w.z, 0.7);
    } else if (beat[1] === "dust") {
      const [, , a, b, c] = beat;
      const w = X(a);
      l.debris.burst(w.x, 0.3, w.z, b ?? 14, c ?? 11, "dust", 1 + 2 * S, 1 + 0.6 * S);
    } else if (beat[1] === "chips") {
      const [, , a, b, c, d] = beat;
      const w = X(a);
      l.debris.burst(w.x, Math.max(0.4, w.y), w.z, b ?? 10, c ?? 12, (d as Grit | undefined) ?? this.k.chip ?? "rubble", 0.6 + 0.6 * S, 0.8 + 0.5 * S);
    } else if (beat[1] === "puff") {
      const [, , a, b, c, d] = beat;
      const w = X(a);
      l.cards.burst(FLAME, w.x, w.y, w.z, b ?? 14, c ?? 10, ((d as number | undefined) ?? 1) * (0.6 + S), 0.55, { grow: 0.8, drag: 3, fall: -4, tint: this.tint }, 0.5 + S);
    } else if (beat[1] === "shake") l.shake(beat[2]);
  }
  private get tint(): RGB {
    return (this.k.tint ??= hex(this.k.hue));
  }
  /** Where a place on one of its parts is on the field. */
  where(name: string, x = 0, y = 0, z = 0): THREE.Vector3 {
    const n = this.by[name];
    return new THREE.Vector3(x, y, z).applyQuaternion(n.q).add(n.p).applyQuaternion(this.root.quaternion).add(this.root.position);
  }
  private tip(): THREE.Vector3 | null {
    if (!this.tr) return null;
    const { n, b } = this.tr;
    return this.where(n.name, b.x, b.y, b.z);
  }
  /** It hangs or bends: its far end is on a spring, and it turns to follow. */
  private bone(n: Part, dt: number, { hz = 2, z = 0.35, g = 0, max = 50 }: Bounce): void {
    const s = (this.soft[n.name] ??= { p: null, v: new THREE.Vector3() });
    const rq = this.root.quaternion;
    const o = n.p.clone().applyQuaternion(rq).add(this.root.position);
    const r = n.tip.clone().sub(n.at);
    const len = r.length();
    const goal = r.applyQuaternion(n.q).applyQuaternion(rq).add(o);
    if (!s.p || s.p.distanceTo(goal) > len * 2.6 + 4 || this.fresh) {
      s.p = goal.clone();
      s.v.set(0, 0, 0);
    }
    const w = hz * 6.283;
    const m = Math.max(1, Math.ceil(dt * 90));
    const h = dt / m;
    for (let i = 0; i < m; i++) {
      for (const a of ["x", "y", "z"] as const) s.v[a] = (s.v[a] + h * (w * w * (goal[a] - s.p[a]) - (a === "y" ? g * this.S : 0))) / (1 + h * 2 * z * w + h * h * w * w);
      s.p.addScaledVector(s.v, h);
    }
    const a = goal.sub(o).normalize();
    const b = s.p.clone().sub(o).normalize();
    const dq = new THREE.Quaternion().setFromUnitVectors(a, b);
    const ang = (2 * Math.acos(clamp(Math.abs(dq.w), 0, 1))) / RAD;
    if (ang > max) {
      dq.slerp(new THREE.Quaternion(), 1 - max / ang);
      b.copy(a).applyQuaternion(dq);
    }
    s.p.copy(o).addScaledVector(b, len);
    n.q.premultiply(rq.clone().invert().multiply(dq).multiply(rq));
  }
  private home(f: Limb, o: Stance, yq: THREE.Quaternion): THREE.Vector3 {
    const c = "@" + f.n;
    const h = new THREE.Vector3(f.rest.x + this.v(c, 0), 0, f.rest.z + this.v(c, 2)).applyQuaternion(yq);
    h.x += o.at.x;
    h.z += o.at.y;
    return h;
  }
  /** Feet stay where they were put until the body has gone too far from them. They go in groups. */
  private stepFeet(dt: number, o: Stance, yq: THREE.Quaternion): void {
    const { k, S, legs } = this;
    const sp = Math.hypot(this.vel.x, this.vel.y);
    const stride = k.stride ?? 3;
    const high = k.high ?? 1.4 * S + 0.4;
    const act = !!k.clips[this.name];
    const air = o.y > 0.8 || o.y < -0.8;
    let moving: boolean = sp > 1 && sp < 60 && !act;
    const fast = act && sp > 9 && sp < 90;
    moving ||= fast;
    const behind = (f: Limb) => {
      const h = this.home(f, o, yq);
      return ((h.x - f.p.x) * this.vel.x + (h.z - f.p.z) * this.vel.y) / (sp || 1);
    };
    let best: { g: number; m: number } | null = null;
    if (moving) {
      const by: Record<string, number[]> = {};
      for (const f of legs) if (f.t < 0) (by[f.g] ??= []).push(behind(f));
      for (const g in by) {
        const m = Math.max(...by[g]);
        (!best || m > best.m) && (best = { g: +g, m });
      }
    }
    for (const f of legs) {
      const c = "@" + f.n;
      const h = this.home(f, o, yq);
      const ay = this.v(c, 1);
      const gap = f.p.distanceTo(h);
      if (this.fresh || air || this.tele || gap > stride * 4 + 14) {
        const was = f.air;
        f.air = air;
        f.p.copy(h);
        f.y = f.lift = air ? ay : 0;
        f.t = -1;
        f.pitch = air ? 16 : 0;
        was && !air && this.thump(f, 1.4);
        continue;
      }
      if (f.air) {
        f.air = false;
        f.t = -1;
        f.y = 0;
        this.thump(f, 1.3);
      }
      if (f.t < 0) {
        f.y = Math.max(0, f.y - dt * 40 * S);
        f.pitch = 0;
        const d = h.clone().sub(f.p).length();
        const busy = legs.some((q) => q.g !== f.g && q.t >= 0 && q.t < (k.overlap ?? 0.75) * q.dur);
        const go = moving ? best && best.g === f.g && best.m > stride * 0.42 && behind(f) > stride * 0.12 : d > (act ? 0.35 * S + 0.15 : 0.7 * S + 0.3);
        const hurry = gap > stride * 2.5 + 3;
        if (hurry || (go && (!busy || (act && !moving)))) {
          f.t = 0;
          f.from.copy(f.p);
          f.dur = hurry ? 0.17 : (k.step ?? 0.32) * (moving ? clamp((k.pace * 0.9) / sp, 0.4, 1) : 0.72);
          f.far = d;
        }
      }
      if (f.t >= 0) {
        f.t += dt;
        const u = clamp(f.t / f.dur, 0, 1);
        const lead = moving ? stride * 0.5 : 0;
        f.to.copy(h);
        if (moving) {
          const l = Math.max(0, f.dur - f.t);
          f.to.x += this.vel.x * l + (this.vel.x / sp) * lead;
          f.to.z += this.vel.y * l + (this.vel.y / sp) * lead;
        }
        f.p.lerpVectors(f.from, f.to, smooth(u ** 0.9));
        const q = u < 0.62 ? Math.sin(((u / 0.62) * Math.PI) / 2) : 1 - ((u - 0.62) / 0.38) ** 2.2;
        f.y = q * Math.min(high, 0.3 * S + 0.2 + (f.far + lead) * 0.4);
        f.pitch = u < 0.55 ? 24 * Math.sin((u / 0.55) * Math.PI) : -14 * Math.sin(((u - 0.55) / 0.45) * Math.PI);
        if (u >= 1) {
          f.t = -1;
          f.y = 0;
          this.thump(f, moving ? 1 : 0.5);
        }
      }
      f.lift = Math.max(f.y, f.t < 0 ? ay : f.y + ay * 0.5);
    }
  }
  private thump(f: Limb, a: number): void {
    const { lair: l, S, k } = this;
    const m = (k.mass ?? 1) * S * (this.legs.length > 3 ? 0.5 : 1);
    this.sink.kick(-7 * a * m);
    this.jolt.kick(14 * a, 0, 0);
    S > 0.6 && l.shake(0.22 * a * S);
    l.debris.burst(f.p.x, 0.3, f.p.z, Math.round(2 + 6 * a * S), 5 + 5 * S, "dust", 0.6 + 1.6 * S, 0.7 + 0.6 * S);
    l.sound(k.tread ?? (S > 0.6 ? "stepRock" : "step"), f.p.x, f.p.z, (0.25 + 0.55 * S) * (0.5 + 0.5 * a) * (this.legs.length > 3 ? 0.7 : 1));
  }
  private solve(dt: number, o: Stance): void {
    const { k, by, S } = this;
    const act = !!k.clips[this.name];
    const calm = this.calm.to(act ? 0 : 1, dt)[0];
    if (this.fresh) {
      this.yaw.x[0] = o.yaw;
      this.yaw.v[0] = 0;
      this.at.copy(o.at);
      this.vel.set(0, 0);
      this.gaze.x.fill(0);
      this.gaze.v.fill(0);
    }
    this.yaw.x[0] = o.yaw + wrap(this.yaw.x[0] - o.yaw);
    act && o.steer ? (this.yaw.x[0] = o.yaw) : this.yaw.to(o.yaw, dt);
    const heading = this.yaw.x[0] + this.v("Y") * RAD;
    const yq = new THREE.Quaternion().setFromAxisAngle(UP, heading);
    this.tele = false;
    if (dt > 0) {
      let vx = (o.at.x - this.at.x) / dt;
      let vz = (o.at.y - this.at.y) / dt;
      this.tele = Math.hypot(vx, vz) > 90;
      Math.hypot(vx, vz) > 90 && (vx = vz = 0);
      const m = 1 - Math.exp(-dt * 14);
      this.vel.x += (vx - this.vel.x) * m;
      this.vel.y += (vz - this.vel.y) * m;
    }
    this.at.copy(o.at);
    const { x: vx, y: vz } = this.vel;
    const sp = Math.hypot(vx, vz);
    const fwd = vx * Math.sin(heading) + vz * Math.cos(heading);
    const side = vx * Math.cos(heading) - vz * Math.sin(heading);
    const gait = this.gait.to(clamp(sp / 5, 0, 1) * (act ? 0 : 1), dt)[0];
    const cl = this.clock;
    this.breath += dt * (k.breath ?? 1.4) * (1 + o.rage * 0.8);
    const br = Math.sin(this.breath);
    const br2 = Math.sin(this.breath - 0.7);
    const drift = Math.sin(cl * 0.47 + this.S * 9) + 0.5 * Math.sin(cl * 0.83 + 1);
    const hover = k.floats ? (Math.sin(cl * 1.25) + 1) * 0.5 * k.floats : 0;
    this.root.position.set(o.at.x, o.y + hover, o.at.y);
    this.root.quaternion.copy(yq);
    this.stepFeet(dt, o, yq);
    const jo = this.jolt.to(0, dt);
    const fl = this.flinch.to(0, dt);
    const sk = this.sink.to(0, dt)[0];
    const ln = this.lean.to([clamp(fwd, -14, 14), clamp(side, -14, 14)], dt);
    const rel = o.prey ? wrap(Math.atan2(o.prey.x - o.at.x, o.prey.z - o.at.y) - heading) / RAD : 0;
    const far = o.prey ? Math.hypot(o.prey.x - o.at.x, o.prey.z - o.at.y) : 20;
    const ey = act ? 0.3 : 1;
    const gz = this.gaze.to([clamp(rel, -60, 60) * ey, clamp((22 - far) * 1.1, -8, 18) * ey], dt);
    const turn = this.turn.to(clamp(rel, -50, 50) * (act ? 0 : 1), dt)[0];
    const iq = yq.clone().invert();
    let shift = [0, 0, 0];
    if (this.legs.length) {
      let roll = 0;
      let tw = 0;
      for (const f of this.legs) {
        f.loc.copy(f.p);
        f.loc.x -= o.at.x;
        f.loc.z -= o.at.y;
        f.loc.applyQuaternion(iq);
        roll += f.sx * f.y;
        tw += f.sx * (f.loc.z - f.rest.z);
      }
      const n = this.legs.length / 2;
      shift = [-roll / n / (S + 0.2), clamp(tw / n / (S + 0.2), -12, 12), roll / n / (S + 0.2)];
    }
    const hp = this.hips.to(shift, dt);
    const two = this.legs.length === 2;
    const rk = k.rock ?? 1;
    const bob = new THREE.Vector3(hp[0] * 0.45 * S * rk * (two ? 1 : 0.35) + drift * 0.18 * S * calm, sk + jo[2] * 0.05 + br2 * (k.puff ?? 0.12) * S * calm - gait * 0.12 * S, fl[0] * 0.02 * S).add(
      new THREE.Vector3(this.v("at"), this.v("at", 1), this.v("at", 2)),
    );
    const rot = [
      (k.rolls?.includes(this.name) ? (this.rolled = this.rolled + o.spin * dt) : (this.rolled = (wrap(this.rolled * RAD) / RAD) * Math.exp(-dt * 9))) +
        br * (k.floats ? 2 : 1) * calm +
        ln[0] * (k.lean ?? 0.5) * (act ? 0.35 : 1) +
        jo[0] * 0.18 +
        fl[0] * 0.7,
      (two ? -hp[1] * 1.6 * rk : hp[1] * 0.5) + turn * 0.18 + gz[0] * 0.06 + jo[1] * 0.1 + fl[1] * 0.7,
      hp[2] * (two ? 3.6 : 1.6) * rk - drift * 1.1 * calm - ln[1] * (k.lean ?? 0.5) + fl[2] * 0.7,
    ];
    for (const n of this.nodes) {
      const c = n.name;
      const leg = this.legOf.get(n);
      if (leg && leg[1] === 1) continue;
      n.p.copy(n.at);
      if (n.up) n.p.sub(n.up.at).applyQuaternion(n.up.q).add(n.up.p);
      n.q.copy(n.up ? n.up.q : new THREE.Quaternion());
      if (leg) {
        const [f] = leg;
        if (leg[1] === 0) this.reach(f, n);
        else {
          const lp = f.lo;
          const ankle = new THREE.Vector3().copy(f.end).sub(lp.at).applyQuaternion(lp.q).add(lp.p);
          n.p.copy(ankle);
          n.q.copy(turned(f.pitch * (k.pitch ?? 1) + this.v(c, 0), this.v(c, 1), this.v(c, 2)));
        }
        continue;
      }
      const r: [number, number, number] = [this.v(c, 0), this.v(c, 1), this.v(c, 2)];
      const s = k.sway?.[c];
      const g = k.look?.[c];
      const w = k.spin?.[c];
      if (!n.up && !k.still?.includes(c)) {
        n.p.add(bob);
        r[0] += rot[0];
        r[1] += rot[1];
        r[2] += rot[2];
      }
      if (s) {
        const a = Math.sin(cl * s[3] * (1 + (s[5] ?? 0) * o.glow) - (s[4] ?? 0));
        r[0] += s[0] * a;
        r[1] += s[1] * a;
        r[2] += s[2] * a;
      }
      if (g) {
        r[0] += gz[1] * g[1] - rot[0] * 0.6 * g[1] - br2 * 1.2 * calm - jo[0] * 0.12;
        r[1] += gz[0] * g[0] + (two ? hp[1] * g[0] : 0);
        r[2] -= rot[2] * 0.5 * g[0];
      }
      if (two && k.swing?.[c]) r[0] += hp[1] * k.swing[c] * gait;
      if (k.jaw?.[c]) {
        const j = k.jaw[c];
        const a = this.v("J") + (br2 > 0 ? br2 * 0.1 * calm : 0) + (this.v("J") > 0.6 ? Math.sin(cl * 47) * 0.06 : 0);
        r[0] += j[0] * a;
        r[1] += (j[1] ?? 0) * a;
        r[2] += (j[2] ?? 0) * a;
      }
      if ("+" + c in this.ch) n.p.add(new THREE.Vector3(this.v("+" + c), this.v("+" + c, 1), this.v("+" + c, 2)).applyQuaternion(n.q));
      n.q.multiply(turned(...r));
      if (w) {
        const a = (n.spun = ((n.spun ?? 0) + dt * w[3] * (1 + (w[4] ?? 0) * o.glow) * (k.spinBoost ? 1 + this.v("G") * k.spinBoost : 1)) % 360);
        n.q.multiply(turned(w[0] * a, w[1] * a, w[2] * a));
      }
      const wh = k.wheels?.[c];
      if (wh) {
        n.roll = ((n.roll ?? 0) + ((fwd + (wh[1] ?? 0) * (this.yaw.v[0] ?? 0)) * dt) / wh[0] / RAD) % 360;
        n.q.multiply(turned(n.roll, 0, 0));
      }
      const lo = this.looseBy.get(n);
      if (lo) this.float(lo, dt, yq, o);
      const so = k.soft?.[c];
      so && this.bone(n, dt, so);
    }
    for (const c in k.ties ?? {}) {
      const [a, ao, b, bo] = k.ties![c];
      const n = by[c];
      const pt = (m: string, o: [number, number, number]) => new THREE.Vector3(...o).applyQuaternion(by[m].q).add(by[m].p);
      const p = pt(a, ao);
      const q = pt(b, bo);
      const d = q.clone().sub(p);
      const L = n.tip.distanceTo(n.at);
      n.p.copy(p);
      n.q.copy(aimed(d, AHEAD)).multiply(aimed(n.tip.clone().sub(n.at), AHEAD).invert());
      n.str = d.length() / L;
    }
    for (const n of this.nodes) {
      n.mesh.position.copy(n.p);
      n.mesh.quaternion.copy(n.q);
      const q = this.ch["*" + n.name] as [number, number] | undefined;
      q
        ? n.mesh.scale.set(Math.max(0.001, this.P[q[0]]), Math.max(0.001, this.P[q[0] + 1]) * (n.str ?? 1), Math.max(0.001, this.P[q[0] + 2]))
        : n.str
          ? n.mesh.scale.set(1, n.str, 1)
          : n.mesh.scale.setScalar(1);
      n.mesh.visible = !(q && this.P[q[0]] < 0.02) && !(k.crowns && n.name.startsWith("crown") && SHED.indexOf(+n.name[5]) >= 7 - o.crowns);
    }
    this.root.visible = true;
    if (this.tr && dt >= 0) {
      const { n, a } = this.tr;
      const q = this.clips[this.name] as Track[] | undefined;
      const t = o.time;
      let cut = false;
      if (q && act) {
        const c = q.filter(([ofs]) => ofs === this.ch[n.name]?.[0] || ofs === this.ch[n.up?.name ?? ""]?.[0] || ofs === this.ch.Y[0]);
        cut = c.some(([, , ks]) => {
          let i = ks.length - 1;
          while (i > 0 && ks[i][0] > t - 0.03) i--;
          return !!ks[i + 1] && "agl".includes(ks[i + 1][2]!) && ks[i + 1][0] > 0.3;
        });
      }
      this.trail.feed(dt, this.where(n.name, a.x, a.y, a.z), this.tip()!, cut && !this.fresh, this.where("body"));
    }
  }
  /** Bend a leg to its foot. */
  private reach(f: Limb, n: Part): void {
    const bq = n.up!.q;
    const lift = f.lift;
    const to = new THREE.Vector3(f.loc.x, f.end.y + lift - this.root.position.y * (Math.abs(this.root.position.y) > 0.8 || this.k.floats ? 0 : 1), f.loc.z);
    const d = to.clone().sub(n.p);
    const L = d.length();
    const len = clamp(L, Math.abs(f.a - f.b) + 0.05, (f.a + f.b) * 0.999);
    d.normalize();
    const c = (f.a * f.a - f.b * f.b + len * len) / (2 * len);
    const h = Math.sqrt(Math.max(0, f.a * f.a - c * c));
    const pole = f.pole.clone().applyQuaternion(bq);
    pole.addScaledVector(d, -pole.dot(d)).normalize();
    const kn = n.p.clone().addScaledVector(d, c).addScaledVector(pole, h);
    const en = n.p.clone().addScaledVector(d, len);
    const lo = f.lo;
    n.q.copy(aimed(kn.clone().sub(n.p), pole)).multiply(aimed(lo.at.clone().sub(n.at), f.pole).invert());
    lo.p.copy(kn);
    lo.q.copy(aimed(en.sub(kn), pole)).multiply(aimed(f.end.clone().sub(lo.at), f.pole).invert());
  }
  private float(l: Adrift, dt: number, yq: THREE.Quaternion, o: Stance): void {
    const { n, o: p, i, s } = l;
    const cl = this.clock;
    const g = n.p.clone();
    const bob = (p.bob ?? 0.3) * Math.sin(cl * (p.b2 ?? 1.4) + i * 0.9);
    const out = (p.out ?? 0) * o.glow;
    if (p.orbit) {
      l.ph += dt * p.orbit * (1 + o.glow);
      const a = l.ph + i * (p.gap ?? 0);
      const c = n.up!.p;
      const r = p.r ?? 1;
      p.up ? g.set(c.x + Math.sin(a) * r, g.y + Math.cos(a) * r * 0.9, g.z) : g.set(c.x + Math.sin(a) * r, g.y, c.z + Math.cos(a) * r);
    } else if (out) {
      const v = g.clone().sub(n.up!.p).normalize();
      g.addScaledVector(v, out);
    }
    g.y += bob;
    g.applyQuaternion(yq).add(this.root.position);
    if (this.fresh || Math.hypot(s.x[0] - g.x, s.x[1] - g.y, s.x[2] - g.z) > 9 * this.S + 3) {
      s.x.set([g.x, g.y, g.z]);
      s.v.fill(0);
    }
    s.to([g.x, g.y, g.z], dt);
    const m = (p.lag ?? 2.2) * this.S + 0.3;
    [g.x, g.y, g.z].forEach((q, j) => (s.x[j] = q + clamp(s.x[j] - q, -m, m)));
    n.p.set(s.x[0], s.x[1], s.x[2]).sub(this.root.position).applyQuaternion(yq.clone().invert());
    p.face && n.q.multiply(turned(0, (cl * p.face * 57) % 360, 0));
  }
  /** It comes to pieces, and they fall. */
  shatter(): void {
    const S = this.S;
    const drift = this.k.fall === "drift";
    this.bits = this.nodes
      .filter((n) => n.mesh.visible)
      .map((n) => {
        const g = n.shape.boundingSphere!;
        const c = g.center.clone().applyQuaternion(n.q).add(n.p);
        const o = new THREE.Vector3(c.x, 0, c.z).multiplyScalar(0.35 + Math.random() * 0.5);
        return {
          n,
          r: Math.min(3.2 * S + 0.3, g.radius * 0.5),
          c,
          off: g.center,
          v: drift ? o.multiplyScalar(0.22).setY(1.2 + Math.random() * 2) : o.setY((2 + Math.random() * 5) * (0.5 + S * 0.5)),
          spin: new THREE.Vector3(between(-0.5, 0.5), between(-0.5, 0.5), between(-0.5, 0.5)).multiplyScalar(drift ? 1.4 : 4),
          wait: drift ? 0 : Math.random() * 0.2,
          free: drift ? 0.2 + Math.random() * 0.5 : 0,
        };
      });
    this.trail.clear();
  }
  crumble(dt: number, t: number): void {
    const { lair: l, S } = this;
    for (const b of this.bits ?? []) {
      if ((b.wait -= dt) > 0) continue;
      (b.free -= dt) > 0 || (b.v.y -= 34 * dt);
      b.c.addScaledVector(b.v, dt);
      b.n.q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(b.spin.x * dt, b.spin.y * dt, b.spin.z * dt)));
      if (b.c.y + this.root.position.y < b.r && b.v.y < 0) {
        if (b.v.y < -7) {
          const w = b.c.clone().applyQuaternion(this.root.quaternion).add(this.root.position);
          l.debris.burst(w.x, 0.4, w.z, 4, 8, "dust", 1 + S, 1);
          l.shake(0.2 * S);
          l.sound(b.r > 1.2 ? "rubble" : "pebble", w.x, w.z, Math.min(0.9, 0.3 + b.r * 0.25));
        }
        b.c.y = b.r - this.root.position.y;
        b.v.set(b.v.x * 0.4, b.v.y < -6 ? -b.v.y * 0.22 : 0, b.v.z * 0.4);
        b.spin.multiplyScalar(0.3);
      }
    }
    const sink = Math.max(0, t - 2.4) * 3.4;
    for (const b of this.bits ?? []) {
      b.n.p.copy(b.c).sub(b.off.clone().applyQuaternion(b.n.q));
      b.n.mesh.position.copy(b.n.p).setY(b.n.p.y - sink);
      b.n.mesh.quaternion.copy(b.n.q);
    }
  }
  /** How much room it takes up now, from its own middle. */
  extent(): { high: number; wide: number } {
    let high = 0;
    let wide = 0;
    for (const n of this.nodes) {
      const ball = n.shape.boundingSphere;
      if (!ball || !n.mesh.visible) continue;
      const c = ball.center.clone().applyQuaternion(n.q).add(n.p);
      high = Math.max(high, c.y + ball.radius * 0.7);
      wide = Math.max(wide, Math.hypot(c.x, c.z) + ball.radius * 0.6);
    }
    return { high: Math.min(high, this.k.tall * 1.25), wide: wide * 1.8 };
  }
  hide(): void {
    this.root.visible = false;
    Object.assign(this, { bits: null, fresh: true, src: null, name: "" });
    this.trail.clear();
  }
}
