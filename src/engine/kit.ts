// Kits: what a loadout brings into a fight. The resolver and the planner read only the Kit, never the catalogue's
// shop data, so a kit can come from the career, a prebuilt or a multiplayer lobby alike.

import type { CardId, Kit } from "./types";
import { BASIC_CARDS, BASIC_DECK, CARDS } from "./carddefs";

export { BASIC_DECK };
import {
  FRAMES,
  MODULES,
  fits,
  frameEnergy,
  frameUpsCost,
  frameStructure,
  modulePrice,
  upgradePrice,
  frameMinDeck,
  MAKER_MODULES,
  moduleCards,
  moduleEnergy,
  PREBUILTS,
  FRAME_ORDER,
  MAX_FRAME_UP,
  upsOf,
  upCount,
  prebuilt,
  cardTier,
  type Loadout,
  type Prebuilt,
} from "./catalogue";
import { BOSS_PREBUILTS, bossById } from "./bosses";

export const HAND_SIZE = 4;
/** The smallest deck any frame allows (the stock Journeyman's). Each frame's own minimum: frameMinDeck. */
export const MIN_DECK = 8;
export const MAX_DECK = 20;
export const MAX_COPIES = 3;
/** Most Structure a frame can lose to unpaid repair bills. */
export const MAX_DAMAGE = 1;

/** The stock kit: a Journeyman Mk I with nothing fitted. */
export function stockKit(): Kit {
  return kitOf({ frame: "journeyman", slots: FRAMES.journeyman.hardpoints.map(() => null), deck: [] });
}

/** Works out a kit from a loadout. It doesn't check the loadout: see loadoutProblem. */
export function kitOf(l: Loadout): Kit {
  const f = FRAMES[l.frame] ?? FRAMES.journeyman;
  const levels: Record<CardId, number> = {};
  const passives: Record<string, number> = {};
  const modules: { id: string; mk: number }[] = [];
  let used = 0;
  for (const e of l.slots) {
    if (!e) continue;
    const def = MODULES[e.module];
    if (!def) continue;
    const mk = e.mk >= 2 ? 2 : 1;
    modules.push({ id: def.id, mk });
    used += moduleEnergy(def, mk);
    for (const c of moduleCards(def, mk)) levels[c] = Math.max(levels[c] ?? 0, mk);
    if (def.passive) passives[def.passive] = Math.max(passives[def.passive] ?? 0, mk);
  }
  // the maker's own module, built into every frame it makes
  const mm = MAKER_MODULES[f.maker];
  if (mm) passives[mm.passive] = Math.max(passives[mm.passive] ?? 0, 1);
  for (const [id, n] of Object.entries(f.passives ?? {})) passives[id] = Math.max(passives[id] ?? 0, n);
  const up = upsOf(l);
  const energy = frameEnergy(f, up);
  const damaged = Math.min(MAX_DAMAGE, l.damaged ?? 0);
  // faulty parts: 15% malfunction chance, 5% less per spare energy, never below 5%
  const faulty = damaged > 0 ? Math.max(0.05, 0.15 - 0.05 * Math.max(0, energy - used)) : 0;
  return {
    frame: f.id,
    up,
    levels,
    passives,
    trait: f.trait,
    hand: HAND_SIZE,
    minDeck: frameMinDeck(f),
    modules,
    energy,
    energyUsed: used,
    faulty,
    ...(l.skin && bossById(l.skin) ? { skin: l.skin } : {}),
  };
}

/** Max Structure for a kit, before repair damage. */
export function kitStructure(k: Kit, damaged = 0): number {
  const f = FRAMES[k.frame] ?? FRAMES.journeyman;
  let hp = frameStructure(f, upsOf(k));
  if (k.passives.reinforced) hp += k.passives.reinforced >= 2 ? 2 : 1;
  if (k.passives.counterweight) hp += k.passives.counterweight >= 2 ? 3 : 2;
  return Math.max(1, hp - Math.min(MAX_DAMAGE, damaged));
}

/** Every card a kit may put in its deck. */
export function allowedCards(k: Kit): Set<CardId> {
  return new Set<CardId>([...BASIC_CARDS, ...Object.keys(k.levels)]);
}

/** A card's level in a kit: 2 for a Mk II module's cards, else 1. */
export const cardLevel = (k: Kit | undefined, card: CardId): number => k?.levels[card] ?? 1;

