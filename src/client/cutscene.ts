// The story's scenes, visual-novel style: portraits either side, a name plate and a text box that types itself out.
// A click (or Space, Enter, the right arrow) finishes the line, the next one moves on; SKIP (or Esc) ends the scene.
// It plays over anything, menus or a fight, and owns the pointer and keys while it's up. Lines can point at
// something on screen (the draw pile, a hub card): the dim lifts there and an arrow bobs over it.
//
// There is no character art yet: each speaker is a coloured silhouette with a little prop (see silhouette()).

import { C, shade } from "./ui";
import type { UI } from "./ui";
import type { Rect, View } from "./view";
import { drawText, measure, wrap } from "./gfx/font";
import { sfx } from "./audio";
import { CHARACTERS, SCENES, type Line, type Scene, type Speaker } from "../story/script";

export interface CutsceneHost {
  view: View;
  ui: UI;
  /** The screen rect a line points at (by name), or null when it isn't showing. */
  pointAt(name: string): Rect | null;
}

type Held = { pointer: View["pointer"]; keys: string[] };

interface Playing {
  id: string;
  scene: Scene;
  vars: Record<string, string>;
  done?: () => void;
  line: number;
  /** Characters typed out of the current line. */
  shown: number;
  /** Seconds since the line came up. */
  t: number;
  /** Seconds since the scene started. */
  age: number;
}

const CPS = 70; // characters a second
const NARRATOR = "#b8b0d8";

/** Fill in a line's {words}, in capitals (the pixel fonts have no lower case). */
export function fillIn(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "").toUpperCase();
}

export class Cutscene {
  private queue: { id: string; vars: Record<string, string>; done?: () => void }[] = [];
  private cur: Playing | null = null;
  /** The pointer has been up since the scene started: a click that began before it doesn't count. */
  private armed = false;

  constructor(private h: CutsceneHost) {}

  get active(): boolean {
    return !!this.cur || this.queue.length > 0;
  }

  /** The scene playing (or next), for the dev console. */
  get playing(): string | null {
    return this.cur?.id ?? this.queue[0]?.id ?? null;
  }

  /** Queue a scene; `done` runs when it ends (played or skipped). Unknown ids are ignored. */
  play(id: string, vars: Record<string, string>, done?: () => void): void {
    if (!SCENES[id]) {
      done?.();
      return;
    }
    this.queue.push({ id, vars, done });
  }

  /** Drop everything (leaving the screen it belonged to). Nothing's `done` runs. */
  clear(): void {
    this.queue = [];
    this.cur = null;
  }

  private next(): void {
    const q = this.queue.shift();
    this.cur = q ? { ...q, scene: SCENES[q.id], line: 0, shown: 0, t: 0, age: 0 } : null;
    this.armed = false;
  }

  private end(): void {
    const done = this.cur?.done;
    this.cur = null;
    done?.();
    this.next();
  }

  private advance(): void {
    const p = this.cur!;
    const text = this.text(p.scene.lines[p.line]);
    if (p.shown < text.length) {
      p.shown = text.length;
      return;
    }
    if (p.line + 1 >= p.scene.lines.length) {
      sfx.click();
      return this.end();
    }
    p.line++;
    p.shown = 0;
    p.t = 0;
    sfx.select();
  }

  private text(l: Line): string {
    return fillIn(l[1], this.cur!.vars);
  }

