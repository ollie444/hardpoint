// Mech art: a procedural body per frame (light, medium or heavy) with anchors on each hardpoint, where fitted
// modules draw their overlay in their maker's colours. Mk II parts get a glow pixel; a battered or Damaged frame
// gets scorch marks. Everything is placeholder pixel art drawn in code, sized for the hex board.

import { Buf, type RGBA, fromHex, mix, bayer } from "./pix";
import { FRAMES, MODULES, MAKERS, hardpointType, type Hardpoint } from "../../engine";

/** The raw buffer (before the outline adds a pixel each side). */
export const ART_W = 46;
export const ART_H = 38;
/** Feet: the bottom row of the feet and the body's centre line. */
const BASE = 34;
const CX = 19;

export interface Fit {
  hp: Hardpoint;
  id: string;
  mk: number;
}

/** What a mech looks like: its frame, the parts on it, and how battered it is (0-2). */
export interface Look {
  frame: string;
  fits: Fit[];
  scorch: number;
}

export const STOCK_LOOK: Look = { frame: "journeyman", fits: [], scorch: 0 };

export const lookKey = (l: Look): string => `${l.frame}|${l.fits.map((f) => `${f.hp}:${f.id}:${f.mk}`).join(",")}|${l.scorch}`;

/** Which hardpoint each module sits in: kits list their modules in hardpoint order. */
export function fitsOf(frame: string, modules: readonly { id: string; mk: number }[]): Fit[] {
  const hps = FRAMES[frame]?.hardpoints ?? [];
  const used = new Set<number>();
  const out: Fit[] = [];
  for (const m of modules) {
    const def = MODULES[m.id];
    if (!def) continue;
    const i = hps.findIndex((h, k) => !used.has(k) && hardpointType(h) === def.slot);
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

interface Body {
  tw: number;
  th: number;
  leg: number;
  legW: number;
  stance: number;
  legs: "straight" | "digi" | "stump";
  torso: "wedge" | "sleek" | "box";
  head: "antenna" | "fin" | "horns" | "stacks" | "mast" | "brow" | "spool" | "halo";
  /** Entry frames show bare struts; flagships wear a crest and pauldron in the maker's colours. */
  grade?: "entry" | "flagship";
}

const BODIES: Record<string, Body> = {
  journeyman: { tw: 15, th: 11, leg: 9, legW: 4, stance: 7, legs: "straight", torso: "wedge", head: "antenna" },
  swiftlet: { tw: 12, th: 9, leg: 11, legW: 3, stance: 8, legs: "digi", torso: "sleek", head: "fin" },
  bullhorn: { tw: 19, th: 13, leg: 8, legW: 6, stance: 8, legs: "stump", torso: "box", head: "horns" },
  pyre: { tw: 16, th: 11, leg: 9, legW: 4, stance: 7, legs: "straight", torso: "wedge", head: "stacks" },
  spotter: { tw: 14, th: 11, leg: 11, legW: 3, stance: 8, legs: "straight", torso: "wedge", head: "mast" },
  rampart: { tw: 20, th: 12, leg: 7, legW: 6, stance: 9, legs: "stump", torso: "box", head: "brow" },
  weaver: { tw: 14, th: 10, leg: 10, legW: 3, stance: 9, legs: "digi", torso: "sleek", head: "spool" },
  oracle: { tw: 12, th: 10, leg: 9, legW: 3, stance: 6, legs: "straight", torso: "sleek", head: "halo" },
  // entry frames: leaner takes on the line frames, struts showing
  contender: { tw: 14, th: 10, leg: 9, legW: 4, stance: 7, legs: "straight", torso: "wedge", head: "antenna", grade: "entry" },
  kitehawk: { tw: 11, th: 8, leg: 10, legW: 3, stance: 7, legs: "digi", torso: "sleek", head: "fin", grade: "entry" },
  mule: { tw: 17, th: 12, leg: 7, legW: 5, stance: 7, legs: "stump", torso: "box", head: "horns", grade: "entry" },
  lookout: { tw: 13, th: 10, leg: 10, legW: 3, stance: 7, legs: "straight", torso: "wedge", head: "mast", grade: "entry" },
  picket: { tw: 17, th: 11, leg: 7, legW: 5, stance: 8, legs: "stump", torso: "box", head: "brow", grade: "entry" },
  shrike: { tw: 13, th: 9, leg: 9, legW: 3, stance: 8, legs: "digi", torso: "sleek", head: "spool", grade: "entry" },
  tinder: { tw: 14, th: 10, leg: 9, legW: 4, stance: 7, legs: "straight", torso: "wedge", head: "stacks", grade: "entry" },
  abacus: { tw: 11, th: 9, leg: 9, legW: 3, stance: 6, legs: "straight", torso: "sleek", head: "halo", grade: "entry" },
  // flagships: bigger, armoured, crested
  peregrine: { tw: 15, th: 11, leg: 12, legW: 4, stance: 9, legs: "digi", torso: "sleek", head: "fin", grade: "flagship" },
  juggernaut: { tw: 22, th: 14, leg: 9, legW: 7, stance: 9, legs: "stump", torso: "box", head: "horns", grade: "flagship" },
  longsight: { tw: 17, th: 12, leg: 12, legW: 4, stance: 9, legs: "straight", torso: "wedge", head: "mast", grade: "flagship" },
  citadel: { tw: 22, th: 13, leg: 8, legW: 7, stance: 10, legs: "stump", torso: "box", head: "brow", grade: "flagship" },
  spindle: { tw: 17, th: 12, leg: 11, legW: 4, stance: 10, legs: "digi", torso: "sleek", head: "spool", grade: "flagship" },
  kiln: { tw: 19, th: 13, leg: 10, legW: 5, stance: 8, legs: "straight", torso: "wedge", head: "stacks", grade: "flagship" },
  sibyl: { tw: 15, th: 12, leg: 11, legW: 4, stance: 7, legs: "straight", torso: "sleek", head: "halo", grade: "flagship" },
};

/** Where things are for a frame in a pose: the torso box and one point per hardpoint. */
export interface Geometry {
  T: number;
  tx: number;
  hipY: number;
  body: Body;
  anchors: Record<string, [number, number]>;
}

export function geometry(frame: string, P: PoseParams): Geometry {
  const body = BODIES[frame] ?? BODIES.journeyman;
  const hipY = BASE - 2 - body.leg + P.crouch;
  const T = hipY - body.th + 1;
  const tx = CX - Math.floor(body.tw / 2) + P.lean;
  return {
    T,
    tx,
    hipY,
    body,
    anchors: {
      head: [tx + body.tw - 5, T - 1],
      chassis: [tx + Math.floor(body.tw / 2) - 2, T + Math.floor(body.th / 2) - 1],
      back: [tx - 2, T - 3],
      back2: [tx + 3, T - 6],
      armL: [tx + 2, T + 2],
      armR: [tx + body.tw - 3, T + 1],
      legs: [CX + 2, hipY + Math.floor(body.leg / 2)],
      generic: [tx + 1, hipY - 2],
      generic2: [tx + 5, hipY - 2],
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

interface MakerPal {
  main: RGBA;
  accent: RGBA;
  dark: RGBA;
  lit: RGBA;
}

const makerPal = (id: string): MakerPal => {
  const m = MAKERS[id as keyof typeof MAKERS] ?? MAKERS.circuit;
  const [a, b, d] = m.colors.map((c) => fromHex(c));
  // an accent too dark to read against the steel (Brannock's black) gives way to the main colour
  const dim = (c: RGBA) => (c & 255) + ((c >>> 8) & 255) + ((c >>> 16) & 255) < 200;
  return { main: a, accent: dim(b) ? mix(a, WHITE, 0.4) : b, dark: d, lit: mix(a, WHITE, 0.35) };
};

/** Draws a whole mech. */
export function drawMechArt(p: Pal, P: PoseParams, look: Look): Buf {
  const b = new Buf(ART_W, ART_H);
  const S = p.steel, A = p.armor;
  const g = geometry(look.frame, P);
  const { T, tx, hipY, body } = g;
  const c = P.crouch;
  const fit = (hp: string) => look.fits.find((f) => f.hp === hp);
  const backs = look.fits.filter((f) => f.hp === "back");
  const frameMaker = makerPal(FRAMES[look.frame]?.maker ?? "circuit");

  // --- behind the body: back modules (or the stock missile pod), the far arm
  if (backs[1]) backModule(b, backs[1], g.anchors.back2, P, S);
  if (backs[0]) backModule(b, backs[0], g.anchors.back, P, S);
  else stockPod(b, p, g.anchors.back, P);
  const armL = fit("armL");
  if (armL) farArm(b, armL, g.anchors.armL, P, S);

  // --- back leg
  const bl = CX - body.stance + P.backLeg;
  leg(b, bl, hipY, body, shade(S, 1, 2, bl + 1, hipY + 3, 6, 8), S[1], S[2], c);

  // --- hips
  const hx = CX - 5 + Math.min(0, P.lean);
  b.rect(hx, hipY - 2, 10 + (body.torso === "box" ? 2 : 0), 4, S[2]);
  b.rect(hx, hipY - 2, 10 + (body.torso === "box" ? 2 : 0), 1, S[3]);
  b.rect(hx + 2, hipY + 1, 6, 1, S[1]);

  // --- front leg, knee guard in team colour
  const fx = CX + 1;
  leg(b, fx, hipY, body, shade(S, 2, 3, fx + 1, hipY + 2, 6, 8), S[2], S[3], c);
  const kneeY = hipY + Math.floor(body.leg / 2) - 1 + Math.floor(c / 2);
  b.rect(fx, kneeY, body.legW + 1, 2, A[2]);
  b.rect(fx, kneeY, body.legW + 1, 1, A[3]);
  const legsFit = fit("legs");
  if (legsFit) legModule(b, legsFit, fx, bl, hipY, body, S);

  // --- generic modules: housings on the hip rack
  look.fits.filter((f) => f.hp === "generic").forEach((f, i) => hipBox(b, f, i ? g.anchors.generic2 : g.anchors.generic));

  // --- torso
  torso(b, tx, T, body, shade(A, 1, 3, tx + body.tw / 2 - 1, T + 4, 14, 10), A, S, frameMaker);
  const chassis = fit("chassis");
  if (chassis) chassisModule(b, chassis, g, S, A);

  // --- cockpit visor, facing forward
  const vx = tx + body.tw - 5;
  b.rect(vx, T + 3, 5, 3, S[0]);
  b.rect(vx, T + 3, 4, 2, p.glow);
  b.set(vx + 1, T + 3, WHITE);
  b.set(vx + 2, T + 3, mix(p.glow, WHITE, 0.6));

  // --- the frame's head feature, then the head module
  headFeature(b, body, tx, T, p, S, A, frameMaker);
  const head = fit("head");
  if (head) headModule(b, head, g.anchors.head, tx, T, body, p, S);

  // --- shield (brace)
  if (P.shield) {
    const sx = tx + body.tw, sy = T + 1;
    b.poly([[sx, sy], [sx + 4, sy + 1], [sx + 4, sy + 13], [sx, sy + 14]], shade(S, 2, 4, sx + 1, sy + 3, 5, 10));
    b.rect(sx + 1, sy + 4, 2, 6, A[3]);
  }

  // --- front arm and what it holds
  frontArm(b, fit("armR"), g.anchors.armR, P, S, A);

  if (look.scorch > 0) scorch(b, look.scorch, look.frame);
  return b;
}

// ------------------------------------------------------------------------------------------------ body parts

function leg(b: Buf, x: number, top: number, body: Body, fill: (x: number, y: number) => RGBA, foot: RGBA, footLit: RGBA, crouch: number): void {
  const w = body.legW, bottom = BASE;
  if (body.legs === "digi") {
    // reverse knee: thigh back, shin forward
    const mid = top + Math.floor(body.leg / 2) + Math.floor(crouch / 2);
    b.poly([[x, top], [x + w, top], [x + w - 2, mid], [x - 2, mid]], fill);
    b.poly([[x - 2, mid], [x - 2 + w, mid], [x + w + 1, bottom - 2], [x + 1, bottom - 2]], fill);
    b.rect(x - 1, bottom - 1, w + 4, 2, foot);
    b.rect(x - 1, bottom - 1, w + 3, 1, footLit);
    b.set(x + w + 3, bottom, foot);
  } else if (body.legs === "stump") {
    b.poly([[x - 1, top], [x + w, top], [x + w + 1, bottom - 3], [x - 1, bottom - 3]], fill);
    b.rect(x - 2, bottom - 3, w + 5, 4, foot);
    b.rect(x - 2, bottom - 3, w + 4, 1, footLit);
  } else {
    b.poly([[x, top], [x + w, top], [x + w + 1, bottom - 2], [x, bottom - 2]], fill);
    b.rect(x - 1, bottom - 2, w + 4, 3, foot);
    b.rect(x - 1, bottom - 2, w + 3, 1, footLit);
  }
}

function torso(b: Buf, tx: number, T: number, body: Body, fill: (x: number, y: number) => RGBA, A: RGBA[], S: RGBA[], trim: MakerPal): void {
  const w = body.tw, h = body.th;
  if (body.torso === "box") {
    b.poly([[tx, T + 1], [tx + 1, T], [tx + w - 1, T], [tx + w, T + 1], [tx + w, T + h - 1], [tx + w - 1, T + h], [tx + 1, T + h], [tx, T + h - 1]], fill);
    // heavy shoulder plate over the top edge
    b.rect(tx - 1, T - 1, 8, 4, A[2]);
    b.rect(tx - 1, T - 1, 8, 1, A[4]);
    b.rect(tx, T + 2, 6, 1, A[0]);
    for (let y = T + 6; y <= T + h - 3; y += 2) b.rect(tx + 3, y, 5, 1, A[0]);
  } else if (body.torso === "sleek") {
    b.poly([[tx + 2, T + 1], [tx + 4, T], [tx + w - 2, T], [tx + w, T + 2], [tx + w - 1, T + h - 2], [tx + w - 4, T + h], [tx + 3, T + h], [tx, T + h - 4]], fill);
    b.rect(tx + 3, T + h - 4, 4, 1, A[0]);
  } else {
    b.poly([[tx + 1, T + 2], [tx + 3, T], [tx + w - 3, T], [tx + w, T + 3], [tx + w, T + h - 2], [tx + w - 3, T + h], [tx + 2, T + h], [tx, T + h - 3]], fill);
    for (let y = T + 6; y <= T + h - 2; y += 2) b.rect(tx + 3, y, 4, 1, A[0]);
  }
  b.rect(tx + Math.floor(w / 2), T + 1, 1, h - 2, A[1]);
  // the maker's trim along the belly
  b.rect(tx + 2, T + h - 2, Math.max(3, w - 7), 1, trim.accent);
  if (body.grade === "entry") {
    // a bare frame: cross-bracing where the armour would go
    b.line(tx + 2, T + 3, tx + 6, T + h - 3, S[1]);
    b.line(tx + 6, T + 3, tx + 2, T + h - 3, S[1]);
  } else if (body.grade === "flagship") {
    // a pauldron in the maker's colours and a gold rivet line: the champion's frame
    b.rect(tx - 2, T - 2, 9, 3, trim.main);
    b.rect(tx - 2, T - 2, 9, 1, trim.accent);
    for (let x = tx + 2; x < tx + w - 2; x += 3) b.set(x, T + h - 4, GOLD);
  }
}

function headFeature(b: Buf, body: Body, tx: number, T: number, p: Pal, S: RGBA[], A: RGBA[], trim: MakerPal): void {
  const w = body.tw;
  switch (body.head) {
    case "antenna":
      b.rect(tx + 4, T - 2, 1, 2, S[3]);
      b.set(tx + 4, T - 3, p.glow);
      break;
    case "fin":
      b.poly([[tx + 3, T + 1], [tx + 8, T + 1], [tx + 1, T - 4]], trim.main);
      b.line(tx + 1, T - 4, tx + 7, T, trim.accent);
      break;
    case "horns":
      // bull horns curving forward off the brow
      b.line(tx + w - 4, T, tx + w, T - 3, S[5]);
      b.line(tx + w - 3, T, tx + w + 1, T - 3, S[4]);
      b.set(tx + w + 2, T - 4, WHITE);
      b.line(tx + w - 9, T, tx + w - 6, T - 3, S[3]);
      break;
    case "stacks":
      // exhaust stacks with a glow at the tips
      b.rect(tx + 1, T - 5, 2, 6, S[2]);
      b.rect(tx + 4, T - 4, 2, 5, S[2]);
      b.rect(tx + 1, T - 5, 2, 1, FIRE);
      b.rect(tx + 4, T - 4, 2, 1, EMBER);
      break;
    case "mast":
      b.rect(tx + 4, T - 6, 1, 6, S[3]);
      b.rect(tx + 2, T - 7, 5, 2, trim.main);
      b.set(tx + 6, T - 7, trim.accent);
      break;
    case "brow":
      b.rect(tx + w - 7, T - 1, 8, 2, S[3]);
      b.rect(tx + w - 7, T - 1, 8, 1, S[4]);
      b.rect(tx + 7, T - 2, 4, 2, A[3]);
      break;
    case "spool":
      // a cable spool on the back, a line running to the arm
      b.rect(tx - 2, T + 2, 4, 5, S[2]);
      b.rect(tx - 1, T + 3, 2, 3, trim.main);
      b.line(tx + 1, T + 3, tx + w - 3, T + 1, trim.accent);
      break;
    case "halo":
      for (let i = 0; i < 7; i++) b.set(tx + 3 + i, T - 4 + (i === 0 || i === 6 ? 1 : 0), i % 2 ? trim.accent : p.glow);
      b.rect(tx + 6, T - 3, 1, 3, S[3]);
      break;
  }
}

function stockPod(b: Buf, p: Pal, [ax, ay]: [number, number], P: PoseParams): void {
  const S = p.steel, A = p.armor;
  const px = ax + 1, py = ay;
  b.poly([[px, py + 1], [px + 1, py], [px + 8, py], [px + 8, py + 7], [px, py + 7]], shade(S, 2, 4, px + 2, py + 2, 8, 6));
  b.rect(px + 1, py + 5, 7, 1, A[2]);
  b.rect(px + 1, py, 7, 1, A[3]);
  b.rect(px + 6, py + 7, 3, 2, S[1]);
  const hole = P.pod ? p.glow : S[0];
  b.rect(px + 2, py + 2, 2, 2, hole);
  b.rect(px + 5, py + 2, 2, 2, hole);
  if (P.pod) {
    b.set(px + 2, py + 2, WHITE);
    b.set(px + 5, py + 2, WHITE);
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
  switch (f.id) {
    case "wings":
      b.poly([[ax + 4, ay + 6], [ax - 5, ay - 5], [ax + 1, ay + 6]], m.main);
      b.poly([[ax + 7, ay + 5], [ax - 1, ay - 6], [ax + 4, ay + 5]], m.lit);
      b.line(ax - 5, ay - 5, ax + 3, ay + 6, m.accent);
      mk2(b, f, ax - 1, ay - 5, m);
      break;
    case "artillery":
    case "siegecannon": {
      const long = f.id === "siegecannon";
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
  const { tx, T, body, hipY } = g;
  switch (f.id) {
    case "blinkdrive":
    case "echo":
    case "martyr":
    case "overclock": {
      const core = f.id === "martyr" ? FIRE : f.id === "overclock" ? EMBER : m.accent;
      b.rect(ax, ay, 4, 4, m.dark);
      b.rect(ax + 1, ay + 1, 2, 2, core);
      b.set(ax + 1, ay + 1, WHITE);
      if (f.id === "overclock") for (let i = 0; i < 4; i++) b.set(ax - 1 + i * 2, ay + 4, EMBER);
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
      if (f.id === "counterweight") b.rect(tx + 1, T + 7, w + 2, 3, S[1]);
      mk2(b, f, tx + w - 1, T + 3, m);
    }
  }
  void A;
}

function headModule(b: Buf, f: Fit, [ax, ay]: [number, number], tx: number, T: number, body: Body, p: Pal, S: RGBA[]): void {
  const m = makerPal(MODULES[f.id].maker);
  const front = tx + body.tw;
  switch (f.id) {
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
  void p;
}

function hipBox(b: Buf, f: Fit, [ax, ay]: [number, number]): void {
  const m = makerPal(MODULES[f.id].maker);
  box(b, ax, ay, 4, 4, m);
  b.set(ax + 1, ay + 1, m.accent);
  mk2(b, f, ax + 2, ay, m);
}

function legModule(b: Buf, f: Fit, fx: number, bl: number, hipY: number, body: Body, S: RGBA[]): void {
  const m = makerPal(MODULES[f.id].maker);
  const y = hipY + Math.floor(body.leg / 2) + 1;
  // greaves on both shins
  for (const x of [bl, fx]) {
    b.rect(x, y, body.legW + 1, 3, x === fx ? m.main : m.dark);
    b.rect(x, y, body.legW + 1, 1, x === fx ? m.lit : m.main);
  }
  if (f.id === "sprint" || f.id === "overdrive") {
    b.rect(fx - 2, BASE - 4, 2, 2, S[1]);
    b.set(fx - 3, BASE - 3, EMBER);
  }
  if (f.id === "anchorspikes") for (const x of [bl - 1, fx - 1, fx + body.legW + 2]) b.rect(x, BASE + 1, 1, 2, S[4]);
  if (f.id === "stomp") b.rect(fx - 1, y - 3, body.legW + 3, 2, m.accent);
  mk2(b, f, fx + 1, y + 1, m);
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

function frontArm(b: Buf, f: Fit | undefined, [sx, sy]: [number, number], P: PoseParams, S: RGBA[], A: RGBA[]): void {
  const m = f ? makerPal(MODULES[f.id].maker) : null;
  b.poly([[sx, sy], [sx + 5, sy], [sx + 6, sy + 3], [sx, sy + 4]], shade(A, 2, 4, sx + 1, sy + 1, 6, 4)); // pauldron
  if (m) b.rect(sx + 1, sy, 4, 1, m.accent);
  let hx: number, hy: number;
  if (P.arm === "rest") {
    b.rect(sx + 2, sy + 4, 3, 5, S[2]);
    b.rect(sx + 2, sy + 9, 4, 2, S[3]);
    hx = sx + 5;
    hy = sy + 10;
  } else if (P.arm === "raise") {
    b.rect(sx + 1, sy - 3, 3, 4, S[2]);
    b.rect(sx, sy - 4, 4, 2, S[3]);
    hx = sx + 1;
    hy = sy - 4;
  } else {
    b.rect(sx + 3, sy + 3, 4, 3, S[2]);
    b.rect(sx + 6, sy + 2, 2, 4, S[3]);
    hx = sx + 7;
    hy = sy + 3;
  }
  if (!f || !m) return blade(b, hx, hy, P.arm, S, false);
  armTool(b, f, hx, hy, P.arm, m, S, false);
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
  switch (f.id) {
    case "piston":
    case "allin": {
      // a big fist (All-In: on a spring)
      const [x, y] = at(2);
      if (f.id === "allin") b.line(hx, hy, x, y, m.accent);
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
      const thick = f.id === "furnacecannon";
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
