// The model viewer: everything there is to fight, to play as or to hide behind, one at a time on bare ground, with every
// movement it has. It borrows the stage from the battle behind the title, and gives it back when it is left.

import * as THREE from "three";
import { PITCH } from "../pixel3d/stage";
import { armOf } from "./armoury";
import { BEASTS, isBeast, OF_LAND, SHAPES } from "./beasts";
import type { Boss, BossId, Moved } from "./boss";
import { view } from "./effects";
import { finish, forged, forgedShade, forgedStuff, send, type PackId } from "./forged";
import { hostOf, KIND_IDS, KINDS, type KindId } from "./foes/kinds";
import type { Game } from "./game";
import { Hero, type Tales } from "./hero";
import { HERO_IDS, HEROES, type HeroId } from "./heroes";
import type { Foe } from "./horde";
import { BODIES } from "./moves";
import type { LandId } from "./run";
import type { Screens } from "./screens";
import type { Session } from "./session";
import type { Sound } from "./sound";
import { spellOf, type SpellId } from "./spells";

type Tab = "Bosses" | "Minibosses" | "Enemies" | "Heroes" | "Walls";
type Anim = [id: string, name: string];
interface Shown { key: string; tab: Tab; group: string; land: LandId; name: string; say: string; anims: Anim[]; boss?: BossId; foe?: KindId; hero?: HeroId; wall?: { kit: PackId; part: string } }
interface Needs { g: Game; session: Session; screens: Screens; sound: Sound; muster(fresh: boolean): void }

const LANDS: { id: LandId; name: string; kit: PackId; elder: "warchief" | "lich" | "titan" | "prince"; called: string; say: string }[] = [
  { id: "greenwood", name: "Greenwood", kit: "goblin", elder: "warchief", called: "Gorrog, Warchief of the Greenwood", say: "An ogre-sized goblin with a cage of trophies on his back" },
  { id: "barrows", name: "Barrows", kit: "undead", elder: "lich", called: "Vesh, the Uncrowned", say: "A drowned king made of ice and grave cloth" },
  { id: "road", name: "King's Road", kit: "knight", elder: "titan", called: "Old Fell, the Hill That Walks", say: "A stone giant with a hill for shoulders" },
  { id: "gate", name: "Burning Gate", kit: "demon", elder: "prince", called: "Azhrak, Prince of Cinders", say: "A demon prince with a burning greatsword" },
];
/** Moves whose own names say too little. */
const CALLED: Record<string, string> = {
  six: "Six hands", kegs: "Throw kegs", horn: "War horn", cross: "Crossing cuts", trip: "Tripwire", hammer: "Throw a twin", wreck: "Wrecking ball", swim: "Swim under", bar: "Drop the bar", belly: "Belly flop", audit: "Call guards", murder: "Call crows",
  brood: "Call the brood", blades: "Throw blades", ramp: "Drop the ramp", graves: "Open graves", strings: "Pull strings", eyes: "Wing eyes", dust: "Dust clouds", edge: "Shield edge",
};
const PARTS: Record<string, string> = { wall: "Wall", broken: "Broken wall", end: "Wall end", tower: "Tower", gate: "Gate", corner: "Corner tower", rubble: "Rubble", prop: "Decoration" };
const SPEEDS: [number, string][] = [[1, "full"], [0.5, "half"], [0.2, "slow"], [0, "paused"]];
const TABS: Tab[] = ["Bosses", "Minibosses", "Enemies", "Heroes", "Walls"], FACING = 0.42, QUIET: Tales = { hurt() {}, dodged() {}, fell() {}, rolled() {}, saved() {} }, UP = new THREE.Vector3(0, 1, 0);

