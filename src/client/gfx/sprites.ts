// Procedural pixel sprites: hex deck plates and the mechs. Everything is drawn from code with hue-shifted ramps,
// lit from the top left, finished with codixel's rim light and selective outline.

import { Buf, bayer, fromHex, hueRamp, mix, rgba, rimLight, selout, toHsl, type RGBA } from "./pix";
import { drawMechArt, STOCK_LOOK, ART_W, ART_H, BASE, CX, type Look, type PoseParams } from "./mechart";
import { SKIN_ART } from "./skinsart";

// ------------------------------------------------------------------------------------------------ plates

export const HEX_W = 32;
export const HEX_H = 18;
export const HEX_D = 7;
export const COL_STEP = 24; // 0.75 * HEX_W
export const ROW_STEP = 18;

/** Top face outline, in sprite pixels, with the hex's centre at (16, 9). */
const TOP: [number, number][] = [
  [0, 9],
  [8, 0],
  [24, 0],
  [32, 9],
  [24, 18],
  [8, 18],
];

export const STEEL = hueRamp(6, { hue: 228, sat: 0.2, light: [0.07, 0.6], shift: 30 });
export const DECK = hueRamp(6, { hue: 232, sat: 0.16, light: [0.1, 0.42], shift: 25 });
export const HAZARD = hueRamp(5, { hue: 4, sat: 0.7, light: [0.12, 0.55], shift: 30 });
export const INK = fromHex("#07060d");

function topMask(): Buf {
  const b = new Buf(HEX_W + 1, HEX_H + HEX_D + 1);
  b.poly(TOP, 0xffffffff);
  return b;
}
const MASK = topMask();
export const inTop = (x: number, y: number): boolean => MASK.get(x, y) !== 0;

export type PlateKind = "deck" | "deck2" | "core" | "flagged";

export function plateBuf(kind: PlateKind, seed = 0): Buf {
  const b = new Buf(HEX_W + 1, HEX_H + HEX_D + 1);
  const hazard = kind === "flagged";
  const R = hazard ? HAZARD : DECK;
  // side faces: left facet lit, front mid, right facet in shade
  const side: [number, number][] = [
    [0, 9],
    [8, 18],
    [24, 18],
    [32, 9],
    [32, 9 + HEX_D],
    [24, 18 + HEX_D],
    [8, 18 + HEX_D],
    [0, 9 + HEX_D],
  ];
  b.poly(side, (x, y) => {
    const facet = x < 8 ? 2 : x >= 24 ? 0 : 1;
    const depth = y - (x < 8 ? 9 + x * (9 / 8) : x >= 24 ? 18 - (x - 24) * (9 / 8) : 18);
    let c = R[facet];
    if (depth > HEX_D - 2) c = R[Math.max(0, facet - 1)];
    if (depth < 1) c = R[facet + 1];
    // a dark seam halfway down the side, as if plates were bolted on a frame
    if (Math.round(depth) === 3 && x % 6 !== 0) c = mix(c, INK, 0.35);
    return c;
  });
  // top face
  b.poly(TOP, (x, y) => {
    const v = 0.62 - (x - 16) / 70 - (y - 9) / 40 + (kind === "deck2" ? -0.06 : 0);
    const f = Math.max(0, Math.min(1, v)) * 2.2 + 1.6; // ramp index ~2..4
    let i = Math.floor(f) + (bayer(x, y) < f - Math.floor(f) - 0.5 + 0.33 ? 1 : 0);
    i = Math.max(1, Math.min(R.length - 1, i));
    let c = R[i];
    if (hazard) {
      // hazard chevrons
      const stripe = Math.floor((x + y * 1.4) / 4) % 2 === 0;
      c = stripe ? HAZARD[2] : HAZARD[1];
      if ((x + y) % 2 === 0 && stripe) c = HAZARD[3];
    }
    return c;
  });
  // bevel: lit edges top-left, shaded bottom-right, dark grout on the outer pixel
  const src = b.clone();
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      if (!inTop(x, y)) continue;
      const out = (dx: number, dy: number) => !inTop(x + dx, y + dy);
      if (out(-1, 0) || out(1, 0) || out(0, -1) || out(0, 1)) {
        b.set(x, y, out(0, -1) || out(-1, 0) ? (hazard ? HAZARD[4] : R[5]) : INK);
        continue;
      }
      if (out(0, -2) || out(-2, 0)) b.set(x, y, mix(src.get(x, y), hazard ? HAZARD[4] : R[5], 0.45));
      else if (out(0, 2) || out(2, 0)) b.set(x, y, mix(src.get(x, y), INK, 0.35));
    }
  if (!hazard) {
    // rivets and a panel seam, varied by seed
    const rv = R[0], hi = R[5];
    const s = seed % 4;
    const rivets: [number, number][] = s === 0 ? [[9, 4], [22, 4], [9, 13], [22, 13]] : s === 1 ? [[6, 9], [25, 9]] : s === 2 ? [[16, 3], [16, 14]] : [];
    for (const [x, y] of rivets) {
      b.set(x, y, hi);
      b.set(x + 1, y + 1, rv);
    }
    if (s === 1 || s === 3) for (let x = 11; x <= 20; x++) b.set(x, 9, mix(b.get(x, 9), INK, 0.3));
    if (kind === "core") {
      // the centre plate wears the circuit's mark: a hollow diamond, in worn paint (it's a badge, not a target)
      const c = fromHex("#ffcf4d");
      for (let i = 0; i <= 5; i++) {
        const dy = Math.round((5 - i) * 0.6);
        for (const x of [16 - i, 16 + i]) {
          b.set(x, 9 - dy, mix(c, INK, 0.45));
          b.set(x, 9 + dy, mix(c, INK, 0.6));
        }
      }
    }
  }
  return b;
}

