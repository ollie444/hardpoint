// The arena as it looks right now: plates, mechs and transient visuals, with their own display state so the
// replay can tween, shake and drop things without touching the game state.

import { type Hex, type MatchState, type Mech, type CardId, type Kit, existsIn, hexesWithin, key, ringOf, PILLAR_HP } from "../engine";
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
  wallBuf,
  pillarBuf,
  mineBuf,
} from "./gfx/sprites";
import { Buf, toCss, fromHex } from "./gfx/pix";
import { drawText } from "./gfx/font";
import { type Look, STOCK_LOOK, fitsOf, lookKey } from "./gfx/mechart";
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
  /** 0 solid, 1 see-through (see inTheWay). */
  fade: number;
  maxHp: number;
  /** Frame and fitted parts, for its sprite (scorch is worked out from hp as it draws). */
  look: Look;
  status: MechStatus;
}

/** What shows over a mech: the public statuses. */
export interface MechStatus {
  plating: number;
  marked: boolean;
  jammed: boolean;
  /** Can't move itself in the next slot. */
  pinned: boolean;
  anchored: boolean;
  /** A charging card's name, or null. */
  charge: CardId | null;
  /** Cards in hand (public), or -1 when the mode has no cards. */
  cards: number;
  /** A RECALIBRATE's blue ring at the reveal, 1 fading to 0. */
  recal: number;
}

export const NO_STATUS: MechStatus = { plating: 0, marked: false, jammed: false, pinned: false, anchored: false, charge: null, cards: -1, recal: 0 };

export function statusOf(m: Mech, round: number): MechStatus {
  return {
    plating: m.st.plating.reduce((n, p) => n + p.n, 0),
    marked: m.st.markUntil >= round,
    jammed: m.st.jammed,
    pinned: m.st.pinAt >= round * 2,
    anchored: m.st.anchorUntil >= round || (m.st.stanceUntil ?? 0) >= round,
    charge: m.st.charge ? m.st.charge.action.kind : m.st.salvo ? "hellfire" : null,
    cards: m.cards ? m.cards.hand.length : -1,
    recal: 0,
  };
}

export interface TerrainVis {
  at: Hex;
  kind: "wall" | "pillar";
  hp: number;
  flash: number;
  /** Seconds since it fell (with its plate), or -1. */
  fall: number;
}

