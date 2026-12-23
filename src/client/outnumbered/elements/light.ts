// Light: a beam of sun that marks whoever it touches, a column of it out of the sky, and a circle where heroes mend.

import { hex, type RGB } from "../../pixel3d/models";
import { BEAM_ART, DAWN_ART, HAVEN_ART, JUDGE_ART } from "../art";
import { Column } from "../effects";
import { FLAME, ORB, SPARK } from "../gl";
import { PROC } from "../spells";
import { still } from "../horde";
import { crowd, fromBoss, onBoss, type Cast, type Element, type Held, type World } from "../world";

const BEAM = { far: 24, wide: 0.95, harm: 39, every: 0.09, boss: 420 };
const JUDGE = { r: 4.4, harm: 95, delay: 0.3, boss: 450 };
const HAVEN = { r: 6.8, lasts: 6.5, heal: 13, burn: 34 };
const DAWN = { r: 30, lasts: 5, harm: 70, pulse: 0.75, boss: 390 };
const SUN: RGB = hex("#ffd34a"), GOLD: RGB = hex("#ffe98a"), WHITE: RGB = [1, 1, 1], PALE: RGB = hex("#fff6d0");
interface Verdict { x: number; z: number; r: number; damage: number; t: number; hit: boolean; brief: boolean; col: Column }
interface Haven { x: number; z: number; r: number; t: number; damage: number; tick: number }

export class Light implements Element {
  readonly id = "light";
  private press = 0;
  private on = false;
  private tick = 0;
  private hum = 0;
  /** How long it has been held on them, 0 to 1. */
  private heat = 0;
  private columns: Column[];
  private next = 0;
  private verdicts: Verdict[] = [];
  private havens: Haven[] = [];
  private dawn: { t: number; tick: number; damage: number } | null = null;

  constructor(private w: World) {
    this.columns = [0, 1, 2, 3, 4, 5, 6, 7].map(() => { const c = new Column(w.stage, "fire"); c.mix.value = 1; return c; });
  }

  held: Held = {
    id: "beam", name: "Sunbeam", art: BEAM_ART, part: "both", leaves: "judged", pose: "pour",
    hold: (dt, on, area, damage) => {
      if (on && !this.on) this.press++;
      this.on = on;
      if (!on) { this.tick = this.heat = 0; return; }
      const { hero, horde, boss, arcs, cards, combos, rand, build, heroes } = this.w, id = `beam${this.press}`, prism = build.has("prism"), far = BEAM.far * Math.pow(area, 0.3), wide = BEAM.wide * Math.sqrt(area) * (build.has("wide") ? 2 : 1);
      if ((this.hum -= dt) <= 0) (this.hum = 0.2), this.w.sound("beam", hero.p.x, hero.p.z, 0.5);
      const bite = (this.tick -= dt) <= 0, spin = this.w.stage.motion.clock * 1.9;
      if (bite) this.tick = BEAM.every;
      this.heat = Math.min(1, this.heat + dt / 3.5);
      damage *= build.speed * (build.has("glassy") ? 1 + this.heat : 1);
      for (const off of [0, ...(prism ? [-0.26, 0.26] : []), ...(build.has("lighthouse") ? [spin, spin + Math.PI] : [])]) {
        const a = hero.yaw + off, s = Math.sin(a), c = Math.cos(a), hx = hero.p.x + s * 1.2, hz = hero.p.z + c * 1.2, k = off ? 0.7 : 1, reach = onBoss(this.w, a, 0.02, far) ? Math.max(3, Math.hypot(boss.at.x - hx, boss.at.y - hz) - boss.girth * 0.5) : far, up = reach < far ? boss.tall * 0.35 : 0;
        const end = { x: hx + s * reach, y: 1.5 + up, z: hz + c * reach };
        arcs.add({ x: hx, y: 1.95, z: hz }, end, wide * 1.35 * k * (0.9 + 0.2 * rand()), 0, 0.01, off ? GOLD : SUN);
        cards.add(SPARK, end.x, end.y, end.z, (rand() - 0.5) * 12, 3 + rand() * 6, (rand() - 0.5) * 12, 0.24, 0.35, { tint: GOLD, fall: 10 });
        const l = rand() * reach;
        cards.add(FLAME, hx + s * l + (rand() - 0.5) * wide, 1.4 + rand() * 0.8, hz + c * l + (rand() - 0.5) * wide, s * 5, 3, c * 5, 0.32, 0.3, { tint: SUN });
        for (const h of heroes) if (h !== hero && h.mine && h.alive) { const x = h.p.x - hx, z = h.p.z - hz; if (x * s + z * c > 0 && Math.abs(x * c - z * s) < 1.6) h.heal(9 * dt); }
        if (reach < far) boss.hurt(BEAM.boss * k * damage * dt * combos.strikeBoss("light", id)), combos.primeBoss("judged", 6, id);
        combos.sweep(hx, hz, a, 0.05, far, "light");
        if (!bite) continue;
        for (const f of horde.cone(hx, hz, a, 0.02, far, 13)) {
          const x = f.p.x - hx, z = f.p.z - hz;
          if (Math.abs(x * c - z * s) > wide + 0.45 * f.size) continue;
          const dead = horde.hurt(f, BEAM.harm * k * damage * BEAM.every * combos.detonate(f, "light", id, s, c), 0.05, PROC["light.held"]);
          combos.prime(f, "judged", 6, id);
          if (f.gone) continue;
          f.stun = Math.max(f.stun, 0.1);
          if (dead && f.state === "up") horde.cover(f, "burnt", 9, 0), horde.toss(f, s * (7 + rand() * 6) + (rand() - 0.5) * 6, 6 + rand() * 6, c * (7 + rand() * 6) + (rand() - 0.5) * 6);
          else if (f.state === "up" && !still(f)) (f.p.x += s * 0.16), (f.p.z += c * 0.16);
        }
      }
    },
  };

