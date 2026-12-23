// What boons, relics and gifts do when something happens. Those that only change numbers are in build.ts, and those that
// change one skill are in that skill.

import { hex, type RGB } from "../pixel3d/models";
import type { Prime } from "./book";
import { SOUL, condition } from "./combos";
import type { When } from "./chains";
import type { Fighter } from "./fighter";
import type { ElementId } from "./heroes";
import type { Game } from "./game";
import { FLAME, SPARK } from "./gl";
import { still, type Foe } from "./horde";
import { crowd } from "./world";

const GOLD: RGB = hex("#ffe98a"), RED: RGB = hex("#ff8a6a");
/** How many shades one hero can have, and how long one lasts. */
const SHADES = 14, SHADE_LASTS = 11;

export class Perks {
  private bowls = 0;
  private bottle = 0;
  private egg = 0;
  /** Whether the last blow weighed was a keen one. */
  keen = false;

  constructor(private g: Game) {}
  reset(): void { this.bottle = 3; this.egg = 5; }

  /** What a blow becomes in the hands of whoever strikes it. */
  weigh(n: number, by: number, big: boolean): number {
    const f = this.g.fighters[by];
    if (!f) return n;
    const { hero } = f, { build } = hero, { stat } = build;
    let k = (1 + f.fury.power) * (big ? 1 + stat.big : 1) * (hero.focus > 0 ? 2 : 1);
    this.keen = stat.crit > 0 && Math.random() < stat.crit;
    if (this.keen) k *= 2.5;
    if (build.has("outnumbered")) k *= 1 + Math.min(0.5, f.near * 0.02);
    if (build.has("last") && hero.hp < hero.most * 0.4) k *= 1.5;
    return n * k;
  }
  strike(f: Foe, n: number, by: number): number {
    const all = this.weigh(n, by, f.big);
    return !f.big && n > 0.4 && this.g.fighters[by]?.hero.build.has("mercy") && f.hp - all < f.most * 0.33 ? 9999 : all;
  }

