// Everything drawn over the game: health, skills, the wave, the titan's strength, combos and the table of them, callouts,
// the menu and the sliders.

import { BLOW_ART, FIRE_ART, STOMP_ART, THUNDER_ART, WATER_ART, icon } from "./art";
import { BOOK, ROWS, ROW_IDS, type Prime, type Row } from "./book";
import { ELEMENTS, type ElementId } from "./hero";
import type { Cast, Element, Held } from "./world";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The three skills of an element, in the order they are shown, and the keys for them. */
export const SLOTS = ["first", "held", "second"] as const;
export type Slot = (typeof SLOTS)[number];
const KEYS: Record<Slot, string> = { first: "Q", held: "Left mouse", second: "E / Right" };
const LONG: Record<Slot, string> = { held: "Left mouse, hold", first: "Q", second: "E or right mouse" };
const FACE: Record<ElementId, string[]> = { earth: STOMP_ART, fire: FIRE_ART, water: WATER_ART, lightning: THUNDER_ART, air: BLOW_ART };

/** Each skill's area and damage, as multiples of how it is meant to be, by the skill's id. */
export type Tuning = Record<string, { area: number; damage: number }>;
const KEEP = "earthbender-tuning", FOUND = "elementalist-combos";
/** What a skill does by way of conditions, in a few words. */
const role = (s: Held | Cast) => {
  const leaves = s.leaves && ROWS[s.leaves].name;
  return `<em class="${s.part}">${s.part === "detonate" ? "Detonate" : s.part === "prime" ? `Prime: ${leaves}` : `Both: ${leaves}`}</em>`;
};
/** A combo going off: its name over the place, and how many so far. */
interface Pop { el: HTMLElement; key: string; at: { x: number; y: number; z: number } | null; n: number; left: number; age: number }
const LIMITS = { area: [0.5, 3], damage: [0.25, 5] } as const;

export class Hud {
  readonly tuning: Tuning = {};
  private shades = {} as Record<Slot, HTMLElement>;
  private tiles = {} as Record<Slot, HTMLElement>;
  /** The combos seen so far, as "wet.fire". */
  readonly found = new Set<string>();
  reading = false;
  private pops: Pop[] = [];
  private news: { el: HTMLElement; left: number }[] = [];
  private fade = 0;
  private count = 0;

  constructor(private elements: Record<ElementId, Element>, go: () => void, pick: (id: ElementId) => void, read: () => void) {
    let kept: Partial<Tuning> = {};
    try { kept = JSON.parse(localStorage.getItem(KEEP) ?? "{}") as Partial<Tuning>; } catch { /* no storage here: start from the usual */ }
    try { for (const k of JSON.parse(localStorage.getItem(FOUND) ?? "[]") as string[]) if (this.cell(k)) this.found.add(k); } catch { /* none kept */ }
    for (const id of [...ELEMENTS.flatMap((e) => SLOTS.map((s) => elements[e][s].id)), "combo"]) {
      const own = (this.tuning[id] = { area: 1, damage: 1 });
      for (const k of ["area", "damage"] as const) {
        const v = Number(kept[id]?.[k]);
        if (v >= LIMITS[k][0] && v <= LIMITS[k][1]) own[k] = v;
      }
    }
    $("elements").innerHTML = ELEMENTS.map((e) => `<label class="element"><input type="radio" name="element" value="${e}" />${icon(FACE[e])}<span>${elements[e].name}</span></label>`).join("");
    $("elements").onchange = (e) => pick((e.target as HTMLInputElement).value as ElementId);
    $("tabs").innerHTML = ELEMENTS.map((e, i) => `<div class="tab" id="tab-${e}">${icon(FACE[e])}<b>${i + 1}</b><i></i><i></i></div>`).join("");
    $("open").onclick = $("shut").onclick = read;
    if (innerWidth < 820) this.fold(true);
    $("go").onclick = go;
    $("tuning").onclick = () => { this.fold(); $("tuning").blur(); };
  }

  /** Show an element's own skills, keys and sliders. */
  dress(id: ElementId): void {
    const e = this.elements[id];
    $("elements").querySelector<HTMLInputElement>(`[value="${id}"]`)!.checked = true;
    document.documentElement.style.setProperty("--mine", e.ink);
    $("skills").innerHTML = SLOTS.map((s) => `<div class="skill" id="skill-${s}">${icon(e[s].art)}${e[s].name}${role(e[s])}<small>${KEYS[s]}</small><i></i></div>`).join("");
    for (const o of ELEMENTS) $(`tab-${o}`).classList.toggle("on", o === id);
    this.now = id;
    for (const s of SLOTS) {
      this.shades[s] = (this.tiles[s] = $(`skill-${s}`)).querySelector("i")!;
      $(`key-${s}`).textContent = LONG[s];
      $(`does-${s}`).innerHTML = `${e[s].name} ${role(e[s])}`;
    }
    this.sliders(e);
  }

