// Mech art: each frame's hand-drawn body (framesart.ts) with anchors on each hardpoint, where fitted modules draw
// their overlay in their maker's colours. Mk II parts get a glow pixel; a battered or Damaged frame gets scorch marks.

import { Buf, type RGBA, fromHex, mix, bayer } from "./pix";
import { FRAMES, MODULES, MAKERS, hardpointType, moduleArt, type Hardpoint } from "../../engine";
import { FRAME_ART, type FrameArt, type Pt } from "./framesart";
import { SKIN_ART } from "./skinsart";

/** The raw buffer (before the outline adds a pixel each side). */
export const ART_W = 52;
export const ART_H = 44;
/** Feet: the bottom row of the feet and the body's centre line. */
export const BASE = 40;
export const CX = 22;

export interface Fit {
  hp: Hardpoint;
  id: string;
  mk: number;
}

/** What a mech looks like: its frame, the parts on it, and how battered it is (0-2). A champion's skin replaces the lot. */
export interface Look {
  frame: string;
  fits: Fit[];
  scorch: number;
  skin?: string;
}

export const STOCK_LOOK: Look = { frame: "journeyman", fits: [], scorch: 0 };

export const lookKey = (l: Look): string => `${l.skin ?? l.frame}|${l.fits.map((f) => `${f.hp}:${f.id}:${f.mk}`).join(",")}|${l.scorch}`;

/** The art a look is drawn from: a champion's skin, or its frame. */
export const artKey = (l: Look): string => (l.skin && SKIN_ART[l.skin] ? l.skin : l.frame);

/** Which hardpoint each module sits in: kits list their modules in hardpoint order. `extra`:
 *  hardpoints added to the frame. */
export function fitsOf(frame: string, modules: readonly { id: string; mk: number }[], extra: readonly Hardpoint[] = []): Fit[] {
  const hps = [...(FRAMES[frame]?.hardpoints ?? []), ...extra];
  const used = new Set<number>();
  const out: Fit[] = [];
  for (const m of modules) {
    const def = MODULES[m.id];
    if (!def) continue;
    let i = hps.findIndex((h, k) => !used.has(k) && hardpointType(h) === def.slot);
    // a Circuit frame's GENERIC hardpoint takes anything: it hangs on the hip rack
    if (i < 0) i = hps.findIndex((h, k) => !used.has(k) && h === "generic");
    if (i < 0) continue;
    used.add(i);
    out.push({ hp: hps[i], id: m.id, mk: m.mk });
  }
  return out;
}

export interface Pal {
  armor: RGBA[];
  steel: RGBA[];
  glow: RGBA;
}

export interface PoseParams {
  crouch: number;
  lean: number;
  arm: "rest" | "raise" | "forward";
  pod: boolean;
  shield: boolean;
  backLeg: number;
}

/** Where things are for a frame in a pose: the chest box, the cockpit and one point per hardpoint. */
export interface Geometry {
  T: number;
  tx: number;
  tw: number;
  th: number;
  hipY: number;
  /** Torso origin. */
  ox: number;
  oy: number;
  /** Front-top corner of the cockpit. */
  face: [number, number];
  art: FrameArt;
  anchors: Record<string, [number, number]>;
}

const artOf = (frame: string): FrameArt => FRAME_ART[frame] ?? SKIN_ART[frame]?.art ?? FRAME_ART.journeyman;

/** A leg's rows with the crouch taken out at the knee. */
function legRows(art: FrameArt, crouch: number): string[] {
  const c = Math.max(0, Math.min(crouch, art.leg.length - art.squash - 4));
  return [...art.leg.slice(0, art.squash), ...art.leg.slice(art.squash + c)];
}

export function geometry(frame: string, P: PoseParams): Geometry {
  const art = artOf(frame);
  const hipY = BASE - legRows(art, P.crouch).length + 1;
  const ox = CX + art.at[0] + P.lean, oy = hipY + art.at[1];
  const [bx, by, tw, th] = art.box;
  const tx = ox + bx, T = oy + by;
  const rel = (p: Pt | undefined, d: [number, number]): [number, number] => (p ? [ox + p[0], oy + p[1]] : d);
  const A = art.anchors ?? {};
  const fx = CX + art.legX[1];
  const gy = art.greave[1] > art.squash ? art.greave[1] - (art.leg.length - legRows(art, P.crouch).length) : art.greave[1];
  return {
    T,
    tx,
    tw,
    th,
    hipY,
    ox,
    oy,
    face: rel(art.face, [tx + tw, T]),
    art,
    anchors: {
      head: rel(A.head, [tx + tw - 5, T - 1]),
      chassis: rel(A.chassis, [tx + Math.floor(tw / 2) - 2, T + Math.floor(th / 2) - 1]),
      back: rel(A.back, [tx - 2, T - 3]),
      back2: rel(A.back2, [tx + 3, T - 6]),
      armL: rel(A.armL, [tx + 2, T + 2]),
      armR: rel(A.armR, [tx + tw - 3, T + 1]),
      legs: [fx + art.greave[0] + 1, hipY + gy],
      generic: rel(A.generic, [tx + 1, hipY - 2]),
      generic2: rel(A.generic2, [tx + 5, hipY - 2]),
    },
  };
}

