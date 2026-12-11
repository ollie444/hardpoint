// Procedural pixel sprites: hex deck plates and the mechs. Everything is drawn from code with hue-shifted ramps,
// lit from the top left, finished with codixel's rim light and selective outline.

import { Buf, bayer, fromHex, hueRamp, mix, rgba, rimLight, selout, toHsl, type RGBA } from "./pix";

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
      // the centre plate wears the circuit's mark: a hollow diamond
      const c = fromHex("#ffcf4d");
      for (let i = 0; i <= 5; i++) {
        b.set(16 - i, 9 - Math.round(i * 0.6), c);
        b.set(16 + i, 9 - Math.round(i * 0.6), c);
        b.set(16 - i, 9 + Math.round(i * 0.6), mix(c, INK, 0.4));
        b.set(16 + i, 9 + Math.round(i * 0.6), mix(c, INK, 0.4));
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

export const MECH_W = 40;
export const MECH_H = 34;
/** Feet position inside the finished (outlined) sprite. */
export const MECH_OX = 16;
export const MECH_OY = 30;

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

interface PoseParams {
  crouch: number;
  lean: number;
  arm: "rest" | "raise" | "forward";
  pod: boolean;
  shield: boolean;
  backLeg: number;
}

const PARAMS: Record<Pose, PoseParams> = {
  idle0: { crouch: 0, lean: 0, arm: "rest", pod: false, shield: false, backLeg: 0 },
  idle1: { crouch: 1, lean: 0, arm: "rest", pod: false, shield: false, backLeg: 0 },
  dash: { crouch: 1, lean: 2, arm: "rest", pod: false, shield: false, backLeg: -3 },
  windup: { crouch: 1, lean: -1, arm: "raise", pod: false, shield: false, backLeg: 0 },
  strike: { crouch: 2, lean: 2, arm: "forward", pod: false, shield: false, backLeg: -2 },
  fire: { crouch: 1, lean: -1, arm: "rest", pod: true, shield: false, backLeg: 0 },
  brace: { crouch: 3, lean: 0, arm: "rest", pod: false, shield: true, backLeg: -1 },
  hit: { crouch: 1, lean: -2, arm: "rest", pod: false, shield: false, backLeg: 1 },
};

/** Shades a region from the top-left light with dither on band edges, picking from ramp[lo..hi]. */
function shade(ramp: RGBA[], lo: number, hi: number, cx: number, cy: number, kx = 12, ky = 9) {
  return (x: number, y: number): RGBA => {
    const v = 0.55 - (x - cx) / kx / 2 - (y - cy) / ky / 2;
    const f = lo + Math.max(0, Math.min(1, v)) * (hi - lo);
    const i = Math.floor(f) + (bayer(x, y) < (f - Math.floor(f) - 0.5) * 3 + 0.5 ? 1 : 0);
    return ramp[Math.max(lo, Math.min(hi, i))];
  };
}

function drawMech(p: MechPalette, pose: Pose): Buf {
  const P = PARAMS[pose];
  const b = new Buf(MECH_W - 2, MECH_H - 2); // outline adds 1 on each side
  const S = p.steel, A = p.armor;
  const c = P.crouch, l = P.lean;
  const T = 8 + c; // torso top
  const base = 28; // feet bottom row

  // --- back leg and foot (far side, darker)
  const bl = 9 + P.backLeg;
  b.poly([[bl, 19 + c], [bl + 4, 19 + c], [bl + 3, base - 2], [bl - 1, base - 2]], shade(S, 1, 2, bl + 1, 22, 6, 8));
  b.rect(bl - 2, base - 2, 7, 3, S[1]);
  b.rect(bl - 2, base - 2, 6, 1, S[2]);
  b.rect(bl, 22 + Math.floor(c / 2), 4, 2, S[2]); // knee

  // --- shoulder missile pod, behind the torso
  const px = 4 + l, py = T - 3;
  b.poly([[px, py + 1], [px + 1, py], [px + 8, py], [px + 8, py + 7], [px, py + 7]], shade(S, 2, 4, px + 2, py + 2, 8, 6));
  b.rect(px + 1, py + 5, 7, 1, A[2]);
  b.rect(px + 1, py, 7, 1, A[3]); // team stripe along the top
  b.rect(px + 6, py + 7, 3, 2, S[1]); // mounting strut into the torso
  const hole = P.pod ? p.glow : S[0];
  b.rect(px + 2, py + 2, 2, 2, hole);
  b.rect(px + 5, py + 2, 2, 2, hole);
  if (P.pod) {
    b.set(px + 2, py + 2, 0xffffffff);
    b.set(px + 5, py + 2, 0xffffffff);
  }

  // --- hips
  b.rect(10 + Math.min(0, l), 17 + c, 10, 4, S[2]);
  b.rect(10 + Math.min(0, l), 17 + c, 10, 1, S[3]);
  b.rect(12 + Math.min(0, l), 20 + c, 6, 1, S[1]);

  // --- front leg and foot
  b.poly([[16, 19 + c], [20, 19 + c], [21, base - 2], [16, base - 2]], shade(S, 2, 3, 17, 21, 6, 8));
  b.rect(15, base - 2, 8, 3, S[2]);
  b.rect(15, base - 2, 7, 1, S[3]);
  b.rect(22, base - 1, 1, 2, S[1]);
  b.rect(16, 22 + Math.floor(c / 2), 5, 2, A[2]); // knee guard in team colour
  b.rect(16, 22 + Math.floor(c / 2), 5, 1, A[3]);

  // --- torso: an armoured wedge in team colour
  const tx = 7 + l;
  b.poly(
    [[tx + 1, T + 2], [tx + 3, T], [tx + 12, T], [tx + 15, T + 3], [tx + 15, T + 9], [tx + 12, T + 11], [tx + 2, T + 11], [tx, T + 8]],
    shade(A, 1, 3, tx + 6, T + 4, 14, 10),
  );
  // chest seam and vents
  for (let y = T + 6; y <= T + 9; y += 2) b.rect(tx + 3, y, 4, 1, A[0]);
  b.rect(tx + 8, T + 1, 1, 9, A[1]);
  // cockpit visor facing forward
  b.rect(tx + 10, T + 3, 5, 3, S[0]);
  b.rect(tx + 10, T + 3, 4, 2, p.glow);
  b.set(tx + 11, T + 3, 0xffffffff);
  b.set(tx + 12, T + 3, mix(p.glow, 0xffffffff, 0.6));

  // --- shield (brace)
  if (P.shield) {
    const sx = tx + 15, sy = T + 1;
    b.poly([[sx, sy], [sx + 4, sy + 1], [sx + 4, sy + 13], [sx, sy + 14]], shade(S, 2, 4, sx + 1, sy + 3, 5, 10));
    b.rect(sx + 1, sy + 4, 2, 6, A[3]);
  }

  // --- front arm and blade
  const sx = tx + 12, sy = T + 1;
  b.poly([[sx, sy], [sx + 5, sy], [sx + 6, sy + 3], [sx, sy + 4]], shade(A, 2, 4, sx + 1, sy + 1, 6, 4)); // pauldron
  // the blade: a bright cutting edge over a darker spine, two pixels thick
  const blade = (x0: number, y0: number, x1: number, y1: number) => {
    b.line(x0, y0, x1, y1, S[5]);
    b.line(x0 + 1, y0, x1 + 1, y1, S[4]);
    b.line(x0, y0 + 1, x1, y1 + 1, S[2]);
    b.set(x1, y1, 0xffffffff);
  };
  if (P.arm === "rest") {
    b.rect(sx + 2, sy + 4, 3, 5, S[2]);
    b.rect(sx + 2, sy + 9, 4, 2, S[3]);
    blade(sx + 5, sy + 10, sx + 9, sy + 16);
  } else if (P.arm === "raise") {
    b.rect(sx + 1, sy - 3, 3, 4, S[2]);
    blade(sx + 1, sy - 4, sx - 4, sy - 11);
    b.rect(sx, sy - 4, 4, 2, S[3]);
  } else {
    b.rect(sx + 3, sy + 3, 4, 3, S[2]);
    blade(sx + 7, sy + 3, Math.min(b.w - 1, sx + 16), sy + 2);
    b.rect(sx + 6, sy + 2, 2, 4, S[3]);
  }
  return b;
}

export function mechBuf(p: MechPalette, pose: Pose, frame?: string): Buf {
  void frame;
  const raw = drawMech(p, pose);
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

const WALL_RAMP = hueRamp(6, { hue: 222, sat: 0.14, light: [0.12, 0.62], shift: 20 });
const PILLAR_RAMP = hueRamp(6, { hue: 30, sat: 0.18, light: [0.12, 0.6], shift: 20 });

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