  first: Cast = {
    id: "judgement", name: "Judgement", art: JUDGE_ART, part: "detonate", wait: 3, act: "call", spot: { r: (area) => JUDGE.r * area, far: 22 }, say: "A column of sun, wherever you point.",
    cast: (at, _angle, area, damage) => {
      const r = JUDGE.r * area, { rand } = this.w;
      this.sentence(at.x, at.z, r, damage, 0);
      if (this.w.build.has("verdict")) for (let i = 0; i < 3; i++) { const a = i * 2.094 + rand(), c = crowd(this.w, at.x + Math.sin(a) * 9, at.z + Math.cos(a) * 9, 8, 4); this.sentence(c?.x ?? at.x + Math.sin(a) * 9, c?.z ?? at.z + Math.cos(a) * 9, r * 0.85, damage * 0.75, 0.16 + i * 0.12); }
    },
  };
  private sentence(x: number, z: number, r: number, damage: number, wait: number): void {
    this.verdicts.push({ x, z, r, damage, t: -wait, hit: false, brief: !!this.w.chained, col: this.columns[this.next++ % this.columns.length] });
  }

  second: Cast = {
    id: "sanctuary", name: "Sanctuary", art: HAVEN_ART, part: "prime", leaves: "judged", wait: 9, act: "stomp", say: "A circle that mends heroes, and marks whoever else steps in.",
    cast: (_at, _angle, area, damage) => {
      const { p } = this.w.hero;
      const there = this.havens.find((h) => Math.hypot(h.x - p.x, h.z - p.z) < h.r * 0.7);
      if (there) { there.t = Math.min(there.t, 0.4); there.damage = Math.max(there.damage, damage); return; }
      if (this.havens.length >= 3) this.havens[0].t = Math.max(this.havens[0].t, HAVEN.lasts - 0.3);
      this.havens.push({ x: p.x, z: p.z, r: HAVEN.r * area, t: 0, damage, tick: 0 });
      this.w.horde.blast(p.x, p.z, HAVEN.r * area * 0.8, 9, 12 * damage);
      this.w.ring(p.x, p.z, HAVEN.r * area * 0.6);
      this.w.sound("bless", p.x, p.z);
    },
  };

