// The four soldiers: their bodies, armour and weapons, and how each one stands, runs and fights. A model is written once
// and built in several cuts (see CUTS), each with its curves only as smooth as its pixels can show. The one for the
// usual view, where a soldier is only about 14 pixels tall, also leaves the trim off and has larger heads and hands.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { hex, type RGB } from "./models";
import { ANKLE, B, BRACE, ELBOW, HAND, HIP, KNEE, SHOULDER, STAND, STRIDE, bake, keyed, running, type Clip, type Pose, type V3 } from "./skeleton";

export type UnitType = "sword" | "pike" | "archer" | "mage";
export const UNIT_TYPES: UnitType[] = ["sword", "pike", "archer", "mage"];

// ---- materials ----

/** 0 cloth and leather, 1 polished metal, 2 skin, 3 crystal (glows while a spell is cast). */
type Mat = 0 | 1 | 2 | 3;
export interface Paint { col: RGB; mat: Mat }
export const cloth = (h: string): Paint => ({ col: hex(h), mat: 0 });
export const metal = (h: string): Paint => ({ col: hex(h), mat: 1 });

export const STEEL = metal("#c3cddb"), IRON = metal("#8792a6"), GOLD = metal("#eabb52");
export const SKIN: Paint = { col: hex("#e9b086"), mat: 2 };
export const LEATHER = cloth("#7d4c2c"), HIDE = cloth("#4b2f28"), INK = cloth("#241c2e"), CREAM = cloth("#f3e6c6"), WOOD = cloth("#94602f");

const AMBER = cloth("#f0a322"), AMBER_DEEP = cloth("#b9651d");
const CRIMSON = cloth("#d6322f"), CRIMSON_DEEP = cloth("#a0263a"), HOSE = cloth("#4d3644");
const AZURE = cloth("#3a7ae4"), AZURE_DEEP = cloth("#2c54b0");
const VIOLET = cloth("#9047d3"), VIOLET_DEEP = cloth("#5a2a94");

// ---- building ----

const Y = new THREE.Vector3(0, 1, 0);
const v3 = (p: V3) => new THREE.Vector3(...p);

/**
 * The three cuts of a soldier, by the smallest a pixel gets while each is shown, in world units: the full one, only for
 * Fine pixels; one for Medium pixels at and near the lock; and one for the usual view. After these comes one for shadows.
 */
export const CUTS = [0.02, 0.044, 0.085] as const;
/** How far, in pixels, a rounded edge may stray from true. */
const SMOOTH = 0.3;

export class Figure {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private thin: number[] = [];

  private need = 0;
  /** Full shapes, or the simpler ones for the usual view. */
  readonly near: boolean;

  /**
   * `finest` is the smallest a pixel will be, in world units, wherever this cut is shown. One only for casting shadows
   * is never seen itself, so just its outline has to hold up.
   */
  constructor(readonly finest: number, readonly shadow = false) {
    this.near = finest < CUTS[2];
  }

  /**
   * Sides for something round of radius `r`: enough that no edge strays a noticeable part of a pixel, up to `most`. Also
   * how much to swell it, since fewer sides cut its corners and would make it look thinner.
   */
  private round(r: number, most: number, least: number): [sides: number, swell: number] {
    if (this.finest === CUTS[0]) return [most, 1];
    const stray = Math.min(1, (SMOOTH * this.finest) / r), n = Math.min(most, Math.max(this.shadow ? 4 : least, Math.ceil(Math.PI / Math.acos(1 - stray))));
    const width = (k: number) => k * Math.sin(Math.PI / k);
    return [n, width(most) / width(n)];
  }

  /** Leave out the points of an outline that the line between their neighbours passes near enough to. */
  private trace(p: [number, number][]): [number, number][] {
    if (!this.shadow || p.length < 3) return p;
    const [a, b] = [p[0], p[p.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    let worst = 0, at = 0;
    p.forEach(([x, y], i) => { const off = Math.abs((x - a[0]) * dy - (y - a[1]) * dx) / len; if (off > worst) [worst, at] = [off, i]; });
    return worst < SMOOTH * this.finest ? [a, b] : [...this.trace(p.slice(0, at + 1)).slice(0, -1), ...this.trace(p.slice(at))];
  }

  /** Parts added from here on appear only while a pixel covers less than `size`, so trim never breaks into specks. */
  fine(size = 0): this {
    this.need = Math.round(size * 1000);
    return this;
  }

  private push(p: THREE.Vector3, n: THREE.Vector3, paint: Paint, bone: number, off?: THREE.Vector3): void {
    if (this.need && this.need < this.finest * 1000) return; // trim this cut would never show
    this.pos.push(p.x, p.y, p.z);
    this.nrm.push(n.x, n.y, n.z);
    this.col.push(...paint.col, paint.mat);
    this.thin.push(off?.x ?? 0, off?.y ?? 0, off?.z ?? 0, bone + this.need * 32);
  }

  add(geometry: THREE.BufferGeometry, bone: number, paint: Paint, at: V3 = [0, 0, 0], turn?: V3 | THREE.Quaternion, size: V3 = [1, 1, 1]): this {
    const q = turn instanceof THREE.Quaternion ? turn : new THREE.Quaternion().setFromEuler(new THREE.Euler(...(turn ?? [0, 0, 0])));
    const m = new THREE.Matrix4().compose(v3(at), q, v3(size)), nm = new THREE.Matrix3().getNormalMatrix(m);
    const g = geometry.index ? geometry.toNonIndexed() : geometry, P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) this.push(new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(m), new THREE.Vector3().fromBufferAttribute(N, i).applyMatrix3(nm).normalize(), paint, bone);
    return this;
  }

  /** A round part from a profile of [radius, height] pairs, top to bottom or bottom to top. */
  turned(profile: [number, number][], bone: number, paint: Paint, o: { at?: V3; turn?: V3; flat?: number; sides?: number; from?: number; arc?: number } = {}): this {
    const arc = o.arc ?? Math.PI * 2, whole = Math.PI * 2 / arc, most = o.sides ?? (this.near ? 14 : 9);
    const [n, swell] = this.round(Math.max(...profile.map(([r]) => r)), Math.round(most * whole), 5);
    profile = this.trace(profile);
    const pts = (profile[0][1] > profile[profile.length - 1][1] ? [...profile].reverse() : profile).map(([r, y]) => new THREE.Vector2(r * swell, y));
    return this.add(new THREE.LatheGeometry(pts, Math.min(most, Math.ceil(n / whole)), o.from ?? 0, arc), bone, paint, o.at, o.turn, [1, 1, o.flat ?? 1]);
  }

  ball(at: V3, r: number | V3, bone: number, paint: Paint, turn?: V3): this {
    const [x, y, z] = typeof r === "number" ? [r, r, r] : r, [n, k] = this.round(Math.max(x, z), this.near ? 12 : 8, 5), rows = Math.min(this.near ? 8 : 6, Math.max(3, Math.ceil(n * 0.67)));
    return this.add(new THREE.SphereGeometry(1, n, rows), bone, paint, at, turn, [x * k, y, z * k]);
  }

  /** A tapering limb with rounded ends. */
  limb(a: V3, b: V3, r1: number, r2: number, bone: number, paint: Paint): this {
    const A = v3(a), d = v3(b).sub(A), len = d.length(), profile: THREE.Vector2[] = [], [sides, k] = this.round(Math.max(r1, r2), this.near ? 9 : 6, 5);
    const n = this.finest === CUTS[0] ? 3 : Math.max(r1, r2) > this.finest * 1.2 ? 2 : 1;
    r1 *= k;
    r2 *= k;
    for (let i = 0; i <= n; i++) { const t = -Math.PI / 2 + (i / n) * (Math.PI / 2); profile.push(new THREE.Vector2(Math.cos(t) * r1, Math.sin(t) * r1)); }
    for (let i = 0; i <= n; i++) { const t = (i / n) * (Math.PI / 2); profile.push(new THREE.Vector2(Math.cos(t) * r2, len + Math.sin(t) * r2)); }
    return this.add(new THREE.LatheGeometry(profile, sides), bone, paint, a, new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()));
  }

