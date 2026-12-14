// The hand, card-game style. Cards sit in an arc along the bottom of the screen; hovering lifts one and shows its
// full rules. Click a card and then a glowing plate, or drag it onto the plate (a curved arrow follows the pointer).
// Cards that need no target (Brace) play when clicked and then confirmed above the hand, or dragged up out of it.
// Right-click or Esc puts a held card back. Played cards fly into the two order slots; click one to take it back.
// Cards you don't play stay in your hand. Each round ends with a draw: 1 card; or RECALIBRATE (an empty slot): discard
// any cards marked with their tabs, then draw back up to the limit; or a clean reload (an empty hand refilled for
// free), which deals the new hand in gold. Cards that stay in hand stay put: only the new cards fly in.
//
// The plan (App.plan) is the source of truth: this module keeps its own picture of where each card is drawn and
// moves the pictures toward wherever the plan says the card belongs, so every change animates the same way.

import { CARDS, cardRules, cardAp, isInstant, type Action, type CardId, type DrawEntry } from "../engine";
import { type Rect, inRect } from "./view";
import type { View } from "./view";
import { type UI, C } from "./ui";
import { drawText, wrap } from "./gfx/font";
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
   * What each order slot holds: a card's action, RECALIBRATE ("idle"), or what holds it: "wind" (winding up a multi-AP
   * card, `of` is the card), "lock" (a charge from last round, `of` is the card) or a spent Instant (Reboot).
   */
  slots(): (Action | null)[];
  /** The slot the next card goes into, or -1 when both are set. */
  nextSlot(): number;
  /** The level of one of my cards (Mk II cards are level 2). */
  level(id: CardId): number;
  /** Can this card be played right now (AP, Echo, Instant limits)? */
  canPlay(id: CardId): boolean;
  /** Does it need a plate (or several) picked on the board? */
  needsAim(id: CardId): boolean;
  /** Is there a plate to pick at this screen point? */
  canAim(id: CardId, x: number, y: number): boolean;
  /** Pick the plate at this point: "done" plays the card, "step" waits for the next plate, null if nothing there. */
  aimAt(id: CardId, x: number, y: number): "done" | "step" | null;
  /** Where a card's aim starts on screen: my mech, or the plate an earlier slot leaves it on. */
  aimFrom(): { x: number; y: number } | null;
  /** Show (or clear) the glowing plates for a card about to be played. */
  setTargeting(id: CardId | null): void;
  /** A hint for the current aiming step, if the card needs more than one. */
  aimHint(): string;
  /** Play a card that needs no aim. */
  playFree(id: CardId): void;
  /** Forecast: the top of my draw pile, and a new order for it. */
  topCards(): CardId[];
  reorder(order: number[]): void;
  unplay(slot: number): void;
  /** Put RECALIBRATE in the next slot: discard what's marked, then draw back up to the limit. */
  recalibrate(): void;
  /** Is a slot set to RECALIBRATE? Then hand cards can be marked to discard. */
  recalibrating(): boolean;
  /** The cards marked to discard. */
  setToss(ids: CardId[]): void;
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
  /** How my last end-of-round draw went: a clean reload deals in gold; a RECALIBRATE says what it discarded. */
  lastDraw(): DrawEntry | null;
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
  /** A clean reload's gold edge, fading. */
  gold?: number;
  /** Marked to discard when this round's RECALIBRATE goes off. */
  toss?: boolean;
  landed: boolean;
}

