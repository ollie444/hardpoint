// The great ones, one kind for each host. Each has a trick to it that is far easier to beat together: plates that only
// detonations break, a wall that has to be got round, two who will not stay dead apart, and a gaoler with a long chain.

import * as THREE from "three";
import { ANKLE, B, ELBOW, HAND, HIP, KNEE, SHOULDER, STAND, keyed, type V3 } from "../../pixel3d/skeleton";
import { DRILL, SIDES, cloth, headScale, kitOf, metal, shape, side, skirt, torso, wide, type Drill, type Figure } from "../../pixel3d/soldiers";
import { SMASH, bright } from "./goblins";

const Y = 1.72, IRON = metal("#5d6275"), IRON_DEEP = metal("#3b3f52"), STEEL = metal("#c4ccda"), GOLD = metal("#eabb52"), INK = cloth("#1f1a2b");

// ---- Ironhide ----

const HIDE = cloth("#5d8a6a"), HIDE_DEEP = cloth("#3f6350"), BELLY = cloth("#9db38a"), ROCK = cloth("#9a98a8"), ROCK_DEEP = cloth("#6d6b7d"), TURF = cloth("#7fae3c"), TUSK = cloth("#f1e6c4"), AMBER = bright("#ffc832");
/** A troll the size of a house. With its plates on it is mostly hill. */
const troll = (plated: boolean) => (f: Figure): THREE.BufferGeometry => {
  const k = headScale(f) * 0.86, at = (x: number, y: number, z: number): V3 => [x * k, 1.62 + y * k, z * k + 0.17];
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb(side(HIP, s, 0.03), side(KNEE, s, 0.04), 0.135, 0.105, t, HIDE).limb(side(KNEE, s, 0.04), side(ANKLE, s, 0.03, 0.02), 0.1, 0.09, n, HIDE_DEEP);
    f.block(side(ANKLE, s, 0.03, -0.03, 0.05), [0.19, 0.12, 0.29], foot, HIDE_DEEP, undefined, 0.4);
    for (const x of [-0.06, 0, 0.06]) f.ball(side(ANKLE, s, 0.03 + x, -0.06, 0.2), 0.026, foot, TUSK);
    f.limb(side(SHOULDER, s, 0.07), side(ELBOW, s, 0.08), 0.12, 0.1, a, HIDE).limb(side(ELBOW, s, 0.06), side(HAND, s, 0.03, 0.03), 0.112, 0.1, e, HIDE);
    f.ball(side(HAND, s, 0.03), [0.115, 0.12, 0.12], e, HIDE_DEEP);
    if (plated) {
      // A boulder on each shoulder with grass still on it, and slabs down the arms and shins.
      f.block([s * 0.33, 1.6, -0.02], [0.34, 0.24, 0.36], B.chest, ROCK, [0, 0.3 * s, s * -0.35], 0.35).block([s * 0.32, 1.72, -0.03], [0.26, 0.08, 0.28], B.chest, TURF, [0, 0.3 * s, s * -0.35], 0.4);
      f.limb([s * 0.4, 1.66, 0.04], [s * 0.54, 1.86, 0.02], 0.055, 0.008, B.chest, ROCK_DEEP);
      f.block(side(ELBOW, s, 0.12, -0.13, 0.02), [0.13, 0.27, 0.23], e, ROCK, undefined, 0.3).block(side(HAND, s, 0.05, -0.02, 0.05), [0.24, 0.15, 0.23], e, ROCK_DEEP, undefined, 0.35);
      f.block(side(KNEE, s, 0.05, -0.12, 0.09), [0.19, 0.3, 0.09], n, ROCK, undefined, 0.3);
    } else f.limb([s * 0.2, 1.62, -0.1], [s * 0.3, 1.74, -0.16], 0.045, 0.01, B.chest, HIDE_DEEP);
  }
  f.ball([0, 1.18, 0.06], [0.25, 0.24, 0.22], B.chest, BELLY).ball([0, 1.42, -0.04], [0.31, 0.21, 0.23], B.chest, HIDE);
  f.turned([[0.21, 1.05], [0.24, 0.98], [0.25, 0.78], [0.22, 0.78]], B.skirt, cloth("#6b4630"), { flat: 0.9 });
  f.turned([[0.225, 1.01], [0.25, 1.02], [0.25, 1.08], [0.225, 1.09]], B.pelvis, IRON_DEEP, { flat: 0.92 });
  if (plated) {
    f.block([0, 1.38, 0.19], [0.36, 0.24, 0.1], B.chest, ROCK, [-0.12, 0, 0], 0.3).block([0, 1.16, 0.25], [0.24, 0.17, 0.08], B.chest, ROCK_DEEP, [0.12, 0, 0], 0.3);
    // The ridge down its back.
    for (let i = 0; i < 4; i++) f.block([(i % 2 ? 1 : -1) * 0.05, 1.68 - i * 0.17, -0.24 - 0.02 * i], [0.34 - i * 0.04, 0.19, 0.2], B.chest, i % 2 ? ROCK_DEEP : ROCK, [0.5, i, 0], 0.35);
    f.block([0, 1.76, -0.2], [0.26, 0.06, 0.18], B.chest, TURF, [0.3, 0, 0], 0.4);
  } else for (let i = 0; i < 4; i++) f.ball([(i % 2 ? 1 : -1) * 0.1, 1.6 - i * 0.14, -0.2], [0.09, 0.06, 0.05], B.chest, HIDE_DEEP);
  f.ball(at(0, 0, 0), [0.12 * k, 0.1 * k, 0.12 * k], B.head, HIDE).ball(at(0, -0.075, 0.05), [0.125 * k, 0.062 * k, 0.1 * k], B.head, BELLY);
  f.block(at(0, 0.045, 0.1), [0.21 * k, 0.045 * k, 0.07 * k], B.head, plated ? ROCK : HIDE_DEEP, undefined, 0.3);
  f.ball(at(0, -0.01, 0.13), [0.036 * k, 0.036 * k, 0.034 * k], B.head, HIDE_DEEP);
  for (const s of [-1, 1]) {
    f.ball(at(s * 0.05, 0.012, 0.112), 0.02 * k, B.head, AMBER);
    f.limb(at(s * 0.075, -0.08, 0.13), at(s * 0.1, 0.05, 0.17), 0.028 * k, 0.005, B.head, TUSK);
    f.limb(at(s * 0.1, 0.01, 0), at(s * 0.21, 0.07, -0.05), 0.036 * k, 0.008, B.head, HIDE);
  }
  return f.build();
};
/** Both fists up over its head, and down. */
const POUND: Drill = {
  parade: { ...STAND, ...wide, hip: [0, 0.88, 0], chest: [18, 0, 0], head: [-14, 0, 0], handR: [-0.46, 0.84, 0.22], handL: [0.46, 0.84, 0.22] },
  guard: { ...STAND, footR: [-0.26, 0.09, -0.12], footL: [0.26, 0.09, 0.16], hip: [0, 0.82, 0], chest: [22, 0, 0], head: [-16, 0, 0], handR: [-0.5, 0.86, 0.28], handL: [0.5, 0.86, 0.28] },
  run: { chest: [30, 0, 0], head: [-18, 0, 0], handR: [-0.46, 0.8, 0.3], handL: [0.46, 0.8, 0.3] },
  attack: (g) => keyed(g, [
    [0, {}],
    [0.4, { hip: [0, 0.98, -0.1], chest: [-24, 0, 0], head: [10, 0, 0], handR: [-0.2, 2.06, -0.08], handL: [0.2, 2.06, -0.08] }],
    [0.54, { hip: [0, 1.0, -0.1], chest: [-26, 0, 0], handR: [-0.2, 2.1, -0.12], handL: [0.2, 2.1, -0.12] }],
    [0.62, { hip: [0, 0.66, 0.16], chest: [58, 0, 0], head: [-34, 0, 0], handR: [-0.2, 0.5, 0.66], handL: [0.2, 0.5, 0.66] }, true],
    [0.86, {}],
    [1, g],
  ]),
};

