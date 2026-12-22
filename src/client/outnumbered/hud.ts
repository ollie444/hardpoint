// What is drawn over a fight: the goal, the party, Fury, the hero's own health and skills, names of combos where they
// go off, and arrows to whatever matters and is out of sight.

import { icon as art, THUNDER_ART } from "./art";
import type { Pin } from "./battle";
import { BOOK, ROWS, type Row } from "./book";
import { BOONS, RELICS } from "./build";
import type { Fighter } from "./fighter";
import { RANKS } from "./fury";
import type { Show } from "./game";
import { ELEMENT_NAMES, type ElementId, type HeroId } from "./heroes";
import { icon, iconOf, inkOf } from "./icons";
import type { Meta } from "./meta";
import { GOALS, TWISTS } from "./run";
import type { Session } from "./session";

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
  private pops: Pop[] = [];
  private words: Pop[] = [];
  private news: { el: HTMLElement; left: number }[] = [];
  private callLeft = 0;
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
    const same = this.pops.find((p) => p.key === key);
    if (same) return (same.n++, (same.left = 0.95), (same.text = same.text.startsWith("Link") ? same.text : text), undefined);
    if (this.pops.length > 5) this.pops.shift()!.el.remove();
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
    if (n < 8) return;
    $("count").textContent = `${n} ${how}`;
    $("count").style.fontSize = `${Math.min(110, 40 + n * 0.9)}px`;
    this.countLeft = 1.2;
  }
  word(text: string, at: At | null, ink: string): void {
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
  }
  toast(text: string): void { $("toast").textContent = text; $("toast").classList.add("on"); this.toastLeft = 3.4; }

  // ---- every frame ----

  /** The skills and picture of whoever the player has in hand. */
  private dress(f: Fighter): void {
    const { hero } = f, key = `${hero.id}.${hero.element}.${hero.attuned}`;
    if (key === this.dressed) return;
    this.dressed = key;
    document.documentElement.style.setProperty("--mine", inkOf(hero.element));
    $<HTMLImageElement>("face").src = this.faces[hero.id] ?? "";
    const e = f.now, tile = (id: string, pic: string, k: string, cls = "") => `<div class="skill ${cls}" id="s-${id}">${pic}<i></i><span class="sh"></span><small class="sh">${k}</small></div>`;
    $("skills").innerHTML = tile("held", art(e.held.art), "Mouse") + tile("first", art(e.first.art), "Q") + tile("second", art(e.second.art), "E") + tile("ult", art(f.ult.art ?? THUNDER_ART), "R", "ult") + tile("roll", `<img src="${icon("roll", "#c9cde0")}" alt="">`, "Space");
    $("tabs").innerHTML = hero.attuned.length < 2 ? "" : hero.attuned.map((a, i) => `<div class="tab" data-e="${a}" style="--c:${inkOf(a)}"><img src="${iconOf(a)}" alt="">${i + 1}<u></u><u></u></div>`).join("");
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

    const { plan } = battle, onBoss = plan.goal === "boss" && boss.there, told = battle.told;
    put($("goal"), "class", onBoss ? "sh boss" : "sh");
    put($("goal-name"), "text", onBoss ? boss.name : GOALS[plan.goal].name);
    put($("foe"), "text", onBoss && boss.prime ? ROWS[boss.prime].name : "");
    put($("goal-say"), "text", onBoss ? "" : battle.phase === "won" ? "Done" : told.text + (plan.twist ? `. ${TWISTS[plan.twist].name}` : ""));
    grow($("goal-bar"), onBoss ? boss.hp / boss.most : battle.phase === "won" ? 1 : told.k);

    const others = g.fighters.filter((o): o is Fighter => !!o && o !== f), allies = $("allies"), key = others.map((o) => o.hero.id + o.hero.label).join();
    if (allies.dataset.key !== key) { allies.dataset.key = key; allies.innerHTML = others.map((o) => `<div class="ally" style="--c:${inkOf(o.hero.who.element)}"><img src="${this.faces[o.hero.id] ?? ""}" alt=""><div><span>${esc(o.hero.label)}<u></u></span><div class="bar"><i></i></div></div></div>`).join(""); allies.style.cssText = "display:grid;gap:8px"; }
    others.forEach((o, i) => { const el = allies.children[i] as HTMLElement; put(el, "class", o.hero.alive ? "ally" : "ally down"); grow(el.querySelector(".bar i")!, o.hero.alive ? o.hero.hp / o.hero.most : o.hero.help); put(el.querySelector("u")!, "class", o.charge >= 1 ? "on" : ""); });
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
    const w = f.waits(hero.element), e = f.now, haste = 1 + hero.build.stat.haste;
    for (const s of ["first", "second"] as const) {
      const el = $(`s-${s}`), k = (w[s] * haste) / e[s].wait;
      if (el.classList.contains("ready") !== w[s] <= 0) { el.classList.toggle("ready", w[s] <= 0); if (w[s] <= 0) sound("ready", undefined, undefined, 0.6); }
      grow(el.querySelector("i")!, k, "Y");
      put(el.querySelector("span")!, "text", w[s] > 0.95 ? String(Math.ceil(w[s])) : "");
    }
    const ult = $("s-ult"), full = f.charge >= 1;
    if (ult.classList.contains("ready") !== full) { ult.classList.toggle("ready", full); if (full) this.word("Ultimate ready: R", { x: hero.p.x, y: 4, z: hero.p.z }, "#fff"), sound("fury"); }
    grow(ult.querySelector("i")!, 1 - f.charge, "Y");
    put(ult.querySelector("span")!, "text", full ? "" : `${Math.floor(f.charge * 100)}`);
    $("s-roll").classList.toggle("ready", hero.breath > 0);
    put($("s-roll").querySelector("span")!, "text", hero.most_rolls > 1 ? String(hero.breath) : "");
    grow($("s-roll").querySelector("i")!, hero.breath > 0 ? 0 : 1, "Y");
    for (const t of $("tabs").children as unknown as HTMLElement[]) { const a = t.dataset.e as ElementId, x = f.waits(a), [p, q] = t.querySelectorAll("u"); put(t, "class", a === hero.element ? "tab on" : "tab"); put(p as HTMLElement, "class", x.first <= 0 ? "on" : ""); put(q as HTMLElement, "class", x.second <= 0 ? "on" : ""); }

    const { fury } = f, el = $("fury"), next = RANKS[fury.rank + 1]?.from ?? 100, from = RANKS[fury.rank].from;
    put(el, "opacity", fury.value > 3 || fury.streak > 9 ? "1" : "0");
    put(el, "--c", HOT[fury.rank]);
    put(el.children[0] as HTMLElement, "text", RANKS[fury.rank].name || "Fury");
    put(el.children[1] as HTMLElement, "text", fury.streak > 9 ? `${fury.streak.toLocaleString("en")} in a row` : "");
    grow(el.querySelector("i")!, (fury.value - from) / (next - from));
    if (fury.rank > this.rank) { (el.children[0] as HTMLElement).animate([{ transform: "scale(1.7)" }, { transform: "scale(1)" }], { duration: 260, easing: "steps(5)" }); sound("fury", undefined, undefined, 0.6 + fury.rank * 0.15); }
    this.rank = fury.rank;
    session.climbed(f);
    put($("kit"), "html", kit(f, 26));

    const down = $("down"), fallen = !hero.alive && battle.phase === "on";
    down.hidden = !fallen;
    if (fallen) { put(down.children[0] as HTMLElement, "text", others.some((o) => o.hero.alive) ? "Down. A friend can stand by you to help you up" : ""); (down.children[1] as HTMLElement).hidden = !others.some((o) => o.hero.alive); grow(down.querySelector("i")!, hero.help); }

    this.float(dt, place);
    this.point(battle.phase === "on" ? battle.pins : [], place);
  }

  /** Names over the places where things happen, kept on the screen and off each other. */
  private float(dt: number, place: Place): void {
    const taken: { x: number; y: number }[] = [], keep = (p: Pop) => {
      p.age += dt;
      if ((p.left -= dt) <= 0) return p.el.remove(), false;
      put(p.el, "text", p.text + (p.n > 1 ? ` x${p.n}` : ""));
      p.wide ||= p.el.offsetWidth;
      const at = p.at ? place(p.at.x, p.at.y, p.at.z) : { x: innerWidth / 2, y: innerHeight * 0.42 }, x = Math.max(p.wide / 2 + 8, Math.min(innerWidth - p.wide / 2 - 8, at.x));
      let y = Math.max(96, Math.min(innerHeight - 190, at.y - 30 - 18 * Math.min(1, p.age * 4)));
      for (const o of taken) if (Math.abs(o.y - y) < 30 && Math.abs(o.x - x) < 190) y = o.y + 32;
      taken.push({ x, y });
      put(p.el, "transform", `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,0)`);
      put(p.el, "opacity", Math.min(1, p.left * 3).toFixed(2));
      return true;
    };
    this.words = this.words.filter(keep);
    this.pops = this.pops.filter(keep);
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

/** Little pictures of all a hero has picked up, each with how many. */
export function kit(f: Fighter, most = 99): string {
  const { build } = f.hero, n = new Map<string, number>();
  for (const id of [...build.relics, ...build.held]) n.set(id, (n.get(id) ?? 0) + 1);
  return [...n].slice(0, most).map(([id, k]) => { const o = RELICS.find((r) => r.id === id) ?? BOONS.find((b) => b.id === id)!; return `<span data-tip="${esc(`${o.name}: ${o.say}`)}"><img src="${iconOf(id)}" alt="${esc(o.name)}">${k > 1 ? `<b class="sh">${k}</b>` : ""}</span>`; }).join("");
}
