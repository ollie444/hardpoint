// Everything drawn over the game: health, skills, the wave, the titan's strength, callouts, the menu and the sliders.

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export const SKILLS = ["stomp", "spray", "wave"] as const;
export type Skill = (typeof SKILLS)[number];
const NAME: Record<Skill, string> = { stomp: "Stomp", spray: "Pellet Spray", wave: "Mud Wave" };
const KEY: Record<Skill, string> = { stomp: "Space", spray: "Hold left", wave: "Right / F" };
const INK: Record<string, string> = { g: "#6aac3b", d: "#8a5636", k: "#5a3626", s: "#b3b0b9", w: "#f6ecd2", m: "#6b4630", l: "#a97b52", c: "#e2c08d" };
const ART: Record<Skill, string[]> = {
  stomp: ["............", "...w....w...", "..w..ww..w..", ".....ww.....", "...gggggg...", "...dddddd...", "...dkddkd...", "...ddkddd...", "gg.dddkdd.gg", "dd.dkdddd.dd", "dk.ddddkd.kd", "dddddddddddd"],
  spray: ["............", ".........ss.", ".....ss..sss", "w.w.ssss..s.", "....ssss....", ".w...ss.....", "w.w......ss.", ".....s..ssss", "ww..sss.ssss", ".w..sss..ss.", "w....s......", "............"],
  wave: ["............", "....cccc....", "..ccllllc...", ".clllllllc..", ".cllm..mllc.", "cllm....mlc.", "cllm.....c..", "cllm........", "clllm.....c.", "clllmm..cclc", "lllllmmmllll", "mmmmmmmmmmmm"],
};
const icon = (rows: string[]) => `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${rows.flatMap((r, y) => [...r].map((c, x) => (INK[c] ? `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${INK[c]}"/>` : ""))).join("")}</svg>`;

/** Each skill's area and damage, as multiples of how it is meant to be. */
export type Tuning = Record<Skill, { area: number; damage: number }>;
const fresh = (): Tuning => ({ stomp: { area: 1, damage: 1 }, spray: { area: 1, damage: 1 }, wave: { area: 1, damage: 1 } });
const KEEP = "earthbender-tuning";
const LIMITS = { area: [0.5, 3], damage: [0.25, 5] } as const;

export class Hud {
  readonly tuning = fresh();
  private shades = {} as Record<Skill, HTMLElement>;
  private tiles = {} as Record<Skill, HTMLElement>;
  private fade = 0;
  private count = 0;

  constructor(go: () => void) {
    $("skills").innerHTML = SKILLS.map((s) => `<div class="skill" id="skill-${s}">${icon(ART[s])}${NAME[s]}<small>${KEY[s]}</small><i></i></div>`).join("");
    for (const s of SKILLS) this.shades[s] = (this.tiles[s] = $(`skill-${s}`)).querySelector("i")!;
    try {
      const kept = JSON.parse(localStorage.getItem(KEEP) ?? "{}") as Partial<Tuning>;
      for (const s of SKILLS) for (const k of ["area", "damage"] as const) {
        const v = Number(kept[s]?.[k]);
        if (v >= LIMITS[k][0] && v <= LIMITS[k][1]) this.tuning[s][k] = v;
      }
    } catch { /* no storage here: start from the usual */ }
    this.sliders();
    if (innerWidth < 820) this.fold(true);
    $("go").onclick = go;
    $("tuning").onclick = () => { this.fold(); $("tuning").blur(); };
  }

  fold(shut = !$("sliders").hidden): void {
    $("sliders").hidden = shut;
    $("tuning").setAttribute("aria-expanded", String(!shut));
  }

  private sliders(): void {
    const box = $("sliders");
    const row = (s: Skill, k: "area" | "damage", label: string) => `<label for="${s}-${k}">${label}<input type="range" id="${s}-${k}" min="${LIMITS[k][0]}" max="${LIMITS[k][1]}" step="0.05" value="${this.tuning[s][k]}" /><output for="${s}-${k}"></output></label>`;
    box.innerHTML = SKILLS.map((s) => `<fieldset><legend>${NAME[s]}</legend>${row(s, "area", "AoE")}${row(s, "damage", "Damage")}</fieldset>`).join("") + '<button id="reset" type="button">Reset sliders</button>';
    const show = (input: HTMLInputElement) => (input.nextElementSibling!.textContent = `${Number(input.value).toFixed(2).replace(/0$/, "")}x`);
    const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(this.tuning)); } catch { /* not kept */ } };
    box.querySelectorAll("input").forEach((input) => {
      const [s, k] = input.id.split("-") as [Skill, "area" | "damage"];
      show(input);
      input.oninput = () => { this.tuning[s][k] = Number(input.value); show(input); keep(); };
      input.onpointerup = () => input.blur(); // or the next key would move the slider, not the monk
    });
    $("reset").onclick = () => {
      for (const s of SKILLS) Object.assign(this.tuning[s], fresh()[s]);
      box.querySelectorAll("input").forEach((input) => { input.value = "1"; show(input); });
      keep();
      $("reset").blur();
    };
  }

  playing(on: boolean): void {
    $("top").hidden = $("foot").hidden = !on;
    if (!on) $("boss").hidden = true;
  }

  menu(title: string, say: string, button: string, keys: boolean): void {
    $("title").textContent = title;
    $("say").textContent = say;
    $("go").textContent = button;
    $("keys").hidden = !keys;
    $("menu").hidden = false;
    $("go").focus();
  }
  shut(): void {
    $("menu").hidden = true;
    $("go").blur();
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

  update(dt: number, s: { here: { x: number; y: number } | null; health: number; hurt: number; wait: Record<Skill, number>; spraying: boolean; wave: string; left: number; kills: number; titan: number | null }): void {
    const scale = (id: string, k: number) => ($(id).style.transform = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(3)})`);
    scale("health", s.health);
    scale("left", s.left);
    $("health").style.background = s.health < 0.3 ? "var(--red)" : "";
    $("harm").style.opacity = String(Math.min(0.75, s.hurt));
    $("wave").textContent = s.wave;
    $("kills").textContent = `${s.kills.toLocaleString("en")} defeated`;
    for (const k of SKILLS) this.shades[k].style.transform = `scaleY(${s.wait[k].toFixed(3)})`;
    this.tiles.spray.classList.toggle("on", s.spraying);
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
