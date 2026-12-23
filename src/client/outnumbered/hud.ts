// What is drawn over a fight: the goal, the party, Fury, the hero's own health and skills, names of combos where they
// go off, and arrows to whatever matters and is out of sight.

import { icon as art } from "./art";
import type { Pin } from "./battle";
import { BOOK, ROWS, type Row } from "./book";
import { Danger } from "./danger";
import { GREATS } from "./foes/kinds";
import { boonOf, GAINS, relicOf } from "./build";
import { percent, whenText } from "./chains";
import { ULT, type Fighter } from "./fighter";
import { RANKS } from "./fury";
import type { Show } from "./game";
import { ELEMENT_NAMES, type ElementId, type HeroId } from "./heroes";
import { icon, iconOf, inkOf } from "./icons";
import type { Meta } from "./meta";
import { GOALS, TWISTS } from "./run";
import type { Session } from "./session";
import { whenIcon } from "./screens";
import { spellOf } from "./spells";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const HOT = ["#b9aecb", "#ffd98a", "#ffb03d", "#ff7a3c", "#ff4d6d"];
type At = { x: number; y: number; z: number };
interface Pop { el: HTMLElement; key: string; at: At | null; n: number; left: number; age: number; text: string; wide: number }
type Place = (x: number, y: number, z: number) => { x: number; y: number };

/** Sets a thing's text or style only when it changes, which is what costs. */
const was = new WeakMap<object, Record<string, string>>();
const put = (el: HTMLElement, key: "text" | "html" | string, v: string) => {
  const w = was.get(el) ?? {};
  if (w[key] === v) return;
  w[key] = v;
  was.set(el, w);
  if (key === "text") el.textContent = v;
  else if (key === "html") el.innerHTML = v;
  else if (key === "class") el.className = v;
  else el.style.setProperty(key, v);
};
const grow = (el: HTMLElement, k: number, axis = "X") => put(el, "transform", `scale${axis}(${Math.max(0, Math.min(1, k)).toFixed(3)})`);

export class Hud implements Show {
  faces = {} as Record<HeroId, string>;
  /** Whether the first player has a gamepad in hand, so that hints name its buttons. */
  pad = false;
  private pops: Pop[] = [];
  private words: Pop[] = [];
  private news: { el: HTMLElement; left: number }[] = [];
  private callLeft = 0;
  private callWide = 0;
  private packed = "";
  private countLeft = 0;
  private toastLeft = 0;
  private harm = 0;
  private dressed = "";
  private rank = 0;
  private paid = 0;
  private pins: HTMLElement[] = [];

  constructor(private session: Session, private meta: Meta, private sound: (name: string, x?: number, z?: number, loud?: number) => void) {}

  show(on: boolean): void {
    $("hud").hidden = !on;
    if (on) return;
    for (const p of [...this.pops, ...this.words, ...this.news]) p.el.remove();
    this.pops = [];
    this.words = [];
    this.news = [];
    this.countLeft = this.callLeft = 0;
    $("call").classList.remove("on");
    this.harm = 0;
    this.dressed = "";
  }

  // ---- as it happens ----

