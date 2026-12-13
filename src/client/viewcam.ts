// The player's camera in the 3D view: drag to pan, wheel or pinch to zoom, and a short turn either way that springs
// back when you let go, so the board always settles at the angle the art was drawn for.
//
// Mouse: left-drag on the board pans, right-drag (or shift-drag) turns, middle-drag pans, the wheel zooms toward
// the pointer. Touch: one finger pans, two pinch and twist. Keys: WASD or the arrows pan, Q and E turn, + and -
// zoom, R resets.

import { type Cam3, type RenderCam, pickGround } from "./stage/camera";
import type { View } from "./view";

/** How far the camera turns before it pulls back. */
export const MAX_TURN = (15 * Math.PI) / 180;
const ZOOM_MIN = 0.75;
const ZOOM_MAX = 2.6;
/** Pointer travel (in view pixels) before a press on the board becomes a drag. */
const DRAG_START = 6;

export interface ViewCamInput {
  view: View;
  /** The camera the stage drew last frame, to turn screen points into deck points. */
  rc: RenderCam | null;
  /** Arena centre in scene pixels, and how far the deck reaches from it. */
  cx: number;
  cy: number;
  radius: number;
  /** Whether a press here is on the board (not on a card, button or panel). */
  onBoard: (x: number, y: number) => boolean;
  /** Keys may drive the camera (no text field or panel wants them). */
  keys: boolean;
}

export class ViewCam {
  panX = 0;
  panY = 0;
  zoom = 1;
  turn = 0;
  /** A board press that may become a drag. */
  private press: { x: number; y: number; dragging: boolean; turn: boolean } | null = null;
  private last = { x: 0, y: 0 };
  private pinch: { d: number; a: number; x: number; y: number } | null = null;
  /** The press after a drag or gesture: its release is the drag's end, not a click. */
  private swallow = false;
  /** Something moved the camera this frame (the cinematic's idle clock restarts). */
  touched = false;
  /** An on-screen turn button held last frame: -1, 0 or 1. */
  hold = 0;

  /** Is a drag or gesture in progress (so hover marks and tooltips can stand down)? */
  get dragging(): boolean {
    return !!this.press?.dragging || !!this.pinch;
  }

  reset(): void {
    this.panX = this.panY = 0;
    this.zoom = 1;
    this.turn = 0;
  }

  /** The play camera: looking down at the arena a little lower than the flat view, with the lens shifted so the
   *  arena's centre stays where the layout puts it. */
  cam(cx: number, cy: number, fit = 1): Cam3 {
    const tx = cx + this.panX, ty = cy + this.panY;
    return {
      tx,
      ty,
      lift: 0,
      zoom: 1.04 * this.zoom * fit,
      // zooming in also lowers the camera a touch, toward the cinematic's angle
      elev: 0.7 - (this.zoom - 1) * 0.06,
      azim: this.turn,
      fov: 0.62,
      roll: 0,
      aperture: 0,
      fx: tx,
      fy: ty,
      flift: 0,
      sx: cx,
      sy: cy,
    };
  }

  /** No camera input this frame (a panel is open, the cinematic has the cameras): drop any drag, settle the turn. */
  relax(dt: number): void {
    this.press = null;
    this.pinch = null;
    this.altLast = null;
    this.touched = false;
    this.turn *= Math.exp(-dt * 5);
    if (Math.abs(this.turn) < 1e-4) this.turn = 0;
  }

