// What is kept between runs, in this browser: combos seen, feats done and the keepsakes they unlock, how high a threat
// has been beaten, and a player's settings.

import type { HeroId } from "./heroes";

export interface Tally { depth: number; won: boolean; boss: number; best: number; dodges: number; rank: number; links: number; kills: number; combos: number; threat: number; seconds: number }
export const tally = (): Tally => ({ depth: 0, won: false, boss: 0, best: 0, dodges: 0, rank: 0, links: 0, kills: 0, combos: 0, threat: 0, seconds: 0 });
export interface Saved {
  name: string; hero: HeroId; keep: string; threat: number; most: number;
  runs: number; wins: number; kills: number; record: number;
  seen: string[]; feats: string[]; beaten: HeroId[];
  volume: number; music: number; shake: number; pixels: number;
  /** Which first hints have been learned, a bit for each. */
  tips: number;
  /** Which places cast by themselves, the ultimate's last. */
  auto: boolean[];
  /** How much of the show to leave out, 0 to 2. */
  calm: number;
  /** A run by one page alone, as it stood when its last stop began. */
  run: Kept | null;
}
export interface Kept {
  /** Who and where, for the button that goes on with it. */
  say: string;
  party: { turn: number; phase: string; seed: number; threat: number; act: number; at: number; passed: number[]; lives: number; won: boolean; seats: { slot: number; id: HeroId; label: string; page: string; bot: boolean }[] };
  locals: { name: string; hero: HeroId; by: number }[];
  heroes: Worn[];
  count: Tally;
}
/** Everything a hero carries from one stop to the next. */
export interface Worn { slot: number; held: string[]; relics: string[]; spells: (string | null)[]; hp: number; feathers: number; gold: number; charge: number; kills: number; combos: number; links: number; best: number }
export interface Keepsake { id: string; name: string; say: string; feat: string; done: (t: Tally, s: Saved) => boolean }
const keep = (id: string, name: string, say: string, feat: string, done: Keepsake["done"]): Keepsake => ({ id, name, say, feat, done });
export const KEEPSAKES: Keepsake[] = [
  keep("purse", "Worn Purse", "Start with 90 gold", "Finish a run, however it ends", () => true),
  keep("ear", "Goblin Ear", "Start with a boon", "Beat the first boss", (t) => t.boss >= 1),
  keep("boots", "Soft Boots", "Start with Second Wind", "Ten perfect dodges in a run", (t) => t.dodges >= 10),
  keep("whistle", "Tin Whistle", "Start with Inner Fire and your ultimate ready", "Throw 60 at once", (t) => t.best >= 60),
  keep("pages", "Loose Pages", "Start with a second spell of your element", "See 40 different combos", (_t, s) => s.seen.length >= 40),
  keep("coal", "Warm Coal", "Start with a rare boon", "Become Unstoppable", (t) => t.rank >= 4),
  keep("knot", "Friendship Knot", "Start with the Friendship Bracelet", "200 Links in a run", (t) => t.links >= 200),
  keep("stone", "Hearthstone", "One more second chance for the party", "Be beaten five times", (t, s) => !t.won && s.runs - s.wins >= 5),
  keep("ring", "Old Ring", "Start with a relic", "Win a run", (t) => t.won),
];
export const THREATS = ["The usual", "Tougher", "Angrier", "More of them", "No mercy", "Outnumbered"];

const KEY = "outnumbered.1";
const fresh = (): Saved => ({ name: "", hero: "cinder", keep: "", threat: 0, most: 0, runs: 0, wins: 0, kills: 0, record: 0, seen: [], feats: [], beaten: [], volume: 0.7, music: 0.5, shake: 1, pixels: 0, tips: 0, auto: [false, false, false, false], calm: 1, run: null });

export class Meta {
  s: Saved = fresh();
  private late = 0;
  constructor() {
    try {
      const was = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Saved>, now = this.s as unknown as Record<string, unknown>;
      for (const [k, v] of Object.entries(was)) if (k in now && typeof v === typeof now[k] && Array.isArray(v) === Array.isArray(now[k])) now[k] = v;
      if (this.s.run && !this.s.run.heroes.every((h) => Array.isArray(h.spells))) this.s.run = null; // from when heroes had elements to change between
    } catch { /* nothing kept, or not allowed to look */ }
  }
  save(): void {
    clearTimeout(this.late);
    this.late = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* it lasts as long as the page */ } }, 200);
  }
  /** Whether a combo is new here. */
  saw(key: string): boolean {
    if (this.s.seen.includes(key)) return false;
    this.s.seen.push(key);
    this.save();
    return true;
  }
  /** A run is over: the feats it did, for the first time. */
  end(t: Tally, hero: HeroId): Keepsake[] {
    const { s } = this;
    s.runs++;
    s.run = null;
    s.kills += t.kills;
    s.record = Math.max(s.record, t.depth);
    if (t.won) { s.wins++; if (!s.beaten.includes(hero)) s.beaten.push(hero); s.most = Math.max(s.most, Math.min(THREATS.length - 1, t.threat + 1)); }
    const won = KEEPSAKES.filter((k) => !s.feats.includes(k.id) && k.done(t, s));
    s.feats.push(...won.map((k) => k.id));
    this.save();
    return won;
  }
}
