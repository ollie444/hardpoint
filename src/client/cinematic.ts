// Cinematic mode: after a while with no input, the broadcast cuts to its roaming cameras. Shots are short eased
// moves joined by hard cuts, like a live feed switching cameras; any input cuts straight back to the player.
//
// The cameras are real 3D cameras (see stage/camera.ts): the normal view is one of them, a flat lens looking down
// at the board's own angle, so going cinematic is a dolly zoom out of the normal view into a wide lens low over the
// deck. With WebGL the stage renders them for real; without it, the finished scene canvas is re-projected as a
// tilted plane, Mode-7 style, which is as close as 2D gets.

import { drawText } from "./gfx/font";
import { type Cam3, ELEV0, FORESHORTEN, regularCam, lerpCam3 } from "./stage/camera";

export interface Subject {
  x: number;
  y: number;
}

interface Shot {
  name: string;
  dur: number;
  from: Cam3;
  to: Cam3;
  /** Follow a live point (a mech, or the middle of two) instead of a fixed one. */
  follow?: () => Subject | null;
}

/** An action replay's subject: who goes down, who did it, and how. */
export interface Directed {
  victim: () => Subject | null;
  attacker: (() => Subject | null) | null;
  label: string;
  /** Knocked off the deck: the camera looks down into the pit to see them fall. */
  ringout?: boolean;
}

export const IDLE_SECONDS = 20;
const ENTER_SECONDS = 1.6;
const EXIT_SECONDS = 0.45;

const ease = (t: number) => t * t * (3 - 2 * t);
const smooth = (a: number, b: number, x: number) => ease(Math.max(0, Math.min(1, (x - a) / (b - a))));

export class Cinematic {
  /** 0 = normal play, 1 = fully cinematic. */
  blend = 0;
  active = false;
  idle = 0;
  /** Whether the 3D stage is drawing (it can stage shots the 2D fallback can't). */
  gl = false;
  /** Dev: the next shot's kind, instead of a random one. */
  force: string | null = null;
  /** The camera this frame. */
  cam: Cam3 = regularCam(640, 360);
  private shot: Shot | null = null;
  private shotT = 0;
  private camNo = 1;
  private cutFlash = 0;
  private lastKind = "";
  private time = 0;
  /** A directed replay: the cameras stay on this fight until it is released, whatever the player does. */
  private directed: Directed | null = null;

  /** Whether the stage should pull focus to whatever mech is mid-frame (shots that follow one focus on it). */
  get autofocus(): boolean {
    return !this.shot?.follow;
  }

  /** How much of the picture is the 3D stage: it takes over at the very start of the move, while its camera still
   *  matches the flat view, and hands back at the very end. */
  get glAlpha(): number {
    return smooth(0, 0.14, this.blend);
  }

  /** Point the cameras at a knockout for an action replay (null hands back to the player). */
  direct(d: Directed | null): void {
    this.directed = d;
    this.shot = null;
    this.idle = 0;
    this.active = !!d;
    if (d && this.blend >= 1) this.cutFlash = 1;
  }

  /** The replay being directed, if any. */
  get directing(): string | null {
    return this.directed?.label ?? null;
  }

  /** The player did something. Returns true if that input only ended the cinematic and should be swallowed. */
  /** Roll the cameras now (behind the menus, where they always run). */
  start(): void {
    if (this.active) return;
    this.active = true;
    this.shot = null;
  }

  poke(): boolean {
    this.idle = 0;
    if (this.directed || !this.active) return false;
    this.active = false;
    return true;
  }

