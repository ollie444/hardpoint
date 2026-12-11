// Bitmap text using pixelfx's two pixel fonts ("mini" 3x5, "big" 5x7), cached per colour.

// @ts-ignore vendored JS
import { FONTS, textWidth } from "../../vendor/pixelfx/core/font.js";

export type FontName = "mini" | "big";

interface Glyph {
  w: number;
  rows: boolean[][];
}

const atlas = new Map<string, HTMLCanvasElement>();

function glyphCanvas(font: FontName, ch: string, color: string): HTMLCanvasElement | null {
  const F = FONTS[font] as { h: number; glyphs: Record<string, Glyph> };
  const g = F.glyphs[ch] ?? F.glyphs[ch.toUpperCase()];
  if (!g) return null;
  const k = `${font}|${ch}|${color}`;
  let cv = atlas.get(k);
  if (!cv) {
    cv = document.createElement("canvas");
    cv.width = g.w;
    cv.height = F.h;
    const c = cv.getContext("2d")!;
    c.fillStyle = color;
    for (let r = 0; r < F.h; r++) for (let x = 0; x < g.w; x++) if (g.rows[r][x]) c.fillRect(x, r, 1, 1);
    atlas.set(k, cv);
  }
  return cv;
}

export const fontHeight = (font: FontName): number => (FONTS[font] as { h: number }).h;
export const measure = (str: string, font: FontName = "big", scale = 1): number => textWidth(str, font) * scale;

export interface TextOpts {
  font?: FontName;
  scale?: number;
  align?: "left" | "center" | "right";
  /** Draws a 1-px (times scale) outline in this colour first. */
  outline?: string;
  /** Drop shadow offset down-right in this colour. */
  shadow?: string;
}

export function drawText(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, color: string, o: TextOpts = {}): number {
  const font = o.font ?? "big", s = o.scale ?? 1;
  const F = FONTS[font] as { space: number; gap: number; glyphs: Record<string, Glyph> };
  const w = measure(str, font, s);
  let x0 = Math.round(o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x);
  const y0 = Math.round(y);
  const pass = (col: string, ox: number, oy: number) => {
    let cx = x0;
    for (const ch of str) {
      const g = F.glyphs[ch] ?? F.glyphs[ch.toUpperCase()];
      if (!g) {
        cx += (F.space + F.gap) * s;
        continue;
      }
      const cv = glyphCanvas(font, ch, col)!;
      ctx.drawImage(cv, cx + ox, y0 + oy, g.w * s, cv.height * s);
      cx += (g.w + F.gap) * s;
    }
  };
  if (o.shadow) pass(o.shadow, s, s);
  if (o.outline)
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) pass(o.outline, ox * s, oy * s);
  pass(color, 0, 0);
  void x0;
  return w;
}

/** Splits text into lines that fit `maxW` pixels. */
export function wrap(str: string, maxW: number, font: FontName = "mini", scale = 1): string[] {
  const words = str.split(" "), lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (measure(next, font, scale) > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}
