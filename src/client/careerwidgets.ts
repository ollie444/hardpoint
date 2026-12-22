// Small pieces the career screens share: energy bolts, AP gems, slot and type tags, and the tooltip that
// follows the pointer. Tooltips are built from parts (a title, a row of chips, a card with its rules, wrapped
// text), measured, then drawn beside the pointer and kept on screen.

import { CARDS, MAKERS, MODULES, FRAMES, TIER_NAMES, FRAME_TIER_NAMES, cardAp, cardRules, frameLines, moduleCards, moduleEnergy, tierCopies, energyCapOf, hardpointsOf, type CardId, type FrameFit, type MakerId } from "../engine";
import { moduleRole, ROLE_NAMES, type Role } from "../career/career";
import { C, drawIcon, type UI } from "./ui";
import { inRect, type Rect, type View } from "./view";
import { drawText, measure, wrap } from "./gfx/font";
import { drawLogo, gem, iconOf, typeOf, TYPE_COLORS, cardFace, CW, CH } from "./cardart";

export const ENERGY = "#33c4ff";

/** Text cut to fit a width, with ".." when it doesn't. */
export const clip = (text: string, w: number, font: "mini" | "big" = "mini"): string => {
  if (measure(text, font) <= w) return text;
  let t = text;
  while (t.length && measure(`${t}..`, font) > w) t = t.slice(0, -1);
  return `${t.trimEnd()}..`;
};

/**
 * The bar down the right of a list that holds more rows than fit: drag it, or press what's left below to page on. It's
 * wide enough for a thumb on a touch screen, which has no wheel. Returns where the list should start. `P` is the list's
 * box, `n` how many of its `total` rows show from `off`; scrollBarW() is the room to leave for it.
 */
export function scrollBar(ctx: CanvasRenderingContext2D, view: View, ui: UI, P: Rect, off: number, n: number, total: number): number {
  const max = total - n;
  if (max <= 0) return 0;
  const p = view.pointer, w = scrollBarW(view) - 3;
  const bar = { x: P.x + P.w - w, y: P.y, w, h: P.h };
  const grab = { x: bar.x - (view.touch ? 2 : 4), y: bar.y, w: bar.w + 8, h: bar.h };
  if (p.down && !ui.muted && inRect(grab, p.x, p.y)) off = Math.round(((p.y - bar.y) / bar.h) * (max + 1) - 0.5);
  off = Math.max(0, Math.min(max, off));
  ctx.fillStyle = "#221e33";
  ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  const th = Math.max(view.touch ? 20 : 10, Math.round((bar.h * n) / total));
  ctx.fillStyle = inRect(grab, p.x, p.y) ? C.gold : C.edgeLit;
  ctx.fillRect(bar.x, bar.y + Math.round(((bar.h - th) * off) / max), bar.w, th);
  return off;
}
export const scrollBarW = (view: View): number => (view.touch ? 15 : 8);

/** A maker's colour for text: its main colour, or its accent when the main one is too dark to read. */
export const makerColor = (m: string): string => {
  if (!(m in MAKERS)) return C.dim;
  const [main, accent] = MAKERS[m as Exclude<MakerId, "basic">].colors;
  const n = parseInt(main.slice(1), 16);
  const lum = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return lum < 0.3 ? accent : main;
};
/** Tier I-III: plain steel, silver-blue, gold. */
export const TIER_COLOR = ["#8b93a1", "#c9c3e0", "#9fd8ff", "#ffd23d"];
export const ROLE_COLOR: Record<Role, { frame: string; light: string }> = {
  attack: TYPE_COLORS.ATTACK,
  move: TYPE_COLORS.MOVE,
  block: TYPE_COLORS.DEFEND,
  utility: TYPE_COLORS.EFFECT,
};
export const ROLE_ICON: Record<Role, string> = { attack: "fist", move: "dash", block: "brace", utility: "eye" };
export const SLOT_NAMES: Record<string, string> = { head: "HEAD", chassis: "CHASSIS", back: "BACK", arm: "ARM", armL: "ARM L", armR: "ARM R", legs: "LEGS", generic: "ANY" };

const BOLT = ["..##", ".##.", "####", ".##.", "##.."];

