// The 3D camera behind the cinematic. The board is a flat world plane; the normal view is that plane seen by an
// orthographic camera tilted down at ELEV0, so a scene pixel maps to a world point by undoing that tilt: across
// is unchanged, down the screen is depth divided by the tilt's foreshortening. Sprites stand up off the plane
// facing the camera, so in the normal view they look exactly as the 2D renderer draws them.

import { HEX_H, HEX_W } from "../gfx/sprites";

export type V3 = [number, number, number];

/** How much the normal view squashes depth: a regular hex 32 wide is 27.7 deep, drawn 18 tall. */
export const FORESHORTEN = HEX_H / ((HEX_W * Math.sqrt(3)) / 2);
/** The normal view's tilt below the horizon. */
export const ELEV0 = Math.asin(FORESHORTEN);
/** World units per pixel of vertical rise in the normal view (a 7 px plate side is 9 units tall). */
export const RISE = 1 / Math.cos(ELEV0);

/** A camera shot, in the scene's own pixel coordinates where it can be. */
export interface Cam3 {
  /** Ground point the camera looks at, in scene pixels. */
  tx: number;
  ty: number;
  /** How far above the deck it aims. */
  lift: number;
  /** 1 shows as much as the normal view. */
  zoom: number;
  /** Angle above the horizon the camera sits at; ELEV0 is the normal view. */
  elev: number;
  /** Turn around the target; 0 looks from the normal view's side. */
  azim: number;
  /** Vertical field of view; tiny is flat like the normal view, wide is a close lens. */
  fov: number;
  roll: number;
  /** Depth-of-field strength: blur radius, in screen pixels, of something infinitely far. */
  aperture: number;
  /** Where the lens is focused (scene pixels and lift). */
  fx: number;
  fy: number;
  flift: number;
  /** Where on screen (scene pixels) the target appears: the lens is shifted so the arena can sit off-centre. */
  sx: number;
  sy: number;
}

export const regularCam = (W: number, H: number): Cam3 => ({
  tx: W / 2,
  ty: H / 2,
  lift: 0,
  zoom: 1,
  elev: ELEV0,
  azim: 0,
  fov: 0.012,
  roll: 0,
  aperture: 0,
  fx: W / 2,
  fy: H / 2,
  flift: 0,
  sx: W / 2,
  sy: H / 2,
});

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function lerpCam3(a: Cam3, b: Cam3, t: number): Cam3 {
  return {
    tx: lerp(a.tx, b.tx, t),
    ty: lerp(a.ty, b.ty, t),
    lift: lerp(a.lift, b.lift, t),
    zoom: Math.exp(lerp(Math.log(a.zoom), Math.log(b.zoom), t)),
    elev: lerp(a.elev, b.elev, t),
    azim: lerp(a.azim, b.azim, t),
    // in log space, so the lens widens evenly: the dolly zoom out of the flat view
    fov: Math.exp(lerp(Math.log(a.fov), Math.log(b.fov), t)),
    roll: lerp(a.roll, b.roll, t),
    aperture: lerp(a.aperture, b.aperture, t),
    fx: lerp(a.fx, b.fx, t),
    fy: lerp(a.fy, b.fy, t),
    flift: lerp(a.flift, b.flift, t),
    sx: lerp(a.sx, b.sx, t),
    sy: lerp(a.sy, b.sy, t),
  };
}

// ------------------------------------------------------------------------------------------------ vectors

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mulS = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Column-major a * b. */
export function mul4(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}

export interface RenderCam {
  eye: V3;
  /** Where the eye is for the surroundings: the flat lens of the normal view sits miles away, outside the shaft,
   *  so fog, the shaft walls and the floodlights are worked out from a point no further than the arena's edge. */
  viewEye: V3;
  target: V3;
  /** Forward, and right and up without the roll (what sprites face). */
  f: V3;
  r: V3;
  u: V3;
  /** Right and up with the roll (what the lens sees). */
  rr: V3;
  ur: V3;
  fov: number;
  aspect: number;
  near: number;
  far: number;
  vp: Float32Array;
  /** Distance to the point in focus, and the blur of infinity in screen pixels. */
  focus: number;
  aperture: number;
  /** Screen pixels per world unit at distance 1. */
  pxPerUnit: number;
  /** The lens shift, in normalised screen units (where the target lands). */
  shift: [number, number];
  tanH: number;
}