/** Anchor points in the finished (outlined) sprite, for the hangar's hardpoint markers. */
export function anchorsFor(frame: string, P: PoseParams): Record<string, [number, number]> {
  const g = geometry(frame, P);
  const out: Record<string, [number, number]> = {};
  for (const [k, [x, y]] of Object.entries(g.anchors)) out[k] = [x + 1, y + 1];
  return out;
}

function shade(ramp: RGBA[], lo: number, hi: number, cx: number, cy: number, kx = 12, ky = 9) {
  return (x: number, y: number): RGBA => {
    const v = 0.55 - (x - cx) / kx / 2 - (y - cy) / ky / 2;
    const f = lo + Math.max(0, Math.min(1, v)) * (hi - lo);
    const i = Math.floor(f) + (bayer(x, y) < (f - Math.floor(f) - 0.5) * 3 + 0.5 ? 1 : 0);
    return ramp[Math.max(lo, Math.min(hi, i))];
  };
}

const WHITE = 0xffffffff;
const EMBER = fromHex("#ffb347");
const FIRE = fromHex("#ff5a2a");
const GOLD = fromHex("#ffd23d");
const SOOT = fromHex("#1a1418");
const INKY = fromHex("#100d14");

interface MakerPal {
  main: RGBA;
  accent: RGBA;
  dark: RGBA;
  lit: RGBA;
}

/** A champion's or a one-off frame's own colours for M, K, m and L. */
const ownPal = (colors: readonly string[]): MakerPal => {
  const [a, b, d] = colors.map((c) => fromHex(c));
  return { main: a, accent: b, dark: d, lit: mix(a, WHITE, 0.35) };
};

const makerPal = (id: string): MakerPal => {
  const m = MAKERS[id as keyof typeof MAKERS] ?? MAKERS.circuit;
  const [a, b, d] = m.colors.map((c) => fromHex(c));
  // an accent too dark to read against the steel (Brannock's black) gives way to the main colour
  const dim = (c: RGBA) => (c & 255) + ((c >>> 8) & 255) + ((c >>> 16) & 255) < 200;
  return { main: a, accent: dim(b) ? mix(a, WHITE, 0.4) : b, dark: d, lit: mix(a, WHITE, 0.35) };
};

// ------------------------------------------------------------------------------------------------ character maps

/** Colours for one map: `dim` steps everything a shade darker, for the far leg. */
interface Ink {
  p: Pal;
  m: MakerPal;
  fire: boolean;
  dim: number;
}

/** Paints a character map with its top-left at (x, y). Auto-shaded letters shade across the map's own box. */
function paint(b: Buf, rows: readonly string[], x: number, y: number, ink: Ink, lo = 1, hi = 3): void {
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const A = ink.p.armor, S = ink.p.steel, m = ink.m, d = ink.dim;
  const ar = (i: number) => A[Math.max(0, Math.min(4, i - d))];
  const st = (i: number) => S[Math.max(0, Math.min(5, i - d))];
  const auto = shade([0, 1, 2, 3, 4].map(ar), lo, hi, w / 2 - 1, h / 2 - 1, Math.max(8, w), Math.max(7, h));
  const autoS = shade([0, 1, 2, 3, 4, 5].map(st), lo, hi, w / 2 - 1, h / 2 - 1, Math.max(6, w), Math.max(7, h));
  for (let j = 0; j < h; j++) {
    const row = rows[j];
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      let c: RGBA | null = null;
      if (ch >= "a" && ch <= "e") c = ar(ch.charCodeAt(0) - 97);
      else if (ch >= "0" && ch <= "5") c = st(ch.charCodeAt(0) - 48);
      else
        switch (ch) {
          case "A": {
            // the edges away from the light sit a step darker, so plates read as solid
            const open = (u: number, v: number) => { const r = rows[v]; const q = r ? r[u] : undefined; return q === undefined || q === "." || q === " "; };
            c = open(i + 1, j) || open(i, j + 1) ? ar(Math.max(0, A.indexOf(auto(i, j)) - 1 + d)) : auto(i, j);
            break;
          }
          case "S": c = autoS(i, j); break;
          case "M": c = d ? m.dark : m.main; break;
          case "m": c = d ? mix(m.dark, INKY, 0.4) : m.dark; break;
          case "L": c = d ? m.main : m.lit; break;
          case "K": c = d ? mix(m.accent, m.dark, 0.4) : m.accent; break;
          case "g": c = ink.p.glow; break;
          case "h": c = mix(ink.p.glow, WHITE, 0.6); break;
          case "W": c = WHITE; break;
          case "E": c = EMBER; break;
          case "F": c = FIRE; break;
          case "Y": c = GOLD; break;
          case "x": c = INKY; break;
          case "p": c = ink.fire ? (j % 2 ? EMBER : WHITE) : S[0]; break;
        }
      if (c !== null) b.set(x + i, y + j, c);
    }
  }
}

