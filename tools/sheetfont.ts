// Pixel text for the contact sheets, from pixelfx's "big" font.
// @ts-ignore vendored JS
import { FONTS } from "../src/vendor/pixelfx/core/font.js";
import type { Buf, RGBA } from "../src/client/gfx/pix";

export function drawText(b: Buf, s: string, x: number, y: number, c: RGBA, scale = 1): void {
  const F = FONTS[scale > 1 ? "big" : "mini"] as { h: number; glyphs: Record<string, { w: number; rows: boolean[][] }> };
  const k = scale > 1 ? 1 : 2;
  for (const ch of s) {
    const g = F.glyphs[ch] ?? F.glyphs[ch.toUpperCase()];
    if (!g) {
      x += 3 * k;
      continue;
    }
    for (let r = 0; r < F.h; r++) for (let i = 0; i < g.w; i++) if (g.rows[r][i]) b.rect(x + i * k, y + r * k, k, k, c);
    x += (g.w + 1) * k;
  }
}
