// What the elements are drawn with: solid debris, cards of flame, water and vapour, ribbons for bolts, jets and wind,
// columns of fire and wind, and the marks they leave on the ground.

import * as THREE from "three";
import { ENERGY } from "../pixel3d/giant";
import { Instances, ModelBuilder, chunkModel, hex, rng, type RGB } from "../pixel3d/models";
import * as GL from "../pixel3d/shaders";
import { PITCH, raw, u, type Stage } from "../pixel3d/stage";
import * as FX from "./gl";

const rand = rng(77);

// ---- solid bits ----

export type Kind = "dust" | "rubble" | "spark" | "mud" | "leaf" | "ice" | "clay" | "lava" | "shade" | "coin" | "bone";
interface Bit { p: THREE.Vector3; v: THREE.Vector3; size: number; life: number; full: number; tint: RGB; kind: Kind; q: THREE.Quaternion }
const TINT: Record<Kind, RGB[]> = {
  dust: [hex("#c7a67c"), hex("#a5825c"), hex("#8d6a4a")],
  rubble: [hex("#8f8c93"), hex("#5d5866"), hex("#7a5236")],
  spark: [hex("#fff3cf"), hex("#ffd98a")],
  mud: [hex("#6b4630"), hex("#4c3022"), hex("#8f6844")],
  leaf: [hex("#7fb53a"), hex("#4d8f35"), hex("#b9cf57")],
  ice: [hex("#e6f9ff"), hex("#a9def5"), hex("#74b9e6")],
  clay: [hex("#c9744c"), hex("#a65430"), hex("#e3a274")],
  shade: [hex("#4a2a70"), hex("#7443a8"), hex("#2a1a40")],
  coin: [hex("#ffd84a"), hex("#ffb92e"), hex("#fff0a0")],
  bone: [hex("#ece4cd"), hex("#c9bd9e"), hex("#a89a7c")],
  lava: [hex("#ff8a1f"), hex("#ffd23c"), hex("#e2401c")],
};
const MOST = 1400;

export class Debris {
  readonly chunks: Instances;
  /** Splinters of ice. */
  private shards: Instances;
  private bits: Bit[] = [];

  constructor(stage: Stage) {
    this.chunks = stage.addModel(new Instances(chunkModel(), 2400));
    this.shards = stage.addModel(new Instances(new ModelBuilder().add(new THREE.OctahedronGeometry(0.5).scale(0.42, 1.5, 0.42), [0, 0, 0], { col: PLAIN, tint: 1 }).build(), 1200));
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
    this.shards.count = 0;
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
      (b.kind === "ice" ? this.shards : this.chunks).put(b.p, b.size * (b.kind === "dust" ? Math.min(1, k * 2.2) : Math.min(1, k * 4)), b.q, b.tint, b.kind === "spark" || b.kind === "lava" || b.kind === "coin" ? 1 : 0);
      return true;
    });
    this.shards.flush();
  }
}

// ---- things thrown ----

