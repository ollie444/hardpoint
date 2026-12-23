// Every screen that is not the fight: the title, choosing heroes, friends, prizes, the road, shrines, the market, the
// camp, the end, the combo book and the settings. Each is written out afresh from the session whenever it changes.

import { BEASTS, type BeastId } from "./beasts";
import type { BossId } from "./boss";
import { icon as art } from "./art";
import { armOf } from "./armoury";
import { BOOK, ROWS, ROW_IDS, type Row } from "./book";
import { boonOf, GAINS, relicOf } from "./build";
import { oddsOf, percent, whenText, type When } from "./chains";
import type { Fighter } from "./fighter";
import { RANKS } from "./fury";
import { ELEMENTS, ELEMENT_NAMES, HEROES, HERO_IDS, type HeroId } from "./heroes";
import { esc, kit, type Hud } from "./hud";
import { icon, iconOf, inkOf, pictured, RARE } from "./icons";
import { ARTS, KEEPSAKES, THREATS, type Meta } from "./meta";
import { cleanCode, type Open } from "./net/wires";
import { GOALS, STOPS, TWISTS, type Stop } from "./run";
import { prized, type Session, type Task } from "./session";
import { isMove, spellOf, type SpellId } from "./spells";
import type { Cast, Held } from "./world";

export type View = "title" | "party" | "friends" | "options" | "book" | "how" | "pause" | "keeps" | "invite" | "models" | "";
export interface Hooks {
  sound(name: string): void;
  /** Settings have changed. */
  settle(): void;
  resume(): void;
  /** Open a party for friends, or join one. */
  open(): void;
  join(code: string): void;
  /** The model viewer's page, and what to do when something on it is pressed. */
  models(): string;
  model(what: string): void;
  /** The link that brings a friend to this party, if there is one. */
  invite(): string;
  /** Whether friends can be reached from here, and how. */
  reach(): { ok: boolean; how: string; link: boolean; open: Open[]; here: number; busy: string };
}
const $ = (id: string) => document.getElementById(id)!;
const KEEP_INK: Record<string, string> = { purse: "#b9763f", ear: "#7fae4a", boots: "#a8693a", whistle: "#a9b6cc", pages: "#e6d9b4", coal: "#ff8a3d", knot: "#e26a8d", stone: "#8d93a8", ring: "#ffc54d" };
const btn = (act: string, text: string, cls = "", more = "") => `<button type="button" data-act="${act}" class="${cls}" ${more}>${text}</button>`;
/** What the primaries are like that are poured out, and the spells only chains cast. */
const SMALL: Partial<Record<SpellId, string>> = {
  "light.first": "A column of sun comes down on them",
  "light.second": "A circle that mends heroes, and marks whoever is in it",
  "earth.held": "A stream of stones, straight ahead and a long way", "fire.held": "A wide tongue of flame, close by", "water.held": "One long hard jet that soaks whoever it hits", "lightning.held": "Leaps from one to the next by itself",
  "air.held": "A gale that bowls them over and away", "light.held": "A thin beam that goes through all of them", "shadow.held": "Draws the life out of several at once, into you",
  "earth.mote": "A boulder drops on the spot", "fire.mote": "A bomb sticks to them, and goes off", "water.mote": "Eight shards fly out from there", "lightning.mote": "Leaps to the five nearest", "air.mote": "Blows everyone near off their feet",
  "steel.first": "The ground bursts, and throws them up", "steel.mote": "Six stars fly out from there", "steel.dart": "Three arrows find somebody", "light.mote": "A line of light goes through them and on", "shadow.mote": "Three wisps go looking for somebody",
};
const WHEN_ICON: Record<string, [string, string]> = { hit: ["fist", "#e8e4d4"], kill: ["skull", "#e8e4d4"], big: ["horns", "#ffb35c"], crit: ["eye", "#ffd98a"], combo: ["star", "#ffd98a"], roll: ["roll", "#c9cde0"], dodge: ["roll", "#7dffa0"], wound: ["blood", "#ff7a7a"] };
/** What sets a chain off, as a picture. */
export function whenIcon(when: When): string {
  const [kind, a, b] = when.split(".");
  if (kind === "deal") return iconOf(a);
  if (kind === "combo" && a) return pictured(`row.${a}`, ROWS[a as Row].art);
  void b;
  const [name, ink] = WHEN_ICON[kind];
  return icon(name, ink);
}
const role = (s: Held | Cast) => { const l = s.leaves && ROWS[s.leaves].name; return `<em class="${s.part}">${s.part === "detonate" ? "Detonates" : s.part === "prime" ? `Primes: ${l}` : `Both: ${l}`}</em>`; };
const KEYS = `<p class="keys"><span><b>WASD</b>Move</span><span><b>Mouse</b>Aim, hold left to attack</span><span><b>Right mouse</b>Get about</span><span><b>R</b>Ultimate</span><span><b>Space</b>Dodge roll</span><span><b>1 to 3</b>Autocast on or off</span></p>`;
/** Said to phones and tablets, which have neither. */
const TOUCH = matchMedia("(hover: none) and (pointer: coarse)").matches ? `<p class="sh">This one needs a keyboard and mouse, or a gamepad.</p>` : "";

