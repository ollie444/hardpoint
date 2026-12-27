// Small shared rules: the basic moves, empty slots (HOLD, or a RECALIBRATE, which fills both), and how an action reads
// in a log. Cards themselves are in carddefs.ts.

import type { Action, CardId, GameMode } from "./types";
import { CARDS, CLASSIC_CARDS, cardAp } from "./carddefs";

/** Stock Structure: a Journeyman Mk I with nothing fitted. */
export const MAX_HP = 4;
export const BUMP_DAMAGE = 1;
/**
 * Match rules the balance editor can change (tuning.ts). Play reads these; BUMP_DAMAGE, RECAL_REPAIR and MAX_ROUNDS
 * are the game's own values. `bump`: what a crash deals. `recalRepair`: Structure a RECALIBRATE repairs.
 * `maxRounds`: the round after which a match goes to a decision.
 */
export const RULES = { bump: BUMP_DAMAGE, recalRepair: 1, maxRounds: 15 };
/** Classic mode has no decks; the missile pod reloads once per round instead. */
export const CLASSIC_MISSILES = 1;
/** The four basic cards, in button order. Classic mode plays only these. */
export const MOVE_ORDER: CardId[] = [...CLASSIC_CARDS];

export const IDLE: Action = { kind: "idle" };
/** A slot spent winding up a multi-AP card. */
export const WIND: Action = { kind: "wind" };

/** A card's rules text at a level, as the given mode plays it. */
export function cardRules(id: CardId, level = 1, mode: GameMode = "cards"): string {
  const def = CARDS[id];
  if (!def) return "";
  const text = def.rules[level >= 2 ? 1 : 0];
  return mode === "classic" && id === "missile" ? `${text} Once per round.` : text;
}

/** Kept for older call sites. */
export const moveRules = (id: CardId, mode: GameMode = "cards"): string => cardRules(id, 1, mode);

/** What an empty slot is called: the mech holds still. (`mode` is kept for older call sites.) */
export const idleName = (_mode: GameMode = "cards"): string => "HOLD";

/** The name of RECALIBRATE, the order every card pilot has: both actions, then at the end of the round repair 1,
 *  discard any cards and draw back up to the hand limit. */
export const RECAL_NAME = "RECALIBRATE";

/** Structure a RECALIBRATE repairs. */
export const RECAL_REPAIR = 1;

/** Is this (half of) a RECALIBRATE? */
export const isRecal = (a: Action | null | undefined): boolean => !!a && a.kind === "idle" && !!a.recal;

/** A RECALIBRATE as a plan: both slots, the discards on the first. */
export const recalPlan = (toss: CardId[] = []): [Action, Action] => [{ kind: "idle", recal: true, toss: [...toss] }, { kind: "idle", recal: true }];

export function actionLabel(a: Action, mode: GameMode = "cards"): string {
  if (a.kind === "idle") return a.recal ? RECAL_NAME : idleName(mode);
  if (a.kind === "wind") return "WINDUP";
  const def = CARDS[a.kind];
  if (!def) return idleName(mode);
  if (a.kind === "echo" && a.of) return `ECHO ${CARDS[a.of]?.name ?? ""}`.trim();
  if ((a.kind === "dash" || a.kind === "sprint") && a.dist) return `${def.name} ${a.dist}`;
  return def.name;
}

export { cardAp };
