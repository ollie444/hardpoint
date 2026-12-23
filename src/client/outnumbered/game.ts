// The fight as this page runs it: the stage, the horde, the boss, the heroes and what goes on between them. It knows
// nothing of menus, keys or the network; those reach in through `fighters`, `bring`, `lead` and the rest.

import * as THREE from "three";
import { hex, rng, type RGB } from "../pixel3d/models";
import * as GL from "../pixel3d/shaders";
import { calm, createStage, u, type Look } from "../pixel3d/stage";
import { Barrage, type Salvo } from "./barrage";
import { Battle, type Bring } from "./battle";
import { BOOK, type Row } from "./book";
import { nobody, type Boss, type BossId, type Lair, type Moved } from "./boss";
import { Combos } from "./combos";
import { Danger } from "./danger";
import { Arcs, Cards, Debris, Pools, Props, Ribbons, Spikes, view } from "./effects";
import { Fighter, SKILLS } from "./fighter";
import { FLAME, ORB, SPARK, SPLASH, VAPOUR } from "./gl";
import { Hero, HeroArt, type Tales } from "./hero";
import { CAST_IDS } from "./chains";
import type { SpellId } from "./spells";
import type { ElementId, HeroId } from "./heroes";
import { Horde, plates, still, type Foe } from "./horde";
import { FIELD, Land } from "./land";
import { Perks } from "./perks";
import type { LandId } from "./run";
import { isBeast } from "./beasts";
import { Monster } from "./beasts/monster";
import { Titan } from "./titan";
import { Lich, Prince, Warchief } from "./warlords";
import { INKS, type World } from "./world";
import { signedBy } from "./spells";

/** Who sits where: a hero, played on some page by a person or by the computer. */
export interface Seat { slot: number; id: HeroId; label: string; page: string; bot: boolean; skill?: SpellId; move?: SpellId }
/** Something lying about to be picked up. */
interface Drop { kind: "heart"; x: number; z: number; t: number; vx: number; vz: number; y: number; vy: number }
/** Things that have happened which the other pages must hear of. */
export type Tidings =
  | ["s", Bring] | ["w", 0 | 1] | ["m", Moved] | ["b", BossId, number, number, number, number] | ["r"]
  | ["c", number, number, ElementId, number, number] | ["x", number, number, number, number, number, number, number] | ["k", number, ...number[]] | ["v", Salvo];
/** What the screens show as it happens. */
export interface Show {
  combo(row: Row, by: ElementId, at: { x: number; y: number; z: number } | null, owner: number, link: boolean): void;
  caught(n: number, how: string): void;
  word(text: string, at: { x: number; y: number; z: number } | null, ink: string): void;
  shot(text: string): void;
  flash(): void;
  hurt(slot: number, n: number, big: boolean): void;
  fell(slot: number): void;
  rose(slot: number): void;
  gold(slot: number, n: number): void;
}

const vec4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4()), vec3s = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());
/** Gold for each kill, times what the kill is worth. */
const COIN = 0.3;
const SPOTS: [number, number][] = [[0, 0], [-3.4, 1.6], [3.4, 1.6], [0, 4]];
const COLD: RGB = hex("#5ff5d8"), IRON: RGB = hex("#9aa2b8");
/** What is heard when one of the small ones goes down. */
const FALLS: Record<LandId, string> = { greenwood: "fallGoblin", barrows: "fallBone", road: "fallSteel", gate: "fallImp" };
const HEAL: RGB = hex("#7dffa0"), LEAF: RGB = hex("#d8ffe0");

