// The beasts: four more of the great, and six lesser ones for each land. What each does is written in its Kind (kinds.ts);
// this chooses among its attacks, marks them on the ground, and does what they say when they land.

import * as THREE from "three";
import { hex, type RGB } from "../../pixel3d/models";
import type { Lair, Moved } from "../boss";
import { clamp, smooth } from "../colossus";
import type { Stain } from "../effects";
import { forged } from "../forged";
import { FLAME, SPARK } from "../gl";
import type { Hero } from "../hero";
import type { Target } from "../horde";
import { round, STAIN, Warlord, type Doing } from "../warlords";
import { BEASTS, type BeastId } from "./index";
import type { Effects, Kind, Mark, Rage } from "./kinds";
import { Beast, between, SHED } from "./rig";

const num = (v: Rage, mad: boolean): number => (Array.isArray(v) ? v[mad ? 1 : 0] : v);
const within = (x: number, z: number, most = 45): [number, number] => {
  const d = Math.hypot(x, z);
  return d > most ? [(x * most) / d, (z * most) / d] : [x, z];
};

/** Going from one place to another during a move; and leaving the ground, or going under it. */
interface Leg {
  a: number;
  b: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  yaw?: number;
  done?: boolean;
}
interface Hop {
  a: number;
  b: number;
  h?: number;
  under?: boolean;
}
interface Script {
  time: number;
  hits: Doing["hits"];
  path: Leg[];
  hop: Hop[];
}
/** Something in the air: from `x0` on (or from a part of it, `src`), `T` seconds to where it is going. */
interface Lob {
  x: number;
  z: number;
  t: number;
  T: number;
  x0?: number;
  y0?: number;
  z0?: number;
  src?: string;
  h?: number;
  size?: number;
  col?: RGB;
  lit: number;
}

