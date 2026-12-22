// Career playtesters: simulated players work through whole careers with the real career rules and the real match
// engine, and the report lists where they got stuck, broke, bored or beaten. Four personas, each aiming at one
// maker's style:
//   noob        flies at random half the time; buys random parts; never edits the deck; never repairs; takes the
//               first fight on the board
//   beginner    rookie pilot; sticks to one maker's parts and adds two copies of each new card; repairs only once
//               the mech is badly damaged; picks fights at random
//   pro         veteran pilot; builds the maker's archetype, keeps the deck tight, always repairs, avoids fights it
//               is outgunned in
//   strategist  ace pilot; works toward the maker's example build, takes sponsorships, picks fights by expected
//               value
//
// Usage: npm run playtest -- [careers per persona and maker=1] [fight cap=120] [personas=all] [shards=4]
// Writes the report to stdout and the raw numbers to playtest.json (or $OUT).

import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import {
  type Career,
  type Fight,
  type Rewards,
  type Tally,
  newCareer,
  frameOf,
  loadoutOf,
  shopModules,
  buyModule,
  equip,
  statUpgradeCost,
  minDeckFor,
  upgradeStat,
  slotsLeft,
  slotCost,
  addSlot,
  upgradeCost,
  upgradeProblem,
  upgradeModule,
  repair,
  sponsorOffers,
  acceptSponsor,
  fightProblem,
  ensureScrapBout,
  startFight,
  finishFight,
  takeSalvage,
  placeOf,
  wasDraw,
  myThreat,
  threatOf,
  allowedFor,
  deckIssue,
  energyOf,
  energyUsed,
  standing,
  atLeast,
  LEAGUES,
  fightPay,
} from "../src/career/career";
import {
  type CardId,
  CARDS,
  MODULES,
  FRAMES,
  hardpointsOf,
  EXAMPLE_BUILDS,
  LEAGUE_ORDER,
  MAKERS,
  BASIC_CARDS,
  MAX_DECK,
  fits,
  moduleEnergy,
  moduleCards,
  isInstant,
  fixDeck,
  copiesAllowed,
  kitOf,
  kitStructure,
  mulberry32,
  type League,
  buildCost,
} from "../src/engine";
import type { Personality } from "../src/ai/ai";
import { playMatch, type Skill } from "./headless";

type PersonaId = "noob" | "beginner" | "pro" | "strategist";
const PERSONAS: PersonaId[] = ["noob", "beginner", "pro", "strategist"];
const SKILL: Record<PersonaId, Skill> = { noob: "noob", beginner: "rookie", pro: "veteran", strategist: "ace" };
type Maker = "calder" | "brannock" | "lumen" | "bastion" | "kestrel" | "redledger" | "meridian";
const MAKER_IDS: Maker[] = ["calder", "brannock", "lumen", "bastion", "kestrel", "redledger", "meridian"];
const STYLE: Record<Maker, Personality> = { calder: "sniper", brannock: "brawler", lumen: "sniper", bastion: "cautious", kestrel: "edgehunter", redledger: "brawler", meridian: "cautious" };
const EXAMPLE: Record<Maker, string> = { calder: "hitrun", brannock: "wrecker", lumen: "gunline", bastion: "fortress", kestrel: "puppeteer", redledger: "redliner", meridian: "engine" };

// ================================================================================================ one career

interface FightLog {
  n: number;
  league: League;
  kind: Fight["kind"];
  pilots: number;
  place: number;
  credits: number;
  fame: number;
  owed: number;
  damaged: number;
  threat: number;
  rivalThreat: number;
  rounds: number;
  idle: number;
  /** Cards in the deck from fitted parts, and how many of the parts' cards are missing from it. */
  deadParts: number;
  /** What the mech flown would cost in the shop, and the credits in hand before the fight. */
  cost: number;
  had: number;
}

