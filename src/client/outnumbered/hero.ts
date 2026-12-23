// The heroes: twelve figures who share a skeleton and its movements, each in their own dress, and what a hero is
// while playing: where, how healthy, rolling, casting, leaping or down. What their skills do is in elements/.

import * as THREE from "three";
import { Instances, hex, type RGB } from "../pixel3d/models";
import { B, ELBOW, HAND, KNEE, ANKLE, SHOULDER, STAND, STRIDE, bake, blend, keyed, running, type Clip, type Pose, type V3 } from "../pixel3d/skeleton";
import { CUTS, FALLEN, Figure, SIDES, SKIN, STEEL, breathe, cap, cloth, face, headScale, metal, onHead, shape, side, skirt, torso, type Paint, type SoldierKit } from "../pixel3d/soldiers";
import type { Stage } from "../pixel3d/stage";
import { Build } from "./build";
import { Danger, type Prey, type Zone } from "./danger";
import type { Pose as Strike } from "./armoury";
import { HEROES, type ElementId, type HeroId, type Who } from "./heroes";
import type { SpellId } from "./spells";
import { CARRIED } from "./weapons";
import type { Foe, Target } from "./horde";


const STONE = cloth("#9a97a0"), SLATE = cloth("#6b6876"), BEAD = cloth("#6d2f1c"), HAIR = cloth("#2a2028"), GOLD = cloth("#eabb52");
/** Crystal paint: it shines of itself, and more while casting. */
const bright = (h: string): Paint => ({ col: hex(h), mat: 3 });

interface Dress {
  robe: Paint; under: Paint; trim: Paint; deep: Paint; trousers: Paint; wrap: Paint; gold: Paint;
  /** The mantle, its lining, and the stripe and hem on it. */
  mantle: Paint; lining: Paint; stripe: Paint; stripeDeep: Paint;
  bracer: Paint; band: Paint;
  /** One arm out of its sleeve, or both. */
  bare?: boolean; sleeveless?: boolean;
  /** Robes to the ground. */
  long?: boolean;
  /** No mantle on the back; and trousers as wide as a skirt. */
  plain?: boolean; wide?: boolean;
  /** Built like a wrestler, with little on. */
  vast?: boolean;
  /** Hair, hats and whatever else is the wearer's own. */
  own(f: Figure, k: number, all: boolean): void;
}

const brows = (f: Figure, paint: Paint) => { for (const s of [-1, 1]) f.block(onHead(f, s * 0.04, 0.04, 0.098), [0.05, 0.014, 0.02], B.head, paint, [0, 0, s * 0.25]); };
const spike = (f: Figure, k: number, a: V3, b: V3, r: number, root: Paint, tip: Paint) => {
  const mid = a.map((x, i) => x + (b[i] - x) * 0.5) as V3;
  f.limb(onHead(f, ...a), onHead(f, ...mid), r * k, r * 0.62 * k, B.head, root);
  f.limb(onHead(f, ...mid), onHead(f, ...b), r * 0.62 * k, 0.008, B.head, tip);
};

/** Two long ends of cloth, never still, from behind the neck. */
const tails = (f: Figure, one: Paint, deep: Paint, long: number, from = 1.56) => { for (const s of [-1, 1]) f.sheet((x, v) => [s * (0.05 + 0.1 * v) + x * 0.04, from - v * long * (1 + 0.12 * s), -0.15 - 0.2 * v - 0.05 * Math.sin(v * 7 + s)], (v) => (v < 0.5 ? B.cape : B.capeLow), one, deep, 2, 8); };

