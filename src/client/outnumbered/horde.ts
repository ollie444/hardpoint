// The horde: hundreds of foes who come at the heroes from every side. Each heads straight for its target, queues behind
// whoever is in front, and fights when in reach. They can be thrown, knocked flat, set alight, soaked, frozen, baked,
// held in the air, raised to fight for a hero, and killed. The large ones are harder to move, and mark the ground
// before they strike it.
//
// In company every page runs its own horde. `by` says whose doing the present blow is: one from a hero on another page
// hurts and throws here but does not kill, since word of the kill comes from there.

import * as THREE from "three";
import { GRAVITY, MIDDLE, Sight } from "../pixel3d/army";
import { Instances, hex, rng, type RGB } from "../pixel3d/models";
import { arrowKit, type Move, type SoldierKit } from "../pixel3d/soldiers";
import type { Stage } from "../pixel3d/stage";
import type { Danger, Prey, Zone } from "./danger";
import type { ElementId } from "./heroes";
import { Bases, type Debris } from "./effects";
import { AFFIXES, KINDS, type Affix, type Kind, type KindId, type Trick } from "./foes/kinds";

/** Whether it fights hand to hand. */
const blade = (f: Foe) => f.kind.near < 5;
/** How much slower one in mud or drenched is. */
const SLOW = 0.36;
const CLEAN: RGB = [1, 1, 1], AFLAME: RGB = [1.3, 0.72, 0.5], WARDED: RGB = [0.72, 1.3, 0.78], ANGRY: RGB = [1.4, 0.7, 0.66];
export type Coat = "mud" | "wet" | "burnt" | "volt" | "ice" | "clay" | "gold" | "curse" | "shade" | "charm";
const COATS: Record<Coat, RGB> = {
  mud: [0.60, 0.46, 0.36], wet: [0.50, 0.74, 1.22], burnt: [0.34, 0.27, 0.29], volt: [0.98, 0.84, 1.42], ice: [0.72, 0.92, 1.06], clay: [0.86, 0.47, 0.30],
  gold: [1.42, 1.2, 0.6], curse: [0.72, 0.42, 0.98], shade: [0.42, 0.30, 0.66], charm: [1.3, 1.1, 0.7],
};
/** Whether it is a statue, of ice or of baked clay. */
export const still = (f: Foe) => f.coat === "ice" || f.coat === "clay";
/** What a hard landing takes, unless something says otherwise. */
const CRASH = 10;
const BOLT = hex("#ff7ae0"), FIRE = hex("#ff8a1f");
/** How wide a circle one of ordinary size stands on, and how much brighter than their own colours enemies are drawn. */
const CIRCLE = 0.72, LIFT = 1.2;
/** How close they stand to each other, and to a hero, who must stay in sight. */
const ROOM = 0.92, ELBOW_ROOM = 1.75;

export interface Foe {
  id: number; type: KindId; kind: Kind;
  p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; spin: THREE.Vector3;
  hp: number; most: number; yaw: number; phase: number; walk: number; attack: number; seed: number;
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
  /** How far a spell has got with priming them, and when it last touched them. */
  soak: number; soaked: number;
  /** Whose skills those were. */
  by: number; primed: number;
  /** Seconds before what is on it can be replaced. */
  set: number;
  /** Something is about to go off on it, or has gone off on this flight. */
  due: boolean; struck: boolean;
  /** What happens where it next comes down. */
  fate: ((f: Foe) => void) | null;
  /** Seconds left fighting for a hero, as clay brought to life or a shade, and which hero. */
  golem: number; owner: number; foe: Foe | null;
  /** Moving this step, or stopped behind someone. */
  going: boolean;
  gone: boolean;
  /** How tall it is, how much it takes to move it, and how much of that is left. */
  size: number; big: boolean; poise: number;
  /** Has been well inside the field. */
  inside?: boolean;
  /** Seconds left behind a ward, open to more harm, climbing out of the ground, and out of sight. */
  ward: number; frail: number; rise: number; veil: number;
  affix: Affix | null; name: string;
  /** For the large ones: what this page's heroes have taken off it, and each other page's. */
  dealt: number; others: Map<string, number> | null;
  /** For the great ones: its trick, seconds left on its knees, the health it has been given back, and who it is bound to. */
  great: Trick | null; tired: number; knelt: number; back: number; pair: number;
  /** Whom it is after, and what it has marked. */
  after: Target | null; zone: Zone | null; dash: { x: number; z: number; left: number } | null;
}
export interface Target {
  p: THREE.Vector3; alive: boolean;
  /** Whether this page decides what happens to it. */
  mine: boolean;
  /** Which way they run, and how fast. */
  going?: THREE.Vector2;
  hurt(n: number, big?: boolean): void;
}
/** Common soldiers land few blows, so each is worth more. */
const COMMON = 1.6;

/** How far out the large ones can be driven, short of where heroes have to stop. */
const EDGE = 49;

interface Shot { from: THREE.Vector3; to: THREE.Vector3; t: number; time: number; kind: "arrow" | "bolt" | "fire"; harm: number; /** The hero who sent it back. */ by?: number }
/** What the rest of the game wants to hear of. */
export interface Told {
  /** One has died, by somebody's hand (-1: nobody's). `here`: on this page, so that others need telling. */
  slain(f: Foe, by: number, here: boolean): void;
  boom(x: number, z: number, r: number, f: Foe): void;
  /** A gravecaller wants company. */
  raise(f: Foe): void;
  ward(f: Foe, over: Foe[]): void;
  /** The time of one of ours is up. */
  parted(f: Foe): void;
  /** A hero's blow has landed on one of them, or on the boss: how much it did, its coefficient and what it was made of. */
  harmed(f: Foe | null, n: number, by: number, coef: number, of: ElementId): void;
  /** One of two has gone to its knees, or is up again; or one has lost a plate. */
  knelt(f: Foe): void;
  risen(f: Foe): void;
  shed(f: Foe): void;
}

const SIDE = 200, HALF = SIDE / 2; // the field, in one-unit squares
const wide = (f: Foe) => (f.size > 1.3 ? (f.size - 1) * 0.62 : 0);

/** Seconds one of two is on its knees; how much health is left when the last plate goes, and how many plates there are. */
const KNEEL = 8, BARE = 0.38, PLATES = 5;
export const plates = (f: Foe, hp = f.hp) => (f.great === "plates" ? Math.max(0, Math.ceil(((hp / f.most - BARE) / (1 - BARE)) * PLATES)) : 0);
/** What it is drawn as. */
const skin = (f: Foe): KindId => (f.type === "ironhide" && plates(f) === 0 ? "barehide" : f.type);

