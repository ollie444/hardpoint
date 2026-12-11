// Plan telegraphs in the spirit of Into the Breach: what each action will do, drawn on the board in the pilot's
// colour, numbered by slot. Used for your own plan while planning, and for everyone's at the reveal.

import { type Action, type Hex, type Exists, plannedEnd, strikeTiles, step, key } from "../engine";
import type { Scene } from "./scene";
import { mechSprite } from "./scene";
import { MECH_OX, MECH_OY } from "./gfx/sprites";
import { drawText } from "./gfx/font";

export interface PlanView {
  from: Hex;
  actions: (Action | null)[];
  color: string;
  colorIndex: number;
  flip: boolean;
  exists: Exists;
  /** Only draw this slot (0 or 1), or all when undefined. */
  only?: number;
  dim?: boolean;
}

function origins(p: PlanView): Hex[] {
  const out: Hex[] = [];
  let at = p.from;
  for (const a of p.actions) {
    out.push(at);
    if (a) at = plannedEnd(at, a, p.exists);
  }
  return out;
}

/** Tile fills and rings for swipe arcs and missile targets. */
export function markPlan(scene: Scene, p: PlanView): void {
  const o = origins(p);
  p.actions.forEach((a, i) => {
    if (!a || (p.only !== undefined && p.only !== i)) return;
    if (a.kind === "swipe" || a.kind === "missile")
      for (const t of strikeTiles(o[i], a)) {
        const k = key(t);
        const prev = scene.marks.get(k);
        scene.marks.set(k, { ...prev, fill: p.color, fillAlpha: p.dim ? 0.22 : 0.42, ring: p.color, ringAlpha: p.dim ? 0.5 : 1 });
      }
  });
}

/** Arrows, ghosts, reticles and slot badges, drawn over the scene. */
export function drawPlan(ctx: CanvasRenderingContext2D, scene: Scene, p: PlanView): void {
  const o = origins(p);
  const t = scene.time;
  const alpha = p.dim ? 0.55 : 1;
  p.actions.forEach((a, i) => {
    if (!a || (p.only !== undefined && p.only !== i)) return;
    const from = scene.feet(o[i]);
    ctx.globalAlpha = alpha;
    if (a.kind === "dash") {
      const end = plannedEnd(o[i], a, p.exists);
      // ghost of the mech where it will land
      const ghost = mechSprite(p.colorIndex, "dash");
      const e = scene.feet(end);
      ctx.globalAlpha = 0.35 * alpha;
      const img = p.flip ? ghost.f : ghost.n;
      ctx.drawImage(img, Math.round(e.x - (p.flip ? ghost.buf.w - MECH_OX : MECH_OX)), Math.round(e.y - MECH_OY));
      ctx.globalAlpha = alpha;
      // chevrons marching along the path
      let at = o[i];
      for (let s = 0; s < a.dist; s++) {
        const nx = step(at, a.dir);
        if (!p.exists(nx)) break;
        const A = scene.feet(at), B = scene.feet(nx);
        dottedLine(ctx, A.x, A.y - 4, B.x, B.y - 4, p.color, t);
        at = nx;
      }
      arrowHead(ctx, scene.feet(at).x, scene.feet(at).y - 4, from.x, from.y - 4, p.color);
      badge(ctx, e.x + 8, e.y - 20, i, p.color);
    } else if (a.kind === "swipe") {
      const c = scene.feet(step(o[i], a.dir));
      // a curved slash mark over the arc
      const ang = Math.atan2(c.y - from.y, c.x - from.x);
      ctx.fillStyle = p.color;
      for (let k = -10; k <= 10; k++) {
        const aa = ang + (k / 10) * 1.1;
        const r = 18;
        const x = Math.round(from.x + Math.cos(aa) * r), y = Math.round(from.y - 6 + Math.sin(aa) * r * 0.65);
        ctx.fillRect(x, y, 2, 1);
        if (Math.abs(k) < 8) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(x, y - 1, 1, 1);
          ctx.fillStyle = p.color;
        }
      }
      badge(ctx, c.x, c.y - 14, i, p.color);
    } else if (a.kind === "missile") {
      const c = scene.feet(a.target);
      // lob arc from the shoulder pod
      const sx = from.x + (p.flip ? 6 : -6), sy = from.y - 24;
      ctx.fillStyle = p.color;
      for (let s = 0; s <= 20; s++) {
        if ((s + Math.floor(t * 12)) % 3 === 0) continue;
        const k = s / 20;
        const x = sx + (c.x - sx) * k, y = sy + (c.y - 2 - sy) * k - Math.sin(k * Math.PI) * 26;
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
      reticle(ctx, c.x, c.y - 2, p.color, t);
      badge(ctx, c.x + 9, c.y - 14, i, p.color);
    } else if (a.kind === "brace") {
      const m = scene.feet(o[i]);
      shieldIcon(ctx, m.x + (p.flip ? -14 : 10), m.y - 30, p.color);
      badge(ctx, m.x + (p.flip ? -6 : 18), m.y - 34, i, p.color);
    }
    ctx.globalAlpha = 1;
  });
}

function dottedLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, t: number): void {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0)));
  const phase = Math.floor(t * 20);
  for (let s = 0; s <= n; s++) {
    const on = (s + phase) % 4 < 2;
    const x = Math.round(x0 + ((x1 - x0) * s) / n), y = Math.round(y0 + ((y1 - y0) * s) / n);
    ctx.fillStyle = on ? "#ffffff" : color;
    ctx.fillRect(x, y, 2, 2);
  }
}

function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, fx: number, fy: number, color: string): void {
  const a = Math.atan2(y - fy, x - fx);
  ctx.fillStyle = color;
  for (let k = 0; k < 6; k++)
    for (const side of [-1, 1]) {
      const aa = a + Math.PI + side * 0.55;
      ctx.fillRect(Math.round(x + Math.cos(aa) * k), Math.round(y + Math.sin(aa) * k), 2, 2);
    }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(Math.round(x), Math.round(y), 2, 2);
}

function reticle(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, t: number): void {
  const r = 9 + Math.round(Math.sin(t * 8) * 1.5);
  ctx.fillStyle = color;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const cx = Math.round(x + sx * r), cy = Math.round(y + sy * r * 0.6);
    ctx.fillRect(cx - (sx > 0 ? 3 : 0), cy, 4, 1);
    ctx.fillRect(cx, cy - (sy > 0 ? 2 : 0), 1, 3);
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(Math.round(x) - 1, Math.round(y), 3, 1);
  ctx.fillRect(Math.round(x), Math.round(y) - 1, 1, 3);
}

function shieldIcon(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  const rows = [".###.", "#####", "#####", "#####", ".###.", "..#.."];
  rows.forEach((r, j) =>
    [...r].forEach((c, i) => {
      if (c !== "#") return;
      ctx.fillStyle = i === 1 && j < 4 ? "#ffffff" : color;
      ctx.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1);
    }),
  );
}

export function badge(ctx: CanvasRenderingContext2D, x: number, y: number, slot: number, color: string): void {
  x = Math.round(x);
  y = Math.round(y);
  ctx.fillStyle = "#07060d";
  ctx.fillRect(x - 1, y - 1, 7, 9);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 5, 7);
  drawText(ctx, String(slot + 1), x + 1, y + 1, "#07060d", { font: "mini" });
}