export class Game {
  readonly marks = {
    uPoolLine: u(vec4s(GL.MAX_POOLS)), uPoolLook: u(vec4s(GL.MAX_POOLS)), uStorm: u(vec4s(GL.MAX_STORMS)), uAim: u(new THREE.Vector4()), uInk: u(new THREE.Vector3(1, 1, 1)),
    uHero: u(vec3s(GL.MAX_HEROES)), uInks: u(vec3s(GL.MAX_HEROES)), uZone: u(vec4s(GL.MAX_ZONES)), uZoneLook: u(vec4s(GL.MAX_ZONES)), uGlobe: u(new THREE.Vector4()), uSweepAt: u(new THREE.Vector2()), uSweep: u(new THREE.Vector4()),
  };
  readonly look: Look = { x: 0, z: 16, angle: 0.42, zoom: 1.3 };
  readonly settings = { pixels: 0, lock: 2, outlines: true };
  readonly stage;
  readonly land: Land;
  readonly art: HeroArt;
  readonly world: Omit<World, "hero" | "build" | "aim" | "ready" | "rest">;
  readonly horde: Horde;
  readonly danger: Danger;
  readonly combos: Combos;
  readonly perks: Perks;
  readonly battle: Battle;
  readonly barrage: Barrage;
  readonly glow: THREE.Vector4;
  /** By slot, with gaps. */
  fighters: (Fighter | undefined)[] = [];
  private pool: Fighter[] = [];
  /** This page decides who arrives, what bosses do and when it is over. */
  host = true;
  /** Second chances left, for the whole party. */
  lives = 1;
  start = { x: 0, z: 16 };
  /** Where the last of them that mattered fell. */
  last: { x: number; z: number } | null = null;
  /** Runs slower than the clock for a moment. */
  slow = 0;
  show!: Show;
  tell: (t: Tidings) => void = () => {};
  sound: World["sound"] = () => {};
  /** Kills since they were last told of, by hero. */
  private slain = new Map<number, number[]>();
  private bosses = new Map<BossId, Boss>();
  private lead_: Boss;
  private drops: Drop[] = [];
  private shades = 0;
  private ring = 9;
  private scar = 0;
  readonly lair: Lair;

  constructor(canvas: HTMLCanvasElement) {
    const stage = (this.stage = createStage(canvas, new THREE.Vector2(0, -8), this.settings, this.look, { groundVert: GL.earthVert, groundFrag: GL.earthFrag, ground: this.marks }));
    this.land = new Land(stage);
    this.glow = this.marks.uGlobe.value;
    const debris = new Debris(stage), cards = new Cards(stage), ribbons = new Ribbons(stage), pools = new Pools(stage), danger = (this.danger = new Danger(stage)), horde = (this.horde = new Horde(stage, debris, danger, 700));
    this.art = new HeroArt(stage);
    const { motion } = stage, me = this, rand = rng(2024);
    this.world = {
      stage, horde, heroes: [], danger, debris, cards, ribbons, pools, arcs: new Arcs(), spikes: new Spikes(stage), props: new Props(stage), combos: null!, rand,
      get boss() { return me.lead_; },
      shake: (n) => { motion.shake = Math.max(motion.shake, n * (view.others ? 0.4 : 1) * [1, 0.75, 0.4][view.calm]); },
      ring: (x, z, r) => { stage.ground.uRing.value.set(x, z, r, 1); this.ring = 0; },
      crater: (x, z, r) => { stage.ground.uDecal.value[this.scar++ % GL.MAX_DECALS].set(x, z, r, 1); },
      shade: (x, z, r, dark) => { if (this.shades < GL.MAX_STORMS) this.marks.uStorm.value[this.shades++].set(x, z, r, dark); },
      caught: (n, how) => { if (n > 4) this.show.caught(n, how); },
      flash: () => { if (!calm && view.calm < 2 && !view.others) this.show.flash(); },
      sound: (name, x, z, loud) => this.sound(name, x, z, loud),
    };
    this.lair = {
      stage, horde, debris, cards, arcs: this.world.arcs, spikes: this.world.spikes, pools, danger, shake: this.world.shake, ring: this.world.ring, crater: this.world.crater, sound: this.world.sound,
      host: () => this.host, call: (who, x, z, how) => this.battle.call(who, x, z, how), begun: (m) => this.tell(["m", m]), shot: (text) => this.show.shot(text),
    };
    this.lead_ = nobody(this.lair);
    this.combos = this.world.combos = new Combos(this.world);
    this.perks = new Perks(this);
    this.battle = new Battle(this);
    this.barrage = new Barrage(this.world);
    this.join();
  }