export class Horde {
  foes: Foe[] = [];
  /** Until this is set they stand on parade. */
  charging = false;
  kills = 0;
  /** Something they can't walk through. */
  block: { x: number; z: number; r: number } | null = null;
  /** Called for each foe in mud or water, and for each statue that lands hard. */
  under: (f: Foe) => void = () => {};
  broke: (f: Foe) => void = () => {};
  /** The hero whose blow is landing now, or -1; and whether that is one of this page's. */
  by = -1;
  mine: (by: number) => boolean = () => true;
  /** What a blow becomes in the hands of whoever strikes it. `deep` marks the harm of a combo. */
  weigh: (f: Foe, n: number, by: number, deep: boolean) => number = (_f, n) => n;
  deep = false;
  /** What the blow is made of, and how likely it is to set something off by itself, from 0 to 1: its coefficient, unless it brings one of its own. */
  of: ElementId = "steel";
  coef = 0;
  /** How many times its first strength whoever strikes now has reached. */
  scale = 1;
  /** Whether it is the hero's own primary that strikes, and not something it set off. */
  main = false;
  told: Told = { slain() {}, boom() {}, raise() {}, ward() {}, parted() {}, harmed() {}, knelt() {}, risen() {}, shed() {} };
  /** Where whoever strikes is standing, and whether the blow is a Link. */
  where: (by: number) => { x: number; z: number } | null = () => null;
  readonly bases: Bases;
  link = false;
  /** There is only one hero to fight. */
  lone = false;
  /** How much harder they hit, and what more of them go for than the heroes. */
  harm = 1;
  /** How hard the ground pulls at whatever is in the air. */
  pull = 1;
  lure: (Target & { share: number }) | null = null;
  private byId = new Map<number, Foe>();
  private shots: Shot[] = [];
  private rand = rng(11);
  private clock = 0;
  private booms: { f: Foe; left: number }[] = [];
  /** Only those who shoot are left: they come closer. */
  private alone = false;
  private first = new Int32Array(SIDE * SIDE);
  private next = new Int32Array(0);
  private draws = new Map<KindId, Instances>();
  private kits = new Map<KindId, SoldierKit>();
  private arrows: Instances;

  constructor(private stage: Stage, private debris: Debris, private danger: Danger, private most: number) {
    this.bases = new Bases(stage, most);
    const kit = arrowKit();
    this.arrows = stage.addSoldiers(new Instances(kit.cuts, 400), kit, false);
  }

  /** Build whatever is needed to draw some kinds, before they are needed. */
  ready(types: Iterable<KindId>): void {
    for (const t of types) {
      if (this.kits.has(t)) continue;
      const kit = KINDS[t].kit();
      this.kits.set(t, kit);
      this.draws.set(t, this.stage.addSoldiers(new Instances(kit.cuts, KINDS[t].poise ? 60 : this.most), kit));
    }
  }

  get standing(): number {
    let n = 0;
    for (const f of this.foes) if (f.hp > 0 && !f.kind.thing) n++;
    return n;
  }
  find(id: number): Foe | undefined {
    return this.byId.get(id);
  }

