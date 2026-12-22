// The elementalist demo: open /elementalist.html on the dev server. Five elements with three skills each, switched at any
// time so that one can prime what another sets off, against five waves of soldiers and a titan, drawn on the same stage as the test scene. `?manual` stops the clock for tools that
// step it themselves, through window.__game.

import * as THREE from "three";
import { Sight } from "../army";
import { Instances, broadleafModel, coniferModel, hex, rng, rockModel, tuftModel, type RGB } from "../models";
import * as GL from "../shaders";
import type { UnitType } from "../soldiers";
import { PITCH, calm, createStage, u } from "../stage";
import { Air } from "./air";
import { Earth } from "./earth";
import { Combos } from "./combos";
import { Arcs, Cards, Debris, Pools, Ribbons, Spikes } from "./effects";
import { Fire } from "./fire";
import { FLAME, SPARK, SPLASH, VAPOUR } from "./gl";
import { ACTS, ELEMENTS, Hero, TALL, type ElementId } from "./hero";
import { Horde, still } from "./horde";
import { Hud } from "./hud";
import { Lightning } from "./lightning";
import { GIRTH, Titan } from "./titan";
import { Water } from "./water";
import type { Element, World } from "./world";

const params = new URLSearchParams(location.search), manual = params.has("manual");
const canvas = document.getElementById("view") as HTMLCanvasElement;
if (!document.createElement("canvas").getContext("webgl2")) document.getElementById("say")!.textContent = "This demo needs WebGL 2, which this browser has turned off or does not have.";

// ---- the stage ----

const YARD = new THREE.Vector2(0, -14);
/** The hero stays within this of the middle; the woods begin a little beyond. */
const FIELD = 56;
const START = { x: 0, z: 16 };
const vec4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
const marks = {
  uPoolLine: u(vec4s(GL.MAX_POOLS)), uPoolLook: u(vec4s(GL.MAX_POOLS)), uStorm: u(new THREE.Vector4()),
  uAim: u(new THREE.Vector4()), uInk: u(new THREE.Vector3(1, 1, 1)), uHero: u(new THREE.Vector3(0, 0, 0.9)), uSweepAt: u(new THREE.Vector2()), uSweep: u(new THREE.Vector4()),
};
const settings = { pixels: 0, lock: 2, outlines: true };
/** What the player has scrolled to, and how far the titan pushes the camera back. */
let zoom = 1.3, wide = 1;
const look = { x: START.x, z: START.z, angle: 0.42, zoom };
const stage = createStage(canvas, YARD, settings, look, { groundVert: GL.earthVert, groundFrag: GL.earthFrag, ground: marks });
const { motion } = stage;

const rand = rng(2024);
const spun = () => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.28);
const WHITE: RGB = [1, 1, 1];
(function scenery() {
  const conifers = stage.addModel(new Instances(coniferModel(), 420)), oaks = stage.addModel(new Instances(broadleafModel(false), 200)), birches = stage.addModel(new Instances(broadleafModel(true), 160));
  const rocks = stage.addModel(new Instances(rockModel(), 120), { outline: 1 }), tufts = stage.addModel(new Instances(tuftModel(), 6000), { flat: true, shadow: false });
  const biome = stage.paint("Grass");
  for (let i = 0; i < 1500; i++) {
    const a = rand() * 6.283, r = FIELD + 9 + Math.sqrt(rand()) * 72, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (Math.sin(x * 0.075 + 1.3) + Math.sin(z * 0.09 - 0.4) + Math.sin((x + z) * 0.05) < -0.5) continue;
    const kind = Math.sin(x * 0.045 - z * 0.03) > -0.1 ? conifers : rand() < 0.6 ? oaks : birches;
    kind.put({ x, y: 0, z }, 0.8 + rand() * 0.55, spun(), WHITE, 0, rand());
  }
  for (let i = 0; i < 60; i++) {
    const a = rand() * 6.283, r = FIELD - 4 + rand() * 50, x = Math.sin(a) * r, z = Math.cos(a) * r;
    for (let k = 0; k < 1 + rand() * 3; k++) rocks.put({ x: x + (rand() - 0.5) * 4, y: 0, z: z + (rand() - 0.5) * 4 }, 0.5 + rand() * 1.1, spun(), hex(biome.rock), 0, rand());
  }
  for (let i = 0; i < 6000; i++) {
    const x = (rand() - 0.5) * 230, z = (rand() - 0.5) * 230;
    if (Math.hypot(x - YARD.x, z - YARD.y) > 13) tufts.put({ x, y: 0, z }, 0.7 + rand() * 0.6, spun(), hex(biome.tuft[tufts.count % 3]), 0, rand());
  }
  for (const k of [conifers, oaks, birches, rocks, tufts]) k.flush();
})();