/** One energy bolt, 4×5. */
export function bolt(ctx: CanvasRenderingContext2D, x: number, y: number, color = ENERGY): void {
  ctx.fillStyle = color;
  BOLT.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === "#") ctx.fillRect(x + i, y + j, 1, 1);
  });
}

/** Past this many, bolts and Structure pips give way to a number. */
export const MANY_PIPS = 10;

/** Structure as pips, or a bar and a number when there are too many to count: returns the width drawn. */
export function pips(ctx: CanvasRenderingContext2D, x: number, y: number, n: number, of: number, color: string): number {
  if (of > MANY_PIPS) {
    ctx.fillStyle = "#2a2638";
    ctx.fillRect(x, y, 30, 3);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.round((30 * n) / of), 3);
    return 33 + drawText(ctx, n < of ? `${n}/${of}` : `${of}`, x + 33, y - 1, color, { font: "mini" });
  }
  for (let i = 0; i < of; i++) {
    ctx.fillStyle = i < n ? color : "#2a2638";
    ctx.fillRect(x + i * 4, y, 3, 3);
  }
  return of * 4;
}

/** n lit bolts out of `of` (or just n): returns the width drawn. */
export function bolts(ctx: CanvasRenderingContext2D, x: number, y: number, n: number, of = n, color = ENERGY): number {
  if (of > MANY_PIPS) {
    bolt(ctx, x, y, color);
    return 6 + drawText(ctx, `${n}/${of}`, x + 6, y + 1, color, { font: "mini" });
  }
  for (let i = 0; i < of; i++) bolt(ctx, x + i * 5, y, i < n ? color : "#2e2a48");
  return of * 5;
}

/** A small filled box with a label: a slot, a type, a standing. Returns its width. */
export function tag(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, color: string, filled = false): number {
  const w = measure(label, "mini") + 6;
  ctx.fillStyle = filled ? color : "#0b0a14";
  ctx.fillRect(x, y, w, 9);
  if (!filled) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + 8, w, 1);
    ctx.fillRect(x, y, 1, 9);
    ctx.fillRect(x + w - 1, y, 1, 9);
  }
  drawText(ctx, label, x + 3, y + 2, filled ? C.ink : color, { font: "mini" });
  return w;
}

/** A part's type, as an icon in its colour. */
export function roleIcon(ctx: CanvasRenderingContext2D, x: number, y: number, role: Role): void {
  drawIcon(ctx, ROLE_ICON[role], x, y, ROLE_COLOR[role].light);
}

// ------------------------------------------------------------------------------------------ tooltips

export type Chip =
  | { k: "tag"; label: string; color: string; filled?: boolean }
  | { k: "energy"; n: number; of?: number }
  | { k: "gem"; ap: number }
  | { k: "pips"; n: number; of: number; color: string }
  | { k: "logo"; maker: MakerId }
  | { k: "icon"; name: string; color: string }
  | { k: "text"; label: string; color: string };

export type Part =
  | { k: "title"; text: string; color?: string; logo?: MakerId; sub?: string; subColor?: string }
  | { k: "chips"; chips: Chip[] }
  | { k: "text"; text: string; color?: string }
  | { k: "card"; id: CardId; level: number }
  | { k: "face"; id: CardId; level: number }
  /** A card now and after an upgrade, side by side. */
  | { k: "pair"; id: CardId }
  | { k: "rule" };

export interface Tip {
  parts: Part[];
  w?: number;
  accent?: string;
}

const PAD = 5;

function chipWidth(ch: Chip): number {
  switch (ch.k) {
    case "tag":
      return measure(ch.label, "mini") + 6;
    case "energy":
      return (ch.of ?? ch.n) * 5;
    case "gem":
      return 10;
    case "pips":
      return ch.of * 4;
    case "logo":
      return 8;
    case "icon":
      return 9;
    case "text":
      return measure(ch.label, "mini");
  }
}

