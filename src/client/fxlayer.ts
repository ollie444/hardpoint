// pixelfx effects, composited at the game's own resolution. Each effect draws into pixelfx's colour and
// additive light buffers; we composite them over transparency and draw that layer on top of the scene.

// @ts-ignore vendored JS
import { createFrame, clearFrame, createFx, composite } from "../vendor/pixelfx/core/index.js";
// @ts-ignore vendored JS
import * as smallExplosion from "../vendor/pixelfx/fx/explosions/small-explosion.js";
// @ts-ignore vendored JS
import * as plasmaExplosion from "../vendor/pixelfx/fx/explosions/plasma-explosion.js";
// @ts-ignore vendored JS
import * as hitSpark from "../vendor/pixelfx/fx/impacts/hit-spark.js";
// @ts-ignore vendored JS
import * as bluntHit from "../vendor/pixelfx/fx/impacts/blunt-hit.js";

export const EFFECTS = { smallExplosion, plasmaExplosion, hitSpark, bluntHit } as const;
export type EffectName = keyof typeof EFFECTS;

interface Live {
  update(dt: number): void;
  draw(frame: unknown, layer?: string): void;
  done(): boolean;
}

export class FxLayer {
  private frame: { w: number; h: number; color: Uint32Array; light: Uint32Array };
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private img: ImageData;
  private live: Live[] = [];

  constructor(w: number, h: number) {
    this.frame = createFrame(w, h);
    this.canvas = document.createElement("canvas");
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext("2d")!;
    this.img = this.ctx.createImageData(w, h);
  }

  resize(w: number, h: number): void {
    if (w === this.frame.w && h === this.frame.h) return;
    this.frame = createFrame(w, h);
    this.canvas.width = w;
    this.canvas.height = h;
    this.img = this.ctx.createImageData(w, h);
  }

  spawn(name: EffectName, opts: Record<string, unknown>): void {
    this.live.push(createFx(EFFECTS[name], { seed: Math.floor(Math.random() * 1e6), ...opts }));
  }

  get active(): boolean {
    return this.live.length > 0;
  }

  update(dt: number): void {
    for (const f of this.live) f.update(dt);
    this.live = this.live.filter((f) => !f.done());
  }

  draw(target: CanvasRenderingContext2D): void {
    if (!this.live.length) return;
    clearFrame(this.frame);
    for (const f of this.live) f.draw(this.frame);
    composite(this.frame, this.img.data, null, 0.9);
    this.ctx.putImageData(this.img, 0, 0);
    target.drawImage(this.canvas, 0, 0);
  }

  clear(): void {
    this.live = [];
  }
}