const debris = new Debris(stage), cards = new Cards(stage), ribbons = new Ribbons(stage), pools = new Pools(stage);
const horde = new Horde(stage, debris, 700), hero = new Hero(stage), titan = new Titan(stage, debris);
/** The spot on the ground under the pointer. */
const aim = new THREE.Vector3();
let ring = 9, scar = 0;
const world: World = {
  stage, horde, titan, hero, debris, cards, ribbons, pools, arcs: new Arcs(), spikes: new Spikes(stage), combos: null!, rand, aim,
  shake: (n) => { motion.shake = Math.max(motion.shake, n); },
  ring: (x, z, r) => { stage.ground.uRing.value.set(x, z, r, 1); ring = 0; },
  crater: (x, z, r) => { stage.ground.uDecal.value[scar++ % GL.MAX_DECALS].set(x, z, r, 1); },
  caught: (n, how) => { if (n > 4) hud.caught(`${n} ${how}`); },
  flash: () => { if (!calm) hud.flash(); },
};
const combos = (world.combos = new Combos(world));
const elements: Record<ElementId, Element> = { earth: new Earth(world), fire: new Fire(world), water: new Water(world), lightning: new Lightning(world), air: new Air(world) };
let mine: Element = elements.earth;

// ---- the fight ----

/** Who comes in each wave, and from how many sides. */
const WAVES: { name: string; say: string; sides: number; who: Partial<Record<UnitType, number>> }[] = [
  { name: "Wave 1", say: "150 swords", sides: 1, who: { sword: 150 } },
  { name: "Wave 2", say: "300 soldiers, from two sides", sides: 2, who: { sword: 160, pike: 100, archer: 40 } },
  { name: "Wave 3", say: "450 soldiers. Mages among them", sides: 3, who: { sword: 210, pike: 140, archer: 60, mage: 40 } },
  { name: "Wave 4", say: "650 soldiers. You are surrounded", sides: 5, who: { sword: 300, pike: 210, archer: 80, mage: 60 } },
  { name: "The stone titan", say: "And 400 to die for it", sides: 4, who: { sword: 190, pike: 130, archer: 50, mage: 30 } },
];
type State = "ready" | "play" | "paused" | "over";
let state: State = "ready", wave = 0, size = 1, breather = 0, ending = 0, more = 0;

/** Bring a wave on in blocks, out of sight unless it is to be seen waiting. */
function muster(n: number, who = WAVES[n].who, sides = WAVES[n].sides, off = n ? 50 : 27): void {
  const ahead = n ? Math.atan2(-hero.p.x, -hero.p.z) + (Math.hypot(hero.p.x, hero.p.z) < 12 ? rand() * 6 : 0) : Math.PI + look.angle * 0.4;
  let block = 0;
  for (const [type, all] of Object.entries(who) as [UnitType, number][]) for (let left = all; left > 0; left -= 25, block++) {
    const side = block % sides, row = Math.floor(block / sides), a = ahead + (side - (sides - 1) / 2) * (Math.PI * 2 / Math.max(3, sides)), file = row % 3 - 1, back = off + Math.floor(row / 3) * 9;
    const x = hero.p.x + Math.sin(a) * back + Math.cos(a) * file * 9.5, z = hero.p.z + Math.cos(a) * back - Math.sin(a) * file * 9.5;
    horde.spawn(type, Math.min(25, left), x, z, a + Math.PI);
  }
  size = Math.max(1, horde.standing);
}

function begin(): void {
  horde.clear();
  titan.reset();
  pools.clear();
  for (const e of ELEMENTS) elements[e].reset(), (wait[e].first = wait[e].second = 0);
  combos.reset();
  hero.reset(START.x, START.z);
  Object.assign(look, { x: START.x, z: START.z });
  for (const d of stage.ground.uDecal.value) d.set(0, 0, 0, 0);
  casting = null;
  wave = 0;
  breather = ending = 0;
  horde.block = null;
  horde.charging = false;
  muster(0);
}
function next(): void {
  wave++;
  hero.hp = Math.min(hero.most, hero.hp + 90);
  muster(wave);
  hud.call(WAVES[wave].name, WAVES[wave].say, 3.2);
  if (wave === WAVES.length - 1) {
    const a = Math.atan2(-hero.p.x, -hero.p.z) || Math.PI, x = hero.p.x + Math.sin(a) * 29, z = hero.p.z + Math.cos(a) * 29;
    titan.rise(x, z, a + Math.PI);
    more = 14;
  }
}