  /** One of a kind, at a point. */
  add(id: number, type: KindId, x: number, z: number, yaw: number, more: Partial<Foe> = {}): Foe {
    const kind = KINDS[type];
    this.ready(type === "ironhide" ? [type, "barehide"] : [type]);
    const f: Foe = {
      id, type, kind, p: new THREE.Vector3(x, 0, z), v: new THREE.Vector3(), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), spin: new THREE.Vector3(),
      hp: kind.hp, most: kind.hp, yaw, phase: this.rand(), walk: 0, attack: -this.rand() * 0.8, seed: this.rand(), state: "up", timer: 0, slow: 0, stun: 0, flash: 0, coat: null, coated: 0, burn: 0, heat: 0, float: 0, crash: CRASH,
      pushed: 0, primer: "", lifter: "", soak: 0, soaked: -9, by: -1, primed: -1, set: 0, due: false, struck: false, fate: null, golem: 0, owner: -1, foe: null, going: false, gone: false, size: kind.size, big: kind.poise > 0, poise: kind.poise, ward: 0, frail: 0, rise: 0, veil: 0,
      affix: null, name: "", dealt: 0, others: null, great: kind.great ?? null, tired: 0, knelt: 0, back: 0, pair: -1, after: null, zone: null, dash: null, ...more,
    };
    this.foes.push(f);
    this.byId.set(id, f);
    return f;
  }
  /** A block in ranks about a point, facing `yaw`. Their numbers run on from `id`. */
  spawn(id: number, type: KindId, n: number, x: number, z: number, yaw: number, files = 5, rise = 0): Foe[] {
    const c = Math.cos(yaw), s = Math.sin(yaw), room = 1.45 * Math.max(1, KINDS[type].size * 0.9), out: Foe[] = [];
    for (let i = 0; i < n; i++) {
      const a = ((i % files) - (files - 1) / 2) * room, b = -(Math.floor(i / files) - (Math.ceil(n / files) - 1) / 2) * room;
      out.push(this.add(id + i, type, x + a * c + b * s, z - a * s + b * c, yaw, rise ? { rise: rise * (0.6 + this.rand() * 0.8) } : {}));
    }
    return out;
  }

  clear(): void {
    this.foes = [];
    this.shots = [];
    this.booms = [];
    this.byId.clear();
    this.lure = null;
  }

  /** Everyone on their feet, or in the air no higher than `high`, within r of a point. */
  within(x: number, z: number, r: number, high = 0.5): Foe[] {
    const near: Foe[] = [];
    for (const f of this.foes) {
      if (f.p.y > high || f.state === "down" || f.gone || f.golem > 0 || f.rise > 0) continue;
      const reach = r + wide(f);
      if ((f.p.x - x) ** 2 + (f.p.z - z) ** 2 < reach * reach) near.push(f);
    }
    return near;
  }

  /** Everyone within `far` of a point and `half` an angle either side of `angle`. */
  cone(x: number, z: number, angle: number, half: number, far: number, high = 4): Foe[] {
    const s = Math.sin(angle), c = Math.cos(angle), t = Math.tan(Math.min(1.4, half));
    return this.foes.filter((f) => {
      const dx = f.p.x - x, dz = f.p.z - z, ahead = dx * s + dz * c, w = wide(f);
      return ahead > -0.5 && ahead < far + w && f.p.y < high && f.state !== "down" && !f.gone && f.golem <= 0 && f.rise <= 0 && Math.abs(dx * c - dz * s) < 0.9 + w + Math.max(0, ahead) * t;
    });
  }

  // ---- harm ----

  /** Take health off one. `coef` is the blow's coefficient, a second's share of it for what burns or pours. Returns whether that finished it. */
  hurt(f: Foe, n: number, flash = 0.09, coef = this.coef): boolean {
    f.flash = Math.max(f.flash, flash);
    if (f.hp <= 0 || f.golem > 0) return false;
    if (this.by >= 0) f.by = this.by;
    n = this.weigh(f, n, this.by, this.deep);
    if (f.ward > 0 && !this.deep) n *= 0.25;
    if (f.frail > 0) n *= 1.5;
    if (f.big || f.kind.thing) n *= 1.6; // most of what a hero throws goes past any one of them
    if (f.great) n *= this.through(f);
    if (f.kind.shield && !this.deep && f.state === "up" && f.stun <= 0 && !f.coat && f.after) {
      const dx = f.after.p.x - f.p.x, dz = f.after.p.z - f.p.z;
      if (dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw) > 0) n *= 0.25;
    }
    const mine = this.mine(this.by);
    if (f.big) {
      if (!mine) return false;
      f.dealt += n;
      if (f.great === "plates" && f.hp > f.most * BARE && plates(f, f.hp) > plates(f, f.hp - n)) this.told.shed(f);
    } else if (!mine) {
      f.hp = Math.max(1, f.hp - n);
      return false;
    }
    if (this.by >= 0 && coef > 0) this.told.harmed(f, Math.min(n, f.hp), this.by, coef, this.of);
    f.hp -= n;
    if (f.hp > 0 || this.kneels(f, this.by, true)) return false;
    this.slay(f, this.by, true);
    return true;
  }

  /** How much of a blow one of the great ones lets through. */
  private through(f: Foe): number {
    if (f.knelt > 0) return 0;
    // Nobody is stuck with one for ever: the longer it fights, the more gets through; and more for a hero alone.
    const least = Math.min(0.75, (this.lone ? 0.24 : 0.12) + f.tired * 0.013);
    if (f.great === "plates") return f.hp <= f.most * BARE ? 1.25 : this.deep ? (this.link ? 1.9 : 1.2) : least;
    if (f.great === "wall") {
      const at = this.where(this.by);
      if (!at || f.state !== "up" || still(f)) return 1.2;
      const x = at.x - f.p.x, z = at.z - f.p.z, l = Math.hypot(x, z) || 1;
      return (x * Math.sin(f.yaw) + z * Math.cos(f.yaw)) / l > -0.1 ? least : 1.6;
    }
    return 1;
  }
  private other(f: Foe): Foe | null {
    const o = f.great === "twin" ? this.byId.get(f.pair) : null;
    return o && o.hp > 0 ? o : null;
  }
  /** One of two only kneels while the other stands. With both of them down, both are done. */
  private kneels(f: Foe, by: number, here: boolean): boolean {
    const o = this.other(f);
    if (!o) return false;
    if (o.knelt > 0) return this.slay(o, by, here), false;
    f.knelt = KNEEL;
    f.hp = 1;
    this.cancel(f);
    this.told.knelt(f);
    return true;
  }

  /** How much another page has taken off a large one, in all. */
  share(id: number, page: string, dealt: number, by: number): void {
    const f = this.byId.get(id);
    if (!f || f.hp <= 0) return;
    if (page === "end") return this.slay(f, by, false);
    (f.others ??= new Map()).set(page, Math.max(dealt, f.others.get(page) ?? 0));
    let all = f.dealt;
    for (const n of f.others.values()) all += n;
    const left = f.most + f.back - all;
    if (f.knelt > 0) return;
    if (left < f.hp - 0.5) f.flash = 0.06;
    f.hp = Math.min(f.hp, left);
    // Whoever strikes the last blow says so; until then it only kneels.
    if (f.hp <= 0 && !this.kneels(f, by, false)) this.slay(f, by, false);
  }

  /** One has been killed on another page. */
  fell(id: number, by: number, from: THREE.Vector3 | null): void {
    const f = this.byId.get(id);
    if (!f || f.hp <= 0 || f.big) return;
    this.slay(f, by, false);
    if (f.veil > 0) return void (f.gone = true);
    if (f.state !== "up") return;
    const dx = f.p.x - (from?.x ?? f.p.x), dz = f.p.z - (from?.z ?? f.p.z), d = Math.hypot(dx, dz) || 1, k = 6 + this.rand() * 8;
    this.toss(f, (dx / d) * k, 5 + this.rand() * 7, (dz / d) * k);
  }

  private slay(f: Foe, by: number, here: boolean): void {
    f.hp = 0;
    if (!f.kind.thing) this.kills++;
    this.cancel(f);
    f.ward = 0;
    if (f.kind.strike === "bomb" || f.type === "keg" || f.affix === "volatile") this.booms.push({ f, left: f.affix ? 0.5 : 0.12 + this.rand() * 0.22 });
    if (f.kind.thing && f.type !== "gilded" && f.type !== "keg") {
      this.debris.burst(f.p.x, 1.6, f.p.z, 40, 13, "rubble", 1.2, 1.8);
      this.debris.burst(f.p.x, 0.6, f.p.z, 30, 12, "dust", 1.6, 1.4);
      f.gone = true;
    }
    this.told.slain(f, by, here);
  }

  /** Do away with a small one altogether, or take a good piece out of a large one. Returns whether it is gone. */
  finish(f: Foe): boolean {
    const was = this.deep;
    this.deep = true;
    const dead = this.hurt(f, f.big ? 170 : 9999);
    this.deep = was;
    if (!f.big && !dead && f.hp > 0) f.veil = 0.7; // the word that it has gone is on its way
    if (dead || f.hp <= 0) f.gone = true;
    return f.gone || f.veil > 0;
  }

  /** What was about to go off no longer will. */
  cancel(f: Foe): void {
    if (f.zone) this.danger.list = this.danger.list.filter((z) => z !== f.zone);
    f.zone = null;
    f.dash = null;
    if (f.attack > 0) f.attack = -0.4;
  }

  /** Cover one in something. Mud and water slow it. */
  cover(f: Foe, coat: Coat, seconds: number, slow = seconds): void {
    f.coat = coat;
    f.coated = seconds;
    f.slow = Math.max(f.slow, slow);
    if (coat === "wet") f.burn = 0;
  }
  /** Make one of ours of it. It counts as beaten. */
  enlist(f: Foe, seconds: number, owner = this.by, as: Coat = "clay"): void {
    if (f.big) return void this.finish(f);
    if (f.hp > 0) { this.hurt(f, 9999); if (f.hp > 0) f.hp = 0; }
    Object.assign(f, { golem: seconds, owner, state: "up", hp: 0, coat: as, coated: 99, burn: 0, attack: -0.2, stun: 0.35, float: 0, fate: null, veil: 0, gone: false });
    f.p.y = 0;
  }

  /** Send one flying, if it can be moved. */
  toss(f: Foe, vx: number, vy: number, vz: number, spin = 1): void {
    if (f.big && f.hp > 0 && f.state === "up") {
      if (f.poise === Infinity || f.knelt > 0) return;
      f.poise -= Math.hypot(vx, vy * 1.2, vz);
      if (f.poise > 0) { f.stun = Math.max(f.stun, f.attack > 0 ? 0 : 0.1); return; }
      vx *= 0.55; vy *= 0.62; vz *= 0.55; spin *= 0.4;
      this.cancel(f);
    }
    if (this.by >= 0) f.by = this.by;
    if (f.state !== "thrown") f.p.y += MIDDLE * f.size;
    f.state = "thrown";
    f.v.set(vx, vy, vz);
    f.spin.set((this.rand() - 0.5) * 15 * spin, (this.rand() - 0.5) * 8 * spin, (this.rand() - 0.5) * 15 * spin);
    f.attack = -0.6 - this.rand();
    f.dash = null;
  }

  /** Throw everyone near a point outwards. */
  blast(x: number, z: number, r: number, power: number, harm: number): number {
    const caught = this.within(x, z, r, 3);
    for (const f of caught) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.max(0.3, Math.hypot(dx, dz)), k = power * (1.15 - (0.6 * d) / r);
      if (harm) this.hurt(f, harm);
      this.toss(f, (dx / d) * k * (0.5 + this.rand() * 0.5), k * (0.7 + this.rand() * 0.6), (dz / d) * k * (0.5 + this.rand() * 0.5));
    }
    return caught.length;
  }

  // ---- movement ----

  private square(x: number, z: number): number {
    const i = Math.min(SIDE - 1, Math.max(0, Math.floor(x) + HALF)), j = Math.min(SIDE - 1, Math.max(0, Math.floor(z) + HALF));
    return i * SIDE + j;
  }

  /** `targets` are the heroes, and whoever else can be fought. */
  step(dt: number, targets: Target[]): void {
    this.clock += dt;
    this.by = -1;
    const { foes, first } = this;
    if (this.next.length < foes.length) this.next = new Int32Array(foes.length + 256);
    first.fill(-1);
    this.alone = !foes.some((f) => f.hp > 0 && !f.kind.thing && blade(f));
    const alive = targets.filter((t) => t.alive);
    this.large = foes.filter((f) => f.big && f.state === "up" && f.hp > 0 && f.size > 1.3);
    foes.forEach((f, i) => {
      if (f.state !== "up" || f.rise > 0) return;
      const c = this.square(f.p.x, f.p.z);
      this.next[i] = first[c];
      first[c] = i;
    });
    for (const f of foes) {
      f.flash = Math.max(0, f.flash - dt);
      f.slow = Math.max(0, f.slow - dt);
      f.pushed = Math.max(0, f.pushed - dt * 0.5);
      f.set = Math.max(0, f.set - dt);
      f.ward = Math.max(0, f.ward - dt);
      f.frail = Math.max(0, f.frail - dt);
      f.veil = Math.max(0, f.veil - dt);
      if (f.great) f.tired += dt;
      if (f.knelt > 0) {
        if ((f.knelt -= dt) > 0) { f.walk = 0; continue; }
        // Up again, with half of what it had.
        let all = f.dealt;
        for (const n of f.others?.values() ?? []) all += n;
        f.hp = f.most * 0.5;
        f.back = f.hp + all - f.most;
        this.told.risen(f);
      }
      if (f.big && f.state === "up") f.poise = Math.min(f.kind.poise || 60, f.poise + dt * 9);
      if ((f.coated -= dt * (f.big && still(f) ? 2.4 : 1)) <= 0) f.coat = null;
      if (f.burn > 0) {
        f.burn -= dt;
        this.by = f.primed;
        if (f.hp > 0 && this.hurt(f, f.heat * dt, 0)) f.coat = "burnt", (f.coated = 9);
        this.by = -1;
        if (f.burn <= 0) f.heat = 0;
      }
      if (f.rise > 0) { f.rise -= dt; if (this.rand() < dt * 9) this.debris.burst(f.p.x, 0.2, f.p.z, 1, 4, "dust", 0.5); continue; }
      if (f.state === "thrown") this.fall(f, dt);
      else if (f.state === "down") this.lie(f, dt);
      else if (f.golem > 0) this.march(f, dt);
      else this.advance(f, dt, alive);
      // Whatever is large or a fight turns on can't be knocked out of the field, where nobody could follow. The wagons drive out by themselves.
      if ((f.big || f.kind.thing) && f.hp > 0 && f.type !== "wagon") {
        const r = Math.hypot(f.p.x, f.p.z);
        if (r < EDGE) f.inside = true;
        else if (f.inside) (f.p.x *= EDGE / r), (f.p.z *= EDGE / r);
      }
    }
    for (const f of foes) if (f.gone) this.byId.delete(f.id);
    if (foes.some((f) => f.gone)) this.foes = foes.filter((f) => !f.gone);
    this.booms = this.booms.filter((b) => (b.left -= dt) > 0 || (this.burst(b.f), false));
    this.fly(dt, targets);
  }
  private large: Foe[] = [];

  /** A keg, a bomber or something volatile goes off. */
  private burst(f: Foe): void {
    const r = f.type === "keg" ? 5.6 : f.affix ? 7 : 3.9;
    this.by = f.by;
    this.told.boom(f.p.x, f.p.z, r, f);
    this.blast(f.p.x, f.p.z, r, 17, f.type === "keg" ? 110 : 60);
    this.by = -1;
    f.gone = true;
  }

  private turn = new THREE.Quaternion();
  private axis = new THREE.Vector3();
  private fall(f: Foe, dt: number): void {
    if (f.float > 0) f.float -= dt;
    else f.v.y -= GRAVITY * this.pull * dt;
    f.p.addScaledVector(f.v, dt);
    const w = f.spin.length();
    if (w > 0.01) f.q.premultiply(this.turn.setFromAxisAngle(this.axis.copy(f.spin).divideScalar(w), w * dt)).normalize();
    const low = 0.3 * f.size;
    if (f.p.y >= low || f.v.y >= 0) return;
    f.p.y = low;
    this.by = f.by;
    if (f.v.y < -11) this.hurt(f, f.crash), (f.crash = CRASH); // a hard landing
    if (f.size > 1.6 && f.v.y < -8) { // something that large comes down on somebody
      this.debris.burst(f.p.x, 0.4, f.p.z, 16, 11, "dust", 1.4, 1.2);
      for (const g of this.within(f.p.x, f.p.z, f.size * 1.7, 1)) if (g !== f && !g.big) this.hurt(g, 30), this.toss(g, (g.p.x - f.p.x) * 3, 7 + this.rand() * 4, (g.p.z - f.p.z) * 3);
    }
    if (f.fate) {
      const { fate } = f;
      f.fate = null;
      fate(f);
      if (f.gone || f.v.y > 0) return void (this.by = -1);
    }
    if (still(f) && f.v.y < -9) this.broke(f);
    this.by = -1;
    if (f.gone) return;
    if (f.v.y < -6) {
      if (this.rand() < 0.3) this.debris.burst(f.p.x, 0.2, f.p.z, 1, 3, "dust", 0.3, 0.7);
      f.v.set(f.v.x * 0.5, -f.v.y * 0.28, f.v.z * 0.5);
      f.spin.multiplyScalar(0.5);
      return;
    }
    f.state = "down";
    f.struck = false;
    f.lifter = "";
    f.p.y = 0.17 * f.size;
    f.timer = f.hp > 0 ? 0.9 + this.rand() * 0.9 : 1.6 + this.rand() * 1.6;
    f.poise = f.kind.poise;
    f.q.setFromEuler(new THREE.Euler(this.rand() < 0.5 ? Math.PI / 2 : -Math.PI / 2, this.rand() * 6.28, 0, "YXZ"));
  }

  private lie(f: Foe, dt: number): void {
    if (still(f) && f.hp > 0) return;
    f.timer -= dt;
    if (f.hp <= 0) {
      if (f.timer < 0.6) f.p.y -= dt * 1.2 * f.size;
      f.gone = f.timer <= 0;
    } else if (f.timer <= 0) {
      f.state = "up";
      f.p.y = 0;
      f.stun = 0.25;
      f.walk = 0;
    }
  }

  /** One on our side runs at the nearest of the others and knocks it flying. */
  private march(f: Foe, dt: number): void {
    f.golem -= dt;
    if (f.golem <= 0) {
      this.debris.burst(f.p.x, 0.8, f.p.z, 14, 7, f.coat === "clay" ? "clay" : "shade", 0.4, 1.1);
      f.gone = true;
      this.told.parted(f);
      return;
    }
    if ((f.stun -= dt) > 0) return;
    if (!f.foe || f.foe.hp <= 0 || f.foe.state !== "up" || this.rand() < dt * 2) {
      let least = 900;
      f.foe = null;
      for (const o of this.foes) {
        if (o.hp <= 0 || o.state !== "up" || o.rise > 0 || o.poise === Infinity) continue;
        const s = (o.p.x - f.p.x) ** 2 + (o.p.z - f.p.z) ** 2 + this.rand() * 8;
        if (s < least) (least = s), (f.foe = o);
      }
    }
    const o = f.foe, dx = o ? o.p.x - f.p.x : 0, dz = o ? o.p.z - f.p.z : 0, d = Math.hypot(dx, dz) || 1, near = d < 2 + (o ? wide(o) : 0), time = Math.min(1, f.kind.time);
    f.walk += ((o && !near && f.attack <= 0 ? 1 : 0) - f.walk) * Math.min(1, dt * 12);
    if (!o) return;
    f.yaw = Math.atan2(dx, dz);
    f.q.set(0, Math.sin(f.yaw / 2), 0, Math.cos(f.yaw / 2));
    if (!near && f.attack <= 0) {
      f.p.x += (dx / d) * 10.5 * dt;
      f.p.z += (dz / d) * 10.5 * dt;
      f.phase += (10.5 * dt) / f.kind.stride;
      return;
    }
    const was = f.attack, at = time * 0.45;
    f.attack = Math.max(0, f.attack) + dt * 1.8;
    if (was < at && f.attack >= at) {
      this.by = f.owner;
      for (const g of this.within(f.p.x + (dx / d) * 1.4, f.p.z + (dz / d) * 1.4, 1.9)) {
        this.hurt(g, 34);
        this.toss(g, (dx / d) * (9 + this.rand() * 6), 6 + this.rand() * 5, (dz / d) * (9 + this.rand() * 6));
      }
      this.by = -1;
    }
    if (f.attack > time) f.attack = -0.05;
  }

  /** Whom to go for: the nearest, though not changing its mind too readily. */
  private choose(f: Foe, alive: Target[]): Target | null {
    if (this.lure?.alive && f.seed < this.lure.share) return this.lure;
    if (f.after?.alive && this.rand() > 0.04) return f.after;
    let best: Target | null = null, least = Infinity;
    for (const t of alive) {
      const s = Math.hypot(t.p.x - f.p.x, t.p.z - f.p.z) - (t === f.after ? 4 : 0);
      if (s < least) (least = s), (best = t);
    }
    return best;
  }

  private advance(f: Foe, dt: number, alive: Target[]): void {
    if (f.hp <= 0) return this.toss(f, 0, 4, 0, 0.5);
    f.stun = Math.max(0, f.stun - dt);
    this.under(f);
    if (still(f)) { if (f.zone) this.cancel(f); return; }
    if (f.kind.thing && f.type !== "gilded") return; // someone else moves those that move
    const { kind } = f, to = (f.after = this.choose(f, alive)), fast = f.affix === "swift" ? 1.5 : 1;
    let dx = (to?.p.x ?? 0) - f.p.x, dz = (to?.p.z ?? 0) - f.p.z;
    const d = Math.hypot(dx, dz) || 1, near = (kind.near + kind.spread * f.seed) * (this.alone ? 0.5 : 1) + (this.lure && to === this.lure ? 1.4 : 0), busy = f.attack > 0;
    dx /= d;
    dz /= d;
    if (f.type === "gilded") {
      // Away from whoever is nearest, but round the field rather than off it.
      const out = Math.hypot(f.p.x, f.p.z) / 46, k = Math.max(0, out - 0.55) * 2.4;
      const ax = -dx - (f.p.x / 46) * k + dz * 0.35, az = -dz - (f.p.z / 46) * k - dx * 0.35, l = Math.hypot(ax, az) || 1;
      dx = ax / l;
      dz = az / l;
    } else if (f.burn > 0 && !f.big) { // on fire, it runs anywhere but here
      const way = f.seed * 40 + Math.sin(this.clock * 2.6 + f.seed * 90) * 1.7;
      dx = Math.sin(way);
      dz = Math.cos(way);
    }
    if (f.dash) {
      const go = Math.min(dt, f.dash.left);
      f.p.x += f.dash.x * go;
      f.p.z += f.dash.z * go;
      if (f.big) for (const g of this.within(f.p.x, f.p.z, 2.2, 1)) if (g !== f && !g.big) this.toss(g, f.dash.x * 0.4 + (this.rand() - 0.5) * 12, 6 + this.rand() * 5, f.dash.z * 0.4 + (this.rand() - 0.5) * 12);
      if ((f.dash.left -= dt) <= 0) f.dash = null;
    }
    // Make room for others, and wait behind anyone who has stopped; but blades push on through those who stand and shoot.
    let px = 0, pz = 0, held = false;
    const melee = blade(f), ci = Math.min(SIDE - 2, Math.max(1, Math.floor(f.p.x) + HALF)), cj = Math.min(SIDE - 2, Math.max(1, Math.floor(f.p.z) + HALF));
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (let k = this.first[i * SIDE + j]; k >= 0; k = this.next[k]) {
      const o = this.foes[k], x = f.p.x - o.p.x, z = f.p.z - o.p.z, s = Math.hypot(x, z);
      if (o === f || s > 1.25) continue;
      if (s < ROOM && !(f.big && !o.big)) {
        const push = s > 0.01 ? (ROOM - s) / s : 0;
        px += x * push + (s > 0.01 ? 0 : f.seed - 0.5);
        pz += z * push + (s > 0.01 ? 0 : 0.5 - f.seed);
      }
      if (!f.big && !o.going && !still(o) && (blade(o) || !melee) && -(x * dx + z * dz) > 0.6 * s) held = true;
    }
    for (const o of this.large) {
      if (o === f) continue;
      const x = f.p.x - o.p.x, z = f.p.z - o.p.z, s = Math.hypot(x, z) || 1, room = (o.size + (f.size > 1.3 ? f.size : 0.4)) * 0.62;
      if (s < room) (px += (x / s) * (room - s)), (pz += (z / s) * (room - s));
    }
    const go = this.charging && f.stun <= 0 && !f.dash && (f.type === "gilded" || (f.burn > 0 && !f.big) || (!!to && !busy && d > near + (f.going ? 0 : 0.35) && !(held && d < 40)));
    f.going = go;
    const speed = kind.speed * fast * (0.88 + 0.24 * f.seed) * (f.slow > 0 ? (f.big ? 0.6 : SLOW) : f.burn > 0 && !f.big ? 1.3 : 1), ease = Math.min(1, dt * 9);
    if (go) {
      f.p.x += dx * speed * dt;
      f.p.z += dz * speed * dt;
      f.phase += (speed * dt) / kind.stride;
    }
    f.p.x += px * ease * 0.5;
    f.p.z += pz * ease * 0.5;
    for (const t of alive) {
      const x = f.p.x - t.p.x, z = f.p.z - t.p.z, room = ELBOW_ROOM + wide(f);
      if (Math.abs(x) > room || Math.abs(z) > room) continue;
      const s = Math.hypot(x, z) || 1;
      if (s < room) (f.p.x += (x / s) * (room - s) * 0.5), (f.p.z += (z / s) * (room - s) * 0.5); // shouldered aside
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
    if (!(f.big && busy)) {
      const face = this.charging && (to || go) ? Math.atan2(dx, dz) : f.yaw;
      let dy = (face - f.yaw) % (Math.PI * 2);
      if (dy > Math.PI) dy -= Math.PI * 2;
      if (dy < -Math.PI) dy += Math.PI * 2;
      f.yaw += dy * (f.great === "wall" ? ease * 0.13 : f.big ? ease * 0.5 : ease);
    }
    f.q.set(0, Math.sin(f.yaw / 2), 0, Math.cos(f.yaw / 2));

    // Fight.
    if (kind.strike === "none") return;
    if (!this.charging || !to || f.stun > 0 || (f.burn > 0 && !f.big) || (!busy && (go || d > near + 0.6))) {
      if (f.attack > 0) this.cancel(f);
      return;
    }
    const was = f.attack, len = kind.time;
    f.attack += dt * (f.slow > 0 && !f.zone ? 0.6 : 1) * (f.zone ? 1 : fast);
    if (was <= 0 && f.attack > 0) this.begin(f, to, dx, dz, d);
    const at = len * kind.at;
    if (was < at && f.attack >= at) this.strike(f, to, dx, dz, d, near);
    if (f.attack > len) f.attack = -(kind.rest[0] + this.rand() * kind.rest[1]) / fast;
  }

  private power(f: Foe): number {
    return f.kind.hurt * this.harm * (f.kind.poise || f.kind.hurt > 12 ? 1 : COMMON) * (f.affix === "raging" && f.hp < f.most / 2 ? 2 : 1) * (f.affix ? 1.25 : 1);
  }

  /** The start of a blow: whatever is marked is marked now. */
  private begin(f: Foe, to: Target, dx: number, dz: number, d: number): void {
    const { kind } = f, time = kind.time * kind.at, yaw = Math.atan2(dx, dz), harm = this.power(f), of = f, big = f.size / kind.size;
    if (kind.strike === "smash") f.zone = this.danger.add({ shape: "disc", x: f.p.x + dx * 3.6, z: f.p.z + dz * 3.6, r: 4.4 * big, time, harm, of });
    else if (kind.strike === "sweep") f.zone = this.danger.add({ shape: "fan", x: f.p.x, z: f.p.z, r: 6.6 * big, half: 1.15, yaw, time, harm, of });
    else if (kind.strike === "lunge") f.zone = this.danger.add({ shape: "lane", x: f.p.x, z: f.p.z, r: 9.5, half: 0.9, yaw, time, harm, of });
    else if (kind.strike === "dash") f.zone = this.danger.add({ shape: "lane", x: f.p.x, z: f.p.z, r: 17, half: 1.9 * big, yaw, time, harm, of });
    else if (kind.strike === "bomb") f.zone = this.danger.add({ shape: "disc", x: f.p.x + dx * 0.8, z: f.p.z + dz * 0.8, r: 3.4, time, harm, of });
    else if (kind.strike === "mark") for (let i = 0; i < 3; i++) {
      const a = this.rand() * 6.283, r = i ? 2.4 + this.rand() * 2.6 : 0, x = to.p.x + Math.sin(a) * r, z = to.p.z + Math.cos(a) * r;
      this.danger.add({ shape: "disc", x, z, r: 2.5, time: time + 0.25 + i * 0.22, harm, land: () => { this.told.boom(x, z, 2.2, f); this.debris.burst(x, 0.4, z, 10, 13, "lava", 1); } });
    }
    else if (kind.strike === "quake") {
      // Down with both fists, and the ground goes on without it.
      const x = f.p.x + dx * 4.4, z = f.p.z + dz * 4.4;
      f.zone = this.danger.add({ shape: "disc", x, z, r: 4.6, time, harm, of });
      for (const [i, r] of [8.2, 12.6].entries()) this.danger.add({ shape: "ring", x, z, r, half: 1.1, time: time + 0.42 * (i + 1), harm: harm * 0.7, of, land: () => { for (let k = 0; k < r * 2; k++) { const a = (k / r) * 3.1416; this.debris.burst(x + Math.sin(a) * r, 0.3, z + Math.cos(a) * r, 1, 9, k % 2 ? "rubble" : "dust", 0.6); } } });
    } else if (kind.strike === "ram") f.zone = this.danger.add({ shape: "lane", x: f.p.x, z: f.p.z, r: 19, half: 2.2, yaw, time, harm, of });
    else if (kind.strike === "reap") {
      f.zone = this.danger.add({ shape: "fan", x: f.p.x, z: f.p.z, r: 8, half: 1.5, yaw, time, harm, of });
      // What the scythe opens runs on across the ground.
      for (const off of [-0.5, 0, 0.5]) { const a = yaw + off; this.danger.add({ shape: "lane", x: f.p.x + Math.sin(a) * 8, z: f.p.z + Math.cos(a) * 8, r: 13, half: 0.95, yaw: a, time: time + 0.5, harm: harm * 0.7, of, land: (o) => { for (let k = 0; k < 13; k += 1.6) this.debris.burst(o.x + Math.sin(a) * k, 0.3, o.z + Math.cos(a) * k, 2, 10, "shade", 0.6, 1.2); } }); }
    } else if (kind.strike === "chain") f.zone = this.danger.add({ shape: "lane", x: f.p.x, z: f.p.z, r: 21, half: 1, yaw, time, harm, of, caught: (p) => this.hook(f, p) });
    if (f.zone) f.yaw = yaw;
    void d;
  }

  private strike(f: Foe, to: Target, dx: number, dz: number, d: number, near: number): void {
    const { kind } = f, harm = this.power(f), s = Math.sin(f.yaw), c = Math.cos(f.yaw);
    f.zone = null;
    if (kind.strike === "blade") { if (d < near + 0.8 && to.mine) to.hurt(harm); }
    else if (kind.strike === "arrow" || kind.strike === "bolt" || kind.strike === "fire") {
      const arrow = kind.strike === "arrow", fire = kind.strike === "fire", miss = arrow ? 2.4 : fire ? 1.6 : 0.5, time = kind.strike === "bolt" ? d / 13 : fire ? 0.8 + d / 30 : 0.55 + d / 34, lead = this.rand() < 0.45 ? time * (0.4 + this.rand() * 0.6) : 0; // some aim where they are going
      const shot: Shot = {
        from: new THREE.Vector3(f.p.x + dx * (arrow ? 0.7 : 1.2), (arrow ? 1.75 : 2) * f.size, f.p.z + dz * (arrow ? 0.7 : 1.2)),
        to: new THREE.Vector3(to.p.x + lead * (to.going?.x ?? 0) + (this.rand() - 0.5) * miss * 2, 1, to.p.z + lead * (to.going?.y ?? 0) + (this.rand() - 0.5) * miss * 2), t: 0, time, kind: kind.strike, harm,
      };
      this.shots.push(shot);
      if (fire) this.danger.add({ shape: "disc", x: shot.to.x, z: shot.to.z, r: 1.9, time, harm });
    } else if (kind.strike === "bomb") {
      f.by = -1;
      f.hp = 0;
      this.kills++;
      this.told.slain(f, -1, true);
      this.booms.push({ f, left: 0 });
    } else if (kind.strike === "smash") {
      const x = f.p.x + s * 3.6, z = f.p.z + c * 3.6;
      this.debris.burst(x, 0.5, z, 26, 12, "rubble", 1.6, 1.3);
      this.debris.burst(x, 0.3, z, 26, 14, "dust", 1.4, 1.2);
      this.stage.motion.shake = Math.max(this.stage.motion.shake, 0.35);
      for (const g of this.within(x, z, 3.6)) if (g !== f && !g.big) this.toss(g, (g.p.x - x) * 3, 8 + this.rand() * 5, (g.p.z - z) * 3);
    } else if (kind.strike === "sweep") {
      for (const g of this.cone(f.p.x, f.p.z, f.yaw, 1, 5.5)) if (g !== f && !g.big) this.toss(g, c * 12 + s * 4, 6 + this.rand() * 4, -s * 12 + c * 4);
      this.debris.burst(f.p.x + s * 4, 0.4, f.p.z + c * 4, 14, 12, "dust", 2, 1);
    } else if (kind.strike === "quake") {
      const x = f.p.x + s * 4.4, z = f.p.z + c * 4.4;
      this.debris.burst(x, 0.5, z, 34, 14, "rubble", 2, 1.5);
      this.debris.burst(x, 0.3, z, 30, 16, "dust", 1.8, 1.3);
      this.stage.motion.shake = Math.max(this.stage.motion.shake, 0.5);
      for (const g of this.within(x, z, 5)) if (g !== f && !g.big) this.toss(g, (g.p.x - x) * 3, 9 + this.rand() * 6, (g.p.z - z) * 3);
    } else if (kind.strike === "ram") {
      f.dash = { x: s * 36, z: c * 36, left: 0.5 };
      this.debris.burst(f.p.x, 0.4, f.p.z, 24, 12, "dust", 1.2, 1.4);
    } else if (kind.strike === "reap") {
      for (const g of this.cone(f.p.x, f.p.z, f.yaw, 1.3, 7)) if (g !== f && !g.big) this.toss(g, c * 12 + s * 4, 6 + this.rand() * 4, -s * 12 + c * 4);
      this.debris.burst(f.p.x + s * 4, 0.6, f.p.z + c * 4, 20, 14, "shade", 2.6, 1.2);
    } else if (kind.strike === "chain") this.stage.motion.shake = Math.max(this.stage.motion.shake, 0.2);
    else if (kind.strike === "lunge") f.dash = { x: s * 42, z: c * 42, left: 0.2 };
    else if (kind.strike === "dash") {
      f.dash = { x: s * 34, z: c * 34, left: 0.48 };
      this.debris.burst(f.p.x, 0.4, f.p.z, 20, 12, "dust", 1, 1.3);
    } else if (kind.strike === "ward") this.shield(f, 9, 12);
    else if (kind.strike === "raise") this.told.raise(f);
  }

  /** Somebody is on the end of a chain. */
  hook: (f: Foe, p: Prey) => void = () => {};

  /** Send whatever is in the air ahead back where it came from. */
  turnBack(x: number, z: number, angle: number, half: number, far: number, by: number): void {
    for (const s of this.shots) {
      if (s.by !== undefined) continue;
      const k = s.t / s.time, px = s.from.x + (s.to.x - s.from.x) * k - x, pz = s.from.z + (s.to.z - s.from.z) * k - z, d = Math.hypot(px, pz);
      if (d > far || Math.abs(((Math.atan2(px, pz) - angle + 9.4248) % 6.2832) - 3.1416) > half) continue;
      const at = new THREE.Vector3().lerpVectors(s.from, s.to, k).setY(1.6);
      Object.assign(s, { to: s.from.clone().setY(1), from: at, t: 0, time: Math.max(0.2, d / 40), by });
    }
  }
  /** One more shade for a hero, out of the ground. Every page raises its own. */
  shade(x: number, z: number, seconds: number, owner: number, type: KindId = "rattler"): Foe {
    return this.add(this.shadeId--, type, x, z, this.rand() * 6.283, { golem: seconds, owner, hp: 0, coat: "shade", coated: 99, stun: 0.2 });
  }
  private shadeId = -2;

  /** Put wards on those round about. */
  shield(f: Foe, r: number, n: number): void {
    const over = this.within(f.p.x, f.p.z, r).filter((g) => g !== f && g.hp > 0 && !g.kind.thing).slice(0, n);
    for (const g of over) g.ward = 5;
    this.told.ward(f, over);
  }

  private fly(dt: number, targets: Target[]): void {
    this.arrows.count = 0;
    const p = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), ahead = new THREE.Vector3(0, 0, 1);
    this.shots = this.shots.filter((s) => {
      s.t += dt;
      const k = s.t / s.time, bolt = s.kind === "bolt", arc = bolt ? 0 : s.time * s.time * 11 * 0.5;
      if (k >= 1) {
        if (s.kind === "fire") this.debris.burst(s.to.x, 0.5, s.to.z, 9, 9, "lava", 0.7);
        if (s.by !== undefined) {
          this.by = s.by;
          for (const f of this.within(s.to.x, s.to.z, 1.8, 2).slice(0, 3)) this.hurt(f, 60), this.toss(f, d.copy(s.to).sub(s.from).x * 0.5, 7, d.z * 0.5);
          this.by = -1;
        } else if (s.kind !== "fire") for (const t of targets) if (t.alive && t.mine && Math.hypot(t.p.x - s.to.x, t.p.z - s.to.z) < (bolt ? 1.5 : 1)) t.hurt(s.harm);
        if (bolt) this.debris.burst(s.to.x, 0.8, s.to.z, 3, 4, "rubble", 0.3);
        return false;
      }
      p.lerpVectors(s.from, s.to, k);
      p.y += arc * 4 * k * (1 - k);
      d.copy(s.to).sub(s.from).setY(s.to.y - s.from.y + arc * 4 * (1 - 2 * k)).normalize();
      if (s.kind !== "arrow") for (let i = 0; i < 3; i++) this.debris.chunks.put({ x: p.x - d.x * i * 0.5, y: p.y - d.y * i * 0.5, z: p.z - d.z * i * 0.5 }, (bolt ? 0.95 : 1.25) - i * 0.26, q.identity(), bolt ? BOLT : FIRE, 1);
      else this.arrows.put(p, 1, q.setFromUnitVectors(ahead, d), CLEAN);
      return true;
    });
    this.arrows.flush();
  }

  /** Write the place and pose of everyone in view, then of those who only cast a shadow into it. */
  draw(sight: (p: THREE.Vector3) => Sight): void {
    for (const d of this.draws.values()) d.count = 0;
    this.bases.begin();
    const at = new THREE.Vector3(), middle = new THREE.Vector3(), shadows: Foe[] = [], bright: RGB = [1, 1, 1];
    const put = (f: Foe, seen: boolean) => {
      const kit = this.kits.get(skin(f))!, { kind } = f, hit = Math.max(0, f.attack) / kind.time, poised = f.kind.thing && f.type !== "gilded";
      const [move, part]: [Move, number] =
        poised ? ["parade", 0]
        : f.knelt > 0 ? ["guard", 0]
        : f.state === "thrown" ? ["flail", still(f) ? f.seed : this.clock * 1.8 + f.seed]
        : f.state === "down" ? ["fallen", f.seed * 0.999]
        : f.walk > 0.5 ? ["run", f.phase]
        : hit > 0 ? ["attack", Math.min(hit, 0.999)]
        : [this.charging ? "guard" : "parade", still(f) ? f.seed : this.clock * 0.38 + f.seed];
      const clip = kit.clips[move], frame = clip.row + Math.floor((((part % 1) + 1) % 1) * clip.frames);
      at.copy(f.p);
      if (f.state !== "up") at.sub(middle.set(0, MIDDLE * f.size, 0).applyQuaternion(f.q));
      if (f.rise > 0) at.y -= Math.min(2.1, f.rise * 2.6) * f.size;
      if (f.knelt > 0) at.y -= 0.62 * f.size * Math.min(1, (KNEEL - f.knelt) * 2.5, f.knelt * 1.6);
      const charge = move === "attack" && kind.strike !== "blade" && hit < kind.at + 0.06 ? hit / kind.at : f.big ? 0.12 : 0.06;
      const tint = f.knelt > 0 ? COATS.shade : f.coat ? COATS[f.coat] : f.burn > 0 ? AFLAME : f.ward > 0 ? WARDED : f.affix === "raging" && f.hp < f.most / 2 ? ANGRY : CLEAN;
      // A red circle, and brighter colours, for whoever is on their feet and can hurt a hero: not the fallen, those in
      // the air, or things.
      const threat = f.hp > 0 && f.state === "up" && !f.kind.thing && f.knelt <= 0;
      if (threat && seen && f.rise <= 0) this.bases.put(f.p.x, f.p.z, CIRCLE * f.size);
      for (let i = 0; i < 3; i++) bright[i] = tint[i] * (threat ? LIFT : 1);
      this.draws.get(skin(f))!.put(at, (0.97 + 0.06 * f.seed) * f.size, f.q, bright, f.flash > 0 ? (f.big ? 0.4 : 0.75) : still(f) || f.coat === "shade" ? -1 : 0, f.seed, frame, f.golem > 0 ? 1 : charge);
    };
    for (const f of this.foes) {
      if (f.veil > 0) continue;
      const how = sight(f.p);
      if (how === Sight.Seen) put(f, true);
      else if (how === Sight.Shadow) shadows.push(f);
    }
    const seen = [...this.draws.values()].map((d) => d.count);
    this.bases.end();
    for (const f of shadows) put(f, false);
    [...this.draws.values()].forEach((d, i) => d.flush(seen[i]));
  }

  /** One of a kind that is not on the field, to be looked at. */
  model(type: KindId): Foe {
    const f = this.add(-1, type, 0, 0, 0);
    this.foes.pop();
    this.byId.delete(f.id);
    return f;
  }
  /** Draw that one, or nobody, in place of everyone here. */
  drawOnly(f: Foe | null, ready: boolean, dt: number): void {
    const { foes, charging } = this;
    this.clock += dt;
    this.foes = f ? [f] : [];
    this.charging = ready;
    this.draw(() => Sight.Seen);
    this.foes = foes;
    this.charging = charging;
  }

  /** Give one more health, a name and something to be known by. */
  crown(f: Foe, affix: Affix, name: string, toughness: number): void {
    f.affix = affix;
    f.name = `${name} ${AFFIXES[affix].name}`;
    f.big = true;
    f.size = f.kind.size * (f.kind.poise ? 1.25 : 1.6);
    f.most = f.hp = toughness;
    f.poise = Math.max(f.kind.poise, 60);
  }
}
