// Air: a gale that bowls soldiers over, a whirlwind that chases the pointer and swallows them, and a lift that hangs
// them in the sky and lets go.

import { hex, type RGB } from "../models";
import { BLOW_ART, LIFT_ART, WHIRL_ART } from "./art";
import { Column, type Point } from "./effects";
import { VAPOUR, WIND } from "./gl";
import type { Foe } from "./horde";
import { fromTitan, onTitan, type Cast, type Element, type Held, type World } from "./world";

const BLOW = { far: 16, half: 0.42, harm: 48, titan: 450 };
const WHIRL = { r: 6.5, lasts: 6, speed: 9.5, tall: 15, harm: 16, fling: 22, titan: 190 };
const LIFT = { r: 6, rise: 0.55, hang: 1.65, harm: 14, crash: 52, titan: 480 };
const WHITE: RGB = hex("#ffffff"), PALE: RGB = hex("#d6ebff"), DUST: RGB = hex("#cdb48c");
interface Gust { points: Point[]; vx: number; vz: number; curl: number; left: number; full: number; wide: number; lift: number }
interface Whirl { col: Column; x: number; z: number; t: number; area: number; damage: number; on: boolean; eaten: number }
interface Hoist { x: number; z: number; r: number; t: number; damage: number; foes: { f: Foe; high: number }[]; dropped: boolean }

export class Air implements Element {
  readonly id = "air";
  readonly name = "Air";
  readonly ink = "#e4f3ff";
  private gusts: Gust[] = [];
  private whirls: Whirl[];
  private hoists: Hoist[] = [];
  private loading = 0;
  private next = 0;

  constructor(private w: World) {
    this.whirls = [0, 1].map(() => ({ col: new Column(w.stage, "wind"), x: 0, z: 0, t: 0, area: 1, damage: 1, on: false, eaten: 0 }));
  }

  held: Held = {
    id: "blow", name: "Blow", art: BLOW_ART, steady: true,
    hold: (dt, on, area, damage) => {
      if (!on) return;
      const { hero, horde, titan, debris, cards, rand } = this.w, a = hero.yaw, far = BLOW.far * Math.pow(area, 0.45), half = Math.min(1.2, BLOW.half * Math.pow(area, 0.75));
      for (const f of horde.cone(hero.p.x, hero.p.z, a, half, far, 8)) {
        const dx = f.p.x - hero.p.x, dz = f.p.z - hero.p.z, d = Math.hypot(dx, dz) || 1, near = 1.15 - 0.75 * Math.min(1, d / far), x = Math.sin(a) * 0.6 + (dx / d) * 0.4, z = Math.cos(a) * 0.6 + (dz / d) * 0.4;
        const dead = horde.hurt(f, BLOW.harm * damage * dt * (0.6 + near), 0);
        f.stun = Math.max(f.stun, 0.12);
        if (f.state === "up") {
          f.p.x += x * 15 * near * dt;
          f.p.z += z * 15 * near * dt;
          f.pushed += dt * (0.5 + 1.4 * near);
          if (dead || f.pushed > 0.34 + 0.3 * f.seed) (f.pushed = 0), horde.toss(f, x * (15 + rand() * 10) * near, 7 + rand() * 7 * near, z * (15 + rand() * 10) * near), (f.crash = 24 * damage);
        } else {
          // Those already in the air are kept there and carried on.
          f.v.x += x * 46 * near * dt;
          f.v.z += z * 46 * near * dt;
          f.v.y += 17 * near * dt;
        }
      }
      if (onTitan(this.w, a, half * 0.4, far)) titan.hurt(BLOW.titan * damage * dt), (titan.slow = 0.3);
      const hx = hero.p.x + Math.sin(a) * 1.3, hz = hero.p.z + Math.cos(a) * 1.3;
      for (this.loading += dt * (34 + 14 * Math.min(3, area)); this.loading >= 1; this.loading--) {
        const b = a + (rand() + rand() - 1) * half, v = far * (2.3 + rand() * 0.9), y = 0.7 + rand() * 2.2, side = (rand() - 0.5) * 0.9;
        this.gust(hx + Math.cos(b) * side, y, hz - Math.sin(b) * side, Math.sin(b) * v, Math.cos(b) * v, (rand() - 0.5) * 7, 0.4 + rand() * 0.12, 0.2 + rand() * 0.16);
        if (rand() < 0.5) cards.add(VAPOUR, hx + Math.sin(b) * 2, 0.4, hz + Math.cos(b) * 2, Math.sin(b) * v * 0.7, 0.5 + rand() * 2, Math.cos(b) * v * 0.7, 0.24 + rand() * 0.22, 0.5, { grow: 1.8, drag: 1.2, tint: DUST, see: 1 });
        if (rand() < 0.25) debris.fling(hx + Math.sin(b) * (2 + rand() * 6), 0.4, hz + Math.cos(b) * (2 + rand() * 6), "leaf", Math.sin(b) * v * 0.6, 4 + rand() * 5, Math.cos(b) * v * 0.6, 0.6);
      }
    },
  };

