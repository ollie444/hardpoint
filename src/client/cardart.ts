// Card art: every card face, the card back, and the small "slot" version of each card, drawn once in code and
// cached as canvases. Placeholder art in the house style: a coloured frame per card type, a stripe and logo in the
// maker's colours, the card's icon in the art window, and a two-line summary. The full rules live in the tooltip.

import { CARDS, MAKERS, cardAp, cardTier, faceOf, type CardId, type MakerId } from "../engine";
import { C, ICONS, shade } from "./ui";
import { drawText, measure } from "./gfx/font";

/** Full card, as it sits in the hand. */
export const CW = 46;
export const CH = 62;
/** Small card, as it sits in an order slot. */
export const MW = 31;
export const MH = 42;
/** Pile card (draw and discard stacks). */
export const PW = 24;
export const PH = 32;

export type CardType = "MOVE" | "ATTACK" | "DEFEND" | "EFFECT" | "INSTANT";

export const TYPE_COLORS: Record<CardType, { frame: string; dark: string; light: string }> = {
  MOVE: { frame: "#2f86b0", dark: "#132f40", light: "#8fdcff" },
  ATTACK: { frame: "#b8432f", dark: "#3d1512", light: "#ff9a7a" },
  DEFEND: { frame: "#b08a48", dark: "#3a2c14", light: "#f3d79a" },
  EFFECT: { frame: "#7a4fc0", dark: "#28163f", light: "#d2b6ff" },
  INSTANT: { frame: "#2f9e6a", dark: "#103523", light: "#8affc4" },
};

export function typeOf(id: CardId): CardType {
  const p = CARDS[id]?.phase;
  return p === "move" ? "MOVE" : p === "guard" ? "DEFEND" : p === "effects" ? "EFFECT" : p === "instant" ? "INSTANT" : "ATTACK";
}

/** The icon each card shows. */
export const CARD_ICON: Record<CardId, string> = {
  step: "step", jab: "fist", potshot: "missile", guard: "brace",
  dash: "dash", swipe: "swipe", missile: "missile", brace: "brace",
  salvo: "salvo", sidestep: "step", patch: "repair",
  blink: "blink", flutter: "wing", sprint: "sprint", zipline: "hook", leap: "leap",
  ram: "ram", haymaker: "fist", cleave: "swipe", bulldoze: "ram", grab: "throw", quake: "pulse",
  mortar: "salvo", spot: "eye", railshot: "beam", cluster: "cluster", siege: "missile",
  fortify: "plate", anchor: "anchor", shieldwall: "brace", barrier: "barrier", fieldrepair: "repair",
  mine: "mine", harpoon: "hook", jam: "zap", repulse: "pulse", disrupt: "zap", singularity: "vortex",
  overclock: "bolt", bite: "fang", furnace: "fire", scrapburst: "pulse", allin: "skull",
  reboot: "cards", stash: "cards", recalibrate: "eye", echo: "echo", selfdestruct: "skull",
  cut: "katana", parry: "parry", stance: "brace", passcut: "dash", issen: "katana",
  lurch: "step",
};
export const iconOf = (id: string): string => CARD_ICON[id] ?? (ICONS[id] ? id : "idle");

/** A name that fits the card's banner. */
const SHORT: Record<CardId, string> = { flutter: "FLUTTER", ram: "RAM", mortar: "MORTAR", grab: "GRAB", fieldrepair: "FIELD FIX", singularity: "SINGULAR", furnace: "FURNACE", siege: "SIEGE", allin: "ALL IN", selfdestruct: "SELF DEST", cut: "CUT", passcut: "PASS CUT", stance: "STANCE" };
export function shortName(id: CardId, max = CW - 12): string {
  const name = CARDS[id]?.name ?? id.toUpperCase();
  if (measure(name, "mini") <= max) return name;
  return SHORT[id] ?? name.split(" ")[0];
}

