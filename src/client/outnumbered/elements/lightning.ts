// Lightning: arcs that leap from soldier to soldier, a bolt out of the sky, and a slow ball that strikes at everything.

import { hex, type RGB } from "../../pixel3d/models";
import { ORB_ART, TEMPEST_ART, THUNDER_ART, ZAP_ART } from "../art";
import { VIOLET, type Point } from "../effects";
import { ORB, SPARK } from "../gl";
import { PROC } from "../spells";
import { still, type Foe } from "../horde";
import { fromBoss, onBoss, type Cast, type Element, type Held, type World } from "../world";

const ZAP = { every: 0.085, far: 18, half: 0.4, leap: 4.8, links: 9, harm: 10.5, boss: 44 };
const THUNDER = { r: 4.6, delay: 0.16, harm: 75, arcs: 10, boss: 460 };
const GLOBE = { speed: 7, lasts: 4.6, r: 7, every: 0.1, links: 7, harm: 15, end: 45, boss: 28 };
const TEMPEST = { lasts: 6, every: 0.075, far: 25, r: 2.5, harm: 62, boss: 85 };
const GOLD: RGB = hex("#ffd83a");
interface Strike { x: number; z: number; r: number; damage: number; t: number; hit: boolean }
interface Globe { x: number; z: number; dx: number; dz: number; t: number; tick: number; r: number; area: number; damage: number; seed: number }

export class Lightning implements Element {
  readonly id = "lightning";
  private strikes: Strike[] = [];
  private globes: Globe[] = [];
  private tick = 0;
  /** Each press is a zap of its own, which can set off what the last one left. */
  private press = 0;
  private on = false;
  private storm = { left: 0, tick: 0, damage: 1, area: 1 };
  private buzz = 0;
  private over = 0;

  constructor(private w: World) {}

  held: Held = {
    id: "zap", name: "Zap", art: ZAP_ART, part: "both", leaves: "charged", pose: "pour",
    hold: (dt, on, area, damage) => {
      if (on && !this.on) this.press++;
      this.on = on;
      if (!on) { this.tick = 0; return; }
      if ((this.buzz -= dt) <= 0) (this.buzz = 0.13), this.w.sound("zap", this.w.hero.p.x, this.w.hero.p.z, 0.5);
      for (this.tick -= dt; this.tick <= 0; this.tick += ZAP.every / this.w.build.speed) this.zap(area, damage);
      if (this.w.build.has("overload") && (this.over += dt * this.w.build.speed) >= 1) {
        this.over = 0;
        const { p } = this.w.hero, f = this.w.horde.within(p.x, p.z, ZAP.far, 4).filter((f) => f.hp > 0).sort((a, b) => (b.big ? 1 : 0) - (a.big ? 1 : 0) || Math.hypot(a.p.x - p.x, a.p.z - p.z) - Math.hypot(b.p.x - p.x, b.p.z - p.z))[0];
        if (f) this.strikes.push({ x: f.p.x, z: f.p.z, r: THUNDER.r * area * 0.75, damage: damage * 0.8, t: 0, hit: false });
      }
    },
  };

  first: Cast = {
    id: "thunderbolt", name: "Thunderbolt", art: THUNDER_ART, part: "detonate", wait: 2.6, act: "call", spot: { r: (area) => THUNDER.r * area, far: 22 },
    say: "Straight down, and out along the ground.",
    cast: (at, _angle, area, damage) => {
      const { rand } = this.w, r = THUNDER.r * area;
      this.strikes.push({ x: at.x, z: at.z, r, damage, t: 0, hit: false });
      if (this.w.build.has("triple")) for (let i = 1; i < 3; i++) { const a = rand() * 6.283, d = r * (0.6 + rand()); this.strikes.push({ x: at.x + Math.sin(a) * d, z: at.z + Math.cos(a) * d, r: r * 0.85, damage: damage * 0.75, t: -0.24 * i, hit: false }); }
    },
  };