// ---- Bastion ----

const CRIMSON = cloth("#b3283f"), CRIMSON_DEEP = cloth("#741b34");
/** A knight as wide as a gate, behind something very like one. */
function bastion(f: Figure): THREE.BufferGeometry {
  const k = headScale(f) * 0.88;
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb(side(HIP, s, 0.02), side(KNEE, s, 0.03), 0.12, 0.096, t, IRON).limb(side(KNEE, s, 0.03), side(ANKLE, s, 0.02, 0.02), 0.098, 0.08, n, STEEL);
    f.ball(side(KNEE, s, 0.03, 0, 0.05), [0.085, 0.085, 0.06], n, GOLD);
    f.block(side(ANKLE, s, 0.02, -0.03, 0.05), [0.16, 0.12, 0.28], foot, IRON, undefined, 0.3);
    f.limb(side(SHOULDER, s, 0.05), side(ELBOW, s, 0.04), 0.096, 0.078, a, IRON).limb(side(ELBOW, s, 0.03), side(HAND, s, 0, 0.05), 0.088, 0.07, e, STEEL);
    f.ball(side(HAND, s), 0.068, e, IRON_DEEP);
    // Layered shoulders, rimmed with gold.
    for (let i = 0; i < 3; i++) f.ball([s * (0.27 + i * 0.035), 1.58 - i * 0.07, -0.01], [0.17 - i * 0.012, 0.085, 0.18 - i * 0.01], B.chest, i === 1 ? STEEL : IRON, [0, 0, s * (-0.35 - i * 0.12)]);
    f.limb([s * 0.2, 1.67, 0.1], [s * 0.2, 1.67, -0.12], 0.024, 0.024, B.chest, GOLD);
  }
  torso(f, STEEL, 1.4);
  f.block([0, 1.36, 0.17], [0.28, 0.26, 0.05], B.chest, IRON, [-0.08, 0, 0], 0.25).block([0, 1.37, 0.2], [0.05, 0.2, 0.03], B.chest, GOLD, [-0.08, 0, 0]).block([0, 1.4, 0.2], [0.16, 0.045, 0.03], B.chest, GOLD, [-0.08, 0, 0]);
  skirt(f, CRIMSON, 0.58, 0.3);
  f.turned([[0.292, 0.63], [0.306, 0.62], [0.314, 0.57], [0.296, 0.57]], B.skirt, GOLD, { flat: 0.84 });
  f.turned([[0.17, 1.02], [0.19, 1.04], [0.19, 1.12], [0.17, 1.14]], B.pelvis, IRON_DEEP, { flat: 0.84 });
  // A great helm with a crest of battlements.
  f.turned([[0, 0.2], [0.1, 0.19], [0.135, 0.13], [0.142, 0], [0.134, -0.14], [0.09, -0.16]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, STEEL);
  f.block([0, Y + 0.02 * k, 0.13 * k], [0.19 * k, 0.034 * k, 0.05 * k], B.head, INK).block([0, Y - 0.06 * k, 0.142 * k], [0.035 * k, 0.15 * k, 0.03 * k], B.head, GOLD);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; f.block([Math.sin(a) * 0.115 * k, Y + 0.21 * k, Math.cos(a) * 0.115 * k], [0.055 * k, 0.08 * k, 0.055 * k], B.head, i % 2 ? GOLD : IRON, [0, a, 0]); }
  const fall = (u: number, v: number): V3 => [u * (0.2 + 0.13 * v), 1.58 * (1 - v) + 0.26 * v, -0.17 - 0.07 * Math.min(1, v * 5) - 0.1 * v + 0.02 * v * Math.cos(u * 9)];
  f.sheet(fall, (v) => (v < 0.5 ? B.cape : B.capeLow), CRIMSON, CRIMSON_DEEP, f.near ? 9 : 4, 5);
  // The shield: taller than a man, banded, with a tower on it.
  f.plate(shape([[-0.36, 0.62], [0.36, 0.62], [0.38, -0.5], [0, -0.72], [-0.38, -0.5]]), 0.07, B.propL, IRON_DEEP, [0, 0, 0.08]);
  f.plate(shape([[-0.31, 0.57], [0.31, 0.57], [0.33, -0.46], [0, -0.66], [-0.33, -0.46]]), 0.05, B.propL, CRIMSON, [0, 0, 0.12]);
  f.block([0, -0.02, 0.155], [0.07, 1.16, 0.03], B.propL, GOLD).block([0, 0.36, 0.155], [0.62, 0.06, 0.03], B.propL, GOLD).block([0, -0.3, 0.155], [0.63, 0.06, 0.03], B.propL, GOLD);
  f.block([0, 0.05, 0.18], [0.22, 0.26, 0.05], B.propL, STEEL);
  for (const x of [-0.085, 0, 0.085]) f.block([x, 0.21, 0.18], [0.05, 0.07, 0.05], B.propL, STEEL);
  for (const [x, y] of [[-0.27, 0.5], [0.27, 0.5], [-0.28, -0.42], [0.28, -0.42]]) f.ball([x, y, 0.15], 0.034, B.propL, GOLD);
  // A flanged mace.
  f.rod([[0, -0.26, 0], [0, 0.62, 0]], 0.03, B.propR, cloth("#5a3a28")).ball([0, 0.72, 0], 0.09, B.propR, IRON);
  for (let i = 0; i < 6; i++) { const a = i * 1.047; f.block([Math.sin(a) * 0.1, 0.72, Math.cos(a) * 0.1], [0.03, 0.22, 0.13], B.propR, STEEL, [0, a, 0]); }
  f.limb([0, 0.8, 0], [0, 0.95, 0], 0.035, 0.005, B.propR, GOLD);
  return f.build();
}
/** Shield first; then the rest of it. */
const RAM: Drill = {
  ...DRILL.sword,
  parade: { ...STAND, ...wide, hip: [0, 0.92, 0], handL: [0.1, 1.02, 0.36], faceL: [0, 0, 1], handR: [-0.42, 1.0, 0.1], aimR: [-0.1, 0.95, 0.1] },
  guard: { ...DRILL.sword.guard, hip: [0, 0.86, 0], handL: [0.06, 1.08, 0.42], faceL: [0, 0, 1], handR: [-0.42, 1.2, 0.02], aimR: [-0.2, 0.95, 0.1] },
  run: { chest: [12, 0, 0], handL: [0.06, 1.08, 0.4], faceL: [0, 0, 1], handR: [-0.42, 1.16, 0.0], aimR: [-0.2, 0.95, -0.1] },
  attack: (g) => keyed(g, [
    [0, {}],
    [0.44, { hip: [0, 0.76, -0.26], hipRot: [0, 34, 0], chest: [22, 20, 0], head: [-12, -40, 0], handL: [0.12, 1.0, 0.24], handR: [-0.5, 1.3, -0.3] }],
    [0.58, { hip: [0, 0.74, -0.3] }],
    [0.64, { hip: [0, 0.82, 0.3], hipRot: [6, -14, 0], chest: [26, -20, 0], head: [-16, 20, 0], handL: [0, 1.14, 0.68], footL: [0.2, 0.09, 0.5], handR: [-0.5, 1.1, -0.3], cape: [60, 0, 0] }, true],
    [0.86, {}],
    [1, g],
  ]),
};