export type Prop = "star" | "knife" | "arrow" | "spear" | "axe" | "disc" | "shard" | "rock" | "bomb";
const PROPS: Record<Prop, () => THREE.BufferGeometry> = (() => {
  const WHITE: RGB = [1, 1, 1], PALE: RGB = [1.18, 1.18, 1.2], DIM: RGB = [0.55, 0.55, 0.6], WOOD = hex("#7a4e30"), WRAP = hex("#c23b2e"), own = (col: RGB) => ({ col, tint: 1 });
  /** A flat shape lying down, its top towards +z. */
  const flat = (points: [number, number][], thick: number) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2).rotateX(Math.PI / 2);
  const rod = (r: number, from: number, to: number) => new THREE.CylinderGeometry(r, r, to - from, 6).rotateX(Math.PI / 2).translate(0, 0, (from + to) / 2);
  const point = (r: number, from: number, to: number) => new THREE.ConeGeometry(r, to - from, 6).rotateX(Math.PI / 2).translate(0, 0, (from + to) / 2);
  const at: [number, number, number] = [0, 0, 0];
  return {
    star: () => { const p: [number, number][] = []; for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, r = i % 2 ? 0.17 : 0.56; p.push([Math.sin(a) * r, Math.cos(a) * r]); } return new ModelBuilder().add(flat(p, 0.09), at, own(PALE)).add(new THREE.CylinderGeometry(0.1, 0.1, 0.13, 8), at, own(DIM)).build(); },
    knife: () => new ModelBuilder().add(flat([[0, 0.55], [0.13, 0.12], [0.05, 0], [-0.05, 0], [-0.13, 0.12]], 0.07), at, own(PALE)).add(rod(0.035, -0.3, 0), at, { col: WRAP }).add(new THREE.TorusGeometry(0.075, 0.03, 4, 8).rotateX(Math.PI / 2).translate(0, 0, -0.36), at, own(DIM)).build(),
    arrow: () => { const m = new ModelBuilder().add(rod(0.032, -0.75, 0.45), at, { col: WOOD }).add(point(0.09, 0.42, 0.75), at, own(PALE)); for (const [w, h] of [[0.26, 0.03], [0.03, 0.26]]) m.box([0, 0, -0.66], [w, h, 0.24], own(WHITE)); return m.build(); },
    spear: () => new ModelBuilder().add(rod(0.045, -1.1, 0.7), at, { col: WOOD }).add(flat([[0, 1.35], [0.15, 0.85], [0.06, 0.66], [-0.06, 0.66], [-0.15, 0.85]], 0.08), at, own(PALE)).add(rod(0.07, 0.58, 0.7), at, own(DIM)).build(),
    axe: () => new ModelBuilder().add(rod(0.045, -0.55, 0.42), at, { col: WOOD }).add(flat([[0.03, 0.12], [0.34, 0.02], [0.42, 0.28], [0.34, 0.52], [0.03, 0.4]], 0.09), at, own(PALE)).add(flat([[-0.03, 0.12], [-0.34, 0.02], [-0.42, 0.28], [-0.34, 0.52], [-0.03, 0.4]], 0.09), at, own(PALE)).build(),
    disc: () => new ModelBuilder().add(new THREE.TorusGeometry(0.36, 0.09, 5, 14).rotateX(Math.PI / 2), at, own(PALE)).add(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 8), at, own(WHITE)).box([0, 0, 0], [0.62, 0.05, 0.08], own(DIM)).build(),
    shard: () => new ModelBuilder().add(new THREE.OctahedronGeometry(0.5).scale(0.32, 0.32, 1.25), at, own(WHITE)).build(),
    rock: () => new ModelBuilder().add(new THREE.IcosahedronGeometry(0.5, 0), at, own(WHITE)).build(),
    bomb: () => new ModelBuilder().add(new THREE.IcosahedronGeometry(0.34, 1), at, { col: hex("#3a3440") }).add(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 6).translate(0, 0.36, 0), at, { col: hex("#8a8494") }).add(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 4).translate(0.03, 0.5, 0), at, { col: hex("#ffd23c") }).build(),
  };
})();
/** Weapons in the air. Everyone's are drawn together. */
export class Props {
  private made = new Map<Prop, Instances>();
  constructor(private stage: Stage) {}
  put(what: Prop, p: { x: number; y: number; z: number }, size: number, q: THREE.Quaternion, tint: RGB, glow = 0): void {
    let i = this.made.get(what);
    if (!i) this.made.set(what, (i = this.stage.addModel(new Instances(PROPS[what](), 400), { outline: 1 })));
    i.put(p, size, q, tint, glow);
  }
  begin(): void { for (const i of this.made.values()) i.count = 0; }
  end(): void { for (const i of this.made.values()) i.flush(); }
}

/** How much of the show is left out, 0 for none of it to 2; whether what is being added now is somebody else's; and where the heroes are, who always show through. */
export const view = { calm: 1, others: false, see: u(Array.from({ length: 4 }, () => new THREE.Vector4(0, -9, 0, 1))), left: u(1) };

// ---- cards ----

