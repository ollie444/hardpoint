// Things that stand among the enemy and can be hit like them: kegs, what calls each host up, wagons, and one goblin
// with more gold than sense.

import * as THREE from "three";
import { B, STAND, type V3 } from "../../pixel3d/skeleton";
import { DRILL, IRON, STEEL, cloth, kitOf, metal, shape, type Drill, type Figure } from "../../pixel3d/soldiers";
import { bright, gildedBody } from "./goblins";

const WOOD = cloth("#7a4a2c"), WOOD_DEEP = cloth("#573320"), PLANK = cloth("#94602f"), BONE = cloth("#eee2c0"), RED = cloth("#c8382c"), INK = cloth("#241c2e"), GOLD = metal("#eabb52");
const STONE = cloth("#7d7b88"), STONE_DEEP = cloth("#55535f"), COLD = bright("#5ff5d8"), GREEN = bright("#a6ff5a"), LAVA = bright("#ff6a1c"), HOT = bright("#ffd23c"), COAL = cloth("#33232e");
const still: Drill = { parade: STAND, guard: STAND, run: {}, attack: (g) => () => g };
const P = B.pelvis;

function keg(f: Figure): THREE.BufferGeometry {
  f.turned([[0, 0.02], [0.3, 0.02], [0.37, 0.22], [0.39, 0.45], [0.37, 0.68], [0.3, 0.88], [0, 0.88]], P, WOOD, { sides: 12 });
  for (const y of [0.18, 0.72]) f.turned([[0.355, y - 0.045], [0.4, y - 0.04], [0.4, y + 0.04], [0.355, y + 0.045]], P, IRON, { sides: 12 });
  f.turned([[0.385, 0.36], [0.405, 0.37], [0.405, 0.54], [0.385, 0.55]], P, RED, { sides: 12 });
  f.limb([0, 0.86, 0], [0.08, 1.06, 0], 0.03, 0.022, P, BONE).ball([0.1, 1.1, 0], 0.06, P, HOT);
  return f.build();
}
/** Three faces, one on another, none of them friendly. */
function totem(f: Figure): THREE.BufferGeometry {
  f.turned([[0.3, 0], [0.34, 0.1], [0.3, 0.24]], P, WOOD_DEEP, { sides: 10 });
  const FACES = [cloth("#7fae3c"), RED, cloth("#d99a2b")];
  FACES.forEach((paint, i) => {
    const y = 0.5 + i * 0.6, w = 0.29 - i * 0.03;
    f.block([0, y, 0], [w * 2, 0.56, w * 1.9], P, i % 2 ? WOOD : PLANK, undefined, 0.2);
    f.block([0, y + 0.18, w * 0.96], [w * 1.9, 0.1, 0.1], P, paint).block([0, y - 0.02, w], [0.1, 0.18, 0.12], P, paint);
    for (const s of [-1, 1]) {
      f.ball([s * w * 0.48, y + 0.07, w * 0.95], [0.07, 0.06, 0.05], P, GREEN);
      f.limb([s * w * 0.4, y - 0.2, w * 0.98], [s * w * 0.4, y - 0.08, w * 1.06], 0.035, 0.008, P, BONE);
    }
    f.block([0, y - 0.2, w * 0.94], [w * 1.2, 0.09, 0.06], P, INK);
  });
  for (const s of [-1, 1]) f.limb([s * 0.2, 1.72, 0], [s * 0.72, 2.02, 0], 0.07, 0.02, P, BONE).limb([s * 0.22, 1.1, 0], [s * 0.6, 1.2, 0], 0.07, 0.03, P, RED);
  f.limb([0, 1.98, 0], [0, 2.5, 0], 0.03, 0.02, P, WOOD_DEEP).ball([0, 2.3, 0.02], [0.13, 0.12, 0.13], P, BONE);
  return f.build();
}
function obelisk(f: Figure): THREE.BufferGeometry {
  f.block([0, 0.14, 0], [1.1, 0.28, 0.9], P, STONE_DEEP, undefined, 0.15).block([0, 0.38, 0], [0.8, 0.24, 0.66], P, STONE, undefined, 0.15);
  f.add(new THREE.CylinderGeometry(0.17, 0.36, 2, 4, 1), P, STONE, [0, 1.46, 0], [0, Math.PI / 4, 0]).add(new THREE.ConeGeometry(0.18, 0.36, 4), P, STONE_DEEP, [0, 2.62, 0], [0, Math.PI / 4, 0]);
  for (let i = 0; i < 4; i++) f.block([0, 0.8 + i * 0.4, 0.235 - i * 0.032], [0.14 - (i % 2) * 0.06, 0.22, 0.05], P, COLD);
  for (const s of [-1, 1]) f.ball([s * 0.42, 0.62, 0.16], [0.13, 0.12, 0.13], P, BONE).ball([s * 0.42, 0.62, 0.28], [0.05, 0.05, 0.03], P, COLD);
  return f.build();
}
/** The King's war drum, under his colours. */
function drum(f: Figure): THREE.BufferGeometry {
  f.turned([[0.5, 0.28], [0.56, 0.4], [0.56, 0.95], [0.5, 1.05], [0, 1.08]], P, cloth("#2f4fa8"), { sides: 14 });
  for (const y of [0.42, 0.94]) f.turned([[0.55, y - 0.05], [0.6, y - 0.04], [0.6, y + 0.04], [0.55, y + 0.05]], P, GOLD, { sides: 14 });
  f.turned([[0, 1.1], [0.52, 1.09], [0.54, 1.03]], P, BONE, { sides: 14 });
  for (const a of [0.8, 2.36, 3.93, 5.5]) f.limb([Math.sin(a) * 0.62, 0, Math.cos(a) * 0.62], [Math.sin(a) * 0.5, 0.5, Math.cos(a) * 0.5], 0.05, 0.05, P, WOOD_DEEP);
  f.rod([[0, 0.2, -0.62], [0, 3, -0.62]], 0.045, P, WOOD_DEEP).ball([0, 3.05, -0.62], 0.09, P, GOLD).rod([[-0.5, 2.8, -0.6], [0.5, 2.8, -0.6]], 0.035, P, GOLD);
  f.sheet((u, v) => [u * 0.46, 2.78 - v * (1.25 + 0.16 * Math.abs(u)), -0.56 + 0.05 * Math.sin(v * 6)], P, cloth("#2f4fa8"), cloth("#1f3478"), 4, 5);
  f.block([0, 2.2, -0.5], [0.12, 0.7, 0.04], P, GOLD).block([0, 2.34, -0.5], [0.44, 0.12, 0.04], P, GOLD);
  return f.build();
}
/** A tear with something on the other side of it. */
function rift(f: Figure): THREE.BufferGeometry {
  for (const [x, z, h, a] of [[-0.5, 0, 1.9, 0.26], [0.5, 0.05, 2.2, -0.24], [-0.7, 0.2, 1.0, 0.5], [0.72, 0.2, 1.1, -0.46], [0, -0.3, 1.2, 0]]) f.add(new THREE.ConeGeometry(0.24, h, 5), P, COAL, [x, h / 2, z], [0, 0, a as number]);
  f.add(new THREE.OctahedronGeometry(0.42), P, LAVA, [0, 1.42, 0.05], undefined, [0.8, 2, 0.5]).add(new THREE.OctahedronGeometry(0.26), P, HOT, [0, 1.42, 0.2], undefined, [0.8, 2, 0.5]);
  for (let i = 0; i < 6; i++) { const a = i * 1.05; f.block([Math.sin(a) * 0.62, 0.06, Math.cos(a) * 0.55], [0.22, 0.12, 0.2], P, i % 2 ? LAVA : COAL, [0, a, 0]); }
  return f.build();
}
function wagon(f: Figure): THREE.BufferGeometry {
  f.block([0, 0.62, 0], [1.05, 0.14, 2], P, PLANK, undefined, 0.2);
  for (const s of [-1, 1]) {
    f.block([s * 0.52, 0.86, 0], [0.09, 0.42, 2], P, WOOD, [0, 0, s * -0.12], 0.2);
    for (const z of [-0.62, 0.62]) f.add(new THREE.CylinderGeometry(0.42, 0.42, 0.12, f.near ? 14 : 8), P, WOOD_DEEP, [s * 0.66, 0.42, z], [0, 0, Math.PI / 2]).add(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 6), P, IRON, [s * 0.68, 0.42, z], [0, 0, Math.PI / 2]);
  }
  // A tilt over hoops, and what is under it spilling out at the back.
  f.sheet((u, v) => { const a = u * 1.5; return [Math.sin(a) * 0.62, 1.0 + Math.cos(a) * 0.72, 0.95 - v * 1.7]; }, P, BONE, cloth("#b8a67e"), 8, 4);
  f.sheet((u, v) => { const a = u * 1.5; return [Math.sin(a) * 0.63, 1.0 + Math.cos(a) * 0.74, 0.3 - v * 0.34]; }, P, RED, RED, 8, 1);
  for (const [x, z] of [[-0.2, -0.86], [0.22, -0.8], [0, -0.95]] as const) f.ball([x, 0.9, z], [0.2, 0.18, 0.18], P, GOLD);
  f.rod([[-0.2, 0.6, 1], [-0.16, 0.5, 2]], 0.05, P, WOOD_DEEP).rod([[0.2, 0.6, 1], [0.16, 0.5, 2]], 0.05, P, WOOD_DEEP);
  f.plate(shape([[-0.2, 0.2], [0.2, 0.2], [0, -0.24]]), 0.05, P, STEEL, [0, 0.95, 1.05]);
  return f.build();
}

const fleeing: Drill = { ...DRILL.sword, run: { chest: [16, 0, 0], handR: [-0.2, 1.5, -0.24], aimR: [0, 1, 0], handL: [0.24, 1.36, 0.3] as V3 } };
export const things = {
  keg: () => kitOf(keg, still),
  totem: () => kitOf(totem, still),
  obelisk: () => kitOf(obelisk, still),
  drum: () => kitOf(drum, still),
  rift: () => kitOf(rift, still),
  wagon: () => kitOf(wagon, still),
  gilded: () => kitOf(gildedBody, fleeing),
};
