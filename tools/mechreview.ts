// Builds the review page's sprite sheets for the proposed frame redesigns (src/client/gfx/framesnew.ts):
// one PNG per frame, rows = current/new x each pilot colour, columns = every pose then fitted with its prebuilt.
// npm run mechreview -- <outdir>
import { mkdirSync, writeFileSync } from "node:fs";
import { Buf } from "../src/client/gfx/pix";
import { mechBuf, mechPalette, POSES, MECH_W, MECH_H } from "../src/client/gfx/sprites";
import { FRAME_ART } from "../src/client/gfx/framesart";
import { FRAME_ART_NEW } from "../src/client/gfx/framesnew";
import { fitsOf, type Look } from "../src/client/gfx/mechart";
import { FRAMES, FRAME_ORDER, MAKERS, PREBUILTS, EXAMPLE_BUILDS } from "../src/engine";
import { PILOT_COLORS } from "../src/net/protocol";
import { png } from "./png";

const dir = process.argv[2] ?? "/tmp/mechreview";
mkdirSync(`${dir}/sheets`, { recursive: true });
const OLD = { ...FRAME_ART };
const ids = ["revenant", ...FRAME_ORDER].filter((f) => FRAME_ART_NEW[f]);
const fitLook = (f: string): Look => {
  const p = [...PREBUILTS, ...EXAMPLE_BUILDS].find((x) => x.loadout.frame === f);
  const mods = p ? p.loadout.slots.filter(Boolean).map((e) => ({ id: e!.module, mk: e!.mk })) : [];
  return { frame: f, fits: fitsOf(f, mods), scorch: 0 };
};
const meta = ids.map((f) => {
  const cols = POSES.length + 2;
  const sheet = new Buf(cols * MECH_W, 2 * PILOT_COLORS.length * MECH_H);
  [false, true].forEach((nu, v) => {
    FRAME_ART[f] = nu ? FRAME_ART_NEW[f]! : OLD[f];
    PILOT_COLORS.forEach((c, ci) => {
      const pal = mechPalette(c);
      const y = (v * PILOT_COLORS.length + ci) * MECH_H;
      const put = (b: Buf, col: number) => { for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) sheet.set(col * MECH_W + i, y + j, b.get(i, j)); };
      POSES.forEach((p, pi) => put(mechBuf(pal, p, { frame: f, fits: [], scorch: 0 }), pi));
      put(mechBuf(pal, "idle0", fitLook(f)), POSES.length);
      put(mechBuf(pal, "idle0", { frame: f, fits: [], scorch: 2 }), POSES.length + 1);
    });
  });
  FRAME_ART[f] = OLD[f];
  writeFileSync(`${dir}/sheets/${f}.png`, png(sheet));
  const F = FRAMES[f];
  return { id: f, name: F.name, maker: (MAKERS as Record<string, { name: string }>)[F.maker].name, makerId: F.maker, tier: F.tier, unique: f === "revenant" };
});
writeFileSync(`${dir}/meta.json`, JSON.stringify({ w: MECH_W, h: MECH_H, poses: POSES, colors: PILOT_COLORS, mechs: meta }));
console.log(dir, ids.length);