interface Card { kind: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; drag: number; fall: number; stretch: number; see: number; life: number; full: number; seed: number; tint: RGB }
type CardLook = Partial<Pick<Card, "grow" | "drag" | "fall" | "stretch" | "tint" | "see">>;
const PLAIN: RGB = [1, 1, 1];

/** Flames, splashes, steam, sparks and rain: flat cards that always face the camera. */
export class Cards {
  private inst = new Instances(new THREE.PlaneGeometry(2, 2).deleteAttribute("normal").deleteAttribute("uv"), 3000);
  private list: Card[] = [];
  private time = u(0);

  constructor(stage: Stage) {
    addLoose(stage, this.inst.geometry, raw(FX.cardVert, FX.cardFrag, { uTime: this.time, uSee: view.see }, { side: THREE.DoubleSide }));
  }

  /** Let one go. It swells by `grow` over its life, slows by `drag`, falls by `fall` and stretches as it flies. With `see`, vapour lets half of what is behind it show. */
  add(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, look: CardLook = {}): void {
    const n = this.list.length;
    if (n >= 2400) return;
    // Smoke and flame thin out as more of them hang about, those of others first. Sparks and drops are small enough.
    if (view.calm && (kind === FX.FLAME || kind === FX.VAPOUR || kind === FX.SPLASH)) {
      const keep = (kind === FX.VAPOUR ? 0.62 : 0.86) * (view.others ? 0.6 : 1) * (view.calm > 1 ? 0.5 : 1) * Math.min(1, 420 / Math.max(1, n));
      if (rand() > keep) return;
    }
    this.list.push({ kind, x, y, z, vx, vy, vz, size, life, full: life, seed: rand(), grow: 0, drag: 0, fall: 0, stretch: 0, see: 0, ...look, ...(view.calm && kind === FX.VAPOUR ? { see: 1 } : null), tint: look.tint ?? PLAIN });
  }

  /** Several from about a point, flung outwards. */
  burst(kind: number, x: number, y: number, z: number, n: number, power: number, size: number, life: number, look: CardLook = {}, spread = 0.5): void {
    for (let i = 0; i < n; i++) {
      const a = rand() * 6.283, k = power * (0.35 + rand() * 0.65), r = Math.sqrt(rand()) * spread, up = rand();
      this.add(kind, x + Math.sin(a) * r, y + up * spread * 0.4, z + Math.cos(a) * r, Math.sin(a) * k, up * power * 0.9, Math.cos(a) * k, size * (0.6 + rand() * 0.8), life * (0.6 + rand() * 0.7), look);
    }
  }

  clear(): void { this.list = []; }

  /** Draw one for this frame only. */
  show(kind: number, x: number, y: number, z: number, size: number, age: number, seed: number, tint: RGB = PLAIN, see = 0): void {
    this.inst.put({ x, y, z }, size, FLAT, tint, view.calm && kind === FX.VAPOUR ? 1 : see, seed, kind, age);
  }

  begin(dt: number): void {
    this.time.value += dt;
    this.inst.count = 0;
  }
  end(dt: number): void {
    this.list = this.list.filter((c) => {
      if ((c.life -= dt) <= 0) return false;
      const slow = Math.exp(-c.drag * dt);
      c.vx *= slow;
      c.vz *= slow;
      c.vy = c.vy * slow - c.fall * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      if (c.y < 0.05 && c.vy < 0) { if (c.kind === FX.STREAK) return false; c.y = 0.05; c.vy = 0; }
      const age = 1 - c.life / c.full, fast = Math.hypot(c.vx, c.vy, c.vz) || 1;
      this.inst.put(c, c.size * (1 + c.grow * age), { x: c.vx / fast, y: c.vy / fast, z: c.vz / fast, w: c.stretch }, c.tint, c.see, c.seed, c.kind, age);
      return true;
    });
    this.inst.flush();
  }
}
const FLAT = { x: 0, y: 0, z: 0, w: 0 };

/** Something that casts no shadow and takes no outline. */
function addLoose(stage: Stage, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  stage.scene.add(mesh);
  stage.uncast.push(mesh);
  return mesh;
}

// ---- circles ----

