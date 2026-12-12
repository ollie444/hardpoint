// Message framing for peer-to-peer rooms. A WebRTC data channel is safest with messages under 16 KB, and a room
// state can be bigger, so a long message goes out in numbered pieces and is put back together on arrival.

/** Characters per piece: room state is ASCII, so a piece stays well under 16 KB on the wire. */
export const PIECE = 4000;
const MARK = "\u0000";

/** Split one message into the strings to send. */
export function frame(msg: unknown, id: string, piece = PIECE): string[] {
  const s = JSON.stringify(msg);
  if (s.length <= piece) return [s];
  const n = Math.ceil(s.length / piece);
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(`${MARK}${id}:${i}:${n}:${s.slice(i * piece, (i + 1) * piece)}`);
  return out;
}

/** Puts pieces back together. `limit` caps a whole message, in characters; anything over it is dropped. */
export class Unframer {
  private parts = new Map<string, { n: number; got: number; size: number; bits: string[] }>();

  constructor(private limit = 1 << 22) {}

  /** Feed one received string: the whole message once it is complete, otherwise undefined. */
  push(data: unknown): unknown {
    if (typeof data !== "string") return undefined;
    if (!data.startsWith(MARK)) return data.length <= this.limit ? parse(data) : undefined;
    const m = /^\u0000([A-Za-z0-9]{1,16}):(\d{1,5}):(\d{1,5}):/.exec(data);
    if (!m) return undefined;
    const [head, id, iS, nS] = m;
    const i = Number(iS), n = Number(nS);
    if (n < 2 || i >= n || n * PIECE > this.limit * 2) return undefined;
    let p = this.parts.get(id);
    if (!p || p.n !== n) {
      // only a few messages are ever in flight on one channel: forget stale ones
      if (this.parts.size >= 8) this.parts.delete(this.parts.keys().next().value!);
      p = { n, got: 0, size: 0, bits: new Array<string>(n) };
      this.parts.set(id, p);
    }
    if (p.bits[i] !== undefined) return undefined;
    const body = data.slice(head.length);
    p.bits[i] = body;
    p.got++;
    p.size += body.length;
    if (p.size > this.limit) {
      this.parts.delete(id);
      return undefined;
    }
    if (p.got < n) return undefined;
    this.parts.delete(id);
    return parse(p.bits.join(""));
  }
}

function parse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}
