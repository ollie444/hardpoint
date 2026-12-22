// Career mode: everything that persists between fights. Pure data and rules, no screen code, so the hangar, the
// shop, the fight board and the rewards can be tested on their own. The save holds only the player's choices and
// progress; the catalogue lives in the game, so balance changes reach old saves.

import {
  type CardId,
  type HypeTally,
  type Loadout,
  type MatchState,
  type MakerId,
  type League,
  type Standing,
  CARDS,
  FRAMES,
  MODULES,
  moduleCards,
  MAKERS,
  MAKER_ORDER,
  frameMkPrice,
  MAX_MK,
  MK_NAMES,
  EXTRA_SLOTS,
  frameUpPrice,
  slotPrice,
  hardpointsOf,
  energyCapOf,
  type FrameUps,
  type FrameStat,
  type Hardpoint,
  STANDING_ORDER,
  STANDING_REP,
  LEAGUE_ORDER,
  BASIC_CARDS,
  MIN_DECK,
  BASIC_DECK,
  MAX_COPIES,
  copiesAllowed,
  MAX_DECK,
  frameEnergy,
  frameStructure,
  fits,
  moduleEnergy,
  modulePrice,
  upgradePrice,
  kitOf,
  kitStructure,
  allowedCards,
  deckProblem,
  fixDeck,
  loadoutProblems,
  venuesFor,
  VENUES,
  mulberry32,
  hashString,
  isInstant,
  freshHype,
  bossOf,
  BOSSES,
  type Boss,
} from "../engine";
import type { Difficulty, Personality } from "../ai/ai";
import type { Plan } from "../engine";
import { TUTORIAL_RIVAL, TUTORIAL_RIVAL_LOADOUT, TUTORIAL_VENUE, RIVAL_SCRIPT } from "../story/tutorial";

export const SAVE_VERSION = 4;
export const SAVE_SLOTS = 3;
export const saveKey = (slot: number): string => `hp.career.${slot}`;

// ================================================================================================ leagues
// Four leagues, a chapter of the story each. Fame is kept from league to league, but every league's fights are worth
// ten times the last one's, so a league's own wins are what reach its mark. At the mark its champion takes notice and
// the title bout goes on the board: a one-on-one duel with the league's boss, which moves you up a league.
//
// The marks are set in wins, so the money a pilot has made by then (wins pay most, but every fight pays) buys a mech
// that can stand up to that champion. A pilot who loses more takes longer to get there, and has more money when they do.
//
// Losing is part of the climb, so it is cheap: a tenth of a win (a fifth on a streak), a title bout lost costs one win,
// and the first win after a loss is a comeback the crowd pays half again for.

export interface LeagueInfo {
  id: League;
  name: string;
  /** The chapter of the story it is. */
  chapter: number;
  entry: number;
  /** Credits for 1st, 2nd, 3rd and below. */
  pay: [number, number, number];
  /** Fame for 1st (2nd gets half, 3rd a quarter). */
  fame: number;
  /** Fame lost on a loss, times the losing streak (up to 2). */
  fameLoss: number;
  /** Fame lost on losing the title bout. */
  bossLoss: number;
  bill: number;
  /** Fame never drops below this once you're in the league: the mark of the league below. */
  floor: number;
  /** Fame that calls the league's title bout. */
  mark: number;
  /** The champion's name. */
  champion: string;
}

const league = (id: League, name: string, chapter: number, entry: number, pay: [number, number, number], fame: number, bill: number, floor: number, mark: number): LeagueInfo => ({
  id, name, chapter, entry, pay, fame, fameLoss: Math.round(fame * 0.1), bossLoss: fame, bill, floor, mark, champion: bossOf(id).name,
});

export const LEAGUES: Record<League, LeagueInfo> = {
  pit: league("pit", "THE PIT", 1, 0, [150, 60, 30], 100, 30, 0, 400),
  regional: league("regional", "REGIONAL DIVISION", 2, 50, [300, 140, 60], 1_000, 80, 400, 5_000),
  national: league("national", "PRIME DIVISION", 3, 100, [650, 300, 110], 10_000, 150, 5_000, 55_000),
  crucible: league("crucible", "THE CRUCIBLE", 4, 200, [1200, 560, 220], 100_000, 250, 55_000, 500_000),
};

/** The share of a win's fame added to the first win after a loss. */
export const COMEBACK_BONUS = 0.5;

/** Fame with thousands separators, as the screens show it. */
export const fameText = (n: number): string => Math.round(n).toLocaleString("en-US");

export const nextLeague = (l: League): League | null => LEAGUE_ORDER[LEAGUE_ORDER.indexOf(l) + 1] ?? null;

// ================================================================================================ the save

/** The mech every career starts with, and the only one it needs: a one-off that takes upgrades and hardpoints without end. */
export const STARTER = "revenant";

export interface OwnedFrame {
  uid: number;
  frame: string;
  mk: number;
  /** The Revenant's upgrades and the hardpoints added to it. */
  up?: FrameUps;
  extra?: Hardpoint[];
  /** Module uids, one per hardpoint. */
  slots: (number | null)[];
  deck: CardId[];
  /** Unpaid repair bills (each: -1 Structure up to 2, and faulty parts). */
  bills: number;
  /** Credits owed for them. */
  owed: number;
  name: string;
}

export interface OwnedModule {
  uid: number;
  id: string;
  mk: number;
  /** In the workshop cart: fitted or kept to try, not paid for yet. Its price. */
  unpaid?: number;
}

/** How a frame was fitted when the cart was started, so cancelling puts it back. */
export interface FitSnapshot {
  uid: number;
  slots: (number | null)[];
  deck: CardId[];
}

export type FightKind = "duel" | "brawl" | "contract" | "grudge" | "title" | "legend";
export type ContractGoal = "ringout" | "makercard" | "flawless" | "quick" | "destroy";

export interface Contract {
  maker: Exclude<MakerId, "basic">;
  goal: ContractGoal;
  rep: number;
  credits: number;
}

export interface RivalSpec {
  name: string;
  color: number;
  loadout: Loadout;
  personality: Personality;
  difficulty: Difficulty;
  /** A named rival's id. */
  rival?: string;
  mechName?: string;
  /** The league champion's id, in a title bout. */
  boss?: string;
  /** A legend's id, in the Hall of Champions. */
  legend?: string;
  /** A scripted rival (the first bout): its plan for each round. */
  script?: Plan[];
}

export interface Fight {
  id: number;
  kind: FightKind;
  league: League;
  venue: string;
  entry: number;
  rivals: RivalSpec[];
  contract?: Contract;
  /** A free fight for half pay, offered while you can't afford the league's entry fee. */
  scrap?: boolean;
  /** A fight from the league below: its pay, half its fame, and no progress toward your own title bout. */
  below?: boolean;
  /** The scripted first bout of a new career. */
  tutorial?: boolean;
  /** This fight's purse against the league's usual one, in percent (PAY_RANGE); older saves have none (100). */
  pay?: number;
  /** The maker watching this fight (from the Regional Division on): win with their parts for WATCHED_REP. */
  watcher?: Exclude<MakerId, "basic">;
}

export interface NamedRival {
  id: string;
  name: string;
  color: number;
  /** The maker they build around. */
  maker: Exclude<MakerId, "basic">;
  /** After losing to you: the maker they now build to counter your style. */
  counter: Exclude<MakerId, "basic"> | null;
  wins: number;
  losses: number;
  /** Fight count when they last fought you. */
  lastSeen: number;
}

/** What happened in a fight, as the client saw it. */
export interface Tally {
  ringouts: number;
  /** Rivals destroyed (not rung out). */
  destroyed: number;
  /** Lowest Structure you fell to. */
  minHp: number;
  startHp: number;
  rounds: number;
  /** Cards you played. */
  played: CardId[];
  /** Hype you earned in the match: hits, reads and knockouts. */
  hype?: HypeTally;
}

export interface PendingFight {
  fight: Fight;
  seed: number;
  /** The fight in progress, saved after every round so a closed tab resumes it. */
  match?: MatchState;
  /** The player's id in that match. */
  you?: string;
  tally?: Tally;
  /** Who went out, a group per event, in order. */
  elims?: string[][];
  /** Set when the match is over, before the rewards are taken. */
  outcome?: { winner: string | null; draw: boolean };
  /** The story scenes this fight has played (a title bout's start, the champion's first hit...). */
  beats?: string[];
}

export interface Stats {
  fights: number;
  wins: number;
  losses: number;
  ringouts: number;
  titles: number;
  /** Fights fought with each maker's modules equipped. */
  makerUse: Record<string, number>;
  /** Credits won in fights: purses, the crowd, contracts and salvage. */
  earned: number;
  /** The most hype in one fight. */
  bestHype: number;
  /** Wins in a row: the longest, and the one running now. */
  bestRun: number;
  run: number;
}

/** One fight in the career's history, for the fame chart. */
export interface HistoryEntry {
  /** Fame after the fight. */
  fame: number;
  league: League;
  kind: FightKind;
  place: number;
  won: boolean;
  hype: number;
  /** A duel both pilots went out of together. */
  drawn?: boolean;
}

/** A league's title bouts: how many you fought, and the fight that won it. */
export interface BossRecord {
  tries: number;
  beatenAt?: number;
}

export interface Career {
  version: number;
  slot: number;
  pilot: string;
  /** The pilot's portrait (see PILOT_LOOKS in story/script.ts); old saves have none and show "f". */
  look?: "f" | "m";
  color: number;
  created: number;
  updated: number;
  credits: number;
  fame: number;
  league: League;
  champion: boolean;
  frames: OwnedFrame[];
  /** The frame you fight in (a uid). */
  active: number;
  modules: OwnedModule[];
  /** Every frame's fit from before the first part went in the cart. */
  cartRestore?: FitSnapshot[];
  nextUid: number;
  rep: Record<string, number>;
  sponsor: Exclude<MakerId, "basic"> | null;
  streak: number;
  board: Fight[];
  nextFight: number;
  rivals: NamedRival[];
  stats: Stats;
  pending: PendingFight | null;
  log: string[];
  rng: number;
  /** Every fight's result, in order. */
  history: HistoryEntry[];
  /** Title bouts by league. */
  bosses: Partial<Record<League, BossRecord>>;
  /** The fight that won the Crucible: the career's score. Fights after it are endless mode. */
  champAt?: number;
  /** The champion's screen has been shown. */
  finaleSeen?: boolean;
  /** The story: the scenes played, and how far through the tutorials. */
  story: StoryState;
  /** The Hall of Champions' legends you've beaten, in order. */
  hall: string[];
}

/**
 * Where the story stands. A new career starts at "fight": the scripted first bout is the only thing on offer. Then
 * "workshop": buy a part, fit it, edit the deck. Then "done": the Pit is open. Careers from before the story start at
 * "done", with the scenes they're past already marked seen.
 */
export interface StoryState {
  seen: string[];
  /** stats.fights when a career-screen scene last played: the workshop chats wait for the next fight after one. */
  at?: number;
  tutorial: "fight" | "workshop" | "done";
}

