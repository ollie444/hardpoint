// Lightning: arcs that leap from soldier to soldier, a bolt out of the sky, and a slow ball that strikes at everything.

import { hex, type RGB } from "../models";
import { ORB_ART, THUNDER_ART, ZAP_ART } from "./art";
import type { Point } from "./effects";
import { BOLT, ORB, SPARK } from "./gl";
import type { Foe } from "./horde";
import { fromTitan, onTitan, type Cast, type Element, type Held, type World } from "./world";

const ZAP = { every: 0.085, far: 18, half: 0.4, leap: 4.8, links: 9, harm: 12, titan: 44 };
const THUNDER = { r: 4.6, delay: 0.16, harm: 75, arcs: 10, titan: 460 };
const GLOBE = { speed: 7, lasts: 4.6, r: 7, every: 0.1, links: 7, harm: 15, end: 45, titan: 34 };
const VIOLET: RGB = hex("#7a5cff"), GOLD: RGB = hex("#ffd83a");
interface Arc { points: Point[]; wide: number; left: number; tint: RGB }
interface Strike { x: number; z: number; r: number; damage: number; t: number; hit: boolean }
interface Globe { x: number; z: number; dx: number; dz: number; t: number; tick: number; r: number; area: number; damage: number; seed: number }

export class Lightning implements Element {
  readonly id = "lightning";
  readonly name = "Lightning";
  readonly ink = "#fff27a";
  private arcs: Arc[] = [];
  private strikes: Strike[] = [];
  private globes: Globe[] = [];
  private tick = 0;

  constructor(private w: World) {}

  held: Held = {
    id: "zap", name: "Zap", art: ZAP_ART, steady: true,
    hold: (dt, on, area, damage) => {
      if (!on) { this.tick = 0; return; }
      for (this.tick -= dt; this.tick <= 0; this.tick += ZAP.every) this.zap(area, damage);
    },
  };

  first: Cast = {
    id: "thunderbolt", name: "Thunderbolt", art: THUNDER_ART, wait: 2.6, act: "call", spot: { r: (area) => THUNDER.r * area, far: 22 },
    cast: (at, _angle, area, damage) => { this.strikes.push({ x: at.x, z: at.z, r: THUNDER.r * area, damage, t: 0, hit: false }); },
  };

  second: Cast = {
    id: "ball", name: "Ball Lightning", art: ORB_ART, wait: 6.5, act: "push",
    cast: (_at, angle, area, damage) => {
      const { hero, rand } = this.w, dx = Math.sin(angle), dz = Math.cos(angle);
      this.globes.push({ x: hero.p.x + dx * 2, z: hero.p.z + dz * 2, dx, dz, t: 0, tick: 0, r: GLOBE.r * Math.pow(area, 0.8), area, damage, seed: rand() });
      this.w.shake(0.25);
    },
  };

  reset(): void {
    this.arcs = [];
    this.strikes = [];
    this.globes = [];
  }