  /** Run and draw the scene, over everything; `held` is this frame's input, taken from the screens underneath. */
  draw(held: Held, dt: number): void {
    if (!this.cur) this.next();
    const p = this.cur;
    if (!p) return;
    const v = this.h.view, ui = this.h.ui;
    Object.assign(v.pointer, held.pointer);
    v.keys.push(...held.keys);
    ui.begin();
    ui.muted = false;
    p.age += dt;
    p.t += dt;
    const line = p.scene.lines[p.line];
    const text = this.text(line);
    p.shown = Math.min(text.length, p.shown + dt * CPS);
    const { W, H } = v.layout, ctx = v.ctx, ptr = v.pointer;
    const portrait = v.layout.portrait;
    const fade = Math.min(1, p.age / 0.2);

    // the dim, with a window over whatever the line points at
    const target = line[2]?.point ? this.h.pointAt(line[2].point) : null;
    ctx.globalAlpha = 0.72 * fade;
    ctx.fillStyle = C.ink;
    if (target) {
      const t = { x: target.x - 3, y: target.y - 3, w: target.w + 6, h: target.h + 6 };
      ctx.fillRect(0, 0, W, t.y);
      ctx.fillRect(0, t.y + t.h, W, H - t.y - t.h);
      ctx.fillRect(0, t.y, t.x, t.h);
      ctx.fillRect(t.x + t.w, t.y, W - t.x - t.w, t.h);
    } else ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    if (target) drawPointer(ctx, target, p.age);

    // the text box: along the bottom, or the top when the line points at something down there
    const bw = Math.min(W - 16, 470), bh = portrait ? 62 : 52;
    const low = !target || target.y + target.h / 2 < H * 0.55;
    const pw = portrait ? 58 : 74, ph = portrait ? 74 : 94;
    const box: Rect = { x: Math.round(W / 2 - bw / 2), y: low ? H - bh - 8 : 22, w: bw, h: bh };

    // who's on stage: you on the left if you speak in this scene, the latest other speaker on the right
    const lines = p.scene.lines;
    const speaks = (who: Speaker) => lines.some((l) => l[0] === who);
    const right = (() => {
      for (let i = p.line; i >= 0; i--) if (lines[i][0] !== "you" && lines[i][0] !== "narrator") return lines[i][0];
      return lines.find((l) => l[0] !== "you" && l[0] !== "narrator")?.[0] ?? null;
    })();
    const talking = p.shown < text.length;
    const stand = (who: Speaker, side: "left" | "right") => {
      const lit = line[0] === who;
      const x = side === "left" ? box.x + 6 : box.x + box.w - pw - 6;
      const y = low ? box.y - ph - (lit ? 2 : 0) : box.y + box.h + (lit ? 2 : 0);
      silhouette(ctx, { x, y, w: pw, h: ph }, who, p.age, lit, lit && talking);
    };
    if (speaks("you")) stand("you", "left");
    if (right) stand(right, "right");

    // the place, while the scene's first line is up
    if (p.scene.place && p.line === 0) drawText(ctx, fillIn(p.scene.place, p.vars), 8, low ? 22 : H - 12, C.dim, { font: "mini" });

    ui.panel(box, line[0] === "narrator" ? undefined : CHARACTERS[line[0]].color, "#0f0d1c");
    const who = CHARACTERS[line[0]];
    if (line[0] !== "narrator") {
      const name = fillIn(who.name, p.vars);
      const nw = measure(name) + 12;
      const left = who.side === "left";
      const plate: Rect = { x: left ? box.x + 8 : box.x + box.w - nw - 8, y: low ? box.y - 11 : box.y + box.h - 1, w: nw, h: 11 };
      // keep the plate clear of the portrait above it
      if (low) plate.x = left ? box.x + pw + 12 : box.x + box.w - pw - 12 - nw;
      ctx.fillStyle = C.ink;
      ctx.fillRect(plate.x - 1, plate.y - 1, plate.w + 2, plate.h + 2);
      ctx.fillStyle = who.color;
      ctx.fillRect(plate.x, plate.y, plate.w, plate.h);
      drawText(ctx, name, plate.x + 6, plate.y + 2, C.ink);
    }
    const tw = box.w - 20;
    const rows = wrap(text, tw, "big");
    let left = Math.floor(p.shown);
    let y = box.y + 8;
    for (const r of rows) {
      if (left <= 0) break;
      drawText(ctx, r.slice(0, left), box.x + 10, y, line[0] === "narrator" ? NARRATOR : "#ffffff");
      left -= r.length + 1;
      y += 10;
    }

    // SKIP, and the blinking arrow once the line is out
    const skip: Rect = { x: box.x + box.w - 42, y: box.y + box.h - 12, w: 38, h: 10 };
    const overSkip = ptr.inside && ptr.x >= skip.x && ptr.x < skip.x + skip.w && ptr.y >= skip.y && ptr.y < skip.y + skip.h;
    drawText(ctx, "SKIP >>", skip.x + skip.w - 2, skip.y + 3, overSkip ? C.gold : C.faint, { font: "mini", align: "right" });
    if (!talking && Math.floor(p.t * 3) % 2 === 0) {
      ctx.fillStyle = C.gold;
      const ax = skip.x - 10, ay = skip.y + 3;
      ctx.fillRect(ax, ay, 5, 1);
      ctx.fillRect(ax + 1, ay + 1, 3, 1);
      ctx.fillRect(ax + 2, ay + 2, 1, 1);
    }
    if (overSkip) ui.hot = true;

    // input: a click that started before the scene doesn't count
    if (!ptr.down) this.armed = true;
    const click = this.armed && ptr.released && p.age > 0.15;
    if (click && overSkip) {
      sfx.click();
      this.end();
    } else if (click || (p.age > 0.15 && held.keys.some((k) => k === " " || k === "Enter" || k === "ArrowRight" || k === "z" || k === "Z"))) this.advance();
    else if (held.keys.includes("Escape")) this.end();
    // nothing under the scene sees this frame's input
    v.keys.length = 0;
    ptr.pressed = ptr.released = false;
    ui.hot = ui.hot || ptr.inside;
  }
}

