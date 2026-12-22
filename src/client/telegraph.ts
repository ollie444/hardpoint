// Plan telegraphs in the spirit of tactics games: what each action will do, drawn on the board in the pilot's
// colour, numbered by slot. Used for your own plan while planning, for everyone's at the reveal, and for every
// charging card (multi-AP cards are public while they wind up).

import {
  type Action,
  type AimCtx,
  type Hex,
  type MatchState,
  type Mech,
  type Board,
  boardOf,
  slotFrames,
  footprint,
  movePath,
  movesYou,
  playedCard,
  playedLevel,
  throwRange,
  costOf,
  CARDS,
  IDLE,
  key,
  step,
  dropsNow,
  type PushPath,
  type Plan,
} from "../engine";
import type { Scene } from "./scene";
import { mechSprite, lookOf } from "./scene";
import { MECH_OX, MECH_OY, HEX_W } from "./gfx/sprites";
import { drawText } from "./gfx/font";
import { mainPlate } from "./aim";

export interface PlanView {
  state: MatchState;
  mech: Mech;
  /** The plan, sanitized or a draft (nulls are empty slots). */
  plan: (Action | null)[];
  color: string;
  colorIndex: number;
  flip: boolean;
  /** Only draw this slot (0 or 1), or all when undefined. */
  only?: number;
  dim?: boolean;
  /** Draw only charges (a rival's public windup). */
  chargesOnly?: boolean;
}

interface Piece {
  slot: number;
  a: Action;
  from: Hex;
  /** What stretches its aim (moves earlier this round, Race Telemetry). */
  aim: AimCtx;
  /** A charge from last round going off in this slot. */
  charge: boolean;
  /** A multi-AP card starting here: where it lands. "next" means next round. */
  lands: number | "next" | null;
}

function pieces(p: PlanView): { b: Board; list: Piece[] } {
  const b = boardOf(p.state);
  const plan = [p.plan[0] ?? IDLE, p.plan[1] ?? IDLE, ...(p.plan[2] ? [p.plan[2]] : [])] as Plan;
  const frames = slotFrames(p.state, p.mech, plan);
  const list: Piece[] = [];
  // a HELLFIRE Mk II's third volley lands in the first slot, on top of what's planned there; everyone can see it
  const volley = p.mech.st.salvo;
  if (volley?.round === p.state.round && (p.only ?? 0) === 0) list.push({ slot: 0, a: { kind: "hellfire", targets: volley.tiles }, from: p.mech.pos, aim: {}, charge: true, lands: null });
  frames.forEach((f, k) => {
    if (p.only !== undefined && p.only !== k) return;
    if (f.held === "charge") {
      const ch = p.mech.st.charge;
      // shown once, in the slot it goes off
      if (ch && ch.slot === k) list.push({ slot: k, a: ch.action, from: p.mech.pos, aim: {}, charge: true, lands: null });
      return;
    }
    if (p.chargesOnly || !f.open) return;
    const a = plan[k];
    if (!a || a.kind === "idle" || a.kind === "wind" || !CARDS[a.kind] || CARDS[a.kind].phase === "instant") return;
    const cost = a.cost ?? costOf(p.mech, a.kind);
    const g = k + cost - 1;
    list.push({ slot: k, a, from: f.origin, aim: f.aim, charge: false, lands: cost > 1 ? (g <= 1 ? g : "next") : null });
  });
  // a charge that lands later this round, started last round, is also public on the board for everyone
  return { b, list };
}