// ---- skills ----

type Big = "first" | "second";
/** Seconds until each can be used again. Every element keeps its own. */
const wait = Object.fromEntries(ELEMENTS.map((e) => [e, { first: 0, second: 0 }])) as Record<ElementId, Record<Big, number>>;
/** Where the skill being cast will land. */
const mark = { x: 0, z: 0 };

/** The last skill asked for, kept a moment so that a press during another skill still counts. */
let asked: { slot: Big; of: ElementId; left: number } | null = null;
const ask = (slot: Big) => { if (state === "play") asked = { slot, of: mine.id, left: 0.65 }; };
function use(slot: Big, of = mine.id): void {
  if (state !== "play" || !hero.alive || hero.act || hero.roll || wait[of][slot] > 0) return;
  const skill = elements[of][slot];
  asked = null;
  hero.act = { move: skill.act, t: 0, done: false };
  casting = { slot, of };
  wait[of][slot] = skill.wait;
  Object.assign(mark, reach(skill.spot?.far ?? 20));
}
/** The skill under way. It stays with its own element, whatever is chosen meanwhile. */
let casting: { slot: Big; of: ElementId } | null = null;

/** A dodge asked for, kept a moment like a skill. */
let dodging = 0;
function dodge(mx: number, mz: number): void {
  const cut = hero.act && !hero.act.done ? casting : null;
  if (!hero.dodge(mx, mz)) return;
  dodging = 0;
  if (cut) wait[cut.of][cut.slot] = 0; // it never went off, so it is not spent
  asked = null;
  burst(7, 4);
}
/** A puff of the hero's own element about the feet. */
function burst(n: number, speed: number): void {
  const { x, z } = hero.p, y = 0.5;
  if (mine.id === "earth") debris.burst(x, y, z, n, speed, "rubble", 0.4, 0.8), debris.burst(x, 0.2, z, n / 2, speed, "dust", 0.5);
  else if (mine.id === "fire") cards.burst(FLAME, x, y, z, n, speed, 0.34, 0.28, { grow: 0.4, drag: 3, fall: -5 }, 0.5);
  else if (mine.id === "water") cards.burst(SPLASH, x, y, z, n, speed * 1.4, 0.4, 0.4, { fall: 18 }, 0.4);
  else if (mine.id === "lightning") {
    cards.burst(SPARK, x, y + 0.5, z, n, speed * 2, 0.16, 0.35, { tint: [1, 0.86, 0.3], fall: 10 });
    for (let i = 0; i < n / 4; i++) { const a = rand() * 6.283; world.arcs.add({ x, y: 1, z }, { x: x + Math.sin(a) * 2.2, y: 0.1, z: z + Math.cos(a) * 2.2 }, 0.3, 0.3, 0.1); }
  } else cards.burst(VAPOUR, x, y, z, n, speed * 1.6, 0.45, 0.4, { grow: 1, drag: 3, see: 1 }, 0.4);
}

/** The pointer's spot, or as near to it as a skill can reach. */
function reach(far: number): { x: number; z: number } {
  const x = aim.x - hero.p.x, z = aim.z - hero.p.z, k = Math.min(1, far / (Math.hypot(x, z) || 1));
  const at = { x: hero.p.x + x * k, z: hero.p.z + z * k };
  // Not underneath the titan, where nobody would see it, but against the side of it that faces the camera.
  const s = Math.sin(look.angle), c = Math.cos(look.angle), tx = at.x - titan.at.x, tz = at.z - titan.at.y, front = tx * s + tz * c, side = tx * c - tz * s;
  const edge = titan.there ? Math.sqrt(Math.max(0, 49 - side * side)) : 0;
  if (Math.hypot(tx, tz) < 7 && titan.there) at.x += s * (edge - front), at.z += c * (edge - front);
  return at;
}

function choose(id: ElementId): void {
  if (mine.id === id && dressed) return;
  mine = elements[id];
  hero.element = id;
  if (state === "play") burst(14, 6);
  dressed = true;
  hero.steady = mine.held.steady;
  marks.uInk.value.set(...hex(mine.ink));
  hud.dress(id);
  try { localStorage.setItem(CHOSEN, id); } catch { /* not kept */ }
}
const CHOSEN = "elementalist";
let dressed = false;

