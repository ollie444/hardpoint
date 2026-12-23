// A party on its way through a run, seen from one page. The host's page says where everyone is (`Party`) and brings the
// enemy on; every page looks after its own heroes: where they are, what they do, what they take and what they pick up.
// Alone, the same goes on with nobody to tell.

import { rng } from "../pixel3d/models";
import { Bot } from "./bot";
import { Build, boonOf, type Offer } from "./build";
import { CAST_IDS } from "./chains";
import { camp, market, SHRINES, type Choice, type Pick, type Shrine } from "./deals";
import { SKILLS, still, type Fighter } from "./fighter";
import { RANKS } from "./fury";
import { Game, type Seat, type Tidings } from "./game";
import { ELEMENTS, HERO_IDS, HEROES, type HeroId } from "./heroes";
import { KEEPSAKES, tally, type Art, type Keepsake, type Meta, type Tally, type Worn } from "./meta";
import { alone, Link, type Wire } from "./net/link";
import { Run, type Stop } from "./run";

export type Phase = "lobby" | "fight" | "spoils" | "road" | "shrine" | "market" | "camp" | "end";
export interface Party { turn: number; phase: Phase; seed: number; threat: number; act: number; at: number; passed: number[]; lives: number; won: boolean; seats: Seat[] }
/** Somebody at this page: by keys and mouse (-1), or by a gamepad. */
export interface Local { name: string; hero: HeroId; by: number; ready: boolean }
/** Something one of this page's people has to choose before the party can go on. */
export interface Task {
  slot: number; kind: Pick | "shrine" | "market" | "camp";
  /** Ids of boons or relics. */
  from: string[];
  shrine?: Shrine; choices?: Choice[];
  /** What came of it. */
  said?: string;
  again?: number;
}
interface Live {
  /** The phase it belongs to. */
  T: number;
  /** In the lobby: name, hero, ready, and which of their primaries and ways about. */
  L?: [string, HeroId, number, number, number][];
  /** Between fights: what each of this page's heroes has done so far, by slot. */
  S?: number[][];
  h?: number[][];
  /** From the host: the lowest and highest number spoken for, then number, x and z of everyone alive between. */
  f?: number[];
  g?: [number, number, number, number];
  /** What this page's heroes have taken off the boss, and off each of the large. */
  b?: number;
  d?: number[];
}
/** After which battles of an act there is something great to choose, whatever the prize was. */
const PRIZED: Partial<Record<number, Offer>>[] = [{ 0: "great", 1: "chain", 3: "great" }, { 0: "great", 3: "chain" }, { 0: "chain", 3: "great" }];
export const prized = (act: number, row: number): Offer => PRIZED[Math.min(2, act)][row] ?? "up";
type Person = [name: string, hero: HeroId, ready: number, skill: number, move: number];
const PER_SLICE = 34, SEND = 1 / 15;
const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const round = (n: number, k = 10) => Math.round(n * k) / k;
const at = (n: number, most: number) => Math.max(-most, Math.min(most, n));

export class Session {
  link = new Link(alone());
  code = "";
  how: "solo" | "room" | "peer" | "tabs" = "solo";
  party: Party = { turn: 0, phase: "lobby", seed: 1, threat: 0, act: 0, at: 0, passed: [], lives: 0, won: false, seats: [] };
  run = new Run(1);
  locals: Local[];
  /** How many the computer plays. */
  company = 0;
  tasks: Task[] = [];
  votes = new Map<string, number>();
  done = new Set<string>();
  /** Which local sits in which slot. */
  mine = new Map<number, Local>();
  bots = new Map<number, Bot>();
  count: Tally = tally();
  /** What the last run unlocked here. */
  won: Keepsake[] = [];
  learned: Art[] = [];
  before = 0;
  private wait = 0;
  private near = 0;
  private from = 0;
  private rolls = new Map<number, number>();
  private known = new Map<number, number>();
 
  /** Something a screen shows has changed. */
  changed: () => void = () => {};
  /** The party has moved on. */
  moved: (phase: Phase) => void = () => {};
  said: (text: string) => void = () => {};

  constructor(readonly g: Game, readonly meta: Meta) {
    this.locals = [{ name: meta.s.name || "You", hero: meta.s.hero, by: -1, ready: false }];
    g.tell = (t) => { if (this.party.phase === "fight") this.say(["t", this.party.turn, t]); };
    g.battle.ended = (won) => this.ended(won);
    this.adopt(this.link);
    this.link.order = 0;
  }
  get me(): string { return this.link.me; }
  get host(): boolean { return this.link.isHost; }
  get solo(): boolean { return this.how === "solo"; }
  say(message: unknown): void { this.link.say(message); }

  // ---- coming together ----

