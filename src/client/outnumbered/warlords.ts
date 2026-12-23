// The Warchief, the Lich and the Demon Prince: what they decide, when it lands and what it does. Every move is marked on the
// ground first. Their bodies are in colossus.ts.

import * as THREE from "three";
import { hex, rng, type RGB } from "../pixel3d/models";
import type { BeastId } from "./beasts";
import { Boss, type BossId, type Lair, type Moved } from "./boss";
import { Colossus, SHED, clamp } from "./colossus";
import { forged, send, type PackId } from "./forged";
import { FLAME, ORB, SPARK, VAPOUR } from "./gl";
import type { Target } from "./horde";
import { BODIES } from "./moves";

export interface Look { girth: number; tall: number; pace: number; floats?: boolean }
export interface Doing { m: Moved; t: number; time: number; hits: { at: number; run: () => void }[]; from: THREE.Vector2; jump?: number; glide?: { to: THREE.Vector2; from: number; till: number } }
type Elder = "warchief" | "lich" | "prince";
const NAMES: Record<Elder, string> = { warchief: "Gorrog, Warchief of the Greenwood", lich: "Vesh, the Uncrowned", prince: "Azhrak, Prince of Cinders" };
const LOOKS: Record<Elder, Look> = {
  warchief: { girth: 5.6, tall: 16, pace: 6.4 },
  lich: { girth: 4.2, tall: 21, pace: 4.8, floats: true },
  prince: { girth: 4.8, tall: 20, pace: 7.2 },
};
export const STAIN: Partial<Record<string, RGB>> = { wet: [0.6, 0.8, 1.2], aflame: [1.3, 0.76, 0.52], grounded: [0.68, 0.54, 0.42], charged: [1, 0.88, 1.4], frozen: [0.74, 0.94, 1.08], baked: [0.92, 0.55, 0.38], judged: [1.4, 1.2, 0.66], cursed: [0.74, 0.46, 1] };
const WHITE: RGB = [1, 1, 1], COLD: RGB = hex("#66ffe2"), SOUL: RGB = hex("#a45cf0");

export abstract class Warlord extends Boss {
  doing: Doing | null = null;
  protected state: "gone" | "coming" | "up" | "dead" = "gone";
  protected rest = 1.5;
  protected clock = 0;
  random = rng(5);
  private figure: Colossus | null = null;
  protected drawn = 0;
  /** Whoever is nearest, for its eyes to follow. */
  protected prey: Target["p"] | null = null;
  private hitAt = -9;
  protected wasHit = false;
  protected t = 0;
  private stage = 3;
  protected last = "";

  constructor(readonly id: Elder | BeastId, lair: Lair, readonly name: string, protected look: Look, pack: PackId) {
    super(lair);
    this.girth = this.look.girth;
    this.tall = this.look.tall;
    void send(pack).catch(() => {});
  }

  get there(): boolean { return this.state === "up" || this.state === "coming"; }
  get open(): boolean { return this.state === "up"; }
  get idle(): boolean { return this.state === "up" && !this.doing; }
  override settle(): void { if (this.there) Object.assign(this, { state: "up", t: 3, doing: null }); }
  override extent() { return this.figure?.root.visible ? this.figure.extent() : null; }

  rise(x: number, z: number, yaw: number, health: number): void {
    this.fresh(health);
    this.at.set(x, z);
    this.yaw = yaw;
    Object.assign(this, { state: "coming", t: 0, doing: null, rest: 1.4, stage: 3, last: "" });
    this.lair.sound("roar", x, z, 1.4);
  }
  reset(): void {
    this.state = "gone";
    this.doing = null;
    this.figure?.hide();
  }

  /** The moves it can choose from now, given how far off its target is. */
  protected abstract choose(d: number, rage: number, to: Target): string;
  /** What a move is: how long, and what happens when. */
  protected abstract script(m: Moved): { time: number; hits: Doing["hits"]; jump?: number; glide?: Doing["glide"] };

