// The lobby's hangar: what a seat flies. Browse the prebuilts, your saved builds, your career mechs and the stock
// frames, each inspected in full (frame, parts, deck, cost) before you pick it; or open the build editor to make
// your own from any frame and part, and save it as a template that follows your Discord account. The host's cost
// cap shows on every build.

import {
  CARDS,
  FRAMES,
  FRAME_ORDER,
  MAKERS,
  MODULES,
  MAKER_ORDER,
  MK_NAMES,
  MAX_FRAME_UP,
  upsOf,
  upsLabel,
  type FrameStat,
  MAX_DECK,
  STANDARD_BUILDS,
  BASIC_DECK,
  allowedCards,
  bareLoadout,
  buildCost,
  buildName,
  cardLevel,
  copiesAllowed,
  fits,
  fixDeck,
  frameLines,
  minDeckOf,
  frameEnergy,
  garageProblems,
  kitOf,
  kitStructure,
  loadoutEnergy,
  loadoutProblems,
  moduleEnergy,
  prebuilt,
  standardLoadout,
  BOSSES,
  bossById,
  isBossBuild,
  type CardId,
  type Loadout,
} from "../engine";
import type { ClientMsg, RoomView } from "../net/protocol";
import { cleanTemplateName, type BuildTemplate } from "../net/templates";
import type { BuildStore } from "./buildstore";
import { inRect, type Rect, type View } from "./view";
import { C, type UI } from "./ui";
import { drawText, measure, wrap } from "./gfx/font";
import { mechSprite, lookOf, drawInBay } from "./scene";
import { cardMini, drawLogo, typeOf, TYPE_COLORS, MW, MH } from "./cardart";
import { type Tip, drawTip, moduleTip, cardTip, frameTip, textTip, bolts, tag, clip, makerColor, ENERGY, SLOT_NAMES, TIER_COLOR } from "./careerwidgets";
import { drawDeckGrid, drawDeckMix, deckOrder } from "./deckgrid";
import { sfx } from "./audio";

export interface HangarHost {
  view: View;
  ui: UI;
  time(): number;
  room(): RoomView | null;
  you(): string;
  send(msg: ClientMsg): void;
  builds(): BuildStore;
  /** Your career mechs, within the lobby's caps. */
  careerMechs(): { name: string; pilot: string; loadout: Loadout }[];
  /** The champions' mechs your careers have unlocked, by build id. */
  unlockedBosses(): Set<string>;
  editText(r: Rect, initial: string, max: number, done: (v: string) => void): void;
  /** A text field has the keyboard. */
  typing(): boolean;
}

type Tab = "prebuilts" | "champions" | "mine" | "career" | "frames";

interface Item {
  key: string;
  name: string;
  sub: string;
  loadout: Loadout;
  /** A Standard lobby build id (prebuilt, "basic" or "frame:<id>"), sent as such. */
  build?: string;
  blurb?: string;
  template?: BuildTemplate;
  /** A champion's mech you haven't beaten yet: who to beat. */
  locked?: string;
}

interface Draft {
  name: string;
  loadout: Loadout;
  /** The saved build this edits, if any. */
  from?: string;
}

const GOLD = C.gold;
const GREEN = "#5bff8a";
const fmt = (n: number) => n.toLocaleString("en-US");

export class Hangar {
  /** The seat whose build this picks: yours, or (the host) a bot's. Null: closed. */
  seat: string | null = null;
  private tab: Tab = "prebuilts";
  private sel = "";
  private draft: Draft | null = null;
  private editTab: "parts" | "deck" = "parts";
  private slot = 0;
  private scroll = { list: 0, parts: 0, deck: { off: 0 } };
  private tip: Tip | null = null;
  private toastText = "";
  private toastAt = -9;
  private confirmDelete = "";
  /** The close button was pressed mid-draw: close once the frame is drawn. */
  private closeAfterDraw = false;
  /** Cards a part has just put in the draft's deck: they glow on the deck tab. */
  private fresh = new Set<CardId>();

  constructor(private h: HangarHost) {}

  get isOpen(): boolean {
    return this.seat !== null;
  }

  open(seat: string): void {
    this.seat = seat;
    this.draft = null;
    this.confirmDelete = "";
    const r = this.h.room();
    const s = r?.seats.find((x) => x.id === seat);
    // start on what they fly now
    if (s?.build === "garage" && s.loadout) {
      const mine = this.h.builds().list().find((t) => t.name === (s.mechName ?? "").toUpperCase());
      this.tab = mine ? "mine" : "career";
      this.sel = mine ? `mine:${mine.name}` : `career:${s.mechName ?? ""}`;
    } else {
      const b = s?.build ?? "standard";
      this.tab = b.startsWith("frame:") ? "frames" : isBossBuild(b) ? "champions" : "prebuilts";
      this.sel = `std:${b}`;
    }
    this.scroll.list = 0;
  }

  close(): void {
    this.closeAfterDraw = false;
    this.seat = null;
    this.draft = null;
    this.tip = null;
  }

  private get ctx(): CanvasRenderingContext2D {
    return this.h.view.ctx;
  }

  private toast(text: string, bad = true): void {
    this.toastText = text.toUpperCase();
    this.toastAt = this.h.time();
    if (bad) sfx.clank();
  }

  private hint(r: Rect, tip: () => Tip): void {
    if (this.h.ui.hover(r)) this.tip = tip();
  }

  // ------------------------------------------------------------------------------------------ lobby rules

  private rules() {
    const r = this.h.room()!;
    const s = r.settings;
    return { open: s.garage === "open", cap: s.costCap ?? 0, upCap: s.upCap ?? MAX_FRAME_UP, energyCap: s.energyCap, tierCap: s.tierCap ?? 3 };
  }

  /** Why this build can't be flown in this lobby, or null. */
  private flyProblem(it: { loadout: Loadout; build?: string; locked?: string }): string | null {
    const R = this.rules();
    const cost = buildCost(it.loadout);
    if (R.cap > 0 && cost > R.cap) return `COSTS ${fmt(cost)} CR: THE HOST'S CAP IS ${fmt(R.cap)}`;
    if (it.locked) return it.locked;
    if (it.build) return null;
    if (!R.open) return "THE HOST ALLOWS PREBUILTS ONLY";
    const p = garageProblems(it.loadout, R.upCap, R.energyCap, R.tierCap, R.cap);
    return p.length ? p[0].toUpperCase() : null;
  }

  // ------------------------------------------------------------------------------------------ the lists