  block(at: V3, size: V3, bone: number, paint: Paint, turn?: V3, round = 0.3): this {
    if (this.finest > CUTS[0] && Math.min(...size) * round < this.finest * 0.35) return this.add(new THREE.BoxGeometry(...size), bone, paint, at, turn);
    return this.add(new RoundedBoxGeometry(...size, this.finest === CUTS[0] && Math.min(...size) > 0.03 ? 2 : 1, Math.min(...size) * round), bone, paint, at, turn);
  }

  /** Pieces to draw a drawn curve in. */
  get curve(): number {
    return this.finest === CUTS[0] ? 8 : this.near ? 4 : 3;
  }

  /** A flat shape with a bevelled edge, lying in x and y. */
  plate(shape: THREE.Shape, depth: number, bone: number, paint: Paint, at: V3 = [0, 0, 0], turn?: V3): this {
    const bevel = depth * 0.3 < this.finest * 0.35 ? 0 : depth * 0.3;
    const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: this.curve });
    return this.add(g.translate(0, 0, bevel - depth / 2), bone, paint, at, turn);
  }

  /**
   * Something long and slim along a line of points. The shader never lets it get thinner than a pixel, so a pike can
   * be as fine as a pike should be up close and still not flicker from far off. Each point can hang on its own bone,
   * with `last` giving the two axes across it at the final one, in that bone's space.
   */
  rod(points: V3[], r: number | [number, number], bone: number | number[], paint: Paint, point = false, last?: [V3, V3]): this {
    const P = points.map(v3), rx = typeof r === "number" ? r : r[0], rz = typeof r === "number" ? r : r[1], sides = typeof r === "number" ? 6 : 4;
    const rings = P.map((p, i) => {
      const along = (P[i + 1] ?? p).clone().sub(P[i - 1] ?? p).normalize();
      const x = Math.abs(along.x) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
      x.addScaledVector(along, -x.dot(along)).normalize();
      const z = x.clone().cross(along);
      if (last && i === P.length - 1) { x.set(...last[0]); z.set(...last[1]); }
      return Array.from({ length: sides }, (_, k) => {
        const a = (k / sides) * Math.PI * 2, end = point && i === P.length - 1 ? 0 : 1;
        return { p, off: x.clone().multiplyScalar(Math.cos(a) * rx * end).addScaledVector(z, Math.sin(a) * rz * end), n: x.clone().multiplyScalar(Math.cos(a) / rx).addScaledVector(z, Math.sin(a) / rz).normalize() };
      });
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % sides], c = rings[i + 1][k], d = rings[i + 1][(k + 1) % sides];
      const bone0 = typeof bone === "number" ? bone : bone[i], bone1 = typeof bone === "number" ? bone : bone[i + 1];
      for (const [q, w] of [[a, bone0], [c, bone1], [b, bone0], [b, bone0], [c, bone1], [d, bone1]] as const) this.push(q.p, q.n, paint, w, q.off);
    }
    return this;
  }

  /** A sheet of cloth, both sides, from a function of across (-1 to 1) and down (0 to 1). */
  sheet(at: (u: number, v: number) => V3, bone: number | ((v: number) => number), outer: Paint, inner: Paint, cols = this.near ? 8 : 4, rows = this.near ? 6 : 3): this {
    const hung = (j: number) => (typeof bone === "number" ? bone : bone(j / rows));
    const grid = (i: number, j: number) => v3(at((i / cols) * 2 - 1, j / rows));
    const normal = (i: number, j: number) => {
      const e = 0.02, u = (i / cols) * 2 - 1, v = j / rows, du = v3(at(u + e, v)).sub(v3(at(u - e, v))), dv = v3(at(u, v + e)).sub(v3(at(u, v - e)));
      return du.cross(dv).normalize();
    };
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const c: [number, number][] = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      for (const [a, b] of c) this.push(grid(a, b), normal(a, b), outer, hung(b));
      if (!this.shadow) for (const [a, b] of [...c].reverse()) this.push(grid(a, b).addScaledVector(normal(a, b), -0.012), normal(a, b).negate(), inner, hung(b));
    }
    return this;
  }

  /** Triangles share their corners, so that each is worked out once, and those of no size are left out. */
  build(): THREE.BufferGeometry {
    const { pos, nrm, col, thin } = this, places = new Map<string, number>(), corners = new Map<string, number>(), kept: number[] = [], index: number[] = [];
    const id = (map: Map<string, number>, key: string) => { let i = map.get(key); if (i === undefined) map.set(key, (i = map.size)); return i; };
    const at5 = (from: number[], i: number) => `${Math.round(from[i] * 1e5)},${Math.round(from[i + 1] * 1e5)},${Math.round(from[i + 2] * 1e5)}`;
    const place = (i: number) => id(places, `${at5(pos, i * 3)},${at5(thin, i * 4)},${thin[i * 4 + 3]}`);
    for (let i = 0; i < pos.length / 3; i += 3) {
      const at = [place(i), place(i + 1), place(i + 2)];
      if (at[0] === at[1] || at[1] === at[2] || at[0] === at[2]) continue;
      at.forEach((p, k) => {
        const v = i + k, c = v * 4, n = id(corners, this.shadow ? `${p}` : `${p},${at5(nrm, v * 3)},${col[c]},${col[c + 1]},${col[c + 2]},${col[c + 3]}`);
        if (n === kept.length) kept.push(v);
        index.push(n);
      });
    }
    const g = new THREE.BufferGeometry().setIndex(index), pick = (from: number[], size: number) => {
      const out = new Float32Array(kept.length * size);
      kept.forEach((v, i) => { for (let k = 0; k < size; k++) out[i * size + k] = from[v * size + k]; });
      return new THREE.BufferAttribute(out, size);
    };
    g.setAttribute("position", pick(pos, 3));
    g.setAttribute("normal", pick(nrm, 3));
    g.setAttribute("aCol", pick(col, 4));
    g.setAttribute("aThin", pick(thin, 4));
    return g;
  }
}