/** Draws a whole mech. */
export function drawMechArt(p: Pal, P: PoseParams, look: Look): Buf {
  const b = new Buf(ART_W, ART_H);
  const S = p.steel, A = p.armor;
  const key = artKey(look);
  const skinned = key !== look.frame;
  const g = geometry(key, P);
  const { art, hipY } = g;
  const c = P.crouch;
  // a champion's skin is drawn whole: no parts on it
  const fits = skinned ? [] : look.fits;
  const fit = (hp: string) => fits.find((f) => f.hp === hp);
  const backs = fits.filter((f) => f.hp === "back");
  const frameMaker = skinned ? ownPal(SKIN_ART[key].colors) : art.colors ? ownPal(art.colors) : makerPal(FRAMES[look.frame]?.maker ?? "circuit");
  const ink: Ink = { p, m: frameMaker, fire: P.pod, dim: 0 };
  const far: Ink = { ...ink, dim: 1 };

  // --- the frame's own rear works, then back modules (or the stock missile pod), then the far arm
  if (art.rear) paint(b, art.rear.art, g.ox + art.rear.at[0], g.oy + art.rear.at[1], art.rear.lit ? ink : far);
  if (backs[1]) backModule(b, backs[1], g.anchors.back2, P, S);
  if (backs[0]) backModule(b, backs[0], g.anchors.back, P, S);
  else if (!skinned && art.stockPod !== false && FRAMES[look.frame]?.hardpoints.includes("back")) stockPod(b, p, g.anchors.back, P);
  const armL = fit("armL");
  if (armL) farArm(b, armL, g.anchors.armL, P, S);

  // --- legs: the far one in shade, then the hips, then the near one
  const rows = legRows(art, c);
  const top = BASE - rows.length + 1;
  const bl = CX + art.legX[0] + P.backLeg, fx = CX + art.legX[1];
  paint(b, rows, bl, top, far, 1, 2);
  const hx = CX - Math.floor(art.hipW / 2) + Math.min(0, P.lean);
  b.rect(hx, hipY - 2, art.hipW, 4, S[2]);
  b.rect(hx, hipY - 2, art.hipW, 1, S[3]);
  b.rect(hx + 2, hipY + 1, art.hipW - 4, 1, S[1]);
  b.set(hx + 1, hipY - 1, S[4]);
  b.set(hx + art.hipW - 2, hipY - 1, S[1]);
  paint(b, rows, fx, top, ink, 2, 3);
  const legsFit = fit("legs");
  if (legsFit) legModule(b, legsFit, g, fx, bl, S);

  // --- generic modules: housings on the hip rack
  fits.filter((f) => f.hp === "generic").forEach((f, i) => hipBox(b, f, i ? g.anchors.generic2 : g.anchors.generic));

  // --- torso, cockpit and all
  paint(b, art.torso, g.ox, g.oy, ink);
  const chassis = fit("chassis");
  if (chassis) chassisModule(b, chassis, g, S, A);
  const head = fit("head");
  if (head) headModule(b, head, g, S);

  // --- shield (brace)
  if (P.shield) {
    const sx = g.tx + g.tw, sy = g.T + 1;
    b.poly([[sx, sy], [sx + 4, sy + 1], [sx + 4, sy + 13], [sx, sy + 14]], shade(S, 2, 4, sx + 1, sy + 3, 5, 10));
    b.rect(sx + 1, sy + 4, 2, 6, A[3]);
  }

  // --- front arm and what it holds
  frontArm(b, fit("armR"), g, P, ink);

  if (look.scorch > 0) scorch(b, look.scorch, key);
  return b;
}

function stockPod(b: Buf, p: Pal, [ax, ay]: [number, number], P: PoseParams): void {
  // the stock Potshot launcher: a small twin-tube box on a strut
  const S = p.steel, A = p.armor;
  const px = ax + 1, py = ay + 1;
  b.rect(px + 3, py + 5, 2, 3, S[1]);
  b.poly([[px, py + 1], [px + 1, py], [px + 7, py], [px + 7, py + 5], [px, py + 5]], shade(S, 2, 4, px + 2, py + 1, 7, 5));
  b.rect(px + 1, py, 6, 1, A[3]);
  b.rect(px, py + 4, 7, 1, S[1]);
  const hole = P.pod ? p.glow : S[0];
  b.rect(px + 5, py + 1, 2, 1, hole);
  b.rect(px + 5, py + 3, 2, 1, hole);
  if (P.pod) {
    b.set(px + 7, py + 1, WHITE);
    b.set(px + 7, py + 3, WHITE);
  }
}

/** A bright pixel on a Mk II part. */
function mk2(b: Buf, f: Fit, x: number, y: number, m: MakerPal): void {
  if (f.mk >= 2) {
    b.set(x, y, WHITE);
    b.set(x + 1, y, m.accent);
  }
}