const DRESS: Record<HeroId, Dress> = {
  // A wandering swordsman: indigo, wide trousers, one shoulder of lacquered plates and a red headband with long ends.
  ren: {
    robe: cloth("#e9e6df"), under: cloth("#232a4d"), trim: cloth("#c4302b"), deep: cloth("#861f22"), trousers: cloth("#2b3564"), wrap: cloth("#e9e6df"), gold: GOLD,
    mantle: cloth("#2b3564"), lining: cloth("#1c2345"), stripe: cloth("#c4302b"), stripeDeep: cloth("#861f22"), bracer: cloth("#2b3564"), band: GOLD, plain: true, wide: true,
    own(f, k, all) {
      const RED = cloth("#d8362f"), RED_DEEP = cloth("#94211f"), LACQUER = cloth("#a3262a"), LACE = cloth("#f0c65a");
      if (all) brows(f, HAIR);
      f.ball(onHead(f, 0, 0.04, -0.026), [0.108 * k, 0.098 * k, 0.106 * k], B.head, HAIR);
      f.limb(onHead(f, 0, 0.12, -0.07), onHead(f, 0, 0.19, -0.12), 0.034 * k, 0.044 * k, B.head, HAIR).limb(onHead(f, 0, 0.19, -0.12), onHead(f, 0, 0.12, -0.25), 0.04 * k, 0.012, B.head, HAIR);
      f.turned(cap(f, [[0.102, 0.03], [0.116, 0.034], [0.116, 0.064], [0.102, 0.068]]), B.head, RED);
      tails(f, RED, RED_DEEP, 0.7, 1.74);
      // Rows of plates over the left shoulder, laced in gold.
      for (let i = 0; i < 3; i++) f.block([0.27 + i * 0.022, 1.53 - i * 0.085, 0], [0.15, 0.075, 0.26 - i * 0.012], B.chest, i % 2 ? RED_DEEP : LACQUER, [0, 0, -0.42 - i * 0.12], 0.25);
      if (all) f.rod([[0.21, 1.585, 0.13], [0.33, 1.35, 0.125]], 0.012, B.chest, LACE);
      f.limb([-0.14, 1.5, 0.09], [0.15, 1.14, 0.12], 0.022, 0.022, B.chest, cloth("#2b3564"));
    },
  },
  // Moss green and bark, under a deep hood, with a cloak of leaves' colours.
  tarn: {
    robe: cloth("#5f7f45"), under: cloth("#3c5230"), trim: cloth("#7a4e30"), deep: cloth("#523320"), trousers: cloth("#4d3a2c"), wrap: cloth("#a98a5e"), gold: cloth("#e2b45a"),
    mantle: cloth("#3f6b3c"), lining: cloth("#284629"), stripe: cloth("#93b65a"), stripeDeep: cloth("#5f7f45"), bracer: cloth("#7a4e30"), band: cloth("#e2b45a"),
    own(f, k, all) {
      const HOOD = cloth("#4d7d45"), DEEP = cloth("#2f5230"), LEAF = cloth("#b9d36a"), BEARD = cloth("#a86a3a");
      if (all) brows(f, BEARD), f.ball(onHead(f, 0, -0.075, 0.05), [0.075 * k, 0.05 * k, 0.062 * k], B.head, BEARD);
      const open = 0.98;
      f.turned(cap(f, [[0.0, 0.18], [0.062, 0.166], [0.118, 0.115], [0.138, 0.03], [0.134, -0.07], [0.12, -0.15]]), B.head, HOOD, { from: open, arc: Math.PI * 2 - open * 2, flat: 1.12 });
      f.turned(cap(f, [[0.0, 0.18], [0.064, 0.164], [0.12, 0.11], [0.13, 0.072], [0.114, 0.07]]), B.head, HOOD, { from: -1.2, arc: 2.4, flat: 1.14 });
      f.limb(onHead(f, 0, 0.12, -0.06), onHead(f, 0, 0.05, -0.23), 0.076 * k, 0.02 * k, B.head, DEEP);
      f.turned([[0.085, 1.62], [0.14, 1.58], [0.225, 1.5], [0.26, 1.38], [0.24, 1.385]], B.chest, HOOD, { flat: 0.82 });
      f.turned([[0.252, 1.385], [0.268, 1.38], [0.262, 1.412], [0.248, 1.416]], B.chest, LEAF, { flat: 0.82 });
      f.ball([0, 1.5, 0.15], [0.034, 0.034, 0.02], B.chest, cloth("#e2b45a"));
    },
  },
  // Ink black and slate, only the eyes to be seen, and a red scarf that goes on for ever.
  jin: {
    robe: cloth("#2e3244"), under: cloth("#1d2030"), trim: cloth("#454b63"), deep: cloth("#2a2e40"), trousers: cloth("#232636"), wrap: cloth("#565d78"), gold: cloth("#c9ced9"),
    mantle: cloth("#d23a32"), lining: cloth("#8c211f"), stripe: cloth("#d23a32"), stripeDeep: cloth("#8c211f"), bracer: metal("#8d97a8"), band: cloth("#d23a32"), plain: true, sleeveless: true,
    own(f, k, all) {
      const INK = cloth("#262a3a"), SLATE = cloth("#3b4157"), RED = cloth("#e0403a"), RED_DEEP = cloth("#97231f");
      f.turned(cap(f, [[0.0, 0.135], [0.07, 0.122], [0.108, 0.075], [0.114, 0.03], [0.1, 0.022]]), B.head, INK);
      f.turned(cap(f, [[0.112, -0.01], [0.118, -0.03], [0.108, -0.09], [0.07, -0.13]]), B.head, INK);
      f.ball(onHead(f, 0, 0.01, -0.035), [0.112 * k, 0.12 * k, 0.098 * k], B.head, INK);
      f.block(onHead(f, 0, 0.066, 0.104), [0.11 * k, 0.036 * k, 0.02], B.head, metal("#dfe6ee"));
      f.limb(onHead(f, 0.02, 0.08, -0.12), onHead(f, 0.1, 0.02, -0.26), 0.026 * k, 0.008, B.head, SLATE).limb(onHead(f, -0.02, 0.08, -0.12), onHead(f, -0.03, -0.02, -0.28), 0.026 * k, 0.008, B.head, SLATE);
      f.turned([[0.085, 1.62], [0.138, 1.6], [0.15, 1.545], [0.11, 1.52]], B.chest, RED);
      tails(f, RED, RED_DEEP, 0.95);
      if (all) f.limb([0.15, 1.5, 0.08], [-0.15, 1.14, 0.12], 0.018, 0.018, B.chest, SLATE);
    },
  },
  // A mountain with a topknot, in a purple belt and a gilded apron.
  goro: {
    robe: SKIN, under: cloth("#6a2f86"), trim: cloth("#7d3a9c"), deep: cloth("#4c1f63"), trousers: SKIN, wrap: cloth("#f1ead6"), gold: GOLD,
    mantle: cloth("#7d3a9c"), lining: cloth("#4c1f63"), stripe: GOLD, stripeDeep: cloth("#b8842e"), bracer: cloth("#f1ead6"), band: cloth("#7d3a9c"), plain: true, vast: true, sleeveless: true,
    own(f, k, all) {
      if (all) brows(f, HAIR);
      f.ball(onHead(f, 0, 0.05, -0.022), [0.108 * k, 0.092 * k, 0.106 * k], B.head, HAIR);
      f.limb(onHead(f, 0, 0.13, -0.09), onHead(f, 0, 0.175, -0.03), 0.04 * k, 0.034 * k, B.head, HAIR).limb(onHead(f, 0, 0.175, -0.03), onHead(f, 0, 0.16, 0.05), 0.034 * k, 0.026 * k, B.head, HAIR);
      f.ball(onHead(f, 0, 0.15, -0.08), [0.03 * k, 0.03 * k, 0.026 * k], B.head, cloth("#f1ead6"));
      for (const s of [-1, 1]) f.ball(onHead(f, s * 0.1, 0, 0), [0.018, 0.034, 0.024], B.head, SKIN);
    },
  },
  // Shaven, bearded and beaded, in ivory and jade, with bracers of banded stone.
  bao: {
    robe: cloth("#f4e9cd"), under: cloth("#d2bb8c"), trim: cloth("#17936b"), deep: cloth("#0e6350"), trousers: cloth("#5f3d28"), wrap: cloth("#e2cfa2"), gold: GOLD,
    mantle: cloth("#f4e9cd"), lining: cloth("#d2bb8c"), stripe: cloth("#17936b"), stripeDeep: cloth("#0e6350"), bracer: STONE, band: SLATE, bare: true,
    own(f, k, all) {
      if (all) {
        brows(f, HAIR);
        f.limb(onHead(f, 0, -0.085, 0.085), onHead(f, 0, -0.19, 0.1), 0.04 * k, 0.01, B.head, HAIR);
        for (const s of [-1, 1]) f.ball(onHead(f, s * 0.098, 0, 0), [0.016, 0.035, 0.024], B.head, SKIN);
      }
      f.limb(onHead(f, 0, 0.115, -0.03), onHead(f, 0, 0.185, -0.045), 0.034, 0.046, B.head, HAIR);
      f.turned(cap(f, [[0.026, 0.112], [0.04, 0.115], [0.04, 0.132], [0.026, 0.135]]), B.head, GOLD, { at: [0, 0, -0.035] });
      // Beads as big as plums, hanging lower in front.
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, front = Math.max(0, Math.cos(a));
        f.ball([Math.sin(a) * 0.158, 1.565 - 0.17 * front * front, Math.cos(a) * 0.115 + 0.012 + 0.03 * front], i ? 0.034 : 0.046, B.chest, i ? BEAD : GOLD);
      }
    },
  },
  // Charcoal and crimson, under hair that is a flame.
  cinder: {
    robe: cloth("#3b2b33"), under: cloth("#251a22"), trim: cloth("#ff8a1f"), deep: cloth("#c9471a"), trousers: cloth("#2a1f28"), wrap: cloth("#8f2423"), gold: cloth("#ffc23d"),
    mantle: cloth("#a81f26"), lining: cloth("#6d1420"), stripe: cloth("#ff8a1f"), stripeDeep: cloth("#c9471a"), bracer: cloth("#c98a2e"), band: cloth("#7a4a1c"),
    own(f, k, all) {
      const FLAME = bright("#ff6a14"), TIP = bright("#ffd23c");
      if (all) brows(f, cloth("#8a2b14"));
      f.ball(onHead(f, 0, 0.05, -0.022), [0.108 * k, 0.098 * k, 0.106 * k], B.head, FLAME);
      const up: [V3, V3, number][] = [[[0, 0.1, 0], [0.01, 0.4, -0.12], 0.075], [[0.055, 0.09, -0.01], [0.12, 0.31, -0.1], 0.055], [[-0.055, 0.09, -0.01], [-0.12, 0.33, -0.08], 0.055], [[0, 0.06, -0.08], [0.03, 0.28, -0.26], 0.065], [[0.05, 0.02, -0.08], [0.1, 0.16, -0.24], 0.045], [[-0.05, 0.02, -0.08], [-0.09, 0.18, -0.25], 0.045]];
      for (const [a, b, r] of up) spike(f, k, a, b, r, FLAME, TIP);
      f.turned(cap(f, [[0.1, 0.036], [0.112, 0.04], [0.112, 0.062], [0.1, 0.066]]), B.head, GOLD);
    },
  },
  // Pearl and aqua, a silver circlet and a long tail of dark blue hair.
  nerin: {
    robe: cloth("#e3f6f6"), under: cloth("#9fd3dc"), trim: cloth("#1f86cf"), deep: cloth("#17559a"), trousers: cloth("#2b5c93"), wrap: cloth("#cfeef2"), gold: cloth("#e9f1f7"),
    mantle: cloth("#3cc0dc"), lining: cloth("#1c7fae"), stripe: cloth("#f1fdff"), stripeDeep: cloth("#a9dbe8"), bracer: cloth("#cfd8e6"), band: cloth("#5fb6d8"),
    own(f, k, all) {
      const LOCKS = cloth("#1f3a78"), LOCKS_DEEP = cloth("#152856"), SILVER = cloth("#e9f1f7");
      if (all) brows(f, LOCKS_DEEP);
      f.ball(onHead(f, 0, 0.04, -0.024), [0.11 * k, 0.1 * k, 0.108 * k], B.head, LOCKS);
      f.limb(onHead(f, 0, 0.1, -0.09), onHead(f, 0, 0.13, -0.17), 0.045 * k, 0.05 * k, B.head, LOCKS);
      f.sheet((x, v) => [x * (0.055 + 0.03 * Math.sin(v * 3)), 1.84 - v * 0.86, -0.2 - 0.075 * Math.sin(v * 2.4) - 0.02 * Math.cos(x * 3)], (v) => (v < 0.55 ? B.cape : B.capeLow), LOCKS, LOCKS_DEEP, 4, 7);
      f.turned(cap(f, [[0.1, 0.03], [0.114, 0.034], [0.114, 0.056], [0.1, 0.06]]), B.head, SILVER);
      f.ball(onHead(f, 0, 0.05, 0.112), 0.024 * k, B.head, bright("#6fe9ff"));
    },
  },
  // Midnight blue and signal yellow, a high collar and hair standing on end.
  volta: {
    robe: cloth("#333a78"), under: cloth("#20244f"), trim: cloth("#ffd91f"), deep: cloth("#c99a12"), trousers: cloth("#20244f"), wrap: cloth("#d9d6ea"), gold: cloth("#ffe95c"),
    mantle: cloth("#ffd91f"), lining: cloth("#c99a12"), stripe: cloth("#333a78"), stripeDeep: cloth("#20244f"), bracer: cloth("#e6e9f5"), band: cloth("#8a6cff"),
    own(f, k, all) {
      const SHOCK = bright("#fff07a"), WHITE = bright("#ffffff");
      if (all) brows(f, cloth("#c99a12"));
      f.ball(onHead(f, 0, 0.05, -0.02), [0.107 * k, 0.096 * k, 0.106 * k], B.head, SHOCK);
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * 6.283, top = i === 8, x = top ? 0 : Math.sin(a), z = top ? -0.1 : Math.cos(a) * 0.9 - 0.1;
        spike(f, k, [x * 0.06, 0.1, z * 0.06], [x * 0.19, top ? 0.31 : 0.2 + 0.07 * (i % 2), z * 0.19], 0.042, SHOCK, WHITE);
      }
      f.turned([[0.1, 1.55], [0.17, 1.72], [0.16, 1.72], [0.09, 1.56]], B.chest, cloth("#333a78"), { from: 0.75, arc: 4.78 });
    },
  },
  // White and sky blue, a wide straw hat and a coral scarf that never hangs still.
  wren: {
    robe: cloth("#f6f8fd"), under: cloth("#c4d6ee"), trim: cloth("#7fb4ee"), deep: cloth("#4b7fc4"), trousers: cloth("#8aa3c8"), wrap: cloth("#ffffff"), gold: cloth("#ff8f6b"),
    mantle: cloth("#a5d1f5"), lining: cloth("#6e9fd2"), stripe: cloth("#ffffff"), stripeDeep: cloth("#c4d6ee"), bracer: cloth("#d7a45f"), band: cloth("#9a6a35"),
    own(f, k, all) {
      const STRAW = cloth("#ecd08a"), STRAW_DEEP = cloth("#b98d46"), CORAL = cloth("#ff7c5c"), CORAL_DEEP = cloth("#d2503f");
      if (all) brows(f, HAIR);
      f.ball(onHead(f, 0, 0.02, -0.03), [0.106 * k, 0.09 * k, 0.1 * k], B.head, HAIR);
      f.turned(cap(f, [[0.012, 0.215], [0.13, 0.13], [0.27, 0.04], [0.265, 0.026], [0.1, 0.075]]), B.head, STRAW, { sides: 16 });
      f.turned(cap(f, [[0.118, 0.13], [0.142, 0.13], [0.156, 0.118], [0.13, 0.118]]), B.head, STRAW_DEEP, { sides: 16 });
      f.turned([[0.09, 1.6], [0.13, 1.58], [0.14, 1.53], [0.1, 1.51]], B.chest, CORAL);
      for (const s of [-1, 1]) f.sheet((x, v) => [s * (0.07 + 0.13 * v) + x * 0.045, 1.56 - v * (0.62 + 0.1 * s), -0.2 - 0.16 * v - 0.05 * Math.sin(v * 7 + s)], (v) => (v < 0.5 ? B.cape : B.capeLow), CORAL, CORAL_DEEP, 2, 8);
    },
  },
  // Red braids, a bearskin, and bare arms with rings on them.
  brakka: {
    robe: cloth("#5c6a86"), under: cloth("#3c455c"), trim: cloth("#8a3b2a"), deep: cloth("#5e251c"), trousers: cloth("#4b3a33"), wrap: cloth("#b99b74"), gold: cloth("#e7b64c"),
    mantle: cloth("#7a5a44"), lining: cloth("#4e382c"), stripe: cloth("#9b7a5e"), stripeDeep: cloth("#6b4f3d"), bracer: metal("#c9d0dc"), band: cloth("#e7b64c"), sleeveless: true,
    own(f, k, all) {
      const RED = cloth("#d2562a"), RED_DEEP = cloth("#96351a"), FUR = cloth("#a58467");
      if (all) brows(f, RED_DEEP);
      f.ball(onHead(f, 0, 0.045, -0.022), [0.111 * k, 0.1 * k, 0.108 * k], B.head, RED);
      f.turned(cap(f, [[0.103, 0.028], [0.117, 0.032], [0.117, 0.062], [0.103, 0.066]]), B.head, GOLD);
      // Two thick braids, forward over the shoulders.
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) f.ball([s * (0.115 + 0.012 * i), 1.62 - i * 0.082, 0.045 + 0.03 * i], [0.047 - 0.004 * i, 0.05, 0.045 - 0.004 * i], B.chest, i % 2 ? RED_DEEP : RED);
      // Fur over both shoulders, and iron on one.
      for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; f.ball([Math.sin(a) * 0.2, 1.51 + 0.02 * Math.cos(a * 3), Math.cos(a) * 0.13 - 0.02], [0.08, 0.06, 0.075], B.chest, i % 2 ? FUR : cloth("#c2a283")); }
      f.ball([-0.25, 1.53, 0], [0.12, 0.085, 0.125], B.chest, STEEL, [0, 0, 0.45]).ball([-0.26, 1.56, 0.02], [0.05, 0.05, 0.05], B.chest, GOLD);
    },
  },
  // White and gold to the ground, a sunrise behind the head.
  oriel: {
    robe: cloth("#fbf5e6"), under: cloth("#e4d2a2"), trim: cloth("#e9b23a"), deep: cloth("#b57c1f"), trousers: cloth("#d9c99c"), wrap: cloth("#fff9ea"), gold: cloth("#ffe08a"),
    mantle: cloth("#f0a63c"), lining: cloth("#b86a24"), stripe: cloth("#fff4d2"), stripeDeep: cloth("#e0c787"), bracer: cloth("#ffd766"), band: cloth("#c94f3d"), long: true,
    own(f, k, all) {
      const SUN = bright("#ffe26a"), RAY = bright("#fff6c4"), DARK = cloth("#4a2c22");
      if (all) brows(f, DARK);
      f.ball(onHead(f, 0, 0.045, -0.022), [0.109 * k, 0.098 * k, 0.107 * k], B.head, DARK);
      f.ball(onHead(f, 0, 0.03, -0.12), [0.07 * k, 0.075 * k, 0.05 * k], B.head, DARK);
      f.turned(cap(f, [[0.1, 0.04], [0.114, 0.044], [0.114, 0.066], [0.1, 0.07]]), B.head, GOLD);
      // The halo: a ring and its rays, a little behind.
      const ring = 0.2 * k, at = onHead(f, 0, 0.06, -0.14);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, b = ((i + 1) / 12) * 6.283; f.limb([at[0] + Math.sin(a) * ring, at[1] + Math.cos(a) * ring, at[2]], [at[0] + Math.sin(b) * ring, at[1] + Math.cos(b) * ring, at[2]], 0.017, 0.017, B.head, SUN); if (i % 3 === 0 || all) f.limb([at[0] + Math.sin(a) * ring, at[1] + Math.cos(a) * ring, at[2]], [at[0] + Math.sin(a) * ring * (i % 3 ? 1.25 : 1.5), at[1] + Math.cos(a) * ring * (i % 3 ? 1.25 : 1.5), at[2]], 0.014, 0.003, B.head, RAY); }
    },
  },
  // A hood with a white face in it, and moth-eaten violet.
  morrow: {
    robe: cloth("#4a3b6b"), under: cloth("#2b2142"), trim: cloth("#a873e0"), deep: cloth("#5c3888"), trousers: cloth("#241c36"), wrap: cloth("#cbbfd6"), gold: cloth("#d8c7ea"),
    mantle: cloth("#2a2140"), lining: cloth("#171226"), stripe: cloth("#7443a8"), stripeDeep: cloth("#47286b"), bracer: cloth("#d9d2c2"), band: cloth("#8d5cc4"), long: true,
    own(f, k) {
      const HOOD = cloth("#6a4a9c"), HOOD_DEEP = cloth("#3c2963"), PALE = cloth("#efe6e0"), GLOW = bright("#c58bff"), BONE = cloth("#e6dcc4");
      f.ball(onHead(f, 0, -0.01, 0.022), [0.088 * k, 0.106 * k, 0.09 * k], B.head, PALE);
      for (const s of [-1, 1]) f.ball(onHead(f, s * 0.036, 0.008, 0.107), 0.0165 * k, B.head, GLOW);
      f.turned(cap(f, [[0, 0.2], [0.055, 0.178], [0.118, 0.11], [0.138, 0.01], [0.13, -0.13]]), B.head, HOOD, { from: 0.72, arc: Math.PI * 2 - 1.44 });
      f.limb(onHead(f, 0, 0.17, -0.03), onHead(f, 0, 0.13, -0.24), 0.06 * k, 0.012, B.head, HOOD_DEEP);
      f.turned([[0.09, 1.63], [0.15, 1.585], [0.235, 1.5], [0.262, 1.4], [0.24, 1.405]], B.chest, HOOD, { flat: 0.82 });
      for (let i = 0; i < 5; i++) { const a = -0.7 + i * 0.35; f.ball([Math.sin(a) * 0.2, 1.42 - 0.03 * Math.cos(a), 0.12 + 0.05 * Math.cos(a)], [0.026, 0.032, 0.02], B.chest, BONE); }
    },
  },
};

