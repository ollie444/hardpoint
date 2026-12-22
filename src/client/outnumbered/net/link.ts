// Messages between the pages of a party. A Wire only has to carry the latest short text of each page to all the others,
// in any order and with gaps; Link builds from that messages which all arrive, once and in order, beside a `live` part
// that is only ever the latest. Everything heard comes from somebody else's browser, so nothing here trusts it.

/** Carries one text of at most MOST characters from each page to every other. */
export interface Wire {
  readonly me: string;
  put(text: string): void;
  /** The others who are here now, and their latest text. */
  peers(): { id: string; text: string }[];
  close(): void;
}
/** Nobody but this page. */
export const alone = (): Wire => ({ me: "me", put() {}, peers: () => [], close() {} });

export const MOST = 3900;
/** Room kept for the live part. */
const LIVE = 1900;
/** Unanswered messages held back before a page counts as gone deaf. */
const PATIENCE = 12_000;

interface Peer { got: number; acked: number; order: number; name: string; live: unknown; text: string; since: number; stuck: number }

export class Link {
  readonly peers = new Map<string, Peer>();
  /** Where in line each page stands to run the party: 0 began it. Below 0: not known yet. */
  order = -1;
  name = "";
  heard: (from: string, message: unknown) => void = () => {};
  live: (from: string, live: unknown) => void = () => {};
  met: (id: string) => void = () => {};
  left: (id: string) => void = () => {};
  private seq = 0;
  private out: { seq: number; text: string }[] = [];
  private last = "";
  private put = 0;

  constructor(readonly wire: Wire, private now: () => number = () => performance.now()) {}

  get me(): string { return this.wire.me; }
  /** Whoever has been here longest runs the party. */
  get host(): string {
    let best = this.order < 0 ? "" : this.me, least = this.order < 0 ? Infinity : this.order;
    for (const [id, p] of this.peers) if (p.order >= 0 && (p.order < least || (p.order === least && id < best))) (best = id), (least = p.order);
    return best || this.me;
  }
  get isHost(): boolean { return this.host === this.me; }

  /** Tell everyone here now something they must all hear. */
  say(message: unknown): void {
    if (!this.peers.size) return void this.seq++;
    const text = JSON.stringify(message);
    if (text.length > MOST - LIVE) throw new Error(`message too long: ${text.slice(0, 60)}`);
    this.out.push({ seq: ++this.seq, text });
  }

  /** Read what has come, then send. Call it some 15 times a second with the latest live part. */
  tick(live: unknown): void {
    const now = this.now(), here = new Set<string>();
    for (const { id, text } of this.wire.peers()) {
      if (id === this.me || here.size >= 12) continue;
      here.add(id);
      let p = this.peers.get(id);
      if (p && p.text === text) continue;
      const m = parse(text);
      if (!m) continue;
      const fresh = !p;
      if (!p) this.peers.set(id, (p = { got: m.first - 1, acked: this.out.length ? this.out[0].seq - 1 : this.seq, order: m.order, name: m.name, live: m.live, text: "", since: now, stuck: now }));
      Object.assign(p, { text, order: m.order, name: m.name, live: m.live });
      for (const [who, seq] of m.acks) if (who === this.me && seq > p.acked) (p.acked = Math.min(seq, this.seq)), (p.stuck = now);
      if (fresh) this.met(id);
      // They have given up on some, or said them before they knew of us.
      if (m.first > p.got + 1) p.got = m.first - 1;
      m.messages.forEach((message, i) => {
        const seq = m.first + i;
        if (seq !== p.got + 1) return;
        p.got = seq;
        this.heard(id, message);
      });
      this.live(id, m.live);
    }
    for (const id of [...this.peers.keys()]) if (!here.has(id)) this.peers.delete(id), this.left(id);

    // Whatever everyone has heard need not be said again; nobody deaf holds the rest up for ever.
    let heard = this.seq;
    for (const p of this.peers.values()) {
      if (p.acked >= this.seq) p.stuck = now;
      if (now - p.stuck < PATIENCE) heard = Math.min(heard, p.acked);
    }
    while (this.out.length && this.out[0].seq <= heard) this.out.shift();

    const acks = [...this.peers].map(([id, p]) => [id, p.got]), tail = JSON.stringify(live ?? null);
    const head = `[${this.order},${JSON.stringify(this.name.slice(0, 16))},${this.out[0]?.seq ?? this.seq + 1},${JSON.stringify(acks)},`;
    let left = MOST - head.length - Math.min(tail.length, LIVE) - 8, some = "";
    for (const o of this.out) { if ((left -= o.text.length + 1) < 0) break; some += (some ? "," : "") + o.text; }
    const text = `${head}[${some}],${tail.length <= LIVE ? tail : "null"}]`;
    if (text === this.last && now - this.put < 900) return;
    this.last = text;
    this.put = now;
    this.wire.put(text);
  }
  /** How many messages somebody still has not heard. */
  get behind(): number { return this.out.length; }
}

const whole = (n: unknown, most = 1e9): n is number => typeof n === "number" && Number.isInteger(n) && n >= -1 && n <= most;
function parse(text: string): { order: number; name: string; first: number; acks: [string, number][]; messages: unknown[]; live: unknown } | null {
  if (typeof text !== "string" || text.length > MOST + 400) return null;
  try {
    const [order, name, first, acks, messages, live] = JSON.parse(text) as unknown[];
    if (!whole(order, 999) || typeof name !== "string" || !whole(first) || !Array.isArray(acks) || !Array.isArray(messages)) return null;
    return { order, name: name.slice(0, 16), first, acks: acks.filter((a): a is [string, number] => Array.isArray(a) && typeof a[0] === "string" && whole(a[1])), messages, live };
  } catch { return null; }
}