  combo(row: Row, by: ElementId, at: At | null, owner: number, link: boolean): void {
    if (!this.session.mine.has(owner)) return;
    const key = `${row}.${by}`, cell = BOOK[row][by], text = (link ? "Link! " : "") + cell.name;
    if (this.meta.saw(key)) {
      const el = document.createElement("div");
      el.className = "new cut";
      el.style.setProperty("--c", cell.bad ? "#ff9a86" : inkOf(by));
      el.innerHTML = `<b>${cell.name}</b><small>${ELEMENT_NAMES[by]} on ${ROWS[row].name}</small><div>${cell.say}</div>`;
      $("news").append(el);
      this.news.push({ el, left: 5.5 });
      this.sound("find");
      if (this.news.length > 3) this.news.shift()!.el.remove();
    }
    const { calm } = this.meta.s;
    if (calm > 1 && !link) return;
    const same = this.pops.find((p) => p.key === key);
    if (same) return (same.n++, (same.left = 0.95), (same.text = same.text.startsWith("Link") ? same.text : text), undefined);
    if (this.pops.length > (calm ? 2 : 4)) this.pops.shift()!.el.remove();
    this.pops.push(this.pop($("pops"), key, text, at, cell.bad ? "" : inkOf(by), cell.bad ? "bad" : "", 1));
    this.sound("combo", at?.x, at?.z, link ? 1.4 : 1);
  }
  private pop(to: HTMLElement, key: string, text: string, at: At | null, ink: string, cls: string, left: number): Pop {
    const el = document.createElement("div");
    el.style.color = ink;
    el.className = cls;
    to.append(el);
    return { el, key, at, n: 1, left, age: 0, text, wide: 0 };
  }
  caught(n: number, how: string): void {
    if (n < 8 || this.callLeft > 0) return; // one thing at a time in the middle of the picture
    $("count").textContent = `${n} ${how}`;
    $("count").style.fontSize = `${Math.min(this.meta.s.calm ? 64 : 110, 34 + n * 0.8)}px`;
    this.countLeft = 1.2;
  }
  word(text: string, at: At | null, ink: string): void {
    const same = this.words.find((w) => w.text === text);
    if (same) return void Object.assign(same, { n: same.n + 1, at, left: 1.1 });
    if (this.words.length > 3) this.words.shift()!.el.remove();
    this.words.push(this.pop($("words"), text, text, at, ink, "", 1.1));
  }
  shot(text: string): void { this.call(text, "", 2.6); }
  flash(): void { $("flash").animate([{ opacity: 0.2 }, { opacity: 0 }], 130); }
  hurt(slot: number, n: number, big: boolean): void { if (this.session.mine.has(slot)) this.harm = Math.min(1, this.harm + n * 0.012 + (big ? 0.35 : 0.04)); }
  fell(slot: number): void { const f = this.session.g.fighters[slot]; if (f && !this.session.mine.has(slot)) this.toast(`${f.hero.label} is down. Stand by them to help them up`); }
  rose(slot: number): void { const f = this.session.g.fighters[slot]; if (f) this.word("Up again", { x: f.hero.p.x, y: 3.4, z: f.hero.p.z }, "#7dffa0"); }
  gold(slot: number, n: number): void { const f = this.session.g.fighters[slot]; if (f && this.session.mine.has(slot)) this.word(`+${n} gold`, { x: f.hero.p.x, y: 4.2, z: f.hero.p.z }, "#ffc54d"); }

  call(title: string, say = "", seconds = 2.6): void {
    const c = $("call");
    c.querySelector("b")!.textContent = title;
    c.querySelector("span")!.textContent = say;
    c.classList.add("on");
    this.callLeft = seconds;
    this.callWide = title.length * Math.min(92, Math.max(44, innerWidth * 0.07)) * 0.46;
  }
  toast(text: string): void { $("toast").textContent = text; $("toast").classList.add("on"); this.toastLeft = 3.4; }

  // ---- every frame ----

  /** Asked to have a place cast by itself, or not. */
  flip: (place: number) => void = () => {};
  /** The spells and picture of whoever the player has in hand. */
  private dress(f: Fighter): void {
    const { hero } = f, { spells } = hero.build, key = `${hero.id}.${spells}.${hero.build.strikes}.${this.pad}`, on = this.pad ? ["RT", "X", "LT", "A"] : ["Left", "Right", "R", "Space"], cross = ["&larr;", "&uarr;", "&rarr;"];
    if (key === this.dressed) return;
    this.dressed = key;
    document.documentElement.style.setProperty("--mine", inkOf(hero.element));
    $<HTMLImageElement>("face").src = this.faces[hero.id] ?? "";
    const tile = (i: number, pic: string, name: string, ink: string, cls = "") => `<button type="button" tabindex="-1" class="skill ${cls}" id="s-${i}" style="--c:${ink}" title="${name}. Click to have it cast itself, or not" ${name ? `data-place="${i}"` : "disabled"}>${pic}<i></i><span class="sh"></span>${name ? `<u>${this.pad ? cross[i] : i + 1}</u>` : ""}<small class="sh">${on[i]}</small></button>`;
    $("skills").innerHTML = spells.map((id, i) => { const s = spellOf(id)!; return tile(i, `<img src="${iconOf(s.id)}" alt="">`, s.name, inkOf(i ? s.of : hero.build.strikes[0]), i ? "" : "main"); }).join("") + tile(ULT, art(f.ult.art), f.ult.name, inkOf(hero.element), "ult")
      + `<div class="skill" id="s-roll" style="--c:${inkOf(hero.element)}"><img src="${icon("roll", "#c9cde0")}" alt=""><i></i><span class="sh"></span><small class="sh">${on[3]}</small></div>`;
  }