// ------------------------------------------------------------------------------------------------ drawing

/** A filled pixel disc. */
function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  for (let dy = -r; dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(Math.round(cx - w), Math.round(cy + dy), w * 2 + 1, 1);
  }
}

/**
 * A placeholder portrait: a bust in the speaker's colour with a prop that says who it is (your visor, the mechanic's
 * goggles, the announcer's headset, each champion's crown or halo). `lit`: speaking; `talking`: the line is typing.
 */
export function silhouette(ctx: CanvasRenderingContext2D, r: Rect, who: Speaker, t: number, lit: boolean, talking = false): void {
  const ch = CHARACTERS[who];
  const col = ch.color;
  ctx.fillStyle = C.ink;
  ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
  ctx.fillStyle = shade(col, -0.86);
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = shade(col, -0.8);
  for (let y = r.y; y < r.y + r.h; y += 3) ctx.fillRect(r.x, y, r.w, 1);
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  const cx = r.x + Math.round(r.w / 2), hr = Math.round(r.w * 0.2), hy = r.y + Math.round(r.h * 0.4);
  const body = shade(col, -0.42), dark = shade(col, -0.62), light = shade(col, 0.3);
  // shoulders and neck
  ctx.fillStyle = body;
  const sy = r.y + Math.round(r.h * 0.7);
  for (let y = sy; y < r.y + r.h; y++) {
    const k = Math.min(1, (y - sy) / 8);
    const w = Math.round(r.w * (0.5 + 0.35 * k));
    ctx.fillRect(cx - Math.round(w / 2), y, w, 1);
  }
  ctx.fillRect(cx - Math.round(hr * 0.5), hy + hr - 2, Math.round(hr), sy - (hy + hr) + 3);
  disc(ctx, cx, hy, hr);
  // a rim of light on the left of the head and shoulders
  ctx.fillStyle = light;
  ctx.fillRect(cx - hr, hy - 2, 1, 5);
  ctx.fillRect(cx - Math.round(r.w * 0.25), sy + 2, 1, 6);
  // the eyes (they blink now and then) and a mouth that moves while the line types
  const blink = (t * 0.7 + r.x * 0.013) % 3 < 0.08;
  const eye = who === "boss:nullcrown" ? "#c58bff" : lit ? "#ffffff" : shade(col, 0.1);
  if (who === "you") {
    // a pilot's visor
    ctx.fillStyle = "#9fd8ff";
    ctx.fillRect(cx - hr + 2, hy - 3, hr * 2 - 3, 3);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(cx - hr + 3, hy - 3, 3, 1);
  } else if (!blink) {
    ctx.fillStyle = eye;
    ctx.fillRect(cx - Math.round(hr * 0.5) - 1, hy - 1, 2, 1);
    ctx.fillRect(cx + Math.round(hr * 0.5) - 1, hy - 1, 2, 1);
  }
  if (who === "boss:nullcrown") {
    // a void where the face should be
    ctx.fillStyle = "#05030a";
    disc(ctx, cx, hy + 1, Math.round(hr * 0.6));
    ctx.fillStyle = eye;
    ctx.fillRect(cx - 3, hy, 2, 1);
    ctx.fillRect(cx + 2, hy, 2, 1);
  }
  if (talking && Math.floor(t * 10) % 2 === 0 && who !== "boss:nullcrown") {
    ctx.fillStyle = dark;
    ctx.fillRect(cx - 2, hy + Math.round(hr * 0.55), 4, 2);
  }
  // the props
  ctx.fillStyle = light;
  const top = hy - hr;
  if (who === "mechanic") {
    // goggles pushed up on the forehead, and a cap brim
    ctx.fillStyle = "#3a3346";
    ctx.fillRect(cx - hr, top + 3, hr * 2 + 1, 2);
    ctx.fillStyle = "#9fd8ff";
    disc(ctx, cx - Math.round(hr * 0.45), top + 3, 2);
    disc(ctx, cx + Math.round(hr * 0.45), top + 3, 2);
    ctx.fillStyle = dark;
    ctx.fillRect(cx - hr - 1, top - 1, hr * 2 + 3, 2);
    ctx.fillRect(cx + hr - 2, top + 1, 6, 1);
  } else if (who === "announcer") {
    // a headset and its mic
    ctx.fillStyle = "#e8e4f4";
    ctx.fillRect(cx - hr - 1, hy - 3, 2, 6);
    ctx.fillRect(cx - hr, hy + 3, 1, 3);
    ctx.fillRect(cx - hr, hy + 5, Math.round(hr * 0.8), 1);
    ctx.fillStyle = C.live;
    ctx.fillRect(cx - Math.round(hr * 0.2), hy + 4, 2, 2);
  } else if (who === "boss:gravelking") {
    // a crown of bent rebar
    ctx.fillStyle = "#8a5a3a";
    ctx.fillRect(cx - hr, top + 1, hr * 2 + 1, 3);
    for (let i = -2; i <= 2; i++) ctx.fillRect(cx + i * Math.round(hr * 0.45), top - 4 - (i % 2 === 0 ? 2 : 0), 2, 6 + (i % 2 === 0 ? 2 : 0));
    ctx.fillStyle = "#ffb070";
    ctx.fillRect(cx - 1, top - 6, 2, 1);
  } else if (who === "boss:metronome") {
    // a crescent crest, swinging like a pendulum
    const sw = Math.round(Math.sin(t * 3) * 2);
    ctx.fillStyle = "#ffd23d";
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(cx - 7 + i + sw, top - 5 + Math.abs(i - 3), 2, 1);
      ctx.fillRect(cx + 6 - i + sw, top - 5 + Math.abs(i - 3), 2, 1);
    }
    ctx.fillRect(cx - 1, top - 3, 2, 4);
  } else if (who === "boss:saintrivet") {
    // a halo
    ctx.fillStyle = "#ffe9a0";
    const y = top - 5 + Math.round(Math.sin(t * 2));
    ctx.fillRect(cx - hr + 1, y, hr * 2 - 1, 1);
    ctx.fillRect(cx - hr, y + 1, 1, 1);
    ctx.fillRect(cx + hr, y + 1, 1, 1);
    ctx.fillRect(cx - hr + 1, y + 2, hr * 2 - 1, 1);
  } else if (who === "boss:nullcrown") {
    // a crown that floats over nothing
    ctx.fillStyle = "#9a4dff";
    const y = top - 8 + Math.round(Math.sin(t * 1.5) * 1.5);
    ctx.fillRect(cx - hr + 1, y + 3, hr * 2 - 1, 2);
    for (let i = -1; i <= 1; i++) ctx.fillRect(cx + i * Math.round(hr * 0.7) - 1, y, 2, 3);
  }
  ctx.restore();
  if (!lit) {
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = C.ink;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = lit ? col : shade(col, -0.5);
  ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1);
}