  ult: Cast = {
    id: "dawn", name: "Dawn", art: DAWN_ART, part: "both", leaves: "judged", wait: 0, act: "raise", say: "Raises every fallen hero, mends the rest, and burns the field.",
    cast: (_at, _angle, _area, damage) => {
      const { heroes, hero } = this.w;
      for (const h of heroes) if (h.mine) { if (!h.alive) h.rise(0.6); else h.heal(h.most * 0.6); h.grace = Math.max(h.grace, 1.5); }
      this.dawn = { t: 0, tick: 0, damage };
      this.w.flash();
      this.w.sound("bless", hero.p.x, hero.p.z, 1.5);
      this.w.shake(0.8);
    },
  };

  reset(): void {
    this.verdicts = [];
    this.havens = [];
    this.dawn = null;
    for (const c of this.columns) c.set(0, 0, 1, 1, 0, 0);
  }

  step(dt: number): void {
    const { horde, boss, cards, arcs, combos, rand, heroes, hero, build, debris } = this.w;
    this.verdicts = this.verdicts.filter((v) => {
      v.t += dt;
      if (v.t < 0) return true;
      const lasts = v.brief ? 0.4 : 0.75, k = v.t < JUDGE.delay ? 0.12 : Math.min(1, Math.max(0, (JUDGE.delay + lasts - v.t) / (lasts * 0.67)));
      v.col.set(v.x, v.z, v.r * (v.t < JUDGE.delay ? 0.16 : v.brief ? 0.42 : 0.8), v.brief ? 15 : 26, k, dt); // one set off by a chain is a thin one
      if (v.t < JUDGE.delay) { cards.burst(SPARK, v.x, 0.3, v.z, 2, 4, 0.16, 0.3, { tint: GOLD, fall: -16 }, v.r); return true; }
      if (!v.hit) {
        v.hit = true;
        const caught = horde.within(v.x, v.z, v.r, 16);
        combos.touch(v.x, v.z, v.r, "light");
        for (const f of caught) {
          const dx = f.p.x - v.x, dz = f.p.z - v.z, d = Math.max(0.3, Math.hypot(dx, dz)), p = 15 * (1.15 - (0.5 * d) / v.r);
          if (horde.hurt(f, JUDGE.harm * v.damage * combos.detonate(f, "light", "judgement", dx, dz), 0.18, PROC["light.first"])) horde.cover(f, "burnt", 9, 0);
          if (f.p.y < 4 && !still(f) && !f.gone) horde.toss(f, (dx / d) * p * (0.5 + rand() * 0.5), p * (0.7 + rand() * 0.5), (dz / d) * p * (0.5 + rand() * 0.5), 1.4);
        }
        if (fromBoss(this.w, v.x, v.z) < v.r) boss.hurt(JUDGE.boss * v.damage * combos.strikeBoss("light", "judgement")), boss.rock();
        arcs.add({ x: v.x, y: 0, z: v.z }, { x: v.x, y: 44, z: v.z }, v.r * (v.brief ? 0.35 : 0.7), 0, 0.12, SUN);
        arcs.add({ x: v.x, y: 0, z: v.z }, { x: v.x, y: 44, z: v.z }, v.r * (v.brief ? 0.16 : 0.32), 0, 0.2, WHITE);
        cards.burst(FLAME, v.x, 0.6, v.z, v.brief ? 12 : 34, 19, 1, 0.55, { grow: 0.8, drag: 3.6, fall: -6, tint: SUN }, v.r * 0.4);
        debris.burst(v.x, 0.4, v.z, 18, 13, "rubble", v.r * 0.4, 1.1);
        this.w.pools.add("burnt", v.x, v.z, v.r * 0.8, 7);
        this.w.ring(v.x, v.z, v.r * 0.5);
        this.w.shake(0.6);
        this.w.sound("judge", v.x, v.z);
        this.w.caught(caught.length, "judged");
      }
      return v.t < JUDGE.delay + lasts || (v.col.set(0, 0, 1, 1, 0, 0), false);
    });
    this.havens = this.havens.filter((h) => {
      h.t += dt;
      const on = Math.min(1, h.t / 0.3) * Math.min(1, Math.max(0, (HAVEN.lasts - h.t) / 0.4)), n = 22;
      for (const o of heroes) if (o.mine && o.alive && Math.hypot(o.p.x - h.x, o.p.z - h.z) < h.r) o.heal(HAVEN.heal * dt * (1 + build.stat.power * 0.5));
      // A ring of light that turns, and motes going up.
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + h.t * 0.7; if (i % 2) cards.show(ORB, h.x + Math.sin(a) * h.r, 0.3 + 0.2 * Math.sin(h.t * 4 + i), h.z + Math.cos(a) * h.r, 0.2 * on, 0, i / n, SUN); }
      for (let i = 0; i < 3; i++) if (rand() < dt * 26) { const a = rand() * 6.283, d = Math.sqrt(rand()) * h.r; cards.add(SPARK, h.x + Math.sin(a) * d, 0.2, h.z + Math.cos(a) * d, 0, 3 + rand() * 3, 0, 0.2 + rand() * 0.14, 0.9, { tint: rand() < 0.5 ? GOLD : PALE }); }
      const burns = build.has("pyre");
      for (const f of horde.within(h.x, h.z, h.r, 3)) {
        combos.prime(f, "judged", 5, "sanctuary");
        f.slow = Math.max(f.slow, 0.3);
        if (!burns) continue;
        if (horde.hurt(f, HAVEN.burn * h.damage * dt, 0, PROC["light.second"] * dt) && f.state === "up") horde.cover(f, "burnt", 9, 0), horde.toss(f, (rand() - 0.5) * 9, 7, (rand() - 0.5) * 9);
        if (rand() < dt * 2.4) cards.add(FLAME, f.p.x, 0.8, f.p.z, 0, 5, 0, 0.6, 0.4, { tint: SUN });
      }
      return h.t < HAVEN.lasts;
    });
    if (this.dawn) this.sunrise(dt);
  }

  /** Pulses of sun that sweep out over the whole field. */
  private sunrise(dt: number): void {
    const d = this.dawn!, { hero, heroes, horde, boss, combos, cards, arcs, rand } = this.w, { x, z } = hero.p;
    d.t += dt;
    cards.show(ORB, x, 15 + Math.min(4, d.t * 8), z, 3.4 * Math.min(1, d.t * 3) * Math.min(1, (DAWN.lasts - d.t) * 2), 0, 0.3, SUN);
    for (const h of heroes) if (h.mine && h.alive) h.heal(10 * dt);
    if ((d.tick -= dt) <= 0) {
      d.tick = DAWN.pulse;
      const near = horde.foes.filter((f) => f.hp > 0 && f.golem <= 0 && f.rise <= 0 && Math.hypot(f.p.x - x, f.p.z - z) < DAWN.r), n = Math.min(46, near.length);
      for (let i = 0; i < n; i++) {
        const f = near[Math.floor(rand() * near.length)], dx = f.p.x - x, dz = f.p.z - z, l = Math.hypot(dx, dz) || 1;
        if (i < 12) arcs.add({ x: x, y: 18, z }, { x: f.p.x, y: 0.4, z: f.p.z }, 0.5, 0, 0.14, i % 2 ? SUN : PALE);
        combos.after((l / DAWN.r) * 0.25, () => {
          if (f.gone) return;
          horde.hurt(f, DAWN.harm * d.damage * combos.detonate(f, "light", "dawn", dx, dz), 0.16);
          combos.prime(f, "judged", 6, "dawn");
          if (!still(f) && !f.gone && f.p.y < 4) horde.toss(f, (dx / l) * 9, 8 + rand() * 6, (dz / l) * 9);
          cards.burst(FLAME, f.p.x, 1, f.p.z, 3, 7, 0.7, 0.4, { tint: SUN, fall: -7 });
        });
      }
      if (fromBoss(this.w, x, z) < DAWN.r) { const p = boss.body(rand); arcs.add({ x, y: 18, z }, p, 1.4, 0, 0.16, SUN); boss.hurt(DAWN.boss * d.damage * combos.strikeBoss("light", "dawn")); combos.primeBoss("judged", 6, "dawn"); }
      this.w.ring(x, z, 6);
      this.w.shake(0.4);
      this.w.sound("judge", x, z, 0.8);
    }
    if (d.t >= DAWN.lasts) this.dawn = null;
  }
}