  /** Who hears of what. */
  private join(): void {
    const { horde, combos, perks, world } = this;
    horde.mine = (by) => (by < 0 ? this.host : !!this.fighters[by]?.hero.mine);
    horde.weigh = (f, n, by) => perks.strike(f, n, by);
    horde.told = {
      slain: (f, by, here) => {
        if (here) this.count(by, f.id);
        this.purse(f);
        perks.slain(f, by, here);
        this.battle.slain(f);
        if (f.big || f.kind.thing) (this.last = { x: f.p.x, z: f.p.z }), f.big && !f.kind.thing && world.sound("fall", f.p.x, f.p.z);
        else if (Math.random() < 0.75) world.sound(FALLS[this.land.now ?? "greenwood"], f.p.x, f.p.z, 0.75 + Math.random() * 0.35);
        if (f.affix === "volatile") this.danger.add({ shape: "disc", x: f.p.x, z: f.p.z, r: 7, time: 0.55, harm: 30 * horde.harm });
      },
      boom: (x, z, r, f) => this.boom(x, z, r, f),
      raise: (f) => { world.sound("rise", f.p.x, f.p.z, 0.8); this.battle.call({ rattler: 9 }, f.p.x, f.p.z, "rise"); },
      ward: (f, over) => {
        world.sound("ward", f.p.x, f.p.z, 0.6);
        for (const o of over.slice(0, 12)) world.arcs.add({ x: f.p.x, y: 2.2 * f.size, z: f.p.z }, { x: o.p.x, y: 1.2, z: o.p.z }, 0.3, 0.3, 0.25, [0.5, 1, 0.45]);
      },
      parted: (f) => perks.parted(f),
      harmed: (f, _n, by, coef, of) => { const who = this.fighters[by]; if (who?.hero.mine) who.triggers.harmed(f, coef, of, horde.main, perks.keen); },
      knelt: (f) => {
        world.cards.burst(FLAME, f.p.x, 1.6, f.p.z, 30, 14, 1, 0.8, { tint: COLD, fall: -5, drag: 2 }, 1.2);
        world.sound("fall", f.p.x, f.p.z, 0.8);
        this.show.word("Down. Now the other", { x: f.p.x, y: 6, z: f.p.z }, "#7ff5e0");
      },
      risen: (f) => { world.cards.burst(FLAME, f.p.x, 1, f.p.z, 40, 20, 1.2, 0.8, { tint: COLD, fall: -8, drag: 2 }, 1.2); world.sound("rise", f.p.x, f.p.z, 1.1); this.show.word("It rises again", { x: f.p.x, y: 6, z: f.p.z }, "#7ff5e0"); },
      shed: (f) => { world.debris.burst(f.p.x, 3.4, f.p.z, 34, 16, "rubble", 1.6, 1.8); world.shake(0.45); world.sound("shatter", f.p.x, f.p.z, 1.2); this.show.word(plates(f) > 1 ? "A plate breaks" : "Its hide is bare", { x: f.p.x, y: 6, z: f.p.z }, "#ffd98a"); },
    };
    horde.where = (by) => this.fighters[by]?.hero.p ?? null;
    horde.hook = (f, p) => {
      const h = p as Hero;
      if (h.bound || h.high > 0.5) return;
      h.bound = { by: f, left: 5, from: f.hp };
      world.sound("wound", h.p.x, h.p.z, 1);
      this.show.word(this.alone ? "Chained! Hurt the Warden, or roll again and again" : "Chained! Hurt the Warden to break it", { x: h.p.x, y: 3.6, z: h.p.z }, "#ff9a5c");
    };
    combos.told = (row, by, f, owner, link) => {
      const who = this.fighters[owner];
      perks.combo(`${row}.${by}`, !!BOOK[row][by].bad, f, owner, link);
      if (who?.hero.mine && !who.hero.bot) this.show.combo(row, by, f ? { x: f.p.x, y: f.p.y + 2.6, z: f.p.z } : null, owner, link);
    };
    combos.tune = (owner, skill) => { const b = this.fighters[owner]?.hero.build, id = skill && signedBy(skill)?.id; return b ? { area: 0.85 + b.stat.area, damage: (1 + b.stat.power * 0.6) * (1 + b.stat.combo) * (id ? b.burst(id) : 0.85) } : { area: 1, damage: 1 }; };
    combos.rate = (owner, spell) => this.fighters[owner]?.hero.build.rate(spell) ?? 1;
    combos.linked = (owner) => (this.fighters[owner]?.hero.build.relic("bracelet") ? 3 : 1.5);
    combos.sticks = (owner) => !!this.fighters[owner]?.hero.build.has("stubborn") && Math.random() < 0.34;
  }

