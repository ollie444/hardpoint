// What the heroes carry. Each hangs on the hand that holds it, its shaft along y.

import * as THREE from "three";
import { CylinderGeometry, IcosahedronGeometry, OctahedronGeometry } from "three";
import { hex } from "../pixel3d/models";
import { B, type V3 } from "../pixel3d/skeleton";
import { STEEL, cloth, metal, shape, type Figure, type Paint } from "../pixel3d/soldiers";
import type { SpellId } from "./spells";

const GOLD = cloth("#eabb52"), HAFT = cloth("#5a3a28"), PALE = cloth("#f1ead6"), EDGE = metal("#eaf2fa"), IRON = metal("#8d97a8"), WRAP = cloth("#23263a"), CRIMSON = cloth("#b8322c"), BONE = cloth("#e6dcc4"), STONE = cloth("#9a97a0"), SLATE = cloth("#6b6876");
const bright = (h: string): Paint => ({ col: hex(h), mat: 3 });

/** A long curved sword, held by either hand. */
function sword(f: Figure, bone: number, long: number): void {
  f.rod([[0, -0.1, 0], [0, 0.22, 0]], 0.021, bone, WRAP).turned([[0.02, 0.215], [0.062, 0.222], [0.062, 0.238], [0.02, 0.245]], bone, GOLD);
  const back: [number, number][] = [], edge: [number, number][] = [];
  for (let i = 0; i <= 6; i++) { const k = i / 6, bow = 0.09 * k * k; back.push([bow - 0.02, 0.24 + k * long]); edge.push([bow + 0.03 * (1 - k * 0.35), 0.24 + k * (long - 0.05)]); }
  f.plate(shape([...back, ...edge.reverse()]), 0.022, bone, EDGE);
}
/** A bow along y with its belly to -z, and a string whose middle follows the drawing hand. */
function bow(f: Figure, k: number, wood: Paint, tips: Paint): void {
  const limb: V3[] = [[0, 0.07, 0.012], [0, 0.26, -0.01], [0, 0.45, -0.085], [0, 0.57, -0.16], [0, 0.66, -0.13]];
  for (const s of [1, -1]) {
    const p = limb.map(([x, y, z]) => [x, y * s * k, z] as V3);
    f.rod(p, 0.023, B.propL, wood);
    f.ball(p[4], 0.03, B.propL, tips);
    if (!f.shadow) f.rod([p[3], [0, 0, 0]], 0.006, [B.propL, B.nock], PALE, false, [[-1, 0, 0], [0, -s, 0]]);
  }
  f.rod([[0, -0.085, 0.012], [0, 0.085, 0.012]], 0.03, B.propL, CRIMSON);
  f.rod([[0, -0.02, 0], [0, 0.66, 0]], 0.012, B.arrow, HAFT).rod([[0, 0.66, 0], [0, 0.78, 0]], 0.028, B.arrow, STEEL, true).block([0, 0.07, 0], [0.05, 0.12, 0.014], B.arrow, CRIMSON);
}
function quiver(f: Figure): void {
  f.limb([0.1, 1.06, -0.21], [-0.17, 1.44, -0.245], 0.058, 0.072, B.chest, cloth("#6e4630"));
  for (const [i, p] of ([[-0.28, 1.58, -0.235], [-0.225, 1.62, -0.27], [-0.215, 1.59, -0.21]] as V3[]).entries()) f.rod([[-0.17, 1.44, -0.245], p], 0.01, B.chest, HAFT).block(p, [0.06, 0.11, 0.06], B.chest, i % 2 ? CRIMSON : PALE, [0, 0, 0.6]);
}
const spear = (f: Figure, shaft: Paint, tip: Paint, low = -0.8, high = 0.9): Figure => f.rod([[0, low, 0], [0, high, 0]], 0.022, B.propR, shaft).turned([[0.022, high - 0.12], [0.042, high - 0.1], [0.042, high], [0.02, high + 0.02]], B.propR, GOLD).plate(shape([[0, high + 0.36], [0.07, high + 0.12], [0.03, high], [-0.03, high], [-0.07, high + 0.12]]), 0.035, B.propR, tip);
/** One of the two blades of a great axe, out to a side. */
const blade = (f: Figure, s: number, y: number, k: number): void => {
  f.plate(shape([[s * 0.02, y - 0.1 * k], [s * 0.2 * k, y - 0.22 * k], [s * 0.34 * k, y - 0.28 * k], [s * 0.4 * k, y - 0.02 * k], [s * 0.34 * k, y + 0.26 * k], [s * 0.2 * k, y + 0.18 * k], [s * 0.02, y + 0.1 * k]]), 0.035, B.propR, STEEL);
  f.plate(shape([[s * 0.3 * k, y - 0.27 * k], [s * 0.355 * k, y - 0.3 * k], [s * 0.425 * k, y - 0.02 * k], [s * 0.355 * k, y + 0.28 * k], [s * 0.3 * k, y + 0.25 * k], [s * 0.36 * k, y - 0.02 * k]]), 0.045, B.propR, EDGE);
};
const star = (f: Figure, bone: number, r: number, at: V3 = [0, 0.03, 0.05]): Figure => { const p: [number, number][] = []; for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, d = i % 2 ? r * 0.36 : r; p.push([Math.sin(a) * d, Math.cos(a) * d]); } return f.plate(shape(p), 0.022, bone, EDGE, at); };