  private now: ElementId = "earth";

  fold(shut = !$("sliders").hidden): void {
    $("sliders").hidden = shut;
    $("tuning").setAttribute("aria-expanded", String(!shut));
  }

  private sliders(e: Element): void {
    const box = $("sliders");
    const row = (id: string, k: "area" | "damage", label: string) => `<label for="${id}-${k}">${label}<input type="range" id="${id}-${k}" min="${LIMITS[k][0]}" max="${LIMITS[k][1]}" step="0.05" value="${this.tuning[id][k]}" /><output for="${id}-${k}"></output></label>`;
    box.innerHTML = SLOTS.map((s) => `<fieldset><legend>${e[s].name}</legend>${row(e[s].id, "area", "AoE")}${row(e[s].id, "damage", "Damage")}</fieldset>`).join("") + `<fieldset><legend>All combos</legend>${row("combo", "area", "AoE")}${row("combo", "damage", "Damage")}</fieldset>` + '<button id="reset" type="button">Reset sliders</button>';
    const show = (input: HTMLInputElement) => (input.nextElementSibling!.textContent = `${Number(input.value).toFixed(2).replace(/0$/, "")}x`);
    const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(this.tuning)); } catch { /* not kept */ } };
    box.querySelectorAll("input").forEach((input) => {
      const [id, k] = input.id.split("-") as [string, "area" | "damage"];
      show(input);
      input.oninput = () => { this.tuning[id][k] = Number(input.value); show(input); keep(); };
      input.onpointerup = () => input.blur(); // or the next key would move the slider, not the hero
    });
    $("reset").onclick = () => {
      for (const id of [...SLOTS.map((s) => e[s].id), "combo"]) Object.assign(this.tuning[id], { area: 1, damage: 1 });
      box.querySelectorAll("input").forEach((input) => { input.value = "1"; show(input); });
      keep();
      $("reset").blur();
    };
  }

  playing(on: boolean): void {
    $("top").hidden = $("foot").hidden = !on;
    if (!on) $("boss").hidden = true;
    if (on) return;
    for (const p of [...this.pops, ...this.news]) p.el.remove();
    this.pops = [];
    this.news = [];
  }

  menu(title: string, say: string, button: string): void {
    $("title").textContent = title;
    $("say").textContent = say;
    $("go").textContent = button;
    $("menu").hidden = false;
    $("go").focus();
  }
  shut(): void {
    $("menu").hidden = true;
    (document.activeElement as HTMLElement | null)?.blur();
  }

  private cell(key: string) {
    const [row, by] = key.split(".") as [Row, ElementId];
    return BOOK[row]?.[by];
  }

  /** A combo has gone off somewhere. */
  combo(row: Row, by: ElementId, at: Pop["at"]): void {
    const key = `${row}.${by}`, cell = BOOK[row][by];
    if (!this.found.has(key)) {
      this.found.add(key);
      try { localStorage.setItem(FOUND, JSON.stringify([...this.found])); } catch { /* not kept */ }
      const el = document.createElement("div");
      el.className = `box${cell.bad ? " bad" : ""}`;
      el.innerHTML = `<b>${cell.name}</b><small>${this.elements[by].name} on ${ROWS[row].name}</small><p>${cell.say}</p>`;
      $("news").append(el);
      this.news.push({ el, left: 5 });
      if (this.news.length > 3) this.news.shift()!.el.remove();
    }
    const was = this.pops.find((p) => p.key === key);
    if (was) {
      was.n++;
      was.left = 1;
      return;
    }
    if (this.pops.length > 4) this.pops.shift()!.el.remove();
    const el = document.createElement("div");
    el.style.color = cell.bad ? "" : this.elements[by].ink;
    if (cell.bad) el.className = "bad";
    $("pops").append(el);
    this.pops.push({ el, key, at, n: 1, left: 1, age: 0 });
  }

  /** Open or close the table of combos. */
  book(open: boolean): void {
    this.reading = open;
    $("book").hidden = !open;
    if (!open) return ($("menu").hidden ? undefined : $("go").focus());
    $("seen").textContent = `${this.found.size} of ${ROW_IDS.length * ELEMENTS.length} found`;
    $("table").innerHTML = `<thead><tr><th scope="col">Primed with</th>${ELEMENTS.map((e) => `<th scope="col">${icon(FACE[e])}${this.elements[e].name}</th>`).join("")}</tr></thead><tbody>${ROW_IDS.map((r) =>
      `<tr><th scope="row">${icon(ROWS[r].art)}<span>${ROWS[r].name}<small>${ROWS[r].how}</small></span></th>${ELEMENTS.map((e) => { const c = BOOK[r][e]; return `<td class="${c.bad ? "bad" : ""}${this.found.has(`${r}.${e}`) ? " seen" : ""}"><b>${c.name}</b>${c.say}</td>`; }).join("")}</tr>`).join("")}</tbody>`;
    $("shut").focus();
  }

  /** A line across the middle, for a few seconds. */
  call(title: string, say = "", seconds = 2.6): void {
    const c = $("call");
    c.querySelector("b")!.textContent = title;
    c.querySelector("span")!.textContent = say;
    c.classList.add("on");
    this.fade = seconds;
  }
  /** How many one skill has just caught. */
  caught(text: string): void {
    $("count").textContent = text;
    this.count = 1.1;
  }
  flash(): void {
    $("flash").animate([{ opacity: 0.22 }, { opacity: 0 }], 130);
  }

  update(dt: number, s: { here: { x: number; y: number } | null; health: number; hurt: number; wait: Record<ElementId, { first: number; second: number }>; place(x: number, y: number, z: number): { x: number; y: number }; holding: boolean; wave: string; left: number; kills: number; titan: number | null; prime: Prime | null }): void {
    const scale = (id: string, k: number) => ($(id).style.transform = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(3)})`);
    scale("health", s.health);
    scale("left", s.left);
    $("health").style.background = s.health < 0.3 ? "var(--red)" : "";
    $("harm").style.opacity = String(Math.min(0.75, s.hurt));
    $("wave").textContent = s.wave;
    $("kills").textContent = `${s.kills.toLocaleString("en")} defeated`;
    for (const e of ELEMENTS) {
      const pips = $(`tab-${e}`).querySelectorAll("i");
      (["first", "second"] as const).forEach((k, i) => pips[i].classList.toggle("ready", s.wait[e][k] <= 0));
    }
    for (const k of ["first", "second"] as const) this.shades[k].style.transform = `scaleY(${(s.wait[this.now][k] / this.elements[this.now][k].wait).toFixed(3)})`;
    this.pops = this.pops.filter((p, i) => {
      p.age += dt;
      if ((p.left -= dt) <= 0) return p.el.remove(), false;
      p.el.textContent = this.cell(p.key).name + (p.n > 1 ? ` x${p.n}` : "");
      const at = p.at ? s.place(p.at.x, p.at.y, p.at.z) : { x: innerWidth / 2, y: innerHeight * 0.4 }, clear = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, v)));
      // Kept on the screen and off each other.
      let y = at.y - 30 - 16 * Math.min(1, p.age * 4);
      const over = innerHeight * 0.31; // the line that says how many were caught
      if (this.count > 0 && Math.abs(at.x - innerWidth / 2) < 330 && y > over - 34 && y < over + 48) y = over + 50;
      for (const o of this.pops.slice(0, i)) if (Math.abs(o.el.offsetTop - y) < 30) y = o.el.offsetTop + (y > o.el.offsetTop ? 32 : -32);
      p.el.style.left = `${clear(at.x, 110, innerWidth - 110)}px`;
      p.el.style.top = `${clear(y, 60, innerHeight - 260)}px`;
      p.el.style.opacity = String(Math.min(1, p.left * 4));
      p.el.style.scale = String(1 + Math.max(0, 0.12 - p.age) * 3 + Math.min(0.35, p.n * 0.008));
      return true;
    });
    this.news = this.news.filter((n) => (n.left -= dt) > 0 || (n.el.remove(), false));
    this.tiles.held.classList.toggle("on", s.holding);
    $("boss").hidden = s.titan === null;
    if (s.titan !== null) scale("titan", s.titan), ($("on").textContent = s.prime ? ROWS[s.prime].name : "");
    $("here").style.opacity = s.here ? "1" : "0";
    if (s.here) $("here").style.transform = `translate(${Math.round(s.here.x)}px, ${Math.round(s.here.y)}px)`;
    if (this.fade > 0 && (this.fade -= dt) <= 0) $("call").classList.remove("on");
    this.count = Math.max(0, this.count - dt);
    const c = $("count");
    c.style.opacity = String(Math.min(1, this.count * 3));
    c.style.transform = `scale(${1 + Math.max(0, this.count - 0.95) * 2.5})`;
  }
  fps(text: string): void {
    $("fps").textContent = text;
  }
}
