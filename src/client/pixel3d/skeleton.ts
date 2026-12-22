// The soldiers' skeleton and their movements. A pose is authored as where the hands, feet and weapon should be; two-bone
// limbs are solved to reach them, so hands stay on the pike and feet stay on the ground. Every frame of every movement
// is worked out once at load into a small texture of bone matrices, and the vertex shader reads one row of it per
// soldier: a thousand soldiers cost the same as before, four draw calls.

import * as THREE from "three";

export type V3 = [number, number, number];

/** Facing +z, so a soldier's right hand is at -x. */
export const B = {
  pelvis: 0, chest: 1, head: 2, armR: 3, foreR: 4, armL: 5, foreL: 6, thighR: 7, shinR: 8, footR: 9,
  thighL: 10, shinL: 11, footL: 12, cape: 13, skirt: 14, propR: 15, propL: 16, nock: 17, arrow: 18, capeLow: 19,
} as const;
export const BONES = 20;

export const HIP: V3 = [0.092, 1.0, 0], KNEE: V3 = [0.092, 0.54, 0], ANKLE: V3 = [0.092, 0.09, 0];
export const SHOULDER: V3 = [0.205, 1.49, -0.01], ELBOW: V3 = [0.205, 1.2, -0.01], HAND: V3 = [0.205, 0.92, -0.01];
const PELVIS: V3 = [0, 1.0, 0], WAIST: V3 = [0, 1.07, 0], NECK: V3 = [0, 1.57, 0], CAPE: V3 = [0, 1.5, -0.12], CAPE_LOW: V3 = [0, 1.05, -0.2];
const THIGH = 0.46, SHIN = 0.45, UPPER = 0.29, FORE = 0.28;
/** How far the bowstring rests behind the grip. */
export const BRACE = 0.16;

/** One held position. Lengths are in the soldier's own space, angles in degrees. */
export interface Pose {
  hip: V3;
  hipRot: V3;
  chest: V3;
  head: V3;
  /** Hands, and which way each held thing points (its long axis) and faces. */
  handR: V3;
  aimR: V3;
  faceR: V3;
  handL: V3;
  aimL: V3;
  faceL: V3;
  /** Ankles, and how far the toes point down. */
  footR: V3;
  footL: V3;
  toes: V3;
  /** Swing out behind, the further bend of its lower half, and sideways sway. */
  cape: V3;
  skirt: V3;
  /** Slides the right-hand weapon along its length; above 0, puts the left hand that far up its shaft; draw of the bow 0 to 1. */
  grip: V3;
  /** An arrow on the string: 1 shown, 0 hidden. */
  arrow: V3;
}

export const STAND: Pose = {
  hip: [0, 0.975, 0], hipRot: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
  handR: [-0.27, 0.95, 0.06], aimR: [0, 1, 0], faceR: [0, 0, 1], handL: [0.27, 0.95, 0.06], aimL: [0, 1, 0], faceL: [0, 0, 1],
  footR: [-0.105, 0.09, 0], footL: [0.105, 0.09, 0], toes: [0, 0, 0], cape: [4, 0, 0], skirt: [0, 0, 0], grip: [0, 0, 0], arrow: [0, 0, 0],
};

const NAMES = Object.keys(STAND) as (keyof Pose)[];
export function blend(a: Pose, b: Pose, k: number): Pose {
  const out = {} as Pose;
  for (const n of NAMES) out[n] = [0, 1, 2].map((i) => a[n][i] + (b[n][i] - a[n][i]) * k) as V3;
  out.arrow = k < 1 ? a.arrow : b.arrow;
  return out;
}

/** Keyed positions through a movement, 0 to 1. `snap` keys arrive fast, for blows. */
export type Keys = [at: number, pose: Partial<Pose>, snap?: boolean][];
export function keyed(base: Pose, keys: Keys): (t: number) => Pose {
  let prev = base;
  const full = keys.map(([at, p, snap]) => ({ at, snap, pose: (prev = { ...prev, ...p }) }));
  return (t) => {
    let i = full.findIndex((k) => k.at > t);
    if (i < 0) i = full.length;
    if (i === 0) return full[0].pose;
    if (i === full.length) return full[i - 1].pose;
    const a = full[i - 1], b = full[i], k = (t - a.at) / (b.at - a.at);
    return blend(a.pose, b.pose, b.snap ? 1 - (1 - k) * (1 - k) : k * k * (3 - 2 * k));
  };
}