function drawChips(ctx: CanvasRenderingContext2D, chips: Chip[], x: number, y: number): void {
  for (const ch of chips) {
    switch (ch.k) {
      case "tag":
        tag(ctx, x, y, ch.label, ch.color, ch.filled);
        break;
      case "energy":
        bolts(ctx, x, y + 2, ch.n, ch.of ?? ch.n);
        break;
      case "gem":
        gem(ctx, ch.ap, x, y - 1);
        break;
      case "pips":
        for (let i = 0; i < ch.of; i++) {
          ctx.fillStyle = i < ch.n ? ch.color : "#2a2638";
          ctx.fillRect(x + i * 4, y + 3, 3, 3);
        }
        break;
      case "logo":
        drawLogo(ctx, ch.maker, x, y + 1);
        break;
      case "icon":
        drawIcon(ctx, ch.name, x, y, ch.color);
        break;
      case "text":
        drawText(ctx, ch.label, x, y + 2, ch.color, { font: "mini" });
        break;
    }
    x += chipWidth(ch) + 4;
  }
}

/** Lays a tip out: each part's height, given the inner width. */
function layout(tip: Tip, inner: number): number[] {
  return tip.parts.map((p) => {
    switch (p.k) {
      case "title":
        return p.sub ? 18 : 11;
      case "chips":
        return 13;
      case "text":
        return wrap(p.text, inner, "mini").length * 7 + 3;
      case "card":
        return 12 + wrap(cardRules(p.id, p.level).toUpperCase(), inner - 4, "mini").length * 7 + 4;
      case "face":
        return Math.max(CH, 12 + wrap(cardRules(p.id, p.level).toUpperCase(), inner - CW - 6, "mini").length * 7) + 4;
      case "pair": {
        const col = Math.floor((inner - 6) / 2);
        return 9 + CH + 3 + Math.max(...[1, 2].map((lv) => wrap(cardRules(p.id, lv).toUpperCase(), col, "mini").length)) * 7 + 4;
      }
      case "rule":
        return 5;
    }
  });
}

/** Draws a tip beside (px, py), flipped and clamped so it stays on a W×H screen. */
export function drawTip(ctx: CanvasRenderingContext2D, tip: Tip, px: number, py: number, W: number, H: number): void {
  const w = Math.min(tip.w ?? 190, W - 8), inner = w - PAD * 2;
  const hs = layout(tip, inner);
  const h = hs.reduce((a, b) => a + b, 0) + PAD * 2 - 3;
  let x = px + 12, y = py + 10;
  if (x + w > W - 4) x = px - w - 8;
  if (x < 4) x = Math.max(4, Math.min(W - w - 4, px - w / 2));
  if (y + h > H - 4) y = Math.max(4, H - h - 4);
  // shadow, body, accent
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(x + 3, y + 3, w, h);
  ctx.fillStyle = C.ink;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = "#181530";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = tip.accent ?? C.edgeLit;
  ctx.fillRect(x, y, w, 2);
  let yy = y + PAD;
  tip.parts.forEach((p, i) => {
    const cx = x + PAD;
    switch (p.k) {
      case "title": {
        let tx = cx;
        if (p.logo) {
          drawLogo(ctx, p.logo, tx, yy + 1);
          tx += 11;
        }
        drawText(ctx, p.text, tx, yy, p.color ?? "#ffffff");
        if (p.sub) drawText(ctx, p.sub, cx, yy + 10, p.subColor ?? C.dim, { font: "mini" });
        break;
      }
      case "chips":
        drawChips(ctx, p.chips, cx, yy);
        break;
      case "text":
        wrap(p.text, inner, "mini").forEach((l, j) => drawText(ctx, l, cx, yy + j * 7, p.color ?? C.text, { font: "mini" }));
        break;
      case "card": {
        const t = TYPE_COLORS[typeOf(p.id)];
        ctx.fillStyle = t.dark;
        ctx.fillRect(cx, yy, inner, 11);
        ctx.fillStyle = t.frame;
        ctx.fillRect(cx, yy, 2, 11);
        drawIcon(ctx, iconOf(p.id), cx + 4, yy + 1, t.light);
        drawText(ctx, CARDS[p.id].name + (p.level >= 2 ? "+" : ""), cx + 16, yy + 3, "#ffffff", { font: "mini" });
        gem(ctx, cardAp(p.id, p.level), cx + inner - 11, yy);
        drawText(ctx, typeOf(p.id), cx + inner - 15, yy + 3, t.light, { font: "mini", align: "right" });
        wrap(cardRules(p.id, p.level).toUpperCase(), inner - 4, "mini").forEach((l, j) => drawText(ctx, l, cx + 4, yy + 13 + j * 7, C.text, { font: "mini" }));
        break;
      }
      case "face": {
        ctx.drawImage(cardFace(p.id, p.level), cx, yy);
        const tx = cx + CW + 6;
        const t = TYPE_COLORS[typeOf(p.id)];
        drawText(ctx, `${typeOf(p.id)} CARD`, tx, yy + 1, t.light, { font: "mini" });
        wrap(cardRules(p.id, p.level).toUpperCase(), inner - CW - 6, "mini").forEach((l, j) => drawText(ctx, l, tx, yy + 11 + j * 7, C.text, { font: "mini" }));
        break;
      }
      case "pair": {
        const col = Math.floor((inner - 6) / 2);
        [1, 2].forEach((lv, j) => {
          const x0 = cx + j * (col + 6);
          drawText(ctx, lv === 1 ? "NOW: MK I" : "AFTER: MK II", x0 + col / 2, yy, lv === 1 ? C.dim : "#ffe08a", { font: "mini", align: "center" });
          ctx.drawImage(cardFace(p.id, lv), Math.round(x0 + col / 2 - CW / 2), yy + 9);
          wrap(cardRules(p.id, lv).toUpperCase(), col, "mini").forEach((l, k) => drawText(ctx, l, x0, yy + 12 + CH + k * 7, lv === 2 ? "#ffe08a" : C.text, { font: "mini" }));
        });
        ctx.fillStyle = C.edge;
        ctx.fillRect(cx + col + 2, yy + 9, 1, CH);
        drawText(ctx, ">", cx + col + 1, yy + 9 + CH / 2 - 3, "#ffe08a", { font: "mini" });
        break;
      }
      case "rule":
        ctx.fillStyle = C.edge;
        ctx.fillRect(cx, yy + 1, inner, 1);
        break;
    }
    yy += hs[i];
  });
}

