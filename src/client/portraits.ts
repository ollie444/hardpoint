// Character portraits: painted art, not pixel art, so they're drawn on a canvas of their own over the game's, at the
// screen's full resolution (the game draws small and is scaled up square-pixelled). The cutscenes' text box goes on
// that canvas too, over the portraits, so they rise from behind it. The announcer also pops up there during matches.

import type { View } from "./view";
import { CHARACTERS, ISA_LOOKS, PILOT_LOOKS, type Portrait } from "../story/script";

interface Loaded {
  img: HTMLImageElement;
  /** The art with its cut-off bottom faded out, so no hard edge shows beside the text box. */
  lit: HTMLCanvasElement;
  /** The same art in shadow, for whoever isn't speaking. */
  dim: HTMLCanvasElement;
  /** Small copies of the face, by size ("20x20"). */
  faces: Map<string, HTMLCanvasElement>;
}

const loaded = new Map<string, Loaded>();
const loading = new Set<string>();

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Start loading every portrait the script names (they're a few hundred KB, and the first scene plays at once). */
export function preloadPortraits(): void {
  for (const ch of Object.values(CHARACTERS)) for (const p of Object.values(ch.art ?? {})) if (p) art(p);
  for (const p of [...Object.values(PILOT_LOOKS), ...Object.values(ISA_LOOKS)]) art(p);
}

/** A portrait's images once loaded (null until then; the caller draws a placeholder). */
export function art(p: Portrait): Loaded | null {
  const got = loaded.get(p.file);
  if (got || loading.has(p.file) || typeof Image === "undefined") return got ?? null;
  loading.add(p.file);
  const img = new Image();
  img.decoding = "async";
  img.onload = () => {
    const w = img.naturalWidth, h = img.naturalHeight;
    const lit = canvas(w, h);
    const l = lit.getContext("2d")!;
    l.drawImage(img, 0, 0);
    l.globalCompositeOperation = "destination-out";
    const g = l.createLinearGradient(0, h * 0.8, 0, h);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,1)");
    l.fillStyle = g;
    l.fillRect(0, h * 0.8, w, h * 0.2);
    const dim = canvas(w, h);
    const d = dim.getContext("2d")!;
    d.drawImage(lit, 0, 0);
    d.globalCompositeOperation = "source-atop";
    d.fillStyle = "rgba(10, 8, 22, 0.58)";
    d.fillRect(0, 0, w, h);
    loaded.set(p.file, { img, lit, dim, faces: new Map() });
  };
  // BASE_URL is "./" in the static build (served from a subpath), so the URL stays relative to the page
  img.src = `${import.meta.env.BASE_URL ?? "/"}portraits/${p.file}`;
  return null;
}

/** A portrait's size in its own pixels, once loaded. */
export function artSize(p: Portrait): { width: number; height: number } | null {
  const a = art(p);
  return a ? { width: a.img.naturalWidth, height: a.img.naturalHeight } : null;
}

/** The face, shrunk smoothly to w x h for a small pixel box (cropped to fit), or null until the art loads. */
export function faceOf(p: Portrait, w: number, h: number): HTMLCanvasElement | null {
  const a = art(p);
  if (!a) return null;
  const key = `${w}x${h}`;
  const had = a.faces.get(key);
  if (had) return had;
  // crop the face box to the wanted shape, around its middle
  let [fx, fy, fw, fh] = p.face;
  if (fw / fh > w / h) {
    const nw = (fh * w) / h;
    fx += (fw - nw) / 2;
    fw = nw;
  } else {
    const nh = (fw * h) / w;
    fy += (fh - nh) / 4;
    fh = nh;
  }
  // halve it step by step, then the last step to size: one big jump would alias
  let c = canvas(fw, fh);
  c.getContext("2d")!.drawImage(a.img, fx, fy, fw, fh, 0, 0, c.width, c.height);
  while (c.width / 2 >= w * 1.5) {
    const n = canvas(c.width / 2, c.height / 2);
    const nc = n.getContext("2d")!;
    nc.imageSmoothingQuality = "high";
    nc.drawImage(c, 0, 0, n.width, n.height);
    c = n;
  }
  const out = canvas(w, h);
  const oc = out.getContext("2d")!;
  oc.imageSmoothingQuality = "high";
  oc.drawImage(c, 0, 0, w, h);
  a.faces.set(key, out);
  return out;
}

