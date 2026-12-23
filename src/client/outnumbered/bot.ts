// The computer in a hero's shoes. It fills in the same pad a person would: stands where its element works best, points
// at the thickest crowd, gets out of marked ground, helps up the fallen and goes for whatever the fight turns on.

import { Danger } from "./danger";
import type { Fighter } from "./fighter";
import type { Game } from "./game";
import type { ElementId } from "./heroes";
import { FIELD } from "./land";
import { spellOf } from "./spells";
import { turn } from "./world";

/** How far from the crowd each likes to be. */
const STAND: Record<ElementId, number> = { earth: 10, fire: 6.5, water: 10, lightning: 9, air: 7, steel: 2.5, light: 11, shadow: 9 };

export class Bot {
  private think = 0;
  private go = { x: 0, z: 0 };
  private fight = false;
  private seed = Math.random() * 6.283;
  private flee = 0;
  /** `wits`: 0 slow to notice, 1 never misses a mark on the ground. */
  constructor(private g: Game, readonly f: Fighter, readonly wits = 0.75) {}

  step(dt: number): void {
    const { g, f } = this, { hero, pad, aim } = f, { horde, battle, danger, world } = g, stand = this.stand, { p } = hero;
    if (!hero.alive) return void Object.assign(pad, { mx: 0, mz: 0, on: [false, false, false] });
    this.flee -= dt;
    if ((this.think -= dt) <= 0) {
      this.think = 0.16 + Math.random() * 0.14 + (1 - this.wits) * 0.3;
      const { boss } = world, near = horde.foes.filter((o) => o.hp > 0 && o.rise <= 0 && Math.hypot(o.p.x - p.x, o.p.z - p.z) < 34);
      // Whom to go for: the thickest crowd not too far away, or what the fight turns on.
      let best: { x: number; z: number; w: number } | null = null;
      for (let i = 0; i < Math.min(16, near.length); i++) {
        const c = near[Math.floor((i * near.length) / Math.min(16, near.length))];
        let n = 0;
        for (const o of near) if (Math.abs(o.p.x - c.p.x) < 4.5 && Math.abs(o.p.z - c.p.z) < 4.5) n += o.big ? 4 : 1;
        const w = n / (6 + Math.hypot(c.p.x - p.x, c.p.z - p.z) * 0.6);
        if (!best || w > best.w) best = { x: c.p.x, z: c.p.z, w };
      }
      // One of the great ones: whoever holds a friend first, then of two the one still up.
      const held = world.heroes.find((h) => h.bound && h !== hero)?.bound?.by, great = held ?? near.filter((o) => o.great && o.knelt <= 0).sort((a, b) => a.hp - b.hp)[0];
      const wanted = battle.targets.filter((o) => battle.goal !== "caravan" || Math.hypot(o.p.x, o.p.z) < FIELD + 1).sort((a, b) => Math.hypot(a.p.x - p.x, a.p.z - p.z) - Math.hypot(b.p.x - p.x, b.p.z - p.z))[0] ?? great, close = near.filter((o) => Math.hypot(o.p.x - p.x, o.p.z - p.z) < 5).length;
      let at: { x: number; z: number } | null = best, reach = stand;
      if (boss.open && (!best || Math.random() < 0.6)) (at = { x: boss.at.x, z: boss.at.y }), (reach = boss.girth + stand);
      else if (wanted && (close < 14 || Math.random() < 0.75)) (at = wanted.p), (reach = Math.max(2.4, stand * 0.8));
      this.fight = !!at;
      if (at) { const off = (1 - this.wits) * 3.4; aim.set(at.x + (Math.random() - 0.5) * off, 0, at.z + (Math.random() - 0.5) * off); }
      // Stay near friends, and by the beacon.
      const down = world.heroes.find((h) => !h.alive && Math.hypot(h.p.x - p.x, h.p.z - p.z) < 40);
      const a = at && wanted && at === wanted.p && wanted.great === "wall" ? wanted.yaw + Math.PI : at ? Math.atan2(p.x - at.x, p.z - at.z) + Math.sin(g.stage.motion.clock * 0.5 + this.seed) * 0.8 : this.seed;
      this.go = down ? { x: down.p.x, z: down.p.z } : at ? { x: at.x + Math.sin(a) * reach, z: at.z + Math.cos(a) * reach } : { x: 0, z: 0 };
      if (battle.goal === "stand" && !down) { const l = Math.hypot(this.go.x, this.go.z), k = Math.min(1, 6.5 / (l || 1)); this.go = { x: this.go.x * k, z: this.go.z * k }; }
      const l = Math.hypot(this.go.x, this.go.z);
      if (l > FIELD - 5) (this.go.x *= (FIELD - 5) / l), (this.go.z *= (FIELD - 5) / l);
      // Crowded in: roll out through the thin side.
      if (close > 16 && hero.element !== "steel" && Math.random() < 0.3 && hero.hp < hero.most * 0.6) (pad.dodge = true), (this.flee = 0.5);
      this.cast(near.length, close, !!boss.open || !!wanted);
    }
    // Out of whatever is about to land.
    let mx = this.go.x - p.x, mz = this.go.z - p.z, l = Math.hypot(mx, mz);
    if (l < 1.2) mx = mz = 0;
    for (const z of danger.list) {
      if (!z.harm || !Danger.inside(z, p.x, p.z, 0.8)) continue;
      const left = z.time - z.t;
      if (z.t < (1 - this.wits) * 0.75) continue; // not seen yet
      let ox = p.x - z.x, oz = p.z - z.z;
      if (z.shape === "lane") { const s = Math.sin(z.yaw), c = Math.cos(z.yaw), side = ox * c - oz * s >= 0 ? 1 : -1; ox = c * side; oz = -s * side; }
      const d = Math.hypot(ox, oz) || 1;
      mx = ox / d;
      mz = oz / d;
      l = 9;
      if (left < 0.3 && left > 0.02 && Math.random() < this.wits * 0.35) pad.dodge = true;
    }
    if (hero.bound && Math.random() < 0.06) pad.dodge = true;
    const k = Math.hypot(mx, mz) || 1;
    pad.mx = l < 1.2 ? 0 : mx / k;
    pad.mz = l < 1.2 ? 0 : mz / k;
    const d = Math.hypot(aim.x - p.x, aim.z - p.z);
    const sees = this.fight && Math.abs(turn(Math.atan2(aim.x - p.x, aim.z - p.z) - hero.yaw)) < 2.5, room = world.boss.open ? world.boss.girth : 1;
    pad.on = hero.build.spells.map((id) => { const s = spellOf(id); return !!s && s.kind === "held" && sees && d < s.far * 1.1 + room; });
  }