/** Point at something: a pulsing frame round it and an arrow bobbing over it (under it, at the top of the screen). */
export function drawPointer(ctx: CanvasRenderingContext2D, r: Rect, t: number, color = C.gold): void {
  const on = Math.floor(t * 4) % 2 === 0;
  ctx.strokeStyle = on ? color : "#ffffff";
  ctx.lineWidth = 1;
  ctx.strokeRect(Math.round(r.x) - 1.5, Math.round(r.y) - 1.5, Math.round(r.w) + 3, Math.round(r.h) + 3);
  const bob = Math.round(Math.abs(Math.sin(t * 5)) * 3);
  const ax = Math.round(r.x + r.w / 2);
  const up = r.y < 30;
  const ay = up ? Math.round(r.y + r.h) + 4 + bob : Math.round(r.y) - 5 - bob;
  ctx.fillStyle = C.ink;
  for (let i = 0; i < 5; i++) ctx.fillRect(ax - 5 + i, up ? ay + i - 1 : ay - i - 1, (5 - i) * 2 + 1, 3);
  ctx.fillStyle = color;
  for (let i = 0; i < 4; i++) ctx.fillRect(ax - 4 + i, up ? ay + i : ay - i, (4 - i) * 2 + 1, 1);
  ctx.fillRect(ax - 1, up ? ay + 4 : ay - 8, 3, 4);
}