  first: Cast = {
    id: "whirlwind", name: "Whirlwind", art: WHIRL_ART, wait: 6.5, act: "call",
    cast: (_at, angle, area, damage) => {
      const { p } = this.w.hero, w = this.whirls[this.next++ % this.whirls.length];
      Object.assign(w, { x: p.x + Math.sin(angle) * 4, z: p.z + Math.cos(angle) * 4, t: 0, area, damage, on: true, eaten: 0 });
      this.w.shake(0.3);
    },
  };

  second: Cast = {
    id: "lift", name: "Lift", art: LIFT_ART, wait: 4.4, act: "call", spot: { r: (area) => LIFT.r * area, far: 20 },
    cast: (at, _angle, area, damage) => {
      const { horde, titan, rand } = this.w, r = LIFT.r * area, caught = horde.within(at.x, at.z, r, 3);
      for (const f of caught) {
        horde.hurt(f, LIFT.harm * damage);
        horde.toss(f, 0, 0, 0, 0.22);
      }
      this.hoists.push({ x: at.x, z: at.z, r, t: 0, damage, dropped: false, foes: caught.map((f) => ({ f, high: 8 + rand() * 5 })) });
      if (fromTitan(this.w, at.x, at.z) < r) titan.hurt(LIFT.titan * damage), titan.rock(), (titan.slow = 2);
      this.w.ring(at.x, at.z, r * 0.7);
      this.w.shake(0.3);
      this.w.caught(caught.length, "lifted");
    },
  };

  reset(): void {
    this.gusts = [];
    this.hoists = [];
    for (const w of this.whirls) w.on = false;
  }

  /** A streak of moving air. */
  private gust(x: number, y: number, z: number, vx: number, vz: number, curl: number, left: number, wide: number, lift = 0): void {
    if (this.gusts.length < 160) this.gusts.push({ points: [{ x, y, z }], vx, vz, curl, left, full: left, wide, lift });
  }

  step(dt: number): void {
    const { ribbons } = this.w;
    this.gusts = this.gusts.filter((g) => {
      if ((g.left -= dt) <= 0) return false;
      const head = g.points[g.points.length - 1], a = g.curl * dt, c = Math.cos(a), s = Math.sin(a);
      [g.vx, g.vz] = [g.vx * c - g.vz * s, g.vx * s + g.vz * c];
      g.points.push({ x: head.x + g.vx * dt, y: Math.max(0.2, head.y + g.lift * dt), z: head.z + g.vz * dt });
      if (g.points.length > 9) g.points.shift();
      const k = Math.min(1, (g.left / g.full) * 2.2);
      ribbons.add(WIND, g.points, (q) => g.wide * k * Math.sin(Math.PI * Math.min(0.94, 0.08 + q * 0.9)), g.wide > 0.27 ? WHITE : PALE);
      return true;
    });
    for (const w of this.whirls) if (w.on) this.spin(w, dt);
    this.hoists = this.hoists.filter((h) => this.hold(h, dt));
  }

