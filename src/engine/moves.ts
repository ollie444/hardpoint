// Small shared rules: the basic moves, RECALIBRATE (an idle slot), and how an action reads in a log. Cards themselves are in carddefs.ts.

import type { Action, CardId, GameMode } from "./types";
import { CARDS, CLASSIC_CARDS, cardAp } from "./carddefs";

/** Stock Structure: a Journeyman Mk I with nothing fitted. */
export const MAX_HP = 4;
export const BUMP_DAMAGE = 1;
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

/** What an idle slot is called: in card mode it recalibrates (discard, draw back up); classic has no deck. */
export const idleName = (mode: GameMode = "cards"): string => (mode === "classic" ? "HOLD" : "RECALIBRATE");

export function actionLabel(a: Action, mode: GameMode = "cards"): string {
  if (a.kind === "idle") return idleName(mode);
  if (a.kind === "wind") return "WINDUP";
  const def = CARDS[a.kind];
  if (!def) return idleName(mode);
  if (a.kind === "echo" && a.of) return `ECHO ${CARDS[a.of]?.name ?? ""}`.trim();
  if ((a.kind === "dash" || a.kind === "sprint") && a.dist) return `${def.name} ${a.dist}`;
  return def.name;
}

export { cardAp };