/** Ground one full stride of the run covers, for feet that don't slide. */
export const STRIDE = 3;
const PLANT = 0.3;

/** A run: planted feet travel back under the body, then swing through. */
export function running(carry: Partial<Pose>, stride = 1): (t: number) => Pose {
  const front = 0.42, back = front - STRIDE * PLANT;
  const foot = (u: number): [V3, number] => {
    u = ((u % 1) + 1) % 1;
    if (u < PLANT) { const k = u / PLANT; return [[0, 0.09 + 0.07 * Math.max(0, k - 0.6) / 0.4, (front + (back - front) * k) * stride], k > 0.5 ? (k - 0.5) * 90 : -14 * (1 - k * 2)]; }
    const k = (u - PLANT) / (1 - PLANT), e = k * k * (3 - 2 * k);
    return [[0, 0.09 + 0.07 * (1 - k) + Math.sin(Math.PI * Math.min(1, k * 1.1)) * 0.36 * stride, (back + (front - back) * e) * stride], 62 * (1 - k) - 14 * k];
  };
  const base: Pose = { ...STAND, ...carry };
  return (t) => {
    const a = t * Math.PI * 2, [r, tr] = foot(t), [l, tl] = foot(t + 0.5);
    // Hips lead with the forward leg, shoulders and arms go against them, and everything is highest between footfalls.
    const c = Math.cos(a + 0.1) * stride, up = Math.sin(a * 2 + 2.8), flap = Math.sin(a * 2 + 1.2);
    const sway = (v: V3, dz: number): V3 => [v[0], v[1] + 0.015 * up, v[2] + dz];
    return {
      ...base,
      hip: [0, 0.92 + 0.04 * up * stride, 0.03],
      hipRot: [6, 8 * c, 0],
      chest: [base.chest[0] + 9, base.chest[1] - 18 * c, 0],
      head: [-9 + base.head[0], base.head[1] + 9 * c, 0],
      handR: sway(base.handR, -0.1 * c),
      handL: base.grip[1] > 0 ? base.handL : sway(base.handL, 0.13 * c),
      footR: [-0.08, r[1], r[2]],
      footL: [0.08, l[1], l[2]],
      toes: [tr, tl, 0],
      cape: [30 + 5 * flap, 6 + 15 * Math.sin(a * 2 - 0.4), 2 * c],
      skirt: [base.skirt[0] + 8 + 3 * flap, 0, 0],
    };
  };
}

const M = THREE.Matrix4, vec = (v: V3, side = 1) => new THREE.Vector3(v[0] * side, v[1], v[2]);
const rad = (v: V3) => new M().makeRotationFromEuler(new THREE.Euler(...(v.map((d) => (d * Math.PI) / 180) as V3), "YXZ"));
const shift = (v: V3 | THREE.Vector3, k = 1) => (Array.isArray(v) ? new M().makeTranslation(v[0] * k, v[1] * k, v[2] * k) : new M().makeTranslation(v.x * k, v.y * k, v.z * k));
const about = (p: V3, r: V3) => shift(p).multiply(rad(r)).multiply(shift(p, -1));

/** Axes with +y along `up` and +z as near `face` as it can be. */
function frame(at: THREE.Vector3, up: THREE.Vector3, face: THREE.Vector3): THREE.Matrix4 {
  const y = up.clone().normalize(), x = y.clone().cross(face);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  return new M().makeBasis(x, y, x.clone().cross(y)).setPosition(at);
}

/** Bend a limb from `a` to reach `b`, its joint out towards `pole`. */
function reach(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const d = b.clone().sub(a), len = Math.min(Math.max(d.length(), 0.12), l1 + l2 - 0.004);
  d.normalize();
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return [a.clone().addScaledVector(d, along).addScaledVector(side, out), a.clone().addScaledVector(d, len)];
}