interface CareerLog {
  persona: PersonaId;
  maker: Maker;
  seed: number;
  fights: FightLog[];
  /** Fight number when each league was reached, and when the Crucible title was won. */
  reached: Partial<Record<League | "champion", number>>;
  titleTries: Partial<Record<League, number>>;
  maxStreak: number;
  repairsPaid: number;
  spent: { modules: number; frames: number; upgrades: number; entry: number };
  /** Fights in a row with no fame gained, at the longest. */
  longestStall: number;
  stuck: string | null;
  cardsPlayed: Record<string, number>;
  endFrame: string;
  endMk: number;
  endModules: string[];
  sponsor: string | null;
  events: string[];
}

function runCareer(persona: PersonaId, maker: Maker, seed: number, cap: number): CareerLog {
  const rand = mulberry32(seed ^ 0x2545f491);
  const c = newCareer(1, `${persona}-${maker}`.toUpperCase(), 0, seed);
  const log: CareerLog = {
    persona, maker, seed, fights: [], reached: { pit: 0 }, titleTries: {}, maxStreak: 0, repairsPaid: 0,
    spent: { modules: 0, frames: 0, upgrades: 0, entry: 0 }, longestStall: 0, stuck: null, cardsPlayed: {},
    endFrame: "", endMk: 0, endModules: [], sponsor: null, events: [],
  };
  // the beginner settles on the first maker it buys from: the one we gave it
  let stall = 0;
  for (let n = 1; n <= cap; n++) {
    manage(c, persona, maker, rand, log);
    ensureScrapBout(c); // the UI does this whenever the save is written
    const fight = chooseFight(c, persona, maker, rand);
    if (!fight) {
      log.stuck = `no fight it could take (credits ${c.credits}, deck: ${deckIssue(c) ?? "ok"})`;
      break;
    }
    const before = { fame: c.fame, credits: c.credits, league: c.league };
    const damaged = Math.min(2, frameOf(c)!.bills);
    log.spent.entry += fight.entry;
    const started = startFight(c, fight.id, seed * 131 + n);
    if (typeof started === "string") {
      log.stuck = `couldn't start a fight: ${started}`;
      break;
    }
    const p = c.pending!;
    const lo = loadoutOf(c);
    const you = "you";
    const pilots = [
      { id: you, loadout: lo, personality: STYLE[maker], skill: SKILL[persona] },
      ...fight.rivals.map((r, i) => ({ id: `r${i}`, loadout: r.loadout, personality: r.personality, skill: r.difficulty as Skill })),
    ];
    const st = playMatch(pilots, (seed * 7919 + n) >>> 0, fight.venue);
    p.you = you;
    p.elims = st.groups;
    p.outcome = { winner: st.winner, draw: st.draw };
    const played: CardId[] = [];
    for (const [card, k] of Object.entries(st.played[you] ?? {})) {
      if (!CARDS[card]) continue;
      log.cardsPlayed[card] = (log.cardsPlayed[card] ?? 0) + k;
      for (let j = 0; j < k; j++) played.push(card);
    }
    const tally: Tally = {
      ringouts: st.out.filter((x) => x.id !== you && x.cause === "ringout").length,
      destroyed: st.out.filter((x) => x.id !== you && x.cause === "destroyed").length,
      minHp: st.minHp[you] ?? 0,
      startHp: st.startHp[you] ?? 1,
      rounds: st.rounds,
      played,
      hype: st.state.mechs.find((m) => m.id === you)?.hype,
    };
    if (fight.kind === "title") log.titleTries[fight.league] = (log.titleTries[fight.league] ?? 0) + 1;
    const place = placeOf(p);
    const r = finishFight(c, place, tally, wasDraw(p));
    if (r) salvage(c, r, persona, maker, rand);
    log.maxStreak = Math.max(log.maxStreak, c.streak);
    stall = c.fame > before.fame || c.league !== before.league ? 0 : stall + 1;
    log.longestStall = Math.max(log.longestStall, stall);
    if (c.league !== before.league) log.reached[c.league] = n;
    if (c.champion && log.reached.champion === undefined) log.reached.champion = n;
    const f = frameOf(c)!;
    log.fights.push({
      n, league: fight.league, kind: fight.kind, pilots: fight.rivals.length + 1, place, credits: c.credits, fame: c.fame,
      owed: f.owed, damaged, threat: threatOf(lo), rivalThreat: Math.max(...fight.rivals.map((x) => threatOf(x.loadout))),
      rounds: st.rounds, idle: st.idle[you] ?? 0, deadParts: deadPartCards(c), cost: buildCost(lo), had: before.credits,
    });
    if (c.champion) break;
  }
  const f = frameOf(c)!;
  log.endFrame = f.frame;
  log.endMk = (f.up?.energy ?? 0) + (f.up?.hp ?? 0);
  log.endModules = f.slots.map((u) => c.modules.find((m) => m.uid === u)).filter(Boolean).map((m) => `${m!.id}${m!.mk >= 2 ? "+" : ""}`);
  log.sponsor = c.sponsor;
  return log;
}

