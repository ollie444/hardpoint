// What comes through the Burning Gate: imps, fiends who throw fire, cultists, tormentors and brutes. And the King's
// own champions, who are only men, but large ones.

import * as THREE from "three";
import { ANKLE, B, ELBOW, HAND, HIP, KNEE, SHOULDER, STAND, keyed, type Pose, type V3 } from "../../pixel3d/skeleton";
import { DRILL, IRON, SIDES, SKIN, STEEL, arms, belt, cloth, face, headScale, kitOf, legs, metal, shape, side, skirt, torso, wide, type Drill, type Figure, type Paint } from "../../pixel3d/soldiers";
import { SMASH, bright } from "./goblins";

const RED = cloth("#d8402c"), RED_DEEP = cloth("#96253a"), WINE = cloth("#a02a55"), HORN = cloth("#f1d9a8"), COAL = cloth("#6a4a78"), COAL_DEEP = cloth("#40294f"), HOT = bright("#ffb02e"), LAVA = bright("#ff6a1c"), ASH = cloth("#b08aa0"), GOLD = metal("#eabb52"), WOOD = cloth("#4a2c28");
const Y = 1.72;

function horned(f: Figure, skin: Paint, deep: Paint, big: number, long: number): (x: number, y: number, z: number) => V3 {
  const k = headScale(f) * big, at = (x: number, y: number, z: number): V3 => [x * k, Y + y * k, z * k + 0.02];
  f.limb([0, 1.5, 0], [0, 1.6, 0.01], 0.06, 0.05, B.chest, skin);
  f.ball(at(0, 0.01, 0), [0.104 * k, 0.108 * k, 0.108 * k], B.head, skin);
  f.limb(at(0, -0.06, 0.05), at(0, -0.14, 0.1), 0.055 * k, 0.016 * k, B.head, deep);
  f.block(at(0, 0.045, 0.092), [0.16 * k, 0.026 * k, 0.04 * k], B.head, deep);
  for (const s of [-1, 1]) {
    f.ball(at(s * 0.044, 0.012, 0.096), [0.024 * k, 0.018 * k, 0.014 * k], B.head, HOT);
    f.limb(at(s * 0.07, 0.08, 0.02), at(s * 0.16, 0.16 * long, 0.0), 0.034 * k, 0.026 * k, B.head, HORN).limb(at(s * 0.16, 0.16 * long, 0), at(s * 0.13, 0.32 * long, 0.07), 0.026 * k, 0.004, B.head, HORN);
    f.limb(at(s * 0.1, 0.02, -0.01), at(s * 0.2, 0.06, -0.06), 0.03 * k, 0.004, B.head, skin);
  }
  return at;
}
const wings = (f: Figure, paint: Paint, inner: Paint, big: number) => {
  for (const s of [-1, 1]) {
    f.limb([s * 0.07, 1.45, -0.1], [s * 0.3 * big, 1.45 + 0.34 * big, -0.26], 0.026, 0.018, B.cape, inner);
    f.sheet((u, v) => { const w = (u + 1) / 2, x = s * (0.06 + w * 0.42 * big); return [x, 1.46 + Math.sin(w * 2.4) * 0.34 * big - v * (0.42 * big * (1 - 0.5 * w) + 0.07 * Math.abs(Math.sin(w * 9))), -0.12 - w * 0.2 - v * 0.04]; }, B.cape, paint, inner, f.near ? 7 : 4, 2);
  }
};

function imp(f: Figure): THREE.BufferGeometry {
  legs(f, RED, RED_DEEP, COAL, 0.066);
  torso(f, RED, 0.96);
  skirt(f, COAL, 0.84, 0.17);
  belt(f, WINE);
  arms(f, RED, RED, RED_DEEP, 0.05);
  horned(f, RED, RED_DEEP, 1.22, 0.9);
  wings(f, WINE, RED_DEEP, 0.95);
  f.limb([0, 1.0, -0.1], [0.05, 0.72, -0.34], 0.034, 0.022, B.skirt, RED_DEEP).limb([0.05, 0.72, -0.34], [0.1, 0.86, -0.52], 0.022, 0.01, B.skirt, RED_DEEP);
  // A little pitchfork.
  f.rod([[0, -0.4, 0], [0, 0.66, 0]], 0.02, B.propR, WOOD).rod([[-0.11, 0.66, 0], [0.11, 0.66, 0]], 0.02, B.propR, IRON);
  for (const x of [-0.11, 0, 0.11]) f.rod([[x, 0.64, 0], [x, 0.9, 0]], 0.017, B.propR, STEEL, true);
  return f.build();
}