/** Reputation with the makers counts from the Regional League on: in the Pit nobody's watching yet. */
export const repOpen = (c: Career): boolean => c.league !== "pit";

/** Named rivals (grudge matches) start in the National League: before that nobody's famous enough to hate you. */
export const rivalsOpen = (c: Career): boolean => LEAGUE_ORDER.indexOf(c.league) >= LEAGUE_ORDER.indexOf("national");

/**
 * Cassian Rook, the Regional champion you beat, is the first named rival: he follows you into the Prime Division and
 * calls you out after your first fight there. His first grudge match is in Aurelius as you beat it; after that he
 * rebuilds to counter you, like any rival.
 */
export const CASSIAN = "cassian";

function ensureCassian(c: Career): void {
  if (c.rivals.some((r) => r.id === CASSIAN)) return;
  c.rivals.unshift({ id: CASSIAN, name: "CASSIAN ROOK", color: 0, maker: "kestrel", counter: null, wins: 0, losses: 0, lastSeen: -1 });
}

/**
 * The Hall of Champions, in the Crucible: one-on-one exhibitions against famous mechs from the past, one legend at a
 * time, in order. Beating one puts your name beside theirs and pays a second win's fame. PLACEHOLDER names and lore
 * until the script names them; their builds are made from their maker (fixed by `seed`), flown at ace.
 */
export interface Legend {
  id: string;
  name: string;
  mech: string;
  /** When they were famous, for the scouting panel. */
  era: string;
  maker: Exclude<MakerId, "basic">;
  seed: number;
}

export const LEGENDS: Legend[] = [
  { id: "legend:ironwidow", name: "IRON WIDOW", mech: "BLACK LACE", era: "CRUCIBLE CHAMPION, 40 YEARS AGO", maker: "kestrel", seed: 1201 },
  { id: "legend:dutch", name: "DUTCH HALLORAN", mech: "BIG BERTHA", era: "CRUCIBLE CHAMPION, 36 YEARS AGO", maker: "brannock", seed: 1902 },
  { id: "legend:aria", name: "ARIA KELL", mech: "QUICKSILVER", era: "CRUCIBLE CHAMPION, 32 YEARS AGO", maker: "calder", seed: 2303 },
  { id: "legend:monk", name: "THE MONK", mech: "STILL WATER", era: "CRUCIBLE CHAMPION, 28 YEARS AGO", maker: "bastion", seed: 3104 },
  { id: "legend:redbaron", name: "RED BARON", mech: "FURNACE KING", era: "CRUCIBLE CHAMPION, 24 YEARS AGO", maker: "redledger", seed: 3805 },
  { id: "legend:oracle", name: "ORACLE", mech: "ALL-SEEING", era: "CRUCIBLE CHAMPION, 20 YEARS AGO", maker: "lumen", seed: 4406 },
];

/** The next legend in the Hall you haven't beaten (null once you've beaten them all, or before the Crucible). */
export function nextLegend(c: Career): Legend | null {
  if (c.league !== "crucible") return null;
  return LEGENDS.find((l) => !(c.hall ?? []).includes(l.id)) ?? null;
}

const RIVAL_NAMES = ["VESPER", "OXBLOOD", "HALCYON", "BRAVURA", "PALEHORSE", "SILT", "MAGNA", "CINDERJAW"];
const PILOT_NAMES = [
  "RUST BUCKET", "HALFLIFE", "VANTAGE", "COLD OPEN", "DEADLIFT", "MAGPIE", "STATIC", "LONGSHOT", "BRICKWALL", "FERRYMAN",
  "KETTLE", "OVERPASS", "GRAVELY", "SIDEBAR", "NINEPIN", "TALLOW", "RIPCORD", "GANTRY", "SPARROW", "HEXHEAD",
];
const MECH_NAMES = ["OLD FAITHFUL", "SCRAPHEAP", "THE KETTLE", "NIGHT SHIFT", "LUCKY STRIKE", "BIG IRON", "LOW TIDE", "HAYWIRE", "SUNDAY BEST", "HARD LUCK"];

/** A fresh career: a stock Journeyman, the basic deck and a little money. With `tutorial`, the story starts at the
 *  opening scene and the scripted first bout; without, the Pit is open from the start. */
export function newCareer(slot: number, pilot: string, color: number, seed = Date.now(), tutorial = false): Career {
  const rand = mulberry32(seed);
  const makers = shuffled(MAKER_ORDER.filter((m) => m !== "circuit"), rand);
  const c: Career = {
    version: SAVE_VERSION,
    slot,
    pilot,
    color,
    created: Date.now(),
    updated: Date.now(),
    credits: 100,
    fame: 0,
    league: "pit",
    champion: false,
    frames: [{ uid: 1, frame: STARTER, mk: 1, up: { energy: 0, hp: 0 }, extra: [], slots: FRAMES[STARTER].hardpoints.map(() => null), deck: [...BASIC_DECK], bills: 0, owed: 0, name: FRAMES[STARTER].name.toUpperCase() }],
    active: 1,
    modules: [],
    nextUid: 2,
    rep: Object.fromEntries(MAKER_ORDER.map((m) => [m, 0])),
    sponsor: null,
    streak: 0,
    board: [],
    nextFight: 1,
    rivals: shuffled(RIVAL_NAMES, rand)
      .slice(0, 3)
      .map((name, i) => ({ id: `rival${i}`, name, color: 0, maker: makers[i], counter: null, wins: 0, losses: 0, lastSeen: -1 })),
    stats: freshStats(),
    pending: null,
    log: [`NOBODY KNOWS YOUR NAME YET. THE PIT AWAITS: ${LEAGUES.pit.mark} FAME GETS THE ${LEAGUES.pit.champion}'S ATTENTION.`],
    rng: seed >>> 0,
    history: [],
    bosses: {},
    story: { seen: [], tutorial: tutorial ? "fight" : "done" },
    hall: [],
  };
  refreshBoard(c);
  return c;
}

const freshStats = (): Stats => ({ fights: 0, wins: 0, losses: 0, ringouts: 0, titles: 0, makerUse: {}, earned: 0, bestHype: 0, bestRun: 0, run: 0 });

