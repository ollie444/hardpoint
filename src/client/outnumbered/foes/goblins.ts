// The goblin host: grunts by the hundred, slingers, bombers who are a danger to everyone, shamans who ward the rest, and
// ogres. They share the soldiers' skeleton, drawn smaller and hunched, or much larger.

import * as THREE from "three";
import { B, ELBOW, HAND, KNEE, SHOULDER, STAND, keyed, type Pose, type V3 } from "../../pixel3d/skeleton";
import { CUTS, DRILL, IRON, LEATHER, SIDES, STEEL, arms, belt, cloth, headScale, kitOf, legs, metal, shape, side, skirt, torso, wide, type Drill, type Figure, type Paint } from "../../pixel3d/soldiers";

const GREEN = cloth("#7cb342"), GREEN_DEEP = cloth("#548232"), MOSS = cloth("#8f9c3c"), MOSS_DEEP = cloth("#646f2c");
const RAG = cloth("#8a4b2a"), RAG_DEEP = cloth("#5f3222"), RED = cloth("#c8382c"), RED_DEEP = cloth("#8c2430"), HIDE = cloth("#4b2f28"), BONE = cloth("#eee2c0"), INK = cloth("#241c2e"), YELLOW = cloth("#ffd93b"), WOOD = cloth("#94602f"), PLUM = cloth("#7a3f8f"), PLUM_DEEP = cloth("#4f2a66");
const RUST = metal("#a9826a");
export const bright = (h: string): Paint => ({ ...cloth(h), mat: 3 });

const Y = 1.72;
/** A big flat head on a short neck: long ears, a long nose and yellow eyes. */
function head(f: Figure, skin: Paint, deep: Paint, big = 1.24, ear = 1): (x: number, y: number, z: number) => V3 {
  const k = headScale(f) * big, at = (x: number, y: number, z: number): V3 => [x * k, Y + y * k, z * k + 0.03];
  f.limb([0, 1.48, 0.02], [0, 1.6, 0.03], 0.055, 0.05, B.chest, skin);
  f.ball(at(0, 0.01, 0), [0.115 * k, 0.095 * k, 0.108 * k], B.head, skin);
  f.ball(at(0, -0.055, 0.03), [0.088 * k, 0.055 * k, 0.085 * k], B.head, skin);
  f.limb(at(0, 0.0, 0.1), at(0, -0.045, 0.2), 0.026 * k, 0.012 * k, B.head, deep);
  for (const s of [-1, 1]) {
    f.limb(at(s * 0.09, 0.02, -0.01), at(s * 0.25 * ear, 0.1, -0.07), 0.042 * k, 0.006, B.head, skin);
    f.ball(at(s * 0.047, 0.022, 0.093), f.near ? [0.02 * k, 0.018 * k, 0.014 * k] : [0.03 * k, 0.026 * k, 0.02 * k], B.head, YELLOW);
    if (f.near) f.fine(0.03).ball(at(s * 0.045, 0.02, 0.108), 0.007 * k, B.head, INK).fine();
  }
  if (f.near) for (const s of [-1, 1]) f.limb(at(s * 0.04, -0.075, 0.105), at(s * 0.045, -0.045, 0.115), 0.01 * k, 0.004, B.head, BONE);
  return at;
}
function bandolier(f: Figure, paint: Paint): void {
  if (f.near) f.rod([[-0.17, 1.47, 0.09], [0, 1.27, 0.135], [0.14, 1.1, 0.1]], [0.03, 0.012], B.chest, paint);
}

