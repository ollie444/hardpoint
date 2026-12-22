// The Warchief, the Lich and the Demon Prince: figures on the soldiers' skeleton, four or five times the size, each with
// a handful of moves that are marked on the ground before they land.

import * as THREE from "three";
import { Instances, hex, rng, type RGB } from "../pixel3d/models";
import { ANKLE, B, ELBOW, HAND, HIP, KNEE, SHOULDER, STAND, STRIDE, bake, blend, keyed, running, type Clip, type Pose, type V3 } from "../pixel3d/skeleton";
import { CUTS, FALLEN, Figure, GOLD, IRON, SIDES, STEEL, breathe, cloth, headScale, metal, shape, side, skirt, torso, type SoldierKit } from "../pixel3d/soldiers";
import { Boss, type BossId, type Lair, type Moved } from "./boss";
import { bright } from "./foes/goblins";
import type { KindId } from "./foes/kinds";
import { FLAME, ORB, SPARK, VAPOUR } from "./gl";
import type { Target } from "./horde";

const Y = 1.72;
type Move = "idle" | "walk" | "smash" | "sweep" | "back" | "cast" | "throw" | "roar" | "leap" | "spin" | "rush" | "reel" | "fallen";

// ---- bodies ----

function warchief(f: Figure): THREE.BufferGeometry {
  const HIDE = cloth("#7f9a3c"), DEEP = cloth("#566b29"), RED = cloth("#b3271f"), RED_DEEP = cloth("#741818"), FUR = cloth("#6a4b36"), FUR2 = cloth("#8a6647"), BONE = cloth("#f0e4c4"), INK = cloth("#231a24"), PAINT = cloth("#e9e0cf"), k = headScale(f) * 0.94, at = (x: number, y: number, z: number): V3 => [x * k, 1.7 + y * k, z * k + 0.09];
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb([s * 0.1, 1.0, 0], side(KNEE, s, 0.02), 0.13, 0.105, t, RED_DEEP).limb(side(KNEE, s, 0.02), side(ANKLE, s, 0.02, 0.02), 0.105, 0.09, n, HIDE);
    for (const y of [0.42, 0.3, 0.18]) f.turned([[0.1, y - 0.03], [0.112, y], [0.1, y + 0.03]], n, FUR, { at: [s * 0.11, 0, 0] });
    f.limb(side(ANKLE, s, 0.02, -0.02, -0.04), side(ANKLE, s, 0.03, -0.03, 0.18), 0.09, 0.075, foot, DEEP);
    for (const x of [-0.05, 0, 0.05]) f.limb([s * 0.12 + x, 0.05, 0.2], [s * 0.12 + x, 0.03, 0.27], 0.026, 0.005, foot, BONE);
    f.limb(side(SHOULDER, s, 0.05), side(ELBOW, s, 0.04), 0.12, 0.095, a, HIDE).limb(side(ELBOW, s, 0.03), side(HAND, s, 0, 0.05), 0.105, 0.085, e, HIDE);
    f.turned([[0.095, 1.15], [0.12, 1.13], [0.112, 0.98], [0.09, 0.97]], e, IRON, { at: [s * (ELBOW[0] + 0.01), 0, ELBOW[2]] });
    for (let i = 0; i < 4; i++) { const b = i * 1.57; f.limb([s * 0.215 + Math.sin(b) * 0.1, 1.06, Math.cos(b) * 0.1], [s * 0.215 + Math.sin(b) * 0.19, 1.08, Math.cos(b) * 0.19], 0.03, 0.003, e, STEEL); }
    f.ball(side(HAND, s), [0.085, 0.09, 0.09], e, DEEP);
    // Shoulders: skulls bound on with iron.
    f.ball([s * 0.28, 1.56, -0.01], [0.16, 0.12, 0.17], B.chest, s < 0 ? IRON : FUR, [0, 0, s * -0.35]).ball([s * 0.31, 1.64, 0.06], [0.085, 0.085, 0.09], B.chest, BONE);
    for (const x of [-0.03, 0.035]) f.ball([s * 0.31 + x, 1.645, 0.143], [0.021, 0.023, 0.015], B.chest, INK);
    f.limb([s * 0.36, 1.62, -0.04], [s * 0.5, 1.84, -0.06], 0.045, 0.004, B.chest, BONE);
  }
  f.ball([0, 1.17, 0.06], [0.27, 0.24, 0.25], B.chest, HIDE).ball([0, 1.42, -0.01], [0.3, 0.2, 0.21], B.chest, HIDE);
  f.limb([-0.22, 1.5, 0.16], [0.2, 1.05, 0.26], 0.032, 0.032, B.chest, FUR);
  for (const [x, y, z] of [[0.1, 1.38, 0.2], [0.13, 1.3, 0.24], [0.09, 1.2, 0.3]] as V3[]) f.block([x, y, z], [0.13, 0.022, 0.02], B.chest, PAINT, [0, 0, 0.5]);
  f.turned([[0.21, 1.07], [0.25, 1.0], [0.27, 0.72], [0.24, 0.72]], B.skirt, FUR, { flat: 0.92 });
  f.sheet((u, v) => [u * 0.11, 1.02 - v * 0.5, 0.25 + 0.05 * v], B.skirt, RED, RED_DEEP, 3, 4);
  f.turned([[0.235, 1.02], [0.265, 1.03], [0.265, 1.1], [0.235, 1.11]], B.pelvis, GOLD, { flat: 0.92 });
  f.ball([0, 1.065, 0.25], [0.095, 0.095, 0.05], B.pelvis, BONE);
  for (const x of [-0.035, 0.035]) f.ball([x, 1.075, 0.295], [0.02, 0.022, 0.012], B.pelvis, INK);
  f.ball(at(0, 0, 0), [0.12 * k, 0.115 * k, 0.12 * k], B.head, HIDE).ball(at(0, -0.075, 0.045), [0.13 * k, 0.07 * k, 0.11 * k], B.head, HIDE).ball(at(0, 0, 0.13), [0.036 * k, 0.034 * k, 0.03 * k], B.head, DEEP);
  f.block(at(0, 0.047, 0.108), [0.19 * k, 0.034 * k, 0.05 * k], B.head, DEEP).block(at(0, -0.07, 0.15), [0.13 * k, 0.018 * k, 0.02 * k], B.head, INK);
  for (const s of [-1, 1]) {
    f.limb(at(s * 0.07, -0.08, 0.14), at(s * 0.095, 0.04, 0.17), 0.028 * k, 0.004, B.head, BONE).ball(at(s * 0.048, 0.02, 0.122), 0.018 * k, B.head, bright("#ffdf4a"));
    f.limb(at(s * 0.1, 0.02, 0), at(s * 0.24, 0.08, -0.04), 0.045 * k, 0.008 * k, B.head, HIDE);
    f.limb(at(s * 0.09, 0.1, 0), at(s * 0.23, 0.17, 0), 0.05 * k, 0.042 * k, B.head, BONE).limb(at(s * 0.23, 0.17, 0), at(s * 0.21, 0.36, 0.05), 0.042 * k, 0.004, B.head, BONE);
  }
  // The crown: the jaw of something bigger.
  f.turned([[0.112, 0.075], [0.132, 0.08], [0.132, 0.12], [0.112, 0.125]].map(([r, y]) => [r * k, 1.7 + y * k] as [number, number]), B.head, GOLD, { at: [0, 0, 0.09] });
  for (let i = 0; i < 8; i++) { const a = i * 0.785; f.limb(at(Math.sin(a) * 0.122, 0.11, Math.cos(a) * 0.122), at(Math.sin(a) * 0.14, 0.2, Math.cos(a) * 0.14), 0.024 * k, 0.003, B.head, i % 2 ? GOLD : BONE); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; f.ball([Math.sin(a) * 0.25, 1.55 + 0.02 * Math.cos(a * 3), Math.cos(a) * 0.17 - 0.03], [0.09, 0.075, 0.085], B.chest, i % 2 ? FUR : FUR2); }
  const fall = (u: number, v: number): V3 => [u * (0.26 + 0.1 * v), 1.58 * (1 - v) + (0.3 + 0.07 * Math.abs(Math.sin(u * 8))) * v, -0.17 - 0.09 * Math.min(1, v * 5) - 0.08 * v];
  f.sheet(fall, (v) => (v < 0.5 ? B.cape : B.capeLow), RED, RED_DEEP, 9, 7);
  // A banner on his back, so that everybody knows.
  f.rod([[0.12, 1.2, -0.24], [0.2, 2.7, -0.3]], 0.026, B.chest, cloth("#5a3a28"));
  f.sheet((u, v) => [0.2 + (u + 1) * 0.27, 2.62 - v * (0.72 + 0.1 * Math.abs(Math.sin(u * 6))), -0.3 + 0.05 * Math.sin(v * 5 + u * 2)], B.chest, RED, RED_DEEP, 6, 5);
  f.ball([0.46, 2.32, -0.25], [0.13, 0.14, 0.03], B.chest, BONE).ball([0.41, 2.34, -0.225], [0.03, 0.035, 0.015], B.chest, INK).ball([0.51, 2.34, -0.225], [0.03, 0.035, 0.015], B.chest, INK);
  // A cleaver made from half a gate.
  f.rod([[0, -0.36, 0], [0, 0.34, 0]], 0.042, B.propR, cloth("#5a3a28"));
  f.plate(shape([[-0.09, 0.3], [0.2, 0.26], [0.29, 0.52], [0.31, 1.18], [0.12, 1.32], [-0.09, 1.2]]), 0.05, B.propR, IRON).plate(shape([[0.24, 0.32], [0.31, 0.52], [0.34, 1.2], [0.28, 1.2], [0.25, 0.54]]), 0.06, B.propR, metal("#e9f0f8"));
  for (const y of [0.45, 0.75, 1.05]) f.ball([0.0, y, 0.035], [0.04, 0.04, 0.02], B.propR, GOLD);
  return f.build();
}