export const side = (p: V3, s: number, dx = 0, dy = 0, dz = 0): V3 => [p[0] * s + dx * s, p[1] + dy, p[2] + dz];
export const SIDES = [[-1, B.armR, B.foreR, B.thighR, B.shinR, B.footR], [1, B.armL, B.foreL, B.thighL, B.shinL, B.footL]] as const;

export function legs(f: Figure, thigh: Paint, shin: Paint, shoe: Paint, r = 0.08): void {
  const k = f.near ? 1 : 1.12;
  for (const [s, , , t, n, foot] of SIDES) {
    f.limb(side(HIP, s), side(KNEE, s), r * k, 0.062 * k, t, thigh);
    f.limb(side(KNEE, s), side(ANKLE, s, 0, 0.02), 0.062 * k, 0.044 * k, n, shin);
    f.limb(side(ANKLE, s, 0, -0.025, -0.03), side(ANKLE, s, 0, -0.045, 0.13), 0.052 * k, 0.04 * k, foot, shoe);
  }
}

export function arms(f: Figure, upper: Paint, fore: Paint, hand: Paint, r = 0.06): void {
  const k = f.near ? 1 : 1.12;
  for (const [s, a, e] of SIDES) {
    f.limb(side(SHOULDER, s), side(ELBOW, s), r * k, 0.048 * k, a, upper);
    f.limb(side(ELBOW, s), side(HAND, s, 0, 0.05), 0.05 * k, 0.038 * k, e, fore);
    f.ball(side(HAND, s), f.near ? [0.042, 0.052, 0.046] : 0.056, e, hand);
  }
}

const TORSO: [number, number][] = [[0.122, 1.0], [0.12, 1.08], [0.142, 1.24], [0.166, 1.37], [0.158, 1.46], [0.11, 1.53], [0.055, 1.57]];
export const torso = (f: Figure, paint: Paint, grow = 1) => f.turned(TORSO.map(([r, y]) => [r * grow, y]), B.chest, paint, { flat: 0.72 });
export const skirt = (f: Figure, paint: Paint, hem: number, wide: number) => f.turned([[0.122, 1.1], [0.142, 1.0], [wide * 0.9, (hem + 1) / 2], [wide, hem], [wide - 0.02, hem + 0.01]], B.skirt, paint, { flat: 0.84 });
export const belt = (f: Figure, paint: Paint) => {
  f.turned([[0.126, 1.045], [0.139, 1.06], [0.139, 1.09], [0.126, 1.105]], B.pelvis, paint, { flat: 0.78 });
  if (f.near) f.fine(0.036).block([0, 1.075, 0.11], [0.06, 0.055, 0.03], B.pelvis, GOLD).fine();
};
/** Heads are drawn a little large from far off, as they are on any small figure. */
export const headScale = (f: Figure) => (f.near ? 1.06 : 1.3);
const HEAD_Y = 1.72;

export function face(f: Figure): void {
  const k = headScale(f);
  f.limb([0, 1.52, 0], [0, 1.6, 0.005], 0.055, 0.05, B.chest, SKIN);
  f.ball([0, HEAD_Y, 0.005], [0.098 * k, 0.122 * k, 0.108 * k], B.head, SKIN);
  if (!f.near) return;
  f.ball([0, HEAD_Y - 0.018, 0.118 * k], [0.018, 0.026, 0.02], B.head, SKIN).fine(0.026);
  for (const s of [-1, 1]) f.ball([s * 0.04 * k, HEAD_Y + 0.012, 0.1 * k], [0.013, 0.017, 0.012], B.head, INK);
  f.fine();
}
/** A profile about the head's middle, scaled with it. */
export const cap = (f: Figure, p: [number, number][]) => p.map(([r, y]) => [r * headScale(f), HEAD_Y + y * headScale(f)] as [number, number]);
export const onHead = (f: Figure, x: number, y: number, z: number): V3 => [x * headScale(f), HEAD_Y + y * headScale(f), z * headScale(f)];