  ult: Cast = {
    id: "tempest", name: "Tempest", art: TEMPEST_ART, part: "both", leaves: "charged", wait: 0, act: "raise", say: "Six seconds of bolts, all around you.",
    cast: (_at, _angle, area, damage) => { this.storm = { left: TEMPEST.lasts, tick: 0, damage, area }; this.w.sound("thunder", this.w.hero.p.x, this.w.hero.p.z, 1.3); },
  };
  rolled(): void {
    if (!this.w.build.has("static")) return;
    const { hero, horde, combos, arcs, rand } = this.w, { x, z } = hero.p, k = 1 + this.w.build.stat.power;
    for (const f of horde.within(x, z, 5, 3)) {
      const d = Math.hypot(f.p.x - x, f.p.z - z) || 1;
      horde.hurt(f, 34 * k * combos.detonate(f, "lightning", "static", f.p.x - x, f.p.z - z), 0.12);
      combos.prime(f, "charged", 5, "static");
      if (!still(f)) horde.toss(f, ((f.p.x - x) / d) * 12, 6 + rand() * 4, ((f.p.z - z) / d) * 12);
    }
    for (let i = 0; i < 10; i++) { const a = i * 0.628; arcs.add({ x, y: 1, z }, { x: x + Math.sin(a) * 5, y: 0.2 + rand(), z: z + Math.cos(a) * 5 }, 0.4, 0.6, 0.13); }
    this.w.sound("zap", x, z, 1);
  }
  private rage(dt: number): void {
    const s = this.storm, { hero, horde, boss, rand, arcs, cards, combos } = this.w;
    if (s.left <= 0) return;
    s.left -= dt;
    this.w.shade(hero.p.x, hero.p.z, TEMPEST.far, Math.min(1, s.left) * 0.8);
    for (s.tick -= dt; s.tick <= 0; s.tick += TEMPEST.every) {
      const near = horde.foes.filter((f) => f.hp > 0 && f.golem <= 0 && f.rise <= 0 && Math.hypot(f.p.x - hero.p.x, f.p.z - hero.p.z) < TEMPEST.far), f = near[Math.floor(rand() * near.length)], big = boss.open && rand() < (near.length ? 0.22 : 1), a = rand() * 6.283, d = 4 + rand() * 16;
      const to = big ? boss.body(rand) : f ? { x: f.p.x, y: 0.1, z: f.p.z } : { x: hero.p.x + Math.sin(a) * d, y: 0.1, z: hero.p.z + Math.cos(a) * d };
      arcs.add({ x: to.x + (rand() - 0.5) * 8, y: 40, z: to.z + (rand() - 0.5) * 8 }, to, 0.95, 1.2, 0.09);
      cards.burst(SPARK, to.x, to.y + 0.5, to.z, 7, 17, 0.17, 0.4, { tint: GOLD, fall: 15 });
      if (big) boss.hurt(TEMPEST.boss * s.damage * combos.strikeBoss("lightning", "tempest")), combos.primeBoss("charged", 5, "tempest");
      const r = TEMPEST.r * s.area;
      for (const g of horde.within(to.x, to.z, r, 14)) {
        const dx = g.p.x - to.x, dz = g.p.z - to.z;
        horde.hurt(g, TEMPEST.harm * s.damage * combos.detonate(g, "lightning", "tempest", dx, dz), 0.14);
        combos.prime(g, "charged", 5, "tempest");
        if (g.p.y < 4 && !still(g)) horde.toss(g, dx * 4, 8 + rand() * 7, dz * 4, 1.5);
      }
      if (rand() < 0.3) this.w.pools.splash("burnt", to.x, to.z, 1.8, 5);
      this.w.shake(0.35);
      if (rand() < 0.3) this.w.sound("bolt", to.x, to.z, 0.7);
    }
  }

  second: Cast = {
    id: "ball", name: "Ball Lightning", art: ORB_ART, part: "prime", leaves: "charged", wait: 6.5, act: "push", say: "Drifts along and strikes at everyone near, then bursts.",
    cast: (_at, angle, area, damage) => {
      const { hero, rand } = this.w;
      for (const a of this.w.build.has("binary") ? [angle - 0.34, angle + 0.34] : [angle]) {
        const dx = Math.sin(a), dz = Math.cos(a);
        if (this.globes.length >= 4) this.globes[0].t = Math.max(this.globes[0].t, GLOBE.lasts - 0.05);
        this.globes.push({ x: hero.p.x + dx * 2, z: hero.p.z + dz * 2, dx, dz, t: 0, tick: 0, r: GLOBE.r * Math.pow(area, 0.8), area, damage, seed: rand() });
      }
      this.w.shake(0.25);
      this.w.sound("orb", hero.p.x, hero.p.z);
    },
  };

  reset(): void {
    this.strikes = [];
    this.globes = [];
    this.storm.left = 0;
  }