function lich(f: Figure): THREE.BufferGeometry {
  const BONE = cloth("#efe8d2"), BONE2 = cloth("#c2b595"), INK = cloth("#1d1628"), ROBE = cloth("#43306b"), ROBE2 = cloth("#281b45"), TEAL = cloth("#2f9d92"), COLD = bright("#66ffe2"), GILT = metal("#d8b65a"), k = headScale(f) * 1.05, at = (x: number, y: number, z: number): V3 => [x * k, Y + y * k, z * k + 0.02];
  // Robes that end in tatters a long way above the ground.
  f.turned([[0.12, 1.14], [0.14, 1.0], [0.2, 0.7], [0.27, 0.36], [0.25, 0.36]], B.skirt, ROBE, { flat: 0.9 });
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; f.sheet((u, v) => { const b = a + u * 0.34 * (1 - 0.8 * v), r = 0.265 + 0.05 * v; return [Math.sin(b) * r, 0.4 - v * (0.3 + 0.18 * (i % 3)), Math.cos(b) * r * 0.9]; }, B.skirt, i % 2 ? ROBE : ROBE2, ROBE2, 2, 3); }
  f.sheet((u, v) => [u * (0.06 + 0.04 * v), 1.08 - v * 0.86, 0.15 + 0.13 * v], B.skirt, TEAL, ROBE2, 2, 5);
  torso(f, cloth("#2b2140"), 1.02);
  for (let i = 0; i < 4; i++) { const y = 1.2 + i * 0.075; f.turned([[0.128, y - 0.014], [0.146, y], [0.128, y + 0.016]], B.chest, BONE, { flat: 0.78 }); }
  f.ball([0, 1.33, 0.12], [0.05, 0.06, 0.03], B.chest, COLD);
  f.turned([[0.13, 1.02], [0.158, 1.04], [0.158, 1.1], [0.13, 1.12]], B.pelvis, GILT, { flat: 0.82 });
  for (const [s, a, e] of SIDES) {
    f.limb(side(SHOULDER, s), side(ELBOW, s), 0.075, 0.066, a, ROBE);
    f.turned([[0.05, 1.24], [0.07, 1.15], [0.15, 0.9], [0.125, 0.905]], e, ROBE, { at: [s * ELBOW[0], 0, ELBOW[2]] }).turned([[0.128, 0.93], [0.147, 0.925], [0.153, 0.89], [0.13, 0.892]], e, GILT, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    f.limb(side(ELBOW, s, 0, -0.1), side(HAND, s), 0.03, 0.026, e, BONE).ball(side(HAND, s), 0.044, e, BONE2);
    for (const x of [-0.03, 0, 0.03]) f.limb(side(HAND, s, x, -0.02, 0.01), side(HAND, s, x * 1.6, -0.11, 0.04), 0.013, 0.003, e, BONE);
    // Shoulders like the prow of a barge.
    f.limb([s * 0.12, 1.54, -0.03], [s * 0.42, 1.66, -0.06], 0.09, 0.03, B.chest, ROBE2).limb([s * 0.4, 1.655, -0.06], [s * 0.52, 1.8, -0.06], 0.036, 0.004, B.chest, GILT);
  }
  f.turned([[0.12, 1.52], [0.2, 1.72], [0.23, 1.92], [0.215, 1.92], [0.1, 1.54]], B.chest, ROBE2, { from: 1.15, arc: Math.PI * 2 - 2.3 });
  f.limb([0, 1.5, 0], [0, 1.62, 0.01], 0.032, 0.03, B.chest, BONE2);
  f.ball(at(0, 0.02, 0), [0.106 * k, 0.108 * k, 0.112 * k], B.head, BONE).block(at(0, -0.08, 0.045), [0.115 * k, 0.09 * k, 0.11 * k], B.head, BONE, undefined, 0.4).block(at(0, -0.09, 0.103), [0.085 * k, 0.03 * k, 0.02 * k], B.head, INK);
  for (const s of [-1, 1]) f.ball(at(s * 0.045, 0.01, 0.09), [0.036 * k, 0.036 * k, 0.024 * k], B.head, INK).ball(at(s * 0.045, 0.008, 0.11), 0.019 * k, B.head, COLD);
  f.turned([[0.1, 0.05], [0.12, 0.055], [0.126, 0.11], [0.104, 0.11]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, GILT);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; f.limb(at(Math.sin(a) * 0.114, 0.1, Math.cos(a) * 0.114), at(Math.sin(a) * 0.15, i ? 0.27 : 0.36, Math.cos(a) * 0.15), 0.024 * k, 0.003, B.head, GILT); }
  f.ball(at(0, 0.085, 0.125), 0.024 * k, B.head, COLD);
  const fall = (u: number, v: number): V3 => [u * (0.17 + 0.16 * v), 1.56 * (1 - v) + (0.12 + 0.12 * Math.abs(Math.sin(u * 7))) * v, -0.12 - 0.08 * Math.min(1, v * 5) - 0.16 * v];
  f.sheet(fall, (v) => (v < 0.5 ? B.cape : B.capeLow), ROBE, ROBE2, 9, 7);
  f.rod([[0, -1.0, 0], [0.02, 0.1, 0], [0, 0.8, 0]], 0.025, B.propR, cloth("#4a3b45"));
  for (const s of [-1, 1]) f.rod([[0, 0.76, 0], [s * 0.18, 0.9, 0], [s * 0.2, 1.1, 0], [s * 0.08, 1.26, 0]], [0.034, 0.006], B.propR, BONE);
  f.add(new THREE.OctahedronGeometry(0.1), B.propR, COLD, [0, 1.02, 0], undefined, [1, 1.5, 1]);
  return f.build();
}