// ---- Gravebound ----

const BONE = cloth("#ece4cd"), BONE_DEEP = cloth("#b9ab90"), COLD = bright("#5ff5d8"), NIGHT = cloth("#2f3a63"), NIGHT_DEEP = cloth("#1b2140"), PALL = cloth("#4d5f94"), OLD = metal("#8a94ad");
/** A dead king with a scythe, half in the ground still and holding the other half's hand. */
function gravebound(f: Figure): THREE.BufferGeometry {
  const k = headScale(f) * 0.9, at = (x: number, y: number, z: number): V3 => [x * k, 1.75 + y * k, z * k + 0.02];
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb(side(HIP, s), side(KNEE, s), 0.06, 0.05, t, BONE_DEEP).limb(side(KNEE, s), side(ANKLE, s, 0, 0.02), 0.052, 0.04, n, BONE).block(side(ANKLE, s, 0, -0.04, 0.05), [0.1, 0.07, 0.24], foot, BONE_DEEP);
    f.limb(side(SHOULDER, s, 0.02), side(ELBOW, s), 0.11, 0.1, a, NIGHT);
    f.turned([[0.1, 1.24], [0.13, 1.18], [0.16, 1.02], [0.13, 1.02]], e, NIGHT, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    f.limb(side(ELBOW, s), side(HAND, s, 0, 0.05), 0.045, 0.036, e, BONE).ball(side(HAND, s), [0.052, 0.06, 0.055], e, BONE);
    // Bronze shoulders with a row of spines.
    f.ball([s * 0.24, 1.55, -0.01], [0.15, 0.09, 0.15], B.chest, OLD, [0, 0, s * -0.4]);
    for (let i = 0; i < 3; i++) f.limb([s * (0.2 + i * 0.07), 1.6 - i * 0.03, 0], [s * (0.24 + i * 0.1), 1.84 - i * 0.07, -0.03], 0.03, 0.004, B.chest, BONE);
  }
  // Ribs with a cold light between them.
  f.ball([0, 1.34, 0], [0.13, 0.19, 0.1], B.chest, COLD);
  for (let i = 0; i < 5; i++) f.turned([[0.15 - i * 0.008, 1.5 - i * 0.075], [0.17 - i * 0.008, 1.485 - i * 0.075], [0.15 - i * 0.008, 1.47 - i * 0.075]], B.chest, BONE, { flat: 0.78, from: 0.22, arc: 5.84 });
  f.limb([0, 1.55, 0.115], [0, 1.18, 0.11], 0.026, 0.02, B.chest, BONE_DEEP);
  f.turned([[0.14, 1.04], [0.17, 1.06], [0.17, 1.13], [0.14, 1.14]], B.pelvis, OLD, { flat: 0.82 }).ball([0, 1.09, 0.14], [0.06, 0.06, 0.03], B.pelvis, COLD);
  skirt(f, NIGHT, 0.6, 0.25);
  // Rags to the ground, in strips.
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, r = 0.24; f.sheet((x, v) => [Math.sin(a + x * 0.3) * (r + 0.07 * v), 0.64 - v * (0.36 + 0.14 * (i % 3)), Math.cos(a + x * 0.3) * (r * 0.86 + 0.07 * v)], B.skirt, i % 2 ? NIGHT : PALL, NIGHT_DEEP, 2, 2); }
  f.ball(at(0, 0.02, 0), [0.102 * k, 0.112 * k, 0.11 * k], B.head, BONE).block(at(0, -0.09, 0.04), [0.11 * k, 0.07 * k, 0.12 * k], B.head, BONE, undefined, 0.4);
  for (const s of [-1, 1]) f.ball(at(s * 0.043, 0.01, 0.092), [0.034 * k, 0.034 * k, 0.022 * k], B.head, INK).ball(at(s * 0.043, 0.01, 0.108), 0.018 * k, B.head, COLD);
  // The crown, taller in front.
  f.turned([[0.104, 0.06], [0.122, 0.062], [0.124, 0.1], [0.106, 0.1]].map(([r, y]) => [r * k, 1.75 + y * k] as [number, number]), B.head, GOLD, { at: [0, 0, 0.02] });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, tall = 0.12 + 0.07 * Math.max(0, Math.cos(a)); f.limb(at(Math.sin(a) * 0.113, 0.09, Math.cos(a) * 0.113), at(Math.sin(a) * 0.15, 0.09 + tall, Math.cos(a) * 0.15), 0.026 * k, 0.004, B.head, GOLD); }
  f.ball(at(0, 0.09, 0.125), 0.024 * k, B.head, COLD);
  const fall = (u: number, v: number): V3 => [u * (0.18 + 0.14 * v), 1.58 * (1 - v) + (0.18 + 0.12 * Math.abs(Math.sin(u * 8))) * v, -0.13 - 0.07 * Math.min(1, v * 5) - 0.12 * v];
  f.sheet(fall, (v) => (v < 0.5 ? B.cape : B.capeLow), PALL, NIGHT_DEEP, f.near ? 10 : 5, 5);
  // The scythe.
  f.rod([[0, -0.72, 0], [0, 0.5, 0], [0.03, 1.24, 0]], 0.028, B.propR, cloth("#4c3a4a")).ball([0.03, 1.22, 0], 0.055, B.propR, OLD);
  f.plate(shape([[0.02, 1.16], [0.3, 1.3], [0.58, 1.2], [0.8, 0.94], [0.56, 1.08], [0.3, 1.1], [0.04, 1.02]]), 0.035, B.propR, STEEL);
  f.plate(shape([[0.32, 1.12], [0.57, 1.1], [0.8, 0.94], [0.57, 1.05], [0.32, 1.07]]), 0.045, B.propR, COLD);
  return f.build();
}

