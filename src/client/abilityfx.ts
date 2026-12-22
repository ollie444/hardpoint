// A signature animation for every ability: each card moves, strikes or guards in its own way, and the passives and
// statuses that show in a round get a flourish of their own. The replay player (player.ts) asks this module how to
// play a card; everything here is pure show on the scene (transients, particles and pixelfx), so it changes nothing
// the rules decide and a seek can skip it.
//
// Timing: an attack's blow lands at `land` seconds into its strike beat (the hits beat follows straight after), so
// each animation builds up to that moment and the follow-through runs on into the hits.

import { type Hex, type Strike, type CardId, step, ring, CARDS } from "../engine";
import type { Scene, MechVis, Transient } from "./scene";
import type { Juice } from "./juice";
import { sfx } from "./audio";
import { mechSprite, visLook } from "./scene";
import { MECH_OX, MECH_OY, DECK } from "./gfx/sprites";
import { toCss } from "./gfx/pix";

export interface FxHost {
  scene: Scene;
  /** The juice playing now (a seek swaps in a silent one). */
  juice(): Juice;
}

type P = { x: number; y: number };

const WHITE = "#ffffff";
const YELLOW = "#ffd23d";
const AMBER = "#ffc23d";
const HOT = "#ff8a2a";
const RED = "#ff3b30";
const BLOOD = "#c0182a";
const CYAN = "#9fd8ff";
const ICE = "#9fe8ff";
const GREEN = "#5bff8a";
const MINT = "#8affc4";
const VIOLET = "#d9c2ff";
const STEELC = "#b9c8d8";
const INKC = "#07060d";
const SMOKE = "#3c3650";
const DEBRIS = [toCss(DECK[3]), toCss(DECK[2]), toCss(DECK[1])];
const DUST = ["#8a7a64", "#6a5e50", "#4a4038"];

