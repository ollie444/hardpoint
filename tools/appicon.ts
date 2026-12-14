// Renders the app icon (Discord Activity, favicon) from the game's own sprites: a red Journeyman, missile pod up,
// thrusting its rail gun out of the hex badge.
// npm run appicon -- [outDir]   writes icon-1024.png, icon-512.png and icon-128.png
// Pixel art: the scene is drawn on a 56x56 grid, each pixel 18 screen pixels, centred on a 1024 square.
import { writeFileSync, mkdirSync } from "node:fs";
import { Buf, fromHex, mix, bayer, type RGBA } from "../src/client/gfx/pix";
import { mechBuf, mechPalette, type Pose } from "../src/client/gfx/sprites";
import { fitsOf } from "../src/client/gfx/mechart";
import { PILOT_COLORS } from "../src/net/protocol";
import { png, blit } from "./png";

const outDir = process.argv[2] ?? "public/icons";
const pose = (process.argv[3] ?? "strike") as Pose;
const N = 56;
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
const cx = 26.5, cy = 29;

// background: near black, a little lighter toward the middle
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    b.set(x, y, C.void);
  }

// the hex badge: a pointy-top hexagon, the arena plate's shape
const hex = (r: number): [number, number][] =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
  });
const R = 23;
b.poly(hex(R + 1), C.ink);
// rim: lit on the upper left, darker to the lower right
b.poly(hex(R), (x, y) => {
  const l = (cx - x) * 0.6 + (cy - y) * 0.8 + (bayer(x, y) - 0.5) * 6;
  return l > 8 ? C.redHi : l > -6 ? C.red : C.redLo;
});
b.poly(hex(R - 2), C.redDk);
b.poly(hex(R - 3), (x, y) => {
  const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - 26) * 1.15) / 26;
  const t = Math.max(0, 1 - d) * 2 + (bayer(x, y) - 0.5) * 0.45;
  return t > 1.05 ? C.glow : t > 0.45 ? C.deep : C.void;
});

// the arena floor: a flattened hex plate under the feet, rim lit red
const feetY = 40;
const flat = (w: number, h: number, oy = 0): [number, number][] => [
  [cx - w, feetY + oy], [cx - w / 2, feetY - h + oy], [cx + w / 2, feetY - h + oy],
  [cx + w, feetY + oy], [cx + w / 2, feetY + h + oy], [cx - w / 2, feetY + h + oy],
];
b.poly(flat(17, 5, 2), C.plateLo); // its edge, seen below the top face
b.poly(flat(17, 5), (x, y) => (y < feetY - 2 ? C.plateHi : C.plate));
// glowing seam round the top face
const seam = flat(17, 5);
for (let i = 0; i < 6; i++) {
  const [ax, ay] = seam[i], [bx, by] = seam[(i + 1) % 6];
  b.line(Math.round(ax), Math.round(ay), Math.round(bx), Math.round(by), i < 3 ? C.redLo : C.red);
}

// the mech: the league's stock Journeyman in red, as the game draws it, with a missile pod and a rail gun
const look = { frame: "journeyman", fits: fitsOf("journeyman", [{ id: "missilepod", mk: 2 }, { id: "rail", mk: 2 }]), scorch: 0 };
const sprite = mechBuf(mechPalette(PILOT_COLORS[0]), pose, look);
// bounding box, to centre the mech on the plate
let x0 = sprite.w, x1 = 0, y1 = 0, tipY = 0;
for (let y = 0; y < sprite.h; y++)
  for (let x = 0; x < sprite.w; x++)
    if (sprite.px[y * sprite.w + x] >>> 24) {
      x0 = Math.min(x0, x);
      y1 = Math.max(y1, y);
      if (x > x1) (x1 = x), (tipY = y);
    }
// the body sits a little left of centre so the gun reaches out through the rim
const ox = Math.round(cx - (x0 + x1 + 1) / 2) + 3, oy = feetY + 1 - y1;
// contact shadow
for (let x = -9; x <= 7; x++) for (const dy of [0, 1]) b.set(Math.round(cx) + x, feetY + dy - 1, mix(b.get(Math.round(cx) + x, feetY + dy - 1), C.ink, 0.55));
blit(b, sprite, ox, oy, 1);
// muzzle flash at the gun's tip
{
  const fx = ox + x1 + 1, fy = oy + tipY;
  const flash: [number, number, RGBA][] = [
    [0, 0, fromHex("#fff4d6")], [1, 0, fromHex("#fff4d6")], [0, -1, fromHex("#ffd23d")], [0, 1, fromHex("#ffd23d")],
    [2, 0, fromHex("#ffd23d")], [1, -1, fromHex("#ff8c2e")], [1, 1, fromHex("#ff8c2e")], [3, 0, fromHex("#ff8c2e")],
    [0, -2, fromHex("#ff8c2e")], [0, 2, fromHex("#ff8c2e")], [2, -2, C.red], [2, 2, C.red], [4, 0, C.red],
  ];
  for (const [dx, dy, c] of flash) b.set(fx + dx, fy + dy, c);
}

// scale up: 18 screen pixels a grid pixel, with an 8 pixel border of background
const S = 18, OUT = 1024, pad = (OUT - N * S) / 2;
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
