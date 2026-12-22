// The instanced models: soldiers of six to eight boxes, trees, rocks, tufts, arrows and rubble. All are built here
// from primitives, so there are no asset files.

import * as THREE from "three";

export type RGB = [number, number, number];
export const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;

/** A small seeded generator: the scene is the same on every load. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Look {
  col: RGB;
  /** 1 takes the unit's own colour. */
  tint?: number;
  /** 0 body, 1 and 2 legs, 3 weapon arm, 4 shield arm, 5 head: swung in the vertex shader. */
  part?: number;
  pivot?: RGB;
  /** 1 broadleaf, 2 conifer: speckled foliage. */
  leaf?: number;
  rot?: RGB;
}

export class ModelBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private rig: number[] = [];
  private mat: number[] = [];

  box(at: RGB, size: RGB, look: Look): this {
    return this.add(new THREE.BoxGeometry(...size), at, look);
  }

  add(geometry: THREE.BufferGeometry, at: RGB, look: Look): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (look.rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...look.rot)));
    g.translate(...at);
    g.computeVertexNormals(); // non-indexed, so every face stays flat
    this.pos.push(...(g.attributes.position.array as Float32Array));
    this.nrm.push(...(g.attributes.normal.array as Float32Array));
    const pivot = look.pivot ?? [0, 0, 0];
    for (let i = 0; i < g.attributes.position.count; i++) {
      this.col.push(...look.col);
      this.rig.push(...pivot, look.part ?? 0);
      this.mat.push(look.tint ?? 0, look.leaf ?? 0);
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const set = (name: string, data: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
    set("position", this.pos, 3);
    set("normal", this.nrm, 3);
    set("aCol", this.col, 3);
    set("aRig", this.rig, 4);
    set("aMat", this.mat, 2);
    return g;
  }
}

/** One model drawn many times. Write the arrays, set `count`, call `flush`. */
export class Instances {
  readonly geometry = new THREE.InstancedBufferGeometry();
  readonly pos: Float32Array;
  readonly rot: Float32Array;
  readonly tint: Float32Array;
  readonly anim: Float32Array;
  count = 0;

  constructor(model: THREE.BufferGeometry, readonly capacity: number) {
    for (const [name, a] of Object.entries(model.attributes)) this.geometry.setAttribute(name, a);
    const add = (name: string) => {
      const array = new Float32Array(capacity * 4);
      this.geometry.setAttribute(name, new THREE.InstancedBufferAttribute(array, 4).setUsage(THREE.DynamicDrawUsage));
      return array;
    };
    this.pos = add("iPos");
    this.rot = add("iRot");
    this.tint = add("iTint");
    this.anim = add("iAnim");
  }

  put(p: { x: number; y: number; z: number }, scale: number, q: { x: number; y: number; z: number; w: number }, tint: RGB, glow = 0, phase = 0, walk = 0, attack = 0, seed = 0): void {
    if (this.count >= this.capacity) return;
    const i = this.count++ * 4;
    this.pos.set([p.x, p.y, p.z, scale], i);
    this.rot.set([q.x, q.y, q.z, q.w], i);
    this.tint.set([tint[0], tint[1], tint[2], glow], i);
    this.anim.set([phase, walk, attack, seed], i);
  }

  flush(): void {
    this.geometry.instanceCount = this.count;
    for (const n of ["iPos", "iRot", "iTint", "iAnim"]) this.geometry.attributes[n].needsUpdate = true;
  }
}

export type UnitType = "sword" | "pike" | "archer" | "mage";
export const UNIT_TYPES: UnitType[] = ["sword", "pike", "archer", "mage"];
export const UNIT_TINT: Record<UnitType, RGB> = {
  sword: hex("#eda024"),
  pike: hex("#d8372f"),
  archer: hex("#3b74e0"),
  mage: hex("#9a45d6"),
};

const WHITE: RGB = [1, 1, 1];
const LIGHT: RGB = [1.12, 1.12, 1.12];
const DARK: RGB = [0.62, 0.6, 0.66];
const BOOT = hex("#2b2030");
const LEG = hex("#4a3a40");
const SKIN = hex("#e0a37a");
const STEEL = hex("#dfe6ee");
const WOOD = hex("#7a4a26");
const BONE = hex("#f1e6cc");
const LEATHER = hex("#8a5530");
const BOW = hex("#e2b06a");