const ease = {
  outCubic: (k: number) => 1 - Math.pow(1 - k, 3),
  inQuad: (k: number) => k * k,
  inOutQuad: (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
  outBack: (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2),
};
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** One strike's animation inside its beat. */
export interface StrikeAnim {
  /** Seconds the beat should last for this strike (the blow lands at `land`). */
  dur: number;
  land: number;
  start(): void;
  /** `t`: seconds since the beat started. */
  update(t: number): void;
}

/** How a walker or a jumper moves this beat. */
export interface MoveStyle {
  /** Seconds a walking tick takes (the slowest mover sets the beat). */
  dur: number;
  start?(m: MechVis, from: P, to: P): void;
  /** Places the mech for progress k (0..1) between `from` and `to`. */
  update(m: MechVis, from: P, to: P, k: number, dt: number): void;
  end?(m: MechVis, to: P): void;
}

export class AbilityFx {
  constructor(private host: FxHost) {}

  private get scene(): Scene {
    return this.host.scene;
  }
  private get juice(): Juice {
    return this.host.juice();
  }
  private get parts() {
    return this.host.scene.particles;
  }
  private feet(h: Hex): P {
    return this.scene.feet(h);
  }

  // ------------------------------------------------------------------------------------------- drawing kit

  /** A short-lived drawing, `draw(ctx, t, k)` with k = t / dur. */
  private tr(dur: number, draw: (ctx: CanvasRenderingContext2D, t: number, k: number) => void, sortY?: number, tick?: (t: number, dt: number) => void): void {
    let t = 0;
    const tr: Transient = {
      sortY,
      update: (dt) => {
        t += dt;
        tick?.(t, dt);
        return t < dur;
      },
      draw: (ctx) => draw(ctx, t, clamp01(t / dur)),
    };
    this.scene.transients.push(tr);
  }

  /** A pixel line, `w` wide. */
  private static line(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, w = 1): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
    const o = Math.floor(w / 2);
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      ctx.fillRect(Math.round(ax + (bx - ax) * k) - o, Math.round(ay + (by - ay) * k) - o, w, w);
    }
  }

  /** A jagged bolt from a to b (new jags every frame). */
  private static bolt(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, jag = 4): void {
    const n = Math.max(3, Math.round(Math.hypot(bx - ax, by - ay) / 5));
    let px = ax, py = ay;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      const x = i === n ? bx : ax + (bx - ax) * k + (Math.random() - 0.5) * jag * 2;
      const y = i === n ? by : ay + (by - ay) * k + (Math.random() - 0.5) * jag * 2;
      AbilityFx.line(ctx, px, py, x, y, 1);
      px = x;
      py = y;
    }
  }

  /** An ellipse outline of dots (the deck's perspective squashes circles to 0.6). */
  private static ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, squash = 0.6, every = 1, from = 0, to = Math.PI * 2): void {
    const n = Math.max(10, Math.round(r * 4));
    for (let i = 0; i < n; i += every) {
      const a = from + ((to - from) * i) / n;
      ctx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * squash), 1, 1);
    }
  }

  private muzzle(m: MechVis): P {
    return { x: m.x + (m.flip ? -8 : 8), y: m.y - 16 - m.z };
  }
  private chest(m: MechVis): P {
    return { x: m.x, y: m.y - 14 - m.z };
  }
  /** Where a shot meets a plate: a little above its middle, where a mech's body would be. */
  private aimAt(h: Hex): P {
    const p = this.feet(h);
    return { x: p.x, y: p.y - 8 };
  }
  private ghost(m: MechVis, life = 0.2, alpha = 1): void {
    const set = mechSprite(m.colorIndex, m.pose, visLook(m));
    this.parts.ghost(m.flip ? set.wf : set.wn, m.x, m.y - m.z, m.flip ? set.buf.w - MECH_OX : MECH_OX, MECH_OY, life * alpha);
  }
  /** An after-image in the mech's own colours (the white one reads as a flash; this one as a copy). */
  private echo(m: MechVis, life = 0.35, alpha = 0.5, at?: P): void {
    const set = mechSprite(m.colorIndex, m.pose, visLook(m));
    const img = m.flip ? set.f : set.n;
    const ox = m.flip ? set.buf.w - MECH_OX : MECH_OX;
    const x = at?.x ?? m.x, y = at?.y ?? m.y - m.z;
    this.tr(life, (ctx, _t, k) => {
      ctx.globalAlpha = alpha * (1 - k);
      ctx.drawImage(img, Math.round(x - ox), Math.round(y - MECH_OY));
      ctx.globalAlpha = 1;
    }, y - 0.5);
  }
  private dust(x: number, y: number, n = 4, rise = 8): void {
    this.parts.smoke(x, y, n, "#5a5048", rise);
  }
  private flashTile(h: Hex, amount = 0.9): void {
    const t = this.scene.tiles.get(`${h.q},${h.r}`);
    if (t) t.flash = Math.max(t.flash, amount);
  }

  /** A slash: a crescent of light swept from a0 to a1 around (cx, cy), radius r. */
  private crescent(cx: number, cy: number, a0: number, a1: number, r: number, color: string, opts: { dur?: number; sweep?: number; thick?: number; squash?: number; sortY?: number } = {}): void {
    const D = opts.dur ?? 0.24, sweep = opts.sweep ?? 0.11, thick = opts.thick ?? 5, sq = opts.squash ?? 0.65;
    this.tr(D, (ctx, t) => {
      const k = ease.outCubic(clamp01(t / sweep));
      const fade = t > sweep ? 1 - (t - sweep) / (D - sweep) : 1;
      const head = a0 + (a1 - a0) * k;
      const n = Math.max(24, Math.round(Math.abs(a1 - a0) * r));
      for (let s = 0; s <= n; s++) {
        const u = s / n;
        const a = a0 + (head - a0) * u;
        const th = Math.round(1 + u * thick * fade);
        for (let q = 0; q < th; q++) {
          const rr = r - q;
          ctx.fillStyle = q === 0 || u > 0.85 ? WHITE : color;
          ctx.globalAlpha = Math.max(0, fade) * (0.35 + u * 0.65);
          ctx.fillRect(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr * sq), 1, 1);
        }
      }
      ctx.globalAlpha = 1;
    }, opts.sortY);
  }

  /** A thrust: a spear of light from a toward b that snaps out and back. */
  private thrust(a: P, b: P, color: string, w = 3, dur = 0.16): void {
    this.tr(dur, (ctx, _t, k) => {
      const reach = k < 0.35 ? ease.outCubic(k / 0.35) : 1;
      const fade = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
      const ex = a.x + (b.x - a.x) * reach, ey = a.y + (b.y - a.y) * reach;
      ctx.globalAlpha = fade;
      ctx.fillStyle = color;
      AbilityFx.line(ctx, a.x, a.y, ex, ey, w);
      ctx.fillStyle = WHITE;
      AbilityFx.line(ctx, a.x + (ex - a.x) * 0.4, a.y + (ey - a.y) * 0.4, ex, ey, 1);
      ctx.fillRect(Math.round(ex) - 2, Math.round(ey) - 2, 4, 4);
      ctx.globalAlpha = 1;
    });
  }

  /** A straight tracer round, fast. */
  private tracer(a: P, b: P, color: string, flight = 0.09, onHit?: () => void): void {
    let hit = false;
    this.tr(flight + 0.06, (ctx, t) => {
      const k = clamp01(t / flight), k0 = clamp01((t - 0.035) / flight);
      ctx.fillStyle = color;
      AbilityFx.line(ctx, a.x + (b.x - a.x) * k0, a.y + (b.y - a.y) * k0, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, 1);
      ctx.fillStyle = WHITE;
      if (k < 1) ctx.fillRect(Math.round(a.x + (b.x - a.x) * k) - 1, Math.round(a.y + (b.y - a.y) * k), 2, 1);
    }, undefined, (t) => {
      if (!hit && t >= flight) {
        hit = true;
        onHit?.();
      }
    });
    this.parts.sparks(a.x, a.y, 3, YELLOW, 50, Math.atan2(b.y - a.y, b.x - a.x), 0.8);
  }

  /** Something thrown on an arc: a rocket, a shell, a bomb or a mine. */
  private lob(a: P, b: P, flight: number, height: number, kind: "rocket" | "shell" | "bomb" | "mine" | "fireball", color: string, onLand?: () => void): void {
    const pos = (k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * height });
    let landed = false;
    this.tr(flight, (ctx, t) => {
      const k = clamp01(t / flight);
      const p = pos(k), q = pos(Math.max(0, k - 0.04));
      const x = Math.round(p.x), y = Math.round(p.y);
      switch (kind) {
        case "rocket":
        case "fireball":
          ctx.fillStyle = WHITE;
          ctx.fillRect(x - 1, y - 1, 3, 3);
          ctx.fillStyle = kind === "fireball" ? HOT : color;
          ctx.fillRect(Math.round(q.x), Math.round(q.y), 2, 2);
          break;
        case "shell":
          ctx.fillStyle = INKC;
          ctx.fillRect(x - 2, y - 2, 4, 4);
          ctx.fillStyle = "#cfc6b8";
          ctx.fillRect(x - 1, y - 1, 2, 2);
          break;
        case "bomb": {
          ctx.fillStyle = INKC;
          ctx.fillRect(x - 3, y - 3, 7, 7);
          ctx.fillStyle = "#4a4458";
          ctx.fillRect(x - 2, y - 2, 5, 5);
          ctx.fillStyle = "#8a83a8";
          ctx.fillRect(x - 1, y - 2, 2, 1);
          ctx.fillStyle = Math.floor(t * 16) % 2 ? RED : WHITE;
          ctx.fillRect(x, y - 4, 1, 1);
          break;
        }
        case "mine":
          ctx.fillStyle = INKC;
          ctx.fillRect(x - 3, y - 2, 7, 4);
          ctx.fillStyle = color;
          ctx.fillRect(x - 2, y - 1, 5, 2);
          ctx.fillStyle = Math.floor(t * 20) % 2 ? RED : WHITE;
          ctx.fillRect(x, y - 2, 1, 1);
          break;
      }
    }, undefined, (t) => {
      const k = clamp01(t / flight);
      const p = pos(k), q = pos(Math.max(0, k - 0.05));
      if (kind === "rocket" || kind === "fireball") {
        this.parts.flame(p.x - (p.x - q.x) * 0.5, p.y - (p.y - q.y) * 0.5, (q.x - p.x) * 8, (q.y - p.y) * 8, kind === "fireball" ? HOT : color);
        if (Math.random() < 0.6) this.parts.smoke(q.x, q.y, 1, SMOKE, 4);
      } else if (kind === "shell" && Math.random() < 0.3) this.parts.smoke(q.x, q.y, 1, SMOKE, 2);
      if (!landed && t >= flight) {
        landed = true;
        onLand?.();
      }
    });
  }

  /** A shell falling straight out of the sky onto a plate, with a reticle on the plate as it comes. */
  private skyfall(h: Hex, delay: number, flight: number, color: string, size: number, onLand?: () => void): void {
    const b = this.feet(h);
    const a = { x: b.x + 14, y: b.y - 150 };
    let landed = false;
    this.tr(delay + flight, (ctx, t) => {
      const lead = clamp01(t / (delay + flight));
      // the reticle closes in on the plate
      const r = 12 - 7 * lead;
      ctx.fillStyle = Math.floor(t * 14) % 2 ? RED : color;
      AbilityFx.ellipse(ctx, b.x, b.y, r, 0.55, 2);
      ctx.fillRect(Math.round(b.x), Math.round(b.y), 1, 1);
      if (t < delay) return;
      const k = ease.inQuad(clamp01((t - delay) / flight));
      const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - 2 - a.y) * k;
      ctx.fillStyle = color;
      AbilityFx.line(ctx, x + 3, y - 12, x, y, 1);
      ctx.fillStyle = WHITE;
      ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
    }, b.y + 30, (t) => {
      if (!landed && t >= delay + flight) {
        landed = true;
        onLand?.();
      }
    });
  }

  /** A blast on a plate: the shared explosion for shells, bombs and rockets. */
  private blast(h: Hex, size: number, color = AMBER): void {
    const p = this.feet(h);
    this.scene.fx.spawn("smallExplosion", { x: Math.round(p.x), y: Math.round(p.y), size });
    this.parts.ring(p.x, p.y, color, 90 + size * 80, 0.3, 4);
    this.parts.debris(p.x, p.y, Math.round(3 + size * 8), DEBRIS);
    this.flashTile(h);
  }

  /** A beam from a to b, `w` wide, holding for `dur`. */
  private beamLine(a: P, b: P, color: string, w: number, dur: number): void {
    this.tr(dur, (ctx, t, k) => {
      const ww = Math.max(1, Math.round(w * (1 - k * 0.8)));
      ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      ctx.fillStyle = color;
      AbilityFx.line(ctx, a.x, a.y, b.x, b.y, ww + 2);
      ctx.fillStyle = WHITE;
      AbilityFx.line(ctx, a.x, a.y, b.x, b.y, ww);
      // a ripple running down it
      const n = Math.hypot(b.x - a.x, b.y - a.y);
      for (let s = (t * 300) % 12; s < n; s += 12) {
        const u = s / n;
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(a.x + (b.x - a.x) * u) - 1, Math.round(a.y + (b.y - a.y) * u) - 2 - ww, 3, 1);
        ctx.fillRect(Math.round(a.x + (b.x - a.x) * u) - 1, Math.round(a.y + (b.y - a.y) * u) + 1 + ww, 3, 1);
      }
      ctx.globalAlpha = 1;
    });
  }

  /** Speed lines streaming off a mech, opposite to where it heads. */
  private speedLines(m: MechVis, dx: number, dy: number, color: string, n = 2): void {
    const len = Math.hypot(dx, dy) || 1;
    const ux = -dx / len, uy = -dy / len;
    for (let i = 0; i < n; i++) {
      const ox = rnd(-6, 6), oy = rnd(-26, -2);
      const x0 = m.x + ox, y0 = m.y + oy - m.z;
      const L = rnd(8, 16);
      this.tr(0.12, (ctx, _t, k) => {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = color;
        AbilityFx.line(ctx, x0 + ux * 6, y0 + uy * 6, x0 + ux * (6 + L), y0 + uy * (6 + L), 1);
        ctx.globalAlpha = 1;
      });
    }
  }

  // ------------------------------------------------------------------------------------------- moves

  /** How a card walks (one plate a tick). Cards not listed dash. */
  walkStyle(card: CardId | undefined): MoveStyle {
    switch (card) {
      case "step":
        return this.styleStep(false);
      case "lurch":
        return this.styleLurch();
      case "quickstep":
        return this.styleQuick();
      case "bulldoze":
      case "shoulder":
        return this.styleBarge();
      case "ram":
        return this.styleRam();
      case "zipline":
        return this.styleZip();
      case "strafe":
      case "scoot":
        return this.styleSkate(card === "scoot");
      case undefined:
        return this.stylePushed();
      default:
        return this.styleDash();
    }
  }

  /** Pushed along by someone else (BARGE's victims): no thrusters, just a scrape. */
  private stylePushed(): MoveStyle {
    return {
      dur: 0.22,
      update: (m, A, B, k) => {
        const kk = ease.outCubic(k);
        m.x = A.x + (B.x - A.x) * kk;
        m.y = A.y + (B.y - A.y) * kk;
        m.z = 0;
        if (Math.random() < 0.4) this.parts.sparks(m.x, m.y - 1, 1, YELLOW, 30);
      },
    };
  }

  /** DASH (and the default): thrusters and after-images. */
  private styleDash(): MoveStyle {
    let ghostT = 0;
    return {
      dur: 0.22,
      start: (m) => {
        m.pose = "dash";
        m.poseHold = 0.5;
      },
      update: (m, A, B, k, dt) => {
        const kk = ease.outCubic(k);
        m.x = A.x + (B.x - A.x) * kk;
        m.y = A.y + (B.y - A.y) * kk;
        m.z = Math.sin(Math.min(1, kk) * Math.PI) * 3;
        const back = m.flip ? 1 : -1;
        this.parts.flame(m.x + back * 9, m.y - 12 - m.z, back * 60, 10, m.color);
        ghostT += dt;
        if (ghostT > 0.035) {
          ghostT = 0;
          this.ghost(m, 0.18);
        }
      },
    };
  }

  /** STEP: two stomping footfalls with a puff of dust at each. */
  private styleStep(heavy: boolean): MoveStyle {
    let feet = 0;
    return {
      dur: 0.3,
      start: (m) => {
        m.pose = "idle1";
        m.poseHold = 0.4;
      },
      update: (m, A, B, k) => {
        const kk = ease.inOutQuad(k);
        m.x = A.x + (B.x - A.x) * kk;
        m.y = A.y + (B.y - A.y) * kk;
        m.z = Math.abs(Math.sin(k * Math.PI * 2)) * (heavy ? 1 : 3);
        m.pose = k < 0.5 ? "idle1" : "idle0";
        const f = k >= 0.98 ? 2 : k >= 0.5 ? 1 : 0;
        if (f > feet) {
          feet = f;
          this.dust(m.x, m.y, 2, 6);
          if (f === 2) sfx.clank();
        }
      },
    };
  }

  /** LURCH: a lopsided stagger, sparking from a bad joint. */
  private styleLurch(): MoveStyle {
    return {
      dur: 0.42,
      start: (m) => {
        m.pose = "hit";
        m.poseHold = 0.5;
        this.parts.sparks(m.x, m.y - 10, 6, YELLOW, 60);
      },
      update: (m, A, B, k) => {
        // a halting step: most of the way, a hitch, then the rest
        const kk = k < 0.6 ? ease.outCubic(k / 0.6) * 0.7 : 0.7 + ease.inQuad((k - 0.6) / 0.4) * 0.3;
        const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
        const wob = Math.sin(k * Math.PI * 3) * 2.5;
        m.x = A.x + dx * kk + (-dy / len) * wob;
        m.y = A.y + dy * kk + (dx / len) * wob * 0.6;
        m.z = Math.abs(Math.sin(k * Math.PI * 1.5)) * 2;
        m.jitter = 0.05;
        if (Math.random() < 0.25) this.parts.sparks(m.x + rnd(-4, 4), m.y - 6, 1, YELLOW, 40);
        if (Math.random() < 0.15) this.parts.smoke(m.x, m.y - 14, 1, SMOKE, 10);
      },
      end: (m) => {
        this.dust(m.x, m.y, 3, 6);
        sfx.clank();
      },
    };
  }

  /** QUICKSTEP: a blur. There and already set, with a yellow FAST streak. */
  private styleQuick(): MoveStyle {
    let n = 0;
    return {
      dur: 0.16,
      start: (m, A, B) => {
        m.pose = "dash";
        m.poseHold = 0.35;
        this.echo(m, 0.3, 0.45);
        this.speedLines(m, B.x - A.x, B.y - A.y, YELLOW, 5);
      },
      update: (m, A, B, k) => {
        const kk = clamp01(k / 0.45);
        m.x = A.x + (B.x - A.x) * ease.outCubic(kk);
        m.y = A.y + (B.y - A.y) * ease.outCubic(kk);
        m.z = 0;
        if (n++ % 2 === 0) this.ghost(m, 0.14);
        if (kk < 1) this.speedLines(m, B.x - A.x, B.y - A.y, n % 3 ? WHITE : YELLOW, 1);
      },
      end: (m) => {
        this.parts.sparks(m.x, m.y - 2, 5, YELLOW, 70, -Math.PI / 2, 2.4);
      },
    };
  }

  /** BARGE: shoulder down, a heavy trudge that shakes the deck. */
  private styleBarge(): MoveStyle {
    return {
      dur: 0.3,
      start: (m) => {
        m.pose = "brace";
        m.poseHold = 0.6;
        this.juice.shake(0.18);
        sfx.shove();
      },
      update: (m, A, B, k) => {
        const kk = ease.inOutQuad(k);
        m.x = A.x + (B.x - A.x) * kk;
        m.y = A.y + (B.y - A.y) * kk;
        m.z = 0;
        const fwd = Math.sign(B.x - A.x) || (m.flip ? -1 : 1);
        if (Math.random() < 0.5) this.parts.smoke(m.x - fwd * 6, m.y, 1, "#5a5048", 6);
        if (Math.random() < 0.3) this.parts.debris(m.x + fwd * 8, m.y - 2, 1, DUST, undefined, 30);
      },
      end: (m) => this.dust(m.x, m.y, 3, 5),
    };
  }

  /** RECKLESS RAM: the furnace opens up. Fire, embers and a deck that shakes under it. */
  private styleRam(): MoveStyle {
    let ghostT = 0;
    return {
      dur: 0.2,
      start: (m, A, B) => {
        m.pose = "dash";
        m.poseHold = 0.5;
        this.juice.shake(0.2);
        this.speedLines(m, B.x - A.x, B.y - A.y, HOT, 4);
      },
      update: (m, A, B, k, dt) => {
        const kk = ease.inQuad(k) * 0.4 + k * 0.6;
        m.x = A.x + (B.x - A.x) * kk;
        m.y = A.y + (B.y - A.y) * kk;
        m.z = 1;
        const back = m.flip ? 1 : -1;
        for (let i = 0; i < 3; i++) this.parts.flame(m.x + back * rnd(6, 12), m.y - rnd(6, 20), back * 90, rnd(-10, 10), HOT);
        if (Math.random() < 0.5) this.parts.embers(m.x + back * 8, m.y - 10, 1, HOT);
        ghostT += dt;
        if (ghostT > 0.03) {
          ghostT = 0;
          this.ghost(m, 0.2);
        }
        this.speedLines(m, B.x - A.x, B.y - A.y, k % 0.2 < 0.1 ? HOT : WHITE, 1);
      },
    };
  }

  /** GRAPPLE HOOK: fire a line to the far plate, then reel in along it, feet off the deck. */
  private styleZip(): MoveStyle {
    return {
      dur: 0.16,
      start: (m) => {
        m.pose = "fire";
        m.poseHold = 0.4;
      },
      update: (m, A, B, k) => {
        const kk = ease.inOutQuad(k);
        m.x = A.x + (B.x - A.x) * kk;
        m.y = A.y + (B.y - A.y) * kk;
        m.z = 5;
        if (Math.random() < 0.4) this.parts.sparks(m.x, m.y - 20, 1, WHITE, 30);
      },
      end: (m) => {
        m.z = 0;
      },
    };
  }

  /** The hook's line, from the mech to where it bit, while the mech reels in (until `held()` goes false). */
  zipLine(m: MechVis, to: Hex, held: () => boolean): void {
    const B = this.feet(to);
    const anchor = { x: B.x, y: B.y - 14 };
    let shot = 0;
    sfx.launch();
    const tr: Transient = {
      update: (dt) => {
        shot += dt;
        if (!held() && shot > 0.1) {
          // the hook lets go: a spark where it bit
          this.parts.sparks(anchor.x, anchor.y, 6, WHITE, 70);
          return false;
        }
        return shot < 3 && this.scene.mechs.get(m.id) === m;
      },
      draw: (ctx) => {
        const a = { x: m.x + (m.flip ? -7 : 7), y: m.y - 18 - m.z };
        const k = clamp01(shot / 0.08);
        const ex = a.x + (anchor.x - a.x) * k, ey = a.y + (anchor.y - a.y) * k;
        ctx.fillStyle = "#8a83a8";
        AbilityFx.line(ctx, a.x, a.y + 1, ex, ey + 1, 1);
        ctx.fillStyle = STEELC;
        AbilityFx.line(ctx, a.x, a.y, ex, ey, 1);
        // the claw
        ctx.fillStyle = WHITE;
        ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 2, 3, 1);
        ctx.fillRect(Math.round(ex) - 2, Math.round(ey) - 1, 1, 3);
        ctx.fillRect(Math.round(ex) + 2, Math.round(ey) - 1, 1, 3);
      },
    };
    this.scene.transients.push(tr);
    this.parts.sparks(anchor.x, anchor.y, 4, WHITE, 60);
  }

  /** STRAFE and SHOOT AND SCOOT: a low skate on side jets. */
  private styleSkate(back: boolean): MoveStyle {
    return {
      dur: 0.2,
      start: (m) => {
        m.pose = back ? "fire" : "dash";
        m.poseHold = 0.4;
      },
      update: (m, A, B, k) => {
        const kk = ease.outCubic(k);
        m.x = A.x + (B.x - A.x) * kk;
        m.y = A.y + (B.y - A.y) * kk;
        m.z = 2;
        this.parts.flame(m.x - 5, m.y - 3, -20, 30, m.color);
        this.parts.flame(m.x + 5, m.y - 3, 20, 30, m.color);
        if (Math.random() < 0.4) this.parts.smoke(m.x, m.y, 1, SMOKE, 4);
      },
      end: (m) => {
        m.z = 0;
      },
    };
  }

  /** How a card jumps (from one plate straight to another). */
  jumpStyle(card: CardId | undefined): MoveStyle {
    switch (card) {
      case "leap":
        return this.styleLeap();
      case "flutter":
        return this.styleLand();
      case "passcut":
        return this.styleIai();
      case "trance":
        return this.stylePhantom();
      default:
        return this.styleBlink();
    }
  }

  /** TELEPORT (and the default): the mech breaks into scanlines and pixels, and builds back up on the far plate. */
  private styleBlink(): MoveStyle {
    let placed = false;
    return {
      dur: 0.5,
      start: (m) => {
        sfx.dash();
        this.glitch(m, m.x, m.y, false);
      },
      update: (m, _A, B, k) => {
        if (k < 0.4) {
          m.alpha = 1 - k / 0.4;
          m.jitter = 0.05;
        } else {
          if (!placed) {
            placed = true;
            m.x = B.x;
            m.y = B.y;
            m.z = 0;
            this.glitch(m, B.x, B.y, true);
          }
          m.alpha = Math.min(1, (k - 0.4) / 0.4);
        }
      },
      end: (m) => {
        m.alpha = 1;
      },
    };
  }

  /** Scanlines and pixel motes: breaking up (`in` false) or building back (true). */
  private glitch(m: MechVis, x: number, y: number, inward: boolean): void {
    const color = m.color;
    const bits = Array.from({ length: 22 }, () => ({ x: rnd(-10, 10), y: rnd(-30, 0), vx: rnd(-40, 40), vy: rnd(-50, 10) }));
    this.tr(0.3, (ctx, t, k) => {
      // horizontal slices of light, sliding
      for (let i = 0; i < 6; i++) {
        const yy = Math.round(y - 4 - i * 5);
        const w = Math.round((inward ? 1 - k : k) * 14 + 4);
        const off = Math.round(Math.sin(t * 60 + i * 2) * 4);
        ctx.globalAlpha = 0.85 * (1 - k * 0.6);
        ctx.fillStyle = i % 2 ? color : CYAN;
        ctx.fillRect(Math.round(x - w / 2 + off), yy, w, 1);
      }
      for (const b of bits) {
        const kk = inward ? 1 - k : k;
        ctx.fillStyle = Math.random() < 0.3 ? WHITE : color;
        ctx.fillRect(Math.round(x + b.x + b.vx * kk * 0.3), Math.round(y + b.y + b.vy * kk * 0.3), 1, 1);
      }
      ctx.globalAlpha = 1;
    }, y + 1);
    this.parts.ring(x, y - 10, CYAN, 70, 0.25, inward ? 18 : 3);
    this.parts.ring(x, y, color, 60, 0.3, 3);
  }

  /** LEAP: a crouch, a high arc and a landing that thumps the deck. */
  private styleLeap(): MoveStyle {
    let off = false, down = false, ghostT = 0;
    return {
      dur: 0.6,
      start: (m) => {
        m.pose = "windup";
        m.poseHold = 0.2;
      },
      update: (m, A, B, k, dt) => {
        if (k < 0.18) {
          // the crouch
          m.x = A.x;
          m.y = A.y;
          m.z = -1;
          return;
        }
        if (!off) {
          off = true;
          m.pose = "dash";
          m.poseHold = 0.5;
          sfx.dash();
          this.dust(A.x, A.y, 5, 10);
          this.parts.ring(A.x, A.y, "#8a7a64", 70, 0.25, 4);
          for (let i = 0; i < 6; i++) this.parts.flame(A.x + rnd(-5, 5), A.y - 2, rnd(-20, 20), 40, m.color);
        }
        const kk = (k - 0.18) / 0.82;
        const e = ease.inOutQuad(kk);
        m.x = A.x + (B.x - A.x) * e;
        m.y = A.y + (B.y - A.y) * e;
        m.z = Math.sin(kk * Math.PI) * 30;
        if (kk < 0.4) this.parts.flame(m.x, m.y - m.z - 2, rnd(-10, 10), 70, m.color);
        ghostT += dt;
        if (ghostT > 0.05) {
          ghostT = 0;
          this.ghost(m, 0.15, 0.7);
        }
        if (kk >= 0.98 && !down) {
          down = true;
          this.land(m, B, 0.3);
        }
      },
      end: (m, B) => {
        if (!down) this.land(m, B, 0.3);
        m.z = 0;
      },
    };
  }

  /** A heavy landing: dust, a ring on the deck and a little shake. */
  private land(m: MechVis, at: P, shake: number): void {
    m.pose = "brace";
    m.poseHold = 0.25;
    this.dust(at.x, at.y, 5, 6);
    this.parts.ring(at.x, at.y, "#ffffff", 100, 0.25, 4);
    this.parts.debris(at.x, at.y, 5, DUST, undefined, 50);
    this.juice.shake(shake);
    sfx.clank();
  }

  /** WINGS, landing: a glide down out of the air onto the plate. */
  private styleLand(): MoveStyle {
    let fromZ = 0;
    return {
      dur: 0.55,
      start: (m) => {
        fromZ = Math.max(m.z, 20);
        m.pose = "dash";
        m.poseHold = 0.6;
      },
      update: (m, A, B, k) => {
        const e = ease.inOutQuad(k);
        m.x = A.x + (B.x - A.x) * e;
        m.y = A.y + (B.y - A.y) * e;
        m.z = fromZ * (1 - ease.inQuad(k));
        if (Math.random() < 0.35) this.feather(m);
      },
      end: (m, B) => {
        m.z = 0;
        this.land(m, B, 0.15);
        for (let i = 0; i < 5; i++) this.feather(m);
      },
    };
  }

  /** A loose feather of light drifting down from a pair of wings. */
  private feather(m: MechVis): void {
    const x0 = m.x + rnd(-14, 14), y0 = m.y - m.z - rnd(14, 26);
    const sway = rnd(0, Math.PI * 2);
    const color = m.color;
    this.tr(0.7, (ctx, t, k) => {
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = k < 0.3 ? WHITE : color;
      const x = Math.round(x0 + Math.sin(sway + t * 9) * 3), y = Math.round(y0 + t * 22);
      ctx.fillRect(x, y, 2, 1);
      ctx.fillRect(x + 1, y + 1, 1, 1);
      ctx.globalAlpha = 1;
    });
  }

  /** PASSING CUT: no travel to see. The mech is just past, the path drawn as one white line. */
  private styleIai(): MoveStyle {
    let gone = false;
    return {
      dur: 0.34,
      start: (m) => {
        m.pose = "windup";
        m.poseHold = 0.12;
      },
      update: (m, A, B, k) => {
        if (k < 0.3) return;
        if (!gone) {
          gone = true;
          sfx.swipe();
          this.echo(m, 0.25, 0.5, { x: A.x, y: A.y });
          m.x = B.x;
          m.y = B.y;
          m.z = 0;
          m.pose = "strike";
          m.poseHold = 0.5;
          const a = { x: A.x, y: A.y - 12 }, b = { x: B.x, y: B.y - 12 };
          this.tr(0.3, (ctx, _t, kk) => {
            ctx.globalAlpha = 1 - kk;
            ctx.fillStyle = m.color;
            AbilityFx.line(ctx, a.x, a.y + 1, b.x, b.y + 1, 3);
            ctx.fillStyle = WHITE;
            AbilityFx.line(ctx, a.x, a.y, b.x, b.y, 1);
            ctx.globalAlpha = 1;
          });
          this.parts.sparks(B.x, B.y - 12, 6, WHITE, 90, Math.atan2(B.y - A.y, B.x - A.x), 0.6);
        }
      },
    };
  }

  /** TRANCE: the mech slides aside and leaves its phantom standing where the blow fell. */
  private stylePhantom(): MoveStyle {
    return {
      dur: 0.32,
      start: (m) => {
        this.echo(m, 0.6, 0.6);
        this.parts.ring(m.x, m.y - 12, VIOLET, 60, 0.3, 4);
        sfx.dash();
      },
      update: (m, A, B, k) => {
        const e = ease.outCubic(k);
        m.x = A.x + (B.x - A.x) * e;
        m.y = A.y + (B.y - A.y) * e;
        m.z = 0;
        if (Math.random() < 0.6) this.parts.sparks(m.x, m.y - rnd(4, 24), 1, VIOLET, 20);
      },
      end: (m) => {
        this.parts.ring(m.x, m.y - 12, VIOLET, 50, 0.25, 3);
      },
    };
  }

  // ------------------------------------------------------------------------------------------- flight (WINGS)

  private flying = new Set<string>();

  /** WINGS takes off: wings of light open and the mech rises and hovers until it lands. */
  takeOff(m: MechVis): void {
    if (this.flying.has(m.id)) return;
    this.flying.add(m.id);
    sfx.dash();
    this.dust(m.x, m.y, 6, 8);
    this.parts.ring(m.x, m.y, "#8a7a64", 80, 0.3, 4);
    let t = 0;
    this.scene.transients.push({
      update: (dt) => {
        t += dt;
        // landed, wrecked, or the board was rebuilt under it (a skip): the wings go
        if (!this.flying.has(m.id) || !m.alive || this.scene.mechs.get(m.id) !== m) {
          this.flying.delete(m.id);
          return false;
        }
        // the climb, then a slow bob
        const climb = ease.outCubic(clamp01(t / 0.45));
        m.z = climb * 22 + Math.sin(t * 5) * 1.5 * climb;
        if (Math.random() < 0.08) this.feather(m);
        return true;
      },
      // behind the mech: the wings grow from its back
      get sortY() {
        return m.y - 0.5;
      },
      draw: (ctx) => {
        const flap = Math.sin(t * 12);
        const open = ease.outBack(clamp01(t / 0.3));
        const cx = Math.round(m.x), cy = Math.round(m.y - m.z - 18);
        for (const side of [-1, 1]) {
          // the leading edge sweeps out and up from the shoulder; feathers hang off it, longest near the body
          const tipX = cx + side * 24 * open, tipY = cy - 10 - flap * 6;
          const n = 16;
          for (let i = 0; i <= n; i++) {
            const u = i / n;
            const x = Math.round(cx + side * 3 + (tipX - cx - side * 3) * u);
            const y = Math.round(cy + (tipY - cy) * u - Math.sin(u * Math.PI) * 3);
            const len = Math.round((1 - u * 0.75) * (9 + flap * 2));
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = INKC;
            ctx.fillRect(x, y - 1, 1, len + 2);
            ctx.fillStyle = i % 3 === 0 ? CYAN : m.color;
            ctx.fillRect(x, y, 1, len);
            ctx.fillStyle = WHITE;
            ctx.fillRect(x, y, 1, 1);
          }
          ctx.globalAlpha = 1;
        }
      },
    } as Transient);
  }

  /** WINGS comes down: the hover ends (the landing itself is the jump). */
  touchDown(id: string): void {
    this.flying.delete(id);
  }

  // ------------------------------------------------------------------------------------------- guards

  /** A DEFEND card (or a guard-like half) goes up. Labels and statuses stay with the player; this is the show. */
  guard(card: CardId, m: MechVis, dir?: number): void {
    switch (card) {
      case "guard":
        this.hexShield(m, m.color, 0.5);
        break;
      case "brace":
        this.dust(m.x, m.y, 3, 4);
        this.struts(m, 2);
        this.hexShield(m, m.color, 0.5);
        break;
      case "fortify":
        this.struts(m, 3);
        this.plates(m);
        this.juice.shake(0.15);
        break;
      case "endure":
        this.endure(m);
        break;
      case "fieldrepair":
        this.repair(m);
        break;
      case "stance":
        this.stance(m);
        break;
      case "anchor":
        this.anchor(m);
        break;
      case "lockdown":
        this.cage(m);
        break;
      case "barrier":
        this.dome(m);
        break;
      case "parry":
        this.glint(m, true);
        break;
      case "shieldwall":
        this.wall(m, dir);
        break;
      case "trance":
        this.trance(m);
        break;
      case "flutter":
        this.takeOff(m);
        break;
    }
  }

  /** A hex of light flaring in front of the mech. */
  private hexShield(m: MechVis, color: string, dur: number): void {
    const front = m.flip ? -1 : 1;
    const x = m.x + front * 11, y = m.y - 14;
    this.tr(dur, (ctx, t, k) => {
      const r = 6 + ease.outBack(clamp01(t / 0.15)) * 6;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = color;
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2 + Math.PI / 6, a1 = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6;
        AbilityFx.line(ctx, x + Math.cos(a0) * r * 0.45, y + Math.sin(a0) * r, x + Math.cos(a1) * r * 0.45, y + Math.sin(a1) * r, 1);
      }
      ctx.fillStyle = WHITE;
      ctx.fillRect(Math.round(x), Math.round(y - r), 1, Math.round(r * 2));
      ctx.globalAlpha = 1;
    });
  }

  /** Struts stamping down into the deck around the feet. */
  private struts(m: MechVis, n: number): void {
    const xs = n === 2 ? [-6, 6] : [-8, 0, 8];
    for (const dx of xs) {
      const x = m.x + dx;
      this.tr(0.35, (ctx, _t, k) => {
        const drive = ease.outCubic(clamp01(k / 0.25));
        ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        ctx.fillStyle = "#8a83a8";
        ctx.fillRect(Math.round(x), Math.round(m.y - 8 + drive * 6), 2, 5);
        ctx.fillStyle = WHITE;
        ctx.fillRect(Math.round(x), Math.round(m.y - 8 + drive * 6), 2, 1);
        ctx.globalAlpha = 1;
      }, m.y + 1);
      this.parts.debris(x, m.y, 2, DUST, undefined, 40);
    }
    sfx.clank();
  }

  /** FORTIFY: armour panels slam into place around the mech. */
  private plates(m: MechVis): void {
    const spots = [-12, 0, 12];
    spots.forEach((dx, i) => {
      const fromX = m.x + dx * 2.2, fromY = m.y - 30 - i * 4;
      const toX = m.x + dx, toY = m.y - 16 + Math.abs(dx) * 0.2;
      this.tr(0.6, (ctx, t, k) => {
        const kk = ease.outBack(clamp01((t - i * 0.05) / 0.2));
        const x = Math.round(fromX + (toX - fromX) * kk), y = Math.round(fromY + (toY - fromY) * kk);
        ctx.globalAlpha = k < 0.75 ? 0.9 : 0.9 * (1 - (k - 0.75) / 0.25);
        ctx.fillStyle = INKC;
        ctx.fillRect(x - 3, y - 6, 7, 12);
        ctx.fillStyle = m.color;
        ctx.fillRect(x - 2, y - 5, 5, 10);
        ctx.fillStyle = WHITE;
        ctx.fillRect(x - 2, y - 5, 5, 1);
        ctx.globalAlpha = 1;
      }, m.y + 2, (t) => {
        if (Math.abs(t - (i * 0.05 + 0.2)) < 0.017) this.parts.sparks(toX, toY, 4, WHITE, 60);
      });
    });
  }

  /** ENDURE: a steady pale aura, light rising up the frame. */
  private endure(m: MechVis): void {
    this.parts.ring(m.x, m.y, STEELC, 50, 0.4, 14);
    this.tr(0.7, (ctx, t, k) => {
      ctx.globalAlpha = k < 0.6 ? 0.9 : 0.9 * (1 - (k - 0.6) / 0.4);
      for (let i = 0; i < 9; i++) {
        const x = Math.round(m.x - 10 + i * 2.5);
        const y = Math.round(m.y - ((t * 60 + i * 11) % 30));
        ctx.fillStyle = i % 3 ? STEELC : WHITE;
        ctx.fillRect(x, y, 1, 3);
      }
      ctx.fillStyle = STEELC;
      AbilityFx.ellipse(ctx, m.x, m.y, 12, 0.5, 2);
      ctx.globalAlpha = 1;
    }, m.y + 2);
  }

  /** REPAIR: a welding torch at work: a fountain of sparks and green crosses rising. */
  private repair(m: MechVis): void {
    let spark = 0;
    this.tr(0.9, (ctx, t, k) => {
      for (let i = 0; i < 3; i++) {
        const u = (t * 1.4 + i / 3) % 1;
        const x = Math.round(m.x - 8 + i * 8), y = Math.round(m.y - 10 - u * 26);
        ctx.globalAlpha = (1 - u) * (1 - k * 0.5);
        ctx.fillStyle = INKC;
        ctx.fillRect(x - 3, y - 1, 7, 3);
        ctx.fillRect(x - 1, y - 3, 3, 7);
        ctx.fillStyle = GREEN;
        ctx.fillRect(x - 2, y, 5, 1);
        ctx.fillRect(x, y - 2, 1, 5);
        ctx.globalAlpha = 1;
      }
    }, undefined, (t, dt) => {
      spark += dt;
      if (spark > 0.05) {
        spark = 0;
        const wx = m.x + rnd(-6, 6), wy = m.y - rnd(8, 22);
        this.parts.sparks(wx, wy, 5, Math.random() < 0.5 ? "#fff1c2" : GREEN, 70);
        this.tr(0.06, (ctx) => {
          ctx.fillStyle = WHITE;
          ctx.fillRect(Math.round(wx) - 1, Math.round(wy) - 1, 3, 3);
        });
        if (Math.random() < 0.3) sfx.tick();
      }
      void t;
    });
    this.parts.ring(m.x, m.y - 12, GREEN, 50, 0.4, 6);
  }

  /** IRON STANCE: feet planted, a red circle scored into the deck. */
  private stance(m: MechVis): void {
    this.dust(m.x, m.y, 4, 3);
    this.tr(0.6, (ctx, t, k) => {
      const sweep = ease.outCubic(clamp01(t / 0.25)) * Math.PI * 2;
      ctx.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      ctx.fillStyle = "#ff8a7a";
      AbilityFx.ellipse(ctx, m.x, m.y + 1, 13, 0.45, 1, -Math.PI / 2, -Math.PI / 2 + sweep);
      ctx.fillStyle = WHITE;
      const a = -Math.PI / 2 + sweep;
      ctx.fillRect(Math.round(m.x + Math.cos(a) * 13), Math.round(m.y + 1 + Math.sin(a) * 13 * 0.45), 2, 1);
      ctx.globalAlpha = 1;
    }, m.y - 1);
    this.glint(m, false);
  }

  /** ANCHOR: three spikes driven down into the deck. */
  private anchor(m: MechVis): void {
    for (const dx of [-7, 0, 7]) {
      const x = m.x + dx;
      this.tr(0.5, (ctx, t, k) => {
        const drive = ease.inQuad(clamp01(t / 0.12));
        const top = m.y - 26 + drive * 22;
        ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        ctx.fillStyle = STEELC;
        ctx.fillRect(Math.round(x), Math.round(top), 1, 6);
        ctx.fillStyle = WHITE;
        ctx.fillRect(Math.round(x) - 1, Math.round(top), 3, 1);
        ctx.globalAlpha = 1;
      }, m.y + 2);
      this.parts.debris(x, m.y, 3, DUST, undefined, 50);
    }
    this.juice.shake(0.2);
    this.parts.ring(m.x, m.y, STEELC, 70, 0.3, 4);
  }

  /** LOCKDOWN: bars of light rise all round the mech and lock shut. */
  private cage(m: MechVis): void {
    this.tr(0.8, (ctx, t, k) => {
      const rise = ease.outCubic(clamp01(t / 0.25));
      const locked = t > 0.28;
      ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + t * 0.6;
        const x = Math.round(m.x + Math.cos(a) * 13), y = Math.round(m.y + Math.sin(a) * 6);
        const h = Math.round(30 * rise);
        ctx.fillStyle = Math.sin(a) < 0 ? STEELC : m.color;
        ctx.fillRect(x, y - h, 1, h);
      }
      ctx.fillStyle = locked && Math.floor(t * 20) % 2 ? WHITE : STEELC;
      AbilityFx.ellipse(ctx, m.x, m.y - Math.round(30 * rise), 13, 0.45, 1);
      AbilityFx.ellipse(ctx, m.x, m.y, 13, 0.45, 2);
      ctx.globalAlpha = 1;
    }, m.y + 7, (t) => {
      if (Math.abs(t - 0.28) < 0.017) {
        sfx.clank();
        this.parts.sparks(m.x, m.y - 30, 8, WHITE, 70);
      }
    });
  }

  /** FORCEFIELD: a bubble of light, hex cells shimmering across it. */
  private dome(m: MechVis): void {
    this.tr(0.8, (ctx, t, k) => {
      const r = 16 * ease.outBack(clamp01(t / 0.2));
      const cx = m.x, cy = m.y - 12;
      ctx.globalAlpha = k < 0.7 ? 0.9 : 0.9 * (1 - (k - 0.7) / 0.3);
      ctx.fillStyle = ICE;
      AbilityFx.ellipse(ctx, cx, cy, r, 1.05, 1);
      // a band of cells sweeping down it
      const band = ((t * 1.6) % 1) * 2 - 1;
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const yy = band * r;
        const w = Math.sqrt(Math.max(0, r * r - yy * yy));
        ctx.fillStyle = i % 4 ? m.color : WHITE;
        ctx.fillRect(Math.round(cx + Math.cos(a) * w), Math.round(cy + yy * 1.05 + Math.sin(a) * 1.5), 1, 1);
      }
      ctx.globalAlpha = 1;
    }, m.y + 6);
    this.parts.ring(m.x, m.y - 12, ICE, 60, 0.3, 10);
  }

  /** PARRY (and IRON STANCE): a glint running up the blade. */
  private glint(m: MechVis, big: boolean): void {
    const front = m.flip ? -1 : 1;
    const x = m.x + front * 9, y = m.y - 20;
    this.tr(0.35, (ctx, t, k) => {
      const s = Math.round((big ? 7 : 4) * Math.sin(k * Math.PI));
      ctx.fillStyle = WHITE;
      ctx.fillRect(Math.round(x) - s, Math.round(y), s * 2 + 1, 1);
      ctx.fillRect(Math.round(x), Math.round(y) - s, 1, s * 2 + 1);
      if (big) {
        ctx.fillStyle = "#ff8a7a";
        AbilityFx.line(ctx, x - front * 8, y + 10, x - front * 8 + front * 16 * clamp01(t / 0.12), y + 10 - 16 * clamp01(t / 0.12), 1);
      }
    });
    if (big) sfx.swipe();
  }

  /** SHIELD WALL: three tall panels plant themselves on the side the mech faces. */
  private wall(m: MechVis, dir?: number): void {
    // screen side of the facing (dirs 1,2 east; 4,5 west; 0 north, 3 south)
    const ang = dir === undefined ? (m.flip ? Math.PI : 0) : [-Math.PI / 2, -Math.PI / 6, Math.PI / 6, Math.PI / 2, (5 * Math.PI) / 6, (-5 * Math.PI) / 6][dir];
    for (let i = -1; i <= 1; i++) {
      const a = ang + i * 0.7;
      const x = m.x + Math.cos(a) * 14, y = m.y + Math.sin(a) * 8;
      this.tr(0.7, (ctx, t, k) => {
        const h = Math.round(22 * ease.outBack(clamp01((t - (i + 1) * 0.04) / 0.18)));
        ctx.globalAlpha = k < 0.7 ? 0.85 : 0.85 * (1 - (k - 0.7) / 0.3);
        ctx.fillStyle = INKC;
        ctx.fillRect(Math.round(x) - 4, Math.round(y) - h - 1, 9, h + 1);
        ctx.fillStyle = STEELC;
        ctx.fillRect(Math.round(x) - 3, Math.round(y) - h, 7, h);
        ctx.fillStyle = m.color;
        ctx.fillRect(Math.round(x) - 3, Math.round(y) - h + 3, 7, 2);
        ctx.fillStyle = WHITE;
        ctx.fillRect(Math.round(x) - 3, Math.round(y) - h, 7, 1);
        ctx.globalAlpha = 1;
      }, y + 0.6);
      this.parts.debris(x, y, 2, DUST, undefined, 40);
    }
    this.juice.shake(0.15);
  }

  /** TRANCE: rings fold in on the pilot, eyes lit. */
  private trance(m: MechVis): void {
    for (let r = 0; r < 3; r++) this.parts.ring(m.x, m.y - 12, VIOLET, -50, 0.3 + r * 0.08, 24 + r * 6);
    this.tr(0.6, (ctx, t, k) => {
      ctx.globalAlpha = 1 - k;
      for (let i = 0; i < 3; i++) {
        const a = t * 8 + (i / 3) * Math.PI * 2;
        const x = Math.round(m.x + Math.cos(a) * 12), y = Math.round(m.y - 12 + Math.sin(a) * 6);
        ctx.fillStyle = VIOLET;
        ctx.fillRect(x, y, 2, 2);
        ctx.fillStyle = WHITE;
        ctx.fillRect(x, y, 1, 1);
      }
      ctx.globalAlpha = 1;
    });
  }

  // ------------------------------------------------------------------------------------------- strikes

  /** The animation for one strike. */
  strike(s: Strike, m: MechVis): StrikeAnim {
    const fired = new Set<string>();
    /** Runs `f` once, when `t` first reaches `at`. */
    const once = (key: string, t: number, at: number, f: () => void) => {
      if (t >= at && !fired.has(key)) {
        fired.add(key);
        f();
      }
    };
    const tiles = s.tiles.length ? s.tiles : [s.target];
    const T = this.feet(s.target);
    const ang = Math.atan2(T.y - m.y, T.x - m.x);
    const A = (dur: number, land: number, start: () => void, update: (t: number) => void): StrikeAnim => ({ dur, land, start, update });
    const pose = (p: "windup" | "fire" | "strike", hold: number) => this.scene.setPose(s.id, p, hold);

    switch (s.move) {
      // ------------------------------------------------- melee
      case "jab":
        return A(0.6, 0.5, () => pose("windup", 0.5), (t) =>
          once("j", t, 0.4, () => {
            pose("strike", 0.4);
            sfx.swipe();
            const a = this.muzzle(m), b = this.aimAt(s.target);
            this.thrust(a, b, m.color, 3, 0.16);
            this.scene.fx.spawn("bluntHit", { x: Math.round(b.x), y: Math.round(b.y + 6), height: 8 });
            this.parts.ring(b.x, b.y, WHITE, 70, 0.2, 2);
          }),
        );
      case "shoulder":
        // BODY CHECK: straight off the walk, shoulder first
        return A(0.45, 0.2, () => pose("strike", 0.45), (t) =>
          once("bc", t, 0.08, () => {
            sfx.impact();
            const b = this.aimAt(s.target);
            const mid = { x: (m.x + b.x) / 2, y: (m.y - 10 + b.y) / 2 };
            this.scene.fx.spawn("bluntHit", { x: Math.round(mid.x), y: Math.round(mid.y + 8), height: 12 });
            this.parts.sparks(mid.x, mid.y, 10, WHITE, 110, ang, 1.2);
            this.parts.debris(b.x, b.y + 8, 4, DUST, undefined, 60);
            this.juice.shake(0.3);
          }),
        );
      case "kick":
        return A(0.66, 0.55, () => pose("windup", 0.6), (t) =>
          once("k", t, 0.4, () => {
            pose("strike", 0.45);
            sfx.swipe();
            const from = m.flip ? 1 : -1;
            this.crescent(m.x, m.y - 2, ang + from * 1.4, ang - from * 1.2, 17, m.color, { thick: 4, squash: 0.5, sortY: m.y + 12 });
            const b = this.feet(s.target);
            this.scene.fx.spawn("bluntHit", { x: Math.round(b.x), y: Math.round(b.y), height: 12 });
            this.dust(b.x, b.y, 4, 6);
            this.parts.debris(b.x, b.y, 5, DUST, undefined, 60);
            this.juice.shake(0.25);
          }),
        );
      case "haymaker": {
        // a flurry: one fist after another along the arc
        const hits = tiles.length ? tiles : [s.target];
        return A(0.72, 0.6, () => pose("windup", 0.7), (t) => {
          hits.forEach((h, i) =>
            once(`p${i}`, t, 0.3 + i * 0.1, () => {
              pose(i % 2 ? "windup" : "strike", 0.3);
              sfx.swipe();
              const a = { x: m.x + (m.flip ? -6 : 6), y: m.y - 14 + (i % 2) * 3 }, b = this.aimAt(h);
              this.thrust(a, b, m.color, 4, 0.13);
              this.scene.fx.spawn("bluntHit", { x: Math.round(b.x), y: Math.round(b.y + 6), height: 10 });
              this.juice.shake(0.15);
            }),
          );
        });
      }
      case "swipe":
        return A(0.66, 0.55, () => {
          pose("windup", 0.8);
          sfx.windup();
        }, (t) =>
          once("s", t, 0.38, () => {
            pose("strike", 0.5);
            sfx.swipe();
            const from = m.flip ? 1 : -1;
            this.crescent(m.x, m.y - 6, ang + from * 1.25, ang - from * 1.25, 21, m.color, { sortY: m.y + 20 });
            this.crescent(m.x, m.y - 6, ang + from * 1.1, ang - from * 1.1, 15, WHITE, { thick: 2, dur: 0.18, sortY: m.y + 20 });
            for (const h of tiles) this.parts.sparks(this.aimAt(h).x, this.aimAt(h).y, 4, WHITE, 70, ang, 1.2);
          }),
        );
      case "whirl":
        return this.spin(s, m, 0.7, m.color, false);
      case "cyclone":
        return this.spin(s, m, 0.8, "#cfe8ff", true);
      case "cut":
        return this.iaido(s, m, tiles, false);
      case "issen":
        return this.iaido(s, m, tiles, true);
      case "passcut":
        // the cut catches up with the plate it passed through
        return A(0.4, 0.2, () => undefined, (t) =>
          once("pc", t, 0.12, () => {
            for (const h of tiles) {
              const p = this.aimAt(h);
              this.slashMark(p, ang, 18, m.color);
              this.parts.sparks(p.x, p.y, 8, WHITE, 90);
            }
            sfx.swipe();
          }),
        );
      case "stun":
        return A(0.62, 0.5, () => {
          pose("windup", 0.6);
          // the fist charges
          let k = 0;
          this.tr(0.36, (ctx) => {
            const a = this.muzzle(m);
            ctx.fillStyle = YELLOW;
            if (k++ % 2) AbilityFx.bolt(ctx, a.x, a.y, a.x + rnd(-6, 6), a.y + rnd(-6, 6), 2);
          });
          sfx.windup();
        }, (t) =>
          once("st", t, 0.38, () => {
            pose("strike", 0.4);
            const a = this.muzzle(m), b = this.aimAt(s.target);
            this.thrust(a, b, YELLOW, 3, 0.14);
            this.shock(b, 0.4);
            this.juice.shake(0.25);
            sfx.launch();
          }),
        );
      case "allin":
        return A(0.8, 0.68, () => {
          pose("windup", 0.8);
          sfx.windup();
          let e = 0;
          this.tr(0.5, () => undefined, undefined, (_t, dt) => {
            e += dt;
            if (e > 0.04) {
              e = 0;
              this.parts.embers(m.x, m.y - 4, 2, HOT);
              this.parts.flame(m.x + rnd(-6, 6), m.y - rnd(4, 22), 0, -30, HOT);
            }
          });
        }, (t) =>
          once("ai", t, 0.52, () => {
            pose("strike", 0.5);
            sfx.swipe();
            const b = this.aimAt(s.target);
            // one huge overhead blow
            this.crescent(m.x, m.y - 14, -Math.PI / 2 - (m.flip ? -0.3 : 0.3), ang + (m.flip ? -0.2 : 0.2), 24, HOT, { thick: 7, dur: 0.3, sweep: 0.08, squash: 0.9, sortY: m.y + 20 });
            this.scene.fx.spawn("plasmaExplosion", { x: Math.round(b.x), y: Math.round(b.y), size: 0.5, palette: ["#0b0a14", "#3a1208", HOT, HOT, YELLOW, "#fff3a6", WHITE, WHITE] });
            this.parts.ring(b.x, b.y + 8, HOT, 120, 0.3, 4);
            this.juice.shake(0.5);
            this.juice.flash(HOT, 0.25);
            sfx.explosion();
          }),
        );
      case "vendetta":
        return A(0.72, 0.6, () => {
          pose("windup", 0.8);
          // the grudge boils over: a red aura
          this.tr(0.5, (ctx, t, k) => {
            ctx.globalAlpha = 0.8 * (1 - k * 0.5);
            ctx.fillStyle = Math.floor(t * 20) % 2 ? RED : BLOOD;
            AbilityFx.ellipse(ctx, m.x, m.y - 12, 12 + Math.sin(t * 30) * 2, 1.2, 2);
            ctx.globalAlpha = 1;
          }, m.y + 1, () => {
            if (Math.random() < 0.4) this.parts.embers(m.x, m.y - 8, 1, RED);
          });
          sfx.windup();
        }, (t) =>
          once("v", t, 0.46, () => {
            pose("strike", 0.5);
            sfx.swipe();
            const from = m.flip ? 1 : -1;
            this.crescent(m.x, m.y - 8, ang + from * 1.3, ang - from * 0.9, 22, BLOOD, { thick: 6, sortY: m.y + 20 });
            const b = this.aimAt(s.target);
            this.slashMark(b, ang + 0.9, 16, RED);
            this.parts.sparks(b.x, b.y, 12, RED, 110, ang, 1.4);
          }),
        );
      case "grab":
        return A(0.66, 0.5, () => pose("fire", 0.7), (t) => {
          tiles.forEach((h, i) =>
            once(`g${i}`, t, 0.12 + i * 0.05, () => this.claw(m, this.aimAt(h), 0.34 - i * 0.05, 0.55)),
          );
          once("gs", t, 0.12, () => sfx.launch());
        });
      case "scrapburst":
        return A(0.72, 0.6, () => {
          pose("windup", 0.7);
          // the mech glows hotter and hotter, then comes apart a little
          this.tr(0.45, (ctx, t) => {
            if (Math.floor(t * (10 + t * 40)) % 2) return;
            ctx.globalAlpha = 0.6;
            ctx.fillStyle = HOT;
            AbilityFx.ellipse(ctx, m.x, m.y - 12, 10, 1.3, 1);
            ctx.globalAlpha = 1;
          });
          sfx.windup();
        }, (t) =>
          once("sb", t, 0.45, () => {
            pose("strike", 0.5);
            this.scene.fx.spawn("smallExplosion", { x: Math.round(m.x), y: Math.round(m.y - 4), size: 0.55 });
            this.shrapnel(m.x, m.y - 12, 26);
            this.parts.ring(m.x, m.y, HOT, 140, 0.3, 6);
            for (const h of tiles) this.flashTile(h, 0.7);
            this.juice.shake(0.45);
            sfx.explosion();
          }),
        );
      case "quake":
        return this.quake(s, m, tiles);
      case "selfdestruct":
        return A(1.0, 0.85, () => {
          pose("windup", 1);
          sfx.alarm();
          // the core overloads: faster and faster flashes
          this.tr(0.82, (ctx, t) => {
            const rate = 6 + t * 30;
            if (Math.floor(t * rate) % 2) return;
            ctx.globalAlpha = 0.7;
            ctx.fillStyle = t > 0.5 ? WHITE : RED;
            AbilityFx.ellipse(ctx, m.x, m.y - 12, 8 + t * 10, 1.2, 1);
            ctx.globalAlpha = 1;
          }, undefined, () => {
            m.jitter = 0.05;
            if (Math.random() < 0.3) this.parts.sparks(m.x, m.y - 12, 2, YELLOW, 80);
          });
        }, (t) =>
          once("sd", t, 0.82, () => {
            const c = { x: m.x, y: m.y };
            for (let r = 0; r < 3; r++) this.parts.ring(c.x, c.y, r ? m.color : WHITE, 70 + r * 40, 0.35, 3);
            this.scene.fx.spawn("plasmaExplosion", { x: c.x, y: c.y - 8, size: 1 });
            this.parts.ring(c.x, c.y, AMBER, 160, 0.45, 6);
            this.parts.debris(c.x, c.y - 8, 14, DEBRIS);
            this.parts.sparks(c.x, c.y - 10, 24, YELLOW, 160);
            sfx.explosion(true);
            this.juice.shake(0.7);
            this.juice.flash(WHITE, 0.5);
            this.juice.punch(c.x, c.y, 1);
          }),
        );
      case "ram":
        // RECKLESS RAM meeting a mech: the furnace hits home
        return A(0.4, 0.12, () => undefined, (t) =>
          once("rm", t, 0.04, () => {
            const b = this.aimAt(s.target);
            const mid = { x: (m.x + b.x) / 2, y: (m.y - 10 + b.y) / 2 };
            this.scene.fx.spawn("bluntHit", { x: Math.round(mid.x), y: Math.round(mid.y + 8), height: 14 });
            this.parts.sparks(mid.x, mid.y, 16, HOT, 140);
            this.parts.embers(mid.x, mid.y, 8, HOT);
            this.parts.ring(mid.x, mid.y + 8, WHITE, 120, 0.25, 4);
            this.juice.shake(0.5);
            this.juice.impactFrame(mid.x, mid.y, HOT, 0.08);
            sfx.impact();
          }),
        );

      // ------------------------------------------------- ranged
      case "potshot":
        return A(0.62, 0.5, () => pose("fire", 0.6), (t) => {
          tiles.forEach((h, i) =>
            once(`ps${i}`, t, 0.3 + i * 0.1, () => {
              sfx.launch();
              const b = this.aimAt(h);
              this.tracer(this.muzzle(m), b, m.color, 0.08, () => {
                this.scene.fx.spawn("hitSpark", { x: Math.round(b.x), y: Math.round(b.y + 6), height: 8 });
                this.flashTile(h, 0.5);
              });
              m.x += m.flip ? 1 : -1; // recoil
            }),
          );
          once("psr", t, 0.55, () => this.settle(m));
        });
      case "strafe":
        return A(0.6, 0.48, () => pose("fire", 0.6), (t) => {
          tiles.forEach((h, i) =>
            once(`sf${i}`, t, 0.22 + i * 0.07, () => {
              const b = this.aimAt(h);
              // a short burst from the side guns
              for (let r = 0; r < 3; r++) this.tracerLater(this.muzzle(m), { x: b.x + rnd(-3, 3), y: b.y + rnd(-2, 2) }, m.color, r * 0.04, () => this.flashTile(h, 0.6));
              sfx.launch();
            }),
          );
          once("sfx", t, 0.48, () => {
            for (const h of tiles) this.blast(h, 0.28, m.color);
          });
        });
      case "missile":
        return A(0.66, 0.55, () => pose("fire", 0.8), (t) => {
          tiles.forEach((h, i) =>
            once(`m${i}`, t, 0.06 + i * 0.06, () => {
              sfx.launch();
              const a = { x: m.x + (m.flip ? 6 : -6), y: m.y - 24 };
              this.parts.smoke(a.x, a.y, 4, SMOKE, 20);
              this.parts.flame(a.x, a.y, 0, 40, m.color);
              this.lob(a, this.feet(h), 0.49 - i * 0.06, 30, "rocket", m.color, () => this.blast(h, 0.42));
            }),
          );
          once("mx", t, 0.55, () => {
            sfx.explosion();
            this.juice.shake(0.3);
          });
        });
      case "mortar":
        return A(0.8, 0.68, () => pose("fire", 0.9), (t) => {
          tiles.forEach((h, i) =>
            once(`mo${i}`, t, 0.04 + i * 0.05, () => {
              sfx.launch();
              const a = { x: m.x + (m.flip ? 4 : -4), y: m.y - 26 };
              this.parts.smoke(a.x, a.y, 3, SMOKE, 30);
              this.parts.ring(a.x, a.y, WHITE, 40, 0.15, 2);
              this.lob(a, this.feet(h), 0.62 - i * 0.04, 70, "shell", m.color, () => this.blast(h, 0.32));
            }),
          );
          once("mox", t, 0.68, () => {
            sfx.explosion();
            this.juice.shake(0.35);
          });
        });
      case "cluster":
        return A(0.8, 0.68, () => pose("fire", 0.9), (t) => {
          once("cl", t, 0.08, () => {
            sfx.launch();
            const a = { x: m.x + (m.flip ? 6 : -6), y: m.y - 24 };
            this.parts.smoke(a.x, a.y, 5, SMOKE, 20);
            this.lob(a, this.feet(s.target), 0.6, 44, "bomb", m.color, () => {
              this.blast(s.target, 0.8);
              this.juice.flash(AMBER, 0.2);
              // the bomblets scatter and pop round it
              ring(1, s.target).forEach((h, i) => {
                const b = this.feet(h);
                this.lob(this.feet(s.target), b, 0.12 + i * 0.025, 10, "shell", m.color, () => this.blast(h, 0.25));
              });
            });
          });
          once("clx", t, 0.68, () => {
            sfx.explosion(true);
            this.juice.shake(0.55);
          });
        });
      case "bombard":
        // late in the round: the shells fall out of the sky on the marked plates
        return A(0.9, 0.78, () => {
          sfx.alarm();
          this.parts.ring(m.x, m.y - 24, YELLOW, 60, 0.3, 3);
        }, (t) => {
          once("bo", t, 0, () => tiles.forEach((h, i) => this.skyfall(h, 0.25 + i * 0.08, 0.45 - i * 0.08, AMBER, 0.55, () => this.blast(h, 0.55))));
          once("box", t, 0.78, () => {
            sfx.explosion(true);
            this.juice.shake(0.5);
          });
        });
      case "hellfire": {
        // a battery emptying: rockets go up in a stream and rain down over the plates
        const order = [...tiles];
        return A(1.0, 0.86, () => pose("fire", 1), (t) => {
          order.forEach((h, i) =>
            once(`hf${i}`, t, 0.03 * i, () => {
              const a = { x: m.x + rnd(-6, 6), y: m.y - 26 };
              this.parts.flame(a.x, a.y, rnd(-10, 10), -60, HOT);
              if (i % 3 === 0) sfx.launch();
              this.skyfall(h, 0.35 - 0.025 * i, 0.4 + 0.012 * i, HOT, 0.35, () => this.blast(h, 0.32, HOT));
            }),
          );
          once("hfu", t, 0.02, () => {
            for (let i = 0; i < 10; i++) this.tracerLater({ x: m.x, y: m.y - 26 }, { x: m.x + rnd(-20, 20), y: m.y - 160 }, HOT, i * 0.03);
          });
          once("hfx", t, 0.86, () => {
            sfx.explosion(true);
            this.juice.shake(0.6);
          });
        });
      }
      case "scoot":
        return A(0.5, 0.4, () => pose("fire", 0.5), (t) => {
          tiles.forEach((h, i) =>
            once(`sc${i}`, t, 0.04 + i * 0.05, () => {
              sfx.launch();
              const a = { x: m.x + (m.flip ? 6 : -6), y: m.y - 22 };
              this.lob(a, this.feet(h), 0.34 - i * 0.05, 14, "rocket", m.color, () => this.blast(h, 0.35));
            }),
          );
        });
      case "railshot":
        return A(0.8, 0.66, () => {
          pose("fire", 0.9);
          sfx.windup();
          // charging: light pulled into the barrel
          this.tr(0.5, (ctx, t) => {
            const a = this.muzzle(m);
            const r = 14 * (1 - t / 0.5);
            ctx.fillStyle = m.color;
            for (let i = 0; i < 8; i++) {
              const an = (i / 8) * Math.PI * 2 + t * 6;
              ctx.fillRect(Math.round(a.x + Math.cos(an) * r), Math.round(a.y + Math.sin(an) * r), 1, 1);
            }
            ctx.fillStyle = WHITE;
            const g = Math.round(1 + t * 6);
            ctx.fillRect(Math.round(a.x) - (g >> 1), Math.round(a.y) - (g >> 1), g, g);
          });
        }, (t) =>
          once("rs", t, 0.52, () => {
            sfx.launch();
            sfx.impact();
            const a = this.muzzle(m);
            // the slug goes to the far end of the line it hit (Mk II: through every mech)
            const end = this.aimAt(tiles[tiles.length - 1]);
            const dx = end.x - a.x, dy = end.y - a.y, len = Math.hypot(dx, dy) || 1;
            const far = { x: end.x + (dx / len) * 10, y: end.y + (dy / len) * 10 };
            this.beamLine(a, far, m.color, 2, 0.35);
            for (const h of tiles) this.parts.sparks(this.aimAt(h).x, this.aimAt(h).y, 10, m.color, 120, ang, 1);
            this.parts.ring(a.x, a.y, WHITE, 80, 0.2, 2);
            m.x -= Math.cos(ang) * 3; // the kick
            this.juice.shake(0.35, -Math.cos(ang), -Math.sin(ang));
            this.juice.flash(WHITE, 0.15);
          }),
        );
      case "harpoon":
        return A(0.66, 0.55, () => pose("fire", 0.8), (t) =>
          once("hp", t, 0.3, () => {
            sfx.launch();
            this.harpoon(m, this.aimAt(tiles[tiles.length - 1] ?? s.target), 0.2);
          }),
        );
      case "mine":
        return A(0.62, 0.5, () => pose("fire", 0.6), (t) => {
          tiles.forEach((h, i) =>
            once(`mi${i}`, t, 0.12 + i * 0.08, () => {
              sfx.launch();
              const a = { x: m.x + (m.flip ? -6 : 6), y: m.y - 18 };
              this.lob(a, this.feet(h), 0.36 - i * 0.08, 22, "mine", m.color, () => {
                const p = this.feet(h);
                this.dust(p.x, p.y, 2, 4);
                this.parts.ring(p.x, p.y, m.color, 50, 0.25, 2);
                sfx.clank();
              });
            }),
          );
        });
    }
    return this.byFx(s, m, tiles, once);
  }

  /** A card with no signature of its own (a future one, an old replay): animated by its kind. */
  private byFx(s: Strike, m: MechVis, tiles: Hex[], once: (key: string, t: number, at: number, f: () => void) => void): StrikeAnim {
    const T = this.feet(s.target);
    const ang = Math.atan2(T.y - m.y, T.x - m.x);
    const melee = s.fx === "slash" || s.fx === "throw" || s.fx === "ram";
    return {
      dur: 0.66,
      land: 0.55,
      start: () => {
        this.scene.setPose(s.id, melee ? "windup" : "fire", 0.8);
        if (melee) sfx.windup();
      },
      update: (t) => {
        if (s.fx === "shell")
          once("f", t, 0.06, () => {
            sfx.launch();
            const spread = CARDS[s.move]?.aim[0].type === "tiles";
            for (const h of spread ? tiles : [s.target]) this.lob({ x: m.x + (m.flip ? 6 : -6), y: m.y - 24 }, this.feet(h), 0.49, 30, "rocket", m.color, () => this.blast(h, 0.42));
          });
        else if (melee)
          once("f", t, 0.38, () => {
            this.scene.setPose(s.id, "strike", 0.5);
            sfx.swipe();
            const from = m.flip ? 1 : -1;
            this.crescent(m.x, m.y - 6, ang + from * 1.25, ang - from * 1.25, 20, m.color, { sortY: m.y + 20 });
          });
        else if (s.fx === "beam")
          once("f", t, 0.43, () => {
            sfx.launch();
            this.beamLine(this.muzzle(m), this.aimAt(tiles[tiles.length - 1]), m.color, 1, 0.3);
          });
        else if (s.fx === "zap")
          once("f", t, 0.43, () => {
            sfx.launch();
            for (const h of tiles) this.shock(this.aimAt(h), 0.25);
          });
        else if (s.fx === "pulse")
          once("f", t, 0.35, () => {
            sfx.rumble();
            for (let r = 0; r < 3; r++) this.parts.ring(m.x, m.y, r ? m.color : WHITE, 70 + r * 40, 0.35, 3);
            this.juice.shake(0.25);
          });
      },
    };
  }

  private settle(m: MechVis): void {
    m.x = Math.round(m.x);
  }

  private tracerLater(a: P, b: P, color: string, delay: number, onHit?: () => void): void {
    let fired = false;
    this.tr(delay + 0.01, () => undefined, undefined, (t) => {
      if (!fired && t >= delay) {
        fired = true;
        this.tracer(a, b, color, 0.08, onHit);
      }
    });
  }

  /** A scored line left where a blade passed, flaring then fading. */
  private slashMark(p: P, ang: number, len: number, color: string): void {
    const dx = Math.cos(ang + Math.PI / 2) * len / 2, dy = Math.sin(ang + Math.PI / 2) * len / 2;
    this.tr(0.28, (ctx, _t, k) => {
      const w = k < 0.2 ? 3 : 1;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = color;
      AbilityFx.line(ctx, p.x - dx, p.y - dy, p.x + dx, p.y + dy, w + 1);
      ctx.fillStyle = WHITE;
      AbilityFx.line(ctx, p.x - dx, p.y - dy, p.x + dx, p.y + dy, w);
      ctx.globalAlpha = 1;
    });
  }

  /** A burst of lightning on a point. */
  private shock(p: P, dur: number): void {
    this.tr(dur, (ctx, _t, k) => {
      ctx.globalAlpha = 1 - k * 0.6;
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2, r = 8 + Math.random() * 8;
        ctx.fillStyle = i % 2 ? YELLOW : WHITE;
        AbilityFx.bolt(ctx, p.x, p.y, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.8, 2);
      }
      ctx.globalAlpha = 1;
    });
    this.parts.ring(p.x, p.y + 6, YELLOW, 90, 0.25, 3);
    this.parts.sparks(p.x, p.y, 10, YELLOW, 100);
  }

  /** Shrapnel flying out all round. */
  private shrapnel(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.1, 0.1);
      const sp = rnd(90, 170);
      this.parts.list.push({ kind: "debris", x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 - 40, life: 0.5 + Math.random() * 0.3, max: 0.8, size: Math.random() < 0.5 ? 2 : 1, color: i % 3 ? "#8a83a8" : HOT, color2: INKC, gravity: 260 });
    }
  }

  /** GRAPPLE: a clamp on a chain fires out, bites and holds. */
  private claw(m: MechVis, b: P, flight: number, hold: number): void {
    let bit = false;
    this.tr(flight + hold, (ctx, t) => {
      const a = this.muzzle(m);
      const k = ease.outCubic(clamp01(t / flight));
      const ex = a.x + (b.x - a.x) * k, ey = a.y + (b.y - a.y) * k;
      const fade = t > flight + hold * 0.6 ? 1 - (t - flight - hold * 0.6) / (hold * 0.4) : 1;
      ctx.globalAlpha = fade;
      // the chain: alternating links
      const n = Math.max(2, Math.round(Math.hypot(ex - a.x, ey - a.y) / 3));
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        ctx.fillStyle = i % 2 ? "#8a83a8" : STEELC;
        ctx.fillRect(Math.round(a.x + (ex - a.x) * u), Math.round(a.y + (ey - a.y) * u), 2, i % 2 ? 1 : 2);
      }
      // the jaws: open on the way, shut once it bites
      const open = t < flight ? 3 : 1;
      ctx.fillStyle = WHITE;
      ctx.fillRect(Math.round(ex) - open - 1, Math.round(ey) - 3, 2, 6);
      ctx.fillRect(Math.round(ex) + open, Math.round(ey) - 3, 2, 6);
      ctx.fillStyle = m.color;
      ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 3, 2);
      ctx.globalAlpha = 1;
    }, undefined, (t) => {
      if (!bit && t >= flight) {
        bit = true;
        sfx.clank();
        this.parts.sparks(b.x, b.y, 8, WHITE, 80);
      }
    });
  }

  /** HARPOON: a barbed spear on a line; the line holds for the pull. */
  private harpoon(m: MechVis, at: P, flight: number): void {
    let bit = false;
    const holdFor = 1.1;
    // once it bites, the line stays on the mech it caught as the PULL drags it in
    const caught = [...this.scene.mechs.values()].find((o) => o !== m && o.alive && Math.abs(o.x - at.x) < 4 && Math.abs(o.y - 8 - at.y) < 4);
    const tip = (): P => (caught ? { x: caught.x, y: caught.y - 8 - caught.z } : at);
    this.tr(flight + holdFor, (ctx, t) => {
      const a = this.muzzle(m);
      const b = tip();
      const k = clamp01(t / flight);
      const ex = a.x + (b.x - a.x) * k, ey = a.y + (b.y - a.y) * k;
      const fade = t > flight + holdFor * 0.7 ? 1 - (t - flight - holdFor * 0.7) / (holdFor * 0.3) : 1;
      ctx.globalAlpha = fade;
      ctx.fillStyle = STEELC;
      // a slack line sags a little once it bites
      const sag = t > flight ? 3 * Math.sin(Math.min(1, (t - flight) * 4) * Math.PI * 0.5) : 0;
      const n = Math.max(4, Math.round(Math.hypot(ex - a.x, ey - a.y) / 2));
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        ctx.fillRect(Math.round(a.x + (ex - a.x) * u), Math.round(a.y + (ey - a.y) * u + Math.sin(u * Math.PI) * sag), 1, 1);
      }
      // the head: a barb pointing on
      const ux = (b.x - a.x) / (Math.hypot(b.x - a.x, b.y - a.y) || 1), uy = (b.y - a.y) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
      ctx.fillStyle = WHITE;
      AbilityFx.line(ctx, ex - ux * 5, ey - uy * 5, ex, ey, 2);
      ctx.fillStyle = m.color;
      AbilityFx.line(ctx, ex - ux * 4 - uy * 2, ey - uy * 4 + ux * 2, ex, ey, 1);
      AbilityFx.line(ctx, ex - ux * 4 + uy * 2, ey - uy * 4 - ux * 2, ex, ey, 1);
      ctx.globalAlpha = 1;
    }, undefined, (t) => {
      if (!bit && t >= flight) {
        bit = true;
        sfx.clank();
        this.parts.sparks(at.x, at.y, 8, WHITE, 90);
      }
    });
  }

  /** WHIRLING BLADES and CYCLONE: steel (or wind) spinning all round the mech. */
  private spin(s: Strike, m: MechVis, dur: number, color: string, wind: boolean): StrikeAnim {
    const land = dur - 0.12;
    let started = false;
    return {
      dur,
      land,
      start: () => {
        this.scene.setPose(s.id, "windup", dur);
        sfx.windup();
      },
      update: (t) => {
        if (started || t < 0.22) return;
        started = true;
        sfx.swipe();
        const spinFor = dur - 0.22 + 0.15;
        if (wind) {
          this.tr(spinFor, (ctx, tt, k) => {
            // a funnel of wind: rings rising and spinning, wider at the top
            ctx.globalAlpha = k < 0.75 ? 0.9 : 0.9 * (1 - (k - 0.75) / 0.25);
            for (let lv = 0; lv < 6; lv++) {
              const r = 10 + lv * 3, yy = m.y - lv * 6;
              const off = tt * 14 + lv * 0.8;
              ctx.fillStyle = lv % 2 ? color : WHITE;
              AbilityFx.ellipse(ctx, m.x, yy, r, 0.4, 1, off, off + Math.PI * 1.1);
            }
            ctx.globalAlpha = 1;
          }, m.y + 8, () => {
            if (Math.random() < 0.7) {
              const a = Math.random() * Math.PI * 2;
              this.parts.debris(m.x + Math.cos(a) * 18, m.y + Math.sin(a) * 8, 1, DUST, undefined, 90);
            }
          });
          this.dust(m.x, m.y, 6, 4);
        } else {
          this.tr(spinFor, (ctx, tt, k) => {
            const fade = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
            // the blur of the spin: a faint disc edge
            ctx.globalAlpha = 0.5 * fade;
            ctx.fillStyle = STEELC;
            AbilityFx.ellipse(ctx, m.x, m.y - 8, 22, 0.55, 2);
            for (let b = 0; b < 3; b++) {
              const a0 = tt * 26 + (b / 3) * Math.PI * 2;
              for (let s2 = 0; s2 < 14; s2++) {
                const a = a0 - s2 * 0.08;
                ctx.fillStyle = s2 === 0 ? WHITE : s2 < 4 ? STEELC : color;
                ctx.globalAlpha = (1 - s2 / 14) * fade;
                for (let r = 12; r < 23; r++) ctx.fillRect(Math.round(m.x + Math.cos(a) * r), Math.round(m.y - 8 + Math.sin(a) * r * 0.55), 1, 1);
              }
            }
            ctx.globalAlpha = 1;
          }, m.y + 12, () => {
            if (Math.random() < 0.5) {
              const a = Math.random() * Math.PI * 2;
              this.parts.sparks(m.x + Math.cos(a) * 18, m.y - 8 + Math.sin(a) * 10, 1, WHITE, 60);
            }
          });
        }
        for (const h of ring(1, this.scene.screenToHex(m.x, m.y - 2))) this.flashTile(h, 0.5);
        this.juice.shake(0.2);
      },
    };
  }

  /** KATANA and ISSEN: stillness, then one stroke too fast to see, and the cut opening a beat later. */
  private iaido(s: Strike, m: MechVis, tiles: Hex[], line: boolean): StrikeAnim {
    const dur = line ? 0.95 : 0.82, land = dur - 0.12;
    const fired = new Set<string>();
    const a = { x: m.x, y: m.y - 12 };
    const pts = tiles.map((h) => this.aimAt(h));
    const far = pts[pts.length - 1] ?? this.aimAt(s.target);
    const ang = Math.atan2(far.y - a.y, far.x - a.x);
    return {
      dur,
      land,
      start: () => {
        this.scene.setPose(s.id, "windup", dur);
        // the draw: a glint on the scabbard
        this.glint(m, false);
      },
      update: (t) => {
        const strokeAt = land - 0.22;
        if (t >= strokeAt && !fired.has("stroke")) {
          fired.add("stroke");
          this.scene.setPose(s.id, "strike", 0.6);
          sfx.swipe();
          // one hairline through everything it cuts
          const ux = Math.cos(ang), uy = Math.sin(ang);
          const from = { x: a.x - ux * 6, y: a.y - uy * 6 }, to = { x: far.x + ux * (line ? 16 : 12), y: far.y + uy * (line ? 16 : 12) };
          this.tr(0.42, (ctx, tt) => {
            const draw = clamp01(tt / 0.04);
            ctx.globalAlpha = tt < 0.12 ? 1 : Math.max(0, 1 - (tt - 0.12) / 0.3);
            ctx.fillStyle = m.color;
            AbilityFx.line(ctx, from.x, from.y + 1, from.x + (to.x - from.x) * draw, from.y + (to.y - from.y) * draw + 1, line ? 3 : 2);
            ctx.fillStyle = WHITE;
            AbilityFx.line(ctx, from.x, from.y, from.x + (to.x - from.x) * draw, from.y + (to.y - from.y) * draw, 1);
            ctx.globalAlpha = 1;
          });
          if (line) {
            // ISSEN: the whole frame whites out for a heartbeat
            this.juice.flash(WHITE, 0.35);
            this.echo(m, 0.3, 0.6);
          }
        }
        if (t >= land - 0.04 && !fired.has("open")) {
          fired.add("open");
          // ...and the cut opens
          for (const p of pts) {
            this.slashMark(p, ang + 0.8, line ? 22 : 18, m.color);
            this.parts.sparks(p.x, p.y, 12, WHITE, 120, ang, 0.8);
          }
          this.juice.shake(line ? 0.45 : 0.3, Math.cos(ang), Math.sin(ang));
          if (line) this.juice.impactFrame(pts[0].x, pts[0].y, m.color, 0.08);
        }
      },
    };
  }

  /** EARTHQUAKE: a stamp that splits the deck; the shock runs out ring by ring. */
  private quake(s: Strike, m: MechVis, tiles: Hex[]): StrikeAnim {
    const centre = this.scene.screenToHex(m.x, m.y - 2);
    const byRing = new Map<number, Hex[]>();
    for (const h of tiles) {
      const d = Math.max(Math.abs(h.q - centre.q), Math.abs(h.r - centre.r), Math.abs(h.q + h.r - centre.q - centre.r));
      byRing.set(d, [...(byRing.get(d) ?? []), h]);
    }
    const fired = new Set<number>();
    let stamped = false;
    return {
      dur: 0.8,
      land: 0.6,
      start: () => {
        this.scene.setPose(s.id, "windup", 0.5);
        sfx.windup();
      },
      update: (t) => {
        // the mech rises on its haunches, then stamps
        if (t < 0.42) m.z = Math.sin((t / 0.42) * Math.PI * 0.5) * 6;
        else if (!stamped) {
          stamped = true;
          m.z = 0;
          this.scene.setPose(s.id, "strike", 0.5);
          sfx.rumble();
          sfx.explosion();
          this.juice.shake(0.6);
          this.parts.ring(m.x, m.y, WHITE, 140, 0.3, 4);
          this.parts.ring(m.x, m.y, "#8a7a64", 100, 0.4, 3);
          this.dust(m.x, m.y, 8, 6);
          this.cracks(m.x, m.y);
        }
        for (const [d, hs] of byRing) {
          if (fired.has(d) || t < 0.44 + (d - 1) * 0.08) continue;
          fired.add(d);
          for (const h of hs) {
            const p = this.feet(h);
            this.flashTile(h, d === 1 ? 1 : 0.6);
            this.parts.debris(p.x, p.y, d === 1 ? 6 : 3, DUST, undefined, d === 1 ? 90 : 50);
            if (d === 1) this.scene.fx.spawn("bluntHit", { x: Math.round(p.x), y: Math.round(p.y), height: 6 });
          }
        }
      },
    };
  }

  /** Cracks racing out over the deck from a stamp. */
  private cracks(x: number, y: number): void {
    const arms = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2 + rnd(-0.2, 0.2);
      const pts: P[] = [{ x, y }];
      let px = x, py = y, aa = a;
      for (let j = 0; j < 5; j++) {
        aa += rnd(-0.5, 0.5);
        px += Math.cos(aa) * 5;
        py += Math.sin(aa) * 3;
        pts.push({ x: px, y: py });
      }
      return pts;
    });
    this.tr(0.7, (ctx, t, k) => {
      const grow = clamp01(t / 0.15);
      ctx.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      for (const pts of arms) {
        const n = Math.round((pts.length - 1) * grow);
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = INKC;
          AbilityFx.line(ctx, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, 1);
          ctx.fillStyle = k < 0.25 ? "#ffd8a0" : "#4a4038";
          ctx.fillRect(Math.round(pts[i + 1].x), Math.round(pts[i + 1].y) - 1, 1, 1);
        }
      }
      ctx.globalAlpha = 1;
    }, y - 1);
  }

  // ------------------------------------------------------------------------------------------- statuses and passives

  /** A status lands on a mech (from a card or a passive). */
  status(kind: string, m: MechVis): void {
    switch (kind) {
      case "mark":
        this.reticle(m, RED);
        break;
      case "jam":
      case "jammed":
        this.tr(0.4, (ctx) => {
          ctx.fillStyle = YELLOW;
          for (let i = 0; i < 2; i++) AbilityFx.bolt(ctx, m.x + rnd(-10, 10), m.y - rnd(4, 26), m.x + rnd(-10, 10), m.y - rnd(4, 26), 2);
        });
        break;
      case "malfunction":
        this.parts.smoke(m.x, m.y - 16, 4, SMOKE, 16);
        this.parts.sparks(m.x, m.y - 16, 10, HOT, 70);
        break;
      case "pin":
      case "pinned":
        this.chains(m, kind === "pin");
        break;
      case "charge":
        this.gather(m, WHITE);
        break;
      case "cancel":
        this.cross(m);
        break;
      case "martyr":
        this.halo(m);
        break;
      case "ward":
        this.parts.ring(m.x, m.y - 12, MINT, 90, 0.35, 4);
        this.parts.sparks(m.x, m.y - 14, 10, MINT, 80, -Math.PI / 2, 2);
        break;
      case "restore":
        this.parts.sparks(m.x, m.y - 14, 8, GREEN, 60, -Math.PI / 2, 1.6);
        break;
    }
  }

  /** A reticle closing on the mech. */
  private reticle(m: MechVis, color: string): void {
    this.tr(0.6, (ctx, t, k) => {
      const r = 22 - 12 * ease.outCubic(clamp01(t / 0.3));
      const cx = Math.round(m.x), cy = Math.round(m.y - 14 - m.z);
      ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      ctx.fillStyle = t > 0.3 && Math.floor(t * 16) % 2 ? WHITE : color;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const x = cx + sx * r, y = cy + sy * r * 0.8;
        ctx.fillRect(Math.round(x - (sx > 0 ? 3 : 0)), Math.round(y), 4, 1);
        ctx.fillRect(Math.round(x), Math.round(y - (sy > 0 ? 3 : 0)), 1, 4);
      }
      ctx.fillRect(cx, cy, 1, 1);
      ctx.globalAlpha = 1;
    });
  }

  /** Chains round the feet: snapping on (pin) or breaking (pinned: it tried to move and couldn't). */
  private chains(m: MechVis, on: boolean): void {
    this.tr(0.6, (ctx, t, k) => {
      const shut = on ? ease.outCubic(clamp01(t / 0.2)) : 1;
      ctx.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 * shut + t * 2;
        const x = Math.round(m.x + Math.cos(a) * 11), y = Math.round(m.y - 4 + Math.sin(a) * 4);
        ctx.fillStyle = i % 2 ? VIOLET : "#8a83a8";
        ctx.fillRect(x, y, i % 2 ? 2 : 1, i % 2 ? 1 : 2);
      }
      ctx.globalAlpha = 1;
    }, m.y + 4);
    if (!on) this.parts.sparks(m.x, m.y - 4, 6, VIOLET, 60);
  }

  /** Energy drawn in from all round (a card winding up over two actions). */
  private gather(m: MechVis, color: string): void {
    const motes = Array.from({ length: 14 }, () => ({ a: Math.random() * Math.PI * 2, r: rnd(16, 26) }));
    this.tr(0.5, (ctx, t, k) => {
      for (const mo of motes) {
        const r = mo.r * (1 - ease.inQuad(k));
        ctx.fillStyle = Math.random() < 0.3 ? m.color : color;
        ctx.fillRect(Math.round(m.x + Math.cos(mo.a + t * 3) * r), Math.round(m.y - 14 + Math.sin(mo.a + t * 3) * r * 0.7), 1, 1);
      }
    });
  }

  /** A red cross: the action is cancelled. */
  private cross(m: MechVis): void {
    this.tr(0.45, (ctx, t, k) => {
      const s = Math.round(6 * ease.outBack(clamp01(t / 0.12)));
      const cx = m.x, cy = m.y - 30;
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = RED;
      AbilityFx.line(ctx, cx - s, cy - s, cx + s, cy + s, 2);
      AbilityFx.line(ctx, cx - s, cy + s, cx + s, cy - s, 2);
      ctx.globalAlpha = 1;
    });
  }

  /** A halo: something saved this mech. */
  private halo(m: MechVis): void {
    this.tr(0.7, (ctx, t, k) => {
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = WHITE;
      AbilityFx.ellipse(ctx, m.x, m.y - 34 - t * 6, 7, 0.35, 1);
      ctx.globalAlpha = 1;
    });
    this.parts.ring(m.x, m.y - 12, WHITE, 80, 0.35, 6);
  }

  /** How a hit that isn't plain damage looks: blocks, plating, riposte and the like. `by`: the mech that dealt it. */
  hitNote(note: string, m: MechVis, by?: MechVis): void {
    switch (note) {
      case "shield":
        this.hexShield(m, ICE, 0.35);
        break;
      case "plating": {
        // a plate shears off
        const side = by && by.x < m.x ? 1 : -1;
        this.parts.list.push({ kind: "debris", x: m.x - side * 4, y: m.y - 16, vx: side * 50, vy: -70, life: 0.8, max: 0.8, size: 3, color: ICE, color2: "#4a6a8a", gravity: 300 });
        this.parts.sparks(m.x, m.y - 16, 6, ICE, 80);
        break;
      }
      case "riposte":
      case "retaliate": {
        // the counter: a slash straight back at whoever struck
        if (!by) break;
        const a = Math.atan2(m.y - by.y, m.x - by.x);
        this.slashMark({ x: m.x, y: m.y - 12 }, a + 0.7, 16, by.color);
        break;
      }
      case "martyr":
        this.halo(m);
        break;
      case "miss":
        if (by) this.echo(m, 0.25, 0.4, { x: m.x + (by.x < m.x ? 5 : -5), y: m.y - m.z });
        break;
    }
  }
}