export interface ObjectVis {
  at: Hex;
  kind: "mine" | "barrier";
  owner: string;
  color: string;
  /** Seconds since it appeared, for the pop-in. */
  age: number;
  fall: number;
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

type SpriteSet = {
  n: HTMLCanvasElement;
  f: HTMLCanvasElement;
  wn: HTMLCanvasElement;
  wf: HTMLCanvasElement;
  dn: HTMLCanvasElement;
  df: HTMLCanvasElement;
  /** Dark silhouettes, for cast shadows. */
  sn: HTMLCanvasElement;
  sf: HTMLCanvasElement;
  buf: Buf;
  /** The opaque part of the sprite, for portraits. */
  box: { x: number; y: number; w: number; h: number };
};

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

const terrainCache = new Map<string, HTMLCanvasElement>();
function terrainSprite(kind: "wall" | "pillar", hp: number): HTMLCanvasElement {
  const dmg = kind === "pillar" ? Math.max(0, Math.min(2, PILLAR_HP - hp)) : 0;
  const k = `${kind}${dmg}`;
  let c = terrainCache.get(k);
  if (!c) terrainCache.set(k, (c = (kind === "wall" ? wallBuf() : pillarBuf(dmg)).toCanvas()));
  return c;
}
function mineSprite(color: string): HTMLCanvasElement {
  const k = `mine${color}`;
  let c = terrainCache.get(k);
  if (!c) terrainCache.set(k, (c = mineBuf(color).toCanvas()));
  return c;
}

const SHADOW_INK = fromHex("#05040c");
/** The 2D view's cast shadow: a sprite's height laid back and to the right across the deck, away from the key light. */
const SHADOW_SKEW = -0.5;
const SHADOW_SQUASH = 0.38;

/** Which plate art a tile uses. */
export const plateKind = (t: TileVis): "deck" | "deck2" | "core" | "flagged" =>
  t.state === "flagged" ? "flagged" : t.h.q === 0 && t.h.r === 0 ? "core" : (t.h.q + t.h.r) & 1 ? "deck" : "deck2";

const mechCache = new Map<string, SpriteSet>();
/** A mech's look from its kit: frame, fitted parts, and scorch from damage. */
export function lookOf(kit: Kit | undefined, scorch = 0): Look {
  if (!kit) return { ...STOCK_LOOK, scorch };
  return { frame: kit.frame, fits: fitsOf(kit.frame, kit.modules, kit.extra), scorch: Math.max(scorch, kit.faulty > 0 ? 1 : 0), ...(kit.skin ? { skin: kit.skin } : {}) };
}

/** A head-and-shoulders crop of a sprite in a w×h box: centred across, from the top of the sprite down. */
export function drawPortrait(ctx: CanvasRenderingContext2D, set: SpriteSet, x: number, y: number, w: number, h: number, flip = false): void {
  const b = set.box;
  const cw = Math.min(w, b.w), ch = Math.min(h, b.h);
  const sx = flip ? set.buf.w - (b.x + Math.round((b.w - cw) / 2)) - cw : b.x + Math.round((b.w - cw) / 2);
  ctx.drawImage(flip ? set.f : set.n, sx, b.y, cw, ch, x + Math.round((w - cw) / 2), y + (h - ch), cw, ch);
}

/** The look a mech on the board draws with, scorched as it takes damage. */
export const visLook = (m: MechVis): Look => (m.alive ? { ...m.look, scorch: Math.max(m.look.scorch, scorchFor(m.hp, m.maxHp)) } : m.look);

/** Battered: soot below half Structure, embers at 1. */
export const scorchFor = (hp: number, maxHp: number): number => (hp <= 1 ? 2 : hp * 2 <= maxHp ? 1 : 0);

export function mechSprite(colorIndex: number, pose: Pose, look?: Look | string): SpriteSet {
  const L: Look = typeof look === "string" ? { frame: look, fits: [], scorch: 0 } : (look ?? STOCK_LOOK);
  const k = `${colorIndex}|${pose}|${lookKey(L)}`;
  let s = mechCache.get(k);
  if (!s) {
    const b = mechBuf(mechPalette(PILOT_COLORS[colorIndex]), pose, L);
    const fl = b.flipX();
    let x0 = b.w, y0 = b.h, x1 = 0, y1 = 0;
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++)
        if (b.get(x, y) >>> 24) {
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
    s = {
      box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 },
      buf: b,
      n: b.toCanvas(),
      f: fl.toCanvas(),
      wn: silhouette(b, 0xffffffff).toCanvas(),
      wf: silhouette(fl, 0xffffffff).toCanvas(),
      dn: wreck(b).toCanvas(),
      df: wreck(fl).toCanvas(),
      sn: silhouette(b, SHADOW_INK).toCanvas(),
      sf: silhouette(fl, SHADOW_INK).toCanvas(),
    };
    mechCache.set(k, s);
  }
  return s;
}

/**
 * Draws a mech idling in a bay and says where it went: scale `s` and the sprite's top-left. Sized and centred on the
 * box both idle poses share, with the feet row (MECH_OY) standing on the bay floor, so the idle bob crouches the body
 * and never lifts the mech. A hand or tail that hangs below the feet laps over the floor, clipped to the bay.
 */