function prince(f: Figure): THREE.BufferGeometry {
  const SKIN = cloth("#7b2233"), DEEP = cloth("#4a1426"), BLACK = metal("#3a3142"), BLACK2 = cloth("#211a28"), LAVA = bright("#ff6a1c"), HOT = bright("#ffd23c"), HORN = cloth("#2b2230"), TIP = cloth("#f0d9a8"), k = headScale(f) * 0.95, at = (x: number, y: number, z: number): V3 => [x * k, 1.74 + y * k, z * k + 0.05];
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb(side(HIP, s, 0.01), side(KNEE, s, 0.03), 0.115, 0.092, t, SKIN).limb(side(KNEE, s, 0.03), side(ANKLE, s, 0.02, 0.05), 0.09, 0.062, n, BLACK);
    f.ball(side(KNEE, s, 0.03, 0.01, 0.05), [0.08, 0.09, 0.06], n, BLACK).limb(side(KNEE, s, 0.03, 0.04, 0.08), side(KNEE, s, 0.03, 0.16, 0.16), 0.03, 0.004, n, TIP);
    f.block(side(ANKLE, s, 0.02, -0.02, 0.05), [0.16, 0.13, 0.25], foot, BLACK2, undefined, 0.3);
    f.limb(side(SHOULDER, s, 0.05), side(ELBOW, s, 0.05), 0.105, 0.085, a, SKIN).limb(side(ELBOW, s, 0.03), side(HAND, s, 0, 0.05), 0.098, 0.074, e, BLACK);
    f.ball(side(HAND, s), 0.075, e, DEEP).block(side(ELBOW, s, 0.03, -0.12, 0.08), [0.05, 0.16, 0.05], e, LAVA, undefined, 0.3);
    f.ball([s * 0.27, 1.56, -0.01], [0.16, 0.12, 0.17], B.chest, BLACK, [0, 0, s * -0.4]);
    for (const [x, y, l] of [[0.24, 1.64, 0.2], [0.34, 1.6, 0.17]]) f.limb([s * x, y, -0.02], [s * (x + 0.08), y + l, -0.08], 0.045, 0.004, B.chest, TIP);
  }
  f.turned([[0.14, 1.04], [0.17, 1.14], [0.225, 1.34], [0.215, 1.5], [0.11, 1.58]], B.chest, SKIN, { flat: 0.8 });
  f.plate(shape([[-0.17, 0.16], [0, 0.1], [0.17, 0.16], [0.13, -0.08], [0, -0.2], [-0.13, -0.08]]), 0.05, B.chest, BLACK, [0, 1.38, 0.15], [-0.1, 0, 0]);
  f.block([0, 1.36, 0.185], [0.05, 0.2, 0.04], B.chest, HOT, undefined, 0.3).block([0, 1.18, 0.14], [0.1, 0.03, 0.04], B.chest, LAVA).block([0, 1.12, 0.13], [0.08, 0.03, 0.04], B.chest, LAVA);
  skirt(f, BLACK2, 0.56, 0.27);
  f.sheet((u, v) => [u * 0.1, 1.04 - v * 0.62, 0.18 + 0.11 * v], B.skirt, SKIN, DEEP, 2, 4);
  f.turned([[0.15, 1.02], [0.18, 1.04], [0.18, 1.1], [0.15, 1.12]], B.pelvis, GOLD, { flat: 0.84 });
  f.ball(at(0, 0, 0), [0.106 * k, 0.112 * k, 0.112 * k], B.head, SKIN).limb(at(0, -0.07, 0.05), at(0, -0.15, 0.1), 0.06 * k, 0.02 * k, B.head, DEEP).block(at(0, 0.046, 0.098), [0.17 * k, 0.03 * k, 0.045 * k], B.head, DEEP);
  for (const s of [-1, 1]) {
    f.ball(at(s * 0.045, 0.012, 0.1), [0.026 * k, 0.018 * k, 0.014 * k], B.head, HOT);
    f.limb(at(s * 0.08, 0.08, 0), at(s * 0.26, 0.15, -0.05), 0.056 * k, 0.05 * k, B.head, HORN).limb(at(s * 0.26, 0.15, -0.05), at(s * 0.34, 0.36, 0), 0.05 * k, 0.03 * k, B.head, HORN).limb(at(s * 0.34, 0.36, 0), at(s * 0.22, 0.54, 0.05), 0.03 * k, 0.003, B.head, TIP);
    // Wings, held half open.
    f.limb([s * 0.08, 1.48, -0.13], [s * 0.56, 1.98, -0.34], 0.045, 0.03, B.cape, BLACK2).limb([s * 0.56, 1.98, -0.34], [s * 1.02, 1.86, -0.42], 0.03, 0.008, B.cape, BLACK2);
    f.sheet((u, v) => { const w = (u + 1) / 2, x = s * (0.08 + w * 0.94), top = w < 0.5 ? 1.48 + w : 1.98 - (w - 0.5) * 0.26; return [x, top - v * (0.98 - 0.3 * w + 0.12 * Math.abs(Math.sin(w * 9.4))), -0.15 - 0.27 * w - 0.05 * v]; }, B.cape, SKIN, DEEP, 9, 4);
  }
  f.limb([0, 0.98, -0.14], [0.1, 0.6, -0.5], 0.055, 0.035, B.skirt, SKIN).limb([0.1, 0.6, -0.5], [0.3, 0.7, -0.78], 0.035, 0.008, B.skirt, DEEP);
  // The sword: black iron, with fire down the middle.
  f.plate(shape([[-0.12, 0.14], [0.12, 0.14], [0.1, 0.4], [0.15, 1.2], [0, 1.62], [-0.15, 1.2], [-0.1, 0.4]]), 0.05, B.propR, BLACK);
  f.plate(shape([[-0.045, 0.2], [0.045, 0.2], [0.055, 1.18], [0, 1.44], [-0.055, 1.18]]), 0.07, B.propR, LAVA);
  f.rod([[-0.24, 0.1, 0], [0.24, 0.1, 0]], 0.04, B.propR, GOLD).rod([[0, -0.3, 0], [0, 0.12, 0]], 0.032, B.propR, BLACK2).ball([0, -0.32, 0], 0.055, B.propR, HOT);
  return f.build();
}

// ---- how they move ----

