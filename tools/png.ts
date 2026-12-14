// Tiny PNG writer and nearest-neighbour blit for the art tools.
import { deflateSync } from "node:zlib";
import { Buf } from "../src/client/gfx/pix";

export function png(b: Buf): Buffer {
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

export function blit(dst: Buf, src: Buf, ox: number, oy: number, s: number): void {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const p = src.px[y * src.w + x];
      if (!(p >>> 24)) continue;
      dst.rect(ox + x * s, oy + y * s, s, s, p);
    }
}
