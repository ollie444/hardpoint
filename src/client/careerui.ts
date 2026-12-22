// The career screens: save slots, the hangar, the shop, the makers, the fight board with scouting, and the results.
// Drawn immediate-mode on the match canvas; every rule lives in src/career, this file only shows it and calls it.

import {
  bossesBeaten,
  LEGENDS,
  scoreOf,
  titleDue,
  PAR_FIGHTS,
  fameText,
  favouriteMaker,
  type Career,
  type Fight,
  type Rewards,
  type OwnedModule,
  type Tally,
  LEAGUES,
  SAVE_SLOTS,
  newCareer,
  load,
  serialize,
  exportCode,
  importCode,
  summary,
  standing,
  frameOf,
  moduleOf,
  fittedIn,
  loadoutOf,
  energyUsed,
  energyOf,
  allowedFor,
  equip,
  setCopies,
  deckIssue,
  minDeckFor,
  setActive,
  shopModules,
  tryModule,
  dropFromCart,
  checkout,
  cancelCart,
  cartOf,
  cartTotal,
  statUpgradeCost,
  upgradeStat,
  slotCost,
  addSlot,
  STARTER,
  upgradeModule,
  upgradeCost,
  upgradeProblem,
  sellModule,
  sellPrice,
  upgradeFrame,
  frameUpgradeCost,
  repair,
  renameFrame,
  sponsorOffers,
  acceptSponsor,
  dropSponsor,
  contractText,
  startTurn,
  fightProblem,
  startFight,
  finishFight,
  takeSalvage,
  forfeit,
  placeOf,
  wasDraw,
  fightSetup,
  HYPE_PER_PERCENT,
  HYPE_TOP_BONUS,
  nextLeague,
  moduleRole,
  ROLE_ORDER,
  ROLE_NAMES,
  type Role,
  ensureScrapBout,
  skipTutorial,
  repOpen,
  fightPay,
  fameStakes,
  threatRatio,
  gradeOf,
  type Grade,
  BRAWL_PAY,
  fitsMaker,
  WATCHED_REP,
} from "../career/career";
import { tutorialMatch, TUTORIAL_ON, TUTORIAL_RIVAL } from "../story/tutorial";
import { hubScene, fightScene, finaleScenes, markSeen, markBeat, sceneVars, seen } from "../story/story";
import { botSeatId } from "../net/room";
import { drawCoach, drawPointer, forTouch } from "./cutscene";
import { faceOf } from "./portraits";
import { PILOT_LOOKS, setPilotLook } from "../story/script";
import {
  type CardId,
  type MatchState,
  type Resolution,
  type MakerId,
  CARDS,
  FRAMES,
  MODULES,
  MAKERS,
  MAKER_ORDER,
  STANDING_NAMES,
  STANDING_REP,
  STANDING_ORDER,
  hardpointsOf,
  frameTitle,
  EXTRA_SLOTS,
  type FrameStat,
  type Hardpoint,
  VENUES,
  cardRules,
  radiusFor,
  startingSpots,
  frameLines,
  type Hex,
  key,
  hexesWithin,
  venueLayout,
  kitOf,
  kitStructure,
  cardLevel,
  hardpointType,
  moduleCards,
  moduleEnergy,
  MAX_DECK,
  MAX_COPIES,
  cardAp,
  garageProblems,
  fits,
  type Loadout,
  copiesAllowed,
  hypeLines,
} from "../engine";
import type { RoomSetup } from "../net/room";
import { PILOT_COLORS } from "../net/protocol";
import type { View, Rect } from "./view";
import { inRect } from "./view";
import { type UI, C, drawIcon } from "./ui";
import { drawText, measure, wrap } from "./gfx/font";
import { mechSprite, drawInBay, drawPortrait } from "./scene";
import { anchorsFor, type Look } from "./gfx/mechart";
import { PARAMS } from "./gfx/sprites";
import { drawLogo, iconOf, TYPE_COLORS, typeOf, gem, cardMini, MW, MH } from "./cardart";
import { drawDeckGrid, deckOrder } from "./deckgrid";
import { type CareerStore, LocalCareerStore } from "./careerstore";
import { type Tip, drawTip, moduleTip, upgradeTip, cardTip, frameTip, textTip, bolts, pips, MANY_PIPS, tag, roleIcon, ENERGY, TIER_COLOR, ROLE_COLOR, ROLE_ICON, SLOT_NAMES, clip, makerColor, scrollBar, scrollBarW } from "./careerwidgets";
import { sfx } from "./audio";
import { load as lsLoad, save as lsSave } from "./store";
import { BOSSES, bossOf, frameTag, LEAGUE_ORDER, type League } from "../engine";

/** Champions beaten on this device, so their mechs stay unlocked if the career that beat them is deleted. */
const UNLOCKS_KEY = "hp.unlocks";
/** A dev override for testing the hangar: "all" or "none". */
export const UNLOCKS_DEV_KEY = "hp.unlocks.dev";
const LEAGUE_COLOR: Record<League, string> = { pit: "#c06a2a", regional: "#d6a944", national: "#e2dbc6", crucible: "#9a4dff" };

export interface CareerHost {
  view: View;
  ui: UI;
  time(): number;
  playerId: string;
  defaultName: string;
  editText(r: Rect, initial: string, max: number, done: (v: string) => void, placeholder?: string): void;
  /** Run a fight in a local room; the hooks see every round. */
  fight(setup: RoomSetup, pilot: string, hooks: { onPlanning(m: MatchState): void; onResolved(r: Resolution): void }): void;
  exit(): void;
  /** Play a story scene over the screen. */
  story(id: string, vars: Record<string, string>, done?: () => void): void;
  /** A story scene is playing (or waiting to). */
  storyBusy(): boolean;
}

/** The workshop tutorial, step by step: what's on screen and in the save says which step you're at. */
type WsStep = "intro" | "shop" | "pay" | "fit" | "deck" | "edit" | "done";
const WS_SCENE: Record<WsStep, string | null> = { intro: "ws:intro", shop: "ws:shop", pay: "ws:pay", fit: "ws:fit", deck: "ws:deck", edit: null, done: "ws:done" };

type Page = "slots" | "new" | "hub" | "results" | "finale";
/** The hub's home, and the screens its cards open. */
type Tab = "home" | "workshop" | "makers" | "fights" | "log";

/** A part being dragged in the workshop: from the shop, a spare, or off a hardpoint. */
interface Drag {
  kind: "shop" | "part" | "fitted";
  id: string;
  uid?: number;
  sx: number;
  sy: number;
  /** It became a drag (the pointer moved); until then a release is a click. */
  live: boolean;
}

const WORKSHOP = "#9d8cff";

const SLOT_LABEL: Record<string, string> = { head: "HEAD", chassis: "CHASSIS", back: "BACK", armL: "ARM L", armR: "ARM R", legs: "LEGS", generic: "GENERIC" };
const kindLabel = (f: { kind: string; scrap?: boolean; below?: boolean; league?: string }): string =>
  f.scrap ? "SCRAP BOUT" : f.below ? `${KIND_LABEL[f.kind]} (${f.league?.toUpperCase()}, HALF FAME)` : KIND_LABEL[f.kind];
const KIND_LABEL: Record<string, string> = { duel: "DUEL", brawl: "BRAWL", contract: "CONTRACT", grudge: "GRUDGE MATCH", title: "TITLE BOUT", legend: "HALL OF CHAMPIONS" };
const KIND_COLOR: Record<string, string> = { duel: "#33c4ff", brawl: "#ff8c2e", contract: "#5bff8a", grudge: "#d15cff", title: C.gold, legend: "#ffe9a0" };
const GRADE_COLOR: Record<Grade, string> = { SOFT: "#5bff8a", EVEN: C.gold, TOUGH: C.hazard };
/** Who you'd be fighting; the ones who remember you are marked. */
const versus = (f: Fight): string => f.rivals.map((x) => (x.rival ? `${x.name} (RIVAL)` : x.name)).join(", ");
const DIFF_LABEL: Record<string, string> = { rookie: "ROOKIE", veteran: "VETERAN", ace: "ACE" };
const ordinal = (n: number): string => `${n}${["TH", "ST", "ND", "RD"][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10] ?? "TH"}`;

export class CareerUI {
  page: Page = "slots";
  tab: Tab = "home";
  career: Career | null = null;
  slot = 1;
  private toastText = "";
  private toastAt = -10;
  private confirm = "";
  private confirmAt = -9;
  private newName = "";
  private newLook: "f" | "m" = "f";
  /** Hangar: the hardpoint being fitted. */
  private fitting: number | null = null;
  /** Shop: which shelf. */
  private shelf: string = "all";
  /** The shop shelf to go back to from the deck, your parts or frames. */
  private shopShelf = "all";
  /** The right side's tab last frame: leaving the deck marks its new cards as seen. */
  private lastTab = "shop";
  /** Parts' cards you've looked at on the deck tab: the rest are new, and glow. */
  private seenCards = new Set<CardId>();
  private deckScroll = { off: 0 };
  /** On a phone, the shop's shelves (by type and maker) are folded behind one button. */
  private shelvesOpen = false;
  /** The deck as it was last frame, to notice cards a part put in it. */
  private deckWas = "";
  private deckPulse = { at: -9, text: "", ids: new Set<CardId>() };
  /** Fight board: the fight being scouted. */
  private scout: number | null = null;
  private rewards: Rewards | null = null;
  private salvaged = false;
  private resumeAsk = false;
  /** The tooltip for whatever the pointer is over this frame; on touch, the last thing tapped. */
  private tip: Tip | null = null;
  private pinned: { tip: Tip; x: number; y: number } | null = null;
  /** Shop: the slot filter. */
  private slotFilter = "any";
  /** Scroll offsets (in rows) of the scrolling lists, by list. */
  private scroll: Record<string, number> = {};
  private bad: Record<number, boolean> = {};
  /** Hangar: the hardpoint row under the pointer (last frame's, so the mech view can mark it). */
  private hoverHp: number | null = null;
  private hoverNext: number | null = null;
  /** Workshop: the part being dragged, where it can go this frame, and the mech's side of the screen. */
  private drag: Drag | null = null;
  private drops: { r: Rect; slot: number | "mech" | "cart" }[] = [];
  private mechArea: Rect | null = null;
  /** Workshop: shopping for this hardpoint (its price buttons fit there). */
  private shopFor: number | null = null;
  /** Leaving the workshop with unpaid parts: where to, once they're settled. */
  private leaveAsk: Tab | "exit" | null = null;
  /** A fight picked while the mech is damaged: repair first, or fight as it is. */
  private repairAsk: number | null = null;

  /** Where saves live: this browser, or the game server for Discord players. */
  store: CareerStore = new LocalCareerStore();
  /** Parsed saves, by slot, while their text is unchanged (the slots page reads them every frame). */
  private parsed = new Map<number, { raw: string; c: Career | null }>();
  /** Where things were drawn this frame, by name: the tutorials point at them. */
  private marks = new Map<string, Rect>();
  /** The workshop tutorial: the deck as it stood once the new part was fitted, to see it edited. */
  private wsDeckBase: string | null = null;
  private lastProblem = "";

  constructor(private h: CareerHost) {}

  // ------------------------------------------------------------------------------------------ saves

  /** A slot's save, for showing. Use fresh() for one to play. */
  read(slot: number): Career | null {
    const raw = this.store.get(slot);
    if (!raw) return null;
    const hit = this.parsed.get(slot);
    if (hit && hit.raw === raw) return hit.c;
    const c = this.fresh(slot, raw);
    this.parsed.set(slot, { raw, c });
    return c;
  }

  private fresh(slot: number, raw = this.store.get(slot)): Career | null {
    if (!raw) return null;
    try {
      const c = load(raw);
      c.slot = slot;
      this.bad[slot] = false;
      return c;
    } catch {
      // never overwrite a save we can't read: keep it aside
      this.store.keepBad(slot, raw);
      this.bad[slot] = true;
      return null;
    }
  }

  /** The champions' mechs your careers (or this device) have unlocked for multiplayer, by build id. */
  unlockedBosses(): Set<string> {
    const dev = lsLoad(UNLOCKS_DEV_KEY);
    if (dev === "all") return new Set(BOSSES.map((b) => b.id));
    if (dev === "none") return new Set();
    const out = new Set<string>();
    try {
      for (const id of JSON.parse(lsLoad(UNLOCKS_KEY) ?? "[]") as string[]) if (BOSSES.some((b) => b.id === id)) out.add(id);
    } catch {
      /* a bad key unlocks nothing */
    }
    if (this.store.state === "ready") for (let s = 1; s <= SAVE_SLOTS; s++) for (const b of bossesBeaten(this.read(s) ?? ({ bosses: {} } as Career))) out.add(b.id);
    return out;
  }

  /** Remember the champions this career has beaten on this device. */
  private keepUnlocks(c: Career): void {
    const have = new Set<string>();
    try {
      for (const id of JSON.parse(lsLoad(UNLOCKS_KEY) ?? "[]") as string[]) have.add(id);
    } catch {
      /* start again */
    }
    const n = have.size;
    for (const b of bossesBeaten(c)) have.add(b.id);
    if (have.size !== n) lsSave(UNLOCKS_KEY, JSON.stringify([...have]));
  }

  /** Mechs from your careers that an Open Garage with these caps allows (damage doesn't come along). */
  garageMechs(mkCap: number, energyCap: number, tierCap = 3): { name: string; pilot: string; loadout: Loadout }[] {
    if (this.store.state !== "ready") return [];
    const out: { name: string; pilot: string; loadout: Loadout }[] = [];
    for (let s = 1; s <= SAVE_SLOTS; s++) {
      const c = this.read(s);
      for (const f of c?.frames ?? []) {
        const l = loadoutOf(c!, f.uid);
        delete l.damaged;
        if (!garageProblems(l, mkCap, energyCap, tierCap).length) out.push({ name: f.name, pilot: c!.pilot, loadout: l });
      }
    }
    return out;
  }

  persist(): void {
    if (!this.career) return;
    this.keepUnlocks(this.career);
    // spending can leave you short of every fee: then a scrap bout appears
    if (!this.career.pending) ensureScrapBout(this.career);
    this.store.set(this.career.slot, serialize(this.career));
  }

  open(): void {
    this.page = "slots";
    this.confirm = "";
  }

  private enter(c: Career): void {
    // the player's mech is always red in a career, and their lines show the pilot they picked
    c.color = 0;
    setPilotLook(c.look);
    // with the tutorials off (TUTORIAL_ON), a save still in one skips it (and is paid the first bout's prize, as SKIP does)
    if (!TUTORIAL_ON && c.story.tutorial !== "done") {
      skipTutorial(c);
      this.store.set(c.slot, serialize(c));
    }
    this.career = c;
    this.slot = c.slot;
    this.page = "hub";
    this.tab = c.pending ? "fights" : "home";
    this.fitting = null;
    this.leaveAsk = null;
    this.drag = null;
    this.scout = null;
    this.resumeAsk = !!c.pending;
    // a fight that ended while the tab was closed: settle it now
    if (c.pending?.outcome) this.settle();
    // crowned, but the champion's screen never showed (the tab closed on the results)
    else if (c.champion && !c.finaleSeen && c.champAt !== undefined) this.page = "finale";
  }

  private toast(text: string): void {
    this.toastText = text.toUpperCase();
    this.toastAt = this.h.time();
  }

  /** Run a career action: an error becomes a toast, success saves. */
  private act(fn: () => string | null | void): boolean {
    const err = fn();
    if (typeof err === "string") {
      this.toast(err);
      sfx.clank();
      return false;
    }
    this.persist();
    return true;
  }

  // ------------------------------------------------------------------------------------------ fights

  private begin(id: number): void {
    const c = this.career!;
    const f = startFight(c, id, (Math.random() * 2 ** 32) >>> 0);
    if (typeof f === "string") return this.toast(f);
    const l = loadoutOf(c);
    const hp = kitStructure(kitOf(l), l.damaged ?? 0);
    c.pending!.you = this.h.playerId;
    c.pending!.tally = { ringouts: 0, destroyed: 0, minHp: hp, startHp: hp, rounds: 0, played: [] };
    c.pending!.elims = [];
    // the first bout is scripted: its match is laid out in advance
    if (f.tutorial) c.pending!.match = tutorialMatch(this.h.playerId, botSeatId(0, f.rivals[0].name), l);
    this.persist();
    this.launch();
  }

  /** Into the arena: a new fight, or the saved one from the start of its round. */
  private launch(): void {
    const c = this.career!;
    const p = c.pending!;
    p.you = this.h.playerId;
    this.resumeAsk = false;
    this.scout = null;
    this.h.fight(fightSetup(c, p) as RoomSetup, c.pilot, {
      onPlanning: (m) => {
        if (c.pending !== p) return;
        p.match = structuredClone(m);
        const me = m.mechs.find((x) => x.id === p.you);
        if (me && p.tally) p.tally.minHp = Math.min(p.tally.minHp, me.hp);
        this.persist();
      },
      onResolved: (r) => {
        if (c.pending !== p || !p.tally) return;
        const t: Tally = p.tally;
        for (const e of r.events) {
          if (e.t !== "elim") continue;
          (p.elims ??= []).push(e.elims.map((x) => x.id));
          for (const x of e.elims) {
            if (x.id === p.you) continue;
            if (x.cause === "ringout") t.ringouts++;
            else t.destroyed++;
          }
        }
        const me = r.after.mechs.find((x) => x.id === p.you);
        t.rounds = r.before.round;
        if (me) {
          t.minHp = Math.min(t.minHp, Math.max(0, me.hp));
          t.played = me.played.map((x) => x.card);
          if (me.hype) t.hype = { ...me.hype };
        }
        if (r.after.over) {
          p.outcome = { winner: r.after.winner, draw: r.after.draw };
          p.match = undefined;
        }
        this.persist();
      },
    });
  }

  // ------------------------------------------------------------------------------------------ the story

  /** Is the fight in progress the scripted first bout? */
  inTutorialFight(): boolean {
    return !!this.career?.pending?.fight.tutorial;
  }

  /** The story's scene for this moment of a career fight (marked as played), or null. */
  fightBeat(m: MatchState): string | null {
    const c = this.career;
    if (!c) return null;
    const id = fightScene(c, m);
    if (!id) return null;
    markBeat(c, id);
    this.persist();
    return id;
  }

  sceneVars(id: string): Record<string, string> {
    const c = this.career;
    return c ? sceneVars(c, id, frameOf(c)?.name ?? "") : {};
  }

  /** Something drawn on the career screens this frame, by name, for a story line to point at. */
  pointAt(name: string): Rect | null {
    return this.marks.get(name) ?? null;
  }

  private mark(name: string, r: Rect): void {
    this.marks.set(name, { ...r });
  }

  /** Why a tab can't be opened yet (the tutorials, the Pit's makers), or null. */
  private lockOf(to: Tab): string | null {
    const c = this.career;
    if (!c || to === "home") return null;
    const t = c.story.tutorial;
    if (t === "fight" && to !== "fights") return "win your first fight first";
    if (t === "workshop" && to === "fights") return "finish up in the workshop first";
    if (to === "makers" && !repOpen(c)) return "the makers deal with you from the Regional League";
    return null;
  }

  /** The workshop tutorial's step. */
  private wsStep(c: Career): WsStep {
    const f = frameOf(c)!;
    const sig = [...f.deck].sort().join(",");
    const fitted = f.slots.some((u) => {
      const m = moduleOf(c, u);
      return !!m && m.unpaid === undefined;
    });
    if (fitted && !cartOf(c).length) {
      this.wsDeckBase ??= sig;
      if (sig !== this.wsDeckBase) return "done";
      if (this.tab !== "workshop") return "intro";
      return this.shelf === "deck" && this.fitting === null ? "edit" : "deck";
    }
    this.wsDeckBase = null;
    if (this.tab !== "workshop") return "intro";
    if (cartOf(c).length) return "pay";
    return c.modules.length ? "fit" : "shop";
  }

  /** The scene due on the career screens now, if any. */
  private dueScene(c: Career): string | null {
    if (this.page === "finale") return finaleScenes(c)[0] ?? null;
    if (this.page !== "hub" || this.resumeAsk) return null;
    if (c.story.tutorial === "workshop") {
      const step = this.wsStep(c);
      const id = WS_SCENE[step];
      if (step === "done" && id && seen(c, id)) {
        c.story.tutorial = "done";
        this.persist();
        return hubScene(c);
      }
      return id && !seen(c, id) ? id : null;
    }
    if (this.tab === "makers" && repOpen(c) && !seen(c, "rep:makers")) return "rep:makers";
    return hubScene(c);
  }

  /** What the coach says on the hub during the tutorials, and what it points at. */
  private coachNow(c: Career): { text: string; at: Rect | null } | null {
    const t = c.story.tutorial;
    if (t === "fight") {
      if (c.pending) return null;
      if (this.tab === "home") return { text: "YOUR FIRST FIGHT IS ON THE BOARD. OPEN FIGHTS.", at: this.pointAt("fights") };
      if (this.tab !== "fights") return { text: "BACK TO THE HUB.", at: this.pointAt("hub") };
      if (this.scout === null) return { text: "CLICK THE FIGHT TO SCOUT IT.", at: this.pointAt("row") };
      return { text: `THAT'S ${TUTORIAL_RIVAL.name}, A PIT REGULAR. PRESS FIGHT.`, at: this.pointAt("fight") };
    }
    if (t !== "workshop") return null;
    const step = this.wsStep(c);
    if (step === "intro") return this.tab === "home" ? { text: "OPEN THE WORKSHOP.", at: this.pointAt("workshop") } : { text: "BACK TO THE HUB, THEN THE WORKSHOP.", at: this.pointAt("hub") };
    if (step === "shop") return { text: "DRAG A PART YOU CAN AFFORD ONTO YOUR MECH, OR PRESS ITS PRICE.", at: this.pointAt("shop") };
    if (step === "pay") return { text: "PAY FOR IT.", at: this.pointAt("pay") };
    if (step === "fit") return { text: "DRAG YOUR NEW PART ONTO A HARDPOINT (IT'S UNDER YOUR PARTS).", at: this.pointAt("hardpoints") };
    if (step === "deck") return { text: "PRESS EDIT ON YOUR DECK.", at: this.pointAt("deck") };
    if (step === "edit") return { text: "PUT A CARD IN OR TAKE ONE OUT.", at: this.pointAt("shop") };
    return null;
  }

