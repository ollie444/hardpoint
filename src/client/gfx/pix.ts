// Pixel helpers. hsl, hueRamp, selout and rimLight are ports of codixel's core (MIT, mankidev/codixel):
// hue-shifted ramps (shadows lean cool, highlights warm), a two-tone selective outline lit from the top left,
// and a rim light one ramp step brighter on the edges facing the light.

export type RGBA = number; // 0xAABBGGRR, little-endian ImageData order

export const rgba = (r: number, g: number, b: number, a = 255): RGBA => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const fromHex = (hex: string, a = 255): RGBA => {
  const [r, g, b] = hexToRgb(hex);
  return rgba(r, g, b, a);
};

export function toCss(c: RGBA): string {
  const r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255, a = (c >>> 24) / 255;
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

export function hsl(h: number, s: number, l: number): [number, number, number] {
  h = (((h % 360) + 360) % 360) / 60;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

export interface RampOpts {
  hue: number;
  shift?: number;
  sat?: number;
  satDrop?: number;
  light?: [number, number];
}

/** A ramp of n colours, dark to light, whose hue leans toward blue in the shadows and yellow in the highlights. */
export function hueRamp(n: number, o: RampOpts): RGBA[] {
  const shift = o.shift ?? 50, sat = o.sat ?? 0.6, drop = o.satDrop ?? 0.35;
  const [l0, l1] = o.light ?? [0.12, 0.66];
  const toward = (h: number, target: number, amt: number) => {
    const d = ((target - h + 540) % 360) - 180;
    return h + Math.sign(d) * Math.min(Math.abs(d), amt);
  };
  return Array.from({ length: n }, (_, i) => {
    const t = n > 1 ? i / (n - 1) : 0.5, e = Math.abs(2 * t - 1);
    const h = toward(o.hue, t < 0.5 ? 240 : 60, shift * e);
    const [r, g, b] = hsl(h, sat * (1 - drop * e), l0 + (l1 - l0) * t);
    return rgba(r, g, b);
  });
}

/** A flat RGBA pixel buffer. */
export class Buf {
  px: Uint32Array;
  constructor(public w: number, public h: number) {
    this.px = new Uint32Array(w * h);
  }
  get(x: number, y: number): RGBA {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.px[y * this.w + x];
  }
  set(x: number, y: number, c: RGBA): void {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px[y * this.w + x] = c;
  }
  rect(x: number, y: number, w: number, h: number, c: RGBA): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c);
  }
  /** Scanline polygon fill on pixel centres. */
  poly(pts: [number, number][], c: RGBA | ((x: number, y: number) => RGBA)): void {
    const ys = pts.map((p) => p[1]);
    const y0 = Math.floor(Math.min(...ys)), y1 = Math.ceil(Math.max(...ys));
    for (let y = y0; y <= y1; y++) {
      const cy = y + 0.5, xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.ceil(xs[k] - 0.5); x <= Math.floor(xs[k + 1] - 0.5); x++)
          this.set(x, y, typeof c === "function" ? c(x, y) : c);
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGBA): void {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) (err += dy), (x0 += sx);
      if (e2 <= dx) (err += dx), (y0 += sy);
    }
  }
  clone(): Buf {
    const b = new Buf(this.w, this.h);
    b.px.set(this.px);
    return b;
  }
  flipX(): Buf {
    const b = new Buf(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) b.px[y * this.w + (this.w - 1 - x)] = this.px[y * this.w + x];
    return b;
  }
  map(fn: (c: RGBA, x: number, y: number) => RGBA): Buf {
    const b = new Buf(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) b.px[y * this.w + x] = fn(this.px[y * this.w + x], x, y);
    return b;
  }
  toCanvas(): HTMLCanvasElement {
    const cv = document.createElement("canvas");
    cv.width = this.w;
    cv.height = this.h;
    const ctx = cv.getContext("2d")!;
    const img = ctx.createImageData(this.w, this.h);
    new Uint32Array(img.data.buffer).set(this.px);
    ctx.putImageData(img, 0, 0);
    return cv;
  }
}

const solid = (b: Buf, x: number, y: number) => x >= 0 && y >= 0 && x < b.w && y < b.h && b.px[y * b.w + x] >>> 24 > 0;

/** One-pixel outline: `lit` on the side facing the light (top left), `shade` elsewhere. Grows the buffer by 1 each side. */
export function selout(buf: Buf, lit: RGBA, shade: RGBA, dir: [number, number] = [-1, -1]): Buf {
  const [dx, dy] = dir, out = new Buf(buf.w + 2, buf.h + 2);
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) out.px[(y + 1) * out.w + x + 1] = buf.px[y * buf.w + x];
  const src = out.clone();
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) {
      if (solid(src, x, y)) continue;
      const away = (dx && solid(src, x - dx, y)) || (dy && solid(src, x, y - dy));
      const toward = (dx && solid(src, x + dx, y)) || (dy && solid(src, x, y + dy));
      const side = solid(src, x - 1, y) || solid(src, x + 1, y) || solid(src, x, y - 1) || solid(src, x, y + 1);
      if (away || toward || side) out.px[y * out.w + x] = away && !toward ? lit : shade;
    }
  return out;
}

/** Edge pixels that face the light move one step up their ramp. */
export function rimLight(buf: Buf, ramps: RGBA[][], dir: [number, number] = [-1, -1]): Buf {
  const [dx, dy] = dir, out = buf.clone();
  for (let y = 0; y < buf.h; y++)
    for (let x = 0; x < buf.w; x++) {
      if (!solid(buf, x, y)) continue;
      if ((!dx || solid(buf, x + dx, y)) && (!dy || solid(buf, x, y + dy))) continue;
      const c = buf.px[y * buf.w + x];
      for (const ramp of ramps) {
        const i = ramp.indexOf(c);
        if (i >= 0) {
          out.px[y * buf.w + x] = ramp[Math.min(ramp.length - 1, i + 1)];
          break;
        }
      }
    }
  return out;
}

/** 4x4 Bayer threshold, 0..1, for ordered dither on band edges. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const bayer = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)];

/** Linear mix of two colours, alpha included. */
export function mix(a: RGBA, b: RGBA, t: number): RGBA {
  const ch = (s: number) => Math.round(((a >>> s) & 255) * (1 - t) + ((b >>> s) & 255) * t);
  return rgba(ch(0), ch(8), ch(16), ch(24));
}
