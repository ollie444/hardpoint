// Immediate-mode pixel UI: call button() every frame; it draws and returns true on the frame it is clicked.

import type { View, Rect } from "./view";
import { inRect } from "./view";
import { drawText, measure, type FontName } from "./gfx/font";
import { sfx } from "./audio";

export const C = {
  ink: "#07060d",
  bg: "#0d0b18",
  panel: "#141126",
  panel2: "#1c1834",
  edge: "#2e2850",
  edgeLit: "#4a4278",
  text: "#e8e4f0",
  dim: "#8a83a8",
  faint: "#4f4870",
  live: "#ff3b30",
  gold: "#ffd23d",
  hazard: "#ff5a3c",
};

export const ICONS: Record<string, string[]> = {
  katana: ["........#", ".......#.", "......#..", ".....#...", "....#....", "..##.....", "..##.....", ".#.......", "#........"],
  parry: ["#.......#", ".#.....#.", "..#...#..", "...#.#...", "....#....", "...#.#...", ".##...##.", ".##...##.", "#.......#"],
  trophy: [".#######.", "##.###.##", "##.###.##", ".#.###.#.", "...###...", "....#....", "....#....", "..#####..", "........."],
  flag: [".#.......", ".######..", ".#######.", ".######..", ".#.......", ".#.......", ".#.......", ".#.......", "###......"],
  crate: ["#########", "#.......#", "#########", "#.#...#.#", "#..#.#..#", "#...#...#", "#..#.#..#", "#.#...#.#", "#########"],
  dash: ["#..#.....", ".#..#....", "..#..#...", "...#..#..", "....#..#.", "...#..#..", "..#..#...", ".#..#....", "#..#....."],
  swipe: ["......##.", "....##..#", "...#.....", "..#......", ".#.......", ".#.......", "#........", "#........", "#........"],
  missile: [".......##", "......###", ".....###.", "..#.###..", "...###...", "..###....", ".#.#.....", "#..#.....", ".........."],
  brace: [".#######.", "#.......#", "#.#####.#", "#.#####.#", "#.#####.#", ".#.###.#.", "..#.#.#..", "...#.#...", "....#...."],
  idle: [".........", ".........", ".........", ".#.#.#.#.", ".........", ".........", ".........", ".........", "........."],
  sound: ["....#....", "...##..#.", "#####.#..", "#####..#.", "#####..#.", "#####.#..", "...##..#.", "....#....", "........."],
  mute: ["....#....", "...##....", "#####.#.#", "#####..#.", "#####.#.#", "#####....", "...##....", "....#....", "........."],
  step: ["....#....", "...###...", "..#.#.#..", "....#....", "....#....", ".##...##.", "#..#.#..#", "#..#.#..#", ".##...##."],
  salvo: ["...#...#.", "..###.###", "..###.###", "..###.###", "..###.###", "..#.#.#.#", ".........", "..#.#.#.#", "........."],
  repair: ["...###...", "...#.#...", "...#.#...", "####.####", "#.......#", "####.####", "...#.#...", "...#.#...", "...###..."],
  blink: ["#.......#", ".#.....#.", "...#.#...", "....#....", "...#.#...", ".#.....#.", "#.......#", ".........", ".#######."],
  wing: ["#........", "##.......", "###......", "####.....", "#####....", "###.##...", "##...##..", "#.....##.", "........#"],
  sprint: ["#.#..#...", ".#.#..#..", "..#.#..#.", "...#.#..#", "..#.#..#.", ".#.#..#..", "#.#..#...", ".........", "........."],
  hook: ["....###..", "...#...#.", "...#...#.", "....#.##.", ".....#...", "....#....", "...#.....", "..#......", ".#......."],
  leap: ["....#....", "...###...", "..#####..", "....#....", "....#....", "....#....", ".........", "#.#.#.#.#", "#########"],
  ram: ["...#####.", "..######.", ".#######.", "#######..", "#######..", ".#######.", "..######.", "...#####.", "........."],
  fist: [".#.#.#...", "#######..", "########.", "########.", "#######..", "######...", ".#####...", ".#####...", "........."],
  throw: [".....###.", "....#...#", "...#..#.#", "..#...##.", ".#.......", "###......", "###......", "###......", "........."],
  pulse: ["...###...", ".##...##.", "#...#...#", "#..###..#", "#.#####.#", "#..###..#", "#...#...#", ".##...##.", "...###..."],
  eye: [".........", "..#####..", ".#.....#.", "#..###..#", "#..#.#..#", "#..###..#", ".#.....#.", "..#####..", "........."],
  beam: ["#........", ".#.......", "..#######", "..#######", ".#.......", "#........", ".........", "#.#.#.#.#", "........."],
  cluster: ["..#...#..", ".###.###.", "..#...#..", "....#....", "...###...", "....#....", "..#...#..", ".###.###.", "..#...#.."],
  plate: ["#########", "#.......#", "#.#####.#", "#.#...#.#", "#.#...#.#", "#.#####.#", "#.......#", "#########", "........."],
  anchor: ["...###...", "...#.#...", "...###...", "....#....", "..#####..", "....#....", "#...#...#", ".#..#..#.", "..#####.."],
  barrier: ["#.#.#.#.#", "#########", "#.......#", "#.#.#.#.#", "#.......#", "#.#.#.#.#", "#.......#", "#########", "........."],
  mine: [".........", "....#....", "...###...", "..#####..", ".###.###.", "#########", ".#######.", "..#...#..", "........."],
  zap: ["....###..", "...###...", "..###....", ".######..", "...###...", "..###....", ".##......", "#........", "........."],
  vortex: ["..####...", ".#....#..", "#..##..#.", "#.#..#.#.", "#.#.##.#.", "#..#...#.", ".#....#..", "..####...", "........."],
  bolt: ["....##...", "...##....", "..##.....", ".######..", "...##....", "..##.....", ".##......", "##.......", "........."],
  fang: ["#.......#", "##.....##", "###...###", "#.##.##.#", "#..#.#..#", "#.......#", ".#.....#.", "..#...#..", "...###..."],
  fire: ["....#....", "...##....", "..###.#..", ".#####...", ".######..", "###.####.", "##...###.", "##...##..", ".#####..."],
  skull: [".#####...", "#######..", "#..#..#..", "#..#..#..", "#######..", ".#####...", ".#.#.#...", ".........", "........."],
  cards: ["..#####..", "..#...#..", "#####.#..", "#...#.#..", "#...#.#..", "#...###..", "#...#....", "#####....", "........."],
  echo: ["..##.....", ".#..#....", "#....#.#.", "#....#..#", "#....#..#", "#....#.#.", ".#..#....", "..##.....", "........."],
  wind: ["#######..", ".#...#...", "..#.#....", "...#.....", "..#.#....", ".#.#.#...", "#######..", ".........", "........."],
  lock: ["..###....", ".#...#...", ".#...#...", "#######..", "###.###..", "###.###..", "#######..", ".........", "........."],
  recenter: ["....#....", "..#####..", ".#..#..#.", ".#.....#.", "###.#.###", ".#.....#.", ".#..#..#.", "..#####..", "....#...."],
  replay: ["..####...", ".#....#.#", "#......##", "#.....###", "#........", "#.......#", ".#.....#.", "..#####..", "........."],
  cine: [".........", ".##.##...", "#..#..#..", ".##.##...", "#######.#", "#.....###", "#.....###", "#######.#", "........."],
  // LURCH: a bent leg dragging, scuff marks behind
  lurch: ["..##.....", "..##.....", "..##.....", "...##....", "....##...", "....##...", "#.#.##...", "....#####", "#.#.#####"],
  recal: ["...###...", "..#...#.#", ".#.....##", ".#....###", ".........", "###....#.", "##.....#.", "#.#...#..", "...###..."],
  help: [".#####...", "#.....#..", "......#..", "....##...", "...#.....", "...#.....", ".........", "...#.....", "........."],
};