/** Each maker's mark, 5 by 5. */
export const MAKER_LOGOS: Record<Exclude<MakerId, "basic">, string[]> = {
  circuit: ["#####", "#...#", "#.#.#", "#...#", "#####"],
  calder: ["#...#", "##.##", ".###.", "..#..", "....."],
  brannock: ["#####", "#####", "..#..", "..#..", "..#.."],
  lumen: ["..#..", ".#.#.", "##.##", ".#.#.", "..#.."],
  bastion: ["#####", "#...#", "#...#", ".#.#.", "..#.."],
  kestrel: ["..#..", ".###.", "#####", ".###.", "..#.."],
  redledger: ["..#..", ".###.", "#####", "#####", ".###."],
  meridian: ["#.#.#", ".....", "#.#.#", ".....", "#.#.#"],
  hagane: ["....#", "...#.", "..#..", "##...", "#...."],
};

export function drawLogo(ctx: CanvasRenderingContext2D, maker: MakerId, x: number, y: number, color?: string, scale = 1): void {
  if (maker === "basic") return;
  const rows = MAKER_LOGOS[maker];
  // a logo in the maker's accent, or its main colour where the accent is too dark to read
  const [main, accent] = MAKERS[maker].colors;
  ctx.fillStyle = color ?? (parseInt(accent.slice(1, 3), 16) + parseInt(accent.slice(3, 5), 16) + parseInt(accent.slice(5, 7), 16) < 200 ? main : accent);
  rows.forEach((r, j) => [...r].forEach((c, i) => c === "#" && ctx.fillRect(x + i * scale, y + j * scale, scale, scale)));
}

const cache = new Map<string, HTMLCanvasElement>();

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

export function icon(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, color: string, scale: number): void {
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
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = t.frame;
  ctx.fillRect(x + Math.floor(w / 2) - 8, y + Math.floor(h / 2) - 7, 16, 14);
  ctx.fillRect(x + Math.floor(w / 2) - 10, y + Math.floor(h / 2) - 5, 20, 10);
  ctx.globalAlpha = 1;
}

/** The maker's stripe down the left edge of the art window. */
function stripe(ctx: CanvasRenderingContext2D, maker: MakerId, x: number, y: number, h: number): void {
  if (maker === "basic") return;
  const [main, accent] = MAKERS[maker].colors;
  ctx.fillStyle = main;
  ctx.fillRect(x, y, 2, h);
  ctx.fillStyle = accent;
  for (let j = 0; j < h; j += 4) ctx.fillRect(x, y + j, 2, 1);
}

export function gem(ctx: CanvasRenderingContext2D, ap: number, x = 0, y = 0): void {
  ctx.fillStyle = C.ink;
  ctx.fillRect(x, y, 10, 10);
  const zero = ap === 0;
  ctx.fillStyle = zero ? "#8affc4" : ap >= 2 ? "#ff9a3d" : "#ffd23d";
  ctx.fillRect(x + 1, y + 1, 8, 8);
  ctx.fillStyle = "#fff3b0";
  ctx.fillRect(x + 1, y + 1, 8, 1);
  ctx.fillRect(x + 1, y + 1, 1, 8);
  ctx.fillStyle = zero ? "#1f6a48" : "#9a6a10";
  ctx.fillRect(x + 1, y + 8, 8, 1);
  ctx.fillRect(x + 8, y + 1, 1, 8);
  drawText(ctx, String(ap), x + 5, y + 3, C.ink, { font: "mini", align: "center" });
}