  /**
   * @param allowed false while something needs the player's eyes on the real UI (a text field is open)
   * @param centre arena centre in scene pixels, radius its size in pixels
   * @param subjects live mechs to point the cameras at
   * @param base the player's own camera, which the cinematic moves out of and back into
   */
  update(dt: number, allowed: boolean, W: number, H: number, centre: Subject, radius: number, subjects: () => Subject[], base?: Cam3): void {
    this.time += dt;
    this.idle = allowed ? this.idle + dt : 0;
    if (!this.active && allowed && this.idle >= IDLE_SECONDS) {
      this.active = true;
      this.shot = null;
    }
    if (this.active && !allowed && !this.directed) this.active = false;
    const enter = this.directed ? 0.5 : ENTER_SECONDS;
    this.blend = this.active ? Math.min(1, this.blend + dt / enter) : Math.max(0, this.blend - dt / EXIT_SECONDS);
    this.cutFlash = Math.max(0, this.cutFlash - dt * 2);
    const ident = base ?? regularCam(W, H);
    if (this.blend <= 0) {
      this.cam = ident;
      return;
    }

    if (this.active && (!this.shot || this.shotT >= this.shot.dur)) {
      const fit = Math.max(1, (0.85 * Math.min(W, H)) / (2 * radius * 1.2));
      this.shot = this.directed
        ? this.pickKO(centre, fit, W, H, this.directed)
        : this.gl
          ? this.pick3d(centre, radius, subjects(), fit, W, H)
          : this.pickFlat(centre, radius, subjects(), fit, W, H);
      this.shotT = 0;
      if (this.blend >= 1) {
        this.camNo = (this.camNo % 8) + 1;
        this.cutFlash = 1;
      }
    }
    let c = this.cam;
    if (this.shot) {
      this.shotT += dt;
      const k = ease(Math.min(1, this.shotT / this.shot.dur));
      c = lerpCam3(this.shot.from, this.shot.to, k);
      const f = this.shot.follow?.();
      if (f) {
        c.tx = f.x;
        c.ty = f.y;
        c.fx = f.x;
        c.fy = f.y;
      }
      // a slow handheld float on every shot
      c.tx += Math.sin(this.time * 0.7) * 2;
      c.ty += Math.sin(this.time * 0.53 + 1) * 1.5;
      c.azim += Math.sin(this.time * 0.31) * 0.015;
      c.elev += Math.sin(this.time * 0.43 + 2) * 0.01;
    }
    // blend in from (and back out to) the normal view
    this.cam = lerpCam3(ident, c, ease(this.blend));
  }

  /** An action replay's camera: side-on to the blow, low and close, tracking the fighters as they move. */
  private pickKO(C: Subject, fit: number, W: number, H: number, d: Directed): Shot {
    const v = d.victim() ?? C;
    const a = d.attacker?.() ?? null;
    const side = Math.random() < 0.5 ? -1 : 1;
    const flat = !this.gl;
    // a fall is watched from above, so the drop into the pit is in shot
    const up = d.ringout ? 0.32 : 0;
    const base = (o: Partial<Cam3>): Cam3 => {
      const c: Cam3 = { tx: v.x, ty: v.y, lift: flat ? 0 : 16, zoom: 2.6, elev: 0.2, azim: 0, fov: flat ? 0.012 : 0.8, roll: 0, aperture: flat ? 0 : 6, fx: v.x, fy: v.y, flift: 16, sx: W / 2, sy: H / 2, ...o };
      c.elev += up;
      if (d.ringout) c.zoom *= 0.8;
      if (flat) c.zoom = Math.min(c.zoom, 3);
      return c;
    };
    if (a && Math.hypot(a.x - v.x, a.y - v.y) > 4) {
      const dx = v.x - a.x, dz = (v.y - a.y) / FORESHORTEN;
      let az = Math.atan2(-dz, dx);
      if (Math.cos(az) < 0) az += Math.PI;
      const dist = Math.hypot(dx, dz);
      const zoom = Math.max(1.5, Math.min(2.8, (0.45 * W) / Math.max(30, dist)));
      const mid = (): Subject => {
        const p = d.victim() ?? v, q = d.attacker?.() ?? a;
        return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      };
      return {
        name: d.label,
        dur: 12,
        from: base({ zoom: zoom * 0.9, elev: flat ? 0.3 : 0.14, azim: az - 0.25 * side, roll: 0.03 * side }),
        to: base({ zoom: zoom * 1.05, elev: flat ? 0.26 : 0.2, azim: az + 0.25 * side, roll: -0.01 * side }),
        follow: mid,
      };
    }
    const a0 = (Math.random() - 0.5) * 1.2;
    return {
      name: d.label,
      dur: 12,
      from: base({ zoom: 2.4 * Math.max(1, fit * 0.8), elev: flat ? 0.3 : 0.12, azim: a0 - 0.35 * side }),
      to: base({ zoom: 2.8 * Math.max(1, fit * 0.8), elev: flat ? 0.26 : 0.2, azim: a0 + 0.35 * side }),
      follow: () => d.victim() ?? v,
    };
  }