  private adopt(link: Link): void {
    this.link = link;
    this.early.clear();
    this.behind.clear();
    link.name = this.locals[0].name;
    link.heard = (from, m) => { try { this.heard(from, m); } catch (e) { console.warn("Odd message", e); } };
    link.live = (from, l) => { try { this.live(from, l as Live); } catch (e) { console.warn("Odd state", e); } };
    link.met = () => { if (this.host && link.order >= 0) this.all(); for (const [slot] of this.mine) this.tellBuild(slot); this.changed(); };
    link.left = (id) => this.gone(id);
  }
  /** Begin a party others can join, over some wire. */
  open(wire: Wire, how: Session["how"], code: string): void {
    this.leave();
    Object.assign(this, { how, code });
    this.adopt(new Link(wire));
    this.link.order = 0;
    this.changed();
  }
  /** Join one. Resolves once somebody there has answered. */
  async join(wire: Wire, how: Session["how"], code: string): Promise<boolean> {
    this.leave();
    Object.assign(this, { how, code });
    this.adopt(new Link(wire));
    this.party.turn = -1;
    for (let i = 0; i < 70; i++) {
      await new Promise((r) => setTimeout(r, 100));
      this.link.tick(this.told());
      if ([...this.link.peers.values()].some((p) => p.order >= 0)) {
        this.link.order = 1 + Math.max(...[...this.link.peers.values()].map((p) => p.order));
        this.changed();
        return true;
      }
    }
    this.leave();
    return false;
  }
  leave(): void {
    if (this.how !== "solo") this.link.wire.close();
    Object.assign(this, { how: "solo", code: "" });
    this.locals.forEach((l) => (l.ready = false));
    this.adopt(new Link(alone()));
    this.link.order = 0;
    this.party = { ...this.party, turn: 0, phase: "lobby", seats: [] };
    this.tasks = [];
    this.mine.clear();
    this.bots.clear();
    this.moved("lobby");
  }

