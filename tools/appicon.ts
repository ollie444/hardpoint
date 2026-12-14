// Renders the app icon (Discord Activity, favicon) from the game's own sprites: a red Journeyman driving its piston fist
// into a blue rival, forward and to its right, on two arena plates inside a hex badge.
// npm run appicon -- [outDir]   writes icon-1024.png, icon-512.png and icon-128.png
// Pixel art: the scene is drawn on a 64x64 grid, each pixel 16 screen pixels.
// npm run appicon -- [outDir] [pose] [rivalFrame]
import { writeFileSync, mkdirSync } from "node:fs";
import { Buf, fromHex, mix, bayer, type RGBA } from "../src/client/gfx/pix";
import { mechBuf, mechPalette, type Pose } from "../src/client/gfx/sprites";
import { fitsOf } from "../src/client/gfx/mechart";
import { PILOT_COLORS } from "../src/net/protocol";
import { png, blit } from "./png";

const outDir = process.argv[2] ?? "public/icons";
const pose = (process.argv[3] ?? "strike") as Pose;
const N = 64;
const RIVAL = process.argv[4] ?? "contender";
const RIVAL_FITS: { id: string; mk: number }[] = [];
const WEAPON = process.argv[5] ?? "piston";
const C = {
  void: fromHex("#07060d"),
  deep: fromHex("#110d1f"),
  glow: fromHex("#2a1736"),
  ink: fromHex("#07060d"),
  red: fromHex("#ff4d3d"),
  redHi: fromHex("#ffb08a"),
  redLo: fromHex("#a3203a"),
  redDk: fromHex("#5a1030"),
  plate: fromHex("#3a3358"),
  plateHi: fromHex("#4f4778"),
  plateLo: fromHex("#17122a"),
};

const b = new Buf(N, N);
b.rect(0, 0, N, N, C.void);
// the badge sits dead centre
const cx = N / 2, cy = N / 2;

// the hex badge: a pointy-top hexagon, the arena plate's shape
const hex = (r: number): [number, number][] =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
  });
const R = 28;
b.poly(hex(R + 1), C.ink);
// rim: lit on the upper left, darker to the lower right
b.poly(hex(R), (x, y) => {
  const l = (cx - x) * 0.6 + (cy - y) * 0.8 + (bayer(x, y) - 0.5) * 6;
  return l > 9 ? C.redHi : l > -7 ? C.red : C.redLo;
});
b.poly(hex(R - 2), C.redDk);
b.poly(hex(R - 3), (x, y) => {
  const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - cy + 3) * 1.15) / 30;
  const t = Math.max(0, 1 - d) * 2 + (bayer(x, y) - 0.5) * 0.45;
  return t > 1.05 ? C.glow : t > 0.45 ? C.deep : C.void;
});

// arena plates: a flattened hex tile under each mech, rim lit red
function plate(px: number, py: number, w: number, h: number): void {
  const flat = (oy = 0): [number, number][] => [
    [px - w, py + oy], [px - w / 2, py - h + oy], [px + w / 2, py - h + oy],
    [px + w, py + oy], [px + w / 2, py + h + oy], [px - w / 2, py + h + oy],
  ];
  b.poly(flat(2), C.plateLo); // its edge, seen below the top face
  b.poly(flat(), (_x, y) => (y < py - 1 ? C.plateHi : C.plate));
  const seam = flat();
  for (let i = 0; i < 6; i++) {
    const [ax, ay] = seam[i], [bx, by] = seam[(i + 1) % 6];
    if (i >= 3) b.line(Math.round(ax), Math.round(ay), Math.round(bx), Math.round(by), C.red);
  }
}
const shadow = (x: number, y: number, w: number) => {
  for (let i = -w; i <= w; i++) for (const dy of [-1, 0]) b.set(x + i, y + dy, mix(b.get(x + i, y + dy), C.ink, 0.55));
};

// sprite bounds: the leftmost and rightmost lit pixels, the row of the rightmost (a gun's tip) and the feet
function bounds(sp: Buf) {
  let x0 = sp.w, x1 = 0, y0 = sp.h, y1 = 0, tipY = 0;
  for (let y = 0; y < sp.h; y++)
    for (let x = 0; x < sp.w; x++)
      if (sp.px[y * sp.w + x] >>> 24) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        if (x > x1) (x1 = x), (tipY = y);
      }
  return { x0, x1, y0, y1, tipY };
}

