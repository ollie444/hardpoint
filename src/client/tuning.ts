// The balance editor (tuning.html): every card's numbers, actions, aim and text; every module and frame; the
// prices and a few match rules. Edits save in this browser at once and the game picks them up when it next starts.
// EXPORT gives the whole set as tuning.json, to commit so everyone plays with them.

import {
  CARDS,
  CARD_NUMS,
  FRAMES,
  FRAME_ORDER,
  FRAME_TIER_NAMES,
  MAKERS,
  MAKER_MODULES,
  MODULES,
  STANDING_ORDER,
  TIER_NAMES,
  applyTuning,
  baseValues,
  committedTuning,
  type CardId,
  type Hardpoint,
  type Tuning,
} from "../engine";
import { loadLocalTuning, saveLocalTuning } from "./tuningstore";

type Json = Record<string, unknown>;

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (x: unknown): x is Json => !!x && typeof x === "object" && !Array.isArray(x);

/** `b` laid over `a`: objects merge, anything else is replaced. */
function merge(a: unknown, b: unknown): unknown {
  if (!isObj(a) || !isObj(b)) return clone(b);
  const out: Json = clone(a);
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? merge(out[k], v) : clone(v);
  return out;
}

/** Drops empty objects left behind by resets. */
function prune(o: Json): Json {
  for (const [k, v] of Object.entries(o)) {
    if (isObj(v)) {
      prune(v);
      if (!Object.keys(v).length) delete o[k];
    }
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ state

let local: Tuning = loadLocalTuning();
const base = baseValues();
const committed = committedTuning();
applyTuning(local);

/** The value the game had before this browser's edits: its own, with tuning.json's changes. */
function before(path: string[]): unknown {
  const c = path.reduce<unknown>((o, k) => (isObj(o) ? o[k] : undefined), committed);
  return c !== undefined ? c : baseAt(path);
}
/** The game's own value for a tuning path. */
function baseAt(path: string[]): unknown {
  const [kind, id, field, sub] = path;
  if (kind === "cards") return field === "nums" ? base.nums[id as CardId]?.[sub]?.v : (base.cards[id] as unknown as Json)?.[field];
  if (kind === "modules") return (base.modules[id] as unknown as Json)?.[field];
  if (kind === "frames") return (base.frames[id] as unknown as Json)?.[field];
  if (kind === "makerModules") return (base.makerModules[id as keyof typeof base.makerModules] as unknown as Json)?.[field];
  if (kind === "rules") return (base.rules as Json)[id];
  if (kind === "prices") {
    if (id === "moduleTier") return base.moduleTier;
    if (id === "frameTier") return base.frameTier;
    if (id === "energyUp") return base.up.energy;
    if (id === "hpUp") return base.up.hp;
    if (id === "slot") return base.slot.base;
    if (id === "standing") return base.standing;
  }
  return undefined;
}

/** Sets one value in this browser's changes (or drops the change if it's back to the value before). */
function put(path: string[], value: unknown): void {
  let o = local as Json;
  for (const k of path.slice(0, -1)) o = (isObj(o[k]) ? o[k] : (o[k] = {})) as Json;
  const last = path[path.length - 1];
  if (same(value, before(path))) delete o[last];
  else o[last] = clone(value);
  prune(local as Json);
  saveLocalTuning(local);
  applyTuning(local);
  refresh();
}

/** Is a path changed from the game's own value (by this browser or by tuning.json)? */
const changed = (path: string[], now: unknown) => !same(now, baseAt(path));
/** The same, for one entry of a pair (Mk I or Mk II). */
const changedAt = (path: string[], now: unknown[], k: number) => !same(now[k], (baseAt(path) as unknown[] | undefined)?.[k]);

// ------------------------------------------------------------------------------------------------ building blocks

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  for (const k of kids) e.append(k);
  return e;
};

/** Every input re-reads its value and marks itself after any edit. */
let checks: (() => void)[] = [];
const refresh = () => {
  for (const c of checks) c();
  status();
};

function numIn(get: () => number, set: (v: number) => void, isChanged: () => boolean, opts: { min?: number; step?: number } = {}): HTMLInputElement {
  const i = el("input", { type: "number", step: String(opts.step ?? 1) });
  if (opts.min !== undefined) i.min = String(opts.min);
  i.addEventListener("change", () => {
    const v = Number(i.value);
    if (i.value !== "" && Number.isFinite(v)) set(v);
    else i.value = String(get());
  });
  checks.push(() => {
    if (document.activeElement !== i) i.value = String(get());
    i.classList.toggle("changed-v", isChanged());
  });
  return i;
}

function textIn(get: () => string, set: (v: string) => void, isChanged: () => boolean, area = false): HTMLInputElement | HTMLTextAreaElement {
  const i = area ? el("textarea", { rows: 2 }) : el("input", { cls: "txt" });
  i.addEventListener("change", () => set(i.value));
  checks.push(() => {
    if (document.activeElement !== i) i.value = get();
    i.classList.toggle("changed-v", isChanged());
  });
  return i;
}

function pick<T extends string | number>(options: { v: T; label: string }[], get: () => T, set: (v: T) => void, isChanged: () => boolean): HTMLSelectElement {
  const s = el("select");
  for (const o of options) s.append(el("option", { value: String(o.v), textContent: o.label }));
  s.addEventListener("change", () => set(options.find((o) => String(o.v) === s.value)!.v));
  checks.push(() => {
    s.value = String(get());
    s.classList.toggle("changed-v", isChanged());
  });
  return s;
}

/** A row that marks itself when anything in it is changed, with a button to put it back. */
function row(kind: string, id: string, search: string, cells: (Node | string)[][], isChanged: () => boolean): HTMLTableRowElement {
  const tr = el("tr");
  tr.dataset.search = search.toLowerCase();
  for (const c of cells) tr.append(el("td", {}, ...c));
  const reset = el("button", { cls: "reset", textContent: "reset", title: "Put this one back to the game's own values" });
  reset.addEventListener("click", () => {
    const o = (local as Json)[kind];
    if (isObj(o)) delete o[id];
    // tuning.json's change, if any, stays (that's the game's value now); this resets to it
    prune(local as Json);
    saveLocalTuning(local);
    applyTuning(local);
    refresh();
  });
  tr.firstElementChild!.append(reset);
  checks.push(() => {
    const on = isChanged();
    tr.classList.toggle("changed", on);
    reset.style.visibility = (local as Json)[kind] && isObj((local as Json)[kind]) && ((local as Json)[kind] as Json)[id] ? "visible" : "hidden";
  });
  return tr;
}

const idCell = (name: string, sub: string) => el("div", { cls: "id" }, el("b", { textContent: name }), el("span", { textContent: sub }));
const table = (heads: string[], rows: HTMLTableRowElement[]) => el("table", {}, el("thead", {}, el("tr", {}, ...heads.map((h) => el("th", { textContent: h })))), el("tbody", {}, ...rows));
const makerName = (m: string) => (m === "basic" ? "Stock" : MAKERS[m as keyof typeof MAKERS]?.short ?? m);

// ------------------------------------------------------------------------------------------------ the tabs

function cardsTab(): HTMLElement {
  const rows: HTMLTableRowElement[] = [];
  for (const id of Object.keys(CARDS) as CardId[]) {
    if (id === "lurch") continue;
    const d = () => CARDS[id];
    const P = (field: string, sub?: string) => ["cards", id, field, ...(sub ? [sub] : [])];
    const pairOf = (field: "ap" | "rules" | "face" | "face2") => () => d()[field] as [unknown, unknown] | undefined;
    // actions
    const ap = el(
      "div",
      { cls: "grid grid-2" },
      ...[0, 1].flatMap((k) => [
        el("span", { cls: "h", textContent: k ? "Mk II" : "Mk I" }),
        numIn(() => d().ap[k], (v) => put(P("ap"), Object.assign([...d().ap], { [k]: Math.max(1, Math.min(2, v)) })), () => changedAt(P("ap"), d().ap, k), { min: 1 }),
      ]),
    );
    // its numbers
    const nums = el("div", { cls: "grid" }, el("span", { cls: "h" }), el("span", { cls: "h", textContent: "Mk I" }), el("span", { cls: "h", textContent: "Mk II" }));
    for (const [k, cn] of Object.entries(CARD_NUMS[id] ?? {})) {
      nums.append(el("span", { cls: "lbl", textContent: cn.label }));
      for (const lv of [0, 1]) nums.append(numIn(() => CARD_NUMS[id]![k].v[lv], (v) => put(P("nums", k), Object.assign([...CARD_NUMS[id]![k].v], { [lv]: v })), () => changedAt(P("nums", k), CARD_NUMS[id]![k].v, lv), { min: 0 }));
    }
    // its aim: every number in it (range, tiles), at each Mk
    const aimKeys = [...new Set(d().aim.flatMap((a) => Object.keys(a).filter((k) => typeof (a as unknown as Json)[k] === "number")))];
    const aim = el("div", { cls: "grid" });
    if (aimKeys.length) {
      aim.append(el("span", { cls: "h", textContent: d().aim[0].type }), el("span", { cls: "h", textContent: "Mk I" }), el("span", { cls: "h", textContent: "Mk II" }));
      const names: Record<string, string> = { min: "range from", max: "range to", n: "tiles", rmin: "shot range from", rmax: "shot range to", mmin: "move from", mmax: "move to", dist: "distance" };
      for (const k of aimKeys) {
        aim.append(el("span", { cls: "lbl", textContent: names[k] ?? k }));
        for (const lv of [0, 1])
          aim.append(
            numIn(
              () => ((d().aim[lv] as unknown as Json)[k] as number) ?? 0,
              (v) => {
                const next = clone(d().aim);
                (next[lv] as unknown as Json)[k] = v;
                put(P("aim"), next);
              },
              () => ((d().aim[lv] as unknown as Json)[k] ?? 0) !== (((baseAt(P("aim")) as Json[])[lv] ?? {})[k] ?? 0),
              { min: 0 },
            ),
          );
      }
    } else aim.append(el("span", { cls: "lbl", textContent: d().aim[0].type === "dir" ? "a direction" : "no aim" }));
    // its words
    const words = el("div");
    const numsChanged = () => Object.keys(CARD_NUMS[id] ?? {}).some((k) => changed(P("nums", k), CARD_NUMS[id]![k].v)) || changed(P("aim"), d().aim);
    const stale = el("div", { cls: "stale", textContent: "numbers changed: check the text still matches" });
    checks.push(() => (stale.style.display = numsChanged() && !changed(P("rules"), d().rules) ? "block" : "none"));
    for (const lv of [0, 1]) {
      words.append(el("span", { cls: "lbl", textContent: lv ? "Mk II rules (Mk I text, then 'MK II: ...')" : "Mk I rules" }));
      words.append(textIn(() => d().rules[lv], (v) => put(P("rules"), Object.assign([...d().rules], { [lv]: v })), () => changedAt(P("rules"), d().rules, lv), true));
    }
    words.append(stale);
    const face = el("div", { cls: "grid" });
    for (const [field, label] of [["face", "Mk I"], ["face2", "Mk II"]] as const) {
      if (field === "face2" && !d().face2) continue;
      face.append(el("span", { cls: "h", textContent: label }));
      for (const k of [0, 1]) face.append(textIn(() => (pairOf(field)() as string[])[k], (v) => put(P(field), Object.assign([...(pairOf(field)() as string[])], { [k]: v.toUpperCase().slice(0, 10) })), () => changedAt(P(field), (pairOf(field)() as string[]) ?? [], k)));
    }
    const nameIn = textIn(() => d().name, (v) => put(P("name"), v.toUpperCase()), () => changed(P("name"), d().name));
    const isChanged = () => ["name", "ap", "aim", "rules", "face", "face2"].some((f) => changed(P(f), (d() as unknown as Json)[f])) || numsChanged();
    rows.push(
      row("cards", id, `${id} ${d().name} ${makerName(d().maker)} ${d().cat}`, [[idCell(d().name, `${id} · ${makerName(d().maker)} · ${d().cat}`), nameIn], [ap], [nums], [aim], [words], [face]], isChanged),
    );
  }
  return el(
    "section",
    {},
    el("p", { cls: "note", textContent: "Every card. Numbers: what the rules deal, push, repair or cost you. Aim: ranges and how many tiles. A bonus from a passive or frame (Rangefinder, Heavy Actuators...) adds on top. The rules text is what players read: it doesn't change by itself, so edit it to match." }),
    table(["Card", "Actions", "Numbers", "Aim", "Rules text", "Card face (10 letters a line)"], rows),
  );
}

const SLOT_TYPES = ["head", "chassis", "back", "arm", "legs", "generic"] as const;
const HARDPOINTS: Hardpoint[] = ["head", "chassis", "back", "armL", "armR", "legs", "generic"];

function modulesTab(): HTMLElement {
  const rows: HTMLTableRowElement[] = [];
  for (const id of Object.keys(MODULES)) {
    const d = () => MODULES[id];
    const P = (f: string) => ["modules", id, f];
    const cards = d().cards.map((c) => CARDS[c]?.name ?? c).join(", ") || "(passive)";
    const text = el("div");
    if (d().text)
      for (const lv of [0, 1]) {
        text.append(el("span", { cls: "lbl", textContent: lv ? "Mk II" : "Mk I" }));
        text.append(textIn(() => d().text![lv], (v) => put(P("text"), Object.assign([...d().text!], { [lv]: v })), () => changedAt(P("text"), d().text!, lv), true));
      }
    else text.append(el("span", { cls: "lbl", textContent: "its card's text is on the Cards tab" }));
    const isChanged = () => ["name", "slot", "tier", "energy", "text"].some((f) => changed(P(f), (d() as unknown as Json)[f]));
    rows.push(
      row(
        "modules",
        id,
        `${id} ${d().name} ${makerName(d().maker)} ${cards}`,
        [
          [idCell(d().name, `${id} · ${makerName(d().maker)}`), textIn(() => d().name, (v) => put(P("name"), v), () => changed(P("name"), d().name))],
          [cards],
          [pick(SLOT_TYPES.map((s) => ({ v: s, label: s.toUpperCase() })), () => d().slot, (v) => put(P("slot"), v), () => changed(P("slot"), d().slot))],
          [pick([1, 2, 3].map((t) => ({ v: t, label: `${t} ${TIER_NAMES[t]}` })), () => d().tier, (v) => put(P("tier"), v), () => changed(P("tier"), d().tier))],
          [numIn(() => d().energy, (v) => put(P("energy"), v), () => changed(P("energy"), d().energy), { min: 0 }), el("div", { cls: "lbl", textContent: "Mk II: +1" })],
          [text],
        ],
        isChanged,
      ),
    );
  }
  return el(
    "section",
    {},
    el("p", { cls: "note", textContent: "Every module. Tier sets its price (Prices tab), the standing it needs and how many copies of its card a deck can hold (tier 3: 2, else 3). Energy is at Mk I; Mk II takes 1 more." }),
    table(["Module", "Unlocks", "Slot", "Tier", "Energy", "Passive text"], rows),
  );
}

function framesTab(): HTMLElement {
  const rows: HTMLTableRowElement[] = [];
  for (const id of [...FRAME_ORDER, ...Object.keys(FRAMES).filter((f) => !FRAME_ORDER.includes(f))]) {
    const d = () => FRAMES[id];
    if (!d()) continue;
    const P = (f: string) => ["frames", id, f];
    // hardpoints: click one to take it off, or add one
    const slots = el("div", { cls: "slots" });
    const add = pick([{ v: "", label: "+ add" }, ...HARDPOINTS.map((h) => ({ v: h, label: h }))] as { v: string; label: string }[], () => "", (v) => v && put(P("hardpoints"), [...d().hardpoints, v]), () => false);
    const drawSlots = () => {
      slots.replaceChildren(
        ...d().hardpoints.map((h, i) => {
          const b = el("button", { cls: "x", textContent: h, title: "Take this hardpoint off" });
          b.addEventListener("click", () => put(P("hardpoints"), d().hardpoints.filter((_, j) => j !== i)));
          return b;
        }),
        add,
      );
      slots.classList.toggle("changed-v", changed(P("hardpoints"), d().hardpoints));
    };
    checks.push(drawSlots);
    const isChanged = () => ["name", "tier", "structure", "energy", "hardpoints", "price", "standing", "traitText"].some((f) => changed(P(f), (d() as unknown as Json)[f]));
    rows.push(
      row(
        "frames",
        id,
        `${id} ${d().name} ${makerName(d().maker)} ${d().traitName}`,
        [
          [idCell(d().name, `${id} · ${makerName(d().maker)} · ${d().size}`), textIn(() => d().name, (v) => put(P("name"), v), () => changed(P("name"), d().name))],
          [pick([0, 1, 2, 3].map((t) => ({ v: t, label: `${t} ${FRAME_TIER_NAMES[t]}` })), () => d().tier, (v) => put(P("tier"), v), () => changed(P("tier"), d().tier))],
          [numIn(() => d().structure, (v) => put(P("structure"), v), () => changed(P("structure"), d().structure), { min: 1 })],
          [numIn(() => d().energy, (v) => put(P("energy"), v), () => changed(P("energy"), d().energy), { min: 0 }), el("div", { cls: "lbl", textContent: d().unique ? "upgradable" : "Mk II: +1" })],
          [slots],
          [
            numIn(() => d().price, (v) => put(P("price"), v), () => changed(P("price"), d().price), { min: 0, step: 50 }),
            pick(STANDING_ORDER.map((s) => ({ v: s, label: s })), () => d().standing, (v) => put(P("standing"), v), () => changed(P("standing"), d().standing)),
          ],
          d().trait === "none" ? [el("span", { cls: "lbl", textContent: "none" })] : [el("span", { cls: "lbl", textContent: d().traitName }), textIn(() => d().traitText, (v) => put(P("traitText"), v), () => changed(P("traitText"), d().traitText), true)],
        ],
        isChanged,
      ),
    );
  }
  return el(
    "section",
    {},
    el("p", { cls: "note", textContent: "Every frame (the mech's body). A frame's price and standing follow its tier unless you set them. Energy is at Mk I. The passive's text is editable; what it does is in the rules code." }),
    table(["Frame", "Tier", "Structure", "Energy", "Hardpoints", "Price and standing", "Passive"], rows),
  );
}

function makersTab(): HTMLElement {
  const rows = Object.values(MAKER_MODULES).map((m) => {
    const P = (f: string) => ["makerModules", m.maker, f];
    const d = () => MAKER_MODULES[m.maker];
    return row("makerModules", m.maker, `${m.maker} ${m.name}`, [[idCell(m.name, makerName(m.maker))], [textIn(() => d().text, (v) => put(P("text"), v), () => changed(P("text"), d().text), true)]], () => changed(P("text"), d().text));
  });
  return el(
    "section",
    {},
    el("p", { cls: "note", textContent: "The module every frame of a maker has built in. Its text is editable here; what it does is in the rules code." }),
    table(["Maker module", "Text"], rows),
  );
}

function pricesTab(): HTMLElement {
  const block = (title: string, ...kids: Node[]) => el("section", { cls: "block" }, el("h2", { textContent: title }), ...kids);
  const live = () => merge(merge({}, committed), local) as Tuning;
  const grid = (items: [string, HTMLElement][]) => el("div", { cls: "grid grid2" }, ...items.flatMap(([l, i]) => [el("span", { cls: "lbl", textContent: l }), i]));
  const arrNum = (key: "moduleTier" | "frameTier", k: number, names: string[]) => {
    const now = () => (live().prices?.[key] as number[] | undefined) ?? (baseAt(["prices", key]) as number[]);
    return [names[k], numIn(() => now()[k], (v) => put(["prices", key], Object.assign([...now()], { [k]: v })), () => changed(["prices", key], now()), { min: 0, step: 50 })] as [string, HTMLElement];
  };
  const upNum = (key: "energyUp" | "hpUp", f: "first" | "more", label: string) => {
    const now = () => (live().prices?.[key] as { first: number; more: number } | undefined) ?? (baseAt(["prices", key]) as { first: number; more: number });
    return [label, numIn(() => now()[f], (v) => put(["prices", key], { ...now(), [f]: v }), () => changed(["prices", key], now()), { min: 0, step: 25 })] as [string, HTMLElement];
  };
  const standNow = () => (live().prices?.standing as Record<string, number> | undefined) ?? (baseAt(["prices", "standing"]) as Record<string, number>);
  const ruleNum = (k: "bump" | "recalRepair" | "maxRounds", label: string) =>
    [label, numIn(() => (live().rules?.[k] ?? baseAt(["rules", k])) as number, (v) => put(["rules", k], v), () => changed(["rules", k], live().rules?.[k] ?? baseAt(["rules", k])), { min: 0 })] as [string, HTMLElement];
  const slotNow = () => (live().prices?.slot ?? baseAt(["prices", "slot"])) as number;
  return el(
    "section",
    {},
    block("MODULE PRICES (BY TIER; MK II COSTS THE SAME AGAIN)", grid([1, 2, 3].map((k) => arrNum("moduleTier", k, ["", "Tier 1 CHEAP", "Tier 2 STANDARD", "Tier 3 SIGNATURE"])))),
    block("FRAME PRICES (BY TIER)", grid([1, 2, 3].map((k) => arrNum("frameTier", k, FRAME_TIER_NAMES)))),
    block(
      "REVENANT UPGRADES (CAREER)",
      grid([
        upNum("energyUp", "first", "First +1 energy"),
        upNum("energyUp", "more", "Each one after costs this much more"),
        upNum("hpUp", "first", "First +1 Structure"),
        upNum("hpUp", "more", "Each one after costs this much more"),
        ["Extra hardpoint (x1, x2, x3...)", numIn(slotNow, (v) => put(["prices", "slot"], v), () => changed(["prices", "slot"], slotNow()), { min: 0, step: 50 })],
      ]),
    ),
    block(
      "REPUTATION FOR EACH STANDING",
      grid(
        STANDING_ORDER.filter((s) => s !== "walkin").map((s) => [s, numIn(() => standNow()[s], (v) => put(["prices", "standing"], { ...standNow(), [s]: v }), () => changed(["prices", "standing"], standNow()), { min: 0, step: 25 })] as [string, HTMLElement]),
      ),
    ),
    block("MATCH RULES", grid([ruleNum("bump", "Crash (bump) damage"), ruleNum("recalRepair", "RECALIBRATE repairs"), ruleNum("maxRounds", "Rounds before a decision")])),
  );
}

// ------------------------------------------------------------------------------------------------ the page

const TABS: Record<string, () => HTMLElement> = { cards: cardsTab, modules: modulesTab, frames: framesTab, makers: makersTab, prices: pricesTab };
let tab = location.hash.slice(1) in TABS ? location.hash.slice(1) : "cards";
const main = document.getElementById("main")!;
const search = document.getElementById("search") as HTMLInputElement;
const onlyChanged = document.getElementById("onlyChanged") as HTMLInputElement;

function show(): void {
  checks = [];
  main.replaceChildren(TABS[tab]());
  for (const b of document.querySelectorAll<HTMLButtonElement>("button.tab")) b.classList.toggle("on", b.dataset.tab === tab);
  location.hash = tab;
  refresh();
  filter();
}

function filter(): void {
  const q = search.value.trim().toLowerCase();
  for (const tr of main.querySelectorAll<HTMLTableRowElement>("tbody tr"))
    tr.style.display = (!q || tr.dataset.search!.includes(q)) && (!onlyChanged.checked || tr.classList.contains("changed")) ? "" : "none";
}

function count(t: Tuning): number {
  let n = 0;
  const walk = (o: unknown, depth: number) => {
    if (!isObj(o)) return void n++;
    for (const v of Object.values(o)) depth >= 2 ? n++ : walk(v, depth + 1);
  };
  walk(t, 0);
  return n;
}

function status(): void {
  const n = count(local);
  const c = count(committed);
  document.getElementById("status")!.textContent =
    (n ? `${n} change${n === 1 ? "" : "s"} in this browser (saved; the game uses them next time it starts)` : "no changes in this browser") + (c ? ` · ${c} in tuning.json` : "");
}

for (const b of document.querySelectorAll<HTMLButtonElement>("button.tab"))
  b.addEventListener("click", () => {
    tab = b.dataset.tab!;
    show();
  });
search.addEventListener("input", filter);
onlyChanged.addEventListener("change", filter);
main.addEventListener("change", () => onlyChanged.checked || filter());

document.getElementById("resetAll")!.addEventListener("click", () => {
  if (!count(local)) return;
  if (!confirm("Put every value back to the game's own? Your edits in this browser are lost (export them first to keep them).")) return;
  local = {};
  saveLocalTuning(local);
  applyTuning(local);
  show();
});
document.getElementById("play")!.addEventListener("click", () => (location.href = "./"));

// ---- export and import
const io = document.getElementById("io")!;
const ioArea = document.getElementById("ioArea") as HTMLTextAreaElement;
const ioText = document.getElementById("ioText")!;
const ioApply = document.getElementById("ioApply")!;
const exported = () => JSON.stringify(prune(merge(clone(committed), local) as Json), null, 2) + "\n";
document.getElementById("export")!.addEventListener("click", () => {
  ioText.textContent = "Every change, tuning.json's and this browser's together. Put this in src/engine/tuning.json (or send it to Claude) and everyone plays with these values.";
  ioArea.value = exported();
  ioApply.style.display = "none";
  io.classList.add("on");
});
document.getElementById("import")!.addEventListener("click", () => {
  ioText.textContent = "Paste a set of values (an export, or a tuning.json), then USE THESE VALUES. It replaces this browser's edits.";
  ioArea.value = "";
  ioApply.style.display = "";
  io.classList.add("on");
  ioArea.focus();
});
document.getElementById("ioCopy")!.addEventListener("click", () => void navigator.clipboard?.writeText(ioArea.value));
document.getElementById("ioDownload")!.addEventListener("click", () => {
  const a = el("a", { href: URL.createObjectURL(new Blob([ioArea.value], { type: "application/json" })), download: "tuning.json" });
  a.click();
});
ioApply.addEventListener("click", () => {
  try {
    const t = JSON.parse(ioArea.value);
    if (!isObj(t)) throw new Error("not an object");
    local = t as Tuning;
    saveLocalTuning(local);
    applyTuning(local);
    io.classList.remove("on");
    show();
  } catch (e) {
    ioText.textContent = `That isn't a set of values: ${(e as Error).message}`;
  }
});
document.getElementById("ioClose")!.addEventListener("click", () => io.classList.remove("on"));

show();