  /** Close enough for the shortest of what they hold down. */
  private get stand(): number {
    const { build } = this.f.hero, held = build.spells.map((id) => spellOf(id)).filter((s) => s?.kind === "held").map((s) => STAND[s!.of]);
    return held.length ? Math.min(...held) : STAND[build.own];
  }

  private cast(around: number, close: number, big: boolean): void {
    const { f } = this, { hero, pad, aim } = f, d = Math.hypot(aim.x - hero.p.x, aim.z - hero.p.z);
    if (!this.fight || Math.random() < 0.25) return;
    if (f.charge >= 1 && (around > 26 || (big && around > 4) || hero.hp < hero.most * 0.3)) return void (pad.ult = true);
    for (const i of [2, 1, 0]) {
      const s = f.in(i);
      if (!s || s.kind === "held" || f.wait[i] > 0 || !(around > 6 || big)) continue;
      const c = f.skill(s.of, s.kind);
      // Badly hurt, it does not throw itself into the middle of them.
      if (c.act === "go" && hero.hp < hero.most * 0.35) continue;
      if (c.spot ? d < c.spot.far + 3 : c.act === "rush" ? d < 14 : c.act === "go" ? (s.id === "air.third" ? close > 3 : d < spellOf(s.id)!.far) : c.act === "stomp" ? close > 4 || hero.hp < hero.most * 0.6 : d < 24) return void (pad.hit[i] = true);
    }
  }
}