function box(b: Buf, x: number, y: number, w: number, h: number, m: MakerPal): void {
  b.rect(x, y, w, h, m.main);
  b.rect(x, y, w, 1, m.lit);
  b.rect(x, y + h - 1, w, 1, m.dark);
  b.rect(x + w - 1, y + 1, 1, h - 1, m.dark);
}

function backModule(b: Buf, f: Fit, [ax, ay]: [number, number], P: PoseParams, S: RGBA[]): void {
  const m = makerPal(MODULES[f.id].maker);
  switch (moduleArt(f.id)) {
    case "wings":
      b.poly([[ax + 4, ay + 6], [ax - 5, ay - 5], [ax + 1, ay + 6]], m.main);
      b.poly([[ax + 7, ay + 5], [ax - 1, ay - 6], [ax + 4, ay + 5]], m.lit);
      b.line(ax - 5, ay - 5, ax + 3, ay + 6, m.accent);
      mk2(b, f, ax - 1, ay - 5, m);
      break;
    case "artillery":
    case "siegecannon": {
      const long = moduleArt(f.id) === "siegecannon";
      box(b, ax, ay + 2, 6, 5, m);
      const ex = long ? ax + 16 : ax + 6, ey = long ? ay - 1 : ay - 5;
      b.line(ax + 3, ay + 2, ex, ey, S[3]);
      b.line(ax + 3, ay + 3, ex, ey + 1, S[1]);
      b.set(ex, ey, P.pod ? EMBER : m.accent);
      mk2(b, f, ax + 1, ay + 3, m);
      break;
    }
    case "clusterpod":
      box(b, ax - 1, ay - 1, 9, 8, m);
      for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) b.set(ax + 1 + i * 2, ay + 1 + j * 2, P.pod ? EMBER : S[0]);
      mk2(b, f, ax + 6, ay, m);
      break;
    case "twinrack":
      box(b, ax, ay - 2, 8, 4, m);
      box(b, ax + 1, ay + 3, 8, 4, m);
      b.rect(ax + 2, ay - 1, 2, 2, P.pod ? EMBER : S[0]);
      b.rect(ax + 3, ay + 4, 2, 2, P.pod ? EMBER : S[0]);
      mk2(b, f, ax + 6, ay - 2, m);
      break;
    case "minelayer":
      box(b, ax, ay, 7, 6, m);
      b.rect(ax - 1, ay + 5, 3, 3, S[1]);
      b.set(ax + 2, ay + 2, m.accent);
      mk2(b, f, ax + 5, ay + 1, m);
      break;
    case "emitter":
      b.rect(ax + 3, ay + 2, 2, 6, S[2]);
      b.line(ax, ay - 1, ax + 7, ay + 2, m.main);
      b.line(ax, ay, ax + 6, ay + 3, m.lit);
      b.set(ax + 3, ay, m.accent);
      mk2(b, f, ax + 6, ay + 1, m);
      break;
    case "uplink":
      b.rect(ax + 3, ay - 4, 1, 10, S[3]);
      b.rect(ax + 1, ay + 3, 5, 4, m.main);
      b.set(ax + 3, ay - 5, m.accent);
      mk2(b, f, ax + 4, ay + 4, m);
      break;
    case "gravitywell":
      b.rect(ax + 1, ay, 5, 5, m.dark);
      b.rect(ax + 2, ay + 1, 3, 3, m.main);
      b.set(ax + 3, ay + 2, m.accent);
      b.set(ax + 2, ay + 1, WHITE);
      mk2(b, f, ax + 5, ay, m);
      break;
    case "overdrive":
      box(b, ax, ay, 6, 7, m);
      b.rect(ax - 1, ay + 7, 3, 2, S[1]);
      b.set(ax, ay + 9, P.pod ? FIRE : EMBER);
      mk2(b, f, ax + 4, ay + 1, m);
      break;
    default:
      box(b, ax, ay, 7, 6, m);
      b.rect(ax + 1, ay + 2, 5, 1, m.accent);
      mk2(b, f, ax + 5, ay + 1, m);
  }
}