  /** The 3D shots. `fit` scales zooms so a small arena (or a tall phone screen) still fills the frame. */
  private pick3d(C: Subject, R: number, subs: Subject[], fit: number, W: number, H: number): Shot {
    const kinds = ["orbit", "sweep", "skycam", "crane", "abyss"];
    if (subs.length) kinds.push("pilot", "hero", "hero");
    if (subs.length >= 2) kinds.push("pair", "pair");
    let kind = kinds[Math.floor(Math.random() * kinds.length)];
    if (kind === this.lastKind) kind = kinds[(kinds.indexOf(kind) + 1) % kinds.length];
    if (this.force && kinds.includes(this.force)) kind = this.force;
    this.lastKind = kind;
    const side = Math.random() < 0.5 ? -1 : 1;
    const a0 = (Math.random() - 0.5) * 1.6;
    const cam = (o: Partial<Cam3>): Cam3 => {
      const c: Cam3 = { tx: C.x, ty: C.y, lift: 10, zoom: 1.4, elev: 0.4, azim: a0, fov: 0.75, roll: 0, aperture: 3, fx: C.x, fy: C.y, flift: 10, sx: W / 2, sy: H / 2, ...o };
      if (o.fx === undefined) c.fx = c.tx;
      if (o.fy === undefined) c.fy = c.ty;
      if (o.flift === undefined) c.flift = c.lift;
      return c;
    };
    const any = () => subs[Math.floor(Math.random() * subs.length)];
    switch (kind) {
      case "orbit":
        return {
          name: "ORBIT",
          dur: 9,
          from: cam({ zoom: 1.25 * fit, elev: 0.42, azim: a0 - 0.55 * side, roll: 0.02 * side }),
          to: cam({ zoom: 1.4 * fit, elev: 0.32, azim: a0 + 0.55 * side, roll: -0.02 * side }),
        };
      case "sweep":
        return {
          name: "LOW SWEEP",
          dur: 7,
          from: cam({ tx: C.x - side * R * 0.55, ty: C.y + R * 0.1, lift: 16, zoom: 2.1 * fit, elev: 0.1, azim: a0 * 0.5 + 0.25 * side, fov: 0.95, aperture: 7 }),
          to: cam({ tx: C.x + side * R * 0.55, ty: C.y - R * 0.05, lift: 16, zoom: 2.1 * fit, elev: 0.13, azim: a0 * 0.5 - 0.25 * side, fov: 0.95, aperture: 7 }),
        };
      case "skycam":
        return {
          name: "SKYCAM",
          dur: 8,
          from: cam({ zoom: 1.0 * fit, elev: 1.25, azim: a0, fov: 0.55, roll: 0, aperture: 1.5, lift: 0 }),
          to: cam({ zoom: 1.2 * fit, elev: 1.05, azim: a0 + 0.5 * side, fov: 0.55, aperture: 1.5, lift: 0 }),
        };
      case "crane":
        return {
          name: "CRANE",
          dur: 7.5,
          from: cam({ zoom: 0.95 * fit, elev: 1.0, azim: a0, fov: 0.6, lift: 0, aperture: 1.5 }),
          to: cam({ zoom: 1.9 * fit, elev: 0.16, azim: a0 + 0.3 * side, fov: 0.85, lift: 14, aperture: 6 }),
        };
      case "abyss":
        // up out of the furnace: under the deck's edge, rising past the plates to the fight
        return {
          name: "FROM THE PIT",
          dur: 7,
          from: cam({ ty: C.y + R * 0.5, zoom: 1.5 * fit, elev: -0.3, azim: a0, fov: 0.9, lift: -40, aperture: 4, fy: C.y, flift: 10 }),
          to: cam({ ty: C.y + R * 0.15, zoom: 1.7 * fit, elev: 0.12, azim: a0 + 0.2 * side, fov: 0.9, lift: 14, aperture: 5, fy: C.y, flift: 10 }),
        };
      case "pair": {
        // the two closest rivals, seen side-on: where the next fight is
        let best: [Subject, Subject] = [subs[0], subs[1]];
        let bd = Infinity;
        for (let i = 0; i < subs.length; i++)
          for (let j = i + 1; j < subs.length; j++) {
            const d = Math.hypot(subs[i].x - subs[j].x, (subs[i].y - subs[j].y) / FORESHORTEN);
            if (d < bd) (bd = d), (best = [subs[i], subs[j]]);
          }
        const [a, b] = best;
        const dx = b.x - a.x, dz = (b.y - a.y) / FORESHORTEN;
        let az = Math.atan2(-dz, dx);
        if (Math.cos(az) < 0) az += Math.PI;
        const zoom = Math.max(1.4, Math.min(3.4, (0.5 * W) / Math.max(30, bd)));
        const mid = () => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        return {
          name: "FACE OFF",
          dur: 6.5,
          from: cam({ zoom: zoom * 0.92, elev: 0.1, azim: az - 0.18 * side, fov: 0.8, lift: 18, aperture: 6, roll: 0.03 * side }),
          to: cam({ zoom, elev: 0.16, azim: az + 0.12 * side, fov: 0.8, lift: 18, aperture: 6, roll: 0 }),
          follow: mid,
        };
      }
      case "pilot": {
        const s = any();
        return {
          name: "PILOT CAM",
          dur: 6,
          from: cam({ zoom: 3.0, elev: 0.26, azim: a0 - 0.45 * side, fov: 0.7, lift: 18, aperture: 10, roll: -0.04 * side }),
          to: cam({ zoom: 3.4, elev: 0.2, azim: a0 + 0.35 * side, fov: 0.7, lift: 18, aperture: 10, roll: 0.02 * side }),
          follow: () => s,
        };
      }
      default: {
        // low and close on a wide lens: the mech towers over the deck
        const s = any();
        return {
          name: "HERO",
          dur: 5.5,
          from: cam({ zoom: 3.6, elev: 0.02, azim: a0 + 0.35 * side, fov: 1.0, lift: 20, aperture: 9 }),
          to: cam({ zoom: 3.9, elev: 0.06, azim: a0 - 0.3 * side, fov: 1.0, lift: 18, aperture: 9 }),
          follow: () => s,
        };
      }
    }
  }

