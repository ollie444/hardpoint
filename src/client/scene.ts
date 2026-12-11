// The arena as it looks right now: plates, mechs and transient visuals, with their own display state so the
// replay can tween, shake and drop things without touching the game state.

import { type Hex, type MatchState, existsIn, hexesWithin, key, ringOf } from "../engine";
import { PILOT_COLORS } from "../net/protocol";
import {
  plateBuf,
  topFaceBuf,
  topRingBuf,
  mechBuf,
  mechPalette,
  silhouette,
  wreck,
  type Pose,
  HEX_W,
  COL_STEP,
  ROW_STEP,
  MECH_OX,
  MECH_OY,
  DECK,
  HAZARD,
} from "./gfx/sprites";
import { Buf, toCss } from "./gfx/pix";
import { Particles } from "./particles";
import { FxLayer } from "./fxlayer";
import type { Rect } from "./view";

export interface TileVis {
  h: Hex;
  ring: number;
  seed: number;
  state: "ok" | "flagged" | "gone";
  /** Seconds since this plate started to fall, or -1. */
  fall: number;
  flash: number;
}

export interface MechVis {
  id: string;
  color: string;
  colorIndex: number;
  x: number;
  y: number;
  /** Height above the deck; negative while falling into the shaft. */
  z: number;
  flip: boolean;
  pose: Pose;
  poseHold: number;
  hp: number;
  alive: boolean;
  visible: boolean;
  wreck: boolean;
  flash: number;
  shield: number;
  alpha: number;
  falling: boolean;
  /** The plate it fell from, for draw order. */
  sortY: number;
  jitter: number;
}

export interface Transient {
  /** Draw-order key, in screen y. Omit to draw on top of everything. */
  sortY?: number;
  update(dt: number): boolean; // false when finished
  draw(ctx: CanvasRenderingContext2D): void;
}

export interface TileMark {
  fill?: string;
  fillAlpha?: number;
  ring?: string;
  ringAlpha?: number;
}

type SpriteSet = { n: HTMLCanvasElement; f: HTMLCanvasElement; wn: HTMLCanvasElement; wf: HTMLCanvasElement; dn: HTMLCanvasElement; df: HTMLCanvasElement; buf: Buf };

const plateCache = new Map<string, HTMLCanvasElement>();
function plate(kind: "deck" | "deck2" | "core" | "flagged", seed: number): HTMLCanvasElement {
  const k = `${kind}${seed}`;
  let c = plateCache.get(k);
  if (!c) plateCache.set(k, (c = plateBuf(kind, seed).toCanvas()));
  return c;
}

const tintCache = new Map<string, HTMLCanvasElement>();
function tinted(base: Buf, name: string, color: string): HTMLCanvasElement {
  const k = `${name}|${color}`;
  let c = tintCache.get(k);
  if (!c) {
    c = base.toCanvas();
    const x = c.getContext("2d")!;
    x.globalCompositeOperation = "source-in";
    x.fillStyle = color;
    x.fillRect(0, 0, c.width, c.height);
    tintCache.set(k, c);
  }
  return c;
}
const TOP = topFaceBuf();
const RING1 = topRingBuf(1);
const RING2 = topRingBuf(2);

const mechCache = new Map<string, SpriteSet>();
export function mechSprite(colorIndex: number, pose: Pose): SpriteSet {
  const k = `${colorIndex}|${pose}`;
  let s = mechCache.get(k);
  if (!s) {
    const b = mechBuf(mechPalette(PILOT_COLORS[colorIndex]), pose);
    const fl = b.flipX();
    s = {
      buf: b,
      n: b.toCanvas(),
      f: fl.toCanvas(),
      wn: silhouette(b, 0xffffffff).toCanvas(),
      wf: silhouette(fl, 0xffffffff).toCanvas(),
      dn: wreck(b).toCanvas(),
      df: wreck(fl).toCanvas(),
    };
    mechCache.set(k, s);
  }
  return s;
}

/** Facing right for NE/SE, left for SW/NW; N and S keep the current facing. */
export function flipFor(dir: number, current: boolean): boolean {
  if (dir === 1 || dir === 2) return false;
  if (dir === 4 || dir === 5) return true;
  return current;
}