/** Grunt: a ragged tunic, one iron shoulder, a cleaver and a plank for a shield. */
function grunt(f: Figure): THREE.BufferGeometry {
  legs(f, RAG_DEEP, GREEN, GREEN_DEEP, 0.07);
  torso(f, RAG, 1);
  skirt(f, RAG, 0.76, 0.2);
  belt(f, HIDE);
  arms(f, GREEN, GREEN, GREEN_DEEP, 0.052);
  bandolier(f, HIDE);
  f.ball([-SHOULDER[0], 1.515, -0.005], [0.1, 0.07, 0.1], B.chest, IRON, [0, 0, 0.32]);
  const at = head(f, GREEN, GREEN_DEEP), k = headScale(f) * 1.24;
  // An iron cap with a strap of red.
  f.turned([[0, 0.125], [0.06, 0.115], [0.102, 0.075], [0.118, 0.03]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, IRON);
  f.limb(at(0, 0.12, 0), at(0, 0.21, -0.03), 0.022 * k, 0.03 * k, B.head, RED);
  // Cleaver: a broad blade along +y.
  f.plate(shape([[-0.02, 0.1], [0.075, 0.12], [0.1, 0.52], [0.05, 0.6], [-0.02, 0.56]]), 0.028, B.propR, RUST);
  f.rod([[0, -0.1, 0], [0, 0.12, 0]], 0.022, B.propR, HIDE);
  f.block([0, 0, 0.06], [0.3, 0.38, 0.035], B.propL, WOOD, [0, 0, 0.12], 0.2);
  f.block([0, 0, 0.08], [0.32, 0.05, 0.02], B.propL, IRON, [0, 0, 0.12], 0.2);
  if (f.near) f.ball([0, 0, 0.09], [0.05, 0.05, 0.03], B.propL, IRON);
  return f.build();
}

/** Slinger: a hood, a pouch of stones and a short bow. */
function slinger(f: Figure): THREE.BufferGeometry {
  legs(f, GREEN, GREEN, HIDE, 0.06);
  torso(f, MOSS, 0.98);
  skirt(f, MOSS, 0.8, 0.18);
  belt(f, HIDE);
  arms(f, GREEN, LEATHER, GREEN_DEEP, 0.05);
  f.turned([[0.08, 1.6], [0.14, 1.56], [0.21, 1.48], [0.235, 1.36], [0.215, 1.365]], B.chest, MOSS_DEEP, { flat: 0.8 });
  const at = head(f, GREEN, GREEN_DEEP, 1.2, 1.1), k = headScale(f) * 1.2;
  f.turned([[0.0, 0.15], [0.07, 0.13], [0.12, 0.07], [0.13, 0.0], [0.122, -0.08]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, MOSS_DEEP, { from: 1.05, arc: Math.PI * 2 - 2.1 });
  f.limb(at(0, 0.1, -0.07), at(0, 0.03, -0.24), 0.07 * k, 0.02 * k, B.head, MOSS_DEEP);
  f.ball([0.17, 0.98, -0.02], [0.07, 0.09, 0.07], B.skirt, LEATHER);
  const up: V3[] = [[0, 0.06, 0.012], [0, 0.22, -0.02], [0, 0.38, -0.1], [0, 0.47, -0.15]];
  for (const s of [1, -1]) {
    f.rod(up.map(([x, y, z]) => [x, y * s, z] as V3), 0.02, B.propL, BONE);
    if (f.near) f.rod([[0, 0.47 * s, -0.15], [0, 0, 0]], 0.005, [B.propL, B.nock], BONE, false, [[-1, 0, 0], [0, -s, 0]]);
  }
  f.rod([[0, -0.02, 0], [0, 0.6, 0]], 0.011, B.arrow, WOOD).rod([[0, 0.6, 0], [0, 0.72, 0]], 0.022, B.arrow, STEEL, true);
  return f.build();
}

/** Bomber: a barrel of a bomb held overhead, and goggles for all the good they do. */
function bomber(f: Figure): THREE.BufferGeometry {
  legs(f, RED_DEEP, GREEN, HIDE, 0.074);
  torso(f, RED, 1.04);
  skirt(f, RED_DEEP, 0.82, 0.18);
  belt(f, HIDE);
  arms(f, GREEN, HIDE, GREEN_DEEP, 0.055);
  bandolier(f, YELLOW);
  const at = head(f, GREEN, GREEN_DEEP, 1.22, 1.05), k = headScale(f) * 1.22;
  f.turned([[0.112, 0.02], [0.13, 0.03], [0.13, 0.075], [0.11, 0.085]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, HIDE);
  for (const s of [-1, 1]) f.ball(at(s * 0.05, 0.05, 0.115), [0.036 * k, 0.036 * k, 0.02 * k], B.head, metal("#f3c04a"));
  // The bomb, held between both hands above the head; it hangs from the right one.
  f.ball([0.24, 0.16, 0], [0.25, 0.25, 0.25], B.propR, cloth("#332c3f"));
  f.turned([[0.255, 0.13], [0.262, 0.16], [0.255, 0.19]], B.propR, RED, { at: [0.24, 0, 0] });
  f.limb([0.24, 0.4, 0], [0.3, 0.54, 0], 0.03, 0.02, B.propR, BONE);
  f.ball([0.31, 0.57, 0], 0.06, B.propR, bright("#ffb52e"));
  return f.build();
}

/** Shaman: a horned skull for a mask, feathers, and a staff hung with charms. */
function shaman(f: Figure): THREE.BufferGeometry {
  for (const [s, , , , n, foot] of SIDES) {
    f.limb([s * 0.092, 0.3, 0], side([0.092, 0.09, 0], s), 0.05, 0.042, n, GREEN);
    f.limb(side([0.092, 0.09, 0], s, 0, -0.025, -0.03), side([0.092, 0.09, 0], s, 0, -0.045, 0.14), 0.05, 0.034, foot, GREEN_DEEP);
  }
  torso(f, PLUM, 1.02);
  f.turned([[0.126, 1.12], [0.14, 1.0], [0.19, 0.7], [0.25, 0.32], [0.23, 0.32]], B.skirt, PLUM, { flat: 0.9 });
  f.turned([[0.235, 0.4], [0.246, 0.39], [0.258, 0.31], [0.24, 0.31]], B.skirt, BONE, { flat: 0.9 });
  belt(f, BONE);
  arms(f, GREEN, GREEN, GREEN_DEEP, 0.052);
  f.turned([[0.08, 1.61], [0.14, 1.57], [0.22, 1.49], [0.26, 1.36], [0.24, 1.365]], B.chest, PLUM_DEEP, { flat: 0.82 });
  for (let i = 0; i < 7; i++) { const a = -1.5 + i * 0.5; f.limb([Math.sin(a) * 0.23, 1.4, Math.cos(a) * 0.19], [Math.sin(a) * 0.27, 1.26, Math.cos(a) * 0.23], 0.026, 0.008, B.chest, i % 2 ? RED : BONE); }
  const at = head(f, GREEN, GREEN_DEEP, 1.2, 1.15), k = headScale(f) * 1.2;
  f.ball(at(0, 0.07, 0.02), [0.112 * k, 0.085 * k, 0.12 * k], B.head, BONE);
  f.ball(at(0, 0.02, 0.12), [0.06 * k, 0.045 * k, 0.06 * k], B.head, BONE);
  for (const s of [-1, 1]) {
    f.limb(at(s * 0.09, 0.1, 0), at(s * 0.2, 0.16, 0.02), 0.032 * k, 0.026 * k, B.head, BONE).limb(at(s * 0.2, 0.16, 0.02), at(s * 0.22, 0.32, 0.05), 0.026 * k, 0.006, B.head, BONE);
    f.limb(at(s * 0.03, 0.12, -0.08), at(s * 0.09, 0.32, -0.2), 0.03 * k, 0.012, B.head, s < 0 ? RED : YELLOW);
  }
  f.rod([[0, -0.86, 0], [0.02, 0.3, 0], [0, 0.86, 0]], 0.024, B.propR, WOOD);
  f.ball([0, 0.97, 0], [0.09, 0.1, 0.1], B.propR, BONE);
  f.ball([0, 0.97, 0.06], [0.05, 0.05, 0.05], B.propR, bright("#8dff6a"));
  for (const s of [-1, 1]) f.limb([s * 0.03, 0.85, 0], [s * 0.12, 0.62, 0], 0.012, 0.03, B.propR, s < 0 ? RED : YELLOW);
  return f.build();
}

/** Ogre: a mountain of belly and forearms with a tree for a club. */
function ogre(f: Figure): THREE.BufferGeometry {
  const HIDE_SKIN = cloth("#a3a05a"), SKIN_DEEP = cloth("#77743c"), k = headScale(f) * 0.92, at = (x: number, y: number, z: number): V3 => [x * k, 1.7 + y * k, z * k + 0.07];
  for (const [s, , , t, n, foot] of SIDES) {
    f.limb([s * 0.1, 1.0, 0], side(KNEE, s, 0.02), 0.125, 0.1, t, RAG_DEEP);
    f.limb(side(KNEE, s, 0.02), side([0.092, 0.09, 0], s, 0.02, 0.02), 0.1, 0.085, n, HIDE_SKIN);
    f.limb(side([0.092, 0.09, 0], s, 0.02, -0.02, -0.04), side([0.092, 0.09, 0], s, 0.03, -0.03, 0.16), 0.08, 0.07, foot, SKIN_DEEP);
  }
  f.ball([0, 1.16, 0.05], [0.25, 0.23, 0.23], B.chest, HIDE_SKIN);
  f.ball([0, 1.4, -0.01], [0.27, 0.19, 0.19], B.chest, HIDE_SKIN);
  f.turned([[0.2, 1.06], [0.235, 1.0], [0.25, 0.78], [0.225, 0.78]], B.skirt, RAG, { flat: 0.92 });
  f.turned([[0.22, 1.02], [0.246, 1.03], [0.246, 1.09], [0.22, 1.1]], B.pelvis, HIDE, { flat: 0.92 });
  f.ball([0, 1.06, 0.22], [0.075, 0.07, 0.04], B.pelvis, BONE);
  for (const [s, a, e] of SIDES) {
    f.limb(side(SHOULDER, s, 0.04), side(ELBOW, s, 0.03), 0.105, 0.085, a, HIDE_SKIN);
    f.limb(side(ELBOW, s, 0.02), side(HAND, s, 0, 0.05), 0.092, 0.075, e, HIDE_SKIN);
    f.turned([[0.085, 1.1], [0.105, 1.09], [0.1, 1.0], [0.08, 0.99]], e, IRON, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    f.ball(side(HAND, s), [0.075, 0.08, 0.08], e, SKIN_DEEP);
  }
  f.ball([-0.25, 1.54, 0], [0.15, 0.1, 0.15], B.chest, IRON, [0, 0, 0.4]);
  for (const [x, y] of [[-0.33, 1.62], [-0.22, 1.68]]) f.limb([x, y - 0.06, 0], [x - 0.05, y + 0.09, 0], 0.035, 0.004, B.chest, BONE);
  f.ball(at(0, 0, 0), [0.115 * k, 0.11 * k, 0.115 * k], B.head, HIDE_SKIN);
  f.ball(at(0, -0.07, 0.04), [0.115 * k, 0.06 * k, 0.1 * k], B.head, HIDE_SKIN);
  f.ball(at(0, 0.0, 0.12), [0.034 * k, 0.034 * k, 0.03 * k], B.head, SKIN_DEEP);
  f.block(at(0, 0.045, 0.1), [0.17 * k, 0.03 * k, 0.05 * k], B.head, SKIN_DEEP);
  for (const s of [-1, 1]) {
    f.limb(at(s * 0.055, -0.06, 0.13), at(s * 0.065, 0.01, 0.15), 0.02 * k, 0.005, B.head, BONE);
    f.ball(at(s * 0.045, 0.02, 0.115), 0.016 * k, B.head, YELLOW);
    f.limb(at(s * 0.1, 0.02, 0), at(s * 0.17, 0.05, -0.02), 0.03 * k, 0.012 * k, B.head, HIDE_SKIN);
  }
  f.limb(at(0, 0.1, -0.03), at(0, 0.24, -0.1), 0.04 * k, 0.03 * k, B.head, INK);
  // The club, along +y: a trunk with spikes.
  f.limb([0, -0.24, 0], [0, 0.34, 0], 0.045, 0.06, B.propR, WOOD).limb([0, 0.34, 0], [0, 1.02, 0], 0.075, 0.13, B.propR, WOOD);
  f.turned([[0.115, 0.62], [0.13, 0.63], [0.135, 0.72], [0.12, 0.73]], B.propR, IRON);
  for (let i = 0; i < 6; i++) { const a = i * 1.05, y = 0.78 + (i % 2) * 0.14; f.limb([Math.sin(a) * 0.1, y, Math.cos(a) * 0.1], [Math.sin(a) * 0.22, y + 0.03, Math.cos(a) * 0.22], 0.03, 0.004, B.propR, STEEL); }
  return f.build();
}

/** The one who got away with the treasury, so far. */
export function gildedBody(f: Figure): THREE.BufferGeometry {
  const GILT = metal("#f7c948"), SACK = cloth("#b98a4c");
  legs(f, PLUM_DEEP, GREEN, GILT, 0.07);
  torso(f, PLUM, 1.02);
  skirt(f, PLUM, 0.78, 0.2);
  belt(f, GILT);
  arms(f, GREEN, GILT, GREEN_DEEP, 0.052);
  const at = head(f, GREEN, GREEN_DEEP, 1.26, 1.2), k = headScale(f) * 1.26;
  f.turned([[0.09, 0.07], [0.105, 0.075], [0.115, 0.14], [0.1, 0.14]].map(([r, y]) => [r * k, Y + y * k] as [number, number]), B.head, GILT);
  for (let i = 0; i < 5; i++) { const a = i * 1.257; f.limb(at(Math.sin(a) * 0.105, 0.12, Math.cos(a) * 0.1), at(Math.sin(a) * 0.12, 0.2, Math.cos(a) * 0.115), 0.02 * k, 0.005, B.head, GILT); }
  // The sack: bigger than its owner.
  f.ball([0.02, 1.34, -0.42], [0.36, 0.42, 0.34], B.chest, SACK).limb([-0.05, 1.68, -0.32], [-0.12, 1.84, -0.22], 0.12, 0.06, B.chest, SACK);
  for (const [x, y, z] of [[-0.1, 1.82, -0.3], [0.06, 1.78, -0.36], [-0.02, 1.86, -0.22]]) f.ball([x, y, z], [0.07, 0.07, 0.07], B.chest, bright("#ffd84a"));
  return f.build();
}

// ---- how they move ----

const HUNCH: Partial<Pose> = { hip: [0, 0.8, 0], chest: [20, -8, 0], head: [-16, 14, 0], footR: [-0.2, 0.09, -0.16], footL: [0.17, 0.09, 0.2] };
const crouched = (d: Drill): Drill => {
  const g: Pose = { ...d.guard, ...HUNCH };
  return { ...d, guard: g, parade: { ...d.parade, hip: [0, 0.88, 0], chest: [14, 0, 0], head: [-10, 0, 0], ...wide }, run: { ...d.run, chest: [20, 0, 0], head: [-16, 0, 0] }, attack: () => d.attack(g) };
};
const OVER: Partial<Pose> = { handR: [-0.2, 1.98, 0.08], aimR: [0, 1, 0], faceR: [0, 0, 1], handL: [0.2, 1.98, 0.08] };
const BOMB: Drill = {
  parade: { ...STAND, ...OVER }, guard: { ...STAND, ...wide, ...OVER, hip: [0, 0.88, 0] }, run: { ...OVER },
  attack: (g) => keyed(g, [[0, {}], [0.4, { handR: [-0.2, 2.0, -0.12], handL: [0.2, 2.0, -0.12], chest: [-14, 0, 0] }], [0.6, { handR: [-0.12, 1.3, 0.55], handL: [0.12, 1.3, 0.55], chest: [26, 0, 0] }, true], [1, g]]),
};
/** Two hands to one great weapon: hauled up slowly, brought down hard, and slow to lift again. */
export const SMASH: Drill = {
  parade: { ...STAND, ...wide, hip: [0, 0.92, 0], handR: [-0.34, 1.0, 0.16], aimR: [-0.1, 0.92, -0.3], handL: [0.36, 0.98, 0.1] },
  guard: { ...STAND, footR: [-0.24, 0.09, -0.16], footL: [0.2, 0.09, 0.2], hip: [0, 0.86, 0], hipRot: [4, -16, 0], chest: [12, -10, 0], head: [-10, 22, 0], handR: [-0.3, 1.06, 0.14], aimR: [-0.25, 0.9, -0.3], handL: [0.36, 1.04, 0.24] },
  run: { chest: [8, 0, 0], handR: [-0.36, 1.1, 0.1], aimR: [-0.2, 0.86, -0.42], handL: [0.36, 1.05, 0.12] },
  attack: (g) => keyed(g, [
    [0, {}],
    [0.42, { hip: [0, 0.95, -0.12], chest: [-20, 0, 0], head: [8, 0, 0], handR: [-0.08, 1.98, -0.2], aimR: [0, 0.35, -0.94], handL: [0.1, 1.9, -0.16], cape: [4, 0, 0] }],
    [0.55, { hip: [0, 0.96, -0.12], handR: [-0.08, 2.0, -0.22] }],
    [0.62, { hip: [0, 0.72, 0.18], chest: [40, 0, 0], head: [-30, 0, 0], handR: [-0.06, 0.95, 0.56], aimR: [0, -0.2, 0.98], handL: [0.08, 1.0, 0.5], footL: [0.2, 0.09, 0.42], cape: [40, 20, 0] }, true],
    [0.82, {}],
    [1, g],
  ]),
};

export const goblins = {
  grunt: () => kitOf(grunt, crouched(DRILL.sword)),
  slinger: () => kitOf(slinger, crouched(DRILL.archer)),
  bomber: () => kitOf(bomber, BOMB),
  shaman: () => kitOf(shaman, crouched(DRILL.mage)),
  ogre: () => kitOf(ogre, SMASH),
};
export { CUTS };