// ---- controls ----

const keys = new Set<string>();
const mouse = { x: 0, y: 0, left: false };
const hud = new Hud(elements, () => {
  if (state === "over") begin();
  state = "play";
  if (!horde.charging) hud.call(WAVES[0].name, WAVES[0].say);
  horde.charging = true;
  hud.shut();
  hud.playing(true);
}, choose, () => book());
combos.tune = () => hud.tuning.combo;
combos.told = (row, by, f) => hud.combo(row, by, f ? { x: f.p.x, y: f.p.y + 2.6, z: f.p.z } : null);
function pause(): void {
  if (state !== "play") return;
  state = "paused";
  letGo();
  hud.menu("Paused", "The army will wait.", "Carry on");
}
/** The table of combos, over whatever is going on. The fight waits meanwhile. */
function book(): void {
  if (!hud.reading && state === "play") (state = "paused"), (fromPlay = true), letGo();
  else if (hud.reading && fromPlay) (state = "play"), (fromPlay = false);
  hud.book(!hud.reading);
}
let fromPlay = false;
const letGo = () => { keys.clear(); mouse.left = false; };
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if ((state === "play" || hud.reading) && [" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
  if (e.repeat && k === "c") return;
  if (k === "c" || (k === "escape" && hud.reading)) return book();
  if (hud.reading) return;
  if (k === "escape") return state === "paused" ? document.getElementById("go")!.click() : pause();
  if (e.repeat) return;
  if (k === "t") hud.fold();
  const digit = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
  if (digit && state !== "over") choose(ELEMENTS[Number(digit[1]) - 1]);
  if (k === " " && state === "play") dodging = 0.3;
  if (k === "q") ask("first");
  if (k === "e" || k === "f") ask("second");
  keys.add(k);
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => { letGo(); if (!manual) pause(); });
addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener("pointerdown", (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  if (e.button === 0) mouse.left = true;
  if (e.button === 2) ask("second");
});
addEventListener("pointerup", (e) => { if (e.button === 0) mouse.left = false; });
// With one button held, the browser reports a second as a move.
canvas.addEventListener("mousedown", (e) => { if (e.button === 2) ask("second"); });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom = Math.min(4, Math.max(0.75, zoom * Math.exp(-e.deltaY * 0.0012))); }, { passive: false });

// The camera looks at a point 4 above the ground, so that is the middle of the screen.
/** The spot on the ground under the pointer. */
function point(): void {
  const h = Math.max(1, canvas.clientHeight), k = stage.span() / h, right = (mouse.x - canvas.clientWidth / 2) * k, up = (h / 2 - mouse.y) * k;
  const s = Math.sin(look.angle), c = Math.cos(look.angle), away = (up + 4 * Math.cos(PITCH)) / Math.sin(PITCH);
  aim.set(look.x + right * c - away * s, 0, look.z - right * s - away * c);
}

/** Where on the screen a point in the world is. */
function onScreen(x: number, y: number, z: number): { x: number; y: number } {
  const s = Math.sin(look.angle), c = Math.cos(look.angle), dx = x - look.x, dz = z - look.z, k = stage.span() / Math.max(1, canvas.clientHeight);
  return { x: canvas.clientWidth / 2 + (dx * c - dz * s) / k, y: canvas.clientHeight / 2 + ((dx * s + dz * c) * Math.sin(PITCH) - (y - 4) * Math.cos(PITCH)) / k };
}

// ---- run ----