/** Broad all over, but with every line of it round and clean; bare but for a belt, an apron and wrapped wrists. */
function wrestler(f: Figure, d: Dress, carried?: (f: Figure, k: number) => void): THREE.BufferGeometry {
  const k = headScale(f), all = !f.shadow, SHADE = cloth("#c9875f");
  for (const [s, , , t, n, foot] of SIDES) {
    f.limb([s * 0.12, 0.98, 0], side(KNEE, s, 0.03), 0.16, 0.118, t, SKIN).limb(side(KNEE, s, 0.03), side(ANKLE, s, 0, 0.03), 0.118, 0.066, n, SKIN);
    f.turned([[0.07, 0.13], [0.084, 0.14], [0.09, 0.22], [0.08, 0.23]], n, d.wrap, { at: [s * ANKLE[0], 0, 0] });
    f.limb(side(ANKLE, s, 0, -0.025, -0.03), side(ANKLE, s, 0, -0.045, 0.13), 0.062, 0.052, foot, SKIN);
  }
  f.turned([[0.2, 1.0], [0.262, 1.07], [0.284, 1.17], [0.268, 1.3], [0.24, 1.4], [0.2, 1.48], [0.12, 1.55], [0.06, 1.6]], B.chest, SKIN, { flat: 0.86 });
  f.ball([0, 1.16, 0.06], [0.25, 0.19, 0.21], B.chest, SKIN);
  for (const s of [-1, 1]) f.ball([s * 0.1, 1.385, 0.13], [0.118, 0.082, 0.082], B.chest, SKIN);
  if (all) f.fine(0.03).ball([0, 1.12, 0.268], [0.014, 0.018, 0.01], B.chest, SHADE).fine();
  // The belt, the rope with its paper folds, and the apron.
  f.turned([[0.2, 0.9], [0.262, 0.92], [0.276, 0.99], [0.262, 1.055], [0.21, 1.07]], B.pelvis, d.trim, { flat: 0.88 });
  f.turned([[0.268, 0.965], [0.29, 0.975], [0.29, 1.01], [0.268, 1.02]], B.pelvis, d.wrap, { flat: 0.9 });
  f.sheet((x, v) => [x * (0.135 + 0.03 * v), 1.0 - v * 0.6, 0.25 + 0.05 * v], B.skirt, d.trim, d.deep, 4, 4);
  f.sheet((x, v) => [x * (0.145 + 0.03 * v), 0.5 - v * 0.1, 0.305 + 0.01 * v], B.skirt, d.gold, d.deep, 4, 1);
  f.ball([0, 0.72, 0.29], [0.07, 0.07, 0.014], B.skirt, d.gold);
  f.ball([0, 0.99, -0.26], [0.09, 0.07, 0.05], B.pelvis, d.deep);
  for (const x of [-0.17, 0.17]) f.sheet((u, v) => [x + u * 0.03, 0.97 - v * 0.2, 0.235 + 0.03 * v], B.skirt, d.wrap, d.wrap, 1, 2);
  for (const [s, a, e] of SIDES) {
    f.ball([s * (SHOULDER[0] + 0.03), 1.475, -0.005], [0.118, 0.108, 0.118], B.chest, SKIN);
    f.limb(side(SHOULDER, s, 0.02), side(ELBOW, s, 0.01), 0.104, 0.08, a, SKIN).limb(side(ELBOW, s, 0.01), side(HAND, s, 0, 0.05), 0.078, 0.052, e, SKIN);
    f.turned([[0.058, 1.045], [0.068, 1.035], [0.064, 0.975], [0.054, 0.97]], e, d.bracer, { at: [s * (ELBOW[0] + 0.004), 0, ELBOW[2]] });
    f.ball(side(HAND, s), [0.058, 0.066, 0.056], e, SKIN);
  }
  f.limb([0, 1.5, 0], [0, 1.62, 0.005], 0.085, 0.074, B.chest, SKIN);
  face(f);
  f.ball(onHead(f, 0, -0.045, 0.012), [0.104 * k, 0.076 * k, 0.1 * k], B.head, SKIN);
  d.own(f, k, all);
  carried?.(f, k);
  return f.build();
}

