// The hand, card-game style. Cards sit in an arc along the bottom of the screen; hovering lifts one and shows its
// full rules. Click a card and then a glowing plate, or drag it onto the plate (a curved arrow follows the pointer).
// Cards that need no target (Brace) play when clicked and then confirmed above the hand, or dragged up out of it.
// Right-click or Esc puts a held card back; right-click a card in hand to flip it to LURCH (move 1, SLOW), and again
// to flip it back. Played cards fly into the two order slots; click one to take it back. Cards you don't play stay in
// your hand, and each round ends with a draw of 1 (or, with the match's auto-refill, back up to full when the hand was
// played out). Flipping is an experimental match option, off unless the host turns it on. RECALIBRATE is an order that fills both slots: while it's planned,
// a click on a card marks it to discard. Nothing happens until the round ends; at the next deal the marked cards go
// first, then the new ones fly in edged in blue. When the match shows it, the top card of the draw pile lies face up
// on the pile.
//
// The plan (App.plan) is the source of truth: this module keeps its own picture of where each card is drawn and
// moves the pictures toward wherever the plan says the card belongs, so every change animates the same way.

import { CARDS, cardRules, cardAp, isInstant, isRecal, LURCH, RULES, type Action, type CardId, type EmptyRule, type RecalRule } from "../engine";
import { type Rect, inRect } from "./view";
import type { View } from "./view";
import { type UI, C } from "./ui";
import { drawText, measure, wrap } from "./gfx/font";
import { sfx } from "./audio";
import { badge } from "./telegraph";
import { CW, CH, MW, MH, PW, PH, cardFace, cardMini, cardBack, typeOf, TYPE_COLORS, shortName } from "./cardart";

/** What the hand needs from the app. */
export interface HandHost {
  view: View;
  ui: UI;
  matchNo(): number;
  /** The round being planned, from the match state. */
  round(): number;
  /** My hand this round, in deal order. */
  hand(): CardId[];
  /** My draw and discard pile sizes, from the match state. */
  piles(): { draw: number; discard: number } | null;
  /** Planning, my mech alive, no replay playing (locked or not). */
  planning(): boolean;
  locked(): boolean;
  /**
   * What each order slot holds: a card's action, an empty slot ("idle"; `recal` set when a RECALIBRATE spent it), or
   * what holds it: "wind" (winding up a multi-AP card, `of` is the card), "lock" (a charge from last round, `of` is the
   * card) or a spent Instant (Reboot).
   */
  slots(): (Action | null)[];
  /** The slot the next card goes into, or -1 when both are set. */
  nextSlot(): number;
  /** The level of one of my cards (Mk II cards are level 2). */
  level(id: CardId): number;
  /** Can this card be played right now (AP, Echo, Instant limits)? `of`: for a LURCH, the card flipped to play it. */
  canPlay(id: CardId, of?: CardId): boolean;
  /** Does it need a plate (or several) picked on the board? */
  needsAim(id: CardId): boolean;
  /** Is there a plate to pick at this screen point? */
  canAim(id: CardId, x: number, y: number): boolean;
  /** Pick the plate at this point: "done" plays the card, "step" waits for the next plate, null if nothing there. */
  aimAt(id: CardId, x: number, y: number): "done" | "step" | null;
  /** Where a card's aim starts on screen: my mech, or the plate an earlier slot leaves it on. */
  aimFrom(): { x: number; y: number } | null;
  /** Show (or clear) the glowing plates for a card about to be played (`of`: the card a LURCH is flipped from). */
  setTargeting(id: CardId | null, of?: CardId): void;
  /** A hint for the current aiming step, if the card needs more than one. */
  aimHint(): string;
  /** Play a card that needs no aim. */
  playFree(id: CardId): void;
  /** Forecast: the top of my draw pile, and a new order for it. */
  topCards(): CardId[];
  reorder(order: number[]): void;
  unplay(slot: number): void;
  /** Why RECALIBRATE can't be ordered this round (a charge or an Instant holds a slot), or null if it can. */
  recalProblem(): string | null;
  /** Is a RECALIBRATE planned (both slots)? */
  recalOn(): boolean;
  /** Order a RECALIBRATE (the planned cards come back to the hand), or take it back. */
  setRecal(on: boolean): void;
  /** The cards the planned RECALIBRATE discards. */
  setToss(toss: CardId[]): void;
  /** How many cards a RECALIBRATE that discards `toss` cards would draw at the end of the round. */
  recalDraws(toss: number): number;
  /** Last round's RECALIBRATE, if I made one: what it discarded, drew and repaired. */
  recalLast(): { tossed: number; drew: number; repaired: number } | null;
  /** My Structure. */
  hp(): { hp: number; max: number } | null;
  /** Can cards be flipped to LURCH (card matches)? */
  lurchOk(): boolean;
  /** The match's experimental card rules: what an empty hand does, and how RECALIBRATE works. */
  emptyRule(): EmptyRule;
  recalRule(): RecalRule;
  /** "now" RecalRule: make the RECALIBRATE being set up. */
  confirmRecal(): void;
  /** May cards (or this card) be marked to discard while a RECALIBRATE is planned? (In the scripted first bout, only
   *  the ones the coach asks for.) */
  tossOk?(id?: CardId): boolean;
  /** Someone else (the first bout's coach) is saying what to do next: drop the idle planning hint. */
  coached?(): boolean;
  /** The top card of my draw pile, when the match shows it (null when hidden, or the pile is empty). */
  nextCard(): CardId | null;
  /** My hand limit: what RECALIBRATE draws back up to. */
  limit(): number;
  /** Still in the match and alive, planning or between rounds: the hand stays on the table. */
  inFight(): boolean;
  lock(): void;
  unlock(): void;
  color(): string;
  /** The resolution being replayed: its seq and the slot playing now. Null when no replay is playing. */
  replay(): { seq: number; slot: number | null; reveal: boolean } | null;
  /** What to say in the strip when there's nothing to plan (spectating, out). */
  idleText(): string;
  inspectSelf(): void;
}

type Zone = "hand" | "slot" | "discard" | "shuffle";

interface VCard {
  uid: number;
  id: CardId;
  /** Position in the dealt hand: hand cards are laid out in this order. */
  order: number;
  zone: Zone;
  slot: number;
  x: number;
  y: number;
  s: number;
  /** 0 = face down, 1 = face up. */
  face: number;
  delay: number;
  launched: boolean;
  /** A white flash when it lands in a slot. */
  flash: number;
  /** Fresh from a RECALIBRATE: a blue edge, fading. */
  fresh?: number;
  /** Marked to discard by the planned RECALIBRATE. */
  toss?: boolean;
  /** Flipped to LURCH (right-click). */
  flipped?: boolean;
  /** The flip turning over, 1 to 0. */
  turn?: number;
  landed: boolean;
}

const LIFT = 14; // how far a hovered card rises
const SINK = 12; // how far a card marked to discard drops
const TOSS_RED = "#ff6a5a";
/** RECALIBRATE's colour: its button, the slots it fills, the edge on the cards it draws. */
export const RECAL_BLUE = "#9fd8ff";
const HOVER_SPREAD = 9; // how far its neighbours step aside
/** The Self Destruct switch beside RECALIBRATE (and LOCK IN, in the classic panel). */
export const SD_W = 13; // odd, so the 7-pixel skull sits dead centre

export class HandUI {
  cards: VCard[] = [];
  private uid = 0;
  private match = -1;
  private shownRound = -1;
  private seenSeq = -1;
  private retired = false;
  /** The card being aimed or dragged. */
  private held: number | null = null;
  private heldMode: "click" | "drag" = "click";
  /** A press on a hand card: where, when (ms, real time), and whether holding it flipped the card (a long press is a
   *  right-click). */
  private press: { uid: number; x: number; y: number; ox: number; oy: number; t: number; flipped?: boolean } | null = null;
  private hover: number | null = null;
  /** Shown pile counts: they tick as cards land, and settle on the real counts when nothing is moving. */
  drawShown = 0;
  discardShown = 0;
  private pilePop = { draw: 0, discard: 0 };
  private slotFlash = [0, 0, 0];
  private time = 0;
  /** What last round's RECALIBRATE did, said over the hand for a moment as the next deal shows it. */
  private recalSaid: { text: string; until: number } | null = null;
  /** The hint turns to a warning until then: the last click aimed at a plate the card can't reach. */
  private badUntil = 0;
  /** This round: a card was put back while being aimed (the slot may look filled when it isn't), and LOCK IN has
   *  already asked about the empty slot. */
  private putBack = false;
  private lockAsked = false;
  /** True on a frame where the hand used the pointer, so nothing underneath should react to it. */
  consumed = false;

  constructor(private host: HandHost) {}

  // ------------------------------------------------------------------------------------------ geometry

