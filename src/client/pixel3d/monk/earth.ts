// What the monk does to the ground: sections of it that rise, a rolling wave of mud and the trail it leaves, and the
// stones, dust and clods that fly.

import * as THREE from "three";
import { ENERGY } from "../giant";
import { Instances, chunkModel, hex, rng, type RGB } from "../models";
import * as GL from "../shaders";
import { raw, u, type Stage } from "../stage";

const rand = rng(77);

// ---- lifted ground ----

/** The largest circle a stomp can lift. */
export const WIDEST = 17;
const PIECE = 1.75, DEEP = 5;

/** Ground cracked into uneven pieces: each point's own patch of a jittered grid, as a prism. */
function crackedGround(): THREE.BufferGeometry {
  const n = Math.ceil(WIDEST / PIECE) + 1, spot = new Map<string, [number, number]>();
  for (let i = -n - 2; i <= n + 2; i++) for (let j = -n - 2; j <= n + 2; j++) spot.set(`${i},${j}`, [(i + (rand() - 0.5) * 0.8) * PIECE, (j + (rand() - 0.5) * 0.8) * PIECE]);
  const pos: number[] = [], nrm: number[] = [], cell: number[] = [];
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const [x, z] = spot.get(`${i},${j}`)!, own = rand();
    if (Math.hypot(x, z) > WIDEST + 1) continue;
    let edge: [number, number][] = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([a, b]) => [x + a, z + b]);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      if (!a && !b) continue;
      // Keep only what is nearer to this point than to that one.
      const [ox, oz] = spot.get(`${i + a},${j + b}`)!, dx = ox - x, dz = oz - z, mid = (dx * (x + ox) + dz * (z + oz)) / 2;
      const over = ([px, pz]: [number, number]) => px * dx + pz * dz - mid, next: [number, number][] = [];
      edge.forEach((p, k) => {
        const q = edge[(k + 1) % edge.length], d = over(p), e = over(q);
        if (d <= 0) next.push(p);
        if (d <= 0 !== e <= 0) next.push([p[0] + ((q[0] - p[0]) * d) / (d - e), p[1] + ((q[1] - p[1]) * d) / (d - e)]);
      });
      edge = next;
    }
    const put = (p: [number, number], y: number, nx: number, ny: number, nz: number) => { pos.push(p[0], y, p[1]); nrm.push(nx, ny, nz); cell.push(x, z, own); };
    edge.forEach((p, k) => {
      const q = edge[(k + 1) % edge.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len;
      put([x, z], 0, 0, 1, 0); put(q, 0, 0, 1, 0); put(p, 0, 0, 1, 0);
      put(p, 0, nx, 0, nz); put(q, 0, nx, 0, nz); put(p, -DEEP, nx, 0, nz);
      put(p, -DEEP, nx, 0, nz); put(q, 0, nx, 0, nz); put(q, -DEEP, nx, 0, nz);
    });
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data] of [["position", pos], ["normal", nrm], ["aCell", cell]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
  return g;
}

export class Lifts {
  private pool: { mesh: THREE.Mesh; at: THREE.Vector4; tall: { value: number } }[] = [];
  private next = 0;

  constructor(private stage: Stage) {
    const g = crackedGround();
    for (let i = 0; i < 4; i++) {
      const at = new THREE.Vector4(0, 0, 1, 9), own = { uLift: u(at), uTall: u(2.6) };
      const lit = raw(GL.liftVert, GL.earthFrag, { ...stage.ground, ...own }), mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(g, lit);
      mesh.frustumCulled = mesh.visible = false;
      stage.scene.add(mesh);
      stage.casters.push({ mesh, lit, depth: raw(GL.liftDepthVert, GL.depthFrag, own, { side: THREE.DoubleSide }) });
      this.pool.push({ mesh, at, tall: own.uTall });
    }
  }

  raise(x: number, z: number, r: number): void {
    const l = this.pool[this.next++ % this.pool.length];
    l.at.set(x, z, Math.min(r, WIDEST), 0);
    l.tall.value = 2.7 + Math.min(2.2, r * 0.12);
    l.mesh.visible = true;
  }

  step(dt: number): void {
    for (const l of this.pool) if (l.mesh.visible && (l.at.w += dt) > 1.3) {
      l.mesh.visible = false;
      this.stage.ground.uDecal.value[this.next % GL.MAX_DECALS].set(l.at.x, l.at.y, l.at.z * 0.5, 1);
    }
  }
}

