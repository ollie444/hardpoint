// The pilot info panel: click a mech (on the board or in the pilot list) to see everything public about it. Its
// frame and modules, passives, whole deck list, hand, draw and discard sizes, and every card it has played this
// match. Nothing secret: hand contents and draw order stay hidden for rivals.

import { CARDS, FRAMES, MODULES, frameTitle, HIDDEN, cardRules, frameLines, type CardId, type Mech, type MatchState } from "../engine";
import type { RoomView } from "../net/protocol";
import { PILOT_COLORS, COLOR_NAMES } from "../net/protocol";
import type { View, Rect } from "./view";
import { inRect } from "./view";
import { type UI, C, drawIcon } from "./ui";
import { drawText, measure, wrap } from "./gfx/font";
import { mechSprite, lookOf, scorchFor } from "./scene";
import { TYPE_COLORS, typeOf, cardMini, MW, MH, iconOf, drawLogo } from "./cardart";
import { type Tip, drawTip, cardTip, moduleTip, frameTip } from "./careerwidgets";

export interface InspectHost {
  view: View;
  ui: UI;
  room: RoomView | null;
  you: string;
  time: number;
}

/** Draws the panel for `id`. Returns the id to show next frame: the same, another pilot, or null to close. */
export function drawInspect(h: InspectHost, id: string, justOpened = false): string | null {
  const r = h.room, m = r?.match;
  const seat = r?.seats.find((s) => s.id === id);
  const mech = m?.mechs.find((x) => x.id === id);
  if (!r || !m || !seat || !mech) return null;
  const { W, H } = h.view.layout, ctx = h.view.ctx, ui = h.ui;
  const pw = Math.min(268, W - 12);
  const ph = Math.min(H - 28, 300);
  const P: Rect = { x: Math.round(W / 2 - pw / 2), y: Math.max(20, Math.round(H / 2 - ph / 2)), w: pw, h: ph };
  // dim the rest
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 17, W, H);
  ctx.globalAlpha = 1;
  const col = PILOT_COLORS[seat.color];
  ui.panel(P, col, "#100e1e");
  const x0 = P.x + 8;
  let y = P.y + 6;
  // what's under the pointer: a card, part or frame gets its full rules in a tip, drawn last
  let tip: Tip | null = null;
  const hoverTip = (rect: Rect, make: () => Tip) => {
    if (!tip && ui.hover(rect)) tip = make();
  };

  // header: portrait, name, structure
  const spr = mechSprite(seat.color, Math.floor(h.time * 2) % 2 ? "idle1" : "idle0", lookOf(mech.kit, scorchFor(mech.hp, mech.maxHp)));
  ctx.globalAlpha = mech.alive ? 1 : 0.45;
  ctx.drawImage(spr.n, 0, 4, spr.buf.w, spr.buf.h - 6, x0 - 2, y - 2, spr.buf.w, spr.buf.h - 6);
  ctx.globalAlpha = 1;
  const tx = x0 + spr.buf.w + 2;
  drawText(ctx, seat.name, tx, y, "#ffffff");
  const tags = [seat.id === h.you ? "YOU" : "", seat.kind === "ai" ? "AI PILOT" : seat.autopilot ? "AUTOPILOT" : "", COLOR_NAMES[seat.color]].filter(Boolean).join("  ");
  drawText(ctx, tags, tx, y + 10, C.dim, { font: "mini" });
  const maxHp = mech.maxHp;
  // ten pips at most; more Structure than that shares them out as one bar
  const hpW = Math.min(maxHp, 10) * 7;
  if (maxHp > 10) {
    ctx.fillStyle = "#2a2638";
    ctx.fillRect(tx, y + 19, hpW - 1, 4);
    ctx.fillStyle = mech.hp <= 1 ? C.live : col;
    ctx.fillRect(tx, y + 19, Math.round(((hpW - 1) * mech.hp) / maxHp), 4);
  } else
    for (let k = 0; k < maxHp; k++) {
      ctx.fillStyle = k < mech.hp ? (mech.hp <= 1 ? C.live : col) : "#2a2638";
      ctx.fillRect(tx + k * 7, y + 19, 6, 4);
    }
  const plating = mech.st.plating.reduce((n, p) => n + p.n, 0);
  for (let k = 0; k < plating; k++) {
    ctx.fillStyle = "#9fe8ff";
    ctx.fillRect(tx + hpW + k * 5, y + 19, 4, 4);
  }
  drawText(ctx, mech.alive ? `STRUCTURE ${mech.hp}/${maxHp}` : "OUT", tx + hpW + plating * 5 + 4, y + 18, mech.alive ? C.dim : C.live, { font: "mini" });
  // close, and step through the pilots
  const close = { x: P.x + P.w - 16, y: P.y + 4, w: 12, h: 11 };
  drawText(ctx, "X", close.x + 4, close.y + 3, ui.hover(close) ? C.live : C.dim, { font: "mini" });
  if (ui.hover(close)) ui.hot = true;
  let next: string | null = id;
  if (ui.clicked(close)) next = null;
  const seats = r.seats.filter((s) => m.mechs.some((x) => x.id === s.id));
  const idx = seats.findIndex((s) => s.id === id);
  const prevR = { x: P.x + P.w - 44, y: P.y + 4, w: 12, h: 11 }, nextR = { x: P.x + P.w - 30, y: P.y + 4, w: 12, h: 11 };
  drawText(ctx, "<", prevR.x + 4, prevR.y + 3, ui.hover(prevR) ? "#ffffff" : C.dim, { font: "mini" });
  drawText(ctx, ">", nextR.x + 4, nextR.y + 3, ui.hover(nextR) ? "#ffffff" : C.dim, { font: "mini" });
  if (ui.hover(prevR) || ui.hover(nextR)) ui.hot = true;
  if (ui.clicked(prevR)) next = seats[(idx - 1 + seats.length) % seats.length].id;
  if (ui.clicked(nextR)) next = seats[(idx + 1) % seats.length].id;
  for (const k of h.view.keys) {
    if (k === "Escape") next = null;
    if (k === "ArrowLeft") next = seats[(idx - 1 + seats.length) % seats.length].id;
    if (k === "ArrowRight") next = seats[(idx + 1) % seats.length].id;
  }
  y += 30;

  const section = (title: string) => {
    ctx.fillStyle = C.edge;
    ctx.fillRect(x0, y + 3, P.w - 16, 1);
    const tw = measure(title, "mini") + 6;
    ctx.fillStyle = "#100e1e";
    ctx.fillRect(x0, y, tw, 7);
    drawText(ctx, title, x0, y + 1, C.gold, { font: "mini" });
    y += 10;
  };
  const row = (label: string, value: string, color = C.text) => {
    drawText(ctx, label, x0, y, C.faint, { font: "mini" });
    drawText(ctx, value, x0 + 52, y, color, { font: "mini" });
    y += 8;
  };

  // statuses: what's on them right now
  const st: [string, string][] = [];
  if (mech.st.charge) st.push([`CHARGING ${CARDS[mech.st.charge.action.kind]?.name ?? ""}: ${mech.st.charge.round > m.round ? "NEXT ROUND" : "THIS ROUND"}, SLOT ${mech.st.charge.slot + 1}`, "#ffffff"]);
  if (mech.st.salvo) st.push([`HELLFIRE: A THIRD VOLLEY LANDS ${mech.st.salvo.round > m.round ? "NEXT ROUND" : "THIS ROUND"}, ACTION 1`, "#ffffff"]);
  if (mech.st.focus && mech.deckList?.includes("issen")) st.push(["FOCUSED: NEXT ISSEN DEALS FULL DAMAGE", C.gold]);
  if (plating) st.push([`PLATING ${plating}`, "#9fe8ff"]);
  if (mech.st.markUntil >= m.round) st.push([`MARKED: NEXT HIT +${mech.st.markN}`, C.live]);
  if (mech.st.jammed) st.push(["JAMMED: NEXT ACTION FAILS", C.gold]);
  if (mech.st.pinAt >= m.round * 2) st.push(["PINNED: CAN'T MOVE ITSELF IN SLOT 1", "#d9c2ff"]);
  if (mech.st.anchorUntil >= m.round) st.push(["ANCHORED", "#b9c8d8"]);
  if (st.length) {
    section("STATUS");
    for (const [text, c] of st) {
      drawText(ctx, text, x0, y, c, { font: "mini" });
      y += 8;
    }
    y += 2;
  }

  section("LOADOUT");
  const kit = mech.kit;
  const frame = kit ? FRAMES[kit.frame] : undefined;
  if (m.mode === "classic" || !kit || !frame) {
    row("FRAME", "STOCK FRAME");
    row("MODULES", "NONE FITTED", C.dim);
  } else {
    hoverTip({ x: x0, y: y - 1, w: P.w - 16, h: 8 }, () => frameTip(frame.id, { fit: kit }));
    row("FRAME", `${frameTitle(kit)}${seat.mechName ? `  "${seat.mechName}"` : ""}`);
    if (!frame.unique) drawLogo(ctx, frame.maker, P.x + P.w - 14, y - 8);
    const trait = frameLines(frame).flatMap((t) => wrap(t, P.w - 68, "mini"));
    trait.forEach((l, i) => drawText(ctx, l, x0 + 52, y + i * 7, C.dim, { font: "mini" }));
    drawText(ctx, "TRAIT", x0, y, C.faint, { font: "mini" });
    y += trait.length * 7 + 1;
    if (!kit.modules.length) row("MODULES", "NONE FITTED", C.dim);
    kit.modules.forEach((mod, i) => {
      const def = MODULES[mod.id];
      if (!def) return;
      const off = mech.st.off.includes(def.passive ?? "");
      const what = def.passive ? (def.text?.[mod.mk >= 2 ? 1 : 0] ?? "") : def.cards.map((c) => CARDS[c]?.name).join(", ");
      drawText(ctx, i === 0 ? "MODULES" : "", x0, y, C.faint, { font: "mini" });
      drawLogo(ctx, def.maker, x0 + 44, y);
      drawText(ctx, `${def.name.toUpperCase()}${mod.mk >= 2 ? " II" : ""}`, x0 + 52, y, off ? C.live : C.text, { font: "mini" });
      const sub = wrap((off ? "SWITCHED OFF THIS ROUND. " : "") + what.toUpperCase(), P.w - 68, "mini");
      sub.forEach((l, j) => drawText(ctx, l, x0 + 52, y + 7 + j * 7, C.dim, { font: "mini" }));
      hoverTip({ x: x0 + 44, y: y - 1, w: P.w - 60, h: 8 + sub.length * 7 }, () => moduleTip(mod.id, mod.mk));
      y += 8 + sub.length * 7;
    });
    if (kit.faulty > 0) row("DAMAGED", `PARTS FAIL ${Math.round(kit.faulty * 100)}% OF THE TIME`, C.live);
  }
  y += 2;

  if (m.mode === "cards" && mech.cards) {
    section("DECK");
    const d = mech.cards;
    const stat = (label: string, n: number, x: number) => {
      drawText(ctx, `${n}`, x, y, "#ffffff");
      drawText(ctx, label, x + measure(`${n}`) + 3, y + 1, C.dim, { font: "mini" });
    };
    const third = Math.floor((P.w - 16) / 3);
    stat("IN HAND", d.hand.length, x0);
    stat("DRAW PILE", d.draw.length, x0 + third);
    stat("DISCARD", d.discard.length, x0 + third * 2);
    y += 11;
    // the deck list: every card they own, with how many are spent
    const list = mech.deckList ?? [];
    const counts = new Map<CardId, number>();
    for (const c of list) counts.set(c, (counts.get(c) ?? 0) + 1);
    const ids = [...counts.keys()];
    const showHand = mech.id === h.you && d.hand.every((c) => c !== HIDDEN);
    const cw = MW + 4, perRow = Math.max(1, Math.floor((P.w - 16 + 4) / cw));
    ids.forEach((c, i) => {
      const cx = x0 + (i % perRow) * cw, cy = y + Math.floor(i / perRow) * (MH + 12);
      ctx.drawImage(cardMini(c, kit?.levels[c] ?? 1), cx, cy);
      const n = counts.get(c)!;
      const inDiscard = d.discard.filter((k) => k === c).length;
      const inHand = showHand ? d.hand.filter((k) => k === c).length : 0;
      ctx.fillStyle = C.ink;
      ctx.fillRect(cx + MW - 11, cy - 2, 13, 9);
      drawText(ctx, `x${n}`, cx + MW - 5, cy, "#ffffff", { font: "mini", align: "center" });
      const note = showHand && inHand ? `${inHand} HELD` : inDiscard ? `${inDiscard} USED` : "";
      if (note) drawText(ctx, note, cx + MW / 2, cy + MH + 2, showHand && inHand ? C.gold : C.dim, { font: "mini", align: "center" });
      hoverTip({ x: cx, y: cy, w: MW, h: MH + 8 }, () => cardTip(c, kit?.levels[c] ?? 1, `${n} IN THE DECK${inDiscard ? `, ${inDiscard} USED` : ""}.`));
    });
    y += Math.ceil(ids.length / perRow) * (MH + 12) + 2;
  } else {
    section("CLASSIC RULES");
    for (const l of wrap(`EVERY MOVE, EVERY ROUND. ${cardRules("missile", 1, "classic").toUpperCase()}`, P.w - 16, "mini")) {
      drawText(ctx, l, x0, y, C.dim, { font: "mini" });
      y += 7;
    }
    y += 3;
  }

  section("PLAYED THIS MATCH");
  const hit = drawPlayed(ctx, mech, m, x0, y, P.w - 16, P.y + P.h - 6 - y, h.view.pointer);
  if (hit) hoverTip({ x: h.view.pointer.x, y: h.view.pointer.y, w: 1, h: 1 }, () => cardTip(hit, kit?.levels[hit] ?? 1));

  if (tip) {
    ui.hot = true;
    drawTip(ctx, tip, h.view.pointer.x, h.view.pointer.y, W, H);
  }

  // click outside closes
  const p = h.view.pointer;
  if (p.released && !justOpened && !inRect(P, p.x, p.y)) next = null;
  return next;
}