// ------------------------------------------------------------------------------------------ tips for things

const makerTitleColor = (m: MakerId): string => {
  const mk = MAKERS[m as Exclude<MakerId, "basic">];
  return mk ? (mk.colors[1] === "#2b2b2b" ? mk.colors[0] : mk.colors[1]) : C.dim;
};

/** A module: what it is, where it fits, what it costs to run, and every card it brings. */
export function moduleTip(id: string, mk = 1, o: { locked?: string | null; owned?: number; next?: boolean; price?: number } = {}): Tip {
  const md = MODULES[id];
  const role = moduleRole(id);
  const parts: Part[] = [
    { k: "title", text: `${md.name.toUpperCase()}${mk >= 2 ? " MK II" : ""}`, logo: md.maker, sub: MAKERS[md.maker].name.toUpperCase(), subColor: makerTitleColor(md.maker) },
    {
      k: "chips",
      chips: [
        { k: "tag", label: ROLE_NAMES[role], color: ROLE_COLOR[role].light, filled: true },
        { k: "tag", label: `${SLOT_NAMES[md.slot]} SLOT`, color: "#c9c3e0" },
        { k: "energy", n: moduleEnergy(md, mk) },
        { k: "text", label: "ENERGY", color: ENERGY },
      ],
    },
    { k: "chips", chips: [{ k: "tag", label: `TIER ${md.tier}: ${TIER_NAMES[md.tier]}`, color: TIER_COLOR[md.tier], filled: md.tier >= 3 }, ...(md.tier >= 3 && md.cards.length ? [{ k: "text" as const, label: `${tierCopies(3)} COPIES IN A DECK`, color: C.dim }] : [])] },
  ];
  if (md.text) parts.push({ k: "text", text: md.text[mk >= 2 ? 1 : 0].toUpperCase(), color: "#e8b8ff" });
  for (const card of moduleCards(md, mk)) parts.push({ k: "card", id: card, level: mk });
  if (o.next) {
    parts.push({ k: "rule" });
    parts.push({ k: "text", text: `MK II (+1 ENERGY): ${md.text ? md.text[1].toUpperCase() : "ITS CARDS GET STRONGER (SHOWN WITH A +)."}`, color: ENERGY });
  }
  if (o.owned) parts.push({ k: "text", text: `YOU OWN ${o.owned}.`, color: C.gold });
  if (o.locked) parts.push({ k: "chips", chips: [{ k: "icon", name: "lock", color: C.hazard }, { k: "text", label: o.locked.toUpperCase(), color: C.hazard }] });
  return { parts, accent: ROLE_COLOR[role].frame, w: 200 };
}

