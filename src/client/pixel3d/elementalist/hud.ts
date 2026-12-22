// Everything drawn over the game: health, skills, the wave, the titan's strength, callouts, the menu and the sliders.

import { BLOW_ART, FIRE_ART, STOMP_ART, THUNDER_ART, WATER_ART, icon } from "./art";
import { ELEMENTS, type ElementId } from "./hero";
import type { Element } from "./world";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The three skills of an element, in the order they are shown, and the keys for them. */
export const SLOTS = ["first", "held", "second"] as const;
export type Slot = (typeof SLOTS)[number];
const KEYS: Record<Slot, string> = { first: "Space", held: "Hold left", second: "Right / F" };
const LONG: Record<Slot, string> = { held: "Left mouse, hold", first: "Space", second: "Right mouse or F" };
const FACE: Record<ElementId, string[]> = { earth: STOMP_ART, fire: FIRE_ART, water: WATER_ART, lightning: THUNDER_ART, air: BLOW_ART };

/** Each skill's area and damage, as multiples of how it is meant to be, by the skill's id. */
export type Tuning = Record<string, { area: number; damage: number }>;
const KEEP = "earthbender-tuning";
const LIMITS = { area: [0.5, 3], damage: [0.25, 5] } as const;

export class Hud {
  readonly tuning: Tuning = {};
  private shades = {} as Record<Slot, HTMLElement>;
  private tiles = {} as Record<Slot, HTMLElement>;
  private fade = 0;
  private count = 0;

  constructor(private elements: Record<ElementId, Element>, go: () => void, pick: (id: ElementId) => void) {
    let kept: Partial<Tuning> = {};
    try { kept = JSON.parse(localStorage.getItem(KEEP) ?? "{}") as Partial<Tuning>; } catch { /* no storage here: start from the usual */ }
    for (const e of ELEMENTS) for (const slot of SLOTS) {
      const { id } = elements[e][slot], own = (this.tuning[id] = { area: 1, damage: 1 });
      for (const k of ["area", "damage"] as const) {
        const v = Number(kept[id]?.[k]);
        if (v >= LIMITS[k][0] && v <= LIMITS[k][1]) own[k] = v;
      }
    }
    $("elements").innerHTML = ELEMENTS.map((e) => `<label class="element"><input type="radio" name="element" value="${e}" />${icon(FACE[e])}<span>${elements[e].name}</span></label>`).join("");
    $("elements").onchange = (e) => pick((e.target as HTMLInputElement).value as ElementId);
    if (innerWidth < 820) this.fold(true);
    $("go").onclick = go;
    $("tuning").onclick = () => { this.fold(); $("tuning").blur(); };
  }

  /** Show an element's own skills, keys and sliders. */
  dress(id: ElementId): void {
    const e = this.elements[id];
    $("elements").querySelector<HTMLInputElement>(`[value="${id}"]`)!.checked = true;
    document.documentElement.style.setProperty("--mine", e.ink);
    $("skills").innerHTML = SLOTS.map((s) => `<div class="skill" id="skill-${s}">${icon(e[s].art)}${e[s].name}<small>${KEYS[s]}</small><i></i></div>`).join("");
    for (const s of SLOTS) {
      this.shades[s] = (this.tiles[s] = $(`skill-${s}`)).querySelector("i")!;
      $(`key-${s}`).textContent = LONG[s];
      $(`does-${s}`).textContent = e[s].name;
    }
    this.sliders(e);
  }

  fold(shut = !$("sliders").hidden): void {
    $("sliders").hidden = shut;
    $("tuning").setAttribute("aria-expanded", String(!shut));
  }

  private sliders(e: Element): void {
    const box = $("sliders");
    const row = (id: string, k: "area" | "damage", label: string) => `<label for="${id}-${k}">${label}<input type="range" id="${id}-${k}" min="${LIMITS[k][0]}" max="${LIMITS[k][1]}" step="0.05" value="${this.tuning[id][k]}" /><output for="${id}-${k}"></output></label>`;
    box.innerHTML = SLOTS.map((s) => `<fieldset><legend>${e[s].name}</legend>${row(e[s].id, "area", "AoE")}${row(e[s].id, "damage", "Damage")}</fieldset>`).join("") + '<button id="reset" type="button">Reset sliders</button>';
    const show = (input: HTMLInputElement) => (input.nextElementSibling!.textContent = `${Number(input.value).toFixed(2).replace(/0$/, "")}x`);
    const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(this.tuning)); } catch { /* not kept */ } };
    box.querySelectorAll("input").forEach((input) => {
      const [id, k] = input.id.split("-") as [string, "area" | "damage"];
      show(input);
      input.oninput = () => { this.tuning[id][k] = Number(input.value); show(input); keep(); };
      input.onpointerup = () => input.blur(); // or the next key would move the slider, not the hero
    });
    $("reset").onclick = () => {
      for (const s of SLOTS) Object.assign(this.tuning[e[s].id], { area: 1, damage: 1 });
      box.querySelectorAll("input").forEach((input) => { input.value = "1"; show(input); });
      keep();
      $("reset").blur();
    };
  }

  playing(on: boolean): void {
    $("top").hidden = $("foot").hidden = !on;
    if (!on) $("boss").hidden = true;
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

  update(dt: number, s: { here: { x: number; y: number } | null; health: number; hurt: number; wait: { first: number; second: number }; holding: boolean; wave: string; left: number; kills: number; titan: number | null }): void {
    const scale = (id: string, k: number) => ($(id).style.transform = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(3)})`);
    scale("health", s.health);
    scale("left", s.left);
    $("health").style.background = s.health < 0.3 ? "var(--red)" : "";
    $("harm").style.opacity = String(Math.min(0.75, s.hurt));
    $("wave").textContent = s.wave;
    $("kills").textContent = `${s.kills.toLocaleString("en")} defeated`;
    this.shades.first.style.transform = `scaleY(${s.wait.first.toFixed(3)})`;
    this.shades.second.style.transform = `scaleY(${s.wait.second.toFixed(3)})`;
    this.tiles.held.classList.toggle("on", s.holding);
    $("boss").hidden = s.titan === null;
    if (s.titan !== null) scale("titan", s.titan);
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
