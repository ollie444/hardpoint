// What the first five elements do to the first seven conditions: thirty-five small spectacles. `c` is the engine they are
// built from and `h` says who was hit, by what, and which way the blow was going. The rest are in reactions2.ts.

import { hex, rng, type RGB } from "../pixel3d/models";
import type { Prime } from "./book";
import type { Combos, Hit } from "./combos";
import { VIOLET } from "./effects";
import { FLAME, ORB, SPARK, SPLASH, VAPOUR } from "./gl";
import type { ElementId } from "./heroes";
import { still, type Foe } from "./horde";
import { MARKED, MORE } from "./reactions2";

const rand = rng(80);
const spread = (n: number) => (rand() - 0.5) * 2 * n;
const GOLD: RGB = hex("#ffe45c"), WHITE: RGB = [1, 1, 1], PALE: RGB = hex("#e8f8ff"), SMOKE: RGB = hex("#4a3b45");
const ICE: RGB = hex("#a9def5"), ROCK: RGB = hex("#a08672");
const BEAM: RGB = hex("#6fdcff");
const SHOW: RGB[] = [hex("#ff5a3c"), hex("#ffd23c"), hex("#4fe0c0"), hex("#ff7ad0"), hex("#8fb8ff")];
type React = (c: Combos, h: Hit) => void;
const chest = (f: Foe) => ({ x: f.p.x, y: f.p.y + (f.state === "thrown" ? 0 : 1.1), z: f.p.z });
/** How many of something to draw, now that this many reactions are going on. */
const some = (c: Combos, n: number) => Math.max(1, Math.round(n * c.rich));
/** The way the blow was going, or any way if it had none. */
const way = (h: Hit): [number, number] => { const l = Math.hypot(h.dx, h.dz), a = rand() * 6.283; return l > 0.01 ? [h.dx / l, h.dz / l] : [Math.sin(a), Math.cos(a)]; };
const nearest = (list: Foe[], x: number, z: number, n: number) => list.sort((a, b) => (a.p.x - x) ** 2 + (a.p.z - z) ** 2 - (b.p.x - x) ** 2 - (b.p.z - z) ** 2).slice(0, n);

