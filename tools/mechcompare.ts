// Old vs proposed frame art, side by side. npm run mechcompare -- out.png [ids|all] [scale] [fit]
import { writeFileSync } from "node:fs";
import { Buf, fromHex } from "../src/client/gfx/pix";
import { mechBuf, mechPalette, type Pose } from "../src/client/gfx/sprites";
import { FRAME_ART } from "../src/client/gfx/framesart";
import { FRAME_ART_NEW } from "../src/client/gfx/framesnew";
import { fitsOf, type Look } from "../src/client/gfx/mechart";
import { FRAMES, FRAME_ORDER, PREBUILTS, EXAMPLE_BUILDS } from "../src/engine";
import { PILOT_COLORS } from "../src/net/protocol";
import { drawText } from "./sheetfont";
import { png, blit } from "./png";

const out = process.argv[2] ?? "/tmp/cmp.png";
const sel = process.argv[3] ?? "all";
const S = Number(process.argv[4] ?? 4);
const poses: Pose[] = (process.argv[5] ?? "idle0").split(",") as Pose[];
const ids = sel === "all" ? ["revenant", ...FRAME_ORDER].filter((f) => FRAME_ART_NEW[f]) : sel.split(",");
const OLD = { ...FRAME_ART };
const fitLook = (f: string): Look | null => {
  const p = [...PREBUILTS, ...EXAMPLE_BUILDS].find((x) => x.loadout.frame === f);
  return p ? { frame: f, fits: fitsOf(f, p.loadout.slots.filter(Boolean).map((e) => ({ id: e!.module, mk: e!.mk }))), scorch: 0 } : null;
};
const render = (f: string, nu: boolean, pose: Pose, color: number, fit: boolean) => {
  if (nu && FRAME_ART_NEW[f]) FRAME_ART[f] = FRAME_ART_NEW[f]!; else FRAME_ART[f] = OLD[f];
  const look = (fit && fitLook(f)) || { frame: f, fits: [], scorch: 0 };
  const b = mechBuf(mechPalette(PILOT_COLORS[color]), pose, look);
  FRAME_ART[f] = OLD[f];
  return b;
};
const cols: { nu: boolean; pose: Pose; fit: boolean; color: number }[] = [];
for (const nu of [false, true]) for (const pose of poses) cols.push({ nu, pose, fit: false, color: 0 });
for (const nu of [false, true]) cols.push({ nu, pose: "idle0", fit: true, color: 1 });
const sw = 54, sh = 46, cw = sw * S + 8, ch = sh * S + 24;
const sheet = new Buf(cols.length * cw + 8, ids.length * ch);
sheet.rect(0, 0, sheet.w, sheet.h, fromHex("#151821"));
ids.forEach((f, r) => {
  cols.forEach((c, i) => {
    const x = 8 + i * cw, y = r * ch;
    if (c.nu) sheet.rect(x - 4, y, cw, ch, fromHex("#1c2230"));
    sheet.rect(x, y + 4 + 42 * S, sw * S, Math.max(1, S >> 1), fromHex("#2a3040"));
    blit(sheet, render(f, c.nu, c.pose, c.color, c.fit), x, y + 4, S);
    drawText(sheet, `${FRAMES[f].name} ${c.nu ? "NEW" : "OLD"} ${c.pose}${c.fit ? " FIT" : ""}`.toUpperCase(), x, y + ch - 16, fromHex("#c9d1e0"), 1);
  });
});
writeFileSync(out, png(sheet));
console.log(out, ids.join(","));
