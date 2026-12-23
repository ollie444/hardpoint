// What is heard of the heroes and of the crowd when nobody is casting anything: footsteps, a heartbeat, goblins giggling.

import type { Game } from "./game";
import type { Hero } from "./hero";

export class Foley {
  private strides = new WeakMap<Hero, { x: number; z: number; d: number }>();
  private beat = 0;
  private chat = 6;
  constructor(private g: Game) {}

  step(dt: number): void {
    const { g } = this, soft = g.land.now === "greenwood" || g.land.now === "barrows";
    let low = false;
    for (const f of g.fighters) {
      const h = f?.hero;
      if (!h || !h.mine || h.bot) continue;
      const at = this.strides.get(h);
      if (!at) { this.strides.set(h, { x: h.p.x, z: h.p.z, d: 0 }); continue; }
      const m = Math.hypot(h.p.x - at.x, h.p.z - at.z);
      Object.assign(at, { x: h.p.x, z: h.p.z });
      // Not in the air or on a trip, nor when it is put somewhere else.
      if (h.alive && !h.trip && h.high < 0.5 && m < 3 && (at.d += m) > 2.7) (at.d = 0), g.sound(soft ? "footGrass" : "footStone", h.p.x, h.p.z, 0.8 + Math.random() * 0.3);
      if (h.alive && h.hp < h.most * 0.3) low = true;
    }
    if (low && (this.beat -= dt) <= 0) (this.beat = 0.95), g.sound("heart", undefined, undefined, 0.8);
    if (g.land.now === "greenwood" && g.battle.phase === "on" && (this.chat -= dt) <= 0) {
      this.chat = 4 + Math.random() * 6;
      const some = g.horde.foes.filter((e) => !e.big && e.hp > 0), e = some[Math.floor(Math.random() * some.length)];
      if (e) g.sound("giggle", e.p.x, e.p.z, 0.9);
    }
  }
}