export interface Stand {
  /** Where the middle of the eyes goes, in the game's (layout) pixels. */
  x: number;
  y: number;
  /** Layout pixels per pixel of art. */
  k: number;
  /** Which way they should look. */
  look: "left" | "right";
  /** Speaking (full colour) or not (in shadow). */
  lit: boolean;
  alpha?: number;
}

/** The box a portrait covers when stood so, in layout pixels. */
export function standRect(p: Portrait, img: { width: number; height: number }, s: Stand): { x: number; y: number; w: number; h: number } {
  const w = img.width * s.k, h = img.height * s.k;
  const flip = p.faces !== s.look;
  const ex = flip ? img.width - p.eyes[0] : p.eyes[0];
  return { x: s.x - ex * s.k, y: s.y - p.eyes[1] * s.k, w, h };
}

/**
 * The full-resolution layer over the game's canvas. Each frame: begin(), then draw on `ctx` in layout pixels (it's
 * scaled to the screen), and paint low-resolution pixel art over it with pixels() and flush().
 */
export class ArtLayer {
  readonly canvas: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  private low: HTMLCanvasElement;
  private lc: CanvasRenderingContext2D;
  private dirty = false;

  constructor(private view: View) {
    this.canvas = document.createElement("canvas");
    this.canvas.id = "art";
    document.body.appendChild(this.canvas);
    this.c = this.canvas.getContext("2d")!;
    this.low = document.createElement("canvas");
    this.lc = this.low.getContext("2d")!;
  }

  /** A new frame: match the game's canvas, and wipe last frame's drawing. */
  begin(): void {
    const g = this.view.canvas, k = this.view.scale;
    const w = g.width * k, h = g.height * k;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.dirty = false;
    }
    if (this.canvas.style.width !== g.style.width) this.canvas.style.width = g.style.width;
    if (this.canvas.style.height !== g.style.height) this.canvas.style.height = g.style.height;
    if (this.dirty) {
      this.c.setTransform(1, 0, 0, 1, 0, 0);
      this.c.clearRect(0, 0, w, h);
      this.dirty = false;
    }
  }

  /** Draw smoothly, in layout pixels. */
  get ctx(): CanvasRenderingContext2D {
    this.dirty = true;
    const k = this.view.scale;
    this.c.setTransform(k, 0, 0, k, 0, 0);
    this.c.imageSmoothingEnabled = true;
    this.c.imageSmoothingQuality = "high";
    return this.c;
  }

  /** A clear pixel canvas the size of the game's, for pixel art that goes over the portraits (then flush()). */
  pixels(): CanvasRenderingContext2D {
    const g = this.view.canvas;
    if (this.low.width !== g.width || this.low.height !== g.height) {
      this.low.width = g.width;
      this.low.height = g.height;
    } else this.lc.clearRect(0, 0, this.low.width, this.low.height);
    this.lc.imageSmoothingEnabled = false;
    return this.lc;
  }

  /** Paint the pixel canvas over the portraits, square pixels and all. */
  flush(): void {
    this.dirty = true;
    this.c.setTransform(1, 0, 0, 1, 0, 0);
    this.c.imageSmoothingEnabled = false;
    this.c.drawImage(this.low, 0, 0, this.canvas.width, this.canvas.height);
  }

  /** A portrait, stood with its eyes at (s.x, s.y), mirrored to look the way asked, clipped to `clip` if given. */
  stand(p: Portrait, s: Stand, clip?: { x: number; y: number; w: number; h: number }): boolean {
    const a = art(p);
    if (!a) return false;
    const ctx = this.ctx;
    const r = standRect(p, { width: a.img.naturalWidth, height: a.img.naturalHeight }, s);
    ctx.save();
    if (clip) {
      ctx.beginPath();
      ctx.rect(clip.x, clip.y, clip.w, clip.h);
      ctx.clip();
    }
    ctx.globalAlpha = s.alpha ?? 1;
    if (p.faces !== s.look) {
      ctx.translate(r.x + r.w, r.y);
      ctx.scale(-1, 1);
      ctx.drawImage(s.lit ? a.lit : a.dim, 0, 0, r.w, r.h);
    } else ctx.drawImage(s.lit ? a.lit : a.dim, r.x, r.y, r.w, r.h);
    ctx.restore();
    return true;
  }
}
