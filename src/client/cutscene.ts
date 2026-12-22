// The story's scenes, visual-novel style: portraits either side, a name plate and a text box that types itself out.
// A click (or Space, Enter, the right arrow) finishes the line, the next one moves on; SKIP (or Esc) ends the scene.
// A choice line lists the player's options in the box (click one, or press its number); the answer plays next.
// *Words in stars* are drawn in the speaker's colour, for emphasis. A cue line ("cue: power on") shows no box: a
// beat, the cue (a sound; the host stages the rest from cueAge()), another beat, and the scene goes on.
// It plays over anything, menus or a fight, and owns the pointer and keys while it's up. Lines can point at
// something on screen (the draw pile, a hub card): the dim lifts there and an arrow bobs over it.
//
// Speakers with art (story/script.ts) stand either side of the box at full resolution, on the art layer
// (portraits.ts), rising from behind it; the rest are coloured placeholder silhouettes with a prop (silhouette()).

import { C, shade } from "./ui";
import type { UI } from "./ui";
import type { Rect, View } from "./view";
import { drawText, measure, wrap } from "./gfx/font";
import { sfx } from "./audio";
import { CHARACTERS, SCENES, portraitOf, type Line, type Scene, type Speaker } from "../story/script";
import { type ArtLayer, artSize, faceOf, standRect } from "./portraits";

export interface CutsceneHost {
  view: View;
  ui: UI;
  /** The full-resolution layer the portraits and the text box go on. */
  layer: ArtLayer;
  /** The screen rect a line points at (by name), or null when it isn't showing. */
  pointAt(name: string): Rect | null;
  /** What the text box shouldn't sit on while no line points at anything (a tutorial's next button, a phone's hand). */
  keepClear?(): Rect | null;
  /** The scene's backdrop is up behind the game's canvas (so clearing that canvas shows it). */
  backdropShowing(): boolean;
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
  /** Cues fired, by name: the scene's age when they did. */
  cues: Record<string, number>;
  /** Seconds the cue line that's up has been running (it waits for the backdrop to show first). */
  cueT: number;
  /** The last press of the pointer started on the choice that's up, once it could be picked. */
  chose: boolean;
}

/** A cue line: the beat before the cue, and from it to the next line, by cue. */
const CUE_TIME: Record<string, [before: number, after: number]> = { wait: [1.5, 0] };
const CUE_DEFAULT: [number, number] = [1.2, 2.2];
/** What each cue sounds like (script.ts lists the cues). */
const CUE_SOUND: Record<string, () => void> = { clunk: () => sfx.clunkOn(), sputter: () => sfx.sputter(), "power on": () => sfx.powerOn() };