/** Problems with a loadout, or an empty list if it's legal. */
export function loadoutProblems(l: Loadout): string[] {
  const out: string[] = [];
  const f = FRAMES[l.frame];
  if (!f) return [`unknown frame ${l.frame}`];
  for (const [stat, n] of Object.entries(l.up ?? {}))
    if (!Number.isInteger(n) || n < 0 || n > MAX_FRAME_UP) out.push(`frame ${stat} upgrades must be 0 to ${MAX_FRAME_UP}`);
  if (l.slots.length !== f.hardpoints.length) out.push("wrong number of slots for the frame");
  let used = 0;
  l.slots.forEach((e, i) => {
    if (!e) return;
    const def = MODULES[e.module];
    if (!def) return out.push(`unknown module ${e.module}`);
    if (e.mk !== 1 && e.mk !== 2) out.push(`${def.name}: Mk must be I or II`);
    const h = f.hardpoints[i];
    if (!h || !fits(def, h)) out.push(`${def.name} doesn't fit that slot`);
    used += moduleEnergy(def, e.mk);
  });
  const ids = l.slots.filter(Boolean).map((e) => e!.module);
  if (new Set(ids).size !== ids.length) out.push("each module can be fitted once");
  const energy = frameEnergy(f, upsOf(l));
  if (used > energy) out.push(`modules need ${used} energy; the frame has ${energy}`);
  const deck = deckProblem(l.deck, allowedCards(kitOf(l)), frameMinDeck(f));
  if (deck) out.push(deck);
  return out;
}

/** Copies of a stock card a deck may hold: 4, so a bare frame always has a legal deck (a 5-energy frame needs 14). */
export const STOCK_COPIES = 4;

/** How many copies of a card a deck may hold: 1 of a Tier 3 signature card, 4 of a stock card, else 3. */
export const copiesAllowed = (card: CardId): number => (cardTier(card) >= 3 ? 1 : BASIC_CARDS.includes(card) ? STOCK_COPIES : MAX_COPIES);

/** The fewest cards a deck on this loadout's frame may hold (4 + 2 x the frame's Mk I energy). */
export const minDeckOf = (l: { frame: string }): number => frameMinDeck(FRAMES[l.frame] ?? FRAMES.journeyman);

/** Checks a deck list against the deck-building rules. Returns a reason, or null if it is legal. */
export function deckProblem(cards: readonly CardId[], allowed: ReadonlySet<CardId>, min = MIN_DECK): string | null {
  if (cards.length < min) return `a deck needs at least ${min} cards`;
  if (cards.length > MAX_DECK) return `a deck holds at most ${MAX_DECK} cards`;
  const counts = new Map<CardId, number>();
  for (const c of cards) counts.set(c, (counts.get(c) ?? 0) + 1);
  for (const [c, n] of counts) {
    if (!CARDS[c]) return `unknown card ${c}`;
    if (!allowed.has(c)) return `${CARDS[c].name} needs its module fitted`;
    const most = copiesAllowed(c);
    if (n > most) return most === 1 ? `${CARDS[c].name} is a signature card: 1 copy` : `at most ${most} copies of ${CARDS[c].name}`;
  }
  return null;
}

/**
 * Makes a deck legal for a kit: drops cards it can no longer use, trims copies past the limit and the size past the
 * maximum, then tops it up with basic cards (fewest copies first) to the minimum.
 */
export function fixDeck(deck: readonly CardId[], allowed: ReadonlySet<CardId>, min = MIN_DECK): CardId[] {
  const counts = new Map<CardId, number>();
  const out: CardId[] = [];
  for (const c of deck) {
    if (!allowed.has(c) || !CARDS[c]) continue;
    const n = counts.get(c) ?? 0;
    if (n >= copiesAllowed(c) || out.length >= MAX_DECK) continue;
    counts.set(c, n + 1);
    out.push(c);
  }
  while (out.length < min) {
    const basic = [...BASIC_CARDS].sort((a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0))[0];
    counts.set(basic, (counts.get(basic) ?? 0) + 1);
    out.push(basic);
  }
  return out;
}

/** A frame with nothing fitted and the basic deck, topped up to the frame's minimum: the Standard lobby's frame pick. */
export function bareLoadout(frame: string): Loadout {
  const f = FRAMES[frame] ?? FRAMES.journeyman;
  return { frame: f.id, slots: f.hardpoints.map(() => null), deck: fixDeck(BASIC_DECK, new Set(BASIC_CARDS), frameMinDeck(f)) };
}

/**
 * What a seat can fly in a Standard lobby: "basic" (the stock Journeyman), a prebuilt, or another stock frame
 * ("frame:<id>") with no modules and the basic deck.
 */