function chassisModule(b: Buf, f: Fit, g: Geometry, S: RGBA[], A: RGBA[]): void {
  const m = makerPal(MODULES[f.id].maker);
  const [ax, ay] = g.anchors.chassis;
  const { tx, T, hipY } = g;
  const body = { tw: g.tw };
  switch (moduleArt(f.id)) {
    case "blinkdrive":
    case "echo":
    case "martyr":
    case "overclock": {
      const core = moduleArt(f.id) === "martyr" ? FIRE : moduleArt(f.id) === "overclock" ? EMBER : m.accent;
      b.rect(ax, ay, 4, 4, m.dark);
      b.rect(ax + 1, ay + 1, 2, 2, core);
      b.set(ax + 1, ay + 1, WHITE);
      if (moduleArt(f.id) === "overclock") for (let i = 0; i < 4; i++) b.set(ax - 1 + i * 2, ay + 4, EMBER);
      mk2(b, f, ax + 3, ay - 1, m);
      break;
    }
    case "bulldozer":
      // a dozer blade low in front
      b.rect(tx + body.tw, hipY - 5, 3, 8, m.main);
      b.rect(tx + body.tw + 2, hipY - 5, 1, 8, m.lit);
      b.rect(tx + body.tw - 1, hipY - 2, 2, 2, S[1]);
      mk2(b, f, tx + body.tw, hipY - 5, m);
      break;
    case "repulsor":
      for (let i = 0; i < 6; i++) b.set(ax - 1 + i, ay + (i === 0 || i === 5 ? 1 : 0), m.accent);
      for (let i = 0; i < 6; i++) b.set(ax - 1 + i, ay + 3 - (i === 0 || i === 5 ? 1 : 0), m.accent);
      mk2(b, f, ax + 2, ay + 1, m);
      break;
    case "lamellar": {
      // rows of laced plates over the chest
      const w = Math.min(g.tw - 3, 9);
      for (let r = 0; r < 3; r++) {
        b.rect(tx + 2, T + 2 + r * 2, w, 1, r % 2 ? m.dark : m.main);
        for (let i = 0; i < w; i += 2) b.set(tx + 2 + i + (r % 2), T + 3 + r * 2, m.accent);
      }
      mk2(b, f, tx + w, T + 2, m);
      break;
    }
    case "repairrig":
      b.rect(ax, ay + 1, 4, 2, m.main);
      b.rect(ax + 1, ay, 2, 4, m.main);
      b.set(ax + 1, ay + 1, WHITE);
      mk2(b, f, ax + 3, ay - 1, m);
      break;
    case "scrapcharge":
      for (let i = 0; i < 3; i++) {
        b.rect(ax - 1 + i * 2, ay, 1, 4, m.main);
        b.set(ax - 1 + i * 2, ay, m.accent);
      }
      mk2(b, f, ax + 4, ay, m);
      break;
    default: {
      // armour plates bolted over the chest
      const w = Math.min(body.tw - 4, 8);
      b.rect(tx + 2, T + 2, w, 5, m.main);
      b.rect(tx + 2, T + 2, w, 1, m.lit);
      b.rect(tx + 2, T + 4, w, 1, m.dark);
      b.set(tx + 3, T + 3, S[4]);
      b.set(tx + w, T + 5, S[4]);
      if (moduleArt(f.id) === "counterweight") b.rect(tx + 1, T + 7, w + 2, 3, S[1]);
      mk2(b, f, tx + w - 1, T + 3, m);
    }
  }
  void A;
}

function headModule(b: Buf, f: Fit, g: Geometry, S: RGBA[]): void {
  const m = makerPal(MODULES[f.id].maker);
  const [ax, ay] = g.anchors.head;
  const [front, T] = g.face;
  switch (moduleArt(f.id)) {
    case "visor":
      b.rect(front - 6, T + 2, 7, 1, m.main);
      b.rect(front - 5, T + 3, 5, 2, m.accent);
      b.set(front - 2, T + 3, WHITE);
      mk2(b, f, front - 6, T + 2, m);
      break;
    case "drone":
      // a little drone hovering over the head
      b.rect(ax - 2, ay - 7, 4, 2, m.main);
      b.rect(ax - 4, ay - 8, 8, 1, S[3]);
      b.set(ax, ay - 6, m.accent);
      mk2(b, f, ax + 1, ay - 7, m);
      break;
    case "tusk":
      b.poly([[front - 1, T + 5], [front + 6, T + 7], [front - 1, T + 9]], S[4]);
      b.line(front - 1, T + 6, front + 5, T + 7, WHITE);
      b.rect(front - 3, T + 5, 3, 4, m.main);
      mk2(b, f, front - 3, T + 5, m);
      break;
    case "emp":
      b.rect(ax + 1, ay - 5, 1, 5, S[3]);
      b.set(ax + 1, ay - 6, m.accent);
      b.set(ax, ay - 7, m.accent);
      b.set(ax + 2, ay - 7, m.accent);
      mk2(b, f, ax + 2, ay - 2, m);
      break;
    case "jaws":
      b.rect(front - 5, T + 6, 6, 3, m.main);
      for (let i = 0; i < 3; i++) b.set(front - 4 + i * 2, T + 6, WHITE);
      mk2(b, f, front - 5, T + 7, m);
      break;
    case "mempo":
      // a lacquered face mask with a red mouth guard under the eyes
      b.rect(front - 5, T + 3, 5, 3, m.main);
      b.rect(front - 5, T + 3, 5, 1, m.lit);
      b.set(front - 4, T + 5, m.accent);
      b.set(front - 2, T + 5, m.accent);
      b.set(front - 3, T + 4, m.accent);
      mk2(b, f, front - 5, T + 4, m);
      break;
    case "predictive":
      b.rect(front - 1, T + 1, 3, 3, m.dark);
      b.set(front, T + 2, m.accent);
      b.set(front + 1, T + 2, WHITE);
      mk2(b, f, front - 1, T, m);
      break;
    default:
      box(b, ax - 1, ay - 3, 5, 3, m);
      mk2(b, f, ax, ay - 3, m);
  }
}