const CPS = 130; // characters a second
/** Seconds a choice must be up before it can be picked, so clicking through the talk never answers it by accident. */
const CHOICE_GUARD = 0.4;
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
  /** Who stands on each side, and for how long (they rise into place). */
  private sides: Record<"left" | "right", { key: string; t: number } | null> = { left: null, right: null };

  constructor(private h: CutsceneHost) {}

  get active(): boolean {
    return !!this.cur || this.queue.length > 0;
  }

  /** The backdrop the scene playing wants behind it ("workshop"), if any, and how it's staged ("alone"). */
  get backdrop(): string | null {
    return this.cur?.scene.backdrop ?? null;
  }
  get staging(): string[] {
    return this.cur?.scene.staging ?? [];
  }

  /** Seconds since the scene playing fired a cue ("power on"), or -1 if it hasn't. */
  cueAge(name: string): number {
    const at = this.cur?.cues[name];
    return at === undefined ? -1 : this.cur!.age - at;
  }

  private fire(name: string): void {
    const p = this.cur!;
    if (p.cues[name] !== undefined) return;
    p.cues[name] = p.age;
    CUE_SOUND[name]?.();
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
    this.cur = q ? { ...q, scene: SCENES[q.id], line: 0, shown: 0, t: 0, age: 0, cues: {}, cueT: 0, chose: false } : null;
    this.armed = false;
    this.sides = { left: null, right: null };
  }

  private end(): void {
    const done = this.cur?.done;
    this.cur = null;
    done?.();
    this.next();
  }

  private advance(): void {
    const p = this.cur!;
    if (p.scene.lines[p.line][2]?.choice) return;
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
    p.chose = false;
    sfx.select();
  }

  /** Pick option i of the choice that's up: its lines play next (in this playing's own copy of the scene). */
  private pick(i: number): void {
    const p = this.cur!;
    const opt = p.scene.lines[p.line][2]?.choice?.[i];
    if (!opt) return;
    const lines = [...p.scene.lines];
    lines.splice(p.line + 1, 0, ...opt.lines);
    p.scene = { ...p.scene, lines };
    sfx.select();
    if (p.line + 1 >= lines.length) return this.end();
    p.line++;
    p.shown = 0;
    p.t = 0;
    p.chose = false;
  }

  /** The blinking arrow that says a click moves on, with an optional word before it, ending at x. */
  private prompt(px: CanvasRenderingContext2D, x: number, y: number, word: string, t: number): void {
    if (word) drawText(px, this.h.view.touch ? "TAP" : word, x - 9, y, C.dim, { font: "mini", align: "right", outline: C.ink });
    if (Math.floor(t * 3) % 2) return;
    px.fillStyle = C.gold;
    px.fillRect(x - 6, y, 5, 1);
    px.fillRect(x - 5, y + 1, 3, 1);
    px.fillRect(x - 4, y + 2, 1, 1);
  }

  /** A line's text as shown: filled in, capitals, without the stars that mark emphasis. */
  private text(l: Line): string {
    return fillIn(l[1], this.cur!.vars).replace(/\*/g, "");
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
    // a backdrop (the workshop) replaces the screen underneath: clear through to it, then a light dim
    const backdrop = !!p.scene.backdrop && !target && this.h.backdropShowing();
    if (backdrop) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }
    ctx.globalAlpha = (backdrop ? (line[2]?.cue ? 0.12 : 0.3) : 0.72) * fade;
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

    // a line's own cue goes off as it comes up
    if (line[2]?.fire) this.fire(line[2].fire);
    // a cue: no box, no one on stage; a beat, the cue, a beat, on (a click hurries it)
    const cue = line[2]?.cue;
    if (cue) {
      if (!p.scene.backdrop || this.h.backdropShowing() || p.t > 5) p.cueT += dt;
      this.sides = { left: null, right: null };
      const px = this.h.layer.pixels();
      if (p.scene.place && p.scene.lines.slice(0, p.line).every((l) => l[2]?.cue)) drawText(px, fillIn(p.scene.place, p.vars), W / 2, H - 78, C.dim, { font: "mini", align: "center", outline: C.ink });
      // say at once that a click moves it on
      if (p.age > 0.4) this.prompt(px, W - 12, H - 14, "CLICK", p.age);
      this.h.layer.flush();
      if (!ptr.down) this.armed = true;
      const hurry = (this.armed && ptr.released && p.age > 0.15) || held.keys.some((k) => k === " " || k === "Enter" || k === "ArrowRight");
      const [before, after] = CUE_TIME[cue] ?? CUE_DEFAULT;
      if (p.cueT >= before || hurry) this.fire(cue);
      if (held.keys.includes("Escape")) this.end();
      else if (p.cueT >= before + after || hurry) {
        if (p.line + 1 >= p.scene.lines.length) this.end();
        else {
          p.line++;
          p.shown = p.t = 0;
        }
      }
      v.keys.length = 0;
      ptr.pressed = ptr.released = false;
      ui.hot = ui.hot || ptr.inside;
      return;
    }

    // the text box: along the bottom, or just above what the line points at when that's down there (unless it's
    // too big to clear: then over it)
    const bw = Math.min(W - 16, 470), tw = bw - 20;
    // a choice: each option's rows, numbered
    const options = (line[2]?.choice ?? []).map((o, i) => wrap(`${i + 1}  ${fillIn(o.text, p.vars)}`, tw, "big"));
    const optRows = options.reduce((n, o) => n + o.length, 0);
    const bh = Math.max(portrait ? 62 : 52, optRows ? 16 + optRows * 11 + 8 : 0);
    let by = H - bh - 8;
    if (target && target.y + target.h / 2 >= H * 0.55 && target.y - 18 - bh >= H * 0.3) by = target.y - 18 - bh;
    // nor over the thing it's about to ask for: above it, or up top if there's no room
    const clear = target ? null : (this.h.keepClear?.() ?? null);
    if (clear && clear.y < by + bh && clear.y + clear.h > by - 4) by = clear.y - 6 - bh >= H * 0.3 ? clear.y - 6 - bh : Math.round(H * 0.3);
    const box: Rect = { x: Math.round(W / 2 - bw / 2), y: Math.round(by), w: bw, h: bh };

    // who's on stage: you on the left if you speak in this scene, the latest other speaker on the right
    const lines = p.scene.lines;
    const right = (() => {
      const onStage = (l: Line) => l[0] !== "you" && !CHARACTERS[l[0]].offstage;
      for (let i = p.line; i >= 0; i--) if (onStage(lines[i])) return lines[i];
      return null;
    })();
    // (each comes on stage with their first line: a scene that opens on the narrator, or sound, has nobody yet)
    const left = [...lines.slice(0, p.line + 1)].reverse().find((l) => l[0] === "you") ?? null;
    const talking = p.shown < text.length;
    const layer = this.h.layer;
    const px = layer.pixels();
    // the portraits share one scale (smaller on narrow screens, and when the box sits higher), lined up by the eyes
    const k = Math.min(H / 1400, W / 1900, (box.y - 6) / 820);
    const eyeY = box.y - 470 * k;
    const stand = (l: Line, side: "left" | "right") => {
      const who = l[0];
      const lit = line[0] === who;
      const key = `${side}:${who}`;
      // a new face rises into place
      const was = this.sides[side];
      if (was?.key === key) was.t += dt;
      else this.sides[side] = { key, t: 0 };
      const e = 1 - Math.pow(1 - Math.min(1, this.sides[side]!.t / 0.3), 3);
      const art = portraitOf(who, l[2]?.mood);
      if (art) {
        const s = {
          x: side === "left" ? box.x + 280 * k : box.x + box.w - 280 * k,
          y: eyeY + (1 - e) * 240 * k + (lit ? 0 : 3) - (lit && p.t < 0.18 ? Math.sin((p.t / 0.18) * Math.PI) * 2 : 0),
          k,
          look: (side === "left" ? "right" : "left") as "left" | "right",
          lit,
          alpha: e,
        };
        // fade out of the way of what the line points at
        const size = artSize(art);
        if (size && target) {
          const r = standRect(art, size, s);
          const hit = r.x < target.x + target.w && target.x < r.x + r.w && r.y < target.y + target.h && target.y < Math.min(r.y + r.h, box.y);
          if (hit) s.alpha *= 0.3;
        }
        if (layer.stand(art, s, { x: 0, y: 0, w: W, h: box.y + box.h - 2 })) return;
      }
      // no art (yet): the placeholder
      const pw = portrait ? 58 : 74, ph = portrait ? 74 : 94;
      const x = side === "left" ? box.x + 6 : box.x + box.w - pw - 6;
      silhouette(px, { x, y: box.y - ph - (lit ? 2 : 0) + Math.round((1 - e) * 20), w: pw, h: ph }, who, p.age, lit, lit && talking);
    };
    if (left) stand(left, "left");
    else this.sides.left = null;
    if (right) stand(right, "right");
    else this.sides.right = null;

    // the place, while the scene's first line is up: between the two pilots, clear of the screen's own corners
    if (p.scene.place && p.scene.lines.slice(0, p.line).every((l) => l[2]?.cue)) drawText(px, fillIn(p.scene.place, p.vars), W / 2, box.y - 18, C.dim, { font: "mini", align: "center", outline: C.ink });

    // the box and the rest are pixel art, painted over the portraits (the interface draws on the game's canvas,
    // so it borrows the pixel layer for a moment)
    v.ctx = px;
    try {
      ui.panel(box, line[0] === "narrator" ? undefined : CHARACTERS[line[0]].color, "#0f0d1c");
    } finally {
      v.ctx = ctx;
    }
    const who = CHARACTERS[line[0]];
    if (who.name) {
      const name = fillIn(who.name, p.vars);
      const nw = measure(name) + 12;
      const plate: Rect = { x: who.side === "left" ? box.x + 8 : box.x + box.w - nw - 8, y: box.y - 11, w: nw, h: 11 };
      px.fillStyle = C.ink;
      px.fillRect(plate.x - 1, plate.y - 1, plate.w + 2, plate.h + 2);
      px.fillStyle = who.color;
      px.fillRect(plate.x, plate.y, plate.w, plate.h);
      drawText(px, name, plate.x + 6, plate.y + 2, C.ink);
    }
    const rows = wrap(text, tw, "big");
    // which characters are in *stars* (emphasis), by their place in the text as shown
    const loud: boolean[] = [];
    {
      let on = false;
      for (const ch of fillIn(line[1], p.vars)) {
        if (ch === "*") on = !on;
        else loud.push(on);
      }
    }
    let rest = Math.floor(p.shown);
    let y = box.y + 8, at = 0;
    const base = line[0] === "narrator" ? NARRATOR : "#ffffff";
    for (const r of rows) {
      if (rest <= 0) break;
      const vis = r.slice(0, rest);
      // runs of plain and emphasised text (a run's x: the row up to it, measured as if a letter followed)
      for (let a = 0; a < vis.length; ) {
        let b = a + 1;
        while (b < vis.length && !!loud[at + b] === !!loud[at + a]) b++;
        const x = a ? measure(vis.slice(0, a) + "X") - measure("X") : 0;
        drawText(px, vis.slice(a, b), box.x + 10 + x, y, loud[at + a] ? who.color : base);
        a = b;
      }
      at += r.length + 1;
      rest -= r.length + 1;
      y += 10;
    }
    // the options: a press counts once they've been up a moment
    let picked = -1;
    const open = p.t >= CHOICE_GUARD;
    if (ptr.pressed) p.chose = open;
    if (options.length) {
      let oy = box.y + 8;
      options.forEach((o, i) => {
        const r: Rect = { x: box.x + 6, y: oy - 2, w: box.w - 12, h: o.length * 11 };
        const over = ptr.inside && ptr.x >= r.x && ptr.x < r.x + r.w && ptr.y >= r.y && ptr.y < r.y + r.h;
        if (over) {
          ui.hot = true;
          px.fillStyle = shade(who.color, -0.7);
          px.fillRect(r.x, r.y, r.w, r.h);
          if (this.armed && ptr.released && p.chose) picked = i;
        }
        for (const row of o) {
          drawText(px, row, box.x + 10, oy, !open ? C.dim : over ? C.gold : "#ffffff");
          oy += 11;
        }
      });
      for (const k of held.keys) if (/^[1-9]$/.test(k) && Number(k) <= options.length && open) picked = Number(k) - 1;
    }

    // SKIP, and the blinking arrow once the line is out
    const skip: Rect = { x: box.x + box.w - 42, y: box.y + box.h - 12, w: 40, h: 12 };
    const overSkip = ptr.inside && ptr.x >= skip.x && ptr.x < skip.x + skip.w && ptr.y >= skip.y && ptr.y < skip.y + skip.h;
    drawText(px, "SKIP >>", skip.x + skip.w - 2, skip.y + 3, overSkip ? C.gold : C.faint, { font: "mini", align: "right" });
    if (!talking && !options.length) this.prompt(px, skip.x - 4, skip.y + 3, "", p.t);
    if (overSkip) ui.hot = true;
    layer.flush();

    // input: a click that started before the scene doesn't count
    if (!ptr.down) this.armed = true;
    const click = this.armed && ptr.released && p.age > 0.15;
    if (click && overSkip) {
      sfx.click();
      this.end();
    } else if (picked >= 0) this.pick(picked);
    else if (options.length) {
      if (held.keys.includes("Escape")) this.end();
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
  if (who === "boss:nullcrown") {
    // CROWN-0 is a machine, as far as anyone knows: a black chrome helm with a crown for a crest, one featureless red
    // visor and crimson channels down a broad armoured collar. Nothing human about it.
    crownHelm(ctx, r, cx, hy, hr, t, talking);
    ctx.restore();
    if (!lit) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = C.ink;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = lit ? col : shade(col, -0.5);
    ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1);
    return;
  }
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
  const eye = who === "crownpilot" ? "#ff5a68" : lit ? "#ffffff" : shade(col, 0.1);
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
  if (talking && Math.floor(t * 10) % 2 === 0) {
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
    // grey hair pinned up, and reading glasses
    ctx.fillStyle = "#c9ccd4";
    ctx.fillRect(cx - hr, top, hr * 2 + 1, 3);
    disc(ctx, cx + Math.round(hr * 0.2), top - 2, 3);
    ctx.fillStyle = "#5fd6c8";
    ctx.fillRect(cx - Math.round(hr * 0.5) - 2, hy - 2, 4, 3);
    ctx.fillRect(cx + Math.round(hr * 0.5) - 2, hy - 2, 4, 3);
    ctx.fillRect(cx - 1, hy - 1, 2, 1);
  } else if (who === "crownpilot") {
    // cables from the skull, a red implant over one eye
    ctx.fillStyle = "#2a1a20";
    for (let i = -2; i <= 2; i++) ctx.fillRect(cx + i * 3, top - 1, 1, 4 + Math.abs(i));
    ctx.fillStyle = "#ff2a3a";
    ctx.fillRect(cx + Math.round(hr * 0.5) - 2, hy - 2, 4, 3);
    ctx.fillRect(cx + hr - 1, hy - 4, 1, 8);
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

/** Point at something: a pulsing frame round it and an arrow bobbing beside it. A wide thing (a button, a row) is pointed
 *  at from its left, where there's room, since what's above it is usually its label or the next button; anything else
 *  from above (from under it, at the top of the screen). */
export function drawPointer(ctx: CanvasRenderingContext2D, r: Rect, t: number, color = C.gold): void {
  const on = Math.floor(t * 4) % 2 === 0;
  ctx.strokeStyle = on ? color : "#ffffff";
  ctx.lineWidth = 1;
  ctx.strokeRect(Math.round(r.x) - 1.5, Math.round(r.y) - 1.5, Math.round(r.w) + 3, Math.round(r.h) + 3);
  const bob = Math.round(Math.abs(Math.sin(t * 5)) * 3);
  if (r.w > r.h * 1.5 && r.x >= 18) {
    const tip = Math.round(r.x) - 4 - bob, ay = Math.round(r.y + r.h / 2);
    ctx.fillStyle = C.ink;
    for (let k = -1; k <= 4; k++) ctx.fillRect(tip - k, ay - Math.min(k, 3) - 1, 1, 2 * Math.min(k, 3) + 3);
    ctx.fillRect(tip - 8, ay - 2, 5, 5);
    ctx.fillStyle = color;
    for (let k = 0; k <= 3; k++) ctx.fillRect(tip - k, ay - k, 1, 2 * k + 1);
    ctx.fillRect(tip - 7, ay - 1, 4, 3);
    return;
  }
  const ax = Math.round(r.x + r.w / 2);
  // below a target near the top of the screen, pointing up; else above it, pointing down. The tip is nearest the
  // target, and each row k steps `away` from it: the head widens over k = 0..3, then a 3-wide shaft.
  const up = r.y < 30;
  const tip = up ? Math.round(r.y + r.h) + 3 + bob : Math.round(r.y) - 4 - bob;
  const away = up ? 1 : -1;
  ctx.fillStyle = C.ink;
  for (let k = -1; k <= 4; k++) ctx.fillRect(ax - Math.min(k, 3) - 1, tip + away * k, 2 * Math.min(k, 3) + 3, 1);
  ctx.fillRect(ax - 2, Math.min(tip + away * 4, tip + away * 8), 5, 5);
  ctx.fillStyle = color;
  for (let k = 0; k <= 3; k++) ctx.fillRect(ax - k, tip + away * k, 2 * k + 1, 1);
  ctx.fillRect(ax - 1, Math.min(tip + away * 4, tip + away * 7), 3, 4);
}

/** The coach's words for a touch screen: fingers tap, and hold where a mouse right-clicks. */
export const forTouch = (text: string): string => text.replace(/\bRIGHT-CLICK\b/g, "HOLD").replace(/\bCLICK\b/g, "TAP");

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
  if (at) keep.push({ x: at.x - 16, y: at.y - 16, w: at.w + 22, h: at.h + 32 });
  const hits = (r: Rect, a: Rect) => r.x < a.x + a.w && a.x < r.x + r.w && r.y < a.y + a.h && a.y < r.y + r.h;
  const r = all.find((s) => !keep.some((a) => hits(s, a))) ?? all[0];
  ui.panel(r, CHARACTERS.mechanic.color, "#0f0d1c");
  const fr = { x: r.x + 4, y: r.y + 3, w: 20, h: r.h - 6 };
  const art = portraitOf("mechanic");
  const face = art ? faceOf(art, fr.w, fr.h) : null;
  if (face) {
    ctx.fillStyle = C.ink;
    ctx.fillRect(fr.x - 1, fr.y - 1, fr.w + 2, fr.h + 2);
    ctx.drawImage(face, fr.x, fr.y);
  } else silhouette(ctx, fr, "mechanic", t, true, false);
  drawText(ctx, fillIn(CHARACTERS.mechanic.name, {}), r.x + 30, r.y + 4, CHARACTERS.mechanic.color, { font: "mini" });
  rows.forEach((l, i) => drawText(ctx, l, r.x + 30, r.y + 11 + i * 7, "#ffffff", { font: "mini" }));
  return r;
}