/** Cards that fitted parts unlock but the deck doesn't hold: parts paid for and never used. */
function deadPartCards(c: Career): number {
  const f = frameOf(c)!;
  let dead = 0;
  for (const u of f.slots) {
    const m = c.modules.find((x) => x.uid === u);
    if (!m) continue;
    for (const card of moduleCards(MODULES[m.id], m.mk)) if (!f.deck.includes(card)) dead++;
  }
  return dead;
}

// ================================================================================================ between fights

function manage(c: Career, persona: PersonaId, maker: Maker, rand: () => number, log: CareerLog): void {
  const f = frameOf(c)!;
  // repairs
  const repairs = persona === "pro" || persona === "strategist" ? f.owed > 0 : persona === "beginner" ? f.bills >= 2 : false;
  if (repairs && c.credits >= f.owed) {
    log.repairsPaid += f.owed;
    repair(c, f.uid);
  }
  if (persona === "strategist") {
    const offer = sponsorOffers(c).find((m) => m === maker);
    if (offer && !c.sponsor) {
      acceptSponsor(c, offer);
      log.events.push(`fight ${c.stats.fights}: sponsored by ${maker}`);
    }
  }
  if (persona === "noob") return noobShop(c, rand, log);
  if (persona === "beginner") return beginnerShop(c, maker, log);
  return proShop(c, persona, maker, log);
}

const owns = (c: Career, id: string) => c.modules.some((m) => m.id === id);

function buy(c: Career, id: string, log: CareerLog): number | null {
  const before = c.credits;
  if (buyModule(c, id)) return null;
  log.spent.modules += before - c.credits;
  return c.modules[c.modules.length - 1].uid;
}

/** Fit a part in the first free slot it fits, if the energy allows. */
function fitFree(c: Career, uid: number): boolean {
  const f = frameOf(c)!;
  const def = MODULES[c.modules.find((m) => m.uid === uid)!.id];
  const hps = hardpointsOf(f);
  for (let i = 0; i < hps.length; i++) if (f.slots[i] === null && fits(def, hps[i]) && !equip(c, f.uid, i, uid)) return true;
  return false;
}

function noobShop(c: Career, rand: () => number, log: CareerLog): void {
  if (rand() < 0.5) return;
  const options = shopModules(c).filter((i) => !i.locked && i.price <= c.credits);
  if (!options.length) return;
  const item = options[Math.floor(rand() * options.length)];
  const uid = buy(c, item.id, log);
  if (uid !== null) fitFree(c, uid);
}

function beginnerShop(c: Career, maker: Maker, log: CareerLog): void {
  const f = frameOf(c)!;
  const want = shopModules(c)
    .filter((i) => !i.locked && MODULES[i.id].maker === maker && !owns(c, i.id) && i.price + 50 <= c.credits)
    .sort((a, b) => a.price - b.price)[0];
  if (want) {
    const uid = buy(c, want.id, log);
    if (uid !== null && fitFree(c, uid)) {
      // two copies of each new card, never taking anything out
      for (const card of moduleCards(MODULES[want.id], 1))
        for (let k = 0; k < 2 && f.deck.length < MAX_DECK; k++) if (f.deck.filter((x) => x === card).length < copiesAllowed(card)) f.deck.push(card);
    }
    return;
  }
  upgradeMech(c, 200, log);
}