  private shock(f: Foe, harm: number, dx: number, dz: number, skill: string): void {
    const { horde, cards, rand, combos } = this.w, dead = horde.hurt(f, harm * (skill === "ball" ? 1 : combos.detonate(f, "lightning", skill, dx, dz)), 0.05, PROC[skill === "ball" ? "lightning.second" : skill === "thunderbolt" ? "lightning.first" : "lightning.held"] * (skill === "thunderbolt" ? 0.4 : 1));
    if (skill !== "thunderbolt") combos.prime(f, "charged", 5, skill);
    f.stun = Math.max(f.stun, 0.3);
    if (dead) {
      if (skill[0] === "z" && this.w.build.has("conduit")) for (const g of horde.within(f.p.x, f.p.z, 3.6, 3)) if (g !== f && g.hp > 0) combos.prime(g, "charged", 5, "conduit"), horde.hurt(g, 9, 0.08, 0.02), rand() < 0.4 && this.w.arcs.add({ x: f.p.x, y: f.p.y + 1, z: f.p.z }, { x: g.p.x, y: g.p.y + 1, z: g.p.z }, 0.26, 0.4, 0.1);
      horde.cover(f, "burnt", 9, 0);
      if (f.state === "up") horde.toss(f, dx * (5 + rand() * 6) + (rand() - 0.5) * 7, 6 + rand() * 7, dz * (5 + rand() * 6) + (rand() - 0.5) * 7, 1.6);
    }
    if (rand() < 0.4) cards.add(SPARK, f.p.x, f.p.y + 1.2, f.p.z, (rand() - 0.5) * 9, 3 + rand() * 5, (rand() - 0.5) * 9, 0.12, 0.35, { tint: GOLD, fall: 14 });
  }

  /** From one, leap to the nearest not yet struck, and on. */
  private chain(from: Point, first: Foe, links: number, leap: number, harm: number, wide: number): void {
    const { foes } = this.w.horde, struck = new Set<Foe>();
    let at = from, f: Foe | null = first;
    for (let i = 0; f && i < links; i++) {
      const to: Point = { x: f.p.x, y: f.p.y + 1.15, z: f.p.z }, d = Math.hypot(to.x - at.x, to.z - at.z) || 1;
      this.w.arcs.add(at, to, wide * (1 - 0.08 * i), i ? 0.34 : 0.55, 0.075);
      struck.add(f);
      this.shock(f, harm, (to.x - at.x) / d, (to.z - at.z) / d, `zap${this.press}`);
      let best: Foe | null = null, least = leap * leap;
      for (const g of foes) {
        if (g.hp <= 0 || g.p.y > 12 || g.golem > 0 || struck.has(g)) continue;
        const s = (g.p.x - to.x) ** 2 + (g.p.z - to.z) ** 2 + this.w.rand() * 3;
        if (s < least) (least = s), (best = g);
      }
      at = to;
      f = best;
    }
  }

  private zap(area: number, damage: number): void {
    const { hero, horde, boss, cards, rand } = this.w, a = hero.yaw, s = Math.sin(a), c = Math.cos(a), hands: Point = { x: hero.p.x + s * 1.1, y: 1.98, z: hero.p.z + c * 1.1 }, big = Math.pow(area, 0.6);
    const halo = this.w.build.has("halo"), near = (halo ? horde.within(hero.p.x, hero.p.z, ZAP.far * 0.6 * Math.pow(area, 0.25), 12) : horde.cone(hero.p.x, hero.p.z, a, ZAP.half * big, ZAP.far * Math.pow(area, 0.25), 12)).filter((f) => f.hp > 0);
    const rank = (f: Foe) => Math.hypot(f.p.x - hero.p.x, f.p.z - hero.p.z) + Math.abs((f.p.x - hero.p.x) * c - (f.p.z - hero.p.z) * s) * (halo ? 0 : 1.6);
    near.sort((x, y) => rank(x) - rank(y));
    this.w.combos.sweep(hero.p.x, hero.p.z, a, 0.12, ZAP.far, "lightning");
    const links = Math.max(3, Math.round(ZAP.links * area)) + (this.w.build.has("forked") ? 6 : 0);
    if (onBoss(this.w, a, 0.02, ZAP.far + 6)) {
      const to = boss.body(rand);
      this.w.arcs.add(hands, to, 0.5, 0.7, 0.08);
      boss.hurt(ZAP.boss * damage * this.w.combos.strikeBoss("lightning", `zap${this.press}`));
      this.w.combos.primeBoss("charged", 5, `zap${this.press}`);
      cards.burst(SPARK, to.x, to.y, to.z, 2, 9, 0.16, 0.35, { tint: GOLD, fall: 12 });
    }
    for (let i = 0; i < (halo ? 5 : 3) && near[i * 2]; i++) this.chain(hands, near[i * 2], Math.ceil(links / 3), ZAP.leap * big, ZAP.harm * damage, 0.5);
    if (!near.length) { // nothing to bite: it crackles along the ground
      const b = a + (rand() - 0.5) * 0.6, d = 6 + rand() * 7, to = { x: hero.p.x + Math.sin(b) * d, y: 0.1, z: hero.p.z + Math.cos(b) * d };
      this.w.arcs.add(hands, to, 0.3, 0.6, 0.07);
      cards.burst(SPARK, to.x, 0.2, to.z, 2, 6, 0.12, 0.3, { tint: GOLD, fall: 12 });
    }
  }

