// Water: a jet that shoves whole files of soldiers back, a storm that beats them into the ground, and a tidal wave that
// carries them off.

import { hex, type RGB } from "../../pixel3d/models";
import { GUN_ART, MAEL_ART, RAIN_ART, TIDE_ART } from "../art";
import { VIOLET, type Point } from "../effects";
import { JET, SPARK, SPLASH, STREAK, VAPOUR } from "../gl";
import type { Zone } from "../combos";
import { PROC } from "../spells";
import { still, type Foe } from "../horde";
import { Roller } from "../wave";
import { fromBoss, onBoss, type Cast, type Element, type Held, type World } from "../world";

const SWORD: RGB = hex("#e6eef8");
const GUN = { far: 25, speed: 42, half: 1.05, harm: 112, push: 11, boss: 620 };
const RAIN = { r: 8, harm: 25, blow: 28, lasts: 6, high: 15, boss: 120 };
const TIDE = { half: 9, far: 33, harm: 44, crash: 42, boss: 480 };
const MAEL = { r: 15, lasts: 3.6, harm: 34, burst: 120, boss: 900 };
const three = (a: string, b: string, c: string): RGB[] => [hex(a), hex(b), hex(c)];
const RAIN_TINTS = three("#d8f2ff", "#8cc9f2", "#5aa2e0"), MUD_TINTS = three("#a9805a", "#7a5236", "#553522"), SNOW = three("#ffffff", "#e4f6ff", "#bfe4fa"), SUN_TINTS = three("#fff6c8", "#ffe27a", "#ffc94a"), DARK_TINTS = three("#b98af0", "#7f4cc0", "#4f2a86");
/** The cloud, as it is and with each of the others in it. */
const CLOUDS = { steel: three("#8b95a8", "#aab4c6", "#6c7588"), light: three("#ffe9a8", "#fff8dc", "#f2c862"), shadow: three("#3a2458", "#553480", "#271840"), own: three("#55607f", "#6d7a9b", "#454d6b"), earth: three("#6e523f", "#8a6a50", "#533b2d"), fire: three("#e9e3e6", "#ffffff", "#cbbfca"), water: three("#33507e", "#4469a0", "#263c63"), lightning: three("#3c3566", "#554a8c", "#2b264c"), air: three("#cfe3f2", "#eef8ff", "#a9c9e2") };
interface Drop extends Point { vx: number; vy: number; vz: number; age: number; wide: number; damage: number; along: number; start: boolean; lane: number }
interface Mael { x: number; z: number; r: number; t: number; damage: number }
interface Storm extends Zone { was: Zone["mix"]; full: number; lasts: number; bolt: number; t: number; tick: number; damage: number; puffs: [number, number, number, number, number][] }

export class Water implements Element {
  readonly id = "water";
  private drops: Drop[] = [];
  private storms: Storm[] = [];
  private tide: Roller;
  private tideHarm = 1;
  private running = false;
  private along = 0;
  private maels: Mael[] = [];
  /** How long each foe has been held in the jet. */
  private held_for = new WeakMap<Foe, number>();
  private hiss = 0;
  /** Waves that are already on their way back. */
  private back = new Set<object>();

  constructor(private w: World) {
    this.tide = new Roller(w.stage, "water", w.debris, w.cards, w.pools, 4);
  }

