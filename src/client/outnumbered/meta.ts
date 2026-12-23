// What is kept between runs, in this browser: combos seen, feats done and the keepsakes they unlock, how high a threat
// has been beaten, and a player's settings.

import { HEROES, HERO_IDS, type HeroId } from "./heroes";
import { isMove, spellOf, type SpellId } from "./spells";

export interface Tally { depth: number; won: boolean; boss: number; best: number; dodges: number; rank: number; links: number; kills: number; combos: number; threat: number; seconds: number; /** The longest run of spells set off without a pause. */ chain: number }
export const tally = (): Tally => ({ depth: 0, won: false, boss: 0, best: 0, dodges: 0, rank: 0, links: 0, kills: 0, combos: 0, threat: 0, seconds: 0, chain: 0 });
export interface Saved {
  name: string; hero: HeroId; keep: string; threat: number; most: number;
  runs: number; wins: number; kills: number; record: number;
  seen: string[]; feats: string[]; beaten: HeroId[];
  /** Ways to begin that have been learned, as "ren/arm.twin", and what each hero was last sent out with. */
  arts: string[]; picks: Record<string, SpellId[]>;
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
  party: { turn: number; phase: string; seed: number; threat: number; act: number; at: number; passed: number[]; lives: number; won: boolean; seats: { slot: number; id: HeroId; label: string; page: string; bot: boolean; skill?: SpellId; move?: SpellId }[] };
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
  keep("ear", "Goblin Ear", "Start with two small improvements", "Beat the first boss", (t) => t.boss >= 1),
  keep("boots", "Soft Boots", "Start with Second Wind", "Ten perfect dodges in a run", (t) => t.dodges >= 10),
  keep("whistle", "Tin Whistle", "Start with Inner Fire and your ultimate ready", "Throw 60 at once", (t) => t.best >= 60),
  keep("pages", "Loose Pages", "Start with something that sets off a spell", "See 40 different combos", (_t, s) => s.seen.length >= 40),
  keep("coal", "Warm Coal", "Start with something great", "Become Unstoppable", (t) => t.rank >= 4),
  keep("knot", "Friendship Knot", "Start with the Friendship Bracelet", "200 Links in a run", (t) => t.links >= 200),
  keep("stone", "Hearthstone", "One more second chance for the party", "Be beaten five times", (t, s) => !t.won && s.runs - s.wins >= 5),
  keep("ring", "Old Ring", "Start with a relic", "Win a run", (t) => t.won),
];
/** Another way to begin with a hero, and what has to be done with them first. */
export interface Art { hero: HeroId; spell: SpellId; feat: string; done: (t: Tally) => boolean }
type Deed = [feat: string, done: Art["done"]];
const far = (n: number): Deed => [`win ${n} battles in a run`, (t) => t.depth >= n], bosses = (n: number): Deed => [n > 1 ? `beat ${n} bosses in a run` : "beat a boss", (t) => t.boss >= n], many = (n: number): Deed => [`throw ${n} at once`, (t) => t.best >= n], dodges = (n: number): Deed => [`dodge perfectly ${n} times in a run`, (t) => t.dodges >= n], chains = (n: number): Deed => [`set off ${n} spells in one unbroken chain`, (t) => t.chain >= n], combos = (n: number): Deed => [`set off ${n} combos in a run`, (t) => t.combos >= n];
/** For the second weapon, the third, and the other way to get about. */
const DEEDS: Record<HeroId, [Deed, Deed, Deed]> = {
  ren: [far(3), bosses(1), dodges(5)], tarn: [far(3), many(40), far(5)], jin: [far(3), chains(20), dodges(6)], goro: [far(3), many(50), far(5)], brakka: [far(3), bosses(1), many(40)],
  bao: [far(4), far(4), many(40)], cinder: [far(4), far(4), combos(300)], nerin: [far(4), far(4), combos(300)], volta: [far(4), far(4), chains(25)], wren: [far(4), far(4), dodges(5)], oriel: [far(4), far(4), bosses(1)], morrow: [far(4), far(4), chains(25)],
};
export const ARTS: Art[] = HERO_IDS.flatMap((hero) => { const { skills, moves } = HEROES[hero], deeds = DEEDS[hero], art = (spell: SpellId, [feat, done]: Deed): Art => ({ hero, spell, feat, done }); return [...skills.slice(1).map((s, i) => art(s, deeds[i])), ...moves.slice(1).map((s) => art(s, deeds[2]))]; });
export const THREATS = ["The usual", "Tougher", "Angrier", "More of them", "No mercy", "Outnumbered"];

const KEY = "outnumbered.1";
const fresh = (): Saved => ({ name: "", hero: "ren", keep: "", threat: 0, most: 0, runs: 0, wins: 0, kills: 0, record: 0, seen: [], feats: [], beaten: [], arts: [], picks: {}, volume: 0.7, music: 0.5, shake: 1, pixels: 0, tips: 0, auto: [false, false, false], calm: 1, run: null });

export class Meta {
  s: Saved = fresh();
  private late = 0;
  constructor() {
    try {
      const was = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Saved>, now = this.s as unknown as Record<string, unknown>;
      for (const [k, v] of Object.entries(was)) if (k in now && typeof v === typeof now[k] && Array.isArray(v) === Array.isArray(now[k])) now[k] = v;
      // From when there were three places for spells.
      if (this.s.auto.length === 4) this.s.auto = [this.s.auto[0], false, this.s.auto[3]];
      if (this.s.run && !this.s.run.heroes.every((h) => Array.isArray(h.spells) && h.spells.length === 2)) this.s.run = null;
      if (!(this.s.hero in HEROES)) this.s.hero = "ren";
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
  /** Whether a hero can set out with this. */
  knows(hero: HeroId, spell: SpellId): boolean { const w = HEROES[hero]; return spell === w.skills[0] || spell === w.moves[0] || this.s.arts.includes(`${hero}/${spell}`); }
  /** What a hero is to set out with: the primary, and the way to get about. */
  pick(hero: HeroId): [SpellId, SpellId] {
    const { skills, moves } = HEROES[hero], [a, b] = Array.isArray(this.s.picks[hero]) ? this.s.picks[hero] : [];
    return [skills.includes(a) && this.knows(hero, a) ? a : skills[0], moves.includes(b) && this.knows(hero, b) ? b : moves[0]];
  }
  choose(hero: HeroId, spell: SpellId): void {
    if (!spellOf(spell) || !this.knows(hero, spell)) return;
    const [a, b] = this.pick(hero);
    this.s.picks[hero] = isMove(spell) ? [a, spell] : [spell, b];
    this.save();
  }
  /** What these heroes have learned on a run that is over. */
  learn(t: Tally, heroes: HeroId[]): Art[] {
    const got = ARTS.filter((a) => heroes.includes(a.hero) && !this.knows(a.hero, a.spell) && a.done(t));
    this.s.arts.push(...got.map((a) => `${a.hero}/${a.spell}`));
    this.save();
    return got;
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
