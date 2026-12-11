// Card art: every card face, the card back, and the small "slot" version of each card, drawn once in code and
// cached as canvases. Placeholder art in the house style: a coloured frame per card type, the move's icon in the
// art window, and a two-line summary. The full rules live in the tooltip.

import { MOVES, type CardId } from "../engine";
import { C, ICONS, shade } from "./ui";
import { drawText } from "./gfx/font";

/** Full card, as it sits in the hand. */
export const CW = 46;
export const CH = 62;
/** Small card, as it sits in an order slot. */
export const MW = 31;
export const MH = 42;
/** Pile card (draw and discard stacks). */
export const PW = 24;
export const PH = 32;

export type CardType = "MOVE" | "ATTACK" | "DEFEND";

export const TYPE_COLORS: Record<CardType, { frame: string; dark: string; light: string }> = {
  MOVE: { frame: "#2f86b0", dark: "#132f40", light: "#8fdcff" },
  ATTACK: { frame: "#b8432f", dark: "#3d1512", light: "#ff9a7a" },
  DEFEND: { frame: "#b08a48", dark: "#3a2c14", light: "#f3d79a" },
};

export function typeOf(id: CardId): CardType {
  const p = MOVES[id].phase;
  return p === "move" ? "MOVE" : p === "defend" ? "DEFEND" : "ATTACK";
}

/** The short text printed on the card face. At most 10 characters a line. */
export const CARD_TEXT: Record<CardId, string[]> = {
  dash: ["MOVE 1-2", "IN A LINE"],
  swipe: ["ARC OF 3", "1 DMG PUSH"],
  missile: ["RANGE 1-2", "2 DMG"],
  brace: ["-1 DMG/HIT", "NO SHOVES"],
};

/** Slots a card takes. Every basic card takes one; the career adds cheaper and dearer ones. */
export const cardCost = (_id: CardId): number => 1;

const cache = new Map<string, HTMLCanvasElement>();

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function icon(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, color: string, scale: number): void {
  const rows = ICONS[name];
  if (!rows) return;
  ctx.fillStyle = color;
  rows.forEach((r, j) => [...r].forEach((ch, i) => ch === "#" && ctx.fillRect(x + i * scale, y + j * scale, scale, scale)));
}

/** A frame: ink outline, body, a lit top-left edge and a dark bottom-right edge in the type colour. */
function frame(ctx: CanvasRenderingContext2D, w: number, h: number, col: string, body: string): void {
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = col;
  ctx.fillRect(1, 1, w - 2, h - 2);
  ctx.fillStyle = shade(col, 0.35);
  ctx.fillRect(1, 1, w - 2, 1);
  ctx.fillRect(1, 1, 1, h - 2);
  ctx.fillStyle = shade(col, -0.45);
  ctx.fillRect(1, h - 2, w - 2, 1);
  ctx.fillRect(w - 2, 1, 1, h - 2);
  ctx.fillStyle = body;
  ctx.fillRect(2, 2, w - 4, h - 4);
  // clipped corners
  ctx.fillStyle = C.ink;
  for (const [x, y] of [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]]) ctx.fillRect(x, y, 1, 1);
}

/** An art window with diagonal hatching, so the icon sits on something. */
function window_(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: { frame: string; dark: string }): void {
  ctx.fillStyle = C.ink;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = "#0b0a14";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = t.dark;
  for (let i = -h; i < w; i += 4) for (let j = 0; j < h; j++) if (i + j >= 0 && i + j < w) ctx.fillRect(x + i + j, y + j, 1, 1);
  // a glow behind the icon
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = t.frame;
  ctx.fillRect(x + Math.floor(w / 2) - 8, y + Math.floor(h / 2) - 7, 16, 14);
  ctx.fillRect(x + Math.floor(w / 2) - 10, y + Math.floor(h / 2) - 5, 20, 10);
  ctx.globalAlpha = 1;
}

