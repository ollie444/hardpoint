// Cinematic mode: after a while with no input, the broadcast cuts to its roaming cameras. The finished scene
// canvas is re-projected as a tilted plane, Mode-7 style: every screen row samples a source row scaled by its depth,
// so the far side of the arena shrinks away. A skew that grows with depth fakes the camera orbiting, and a slight
// roll gives dutch angles. Shots are short eased moves joined by hard cuts, like a live feed switching cameras.
// Any input cuts straight back to the player.

import { drawText } from "./gfx/font";

export interface Cam {
  /** Point of the scene canvas at the centre of the screen. */
  cx: number;
  cy: number;
  zoom: number;
  /** 0 is the normal view; toward 1 the plane tilts away from the viewer. */
  tilt: number;
  /** Skew with depth: negative and positive look at the plane from either side. */
  yaw: number;
  /** Rotation of the whole frame, in radians. */
  roll: number;
}

export interface Subject {
  x: number;
  y: number;
}

interface Shot {
  name: string;
  dur: number;
  from: Cam;
  to: Cam;
  /** Follow a live point (a mech) instead of a fixed one. */
  follow?: () => Subject | null;
}

export const IDLE_SECONDS = 20;
const ENTER_SECONDS = 1.4;
const EXIT_SECONDS = 0.35;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const lerpCam = (a: Cam, b: Cam, t: number): Cam => ({
  cx: lerp(a.cx, b.cx, t),
  cy: lerp(a.cy, b.cy, t),
  zoom: lerp(a.zoom, b.zoom, t),
  tilt: lerp(a.tilt, b.tilt, t),
  yaw: lerp(a.yaw, b.yaw, t),
  roll: lerp(a.roll, b.roll, t),
});

export class Cinematic {
  /** 0 = normal play, 1 = fully cinematic. */
  blend = 0;
  active = false;
  idle = 0;
  private shot: Shot | null = null;
  private shotT = 0;
  private camNo = 1;
  private cutFlash = 0;
  private lastKind = "";
  private cam: Cam = { cx: 0, cy: 0, zoom: 1, tilt: 0, yaw: 0, roll: 0 };
  private time = 0;

  /** The player did something. Returns true if that input only ended the cinematic and should be swallowed. */
  poke(): boolean {
    this.idle = 0;
    if (!this.active) return false;
    this.active = false;
    return true;
  }

  /**
   * @param allowed false while something needs the player's eyes on the real UI (a text field is open)
   * @param centre arena centre in scene pixels, radius its size in pixels
   * @param subjects live mechs to point the cameras at
   */
  update(dt: number, allowed: boolean, W: number, H: number, centre: Subject, radius: number, subjects: () => Subject[]): void {
    this.time += dt;
    this.idle = allowed ? this.idle + dt : 0;
    if (!this.active && allowed && this.idle >= IDLE_SECONDS) {
      this.active = true;
      this.shot = null;
    }
    if (this.active && !allowed) this.active = false;
    this.blend = this.active ? Math.min(1, this.blend + dt / ENTER_SECONDS) : Math.max(0, this.blend - dt / EXIT_SECONDS);
    this.cutFlash = Math.max(0, this.cutFlash - dt * 2);
    if (this.blend <= 0) return;

    if (this.active && (!this.shot || this.shotT >= this.shot.dur)) {
      this.shot = this.pickShot(centre, radius, subjects(), Math.max(1, (0.85 * Math.min(W, H)) / (2 * radius * 1.2)));
      this.shotT = 0;
      if (this.blend >= 1) {
        this.camNo = (this.camNo % 6) + 1;
        this.cutFlash = 1;
      }
    }
    if (this.shot) {
      this.shotT += dt;
      const k = ease(Math.min(1, this.shotT / this.shot.dur));
      const c = lerpCam(this.shot.from, this.shot.to, k);
      const f = this.shot.follow?.();
      if (f) {
        c.cx = f.x;
        c.cy = f.y - 10;
      }
      // a slow handheld float on every shot
      c.cx += Math.sin(this.time * 0.7) * 2;
      c.cy += Math.sin(this.time * 0.53 + 1) * 1.5;
      this.cam = c;
    }
    // blend in from (and back out to) the normal view
    const ident: Cam = { cx: W / 2, cy: H / 2, zoom: 1, tilt: 0, yaw: 0, roll: 0 };
    this.cam = lerpCam(ident, this.cam, ease(this.blend));
  }