  private items(tab: Tab): Item[] {
    if (tab === "champions") {
      const have = this.h.unlockedBosses();
      return BOSSES.map((bo) => {
        const b = bo.id;
        const l = standardLoadout(b)!;
        const open = have.has(b);
        return { key: `std:${b}`, name: open ? buildName(b) : `${buildName(b)} (LOCKED)`, sub: `${bo.name}'S ${frameLine(l)}`, loadout: l, build: b, blurb: bossById(b)!.blurb, locked: open ? undefined : `BEAT ${bo.name} IN CAREER` };
      });
    }
    if (tab === "prebuilts")
      return STANDARD_BUILDS.filter((b) => !b.startsWith("frame:") && !isBossBuild(b)).map((b) => {
        const pb = prebuilt(b);
        const l = standardLoadout(b) ?? bareLoadout("journeyman");
        return { key: `std:${b}`, name: buildName(b), sub: frameLine(l), loadout: l, build: b, blurb: pb?.blurb ?? "The league's stock Journeyman and the basic deck." };
      });
    if (tab === "frames")
      return STANDARD_BUILDS.filter((b) => b.startsWith("frame:")).map((b) => {
        const l = standardLoadout(b)!;
        const f = FRAMES[l.frame];
        return { key: `std:${b}`, name: f.name.toUpperCase(), sub: `${MAKERS[f.maker].short} ${["STOCK", "ENTRY", "LINE", "FLAGSHIP"][f.tier]}`, loadout: l, build: b, blurb: "The bare frame with the basic deck: no parts." };
      });
    if (tab === "mine")
      return this.h.builds().list().map((t) => ({ key: `mine:${t.name}`, name: t.name, sub: frameLine(t.loadout), loadout: t.loadout, template: t }));
    return this.h.careerMechs().map((m) => ({ key: `career:${m.name}`, name: m.name.toUpperCase(), sub: `${m.pilot}'S ${frameLine(m.loadout)}`, loadout: m.loadout, blurb: "Your mech from career mode, as it stands in your workshop." }));
  }

  // ------------------------------------------------------------------------------------------ drawing

  draw(): void {
    const r = this.h.room();
    const seat = r?.seats.find((s) => s.id === this.seat);
    if (!r || !seat || r.phase !== "lobby") return this.close();
    const { W, H } = this.h.view.layout;
    const ctx = this.ctx;
    this.tip = null;
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    const P: Rect = { x: 6, y: 19, w: W - 12, h: H - 23 };
    this.h.ui.panel(P, GOLD, "#0f0d1c");
    if (this.draft) this.drawEditor(P, seat.color);
    else this.drawBrowser(P, seat.color, seat.id === this.h.you() ? null : seat.name);
    // the toast and the tip go over everything
    const age = this.h.time() - this.toastAt;
    if (age < 2.6 && this.toastText) {
      const tw = Math.min(W - 20, measure(this.toastText, "mini") + 16);
      const tr = { x: Math.round(W / 2 - tw / 2), y: P.y + P.h - 30, w: tw, h: 14 };
      ctx.globalAlpha = Math.min(1, (2.6 - age) * 3);
      ctx.fillStyle = C.ink;
      ctx.fillRect(tr.x - 1, tr.y - 1, tr.w + 2, tr.h + 2);
      ctx.fillStyle = "#2a1520";
      ctx.fillRect(tr.x, tr.y, tr.w, tr.h);
      drawText(ctx, clip(this.toastText, tw - 10), W / 2, tr.y + 5, "#ffd0c8", { font: "mini", align: "center" });
      ctx.globalAlpha = 1;
    }
    if (this.tip) drawTip(ctx, this.tip, this.h.view.pointer.x, this.h.view.pointer.y, W, H);
    if (this.closeAfterDraw) this.close();
    else if (this.h.view.keys.includes("Escape") && !this.h.typing()) {
      if (this.draft) this.draft = null;
      else this.close();
    }
  }