  play(m: Moved): void {
    if (!this.there) return;
    this.random = rng(m.seed);
    this.at.set(m.x, m.z);
    this.yaw = m.yaw;
    this.last = m.move;
    this.doing = { m, t: 0, from: this.at.clone(), ...this.script(m) };
    this.state = "up";
  }
  protected override worn(was: number): void {
    const third = Math.ceil((this.hp / this.most) * 3);
    if (third < this.stage && Math.ceil((was / this.most) * 3) > third) {
      this.stage = third;
      if (this.lair.host()) this.begin("reel", null);
    }
  }
  protected begin(move: string, to: Target | null): void {
    if (this.led) return;
    const tx = to?.p.x ?? this.at.x, tz = to?.p.z ?? this.at.y, m: Moved = { move, x: this.at.x, z: this.at.y, tx, tz, yaw: to ? Math.atan2(tx - this.at.x, tz - this.at.y) : this.yaw, seed: Math.floor(Math.random() * 1e6) };
    this.lair.begun(m);
    this.play(m);
  }

  // ---- what their moves are made of ----

  mark(shape: "disc" | "lane" | "fan" | "ring", x: number, z: number, r: number, time: number, harm: number, land?: () => void, half = 1, yaw = 0): void {
    this.lair.danger.add({ shape, x, z, r, half, yaw, time, harm: harm * this.lair.horde.harm, of: this, land: () => land?.() });
  }
  /** The ground breaks, and whoever of its own is standing there goes flying too. */
  crash(x: number, z: number, r: number, loud = 0.7): void {
    const { debris, horde } = this.lair;
    debris.burst(x, 0.6, z, Math.min(50, 12 + r * 4), 16, "rubble", r * 0.4, 1.6);
    debris.burst(x, 0.4, z, Math.min(50, 12 + r * 4), 18, "dust", r * 0.5, 1.4);
    this.lair.crater(x, z, r * 0.7);
    this.lair.ring(x, z, r * 0.6);
    this.lair.shake(loud);
    this.lair.sound("slam", x, z, loud);
    horde.blast(x, z, r, 14, 0);
  }

  step(dt: number, targets: Target[]): void {
    if (this.state === "gone") return;
    this.prey = this.pick(targets)?.p ?? null;
    this.clock += dt;
    this.t += dt;
    if (this.state === "dead") return void (this.t > 6.4 && this.reset());
    this.wear(dt);
    if (this.state === "coming") {
      // Down out of the sky, on to its feet.
      if (this.t > 0.9 && this.t - dt <= 0.9) this.crash(this.at.x, this.at.y, 8, 1);
      if (this.t > 2) this.state = "up";
      return;
    }
    const d = this.doing;
    this.reeling = d?.m.move === "reel";
    if (d) {
      const was = d.t;
      d.t += dt * (this.slow > 0 && !d.hits.length ? 0.7 : 1);
      if (d.glide) {
        const k = Math.min(1, Math.max(0, (d.t - d.glide.from) / (d.glide.till - d.glide.from)));
        this.at.lerpVectors(d.from, d.glide.to, k);
      }
      for (const h of d.hits) if (was < h.at && d.t >= h.at) h.run();
      if (d.t >= d.time) (this.doing = null), (this.rest = (this.hp < this.most / 2 ? 0.5 : 0.95) + (d.m.move === "reel" ? 0.2 : 0));
      return;
    }
    const to = this.pick(targets, dt * 0.3);
    if (!to) return;
    const dx = to.p.x - this.at.x, dz = to.p.z - this.at.y, far = Math.hypot(dx, dz) || 1, near = this.look.floats ? 16 : this.girth + 3.6, want = Math.atan2(dx, dz), slow = this.slow > 0 ? 0.5 : 1;
    let off = (want - this.yaw) % (Math.PI * 2);
    if (off > Math.PI) off -= Math.PI * 2;
    if (off < -Math.PI) off += Math.PI * 2;
    this.yaw += off * Math.min(1, dt * 5 * slow);
    if (far > near) {
      const v = this.look.pace * slow * (far > 22 ? 1.7 : 1);
      this.at.x += (dx / far) * v * dt;
      this.at.y += (dz / far) * v * dt;
    }
    if ((this.rest -= dt * slow) <= 0 && this.lair.host()) this.begin(this.choose(far, 1 - this.hp / this.most, to), this.pick(targets, 0.35));
  }