/** One upgrade for the mech, keeping `reserve` credits back: energy while its parts need it, then turn about with Structure. */
function upgradeMech(c: Career, reserve: number, log: CareerLog): void {
  const f = frameOf(c)!;
  const cost = statUpgradeCost(f);
  if (cost === null || c.credits < cost + reserve) return;
  const spare = c.modules.some((m) => !f.slots.includes(m.uid) && hardpointsOf(f).some((h, i) => f.slots[i] === null && fits(MODULES[m.id], h)));
  const up = f.up ?? { energy: 0, hp: 0 };
  if (!upgradeStat(c, f.uid, spare || up.energy <= up.hp ? "energy" : "hp")) log.spent.upgrades += cost;
}

/** A new hardpoint, when a spare part has nowhere to go. */
function growMech(c: Career, reserve: number, log: CareerLog): void {
  const f = frameOf(c)!;
  const cost = slotCost(f);
  if (cost === null || c.credits < cost + reserve) return;
  const homeless = c.modules.filter((m) => !f.slots.includes(m.uid));
  const hp = slotsLeft(f).find((h) => homeless.some((m) => fits(MODULES[m.id], h)));
  if (hp && !addSlot(c, f.uid, hp)) log.spent.frames += cost;
}

/** The pro and the strategist: work toward a target build for the maker, then keep the fit and deck tight. */
function proShop(c: Career, persona: PersonaId, maker: Maker, log: CareerLog): void {
  const ex = EXAMPLE_BUILDS.find((b) => b.id === EXAMPLE[maker])!;
  const reserve = LEAGUES[c.league].entry + 60;
  // 1. somewhere to put a part that has no slot
  growMech(c, reserve, log);
  // 2. parts: the target build's first (strategist), then the maker's, cheapest first
  const wanted =
    persona === "strategist"
      ? [...ex.loadout.slots.filter(Boolean).map((e) => e!.module), ...Object.values(MODULES).filter((m) => m.maker === maker).map((m) => m.id)]
      : Object.values(MODULES).filter((m) => m.maker === maker).sort((a, b) => a.energy - b.energy).map((m) => m.id);
  for (const id of [...new Set(wanted)]) {
    if (owns(c, id)) continue;
    const item = shopModules(c).find((i) => i.id === id)!;
    if (item.locked || c.credits < item.price + reserve) continue;
    if (!fitsSomewhere(c, id)) continue;
    buy(c, id, log);
    break; // one purchase per visit, like a player checking the shop between fights
  }
  // 3. a mech upgrade, when the parts are in
  upgradeMech(c, reserve + 150, log);
  const f = frameOf(c)!;
  // 4. Mk II on a fitted maker part, once rich
  for (const u of f.slots) {
    const m = c.modules.find((x) => x.uid === u);
    if (!m || m.mk >= 2 || MODULES[m.id].maker !== maker) continue;
    const up = upgradeCost(c, m);
    if (c.credits >= up + reserve + 400 && !upgradeProblem(c, m)) {
      if (!upgradeModule(c, m.uid)) log.spent.upgrades += up;
      break;
    }
  }
  refit(c, maker, persona === "strategist" ? ex.loadout.slots.filter(Boolean).map((e) => e!.module) : []);
  rebuildDeck(c, maker, persona === "strategist" ? ex.loadout.deck : null);
}

/** Could this part go in the active frame (in some slot it has or could be given, ignoring what's there now)? */
function fitsSomewhere(c: Career, id: string): boolean {
  const f = frameOf(c)!;
  const def = MODULES[id];
  return [...hardpointsOf(f), ...slotsLeft(f)].some((h) => fits(def, h)) && moduleEnergy(def, 1) <= energyOf(f);
}

