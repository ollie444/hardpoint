// Whoever leads them. The stone titan (titan.ts) and the three great ones (warlords.ts) share what is here: health that
// every page adds its own share of blows to, conditions, being knocked off balance, and moves begun by the host and
// played by everyone.

import * as THREE from "three";
import type { BeastId } from "./beasts";
import type { Prime } from "./book";
import type { Danger } from "./danger";
import type { Debris, Cards, Arcs, Pools, Spikes } from "./effects";
import type { Horde, Target } from "./horde";
import type { Stage } from "../pixel3d/stage";
import type { KindId } from "./foes/kinds";

export type BossId = "warchief" | "titan" | "lich" | "prince" | BeastId;
/** What a boss has to work with. */
export interface Lair {
  stage: Stage; horde: Horde; debris: Debris; cards: Cards; arcs: Arcs; spikes: Spikes; pools: Pools; danger: Danger;
  shake(n: number): void;
  ring(x: number, z: number, r: number): void;
  crater(x: number, z: number, r: number): void;
  sound(name: string, x?: number, z?: number, loud?: number): void;
  /** Whether this page decides what it does. */
  host(): boolean;
  /** Bring some of its own on, if this page is the host. */
  call(who: Partial<Record<KindId, number>>, x: number, z: number, how: "rise" | "ring" | "edge"): void;
  /** Tell the others of a move begun here. */
  begun(move: Moved): void;
  shot(text: string): void;
}
/** A move, with all that anyone needs to play it the same way. */
export interface Moved { move: string; x: number; z: number; tx: number; tz: number; yaw: number; seed: number }

const LATELY = 6;

export abstract class Boss {
  abstract readonly id: BossId | "nobody";
  abstract readonly name: string;
  most = 1;
  hp = 1;
  readonly at = new THREE.Vector2();
  yaw = 0;
  /** How far its flanks are from its middle, and how tall it stands. */
  girth = 6;
  tall = 20;
  slow = 0;
  /** What is on it, for how much longer, the skill that left it and whose that was. */
  prime: Prime | null = null;
  primed = 0;
  primer = "";
  primedBy = -1;
  /** How far a spell has got with priming it, and when it last tried. */
  soak = 0;
  soaked = -9;
  readonly seed = 0.13;
  /** Seconds before that can change. */
  set = 0;
  /** Blows bounce off. */
  shut = false;
  /** Knocked down, and open to more harm. */
  reeling = false;
  /** Taken off it by this page's heroes, and by each other page's. */
  dealt = 0;
  others = new Map<string, number>();
  /** How much of a blow gets through, by whoever deals it. */
  weigh: (n: number, by: number) => number = (n) => n;
  flash = 0;
  /** The harm a second each hero is expected to do, and what each has done of late. Far above it, blows tell less: a fight is meant to last. */
  par = 1;
  private lately = new Map<number, number>();

  constructor(readonly lair: Lair) {}

  /** On the field and alive, and whether it can be hurt yet. */
  abstract get there(): boolean;
  abstract get open(): boolean;
  abstract rise(x: number, z: number, yaw: number, health: number): void;
  abstract step(dt: number, targets: Target[]): void;
  abstract reset(): void;
  protected abstract fall(): void;
  /** Begin a move that the host has chosen. */
  abstract play(m: Moved): void;
  draw(): void {}
  rock(): void {}

  // ---- for looking at one, and not fighting it (viewer.ts) ----

  /** Somebody else says where it looks and goes, and it begins no moves of its own. */
  led: (() => Target | null) | null = null;
  /** Standing about, and able to begin a move. */
  abstract get idle(): boolean;
  /** Done arriving, or done with a move, at once. */
  settle(): void {}
  slay(): void { this.hp = 0; this.fall(); }
  /** How tall and wide it is as it stands, if it is here yet. */
  extent(): { high: number; wide: number } | null { return null; }

  /** Called when its health passes from one amount to a lower. */
  protected worn(_was: number): void {}

  /** Somewhere on its body to aim at. */
  body(rand: () => number): THREE.Vector3 {
    return new THREE.Vector3((rand() - 0.5) * this.girth * 1.5, this.tall * (0.25 + rand() * 0.6), this.girth * 0.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).add(new THREE.Vector3(this.at.x, 0, this.at.y));
  }

  protected fresh(health: number): void {
    Object.assign(this, { most: health, hp: health, dealt: 0, others: new Map(), slow: 0, prime: null, primed: 0, primer: "", primedBy: -1, set: 0, shut: false, reeling: false, flash: 0 });
    this.lately.clear();
  }

  hurt(n: number): void {
    const { horde } = this.lair;
    if (!this.open || !horde.mine(horde.by)) return;
    const raw = n;
    if (this.shut) n *= 0.04;
    const of = this.lately.get(horde.by) ?? this.par * LATELY;
    this.lately.set(horde.by, of + n);
    n *= Math.min(1.4, Math.max(0.3, Math.pow((this.par * LATELY) / Math.max(1, of), 0.5)));
    n = this.weigh(n, horde.by) * (this.prime === "judged" ? 1.3 : 1) * (this.reeling ? 1.4 : 1);
    this.dealt += n;
    // Something this large takes the whole of every blow, so what a blow is worth here goes by how hard it is.
    if (horde.by >= 0 && horde.coef > 0) horde.told.harmed(null, n, horde.by, Math.min(1, raw / (110 * horde.scale)) * (horde.deep ? 0.35 : 1), horde.of);
    this.flash = 0.05;
    this.tally();
  }
  share(page: string, dealt: number): void {
    if (!(dealt > (this.others.get(page) ?? 0))) return;
    this.others.set(page, dealt);
    this.tally();
  }
  private tally(): void {
    if (!this.there) return;
    let all = this.dealt;
    for (const n of this.others.values()) all += n;
    const was = this.hp;
    this.hp = Math.max(0, Math.min(was, this.most - all));
    if (this.hp <= 0) this.fall();
    else if (this.hp < was) this.worn(was);
  }

  protected wear(dt: number): void {
    this.slow = Math.max(0, this.slow - dt);
    this.set = Math.max(0, this.set - dt);
    this.flash = Math.max(0, this.flash - dt);
    for (const [by, of] of this.lately) this.lately.set(by, of * Math.exp(-dt / LATELY));
    if (this.prime && (this.primed -= dt) <= 0) this.prime = null;
  }

  /** Whoever is nearest, or a random one now and then, so that nobody is safe. */
  protected pick(targets: Target[], wander = 0): Target | null {
    if (this.led) return this.led();
    const alive = targets.filter((t) => t.alive);
    if (alive.length > 1 && Math.random() < wander) return alive[Math.floor(Math.random() * alive.length)];
    let best: Target | null = null, least = Infinity;
    for (const t of alive) { const d = Math.hypot(t.p.x - this.at.x, t.p.z - this.at.y); if (d < least) (least = d), (best = t); }
    return best;
  }
}

class Nobody extends Boss {
  readonly id = "nobody";
  readonly name = "";
  get there() { return false; }
  get open() { return false; }
  get idle() { return false; }
  rise(): void {}
  step(): void {}
  reset(): void {}
  play(): void {}
  protected fall(): void {}
}
export const nobody = (lair: Lair): Boss => new Nobody(lair);