const GUARD: Pose = { ...STAND, footR: [-0.24, 0.09, -0.14], footL: [0.22, 0.09, 0.18], hip: [0, 0.88, 0], hipRot: [4, -14, 0], chest: [10, -8, 0], head: [-10, 18, 0], handR: [-0.38, 1.0, 0.2], aimR: [-0.3, 0.86, 0.3], handL: [0.4, 1.02, 0.24], cape: [8, 0, 0] };
const up: Partial<Pose> = { hip: [0, 0.98, -0.12], chest: [-22, 0, 0], head: [10, 0, 0], handR: [-0.08, 2.02, -0.16], aimR: [0, 0.4, -0.92], handL: [0.12, 1.92, -0.12] };
const down: Partial<Pose> = { hip: [0, 0.7, 0.2], chest: [42, 0, 0], head: [-32, 0, 0], handR: [-0.06, 0.92, 0.6], aimR: [0, -0.24, 0.97], handL: [0.1, 0.98, 0.5], footL: [0.2, 0.09, 0.44], cape: [50, 20, 0] };
/** Each lands at 0.6 of the way through. */
const MOVES: Record<Exclude<Move, "walk" | "spin" | "rush">, (g: Pose) => (t: number) => Pose> = {
  idle: (g) => breathe(g, 1.4),
  smash: (g) => keyed(g, [[0, {}], [0.34, up], [0.54, { ...up, hip: [0, 1.0, -0.14] }], [0.6, down, true], [0.78, down], [1, g]]),
  sweep: (g) => keyed(g, [[0, {}], [0.36, { chest: [4, -64, 0], head: [0, 50, 0], handR: [-0.56, 1.34, -0.24], aimR: [-0.7, 0.3, -0.64], hip: [0, 0.86, -0.1] }], [0.54, { chest: [4, -70, 0] }], [0.6, { chest: [18, 58, 0], head: [-10, -44, 0], handR: [0.36, 1.12, 0.46], aimR: [0.96, -0.04, 0.28], hip: [0, 0.8, 0.16], cape: [40, 40, 0] }, true], [0.76, {}], [1, g]]),
  back: (g) => keyed(g, [[0, { chest: [18, 58, 0], handR: [0.36, 1.12, 0.46], aimR: [0.96, -0.04, 0.28] }], [0.4, { chest: [6, 66, 0], handR: [0.4, 1.3, 0.2], aimR: [0.86, 0.3, -0.4] }], [0.54, {}], [0.6, { chest: [18, -58, 0], head: [-10, 44, 0], handR: [-0.6, 1.1, 0.34], aimR: [-0.96, -0.04, 0.28], hip: [0, 0.8, 0.16], cape: [40, -40, 0] }, true], [0.76, {}], [1, g]]),
  cast: (g) => keyed(g, [[0, {}], [0.3, { chest: [20, 0, 0], handR: [-0.2, 0.96, 0.4], handL: [0.2, 0.96, 0.4], hip: [0, 0.8, 0] }], [0.6, { chest: [-18, 0, 0], head: [-12, 0, 0], handR: [-0.5, 1.84, 0.12], aimR: [-0.1, 1, 0], handL: [0.5, 1.86, 0.12], hip: [0, 0.98, 0], cape: [40, -20, 0] }, true], [0.84, {}], [1, g]]),
  throw: (g) => keyed(g, [[0, {}], [0.44, { chest: [-14, 44, 0], head: [0, -30, 0], handL: [0.46, 1.84, -0.3], hip: [0, 0.9, -0.14] }], [0.6, { chest: [26, -34, 0], handL: [-0.02, 1.3, 0.66], hip: [0, 0.82, 0.16] }, true], [0.8, {}], [1, g]]),
  roar: (g) => keyed(g, [[0, {}], [0.3, { chest: [26, 0, 0], head: [20, 0, 0], hip: [0, 0.76, 0] }], [0.6, { chest: [-26, 0, 0], head: [-26, 0, 0], handR: [-0.66, 1.3, 0.1], aimR: [-0.6, 0.8, 0], handL: [0.66, 1.3, 0.1], hip: [0, 0.94, 0] }, true], [0.86, { chest: [-28, 0, 4], head: [-28, 6, 0] }], [1, g]]),
  leap: (g) => keyed(g, [[0, {}], [0.16, { hip: [0, 0.62, 0], chest: [34, 0, 0] }], [0.26, { ...up, footR: [-0.16, 0.5, -0.3], footL: [0.14, 0.6, 0.1], toes: [30, 30, 0] }, true], [0.54, { ...up, footR: [-0.16, 0.5, -0.3], footL: [0.14, 0.6, 0.1], toes: [30, 30, 0] }], [0.6, down, true], [0.78, down], [1, g]]),
  reel: (g) => keyed(g, [[0, {}], [0.12, { hip: [0, 0.5, 0], chest: [46, 10, 0], head: [34, 0, 0], handR: [-0.34, 0.6, 0.5], aimR: [-0.5, 0.2, 0.8], handL: [0.3, 0.3, 0.5], footR: [-0.24, 0.12, -0.5], toes: [50, 0, 0] }, true], [0.5, { chest: [40, -6, 0] }], [0.85, { chest: [46, 8, 0] }], [1, g]]),
  fallen: () => () => blend(FALLEN[0], FALLEN[0], 0),
};
const FLOATS: Pose = { ...GUARD, hip: [0, 1.22, 0], footR: [-0.1, 0.5, -0.16], footL: [0.1, 0.56, -0.2], toes: [50, 50, 0], handR: [-0.42, 1.36, 0.24], aimR: [-0.08, 0.98, 0.1], handL: [0.44, 1.44, 0.34], chest: [6, 0, 0], head: [-4, 0, 0], skirt: [6, 0, 0] };

interface Look { body: (f: Figure) => THREE.BufferGeometry; guard: Pose; size: number; girth: number; pace: number; floats?: boolean }
interface Doing { m: Moved; clip: Move; t: number; time: number; hits: { at: number; run: () => void }[]; from: THREE.Vector2; jump?: number; glide?: { to: THREE.Vector2; from: number; till: number } }
const NAMES: Record<"warchief" | "lich" | "prince", string> = { warchief: "Gorrog, Warchief of the Greenwood", lich: "Vesh, the Uncrowned", prince: "Azhrak, Prince of Cinders" };
const LOOKS: Record<"warchief" | "lich" | "prince", Look> = {
  warchief: { body: warchief, guard: GUARD, size: 4.7, girth: 3, pace: 6.4 },
  lich: { body: lich, guard: FLOATS, size: 4.5, girth: 2.5, pace: 4.6, floats: true },
  prince: { body: prince, guard: GUARD, size: 5.3, girth: 3.2, pace: 7.2 },
};
const STAIN: Partial<Record<string, RGB>> = { wet: [0.6, 0.8, 1.2], aflame: [1.3, 0.76, 0.52], grounded: [0.68, 0.54, 0.42], charged: [1, 0.88, 1.4], frozen: [0.74, 0.94, 1.08], baked: [0.92, 0.55, 0.38], judged: [1.4, 1.2, 0.66], cursed: [0.74, 0.46, 1] };
const WHITE: RGB = [1, 1, 1], COLD: RGB = hex("#66ffe2"), SOUL: RGB = hex("#a45cf0");

export abstract class Warlord extends Boss {
  readonly name: string;
  protected look: Look;
  protected doing: Doing | null = null;
  protected state: "gone" | "coming" | "up" | "dead" = "gone";
  protected rest = 1.5;
  protected clock = 0;
  protected random = rng(5);
  private kit: { bones: THREE.DataTexture; clips: Record<Move, Clip> };
  private figure: Instances;
  private phase = 0;
  private walk = 0;
  private t = 0;
  private stage = 3;
  protected last = "";