/** The full card at a level (Mk II cards wear a plus and may cost less). */
export function cardFace(id: CardId, level = 1): HTMLCanvasElement {
  if (id === "lurch") return lurchCard();
  const k = `face:${id}:${level}`;
  let c = cache.get(k);
  if (c) return c;
  const [cv, ctx] = canvas(CW, CH);
  const def = CARDS[id];
  const ty = typeOf(id), t = TYPE_COLORS[ty];
  frame(ctx, CW, CH, t.frame, "#17142a");
  ctx.fillStyle = t.dark;
  ctx.fillRect(3, 3, CW - 6, 10);
  ctx.fillStyle = shade(t.frame, -0.2);
  ctx.fillRect(3, 12, CW - 6, 1);
  const mk2 = level >= 2;
  const name = shortName(id, mk2 ? CW - 16 : CW - 12) + (mk2 ? "+" : "");
  drawText(ctx, name, CW / 2 + 4, 6, mk2 ? "#ffe08a" : "#ffffff", { font: "mini", align: "center", outline: C.ink });
  window_(ctx, 5, 16, CW - 10, 22, t);
  stripe(ctx, def?.maker ?? "basic", 5, 16, 22);
  const ic = iconOf(id);
  icon(ctx, ic, Math.round(CW / 2 - 9), 18, C.ink, 2);
  icon(ctx, ic, Math.round(CW / 2 - 9), 17, t.light, 2);
  if (def && def.maker !== "basic") drawLogo(ctx, def.maker, CW - 11, 32);
  ctx.fillStyle = C.ink;
  ctx.fillRect(2, 40, CW - 4, 7);
  drawText(ctx, ty, CW / 2, 41, t.light, { font: "mini", align: "center" });
  faceOf(id, level).forEach((l, i) => drawText(ctx, l, CW / 2, 49 + i * 6, C.text, { font: "mini", align: "center" }));
  gem(ctx, cardAp(id, level));
  // a part's card: its tier by the logo, and its Mk as pips along the bottom edge
  const tier = cardTier(id);
  if (tier) {
    drawText(ctx, `T${tier}`, 6, 33, shade(t.light, -0.1), { font: "mini", outline: C.ink });
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i < level ? "#ffe08a" : "#3a3456";
      ctx.fillRect(CW - 10 + i * 4, 42, 3, 3);
    }
  }
  c = cv;
  cache.set(k, c);
  return c;
}

/**
 * The small card in an order slot. "recal" is half of a RECALIBRATE (`label`: what it will do, like "-1 +3");
 * "idle" an empty slot (HOLD); "wind" a slot spent winding up; "lock" a slot a charge holds (`label`: the card).
 */
export function cardMini(id: CardId | "idle" | "recal" | "wind" | "lock", level = 1, label?: string): HTMLCanvasElement {
  if (id === "lurch") return lurchCard(MW, MH);
  const k = `mini:${id}:${level}:${label ?? ""}`;
  let c = cache.get(k);
  if (c) return c;
  const [cv, ctx] = canvas(MW, MH);
  if (id === "recal") {
    frame(ctx, MW, MH, "#2c5a78", "#0f1a2a");
    icon(ctx, "recal", Math.round(MW / 2 - 5), 7, "#9fd8ff", 1);
    drawText(ctx, "RECAL", MW / 2, 19, "#9fd8ff", { font: "mini", align: "center" });
    if (label) drawText(ctx, label, MW / 2, 28, "#ffffff", { font: "mini", align: "center" });
  } else if (id === "idle" || id === "wind" || id === "lock") {
    frame(ctx, MW, MH, id === "idle" ? "#2a2640" : "#5a4a8a", "#141126");
    icon(ctx, id, Math.round(MW / 2 - 5), 8, id === "idle" ? C.dim : "#ffffff", 1);
    drawText(ctx, id === "idle" ? "HOLD" : id === "wind" ? "WINDUP" : "CHARGE", MW / 2, 21, id === "idle" ? C.dim : "#ffffff", { font: "mini", align: "center" });
    if (label) drawText(ctx, label, MW / 2, 29, C.gold, { font: "mini", align: "center" });
  } else {
    const t = TYPE_COLORS[typeOf(id)];
    frame(ctx, MW, MH, t.frame, "#17142a");
    window_(ctx, 4, 4, MW - 8, 22, t);
    stripe(ctx, CARDS[id]?.maker ?? "basic", 4, 4, 22);
    const ic = iconOf(id);
    icon(ctx, ic, Math.round(MW / 2 - 9), 7, C.ink, 2);
    icon(ctx, ic, Math.round(MW / 2 - 9), 6, t.light, 2);
    ctx.fillStyle = C.ink;
    ctx.fillRect(2, 29, MW - 4, 8);
    drawText(ctx, label ?? shortName(id, MW - 4), MW / 2, 31, level >= 2 ? "#ffe08a" : "#ffffff", { font: "mini", align: "center" });
    const ap = cardAp(id, level);
    if (ap !== 1) {
      ctx.fillStyle = C.ink;
      ctx.fillRect(MW - 8, 1, 7, 8);
      ctx.fillStyle = ap === 0 ? "#8affc4" : "#ff9a3d";
      ctx.fillRect(MW - 7, 2, 5, 6);
      drawText(ctx, String(ap), MW - 4, 3, C.ink, { font: "mini", align: "center" });
    }
  }
  c = cv;
  cache.set(k, c);
  return c;
}