export class Monster extends Warlord {
  readonly kind: Kind;
  readonly tint: RGB;
  heroes: Target[] = [];
  lobs: Lob[] = [];
  private later: { t: number; run: () => void }[] = [];
  private beast: Beast | null = null;
  private did = new Set<string>();
  constructor(
    private readonly of: BeastId,
    lair: Lair,
  ) {
    const kind = BEASTS[of];
    super(of, lair, kind.name, { girth: kind.girth, tall: kind.tall, pace: kind.pace, floats: !!kind.far }, of);
    this.kind = kind;
    this.tint = hex(kind.hue);
  }
  /** Its body, once that has arrived and is in sight. */
  get seen(): Beast | null {
    return this.beast?.root.visible ? this.beast : null;
  }
  override extent() {
    return this.seen?.extent() ?? null;
  }
  /** The lesser ones hit a fifth softer. */
  override mark(shape: "disc" | "lane" | "fan" | "ring", x: number, z: number, r: number, time: number, harm: number, land?: () => void, half = 1, yaw = 0): void {
    super.mark(shape, x, z, r, time, harm * (this.kind.far ? 1 : 0.8), land, half, yaw);
  }
  override reset(): void {
    super.reset();
    this.beast?.hide();
    this.lobs = [];
    this.later = [];
  }
  after(t: number, run: () => void): void {
    this.later.push({ t, run });
  }
  pop(x: number, z: number, r: number, y = 0.8): void {
    const { cards: c, debris: d } = this.lair;
    c.burst(FLAME, x, y, z, Math.min(34, 8 + r * 4), 4 + r * 2.6, 0.7 + r * 0.12, 0.55, { grow: 0.9, drag: 3.2, fall: -6, tint: this.tint }, r * 0.4);
    d.burst(x, 0.5, z, Math.round(4 + r * 2), 8 + r, this.kind.chip ?? "rubble", r * 0.4, 1);
  }
  override crash(x: number, z: number, r: number, s?: number): void {
    if (this.state === "coming") {
      r = this.girth * 1.5;
      s = 0.4 + this.tall / 40;
    }
    super.crash(x, z, r, s);
  }
  ground(kind: Mark, x: number, z: number, r: number): void {
    const { lair: l } = this;
    if (kind === "spikes") {
      const n = Math.round(3 + r * 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28;
        const q = Math.random() * r * 0.8;
        l.spikes.add(x + Math.sin(a) * q, z + Math.cos(a) * q, 0.7 + Math.random() * 0.5 + r * 0.12, this.kind.spike ?? [0.62, 0.42, 0.28], 0.9);
      }
      l.debris.burst(x, 0.4, z, 6, 9, "rubble", r * 0.5);
    } else if (kind === "bolt") {
      l.arcs.add({ x: x + 2, y: 26, z }, { x, y: 0, z }, 0.6, 0.5, 0.14, this.tint);
      this.pop(x, z, r);
    } else if (kind === "dust") l.debris.burst(x, 0.3, z, Math.round(6 + r * 3), 12, "dust", r * 0.6, 1.3);
    else this.pop(x, z, r);
  }
  protected choose(d: number, lost: number): string {
    const A = this.kind.atk;
    let ok = Object.keys(A).filter((m) => {
      const a = A[m];
      return d >= (a.near ?? 0) && d <= (a.far ?? 99) && lost >= (a.lost ?? 0) && !(a.once && this.did.has(m));
    });
    const q = ok.filter((m) => m !== this.last);
    ok = q.length ? q : ok.length ? ok : Object.keys(A);
    const w = ok.map((m) => A[m].w ?? 1);
    let s = w.reduce((a, b) => a + b, 0) * Math.random();
    let i = 0;
    while ((s -= w[i]) > 0 && i < ok.length - 1) i++;
    return ok[i];
  }
  override rise(x: number, z: number, yaw: number, health: number): void {
    this.did.clear();
    super.rise(x, z, yaw, health);
    this.lair.sound(this.kind.voice ?? "roar", this.at.x, this.at.y, 1);
  }
  protected override begin(m: string, t: Target | null): void {
    this.did.add(m);
    super.begin(m, t);
  }
  protected script(e: Moved): ReturnType<Warlord["script"]> & Partial<Script> {
    const a = this.kind.atk[e.move] as Kind["atk"][string] | undefined;
    const rage = this.hp < this.most / 2;
    if (!a) return { time: this.kind.clips[e.move]?.T ?? 2.4, hits: [] };
    const D: Script = { time: num(a.T, rage), hits: [], path: [], hop: [] };
    for (const [f, p] of a.fx) if (!p.rage || rage) (DO[f] as Work<typeof p>).call(this, e, p, rage, D);
    if (D.path.length) D.time = Math.max(D.time, D.path[D.path.length - 1].b + (a.tail ?? 0.7));
    return D;
  }
  override step(dt: number, heroes: Target[]): void {
    this.heroes = heroes;
    super.step(dt, heroes);
    const d = this.doing as (Doing & Partial<Script>) | null;
    if (d?.path?.length) {
      for (const s of d.path)
        if (d.t >= s.a) {
          const u = clamp((d.t - s.a) / (s.b - s.a), 0, 1);
          if (u < 1 || !s.done) {
            this.at.set(s.x0 + (s.x1 - s.x0) * u, s.z0 + (s.z1 - s.z0) * u);
            s.yaw !== void 0 && (this.yaw = s.yaw);
            s.done = u >= 1;
          }
        }
    }
    this.later = this.later.filter((l) => (l.t -= dt) > 0 || (l.run(), false));
    const { lair: l } = this;
    this.lobs = this.lobs.filter((b) => {
      if ((b.t += dt) >= b.T) return false;
      if (b.t < 0) return true;
      if (b.x0 === undefined) {
        const w = this.seen ? this.seen.where(b.src ?? "body") : new THREE.Vector3(this.at.x, this.tall * 0.6, this.at.y);
        b.x0 = w.x;
        b.y0 = w.y;
        b.z0 = w.z;
        l.cards.burst(FLAME, w.x, w.y, w.z, 5, 6, 0.9, 0.35, { grow: 0.8, drag: 3, tint: this.tint });
      }
      const u = b.t / b.T;
      const x = b.x0 + (b.x - b.x0) * u;
      const z = b.z0! + (b.z - b.z0!) * u;
      const y = b.y0! * (1 - u) + 4 * u * (1 - u) * (b.h ?? 9);
      l.debris.chunks.put({ x, y, z }, b.size ?? 1.3, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.8, 0.4, 0.3).normalize(), this.clock * 8 + b.x), b.col ?? this.tint, b.lit ? 1 : 0);
      b.lit !== 2 && l.cards.add(SPARK, x, y + 0.4, z, 0, 2, 0, (b.size ?? 1.3) * 1.1, 0.26, { tint: this.tint, grow: -0.3 });
      return true;
    });
    if (this.state === "up")
      for (const [n, rate, size] of this.kind.embers ?? [])
        if (Math.random() < dt * rate && this.seen) {
          const w = this.seen.where(n);
          l.cards.add(FLAME, w.x + between(-0.5, 0.5) * size, w.y + between(-0.3, 0.5) * size, w.z + between(-0.5, 0.5) * size, 0, 3, 0, 0.35 + size * 0.25, 0.6, { tint: this.tint, grow: -0.4 });
        }
  }
  /** How fast it rolls, in degrees a second, for those that roll. */
  private spinning(r: (Doing & Partial<Script>) | null): number {
    if (!r?.path?.length) return 0;
    const p = r.path.find((p) => r.t >= p.a && r.t < p.b);
    const q = r.path[r.path.length - 1];
    if (r.t > q.b) return 0;
    return p ? (Math.hypot(p.x1 - p.x0, p.z1 - p.z0) / (p.b - p.a) / (this.tall * 0.36)) * 57 : r.t < r.path[0].a ? clamp((r.t - 0.35) * 1400, 0, 720) : 300;
  }
  protected override fall(): void {
    super.fall();
    this.lair.sound(this.kind.cry ?? "roar", this.at.x, this.at.y, 1.2);
  }
  override draw(): void {
    const { lair: l } = this;
    const r = this.doing as (Doing & Partial<Script>) | null;
    const dead = this.state === "dead";
    const c = dead ? this.t : this.clock;
    const dt = Math.min(0.1, Math.max(0, c - (this.drawn > c ? 0 : this.drawn)));
    this.drawn = c;
    if (this.state === "gone") return void (this.beast?.root.visible && this.beast.hide());
    const f = (this.beast ??= forged(this.of) && new Beast(l, this.of, this.kind));
    if (!f) return;
    const { clips: K } = f.k;
    const { x, y: z } = this.at;
    const S = f.S;
    if (dead && this.t >= K.die.T) {
      if (!f.bits) {
        f.shatter();
        l.sound("collapse", x, z, 0.5 + S * 0.8);
        l.shake(0.3 + 0.7 * S);
        l.debris.burst(x, 1.5, z, Math.round(12 + 28 * S), 12 + 8 * S, this.kind.chip ?? "rubble", 1 + 3 * S, 1 + S);
        l.debris.burst(x, 1, z, Math.round(12 + 28 * S), 14 + 8 * S, "dust", 1 + 3 * S, 1 + S);
      }
      f.look.uHit.value = f.look.uCharge.value = 0;
      return void f.crumble(dt, this.t - K.die.T);
    }
    f.bits = null;
    let nm = "";
    let t = this.t;
    if (dead) f.play(this, (nm = "die"), 0.05);
    else if (this.state === "coming") f.play("coming", (nm = "arrive"), 0.05);
    else if (r) {
      const m = r.m.move;
      nm = K[m + "2"] && r.time >= K[m + "2"].T - 0.01 ? m + "2" : K[m] ? m : "";
      t = r.t;
      f.play(r, nm, nm === "reel" ? 0.05 : 0.08);
    } else f.play(null, "", 0.15);
    let y = 0;
    if (this.state === "coming" && this.t < 0.9) {
      const u = this.t / 0.9;
      y = this.kind.enter === "rise" ? -this.tall * 1.05 * (1 - smooth(u)) : this.kind.enter === "stay" ? 0 : 46 * (1 - u * u);
    }
    if (r)
      for (const h of r.hop ?? [])
        if (r.t > h.a && r.t < h.b) {
          const u = (r.t - h.a) / (h.b - h.a);
          y = h.under ? -this.tall * 1.1 * (u < 0.3 ? smooth(u / 0.3) : u > 0.86 ? 1 - smooth((u - 0.86) / 0.14) : 1) : 4 * (h.h ?? 10) * u * (1 - u);
        }
    const crowns = clamp(Math.ceil((this.hp / this.most) * 7), 0, 7);
    if (crowns < f.left && this.kind.crowns)
      for (const i of SHED.slice(7 - f.left, 7 - crowns)) {
        const w = f.where("crown" + i);
        l.debris.burst(w.x, w.y, w.z, 14, 9, this.kind.chip ?? "bone", 0.6, 1.4);
        l.cards.burst(FLAME, w.x, w.y, w.z, 10, 8, 1, 0.5, { tint: this.tint, drag: 3 });
        l.sound("crack", w.x, w.z, 0.8);
      }
    f.left = crowns;
    const reel = nm === "reel";
    const rage = +(this.hp < this.most / 2);
    const { uHit, uCharge, uTone } = f.look;
    f.glow += (((r && !reel) || this.shut ? 1 : 0) - f.glow) * Math.min(1, dt * 6);
    const hot = this.flash > 0;
    hot && !this.wasHit && f.clock - f.hitAt > 0.11 && ((f.hitAt = f.clock), f.wince(nm && !reel ? 0.4 : 1));
    this.wasHit = hot;
    uCharge.value = clamp(f.glow * 0.8 + f.v("G") + rage * 0.22 * (1 + Math.sin(this.clock * 5)), 0, 1.4) * (dead ? 0.5 + 0.5 * Math.sin(this.t * 31) * (1 - this.t / K.die.T) : 1);
    uHit.value += ((hot ? 0.11 : 0) - uHit.value) * Math.min(1, dt * 14);
    const tn = (this.prime && STAIN[this.prime]) || [1, 1, 1];
    uTone.value.set(...(tn.map((q) => 1 + (q - 1) * 0.42) as RGB));
    f.tick(dt, { at: this.at, y, yaw: this.yaw, time: t, prey: this.prey, rage, glow: f.glow, crowns, steer: !!r?.path?.some((p) => p.yaw !== undefined), spin: this.spinning(r) });
  }
  /** Leaves something nasty behind, that hurts whoever stays in it. */
  pool(x: number, z: number, r: number, h: number, stain: Stain = "burnt"): void {
    this.lair.pools.splash(stain, x, z, r, 4);
    for (let i = 1; i < 4; i++)
      this.after(i * 0.9 - 0.6, () => {
        if (this.state !== "up") return;
        this.mark("disc", x, z, r, 0.6, h, () => {
          for (let j = 0; j < 4; j++) this.lair.cards.add(FLAME, x + between(-r, r) * 0.6, 0.4, z + between(-r, r) * 0.6, 0, 4, 0, 0.8, 0.5, { tint: this.tint, grow: 0.4 });
        });
      });
  }
}