/** Tile fills and rings for every plate the plan's cards cover. */
export function markPlan(scene: Scene, p: PlanView): void {
  const { b, list } = pieces(p);
  for (const pc of list) {
    for (const ar of footprint(b, p.mech, pc.a, pc.from, pc.aim)) {
      const k = key(ar.at);
      const prev = scene.marks.get(k);
      const strong = ar.dmg > 0;
      scene.marks.set(k, {
        ...prev,
        fill: p.color,
        fillAlpha: (p.dim ? 0.18 : 0.36) + (strong ? 0.08 : 0) + (pc.charge ? 0.1 : 0),
        ring: pc.charge ? "#ffffff" : p.color,
        ringAlpha: p.dim ? 0.5 : 1,
      });
    }
    // a move's path
    for (const h of movePath(b, p.mech, pc.a, pc.from)) {
      const k = key(h);
      const prev = scene.marks.get(k);
      if (!prev?.fill) scene.marks.set(k, { ...prev, ring: p.color, ringAlpha: p.dim ? 0.35 : 0.6 });
    }
  }
}

/** Where a telegraph is drawn: flat on the deck (paths, reticles, swings), standing in the air (ghosts, lobs,
 *  badges), or both at once on the flat view. */
export type PlanLayer = "ground" | "air" | "all";

/** Arrows, ghosts, reticles and slot badges, drawn over the scene. */
export function drawPlan(ctx: CanvasRenderingContext2D, scene: Scene, p: PlanView, layer: PlanLayer = "all"): void {
  const G = layer !== "air", A = layer !== "ground";
  const { b, list } = pieces(p);
  const t = scene.time;
  const alpha = p.dim ? 0.55 : 1;
  for (const pc of list) {
    const { a, from: o, slot } = pc;
    const card = playedCard(a);
    const def = CARDS[card];
    if (!def) continue;
    const from = scene.feet(o);
    const main = mainPlate(b, p.mech, a, o);
    const mp = scene.feet(main);
    ctx.globalAlpha = alpha;
    if (movesYou(p.mech, a)) {
      const path = movePath(b, p.mech, a, o);
      const end = path.length ? path[path.length - 1] : o;
      const e = scene.feet(end);
      // ghost of the mech where it will land
      if (A) {
        const ghost = mechSprite(p.colorIndex, "dash", lookOf(p.mech.kit));
        ctx.globalAlpha = 0.35 * alpha;
        const img = p.flip ? ghost.f : ghost.n;
        ctx.drawImage(img, Math.round(e.x - (p.flip ? ghost.buf.w - MECH_OX : MECH_OX)), Math.round(e.y - MECH_OY));
        ctx.globalAlpha = alpha;
      }
      if (def.tags.includes("teleport")) {
        // a dotted hop over everything in between
        if (A) arc(ctx, from.x, from.y - 6, e.x, e.y - 6, 22, p.color, t);
      } else if (G) {
        let at = o;
        for (const nx of path) {
          const A = scene.feet(at), B = scene.feet(nx);
          dottedLine(ctx, A.x, A.y - 4, B.x, B.y - 4, card === "ram" || card === "bulldoze" ? "#ff8a6a" : p.color, t);
          at = nx;
        }
        // Ram and Bulldoze keep going until they hit something
        if ((card === "ram" || card === "bulldoze") && a.dir !== undefined) {
          const n = (a.dist ?? 0) - path.length;
          for (let i = 1; i <= n; i++) {
            const A = scene.feet(step(o, a.dir, path.length + i - 1)), B = scene.feet(step(o, a.dir, path.length + i));
            dottedLine(ctx, A.x, A.y - 4, B.x, B.y - 4, "#ff8a6a", t);
          }
        }
        arrowHead(ctx, scene.feet(at).x, scene.feet(at).y - 4, from.x, from.y - 4, p.color);
      }
      if (A) badge(ctx, e.x + 8, e.y - 20, slot, p.color, pc);
    }
    if (def.phase === "strike" || def.phase === "effects") {
      const fx = def.fx;
      const targets = a.targets?.length ? a.targets : [main];
      if (fx === "shell") {
        // lob arcs from the shoulder pod
        for (const tg of targets) {
          const c = scene.feet(tg);
          const sx = from.x + (p.flip ? 6 : -6), sy = from.y - 24;
          ctx.fillStyle = p.color;
          for (let s = 0; s <= 20 && A; s++) {
            if ((s + Math.floor(t * 12)) % 3 === 0) continue;
            const k = s / 20;
            const x = sx + (c.x - sx) * k, y = sy + (c.y - 2 - sy) * k - Math.sin(k * Math.PI) * 26;
            ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
          }
          if (G) reticle(ctx, c.x, c.y - 2, p.color, t);
        }
      } else if (fx === "beam" && a.dir !== undefined) {
        const areas = footprint(b, p.mech, a, o, pc.aim);
        const last = areas.length ? scene.feet(areas[areas.length - 1].at) : mp;
        // on the flat view the beam runs at chest height; on the deck it runs along the plates it crosses
        if (layer === "all") dottedLine(ctx, from.x, from.y - 14, last.x, last.y - 6, p.color, t);
        else if (G) dottedLine(ctx, from.x, from.y - 4, last.x, last.y - 4, p.color, t);
      } else if (fx === "zap") {
        for (const tg of targets) {
          const c = scene.feet(tg);
          if (A) zigzag(ctx, from.x, from.y - 18, c.x, c.y - 4, p.color, t);
          if (G) reticle(ctx, c.x, c.y - 2, p.color, t);
        }
      } else if (fx === "slash" || fx === "throw") {
        if (G) swing(ctx, from.x, from.y, mp.x, mp.y, p.color);
        if (A && fx === "throw" && a.dir2 !== undefined) {
          const land = scene.feet(step(main, a.dir2, throwRange(playedLevel(p.mech, a))));
          arc(ctx, mp.x, mp.y - 6, land.x, land.y - 6, 18, p.color, t);
        }
      }
      if (A && !movesYou(p.mech, a)) badge(ctx, mp.x + 9, mp.y - 14, slot, p.color, pc);
    } else if (def.phase === "guard" && A) {
      shieldIcon(ctx, from.x + (p.flip ? -14 : 10), from.y - 30, p.color);
      if (!movesYou(p.mech, a)) badge(ctx, from.x + (p.flip ? -6 : 18), from.y - 34, slot, p.color, pc);
    }
    if (pc.charge && A) {
      // a charge everyone can see coming: a blinking warning over the target
      if (Math.floor(t * 4) % 2) drawText(ctx, "!", mp.x, mp.y - 30, "#ffffff", { align: "center", outline: "#07060d" });
    }
    ctx.globalAlpha = 1;
  }
}