export class Scene {
  tiles = new Map<string, TileVis>();
  mechs = new Map<string, MechVis>();
  marks = new Map<string, TileMark>();
  transients: Transient[] = [];
  particles = new Particles();
  fx: FxLayer;
  cx = 0;
  cy = 0;
  radius = 5;
  time = 0;
  private bgDust: { x: number; y: number; s: number; d: number }[] = [];

  constructor(w: number, h: number) {
    this.fx = new FxLayer(w, h);
    for (let i = 0; i < 70; i++) this.bgDust.push({ x: Math.random(), y: Math.random(), s: 0.3 + Math.random(), d: Math.random() });
  }

  setArena(r: Rect, w: number, h: number): void {
    this.cx = Math.round(r.x + r.w / 2);
    // nudge down a little: mechs stand up out of the top row
    this.cy = Math.round(r.y + r.h / 2 + 6);
    this.fx.resize(w, h);
  }

  /** Screen position of a plate's centre. */
  hexToScreen(h: Hex): { x: number; y: number } {
    return { x: this.cx + h.q * COL_STEP, y: this.cy + h.r * ROW_STEP + h.q * (ROW_STEP / 2) };
  }

  /** Feet position of a mech standing on a plate. */
  feet(h: Hex): { x: number; y: number } {
    const p = this.hexToScreen(h);
    return { x: p.x, y: p.y + 2 };
  }