function body(f: Figure, d: Dress, carried?: (f: Figure, k: number) => void): THREE.BufferGeometry {
  if (d.vast) return wrestler(f, d, carried);
  const k = headScale(f), all = !f.shadow;
  // Loose trousers gathered into wrapped shins, and sandals.
  for (const [s, , , t, n, foot] of SIDES) {
    if (d.wide) { // trousers cut like a skirt, open below the knee
      f.limb([s * 0.092, 1.0, 0], side(KNEE, s, 0.01), 0.12, 0.13, t, d.trousers).turned([[0.118, 0.56], [0.138, 0.5], [0.158, 0.24], [0.14, 0.235]], n, d.trousers, { at: [s * (KNEE[0] + 0.005), 0, 0] });
      f.limb(side(KNEE, s, 0, -0.14), side(ANKLE, s, 0, 0.02), 0.056, 0.046, n, d.wrap).limb(side(ANKLE, s, 0, -0.025, -0.03), side(ANKLE, s, 0, -0.045, 0.13), 0.05, 0.042, foot, SKIN).block(side(ANKLE, s, 0, -0.075, 0.05), [0.11, 0.03, 0.25], foot, d.trim);
      continue;
    }
    f.limb([s * 0.092, 1.0, 0], side(KNEE, s), 0.105, 0.094, t, d.trousers);
    f.limb(side(KNEE, s, 0, 0.01), side(KNEE, s, 0, -0.14), 0.094, 0.06, n, d.trousers);
    f.limb(side(KNEE, s, 0, -0.14), side(ANKLE, s, 0, 0.02), 0.06, 0.046, n, d.wrap);
    f.limb(side(ANKLE, s, 0, -0.025, -0.03), side(ANKLE, s, 0, -0.045, 0.13), 0.05, 0.042, foot, SKIN);
    f.block(side(ANKLE, s, 0, -0.075, 0.05), [0.11, 0.03, 0.25], foot, d.trousers);
  }
  torso(f, d.robe, 1.08);
  // An open collar over the chest.
  if (all) f.plate(shapeOf([[-0.075, 0.12], [0.075, 0.12], [0, -0.13]]), 0.02, B.chest, SKIN, [0, 1.42, 0.123], [-0.1, 0, 0]);
  skirt(f, d.robe, 0.66, 0.232);
  f.turned([[0.224, 0.72], [0.238, 0.655], [0.222, 0.655]], B.skirt, d.trim, { flat: 0.84 });
  if (d.long) {
    f.turned([[0.2, 0.74], [0.226, 0.5], [0.27, 0.14], [0.252, 0.14]], B.skirt, d.robe, { flat: 0.88 });
    f.turned([[0.256, 0.24], [0.27, 0.235], [0.284, 0.135], [0.264, 0.135]], B.skirt, d.trim, { flat: 0.88 });
  }
  // A broad sash, knotted at the side.
  f.turned([[0.134, 1.02], [0.152, 1.04], [0.152, 1.13], [0.134, 1.15]], B.pelvis, d.trim, { flat: 0.8 });
  f.turned([[0.15, 1.075], [0.158, 1.08], [0.158, 1.1], [0.15, 1.105]], B.pelvis, d.gold, { flat: 0.8 });
  f.ball([0.12, 1.08, 0.09], [0.045, 0.045, 0.04], B.pelvis, d.deep);
  f.sheet((x, v) => [0.13 + x * 0.045 + 0.02 * v, 1.07 - v * 0.42, 0.12 + 0.05 * v], B.skirt, d.trim, d.deep, 2, 3);
  // Wide sleeves, or one arm bare, and a banded bracer on each.
  for (const [s, a, e] of SIDES) {
    if ((s < 0 && d.bare) || d.sleeveless) f.limb(side(SHOULDER, s), side(ELBOW, s), 0.072, 0.054, a, SKIN);
    else f.limb(side(SHOULDER, s), side(ELBOW, s), 0.092, 0.088, a, d.robe);
    f.limb(side(ELBOW, s), side(HAND, s, 0, 0.05), 0.05, 0.04, e, SKIN);
    f.turned([[0.056, 1.17], [0.078, 1.15], [0.07, 1.09], [0.076, 1.03], [0.066, 0.985], [0.05, 0.98]], e, d.bracer, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    f.turned([[0.074, 1.1], [0.084, 1.095], [0.084, 1.065], [0.074, 1.06]], e, d.band, { at: [s * ELBOW[0], 0, ELBOW[2]] });
    f.ball(side(HAND, s), [0.047, 0.055, 0.05], e, SKIN);
    if ((s > 0 || !d.bare) && !d.sleeveless) f.ball([s * SHOULDER[0], 1.505, -0.005], [0.105, 0.08, 0.105], B.chest, d.robe);
  }
  // The mantle: round the neck and streaming away behind.
  f.turned([[0.085, 1.6], [0.125, 1.575], [0.19, 1.505], [0.196, 1.47], [0.16, 1.48]], B.chest, d.bare ? d.trim : d.mantle, { flat: 0.82 });
  if (!d.plain) {
  const fall = (x: number, v: number): V3 => {
    const out = Math.min(1, v * 5), fold = Math.cos(x * 7);
    return [x * (0.12 + 0.05 * out + 0.05 * v), 1.55 * (1 - v) + (0.5 + 0.02 * fold) * v, -0.08 - 0.062 * out - 0.05 * v + 0.026 * v * fold];
  };
  const low = (v: number) => (v < 0.5 ? B.cape : B.capeLow), over = (x: number, v: number): V3 => { const p = fall(x, v); return [p[0], p[1], p[2] - 0.012]; };
  f.sheet(fall, low, d.mantle, d.lining, 10, 8);
  f.sheet((x, v) => over(x * 0.3, v), low, d.stripe, d.stripeDeep, 3, 8);
  f.sheet((x, v) => over(x, 0.84 + v * 0.16), B.capeLow, d.stripe, d.stripeDeep, 10, 1);
  }
  face(f);
  d.own(f, k, all);
  carried?.(f, k);
  f.sheet((x, v) => [x * 0.05, 1.12 - v * 0.44, 0.13 + 0.075 * v], B.skirt, d.under, d.under, 2, 3);
  return f.build();
}
function shapeOf(points: [number, number][]): THREE.Shape {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

// ---- how they move ----

type Way = Exclude<Strike, "punch">;
export type Move = "stand" | "run" | "spray" | "runspray" | Way | `run${Way}` | "stomp" | "push" | "call" | "leap" | "rush" | "raise" | "roll" | "fallen";
/** "go" is at once, with no wind-up: what follows is a trip. */
export type Act = "stomp" | "push" | "call" | "leap" | "rush" | "raise" | "go";
/** Where a spell is taking its hero, and what they are meanwhile. */
export interface Trip {
  /** Straight to a place; wherever they steer; or on their own feet, only faster. */
  way: "line" | "steer" | "walk";
  time: number; t: number;
  from: { x: number; z: number }; to: { x: number; z: number };
  /** Seconds before a line sets out. */
  lead: number;
  /** Units a second when steered, times as fast when walked. */
  speed: number;
  /** The way they are going when steered, and how fast that can turn. */
  heading: number; turn: number;
  /** How high up at a share of the way. */
  height: (k: number) => number;
  /** What share of any harm gets through. At 0 nothing can touch them. */
  guard: number;
  /** Whether they can go on casting. */
  free: boolean;
  /** Not there to be seen; or made of one stuff all over. */
  unseen: boolean; stuff: RGB | null;
  /** How they hold themselves, how far into it, and turning about by how much a second. */
  pose: Move | null; at: (k: number) => number; spin: number;
  /** Looking back the way they came. */
  back: boolean;
}
/** For this long after setting out untouchable, getting through a mark on the ground counts as a perfect dodge. */
const SLIP = 0.3;

const HORSE: Pose = {
  ...STAND, hip: [0, 0.84, 0], hipRot: [4, -20, 0], chest: [4, -8, 0], head: [-4, 26, 0], footR: [-0.27, 0.09, -0.16], footL: [0.22, 0.09, 0.24],
  handR: [-0.2, 1.12, 0.24], handL: [0.12, 1.4, 0.5], cape: [10, 0, 0],
};
/** Punches, right then left, twice a second each: how far out a fist is at a point in the turn. */
const out = (t: number) => { t = ((t % 1) + 1) % 1; return t < 0.22 ? 1 - (1 - t / 0.22) ** 2 : t < 0.36 ? 1 : t < 0.8 ? 1 - (t - 0.36) / 0.44 : 0; };
const mix = (a: V3, b: V3, k: number) => a.map((x, i) => x + (b[i] - x) * k) as V3;
const punch = (p: Pose, t: number): Pose => {
  const r = out(t), l = out(t + 0.5);
  return { ...p, chest: [10, (l - r) * -26, 0], head: [-6, (l - r) * 20 - p.hipRot[1], 0], handR: mix([-0.25, 1.12, 0.06], [-0.05, 1.42, 0.62], r), handL: mix([0.25, 1.12, 0.06], [0.05, 1.42, 0.62], l) };
};
/** Both palms out in front, holding something that kicks. */
const pour = (p: Pose, t: number): Pose => {
  const kick = 0.018 * Math.sin(t * Math.PI * 6);
  return { ...p, chest: [12, 6, 0], head: [-8, -6 - p.hipRot[1], 0], handR: [-0.085, 1.37 + kick, 0.6 - kick], handL: [0.085, 1.37 - kick, 0.6 + kick], cape: [p.cape[0] + 14, p.cape[1], p.cape[2]] };
};
const stepping = running({ handR: [-0.32, 1.12, 0.12], handL: [0.32, 1.12, 0.12] });
const STOMP = keyed(HORSE, [
  [0, {}],
  [0.24, { hip: [0.08, 0.96, 0], hipRot: [-6, 0, 0], chest: [-10, 0, 0], head: [6, 0, 0], footR: [-0.16, 0.66, 0.34], toes: [-10, 0, 0], footL: [0.13, 0.09, 0], handR: [-0.46, 1.62, 0.02], handL: [0.46, 1.62, 0.02], cape: [20, 14, 0] }],
  [0.36, { hip: [0, 0.68, 0.06], hipRot: [10, 0, 0], chest: [16, 0, 0], head: [-14, 0, 0], footR: [-0.34, 0.09, 0.24], toes: [0, 0, 0], footL: [0.3, 0.09, -0.12], handR: [-0.38, 0.82, 0.34], handL: [0.38, 0.82, 0.34], cape: [44, -30, 0] }, true],
  [0.48, {}],
  [0.62, { hip: [0, 0.86, 0], hipRot: [0, 0, 0], chest: [-12, 0, 0], head: [2, 0, 0], handR: [-0.36, 1.78, 0.3], handL: [0.36, 1.78, 0.3], cape: [8, 10, 0] }, true],
  [0.82, {}],
  [1, HORSE],
]);
const PUSH = keyed(HORSE, [
  [0, {}],
  [0.34, { hip: [-0.06, 0.78, -0.14], hipRot: [6, -44, 0], chest: [10, -34, 0], head: [-6, 66, 0], handR: [-0.46, 0.92, -0.26], handL: [-0.2, 1.02, 0.02], cape: [16, 10, -10] }],
  [0.52, { hip: [0.02, 0.72, 0.2], hipRot: [12, 14, 0], chest: [20, 12, 0], head: [-20, -14, 0], footL: [0.18, 0.09, 0.5], handR: [-0.14, 1.36, 0.66], handL: [0.14, 1.28, 0.66], cape: [48, 24, 0] }, true],
  [0.78, {}],
  [1, HORSE],
]);

/** Gather low, then throw both arms to the sky. */
const CALL = keyed(HORSE, [
  [0, {}],
  [0.28, { hip: [0, 0.72, 0], hipRot: [8, 0, 0], chest: [24, 0, 0], head: [-10, 0, 0], handR: [-0.2, 0.86, 0.4], handL: [0.2, 0.86, 0.4], cape: [22, 0, 0] }],
  [0.46, { hip: [0, 0.96, 0], hipRot: [-4, 0, 0], chest: [-16, 0, 0], head: [-10, 0, 0], handR: [-0.32, 1.96, 0.14], handL: [0.32, 1.96, 0.14], cape: [40, -20, 0] }, true],
  [0.8, {}],
  [1, HORSE],
]);

/** Curled up small, for rolling. */
const CURL: Pose = {
  ...STAND, hip: [0, 0.46, -0.02], hipRot: [34, 0, 0], chest: [58, 0, 0], head: [44, 0, 0], footR: [-0.1, 0.2, 0.2], footL: [0.1, 0.24, 0.26], toes: [30, 30, 0],
  handR: [-0.2, 0.42, 0.36], handL: [0.2, 0.42, 0.36], cape: [46, 30, 0], skirt: [30, 0, 0],
};


/** Two swings of something heavy, from the right and back again. */
const BOTH: Partial<Pose> = { grip: [0, 0.42, 0] };
const SWING = (base: Pose) => keyed(base, [
  [0, { ...BOTH, chest: [6, -52, 0], head: [-4, 40, 0], handR: [-0.42, 1.3, -0.02], aimR: [-0.72, 0.42, -0.55] }],
  [0.17, { ...BOTH, chest: [18, 6, 0], head: [-10, 0, 0], handR: [-0.12, 1.16, 0.56], aimR: [0.1, 0.02, 1] }, true],
  [0.27, { ...BOTH, chest: [14, 48, 0], head: [-8, -40, 0], handR: [0.26, 1.14, 0.38], aimR: [0.95, -0.02, 0.3] }, true],
  [0.5, { ...BOTH, chest: [6, 56, 0], head: [-4, -46, 0], handR: [0.24, 1.34, 0.16], aimR: [0.78, 0.42, -0.44] }],
  [0.67, { ...BOTH, chest: [18, -4, 0], head: [-10, 0, 0], handR: [-0.06, 1.16, 0.56], aimR: [-0.1, 0.02, 1] }, true],
  [0.77, { ...BOTH, chest: [14, -46, 0], head: [-8, 38, 0], handR: [-0.36, 1.14, 0.34], aimR: [-0.95, -0.02, 0.3] }, true],
  [1, { ...BOTH, chest: [6, -52, 0], head: [-4, 40, 0], handR: [-0.42, 1.3, -0.02], aimR: [-0.72, 0.42, -0.55] }],
]);
/** Overarm, right and then left: at 0.22 and 0.72 of the turn it leaves the hand. */
const THROW = (base: Pose) => keyed(base, [
  [0, { chest: [-4, -34, 0], head: [-4, 34 - base.hipRot[1], 0], handR: [-0.36, 1.66, -0.2], aimR: [0.1, 0.9, -0.3], handL: [0.12, 1.36, 0.46] }],
  [0.2, { chest: [18, 26, 0], head: [-12, -22 - base.hipRot[1], 0], handR: [0.02, 1.44, 0.66], aimR: [0, 0.3, 0.95], handL: [0.3, 1.1, -0.04] }, true],
  [0.32, { chest: [14, 34, 0], head: [-10, -30 - base.hipRot[1], 0], handR: [0.14, 1.16, 0.5], aimR: [0.2, -0.1, 0.95], handL: [0.36, 1.4, -0.16], aimL: [0, 0.9, -0.3] }],
  [0.5, { chest: [-4, 34, 0], head: [-4, -34 - base.hipRot[1], 0], handL: [0.36, 1.66, -0.2], aimL: [-0.1, 0.9, -0.3], handR: [-0.12, 1.36, 0.46] }],
  [0.7, { chest: [18, -26, 0], head: [-12, 22 - base.hipRot[1], 0], handL: [-0.02, 1.44, 0.66], aimL: [0, 0.3, 0.95], handR: [-0.3, 1.1, -0.04] }, true],
  [0.82, { chest: [14, -34, 0], head: [-10, 30 - base.hipRot[1], 0], handL: [-0.14, 1.16, 0.5], handR: [-0.36, 1.4, -0.16], aimR: [0, 0.9, -0.3] }],
  [1, { chest: [-4, -34, 0], head: [-4, 34 - base.hipRot[1], 0], handR: [-0.36, 1.66, -0.2], aimR: [0.1, 0.9, -0.3], handL: [0.12, 1.36, 0.46] }],
]);
/** Something long, from behind the shoulder, with the whole body: it leaves the hand at 0.42. */
const HURL = (base: Pose) => {
  const ready: Partial<Pose> = { chest: [-10, -48, 0], head: [-4, 48 - base.hipRot[1], 0], handR: [-0.4, 1.68, -0.3], aimR: [0.12, 0.1, 1], handL: [0.1, 1.46, 0.58] };
  return keyed(base, [[0, ready], [0.24, { ...ready, chest: [-16, -56, 0], handR: [-0.38, 1.72, -0.42] }], [0.42, { chest: [26, 34, 0], head: [-18, -30 - base.hipRot[1], 0], handR: [0.04, 1.5, 0.7], aimR: [0, -0.05, 1], handL: [0.34, 1.1, -0.12] }, true], [0.6, { chest: [28, 42, 0], head: [-18, -36 - base.hipRot[1], 0], handR: [0.2, 1.0, 0.5], aimR: [0.2, -0.4, 0.9], handL: [0.36, 1.1, -0.2] }], [1, ready]]);
};
/** Drawn to the ear, and let go at 0.7. */
const BOW = (base: Pose) => {
  const aim: Partial<Pose> = { hipRot: [0, -52, 0], chest: [-6, -30, 0], head: [-4, 78, 0], handL: [0.07, 1.52, 0.6], aimL: [0, 1, -0.02], faceL: [0, 0.02, 1] };
  return keyed(base, [[0, { ...aim, handR: [-0.2, 1.62, -0.24] }], [0.18, { ...aim, handR: [0.01, 1.5, 0.43], arrow: [1, 0, 0], grip: [0, 0, 1] }], [0.6, { ...aim, handR: [-0.13, 1.5, -0.06], arrow: [1, 0, 0], grip: [0, 0, 1] }], [0.69, { ...aim, handR: [-0.14, 1.5, -0.08], arrow: [1, 0, 0], grip: [0, 0, 1] }], [0.71, { ...aim, handR: [-0.3, 1.54, -0.22], arrow: [0, 0, 0], grip: [0, 0, 0] }, true], [1, { ...aim, handR: [-0.2, 1.62, -0.24] }]]);
};
const HILT: Partial<Pose> = { grip: [0, 0.15, 0] };
/** Three cuts: down to the left, back up to the right, and one from overhead, through at 1/6, 1/2 and 5/6 of the turn. */
const SLASH = (base: Pose) => { const h = -base.hipRot[1]; return keyed(base, [
  [0, { ...HILT, chest: [2, -40, 0], head: [-4, 38 + h, 0], handR: [-0.34, 1.62, 0.02], aimR: [-0.5, 0.72, -0.5] }],
  [0.13, { ...HILT, chest: [16, -6, 0], head: [-10, 6 + h, 0], handR: [-0.14, 1.36, 0.56], aimR: [-0.3, 0.3, 0.92] }, true],
  [0.2, { ...HILT, chest: [18, 36, 0], head: [-10, -30 + h, 0], handR: [0.24, 1.02, 0.42], aimR: [0.86, -0.3, 0.44] }, true],
  [0.34, { ...HILT, chest: [10, 48, 0], head: [-6, -40 + h, 0], handR: [0.28, 1.1, 0.24], aimR: [0.92, 0.1, -0.3] }],
  [0.47, { ...HILT, chest: [10, 6, 0], head: [-8, -6 + h, 0], handR: [0.04, 1.3, 0.58], aimR: [0.2, 0.3, 0.95] }, true],
  [0.54, { ...HILT, chest: [0, -36, 0], head: [-4, 32 + h, 0], handR: [-0.38, 1.6, 0.3], aimR: [-0.88, 0.42, 0.24] }, true],
  [0.7, { ...HILT, chest: [-16, -8, 0], head: [0, 8 + h, 0], handR: [-0.08, 1.9, -0.06], aimR: [0, 0.5, -0.86] }],
  [0.82, { ...HILT, chest: [24, 0, 0], head: [-16, h, 0], handR: [-0.04, 1.44, 0.62], aimR: [0, 0.35, 0.94] }, true],
  [0.88, { ...HILT, chest: [34, 4, 0], head: [-24, h, 0], handR: [-0.02, 0.98, 0.56], aimR: [0, -0.4, 0.92] }, true],
  [1, { ...HILT, chest: [2, -40, 0], head: [-4, 38 + h, 0], handR: [-0.34, 1.62, 0.02], aimR: [-0.5, 0.72, -0.5] }],
]); };
/** A blade in each hand, one across and then the other. */
const TWIN = (base: Pose) => { const h = -base.hipRot[1], r0: Partial<Pose> = { chest: [6, -30, 0], head: [-6, 28 + h, 0], handR: [-0.42, 1.5, 0.02], aimR: [-0.6, 0.6, -0.4], handL: [-0.02, 1.16, 0.46], aimL: [-0.9, 0.1, 0.4] }; return keyed(base, [
  [0, r0],
  [0.2, { chest: [16, 24, 0], head: [-10, -20 + h, 0], handR: [0.04, 1.26, 0.58], aimR: [0.8, 0, 0.6], handL: [0.36, 1.3, 0.1], aimL: [0.5, 0.6, -0.4] }, true],
  [0.5, { chest: [6, 30, 0], head: [-6, -28 + h, 0], handR: [0.02, 1.16, 0.46], aimR: [0.9, 0.1, 0.4], handL: [0.42, 1.5, 0.02], aimL: [0.6, 0.6, -0.4] }],
  [0.7, { chest: [16, -24, 0], head: [-10, 20 + h, 0], handR: [-0.36, 1.3, 0.1], aimR: [-0.5, 0.6, -0.4], handL: [-0.04, 1.26, 0.58], aimL: [-0.8, 0, 0.6] }, true],
  [1, r0],
]); };
/** Open hands from low down, driving with the hips. */
const PALM = (p: Pose, t: number): Pose => {
  const r = out(t), l = out(t + 0.5), low = p === HORSE ? { hip: [0, 0.76, 0.02 + 0.05 * Math.max(r, l)] as V3, footR: [-0.34, 0.09, -0.12] as V3, footL: [0.32, 0.09, 0.2] as V3 } : {};
  return { ...p, ...low, chest: [16, (l - r) * -24, 0], head: [-14, (l - r) * 18 - p.hipRot[1], 0], handR: mix([-0.34, 1.2, 0.16], [-0.07, 1.5, 0.74], r), handL: mix([0.34, 1.2, 0.16], [0.07, 1.5, 0.74], l) };
};
/** From overhead to the ground, there at 0.46. */
const SLAM = (base: Pose) => { const h = -base.hipRot[1], up: Partial<Pose> = { ...BOTH, chest: [-18, -16, 0], head: [4, 14 + h, 0], handR: [-0.14, 1.8, -0.12], aimR: [-0.06, 0.5, -0.86] }; return keyed(base, [
  [0, up], [0.24, { ...up, handR: [-0.12, 1.92, -0.18] }],
  [0.44, { ...BOTH, chest: [40, 6, 0], head: [-28, h, 0], handR: [-0.06, 1.02, 0.46], aimR: [0, -0.32, 0.95] }, true],
  [0.62, { ...BOTH, chest: [42, 6, 0], head: [-28, h, 0], handR: [-0.06, 1.0, 0.44], aimR: [0, -0.34, 0.94] }], [1, up],
]); };
/** A leg up to the side, high, and down. */
const SHIKO = (base: Pose) => {
  const down: Partial<Pose> = { hip: [0, 0.7, 0.02], hipRot: [6, 0, 0], chest: [20, 0, 0], head: [-18, 0, 0], footR: [-0.4, 0.09, 0.04], footL: [0.4, 0.09, 0.04], handR: [-0.36, 0.86, 0.3], handL: [0.36, 0.86, 0.3], skirt: [-6, 0, 0] };
  return keyed(base, [[0, down], [0.26, { hip: [0.12, 0.92, 0], hipRot: [0, 0, 16], chest: [10, 0, 10], head: [-8, 0, -14], footR: [-0.74, 0.78, 0.1], toes: [16, 0, 0], footL: [0.2, 0.09, 0], handR: [-0.52, 1.18, 0.2], handL: [0.44, 1.02, 0.26] }], [0.45, down, true], [0.6, { ...down, hip: [0, 0.66, 0.02] }], [1, down]]);
};
const STRIKES: Record<Way, [number, (base: Pose) => (t: number) => Pose]> = {
  pour: [8, (b) => (t) => pour(b, t)], cleave: [28, SWING], throw: [24, THROW], hurl: [24, HURL], bow: [24, BOW], slash: [36, SLASH], twin: [24, TWIN], palm: [20, (b) => (t) => PALM(b, t)], slam: [24, SLAM], shiko: [24, SHIKO],
};
/** The same on the move: the legs run, and the rest strikes. */
const onTheRun = (up: (base: Pose) => (t: number) => Pose) => (t: number): Pose => { const legs = stepping(t), p = up(HORSE)(t); return { ...p, footR: legs.footR, footL: legs.footL, toes: legs.toes, hip: legs.hip, hipRot: legs.hipRot, head: [p.head[0], p.head[1] - legs.hipRot[1] + p.hipRot[1], 0], chest: [p.chest[0], p.chest[1] + p.hipRot[1] - legs.hipRot[1], p.chest[2]], cape: legs.cape, skirt: legs.skirt }; };
const LEAP = keyed(HORSE, [
  [0, { hip: [0, 0.66, 0], chest: [28, 0, 0] }],
  [0.14, { hip: [0, 1.02, 0], chest: [-14, 0, 0], head: [-4, 0, 0], footR: [-0.14, 0.42, -0.34], footL: [0.12, 0.56, 0.16], toes: [40, 20, 0], handR: [-0.14, 1.9, -0.16], aimR: [0, 0.4, -0.92], handL: [0.14, 1.86, -0.12], cape: [40, 20, 0] }, true],
  [0.66, { hip: [0, 1.02, 0], chest: [-18, 0, 0], footR: [-0.14, 0.4, -0.3], footL: [0.12, 0.5, 0.2], handR: [-0.12, 1.96, -0.2], aimR: [0, 0.3, -0.95], handL: [0.12, 1.9, -0.16], cape: [60, -10, 0] }],
  [0.8, { hip: [0, 0.6, 0.06], hipRot: [12, 0, 0], chest: [44, 0, 0], head: [-30, 0, 0], footR: [-0.3, 0.09, -0.2], footL: [0.26, 0.09, 0.34], handR: [-0.06, 0.82, 0.62], aimR: [0, -0.24, 0.97], handL: [0.1, 0.9, 0.5], cape: [70, 0, 0] }, true],
  [1, HORSE],
]);
/** Shoulder down, and through them. */
const RUSH = (t: number): Pose => ({ ...running({}, 1.25)(t), hip: [0, 0.84, 0.06], hipRot: [16, 0, 0], chest: [34, 24, 0], head: [-34, -20, 0], handR: [-0.3, 1.1, -0.2], aimR: [-0.3, 0.5, -0.8], handL: [0.16, 1.34, 0.42], cape: [64, 10, 0] });
/** Off the ground, arms out, while something enormous happens. */
const RAISE = keyed(HORSE, [
  [0, {}],
  [0.18, { hip: [0, 0.7, 0], chest: [30, 0, 0], head: [10, 0, 0], handR: [-0.16, 0.9, 0.36], handL: [0.16, 0.9, 0.36] }],
  [0.4, { hip: [0, 1.36, 0], hipRot: [-4, 0, 0], chest: [-20, 0, 0], head: [-16, 0, 0], footR: [-0.12, 0.42, -0.12], footL: [0.12, 0.5, -0.04], toes: [50, 50, 0], handR: [-0.62, 1.72, 0.06], handL: [0.62, 1.72, 0.06], cape: [30, 40, 0], skirt: [10, 0, 0] }, true],
  [0.78, { hip: [0, 1.44, 0], chest: [-24, 0, 0], head: [-18, 0, 0], footR: [-0.12, 0.5, -0.12], footL: [0.12, 0.58, -0.04], toes: [50, 50, 0], handR: [-0.64, 1.86, 0.02], handL: [0.64, 1.86, 0.02], cape: [44, -30, 0], skirt: [14, 0, 0] }],
  [1, HORSE],
]);

export const TALL = 1.5;
/** Seconds each way of casting takes, and when in it the element answers. */
export const ACTS: Record<Act, { time: number; at: number }> = { stomp: { time: 0.62, at: 0.35 }, push: { time: 0.62, at: 0.48 }, call: { time: 0.56, at: 0.42 }, leap: { time: 0.74, at: 0.58 }, rush: { time: 0.62, at: 0.02 }, raise: { time: 1.1, at: 0.45 }, go: { time: 0.5, at: 0 } };
/** A dodge: how long it takes, how far it goes, and how soon another can follow. Nothing hurts the hero during it. */
export const ROLL = { time: 0.44, far: 7.6, again: 0.72 };
const FLASH: RGB = hex("#ffffff"), DOUBLE: RGB = [1.5, 1.25, 0.62], DARK: RGB = hex("#3b2560");
/** Untouched this long, a hero heals, up to this share of their health. */
const CALM = 4, MEND = 0.5;

/** The figures, and the movements they share. */
export class HeroArt {
  readonly kit: { bones: THREE.DataTexture; clips: Record<Move, Clip> };
  private figures = new Map<string, Instances>();

  constructor(private stage: Stage) {
    const { texture, clips } = bake<Move>({
      stand: [10, true, breathe(HORSE, 1.6)],
      run: [16, true, stepping],
      spray: [16, true, (t) => punch(HORSE, t)],
      runspray: [16, true, (t) => punch(stepping(t), t * 2)],
      ...(Object.fromEntries((Object.keys(STRIKES) as Way[]).flatMap((w) => {
        const [frames, up] = STRIKES[w];
        // A stream is poured out in step with the legs; every weapon keeps time of its own.
        return [[w, [frames, true, up(HORSE)]], [`run${w}`, w === "pour" ? [16, true, (t: number) => pour(stepping(t), t * 2)] : [frames, true, onTheRun(up)]]];
      })) as unknown as Record<Way | `run${Way}`, [number, boolean, (t: number) => Pose]>),
      stomp: [28, false, STOMP],
      push: [28, false, PUSH],
      call: [26, false, CALL],
      leap: [30, false, LEAP],
      rush: [12, true, RUSH],
      raise: [34, false, RAISE],
      roll: [1, false, () => blend(CURL, CURL, 0)],
      fallen: [1, false, () => blend(FALLEN[0], FALLEN[0], 0)],
    });
    this.kit = { bones: texture, clips };
  }

  /** A hero with what they fight with in their hands. */
  of(id: HeroId, holds: SpellId): Instances {
    const with_ = CARRIED[holds] ? holds : "", key = `${id}/${with_}`;
    let i = this.figures.get(key);
    if (!i) this.figures.set(key, (i = this.stage.addSoldiers(new Instances([body(new Figure(CUTS[0]), DRESS[id], CARRIED[holds]), body(new Figure(CUTS[2], true), DRESS[id], CARRIED[holds])], 12), this.kit as unknown as SoldierKit)));
    return i;
  }
  begin(): void { for (const i of this.figures.values()) i.count = 0; }
  end(): void { for (const i of this.figures.values()) i.flush(); }
}

/** What the rest of the game wants to hear of from a hero. */
export interface Tales { hurt(h: Hero, n: number, big: boolean): void; dodged(h: Hero): void; fell(h: Hero): void; rolled(h: Hero, from: { x: number; z: number }): void; saved(h: Hero, by: "undying" | "feather"): void }

export class Hero implements Target, Prey {
  who: Who;
  /** What they were born to. */
  element: ElementId;
  readonly build: Build;
  readonly p = new THREE.Vector3();
  readonly going = new THREE.Vector2();
  private was = new THREE.Vector2();
  yaw = Math.PI;
  hp: number;
  shield = 0;
  alive = true;
  /** Whether this page decides what happens to them, and whether the computer plays them. */
  mine = true;
  bot = false;
  /** Whose page they belong to, and what the player calls themself. */
  page = "";
  label = "";
  /** Nothing hurts them, for good or for some seconds. */
  safe = false;
  grace = 0;
  /** Using the skill that is held down, and how. */
  spraying = false;
  pose: Strike = "punch";
  act: { move: Act; t: number; done: boolean; light: boolean; from: THREE.Vector3; to: { x: number; z: number } } | null = null;
  roll: { t: number; dx: number; dz: number; x: number; z: number } | null = null;
  trip: Trip | null = null;
  private slip = 0;
  /** A double of light left standing somewhere. */
  image: { x: number; z: number; yaw: number } | null = null;
  /** Shadows of them that strike along. */
  doubles: { x: number; z: number; yaw: number }[] = [];
  private tired = 0;
  private rolls = 1;
  /** Rolls made so far, so that other pages can see a new one. */
  rolled = 0;
  get breath(): number { return this.rolls; }
  /** Seconds since last hurt. */
  calm = 9;
  /** After a perfect dodge: seconds left of hitting twice as hard. */
  focus = 0;
  /** Extra pace from kills, a share, and seconds left of the burst of it that can follow a roll. */
  chase = 0;
  fleet = 0;
  /** On the end of a chain: whose, for how much longer, and its health when it began. */
  bound: { by: Foe; left: number; from: number } | null = null;
  /** Seconds left of being a giant, and how big that has made them so far. */
  giant = 0;
  big = 1;
  /** Turns of the striking movement a second, 0 while somebody else keeps the time, and where in one they are. */
  swift = 2.6;
  swing = 0;
  /** How far up from being down they have been helped, 0 to 1. */
  help = 0;
  undone = false;
  feathers = 0;
  /** Up in the air, while leaping. */
  high = 0;
  walk = 0;
  private phase = 0;
  private clock = 0;
  private flash = 0;
  /** For those played on another page: where they last were, which way they were going, and how long ago. */
  far: { x: number; z: number; vx: number; vz: number; yaw: number; age: number } | null = null;

  constructor(readonly slot: number, public id: HeroId, private tales: Tales) {
    this.who = HEROES[id];
    this.element = this.who.element;
    this.build = new Build(this.id);
    this.hp = this.most;
  }

  /** Become somebody else, with nothing picked up yet. */
  become(id: HeroId, skill?: SpellId, move?: SpellId): void {
    this.id = id;
    this.who = HEROES[id];
    this.element = this.who.element;
    this.build.clear(id, skill, move);
    this.hp = this.most;
  }

  get most(): number {
    return Math.round((this.who.hp + this.build.stat.hp) * (this.build.relic("glass") ? 0.6 : 1));
  }
  get pace(): number {
    return this.who.pace * (1 + this.build.stat.pace + this.chase + (this.fleet > 0 ? 0.5 : 0)) * (this.giant > 0 ? 1.12 : 1) * (this.trip?.way === "walk" ? this.trip.speed : 1);
  }

  /** Ready for the next fight, at a spot. */
  reset(x: number, z: number): void {
    this.p.set(x, 0, z);
    if (!this.alive) this.hp = this.most * 0.4;
    Object.assign(this, { yaw: Math.PI, alive: true, safe: false, grace: 0, spraying: false, act: null, roll: null, trip: null, slip: 0, image: null, tired: 0, calm: 9, walk: 0, flash: 0, focus: 0, chase: 0, fleet: 0, bound: null, giant: 0, big: 1, help: 0, undone: false, high: 0, shield: 0, rolls: this.most_rolls, far: null });
    this.hp = Math.min(this.hp, this.most);
  }
  get most_rolls(): number { return this.who.rolls + this.build.stat.rolls; }

  heal(n: number): void {
    if (!this.alive || n <= 0) return;
    const over = this.hp + n - this.most;
    this.hp = Math.min(this.most, this.hp + n);
    if (over > 0 && this.build.has("martyr")) this.shield = Math.max(this.shield, Math.min(80, this.shield + over));
  }

  hurt(n: number, big = false): void {
    if (!this.alive || this.safe || this.roll || this.grace > 0 || !this.mine || (this.act && this.act.move === "leap") || this.trip?.guard === 0) return;
    const { stat } = this.build, low = this.hp < this.most * 0.4;
    n *= Math.max(0.3, 1 - stat.armour) * (this.build.has("last") && low ? 0.67 : 1) * (this.who.id === "bao" && (this.act || this.spraying) ? 0.67 : 1) * (this.giant > 0 ? 0.35 : 1) * (this.trip?.guard ?? 1);
    const held = Math.min(this.shield, n);
    this.shield -= held;
    n -= held;
    this.calm = 0;
    this.flash = Math.max(this.flash, Math.min(0.14, n * 0.015));
    if (n > 0) this.tales.hurt(this, n, big);
    this.hp -= n;
    if (this.hp > 0) return;
    if (this.build.has("undying") && !this.undone) return (this.undone = true), (this.hp = this.most * 0.5), (this.grace = 2), this.tales.saved(this, "undying");
    if (this.feathers > 0) return this.feathers--, (this.hp = this.most * 0.6), (this.grace = 3), this.tales.saved(this, "feather");
    this.fall();
  }
  fall(): void {
    this.hp = 0;
    Object.assign(this, { alive: false, spraying: false, act: null, roll: null, trip: null, help: 0, high: 0, giant: 0, bound: null });
    this.tales.fell(this);
  }
  rise(share: number): void {
    Object.assign(this, { alive: true, help: 0, grace: 2.5, hp: Math.max(this.hp, this.most * share), calm: 0 });
  }

  /** What a mark on the ground that has just landed does to them. */
  near(z: Zone): "hit" | "dodged" | "clear" {
    const { roll, trip } = this;
    if (trip && this.slip > 0 && (Danger.inside(z, this.p.x, this.p.z) || Danger.inside(z, trip.from.x, trip.from.z))) return "dodged";
    if (this.high > 0.5 || trip?.guard === 0) return "clear";
    if (roll) return Danger.inside(z, this.p.x, this.p.z) || Danger.inside(z, roll.x, roll.z) ? "dodged" : "clear";
    return Danger.inside(z, this.p.x, this.p.z) ? "hit" : "clear";
  }
  dodged(): void {
    if (this.focus > 2.6) return; // several at once count as one
    this.focus = 3;
    this.tales.dodged(this);
  }

  /** Dive the way of (dx, dz), or straight ahead. Returns whether there was the breath for it. */
  dodge(dx: number, dz: number): boolean {
    if (!this.alive || this.roll || this.bound || this.rolls <= 0 || (this.act && (this.act.move === "leap" || this.act.move === "raise"))) return false;
    if (this.trip?.way === "line") return false;
    if (this.trip?.way === "steer") this.arrive();
    const l = Math.hypot(dx, dz), { x, z } = this.p;
    this.roll = l > 0.05 ? { t: 0, dx: dx / l, dz: dz / l, x, z } : { t: 0, dx: Math.sin(this.yaw), dz: Math.cos(this.yaw), x, z };
    this.rolls--;
    this.rolled++;
    this.tired = ROLL.again;
    this.act = null;
    this.spraying = false;
    return true;
  }

  /** A roll somebody made on another page. */
  tumble(dx: number, dz: number): void {
    const l = Math.hypot(dx, dz), { x, z } = this.p;
    if (!this.alive || this.roll) return;
    if (this.trip?.way !== "walk") this.arrive();
    this.roll = l > 0.5 ? { t: 0, dx: dx / l, dz: dz / l, x, z } : { t: 0, dx: Math.sin(this.yaw), dz: Math.cos(this.yaw), x, z };
    this.act = null;
    this.spraying = false;
  }

  /** `light`: a spell that casts itself hardly slows them. */
  begin(move: Act, to: { x: number; z: number }, light = false): void {
    this.act = { move, t: 0, done: false, light, from: this.p.clone(), to: { ...to } };
    if (move === "leap" || move === "rush" || move === "go") this.yaw = Math.atan2(to.x - this.p.x, to.z - this.p.z);
  }

  /** Set out. Whatever trip they were on is over first. */
  go(o: Partial<Trip> & Pick<Trip, "way" | "time">): Trip {
    this.arrive();
    const { x, z } = this.p, trip: Trip = { t: 0, from: { x, z }, to: { x, z }, lead: 0, speed: 1, heading: this.yaw, turn: 4, height: () => 0, guard: 1, free: false, unseen: false, stuff: null, pose: null, at: (k) => k, spin: 0, back: false, ...o };
    this.act = null;
    if (!trip.free) this.spraying = false;
    this.slip = trip.guard ? 0 : SLIP;
    return (this.trip = trip);
  }
  /** Wherever they are, the trip is over. */
  arrive(): void {
    // A moment to look about them, on coming out where they landed.
    if (this.trip?.guard === 0) this.grace = Math.max(this.grace, 0.3);
    this.trip = null;
    this.high = 0;
  }
  /** One step of a trip. Returns whether it did the walking for them. */
  private travel(dt: number, mx: number, mz: number, face: number): boolean {
    const o = this.trip!, k = Math.min(1, (o.t += dt) / o.time);
    this.high = o.height(k);
    if (o.way === "line") {
      const go = Math.min(1, Math.max(0, (o.t - o.lead) / Math.max(0.01, o.time - o.lead))), dx = o.to.x - o.from.x, dz = o.to.z - o.from.z;
      this.p.x = o.from.x + dx * go;
      this.p.z = o.from.z + dz * go;
      if (Math.hypot(dx, dz) > 0.5) this.yaw = Math.atan2(dx, dz) + (o.back ? Math.PI : 0);
    } else if (o.way === "steer") {
      if (this.far) this.drift(dt);
      else {
        // The keys steer, or the pointer when none is held.
        let by = ((Math.hypot(mx, mz) > 0.05 ? Math.atan2(mx, mz) : face) - o.heading) % (Math.PI * 2);
        if (by > Math.PI) by -= Math.PI * 2;
        if (by < -Math.PI) by += Math.PI * 2;
        o.heading += Math.max(-o.turn * dt, Math.min(o.turn * dt, by));
        this.p.x += Math.sin(o.heading) * o.speed * dt;
        this.p.z += Math.cos(o.heading) * o.speed * dt;
        this.look(dt, this.spraying ? face : o.heading);
      }
      this.swing += dt * 2.6;
    }
    if (o.t >= o.time) this.arrive();
    return o.way !== "walk";
  }

  /** Walk by (mx, mz), no longer than 1, looking towards `face`. */
  step(dt: number, mx: number, mz: number, face: number): void {
    this.going.set((this.p.x - this.was.x) / dt, (this.p.z - this.was.y) / dt).clampLength(0, 11);
    this.was.set(this.p.x, this.p.z);
    this.clock += dt;
    this.calm += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.grace = Math.max(0, this.grace - dt);
    this.focus = Math.max(0, this.focus - dt);
    this.giant = Math.max(0, this.giant - dt);
    this.fleet = Math.max(0, this.fleet - dt);
    this.chase = Math.max(0, this.chase - dt * 0.035);
    this.big += ((this.giant > 0 ? 2.1 : 1) - this.big) * Math.min(1, dt * 7);
    if (!this.alive) return void (this.far && this.drift(dt));
    if (this.mine) {
      const { regen } = this.build.stat;
      if (this.calm > CALM && this.hp < this.most * MEND) this.hp = Math.min(this.most * MEND, this.hp + dt * 14);
      if (regen) this.heal(regen * dt);
    }
    if (this.tired > 0 && (this.tired -= dt * (1 + this.build.stat.roll)) <= 0) this.rolls = this.most_rolls;
    if (this.roll) {
      const r = this.roll, was = Math.min(1, r.t / ROLL.time), now = Math.min(1, (r.t += dt) / ROLL.time), out = (k: number) => 1 - (1 - k) ** 1.7, go = (out(now) - out(was)) * ROLL.far;
      this.p.x += r.dx * go;
      this.p.z += r.dz * go;
      this.yaw = Math.atan2(r.dx, r.dz);
      this.walk = 1;
      if (now >= 1) (this.roll = null), (this.fleet = this.build.has("fleet") ? 3 : 0), this.tales.rolled(this, r);
      return;
    }
    this.slip = Math.max(0, this.slip - dt);
    if (this.trip) { if (this.travel(dt, mx, mz, face)) return; }
    else this.high = 0;
    const { act } = this;
    if (act) {
      const { time, at } = ACTS[act.move];
      act.t += dt;
      if (act.move === "leap") {
        const k = Math.min(1, Math.max(0, (act.t - 0.1) / (at - 0.1)));
        this.p.x = act.from.x + (act.to.x - act.from.x) * k;
        this.p.z = act.from.z + (act.to.z - act.from.z) * k;
        this.high = 7 * 4 * k * (1 - k) * 0.5 + (k < 1 ? 1.2 * Math.sin(k * Math.PI) : 0);
      } else if (act.move === "rush") {
        const k = Math.min(1, act.t / time);
        this.p.x = act.from.x + (act.to.x - act.from.x) * k;
        this.p.z = act.from.z + (act.to.z - act.from.z) * k;
      }
      if (act.t >= time) this.act = null;
      if (act.move === "leap" || act.move === "rush") return;
    }
    if (this.far) return this.drift(dt);
    const free = this.build.has("runner"), pace = this.pace * (this.bound ? 0 : 1) * (act ? (act.move === "raise" ? 0 : free ? 1 : act.light ? 0.85 : 0.55) : this.spraying && !free ? (this.build.arm ? 0.9 : 0.82) : 1), going = Math.hypot(mx, mz) > 0.05;
    this.p.x += mx * pace * dt;
    this.p.z += mz * pace * dt;
    this.look(dt, this.spraying || act || !going ? face : Math.atan2(mx, mz));
    this.legs(dt, mx * pace, mz * pace);
  }

  private look(dt: number, want: number): void {
    let dy = (want - this.yaw) % (Math.PI * 2);
    if (dy > Math.PI) dy -= Math.PI * 2;
    if (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, dt * 18);
  }
  private legs(dt: number, vx: number, vz: number): void {
    const v = Math.hypot(vx, vz), going = v > 0.5;
    // Backing away while spraying, the legs run backwards.
    const back = going && Math.sin(this.yaw) * vx + Math.cos(this.yaw) * vz < -0.2 * v ? -1 : 1;
    this.phase += (back * v * dt) / (STRIDE * TALL * this.big);
    this.walk += ((going ? 1 : 0) - this.walk) * Math.min(1, dt * 16);
    this.swing += dt * this.swift;
  }
  /** Follow what the other page says, a little ahead of it. */
  private drift(dt: number): void {
    const f = this.far!, ahead = Math.min(0.35, (f.age += dt)), x = f.x + f.vx * ahead, z = f.z + f.vz * ahead, dx = x - this.p.x, dz = z - this.p.z, d = Math.hypot(dx, dz), k = d > 14 ? 1 : 1 - Math.exp(-dt * 11);
    this.p.x += dx * k;
    this.p.z += dz * k;
    if (!this.alive) return;
    this.look(dt, f.yaw);
    this.legs(dt, f.vx, f.vz);
  }

  /** Run on the spot for a while, or stand. */
  trot(turns: number | null): void {
    this.walk = turns === null ? 0 : 1;
    this.phase += turns ?? 0;
  }
  draw(art: HeroArt): void {
    if (this.image) { const { image } = this, { stand } = art.kit.clips; art.of(this.id, this.build.primary).put(new THREE.Vector3(image.x, 0, image.z), TALL, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), image.yaw), DOUBLE, -1, 0.4, stand.row + Math.floor(((this.clock * 0.5) % 1) * stand.frames), 1); }
    const { act, trip } = this, { clips } = art.kit, running = this.walk > 0.5, tall = TALL * this.big * (this.id === "goro" ? 1.12 : 1);
    const way = this.pose === "punch" ? "spray" : this.pose, held: Move = running ? `run${way}` : way, figure = art.of(this.id, this.build.primary), timed = !!this.build.arm;
    const [move, part]: [Move, number] = !this.alive ? ["fallen", 0]
      : this.roll && this.roll.t > 0.03 ? ["roll", 0]
      : trip?.pose ? [trip.pose, trip.at(Math.min(1, trip.t / trip.time))]
      : act && act.move !== "go" ? [act.move, act.move === "rush" ? act.t * 3.2 : Math.min(0.999, act.t / ACTS[act.move].time)]
      : this.spraying ? [held, running && !timed ? this.phase : this.swing]
      : running ? ["run", this.phase] : ["stand", this.clock * 0.5];
    const clip = clips[move], frame = clip.row + Math.floor((((part % 1) + 1) % 1) * clip.frames);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw + (trip ? trip.t * trip.spin : 0)), at = this.p.clone().setY(this.high);
    if (!this.alive) {
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
      at.y = 0.2;
      at.sub(new THREE.Vector3(0, 0.95 * tall, 0).applyQuaternion(q));
    }
    if (move === "roll") {
      // Head over heels about the middle of the ball.
      const k = this.roll ? this.roll.t / ROLL.time : (trip!.t * 2.4) % 1, middle = new THREE.Vector3(0, 0.48 * tall, 0);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), k * Math.PI * 2));
      at.y = 0.44 * tall + Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.55;
      at.sub(middle.applyQuaternion(q));
    }
    const blink = this.grace > 0 && Math.sin(this.clock * 30) > 0.2;
    if (trip?.unseen) return;
    if (trip?.stuff) return figure.put(at, tall, q, trip.stuff, -1, 0.02, frame, 1);
    for (const d of this.doubles) figure.put(new THREE.Vector3(d.x, 0, d.z), tall, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.yaw), DARK, -1, 0.02, clips[this.spraying ? way : "stand"].row + Math.floor((((this.spraying ? this.swing : this.clock * 0.5) % 1) + 1) % 1 * clips[this.spraying ? way : "stand"].frames), 1);
    figure.put(at, tall, q, FLASH, this.flash > 0 ? 0.6 : blink ? 0.45 : 0, 0.02, frame, this.focus > 0 ? 1 : act || this.spraying ? 0.7 : 0.08);
  }
}
