// Water: a jet that shoves whole files of soldiers back, a storm that beats them into the ground, and a tidal wave that
// carries them off.

import { hex, type RGB } from "../models";
import { GUN_ART, RAIN_ART, TIDE_ART } from "./art";
import { VIOLET, type Point } from "./effects";
import { JET, SPARK, SPLASH, STREAK, VAPOUR } from "./gl";
import type { Zone } from "./combos";
import { still, type Foe } from "./horde";
import { Roller } from "./wave";
import { fromTitan, onTitan, type Cast, type Element, type Held, type World } from "./world";

const GUN = { far: 25, speed: 42, half: 1.05, harm: 37, push: 11, titan: 400 };
const RAIN = { r: 8, harm: 13, blow: 15, lasts: 6, high: 15, titan: 190 };
const TIDE = { half: 9, far: 33, harm: 26, crash: 30, titan: 480 };
const three = (a: string, b: string, c: string): RGB[] => [hex(a), hex(b), hex(c)];
const RAIN_TINTS = three("#d8f2ff", "#8cc9f2", "#5aa2e0"), MUD_TINTS = three("#a9805a", "#7a5236", "#553522"), SNOW = three("#ffffff", "#e4f6ff", "#bfe4fa");
/** The cloud, as it is and with each of the others in it. */
const CLOUDS = { own: three("#55607f", "#6d7a9b", "#454d6b"), earth: three("#6e523f", "#8a6a50", "#533b2d"), fire: three("#e9e3e6", "#ffffff", "#cbbfca"), water: three("#33507e", "#4469a0", "#263c63"), lightning: three("#3c3566", "#554a8c", "#2b264c"), air: three("#cfe3f2", "#eef8ff", "#a9c9e2") };
interface Drop extends Point { vx: number; vy: number; vz: number; age: number; wide: number; damage: number; along: number; start: boolean }
interface Storm extends Zone { was: Zone["mix"]; full: number; lasts: number; bolt: number; t: number; tick: number; damage: number; puffs: [number, number, number, number, number][] }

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
    id: "watergun", name: "Water Gun", art: GUN_ART, part: "prime", leaves: "wet", steady: true,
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
      this.w.combos.sweep(hero.p.x, hero.p.z, a, 0.05, GUN.far, "water");
      cards.add(SPLASH, drop.x, drop.y, drop.z, s * 12 + (rand() - 0.5) * 9, 2 + rand() * 3, c * 12 + (rand() - 0.5) * 9, 0.16 + rand() * 0.14, 0.3, { fall: 16 });
    },
  };

  first: Cast = {
    id: "rain", name: "Rainstorm", art: RAIN_ART, part: "prime", leaves: "wet", wait: 7, act: "call", spot: { r: (area) => RAIN.r * area, far: 20 },
    cast: (at, _angle, area, damage) => {
      const { rand, pools } = this.w, r = RAIN.r * area, puffs: Storm["puffs"] = [];
      for (let i = 0; i < Math.min(60, 20 + r * 1.6); i++) { const a = rand() * 6.283, k = Math.sqrt(rand()) * r * 0.86; puffs.push([Math.sin(a) * k, rand() * 1.6, Math.cos(a) * k, 1.6 + rand() * 1.5 + r * 0.05, rand()]); }
      const storm: Storm = { row: "storm", mix: null, was: null, age: 0, x: at.x, z: at.z, r, full: r, lasts: RAIN.lasts, bolt: 0, t: 0, tick: 0.5, damage, puffs };
      this.storms.push(storm);
      this.w.combos.zones.push(storm);
      pools.add("water", at.x, at.z, r * 0.8, RAIN.lasts + 2.5).fade = 2.5;
      this.w.shake(0.25);
    },
  };

  second: Cast = {
    id: "tide", name: "Tidal Wave", art: TIDE_ART, part: "both", leaves: "wet", wait: 6, act: "push",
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
      if (hit) titan.hurt(GUN.titan * d.damage * dt), this.w.combos.primeTitan("wet", 5, "watergun");
      if (!hit && d.y > 0.1 && d.age < GUN.far / GUN.speed + 0.35) return true;
      for (let i = 0; i < 3; i++) cards.add(SPLASH, d.x, Math.max(0.2, d.y), d.z, d.vx * 0.15 + (rand() - 0.5) * 12, 3 + rand() * 7, d.vz * 0.15 + (rand() - 0.5) * 12, d.wide * (0.3 + rand() * 0.45), 0.3 + rand() * 0.3, { fall: 22 });
      return false;
    });
    const { drops } = this;
    if (!drops.length) return;
    for (const f of horde.foes) {
      if (f.state === "down" || f.p.y > 5 || f.golem > 0) continue;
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
    const { horde, cards, rand, combos } = this.w, k = 1 / GUN.speed, dx = d.vx * k, dz = d.vz * k, dead = horde.hurt(f, GUN.harm * d.damage * dt, 0);
    combos.prime(f, "wet", 5, "watergun");
    f.pushed += dt * 1.5;
    f.stun = 0.15;
    if (f.state === "up") {
      f.p.x += dx * GUN.push * dt;
      f.p.z += dz * GUN.push * dt;
      if (dead || (f.pushed > 0.42 && !still(f))) (f.pushed = 0), horde.toss(f, dx * (13 + rand() * 8), 4 + rand() * 5, dz * (13 + rand() * 8));
    } else f.v.x += dx * 30 * dt, f.v.z += dz * 30 * dt, (f.v.y = Math.max(f.v.y, 1.5));
    if (rand() < dt * 9) cards.add(SPLASH, f.p.x - dx * 0.5, f.p.y + 1.2, f.p.z - dz * 0.5, (rand() - 0.5) * 9, 3 + rand() * 4, (rand() - 0.5) * 9, 0.35 + rand() * 0.3, 0.35, { fall: 18 });
  }

  private rain(dt: number): void {
    const { cards, rand, stage, combos } = this.w, shade = (stage.ground as unknown as { uStorm: { value: { set(x: number, y: number, z: number, w: number): void } } }).uStorm.value;
    shade.set(0, 0, 0, 0);
    this.storms = this.storms.filter((s) => {
      s.t += dt;
      if (s.t > s.lasts) {
        combos.zones.splice(combos.zones.indexOf(s), 1);
        return false;
      }
      if (s.mix !== s.was) this.turn(s);
      const on = Math.min(1, s.t / 0.5) * Math.min(1, Math.max(0, (s.lasts - s.t) / 0.7)), { mix } = s, spread = (0.6 + 0.4 * on) * (s.r / s.full), clouds = CLOUDS[mix ?? "own"], swirl = mix === "air" ? s.age * 1.1 : 0, c = Math.cos(swirl), n = Math.sin(swirl);
      if (mix !== "fire" && mix !== "air") shade.set(s.x, s.z, s.r * 1.05, on);
      for (const [x, y, z, size, seed] of s.puffs) cards.show(VAPOUR, s.x + (x * c + z * n) * spread + Math.sin(s.t * 0.9 + seed * 9) * 0.5, RAIN.high + y, s.z + (z * c - x * n) * spread, size * on * (mix === "water" ? 1.25 : 1), 0.1, seed, clouds[Math.floor(seed * 3)], seed > 0.5 ? 1 : 0);
      const heavy = mix === "water" ? 1.7 : mix === "fire" ? 0.35 : 1;
      for (let k = Math.min(24, s.r * s.r * 0.16) * heavy * dt * 30 * on; k > rand(); k--) {
        const a = rand() * 6.283, r = Math.sqrt(rand()) * s.r, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r, pick = Math.floor(rand() * 3);
        if (mix === "air") {
          cards.add(VAPOUR, x + 2, rand() * RAIN.high, z, Math.cos(a) * 9, -11, -Math.sin(a) * 9, 0.14 + rand() * 0.14, 0.7, { tint: SNOW[pick] });
          cards.add(VAPOUR, x, 0.4 + rand() * 1.6, z, Math.cos(a) * 13, 0, -Math.sin(a) * 13, 0.35 + rand() * 0.4, 0.4, { grow: 0.6, tint: SNOW[pick], see: 1 });
          continue;
        }
        cards.add(STREAK, x + 1.2, RAIN.high - rand() * 6, z, -4, -46, 0, mix === "earth" ? 0.13 : 0.075, 0.4, { stretch: mix === "earth" ? 6 : 13, tint: (mix === "earth" ? MUD_TINTS : RAIN_TINTS)[pick] });
        if (rand() < 0.4 && mix !== "earth") cards.add(SPLASH, x, 0.15, z, (rand() - 0.5) * 3, 2.5 + rand() * 2.5, (rand() - 0.5) * 3, 0.16 + rand() * 0.16, 0.24, { fall: 16 });
        if (rand() < 0.4 && mix === "earth") this.w.debris.fling(x, 0.2, z, "mud", (rand() - 0.5) * 4, 3 + rand() * 3, (rand() - 0.5) * 4, 0.7);
      }
      combos.touch(s.x, s.z, s.r * 0.6, "water", s);
      this.under(s, dt, on);
      return true;
    });
  }

  /** Another element has got into the storm. */
  private turn(s: Storm): void {
    const { pools, cards, rand } = this.w;
    s.was = s.mix;
    s.lasts = Math.max(s.lasts, s.t + 4.5);
    if (s.mix === "water") {
      if (s.r < s.full * 1.2) s.r *= 1.35;
      s.lasts += 2.5;
      pools.add("water", s.x, s.z, s.r * 0.95, s.lasts - s.t + 2).fade = 2.5;
    } else if (s.mix === "earth") pools.add("mud", s.x, s.z, s.r * 0.85, s.lasts - s.t + 3).fade = 2.5;
    else if (s.mix === "air") pools.add("ice", s.x, s.z, s.r * 0.85, s.lasts - s.t + 2).fade = 2.5;
    else if (s.mix === "fire") for (let i = 0; i < 40; i++) { const a = rand() * 6.283, r = Math.sqrt(rand()) * s.r; cards.add(VAPOUR, s.x + Math.sin(a) * r, 0.5, s.z + Math.cos(a) * r, 0, 5 + rand() * 7, 0, 0.8 + rand(), 1, { grow: 1, drag: 1, see: rand() < 0.6 ? 1 : 0 }); }
    this.w.shake(0.35);
  }

  /** What it does to those beneath. */
  private under(s: Storm, dt: number, on: number): void {
    const { horde, titan, cards, rand, combos, arcs } = this.w, { mix } = s, under = horde.within(s.x, s.z, s.r, 2), leaves = mix === "earth" ? "grounded" : "wet";
    const harm = RAIN.harm * s.damage * dt * (mix === "fire" ? 3 : mix === "water" ? 1.8 : 1);
    for (const f of under) {
      if (horde.hurt(f, harm, 0)) horde.toss(f, (rand() - 0.5) * 4, 3, (rand() - 0.5) * 4);
      if (mix === "air") { if (rand() < dt * 1.4 && f.hp > 0 && !still(f) && !f.due) combos.put(f, "frozen", 5, "rain"), (f.stun = 0); }
      else if (mix !== "fire") combos.prime(f, leaves, 6, "rain");
      else f.stun = Math.max(f.stun, 0.12);
    }
    if (mix === "fire") for (let k = Math.min(9, s.r * 0.9) * on * dt * 30; k > rand(); k--) {
      const a = rand() * 6.283, r = Math.sqrt(rand()) * s.r;
      cards.add(VAPOUR, s.x + Math.sin(a) * r, 0.3 + rand() * 1.5, s.z + Math.cos(a) * r, (rand() - 0.5) * 3, 2.5 + rand() * 3, (rand() - 0.5) * 3, 0.6 + rand() * 0.8, 0.9, { grow: 0.8, tint: CLOUDS.fire[Math.floor(rand() * 3)], see: rand() < 0.75 ? 1 : 0 });
    }
    const near = fromTitan(this.w, s.x, s.z) < s.r;
    if (near) titan.hurt(RAIN.titan * s.damage * dt * (mix ? 1.4 : 1)), (titan.slow = 0.5), combos.primeTitan(mix === "air" ? "frozen" : leaves, 5, "rain");
    if (mix === "lightning") for (s.bolt -= dt; s.bolt <= 0 && on > 0.5; s.bolt += 0.22 / Math.min(2.5, s.r / RAIN.r)) {
      // A bolt out of the cloud, for a soldier if there is one.
      const f = under[Math.floor(rand() * under.length)], a = rand() * 6.283, r = Math.sqrt(rand()) * s.r, big = near && rand() < 0.35, spot = big ? titan.body(rand) : null;
      const x = spot?.x ?? f?.p.x ?? s.x + Math.sin(a) * r, z = spot?.z ?? f?.p.z ?? s.z + Math.cos(a) * r, y = spot?.y ?? 0.1;
      arcs.add({ x: x + (rand() - 0.5) * 3, y: RAIN.high, z: z + (rand() - 0.5) * 3 }, { x, y, z }, 0.62, 0.8, 0.12);
      cards.burst(SPARK, x, y + 0.6, z, 8, 14, 0.18, 0.4, { tint: rand() < 0.5 ? VIOLET : [1, 0.9, 0.4], fall: 14 });
      if (big) titan.hurt(110 * s.damage);
      for (const g of horde.within(x, z, 1.7, 3)) {
        horde.hurt(g, 40 * s.damage * combos.detonate(g, "lightning", "thunder"), 0.14);
        if (!still(g)) horde.toss(g, (g.p.x - x) * 4, 6 + rand() * 4, (g.p.z - z) * 4);
      }
      this.w.shake(0.22);
    }
    if (mix === "fire" || mix === "air") return;
    // Every so often a sheet of it comes down on a few and flattens them.
    for (s.tick -= dt; s.tick <= 0 && on > 0.5; s.tick += mix === "water" ? 0.09 : 0.16) {
      const f = under[Math.floor(rand() * under.length)], a = rand() * 6.283, r = Math.sqrt(rand()) * s.r, x = f?.p.x ?? s.x + Math.sin(a) * r, z = f?.p.z ?? s.z + Math.cos(a) * r, muddy = mix === "earth";
      for (let i = 0; i < 4; i++) cards.add(STREAK, x + 0.4 + (rand() - 0.5), RAIN.high - i * 3, z + (rand() - 0.5), -1.2, -60, 0, 0.16, 0.3, { stretch: 12, tint: (muddy ? MUD_TINTS : RAIN_TINTS)[i % 2] });
      if (muddy) this.w.debris.burst(x, 0.4, z, 7, 8, "mud", 0.6);
      else cards.burst(SPLASH, x, 0.3, z, 9, 8, 0.42, 0.35, { fall: 20 });
      for (const g of horde.within(x, z, 1.9, 2)) {
        horde.hurt(g, RAIN.blow * s.damage);
        if (!still(g)) horde.toss(g, (g.p.x - x) * 4 + (rand() - 0.5) * 3, 6 + rand() * 3, (g.p.z - z) * 4 + (rand() - 0.5) * 3);
      }
    }
  }

  /** The tide picks soldiers up and bears them along on its front until it breaks. */
  private carry(dt: number): void {
    const { horde, titan, cards, rand, combos } = this.w, { pace, high } = this.tide.of;
    for (const w of this.tide.waves) {
      if (!w.mesh.visible) continue;
      combos.touch(w.x + w.dx * w.dist, w.z + w.dz * w.dist, w.half * 0.7, "water");
      for (const f of horde.foes) {
        if (f.golem > 0 || f.gone) continue;
        if (!this.tide.on(w, f.p.x, f.p.z, 0.3) || f.p.y > 11) { if (!w.hit.has(f)) continue; }
        if (!w.hit.has(f)) {
          w.hit.add(f);
          horde.hurt(f, TIDE.harm * this.tideHarm * combos.detonate(f, "water", "tide", w.dx, w.dz));
          combos.prime(f, "wet", 6, "tide");
          if (still(f) || f.p.y > 4) continue; // it parts round statues
          horde.toss(f, w.dx * pace, 5, w.dz * pace);
        }
        if (f.state !== "thrown" || f.p.y < -0.2 || f.fate || f.struck || f.lifter === "chain") continue;
        // Bob about where the wave stands highest.
        const px = f.p.x - w.x, pz = f.p.z - w.z, side = px * w.dz - pz * w.dx, ahead = px * w.dx + pz * w.dz, want = w.dist + 1.4 + 2.2 * f.seed - (side / w.half) ** 2 * 2.4, up = high * (1.3 + 0.9 * Math.sin(w.age * 6 + f.seed * 30));
        f.float = 0.08;
        const v = pace + Math.max(-9, Math.min(9, (want - ahead) * 5));
        f.v.set(w.dx * v, Math.max(-9, Math.min(9, (up - f.p.y) * 6)), w.dz * v);
        f.crash = TIDE.crash * this.tideHarm;
      }
      if (titan.there && !w.hit.has(titan) && this.tide.on(w, titan.at.x, titan.at.y, 5)) w.hit.add(titan), titan.hurt(TIDE.titan * this.tideHarm * combos.strikeTitan("water", "tide")), titan.rock(), (titan.slow = 4), combos.primeTitan("wet", 6, "tide");
      this.w.shake(0.3);
    }
    for (const w of this.tide.step(dt)) {
      this.w.caught(w.hit.size, "washed away");
      this.w.shake(0.55);
      for (const f of w.hit as Set<Foe>) if (f.state === "thrown" && !f.fate && f.lifter !== "chain") f.v.set(w.dx * (14 + rand() * 9), f.seed < 0.5 ? -12 : 8, w.dz * (14 + rand() * 9));
      for (let i = 0; i < Math.min(120, w.half * 7); i++) {
        const s = (rand() * 2 - 1) * w.half, f = w.dist - (s / w.half) ** 2 * 2.4;
        cards.add(SPLASH, w.x + w.dx * f + w.dz * s, 0.5 + rand() * 2.5, w.z + w.dz * f - w.dx * s, w.dx * (6 + rand() * 12), 3 + rand() * 9, w.dz * (6 + rand() * 12), 0.5 + rand() * 0.8, 0.5 + rand() * 0.4, { fall: 22 });
      }
    }
  }
}
