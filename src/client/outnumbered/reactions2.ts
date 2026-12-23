// What steel, light and shadow do to each condition, and what every element does to the Judged and the Cursed.

import { hex, rng, type RGB } from "../pixel3d/models";
import type { Prime } from "./book";
import { SOUL, condition, type Combos, type Hit } from "./combos";
import { VIOLET } from "./effects";
import { FLAME, ORB, SPARK, SPLASH, VAPOUR } from "./gl";
import type { ElementId } from "./heroes";
import { still, type Foe } from "./horde";

const rand = rng(81);
const spread = (n: number) => (rand() - 0.5) * 2 * n;
const GOLD: RGB = hex("#ffe45c"), SUN: RGB = hex("#ffd34a"), WHITE: RGB = [1, 1, 1], PALE: RGB = hex("#e8f8ff"), STEEL: RGB = hex("#dfe9f5"), WATER: RGB = hex("#7fd4f5"), BEAM: RGB = hex("#6fdcff");
const RAINBOW: RGB[] = [hex("#ff5a5a"), hex("#ffab3d"), hex("#ffe95c"), hex("#5fe08a"), hex("#6fb8ff")];
const BONE: RGB = hex("#efe6cf"), SLAB: RGB = hex("#a7a4b2"), PETAL: RGB[] = [hex("#ff8fc0"), hex("#fff2a8"), hex("#ffffff"), hex("#c8a2ff")];
type React = (c: Combos, h: Hit) => void;
const chest = (f: Foe) => ({ x: f.p.x, y: f.p.y + (f.state === "thrown" ? 0 : 1.1), z: f.p.z });
const some = (c: Combos, n: number) => Math.max(1, Math.round(n * c.rich));
const way = (h: Hit): [number, number] => { const l = Math.hypot(h.dx, h.dz), a = rand() * 6.283; return l > 0.01 ? [h.dx / l, h.dz / l] : [Math.sin(a), Math.cos(a)]; };
const nearest = (list: Foe[], x: number, z: number, n: number) => list.sort((a, b) => (a.p.x - x) ** 2 + (a.p.z - z) ** 2 - (b.p.x - x) ** 2 - (b.p.z - z) ** 2).slice(0, n);

/** Things that fly from one to another and land after a moment. */
function hunt(c: Combos, from: { x: number; y: number; z: number }, g: Foe, tint: RGB, land: (g: Foe) => void): void {
  const { cards } = c.w, time = 0.28 + rand() * 0.16, side = spread(4), up = 3 + rand() * 3;
  for (let i = 0; i < 9; i++) c.after((i / 9) * time, () => {
    const k = i / 9, bow = 4 * k * (1 - k);
    cards.add(FLAME, from.x + (g.p.x - from.x) * k + side * bow, from.y + (g.p.y + 1 - from.y) * k + up * bow, from.z + (g.p.z - from.z) * k + side * bow * 0.6, 0, 1, 0, 0.62 - 0.2 * k, 0.26, { tint, grow: -0.4 });
  });
  c.after(time, () => { if (!g.gone && g.hp > 0) land(g); });
}
/** A straight beam from one point, through whoever is in the way. */
function beam(c: Combos, f: Foe, to: { x: number; y: number; z: number }, wide: number, tint: RGB, harm: number, also?: (g: Foe) => void): void {
  const from = chest(f), dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz) || 1;
  c.w.arcs.add(from, to, wide, 0, 0.2, tint);
  for (const g of c.near(from.x + dx / 2, from.z + dz / 2, (l / 2 + 1) / c.area)) {
    const px = g.p.x - from.x, pz = g.p.z - from.z;
    if (g === f || Math.abs(px * dz - pz * dx) / l > 1.3) continue;
    c.hit(g, harm, 0.12);
    also?.(g);
  }
}
/** Blades, shards or splinters: a fan of them that cuts through the ranks behind. */
function volley(c: Combos, h: Hit, n: number, far: number, harm: number, show: (x: number, z: number, vx: number, vz: number) => void, also?: (g: Foe, vx: number, vz: number) => void): void {
  const { f } = h, { x, z } = f.p, [dx, dz] = way(h), a = Math.atan2(dx, dz);
  for (let i = 0; i < some(c, n); i++) { const b = a + spread(0.6); show(x, z, Math.sin(b), Math.cos(b)); }
  for (const g of c.w.horde.cone(x, z, a, 0.55, far * c.area, 4)) if (g !== f) c.hit(g, harm, 0.1), also?.(g, dx, dz);
}