  screenToHex(x: number, y: number): Hex {
    const qf = (x - this.cx) / COL_STEP;
    const rf = (y - this.cy) / ROW_STEP - qf / 2;
    // cube round
    const sf = -qf - rf;
    let q = Math.round(qf), r = Math.round(rf);
    const s = Math.round(sf);
    const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - sf);
    if (dq > dr && dq > ds) q = -r - s;
    else if (dr > ds) r = -q - s;
    return { q, r };
  }

  /** Rebuild from the authoritative state (start of a match, after a replay, after a reconnect). */
  sync(m: MatchState, colorOf: (id: string) => number): void {
    if (this.radius !== m.radius || !this.tiles.size) {
      this.radius = m.radius;
      this.tiles.clear();
      for (const h of hexesWithin(m.radius))
        this.tiles.set(key(h), { h, ring: ringOf(h), seed: (Math.abs(h.q * 7 + h.r * 13) % 4) | 0, state: "ok", fall: -1, flash: 0 });
    }
    const ex = existsIn(m);
    const flagged = new Set(m.flagged.map(key));
    for (const t of this.tiles.values()) {
      t.state = !ex(t.h) ? "gone" : flagged.has(key(t.h)) ? "flagged" : "ok";
      t.fall = -1;
    }
    const seen = new Set<string>();
    for (const mm of m.mechs) {
      seen.add(mm.id);
      const p = this.feet(mm.pos);
      const ci = colorOf(mm.id);
      const prev = this.mechs.get(mm.id);
      this.mechs.set(mm.id, {
        id: mm.id,
        color: PILOT_COLORS[ci],
        colorIndex: ci,
        x: p.x,
        y: p.y,
        z: 0,
        flip: prev ? flipFor(mm.facing, prev.flip) : flipFor(mm.facing, mm.pos.q > 0),
        pose: "idle0",
        poseHold: 0,
        hp: mm.hp,
        alive: mm.alive,
        visible: mm.alive,
        wreck: false,
        flash: 0,
        shield: 0,
        alpha: 1,
        falling: false,
        sortY: p.y,
        jitter: 0,
      });
    }
    for (const id of [...this.mechs.keys()]) if (!seen.has(id)) this.mechs.delete(id);
  }

  /** Re-place everything after a resize. */
  relayout(m: MatchState | null, colorOf: (id: string) => number): void {
    if (m) this.sync(m, colorOf);
  }

  update(dt: number): void {
    this.time += dt;
    for (const t of this.tiles.values()) {
      if (t.fall >= 0) t.fall += dt;
      if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 3);
    }
    for (const m of this.mechs.values()) {
      if (m.flash > 0) m.flash = Math.max(0, m.flash - dt * 6);
      if (m.jitter > 0) m.jitter = Math.max(0, m.jitter - dt);
      if (m.poseHold > 0) {
        m.poseHold -= dt;
        if (m.poseHold <= 0) m.pose = "idle0";
      }
    }
    this.transients = this.transients.filter((t) => t.update(dt));
    this.particles.update(dt);
    this.fx.update(dt);
  }

  setPose(id: string, pose: Pose, hold: number): void {
    const m = this.mechs.get(id);
    if (!m) return;
    m.pose = pose;
    m.poseHold = hold;
  }

  // ------------------------------------------------------------------------------------------- drawing

  drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // the drop shaft: flat bands getting darker toward the bottom, with dither strips where they meet
    const bands = ["#0e0c1a", "#0b0a15", "#090811", "#07060d", "#05040a"];
    const bh = Math.ceil(h / bands.length);
    bands.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, i * bh, w, bh);
    });
    ctx.fillStyle = "#0b0a15";
    for (let i = 1; i < bands.length; i++)
      for (let x = 0; x < w; x += 2) ctx.fillRect(x + (i & 1), i * bh - 1, 1, 1);
    // shaft walls: faint vertical struts converging on the arena centre, scrolling slowly upward
    ctx.fillStyle = "#141127";
    for (let i = -8; i <= 8; i++) {
      const x0 = this.cx + i * 60;
      for (let y = 0; y < h; y += 3) {
        const k = y / h;
        const x = Math.round(x0 + (this.cx - x0) * k * 0.35);
        if (((y + Math.floor(this.time * 12)) % 9) < 6) ctx.fillRect(x, y, 1, 1);
      }
    }
    // dust motes drifting up out of the shaft
    for (const d of this.bgDust) {
      const y = ((d.y - this.time * 0.02 * d.s) % 1 + 1) % 1;
      ctx.fillStyle = d.d > 0.7 ? "#3a3360" : "#221d3a";
      ctx.fillRect(Math.round(d.x * w), Math.round(y * h), 1, 1);
    }
    // the arena's underglow: a soft ring of light beneath the deck
    ctx.fillStyle = "#1a1530";
    const rx = this.radius * COL_STEP + 30, ry = this.radius * ROW_STEP + 26;
    for (let a = 0; a < 360; a += 1.5) {
      const r = (a * Math.PI) / 180;
      ctx.fillRect(Math.round(this.cx + Math.cos(r) * rx), Math.round(this.cy + 10 + Math.sin(r) * ry), 2, 1);
    }
  }

  draw(ctx: CanvasRenderingContext2D, overlay: (ctx: CanvasRenderingContext2D) => void): void {
    type D = { y: number; draw: () => void };
    const list: D[] = [];
    const standing = new Map<string, MechVis>();
    for (const m of this.mechs.values()) if (m.visible && m.alive && !m.falling) standing.set(key(this.screenToHex(m.x, m.y - 2)), m);

    for (const [k, t] of this.tiles) {
      if (t.state === "gone" && t.fall < 0) continue;
      const p = this.hexToScreen(t.h);
      const falling = t.fall >= 0;
      const drop = falling ? 0.5 * 420 * t.fall * t.fall : 0;
      if (falling && t.fall > 1.4) continue;
      list.push({
        y: p.y,
        draw: () => {
          const kind = t.state === "flagged" ? "flagged" : t.h.q === 0 && t.h.r === 0 ? "core" : (t.h.q + t.h.r) & 1 ? "deck" : "deck2";
          const x = p.x - HEX_W / 2, y = p.y - 9 + Math.round(drop);
          if (falling) ctx.globalAlpha = Math.max(0, 1 - t.fall / 1.4);
          ctx.drawImage(plate(kind, t.seed), x, y);
          if (t.state === "flagged" && !falling) {
            // pulse: the hazard plate breathes red light
            const a = 0.18 + 0.14 * Math.sin(this.time * 6 + t.ring);
            ctx.globalAlpha = a;
            ctx.drawImage(tinted(TOP, "top", toCss(HAZARD[4])), x, y);
            ctx.globalAlpha = 1;
          }
          if (t.flash > 0) {
            ctx.globalAlpha = t.flash;
            ctx.drawImage(tinted(TOP, "top", "#ffffff"), x, y);
            ctx.globalAlpha = 1;
          }
          const mark = this.marks.get(k);
          if (mark && !falling) {
            if (mark.fill) {
              ctx.globalAlpha = mark.fillAlpha ?? 0.35;
              ctx.drawImage(tinted(TOP, "top", mark.fill), x, y);
            }
            if (mark.ring) {
              ctx.globalAlpha = mark.ringAlpha ?? 1;
              ctx.drawImage(tinted(RING1, "r1", mark.ring), x, y);
            }
            ctx.globalAlpha = 1;
          }
          const m = standing.get(k);
          if (m && !falling) {
            // team colour ring on the plate under each mech
            ctx.globalAlpha = 0.9;
            ctx.drawImage(tinted(RING2, "r2", m.color), x, y);
            ctx.globalAlpha = 0.25;
            ctx.drawImage(tinted(TOP, "top", m.color), x, y);
            ctx.globalAlpha = 1;
          }
          ctx.globalAlpha = 1;
        },
      });
    }

    for (const m of this.mechs.values()) {
      if (!m.visible) continue;
      list.push({ y: m.falling ? m.sortY - 1 : m.y + 0.5, draw: () => this.drawMech(ctx, m) });
    }
    for (const t of this.transients) if (t.sortY !== undefined) list.push({ y: t.sortY, draw: () => t.draw(ctx) });
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.draw();
    for (const t of this.transients) if (t.sortY === undefined) t.draw(ctx);
    this.particles.draw(ctx);
    this.fx.draw(ctx);
    overlay(ctx);
  }

  drawMech(ctx: CanvasRenderingContext2D, m: MechVis): void {
    const set = mechSprite(m.colorIndex, m.pose);
    const img = m.wreck ? (m.flip ? set.df : set.dn) : m.flip ? set.f : set.n;
    const ox = m.flip ? set.buf.w - MECH_OX : MECH_OX;
    let x = Math.round(m.x - ox), y = Math.round(m.y - MECH_OY - m.z);
    if (m.jitter > 0) x += Math.random() < 0.5 ? -1 : 1;
    if (!m.falling && m.z >= 0) {
      // contact shadow on the deck
      ctx.fillStyle = "rgba(4,3,10,0.55)";
      const sw = Math.max(6, 14 - Math.round(m.z / 3));
      ctx.fillRect(Math.round(m.x - sw / 2), Math.round(m.y - 1), sw, 3);
      ctx.fillRect(Math.round(m.x - sw / 2 + 2), Math.round(m.y + 2), sw - 4, 1);
    }
    ctx.globalAlpha = m.alpha;
    ctx.drawImage(img, x, y);
    if (m.flash > 0) {
      ctx.globalAlpha = Math.min(1, m.flash) * m.alpha;
      ctx.drawImage(m.flip ? set.wf : set.wn, x, y);
    }
    ctx.globalAlpha = 1;
    if (m.shield > 0 && m.alive) {
      // brace: a hex-shaped energy shield in front of the mech
      ctx.globalAlpha = Math.min(1, m.shield) * (0.55 + 0.2 * Math.sin(this.time * 20));
      ctx.fillStyle = m.color;
      const sx = Math.round(m.x + (m.flip ? -13 : 9)), sy = Math.round(m.y - 24 - m.z);
      for (let j = 0; j < 22; j++) {
        const w = j < 4 ? j + 1 : j > 17 ? 22 - j : 4;
        ctx.fillRect(sx + (m.flip ? 4 - w : 0), sy + j, w, 1);
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(sx + (m.flip ? 3 : 0), sy + 4, 1, 14);
      ctx.globalAlpha = 1;
    }
  }

  /** Health pips under each living mech, drawn over everything else. */
  drawHud(ctx: CanvasRenderingContext2D, maxHp: number): void {
    for (const m of this.mechs.values()) {
      if (!m.visible || !m.alive || m.falling) continue;
      const w = maxHp * 4 + 1, x = Math.round(m.x - w / 2), y = Math.round(m.y + 4 - m.z);
      ctx.fillStyle = "#07060d";
      ctx.fillRect(x - 1, y - 1, w + 2, 5);
      for (let i = 0; i < maxHp; i++) {
        const on = i < m.hp;
        ctx.fillStyle = on ? (m.hp <= 1 ? "#ff3b30" : m.color) : "#2a2638";
        ctx.fillRect(x + 1 + i * 4, y, 3, 3);
        if (on) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(x + 1 + i * 4, y, 1, 1);
        }
      }
    }
  }
}

export const DECK_CSS = DECK.map(toCss);
export const HAZARD_CSS = HAZARD.map(toCss);