  /** A jagged line between two points that lasts a few frames. */
  private arc(a: Point, b: Point, wide: number, rough: number, left: number, tint = VIOLET): void {
    const { rand } = this.w, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz), n = Math.min(26, Math.max(3, Math.round(d / 0.95))), points: Point[] = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n, off = i && i < n ? rough : 0;
      points.push({ x: a.x + dx * k + (rand() - 0.5) * 2 * off, y: Math.max(0.1, a.y + dy * k + (rand() - 0.5) * 1.6 * off), z: a.z + dz * k + (rand() - 0.5) * 2 * off });
    }
    this.arcs.push({ points, wide, left, tint });
  }

  private shock(f: Foe, harm: number, dx: number, dz: number): void {
    const { horde, cards, rand } = this.w, dead = horde.hurt(f, harm, 0.05);
    f.stun = Math.max(f.stun, 0.3);
    if (dead) {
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
      this.arc(at, to, wide * (1 - 0.08 * i), i ? 0.34 : 0.55, 0.075);
      struck.add(f);
      this.shock(f, harm, (to.x - at.x) / d, (to.z - at.z) / d);
      let best: Foe | null = null, least = leap * leap;
      for (const g of foes) {
        if (g.hp <= 0 || g.p.y > 6 || struck.has(g)) continue;
        const s = (g.p.x - to.x) ** 2 + (g.p.z - to.z) ** 2 + this.w.rand() * 3;
        if (s < least) (least = s), (best = g);
      }
      at = to;
      f = best;
    }
  }

  private zap(area: number, damage: number): void {
    const { hero, horde, titan, cards, rand } = this.w, a = hero.yaw, s = Math.sin(a), c = Math.cos(a), hands: Point = { x: hero.p.x + s * 1.1, y: 1.98, z: hero.p.z + c * 1.1 }, big = Math.pow(area, 0.6);
    const near = horde.cone(hero.p.x, hero.p.z, a, ZAP.half * big, ZAP.far * Math.pow(area, 0.25)).filter((f) => f.hp > 0);
    const rank = (f: Foe) => Math.hypot(f.p.x - hero.p.x, f.p.z - hero.p.z) + Math.abs((f.p.x - hero.p.x) * c - (f.p.z - hero.p.z) * s) * 1.6;
    near.sort((x, y) => rank(x) - rank(y));
    const links = Math.max(3, Math.round(ZAP.links * area));
    if (onTitan(this.w, a, 0.02, ZAP.far + 6)) {
      const to = titan.body(rand);
      this.arc(hands, to, 0.5, 0.7, 0.08);
      titan.hurt(ZAP.titan * damage);
      cards.burst(SPARK, to.x, to.y, to.z, 2, 9, 0.16, 0.35, { tint: GOLD, fall: 12 });
    }
    for (let i = 0; i < 3 && near[i * 2]; i++) this.chain(hands, near[i * 2], Math.ceil(links / 3), ZAP.leap * big, ZAP.harm * damage, 0.5);
    if (!near.length) { // nothing to bite: it crackles along the ground
      const b = a + (rand() - 0.5) * 0.6, d = 6 + rand() * 7, to = { x: hero.p.x + Math.sin(b) * d, y: 0.1, z: hero.p.z + Math.cos(b) * d };
      this.arc(hands, to, 0.3, 0.6, 0.07);
      cards.burst(SPARK, to.x, 0.2, to.z, 2, 6, 0.12, 0.3, { tint: GOLD, fall: 12 });
    }
  }

  step(dt: number): void {
    const { ribbons, cards, rand } = this.w;
    this.strikes = this.strikes.filter((s) => {
      s.t += dt;
      if (s.t < THUNDER.delay) cards.burst(SPARK, s.x, 0.4, s.z, 3, 5, 0.12, 0.25, { tint: GOLD, fall: -20 }, s.r);
      else if (!s.hit) (s.hit = true), this.land(s);
      else if (s.t < 0.52) this.bolt(s, 0.75 - s.t);
      return s.t < 0.52;
    });
    this.globes = this.globes.filter((g) => this.float(g, dt));
    this.arcs = this.arcs.filter((a) => {
      ribbons.add(BOLT, a.points, (k) => a.wide * (k < 0.9 ? 1 : 0.7), a.tint, 1);
      if (rand() < 0.35) for (let i = 1; i < a.points.length - 1; i++) a.points[i].x += (rand() - 0.5) * 0.4, a.points[i].z += (rand() - 0.5) * 0.4;
      return (a.left -= dt) > 0;
    });
  }

  private bolt(s: Strike, strong: number): void {
    const { rand } = this.w, wide = (0.7 + 0.28 * Math.sqrt(s.r)) * strong * 1.7, top = { x: s.x + (rand() - 0.5) * 7, y: 44, z: s.z + (rand() - 0.5) * 7 };
    this.arc(top, { x: s.x, y: 0.1, z: s.z }, wide, 1.5, 0.03);
    for (let i = 0; i < 3; i++) {
      const k = 0.25 + rand() * 0.5, from = { x: top.x + (s.x - top.x) * k, y: 44 * (1 - k), z: top.z + (s.z - top.z) * k }, a = rand() * 6.283, d = 4 + rand() * 7;
      this.arc(from, { x: from.x + Math.sin(a) * d, y: Math.max(1, from.y - 7 - rand() * 6), z: from.z + Math.cos(a) * d }, wide * 0.4, 0.9, 0.03);
    }
  }

  private land(s: Strike): void {
    const { horde, titan, cards, debris, pools, rand } = this.w, { x, z, r } = s, caught = horde.within(x, z, r, 6);
    for (const f of caught) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.max(0.3, Math.hypot(dx, dz)), k = 18 * (1.15 - (0.5 * d) / r);
      if (horde.hurt(f, THUNDER.harm * s.damage, 0.16)) horde.cover(f, "burnt", 9, 0);
      horde.toss(f, (dx / d) * k * (0.5 + rand() * 0.5), k * (0.7 + rand() * 0.5), (dz / d) * k * (0.5 + rand() * 0.5), 1.6);
    }
    // What it leaves over runs out along the ground.
    const round = horde.within(x, z, r * 2.3 + 1, 2).filter((f) => f.hp > 0 && f.state === "up").slice(0, Math.round(THUNDER.arcs * Math.max(1, r / THUNDER.r)));
    for (const f of round) this.arc({ x, y: 0.5, z }, { x: f.p.x, y: 1.1, z: f.p.z }, 0.42, 0.6, 0.16), this.shock(f, THUNDER.harm * 0.45 * s.damage, (f.p.x - x) / r, (f.p.z - z) / r);
    for (let i = 0; i < 6; i++) { const a = rand() * 6.283, d = r * (0.8 + rand() * 0.6); this.arc({ x, y: 0.2, z }, { x: x + Math.sin(a) * d, y: 0.1, z: z + Math.cos(a) * d }, 0.3, 0.6, 0.2); }
    if (fromTitan(this.w, x, z) < r) titan.hurt(THUNDER.titan * s.damage), titan.rock(), (titan.slow = 1.5);
    this.bolt(s, 0.75);
    cards.burst(SPARK, x, 0.6, z, 40, 26, 0.17, 0.6, { tint: GOLD, drag: 1.5, fall: 16 });
    debris.burst(x, 0.5, z, 26, 14, "rubble", r * 0.4, 1.2);
    debris.burst(x, 0.4, z, 22, 14, "dust", r * 0.4);
    pools.add("burnt", x, z, r * 0.62, 8);
    this.w.ring(x, z, r * 0.6);
    this.w.shake(0.95);
    this.w.flash();
    this.w.caught(caught.length + round.length, "struck");
  }

  private float(g: Globe, dt: number): boolean {
    const { horde, titan, cards, rand } = this.w, big = Math.sqrt(g.area), y = 2.6 + Math.sin(g.t * 3) * 0.3;
    g.t += dt;
    if (fromTitan(this.w, g.x, g.z) > 1) g.x += g.dx * GLOBE.speed * dt, g.z += g.dz * GLOBE.speed * dt; // it hangs against the titan
    const size = 1.7 * big * Math.min(1, g.t / 0.25);
    cards.show(ORB, g.x, y, g.z, size * (1 + 0.05 * Math.sin(g.t * 40)), 0, g.seed, VIOLET);
    if (rand() < dt * 30) cards.add(SPARK, g.x + (rand() - 0.5) * size, y, g.z + (rand() - 0.5) * size, (rand() - 0.5) * 8, rand() * 5, (rand() - 0.5) * 8, 0.13, 0.4, { tint: GOLD, fall: 12 });
    const core: Point = { x: g.x, y, z: g.z };
    for (g.tick -= dt; g.tick <= 0; g.tick += GLOBE.every) {
      const near = horde.within(g.x, g.z, g.r, 7).filter((f) => f.hp > 0);
      for (let i = 0; i < Math.round(GLOBE.links * Math.max(0.6, g.area)) && near.length; i++) {
        const f = near.splice(Math.floor(rand() * near.length), 1)[0], dx = f.p.x - g.x, dz = f.p.z - g.z, d = Math.hypot(dx, dz) || 1;
        this.arc(core, { x: f.p.x, y: f.p.y + 1.1, z: f.p.z }, 0.34, 0.5, 0.08);
        this.shock(f, GLOBE.harm * g.damage, dx / d, dz / d);
      }
      if (fromTitan(this.w, g.x, g.z) < g.r) { this.arc(core, titan.body(rand), 0.45, 0.8, 0.08); titan.hurt(GLOBE.titan * g.damage); }
      const a = rand() * 6.283, d = g.r * (0.5 + rand() * 0.5);
      this.arc(core, { x: g.x + Math.sin(a) * d, y: 0.1, z: g.z + Math.cos(a) * d }, 0.24, 0.6, 0.07);
    }
    if (g.t < GLOBE.lasts) return true;
    // It bursts at the end.
    const caught = horde.within(g.x, g.z, g.r * 0.8, 5);
    for (const f of caught) {
      const dx = f.p.x - g.x, dz = f.p.z - g.z, d = Math.max(0.3, Math.hypot(dx, dz));
      if (horde.hurt(f, GLOBE.end * g.damage, 0.14)) horde.cover(f, "burnt", 9, 0);
      horde.toss(f, (dx / d) * 13, 8 + rand() * 6, (dz / d) * 13);
    }
    for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, d = g.r * (0.6 + rand() * 0.5); this.arc(core, { x: g.x + Math.sin(a) * d, y: 0.2 + rand() * 4, z: g.z + Math.cos(a) * d }, 0.5, 0.8, 0.16); }
    cards.burst(SPARK, g.x, y, g.z, 34, 22, 0.17, 0.6, { tint: GOLD, drag: 1.5, fall: 12 });
    this.w.ring(g.x, g.z, g.r * 0.4);
    this.w.shake(0.55);
    this.w.caught(caught.length, "scattered");
    return false;
  }
}
