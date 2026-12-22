// Water: a jet that shoves whole files of soldiers back, a storm that beats them into the ground, and a tidal wave that
// carries them off.

import { hex, type RGB } from "../models";
import { GUN_ART, RAIN_ART, TIDE_ART } from "./art";
import type { Point } from "./effects";
import { JET, SPLASH, STREAK, VAPOUR } from "./gl";
import type { Foe } from "./horde";
import { Roller } from "./wave";
import { fromTitan, onTitan, type Cast, type Element, type Held, type World } from "./world";

const GUN = { far: 25, speed: 42, half: 1.05, harm: 44, push: 11, titan: 400 };
const RAIN = { r: 8, harm: 13, blow: 15, lasts: 6, high: 15, titan: 190 };
const TIDE = { half: 9, far: 33, harm: 26, crash: 30, titan: 480 };
const RAIN_TINTS: RGB[] = [hex("#d8f2ff"), hex("#8cc9f2"), hex("#5aa2e0")], CLOUDS: RGB[] = [hex("#55607f"), hex("#6d7a9b"), hex("#454d6b")];
interface Drop extends Point { vx: number; vy: number; vz: number; age: number; wide: number; damage: number; along: number; start: boolean }
interface Storm { x: number; z: number; r: number; t: number; tick: number; damage: number; puffs: [number, number, number, number, number][] }

export class Water implements Element {
  readonly id = "water";
  readonly name = "Water";
  readonly ink = "#bff3ff";
  private drops: Drop[] = [];
  private storms: Storm[] = [];
  private tide: Roller;
  private tideHarm = 1;
  private running = false;
  private along = 0;

  constructor(private w: World) {
    this.tide = new Roller(w.stage, "water", w.debris, w.cards, w.pools);
  }

  held: Held = {
    id: "watergun", name: "Water Gun", art: GUN_ART, steady: true,
    hold: (dt, on, area, damage) => {
      const start = on && !this.running;
      this.running = on;
      if (!on) return;
      const { hero, titan, cards, rand } = this.w, a = hero.yaw + Math.sin(this.w.stage.motion.clock * 23) * 0.012, s = Math.sin(a), c = Math.cos(a);
      const drop: Drop = { x: hero.p.x + s * 1.2, y: 1.95, z: hero.p.z + c * 1.2, vx: s * GUN.speed, vy: 1.8, vz: c * GUN.speed, age: 0, wide: GUN.half * Math.pow(area, 0.7), damage, along: (this.along += GUN.speed * dt), start };
      if (onTitan(this.w, a, 0.02, GUN.far + 3)) {
        // Aimed at the titan, the jet climbs to its chest.
        const dx = titan.at.x - drop.x, dz = titan.at.y - drop.z, l = Math.hypot(dx, dz), time = l / GUN.speed;
        drop.vx = (dx / l) * GUN.speed;
        drop.vz = (dz / l) * GUN.speed;
        drop.vy = 9.5 / time + 7 * time;
      }
      this.drops.push(drop);
      cards.add(SPLASH, drop.x, drop.y, drop.z, s * 12 + (rand() - 0.5) * 9, 2 + rand() * 3, c * 12 + (rand() - 0.5) * 9, 0.16 + rand() * 0.14, 0.3, { fall: 16 });
    },
  };

  first: Cast = {
    id: "rain", name: "Rainstorm", art: RAIN_ART, wait: 7, act: "call", spot: { r: (area) => RAIN.r * area, far: 20 },
    cast: (at, _angle, area, damage) => {
      const { rand, pools } = this.w, r = RAIN.r * area, puffs: Storm["puffs"] = [];
      for (let i = 0; i < Math.min(60, 20 + r * 1.6); i++) { const a = rand() * 6.283, k = Math.sqrt(rand()) * r * 0.86; puffs.push([Math.sin(a) * k, rand() * 1.6, Math.cos(a) * k, 1.6 + rand() * 1.5 + r * 0.05, rand()]); }
      this.storms.push({ x: at.x, z: at.z, r, t: 0, tick: 0.5, damage, puffs });
      pools.add("water", at.x, at.z, r * 0.8, RAIN.lasts + 2.5).fade = 2.5;
      this.w.shake(0.25);
    },
  };

  second: Cast = {
    id: "tide", name: "Tidal Wave", art: TIDE_ART, wait: 6, act: "push",
    cast: (_at, angle, area, damage) => {
      const { p } = this.w.hero;
      this.tideHarm = damage;
      this.tide.roll(p.x, p.z, angle, TIDE.half * area, TIDE.far * Math.max(1, Math.sqrt(area)));
      this.w.shake(0.5);
    },
  };

