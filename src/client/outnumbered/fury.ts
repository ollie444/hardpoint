// Fury: how well a hero is fighting right now. It rises with variety, with links, with many falling at once and with
// perfect dodges; it leaks away, and drops when they are hurt. The higher it stands, the harder they hit.

export const RANKS = [
  { name: "", from: 0, power: 0, gold: 1 },
  { name: "Kindled", from: 18, power: 0.1, gold: 1.1 },
  { name: "Blazing", from: 42, power: 0.2, gold: 1.2 },
  { name: "Savage", from: 68, power: 0.35, gold: 1.35 },
  { name: "Unstoppable", from: 92, power: 0.5, gold: 1.5 },
] as const;
const MEMORY = 9;

export class Fury {
  value = 0;
  rank = 0;
  best = 0;
  /** Kills in a row without a pause, for the counter. */
  streak = 0;
  private since = 9;
  private fell = 0;
  private lull = 0;
  private lately = new Map<string, { n: number; left: number }>();
  /** How fast it builds, and the rank it never falls below. */
  rate = 1;
  floor = 0;

  reset(): void { Object.assign(this, { value: RANKS[this.floor].from, rank: this.floor, streak: 0, since: 9, fell: 0, lull: 0 }); this.lately.clear(); }
  private gain(n: number): void {
    this.value = Math.min(100, this.value + n * this.rate);
    this.since = 0;
  }
  /** The same trick again and again is worth less and less. */
  combo(key: string, link: boolean): void {
    const was = this.lately.get(key) ?? { n: 0, left: 0 };
    this.gain((5.5 / (1 + was.n * was.n)) + (link ? 1.6 : 0));
    this.lately.set(key, { n: was.n + 1, left: MEMORY });
  }
  kill(worth: number): void {
    this.fell++;
    this.streak++;
    this.lull = 0;
    this.gain(0.05 + Math.min(4, worth * 0.03));
  }
  dodge(): void { this.gain(13); }
  hurt(n: number, big: boolean): void { this.value = Math.max(0, this.value - (big ? 11 : 0) - n * 0.12); }

  /** Returns the rank it has just climbed to, if it has. */
  step(dt: number): number {
    if (this.fell >= 8) this.gain(Math.min(7, this.fell * 0.3));
    this.fell = 0;
    this.since += dt;
    if ((this.lull += dt) > 3.2) this.streak = 0;
    if (this.since > 1.6) this.value = Math.max(0, this.value - dt * (2.5 + this.value * 0.07));
    this.value = Math.max(this.value, RANKS[this.floor].from);
    for (const [k, l] of this.lately) if ((l.left -= dt) <= 0) this.lately.delete(k);
    const was = this.rank;
    let now = 0;
    // It takes a little more to lose a rank than to gain it.
    RANKS.forEach((r, i) => { if (this.value >= r.from - (i <= was ? 6 : 0)) now = i; });
    this.rank = now;
    this.best = Math.max(this.best, now);
    return now > was ? now : 0;
  }
  get power(): number { return RANKS[this.rank].power; }
  get gold(): number { return RANKS[this.rank].gold; }
}
