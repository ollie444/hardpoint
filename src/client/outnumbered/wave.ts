// A wave that rolls along the ground, of mud or of water, and the wet trail it leaves.

import * as THREE from "three";
import { rng } from "../pixel3d/models";
import * as GL from "../pixel3d/shaders";
import { raw, u, type Stage } from "../pixel3d/stage";
import type { Cards, Debris, Pool, Pools } from "./effects";
import { SPLASH } from "./gl";

const rand = rng(78);

/** The wave from the side: how far ahead of its foot, and how high, from the back of the swell over the lip to the front. */
const SWELL: [number, number][] = [[-2.9, 0], [-2.2, 0.3], [-1.5, 0.85], [-0.8, 1.65], [-0.1, 2.3], [0.6, 2.35], [1.05, 1.95], [1.0, 1.4], [0.7, 0.85], [0.75, 0.35], [1.0, 0]];
const ACROSS = 44;
/** How fast each rolls, how much higher and deeper than the shape above it stands, and how long its trail stays wet. */
const OF = { mud: { pace: 19, high: 1, deep: 1, wet: 7 }, water: { pace: 20, high: 2, deep: 1.7, wet: 6 } };

export interface Wave { x: number; z: number; dx: number; dz: number; half: number; far: number; dist: number; age: number; mesh: THREE.Mesh; trail: Pool | null; hit: Set<object> }

export class Roller {
  readonly waves: Wave[] = [];
  readonly of: (typeof OF)["mud"];
  private next = 0;
  private time = u(0);

  constructor(stage: Stage, private stain: "mud" | "water", private debris: Debris, private cards: Cards, private pools: Pools, n = 3) {
    this.of = OF[stain];
    const index: number[] = [], w = SWELL.length;
    for (let i = 0; i < ACROSS; i++) for (let j = 0; j + 1 < w; j++) { const a = i * w + j; index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    for (let i = 0; i < n; i++) {
      const g = new THREE.BufferGeometry().setIndex(index), n = (ACROSS + 1) * w;
      for (const name of ["position", "normal"]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute("aFlow", new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
      const lit = raw(GL.waveVert, GL.waveFrag, { ...stage.light, uTime: this.time, uWater: u(stain === "water" ? 1 : 0) }, { side: THREE.DoubleSide }), mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(g, lit);
      mesh.frustumCulled = mesh.visible = false;
      stage.scene.add(mesh);
      stage.casters.push({ mesh, lit, depth: raw(GL.meshDepthVert, GL.depthFrag, {}, { side: THREE.DoubleSide }) });
      this.waves.push({ x: 0, z: 0, dx: 0, dz: 1, half: 1, far: 1, dist: 0, age: 0, mesh, trail: null, hit: new Set() });
    }
  }

  roll(x: number, z: number, angle: number, half: number, far: number): void {
    const w = this.waves[this.next++ % this.waves.length];
    Object.assign(w, { x, z, dx: Math.sin(angle), dz: Math.cos(angle), half, far, dist: 0.5, age: 0, trail: this.pools.add(this.stain, x, z, half, 99, false) });
    w.hit.clear();
    w.mesh.visible = true;
  }

  /** Whether a wave is on a point now. */
  on(w: Wave, x: number, z: number, room = 0): boolean {
    const px = x - w.x, pz = z - w.z, f = px * w.dx + pz * w.dz, s = px * w.dz - pz * w.dx, bow = (s / w.half) ** 2 * 2.4, { deep } = this.of;
    return w.mesh.visible && Math.abs(s) < w.half + room && f < w.dist + 1.2 * deep - bow + room && f > w.dist - 3 * deep - bow - room;
  }

  /** Returns the waves that broke this step. */
  step(dt: number): Wave[] {
    this.time.value += dt;
    const broke: Wave[] = [];
    for (const w of this.waves) {
      if (!w.mesh.visible) continue;
      w.age += dt;
      w.dist += this.of.pace * dt * Math.min(1, 0.3 + w.age * 3);
      const end = Math.max(0.5, w.dist - 0.5);
      if (w.trail) w.trail.x2 = w.x + w.dx * end, w.trail.z2 = w.z + w.dz * end;
      if (w.dist >= w.far) {
        w.mesh.visible = false;
        if (w.trail) w.trail.left = this.of.wet;
        broke.push(w);
        continue;
      }
      this.shape(w);
      const water = this.stain === "water";
      for (let k = 0; k < (water ? 7 : 3); k++) {
        const s = (rand() * 2 - 1) * w.half * 0.95, f = w.dist + 0.9 * this.of.deep - (s / w.half) ** 2 * 2.4, x = w.x + w.dx * f + w.dz * s, z = w.z + w.dz * f - w.dx * s, side = (rand() - 0.5) * 6;
        if (water) this.cards.add(SPLASH, x, 1 + rand() * 3.4, z, w.dx * 15 + side, 2 + rand() * 6, w.dz * 15 - side, 0.3 + rand() * 0.6, 0.35 + rand() * 0.35, { fall: 20 });
        else this.debris.fling(x, 1.7, z, "mud", w.dx * 9 + side, 3 + rand() * 5, w.dz * 9 - side);
      }
    }
    return broke;
  }

  private shape(w: Wave): void {
    const g = w.mesh.geometry, P = g.attributes.position, F = g.attributes.aFlow, n = SWELL.length, { high, deep } = this.of;
    const grown = Math.min(1, w.age / 0.22) * Math.min(1, (w.far - w.dist) / 4 + 0.05), tall = grown * high * (0.8 + Math.min(0.7, w.half * 0.05));
    for (let i = 0; i <= ACROSS; i++) {
      const a = (i / ACROSS) * 2 - 1, s = a * w.half, end = Math.sqrt(Math.max(0, 1 - a ** 6)), lump = 0.88 + 0.16 * Math.sin(s * 1.7 + w.age * 9) + 0.1 * Math.sin(s * 3.9 - w.age * 13);
      for (let j = 0; j < n; j++) {
        const h = SWELL[j][1] * tall * end * lump, f = w.dist + SWELL[j][0] * deep * (0.55 + 0.45 * grown) - a * a * 2.4 + 0.25 * Math.sin(s * 1.1 + w.age * 6);
        P.setXYZ(i * n + j, w.x + w.dx * f + w.dz * s, h, w.z + w.dz * f - w.dx * s);
        F.setXY(i * n + j, s, j / (n - 1));
      }
    }
    P.needsUpdate = F.needsUpdate = true;
    g.computeVertexNormals();
  }
}