  update(dt: number, place: Place): void {
    const { session, sound } = this, { g } = session, { battle, world } = g, here = session.here, f = here[0], { boss } = world;
    // Lines across the middle fade by themselves, menus or not.
    if (this.callLeft > 0 && (this.callLeft -= dt) <= 0) $("call").classList.remove("on");
    if (this.toastLeft > 0 && (this.toastLeft -= dt) <= 0) $("toast").classList.remove("on");
    this.harm = Math.max(0, this.harm - dt * 1.6);
    const low = f && f.hero.alive && f.hero.hp < f.hero.most * 0.3 ? 0.28 + 0.12 * Math.sin(g.stage.motion.clock * 6) : 0;
    put($("harm"), "opacity", $("hud").hidden ? "0" : Math.min(0.85, Math.max(low, this.harm)).toFixed(2));
    put($("count"), "opacity", $("hud").hidden ? "0" : Math.max(0, Math.min(1, this.countLeft * 2.5)).toFixed(2));
    this.countLeft -= dt;
    if ($("hud").hidden || !battle.plan) return;

    const { plan } = battle, onBoss = (plan.goal === "boss" || !!plan.beast) && boss.there, told = battle.told;
    put($("goal"), "class", onBoss ? "sh boss" : "sh");
    put($("goal-name"), "text", onBoss ? boss.name : GOALS[plan.goal].name);
    put($("foe"), "text", onBoss && boss.prime ? ROWS[boss.prime].name : "");
    put($("goal-say"), "text", onBoss ? (plan.beast ? told.text : "") : battle.phase === "won" ? "Done" : told.text + (plan.twist ? `. ${TWISTS[plan.twist].name}` : ""));
    grow($("goal-bar"), onBoss ? boss.hp / boss.most : battle.phase === "won" ? 1 : told.k);

    // The great ones, with what there is to know about each.
    const greats = battle.phase === "on" ? battle.greats.slice(0, 4) : [], box = $("greats"), names = greats.map((o) => o.id).join();
    if (box.dataset.key !== names) { box.dataset.key = names; box.innerHTML = greats.map((o) => `<div><b>${o.kind.name}</b><div class="bar"><i></i></div>${greats.findIndex((x) => x.great === o.great) === greats.indexOf(o) ? `<small>${GREATS.find((x) => x.id === o.type)!.say}</small>` : ""}</div>`).join(""); }
    greats.forEach((o, i) => { const el = box.children[i] as HTMLElement; grow(el.querySelector("i")!, o.knelt > 0 ? 1 - o.knelt / 8 : o.hp / o.most); put(el, "class", o.knelt > 0 ? "knelt" : ""); });

    const others = g.fighters.filter((o): o is Fighter => !!o && o !== f), allies = $("allies"), key = others.map((o) => o.hero.id + o.hero.label).join();
    if (allies.dataset.key !== key) { allies.dataset.key = key; allies.innerHTML = others.map((o) => `<div class="ally" style="--c:${inkOf(o.hero.who.element)}"><img src="${this.faces[o.hero.id] ?? ""}" alt=""><div><span>${esc(o.hero.label)}${session.mine.has(o.hero.slot) ? "<s></s>" : ""}<u></u></span><div class="bar"><i></i></div></div></div>`).join(""); allies.style.cssText = "display:grid;gap:8px"; }
    others.forEach((o, i) => { const el = allies.children[i] as HTMLElement; put(el, "class", o.hero.alive ? "ally" : "ally down"); grow(el.querySelector(".bar i")!, o.hero.alive ? o.hero.hp / o.hero.most : o.hero.help); put(el.querySelector("u")!, "class", o.charge >= 1 ? "on" : ""); const own = el.querySelectorAll("s"); own.forEach((d) => put(d as HTMLElement, "class", o.wait[1] <= 0 ? "on" : "")); });
    this.news = this.news.filter((n) => (n.left -= dt) > 0 || (n.el.remove(), false));
    if (!f) return;

    const { hero } = f;
    this.dress(f);
    this.paid += (f.gold - this.paid) * Math.min(1, dt * 8);
    put($("purse"), "html", `<img src="${icon("coin", "#ffc54d")}" alt="Gold">${Math.round(Math.abs(this.paid - f.gold) < 1 ? f.gold : this.paid)}${g.lives > 0 ? `<i title="Second chances">${`<img src="${icon("chance", "#ff7a9c")}" alt="Second chance">`.repeat(g.lives)}</i>` : ""}`);
    const [hp, shield, says] = [...$("life").children] as HTMLElement[];
    grow(hp, hero.hp / hero.most);
    put(hp, "background", hero.hp < hero.most * 0.3 ? "var(--red)" : "var(--jade)");
    grow(shield, hero.shield / hero.most);
    put(says, "text", `${Math.max(0, Math.round(hero.hp))}${hero.shield >= 1 ? ` + ${Math.round(hero.shield)}` : ""}`);
    for (let i = 0; i < 3; i++) {
      const el = $(`s-${i}`), slot = f.in(i), auto = f.auto[i] && (i === ULT || !!slot);
      if (el.classList.contains("auto") !== auto) { el.classList.toggle("auto", auto); const u = el.querySelector("u"); if (u) u.textContent = auto ? "Auto" : this.pad ? "\u2190\u2191\u2192"[i] : String(i + 1); }
      if (i === ULT || !slot) continue;
      if (slot.kind === "held") { el.classList.toggle("ready", true); el.classList.toggle("going", f.runs[i]); continue; }
      const w = f.wait[i], ready = w <= 0, k = (w * hero.build.haste(slot.id)) / f.skill(slot.of, slot.kind as "third").wait;
      if (el.classList.contains("ready") !== ready) { el.classList.toggle("ready", ready); if (ready && !auto) sound("ready", undefined, undefined, 0.6); }
      grow(el.querySelector("i")!, k, "Y");
      put(el.querySelector("span")!, "text", w > 0.95 ? String(Math.ceil(w)) : "");
    }
    const ult = $(`s-${ULT}`), full = f.charge >= 1;
    if (ult.classList.contains("ready") !== full) { ult.classList.toggle("ready", full); if (full) this.word(`Ultimate ready: ${this.pad ? "LT" : "R"}`, { x: hero.p.x, y: 4, z: hero.p.z }, "#fff"), sound("fury"); }
    grow(ult.querySelector("i")!, 1 - f.charge, "Y");
    put(ult.querySelector("span")!, "text", full ? "" : `${Math.floor(f.charge * 100)}`);
    $("s-roll").classList.toggle("ready", hero.breath > 0);
    put($("s-roll").querySelector("span")!, "text", hero.most_rolls > 1 ? String(hero.breath) : "");
    grow($("s-roll").querySelector("i")!, hero.breath > 0 ? 0 : 1, "Y");

    const { fury } = f, el = $("fury"), next = RANKS[fury.rank + 1]?.from ?? 100, from = RANKS[fury.rank].from;
    put(el, "opacity", fury.value > 3 || fury.streak > 9 ? "1" : "0");
    put(el, "--c", HOT[fury.rank]);
    put(el.children[0] as HTMLElement, "text", RANKS[fury.rank].name || "Fury");
    put(el.children[1] as HTMLElement, "text", fury.streak > 9 ? `${fury.streak.toLocaleString("en")} in a row` : "");
    grow(el.querySelector("i")!, (fury.value - from) / (next - from));
    if (fury.rank > this.rank) { (el.children[0] as HTMLElement).animate([{ transform: "scale(1.7)" }, { transform: "scale(1)" }], { duration: 260, easing: "steps(5)" }); sound("fury", undefined, undefined, 0.6 + fury.rank * 0.15); }
    this.rank = fury.rank;
    session.climbed(f);
    const pack = `${hero.id}.${hero.build.held.length}.${hero.build.relics.length}`;
    if (pack !== this.packed) (this.packed = pack), ($("kit").innerHTML = kit(f, 26));

    this.chain(dt, f);

    const down = $("down"), fallen = !hero.alive && battle.phase === "on";
    down.hidden = !fallen;
    if (fallen) { put(down.children[0] as HTMLElement, "text", others.some((o) => o.hero.alive) ? "Down. A friend can stand by you to help you up" : ""); (down.children[1] as HTMLElement).hidden = !others.some((o) => o.hero.alive); grow(down.querySelector("i")!, hero.help); }

    this.float(dt, place);
    this.name(place);
    this.teach(dt, f);
    this.point(battle.phase === "on" ? battle.pins : [], place);
  }