  reset(): void {
    this.drops = [];
    this.storms = [];
  }

  step(dt: number): void {
    this.jet(dt);
    this.rain(dt);
    this.carry(dt);
  }

  private jet(dt: number): void {
    const { horde, titan, cards, ribbons, rand } = this.w;
    this.drops = this.drops.filter((d) => {
      d.age += dt;
      d.vy -= 14 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      const hit = fromTitan(this.w, d.x, d.z) < -1.5 && d.y > 3;
      if (hit) titan.hurt(GUN.titan * d.damage * dt);
      if (!hit && d.y > 0.1 && d.age < GUN.far / GUN.speed + 0.35) return true;
      for (let i = 0; i < 3; i++) cards.add(SPLASH, d.x, Math.max(0.2, d.y), d.z, d.vx * 0.15 + (rand() - 0.5) * 12, 3 + rand() * 7, d.vz * 0.15 + (rand() - 0.5) * 12, d.wide * (0.3 + rand() * 0.45), 0.3 + rand() * 0.3, { fall: 22 });
      return false;
    });
    const { drops } = this;
    if (!drops.length) return;
    for (const f of horde.foes) {
      if (f.state === "down" || f.p.y > 5) continue;
      const by = drops.find((d) => (f.p.x - d.x) ** 2 + (f.p.z - d.z) ** 2 < (d.wide + 0.55) ** 2 && Math.abs(f.p.y + 0.9 - d.y) < 2.6);
      if (by) this.soak(f, by, dt);
    }
    // One ribbon for each time the button was held.
    let run: Drop[] = [];
    const draw = () => {
      if (run.length > 1) ribbons.add(JET, run, (k) => run[0].wide * (0.55 + 1.15 * (1 - k)) * Math.min(1, 0.25 + k * 7), [1, 1, 1], 0, -run[0].along);
      run = [];
    };
    for (const d of drops) {
      if (d.start) draw();
      run.push(d);
    }
    draw();
  }

  private soak(f: Foe, d: Drop, dt: number): void {
    const { horde, cards, rand } = this.w, k = 1 / GUN.speed, dx = d.vx * k, dz = d.vz * k, dead = horde.hurt(f, GUN.harm * d.damage * dt, 0);
    horde.cover(f, "wet", 3, 1.5);
    f.pushed += dt * 1.5;
    f.stun = 0.15;
    if (f.state === "up") {
      f.p.x += dx * GUN.push * dt;
      f.p.z += dz * GUN.push * dt;
      if (dead || f.pushed > 0.42) (f.pushed = 0), horde.toss(f, dx * (13 + rand() * 8), 4 + rand() * 5, dz * (13 + rand() * 8));
    } else f.v.x += dx * 30 * dt, f.v.z += dz * 30 * dt, (f.v.y = Math.max(f.v.y, 1.5));
    if (rand() < dt * 9) cards.add(SPLASH, f.p.x - dx * 0.5, f.p.y + 1.2, f.p.z - dz * 0.5, (rand() - 0.5) * 9, 3 + rand() * 4, (rand() - 0.5) * 9, 0.35 + rand() * 0.3, 0.35, { fall: 18 });
  }