  held: Held = {
    id: "watergun", name: "Water Gun", art: GUN_ART, part: "prime", leaves: "wet", pose: "pour",
    hold: (dt, on, area, damage) => {
      const start = on && !this.running;
      this.running = on;
      if (!on) return;
      const { hero, boss, cards, rand, build } = this.w, round = this.w.stage.motion.clock * 2.6, lanes = [0, ...(build.has("trijet") ? [-0.2, 0.2] : []), ...(build.has("sprinkler") ? [round, round + 2.094, round + 4.189] : [])];
      damage *= build.speed * (build.has("pressure") ? 1.8 : 1);
      if ((this.hiss -= dt) <= 0) (this.hiss = 0.17), this.w.sound("spray", hero.p.x, hero.p.z, 0.5);
      this.along += GUN.speed * dt;
      for (const [lane, off] of lanes.entries()) {
      const a = hero.yaw + off + Math.sin(this.w.stage.motion.clock * 23) * 0.012, s = Math.sin(a), c = Math.cos(a);
      const drop: Drop = { x: hero.p.x + s * 1.2, y: 1.95, z: hero.p.z + c * 1.2, vx: s * GUN.speed, vy: 1.8, vz: c * GUN.speed, age: 0, wide: GUN.half * Math.pow(area, 0.7) * (lane ? 0.8 : 1), damage: damage * (lane ? 0.7 : 1), along: this.along, start, lane };
      if (!lane && onBoss(this.w, a, 0.02, GUN.far + 3)) {
        // Aimed at the boss, the jet climbs to its chest.
        const dx = boss.at.x - drop.x, dz = boss.at.y - drop.z, l = Math.hypot(dx, dz), time = l / GUN.speed;
        drop.vx = (dx / l) * GUN.speed;
        drop.vz = (dz / l) * GUN.speed;
        drop.vy = (boss.tall * 0.45) / time + 7 * time;
      }
      this.drops.push(drop);
      this.w.combos.sweep(hero.p.x, hero.p.z, a, 0.05, GUN.far, "water");
      cards.add(SPLASH, drop.x, drop.y, drop.z, s * 12 + (rand() - 0.5) * 9, 2 + rand() * 3, c * 12 + (rand() - 0.5) * 9, 0.16 + rand() * 0.14, 0.3, { fall: 16 });
      }
    },
  };

  first: Cast = {
    id: "rain", name: "Rainstorm", art: RAIN_ART, part: "prime", leaves: "wet", wait: 7, act: "call", say: "Soaks and batters a wide circle.", spot: { r: (area) => RAIN.r * area, far: 20 },
    cast: (at, _angle, area, damage) => {
      const { rand, pools } = this.w, r = RAIN.r * area * (this.w.build.has("monsoon") ? 1.6 : 1), puffs: Storm["puffs"] = [];
      for (let i = 0; i < Math.min(60, 20 + r * 1.6); i++) { const a = rand() * 6.283, k = Math.sqrt(rand()) * r * 0.86; puffs.push([Math.sin(a) * k, rand() * 1.6, Math.cos(a) * k, 1.6 + rand() * 1.5 + r * 0.05, rand()]); }
      const there = this.storms.find((s) => Math.hypot(s.x - at.x, s.z - at.z) < s.r * 0.75 && s.lasts - s.t > 0.8);
      if (there) { (there.lasts = Math.max(there.lasts, there.t + RAIN.lasts * 0.8)), (there.damage = Math.min(damage * 2, Math.max(there.damage, damage) * 1.12)); return; }
      if (this.storms.length >= 3) { const old = this.storms.reduce((a, b) => (a.lasts - a.t < b.lasts - b.t ? a : b)); old.lasts = Math.min(old.lasts, old.t + 0.7); }
      const storm: Storm = { row: "storm", by: this.w.hero.slot, mix: null, was: null, age: 0, x: at.x, z: at.z, r, full: r, lasts: RAIN.lasts, bolt: 0, t: 0, tick: 0.5, damage, puffs };
      this.storms.push(storm);
      this.w.combos.zones.push(storm);
      pools.add("water", at.x, at.z, r * 0.8, RAIN.lasts + 2.5).fade = 2.5;
      this.w.shake(0.25);
      this.w.sound("rain", at.x, at.z);
    },
  };

  second: Cast = {
    id: "tide", name: "Tidal Wave", art: TIDE_ART, part: "both", leaves: "wet", wait: 6, act: "push", say: "Picks up everyone in its way and breaks on the rest.",
    cast: (_at, angle, area, damage) => {
      const { p } = this.w.hero;
      this.tideHarm = damage;
      this.tide.roll(p.x, p.z, angle, TIDE.half * area, TIDE.far * Math.max(1, Math.sqrt(area)));
      this.w.shake(0.5);
      this.w.sound("wave", p.x, p.z);
    },
  };