export const CARRIED: Partial<Record<SpellId, (f: Figure, k: number) => void>> = {
  "arm.katana": (f) => { sword(f, B.propR, 1.02); f.rod([[0.17, 1.12, 0.1], [0.24, 0.86, -0.42]], 0.03, B.pelvis, WRAP); },
  "arm.iai": (f) => { sword(f, B.propR, 1.24); f.rod([[0.17, 1.12, 0.14], [0.26, 0.8, -0.56]], 0.034, B.pelvis, CRIMSON); },
  "arm.twin": (f) => { sword(f, B.propR, 0.86); sword(f, B.propL, 0.86); f.rod([[0.17, 1.12, 0.1], [0.24, 0.86, -0.38]], 0.028, B.pelvis, WRAP).rod([[-0.17, 1.12, 0.1], [-0.24, 0.86, -0.38]], 0.028, B.pelvis, WRAP); },
  "arm.longbow": (f) => { bow(f, 1.3, cloth("#8a5a34"), GOLD); quiver(f); },
  "arm.volley": (f) => { bow(f, 0.95, cloth("#3f6b4a"), PALE); quiver(f); f.limb([-0.1, 1.06, -0.21], [0.17, 1.44, -0.245], 0.05, 0.06, B.chest, cloth("#4e3324")); },
  "arm.spear": (f) => { spear(f, HAFT, EDGE); quiver(f); },
  "arm.shuriken": (f) => { star(f, B.propR, 0.15); star(f, B.propL, 0.15); for (let i = 0; i < 4; i++) star(f, B.chest, 0.05, [-0.1 + i * 0.066, 1.42 - i * 0.075, 0.135]); },
  "arm.kunai": (f) => { for (const b of [B.propR, B.propL]) for (const a of [-0.5, 0, 0.5]) f.plate(shape([[0, 0.34], [0.034, 0.12], [0.012, 0.05], [-0.012, 0.05], [-0.034, 0.12]]), 0.02, b, EDGE, [0, 0, 0.02], [0, 0, a]); },
  "arm.sickle": (f) => {
    f.rod([[0, -0.2, 0], [0, 0.62, 0]], 0.024, B.propR, HAFT);
    f.plate(shape([[0.02, 0.56], [0.2, 0.62], [0.42, 0.52], [0.5, 0.32], [0.38, 0.44], [0.2, 0.5], [0.02, 0.44]]), 0.03, B.propR, EDGE);
    for (let i = 0; i < 9; i++) f.ball([0.02 * Math.sin(i), -0.24 - i * 0.055, 0.05 * Math.sin(i * 0.8)], 0.022, B.propR, IRON);
    f.add(new IcosahedronGeometry(0.075, 0), B.propR, IRON, [0, -0.8, 0]);
  },
  "arm.salt": (f) => { f.ball([0.24, 1.02, 0.1], [0.1, 0.12, 0.09], B.pelvis, cloth("#d9c49a")).ball([0.24, 1.12, 0.1], [0.055, 0.03, 0.05], B.pelvis, CRIMSON); for (const e of [B.propR, B.propL]) f.ball([0, 0.04, 0.03], 0.055, e, PALE); },
  "arm.cleave": (f) => { f.rod([[0, -0.46, 0], [0, 0.94, 0]], 0.026, B.propR, HAFT).rod([[0, 0.9, 0], [0, 1.1, 0]], [0.04, 0.012], B.propR, STEEL, true); for (const s of [-1, 1]) blade(f, s, 0.72, 1); f.turned([[0.045, 0.6], [0.055, 0.62], [0.055, 0.84], [0.045, 0.86]], B.propR, GOLD); },
  "arm.axe": (f) => { f.rod([[0, -0.22, 0], [0, 0.6, 0]], 0.026, B.propR, HAFT); blade(f, 1, 0.46, 0.85); f.ball([-0.05, 0.46, 0], [0.06, 0.05, 0.04], B.propR, STEEL); },
  "arm.maul": (f) => {
    f.rod([[0, -0.46, 0], [0, 0.86, 0]], 0.03, B.propR, HAFT).block([0, 0.9, 0], [0.3, 0.3, 0.62], B.propR, IRON, undefined, 0.12);
    for (const s of [-1, 1]) f.block([0, 0.9, s * 0.28], [0.34, 0.34, 0.08], B.propR, GOLD, undefined, 0.2);
  },
  "arm.fists": (f, k) => { for (const e of [B.propR, B.propL]) f.add(new IcosahedronGeometry(0.15 * k, 1), e, STONE, [0, 0.02, 0.02]).add(new CylinderGeometry(0.13 * k, 0.11 * k, 0.1, 7), e, SLATE, [0, -0.12, 0]); },
  "arm.bolts": (f) => { for (const e of [B.propR, B.propL]) f.add(new OctahedronGeometry(0.11), e, bright("#ff6a14"), [0, 0.1, 0.02], undefined, [1, 1.6, 1]).add(new OctahedronGeometry(0.06), e, bright("#ffe07a"), [0, 0.12, 0.06], undefined, [1, 1.7, 1]); },
  "arm.trident": (f) => {
    f.rod([[0, -0.85, 0], [0, 0.8, 0]], 0.022, B.propR, cloth("#d5e6ea")).turned([[0.022, 0.7], [0.05, 0.72], [0.05, 0.82], [0.022, 0.84]], B.propR, GOLD);
    f.rod([[-0.17, 0.98, 0], [-0.15, 0.86, 0], [0, 0.82, 0], [0.15, 0.86, 0], [0.17, 0.98, 0]], 0.02, B.propR, EDGE);
    for (const x of [-0.17, 0, 0.17]) f.rod([[x, x ? 0.96 : 0.82, 0], [x * 0.95, x ? 1.22 : 1.34, 0]], 0.028, B.propR, EDGE, true);
  },
  "arm.discs": (f) => { for (const e of [B.propR, B.propL]) f.add(new THREE.TorusGeometry(0.16, 0.034, 5, 12), e, bright("#ffe24a"), [0, 0.1, 0.05]).block([0, 0.1, 0.05], [0.28, 0.04, 0.02], e, cloth("#333a78")); },
  "arm.fan": (f) => {
    const leaf: [number, number][] = [[-0.03, 0.08]];
    for (let i = 0; i <= 8; i++) { const a = -1.15 + (i / 8) * 2.3; leaf.push([Math.sin(a) * 0.62, 0.08 + Math.cos(a) * 0.62]); }
    f.plate(shape([...leaf, [0.03, 0.08]]), 0.02, B.propR, cloth("#f6f8fd"));
    for (let i = 0; i < 5; i++) { const a = -1.05 + i * 0.525; f.rod([[0, 0, 0.018], [Math.sin(a) * 0.66, 0.08 + Math.cos(a) * 0.64, 0.018]], 0.013, B.propR, cloth("#ff7c5c")); }
    f.ball([0, 0.36, 0.02], [0.13, 0.13, 0.012], B.propR, cloth("#4b7fc4"));
  },
  "arm.star": (f) => {
    f.rod([[0, -0.42, 0], [0, 0.72, 0]], 0.028, B.propR, PALE).turned([[0.03, 0.56], [0.055, 0.6], [0.055, 0.68], [0.03, 0.7]], B.propR, GOLD);
    f.ball([0, 0.9, 0], 0.17, B.propR, bright("#ffe26a"));
    for (let i = 0; i < 10; i++) { const y = 1 - (i / 9) * 2, r = Math.sqrt(1 - y * y), a = i * 2.4, d: V3 = [Math.cos(a) * r, y, Math.sin(a) * r]; f.limb([d[0] * 0.14, 0.9 + d[1] * 0.14, d[2] * 0.14], [d[0] * 0.3, 0.9 + d[1] * 0.3, d[2] * 0.3], 0.045, 0.006, B.propR, GOLD); }
  },
  "arm.scythe": (f) => {
    f.rod([[0, -0.62, 0], [0.03, 0.2, 0], [0, 1.02, 0]], 0.024, B.propR, cloth("#54433a"));
    f.plate(shape([[-0.04, 1.06], [0.28, 1.12], [0.62, 1.0], [0.86, 0.72], [0.62, 0.86], [0.3, 0.94], [-0.02, 0.9]]), 0.032, B.propR, EDGE).ball([0, 1.0, 0], [0.06, 0.07, 0.06], B.propR, BONE);
  },
  // A sunrise on a staff.
  "light.held": (f) => {
    f.rod([[0, -0.9, 0], [0, 0.72, 0]], 0.022, B.propR, cloth("#f3e3b8")).add(new OctahedronGeometry(0.1), B.propR, bright("#ffe26a"), [0, 0.9, 0]);
    for (let i = 0; i < 8; i++) { const a = i * 0.785; f.limb([Math.sin(a) * 0.13, 0.9 + Math.cos(a) * 0.13, 0], [Math.sin(a) * 0.23, 0.9 + Math.cos(a) * 0.23, 0], 0.026, 0.005, B.propR, GOLD); }
  },
  // A crook, and a lantern hanging in it that is not lit by oil.
  "shadow.held": (f) => {
    f.rod([[0, -0.9, 0], [0, 0.62, 0], [0.05, 0.84, 0.05], [0.12, 0.94, 0.16], [0.13, 0.9, 0.28]], 0.021, B.propR, cloth("#54433a")).limb([0.13, 0.9, 0.28], [0.13, 0.8, 0.28], 0.008, 0.008, B.propR, BONE);
    f.add(new OctahedronGeometry(0.085), B.propR, bright("#c58bff"), [0.13, 0.68, 0.28], undefined, [1, 1.25, 1]).add(new CylinderGeometry(0.035, 0.085, 0.06, 6), B.propR, BONE, [0.13, 0.8, 0.28]).add(new CylinderGeometry(0.07, 0.04, 0.05, 6), B.propR, BONE, [0.13, 0.56, 0.28]);
  },
};