/** White top-face mask, for tinted highlights. */
export function topFaceBuf(): Buf {
  return MASK.map((c) => (c ? 0xffffffff : 0));
}

/** White one-pixel ring just inside the top face, for selection outlines. */
export function topRingBuf(inset = 1): Buf {
  const b = new Buf(MASK.w, MASK.h);
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      if (!inTop(x, y)) continue;
      let edge = false;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (!inTop(x + dx * inset, y + dy * inset)) edge = true;
      let inner = true;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (!inTop(x + dx * (inset - 1), y + dy * (inset - 1))) inner = false;
      if (edge && (inset === 1 || inner)) b.set(x, y, 0xffffffff);
    }
  return b;
}

// ------------------------------------------------------------------------------------------------ mechs

export type Pose = "idle0" | "idle1" | "dash" | "windup" | "strike" | "fire" | "brace" | "hit";
export const POSES: Pose[] = ["idle0", "idle1", "dash", "windup", "strike", "fire", "brace", "hit"];

export const MECH_W = ART_W + 2;
export const MECH_H = ART_H + 2;
/** Feet position inside the finished (outlined) sprite. */
export const MECH_OX = CX + 1;
export const MECH_OY = BASE + 2;

export interface MechPalette {
  armor: RGBA[]; // 5 steps
  steel: RGBA[]; // 6 steps
  glow: RGBA;
}

export function mechPalette(hex: string): MechPalette {
  const [h] = toHsl(hex);
  return {
    armor: hueRamp(5, { hue: h, sat: 0.78, light: [0.2, 0.7], shift: 35, satDrop: 0.3 }),
    steel: STEEL,
    glow: fromHex(hex),
  };
}

export const PARAMS: Record<Pose, PoseParams> = {
  idle0: { crouch: 0, lean: 0, arm: "rest", pod: false, shield: false, backLeg: 0 },
  idle1: { crouch: 1, lean: 0, arm: "rest", pod: false, shield: false, backLeg: 0 },
  dash: { crouch: 1, lean: 2, arm: "rest", pod: false, shield: false, backLeg: -3 },
  windup: { crouch: 1, lean: -1, arm: "raise", pod: false, shield: false, backLeg: 0 },
  strike: { crouch: 2, lean: 2, arm: "forward", pod: false, shield: false, backLeg: -2 },
  fire: { crouch: 1, lean: -1, arm: "rest", pod: true, shield: false, backLeg: 0 },
  brace: { crouch: 3, lean: 0, arm: "rest", pod: false, shield: true, backLeg: -1 },
  hit: { crouch: 1, lean: -2, arm: "rest", pod: false, shield: false, backLeg: 1 },
};