  /** Title row: what this picks, the lobby's rules, and the close button. */
  private header(P: Rect, title: string, sub: string): void {
    const ctx = this.ctx;
    drawText(ctx, title, P.x + 8, P.y + 6, GOLD);
    drawText(ctx, sub, P.x + 16 + measure(title), P.y + 8, C.dim, { font: "mini" });
    const R = this.rules();
    const close = { x: P.x + P.w - 18, y: P.y + 4, w: 14, h: 12 };
    // closed after the frame: the rest of this frame still draws from the draft and the seat
    if (this.h.ui.button(close, "X", { font: "mini", quiet: true })) this.closeAfterDraw = true;
    let x = close.x - 6;
    const chip = (label: string, color: string, tip: Tip) => {
      const w = measure(label, "mini") + 8;
      x -= w;
      const r = { x, y: P.y + 5, w, h: 10 };
      ctx.fillStyle = "#1a1730";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = color;
      ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1);
      drawText(ctx, label, r.x + 4, r.y + 2, color, { font: "mini" });
      this.hint(r, () => tip);
      x -= 4;
    };
    chip(R.cap ? `COST CAP ${fmt(R.cap)} CR` : "NO COST CAP", R.cap ? GOLD : C.dim, textTip("COST CAP", [R.cap ? `THE HOST CAPS EVERY BUILD AT ${fmt(R.cap)} CREDITS: THE FRAME, ITS MK II, AND EACH PART AND ITS MK II, AT CAREER SHOP PRICES. CARDS ARE FREE.` : "THE HOST HASN'T CAPPED WHAT A BUILD MAY COST."], GOLD));
    chip(R.open ? "OPEN HANGAR" : "PREBUILTS ONLY", R.open ? GREEN : "#33c4ff", textTip(R.open ? "OPEN HANGAR" : "PREBUILTS ONLY", [R.open ? "FLY A PREBUILT, A STOCK FRAME, YOUR OWN SAVED BUILD OR A CAREER MECH." : "THE HOST ALLOWS THE PREBUILTS AND STOCK FRAMES ONLY. YOU CAN STILL DESIGN AND SAVE BUILDS FOR LATER."], R.open ? GREEN : "#33c4ff"));
  }

  private drawBrowser(P: Rect, color: number, forBot: string | null): void {
    const ctx = this.ctx, ui = this.h.ui;
    const portrait = this.h.view.layout.portrait;
    const R = this.rules();
    this.header(P, "HANGAR", forBot ? `WHAT ${forBot} FLIES` : "PICK WHAT YOU FLY, OR BUILD YOUR OWN");
    // tabs
    const mine = this.h.builds().list();
    const career = forBot ? [] : this.h.careerMechs();
    const champs = this.h.unlockedBosses().size;
    const tabs: [Tab, string][] = [
      ["prebuilts", "PREBUILTS"],
      ["champions", `CHAMPIONS ${champs}/${BOSSES.length}`],
      ["mine", `MY BUILDS ${mine.length}`],
      ...(career.length ? ([["career", `CAREER ${career.length}`]] as [Tab, string][]) : []),
      ["frames", "STOCK FRAMES"],
    ];
    if (this.tab === "career" && !career.length) this.tab = "prebuilts";
    let tx = P.x + 8;
    const ty = P.y + 20;
    for (const [t, label] of tabs) {
      const w = measure(label, "mini") + 14;
      if (ui.button({ x: tx, y: ty, w, h: 13 }, label, { font: "mini", selected: this.tab === t, color: t === "mine" ? GREEN : GOLD })) {
        this.tab = t;
        this.scroll.list = 0;
        this.confirmDelete = "";
      }
      tx += w + 3;
    }
    const nb = { x: P.x + P.w - 92, y: ty, w: 84, h: 13 };
    if (ui.button(nb, "+ NEW BUILD", { font: "mini", color: GREEN, selected: this.tab === "mine" && !mine.length && Math.floor(this.h.time() * 2) % 2 === 0 })) this.startDraft({ name: "NEW BUILD", loadout: bareLoadout("journeyman") });
    this.hint(nb, () => textTip("NEW BUILD", ["DESIGN YOUR OWN MECH FROM ANY FRAME AND PART, BUILD ITS DECK, AND SAVE IT. SAVED BUILDS FOLLOW YOUR ACCOUNT."], GREEN));
    // list and inspector
    const top = ty + 18;
    const lw = portrait ? P.w - 16 : 176;
    const items = this.items(this.tab);
    const L: Rect = portrait ? { x: P.x + 8, y: top, w: lw, h: Math.min(19 * items.length + 4, Math.floor((P.h - (top - P.y)) * 0.35)) } : { x: P.x + 8, y: top, w: lw, h: P.y + P.h - 8 - top };
    const I: Rect = portrait ? { x: P.x + 8, y: L.y + L.h + 6, w: P.w - 16, h: P.y + P.h - 8 - (L.y + L.h + 6) } : { x: L.x + L.w + 8, y: top, w: P.x + P.w - 8 - (L.x + L.w + 8), h: L.h };
    if (!items.some((it) => it.key === this.sel)) this.sel = items[0]?.key ?? "";
    this.drawList(L, items);
    const it = items.find((x) => x.key === this.sel);
    if (it) this.drawInspector(I, it, color, !!forBot);
    else if (this.tab === "mine") {
      ui.panel(I, undefined, "#100e1e");
      const lines = ["NO SAVED BUILDS YET.", "", "PRESS + NEW BUILD TO DESIGN ONE: PICK A FRAME, FIT PARTS, BUILD ITS DECK.", "OR OPEN A PREBUILT AND PRESS EDIT A COPY."];
      lines.forEach((l, i) => wrap(l, I.w - 24, "mini").forEach((w, j) => drawText(ctx, w, I.x + I.w / 2, I.y + 30 + i * 12 + j * 7, i ? C.dim : "#ffffff", { font: "mini", align: "center" })));
      const where = this.h.builds().where;
      drawText(ctx, where, I.x + I.w / 2, I.y + I.h - 14, C.faint, { font: "mini", align: "center" });
    }
    void R;
  }

  private drawList(L: Rect, items: Item[]): void {
    const ctx = this.ctx, ui = this.h.ui;
    ui.panel(L, undefined, "#100e1e");
    const rh = 19;
    const n = Math.max(1, Math.floor((L.h - 4) / rh));
    const max = Math.max(0, items.length - n);
    const p = this.h.view.pointer;
    if (p.wheel && inRect(L, p.x, p.y)) this.scroll.list += Math.sign(p.wheel);
    this.scroll.list = Math.max(0, Math.min(max, this.scroll.list));
    const R = this.rules();
    items.slice(this.scroll.list, this.scroll.list + n).forEach((it, i) => {
      const r = { x: L.x + 2, y: L.y + 2 + i * rh, w: L.w - (max ? 8 : 4), h: rh - 2 };
      const on = it.key === this.sel;
      const hover = ui.hover(r);
      ctx.fillStyle = on ? "#2a2450" : hover ? "#1c1834" : "#151229";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      const f = FRAMES[it.loadout.frame];
      ctx.fillStyle = on ? GOLD : makerColor(f?.maker ?? "circuit");
      ctx.fillRect(r.x, r.y, 2, r.h);
      const cost = buildCost(it.loadout);
      const over = R.cap > 0 && cost > R.cap;
      const cl = cost ? `${fmt(cost)}` : "FREE";
      const cw = measure(cl, "mini");
      drawText(ctx, clip(it.name, r.w - cw - 14), r.x + 6, r.y + 3, on ? "#ffffff" : over ? C.faint : C.text, { font: "mini" });
      drawText(ctx, clip(it.sub, r.w - (over ? 50 : 12)), r.x + 6, r.y + 10, on ? C.dim : C.faint, { font: "mini" });
      drawText(ctx, cl, r.x + r.w - 4, r.y + 3, over ? C.hazard : GOLD, { font: "mini", align: "right" });
      if (over) drawText(ctx, "OVER CAP", r.x + r.w - 4, r.y + 10, C.hazard, { font: "mini", align: "right" });
      if (hover) ui.hot = true;
      if (ui.clicked(r)) {
        this.sel = it.key;
        this.confirmDelete = "";
        sfx.select();
      }
    });
    if (max) {
      const bar = { x: L.x + L.w - 5, y: L.y + 2, w: 3, h: L.h - 4 };
      ctx.fillStyle = "#221e33";
      ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
      const th = Math.max(8, Math.round((bar.h * n) / items.length));
      ctx.fillStyle = C.edgeLit;
      ctx.fillRect(bar.x, bar.y + Math.round(((bar.h - th) * this.scroll.list) / max), bar.w, th);
    }
  }

  /** A build in full: the mech in its bay, frame and stats, parts, the deck as cards, cost, and what you can do. */
  private drawInspector(I: Rect, it: Item, color: number, forBot: boolean): void {
    const ctx = this.ctx, ui = this.h.ui;
    const l = it.loadout;
    ui.panel(I, makerColor(FRAMES[l.frame]?.maker ?? "circuit"), "#100e1e");
    const bay: Rect = { x: I.x + 6, y: I.y + 6, w: 92, h: 104 };
    drawBay(ctx, bay);
    drawMech(ctx, bay, color, l, this.h.time());
    if (it.locked) {
      // a champion's mech you haven't earned: in shadow, with a padlock
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = C.ink;
      ctx.fillRect(bay.x, bay.y, bay.w, bay.h);
      ctx.globalAlpha = 1;
      drawText(ctx, "LOCKED", bay.x + bay.w / 2, bay.y + bay.h / 2 - 3, C.hazard, { align: "center" });
    }
    let x = bay.x + bay.w + 8;
    const tw = I.x + I.w - 8 - x;
    let y = I.y + 7;
    drawText(ctx, clip(it.name, tw, "big"), x, y, "#ffffff");
    y += 11;
    y = this.frameLines(l, x, y, tw);
    if (it.blurb) {
      for (const line of wrap(it.blurb.toUpperCase(), tw, "mini").slice(0, 2)) {
        drawText(ctx, line, x, y, C.text, { font: "mini" });
        y += 7;
      }
    }
    // parts, under the bay
    y = Math.max(y + 3, bay.y + bay.h + 6);
    y = this.partsList(l, I.x + 6, y, I.w - 12);
    // the deck as cards
    y += 4;
    drawText(ctx, "DECK", I.x + 6, y, GOLD, { font: "mini" });
    drawText(ctx, `${l.deck.length} CARDS`, I.x + 28, y, C.dim, { font: "mini" });
    drawDeckMix(ctx, l.deck, I.x + 70, y);
    y += 9;
    const footY = I.y + I.h - 20;
    deckRow((r, t) => this.hint(r, t), ctx, l, { x: I.x + 6, y, w: I.w - 12, h: Math.max(0, footY - y - 4) });
    // cost and actions
    const cost = buildCost(l);
    const why = this.flyProblem(it);
    drawText(ctx, "COST", I.x + 6, footY + 2, C.dim, { font: "mini" });
    drawText(ctx, cost ? `${fmt(cost)} CR` : "FREE", I.x + 26, footY + 1, why?.startsWith("COSTS") ? C.hazard : GOLD);
    if (why) drawText(ctx, clip(why, I.w - 260), I.x + 26, footY + 11, C.hazard, { font: "mini" });
    const btns: [string, { color?: string; selected?: boolean; disabled?: boolean }, () => void][] = [];
    if (it.template) {
      if (this.confirmDelete === it.template.name) btns.push(["SURE? DELETE", { color: C.hazard, selected: true }, () => {
        this.h.builds().remove(it.template!.name);
        this.confirmDelete = "";
        this.toast(`deleted ${it.template!.name}`, false);
      }]);
      else btns.push(["DELETE", { color: C.hazard }, () => (this.confirmDelete = it.template!.name)]);
      btns.push(["EDIT", { color: GREEN }, () => this.startDraft({ name: it.template!.name, loadout: it.loadout, from: it.template!.name })]);
    } else if (!it.build || !isBossBuild(it.build)) btns.push(["EDIT A COPY", { color: GREEN }, () => this.startDraft({ name: copyName(it.name), loadout: it.loadout })]);
    btns.push([forBot ? "GIVE TO BOT" : "FLY THIS", { color: GOLD, selected: !why, disabled: !!why }, () => this.fly(it)]);
    let bx = I.x + I.w - 6;
    for (let i = btns.length - 1; i >= 0; i--) {
      const [label, o, fn] = btns[i];
      const w = measure(label, "mini") + 16;
      bx -= w;
      if (ui.button({ x: bx, y: footY, w, h: 16 }, label, { font: "mini", ...o })) fn();
      bx -= 4;
    }
  }

  /** Frame, Mk and maker; Structure, energy and hand; the trait. Returns the next y. */
  private frameLines(l: Loadout, x: number, y: number, tw: number): number {
    const ctx = this.ctx;
    const f = FRAMES[l.frame];
    const k = kitOf(l);
    const fl = `${f.name.toUpperCase()} ${upsLabel(upsOf(l))}`.trim();
    drawText(ctx, fl, x, y, C.dim, { font: "mini" });
    drawLogo(ctx, f.maker, x + measure(fl, "mini") + 4, y - 1);
    drawText(ctx, MAKERS[f.maker].short, x + measure(fl, "mini") + 14, y, makerColor(f.maker), { font: "mini" });
    this.hint({ x, y: y - 1, w: tw, h: 8 }, () => frameTip(f.id));
    y += 9;
    drawText(ctx, "STRUCTURE", x, y, C.faint, { font: "mini" });
    const hp = kitStructure(k);
    for (let i = 0; i < hp; i++) {
      ctx.fillStyle = GREEN;
      ctx.fillRect(x + 42 + i * 4, y + 1, 3, 3);
    }
    const ex = x + 42 + Math.max(hp, 4) * 4 + 8;
    drawText(ctx, "ENERGY", ex, y, C.faint, { font: "mini" });
    bolts(ctx, ex + 28, y - 1, loadoutEnergy(l), frameEnergy(f, upsOf(l)));
    drawText(ctx, `HAND ${k.hand}`, ex + 32 + frameEnergy(f, upsOf(l)) * 5, y, C.faint, { font: "mini" });
    y += 9;
    for (const line of frameLines(f).flatMap((t) => wrap(t, tw, "mini")).slice(0, 3)) {
      drawText(ctx, line, x, y, "#e8b8ff", { font: "mini" });
      y += 7;
    }
    return y + 2;
  }

  /** One row per hardpoint, two columns: slot, part, Mk II, tier. Returns the next y. */
  private partsList(l: Loadout, x: number, y: number, w: number): number {
    const ctx = this.ctx;
    const f = FRAMES[l.frame];
    drawText(ctx, "PARTS", x, y, GOLD, { font: "mini" });
    const used = l.slots.filter(Boolean).length;
    drawText(ctx, `${used}/${f.hardpoints.length} FITTED`, x + 26, y, C.dim, { font: "mini" });
    y += 9;
    const cw = Math.floor((w - 4) / 2);
    f.hardpoints.forEach((hp, i) => {
      const r = { x: x + (i % 2) * (cw + 4), y: y + Math.floor(i / 2) * 11, w: cw, h: 10 };
      ctx.fillStyle = "#151229";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      const e = l.slots[i];
      const m = e && MODULES[e.module];
      const sl = SLOT_NAMES[hp];
      tag(ctx, r.x + 1, r.y + 1, sl, C.faint);
      const nx = r.x + measure(sl, "mini") + 10;
      if (m) {
        ctx.fillStyle = makerColor(m.maker);
        ctx.fillRect(r.x, r.y, 1, r.h);
        const right = r.x + r.w - 2;
        const t = `T${m.tier}${e!.mk >= 2 ? " MK II" : ""}`;
        drawText(ctx, t, right, r.y + 3, e!.mk >= 2 ? ENERGY : TIER_COLOR[m.tier], { font: "mini", align: "right" });
        drawText(ctx, clip(m.name.toUpperCase(), right - nx - measure(t, "mini") - 4), nx, r.y + 3, "#ffffff", { font: "mini" });
        this.hint(r, () => moduleTip(m.id, e!.mk));
      } else drawText(ctx, "EMPTY", nx, r.y + 3, C.faint, { font: "mini" });
    });
    return y + Math.ceil(f.hardpoints.length / 2) * 11;
  }

  private fly(it: Item): void {
    const me = this.seat === this.h.you();
    const id = me ? undefined : this.seat!;
    if (it.build) this.h.send({ type: "build", build: it.build, id });
    else this.h.send({ type: "loadout", loadout: structuredClone(it.loadout), name: it.name, id });
    sfx.select();
    this.close();
  }

  // ------------------------------------------------------------------------------------------ the editor

  private startDraft(d: Draft): void {
    const l = structuredClone(d.loadout);
    if (!l.deck.length) l.deck = [...BASIC_DECK];
    this.draft = { name: cleanTemplateName(d.name) || "NEW BUILD", loadout: l, from: d.from };
    this.editTab = "parts";
    this.slot = 0;
    this.fresh.clear();
    this.scroll.parts = 0;
    this.scroll.deck.off = 0;
    this.confirmDelete = "";
  }

  /** After the frame or parts change: drop cards the kit lost, and put new parts' cards in the deck. */
  private refitDeck(before: Set<CardId>): void {
    const l = this.draft!.loadout;
    const allowed = allowedCards(kitOf(l));
    let deck = fixDeck(l.deck, allowed, minDeckOf(l));
    const added: string[] = [];
    for (const id of deckOrder(allowed)) {
      if (before.has(id) || CARDS[id].maker === "basic" || deck.includes(id)) continue;
      const n = Math.min(2, copiesAllowed(id), MAX_DECK - deck.length);
      if (n <= 0) {
        this.fresh.add(id);
        continue;
      }
      deck = [...deck, ...Array<CardId>(n).fill(id)];
      added.push(`${n} ${CARDS[id].name}`);
    }
    l.deck = deck;
    if (added.length) this.toast(`added to the deck: ${added.join(", ")}`, false);
  }

  private setFrame(id: string): void {
    const d = this.draft!;
    const before = allowedCards(kitOf(d.loadout));
    const f = FRAMES[id];
    // keep the parts that still have a slot of their kind
    const old = d.loadout.slots.filter((e): e is NonNullable<typeof e> => !!e);
    const slots: Loadout["slots"] = f.hardpoints.map(() => null);
    for (const e of old) {
      const m = MODULES[e.module];
      const i = f.hardpoints.findIndex((h, j) => !slots[j] && fits(m, h));
      if (i >= 0) slots[i] = e;
    }
    d.loadout = { frame: id, ...(d.loadout.up ? { up: d.loadout.up } : {}), slots, deck: d.loadout.deck };
    // energy: drop parts from the end until they fit
    for (let i = slots.length - 1; i >= 0 && loadoutEnergy(d.loadout) > frameEnergy(f, upsOf(d.loadout)); i--) slots[i] = null;
    this.slot = Math.min(this.slot, f.hardpoints.length - 1);
    this.refitDeck(before);
  }

  private setModule(slot: number, id: string | null, mk = 1): void {
    const d = this.draft!;
    const before = allowedCards(kitOf(d.loadout));
    const f = FRAMES[d.loadout.frame];
    const slots = [...d.loadout.slots];
    if (id) {
      // a part fits once: move it if it's fitted elsewhere
      const j = slots.findIndex((e) => e?.module === id);
      if (j >= 0 && j !== slot) slots[j] = null;
    }
    slots[slot] = id ? { module: id, mk } : null;
    const next = { ...d.loadout, slots };
    if (loadoutEnergy(next) > frameEnergy(f, upsOf(next))) return this.toast(`not enough energy: the ${f.name} has ${frameEnergy(f, upsOf(next))}`);
    d.loadout = next;
    this.refitDeck(before);
  }

  private drawEditor(P: Rect, color: number): void {
    const ctx = this.ctx, ui = this.h.ui;
    const d = this.draft!;
    const l = d.loadout;
    const f = FRAMES[l.frame];
    const portrait = this.h.view.layout.portrait;
    this.header(P, d.from ? "EDIT BUILD" : "NEW BUILD", "PICK A FRAME, FIT PARTS, BUILD THE DECK");
    // left column: the name, the mech, the frame, the stats
    const lw = portrait ? P.w - 16 : 176;
    const L: Rect = { x: P.x + 8, y: P.y + 20, w: lw, h: portrait ? 132 : P.h - 28 };
    ui.panel(L, makerColor(f.maker), "#100e1e");
    const nr = { x: L.x + 4, y: L.y + 4, w: L.w - 8, h: 14 };
    ctx.fillStyle = "#0a0914";
    ctx.fillRect(nr.x, nr.y, nr.w, nr.h);
    ctx.fillStyle = ui.hover(nr) ? GOLD : C.edge;
    ctx.fillRect(nr.x, nr.y + nr.h - 1, nr.w, 1);
    drawText(ctx, d.name, nr.x + 4, nr.y + 4, "#ffffff");
    drawText(ctx, "RENAME", nr.x + nr.w - 4, nr.y + 5, ui.hover(nr) ? GOLD : C.faint, { font: "mini", align: "right" });
    if (ui.hover(nr)) ui.hot = true;
    if (ui.clicked(nr)) this.h.editText(nr, d.name, 14, (v) => (d.name = cleanTemplateName(v) || d.name));
    const bay: Rect = portrait ? { x: L.x + 4, y: L.y + 22, w: 80, h: L.h - 26 } : { x: L.x + 4, y: L.y + 22, w: L.w - 8, h: 96 };
    drawBay(ctx, bay);
    drawMech(ctx, bay, color, l, this.h.time());
    let y = portrait ? L.y + 22 : bay.y + bay.h + 5;
    const cx = portrait ? bay.x + bay.w + 6 : L.x + 4, cw = portrait ? L.x + L.w - 4 - cx : L.w - 8;
    // frame picker
    const fi = FRAME_ORDER.indexOf(l.frame);
    const step = (k: number) => this.setFrame(FRAME_ORDER[(fi + k + FRAME_ORDER.length) % FRAME_ORDER.length]);
    if (ui.button({ x: cx, y, w: 14, h: 14 }, "<", { font: "mini" })) step(-1);
    if (ui.button({ x: cx + cw - 14, y, w: 14, h: 14 }, ">", { font: "mini" })) step(1);
    const fr = { x: cx + 16, y, w: cw - 32, h: 14 };
    ctx.fillStyle = "#151229";
    ctx.fillRect(fr.x, fr.y, fr.w, fr.h);
    drawText(ctx, clip(f.name.toUpperCase(), fr.w - 14), fr.x + fr.w / 2 + 5, fr.y + 4, "#ffffff", { font: "mini", align: "center" });
    drawLogo(ctx, f.maker, fr.x + fr.w / 2 - measure(clip(f.name.toUpperCase(), fr.w - 14), "mini") / 2 - 6, fr.y + 3);
    this.hint(fr, () => frameTip(f.id));
    if (ui.hover(fr) && this.h.view.pointer.wheel) step(Math.sign(this.h.view.pointer.wheel));
    y += 17;
    // frame upgrades: each button steps its stat 0 > 1 > 2 > 3 > 0
    const half = Math.floor((cw - 3) / 2);
    const ups = upsOf(l);
    ([["energy", "ENERGY", ENERGY], ["hp", "STRUCT", GREEN]] as [FrameStat, string, string][]).forEach(([stat, name, color], i) => {
      const r = { x: cx + i * (half + 3), y, w: half, h: 12 };
      if (ui.button(r, `${name} +${ups[stat]}`, { font: "mini", selected: ups[stat] > 0, color })) {
        const up = { ...ups, [stat]: (ups[stat] + 1) % (MAX_FRAME_UP + 1) };
        const next: Loadout = { ...l, up };
        if (!up.energy && !up.hp) delete next.up;
        if (loadoutEnergy(next) > frameEnergy(f, up)) this.toast("take a part off first: that's less energy");
        else d.loadout = next;
      }
      this.hint(r, () => {
        const more = { ...ups, [stat]: Math.min(MAX_FRAME_UP, ups[stat] + 1) };
        const extra = buildCost({ ...l, up: more }) - buildCost(l);
        return textTip(stat === "energy" ? "ENERGY UPGRADES" : "STRUCTURE UPGRADES", [
          `+1 ${stat === "energy" ? "ENERGY" : "STRUCTURE"} EACH, UP TO ${MAX_FRAME_UP}. CLICK TO STEP ${ups[stat]} > ${(ups[stat] + 1) % (MAX_FRAME_UP + 1)}.`,
          extra > 0 ? `THE NEXT ONE COSTS ${fmt(extra)} CR. EACH UPGRADE COSTS MORE THAN THE LAST.` : `ALL ${MAX_FRAME_UP} TAKEN.`,
        ], color);
      });
    });
    y += 16;
    // stats
    const k = kitOf(l);
    drawText(ctx, "STRUCTURE", cx, y, C.faint, { font: "mini" });
    for (let i = 0; i < kitStructure(k); i++) {
      ctx.fillStyle = GREEN;
      ctx.fillRect(cx + 42 + i * 4, y + 1, 3, 3);
    }
    y += 9;
    const used = loadoutEnergy(l), cap = frameEnergy(f, upsOf(l));
    drawText(ctx, "ENERGY", cx, y, C.faint, { font: "mini" });
    bolts(ctx, cx + 42, y - 1, used, cap);
    drawText(ctx, `${used}/${cap}`, cx + 46 + cap * 5, y, ENERGY, { font: "mini" });
    y += 9;
    drawText(ctx, `HAND ${k.hand}`, cx, y, C.faint, { font: "mini" });
    y += 9;
    // the trait in full: the column has room below it, so don't cut long ones (a Shogun's) short
    if (!portrait)
      for (const line of frameLines(f).flatMap((t) => wrap(t, cw, "mini")).slice(0, Math.max(4, Math.floor((L.y + L.h - 4 - y) / 7)))) {
        drawText(ctx, line, cx, y, "#e8b8ff", { font: "mini" });
        y += 7;
      }
    // right: parts or deck, then the footer
    const Rr: Rect = portrait ? { x: P.x + 8, y: L.y + L.h + 4, w: P.w - 16, h: P.y + P.h - 8 - (L.y + L.h + 4) } : { x: L.x + L.w + 8, y: L.y, w: P.x + P.w - 8 - (L.x + L.w + 8), h: L.h };
    const tabsY = Rr.y;
    const deckBad = loadoutProblems(l).some((p) => /deck|card/i.test(p));
    const tabs: ["parts" | "deck", string, string][] = [
      ["parts", `PARTS ${l.slots.filter(Boolean).length}/${f.hardpoints.length}`, GOLD],
      ["deck", `DECK ${l.deck.length}/${MAX_DECK}`, deckBad ? C.hazard : GOLD],
    ];
    let tx = Rr.x;
    const tw = Math.floor((Rr.w - 4) / 2);
    for (const [t, label, col] of tabs) {
      const blink = t === "deck" && this.editTab !== "deck" && this.fresh.size > 0 && Math.floor(this.h.time() * 2) % 2 === 0;
      if (ui.button({ x: tx, y: tabsY, w: tw, h: 16 }, label, { selected: this.editTab === t || blink, color: col, icon: t === "deck" ? "cards" : "plate" })) this.editTab = t;
      tx += tw + 4;
    }
    const foot = 22;
    const B: Rect = { x: Rr.x, y: tabsY + 20, w: Rr.w, h: Rr.h - 20 - foot };
    ui.panel(B, undefined, "#100e1e");
    if (this.editTab === "parts") this.drawParts(B);
    else
      drawDeckGrid(
        { ctx, ui, pointer: this.h.view.pointer, time: () => this.h.time(), hint: (r, t) => this.hint(r, t) },
        { x: B.x + 2, y: B.y + 4, w: B.w - 4, h: B.h - 6 },
        {
          deck: l.deck,
          allowed: allowedCards(k),
          level: (id) => cardLevel(k, id),
          fresh: this.fresh,
          min: minDeckOf(l),
          set: (id, n) => {
            const rest = l.deck.filter((c) => c !== id);
            l.deck = [...rest, ...Array<CardId>(Math.max(0, n)).fill(id)];
            this.fresh.delete(id);
          },
        },
        this.scroll.deck,
      );
    // footer: cost against the cap, what's wrong, and save / fly
    const fy = Rr.y + Rr.h - foot + 4;
    const cost = buildCost(l);
    const R = this.rules();
    const over = R.cap > 0 && cost > R.cap;
    drawText(ctx, "COST", Rr.x, fy + 4, C.dim, { font: "mini" });
    const cl = `${fmt(cost)} CR`;
    drawText(ctx, cl, Rr.x + 20, fy + 3, over ? C.hazard : GOLD);
    if (R.cap) drawText(ctx, `/ ${fmt(R.cap)} CAP`, Rr.x + 24 + measure(cl), fy + 4, over ? C.hazard : C.faint, { font: "mini" });
    const problems = loadoutProblems(l);
    const me = this.seat === this.h.you();
    const why = problems[0]?.toUpperCase() ?? this.flyProblem({ loadout: l });
    const btns: [string, { color?: string; selected?: boolean; disabled?: boolean }, () => void][] = [
      ["BACK", { quiet: true } as { color?: string }, () => (this.draft = null)],
      ["SAVE", { color: GREEN, disabled: problems.length > 0 }, () => this.saveDraft()],
      [me ? "SAVE AND FLY" : "SAVE, GIVE TO BOT", { color: GOLD, selected: !why, disabled: !!why }, () => {
        if (this.saveDraft()) this.fly({ key: "", name: d.name, sub: "", loadout: l });
      }],
    ];
    let bx = Rr.x + Rr.w;
    const widths = btns.map(([label]) => measure(label, "mini") + 16);
    for (let i = btns.length - 1; i >= 0; i--) {
      bx -= widths[i];
      const [label, o, fn] = btns[i];
      if (ui.button({ x: bx, y: fy, w: widths[i], h: 16 }, label, { font: "mini", ...o })) fn();
      bx -= 4;
    }
    if (why) drawText(ctx, clip(why, bx - (Rr.x + 110)), Rr.x + 110, fy + 5, C.hazard, { font: "mini" });
  }

  /** Saves the draft as a template. True if it saved. */
  private saveDraft(): boolean {
    const d = this.draft!;
    const problems = loadoutProblems(d.loadout);
    if (problems.length) {
      this.toast(problems[0]);
      return false;
    }
    const store = this.h.builds();
    if (d.from && d.from !== d.name) store.remove(d.from);
    const err = store.put({ name: d.name, loadout: d.loadout });
    if (err) {
      this.toast(err);
      return false;
    }
    this.toast(`saved ${d.name}: ${store.where.toLowerCase()}`, false);
    d.from = d.name;
    this.tab = "mine";
    this.sel = `mine:${d.name}`;
    return true;
  }

  /** The parts tab: the frame's hardpoints on the left, the parts that fit the chosen one on the right. */
  private drawParts(B: Rect): void {
    const ctx = this.ctx, ui = this.h.ui;
    const l = this.draft!.loadout;
    const f = FRAMES[l.frame];
    const portrait = this.h.view.layout.portrait;
    const sw = portrait ? Math.floor(B.w * 0.42) : 150;
    drawText(ctx, "HARDPOINTS", B.x + 6, B.y + 5, C.dim, { font: "mini" });
    f.hardpoints.forEach((hp, i) => {
      const r = { x: B.x + 4, y: B.y + 14 + i * 22, w: sw, h: 20 };
      const on = this.slot === i;
      const e = l.slots[i];
      const m = e && MODULES[e.module];
      const hover = ui.hover(r);
      ctx.fillStyle = on ? "#2a2450" : hover ? "#1c1834" : "#151229";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = on ? GOLD : m ? makerColor(m.maker) : C.edge;
      ctx.fillRect(r.x, r.y, 2, r.h);
      tag(ctx, r.x + 5, r.y + 2, SLOT_NAMES[hp], on ? GOLD : C.faint);
      if (m) {
        drawText(ctx, clip(m.name.toUpperCase(), r.w - 12), r.x + 5, r.y + 12, "#ffffff", { font: "mini" });
        const t = `T${m.tier}${e!.mk >= 2 ? " MK II" : ""}`;
        drawText(ctx, t, r.x + r.w - 4, r.y + 3, e!.mk >= 2 ? ENERGY : TIER_COLOR[m.tier], { font: "mini", align: "right" });
        this.hint(r, () => moduleTip(m.id, e!.mk));
      } else drawText(ctx, on ? "PICK A PART >" : "EMPTY", r.x + 5, r.y + 12, on ? GOLD : C.faint, { font: "mini" });
      if (hover) ui.hot = true;
      if (ui.clicked(r)) {
        this.slot = i;
        this.scroll.parts = 0;
        sfx.select();
      }
    });
    // the chosen slot: its part's Mk and remove, then every part that fits
    const hp = f.hardpoints[this.slot];
    const cur = l.slots[this.slot];
    const X: Rect = { x: B.x + sw + 10, y: B.y + 4, w: B.w - sw - 14, h: B.h - 8 };
    drawText(ctx, `PARTS FOR THE ${SLOT_NAMES[hp]} SLOT`, X.x, X.y + 1, GOLD, { font: "mini" });
    let y = X.y + 10;
    if (cur) {
      const m = MODULES[cur.module];
      const half = 44;
      for (const mk of [1, 2]) {
        const r = { x: X.x + X.w - 2 * half - 52 + (mk - 1) * (half + 2), y, w: half, h: 11 };
        if (ui.button(r, MK_NAMES[mk], { font: "mini", selected: cur.mk === mk, color: ENERGY })) this.setModule(this.slot, m.id, mk);
        if (mk === 2) this.hint(r, () => moduleTip(m.id, 2));
      }
      if (ui.button({ x: X.x + X.w - 48, y, w: 48, h: 11 }, "REMOVE", { font: "mini", color: C.hazard })) this.setModule(this.slot, null);
      drawText(ctx, clip(m.name.toUpperCase(), X.w - 2 * half - 60), X.x, y + 3, "#ffffff", { font: "mini" });
      y += 15;
    }
    const rest = Object.values(MODULES)
      .filter((m) => fits(m, hp))
      .sort((a, b) => MAKER_ORDER.indexOf(a.maker) - MAKER_ORDER.indexOf(b.maker) || a.tier - b.tier || a.name.localeCompare(b.name));
    const rh = 15;
    const box: Rect = { x: X.x, y, w: X.w, h: X.y + X.h - y };
    const n = Math.max(1, Math.floor(box.h / rh));
    const max = Math.max(0, rest.length - n);
    const p = this.h.view.pointer;
    if (p.wheel && inRect(box, p.x, p.y)) this.scroll.parts += Math.sign(p.wheel);
    this.scroll.parts = Math.max(0, Math.min(max, this.scroll.parts));
    const energyLeft = frameEnergy(f, upsOf(l)) - loadoutEnergy(l) + (cur ? moduleEnergy(MODULES[cur.module], cur.mk) : 0);
    rest.slice(this.scroll.parts, this.scroll.parts + n).forEach((m, i) => {
      const r = { x: box.x, y: box.y + i * rh, w: box.w - (max ? 6 : 0), h: rh - 2 };
      const fitted = cur?.module === m.id;
      const elsewhere = !fitted && l.slots.some((e) => e?.module === m.id);
      const noEnergy = m.energy > energyLeft;
      const hover = ui.hover(r);
      ctx.fillStyle = fitted ? "#1f3a2a" : hover && !noEnergy ? "#1c1834" : "#151229";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = makerColor(m.maker);
      ctx.fillRect(r.x, r.y, 2, r.h);
      drawLogo(ctx, m.maker, r.x + 5, r.y + 3);
      const right = r.x + r.w - 4;
      const price = `${fmt(TIER_PRICE_OF(m.tier))}`;
      drawText(ctx, price, right, r.y + 4, GOLD, { font: "mini", align: "right" });
      const bx = right - measure(price, "mini") - 6 - m.energy * 5;
      bolts(ctx, bx, r.y + 3, m.energy, m.energy, noEnergy ? C.hazard : ENERGY);
      tag(ctx, bx - 18, r.y + 2, `T${m.tier}`, TIER_COLOR[m.tier]);
      const name = m.name.toUpperCase() + (fitted ? "  FITTED" : elsewhere ? "  (IN ANOTHER SLOT)" : "");
      drawText(ctx, clip(name, bx - 22 - (r.x + 16)), r.x + 16, r.y + 4, noEnergy ? C.faint : fitted ? GREEN : "#ffffff", { font: "mini" });
      this.hint(r, () => moduleTip(m.id, 1, { price: TIER_PRICE_OF(m.tier) }));
      if (hover) ui.hot = true;
      if (ui.clicked(r) && !fitted) {
        if (noEnergy) this.toast(`${m.name} needs ${m.energy} energy: ${energyLeft} free`);
        else {
          this.setModule(this.slot, m.id, 1);
          sfx.select();
        }
      }
    });
    if (max && this.scroll.parts < max) drawText(ctx, `SCROLL FOR ${max - this.scroll.parts} MORE`, box.x + box.w - 2, box.y + box.h - 6, C.faint, { font: "mini", align: "right" });
  }
}