  ult: Cast = {
    id: "maelstrom", name: "Maelstrom", art: MAEL_ART, part: "both", leaves: "wet", wait: 0, act: "raise", spot: { r: (area) => MAEL.r * Math.pow(area, 0.6), far: 18 }, say: "Drags everyone round and in, then blows them into the sky.",
    cast: (at, _angle, area, damage) => {
      const r = MAEL.r * Math.pow(area, 0.6);
      this.maels.push({ x: at.x, z: at.z, r, t: 0, damage });
      this.w.pools.add("water", at.x, at.z, r * 0.9, MAEL.lasts + 4).fade = 3;
      this.w.sound("wave", at.x, at.z, 1.4);
      this.w.shake(0.8);
    },
  };
  private swirl(m: Mael, dt: number): boolean {
    const { horde, cards, rand, combos, boss } = this.w, k = Math.min(1, m.t / 0.6);
    m.t += dt;
    const over = m.t >= MAEL.lasts;
    combos.touch(m.x, m.z, m.r * 0.8, "water");
    for (const f of horde.foes) {
      const x = f.p.x - m.x, z = f.p.z - m.z, l = Math.hypot(x, z) || 1;
      if (l > m.r || f.state === "down" || f.golem > 0 || f.gone || f.p.y > 16 || still(f)) continue;
      if (over) {
        horde.hurt(f, MAEL.burst * m.damage * combos.detonate(f, "water", "maelstrom", x, z));
        horde.toss(f, (x / l) * (3 + rand() * 6), 24 + rand() * 12, (z / l) * (3 + rand() * 6), 1.3);
        f.crash = 60 * m.damage;
        f.lifter = "maelstrom";
        continue;
      }
      if (f.big && f.state === "up") { horde.hurt(f, MAEL.harm * m.damage * dt, 0, 0.1 * dt); f.slow = 0.5; combos.prime(f, "wet", 5, "maelstrom"); f.p.x -= (x / l) * 3 * dt; f.p.z -= (z / l) * 3 * dt; continue; }
      if (f.state === "up") horde.toss(f, 0, 4, 0, 0.3), (f.lifter = "maelstrom");
      if (f.fate || f.struck) continue;
      // Round and in, faster towards the middle.
      const inward = l > 1.5 ? 4 + 5 * (m.t / MAEL.lasts) : 0, round = (9 + 9 * (1 - l / m.r)) * k;
      f.float = 0.08;
      f.v.set((z / l) * round - (x / l) * inward, (0.7 + 0.5 * Math.sin(m.t * 5 + f.seed * 20) - f.p.y) * 6, -(x / l) * round - (z / l) * inward);
      horde.hurt(f, MAEL.harm * m.damage * dt, 0, 0.1 * dt);
      combos.prime(f, "wet", 6, "maelstrom");
    }
    if (fromBoss(this.w, m.x, m.z) < m.r) boss.hurt(over ? MAEL.boss * m.damage * combos.strikeBoss("water", "maelstrom") : 160 * m.damage * dt), (boss.slow = 0.5), combos.primeBoss("wet", 5, "maelstrom");
    for (let i = 0; i < 26; i++) {
      const a = rand() * 6.283, d = m.r * (0.12 + 0.88 * Math.sqrt(rand())) * k, v = 12 + 10 * (1 - d / m.r);
      cards.add(SPLASH, m.x + Math.sin(a) * d, 0.3 + rand() * 0.6, m.z + Math.cos(a) * d, Math.cos(a) * v - Math.sin(a) * 5, 0.5 + rand() * 1.5, -Math.sin(a) * v - Math.cos(a) * 5, 0.5 + rand() * 0.8, 0.4, { fall: 3 });
    }
    this.w.shake(0.14);
    if (!over) return true;
    for (let i = 0; i < 150; i++) { const a = rand() * 6.283, d = Math.sqrt(rand()) * m.r * 0.6; cards.add(SPLASH, m.x + Math.sin(a) * d, 0.5, m.z + Math.cos(a) * d, Math.sin(a) * 7, 16 + rand() * 26, Math.cos(a) * 7, 0.8 + rand() * 1.4, 0.8 + rand() * 0.5, { fall: 34 }); }
    this.w.ring(m.x, m.z, m.r * 0.5);
    this.w.shake(1);
    this.w.sound("boom", m.x, m.z, 1.2);
    this.w.caught(horde.within(m.x, m.z, m.r, 6).length, "drowned");
    return false;
  }

  reset(): void {
    this.drops = [];
    this.storms = [];
    this.maels = [];
    for (const w of this.tide.waves) w.mesh.visible = false;
  }

  step(dt: number): void {
    this.jet(dt);
    this.rain(dt);
    this.carry(dt);
    this.maels = this.maels.filter((m) => this.swirl(m, dt));
  }