  constructor(readonly id: "warchief" | "lich" | "prince", lair: Lair) {
    super(lair);
    this.name = NAMES[id];
    this.look = LOOKS[id];
    this.girth = this.look.girth;
    this.tall = this.look.size * 1.85;
    const g = this.look.guard, legs = running({ handR: [-0.4, 1.06, 0.16], aimR: [-0.3, 0.86, 0.2], handL: [0.4, 1.06, 0.16] });
    const { texture, clips } = bake<Move>({
      ...(Object.fromEntries((Object.keys(MOVES) as (keyof typeof MOVES)[]).map((m) => [m, [m === "idle" ? 10 : m === "fallen" ? 1 : 26, m === "idle", MOVES[m](g)]])) as Record<keyof typeof MOVES, [number, boolean, (t: number) => Pose]>),
      walk: [16, true, this.look.floats ? breathe({ ...g, chest: [20, 0, 0], skirt: [16, 0, 0], cape: [30, 0, 0] }, 1.6) : legs],
      spin: [12, true, (t) => ({ ...legs(t), hip: [0, 0.8, 0], chest: [10, 0, 0], handR: [-0.72, 1.24, 0.1], aimR: [-1, 0, 0.1], handL: [0.7, 1.24, 0] })],
      rush: [12, true, (t) => ({ ...running({}, 1.2)(t), chest: [38, 0, 0], head: [-30, 0, 0], handR: [-0.44, 1.1, -0.24], aimR: [-0.4, 0.3, -0.86], handL: [0.4, 1.0, 0.36], cape: [60, 0, 0] })],
    });
    this.kit = { bones: texture, clips };
    this.figure = lair.stage.addSoldiers(new Instances([this.look.body(new Figure(CUTS[0])), this.look.body(new Figure(CUTS[2], true))], 1), this.kit as unknown as SoldierKit);
  }

  get there(): boolean { return this.state === "up" || this.state === "coming"; }
  get open(): boolean { return this.state === "up"; }

  rise(x: number, z: number, yaw: number, health: number): void {
    this.fresh(health);
    this.at.set(x, z);
    this.yaw = yaw;
    Object.assign(this, { state: "coming", t: 0, doing: null, rest: 1.4, stage: 3, last: "" });
    this.lair.sound("roar", x, z, 1.4);
  }
  reset(): void {
    this.state = "gone";
    this.doing = null;
    this.figure.count = 0;
    this.figure.flush();
  }

  /** The moves it can choose from now, given how far off its target is. */
  protected abstract choose(d: number, rage: number, to: Target): string;
  /** What a move is: how long, which clip, and what happens when. */
  protected abstract script(m: Moved): { clip: Move; time: number; hits: Doing["hits"]; jump?: number; glide?: Doing["glide"] };

  play(m: Moved): void {
    if (!this.there) return;
    this.random = rng(m.seed);
    this.at.set(m.x, m.z);
    this.yaw = m.yaw;
    this.last = m.move;
    this.doing = { m, t: 0, from: this.at.clone(), ...this.script(m) };
    this.state = "up";
  }
  protected override worn(was: number): void {
    const third = Math.ceil((this.hp / this.most) * 3);
    if (third < this.stage && Math.ceil((was / this.most) * 3) > third) {
      this.stage = third;
      if (this.lair.host()) this.begin("reel", null);
    }
  }
  protected begin(move: string, to: Target | null): void {
    const tx = to?.p.x ?? this.at.x, tz = to?.p.z ?? this.at.y, m: Moved = { move, x: this.at.x, z: this.at.y, tx, tz, yaw: to ? Math.atan2(tx - this.at.x, tz - this.at.y) : this.yaw, seed: Math.floor(Math.random() * 1e6) };
    this.lair.begun(m);
    this.play(m);
  }

  // ---- what their moves are made of ----

  protected mark(shape: "disc" | "lane" | "fan" | "ring", x: number, z: number, r: number, time: number, harm: number, land?: () => void, half = 1, yaw = 0): void {
    this.lair.danger.add({ shape, x, z, r, half, yaw, time, harm: harm * this.lair.horde.harm, of: this, land: () => land?.() });
  }
  /** The ground breaks, and whoever of its own is standing there goes flying too. */
  protected crash(x: number, z: number, r: number, loud = 0.7): void {
    const { debris, horde } = this.lair;
    debris.burst(x, 0.6, z, Math.min(50, 12 + r * 4), 16, "rubble", r * 0.4, 1.6);
    debris.burst(x, 0.4, z, Math.min(50, 12 + r * 4), 18, "dust", r * 0.5, 1.4);
    this.lair.crater(x, z, r * 0.7);
    this.lair.ring(x, z, r * 0.6);
    this.lair.shake(loud);
    this.lair.sound("slam", x, z, loud);
    horde.blast(x, z, r, 14, 0);
  }

  step(dt: number, targets: Target[]): void {
    if (this.state === "gone") return;
    this.clock += dt;
    this.t += dt;
    if (this.state === "dead") return void (this.t > 4 && this.reset());
    this.wear(dt);
    if (this.state === "coming") {
      // Down out of the sky, on to its feet.
      if (this.t > 0.9 && this.t - dt <= 0.9) this.crash(this.at.x, this.at.y, 8, 1);
      if (this.t > 2) this.state = "up";
      return;
    }
    const d = this.doing;
    this.reeling = d?.clip === "reel";
    if (d) {
      const was = d.t;
      d.t += dt * (this.slow > 0 && !d.hits.length ? 0.7 : 1);
      if (d.glide) {
        const k = Math.min(1, Math.max(0, (d.t - d.glide.from) / (d.glide.till - d.glide.from)));
        this.at.lerpVectors(d.from, d.glide.to, k);
      }
      for (const h of d.hits) if (was < h.at && d.t >= h.at) h.run();
      if (d.t >= d.time) (this.doing = null), (this.rest = (this.hp < this.most / 2 ? 0.5 : 0.95) + (d.clip === "reel" ? 0.2 : 0));
      return;
    }
    const to = this.pick(targets, dt * 0.3);
    if (!to) return void (this.walk = 0);
    const dx = to.p.x - this.at.x, dz = to.p.z - this.at.y, far = Math.hypot(dx, dz) || 1, near = this.look.floats ? 13 : this.girth + 2.4, want = Math.atan2(dx, dz), slow = this.slow > 0 ? 0.5 : 1;
    let off = (want - this.yaw) % (Math.PI * 2);
    if (off > Math.PI) off -= Math.PI * 2;
    if (off < -Math.PI) off += Math.PI * 2;
    this.yaw += off * Math.min(1, dt * 5 * slow);
    const go = far > near;
    if (go) {
      const v = this.look.pace * slow * (far > 22 ? 1.7 : 1), was = Math.floor(this.phase * 2);
      this.at.x += (dx / far) * v * dt;
      this.at.y += (dz / far) * v * dt;
      this.phase += (v * dt) / (STRIDE * this.look.size);
      if (!this.look.floats && Math.floor(this.phase * 2) !== was) this.lair.shake(0.2), this.lair.debris.burst(this.at.x, 0.3, this.at.y, 5, 8, "dust", 2), this.lair.sound("step", this.at.x, this.at.y);
    }
    this.walk += ((go ? 1 : 0) - this.walk) * Math.min(1, dt * 8);
    if ((this.rest -= dt * slow) <= 0 && this.lair.host()) this.begin(this.choose(far, 1 - this.hp / this.most, to), this.pick(targets, 0.35));
  }

  protected fall(): void {
    this.state = "dead";
    this.t = 0;
    this.doing = null;
    const { debris, cards } = this.lair, { x, y: z } = this.at;
    debris.burst(x, 3, z, 60, 20, "spark", 2, 2);
    debris.burst(x, 2, z, 50, 18, "coin", 2, 1.4);
    cards.burst(FLAME, x, 3, z, 60, 24, 2.2, 0.9, { grow: 1, drag: 3, fall: -5, tint: this.id === "lich" ? COLD : WHITE }, 2.5);
    this.lair.shake(1);
    this.lair.sound("roar", x, z, 1.4);
    this.lair.horde.blast(x, z, 60, 16, 0);
  }