  /** `fit` scales every zoom so a small arena (or a tall phone screen) still fills the frame. */
  private pickShot(C: Subject, R: number, subs: Subject[], fit: number): Shot {
    const kinds = ["sweep", "orbit", "overhead", "crane"];
    if (subs.length) kinds.push("hero", "hero");
    if (subs.length >= 2) kinds.push("pair");
    let kind = kinds[Math.floor(Math.random() * kinds.length)];
    if (kind === this.lastKind) kind = kinds[(kinds.indexOf(kind) + 1) % kinds.length];
    this.lastKind = kind;
    const side = Math.random() < 0.5 ? -1 : 1;
    const cam = (o: Partial<Cam>): Cam => {
      const c = { cx: C.x, cy: C.y, zoom: 1.6, tilt: 0.6, yaw: 0, roll: 0, ...o };
      c.zoom = Math.min(c.zoom * fit, Math.max(c.zoom, 3)); // past ~3x the pixels get too chunky
      return c;
    };
    switch (kind) {
      case "sweep":
        return {
          name: "LOW SWEEP",
          dur: 7,
          from: cam({ cx: C.x - side * R * 0.6, cy: C.y + R * 0.15, zoom: 2.1, tilt: 0.8, yaw: 0.18 * side }),
          to: cam({ cx: C.x + side * R * 0.6, cy: C.y + R * 0.05, zoom: 2.1, tilt: 0.75, yaw: -0.18 * side }),
        };
      case "orbit":
        return {
          name: "ORBIT",
          dur: 8,
          from: cam({ zoom: 1.7, tilt: 0.7, yaw: -0.5 * side, roll: 0.02 * side }),
          to: cam({ zoom: 1.8, tilt: 0.7, yaw: 0.5 * side, roll: -0.02 * side }),
        };
      case "overhead":
        return {
          name: "SKYCAM",
          dur: 7,
          from: cam({ zoom: 1.2, tilt: 0.08, roll: -0.05 * side }),
          to: cam({ zoom: 1.5, tilt: 0.15, roll: 0.05 * side }),
        };
      case "crane":
        return {
          name: "CRANE",
          dur: 7,
          from: cam({ cy: C.y + R * 0.3, zoom: 1.1, tilt: 0 }),
          to: cam({ zoom: 2.1, tilt: 0.9, yaw: 0.12 * side }),
        };
      case "pair": {
        // the two closest rivals: where the next fight is
        let best: [Subject, Subject] = [subs[0], subs[1]];
        let bd = Infinity;
        for (let i = 0; i < subs.length; i++)
          for (let j = i + 1; j < subs.length; j++) {
            const d = Math.hypot(subs[i].x - subs[j].x, subs[i].y - subs[j].y);
            if (d < bd) (bd = d), (best = [subs[i], subs[j]]);
          }
        const [a, b] = best;
        const mid = () => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        return {
          name: "FACE OFF",
          dur: 6.5,
          from: cam({ zoom: 2.3, tilt: 0.6, yaw: -0.25 * side, roll: 0.04 * side }),
          to: cam({ zoom: 2.6, tilt: 0.65, yaw: 0.2 * side, roll: 0.01 * side }),
          follow: mid,
        };
      }
      default: {
        const s = subs[Math.floor(Math.random() * subs.length)];
        return {
          name: "PILOT CAM",
          dur: 5.5,
          from: cam({ zoom: 2.8, tilt: 0.55, yaw: -0.3 * side, roll: -0.06 * side }),
          to: cam({ zoom: 3.3, tilt: 0.6, yaw: 0.25 * side, roll: 0.03 * side }),
          follow: () => s,
        };
      }
    }
  }

  /**
   * Draw the scene canvas through the camera. `ox, oy` is screen shake; `punch` multiplies the zoom.
   */
  blit(ctx: CanvasRenderingContext2D, scene: HTMLCanvasElement, W: number, H: number, ox: number, oy: number, punch: number): void {
    const c = this.cam;
    const z = c.zoom * punch;
    const k = Math.min(1.3, Math.max(0, c.tilt * 1.5));
    const pad = Math.ceil(Math.max(W, H) * 0.2);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(c.roll);
    ctx.translate(-W / 2, -H / 2);
    for (let v = -pad; v < H + pad; v++) {
      const u = (v + 0.5 - H / 2) / H;
      const d = 1 + k * u;
      if (d < 0.08) continue; // past the horizon
      const s = z * d;
      const sy = c.cy - oy + (k === 0 ? (v + 0.5 - H / 2) / z : (H / (z * k)) * Math.log(d));
      const sx = c.cx - ox - (W / 2 + pad) / s + c.yaw * (sy - c.cy);
      ctx.drawImage(scene, sx, sy, (W + 2 * pad) / s, 1 / s, -pad, v, W + 2 * pad, 1);
    }
    // depth haze toward the far edge
    if (k > 0.05) {
      const g = ctx.createLinearGradient(0, -pad, 0, H * 0.55);
      g.addColorStop(0, `rgba(5,4,10,${Math.min(0.85, k * 0.6)})`);
      g.addColorStop(1, "rgba(5,4,10,0)");
      ctx.fillStyle = g;
      ctx.fillRect(-pad, -pad, W + 2 * pad, H * 0.55 + pad);
    }
    ctx.restore();
  }

  /** Letterbox bars and the broadcast camera bug. */
  drawOverlay(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    if (this.blend <= 0) return;
    const bar = Math.round(Math.min(H * 0.11, 44) * ease(this.blend));
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, bar);
    ctx.fillRect(0, H - bar, W, bar);
    if (this.blend < 1) return;
    if (this.cutFlash > 0.6) {
      ctx.globalAlpha = (this.cutFlash - 0.6) * 1.5;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, bar, W, H - bar * 2);
      ctx.globalAlpha = 1;
    }
    const y = Math.round(bar / 2 - 4);
    ctx.fillStyle = Math.floor(this.time * 2) % 2 ? "#ff3b30" : "#5a1410";
    ctx.fillRect(8, y + 1, 5, 5);
    drawText(ctx, `CAM ${this.camNo}`, 17, y, "#ffffff");
    if (this.shot) drawText(ctx, this.shot.name, 17 + 34, y + 1, "#8a84a8", { font: "mini" });
    const hint = W < 380 ? "TAP TO PLAY" : "TAP OR PRESS ANY KEY TO TAKE CONTROL";
    const a = 0.45 + 0.35 * Math.sin(this.time * 2.5);
    ctx.globalAlpha = a;
    drawText(ctx, hint, W / 2, H - Math.round(bar / 2) - 3, "#ffffff", { font: "mini", align: "center" });
    ctx.globalAlpha = 1;
  }
}