  private spin(w: Whirl, dt: number): void {
    const { horde, titan, aim, cards, debris, rand } = this.w, wide = Math.pow(w.area, 0.75), reach = WHIRL.r * wide, tall = WHIRL.tall * Math.min(1.5, Math.sqrt(Math.max(1, w.area)));
    w.t += dt;
    const strength = Math.min(1, w.t / 0.5) * Math.min(1, Math.max(0, (WHIRL.lasts - w.t) / 0.6)), dx = aim.x - w.x, dz = aim.z - w.z, d = Math.hypot(dx, dz), go = Math.min(WHIRL.speed * dt, d);
    w.on = w.t < WHIRL.lasts;
    const nx = w.x + (dx / (d || 1)) * go, nz = w.z + (dz / (d || 1)) * go;
    if (fromTitan(this.w, nx, nz) > Math.min(1, fromTitan(this.w, w.x, w.z))) (w.x = nx), (w.z = nz); // it stays against the titan, not under it
    w.col.set(w.x, w.z, 4.6 * wide * (0.4 + 0.6 * strength), tall, w.on ? strength : 0, dt);
    if (!w.on) return this.w.caught(w.eaten, "swallowed");
    for (const f of horde.foes) {
      const x = f.p.x - w.x, z = f.p.z - w.z, l = Math.hypot(x, z) || 1;
      if (l > reach || f.p.y > tall + 2 || f.state === "down") continue;
      if (f.state === "up") {
        // Dragged in along the ground, then snatched up.
        const pull = 13 * (1 - l / reach) + 4;
        f.p.x += (-(x / l) * pull + (z / l) * pull * 0.8) * dt;
        f.p.z += (-(z / l) * pull - (x / l) * pull * 0.8) * dt;
        f.stun = 0.15;
        if (l > reach * 0.62) continue;
        w.eaten++;
        horde.toss(f, 0, 6, 0);
      }
      if (f.p.y > tall * (0.62 + 0.3 * f.seed)) { // out of the top
        const k = 15 + rand() * 9;
        f.v.set((x / l) * k * 0.6 + (z / l) * k, 5 + rand() * 6, (z / l) * k * 0.6 - (x / l) * k);
        f.crash = WHIRL.fling * w.damage;
        f.float = 0;
        f.p.y = Math.max(f.p.y, tall + 2.1); // and past its reach
        continue;
      }
      const orbit = (1.1 + (f.p.y / tall) * 3.4) * wide * (0.8 + 0.4 * f.seed), round = 15 + 5 * f.seed, inward = Math.max(-14, Math.min(14, (orbit - l) * 6));
      f.float = 0.08;
      f.v.set((z / l) * round + (x / l) * inward, 5.5 + 4 * f.seed, -(x / l) * round + (z / l) * inward);
      horde.hurt(f, WHIRL.harm * w.damage * dt, 0);
      f.crash = WHIRL.fling * w.damage;
    }
    if (fromTitan(this.w, w.x, w.z) < reach) titan.hurt(WHIRL.titan * w.damage * dt), (titan.slow = 0.5);
    for (let k = 0; k < 2; k++) {
      const a = rand() * 6.283, r = reach * (0.35 + rand() * 0.5), v = 17, y = 0.3 + rand() * 1.4;
      this.gust(w.x + Math.sin(a) * r, y + (k ? rand() * tall * 0.7 : 0), w.z + Math.cos(a) * r, Math.cos(a) * v, -Math.sin(a) * v, -v / r, 0.42, 0.24, k ? 5 : 1.5);
      cards.add(VAPOUR, w.x + Math.sin(a) * r * 0.8, 0.4, w.z + Math.cos(a) * r * 0.8, Math.cos(a) * 9, 2 + rand() * 3, -Math.sin(a) * 9, 0.32 + rand() * 0.4, 0.55, { grow: 1.3, tint: DUST, see: rand() < 0.6 ? 1 : 0 });
    }
    if (rand() < dt * 22) { const a = rand() * 6.283; debris.fling(w.x + Math.sin(a) * 2, 1, w.z + Math.cos(a) * 2, "leaf", Math.cos(a) * 12, 12 + rand() * 8, -Math.sin(a) * 12, 0.8); }
    this.w.shake(0.16);
  }

  /** Up they go, there they hang, and down they come. */
  private hold(h: Hoist, dt: number): boolean {
    const { horde, cards, debris, rand } = this.w;
    h.t += dt;
    if (h.t < LIFT.hang) {
      for (const { f, high } of h.foes) {
        if (f.state !== "thrown") continue;
        f.float = 0.08;
        const want = high * Math.min(1, h.t / LIFT.rise) + Math.sin(h.t * 5 + f.seed * 20) * 0.4;
        f.v.set(f.v.x * 0.9, Math.max(-6, Math.min(22, (want - f.p.y) * 9)), f.v.z * 0.9);
      }
      if (h.t < LIFT.hang - 0.35) for (let k = Math.min(5, h.r * 0.4) * dt * 30; k > rand(); k--) {
        const a = rand() * 6.283, r = h.r * (0.25 + 0.75 * rand()), v = 9;
        this.gust(h.x + Math.sin(a) * r, 0.2 + rand() * 2, h.z + Math.cos(a) * r, Math.cos(a) * v, -Math.sin(a) * v, -v / r, 0.5, 0.17 + rand() * 0.14, 13 + rand() * 5);
      }
      return true;
    }
    if (!h.dropped) {
      h.dropped = true;
      for (const { f } of h.foes) if (f.state === "thrown") (f.float = 0), (f.crash = LIFT.crash * h.damage), f.v.set((rand() - 0.5) * 3, -40, (rand() - 0.5) * 3);
    }
    if (h.t < LIFT.hang + 0.2) return true;
    // The gust that slams them down spreads over the ground.
    for (const f of horde.within(h.x, h.z, h.r * 1.4, 1)) if (f.state === "up") horde.toss(f, (f.p.x - h.x) * 1.4, 5 + rand() * 3, (f.p.z - h.z) * 1.4);
    for (let i = 0; i < Math.min(60, h.r * 5); i++) {
      const a = rand() * 6.283, r = h.r * (0.5 + rand() * 0.5), k = 9 + rand() * 8;
      cards.add(VAPOUR, h.x + Math.sin(a) * r, 0.4, h.z + Math.cos(a) * r, Math.sin(a) * k, 1 + rand() * 2, Math.cos(a) * k, 0.4 + rand() * 0.45, 0.7, { grow: 1.5, drag: 3, tint: DUST, see: rand() < 0.5 ? 1 : 0 });
    }
    debris.burst(h.x, 0.4, h.z, 24, 10, "rubble", h.r * 0.8);
    this.w.ring(h.x, h.z, h.r * 0.8);
    this.w.shake(0.7);
    return false;
  }
}