/** An outline where a plate would be: a choice that lands in the drop. */
export function ghostPlate(ctx: CanvasRenderingContext2D, scene: Scene, h: Hex, color: string, alpha: number, filled = false): void {
  const p = scene.hexToScreen(h);
  const x0 = Math.round(p.x - HEX_W / 2), y0 = Math.round(p.y - 9);
  const pts: [number, number][] = [[0, 9], [8, 0], [24, 0], [32, 9], [24, 18], [8, 18], [0, 9]];
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    for (let s = 0; s <= n; s += 2) ctx.fillRect(x0 + Math.round(ax + ((bx - ax) * s) / n), y0 + Math.round(ay + ((by - ay) * s) / n), 1, 1);
  }
  if (filled) {
    ctx.globalAlpha = alpha * 0.35;
    ctx.fillRect(x0 + 8, y0 + 4, 16, 10);
  }
  ctx.globalAlpha = 1;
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

function arc(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, h: number, color: string, t: number): void {
  ctx.fillStyle = color;
  for (let s = 0; s <= 24; s++) {
    if ((s + Math.floor(t * 12)) % 3 === 0) continue;
    const k = s / 24;
    ctx.fillRect(Math.round(x0 + (x1 - x0) * k), Math.round(y0 + (y1 - y0) * k - Math.sin(k * Math.PI) * h), 2, 1);
  }
}

function zigzag(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, t: number): void {
  const n = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3));
  const nx = -(y1 - y0), ny = x1 - x0, len = Math.hypot(nx, ny) || 1;
  const flick = Math.floor(t * 10);
  for (let s = 0; s <= n; s++) {
    const k = s / n;
    const off = ((s + flick) % 2 ? 1.5 : -1.5) * Math.sin(k * Math.PI);
    ctx.fillStyle = s % 3 ? color : "#ffffff";
    ctx.fillRect(Math.round(x0 + (x1 - x0) * k + (nx / len) * off), Math.round(y0 + (y1 - y0) * k + (ny / len) * off), 1, 1);
  }
}