let titanWas = false;
function step(dt: number): void {
  motion.clock += dt;
  if (state === "ready") {
    // Before the fight: the hero in front, looking out at the player, and the army beyond.
    look.angle = 0.42 + Math.sin(motion.clock * 0.12) * 0.22;
    const s = Math.sin(look.angle), c = Math.cos(look.angle), aside = innerWidth < 820 ? 0 : -3.4 * Math.min(1.6, innerWidth / innerHeight);
    look.x = START.x + aside * 0.8 * c - 5 * s;
    look.z = START.z - aside * 0.8 * s - 5 * c;
    look.zoom = 2.1;
  }
  const on = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0);
  let mx = 0, mz = 0;
  if (state === "play") {
    look.angle += (on("x") - on("z")) * dt * 1.8;
    const s = Math.sin(look.angle), c = Math.cos(look.angle), rx = on("d", "arrowright") - on("a", "arrowleft"), ry = on("w", "arrowup") - on("s", "arrowdown"), l = Math.hypot(rx, ry) || 1;
    mx = (rx * c - ry * s) / l;
    mz = (-rx * s - ry * c) / l;
    point();
    if (dodging > 0) dodge(mx, mz), (dodging -= dt);
    hero.spraying = hero.alive && !hero.act && !hero.roll && mouse.left;
    if (on("q")) ask("first");
    if (on("e", "f")) ask("second");
    if (asked) use(asked.slot, asked.of);
    if (asked && (asked.left -= dt) <= 0) asked = null;
  } else hero.spraying = false;
  for (const e of ELEMENTS) (wait[e].first = Math.max(0, wait[e].first - dt)), (wait[e].second = Math.max(0, wait[e].second - dt));

  hero.step(dt, mx, mz, state === "ready" ? look.angle - 0.75 : Math.atan2(aim.x - hero.p.x, aim.z - hero.p.z));
  if (state === "ready") hero.yaw = look.angle - 0.75;
  keepIn();
  // A circle where the pointer is shows what a skill cast there would catch.
  const ax = aim.x - hero.p.x, az = aim.z - hero.p.z, slot = mine.first.spot ? "first" : "second", { spot, id } = mine[slot], land = reach(spot!.far);
  marks.uAim.value.set(land.x, land.z, spot!.r(hud.tuning[id].area), state === "play" && hero.alive ? (wait[mine.id][slot] > 0 ? 0.22 : 0.8) : 0);
  marks.uHero.value.set(hero.p.x, hero.p.z, hero.alive ? 0.95 : -9);

  debris.chunks.count = 0;
  cards.begin(dt);
  ribbons.begin(look.angle);
  if (hero.act && !hero.act.done && hero.act.t >= ACTS[hero.act.move].at) {
    hero.act.done = true;
    const skill = elements[casting!.of][casting!.slot], { area, damage } = hud.tuning[skill.id];
    skill.cast(mark, hero.yaw, area, damage);
  }
  const { area, damage } = hud.tuning[mine.held.id];
  mine.held.hold(dt, hero.spraying, area, damage);
  for (const e of ELEMENTS) elements[e].step(dt);
  combos.step(dt);
  if (hero.roll) tumble(dt);
  pools.step(dt);
  if (state !== "ready" || !horde.charging) horde.step(dt, hero);
  titan.step(dt, hero, horde);
  horde.block = titan.there && titan.doing !== "rising" ? { x: titan.at.x, z: titan.at.y, r: GIRTH + 0.5 } : null;
  world.arcs.step(dt, ribbons);
  world.spikes.step(dt);
  debris.step(dt);
  cards.end(dt);
  ribbons.end();
  debris.chunks.flush();
  if (state === "play") progress(dt);

  if (state !== "ready") {
    // Follow the hero, leaning a little towards the pointer.
    const boss = titan.doing !== "gone" && state === "play", lead = hero.alive ? 0.12 : 0, k = 1 - Math.exp(-dt * (boss ? 4 : 7));
    let tx = Math.max(-26, Math.min(26, ax)) * lead, tz = Math.max(-26, Math.min(26, az)) * lead;
    if (boss) { // keep the titan in the picture too, and stand further back
      const x = titan.at.x - hero.p.x, z = titan.at.y - hero.p.z, d = Math.hypot(x, z) || 1, share = Math.min(13, d * 0.42) / d;
      tx = tx * 0.4 + x * share;
      tz = tz * 0.4 + z * share;
    }
    look.x += (hero.p.x + tx - look.x) * k;
    look.z += (hero.p.z + tz - look.z) * k;
    wide += ((boss ? 0.8 : 1) - wide) * (1 - Math.exp(-dt * 1.5));
    look.zoom += (zoom * wide - look.zoom) * (1 - Math.exp(-dt * 9));
  }
  ring += dt;
  stage.ground.uRing.value.z += dt * 24;
  stage.ground.uRing.value.w = Math.max(0, 1 - ring / 0.45);
  motion.shake = Math.max(0, motion.shake - dt * 2.6);
  const crowded = state === "play" && hero.alive && horde.within(hero.p.x, hero.p.z, 4).length > 5;
  hud.update(dt, {
    here: crowded ? onScreen(hero.p.x, 2.05 * TALL, hero.p.z) : null,
    health: hero.hp / hero.most, hurt: 0.75 - hero.calm * 2, wait, place: onScreen, holding: hero.spraying,
    wave: `Wave ${wave + 1} of ${WAVES.length}`, left: horde.standing / size, kills: horde.kills, titan: titan.there ? titan.hp / titan.most : null, prime: titan.prime,
  });
}