  /** One of the enemy has died at a hero's hand. `here`: on this page. */
  slain(f: Foe, by: number, here: boolean): void {
    const { g } = this, who = g.fighters[by];
    if (!who || f.kind.thing) return;
    const { hero } = who, { build } = hero, { horde, combos, debris, cards } = g.world, { x, z } = f.p, on = condition(f), n = ++who.kills;
    // Shades rise on every page, each its own.
    if ((hero.who.id === "morrow" && Math.random() < (build.has("restless") ? 0.24 : 0.12)) || (build.relic("candle") && n % 20 === 0)) this.raise(who, x, z);
    if (!hero.mine || !here) return;
    who.fury.kill(f.kind.worth);
    who.gain(0.0026 * Math.min(10, f.kind.worth) + (f.big ? 0.02 : 0));
    if (hero.who.id === "brakka") who.rage = Math.min(1, who.rage + 0.035);
    who.triggers.happened("kill", f.p, horde.of, horde.main);
    if (build.has("chase")) hero.chase = Math.min(0.35, hero.chase + 0.01);
    if (build.stat.steal) hero.heal(build.stat.steal);
    if (hero.who.id === "nerin" && on === "wet") hero.heal(1.6);
    if (hero.who.id === "cinder" && on === "aflame") combos.after(0.08, () => { for (const o of combos.near(x, z, 3.4).filter((o) => o.hp > 0 && condition(o) !== "aflame").slice(0, 3)) combos.prime(o, "aflame", 4, "contagion"); });
    if (build.has("plague") && on === "cursed") combos.after(0.1, () => { for (const o of combos.near(x, z, 5).filter((o) => o.hp > 0 && !condition(o)).slice(0, 3)) combos.prime(o, "cursed", 6, "plague"), cards.burst(FLAME, o.p.x, 1.2, o.p.z, 2, 4, 0.5, 0.4, { tint: SOUL }); });
    if (build.has("volatile") && Math.random() < 0.125) combos.after(0.16, () => { combos.boom(x, z, 3.5, 42, 14); cards.burst(FLAME, x, 0.8, z, 14, 14, 0.8, 0.45, { grow: 0.8, drag: 3 }); debris.burst(x, 0.6, z, 8, 10, "lava", 0.5); g.world.sound("pop", x, z); });
    if (build.relic("shard") && Math.random() < 0.1) { const all: Prime[] = ["wet", "aflame", "charged", "cursed", "judged", "frozen"], what = all[Math.floor(Math.random() * all.length)]; combos.after(0.1, () => { for (const o of combos.near(x, z, 4.5)) combos.prime(o, what, 6, "prism"); cards.burst(SPARK, x, 1, z, 14, 14, 0.24, 0.6, { tint: GOLD }); }); }
    if (build.relic("bell") && n % 10 === 0) {
      horde.blast(hero.p.x, hero.p.z, 6, 13, 24);
      g.world.ring(hero.p.x, hero.p.z, 3);
      g.world.sound("bell", hero.p.x, hero.p.z, 0.7);
    }
    if (Math.random() < (f.big ? 1 : 0.02 + (hero.hp < hero.most * 0.35 ? 0.025 : 0))) g.drop("heart", x, z, f.great ? 6 : f.big ? 3 : 1);
  }
  private raise(who: Fighter, x: number, z: number): void {
    const { hero } = who, { horde, combos, cards } = this.g.world, slot = hero.slot, twice = hero.build.has("restless");
    if (horde.foes.filter((o) => o.golem > 0 && o.owner === slot && o.coat === "shade").length >= SHADES * (twice ? 2 : 1)) return;
    combos.after(0.9, () => {
      const s = horde.shade(x, z, SHADE_LASTS, slot);
      cards.burst(FLAME, x, 0.6, z, 5, 5, 0.7, 0.5, { tint: SOUL, fall: -6 });
      void s;
    });
  }
  /** A shade's time is up. */
  parted(f: Foe): void {
    const who = this.g.fighters[f.owner], { combos, cards, sound } = this.g.world;
    if (!who?.hero.build.has("parting")) return;
    combos.as(f.owner, false, () => combos.boom(f.p.x, f.p.z, 4, 70, 14));
    cards.burst(FLAME, f.p.x, 0.8, f.p.z, 14, 14, 0.9, 0.5, { tint: SOUL, grow: 0.8, drag: 3 });
    sound("pop", f.p.x, f.p.z);
  }