const movesOf = (id: BossId): string[] => {
  if (isBeast(id)) return Object.keys(BEASTS[id].atk);
  if (id === "titan") return ["slam", "beam", "quake"];
  return Object.keys(BODIES[id].moves).filter((m) => !m.endsWith("2") && !["arrive", "die", "reel"].includes(m));
};
/** Everything there is, in the order it is listed. */
function everything(): Shown[] {
  const out: Shown[] = [];
  const boss = (land: (typeof LANDS)[number], id: BossId, tab: Tab, name: string, say: string) => out.push({
    key: `boss:${id}`, tab, group: land.name, land: land.id, name, say, boss: id,
    anims: [["idle", "Idle"], ["walk", "Walk"], ...movesOf(id).map((m): Anim => [m, CALLED[m] ?? m[0].toUpperCase() + m.slice(1)]), ["reel", "Stagger"], ["arrive", "Entrance"], ["die", "Death"]],
  });
  for (const land of LANDS) {
    const [great, ...lesser] = OF_LAND[land.id];
    boss(land, land.elder, "Bosses", land.called, land.say);
    boss(land, great, "Bosses", BEASTS[great].name, SHAPES[great]);
    for (const id of lesser) boss(land, id, "Minibosses", BEASTS[id].name, SHAPES[id]);
  }
  // Hosts are counted goblins, soldiers, skeletons, demons.
  const ORDER = [0, 2, 1, 3], still = (id: KindId) => !!KINDS[id].thing && id !== "gilded";
  const foes = KIND_IDS.filter((id) => id !== "barehide").map((id) => ({ id, at: still(id) ? 4 : ORDER[hostOf(id)] })).sort((a, b) => a.at - b.at);
  for (const { id, at } of foes) out.push({
    key: `foe:${id}`, tab: "Enemies", group: LANDS[at]?.name ?? "Objects", land: LANDS[at]?.id ?? "greenwood", name: KINDS[id].name, say: KINDS[id].great ? "A champion" : still(id) ? "Something to break" : "", foe: id,
    anims: still(id) ? [["idle", "Idle"]] : [["idle", "Idle"], ["guard", "Ready"], ["run", "Run"], ["attack", "Attack"], ["flail", "Knocked flying"]],
  });
  for (const id of HERO_IDS) out.push({
    key: `hero:${id}`, tab: "Heroes", group: "", land: "greenwood", name: HEROES[id].name, say: `${HEROES[id].kind}. ${HEROES[id].title}`, hero: id,
    anims: [["idle", "Idle"], ["run", "Run"], ...HEROES[id].skills.map((s): Anim => [s, spellOf(s)?.name ?? s]), ["roll", "Roll"], ["fallen", "Fallen"]],
  });
  for (const land of LANDS) for (const [part, name] of Object.entries(PARTS)) out.push({ key: `wall:${land.kit}.${part}`, tab: "Walls", group: land.name, land: land.id, name, say: land.name, anims: [], wall: { kit: land.kit, part } });
  return out;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class Viewer {
  readonly items = everything();
  on = false;
  pick = this.items[0];
  anim = "idle";
  /** Goes round by itself; below half its health; a hero beside it; marks and blasts; pixels as large as in play. */
  opts = { turn: true, wound: false, scale: false, effects: true, chunky: false };
  speed = 0;
  yaw = FACING;
  pitch = PITCH;
  zoom = 1;
  private tab: Tab = "Bosses";
  private t = 0;
  private lapse = 0;
  /** Seconds it has stood about since its last move. */
  private idle = 0;
  private boss: Boss | null = null;
  private foe: Foe | null = null;
  private wall: THREE.Mesh | null = null;
  private hero = new Hero(3, "ren", QUIET);
  private mate = new Hero(2, "ren", QUIET);
  private mid = { x: 0, z: 0 };
  /** How much room it takes; not known until its model is here. */
  private room: { high: number; wide: number } | null = null;
  /** What the panels leave, in pixels from the top and bottom. */
  private edges: { top: number; foot: number } | null = null;
  private was: { lead: Boss; lock: number; call: Game["lair"]["call"]; begun: Game["lair"]["begun"] } | null = null;
  private fingers = new Map<number, [number, number]>();
  private gap = 0;

  constructor(private n: Needs) {
    // Drag to turn it, wheel or pinch to come closer.
    const onIt = (e: Event) => { const el = e.target as HTMLElement; return this.on && !!el.closest?.(".models") && !el.closest("aside, footer"); };
    addEventListener("pointerdown", (e) => { if (onIt(e)) this.fingers.set(e.pointerId, [e.clientX, e.clientY]), (this.gap = 0); });
    addEventListener("pointermove", (e) => {
      const from = this.fingers.get(e.pointerId);
      if (!from) return;
      const dx = e.clientX - from[0], dy = e.clientY - from[1];
      this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.fingers.size === 1) {
        if (this.opts.turn && Math.hypot(dx, dy) > 1) (this.opts.turn = false), this.redraw();
        this.yaw -= dx * 0.009;
        this.pitch = Math.min(1.45, Math.max(0.12, this.pitch + dy * 0.006));
      } else {
        const [a, b] = [...this.fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (this.gap) this.closer(d / this.gap);
        this.gap = d;
      }
    });
    for (const up of ["pointerup", "pointercancel"] as const) addEventListener(up, (e) => { this.fingers.delete(e.pointerId); this.gap = 0; });
    addEventListener("wheel", (e) => { if (onIt(e)) this.closer(Math.exp(-e.deltaY * 0.0012)); }, { passive: true });
    addEventListener("resize", () => { this.edges = null; });
  }
  private closer(by: number): void { this.zoom = Math.min(6, Math.max(0.35, this.zoom * by)); }

  // ---- the page ----

  page(): string {
    const { pick, opts } = this, btn = (v: string, text: string, on: boolean) => `<button type="button" data-act="model" data-v="${esc(v)}" class="${on ? "on" : ""}" aria-pressed="${on}">${esc(text)}</button>`;
    let rows = "", group = "";
    for (const i of this.items) {
      if (i.tab !== this.tab) continue;
      if (i.group !== group) rows += `<h3>${(group = i.group)}</h3>`;
      rows += btn(`pick ${i.key}`, i.boss ? i.name.split(",")[0] : i.name, i === pick);
    }
    return `<section class="models"><aside><div class="vt"><b>Models</b><button type="button" data-act="go" data-v="title" data-first>Back</button></div><div class="tabs">${TABS.map((t) => btn(`tab ${t}`, t, t === this.tab)).join("")}</div><div class="vl">${rows}</div></aside>
      <div class="vn sh"><h2>${esc(pick.name)}</h2><p>${esc(pick.say)}</p></div>
      <footer>${pick.anims.length ? `<div class="va">${pick.anims.map(([v, t]) => btn(`anim ${v}`, t, v === this.anim)).join("")}</div>` : ""}<div class="vo">${btn("turn", "Turntable", opts.turn)}${pick.boss && pick.boss !== "titan" ? btn("wound", "Below half health", opts.wound) : ""}${pick.boss ? btn("effects", "Effects", opts.effects) : ""}${btn("scale", "Hero for scale", opts.scale)}${btn("chunky", "In-game pixels", opts.chunky)}${btn("speed", `Speed: ${SPEEDS[this.speed][1]}`, this.speed > 0)}${btn("reset", "Reset view", false)}</div></footer></section>`;
  }
  /** Something on the page was pressed. */
  press(what: string): void {
    const [verb, ...rest] = what.split(" "), of = rest.join(" ");
    this.n.sound.play(verb === "pick" || verb === "anim" ? "choose" : "tick");
    if (verb === "tab") {
      this.tab = of as Tab;
      if (this.pick.tab !== of) this.choose(this.items.find((i) => i.tab === of)!);
      document.querySelector(".vl")?.scrollTo(0, 0);
    } else if (verb === "pick") this.choose(this.items.find((i) => i.key === of) ?? this.pick);
    else if (verb === "anim") this.play(of);
    else if (verb === "speed") this.speed = (this.speed + 1) % SPEEDS.length;
    else if (verb === "reset") Object.assign(this, { yaw: FACING, pitch: PITCH, zoom: 1 }), (this.opts.turn = false);
    else if (verb in this.opts) {
      const k = verb as keyof Viewer["opts"];
      this.opts[k] = !this.opts[k];
      if (k === "wound") this.wound();
      if (k === "effects" && !this.opts.effects) this.n.g.danger.clear();
    }
    this.redraw();
  }
  private redraw(): void {
    const down = document.querySelector(".vl")?.scrollTop ?? 0, along = document.querySelector(".va")?.scrollLeft ?? 0;
    this.n.screens.draw();
    document.querySelector(".vl")?.scrollTo(0, down);
    document.querySelector(".va")?.scrollTo(along, 0);
    this.edges = null;
  }

  // ---- what is on show ----

  private wipe(): void {
    const { danger, world, stage } = this.n.g;
    danger.clear();
    world.pools.clear();
    world.spikes.clear();
    world.cards.clear();
    for (const d of stage.ground.uDecal.value) d.set(0, 0, 0, 0);
  }
  private drop(): void {
    if (this.boss) (this.boss.led = null), this.boss.reset(), this.boss.draw(), (this.boss = null);
    this.foe = null;
    if (this.wall) this.wall.visible = false;
    this.wipe();
  }
  choose(i: Shown): void {
    const { g } = this.n;
    this.drop();
    Object.assign(this, { pick: i, anim: "idle", t: 0, zoom: 1, yaw: FACING, mid: { x: 0, z: 0 }, room: null });
    g.land.bare(i.land, !i.foe && !i.hero);
    if (i.boss) this.raise(true);
    else if (i.foe) {
      this.foe = g.horde.model(i.foe);
      this.room = { high: 2.3 * this.foe.size, wide: 2 * this.foe.size };
    } else if (i.hero) {
      this.hero.reset(0, 0);
      this.play("idle");
      this.room = { high: 2.9, wide: 2.6 };
    } else if (i.wall) {
      const { kit, part } = i.wall;
      void send(kit).then(() => { if (this.on && this.pick === i) this.stand(forged(kit)![part][0].shape); }, () => {});
    }
  }
  /** A piece of wall, on its own. */
  private stand(shape: THREE.BufferGeometry): void {
    if (!this.wall) {
      const { stage } = this.n.g, lit = forgedStuff(stage, finish());
      this.wall = new THREE.Mesh(shape, lit);
      stage.scene.add(this.wall);
      stage.casters.push({ mesh: this.wall, lit, depth: forgedShade() });
    }
    this.wall.geometry = shape;
    this.wall.visible = true;
    this.wall.rotation.set(0, FACING, 0);
    shape.computeBoundingBox();
    const { min, max } = shape.boundingBox!;
    this.room = { high: max.y, wide: Math.hypot(max.x - min.x, max.z - min.z) };
  }
  /** Bring a boss on, with or without its entrance. */
  private raise(ready: boolean): void {
    const { g } = this.n, id = this.pick.boss!;
    this.wipe();
    this.mid = { x: 0, z: 0 };
    const b = (this.boss = g.bossOf(id));
    b.reset();
    b.rise(0, 0, this.yaw, 1e6);
    // It looks straight ahead, or walks in a wide circle.
    b.led = () => {
      const walks = this.anim === "walk", far = walks ? 18 : id === "titan" ? 10 : b.girth + 2, a = b.yaw + (walks ? 0.05 : 0);
      return { p: new THREE.Vector3(b.at.x + Math.sin(a) * far, 0, b.at.y + Math.cos(a) * far), alive: true, mine: false, hurt() {}, near: () => "missed", dodged() {} } as unknown as ReturnType<NonNullable<Boss["led"]>>;
    };
    this.wound();
    if (ready) b.settle();
    this.wipe();
    this.idle = 0;
  }
  private wound(): void { if (this.boss && this.pick.boss !== "titan") this.boss.hp = this.boss.most * (this.opts.wound ? 0.4 : 1); }

  play(anim: string): void {
    this.anim = anim;
    this.t = this.idle = 0;
    const { boss, hero } = this.pick;
    if (boss) {
      if (anim === "arrive") return this.raise(false);
      if (!this.boss?.there || anim === "die") this.raise(true);
      if (anim === "die") return this.boss!.slay();
      this.boss!.settle();
      if (anim !== "idle" && anim !== "walk") this.strike();
    } else if (hero) {
      const { skills } = HEROES[hero];
      this.hero.become(hero, skills.includes(anim as SpellId) ? (anim as SpellId) : skills[0]);
      Object.assign(this.hero, { alive: anim !== "fallen", swing: 0, walk: 0 });
    }
  }
  private strike(): void {
    const b = this.boss!, { danger } = this.n.g;
    danger.clear();
    if (Math.hypot(b.at.x, b.at.y) > 12) b.at.set(0, 0), (this.mid = { x: 0, z: 0 });
    const { x, y: z } = b.at, m: Moved = { move: this.anim, x, z, tx: x + Math.sin(b.yaw) * 18, tz: z + Math.cos(b.yaw) * 18, yaw: b.yaw, seed: Math.floor(Math.random() * 1e6) };
    b.play(m);
    this.idle = 0;
  }

  // ---- coming and going ----

  private enter(): void {
    const { g } = this.n, { lair } = g;
    this.on = true;
    this.was = { lead: g.world.boss, lock: g.settings.lock, call: lair.call, begun: lair.begun };
    // Nobody comes when they call, and nobody is told.
    lair.call = () => {};
    lair.begun = () => {};
    document.body.classList.add("viewing");
    this.choose(this.pick);
    this.redraw();
  }
  private leave(): void {
    const { g, session, muster } = this.n, was = this.was!;
    this.on = false;
    this.drop();
    Object.assign(g.lair, { call: was.call, begun: was.begun });
    g.settings.lock = was.lock;
    g.look.angle = FACING;
    delete g.look.y;
    delete g.look.pitch;
    document.body.classList.remove("viewing");
    // A fight that a friend has begun has dressed the stage for itself.
    if (session.party.phase === "lobby") muster(true);
  }

  /** Returns whether it has the stage. */
  step(real: number): boolean {
    const { g, session, screens, sound } = this.n, wanted = session.party.phase === "lobby" && screens.view === "models" && !screens.over;
    if (wanted !== this.on) wanted ? this.enter() : this.leave();
    if (!this.on) return false;
    session.step(real, false);
    session.think(real);
    const { world, stage, look, marks } = g, dt = real * SPEEDS[this.speed][0], { anim, pick, boss, foe, hero, mate } = this;
    this.t += dt;
    this.lapse = dt;
    stage.motion.clock += dt;
    world.debris.chunks.count = 0;
    world.props.begin();
    world.cards.begin(dt);
    world.ribbons.begin(look.angle);
    world.pools.step(dt);
    if (boss) {
      if (this.opts.effects) g.danger.step(dt, []);
      else g.danger.clear();
      boss.step(dt, []);
      if (boss.idle && anim !== "idle" && anim !== "walk" && anim !== "die" && (this.idle += dt) > (anim === "arrive" ? 1.6 : 0.9)) anim === "arrive" ? this.raise(false) : this.strike();
      if (anim === "die" && this.t > 5.5) this.play("die");
    }
    if (foe) {
      const { kind } = foe, beat = this.t % (kind.time + 0.7);
      foe.q.setFromAxisAngle(UP, FACING);
      if (anim === "run") foe.phase += (dt * kind.speed) / kind.stride;
      foe.walk = anim === "run" ? 1 : 0;
      foe.state = anim === "flail" ? "thrown" : "up";
      foe.p.y = anim === "flail" ? 1.2 * foe.size : 0;
      foe.attack = anim === "attack" && beat < kind.time ? beat : 0;
    }
    if (pick.hero) {
      hero.step(dt, 0, 0, FACING);
      hero.p.set(0, 0, 0);
      const spell = spellOf(anim), roll = this.t % 0.75;
      Object.assign(hero, { grace: 0, yaw: FACING, spraying: !!spell, alive: anim !== "fallen", pose: armOf(anim)?.pose ?? "punch", roll: anim === "roll" ? { t: roll > 0.42 ? 0.01 : roll, dx: 0, dz: 1, x: 0, z: 0 } : null });
      hero.trot(anim === "run" ? dt * 1.15 : null);
    }
    if (this.opts.scale) {
      const d = (this.room?.wide ?? 10) * 0.5 + 2, a = look.angle;
      mate.step(dt, 0, 0, a);
      mate.p.set(this.mid.x + Math.cos(a) * d, 0, this.mid.z - Math.sin(a) * d);
      Object.assign(mate, { yaw: a, grace: 0 });
    }
    world.arcs.step(dt, world.ribbons);
    world.spikes.step(dt);
    world.debris.step(dt);
    world.cards.end(dt);
    world.ribbons.end();
    world.debris.chunks.flush();
    world.props.end();
    marks.uAim.value.w = 0;
    for (const s of marks.uStorm.value) s.w = 0;
    for (const h of marks.uHero.value) h.set(0, 0, -99);
    g.ripple(dt);
    stage.motion.shake = Math.max(0, Math.min(0.6, stage.motion.shake) - dt * 2.6);
    if (this.opts.turn && !this.fingers.size) this.yaw += real * 0.35;
    this.aim(real);
    Object.assign(sound.ear, { ...this.mid, angle: this.yaw });
    return true;
  }
  /** Frame it in the space that the panels leave. */
  private aim(real: number): void {
    const { g } = this.n, { look, stage, settings } = g, el = stage.renderer.domElement, W = el.clientWidth, H = el.clientHeight, wide = W > 760, k = Math.min(1, real * 7), { boss, mid, yaw: a, pitch: q } = this;
    this.edges ??= { top: wide ? 80 : (document.querySelector(".vn")?.getBoundingClientRect().bottom ?? 60), foot: (document.querySelector(".models footer")?.getBoundingClientRect().height ?? 120) + (wide ? 0 : H * 0.27) };
    const { top, foot } = this.edges, left = wide ? 300 : 0, { high, wide: across } = this.room ?? { high: 20, wide: 20 }, broad = across + (this.opts.scale ? 4.5 : 0);
    const tallest = Math.max(high, high * Math.cos(PITCH) + broad * 0.6 * Math.sin(PITCH)), span = Math.max((tallest * 1.08 * H) / (H - top - foot), (broad * 1.08 * H) / (W - left), 3) / this.zoom;
    if (boss) (mid.x += (boss.at.x - mid.x) * k), (mid.z += (boss.at.y - mid.z) * k);
    const unit = span / H, dx = (-left / 2) * unit, dy = ((top - foot) / 2) * unit;
    Object.assign(look, {
      angle: a, pitch: q, zoom: Math.max(60, (52 * el.height) / el.width) / span,
      x: mid.x + Math.cos(a) * dx - Math.sin(a) * Math.sin(q) * dy, z: mid.z - Math.sin(a) * dx - Math.cos(a) * Math.sin(q) * dy, y: high * 0.46 + Math.cos(q) * dy,
    });
    settings.lock = this.opts.chunky ? this.was!.lock : 99;
  }
  draw(): boolean {
    if (!this.on) return false;
    const { g } = this.n, { stage, art, horde } = g, { boss, hero, mate, foe, pick } = this;
    view.left.value = 0;
    for (const v of view.see.value) v.set(0, -9, 0, 1);
    stage.render(() => {
      art.begin();
      if (pick.hero) hero.draw(art);
      if (this.opts.scale) mate.draw(art);
      art.end();
      horde.drawOnly(foe, this.anim === "guard", this.lapse);
      boss?.draw();
    });
    this.room ??= boss?.extent() ?? null;
    return true;
  }
}