/** Refit the active frame: the build's parts first, then the maker's, then stock parts, as energy allows. */
function refit(c: Career, maker: Maker, prefer: string[]): void {
  const f = frameOf(c)!;
  const rank = (id: string) => (prefer.includes(id) ? 0 : MODULES[id].maker === maker ? 1 : MODULES[id].maker === "circuit" ? 3 : 2);
  const mods = [...c.modules].sort((a, b) => rank(a.id) - rank(b.id) || b.mk - a.mk);
  for (let i = 0; i < f.slots.length; i++) if (f.slots[i] !== null) equip(c, f.uid, i, null);
  const seen = new Set<string>();
  for (const m of mods) {
    if (seen.has(m.id)) continue;
    const hps = hardpointsOf(f);
    for (let i = 0; i < hps.length; i++)
      if (f.slots[i] === null && fits(MODULES[m.id], hps[i]) && !equip(c, f.uid, i, m.uid)) {
        seen.add(m.id);
        break;
      }
  }
}

/** A tight deck: the example list where it's legal, else the maker's cards and the basics to round it out. */
function rebuildDeck(c: Career, maker: Maker, example: CardId[] | null): void {
  const f = frameOf(c)!;
  const allowed = allowedFor(c);
  if (example && example.every((card) => allowed.has(card))) {
    f.deck = fixDeck(example, allowed, minDeckFor(c));
    return;
  }
  const deck: CardId[] = [];
  for (const card of allowed) {
    if (BASIC_CARDS.includes(card)) continue;
    const n = isInstant(card) ? 1 : CARDS[card].ap[0] >= 2 ? 2 : 3;
    for (let k = 0; k < n; k++) deck.push(card);
  }
  const hasMove = deck.some((card) => CARDS[card].phase === "move");
  const basics: [CardId, number][] = [["step", hasMove ? 2 : 3], ["jab", 2], ["potshot", 2], ["guard", 1]];
  for (const [card, n] of basics) for (let k = 0; k < n && deck.length < 14; k++) deck.push(card);
  f.deck = fixDeck(deck, allowed, minDeckFor(c));
  void maker;
}

function salvage(c: Career, r: Rewards, persona: PersonaId, maker: Maker, rand: () => number): void {
  if (!r.salvage.length) return;
  let s = r.salvage[0];
  if (persona === "noob") s = r.salvage[Math.floor(rand() * r.salvage.length)];
  else {
    const part = r.salvage.find((x) => x.kind === "module" && x.module && MODULES[x.module].maker === maker && !owns(c, x.module));
    const rep = r.salvage.find((x) => x.kind === "rep" && x.maker === maker);
    if (part) s = part;
    else if (persona === "strategist" && rep && !atLeast(standing(c, maker), "partner")) s = rep;
  }
  takeSalvage(c, s);
}

// ================================================================================================ the fight board

function chooseFight(c: Career, persona: PersonaId, maker: Maker, rand: () => number): Fight | null {
  const open = c.board.filter((f) => !fightProblem(c, f.id));
  if (!open.length) return null;
  if (persona === "noob") return open[0];
  const title = open.find((f) => f.kind === "title");
  const mine = myThreat(c);
  if (persona === "beginner") return title ?? open[Math.floor(rand() * open.length)];
  const worst = (f: Fight) => Math.max(...f.rivals.map((r) => threatOf(r.loadout)));
  if (title) {
    // the pro takes it at once; the strategist once the mech is close to the champion's, or now and then anyway
    if (persona === "pro" || mine >= worst(title) - 1 || rand() < 0.25) return title;
  }
  const rest = open.filter((f) => f.kind !== "title");
  if (!rest.length) return title ?? null;
  if (persona === "pro") {
    const fair = rest.filter((f) => worst(f) <= mine + 2);
    const pool = fair.length ? fair : rest;
    return pool.find((f) => f.kind === "duel" || f.kind === "contract") ?? pool[0];
  }
  // strategist: expected credits and fame, with a win chance guessed from threat
  const L = LEAGUES[c.league];
  const value = (f: Fight) => {
    const pilots = f.rivals.length + 1;
    const edge = mine - f.rivals.reduce((n, r) => n + threatOf(r.loadout), 0) / f.rivals.length;
    const p = Math.min(0.9, Math.max(0.05, 1 / pilots + 0.08 * edge));
    const contract = f.contract && f.contract.maker === maker ? 0.5 * (f.contract.credits + f.contract.rep * 2) : 0;
    return p * (fightPay(f) + L.fame * 3 + contract) + (1 - p) * (fightPay(f, pilots) - L.bill * (pilots === 2 ? 1 : 0.4)) - f.entry;
  };
  return [...rest].sort((a, b) => value(b) - value(a))[0];
}