  override draw(): void {
    const { figure, kit, look, doing } = this;
    figure.count = 0;
    if (this.state !== "gone") {
      const [move, part]: [Move, number] = this.state === "dead" ? ["fallen", 0] : this.state === "coming" ? (this.t < 0.9 ? ["leap", 0.4] : ["leap", Math.min(0.999, 0.6 + (this.t - 0.9) * 0.36)])
        : doing ? [doing.clip, doing.clip === "spin" || doing.clip === "rush" ? this.clock * 2.6 : Math.min(0.999, doing.t / doing.time)]
        : this.walk > 0.5 ? ["walk", look.floats ? this.clock * 0.6 : this.phase] : ["idle", this.clock * 0.4];
      const clip = kit.clips[move], frame = clip.row + Math.floor((((part % 1) + 1) % 1) * clip.frames), spin = move === "spin" ? this.clock * 11 : 0;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw + spin), at = new THREE.Vector3(this.at.x, 0, this.at.y);
      if (this.state === "coming" && this.t < 0.9) at.y = 40 * (1 - (this.t / 0.9) ** 2);
      if (doing?.jump) { const k = Math.min(1, Math.max(0, (doing.t / doing.time - 0.2) / 0.4)); at.y = doing.jump * 4 * k * (1 - k); }
      if (look.floats) at.y += 0.5 + Math.sin(this.clock * 1.7) * 0.4;
      if (this.state === "dead") {
        q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (-Math.PI / 2) * Math.min(1, this.t * 2.4)));
        at.y = 0.5 - Math.max(0, this.t - 2.2) * 2.4;
      }
      figure.put(at, look.size, q, (this.prime && STAIN[this.prime]) || WHITE, this.flash > 0 ? 0.35 : 0, 0.02, frame, doing || this.shut ? 1 : 0.35);
    }
    figure.flush();
  }
}

/** A share of a circle about a point, so that several marks don't pile up. */
const round = (x: number, z: number, a: number, r: number) => [x + Math.sin(a) * r, z + Math.cos(a) * r] as const;

export class Warchief extends Warlord {
  constructor(lair: Lair) { super("warchief", lair); }
  protected choose(d: number, rage: number): string {
    const all = d > 15 ? ["leap", "leap", "kegs", "rush"] : ["smash", "smash", "spin", "kegs", rage > 0.35 ? "leap" : "smash"];
    if (Math.random() < 0.2 && this.last !== "horn") return "horn";
    const left = all.filter((m) => m !== this.last);
    return (left.length ? left : all)[Math.floor(Math.random() * (left.length || all.length))];
  }
  protected script(m: Moved): ReturnType<Warlord["script"]> {
    const { lair, random } = this, s = Math.sin(m.yaw), c = Math.cos(m.yaw), mad = this.hp < this.most / 2;
    if (m.move === "reel") return { clip: "reel", time: 2.6, hits: [] };
    if (m.move === "smash") {
      const x = m.x + s * 7, z = m.z + c * 7;
      this.mark("disc", x, z, 6.2, 1.02, 60, () => this.crash(x, z, 6.2, 0.9));
      // The shock of it runs out in rings, to be rolled through.
      for (let i = 1; i <= (mad ? 3 : 2); i++) this.mark("ring", x, z, 6 + i * 4.4, 1.02 + i * 0.42, 34, () => { for (let k = 0; k < 14; k++) { const [px, pz] = round(x, z, k * 0.449, 6 + i * 4.4); lair.debris.burst(px, 0.3, pz, 3, 9, "rubble", 1, 1.2); } lair.shake(0.35); lair.sound("thud", x, z, 0.5); }, 1.2);
      return { clip: "smash", time: 1.7, hits: [] };
    }
    if (m.move === "spin") {
      const hits: Doing["hits"] = [], to = new THREE.Vector2(m.tx, m.tz).sub(this.at), l = to.length() || 1, end = this.at.clone().addScaledVector(to, Math.min(24, l + 9) / l);
      this.mark("lane", m.x, m.z, Math.min(24, l + 9) + 4, 0.95, 0, undefined, 5.4, m.yaw);
      for (let i = 0; i < 7; i++) hits.push({ at: 0.95 + i * 0.24, run: () => { this.mark("disc", this.at.x, this.at.y, 5.6, 0.02, 26); lair.horde.blast(this.at.x, this.at.y, 5, 15, 0); lair.sound("whoosh", this.at.x, this.at.y); lair.shake(0.25); } });
      return { clip: "spin", time: 2.7, hits, glide: { to: end, from: 0.95, till: 2.6 } };
    }
    if (m.move === "leap") {
      const x = m.tx, z = m.tz;
      this.mark("disc", x, z, 7.4, 1.2, 70, () => this.crash(x, z, 7.4, 1));
      this.mark("ring", x, z, 11.5, 1.66, 34, () => lair.shake(0.3), 1.3);
      if (mad) this.mark("ring", x, z, 16, 2.1, 34, () => lair.shake(0.3), 1.3);
      return { clip: "leap", time: 2, hits: [], jump: 15, glide: { to: new THREE.Vector2(x, z), from: 0.4, till: 1.2 } };
    }
    if (m.move === "rush") {
      const far = Math.min(34, Math.hypot(m.tx - m.x, m.tz - m.z) + 9), end = new THREE.Vector2(m.x + s * far, m.z + c * far);
      this.mark("lane", m.x, m.z, far + 3, 0.85, 52, undefined, 3.2, m.yaw);
      return { clip: "rush", time: 1.7, hits: [0, 1, 2, 3, 4].map((i) => ({ at: 0.9 + i * 0.13, run: () => { lair.horde.blast(this.at.x, this.at.y, 5, 16, 0); lair.debris.burst(this.at.x, 0.4, this.at.y, 14, 12, "dust", 2, 1.4); lair.shake(0.3); } })), glide: { to: end, from: 0.85, till: 1.45 } };
    }
    if (m.move === "kegs") {
      for (let i = 0; i < (mad ? 7 : 5); i++) {
        const a = random() * 6.283, r = i ? 3 + random() * 7 : 0, [x, z] = round(m.tx, m.tz, a, r), time = 1 + i * 0.16;
        this.mark("disc", x, z, 3.6, time, 42, () => { lair.cards.burst(FLAME, x, 1, z, 26, 18, 1.2, 0.55, { grow: 0.9, drag: 4, fall: -6 }); this.crash(x, z, 3.6, 0.5); });
        this.lob.push({ x: m.x, z: m.z, tx: x, tz: z, t: -0.2, time: time - 0.2 });
      }
      return { clip: "throw", time: 1.5, hits: [] };
    }
    // The horn: more of them, and angrier.
    return { clip: "roar", time: 1.8, hits: [{ at: 1.05, run: () => {
      lair.sound("horn", m.x, m.z, 1.3);
      lair.shake(0.6);
      for (const f of lair.horde.foes) if (!f.big && f.hp > 0 && Math.hypot(f.p.x - m.x, f.p.z - m.z) < 30) f.ward = 5;
      lair.call({ grunt: 50, bomber: 8, slinger: 8 }, m.x, m.z, "edge");
      lair.shot("The horn calls more of them");
    } }] };
  }
  private lob: { x: number; z: number; tx: number; tz: number; t: number; time: number }[] = [];
  override step(dt: number, targets: Target[]): void {
    super.step(dt, targets);
    const q = new THREE.Quaternion(), axis = new THREE.Vector3(0.8, 0.4, 0.3).normalize();
    this.lob = this.lob.filter((o) => {
      if ((o.t += dt) >= o.time) return false;
      const k = Math.max(0, o.t / o.time), x = o.x + (o.tx - o.x) * k, z = o.z + (o.tz - o.z) * k, y = 7 + 4 * k * (1 - k) * 9 - 7 * k;
      if (o.t > 0) this.lair.debris.chunks.put({ x, y, z }, 2.6, q.setFromAxisAngle(axis, this.clock * 9 + o.tx), [0.5, 0.28, 0.18]), this.lair.cards.add(SPARK, x, y + 0.9, z, 0, 3, 0, 0.3, 0.3, { tint: [1, 0.8, 0.3] });
      return true;
    });
  }
  override reset(): void { super.reset(); this.lob = []; }
}

