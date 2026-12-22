// The Barrows' dead: rattlers, shield-bearers, archers, those who call up more, wraiths, and crypt knights.

import * as THREE from "three";
import { ANKLE, B, ELBOW, HAND, HIP, KNEE, SHOULDER, STAND, keyed, type Pose, type V3 } from "../../pixel3d/skeleton";
import { DRILL, SIDES, STEEL, cloth, headScale, kitOf, metal, shape, side, skirt, type Drill, type Figure, type Paint } from "../../pixel3d/soldiers";
import { SMASH, bright } from "./goblins";

const BONE = cloth("#ece4cd"), BONE_DEEP = cloth("#b9ab90"), DARK = cloth("#2b2433"), RUST = metal("#a4785e"), OLD = metal("#7d8797");
const MOSS = cloth("#4c6b5a"), MOSS_DEEP = cloth("#33493f"), SHROUD = cloth("#3d3357"), SHROUD_DEEP = cloth("#28213c"), WOOD = cloth("#6e4a30");
const COLD = bright("#5ff5d8"), BLACK = metal("#4a4d63"), BLACK_DEEP = cloth("#2d2b3f"), WINE = cloth("#7c2244"), WINE_DEEP = cloth("#4c1631");
const Y = 1.72;

function skull(f: Figure, big = 1.05, eyes: Paint = COLD): (x: number, y: number, z: number) => V3 {
  const k = headScale(f) * big, at = (x: number, y: number, z: number): V3 => [x * k, Y + y * k, z * k + 0.01];
  f.limb([0, 1.5, -0.01], [0, 1.6, 0], 0.026, 0.026, B.chest, BONE_DEEP);
  f.ball(at(0, 0.025, -0.01), [0.106 * k, 0.1 * k, 0.112 * k], B.head, BONE);
  f.block(at(0, -0.075, 0.035), [0.12 * k, 0.07 * k, 0.12 * k], B.head, BONE, undefined, 0.4);
  if (f.near) f.block(at(0, -0.08, 0.1), [0.085 * k, 0.028 * k, 0.02 * k], B.head, BONE_DEEP);
  for (const s of [-1, 1]) {
    f.ball(at(s * 0.043, 0.012, 0.09), [0.034 * k, 0.032 * k, 0.022 * k], B.head, DARK);
    f.ball(at(s * 0.043, 0.01, 0.105), (f.near ? 0.013 : 0.018) * k, B.head, eyes);
  }
  if (f.near) f.ball(at(0, -0.03, 0.1), [0.012 * k, 0.018 * k, 0.012 * k], B.head, DARK);
  return at;
}
/** Bare bones, and as much of the ribs as shows. */
function bones(f: Figure, r = 0.036): void {
  const k = f.near ? 1 : 1.25;
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb(side(HIP, s), side(KNEE, s), r * k, r * 0.86 * k, t, BONE).limb(side(KNEE, s), side(ANKLE, s, 0, 0.02), r * 0.92 * k, r * 0.7 * k, n, BONE);
    f.ball(side(KNEE, s, 0, 0, 0.01), 0.048 * k, n, BONE_DEEP);
    f.limb(side(ANKLE, s, 0, -0.03, -0.03), side(ANKLE, s, 0, -0.05, 0.13), 0.036 * k, 0.026 * k, foot, BONE_DEEP);
    f.limb(side(SHOULDER, s), side(ELBOW, s), r * 0.9 * k, r * 0.8 * k, a, BONE).limb(side(ELBOW, s), side(HAND, s, 0, 0.05), r * 0.84 * k, r * 0.66 * k, e, BONE);
    f.ball(side(HAND, s), 0.044 * k, e, BONE_DEEP);
    f.ball([s * SHOULDER[0], 1.5, -0.005], 0.055, B.chest, BONE);
  }
  f.block([0, 1.0, 0], [0.24, 0.1, 0.13], B.pelvis, BONE, undefined, 0.45);
  f.limb([0, 1.0, -0.04], [0, 1.5, -0.05], 0.034, 0.034, B.chest, BONE_DEEP);
  f.ball([0, 1.34, -0.005], [0.115, 0.15, 0.08], B.chest, DARK);
  for (let i = 0; i < (f.near ? 5 : 3); i++) { const y = f.near ? 1.22 + i * 0.062 : 1.24 + i * 0.105, w = 0.118 + 0.032 * Math.sin((y - 1.15) * 7); f.turned([[w - 0.012, y - 0.015], [w, y], [w - 0.012, y + (f.near ? 0.017 : 0.028)]], B.chest, BONE, { flat: 0.72 }); }
  f.limb([-0.17, 1.51, 0.03], [0.17, 1.51, 0.03], 0.026, 0.026, B.chest, BONE);
}
const rags = (f: Figure, paint: Paint, deep: Paint, hem = 0.62) => {
  f.turned([[0.13, 1.06], [0.142, 1.03], [0.142, 0.99], [0.13, 0.97]], B.pelvis, deep, { flat: 0.8 });
  for (const [x, w, y] of [[0, 0.07, 0], [-0.1, 0.04, 0.12], [0.1, 0.045, 0.08]]) f.sheet((u, v) => [x + u * w * (1 - 0.35 * v), 1.02 - v * (1.02 - hem - y), 0.1 + 0.05 * v - Math.abs(x) * 0.2], B.skirt, paint, deep, 2, 3);
  f.sheet((u, v) => [-u * 0.13, 1.02 - v * (1 - hem), -0.09 - 0.05 * v], B.skirt, paint, deep, 3, 3);
};