export function drawIcon(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, color: string, scale = 1): void {
  const rows = ICONS[name];
  if (!rows) return;
  ctx.fillStyle = color;
  rows.forEach((r, j) => [...r].forEach((c, i) => c === "#" && ctx.fillRect(x + i * scale, y + j * scale, scale, scale)));
}

export interface ButtonOpts {
  color?: string;
  textColor?: string;
  disabled?: boolean;
  selected?: boolean;
  font?: FontName;
  scale?: number;
  icon?: string;
  hotkey?: string;
  sub?: string;
  quiet?: boolean;
}

export class UI {
  private startX = -1;
  private startY = -1;
  hot = false;
  /** While set, nothing reacts to the pointer: an overlay drawn afterwards owns it. */
  muted = false;
  /** Set by consume(): this frame's click has been used (say, to open an overlay drawn later this frame). */
  private spent = false;

  /** The buttons drawn this frame and last frame: a press on one is never a camera drag. */
  private rects: Rect[] = [];
  private lastRects: Rect[] = [];

  constructor(private view: View) {}

  /** Was a button drawn at (x, y) in the last frame or two? */
  overButton(x: number, y: number): boolean {
    return this.rects.some((r) => inRect(r, x, y)) || this.lastRects.some((r) => inRect(r, x, y));
  }

  begin(): void {
    this.lastRects = this.rects;
    this.rects = [];
    const p = this.view.pointer;
    if (p.pressed) {
      this.startX = p.x;
      this.startY = p.y;
    }
    this.hot = false;
    this.spent = false;
  }