// ================================================================================================ running and the report

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const shardArg = process.argv.find((a) => a.startsWith("--shard="))?.slice(8);
const per = Number(args[0] ?? 1);
const cap = Number(args[1] ?? 120);
const personas = (args[2] && args[2] !== "all" ? args[2].split(",") : PERSONAS) as PersonaId[];
const shards = Number(args[3] ?? 4);

interface Job {
  persona: PersonaId;
  maker: Maker;
  seed: number;
}
const jobs: Job[] = [];
for (const persona of personas) for (const maker of MAKER_IDS) for (let k = 0; k < per; k++) jobs.push({ persona, maker, seed: 1000 + 97 * jobs.length });
// slow pilots first, so the shards finish together
jobs.sort((a, b) => PERSONAS.indexOf(b.persona) - PERSONAS.indexOf(a.persona));

if (shardArg) {
  const [i, n] = shardArg.split("/").map(Number);
  const out = jobs.filter((_, k) => k % n === i).map((j) => runCareer(j.persona, j.maker, j.seed, cap));
  process.stdout.write(JSON.stringify(out));
} else {
  const t0 = Date.now();
  const parts = await Promise.all(
    Array.from({ length: shards }, (_, i) =>
      new Promise<CareerLog[]>((res, rej) => {
        const ch = spawn(process.execPath, [...process.execArgv, process.argv[1], ...args, `--shard=${i}/${shards}`], { stdio: ["ignore", "pipe", "inherit"], env: process.env });
        let buf = "";
        ch.stdout.on("data", (d) => (buf += d));
        ch.on("close", (code) => (code ? rej(new Error(`shard ${i} failed`)) : res(JSON.parse(buf) as CareerLog[])));
      }),
    ),
  );
  const logs = parts.flat();
  writeFileSync(process.env.OUT ?? "playtest.json", JSON.stringify(logs));
  report(logs, (Date.now() - t0) / 1000);
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
function pct(a: number, b: number): string {
  return b ? `${Math.round((100 * a) / b)}%` : "-";
}

function report(logs: CareerLog[], secs: number): void {
  console.log(`${logs.length} careers, cap ${cap} fights, ${secs.toFixed(0)}s.\n`);
  for (const persona of PERSONAS) {
    const ls = logs.filter((l) => l.persona === persona);
    if (!ls.length) continue;
    console.log(`== ${persona.toUpperCase()} (${ls.length} careers)`);
    const at = (k: League | "champion") => ls.map((l) => l.reached[k]).filter((x): x is number => x !== undefined);
    for (const k of ["regional", "national", "crucible", "champion"] as const) {
      const xs = at(k);
      console.log(`  reached ${k.padEnd(9)} ${pct(xs.length, ls.length).padStart(4)}   median fight ${median(xs) ?? "-"}`);
    }
    const fights = ls.flatMap((l) => l.fights);
    const won = fights.filter((f) => f.place === 1).length;
    console.log(`  fights ${fights.length}, won ${pct(won, fights.length)}, longest losing streak ${Math.max(...ls.map((l) => l.maxStreak))} (median ${median(ls.map((l) => l.maxStreak))})`);
    console.log(`  longest run without fame: median ${median(ls.map((l) => l.longestStall))}, worst ${Math.max(...ls.map((l) => l.longestStall))}`);
    console.log(`  fought damaged ${pct(fights.filter((f) => f.damaged > 0).length, fights.length)}, at 2 bills ${pct(fights.filter((f) => f.damaged >= 2).length, fights.length)}; repairs paid ${ls.reduce((n, l) => n + l.repairsPaid, 0)} CR`);
    console.log(`  idle rounds ${pct(fights.reduce((n, f) => n + f.idle, 0), fights.reduce((n, f) => n + f.rounds, 0))}; fights with part cards missing from the deck ${pct(fights.filter((f) => f.deadParts > 0).length, fights.length)}`);
    const tries = ls.flatMap((l) => Object.values(l.titleTries) as number[]);
    console.log(`  title bouts per league won: median ${median(tries) ?? "-"}, most ${tries.length ? Math.max(...tries) : "-"}`);
    console.log(`  spent: parts ${ls.reduce((n, l) => n + l.spent.modules, 0)}, hardpoints ${ls.reduce((n, l) => n + l.spent.frames, 0)}, upgrades ${ls.reduce((n, l) => n + l.spent.upgrades, 0)}, entry fees ${ls.reduce((n, l) => n + l.spent.entry, 0)}`);
    const stuck = ls.filter((l) => l.stuck);
    if (stuck.length) console.log(`  STUCK: ${stuck.map((l) => `${l.maker}: ${l.stuck}`).join("; ")}`);
    // per maker
    for (const m of MAKER_IDS) {
      const ml = ls.filter((l) => l.maker === m);
      if (!ml.length) continue;
      const mf = ml.flatMap((l) => l.fights);
      const best = ml.map((l) => (l.reached.champion ? "CHAMP" : LEAGUE_ORDER[Math.max(...(Object.keys(l.reached) as League[]).filter((k) => k !== ("champion" as string)).map((k) => LEAGUE_ORDER.indexOf(k)))].toUpperCase()));
      console.log(`    ${MAKERS[m].short.padEnd(10)} won ${pct(mf.filter((f) => f.place === 1).length, mf.length).padStart(4)} of ${String(mf.length).padStart(3)}  ended ${best.join(",")}  ${ml[0].endFrame} +${ml[0].endMk} [${ml[0].endModules.join(" ")}]`);
    }
    console.log("");
  }
  // the title bouts: what the pilot brought to each champion, and how it went
  console.log("title bouts (first try: fights into the league, mech's shop value + credits in hand; then win rate over all tries):");
  for (const persona of PERSONAS) {
    const ls = logs.filter((l) => l.persona === persona);
    if (!ls.length) continue;
    const cols = LEAGUE_ORDER.map((lg) => {
      const firsts = ls.map((l) => {
        const k = l.fights.findIndex((f) => f.league === lg && f.kind === "title");
        if (k < 0) return null;
        const start = l.fights.findIndex((f) => f.league === lg);
        return { n: k - start + 1, worth: l.fights[k].cost + l.fights[k].had };
      }).filter((x): x is { n: number; worth: number } => !!x);
      const all = ls.flatMap((l) => l.fights.filter((f) => f.league === lg && f.kind === "title"));
      return `${lg} ${firsts.length ? `${median(firsts.map((x) => x.n))}f ${median(firsts.map((x) => x.worth))}cr ` : ""}${pct(all.filter((f) => f.place === 1).length, all.length)} (${all.length})`;
    });
    console.log(`  ${persona.padEnd(11)} ${cols.join("   ")}`);
  }
  // win rate by league and persona
  console.log("win rate by league:");
  for (const persona of PERSONAS) {
    const fs = logs.filter((l) => l.persona === persona).flatMap((l) => l.fights);
    if (!fs.length) continue;
    console.log(`  ${persona.padEnd(11)} ` + LEAGUE_ORDER.map((lg) => { const x = fs.filter((f) => f.league === lg); return `${lg} ${pct(x.filter((f) => f.place === 1).length, x.length)} (${x.length})`; }).join("   "));
  }
  // cards the testers' builds own but never play
  const unplayed: Record<string, number> = {};
  for (const l of logs.filter((x) => x.persona === "pro" || x.persona === "strategist"))
    for (const id of l.endModules.map((x) => x.replace("+", "")))
      for (const card of MODULES[id]?.cards ?? []) if (!l.cardsPlayed[card]) unplayed[card] = (unplayed[card] ?? 0) + 1;
  const dead = Object.entries(unplayed).sort((a, b) => b[1] - a[1]);
  if (dead.length) console.log(`\ncards fitted but never played (pro and strategist careers): ${dead.map(([k, v]) => `${k} x${v}`).join(", ")}`);
  void kitOf;
  void kitStructure;
}