/** A fire in each hand. */
function fiend(f: Figure): THREE.BufferGeometry {
  legs(f, COAL, COAL, RED_DEEP, 0.078);
  torso(f, COAL, 1.06);
  skirt(f, RED_DEEP, 0.72, 0.2);
  belt(f, GOLD);
  arms(f, COAL, RED_DEEP, LAVA, 0.064);
  horned(f, COAL, COAL_DEEP, 1.16, 1.35);
  for (const [s, , e] of SIDES) f.limb(side(HAND, s, 0, -0.02), side(HAND, s, 0, 0.22, 0.02), 0.085, 0.012, e, LAVA);
  if (f.near) for (const y of [1.2, 1.32, 1.42]) f.block([0, y, 0.108], [0.13, 0.02, 0.03], B.chest, LAVA);
  else f.block([0, 1.32, 0.11], [0.07, 0.22, 0.04], B.chest, LAVA);
  f.rod([[0, -0.01, 0], [0, 0.01, 0]], 0.01, B.arrow, LAVA);
  return f.build();
}

function robe(f: Figure, paint: Paint, deep: Paint, trim: Paint): void {
  for (const [s, , , , n, foot] of SIDES) {
    f.limb([s * ANKLE[0], 0.24, 0], side(ANKLE, s), 0.05, 0.045, n, COAL_DEEP);
    f.limb(side(ANKLE, s, 0, -0.025, -0.03), side(ANKLE, s, 0, -0.045, 0.15), 0.052, 0.036, foot, COAL_DEEP);
  }
  torso(f, paint, 1.02);
  f.turned([[0.126, 1.12], [0.138, 1.0], [0.18, 0.72], [0.232, 0.36], [0.285, 0.1], [0.265, 0.1]], B.skirt, paint, { flat: 0.9 });
  f.turned([[0.262, 0.2], [0.276, 0.195], [0.294, 0.095], [0.275, 0.095]], B.skirt, trim, { flat: 0.9 });
  f.sheet((u, v) => [u * (0.05 + 0.03 * v), 1.04 - v * 0.84, 0.14 + 0.13 * v], B.skirt, trim, deep, 2, 4);
  belt(f, trim);
  for (const [s, a, e] of SIDES) {
    f.limb(side(SHOULDER, s), side(ELBOW, s), 0.07, 0.06, a, paint);
    f.turned([[0.05, 1.23], [0.066, 1.14], [0.11, 0.98], [0.09, 0.985]], e, paint, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    f.limb(side(ELBOW, s, 0, -0.1), side(HAND, s, 0, 0.03), 0.036, 0.034, e, deep).ball(side(HAND, s), 0.05, e, SKIN);
  }
  f.turned([[0.078, 1.62], [0.135, 1.575], [0.21, 1.505], [0.246, 1.36], [0.226, 1.365]], B.chest, deep, { flat: 0.82 });
}
/** A man who should have known better, with a candle on his head. */
function cultist(f: Figure): THREE.BufferGeometry {
  robe(f, WINE, COAL, GOLD);
  const k = headScale(f) * 1.04;
  f.ball([0, Y, 0], [0.09 * k, 0.11 * k, 0.09 * k], B.head, COAL_DEEP);
  f.turned([[0.0, 0.24], [0.05, 0.2], [0.118, 0.1], [0.134, 0.0], [0.12, -0.14]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, WINE, { from: 0.85, arc: Math.PI * 2 - 1.7 });
  for (const s of [-1, 1]) f.ball([s * 0.038 * k, Y + 0.01, 0.086 * k], 0.02 * k, B.head, HOT);
  f.limb([0, Y + 0.18 * k, 0], [0, Y + 0.31 * k, 0], 0.036, 0.036, B.head, cloth("#f6ecd2")).ball([0, Y + 0.37 * k, 0], [0.034, 0.06, 0.034], B.head, HOT);
  f.rod([[0, -0.86, 0], [0, 0.8, 0]], 0.022, B.propR, WOOD);
  f.turned([[0.13, 0.84], [0.15, 0.86], [0.13, 0.88]], B.propR, GOLD, { at: [0, 0, 0] });
  f.add(new THREE.OctahedronGeometry(0.09), B.propR, HOT, [0, 0.98, 0], undefined, [1, 1.5, 1]);
  return f.build();
}

/** Tall and patient. It draws circles under people. */
function tormentor(f: Figure): THREE.BufferGeometry {
  robe(f, COAL, COAL_DEEP, LAVA);
  const at = horned(f, ASH, COAL, 1.1, 1.7), k = headScale(f) * 1.1;
  f.turned([[0.102, 0.05], [0.118, 0.055], [0.124, 0.1], [0.108, 0.1]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, GOLD);
  for (const s of [-1, 1]) f.limb(at(s * 0.03, 0.12, -0.05), at(s * 0.08, 0.42, -0.14), 0.028 * k, 0.004, B.head, HORN);
  for (const s of [-1, 1]) f.limb([s * 0.2, 1.52, 0], [s * 0.34, 1.76, -0.06], 0.07, 0.006, B.chest, COAL);
  wings(f, RED_DEEP, COAL_DEEP, 1.2);
  f.rod([[0, -0.86, 0], [0, 0.9, 0]], 0.024, B.propR, COAL_DEEP);
  const ring = 0.17;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, b = ((i + 1) / 8) * 6.283; f.limb([Math.sin(a) * ring, 1.06 + Math.cos(a) * ring, 0], [Math.sin(b) * ring, 1.06 + Math.cos(b) * ring, 0], 0.024, 0.024, B.propR, LAVA); }
  return f.build();
}

/** Black rock over a furnace. It lowers its head and runs. */
function brute(f: Figure): THREE.BufferGeometry {
  const ROCK = cloth("#7a5468"), k = headScale(f) * 0.9, at = (x: number, y: number, z: number): V3 => [x * k, 1.64 + y * k, z * k + 0.14];
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb(side(HIP, s, 0.02), side(KNEE, s, 0.03), 0.125, 0.1, t, ROCK).limb(side(KNEE, s, 0.03), side(ANKLE, s, 0.02, 0.02), 0.095, 0.08, n, COAL);
    f.ball(side(KNEE, s, 0.03, 0, 0.05), 0.05, n, LAVA);
    f.block(side(ANKLE, s, 0.03, -0.03, 0.05), [0.17, 0.12, 0.28], foot, COAL_DEEP, undefined, 0.3);
    f.limb(side(SHOULDER, s, 0.07), side(ELBOW, s, 0.07), 0.12, 0.1, a, ROCK).limb(side(ELBOW, s, 0.05), side(HAND, s, 0.02, 0.04), 0.115, 0.1, e, COAL);
    f.ball(side(ELBOW, s, 0.06, 0, -0.06), 0.055, e, LAVA);
    f.ball(side(HAND, s, 0.02), [0.1, 0.1, 0.1], e, ROCK);
    f.ball([s * 0.28, 1.52, -0.02], [0.17, 0.13, 0.18], B.chest, ROCK, [0, 0, s * -0.3]);
    f.limb([s * 0.3, 1.6, -0.03], [s * 0.4, 1.8, -0.08], 0.05, 0.005, B.chest, HORN);
  }
  f.ball([0, 1.22, 0], [0.22, 0.22, 0.18], B.chest, COAL).ball([0, 1.44, -0.02], [0.28, 0.18, 0.2], B.chest, ROCK);
  f.block([0, 1.3, 0.16], [0.07, 0.26, 0.05], B.chest, LAVA, undefined, 0.3).block([0, 1.38, 0.17], [0.24, 0.05, 0.04], B.chest, LAVA, undefined, 0.3);
  f.turned([[0.2, 1.06], [0.22, 1.0], [0.235, 0.82], [0.21, 0.82]], B.skirt, COAL_DEEP, { flat: 0.9 });
  f.ball(at(0, 0, 0), [0.115 * k, 0.105 * k, 0.13 * k], B.head, ROCK).ball(at(0, -0.06, 0.07), [0.08 * k, 0.05 * k, 0.08 * k], B.head, COAL);
  for (const s of [-1, 1]) {
    f.ball(at(s * 0.05, 0.01, 0.115), 0.022 * k, B.head, HOT);
    // A bull's horns, out and forwards.
    f.limb(at(s * 0.09, 0.05, 0), at(s * 0.26, 0.07, 0.03), 0.05 * k, 0.042 * k, B.head, HORN).limb(at(s * 0.26, 0.07, 0.03), at(s * 0.29, 0.16, 0.24), 0.042 * k, 0.004, B.head, HORN);
  }
  return f.build();
}

/** The King's champion: more steel than man, and a halberd. */
function champion(f: Figure): THREE.BufferGeometry {
  const BLUE = cloth("#2f4fa8"), BLUE_DEEP = cloth("#1f3478"), CREAM = cloth("#f3e6c6"), k = headScale(f) * 0.9;
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb(side(HIP, s), side(KNEE, s, 0.02), 0.105, 0.085, t, IRON).limb(side(KNEE, s, 0.02), side(ANKLE, s, 0.02, 0.02), 0.086, 0.066, n, STEEL);
    f.ball(side(KNEE, s, 0.02, 0, 0.04), [0.078, 0.078, 0.06], n, GOLD);
    f.limb(side(ANKLE, s, 0.02, -0.02, -0.04), side(ANKLE, s, 0.02, -0.04, 0.16), 0.064, 0.05, foot, IRON);
    f.limb(side(SHOULDER, s, 0.02), side(ELBOW, s, 0.02), 0.08, 0.064, a, IRON).limb(side(ELBOW, s, 0.01), side(HAND, s, 0, 0.05), 0.072, 0.058, e, STEEL);
    f.ball(side(HAND, s), 0.06, e, IRON);
    f.ball([s * 0.25, 1.53, -0.01], [0.14, 0.1, 0.15], B.chest, STEEL, [0, 0, s * -0.4]).ball([s * 0.27, 1.47, -0.01], [0.12, 0.05, 0.13], B.chest, GOLD, [0, 0, s * -0.5]);
  }
  torso(f, STEEL, 1.24);
  skirt(f, BLUE, 0.6, 0.27);
  f.turned([[0.262, 0.64], [0.276, 0.63], [0.284, 0.59], [0.266, 0.59]], B.skirt, GOLD, { flat: 0.84 });
  belt(f, GOLD);
  f.plate(shape([[-0.075, 0.13], [0.075, 0.13], [0.085, -0.22], [0, -0.3], [-0.085, -0.22]]), 0.03, B.chest, BLUE, [0, 1.33, 0.15], [-0.08, 0, 0]);
  if (!f.near) face(f);
  f.turned([[0.0, 0.18], [0.06, 0.168], [0.108, 0.13], [0.13, 0.07], [0.134, 0.0], [0.126, -0.07], [0.106, -0.14], [0.07, -0.145]].map(([r, y]) => [r * k * 1.05, Y + y * k * 1.05] as [number, number]), B.head, STEEL, { flat: 1.08 });
  f.block([0, Y + 0.012 * k, 0.125 * k], [0.16 * k, 0.034 * k, 0.05 * k], B.head, COAL_DEEP);
  for (const s of [-1, 1]) f.limb([s * 0.12 * k, Y + 0.06 * k, 0], [s * 0.24 * k, Y + 0.28 * k, -0.1 * k], 0.05 * k, 0.014 * k, B.head, GOLD);
  f.limb([0, Y + 0.17 * k, 0], [0, Y + 0.34 * k, -0.12 * k], 0.04 * k, 0.055 * k, B.head, BLUE).limb([0, Y + 0.34 * k, -0.12 * k], [0, Y + 0.2 * k, -0.32 * k], 0.055 * k, 0.02 * k, B.head, BLUE);
  const fall = (u: number, v: number): V3 => [u * (0.17 + 0.12 * v), 1.56 * (1 - v) + 0.3 * v, -0.13 - 0.07 * Math.min(1, v * 5) - 0.1 * v + 0.02 * v * Math.cos(u * 9)];
  f.sheet(fall, (v) => (v < 0.5 ? B.cape : B.capeLow), BLUE, BLUE_DEEP, f.near ? 9 : 4, 5);
  f.sheet((u, v) => { const p = fall(u, 0.9 + v * 0.1); return [p[0], p[1], p[2] - 0.01]; }, B.capeLow, CREAM, BLUE_DEEP, f.near ? 9 : 4, 1);
  f.rod([[0, -0.7, 0], [0, 1.2, 0]], 0.026, B.propR, WOOD).rod([[0, 1.16, 0], [0, 1.6, 0]], [0.036, 0.016], B.propR, STEEL, true);
  f.plate(shape([[0.02, 0.84], [0.3, 0.76], [0.36, 0.98], [0.3, 1.2], [0.02, 1.1]]), 0.03, B.propR, STEEL);
  f.plate(shape([[-0.02, 0.92], [-0.22, 0.98], [-0.02, 1.04]]), 0.03, B.propR, STEEL);
  return f.build();
}

