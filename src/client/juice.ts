// Game feel: trauma-based screen shake with a directional kick, hit-stop, full-screen flashes, anime impact
// frames, slow motion, zoom punches and announcer slams.

import { drawText, measure } from "./gfx/font";

interface Slam {
  text: string;
  sub?: string;
  color: string;
  t: number;
  dur: number;
  scale: number;
}

/** How fast the announcer's lines type out, in characters a second. */
export const CALL_CPS = 90;
/** Once a line is out, how long it stays up at least before another may take its place. */
const CALL_READ = 0.9;
import { callLine, PRIORITY, type CallKind } from "./commentary";

export class Juice {
  trauma = 0;
  kickX = 0;
  kickY = 0;
  freeze = 0;
  flashA = 0;
  flashColor = "#ffffff";
  impact = 0;
  impactX = 0;
  impactY = 0;
  impactColor = "#ff4d3d";
  slowT = 0;
  slowScale = 1;
  zoom = 1;
  zoomTarget = 1;
  focusX = 0;
  focusY = 0;
  slams: Slam[] = [];
  private seed = 0;

  shake(amount: number, dirX = 0, dirY = 0): void {
    this.trauma = Math.min(1, this.trauma + amount);
    this.kickX += dirX * amount * 10;
    this.kickY += dirY * amount * 10;
  }

  hitstop(seconds: number): void {
    this.freeze = Math.max(this.freeze, seconds);
  }

  flash(color: string, amount = 0.6): void {
    this.flashColor = color;
    this.flashA = Math.max(this.flashA, amount);
  }

  /** Two frames of a stark two-tone silhouette with speed lines rushing at (x, y). */
  impactFrame(x: number, y: number, color: string, seconds = 0.1): void {
    this.impact = seconds;
    this.impactX = x;
    this.impactY = y;
    this.impactColor = color;
  }

  slowmo(scale: number, seconds: number): void {
    this.slowScale = scale;
    this.slowT = seconds;
  }

  punch(x: number, y: number, zoom: number): void {
    this.focusX = x;
    this.focusY = y;
    this.zoomTarget = zoom;
  }

  slam(text: string, color: string, dur = 1.1, sub?: string, scale = 3): void {
    this.slams = []; // the newest call always takes the stage
    this.slams.push({ text, sub, color, t: 0, dur, scale });
  }

  /** What the announcer is saying (the app draws him in the corner with a speech box): how long it has been up,
   *  how long it stays, and how much the moment matters. */
  call: { text: string; mood: "" | "hype"; pri: number; t: number; dur: number } | null = null;
  /** A bigger moment that came up while he was talking, and how long it has waited. */
  private queued: { kind: CallKind; vars: { name?: string; other?: string }; t: number } | null = null;
  /** Seconds this juice has run, and when the announcer last spoke: small moments don't crowd each other. */
  private clock = 0;
  private lastCall = -99;

  /** The announcer reacts to a moment, unless he's busy with a bigger one (or a small one just went by). */
  say(kind: CallKind, vars: { name?: string; other?: string } = {}): void {
    const pri = PRIORITY[kind];
    const c = this.call;
    // he finishes what he's saying: a bigger moment waits its turn, a smaller one passes him by
    if (c && c.t < 0.12 + c.text.length / CALL_CPS + CALL_READ) {
      if (pri > c.pri && (!this.queued || pri >= PRIORITY[this.queued.kind])) this.queued = { kind, vars, t: 0 };
      return;
    }
    if (c && pri < c.pri) return;
    if (!c && pri <= 1 && this.clock - this.lastCall < 4) return;
    const l = callLine(kind, vars);
    this.call = { ...l, t: 0, dur: Math.min(4.5, 1.9 + l.text.length / CALL_CPS) };
    this.lastCall = this.clock;
  }

  /** The announcer stops, and forgets what he was about to say. */
  hush(): void {
    this.call = null;
    this.queued = null;
  }

  /** The announcer talks at his own pace (real time), however fast the replay runs. */
  speak(dt: number): void {
    this.clock += dt;
    if (this.call && (this.call.t += dt) > this.call.dur) this.call = null;
    const q = this.queued;
    if (q && (q.t += dt) > 2.5) this.queued = null; // old news
    else if (q) {
      this.queued = null;
      this.say(q.kind, q.vars);
      const again = this.queued as typeof q | null; // still talking: it goes on waiting
      if (again) again.t = q.t;
    }
  }