  protected fall(): void {
    this.state = "dead";
    this.t = 0;
    this.doing = null;
    const { debris, cards } = this.lair, { x, y: z } = this.at;
    debris.burst(x, 3, z, 60, 20, "spark", 2, 2);
    debris.burst(x, 2, z, 50, 18, "coin", 2, 1.4);
    cards.burst(FLAME, x, 3, z, 60, 24, 2.2, 0.9, { grow: 1, drag: 3, fall: -5, tint: this.id === "lich" ? COLD : WHITE }, 2.5);
    this.lair.shake(1);
    this.lair.sound("roar", x, z, 1.4);
    this.lair.horde.blast(x, z, 60, 16, 0);
  }

  /** What the body does about whatever is going on. */
  override draw(): void {
    const id = this.id as Elder, { lair, doing, look } = this, dead = this.state === "dead", now = dead ? this.t : this.clock, dt = Math.min(0.1, Math.max(0, now - (this.drawn > now ? 0 : this.drawn)));
    this.drawn = now;
    if (this.state === "gone") return void (this.figure?.root.visible && this.figure.hide());
    const c = (this.figure ??= forged(BODIES[id].id) && new Colossus(id, lair));
    if (!c) return;
    const { moves } = c.k, { x, y: z } = this.at;
    if (dead && this.t >= moves.die.T) {
      if (!c.bits) {
        c.shatter();
        lair.sound("collapse", x, z, 1.3);
        lair.shake(1);
        lair.debris.burst(x, 2, z, 40, 20, "rubble", 4, 2);
        lair.debris.burst(x, 1, z, 40, 22, "dust", 4, 2);
      }
      c.look.uHit.value = c.look.uCharge.value = 0;
      return c.crumble(dt, this.t - moves.die.T);
    }
    c.bits = null;
    let name = "", time = this.t;
    if (dead) c.play(this, (name = "die"), 0.05);
    else if (this.state === "coming") c.play("coming", (name = "arrive"), 0.05);
    else if (doing) {
      // Some moves have a longer form, for when it is angry.
      const { move } = doing.m, long = moves[`${move}2`];
      name = long && doing.time >= long.T - 0.01 ? `${move}2` : move;
      time = doing.t;
      c.play(doing, name, name === "reel" ? 0.05 : 0.075);
    } else c.play(null, "", 0.15);
    let y = 0;
    if (this.state === "coming" && this.t < 0.9) y = 46 * (1 - (this.t / 0.9) ** 2);
    if (doing?.jump) { const k = clamp((doing.t / doing.time - 0.2) / 0.4, 0, 1); y = doing.jump * 4 * k * (1 - k); }
    // A piece falls from its crown with every seventh of its strength.
    const left = clamp(Math.ceil((this.hp / this.most) * 7), 0, 7);
    if (left < c.left) for (const i of SHED.slice(7 - c.left, 7 - left)) { const w = c.where(`crown${i}`); lair.debris.burst(w.x, w.y, w.z, 14, 9, this.id === "prince" ? "lava" : "bone", 0.6, 1.6); lair.sound("crack", w.x, w.z, 0.9); }
    c.left = left;
    const reeling = name === "reel", rage = this.hp < this.most / 2 ? 1 : 0, { uHit, uCharge, uTone } = c.look;
    c.glow += (((doing && !reeling) || this.shut ? 1 : 0) - c.glow) * Math.min(1, dt * 6);
    c.flap += ((y > 1.5 && !look.floats ? 1 : 0) - c.flap) * Math.min(1, dt * 9);
    const hit = this.flash > 0;
    if (hit && !this.wasHit && c.clock - this.hitAt > 0.11) (this.hitAt = c.clock), c.wince(name && !reeling ? 0.45 : 1);
    this.wasHit = hit;
    uCharge.value = clamp(c.glow * 0.85 + c.get("G") + rage * 0.22 * (1 + Math.sin(this.clock * 5)), 0, 1.4) * (dead ? 0.5 + 0.5 * Math.sin(this.t * 31) * (1 - this.t / moves.die.T) : 1);
    uHit.value += ((hit ? 0.11 : 0) - uHit.value) * Math.min(1, dt * 14);
    const stain = (this.prime && STAIN[this.prime]) || WHITE;
    uTone.value.set(...(stain.map((n) => 1 + (n - 1) * 0.42) as RGB));
    c.tick(dt, { at: this.at, y, yaw: this.yaw, time, prey: this.prey, rage, glow: c.glow, flap: c.flap, crowns: left });
  }
}