function rattler(f: Figure): THREE.BufferGeometry {
  bones(f);
  rags(f, MOSS, MOSS_DEEP);
  skull(f);
  f.ball([-SHOULDER[0], 1.52, 0], [0.085, 0.06, 0.09], B.chest, RUST, [0, 0, 0.35]);
  f.rod([[0, 0.1, 0], [0, 0.6, 0.02], [0, 0.88, 0.09]], [0.04, 0.013], B.propR, RUST, true);
  f.rod([[-0.11, 0.09, 0], [0.11, 0.09, 0]], 0.018, B.propR, OLD).rod([[0, -0.09, 0], [0, 0.09, 0]], 0.02, B.propR, WOOD);
  f.add(disc(f, 0.21), B.propL, WOOD, [0, 0, 0.05], [Math.PI / 2, 0, 0]);
  f.ball([0, 0, 0.09], [0.06, 0.06, 0.035], B.propL, RUST);
  return f.build();
}
const disc = (f: Figure, r: number) => new THREE.CylinderGeometry(r, r, 0.04, f.near ? 12 : 7);

/** Behind a door of a shield, with a spear over the top of it. */
function boneguard(f: Figure): THREE.BufferGeometry {
  bones(f, 0.04);
  rags(f, WINE, WINE_DEEP, 0.7);
  const at = skull(f, 1.05), k = headScale(f) * 1.05;
  f.turned([[0, 0.16], [0.07, 0.145], [0.115, 0.09], [0.124, 0.02], [0.118, -0.04]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, OLD, { from: 0.75, arc: 4.78 });
  f.turned([[0, 0.162], [0.07, 0.148], [0.118, 0.092], [0.126, 0.055]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, OLD);
  f.limb(at(0, 0.15, 0.06), at(0, 0.2, -0.16), 0.03 * k, 0.02 * k, B.head, WINE);
  f.turned([[0.1, 1.55], [0.17, 1.5], [0.185, 1.38], [0.15, 1.24]], B.chest, OLD, { flat: 0.78 });
  const door = shape([[-0.27, 0.42], [0, 0.5], [0.27, 0.42], [0.27, -0.44], [0, -0.52], [-0.27, -0.44]]);
  f.plate(door, 0.045, B.propL, OLD, [0, 0, 0.05]);
  f.plate(shape([[-0.215, 0.35], [0, 0.42], [0.215, 0.35], [0.215, -0.37], [0, -0.44], [-0.215, -0.37]]), 0.03, B.propL, WINE, [0, 0, 0.075]);
  f.ball([0, 0.04, 0.1], [0.075, 0.085, 0.03], B.propL, BONE);
  f.rod([[0, -0.7, 0], [0, 1.15, 0]], 0.019, B.propR, WOOD).rod([[0, 1.12, 0], [0, 1.24, 0], [0, 1.46, 0]], [0.045, 0.016], B.propR, OLD, true);
  return f.build();
}

function bonebow(f: Figure): THREE.BufferGeometry {
  bones(f, 0.034);
  rags(f, MOSS_DEEP, SHROUD_DEEP, 0.66);
  skull(f, 1.04);
  const k = headScale(f) * 1.06;
  f.turned([[0.08, 1.6], [0.13, 1.56], [0.2, 1.48], [0.225, 1.35], [0.205, 1.355]], B.chest, MOSS, { flat: 0.8 });
  f.turned([[0.0, 0.17], [0.07, 0.15], [0.118, 0.09], [0.13, 0.02], [0.124, -0.09]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, MOSS, { from: 1.05, arc: Math.PI * 2 - 2.1 });
  f.limb([0.1, 1.06, -0.17], [-0.16, 1.42, -0.19], 0.05, 0.062, B.chest, WOOD);
  f.block([-0.24, 1.56, -0.2], [0.09, 0.12, 0.09], B.chest, BONE, [0, 0, 0.6]);
  const up: V3[] = [[0, 0.07, 0.012], [0, 0.26, -0.01], [0, 0.45, -0.085], [0, 0.62, -0.16]];
  for (const s of [1, -1]) {
    f.rod(up.map(([x, y, z]) => [x, y * s, z] as V3), 0.021, B.propL, BONE_DEEP);
    if (f.near) f.rod([[0, 0.62 * s, -0.16], [0, 0, 0]], 0.005, [B.propL, B.nock], BONE, false, [[-1, 0, 0], [0, -s, 0]]);
  }
  f.rod([[0, -0.02, 0], [0, 0.62, 0]], 0.011, B.arrow, WOOD).rod([[0, 0.62, 0], [0, 0.74, 0]], 0.022, B.arrow, STEEL, true);
  return f.build();
}

/** Calls others out of the ground: antlers, a long shroud, and a staff with a cold fire on it. */
function gravecaller(f: Figure): THREE.BufferGeometry {
  bones(f, 0.034);
  f.turned([[0.13, 1.14], [0.142, 1.0], [0.19, 0.7], [0.25, 0.34], [0.3, 0.1], [0.28, 0.1]], B.skirt, SHROUD, { flat: 0.9 });
  f.turned([[0.284, 0.17], [0.297, 0.165], [0.309, 0.095], [0.29, 0.095]], B.skirt, COLD_TRIM, { flat: 0.9 });
  f.turned([[0.08, 1.61], [0.14, 1.57], [0.225, 1.49], [0.27, 1.34], [0.25, 1.345]], B.chest, SHROUD_DEEP, { flat: 0.82 });
  for (const [s, , e] of SIDES) f.turned([[0.05, 1.22], [0.066, 1.14], [0.11, 0.98], [0.09, 0.985]], e, SHROUD, { at: [s * ELBOW[0], 0, ELBOW[2]] });
  const at = skull(f, 1.12), k = headScale(f) * 1.12;
  for (const s of [-1, 1]) {
    f.limb(at(s * 0.06, 0.1, 0), at(s * 0.15, 0.26, -0.03), 0.022 * k, 0.018 * k, B.head, BONE_DEEP).limb(at(s * 0.15, 0.26, -0.03), at(s * 0.13, 0.44, -0.04), 0.018 * k, 0.005, B.head, BONE_DEEP);
    f.limb(at(s * 0.14, 0.24, -0.03), at(s * 0.27, 0.36, 0), 0.015 * k, 0.004, B.head, BONE_DEEP).limb(at(s * 0.1, 0.17, -0.02), at(s * 0.2, 0.18, 0.08), 0.015 * k, 0.004, B.head, BONE_DEEP);
  }
  f.rod([[0, -0.86, 0], [0.02, 0.2, 0], [0, 0.8, 0]], 0.024, B.propR, WOOD);
  for (let i = 0; i < 4; i++) { const a = i * 1.57; f.limb([0, 0.76, 0], [Math.sin(a) * 0.1, 0.92, Math.cos(a) * 0.1], 0.02, 0.008, B.propR, BONE_DEEP); }
  f.limb([0, 0.9, 0], [0, 1.16, 0], 0.085, 0.01, B.propR, COLD);
  return f.build();
}
const COLD_TRIM = cloth("#3fae9c");

/** Nothing under the shroud but two lights. */
function wraith(f: Figure): THREE.BufferGeometry {
  const k = headScale(f) * 1.1, PALE = cloth("#7f93b8"), DEEP = cloth("#4d5a85");
  f.turned([[0.05, 1.58], [0.16, 1.5], [0.18, 1.3], [0.13, 1.06]], B.chest, PALE, { flat: 0.78 });
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; f.sheet((u, v) => { const r = 0.13 + 0.1 * v, b = a + u * 0.5 * (1 - 0.75 * v); return [Math.sin(b) * r, 1.1 - v * (0.72 + 0.16 * (i % 2)), Math.cos(b) * r * 0.8 - 0.12 * v * v]; }, B.skirt, i % 2 ? PALE : DEEP, DEEP, 2, 4); }
  for (const [s, a, e] of SIDES) {
    f.limb(side(SHOULDER, s), side(ELBOW, s), 0.075, 0.066, a, PALE);
    f.turned([[0.05, 1.22], [0.07, 1.14], [0.12, 0.93], [0.09, 0.95]], e, PALE, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    f.limb(side(ELBOW, s, 0, -0.1), side(HAND, s), 0.03, 0.03, e, BONE);
  }
  f.ball([0, Y, 0], [0.09 * k, 0.11 * k, 0.09 * k], B.head, DARK);
  f.turned([[0.0, 0.2], [0.06, 0.175], [0.12, 0.1], [0.136, 0.0], [0.12, -0.13]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, PALE, { from: 0.8, arc: Math.PI * 2 - 1.6 });
  f.limb([0, Y + 0.16 * k, -0.05], [0, Y + 0.1 * k, -0.3 * k], 0.07 * k, 0.012, B.head, PALE);
  for (const s of [-1, 1]) f.ball([s * 0.04 * k, Y + 0.01, 0.088 * k], 0.024 * k, B.head, COLD);
  // A scythe.
  f.rod([[0, -0.8, 0], [0, 0.78, 0]], 0.022, B.propR, WOOD);
  f.plate(shape([[-0.03, 0.72], [0.05, 0.84], [0.32, 0.8], [0.56, 0.6], [0.34, 0.7], [0.08, 0.72]]), 0.025, B.propR, metal("#cfe3ea"));
  return f.build();
}

/** A knight in black plate, with a sword as long as a rattler is tall. */
function crypt(f: Figure): THREE.BufferGeometry {
  const k = headScale(f) * 0.86, at = (x: number, y: number, z: number): V3 => [x * k, 1.71 + y * k, z * k + 0.03];
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb(side(HIP, s), side(KNEE, s, 0.02), 0.105, 0.085, t, BLACK_DEEP).limb(side(KNEE, s, 0.02), side(ANKLE, s, 0.02, 0.02), 0.09, 0.072, n, BLACK);
    f.ball(side(KNEE, s, 0.02, 0, 0.04), [0.08, 0.08, 0.06], n, OLD);
    f.limb(side(ANKLE, s, 0.02, -0.02, -0.04), side(ANKLE, s, 0.02, -0.04, 0.16), 0.07, 0.05, foot, BLACK);
    f.limb(side(SHOULDER, s, 0.02), side(ELBOW, s, 0.02), 0.08, 0.066, a, BLACK_DEEP).limb(side(ELBOW, s, 0.01), side(HAND, s, 0, 0.05), 0.076, 0.062, e, BLACK);
    f.ball(side(HAND, s), 0.062, e, OLD);
    f.ball([s * 0.25, 1.53, -0.01], [0.14, 0.1, 0.15], B.chest, BLACK, [0, 0, s * -0.4]);
    f.limb([s * 0.28, 1.58, 0], [s * 0.37, 1.74, -0.02], 0.04, 0.005, B.chest, BONE);
  }
  f.turned([[0.13, 1.04], [0.16, 1.14], [0.2, 1.34], [0.19, 1.48], [0.1, 1.56]], B.chest, BLACK, { flat: 0.8 });
  f.ball([0, 1.36, 0.13], [0.05, 0.06, 0.03], B.chest, COLD);
  f.turned([[0.15, 1.04], [0.165, 1.05], [0.165, 1.1], [0.15, 1.11]], B.pelvis, OLD, { flat: 0.82 });
  skirt(f, WINE_DEEP, 0.62, 0.26);
  f.ball(at(0, 0, 0), [0.1 * k, 0.12 * k, 0.11 * k], B.head, BONE);
  f.turned([[0, 0.19], [0.07, 0.17], [0.125, 0.1], [0.138, 0.01], [0.13, -0.1]].map(([r, y]) => [r * k, 1.71 + y * k] as [number, number]), B.head, BLACK, { from: 0.5, arc: 5.28, at: [0, 0, 0.02] });
  for (const s of [-1, 1]) {
    f.ball(at(s * 0.042, 0.0, 0.105), 0.022 * k, B.head, COLD);
    f.limb(at(s * 0.1, 0.1, 0), at(s * 0.24, 0.16, 0), 0.036 * k, 0.028 * k, B.head, BONE).limb(at(s * 0.24, 0.16, 0), at(s * 0.27, 0.36, 0.03), 0.028 * k, 0.004, B.head, BONE);
  }
  const fall = (u: number, v: number): V3 => [u * (0.18 + 0.1 * v), 1.56 * (1 - v) + (0.36 + 0.08 * Math.abs(Math.sin(u * 7))) * v, -0.12 - 0.08 * Math.min(1, v * 5) - 0.08 * v];
  f.sheet(fall, (v) => (v < 0.5 ? B.cape : B.capeLow), WINE, WINE_DEEP, f.near ? 8 : 4, 5);
  f.rod([[0, 0.12, 0], [0, 1.3, 0], [0, 1.52, 0]], [0.075, 0.018], B.propR, metal("#a9bfd0"), true);
  f.rod([[-0.2, 0.1, 0], [0.2, 0.1, 0]], 0.03, B.propR, BLACK).rod([[0, -0.24, 0], [0, 0.1, 0]], 0.026, B.propR, WINE_DEEP);
  f.ball([0, 0.12, 0.02], 0.045, B.propR, COLD);
  return f.build();
}

const HAUNT: Partial<Pose> = { hip: [0, 1.06, 0], footR: [-0.1, 0.3, -0.24], footL: [0.1, 0.34, -0.3], toes: [40, 40, 0], skirt: [16, 0, 0] };
const DRIFT: Pose = { ...STAND, ...HAUNT, chest: [14, 0, 0], head: [-8, 0, 0], handR: [-0.3, 1.24, 0.3], aimR: [0.35, 0.82, 0.2], handL: [0.28, 1.3, 0.36] };
/** It has no legs to run with: it leans, and is there. */
const FLOAT: Drill = {
  parade: DRIFT, guard: DRIFT, run: {},
  attack: (g) => keyed(g, [
    [0, {}],
    [0.5, { chest: [-10, -40, 0], handR: [-0.42, 1.62, -0.2], aimR: [-0.5, 0.7, -0.5], hip: [0, 1.12, -0.16] }],
    [0.62, { chest: [30, 40, 0], handR: [0.1, 1.2, 0.56], aimR: [0.9, 0.1, 0.4], hip: [0, 0.98, 0.3] }, true],
    [1, g],
  ]),
};
const wraithKit = () => {
  const kit = kitOf(wraith, FLOAT);
  return { ...kit, clips: { ...kit.clips, run: kit.clips.guard } };
};
/** Shield up, spear over it, and a slow advance. */
const WALL: Drill = {
  ...DRILL.sword,
  guard: { ...DRILL.sword.guard, handL: [0.06, 1.12, 0.4], faceL: [0, 0, 1], handR: [-0.32, 1.42, 0.02], aimR: [0.1, 0.12, 0.98] },
  run: { handL: [0.06, 1.14, 0.38], faceL: [0, 0, 1], handR: [-0.32, 1.4, 0.04], aimR: [0.08, 0.3, 0.95] },
  attack: (g) => keyed(g, [[0, {}], [0.34, { handR: [-0.36, 1.5, -0.24], chest: [0, -26, 0] }], [0.46, { handR: [-0.12, 1.42, 0.42], chest: [16, 14, 0], hip: [0, 0.86, 0.12] }, true], [1, g]]),
};
export const skeletons = {
  rattler: () => kitOf(rattler, DRILL.sword),
  boneguard: () => kitOf(boneguard, WALL),
  bonebow: () => kitOf(bonebow, DRILL.archer),
  gravecaller: () => kitOf(gravecaller, DRILL.mage),
  wraith: wraithKit,
  crypt: () => kitOf(crypt, SMASH),
};