/** CROWN-0's placeholder: a machine's helm and collar (see silhouette()). */
function crownHelm(ctx: CanvasRenderingContext2D, r: Rect, cx: number, hy: number, hr: number, t: number, talking: boolean): void {
  const chrome = ["#050507", "#12131a", "#22242e", "#3a3d4a", "#6a6e7c"];
  // the collar: broad, flat-topped plates
  const sy = r.y + Math.round(r.h * 0.66);
  ctx.fillStyle = chrome[1];
  ctx.fillRect(r.x + 2, sy, r.w - 4, r.y + r.h - sy);
  ctx.fillStyle = chrome[2];
  ctx.fillRect(cx - Math.round(r.w * 0.32), sy - 3, Math.round(r.w * 0.64), 4);
  ctx.fillStyle = chrome[4];
  ctx.fillRect(r.x + 2, sy, r.w - 4, 1);
  // crimson channels down the collar, pulsing
  const glow = 0.6 + 0.4 * Math.sin(t * 2.4);
  ctx.globalAlpha = glow;
  ctx.fillStyle = "#ff2a3a";
  for (const dx of [-Math.round(r.w * 0.26), Math.round(r.w * 0.26)]) ctx.fillRect(cx + dx, sy + 3, 1, r.y + r.h - sy - 3);
  ctx.fillRect(cx - 1, sy + 1, 2, r.y + r.h - sy - 1);
  ctx.globalAlpha = 1;
  // the helm: an angular block, wider at the jaw
  const top = hy - hr - 2, bot = hy + hr + 2;
  for (let y = top; y <= bot; y++) {
    const k = (y - top) / (bot - top);
    const w = Math.round(hr * (1.5 + 0.6 * k));
    ctx.fillStyle = y === top ? chrome[4] : k < 0.5 ? chrome[2] : chrome[1];
    ctx.fillRect(cx - w, y, w * 2 + 1, 1);
  }
  ctx.fillStyle = chrome[3];
  ctx.fillRect(cx - Math.round(hr * 1.5), top + 1, 1, bot - top - 2);
  // the crown: five chrome points
  for (let i = -2; i <= 2; i++) {
    const h = i === 0 ? 7 : Math.abs(i) === 1 ? 5 : 4;
    ctx.fillStyle = chrome[3];
    ctx.fillRect(cx + i * Math.round(hr * 0.6) - 1, top - h, 2, h);
    ctx.fillStyle = "#ff2a3a";
    ctx.fillRect(cx + i * Math.round(hr * 0.6) - 1, top - h, 2, 1);
  }
  // one featureless red visor; it brightens while it speaks
  ctx.fillStyle = "#3a0408";
  ctx.fillRect(cx - Math.round(hr * 1.2), hy - 2, Math.round(hr * 2.4) + 1, 4);
  ctx.fillStyle = talking && Math.floor(t * 8) % 2 === 0 ? "#ffb0b6" : "#ff2a3a";
  ctx.fillRect(cx - Math.round(hr * 1.1), hy - 1, Math.round(hr * 2.2) + 1, 2);
}
