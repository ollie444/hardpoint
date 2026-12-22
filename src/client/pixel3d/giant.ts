// The giant: "THE CAIRN", a hunched walker of stacked standing stones, about seventeen soldiers tall. Its slabs are
// convex chunks hung on a small rig: a torso that leans and twists on the hips, and two-bone arms and legs. The one
// cyan in the whole scene belongs to it.

import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { hex, rng, type RGB } from "./models";

export const ENERGY = hex("#27d8f0");
const STONE = hex("#8f8c93");
const PALE = hex("#a8a299");
const SLATE = hex("#45414f");
const HIP_Y = 11.5;
const UPPER = 11, FORE = 12, THIGH = 6.6, SHIN = 6.6;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Giant {
  readonly root = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
  /** Where each hand is, and how far the body leans: the scene's script moves these. */
  readonly handL = V(-11.5, 4, 5);
  readonly handR = V(11.5, 4, 5);
  lean = 0.28;
  twist = 0;
  charge = 0;
  readonly core = V(0, 0, 0);
  /** The point the beam is burning, while it fires. */
  beamAt: THREE.Vector3 | null = null;
  readonly beam: THREE.Mesh;
  private torso = new THREE.Group();
  private arms: THREE.Group[][] = [];
  private legs: THREE.Group[][] = [];
  private feet: THREE.Group[] = [];
  /** How far each foot is from where it stands at rest: left, right. */
  readonly step = [V(0, 0, 0), V(0, 0, 0)];
  private crown: THREE.Mesh[] = [];
  private coreMesh: THREE.Mesh;
  private rand = rng(41);

  constructor(private material: THREE.Material) {
    this.root.add(this.torso);
    const t = this.torso;
    // Hips and spine, darker than the armour that hangs on them.
    this.slab(t, [9, 4.4, 6], [0, 0.6, 0], STONE);
    this.slab(t, [5, 8, 4], [0, 5, -0.4], SLATE);
    this.slab(t, [6.6, 3.2, 5.6], [0, 4.1, 0.6], PALE);
    // Chest: two plates with the core showing between them, and a wide back.
    this.slab(t, [6.4, 7.4, 4.6], [-4.5, 9.8, 2.2], STONE, [0, 0.22, 0.1]);
    this.slab(t, [6.4, 7.4, 4.6], [4.5, 9.8, 2.2], STONE, [0, -0.22, -0.1]);
    this.slab(t, [14.5, 8.6, 5], [0, 10.6, -2.6], SLATE);
    this.slab(t, [11, 5, 4.4], [0, 13.6, -4.4], PALE, [0.35, 0, 0]);
    this.slab(t, [3.6, 2.4, 3.6], [0, 14.6, 1.2], SLATE);
    this.coreMesh = this.glow(t, new THREE.IcosahedronGeometry(1.75, 2), [0, 9.7, 3.4]);
    // Shoulders.
    for (const s of [-1, 1]) {
      this.slab(t, [6.8, 5.4, 7], [s * 9.6, 13.2, -0.4], STONE, [0, 0, s * -0.22]);
      this.slab(t, [5.2, 2.8, 5.4], [s * 9.4, 16.3, -0.6], PALE, [0, 0.2, s * -0.3]);
      this.rune(t, [0.55, 2.4, 0.4], [s * 4.9, 10.6, 4.7], [0, s * -0.22, 0]);
      this.rune(t, [1.9, 0.55, 0.4], [s * 4.7, 8.9, 4.75], [0, s * -0.22, 0]);
    }
    // Head: a leaning lintel with one slit of an eye.
    this.slab(t, [5.4, 4.2, 4.6], [0, 17, 2.6], STONE, [0.12, 0, 0]);
    this.slab(t, [6.4, 1.9, 5.2], [0, 19.3, 2.2], PALE, [0.05, 0, 0]);
    this.rune(t, [3.3, 0.7, 0.5], [0, 17.2, 4.95], [0.12, 0, 0]);
    // A crown of standing stones adrift behind the shoulders.
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.36, h = 6.4 - Math.abs(i - 3) * 0.75;
      this.crown.push(this.slab(t, [2.5, h, 1.8], [Math.sin(a) * 13, 11.5 + Math.cos(a) * 10.5, -6.4], i % 2 ? PALE : STONE, [-0.12, 0, -a]));
    }
    for (let k = 0; k < 2; k++) this.arms.push([this.upperArm(), this.foreArm()]);
    for (let k = 0; k < 2; k++) {
      this.legs.push([this.thigh(), this.shin()]);
      const s = k ? 1 : -1;
      const foot = this.limb();
      this.feet.push(foot);
      this.slab(foot, [6.2, 2.6, 8.6], [s * 6.2, 1.2, 1.1], PALE, [0, s * 0.18, 0]);
      this.slab(foot, [4.6, 2, 5], [s * 6.2, 3, 0.2], STONE, [0, s * 0.18, 0]);
    }
    const beam = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1).toNonIndexed();
    beam.rotateX(Math.PI / 2);
    beam.translate(0, 0, 0.5);
    this.beam = this.mesh(beam, ENERGY, 1);
    this.beam.visible = false;
    this.pose(0);
  }

  private mesh(g: THREE.BufferGeometry, col: RGB, glow: number): THREE.Mesh {
    const n = g.attributes.position.count, c = new Float32Array(n * 4), s = new Float32Array(n), seed = this.rand() * 10;
    for (let i = 0; i < n; i++) {
      c.set([...col, glow], i * 4);
      s[i] = seed;
    }
    g.setAttribute("aCol", new THREE.BufferAttribute(c, 4));
    g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
    const m = new THREE.Mesh(g, this.material);
    m.frustumCulled = false;
    this.meshes.push(m);
    return m;
  }

  /** A rough-cut block: a box with uneven corners, each corner chipped off. */
  private slab(parent: THREE.Object3D, [w, h, d]: RGB, at: RGB, col: RGB, rot: RGB = [0, 0, 0]): THREE.Mesh {
    const pts: THREE.Vector3[] = [], r = this.rand, chip = Math.min(w, h, d) * 0.2;
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const c = V((x * w * (0.94 - r() * 0.13)) / 2, (y * h * (0.96 - r() * 0.1)) / 2, (z * d * (0.94 - r() * 0.13)) / 2);
      const k = chip * (0.5 + r() * 0.9);
      pts.push(V(c.x - x * k, c.y, c.z), V(c.x, c.y - y * k, c.z), V(c.x, c.y, c.z - z * k));
    }
    const m = this.mesh(new ConvexGeometry(pts), col, 0);
    m.position.set(...at);
    m.rotation.set(...rot);
    parent.add(m);
    return m;
  }

  private glow(parent: THREE.Object3D, g: THREE.BufferGeometry, at: RGB, rot: RGB = [0, 0, 0]): THREE.Mesh {
    const m = this.mesh(g, ENERGY, 1);
    m.position.set(...at);
    m.rotation.set(...rot);
    parent.add(m);
    return m;
  }

  private rune(parent: THREE.Object3D, size: RGB, at: RGB, rot: RGB): void {
    this.glow(parent, new THREE.BoxGeometry(...size), at, rot);
  }

  // Limbs are built along +y from the joint they hang on, with +z on the outside of the bend.
  private limb(): THREE.Group {
    const g = new THREE.Group();
    this.root.add(g);
    return g;
  }
  private upperArm(): THREE.Group {
    const g = this.limb();
    this.slab(g, [2.4, UPPER, 2.4], [0, UPPER / 2, 0], SLATE);
    this.slab(g, [4.6, 4.4, 4.8], [0, 4.6, 0.3], PALE);
    this.slab(g, [4, 3.2, 4.2], [0, 8.4, 0.2], STONE);
    this.glow(g, new THREE.IcosahedronGeometry(1.15, 1), [0, UPPER, 0]);
    return g;
  }
  private foreArm(): THREE.Group {
    const g = this.limb();
    this.slab(g, [2.2, FORE - 2, 2.2], [0, FORE / 2 - 1, 0], SLATE);
    this.slab(g, [5.4, 6.2, 5.6], [0, 5, 0.4], STONE);
    this.slab(g, [6.2, 2.2, 6.4], [0, 8.6, 0.3], PALE);
    this.slab(g, [6.4, 4.6, 6.2], [0, 11.6, 0.2], STONE);
    for (const x of [-2, 0, 2]) this.slab(g, [1.8, 3, 2.4], [x, 13.6, -2], SLATE, [-0.3, 0, 0]);
    this.rune(g, [0.5, 2.8, 0.4], [0, 5.2, -2.9], [0, 0, 0]);
    this.rune(g, [1.9, 0.5, 0.4], [0, 4.2, -2.9], [0, 0, 0]);
    return g;
  }
  private thigh(): THREE.Group {
    const g = this.limb();
    this.slab(g, [4.8, 6, 5.2], [0, 3.2, 0], STONE);
    this.glow(g, new THREE.IcosahedronGeometry(1.1, 1), [0, THIGH, 0]);
    return g;
  }
  private shin(): THREE.Group {
    const g = this.limb();
    this.slab(g, [2.6, SHIN, 2.6], [0, SHIN / 2, 0], SLATE);
    this.slab(g, [5, 4.6, 5.4], [0, 3, 0.4], PALE);
    return g;
  }

  private bend(pair: THREE.Group[], from: THREE.Vector3, to: THREE.Vector3, a: number, b: number, pole: THREE.Vector3): void {
    const dir = to.clone().sub(from), d = Math.min(dir.length(), a + b - 0.05);
    dir.normalize();
    const along = (a * a - b * b + d * d) / (2 * d), out = Math.sqrt(Math.max(0, a * a - along * along));
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const joint = from.clone().addScaledVector(dir, along).addScaledVector(side, out);
    const end = from.clone().addScaledVector(dir, d);
    this.aim(pair[0], from, joint, side);
    this.aim(pair[1], joint, end, side);
  }

  private aim(g: THREE.Group, from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3): void {
    const y = to.clone().sub(from).normalize(), x = y.clone().cross(out).normalize(), z = x.clone().cross(y);
    g.position.copy(from);
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }

  pose(t: number): void {
    const breathe = Math.sin(t * 1.3);
    this.torso.position.set(0, HIP_Y + breathe * 0.22 - Math.max(0, this.lean - 0.3) * 2.6, 0);
    this.torso.rotation.set(this.lean + breathe * 0.012, this.twist, 0, "YXZ");
    this.torso.updateMatrix();
    const at = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(this.torso.matrix);
    this.bend(this.arms[0], at(-10.4, 12.6, 0), this.handL, UPPER, FORE, V(-0.7, 0.1, -1));
    this.bend(this.arms[1], at(10.4, 12.6, 0), this.handR, UPPER, FORE, V(0.7, 0.1, -1));
    for (const [k, s] of [[0, -1], [1, 1]]) this.bend(this.legs[k], V(s * 4, this.torso.position.y - 0.5, 0), V(s * 6.2, 2.6, 0.2).add(this.step[k]), THIGH, SHIN, V(s * 0.35, 0, 1));
    this.feet.forEach((f, k) => f.position.copy(this.step[k]));
    this.crown.forEach((m, i) => {
      const a = (i - 3) * 0.36, lift = Math.sin(t * 1.1 + i * 0.9) * 0.35 + this.charge * 1.6;
      m.position.set(Math.sin(a) * (13 + lift), 11.5 + Math.cos(a) * (10.5 + lift), -6.4);
    });
    this.coreMesh.scale.setScalar(1 + 0.05 * Math.sin(t * 5) + this.charge * 0.5);
    this.root.updateMatrixWorld(true);
    this.coreMesh.getWorldPosition(this.core);
  }

  /** Lose the standing stones of its crown until `n` are left. Returns where those that went were. */
  shed(n: number): THREE.Vector3[] {
    return this.crown.slice(Math.max(0, n)).filter((m) => m.visible).map((m) => { m.visible = false; return m.getWorldPosition(V(0, 0, 0)); });
  }

  /** Stretch the beam from the core to a point in the world, or put it out. */
  fire(to: THREE.Vector3 | null, t = 0): void {
    this.beam.visible = !!to;
    if (!to) return;
    this.beam.position.copy(this.core);
    this.beam.lookAt(to);
    const w = 1.5 + 0.35 * Math.sin(t * 47);
    this.beam.scale.set(w, w, this.core.distanceTo(to));
  }
}