export function cardFace(id: CardId): HTMLCanvasElement {
  const k = `face:${id}`;
  let c = cache.get(k);
  if (c) return c;
  const [cv, ctx] = canvas(CW, CH);
  const ty = typeOf(id), t = TYPE_COLORS[ty];
  frame(ctx, CW, CH, t.frame, "#17142a");
  // name banner
  ctx.fillStyle = t.dark;
  ctx.fillRect(3, 3, CW - 6, 10);
  ctx.fillStyle = shade(t.frame, -0.2);
  ctx.fillRect(3, 12, CW - 6, 1);
  const name = MOVES[id].name;
  // one size for every name, so a hand reads evenly
  drawText(ctx, name, CW / 2 + 4, 6, "#ffffff", { font: "mini", align: "center", outline: C.ink });
  // art
  window_(ctx, 5, 16, CW - 10, 22, t);
  icon(ctx, id, Math.round(CW / 2 - 9), 18, C.ink, 2);
  icon(ctx, id, Math.round(CW / 2 - 9), 17, t.light, 2);
  // type ribbon
  ctx.fillStyle = C.ink;
  ctx.fillRect(2, 40, CW - 4, 7);
  drawText(ctx, ty, CW / 2, 41, t.light, { font: "mini", align: "center" });
  // text box
  CARD_TEXT[id].forEach((l, i) => drawText(ctx, l, CW / 2, 49 + i * 6, C.text, { font: "mini", align: "center" }));
  // cost gem, over the corner
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, 10, 10);
  ctx.fillStyle = "#ffd23d";
  ctx.fillRect(1, 1, 8, 8);
  ctx.fillStyle = "#fff3b0";
  ctx.fillRect(1, 1, 8, 1);
  ctx.fillRect(1, 1, 1, 8);
  ctx.fillStyle = "#9a6a10";
  ctx.fillRect(1, 8, 8, 1);
  ctx.fillRect(8, 1, 1, 8);
  drawText(ctx, String(cardCost(id)), 5, 3, C.ink, { font: "mini", align: "center" });
  c = cv;
  cache.set(k, c);
  return c;
}

export function cardMini(id: CardId | "idle"): HTMLCanvasElement {
  const k = `mini:${id}`;
  let c = cache.get(k);
  if (c) return c;
  const [cv, ctx] = canvas(MW, MH);
  if (id === "idle") {
    frame(ctx, MW, MH, "#3a3456", "#141126");
    icon(ctx, "idle", Math.round(MW / 2 - 5), 12, C.dim, 1);
    drawText(ctx, "PASS", MW / 2, 27, C.dim, { font: "mini", align: "center" });
  } else {
    const t = TYPE_COLORS[typeOf(id)];
    frame(ctx, MW, MH, t.frame, "#17142a");
    window_(ctx, 4, 4, MW - 8, 22, t);
    icon(ctx, id, Math.round(MW / 2 - 9), 7, C.ink, 2);
    icon(ctx, id, Math.round(MW / 2 - 9), 6, t.light, 2);
    ctx.fillStyle = C.ink;
    ctx.fillRect(2, 29, MW - 4, 8);
    const name = MOVES[id].name;
    drawText(ctx, name, MW / 2, 31, "#ffffff", { font: "mini", align: "center" });
  }
  c = cv;
  cache.set(k, c);
  return c;
}

/** The back: steel, a lattice, and a hex badge. */
export function cardBack(w = CW, h = CH): HTMLCanvasElement {
  const k = `back:${w}x${h}`;
  let c = cache.get(k);
  if (c) return c;
  const [cv, ctx] = canvas(w, h);
  frame(ctx, w, h, "#4a4278", "#141126");
  ctx.fillStyle = "#1f1a3a";
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) if ((x + y) % 6 === 0 || (x - y + 600) % 6 === 0) ctx.fillRect(x, y, 1, 1);
  // hex badge
  const cx = Math.floor(w / 2), cy = Math.floor(h / 2), r = Math.max(4, Math.floor(w / 5));
  ctx.fillStyle = C.ink;
  ctx.fillRect(cx - r - 1, cy - r, r * 2 + 3, r * 2 + 1);
  for (let j = -r; j <= r; j++) {
    const half = r - Math.floor(Math.abs(j) / 2);
    ctx.fillStyle = Math.abs(j) === r || false ? "#ffd23d" : "#2a1f10";
    ctx.fillRect(cx - half, cy + j, half * 2 + 1, 1);
    ctx.fillStyle = "#ffd23d";
    ctx.fillRect(cx - half, cy + j, 1, 1);
    ctx.fillRect(cx + half, cy + j, 1, 1);
  }
  ctx.fillStyle = "#ff4d3d";
  ctx.fillRect(cx - 1, cy - 1, 3, 3);
  c = cv;
  cache.set(k, c);
  return c;
}