/** A ring of whatever it is, about a point. */
function circle(b: Monster, x: number, z: number, r: number, g?: Mark): void {
  const n = Math.round(8 + r * 0.8);
  for (let i = 0; i < n; i++) {
    const [px, pz] = round(x, z, (i / n) * 6.283, r);
    if (g) b.ground(g, px, pz, 0.9);
    else b.lair.cards.add(FLAME, px, 0.4, pz, 0, 7, 0, 0.9, 0.45, { tint: b.tint, grow: 0.4 });
  }
}

/** `e` is the move, `p` its numbers, `R` whether it is below half its health, and `D` what it adds to. */
type Work<P> = (this: Monster, e: Moved, p: P, R: boolean, D: Script) => void;
const DO: { [K in keyof Effects]: Work<Effects[K]> } = {
  // one heavy blow on the ground ahead (or at a set side), with shock rings after it
  slam(e, p, R, D) {
    const y = e.yaw + (p.y ?? 0);
    const x = e.x + Math.sin(y) * p.d + Math.cos(e.yaw) * (p.s ?? 0);
    const z = e.z + Math.cos(y) * p.d - Math.sin(e.yaw) * (p.s ?? 0);
    this.mark("disc", x, z, p.r, p.t, p.h, () => {
      this.crash(x, z, p.r, p.k ?? 0.4 + p.r * 0.06);
      p.g && this.ground(p.g, x, z, p.r);
    });
    for (let i = 1; i <= num(p.rings ?? 0, R); i++)
      this.mark(
        "ring",
        x,
        z,
        p.r + i * (p.gap ?? 3.6),
        p.t + i * 0.4,
        p.h * 0.55,
        () => {
          const r = p.r + i * (p.gap ?? 3.6);
          for (let a = 0; a < 12; a++) {
            const [q, w] = round(x, z, a * 0.524, r);
            this.lair.debris.burst(q, 0.3, w, 3, 8, "rubble", 0.8, 1);
            p.g && a % 2 && this.ground(p.g, q, w, 0.8);
          }
          this.lair.shake(0.25);
          this.lair.sound("thud", x, z, 0.4);
        },
        1.1,
      );
  },
  // a sweep in front
  fan(e, p, R) {
    const y = e.yaw + (p.y ?? 0);
    this.mark(
      "fan",
      e.x,
      e.z,
      p.r,
      p.t,
      p.h,
      () => {
        for (let i = -4; i <= 4; i++) {
          const [a, b] = round(e.x, e.z, y + (i * p.a) / 4.4, p.r * 0.74);
          p.dust ? this.lair.debris.burst(a, 0.4, b, 3, 9, "dust", 0.6, 1.1) : this.lair.cards.burst(FLAME, a, 1.2, b, 3, 8, 0.8, 0.4, { grow: 0.6, drag: 3, fall: -4, tint: this.tint });
        }
        this.lair.horde.blast(e.x + Math.sin(y) * p.r * 0.6, e.z + Math.cos(y) * p.r * 0.6, p.r * 0.55, 13, 0);
        this.lair.shake(0.3);
        this.lair.sound(p.snd ?? "swingBig", e.x, e.z, 0.9);
      },
      p.a,
      y,
    );
  },
  // straight lines out of it
  lanes(e, p, R) {
    const n = num(p.n ?? 1, R);
    for (let i = 0; i < n; i++) {
      const y = e.yaw + (p.y ?? 0) + (i - (n - 1) / 2) * (p.sp ?? 0.36);
      const t = p.t + i * (p.gap ?? 0);
      const l = p.l;
      this.mark(
        "lane",
        e.x + Math.sin(y) * (p.o ?? 0),
        e.z + Math.cos(y) * (p.o ?? 0),
        l,
        t,
        p.h,
        () => {
          for (let d = 2; d < l; d += p.g === "spikes" ? 2.2 : 4) {
            const [a, b] = round(e.x, e.z, y, d + (p.o ?? 0));
            p.g === "spikes" ? this.after(d * 0.008, () => this.ground("spikes", a, b, p.w)) : this.pop(a, b, p.w * 0.6);
          }
          if (p.beam && this.seen) {
            const w = this.seen.where(p.beam);
            const [a, b] = round(e.x, e.z, y, l);
            this.lair.arcs.add(w, { x: a, y: 0.6, z: b }, p.w * 0.7, 0.22, 0.2, this.tint);
          }
          this.lair.shake(0.3);
          i || this.lair.sound(p.snd ?? (p.g === "spikes" ? "crack" : "blaze"), e.x, e.z, 0.9);
        },
        p.w,
        y,
      );
    }
  },
  // running at somebody
  rush(e, p, R, D) {
    const y = e.yaw + (p.y ?? 0);
    const L = Math.min(p.l, Math.max(p.min ?? 12, Math.hypot(e.tx - e.x, e.tz - e.z) + (p.over ?? 8)));
    const [x1, z1] = within(e.x + Math.sin(y) * L, e.z + Math.cos(y) * L);
    const n = Math.ceil((p.b - p.a) / 0.11);
    this.mark("lane", e.x, e.z, L + this.girth * 0.7, p.a, p.h, undefined, p.w, y);
    D.path.push({ a: p.a, b: p.b, x0: e.x, z0: e.z, x1, z1 });
    for (let i = 0; i < n; i++)
      D.hits.push({
        at: p.a + 0.04 + i * 0.11,
        run: () => {
          this.lair.horde.blast(this.at.x, this.at.y, p.w + 1.5, 15, 0);
          this.lair.debris.burst(this.at.x, 0.4, this.at.y, 8, 11, "dust", p.w * 0.4, 1.3);
          p.g && this.ground(p.g, this.at.x, this.at.y, p.w * 0.6);
          p.pool && R && this.pool(this.at.x, this.at.y, p.pool, p.h * 0.5);
          this.lair.shake(0.2);
        },
      });
    p.end && this.mark("disc", x1, z1, p.end, p.b, p.h, () => this.crash(x1, z1, p.end!, 0.7));
  },
  // rolls about the arena, turning at the walls and toward heroes
  bounce(e, p, R, D) {
    let x = e.x;
    let z = e.z;
    let y = e.yaw;
    let t = p.a;
    const n = num(p.n, R);
    for (let i = 0; i < n; i++) {
      const L = p.l;
      const [x1, z1] = within(x + Math.sin(y) * L, z + Math.cos(y) * L);
      const q = Math.hypot(x1 - x, z1 - z) || 1;
      const T = q / p.v;
      const X = x;
      const Z = z;
      const Y = y;
      const at = t;
      D.path.push({ a: t, b: t + T, x0: x, z0: z, x1, z1, yaw: y });
      const m = () => this.mark("lane", X, Z, q + 2, i ? 0.42 : p.a, p.h, undefined, p.w, Y);
      i ? D.hits.push({ at: at - 0.42, run: m }) : m();
      for (let j = 0; j < T / 0.12; j++)
        D.hits.push({
          at: at + 0.02 + j * 0.12,
          run: () => {
            this.lair.horde.blast(this.at.x, this.at.y, p.w + 1.5, 14, 0);
            this.lair.debris.burst(this.at.x, 0.4, this.at.y, 5, 11, p.chip ?? "dust", p.w * 0.4, 1.2);
          },
        });
      D.hits.push({
        at: at + T,
        run: () => {
          this.lair.shake(0.5);
          this.lair.sound("thud", this.at.x, this.at.y, 1);
          this.ground("dust", this.at.x, this.at.y, p.w);
        },
      });
      x = x1;
      z = z1;
      t += T + (p.rest ?? 0.16);
      const w = Math.atan2(e.tx - x, e.tz - z);
      y = q < 8 ? w : w + (this.random() - 0.5) * 0.9;
    }
  },
  leap(e, p, R, D) {
    const dx = e.tx - e.x;
    const dz = e.tz - e.z;
    const q = Math.hypot(dx, dz) || 1;
    const m = Math.min(q, p.max ?? 30);
    const [x, z] = within(e.x + (dx / q) * m, e.z + (dz / q) * m);
    D.path.push({ a: p.a, b: p.b, x0: e.x, z0: e.z, x1: x, z1: z });
    D.hop.push({ a: p.a, b: p.b, h: p.hop ?? 10 });
    this.mark("disc", x, z, p.r, p.b, p.h, () => {
      this.crash(x, z, p.r, 0.9);
      p.g && this.ground(p.g, x, z, p.r);
    });
    for (let i = 1; i <= num(p.rings ?? 1, R); i++)
      this.mark(
        "ring",
        x,
        z,
        p.r + i * (p.gap ?? 4),
        p.b + i * 0.4,
        p.h * 0.5,
        () => {
          this.lair.shake(0.25);
          p.g && circle(this, x, z, p.r + i * (p.gap ?? 4), p.g);
        },
        1.2,
      );
  },
  burrow(e, p, R, D) {
    const [x, z] = within(e.tx, e.tz);
    D.path.push({ a: p.a + 0.3 * (p.b - p.a), b: p.b - 0.2 * (p.b - p.a), x0: e.x, z0: e.z, x1: x, z1: z });
    D.hop.push({ a: p.a, b: p.b, under: true });
    D.hits.push({ at: p.a + 0.1, run: () => this.ground("dust", e.x, e.z, 4) });
    for (let i = 0; i < 8; i++)
      D.hits.push({
        at: p.a + (p.b - p.a) * (0.3 + i * 0.07),
        run: () => {
          this.lair.debris.burst(this.at.x, 0.3, this.at.y, 7, 8, "rubble", 1.2, 1);
          this.lair.shake(0.12);
        },
      });
    this.mark("disc", x, z, p.r, p.b - 0.12, p.h, () => {
      this.crash(x, z, p.r, 1);
      p.g && this.ground(p.g, x, z, p.r);
    });
    for (let i = 1; i <= num(p.rings ?? 0, R); i++) this.mark("ring", x, z, p.r + i * 4, p.b + i * 0.4, p.h * 0.5, () => this.lair.shake(0.25), 1.2);
  },
  // throws things that burst where they land; `pool` leaves something nasty behind
  lob(e, p, R) {
    const n = num(p.n, R);
    const r = this.random;
    for (let i = 0; i < n; i++) {
      let [x, z] = i || p.wide ? round(e.tx, e.tz, r() * 6.283, (p.min ?? 2.5) + r() * (p.sp ?? 7)) : [e.tx, e.tz];
      [x, z] = within(x, z);
      const t = p.t + (p.fly ?? 0.8) + i * (p.gap ?? 0.12);
      this.mark("disc", x, z, p.r, t, p.h, () => {
        this.crash(x, z, p.r, 0.35);
        this.ground(p.g ?? "pop", x, z, p.r);
        p.snd && this.lair.sound(p.snd, x, z, 0.6);
        p.pool && this.pool(x, z, p.r, p.h * 0.45, p.pool);
        p.hatch && this.lair.host() && this.lair.call(p.hatch, x, z, "rise");
      });
      this.lobs.push({
        x,
        z,
        t: -(t - (p.fly ?? 0.8)),
        T: p.fly ?? 0.8,
        src: Array.isArray(p.src) ? p.src[i % p.src.length] : p.src,
        h: p.arc,
        size: p.size,
        col: p.col ? hex(p.col) : undefined,
        lit: p.lit ?? 0,
      });
    }
  },
  // drops things out of the sky
  rain(e, p, R) {
    const n = num(p.n, R);
    const r = this.random;
    for (let i = 0; i < n; i++) {
      let [x, z] = i % 3 ? round(e.tx, e.tz, r() * 6.283, 2 + r() * (p.sp ?? 12)) : round(e.tx, e.tz, r() * 6.283, r() * 2);
      [x, z] = within(x, z);
      const t = p.t + i * (p.gap ?? 0.12);
      this.mark("disc", x, z, p.r, t, p.h, () => {
        this.ground(p.g ?? "pop", x, z, p.r);
        i % 2 || this.lair.sound(p.snd ?? "thud", x, z, 0.6);
        this.lair.shake(0.15);
      });
      p.fallers !== 0 && this.lobs.push({ x, z, x0: x + 3, y0: 42, z0: z - 2, t: -(t - 0.6), T: 0.6, h: 0, size: p.size ?? 1.6, col: p.col ? hex(p.col) : undefined, lit: p.lit ?? 0 });
    }
  },
  // rings that run outward from it
  rings(e, p, R) {
    const n = num(p.n, R);
    for (let i = 0; i < n; i++) {
      const r = p.r + i * p.gap;
      this.mark(
        "ring",
        e.x,
        e.z,
        r,
        p.t + i * (p.dt ?? 0.36),
        p.h,
        () => {
          circle(this, e.x, e.z, r, p.g);
          this.lair.shake(0.25);
          this.lair.sound(p.snd ?? "thud", e.x, e.z, 0.6);
        },
        p.w ?? 1.4,
      );
    }
  },
  // spikes or shards in every direction at once
  volley(e, p, R) {
    const n = num(p.n, R);
    const off = (p.y ?? 0) + (p.turn ? this.random() * 6 : 0);
    for (let k = 0; k < num(p.waves ?? 1, R); k++)
      for (let i = 0; i < n; i++) {
        const y = e.yaw + off + ((i + k * 0.5) / n) * 6.283;
        this.mark(
          "lane",
          e.x + Math.sin(y) * this.girth * 0.6,
          e.z + Math.cos(y) * this.girth * 0.6,
          p.l,
          p.t + k * 0.55,
          p.h,
          () => {
            const [a, b] = round(e.x, e.z, y, p.l);
            this.lair.arcs.add({ x: e.x, y: this.tall * 0.35, z: e.z }, { x: a, y: 0.6, z: b }, p.w * 0.5, 0, 0.12, this.tint);
            this.pop(a, b, 1);
            i || (this.lair.sound(p.snd ?? "blade", e.x, e.z, 1), this.lair.shake(0.3));
          },
          p.w,
          y,
        );
      }
  },
  // a line that sweeps round
  sweep(e, p, R) {
    const n = p.n ?? 9;
    for (let i = 0; i < n; i++) {
      const y = e.yaw + p.y0 + ((p.y1 - p.y0) * i) / (n - 1);
      const t = p.a + ((p.b - p.a) * i) / (n - 1);
      this.mark(
        "lane",
        e.x + Math.sin(y) * (p.o ?? 2),
        e.z + Math.cos(y) * (p.o ?? 2),
        p.l,
        t,
        p.h,
        () => {
          const [a, b] = round(e.x, e.z, y, p.l);
          const w = this.seen ? this.seen.where(p.src ?? "head") : { x: e.x, y: 4, z: e.z };
          this.lair.arcs.add(w, { x: a, y: 0.5, z: b }, p.w * 0.8, 0.3, 0.16, this.tint);
          for (let d = 4; d < p.l; d += 5) {
            const [c, q] = round(e.x, e.z, y, d);
            this.pop(c, q, p.w * 0.5);
          }
          i % 3 || this.lair.sound(p.snd ?? "blaze", e.x, e.z, 0.7);
          this.lair.shake(0.12);
        },
        p.w,
        y,
      );
    }
  },
  // hauls whoever is in the line toward it
  pull(e, p, R, D) {
    D.hits.push({
      at: p.t,
      run: () => {
        const s = Math.sin(e.yaw);
        const c = Math.cos(e.yaw);
        for (const h of this.heroes as Hero[]) {
          if (!h?.alive || h.roll || h.mine === false || h.grace > 0) continue;
          const x = h.p.x - e.x;
          const z = h.p.z - e.z;
          const l = x * s + z * c;
          if (l > 0 && l < p.l && Math.abs(x * c - z * s) < p.w + 0.5) {
            const to = this.girth + 1.5;
            const n = 6;
            for (let i = 1; i <= n; i++)
              this.after(i * 0.03, () => {
                const a = h.p.x - e.x;
                const b = h.p.z - e.z;
                const q = Math.hypot(a, b) || 1;
                const m = Math.max(0, q - to) / (n - i + 1);
                h.p.x -= (a / q) * m;
                h.p.z -= (b / q) * m;
              });
          }
        }
      },
    });
  },
  call(e, p, R, D) {
    D.hits.push({
      at: p.t,
      run: () => {
        this.lair.shake(0.5);
        p.snd && this.lair.sound(p.snd, e.x, e.z, 1.1);
        this.lair.host() && this.lair.call(p.at === "target" ? { ...p.who } : p.who, p.at === "target" ? e.tx : e.x, p.at === "target" ? e.tz : e.z, p.how ?? "edge");
        p.say && this.lair.shot(p.say);
      },
    });
  },
  blink(e, p, R, D) {
    const r = this.random;
    const [x, z] = within(...(round(e.tx, e.tz, r() * 6.283, p.d ?? 11) as [number, number]), 42);
    D.hits.push({
      at: p.t,
      run: () => {
        this.lair.cards.burst(FLAME, e.x, this.tall * 0.4, e.z, 26, 14, 1.6, 0.55, { tint: this.tint }, 2.5);
        this.at.set(x, z);
        this.doing && this.doing.from.copy(this.at);
        this.yaw = Math.atan2(e.tx - x, e.tz - z);
        this.lair.cards.burst(FLAME, x, this.tall * 0.4, z, 26, 14, 1.6, 0.55, { tint: this.tint }, 2.5);
        this.lair.sound("blink", x, z);
      },
    });
  },
  // hides behind something for a moment
  guard(e, p, R, D) {
    D.hits.push(
      {
        at: p.a,
        run: () => {
          this.shut = true;
        },
      },
      {
        at: p.b,
        run: () => {
          this.shut = false;
        },
      },
    );
  },
};
