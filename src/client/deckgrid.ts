// The deck as cards: every card a build may use, drawn as its card face, with the copies in the deck under it.
// Shared by the career workshop and the lobby's build editor. Click a card (or +) to add a copy, - to take one out;
// cards not in the deck are dimmed, cards a part has just unlocked glow.

import { CARDS, MAX_DECK, MIN_DECK, cardTier, copiesAllowed, tierCopies, type CardId } from "../engine";
import type { Rect, View } from "./view";
import { inRect } from "./view";
import { C, type UI } from "./ui";
import { drawText, measure, wrap } from "./gfx/font";
import { cardFace, cardMini, typeOf, TYPE_COLORS, CW, CH, MW, MH, type CardType } from "./cardart";
import { cardTip, type Tip } from "./careerwidgets";

export interface DeckHost {
  ctx: CanvasRenderingContext2D;
  ui: UI;
  pointer: View["pointer"];
  time(): number;
  hint(r: Rect, tip: () => Tip): void;
}

export interface DeckGridOpts {
  deck: readonly CardId[];
  allowed: Iterable<CardId>;
  level(id: CardId): number;
  /** Set a card's copies; returns an error to show, or null. */
  set(id: CardId, n: number): string | null | void;
  /** Cards to point out: unlocked by a part but not in the deck yet. */
  fresh?: ReadonlySet<CardId>;
  /** Shown under the header instead of the rules, e.g. what's wrong. */
  note?: { text: string; color: string };
  /** The fewest cards this frame's deck may hold (4 + 2 per energy at Mk I). */
  min?: number;
}

const TYPE_ORDER: CardType[] = ["MOVE", "ATTACK", "DEFEND", "EFFECT", "INSTANT"];

/** Cards in a stable order: by type, basic cards before parts' cards, then by name. */
export function deckOrder(ids: Iterable<CardId>): CardId[] {
  return [...ids].sort(
    (a, b) =>
      TYPE_ORDER.indexOf(typeOf(a)) - TYPE_ORDER.indexOf(typeOf(b)) ||
      (CARDS[a].maker === "basic" ? 0 : 1) - (CARDS[b].maker === "basic" ? 0 : 1) ||
      CARDS[a].name.localeCompare(CARDS[b].name),
  );
}

/** How many of each type a deck holds, as coloured counts. Returns the width drawn. */
export function drawDeckMix(ctx: CanvasRenderingContext2D, deck: readonly CardId[], x: number, y: number): number {
  const x0 = x;
  for (const t of TYPE_ORDER) {
    const n = deck.filter((id) => typeOf(id) === t).length;
    if (!n) continue;
    const c = TYPE_COLORS[t];
    ctx.fillStyle = c.frame;
    ctx.fillRect(x, y, 5, 5);
    ctx.fillStyle = c.light;
    ctx.fillRect(x + 1, y + 1, 3, 3);
    x += 7;
    x += drawText(ctx, `${n} ${t}`, x, y, c.light, { font: "mini" }) + 6;
  }
  return x - x0;
}

/** The deck size against its limits: one segment per card up to 20, a notch at the minimum. */
function sizeBar(ctx: CanvasRenderingContext2D, x: number, y: number, n: number, min = MIN_DECK): number {
  const ok = n >= min && n <= MAX_DECK;
  for (let i = 0; i < MAX_DECK; i++) {
    ctx.fillStyle = i < n ? (ok ? C.gold : C.hazard) : i < min ? "#3a2633" : "#221e33";
    ctx.fillRect(x + i * 4, y, 3, 5);
  }
  ctx.fillStyle = C.text;
  ctx.fillRect(x + min * 4 - 1, y - 1, 1, 7);
  return MAX_DECK * 4;
}