function hipBox(b: Buf, f: Fit, [ax, ay]: [number, number]): void {
  const m = makerPal(MODULES[f.id].maker);
  box(b, ax, ay, 4, 4, m);
  b.set(ax + 1, ay + 1, m.accent);
  mk2(b, f, ax + 2, ay, m);
}

function legModule(b: Buf, f: Fit, g: Geometry, fx: number, bl: number, S: RGBA[]): void {
  const m = makerPal(MODULES[f.id].maker);
  const [gx, , gw] = g.art.greave;
  const y = g.anchors.legs[1];
  // greaves on both shins
  for (const x of [bl + gx, fx + gx]) {
    b.rect(x, y, gw + 1, 3, x === fx + gx ? m.main : m.dark);
    b.rect(x, y, gw + 1, 1, x === fx + gx ? m.lit : m.main);
  }
  if (moduleArt(f.id) === "wingstep") {
    // a red streak on the heel: the greaves that carry a cut past you
    b.rect(fx + gx - 2, BASE - 3, 2, 1, m.accent);
    b.set(fx + gx - 3, BASE - 2, m.accent);
  }
  if (moduleArt(f.id) === "sprint" || moduleArt(f.id) === "overdrive") {
    b.rect(fx + gx - 2, BASE - 4, 2, 2, S[1]);
    b.set(fx + gx - 3, BASE - 3, EMBER);
  }
  if (moduleArt(f.id) === "anchorspikes") for (const x of [bl + gx - 1, fx + gx - 1, fx + gx + gw + 2]) b.rect(x, BASE + 1, 1, 2, S[4]);
  if (moduleArt(f.id) === "stomp") b.rect(fx + gx - 1, y - 3, gw + 3, 2, m.accent);
  mk2(b, f, fx + gx + 1, y + 1, m);
}

/** The far arm: a weapon or shield behind the body, in the shade. */
function farArm(b: Buf, f: Fit, [ax, ay]: [number, number], P: PoseParams, S: RGBA[]): void {
  const m = makerPal(MODULES[f.id].maker);
  const dark: MakerPal = { main: m.dark, lit: m.main, dark: S[0], accent: m.accent };
  b.rect(ax, ay, 4, 4, S[1]);
  const hx = ax + 2, hy = ay + 5;
  b.rect(ax + 1, ay + 3, 2, 3, S[1]);
  armTool(b, f, hx, hy, P.arm === "forward" ? "forward" : "rest", dark, S, true);
}

function frontArm(b: Buf, f: Fit | undefined, g: Geometry, P: PoseParams, ink: Ink): void {
  const S = ink.p.steel;
  const [sx, sy] = g.anchors.armR;
  const m = f ? makerPal(MODULES[f.id].maker) : null;
  const { arm: style, hand, pauldron } = g.art;
  // the arm: thin struts, a standard limb, or a heavy piston arm; the hand always ends at the same point
  const w = style === "thin" ? 2 : style === "heavy" ? 4 : 3;
  let hx: number, hy: number;
  const A = ink.p.armor;
  if (P.arm === "rest") {
    const x0 = style === "heavy" ? sx + 1 : sx + 2;
    if (style !== "thin") {
      b.rect(x0, sy + 4, w, 5, S[2]);
      b.rect(x0, sy + 4, 1, 5, S[3]);
      b.rect(x0, sy + 6, w, 1, S[1]);
    }
    if (style === "heavy") {
      // an armoured forearm over the piston
      b.rect(sx + 1, sy + 6, 5, 4, A[2]);
      b.rect(sx + 1, sy + 6, 5, 1, A[4]);
      b.rect(sx + 1, sy + 7, 1, 3, A[3]);
      b.rect(sx + 5, sy + 7, 1, 3, A[1]);
      b.rect(sx + 2, sy + 10, 4, 1, S[3]);
      b.rect(sx + 1, sy + 9, 5, 1, A[0]);
      hx = sx + 5;
      hy = sy + 10;
    } else if (style === "thin") {
      // a light frame's arm is shorter: it doesn't drag its hand along the floor
      b.rect(sx + 2, sy + 4, 2, 3, S[2]);
      b.rect(sx + 2, sy + 4, 1, 3, S[3]);
      b.rect(sx + 2, sy + 7, 3, 2, S[3]);
      hx = sx + 4;
      hy = sy + 8;
    } else {
      b.rect(sx + 2, sy + 9, 4, 2, S[3]);
      hx = sx + 5;
      hy = sy + 10;
    }
  } else if (P.arm === "raise") {
    b.rect(sx + 1, sy - 3, w, 4, S[2]);
    b.rect(sx + 1, sy - 3, 1, 4, S[3]);
    b.rect(sx, sy - 4, style === "heavy" ? 5 : 4, 2, S[3]);
    hx = sx + 1;
    hy = sy - 4;
  } else {
    b.rect(sx + 3, sy + 3, 4, w === 2 ? 2 : 3, S[2]);
    b.rect(sx + 3, sy + 3, 4, 1, S[3]);
    b.rect(sx + 6, sy + 2, 2, style === "heavy" ? 5 : 4, S[3]);
    if (style === "heavy") {
      b.rect(sx + 3, sy + 2, 4, 4, A[2]);
      b.rect(sx + 3, sy + 2, 4, 1, A[4]);
    }
    hx = sx + 7;
    hy = sy + 3;
  }
  paint(b, pauldron.art, sx + pauldron.at[0], sy + pauldron.at[1], ink, 2, 4);
  if (m) b.rect(sx + 1, sy + pauldron.at[1], 4, 1, m.accent);
  if (!f || !m) return stockHand(b, hand, hx, hy, P.arm, ink);
  armTool(b, f, hx, hy, P.arm, m, S, false);
}