  /** A combo has gone off by a hero's hand. */
  combo(key: string, bad: boolean, f: Foe | null, owner: number, link: boolean): void {
    const { g } = this, who = g.fighters[owner];
    if (!who?.hero.mine || bad) return;
    const { hero } = who, { build } = hero, { combos, cards, sound, debris, ring, shake } = g.world;
    who.combos++;
    who.fury.combo(key, link);
    who.gain(0.0011 + (link ? 0.0012 : 0));
    const at = f?.p ?? who.aim, made = key.split(".")[1] as ElementId;
    who.triggers.happened(`combo.${key}` as When, at, made);
    who.triggers.happened("combo", at, made);
    if (link) {
      who.links++;
      if (build.relic("bracelet") && who.links % 4 === 0) for (const h of g.world.heroes) if (h.mine) h.heal(1);
    }
    if (build.has("aftermath") && who.combos % 12 === 0 && f) {
      const { x, z } = f.p;
      combos.after(0.2, () => {
        combos.boom(x, z, 6.5, 80, 18);
        cards.burst(FLAME, x, 1, z, 34, 22, 1.2, 0.6, { grow: 0.9, drag: 3, tint: GOLD }, 1);
        debris.burst(x, 0.5, z, 20, 15, "rubble", 1, 1.2);
        ring(x, z, 4);
        shake(0.5);
        sound("boom", x, z, 0.8);
      });
    }
  }
  dodged(who: Fighter): void {
    const { hero } = who, { build } = hero, { horde, cards, sound, combos } = this.g.world, { x, z } = hero.p;
    who.fury.dodge();
    who.gain(0.04);
    cards.burst(SPARK, x, 1.2, z, 16, 15, 0.22, 0.5, { tint: GOLD, fall: 4 });
    sound("perfect", x, z, 1);
    if (build.has("mind")) who.world.ready();
    who.triggers.happened("dodge", hero.p, hero.element);
    if (build.relic("magnet")) combos.as(hero.slot, false, () => {
      for (const f of horde.within(x, z, 13, 3)) {
        const dx = x - f.p.x, dz = z - f.p.z, d = Math.hypot(dx, dz) || 1;
        if (!still(f)) horde.toss(f, (dx / d) * d * 1.3, 8, (dz / d) * d * 1.3);
        horde.hurt(f, 12);
      }
    });
  }
  rolled(who: Fighter, from: { x: number; z: number }): void {
    const { hero } = who, { build } = hero, { horde, combos, cards, debris, sound, shake, crater } = this.g.world, { x, z } = hero.p, by = horde.by;
    horde.by = hero.slot;
    who.rolled(from);
    if (hero.mine) who.triggers.happened("roll", from, hero.element);
    if (build.relic("boots")) {
      const a = Math.atan2(x - from.x, z - from.z), far = Math.hypot(x - from.x, z - from.z);
      for (const f of horde.cone(from.x, from.z, a, 0.05, far, 3)) { const s = (f.p.x - from.x) * Math.cos(a) - (f.p.z - from.z) * Math.sin(a) > 0 ? 1 : -1; if (Math.abs((f.p.x - from.x) * Math.cos(a) - (f.p.z - from.z) * Math.sin(a)) > 2.4) continue; horde.hurt(f, 22); if (!still(f)) horde.toss(f, Math.sin(a) * 7 + Math.cos(a) * s * 11, 8 + Math.random() * 5, Math.cos(a) * 7 - Math.sin(a) * s * 11); }
    }
    if (build.relic("bag")) combos.after(0.8, () => {
      combos.boom(from.x, from.z, 4.6, 75, 17);
      cards.burst(FLAME, from.x, 0.8, from.z, 24, 18, 1, 0.5, { grow: 0.9, drag: 3 });
      debris.burst(from.x, 0.5, from.z, 14, 13, "rubble", 0.6);
      crater(from.x, from.z, 2.4);
      shake(0.35);
      sound("boom", from.x, from.z, 0.7);
    });
    horde.by = by;
  }
  hurt(who: Fighter, n: number, big: boolean): void {
    who.fury.hurt(n, big);
    if (!big) return;
    const { hero } = who, { horde } = this.g.world;
    who.triggers.happened("wound", hero.p, hero.element);
    if (hero.build.relic("thorns")) { const by = horde.by; horde.by = hero.slot; horde.blast(hero.p.x, hero.p.z, 7, 18, 40); horde.by = by; this.g.world.ring(hero.p.x, hero.p.z, 3); }
  }