  private jet(dt: number): void {
    const { horde, boss, cards, ribbons, rand } = this.w;
    this.drops = this.drops.filter((d) => {
      d.age += dt;
      d.vy -= 14 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      const hit = fromBoss(this.w, d.x, d.z) < -0.2 * this.w.boss.girth && d.y > 1;
      if (hit) boss.hurt(GUN.boss * d.damage * dt), this.w.combos.primeBoss("wet", 5, "watergun");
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
    const lanes = drops.some((d) => d.lane) ? [0, 1, 2, 3, 4, 5] : [0];
    const draw = () => {
      if (run.length > 1) ribbons.add(JET, run, (k) => run[0].wide * (0.55 + 1.15 * (1 - k)) * Math.min(1, 0.25 + k * 7), [1, 1, 1], 0, -run[0].along);
      run = [];
    };
    for (const lane of lanes) {
      for (const d of drops) {
        if (d.lane !== lane) continue;
        if (d.start) draw();
        run.push(d);
      }
      draw();
    }
  }

  private soak(f: Foe, d: Drop, dt: number): void {
    const { horde, cards, rand, combos } = this.w, k = 1 / GUN.speed, dx = d.vx * k, dz = d.vz * k, push = GUN.push * (this.w.build.has("pressure") ? 1.5 : 1);
    horde.main = true;
    const dead = horde.hurt(f, GUN.harm * d.damage * dt, 0, PROC["water.held"] * dt);
    horde.main = false;
    combos.prime(f, "wet", 5, "watergun");
    if (this.w.build.has("coldsnap") && !still(f) && f.hp > 0 && !f.due) {
      const t = (this.held_for.get(f) ?? 0) + dt;
      this.held_for.set(f, t);
      if (t > (f.big ? 2.2 : 0.55)) this.held_for.set(f, 0), combos.put(f, "frozen", 5, "watergun"), cards.burst(SPLASH, f.p.x, 1, f.p.z, 3, 4, 0.3, 0.3);
      if (still(f)) return;
    }
    f.pushed += dt * 1.5;
    f.stun = 0.15;
    if (f.state === "up") {
      f.p.x += dx * push * dt;
      f.p.z += dz * push * dt;
      if (dead || (f.pushed > 0.42 && !still(f))) (f.pushed = 0), horde.toss(f, dx * (13 + rand() * 8), 4 + rand() * 5, dz * (13 + rand() * 8));
    } else f.v.x += dx * 30 * dt, f.v.z += dz * 30 * dt, (f.v.y = Math.max(f.v.y, 1.5));
    if (rand() < dt * 9) cards.add(SPLASH, f.p.x - dx * 0.5, f.p.y + 1.2, f.p.z - dz * 0.5, (rand() - 0.5) * 9, 3 + rand() * 4, (rand() - 0.5) * 9, 0.35 + rand() * 0.3, 0.35, { fall: 18 });
  }

  private rain(dt: number): void {
    const { cards, rand, combos, build, hero, heroes, aim } = this.w, follows = build.has("monsoon"), mends = build.has("oasis");
    this.storms = this.storms.filter((s) => {
      s.t += dt;
      if (s.t > s.lasts) {
        combos.zones.splice(combos.zones.indexOf(s), 1);
        return false;
      }
      if (s.mix !== s.was) this.turn(s);
      const on = Math.min(1, s.t / 0.5) * Math.min(1, Math.max(0, (s.lasts - s.t) / 0.7)), { mix } = s, spread = (0.6 + 0.4 * on) * (s.r / s.full), clouds = CLOUDS[mix ?? "own"], swirl = mix === "air" ? s.age * 1.1 : 0, c = Math.cos(swirl), n = Math.sin(swirl);
      if (mix !== "fire" && mix !== "air" && mix !== "light") this.w.shade(s.x, s.z, s.r * 1.05, on);
      if (follows && hero.alive) { const dx = aim.x - s.x, dz = aim.z - s.z, l = Math.hypot(dx, dz) || 1, go = Math.min(l, 5 * dt); s.x += (dx / l) * go; s.z += (dz / l) * go; }
      if (mends) for (const h of heroes) if (h.mine && Math.hypot(h.p.x - s.x, h.p.z - s.z) < s.r) h.heal(9 * dt);
      for (const [x, y, z, size, seed] of s.puffs) cards.show(VAPOUR, s.x + (x * c + z * n) * spread + Math.sin(s.t * 0.9 + seed * 9) * 0.5, RAIN.high + y, s.z + (z * c - x * n) * spread, size * on * (mix === "water" ? 1.25 : 1), 0.1, seed, clouds[Math.floor(seed * 3)], seed > 0.5 || s.r > 9.5 ? 1 : 0);
      const heavy = mix === "water" ? 1.7 : mix === "fire" ? 0.35 : 1;
      for (let k = Math.min(24, s.r * s.r * 0.16) * heavy * dt * 30 * on; k > rand(); k--) {
        const a = rand() * 6.283, r = Math.sqrt(rand()) * s.r, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r, pick = Math.floor(rand() * 3);
        if (mix === "air") {
          cards.add(VAPOUR, x + 2, rand() * RAIN.high, z, Math.cos(a) * 9, -11, -Math.sin(a) * 9, 0.14 + rand() * 0.14, 0.7, { tint: SNOW[pick] });
          cards.add(VAPOUR, x, 0.4 + rand() * 1.6, z, Math.cos(a) * 13, 0, -Math.sin(a) * 13, 0.35 + rand() * 0.4, 0.4, { grow: 0.6, tint: SNOW[pick], see: 1 });
          continue;
        }
        cards.add(STREAK, x + 1.2, RAIN.high - rand() * 6, z, -4, -46, 0, mix === "earth" ? 0.13 : 0.075, 0.4, { stretch: mix === "earth" ? 6 : 13, tint: (mix === "earth" ? MUD_TINTS : mix === "light" ? SUN_TINTS : mix === "shadow" ? DARK_TINTS : RAIN_TINTS)[pick] });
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
    const { horde, boss, cards, rand, combos, arcs } = this.w, { mix } = s, under = horde.within(s.x, s.z, s.r, 2), leaves = mix === "earth" ? "grounded" : mix === "light" ? "judged" : mix === "shadow" ? "cursed" : "wet";
    const harm = RAIN.harm * s.damage * dt * (mix === "fire" ? 3 : mix === "water" ? 1.8 : 1);
    for (const f of under) {
      if (horde.hurt(f, harm, 0, PROC["water.first"] * dt)) horde.toss(f, (rand() - 0.5) * 4, 3, (rand() - 0.5) * 4);
      if (mix === "air") { if (rand() < dt * 1.4 && f.hp > 0 && !still(f) && !f.due) combos.put(f, "frozen", 5, "rain"), (f.stun = 0); }
      else if (mix !== "fire") combos.prime(f, leaves, 6, "rain");
      else f.stun = Math.max(f.stun, 0.12);
    }
    if (mix === "fire") for (let k = Math.min(9, s.r * 0.9) * on * dt * 30; k > rand(); k--) {
      const a = rand() * 6.283, r = Math.sqrt(rand()) * s.r;
      cards.add(VAPOUR, s.x + Math.sin(a) * r, 0.3 + rand() * 1.5, s.z + Math.cos(a) * r, (rand() - 0.5) * 3, 2.5 + rand() * 3, (rand() - 0.5) * 3, 0.6 + rand() * 0.8, 0.9, { grow: 0.8, tint: CLOUDS.fire[Math.floor(rand() * 3)], see: rand() < 0.75 ? 1 : 0 });
    }
    const near = fromBoss(this.w, s.x, s.z) < s.r;
    if (near) boss.hurt(RAIN.boss * s.damage * dt * (mix ? 1.4 : 1)), (boss.slow = 0.5), combos.primeBoss(mix === "air" ? "frozen" : leaves, 5, "rain");
    if (mix === "lightning") for (s.bolt -= dt; s.bolt <= 0 && on > 0.5; s.bolt += 0.22 / Math.min(2.5, s.r / RAIN.r)) {
      // A bolt out of the cloud, for a soldier if there is one.
      const f = under[Math.floor(rand() * under.length)], a = rand() * 6.283, r = Math.sqrt(rand()) * s.r, big = near && rand() < 0.35, spot = big ? boss.body(rand) : null;
      const x = spot?.x ?? f?.p.x ?? s.x + Math.sin(a) * r, z = spot?.z ?? f?.p.z ?? s.z + Math.cos(a) * r, y = spot?.y ?? 0.1;
      arcs.add({ x: x + (rand() - 0.5) * 3, y: RAIN.high, z: z + (rand() - 0.5) * 3 }, { x, y, z }, 0.62, 0.8, 0.12);
      cards.burst(SPARK, x, y + 0.6, z, 8, 14, 0.18, 0.4, { tint: rand() < 0.5 ? VIOLET : [1, 0.9, 0.4], fall: 14 });
      if (big) boss.hurt(45 * s.damage);
      for (const g of horde.within(x, z, 1.7, 3)) {
        horde.of = "lightning";
        horde.hurt(g, 40 * s.damage * combos.detonate(g, "lightning", "thunder"), 0.14, 0.1);
        horde.of = "water";
        if (!still(g)) horde.toss(g, (g.p.x - x) * 4, 6 + rand() * 4, (g.p.z - z) * 4);
      }
      this.w.shake(0.22);
    }
    if (mix === "light") for (const h of this.w.heroes) if (h.mine && Math.hypot(h.p.x - s.x, h.p.z - s.z) < s.r) h.heal(12 * dt);
    if (mix === "fire" || mix === "air") return;
    // Every so often a sheet of it comes down on a few and flattens them.
    for (s.tick -= dt; s.tick <= 0 && on > 0.5; s.tick += mix === "water" ? 0.09 : 0.16) {
      const f = under[Math.floor(rand() * under.length)], a = rand() * 6.283, r = Math.sqrt(rand()) * s.r, x = f?.p.x ?? s.x + Math.sin(a) * r, z = f?.p.z ?? s.z + Math.cos(a) * r, muddy = mix === "earth", swords = mix === "steel";
      if (swords) {
        arcs.add({ x: x + 0.6, y: 11, z }, { x, y: 0.1, z }, 0.42, 0, 0.09, SWORD);
        cards.burst(SPARK, x, 0.4, z, 5, 10, 0.16, 0.3, { tint: SWORD, fall: 20 });
      } else
      for (let i = 0; i < 4; i++) cards.add(STREAK, x + 0.4 + (rand() - 0.5), RAIN.high - i * 3, z + (rand() - 0.5), -1.2, -60, 0, 0.16, 0.3, { stretch: 12, tint: (muddy ? MUD_TINTS : RAIN_TINTS)[i % 2] });
      if (muddy) this.w.debris.burst(x, 0.4, z, 7, 8, "mud", 0.6);
      else cards.burst(SPLASH, x, 0.3, z, 9, 8, 0.42, 0.35, { fall: 20 });
      for (const g of horde.within(x, z, 1.9, 2)) {
        horde.hurt(g, RAIN.blow * s.damage * (swords ? 2.6 * combos.detonate(g, "steel", "bladerain") : 1), undefined, PROC["water.first"]);
        if (!still(g)) horde.toss(g, (g.p.x - x) * 4 + (rand() - 0.5) * 3, 6 + rand() * 3, (g.p.z - z) * 4 + (rand() - 0.5) * 3);
      }
    }
  }

  /** The tide picks soldiers up and bears them along on its front until it breaks. */
  private carry(dt: number): void {
    const { horde, boss, cards, rand, combos } = this.w, { pace, high } = this.tide.of;
    for (const w of this.tide.waves) {
      if (!w.mesh.visible) continue;
      combos.touch(w.x + w.dx * w.dist, w.z + w.dz * w.dist, w.half * 0.7, "water");
      for (const f of horde.foes) {
        if (f.golem > 0 || f.gone) continue;
        if (!this.tide.on(w, f.p.x, f.p.z, 0.3) || f.p.y > 11) { if (!w.hit.has(f)) continue; }
        if (!w.hit.has(f)) {
          w.hit.add(f);
          horde.hurt(f, TIDE.harm * this.tideHarm * combos.detonate(f, "water", "tide", w.dx, w.dz), undefined, PROC["water.second"]);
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
      if (boss.open && !w.hit.has(boss) && this.tide.on(w, boss.at.x, boss.at.y, boss.girth * 0.7)) w.hit.add(boss), boss.hurt(TIDE.boss * this.tideHarm * combos.strikeBoss("water", "tide")), boss.rock(), (boss.slow = 4), combos.primeBoss("wet", 6, "tide");
      this.w.shake(0.3);
    }
    for (const w of this.tide.step(dt)) {
      if (this.w.build.has("undertow") && w.half > 0 && !this.back.has(w)) {
        const { x, z, dx, dz, dist, half } = w;
        this.w.combos.after(0.35, () => { this.tide.roll(x + dx * dist, z + dz * dist, Math.atan2(-dx, -dz), half, dist); const now = this.tide.waves.find((o) => o.mesh.visible && o.age === 0); if (now) this.back.add(now); });
      } else this.back.delete(w);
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