/** A share of a circle about a point, so that several marks don't pile up. */
export const round = (x: number, z: number, a: number, r: number) => [x + Math.sin(a) * r, z + Math.cos(a) * r] as const;

export class Warchief extends Warlord {
  constructor(lair: Lair) { super("warchief", lair, NAMES.warchief, LOOKS.warchief, "gorrog"); }
  protected choose(d: number, rage: number): string {
    const all = d > 19 ? ["leap", "leap", "kegs", "rush"] : ["smash", "smash", "spin", "kegs", rage > 0.35 ? "leap" : "smash"];
    if (Math.random() < 0.2 && this.last !== "horn") return "horn";
    const left = all.filter((m) => m !== this.last);
    return (left.length ? left : all)[Math.floor(Math.random() * (left.length || all.length))];
  }
  protected script(m: Moved): ReturnType<Warlord["script"]> {
    const { lair, random } = this, s = Math.sin(m.yaw), c = Math.cos(m.yaw), mad = this.hp < this.most / 2;
    if (m.move === "reel") return { time: 2.6, hits: [] };
    if (m.move === "smash") {
      const x = m.x + s * 11.2, z = m.z + c * 11.2;
      this.mark("disc", x, z, 7.6, 1.02, 60, () => this.crash(x, z, 7.6, 0.9));
      // The shock of it runs out in rings, to be rolled through.
      for (let i = 1; i <= (mad ? 3 : 2); i++) this.mark("ring", x, z, 7.4 + i * 4.4, 1.02 + i * 0.42, 34, () => { for (let k = 0; k < 14; k++) { const [px, pz] = round(x, z, k * 0.449, 7.4 + i * 4.4); lair.debris.burst(px, 0.3, pz, 3, 9, "rubble", 1, 1.2); } lair.shake(0.35); lair.sound("thud", x, z, 0.5); }, 1.2);
      return { time: 1.7, hits: [] };
    }
    if (m.move === "spin") {
      const hits: Doing["hits"] = [], to = new THREE.Vector2(m.tx, m.tz).sub(this.at), l = to.length() || 1, end = this.at.clone().addScaledVector(to, Math.min(24, l + 9) / l);
      this.mark("lane", m.x, m.z, Math.min(24, l + 9) + 4, 0.95, 0, undefined, 8, m.yaw);
      for (let i = 0; i < 7; i++) hits.push({ at: 0.95 + i * 0.24, run: () => { this.mark("disc", this.at.x, this.at.y, 8, 0.02, 19); lair.horde.blast(this.at.x, this.at.y, 8.5, 15, 0); lair.sound("whoosh", this.at.x, this.at.y); lair.shake(0.25); } });
      return { time: 2.7, hits, glide: { to: end, from: 0.95, till: 2.6 } };
    }
    if (m.move === "leap") {
      const x = m.tx, z = m.tz;
      this.mark("disc", x, z, 8.8, 1.2, 70, () => this.crash(x, z, 8.8, 1));
      this.mark("ring", x, z, 13.2, 1.66, 34, () => lair.shake(0.3), 1.3);
      if (mad) this.mark("ring", x, z, 18, 2.1, 34, () => lair.shake(0.3), 1.3);
      return { time: 2, hits: [], jump: 15, glide: { to: new THREE.Vector2(x, z), from: 0.4, till: 1.2 } };
    }
    if (m.move === "rush") {
      const far = Math.min(34, Math.hypot(m.tx - m.x, m.tz - m.z) + 9), end = new THREE.Vector2(m.x + s * far, m.z + c * far);
      this.mark("lane", m.x, m.z, far + 3, 0.85, 52, undefined, 5.2, m.yaw);
      return { time: 1.7, hits: [0, 1, 2, 3, 4].map((i) => ({ at: 0.9 + i * 0.13, run: () => { lair.horde.blast(this.at.x, this.at.y, 7, 16, 0); lair.debris.burst(this.at.x, 0.4, this.at.y, 14, 12, "dust", 2, 1.4); lair.shake(0.3); } })), glide: { to: end, from: 0.85, till: 1.45 } };
    }
    if (m.move === "kegs") {
      for (let i = 0; i < (mad ? 7 : 5); i++) {
        const a = random() * 6.283, r = i ? 3 + random() * 7 : 0, [x, z] = round(m.tx, m.tz, a, r), time = 1 + i * 0.16;
        this.mark("disc", x, z, 3.6, time, 42, () => { lair.cards.burst(FLAME, x, 1, z, 26, 18, 1.2, 0.55, { grow: 0.9, drag: 4, fall: -6 }); this.crash(x, z, 3.6, 0.5); });
        this.lob.push({ x: m.x, z: m.z, tx: x, tz: z, t: -0.47 - i * 0.05, time: time - 0.47 - i * 0.05 });
      }
      return { time: 1.5, hits: [] };
    }
    // The horn: more of them, and angrier.
    return { time: 1.8, hits: [{ at: 1.05, run: () => {
      lair.sound("horn", m.x, m.z, 1.3);
      lair.shake(0.6);
      for (const f of lair.horde.foes) if (!f.big && f.hp > 0 && Math.hypot(f.p.x - m.x, f.p.z - m.z) < 30) f.ward = 5;
      lair.call({ grunt: 50, bomber: 8, slinger: 8 }, m.x, m.z, "edge");
      lair.shot("The horn calls more of them");
    } }] };
  }
  private lob: { x: number; z: number; tx: number; tz: number; t: number; time: number }[] = [];
  override step(dt: number, targets: Target[]): void {
    super.step(dt, targets);
    const q = new THREE.Quaternion(), axis = new THREE.Vector3(0.8, 0.4, 0.3).normalize();
    this.lob = this.lob.filter((o) => {
      if ((o.t += dt) >= o.time) return false;
      const k = Math.max(0, o.t / o.time), x = o.x + (o.tx - o.x) * k, z = o.z + (o.tz - o.z) * k, y = 14 + 4 * k * (1 - k) * 9 - 14 * k;
      if (o.t > 0) this.lair.debris.chunks.put({ x, y, z }, 2.6, q.setFromAxisAngle(axis, this.clock * 9 + o.tx), [0.5, 0.28, 0.18]), this.lair.cards.add(SPARK, x, y + 0.9, z, 0, 3, 0, 0.3, 0.3, { tint: [1, 0.8, 0.3] });
      return true;
    });
  }
  override reset(): void { super.reset(); this.lob = []; }
}