/**
 * The coach: a small box with the mechanic's face and what to do next, while you play. Not modal. `spots` gives
 * the top-left corners it may stand at, given its size; it takes the first that keeps clear of what the arrow
 * points at (`at`, with room for the arrow) and everything in `avoid`, else the first.
 */
export function drawCoach(
  ctx: CanvasRenderingContext2D,
  ui: UI,
  W: number,
  text: string,
  t: number,
  spots: (w: number, h: number) => [number, number][],
  at: Rect | null,
  avoid: (Rect | null | undefined)[] = [],
): Rect {
  const w = Math.min(W - 12, 320);
  const rows = wrap(text, w - 40, "mini");
  const h = Math.max(26, rows.length * 7 + 12);
  const all = spots(w, h).map(([x, y]) => ({ x: Math.round(x), y: Math.round(y), w, h }));
  const keep = avoid.filter((a): a is Rect => !!a).map((a) => ({ x: a.x - 2, y: a.y - 2, w: a.w + 4, h: a.h + 4 }));
  if (at) keep.push({ x: at.x - 6, y: at.y - 16, w: at.w + 12, h: at.h + 32 });
  const hits = (r: Rect, a: Rect) => r.x < a.x + a.w && a.x < r.x + r.w && r.y < a.y + a.h && a.y < r.y + r.h;
  const r = all.find((s) => !keep.some((a) => hits(s, a))) ?? all[0];
  ui.panel(r, CHARACTERS.mechanic.color, "#0f0d1c");
  silhouette(ctx, { x: r.x + 4, y: r.y + 3, w: 20, h: r.h - 6 }, "mechanic", t, true, false);
  drawText(ctx, fillIn(CHARACTERS.mechanic.name, {}), r.x + 30, r.y + 4, CHARACTERS.mechanic.color, { font: "mini" });
  rows.forEach((l, i) => drawText(ctx, l, r.x + 30, r.y + 11 + i * 7, "#ffffff", { font: "mini" }));
  return r;
}