  step(dt: number, live: boolean): void {
    const { g } = this, { horde, combos, cards, heroes } = g.world;
    if (!live) return;
    for (const f of g.fighters) if (f) {
      const { hero } = f;
      if (!hero.alive) continue;
      if (hero.build.has("outnumbered")) f.near = horde.within(hero.p.x, hero.p.z, 8, 4).length;
      if (hero.who.id === "oriel") for (const h of heroes) if (h.mine && h.alive && (h !== hero ? Math.hypot(h.p.x - hero.p.x, h.p.z - hero.p.z) < 9 : true)) h.heal((h === hero ? 1.4 : 3.2) * dt);
    }
    this.bowl();
    this.bottle -= dt;
    this.egg -= dt;
    if (this.bottle <= 0) { this.bottle += 5; for (const f of g.fighters) if (f?.hero.mine && f.hero.alive && f.hero.build.relic("bottle")) this.bolt(f); }
    if (this.egg <= 0) { this.egg += 9; for (const f of g.fighters) if (f?.hero.mine && f.hero.alive && f.hero.build.relic("egg")) this.meteor(f); }
    void cards;
    void combos;
  }
  private bolt(f: Fighter): void {
    const { world, hero } = f, c = crowd(world, hero.p.x, hero.p.z, 24), { arcs, combos, sound, rand, pools } = world;
    if (!c) return;
    for (let i = 0; i < 2; i++) arcs.add({ x: c.x + (rand() - 0.5) * 7, y: 40, z: c.z }, { x: c.x, y: 0.1, z: c.z }, 1.2 - i * 0.4, 1.2, 0.14);
    combos.as(hero.slot, false, () => { for (const o of combos.boom(c.x, c.z, 4, 60, 13)) combos.prime(o, "charged", 6, "bottle"); }, undefined, "lightning", 0.2);
    pools.splash("burnt", c.x, c.z, 2, 5);
    sound("bolt", c.x, c.z, 0.8);
    world.shake(0.3);
  }
  private meteor(f: Fighter): void {
    const { world, hero } = f, c = crowd(world, hero.p.x, hero.p.z, 26), { combos, sound, cards, debris, rand } = world;
    if (!c) return;
    for (let i = 1; i <= 10; i++) combos.after(i * 0.05, () => { const y = (10 - i) * 4 + 1; for (let k = 0; k < 7; k++) cards.add(FLAME, c.x + y * 0.3 + rand(), y + rand() * 3, c.z - y * 0.15 + rand(), 2, 10, 0, 1.4, 0.3, { grow: -0.3 }); });
    combos.after(0.55, () => {
      world.horde.of = "fire";
      world.horde.coef = 0.2;
      for (const o of combos.boom(c.x, c.z, 5.2, 120, 19)) combos.prime(o, "aflame", 4, "egg");
      cards.burst(FLAME, c.x, 1, c.z, 44, 23, 1.3, 0.6, { grow: 1, drag: 3 }, 1);
      debris.burst(c.x, 0.5, c.z, 20, 16, "lava", 1, 1.3);
      world.crater(c.x, c.z, 3.4);
      world.ring(c.x, c.z, 3);
      world.shake(0.55);
      sound("boom", c.x, c.z, 0.9);
    });
  }
  /** Those thrown by somebody who bowls knock over whoever they hit. */
  private bowl(): void {
    const { g } = this, { horde } = g.world, some = g.fighters.map((f) => !!f && (f.hero.build.has("bowling") || f.hero.who.id === "goro"));
    if (!some.includes(true)) return;
    const balls = horde.foes.filter((f) => f.state === "thrown" && f.p.y < 2.2 && f.by >= 0 && some[f.by] && Math.hypot(f.v.x, f.v.z) > 6);
    for (let i = 0; i < Math.min(10, balls.length); i++) {
      const b = balls[this.bowls++ % balls.length];
      horde.by = b.by;
      for (const f of horde.within(b.p.x, b.p.z, 1.3, 0.5).slice(0, 2)) if (f !== b && !still(f)) horde.hurt(f, 16), horde.toss(f, b.v.x * 0.7, 5 + Math.random() * 4, b.v.z * 0.7);
      horde.by = -1;
    }
  }
  /** A blow that would have killed has not. */
  saved(who: Fighter, by: "undying" | "feather"): void {
    const { hero } = who, { horde, cards, ring, shake, sound } = this.g.world, { x, z } = hero.p, was = horde.by;
    horde.by = hero.slot;
    horde.blast(x, z, 11, 22, 90);
    horde.by = was;
    cards.burst(FLAME, x, 1.4, z, 50, 22, 1.3, 0.8, { grow: 1, drag: 3, fall: -6, tint: by === "feather" ? undefined : RED }, 1);
    ring(x, z, 5);
    shake(1);
    sound("rise", x, z, 1.3);
  }
}