export const STANDARD_BUILDS: string[] = [
  "basic",
  ...PREBUILTS.map((p) => p.id),
  ...FRAME_ORDER.filter((f) => f !== "journeyman").map((f) => `frame:${f}`),
  // the champions' mechs: the career unlocks them, in its own hangar list
  ...BOSS_PREBUILTS.map((p) => p.id),
];

/** A prebuilt, an example build or a champion's mech, by id. */
export const anyPrebuilt = (id: string): Prebuilt | undefined => prebuilt(id) ?? BOSS_PREBUILTS.find((p) => p.id === id);

export function standardLoadout(build: string): Loadout | undefined {
  if (build.startsWith("frame:")) return FRAMES[build.slice(6)] ? bareLoadout(build.slice(6)) : undefined;
  return anyPrebuilt(build)?.loadout;
}

export function buildName(build: string): string {
  if (build === "basic") return "STOCK";
  if (build.startsWith("frame:")) return `${(FRAMES[build.slice(6)]?.name ?? "?").toUpperCase()} (STOCK)`;
  return anyPrebuilt(build)?.name ?? build.toUpperCase();
}

/** Copies only the fields a loadout may have, so junk from the network never reaches the engine. Null if malformed. */
export function cleanLoadout(raw: unknown): Loadout | null {
  const x = raw as Record<string, unknown> | null;
  if (!x || typeof x !== "object" || typeof x.frame !== "string" || !FRAMES[x.frame]) return null;
  // older clients sent a frame Mk: Mk II was +1 energy, the same as one energy upgrade
  const up = upsOf(x.up && typeof x.up === "object" ? (x as { up: object }) : { up: { energy: Number(x.mk) === 2 ? 1 : 0 } });
  const slots = Array.isArray(x.slots) ? x.slots.slice(0, 8) : [];
  const deck = Array.isArray(x.deck) ? x.deck.slice(0, MAX_DECK + 1).filter((c): c is CardId => typeof c === "string") : [];
  return {
    frame: x.frame,
    ...(upCount(up) ? { up } : {}),
    slots: slots.map((e) => {
      const q = e as Record<string, unknown> | null;
      return q && typeof q === "object" && typeof q.module === "string" ? { module: q.module, mk: Number(q.mk) === 2 ? 2 : 1 } : null;
    }),
    deck,
  };
}

/** Module energy a loadout fits. */
export const loadoutEnergy = (l: Loadout): number => l.slots.reduce<number>((n, e) => n + (e && MODULES[e.module] ? moduleEnergy(MODULES[e.module], e.mk) : 0), 0);

export const ENERGY_CAPS = [4, 5, 6, 7, 8, 9];

/** What a build costs in the career's credits: the frame and its upgrades, each part and its Mk II. Cards are free. */
export function buildCost(l: Loadout): number {
  const f = FRAMES[l.frame];
  if (!f) return 0;
  let n = f.price + frameUpsCost(f, upsOf(l));
  for (const e of l.slots) {
    const m = e && MODULES[e.module];
    if (m) n += modulePrice(m) + (e.mk >= 2 ? upgradePrice(m) : 0);
  }
  return n;
}

/** The host's cost caps for a lobby (0: no cap). */
export const COST_CAPS = [0, 1000, 2000, 2500, 3500, 5000, 8000];

/** Open Garage: problems with a mech brought to a lobby with these caps (costCap 0: none). */
export function garageProblems(l: Loadout, upCap: number, energyCap = Infinity, tierCap = 3, costCap = 0): string[] {
  const out = loadoutProblems(l);
  const cost = buildCost(l);
  if (costCap > 0 && cost > costCap) out.push(`this build costs ${cost} cr; this lobby allows ${costCap}`);
  const ups = upsOf(l);
  if (Math.max(ups.energy, ups.hp) > upCap) out.push(upCap === 0 ? "this lobby allows no frame upgrades" : `this lobby allows up to ${upCap} of each frame upgrade`);
  const ft = FRAMES[l.frame]?.tier ?? 0;
  if (ft > tierCap) out.push(tierCap === 0 ? "this lobby is stock frames only" : `this lobby allows frames up to tier ${tierCap}`);
  const top = Math.max(0, ...l.slots.map((e) => (e && MODULES[e.module] ? MODULES[e.module].tier : 0)));
  if (top > tierCap) out.push(tierCap === 0 ? "this lobby allows no parts" : `this lobby allows parts up to tier ${tierCap}`);
  const used = loadoutEnergy(l);
  if (used > energyCap) out.push(`your modules use ${used} energy; this lobby allows ${energyCap}`);
  return out;
}