/** What upgrading a part to Mk II does: each card before and after, or the passive's new text. */
export function upgradeTip(id: string, cost: number, why: string | null): Tip {
  const md = MODULES[id];
  const parts: Part[] = [{ k: "title", text: `UPGRADE ${md.name.toUpperCase()}`, logo: md.maker, sub: `MK II: ${cost} CR, +1 ENERGY`, subColor: ENERGY }];
  for (const card of md.cards) parts.push({ k: "pair", id: card });
  if (md.text) {
    parts.push({ k: "text", text: `NOW: ${md.text[0].toUpperCase()}`, color: C.dim });
    parts.push({ k: "text", text: `AFTER: ${md.text[1].toUpperCase()}`, color: "#ffe08a" });
  }
  for (const card of md.mk2Cards ?? []) {
    parts.push({ k: "text", text: "MK II ALSO UNLOCKS:", color: "#ffe08a" });
    parts.push({ k: "card", id: card, level: 2 });
  }
  if (why) parts.push({ k: "chips", chips: [{ k: "icon", name: "lock", color: C.hazard }, { k: "text", label: why.toUpperCase(), color: C.hazard }] });
  return { parts, accent: "#ffe08a", w: md.cards.length ? 150 : 200 };
}

/** A card in a deck: its face beside its full rules. */
export function cardTip(id: CardId, level: number, note?: string): Tip {
  const parts: Part[] = [
    { k: "title", text: CARDS[id].name + (level >= 2 ? "+" : ""), sub: CARDS[id].maker !== "basic" ? MAKERS[CARDS[id].maker as Exclude<MakerId, "basic">]?.name.toUpperCase() : "BASIC CARD" },
    { k: "face", id, level },
  ];
  if (note) parts.push({ k: "text", text: note, color: C.dim });
  return { parts, accent: TYPE_COLORS[typeOf(id)].frame, w: 180 };
}

/** A frame: Structure, energy, hardpoints and its trait. */
export function frameTip(id: string, o: { fit?: FrameFit } = {}): Tip {
  const f = FRAMES[id];
  const hp = f.structure + (o.fit?.up?.hp ?? 0), energy = o.fit ? energyCapOf(o.fit) : f.energy;
  const parts: Part[] = [
    f.unique
      ? { k: "title", text: f.name.toUpperCase(), sub: "ONE OF A KIND", subColor: C.gold }
      : { k: "title", text: f.name.toUpperCase(), logo: f.maker, sub: `${MAKERS[f.maker].name.toUpperCase()}  ${FRAME_TIER_NAMES[f.tier]} ${f.size.toUpperCase()} FRAME`, subColor: makerTitleColor(f.maker) },
    { k: "chips", chips: [{ k: "text", label: "STRUCTURE", color: C.dim }, hp > MANY_PIPS ? { k: "text", label: `${hp}`, color: "#5bff8a" } : { k: "pips", n: hp, of: hp, color: "#5bff8a" }] },
    { k: "chips", chips: [{ k: "text", label: "ENERGY", color: C.dim }, ...(f.unique ? [(energy > MANY_PIPS ? { k: "text", label: `${energy}`, color: ENERGY } : { k: "energy", n: energy, of: energy }) as Chip] : [{ k: "energy", n: f.energy, of: f.energyCap } as Chip, { k: "text", label: `${f.energy} (MK II: ${f.energyCap})`, color: ENERGY } as Chip])] },
    { k: "chips", chips: hardpointsOf(o.fit ?? { frame: id }).map((h): Chip => ({ k: "tag", label: SLOT_NAMES[h], color: "#c9c3e0" })) },
    ...frameLines(f).map((text): Part => ({ k: "text", text, color: "#e8b8ff" })),
  ];
  return { parts, accent: makerTitleColor(f.maker), w: 200 };
}

/** Plain words. */
export function textTip(title: string, body: string[], accent?: string): Tip {
  return { parts: [{ k: "title", text: title }, ...body.map((t): Part => ({ k: "text", text: t }))], accent, w: 220 };
}