export function shape(points: [number, number][], curve?: (s: THREE.Shape) => void): THREE.Shape {
  const s = new THREE.Shape();
  if (curve) curve(s);
  else s.setFromPoints(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return s;
}

/** Man-at-arms: steel, an amber surcoat and cape, a crested helm, a heater shield. */
function swordsman(f: Figure): THREE.BufferGeometry {
  const { near } = f, k = headScale(f), S = SHOULDER[0];
  legs(f, IRON, near ? STEEL : IRON, IRON);
  if (near) for (const [s, , , , n] of SIDES) f.ball(side(KNEE, s, 0, 0, 0.025), [0.062, 0.062, 0.055], n, STEEL);
  torso(f, AMBER, 1.06);
  skirt(f, AMBER, 0.7, 0.215);
  if (near) {
    f.fine(0.042).turned([[0.211, 0.705], [0.223, 0.7], [0.218, 0.75], [0.206, 0.755]], B.skirt, CREAM, { flat: 0.84 });
    // A cream lozenge on the breast.
    f.plate(shape([[0, -0.085], [0.055, 0], [0, 0.085], [-0.055, 0]]), 0.02, B.chest, CREAM, [0, 1.33, 0.123], [-0.12, 0, 0]).fine();
  }
  belt(f, HIDE);
  arms(f, IRON, near ? STEEL : IRON, IRON);
  for (const s of [-1, 1]) {
    f.ball([s * S, 1.515, -0.005], [0.096, 0.072, 0.1], B.chest, STEEL, [0, 0, s * -0.32]);
    if (near) f.ball([s * (S + 0.026), 1.468, -0.005], [0.08, 0.05, 0.088], B.chest, IRON, [0, 0, s * -0.45]);
  }
  f.turned([[0.115, 1.5], [0.092, 1.56], [0.08, 1.6]], B.chest, STEEL, { flat: 0.85 });
  // Helm: a rounded skull, a dark eye slit with a nose bar, and a tall amber crest running front to back.
  f.turned(cap(f, [[0.0, 0.172], [0.055, 0.162], [0.1, 0.128], [0.122, 0.07], [0.126, 0.0], [0.118, -0.07], [0.1, -0.13], [0.07, -0.135]]), B.head, STEEL, { flat: 1.08 });
  f.block(onHead(f, 0, 0.012, 0.118), [0.15 * k, 0.034 * k, 0.05 * k], B.head, INK, undefined, 0.2);
  if (near) {
    f.fine(0.03).block(onHead(f, 0, -0.055, 0.128), [0.022, 0.12, 0.034], B.head, INK, undefined, 0.2);
    f.turned(cap(f, [[0.12, 0.05], [0.131, 0.056], [0.129, 0.078], [0.117, 0.084]]), B.head, GOLD, { flat: 1.08 }).fine();
  }
  const crest = shape([], (s) => {
    s.moveTo(0.13, 0.1);
    s.quadraticCurveTo(0.16, 0.24, 0.02, 0.27);
    s.quadraticCurveTo(-0.17, 0.27, -0.215, 0.05);
    s.quadraticCurveTo(-0.225, -0.04, -0.18, -0.07);
    s.quadraticCurveTo(-0.15, 0.06, -0.1, 0.12);
    s.quadraticCurveTo(0.02, 0.2, 0.13, 0.1);
  });
  f.add(new THREE.ExtrudeGeometry(crest, { depth: 0.03, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 1, curveSegments: f.curve }).translate(0, 0, -0.015), B.head, AMBER, onHead(f, 0, 0, 0), [0, -Math.PI / 2, 0], [k, k, near ? k : k * 1.7]);
  // Cape: gathered at the collar, over the shoulders, then falling in folds to a fuller hem.
  const fall = (u: number, v: number): V3 => {
    const out = Math.min(1, v * 5), fold = Math.cos(u * 9.4);
    return [
      u * (0.125 + 0.085 * out * (2 - out) + 0.075 * v),
      (1.575 - 0.075 * u * u) * (1 - v) + (0.63 + 0.006 * fold) * v,
      -0.075 - 0.062 * out - 0.06 * v - 0.04 * (1 - u * u) * (0.4 + 0.6 * v) + 0.024 * v * fold,
    ];
  };
  f.sheet(fall, (v) => (v < 0.5 ? B.cape : B.capeLow), AMBER, AMBER_DEEP, f.finest === CUTS[0] ? 16 : near ? 12 : 4, f.finest === CUTS[0] ? 8 : 4);
  if (near) f.fine(0.042).sheet((u, v) => { const p = fall(u, 0.945 + v * 0.055); return [p[0], p[1], p[2] - 0.008]; }, B.capeLow, CREAM, AMBER_DEEP, 16, 1).fine();
  // Shield, held at the left hand and facing +z.
  const heater = (w: number, h: number) => shape([], (s) => {
    s.moveTo(-w, h * 0.42);
    s.quadraticCurveTo(0, h * 0.5, w, h * 0.42);
    s.lineTo(w, h * 0.05);
    s.quadraticCurveTo(w * 0.86, -h * 0.34, 0, -h * 0.58);
    s.quadraticCurveTo(-w * 0.86, -h * 0.34, -w, h * 0.05);
    s.closePath();
  });
  f.plate(heater(0.21, 0.54), 0.03, B.propL, STEEL, [0, 0, 0.055]);
  f.plate(heater(0.178, 0.46), 0.03, B.propL, AMBER, [0, 0.002, 0.072]);
  if (near) f.fine(0.06);
  f.plate(shape([[-0.028, 0.18], [0.028, 0.18], [0.028, -0.2], [-0.028, -0.2]]), 0.02, B.propL, CREAM, [0, 0, 0.09]);
  f.plate(shape([[-0.165, 0.03], [0.165, 0.03], [0.165, 0.085], [-0.165, 0.085]]), 0.02, B.propL, CREAM, [0, 0, 0.09]);
  if (near) f.fine(0.036).ball([0, 0.055, 0.1], [0.04, 0.04, 0.022], B.propL, GOLD).fine();
  // Sword, along +y from the grip.
  f.rod([[0, 0.1, 0], [0, 0.74, 0], [0, 0.93, 0]], [0.036, 0.012], B.propR, metal("#e8eef6"), true);
  f.rod([[-0.12, 0.085, 0], [0.12, 0.085, 0]], 0.017, B.propR, GOLD);
  f.rod([[0, -0.08, 0], [0, 0.08, 0]], 0.018, B.propR, LEATHER);
  if (near) f.ball([0, -0.1, 0], 0.03, B.propR, GOLD);
  return f.build();
}

/** Pikeman: slashed crimson sleeves and breeches, a steel breastplate, a brimmed helmet with a feather. */
function pikeman(f: Figure): THREE.BufferGeometry {
  const { near } = f, k = headScale(f);
  legs(f, near ? CRIMSON : CRIMSON_DEEP, HOSE, HIDE, 0.094);
  if (near) for (const [s, , , , n] of SIDES) f.fine(0.03).turned([[0.056, 0.49], [0.07, 0.495], [0.07, 0.525], [0.056, 0.53]], n, CREAM, { at: [s * KNEE[0], 0, 0] }).fine();
  torso(f, STEEL, 1.08);
  skirt(f, CRIMSON, 0.79, 0.205);
  if (near) {
    f.fine(0.036).turned([[0.2, 0.795], [0.212, 0.79], [0.207, 0.83], [0.196, 0.835]], B.skirt, CREAM, { flat: 0.84 }).fine();
    // Tassets: steel plates over the front of each thigh.
    for (const s of [-1, 1]) f.block([s * 0.082, 0.955, 0.128], [0.115, 0.17, 0.022], B.skirt, STEEL, [-0.2, s * 0.36, 0], 0.4);
  }
  belt(f, HIDE);
  arms(f, CRIMSON, CRIMSON_DEEP, LEATHER, 0.076);
  if (near) {
    // The slashes: cream lining showing through the puffed cloth.
    f.fine(0.024);
    for (const [s, a, , t] of SIDES) {
      for (const g of [-0.7, 0.7, 2.3, 3.9]) f.block([s * SHOULDER[0] + Math.sin(g) * 0.066, 1.4, Math.cos(g) * 0.066], [0.022, 0.13, 0.022], a, CREAM, [0, g, 0]);
      for (const g of [-0.6, 0.6, 2.4, 3.8]) f.block([s * HIP[0] + Math.sin(g) * 0.078, 0.7, Math.cos(g) * 0.078], [0.02, 0.13, 0.02], t, CREAM, [0, g, 0]);
    }
    f.fine();
  }
  // A short crimson mantle over the plate, so the colour still reads from behind and above.
  f.turned([[0.08, 1.61], [0.13, 1.575], [0.2, 1.505], [0.236, 1.39], [0.218, 1.395]], B.chest, CRIMSON, { flat: 0.8 });
  if (near) f.fine(0.036).turned([[0.228, 1.395], [0.242, 1.39], [0.236, 1.422], [0.224, 1.426]], B.chest, CREAM, { flat: 0.8 }).fine();
  face(f);
  // Kettle helmet: dome, comb and a sloping brim.
  f.turned(cap(f, [[0, 0.185], [0.06, 0.172], [0.105, 0.13], [0.12, 0.065], [0.124, 0.05], [0.2, 0.012], [0.204, 0], [0.12, 0.024]]), B.head, STEEL, { flat: 1.06 });
  if (near) f.turned(cap(f, [[0.118, 0.055], [0.13, 0.058], [0.128, 0.082], [0.116, 0.088]]), B.head, HIDE, { flat: 1.06 });
  // Feather, swept back off the band.
  const plume: V3[] = [onHead(f, 0.085, 0.07, -0.02), onHead(f, 0.11, 0.2, -0.07), onHead(f, 0.1, 0.255, -0.18), onHead(f, 0.085, 0.2, -0.29), onHead(f, 0.075, 0.11, -0.34)];
  const fat = near ? [0.018, 0.043, 0.052, 0.04, 0.01] : [0.04, 0.055, 0.06, 0.045, 0.02];
  for (let i = 0; i + 1 < plume.length; i++) f.limb(plume[i], plume[i + 1], fat[i] * k, fat[i + 1] * k, B.head, CRIMSON);
  if (near) {
    // A short sword at the hip.
    f.fine(0.045).rod([[0.17, 1.03, 0.06], [0.24, 0.62, -0.17]], [0.026, 0.02], B.skirt, HIDE);
    f.rod([[0.165, 1.05, 0.07], [0.15, 1.15, 0.13]], 0.017, B.skirt, GOLD).fine();
  }
  // Pike, along +y from the right hand.
  f.rod([[0, -0.92, 0], [0, 2.1, 0]], 0.019, B.propR, WOOD);
  f.rod([[0, 2.06, 0], [0, 2.18, 0], [0, 2.46, 0]], [0.042, 0.016], B.propR, metal("#e8eef6"), true);
  f.limb([0, 1.96, 0], [0, 2.06, 0], 0.045, 0.026, B.propR, CRIMSON);
  if (near) f.rod([[0, -0.99, 0], [0, -0.9, 0]], 0.024, B.propR, IRON);
  return f.build();
}

/** Archer: a hooded azure mantle over a leather jerkin, a full quiver, a recurved bow. */
function archer(f: Figure): THREE.BufferGeometry {
  const { near } = f, k = headScale(f);
  legs(f, cloth("#3d3650"), near ? LEATHER : HIDE, HIDE, 0.074);
  if (near) for (const [s, , , , n] of SIDES) f.turned([[0.058, 0.4], [0.074, 0.41], [0.072, 0.455], [0.058, 0.46]], n, HIDE, { at: [s * KNEE[0], 0, 0] });
  torso(f, LEATHER);
  skirt(f, near ? AZURE_DEEP : AZURE, 0.74, 0.198);
  if (near) f.fine(0.04).turned([[0.194, 0.745], [0.205, 0.74], [0.201, 0.775], [0.189, 0.78]], B.skirt, CREAM, { flat: 0.84 }).fine();
  belt(f, HIDE);
  arms(f, AZURE_DEEP, LEATHER, SKIN);
  if (near) f.fine(0.04).rod([[-0.17, 1.47, 0.1], [0, 1.27, 0.13], [0.14, 1.1, 0.09]], [0.024, 0.01], B.chest, HIDE).fine();
  f.turned([[0.082, 1.62], [0.135, 1.575], [0.212, 1.495], [0.244, 1.36], [0.226, 1.365]], B.chest, AZURE, { flat: 0.8 });
  if (near) f.fine(0.036).turned([[0.236, 1.365], [0.25, 1.36], [0.244, 1.392], [0.232, 1.396]], B.chest, CREAM, { flat: 0.8 }).fine();
  face(f);
  // Hood: a shell with its opening to the front, a rolled edge, and a point falling behind.
  const open = near ? 1.05 : 0.95;
  f.turned(cap(f, [[0.0, 0.172], [0.06, 0.16], [0.112, 0.115], [0.134, 0.03], [0.13, -0.07], [0.118, -0.15]]), B.head, AZURE, { from: open, arc: Math.PI * 2 - open * 2, flat: 1.12 });
  f.turned(cap(f, [[0.0, 0.172], [0.062, 0.158], [0.116, 0.11], [0.126, 0.072], [0.112, 0.07]]), B.head, AZURE, { from: -1.2, arc: 2.4, flat: 1.14, sides: near ? 8 : 4 });
  f.limb(onHead(f, 0, 0.12, -0.06), onHead(f, 0, 0.055, -0.215), 0.075 * k, 0.026 * k, B.head, AZURE);
  if (near) f.limb(onHead(f, 0, 0.055, -0.215), onHead(f, 0, -0.05, -0.245), 0.026 * k, 0.014 * k, B.head, AZURE_DEEP);
  // Quiver across the back, its arrows fletched in cream and red.
  const low: V3 = [0.1, 1.06, -0.19], high: V3 = [-0.17, 1.44, -0.225];
  f.limb(low, high, 0.052, 0.066, B.chest, HIDE);
  if (near) f.fine(0.045).limb([-0.15, 1.406, -0.222], [-0.166, 1.432, -0.225], 0.071, 0.071, B.chest, GOLD).fine();
  const nocks: V3[] = near ? [[-0.28, 1.58, -0.215], [-0.235, 1.62, -0.25], [-0.225, 1.6, -0.2], [-0.285, 1.55, -0.26]] : [[-0.25, 1.59, -0.235]];
  nocks.forEach((p, i) => {
    f.rod([[-0.17, 1.44, -0.225], p], 0.009, B.chest, WOOD);
    f.block(p, near ? [0.034, 0.095, 0.034] : [0.1, 0.13, 0.1], B.chest, i % 2 ? CRIMSON : CREAM, [0, 0, 0.6]);
  });
  // Bow along y with its belly to -z, and a string whose middle follows the drawing hand.
  const limbUp: V3[] = [[0, 0.07, 0.012], [0, 0.26, -0.01], [0, 0.45, -0.085], [0, 0.57, -0.16], [0, 0.64, -0.15]];
  for (const s of [1, -1]) {
    const p = limbUp.map(([x, y, z]) => [x, y * s, z] as V3);
    f.rod(p, 0.019, B.propL, WOOD);
    if (near) f.fine(0.07).rod([p[3], [0, 0, 0]], 0.005, [B.propL, B.nock], CREAM, false, [[-1, 0, 0], [0, -s, 0]]).fine();
  }
  f.rod([[0, -0.075, 0.012], [0, 0.075, 0.012]], 0.026, B.propL, HIDE);
  f.rod([[0, -0.02, 0], [0, 0.62, 0]], 0.009, B.arrow, WOOD);
  f.rod([[0, 0.62, 0], [0, 0.72, 0]], 0.02, B.arrow, STEEL, true);
  f.block([0, 0.07, 0], [0.04, 0.11, 0.012], B.arrow, CREAM);
  return f.build();
}

/** Mage: a long violet robe with bell sleeves, gold at the hems, a wide pointed hat, a crystal staff. */
function mage(f: Figure): THREE.BufferGeometry {
  const { near } = f, k = headScale(f);
  for (const [s, , , , n, foot] of SIDES) {
    // Only what shows below the robe: a knee drawn inside it would poke through the cloth in a stride.
    f.limb([s * ANKLE[0], 0.24, 0], side(ANKLE, s), 0.05, 0.045, n, INK);
    f.limb(side(ANKLE, s, 0, -0.025, -0.03), side(ANKLE, s, 0, -0.045, 0.15), 0.052, 0.036, foot, HIDE);
  }
  torso(f, VIOLET, 1.02);
  const robe: [number, number][] = [[0.126, 1.12], [0.138, 1.0], [0.18, 0.72], [0.232, 0.36], [0.285, 0.1], [0.265, 0.1]];
  f.turned(robe, B.skirt, VIOLET, { flat: 0.9 });
  if (near) {
    f.fine(0.05).turned([[0.266, 0.17], [0.281, 0.165], [0.294, 0.095], [0.275, 0.095]], B.skirt, GOLD, { flat: 0.9 });
    // A darker panel down the front, edged in cream.
    const front = (w: number, out: number, y0: number, y1: number) => (u: number, v: number): V3 => {
      const y = y0 + (y1 - y0) * v, i = robe.findIndex(([, h]) => h < y), a = robe[i - 1], b = robe[i], r = a[0] + ((b[0] - a[0]) * (a[1] - y)) / (a[1] - b[1]), x = u * w * (0.55 + 0.45 * v);
      return [-x, y, Math.sqrt(Math.max(0, r * r - x * x)) * 0.9 + out];
    };
    f.fine(0.03).sheet(front(0.118, 0.012, 1.02, 0.175), B.skirt, CREAM, VIOLET_DEEP, 4, 5);
    f.fine().sheet(front(0.092, 0.02, 1.02, 0.175), B.skirt, VIOLET_DEEP, VIOLET_DEEP, 4, 5);
  }
  belt(f, GOLD);
  for (const [s, a, e] of SIDES) {
    f.limb(side(SHOULDER, s), side(ELBOW, s), 0.07, 0.06, a, VIOLET);
    f.turned([[0.05, 1.23], [0.066, 1.14], [0.105, 1.0], [0.12, 0.965], [0.09, 0.985]], e, VIOLET, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    if (near) f.fine(0.036).turned([[0.108, 0.99], [0.122, 0.985], [0.127, 0.955], [0.11, 0.957]], e, GOLD, { at: [s * ELBOW[0], 0, ELBOW[2]] }).fine();
    f.limb(side(ELBOW, s, 0, -0.1), side(HAND, s, 0, 0.03), 0.036, 0.034, e, VIOLET_DEEP).ball(side(HAND, s), near ? [0.04, 0.05, 0.044] : 0.054, e, SKIN);
  }
  f.turned([[0.078, 1.62], [0.125, 1.575], [0.195, 1.505], [0.228, 1.385], [0.21, 1.39]], B.chest, VIOLET_DEEP, { flat: 0.82 });
  if (near) f.fine(0.036).turned([[0.22, 1.39], [0.234, 1.385], [0.228, 1.417], [0.216, 1.421]], B.chest, GOLD, { flat: 0.82 }).fine();
  face(f);
  if (near) f.turned([[0.112, 0.06], [0.116, 0.0], [0.108, -0.09], [0.075, -0.15]].map(([r, y]) => [r * k, HEAD_Y + y * k] as [number, number]), B.head, cloth("#c9c2d6"), { from: 1.0, arc: Math.PI * 2 - 2, flat: 1.06 });
  // Hat: a soft brim, a gold band, and a crown that bends as it narrows.
  f.turned(cap(f, [[0.105, 0.1], [0.2, 0.065], [0.258, 0.03], [0.262, 0.022], [0.19, 0.05], [0.09, 0.08]]), B.head, VIOLET, { flat: 1.04 });
  if (near) f.fine(0.06).turned(cap(f, [[0.108, 0.085], [0.128, 0.088], [0.121, 0.13], [0.1, 0.135]]), B.head, GOLD).fine();
  f.limb(onHead(f, 0, 0.1, 0), onHead(f, 0, 0.24, -0.02), 0.112 * k, 0.078 * k, B.head, VIOLET);
  f.limb(onHead(f, 0, 0.24, -0.02), onHead(f, 0.015, 0.37, -0.075), 0.078 * k, 0.042 * k, B.head, VIOLET);
  f.limb(onHead(f, 0.015, 0.37, -0.075), onHead(f, 0.03, 0.43, -0.17), 0.042 * k, 0.012 * k, B.head, VIOLET);
  // Staff, along +y from the right hand: a gold crescent holding a crystal.
  f.rod([[0, -0.86, 0], [0, 0.62, 0], [0.012, 0.84, 0]], 0.02, B.propR, WOOD);
  const horn: V3[] = [[0, 0.82, 0], [0.1, 0.89, 0], [0.125, 1.0, 0], [0.07, 1.11, 0]];
  for (const s of [1, -1]) f.rod(horn.map(([x, y, z]) => [x * s, y, z] as V3), 0.019, B.propR, GOLD, true);
  f.add(new THREE.OctahedronGeometry(near ? 0.075 : 0.1), B.propR, { col: hex("#ff8fe4"), mat: 3 }, [0, 0.99, 0], undefined, [1, 1.35, 1]);
  // A book in the crook of the left arm.
  f.block([0, 0.03, 0.03], [0.17, 0.22, 0.055], B.propL, HIDE, undefined, 0.15);
  if (near) f.block([0.008, 0.03, 0.03], [0.168, 0.2, 0.04], B.propL, CREAM, undefined, 0.1).block([0, 0.03, 0.06], [0.05, 0.05, 0.012], B.propL, GOLD);
  return f.build();
}

// ---- how they move ----

export const wide = { footR: [-0.17, 0.09, -0.2] as V3, footL: [0.13, 0.09, 0.22] as V3 };

/** Standing about: breath, and a slow shift of weight. */
export const breathe = (p: Pose, amount = 1) => (t: number): Pose => {
  const a = t * Math.PI * 2, s = Math.sin(a) * amount;
  const up = (v: V3): V3 => [v[0], v[1] + 0.008 * s, v[2]];
  return { ...p, hip: [p.hip[0] + 0.008 * Math.cos(a) * amount, p.hip[1] - 0.004 + 0.004 * s, p.hip[2]], chest: [p.chest[0] - 1.6 * s, p.chest[1], p.chest[2]], handR: up(p.handR), handL: up(p.handL), cape: [p.cape[0] + 1.5 * s, 3 * Math.cos(a) * amount, Math.cos(a) * amount], head: [p.head[0] + s, p.head[1], p.head[2]] };
};

export interface Drill { parade: Pose; guard: Pose; run: Partial<Pose>; stride?: number; attack: (guard: Pose) => (t: number) => Pose }

/** A mage's robe allows a shorter step. */
const MAGE_STRIDE = 0.7;
export const strideOf = (type: UnitType) => STRIDE * (type === "mage" ? MAGE_STRIDE : 1);

export const DRILL: Record<UnitType, Drill> = {
  sword: {
    parade: { ...STAND, handR: [-0.3, 1.1, 0.17], aimR: [-0.05, 0.96, -0.2], faceR: [1, 0, 0], handL: [0.26, 1.17, 0.24], aimL: [0, 1, 0], faceL: [0.25, 0.05, 1] },
    guard: { ...STAND, ...wide, hip: [0, 0.9, 0], hipRot: [4, -14, 0], chest: [6, -10, 0], head: [-4, 22, 0], handR: [-0.4, 1.36, -0.02], aimR: [-0.12, 0.86, -0.42], faceR: [1, 0, 0], handL: [0.15, 1.27, 0.37], aimL: [0.05, 1, -0.05], faceL: [0.1, 0.05, 1], cape: [10, 0, 0] },
    run: { handR: [-0.36, 1.16, 0.1], aimR: [-0.1, 0.72, 0.62], faceR: [1, 0, 0], handL: [0.24, 1.22, 0.28], faceL: [0.4, 0.05, 1] },
    attack: (g) => keyed(g, [
      [0, {}],
      [0.3, { hip: [-0.02, 0.92, -0.06], chest: [-4, -34, 0], handR: [-0.38, 1.72, -0.16], aimR: [-0.25, 0.35, -0.9], cape: [6, 10, 0] }],
      [0.44, { hip: [0.03, 0.85, 0.14], chest: [18, 30, 0], head: [-10, -14, 0], handR: [-0.02, 1.34, 0.5], aimR: [0.2, 0.05, 0.97], cape: [24, 22, 0], footL: [0.13, 0.09, 0.36] }, true],
      [0.58, { cape: [16, -12, 0], chest: [20, 38, 0], handR: [0.16, 1.02, 0.36], aimR: [0.72, -0.62, 0.3] }],
      [1, g],
    ]),
  },
  pike: {
    parade: { ...STAND, handR: [-0.35, 1.0, 0.13], aimR: [0, 1, 0.01], handL: [0.31, 0.98, 0.05] },
    guard: { ...STAND, ...wide, hip: [0, 0.89, 0], hipRot: [6, -26, 0], chest: [10, -14, 0], head: [-10, 38, 0], handR: [-0.22, 1.12, -0.16], aimR: [0.1, 0.3, 0.95], grip: [0, 0.52, 0] },
    run: { handR: [-0.24, 1.1, 0], aimR: [0.12, 0.8, 0.58], grip: [0, 0.4, 0] },
    attack: (g) => keyed(g, [
      [0, {}],
      [0.34, { hip: [0, 0.9, -0.12], handR: [-0.24, 1.14, -0.32] }],
      [0.46, { hip: [0, 0.83, 0.2], chest: [22, 16, 0], head: [-16, 6, 0], handR: [-0.13, 1.17, 0.12], aimR: [0.04, 0.24, 0.97], footL: [0.13, 0.09, 0.46] }, true],
      [0.62, {}],
      [1, g],
    ]),
  },
  archer: {
    parade: { ...STAND, handL: [0.33, 1.02, 0.13], aimL: [0.06, 1, 0.1], faceL: [0.2, 0, 1], handR: [-0.31, 0.95, 0.04] },
    guard: { ...STAND, ...wide, hip: [0, 0.94, 0], hipRot: [0, -40, 0], chest: [4, -20, 0], head: [-6, 54, 0], handL: [0.22, 1.12, 0.38], aimL: [-0.35, 0.92, 0.1], faceL: [0.1, 0.1, 1], handR: [-0.05, 1.08, 0.2] },
    run: { handL: [0.33, 1.08, 0.16], aimL: [0.1, 0.8, 0.6], faceL: [0.4, -0.5, 0.7], handR: [-0.31, 1.1, 0.1] },
    attack: (g) => {
      const aim: Partial<Pose> = { hipRot: [0, -52, 0], chest: [-14, -30, 0], head: [-12, 78, 0], handL: [0.07, 1.68, 0.56], aimL: [0, 0.94, -0.34], faceL: [0, 0.34, 0.94] };
      return keyed(g, [
        [0, {}],
        [0.17, { handR: [-0.2, 1.72, -0.2], chest: [0, -34, 0] }],
        [0.34, { ...aim, handR: [0.01, 1.62, 0.41], arrow: [1, 0, 0], grip: [0, 0, 1] }],
        [0.6, { handR: [-0.1, 1.47, -0.03] }],
        [0.71, { handR: [-0.11, 1.465, -0.05] }],
        [0.735, { handR: [-0.24, 1.5, -0.2], arrow: [0, 0, 0], grip: [0, 0, 0] }, true],
        [0.86, {}],
        [1, g],
      ]);
    },
  },
  mage: {
    parade: { ...STAND, handR: [-0.36, 1.0, 0.17], aimR: [0, 1, 0.02], handL: [0.2, 1.14, 0.2], aimL: [-0.1, 0.96, 0.2], faceL: [0.35, 0, 1] },
    guard: { ...STAND, ...wide, hip: [0, 0.95, 0], hipRot: [0, -12, 0], chest: [4, -6, 0], head: [-6, 16, 0], handR: [-0.32, 1.2, 0.26], aimR: [0.08, 0.96, 0.24], handL: [0.22, 1.16, 0.2], aimL: [-0.1, 0.96, 0.2], faceL: [0.35, 0, 1] },
    run: { handR: [-0.34, 1.12, 0.2], aimR: [0, 0.9, 0.44], handL: [0.2, 1.14, 0.18], faceL: [0.35, 0, 1], skirt: [-9, 0, 0] },
    stride: MAGE_STRIDE,
    attack: (g) => keyed(g, [
      [0, {}],
      [0.4, { hip: [0, 0.96, -0.05], chest: [-12, -20, 0], head: [-18, 16, 0], handR: [-0.3, 1.66, 0.02], aimR: [-0.12, 0.94, -0.3], skirt: [-3, 0, 0] }],
      [0.54, {}],
      [0.64, { hip: [0, 0.9, 0.12], chest: [16, 22, 0], head: [-14, -10, 0], handR: [-0.12, 1.42, 0.5], aimR: [0.04, 0.62, 0.78], skirt: [8, 0, 0] }, true],
      [0.8, {}],
      [1, g],
    ]),
  },
};

const FLAIL: Pose = { ...STAND, hip: [0, 0.98, 0], chest: [-12, 12, 6], head: [14, 0, 10], handR: [-0.62, 1.72, 0.12], aimR: [-0.6, 0.7, 0.3], handL: [0.6, 1.62, 0.16], footR: [-0.3, 0.34, -0.3], footL: [0.3, 0.22, 0.26], toes: [30, 24, 0], cape: [26, 30, 8] };
export const flailing = (t: number): Pose => {
  const s = Math.sin(t * Math.PI * 2), c = Math.cos(t * Math.PI * 2);
  return { ...FLAIL, handR: [-0.62, 1.7 + 0.16 * s, 0.2 * c], handL: [0.6, 1.62 - 0.18 * c, 0.2 * s], footR: [-0.24, 0.34 + 0.1 * c, -0.3 * s], footL: [0.24, 0.26 - 0.1 * c, 0.3 * s] };
};
/** Flat out, two ways: everything close to one plane, since the ground is right there. */
export const FALLEN: Pose[] = [
  { ...STAND, chest: [0, 0, 9], head: [0, 34, 8], handR: [-0.6, 1.7, 0], aimR: [-0.8, 0.6, 0], faceR: [0, 0, 1], handL: [0.52, 1.08, 0], aimL: [0.4, 0.9, 0], footR: [-0.3, 0.16, 0], footL: [0.16, 0.12, 0], toes: [50, 50, 0], cape: [1, 0, 0] },
  { ...STAND, chest: [0, 0, -7], head: [0, -30, -6], handR: [-0.55, 1.14, 0], aimR: [-0.9, -0.3, 0], handL: [0.5, 1.8, 0], aimL: [0.8, 0.5, 0], footR: [-0.13, 0.12, 0], footL: [0.34, 0.24, 0], toes: [50, 50, 0], cape: [1, 0, 0] },
];

export type Move = "parade" | "guard" | "run" | "attack" | "flail" | "fallen";
export interface SoldierKit { cuts: THREE.BufferGeometry[]; bones: THREE.DataTexture; clips: Record<Move, Clip> }

const BODY: Record<UnitType, (f: Figure) => THREE.BufferGeometry> = { sword: swordsman, pike: pikeman, archer, mage };

export const soldierKit = (type: UnitType): SoldierKit => kitOf(BODY[type], DRILL[type]);

/** A body and its drill, ready to draw. */
export function kitOf(body: (f: Figure) => THREE.BufferGeometry, d: Drill): SoldierKit {
  const { texture, clips } = bake<Move>({
    parade: [8, true, breathe(d.parade)],
    guard: [8, true, breathe(d.guard, 1.6)],
    run: [16, true, running(d.run, d.stride)],
    attack: [20, false, d.attack(d.guard)],
    flail: [8, true, flailing],
    fallen: [2, false, (t) => FALLEN[Math.round(t)]],
  });
  return { cuts: [...CUTS.map((finest) => new Figure(finest)), new Figure(CUTS[2], true)].map(body), bones: texture, clips };
}

/** An arrow in flight, along +z: drawn like a soldier's gear, so it too stays a pixel wide from far off. */
export function arrowKit(): SoldierKit {
  const f = new Figure(CUTS[0]);
  f.rod([[0, 0, -0.45], [0, 0, 0.4]], 0.012, 0, WOOD).rod([[0, 0, 0.4], [0, 0, 0.58]], 0.03, 0, STEEL, true);
  f.block([0, 0, -0.4], [0.08, 0.02, 0.18], 0, CREAM).block([0, 0, -0.4], [0.02, 0.08, 0.18], 0, CREAM);
  const bones = new THREE.DataTexture(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]), 3, 1, THREE.RGBAFormat, THREE.FloatType);
  bones.needsUpdate = true;
  const still = { row: 0, frames: 1 };
  return { cuts: [f.build()], bones, clips: { parade: still, guard: still, run: still, attack: still, flail: still, fallen: still } };
}