export class Lich extends Warlord {
  /** The obelisks that keep it safe, once it has called them up. */
  private props: number[] = [];
  private shielded = false;
  constructor(lair: Lair) { super("lich", lair, NAMES.lich, LOOKS.lich, "vesh"); }
  override reset(): void { super.reset(); this.props = []; this.shielded = false; }
  protected choose(d: number, rage: number): string {
    if (rage > 0.45 && !this.shielded) return "wardens";
    const all = [...(d > 8 ? ["lances", "lances"] : ["blink", "blink"]), "graves", "rings", "rain", rage > 0.5 ? "rain" : "blink"], left = all.filter((m) => m !== this.last);
    return left[Math.floor(Math.random() * left.length)];
  }
  protected script(m: Moved): ReturnType<Warlord["script"]> {
    const { lair, random } = this, mad = this.hp < this.most / 2;
    const cold = (x: number, z: number, r: number) => { lair.cards.burst(FLAME, x, 0.8, z, 18, 12, 1, 0.55, { grow: 0.8, drag: 3, fall: -6, tint: COLD }, r * 0.4); lair.spikes.add(x, z, r * 0.42, [0.62, 0.98, 0.92], 0.9); lair.shake(0.3); lair.sound("chill", x, z, 0.6); lair.horde.blast(x, z, r * 0.7, 9, 0); };
    if (m.move === "reel") return { time: 2.6, hits: [] };
    if (m.move === "lances") {
      const n = mad ? 7 : 5;
      for (let wave = 0; wave < (mad ? 2 : 1); wave++) for (let i = 0; i < n; i++) {
        const a = m.yaw + (i - (n - 1) / 2) * 0.36 + (wave ? 0.18 : 0), time = 1 + wave * 0.5;
        this.mark("lane", m.x, m.z, 34, time, 44, () => { for (let k = 1; k < 8; k++) { const [x, z] = round(m.x, m.z, a, k * 4.4); lair.cards.burst(FLAME, x, 1.4, z, 4, 7, 0.9, 0.45, { tint: COLD, drag: 3 }); } lair.arcs.add({ x: m.x, y: 14, z: m.z }, { x: m.x + Math.sin(a) * 34, y: 0.8, z: m.z + Math.cos(a) * 34 }, 1.1, 0.25, 0.22, COLD); lair.shake(0.35); if (!i) lair.sound("chill", m.x, m.z, 1); }, 1.15, a);
      }
      return { time: mad ? 2 : 1.6, hits: [] };
    }
    if (m.move === "rings") {
      const order = mad ? [6, 14, 10, 18, 22] : [6, 11, 16, 21];
      order.forEach((r, i) => this.mark("ring", m.x, m.z, r, 1.1 + i * 0.4, 40, () => { for (let k = 0; k < 18; k++) { const [x, z] = round(m.x, m.z, k * 0.349, r); lair.cards.add(FLAME, x, 0.4, z, 0, 8, 0, 1, 0.5, { tint: COLD, grow: 0.4 }); } lair.shake(0.25); lair.sound("chill", m.x, m.z, 0.5); }, 1.9));
      return { time: 1.9, hits: [] };
    }
    if (m.move === "rain") {
      for (let i = 0; i < (mad ? 15 : 10); i++) { const a = random() * 6.283, [x, z] = round(m.tx, m.tz, a, i % 4 ? 2 + random() * 10 : random() * 1.5); this.mark("disc", x, z, 2.8, 0.95 + i * 0.13, 36, () => { lair.arcs.add({ x: x + 2, y: 30, z }, { x, y: 0, z }, 0.7, 0.4, 0.14, COLD); cold(x, z, 2.8); }); }
      return { time: 1.7, hits: [] };
    }
    if (m.move === "blink") {
      const [x, z] = round(m.tx, m.tz, random() * 6.283, 15), k = Math.min(1, 48 / Math.hypot(x, z));
      this.mark("disc", m.x, m.z, 8.6, 1, 46, () => { cold(m.x, m.z, 8.6); this.crash(m.x, m.z, 6, 0.5); });
      return { time: 1.2, hits: [{ at: 0.6, run: () => { lair.cards.burst(FLAME, m.x, 9, m.z, 44, 20, 2.4, 0.6, { tint: SOUL }, 5); this.at.set(x * k, z * k); this.doing!.from.copy(this.at); lair.cards.burst(FLAME, x * k, 9, z * k, 44, 20, 2.4, 0.6, { tint: COLD }, 5); lair.sound("blink", x, z); } }] };
    }
    if (m.move === "wardens") {
      this.shielded = true;
      return { time: 2.2, hits: [{ at: 1.2, run: () => {
        for (let i = 0; i < 4; i++) { const [x, z] = round(0, 0, i * 1.571 + 0.6, 22); this.props.push(9_900_000 + i); lair.horde.add(9_900_000 + i, "obelisk", x, z, 0, { rise: 0.8, hp: 700, most: 700 }); lair.arcs.add({ x: this.at.x, y: 15, z: this.at.y }, { x, y: 3, z }, 0.6, 0.5, 0.5, COLD); }
        this.shut = true;
        lair.shake(0.7);
        lair.sound("horn", m.x, m.z, 1);
        lair.shot("Break the four obelisks to hurt it");
      } }] };
    }
    return { time: 1.7, hits: [{ at: 1, run: () => { lair.sound("rise", m.tx, m.tz); lair.call({ rattler: 42, bonebow: 8, boneguard: 6, ...(mad ? { wraith: 5 } : {}) }, m.tx, m.tz, "rise"); } }] };
  }
  override step(dt: number, targets: Target[]): void {
    super.step(dt, targets);
    if (this.state !== "up") return;
    const { cards, horde, arcs } = this.lair;
    // Three skulls' worth of cold fire go round it.
    for (let i = 0; i < 3; i++) { const a = this.clock * 1.8 + i * 2.094; cards.show(ORB, this.at.x + Math.sin(a) * 10, 8 + Math.sin(this.clock * 3 + i) * 1.4, this.at.y + Math.cos(a) * 10, 1.2, 0, i * 0.3, COLD); }
    if (Math.random() < dt * 20) cards.add(FLAME, this.at.x + (Math.random() - 0.5) * 3, 0.8, this.at.y + (Math.random() - 0.5) * 3, 0, 2.4, 0, 0.7, 0.6, { tint: COLD });
    if (!this.shut) return;
    const left = this.props.map((id) => horde.find(id)).filter((f) => f && f.hp > 0);
    for (const f of left) if (Math.random() < dt * 9) arcs.add({ x: f!.p.x, y: 3.6, z: f!.p.z }, { x: this.at.x, y: 15, z: this.at.y }, 0.3, 0.7, 0.09, COLD);
    if (!left.length) { this.shut = false; this.lair.shot("It can be hurt again"); this.lair.sound("shatter", this.at.x, this.at.y, 1); if (this.lair.host()) this.begin("reel", null); }
  }
}