const LIFT = 14; // how far a hovered card rises
const SINK = 12; // how far a card marked to discard drops
const TOSS_RED = "#ff6a5a";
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
  private press: { uid: number; x: number; y: number; ox: number; oy: number } | null = null;
  private hover: number | null = null;
  /** Shown pile counts: they tick as cards land, and settle on the real counts when nothing is moving. */
  drawShown = 0;
  discardShown = 0;
  private pilePop = { draw: 0, discard: 0 };
  private slotFlash = [0, 0];
  private time = 0;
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

  slotRect(s: number): Rect {
    const S = this.strip, L = this.host.view.layout;
    if (this.portrait) return { x: S.x + 8 + s * (MW + 5), y: S.y + 4, w: MW, h: MH };
    const right = this.discardPile().x - 10;
    return { x: right - (2 - s) * MW - (1 - s) * 5, y: L.H - MH - 10, w: MW, h: MH };
  }

  lockRect(): Rect {
    const S = this.strip, L = this.host.view.layout;
    if (this.portrait) return { x: L.W - 78, y: S.y + 22, w: 72, h: 22 };
    const s0 = this.slotRect(0);
    return { x: s0.x, y: S.y - 24, w: this.discardPile().x + PW - s0.x, h: 18 };
  }

  /** RECALIBRATE, with room on its right for the Self Destruct switch. */
  recalRect(): Rect {
    const r = this.recalRow();
    return { ...r, w: r.w - SD_W - 3 };
  }

  /** The Self Destruct switch (drawn by the host): small, right of RECALIBRATE, behind its guard. */
  sdRect(): Rect {
    const r = this.recalRow();
    return { x: r.x + r.w - SD_W, y: r.y, w: SD_W, h: SD_W };
  }

  private recalRow(): Rect {
    const S = this.strip, L = this.host.view.layout;
    if (this.portrait) return { x: L.W - 78, y: S.y + 4, w: 72, h: 14 };
    const lr = this.lockRect();
    return { x: lr.x, y: lr.y - 17, w: lr.w, h: 13 };
  }

  /** Where hand cards rest (their top edge) and the span they spread across. */
  private handBand(): { top: number; left: number; right: number; cx: number } {
    const L = this.host.view.layout;
    const left = this.drawPile().x + PW + 8;
    const right = this.portrait ? this.discardPile().x - 8 : this.slotRect(0).x - 10;
    const cx = Math.max(left + CW / 2, Math.min(right - CW / 2, L.W / 2));
    return { top: L.H - CH - (this.portrait ? 6 : 4), left, right, cx };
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

  private drop(): void {
    this.held = null;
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
    this.drop();
    let leaving = this.discardAll(["slot"]);
    // RECALIBRATE: the cards it discarded follow the played ones, the marked ones first
    const last = h.lastDraw();
    for (const id of last?.kind === "pass" ? last.tossed ?? [] : []) {
      const c = this.cards.filter((k) => k.zone === "hand" && k.id === id).sort((a, b) => Number(!!b.toss) - Number(!!a.toss) || a.order - b.order)[0];
      if (!c) continue;
      c.zone = "discard";
      c.delay = leaving++ * 0.06;
      c.launched = false;
    }
    for (const c of this.cards) c.toss = false;
    const hand = h.hand();
    // cards still in hand keep their place; anything the new hand no longer holds goes to the discard pile
    const want = new Map<CardId, number>();
    for (const c of hand) want.set(c, (want.get(c) ?? 0) + 1);
    const staying = this.cards.filter((c) => c.zone === "hand").sort((a, b) => a.order - b.order);
    let gone = 0;
    for (const c of staying) {
      const n = want.get(c.id) ?? 0;
      if (n > 0) want.set(c.id, n - 1);
      else {
        c.zone = "discard";
        c.delay = leaving * 0.06 + gone++ * 0.06;
        c.launched = false;
      }
    }
    const piles = h.piles();
    let t = leaving + gone ? 0.25 + (leaving + gone) * 0.06 : 0.05;
    if (piles) {
      const willShow = this.discardShown + this.cards.filter((c) => c.zone === "discard").length;
      const moved = willShow - piles.discard;
      if (moved > 0) {
        // the discard pile was shuffled back in to draw this hand
        for (let i = 0; i < Math.min(moved, 8); i++) this.spawn("dash", -1, this.discardPile(), t + i * 0.04, "shuffle");
        const ghosts = Math.min(moved, 8);
        this.reshuffleExtra = moved - ghosts;
        t += 0.5 + ghosts * 0.04;
      }
    }
    const gold = last?.kind === "clean";
    let order = Math.max(-1, ...this.cards.filter((c) => c.zone === "hand").map((c) => c.order));
    let k = 0;
    for (const [id, n] of want)
      for (let i = 0; i < n; i++) {
        const c = this.spawn(id, ++order, this.drawPile(), t + k++ * (gold ? 0.12 : 0.09));
        if (gold) c.gold = 1;
      }
  }

  /** Cards that only count, not fly (a big reshuffle moves more cards than we draw). */
  private reshuffleExtra = 0;

  /** Make the pictures agree with the plan: each played card in its slot, everything else in hand. */
  private reconcile(): void {
    this.reconcileCards();
    // marks to discard: only while a slot recalibrates, only on cards still in hand; the plan hears of any change
    const on = this.host.recalibrating();
    for (const c of this.cards) if (c.toss && (!on || c.zone !== "hand")) c.toss = false;
    const ids = this.tossed();
    const key = ids.join(",");
    if (key !== this.tossKey) {
      this.tossKey = key;
      this.host.setToss(ids);
    }
  }

  private tossKey = "";

  /** The cards marked to discard, in hand order. */
  private tossed(): CardId[] {
    return this.cards.filter((c) => c.zone === "hand" && c.toss).sort((a, b) => a.order - b.order).map((c) => c.id);
  }

  private toggleToss(c: VCard): void {
    c.toss = !c.toss;
    if (c.uid === this.held) this.drop();
    if (c.toss) sfx.unplay();
    else sfx.select();
    this.consumed = true;
  }

  /** May cards be marked to discard right now? */
  private tossing(): boolean {
    return this.live() && this.host.recalibrating();
  }

  /** The tab above a hand card that marks it to discard (drawn over every card, so it's never hidden). */
  private tabRect(c: VCard): Rect {
    return { x: Math.round(c.x) + 1, y: Math.round(c.y) - 9, w: 13, h: 10 };
  }

  /** The discard tab under the pointer, if any. */
  private tabAt(x: number, y: number): VCard | null {
    if (!this.tossing()) return null;
    const list = this.cards.filter((c) => c.zone === "hand" && c.launched && c.uid !== this.held).sort((a, b) => b.order - a.order);
    return list.find((c) => inRect(this.tabRect(c), x, y)) ?? null;
  }

  private reconcileCards(): void {
    // the hand itself can change mid-round: Instants leave it, Reboot and Overclock draw into it
    const want = new Map<CardId, number>();
    for (const c of this.host.hand()) want.set(c, (want.get(c) ?? 0) + 1);
    const have = this.cards.filter((c) => c.zone === "hand" || c.zone === "slot");
    const seen = new Map<CardId, number>();
    let order = Math.max(-1, ...have.map((c) => c.order));
    for (const c of [...have].sort((a, b) => (a.zone === b.zone ? b.order - a.order : a.zone === "hand" ? 1 : -1))) {
      const n = (seen.get(c.id) ?? 0) + 1;
      seen.set(c.id, n);
      if (n > (want.get(c.id) ?? 0)) {
        if (c.uid === this.held) this.drop();
        c.zone = "discard";
        c.delay = 0;
        c.launched = false;
      }
    }
    let k = 0;
    for (const [id, n] of want) for (let i = seen.get(id) ?? 0; i < n; i++) this.spawn(id, ++order, this.drawPile(), 0.1 + k++ * 0.09);
    const slots = this.host.slots();
    for (let s = 0; s < 2; s++) {
      const a = slots[s];
      const want = a && CARDS[a.kind] && !isInstant(a.kind) ? a.kind : null;
      const cur = this.cards.find((c) => c.zone === "slot" && c.slot === s);
      if (cur && cur.id !== want) {
        cur.zone = "hand";
        cur.slot = -1;
        sfx.unplay();
      }
      if (want && !(cur && cur.id === want)) {
        const pick = this.cards.filter((c) => c.zone === "hand" && c.id === want).sort((x, y) => (x.uid === this.held ? -1 : y.uid === this.held ? 1 : x.order - y.order))[0];
        if (pick) {
          if (pick.uid === this.held) this.drop();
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
    this.heldMode = mode;
    this.host.setTargeting(this.needsTarget(c.id) ? c.id : null);
    sfx.select();
  }

  /** Is the pointer high enough above the hand to play a card that needs no target? */
  private aboveHand(y: number): boolean {
    return y < this.handBand().top - 6;
  }

  /** Try to play the held card at the pointer. True if it was played. */
  private release(x: number, y: number): "done" | "step" | null {
    const c = this.heldCard();
    if (!c || (this.firstEmpty() < 0 && !isInstant(c.id))) return null;
    if (!this.aboveHand(y)) return null;
    if (this.needsTarget(c.id)) {
      const r = this.host.aimAt(c.id, x, y);
      if (r === "done") {
        this.held = null;
        this.press = null;
      }
      return r;
    }
    this.drop();
    this.host.playFree(c.id);
    return "done";
  }

  private input(): void {
    const v = this.host.view, p = v.pointer;
    this.hover = null;
    if (this.host.planning()) {
      for (const k of v.keys) {
        if (k === "Enter" && !this.host.locked()) {
          this.host.lock();
          this.drop();
        } else if (k === "Escape" && this.host.locked() && this.held === null) this.host.unlock();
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
    const slotFree = this.firstEmpty() >= 0;
    const canPlay = (id: CardId) => (slotFree || isInstant(id)) && this.host.canPlay(id);
    // cancel
    if (p.rightPressed && this.held !== null) {
      this.drop();
      sfx.unplay();
      this.consumed = true;
      return;
    }
    if (p.pressed) {
      const tab = this.tabAt(p.x, p.y);
      if (tab) {
        this.toggleToss(tab);
        return;
      }
    }
    if (p.pressed) {
      const c = this.cardAt(p.x, p.y);
      if (c) {
        this.press = { uid: c.uid, x: p.x, y: p.y, ox: p.x - c.x, oy: p.y - c.y };
        this.consumed = true;
      }
    }
    // a press that moves becomes a drag
    if (this.press && p.down && this.held !== this.press.uid && Math.hypot(p.x - this.press.x, p.y - this.press.y) > 4) {
      const c = this.cards.find((k) => k.uid === this.press!.uid);
      if (c && canPlay(c.id)) this.pickUp(c, "drag");
      else this.press = null;
    }
    if (p.released) {
      if (this.held !== null && this.heldMode === "drag") {
        const r = this.release(p.x, p.y);
        if (!r) this.drop();
        // a card that needs more plates stays in hand as a click-aim
        else if (r === "step") this.heldMode = "click";
        this.press = null;
        this.consumed = true;
      } else if (this.press) {
        // a click on a card: pick it up (or put it back if it was the one in hand)
        const c = this.cards.find((k) => k.uid === this.press!.uid);
        if (c && this.held === c.uid) this.drop();
        else if (c && c.toss) this.toggleToss(c);
        else if (c && canPlay(c.id)) this.pickUp(c, "click");
        // nowhere to play it, but a slot recalibrates: a click marks it to discard
        else if (c && this.tossing()) this.toggleToss(c);
        this.press = null;
        this.consumed = true;
      } else if (this.held !== null) {
        // a click elsewhere while aiming: play it there, or put it back (LOCK IN takes what's aimed so far with it)
        if (!inRect(this.lockRect(), p.x, p.y) && !this.release(p.x, p.y)) this.drop();
        this.consumed = true;
      }
    }
    if (p.inside && this.held === null && !p.down && !this.tabAt(p.x, p.y)) {
      const c = this.cardAt(p.x, p.y);
      if (c) this.hover = c.uid;
    }
    // keyboard: 1-n pick up a card (cards that need no target play at once), C recalibrates, X marks the card under
    // the pointer to discard, Enter locks in
    for (const k of v.keys) {
      const n = Number(k);
      const list = this.cards.filter((c) => c.zone === "hand").sort((a, b) => a.order - b.order);
      if (Number.isInteger(n) && n >= 1 && n <= list.length && canPlay(list[n - 1].id)) {
        const c = list[n - 1];
        if (this.held === c.uid) this.drop();
        else if (!this.needsTarget(c.id)) {
          this.drop();
          this.host.playFree(c.id);
        } else this.pickUp(c, "click");
      }
      if (k === "Escape" && this.held !== null) {
        this.drop();
        v.keys.length = 0;
        return;
      }
      if (k === "Backspace") {
        const slots = this.host.slots();
        const s = slots[1] ? 1 : slots[0] ? 0 : -1;
        if (s >= 0) this.host.unplay(s);
      }
      if ((k === "c" || k === "C") && slotFree) {
        this.drop();
        this.host.recalibrate();
      }
      if ((k === "x" || k === "X") && this.tossing()) {
        const c = this.cardAt(p.x, p.y);
        if (c) this.toggleToss(c);
      }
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
      if (c.gold !== undefined && c.launched) c.gold = Math.max(0, c.gold - dt * 0.6);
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
    const sx = Math.max(0.06, Math.abs(f * 2 - 1));
    const dw = Math.max(1, Math.round(w * sx)), dh = Math.round(h);
    const x = Math.round(cx - dw / 2), y = Math.round(cy - dh / 2);
    const mini = c.zone === "slot" && c.s < MW / CW + 0.04 && f > 0.99;
    const lv = this.host.level(c.id);
    const img = f < 0.5 ? cardBack() : mini ? cardMini(c.id, lv) : cardFace(c.id, lv);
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
    if (c.toss && c.zone === "hand" && f >= 0.5) {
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
    if (c.gold && f >= 0.5) {
      // a clean reload: the fresh hand arrives edged in gold
      ctx.globalAlpha = Math.min(1, c.gold * 1.5);
      ctx.strokeStyle = "#ffd23d";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 1, y - 1, dw + 2, dh + 2);
      ctx.globalAlpha = 1;
    }
  }

  private drawPileWidget(ctx: CanvasRenderingContext2D, r: Rect, count: number, label: string, pop: number, tint: string): void {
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

  private tooltip(ctx: CanvasRenderingContext2D, c: VCard): void {
    const L = this.host.view.layout;
    const def = CARDS[c.id], ty = typeOf(c.id), col = TYPE_COLORS[ty];
    const lv = this.host.level(c.id);
    const ap = cardAp(c.id, lv);
    const w = 118;
    const rules = wrap(cardRules(c.id, lv).toUpperCase(), w - 10, "mini");
    const flavour = wrap(def.flavour.toUpperCase(), w - 10, "mini");
    const h = 22 + rules.length * 7 + 4 + flavour.length * 7 + 4;
    let x = Math.round(c.x + CW + 4);
    if (x + w > L.W - 4) x = Math.round(c.x - w - 4);
    const y = Math.max(20, Math.round(c.y + CH - h));
    this.host.ui.panel({ x, y, w, h }, col.frame, "#100e1e");
    drawText(ctx, def.name + (lv >= 2 ? " MK II" : ""), x + 6, y + 4, "#ffffff");
    drawText(ctx, `${ty} - ${ap} AP${ap > 1 ? " (CHARGES)" : ap === 0 ? " (FREE)" : ""}`, x + 6, y + 13, col.light, { font: "mini" });
    rules.forEach((l, i) => drawText(ctx, l, x + 6, y + 22 + i * 7, C.text, { font: "mini" }));
    const fy = y + 22 + rules.length * 7 + 4;
    flavour.forEach((l, i) => drawText(ctx, l, x + 6, fy + i * 7, C.dim, { font: "mini" }));
  }

  draw(): void {
    const h = this.host, ctx = h.view.ctx, ui = h.ui, L = h.view.layout, S = this.strip, p = h.view.pointer;
    const color = h.color();
    const live = this.live();
    const planning = h.planning();
    const rep = h.replay();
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
    // piles
    this.drawPileWidget(ctx, this.drawPile(), this.drawShown, "DRAW", this.pilePop.draw, C.gold);
    this.drawPileWidget(ctx, this.discardPile(), this.discardShown, "DISCARD", this.pilePop.discard, "#ff8a6a");

    // order slots
    const slots = h.slots();
    const first = this.firstEmpty();
    for (let s = 0; s < 2; s++) {
      const r = this.slotRect(s);
      const playing = rep && rep.slot === s;
      const next = live && s === first;
      ctx.fillStyle = C.ink;
      ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
      ctx.fillStyle = next ? "#1f1a3a" : "#120f22";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      const edge = playing ? "#ffffff" : next ? color : C.edge;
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
      if (a && a.kind === "idle") {
        // RECALIBRATE: the first one carries the discards
        const n = slots.findIndex((x) => x?.kind === "idle") === s ? this.cards.filter((c) => c.zone === "hand" && c.toss).length : 0;
        ctx.drawImage(cardMini("idle", 1, n ? `TOSS ${n}` : undefined), r.x, r.y);
      } else if (a && (a.kind === "wind" || a.kind === "lock")) ctx.drawImage(cardMini(a.kind, 1, a.of ? shortName(a.of, MW - 4) : undefined), r.x, r.y);
      else if (a && CARDS[a.kind] && !filled) ctx.drawImage(cardMini(a.kind, h.level(a.kind)), r.x, r.y);
      else if (!a || !filled) drawText(ctx, `${s + 1}`, r.x + r.w / 2, r.y + r.h / 2 - 3, next ? color : C.faint, { font: "big", align: "center" });
      if (this.slotFlash[s] > 0) {
        ctx.globalAlpha = this.slotFlash[s] * 0.5;
        ctx.fillStyle = color;
        ctx.fillRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
        ctx.globalAlpha = 1;
      }
      // take a played card back (a windup or a charge can't be)
      if (live && a && a.kind !== "wind" && a.kind !== "lock" && !isInstant(a.kind) && this.held === null) {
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
      const can = c.zone === "hand" && (first >= 0 || isInstant(c.id)) && h.canPlay(c.id);
      const playable = live && can && this.held === null && c.face >= 1;
      this.drawCard(ctx, c, playable || c.uid === this.held ? color : null, c.zone === "hand" && ((!live && planning) || (live && !can)));
    }
    // RECALIBRATE: a tab on each card marks it to discard
    if (this.tossing()) {
      for (const c of this.cards.filter((k) => k.zone === "hand" && k.launched && k.uid !== this.held && k.delay <= 0).sort((a, b) => a.order - b.order)) {
        const r = this.tabRect(c), over = inRect(r, p.x, p.y) && p.inside;
        if (over) ui.hot = true;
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
        if (over) drawText(ctx, c.toss ? "KEEP" : "DISCARD", r.x + r.w + 3, r.y + 2, c.toss ? "#ffffff" : TOSS_RED, { font: "mini", outline: C.ink });
      }
    }
    // aiming
    const held = this.heldCard();
    if (held && live) {
      const target = this.needsTarget(held.id);
      if (target && this.aboveHand(p.y) && (this.heldMode === "click" || p.down)) {
        const ok = h.canAim(held.id, p.x, p.y);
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
    // tooltip for the card under the pointer, or the one being aimed
    const tip = held ?? this.cards.find((c) => c.uid === this.hover);
    if (tip && (!held || this.heldMode === "click" || !this.aboveHand(p.y))) this.tooltip(ctx, tip);

    // Forecast: the top of the draw pile, face up; click a card to put it on top
    const top = live ? h.topCards() : [];
    if (top.length) {
      const dp = this.drawPile();
      const tx = dp.x, ty = dp.y - MH - 22;
      drawText(ctx, "TOP OF DECK", tx, ty - 8, C.gold, { font: "mini" });
      top.forEach((id, i) => {
        const r = { x: tx + i * (MW + 3), y: ty, w: MW, h: MH };
        ctx.drawImage(cardMini(id, h.level(id)), r.x, r.y);
        drawText(ctx, `${i + 1}`, r.x + 2, r.y + MH + 2, i === 0 ? C.gold : C.dim, { font: "mini" });
        if (ui.hover(r)) {
          ui.hot = true;
          if (i > 0) drawText(ctx, "TO TOP", r.x + MW / 2, r.y + MH + 2, "#ffffff", { font: "mini", align: "center" });
        }
        if (i > 0 && ui.clicked(r)) {
          const order = top.map((_, k) => k);
          order.splice(i, 1);
          order.unshift(i);
          h.reorder(order);
          this.consumed = true;
        }
      });
    }

    // hint, buttons
    let hint = "";
    if (rep) hint = rep.reveal ? "ORDERS REVEALED" : rep.slot !== null ? `SLOT ${rep.slot + 1} RESOLVING` : "RESOLVING";
    else if (!planning) hint = h.idleText();
    else if (h.locked()) hint = "LOCKED IN. WAITING FOR THE OTHER PILOTS.";
    else if (held) hint = this.needsTarget(held.id) ? h.aimHint() || "PICK A GLOWING PLATE. RIGHT-CLICK TO CANCEL" : "CLICK ABOVE YOUR HAND TO PLAY IT";
    else {
      const left = this.cards.filter((c) => c.zone === "hand").length;
      const toss = this.cards.filter((c) => c.zone === "hand" && c.toss).length;
      if (h.recalibrating() && left > 0) {
        const up = `DRAW BACK UP TO ${h.limit()}`;
        hint = toss ? `RECALIBRATE: DISCARD ${toss}, THEN ${up}` : `RECALIBRATE: TAP X ON ANY CARDS TO DISCARD, THEN ${up}`;
        if (first >= 0) hint += `. OR PLAY A CARD INTO SLOT ${first + 1}`;
      } else if (first < 0) hint = left === 0 ? "HAND EMPTY: A FREE CLEAN RELOAD THIS ROUND. LOCK IN." : "BOTH SLOTS SET. LOCK IN WHEN READY.";
      else if (left === 0) hint = "HAND EMPTY: LOCK IN FOR A FREE CLEAN RELOAD";
      else hint = `PLAY A CARD INTO SLOT ${first + 1}, OR RECALIBRATE: DISCARD ANY, DRAW BACK UP`;
    }
    if (this.portrait) {
      const lx = this.slotRect(1).x + MW + 6, rx = this.recalRect().x - 6;
      wrap(hint, rx - lx, "mini").slice(0, 4).forEach((l, i) => drawText(ctx, l, (lx + rx) / 2, S.y + 8 + i * 8, C.dim, { font: "mini", align: "center" }));
    } else drawText(ctx, hint, this.handBand().cx, this.handBand().top - LIFT - 20 - (held ? 12 : 0), "#ffffff", { font: "mini", align: "center", outline: C.ink });

    if (!rep && planning) {
      if (h.locked()) {
        if (ui.button(this.lockRect(), "UNLOCK", { color: C.dim, font: "mini" })) h.unlock();
      } else {
        if (ui.button(this.recalRect(), "RECALIBRATE", { color: "#9fd8ff", font: "mini", disabled: first < 0, hotkey: this.portrait ? undefined : "C" })) {
          this.drop();
          h.recalibrate();
        }
        if (ui.button(this.lockRect(), "LOCK IN", { color, selected: true, font: this.portrait ? "big" : "mini" })) {
          h.lock();
          this.drop();
        }
      }
    }
  }
}
