// Renders every frame to a PNG contact sheet, for reviewing the mech art without the game.
// npm run mechsheet -- [out.png] [mode] [scale] [cols]
// mode: frames (default) | loadouts | full (every hardpoint filled) | <frameId> (every pose) | a,b,c (those frames)
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { Buf, fromHex } from "../src/client/gfx/pix";
import { mechBuf, mechPalette, POSES, type Pose } from "../src/client/gfx/sprites";
import { fitsOf, type Look } from "../src/client/gfx/mechart";
import { FRAMES, FRAME_ORDER, MODULES, PREBUILTS, EXAMPLE_BUILDS } from "../src/engine";
import { PILOT_COLORS } from "../src/net/protocol";
import { drawText } from "./sheetfont";

function png(b: Buf): Buffer {
  const crcT = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });
  const crc = (d: Buffer) => {
    let c = -1;
    for (const x of d) c = crcT[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  };
  const chunk = (t: string, d: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const raw = Buffer.alloc((b.w * 4 + 1) * b.h);
  for (let y = 0; y < b.h; y++) {
    raw[y * (b.w * 4 + 1)] = 0;
    for (let x = 0; x < b.w; x++) {
      const p = b.px[y * b.w + x];
      const o = y * (b.w * 4 + 1) + 1 + x * 4;
      raw[o] = p & 255;
      raw[o + 1] = (p >>> 8) & 255;
      raw[o + 2] = (p >>> 16) & 255;
      raw[o + 3] = p >>> 24;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(b.w, 0);
  ihdr.writeUInt32BE(b.h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function blit(dst: Buf, src: Buf, ox: number, oy: number, s: number): void {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const p = src.px[y * src.w + x];
      if (!(p >>> 24)) continue;
      dst.rect(ox + x * s, oy + y * s, s, s, p);
    }
}

const out = process.argv[2] ?? "mechs.png";
const mode = process.argv[3] ?? "frames";
const S = Number(process.argv[4] ?? 4);
const BG = fromHex("#151821"), BG2 = fromHex("#1c202b"), TXT = fromHex("#c9d1e0");

interface Cell {
  label: string;
  sub?: string;
  look: Look;
  pose: Pose;
  color: number;
}
const cells: Cell[] = [];
const loadoutLooks = [...PREBUILTS, ...EXAMPLE_BUILDS].map((p) => ({
  label: p.name,
  sub: p.loadout.frame,
  look: { frame: p.loadout.frame, fits: fitsOf(p.loadout.frame, p.loadout.slots.filter(Boolean).map((e) => ({ id: e!.module, mk: e!.mk }))), scorch: 0 },
}));

if (mode === "frames") {
  FRAME_ORDER.forEach((f, i) => cells.push({ label: FRAMES[f].name, sub: `${FRAMES[f].maker} T${FRAMES[f].tier}`, look: { frame: f, fits: [], scorch: 0 }, pose: "idle0", color: i % 6 }));
} else if (mode === "loadouts") {
  loadoutLooks.forEach((l, i) => cells.push({ ...l, pose: "idle0", color: i % 6 }));
} else if (mode === "full") {
  // every frame with every hardpoint filled by a module that fits, Mk II
  FRAME_ORDER.forEach((f, i) => {
    const hps = FRAMES[f].hardpoints;
    const pick: Record<string, string[]> = { head: ["visor", "drone", "tusk", "emp", "jaws", "predictive"], chassis: ["reinforced", "bulldozer", "repulsor", "repairrig", "overclock", "ablative"], back: ["artillery", "wings", "clusterpod", "uplink", "minelayer", "siegecannon", "emitter", "gravitywell"], arm: ["piston", "rail", "cleaver", "towershield", "harpoon", "furnacecannon", "clamps", "grapple"], legs: ["sprint", "anchorspikes", "stomp", "stabiliser"], generic: ["jumpjets", "epu", "cache", "momentum"] };
    const used: Record<string, number> = {};
    const mods = hps.map((h) => {
      const t = h === "armL" || h === "armR" ? "arm" : h;
      const k = (used[t] = (used[t] ?? -1) + 1);
      const list = pick[t];
      return { id: list[(i + k * 3) % list.length], mk: 2 };
    });
    cells.push({ label: FRAMES[f].name, sub: mods.map((m) => m.id).join(" "), look: { frame: f, fits: fitsOf(f, mods), scorch: 0 }, pose: "idle0", color: i % 6 });
  });
} else if (mode.startsWith("maker:")) {
  // a maker's frames bare, then fitted with that maker's parts
  const mk = mode.slice(6);
  const frames = FRAME_ORDER.filter((f) => FRAMES[f].maker === mk);
  const own = Object.values(MODULES).filter((m) => m.maker === mk);
  frames.forEach((f, i) => cells.push({ label: FRAMES[f].name, sub: "bare", look: { frame: f, fits: [], scorch: 0 }, pose: "idle0", color: i % 6 }));
  frames.forEach((f, i) => {
    const mods: { id: string; mk: number }[] = [];
    for (const h of FRAMES[f].hardpoints) {
      const t = h === "armL" || h === "armR" ? "arm" : h;
      const m = own.find((x) => x.slot === t && !mods.some((y) => y.id === x.id)) ?? own.find((x) => x.slot === t);
      if (m) mods.push({ id: m.id, mk: 2 });
    }
    cells.push({ label: FRAMES[f].name, sub: mods.map((m) => m.id).join(" "), look: { frame: f, fits: fitsOf(f, mods), scorch: 0 }, pose: "idle0", color: i % 6 });
  });
} else if (mode.includes(",")) {
  mode.split(",").forEach((f, i) => cells.push({ label: FRAMES[f].name, look: { frame: f, fits: [], scorch: 0 }, pose: "idle0", color: i % 6 }));
} else {
  const f = FRAMES[mode] ? mode : "journeyman";
  for (const p of POSES) cells.push({ label: p, look: { frame: f, fits: [], scorch: 0 }, pose: p, color: 0 });
  const withMods = loadoutLooks.find((l) => l.sub === f);
  if (withMods) for (const p of POSES) cells.push({ label: p, sub: withMods.label, look: withMods.look, pose: p, color: 1 });
  for (const sc of [1, 2]) cells.push({ label: `scorch ${sc}`, look: { frame: f, fits: [], scorch: sc }, pose: "idle0", color: 2 });
}

const sprites = cells.map((c) => mechBuf(mechPalette(PILOT_COLORS[c.color]), c.pose, c.look));
const sw = sprites[0].w, sh = sprites[0].h;
const cols = Math.min(cells.length, Number(process.argv[5] ?? 8));
const rows = Math.ceil(cells.length / cols);
const cw = sw * S + 16, ch = sh * S + 40;
const sheet = new Buf(cols * cw, rows * ch);
sheet.rect(0, 0, sheet.w, sheet.h, BG);
cells.forEach((c, i) => {
  const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
  if ((i + Math.floor(i / cols)) % 2) sheet.rect(x, y, cw, ch, BG2);
  // ground line under the feet
  sheet.rect(x + 8, y + 8 + 42 * S, sw * S, Math.max(1, S >> 1), fromHex("#2a3040"));
  blit(sheet, sprites[i], x + 8, y + 8, S);
  drawText(sheet, c.label.toUpperCase(), x + 8, y + ch - 28, TXT, 2);
  if (c.sub) drawText(sheet, c.sub.toUpperCase().slice(0, 40), x + 8, y + ch - 14, fromHex("#7d879c"), 1);
});
writeFileSync(out, png(sheet));
console.log(`${out}: ${cells.length} cells, ${sheet.w}x${sheet.h}`);
void MODULES;