  private tales: Tales = {
    hurt: (h, n, big) => { const f = this.fighters[h.slot]!; this.perks.hurt(f, n, big); this.show.hurt(h.slot, n, big); if (big) this.world.shake(0.45); this.world.sound(big ? "wound" : "nick", h.p.x, h.p.z, big ? 1 : 0.5); },
    dodged: (h) => { const f = this.fighters[h.slot]!; this.perks.dodged(f); if (!h.bot) this.show.word("Perfect dodge", { x: h.p.x, y: 3.4, z: h.p.z }, "#ffe98a"); if (!h.bot && this.alone) this.slow = 0.35; },
    fell: (h) => { this.show.fell(h.slot); this.world.sound("fallen", h.p.x, h.p.z, 1.2); this.world.shake(0.7); },
    rolled: (h, from) => { const f = this.fighters[h.slot]; if (f) this.perks.rolled(f, from); },
    saved: (h, by) => { this.perks.saved(this.fighters[h.slot]!, by); this.show.word(by === "undying" ? "Undying" : "The feather burns", { x: h.p.x, y: 3.6, z: h.p.z }, "#ff9a5c"); },
  };
  /** Nobody else is playing, on this page or any other, so time is theirs to bend. */
  get alone(): boolean { return this.fighters.filter((f) => f && !f.hero.bot).length < 2; }

  // ---- the party ----

  seat(seats: Seat[], me: string): void {
    this.fighters = [];
    for (const f of this.pool) f?.reset(); // whoever leaves takes their storms along
    for (const s of seats) {
      let f = this.pool[s.slot];
      if (!f) {
        f = this.pool[s.slot] = new Fighter(this.world, new Hero(s.slot, s.id, this.tales));
        f.puff = (n, speed) => this.puff(this.pool[s.slot], n, speed);
        f.chained = (d) => this.tell(["x", s.slot, CAST_IDS.indexOf(d.id), Math.round(d.x * 10) / 10, Math.round(d.z * 10) / 10, Math.round(d.yaw * 100) / 100, d.n, Math.min(99, d.deep)]);
        f.told = (skill, of, at) => this.tell(["c", s.slot, SKILLS.indexOf(skill), of, Math.round(at.x * 10) / 10, Math.round(at.z * 10) / 10]);
      }
      const { hero } = f;
      hero.become(s.id, s.skill, s.move);
      Object.assign(f, { auto: [false, false, false], charge: 0, gold: 0, kills: 0, combos: 0, links: 0, best: 0 });
      hero.feathers = 0;
      this.fighters[s.slot] = f;
      this.claim(s, me);
      this.marks.uInks.value[s.slot].set(...hex(INKS[hero.who.element]));
    }
    this.world.heroes.splice(0, 9, ...this.fighters.filter((f): f is Fighter => !!f).map((f) => f.hero));
    this.art.begin();
  }
  /** Somebody has come to a seat, or left it. */
  claim(s: Seat, me: string): void {
    const f = this.fighters[s.slot];
    if (!f) return;
    const { hero } = f, mine = s.page === me;
    if (mine && !hero.mine) hero.far = null;
    Object.assign(hero, { mine, bot: s.bot, page: s.page, label: s.label });
    f.seen = mine && !s.bot;
  }

  // ---- a fight ----

  /** Clear everything away and lay the next one out. */
  begin(plan: Parameters<Battle["begin"]>[0]): void {
    const { stage, horde } = this;
    horde.clear();
    horde.charging = true;
    this.lead_.reset();
    this.lead_ = nobody(this.lair);
    this.danger.clear();
    this.barrage.clear();
    this.world.pools.clear();
    this.world.spikes.clear();
    this.world.cards.clear();
    this.combos.reset();
    this.perks.reset();
    this.drops = [];
    this.last = null;
    this.slow = 0;
    this.slain.clear();
    for (const d of stage.ground.uDecal.value) d.set(0, 0, 0, 0);
    this.land.dress(plan.land, plan.seed % 1000 + plan.act * 100 + plan.stop);
    this.place();
    this.battle.begin(plan);
    for (const f of this.fighters) if (f?.hero.mine && f.hero.build.relic("salve")) f.hero.heal(90), (f.hero.shield = 60);
  }
  /** Everyone back to where they start. */
  place(): void {
    const all = this.world.heroes;
    for (const h of all) { const [x, z] = SPOTS[all.length === 1 ? 0 : all.length === 2 ? all.indexOf(h) + 1 : all.indexOf(h)]; h.reset(this.start.x + x, this.start.z + z); }
    for (const f of this.fighters) f?.reset(), f?.aim.set(f.hero.p.x, 0, f.hero.p.z - 10);
  }

  /** The ring that runs out from a heavy blow. */
  ripple(dt: number): void {
    const { value } = this.stage.ground.uRing;
    this.ring += dt;
    value.z += dt * 24;
    value.w = Math.max(0, 1 - this.ring / 0.45);
  }