/** What a bare arm ends in: each maker's idea of a jab. */
function stockHand(b: Buf, hand: FrameArt["hand"], hx: number, hy: number, arm: string, ink: Ink): void {
  const S = ink.p.steel, A = ink.p.armor;
  const [dx, dy] = DIRS[arm];
  const at = (k: number): [number, number] => [Math.round(hx + dx * k), Math.round(hy + dy * k)];
  switch (hand) {
    case "fist": {
      const [x, y] = at(1);
      b.rect(x - 1, y - 1, 5, 4, S[3]);
      b.rect(x - 1, y - 1, 5, 1, S[5]);
      b.rect(x + 3, y, 1, 3, S[1]);
      b.rect(x - 1, y + 2, 5, 1, S[2]);
      for (let i = 0; i < 3; i++) b.set(x + i, y + 1, S[1]);
      b.set(x - 1, y, A[3]);
      return;
    }
    case "talon": {
      const [x, y] = at(3);
      b.line(hx, hy, x, y, S[3]);
      b.set(x + 1, y, S[5]);
      b.set(x + 1, y + 1, S[4]);
      b.set(x - 1, y + 1, S[4]);
      b.set(x, y + 2, S[3]);
      return;
    }
    case "claw": {
      const [x, y] = at(4);
      b.line(hx, hy, x, y, S[3]);
      b.line(hx + 1, hy, x + 1, y, S[2]);
      b.set(x + 2, y - 1, S[5]);
      b.set(x + 2, y + 1, S[4]);
      b.set(x + 3, y + 2, S[3]);
      b.set(x + 3, y - 2, S[4]);
      return;
    }
    case "spike": {
      // a stubby gauntlet with a short spike: a shield arm's jab
      b.rect(hx - 1, hy - 1, 4, 4, S[3]);
      b.rect(hx - 1, hy - 1, 4, 1, A[3]);
      const [x, y] = at(5);
      b.line(hx + 1, hy + 1, x + 1, y + 1, S[4]);
      b.set(x + 1, y + 1, WHITE);
      return;
    }
    case "katana": {
      // a long, thin blade with a guard at the hand: the duellist's jab
      const [x, y] = at(9);
      b.line(hx, hy, x, y, S[5]);
      b.line(hx + 1, hy + 1, x + 1, y + 1, S[3]);
      b.set(x, y, WHITE);
      b.rect(hx - 1, hy - 1, 2, 2, ink.m.accent);
      return;
    }
    case "needle": {
      const [x, y] = at(8);
      b.rect(hx - 1, hy - 1, 3, 3, S[3]);
      b.line(hx, hy, x, y, S[4]);
      b.set(x, y, ink.m.accent);
      return;
    }
    default:
      blade(b, hx, hy, arm, S, false);
  }
}

const DIRS: Record<string, [number, number]> = { rest: [0.55, 0.85], raise: [-0.6, -0.8], forward: [1, -0.1] };

function blade(b: Buf, hx: number, hy: number, arm: string, S: RGBA[], big: boolean): void {
  const [dx, dy] = DIRS[arm];
  const len = big ? 10 : 7;
  const x1 = Math.round(hx + dx * len), y1 = Math.round(hy + dy * len);
  b.line(hx, hy, x1, y1, S[5]);
  b.line(hx + 1, hy, x1 + 1, y1, S[4]);
  b.line(hx, hy + 1, x1, y1 + 1, S[2]);
  if (big) {
    b.line(hx + 2, hy, x1 + 2, y1, S[4]);
    b.line(hx - 1, hy + 1, x1 - 1, y1 + 1, S[2]);
  }
  b.set(x1, y1, WHITE);
}