export function mechBuf(p: MechPalette, pose: Pose, look: Look = STOCK_LOOK): Buf {
  // a champion's skin brings its own armour and steel; the glow stays the pilot's
  const sk = look.skin ? SKIN_ART[look.skin] : undefined;
  if (sk) p = { armor: sk.armor.map((c) => fromHex(c)), steel: sk.steel.map((c) => fromHex(c)), glow: p.glow };
  const raw = drawMechArt(p, PARAMS[pose], look);
  const lit = rimLight(raw, [p.armor, p.steel]);
  return selout(lit, p.steel[2], INK);
}

/** Every opaque pixel turned one colour: hit flashes and impact-frame silhouettes. */
export function silhouette(b: Buf, c: RGBA): Buf {
  return b.map((px) => (px >>> 24 ? c : 0));
}

/** Darkened, desaturated wreck. */
export function wreck(b: Buf): Buf {
  return b.map((px) => {
    if (!(px >>> 24)) return 0;
    const r = px & 255, g = (px >>> 8) & 255, bl = (px >>> 16) & 255;
    const l = (r * 0.3 + g * 0.5 + bl * 0.2) * 0.45;
    return rgba(l * 0.9, l * 0.85, l, 255);
  });
}

// ------------------------------------------------------------------------------------------------ terrain

/** A raised hex prism: walls are full plates of armour, `rise` pixels tall. */
function prism(width: number, rise: number, ramp: RGBA[], seam: (x: number, y: number) => boolean): Buf {
  const half = Math.floor(width / 2);
  const top: [number, number][] = [
    [0, 9],
    [8, 0],
    [width - 8, 0],
    [width, 9],
    [width - 8, 18],
    [8, 18],
  ].map(([x, y]) => [x + (16 - half), y]) as [number, number][];
  const b = new Buf(HEX_W + 1, HEX_H + rise + 2);
  const side: [number, number][] = [
    [top[0][0], 9],
    [top[5][0], 18],
    [top[4][0], 18],
    [top[3][0], 9],
    [top[3][0], 9 + rise],
    [top[4][0], 18 + rise],
    [top[5][0], 18 + rise],
    [top[0][0], 9 + rise],
  ];
  b.poly(side, (x, y) => {
    const left = x < top[5][0], right = x >= top[4][0];
    let c = ramp[left ? 3 : right ? 1 : 2];
    if (seam(x, y)) c = mix(c, INK, 0.45);
    if (y > 18 + rise - 3 && !left && !right) c = ramp[1];
    return c;
  });
  b.poly(top, (x, y) => (bayer(x, y) < 0.3 + (x - 8) / 60 ? ramp[4] : ramp[5]));
  for (const [x, y] of top) b.set(Math.min(b.w - 1, x), y, INK);
  return selout(b, ramp[5], INK);
}

export const WALL_RAMP = hueRamp(6, { hue: 222, sat: 0.14, light: [0.12, 0.62], shift: 20 });
export const PILLAR_RAMP = hueRamp(6, { hue: 30, sat: 0.18, light: [0.12, 0.6], shift: 20 });

/** A wall: a tall, riveted armour block. */
export function wallBuf(): Buf {
  return prism(32, 16, WALL_RAMP, (x, y) => (y - 9) % 6 === 0 || (x % 8 === 0 && y > 18));
}

/** A pillar: a narrower concrete column that cracks as it takes hits. `damage` 0..2. */
export function pillarBuf(damage: number): Buf {
  const b = prism(20, 20, PILLAR_RAMP, (x, y) => (y - 12) % 7 === 0);
  if (damage > 0) {
    // cracks running down from the top
    const cracks = damage >= 2 ? [[12, 14], [18, 16], [15, 22]] : [[14, 15]];
    for (const [cx, cy] of cracks)
      for (let i = 0; i < 8; i++) {
        const x = cx + ((i * 7) % 3) - 1, y = cy + i;
        if (b.get(x, y) >>> 24) b.set(x, y, INK);
      }
  }
  return b;
}

/** A mine: a squat disc with a lamp, rim in the owner's colour. */
export function mineBuf(color: string): Buf {
  const b = new Buf(11, 7);
  const rim = fromHex(color);
  b.poly([[1, 3], [3, 1], [7, 1], [9, 3], [7, 5], [3, 5]], (x, y) => (y <= 2 ? STEEL[3] : STEEL[1]));
  b.rect(2, 3, 7, 1, rim);
  b.set(5, 1, 0xffffffff);
  return selout(b, STEEL[4], INK);
}
