// The instanced models other than soldiers: trees, rocks, tufts and rubble. All are built here from primitives, so
// there are no asset files.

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
  /** 1 broadleaf, 2 conifer: speckled foliage. */
  leaf?: number;
  rot?: RGB;
}

export class ModelBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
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
    for (let i = 0; i < g.attributes.position.count; i++) {
      this.col.push(...look.col);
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
    set("aMat", this.mat, 2);
    return g;
  }
}

/** One model drawn many times. Set `count` to 0, `put` each one, then `flush`. It can come in several cuts, finest first. */
export class Instances {
  readonly cuts: THREE.InstancedBufferGeometry[];
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly pos: Float32Array;
  readonly rot: Float32Array;
  readonly tint: Float32Array;
  readonly anim: Float32Array;
  count = 0;
  /** How many of them, put first, are in view; the rest only cast shadows into it. */
  seen = 0;
  private shared: THREE.InstancedBufferAttribute[] = [];

  constructor(model: THREE.BufferGeometry | THREE.BufferGeometry[], readonly capacity: number) {
    this.cuts = (Array.isArray(model) ? model : [model]).map((m) => {
      const g = new THREE.InstancedBufferGeometry().setIndex(m.index);
      for (const [name, a] of Object.entries(m.attributes)) g.setAttribute(name, a);
      return g;
    });
    this.geometry = this.cuts[0];
    const add = (name: string) => {
      const array = new Float32Array(capacity * 4), shared = new THREE.InstancedBufferAttribute(array, 4).setUsage(THREE.DynamicDrawUsage);
      for (const g of this.cuts) g.setAttribute(name, shared);
      this.shared.push(shared);
      return array;
    };
    this.pos = add("iPos");
    this.rot = add("iRot");
    this.tint = add("iTint");
    this.anim = add("iAnim");
  }

  /** `foe`: 1 for a soldier whose contour is to be drawn in red. */
  put(p: { x: number; y: number; z: number }, scale: number, q: { x: number; y: number; z: number; w: number }, tint: RGB, glow = 0, seed = 0, frame = 0, charge = 0, foe = 0): void {
    if (this.count >= this.capacity) return;
    const i = this.count++ * 4, { pos, rot, tint: t, anim } = this;
    pos[i] = p.x; pos[i + 1] = p.y; pos[i + 2] = p.z; pos[i + 3] = scale;
    rot[i] = q.x; rot[i + 1] = q.y; rot[i + 2] = q.z; rot[i + 3] = q.w;
    t[i] = tint[0]; t[i + 1] = tint[1]; t[i + 2] = tint[2]; t[i + 3] = glow;
    anim[i] = frame; anim[i + 1] = charge; anim[i + 2] = foe; anim[i + 3] = seed;
  }

  /** Send this frame's instances, and no more of the buffers than they fill. */
  flush(seen = this.count): void {
    this.seen = seen;
    for (const g of this.cuts) g.instanceCount = this.count;
    if (this.count) for (const a of this.shared) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
  }
}

const WHITE: RGB = [1, 1, 1];
const LIGHT: RGB = [1.12, 1.12, 1.12];
const DARK: RGB = [0.62, 0.6, 0.66];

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