// ---- mud ----

/** The wave from the side: how far ahead of its foot, and how high, from the back of the swell over the lip to the front. */
const SWELL: [number, number][] = [[-2.9, 0], [-2.2, 0.3], [-1.5, 0.85], [-0.8, 1.65], [-0.1, 2.3], [0.6, 2.35], [1.05, 1.95], [1.0, 1.4], [0.7, 0.85], [0.75, 0.35], [1.0, 0]];
const ACROSS = 44;

export interface Wave { x: number; z: number; dx: number; dz: number; half: number; far: number; dist: number; age: number; dry: number; mesh: THREE.Mesh; hit: Set<object> }
const ROLL = 19;
/** Seconds the mud stays wet once the wave has broken. */
const WET = 7;

export class Mud {
  readonly waves: Wave[] = [];
  private next = 0;
  private time = u(0);

  constructor(private stage: Stage, private debris: Debris) {
    const index: number[] = [], w = SWELL.length;
    for (let i = 0; i < ACROSS; i++) for (let j = 0; j + 1 < w; j++) { const a = i * w + j; index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    for (let i = 0; i < GL.MAX_MUD; i++) {
      const g = new THREE.BufferGeometry().setIndex(index), n = (ACROSS + 1) * w;
      for (const name of ["position", "normal"]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute("aFlow", new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
      const lit = raw(GL.mudVert, GL.mudFrag, { ...stage.light, uTime: this.time }, { side: THREE.DoubleSide }), mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(g, lit);
      mesh.frustumCulled = mesh.visible = false;
      stage.scene.add(mesh);
      stage.casters.push({ mesh, lit, depth: raw(GL.meshDepthVert, GL.depthFrag, {}, { side: THREE.DoubleSide }) });
      this.waves.push({ x: 0, z: 0, dx: 0, dz: 1, half: 1, far: 1, dist: 0, age: 0, dry: 1, mesh, hit: new Set() });
    }
  }

  roll(x: number, z: number, angle: number, half: number, far: number): void {
    const w = this.waves[this.next++ % this.waves.length];
    Object.assign(w, { x, z, dx: Math.sin(angle), dz: Math.cos(angle), half, far, dist: 0.5, age: 0, dry: 0 });
    w.hit.clear();
    w.mesh.visible = true;
  }

  /** How far a point is ahead of a wave's foot and to its side, and whether the wave is on it now. */
  static on(w: Wave, x: number, z: number, room = 0): boolean {
    const px = x - w.x, pz = z - w.z, f = px * w.dx + pz * w.dz, s = px * w.dz - pz * w.dx, bow = (s / w.half) ** 2 * 2.4;
    return w.mesh.visible && Math.abs(s) < w.half + room && f < w.dist + 1.2 - bow + room && f > w.dist - 3 - bow - room;
  }

  wet(x: number, z: number): boolean {
    return this.waves.some((w) => {
      if (w.dry >= 1) return false;
      const px = x - w.x, pz = z - w.z, f = px * w.dx + pz * w.dz;
      return f > -0.5 && f < w.dist - 1 && Math.abs(px * w.dz - pz * w.dx) < w.half * (1 - w.dry);
    });
  }

  step(dt: number): void {
    this.time.value += dt;
    this.waves.forEach((w, i) => {
      if (w.dry < 1) w.age += dt;
      if (w.mesh.visible) {
        w.dist += ROLL * dt * Math.min(1, 0.3 + w.age * 3);
        if (w.dist >= w.far) w.mesh.visible = false, w.age = 0;
        else {
          this.shape(w);
          for (let k = 0; k < 3; k++) {
            const s = (rand() * 2 - 1) * w.half * 0.95, f = w.dist + 0.9 - (s / w.half) ** 2 * 2.4;
            this.debris.fling(w.x + w.dx * f + w.dz * s, 1.7, w.z + w.dz * f - w.dx * s, "mud", w.dx * 9 + (rand() - 0.5) * 6, 3 + rand() * 5, w.dz * 9 + (rand() - 0.5) * 6);
          }
        }
      } else if (w.dry < 1) w.dry = Math.min(1, Math.max(0, (w.age - WET) / 1.4));
      const { uMudLine, uMudLook } = this.stage.ground as unknown as { uMudLine: { value: THREE.Vector4[] }; uMudLook: { value: THREE.Vector2[] } };
      const end = Math.max(0.5, w.dist - 0.5);
      uMudLine.value[i].set(w.x, w.z, w.x + w.dx * end, w.z + w.dz * end);
      uMudLook.value[i].set(w.half, 1 - w.dry);
    });
  }

  private shape(w: Wave): void {
    const g = w.mesh.geometry, P = g.attributes.position, F = g.attributes.aFlow, n = SWELL.length;
    const grown = Math.min(1, w.age / 0.22) * Math.min(1, (w.far - w.dist) / 4 + 0.05), tall = grown * (0.8 + Math.min(0.7, w.half * 0.05));
    for (let i = 0; i <= ACROSS; i++) {
      const a = (i / ACROSS) * 2 - 1, s = a * w.half, end = Math.sqrt(Math.max(0, 1 - a ** 6)), lump = 0.88 + 0.16 * Math.sin(s * 1.7 + w.age * 9) + 0.1 * Math.sin(s * 3.9 - w.age * 13);
      for (let j = 0; j < n; j++) {
        const h = SWELL[j][1] * tall * end * lump, f = w.dist + SWELL[j][0] * (0.55 + 0.45 * grown) - a * a * 2.4 + 0.25 * Math.sin(s * 1.1 + w.age * 6);
        P.setXYZ(i * n + j, w.x + w.dx * f + w.dz * s, h, w.z + w.dz * f - w.dx * s);
        F.setXY(i * n + j, s, j / (n - 1));
      }
    }
    P.needsUpdate = F.needsUpdate = true;
    g.computeVertexNormals();
  }
}

// ---- things that fly ----

type Kind = "dust" | "rubble" | "spark" | "mud";
interface Bit { p: THREE.Vector3; v: THREE.Vector3; size: number; life: number; full: number; tint: RGB; kind: Kind; q: THREE.Quaternion }
const TINT: Record<Kind, RGB[]> = {
  dust: [hex("#c7a67c"), hex("#a5825c"), hex("#8d6a4a")],
  rubble: [hex("#8f8c93"), hex("#5d5866"), hex("#7a5236")],
  spark: [ENERGY],
  mud: [hex("#6b4630"), hex("#4c3022"), hex("#8f6844")],
};
const MOST = 1400;

export class Debris {
  readonly chunks: Instances;
  private bits: Bit[] = [];

  constructor(stage: Stage) {
    this.chunks = stage.addModel(new Instances(chunkModel(), 2400));
  }

  fling(x: number, y: number, z: number, kind: Kind, vx: number, vy: number, vz: number, size = 1): void {
    if (this.bits.length >= MOST) return;
    const life = kind === "dust" ? 0.45 + rand() * 0.7 : kind === "spark" ? 0.2 + rand() * 0.25 : 0.6 + rand() * 0.7, tints = TINT[kind];
    this.bits.push({
      p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(vx, vy, vz),
      size: size * (kind === "dust" ? 0.35 + rand() * 0.6 : kind === "spark" ? 0.4 : 0.25 + rand() * 0.6),
      life, full: life, tint: tints[Math.floor(rand() * tints.length)], kind,
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * 6, rand() * 6, 0)),
    });
  }

  burst(x: number, y: number, z: number, n: number, power: number, kind: Kind, spread = 1.5, size = 1): void {
    for (let i = 0; i < n; i++) {
      const a = rand() * 6.28, k = power * (0.3 + rand() * 0.7), r = Math.sqrt(rand()) * spread;
      this.fling(x + Math.sin(a) * r, y, z + Math.cos(a) * r, kind, Math.sin(a) * k, kind === "dust" ? 1 + rand() * 3 : k * (0.8 + rand()), Math.cos(a) * k, size);
    }
  }

  /** Move everything, and draw it after whatever else was put among the chunks this frame. */
  step(dt: number): void {
    this.bits = this.bits.filter((b) => {
      b.life -= dt;
      if (b.life <= 0) return false;
      if (b.kind === "dust") b.v.multiplyScalar(Math.exp(-dt * 4));
      else {
        b.v.y -= 24 * dt;
        if (b.p.y < 0.2 && b.v.y < 0) b.v.set(b.v.x * 0.5, b.kind === "mud" ? 0 : -b.v.y * 0.35, b.v.z * 0.5);
      }
      b.p.addScaledVector(b.v, dt);
      const k = b.life / b.full;
      this.chunks.put(b.p, b.size * (b.kind === "dust" ? Math.min(1, k * 2.2) : Math.min(1, k * 4)), b.q, b.tint, b.kind === "spark" ? 1 : 0);
      return true;
    });
  }
}