  /** What the tutorial is about to ask for on the career screens: a scene's text box keeps off it. */
  nextTarget(): Rect | null {
    const c = this.career;
    return c && this.page === "hub" ? (this.coachNow(c)?.at ?? null) : null;
  }

  /** Every frame on the career screens: play the scene that's due, or coach the tutorial step. */
  private storyTick(): void {
    const c = this.career;
    if (!c || (this.page !== "hub" && this.page !== "finale")) return;
    if (!this.h.storyBusy()) {
      const id = this.dueScene(c);
      if (id) {
        markSeen(c, id);
        this.persist();
        this.h.story(id, this.sceneVars(id));
        return;
      }
    }
    if (this.h.storyBusy() || this.page !== "hub" || this.resumeAsk || this.leaveAsk !== null || this.repairAsk !== null) return;
    const coach = this.coachNow(c);
    if (!coach) return;
    const t = this.h.time();
    if (coach.at) drawPointer(this.ctx, coach.at, t);
    const { W, H, portrait } = this.h.view.layout;
    // along the bottom (centred, else to one side of what it points at), else just above that, else up top
    drawCoach(this.ctx, this.ui, W, this.h.view.touch ? forTouch(coach.text) : coach.text, t, (w, h) => {
      const y = H - h - (portrait ? 14 : 4);
      const above: [number, number][] = coach.at && coach.at.y > H * 0.6 ? [[W / 2 - w / 2, coach.at.y - h - 20]] : [];
      return [[W / 2 - w / 2, y], [W - w - 6, y], [6, y], ...above, [W / 2 - w / 2, 40]];
    }, coach.at);
  }

  /** The match is over and its replay has played: take the rewards. */
  matchOver(): void {
    if (this.career?.pending?.outcome) this.settle();
    else this.page = "hub";
  }

  /** Back from a fight before it ended: it stays saved, ready to resume. */
  leftFight(): void {
    this.page = "hub";
    this.tab = "fights";
    this.resumeAsk = !!this.career?.pending;
  }

  /** The champion's screen: the fame chart, the title bouts, the score. */
  showFinale(): void {
    if (!this.career) return;
    this.page = "finale";
    this.resumeAsk = false;
  }

  /** Show a fight's results (the dev commands settle fights without playing them). */
  showResults(r: Rewards): void {
    this.rewards = r;
    this.salvaged = this.takeOnly(r);
    this.page = "results";
    this.resumeAsk = false;
  }

  /** Nothing to pick from: scrap on its own goes straight in the bank. True when there's no choice left to make. */
  private takeOnly(r: Rewards): boolean {
    if (r.salvage.length === 1 && r.salvage[0].kind === "credits") {
      takeSalvage(this.career!, r.salvage[0]);
      this.persist();
      return true;
    }
    return r.salvage.length === 0;
  }

  private settle(): void {
    const c = this.career!;
    const p = c.pending!;
    const place = placeOf(p);
    const r = finishFight(c, place, p.tally ?? { ringouts: 0, destroyed: 0, minHp: 0, startHp: 1, rounds: 0, played: [] }, wasDraw(p));
    this.persist();
    if (!r) return;
    this.rewards = r;
    this.salvaged = this.takeOnly(r);
    this.page = "results";
    this.resumeAsk = false;
    if (r.won) sfx.win();
  }

  // ------------------------------------------------------------------------------------------ drawing

  /** How much of what's behind the career screens shows through: the hub's hangar more than the backdrop match. */
  veil = 0.88;

  draw(): void {
    const { W, H } = this.h.view.layout, ctx = this.h.view.ctx;
    ctx.globalAlpha = this.veil;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    this.tip = null;
    this.marks.clear();
    const ptr = this.h.view.pointer;
    if (ptr.pressed) this.pinned = null;
    // a press on a part turns into a drag once the pointer moves
    if (this.drag && !this.drag.live && ptr.down && Math.abs(ptr.x - this.drag.sx) + Math.abs(ptr.y - this.drag.sy) > 4) this.drag.live = true;
    this.drops = [];
    // a save that didn't reach the server: say so once
    if (this.store.problem !== this.lastProblem) {
      this.lastProblem = this.store.problem;
      if (this.lastProblem && this.page !== "slots") this.toast(`not saved: ${this.lastProblem}`);
    }
    if (this.page === "slots") this.drawSlots();
    else if (this.page === "new") this.drawNew();
    else if (this.page === "results") this.drawResults();
    else if (this.page === "finale") this.drawFinale();
    else this.drawHub();
    if (this.drag?.live && this.career && this.page === "hub" && this.tab === "workshop") {
      this.tip = null;
      this.drawGhost();
      if (ptr.released) this.finishDrag();
    }
    if (ptr.released || !ptr.down) this.drag = null;
    this.storyTick();
    this.drawToast();
    const { W: w, H: h } = this.h.view.layout, p = this.h.view.pointer;
    if (this.tip && p.inside) drawTip(ctx, this.tip, p.x, p.y, w, h);
    else if (this.pinned) drawTip(ctx, this.pinned.tip, this.pinned.x, this.pinned.y, w, h);
  }

  /** Over r: show this tip by the pointer. A tap on touch pins it until the next tap. */
  /** After the first win, until the first upgrade: point at the UP buttons. */
  private upgradeNudge(): boolean {
    const c = this.career;
    return !!c && c.stats.wins >= 1 && !c.modules.some((m) => m.mk >= 2) && c.modules.some((m) => m.unpaid === undefined && !upgradeProblem(c, m));
  }

  /** A press that spends a lot asks first: the first one arms it, a second within a few seconds does it. */
  private sure(key: string): boolean {
    if (this.asked(key)) {
      this.confirm = "";
      return true;
    }
    this.confirm = key;
    this.confirmAt = this.h.time();
    return false;
  }

  /** Was this pressed once, a moment ago? Its button says SURE? */
  private asked(key: string): boolean {
    return this.confirm === key && this.h.time() - this.confirmAt < 4;
  }

  /** What you'd say for "click" on this screen. */
  private get tap(): string {
    return this.h.view.touch ? "TAP" : "CLICK";
  }

  private hint(r: Rect, tip: () => Tip): void {
    if (this.drag?.live) return;
    if (this.ui.hover(r)) this.tip = tip();
    else if (this.ui.clicked(r) && !this.h.view.pointer.inside) {
      const p = this.h.view.pointer;
      this.pinned = { tip: tip(), x: p.x, y: p.y };
    }
  }

  /** A list that scrolls (mouse wheel, or drag the bar on the right) when it has more rows than fit. */
  private list<T>(key: string, P: Rect, items: T[], rh: number, drawRow: (item: T, r: Rect) => void): void {
    const n = Math.max(1, Math.floor((P.h + 2) / rh));
    const max = Math.max(0, items.length - n);
    const p = this.h.view.pointer;
    let off = Math.min(this.scroll[key] ?? 0, max);
    if (p.wheel && inRect(P, p.x, p.y)) off += Math.sign(p.wheel) * Math.max(1, Math.round(Math.abs(p.wheel) / 60));
    off = Math.max(0, Math.min(max, off));
    off = scrollBar(this.ctx, this.h.view, this.ui, { ...P, h: n * rh - 2 }, off, n, items.length);
    this.scroll[key] = off;
    const w = max ? P.w - scrollBarW(this.h.view) : P.w;
    items.slice(off, off + n).forEach((it, i) => drawRow(it, { x: P.x, y: P.y + i * rh, w, h: rh - 2 }));
    if (off < max) {
      // (pressing it pages on)
      const more = `${items.length - off - n} MORE`, mw = measure(more, "mini");
      const mr = { x: P.x + w - mw - 6, y: P.y + n * rh - 3, w: mw + 6, h: 9 };
      drawText(this.ctx, more, mr.x + 3, P.y + n * rh - 1, this.ui.hover(mr) ? C.gold : C.faint, { font: "mini" });
      if (this.ui.hover(mr)) this.ui.hot = true;
      if (this.ui.clicked(mr)) this.scroll[key] = Math.min(max, off + n - 1);
    }
  }

  private get ctx(): CanvasRenderingContext2D {
    return this.h.view.ctx;
  }

  private get ui(): UI {
    return this.h.ui;
  }

  private drawToast(): void {
    const age = this.h.time() - this.toastAt;
    if (age > 2.6 || !this.toastText) return;
    const { W } = this.h.view.layout, ctx = this.ctx;
    const text = clip(this.toastText, W - 40);
    const w = measure(text, "mini") + 20;
    // under the top bar: the bottom of the screen is where the mechanic talks and the buttons are
    const y = 37;
    ctx.globalAlpha = Math.min(1, (2.6 - age) * 3);
    this.ui.panel({ x: Math.round(W / 2 - w / 2), y, w, h: 14 }, C.hazard, C.ink);
    drawText(ctx, text, W / 2, y + 5, "#ffffff", { font: "mini", align: "center" });
    ctx.globalAlpha = 1;
  }