function solve(p: Pose): THREE.Matrix4[] {
  const m: THREE.Matrix4[] = [];
  const pelvis = shift(p.hip).multiply(rad(p.hipRot)).multiply(shift(PELVIS, -1));
  const chest = pelvis.clone().multiply(about(WAIST, p.chest));
  m[B.pelvis] = pelvis;
  m[B.chest] = chest;
  m[B.head] = chest.clone().multiply(about(NECK, p.head));
  m[B.cape] = chest.clone().multiply(about(CAPE, [p.cape[0], 0, p.cape[2]]));
  m[B.capeLow] = m[B.cape].clone().multiply(about(CAPE_LOW, [p.cape[1], 0, p.cape[2]]));
  m[B.skirt] = pelvis.clone().multiply(about(WAIST, p.skirt));
  // Hands are given for a body at rest; they ride along with the hips.
  const drift = vec(p.hip).sub(vec(STAND.hip));
  const segment = (from: THREE.Vector3, to: THREE.Vector3, rest: V3, side: number, face: THREE.Vector3) => frame(from, from.clone().sub(to), face).multiply(shift(vec(rest, side), -1));
  const aimR = vec(p.aimR).normalize(), handR = vec(p.handR).add(drift);
  const handL = p.grip[1] > 0 ? handR.clone().addScaledVector(aimR, p.grip[1]) : vec(p.handL).add(drift);
  const arm = (side: number, hand: THREE.Vector3, upper: number, fore: number): THREE.Vector3 => {
    const s = vec(SHOULDER, side).applyMatrix4(chest), [elbow, end] = reach(s, hand, UPPER, FORE, new THREE.Vector3(side * 0.55, -0.75, -0.55));
    const face = new THREE.Vector3(0, 0, 1);
    m[upper] = segment(s, elbow, SHOULDER, side, face);
    m[fore] = segment(elbow, end, ELBOW, side, face);
    return end;
  };
  const endR = arm(-1, handR, B.armR, B.foreR), endL = arm(1, handL, B.armL, B.foreL);
  const leg = (side: number, ankle: V3, toe: number, thigh: number, shin: number, foot: number) => {
    const h = vec(HIP, side).applyMatrix4(pelvis), [knee, end] = reach(h, vec(ankle), THIGH, SHIN, new THREE.Vector3(side * 0.16, 0, 1));
    const face = new THREE.Vector3(side * 0.12, 0, 1);
    m[thigh] = segment(h, knee, HIP, side, face);
    m[shin] = segment(knee, end, KNEE, side, face);
    m[foot] = shift(end).multiply(rad([toe, side * 9, 0])).multiply(shift(vec(ANKLE, side), -1));
  };
  leg(-1, p.footR, p.toes[0], B.thighR, B.shinR, B.footR);
  leg(1, p.footL, p.toes[1], B.thighL, B.shinL, B.footL);
  m[B.propR] = frame(endR.addScaledVector(aimR, p.grip[0]), aimR, vec(p.faceR));
  const bow = frame(endL, vec(p.aimL), vec(p.faceL));
  m[B.propL] = bow;
  // The string's middle: at rest behind the grip, or back at the drawing hand.
  const rest = new THREE.Vector3(0, 0, -BRACE).applyMatrix4(bow), nock = rest.lerp(endR, p.grip[2]);
  m[B.nock] = frame(nock, endL.clone().sub(nock), new THREE.Vector3(0, 1, 0.01));
  m[B.arrow] = m[B.nock].clone().scale(new THREE.Vector3().setScalar(p.arrow[0] ? 1 : 0.0001));
  return m;
}

export interface Clip { row: number; frames: number }

/** Bake movements into a texture: three texels a bone, one row a frame. */
export function bake<K extends string>(moves: Record<K, [frames: number, loop: boolean, pose: (t: number) => Pose]>): { texture: THREE.DataTexture; clips: Record<K, Clip> } {
  const clips = {} as Record<K, Clip>, rows: THREE.Matrix4[][] = [];
  for (const name of Object.keys(moves) as K[]) {
    const [frames, loop, pose] = moves[name];
    clips[name] = { row: rows.length, frames };
    for (let i = 0; i < frames; i++) rows.push(solve(pose(loop ? i / frames : i / Math.max(1, frames - 1))));
  }
  const data = new Float32Array(rows.length * BONES * 12);
  rows.forEach((row, r) => row.forEach((m, b) => {
    const e = m.elements, at = (r * BONES + b) * 12;
    for (let k = 0; k < 3; k++) data.set([e[k], e[4 + k], e[8 + k], e[12 + k]], at + k * 4);
  }));
  const texture = new THREE.DataTexture(data, BONES * 3, rows.length, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return { texture, clips };
}