/** Played cards, newest round first: one row per round, with the slot each card went in. Returns the card under
 *  the pointer, if any. */
function drawPlayed(ctx: CanvasRenderingContext2D, mech: Mech, m: MatchState, x: number, y: number, w: number, h: number, ptr: { x: number; y: number }): CardId | null {
  let hit: CardId | null = null;
  if (!mech.played.length) {
    drawText(ctx, "NOTHING YET", x, y, C.faint, { font: "mini" });
    return null;
  }
  const byRound = new Map<number, (CardId | null)[]>();
  for (const p of mech.played) {
    const row = byRound.get(p.round) ?? [null, null];
    row[p.slot] = p.card;
    byRound.set(p.round, row);
  }
  // slots they played nothing in: a RECALIBRATE (both slots), or they held
  const last = Math.max(...byRound.keys());
  const rounds = Array.from({ length: last }, (_, i) => last - i).filter((r) => r <= m.round);
  const colW = 112, rowH = 11;
  const cols = Math.max(1, Math.floor(w / colW));
  const perCol = Math.max(1, Math.floor(h / rowH));
  const fit = perCol * cols;
  rounds.slice(0, fit).forEach((rd, i) => {
    const cx = x + Math.floor(i / perCol) * colW;
    const cy = y + (i % perCol) * rowH;
    drawText(ctx, `R${rd}`, cx, cy + 2, C.faint, { font: "mini" });
    const row = byRound.get(rd) ?? [null, null];
    row.forEach((c, s) => {
      const bx = cx + 16 + s * 46;
      if (!c) {
        const recal = mech.st.recals?.includes(rd);
        drawText(ctx, recal ? "RECAL" : "HOLD", bx + 12, cy + 2, recal ? "#9fd8ff" : C.faint, { font: "mini" });
        return;
      }
      const t = TYPE_COLORS[typeOf(c)];
      drawIcon(ctx, iconOf(c), bx, cy, t.light);
      drawText(ctx, (CARDS[c]?.name ?? c.toUpperCase()).slice(0, 8), bx + 12, cy + 2, C.text, { font: "mini" });
      if (inRect({ x: bx, y: cy, w: 44, h: rowH - 1 }, ptr.x, ptr.y) && CARDS[c]) hit = c;
    });
  });
  if (rounds.length > fit) drawText(ctx, `+${rounds.length - fit} EARLIER`, x + w, y + h - 6, C.faint, { font: "mini", align: "right" });
  return hit;
}