/** Draws the grid; returns the y just below the last row drawn. */
export function drawDeckGrid(h: DeckHost, R: Rect, o: DeckGridOpts, scroll: { off: number }): number {
  const { ctx, ui } = h;
  const deck = o.deck;
  const ids = deckOrder(new Set(o.allowed));
  const counts = new Map<CardId, number>();
  for (const id of deck) counts.set(id, (counts.get(id) ?? 0) + 1);
  // header: the count, the size bar and the mix by type
  const min = o.min ?? MIN_DECK;
  const bad = deck.length < min || deck.length > MAX_DECK;
  let x = R.x + 4;
  x += drawText(ctx, `${deck.length}/${MAX_DECK} CARDS`, x, R.y + 2, bad ? C.hazard : "#ffffff") + 6;
  x += sizeBar(ctx, x, R.y + 3, deck.length, min) + 8;
  if (R.x + R.w - x > 120) drawDeckMix(ctx, deck, x, R.y + 3);
  const note = o.note ?? { text: `TAKE ${min} TO ${MAX_DECK} CARDS: UP TO 3 COPIES OF EACH, 4 OF A STARTER CARD, ${tierCopies(3)} OF A TIER 3 CARD. ${h.pointer.inside ? "CLICK" : "TAP"} ONE TO ADD A COPY.`, color: C.faint };
  const says = wrap(note.text, R.w - 8, "mini").slice(0, 2);
  says.forEach((l, i) => drawText(ctx, l, R.x + 4, R.y + 13 + i * 7, note.color, { font: "mini" }));
  // the grid: full card faces when they all fit, small cards when they don't
  const top = 23 + (says.length - 1) * 7;
  const G: Rect = { x: R.x, y: R.y + top, w: R.w, h: R.h - top };
  const big = { cw: CW + 6, ch: CH + 15 }, small = { cw: MW + 5, ch: MH + 15 };
  const fits = (s: { cw: number; ch: number }) => Math.floor((G.w - 4) / s.cw) * Math.max(1, Math.floor(G.h / s.ch)) >= ids.length;
  const S = fits(big) ? big : small;
  const face = S === big;
  const cols = Math.max(1, Math.floor((G.w - 4) / S.cw));
  const rowsFit = Math.max(1, Math.floor(G.h / S.ch));
  const rows = Math.ceil(ids.length / cols);
  const maxOff = Math.max(0, rows - rowsFit);
  const p = h.pointer;
  if (p.wheel && inRect(G, p.x, p.y)) scroll.off += Math.sign(p.wheel);
  scroll.off = Math.max(0, Math.min(maxOff, scroll.off));
  const pulse = Math.floor(h.time() * 3) % 2 === 0;
  ids.slice(scroll.off * cols, (scroll.off + rowsFit) * cols).forEach((id, i) => {
    const cx = G.x + 4 + (i % cols) * S.cw, cy = G.y + Math.floor(i / cols) * S.ch;
    const n = counts.get(id) ?? 0;
    const most = copiesAllowed(id);
    const lv = o.level(id);
    const img = face ? cardFace(id, lv) : cardMini(id, lv);
    const cr: Rect = { x: cx, y: cy, w: img.width, h: img.height };
    const hover = ui.hover(cr);
    const canAdd = n < most && deck.length < MAX_DECK;
    // the card: dimmed when it's not in the deck, lifted on hover
    ctx.globalAlpha = n ? 1 : hover ? 0.75 : 0.38;
    ctx.drawImage(img, cr.x, cr.y - (hover && canAdd ? 1 : 0));
    ctx.globalAlpha = 1;
    const isFresh = !n && o.fresh?.has(id);
    if (isFresh || (hover && canAdd)) {
      ctx.strokeStyle = isFresh && pulse ? C.gold : hover ? "#ffffff" : "#ffe08a";
      ctx.lineWidth = 1;
      ctx.strokeRect(cr.x - 0.5, cr.y - 0.5 - (hover && canAdd ? 1 : 0), cr.w + 1, cr.h + 1);
    }
    if (isFresh) {
      const tw = measure("NEW", "mini") + 4;
      ctx.fillStyle = C.gold;
      ctx.fillRect(cr.x + cr.w - tw - 1, cr.y + cr.h - 8, tw, 7);
      drawText(ctx, "NEW", cr.x + cr.w - tw + 1, cr.y + cr.h - 7, C.ink, { font: "mini" });
    }
    // copies: a badge on the card, pips and -/+ under it
    if (n) {
      const label = `x${n}`;
      const bw = measure(label, "mini") + 4;
      // hung off the top-right corner, clear of the cost and the rules
      const bx = cr.x + cr.w - bw + 2, byy = cr.y - 3;
      ctx.fillStyle = C.ink;
      ctx.fillRect(bx - 1, byy - 1, bw + 2, 9);
      ctx.fillStyle = C.gold;
      ctx.fillRect(bx, byy, bw, 7);
      drawText(ctx, label, bx + 2, byy + 1, C.ink, { font: "mini" });
    }
    const by = cr.y + cr.h + 3;
    for (let k = 0; k < most; k++) {
      ctx.fillStyle = k < n ? C.gold : "#2e2850";
      ctx.fillRect(cr.x + Math.round(cr.w / 2) - most * 2 + k * 4, by + 3, 3, 3);
    }
    if (ui.button({ x: cr.x, y: by, w: 10, h: 9 }, "-", { font: "mini", disabled: !n, quiet: true })) o.set(id, n - 1);
    if (ui.button({ x: cr.x + cr.w - 10, y: by, w: 10, h: 9 }, "+", { font: "mini", disabled: !canAdd, quiet: true })) o.set(id, n + 1);
    if (ui.clicked(cr) && canAdd) o.set(id, n + 1);
    if (hover) ui.hot = true;
    const why = n >= most ? (cardTier(id) >= 3 ? `A SIGNATURE CARD: ${most} COPIES AT MOST.` : `THE MOST COPIES: ${most}.`) : deck.length >= MAX_DECK ? `THE DECK IS FULL (${MAX_DECK}).` : "CLICK TO ADD A COPY.";
    h.hint(cr, () => cardTip(id, lv, `${n ? `${n} IN THE DECK. ` : "NOT IN THE DECK. "}${why}`));
  });
  if (maxOff) {
    const more = (rows - rowsFit - scroll.off) * cols;
    // (buttons: there's no wheel on a phone)
    const b = { x: G.x + G.w - 74, y: R.y, w: 34, h: 11 };
    if (ui.button(b, "< BACK", { font: "mini", disabled: scroll.off <= 0 })) scroll.off--;
    if (ui.button({ ...b, x: b.x + 38 }, "MORE >", { font: "mini", disabled: scroll.off >= maxOff })) scroll.off++;
    if (scroll.off < maxOff) drawText(ctx, `${Math.max(0, Math.min(ids.length - (scroll.off + rowsFit) * cols, more))} MORE`, G.x + G.w - 4, G.y + G.h - 6, C.faint, { font: "mini", align: "right" });
  }
  return G.y + Math.min(rowsFit, rows - scroll.off) * S.ch;
}