function shuffled<T>(xs: readonly T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The career's own random stream, advanced each use so the board doesn't repeat. */
function rng(c: Career): () => number {
  const r = mulberry32(c.rng);
  c.rng = (c.rng + 0x9e3779b9) >>> 0;
  return r;
}

const pick = <T>(xs: readonly T[], rand: () => number): T => xs[Math.floor(rand() * xs.length)];

export function note(c: Career, line: string): void {
  c.log.unshift(line);
  c.log.length = Math.min(c.log.length, 30);
}

// ================================================================================================ standing

export function standing(c: Career, maker: string): Standing {
  if (maker === "circuit") return "walkin";
  if (c.sponsor === maker) return "sponsor";
  const rep = c.rep[maker] ?? 0;
  return rep >= STANDING_REP.partner ? "partner" : rep >= STANDING_REP.customer ? "customer" : "walkin";
}

export const atLeast = (s: Standing, need: Standing): boolean => STANDING_ORDER.indexOf(s) >= STANDING_ORDER.indexOf(need);

/**
 * Reputation with a maker: for buying and upgrading their parts, and for each of their parts you fight with (more for
 * a win). With the standings at 100 / 250 / 500, a pilot who sticks with one maker is a CUSTOMER within a few fights,
 * a PARTNER by the end of the Regional Division, and can be sponsored in the Prime Division.
 */
export const REP_GAIN = { buy: 40, upgrade: 50, win: 20, loss: 10, salvage: 60 };

/** Reputation gained with a maker, halved with your sponsor's rival. */
export function addRep(c: Career, maker: string, n: number): number {
  if (!(maker in c.rep) || !repOpen(c)) return 0;
  const sponsorRival = c.sponsor ? MAKERS[c.sponsor].rival : null;
  const got = maker === sponsorRival ? Math.floor(n / 2) : n;
  c.rep[maker] += got;
  return got;
}

/** Makers who'd sponsor you: STANDING_REP.sponsor reputation. */
export const sponsorOffers = (c: Career): Exclude<MakerId, "basic">[] =>
  repOpen(c) ? MAKER_ORDER.filter((m) => m !== "circuit" && m !== c.sponsor && (c.rep[m] ?? 0) >= STANDING_REP.sponsor) : [];

export function acceptSponsor(c: Career, maker: Exclude<MakerId, "basic">): string | null {
  if (!sponsorOffers(c).includes(maker)) return "they haven't made an offer";
  if (c.sponsor) {
    c.rep[c.sponsor] = Math.max(0, c.rep[c.sponsor] - 100);
    note(c, `DROPPED ${MAKERS[c.sponsor].short} AS SPONSOR (-100 REP).`);
  }
  c.sponsor = maker;
  note(c, `SPONSORED BY ${MAKERS[maker].name.toUpperCase()}.`);
  return null;
}

export function dropSponsor(c: Career): void {
  if (!c.sponsor) return;
  c.rep[c.sponsor] = Math.max(0, c.rep[c.sponsor] - 100);
  note(c, `DROPPED ${MAKERS[c.sponsor].short} AS SPONSOR (-100 REP).`);
  c.sponsor = null;
}

// ================================================================================================ the hangar

export const frameOf = (c: Career, uid = c.active): OwnedFrame | undefined => c.frames.find((f) => f.uid === uid);
export const moduleOf = (c: Career, uid: number | null): OwnedModule | undefined => (uid === null ? undefined : c.modules.find((m) => m.uid === uid));

/** The frame a module is fitted to, if any. */
export function fittedIn(c: Career, moduleUid: number): OwnedFrame | undefined {
  return c.frames.find((f) => f.slots.includes(moduleUid));
}

export function loadoutOf(c: Career, uid = c.active): Loadout {
  const f = frameOf(c, uid)!;
  return {
    frame: f.frame,
    mk: f.mk,
    ...(f.up ? { up: { ...f.up } } : {}),
    ...(f.extra?.length ? { extra: [...f.extra] } : {}),
    slots: f.slots.map((u) => {
      const m = moduleOf(c, u);
      return m ? { module: m.id, mk: m.mk } : null;
    }),
    deck: [...f.deck],
    damaged: Math.min(2, f.bills),
  };
}

export function energyUsed(c: Career, f: OwnedFrame): number {
  return f.slots.reduce<number>((n, u) => {
    const m = moduleOf(c, u);
    return n + (m ? moduleEnergy(MODULES[m.id], m.mk) : 0);
  }, 0);
}

export const energyOf = (f: OwnedFrame): number => energyCapOf(f);

/** Cards a frame's modules allow. */
export const allowedFor = (c: Career, uid = c.active): Set<CardId> => allowedCards(kitOf(loadoutOf(c, uid)));

/** The fewest cards a deck may hold in a league: 8 in the Pit, then 2 more in each league after it. */
export const minDeckIn = (l: League): number => MIN_DECK + 2 * Math.max(0, LEAGUE_ORDER.indexOf(l));
/** The fewest cards the career's decks may hold now. */
export const minDeckFor = (c: Career): number => minDeckIn(c.league);

/** Tops up any deck under the league's minimum with stock cards. Returns how many the active mech's deck gained. */
export function topUpDecks(c: Career): number {
  let added = 0;
  for (const f of c.frames) {
    const before = f.deck.length;
    if (before < minDeckFor(c)) f.deck = fixDeck(f.deck, allowedFor(c, f.uid), minDeckFor(c));
    if (f.uid === c.active) added = f.deck.length - before;
  }
  return added;
}

/**
 * Fit a module (or take one out, with null). A module fitted to another frame moves here. The deck loses cards the
 * new fit no longer allows.
 */
export function equip(c: Career, frameUid: number, slot: number, moduleUid: number | null): string | null {
  const f = frameOf(c, frameUid);
  if (!f || slot < 0 || slot >= f.slots.length) return "no such slot";
  if (moduleUid !== null) {
    const m = moduleOf(c, moduleUid);
    if (!m) return "no such module";
    const def = MODULES[m.id];
    if (!fits(def, hardpointsOf(f)[slot])) return `${def.name} doesn't fit that slot`;
    if (f.slots.some((u, i) => i !== slot && u !== moduleUid && moduleOf(c, u)?.id === m.id)) return "each module can be fitted once";
    const before = f.slots[slot];
    const used = energyUsed(c, f) - (before !== null ? moduleEnergy(MODULES[moduleOf(c, before)!.id], moduleOf(c, before)!.mk) : 0) + (f.slots.includes(moduleUid) ? 0 : moduleEnergy(def, m.mk));
    if (used > energyOf(f)) return `not enough energy: ${used}/${energyOf(f)}`;
    const other = fittedIn(c, moduleUid);
    if (other) other.slots[other.slots.indexOf(moduleUid)] = null;
    if (other && other !== f) other.deck = fixDeck(other.deck, allowedFor(c, other.uid), minDeckFor(c));
  }
  const fresh = moduleUid !== null && !f.slots.includes(moduleUid);
  f.slots[slot] = moduleUid;
  const allowed = allowedFor(c, f.uid);
  f.deck = f.deck.filter((card) => allowed.has(card));
  // a part just fitted brings its cards along (two copies, one of an Instant), so it is never fitted and unused
  if (fresh) {
    const m = moduleOf(c, moduleUid)!;
    for (const card of moduleCards(MODULES[m.id], m.mk)) {
      const want = isInstant(card) ? 1 : Math.min(2, copiesAllowed(card));
      while (f.deck.filter((x) => x === card).length < want && f.deck.length < MAX_DECK) f.deck.push(card);
    }
  }
  if (f.deck.length < minDeckFor(c)) f.deck = fixDeck(f.deck, allowed, minDeckFor(c));
  return null;
}

/** Set how many copies of a card the deck holds. */
export function setCopies(c: Career, frameUid: number, card: CardId, n: number): string | null {
  const f = frameOf(c, frameUid);
  if (!f) return "no such frame";
  if (!allowedFor(c, frameUid).has(card)) return "fit the module that unlocks it first";
  n = Math.max(0, Math.min(copiesAllowed(card), Math.round(n)));
  const others = f.deck.filter((x) => x !== card);
  if (others.length + n > MAX_DECK) return `a deck holds at most ${MAX_DECK} cards`;
  f.deck = [...others, ...Array<CardId>(n).fill(card)];
  return null;
}

export const deckIssue = (c: Career, uid = c.active): string | null => deckProblem(frameOf(c, uid)!.deck, allowedFor(c, uid), minDeckFor(c));

export function setActive(c: Career, uid: number): void {
  if (frameOf(c, uid)) c.active = uid;
}

/** A mech's rough size, for the playtest's reports: Structure plus energy plus the tiers of the parts. */
export const threatOf = (l: Loadout): number =>
  kitStructure(kitOf(l), l.damaged ?? 0) + energyCapOf(l) + l.slots.reduce((n, e) => n + (e && MODULES[e.module] ? MODULES[e.module].tier : 0), 0);

/**
 * What a mech is worth in a fight, in logits: Structure (each doubling counts the same), the tiers of its fitted parts
 * and who flies it. The weights are fitted to about a thousand simulated fights by tools/grades.ts; run it again after
 * a balance change. Energy counts only through the parts it runs, so energy bought and not used doesn't make a fight
 * look softer than it is.
 */
const POWER = { structure: 1.3, tier: 0.1, pilot: { rookie: -0.65, veteran: 0, ace: 0.8 } as Record<Difficulty, number> };

export const mechPower = (l: Loadout, pilot: Difficulty = "veteran"): number =>
  POWER.structure * Math.log(Math.max(1, kitStructure(kitOf(l), l.damaged ?? 0))) +
  POWER.tier * l.slots.reduce((n, e) => n + (e && MODULES[e.module] ? MODULES[e.module].tier : 0), 0) +
  POWER.pilot[pilot];

/** Every pilot's chance is their share of the power in the fight, which holds for duels and brawls alike. */
export const chanceOf = (mine: number, rivals: number[]): number => 1 / (1 + rivals.reduce((n, p) => n + Math.exp(p - mine), 0));

/** Your chance of winning a fight, going by the mechs and their pilots. */
export const winChance = (c: Career, f: Fight): number => chanceOf(mechPower(loadoutOf(c)), f.rivals.map((r) => mechPower(r.loadout, r.difficulty)));

/** What the board calls a fight: SOFT, you should win it; EVEN, it could go either way; TOUGH, you'd be the underdog. */
export type Grade = "SOFT" | "EVEN" | "TOUGH";
export const SOFT_FROM = 0.65;
export const TOUGH_UNDER = 0.4;
export const gradeOf = (chance: number): Grade => (chance >= SOFT_FROM ? "SOFT" : chance < TOUGH_UNDER ? "TOUGH" : "EVEN");

// ================================================================================================ the shop

/** The 10% discount at Partner. */
const priceFor = (c: Career, maker: string, base: number): number => (atLeast(standing(c, maker), "partner") && maker !== "circuit" ? Math.round(base * 0.9) : base);

export interface ShopItem {
  id: string;
  price: number;
  /** Why it can't be bought yet, or null. */
  locked: string | null;
}

/** What a part is for, as the shop sorts it. */
export type Role = "attack" | "move" | "block" | "utility";
export const ROLE_ORDER: Role[] = ["attack", "move", "block", "utility"];
export const ROLE_NAMES: Record<Role, string> = { attack: "ATTACK", move: "MOVEMENT", block: "BLOCKING", utility: "UTILITY" };
// passive parts, by what they help with (a card part goes by its card's type)
const ROLE_OVERRIDES: Record<string, Role> = {
  reinforced: "block", retaliation: "block", counterweight: "block", martyr: "block", magboots: "block",
  visor: "attack", momentum: "attack", stabiliser: "attack", redlinegov: "attack", firecontrol: "attack", hydraulics: "attack", mempo: "utility", riposte: "block",
  afterburner: "move",
};

export function moduleRole(id: string): Role {
  if (ROLE_OVERRIDES[id]) return ROLE_OVERRIDES[id];
  const card = moduleCards(MODULES[id], 1)[0] ?? MODULES[id].mk2Cards?.[0];
  const cat = card ? CARDS[card].cat : null;
  return cat === "melee" || cat === "ranged" ? "attack" : cat === "move" ? "move" : cat === "defend" ? "block" : "utility";
}

/** Why a part or frame is locked by standing. In the Pit, makers aren't dealing in standing yet. */
const standingLock = (c: Career, need: Standing): string =>
  `needs ${need === "sponsor" ? "their sponsorship" : need.toUpperCase()} standing${repOpen(c) ? "" : " (from the REGIONAL DIVISION)"}`;

export function shopModules(c: Career): ShopItem[] {
  return Object.values(MODULES).map((def) => {
    const st = standing(c, def.maker);
    const locked = atLeast(st, def.standing) ? null : standingLock(c, def.standing);
    return { id: def.id, price: priceFor(c, def.maker, modulePrice(def)), locked };
  });
}

export function buyModule(c: Career, id: string): string | null {
  const item = shopModules(c).find((i) => i.id === id);
  if (!item) return "not for sale";
  if (item.locked) return item.locked;
  if (c.credits < item.price) return "not enough credits";
  c.credits -= item.price;
  c.modules.push({ uid: c.nextUid++, id, mk: 1 });
  const maker = MODULES[id].maker;
  addRep(c, maker, REP_GAIN.buy);
  note(c, `BOUGHT ${MODULES[id].name.toUpperCase()} FOR ${item.price} CR.`);
  return null;
}

// ------------------------------------------------------------------------------------------------ the cart
// Parts from the shop can be fitted before they are paid for. They sit in the cart until you pay for them all,
// or cancel, which takes them away and puts your frames back as they were.

export const cartOf = (c: Career): OwnedModule[] => c.modules.filter((m) => m.unpaid !== undefined);
export const cartTotal = (c: Career): number => cartOf(c).reduce((n, m) => n + (m.unpaid ?? 0), 0);

/** Put a part from the shop in the cart. Returns its uid, or why not. */
export function tryModule(c: Career, id: string): number | string {
  const item = shopModules(c).find((i) => i.id === id);
  if (!item) return "not for sale";
  if (item.locked) return item.locked;
  if (!cartOf(c).length) c.cartRestore = c.frames.map((f) => ({ uid: f.uid, slots: [...f.slots], deck: [...f.deck] }));
  const uid = c.nextUid++;
  c.modules.push({ uid, id, mk: 1, unpaid: item.price });
  return uid;
}

/** Take one part out of the cart (and off the mech). */
export function dropFromCart(c: Career, uid: number): string | null {
  const m = moduleOf(c, uid);
  if (!m || m.unpaid === undefined) return "that part isn't in the cart";
  const f = fittedIn(c, uid);
  if (f) equip(c, f.uid, f.slots.indexOf(uid), null);
  c.modules = c.modules.filter((x) => x.uid !== uid);
  if (!cartOf(c).length) delete c.cartRestore;
  return null;
}

/** Pay for everything in the cart. */
export function checkout(c: Career): string | null {
  const cart = cartOf(c);
  if (!cart.length) return "the cart is empty";
  const total = cartTotal(c);
  if (c.credits < total) return `not enough credits: ${total - c.credits} CR short`;
  for (const m of cart) {
    c.credits -= m.unpaid!;
    addRep(c, MODULES[m.id].maker, REP_GAIN.buy);
    note(c, `BOUGHT ${MODULES[m.id].name.toUpperCase()} FOR ${m.unpaid} CR.`);
    delete m.unpaid;
  }
  delete c.cartRestore;
  return null;
}

/** Hand back everything in the cart, and put every frame back as it was fitted before. */
export function cancelCart(c: Career): void {
  const gone = new Set(cartOf(c).map((m) => m.uid));
  c.modules = c.modules.filter((m) => !gone.has(m.uid));
  const snap = new Map((c.cartRestore ?? []).map((s) => [s.uid, s]));
  const used = new Set<number>();
  for (const f of c.frames) {
    const now = f.slots.map((u) => (u !== null && gone.has(u) ? null : u));
    const was = snap.get(f.uid);
    // the old fit comes back only if it still holds up (a part may have been sold or upgraded meanwhile)
    const hps = hardpointsOf(f);
    const ok =
      was &&
      was.slots.length === hps.length &&
      was.slots.every((u, i) => u === null || (moduleOf(c, u) && !used.has(u) && fits(MODULES[moduleOf(c, u)!.id], hps[i]))) &&
      was.slots.reduce<number>((n, u) => n + (u === null ? 0 : moduleEnergy(MODULES[moduleOf(c, u)!.id], moduleOf(c, u)!.mk)), 0) <= energyOf(f);
    f.slots = ok ? [...was.slots] : now;
    for (const u of f.slots) if (u !== null) used.add(u);
    const allowed = allowedFor(c, f.uid);
    f.deck = fixDeck((ok ? was.deck : f.deck).filter((card) => allowed.has(card)), allowed, minDeckFor(c));
  }
  // a part the old fit put back can't also stay fitted to a frame we kept as it is
  for (const f of c.frames) {
    const seen = new Set<number>();
    f.slots = f.slots.map((u) => (u !== null && seen.has(u) ? null : (u !== null && seen.add(u), u)));
  }
  delete c.cartRestore;
}

export const upgradeCost = (c: Career, m: OwnedModule): number => priceFor(c, MODULES[m.id].maker, upgradePrice(MODULES[m.id]));

/** Why a part can't go to Mk II now, or null. Circuit's stock parts need no standing. */
export function upgradeProblem(c: Career, m: OwnedModule): string | null {
  if (m.mk >= 2) return "already Mk II";
  if (m.unpaid !== undefined) return "pay for it first";
  const def = MODULES[m.id];
  if (def.maker !== "circuit" && !atLeast(standing(c, def.maker), "customer")) return `needs CUSTOMER standing with ${MAKERS[def.maker].short} (${c.rep[def.maker] ?? 0}/${STANDING_REP.customer} rep)`;
  if (c.credits < upgradeCost(c, m)) return "not enough credits";
  // Mk II costs 1 more energy on the frame it's fitted to
  const f = fittedIn(c, m.uid);
  if (f && energyUsed(c, f) + 1 > energyOf(f)) return `Mk II needs 1 more energy than ${f.name} has free`;
  return null;
}

export function upgradeModule(c: Career, uid: number): string | null {
  const m = moduleOf(c, uid);
  if (!m) return "no such module";
  const why = upgradeProblem(c, m);
  if (why) return why;
  const def = MODULES[m.id];
  const price = upgradeCost(c, m);
  const f = fittedIn(c, uid);
  c.credits -= price;
  m.mk = 2;
  // a card Mk II unlocks goes straight in the deck
  if (f) for (const card of def.mk2Cards ?? []) if (!f.deck.includes(card) && f.deck.length < MAX_DECK) f.deck.push(card);
  addRep(c, def.maker, REP_GAIN.upgrade);
  note(c, `UPGRADED ${def.name.toUpperCase()} TO MK II.`);
  return null;
}

export const sellPrice = (m: OwnedModule): number => Math.floor((modulePrice(MODULES[m.id]) + (m.mk >= 2 ? upgradePrice(MODULES[m.id]) : 0)) / 2);

export function sellModule(c: Career, uid: number): string | null {
  const m = moduleOf(c, uid);
  if (!m) return "no such module";
  if (m.unpaid !== undefined) return dropFromCart(c, uid);
  const f = fittedIn(c, uid);
  if (f) equip(c, f.uid, f.slots.indexOf(uid), null);
  c.modules = c.modules.filter((x) => x.uid !== uid);
  const p = sellPrice(m);
  c.credits += p;
  note(c, `SOLD ${MODULES[m.id].name.toUpperCase()} FOR ${p} CR.`);
  return null;
}

/** The price of the Revenant's next +1 energy or +1 Structure: each goes up with every one of its own. Null for other frames. */
export const statUpgradeCost = (f: OwnedFrame, stat: FrameStat): number | null => (FRAMES[f.frame].unique ? frameUpPrice(stat, f.up?.[stat] ?? 0) : null);

/** +1 energy or +1 Structure on the Revenant, as many times as you can pay for. */
export function upgradeStat(c: Career, uid: number, stat: FrameStat): string | null {
  const f = frameOf(c, uid);
  if (!f) return "no such frame";
  const cost = statUpgradeCost(f, stat);
  if (cost === null) return `the ${FRAMES[f.frame].name} can't be upgraded that way`;
  if (c.credits < cost) return "not enough credits";
  c.credits -= cost;
  const up = f.up ?? { energy: 0, hp: 0 };
  f.up = { ...up, [stat]: up[stat] + 1 };
  note(c, `${FRAMES[f.frame].name.toUpperCase()}: +1 ${stat === "energy" ? "ENERGY" : "STRUCTURE"}.`);
  return null;
}

/** The hardpoints the Revenant can still be given. */
export const slotsLeft = (f: OwnedFrame): Hardpoint[] => (FRAMES[f.frame].unique ? EXTRA_SLOTS.filter((h) => !f.extra?.includes(h)) : []);

/** The price of its next hardpoint, or null when it has them all. */
export const slotCost = (f: OwnedFrame): number | null => (slotsLeft(f).length ? slotPrice(f.extra?.length ?? 0) : null);

export function addSlot(c: Career, uid: number, hp: Hardpoint): string | null {
  const f = frameOf(c, uid);
  if (!f) return "no such frame";
  if (!slotsLeft(f).includes(hp)) return "that hardpoint can't be added";
  const cost = slotCost(f)!;
  if (c.credits < cost) return "not enough credits";
  c.credits -= cost;
  f.extra = [...(f.extra ?? []), hp];
  f.slots = [...f.slots, null];
  // an open cart remembers the old fit: it has the new hardpoint too, or cancelling couldn't put it back
  const was = c.cartRestore?.find((s) => s.uid === uid);
  if (was) was.slots = [...was.slots, null];
  note(c, `${FRAMES[f.frame].name.toUpperCase()}: NEW HARDPOINT.`);
  return null;
}

/** Mk II's price: frames go up one Mk, once. Null for the Revenant, which has no Mk. */
export function frameUpgradeCost(f: OwnedFrame): number | null {
  if (f.mk >= MAX_MK || FRAMES[f.frame].unique) return null;
  return frameMkPrice(FRAMES[f.frame]);
}

export function upgradeFrame(c: Career, uid: number): string | null {
  const f = frameOf(c, uid);
  if (!f) return "no such frame";
  const cost = frameUpgradeCost(f);
  if (cost === null) return FRAMES[f.frame].unique ? "it has no Mk II" : "already Mk II";
  if (c.credits < cost) return "not enough credits";
  c.credits -= cost;
  f.mk++;
  addRep(c, FRAMES[f.frame].maker, REP_GAIN.upgrade);
  note(c, `${FRAMES[f.frame].name.toUpperCase()} UPGRADED TO ${MK_NAMES[f.mk]}.`);
  return null;
}

export function repair(c: Career, uid: number): string | null {
  const f = frameOf(c, uid);
  if (!f || !f.owed) return "nothing to repair";
  if (c.credits < f.owed) return "not enough credits";
  c.credits -= f.owed;
  note(c, `PAID ${f.owed} CR OF REPAIRS.`);
  f.owed = 0;
  f.bills = 0;
  return null;
}

export function renameFrame(c: Career, uid: number, name: string): void {
  const f = frameOf(c, uid);
  if (f && name.trim()) f.name = name.trim().toUpperCase().slice(0, 14);
}

// ================================================================================================ rival builds

/** Each maker's rival personality (exported for the AI lab's career builds). */
export const PERSONA_OF: Record<string, Personality> = {
  circuit: "cautious", calder: "sniper", brannock: "brawler", lumen: "sniper", bastion: "cautious", kestrel: "edgehunter", redledger: "brawler", meridian: "cautious", hagane: "brawler",
};

/** The maker that answers each style: its rival in the maker table. */
const COUNTER: Record<string, Exclude<MakerId, "basic">> = {
  calder: "bastion", bastion: "calder", brannock: "lumen", lumen: "brannock", kestrel: "redledger", redledger: "kestrel", circuit: "kestrel", meridian: "brannock", hagane: "lumen",
};

/**
 * A legal build for a league: the maker's frame (or a Journeyman early on) at a Mk the league allows, as many of
 * the maker's parts as its energy fits (plus Circuit stock parts), and a deck built around their cards.
 */
export function makeBuild(rand: () => number, league: League, maker: Exclude<MakerId, "basic">, boost = 0): Loadout {
  const tier = LEAGUE_ORDER.indexOf(league);
  // the maker's frame for the league: Journeyman or entry, entry or line, line, line or flagship
  const frameOfTier = (t: number) => Object.values(FRAMES).find((f) => f.maker === maker && f.tier === t)?.id;
  const r = rand();
  const want = [r < 0.65 ? 0 : 1, r < 0.5 ? 1 : 2, 2, r < 0.4 ? 2 : 3][tier] + (boost && tier < 3 && r < 0.5 ? 1 : 0);
  const frameId = (want === 0 ? "journeyman" : frameOfTier(Math.min(3, want))) ?? "journeyman";
  const f = FRAMES[frameId];
  const mk2Chance = [0, 0.2, 0.6, 0.8][tier] + (boost ? 0.3 : 0);
  const mk = Math.min(MAX_MK, rand() < mk2Chance ? 2 : 1);
  // each league caps its rivals' tiers: stock and one Tier 1 part, then Tier 1 and one Tier 2, Tier 2 and one Tier 3, anything
  const topTier = Math.min(3, tier + 1);
  const oneTop = tier < 3;
  const own = shuffled(Object.values(MODULES).filter((m) => m.maker === maker && m.tier <= topTier), rand);
  const stock = shuffled(Object.values(MODULES).filter((m) => m.maker === "circuit"), rand);
  // the best part first, so a rival always shows its league's signature
  own.sort((a, b) => b.tier - a.tier);
  const energy = frameEnergy(f, mk);
  const slots: ({ module: string; mk: number } | null)[] = f.hardpoints.map(() => null);
  let used = 0;
  // the Undercard is where pilots learn: its rivals fly the stock deck and at most one cheap part (none, a third of the time)
  const maxParts = tier === 0 ? (rand() < 0.35 + 0.65 * Math.min(1, boost) ? 1 : 0) : 99;
  const pool = [...own, ...stock];
  let parts = 0, tops = 0;
  const wantMk2 = tier >= 2 ? 0.5 : tier === 1 ? 0.2 : 0;
  for (const def of pool) {
    if (parts >= maxParts) break;
    if (oneTop && def.tier === topTier && tops >= 1 && tier > 0) continue;
    const i = f.hardpoints.findIndex((h, j) => !slots[j] && fits(def, h));
    if (i < 0) continue;
    const mmk = rand() < wantMk2 && used + moduleEnergy(def, 2) <= energy ? 2 : 1;
    const e = moduleEnergy(def, mmk);
    if (used + e > energy) continue;
    slots[i] = { module: def.id, mk: mmk };
    used += e;
    parts++;
    if (def.tier === topTier) tops++;
  }
  const base: Loadout = { frame: frameId, mk, slots, deck: [] };
  const allowed = allowedCards(kitOf(base));
  // their cards first (more copies in the higher leagues), then stock cards, always with Steps to outrun the cull
  const deck: CardId[] = [];
  const copies = tier >= 2 ? 3 : 2;
  for (const card of allowed) {
    if (BASIC_CARDS.includes(card)) continue;
    const n = isInstant(card) ? Math.min(2, copies - 1) : Math.min(copies, copiesAllowed(card));
    for (let k = 0; k < n; k++) deck.push(card);
  }
  const fill: CardId[] = ["step", "step", "jab", "potshot", "step", "guard", "jab", "potshot"];
  let steps = 0;
  for (const card of fill) {
    if (deck.length >= MAX_DECK || (deck.length >= 12 && !(card === "step" && steps < 2))) continue;
    deck.push(card);
    if (card === "step") steps++;
  }
  const l: Loadout = { ...base, deck: fixDeck(deck, allowed, minDeckIn(league)) };
  return loadoutProblems(l).length ? { frame: "journeyman", mk: 1, slots: FRAMES.journeyman.hardpoints.map(() => null), deck: fixDeck(BASIC_DECK, new Set(BASIC_CARDS), minDeckIn(league)) } : l;
}

function difficultyFor(league: League, rand: () => number): Difficulty {
  const tier = LEAGUE_ORDER.indexOf(league);
  if (tier === 0) return rand() < 0.6 ? "rookie" : "veteran";
  if (tier === 1) return "veteran";
  if (tier === 2) return rand() < 0.5 ? "veteran" : "ace";
  return "ace";
}

/** The maker whose parts you've fought with most. */
export function favouriteMaker(c: Career): string | null {
  let best: string | null = null;
  let n = 0;
  for (const [m, k] of Object.entries(c.stats.makerUse)) {
    if (m !== "circuit" && k > n) {
      best = m;
      n = k;
    }
  }
  return best;
}

function rivalSpec(c: Career, rand: () => number, league: League, color: number, used: Set<string>): RivalSpec {
  const maker = pick(MAKER_ORDER.filter((m) => m !== "circuit"), rand);
  let name = pick(PILOT_NAMES, rand);
  for (let k = 0; k < 20 && used.has(name); k++) name = pick(PILOT_NAMES, rand);
  used.add(name);
  return { name, color, loadout: makeBuild(rand, league, maker), personality: PERSONA_OF[maker], difficulty: difficultyFor(league, rand), mechName: pick(MECH_NAMES, rand) };
}

function namedSpec(c: Career, r: NamedRival, rand: () => number, color: number): RivalSpec {
  const maker = r.counter ?? r.maker;
  if (r.id === CASSIAN) {
    const b = bossOf("regional");
    // the first rematch in Aurelius as it was; then rebuilt, still in Rook gold
    const loadout = r.losses === 0 && r.wins === 0 ? { ...b.loadout } : makeBuild(rand, c.league, maker, 1);
    return { name: b.name, color, loadout: { ...loadout, skin: b.id }, personality: b.personality, difficulty: "ace", rival: r.id, mechName: b.mech };
  }
  return { name: r.name, color, loadout: makeBuild(rand, c.league, maker, 1), personality: PERSONA_OF[maker], difficulty: LEAGUE_ORDER.indexOf(c.league) >= 1 ? "ace" : "veteran", rival: r.id, mechName: `${r.name}'S ${MAKERS[maker].short}` };
}

// ================================================================================================ the fight board

/** Each fight's purse is the league's usual one scaled by a step in this range (percent, steps of 5): tougher rivals pay
 *  more, softer ones less, give or take a step. */
export const PAY_RANGE = [80, 120] as const;
/** Bonus reputation for winning, with their parts fitted, a fight a maker is watching. */
export const WATCHED_REP = 30;

/** A brawl is harder to win than a duel, so it pays this much of the purse again for every rival past the first. */
export const BRAWL_PAY = 0.25;

/** The credits a fight pays for a place (1 = a win), before the crowd: the league's purse, this fight's scale, more for a brawl, half for a scrap bout. */
export function fightPay(f: Fight, place = 1): number {
  const crowd = 1 + BRAWL_PAY * Math.max(0, f.rivals.length - 1);
  return Math.round((LEAGUES[f.league].pay[Math.min(2, Math.max(1, place) - 1)] * (f.pay ?? 100)) / 100 * crowd * (f.scrap ? 0.5 : 1));
}

/** What a fight does to your fame before the crowd has its say: for a win, and for coming last (never below your league's floor). */
export function fameStakes(c: Career, f: Fight): { win: number; lose: number } {
  const L = LEAGUES[f.league];
  const loss = f.kind === "title" ? L.bossLoss : L.fameLoss * Math.min(2, c.streak + 1);
  return { win: L.fame + (c.streak > 0 ? Math.round(L.fame * COMEBACK_BONUS) : 0), lose: Math.min(loss, Math.max(0, c.fame - LEAGUES[c.league].floor)) };
}

/** Makers that can watch a fight: every one but the league's own stock parts. */
const watchers = (): Exclude<MakerId, "basic">[] => MAKER_ORDER.filter((m) => m !== "circuit");

/** Have you fitted any of this maker's parts (or are you in one of their frames)? */
export function fitsMaker(c: Career, maker: string): boolean {
  const lo = loadoutOf(c);
  return FRAMES[lo.frame]?.maker === maker || lo.slots.some((e) => !!e && MODULES[e.module]?.maker === maker);
}

export const BOARD_SIZE = 6;

const otherColors = (c: Career): number[] => [0, 1, 2, 3, 4, 5].filter((k) => k !== c.color);

function makeFight(c: Career, kind: FightKind, rand: () => number, league: League = c.league): Fight {
  const L = LEAGUES[league];
  const colors = shuffled(otherColors(c), rand);
  const used = new Set<string>([c.pilot]);
  const venue = pick(venuesFor(league), rand).id;
  const f: Fight = { id: c.nextFight++, kind, league, venue, entry: L.entry, rivals: [] };
  if (kind === "title") {
    // the champion's own mech, in their skin; the first two are beatable while you're still learning, the last two are not kind
    const b = bossOf(league);
    f.rivals = [{ name: b.name, color: colors[0], loadout: { ...b.loadout, skin: b.id }, personality: b.personality, difficulty: b.difficulty, mechName: b.mech, boss: b.id }];
    // the champion called you out: no entry fee
    f.entry = 0;
  } else if (kind === "legend") {
    const lg = nextLegend(c)!;
    f.rivals = [{ name: lg.name, color: colors[0], loadout: makeBuild(mulberry32(lg.seed), "crucible", lg.maker, 1), personality: PERSONA_OF[lg.maker], difficulty: "ace", mechName: lg.mech, legend: lg.id }];
    // an exhibition: the Hall pays the fee
    f.entry = 0;
  } else if (kind === "grudge") {
    const r = c.rivals.find((x) => x.id === CASSIAN && x.lastSeen < 0) ?? [...c.rivals].sort((a, b) => a.lastSeen - b.lastSeen)[0];
    f.rivals = [namedSpec(c, r, rand, colors[0])];
  } else if (kind === "brawl") {
    const n = rand() < 0.5 ? 2 : 3;
    f.rivals = Array.from({ length: n }, (_, i) => rivalSpec(c, rand, league, colors[i], used));
  } else f.rivals = [rivalSpec(c, rand, league, colors[0], used)];
  if (kind === "contract") {
    const makers = MAKER_ORDER.filter((m) => m !== "circuit" && atLeast(standing(c, m), "customer"));
    const maker = pick(makers, rand);
    const goal = pick<ContractGoal>(["ringout", "makercard", "flawless", "quick", "destroy"], rand);
    f.contract = { maker, goal, rep: 60 + Math.floor(rand() * 10) * 10, credits: Math.round(L.pay[0] * 0.4) };
  }
  // the purse follows the odds, and no two are quite the same (extra rivals are paid for apart, by BRAWL_PAY)
  const p = winChance(c, f);
  const odds = Math.round(3 * Math.log((1 - p) / p / f.rivals.length)) + Math.floor(rand() * 3) - 1;
  f.pay = Math.min(PAY_RANGE[1], Math.max(PAY_RANGE[0], 100 + 5 * odds));
  // a maker in the stands, once the makers are watching (a contract's maker watches their own contract)
  if (league !== "pit") f.watcher = f.contract?.maker ?? pick(watchers(), rand);
  return f;
}

export function contractText(k: Contract): string {
  const m = MAKERS[k.maker].short;
  switch (k.goal) {
    case "ringout":
      return "WIN WITH A RING-OUT";
    case "makercard":
      return `WIN PLAYING 3+ ${m} CARDS`;
    case "flawless":
      return "WIN AT FULL STRUCTURE";
    case "quick":
      return "WIN BY ROUND 5";
    case "destroy":
      return "WIN, DESTROYING EVERY RIVAL";
  }
}

/** The champion has noticed you: your fame has reached the league's mark. */
export const titleDue = (c: Career): boolean => c.fame >= LEAGUES[c.league].mark && !c.champion;

/** Fill the board back up to six fights: the title bout when it's earned, a grudge match now and then, contracts. */
export function refreshBoard(c: Career): void {
  // a new career's first bout is the only fight until it's won
  if (c.story?.tutorial === "fight") {
    if (!c.board.some((f) => f.tutorial)) c.board = [tutorialFight(c)];
    return;
  }
  c.board = c.board.filter((f) => !f.tutorial);
  const rand = rng(c);
  // you fight in one league at a time
  c.board = c.board.filter((f) => f.league === c.league && !f.below);
  const due = titleDue(c);
  if (due && !c.board.some((f) => f.kind === "title")) c.board.unshift(makeFight(c, "title", rand));
  if (!due) c.board = c.board.filter((f) => f.kind !== "title");
  // grudge matches with named rivals from the National League on (older boards lose theirs below it)
  if (!rivalsOpen(c)) c.board = c.board.filter((f) => f.kind !== "grudge");
  if (rivalsOpen(c)) ensureCassian(c);
  const cassianDue = rivalsOpen(c) && c.rivals.some((r) => r.id === CASSIAN && r.lastSeen < 0) && c.history.some((h) => h.league === c.league);
  const grudgeDue = rivalsOpen(c) && (cassianDue || (c.stats.fights >= 3 && c.stats.fights % 4 === 3)) && !c.board.some((f) => f.kind === "grudge");
  if (grudgeDue) c.board.push(makeFight(c, "grudge", rand));
  // the Hall of Champions: always one legend waiting in the Crucible, until you've beaten them all
  const legend = nextLegend(c);
  c.board = c.board.filter((f) => f.kind !== "legend" || f.rivals[0]?.legend === legend?.id);
  if (legend && !c.board.some((f) => f.kind === "legend")) c.board.push(makeFight(c, "legend", rand));
  const canContract = repOpen(c) && MAKER_ORDER.some((m) => m !== "circuit" && atLeast(standing(c, m), "customer"));
  while (c.board.length < BOARD_SIZE) {
    const contracts = c.board.filter((f) => f.kind === "contract").length;
    const roll = rand();
    const kind: FightKind = canContract && contracts < 2 && roll < 0.25 ? "contract" : roll < 0.55 ? "brawl" : "duel";
    let f = makeFight(c, kind, rand);
    // a real choice on the board: something soft and something tough among them, when the league has any to offer.
    // A brawl is hardly ever soft, and a duel with a mech of your league hardly ever tough, so look in both.
    const grade = (x: Fight) => gradeOf(winChance(c, x));
    const have = new Set(c.board.map(grade));
    const wanted = (x: Fight) => grade(x) !== "EVEN" && !have.has(grade(x));
    if (!have.has("SOFT") || !have.has("TOUGH"))
      for (let k = 0, x = f; k < 10; k++) {
        if (wanted(x)) {
          f = x;
          break;
        }
        x = makeFight(c, have.has("TOUGH") || (k % 2 === 0 && !have.has("SOFT")) ? "duel" : "brawl", rand);
      }
    c.board.push(f);
  }
  ensureScrapBout(c, rand);
}

/** Skip the tutorials: the first bout's purse is paid as if it was won, and the Pit opens. */
export function skipTutorial(c: Career): void {
  if (c.story.tutorial === "done") return;
  if (c.story.tutorial === "fight") {
    if (c.pending?.fight.tutorial) c.pending = null;
    c.credits += LEAGUES.pit.pay[0];
  }
  c.story.tutorial = "done";
  for (const id of ["ws:intro", "ws:shop", "ws:pay", "ws:fit", "ws:deck", "ws:done"]) if (!c.story.seen.includes(id)) c.story.seen.push(id);
  refreshBoard(c);
  note(c, "SKIPPED THE TUTORIALS.");
}

/** The scripted first bout: TIN CAN, one on one, in a small Pit (the match itself is built by tutorialMatch). */
export function tutorialFight(c: Career): Fight {
  const color = otherColors(c)[0];
  return {
    id: c.nextFight++,
    kind: "duel",
    league: "pit",
    venue: TUTORIAL_VENUE,
    entry: 0,
    tutorial: true,
    rivals: [{ name: TUTORIAL_RIVAL.name, mechName: TUTORIAL_RIVAL.mechName, color, loadout: structuredClone(TUTORIAL_RIVAL_LOADOUT), personality: "cautious", difficulty: "rookie", script: structuredClone(RIVAL_SCRIPT) }],
  };
}

/**
 * Never strand a broke pilot: while you can't afford any fight on the board, one ordinary fight becomes a free
 * scrap bout for half pay. It goes again once you can pay the fee.
 */
export function ensureScrapBout(c: Career, given?: () => number): void {
  if (c.story?.tutorial === "fight") return;
  const broke = c.credits < LEAGUES[c.league].entry;
  if (!broke) {
    c.board = c.board.filter((f) => !f.scrap || f.league !== c.league);
    return;
  }
  if (c.board.some((f) => f.entry <= c.credits)) return;
  let at = -1;
  for (let i = c.board.length - 1; i >= 0; i--) {
    const k = c.board[i].kind;
    if (k === "duel" || k === "brawl") {
      at = i;
      break;
    }
  }
  const rand = given ?? rng(c);
  const f = makeFight(c, rand() < 0.5 ? "duel" : "brawl", rand);
  f.entry = 0;
  f.scrap = true;
  if (at >= 0) c.board[at] = f;
  else c.board.push(f);
}

/** Can you take this fight? */
export function fightProblem(c: Career, id: number): string | null {
  const f = c.board.find((x) => x.id === id);
  if (!f) return "that fight is gone";
  if (c.pending) return "finish the fight in progress first";
  if (cartOf(c).length) return "pay for or cancel the parts in your cart first";
  if (c.credits < f.entry) return `the entry fee is ${f.entry} CR`;
  const deck = deckIssue(c);
  if (deck) return deck;
  return null;
}

/** Pay the entry fee and start: the fight is saved as pending, so it survives a closed tab. */
export function startFight(c: Career, id: number, seed = Date.now()): Fight | string {
  const why = fightProblem(c, id);
  if (why) return why;
  const f = c.board.find((x) => x.id === id)!;
  c.credits -= f.entry;
  c.pending = { fight: f, seed: seed >>> 0 };
  return f;
}

// ================================================================================================ results

export interface Salvage {
  kind: "credits" | "module" | "rep";
  credits?: number;
  module?: string;
  maker?: string;
  rep?: number;
}

export interface Rewards {
  fight: Fight;
  /** 1 for a win. */
  place: number;
  pilots: number;
  won: boolean;
  lost: boolean;
  /** A duel you both went out of together: nobody's win, nobody's loss. */
  drawn?: boolean;
  credits: number;
  /** The change in fame, crowd included, and what it was before and after. */
  fame: number;
  fameWas: number;
  fameNow: number;
  hype: HypePay;
  rep: Record<string, number>;
  bill: number;
  stipend: number;
  contract: { done: boolean; rep: number; credits: number } | null;
  promoted: League | null;
  champion: boolean;
  salvage: Salvage[];
  lines: string[];
}

/** What a fight's hype paid, for the results screen. */
export interface HypePay {
  /** The match's points, plus any for a flawless win or a comeback. */
  points: number;
  tally: HypeTally;
  /** Points for winning without a scratch, or after falling to 1 Structure. Only if you knocked someone out. */
  flawless: number;
  comeback: number;
  /** The share of the league's winning purse the crowd adds (0 to HYPE_TOP_BONUS). */
  bonus: number;
  /** The share of the league's winning fame it adds: style counts for more fame than money (0 to FAME_TOP_BONUS). */
  fameBonus: number;
  credits: number;
  fame: number;
}

/** A flawless win or a comeback is worth this many points. */
export const HYPE_FINISH = 50;
/** Points for each 1% of bonus, and the most the crowd adds. */
export const HYPE_PER_PERCENT = 5;
export const HYPE_TOP_BONUS = 0.6;
/** Fame: points for each 1% of a win's fame, and the most a stylish fight adds (a win's fame again). */
export const FAME_PER_PERCENT = 3;
export const FAME_TOP_BONUS = 1;

/** The crowd's bonus for a fight, before it is turned into credits and fame. */
export function hypeOf(t: Tally, won: boolean): HypePay {
  const tally = t.hype ?? freshHype();
  // avoiding everyone and letting them finish each other is not a show: these need a knockout of your own
  const show = won && tally.kos > 0;
  const flawless = show && t.minHp >= t.startHp ? HYPE_FINISH : 0;
  const comeback = show && t.minHp <= 1 && t.startHp > 1 ? HYPE_FINISH : 0;
  const points = tally.points + flawless + comeback;
  return {
    points, tally: { ...tally }, flawless, comeback,
    bonus: Math.min(HYPE_TOP_BONUS, Math.floor(points / HYPE_PER_PERCENT) / 100),
    fameBonus: Math.min(FAME_TOP_BONUS, Math.floor(points / FAME_PER_PERCENT) / 100),
    credits: 0, fame: 0,
  };
}

function contractDone(k: Contract, t: Tally, won: boolean, pilots: number): boolean {
  if (!won) return false;
  switch (k.goal) {
    case "ringout":
      return t.ringouts > 0;
    case "makercard":
      return t.played.filter((card) => CARDS[card]?.maker === k.maker).length >= 3;
    case "flawless":
      return t.minHp >= t.startHp;
    case "quick":
      return t.rounds <= 5;
    case "destroy":
      return t.destroyed >= pilots - 1;
  }
}

/**
 * Settle a fight: payout, fame, the crowd's bonus, reputation, repairs on a loss, the contract, a title. The crowd
 * pays a share of the league's winning purse and fame for your hype, wherever you placed; on a loss it makes up some
 * of the fame you lose. A win also offers three salvage picks; take one with takeSalvage.
 */
export function finishFight(c: Career, place: number, tally: Tally, draw = false): Rewards | null {
  const p = c.pending;
  if (!p) return null;
  const f = p.fight;
  const L = LEAGUES[f.league];
  const pilots = f.rivals.length + 1;
  const won = place === 1;
  // both down at once in a duel: a draw costs no fame and keeps your streak as it was (and a champion still owes you a bout)
  const drawn = draw && !won && pilots === 2;
  const lost = !won && !drawn && (pilots === 2 || place === pilots || f.kind === "title");
  const r: Rewards = { fight: f, place, pilots, won, lost, ...(drawn ? { drawn } : {}), credits: 0, fame: 0, fameWas: c.fame, fameNow: c.fame, hype: hypeOf(tally, won), rep: {}, bill: 0, stipend: 0, contract: null, promoted: null, champion: false, salvage: [], lines: [] };
  const rand = rng(c);
  r.credits = fightPay(f, place);
  // the crowd adds its share of what you were paid: a show is worth more when you win it
  r.hype.credits = Math.round(r.credits * r.hype.bonus);
  c.credits += r.credits + r.hype.credits;
  c.stats.earned += r.credits + r.hype.credits;
  const cheers = Math.round(L.fame * r.hype.fameBonus);
  const boss = f.kind === "title";
  if (lost) {
    c.streak++;
    // losing the title bout costs a win's fame, and you have to earn the shot again
    const loss = boss ? L.bossLoss : L.fameLoss * Math.min(2, c.streak);
    const before = c.fame;
    const floor = LEAGUES[c.league].floor;
    // a good show softens an ordinary loss, but losing never gains fame (and the crowd can't save a title bout)
    const soften = boss ? 0 : cheers;
    c.fame = Math.max(floor, before - Math.max(0, loss - soften));
    r.fame = c.fame - before;
    r.hype.fame = c.fame - Math.max(floor, before - loss);
    if (boss) r.lines.push(`${L.champion} SENDS YOU BACK DOWN THE CARD. EARN ${fameText(L.mark)} FAME FOR ANOTHER SHOT.`);
    else if (c.stats.losses === 0) r.lines.push("EVERY PILOT LOSES SOME. WIN THE NEXT ONE AND THE CROWD PAYS EXTRA FOR THE COMEBACK.");
    const fr = frameOf(c)!;
    if (f.league === "pit") r.lines.push("MAGS VEY'S CREW PATCHED YOU UP FOR FREE.");
    else {
      fr.bills++;
      fr.owed += L.bill;
      r.bill = L.bill;
    }
  } else {
    // the crowd loves a comeback: the first win after a loss
    const comeback = won && c.streak > 0 ? Math.round(L.fame * COMEBACK_BONUS) : 0;
    if (won) c.streak = 0;
    const share = place === 1 ? 1 : drawn ? 0 : place === 2 ? 0.5 : place === 3 ? 0.25 : 0;
    if (drawn) r.lines.push(boss ? `NO DECISION. ${L.champion} STILL OWES YOU A BOUT.` : "YOU BOTH WENT DOWN AT ONCE. NO WIN, NO LOSS, NO FAME LOST.");
    const base = Math.round(L.fame * share) + comeback;
    if (comeback) r.lines.push(`A COMEBACK! THE CROWD ADDS ${fameText(comeback)} FAME.`);
    // the crowd pays for style in proportion to where you placed
    const style = Math.round(cheers * Math.max(share, 0.25));
    r.fame = base + style;
    r.hype.fame = style;
    c.fame += r.fame;
    if (!boss && c.fame >= L.mark && c.fame - r.fame < L.mark && !c.champion) r.lines.push(`${L.champion} HAS NOTICED YOU. THE TITLE BOUT IS ON THE BOARD.`);
  }
  // reputation: every module you fought with
  const lo = loadoutOf(c);
  for (const e of lo.slots) {
    if (!e) continue;
    const maker = MODULES[e.module].maker;
    const got = addRep(c, maker, won ? REP_GAIN.win : REP_GAIN.loss);
    r.rep[maker] = (r.rep[maker] ?? 0) + got;
    c.stats.makerUse[maker] = (c.stats.makerUse[maker] ?? 0) + 1;
  }
  // the maker in the stands likes a win on their parts
  if (won && f.watcher && fitsMaker(c, f.watcher)) {
    const got = addRep(c, f.watcher, WATCHED_REP);
    if (got) {
      r.rep[f.watcher] = (r.rep[f.watcher] ?? 0) + got;
      r.lines.push(`${MAKERS[f.watcher].short} WAS WATCHING. THEY LIKED WHAT THEIR PARTS DID: +${got} REP.`);
    }
  }
  if (c.sponsor) {
    r.stipend = 50;
    c.credits += 50;
    c.stats.earned += 50;
  }
  if (f.contract) {
    const done = contractDone(f.contract, tally, won, pilots);
    r.contract = { done, rep: done ? f.contract.rep : 0, credits: done ? f.contract.credits : 0 };
    if (done) {
      c.credits += f.contract.credits;
      c.stats.earned += f.contract.credits;
      const got = addRep(c, f.contract.maker, f.contract.rep);
      r.rep[f.contract.maker] = (r.rep[f.contract.maker] ?? 0) + got;
    }
  }
  // the Hall of Champions: beat a legend and the crowd pays you twice
  const lg = f.kind === "legend" && won ? LEGENDS.find((x) => x.id === f.rivals[0]?.legend) : undefined;
  if (lg && !c.hall.includes(lg.id)) {
    c.hall.push(lg.id);
    c.fame += L.fame;
    r.fame += L.fame;
    r.lines.push(`YOU BEAT ${lg.name}. YOUR NAME GOES UP IN THE HALL OF CHAMPIONS (${c.hall.length}/${LEGENDS.length}).`);
  }
  // named rivals remember
  for (const rs of f.rivals) {
    const nr = rs.rival ? c.rivals.find((x) => x.id === rs.rival) : undefined;
    if (!nr) continue;
    nr.lastSeen = c.stats.fights;
    if (won) {
      nr.losses++;
      const fav = favouriteMaker(c);
      nr.counter = fav ? COUNTER[fav] : null;
      r.lines.push(`${nr.name} WILL BE BACK${nr.counter ? `, BUILT ON ${MAKERS[nr.counter].short} PARTS` : ""}.`);
    } else if (!drawn) nr.wins++;
  }
  r.fameNow = c.fame;
  c.stats.fights++;
  if (won) c.stats.wins++;
  if (lost) c.stats.losses++;
  c.stats.ringouts += tally.ringouts;
  c.stats.run = won ? c.stats.run + 1 : 0;
  c.stats.bestRun = Math.max(c.stats.bestRun, c.stats.run);
  c.stats.bestHype = Math.max(c.stats.bestHype, r.hype.points);
  if (boss) {
    const rec = (c.bosses[f.league] ??= { tries: 0 });
    rec.tries++;
    if (won && rec.beatenAt === undefined) rec.beatenAt = c.stats.fights;
  }
  if (won && boss) {
    c.stats.titles++;
    const next = nextLeague(f.league);
    if (next) {
      c.league = next;
      r.promoted = next;
      r.lines.push(`${L.champion} IS BEATEN. ON TO ${LEAGUES[next].name}.`);
      const added = topUpDecks(c);
      r.lines.push(`DECKS NEED ${minDeckFor(c)} CARDS HERE.${added ? ` ${added} STOCK CARD${added > 1 ? "S" : ""} ADDED TO YOURS.` : ""}`);
    } else if (!c.champion) {
      c.champion = true;
      c.champAt = c.stats.fights;
      r.champion = true;
      r.lines.push("CHAMPION OF THE WORLD.");
    }
    r.lines.push(`${bossOf(f.league).mech} UNLOCKED FOR MULTIPLAYER.`);
    // Mags Vey hands the Pit on with a part off her own mech (the story's scene says so)
    if (f.league === "pit") {
      c.modules.push({ uid: c.nextUid++, id: MAGS_GIFT, mk: 1 });
      r.lines.push(`MAGS VEY GAVE YOU HER ${MODULES[MAGS_GIFT].name.toUpperCase()}. IT'S IN YOUR PARTS.`);
    }
  }
  c.history.push({ fame: c.fame, league: f.league, kind: f.kind, place, won, hype: r.hype.points, ...(drawn ? { drawn } : {}) });
  if (c.history.length > HISTORY_MAX) c.history.splice(0, c.history.length - HISTORY_MAX);
  if (won) {
    // salvage: credits, a part off a beaten rival, or reputation with a maker you fought
    const fitted = f.rivals.flatMap((rs) => rs.loadout.slots.filter((e): e is { module: string; mk: number } => !!e).map((e) => e.module));
    const makers = [...new Set(fitted.map((id) => MODULES[id].maker).filter((m) => m !== "circuit"))];
    // stock parts are free in the shop, so only bought parts are worth salvaging
    const parts = fitted.filter((id) => modulePrice(MODULES[id]) > 0);
    const part = parts.length ? pick(parts, rand) : null;
    r.salvage.push({ kind: "credits", credits: salvageCredits(L.pay[0], part) });
    if (part) r.salvage.push({ kind: "module", module: part });
    if (makers.length && repOpen(c)) r.salvage.push({ kind: "rep", maker: pick(makers, rand), rep: REP_GAIN.salvage });
  }
  note(c, `${won ? "WON" : lost ? "LOST" : drawn ? "DREW" : `PLACED ${place}${["", "ST", "ND", "RD"][place] ?? "TH"}`} ${f.kind === "title" ? "THE TITLE BOUT" : `A ${f.kind.toUpperCase()}`} AT ${(VENUES[f.venue]?.name ?? f.venue).toUpperCase()}. ${r.credits + r.hype.credits} CR, ${r.fame >= 0 ? "+" : ""}${fameText(r.fame)} FAME, ${r.hype.points} HYPE.`);
  c.board = c.board.filter((x) => x.id !== f.id);
  c.pending = null;
  // the first bout won: on to the workshop
  if (f.tutorial && c.story.tutorial === "fight") c.story.tutorial = "workshop";
  refreshBoard(c);
  return r;
}

/** The part Mags Vey gives you when you beat her: off her own Junkyard Dog. */
export const MAGS_GIFT = "allin";

/** Fights kept in the history (endless mode goes on forever). */
export const HISTORY_MAX = 1000;

// ================================================================================================ the champion

/** The champions you've beaten: their mechs are yours to fly in multiplayer. */
export const bossesBeaten = (c: Career): Boss[] => BOSSES.filter((b) => c.bosses[b.league]?.beatenAt !== undefined);

/** Par for the career: about the fewest fights a sharp pilot needs to win the Crucible. */
export const PAR_FIGHTS = 30;

export interface Score {
  /** Fights it took to win the Crucible. */
  fights: number;
  points: number;
  grade: "S" | "A" | "B" | "C" | "D";
}

/** The career's score: how few fights it took to become world champion. */
export function scoreOf(c: Career): Score | null {
  if (c.champAt === undefined) return null;
  const n = c.champAt;
  // par scores 100,000; every fight over par costs a little less than the last
  const points = Math.round(100_000 * Math.min(1.5, PAR_FIGHTS / Math.max(1, n)));
  const grade = n <= PAR_FIGHTS ? "S" : n <= PAR_FIGHTS * 1.35 ? "A" : n <= PAR_FIGHTS * 1.8 ? "B" : n <= PAR_FIGHTS * 2.5 ? "C" : "D";
  return { fights: n, points, grade };
}

/** The scrap pick's share of the part on offer's shop price: always more than the part sells for (half its price),
 * and less than buying it costs (even with the Partner discount), so neither pick can be turned into the other at a profit. */
export const SCRAP_SHARE: [number, number] = [0.6, 0.8];

/** The credits salvage pick: 40% of the league's winning purse, pulled into the SCRAP_SHARE band of the part on offer. */
export function salvageCredits(purse: number, part: string | null): number {
  const base = Math.round(purse * 0.4);
  if (!part) return base;
  const price = modulePrice(MODULES[part]);
  const lo = Math.ceil((price * SCRAP_SHARE[0]) / 10) * 10;
  const hi = Math.floor((price * SCRAP_SHARE[1]) / 10) * 10;
  return Math.min(hi, Math.max(lo, base));
}

export function takeSalvage(c: Career, s: Salvage): void {
  if (s.kind === "credits" && s.credits) {
    c.credits += s.credits;
    c.stats.earned += s.credits;
  }
  if (s.kind === "module" && s.module && MODULES[s.module]) {
    c.modules.push({ uid: c.nextUid++, id: s.module, mk: 1 });
    note(c, `SALVAGED ${MODULES[s.module].name.toUpperCase()}.`);
  }
  if (s.kind === "rep" && s.maker) addRep(c, s.maker, s.rep ?? REP_GAIN.salvage);
}

/** Walk away from a fight in progress: it counts as a loss. */
export function forfeit(c: Career): Rewards | null {
  if (!c.pending) return null;
  const t = c.pending.tally ?? { ringouts: 0, destroyed: 0, minHp: 0, startHp: 1, rounds: 0, played: [] };
  // the crowd doesn't pay for a walk-out
  return finishFight(c, c.pending.fight.rivals.length + 1, { ...t, hype: undefined });
}

/** Where you finished: 1 for a win; mechs that went out at the same moment as you count as finishing ahead. */
export function placeOf(p: PendingFight): number {
  const you = p.you ?? "";
  if (p.outcome?.winner === you && !p.outcome.draw) return 1;
  const pilots = p.fight.rivals.length + 1;
  const groups = p.elims ?? [];
  const k = groups.findIndex((g) => g.includes(you));
  // still standing but beaten on Structure at the bell
  if (k < 0) return 2;
  return pilots - groups.slice(0, k).reduce((n, g) => n + g.length, 0);
}

/** Did the last two go out together? In a duel that's a draw (see finishFight). */
export const wasDraw = (p: PendingFight): boolean => !!p.outcome?.draw;

/** Where everyone starts in a fight: fixed when it goes up on the board, so the scouting map can show it. */
export const startTurn = (f: Fight): number => (f.tutorial ? 0 : hashString(`${f.id}:${f.venue}`) % 997);

/** The local room for a fight: every seat, build and venue fixed in advance. */
export function fightSetup(c: Career, p: PendingFight) {
  const f = p.fight;
  const fr = frameOf(c)!;
  return {
    settings: { mode: "cards" as const, venue: f.venue, garage: "open" as const },
    bots: f.rivals.map((r) => ({ name: r.name, color: r.color, build: "garage", loadout: r.loadout, mechName: r.mechName, personality: r.personality, difficulty: r.difficulty, script: r.script })),
    you: { color: c.color, loadout: loadoutOf(c), mechName: fr.name },
    autostart: true,
    seed: p.seed,
    turn: startTurn(f),
    evenOut: true,
    resume: p.match,
  };
}

// ================================================================================================ saving

/** Turns a career's old Journeyman into the Revenant: the same hardpoints, with a Mk II kept as an energy upgrade. */
function toStarter(f: OwnedFrame): void {
  f.frame = STARTER;
  f.up ??= { energy: f.mk >= 2 ? 1 : 0, hp: 0 };
  f.extra ??= [];
  f.mk = 1;
  if (f.name === "STOCK JOURNEYMAN" || f.name === "JOURNEYMAN") f.name = FRAMES[STARTER].name.toUpperCase();
}

/** Brings an older save up to date. Throws if it can't be read. */
export function migrate(raw: unknown): Career {
  const x = raw as Partial<Career> | null;
  if (!x || typeof x !== "object" || typeof x.version !== "number" || !Array.isArray(x.frames)) throw new Error("not a career save");
  if (x.version > SAVE_VERSION) throw new Error("this save is from a newer version of the game");
  const c = x as Career;
  // Parts the catalogue no longer has are dropped, so balance changes never break a save.
  c.modules = c.modules.filter((m) => MODULES[m.id]);
  for (const f of c.frames) {
    // careers used to start in a Journeyman, and could buy others: the Journeyman is the Revenant now, the rest stay
    if (!FRAMES[f.frame]) f.frame = "journeyman";
    if (f.frame === "journeyman") toStarter(f);
    else if (!FRAMES[f.frame].unique) {
      // a preview of the game had these upgrade step by step: its first energy step was the Mk II
      f.mk ??= f.up?.energy ? 2 : 1;
      delete f.up;
      delete f.extra;
    }
    const hp = hardpointsOf(f);
    // parts go back in a hardpoint that fits them (frames' hardpoints change with balance passes): their own slot
    // first, then any that fits, then a GENERIC one; a part with nowhere to go comes off
    const had = (f.slots ?? []).filter((u): u is number => u !== null && u !== undefined && !!moduleOf(c, u));
    const slots: (number | null)[] = hp.map(() => null);
    (f.slots ?? []).forEach((u, i) => {
      if (u !== null && u !== undefined && had.includes(u) && i < hp.length && hp[i] !== "generic" && fits(MODULES[moduleOf(c, u)!.id], hp[i])) slots[i] = u;
    });
    for (const u of had) {
      if (slots.includes(u)) continue;
      const def = MODULES[moduleOf(c, u)!.id];
      let i = hp.findIndex((h, j) => slots[j] === null && h !== "generic" && fits(def, h));
      if (i < 0) i = hp.findIndex((h, j) => slots[j] === null && fits(def, h));
      if (i >= 0) slots[i] = u;
    }
    f.slots = slots;
    // a frame whose energy went down (or whose parts now cost more) sheds parts, last slot first, until they fit
    for (let i = f.slots.length - 1; i >= 0 && energyUsed(c, f) > energyOf(f); i--) f.slots[i] = null;
  }
  // v1 -> v2: Dash, Swipe, Missile and Brace became Circuit parts, and Step, Jab, Potshot and Guard the stock deck
  if (x.version < 2) migrateBasics(c);
  // v2 -> v3: the leagues became The Pit, Regional, National and The Crucible, with fame ten times over each
  if (x.version < 3) migrateLeagues(c);
  // frames now go to Mk II once: anything above comes down, and the old Mk III-V upgrades are refunded
  const OLD_MK_PRICE = [0, 0, 300, 500, 800, 1200];
  let refund = 0;
  for (const f of c.frames)
    if (f.mk > MAX_MK) {
      for (let k = MAX_MK + 1; k <= Math.min(5, f.mk); k++) refund += Math.round(OLD_MK_PRICE[k] * (FRAMES[f.frame].trait === "workhorse" ? 0.75 : 1));
      f.mk = MAX_MK;
      for (let i = f.slots.length - 1; i >= 0 && energyUsed(c, f) > energyOf(f); i--) f.slots[i] = null;
    }
  if (refund) {
    c.credits += refund;
    note(c, `FRAMES NOW STOP AT MK II. REFUNDED ${refund} CR FOR THE MKS ABOVE.`);
  }
  for (const f of c.frames) f.deck = fixDeck(f.deck.filter((card) => CARDS[card]), allowedFor(c, f.uid), minDeckFor(c));
  // a cart left open when the game closed: hand the parts back
  if (c.modules.some((m) => m.unpaid !== undefined) || c.cartRestore) cancelCart(c);
  if (!frameOf(c)) c.active = c.frames[0].uid;
  for (const m of MAKER_ORDER) c.rep[m] ??= 0;
  c.history ??= [];
  c.bosses ??= {};
  c.stats = { ...freshStats(), ...c.stats };
  // v3 -> v4: the story. A career already under way skips the tutorials and the scenes it's past
  c.story ??= { seen: storyPast(c), tutorial: "done" };
  c.hall ??= [];
  c.version = SAVE_VERSION;
  return c;
}

/** The scenes a career from before the story has already lived through: the tutorials, and every league it has left. */
function storyPast(c: Career): string[] {
  const seen = ["opening", "league:pit:intro"];
  for (const l of LEAGUE_ORDER) {
    if (c.bosses[l]?.beatenAt === undefined) break;
    seen.push(`league:${l}:intro`, `league:${l}:midway`, `league:${l}:challenge`, `league:${l}:end`, "rep:makers");
  }
  if (c.champion) seen.push("finale");
  return seen;
}

/** v2 leagues and their fame marks, to carry an old career's fame over to the new scale. */
const OLD_LEAGUES: Record<string, { to: League; floor: number; mark: number }> = {
  undercard: { to: "pit", floor: 0, mark: 150 },
  regional: { to: "regional", floor: 150, mark: 450 },
  prime: { to: "national", floor: 450, mark: 1000 },
  crucible: { to: "crucible", floor: 1000, mark: 1800 },
};

function migrateLeagues(c: Career): void {
  const old = OLD_LEAGUES[c.league as string] ?? OLD_LEAGUES.undercard;
  const L = LEAGUES[old.to];
  // the same distance from the league's floor to its mark, on the new scale
  const frac = (c.fame - old.floor) / (old.mark - old.floor);
  c.fame = Math.max(L.floor, Math.round(L.floor + frac * (L.mark - L.floor)));
  c.league = old.to;
  c.bosses = {};
  for (const l of LEAGUE_ORDER.slice(0, LEAGUE_ORDER.indexOf(old.to))) c.bosses[l] = { tries: 1, beatenAt: 0 };
  if (c.champion) {
    c.bosses.crucible = { tries: 1, beatenAt: 0 };
    c.champAt = c.stats.fights;
    c.finaleSeen = true;
  }
  c.history = [];
  c.stats = { ...freshStats(), ...c.stats };
  const fix = (f: Fight) => (f.league = (OLD_LEAGUES[f.league as string]?.to ?? f.league) as League);
  if (c.pending) fix(c.pending.fight);
  // a fresh board: the old one had fights from the league below, and title bouts against the old champions
  c.board = [];
  refreshBoard(c);
  topUpDecks(c);
  note(c, `THE LEAGUES HAVE BEEN REORGANISED. YOU FIGHT IN ${L.name} WITH ${fameText(c.fame)} FAME.`);
}

/** The old basic cards: the part that now carries each, and the stock card that takes its place. */
const OLD_BASICS: Record<CardId, [string, CardId]> = { dash: ["jumpjets", "step"], swipe: ["armblade", "jab"], missile: ["missilepod", "potshot"], brace: ["bracingstruts", "guard"] };

/** A v1 save: give the pilot the parts that carry the old basics they used, fit them where they go, and swap the rest for stock cards. */
function migrateBasics(c: Career): void {
  const used = new Map<CardId, number>();
  for (const f of c.frames) for (const card of f.deck) if (OLD_BASICS[card]) used.set(card, (used.get(card) ?? 0) + 1);
  const given: string[] = [];
  const active = frameOf(c) ?? c.frames[0];
  for (const [card] of [...used].sort((a, b) => b[1] - a[1])) {
    const id = OLD_BASICS[card][0];
    let m = c.modules.find((o) => o.id === id);
    if (!m) {
      m = { uid: c.nextUid++, id, mk: 1 };
      c.modules.push(m);
      given.push(MODULES[id].name.toUpperCase());
    }
    if (fittedIn(c, m.uid)) continue;
    const f = active;
    const i = hardpointsOf(f).findIndex((h, j) => f.slots[j] === null && fits(MODULES[id], h));
    if (i >= 0 && energyUsed(c, f) + moduleEnergy(MODULES[id], 1) <= energyOf(f)) f.slots[i] = m.uid;
  }
  for (const f of c.frames) {
    const allowed = allowedFor(c, f.uid);
    f.deck = f.deck.map((card) => (allowed.has(card) || !OLD_BASICS[card] ? card : OLD_BASICS[card][1]));
  }
  if (given.length) note(c, `NEW STOCK DECK. CIRCUIT SENT YOUR OLD BASICS AS PARTS: ${given.join(", ")}.`);
}

export function serialize(c: Career): string {
  c.updated = Date.now();
  return JSON.stringify(c);
}

export function load(text: string): Career {
  return migrate(JSON.parse(text));
}

const CODE_PREFIX = "HPC1:";

/** The save as a text code: a backup, and how a career moves between devices. */
export function exportCode(c: Career): string {
  const bytes = new TextEncoder().encode(serialize(c));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return CODE_PREFIX + btoa(bin);
}

export function importCode(code: string, slot: number): Career {
  const s = code.trim();
  if (!s.startsWith(CODE_PREFIX)) throw new Error("that isn't a HARDPOINT save code");
  const bin = atob(s.slice(CODE_PREFIX.length));
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  const c = load(new TextDecoder().decode(bytes));
  c.slot = slot;
  return c;
}

/** One line for a save slot. */
export function summary(c: Career): string {
  return `${c.pilot}  ${c.champion ? "WORLD CHAMPION" : LEAGUES[c.league].name}  ${fameText(c.fame)} FAME  ${c.credits} CR`;
}

export { frameStructure, hashString };