  /** Real dt in, game dt out (0 during hit-stop, scaled in slow motion). */
  step(dt: number): number {
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.kickX *= Math.pow(0.0005, dt);
    this.kickY *= Math.pow(0.0005, dt);
    this.flashA = Math.max(0, this.flashA - dt * 5);
    this.impact = Math.max(0, this.impact - dt);
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 10);
    if (Math.abs(this.zoom - this.zoomTarget) < 0.002) this.zoom = this.zoomTarget;
    for (const s of this.slams) s.t += dt;
    this.slams = this.slams.filter((s) => s.t < s.dur);
    if (this.freeze > 0) {
      this.freeze = Math.max(0, this.freeze - dt);
      return 0;
    }
    if (this.slowT > 0) {
      this.slowT = Math.max(0, this.slowT - dt);
      if (this.slowT === 0) this.slowScale = 1;
      return dt * this.slowScale;
    }
    return dt;
  }

  offset(): { x: number; y: number } {
    this.seed++;
    const s = this.trauma * this.trauma * 7;
    const n = (k: number) => Math.sin(this.seed * 12.9898 + k * 78.233) * 43758.5453 % 1;
    return { x: Math.round(n(1) * s + this.kickX), y: Math.round(n(2) * s + this.kickY) };
  }

  /** Composites the scene canvas onto the screen with shake and zoom, then the impact frame and flash. */
  /** `blit`, if given, draws the scene in place of the plain copy (the cinematic camera uses it). */
  present(
    ctx: CanvasRenderingContext2D,
    scene: HTMLCanvasElement,
    w: number,
    h: number,
    blit?: (ctx: CanvasRenderingContext2D, scene: HTMLCanvasElement, w: number, h: number, ox: number, oy: number, zoom: number) => void,
    /** Set while the cinematic stage shows underneath: the scene fades to `alpha` over it, and the stage draws
     *  the impact frame itself. */
    over?: { alpha: number },
  ): void {
    const o = this.offset();
    if (over) ctx.clearRect(0, 0, w, h);
    const a = over ? over.alpha : 1;
    if (a > 0) {
      ctx.globalAlpha = a;
      ctx.fillStyle = "#05040a";
      ctx.fillRect(0, 0, w, h);
      if (blit) blit(ctx, scene, w, h, o.x, o.y, this.zoom);
      else if (this.zoom !== 1) {
        const z = this.zoom;
        const sx = this.focusX - this.focusX / z, sy = this.focusY - this.focusY / z;
        ctx.drawImage(scene, sx - o.x / z, sy - o.y / z, w / z, h / z, 0, 0, w, h);
      } else ctx.drawImage(scene, o.x, o.y);
      ctx.globalAlpha = 1;
    }
    if (this.impact > 0 && !over) this.drawImpact(ctx, w, h);
    if (this.flashA > 0) {
      ctx.globalAlpha = Math.min(1, this.flashA);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  private drawImpact(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const second = this.impact < 0.05;
    for (let i = 0; i < d.length; i += 4) {
      const l = d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15;
      const on = l > 70;
      const v = second ? (on ? 0 : 255) : on ? 255 : 0;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
    // speed lines rushing at the hit, in the striker's colour
    ctx.fillStyle = second ? "#000000" : this.impactColor;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2 + (k % 3) * 0.05;
      const r0 = 26 + ((k * 37) % 30), r1 = Math.max(w, h);
      const steps = 40;
      for (let s = 0; s < steps; s++) {
        const r = r0 + ((r1 - r0) * s) / steps;
        const x = Math.round(this.impactX + Math.cos(a) * r), y = Math.round(this.impactY + Math.sin(a) * r * 0.8);
        ctx.fillRect(x, y, 1 + (s > steps / 2 ? 1 : 0), 1 + (s > steps / 2 ? 1 : 0));
      }
    }
  }

  drawSlams(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    for (const s of this.slams) {
      const p = s.t / s.dur;
      // overshoot in, hold, snap out
      const inK = Math.min(1, s.t / 0.12);
      const scale = s.scale + Math.round((1 - inK) * 3);
      const out = p > 0.82 ? (p - 0.82) / 0.18 : 0;
      const y = Math.round(h * 0.38 - (1 - inK) * 6);
      const tw = measure(s.text, "big", scale);
      // a black band behind the words, like a broadcast caption
      const bandH = 7 * scale + 10 + (s.sub ? 10 : 0);
      const bw = Math.round(Math.min(w, tw + 40) * (1 - out));
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = "#07060d";
      ctx.fillRect(Math.round(w / 2 - bw / 2), y - 5, bw, bandH);
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.round(w / 2 - bw / 2), y - 5, bw, 2);
      ctx.fillRect(Math.round(w / 2 - bw / 2), y - 5 + bandH - 2, bw, 2);
      ctx.globalAlpha = 1;
      if (out < 1) {
        const jitter = inK < 1 ? Math.round((Math.random() - 0.5) * 4) : 0;
        drawText(ctx, s.text, w / 2 + jitter - out * 40, y, s.color, { scale, align: "center", outline: "#07060d", shadow: "#000000" });
        if (s.sub) drawText(ctx, s.sub, w / 2 + out * 40, y + 7 * scale + 2, "#e8e4f0", { font: "big", align: "center", outline: "#07060d" });
      }
    }
  }
}