function swing(ctx: CanvasRenderingContext2D, fx: number, fy: number, cx: number, cy: number, color: string): void {
  const ang = Math.atan2(cy - fy, cx - fx);
  ctx.fillStyle = color;
  for (let k = -10; k <= 10; k++) {
    const aa = ang + (k / 10) * 1.1;
    const r = 18;
    const x = Math.round(fx + Math.cos(aa) * r), y = Math.round(fy - 6 + Math.sin(aa) * r * 0.65);
    ctx.fillRect(x, y, 2, 1);
    if (Math.abs(k) < 8) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y - 1, 1, 1);
      ctx.fillStyle = color;
    }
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

/** A slot number. Multi-AP cards show where they land ("1>2", "2>N"); charges from last round blink white. */
export function badge(ctx: CanvasRenderingContext2D, x: number, y: number, slot: number, color: string, pc?: { lands: number | "next" | null; charge: boolean }): void {
  x = Math.round(x);
  y = Math.round(y);
  const text = pc?.lands !== undefined && pc?.lands !== null ? `${slot + 1}>${pc.lands === "next" ? "N" : pc.lands + 1}` : slot === 2 ? "+" : String(slot + 1);
  const w = text.length * 4 + 1;
  ctx.fillStyle = "#07060d";
  ctx.fillRect(x - 1, y - 1, w + 2, 9);
  ctx.fillStyle = pc?.charge ? "#ffffff" : color;
  ctx.fillRect(x, y, w, 7);
  drawText(ctx, text, x + 1, y + 1, "#07060d", { font: "mini" });
}

const PUSH_GOLD = "#ffd23d";
const CRASH_RED = "#ff8a6a";

/** Where PUSHes would send whoever they hit: an arrow over the plates, and in the air what waits at the end of it.
 *  A plate with nobody on it (yet) gets only a faint arrow. */
export function drawPushes(ctx: CanvasRenderingContext2D, scene: Scene, paths: PushPath[], layer: PlanLayer = "all"): void {
  const G = layer !== "air";
  for (const p of paths) {
    const from = scene.feet(p.from), to = scene.feet(p.path.length ? p.at : step(p.from, p.dir));
    const color = p.end === "falls" ? PUSH_GOLD : p.end === "crash" ? CRASH_RED : "#ffffff";
    const strong = p.id !== null;
    if (G) {
      ctx.globalAlpha = strong ? 1 : 0.4;
      const k = p.path.length || p.end !== "crash" ? 1 : 0.55;
      const ex = from.x + (to.x - from.x) * k, ey = from.y + (to.y - from.y) * k;
      dottedLine(ctx, from.x, from.y - 4, ex, ey - 4, color, scene.time);
      arrowHead(ctx, ex, ey - 4, from.x, from.y - 4, color);
    }
    if (p.end === "falls") ghostPlate(ctx, scene, p.at, color, strong ? 0.9 : 0.35);
    ctx.globalAlpha = 1;
  }
}

/** What a push does to whoever is there now, in a word to float over the plate it ends on (nothing for a plain shove). */
export function pushWord(p: PushPath, state: MatchState): { at: Hex; text: string; color: string } | null {
  if (p.id === null) return null;
  const at = p.path.length ? p.at : step(p.from, p.dir);
  if (p.end === "falls") return { at, text: "RING-OUT!", color: PUSH_GOLD };
  if (p.end === "crash") return { at, text: "CRASH", color: CRASH_RED };
  if (p.railed) return { at: p.at, text: "RAILS HOLD", color: "#ffffff" };
  return dropsNow(state, p.at) ? { at, text: "PLATE DROPS", color: PUSH_GOLD } : null;
}