// the striker: the league's stock Journeyman in red, missile pod up, driving its piston fist into the rival
const red = mechBuf(mechPalette(PILOT_COLORS[0]), pose, { frame: "journeyman", fits: fitsOf("journeyman", [{ id: "missilepod", mk: 2 }, { id: WEAPON, mk: 2 }]), scorch: 0 });
// the rival: blue, forward and to the right, facing back at it and reeling from the blow
const blue = mechBuf(mechPalette(PILOT_COLORS[1]), "hit", { frame: RIVAL, fits: fitsOf(RIVAL, RIVAL_FITS), scorch: 0 }).flipX();
const rb = bounds(red), bb = bounds(blue);

// the blow decides the layout: the weapon's tip lands IN px inside the rival's front edge, and the pair is centred
const IN = 7;
const width = rb.x1 - rb.x0 + 1 + (bb.x1 - bb.x0 + 1) - IN;
const left = Math.round(cx - width / 2);
const rox = left - rb.x0, box = left + (rb.x1 - rb.x0 + 1) - IN - bb.x0;
// the rival stands forward, so lower down: the blow lands high on it, by its head
let roy = 0 - rb.y0;
let boy = roy + rb.tipY - Math.round(bb.y0 + (bb.y1 - bb.y0) * 0.05);
// then the pair is centred top to bottom, plates included
const top = Math.min(roy + rb.y0, boy + bb.y0), bottom = Math.max(roy + rb.y1, boy + bb.y1) + 6;
const dy = Math.round(cy + 3 - (top + bottom) / 2);
roy += dy;
boy += dy;
const rFeet = roy + rb.y1 - 1, bFeet = boy + bb.y1 - 1;
const rMid = rox + rb.x0 + 12, bMid = box + Math.round((bb.x0 + bb.x1) / 2);
plate(rMid, rFeet, 12, 4);
plate(bMid, bFeet, 12, 4);
shadow(rMid, rFeet, 8);
shadow(bMid, bFeet, 8);
blit(b, blue, box, boy, 1);
blit(b, red, rox, roy, 1);
// the impact, where the gun's tip meets the rival
{
  const fx = rox + rb.x1, fy = roy + rb.tipY;
  const spark: [number, number, RGBA][] = [
    [0, 0, fromHex("#fff4d6")], [1, 0, fromHex("#fff4d6")], [0, -1, fromHex("#fff4d6")], [1, -1, fromHex("#ffd23d")],
    [-1, 0, fromHex("#ffd23d")], [2, 0, fromHex("#ffd23d")], [0, 1, fromHex("#ffd23d")], [1, 1, fromHex("#ff8c2e")],
    [0, -2, fromHex("#ff8c2e")], [3, 0, fromHex("#ff8c2e")], [-1, -2, C.red], [2, -2, fromHex("#ff8c2e")], [3, -3, C.red],
    [2, 2, fromHex("#ff8c2e")], [3, 3, C.red], [-1, 2, C.red], [0, 3, C.red], [0, -3, C.red], [4, 0, C.red],
  ];
  for (const [dx, dy, c] of spark) b.set(fx + dx, fy + dy, c);
}

// scale up: 16 screen pixels a grid pixel
const S = 16, OUT = 1024, pad = (OUT - N * S) / 2;
const big = new Buf(OUT, OUT);
big.rect(0, 0, OUT, OUT, C.void);
for (let y = 0; y < N * S; y++) for (let x = 0; x < N * S; x++) big.px[(y + pad) * OUT + x + pad] = b.px[Math.floor(y / S) * N + Math.floor(x / S)];
const down = (src: Buf, size: number): Buf => {
  // box filter: each output pixel averages the block it covers, so small sizes stay crisp-ish
  const out = new Buf(size, size), k = src.w / size;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, bl = 0, n = 0;
      for (let j = Math.floor(y * k); j < Math.floor((y + 1) * k); j++)
        for (let i = Math.floor(x * k); i < Math.floor((x + 1) * k); i++) {
          const p: RGBA = src.px[j * src.w + i];
          r += p & 255; g += (p >>> 8) & 255; bl += (p >>> 16) & 255; n++;
        }
      out.px[y * size + x] = ((255 << 24) | (Math.round(bl / n) << 16) | (Math.round(g / n) << 8) | Math.round(r / n)) >>> 0;
    }
  return out;
};
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/icon-1024.png`, png(big));
writeFileSync(`${outDir}/icon-512.png`, png(down(big, 512)));
writeFileSync(`${outDir}/icon-128.png`, png(down(big, 128)));
console.log(`${outDir}: icon-1024.png, icon-512.png, icon-128.png (pose ${pose})`);