/** What enemies stand on: a red circle under each that can hurt a hero. */
export class Bases {
  private inst: Instances;
  constructor(stage: Stage, most: number) {
    const g = new THREE.BufferGeometry(), p: number[] = [];
    for (const y of [0, 1]) p.push(-1, y, -1, -1, y, 1, 1, y, 1, -1, y, -1, 1, y, 1, 1, y, -1);
    this.inst = new Instances(g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)), most);
    addLoose(stage, this.inst.geometry, raw(FX.baseVert, FX.baseFrag, { ...stage.ground, uRim: u(new THREE.Vector3(1, 0.24, 0.2)), uFill: u(new THREE.Vector3(0.58, 0.07, 0.11)) }));
  }
  begin(): void { this.inst.count = 0; }
  put(x: number, z: number, r: number): void { this.inst.put({ x, y: 0, z }, r, FLAT, PLAIN); }
  end(): void { this.inst.flush(); }
}

// ---- ribbons ----

export interface Point { x: number; y: number; z: number }
const MOST_POINTS = 18000;

/** Lines with a width, turned to the camera, all drawn afresh every frame. */
export class Ribbons {
  private pos = new THREE.BufferAttribute(new Float32Array(MOST_POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private tint = new THREE.BufferAttribute(new Float32Array(MOST_POINTS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private flow = new THREE.BufferAttribute(new Float32Array(MOST_POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private geometry = new THREE.BufferGeometry();
  private eye = new THREE.Vector3();
  private n = 0;

  constructor(stage: Stage) {
    this.geometry.setAttribute("position", this.pos).setAttribute("aTint", this.tint).setAttribute("aFlow", this.flow);
    addLoose(stage, this.geometry, raw(FX.stripVert, FX.stripFrag, { uTime: u(0), uSee: view.see }, { side: THREE.DoubleSide }));
  }

  /** `angle` is the camera's. */
  begin(angle: number): void {
    this.n = 0;
    this.eye.set(Math.sin(angle) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(angle) * Math.cos(PITCH));
  }

  /** A ribbon through some points, `wide(k)` across at a share k of its length. `from` shifts the pattern along it. */
  add(kind: number, points: readonly Point[], wide: (k: number) => number, tint: RGB, glow = 0, from = 0): void {
    const last = points.length - 1, d = new THREE.Vector3(), e = this.eye;
    if (last < 1 || this.n + last * 6 > MOST_POINTS) return;
    let before: number[] | null = null, along = from;
    for (let i = 0; i <= last; i++) {
      const p = points[i], a = points[Math.max(0, i - 1)], b = points[Math.min(last, i + 1)], w = wide(i / last) / 2;
      d.set(b.x - a.x, b.y - a.y, b.z - a.z).cross(e);
      const l = d.length() || 1, x = (d.x / l) * w, y = (d.y / l) * w, z = (d.z / l) * w;
      if (i) along += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y, p.z - points[i - 1].z);
      const now = [p.x - x, p.y - y, p.z - z, p.x + x, p.y + y, p.z + z, along];
      if (before) for (const [q, side] of [[before, 0], [before, 1], [now, 0], [now, 0], [before, 1], [now, 1]] as [number[], number][]) {
        this.pos.setXYZ(this.n, q[side * 3], q[side * 3 + 1], q[side * 3 + 2]);
        this.tint.setXYZW(this.n, tint[0], tint[1], tint[2], glow);
        this.flow.setXYZ(this.n++, side * 2 - 1, q[6], kind);
      }
      before = now;
    }
  }

  end(): void {
    this.geometry.setDrawRange(0, this.n);
    for (const a of [this.pos, this.tint, this.flow]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = this.n > 0;
    }
  }
}

// ---- columns ----

/** A standing column of fire, or a funnel of wind. */
export class Column {
  /** x, z, radius, age. */
  readonly at = new THREE.Vector4(0, 0, 1, 0);
  /** Height, strength, kind. */
  private form: THREE.Vector3;
  private mesh: THREE.Mesh;
  private static shape: THREE.BufferGeometry | null = null;

  /** What a funnel of wind has picked up: 0 nothing, 1 rock, 2 fire, 3 water, 4 lightning, 5 more wind. */
  readonly mix = u(0);

  constructor(stage: Stage, kind: "fire" | "wind") {
    this.form = new THREE.Vector3(1, 0, kind === "fire" ? 0 : 1);
    this.mesh = addLoose(stage, Column.shape ??= Column.build(), raw(FX.columnVert, FX.columnFrag, { uAt: u(this.at), uForm: u(this.form), uMix: this.mix, uSee: view.see, uCalm: view.left }, { side: THREE.DoubleSide }));
    this.mesh.visible = false;
  }

  private static build(): THREE.BufferGeometry {
    const pos: number[] = [], shell: number[] = [], one = new THREE.CylinderGeometry(1, 1, 1, 36, 18, true).translate(0, 0.5, 0).toNonIndexed().attributes.position;
    for (const s of [1, 0.66, 0.36]) for (let i = 0; i < one.count; i++) { pos.push(one.getX(i), one.getY(i), one.getZ(i)); shell.push(s); }
    return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)).setAttribute("aShell", new THREE.Float32BufferAttribute(shell, 1));
  }

  set(x: number, z: number, r: number, tall: number, strength: number, dt: number): void {
    this.at.set(x, z, r, this.at.w + dt);
    this.form.x = tall;
    this.form.y = Math.min(1, Math.max(0, strength));
    this.mesh.visible = strength > 0;
  }
}

// ---- bolts ----

/** Jagged lines between two points that last a few frames. */
export class Arcs {
  private list: { points: Point[]; wide: number; left: number; tint: RGB; tall: boolean }[] = [];

  /** `rough` is how far it strays, 0 for a straight beam. */
  add(a: Point, b: Point, wide: number, rough: number, left: number, tint: RGB = VIOLET): void {
    if (this.list.length > [260, 130, 70][view.calm]) return;
    // One out of the sky for each of a whole crowd would be a wall across the screen.
    const tall = Math.abs(b.y - a.y) > 14, up = tall && view.calm ? this.list.reduce((n, o) => n + (o.tall ? 1 : 0), 0) : 0;
    if (up >= (view.calm > 1 ? 5 : 10)) return;
    if (up > 3) wide *= 0.55;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz), n = rough ? Math.min(26, Math.max(3, Math.round(d / 0.95))) : 1, points: Point[] = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n, off = i && i < n ? rough : 0;
      points.push({ x: a.x + dx * k + (rand() - 0.5) * 2 * off, y: Math.max(0.1, a.y + dy * k + (rand() - 0.5) * 1.6 * off), z: a.z + dz * k + (rand() - 0.5) * 2 * off });
    }
    this.list.push({ points, wide, left, tint, tall });
  }

  step(dt: number, ribbons: Ribbons): void {
    this.list = this.list.filter((a) => {
      ribbons.add(FX.BOLT, a.points, (k) => a.wide * (k < 0.9 ? 1 : 0.7), a.tint, 1);
      if (rand() < 0.35) for (let i = 1; i < a.points.length - 1; i++) a.points[i].x += (rand() - 0.5) * 0.4, a.points[i].z += (rand() - 0.5) * 0.4;
      return (a.left -= dt) > 0;
    });
  }
}
export const VIOLET: RGB = hex("#7a5cff");

// ---- spikes ----

const spikeModel = () => new ModelBuilder().add(new THREE.ConeGeometry(0.36, 2.5, 5), [0, 1.15, 0], { col: PLAIN, tint: 1 })
  .add(new THREE.ConeGeometry(0.26, 1.6, 5), [0.34, 0.65, 0.1], { col: [0.86, 0.86, 0.9], tint: 1, rot: [0.1, 0, -0.42] }).add(new THREE.ConeGeometry(0.24, 1.4, 5), [-0.3, 0.55, 0.14], { col: [0.93, 0.93, 0.95], tint: 1, rot: [0.2, 0, 0.46] }).build();

/** Rock or ice that stabs out of the ground and sinks back into it. */
export class Spikes {
  private inst: Instances;
  private list: { x: number; z: number; size: number; tint: RGB; q: THREE.Quaternion; t: number; life: number }[] = [];
  constructor(stage: Stage) {
    this.inst = stage.addModel(new Instances(spikeModel(), 420), { outline: 1 });
  }