export function drawInBay(ctx: CanvasRenderingContext2D, bay: Rect, set: SpriteSet, colorIndex: number, look: Look | string): { s: number; dx: number; dy: number } {
  const a = mechSprite(colorIndex, "idle0", look).box, b = mechSprite(colorIndex, "idle1", look).box;
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
  const w = Math.max(a.x + a.w, b.x + b.w) - x0, h = MECH_OY + 1 - y0;
  const s = Math.max(1, Math.min(3, Math.floor((bay.w - 6) / w), Math.floor((bay.h - 10) / h)));
  const dx = Math.round(bay.x + bay.w / 2 - (w * s) / 2) - x0 * s;
  const dy = bay.y + bay.h - 5 - (MECH_OY + 1) * s;
  ctx.save();
  ctx.beginPath();
  ctx.rect(bay.x, bay.y, bay.w, bay.h);
  ctx.clip();
  ctx.drawImage(set.n, dx, dy, set.buf.w * s, set.buf.h * s);
  ctx.restore();
  return { s, dx, dy };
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
  /** Mechs standing in front of a plate being aimed at: they turn see-through. */
  inTheWay = new Set<string>();
  /** The player's own mech, marked with an arrow while they plan (null: no marker). */
  you: string | null = null;
  terrain = new Map<string, TerrainVis>();
  objects = new Map<string, ObjectVis>();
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
    this.terrain.clear();
    for (const t of m.terrain) this.terrain.set(key(t.at), { at: t.at, kind: t.kind, hp: t.hp, flash: 0, fall: -1 });
    this.objects.clear();
    for (const o of m.objects) this.objects.set(key(o.at), { at: o.at, kind: o.kind, owner: o.owner, color: PILOT_COLORS[colorOf(o.owner)], age: 1, fall: -1 });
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
        fade: prev?.fade ?? 0,
        maxHp: mm.maxHp,
        look: lookOf(mm.kit),
        status: statusOf(mm, m.round),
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
    for (const t of this.terrain.values()) {
      if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 4);
      if (t.fall >= 0) t.fall += dt;
    }
    for (const o of this.objects.values()) {
      o.age += dt;
      if (o.fall >= 0) o.fall += dt;
    }
    for (const m of this.mechs.values()) {
      if (m.flash > 0) m.flash = Math.max(0, m.flash - dt * 6);
      if (m.status.recal > 0) m.status.recal = Math.max(0, m.status.recal - dt * 0.7);
      if (m.jitter > 0) m.jitter = Math.max(0, m.jitter - dt);
      m.fade += ((this.inTheWay.has(m.id) ? 1 : 0) - m.fade) * Math.min(1, dt * 10);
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
          const kind = plateKind(t);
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
          const ob = this.objects.get(k);
          if (ob?.kind === "mine" && ob.fall < 0) this.drawMine(ctx, ob, p.x, p.y, t.seed);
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

    for (const tv of this.terrain.values()) {
      const p = this.hexToScreen(tv.at);
      if (tv.fall > 1.4) continue;
      list.push({
        y: p.y + 0.6,
        draw: () => {
          const img = terrainSprite(tv.kind, tv.hp);
          const drop = tv.fall >= 0 ? 0.5 * 420 * tv.fall * tv.fall : 0;
          ctx.globalAlpha = tv.fall >= 0 ? Math.max(0, 1 - tv.fall / 1.4) : 1;
          const x = Math.round(p.x - HEX_W / 2), y = Math.round(p.y - 9 - (img.height - 27) + drop);
          ctx.drawImage(img, x, y);
          if (tv.flash > 0) {
            ctx.globalAlpha = tv.flash;
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(x + 8, y + 2, 16, img.height - 10);
          }
          ctx.globalAlpha = 1;
          if (tv.kind === "pillar")
            for (let i = 0; i < PILLAR_HP; i++) {
              ctx.fillStyle = "#07060d";
              ctx.fillRect(Math.round(p.x - 6 + i * 4) - 1, y - 4, 5, 4);
              ctx.fillStyle = i < tv.hp ? "#d8c8a8" : "#2a2638";
              ctx.fillRect(Math.round(p.x - 6 + i * 4), y - 3, 3, 2);
            }
        },
      });
    }
    for (const ob of this.objects.values()) {
      if (ob.kind !== "barrier" || ob.fall > 1.2) continue;
      const p = this.hexToScreen(ob.at);
      list.push({ y: p.y + 0.6, draw: () => this.drawBarrier(ctx, ob, p.x, p.y) });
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

  /** The marks the flat view paints on plates (aim fills and rings, the team ring under each mech), on a clear layer
   *  in scene pixels: the 3D view paints this onto the deck. */
  drawDecals(ctx: CanvasRenderingContext2D): void {
    const standing = new Map<string, MechVis>();
    for (const m of this.mechs.values()) if (m.visible && m.alive && !m.falling) standing.set(key(this.screenToHex(m.x, m.y - 2)), m);
    for (const [k, t] of this.tiles) {
      if (t.state === "gone" || t.fall >= 0) continue;
      const mark = this.marks.get(k), m = standing.get(k);
      if (!mark && !m) continue;
      const p = this.hexToScreen(t.h);
      const x = p.x - HEX_W / 2, y = p.y - 9;
      if (mark?.fill) {
        ctx.globalAlpha = mark.fillAlpha ?? 0.35;
        ctx.drawImage(tinted(TOP, "top", mark.fill), x, y);
      }
      if (mark?.ring) {
        ctx.globalAlpha = mark.ringAlpha ?? 1;
        ctx.drawImage(tinted(RING1, "r1", mark.ring), x, y);
      }
      if (m) {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(tinted(RING2, "r2", m.color), x, y);
        ctx.globalAlpha = 0.2;
        ctx.drawImage(tinted(TOP, "top", m.color), x, y);
      }
      ctx.globalAlpha = 1;
    }
  }

  /** Only what flies through the air (shots, sparks, explosions, numbers), on a clear layer: the cinematic stage
   *  hangs this in the world through the mechs. */
  drawAir(ctx: CanvasRenderingContext2D): void {
    const sorted = this.transients.filter((t) => t.sortY !== undefined).sort((a, b) => a.sortY! - b.sortY!);
    for (const t of sorted) t.draw(ctx);
    for (const t of this.transients) if (t.sortY === undefined) t.draw(ctx);
    this.particles.draw(ctx);
    this.fx.draw(ctx);
  }

  /** A mine on the plate centred at (x, y), popping in when laid, its lamp blinking. */
  drawMine(ctx: CanvasRenderingContext2D, ob: ObjectVis, x: number, y: number, seed = 0): void {
    const pop = Math.min(1, ob.age / 0.2);
    const top = Math.round(y - 4 - (1 - pop) * 6);
    ctx.globalAlpha = pop;
    ctx.drawImage(mineSprite(ob.color), Math.round(x - 5), top);
    if (Math.floor(this.time * 3 + seed) % 2) {
      ctx.fillStyle = "#ff3b30";
      ctx.fillRect(Math.round(x), top, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  /** A barrier: a shimmering hex wall of light in the owner's colour. */
  drawBarrier(ctx: CanvasRenderingContext2D, ob: ObjectVis, x: number, y: number): void {
    const grow = Math.min(1, ob.age / 0.25);
    const drop = ob.fall >= 0 ? 0.5 * 420 * ob.fall * ob.fall : 0;
    const h = Math.round(22 * grow);
    for (let i = -11; i <= 11; i++) {
      const top = Math.round(y - 2 - h + Math.abs(i) * 0.25 + drop);
      const a = 0.25 + 0.15 * Math.sin(this.time * 6 + i * 0.7);
      ctx.globalAlpha = a;
      ctx.fillStyle = ob.color;
      ctx.fillRect(Math.round(x + i), top, 1, h);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = (i + Math.floor(this.time * 10)) % 5 === 0 ? "#ffffff" : ob.color;
      ctx.fillRect(Math.round(x + i), top, 1, 1);
      ctx.fillRect(Math.round(x + i), top + h - 1, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  /** `shadow` false leaves the deck alone: the cinematic stage casts its own. */
  drawMech(ctx: CanvasRenderingContext2D, m: MechVis, shadow = true): void {
    const set = mechSprite(m.colorIndex, m.pose, visLook(m));
    const img = m.wreck ? (m.flip ? set.df : set.dn) : m.flip ? set.f : set.n;
    const ox = m.flip ? set.buf.w - MECH_OX : MECH_OX;
    let x = Math.round(m.x - ox), y = Math.round(m.y - MECH_OY - m.z);
    if (m.jitter > 0) x += Math.random() < 0.5 ? -1 : 1;
    if (shadow && !m.falling && m.z >= 0) {
      // the cast shadow: the mech's own outline laid back across the deck, shorter as it leaves the ground
      const fx = Math.round(m.x), fy = Math.round(m.y + 2);
      ctx.save();
      ctx.globalAlpha = 0.5 * m.alpha * Math.max(0.3, 1 - m.z / 40);
      ctx.transform(1, 0, SHADOW_SKEW, SHADOW_SQUASH, fx - m.z * SHADOW_SKEW * 0.6, fy - m.z * SHADOW_SQUASH * 0.6);
      ctx.drawImage(m.flip ? set.sf : set.sn, x - fx, y + m.z - fy);
      ctx.restore();
    }
    if (shadow && !m.falling && m.z >= 0) {
      // contact shadow on the deck
      ctx.fillStyle = "rgba(4,3,10,0.55)";
      const sw = Math.max(6, 14 - Math.round(m.z / 3));
      ctx.fillRect(Math.round(m.x - sw / 2), Math.round(m.y - 1), sw, 3);
      ctx.fillRect(Math.round(m.x - sw / 2 + 2), Math.round(m.y + 2), sw - 4, 1);
    }
    ctx.globalAlpha = m.alpha * seeThrough(m);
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

  /** Health pips under each living mech, and its statuses above, drawn over everything else. `place` puts them
   *  somewhere else: the 3D view gives each mech's feet and head line on screen. */
  drawHud(ctx: CanvasRenderingContext2D, place?: (m: MechVis) => { x: number; y: number; head: number } | null): void {
    for (const m of this.mechs.values()) {
      if (!m.visible || !m.alive || m.falling) continue;
      const at = place ? place(m) : { x: m.x, y: m.y - m.z, head: m.y - m.z - 40 };
      if (!at) continue;
      const maxHp = m.maxHp;
      // past ten, the pips run together into one bar
      const many = maxHp > 10;
      const w = many ? 41 : maxHp * 4 + 1, x = Math.round(at.x - w / 2), y = Math.round(at.y + 4);
      ctx.fillStyle = "#07060d";
      ctx.fillRect(x - 1, y - 1, w + 2, 5);
      if (many) {
        ctx.fillStyle = "#2a2638";
        ctx.fillRect(x + 1, y, 39, 3);
        const lit = m.hp > 0 ? Math.max(1, Math.round((39 * m.hp) / maxHp)) : 0;
        ctx.fillStyle = m.hp <= 1 ? "#ff3b30" : m.color;
        ctx.fillRect(x + 1, y, lit, 3);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + 1, y, lit, 1);
      }
      for (let i = 0; i < maxHp && !many; i++) {
        const on = i < m.hp;
        ctx.fillStyle = on ? (m.hp <= 1 ? "#ff3b30" : m.color) : "#2a2638";
        ctx.fillRect(x + 1 + i * 4, y, 3, 3);
        if (on) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(x + 1 + i * 4, y, 1, 1);
        }
      }
      // plating sits on the end of the bar
      for (let i = 0; i < m.status.plating; i++) {
        ctx.fillStyle = "#07060d";
        ctx.fillRect(x + w + 1 + i * 4, y - 1, 4, 5);
        ctx.fillStyle = "#9fe8ff";
        ctx.fillRect(x + w + 1 + i * 4, y, 3, 3);
      }
      const icons: [string[], string][] = [];
      if (m.status.charge) icons.push([ICON_CHARGE, Math.floor(this.time * 4) % 2 ? "#ffffff" : m.color]);
      if (m.status.marked) icons.push([ICON_MARK, "#ff3b30"]);
      if (m.status.jammed) icons.push([ICON_JAM, "#ffd23d"]);
      if (m.status.pinned) icons.push([ICON_PIN, "#d9c2ff"]);
      if (m.status.anchored) icons.push([ICON_ANCHOR, "#b9c8d8"]);
      // hand size: one small card per card held, under the Structure bar (public, so passes can be read)
      if (m.status.cards >= 0) {
        const n = m.status.cards;
        const cw = 4, gap = 1, cx0 = Math.round(at.x - (Math.max(1, n) * (cw + gap) - gap) / 2), cy = y + 6;
        if (n === 0) drawText(ctx, "0", at.x, cy, "#ff8a6a", { font: "mini", align: "center" });
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = "#07060d";
          ctx.fillRect(cx0 + i * (cw + gap) - 1, cy - 1, cw + 2, 7);
          ctx.fillStyle = m.status.recal > 0 && Math.floor(this.time * 10) % 2 ? "#9fd8ff" : n <= 1 ? "#ff8a6a" : "#d8d0f0";
          ctx.fillRect(cx0 + i * (cw + gap), cy, cw, 5);
        }
      }
      if (m.status.recal > 0) {
        // a RECALIBRATE's blue ring
        const r = 10 + (1 - m.status.recal) * 18;
        ctx.globalAlpha = Math.max(0, m.status.recal);
        ctx.strokeStyle = "#9fd8ff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(at.x, at.y, r, r * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const iy = Math.round(at.head);
      if (m.id === this.you) {
        // you are here
        const ax = Math.round(at.x), ay = iy - 12 - Math.round(Math.abs(Math.sin(this.time * 3)) * 3);
        ctx.fillStyle = "#07060d";
        for (let i = 0; i < 6; i++) ctx.fillRect(ax - 5 + i, ay - 1 + i, 11 - 2 * i, 2);
        ctx.fillStyle = "#ffffff";
        for (let i = 0; i < 4; i++) ctx.fillRect(ax - 3 + i, ay + i, 7 - 2 * i, 1);
      }
      icons.forEach(([rows, col], i) => {
        const ix = Math.round(at.x - (icons.length * 7) / 2 + i * 7);
        ctx.fillStyle = "#07060d";
        ctx.fillRect(ix - 1, iy - 1, 7, 7);
        ctx.fillStyle = col;
        rows.forEach((r, j) => [...r].forEach((c, k) => c === "#" && ctx.fillRect(ix + k, iy + j, 1, 1)));
      });
    }
  }
}

/** How solid a mech is drawn: half gone when it stands in front of a plate being aimed at. */
export const seeThrough = (m: MechVis, by = 0.55): number => 1 - by * m.fade;

const ICON_CHARGE = ["#####", ".###.", "..#..", ".###.", "#####"];
const ICON_MARK = [".###.", "#.#.#", "##.##", "#.#.#", ".###."];
const ICON_JAM = ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"];
const ICON_PIN = [".###.", ".###.", "#####", "..#..", "..#.."];
const ICON_ANCHOR = ["..#..", ".###.", "..#..", "#.#.#", ".###."];

export const DECK_CSS = DECK.map(toCss);
export const HAZARD_CSS = HAZARD.map(toCss);