  /** The 2D fallback's shots: gentle tilts and orbits that the flat re-projection can carry. */
  private pickFlat(C: Subject, R: number, subs: Subject[], fit: number, W: number, H: number): Shot {
    const kinds = ["sweep", "orbit", "overhead", "crane"];
    if (subs.length) kinds.push("pilot", "pilot");
    let kind = kinds[Math.floor(Math.random() * kinds.length)];
    if (kind === this.lastKind) kind = kinds[(kinds.indexOf(kind) + 1) % kinds.length];
    this.lastKind = kind;
    const side = Math.random() < 0.5 ? -1 : 1;
    const cam = (o: Partial<Cam3>): Cam3 => {
      const c: Cam3 = { tx: C.x, ty: C.y, lift: 0, zoom: 1.6, elev: 0.2, azim: 0, fov: 0.012, roll: 0, aperture: 0, fx: C.x, fy: C.y, flift: 0, sx: W / 2, sy: H / 2, ...o };
      c.zoom = Math.min(c.zoom * fit, Math.max(c.zoom, 3)); // past ~3x the pixels get too chunky
      return c;
    };
    switch (kind) {
      case "sweep":
        return {
          name: "LOW SWEEP",
          dur: 7,
          from: cam({ tx: C.x - side * R * 0.6, ty: C.y + R * 0.15, zoom: 2.1, elev: 0.15, azim: 0.3 * side }),
          to: cam({ tx: C.x + side * R * 0.6, ty: C.y + R * 0.05, zoom: 2.1, elev: 0.18, azim: -0.3 * side }),
        };
      case "orbit":
        return {
          name: "ORBIT",
          dur: 8,
          from: cam({ zoom: 1.7, elev: 0.25, azim: -0.8 * side, roll: 0.02 * side }),
          to: cam({ zoom: 1.8, elev: 0.25, azim: 0.8 * side, roll: -0.02 * side }),
        };
      case "overhead":
        return { name: "SKYCAM", dur: 7, from: cam({ zoom: 1.2, elev: ELEV0 * 0.95, roll: -0.05 * side }), to: cam({ zoom: 1.5, elev: ELEV0 * 0.88, roll: 0.05 * side }) };
      case "crane":
        return { name: "CRANE", dur: 7, from: cam({ ty: C.y + R * 0.3, zoom: 1.1, elev: ELEV0 }), to: cam({ zoom: 2.1, elev: 0.12, azim: 0.2 * side }) };
      default: {
        const s = subs[Math.floor(Math.random() * subs.length)];
        return {
          name: "PILOT CAM",
          dur: 5.5,
          from: cam({ zoom: 2.8, elev: 0.28, azim: -0.5 * side, roll: -0.06 * side }),
          to: cam({ zoom: 3.3, elev: 0.25, azim: 0.4 * side, roll: 0.03 * side }),
          follow: () => ({ x: s.x, y: s.y - 10 }),
        };
      }
    }
  }