  add(x: number, z: number, size: number, tint: RGB, life: number, wait = 0): void {
    if (this.list.length >= 420) return;
    const lean = new THREE.Euler((rand() - 0.5) * 0.5, rand() * 6.283, (rand() - 0.5) * 0.5, "YXZ");
    this.list.push({ x, z, size, tint, q: new THREE.Quaternion().setFromEuler(lean), t: -wait, life });
  }

  clear(): void { this.list = []; }

  step(dt: number): void {
    this.inst.count = 0;
    this.list = this.list.filter((s) => {
      s.t += dt;
      if (s.t > 0) this.inst.put({ x: s.x, y: -2.4 * s.size * (1 - Math.min(1, s.t / 0.08) * Math.min(1, Math.max(0, (s.life - s.t) / 0.25))), z: s.z }, s.size, s.q, s.tint);
      return s.t < s.life;
    });
    this.inst.flush();
  }
}

// ---- marks on the ground ----

export type Stain = "mud" | "water" | "burnt" | "ice";
export interface Pool { x: number; z: number; x2: number; z2: number; half: number; stain: Stain; round: boolean; left: number; fade: number }

/** Mud, puddles, ice and burnt patches. Whoever walks in mud or water is covered in it. */
export class Pools {
  private list: Pool[] = [];
  constructor(private stage: Stage) {}