/** Fists in front and shoulder down. */
const GORE: Drill = {
  parade: { ...STAND, ...wide, hip: [0, 0.9, 0], chest: [14, 0, 0], head: [-10, 0, 0], handR: [-0.42, 0.9, 0.2], handL: [0.42, 0.9, 0.2] },
  guard: { ...STAND, footR: [-0.24, 0.09, -0.16], footL: [0.22, 0.09, 0.2], hip: [0, 0.84, 0], chest: [20, 0, 0], head: [-14, 0, 0], handR: [-0.42, 0.98, 0.3], handL: [0.42, 0.98, 0.3] },
  run: { chest: [26, 0, 0], head: [-10, 0, 0], handR: [-0.4, 0.96, 0.26], handL: [0.4, 0.96, 0.26] },
  attack: (g) => keyed(g, [
    [0, {}],
    [0.3, { hip: [0, 0.8, -0.22], chest: [-12, 0, 0], head: [0, 0, 0], handR: [-0.52, 1.5, -0.1], handL: [0.52, 1.5, -0.1] }],
    [0.52, { hip: [0, 0.78, -0.26], chest: [40, 0, 0], head: [-6, 0, 0], handR: [-0.4, 0.8, 0.1], handL: [0.4, 0.8, 0.1] }],
    [0.62, { hip: [0, 0.8, 0.26], chest: [54, 0, 0], head: [-2, 0, 0], handR: [-0.44, 0.9, -0.3], handL: [0.44, 0.9, -0.3], footL: [0.2, 0.09, 0.46] }, true],
    [0.84, {}],
    [1, g],
  ]),
};
const HURL: Drill = {
  parade: { ...STAND, ...wide, handR: [-0.34, 1.1, 0.22], handL: [0.34, 1.1, 0.22] },
  guard: { ...STAND, ...wide, hip: [0, 0.92, 0], chest: [8, -8, 0], head: [-6, 10, 0], handR: [-0.34, 1.2, 0.26], handL: [0.34, 1.2, 0.26] },
  run: { handR: [-0.36, 1.16, 0.16], handL: [0.36, 1.16, 0.16] },
  attack: (g) => keyed(g, [
    [0, {}],
    [0.44, { chest: [-18, -34, 0], handR: [-0.4, 1.86, -0.3], handL: [0.24, 1.4, 0.5], hip: [0, 0.92, -0.1] }],
    [0.62, { chest: [-20, -36, 0] }],
    [0.72, { chest: [22, 30, 0], handR: [0.06, 1.4, 0.6], handL: [0.3, 1.0, 0], hip: [0, 0.88, 0.12] }, true],
    [1, g],
  ]),
};
const crouch = (d: Drill): Drill => { const g: Pose = { ...d.guard, hip: [0, 0.84, 0], chest: [18, -6, 0], head: [-14, 10, 0] }; return { ...d, guard: g, attack: () => d.attack(g) }; };

export const demons = {
  imp: () => kitOf(imp, crouch(DRILL.sword)),
  fiend: () => kitOf(fiend, HURL),
  cultist: () => kitOf(cultist, DRILL.mage),
  tormentor: () => kitOf(tormentor, DRILL.mage),
  brute: () => kitOf(brute, GORE),
  champion: () => kitOf(champion, SMASH),
};