// ------------------------------------------------------------------------------------------ helpers

const TIER_PRICES = [0, 200, 600, 1500];
const TIER_PRICE_OF = (t: number) => TIER_PRICES[t] ?? 0;

/** "SWIFTLET E+1 S+2" */
function frameLine(l: Loadout): string {
  const f = FRAMES[l.frame];
  return `${(f?.name ?? "?").toUpperCase()} ${upsLabel(upsOf(l))}`.trim();
}

/** "MY SKYLARK", cut to a template name's length. */
function copyName(name: string): string {
  return cleanTemplateName(`MY ${name}`) || "NEW BUILD";
}

/** A hangar bay: back wall with gantry posts, a light from above, a striped floor edge. */
export function drawBay(ctx: CanvasRenderingContext2D, r: Rect): void {
  ctx.fillStyle = "#0b0a14";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = "#16132a";
  for (let x = r.x + 6; x < r.x + r.w; x += 14) ctx.fillRect(x, r.y, 2, r.h - 8);
  ctx.fillStyle = "#1d1936";
  for (let y = r.y + 10; y < r.y + r.h - 8; y += 18) ctx.fillRect(r.x, y, r.w, 1);
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = "#fff2c0";
  for (let j = 0; j < r.h - 8; j++) {
    const w = Math.min(r.w, 10 + j * 0.8);
    ctx.fillRect(Math.round(r.x + r.w / 2 - w / 2), r.y + j, Math.round(w), 1);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = GOLD;
  ctx.fillRect(Math.round(r.x + r.w / 2 - 5), r.y, 10, 2);
  ctx.fillStyle = "#2a2548";
  ctx.fillRect(r.x, r.y + r.h - 8, r.w, 8);
  ctx.fillStyle = "#3a3462";
  ctx.fillRect(r.x, r.y + r.h - 8, r.w, 1);
  for (let x = 0; x < r.w; x++) {
    ctx.fillStyle = Math.floor((x + 2) / 3) % 2 ? GOLD : "#14121f";
    ctx.fillRect(r.x + x, r.y + r.h - 2, 1, 2);
  }
}

/** The mech of a loadout standing in a bay, as big as fits. */
function drawMech(ctx: CanvasRenderingContext2D, bay: Rect, color: number, l: Loadout, time: number): void {
  const look = lookOf(kitOf(l));
  const spr = mechSprite(color, Math.floor(time * 2) % 2 ? "idle1" : "idle0", look);
  drawInBay(ctx, bay, spr, color, look);
}

/** A deck as a row of small cards with their counts, overlapping when space is short; each shows its rules. */
function deckRow(hint: (r: Rect, t: () => Tip) => void, ctx: CanvasRenderingContext2D, l: Loadout, R: Rect): void {
  const k = kitOf(l);
  const counts = new Map<CardId, number>();
  for (const id of l.deck) counts.set(id, (counts.get(id) ?? 0) + 1);
  const ids = deckOrder(counts.keys());
  if (!ids.length || R.h < MH + 3) return;
  const y = R.y + 3;
  const step = Math.min(MW + 4, Math.floor((R.w - MW) / Math.max(1, ids.length - 1)));
  // cards first, then each one's count hung off the corner of the part of it you can see
  ids.forEach((id, i) => ctx.drawImage(cardMini(id, cardLevel(k, id)), R.x + i * step, y));
  ids.forEach((id, i) => {
    const x = R.x + i * step;
    const n = counts.get(id)!;
    const label = `x${n}`;
    const bw = measure(label, "mini") + 4;
    const bx = x + Math.min(step, MW) - bw + 1;
    ctx.fillStyle = C.ink;
    ctx.fillRect(bx - 1, y - 4, bw + 2, 9);
    ctx.fillStyle = TYPE_COLORS[typeOf(id)].light;
    ctx.fillRect(bx, y - 3, bw, 7);
    drawText(ctx, label, bx + 2, y - 2, C.ink, { font: "mini" });
    hint({ x, y, w: Math.min(step, MW), h: MH }, () => cardTip(id, cardLevel(k, id), `${n} IN THE DECK.`));
  });
}