  private linked = "";
  private shown = 0;
  /** What sets off what, each lit up as it goes, and how many have gone off without a pause. */
  private chain(dt: number, f: Fighter): void {
    const { hero, triggers } = f, { chains } = hero.build, box = $("chains"), key = `${hero.id}.${chains.map((c) => c.chain.id + Math.round(c.odds * 1000)).join()}`;
    if (key !== this.linked) {
      this.linked = key;
      box.innerHTML = chains.map((c) => `<div title="${esc(`${whenText(c.chain.when)}: ${percent(c.odds)} to cast ${c.chain.what.name}`)}" style="--c:${inkOf(spellOf(c.chain.what.id)!.of)}"><img src="${whenIcon(c.chain.when)}" alt=""><u></u><img src="${iconOf(c.chain.what.id)}" alt="${esc(c.chain.what.name)}"><span class="sh">${percent(c.odds)}</span></div>`).join("");
      box.className = chains.length > 8 ? "sh two" : "sh";
    }
    chains.forEach((c, i) => put(box.children[i] as HTMLElement, "class", triggers.now - (triggers.lit.get(c.chain.id) ?? -9) < 0.22 ? "lit" : ""));
    if (triggers.run > this.shown) this.shown = triggers.run; else if (!triggers.run) this.shown = Math.max(0, this.shown - dt * 60);
    const n = $("run");
    put(n, "opacity", triggers.run > 4 ? "1" : "0");
    if (triggers.run > 4) put(n, "text", `Chain ${triggers.run}`), put(n, "--k", (1 + Math.min(0.9, triggers.run / 60)).toFixed(2));
  }
  /** Names over the places where things happen, kept on the screen and off each other. */
  private float(dt: number, place: Place): void {
    // Room for the large lines across the middle.
    const w = innerWidth, h = innerHeight, high = h * 0.19, mid = h * 0.34, call = this.callLeft > 0 ? this.callWide : 0;
    const lead = this.session.here[0]?.hero, me = lead && this.meta.s.calm ? place(lead.p.x, 1.4, lead.p.z) : null;
    const taken: { x: number; y: number }[] = [], keep = (p: Pop) => {
      p.age += dt;
      if ((p.left -= dt) <= 0) return p.el.remove(), false;
      put(p.el, "text", p.text + (p.n > 1 ? ` x${p.n}` : ""));
      p.wide = (p.text.length + (p.n > 1 ? 4 : 0)) * 13; // measuring it would lay the whole page out
      const at = p.at ? place(p.at.x, p.at.y, p.at.z) : { x: innerWidth / 2, y: innerHeight * 0.42 }, x = Math.max(p.wide / 2 + 8, Math.min(innerWidth - p.wide / 2 - 8, at.x));
      let y = Math.max(96, Math.min(innerHeight - 190, at.y - 30 - 18 * Math.min(1, p.age * 4)));
      if (call && y > high - 34 && y < high + 112 && Math.abs(x - w / 2) < call / 2 + 100) y = high + 112;
      if (this.countLeft > 0 && y > mid - 34 && y < mid + 74 && Math.abs(x - w / 2) < 260) y = mid + 74;
      // Never over the hero they are playing.
      if (me && Math.abs(x - me.x) < p.wide / 2 + 46 && y > me.y - 66 && y < me.y + 46) y = me.y - 84;
      for (const o of taken) if (Math.abs(o.y - y) < 30 && Math.abs(o.x - x) < 190) y = o.y + 32;
      taken.push({ x, y });
      put(p.el, "transform", `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,0)`);
      put(p.el, "opacity", Math.min(1, p.left * 3).toFixed(2));
      return true;
    };
    this.words = this.words.filter(keep);
    this.pops = this.pops.filter(keep);
  }
  /** Something over each hero, so that nobody loses themselves in all this. */
  private tags: HTMLElement[] = [];
  private name(place: Place): void {
    const { session } = this, all = session.g.fighters.filter((f): f is Fighter => !!f);
    while (this.tags.length < all.length) { const el = document.createElement("div"); $("tags").append(el); this.tags.push(el); }
    this.tags.forEach((el, i) => {
      const f = all[i];
      el.hidden = !f;
      if (!f) return;
      const { hero } = f, own = session.mine.has(hero.slot), at = place(hero.p.x, 2.75 * hero.big + hero.high, hero.p.z), lone = own && session.locals.length < 2;
      // About to be hit: say so over their head, where they are looking.
      const soon = own && hero.alive && !hero.roll && session.g.danger.list.some((z) => z.time - z.t < 0.75 && z.harm > 0 && Danger.inside(z, hero.p.x, hero.p.z));
      put(el, "text", !hero.alive ? "Down" : hero.bound ? "Chained" : lone ? "" : hero.label);
      put(el, "class", `${own ? "own" : ""} ${soon ? "soon" : ""}`);
      put(el, "--c", inkOf(hero.who.element));
      put(el, "transform", `translate(${Math.round(at.x)}px,${Math.round(at.y)}px) translate(-50%,-100%)`);
    });
  }