  get strip(): Rect {
    return this.host.view.layout.hand;
  }

  private get portrait(): boolean {
    return this.host.view.layout.portrait;
  }

  drawPile(): Rect {
    const L = this.host.view.layout;
    return { x: 8, y: L.H - PH - (this.portrait ? 8 : 10), w: PW, h: PH };
  }

  discardPile(): Rect {
    const L = this.host.view.layout;
    return { x: L.W - PW - 8, y: L.H - PH - (this.portrait ? 8 : 10), w: PW, h: PH };
  }

  /** An order slot. Slot 2 is a frame's extra action (FIRST FLIGHT, READY GUARD, LAST STAND), left of the others. */
  slotRect(s: number): Rect {
    const S = this.strip, L = this.host.view.layout;
    if (this.portrait) return { x: S.x + 8 + s * (MW + 5), y: S.y + 4, w: MW, h: MH };
    const right = this.discardPile().x - 10;
    if (s === 2) return { x: right - 3 * MW - 2 * 5 - 4, y: L.H - MH - 10, w: MW, h: MH };
    return { x: right - (2 - s) * MW - (1 - s) * 5, y: L.H - MH - 10, w: MW, h: MH };
  }

  /** How many order slots show: 3 with a frame's extra action. */
  private slotCount(): number {
    return Math.min(3, Math.max(2, this.host.slots().length));
  }

  lockRect(): Rect {
    const S = this.strip, L = this.host.view.layout;
    if (this.portrait) return { x: L.W - 88, y: S.y + 29, w: 82, h: 28 };
    const s0 = this.slotRect(0);
    return { x: s0.x, y: S.y - 24, w: this.discardPile().x + PW - s0.x, h: 18 };
  }

  /** RECALIBRATE, with room on its right for the Self Destruct switch. */
  recalRect(): Rect {
    const r = this.recalRow();
    return { ...r, w: r.w - this.sdSize() - 3 };
  }

  /** The Self Destruct switch (drawn by the host): small, right of RECALIBRATE, behind its guard. */
  sdRect(): Rect {
    const r = this.recalRow();
    const s = this.sdSize();
    return { x: r.x + r.w - s, y: r.y + Math.floor((r.h - s) / 2), w: s, h: s };
  }

  /** Its size: bigger on a phone, for a thumb. */
  private sdSize(): number {
    return this.portrait ? 21 : SD_W;
  }

  private recalRow(): Rect {
    const S = this.strip, L = this.host.view.layout;
    if (this.portrait) return { x: L.W - 88, y: S.y + 4, w: 82, h: 22 };
    const lr = this.lockRect();
    return { x: lr.x, y: lr.y - 17, w: lr.w, h: 13 };
  }

  /** Where hand cards rest (their top edge) and the span they spread across. */
  private handBand(): { top: number; left: number; right: number; cx: number } {
    const L = this.host.view.layout;
    const left = this.drawPile().x + PW + 8;
    const right = this.portrait ? this.discardPile().x - 8 : this.slotRect(this.slotCount() > 2 ? 2 : 0).x - 10;
    const cx = Math.max(left + CW / 2, Math.min(right - CW / 2, L.W / 2));
    return { top: L.H - CH - (this.portrait ? 6 : 4), left, right, cx };
  }

  /** The top of the hint line under the board (on a narrow screen it's on the strip itself: the strip's top). */
  hintTop(): number {
    return this.portrait ? this.strip.y : this.handBand().top - LIFT - 20 - (this.held !== null ? 12 : 0);
  }

  /** Top-left of each hand card at rest, in order, leaving out `skip`. */
  private handSpots(skip: number | null): Map<number, { x: number; y: number }> {
    const inHand = this.cards.filter((c) => c.zone === "hand" && c.uid !== skip).sort((a, b) => a.order - b.order);
    const n = inHand.length;
    const band = this.handBand();
    const room = Math.min(band.right - band.cx, band.cx - band.left) * 2;
    const step = n <= 1 ? 0 : Math.min(CW + 4, (room - CW) / (n - 1));
    const out = new Map<number, { x: number; y: number }>();
    const hi = inHand.findIndex((c) => c.uid === this.hover);
    inHand.forEach((c, i) => {
      const off = i - (n - 1) / 2;
      let x = band.cx - CW / 2 + off * step;
      let y = band.top + Math.round(off * off * 1.5);
      if (hi >= 0 && i !== hi) x += (i < hi ? -1 : 1) * Math.max(0, HOVER_SPREAD - Math.abs(i - hi) * 3);
      if (c.toss) y += SINK;
      if (i === hi) y = band.top - LIFT + (c.toss ? SINK : 0);
      out.set(c.uid, { x: Math.round(x), y: Math.round(y) });
    });
    return out;
  }

  /** Where the aimed card waits while you pick its plate. */
  private heldSpot(): { x: number; y: number } {
    const band = this.handBand();
    return { x: Math.round(band.cx - CW / 2), y: band.top - LIFT - 10 };
  }

  private firstEmpty(): number {
    return this.host.nextSlot();
  }

  /** Can cards be played right now? */
  private live(): boolean {
    return this.host.planning() && !this.host.locked();
  }

  private needsTarget(id: CardId): boolean {
    return this.host.needsAim(id);
  }

  /** Say something in the hint line for a few seconds. */
  say(text: string): void {
    this.recalSaid = { text, until: this.time + 4 };
  }

  /** A RECALIBRATE is planned: cards in hand can be marked to discard. */
  get recalMode(): boolean {
    return this.host.recalOn();
  }

  /** What playing this card does: the card itself, or LURCH when it's flipped. */
  private playOf(c: VCard): CardId {
    return c.flipped ? LURCH : c.id;
  }

  // ------------------------------------------------------------------------------------------ sync

  private spawn(id: CardId, order: number, from: Rect, delay: number, zone: Zone = "hand"): VCard {
    const c: VCard = { uid: ++this.uid, id, order, zone, slot: -1, x: from.x + (from.w - CW) / 2, y: from.y + (from.h - CH) / 2, s: PW / CW, face: 0, delay, launched: false, flash: 0, landed: false };
    this.cards.push(c);
    return c;
  }

  /** Send every card still on screen (of the given zones) to the discard pile, one after another. */
  private discardAll(zones: Zone[], start = 0): number {
    let i = 0;
    const list = this.cards.filter((c) => zones.includes(c.zone)).sort((a, b) => (a.zone === b.zone ? a.order - b.order : a.zone === "slot" ? -1 : 1));
    for (const c of list) {
      c.zone = "discard";
      c.delay = start + i++ * 0.06;
      c.launched = false;
      if (c.uid === this.held) this.drop();
    }
    return i;
  }

  /** Put the aimed card back by hand (not because it was played). */
  private back(): void {
    if (this.held !== null) this.putBack = true;
    this.lockAsked = false;
    this.drop();
  }

  private drop(): void {
    this.held = null;
    this.badUntil = 0;
    this.press = null;
    this.host.setTargeting(null);
  }

  private sync(): void {
    const h = this.host;
    if (h.matchNo() !== this.match) {
      this.match = h.matchNo();
      this.cards = [];
      this.shownRound = -1;
      this.retired = false;
      this.drop();
      const p = h.piles();
      this.drawShown = p ? p.draw + h.hand().length : 0;
      this.discardShown = p?.discard ?? 0;
    }
    const rep = h.replay();
    // a replay began: put down whatever was being aimed; unplayed cards stay in hand for next round
    if (rep && rep.seq !== this.seenSeq) {
      this.seenSeq = rep.seq;
      this.drop();
    }
    if (rep) return;
    if (h.planning()) {
      this.retired = false;
      if (h.round() !== this.shownRound) this.deal();
      else this.reconcile();
    } else if (h.inFight()) {
      // between rounds (action replays, waiting for the others to finish watching): the hand stays where it is
    } else if (!this.retired) {
      // out, spectating or the match is over: clear the table
      this.retired = true;
      this.drop();
      this.discardAll(["hand", "slot"]);
    }
  }