  /** Who would play, were it to begin now. */
  roster(): (Seat & { ready: boolean; host: boolean })[] {
    const out: (Seat & { ready: boolean; host: boolean })[] = [], { link } = this;
    const pages: { page: string; order: number; people: Person[] }[] = [{ page: this.me, order: link.order < 0 ? 99 : link.order, people: this.locals.map((l) => this.person(l)) }];
    for (const [page, p] of link.peers) pages.push({ page, order: p.order < 0 ? 99 : p.order, people: this.people(p.live as Live) });
    pages.sort((a, b) => a.order - b.order || (a.page < b.page ? -1 : 1));
    const free = () => HERO_IDS.find((h) => !out.some((o) => o.id === h))!;
    for (const { page, people } of pages) for (const [label, hero, ready, a, b] of people) if (out.length < 4) { const id = out.some((o) => o.id === hero) ? free() : hero, own = id === hero; out.push({ slot: out.length, id, label, page, bot: false, ready: !!ready, host: page === link.host, skill: HEROES[id].skills[own ? a : 0], move: HEROES[id].moves[own ? b : 0] }); }
    // Company that goes well with whoever is there.
    const wish: HeroId[] = ["oriel", "goro", "tarn", "nerin", "ren", "volta", "bao", "jin", "brakka", "wren", "cinder", "morrow"];
    for (let i = 0; i < this.company && out.length < 4; i++) { const id = wish.find((h) => !out.some((o) => o.id === h))!; out.push({ slot: out.length, id, label: HEROES[id].name, page: this.me, bot: true, ready: true, host: false, skill: HEROES[id].skills[0], move: HEROES[id].moves[0] }); }
    return out;
  }
  /** "You" is only right on one screen: to friends, somebody without a name goes by their hero's. */
  private named(l: Local): string { return this.solo || l.name !== "You" ? l.name : HEROES[l.hero].name; }
  private person(l: Local): Person { const { skills, moves } = HEROES[l.hero], [a, b] = this.meta.pick(l.hero); return [this.named(l), l.hero, l.ready ? 1 : 0, skills.indexOf(a), moves.indexOf(b)]; }
  private people(live: Live | null): Person[] {
    if (!live || !Array.isArray(live.L)) return [];
    return live.L.slice(0, 4).filter((l) => Array.isArray(l) && typeof l[0] === "string" && l[1] in HEROES).map((l) => [l[0].replace(/[^\w '.-]/g, "").slice(0, 14) || "Friend", l[1], l[2] ? 1 : 0, HEROES[l[1]].skills[l[3]] ? l[3] : 0, HEROES[l[1]].moves[l[4]] ? l[4] : 0]);
  }

  // ---- the run ----

  begin(): void {
    if (!this.host) return;
    const seats = this.roster().map(({ slot, id, label, page, bot, skill, move }) => ({ slot, id, label, page, bot, skill, move })), human = seats.filter((s) => !s.bot).length;
    const { s } = this.meta, extra = this.locals[0] && s.keep === "stone" && s.feats.includes("stone") ? 1 : 0;
    this.advance("fight", { seed: 1 + Math.floor(Math.random() * 2e9), threat: this.meta.s.threat, act: 0, at: 0, passed: [], lives: (human < 2 ? 1 : 1) + extra, won: false, seats }, true);
  }
  /** The host moves everyone on. */
  private advance(phase: Phase, more: Partial<Party> = {}, fresh = false): void {
    if (!fresh && phase === "fight") this.late();
    this.party = { ...this.party, ...more, phase, turn: this.party.turn + 1 };
    this.party.lives = more.lives ?? this.g.lives;
    this.all(fresh);
    this.enter(fresh);
  }
  private all(fresh = false): void { this.say(["p", this.party, fresh ? 1 : 0]); }

  /** Everyone goes where the party now is. */
  private enter(fresh: boolean, kept?: Worn[]): void {
    const { party, g } = this;
    if (fresh || this.run.seed !== party.seed || this.run.threat !== party.threat) this.run = new Run(party.seed, party.threat);
    this.run.set(party.act, party.at, party.passed);
    g.lives = party.lives;
    g.host = this.host;
    this.votes.clear();
    this.done.clear();
    this.tasks = [];
    this.wait = 0;
    if (party.phase === "lobby") { this.mine.clear(); this.bots.clear(); this.locals.forEach((l) => (l.ready = false)); return this.moved("lobby"); }
    if (fresh || kept || !g.fighters.some(Boolean) || party.seats.some((s) => !g.fighters[s.slot])) this.sit(fresh, kept);
    else this.claims();
    const stop = this.run.stop;
    if (this.solo && party.phase !== "end") this.keep();
    if (kept && party.phase !== "fight") {
      // Somewhere to stand while they choose. Nobody is healed by it.
      this.lay(stop);
      g.battle.phase = "idle";
      for (const w of kept) { const h = g.fighters[w.slot]?.hero; if (h) (h.hp = Math.min(w.hp, h.most)), (h.shield = 0); }
    }
    if (party.phase === "fight") this.fight(stop);
    else if (party.phase === "spoils") this.spoils(stop);
    else if (party.phase === "shrine" || party.phase === "market" || party.phase === "camp") this.visit(party.phase);
    else if (party.phase === "end") this.finish();
    this.settle();
    this.moved(party.phase);
  }

  /** Put everyone in their places. */
  private sit(fresh: boolean, kept?: Worn[]): void {
    const { g, party } = this, was = kept ?? (fresh ? [] : this.carried());
    if (fresh) Object.assign(this, { count: tally(), won: [], learned: [] }), this.worn.clear();
    g.seat(party.seats, this.me);
    for (const [slot, w] of this.worn) if (g.fighters[slot]) this.dress(g.fighters[slot]!, w[0], w[1], w[2]);
    for (const w of was) if (w && g.fighters[w.slot]) { const f = g.fighters[w.slot]!; this.dress(f, w.held, w.relics, w.spells); const { gold, charge, kills, combos, links, best } = w; Object.assign(f, { gold, charge, kills, combos, links, best }); f.hero.hp = Math.min(w.hp, f.hero.most); f.hero.feathers = w.feathers; }
    this.claims(true);
    if (fresh) for (const [slot, l] of this.mine) if (l.by === -1) this.keepsake(g.fighters[slot]!);
  }
  private carried(): Worn[] {
    return this.g.fighters.filter((f): f is Fighter => !!f).map(({ hero, gold, charge, kills, combos, links, best }) => ({ slot: hero.slot, held: [...hero.build.held], relics: [...hero.build.relics], spells: [...hero.build.spells], hp: hero.hp, feathers: hero.feathers, gold, charge, kills, combos, links, best }));
  }
  /** Write down how things stand, so that closing the page does not lose the run. */
  private keep(): void {
    const { party, meta, run } = this, first = party.seats.find((s) => !s.bot);
    if (!first) return;
    const say = `${HEROES[first.id].name}, ${run.land.name}`;
    meta.s.run = structuredClone({ say, party, locals: this.locals.map(({ name, hero, by }) => ({ name, hero, by })), heroes: this.carried(), count: this.count });
    meta.save();
  }
  /** Go on with the run that was left. */
  resume(): boolean {
    const { run } = this.meta.s;
    if (!run) return false;
    try {
      this.leave();
      const { party, locals, heroes, count } = structuredClone(run);
      this.locals = locals.map((l) => ({ ...l, ready: false }));
      this.party = { ...party, phase: party.phase as Phase, seats: party.seats.map((s) => ({ ...s, page: this.me })) };
      this.count = { ...tally(), ...count };
      this.won = [];
      this.worn.clear();
      this.mine.clear();
      this.enter(false, heroes);
      return true;
    } catch (e) {
      console.warn("The run that was kept could not be read", e);
      this.meta.s.run = null;
      this.meta.save();
      this.locals = [{ name: this.meta.s.name || "You", hero: this.meta.s.hero, by: -1, ready: false }];
      this.leave();
      return false;
    }
  }
  /** Which of the seats are this page's, and who sits in them. */
  private claims(first = false): void {
    const { g, party } = this, had = new Map(this.mine);
    this.mine.clear();
    this.bots.clear();
    const free = this.locals.filter((l) => ![...had.values()].includes(l));
    for (const s of party.seats) {
      g.claim(s, this.me);
      const f = g.fighters[s.slot];
      if (!f || s.page !== this.me) continue;
      if (s.bot) this.bots.set(s.slot, new Bot(g, f, 0.8));
      else { const l = had.get(s.slot) ?? free.shift(); if (l) this.mine.set(s.slot, l); }
      if (first) this.tellBuild(s.slot);
    }
    // The picture is taken from the eyes of whoever is here.
    for (const f of g.fighters) if (f) f.seen = this.mine.has(f.hero.slot);
  }
  private keepsake(f: Fighter): void {
    const { keep, feats } = this.meta.s, { build } = f.hero, rand = Math.random;
    if (!KEEPSAKES.some((k) => k.id === keep) || !feats.includes(keep)) return;
    if (keep === "purse") f.gold += 90;
    if (keep === "ear") for (let i = 0; i < 2; i++) build.add(Build.offer(rand, build, 1)[0].id);
    if (keep === "boots") build.add("second");
    if (keep === "whistle") build.add("inner"), (f.charge = 1);
    if (keep === "pages") { const c = build.someChain(rand); if (c) build.add(c.id); }
    if (keep === "coal") build.add(Build.offer(rand, build, 1, "great")[0].id);
    if (keep === "knot") build.add("bracelet");
    if (keep === "ring") build.add(Build.offerRelics(rand, build, 1)[0].id);
    this.tellBuild(f.hero.slot);
  }

  private fight(stop: Stop): void {
    const { g } = this;
    for (const f of g.fighters) if (f) {
      if (stop.row === 0) f.hero.feathers = f.hero.build.relic("feather") ? 1 : 0;
      if (f.hero.alive) f.hero.hp = Math.min(f.hero.most, f.hero.hp + f.hero.most * 0.3);
    }
    this.known.clear();
    this.rolls.clear();
    this.last.clear();
    this.from = 0;
    if (!this.solo) for (const f of g.fighters) if (f?.hero.mine) this.tellBuild(f.hero.slot);
    this.lay(stop);
  }
  private lay(stop: Stop): void {
    const { g, run, party } = this, land = run.land;
    g.begin({ land: land.land, act: run.act, row: stop.row, stop: stop.id, host: land.host, goal: stop.goal ?? "rout", boss: land.boss, beast: stop.beast, twist: stop.twist, seed: party.seed, threat: party.threat });
    g.horde.charging = false;
  }
  /** The battle is over, on this page. */
  private ended(won: boolean): void {
    this.wait = won ? 3.4 : 2.6;
    const last = this.run.act === 2 && this.run.stop.kind === "boss";
    if (won) {
      this.count.depth = this.run.depth + 1;
      if (this.run.stop.kind === "boss") this.count.boss++;
      this.count.won ||= last;
      for (const f of this.g.fighters) if (f?.hero.mine) { const n = (40 + 4 * this.run.depth) * (1 + f.hero.build.stat.gold); f.gold += n; }
    }
  }
  /** Prizes for a battle won. */
  private spoils(stop: Stop): void {
    const { g, run } = this, boss = stop.kind === "boss";
    for (const f of g.fighters) {
      if (!f?.hero.mine) continue;
      const { slot } = f.hero, kinds: Pick[] = [];
      // Something great when it is time for it or the road promised it, and small things in between.
      if (boss) kinds.push("relic", "chain", "great");
      else if (stop.kind === "elite") kinds.push("relic", "up");
      else { const k = prized(run.act, stop.row); kinds.push(k === "up" && stop.prize === "rare" ? "great" : k, "up"); }
      for (const kind of kinds) this.ask(slot, kind);
    }
  }
  private ask(slot: number, kind: Pick, front = false): void {
    const task: Task = { slot, kind, from: [], again: 1 };
    if (this.bots.has(slot)) { this.deal(task); return this.auto(task); }
    if (front) this.tasks.unshift(task); else this.tasks.push(task);
    this.deal(task);
  }
  /** What there is to choose from. */
  private deal(t: Task): void {
    const { hero } = this.g.fighters[t.slot]!, rand = Math.random;
    if (t.kind === "up" || t.kind === "great" || t.kind === "chain") t.from = Build.offer(rand, hero.build, 3, t.kind).map((b) => b.id);
    if (t.kind === "relic") t.from = Build.offerRelics(rand, hero.build, 3).map((r) => r.id);
  }
  private auto(t: Task): void {
    const f = this.g.fighters[t.slot]!, { build } = f.hero;
    // The computer wants something in its weapon, then things that set each other off, then whatever is rarest.
    const worth = (id: string) => { const b = boonOf(id); return !b ? 0 : b.infuse ? (build.strikes[0] === "steel" ? 6 : 2.5) : b.chain ? (build.chains.length < 5 ? 5 : 3) : { common: 1, rare: 3, epic: 4, bargain: 0, chain: 0, infusion: 0 }[b.rarity] + (b.spell === build.primary ? 0.6 : 0) + (b.gain === "power" ? 0.4 : 0); };
    const best = [...t.from].sort((a, b) => worth(b) - worth(a))[0];
    if (best) this.take(f, best);
  }
  private take(f: Fighter, id: string): void {
    const { hero } = f, was = hero.most;
    hero.build.add(id);
    if (id === "feather") hero.feathers = 1;
    if (hero.most > was) hero.hp += hero.most - was;
    hero.hp = Math.min(hero.hp, hero.most);
    this.tellBuild(hero.slot);
  }
  private visit(phase: "shrine" | "market" | "camp"): void {
    const { g, party, run } = this, shrine = SHRINES[Math.floor(rng(party.seed + party.turn * 97)() * SHRINES.length)];
    for (const f of g.fighters) {
      if (!f?.hero.mine) continue;
      const { slot } = f.hero, rand = rng(party.seed + party.turn * 31 + slot * 7 + 3);
      const choices = phase === "shrine" ? shrine.deals(f, rand) : phase === "camp" ? camp(f) : market(f, rand, run.depth, { can: party.seats.filter((s) => !s.bot).length > 0 && g.lives < 2, buy: () => { g.lives++; this.say(["l", party.turn]); } });
      if (this.bots.has(slot)) {
        // The computer rests when it is hurt, trains when it is not, and buys what it can.
        if (phase === "camp") this.outcome(slot, choices[f.hero.hp < f.hero.most * 0.5 ? 0 : 1]);
        if (phase === "market") for (const c of choices) if (c.id && c.id !== "chance" && c.can && f.gold >= (c.gold ?? 0) && (c.id !== "stew" || f.hero.hp < f.hero.most * 0.6)) c.take();
        this.tellBuild(slot);
      } else this.tasks.push({ slot, kind: phase, from: [], choices, shrine: phase === "shrine" ? shrine : undefined });
    }
  }
  private outcome(slot: number, c: Choice): string {
    const r = c.take();
    if (!r) return "";
    if (r.then) for (let i = r.twice ? 2 : 1; i > 0; i--) this.ask(slot, r.then, true);
    this.tellBuild(slot);
    return r.text;
  }

  // ---- what the screens call ----

  /** One of three, for whoever's turn it is. */
  pick(id: string): void {
    const t = this.tasks[0];
    if (!t || !t.from.includes(id)) return;
    this.take(this.g.fighters[t.slot]!, id);
    this.next();
  }
  /** Other things to choose from, once, for gold. */
  again(): boolean {
    const t = this.tasks[0], f = t && this.g.fighters[t.slot], cost = this.cost;
    if (!t || !f || !t.again || f.gold < cost) return false;
    f.gold -= cost;
    t.again--;
    this.deal(t);
    this.changed();
    return true;
  }
  get cost(): number { return 25 + this.run.depth * 3; }
  choose(i: number): void {
    const t = this.tasks[0], c = t?.choices?.[i];
    if (!t || !c || !c.can || c.sold || t.said) return;
    const text = this.outcome(t.slot, c);
    if (t.kind === "market") { if (text) this.said(text); return this.changed(); }
    t.said = text || "Nothing happens.";
    this.changed();
  }
  /** Whoever's turn it is has finished here. */
  next(): void {
    this.tasks.shift();
    this.settle();
    this.changed();
  }
  private settle(): void {
    const { phase, turn } = this.party;
    if (phase === "fight" || phase === "road" || phase === "end" || phase === "lobby" || this.tasks.length || this.done.has(this.me)) return;
    this.done.add(this.me);
    this.say(["y", turn]);
    this.check();
  }
  vote(id: number): void {
    if (this.party.phase !== "road" || !this.run.next.includes(id)) return;
    this.votes.set(this.me, id);
    this.say(["v", this.party.turn, id]);
    this.check();
    this.changed();
  }
  /** Pages with people on them, this one among them. */
  get pages(): string[] {
    const here = new Set([this.me, ...this.link.peers.keys()]);
    return [...new Set(this.party.seats.filter((s) => !s.bot && here.has(s.page)).map((s) => s.page))];
  }
  /** Whom the party is waiting for, by name. */
  get awaited(): string[] {
    const has = this.party.phase === "road" ? this.votes : this.done;
    return this.party.seats.filter((s) => !s.bot && this.pages.includes(s.page) && !has.has(s.page)).map((s) => s.label);
  }
  /** Go on once everyone has answered; the host can also decide not to wait. */
  check(force = false): void {
    if (!this.host) return;
    const { phase } = this.party;
    if (!force && this.awaited.length) return;
    if (phase === "road") {
      const n = new Map<number, number>();
      for (const v of this.votes.values()) n.set(v, (n.get(v) ?? 0) + 1);
      const most = Math.max(0, ...n.values()), best = [...n].filter(([, c]) => c === most).map(([id]) => id), mine = this.votes.get(this.me), to = most ? (mine !== undefined && best.includes(mine) ? mine : best[0]) : this.run.next[0];
      if (!this.run.go(to)) return;
      const kind = this.run.stop.kind, next: Phase = kind === "shrine" || kind === "market" || kind === "camp" ? kind : "fight";
      this.advance(next, { act: this.run.act, at: this.run.at, passed: [...this.run.passed] });
    } else if (phase === "spoils" || phase === "shrine" || phase === "market" || phase === "camp") this.advance("road");
  }
  /** Back to where heroes are chosen, with the same party. */
  again_(): void { if (this.host) this.advance("lobby", { seats: [] }); }
  giveUp(): void {
    if (this.solo) { this.party.phase = "end"; this.party.won = false; this.enter(false); }
    else this.leave();
  }

  private finish(): void {
    const { count, meta, g } = this, first = [...this.mine.keys()][0], f = g.fighters[first ?? 0];
    if (!f) return;
    count.threat = this.party.threat;
    count.won = this.party.won;
    for (const slot of this.mine.keys()) { const o = g.fighters[slot]!; count.best = Math.max(count.best, o.best); count.links += o.links; count.kills += o.kills; count.combos += o.combos; count.chain = Math.max(count.chain, o.triggers.best); }
    this.before = meta.s.most;
    this.won = meta.end(count, f.hero.id);
    this.learned = meta.learn(count, [...this.mine.keys()].map((slot) => g.fighters[slot]!.hero.id));
    if (count.won && this.host && meta.s.most > this.before) meta.s.threat = meta.s.most;
  }

  // ---- those who come and go ----

  /** Somebody's page has closed: the host's computer plays their hero. */
  private gone(id: string): void {
    this.done.delete(id);
    this.votes.delete(id);
    if (this.host && this.party.phase !== "lobby") {
      const names = this.party.seats.filter((s) => s.page === id && !s.bot).map((s) => s.label);
      this.party.seats = this.party.seats.map((s) => (s.page === id ? { ...s, page: this.me, bot: true } : s));
      this.g.host = true;
      this.claims();
      this.say(["e", this.party.turn, this.party.seats]);
      if (names.length) this.said(`${names.join(" and ")} left. The computer takes over`);
      this.settle();
      this.check();
    }
    this.changed();
  }
  /** Those who came during the run get a place before the next fight. */
  private late(): void {
    const { party } = this, seats = [...party.seats];
    for (const [page, p] of this.link.peers) {
      if (seats.some((s) => s.page === page) || p.order < 0) continue;
      const [who] = this.people(p.live as Live);
      if (!who) continue;
      const i = seats.findIndex((s) => s.bot);
      if (i >= 0) seats[i] = { ...seats[i], page, bot: false, label: who[0] }; // whatever the computer had found goes to them
      else if (seats.length < 4) seats.push({ slot: [0, 1, 2, 3].find((n) => !seats.some((s) => s.slot === n))!, id: seats.some((s) => s.id === who[1]) ? HERO_IDS.find((h) => !seats.some((s) => s.id === h))! : who[1], label: who[0], page, bot: false, skill: HEROES[who[1]].skills[who[3]], move: HEROES[who[1]].moves[who[4]] });
    }
    party.seats = seats;
  }
  /** Someone new to a run already under way starts with what the others have been given. */
  private catchUp(f: Fighter): void {
    const { hero } = f, wins = this.run.depth;
    if (hero.build.held.length || wins < 1) return;
    for (let i = 0; i < wins; i++) for (const kind of [prized(Math.floor(i / 7), i % 7), "up" as const]) for (const b of Build.offer(Math.random, hero.build, 1, kind)) hero.build.add(b.id);
    f.gold = 60 + wins * 20;
    hero.hp = hero.most;
    this.tellBuild(hero.slot);
  }

  // ---- what the pages tell each other ----

  private tellBuild(slot: number): void {
    const f = this.g.fighters[slot];
    if (f?.hero.mine) this.say(["u", slot, f.hero.build.held, f.hero.build.relics, f.hero.build.spells]);
  }
  /** What each of the others was last said to have. */
  private worn = new Map<number, [unknown, unknown, unknown, string]>();
  private wear(slot: number): void {
    const f = this.g.fighters[slot], w = this.worn.get(slot);
    if (f && w && !f.hero.mine && f.hero.page === w[3]) this.dress(f, w[0], w[1], w[2]);
  }
  private dress(f: Fighter, held: unknown, relics: unknown, spells: unknown): void {
    const ids = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === "string") : []);
    f.hero.build.set(ids(held), ids(relics), Array.isArray(spells) ? spells : []);
  }

  private early = new Map<string, { at: number; m: unknown[] }[]>();
  private behind = new Map<string, number>();
  /** Bring back whoever has missed something: this page, or, for the host, another. */
  private mend(dt: number): void {
    const { link, party } = this, had = this.early.get(link.host);
    if (had) { this.early.delete(link.host); for (const { at, m } of had) if (performance.now() - at < 8000 && (m[0] === "e" || (m[1] as Party | null)?.turn! > this.party.turn)) this.heard(link.host, m); }
    for (const id of this.early.keys()) if (!link.peers.has(id)) this.early.delete(id);
    if (!this.host || party.turn < 0) return this.behind.clear();
    for (const [id, p] of link.peers) {
      const t = (p.live as Live | null)?.T === party.turn ? 0 : (this.behind.get(id) ?? 0) + dt;
      this.behind.set(id, t > 3 ? 0 : t);
      if (t > 3) this.all();
    }
    for (const id of this.behind.keys()) if (!link.peers.has(id)) this.behind.delete(id);
  }
  private heard(from: string, m: unknown): void {
    if (!Array.isArray(m)) return;
    const [kind, a, b] = m as [string, unknown, unknown], { party } = this, boss = from === this.link.host;
    // The old host may still seem to be here when the new one first speaks. What it said is kept until it is host here too.
    if ((kind === "p" || kind === "e") && !boss) return void this.early.set(from, [...(this.early.get(from) ?? []), { at: performance.now(), m }].slice(-6));
    if (kind === "p" && boss) {
      const p = a as Party;
      if (!p || !num(p.turn) || !num(p.seed) || !Array.isArray(p.seats) || !["lobby", "fight", "spoils", "road", "shrine", "market", "camp", "end"].includes(p.phase)) return;
      if (p.turn === party.turn && p.phase === party.phase) return;
      const seats = this.seats(p.seats), first = party.turn < 0 || party.phase === "lobby";
      this.party = { turn: p.turn, phase: p.phase, seed: p.seed, threat: num(p.threat) ? Math.max(0, Math.min(9, p.threat)) : 0, act: num(p.act) ? p.act : 0, at: num(p.at) ? p.at : 0, passed: Array.isArray(p.passed) ? p.passed.filter(num) : [], lives: num(p.lives) ? Math.min(3, p.lives) : 0, won: !!p.won, seats };
      const had = this.mine.size > 0;
      if (p.phase !== "lobby" && first && !b) { this.g.fighters = []; }
      this.enter(!!b);
      if (!b && !had) for (const slot of this.mine.keys()) this.catchUp(this.g.fighters[slot]!);
      return;
    }
    if (kind === "e" && boss && a === party.turn && Array.isArray(b)) { party.seats = this.seats(b); this.claims(); return this.changed(); }
    if (kind === "u" && num(a)) { this.worn.set(a, [b, m[3], m[4], from]); return this.wear(a); }
    if (kind === "y" && a === party.turn) { this.done.add(from); this.check(); return this.changed(); }
    if (kind === "v" && a === party.turn && num(b)) { if (this.run.next.includes(b)) this.votes.set(from, b); this.check(); return this.changed(); }
    if (kind === "l" && a === party.turn) { this.g.lives = Math.min(3, this.g.lives + 1); return; }
    if (kind === "t" && a === party.turn && party.phase === "fight") this.tiding(from, b as Tidings, boss);
  }
  private seats(list: unknown[]): Seat[] {
    return (list as Seat[]).filter((s) => s && num(s.slot) && s.slot >= 0 && s.slot < 4 && s.id in HEROES && typeof s.page === "string").slice(0, 4)
      .map((s) => ({ slot: s.slot, id: s.id, label: String(s.label).replace(/[^\w '.-]/g, "").slice(0, 14), page: s.page, bot: !!s.bot, skill: HEROES[s.id].skills.find((x) => x === s.skill), move: HEROES[s.id].moves.find((x) => x === s.move) }));
  }
  /** Something that happened in the fight, on another page. */
  private tiding(from: string, t: Tidings, boss: boolean): void {
    const { g } = this;
    if (t[0] === "s" && boss) { const b = t[1]; if ([b.id, b.n, b.x, b.z, b.yaw, b.h].every(num)) g.bring(b, false); }
    else if (t[0] === "b" && boss) g.lead(t[1], t[2], t[3], t[4], t[5], false);
    else if (t[0] === "m" && boss) g.world.boss.play(t[1]);
    else if (t[0] === "r" && boss) g.rally(false);
    else if (t[0] === "v" && boss) { const v = t[1]; if (Array.isArray(v) && v.length === 5 && v.every(num) && v[0] >= 0 && v[0] < 4 && v[4] >= 0 && v[4] < 4) g.barrage.send([Math.floor(v[0]), at(v[1], 70), at(v[2], 70), Math.floor(v[3]), Math.floor(v[4])]); }
    else if (t[0] === "w" && boss) g.battle.finish(!!t[1]);
    else if (t[0] === "c") {
      const f = g.fighters[t[1]];
      if (!f || f.hero.page !== from || f.hero.mine || !SKILLS[t[2]] || !ELEMENTS.includes(t[3]) || !num(t[4]) || !num(t[5])) return;
      f.answer(SKILLS[t[2]], t[3], { x: at(t[4], 70), z: at(t[5], 70) });
    } else if (t[0] === "x") {
      const [, slot, i, x, z, yaw, n, deep] = t, f = g.fighters[slot], id = CAST_IDS[i];
      if (!f || f.hero.page !== from || f.hero.mine || !id || ![x, z, yaw, n, deep].every(num)) return;
      f.release({ id, x: at(x, 70), z: at(z, 70), yaw, n: Math.max(1, Math.min(4, n)), deep: Math.max(0, Math.min(99, deep)) });
    } else if (t[0] === "k") {
      const [, by, ...ids] = t, f = g.fighters[by];
      if (by >= 0 ? f?.hero.page !== from : !boss) return;
      for (const id of ids) { const o = g.horde.find(id); if (o?.big) g.horde.share(id, "end", 1e9, by); else g.horde.fell(id, by, f?.hero.p ?? null); }
    }
  }

  /** This page's part of what changes all the time. */
  private told(): Live {
    const { party, g } = this, l: Live = { T: party.turn };
    if (party.phase !== "fight" || !this.mine.size) l.L = this.locals.map((p) => this.person(p));
    if (party.phase !== "fight") { l.S = g.fighters.filter((f): f is Fighter => !!f?.hero.mine).map((f) => [f.hero.slot, f.kills, f.combos, f.links, f.best]); return l; }
    l.h = g.fighters.filter((f): f is Fighter => !!f?.hero.mine).map(({ hero: h, aim }) => {
      const p = this.last.get(h.slot) ?? { x: h.p.x, z: h.p.z }, vx = (h.p.x - p.x) / SEND, vz = (h.p.z - p.z) / SEND;
      this.last.set(h.slot, { x: h.p.x, z: h.p.z });
      return [h.slot, round(h.p.x), round(h.p.z), round(at(vx, 20)), round(at(vz, 20)), round(h.yaw, 100), Math.round(h.hp), Math.round(h.shield), (h.alive ? 1 : 0) | (h.spraying ? 2 : 0) | (h.focus > 0 ? 4 : 0) | (h.giant > 0 ? 8 : 0) | (h.grace > 0 ? 16 : 0), round(aim.x), round(aim.z), g.fighters[h.slot]!.runs.reduce((n, on, i) => n | (on ? 1 << i : 0), h.bound ? 8 : 0), h.rolled, Math.round(h.help * 100), Math.round(g.fighters[h.slot]!.charge * 100)];
    });
    if (this.host) {
      // A few of the enemy at a time, round and round.
      const all = g.horde.foes.filter((f) => f.id > 0 && f.hp > 0).sort((a, b) => a.id - b.id), i = all.findIndex((f) => f.id > this.from), some = i < 0 ? [] : all.slice(i, i + PER_SLICE), end = some.length < PER_SLICE ? 1e8 : some[some.length - 1].id;
      l.f = [this.from + 1, end, ...some.flatMap((f) => [f.id, round(f.p.x), round(f.p.z)])];
      this.from = end === 1e8 ? 0 : end;
      const { battle: b } = g;
      l.g = [round(b.t), round(b.fill, 1000), b.pool === Infinity ? -1 : b.pool, b.got];
    }
    if (g.world.boss.dealt) l.b = Math.round(g.world.boss.dealt);
    const d = g.horde.foes.filter((f) => f.big && f.dealt > 0 && f.hp > 0 && f.id > 0).slice(0, 16);
    if (d.length) l.d = d.flatMap((f) => [f.id, Math.round(f.dealt)]);
    return l;
  }
  private last = new Map<number, { x: number; z: number }>();

  /** Another page's part of it. */
  private live(from: string, l: Live): void {
    if (!l || typeof l !== "object" || l.T !== this.party.turn) return;
    for (const n of Array.isArray(l.S) ? l.S.slice(0, 4) : []) {
      const f = Array.isArray(n) && n.length === 5 && n.every(num) ? this.g.fighters[n[0]] : null;
      if (f && !f.hero.mine && f.hero.page === from) [, f.kills, f.combos, f.links, f.best] = n;
    }
    if (this.party.phase !== "fight") return;
    const { g } = this, { horde, battle } = g;
    for (const n of Array.isArray(l.h) ? l.h.slice(0, 4) : []) {
      if (!Array.isArray(n) || n.length < 15 || !n.every(num)) continue;
      const f = g.fighters[n[0]], h = f?.hero;
      if (!f || !h || h.mine || h.page !== from) continue;
      const alive = !!(n[8] & 1);
      h.far = { x: at(n[1], 60), z: at(n[2], 60), vx: at(n[3], 20), vz: at(n[4], 20), yaw: n[5], age: 0 };
      if (h.alive && !alive) h.fall();
      else if (!h.alive && alive) h.rise(0.1);
      Object.assign(h, { hp: n[6], shield: n[7], spraying: alive && !!(n[8] & 2), focus: n[8] & 4 ? 0.3 : 0, giant: n[8] & 8 ? 0.4 : 0, help: n[13] / 100 });
      if (n[8] & 16) h.grace = Math.max(h.grace, 0.2);
      f.aim.set(at(n[9], 90), 0, at(n[10], 90));
      f.charge = n[14] / 100;
      f.runs = [0, 1].map((i) => h.spraying && !!(n[11] & (1 << i)));
      // Whose chain it is: the nearest of those who have one.
      const gaoler = n[11] & 8 ? horde.foes.filter((o) => o.great === "chain" && o.hp > 0).sort((a, b) => Math.hypot(a.p.x - n[1], a.p.z - n[2]) - Math.hypot(b.p.x - n[1], b.p.z - n[2]))[0] : undefined;
      h.bound = gaoler ? { by: gaoler, left: 1, from: 0 } : null;
      if ((this.rolls.get(n[0]) ?? n[12]) !== n[12]) h.tumble(n[3], n[4]);
      this.rolls.set(n[0], n[12]);
    }
    if (from === this.link.host) {
      if (Array.isArray(l.f) && l.f.every(num)) {
        const [low, high, ...rest] = l.f, seen = new Set<number>();
        for (let i = 0; i + 2 < rest.length; i += 3) {
          seen.add(rest[i]);
          const f = horde.find(rest[i]);
          if (!f || f.state !== "up" || f.hp <= 0) continue;
          const x = rest[i + 1] - f.p.x, z = rest[i + 2] - f.p.z, d = Math.hypot(x, z), k = d > 9 ? 1 : d > 0.8 ? 0.3 : 0;
          f.p.x += x * k;
          f.p.z += z * k;
        }
        // Whoever the host has not spoken of twice running is gone there.
        for (const f of horde.foes) if (f.id >= low && f.id <= high && f.hp > 0) {
          if (seen.has(f.id)) this.known.delete(f.id);
          else if ((this.known.get(f.id) ?? 0) >= 2) { this.known.delete(f.id); if (f.big) horde.share(f.id, "end", 1e9, -1); else horde.fell(f.id, -1, null); }
          else this.known.set(f.id, (this.known.get(f.id) ?? 0) + 1);
        }
      }
      if (Array.isArray(l.g) && l.g.length === 4 && l.g.every(num)) { battle.fill = Math.max(battle.fill, Math.min(0.999, l.g[1])); battle.pool = l.g[2] < 0 ? Infinity : l.g[2]; battle.got = l.g[3]; }
    }
    if (num(l.b)) g.world.boss.share(from, l.b);
    if (Array.isArray(l.d) && l.d.every(num)) for (let i = 0; i + 1 < l.d.length; i += 2) horde.share(l.d[i], from, l.d[i + 1], g.fighters.find((f) => f?.hero.page === from)?.hero.slot ?? -1);
  }

  // ---- every frame ----

  /** `real` seconds have gone by. `held`: the player has paused a game nobody else is in. */
  step(real: number, held: boolean): void {
    if ((this.near -= real) <= 0) {
      this.near = SEND;
      if (this.how !== "solo") {
        const was = this.g.host;
        this.link.name = this.locals[0].name;
        this.link.tick(this.told());
        this.mend(SEND);
        this.g.host = this.host;
        if (this.g.host !== was) this.changed();
      }
    }
    if (held || this.party.phase !== "fight") return;
    const { g } = this, { battle } = g;
    if (battle.phase === "on") {
      this.count.seconds += real;
      if (!g.horde.charging && battle.t > 1.5) { g.horde.charging = true; g.sound("horn"); }
    } else if (this.wait > 0 && (this.wait -= real) <= 0 && this.host) {
      const last = this.run.act === 2 && this.run.stop.kind === "boss";
      if (battle.phase === "lost" || last) this.advance("end", { won: battle.phase === "won" });
      else this.advance("spoils");
    }
  }
  /** What the computer's heroes do next. Call before each step of the game. */
  think(dt: number): void { for (const b of this.bots.values()) if (this.g.battle.phase === "on") b.step(dt); else Object.assign(b.f.pad, still()); }

  /** Heroes this page's people play, by slot. */
  get here(): Fighter[] { return [...this.mine.keys()].map((s) => this.g.fighters[s]).filter((f): f is Fighter => !!f); }
  climbed(f: Fighter): void { if (this.mine.has(f.hero.slot)) this.count.rank = Math.max(this.count.rank, Math.min(RANKS.length - 1, f.fury.rank)); }
}