  /** Read this frame's input. Call before the UI reads the pointer: a drag's release is taken away from it. */
  update(dt: number, i: ViewCamInput): void {
    const v = i.view, p = v.pointer, f = v.fine;
    this.touched = false;
    const ground = (x: number, y: number) => (i.rc ? pickGround(i.rc, x, y, v.W, v.H, i.cx, i.cy) : null);
    const panBy = (ax: number, ay: number, bx: number, by: number) => {
      const a = ground(ax, ay), b = ground(bx, by);
      if (!a || !b) return;
      this.panX += a.x - b.x;
      this.panY += a.y - b.y;
      this.touched = true;
    };
    let turnInput = false;

    // two fingers: pinch to zoom, twist to turn, move to pan
    const t = [...v.touches.values()];
    if (t.length >= 2) {
      const [a, b] = t;
      const d = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (this.pinch) {
        this.zoomAt(d / Math.max(1, this.pinch.d), mx, my, i);
        let da = ang - this.pinch.a;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;
        this.turnBy(-da);
        panBy(this.pinch.x, this.pinch.y, mx, my);
        turnInput = true;
      }
      this.pinch = { d, a: ang, x: mx, y: my };
      this.swallow = true;
      this.press = null;
      this.touched = true;
    } else this.pinch = null;

    // one pointer: a press on the board that travels becomes a drag
    if (p.pressed && !this.pinch && i.onBoard(p.x, p.y)) {
      this.press = { x: f.x, y: f.y, dragging: false, turn: v.held.has("shift") };
      this.last = { ...f };
    }
    if (this.press && p.down && !this.pinch) {
      if (!this.press.dragging && Math.hypot(f.x - this.press.x, f.y - this.press.y) > DRAG_START) this.press.dragging = true;
      if (this.press.dragging) {
        if (this.press.turn) this.turnBy((f.x - this.last.x) * 0.012);
        else panBy(this.last.x, this.last.y, f.x, f.y);
        this.swallow = true;
      }
      this.last = { ...f };
    }
    if (this.press?.dragging && this.press.turn) turnInput = true;
    if (!p.down) this.press = null;
    // right-drag turns, middle-drag pans
    if (v.alt.right || v.alt.middle) {
      // holding the turn holds the angle; letting go springs it back
      if (v.alt.right) turnInput = true;
      if (this.altLast) {
        if (v.alt.right) this.turnBy((f.x - this.altLast.x) * 0.012);
        else panBy(this.altLast.x, this.altLast.y, f.x, f.y);
        this.touched = true;
      }
      this.altLast = { ...f };
    } else this.altLast = null;
    // the release that ends a drag is not a click
    if (p.released && this.swallow) {
      p.released = false;
      this.swallow = false;
    }
    if (!p.down && !p.released && v.touches.size === 0) this.swallow = false;

    // the wheel zooms toward the pointer
    if (p.wheel && i.onBoard(p.x, p.y)) {
      this.zoomAt(Math.exp(-p.wheel * 0.0015), f.x, f.y, i);
      p.wheel = 0;
      this.touched = true;
    }

    if (i.keys) {
      const h = v.held;
      const sp = (220 / this.zoom) * dt;
      let kx = 0, ky = 0;
      if (h.has("a") || h.has("arrowleft")) kx -= 1;
      if (h.has("d") || h.has("arrowright")) kx += 1;
      if (h.has("w") || h.has("arrowup")) ky -= 1;
      if (h.has("s") || h.has("arrowdown")) ky += 1;
      if (kx || ky) {
        // screen directions, turned with the camera
        const c = Math.cos(this.turn), s = Math.sin(this.turn);
        this.panX += (kx * c - ky * s * 0.65) * sp;
        this.panY += (ky * c + kx * s * 0.65) * sp;
        this.touched = true;
      }
      const q = h.has("q") || this.hold < 0, e = h.has("e") || this.hold > 0;
      if (q !== e) {
        // held: ease out to the limit and stay there
        this.turn += ((e ? 1 : -1) * MAX_TURN - this.turn) * (1 - Math.exp(-dt * 6));
        turnInput = this.touched = true;
      }
      if (h.has("=") || h.has("+")) (this.zoomBy(Math.exp(dt * 1.6)), (this.touched = true));
      if (h.has("-") || h.has("_")) (this.zoomBy(Math.exp(-dt * 1.6)), (this.touched = true));
      for (const k of v.keys) if (k === "r" || k === "R") (this.reset(), (this.touched = true));
    }

    this.hold = 0;
    // let go, and the camera pulls back to square
    if (!turnInput) this.turn *= Math.exp(-dt * 5);
    if (Math.abs(this.turn) < 1e-4) this.turn = 0;

    // keep the deck in view
    const R = i.radius;
    this.panX = Math.max(-R, Math.min(R, this.panX));
    this.panY = Math.max(-R * 0.7, Math.min(R * 0.7, this.panY));
  }

  /** Turn by a step, with a rubber band past the limit. */
  turnBy(d: number): void {
    const over = Math.max(0, Math.abs(this.turn) - MAX_TURN * 0.7) / (MAX_TURN * 0.3);
    const next = this.turn + d / (1 + (Math.sign(d) === Math.sign(this.turn) ? over * over * 3 : 0));
    this.turn = Math.max(-MAX_TURN, Math.min(MAX_TURN, next));
    this.touched = true;
  }

  zoomBy(k: number): void {
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom * k));
  }

  /** Zoom keeping the deck point under (x, y) where it is. */
  private zoomAt(k: number, x: number, y: number, i: ViewCamInput): void {
    const before = this.zoom;
    this.zoomBy(k);
    const r = this.zoom / before;
    if (r === 1 || !i.rc) return;
    const g = pickGround(i.rc, x, y, i.view.W, i.view.H, i.cx, i.cy);
    if (!g) return;
    const tx = i.cx + this.panX, ty = i.cy + this.panY;
    this.panX += (g.x - tx) * (1 - 1 / r);
    this.panY += (g.y - ty) * (1 - 1 / r);
  }

  private altLast: { x: number; y: number } | null = null;
}