type Added = Record<"steel" | "light" | "shadow", React>;
export const MORE: Record<Exclude<Prime, "judged" | "cursed">, Added> = {
  wet: {
    // Water Blades
    steel(c, h) {
      c.hit(h.f, 45);
      volley(c, h, 7, 9, 30, (x, z, vx, vz) => {
        const px = x + vx, pz = z + vz;
        c.w.arcs.add({ x: px, y: 1, z: pz }, { x: px + vx * 8 * c.area, y: 0.8, z: pz + vz * 8 * c.area }, 0.4, 0, 0.12, WATER);
        for (let i = 0; i < 3; i++) c.w.cards.add(SPLASH, px, 1, pz, vx * 30, 1 + rand() * 3, vz * 30, 0.5, 0.35, { fall: 8 });
      }, (g, vx, vz) => { c.prime(g, "wet", 4, "chain"); if (!still(g) && rand() < 0.6) c.w.horde.toss(g, vx * 12, 5 + rand() * 4, vz * 12); });
    },
    // Rainbow
    light(c, { f }) {
      c.hit(f, 40);
      const near = nearest(c.near(f.p.x, f.p.z, 9).filter((g) => g !== f && g.hp > 0), f.p.x, f.p.z, 12);
      RAINBOW.forEach((tint, i) => {
        const g = near[(i * 2) % Math.max(1, near.length)], a = i * 1.257;
        const to = g ? chest(g) : { x: f.p.x + Math.sin(a) * 7, y: 1, z: f.p.z + Math.cos(a) * 7 };
        const dx = to.x - f.p.x, dz = to.z - f.p.z, l = Math.hypot(dx, dz) || 1, k = Math.max(l, 7 * c.area) / l;
        c.after(i * 0.04, () => beam(c, f, { x: f.p.x + dx * k, y: 1, z: f.p.z + dz * k }, 0.42, tint, 30, (o) => c.prime(o, "judged", 4, "chain")));
      });
      c.w.cards.burst(SPARK, f.p.x, 1.4, f.p.z, some(c, 10), 11, 0.2, 0.6, { tint: WHITE, fall: 6 });
    },
    // Drown
    shadow(c, { f }) {
      const { x, z } = f.p, { cards, horde } = c.w;
      c.w.pools.splash("water", x, z, 2.6 * c.area, 3);
      for (const g of c.near(x, z, 4.4, 1)) {
        if (still(g) || g.big) { c.hit(g, 40); continue; }
        g.stun = Math.max(g.stun, 1.3);
        g.p.x += (x - g.p.x) * 0.35;
        g.p.z += (z - g.p.z) * 0.35;
        if (c.hit(g, g === f ? 90 : 42) && g.state === "up") horde.toss(g, 0, 2, 0, 0.3);
        else c.prime(g, "cursed", 5, "chain");
      }
      for (let i = 0; i < some(c, 9); i++) { const a = rand() * 6.283; cards.add(FLAME, x + Math.sin(a) * 3, 0.3, z + Math.cos(a) * 3, -Math.sin(a) * 6, 1, -Math.cos(a) * 6, 0.6, 0.4, { tint: SOUL }); }
    },
  },
  aflame: {
    // Forge
    steel(c, h) {
      c.hit(h.f, 60);
      volley(c, h, 16, 9, 26, (x, z, vx, vz) => { const v = 12 + rand() * 12; c.w.debris.fling(x, 1, z, "lava", vx * v, 4 + rand() * 7, vz * v, 1.3); }, (g, vx, vz) => { c.prime(g, "aflame", 4, "chain"); g.heat = Math.max(g.heat, 26); if (!still(g) && rand() < 0.4) c.w.horde.toss(g, vx * 9, 6 + rand() * 4, vz * 9); });
      c.w.debris.burst(h.f.p.x, 1.2, h.f.p.z, some(c, 6), 14, "spark", 0.4, 1.2);
    },
    // Solar Flare
    light(c, { f }) {
      const { x, z } = f.p, { cards, arcs } = c.w;
      c.hit(f, 80, 0.16);
      arcs.add({ x, y: 0.1, z }, { x, y: 26, z }, 2.2, 0, 0.22, SUN);
      arcs.add({ x, y: 0.1, z }, { x, y: 26, z }, 0.9, 0, 0.3, WHITE);
      cards.burst(FLAME, x, 0.8, z, some(c, 12), 12, 0.9, 0.5, { grow: 1, drag: 3, fall: -7, tint: SUN });
      for (const g of c.boom(x, z, 3.6, 34, 12, f)) c.prime(g, "judged", 5, "chain");
      c.w.shake(0.3);
    },
    // Soulfire
    shadow(c, { f }) {
      const from = chest(f);
      c.hit(f, 50);
      c.w.cards.burst(FLAME, from.x, from.y, from.z, some(c, 7), 8, 0.7, 0.5, { grow: 0.5, tint: SOUL });
      for (const g of nearest(c.near(from.x, from.z, 11).filter((o) => o !== f && o.hp > 0 && o.coat !== "curse"), from.x, from.z, 5)) hunt(c, from, g, SOUL, (o) => { c.hit(o, 34); c.prime(o, "cursed", 6, "chain"); });
    },
  },
  airborne: {
    // Home Run
    steel(c, h) {
      const { f } = h, [dx, dz] = way(h), { horde } = c.w;
      c.w.cards.add(ORB, f.p.x, f.p.y, f.p.z, 0, 0, 0, 0.9, 0.12, { grow: 1.2, tint: WHITE });
      c.w.debris.burst(f.p.x, f.p.y, f.p.z, some(c, 6), 16, "spark", 0.2, 1.2);
      c.w.sound("bat", f.p.x, f.p.z);
      horde.toss(f, dx * 40, 5 + rand() * 4, dz * 40, 3);
      f.struck = true;
      f.float = 0.3;
      c.hit(f, 85);
      for (const g of c.w.horde.cone(f.p.x, f.p.z, Math.atan2(dx, dz), 0.12, 15 * c.area, 5)) if (g !== f && !still(g)) c.hit(g, 30), horde.toss(g, dx * 16 + spread(6), 7 + rand() * 6, dz * 16 + spread(6)), (g.lifter = h.skill);
      f.lifter = h.skill; // the same weapon does not bat them on for ever
      c.w.shake(0.25);
    },
    // Constellation
    light(c, { f }) {
      const at = { ...f.p }, { arcs, cards } = c.w;
      c.hit(f, 60, 0.16);
      f.float = Math.max(f.float, 0.4);
      f.v.multiplyScalar(0.2);
      cards.add(ORB, at.x, at.y, at.z, 0, 0, 0, 0.8, 0.45, { grow: -0.5, tint: SUN });
      for (const g of nearest(c.w.horde.foes.filter((o) => o !== f && o.state === "thrown" && o.p.y > 2 && Math.hypot(o.p.x - at.x, o.p.z - at.z) < 12 * c.area), at.x, at.z, 4)) {
        arcs.add(at, { ...g.p }, 0.34, 0, 0.32, SUN);
        c.hit(g, 34, 0.14);
        g.float = Math.max(g.float, 0.3);
        g.v.multiplyScalar(0.4);
      }
      for (const g of c.near(at.x, at.z, 3.6, 2)) c.prime(g, "judged", 5, "chain");
    },
    // Undertaker
    shadow(c, { f }) {
      const { horde, cards } = c.w;
      horde.toss(f, 0, -44, 0, 0.6);
      f.float = 0;
      f.struck = true;
      for (let i = 0; i < 6; i++) cards.add(FLAME, f.p.x, f.p.y - i * 0.7, f.p.z, 0, -20, 0, 0.6, 0.3, { tint: SOUL });
      f.fate = (g) => {
        const { x, z } = g.p;
        c.hit(g, 110);
        for (const o of c.near(x, z, 3.2, 2)) if (o !== g) c.hit(o, 26), c.prime(o, "cursed", 6, "chain"), (o.stun = Math.max(o.stun, 0.8));
        c.w.debris.burst(x, 0.4, z, some(c, 14), 10, "shade", 0.6, 1.3);
        c.w.spikes.add(x, z, 0.9, BONE, 1.6);
        c.w.crater(x, z, 1.6);
        if (g.hp <= 0) g.gone = true;
      };
    },
  },
  grounded: {
    // Ground Pound
    steel(c, { f }) {
      const { x, z } = f.p, { debris, spikes, horde } = c.w;
      c.hit(f, 60);
      for (const g of c.near(x, z, 4.8, 2)) { if (still(g)) continue; c.hit(g, 24); const dx = g.p.x - x, dz = g.p.z - z; horde.toss(g, dx * 1.6, 13 + rand() * 5, dz * 1.6); g.lifter = "chain"; }
      for (let i = 0; i < some(c, 9); i++) { const a = (i / 9) * 6.283; spikes.add(x + Math.sin(a) * 2.6 * c.area, z + Math.cos(a) * 2.6 * c.area, 0.8, hex("#8f6844"), 0.7, 0.04); }
      debris.burst(x, 0.4, z, some(c, 14), 11, "mud", 1.4, 1.2);
      c.w.ring(x, z, 1);
      c.w.shake(0.3);
    },
    // Bloom
    light(c, { f }) {
      const { x, z } = f.p, { cards, heroes } = c.w;
      c.hit(f, 30);
      for (let i = 0; i < some(c, 18); i++) { const a = rand() * 6.283, d = Math.sqrt(rand()) * 3.4 * c.area; cards.add(SPARK, x + Math.sin(a) * d, 0.2, z + Math.cos(a) * d, spread(1), 3 + rand() * 4, spread(1), 0.3 + rand() * 0.2, 0.9, { tint: PETAL[i % 4], fall: 5 }); }
      for (const g of c.near(x, z, 3.6, 2)) (g.stun = Math.max(g.stun, 1.8)), c.hit(g, 14), c.prime(g, "judged", 5, "chain");
      for (const o of heroes) if (o.mine && Math.hypot(o.p.x - x, o.p.z - z) < 16) o.heal(4);
    },
    // Open Grave
    shadow(c, { f }) {
      const { x, z } = f.p, { spikes, debris } = c.w;
      for (const g of c.near(x, z, 4, 2)) { c.hit(g, g === f ? 60 : 28); g.stun = Math.max(g.stun, 2.2); c.prime(g, "cursed", 6, "chain"); if (rand() < c.rich) spikes.add(g.p.x + spread(0.5), g.p.z + spread(0.5), 0.55 + rand() * 0.3, BONE, 1.7 + rand() * 0.5, rand() * 0.15); }
      debris.burst(x, 0.3, z, some(c, 12), 8, "mud", 1.5);
    },
  },
  charged: {
    // Thunderclap
    steel(c, h) {
      const { f } = h, [dx, dz] = way(h), { arcs, horde } = c.w, from = chest(f), a = Math.atan2(dx, dz);
      c.hit(f, 60, 0.14);
      for (let i = 0; i < some(c, 6); i++) { const b = a + spread(0.6), d = 7 * c.area; arcs.add(from, { x: from.x + Math.sin(b) * d, y: 0.4 + rand() * 2, z: from.z + Math.cos(b) * d }, 0.5, 0.6, 0.13); }
      for (const g of horde.cone(from.x, from.z, a, 0.65, 9 * c.area, 4)) if (g !== f) { c.hit(g, 34, 0.12); if (!still(g)) horde.toss(g, dx * 20 + spread(4), 7 + rand() * 6, dz * 20 + spread(4), 1.5); }
      c.w.ring(f.p.x, f.p.z, 1);
      c.w.shake(0.35);
    },
    // Nova
    light(c, { f }) {
      const { x, z } = f.p, { cards } = c.w, y = chest(f).y + 0.6;
      c.hit(f, 40, 0.2);
      cards.add(ORB, x, y, z, 0, 0, 0, 0.4, 0.34, { grow: 4 * Math.sqrt(c.area), tint: SUN });
      c.after(0.32, () => {
        for (const g of c.boom(x, z, 5, 48, 16)) c.prime(g, "judged", 5, "chain");
        cards.burst(SPARK, x, y, z, some(c, 26), 26, 0.26, 0.6, { tint: SUN, drag: 2 });
        c.w.ring(x, z, 2);
        c.w.shake(0.45);
      });
    },
    // Black Hole
    shadow(c, { f }) {
      const { x, z } = f.p, { cards, horde } = c.w, r = 7.5;
      c.hit(f, 30);
      for (let i = 0; i < 12; i++) c.after(i * 0.07, () => {
        for (const g of c.near(x, z, r, 6)) {
          if (still(g) || g.big) continue;
          const dx = x - g.p.x, dz = z - g.p.z, d = Math.hypot(dx, dz) || 1;
          if (g.state === "up") horde.toss(g, 0, 3.4, 0, 0.6);
          g.v.set((dx / d) * Math.min(15, d * 4) + (dz / d) * 6, Math.max(0.6, 2.4 - g.p.y), (dz / d) * Math.min(15, d * 4) - (dx / d) * 6);
        }
        cards.show(ORB, x, 1.8, z, 0.9 + i * 0.09, 0, 0.3, [0.12, 0.04, 0.2]);
        for (let k = 0; k < some(c, 5); k++) { const a = rand() * 6.283, d = r * c.area * (0.4 + rand() * 0.6), v = 16; cards.add(FLAME, x + Math.sin(a) * d, 1 + rand() * 2, z + Math.cos(a) * d, -Math.sin(a) * v + Math.cos(a) * 9, 0, -Math.cos(a) * v - Math.sin(a) * 9, 0.5, 0.35, { tint: SOUL, grow: -0.6 }); }
      });
      c.after(0.9, () => { c.boom(x, z, 3.4, 75, 17); cards.burst(FLAME, x, 1.5, z, some(c, 22), 18, 1, 0.5, { grow: 0.8, drag: 3, tint: SOUL }); c.w.ring(x, z, 1.5); c.w.shake(0.55); });
    },
  },
  frozen: {
    // Ice Breaker
    steel(c, h) {
      const { f } = h, { debris } = c.w;
      volley(c, h, 14, 11, 40, (x, z, vx, vz) => { const v = 20 + rand() * 14; debris.fling(x, 0.9 + rand() * 0.6, z, "ice", vx * v, 1 + rand() * 4, vz * v, 1.4); }, (g, vx, vz) => {
        if (g.coat === "ice" && h.gen < 3) c.detonate(g, "steel", "chain", vx, vz, h.gen + 1);
        else if (!still(g) && rand() < 0.55) c.w.horde.toss(g, vx * 13, 5 + rand() * 4, vz * 13);
      });
      c.w.horde.finish(f);
      debris.burst(f.p.x, 0.9, f.p.z, some(c, 8), 9, "ice", 0.4, 1.3);
      c.w.shake(0.24);
    },
    // Refraction
    light(c, { f, gen }) {
      const { x, z } = f.p, near = c.near(x, z, 11).filter((g) => g !== f && g.hp > 0);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + rand() * 0.4, g = near[Math.floor(rand() * near.length)], b = g && i % 2 ? Math.atan2(g.p.x - x, g.p.z - z) : a, d = 9 * c.area;
        beam(c, f, { x: x + Math.sin(b) * d, y: 1, z: z + Math.cos(b) * d }, 0.4, i % 2 ? SUN : BEAM, 30, (o) => { if (o.coat === "ice" && gen < 3) c.detonate(o, "light", "chain", 0, 0, gen + 1); else c.prime(o, "judged", 5, "chain"); });
      }
      c.w.horde.finish(f);
      c.w.debris.burst(x, 0.9, z, some(c, 8), 8, "ice", 0.4, 1.2);
    },
    // Black Ice
    shadow(c, { f }) {
      const { x, z } = f.p;
      c.hit(f, 60);
      if (f.hp > 0) c.put(f, "frozen", 3, "chain");
      c.w.pools.splash("ice", x, z, 4 * c.area, 5);
      for (let i = 0; i < some(c, 6); i++) { const a = rand() * 6.283, d = 1 + rand() * 3 * c.area; c.w.spikes.add(x + Math.sin(a) * d, z + Math.cos(a) * d, 0.5 + rand() * 0.7, [0.36, 0.26, 0.55], 3 + rand(), d * 0.05); }
      for (const g of c.near(x, z, 5)) if (g !== f) c.hit(g, 20), c.prime(g, "cursed", 7, "chain"), (g.stun = Math.max(g.stun, 0.9));
    },
  },
  baked: {
    // Potshot
    steel(c, h) {
      const { f } = h;
      volley(c, h, 16, 11, 42, (x, z, vx, vz) => { const v = 18 + rand() * 14; c.w.debris.fling(x, 0.9 + rand() * 0.6, z, "clay", vx * v, 1 + rand() * 5, vz * v, 1.9); }, (g, vx, vz) => { if (!still(g)) c.w.horde.toss(g, vx * 15 + spread(4), 6 + rand() * 5, vz * 15 + spread(4)); });
      c.w.horde.finish(f);
      c.w.shake(0.3);
    },
    // Idol
    light(c, { f }) {
      const { x, z } = f.p;
      f.coat = "gold";
      f.coated = 4;
      f.stun = 4;
      c.w.cards.burst(SPARK, x, 1.6, z, some(c, 16), 9, 0.26, 0.9, { tint: GOLD, fall: 4 });
      c.w.arcs.add({ x, y: 0, z }, { x, y: 20, z }, 0.8, 0, 0.3, GOLD);
      for (const g of c.near(x, z, 7)) if (g !== f) (g.stun = Math.max(g.stun, 2.6)), (g.yaw = Math.atan2(x - g.p.x, z - g.p.z)), c.prime(g, "judged", 5, "chain");
      c.after(0.9, () => { c.w.horde.finish(f); c.w.debris.burst(x, 1, z, 14, 12, "coin", 0.4, 1.2); });
    },
    // Haunted Clay
    shadow(c, { f }) {
      c.w.cards.burst(FLAME, f.p.x, 1.2, f.p.z, some(c, 9), 6, 0.6, 0.5, { tint: SOUL });
      if (f.big) return void c.hit(f, 160);
      c.w.horde.enlist(f, 3.2 + rand());
      const until = () => { if (f.gone) return; if (f.golem < 0.25) { const { x, z } = f.p; f.gone = true; c.boom(x, z, 4.4, 70, 17); c.w.debris.burst(x, 0.9, z, some(c, 16), 14, "clay", 0.4, 1.6); c.w.cards.burst(FLAME, x, 1, z, some(c, 14), 13, 0.9, 0.5, { grow: 0.8, tint: SOUL }); c.w.shake(0.35); } else c.after(0.1, until); };
      c.after(0.5, until);
    },
  },
};