/**
 * About 1.9 units tall. Three things make a dozen pixels read as a person: a big helmet, a dark gap under it, and
 * long dark legs with ground showing between them. Everything thin is at least 0.15 wide so that it never falls
 * between two pixels.
 */
export function soldierModel(type: UnitType): THREE.BufferGeometry {
  const m = new ModelBuilder();
  const hipL: RGB = [-0.18, 0.72, 0], hipR: RGB = [0.18, 0.72, 0];
  const armR: RGB = [0.4, 1.16, 0], armL: RGB = [-0.4, 1.16, 0];
  if (type === "mage") {
    m.add(new THREE.CylinderGeometry(0.24, 0.48, 1.14, 6), [0, 0.6, 0], { col: WHITE, tint: 1 });
    m.box([0, 0.76, 0], [0.6, 0.13, 0.56], { col: BONE });
  } else {
    m.box([-0.18, 0.4, 0], [0.17, 0.66, 0.2], { col: LEG, part: 1, pivot: hipL });
    m.box([0.18, 0.4, 0], [0.17, 0.66, 0.2], { col: LEG, part: 2, pivot: hipR });
    m.box([-0.18, 0.09, 0.06], [0.22, 0.18, 0.36], { col: BOOT, part: 1, pivot: hipL });
    m.box([0.18, 0.09, 0.06], [0.22, 0.18, 0.36], { col: BOOT, part: 2, pivot: hipR });
    m.box([0, 1.0, 0], [0.58, 0.44, 0.4], { col: WHITE, tint: 1 });
    m.box([0, 0.75, 0], [0.6, 0.12, 0.42], { col: BOOT });
  }
  // The gap: shadow all round, with a scrap of face at the front.
  m.box([0, 1.29, 0], [0.4, 0.18, 0.4], { col: BOOT });
  m.box([0, 1.3, 0.2], [0.34, 0.16, 0.08], { col: SKIN });
  const sleeve = type === "sword" ? LEATHER : type === "pike" ? hex("#8f8b98") : DARK;
  for (const side of [3, 4]) m.box([side === 3 ? 0.4 : -0.4, 0.97, 0.03], [0.17, 0.44, 0.22], { col: sleeve, tint: sleeve === DARK ? 1 : 0, part: side, pivot: side === 3 ? armR : armL });
  if (type === "sword") {
    m.box([0, 1.56, 0], [0.6, 0.4, 0.6], { col: LIGHT, tint: 1 });
    m.box([0, 1.82, -0.05], [0.17, 0.2, 0.62], { col: hex("#fff3d2") });
    m.box([0.44, 1.0, 0.5], [0.16, 0.2, 1.05], { col: STEEL, part: 3, pivot: armR, rot: [-0.6, 0, 0] });
    m.add(new THREE.CylinderGeometry(0.4, 0.4, 0.15, 8), [-0.52, 0.98, 0.16], { col: hex("#b4452c"), part: 4, pivot: armL, rot: [Math.PI / 2, -0.7, 0] });
    m.box([-0.58, 0.98, 0.24], [0.2, 0.2, 0.2], { col: BONE, part: 4, pivot: armL });
  } else if (type === "pike") {
    m.box([0, 1.54, 0], [0.58, 0.34, 0.58], { col: LIGHT, tint: 1 });
    m.add(new THREE.ConeGeometry(0.28, 0.36, 4), [0, 1.86, 0], { col: STEEL });
    m.box([0.44, 1.65, 0.18], [0.15, 3.1, 0.15], { col: WOOD, part: 3, pivot: armR });
    m.add(new THREE.ConeGeometry(0.2, 0.5, 4), [0.44, 3.4, 0.18], { col: STEEL, part: 3, pivot: armR });
  } else if (type === "archer") {
    m.box([0, 1.54, -0.02], [0.56, 0.36, 0.58], { col: LIGHT, tint: 1 });
    m.add(new THREE.ConeGeometry(0.34, 0.4, 4), [0, 1.86, -0.12], { col: WHITE, tint: 1, rot: [-0.35, 0, 0] });
    m.box([0.12, 1.12, -0.3], [0.2, 0.62, 0.2], { col: WOOD, rot: [0, 0, 0.3] });
    m.box([0.2, 1.46, -0.3], [0.2, 0.15, 0.2], { col: BONE });
    m.box([-0.44, 1.08, 0.46], [0.15, 0.62, 0.16], { col: BOW, part: 4, pivot: armL });
    m.box([-0.44, 1.52, 0.34], [0.15, 0.42, 0.16], { col: BOW, part: 4, pivot: armL, rot: [-0.55, 0, 0] });
    m.box([-0.44, 0.64, 0.34], [0.15, 0.42, 0.16], { col: BOW, part: 4, pivot: armL, rot: [0.55, 0, 0] });
  } else {
    m.add(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 8), [0, 1.43, 0], { col: DARK, tint: 1 });
    m.add(new THREE.ConeGeometry(0.34, 0.84, 6), [0, 1.86, -0.05], { col: LIGHT, tint: 1, rot: [-0.18, 0, 0] });
    m.box([0.44, 1.05, 0.22], [0.15, 2.0, 0.15], { col: WOOD, part: 3, pivot: armR });
    m.add(new THREE.IcosahedronGeometry(0.24, 0), [0.44, 2.18, 0.22], { col: hex("#ffd76a"), part: 3, pivot: armR });
  }
  return m.build();
}