/** Scene pixel to world, given the arena's centre in scene pixels. */
export function toWorld(x: number, y: number, ox: number, oy: number, h = 0): V3 {
  return [x - ox, h, (y - oy) / FORESHORTEN];
}

/**
 * The render camera for a shot. `H` is the scene's height in pixels (zoom 1 shows that much); `pxH` the output's.
 * `shake` is screen shake in scene pixels and `punch` multiplies the zoom.
 */
export function renderCam(c: Cam3, ox: number, oy: number, H: number, aspect: number, pxH: number, shake: { x: number; y: number }, punch: number): RenderCam {
  const elev = Math.max(-1.35, Math.min(1.45, c.elev));
  const zoom = c.zoom * punch;
  let target = toWorld(c.tx, c.ty, ox, oy, c.lift);
  const tanH = Math.tan(c.fov / 2);
  const D = H / zoom / (2 * tanH);
  const dir: V3 = [Math.sin(c.azim) * Math.cos(elev), Math.sin(elev), Math.cos(c.azim) * Math.cos(elev)];
  const f = mulS(dir, -1);
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  // shake moves the camera the other way to the picture
  const sh = add(mulS(r, -shake.x / zoom), mulS(u, shake.y / zoom));
  target = add(target, sh);
  const eye = add(target, mulS(dir, D));
  const cs = Math.cos(c.roll), sn = Math.sin(c.roll);
  const rr = add(mulS(r, cs), mulS(u, sn));
  const ur = sub(mulS(u, cs), mulS(r, sn));
  const near = Math.max(0.5, D - 2600);
  const far = D + 4200;
  const view = new Float32Array([rr[0], ur[0], -f[0], 0, rr[1], ur[1], -f[1], 0, rr[2], ur[2], -f[2], 0, -dot(rr, eye), -dot(ur, eye), dot(f, eye), 1]);
  const t = 1 / tanH;
  const W = H * aspect;
  const shx = (c.sx - W / 2) / (W / 2), shy = -(c.sy - H / 2) / (H / 2);
  const proj = new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, -shx, -shy, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
  const fp = toWorld(c.fx, c.fy, ox, oy, c.flift);
  const focus = Math.max(1, dot(sub(fp, eye), f));
  // as far as a 0.55 lens would stand to show the same: the backdrop is drawn through that lens at the narrowest
  const viewEye = add(target, mulS(dir, Math.min(D, H / zoom / (2 * Math.tan(0.275)))));
  return { eye, viewEye, target, f, r, u, rr, ur, fov: c.fov, aspect, near, far, vp: mul4(proj, view), focus, aperture: c.aperture, pxPerUnit: pxH / (2 * tanH), shift: [shx, shy], tanH };
}

/** The scene pixel on the deck under a screen point (x, y in scene pixels of a W×H screen), or null above the
 *  horizon. `h` is the height of the plane to hit. */
export function pickGround(rc: RenderCam, x: number, y: number, W: number, H: number, ox: number, oy: number, h = 0): { x: number; y: number } | null {
  const nx = (x / W) * 2 - 1 - rc.shift[0], ny = 1 - (y / H) * 2 - rc.shift[1];
  const d = add(rc.f, add(mulS(rc.rr, nx * rc.tanH * rc.aspect), mulS(rc.ur, ny * rc.tanH)));
  if (Math.abs(d[1]) < 1e-6) return null;
  const k = (h - rc.eye[1]) / d[1];
  if (k <= 0) return null;
  const p = add(rc.eye, mulS(d, k));
  return { x: p[0] + ox, y: p[2] * FORESHORTEN + oy };
}

/** Where a world point lands on a W×H screen, in scene pixels; null behind the camera. */
export function projectTo(rc: RenderCam, p: V3, W: number, H: number): { x: number; y: number; depth: number } | null {
  const v = rc.vp;
  const w = v[3] * p[0] + v[7] * p[1] + v[11] * p[2] + v[15];
  if (w <= 1e-3) return null;
  const nx = (v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12]) / w;
  const ny = (v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13]) / w;
  return { x: ((nx + 1) / 2) * W, y: ((1 - ny) / 2) * H, depth: w };
}