/** The hero, rolling, leaves a trail and shoulders soldiers aside. */
function tumble(dt: number): void {
  const { dx, dz } = hero.roll!;
  if (rand() < dt * 16) burst(2, 2);
  for (const f of horde.within(hero.p.x, hero.p.z, 1.5, 1.2)) {
    if (still(f)) continue;
    const side = (f.p.x - hero.p.x) * dz - (f.p.z - hero.p.z) * dx > 0 ? 1 : -1;
    f.p.x += (dz * side * 9 + dx * 5) * dt;
    f.p.z += (-dx * side * 9 + dz * 5) * dt;
    f.stun = Math.max(f.stun, 0.55);
  }
}

function keepIn(): void {
  const d = Math.hypot(hero.p.x, hero.p.z);
  if (d > FIELD) hero.p.x *= FIELD / d, hero.p.z *= FIELD / d;
  if (!titan.there) return;
  const x = hero.p.x - titan.at.x, z = hero.p.z - titan.at.y, t = Math.hypot(x, z) || 1;
  if (t < GIRTH) hero.p.x += (x / t) * (GIRTH - t), hero.p.z += (z / t) * (GIRTH - t);
}

/** Move the fight along: the next wave, more soldiers for the titan, victory or defeat. */
function progress(dt: number): void {
  const last = wave === WAVES.length - 1, standing = horde.standing;
  if (!hero.alive) {
    if ((ending += dt) > 2.4) {
      state = "over";
      hud.playing(false);
      hud.menu("You fell", `${horde.kills.toLocaleString("en")} soldiers fell first. You reached wave ${wave + 1}.`, "Try again");
    }
    return;
  }
  if (last) {
    if (titan.there) {
      titanWas = true;
      if ((more -= dt) <= 0 && standing < 170) muster(wave, { sword: 75, pike: 50 }, 3), (more = 13);
    } else if (titanWas) {
      titanWas = false;
      hero.safe = true;
      ending = 0.001;
      hud.call("The titan falls", "", 4);
      horde.blast(titan.at.x, titan.at.y, 200, 17, 9999);
    }
    if (ending > 0 && (ending += dt) > 5) {
      state = "over";
      hud.playing(false);
      hud.menu("Victory", `The titan is rubble, and ${horde.kills.toLocaleString("en")} soldiers with it.`, "Play again");
    }
  } else if (!standing) {
    if (!breather) hud.call("Wave cleared", "", 2);
    if ((breather += dt) > 3) (breather = 0), next();
  }
}

const render = () => stage.render(() => {
  hero.draw();
  horde.draw(stage.sight());
});

let kept: string | null = params.get("element");
try { kept ??= localStorage.getItem(CHOSEN); } catch { /* no storage here */ }
begin();
choose(ELEMENTS.find((e) => e === kept) ?? "earth");
step(0.001);
let last = performance.now(), frames = 0, since = last;
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state !== "paused") step(dt);
  render();
  frames++;
  if (now - since > 500) {
    hud.fps(`${Math.round((frames * 1000) / (now - since))} fps, ${horde.foes.length} soldiers`);
    frames = 0;
    since = now;
  }
  requestAnimationFrame(frame);
}
if (manual) render();
else requestAnimationFrame(frame);

(window as unknown as Record<string, unknown>).__game = {
  look, hero, horde, titan, combos, elements, world, keys, mouse, tuning: hud.tuning, use, dodge, hud, next, choose, Sight,
  state: () => ({ state, wave: wave + 1, standing: horde.standing, foes: horde.foes.length, kills: horde.kills, hp: Math.round(hero.hp), titan: [titan.doing, Math.round(titan.hp)], element: mine.id, wait: { ...wait[mine.id] }, found: hud.found.size }),
  zoom: (z: number) => (zoom = z),
  /** Put the pointer over a spot on the ground. */
  aimAt: (x: number, z: number) => Object.assign(mouse, onScreen(x, 0, z)),
  /** Run for a while; `each` is called before every step. */
  step(seconds: number, each?: () => void, draw = true) {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 30) { each?.(); step(1 / 30); }
    if (draw) render();
  },
};