  private header(title: string): void {
    const { W } = this.h.view.layout, ctx = this.ctx;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, 16);
    ctx.fillStyle = C.edge;
    ctx.fillRect(0, 16, W, 1);
    drawText(ctx, title, 6, 4, "#ffffff");
  }

  /** A row that lights up under the pointer; true when clicked. */
  private row(r: Rect, selected = false, accent?: string): boolean {
    const ctx = this.ctx;
    const hover = this.ui.hover(r);
    ctx.fillStyle = selected ? "#2a2450" : hover ? C.panel2 : C.panel;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    if (accent) {
      ctx.fillStyle = accent;
      ctx.fillRect(r.x, r.y, 2, r.h);
    }
    if (hover) this.ui.hot = true;
    const hit = this.ui.clicked(r);
    if (hit) sfx.click();
    return hit;
  }

  private bar(x: number, y: number, w: number, frac: number, color: string, h = 3): void {
    const ctx = this.ctx;
    ctx.fillStyle = "#221e33";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, frac))), h);
  }

  private pips(x: number, y: number, n: number, of: number, color: string): void {
    pips(this.ctx, x, y, n, of, color);
  }

  // ------------------------------------------------------------------------------------------ slots

  private drawSlots(): void {
    const { W, H } = this.h.view.layout, ctx = this.ctx;
    this.header("CAREER // SAVE SLOTS");
    const bw = Math.min(360, W - 16), x = Math.round(W / 2 - bw / 2);
    let y = 30;
    y += 4;
    if (this.store.state !== "ready") {
      const loading = this.store.state === "loading";
      drawText(ctx, loading ? "LOADING YOUR SAVES..." : this.store.problem || "CAN'T LOAD YOUR SAVES", W / 2, y + 16, loading ? C.dim : C.hazard, { align: "center" });
      if (!loading && this.ui.button({ x: Math.round(W / 2 - 40), y: y + 32, w: 80, h: 16 }, "RETRY", { font: "mini", color: C.gold })) this.store.retry();
      if (this.ui.button({ x: Math.round(W / 2 - 40), y: y + 54, w: 80, h: 16 }, "BACK", { font: "mini" })) this.h.exit();
      return;
    }
    for (let s = 1; s <= SAVE_SLOTS; s++) {
      const c = this.read(s);
      const r: Rect = { x, y, w: bw, h: 44 };
      this.ui.panel(r, c ? PILOT_COLORS[c.color] : undefined);
      drawText(ctx, `SLOT ${s}`, x + 8, y + 5, C.faint, { font: "mini" });
      if (c) {
        drawText(ctx, c.pilot, x + 8, y + 13, "#ffffff");
        drawText(ctx, `${c.champion ? "WORLD CHAMPION" : LEAGUES[c.league].name}  ${fameText(c.fame)} FAME  ${c.credits} CR  ${c.stats.wins}-${c.stats.losses}`, x + 8, y + 24, C.dim, { font: "mini" });
        if (c.pending) drawText(ctx, "FIGHT IN PROGRESS", x + 8, y + 32, C.hazard, { font: "mini" });
      } else drawText(ctx, this.bad[s] ? "DAMAGED SAVE (KEPT ASIDE)" : "EMPTY", x + 8, y + 15, this.bad[s] ? C.hazard : C.dim);
      const by = y + 26, bh = 13;
      let bx = x + bw - 6;
      const btn = (label: string, w: number, o: { color?: string; selected?: boolean } = {}): boolean => {
        bx -= w + 4;
        return this.ui.button({ x: bx + 4, y: by, w, h: bh }, label, { font: "mini", ...o });
      };
      if (c) {
        if (btn("PLAY", 44, { color: C.gold, selected: true })) this.enter(this.fresh(s) ?? c);
        if (btn("EXPORT", 44)) this.exportSave(c, r);
        const key = `del${s}`;
        if (btn(this.confirm === key ? "SURE?" : "DELETE", 44, { color: C.hazard })) {
          if (this.confirm === key) {
            this.store.set(s, "");
            this.confirm = "";
            this.toast(`slot ${s} cleared`);
          } else this.confirm = key;
        }
      } else {
        if (btn("NEW", 44, { color: C.gold, selected: true })) {
          this.slot = s;
          this.newName = this.h.defaultName;
          this.newLook = "f";
          this.page = "new";
        }
        if (btn("IMPORT", 44))
          this.h.editText({ x: r.x + 6, y: r.y + 12, w: r.w - 12, h: 14 }, "", 200_000, (v) => {
            if (!v) return;
            try {
              const imp = importCode(v, s);
              this.store.set(s, serialize(imp));
              this.toast(`imported ${imp.pilot} into slot ${s}`);
            } catch (e) {
              this.toast(String((e as Error).message ?? e));
            }
          }, "PASTE A SAVE CODE");
      }
      y += 50;
    }
    for (const l of wrap(this.store.where, bw, "mini")) (drawText(ctx, l, W / 2, y + 2, C.faint, { font: "mini", align: "center" }), (y += 7));
    y -= 7;
    if (this.store.problem) drawText(ctx, this.store.problem, W / 2, y + 10, C.hazard, { font: "mini", align: "center" });
    if (this.ui.button({ x: Math.round(W / 2 - 40), y: Math.min(H - 22, y + 14), w: 80, h: 16 }, "BACK", { font: "mini" })) this.h.exit();
  }

  private exportSave(c: Career, r: Rect): void {
    const code = exportCode(c);
    const done = () => this.toast("save code copied to the clipboard");
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code).then(done, () => this.h.editText({ x: r.x + 6, y: r.y + 12, w: r.w - 12, h: 14 }, code, 200_000, () => {}));
    else this.h.editText({ x: r.x + 6, y: r.y + 12, w: r.w - 12, h: 14 }, code, 200_000, () => {});
  }

  private drawNew(): void {
    const { W } = this.h.view.layout, ctx = this.ctx;
    this.header(`CAREER // NEW PILOT (SLOT ${this.slot})`);
    const bw = Math.min(240, W - 20), x = Math.round(W / 2 - bw / 2);
    let y = 40;
    drawText(ctx, "CALLSIGN", x, y, C.dim, { font: "mini" });
    y += 8;
    const nameRect = { x, y, w: bw, h: 16 };
    this.ui.panel(nameRect, undefined, C.ink);
    drawText(ctx, this.newName, x + 6, y + 5, "#ffffff");
    drawText(ctx, "EDIT", x + bw - 6, y + 6, C.faint, { font: "mini", align: "right" });
    if (this.ui.hover(nameRect)) this.ui.hot = true;
    if (this.ui.clicked(nameRect))
      this.h.editText(nameRect, this.newName, 12, (v) => (this.newName = v.toUpperCase().replace(/[^A-Z0-9 \-!?.]/g, "").trim().slice(0, 12) || this.newName));
    y += 26;
    drawText(ctx, "PICK YOUR PILOT (LOOKS ONLY)", x, y, C.dim, { font: "mini" });
    y += 8;
    // the two pilots' faces, and the stock Journeyman beside them (career mechs are always red)
    const fw = 40;
    (["f", "m"] as const).forEach((look, i) => {
      const r = { x: x + i * (fw + 6), y, w: fw, h: fw };
      if (this.ui.button(r, "", { color: PILOT_COLORS[0], selected: this.newLook === look })) this.newLook = look;
      const face = faceOf(PILOT_LOOKS[look], fw - 4, fw - 4);
      if (face) ctx.drawImage(face, r.x + 2, r.y + 2);
      if (this.newLook !== look) ((ctx.fillStyle = "rgba(10, 8, 22, 0.5)"), ctx.fillRect(r.x + 2, r.y + 2, fw - 4, fw - 4));
    });
    const spr = mechSprite(0, Math.floor(this.h.time() * 2) % 2 ? "idle1" : "idle0", STARTER);
    ctx.drawImage(spr.n, Math.round(x + bw - spr.buf.w * 1.5 - 4), y + fw - spr.buf.h * 1.5, spr.buf.w * 1.5, spr.buf.h * 1.5);
    y += fw + 12;
    y += 6;
    if (this.ui.button({ x, y, w: bw, h: 18 }, "SIGN THE CONTRACT", { color: C.gold, selected: true })) {
      const c = newCareer(this.slot, this.newName || "ROOKIE", 0, Date.now(), TUTORIAL_ON);
      c.look = this.newLook;
      this.career = c;
      this.persist();
      this.enter(c);
    }
    if (this.ui.button({ x, y: y + 24, w: bw, h: 14 }, "BACK", { font: "mini", quiet: true })) this.page = "slots";
  }

  // ------------------------------------------------------------------------------------------ the hub

  private drawHub(): void {
    const c = this.career!;
    const { W, H } = this.h.view.layout, ctx = this.ctx;
    const portrait = this.h.view.layout.portrait;
    // an overlay owns the pointer: nothing under it reacts
    const resume = this.resumeAsk && !!c.pending;
    this.ui.muted = resume || this.leaveAsk !== null || this.repairAsk !== null;
    this.header(c.pilot);
    // money and fame, right-aligned
    const L = LEAGUES[c.league];
    let rx = W - 20; // the speaker (audio settings) sits in the corner
    const cr = `${c.credits} CR`;
    drawText(ctx, cr, rx, 4, C.gold, { align: "right" });
    rx -= measure(cr) + 10;
    const fameW = portrait ? 50 : 70;
    this.bar(rx - fameW, 10, fameW, c.champion ? 1 : (c.fame - L.floor) / Math.max(1, L.mark - L.floor), "#d15cff");
    drawText(ctx, c.champion ? `FAME ${fameText(c.fame)}` : `FAME ${fameText(c.fame)}/${fameText(L.mark)}`, rx, 3, "#e8b8ff", { font: "mini", align: "right" });
    if (!portrait) drawText(ctx, c.champion ? "WORLD CHAMPION: ENDLESS" : `CH.${L.chapter} ${L.name}`, rx - fameW - 10, 4, c.champion ? C.gold : C.dim, { align: "right" });
    // where you are, and the way back to the hub
    if (this.tab !== "home") {
      this.mark("hub", { x: 6, y: 20, w: 46, h: 14 });
      if (this.ui.button({ x: 6, y: 20, w: 46, h: 14 }, "< HUB", { font: "mini", color: C.gold })) this.leave("home");
      const trail = this.trail();
      let tx = 58;
      trail.forEach((t, i) => {
        const last = i === trail.length - 1;
        drawText(ctx, t, tx, 24, last ? "#ffffff" : C.dim, { font: "mini" });
        tx += measure(t, "mini") + 3;
        if (!last) (drawText(ctx, "/", tx, 24, C.faint, { font: "mini" }), (tx += 7));
      });
    }
    const exitR = portrait ? { x: W - 40, y: 20, w: 34, h: 14 } : { x: W - 72, y: 20, w: 66, h: 14 };
    if (this.ui.button(exitR, portrait ? "EXIT" : "SAVE AND EXIT", { font: "mini", quiet: true })) this.leave("exit");
    if (c.story.tutorial !== "done" && !c.pending) {
      const key = "skiptutorial";
      const sr = { x: exitR.x - 76, y: 20, w: 70, h: 14 };
      if (this.ui.button(sr, this.confirm === key ? "SURE?" : "SKIP TUTORIAL", { font: "mini", quiet: true })) {
        if (this.confirm !== key) this.confirm = key;
        else {
          this.confirm = "";
          skipTutorial(c);
          this.persist();
          this.go("home");
        }
      }
    }
    if (!this.career) return;
    const area: Rect = { x: 6, y: 40, w: W - 12, h: H - 44 };
    if (this.tab === "home") this.drawHome(area);
    else if (this.tab === "workshop") this.drawWorkshop(area);
    else if (this.tab === "makers") this.drawMakers(area);
    else if (this.tab === "fights") this.drawFights(area);
    else this.drawRecord(area);
    this.ui.muted = false;
    if (resume) this.drawResume();
    else if (this.leaveAsk !== null) this.drawLeave();
    else if (this.repairAsk !== null) this.drawRepairAsk();
  }

  /** FIGHT with a damaged frame: offer the repair first. */
  private pickFight(id: number): void {
    const f = frameOf(this.career!);
    if (f && f.bills > 0) this.repairAsk = id;
    else this.begin(id);
  }

  private drawRepairAsk(): void {
    const c = this.career!;
    const { W, H } = this.h.view.layout, ctx = this.ctx;
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 17, W, H);
    ctx.globalAlpha = 1;
    const fr = frameOf(c)!;
    const fight = c.board.find((x) => x.id === this.repairAsk);
    if (!fight) return void (this.repairAsk = null);
    const w = Math.min(260, W - 20), h = 92;
    const P = { x: Math.round(W / 2 - w / 2), y: Math.round(H / 2 - h / 2), w, h };
    this.ui.panel(P, C.hazard, "#100e1e");
    drawText(ctx, "YOUR MECH IS DAMAGED", P.x + w / 2, P.y + 8, C.hazard, { align: "center" });
    const l = loadoutOf(c);
    const kit = kitOf(l);
    const lost = kitStructure(kit) - kitStructure(kit, l.damaged ?? 0);
    const fault = Math.round(kit.faulty * 100);
    drawText(ctx, `-${lost} STRUCTURE, AND EACH PART PLAYED FAILS ${fault}% OF THE TIME.`, P.x + w / 2, P.y + 21, C.dim, { font: "mini", align: "center" });
    drawText(ctx, `REPAIRS: ${fr.owed} CR. YOU HAVE ${c.credits} CR.`, P.x + w / 2, P.y + 31, C.faint, { font: "mini", align: "center" });
    const total = fr.owed + fight.entry;
    const short = total > c.credits;
    const by = P.y + h - 44;
    if (this.ui.button({ x: P.x + 8, y: by, w: w - 16, h: 16 }, `REPAIR & FIGHT (${total} CR)`, { color: C.gold, selected: !short, disabled: short })) {
      this.repairAsk = null;
      if (this.act(() => repair(c, fr.uid))) this.begin(fight.id);
      return;
    }
    const bw = Math.floor((w - 22) / 2);
    if (this.ui.button({ x: P.x + 8, y: by + 20, w: bw, h: 16 }, "FIGHT DAMAGED", { font: "mini", color: C.hazard })) {
      this.repairAsk = null;
      this.begin(fight.id);
      return;
    }
    if (this.ui.button({ x: P.x + 14 + bw, y: by + 20, w: bw, h: 16 }, "BACK", { font: "mini" })) this.repairAsk = null;
  }

  /** The breadcrumb after HUB. */
  private trail(): string[] {
    const names: Record<Tab, string> = { home: "HUB", workshop: "WORKSHOP", makers: "MAKERS", fights: "FIGHTS", log: "RECORD" };
    const out = [names[this.tab]];
    if (this.tab === "workshop") {
      if (this.fitting !== null) out.push(`FIT ${SLOT_LABEL[hardpointsOf(frameOf(this.career!)!)[this.fitting]]}`);
      else out.push(this.shelfName());
    }
    if (this.tab === "fights" && this.scout !== null) out.push("SCOUTING");
    return out;
  }

  private shelfName(): string {
    const s = this.shelf;
    if (s === "all") return "ALL PARTS";
    if ((ROLE_ORDER as string[]).includes(s)) return `${ROLE_NAMES[s as Role]} PARTS`;
    if (s === "parts") return "YOUR PARTS";
    if (s === "deck") return "DECK";
    if (s === "upgrades") return "UPGRADES";
    return MAKERS[s as Exclude<MakerId, "basic">]?.short ?? s.toUpperCase();
  }

  /** Leave the screen you're on; parts not paid for have to be settled first. */
  private leave(to: Tab | "exit"): void {
    if (this.career && cartOf(this.career).length) {
      this.leaveAsk = to;
      return;
    }
    this.go(to);
  }

  private go(to: Tab | "exit"): void {
    const locked = to === "exit" ? null : this.lockOf(to);
    if (locked) {
      // (a locked card on the hub says why on itself)
      this.leaveAsk = null;
      if (this.tab !== "home") this.toast(locked);
      sfx.clank();
      return;
    }
    if (to !== this.tab) this.toastText = "";
    this.leaveAsk = null;
    this.fitting = null;
    this.scout = null;
    this.drag = null;
    this.shopFor = null;
    this.confirm = "";
    if (to === "exit") {
      this.persist();
      this.page = "slots";
      this.career = null;
      return;
    }
    this.tab = to;
  }

  private drawResume(): void {
    const c = this.career!;
    const { W, H } = this.h.view.layout, ctx = this.ctx;
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 17, W, H);
    ctx.globalAlpha = 1;
    const w = Math.min(260, W - 20), h = 86;
    const P = { x: Math.round(W / 2 - w / 2), y: Math.round(H / 2 - h / 2), w, h };
    this.ui.panel(P, C.hazard, "#100e1e");
    const f = c.pending!.fight;
    drawText(ctx, "FIGHT IN PROGRESS", P.x + w / 2, P.y + 8, C.hazard, { align: "center" });
    drawText(ctx, `${kindLabel(f)} AT ${VENUES[f.venue]?.name ?? f.venue}`, P.x + w / 2, P.y + 20, "#ffffff", { font: "mini", align: "center" });
    const round = c.pending!.match?.round;
    drawText(ctx, round ? `SAVED AT THE START OF ROUND ${round}` : "NOT STARTED YET", P.x + w / 2, P.y + 29, C.dim, { font: "mini", align: "center" });
    const tut = !!c.pending!.fight.tutorial;
    drawText(ctx, tut ? "YOUR FIRST BOUT. THE MECHANIC IS WAITING." : "WALKING AWAY COUNTS AS A LOSS.", P.x + w / 2, P.y + 38, C.faint, { font: "mini", align: "center" });
    const bw = Math.floor((w - 18) / 2);
    if (this.ui.button({ x: P.x + 6, y: P.y + h - 26, w: bw, h: 18 }, "RESUME", { color: C.gold, selected: true })) this.launch();
    if (tut) {
      const key = "skiptutorial";
      if (this.ui.button({ x: P.x + 12 + bw, y: P.y + h - 26, w: bw, h: 18 }, this.confirm === key ? "SURE?" : "SKIP TUTORIAL", { font: "mini" })) {
        if (this.confirm !== key) this.confirm = key;
        else {
          this.confirm = "";
          skipTutorial(c);
          this.persist();
          this.resumeAsk = false;
          this.go("home");
        }
      }
      return;
    }
    const key = "forfeit";
    if (this.ui.button({ x: P.x + 12 + bw, y: P.y + h - 26, w: bw, h: 18 }, this.confirm === key ? "SURE?" : "FORFEIT", { font: "mini", color: C.hazard })) {
      if (this.confirm !== key) this.confirm = key;
      else {
        this.confirm = "";
        const r = forfeit(c);
        this.persist();
        if (r) {
          this.rewards = r;
          this.salvaged = true;
          this.page = "results";
        }
        this.resumeAsk = false;
      }
    }
  }

  /** Leaving the workshop with parts in the cart: pay for them, or hand them back. */
  private drawLeave(): void {
    const c = this.career!;
    const { W, H } = this.h.view.layout, ctx = this.ctx;
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 17, W, H);
    ctx.globalAlpha = 1;
    const cart = cartOf(c);
    const shown = cart.slice(0, 8);
    const w = Math.min(280, W - 20), h = 92 + shown.length * 11 + (cart.length > shown.length ? 8 : 0);
    const P = { x: Math.round(W / 2 - w / 2), y: Math.round(H / 2 - h / 2), w, h };
    this.ui.panel(P, C.gold, "#100e1e");
    drawText(ctx, "PARTS NOT PAID FOR", P.x + w / 2, P.y + 8, C.gold, { align: "center" });
    drawText(ctx, "PAY FOR THEM, OR HAND THEM BACK, BEFORE YOU LEAVE.", P.x + w / 2, P.y + 19, C.dim, { font: "mini", align: "center" });
    let y = P.y + 30;
    for (const m of shown) {
      this.receiptLine({ x: P.x + 10, y, w: w - 20, h: 9 }, m, false);
      y += 11;
    }
    if (cart.length > shown.length) (drawText(ctx, `AND ${cart.length - shown.length} MORE`, P.x + 10, y, C.faint, { font: "mini" }), (y += 8));
    ctx.fillStyle = C.edge;
    ctx.fillRect(P.x + 10, y, w - 20, 1);
    const total = cartTotal(c), short = total - c.credits;
    drawText(ctx, "TOTAL", P.x + 10, y + 4, "#ffffff", { font: "mini" });
    drawText(ctx, `${total} CR`, P.x + w - 10, y + 4, C.gold, { font: "mini", align: "right" });
    drawText(ctx, short > 0 ? `YOU ARE ${short} CR SHORT` : `YOU HAVE ${c.credits} CR`, P.x + w / 2, y + 4, short > 0 ? C.hazard : C.dim, { font: "mini", align: "center" });
    const to = this.leaveAsk!;
    const by = P.y + h - 42;
    if (this.ui.button({ x: P.x + 8, y: by, w: w - 16, h: 16 }, `PAY ${total} CR AND LEAVE`, { color: C.gold, selected: short <= 0, disabled: short > 0 })) {
      if (this.pay()) this.go(to);
      return;
    }
    const bw = Math.floor((w - 20) / 2);
    if (this.ui.button({ x: P.x + 8, y: by + 20, w: bw, h: 14 }, "HAND THEM BACK", { font: "mini", color: C.hazard })) {
      cancelCart(c);
      this.persist();
      this.toast("parts handed back");
      this.go(to);
      return;
    }
    if (this.ui.button({ x: P.x + 12 + bw, y: by + 20, w: bw, h: 14 }, "KEEP SHOPPING", { font: "mini" })) this.leaveAsk = null;
  }

  // ------------------------------------------------------------------------------------------ the hub's cards

  private drawHome(A: Rect): void {
    const portrait = this.h.view.layout.portrait;
    let F: Rect, WS: Rect, MK: Rect, RC: Rect;
    if (portrait) {
      F = { x: A.x, y: A.y, w: A.w, h: Math.min(290, Math.floor(A.h * 0.42)) };
      WS = { x: A.x, y: F.y + F.h + 6, w: A.w, h: 140 };
      const y = WS.y + WS.h + 6, hw = Math.floor((A.w - 6) / 2);
      MK = { x: A.x, y, w: hw, h: Math.min(150, A.y + A.h - y) };
      RC = { x: A.x + hw + 6, y, w: A.w - hw - 6, h: MK.h };
    } else {
      F = { x: A.x, y: A.y, w: 206, h: A.h };
      const x2 = F.x + F.w + 6, w2 = A.x + A.w - x2;
      WS = { x: x2, y: A.y, w: w2, h: Math.floor(A.h * 0.52) };
      const y = WS.y + WS.h + 6, hw = Math.floor((w2 - 6) / 2);
      MK = { x: x2, y, w: hw, h: A.y + A.h - y };
      RC = { x: x2 + hw + 6, y, w: w2 - hw - 6, h: MK.h };
    }
    this.fightsCard(F);
    this.workshopCard(WS);
    this.makersCard(MK);
    this.recordCard(RC);
    this.mark("workshop", WS);
    this.mark("makers", MK);
    const cards: [Rect, Tab][] = [[F, "fights"], [WS, "workshop"], [MK, "makers"], [RC, "log"]];
    for (const [r, tab] of cards) {
      const why = this.lockOf(tab);
      if (why) this.lockOver(r, why);
    }
  }

  /** A hub card that can't be opened yet: dimmed, with a padlock and why. */
  private lockOver(r: Rect, why: string): void {
    const ctx = this.ctx;
    // the title dims; what's under it goes, so the reason can be read
    ctx.fillStyle = "#0d0b18";
    ctx.fillRect(r.x + 2, r.y + 24, r.w - 3, r.h - 25);
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = C.ink;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.globalAlpha = 1;
    const lines = wrap(why.toUpperCase(), r.w - 20, "mini");
    const y = Math.round(r.y + 12 + r.h / 2 - (lines.length * 7 + 12) / 2);
    drawIcon(ctx, "lock", Math.round(r.x + r.w / 2 - 4), y, C.dim);
    lines.forEach((l, i) => drawText(ctx, l, r.x + r.w / 2, y + 13 + i * 7, C.text, { font: "mini", align: "center" }));
  }

  /** A hub card: big title and icon; lights up under the pointer. True when clicked. */
  private card(r: Rect, accent: string, title: string, icon: string, sub: string): boolean {
    const ctx = this.ctx;
    const hover = this.ui.hover(r);
    // the hub's cards are glass over the hangar backdrop: the bay shows through, the text stays solid
    ctx.save();
    ctx.globalAlpha = this.veil < 0.88 ? 0.72 : 1;
    this.ui.panel(r, accent, hover ? "#1d1838" : C.panel);
    ctx.restore();
    if (hover) {
      this.ui.hot = true;
      ctx.fillStyle = accent;
      ctx.fillRect(r.x, r.y, r.w, 1);
      ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1);
      ctx.fillRect(r.x + r.w - 1, r.y, 1, r.h);
    }
    drawIcon(ctx, icon, r.x + 8, r.y + 6, accent, 2);
    drawText(ctx, title, r.x + 30, r.y + 6, accent, { scale: 2 });
    if (sub) drawText(ctx, sub, r.x + 30, r.y + 22, C.dim, { font: "mini" });
    const hit = this.ui.clicked(r);
    if (hit) sfx.click();
    return hit;
  }

  private fightsCard(F: Rect): void {
    const c = this.career!, ctx = this.ctx;
    const L = LEAGUES[c.league];
    const hit = this.card(F, C.gold, "FIGHTS", "fist", c.pending ? "A FIGHT IS IN PROGRESS" : "");
    let took = false;
    let y = F.y + 36;
    if (c.pending) {
      if (this.ui.button({ x: F.x + 8, y, w: F.w - 16, h: 16 }, "RESUME THE FIGHT", { font: "mini", color: C.hazard, selected: true })) {
        took = true;
        this.go("fights");
        this.resumeAsk = true;
      }
      y += 22;
    }
    const foot = 50;
    const fit = Math.max(1, Math.floor((F.y + F.h - foot - y) / 24));
    const shown = c.board.slice(0, fit);
    for (const f of shown) {
      const r = { x: F.x + 6, y, w: F.w - 12, h: 22 };
      if (this.row(r, false, KIND_COLOR[f.kind])) {
        took = true;
        this.go("fights");
        this.scout = f.id;
      }
      drawText(ctx, `${kindLabel(f)}${f.kind === "brawl" ? ` (${f.rivals.length + 1})` : ""}`, r.x + 6, r.y + 4, KIND_COLOR[f.kind], { font: "mini" });
      const g = gradeOf(threatRatio(c, f));
      drawText(ctx, g, r.x + r.w - 5, r.y + 4, GRADE_COLOR[g], { font: "mini", align: "right" });
      const pay = `WIN ${fightPay(f) + (f.contract?.credits ?? 0)} CR`;
      drawText(ctx, pay, r.x + r.w - 5, r.y + 13, C.gold, { font: "mini", align: "right" });
      drawText(ctx, clip(`VS ${versus(f)}`, r.w - 16 - measure(pay, "mini")), r.x + 6, r.y + 13, "#ffffff", { font: "mini" });
      y += 24;
    }
    if (c.board.length > shown.length) drawText(ctx, `AND ${c.board.length - shown.length} MORE`, F.x + 10, y, C.faint, { font: "mini" });
    const fy = F.y + F.h - foot + 4;
    drawText(ctx, c.champion ? "WORLD CHAMPION: ENDLESS MODE" : titleDue(c) ? `${L.champion} IS WAITING FOR YOU` : `${L.champion} NOTICES YOU AT ${fameText(L.mark)} FAME`, F.x + 8, fy, titleDue(c) ? C.gold : C.dim, { font: "mini" });
    this.bar(F.x + 8, fy + 8, F.w - 16, c.champion ? 1 : (c.fame - L.floor) / Math.max(1, L.mark - L.floor), "#d15cff");
    this.mark("fights", { x: F.x + 8, y: F.y + F.h - 28, w: F.w - 16, h: 20 });
    if (this.ui.button({ x: F.x + 8, y: F.y + F.h - 28, w: F.w - 16, h: 20 }, "PICK A FIGHT >", { color: C.gold, selected: true })) {
      took = true;
      this.go("fights");
    }
    if (hit && !took) this.go("fights");
  }

  private workshopCard(P: Rect): void {
    const c = this.career!, ctx = this.ctx;
    const f = frameOf(c)!;
    const def = FRAMES[f.frame];
    const hit = this.card(P, WORKSHOP, "WORKSHOP", "crate", "");
    const bay: Rect = { x: P.x + 8, y: P.y + 32, w: 64, h: P.h - 40 };
    this.drawMech(bay, f, null);
    const x = bay.x + bay.w + 8;
    let y = bay.y + 2;
    drawText(ctx, f.name, x, y, "#ffffff");
    y += 10;
    drawText(ctx, frameTitle(f), x, y, C.dim, { font: "mini" });
    y += 10;
    const l = loadoutOf(c, f.uid);
    drawText(ctx, "STRUCTURE", x, y, C.faint, { font: "mini" });
    this.pips(x + 42, y + 1, kitStructure(kitOf(l), l.damaged ?? 0), kitStructure(kitOf({ ...l, damaged: 0 })), f.bills ? C.hazard : "#5bff8a");
    y += 9;
    drawText(ctx, "ENERGY", x, y, C.faint, { font: "mini" });
    bolts(ctx, x + 42, y - 1, energyUsed(c, f), energyOf(f));
    y += 9;
    const why = deckIssue(c);
    drawText(ctx, "DECK", x, y, C.faint, { font: "mini" });
    drawText(ctx, why ? clip(why.toUpperCase(), P.x + P.w - 8 - x - 42) : `${f.deck.length} CARDS`, x + 42, y, why ? C.hazard : "#ffffff", { font: "mini" });
    y += 11;
    if (f.owed) (drawText(ctx, `DAMAGED: REPAIR FOR ${f.owed} CR`, x, y, C.hazard, { font: "mini" }), (y += 9));
    // what's fitted, as icons, in a second column when there's room
    const cx = P.x + P.w - 120;
    if (cx > x + 100) {
      let yy = bay.y + 2;
      f.slots.forEach((u) => {
        const m = moduleOf(c, u);
        if (!m || yy > P.y + P.h - 10) return;
        roleIcon(ctx, cx, yy - 2, moduleRole(m.id));
        drawText(ctx, clip(MODULES[m.id].name.toUpperCase(), 104), cx + 12, yy, C.text, { font: "mini" });
        yy += 10;
      });
    } else {
      const avail = shopModules(c).filter((i) => !i.locked).length;
      drawText(ctx, `${avail} PARTS FOR SALE`, x, y, C.gold, { font: "mini" });
    }
    if (hit) this.go("workshop");
  }

  private makersCard(P: Rect): void {
    const c = this.career!, ctx = this.ctx;
    const offers = sponsorOffers(c);
    const hit = this.card(P, "#2fd1c4", "MAKERS", "flag", offers.length ? "A SPONSOR WANTS YOU" : "");
    const makers = MAKER_ORDER.filter((m) => m !== "circuit").sort((a, b) => (c.rep[b] ?? 0) - (c.rep[a] ?? 0));
    let y = P.y + 34;
    for (const m of makers) {
      if (y > P.y + P.h - 14) break;
      const rep = c.rep[m] ?? 0;
      const next = STANDING_ORDER.find((s) => STANDING_REP[s] > rep);
      const prev = [...STANDING_ORDER].reverse().find((s) => STANDING_REP[s] <= rep) ?? "walkin";
      drawLogo(ctx, m, P.x + 8, y);
      drawText(ctx, MAKERS[m].short, P.x + 18, y + 1, makerColor(m), { font: "mini" });
      const st = standing(c, m);
      drawText(ctx, STANDING_NAMES[st], P.x + P.w - 8, y + 1, st === "walkin" ? C.dim : "#ffffff", { font: "mini", align: "right" });
      this.bar(P.x + 18, y + 8, P.w - 26, next ? (rep - STANDING_REP[prev]) / (STANDING_REP[next] - STANDING_REP[prev]) : 1, makerColor(m), 2);
      y += 15;
    }
    if (hit) this.go("makers");
  }

  private recordCard(P: Rect): void {
    const c = this.career!, ctx = this.ctx;
    const hit = this.card(P, "#e8b8ff", "RECORD", "trophy", "");
    let y = P.y + 34;
    drawText(ctx, `${c.stats.wins} WINS`, P.x + 8, y, "#ffffff");
    drawText(ctx, `${c.stats.losses} LOSSES`, P.x + 8 + measure(`${c.stats.wins} WINS`) + 10, y, C.dim);
    y += 12;
    drawText(ctx, `${c.stats.ringouts} RING-OUTS  ${c.stats.titles} TITLES`, P.x + 8, y, C.dim, { font: "mini" });
    y += 11;
    for (const l of wrap(c.log[0] ?? "", P.w - 16, "mini")) {
      if (y > P.y + P.h - 9) break;
      drawText(ctx, l, P.x + 8, y, C.faint, { font: "mini" });
      y += 7;
    }
    if (hit) this.go("log");
  }

  // ------------------------------------------------------------------------------------------ the workshop
  // The hangar and the shop on one screen: the mech on the left, parts on the right. Parts from the shop go in
  // the cart when you fit them (drag them onto the mech, or press their price); you pay before you leave.

  private drawWorkshop(A: Rect): void {
    const c = this.career!;
    const f = frameOf(c)!;
    const def = FRAMES[f.frame];
    const portrait = this.h.view.layout.portrait;
    this.hoverHp = this.hoverNext;
    this.hoverNext = null;
    const lw = portrait ? A.w : 190;
    const P1: Rect = { x: A.x, y: A.y, w: lw, h: 92 };
    const nhp = hardpointsOf(f).length;
    const P2: Rect = { x: A.x, y: P1.y + P1.h + 4, w: lw, h: 18 + nhp * hardpointRow(nhp) };
    const cart = cartOf(c);
    // the deck shows its cards; with parts in the cart it folds to a line so the receipt has room
    const PD: Rect = { x: A.x, y: P2.y + P2.h + 4, w: lw, h: cart.length && !portrait ? 18 : 48 };
    const y3 = PD.y + PD.h + 4;
    const P3: Rect = portrait ? { x: A.x, y: y3, w: lw, h: cart.length ? 52 + Math.min(4, cart.length) * 11 : 22 } : { x: A.x, y: y3, w: lw, h: A.y + A.h - y3 };
    const R: Rect = portrait ? { x: A.x, y: P3.y + P3.h + 4, w: A.w, h: A.y + A.h - (P3.y + P3.h + 4) } : { x: A.x + lw + 6, y: A.y, w: A.w - lw - 6, h: A.h };
    this.mechArea = portrait ? { x: A.x, y: A.y, w: A.w, h: P3.y + P3.h - A.y } : { x: A.x, y: A.y, w: lw, h: A.h };
    this.drawMechPanel(P1, f);
    this.drawHardpoints(P2, f);
    this.drawDeckPanel(PD, f);
    this.drawReceipt(P3);
    this.drawShop(R);
    this.mark("shop", R);
    this.mark("hardpoints", P2);
  }

  /** The mech as built in its bay. Marks one hardpoint, if given. */
  private drawMech(bay: Rect, f: ReturnType<typeof frameOf> & object, mark: number | null): void {
    const c = this.career!, ctx = this.ctx;
    const def = FRAMES[f.frame];
    const pose = Math.floor(this.h.time() * 2) % 2 ? "idle1" : "idle0";
    const look = this.lookOf(f);
    const spr = mechSprite(c.color, pose, look);
    this.drawBay(bay);
    const { s, dx, dy } = drawInBay(ctx, bay, spr, c.color, look);
    const hps = hardpointsOf(f);
    if (mark !== null && mark < hps.length) {
      const a = anchorsFor(f.frame, PARAMS[pose])[anchorKey(hps, mark)];
      if (a && Math.floor(this.h.time() * 4) % 2 === 0) {
        const mx = dx + a[0] * s, my = dy + a[1] * s;
        ctx.strokeStyle = C.gold;
        ctx.lineWidth = 1;
        ctx.strokeRect(mx - 4.5, my - 4.5, 10, 10);
        ctx.fillStyle = C.gold;
        ctx.fillRect(mx, my, 2, 2);
      }
    }
  }

  private drawMechPanel(P: Rect, f: ReturnType<typeof frameOf> & object): void {
    const c = this.career!, ctx = this.ctx;
    const def = FRAMES[f.frame];
    const p = this.h.view.pointer;
    this.ui.panel(P, makerColor(def.maker));
    const bay: Rect = { x: P.x + 4, y: P.y + 4, w: 74, h: P.h - 8 };
    const live = this.drag?.live ? this.drag : null;
    this.drops.push({ r: bay, slot: "mech" });
    const over = live && inRect(bay, p.x, p.y);
    const mark = over ? this.freeSlot(f, MODULES[live!.id], 1, true) : this.fitting ?? this.hoverHp;
    this.drawMech(bay, f, mark);
    if (live) {
      ctx.strokeStyle = over ? (mark !== null && this.dropVerdict(f, live, mark) === "ok" ? "#5bff8a" : C.hazard) : C.edgeLit;
      ctx.lineWidth = 1;
      ctx.strokeRect(bay.x + 0.5, bay.y + 0.5, bay.w - 1, bay.h - 1);
      if (over) {
        const v = mark === null ? "no" : this.dropVerdict(f, live!, mark);
        drawText(ctx, v === "ok" ? "DROP TO FIT" : v === "energy" ? "NO ENERGY" : "NO SLOT", bay.x + bay.w / 2, bay.y + 4, v === "ok" ? "#5bff8a" : C.hazard, { font: "mini", align: "center" });
      }
    } else this.hint(bay, () => frameTip(f.frame, { fit: f }));
    const x = bay.x + bay.w + 6, tw = P.x + P.w - 6 - x;
    let y = P.y + 6;
    drawText(ctx, clip(f.name, tw, "big"), x, y, "#ffffff");
    y += 10;
    const fn = frameTitle(f);
    drawText(ctx, fn, x, y, C.dim, { font: "mini" });
    if (!def.unique) drawLogo(ctx, def.maker, x + measure(fn, "mini") + 4, y - 1);
    y += 9;
    const l = loadoutOf(c, f.uid);
    drawText(ctx, "STRUCTURE", x, y, C.faint, { font: "mini" });
    this.pips(x + 40, y + 1, kitStructure(kitOf(l), l.damaged ?? 0), kitStructure(kitOf({ ...l, damaged: 0 })), f.bills ? C.hazard : "#5bff8a");
    y += 8;
    drawText(ctx, "ENERGY", x, y, C.faint, { font: "mini" });
    bolts(ctx, x + 40, y - 1, energyUsed(c, f), energyOf(f));
    y += 9;
    if (f.bills) drawText(ctx, `DAMAGED: ${f.owed} CR OWED`, x, y, C.hazard, { font: "mini" });
    else drawText(ctx, clip(frameTag(def).toUpperCase(), tw), x, y, "#e8b8ff", { font: "mini" });
    // the frame's own buttons, two to a row, from the bottom
    const btns: [string, { color?: string; disabled?: boolean }, () => void][] = [];
    const cost = statUpgradeCost(f) ?? frameUpgradeCost(f);
    if (cost !== null)
      btns.push(["UPGRADE >", { color: ENERGY }, () => {
        this.shelf = "upgrades";
        this.fitting = null;
        this.shopFor = null;
      }]);
    if (f.owed) btns.push([`REPAIR ${f.owed}`, { color: C.hazard, disabled: c.credits < f.owed }, () => this.act(() => repair(c, f.uid))]);
    btns.push(["RENAME", {}, () => this.h.editText({ x: P.x + 4, y: P.y + 4, w: Math.min(P.w - 8, 140), h: 14 }, f.name, 14, (v) => this.act(() => renameFrame(c, f.uid, v.toUpperCase())))]);
    if (c.frames.length > 1) {
      const i = c.frames.indexOf(f);
      btns.push([`FRAME ${i + 1}/${c.frames.length} >`, { color: C.gold }, () => {
        setActive(c, c.frames[(i + 1) % c.frames.length].uid);
        this.fitting = null;
        this.persist();
      }]);
    }
    const bw = Math.floor((tw - 3) / 2);
    const rows = Math.ceil(btns.length / 2);
    btns.forEach(([label, o, fn], i) => {
      const r = { x: x + (i % 2) * (bw + 3), y: P.y + P.h - 4 - (rows - Math.floor(i / 2)) * 14, w: bw, h: 12 };
      if (this.ui.button(r, label, { font: "mini", ...o })) fn();
    });
  }

  /** A hangar bay: back wall with gantry posts, a light from above, a striped floor edge. */
  private drawBay(r: Rect): void {
    const ctx = this.ctx;
    ctx.fillStyle = "#0b0a14";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = "#16132a";
    for (let x = r.x + 6; x < r.x + r.w; x += 14) ctx.fillRect(x, r.y, 2, r.h - 8);
    ctx.fillStyle = "#1d1936";
    for (let y = r.y + 10; y < r.y + r.h - 8; y += 18) ctx.fillRect(r.x, y, r.w, 1);
    // a cone of light from the lamp
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = "#fff2c0";
    for (let j = 0; j < r.h - 8; j++) {
      const w = Math.min(r.w, 10 + j * 0.8);
      ctx.fillRect(Math.round(r.x + r.w / 2 - w / 2), r.y + j, Math.round(w), 1);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffd23d";
    ctx.fillRect(Math.round(r.x + r.w / 2 - 5), r.y, 10, 2);
    // floor
    ctx.fillStyle = "#2a2548";
    ctx.fillRect(r.x, r.y + r.h - 8, r.w, 8);
    ctx.fillStyle = "#3a3462";
    ctx.fillRect(r.x, r.y + r.h - 8, r.w, 1);
    for (let x = 0; x < r.w; x++) {
      ctx.fillStyle = Math.floor((x + 2) / 3) % 2 ? "#ffd23d" : "#14121f";
      ctx.fillRect(r.x + x, r.y + r.h - 2, 1, 2);
    }
  }

  /** A frame as it will fight: its parts, and soot while repair bills are unpaid. */
  private lookOf(f: ReturnType<typeof frameOf> & object): Look {
    const c = this.career!;
    const hps = hardpointsOf(f);
    const fits = f.slots.flatMap((u, i) => {
      const m = moduleOf(c, u);
      return m ? [{ hp: hps[i], id: m.id, mk: m.mk }] : [];
    });
    return { frame: f.frame, fits, scorch: Math.min(2, f.bills) };
  }

  private drawHardpoints(P: Rect, f: ReturnType<typeof frameOf> & object): void {
    const c = this.career!, ctx = this.ctx;
    const def = FRAMES[f.frame];
    const p = this.h.view.pointer;
    const live = this.drag?.live ? this.drag : null;
    this.ui.panel(P, undefined, "#100e1e");
    drawText(ctx, "HARDPOINTS", P.x + 6, P.y + 5, C.dim, { font: "mini" });
    this.hint({ x: P.x, y: P.y, w: P.w, h: 14 }, () => textTip("ENERGY", [`EVERY PART NEEDS THE ENERGY SHOWN ON IT (THE BOLTS). THIS MECH MAKES ${energyOf(f)}: ${energyUsed(c, f)} USED, ${Math.max(0, energyOf(f) - energyUsed(c, f))} FREE.`, "BUY MORE UNDER UPGRADES."], ENERGY));
    if (this.upgradeNudge()) drawText(ctx, "NEW: UPGRADE A PART", P.x + 52, P.y + 5, Math.floor(this.h.time() * 2) % 2 ? C.gold : "#ffe08a", { font: "mini" });
    const used = energyUsed(c, f), cap = energyOf(f);
    if (cap <= MANY_PIPS) bolts(ctx, P.x + P.w - 6 - cap * 5 - 22, P.y + 4, used, cap, used > cap ? C.hazard : ENERGY);
    if (!this.upgradeNudge()) drawText(ctx, `${Math.max(0, cap - used)} ENERGY FREE`, P.x + P.w - 6 - (cap <= MANY_PIPS ? cap * 5 + 26 : 20), P.y + 5, C.dim, { font: "mini", align: "right" });
    drawText(ctx, `${used}/${cap}`, P.x + P.w - 6, P.y + 5, used > cap ? C.hazard : ENERGY, { font: "mini", align: "right" });
    let y = P.y + 16;
    const hps = hardpointsOf(f), pitch = hardpointRow(hps.length);
    hps.forEach((hpType, i) => {
      const r = { x: P.x + 4, y, w: P.w - 8, h: Math.min(13, pitch - 1) };
      this.drops.push({ r, slot: i });
      const m = moduleOf(c, f.slots[i]);
      const md = m && MODULES[m.id];
      if (this.row(r, this.fitting === i, md ? makerColor(md.maker) : undefined)) {
        this.fitting = this.fitting === i ? null : i;
        this.shopFor = null;
      }
      if (this.ui.hover(r)) this.hoverNext = i;
      if (m) this.dragStart(r, { kind: "fitted", id: m.id, uid: m.uid });
      const verdict = live ? this.dropVerdict(f, live, i) : null;
      if (live) {
        const ok = verdict === "ok";
        const over = inRect(r, p.x, p.y);
        ctx.strokeStyle = ok ? (over ? "#5bff8a" : "#2f7a4a") : verdict === "energy" ? (over ? C.hazard : "#5a2a2a") : "#3a2633";
        ctx.lineWidth = 1;
        ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      }
      tag(ctx, r.x + 5, r.y + 2, SLOT_LABEL[hpType], C.faint);
      const nx = r.x + 42;
      if (md && m) {
        roleIcon(ctx, nx, r.y + 2, moduleRole(m.id));
        const e = moduleEnergy(md, m.mk);
        let right = r.x + r.w - 4 - e * 5;
        bolts(ctx, right, r.y + 4, e);
        if (m.unpaid !== undefined) right -= tag(ctx, right - 26, r.y + 2, "CART", C.gold, true) + 4;
        else if (m.mk >= 2) right -= tag(ctx, right - 26, r.y + 2, "MK II", ENERGY, true) + 4;
        drawText(ctx, clip(md.name.toUpperCase(), right - nx - 16 - (m.mk < 2 && m.unpaid === undefined ? 22 : 0)), nx + 12, r.y + 4, "#ffffff", { font: "mini" });
        if (!live) this.hint(r, () => moduleTip(m.id, m.mk, { price: m.unpaid }));
        // the upgrade sits on the part itself; its tip shows the card before and after
        if (m.mk < 2 && m.unpaid === undefined && !live) {
          const why = upgradeProblem(c, m);
          const cost = upgradeCost(c, m);
          const ur = { x: right - 24, y: r.y + 1, w: 20, h: r.h - 2 };
          const nudge = !why && this.upgradeNudge() && Math.floor(this.h.time() * 3) % 2 === 0;
          const key = `up${m.uid}`;
          if (this.ui.button(ur, this.asked(key) ? "OK?" : "UP", { font: "mini", color: why ? C.faint : nudge ? C.gold : "#ffe08a", selected: nudge || this.asked(key) })) {
            if (why || this.sure(key)) this.act(() => upgradeModule(c, m.uid));
            else this.toast(`upgrade ${md.name} for ${cost} cr? press again`);
          }
          this.hint(ur, () => upgradeTip(m.id, cost, why));
        }
        if (verdict === "energy" && inRect(r, p.x, p.y)) drawText(ctx, "NO ENERGY", r.x + r.w - 4, r.y + 4, C.hazard, { font: "mini", align: "right" });
      } else if (verdict === "ok") drawText(ctx, "DROP HERE", nx, r.y + 4, "#5bff8a", { font: "mini" });
      else if (verdict === "energy") drawText(ctx, "NOT ENOUGH ENERGY", nx, r.y + 4, C.hazard, { font: "mini" });
      else drawText(ctx, "EMPTY", nx, r.y + 4, C.faint, { font: "mini" });
      y += pitch;
    });
  }

  /** Parts' cards that aren't in the deck and that you haven't looked at on the deck tab yet. */
  private newCards(f: ReturnType<typeof frameOf> & object): CardId[] {
    return deckOrder([...allowedFor(this.career!, f.uid)].filter((id) => CARDS[id].maker !== "basic" && !f.deck.includes(id) && !this.seenCards.has(id)));
  }

  /** The deck at a glance under the hardpoints: its cards side by side, each with its count. Click it to open the
   *  deck tab. It glows when the deck breaks a rule or a part has brought cards you haven't seen. */
  private drawDeckPanel(P: Rect, f: ReturnType<typeof frameOf> & object): void {
    const c = this.career!, ctx = this.ctx;
    const kit = kitOf(loadoutOf(c, f.uid));
    const why = deckIssue(c, f.uid);
    const on = this.shelf === "deck" && this.fitting === null;
    const fresh = this.newCards(f);
    const open = () => {
      this.shelf = "deck";
      this.fitting = null;
      this.shopFor = null;
    };
    // a part just put cards in the deck (or took them out): say so here for a few seconds
    const sig = `${f.uid}:${f.deck.join(",")}`;
    if (this.deckWas && sig !== this.deckWas && this.deckWas.startsWith(`${f.uid}:`) && !on) {
      const before = this.deckWas.slice(this.deckWas.indexOf(":") + 1).split(",").filter(Boolean);
      const added = f.deck.filter((id) => !before.includes(id));
      const gone = before.filter((id) => !f.deck.includes(id));
      const names = (ids: string[]) => [...new Set(ids)].map((id) => `${ids.filter((x) => x === id).length} ${CARDS[id as CardId].name}`).join(", ");
      if (added.length || gone.length)
        this.deckPulse = { at: this.h.time(), text: added.length ? `+${names(added)}` : `-${names(gone)}`, ids: new Set(added as CardId[]) };
    }
    this.deckWas = sig;
    const pulse = this.h.time() - this.deckPulse.at < 3;
    const p = this.h.view.pointer;
    const hover = !on && inRect(P, p.x, p.y) && !this.drag?.live && !this.ui.muted;
    const blink = !on && (why !== null || fresh.length > 0) && Math.floor(this.h.time() * 2) % 2 === 0;
    this.ui.panel(P, why ? C.hazard : on || hover || blink || pulse ? C.gold : undefined, pulse && Math.floor(this.h.time() * 4) % 2 === 0 ? "#2a2440" : "#100e1e");
    drawIcon(ctx, "cards", P.x + 5, P.y + 3, C.gold);
    drawText(ctx, "DECK", P.x + 17, P.y + 5, C.gold, { font: "mini" });
    const count = `${f.deck.length}/${MAX_DECK}`;
    drawText(ctx, count, P.x + 39, P.y + 5, why ? C.hazard : "#ffffff", { font: "mini" });
    const br = { x: P.x + P.w - 48, y: P.y + 3, w: 44, h: 11 };
    this.mark("deck", br);
    if (this.ui.button(br, on ? "EDITING" : "EDIT >", { font: "mini", color: C.gold, selected: on || blink })) open();
    // beside the count: what's wrong, what's new, or the mix by type
    let mx = P.x + 45 + measure(count, "mini");
    const room = br.x - 4 - mx;
    if (why) drawText(ctx, clip(why.toUpperCase(), room), mx, P.y + 5, C.hazard, { font: "mini" });
    else if (pulse) drawText(ctx, clip(this.deckPulse.text, room), mx, P.y + 5, "#5bff8a", { font: "mini" });
    else if (fresh.length) drawText(ctx, clip(`+${fresh.length} NEW CARD${fresh.length > 1 ? "S" : ""}`, room), mx, P.y + 5, blink ? "#ffffff" : C.gold, { font: "mini" });
    else
      for (const t of ["MOVE", "ATTACK", "DEFEND", "EFFECT", "INSTANT"] as const) {
        const n = f.deck.filter((id) => typeOf(id) === t).length;
        if (!n || mx > br.x - 16) continue;
        ctx.fillStyle = TYPE_COLORS[t].light;
        ctx.fillRect(mx, P.y + 6, 3, 3);
        mx += 5 + drawText(ctx, `${n}`, mx + 5, P.y + 5, TYPE_COLORS[t].light, { font: "mini" }) + 4;
      }
    // the cards: the top of each (name and art), overlapping when there are many
    const th = Math.min(MH, P.h - 20);
    if (th >= 16) {
      const ids = deckOrder(new Set(f.deck));
      const counts = new Map<CardId, number>();
      for (const id of f.deck) counts.set(id, (counts.get(id) ?? 0) + 1);
      const y = P.y + 16;
      const step = ids.length > 1 ? Math.min(MW + 2, Math.floor((P.w - 10 - MW) / (ids.length - 1))) : 0;
      ids.forEach((id, i) => {
        const x = P.x + 5 + i * step;
        ctx.drawImage(cardMini(id, cardLevel(kit, id)), 0, 0, MW, th, x, y, MW, th);
        if (pulse && this.deckPulse.ids.has(id)) {
          ctx.strokeStyle = Math.floor(this.h.time() * 4) % 2 ? "#5bff8a" : "#ffffff";
          ctx.lineWidth = 1;
          ctx.strokeRect(x - 0.5, y - 0.5, MW + 1, th + 1);
        }
      });
      ids.forEach((id, i) => {
        const x = P.x + 5 + i * step;
        const vis = i === ids.length - 1 ? MW : Math.min(step, MW);
        const label = `x${counts.get(id)}`;
        const bw = measure(label, "mini") + 4;
        const bx = x + vis - bw;
        ctx.fillStyle = C.ink;
        ctx.fillRect(bx - 1, y + th - 9, bw + 1, 9);
        ctx.fillStyle = TYPE_COLORS[typeOf(id)].light;
        ctx.fillRect(bx, y + th - 8, bw - 1, 7);
        drawText(ctx, label, bx + 1, y + th - 7, C.ink, { font: "mini" });
        this.hint({ x, y, w: vis, h: th }, () => cardTip(id, cardLevel(kit, id), `${counts.get(id)} IN YOUR DECK. CLICK TO EDIT THE DECK.`));
      });
      if (!ids.length) drawText(ctx, "NO CARDS", P.x + 6, y + 6, C.hazard, { font: "mini" });
    }
    if (hover) {
      this.ui.hot = true;
      if (p.released) open();
    }
  }

  /** The cart: what you'd buy, and the button that buys it. */
  private drawReceipt(P: Rect): void {
    const c = this.career!, ctx = this.ctx;
    const p = this.h.view.pointer;
    const cart = cartOf(c);
    const live = this.drag?.live && this.drag.kind === "shop";
    this.ui.panel(P, cart.length ? C.gold : undefined, "#100e1e");
    if (live) {
      this.drops.push({ r: P, slot: "cart" });
      if (inRect(P, p.x, p.y)) {
        ctx.strokeStyle = C.gold;
        ctx.lineWidth = 1;
        ctx.strokeRect(P.x + 0.5, P.y + 0.5, P.w - 1, P.h - 1);
      }
    }
    if (!cart.length) {
      let y = P.y + 5;
      const text = live ? "DROP HERE TO BUY IT AS A SPARE." : "DRAG A PART ONTO YOUR MECH OR A HARDPOINT TO TRY IT ON. YOU PAY BEFORE YOU LEAVE.";
      for (const l of wrap(text, P.w - 12, "mini")) {
        if (y > P.y + P.h - 8) break;
        drawText(ctx, l, P.x + 6, y, live ? C.gold : C.faint, { font: "mini" });
        y += 7;
      }
      return;
    }
    drawText(ctx, `RECEIPT (${cart.length})`, P.x + 6, P.y + 5, C.gold, { font: "mini" });
    if (this.ui.button({ x: P.x + P.w - 52, y: P.y + 3, w: 48, h: 10 }, "CANCEL ALL", { font: "mini", color: C.hazard })) {
      cancelCart(c);
      this.persist();
      this.toast("parts handed back");
      return;
    }
    const foot = 21;
    const top = P.y + 16;
    this.list("cart", { x: P.x + 5, y: top, w: P.w - 10, h: Math.max(11, P.y + P.h - foot - top - 1) }, cart, 11, (m, r) => this.receiptLine(r, m, true));
    // the total rides on the button
    const total = cartTotal(c), short = total - c.credits;
    const label = short > 0 ? `${short} CR SHORT` : `PAY ${total} CR`;
    this.mark("pay", { x: P.x + 4, y: P.y + P.h - 20, w: P.w - 8, h: 16 });
    if (this.ui.button({ x: P.x + 4, y: P.y + P.h - 20, w: P.w - 8, h: 16 }, label, { color: short > 0 ? C.hazard : C.gold, selected: short <= 0, disabled: short > 0 })) this.pay();
  }

  /** One line of the receipt: the part, where it's fitted, its price, and (in the cart) a button to drop it. */
  private receiptLine(r: Rect, m: OwnedModule, remove: boolean): void {
    const c = this.career!, ctx = this.ctx;
    const md = MODULES[m.id];
    const f = fittedIn(c, m.uid);
    const where = f ? SLOT_LABEL[hardpointsOf(f)[f.slots.indexOf(m.uid)]] : "SPARE";
    const end = r.x + r.w - (remove ? 13 : 0);
    roleIcon(ctx, r.x, r.y, moduleRole(m.id));
    drawText(ctx, `${m.unpaid} CR`, end, r.y + 2, C.gold, { font: "mini", align: "right" });
    const wx = end - 30;
    drawText(ctx, where, wx, r.y + 2, f ? C.dim : C.faint, { font: "mini", align: "right" });
    drawText(ctx, clip(md.name.toUpperCase(), wx - measure(where, "mini") - 4 - (r.x + 12)), r.x + 12, r.y + 2, "#ffffff", { font: "mini" });
    if (remove) {
      if (this.ui.button({ x: r.x + r.w - 10, y: r.y, w: 10, h: 9 }, "X", { font: "mini", color: C.hazard })) this.act(() => dropFromCart(c, m.uid));
      this.hint({ x: r.x, y: r.y, w: r.w - 12, h: r.h }, () => moduleTip(m.id, 1, { price: m.unpaid }));
    }
  }

  private pay(): boolean {
    const c = this.career!;
    const total = cartTotal(c);
    if (!this.act(() => checkout(c))) return false;
    sfx.click();
    this.toast(`paid ${total} cr: the parts are yours`);
    return true;
  }

  // ------------------------------------------------------------------------------------------ dragging parts

  /** A press on r may become a drag once the pointer moves. */
  private dragStart(r: Rect, d: { kind: Drag["kind"]; id: string; uid?: number }): void {
    const p = this.h.view.pointer;
    if (p.pressed && !this.ui.muted && inRect(r, p.x, p.y)) this.drag = { ...d, sx: p.x, sy: p.y, live: false };
  }

  /** What's being dragged, under the pointer. */
  private drawGhost(): void {
    const d = this.drag!, ctx = this.ctx, p = this.h.view.pointer;
    const md = MODULES[d.id];
    const price = d.kind === "shop" ? shopModules(this.career!).find((i) => i.id === d.id)?.price : undefined;
    const label = md.name.toUpperCase();
    const w = measure(label, "mini") + 20 + (price !== undefined ? measure(`${price} CR`, "mini") + 6 : 0);
    const r = { x: Math.min(this.h.view.layout.W - w - 2, p.x + 8), y: p.y + 6, w, h: 13 };
    this.ui.panel(r, makerColor(md.maker), "#231e3e");
    roleIcon(ctx, r.x + 4, r.y + 2, moduleRole(d.id));
    drawText(ctx, label, r.x + 15, r.y + 4, "#ffffff", { font: "mini" });
    if (price !== undefined) drawText(ctx, `${price} CR`, r.x + r.w - 4, r.y + 4, C.gold, { font: "mini", align: "right" });
  }

  /** The drag ended: fit the part where it was dropped. */
  private finishDrag(): void {
    const d = this.drag!, p = this.h.view.pointer, c = this.career!;
    const f = frameOf(c)!;
    const t = this.drops.find((x) => inRect(x.r, p.x, p.y));
    if (d.kind === "shop") {
      if (t) this.addToCart(d.id, t.slot);
      return;
    }
    if (!t || t.slot === "cart") {
      // a fitted part dragged off the mech comes out
      if (d.kind === "fitted" && !(this.mechArea && inRect(this.mechArea, p.x, p.y))) {
        const at = f.slots.indexOf(d.uid!);
        if (at >= 0 && this.act(() => equip(c, f.uid, at, null))) sfx.click();
      }
      return;
    }
    if (typeof t.slot === "number" && f.slots[t.slot] === d.uid) return;
    this.fitPart(d.uid!, t.slot);
  }

  /** Would the dragged part go in this slot? */
  private dropVerdict(f: ReturnType<typeof frameOf> & object, d: Drag, slot: number): "ok" | "energy" | "no" {
    const c = this.career!;
    const md = MODULES[d.id];
    if (!fits(md, hardpointsOf(f)[slot])) return "no";
    if (d.uid !== undefined && f.slots[slot] === d.uid) return "ok";
    const mine = d.uid !== undefined ? moduleOf(c, d.uid) : undefined;
    const e = moduleEnergy(md, mine?.mk ?? 1);
    const there = moduleOf(c, f.slots[slot]);
    const already = d.uid !== undefined && f.slots.includes(d.uid);
    const used = energyUsed(c, f) - (there ? moduleEnergy(MODULES[there.id], there.mk) : 0) + (already ? 0 : e);
    return used > energyOf(f) ? "energy" : "ok";
  }

  /** The slot a part would go in: a free one with the energy for it, or (to replace) any it fits. */
  private freeSlot(f: ReturnType<typeof frameOf> & object, md: (typeof MODULES)[string], mk: number, replace: boolean): number | null {
    const c = this.career!;
    const hps = hardpointsOf(f);
    const free = energyOf(f) - energyUsed(c, f);
    const e = moduleEnergy(md, mk);
    const twin = (i: number) => f.slots.some((u, j) => j !== i && moduleOf(c, u)?.id === md.id);
    const i = hps.findIndex((h, k) => fits(md, h) && f.slots[k] === null && e <= free && !twin(k));
    if (i >= 0 || !replace) return i >= 0 ? i : null;
    const j = hps.findIndex((h, k) => fits(md, h) && f.slots[k] === null);
    if (j >= 0) return j;
    const k = hps.findIndex((h) => fits(md, h));
    return k >= 0 ? k : null;
  }

  private fail(why: string): void {
    this.toast(why);
    sfx.clank();
  }

  /**
   * Put a shop part in the cart. Dropped on a hardpoint (or the mech) it is fitted there, or not taken at all;
   * from its price button it goes in a free slot if there is one, else it waits in the cart as a spare.
   */
  private addToCart(id: string, target: number | "mech" | "cart" | null = null): void {
    const c = this.career!, f = frameOf(c)!;
    const hps = hardpointsOf(f), md = MODULES[id];
    let slot: number | null = null;
    let explicit = target === "mech" || typeof target === "number";
    if (typeof target === "number") {
      if (!fits(md, hps[target])) return this.fail(`${md.name} doesn't fit the ${SLOT_LABEL[hps[target]]} slot`);
      slot = target;
    } else if (target === "mech") {
      slot = this.freeSlot(f, md, 1, true);
      if (slot === null) return this.fail(`this frame has no ${SLOT_NAMES[md.slot]} slot`);
    } else if (target === null) {
      if (this.shopFor !== null && fits(md, hps[this.shopFor])) {
        slot = this.shopFor;
        explicit = true;
      } else slot = this.freeSlot(f, md, 1, false);
    }
    const uid = tryModule(c, id);
    if (typeof uid === "string") return this.fail(uid);
    let why = "";
    if (slot !== null) {
      const err = equip(c, f.uid, slot, uid);
      if (err && explicit) {
        dropFromCart(c, uid);
        return this.fail(err);
      }
      if (err) why = err;
    } else if (target === null) why = hps.some((h) => fits(md, h)) ? `no free ${SLOT_NAMES[md.slot]} slot` : `no ${SLOT_NAMES[md.slot]} slot on this frame`;
    this.persist();
    sfx.click();
    if (slot !== null && !why) this.toast(`${md.name} fitted: pay before you leave`);
    else this.toast(`${md.name} in the cart as a spare${why ? `: ${why}` : ""}`);
  }

  /** Fit a part you have (paid or in the cart). */
  private fitPart(uid: number, target: number | "mech"): void {
    const c = this.career!, f = frameOf(c)!;
    const m = moduleOf(c, uid);
    if (!m) return;
    const md = MODULES[m.id];
    const slot = typeof target === "number" ? target : this.freeSlot(f, md, m.mk, true);
    if (slot === null) return this.fail(`this frame has no ${SLOT_NAMES[md.slot]} slot`);
    if (this.act(() => equip(c, f.uid, slot, uid))) sfx.click();
  }

  // ------------------------------------------------------------------------------------------ parts, deck and frames

  private drawPicker(P: Rect, f: ReturnType<typeof frameOf> & object, slot: number): void {
    const c = this.career!, ctx = this.ctx;
    const hp = hardpointsOf(f)[slot];
    const type = hardpointType(hp);
    drawText(ctx, `FIT ${SLOT_LABEL[hp]}`, P.x + 6, P.y + 5, "#ffffff", { font: "mini" });
    const now = moduleOf(c, f.slots[slot]);
    const free = energyOf(f) - energyUsed(c, f) + (now ? moduleEnergy(MODULES[now.id], now.mk) : 0);
    drawText(ctx, `${free} ENERGY FREE`, P.x + P.w - 50, P.y + 5, ENERGY, { font: "mini", align: "right" });
    if (this.ui.button({ x: P.x + P.w - 44, y: P.y + 3, w: 40, h: 11 }, "DONE", { font: "mini" })) {
      this.fitting = null;
      return;
    }
    let y = P.y + 18;
    if (f.slots[slot] !== null) {
      const r = { x: P.x + 4, y, w: P.w - 8, h: 14 };
      if (this.row(r, false, C.hazard)) this.act(() => equip(c, f.uid, slot, null));
      drawText(ctx, "TAKE IT OUT", r.x + 6, r.y + 5, C.hazard, { font: "mini" });
      y += 16;
    }
    const shopR = { x: P.x + 4, y: P.y + P.h - 18, w: P.w - 8, h: 14 };
    if (this.ui.button(shopR, `SHOP FOR ${SLOT_LABEL[hp]} PARTS`, { font: "mini", color: C.gold, selected: true })) {
      this.fitting = null;
      this.shopFor = slot;
      this.shelf = "all";
      this.slotFilter = type;
      return;
    }
    const parts = c.modules.filter((m) => MODULES[m.id].slot === type && m.uid !== f.slots[slot]);
    if (!parts.length) {
      for (const l of wrap(`YOU HAVE NO SPARE ${type.toUpperCase()} PARTS.`, P.w - 12, "mini")) (drawText(ctx, l, P.x + 6, y + 2, C.faint, { font: "mini" }), (y += 7));
      return;
    }
    this.list(`fit${slot}`, { x: P.x + 4, y, w: P.w - 8, h: shopR.y - 4 - y }, parts, 16, (m, r) => {
      const md = MODULES[m.id];
      const where = fittedIn(c, m.uid);
      const e = moduleEnergy(md, m.mk);
      if (this.row(r, false, makerColor(md.maker))) {
        if (this.act(() => equip(c, f.uid, slot, m.uid))) this.fitting = null;
      }
      roleIcon(ctx, r.x + 5, r.y + 3, moduleRole(m.id));
      drawText(ctx, `${md.name.toUpperCase()}${m.mk >= 2 ? " MK II" : ""}`, r.x + 17, r.y + 5, e > free ? C.dim : "#ffffff", { font: "mini" });
      bolts(ctx, r.x + r.w - 4 - e * 5, r.y + 5, e, e, e > free ? C.hazard : ENERGY);
      const note = m.unpaid !== undefined ? "IN CART" : where ? `ON ${where.name.slice(0, 10)}` : "";
      if (note) drawText(ctx, note, r.x + r.w - 10 - e * 5, r.y + 5, C.gold, { font: "mini", align: "right" });
      this.hint(r, () => moduleTip(m.id, m.mk, { price: m.unpaid }));
    });
  }

  /** The deck tab: every card this mech may use, as cards, with the copies in the deck. */
  private drawDeck(P: Rect, f: ReturnType<typeof frameOf> & object): void {
    const c = this.career!, ctx = this.ctx;
    const kit = kitOf(loadoutOf(c, f.uid));
    const why = deckIssue(c, f.uid);
    const fresh = this.newCards(f);
    const foot = 18;
    const W = P.w - 8;
    const note = why
      ? { text: clip(why.toUpperCase(), W - 8), color: C.hazard }
      : fresh.length
        ? { text: clip(`NEW FROM YOUR PARTS: ${fresh.map((id) => CARDS[id].name).join(", ")}. CLICK ONE TO ADD IT.`, W - 8), color: C.gold }
        : undefined;
    const bottom = drawDeckGrid(
      { ctx, ui: this.ui, pointer: this.h.view.pointer, time: () => this.h.time(), hint: (r, t) => this.hint(r, t) },
      { x: P.x + 4, y: P.y + 5, w: W, h: P.h - 9 - foot },
      { deck: f.deck, allowed: allowedFor(c, f.uid), level: (id) => cardLevel(kit, id), fresh: new Set(fresh), note, min: minDeckFor(c), set: (id, n) => void this.act(() => setCopies(c, f.uid, id, n)) },
      this.deckScroll,
    );
    // where more cards come from
    const fy = P.y + P.h - foot;
    if (fy - 6 - bottom >= MH + 26) this.drawMoreCards({ x: P.x + 8, y: bottom + 4, w: P.w - 16, h: fy - 6 - bottom - 4 }, f);
    ctx.fillStyle = C.edge;
    ctx.fillRect(P.x + 6, fy, P.w - 12, 1);
    const sb = { x: P.x + P.w - 70, y: fy + 3, w: 66, h: 12 };
    drawText(ctx, clip("EVERY PART BRINGS ITS OWN CARDS: FIT ONE AND THEY JOIN THIS LIST.", sb.x - P.x - 12), P.x + 6, fy + 6, C.faint, { font: "mini" });
    if (this.ui.button(sb, "SHOP PARTS >", { font: "mini", color: C.gold })) this.shelf = this.shopShelf;
  }

  /** Under the deck: cards this mech could have, from the parts that fit it, each with its price. Click one to find
   *  its part in the shop. */
  private drawMoreCards(R: Rect, f: ReturnType<typeof frameOf> & object): void {
    const c = this.career!, ctx = this.ctx;
    const allowed = allowedFor(c, f.uid);
    const hps = hardpointsOf(f);
    const parts = shopModules(c)
      .filter((i) => hps.some((h) => fits(MODULES[i.id], h)))
      .sort((a, b) => (a.locked ? 1 : 0) - (b.locked ? 1 : 0) || a.price - b.price);
    const more = new Map<CardId, { part: string; price: number; locked: boolean }>();
    for (const it of parts) for (const card of moduleCards(MODULES[it.id], 1)) if (!allowed.has(card) && !more.has(card)) more.set(card, { part: it.id, price: it.price, locked: !!it.locked });
    if (!more.size) return;
    ctx.fillStyle = C.edge;
    ctx.fillRect(R.x, R.y, R.w, 1);
    drawText(ctx, "MORE CARDS COME WITH PARTS", R.x, R.y + 6, C.gold, { font: "mini" });
    if (R.w > 300) drawText(ctx, `${more.size} FOR THIS FRAME. ${this.tap} ONE TO FIND ITS PART.`, R.x + R.w, R.y + 6, C.faint, { font: "mini", align: "right" });
    const top = R.y + 16, cw = MW + 6, ch = MH + 11;
    const cols = Math.max(1, Math.floor((R.w + 6) / cw));
    const rows = Math.max(1, Math.floor((R.y + R.h - top) / ch));
    [...more].slice(0, cols * rows).forEach(([card, s], i) => {
      const r = { x: R.x + (i % cols) * cw, y: top + Math.floor(i / cols) * ch, w: MW, h: MH };
      const hover = this.ui.hover(r);
      ctx.globalAlpha = hover ? 1 : s.locked ? 0.3 : 0.6;
      ctx.drawImage(cardMini(card, 1), r.x, r.y - (hover ? 1 : 0));
      ctx.globalAlpha = 1;
      if (s.locked) drawIcon(ctx, "lock", r.x + MW - 10, r.y + 2, C.faint);
      drawText(ctx, s.locked ? "LOCKED" : `${s.price} CR`, r.x + MW / 2, r.y + MH + 2, s.locked ? C.faint : C.gold, { font: "mini", align: "center" });
      const md = MODULES[s.part];
      this.hint(r, () => cardTip(card, 1, `COMES WITH ${md.name.toUpperCase()}, ${MAKERS[md.maker].short}, ${s.locked ? `AT ${STANDING_NAMES[md.standing]}` : `${s.price} CR`}.`));
      if (hover) this.ui.hot = true;
      if (this.ui.clicked(r)) {
        this.shelf = md.maker;
        this.slotFilter = md.slot;
        this.fitting = null;
        this.shopFor = null;
      }
    });
  }

  /** The right side of the workshop: the shop's shelves, your parts, your deck and the mech's upgrades. */
  private drawShop(A0: Rect): void {
    let A = A0;
    const c = this.career!, ctx = this.ctx;
    const portrait = this.h.view.layout.portrait;
    const f = frameOf(c)!;
    const shop = shopModules(c);
    const avail = (pred: (id: string) => boolean) => shop.filter((i) => !i.locked && pred(i.id)).length;
    type Shelf = { id: string; label: string; color: string; icon?: string; maker?: MakerId; count?: number | string };
    const byType: Shelf[] = [
      { id: "all", label: "ALL PARTS", color: C.gold, icon: "cards", count: avail(() => true) },
      ...ROLE_ORDER.map((r): Shelf => ({ id: r, label: ROLE_NAMES[r], color: ROLE_COLOR[r].light, icon: ROLE_ICON[r], count: avail((id) => moduleRole(id) === r) })),
    ];
    const byMaker: Shelf[] = MAKER_ORDER.map((m): Shelf => ({ id: m, label: MAKERS[m].short, color: makerColor(m), maker: m }));
    const pick = (id: string) => {
      this.shelf = id;
      this.fitting = null;
      this.shopFor = null;
    };
    // tabs: the shop, the deck, your parts, upgrades. The deck sits beside the shop, not inside it.
    const isShop = (id: string) => id === "all" || (ROLE_ORDER as string[]).includes(id) || (MAKER_ORDER as string[]).includes(id);
    if (isShop(this.shelf)) this.shopShelf = this.shelf;
    const tab = this.fitting !== null || isShop(this.shelf) ? "shop" : this.shelf;
    if (this.lastTab === "deck" && tab !== "deck") for (const id of this.newCards(f)) this.seenCards.add(id);
    this.lastTab = tab;
    const why = deckIssue(c, f.uid);
    const fresh = this.newCards(f).length;
    const blink = Math.floor(this.h.time() * 2) % 2 === 0;
    const tabs: { id: string; label: string; icon: string; alert?: string }[] = [
      { id: "shop", label: "SHOP", icon: "crate" },
      { id: "deck", label: `DECK ${f.deck.length}/${MAX_DECK}`, icon: "cards", alert: why ? "!" : fresh ? `+${fresh}` : undefined },
      { id: "parts", label: `PARTS ${c.modules.length}`, icon: "plate" },
      { id: "upgrades", label: "UPGRADES", icon: "step" },
    ];
    const tw = Math.floor((A.w - 3 * 4) / 4);
    const tight = tabs.some((t) => measure(t.label) + 17 > tw);
    tabs.forEach((t, i) => {
      const r = { x: A.x + i * (tw + 4), y: A.y, w: i === 3 ? A.w - 3 * (tw + 4) : tw, h: 17 };
      const on = tab === t.id;
      const color = t.id === "deck" && why ? C.hazard : C.gold;
      if (this.ui.button(r, t.label, { icon: tight ? undefined : t.icon, font: tight ? "mini" : "big", selected: on || (!!t.alert && blink), color })) pick(t.id === "shop" ? this.shopShelf : t.id);
      if (t.alert && !on) {
        const aw = measure(t.alert, "mini") + 4;
        ctx.fillStyle = C.ink;
        ctx.fillRect(r.x + r.w - aw - 1, r.y - 4, aw + 2, 9);
        ctx.fillStyle = why ? C.hazard : "#5bff8a";
        ctx.fillRect(r.x + r.w - aw, r.y - 3, aw, 7);
        drawText(ctx, t.alert, r.x + r.w - aw + 2, r.y - 2, C.ink, { font: "mini" });
      }
      if (t.id === "deck") this.hint(r, () => textTip("YOUR DECK", [why ? why.toUpperCase() : fresh ? `${fresh} NEW CARD${fresh > 1 ? "S" : ""} FROM YOUR PARTS, NOT IN THE DECK YET.` : "THE CARDS YOU DRAW IN A FIGHT. PARTS BRING THEIR OWN: PICK WHICH TO TAKE, AND HOW MANY."], C.gold));
    });
    A = { x: A.x, y: A.y + 21, w: A.w, h: A.h - 21 };
    let main: Rect;
    if (tab !== "shop") main = A;
    else if (portrait) {
      // a phone: one button says what's on the shelves, and opens the choice
      const all = [...byType, ...byMaker];
      const now = all.find((s) => s.id === this.shelf) ?? all[0];
      const open = this.shelvesOpen;
      if (this.ui.button({ x: A.x, y: A.y, w: A.w, h: 16 }, `SHOWING: ${now.label}. ${open ? "CLOSE" : "TAP TO CHANGE"}`, { font: "mini", color: now.color, selected: open })) this.shelvesOpen = !open;
      let used = 19;
      if (open) {
        const w = Math.floor((A.w + 3) / 3);
        all.forEach((s, i) => {
          const r = { x: A.x + (i % 3) * w, y: A.y + used + Math.floor(i / 3) * 18, w: w - 3, h: 15 };
          if (this.ui.button(r, clip(s.label, w - 8), { font: "mini", selected: this.shelf === s.id && this.fitting === null, color: s.color })) {
            pick(s.id);
            this.shelvesOpen = false;
          }
        });
        used += Math.ceil(all.length / 3) * 18 + 2;
      }
      main = { x: A.x, y: A.y + used, w: A.w, h: A.h - used };
    } else {
      const nw = 94;
      let y = A.y;
      const section = (title: string, list: Shelf[]) => {
        drawText(ctx, title, A.x + 2, y + 1, C.faint, { font: "mini" });
        y += 9;
        for (const s of list) {
          const r = { x: A.x, y, w: nw, h: 13 };
          const on = this.shelf === s.id && this.fitting === null;
          if (this.row(r, on, s.color)) pick(s.id);
          if (s.maker) drawLogo(ctx, s.maker, r.x + 5, r.y + 3);
          else if (s.icon) drawIcon(ctx, s.icon, r.x + 4, r.y + 2, s.color);
          drawText(ctx, s.label, r.x + 16, r.y + 4, on ? "#ffffff" : C.text, { font: "mini" });
          if (s.count !== undefined) drawText(ctx, String(s.count), r.x + r.w - 4, r.y + 4, s.count === "!" ? C.hazard : C.faint, { font: "mini", align: "right" });
          if (s.maker) {
            const st = standing(c, s.maker);
            if (st !== "walkin") drawText(ctx, STANDING_NAMES[st].slice(0, 4), r.x + r.w - 4, r.y + 4, C.gold, { font: "mini", align: "right" });
          }
          y += 14;
        }
        y += 4;
      };
      section("SHOP BY TYPE", byType);
      section("BY MAKER", byMaker);
      main = { x: A.x + nw + 6, y: A.y, w: A.w - nw - 6, h: A.h };
    }
    this.ui.panel(main, undefined, "#100e1e");
    if (this.fitting !== null) this.drawPicker(main, f, this.fitting);
    else if (this.shelf === "parts") this.drawOwned(main);
    else if (this.shelf === "deck") this.drawDeck(main, f);
    else if (this.shelf === "upgrades") this.drawUpgrades(main, f);
    else this.drawModuleShop(main);
  }

  /** Parts for sale: by type (every maker), or one maker's, narrowed by slot. */
  private drawModuleShop(P: Rect): void {
    const c = this.career!, ctx = this.ctx;
    const shelf = this.shelf;
    const isRole = (ROLE_ORDER as string[]).includes(shelf);
    const maker = !isRole && shelf !== "all" ? (shelf as Exclude<MakerId, "basic">) : null;
    const f = frameOf(c)!;
    // heading
    if (maker) {
      const mk = MAKERS[maker];
      drawLogo(ctx, maker, P.x + 6, P.y + 4);
      drawText(ctx, mk.name.toUpperCase(), P.x + 17, P.y + 5, mk.colors[1] === "#2b2b2b" ? mk.colors[0] : mk.colors[1], { font: "mini" });
      const st = standing(c, maker);
      drawText(ctx, `${STANDING_NAMES[st]}${maker !== "circuit" ? `  ${c.rep[maker] ?? 0} REP` : ""}`, P.x + P.w - 6, P.y + 5, C.gold, { font: "mini", align: "right" });
    } else if (isRole) {
      const role = shelf as Role;
      roleIcon(ctx, P.x + 5, P.y + 3, role);
      drawText(ctx, `${ROLE_NAMES[role]} PARTS`, P.x + 17, P.y + 5, ROLE_COLOR[role].light, { font: "mini" });
    }
    if (this.shopFor !== null && !maker) drawText(ctx, `FOR YOUR ${SLOT_LABEL[hardpointsOf(f)[this.shopFor]]}`, P.x + P.w - 6, P.y + 5, "#5bff8a", { font: "mini", align: "right" });
    // slot filter
    const slots = ["any", "head", "chassis", "back", "arm", "legs", "generic"];
    let sx = P.x + 6;
    const sy = P.y + 15;
    drawText(ctx, "SLOT", sx, sy + 3, C.faint, { font: "mini" });
    sx += 20;
    for (const s of slots) {
      const label = s === "any" ? "ALL" : s === "generic" ? "GENERIC" : SLOT_NAMES[s];
      const w = measure(label, "mini") + 8;
      if (this.ui.button({ x: sx, y: sy, w, h: 11 }, label, { font: "mini", selected: this.slotFilter === s, color: "#c9c3e0" })) {
        this.slotFilter = s;
        this.shopFor = null;
      }
      sx += w + 3;
    }
    const roleRank = (id: string) => ROLE_ORDER.indexOf(moduleRole(id));
    const items = shopModules(c)
      .filter((i) => {
        const md = MODULES[i.id];
        if (maker && md.maker !== maker) return false;
        if (isRole && moduleRole(i.id) !== shelf) return false;
        return this.slotFilter === "any" || md.slot === this.slotFilter;
      })
      .sort((a, b) => (a.locked ? 1 : 0) - (b.locked ? 1 : 0) || (shelf === "all" ? roleRank(a.id) - roleRank(b.id) : 0) || MAKER_ORDER.indexOf(MODULES[a.id].maker) - MAKER_ORDER.indexOf(MODULES[b.id].maker) || a.price - b.price);
    const top = P.y + 30;
    if (!items.length) {
      drawText(ctx, "NOTHING HERE FOR THAT SLOT.", P.x + 6, top + 4, C.faint, { font: "mini" });
      return;
    }
    const wide = P.w > 330;
    const budget = c.credits - cartTotal(c);
    this.list(`shop:${shelf}:${this.slotFilter}`, { x: P.x + 4, y: top, w: P.w - 8, h: P.y + P.h - 4 - top }, items, this.h.view.layout.portrait ? 25 : 21, (it, r) => {
      const md = MODULES[it.id];
      const role = moduleRole(it.id);
      const owned = c.modules.filter((m) => m.id === it.id && m.unpaid === undefined).length;
      const inCart = c.modules.filter((m) => m.id === it.id && m.unpaid !== undefined).length;
      this.row(r, false, it.locked ? C.faint : makerColor(md.maker));
      if (!it.locked) this.dragStart(r, { kind: "shop", id: it.id });
      this.hint(r, () => moduleTip(it.id, 1, { locked: it.locked, owned }));
      const lockedCol = (col: string) => (it.locked ? C.faint : col);
      roleIcon(ctx, r.x + 5, r.y + 5, role);
      drawText(ctx, md.name.toUpperCase(), r.x + 18, r.y + 3, lockedCol("#ffffff"), { font: "mini" });
      drawLogo(ctx, md.maker, r.x + 18, r.y + 10);
      drawText(ctx, MAKERS[md.maker].short, r.x + 28, r.y + 12, lockedCol(makerColor(md.maker)), { font: "mini" });
      const tx = r.x + 32 + measure(MAKERS[md.maker].short, "mini");
      const tierW = tag(ctx, tx, r.y + 10, `T${md.tier}`, lockedCol(TIER_COLOR[md.tier]), md.tier >= 3 && !it.locked);
      // where it fits and what it draws
      let cx = r.x + Math.floor(r.w * (wide ? 0.38 : 0.5));
      cx += tag(ctx, cx, r.y + 6, SLOT_NAMES[md.slot], lockedCol("#c9c3e0")) + 4;
      cx += bolts(ctx, cx, r.y + 8, md.energy, md.energy, lockedCol(ENERGY)) + 8;
      // the cards it brings, with their cost
      if (wide)
        for (const card of moduleCards(md, 1)) {
          const t = TYPE_COLORS[typeOf(card)];
          drawIcon(ctx, iconOf(card), cx, r.y + 6, lockedCol(t.light));
          gem(ctx, cardAp(card, 1), cx + 10, r.y + 5);
          cx += 26;
        }
      else {
        // narrow rows: the cards go on the second line, after the tier
        let kx = tx + tierW + 5;
        const end = r.x + Math.floor(r.w * 0.5) - 4;
        for (const card of moduleCards(md, 1)) {
          if (kx + 10 > end) break;
          drawIcon(ctx, iconOf(card), kx, r.y + 10, lockedCol(TYPE_COLORS[typeOf(card)].light));
          kx += 11;
        }
      }
      if (owned && !inCart) drawText(ctx, owned > 1 ? `OWNED x${owned}` : "OWNED", r.x + r.w - 66, r.y + 8, C.gold, { font: "mini", align: "right" });
      const br = { x: r.x + r.w - 62, y: r.y + 4, w: 58, h: r.h - 7 };
      if (it.locked) {
        drawIcon(ctx, "lock", br.x, r.y + 5, C.faint);
        drawText(ctx, STANDING_NAMES[md.standing], br.x + br.w, r.y + 7, C.faint, { font: "mini", align: "right" });
      } else if (inCart) {
        // in the cart already: the button says so, and takes it back out
        const last = c.modules.filter((m) => m.id === it.id && m.unpaid !== undefined).at(-1)!;
        if (this.ui.button(br, "IN CART  X", { font: "mini", color: C.gold, selected: true })) this.act(() => dropFromCart(c, last.uid));
        this.hint(br, () => textTip("IN YOUR CART", [`NOT PAID FOR YET (${it.price} CR). ${this.tap} TO PUT IT BACK.`], C.gold));
      } else {
        if (this.ui.button(br, `${it.price} CR`, { font: "mini", color: it.price > budget ? C.hazard : C.gold })) this.addToCart(it.id);
        if (it.price > budget) this.hint(br, () => textTip("TOO DEAR FOR NOW", [`IT COSTS ${it.price} CR. YOU HAVE ${budget} CR LEFT TO SPEND.`], C.hazard));
      }
    });
  }

  /** The mech's own upgrades: energy and Structure as often as you can pay, and hardpoints to add. */
  private drawUpgrades(P0: Rect, f: ReturnType<typeof frameOf> & object): void {
    const c = this.career!, ctx = this.ctx;
    const def = FRAMES[f.frame];
    let P = P0;
    // the mech, big, when there's room beside the list
    if (P0.w > 380) {
      const bay = { x: P0.x + P0.w - 150, y: P0.y + 6, w: 144, h: Math.min(P0.h - 12, 160) };
      this.drawMech(bay, f, this.hoverHp);
      P = { ...P0, w: P0.w - 154 };
    }
    drawText(ctx, clip(`${def.name.toUpperCase()}${def.unique ? ": ONE OF A KIND" : ""}`, P.w - 12), P.x + 6, P.y + 5, C.gold, { font: "mini" });
    let y = P.y + 15;
    const say = (t: string) => {
      for (const l of wrap(t, P.w - 12, "mini")) (drawText(ctx, l, P.x + 6, y, C.dim, { font: "mini" }), (y += 7));
      y += 4;
    };
    const buy = (r: Rect, label: string, cost: number, color: string, fn: () => void) => {
      const key = `buy${r.y}`, armed = this.asked(key);
      const br = { x: r.x + r.w - 72, y: r.y + Math.floor((r.h - 14) / 2), w: 68, h: 14 };
      if (this.ui.button(br, armed ? "SURE?" : label, { font: "mini", color, selected: armed, disabled: c.credits < cost }) && this.sure(key)) fn();
      if (c.credits < cost) this.hint(br, () => textTip("NOT YET", [`IT COSTS ${cost} CR. YOU HAVE ${c.credits}.`], C.hazard));
    };
    const line = (h: number): Rect => {
      const r = { x: P.x + 4, y, w: P.w - 8, h };
      y += h + 3;
      return r;
    };
    if (!def.unique) {
      say("ONLY THE REVENANT CAN BE UPGRADED WITHOUT LIMIT. THIS FRAME HAS ONE UPGRADE.");
      const cost = frameUpgradeCost(f);
      const r = line(26);
      this.row(r, false, ENERGY);
      drawText(ctx, "MK II", r.x + 8, r.y + 5, "#ffffff");
      drawText(ctx, "+1 ENERGY", r.x + 8, r.y + 16, C.dim, { font: "mini" });
      if (cost === null) drawText(ctx, "FITTED", r.x + r.w - 6, r.y + 10, C.gold, { font: "mini", align: "right" });
      else buy(r, `${cost} CR`, cost, ENERGY, () => void this.act(() => upgradeFrame(c, f.uid)));
      return;
    }
    say("UPGRADE IT AS OFTEN AS YOU LIKE. EACH UPGRADE COSTS MORE THAN THE LAST, WHICHEVER YOU PICK.");
    const cost = statUpgradeCost(f)!;
    const stats: [FrameStat, string, string, number, string][] = [
      ["energy", "ENERGY", ENERGY, energyOf(f), "ROOM FOR MORE PARTS"],
      ["hp", "STRUCTURE", "#5bff8a", def.structure + (f.up?.hp ?? 0), "TAKES MORE HITS"],
    ];
    for (const [stat, name, color, now, why] of stats) {
      const r = line(28);
      this.row(r, false, color);
      const w = drawText(ctx, name, r.x + 8, r.y + 6, "#ffffff");
      drawText(ctx, `${now}`, r.x + 14 + w, r.y + 6, color);
      const n = f.up?.[stat] ?? 0;
      drawText(ctx, clip(`${n ? `UPGRADED ${n} TIME${n > 1 ? "S" : ""}. ` : ""}${why}`, r.w - 88), r.x + 8, r.y + 18, C.dim, { font: "mini" });
      buy(r, `+1: ${cost} CR`, cost, color, () => void this.act(() => upgradeStat(c, f.uid, stat)));
    }
    y += 5;
    const next = slotCost(f);
    drawText(ctx, next === null ? "EVERY HARDPOINT ADDED" : "ADD A HARDPOINT", P.x + 6, y, C.gold, { font: "mini" });
    y += 10;
    const fitsWhat: Partial<Record<Hardpoint, string>> = { legs: "A LEGS PART", armL: "A SECOND ARM PART", back: "A SECOND BACK PART", generic: "ANY PART" };
    for (const hp of EXTRA_SLOTS) {
      const r = line(18);
      const have = f.extra?.includes(hp);
      this.row(r, false, have ? C.gold : undefined);
      const w = tag(ctx, r.x + 6, r.y + 5, SLOT_LABEL[hp], have ? C.gold : C.faint);
      drawText(ctx, clip(`FITS ${fitsWhat[hp]}`, r.w - w - 90), r.x + 12 + w, r.y + 7, have ? "#ffffff" : C.text, { font: "mini" });
      if (have || next === null) drawText(ctx, "ADDED", r.x + r.w - 6, r.y + 7, C.gold, { font: "mini", align: "right" });
      else buy(r, `${next} CR`, next, C.gold, () => void this.act(() => addSlot(c, f.uid, hp)));
    }
  }

  private drawOwned(P: Rect): void {
    const c = this.career!, ctx = this.ctx;
    drawText(ctx, `YOUR PARTS (${c.modules.length})`, P.x + 6, P.y + 5, "#ffffff", { font: "mini" });
    drawText(ctx, "DRAG ONE ONTO YOUR MECH TO FIT IT", P.x + P.w - 6, P.y + 5, C.faint, { font: "mini", align: "right" });
    const top = P.y + 16;
    if (!c.modules.length) {
      drawText(ctx, "NOTHING YET. PARTS YOU BUY IN THE SHOP TURN UP HERE.", P.x + 6, top + 2, C.faint, { font: "mini" });
      return;
    }
    this.list("owned", { x: P.x + 4, y: top, w: P.w - 8, h: P.y + P.h - 4 - top }, c.modules as OwnedModule[], 21, (m, r) => {
      const md = MODULES[m.id];
      const where = fittedIn(c, m.uid);
      if (this.row(r, false, makerColor(md.maker)) && !where) this.fitPart(m.uid, "mech");
      this.dragStart(r, { kind: where ? "fitted" : "part", id: m.id, uid: m.uid });
      this.hint(r, () => moduleTip(m.id, m.mk, { next: m.mk < 2 && m.unpaid === undefined, price: m.unpaid }));
      roleIcon(ctx, r.x + 5, r.y + 5, moduleRole(m.id));
      drawText(ctx, md.name.toUpperCase(), r.x + 18, r.y + 3, "#ffffff", { font: "mini" });
      if (m.mk >= 2) tag(ctx, r.x + 22 + measure(md.name.toUpperCase(), "mini"), r.y + 1, "MK II", ENERGY, true);
      const status = m.unpaid !== undefined ? `IN CART${where ? ", FITTED" : ""}` : where ? `ON ${where.name}` : "SPARE: CLICK TO FIT";
      drawText(ctx, status, r.x + 18, r.y + 12, m.unpaid !== undefined || where ? C.gold : C.faint, { font: "mini" });
      let cx = r.x + Math.floor(r.w * 0.42);
      cx += tag(ctx, cx, r.y + 6, SLOT_NAMES[md.slot], "#c9c3e0") + 4;
      bolts(ctx, cx, r.y + 8, moduleEnergy(md, m.mk));
      if (m.unpaid !== undefined) {
        if (this.ui.button({ x: r.x + r.w - 60, y: r.y + 4, w: 56, h: 12 }, "REMOVE", { font: "mini", color: C.hazard })) this.act(() => dropFromCart(c, m.uid));
        return;
      }
      const sell = sellPrice(m);
      const key = `sell${m.uid}`;
      if (this.ui.button({ x: r.x + r.w - 60, y: r.y + 4, w: 56, h: 12 }, this.confirm === key ? "SURE?" : `SELL ${sell}`, { font: "mini", color: C.hazard }))
        if (this.confirm === key) {
          this.confirm = "";
          this.act(() => sellModule(c, m.uid));
        } else this.confirm = key;
      if (m.mk < 2) {
        const cost = upgradeCost(c, m);
        const ur = { x: r.x + r.w - 124, y: r.y + 4, w: 60, h: 12 };
        const why = upgradeProblem(c, m);
        const upKey = `up${m.uid}`;
        if (this.ui.button(ur, this.asked(upKey) ? "SURE?" : `MK II ${cost}`, { font: "mini", color: why ? C.faint : ENERGY, selected: this.asked(upKey) }) && (why || this.sure(upKey))) this.act(() => upgradeModule(c, m.uid));
        this.hint(ur, () => upgradeTip(m.id, cost, why));
      }
    });
  }

  // ------------------------------------------------------------------------------------------ makers

  private drawMakers(A: Rect): void {
    const c = this.career!, ctx = this.ctx;
    const portrait = this.h.view.layout.portrait;
    const makers = MAKER_ORDER.filter((m) => m !== "circuit");
    const rh = portrait ? 34 : 28;
    let y = A.y;
    const offers = sponsorOffers(c);
    for (const m of makers) {
      const mk = MAKERS[m];
      const r = { x: A.x, y, w: A.w, h: rh - 3 };
      this.ui.panel(r, mk.colors[0], c.sponsor === m ? "#22203d" : C.panel);
      drawLogo(ctx, m, r.x + 6, r.y + 4, undefined, 2);
      drawText(ctx, mk.name.toUpperCase(), r.x + 24, r.y + 4, "#ffffff", { font: "mini" });
      drawText(ctx, `${mk.archetype.toUpperCase()}. ${mk.pitch.toUpperCase()}`, r.x + 24, r.y + 12, C.dim, { font: "mini" });
      const st = standing(c, m);
      const rep = c.rep[m] ?? 0;
      const next = STANDING_ORDER.find((s) => STANDING_REP[s] > rep);
      const prev = [...STANDING_ORDER].reverse().find((s) => STANDING_REP[s] <= rep) ?? "walkin";
      const bx = portrait ? r.x + 24 : r.x + r.w - 180;
      const by = portrait ? r.y + 21 : r.y + 6;
      drawText(ctx, STANDING_NAMES[st], bx, by, st === "sponsor" ? C.gold : st === "walkin" ? C.dim : "#ffffff", { font: "mini" });
      drawText(ctx, next ? `${rep}/${STANDING_REP[next]} REP` : `${rep} REP`, bx + 90, by, C.dim, { font: "mini", align: "right" });
      this.bar(bx, by + 7, 90, next ? (rep - STANDING_REP[prev]) / (STANDING_REP[next] - STANDING_REP[prev]) : 1, mk.colors[0]);
      const brx = r.x + r.w - 78;
      if (c.sponsor === m) {
        const key = "dropsponsor";
        if (this.ui.button({ x: brx, y: r.y + (portrait ? 18 : 6), w: 72, h: 12 }, this.confirm === key ? "SURE? -100" : "DROP SPONSOR", { font: "mini", color: C.hazard })) {
          if (this.confirm === key) {
            this.confirm = "";
            this.act(() => dropSponsor(c));
          } else this.confirm = key;
        }
      } else if (offers.includes(m)) {
        if (this.ui.button({ x: brx, y: r.y + (portrait ? 18 : 6), w: 72, h: 12 }, "SIGN SPONSOR", { font: "mini", color: C.gold, selected: true })) this.act(() => acceptSponsor(c, m));
      }
      const rival = mk.rival ? MAKERS[mk.rival as Exclude<MakerId, "basic">]?.name.toUpperCase() : null;
      this.hint(r, () => ({
        accent: mk.colors[0],
        w: 210,
        parts: [
          { k: "title", text: mk.name.toUpperCase(), logo: m, sub: `${mk.archetype.toUpperCase()}${rival ? `  RIVAL: ${rival}` : ""}`, subColor: mk.colors[0] },
          { k: "chips", chips: [{ k: "tag", label: `${STANDING_REP.customer} CUSTOMER`, color: "#ffffff", filled: rep >= STANDING_REP.customer }, { k: "text", label: "MK II UPGRADES, CONTRACTS", color: C.text }] },
          { k: "chips", chips: [{ k: "tag", label: `${STANDING_REP.partner} PARTNER`, color: "#ffffff", filled: rep >= STANDING_REP.partner }, { k: "text", label: "PARTNER PARTS, 10% OFF", color: C.text }] },
          { k: "chips", chips: [{ k: "tag", label: `${STANDING_REP.sponsor} SPONSOR`, color: C.gold, filled: rep >= STANDING_REP.sponsor }, { k: "text", label: "TOP PARTS, 50 CR A FIGHT", color: C.text }] },
          { k: "text", text: "A SPONSOR'S RIVAL GIVES YOU HALF REPUTATION.", color: C.dim },
        ],
      }));
      y += rh;
    }
    if (A.y + A.h - y > 20) {
      let yy = y + 4;
      for (const l of wrap("EARN REPUTATION: +20 PER PART BOUGHT, +30 PER UPGRADE, +5 PER FITTED PART EACH FIGHT (+10 ON A WIN), AND CONTRACTS ON THE FIGHT BOARD. POINT AT A MAKER FOR WHAT EACH STANDING UNLOCKS.", A.w - 8, "mini"))
        (drawText(ctx, l, A.x + 4, yy, C.dim, { font: "mini" }), (yy += 7));
    }
  }

  // ------------------------------------------------------------------------------------------ fight board

  private drawFights(A: Rect): void {
    const c = this.career!, ctx = this.ctx;
    if (this.scout !== null) {
      const f = c.board.find((x) => x.id === this.scout);
      if (f) return this.drawScout(A, f);
      this.scout = null;
    }
    const L = LEAGUES[c.league];
    const portrait = this.h.view.layout.portrait;
    let y = A.y;
    const about = `TOUGHER RIVALS PAY MORE, AND SO DO BRAWLS. THE CROWD ADDS TO BOTH FOR STYLE.${c.champion ? "" : ` ${L.champion} NOTICES YOU AT ${fameText(L.mark)} FAME.`}`;
    for (const l of wrap(about, A.w, "mini")) (drawText(ctx, l, A.x, y, C.dim, { font: "mini" }), (y += 7));
    y += 3;
    const rh = portrait ? 40 : 30;
    for (const f of c.board) {
      const r = { x: A.x, y, w: A.w, h: rh - 3 };
      if (!this.marks.has("row")) this.mark("row", r);
      if (this.row(r, false, KIND_COLOR[f.kind])) this.scout = f.id;
      const pilots = f.rivals.length + 1;
      drawText(ctx, `${kindLabel(f)}${f.kind === "brawl" ? ` (${pilots})` : ""}`, r.x + 6, r.y + 4, KIND_COLOR[f.kind]);
      const vn = (VENUES[f.venue]?.name ?? f.venue).toUpperCase();
      drawText(ctx, vn, r.x + 6, r.y + 14, C.dim, { font: "mini" });
      // the maker in the stands
      if (f.watcher && !portrait) {
        const wx = r.x + 12 + measure(vn, "mini");
        drawLogo(ctx, f.watcher, wx, r.y + 13);
        drawText(ctx, `${MAKERS[f.watcher].short} WATCHING`, wx + 9, r.y + 14, C.dim, { font: "mini" });
      }
      // the stakes on the right: what a win pays, what a loss costs, and how they compare with you
      const right = r.x + r.w - 6;
      const pay = `${f.entry ? `ENTRY ${f.entry} CR  ` : f.scrap ? "HALF PAY  " : ""}WIN ${fightPay(f)} CR`;
      drawText(ctx, pay, right, r.y + 4, C.gold, { font: "mini", align: "right" });
      const stake = fameStakes(c, f);
      const lose = stake.lose ? `-${fameText(stake.lose)}` : "NO FAME LOST";
      const fw = drawText(ctx, `${lose}${stake.lose ? " IF YOU LOSE" : ""}`, right, r.y + 13, C.dim, { font: "mini", align: "right" });
      drawText(ctx, `+${fameText(stake.win)} FAME`, right - fw - 6, r.y + 13, "#e8b8ff", { font: "mini", align: "right" });
      const k = threatRatio(c, f), g = gradeOf(k);
      const gy = r.y + (portrait ? 30 : 21), gx = right - 42;
      this.bar(gx, gy + 1, 42, k / 2, GRADE_COLOR[g]);
      drawText(ctx, g, gx - 5, gy, GRADE_COLOR[g], { font: "mini", align: "right" });
      drawText(ctx, clip(`VS ${versus(f)}`, portrait ? r.w - 90 : gx - 30 - r.x - 130), portrait ? r.x + 6 : r.x + 130, portrait ? r.y + 30 : r.y + 5, "#ffffff", { font: "mini" });
      if (f.contract) drawText(ctx, clip(`${MAKERS[f.contract.maker].short}: ${contractText(f.contract)} (+${f.contract.rep} REP)`, portrait ? r.w - 12 : gx - 30 - r.x - 130), portrait ? r.x + 6 : r.x + 130, portrait ? r.y + 22 : r.y + 21, "#5bff8a", { font: "mini" });
      y += rh;
    }
  }

  private drawScout(A: Rect, f: Fight): void {
    const c = this.career!, ctx = this.ctx;
    const portrait = this.h.view.layout.portrait;
    const venue = VENUES[f.venue];
    const pilots = f.rivals.length + 1;
    drawText(ctx, `${kindLabel(f)} AT ${(venue?.name ?? f.venue).toUpperCase()}`, A.x, A.y, KIND_COLOR[f.kind]);
    // the map: beside the facts in landscape, under them in portrait
    const mapW = portrait ? A.w : 214;
    const infoW = portrait ? A.w : A.w - mapW - 10;
    const LX = 46;
    let y = A.y + 12;
    const fact = (label: string, color: string, lines: string[], textColor = "#ffffff"): void => {
      drawText(ctx, label, A.x, y, color, { font: "mini" });
      for (const l of lines.flatMap((t) => wrap(t, infoW - LX, "mini"))) (drawText(ctx, l, A.x + LX, y, textColor, { font: "mini" }), (y += 8));
      y += 2;
    };
    // the purse: every place that pays, and how this fight's compares with the league's usual
    const places = f.kind === "title" || pilots === 2 ? [`WIN +${fightPay(f, 1)} CR`, `LOSE +${fightPay(f, 2)} CR`] : [`1ST +${fightPay(f, 1)} CR`, `2ND +${fightPay(f, 2)} CR`, `${pilots > 3 ? "3RD+" : "3RD"} +${fightPay(f, 3)} CR`];
    const pct = f.pay ?? 100;
    drawText(ctx, "PAY", A.x, y, C.gold, { font: "mini" });
    let px = A.x + LX;
    for (const [i, t] of places.entries()) {
      drawText(ctx, t, px, y, i === 0 ? C.gold : C.dim, { font: "mini" });
      px += measure(t, "mini") + 10;
    }
    const brawl = f.rivals.length > 1 ? `, ${Math.round(BRAWL_PAY * 100 * (f.rivals.length - 1))}% EXTRA FOR A BRAWL` : "";
    const scale = f.scrap ? "HALF PAY: A SCRAP BOUT" : `${pct > 100 ? `${pct - 100}% OVER THE USUAL PURSE` : pct < 100 ? `${100 - pct}% UNDER THE USUAL PURSE` : "THE USUAL PURSE"}${brawl}`;
    const scaleColor = f.scrap || pct < 100 ? C.hazard : pct > 100 ? "#5bff8a" : C.dim;
    y += 8;
    for (const l of wrap(scale, infoW - LX, "mini")) (drawText(ctx, l, A.x + LX, y, scaleColor, { font: "mini" }), (y += 8));
    y += 2;
    const stake = fameStakes(c, f);
    fact("FAME", "#e8b8ff", [`WIN +${fameText(stake.win)}, ${stake.lose ? `${pilots > 2 ? "LAST PLACE" : "LOSE"} -${fameText(stake.lose)}` : "NONE TO LOSE YET"}. HYPE ADDS MORE CR AND FAME.`], "#e8b8ff");
    // the arena, in words (the picture is in the map panel)
    if (venue) {
      const R = radiusFor(pilots);
      const laid = venueLayout(venue, R, 1);
      const plates = hexesWithin(R).length - laid.voids.length;
      // a small deck can leave a venue's walls, pillars or holes outside it
      const cut = (venue.terrain.length || venue.voids.length) && !laid.terrain.length && !laid.voids.length;
      fact("MAP", "#33c4ff", [`${venue.name}: ${venue.blurb.toUpperCase()}`, `${["", "", "SMALL", "MEDIUM", "LARGE"][R] ?? "LARGE"} DECK, ${plates} PLATES, ${pilots} PILOTS. OFF THE EDGE IS A RING-OUT.${cut ? " AT THIS SIZE NONE OF ITS WALLS, PILLARS OR HOLES ARE IN PLAY." : ""}`]);
    }
    // the maker in the stands
    if (f.watcher) {
      const m = MAKERS[f.watcher];
      const lum = (h: string): number => parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16);
      drawText(ctx, "WATCHING", A.x, y, lum(m.colors[0]) >= lum(m.colors[1]) ? m.colors[0] : m.colors[1], { font: "mini" });
      drawLogo(ctx, f.watcher, A.x + LX, y - 1);
      drawText(ctx, m.name.toUpperCase(), A.x + LX + 10, y, "#ffffff", { font: "mini" });
      y += 8;
      const mine = fitsMaker(c, f.watcher);
      for (const l of wrap(mine ? `WIN ON YOUR ${m.short} PARTS FOR +${WATCHED_REP} REP WITH THEM.` : `FIT A ${m.short} PART AND WIN FOR +${WATCHED_REP} REP WITH THEM.`, infoW - LX, "mini")) {
        drawText(ctx, l, A.x + LX, y, mine ? "#5bff8a" : C.dim, { font: "mini" });
        y += 8;
      }
      y += 2;
    } else if (f.league === "pit" && !f.tutorial) fact("WATCHING", C.dim, ["NO MAKERS YET. THEY START WATCHING IN THE REGIONAL DIVISION."], C.dim);
    if (f.contract) fact("CONTRACT", "#5bff8a", [`FOR ${MAKERS[f.contract.maker].short}: ${contractText(f.contract)}. PAYS ${f.contract.rep} REP AND ${f.contract.credits} CR.`], "#5bff8a");
    const lg = f.kind === "legend" ? LEGENDS.find((l) => l.id === f.rivals[0]?.legend) : undefined;
    if (lg) fact("LEGEND", KIND_COLOR.legend, [`${lg.era}. BEAT THEM FOR DOUBLE FAME AND A PLACE IN THE HALL (${c.hall.length}/${LEGENDS.length} BEATEN).`], KIND_COLOR.legend);
    const mapH = portrait ? Math.min(130, Math.max(84, Math.floor((A.y + A.h - y) * 0.36))) : Math.max(84, y - A.y - 12);
    if (venue) {
      const M = portrait ? { x: A.x, y, w: mapW, h: mapH } : { x: A.x + A.w - mapW, y: A.y, w: mapW, h: mapH };
      this.arenaMap(M, f.venue, pilots, startTurn(f));
      if (portrait) y += mapH + 4;
    }
    if (!portrait) y = Math.max(y, A.y + mapH + 4);
    y += 2;
    // one card per rival
    const n = f.rivals.length;
    const cols = portrait ? 1 : Math.min(3, n);
    const cw = Math.floor((A.w - (cols - 1) * 6) / cols);
    const ch = portrait ? Math.min(150, Math.floor((A.y + A.h - y - 22) / n) - 4) : A.y + A.h - y - 24;
    f.rivals.forEach((rv, i) => {
      const P = { x: A.x + (i % cols) * (cw + 6), y: y + Math.floor(i / cols) * (ch + 4), w: cw, h: ch };
      this.ui.panel(P, PILOT_COLORS[rv.color], "#100e1e");
      const fr = FRAMES[rv.loadout.frame];
      const spr = mechSprite(rv.color, Math.floor(this.h.time() * 2) % 2 ? "idle1" : "idle0", rv.loadout.skin ? { frame: rv.loadout.frame, fits: [], scorch: 0, skin: rv.loadout.skin } : rv.loadout.frame);
      ctx.drawImage(spr.n, P.x + 4, P.y + 2);
      const tx = P.x + spr.buf.w + 6;
      drawText(ctx, rv.name, tx, P.y + 5, PILOT_COLORS[rv.color]);
      const old = rv.rival ? c.rivals.find((x) => x.id === rv.rival) : undefined;
      if (old) drawText(ctx, `RIVAL: YOU ${old.losses}, THEM ${old.wins}`, P.x + P.w - 5, P.y + 6, KIND_COLOR.grudge, { font: "mini", align: "right" });
      drawText(ctx, rv.mechName ?? "", tx, P.y + 15, C.dim, { font: "mini" });
      drawText(ctx, `${frameTitle(rv.loadout)}  ${DIFF_LABEL[rv.difficulty]}`, tx, P.y + 23, "#ffffff", { font: "mini" });
      this.hint({ x: tx, y: P.y + 21, w: P.w - (tx - P.x) - 4, h: 9 }, () => frameTip(fr.id));
      const kit = kitOf(rv.loadout);
      const hp = kitStructure(kit);
      this.pips(tx, P.y + 31, hp, hp, PILOT_COLORS[rv.color]);
      let yy = P.y + Math.max(spr.buf.h, 38);
      const bottom = P.y + P.h - 20;
      const tw = P.w - 22;
      // the frame's passives first: its maker's built-in module and its own
      const passives = frameLines(fr, true);
      if (passives.length && yy < bottom) {
        drawText(ctx, "PASSIVES", P.x + 5, yy, C.gold, { font: "mini" });
        yy += 9;
        for (const t of passives) {
          for (const l of wrap(t, tw, "mini")) {
            if (yy > bottom) break;
            drawText(ctx, l, P.x + 17, yy, "#ffe9a0", { font: "mini" });
            yy += 7;
          }
          yy += 2;
        }
        yy += 3;
      }
      if (yy < bottom && rv.loadout.slots.some((e) => !!e)) {
        drawText(ctx, "MODULES", P.x + 5, yy, C.dim, { font: "mini" });
        yy += 10;
      }
      for (const e of rv.loadout.slots) {
        if (!e || yy > bottom) continue;
        const md = MODULES[e.module];
        roleIcon(ctx, P.x + 5, yy - 2, moduleRole(e.module));
        const label = `${md.name.toUpperCase()}${e.mk >= 2 ? " MK II" : ""}`;
        drawText(ctx, label, P.x + 17, yy, C.text, { font: "mini" });
        const y0 = yy;
        // a passive part says what it does, without a hover
        if (md.passive && md.text) {
          const rest = wrap(md.text[e.mk >= 2 ? 1 : 0].toUpperCase(), tw - measure(label, "mini") - 8, "mini");
          for (const l of rest) {
            if (yy > bottom) break;
            drawText(ctx, l, P.x + 17 + measure(label, "mini") + 8, yy, "#ffe9a0", { font: "mini" });
            yy += 7;
          }
          yy += 3;
        } else yy += 10;
        this.hint({ x: P.x + 4, y: y0 - 2, w: P.w - 8, h: yy - y0 }, () => moduleTip(e.module, e.mk));
      }
      // the deck, as icons
      const counts = new Map<CardId, number>();
      for (const card of rv.loadout.deck) counts.set(card, (counts.get(card) ?? 0) + 1);
      let ix = P.x + 6;
      const iy = P.y + P.h - 13;
      for (const [card, k] of counts) {
        if (ix > P.x + P.w - 20) break;
        const col = TYPE_COLORS[typeOf(card)].frame;
        drawIcon(ctx, iconOf(card), ix, iy, col);
        drawText(ctx, `${k}`, ix + 10, iy + 4, C.dim, { font: "mini" });
        const hr = { x: ix, y: iy, w: 16, h: 10 };
        this.hint(hr, () => cardTip(card, cardLevel(kit, card), `${k} IN THEIR DECK.`));
        ix += 17;
      }
    });
    const by = A.y + A.h - 18;
    if (this.ui.button({ x: A.x, y: by, w: 70, h: 16 }, "BACK", { font: "mini" })) this.scout = null;
    const why = fightProblem(c, f.id);
    if (why) drawText(ctx, why.toUpperCase(), A.x + A.w - 132, by + 5, C.hazard, { font: "mini", align: "right" });
    this.mark("fight", { x: A.x + A.w - 126, y: by, w: 126, h: 16 });
    if (this.ui.button({ x: A.x + A.w - 126, y: by, w: 126, h: 16 }, f.entry ? `FIGHT (${f.entry} CR)` : "FIGHT", { color: C.gold, selected: !why, disabled: !!why })) this.pickFight(f.id);
  }

  /** The arena from above, as it will be for this many pilots: plates, the edge, walls, pillars, holes and start plates, with a key. */
  private arenaMap(M: Rect, venueId: string, pilots: number, turn: number): void {
    const v = VENUES[venueId];
    if (!v) return;
    const ctx = this.ctx;
    this.ui.panel(M, C.edge, "#100e1e");
    const R = radiusFor(pilots);
    const ring = (h: Hex): number => Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r));
    // laid out at this size (a random venue shows one roll of it)
    const l = venueLayout(v, R, 1);
    const voids = new Set(l.voids.map(key));
    const terrain = new Map(l.terrain.map((t) => [key(t.at), t.kind]));
    const starts = new Set(startingSpots(pilots, R, (h) => voids.has(key(h)) || terrain.has(key(h)), turn).map(key));
    // flat-top hexes sized to fit the panel's left part, the key on the right
    const keyW = 92;
    const s = Math.max(2, Math.min((M.h - 8) / (Math.sqrt(3) * (2 * R + 1)), (M.w - keyW - 10) / (3 * R + 2)));
    const cx = M.x + 5 + s * (1.5 * R + 1);
    const cy = M.y + M.h / 2;
    const hexAt = (h: Hex, fill: string, line: string): void => {
      const x = cx + s * 1.5 * h.q, y = cy + s * Math.sqrt(3) * (h.r + h.q / 2);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        ctx.lineTo(x + (s - 0.6) * Math.cos(a), y + (s - 0.6) * Math.sin(a));
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.stroke();
    };
    const COL = { floor: "#3a3654", edge: "#6a2a22", wall: "#8a83a8", pillar: "#ffd23d", hole: "#07060d", start: "#ffffff" };
    const seen = new Set<string>();
    for (const hx of hexesWithin(R)) {
      const k = key(hx);
      const t = terrain.get(k);
      const kind = voids.has(k) ? "hole" : t === "wall" ? "wall" : t === "pillar" ? "pillar" : ring(hx) === R ? "edge" : "floor";
      seen.add(kind);
      hexAt(hx, COL[kind], kind === "hole" ? "#2a2638" : "#100e1e");
      if (starts.has(k)) {
        const x = cx + s * 1.5 * hx.q, y = cy + s * Math.sqrt(3) * (hx.r + hx.q / 2);
        ctx.fillStyle = COL.start;
        ctx.fillRect(Math.round(x - 1), Math.round(y - 1), 2, 2);
      }
    }
    const keys: [keyof typeof COL, string][] = [
      ["floor", "PLATE"],
      ["edge", "EDGE: NEXT TO THE DROP"],
      ["wall", "WALL: BLOCKS MOVES, SHOTS"],
      ["pillar", "PILLAR: COVER, BREAKS"],
      ["hole", "HOLE: A RING-OUT"],
      ["start", "START PLATE"],
    ];
    let ky = M.y + 6;
    const kx = M.x + M.w - keyW;
    for (const [kind, label] of keys) {
      if (kind !== "start" && !seen.has(kind)) continue;
      for (const [i, l] of wrap(label, keyW - 12, "mini").entries()) {
        if (i === 0) {
          ctx.fillStyle = kind === "start" ? "#3a3654" : COL[kind];
          ctx.fillRect(kx, ky, 7, 5);
          if (kind === "start") (ctx.fillStyle = COL.start), ctx.fillRect(kx + 3, ky + 2, 2, 2);
          if (kind === "hole") (ctx.strokeStyle = "#2a2638"), ctx.strokeRect(kx + 0.5, ky + 0.5, 6, 4);
        }
        drawText(ctx, l, kx + 10, ky, C.dim, { font: "mini" });
        ky += 7;
      }
      ky += 2;
    }
  }


  // ------------------------------------------------------------------------------------------ record

  private drawRecord(A: Rect): void {
    const c = this.career!, ctx = this.ctx;
    const portrait = this.h.view.layout.portrait;
    const left: Rect = portrait ? { x: A.x, y: A.y, w: A.w, h: 96 } : { x: A.x, y: A.y, w: 170, h: A.h };
    this.ui.panel(left, PILOT_COLORS[c.color], "#100e1e");
    let y = left.y + 6;
    const line = (k: string, v: string, col = "#ffffff") => {
      drawText(ctx, k, left.x + 8, y, C.dim, { font: "mini" });
      drawText(ctx, v, left.x + left.w - 8, y, col, { font: "mini", align: "right" });
      y += 9;
    };
    drawText(ctx, c.pilot, left.x + 8, y, PILOT_COLORS[c.color]);
    y += 12;
    line("LEAGUE", c.champion ? "WORLD CHAMPION" : LEAGUES[c.league].name);
    line("FAME", fameText(c.fame), "#e8b8ff");
    line("FIGHTS", `${c.stats.fights}`);
    line("WINS - LOSSES", `${c.stats.wins} - ${c.stats.losses}`);
    line("RING-OUTS", `${c.stats.ringouts}`);
    line("TITLES", `${c.stats.titles}${c.champion ? " (CHAMPION)" : ""}`, c.champion ? C.gold : "#ffffff");
    line("LOSING STREAK", `${c.streak}`, c.streak ? C.hazard : "#ffffff");
    if (!portrait) {
      y += 4;
      drawText(ctx, "NAMED RIVALS", left.x + 8, y, C.gold, { font: "mini" });
      y += 9;
      for (const r of c.rivals) {
        line(r.name, `${r.wins}-${r.losses}${r.counter ? ` ${MAKERS[r.counter].short}` : ""}`);
      }
      const next = nextLeague(c.league);
      y += 4;
      if (next && !c.champion) for (const l of wrap(`NEXT: ${LEAGUES[next].name}. BEAT ${LEAGUES[c.league].champion} IN A TITLE BOUT.`, left.w - 16, "mini")) (drawText(ctx, l, left.x + 8, y, C.faint, { font: "mini" }), (y += 7));
    }
    if (c.champion && c.champAt !== undefined && this.ui.button({ x: left.x + 8, y: left.y + left.h - 22, w: left.w - 16, h: 16 }, "CHAMPION'S RECORD", { font: "mini", color: C.gold, selected: true })) this.showFinale();
    const right: Rect = portrait ? { x: A.x, y: A.y + 100, w: A.w, h: A.h - 100 } : { x: A.x + 176, y: A.y, w: A.w - 176, h: A.h };
    this.ui.panel(right, undefined, "#100e1e");
    drawText(ctx, "LOG", right.x + 6, right.y + 5, C.dim, { font: "mini" });
    let ly = right.y + 15;
    for (const entry of c.log) {
      for (const l of wrap(entry, right.w - 12, "mini")) {
        if (ly > right.y + right.h - 8) return;
        drawText(ctx, l, right.x + 6, ly, ly === right.y + 15 ? "#ffffff" : C.text, { font: "mini" });
        ly += 7;
      }
      ly += 2;
    }
  }

  // ------------------------------------------------------------------------------------------ results

  /** The hype summary: the points, what earned them, and what the crowd paid. Returns where the next line goes. */
  private drawHype(r: Rewards, x: number, y: number, w: number): number {
    const ctx = this.ctx, h = r.hype;
    const full = HYPE_TOP_BONUS * 100 * HYPE_PER_PERCENT;
    drawText(ctx, "HYPE", x, y, C.gold);
    drawText(ctx, `${h.points}`, x + w, y, C.gold, { align: "right" });
    // the meter: full when the crowd pays its most
    const bx = x + 32, bw = w - 60;
    ctx.fillStyle = "#221e33";
    ctx.fillRect(bx, y + 2, bw, 4);
    ctx.fillStyle = h.points >= full ? C.live : C.gold;
    ctx.fillRect(bx, y + 2, Math.round(bw * Math.min(1, h.points / full)), 4);
    y += 11;
    const parts = hypeLines(h.tally).map((l) => `${l.n} ${l.label} +${l.points}`);
    if (h.flawless) parts.push(`FLAWLESS +${h.flawless}`);
    if (h.comeback) parts.push(`COMEBACK +${h.comeback}`);
    if (!parts.length) {
      drawText(ctx, "NO HITS LANDED. THE CROWD PAYS FOR A FIGHT.", x, y, C.faint, { font: "mini" });
      return y + 9;
    }
    for (const l of wrap(parts.join(",  "), w, "mini")) (drawText(ctx, l, x, y, C.text, { font: "mini" }), (y += 8));
    drawText(ctx, `CROWD BONUS: ${HYPE_PER_PERCENT} HYPE = +1% CR. +${Math.round(h.bonus * 100)}%`, x, y, C.dim, { font: "mini" });
    drawText(ctx, `+${h.credits} CR, ${h.fame >= 0 ? "+" : ""}${fameText(h.fame)} FAME`, x + w, y, C.gold, { font: "mini", align: "right" });
    return y + 9;
  }

  private drawResults(): void {
    const c = this.career!, r = this.rewards!, ctx = this.ctx;
    const { W, H } = this.h.view.layout;
    this.header(c.pilot);
    const w = Math.min(300, W - 16), h = Math.min(H - 30, 250);
    const P = { x: Math.round(W / 2 - w / 2), y: Math.max(22, Math.round(H / 2 - h / 2)), w, h };
    this.ui.panel(P, r.won ? C.gold : C.hazard, "#100e1e");
    const title = r.champion ? "WORLD CHAMPION" : r.won ? (r.fight.kind === "title" ? "CHAMPION BEATEN" : "VICTORY") : r.lost ? "DEFEAT" : r.drawn ? "DRAW" : `PLACED ${ordinal(r.place)}`;
    drawText(ctx, title, P.x + w / 2, P.y + 8, r.won ? C.gold : r.lost ? C.hazard : "#ffffff", { align: "center", scale: 2 });
    let y = P.y + 30;
    const line = (k: string, v: string, col = "#ffffff") => {
      drawText(ctx, k, P.x + 12, y, C.dim, { font: "mini" });
      drawText(ctx, v, P.x + w - 12, y, col, { font: "mini", align: "right" });
      y += 9;
    };
    line("PURSE", `+${r.credits} CR`, C.gold);
    // before and after, then what moved it (the crowd's share is itemised below too)
    const fame = r.fame - r.hype.fame;
    const signed = (n: number) => `${n >= 0 ? "+" : "-"}${fameText(Math.abs(n))}`;
    line("FAME", `${fameText(r.fameWas)} > ${fameText(r.fameNow)}   ${signed(fame)}${r.hype.fame ? `, CROWD ${signed(r.hype.fame)}` : ""}`, r.fame >= 0 ? "#e8b8ff" : C.hazard);
    y = this.drawHype(r, P.x + 12, y + 2, w - 24) + 3;
    for (const [m, n] of Object.entries(r.rep)) if (n) line(`${MAKERS[m as Exclude<MakerId, "basic">]?.short ?? m} REP`, `+${n}`);
    if (r.stipend) line("SPONSOR STIPEND", `+${r.stipend} CR`, C.gold);
    if (r.contract) line("CONTRACT", r.contract.done ? `DONE: +${r.contract.credits} CR` : "MISSED", r.contract.done ? "#5bff8a" : C.hazard);
    if (r.bill) line("REPAIR BILL", `${r.bill} CR (FRAME DAMAGED)`, C.hazard);
    for (const l of r.lines) {
      for (const part of wrap(l, w - 20, "mini")) (drawText(ctx, part, P.x + w / 2, y + 2, r.promoted || r.champion ? C.gold : "#ffffff", { font: "mini", align: "center" }), (y += 7));
      y += 2;
    }
    if (r.bill) {
      for (const l of wrap("A DAMAGED FRAME FIGHTS WITH LESS STRUCTURE, AND ITS PARTS CAN MALFUNCTION. REPAIR IT NOW OR IN THE WORKSHOP.", w - 24, "mini")) (drawText(ctx, l, P.x + 12, y, C.faint, { font: "mini" }), (y += 7));
      const f = frameOf(c);
      if (f?.owed) {
        y += 3;
        const short = c.credits < f.owed;
        const br = { x: P.x + 12, y, w: w - 24, h: 14 };
        if (this.ui.button(br, short ? `REPAIRS ${f.owed} CR: YOU HAVE ${c.credits}` : `REPAIR NOW: ${f.owed} CR`, { font: "mini", color: C.hazard, disabled: short })) {
          repair(c, f.uid);
          this.persist();
        }
        y += 17;
      } else if (frameOf(c)) {
        drawText(ctx, "REPAIRED", P.x + w / 2, y + 6, "#5bff8a", { font: "mini", align: "center" });
        y += 14;
      }
    }
    y += 4;
    const only = r.salvage.length === 1 && r.salvage[0].kind === "credits" ? r.salvage[0].credits : undefined;
    if (only) line("SCRAP FROM THE WRECK", `+${only} CR`, C.gold);
    if (!this.salvaged) {
      drawText(ctx, "SALVAGE: TAKE ONE", P.x + w / 2, y, C.gold, { font: "mini", align: "center" });
      y += 9;
      for (const s of r.salvage) {
        const label =
          s.kind === "credits" ? `${s.credits} CR IN SCRAP` : s.kind === "module" ? `${MODULES[s.module!].name.toUpperCase()} (MK I)` : `+${s.rep} REP WITH ${MAKERS[s.maker as Exclude<MakerId, "basic">].short}`;
        const br = { x: P.x + 12, y, w: w - 24, h: 14 };
        if (this.ui.button(br, label, { font: "mini", color: C.gold })) {
          takeSalvage(c, s);
          this.salvaged = true;
          this.persist();
        }
        if (s.kind === "module") this.hint(br, () => moduleTip(s.module!, 1));
        y += 17;
      }
    }
    const crowned = r.champion;
    if (this.ui.button({ x: P.x + 12, y: P.y + h - 24, w: w - 24, h: 18 }, !this.salvaged ? "PICK YOUR SALVAGE FIRST" : crowned ? "CLAIM THE CROWN >" : "BACK TO THE HUB", { color: C.gold, selected: this.salvaged, disabled: !this.salvaged })) {
      this.page = crowned ? "finale" : "hub";
      this.tab = "home";
      this.rewards = null;
    }
  }

  // ------------------------------------------------------------------------------------------ the champion

  /** The win screen: the climb as a fame chart, the four title bouts, the score, and on into endless mode. */
  private drawFinale(): void {
    const c = this.career!, ctx = this.ctx;
    const { W, H } = this.h.view.layout;
    const portrait = this.h.view.layout.portrait;
    this.header(c.pilot);
    const P: Rect = { x: 6, y: 20, w: W - 12, h: H - 24 };
    this.ui.panel(P, C.gold, "#100e1e");
    const score = scoreOf(c);
    const n = score?.fights ?? c.stats.fights;
    drawText(ctx, "WORLD CHAMPION", P.x + P.w / 2, P.y + 6, C.gold, { align: "center", scale: 2 });
    drawText(ctx, `${c.pilot} TOOK THE CRUCIBLE IN ${n} MATCHES`, P.x + P.w / 2, P.y + 24, "#ffffff", { font: "mini", align: "center" });
    const top = P.y + 36, foot = P.y + P.h - 24;
    const rw = portrait ? P.w - 16 : Math.min(150, Math.floor(P.w * 0.32));
    const lw = portrait ? P.w - 16 : P.w - 24 - rw;
    const bossH = 44;
    const chartH = portrait ? Math.min(240, Math.floor((foot - top) * 0.45)) : foot - top - bossH - 6;
    const chart: Rect = { x: P.x + 8, y: top, w: lw, h: chartH };
    this.fameChart(chart, c);
    const bosses: Rect = { x: P.x + 8, y: chart.y + chart.h + 6, w: lw, h: bossH };
    this.bossRow(bosses, c);
    const R: Rect = portrait ? { x: P.x + 8, y: bosses.y + bosses.h + 6, w: rw, h: foot - 4 - (bosses.y + bosses.h + 6) } : { x: P.x + P.w - 8 - rw, y: top, w: rw, h: foot - 4 - top };
    this.scoreCard(R, c);
    const br = { x: P.x + P.w / 2 - 90, y: foot, w: 180, h: 18 };
    if (this.ui.button(br, c.finaleSeen ? "BACK TO THE HUB" : "CONTINUE IN ENDLESS MODE >", { color: C.gold, selected: true })) {
      c.finaleSeen = true;
      this.persist();
      this.page = "hub";
      this.tab = "home";
    }
  }

  /** Fame over the career, on a log scale (each league is worth ten times the last), with every title bout marked. */
  private fameChart(R: Rect, c: Career): void {
    const ctx = this.ctx;
    this.ui.panel(R, undefined, "#0b0a16");
    drawText(ctx, "FAME", R.x + 4, R.y + 3, "#e8b8ff", { font: "mini" });
    const end = c.champAt ?? c.stats.fights;
    // the history may have been trimmed: its first entry is fight (fights - length + 1)
    const first = c.stats.fights - c.history.length + 1;
    const pts = c.history.map((e, i) => ({ ...e, n: first + i })).filter((e) => e.n <= end && e.n >= 1);
    if (pts.length < 2) {
      drawText(ctx, "NO FIGHT HISTORY: THIS CAREER STARTED BEFORE THE CHART DID.", R.x + R.w / 2, R.y + R.h / 2, C.faint, { font: "mini", align: "center" });
      return;
    }
    const G: Rect = { x: R.x + 26, y: R.y + 12, w: R.w - 32, h: R.h - 22 };
    const maxF = Math.max(...pts.map((p) => p.fame), 1000);
    const lo = 1, hi = Math.log10(maxF + 10);
    const yOf = (f: number) => Math.round(G.y + G.h - ((Math.log10(Math.max(0, f) + 10) - lo) / (hi - lo)) * G.h);
    const x0 = pts[0].n - 1;
    const xOf = (k: number) => Math.round(G.x + ((k - x0) / Math.max(1, end - x0)) * G.w);
    // league bands, a shade each, named along the bottom
    for (const lg of LEAGUE_ORDER) {
      const inL = pts.filter((p) => p.league === lg);
      if (!inL.length) continue;
      const a = xOf(inL[0].n - 1), b = xOf(inL[inL.length - 1].n);
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = LEAGUE_COLOR[lg];
      ctx.fillRect(a, G.y, Math.max(1, b - a), G.h);
      ctx.globalAlpha = 1;
      const name = LEAGUES[lg].name.replace("THE ", "").replace(" LEAGUE", "");
      if (b - a > measure(name, "mini") + 2) drawText(ctx, name, Math.round((a + b) / 2), G.y + G.h + 3, LEAGUE_COLOR[lg], { font: "mini", align: "center" });
    }
    // gridlines at each power of ten
    for (let f = 100; f <= maxF * 1.01; f *= 10) {
      const y = yOf(f);
      ctx.fillStyle = "#221e33";
      ctx.fillRect(G.x, y, G.w, 1);
      drawText(ctx, f >= 1e6 ? `${f / 1e6}M` : f >= 1000 ? `${f / 1000}K` : `${f}`, G.x - 3, y - 2, C.faint, { font: "mini", align: "right" });
    }
    // the climb
    let px = xOf(x0), py = yOf(0);
    ctx.fillStyle = "#e8b8ff";
    for (const p of pts) {
      const nx = xOf(p.n), ny = yOf(p.fame);
      pixLine(ctx, px, py, nx, ny);
      px = nx;
      py = ny;
    }
    // title bouts: a gold diamond for a win, a red cross for a loss
    for (const p of pts) {
      if (p.kind !== "title") continue;
      const x = xOf(p.n), y = yOf(p.fame);
      ctx.fillStyle = p.won ? C.gold : C.hazard;
      if (p.won) {
        ctx.fillRect(x - 1, y - 2, 3, 5);
        ctx.fillRect(x - 2, y - 1, 5, 3);
      } else for (let k = -2; k <= 2; k++) (ctx.fillRect(x + k, y + k, 1, 1), ctx.fillRect(x + k, y - k, 1, 1));
    }
  }

  /** The four champions: their mechs, and how many tries each took. */
  private bossRow(R: Rect, c: Career): void {
    const ctx = this.ctx;
    const w = Math.floor((R.w - 3 * 4) / 4);
    BOSSES.forEach((b, i) => {
      const r: Rect = { x: R.x + i * (w + 4), y: R.y, w, h: R.h };
      const rec = c.bosses[b.league];
      this.ui.panel(r, LEAGUE_COLOR[b.league], "#100e1e");
      const look = { frame: b.loadout.frame, fits: [], scorch: 0, skin: b.id };
      drawPortrait(ctx, mechSprite(c.color, Math.floor(this.h.time() * 2 + i) % 2 ? "idle1" : "idle0", look), r.x + 2, r.y + 2, 34, r.h - 4);
      const tx = r.x + 38, tw = r.w - 40;
      drawText(ctx, clip(b.name, tw, "mini"), tx, r.y + 5, LEAGUE_COLOR[b.league], { font: "mini" });
      drawText(ctx, clip(LEAGUES[b.league].name, tw, "mini"), tx, r.y + 13, C.dim, { font: "mini" });
      const beat = rec?.beatenAt;
      drawText(ctx, beat ? `MATCH ${beat}` : beat === 0 ? "BEATEN" : "-", tx, r.y + 24, "#ffffff", { font: "mini" });
      drawText(ctx, rec ? `${rec.tries} ${rec.tries === 1 ? "TRY" : "TRIES"}` : "", tx, r.y + 32, rec && rec.tries === 1 ? "#5bff8a" : C.text, { font: "mini" });
    });
  }

  /** The score, its grade, and the career in numbers. */
  private scoreCard(R: Rect, c: Career): void {
    const ctx = this.ctx;
    const sc = scoreOf(c);
    this.ui.panel(R, C.gold, "#100e1e");
    let y = R.y + 6;
    drawText(ctx, "SCORE", R.x + 8, y, C.dim, { font: "mini" });
    if (sc) {
      drawText(ctx, sc.grade, R.x + R.w - 10, y, sc.grade === "S" ? C.gold : "#ffffff", { scale: 3, align: "right" });
      drawText(ctx, sc.points.toLocaleString("en-US"), R.x + 8, y + 9, C.gold, { scale: 2 });
      y += 28;
      drawText(ctx, `${sc.fights} MATCHES. PAR IS ${PAR_FIGHTS}.`, R.x + 8, y, C.text, { font: "mini" });
      y += 11;
    }
    const line = (k: string, v: string, col = "#ffffff") => {
      if (y > R.y + R.h - 8) return;
      drawText(ctx, k, R.x + 8, y, C.dim, { font: "mini" });
      drawText(ctx, clip(v, R.w / 2, "mini"), R.x + R.w - 8, y, col, { font: "mini", align: "right" });
      y += 9;
    };
    const st = c.stats;
    const titles = Object.values(c.bosses).reduce((k, b) => k + (b?.tries ?? 0), 0);
    const fav = favouriteMaker(c);
    line("WINS - LOSSES", `${st.wins} - ${st.losses}`);
    line("TITLE BOUTS", `${titles}`);
    line("RING-OUTS", `${st.ringouts}`);
    line("BEST HYPE", `${st.bestHype}`, C.gold);
    line("LONGEST WIN STREAK", `${st.bestRun}`);
    line("CREDITS WON", `${st.earned.toLocaleString("en-US")} CR`, C.gold);
    line("PEAK FAME", fameText(Math.max(c.fame, ...c.history.map((e) => e.fame))), "#e8b8ff");
    line("FAVOURITE MAKER", fav ? MAKERS[fav as Exclude<MakerId, "basic">].short : "CIRCUIT");
    line("MECH", frameOf(c)?.name ?? "-");
  }
}

/** A one-pixel line in the current fill colour. */
function pixLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let k = 0; k < 2000; k++) {
    ctx.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) (err += dy), (x0 += sx);
    if (e2 <= dx) (err += dx), (y0 += sy);
  }
}

/** The art anchor for the i-th hardpoint: a second Back or Generic slot has its own. */
/** The height of a hardpoint's row: closer together when a mech has many, so the receipt keeps its room. */
const hardpointRow = (n: number): number => (n > 6 ? 13 : 15);

function anchorKey(hps: readonly string[], i: number): string {
  const h = hps[i];
  const before = hps.slice(0, i).filter((x) => x === h).length;
  return before && (h === "back" || h === "generic") ? `${h}2` : h;
}

void inRect;
void summary;