  /**
   * Without WebGL: draw the scene canvas through the camera as a tilted plane. `ox, oy` is screen shake; `punch`
   * multiplies the zoom.
   */
  blit(ctx: CanvasRenderingContext2D, scene: HTMLCanvasElement, W: number, H: number, ox: number, oy: number, punch: number): void {
    const c = this.cam;
    const z = c.zoom * punch;
    // lower than the normal view tilts the plane away; turning skews it with depth
    const k = Math.min(1.3, Math.max(0, ((ELEV0 - c.elev) / ELEV0) * 1.2));
    const yaw = Math.sin(c.azim) * 0.6;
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
      const sy = c.ty - oy + (k === 0 ? (v + 0.5 - H / 2) / z : (H / (z * k)) * Math.log(d));
      const sx = c.tx - ox - (W / 2 + pad) / s + yaw * (sy - c.ty);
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

  /** The idle cameras over the interface: a small live-camera bug instead of the letterbox. */
  drawBug(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    if (this.blend < 1) return;
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = "#07060d";
    const label = this.shot ? `CAM ${this.camNo}  ${this.shot.name}` : `CAM ${this.camNo}`;
    ctx.fillRect(x, y, 14 + label.length * 4, 11);
    ctx.globalAlpha = 1;
    ctx.fillStyle = Math.floor(this.time * 2) % 2 ? "#ff3b30" : "#5a1410";
    ctx.fillRect(x + 3, y + 3, 5, 5);
    drawText(ctx, label, x + 11, y + 3, "#ffffff", { font: "mini" });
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
    if (this.directed) {
      // the replay's own skip control is drawn by whoever is running it
      drawText(ctx, "REPLAY", 17, y, "#ffd23f");
      drawText(ctx, this.directed.label, 17 + 44, y + 1, "#ffffff", { font: "mini" });
      return;
    }
    drawText(ctx, `CAM ${this.camNo}`, 17, y, "#ffffff");
    if (this.shot) drawText(ctx, this.shot.name, 17 + 34, y + 1, "#8a84a8", { font: "mini" });
    const hint = W < 380 ? "TAP TO PLAY" : "TAP OR PRESS ANY KEY TO TAKE CONTROL";
    const a = 0.45 + 0.35 * Math.sin(this.time * 2.5);
    ctx.globalAlpha = a;
    drawText(ctx, hint, W / 2, H - Math.round(bar / 2) - 3, "#ffffff", { font: "mini", align: "center" });
    ctx.globalAlpha = 1;
  }
}