  /** A new round: the played cards go to the discard pile, the rest stay, a reshuffle if the deck ran dry, then the draw. */
  private deal(): void {
    const h = this.host;
    this.shownRound = h.round();
    this.putBack = this.lockAsked = false;
    this.drop();
    const leaving = this.discardAll(["slot"]);
    const recal = h.recalLast();
    const hand = h.hand();
    // cards still in hand keep their place; anything the new hand no longer holds goes to the discard pile (cards a
    // RECALIBRATE marked go, and the unmarked copies stay)
    const want = new Map<CardId, number>();
    for (const c of hand) want.set(c, (want.get(c) ?? 0) + 1);
    const staying = this.cards.filter((c) => c.zone === "hand").sort((a, b) => Number(!!a.toss) - Number(!!b.toss) || a.order - b.order);
    let gone = 0;
    for (const c of staying) {
      c.flipped = false;
      c.turn = 0;
      const n = want.get(c.id) ?? 0;
      // a card the RECALIBRATE discarded goes even when it drew another copy of it: that one flies in fresh
      if (n > 0 && !(recal && c.toss)) {
        want.set(c.id, n - 1);
        c.toss = false;
      } else {
        c.zone = "discard";
        c.delay = leaving * 0.06 + gone++ * (recal ? 0.12 : 0.06);
        c.launched = false;
      }
    }
    const piles = h.piles();
    let t = leaving + gone ? 0.1 + (leaving + gone) * 0.05 : 0.05;
    if (piles) {
      const willShow = this.discardShown + this.cards.filter((c) => c.zone === "discard").length;
      const moved = willShow - piles.discard;
      if (moved > 0) {
        // the discard pile was shuffled back in to draw this hand
        for (let i = 0; i < Math.min(moved, 8); i++) this.spawn("dash", -1, this.discardPile(), t + i * 0.04, "shuffle");
        const ghosts = Math.min(moved, 8);
        this.reshuffleExtra = moved - ghosts;
        t += 0.3 + ghosts * 0.04;
      }
    }
    let order = Math.max(-1, ...this.cards.filter((c) => c.zone === "hand").map((c) => c.order));
    let k = 0;
    // after a RECALIBRATE: a beat between the discards leaving and the new cards, which come edged in blue
    if (recal && gone) t += 0.3;
    for (const [id, n] of want)
      for (let i = 0; i < n; i++) {
        const c = this.spawn(id, ++order, this.drawPile(), t + k++ * (recal ? 0.13 : 0.09));
        if (recal) c.fresh = 1;
      }
    if (recal) {
      const parts = [recal.repaired ? `REPAIRED ${recal.repaired}` : "", recal.tossed ? `DISCARDED ${recal.tossed}` : "", `DREW ${recal.drew}`].filter(Boolean);
      this.recalSaid = { text: `RECALIBRATED: ${parts.join(", ")}`, until: this.time + 4 };
    }
  }

  /** Cards that only count, not fly (a big reshuffle moves more cards than we draw). */
  private reshuffleExtra = 0;

  /** Make the pictures agree with the plan: each played card in its slot, everything else in hand. */
  private reconcile(): void {
    this.reconcileCards();
    for (const c of this.cards) if (c.toss && c.zone !== "hand") c.toss = false;
    // marks belong to a planned RECALIBRATE; they ride on its slot (a one-action one keeps them once marking is done)
    const keep = this.recalMode || (this.host.recalRule() === "slot" && this.host.slots().some(isRecal));
    if (!keep) for (const c of this.cards) c.toss = false;
    else if (!this.host.locked() && this.recalMode) {
      const now = this.tossed(), was = this.host.slots().find(isRecal)?.toss;
      if (!was || now.join() !== was.join()) this.host.setToss(now);
    }
  }

  /** The cards marked to discard, in hand order. */
  private tossed(): CardId[] {
    return this.cards.filter((c) => c.zone === "hand" && c.toss).sort((a, b) => a.order - b.order).map((c) => c.id);
  }

  private toggleToss(c: VCard): void {
    if (this.host.tossOk?.(c.id) === false) return;
    c.toss = !c.toss;
    if (c.uid === this.held) this.drop();
    if (c.toss) sfx.unplay();
    else sfx.select();
    this.host.setToss(this.tossed());
    this.consumed = true;
  }

  /** Flip a hand card to LURCH, or back. */
  private flip(c: VCard): void {
    if (!this.host.lurchOk() || this.recalMode || c.zone !== "hand") return;
    if (c.uid === this.held) this.drop();
    c.flipped = !c.flipped;
    c.turn = 1;
    sfx.card();
    this.consumed = true;
  }

  /** May cards be marked to discard right now? */
  private tossing(): boolean {
    return this.live() && this.recalMode && this.host.tossOk?.() !== false;
  }

  /** Order a RECALIBRATE (if it can be), or take it back. */
  private toggleRecal(): void {
    if (this.recalMode) {
      // a one-action RECALIBRATE stays planned, marks and all, once marking is done
      if (this.host.recalRule() !== "slot") for (const c of this.cards) c.toss = false;
      this.host.setRecal(false);
    } else {
      if (this.host.recalProblem()) return;
      this.drop();
      for (const c of this.cards) c.flipped = false;
      this.host.setRecal(true);
    }
    this.consumed = true;
  }

  /** What the planned RECALIBRATE will do at the end of the round: cards discarded, cards drawn. */
  private recalPreview(): { toss: number; draw: number } {
    const toss = this.tossed().length;
    return { toss, draw: this.host.recalDraws(toss) };
  }

  /** The tab above a hand card that marks it to discard (drawn over every card, so it's never hidden). */
  private tabRect(c: VCard): Rect {
    return { x: Math.round(c.x) + 1, y: Math.round(c.y) - 9, w: 13, h: 10 };
  }

  /** The discard tab under the pointer, if any. */
  private tabAt(x: number, y: number): VCard | null {
    if (!this.tossing()) return null;
    const list = this.cards.filter((c) => c.zone === "hand" && c.launched && c.uid !== this.held && this.host.tossOk?.(c.id) !== false).sort((a, b) => b.order - a.order);
    return list.find((c) => inRect(this.tabRect(c), x, y)) ?? null;
  }

  private reconcileCards(): void {
    // the hand itself can change mid-round: Instants leave it, Reboot, Overclock and Quick Draw draw into it
    const want = new Map<CardId, number>();
    for (const c of this.host.hand()) want.set(c, (want.get(c) ?? 0) + 1);
    const have = this.cards.filter((c) => c.zone === "hand" || c.zone === "slot");
    const seen = new Map<CardId, number>();
    let order = Math.max(-1, ...have.map((c) => c.order));
    // the first copies looked at stay: cards in slots, then unmarked cards, newest first; marked cards go first
    const rank = (c: VCard) => (c.zone === "slot" ? 0 : c.toss ? 2 : 1);
    let gone = 0;
    for (const c of [...have].sort((a, b) => rank(a) - rank(b) || b.order - a.order)) {
      const n = (seen.get(c.id) ?? 0) + 1;
      seen.set(c.id, n);
      if (n > (want.get(c.id) ?? 0)) {
        if (c.uid === this.held) this.drop();
        c.zone = "discard";
        c.delay = gone++ * 0.06;
        c.launched = false;
        c.toss = false;
      }
    }
    let k = 0;
    for (const [id, n] of want) for (let i = seen.get(id) ?? 0; i < n; i++) this.spawn(id, ++order, this.drawPile(), 0.1 + k++ * 0.09);
    const slots = this.host.slots();
    for (let s = 0; s < 3; s++) {
      const a = slots[s];
      // a LURCH is played with the card it was flipped from, showing its LURCH side
      const lurch = a?.kind === LURCH;
      const want = lurch ? (a!.of ?? null) : a && CARDS[a.kind] && !isInstant(a.kind) ? a.kind : null;
      const cur = this.cards.find((c) => c.zone === "slot" && c.slot === s);
      if (cur && (cur.id !== want || !!cur.flipped !== lurch)) {
        cur.zone = "hand";
        cur.slot = -1;
        sfx.unplay();
      }
      if (want && !(cur && cur.id === want && !!cur.flipped === lurch)) {
        const rank = (c: VCard) => (c.uid === this.held ? 0 : !!c.flipped === lurch ? 1 : 2);
        const pick = this.cards.filter((c) => c.zone === "hand" && c.id === want).sort((x, y) => rank(x) - rank(y) || x.order - y.order)[0];
        if (pick) {
          if (pick.uid === this.held) this.drop();
          if (!!pick.flipped !== lurch) pick.turn = 1;
          pick.flipped = lurch;
          pick.zone = "slot";
          pick.slot = s;
          pick.delay = 0;
          pick.launched = true;
          pick.face = 1;
        }
      }
    }
  }

  // ------------------------------------------------------------------------------------------ input

  /** Put down whatever is being aimed (the interface is going away). */
  cancel(): void {
    this.drop();
  }

  /** A card is in hand being aimed. */
  get holding(): boolean {
    return this.held !== null;
  }

  /** The card being aimed, as it plays (LURCH when it's flipped), or null. */
  heldId(): CardId | null {
    const c = this.heldCard();
    return c ? this.playOf(c) : null;
  }