type First = "earth" | "fire" | "water" | "lightning" | "air";
const FIRST: Record<Exclude<Prime, "judged" | "cursed">, Record<First, React>> = {
  wet: {
    // Quagmire
    earth(c, { f }) {
      const { x, z } = f.p, { debris, pools } = c.w;
      pools.splash("mud", x, z, 2.6 * c.area, 6);
      debris.burst(x, 0.4, z, some(c, 10), 7, "mud", 1, 1.2);
      c.hit(f, 18);
      for (const g of c.near(x, z, 3.2, 1)) c.prime(g, "grounded", 7, "chain"), (g.stun = Math.max(g.stun, 1.6));
    },
    // Steam Burst
    fire(c, { f, gen }) {
      const { x, y, z } = f.p, { cards } = c.w;
      c.hit(f, 55);
      cards.burst(VAPOUR, x, y + 0.8, z, some(c, 5), 11, 0.65, 0.6, { grow: 1.3, drag: 2.6, fall: -4, tint: PALE }, 0.6);
      cards.burst(VAPOUR, x, y + 1, z, some(c, 4), 8, 0.8, 0.8, { grow: 1.4, drag: 2, fall: -5, tint: WHITE, see: 1 }, 1);
      for (const g of c.near(x, z, 3)) {
        if (g === f) continue;
        c.hit(g, 22);
        if (gen < 2) c.detonate(g, "fire", "chain", g.p.x - x, g.p.z - z, gen + 1);
        if (!still(g) && rand() < 0.45) c.w.horde.toss(g, (g.p.x - x) * 2.6, 6 + rand() * 5, (g.p.z - z) * 2.6);
      }
      c.leave("steam", x, z, 3, 1.2);
      c.hurtBoss(x, z, 3, 40);
    },
    // Geyser
    water(c, { f }) {
      const { x, z } = f.p, { cards, horde, pools } = c.w;
      for (let i = 0; i < some(c, 16); i++) cards.add(SPLASH, x + spread(0.4), 0.3 + rand() * 2, z + spread(0.4), spread(2.4), 15 + rand() * 11, spread(2.4), 0.6 + rand() * 0.5, 0.7 + rand() * 0.3, { fall: 26, grow: 0.3 });
      c.hit(f, 30);
      horde.toss(f, spread(3), 21 + rand() * 5, spread(3));
      f.lifter = "chain";
      f.crash = Math.max(f.crash, 30);
      pools.splash("water", x, z, 2 * c.area, 4);
      for (const g of c.near(x, z, 2.8, 2)) if (g !== f) c.prime(g, "wet", 6, "chain"), still(g) || horde.toss(g, (g.p.x - x) * 2, 5 + rand() * 4, (g.p.z - z) * 2);
    },
    // Electrocute
    lightning(c, { f, gen }) {
      const from = chest(f), { arcs, cards, horde } = c.w;
      const dead = c.hit(f, 62, 0.14);
      f.stun = Math.max(f.stun, 0.8);
      if (dead) horde.cover(f, "burnt", 9, 0), f.state === "up" && horde.toss(f, spread(5), 7 + rand() * 6, spread(5), 1.6);
      cards.burst(SPARK, from.x, from.y, from.z, some(c, 7), 12, 0.15, 0.4, { tint: GOLD, fall: 14 });
      for (const g of nearest(c.near(from.x, from.z, 7.5).filter((o) => o !== f && !o.due && o.coat === "wet"), from.x, from.z, 4)) {
        arcs.add(from, chest(g), 0.42, 0.4, 0.12);
        c.detonate(g, "lightning", "chain", 0, 0, gen + 1);
      }
      if (!gen) c.w.shake(0.25);
    },
    // Deep Freeze
    air(c, { f, skill }) {
      const { x, z } = f.p, { cards, spikes, pools } = c.w;
      for (const g of [f, ...c.near(x, z, 2.4).filter((o) => o !== f && o.coat === "wet")]) if (g.hp > 0) c.put(g, "frozen", 5, skill), (g.stun = 0);
      cards.burst(VAPOUR, x, 0.8, z, some(c, 4), 5, 0.6, 0.6, { grow: 1, drag: 2, tint: PALE, see: 1 });
      if (rand() < 0.35) spikes.add(x + spread(0.8), z + spread(0.8), 0.35 + rand() * 0.25, ICE, 5);
      pools.splash("ice", x, z, 2.2 * c.area, 5);
    },
  },

  aflame: {
    // Magma
    earth(c, { f }) {
      const { x, z } = f.p, { debris, cards, pools } = c.w;
      c.hit(f, 55);
      debris.burst(x, 0.8, z, some(c, 14), 12, "lava", 0.5, 1.4);
      cards.burst(FLAME, x, 0.8, z, some(c, 8), 9, 0.7, 0.55, { grow: 0.8, drag: 2, fall: -3 });
      pools.splash("burnt", x, z, 2.4 * c.area, 7);
      for (const g of c.boom(x, z, 3.2, 26, 9, f)) c.prime(g, "aflame", 3, "chain");
      c.w.horde.toss(f, spread(6), 10 + rand() * 5, spread(6));
    },
    // Combustion
    fire(c, { f, gen }) {
      const { x, y, z } = f.p, { cards, debris, pools } = c.w;
      c.hit(f, 70);
      cards.burst(FLAME, x, y + 0.9, z, some(c, 16), 14, 0.95, 0.5, { grow: 0.9, drag: 4, fall: -6 }, 0.6);
      cards.burst(SPARK, x, y + 1, z, some(c, 6), 18, 0.14, 0.6, { tint: GOLD, drag: 1, fall: 14 });
      cards.burst(VAPOUR, x, y + 1.4, z, some(c, 2), 5, 0.7, 1, { grow: 1.2, drag: 2, fall: -4, tint: SMOKE });
      debris.burst(x, 0.5, z, some(c, 4), 10, "rubble", 0.6);
      const near = c.near(x, z, 3.4).filter((g) => g !== f);
      for (const g of near) c.detonate(g, "fire", "chain", g.p.x - x, g.p.z - z, gen + 1);
      c.boom(x, z, 3.4, 26, 13, f);
      for (const g of near) c.prime(g, "aflame", 2.4, "chain");
      if (!still(f)) c.w.horde.toss(f, spread(8), 12 + rand() * 7, spread(8));
      if (gen < 2) pools.splash("burnt", x, z, 2 * c.area, 6);
      c.w.shake(0.3);
    },
    // Doused
    water(c, { f }) {
      c.w.cards.burst(VAPOUR, f.p.x, f.p.y + 1.2, f.p.z, 2, 3, 0.4, 0.7, { grow: 1, fall: -4, tint: PALE, see: 1 });
      if (f.hp > 0) c.put(f, "wet", 4, "chain");
    },
    // Overload
    lightning(c, { f }) {
      const { x, z } = f.p, { cards, arcs } = c.w, at = chest(f);
      c.hit(f, 65, 0.14);
      cards.burst(FLAME, x, at.y, z, some(c, 9), 16, 0.8, 0.4, { grow: 0.9, drag: 4 });
      cards.burst(SPARK, x, at.y, z, some(c, 12), 24, 0.18, 0.5, { tint: VIOLET, drag: 1.5, fall: 6 });
      for (let i = 0; i < some(c, 6); i++) { const a = rand() * 6.283, d = 3 + rand() * 2.5; arcs.add(at, { x: x + Math.sin(a) * d, y: 0.2 + rand() * 3, z: z + Math.cos(a) * d }, 0.4, 0.5, 0.13); }
      c.boom(x, z, 4.4, 22, 20, f);
      c.w.horde.toss(f, spread(6), 15 + rand() * 6, spread(6), 1.6);
      c.w.ring(x, z, 1.5);
      c.w.shake(0.35);
    },
    // Wildfire
    air(c, h) {
      const { f } = h, { x, z } = f.p, [dx, dz] = way(h), { cards } = c.w;
      c.hit(f, 20);
      for (let i = 0; i < some(c, 16); i++) { const v = 8 + rand() * 13; cards.add(FLAME, x, 0.8 + rand() * 1.4, z, dx * v + spread(6), 1 + rand() * 4, dz * v + spread(6), 0.6 + rand() * 0.5, 0.45 + rand() * 0.3, { grow: 1, drag: 1.6, fall: -4 }); }
      for (const g of c.near(x + dx * 2, z + dz * 2, 5.4)) if (g !== f && rand() < 0.8) c.prime(g, "aflame", 5, h.skill), (g.heat = Math.max(g.heat, 24));
    },
  },

  airborne: {
    // Meteor
    earth(c, { f }) {
      const { debris, horde } = c.w;
      debris.burst(f.p.x, f.p.y, f.p.z, some(c, 6), 7, "rubble", 0.5, 1.2);
      horde.toss(f, f.v.x * 0.3, -46, f.v.z * 0.3);
      f.float = 0;
      f.struck = true;
      f.fate = (g) => {
        const { x, z } = g.p;
        c.hit(g, 80);
        c.boom(x, z, 3.4, 32, 13, g);
        debris.burst(x, 0.5, z, some(c, 16), 13, "rubble", 0.8, 1.5);
        debris.burst(x, 0.4, z, some(c, 10), 12, "dust", 1);
        c.w.crater(x, z, 2.2);
        c.w.shake(0.5);
      };
      c.trail(f, "rock");
    },
    // Firework
    fire(c, { f }) {
      const { x, y, z } = f.p, { cards } = c.w, tint = SHOW[Math.floor(rand() * SHOW.length)], other = SHOW[Math.floor(rand() * SHOW.length)];
      c.hit(f, 75, 0.14);
      for (let i = 0; i < some(c, 34); i++) { // a sphere of stars
        const a = rand() * 6.283, up = rand() * 2 - 1, r = Math.sqrt(1 - up * up), v = i % 3 ? 15 : 8;
        cards.add(SPARK, x, y, z, Math.sin(a) * r * v, up * v + 2, Math.cos(a) * r * v, i % 3 ? 0.42 : 0.34, 0.8 + rand() * 0.4, { tint: i % 3 ? tint : other, drag: 2.2, fall: 7 });
      }
      cards.burst(FLAME, x, y, z, some(c, 3), 7, 0.6, 0.25, { grow: 0.6, drag: 3 });
      for (const g of c.near(x, z, 4.4, 40)) if (g !== f) c.hit(g, 18), c.prime(g, "aflame", 3, "chain");
    },
    // Cannonball
    water(c, h) {
      const { f } = h, [dx, dz] = way(h), { horde, cards } = c.w;
      cards.burst(SPLASH, f.p.x, f.p.y, f.p.z, some(c, 10), 11, 0.6, 0.4, { fall: 16 });
      horde.toss(f, dx * 32, -Math.min(9, f.p.y * 2.4), dz * 32, 2.4);
      f.float = 0.28;
      f.struck = true;
      f.fate = (g) => {
        c.hit(g, 60);
        c.boom(g.p.x, g.p.z, 3, 26, 14, g);
        cards.burst(SPLASH, g.p.x, 0.5, g.p.z, some(c, 18), 14, 0.7, 0.55, { fall: 24 }, 1);
        for (const o of c.near(g.p.x, g.p.z, 3.6)) c.prime(o, "wet", 5, "chain");
        c.w.shake(0.3);
      };
      c.trail(f, "water");
    },
    // Skybolt
    lightning(c, { f }) {
      const at = { ...f.p }, { arcs, cards, horde } = c.w;
      arcs.add({ x: at.x + spread(3), y: 40, z: at.z + spread(3) }, at, 0.75, 1.2, 0.12);
      if (c.hit(f, 85, 0.16)) horde.cover(f, "burnt", 9, 0);
      cards.burst(SPARK, at.x, at.y, at.z, some(c, 10), 16, 0.18, 0.5, { tint: GOLD, fall: 14 });
      for (const g of nearest(c.near(at.x, at.z, 6.5, 2).filter((o) => o !== f && o.hp > 0), at.x, at.z, 3)) {
        arcs.add(at, chest(g), 0.45, 0.7, 0.14);
        c.hit(g, 34, 0.12);
        c.prime(g, "charged", 4, "chain");
        g.stun = Math.max(g.stun, 0.7);
      }
      c.w.shake(0.2);
    },
    // Slipstream
    air(c, { f }) {
      const { cards } = c.w;
      f.v.set(f.v.x * 0.5 + spread(2), 27 + rand() * 7, f.v.z * 0.5 + spread(2));
      f.crash = 95;
      f.pushed = 0;
      for (let i = 0; i < some(c, 6); i++) cards.add(VAPOUR, f.p.x + spread(0.7), f.p.y - rand(), f.p.z + spread(0.7), spread(2), 9 + rand() * 9, spread(2), 0.4, 0.5, { grow: 0.8, drag: 1.5, see: 1 });
      f.fate = (g) => {
        c.w.debris.burst(g.p.x, 0.3, g.p.z, some(c, 9), 10, "dust", 0.6);
        for (const o of c.near(g.p.x, g.p.z, 2, 1)) if (o !== g && !still(o)) c.hit(o, 16), c.w.horde.toss(o, (o.p.x - g.p.x) * 4, 6 + rand() * 3, (o.p.z - g.p.z) * 4);
      };
    },
  },

  grounded: {
    // Stone Spikes
    earth(c, { f }) {
      const { x, z } = f.p, { spikes, debris, horde } = c.w;
      for (let i = 0; i < some(c, 4); i++) spikes.add(x + (i ? spread(1.5) : 0), z + (i ? spread(1.5) : 0), i ? 0.9 + rand() * 0.6 : 1.9, ROCK, 1.3 + rand() * 0.5, i * 0.03);
      debris.burst(x, 0.4, z, some(c, 6), 8, "mud", 0.8);
      for (const g of c.near(x, z, 2.1, 2)) {
        c.hit(g, g === f ? 60 : 32);
        if (!still(g)) horde.toss(g, spread(3), 14 + rand() * 6, spread(3)), (g.lifter = "chain");
      }
      c.w.shake(0.25);
    },
    // Bake
    fire(c, { f }) {
      if (f.hp > 0) c.put(f, "baked", 7, "chain");
      c.w.cards.burst(VAPOUR, f.p.x, f.p.y + 1, f.p.z, some(c, 3), 3, 0.4, 0.8, { grow: 1, fall: -4, tint: SMOKE });
    },
    // Rinsed
    water(c, { f }) {
      if (f.hp > 0) c.put(f, "wet", 5, "chain");
      c.w.cards.burst(SPLASH, f.p.x, f.p.y + 0.8, f.p.z, 4, 6, 0.3, 0.35, { fall: 16 });
    },
    // Earthed
    lightning(c, { f }) {
      const { x, z } = f.p;
      c.w.arcs.add(chest(f), { x: x + spread(0.6), y: 0.05, z: z + spread(0.6) }, 0.18, 0.2, 0.08);
      if (f.hp > 0) c.put(f, "grounded", 4, "chain");
    },
    // Splatter
    air(c, h) {
      const { f } = h, { x, z } = f.p, [dx, dz] = way(h), { debris } = c.w;
      c.hit(f, 16);
      for (let i = 0; i < some(c, 14); i++) { const v = 7 + rand() * 13; debris.fling(x, 0.8 + rand(), z, "mud", dx * v + spread(4), 3 + rand() * 5, dz * v + spread(4), 1.2); }
      for (const g of c.near(x + dx * 3, z + dz * 3, 3.8, 3)) if (g !== f) c.prime(g, "grounded", 7, h.skill), c.hit(g, 8), (g.stun = Math.max(g.stun, 0.6));
    },
  },

  charged: {
    // Magnet
    earth(c, { f }) {
      const { x, z } = f.p, { arcs, debris, horde } = c.w, r = 6.2;
      c.hit(f, 24);
      f.stun = Math.max(f.stun, 1);
      for (const g of c.near(x, z, r, 4)) {
        if (g === f || still(g)) continue;
        const dx = x - g.p.x, dz = z - g.p.z;
        c.hit(g, 10);
        horde.toss(g, dx * 2.1, 5.5 + rand() * 2, dz * 2.1, 1.4);
        if (rand() < 0.3 * c.rich) arcs.add(chest(f), chest(g), 0.24, 0.35, 0.16);
      }
      c.after(0.5, () => {
        c.boom(x, z, 2.6, 44, 11);
        debris.burst(x, 0.8, z, some(c, 14), 11, "rubble", 0.8, 1.4);
        for (let i = 0; i < 4; i++) arcs.add({ x, y: 0.4, z }, { x: x + spread(3), y: 1 + rand() * 3, z: z + spread(3) }, 0.36, 0.5, 0.14);
        c.w.shake(0.35);
      });
    },
    // Flash Bomb
    fire(c, { f }) {
      const { x, z } = f.p, { cards } = c.w, y = chest(f).y;
      c.hit(f, 48, 0.2);
      cards.add(ORB, x, y + 0.3, z, 0, 0, 0, 1.3 * Math.sqrt(c.area), 0.16, { grow: 1.6, tint: GOLD });
      cards.burst(SPARK, x, y, z, some(c, 14), 26, 0.2, 0.35, { tint: WHITE, drag: 3 });
      for (const g of c.near(x, z, 4.8)) if (g !== f) c.hit(g, 15, 0.22), (g.stun = Math.max(g.stun, 2.4));
      c.w.ring(x, z, 2);
    },
    // Short Circuit
    water(c, { f }) {
      const from = chest(f), { arcs, cards, horde } = c.w;
      c.hit(f, 45, 0.12);
      cards.burst(SPLASH, from.x, from.y, from.z, some(c, 7), 9, 0.4, 0.4, { fall: 18 });
      for (const g of nearest(c.near(from.x, from.z, 4.6).filter((o) => o !== f && o.hp > 0), from.x, from.z, 7)) {
        arcs.add(from, chest(g), 0.32, 0.4, 0.12);
        if (c.hit(g, 24, 0.1) && g.state === "up") horde.toss(g, spread(5), 6 + rand() * 5, spread(5));
        c.prime(g, "charged", 5, "chain");
        g.stun = Math.max(g.stun, 0.8);
      }
    },
    // Repulse
    lightning(c, { f }) {
      const { x, z } = f.p, { cards } = c.w;
      c.hit(f, 40, 0.14);
      for (let i = 0; i < some(c, 14); i++) { const a = (i / 14) * 6.283; cards.add(SPARK, x, 1.1, z, Math.sin(a) * 24, 1, Math.cos(a) * 24, 0.24, 0.26, { tint: VIOLET, drag: 1 }); }
      c.boom(x, z, 5.6, 12, 21, f);
      c.w.ring(x, z, 1);
      c.w.shake(0.3);
    },
    // Storm Orb
    air(c, h) {
      const [dx, dz] = way(h), { f } = h;
      c.hit(f, 30, 0.12);
      c.leave("orb", f.p.x, f.p.z, 4, 2.6, dx + spread(0.35), dz + spread(0.35));
      c.w.cards.burst(SPARK, f.p.x, chest(f).y, f.p.z, some(c, 6), 10, 0.16, 0.4, { tint: GOLD, fall: 10 });
    },
  },

  frozen: {
    // Shatter
    earth(c, { f, gen }) {
      const { x, y, z } = f.p, { debris, cards } = c.w;
      c.w.horde.finish(f);
      debris.burst(x, y + 0.9, z, some(c, 16), 15, "ice", 0.4, 1.5);
      cards.burst(VAPOUR, x, y + 0.9, z, some(c, 3), 6, 0.6, 0.5, { grow: 1, drag: 2, tint: PALE, see: 1 });
      for (const g of c.near(x, z, 3.8)) {
        if (g === f) continue;
        c.hit(g, 30);
        if (still(g)) { if (gen < 3 && g.coat === "ice") c.detonate(g, "earth", "chain", 0, 0, gen + 1); }
        else if (rand() < 0.6) c.w.horde.toss(g, (g.p.x - x) * 3, 6 + rand() * 4, (g.p.z - z) * 3);
      }
      c.hurtBoss(x, z, 3.8, 60);
      c.w.shake(0.22);
    },
    // Thaw
    fire(c, { f }) {
      c.w.cards.burst(SPLASH, f.p.x, f.p.y + 0.8, f.p.z, 4, 4, 0.3, 0.4, { fall: 16 });
      if (f.hp > 0) c.put(f, "wet", 6, "chain");
    },
    // Glacier
    water(c, { f, gen }) {
      const { x, z } = f.p, { spikes, pools, cards } = c.w;
      if (f.hp > 0) c.put(f, "frozen", 6, "chain");
      c.hit(f, 12);
      for (let i = 0; i < some(c, 5); i++) { const a = rand() * 6.283, d = 1 + rand() * 3 * c.area; spikes.add(x + Math.sin(a) * d, z + Math.cos(a) * d, 0.5 + rand() * 0.9, ICE, 4 + rand() * 2, d * 0.05); }
      cards.burst(VAPOUR, x, 0.6, z, some(c, 5), 9, 0.7, 0.7, { grow: 1.2, drag: 2, tint: PALE, see: 1 });
      pools.splash("ice", x, z, 3.6 * c.area, 6);
      if (gen < 2) for (const g of c.near(x, z, 4.2)) if (g !== f && g.hp > 0 && g.coat !== "ice" && !g.due) c.hit(g, 8), c.put(g, "frozen", 5, "chain"), (g.stun = 0);
    },
    // Superconductor
    lightning(c, { f, gen }) {
      const from = chest(f), { arcs, horde, debris } = c.w;
      const others = nearest(c.near(from.x, from.z, 10).filter((o) => o !== f && !o.due && o.coat === "ice"), from.x, from.z, 3);
      const cut = (to: { x: number; y: number; z: number }) => {
        arcs.add(from, to, 0.62, 0, 0.2, BEAM);
        const dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz) || 1;
        for (const g of c.near(from.x + dx / 2, from.z + dz / 2, (l / 2 + 1) / c.area)) {
          const px = g.p.x - from.x, pz = g.p.z - from.z;
          if (g !== f && g.coat !== "ice" && Math.abs(px * dz - pz * dx) / l < 1.3) c.hit(g, 38, 0.12), horde.toss(g, spread(6), 6 + rand() * 6, spread(6));
        }
      };
      for (const g of others) {
        cut(chest(g));
        c.detonate(g, "lightning", "chain", 0, 0, gen + 1);
      }
      if (!others.length) for (let i = 0; i < 3; i++) { const a = rand() * 6.283; cut({ x: from.x + Math.sin(a) * 6.5 * c.area, y: 1, z: from.z + Math.cos(a) * 6.5 * c.area }); }
      c.w.horde.finish(f);
      debris.burst(from.x, 0.9, from.z, some(c, 10), 10, "ice", 0.4, 1.2);
      c.w.shake(0.25);
    },
    // Hailstorm
    air(c, h) {
      const { f } = h, { x, z } = f.p, [dx, dz] = way(h);
      c.hit(f, 40);
      c.w.horde.toss(f, dx * 14, 9 + rand() * 5, dz * 14);
      c.w.debris.burst(x, 1, z, some(c, 10), 11, "ice", 0.4, 1.2);
      c.leave("hail", x, z, 3.6, 2.8);
    },
  },

  baked: {
    // Crumble
    earth(c, { f, gen }) {
      const { x, y, z } = f.p, { debris } = c.w;
      c.w.horde.finish(f);
      debris.burst(x, y + 0.8, z, some(c, 18), 12, "clay", 0.5, 1.9);
      debris.burst(x, 0.4, z, some(c, 6), 9, "dust", 0.8);
      for (const g of c.near(x, z, 3.6)) {
        if (g === f) continue;
        if (still(g)) { if (gen < 3 && g.coat === "clay") c.detonate(g, "earth", "chain", 0, 0, gen + 1); continue; }
        c.hit(g, 24);
        c.w.horde.toss(g, (g.p.x - x) * 3.4, 7 + rand() * 4, (g.p.z - z) * 3.4);
      }
      c.w.shake(0.25);
    },
    // Clay Bomb
    fire(c, { f }) {
      const { x, z } = f.p, { cards, debris, pools } = c.w;
      if (f.hp > 0) c.put(f, "baked", 3, "bomb");
      f.due = true;
      for (let i = 0; i < 4; i++) c.after(i * 0.12, () => { f.flash = 0.06; cards.burst(FLAME, f.p.x, f.p.y + 1, f.p.z, 2, 3, 0.35, 0.3, { fall: -4 }); });
      c.after(0.5, () => {
        f.due = false;
        if (f.gone) return;
        const at = f.p;
        c.w.horde.finish(f);
        cards.burst(FLAME, at.x, at.y + 1, at.z, some(c, 22), 18, 1.1, 0.55, { grow: 0.9, drag: 4, fall: -6 });
        debris.burst(at.x, at.y + 0.8, at.z, some(c, 16), 17, "clay", 0.4, 1.6);
        for (const g of c.boom(at.x, at.z, 4.4, 42, 17, f)) c.prime(g, "aflame", 3, "chain");
        pools.splash("burnt", x, z, 2.6 * c.area, 6);
        c.w.ring(at.x, at.z, 1.5);
        c.w.shake(0.45);
      });
    },
    // Dissolve
    water(c, { f }) {
      c.w.debris.burst(f.p.x, 0.8, f.p.z, 4, 5, "mud", 0.4);
      if (f.hp > 0) c.put(f, "grounded", 6, "chain"), (f.slow = 6);
    },
    // Golem
    lightning(c, { f }) {
      const { arcs, horde, cards } = c.w, golems = horde.foes.filter((g) => g.golem > 0).length;
      arcs.add({ x: f.p.x + spread(2), y: 30, z: f.p.z + spread(2) }, chest(f), 0.5, 1, 0.12);
      cards.burst(SPARK, f.p.x, 1.2, f.p.z, some(c, 8), 11, 0.17, 0.45, { tint: GOLD, fall: 12 });
      if (golems < 24) horde.enlist(f, 10 + rand() * 3);
      else c.w.horde.finish(f), c.w.debris.burst(f.p.x, 0.8, f.p.z, 8, 9, "clay", 0.4, 1.4);
    },
    // Sandstorm
    air(c, h) {
      const { f } = h, { x, z } = f.p, [dx, dz] = way(h);
      c.w.horde.finish(f);
      c.leave("sand", x + dx * 2, z + dz * 2, 4.2, 3.2);
      c.w.debris.burst(x, 0.9, z, some(c, 8), 9, "clay", 0.4, 0.9);
    },
  },
};

export const REACT = {} as Record<Prime, Record<ElementId, React>>;
for (const row of Object.keys(FIRST) as (keyof typeof FIRST)[]) REACT[row] = { ...FIRST[row], ...MORE[row] };
Object.assign(REACT, MARKED);