  /** A line or two for whoever is new, each until they have done it. */
  private hint = -1;
  private hinted = 0;
  private teach(dt: number, f: Fighter): void {
    const { meta: { s }, session, pad } = this, el = $("hint"), { hero } = f, { battle } = session.g;
    const { chains, strikes } = hero.build;
    // The number each is remembered by comes first; those of lines that are no more are not used again.
    const LINES: { bit: number; say: string; when: () => boolean; done: () => boolean }[] = [
      { bit: 0, say: pad ? "Hold RT to attack. The right stick aims" : "Hold the left mouse button to attack", when: () => battle.t > 2, done: () => hero.spraying },
      { bit: 2, say: `Red on the ground is about to land. ${pad ? "A" : "Space"} rolls you out of it`, when: () => battle.t > 9, done: () => hero.rolled > 0 },
      { bit: 3, say: `${pad ? "LT" : "R"} is ready. Use it on as many as you can`, when: () => f.charge >= 1, done: () => f.charge < 0.5 },
      { bit: 9, say: `${pad ? "X" : "The right mouse button"}: ${spellOf(hero.build.move)!.name}. Nothing can touch you on most ways of getting about`, when: () => battle.t > 16, done: () => f.wait[1] > 0 },
      { bit: 10, say: "Each picture on the right is a chain: what sets it off, and the spell it casts there", when: () => chains.length > 0 && battle.t > 4, done: () => this.hinted > 8 },
      { bit: 11, say: "What a chain casts can set off another. Look for two that feed each other", when: () => chains.length > 1 && battle.t > 6, done: () => this.hinted > 8 },
      { bit: 7, say: `Anything can use itself: ${pad ? "press its way on the cross" : "press 1 to 3, or click it"}`, when: () => battle.t > 30, done: () => f.auto.some(Boolean) },
      { bit: 5, say: "C opens the book of combos", when: () => !pad && strikes.length > 0 && battle.t > 25 && s.seen.length > 6, done: () => this.hinted > 6 },
      { bit: 8, say: "The great ones each have a trick to them. Watch what it does, and work on it together", when: () => session.g.horde.foes.some((o) => o.great && o.hp > 0), done: () => this.hinted > 8 },
    ];
    if (this.hint < 0 && battle.phase === "on") { this.hint = LINES.findIndex((l) => !(s.tips & (1 << l.bit)) && l.when()); this.hinted = 0; }
    const line = LINES[this.hint];
    if (line && ((this.hinted += dt) > 14 || battle.phase !== "on" || (this.hinted > 1.6 && line.done()))) { if (battle.phase === "on") (s.tips |= 1 << line.bit), this.meta.save(); this.hint = -1; }
    put(el, "text", line?.say ?? el.textContent ?? "");
    put(el, "opacity", this.hint >= 0 && session.locals[0].by < 0 ? "1" : "0");
  }
  /** Arrows at the edge of the screen to what is out of sight. */
  private point(pins: Pin[], place: Place): void {
    const box = $("pins"), off: { x: number; y: number; a: number; p: Pin }[] = [], w = innerWidth, h = innerHeight;
    for (const p of pins) {
      const at = place(p.x, 2, p.z);
      if (at.x > 30 && at.x < w - 30 && at.y > 60 && at.y < h - 40) continue;
      const dx = at.x - w / 2, dy = at.y - h / 2, k = Math.min((w / 2 - 46) / Math.max(1, Math.abs(dx)), (h / 2 - 110) / Math.max(1, Math.abs(dy)));
      off.push({ x: w / 2 + dx * k, y: h / 2 + dy * k, a: Math.atan2(dy, dx), p });
    }
    while (this.pins.length < Math.min(8, off.length)) { const el = document.createElement("div"); el.innerHTML = "<img alt=''><u></u>"; box.append(el); this.pins.push(el); }
    this.pins.forEach((el, i) => {
      const o = off[i];
      el.hidden = !o;
      if (!o) return;
      const [img, tip] = el.children as unknown as [HTMLImageElement, HTMLElement], src = icon(o.p.art === "sun" ? "stand" : o.p.art === "skull" ? "totems" : o.p.art, o.p.ink);
      if (img.src !== src) img.src = src;
      put(img, "transform", `translate(${Math.round(o.x - 17)}px,${Math.round(o.y - 17)}px)`);
      put(tip, "--c", o.p.ink);
      put(tip, "transform", `translate(${Math.round(o.x - 9 + Math.cos(o.a) * 27)}px,${Math.round(o.y - 9 + Math.sin(o.a) * 27)}px) rotate(${o.a.toFixed(2)}rad)`);
    });
  }
}