  /** Where a hand card rests (the first copy of `id` not marked to discard, or with "flipped" the first flipped card),
   *  for the tutorial's pointer. Null when there's none in hand. */
  cardRect(id: CardId | "flipped"): Rect | null {
    const spots = this.handSpots(this.held);
    const c = this.cards
      .filter((k) => k.zone === "hand" && k.uid !== this.held && !k.toss && (id === "flipped" ? k.flipped : k.id === id && !k.flipped))
      .sort((a, b) => a.order - b.order)[0];
    const p = c && spots.get(c.uid);
    return p ? { x: p.x, y: p.y, w: CW, h: CH } : null;
  }

  /** Is any card in hand flipped to LURCH? */
  anyFlipped(): boolean {
    return this.cards.some((c) => c.zone === "hand" && c.flipped);
  }

  /** The cards in hand, all together. */
  handRect(): Rect | null {
    const spots = [...this.handSpots(this.held).values()];
    if (!spots.length) return null;
    const x0 = Math.min(...spots.map((p) => p.x)), x1 = Math.max(...spots.map((p) => p.x)) + CW;
    const y0 = Math.min(...spots.map((p) => p.y));
    return { x: x0, y: y0, w: x1 - x0, h: Math.min(CH, this.host.view.layout.H - y0 - 2) };
  }

  /** Is a hand card at this point (cards rise into the board when hovered)? */
  overCard(x: number, y: number): boolean {
    return !!this.cardAt(x, y);
  }