// ---- the Warden ----

const SLAG = cloth("#5a3f5e"), SLAG_DEEP = cloth("#38263f"), APRON = cloth("#7c3040"), APRON_DEEP = cloth("#4b1c2c"), LAVA = bright("#ff6a1c"), HOT = bright("#ffd23c");
/** The gaoler of the Burning Gate: a furnace for a head, keys, and forty feet of chain. */
function warden(f: Figure): THREE.BufferGeometry {
  const k = headScale(f) * 0.95, top = 1.72;
  for (const [s, a, e, t, n, foot] of SIDES) {
    f.limb(side(HIP, s, 0.02), side(KNEE, s, 0.03), 0.125, 0.1, t, SLAG_DEEP).limb(side(KNEE, s, 0.03), side(ANKLE, s, 0.02, 0.02), 0.1, 0.08, n, IRON_DEEP);
    f.block(side(ANKLE, s, 0.02, -0.03, 0.05), [0.17, 0.12, 0.28], foot, IRON, undefined, 0.3);
    f.limb(side(SHOULDER, s, 0.06), side(ELBOW, s, 0.06), 0.112, 0.092, a, SLAG).limb(side(ELBOW, s, 0.04), side(HAND, s, 0.01, 0.04), 0.1, 0.085, e, SLAG);
    f.ball(side(HAND, s), [0.085, 0.09, 0.09], e, SLAG_DEEP);
    // Chain wound round both arms.
    for (let i = 0; i < 4; i++) f.turned([[0.1, 1.18 - i * 0.055], [0.118, 1.17 - i * 0.055], [0.1, 1.155 - i * 0.055]], e, i % 2 ? STEEL : IRON, { at: [s * (ELBOW[0] + 0.025), 0, ELBOW[2]] });
    f.ball([s * 0.28, 1.54, -0.02], [0.15, 0.11, 0.16], B.chest, IRON, [0, 0, s * -0.35]).limb([s * 0.32, 1.6, -0.02], [s * 0.46, 1.74, -0.04], 0.04, 0.005, B.chest, STEEL);
  }
  f.ball([0, 1.2, 0.04], [0.23, 0.22, 0.2], B.chest, SLAG).ball([0, 1.43, -0.01], [0.28, 0.18, 0.2], B.chest, SLAG);
  // A leather apron, scorched, and a ring of keys.
  f.sheet((u, v) => [u * (0.19 + 0.05 * v), 1.42 - v * 0.98, 0.22 + 0.05 * Math.sin(v * 2.6)], B.chest, APRON, APRON_DEEP, 4, 5);
  f.turned([[0.22, 1.0], [0.245, 0.98], [0.255, 0.72], [0.23, 0.72]], B.skirt, APRON_DEEP, { flat: 0.92 });
  f.turned([[0.225, 1.02], [0.258, 1.03], [0.258, 1.1], [0.225, 1.11]], B.pelvis, IRON, { flat: 0.95 }).ball([0, 1.065, 0.25], [0.06, 0.06, 0.03], B.pelvis, GOLD);
  for (let i = 0; i < 3; i++) f.limb([0.2 + i * 0.03, 1.02, 0.16], [0.2 + i * 0.05, 0.82, 0.18], 0.013, 0.013, B.skirt, GOLD).ball([0.2 + i * 0.05, 0.81, 0.18], 0.026, B.skirt, GOLD);
  // Links across the chest.
  for (let i = 0; i < 7; i++) f.ball([-0.22 + i * 0.075, 1.58 - i * 0.07, 0.17 + 0.05 * Math.sin(i * 0.5)], [0.036, 0.028, 0.02], B.chest, i % 2 ? STEEL : IRON, [0, 0, 0.8]);
  // The cage, with fire in it.
  f.ball([0, top, 0.04], [0.095 * k, 0.12 * k, 0.095 * k], B.head, LAVA).ball([0, top - 0.02 * k, 0.07], [0.06 * k, 0.07 * k, 0.07 * k], B.head, HOT);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.39, x = Math.sin(a), z = Math.cos(a); f.limb([x * 0.12 * k, top - 0.14 * k, z * 0.12 * k + 0.04], [x * 0.13 * k, top + 0.08 * k, z * 0.13 * k + 0.04], 0.015 * k, 0.015 * k, B.head, IRON_DEEP).limb([x * 0.13 * k, top + 0.08 * k, z * 0.13 * k + 0.04], [x * 0.03, top + 0.2 * k, z * 0.03 + 0.04], 0.015 * k, 0.015 * k, B.head, IRON_DEEP); }
  for (const y of [-0.14, 0.07]) f.turned([[0.118, y - 0.014], [0.142, y - 0.01], [0.142, y + 0.012], [0.118, y + 0.016]].map(([r, h]) => [r * k, top + h * k] as [number, number]), B.head, IRON, { at: [0, 0, 0.04] });
  f.limb([0, top + 0.18 * k, 0.04], [0, top + 0.3 * k, 0.04], 0.03, 0.02, B.head, IRON);
  // A hook on the end of the chain, and the loops of the rest.
  for (let i = 0; i < 6; i++) f.ball([0.01 * (i % 2 ? 1 : -1), 0.02 + i * 0.075, 0], [i % 2 ? 0.034 : 0.022, 0.046, i % 2 ? 0.022 : 0.034], B.propR, i % 2 ? STEEL : IRON);
  f.rod([[0, 0.46, 0], [0, 0.66, 0], [0.06, 0.82, 0], [0.2, 0.86, 0], [0.29, 0.74, 0], [0.25, 0.6, 0]], [0.036, 0.012], B.propR, STEEL).ball([0, 0.47, 0], 0.05, B.propR, IRON);
  return f.build();
}
/** Round, round, and out. */
const FLING: Drill = {
  parade: { ...STAND, ...wide, hip: [0, 0.9, 0], chest: [8, 0, 0], handR: [-0.44, 0.96, 0.18], aimR: [0, -0.95, 0.2], handL: [0.44, 0.9, 0.14] },
  guard: { ...STAND, footR: [-0.24, 0.09, -0.18], footL: [0.22, 0.09, 0.2], hip: [0, 0.86, 0], chest: [14, -14, 0], head: [-8, 14, 0], handR: [-0.46, 1.24, 0.1], aimR: [-0.3, -0.8, 0.3], handL: [0.4, 1.1, 0.34] },
  run: { chest: [18, 0, 0], handR: [-0.44, 1.08, 0.16], aimR: [-0.1, -0.9, -0.2], handL: [0.42, 1.02, 0.24] },
  attack: (g) => keyed(g, [
    [0, {}],
    [0.16, { chest: [-6, -40, 0], handR: [-0.52, 1.9, -0.1], aimR: [-0.9, 0.3, 0] }],
    [0.28, { handR: [-0.46, 1.96, -0.1], aimR: [0, 0.3, -0.95] }],
    [0.4, { handR: [-0.46, 1.96, -0.1], aimR: [0.95, 0.3, 0] }],
    [0.52, { hip: [0, 0.86, -0.16], chest: [-12, -48, 0], handR: [-0.54, 1.84, -0.24], aimR: [-0.6, 0.4, -0.7] }],
    [0.6, { hip: [0, 0.76, 0.24], chest: [30, 34, 0], head: [-16, -30, 0], handR: [-0.04, 1.4, 0.72], aimR: [0, 0, 1], handL: [0.5, 1.1, -0.1], footL: [0.2, 0.09, 0.44] }, true],
    [0.82, {}],
    [1, g],
  ]),
};

export const greats = {
  ironhide: () => kitOf(troll(true), POUND),
  barehide: () => kitOf(troll(false), POUND),
  bastion: () => kitOf(bastion, RAM),
  gravebound: () => kitOf(gravebound, SMASH),
  warden: () => kitOf(warden, FLING),
};