export class Lich extends Warlord {
  /** The obelisks that keep it safe, once it has called them up. */
  private props: number[] = [];
  private shielded = false;
  constructor(lair: Lair) { super("lich", lair); }
  override reset(): void { super.reset(); this.props = []; this.shielded = false; }
  protected choose(d: number, rage: number): string {
    if (rage > 0.45 && !this.shielded) return "wardens";
    const all = [...(d > 8 ? ["lances", "lances"] : ["blink", "blink"]), "graves", "rings", "rain", rage > 0.5 ? "rain" : "blink"], left = all.filter((m) => m !== this.last);
    return left[Math.floor(Math.random() * left.length)];
  }
  protected script(m: Moved): ReturnType<Warlord["script"]> {
    const { lair, random } = this, mad = this.hp < this.most / 2;
    const cold = (x: number, z: number, r: number) => { lair.cards.burst(FLAME, x, 0.8, z, 18, 12, 1, 0.55, { grow: 0.8, drag: 3, fall: -6, tint: COLD }, r * 0.4); lair.spikes.add(x, z, r * 0.42, [0.62, 0.98, 0.92], 0.9); lair.shake(0.3); lair.sound("chill", x, z, 0.6); lair.horde.blast(x, z, r * 0.7, 9, 0); };
    if (m.move === "reel") return { clip: "reel", time: 2.6, hits: [] };
    if (m.move === "lances") {
      const n = mad ? 7 : 5;
      for (let wave = 0; wave < (mad ? 2 : 1); wave++) for (let i = 0; i < n; i++) {
        const a = m.yaw + (i - (n - 1) / 2) * 0.36 + (wave ? 0.18 : 0), time = 1 + wave * 0.5;
        this.mark("lane", m.x, m.z, 34, time, 44, () => { for (let k = 1; k < 8; k++) { const [x, z] = round(m.x, m.z, a, k * 4.4); lair.cards.burst(FLAME, x, 1.4, z, 4, 7, 0.9, 0.45, { tint: COLD, drag: 3 }); } lair.arcs.add({ x: m.x, y: 3.2, z: m.z }, { x: m.x + Math.sin(a) * 34, y: 0.8, z: m.z + Math.cos(a) * 34 }, 1.1, 0.25, 0.22, COLD); lair.shake(0.35); if (!i) lair.sound("chill", m.x, m.z, 1); }, 1.15, a);
      }
      return { clip: "throw", time: mad ? 2 : 1.6, hits: [] };
    }
    if (m.move === "rings") {
      const order = mad ? [6, 14, 10, 18, 22] : [6, 11, 16, 21];
      order.forEach((r, i) => this.mark("ring", m.x, m.z, r, 1.1 + i * 0.4, 40, () => { for (let k = 0; k < 18; k++) { const [x, z] = round(m.x, m.z, k * 0.349, r); lair.cards.add(FLAME, x, 0.4, z, 0, 8, 0, 1, 0.5, { tint: COLD, grow: 0.4 }); } lair.shake(0.25); lair.sound("chill", m.x, m.z, 0.5); }, 1.9));
      return { clip: "cast", time: 1.9, hits: [] };
    }
    if (m.move === "rain") {
      for (let i = 0; i < (mad ? 15 : 10); i++) { const a = random() * 6.283, [x, z] = round(m.tx, m.tz, a, i % 4 ? 2 + random() * 10 : random() * 1.5); this.mark("disc", x, z, 2.8, 0.95 + i * 0.13, 36, () => { lair.arcs.add({ x: x + 2, y: 30, z }, { x, y: 0, z }, 0.7, 0.4, 0.14, COLD); cold(x, z, 2.8); }); }
      return { clip: "cast", time: 1.7, hits: [] };
    }
    if (m.move === "blink") {
      const [x, z] = round(m.tx, m.tz, random() * 6.283, 15), k = Math.min(1, 48 / Math.hypot(x, z));
      this.mark("disc", m.x, m.z, 7, 1, 46, () => { cold(m.x, m.z, 7); this.crash(m.x, m.z, 6, 0.5); });
      return { clip: "cast", time: 1.2, hits: [{ at: 0.6, run: () => { lair.cards.burst(FLAME, m.x, 3, m.z, 26, 14, 1.4, 0.5, { tint: SOUL }); this.at.set(x * k, z * k); this.doing!.from.copy(this.at); lair.cards.burst(FLAME, x * k, 3, z * k, 26, 14, 1.4, 0.5, { tint: COLD }); lair.sound("blink", x, z); } }] };
    }
    if (m.move === "wardens") {
      this.shielded = true;
      return { clip: "roar", time: 2.2, hits: [{ at: 1.2, run: () => {
        for (let i = 0; i < 4; i++) { const [x, z] = round(0, 0, i * 1.571 + 0.6, 22); this.props.push(9_900_000 + i); lair.horde.add(9_900_000 + i, "obelisk", x, z, 0, { rise: 0.8, hp: 700, most: 700 }); lair.arcs.add({ x: this.at.x, y: 6, z: this.at.y }, { x, y: 3, z }, 0.6, 0.5, 0.5, COLD); }
        this.shut = true;
        lair.shake(0.7);
        lair.sound("horn", m.x, m.z, 1);
        lair.shot("Break the four obelisks to hurt it");
      } }] };
    }
    return { clip: "cast", time: 1.7, hits: [{ at: 1, run: () => { lair.sound("rise", m.tx, m.tz); lair.call({ rattler: 42, bonebow: 8, boneguard: 6, ...(mad ? { wraith: 5 } : {}) }, m.tx, m.tz, "rise"); } }] };
  }
  override step(dt: number, targets: Target[]): void {
    super.step(dt, targets);
    if (this.state !== "up") return;
    const { cards, horde, arcs } = this.lair;
    // Three skulls' worth of cold fire go round it.
    for (let i = 0; i < 3; i++) { const a = this.clock * 1.8 + i * 2.094; cards.show(ORB, this.at.x + Math.sin(a) * 4, 6 + Math.sin(this.clock * 3 + i) * 0.7, this.at.y + Math.cos(a) * 4, 0.7, 0, i * 0.3, COLD); }
    if (Math.random() < dt * 20) cards.add(FLAME, this.at.x + (Math.random() - 0.5) * 3, 0.8, this.at.y + (Math.random() - 0.5) * 3, 0, 2.4, 0, 0.7, 0.6, { tint: COLD });
    if (!this.shut) return;
    const left = this.props.map((id) => horde.find(id)).filter((f) => f && f.hp > 0);
    for (const f of left) if (Math.random() < dt * 9) arcs.add({ x: f!.p.x, y: 3.6, z: f!.p.z }, { x: this.at.x, y: 5, z: this.at.y }, 0.3, 0.7, 0.09, COLD);
    if (!left.length) { this.shut = false; this.lair.shot("It can be hurt again"); this.lair.sound("shatter", this.at.x, this.at.y, 1); if (this.lair.host()) this.begin("reel", null); }
  }
}