/** Little pictures of all a hero has picked up, each with how many: relics, boons, and what each spell has been given. */
export function kit(f: Fighter, most = 99): string {
  const { build } = f.hero, n = new Map<string, number>(), pic = (id: string, name: string, say: string, k: number) => `<span data-tip="${esc(`${name}: ${say}`)}"><img src="${iconOf(id)}" alt="${esc(name)}">${k > 1 || spellOf(id) ? `<b class="sh">${k}</b>` : ""}</span>`;
  for (const id of [...build.relics, ...build.held]) n.set(id, (n.get(id) ?? 0) + 1);
  const known = [...new Set([...build.spells, ...build.chains.map((c) => c.chain.what.id)])], spells = known.map((id) => spellOf(id)!).map((s) => { const got = (Object.keys(GAINS) as (keyof typeof GAINS)[]).map((g) => [GAINS[g].name, build.n(`${s.id}+${g}`)] as const).filter(([, k]) => k), all = got.reduce((sum, [, k]) => sum + k, 0); return all ? pic(s.id, s.name, got.map(([g, k]) => `${g.toLowerCase()} ${k}`).join(", "), all) : ""; });
  return spells.join("") + [...n].filter(([id]) => !boonOf(id)?.gain && (most > 50 || !boonOf(id)?.chain)).slice(0, most).map(([id, k]) => { const o = relicOf(id) ?? boonOf(id)!; return pic(id, o.name, o.say, k); }).join("");
}