export const MARKED: Record<"judged" | "cursed", Record<ElementId, React>> = {
  judged: {
    // Tombstone
    earth(c, { f }) {
      const { x, z } = f.p, { spikes, debris } = c.w;
      for (let i = 0; i < 5; i++) c.after(i * 0.03, () => debris.fling(x + spread(0.5), 14 - i * 2.4, z + spread(0.5), "rubble", 0, -40, 0, 3));
      c.after(0.22, () => {
        spikes.add(x, z, 1.5, SLAB, 1.8);
        c.hit(f, 120);
        c.boom(x, z, 3, 40, 12, f);
        debris.burst(x, 0.6, z, some(c, 14), 12, "rubble", 0.8, 1.6);
        debris.burst(x, 0.3, z, some(c, 8), 10, "dust", 1);
        c.w.crater(x, z, 2);
        c.w.shake(0.35);
      });
    },
    // Pyre
    fire(c, { f, gen }) {
      const { x, z } = f.p, { cards } = c.w;
      c.hit(f, 70);
      for (let i = 0; i < some(c, 14); i++) cards.add(FLAME, x + spread(0.7), 0.3 + rand(), z + spread(0.7), spread(1.4), 9 + rand() * 12, spread(1.4), 0.8 + rand() * 0.5, 0.6, { grow: 0.5, tint: SUN });
      for (const g of c.near(x, z, 2.6)) if (g !== f) c.hit(g, 24), c.prime(g, "aflame", 5, "chain");
      for (const g of nearest(c.near(x, z, 9).filter((o) => o !== f && o.coat === "gold" && !o.due), x, z, 4)) c.detonate(g, "fire", "chain", 0, 0, gen + 1);
      c.w.pools.splash("burnt", x, z, 2 * c.area, 6);
    },
    // Absolved
    water(c, { f }) {
      c.w.cards.burst(SPLASH, f.p.x, f.p.y + 1, f.p.z, 4, 5, 0.3, 0.4, { fall: 14 });
      if (f.hp > 0) c.put(f, "wet", 5, "chain");
    },
    // Smite
    lightning(c, { f, gen }) {
      const { x, z } = f.p, { arcs, cards } = c.w;
      arcs.add({ x: x + spread(4), y: 34, z: z + spread(4) }, chest(f), 0.8, 1, 0.13, SUN);
      cards.burst(SPARK, x, 1, z, some(c, 9), 15, 0.2, 0.5, { tint: GOLD, fall: 14 });
      c.hit(f, 85, 0.16);
      for (const g of c.near(x, z, 2.4)) if (g !== f) { c.hit(g, 26, 0.1); if (!still(g)) c.w.horde.toss(g, (g.p.x - x) * 4, 7 + rand() * 4, (g.p.z - z) * 4); }
      for (const g of nearest(c.near(x, z, 11).filter((o) => o !== f && o.coat === "gold" && !o.due), x, z, 4)) c.detonate(g, "lightning", "chain", 0, 0, gen + 1);
      c.w.shake(0.2);
    },
    // Ascension
    air(c, { f }) {
      const { horde, cards } = c.w, near = c.near(f.p.x, f.p.z, 2.6, 2).filter((g) => !still(g)).slice(0, 8);
      for (const g of near) { horde.toss(g, 0, 11, 0, 0.15); g.float = 0.9; g.v.y = 9; g.crash = 90; g.lifter = "chain"; cards.add(SPARK, g.p.x, g.p.y + 1, g.p.z, 0, 9, 0, 0.3, 0.9, { tint: GOLD }); c.after(0.9, () => { if (g.state === "thrown") g.v.set(0, -38, 0); }); }
      c.w.arcs.add({ x: f.p.x, y: 0, z: f.p.z }, { x: f.p.x, y: 24, z: f.p.z }, 1.2, 0, 0.35, SUN);
    },
    // Execution
    steel(c, h) {
      const { f } = h, [dx, dz] = way(h), { arcs, horde } = c.w, at = chest(f);
      arcs.add({ x: at.x - dz * 3, y: 2.4, z: at.z + dx * 3 }, { x: at.x + dz * 3, y: 0.7, z: at.z - dx * 3 }, 0.9, 0, 0.14, STEEL);
      if (f.big) c.hit(f, 260);
      else { c.hit(f, 9999, 0.2); if (f.state === "up") horde.toss(f, dx * 14 + spread(4), 8 + rand() * 5, dz * 14 + spread(4), 1.6); }
      for (const g of c.near(f.p.x, f.p.z, 3)) if (g !== f) { c.hit(g, 45, 0.12); if (!still(g)) horde.toss(g, dx * 10 + spread(5), 6 + rand() * 4, dz * 10 + spread(5)); }
      c.w.shake(0.25);
    },
    // Radiance
    light(c, { f }) {
      const { x, z } = f.p, { cards } = c.w;
      c.hit(f, 65, 0.16);
      cards.add(ORB, x, 1.4, z, 0, 0, 0, 0.8, 0.2, { grow: 1.8, tint: SUN });
      cards.burst(SPARK, x, 1.4, z, some(c, 14), 17, 0.24, 0.6, { tint: GOLD, drag: 2 });
      for (const g of c.boom(x, z, 3.8, 26, 11, f)) c.prime(g, "judged", 6, "burst");
    },
    // Eclipse
    shadow(c, { f }) {
      const { x, z } = f.p, { cards } = c.w;
      c.hit(f, 60);
      f.stun = 1;
      c.w.shade(x, z, 6 * c.area, 1);
      cards.add(ORB, x, 3, z, 0, 0, 0, 2.2, 0.5, { grow: -0.75, tint: [0.1, 0.04, 0.16] });
      c.after(0.45, () => {
        c.boom(x, z, 6, 90, 24);
        cards.burst(FLAME, x, 1.6, z, some(c, 20), 24, 1.1, 0.5, { grow: 1, drag: 3, tint: SOUL });
        cards.burst(SPARK, x, 1.6, z, some(c, 22), 30, 0.28, 0.7, { tint: GOLD, drag: 2 });
        c.w.ring(x, z, 2);
        c.w.shake(0.7);
      });
    },
  },
  cursed: {
    // Boneyard
    earth(c, { f }) {
      const { x, z } = f.p, { spikes, horde } = c.w;
      for (let i = 0; i < some(c, 7); i++) { const a = rand() * 6.283, d = i ? 0.8 + rand() * 2.6 : 0; spikes.add(x + Math.sin(a) * d, z + Math.cos(a) * d, i ? 0.9 + rand() * 0.9 : 2.2, BONE, 1.5 + rand() * 0.6, d * 0.05); }
      for (const g of c.near(x, z, 3.2, 2)) { c.hit(g, g === f ? 75 : 40); if (!still(g)) horde.toss(g, spread(4), 13 + rand() * 6, spread(4)), (g.lifter = "chain"); }
      c.w.shake(0.3);
    },
    // Hellfire
    fire(c, { f, gen }) {
      const { x, y, z } = f.p, { cards } = c.w, dead = c.hit(f, 80);
      cards.burst(FLAME, x, y + 0.9, z, some(c, 14), 11, 0.9, 0.6, { grow: 0.8, drag: 3, fall: -6, tint: SOUL });
      for (const g of c.near(x, z, 3)) if (g !== f) c.hit(g, 24), c.prime(g, "aflame", 4, "chain");
      if (dead && gen < 4) for (const g of nearest(c.near(x, z, 7).filter((o) => o !== f && o.hp > 0 && !o.due), x, z, 2)) hunt(c, chest(f), g, SOUL, (o) => { c.prime(o, "cursed", 5, "chain"); c.detonate(o, "fire", "chain2", 0, 0, gen + 1); });
    },
    // Miasma
    water(c, { f }) {
      c.hit(f, 40);
      c.leave("rot", f.p.x, f.p.z, 4, 3.4);
      c.w.cards.burst(VAPOUR, f.p.x, 1, f.p.z, some(c, 6), 6, 0.8, 0.9, { grow: 1, drag: 2, tint: [0.62, 0.44, 0.78], see: 1 });
    },
    // Soul Arc
    lightning(c, { f, gen }) {
      const from = chest(f), { arcs, horde } = c.w, dead = c.hit(f, 58, 0.14);
      if (dead && !f.big && rand() < 0.35 && horde.foes.filter((g) => g.golem > 0).length < 26) horde.enlist(f, 8, horde.by, "shade");
      for (const g of nearest(c.near(from.x, from.z, 8).filter((o) => o !== f && !o.due && o.coat === "curse"), from.x, from.z, 4)) arcs.add(from, chest(g), 0.44, 0.5, 0.14, VIOLET), c.detonate(g, "lightning", "chain", 0, 0, gen + 1);
    },
    // Wail
    air(c, { f }) {
      const { x, z } = f.p, { cards } = c.w;
      c.hit(f, 40);
      for (let i = 0; i < some(c, 20); i++) { const a = (i / 20) * 6.283; cards.add(FLAME, x, 1.6, z, Math.sin(a) * 19, 0.5, Math.cos(a) * 19, 0.55, 0.42, { grow: 0.8, tint: SOUL }); }
      for (const g of c.near(x, z, 6.5)) if (g !== f && !still(g)) { c.hit(g, 14); const dx = g.p.x - x, dz = g.p.z - z, d = Math.hypot(dx, dz) || 1; if (rand() < 0.6) c.w.horde.toss(g, (dx / d) * 17, 5 + rand() * 4, (dz / d) * 17); else g.stun = Math.max(g.stun, 1.4); }
      c.w.ring(x, z, 1);
    },
    // Reaping
    steel(c, h) {
      const { f } = h, from = chest(f), { heroes, horde } = c.w, by = heroes[horde.by];
      c.hit(f, 70, 0.14);
      for (const g of nearest(c.near(from.x, from.z, 8).filter((o) => o !== f && o.hp > 0), from.x, from.z, 3)) hunt(c, from, g, PALE, (o) => { c.hit(o, 40); c.w.arcs.add({ x: o.p.x - 1, y: 2, z: o.p.z }, { x: o.p.x + 1, y: 0.8, z: o.p.z }, 0.4, 0, 0.1, STEEL); });
      if (by?.mine) by.heal(3);
    },
    // Purged
    light(c, { f }) {
      c.w.cards.burst(SPARK, f.p.x, f.p.y + 1.2, f.p.z, 5, 5, 0.18, 0.5, { tint: GOLD });
      if (f.hp > 0) c.put(f, "judged", 4, "chain");
    },
    // Doom
    shadow(c, { f, gen }) {
      const { x, z } = f.p, all = [f, ...c.near(x, z, 7).filter((o) => o !== f && condition(o) === "cursed")].slice(0, 9), harm = 40 + all.length * 11;
      for (const g of all) {
        c.hit(g, harm, 0.14);
        c.w.cards.burst(FLAME, g.p.x, 1, g.p.z, some(c, 4), 7, 0.7, 0.5, { tint: SOUL, fall: -6 });
        if (g !== f) c.w.arcs.add(chest(f), chest(g), 0.26, 0, 0.18, SOUL);
      }
      if (gen < 1) c.w.shake(0.3);
    },
  },
};