/** LURCH's amber: the stamp across a face-down card. */
export const LURCH_AMBER = "#ffb23d";

/**
 * LURCH is no real card: it's a card played face down, so it is drawn as the card's back, dimmed, with a LURCH stamp
 * across it. Full size (`from`: the card it was flipped from, named along the top) or slot size.
 */
export function lurchCard(w = CW, h = CH, from?: CardId): HTMLCanvasElement {
  const k = `lurch:${w}x${h}:${from ?? ""}`;
  let c = cache.get(k);
  if (c) return c;
  const [cv, ctx] = canvas(w, h);
  ctx.drawImage(cardBack(w, h), 0, 0);
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = C.ink;
  ctx.fillRect(2, 2, w - 4, h - 4);
  ctx.globalAlpha = 1;
  const big = h >= CH;
  const cx = Math.floor(w / 2);
  if (big && from) {
    // the card being given up
    ctx.fillStyle = C.ink;
    ctx.fillRect(2, 3, w - 4, 8);
    drawText(ctx, shortName(from, w - 6), cx, 4, C.dim, { font: "mini", align: "center" });
  }
  const iy = big ? 14 : 4;
  icon(ctx, "step", cx - 4, iy + 1, C.ink, 1);
  icon(ctx, "step", cx - 4, iy, LURCH_AMBER, 1);
  // the stamp: an ink band edged in amber
  const by = big ? 26 : 16;
  ctx.fillStyle = C.ink;
  ctx.fillRect(1, by, w - 2, 11);
  ctx.fillStyle = LURCH_AMBER;
  ctx.fillRect(1, by, w - 2, 1);
  ctx.fillRect(1, by + 10, w - 2, 1);
  drawText(ctx, "LURCH", cx, by + 3, LURCH_AMBER, { font: "mini", align: "center" });
  if (big) {
    drawText(ctx, "MOVE 1", cx, by + 15, "#ffffff", { font: "mini", align: "center", outline: C.ink });
    drawText(ctx, "SLOW", cx, by + 23, LURCH_AMBER, { font: "mini", align: "center", outline: C.ink });
  } else drawText(ctx, "SLOW", cx, by + 15, LURCH_AMBER, { font: "mini", align: "center", outline: C.ink });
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
  const cx = Math.floor(w / 2), cy = Math.floor(h / 2), r = Math.max(4, Math.floor(w / 5));
  ctx.fillStyle = C.ink;
  ctx.fillRect(cx - r - 1, cy - r, r * 2 + 3, r * 2 + 1);
  for (let j = -r; j <= r; j++) {
    const half = r - Math.floor(Math.abs(j) / 2);
    ctx.fillStyle = Math.abs(j) === r ? "#ffd23d" : "#2a1f10";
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