  /** Which hand card is under the pointer, topmost first. */
  private cardAt(x: number, y: number): VCard | null {
    const spots = this.handSpots(this.held);
    const list = this.cards.filter((c) => c.zone === "hand" && c.uid !== this.held && c.launched);
    // the hovered card is on top, then later cards over earlier ones
    list.sort((a, b) => (a.uid === this.hover ? 1 : b.uid === this.hover ? -1 : a.order - b.order));
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      const p = spots.get(c.uid)!;
      const r = { x: p.x, y: p.y, w: CW, h: this.host.view.layout.H - p.y };
      if (inRect(r, x, y)) return c;
    }
    return null;
  }

  private heldCard(): VCard | undefined {
    return this.cards.find((c) => c.uid === this.held);
  }

  private pickUp(c: VCard, mode: "click" | "drag"): void {
    this.held = c.uid;
    this.badUntil = 0;
    this.heldMode = mode;
    const play = this.playOf(c);
    this.host.setTargeting(this.needsTarget(play) ? play : null, c.id);
    sfx.select();
  }

  /** A click over the board that hits nothing the card can go to: say so, and keep the card up. */
  private refuse(): void {
    this.badUntil = this.time + 1.6;
    sfx.clank();
  }

  /** LOCK IN: once, ask first when a card was put back unplayed and its slot is still empty. */
  private lockIn(): void {
    const s = this.firstEmpty();
    const could = s >= 0 && this.cards.some((c) => c.zone === "hand" && this.host.canPlay(this.playOf(c), c.id));
    if (this.putBack && could && !this.lockAsked && !this.recalMode) {
      this.lockAsked = true;
      this.say(`SLOT ${s === 2 ? 3 : s + 1} IS STILL EMPTY. LOCK IN AGAIN TO HOLD.`);
      this.drop();
      sfx.clank();
      return;
    }
    this.host.lock();
    this.drop();
  }

  /** Is the pointer high enough above the hand to play a card that needs no target? */
  private aboveHand(y: number): boolean {
    return y < this.handBand().top - 6;
  }

  /** Is the held card being aimed at the board here (rather than back at the hand, or at a button)? */
  private aimingAt(x: number, y: number): boolean {
    const c = this.heldCard(), v = this.host.view;
    return !!c && this.needsTarget(this.playOf(c)) && this.firstEmpty() >= 0 && this.aboveHand(y) && inRect(v.layout.arena, x, y) && !this.host.ui.overButton(x, y);
  }

  /** Try to play the held card at the pointer. True if it was played. */
  private release(x: number, y: number): "done" | "step" | null {
    const c = this.heldCard();
    if (!c) return null;
    const play = this.playOf(c);
    if (this.firstEmpty() < 0 && !isInstant(play)) return null;
    if (!this.aboveHand(y)) return null;
    if (this.needsTarget(play)) {
      const r = this.host.aimAt(play, x, y);
      if (r === "done") {
        this.held = null;
        this.press = null;
      }
      return r;
    }
    this.drop();
    this.host.playFree(play);
    return "done";
  }

  private input(): void {
    const v = this.host.view, p = v.pointer;
    this.hover = null;
    if (this.host.planning()) {
      for (const k of v.keys) {
        if (k === "Enter" && !this.host.locked()) this.lockIn();
        else if (k === "Escape" && this.host.locked() && this.held === null) this.host.unlock();
      }
    }
    if (!this.live()) {
      if (this.held !== null) this.drop();
      if (p.inside && !p.down) {
        const c = this.cardAt(p.x, p.y);
        if (c) this.hover = c.uid; // look, don't touch
      }
      return;
    }
    if (this.recalMode) return this.recalInput();
    const slotFree = this.firstEmpty() >= 0;
    const canPlay = (c: VCard) => {
      const id = this.playOf(c);
      return (slotFree || isInstant(id)) && this.host.canPlay(id, c.id);
    };
    // cancel
    if (p.rightPressed && this.held !== null) {
      this.back();
      sfx.unplay();
      this.consumed = true;
      return;
    }
    // right-click a card: flip it to LURCH and back
    if (p.rightPressed) {
      const c = this.cardAt(p.x, p.y);
      if (c) {
        this.flip(c);
        return;
      }
    }
    if (p.pressed) {
      const c = this.cardAt(p.x, p.y);
      if (c) {
        this.press = { uid: c.uid, x: p.x, y: p.y, ox: p.x - c.x, oy: p.y - c.y, t: p.downAt || performance.now() };
        this.consumed = true;
      }
    }
    // a long press that stays put flips the card (touch screens have no right-click)
    // (timed by the pointer's own events, so a slow frame can't turn a long press into a click)
    const heldFor = (p.down ? performance.now() : p.released ? p.upAt : 0) - (this.press?.t ?? 0);
    if (this.press && (p.down || p.released) && !this.press.flipped && this.held === null && heldFor > 450 && Math.hypot(p.x - this.press.x, p.y - this.press.y) <= 4) {
      const c = this.cards.find((k) => k.uid === this.press!.uid);
      if (c && this.host.lurchOk()) {
        this.flip(c);
        this.press.flipped = true;
      }
    }
    // a press that moves becomes a drag
    if (this.press && !this.press.flipped && p.down && this.held !== this.press.uid && Math.hypot(p.x - this.press.x, p.y - this.press.y) > 4) {
      const c = this.cards.find((k) => k.uid === this.press!.uid);
      if (c && canPlay(c)) this.pickUp(c, "drag");
      else this.press = null;
    }
    if (p.released) {
      if (this.held !== null && this.heldMode === "drag") {
        const r = this.release(p.x, p.y);
        // over the board but not on a plate it can go to: it stays up, to be aimed with a click
        if (!r && this.aimingAt(p.x, p.y)) {
          this.refuse();
          this.heldMode = "click";
        } else if (!r) this.back();
        // a card that needs more plates stays in hand as a click-aim
        else if (r === "step") this.heldMode = "click";
        this.press = null;
        this.consumed = true;
      } else if (this.press?.flipped) {
        this.press = null;
        this.consumed = true;
      } else if (this.press) {
        // a click on a card: pick it up (or put it back if it was the one in hand)
        const c = this.cards.find((k) => k.uid === this.press!.uid);
        if (c && this.held === c.uid) this.back();
        else if (c && canPlay(c)) this.pickUp(c, "click");
        this.press = null;
        this.consumed = true;
      } else if (this.held !== null) {
        // a click elsewhere while aiming: play it there. A miss on the board keeps it up; a click on the hand puts it
        // back (LOCK IN takes what's aimed so far with it)
        if (!inRect(this.lockRect(), p.x, p.y) && !this.release(p.x, p.y)) {
          if (this.aimingAt(p.x, p.y)) this.refuse();
          else this.back();
        }
        this.consumed = true;
      }
    }
    if (p.inside && this.held === null && !p.down) {
      const c = this.cardAt(p.x, p.y);
      if (c) this.hover = c.uid;
    }
    // keyboard: 1-n pick up a card (cards that need no target play at once), F flips the card under the pointer,
    // C orders RECALIBRATE, Enter locks in
    for (const k of v.keys) {
      const n = Number(k);
      const list = this.cards.filter((c) => c.zone === "hand").sort((a, b) => a.order - b.order);
      if (Number.isInteger(n) && n >= 1 && n <= list.length && canPlay(list[n - 1])) {
        const c = list[n - 1];
        if (this.held === c.uid) this.drop();
        else if (!this.needsTarget(this.playOf(c))) {
          this.drop();
          this.host.playFree(this.playOf(c));
        } else this.pickUp(c, "click");
      }
      if (k === "f" || k === "F") {
        const c = this.heldCard() ?? this.cardAt(p.x, p.y);
        if (c) this.flip(c);
      }
      if (k === "Escape" && this.held !== null) {
        this.back();
        v.keys.length = 0;
        return;
      }
      if (k === "Backspace") {
        const slots = this.host.slots();
        const s = slots[1] ? 1 : slots[0] ? 0 : -1;
        if (s >= 0) this.host.unplay(s);
      }
      if (k === "c" || k === "C") this.toggleRecal();
    }
  }

  /** A RECALIBRATE is planned: a click (or its number, or X over it) marks a card to discard; C or Esc takes the
   *  RECALIBRATE back. */
  private recalInput(): void {
    const v = this.host.view, p = v.pointer;
    if (p.pressed) {
      const c = this.tabAt(p.x, p.y) ?? this.cardAt(p.x, p.y);
      if (c) this.toggleToss(c);
    }
    if (p.inside && !p.down && !this.tabAt(p.x, p.y)) {
      const c = this.cardAt(p.x, p.y);
      if (c) this.hover = c.uid;
    }
    const list = this.cards.filter((c) => c.zone === "hand").sort((a, b) => a.order - b.order);
    for (const k of v.keys) {
      const n = Number(k);
      if (Number.isInteger(n) && n >= 1 && n <= list.length) this.toggleToss(list[n - 1]);
      if (k === "x" || k === "X") {
        const c = this.cardAt(p.x, p.y);
        if (c) this.toggleToss(c);
      }
      if (k === "Escape" || k === "c" || k === "C") {
        this.toggleRecal();
        v.keys.length = 0;
        return;
      }
      if (k === "Backspace") this.toggleRecal();
    }
  }

  // ------------------------------------------------------------------------------------------ update

  update(dt: number, allowInput: boolean): void {
    this.time += dt;
    this.consumed = false;
    this.sync();
    if (allowInput) this.input();
    else this.hover = null;
    const spots = this.handSpots(this.held);
    const p = this.host.view.pointer;
    const ease = (k: number) => 1 - Math.exp(-dt * k);
    this.slotFlash = this.slotFlash.map((f) => Math.max(0, f - dt * 3));
    this.pilePop.draw = Math.max(0, this.pilePop.draw - dt * 6);
    this.pilePop.discard = Math.max(0, this.pilePop.discard - dt * 6);
    for (const c of [...this.cards]) {
      if (c.delay > 0) {
        c.delay -= dt;
        if (c.delay > 0) continue;
      }
      if (!c.launched) {
        c.launched = true;
        if (c.zone === "hand") {
          this.drawShown = Math.max(0, this.drawShown - 1);
          this.pilePop.draw = 1;
          sfx.card();
        } else if (c.zone === "shuffle") {
          this.discardShown = Math.max(0, this.discardShown - 1);
          if (c === this.cards.find((k) => k.zone === "shuffle")) sfx.shuffle();
        } else if (c.zone === "discard") sfx.card();
      }
      let tx = c.x, ty = c.y, ts = 1, k = 16;
      if (c.uid === this.held) {
        const free = !this.needsTarget(c.id);
        if (this.heldMode === "drag" && this.press && (free || !this.aboveHand(p.y))) {
          tx = p.x - this.press.ox;
          ty = p.y - this.press.oy;
          k = 40;
        } else ({ x: tx, y: ty } = this.heldSpot());
      } else if (c.zone === "hand") {
        const sp = spots.get(c.uid);
        if (sp) ({ x: tx, y: ty } = sp);
      } else if (c.zone === "slot") {
        const r = this.slotRect(c.slot);
        ts = MW / CW;
        tx = r.x + (MW - CW) / 2;
        ty = r.y + (MH - CH) / 2;
        k = 14;
      } else {
        const r = c.zone === "discard" ? this.discardPile() : this.drawPile();
        ts = PW / CW;
        tx = r.x + (PW - CW) / 2;
        ty = r.y + (PH - CH) / 2;
        k = 12;
      }
      c.x += (tx - c.x) * ease(k);
      c.y += (ty - c.y) * ease(k);
      c.s += (ts - c.s) * ease(k * 0.8);
      const wantFace = c.zone === "shuffle" ? 0 : c.zone === "discard" ? 0.999 : 1;
      c.face += Math.sign(wantFace - c.face) * Math.min(Math.abs(wantFace - c.face), dt * 4.5);
      c.flash = Math.max(0, c.flash - dt * 5);
      if (c.fresh !== undefined && c.launched && c.face >= 1) c.fresh = Math.max(0, c.fresh - dt * 0.45);
      if (c.turn) c.turn = Math.max(0, c.turn - dt * 5);
      if (c.zone === "slot") {
        if (!c.landed && Math.hypot(tx - c.x, ty - c.y) < 2 && c.s < ts + 0.05) {
          c.landed = true;
          c.flash = 1;
          this.slotFlash[c.slot] = 1;
          sfx.play();
        }
      } else c.landed = false;
      // arrivals at a pile
      if ((c.zone === "discard" || c.zone === "shuffle") && Math.hypot(tx - c.x, ty - c.y) < 3) {
        this.cards.splice(this.cards.indexOf(c), 1);
        if (c.zone === "discard") {
          this.discardShown++;
          this.pilePop.discard = 1;
        } else {
          this.drawShown++;
          this.pilePop.draw = 1;
          if (!this.cards.some((k) => k.zone === "shuffle")) {
            this.drawShown += this.reshuffleExtra;
            this.discardShown = Math.max(0, this.discardShown - this.reshuffleExtra);
            this.reshuffleExtra = 0;
          }
        }
      }
    }
    // nothing moving: the counts settle on the truth
    const piles = this.host.piles();
    const moving = this.cards.some((c) => !c.launched || c.zone === "discard" || c.zone === "shuffle");
    if (piles && !moving && this.host.planning() && this.shownRound === this.host.round()) {
      this.drawShown = piles.draw;
      this.discardShown = piles.discard;
    }
  }

  // ------------------------------------------------------------------------------------------ draw

  private drawCard(ctx: CanvasRenderingContext2D, c: VCard, glow: string | null, dim: boolean): void {
    const w = CW * c.s, h = CH * c.s;
    const cx = c.x + CW / 2, cy = c.y + CH / 2;
    // the flip: squash horizontally, swap faces at the middle
    const f = c.face;
    // flipping to LURCH (or back) turns the card over the same way
    const turn = c.turn ?? 0;
    const sx = Math.max(0.06, Math.abs(f * 2 - 1)) * Math.max(0.06, Math.abs(turn * 2 - 1));
    const dw = Math.max(1, Math.round(w * sx)), dh = Math.round(h);
    const x = Math.round(cx - dw / 2), y = Math.round(cy - dh / 2);
    const mini = c.zone === "slot" && c.s < MW / CW + 0.04 && f > 0.99 && turn === 0;
    const lurch = !!c.flipped !== turn > 0.5;
    const id = lurch ? LURCH : c.id;
    const lv = lurch ? 1 : this.host.level(c.id);
    // (LURCH's art comes in greyscale: it's no real card)
    const img = f < 0.5 ? cardBack() : mini ? cardMini(id, lv) : cardFace(id, lv);
    if (glow) {
      const a = 0.55 + 0.35 * Math.sin(this.time * 5);
      ctx.globalAlpha = a;
      ctx.fillStyle = glow;
      ctx.fillRect(x - 2, y - 1, dw + 4, dh + 2);
      ctx.fillRect(x - 1, y - 2, dw + 2, dh + 4);
      ctx.globalAlpha = 1;
    }
    if (mini) ctx.drawImage(img, Math.round(cx - MW / 2), Math.round(cy - MH / 2));
    else ctx.drawImage(img, x, y, dw, dh);
    if (dim) {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = C.ink;
      ctx.fillRect(x, y, dw, dh);
      ctx.globalAlpha = 1;
    }
    if (c.flash > 0) {
      ctx.globalAlpha = c.flash * 0.8;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y, dw, dh);
      ctx.globalAlpha = 1;
    }
    if (lurch && f >= 0.5 && !mini && dw > 20) {
      // the card it was flipped from, on a tag over the top edge in that card's colour
      const t = shortName(c.id, CW - 6), tw = Math.min(dw, measure(t, "mini") + 5);
      ctx.fillStyle = C.ink;
      ctx.fillRect(x + dw - tw, y - 4, tw, 8);
      drawText(ctx, t, x + dw - tw / 2, y - 2, TYPE_COLORS[typeOf(c.id)].light, { font: "mini", align: "center" });
    }
    if (c.toss && (c.zone === "hand" || c.zone === "discard") && f >= 0.5) {
      // marked to discard: washed red, struck through, labelled
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = TOSS_RED;
      ctx.fillRect(x, y, dw, dh);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = TOSS_RED;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, dw - 1, dh - 1);
      ctx.fillStyle = C.ink;
      ctx.fillRect(x + 2, y + 26, dw - 4, 9);
      drawText(ctx, "DISCARD", x + dw / 2, y + 28, TOSS_RED, { font: "mini", align: "center" });
    }
    if (c.fresh && f >= 0.5 && c.zone === "hand") {
      // drawn by a RECALIBRATE: edged in its blue, with a NEW tag, fading
      ctx.globalAlpha = Math.min(1, c.fresh * 1.5);
      ctx.strokeStyle = RECAL_BLUE;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 1, y - 1, dw + 2, dh + 2);
      ctx.fillStyle = C.ink;
      const nx = Math.round(x + dw / 2);
      ctx.fillRect(nx - 9, y - 9, 18, 8);
      drawText(ctx, "NEW", nx, y - 7, RECAL_BLUE, { font: "mini", align: "center" });
      ctx.globalAlpha = 1;
    }
  }

  private drawPileWidget(ctx: CanvasRenderingContext2D, r: Rect, count: number, label: string, pop: number, tint: string, showCount = true): void {
    const back = cardBack(PW, PH);
    const layers = Math.min(3, count);
    const lift = Math.round(pop * 2);
    for (let i = layers - 1; i >= 0; i--) ctx.drawImage(back, r.x + i, r.y - i - (i === 0 ? lift : 0));
    if (!count) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = "#221e33";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = C.faint;
      ctx.fillRect(r.x, r.y, r.w, 1);
      ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1);
      ctx.fillRect(r.x, r.y, 1, r.h);
      ctx.fillRect(r.x + r.w - 1, r.y, 1, r.h);
      ctx.globalAlpha = 1;
    }
    if (!showCount) return;
    // count badge
    const t = String(count);
    const bw = 4 * t.length + 5;
    ctx.fillStyle = C.ink;
    ctx.fillRect(r.x + r.w - bw + 2, r.y + r.h - 7, bw, 9);
    ctx.fillStyle = tint;
    ctx.fillRect(r.x + r.w - bw + 3, r.y + r.h - 6, bw - 2, 7);
    drawText(ctx, t, r.x + r.w - bw / 2 + 2, r.y + r.h - 5, C.ink, { font: "mini", align: "center" });
    drawText(ctx, label, r.x + r.w / 2, r.y - 8, C.faint, { font: "mini", align: "center" });
    const ui = this.host.ui;
    if (ui.hover(r)) ui.hot = true;
    if (ui.clicked(r) && !this.held) this.host.inspectSelf();
  }

  /** The targeting arrow: a dotted curve from the acting mech to the pointer, with a chevron head. */
  private drawArrow(ctx: CanvasRenderingContext2D, sx: number, sy: number, ex: number, ey: number, color: string): void {
    // a lob: the arc rises with the distance, so a near plate gets a short hop
    const cx = (sx + ex) / 2, cy = Math.min(sy, ey) - Math.min(30, 6 + Math.hypot(ex - sx, ey - sy) * 0.3);
    const pt = (t: number) => ({ x: (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * cx + t * t * ex, y: (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * cy + t * t * ey });
    let len = 0, prev = pt(0);
    for (let i = 1; i <= 40; i++) {
      const q = pt(i / 40);
      len += Math.hypot(q.x - prev.x, q.y - prev.y);
      prev = q;
    }
    const n = Math.max(2, Math.floor(len / 7));
    const shift = (this.time * 2.5) % 1;
    for (let i = 0; i < n; i++) {
      const t = Math.min(0.94, (i + shift) / n);
      const q = pt(t);
      const s = t > 0.7 ? 3 : 2;
      ctx.fillStyle = C.ink;
      ctx.fillRect(Math.round(q.x) - 1, Math.round(q.y) - 1, s + 2, s + 2);
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(q.x), Math.round(q.y), s, s);
    }
    // chevron
    const a = pt(0.9), dx = ex - a.x, dy = ey - a.y, d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d, nx = -uy, ny = ux;
    for (const pass of [0, 1])
      for (let k = 0; k <= 5; k++)
        for (const side of [-1, 1]) {
          const x = Math.round(ex - ux * k + nx * side * k), y = Math.round(ey - uy * k + ny * side * k);
          ctx.fillStyle = pass ? color : C.ink;
          if (pass) ctx.fillRect(x, y, 2, 2);
          else ctx.fillRect(x - 1, y - 1, 4, 4);
        }
  }

  /** A card's full rules beside a point: (x, y) is the card's top-left, w its width. */
  private tooltip(ctx: CanvasRenderingContext2D, c: { id: CardId; x: number; y: number }, head?: string, cw = CW, ch = CH, foot?: string): void {
    const L = this.host.view.layout;
    const def = CARDS[c.id], ty = typeOf(c.id), col = TYPE_COLORS[ty];
    const lv = this.host.level(c.id);
    const ap = cardAp(c.id, lv);
    const w = 118;
    const rules = wrap(cardRules(c.id, lv).toUpperCase(), w - 10, "mini");
    const flavour = wrap(def.flavour.toUpperCase(), w - 10, "mini");
    const top = head ? 9 : 0;
    const h = top + 22 + rules.length * 7 + 4 + flavour.length * 7 + 4 + (foot ? 9 : 0);
    let x = Math.round(c.x + cw + 4);
    let y = Math.max(20, Math.round(c.y + ch - h));
    if (this.portrait) {
      // a narrow screen has no room beside the hand: above the strip, clear of the slots and LOCK IN
      x = Math.max(4, Math.min(L.W - w - 4, Math.round(c.x + cw / 2 - w / 2)));
      y = Math.max(20, this.strip.y - h - 4);
    } else if (x + w > this.slotRect(this.slotCount() > 2 ? 2 : 0).x - 4) x = Math.round(c.x - w - 4);
    this.host.ui.panel({ x, y, w, h }, col.frame, "#100e1e");
    if (head) drawText(ctx, head, x + 6, y + 4, C.gold, { font: "mini" });
    drawText(ctx, def.name + (lv >= 2 ? " MK II" : ""), x + 6, y + top + 4, "#ffffff");
    drawText(ctx, `${ty} - ${ap} AP${ap > 1 ? " (CHARGES)" : ap === 0 ? " (FREE)" : ""}`, x + 6, y + top + 13, col.light, { font: "mini" });
    rules.forEach((l, i) => drawText(ctx, l, x + 6, y + top + 22 + i * 7, C.text, { font: "mini" }));
    const fy = y + top + 22 + rules.length * 7 + 4;
    flavour.forEach((l, i) => drawText(ctx, l, x + 6, fy + i * 7, C.dim, { font: "mini" }));
    if (foot) drawText(ctx, foot, x + 6, fy + flavour.length * 7 + 3, C.gold, { font: "mini" });
  }

  /** A plain panel of wrapped lines over the hand, anchored above `r` (a button). */
  private note(ctx: CanvasRenderingContext2D, r: Rect, title: string, lines: string[], color: string): void {
    const L = this.host.view.layout;
    const w = Math.min(150, L.W - 8);
    const body = lines.flatMap((l) => (l ? wrap(l, w - 12, "mini") : [""]));
    const h = 16 + body.length * 7 + 3;
    const x = Math.max(4, Math.min(L.W - w - 4, Math.round(r.x + r.w - w)));
    const y = Math.max(20, r.y - h - 4);
    this.host.ui.panel({ x, y, w, h }, color, "#100e1e");
    drawText(ctx, title, x + 6, y + 5, color);
    body.forEach((l, i) => drawText(ctx, l, x + 6, y + 16 + i * 7, C.text, { font: "mini" }));
  }

  /** Where the face-up top card sits on the draw pile: a mini card standing on the pile's bottom-left corner. */
  private nextRect(): Rect {
    const dp = this.drawPile();
    return { x: dp.x, y: dp.y + dp.h - MH, w: MW, h: MH };
  }

  /** The face-up top card, while nothing is being dealt (the next card isn't known mid-deal). */
  private shownNext(): CardId | null {
    const h = this.host;
    const piles = h.piles();
    if (!piles || !h.inFight() || h.replay()) return null;
    if (this.drawShown !== piles.draw || this.cards.some((c) => !c.launched || c.zone === "shuffle")) return null;
    return h.nextCard();
  }

  draw(): void {
    const h = this.host, ctx = h.view.ctx, ui = h.ui, L = h.view.layout, S = this.strip, p = h.view.pointer;
    const color = h.color();
    const live = this.live();
    const planning = h.planning();
    const rep = h.replay();
    const setting = this.recalMode && live;
    const recalPlanned = this.recalMode && planning && !rep;
    // the strip
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = "#0b0a15";
    ctx.fillRect(S.x, S.y + (this.portrait ? 0 : 14), S.w, S.h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.edge;
    ctx.fillRect(S.x, S.y + (this.portrait ? 0 : 14), S.w, 1);

    if (!h.piles()) {
      // spectating: nothing of yours to show
      const msg = rep ? (rep.reveal ? "ORDERS REVEALED" : rep.slot !== null ? `SLOT ${rep.slot + 1} RESOLVING` : "RESOLVING") : h.idleText();
      drawText(ctx, msg, L.W / 2, S.y + S.h / 2, C.dim, { font: "mini", align: "center" });
      return;
    }
    // piles: the top card lies face up on the draw pile when the match shows it
    const next = this.shownNext();
    this.drawPileWidget(ctx, this.drawPile(), this.drawShown, next ? "" : "DRAW", this.pilePop.draw, C.gold, !next);
    this.drawPileWidget(ctx, this.discardPile(), this.discardShown, "DISCARD", this.pilePop.discard, "#ff8a6a");
    let nextHover = false;
    if (next) {
      const r = this.nextRect();
      ctx.fillStyle = C.ink;
      ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
      ctx.drawImage(cardMini(next, h.level(next)), r.x, r.y);
      // a RECALIBRATE planned: this is the first card it will draw
      if (setting) {
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(this.time * 5);
        ctx.strokeStyle = RECAL_BLUE;
        ctx.lineWidth = 1;
        ctx.strokeRect(r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3);
        ctx.globalAlpha = 1;
      }
      drawText(ctx, "NEXT", r.x + r.w / 2, r.y - 8, C.gold, { font: "mini", align: "center" });
      // the pile's count, on the card's corner
      const t = String(this.drawShown), bw = 4 * t.length + 5;
      ctx.fillStyle = C.ink;
      ctx.fillRect(r.x + r.w - bw + 2, r.y + r.h - 7, bw, 9);
      ctx.fillStyle = C.gold;
      ctx.fillRect(r.x + r.w - bw + 3, r.y + r.h - 6, bw - 2, 7);
      drawText(ctx, t, r.x + r.w - bw / 2 + 2, r.y + r.h - 5, C.ink, { font: "mini", align: "center" });
      nextHover = inRect(r, p.x, p.y) && p.inside && this.held === null;
      if (nextHover) ui.hot = true;
      if (ui.clicked(r) && !this.held) h.inspectSelf();
    }

    // order slots
    const slots = h.slots();
    const first = this.firstEmpty();
    const pv = this.recalPreview();
    const lim = h.limit();
    const rule = h.recalRule();
    for (let s = 0; s < this.slotCount(); s++) {
      const r = this.slotRect(s);
      const playing = rep && rep.slot === s;
      const ghost = recalPlanned && isRecal(slots[s]);
      const nextSlot = live && !this.recalMode && s === first;
      ctx.fillStyle = C.ink;
      ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
      ctx.fillStyle = nextSlot ? "#1f1a3a" : "#120f22";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      const edge = playing ? "#ffffff" : ghost ? RECAL_BLUE : nextSlot ? color : C.edge;
      for (let i = 0; i < r.w; i += 3) {
        ctx.fillStyle = edge;
        ctx.fillRect(r.x + i, r.y, 2, 1);
        ctx.fillRect(r.x + i, r.y + r.h - 1, 2, 1);
      }
      for (let j = 0; j < r.h; j += 3) {
        ctx.fillRect(r.x, r.y + j, 1, 2);
        ctx.fillRect(r.x + r.w - 1, r.y + j, 1, 2);
      }
      const a = slots[s];
      const filled = this.cards.some((c) => c.zone === "slot" && c.slot === s);
      if (isRecal(a)) {
        // RECALIBRATE in both slots: slot 1 says what it does to the hand, slot 2 the repair (both at the round's end).
        // In one slot, it says what it does to the hand; made at once, what it did.
        const preview = ghost || (rule === "slot" && planning && !rep);
        const handLabel = preview ? `${pv.toss ? `-${pv.toss} ` : ""}+${pv.draw}` : a!.toss?.length ? `-${a!.toss.length}` : `+${h.recalDraws(0)}`;
        const label = a!.now ? `${a!.toss?.length ? `-${a!.toss.length} ` : ""}+${a!.drew ?? 0}` : rule !== "both" ? handLabel : s === 0 ? handLabel : `+${RULES.recalRepair} HP`;
        ctx.drawImage(cardMini("recal", 1, label), r.x, r.y);
      } else if (a && a.kind === "idle") ctx.drawImage(cardMini("idle"), r.x, r.y);
      else if (a && (a.kind === "wind" || a.kind === "lock")) ctx.drawImage(cardMini(a.kind, 1, a.of ? shortName(a.of, MW - 4) : undefined), r.x, r.y);
      else if (a && CARDS[a.kind] && !filled) ctx.drawImage(cardMini(a.kind, h.level(a.kind)), r.x, r.y);
      else if (!a || !filled) drawText(ctx, s === 2 ? "+" : `${s + 1}`, r.x + r.w / 2, r.y + r.h / 2 - 3, nextSlot ? color : C.faint, { font: "big", align: "center" });
      if (this.slotFlash[s] > 0) {
        ctx.globalAlpha = this.slotFlash[s] * 0.5;
        ctx.fillStyle = color;
        ctx.fillRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
        ctx.globalAlpha = 1;
      }
      const over = inRect(r, p.x, p.y) && p.inside;
      if (over && ghost) this.slotNote = s;
      // take a played card (or a RECALIBRATE) back; a windup or a charge can't be
      if (live && a && a.kind !== "wind" && a.kind !== "lock" && (a.kind !== "idle" || isRecal(a)) && !isInstant(a.kind) && !a.now && !a.fixed && this.held === null) {
        if (ui.hover(r)) ui.hot = true;
        if (ui.clicked(r)) {
          h.unplay(s);
          this.consumed = true;
        }
      }
    }
    // cards in slots, then the hand, then anything flying, then the held card
    const order = (c: VCard) => (c.uid === this.held ? 4 : c.zone === "slot" ? 0 : c.zone === "hand" ? (c.uid === this.hover ? 2 : 1) : 3);
    const list = [...this.cards].filter((c) => c.delay <= 0).sort((a, b) => order(a) - order(b) || a.order - b.order);
    for (const c of list) {
      if (c.zone === "slot") {
        this.drawCard(ctx, c, null, false);
        badge(ctx, this.slotRect(c.slot).x - 2, this.slotRect(c.slot).y - 2, c.slot, rep?.slot === c.slot ? "#ffffff" : color);
        continue;
      }
      if (setting) {
        // every card can be marked: no play glow, nothing dimmed
        this.drawCard(ctx, c, null, false);
        continue;
      }
      const play = this.playOf(c);
      const can = c.zone === "hand" && (first >= 0 || isInstant(play)) && h.canPlay(play, c.id);
      const playable = live && can && this.held === null && c.face >= 1;
      this.drawCard(ctx, c, playable || c.uid === this.held ? color : null, c.zone === "hand" && ((!live && planning) || (live && !can)));
    }
    // a RECALIBRATE planned: a tab on each card marks it to discard
    if (this.tossing()) {
      for (const c of this.cards.filter((k) => k.zone === "hand" && k.launched && k.uid !== this.held && k.delay <= 0 && this.host.tossOk?.(k.id) !== false).sort((a, b) => a.order - b.order)) {
        const r = this.tabRect(c), over = inRect(r, p.x, p.y) && p.inside;
        if (over || this.hover === c.uid) ui.hot = true;
        ctx.fillStyle = C.ink;
        ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 1);
        ctx.fillStyle = c.toss ? TOSS_RED : over ? "#3a2a3a" : "#221d36";
        ctx.fillRect(r.x, r.y, r.w, r.h);
        const ink = c.toss ? C.ink : over ? TOSS_RED : C.dim;
        // a small X
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = ink;
          ctx.fillRect(r.x + 4 + i, r.y + 2 + i, 1, 1);
          ctx.fillRect(r.x + 8 - i, r.y + 2 + i, 1, 1);
        }
        if (over || this.hover === c.uid) drawText(ctx, c.toss ? "KEEP" : "DISCARD", r.x + r.w + 3, r.y + 2, c.toss ? "#ffffff" : TOSS_RED, { font: "mini", outline: C.ink });
      }
    }
    // aiming
    const held = this.heldCard();
    if (held && live) {
      const target = this.needsTarget(this.playOf(held));
      if (target && this.aboveHand(p.y) && (this.heldMode === "click" || p.down)) {
        const ok = h.canAim(this.playOf(held), p.x, p.y);
        // the arrow leaves the mech that will act, not the card
        const o = h.aimFrom() ?? { x: held.x + CW / 2, y: held.y + 2 };
        this.drawArrow(ctx, o.x, o.y, p.x, p.y, ok ? color : "#d8d4e4");
      }
      if (!target && this.aboveHand(p.y) && p.inside) {
        ctx.globalAlpha = 0.25 + 0.15 * Math.sin(this.time * 8);
        ctx.fillStyle = color;
        ctx.fillRect(L.arena.x, this.handBand().top - 8, L.arena.w, 2);
        ctx.globalAlpha = 1;
      }
    }
    // Forecast: the top of the draw pile, face up; click a card to put it on top
    const top = live ? h.topCards() : [];
    if (top.length) {
      const dp = this.drawPile();
      const tx = dp.x, ty = dp.y - MH - 22 - (next ? MH - PH + 4 : 0);
      drawText(ctx, "TOP OF DECK", tx, ty - 8, C.gold, { font: "mini" });
      top.forEach((id, i) => {
        const r = { x: tx + i * (MW + 3), y: ty, w: MW, h: MH };
        ctx.drawImage(cardMini(id, h.level(id)), r.x, r.y);
        drawText(ctx, `${i + 1}`, r.x + 2, r.y + MH + 2, i === 0 ? C.gold : C.dim, { font: "mini" });
        if (ui.hover(r) && !this.recalMode) {
          ui.hot = true;
          if (i > 0) drawText(ctx, "TO TOP", r.x + MW / 2, r.y + MH + 2, "#ffffff", { font: "mini", align: "center" });
        }
        if (i > 0 && !this.recalMode && ui.clicked(r)) {
          const order = top.map((_, k) => k);
          order.splice(i, 1);
          order.unshift(i);
          h.reorder(order);
          this.consumed = true;
        }
      });
    }

    // hint, buttons
    const why = h.recalProblem();
    const said = this.recalSaid && this.time < this.recalSaid.until ? this.recalSaid.text : "";
    const rule2 = h.recalRule();
    const recalNow =
      rule2 === "now"
        ? `CONFIRM TO DISCARD ${pv.toss} AND DRAW ${pv.draw} NOW. IT CAN'T BE TAKEN BACK`
        : `AT ROUND END: ${rule2 === "both" ? `REPAIR ${RULES.recalRepair}, ` : ""}${pv.toss ? `DISCARD ${pv.toss}, ` : ""}DRAW ${pv.draw}`;
    const touch = h.view.touch, tap = touch ? "TAP" : "CLICK";
    const cancel = touch ? "TAP YOUR HAND TO CANCEL" : "RIGHT-CLICK TO CANCEL";
    const bad = !!held && this.time < this.badUntil;
    let hint = "";
    let blue = setting;
    if (rep) hint = rep.reveal ? "ORDERS REVEALED" : rep.slot !== null ? `SLOT ${rep.slot + 1} RESOLVING` : "RESOLVING";
    else if (!planning) hint = h.idleText();
    else if (h.locked()) hint = recalPlanned ? `LOCKED IN. ${recalNow}.` : "LOCKED IN. WAITING FOR THE OTHER PILOTS.";
    else if (setting) hint = pv.toss ? `RECALIBRATING. ${recalNow}` : `RECALIBRATING: ${tap} CARDS TO DISCARD. ${recalNow}`;
    else if (bad) hint = `IT CAN'T GO THERE. PICK A GLOWING PLATE. ${cancel}`;
    else if (held) hint = this.needsTarget(this.playOf(held)) ? h.aimHint() || `PICK A GLOWING PLATE. ${cancel}` : `${tap} ABOVE YOUR HAND TO PLAY IT`;
    else if (said) {
      hint = said;
      blue = true;
    } else if (!h.coached?.()) {
      const left = this.cards.filter((c) => c.zone === "hand").length;
      if (first < 0) hint = "BOTH SLOTS SET. LOCK IN WHEN READY.";
      else if (left === 0 && h.emptyRule() === "refill") hint = `HAND EMPTY: YOU DRAW BACK UP TO ${lim} AT ROUND END. LOCK IN.`;
      else if (left === 0) hint = why ? "HAND EMPTY. LOCK IN TO HOLD." : `HAND EMPTY: RECALIBRATE TO DRAW ${lim}, OR LOCK IN TO HOLD`;
      // the how-to prompt is for the opening rounds: after that it's just noise over the board
      else if (h.round() <= 2) hint = `PLAY A CARD INTO SLOT ${first + 1}.${h.lurchOk() ? ` ${touch ? "HOLD" : "RIGHT-CLICK"} A CARD TO FLIP IT` : ""}`;
    }
    if (this.portrait) {
      const lx = this.slotRect(1).x + MW + 6, rx = this.recalRect().x - 6;
      wrap(hint, rx - lx, "mini").slice(0, 4).forEach((l, i) => drawText(ctx, l, (lx + rx) / 2, S.y + 8 + i * 8, bad ? TOSS_RED : blue ? RECAL_BLUE : C.dim, { font: "mini", align: "center" }));
    } else drawText(ctx, hint, this.handBand().cx, this.hintTop(), bad ? TOSS_RED : blue ? RECAL_BLUE : "#ffffff", { font: "mini", align: "center", outline: C.ink });

    let recalHover = false;
    if (!rep && planning) {
      if (h.locked()) {
        if (ui.button(this.lockRect(), "UNLOCK", { color: C.dim, font: "mini" })) h.unlock();
      } else {
        const lit = !why && !setting && this.cards.filter((c) => c.zone === "hand").length <= 1;
        const label = setting ? (rule2 === "now" ? "CONFIRM" : rule2 === "slot" ? "DONE" : this.portrait ? "CANCEL" : "CANCEL RECAL") : "RECALIBRATE";
        if (ui.button(this.recalRect(), label, { color: RECAL_BLUE, font: "mini", disabled: !!why && !setting, selected: setting || (lit && Math.sin(this.time * 4) > 0), hotkey: touch || this.portrait || why ? undefined : "C" })) {
          if (setting && rule2 === "now") {
            h.confirmRecal();
            this.consumed = true;
          } else this.toggleRecal();
        }
        recalHover = inRect(this.recalRect(), p.x, p.y) && p.inside;
        if (ui.button(this.lockRect(), "LOCK IN", { color, selected: true, font: this.portrait ? "big" : "mini" })) {
          this.lockIn();
        }
      }
    }

    // over everything: what the pointer is on
    const tip = held ?? this.cards.find((c) => c.uid === this.hover);
    if (tip && !setting && (!held || this.heldMode === "click" || !this.aboveHand(p.y))) {
      const flipped = !!tip.flipped;
      const canFlip = live && h.lurchOk() && tip.zone === "hand";
      const how = touch ? "HOLD" : "RIGHT-CLICK";
      const foot = canFlip ? (flipped ? `${how}: FLIP BACK` : `${how}: FLIP TO LURCH`) : undefined;
      this.tooltip(ctx, { ...tip, id: this.playOf(tip) }, flipped ? `FLIPPED ${CARDS[tip.id]?.name ?? ""}` : undefined, CW, CH, foot);
    } else if (next && nextHover) this.tooltip(ctx, { id: next, ...this.nextRect() }, "NEXT CARD YOU DRAW", MW, MH);
    else if (recalHover && !rep && planning && !h.locked()) {
      const lines =
        why && !setting
          ? [rule2 === "both" ? "NEEDS BOTH ACTIONS FREE: A CHARGE OR AN INSTANT HOLDS ONE." : rule2 === "now" && why.includes("once") ? "ONCE A ROUND." : "NEEDS A FREE ACTION."]
          : rule2 === "now"
            ? ["TAKES YOUR FIRST FREE ACTION.", `DISCARD THE CARDS YOU MARK AND DRAW UP TO ${lim} AT ONCE. IT CAN'T BE TAKEN BACK.`]
            : rule2 === "slot"
              ? ["TAKES ONE ACTION.", `AT ROUND END: DISCARD THE CARDS YOU MARK, DRAW UP TO ${lim}.`]
              : ["TAKES BOTH ACTIONS.", `AT ROUND END: REPAIR ${RULES.recalRepair}, DISCARD THE CARDS YOU MARK, DRAW UP TO ${lim}.`];
      this.note(ctx, this.recalRect(), "RECALIBRATE", lines, RECAL_BLUE);
    } else if (this.slotNote >= 0 && recalPlanned) {
      this.note(ctx, this.slotRect(this.slotNote), "RECALIBRATE", [`${recalNow}.`, live ? "CLICK TO TAKE IT BACK." : ""].filter(Boolean), RECAL_BLUE);
    }
    this.slotNote = -1;
  }

  /** The RECALIBRATE slot under the pointer, to explain it this frame (-1: none). */
  private slotNote = -1;
}