export class Prince extends Warlord {
  private called = 0;
  constructor(lair: Lair) { super("prince", lair); }
  override reset(): void { super.reset(); this.called = 0; }
  protected choose(d: number, rage: number): string {
    if (rage > 0.3 + this.called * 0.3) return this.called++, "rifts";
    const all = d > 14 ? ["dive", "charge", "stars", "walls"] : ["cuts", "cuts", "walls", "stars", rage > 0.4 ? "dive" : "cuts"], left = all.filter((m) => m !== this.last);
    return left[Math.floor(Math.random() * left.length)];
  }
  protected script(m: Moved): ReturnType<Warlord["script"]> {
    const { lair, random } = this, mad = this.hp < this.most / 2, s = Math.sin(m.yaw), c = Math.cos(m.yaw);
    const fire = (x: number, z: number, r: number) => { lair.cards.burst(FLAME, x, 0.8, z, Math.min(40, 10 + r * 5), 5 + r * 3, 1.2, 0.6, { grow: 1, drag: 3.4, fall: -6 }, r * 0.4); lair.debris.burst(x, 0.6, z, 9, 13, "lava", r * 0.4, 1.3); lair.horde.blast(x, z, r * 0.8, 12, 0); lair.shake(0.35); };
    if (m.move === "reel") return { clip: "reel", time: 2.4, hits: [] };
    if (m.move === "cuts") {
      const cut = (yaw: number) => () => { for (let i = -5; i <= 5; i++) { const [x, z] = round(m.x, m.z, yaw + i * 0.21, 8.5); lair.cards.burst(FLAME, x, 1.4, z, 5, 9, 1.1, 0.5, { grow: 0.6, drag: 3, fall: -4 }); } lair.horde.blast(m.x + Math.sin(yaw) * 7, m.z + Math.cos(yaw) * 7, 6.5, 15, 0); lair.shake(0.5); lair.sound("blade", m.x, m.z, 1.2); };
      this.mark("fan", m.x, m.z, 13, 0.9, 56, cut(m.yaw), 1.15, m.yaw);
      if (!mad) return { clip: "sweep", time: 1.5, hits: [] };
      return { clip: "sweep", time: 2.5, hits: [{ at: 1.1, run: () => { this.doing!.clip = "back"; this.mark("fan", m.x, m.z, 13, 0.62, 56, cut(m.yaw + 2.6), 1.6, m.yaw + 2.6); this.yaw = m.yaw + 0.6; } }] };
    }
    if (m.move === "walls") {
      // Bars of fire across the field, with room between them; then the other way.
      const lay = (yaw: number, wait: number) => { const n = 7; for (let i = 0; i < n; i++) { const off = (i - (n - 1) / 2) * 8 + (random() - 0.5) * 2, x = m.tx + Math.cos(yaw) * off - Math.sin(yaw) * 26, z = m.tz - Math.sin(yaw) * off - Math.cos(yaw) * 26; this.mark("lane", x, z, 52, wait, 44, () => { for (let k = 0; k < 9; k++) lair.cards.burst(FLAME, x + Math.sin(yaw) * k * 5.8, 0.5, z + Math.cos(yaw) * k * 5.8, 4, 8, 1.3, 0.6, { fall: -9, grow: 0.5 }, 1.4); lair.shake(0.5); if (!i) lair.sound("blaze", m.tx, m.tz, 1); }, 1.9, yaw); } };
      const yaw = random() * 3.14;
      lay(yaw, 1.15);
      return { clip: "cast", time: mad ? 2.6 : 1.8, hits: mad ? [{ at: 1.3, run: () => lay(yaw + 1.571, 1) }] : [] };
    }
    if (m.move === "stars") {
      for (let i = 0; i < (mad ? 17 : 12); i++) { const [x, z] = round(m.tx, m.tz, random() * 6.283, i % 4 ? 3 + random() * 13 : random() * 2), time = 1 + i * 0.13; this.mark("disc", x, z, 3.4, time, 44, () => { fire(x, z, 3.4); lair.crater(x, z, 2.4); lair.sound("boom", x, z, 0.5); }); this.fallers.push({ x, z, t: time }); }
      return { clip: "cast", time: 1.9, hits: [] };
    }
    if (m.move === "charge") {
      const hits: Doing["hits"] = [], far = 30, end = new THREE.Vector2(m.x + s * far, m.z + c * far);
      this.mark("lane", m.x, m.z, far + 3, 0.8, 54, undefined, 3.4, m.yaw);
      for (let i = 0; i < 6; i++) hits.push({ at: 0.82 + i * 0.09, run: () => { fire(this.at.x, this.at.y, 3.6); if (mad) this.mark("disc", this.at.x, this.at.y, 3.2, 0.9, 34, ((x, z) => () => fire(x, z, 3.2))(this.at.x, this.at.y)); } });
      return { clip: "rush", time: 1.55, hits, glide: { to: end, from: 0.8, till: 1.32 } };
    }
    if (m.move === "dive") {
      const x = m.tx, z = m.tz;
      this.mark("disc", x, z, 8.6, 1.35, 74, () => { this.crash(x, z, 8.6, 1); fire(x, z, 8); });
      for (let i = 1; i <= (mad ? 3 : 1); i++) this.mark("ring", x, z, 8.4 + i * 4.6, 1.35 + i * 0.42, 38, () => { for (let k = 0; k < 16; k++) { const [px, pz] = round(x, z, k * 0.393, 8.4 + i * 4.6); lair.cards.add(FLAME, px, 0.4, pz, 0, 9, 0, 1.2, 0.5, { grow: 0.4 }); } lair.shake(0.3); }, 1.3);
      return { clip: "leap", time: 2.25, hits: [], jump: 26, glide: { to: new THREE.Vector2(x, z), from: 0.45, till: 1.35 } };
    }
    return { clip: "roar", time: 2, hits: [{ at: 1.15, run: () => { lair.sound("horn", m.x, m.z, 1.2); lair.shake(0.8); lair.call({ rift: 2, imp: 46, fiend: 8, ...(this.called > 1 ? { brute: 2 } : { tormentor: 2 }) }, m.x, m.z, "edge"); lair.shot("Rifts have opened. Break them"); } }] };
  }
  private fallers: { x: number; z: number; t: number }[] = [];
  override step(dt: number, targets: Target[]): void {
    super.step(dt, targets);
    const { cards } = this.lair;
    this.fallers = this.fallers.filter((o) => {
      if ((o.t -= dt) <= 0) return false;
      if (o.t < 0.7) for (let i = 0; i < 2; i++) cards.add(FLAME, o.x + o.t * 14, o.t * 46 + i, o.z - o.t * 7, 6, 12, -3, 1.2, 0.3, { grow: -0.4 });
      return true;
    });
    if (this.state === "up" && Math.random() < dt * 26) cards.add(Math.random() < 0.7 ? FLAME : VAPOUR, this.at.x + (Math.random() - 0.5) * 4, 1 + Math.random() * 8, this.at.y + (Math.random() - 0.5) * 4, 0, 4, 0, 0.7, 0.6, { tint: Math.random() < 0.9 ? WHITE : [0.3, 0.2, 0.26] });
  }
}
export const isWarlord = (id: BossId): id is "warchief" | "lich" | "prince" => id !== "titan";