export class Prince extends Warlord {
  private called = 0;
  constructor(lair: Lair) { super("prince", lair, NAMES.prince, LOOKS.prince, "azhrak"); }
  override reset(): void { super.reset(); this.called = 0; }
  protected choose(d: number, rage: number): string {
    if (rage > 0.3 + this.called * 0.3) return this.called++, "rifts";
    const all = d > 19 ? ["dive", "charge", "stars", "walls"] : ["cuts", "cuts", "walls", "stars", rage > 0.4 ? "dive" : "cuts"], left = all.filter((m) => m !== this.last);
    return left[Math.floor(Math.random() * left.length)];
  }
  protected script(m: Moved): ReturnType<Warlord["script"]> {
    const { lair, random } = this, mad = this.hp < this.most / 2, s = Math.sin(m.yaw), c = Math.cos(m.yaw);
    const fire = (x: number, z: number, r: number) => { lair.cards.burst(FLAME, x, 0.8, z, Math.min(40, 10 + r * 5), 5 + r * 3, 1.2, 0.6, { grow: 1, drag: 3.4, fall: -6 }, r * 0.4); lair.debris.burst(x, 0.6, z, 9, 13, "lava", r * 0.4, 1.3); lair.horde.blast(x, z, r * 0.8, 12, 0); lair.shake(0.35); };
    if (m.move === "reel") return { time: 2.4, hits: [] };
    if (m.move === "cuts") {
      const cut = (yaw: number) => () => { for (let i = -5; i <= 5; i++) { const [x, z] = round(m.x, m.z, yaw + i * 0.21, 13); lair.cards.burst(FLAME, x, 1.4, z, 5, 9, 1.1, 0.5, { grow: 0.6, drag: 3, fall: -4 }); } lair.horde.blast(m.x + Math.sin(yaw) * 11, m.z + Math.cos(yaw) * 11, 8.5, 15, 0); lair.shake(0.5); lair.sound("blade", m.x, m.z, 1.2); };
      this.mark("fan", m.x, m.z, 18, 0.9, 56, cut(m.yaw), 1.15, m.yaw);
      if (!mad) return { time: 1.5, hits: [] };
      return { time: 2.5, hits: [{ at: 1.1, run: () => { this.mark("fan", m.x, m.z, 18, 0.62, 56, cut(m.yaw + 2.6), 1.6, m.yaw + 2.6); this.yaw = m.yaw + 0.6; } }] };
    }
    if (m.move === "walls") {
      // Bars of fire across the field, with room between them; then the other way.
      const lay = (yaw: number, wait: number) => { const n = 7; for (let i = 0; i < n; i++) { const off = (i - (n - 1) / 2) * 8 + (random() - 0.5) * 2, x = m.tx + Math.cos(yaw) * off - Math.sin(yaw) * 26, z = m.tz - Math.sin(yaw) * off - Math.cos(yaw) * 26; this.mark("lane", x, z, 52, wait, 44, () => { for (let k = 0; k < 9; k++) lair.cards.burst(FLAME, x + Math.sin(yaw) * k * 5.8, 0.5, z + Math.cos(yaw) * k * 5.8, 4, 8, 1.3, 0.6, { fall: -9, grow: 0.5 }, 1.4); lair.shake(0.5); if (!i) lair.sound("blaze", m.tx, m.tz, 1); }, 1.9, yaw); } };
      const yaw = random() * 3.14;
      lay(yaw, 1.15);
      return { time: mad ? 2.6 : 1.8, hits: mad ? [{ at: 1.3, run: () => lay(yaw + 1.571, 1) }] : [] };
    }
    if (m.move === "stars") {
      for (let i = 0; i < (mad ? 17 : 12); i++) { const [x, z] = round(m.tx, m.tz, random() * 6.283, i % 4 ? 3 + random() * 13 : random() * 2), time = 1 + i * 0.13; this.mark("disc", x, z, 3.4, time, 44, () => { fire(x, z, 3.4); lair.crater(x, z, 2.4); lair.sound("boom", x, z, 0.5); }); this.fallers.push({ x, z, t: time }); }
      return { time: 1.9, hits: [] };
    }
    if (m.move === "charge") {
      const hits: Doing["hits"] = [], far = 30, end = new THREE.Vector2(m.x + s * far, m.z + c * far);
      this.mark("lane", m.x, m.z, far + 3, 0.8, 54, undefined, 5, m.yaw);
      for (let i = 0; i < 6; i++) hits.push({ at: 0.82 + i * 0.09, run: () => { fire(this.at.x, this.at.y, 3.6); if (mad) this.mark("disc", this.at.x, this.at.y, 3.2, 0.9, 34, ((x, z) => () => fire(x, z, 3.2))(this.at.x, this.at.y)); } });
      return { time: 1.55, hits, glide: { to: end, from: 0.8, till: 1.32 } };
    }
    if (m.move === "dive") {
      const x = m.tx, z = m.tz;
      this.mark("disc", x, z, 10, 1.35, 74, () => { this.crash(x, z, 10, 1); fire(x, z, 9); });
      for (let i = 1; i <= (mad ? 3 : 1); i++) this.mark("ring", x, z, 10 + i * 4.6, 1.35 + i * 0.42, 38, () => { for (let k = 0; k < 16; k++) { const [px, pz] = round(x, z, k * 0.393, 10 + i * 4.6); lair.cards.add(FLAME, px, 0.4, pz, 0, 9, 0, 1.2, 0.5, { grow: 0.4 }); } lair.shake(0.3); }, 1.3);
      return { time: 2.25, hits: [], jump: 26, glide: { to: new THREE.Vector2(x, z), from: 0.45, till: 1.35 } };
    }
    return { time: 2, hits: [{ at: 1.15, run: () => { lair.sound("horn", m.x, m.z, 1.2); lair.shake(0.8); lair.call({ rift: 2, imp: 46, fiend: 8, ...(this.called > 1 ? { brute: 2 } : { tormentor: 2 }) }, m.x, m.z, "edge"); lair.shot("Rifts have opened. Break them"); } }] };
  }
  private fallers: { x: number; z: number; t: number }[] = [];
  override step(dt: number, targets: Target[]): void {
    super.step(dt, targets);
    const { cards } = this.lair;
    this.fallers = this.fallers.filter((o) => {
      if ((o.t -= dt) <= 0) return false;
      if (o.t < 0.7) for (let i = 0; i < 2; i++) cards.add(FLAME, o.x + o.t * 14, o.t * 46 + i, o.z - o.t * 7, 6, 12, -3, 1.2, 0.3, { grow: -0.4 });
      return true;
    });
    if (this.state === "up" && Math.random() < dt * 26) cards.add(Math.random() < 0.7 ? FLAME : VAPOUR, this.at.x + (Math.random() - 0.5) * 11, 1 + Math.random() * 18, this.at.y + (Math.random() - 0.5) * 11, 0, 4, 0, 0.7, 0.6, { tint: Math.random() < 0.9 ? WHITE : [0.3, 0.2, 0.26] });
  }
}
export const isWarlord = (id: BossId): id is "warchief" | "lich" | "prince" => id !== "titan";