  step(dt: number): void {
    const { cards } = this.w;
    this.rage(dt);
    this.strikes = this.strikes.filter((s) => {
      s.t += dt;
      if (s.t < 0) return true;
      if (s.t < THUNDER.delay) cards.burst(SPARK, s.x, 0.4, s.z, 3, 5, 0.12, 0.25, { tint: GOLD, fall: -20 }, s.r);
      else if (!s.hit) (s.hit = true), this.land(s);
      else if (s.t < 0.52) this.bolt(s, 0.75 - s.t);
      return s.t < 0.52;
    });
    this.globes = this.globes.filter((g) => this.float(g, dt));
  }

  private bolt(s: Strike, strong: number): void {
    const { rand } = this.w, wide = (0.7 + 0.28 * Math.sqrt(s.r)) * strong * 1.7, top = { x: s.x + (rand() - 0.5) * 7, y: 44, z: s.z + (rand() - 0.5) * 7 };
    this.w.arcs.add(top, { x: s.x, y: 0.1, z: s.z }, wide, 1.5, 0.03);
    for (let i = 0; i < 3; i++) {
      const k = 0.25 + rand() * 0.5, from = { x: top.x + (s.x - top.x) * k, y: 44 * (1 - k), z: top.z + (s.z - top.z) * k }, a = rand() * 6.283, d = 4 + rand() * 7;
      this.w.arcs.add(from, { x: from.x + Math.sin(a) * d, y: Math.max(1, from.y - 7 - rand() * 6), z: from.z + Math.cos(a) * d }, wide * 0.4, 0.9, 0.03);
    }
  }