export class Screens {
  view: View = "title";
  /** Open over a fight or another screen. */
  over: View = "";
  private drawn = "";
  /** The party whose link brought somebody here. */
  invited = "";
  private at = 0;
  constructor(private s: Session, private meta: Meta, private hud: Hud, private hooks: Hooks) {
    const menu = $("menu");
    menu.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
      if (!b || (b as HTMLButtonElement).disabled) return;
      this.act(b.dataset.act!, b.dataset.v ?? "");
    });
    menu.addEventListener("input", (e) => this.typed(e.target as HTMLInputElement));
    menu.addEventListener("keydown", (e) => { if (e.key !== "Enter") return; const { id } = e.target as HTMLElement; if (id === "code") this.act("join", ""); else if (id === "name" && this.view === "invite") (e.target as HTMLElement).blur(), this.act("join", this.invited); });
    menu.addEventListener("pointerover", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>(".stop[data-v]"); if (b) this.tell(Number(b.dataset.v)); });
    menu.addEventListener("focusin", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>(".stop[data-v]"); if (b) this.tell(Number(b.dataset.v)); });
  }
  get open(): boolean { return !$("menu").hidden; }

  go(view: View): void { this.view = view; this.over = ""; this.draw(true); }
  lay(view: View): void { this.over = view; this.draw(true); }
  back(): void { if (this.over) { this.over = ""; this.draw(true); if (this.s.party.phase === "fight") this.hooks.resume(); } else this.go("title"); }

  // ---- what a click does ----

  private act(act: string, v: string): void {
    if (act === "model") return this.hooks.model(v);
    const { s, meta, hooks } = this, me = s.locals[0];
    if (act === "go") hooks.sound("open"), this.go(v as View);
    else if (act === "over") hooks.sound("open"), this.lay(v as View);
    else if (act === "back") hooks.sound("tick"), this.back();
    else if (act === "hero") { const l = s.locals[this.at] ?? me; l.hero = v as HeroId; if (l === me) (meta.s.hero = l.hero), meta.save(); hooks.sound("choose"); hooks.settle(); this.draw(); }
    else if (act === "seat") { this.at = Number(v); this.draw(); }
    else if (act === "ally") { s.company = Math.max(0, Math.min(3, s.company + Number(v))); hooks.sound("tick"); hooks.settle(); this.draw(); }
    else if (act === "threat") { meta.s.threat = Math.max(0, Math.min(meta.s.most, meta.s.threat + Number(v))); meta.save(); hooks.sound("tick"); this.draw(); }
    else if (act === "keep") { meta.s.keep = meta.s.keep === v ? "" : v; meta.save(); hooks.sound("choose"); this.draw(); }
    else if (act === "begin") { hooks.sound("horn"); s.begin(); }
    else if (act === "ready") { me.ready = !me.ready; hooks.sound("choose"); this.draw(); }
    else if (act === "open") hooks.open();
    else if (act === "join") hooks.join(cleanCode(v || (($("code") as HTMLInputElement | null)?.value ?? "")));
    else if (act === "leave") { s.leave(); this.go("party"); }
    else if (act === "copy") { const link = hooks.invite(), no = () => this.hud.toast(link ? "Copy this page's address and send that" : "Read the code out instead"); navigator.clipboard ? void navigator.clipboard.writeText(link || s.code).then(() => this.hud.toast(link ? "Link copied. Send it to a friend" : "Copied"), no) : no(); }
    else if (act === "pick") { hooks.sound("choose"); s.pick(v); }
    else if (act === "art") { const l = s.locals[this.at] ?? me; meta.choose(l.hero, v as SpellId); hooks.sound("choose"); hooks.settle(); this.draw(); }
    else if (act === "again") { if (s.again()) hooks.sound("coin"); }
    else if (act === "deal") { const t = s.tasks[0]?.kind; s.choose(Number(v)); hooks.sound(t === "market" ? "coin" : "choose"); }
    else if (act === "next") { hooks.sound("tick"); s.next(); }
    else if (act === "vote") { hooks.sound("choose"); s.vote(Number(v)); }
    else if (act === "force") s.check(true);
    else if (act === "resume") { this.over = ""; this.draw(true); hooks.resume(); }
    else if (act === "resume-run") { hooks.sound("horn"); if (!s.resume()) this.hud.toast("That run could not be read"), this.draw(); }
    else if (act === "shelve") { this.over = ""; s.leave(); this.go("title"); }
    else if (act === "quit") { this.over = ""; s.giveUp(); if (!s.solo || s.party.phase === "lobby") this.go("title"); }
    else if (act === "home") { this.over = ""; if (s.solo || !s.host) s.leave(); else s.again_(); this.go("party"); }
  }
  private typed(i: HTMLInputElement): void {
    const { meta, hooks } = this;
    if (i.id === "name") { meta.s.name = i.value.replace(/[^\w '.-]/g, "").slice(0, 14); this.s.locals[0].name = meta.s.name || "You"; }
    if (i.id === "volume" || i.id === "music" || i.id === "shake") meta.s[i.id] = Number(i.value);
    if (i.id === "pixels") meta.s.pixels = Number(i.value);
    if (i.id === "calm") meta.s.calm = Number(i.value);
    meta.save();
    hooks.settle();
  }

  // ---- drawing ----

  draw(fresh = false): void {
    const { s } = this, { phase } = s.party, menu = $("menu"), wasAt = (document.activeElement as HTMLElement | null)?.dataset, page = this.over ? this.page(this.over) : phase === "lobby" ? this.page(this.view) : phase === "fight" ? "" : this.stage();
    const typing = document.activeElement instanceof HTMLInputElement && document.activeElement.type === "text" && !fresh;
    menu.hidden = !page;
    if (page === this.drawn || typing) return;
    this.drawn = page;
    const scroll = fresh ? 0 : menu.scrollTop;
    menu.innerHTML = page;
    menu.scrollTop = scroll;
    const again = !fresh && wasAt?.act ? menu.querySelector<HTMLElement>(`[data-act="${wasAt.act}"][data-v="${wasAt.v ?? ""}"]`) : null;
    (again ?? menu.querySelector<HTMLElement>("[data-first]"))?.focus({ preventScroll: true });
    if (phase === "road" && !this.over) this.tell(s.votes.get(s.me) ?? s.run.next[0]);
  }
  private face(id: HeroId): string { return this.hud.faces[id] ?? ""; }

  private page(view: View): string {
    if (view === "title") return this.title();
    if (view === "party") return this.party();
    if (view === "friends") return this.friends();
    if (view === "invite") return this.invite();
    if (view === "options") return this.options();
    if (view === "models") return this.hooks.models();
    if (view === "book") return this.book();
    if (view === "how") return this.how();
    if (view === "keeps") return this.keeps();
    if (view === "pause") return this.pause();
    return "";
  }

  private title(): string {
    const { meta } = this, wins = meta.s.wins;
    return this.wrap("title", `<div><h1 class="sh">Out&shy;numbered</h1><p class="sh">There are thousands of them. Pick a hero, bring some friends, and blow up the lot.</p>
      <nav>${meta.s.run ? `${btn("resume-run", `Carry on<small>${esc(meta.s.run.say)}</small>`, "go", "data-first")}${btn("go", "New run", "", 'data-v="party"')}` : btn("go", "Play", "go", 'data-v="party" data-first')}${btn("go", "Play with friends", "", 'data-v="friends"')}${btn("go", "How to play", "", 'data-v="how"')}${btn("go", "Models", "", 'data-v="models"')}${btn("go", `Combos: ${meta.s.seen.length} of 88`, "", 'data-v="book"')}${btn("go", "Settings", "", 'data-v="options"')}</nav></div>
      <div>${meta.s.runs ? `<p class="dim sh">${meta.s.runs} ${meta.s.runs === 1 ? "run" : "runs"}, ${wins} won, ${meta.s.kills.toLocaleString("en")} defeated</p>` : ""}${TOUCH || KEYS}</div>`);
  }
  private wrap(cls: string, inner: string): string { return `<section class="${cls}">${inner}</section>`; }

  private party(): string {
    const { s, meta } = this, roster = s.roster(), l = s.locals[Math.min(this.at, s.locals.length - 1)], who = HEROES[l.hero], c = inkOf(who.element), wide = !s.solo;
    const cards = HERO_IDS.map((id) => { const h = HEROES[id], by = roster.find((r) => r.id === id && !(r.page === s.me && r.label === l.name && !r.bot) && !r.bot); return `<button type="button" class="hero ${id === l.hero ? "on" : ""}" data-act="hero" data-v="${id}" style="--c:${inkOf(h.element)}" aria-pressed="${id === l.hero}" ${by && id !== l.hero ? "disabled" : ""}><img class="face" src="${this.face(id)}" alt="">${h.name}<small>${h.kind}</small>${by && id !== l.hero ? `<u>${esc(by.label)}</u>` : ""}${meta.s.beaten.includes(id) ? `<img class="won" src="${icon("crown", "#ffc54d")}" alt="Has won a run">` : ""}</button>`; }).join("");
    const ult = this.finalOf(l.hero), picks = meta.pick(l.hero);
    // Each way to begin is a button; what has not been learned yet says how to.
    const way = (id: SpellId) => { const has = meta.knows(l.hero, id), on = picks.includes(id), arm = armOf(id), art_ = ARTS.find((a) => a.hero === l.hero && a.spell === id); return `<button type="button" class="way ${on ? "on" : ""}" data-act="art" data-v="${id}" aria-pressed="${on}" ${has ? "" : "disabled"}><img src="${has ? iconOf(id) : icon("lock", "#5a4f78")}" alt=""><span><b>${spellOf(id)!.name}</b><small>${has ? (arm?.say ?? SMALL[id] ?? (this.read(id) as Cast).say) : `To learn it: ${art_!.feat} as ${who.name}`}</small></span></button>`; };
    const ways = (key: string, title: string, ids: SpellId[]) => `<div class="ways"><p><kbd>${key}</kbd>${title}</p>${ids.map(way).join("")}</div>`;
    const seats = [0, 1, 2, 3].map((i) => {
      const r = roster[i];
      if (r) return `<div class="seat"><img src="${this.face(r.id)}" alt=""><div><b>${esc(r.label)}</b><span class="dim">${r.bot ? "Computer" : r.page === s.me ? (r.host && wide ? "You, leading" : "You") : r.host ? "Leading" : r.ready ? "Ready" : "Choosing"}</span></div></div>`;
      return `<div class="seat none"><div class="row">${i === roster.length ? (s.host ? btn("ally", "Add an ally", "", 'data-v="1"') : "") + (wide ? "" : btn("go", "Invite a friend", "", 'data-v="friends"')) : `<span class="dim">Free</span>`}</div></div>`;
    }).join("");
    const waiting = roster.filter((r) => !r.bot && !r.host && !r.ready).length;
    const start = s.host ? btn("begin", waiting ? `Go without waiting for ${waiting}` : "Set out", "go", "data-first") : btn("ready", s.locals[0].ready ? "Not ready" : "Ready", "go", "data-first");
    const keep = KEEPSAKES.find((k) => k.id === meta.s.keep && meta.s.feats.includes(k.id));
    return this.wrap("page", `<div class="top"><h1 class="sh">Choose a hero</h1><div class="row">${wide ? `<span>Party code</span><span class="code">${s.code}</span>${btn("copy", this.hooks.invite() ? "Copy invite link" : "Copy")}${btn("leave", "Leave", "quiet")}` : ""}${btn("go", "Back", "quiet", 'data-v="title"')}${start}</div></div>
      <div class="lobby"><div class="heroes">${cards}</div>
      <div class="who" style="--c:${c}"><h2>${who.name}</h2><p>${who.title}. ${who.say}</p>${ways("Left mouse", "Primary", who.skills)}${ways("Right mouse", "Movement", who.moves)}${ult ? `<div class="move">${art(ult.art)}<div><kbd>R</kbd><b>${ult.name}</b><small>${ult.say ?? ""}</small></div></div>` : ""}<p><b>${who.gift.split(":")[0]}</b>: ${who.gift.split(": ")[1]}</p><p class="dim">${who.hp} health. ${["", "Easy", "Takes some learning", "Hard"][who.hard]} to play</p></div></div>
      <div class="seats">${seats}</div>
      <div class="foot"><div class="pickers">${s.host ? `<div class="step">${btn("threat", "-", "", `data-v="-1" aria-label="Lower threat" ${meta.s.threat ? "" : "disabled"}`)}<span>Threat ${meta.s.threat + 1}<small>${THREATS[meta.s.threat]}</small></span>${btn("threat", "+", "", `data-v="1" aria-label="Raise threat" ${meta.s.threat < meta.s.most ? "" : "disabled"}`)}</div>` : ""}${btn("go", keep ? `Keepsake: ${keep.name}` : "Keepsakes", "", 'data-v="keeps"')}${s.host && s.company ? btn("ally", "Send an ally home", "quiet", 'data-v="-1"') : ""}</div></div>`);
  }
  /** What a primary or a way to get about is, for reading out, and the ultimate of a hero. */
  read: (id: SpellId) => Held | Cast = () => { throw new Error("nothing to read from"); };
  finalOf: (id: HeroId) => Cast | null = () => null;

  private friends(): string {
    const { s, meta, hooks } = this, r = hooks.reach();
    const list = r.open.length ? `<h2>Parties open now</h2><div class="deals">${r.open.map((o) => `<button type="button" class="deal" data-act="join" data-v="${o.code}" ${o.n >= 4 ? "disabled" : ""}><span><b>${esc(o.name)}'s party</b><small>${o.n} of 4${o.busy ? ", already fighting. You join at the next battle" : ""}</small></span><span>${o.n >= 4 ? "Full" : "Join"}</span></button>`).join("")}</div>` : "";
    return this.wrap("page mid", `<div class="top"><h1 class="sh">Friends</h1>${btn("go", "Back", "quiet", 'data-v="title"')}</div>
      <div class="deals"><label class="row"><span style="width:150px">Your name</span><input type="text" id="name" maxlength="14" autocomplete="off" value="${esc(meta.s.name)}" placeholder="You"></label></div>
      ${s.solo ? `<div class="how"><div><b>Start a party</b><p>${r.link ? "You get a link. Send it to up to three friends, and it brings them straight in." : "You get a code of four letters. Up to three friends type it in."}</p>${btn("open", "Start a party", "go", r.ok ? "data-first" : "disabled")}</div>
      <div><b>Join one</b><p>${r.link ? "Open the link a friend sent, or type their code." : "Type the code a friend gave you."}</p><div class="row"><input type="text" id="code" maxlength="4" size="6" autocomplete="off" aria-label="Party code" placeholder="CODE" style="text-transform:uppercase">${btn("join", "Join", "go", r.ok ? "" : "disabled")}</div></div>
      <div><b>On one computer</b><p>Plug in gamepads. Press A on each one in the hero screen to sit down.</p></div></div>` : `<div class="row"><span class="code">${s.code}</span>${btn("copy", hooks.invite() ? "Copy invite link" : "Copy")}${btn("go", "To the heroes", "go", 'data-v="party" data-first')}</div>`}
      ${list}<p class="dim">${esc(r.busy || r.how)}</p>`);
  }

  private invite(): string {
    const { meta, hooks } = this, r = hooks.reach(), named = !!meta.s.name;
    return this.wrap("page mid", `<div class="rest"><h1 class="sh">You are invited</h1><p>Hundreds of goblins, twelve heroes, and a friend who needs a hand</p></div>
      <div class="deals"><label class="row"><span style="width:150px">Your name</span><input type="text" id="name" maxlength="14" autocomplete="off" value="${esc(meta.s.name)}" placeholder="What friends call you" ${named ? "" : "data-first"}></label></div>
      <div class="row" style="justify-content:center">${btn("join", "Join the party", "go", `data-v="${this.invited}" ${r.ok ? (named ? "data-first" : "") : "disabled"}`)}${btn("go", "Not now", "quiet", 'data-v="title"')}</div>
      <p class="dim" style="text-align:center">${esc(r.busy ? "Finding your friends" : `Party ${this.invited}`)}</p>${KEYS}${TOUCH}`);
  }
  private options(): string {
    const { s } = this.meta, slide = (id: string, name: string, v: number, most = 1) => `<label for="${id}">${name}<input type="range" id="${id}" min="0" max="${most}" step="0.05" value="${v}"></label>`;
    return this.wrap("page mid", `<div class="options"><h1 class="sh">Settings</h1>${slide("volume", "Sounds", s.volume)}${slide("music", "Music", s.music)}${slide("shake", "Screen shake", s.shake, 1.5)}
      <label for="calm">Effects<select id="calm">${[["0", "All of them"], ["1", "Clear"], ["2", "Few"]].map(([v, t]) => `<option value="${v}" ${String(s.calm) === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <label for="pixels">Pixels<select id="pixels" oninput="">${[["0", "Medium"], ["270", "Large"], ["540", "Small"]].map(([v, t]) => `<option value="${v}" ${String(s.pixels) === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <div class="row">${btn("back", "Done", "go", "data-first")}</div></div>`);
  }
  private how(): string {
    return this.wrap("page mid", `<div class="top"><h1 class="sh">How to play</h1>${btn("back", "Back", "quiet", "data-first")}</div>
      <div class="how"><div><b>One weapon</b>Every hero has one primary, on the left mouse button, and one way to get about, on the right. That is all you ever press. Everything else happens because of what you hit.</div>
      <div><b>Chains</b>“When you deal Fire damage: 10% to cast Fireball there.” What a chain casts deals damage too, and can set off the next one. Collect chains that feed each other.</div>
      <div><b>Heavy blows count for more</b>A chance goes by the blow. A hail of small hits gives each a little of it, one great blow gives all of it, and what chains cast gives less than your own.</div>
      <div><b>Infusions</b>Put an element into a plain weapon and it deals that from then on, with everything that comes of it.</div>
      <div><b>Prime, then detonate</b>Elements leave enemies Wet, Aflame, Airborne and so on. Another element sets that off, and every pair does something else. Some chains wait for just that.</div>
      <div><b>Autocast</b>Press 1 to 3, or click a skill, and it uses itself. Press its own button to aim it yourself.</div>
      <div><b>Link</b>Detonate what a friend has primed and it hits half as hard again.</div>
      <div><b>Red on the ground</b>It is about to land. Roll through it at the last moment for a perfect dodge: three seconds of double damage.</div>
      <div><b>Fury</b>Different combos, big throws and perfect dodges build it. It raises your damage and your gold. Getting hit costs it.</div>
      <div><b>The ultimate</b>R, once fighting has filled it. Every hero has one, and it is not subtle.</div>
      <div><b>The road</b>Three acts, each with a boss. Pick your way between battles, shrines, markets and camps.</div>
      <div><b>Down, not out</b>Stand by a fallen friend to help them up. When everyone is down, a second chance gets you all back up once.</div></div>${KEYS}<p class="keys"><span><b>Scroll</b>Zoom</span><span><b>Z, X</b>Turn the camera</span><span><b>C</b>Combo book</span><span><b>Esc</b>Pause</span></p>`);
  }
  private keeps(): string {
    const { s } = this.meta;
    return this.wrap("page mid", `<div class="top"><h1 class="sh">Keepsakes</h1>${btn("go", "Done", "go", 'data-v="party" data-first')}</div><p class="dim">Take one with you. Each is earned by doing something.</p>
      <div class="keeps">${KEEPSAKES.map((k) => { const has = s.feats.includes(k.id); return `<button type="button" class="keepsake ${s.keep === k.id ? "on" : ""}" data-act="keep" data-v="${k.id}" aria-pressed="${s.keep === k.id}" ${has ? "" : "disabled"}><img src="${icon(`k-${k.id}`, has ? KEEP_INK[k.id] : "#4a4066")}" alt=""><b>${has ? k.name : "?"}</b><span>${has ? k.say : ""}</span><small>${has ? "Earned: " : "To earn it: "}${k.feat}</small></button>`; }).join("")}</div>`);
  }
  private pause(): string {
    const { s } = this, f = s.here[0];
    return this.wrap("page mid", `<div class="rest"><h1 class="sh">Paused</h1><p class="dim">${s.solo ? "Leave when you like. You will carry on from the start of this battle" : "The others are still fighting"}</p></div>${f ? `<div class="kit">${kit(f) || `<span class="dim">Nothing picked up yet</span>`}</div>` : ""}
      <div class="row" style="justify-content:center">${btn("resume", "Carry on", "go", "data-first")}${btn("over", "Combos", "", 'data-v="book"')}${btn("over", "Settings", "", 'data-v="options"')}${btn("over", "How to play", "", 'data-v="how"')}${s.solo ? btn("shelve", "Save and leave", "quiet") : ""}${btn("quit", s.solo ? "Give up" : "Leave the party", "quiet")}</div>`);
  }
  private book(): string {
    const { seen } = this.meta.s;
    return this.wrap("page", `<div class="top"><h1 class="sh">Combos</h1><span class="gold">${seen.length} of 88 found</span><span class="dim">What is on them, down the side. What hits them, along the top.</span>${btn("back", "Close", "", "data-first")}</div>
      <div id="table-box"><table id="table"><thead><tr><th scope="col">Primed</th>${ELEMENTS.map((e) => `<th scope="col"><span><img src="${iconOf(e)}" alt="">${ELEMENT_NAMES[e]}</span></th>`).join("")}</tr></thead><tbody>${ROW_IDS.map((r) => `<tr><th scope="row">${art(ROWS[r].art)}${ROWS[r].name}<small>${ROWS[r].how}</small></th>${ELEMENTS.map((e) => { const c = BOOK[r][e], had = seen.includes(`${r}.${e}`); return `<td class="${had ? "seen" : ""} ${c.bad ? "no" : ""}"><b>${c.name}</b>${had ? c.say : ""}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`);
  }

  // ---- along the way ----

  private stage(): string {
    const { s } = this, { phase } = s.party, t = s.tasks[0];
    if (phase === "end") return this.end();
    if (phase === "road") return this.road();
    if (t) return t.choices ? this.deals(t) : this.prizes(t);
    const names = s.awaited;
    return this.wrap("page mid", `<h1 class="sh" style="text-align:center">Waiting</h1><p style="text-align:center">${names.length ? `${esc(names.join(" and "))} still choosing` : "One moment"}</p>${s.host && names.length ? `<div class="row" style="justify-content:center">${btn("force", "Go on without them", "quiet")}</div>` : ""}`);
  }
  private head(t: Task, title: string, say: string, pic = ""): string {
    const f = this.s.g.fighters[t.slot]!, many = this.s.locals.length > 1;
    return `<div class="head" style="--c:${inkOf(f.hero.who.element)}">${pic ? `<img class="pic" src="${pic}" alt="">` : `<img src="${this.face(f.hero.id)}" alt="">`}<div><h1 class="sh">${title}</h1><p>${many ? `${esc(f.hero.label)}: ` : ""}${say}</p></div></div>`;
  }
  private card(f: Fighter, id: string, i: number): string {
    const b = boonOf(id), r = relicOf(id), { build } = f.hero, n = build.n(id), kind = b?.rarity ?? "relic", c = b?.infuse ? inkOf(b.infuse) : b?.gain ? inkOf(spellOf(b.spell)!.of) : b?.chain ? inkOf(spellOf(b.chain.what.id)!.of) : RARE[kind], pips = (most: number) => `<span class="pips">${Array.from({ length: most }, (_, k) => `<i class="${k < n ? "had" : k === n ? "next" : ""}"></i>`).join("")}</span>`;
    const open = `<button type="button" class="card ${kind}" data-act="pick" data-v="${id}" style="--c:${c}">`, key = `<kbd>${i + 1}</kbd>`;
    if (b?.chain) {
      const h = b.chain, now = n ? oddsOf(h, n, build.stat.proc + build.n(`${h.what.id}+luck`) * GAINS.luck.by) : 0, then = oddsOf(h, n + 1, build.stat.proc + build.n(`${h.what.id}+luck`) * GAINS.luck.by);
      return `${open}<div class="link"><img src="${whenIcon(h.when)}" alt=""><u></u><img src="${iconOf(id)}" alt=""></div><small>${whenText(h.when)}</small><b>${h.what.name}</b><span>${n ? `${percent(now)} becomes ${percent(then)}, and it hits a quarter harder` : `${percent(then)} of the time${h.each ? "" : ", by how heavy the blow is"}. ${this.does(h.what.id)}`}</span>${key}</button>`;
    }
    if (b?.gain) return `${open}<img src="${iconOf(id)}" alt=""><b>${b.name}</b><small>${GAINS[b.gain].name}</small><span>${b.say}</span>${pips(b.most)}${key}</button>`;
    if (b?.infuse) return `${open}<img src="${iconOf(id)}" alt=""><b>${b.name}</b><small>For your ${spellOf(build.primary)!.name}</small><span>${b.say}</span>${key}</button>`;
    const changes = b && (b.fit || b.spell === build.primary) ? `Changes your ${spellOf(build.primary)!.name}` : b?.spell ? `Changes ${spellOf(b.spell)!.name}` : b ? (b.of ? ELEMENT_NAMES[b.of] : "Boon") : "Relic";
    return `${open}<img src="${b?.fit ? iconOf(build.primary) : iconOf(id)}" alt=""><b>${(b ?? r)!.name}</b><small style="color:${RARE[kind]}">${changes}${n ? `, you have ${n}` : ""}</small><span>${(b ?? r)!.say}</span>${b && b.most > 1 && b.most < 9 ? pips(b.most) : ""}${key}</button>`;
  }
  /** What a spell does, in a sentence. */
  private does(id: SpellId): string { const x = SMALL[id] ?? (this.read(id) as Cast).say; return x ?? ""; }
  private prizes(t: Task): string {
    const { s } = this, f = s.g.fighters[t.slot]!, plain = f.hero.build.strikes[0] === "steel" && !f.hero.build.chains.length;
    const titles: Record<string, [string, string]> = { up: ["A small thing", "Take one"], relic: ["A relic", "Relics change the rules. Take one"], chain: ["A chain", "One thing sets off another. Take one"], great: ["Something great", plain ? "Put something into your weapon" : "Change how you fight"] };
    const [title, say] = titles[t.kind];
    const cards = t.from.map((id, i) => this.card(f, id, i)).join("");
    return this.wrap("page mid", `${this.head(t, title, say)}<div class="cards ${t.kind}" style="--n:${t.from.length}">${cards}</div>
      <div class="row" style="justify-content:center"><span class="gold">${Math.round(f.gold)} gold</span>${btn("again", `Others, for ${s.cost} gold`, "", t.again && f.gold >= s.cost ? "" : "disabled")}${btn("next", "Take nothing", "quiet")}</div>
      <div class="kit">${kit(f)}</div>`);
  }
  private deals(t: Task): string {
    const f = this.s.g.fighters[t.slot]!, shop = t.kind === "market";
    const title = t.shrine?.name ?? (shop ? "Market" : "Camp"), say = t.shrine?.say ?? (shop ? `${Math.round(f.gold)} gold to spend` : "There is time for one thing");
    const pic = t.shrine ? icon(t.shrine.art, "#8fc0ee") : icon(shop ? "market" : "camp", shop ? "#ffc54d" : "#58c98a");
    if (t.said) return this.wrap("page mid", `${this.head(t, title, esc(t.said), pic)}<div class="row" style="justify-content:center">${btn("next", "Go on", "go", "data-first")}</div><div class="kit">${kit(f)}</div>`);
    const list = t.choices!.map((c, i) => { const poor = c.gold !== undefined && f.gold < c.gold, pic = c.id === "chance" ? icon("chance", "#ff7a9c") : c.id === "stew" ? icon("stew", "#ff9a5c") : t.kind === "camp" ? icon(["heart", "star", "coin"][i], ["#58c98a", "#69b7ff", "#ffc54d"][i]) : c.id ? iconOf(c.id) : ""; return `<button type="button" class="deal" data-act="deal" data-v="${i}" ${c.can && !c.sold && !poor ? "" : "disabled"}>${pic ? `<img src="${pic}" alt="">` : ""}<span><b>${esc(c.name)}</b><small>${esc(c.say)}</small></span><span class="gold">${c.sold ? "Sold" : c.gold !== undefined ? c.gold : ""}</span></button>`; }).join("");
    return this.wrap("page mid", `${this.head(t, title, say, pic)}<div class="deals ${shop ? "two" : ""}">${list}</div><div class="row" style="justify-content:center"><span class="dim">${Math.round(f.hero.hp)} of ${f.hero.most} health. ${Math.round(f.gold)} gold</span>${btn("next", shop ? "Move on" : "Leave", shop ? "go" : "quiet", shop ? "data-first" : "")}</div><div class="kit">${kit(f)}</div>`);
  }

  private spot(p: Stop): { x: number; y: number } {
    const row = this.s.run.land.stops.filter((o) => o.row === p.row), { row: r } = p, sway = Math.sin(r * 1.9 + p.col * 2.3 + this.s.party.seed) * 12;
    return { x: 78 + r * 153, y: 190 + (p.col - (row.length - 1) / 2) * 112 + (r && r < 6 ? sway : 0) };
  }
  private road(): string {
    const { s } = this, { run } = s, land = run.land, over = run.stop.kind === "boss", next = run.next, ahead = over && run.act < 2 ? run.acts[run.act + 1] : land, stops = ahead.stops, at = over ? null : run.stop;
    const lines = stops.flatMap((p) => p.to.map((id) => { const a = this.spot(p), b = this.spot(stops[id]), on = at?.id === p.id && next.includes(id), done = run.passed.includes(p.id) && (run.passed.includes(id) || at?.id === id); return `<path d="M${a.x} ${a.y} Q${(a.x + b.x) / 2} ${(a.y + b.y) / 2 + (a.y > b.y ? 10 : -10)} ${b.x} ${b.y}" fill="none" stroke="${on ? "#b5402c" : done ? "#7a5530" : "#b99d6a"}" stroke-width="${on || done ? 7 : 5}" stroke-dasharray="${done ? "" : "12 9"}"/>`; })).join("");
    const act = ahead === land ? run.act : run.act + 1, big = (p: Stop) => p.prize === "rare" || (p.kind === "battle" && prized(act, p.row) !== "up");
    const mine = s.votes.get(s.me), nodes = stops.map((p) => {
      const { x, y } = this.spot(p), can = next.includes(p.id) && (over ? p.row === 0 : true), here = at?.id === p.id, past = !over && run.passed.includes(p.id), pic = p.kind === "battle" ? p.goal === "rout" ? "battle" : p.goal! : p.kind;
      const votes = [...s.votes].filter(([, v]) => v === p.id && can).map(([page]) => s.party.seats.find((x) => x.page === page && !x.bot)).filter(Boolean);
      const ink = p.kind === "boss" ? "#a8322a" : p.kind === "elite" ? "#b5402c" : p.kind === "battle" ? "#6b5a8c" : p.kind === "market" ? "#c98a1c" : p.kind === "camp" ? "#3b8f5c" : "#3f78b0";
      return `<button type="button" class="stop ${p.kind} ${here ? "here" : ""} ${past ? "past" : ""} ${can ? "next" : ""}" style="left:${(x / 1080) * 100}%;top:${(y / 380) * 100}%" data-v="${p.id}" ${can ? `data-act="vote" ${p.id === next[0] ? "data-first" : ""}` : 'tabindex="-1"'} aria-label="${this.name(p)}"><img src="${icon(pic, ink)}" alt="">${big(p) || p.twist ? `<u>${big(p) ? `<img src="${icon("star", "#69b7ff")}" alt="Something great">` : ""}</u>` : ""}${votes.length ? `<i>${votes.map((v) => `<img src="${this.face(v!.id)}" alt="">`).join("")}</i>` : ""}</button>`;
    }).join("");
    const f = s.here[0], waits = mine !== undefined ? s.awaited : [];
    return this.wrap("page mid", `<div class="top"><div><h1 class="sh">${ahead.name}</h1><span class="dim">${ahead.say}. Act ${ahead === land ? run.act + 1 : run.act + 2} of 3</span></div>${f ? `<span class="row">${s.here.map((h) => `<span><span class="gold">${Math.round(h.gold)} gold</span> <span class="dim">${Math.round(h.hero.hp)} of ${h.hero.most} health</span></span>`).join("")}</span>` : ""}</div>
      <div id="map"><svg viewBox="0 0 1080 380" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${nodes}</div><div id="about"></div>
      ${waits.length ? `<div class="row" style="justify-content:center"><span class="dim">Waiting for ${esc(waits.join(" and "))}</span>${s.host ? btn("force", "Go on without them", "quiet") : ""}</div>` : ""}${f ? `<div class="kit">${kit(f)}</div>` : ""}`);
  }
  private name(p: Stop): string { return p.kind === "battle" ? GOALS[p.goal!].name : STOPS[p.kind].name; }
  /** What a stop on the map is, under it. */
  private tell(id: number): void {
    const { run } = this.s, over = run.stop.kind === "boss" && run.act < 2, land = over ? run.acts[run.act + 1] : run.land, p = land.stops[id], box = document.getElementById("about");
    if (!p || !box) return;
    const due = prized(over ? run.act + 1 : run.act, p.row), prize = { boon: due === "great" ? "Something great" : due === "chain" ? "A chain, whatever sets it off" : "Two small things", rare: due === "chain" ? "A chain, whatever sets it off" : "Something great", relic: p.kind === "boss" ? "A relic, a chain and something great" : "A relic", none: "" }[p.prize], bossNames: Partial<Record<BossId, string>> = { warchief: "Gorrog, Warchief of the Greenwood", lich: "The Lich", titan: "The Stone Titan", prince: "The Demon Prince" };
    box.innerHTML = `<b>${p.kind === "boss" ? bossNames[land.boss] ?? BEASTS[land.boss as BeastId].name : this.name(p) + (p.beast ? `: ${BEASTS[p.beast].name}` : "")}</b><br><span class="dim">${[p.kind === "battle" ? GOALS[p.goal!].say : STOPS[p.kind].say, p.twist ? `${TWISTS[p.twist].name}: ${TWISTS[p.twist].say.toLowerCase()}` : "", prize ? `Prize: ${prize.toLowerCase()}` : ""].filter(Boolean).join(". ")}</span>`;
  }

  private end(): string {
    const { s, meta } = this, { count, party } = s, mins = Math.floor(count.seconds / 60), secs = Math.round(count.seconds % 60);
    const rows = s.g.fighters.filter(Boolean).map((f) => `<div class="stat"><img src="${this.face(f!.hero.id)}" alt=""><span>${esc(f!.hero.label)}<small>${f!.hero.bot ? "Computer" : HEROES[f!.hero.id].title}</small></span><span><b>${f!.kills.toLocaleString("en")}</b><small>defeated</small></span><span><b>${f!.combos.toLocaleString("en")}</b><small>combos</small></span><span><b>${f!.links.toLocaleString("en")}</b><small>links</small></span><span><b>${f!.best || "-"}</b><small>most at once</small></span></div>`).join("");
    const got = s.won.map((k) => `<div class="keepsake on cut"><small>Keepsake earned: ${k.feat}</small><b>${k.name}</b><span>${k.say}</span></div>`).join("") + s.learned.map((a) => `<div class="keepsake on cut"><img src="${iconOf(a.spell)}" alt=""><small>${HEROES[a.hero].name} has learned ${isMove(a.spell) ? "a way to get about" : "a new primary"}</small><b>${spellOf(a.spell)!.name}</b><span>Choose it where heroes are chosen</span></div>`).join("");
    return this.wrap("page mid", `<div class="top"><div><h1 class="sh">${party.won ? "The gate is shut" : "Overrun"}</h1><span class="dim">${party.won ? `Threat ${party.threat + 1} beaten` : `${s.run.land.name}, battle ${s.run.depth + 1} of 21`} in ${mins}:${String(secs).padStart(2, "0")}. Highest Fury: ${RANKS[count.rank].name || "none"}. Longest chain: ${count.chain}</span></div></div>
      <div class="stats">${rows}</div>${got ? `<div class="keeps">${got}</div>` : ""}${meta.s.most > s.before && party.won ? `<p class="gold">Threat ${meta.s.most + 1} unlocked: ${THREATS[meta.s.most]}</p>` : ""}
      ${s.here[0] ? `<div class="kit">${kit(s.here[0])}</div>` : ""}<div class="row" style="justify-content:center">${s.solo || s.host ? btn("home", "Again", "go", "data-first") : `<span class="dim">The leader decides what is next</span>${btn("home", "Leave", "quiet")}`}</div>`);
  }

  /** By number, or by moving about with arrows or a stick. */
  key(k: string): boolean {
    if (!this.open) return false;
    const n = Number(k);
    if (n >= 1 && n <= 4) { const c = $("menu").querySelectorAll<HTMLButtonElement>(".card, .deal")[n - 1]; if (c && !c.disabled) return c.click(), true; }
    return false;
  }
  nudge(dx: number, dy: number): void {
    const all = [...$("menu").querySelectorAll<HTMLElement>("button:not(:disabled):not([tabindex='-1']), input, select")], now = document.activeElement as HTMLElement | null;
    if (!all.length) return;
    if (!now || !all.includes(now)) return all[0].focus();
    const a = now.getBoundingClientRect(), x = a.left + a.width / 2, y = a.top + a.height / 2;
    let best: HTMLElement | null = null, least = Infinity;
    for (const o of all) {
      if (o === now) continue;
      const b = o.getBoundingClientRect(), ox = b.left + b.width / 2 - x, oy = b.top + b.height / 2 - y, along = ox * dx + oy * dy, side = Math.abs(ox * dy) + Math.abs(oy * dx);
      if (along > 6 && along + side * 2.2 < least) (least = along + side * 2.2), (best = o);
    }
    best?.focus();
  }
}