  private rain(dt: number): void {
    const { horde, titan, cards, rand, stage } = this.w, shade = (stage.ground as unknown as { uStorm: { value: { set(x: number, y: number, z: number, w: number): void } } }).uStorm.value;
    shade.set(0, 0, 0, 0);
    this.storms = this.storms.filter((s) => {
      s.t += dt;
      const on = Math.min(1, s.t / 0.5) * Math.min(1, Math.max(0, (RAIN.lasts - s.t) / 0.7));
      if (s.t > RAIN.lasts) return false;
      shade.set(s.x, s.z, s.r * 1.05, on);
      for (const [x, y, z, size, seed] of s.puffs) cards.show(VAPOUR, s.x + x * (0.6 + 0.4 * on) + Math.sin(s.t * 0.9 + seed * 9) * 0.5, RAIN.high + y, s.z + z * (0.6 + 0.4 * on), size * on, 0.1, seed, CLOUDS[Math.floor(seed * 3)], seed > 0.5 ? 1 : 0);
      for (let n = Math.min(24, s.r * s.r * 0.16) * dt * 30 * on; n > rand(); n--) {
        const a = rand() * 6.283, r = Math.sqrt(rand()) * s.r, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
        cards.add(STREAK, x + 1.2, RAIN.high - rand() * 6, z, -4, -46, 0, 0.075, 0.4, { stretch: 13, tint: RAIN_TINTS[Math.floor(rand() * 3)] });
        if (rand() < 0.4) cards.add(SPLASH, x, 0.15, z, (rand() - 0.5) * 3, 2.5 + rand() * 2.5, (rand() - 0.5) * 3, 0.16 + rand() * 0.16, 0.24, { fall: 16 });
      }
      const under = horde.within(s.x, s.z, s.r, 2);
      for (const f of under) {
        if (horde.hurt(f, RAIN.harm * s.damage * dt, 0)) horde.toss(f, (rand() - 0.5) * 4, 3, (rand() - 0.5) * 4);
        horde.cover(f, "wet", 3, 1);
      }
      if (fromTitan(this.w, s.x, s.z) < s.r) titan.hurt(RAIN.titan * s.damage * dt), (titan.slow = 0.5);
      // Every so often a sheet of it comes down on a few and flattens them.
      for (s.tick -= dt; s.tick <= 0 && on > 0.5; s.tick += 0.16) {
        const f = under[Math.floor(rand() * under.length)], a = rand() * 6.283, r = Math.sqrt(rand()) * s.r, x = f?.p.x ?? s.x + Math.sin(a) * r, z = f?.p.z ?? s.z + Math.cos(a) * r;
        for (let i = 0; i < 4; i++) cards.add(STREAK, x + 0.4 + (rand() - 0.5), RAIN.high - i * 3, z + (rand() - 0.5), -1.2, -60, 0, 0.16, 0.3, { stretch: 12, tint: RAIN_TINTS[i % 2] });
        cards.burst(SPLASH, x, 0.3, z, 9, 8, 0.42, 0.35, { fall: 20 });
        for (const g of horde.within(x, z, 1.9, 2)) horde.hurt(g, RAIN.blow * s.damage), horde.toss(g, (g.p.x - x) * 4 + (rand() - 0.5) * 3, 6 + rand() * 3, (g.p.z - z) * 4 + (rand() - 0.5) * 3);
      }
      return true;
    });
  }

  /** The tide picks soldiers up and bears them along on its front until it breaks. */
  private carry(dt: number): void {
    const { horde, titan, cards, rand } = this.w, { pace, high } = this.tide.of;
    for (const w of this.tide.waves) {
      if (!w.mesh.visible) continue;
      for (const f of horde.foes) {
        if (!this.tide.on(w, f.p.x, f.p.z, 0.3) || f.p.y > 7) { if (!w.hit.has(f)) continue; }
        if (!w.hit.has(f)) {
          w.hit.add(f);
          horde.hurt(f, TIDE.harm * this.tideHarm);
          horde.cover(f, "wet", 5);
          horde.toss(f, w.dx * pace, 5, w.dz * pace);
        }
        if (f.state !== "thrown" || f.p.y < -0.2) continue;
        // Bob about where the wave stands highest.
        const px = f.p.x - w.x, pz = f.p.z - w.z, side = px * w.dz - pz * w.dx, ahead = px * w.dx + pz * w.dz, want = w.dist + 1.4 + 2.2 * f.seed - (side / w.half) ** 2 * 2.4, up = high * (1.3 + 0.9 * Math.sin(w.age * 6 + f.seed * 30));
        f.float = 0.08;
        const v = pace + Math.max(-9, Math.min(9, (want - ahead) * 5));
        f.v.set(w.dx * v, Math.max(-9, Math.min(9, (up - f.p.y) * 6)), w.dz * v);
        f.crash = TIDE.crash * this.tideHarm;
      }
      if (titan.there && !w.hit.has(titan) && this.tide.on(w, titan.at.x, titan.at.y, 5)) w.hit.add(titan), titan.hurt(TIDE.titan * this.tideHarm), titan.rock(), (titan.slow = 4);
      this.w.shake(0.3);
    }
    for (const w of this.tide.step(dt)) {
      this.w.caught(w.hit.size, "washed away");
      this.w.shake(0.55);
      for (const f of w.hit as Set<Foe>) if (f.state === "thrown") f.v.set(w.dx * (14 + rand() * 9), f.seed < 0.5 ? -12 : 8, w.dz * (14 + rand() * 9));
      for (let i = 0; i < Math.min(120, w.half * 7); i++) {
        const s = (rand() * 2 - 1) * w.half, f = w.dist - (s / w.half) ** 2 * 2.4;
        cards.add(SPLASH, w.x + w.dx * f + w.dz * s, 0.5 + rand() * 2.5, w.z + w.dz * f - w.dx * s, w.dx * (6 + rand() * 12), 3 + rand() * 9, w.dz * (6 + rand() * 12), 0.5 + rand() * 0.8, 0.5 + rand() * 0.4, { fall: 22 });
      }
    }
  }
}
