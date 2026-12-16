// The first bout's coach: walks the player through the scripted plan (story/tutorial.ts) one click at a time. While
// it's on, only the card the round asks for can be played, only into its plate, RECALIBRATE only when it's its turn
// (and only the cards it asks for marked to discard), LURCH only when a round asks for it, and LOCK IN only once the
// plan is right. A box at the top says what to do and an arrow points at it.

import { LURCH, step, type Action, type CardId, type Hex } from "../engine";
import { actionOk, planOk, tossLeft, tutorRound, type TutorMove, type TutorRound } from "../story/tutorial";
import type { Rect } from "./view";

export interface TutorHost {
  /** The round being planned. */
  round(): number;
  /** The plan so far. */
  slots(): (Action | null)[];
  /** The slot the next card goes into (-1: both set). */
  targetSlot(): number;
  /** Where a slot is planned from: the mech, or where slot 1 leaves it. */
  origin(slot: number): Hex;
  /** The card being aimed (LURCH for a flipped card), or null. */
  held(): CardId | null;
  /** Any card in hand flipped to LURCH. */
  flipped(): boolean;
  recalOn(): boolean;
  cardRect(id: CardId | "flipped"): Rect | null;
  handRect(): Rect | null;
  plateRect(h: Hex): Rect | null;
  /** Above the hand, where a card that needs no plate is played. */
  playRect(): Rect | null;
  lockRect(): Rect;
  recalRect(): Rect;
}

export class Tutor {
  constructor(private h: TutorHost) {}

  private get plan(): TutorRound | null {
    return tutorRound(this.h.round());
  }

  /** The move for the next slot to fill, or null (a RECALIBRATE round, or both slots right). */
  private move(): { m: TutorMove; slot: number } | null {
    const r = this.plan;
    if (!r || r.moves === "recal") return null;
    const slots = this.h.slots();
    const k = r.moves.findIndex((m, i) => !actionOk(m, slots[i]));
    return k >= 0 ? { m: r.moves[k], slot: k } : null;
  }

  /** May this card go into the next slot? (`id` is LURCH for a flipped card.) */
  allowCard(id: CardId): boolean {
    const mv = this.move();
    return !!mv && mv.slot === this.h.targetSlot() && mv.m.card === id;
  }

  /** May the card being aimed go to this choice? */
  allowChoice(card: CardId, a: Action): boolean {
    const mv = this.move();
    if (!mv || mv.m.card !== card) return false;
    if (mv.m.dir !== undefined && a.dir !== mv.m.dir) return false;
    if (mv.m.first && !(a.targets ?? []).some((t) => t.q === mv.m.first!.q && t.r === mv.m.first!.r)) return false;
    return true;
  }

  allowRecal(): boolean {
    return this.plan?.moves === "recal";
  }

  /** May a card (this one, or any) be marked to discard? Only the ones the RECALIBRATE round asks for. */
  allowToss(id?: CardId): boolean {
    const r = this.plan;
    if (!r || r.moves !== "recal" || !r.toss?.length) return false;
    return id === undefined || r.toss.includes(id);
  }

  allowFlip(): boolean {
    return this.move()?.m.card === LURCH;
  }

  allowLock(): boolean {
    const r = this.plan;
    return !!r && planOk(r, this.h.slots());
  }

  /** The plate a move ends on (or hits). */
  private plate(mv: { m: TutorMove; slot: number }): Hex | null {
    if (mv.m.first) return mv.m.first;
    if (mv.m.dir === undefined) return null;
    return step(this.h.origin(mv.slot), mv.m.dir);
  }

  /** What to say, what to point at, and a plate to outline (a drag's destination). */
  now(): { text: string; at: Rect | null; mark: Hex | null } | null {
    const r = this.plan;
    if (!r) return null;
    if (r.moves === "recal") {
      if (!this.h.recalOn()) return { text: r.recal ?? "PRESS RECALIBRATE.", at: this.h.recalRect(), mark: null };
      const left = tossLeft(r, this.h.slots()[0]?.toss ?? []);
      if (left.length) return { text: r.tossSay ?? "CLICK THE CARDS TO DISCARD.", at: this.h.cardRect(left[0]), mark: null };
      return { text: r.lock, at: this.h.lockRect(), mark: null };
    }
    const mv = this.move();
    if (!mv) return { text: r.lock, at: this.h.lockRect(), mark: null };
    const plate = this.plate(mv);
    const held = this.h.held();
    if (held === mv.m.card) return { text: mv.m.aim ?? mv.m.say, at: plate ? this.h.plateRect(plate) : this.h.playRect(), mark: null };
    if (mv.m.card === LURCH) {
      if (!this.h.flipped()) return { text: mv.m.say, at: this.h.handRect(), mark: null };
      return { text: "NOW PLAY THE FLIPPED CARD: DRAG IT ONTO THE MARKED PLATE.", at: this.h.cardRect("flipped"), mark: plate };
    }
    return { text: mv.m.say, at: this.h.cardRect(mv.m.card), mark: plate };
  }
}