/** What an arm module looks like in the hand. */
function armTool(b: Buf, f: Fit, hx: number, hy: number, arm: string, m: MakerPal, S: RGBA[], far: boolean): void {
  const [dx, dy] = DIRS[arm];
  const at = (k: number): [number, number] => [Math.round(hx + dx * k), Math.round(hy + dy * k)];
  switch (moduleArt(f.id)) {
    case "piston":
    case "allin": {
      // a big fist (All-In: on a spring)
      const [x, y] = at(2);
      if (moduleArt(f.id) === "allin") b.line(hx, hy, x, y, m.accent);
      b.rect(x - 1, y - 1, 5, 5, m.main);
      b.rect(x - 1, y - 1, 5, 1, m.lit);
      b.rect(x + 3, y, 1, 4, m.dark);
      mk2(b, f, x, y + 1, m);
      break;
    }
    case "cleaver":
      blade(b, hx, hy, arm, S, true);
      b.rect(hx - 1, hy - 1, 3, 3, m.main);
      mk2(b, f, hx, hy - 1, m);
      break;
    case "rail":
    case "furnacecannon": {
      const thick = moduleArt(f.id) === "furnacecannon";
      const [x1, y1] = at(thick ? 7 : 11);
      b.line(hx, hy, x1, y1, S[3]);
      b.line(hx, hy + 1, x1, y1 + 1, thick ? S[2] : m.main);
      if (thick) b.line(hx, hy - 1, x1, y1 - 1, m.main);
      b.rect(hx - 1, hy - 1, 3, 3, m.main);
      b.set(x1 + 1, y1, thick ? EMBER : m.accent);
      mk2(b, f, hx, hy - 1, m);
      break;
    }
    case "harpoon":
    case "grapple": {
      const [x1, y1] = at(8);
      b.line(hx, hy, x1, y1, S[3]);
      b.rect(hx - 1, hy - 1, 3, 3, m.main);
      b.set(x1 + 1, y1 - 1, S[5]);
      b.set(x1 + 1, y1 + 1, S[5]);
      b.set(x1 + 1, y1, m.accent);
      mk2(b, f, hx, hy - 1, m);
      break;
    }
    case "clamps": {
      const [x1, y1] = at(5);
      b.rect(hx - 1, hy - 1, 4, 3, m.main);
      b.line(hx + 2, hy - 1, x1 + 1, y1 - 2, m.lit);
      b.line(hx + 2, hy + 1, x1 + 1, y1 + 2, m.lit);
      mk2(b, f, hx, hy, m);
      break;
    }
    case "katana":
    case "nodachi": {
      // a blade with a lacquered hilt and a guard in the maker's red; the nodachi is a great deal longer
      const long = moduleArt(f.id) === "nodachi";
      const [x1, y1] = at(long ? 14 : 10);
      b.line(hx, hy, x1, y1, S[5]);
      b.line(hx + 1, hy + 1, x1 + 1, y1 + 1, S[3]);
      if (long) b.line(hx + 1, hy, x1 + 1, y1, S[4]);
      b.set(x1, y1, WHITE);
      const [gx, gy] = at(1);
      b.rect(gx - 1, gy - 1, 3, 3, m.accent);
      b.rect(hx - 1, hy - 1, 2, 2, m.main);
      mk2(b, f, hx, hy - 2, m);
      break;
    }
    case "bracer": {
      // a lacquered forearm guard, and a short parrying blade along it
      b.rect(hx - 2, hy - 2, 5, 4, m.main);
      b.rect(hx - 2, hy - 2, 5, 1, m.lit);
      b.set(hx - 1, hy, m.accent);
      b.set(hx + 1, hy, m.accent);
      const [x1, y1] = at(5);
      b.line(hx + 2, hy - 1, x1 + 2, y1 - 1, S[5]);
      mk2(b, f, hx, hy + 1, m);
      break;
    }
    case "towershield":
      b.rect(hx, hy - 9, 3, 12, m.main);
      b.rect(hx, hy - 9, 1, 12, m.lit);
      b.rect(hx + 1, hy - 5, 1, 4, m.accent);
      mk2(b, f, hx + 1, hy - 8, m);
      break;
    default:
      if (!far) blade(b, hx, hy, arm, S, false);
      b.rect(hx - 1, hy - 1, 3, 3, m.main);
      mk2(b, f, hx, hy - 1, m);
  }
}

/** Soot over the armour, and at level 2 a few embers and a crack. */
function scorch(b: Buf, level: number, frame: string): void {
  let seed = 0;
  for (const ch of frame) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const hash = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263 + seed) >>> 0;
    h = ((h ^ (h >>> 13)) * 1274126177) >>> 0;
    return (h & 1023) / 1024;
  };
  const p = 0.08 + 0.1 * level;
  const src = b.clone();
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      const px = src.get(x, y);
      if (!(px >>> 24)) continue;
      // soot gathers in clumps: a pixel goes dark when it and a neighbour both roll low
      if (hash(x, y) < p && hash(x + 1, y) < p * 3) b.set(x, y, mix(px, SOOT, 0.65));
    }
  if (level >= 2) {
    let n = 0;
    for (let y = 8; y < b.h - 6 && n < 3; y += 5)
      for (let x = 10; x < b.w - 10 && n < 3; x += 3)
        if (src.get(x, y) >>> 24 && hash(x, y) > 0.93) {
          b.set(x, y, n % 2 ? EMBER : FIRE);
          b.set(x, y - 1, mix(src.get(x, y - 1), SOOT, 0.7));
          n++;
        }
  }
}