  /** Whoever goes by that name, made the first time they are asked for. */
  bossOf(id: BossId): Boss {
    let b = this.bosses.get(id);
    if (!b) this.bosses.set(id, (b = isBeast(id) ? new Monster(id, this.lair) : id === "titan" ? new Titan(this.lair) : id === "warchief" ? new Warchief(this.lair) : id === "lich" ? new Lich(this.lair) : new Prince(this.lair)));
    return b;
  }

  /** Some of the enemy arrive, on every page alike. */
  bring(b: Bring, told = true): void {
    const { horde, battle, world } = this;
    if (!world || !(b.n > 0 && b.n <= 60)) return;
    battle.nextId = Math.max(battle.nextId, b.id + b.n);
    if (b.id === 1) battle.started = true;
    if (b.m) battle.marks.push(b.id);
    const some = horde.spawn(b.id, b.t, b.n, b.x, b.z, b.yaw, b.f ?? 5, b.r ?? 0);
    for (const f of some) if (b.a) horde.crown(f, b.a, b.nm ?? "", b.h);
      else if (f.type !== "keg") f.hp = f.most = f.most * b.h;
    if (some[0]?.great === "twin" && some.length > 1) (some[0].pair = some[1].id), (some[1].pair = some[0].id);
    if (some[0]?.great) this.show.shot(some[0].kind.name), world.sound("horn", b.x, b.z, 1.2);
    if (b.r && !f0(some)?.kind.thing) world.debris.burst(b.x, 0.4, b.z, 20, 8, "dust", 3), world.sound("rise", b.x, b.z, 0.5);
    if (b.t === "gilded") this.show.shot("A gilded goblin! Don't let it get away"), world.sound("coin", b.x, b.z, 1.2);
    if (told && this.host) this.tell(["s", b]);
  }
  lead(id: BossId, x: number, z: number, yaw: number, health: number, told = true): void {
    this.battle.led = true;
    const b = this.bossOf(id);
    b.weigh = (n, by) => this.perks.weigh(n, by, true);
    if (this.lead_ !== b) this.lead_.reset();
    this.lead_ = b;
    b.reset();
    b.rise(x, z, yaw, health);
    b.par = health / Math.max(1, this.fighters.filter(Boolean).length) / 75;
    this.show.shot(b.name);
    if (told && this.host) this.tell(["b", id, Math.round(x * 10) / 10, Math.round(z * 10) / 10, Math.round(yaw * 100) / 100, health]);
  }

  private count(by: number, id: number): void {
    if (id < 0) return;
    const list = this.slain.get(by) ?? [];
    list.push(id);
    this.slain.set(by, list);
  }
  /** Send word of the dead. */
  flush(): void {
    for (const [by, ids] of this.slain) for (let i = 0; i < ids.length; i += 60) this.tell(["k", by, ...ids.slice(i, i + 60)]);
    this.slain.clear();
  }