export function coniferModel(): THREE.BufferGeometry {
  const m = new ModelBuilder().box([0, 0.6, 0], [0.55, 1.4, 0.55], { col: hex("#5a3524") });
  const tiers: [number, number, number][] = [[2.3, 2.9, 2.0], [1.9, 2.6, 3.7], [1.45, 2.3, 5.3], [1.0, 2.1, 6.8], [0.55, 1.9, 8.2]];
  for (const [r, h, y] of tiers) m.add(new THREE.ConeGeometry(r, h, 9), [0, y, 0], { col: WHITE, leaf: 2 });
  return m.build();
}

export function broadleafModel(birch: boolean): THREE.BufferGeometry {
  const m = new ModelBuilder();
  const trunk = birch ? hex("#e9e4ee") : hex("#6b4228");
  m.add(new THREE.CylinderGeometry(0.2, 0.34, birch ? 5 : 3.4, 6), [0, birch ? 2.4 : 1.6, 0], { col: trunk });
  if (birch) for (const y of [1, 2, 3.1]) m.box([0.06, y, 0.1], [0.5, 0.16, 0.45], { col: hex("#3b3144") });
  const blobs: [number, number, number, number][] = birch
    ? [[0, 5.4, 0, 1.5], [0.7, 4.5, 0.3, 1.1], [-0.7, 4.8, -0.2, 1.1], [0.1, 6.6, 0, 1.0]]
    : [[0, 4.6, 0, 2.0], [1.4, 4.0, 0.4, 1.4], [-1.3, 4.1, 0.5, 1.45], [0.2, 4.0, -1.3, 1.4], [0.1, 5.9, 0.1, 1.3], [0.2, 3.9, 1.4, 1.2]];
  for (const [x, y, z, r] of blobs) m.add(new THREE.IcosahedronGeometry(r, 1), [x, y, z], { col: WHITE, leaf: 1 });
  return m.build();
}

export function rockModel(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 0);
  g.scale(1.2, 0.72, 0.95);
  return new ModelBuilder().add(g, [0, 0.35, 0], { col: WHITE, tint: 1 }).build();
}

/** Two or three blades: a couple of pixels each. Lit like the ground, so they read as marks on it. */
export function tuftModel(): THREE.BufferGeometry {
  return new ModelBuilder()
    .box([-0.16, 0.22, 0], [0.13, 0.44, 0.13], { col: WHITE, tint: 1 })
    .box([0.06, 0.32, 0.08], [0.13, 0.64, 0.13], { col: LIGHT, tint: 1 })
    .box([0.26, 0.16, 0], [0.13, 0.32, 0.13], { col: DARK, tint: 1 })
    .build();
}

export const chunkModel = () => new ModelBuilder().add(new THREE.IcosahedronGeometry(0.5, 0), [0, 0, 0], { col: WHITE, tint: 1 }).build();

export const arrowModel = () =>
  new ModelBuilder()
    .box([0, 0, 0], [0.14, 0.14, 1.3], { col: WOOD })
    .box([0, 0, 0.75], [0.18, 0.18, 0.3], { col: STEEL })
    .build();