  /** A round one, or with `round` false a strip that grows as its far end is moved. */
  add(stain: Stain, x: number, z: number, half: number, left: number, round = true): Pool {
    const pool = { x, z, x2: x, z2: z, half, stain, round, left, fade: 1.4 };
    if (this.list.length >= GL.MAX_POOLS) this.list.shift();
    this.list.push(pool);
    return pool;
  }

  /** A small one left by a reaction, unless there is one there already or the ground is full. */
  splash(stain: Stain, x: number, z: number, half: number, left: number): void {
    const near = this.list.find((p) => p.stain === stain && p.round && Math.hypot(p.x - x, p.z - z) < p.half + half * 0.4);
    if (near) near.left = Math.max(near.left, Math.min(left, 4));
    else if (this.list.length < GL.MAX_POOLS - 3) this.add(stain, x, z, half, left);
  }

  /** What someone walking here is walking in. */
  under(x: number, z: number): "mud" | "water" | null {
    const pool = this.list.find((p) => {
      if (p.stain === "burnt" || p.stain === "ice" || p.left < p.fade * 0.5) return false;
      const dx = p.x2 - p.x, dz = p.z2 - p.z, l = Math.hypot(dx, dz), f = l > 0.01 ? ((x - p.x) * dx + (z - p.z) * dz) / l : 0, k = Math.max(0, Math.min(l, f));
      return (p.round || (f > 0 && f < l)) && Math.hypot(x - p.x - (l && (dx / l) * k), z - p.z - (l && (dz / l) * k)) < p.half;
    });
    return pool ? (pool.stain as "mud" | "water") : null;
  }

  clear(): void {
    this.list = [];
  }

  step(dt: number): void {
    this.list = this.list.filter((p) => (p.left -= dt) > 0);
    const { uPoolLine, uPoolLook } = this.stage.ground as unknown as Record<string, { value: THREE.Vector4[] }>;
    for (let i = 0; i < GL.MAX_POOLS; i++) {
      const p = this.list[i];
      if (!p) { uPoolLook.value[i].y = 0; continue; }
      uPoolLine.value[i].set(p.x, p.z, p.x2, p.z2);
      uPoolLook.value[i].set(p.half, Math.min(1, p.left / p.fade), p.stain === "mud" ? 0 : p.stain === "water" ? 1 : p.stain === "burnt" ? 2 : 3, p.round ? 1 : 0);
    }
  }
}