  /** Everyone gets paid for everything. */
  private purse(f: Foe): void {
    if (f.type === "keg") return;
    const base = f.type === "gilded" ? 40 : f.great ? 34 : f.type === "wagon" ? 24 : f.affix ? 14 : f.kind.worth * COIN, big = base > 13 && !!(f.affix || f.great || f.kind.thing);
    // The first few hundred carry most of it, so that waiting about for more of them to come does not pay.
    for (const w of this.fighters) if (w?.hero.mine) {
      const n = big ? base : base / (1 + w.paid / 80) ** 2, got = n * (1 + w.hero.build.stat.gold) * w.fury.gold * (this.battle.plan?.twist === "swarm" ? 1.25 : 1);
      if (!big) w.paid += n;
      w.gold += got;
      if (big) this.show.gold(w.hero.slot, Math.round(got));
    }
    if (big) this.world.debris.burst(f.p.x, 1.4, f.p.z, 40, 13, "coin", 0.8, 1.2), this.world.sound("coin", f.p.x, f.p.z, 1.2);
    else if (Math.random() < 0.16) this.world.debris.burst(f.p.x, 1, f.p.z, 1, 7, "coin", 0.3);
  }
  drop(kind: "heart", x: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283; if (this.drops.length < 40) this.drops.push({ kind, x, z, t: 0, vx: Math.sin(a) * 4, vz: Math.cos(a) * 4, y: 1, vy: 8 }); }
  }

  /** A keg, a bomber or a marked spot goes off. */
  private boom(x: number, z: number, r: number, f: Foe): void {
    const { cards, debris, sound, shake, pools, crater } = this.world, demon = f.type === "tormentor", tint = demon ? hex("#ff9a5c") : undefined;
    cards.burst(FLAME, x, 0.9, z, 8 + r * 5, 9 + r * 2.4, 0.7 + r * 0.12, 0.5, { grow: 0.9, drag: 3.4, tint }, r * 0.2);
    debris.burst(x, 0.5, z, 6 + r * 2, 13, "rubble", 0.6);
    if (r > 3) cards.burst(VAPOUR, x, 1.4, z, 9, 6, 1, 0.9, { grow: 1.2, drag: 2, see: 0, tint: [0.3, 0.27, 0.3] }, 1);
    if (f.type === "keg") pools.splash("burnt", x, z, r * 0.7, 9), crater(x, z, 2.6);
    shake(r > 5 ? 0.5 : 0.2);
    sound("boom", x, z, r > 5 ? 0.9 : 0.5);
  }
  /** Won: whoever is left goes up, from the middle outwards. */
  sweep(x: number, z: number): void {
    const { horde, danger, combos } = this;
    danger.clear();
    this.slow = 0.7;
    const from = new THREE.Vector3(x, 0, z);
    for (const h of this.world.heroes) h.safe = true;
    for (const f of horde.foes) if (f.hp > 0) combos.after(0.15 + Math.hypot(f.p.x - x, f.p.z - z) * 0.022, () => {
      if (f.gone || f.hp <= 0) return;
      if (f.big) { horde.share(f.id, "end", 1e9, -1); if (!f.gone && f.state === "up") horde.toss(f, 0, 14, 0); }
      else horde.fell(f.id, -1, from);
    });
    this.world.ring(x, z, 6);
    this.world.sound("victory");
  }
  /** Down, all of them, but not yet out. */
  rally(told = true): void {
    if (this.lives <= 0) return;
    this.lives--;
    const { horde, world } = this;
    for (const h of world.heroes) {
      if (h.mine) h.rise(0.6);
      const was = horde.by;
      horde.by = h.slot;
      horde.blast(h.p.x, h.p.z, 16, 24, 60);
      horde.by = was;
      world.cards.burst(FLAME, h.p.x, 1.4, h.p.z, 60, 26, 1.4, 0.8, { grow: 1, drag: 3, fall: -5 }, 1);
    }
    this.danger.clear();
    world.shake(1);
    world.sound("rally", undefined, undefined, 1.3);
    this.show.shot("Get up. That was your second chance");
    if (told && this.host) this.tell(["r"]);
  }

  /** A puff of a hero's own element about the feet. */
  private puff({ hero }: Fighter, n: number, speed: number): void {
    const { debris, cards, arcs, rand } = this.world, { x, z } = hero.p, y = 0.5, e = hero.element;
    if (e === "earth" || e === "steel") debris.burst(x, y, z, n, speed, e === "earth" ? "rubble" : "spark", 0.4, 0.8), debris.burst(x, 0.2, z, n / 2, speed, "dust", 0.5);
    else if (e === "fire" || e === "light" || e === "shadow") cards.burst(FLAME, x, y, z, n, speed, 0.34, 0.28, { grow: 0.4, drag: 3, fall: -5, tint: e === "light" ? hex("#ffd34a") : e === "shadow" ? hex("#a45cf0") : undefined }, 0.5);
    else if (e === "water") cards.burst(SPLASH, x, y, z, n, speed * 1.4, 0.4, 0.4, { fall: 18 }, 0.4);
    else if (e === "lightning") {
      cards.burst(SPARK, x, y + 0.5, z, n, speed * 2, 0.16, 0.35, { tint: [1, 0.86, 0.3], fall: 10 });
      for (let i = 0; i < n / 4; i++) { const a = rand() * 6.283; arcs.add({ x, y: 1, z }, { x: x + Math.sin(a) * 2.2, y: 0.1, z: z + Math.cos(a) * 2.2 }, 0.3, 0.3, 0.1); }
    } else cards.burst(VAPOUR, x, y, z, n, speed * 1.6, 0.45, 0.4, { grow: 1, drag: 3, see: 1 }, 0.4);
  }

  // ---- every step ----

  step(real: number, live: boolean): void {
    this.slow = Math.max(0, this.slow - real);
    const dt = this.slow > 0 ? real * 0.35 : real, { world, stage, horde, combos, danger } = this, { motion } = stage, { debris, cards, ribbons, pools, arcs, spikes, heroes } = world;
    motion.clock += dt;
    debris.chunks.count = 0;
    world.props.begin();
    cards.begin(dt);
    ribbons.begin(this.look.angle);
    this.shades = 0;
    for (const f of this.fighters) if (f) { f.hero.step(dt, live ? f.pad.mx : 0, live ? f.pad.mz : 0, f.face); this.keepIn(f.hero); }
    for (const f of this.fighters) if (f) {
      horde.by = f.hero.slot;
      view.others = !f.hero.mine || f.hero.bot;
      f.step(dt, live);
      if (f.hero.roll) this.tumble(f, dt);
    }
    horde.by = -1;
    view.others = false;
    combos.step(dt);
    pools.step(dt);
    const mine = heroes.filter((h) => h.mine);
    danger.step(dt, mine);
    const { boss } = world;
    horde.block = boss.there ? { x: boss.at.x, z: boss.at.y, r: boss.girth + 0.4 } : null;
    horde.step(dt, heroes);
    boss.step(dt, heroes);
    this.barrage.step(dt);
    this.chain(dt);
    this.perks.step(dt, live && this.battle.phase === "on");
    this.battle.step(dt, live);
    this.lie(dt, mine);
    this.gather(dt, mine);
    arcs.step(dt, ribbons);
    spikes.step(dt);
    debris.step(dt);
    cards.end(dt);
    ribbons.end();
    debris.chunks.flush();
    world.props.end();
    this.flush();
    for (let i = this.shades; i < GL.MAX_STORMS; i++) this.marks.uStorm.value[i].w = 0;
    for (let i = 0; i < GL.MAX_HEROES; i++) { const h = this.fighters[i]?.hero, at = this.marks.uHero.value[i]; if (h) at.set(h.p.x, h.p.z, h.alive ? 0.95 * Math.max(1, h.big * 0.8) : 1.6 + 0.5 * Math.sin(motion.clock * 4)); else at.set(0, 0, -99); }
    this.ripple(dt);
    motion.shake = Math.max(0, motion.shake - real * 2.6);
  }

  /** Whoever is on a chain is dragged along it, until it breaks. */
  private chain(dt: number): void {
    const { debris, rand } = this.world;
    for (const h of this.world.heroes) {
      const b = h.bound;
      if (!b) continue;
      const { by } = b, x = by.p.x - h.p.x, z = by.p.z - h.p.z, l = Math.hypot(x, z) || 1;
      if (h.mine) {
        const free = by.hp < b.from - by.most * (this.alone ? 0.025 : 0.035);
        if ((b.left -= dt) <= 0 || by.hp <= 0 || by.state !== "up" || !h.alive || free) {
          h.bound = null;
          h.grace = Math.max(h.grace, 0.6);
          debris.burst(h.p.x, 1.4, h.p.z, 14, 11, "spark", 0.6);
          this.world.sound("shatter", h.p.x, h.p.z, 0.8);
          if (free && !this.alone) this.show.word("Free!", { x: h.p.x, y: 3.6, z: h.p.z }, "#aef7c4");
          continue;
        }
        if (l > 5) (h.p.x += (x / l) * 3.4 * dt), (h.p.z += (z / l) * 3.4 * dt);
        h.hurt(this.horde.harm * 2.4 * dt);
      }
      // The chain, sagging in the middle.
      for (let i = 1; i < l / 0.8; i++) { const k = (i * 0.8) / l; debris.chunks.put({ x: h.p.x + x * k, y: 1.4 + k * 2.2 - Math.sin(k * Math.PI) * Math.min(1.1, l * 0.08) + (rand() - 0.5) * 0.12, z: h.p.z + z * k }, i % 2 ? 0.44 : 0.32, FLAT, IRON, 0); }
    }
  }

  /** Those who are down get up again if a friend stays by them. */
  private lie(dt: number, mine: Hero[]): void {
    for (const h of mine) {
      if (h.alive) continue;
      const by = this.world.heroes.filter((o) => o !== h && o.alive && Math.hypot(o.p.x - h.p.x, o.p.z - h.p.z) < 3.2).length;
      h.help = Math.max(0, Math.min(1, h.help + (by ? dt * (0.3 + 0.1 * by) : -dt * 0.12)));
      if (by && this.world.rand() < dt * 26) this.world.cards.add(SPARK, h.p.x + (this.world.rand() - 0.5) * 3, 0.2, h.p.z + (this.world.rand() - 0.5) * 3, 0, 5, 0, 0.2, 0.6, { tint: HEAL });
      if (h.help < 1) continue;
      h.rise(0.5);
      this.show.rose(h.slot);
      this.horde.by = h.slot;
      this.horde.blast(h.p.x, h.p.z, 8, 17, 20);
      this.horde.by = -1;
      this.world.sound("rally", h.p.x, h.p.z, 0.9);
    }
  }
  private gather(dt: number, mine: Hero[]): void {
    const { cards, sound, rand } = this.world, { clock } = this.stage.motion, up = mine.filter((h) => h.alive);
    this.drops = this.drops.filter((d) => {
      d.t += dt;
      d.y = Math.max(0, d.y + (d.vy -= 24 * dt) * dt);
      if (d.y > 0) (d.x += d.vx * dt), (d.z += d.vz * dt);
      for (const h of up) {
        const x = h.p.x - d.x, z = h.p.z - d.z, l = Math.hypot(x, z) || 1;
        if (l > 5.5 || d.t < 0.5 || h.hp >= h.most) continue;
        (d.x += (x / l) * 15 * dt), (d.z += (z / l) * 15 * dt);
        if (l > 1.1) continue;
        h.heal(16 + h.most * 0.03);
        for (const o of up) if (o !== h) o.heal(8);
        cards.burst(SPARK, d.x, 1.2, d.z, 9, 8, 0.2, 0.5, { tint: HEAL });
        sound("heal", d.x, d.z, 0.6);
        return false;
      }
      const y = 0.9 + d.y + 0.2 * Math.sin(clock * 5 + d.x), fade = Math.min(1, (18 - d.t) / 1.5);
      cards.show(ORB, d.x, y, d.z, 0.62 * fade, 0, 0.3, HEAL);
      if (rand() < dt * 5) cards.add(SPARK, d.x, y, d.z, 0, 3, 0, 0.13, 0.5, { tint: LEAF });
      return d.t < 18;
    });
  }

  /** A hero, rolling, leaves a trail and shoulders them aside. */
  private tumble(f: Fighter, dt: number): void {
    const { hero } = f, { dx, dz } = hero.roll!, { horde } = this;
    if (this.world.rand() < dt * 16) this.puff(f, 2, 2);
    for (const o of horde.within(hero.p.x, hero.p.z, 1.5, 1.2)) {
      if (still(o) || o.big) continue;
      const side = (o.p.x - hero.p.x) * dz - (o.p.z - hero.p.z) * dx > 0 ? 1 : -1;
      o.p.x += (dz * side * 9 + dx * 5) * dt;
      o.p.z += (-dx * side * 9 + dz * 5) * dt;
      o.stun = Math.max(o.stun, 0.55);
    }
  }
  private keepIn(h: Hero): void {
    const d = Math.hypot(h.p.x, h.p.z), { boss } = this.world;
    if (d > FIELD) (h.p.x *= FIELD / d), (h.p.z *= FIELD / d);
    if (!boss.open || h.high > 1 || h.trip?.way === "line") return;
    const x = h.p.x - boss.at.x, z = h.p.z - boss.at.y, t = Math.hypot(x, z) || 1;
    if (t < boss.girth) (h.p.x += (x / t) * (boss.girth - t)), (h.p.z += (z / t) * (boss.girth - t));
  }

  draw(): void {
    view.left.value = view.calm;
    view.see.value.forEach((v, i) => { const h = this.fighters[i]?.hero; 
      if (!h) return void v.set(0, -9, 0, 1);
      // Wider while something is about to land on whoever plays here, so that the way out can be seen.
      const marked = view.calm && h.mine && !h.bot && this.danger.list.some((z) => z.harm && Danger.inside(z, h.p.x, h.p.z, 2.5));
      v.set(h.p.x, 1.1 + h.high, h.p.z, v.w + ((marked ? 2.6 : 1) - v.w) * 0.22);
    });
    this.stage.render(() => {
      this.art.begin();
      for (const h of this.world.heroes) h.draw(this.art);
      this.art.end();
      this.horde.draw(this.stage.sight());
      this.lead_.draw();
    });
  }
}
const FLAT = new THREE.Quaternion();
const f0 = <T,>(list: T[]): T | undefined => list[0];