  private land(s: Strike): void {
    const { horde, boss, cards, debris, pools, rand, combos } = this.w, { x, z, r } = s, caught = horde.within(x, z, r, 16);
    combos.touch(x, z, r, "lightning");
    for (const f of caught) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.max(0.3, Math.hypot(dx, dz)), k = 18 * (1.15 - (0.5 * d) / r);
      if (horde.hurt(f, THUNDER.harm * s.damage * combos.detonate(f, "lightning", "thunderbolt", dx, dz), 0.16, PROC["lightning.first"])) horde.cover(f, "burnt", 9, 0);
      if (f.p.y < 4 && !still(f)) horde.toss(f, (dx / d) * k * (0.5 + rand() * 0.5), k * (0.7 + rand() * 0.5), (dz / d) * k * (0.5 + rand() * 0.5), 1.6);
    }
    // What it leaves over runs out along the ground.
    const round = horde.within(x, z, r * 2.3 + 1, 2).filter((f) => f.hp > 0 && f.state === "up").slice(0, Math.round(THUNDER.arcs * Math.max(1, r / THUNDER.r)));
    for (const f of round) this.w.arcs.add({ x, y: 0.5, z }, { x: f.p.x, y: 1.1, z: f.p.z }, 0.42, 0.6, 0.16), this.shock(f, THUNDER.harm * 0.45 * s.damage, (f.p.x - x) / r, (f.p.z - z) / r, "thunderbolt");
    for (let i = 0; i < 6; i++) { const a = rand() * 6.283, d = r * (0.8 + rand() * 0.6); this.w.arcs.add({ x, y: 0.2, z }, { x: x + Math.sin(a) * d, y: 0.1, z: z + Math.cos(a) * d }, 0.3, 0.6, 0.2); }
    if (fromBoss(this.w, x, z) < r) boss.hurt(THUNDER.boss * s.damage * combos.strikeBoss("lightning", "thunderbolt")), boss.rock(), (boss.slow = 1.5);
    this.bolt(s, 0.75);
    cards.burst(SPARK, x, 0.6, z, 40, 26, 0.17, 0.6, { tint: GOLD, drag: 1.5, fall: 16 });
    debris.burst(x, 0.5, z, 26, 14, "rubble", r * 0.4, 1.2);
    debris.burst(x, 0.4, z, 22, 14, "dust", r * 0.4);
    pools.add("burnt", x, z, r * 0.62, 8);
    this.w.ring(x, z, r * 0.6);
    this.w.shake(0.95);
    this.w.flash();
    this.w.sound("thunder", x, z);
    this.w.caught(caught.length + round.length, "struck");
  }

  private float(g: Globe, dt: number): boolean {
    const { horde, boss, cards, rand } = this.w, big = Math.sqrt(g.area), y = 2.6 + Math.sin(g.t * 3) * 0.3;
    g.t += dt;
    if (fromBoss(this.w, g.x, g.z) > 1) g.x += g.dx * GLOBE.speed * dt, g.z += g.dz * GLOBE.speed * dt; // it hangs against the boss
    this.w.combos.touch(g.x, g.z, 1.5, "lightning");
    const size = 1.7 * big * Math.min(1, g.t / 0.25);
    cards.show(ORB, g.x, y, g.z, size * (1 + 0.05 * Math.sin(g.t * 40)), 0, g.seed, VIOLET);
    if (rand() < dt * 30) cards.add(SPARK, g.x + (rand() - 0.5) * size, y, g.z + (rand() - 0.5) * size, (rand() - 0.5) * 8, rand() * 5, (rand() - 0.5) * 8, 0.13, 0.4, { tint: GOLD, fall: 12 });
    const core: Point = { x: g.x, y, z: g.z };
    for (g.tick -= dt; g.tick <= 0; g.tick += GLOBE.every) {
      const near = horde.within(g.x, g.z, g.r, 7).filter((f) => f.hp > 0);
      for (let i = 0; i < Math.round(GLOBE.links * Math.max(0.6, g.area)) && near.length; i++) {
        const f = near.splice(Math.floor(rand() * near.length), 1)[0], dx = f.p.x - g.x, dz = f.p.z - g.z, d = Math.hypot(dx, dz) || 1;
        this.w.arcs.add(core, { x: f.p.x, y: f.p.y + 1.1, z: f.p.z }, 0.34, 0.5, 0.08);
        this.shock(f, GLOBE.harm * g.damage, dx / d, dz / d, "ball");
      }
      if (fromBoss(this.w, g.x, g.z) < g.r) { this.w.arcs.add(core, boss.body(rand), 0.45, 0.8, 0.08); boss.hurt(GLOBE.boss * g.damage); this.w.combos.primeBoss("charged", 5, "ball"); }
      const a = rand() * 6.283, d = g.r * (0.5 + rand() * 0.5);
      this.w.arcs.add(core, { x: g.x + Math.sin(a) * d, y: 0.1, z: g.z + Math.cos(a) * d }, 0.24, 0.6, 0.07);
    }
    if (g.t < GLOBE.lasts) return true;
    // It bursts at the end.
    const caught = horde.within(g.x, g.z, g.r * 0.8, 5);
    for (const f of caught) {
      const dx = f.p.x - g.x, dz = f.p.z - g.z, d = Math.max(0.3, Math.hypot(dx, dz));
      if (horde.hurt(f, GLOBE.end * g.damage, 0.14, PROC["lightning.second"] * 4)) horde.cover(f, "burnt", 9, 0);
      this.w.combos.prime(f, "charged", 6, "ball");
      horde.toss(f, (dx / d) * 13, 8 + rand() * 6, (dz / d) * 13);
    }
    for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, d = g.r * (0.6 + rand() * 0.5); this.w.arcs.add(core, { x: g.x + Math.sin(a) * d, y: 0.2 + rand() * 4, z: g.z + Math.cos(a) * d }, 0.5, 0.8, 0.16); }
    cards.burst(SPARK, g.x, y, g.z, 34, 22, 0.17, 0.6, { tint: GOLD, drag: 1.5, fall: 12 });
    this.w.ring(g.x, g.z, g.r * 0.4);
    this.w.shake(0.55);
    this.w.caught(caught.length, "scattered");
    return false;
  }
}