  /** Use up this frame's click, so nothing drawn after this reacts to it: call it when a click opens an overlay. */
  consume(): void {
    this.spent = true;
  }

  get ctx(): CanvasRenderingContext2D {
    return this.view.ctx;
  }

  /** True when the pointer was pressed and released inside r this frame. */
  clicked(r: Rect): boolean {
    const p = this.view.pointer;
    return !this.muted && !this.spent && p.released && inRect(r, p.x, p.y) && inRect(r, this.startX, this.startY);
  }

  /** The pointer was pressed inside r and is still held there. */
  held(r: Rect): boolean {
    const p = this.view.pointer;
    return !this.muted && p.down && inRect(r, p.x, p.y) && inRect(r, this.startX, this.startY);
  }

  /** A control drawn by hand: it counts as a button (a press on it is never a camera drag); true when clicked. */
  zone(r: Rect): boolean {
    this.rects.push(r);
    if (this.hover(r)) this.hot = true;
    return this.clicked(r);
  }

  hover(r: Rect): boolean {
    const p = this.view.pointer;
    return !this.muted && p.inside && inRect(r, p.x, p.y);
  }

  panel(r: Rect, accent?: string, fill = C.panel): void {
    const ctx = this.ctx;
    ctx.fillStyle = C.ink;
    ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
    ctx.fillStyle = fill;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = C.edge;
    ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1);
    ctx.fillRect(r.x + r.w - 1, r.y, 1, r.h);
    ctx.fillStyle = C.edgeLit;
    ctx.fillRect(r.x, r.y, r.w, 1);
    ctx.fillRect(r.x, r.y, 1, r.h);
    if (accent) {
      ctx.fillStyle = accent;
      ctx.fillRect(r.x, r.y, 2, r.h);
    }
  }

  button(r: Rect, label: string, o: ButtonOpts = {}): boolean {
    const ctx = this.ctx, p = this.view.pointer;
    this.rects.push(r);
    const hover = !o.disabled && this.hover(r);
    const down = hover && p.down && inRect(r, this.startX, this.startY);
    const col = o.color ?? C.edgeLit;
    const y = r.y + (down ? 1 : 0);
    ctx.fillStyle = C.ink;
    ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 3);
    // body: a lit top edge and a darker lip at the bottom, like a physical key
    ctx.fillStyle = o.disabled ? "#15121f" : o.selected ? col : o.quiet ? C.panel : hover ? C.panel2 : "#18152b";
    ctx.fillRect(r.x, y, r.w, r.h);
    if (!down && !o.disabled) {
      ctx.fillStyle = o.selected ? shade(col, -0.35) : C.ink;
      ctx.fillRect(r.x, y + r.h, r.w, 1);
    }
    ctx.fillStyle = o.disabled ? "#221e33" : o.selected ? shade(col, 0.35) : hover ? col : C.edge;
    ctx.fillRect(r.x, y, r.w, 1);
    ctx.fillRect(r.x, y, 1, r.h);
    if (!o.selected && !o.disabled && !o.quiet) {
      ctx.fillStyle = col;
      ctx.fillRect(r.x, y + r.h - 1, r.w, 1);
    }
    const tc = o.disabled ? C.faint : o.selected ? C.ink : (o.textColor ?? C.text);
    const font = o.font ?? "big", s = o.scale ?? 1;
    const th = (font === "big" ? 7 : 5) * s;
    let tx = r.x + r.w / 2;
    if (o.icon) {
      const total = 9 + 4 + measure(label, font, s);
      const ix = Math.round(r.x + r.w / 2 - total / 2);
      drawIcon(ctx, o.icon, ix, Math.round(y + (r.h - 9) / 2) - (o.sub ? 3 : 0), o.disabled ? C.faint : o.selected ? C.ink : col);
      tx = ix + 13 + measure(label, font, s) / 2;
    }
    drawText(ctx, label, tx, Math.round(y + (r.h - th) / 2) - (o.sub ? 3 : 0), tc, { font, scale: s, align: "center" });
    if (o.sub) drawText(ctx, o.sub, r.x + r.w / 2, y + r.h - 8, o.selected ? C.ink : C.dim, { font: "mini", align: "center" });
    if (o.hotkey && !o.disabled) drawText(ctx, o.hotkey, r.x + r.w - 4, y + 3, o.selected ? C.ink : C.faint, { font: "mini", align: "right" });
    if (hover) this.hot = true;
    const hit = !o.disabled && this.clicked(r);
    if (hit) sfx.click();
    return hit;
  }
}

/** Lighten (k > 0) or darken (k < 0) a #rrggbb colour. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
