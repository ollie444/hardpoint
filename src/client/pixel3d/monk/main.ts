// The earthbender demo: open /earthbender.html on the dev server. One monk, three skills, five waves of soldiers and a
// titan, drawn on the same stage as the test scene. `?manual` stops the clock for tools that step it themselves, through
// window.__monk.

import * as THREE from "three";
import { Sight } from "../army";
import { Instances, broadleafModel, chunkModel, coniferModel, hex, rng, rockModel, tuftModel, type RGB } from "../models";
import * as GL from "../shaders";
import type { UnitType } from "../soldiers";
import { PITCH, createStage, u } from "../stage";
import { Debris, Lifts, Mud, WIDEST } from "./earth";
import { Horde, type Foe } from "./horde";
import { Hud, type Skill } from "./hud";
import { Monk, STOMPING, TALL, WAVING } from "./monk";
import { GIRTH, Titan } from "./titan";

const params = new URLSearchParams(location.search), manual = params.has("manual");
const canvas = document.getElementById("view") as HTMLCanvasElement;
if (!document.createElement("canvas").getContext("webgl2")) document.getElementById("say")!.textContent = "This demo needs WebGL 2, which this browser has turned off or does not have.";

// ---- the stage ----

const YARD = new THREE.Vector2(0, -14);
/** The monk stays within this of the middle; the woods begin a little beyond. */
const FIELD = 56;
const START = { x: 0, z: 16 };
const vec4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
const marks = {
  uMudLine: u(vec4s(GL.MAX_MUD)), uMudLook: u(Array.from({ length: GL.MAX_MUD }, () => new THREE.Vector2())),
  uAim: u(new THREE.Vector4()), uHero: u(new THREE.Vector3(0, 0, 0.9)), uSweepAt: u(new THREE.Vector2()), uSweep: u(new THREE.Vector4()),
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

const debris = new Debris(stage), lifts = new Lifts(stage), mud = new Mud(stage, debris);
const horde = new Horde(stage, debris, 700), monk = new Monk(stage), titan = new Titan(stage, debris);
const pebbles = stage.addModel(new Instances(chunkModel(), 500), { outline: 1 });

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
  const ahead = n ? Math.atan2(-monk.p.x, -monk.p.z) + (Math.hypot(monk.p.x, monk.p.z) < 12 ? rand() * 6 : 0) : Math.PI + look.angle * 0.4;
  let block = 0;
  for (const [type, all] of Object.entries(who) as [UnitType, number][]) for (let left = all; left > 0; left -= 25, block++) {
    const side = block % sides, row = Math.floor(block / sides), a = ahead + (side - (sides - 1) / 2) * (Math.PI * 2 / Math.max(3, sides)), file = row % 3 - 1, back = off + Math.floor(row / 3) * 9;
    const x = monk.p.x + Math.sin(a) * back + Math.cos(a) * file * 9.5, z = monk.p.z + Math.cos(a) * back - Math.sin(a) * file * 9.5;
    horde.spawn(type, Math.min(25, left), x, z, a + Math.PI);
  }
  size = Math.max(1, horde.standing);
}

function begin(): void {
  horde.clear();
  titan.reset();
  stones.length = 0;
  monk.reset(START.x, START.z);
  Object.assign(look, { x: START.x, z: START.z });
  for (const d of stage.ground.uDecal.value) d.set(0, 0, 0, 0);
  for (const s of ["stomp", "wave"] as const) wait[s] = 0;
  wave = 0;
  breather = ending = 0;
  horde.block = null;
  horde.charging = false;
  muster(0);
}
function next(): void {
  wave++;
  monk.hp = Math.min(monk.most, monk.hp + 90);
  muster(wave);
  hud.call(WAVES[wave].name, WAVES[wave].say, 3.2);
  if (wave === WAVES.length - 1) {
    const a = Math.atan2(-monk.p.x, -monk.p.z) || Math.PI, x = monk.p.x + Math.sin(a) * 29, z = monk.p.z + Math.cos(a) * 29;
    titan.rise(x, z, a + Math.PI);
    more = 14;
  }
}

// ---- skills ----

const WAITS = { stomp: 2.2, wave: 4.5 };
const wait: Record<Skill, number> = { stomp: 0, spray: 0, wave: 0 };
const STOMP = { r: 5.5, harm: 46, far: 18, titan: 300 };
const SPRAY = { rate: 38, harm: 13, speed: 46, far: 28, splash: 0.95, spread: 0.11, titan: 1 };
const WAVE = { half: 6.5, harm: 18, far: 27, titan: 220 };
interface Stone { p: THREE.Vector3; v: THREE.Vector3; life: number; size: number; big: boolean; turn: THREE.Quaternion }
const stones: Stone[] = [];
const aim = new THREE.Vector3(0, 0, 0), mark = new THREE.Vector2();
let loading = 0, thrown = 0;
const radius = () => Math.min(WIDEST, STOMP.r * hud.tuning.stomp.area);

/** The last skill asked for, kept a moment so that a press during another skill still counts. */
let asked: { skill: "stomp" | "wave"; left: number } | null = null;
const ask = (skill: "stomp" | "wave") => { if (state === "play") asked = { skill, left: 0.65 }; };
function use(skill: "stomp" | "wave"): void {
  if (state !== "play" || !monk.alive || monk.act || wait[skill] > 0) return;
  asked = null;
  monk.act = { move: skill, t: 0, done: false };
  wait[skill] = WAITS[skill];
  if (skill === "stomp") mark.set(marks.uAim.value.x, marks.uAim.value.y);
}

/** Lift the ground, and everyone on it. */
function stomp(): void {
  const r = radius(), { damage } = hud.tuning.stomp, caught = horde.within(mark.x, mark.y, r, 2);
  lifts.raise(mark.x, mark.y, r);
  for (const f of caught) {
    const dx = f.p.x - mark.x, dz = f.p.z - mark.y, out = 1 + rand() * 2.4, d = Math.hypot(dx, dz) || 1;
    horde.hurt(f, STOMP.harm * damage);
    horde.toss(f, (dx / d) * out, 15 + rand() * 6.5 - (d / r) * 3, (dz / d) * out);
  }
  debris.burst(monk.p.x, 0.3, monk.p.z, 8, 7, "dust", 0.8);
  debris.burst(mark.x, 0.5, mark.y, Math.min(60, 16 + r * 3), 7, "rubble", r * 0.9, 1.2);
  for (let i = 0; i < Math.min(40, r * 4); i++) { const a = rand() * 6.283; debris.burst(mark.x + Math.sin(a) * r, 0.3, mark.y + Math.cos(a) * r, 1, 6, "dust", 0.4); }
  stage.ground.uRing.value.set(mark.x, mark.y, r * 0.6, 1);
  ring = 0;
  motion.shake = Math.max(motion.shake, 0.6);
  if (titan.there && Math.hypot(titan.at.x - mark.x, titan.at.y - mark.y) < r + 6.5) titan.hurt(STOMP.titan * damage), titan.rock();
  if (caught.length > 4) hud.caught(`${caught.length} launched`);
}

function shoot(): void {
  const { area } = hud.tuning.spray, s = ++thrown % 2 ? 1 : -1, c = Math.cos(monk.yaw), n = Math.sin(monk.yaw);
  const from = new THREE.Vector3(monk.p.x + n * 1.1 + c * 0.25 * s, 1.95, monk.p.z + c * 1.1 - n * 0.25 * s);
  const base = Math.atan2(aim.x - monk.p.x, aim.z - monk.p.z), a = base + (rand() + rand() - 1) * SPRAY.spread * (0.4 + 0.6 * area);
  const size = (0.42 + rand() * 0.34) * Math.sqrt(area), v = new THREE.Vector3(Math.sin(a), -0.012, Math.cos(a));
  // Stones aimed the titan's way climb to meet its body.
  let big = false;
  if (titan.there) {
    const tx = titan.at.x - monk.p.x, tz = titan.at.y - monk.p.z, d = Math.hypot(tx, tz), ahead = Math.sin(base) * tx + Math.cos(base) * tz;
    if (ahead > 0 && Math.abs(Math.cos(base) * tx - Math.sin(base) * tz) < 7.5 && d < SPRAY.far + 9) (big = true), v.copy(titan.body(rand)).sub(from).normalize();
  }
  stones.push({ p: from, v: v.multiplyScalar(SPRAY.speed), life: (big ? SPRAY.far + 12 : SPRAY.far) / SPRAY.speed, size, big, turn: spun() });
  if (thrown % 3 === 0) debris.burst(monk.p.x, 0.2, monk.p.z, 1, 3, "dust", 1);
}

function flyStones(dt: number): void {
  const { area, damage } = hud.tuning.spray, splash = SPRAY.splash * area;
  pebbles.count = 0;
  for (let i = stones.length - 1; i >= 0; i--) {
    const s = stones[i];
    let spent = (s.life -= dt) <= 0;
    for (let k = 0; k < 2 && !spent; k++) { // two short steps, so none slips through a soldier
      s.p.addScaledVector(s.v, dt / 2);
      const { x, z } = s.p, flat = Math.hypot(s.v.x, s.v.z);
      if (s.big && titan.there && Math.hypot(x - titan.at.x, z - titan.at.y) < 5.2) {
        titan.hurt(SPRAY.harm * SPRAY.titan * damage);
        debris.burst(x, s.p.y, z, 2, 6, "rubble", 0.3, 0.8);
        spent = true;
      } else if (s.p.y < 3.4) {
        const hit = horde.within(x, z, 0.62 + s.size * 0.5, 3.4)[0];
        if (!hit) continue;
        const vx = s.v.x / flat, vz = s.v.z / flat;
        for (const f of splash > 0.7 ? horde.within(hit.p.x, hit.p.z, splash, 3.6) : [hit]) strike(f, SPRAY.harm * damage, vx, vz);
        debris.burst(x, 1.2, z, 2, 5, "rubble", 0.2, 0.7);
        spent = true;
      }
    }
    if (spent) { stones.splice(i, 1); continue; }
    pebbles.put(s.p, s.size, s.turn, STONES[i % 3]);
  }
  // Stones torn from the ground, circling the monk until they are thrown.
  if (monk.spraying) for (let i = 0; i < 6; i++) {
    const a = motion.clock * 5 + (i / 6) * 6.283, k = (motion.clock * 1.7 + i / 6) % 1;
    pebbles.put({ x: monk.p.x + Math.sin(a) * (1.7 - k * 0.5), y: 0.2 + k * 2, z: monk.p.z + Math.cos(a) * (1.7 - k * 0.5) }, 0.3 + 0.22 * k, NO_TURN, STONES[i % 3]);
  }
  pebbles.flush();
}
const STONES = [hex("#b5b1ba"), hex("#908c97"), hex("#a08a72")], NO_TURN = new THREE.Quaternion();
function strike(f: Foe, harm: number, vx: number, vz: number): void {
  const dead = horde.hurt(f, harm);
  if (f.state === "thrown") f.v.set(f.v.x + vx * 3, Math.max(f.v.y, 2.5), f.v.z + vz * 3);
  else if (dead) horde.toss(f, vx * (9 + rand() * 7), 5 + rand() * 6, vz * (9 + rand() * 7));
  else {
    f.stun = 0.2;
    f.p.x += vx * 0.22;
    f.p.z += vz * 0.22;
  }
}

/** Mud waves knock down whoever they reach, once each. */
function sweepMud(): void {
  const { damage } = hud.tuning.wave;
  for (const w of mud.waves) {
    if (!w.mesh.visible) continue;
    for (const f of horde.foes) {
      if (f.state === "down" || f.p.y > 2.4 || w.hit.has(f) || !Mud.on(w, f.p.x, f.p.z)) continue;
      w.hit.add(f);
      horde.hurt(f, WAVE.harm * damage);
      horde.toss(f, w.dx * (8 + rand() * 6) + (rand() - 0.5) * 3, 4 + rand() * 4.5, w.dz * (8 + rand() * 6) + (rand() - 0.5) * 3, 0.7);
      horde.muddy(f);
    }
    if (titan.there && !w.hit.has(titan) && Mud.on(w, titan.at.x, titan.at.y, 5)) w.hit.add(titan), titan.hurt(WAVE.titan * damage), (titan.mud = 4);
    if (w.dist > w.far - 1 && w.hit.size > 4) hud.caught(`${w.hit.size} swept away`), w.hit.clear();
  }
}

// ---- controls ----

const keys = new Set<string>();
const mouse = { x: 0, y: 0, left: false };
const hud = new Hud(() => {
  if (state === "over") begin();
  state = "play";
  if (!horde.charging) hud.call(WAVES[0].name, WAVES[0].say);
  horde.charging = true;
  hud.shut();
  hud.playing(true);
});
function pause(): void {
  if (state !== "play") return;
  state = "paused";
  letGo();
  hud.menu("Paused", "The army will wait.", "Carry on", true);
}
const letGo = () => { keys.clear(); mouse.left = false; };
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (state === "play" && [" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
  if (k === "escape") return state === "paused" ? document.getElementById("go")!.click() : pause();
  if (e.repeat) return;
  if (k === "t") hud.fold();
  if (k === " " || k === "1") ask("stomp");
  if (k === "f" || k === "3") ask("wave");
  keys.add(k);
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => { letGo(); if (!manual) pause(); });
addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener("pointerdown", (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  if (e.button === 0) mouse.left = true;
  if (e.button === 2) ask("wave");
});
addEventListener("pointerup", (e) => { if (e.button === 0) mouse.left = false; });
// With one button held, the browser reports a second as a move.
canvas.addEventListener("mousedown", (e) => { if (e.button === 2) ask("wave"); });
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

let ring = 9, titanWas = false;
function step(dt: number): void {
  motion.clock += dt;
  if (state === "ready") {
    look.angle = 0.42 + Math.sin(motion.clock * 0.12) * 0.22;
    look.x = START.x + 6 * Math.cos(look.angle) * -1;
    look.z = START.z - 10;
  }
  const on = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0);
  let mx = 0, mz = 0;
  if (state === "play") {
    look.angle += (on("e") - on("q")) * dt * 1.8;
    const s = Math.sin(look.angle), c = Math.cos(look.angle), rx = on("d", "arrowright") - on("a", "arrowleft"), ry = on("w", "arrowup") - on("s", "arrowdown"), l = Math.hypot(rx, ry) || 1;
    mx = (rx * c - ry * s) / l;
    mz = (-rx * s - ry * c) / l;
    point();
    monk.spraying = monk.alive && !monk.act && (mouse.left || !!on("2"));
    if (on(" ", "1")) ask("stomp");
    if (on("f", "3")) ask("wave");
    if (asked) use(asked.skill);
    if (asked && (asked.left -= dt) <= 0) asked = null;
  } else monk.spraying = false;
  wait.stomp = Math.max(0, wait.stomp - dt);
  wait.wave = Math.max(0, wait.wave - dt);

  monk.step(dt, mx, mz, Math.atan2(aim.x - monk.p.x, aim.z - monk.p.z));
  keepIn();
  // Stomps land where the pointer is, as far as they can reach.
  const ax = aim.x - monk.p.x, az = aim.z - monk.p.z, ad = Math.hypot(ax, az) || 1, reach = Math.min(1, STOMP.far / ad);
  marks.uAim.value.set(monk.p.x + ax * reach, monk.p.z + az * reach, radius(), state === "play" && monk.alive ? (wait.stomp > 0 ? 0.22 : 0.8) : 0);
  marks.uHero.value.set(monk.p.x, monk.p.z, monk.alive ? 0.95 : -9);

  debris.chunks.count = 0;
  if (monk.act && !monk.act.done && monk.act.t >= (monk.act.move === "stomp" ? STOMPING : WAVING).at) {
    monk.act.done = true;
    if (monk.act.move === "stomp") stomp();
    else {
      mud.roll(monk.p.x, monk.p.z, monk.yaw, WAVE.half * hud.tuning.wave.area, WAVE.far * Math.max(1, Math.sqrt(hud.tuning.wave.area)));
      motion.shake = Math.max(motion.shake, 0.35);
    }
  }
  if (monk.spraying) for (loading += dt * SPRAY.rate; loading >= 1; loading--) shoot();
  mud.step(dt);
  sweepMud();
  lifts.step(dt);
  if (state !== "ready" || !horde.charging) horde.step(dt, monk, (x, z) => mud.wet(x, z));
  titan.step(dt, monk, horde);
  horde.block = titan.there && titan.doing !== "rising" ? { x: titan.at.x, z: titan.at.y, r: GIRTH + 0.5 } : null;
  flyStones(dt);
  debris.step(dt);
  debris.chunks.flush();
  if (state === "play") progress(dt);

  if (state !== "ready") {
    // Follow the monk, leaning a little towards the pointer.
    const boss = titan.doing !== "gone" && state === "play", lead = monk.alive ? 0.12 : 0, k = 1 - Math.exp(-dt * (boss ? 4 : 7));
    let tx = Math.max(-26, Math.min(26, ax)) * lead, tz = Math.max(-26, Math.min(26, az)) * lead;
    if (boss) { // keep the titan in the picture too, and stand further back
      const x = titan.at.x - monk.p.x, z = titan.at.y - monk.p.z, d = Math.hypot(x, z) || 1, share = Math.min(13, d * 0.42) / d;
      tx = tx * 0.4 + x * share;
      tz = tz * 0.4 + z * share;
    }
    look.x += (monk.p.x + tx - look.x) * k;
    look.z += (monk.p.z + tz - look.z) * k;
    wide += ((boss ? 0.8 : 1) - wide) * (1 - Math.exp(-dt * 1.5));
    look.zoom = zoom * wide;
  }
  ring += dt;
  stage.ground.uRing.value.z += dt * 24;
  stage.ground.uRing.value.w = Math.max(0, 1 - ring / 0.45);
  motion.shake = Math.max(0, motion.shake - dt * 2.6);
  const crowded = state === "play" && monk.alive && horde.within(monk.p.x, monk.p.z, 4).length > 5;
  hud.update(dt, {
    here: crowded ? onScreen(monk.p.x, 2.05 * TALL, monk.p.z) : null,
    health: monk.hp / monk.most, hurt: 0.75 - monk.calm * 2, wait: { stomp: wait.stomp / WAITS.stomp, spray: 0, wave: wait.wave / WAITS.wave }, spraying: monk.spraying,
    wave: `Wave ${wave + 1} of ${WAVES.length}`, left: horde.standing / size, kills: horde.kills, titan: titan.there ? titan.hp / titan.most : null,
  });
}

function keepIn(): void {
  const d = Math.hypot(monk.p.x, monk.p.z);
  if (d > FIELD) monk.p.x *= FIELD / d, monk.p.z *= FIELD / d;
  if (!titan.there) return;
  const x = monk.p.x - titan.at.x, z = monk.p.z - titan.at.y, t = Math.hypot(x, z) || 1;
  if (t < GIRTH) monk.p.x += (x / t) * (GIRTH - t), monk.p.z += (z / t) * (GIRTH - t);
}

/** Move the fight along: the next wave, more soldiers for the titan, victory or defeat. */
function progress(dt: number): void {
  const last = wave === WAVES.length - 1, standing = horde.standing;
  if (!monk.alive) {
    if ((ending += dt) > 2.4) {
      state = "over";
      hud.playing(false);
      hud.menu("You fell", `${horde.kills.toLocaleString("en")} soldiers fell first. You reached wave ${wave + 1}.`, "Try again", false);
    }
    return;
  }
  if (last) {
    if (titan.there) {
      titanWas = true;
      if ((more -= dt) <= 0 && standing < 170) muster(wave, { sword: 75, pike: 50 }, 3), (more = 13);
    } else if (titanWas) {
      titanWas = false;
      monk.safe = true;
      ending = 0.001;
      hud.call("The titan falls", "", 4);
      horde.blast(titan.at.x, titan.at.y, 200, 17, 9999);
    }
    if (ending > 0 && (ending += dt) > 5) {
      state = "over";
      hud.playing(false);
      hud.menu("Victory", `The titan is rubble, and ${horde.kills.toLocaleString("en")} soldiers with it.`, "Play again", false);
    }
  } else if (!standing) {
    if (!breather) hud.call("Wave cleared", "", 2);
    if ((breather += dt) > 3) (breather = 0), next();
  }
}

const render = () => stage.render(() => {
  monk.draw();
  horde.draw(stage.sight());
});

begin();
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

(window as unknown as Record<string, unknown>).__monk = {
  look, monk, horde, titan, keys, mouse, mud, tuning: hud.tuning, use, next, Sight,
  state: () => ({ state, wave: wave + 1, standing: horde.standing, foes: horde.foes.length, kills: horde.kills, hp: Math.round(monk.hp), titan: [titan.doing, Math.round(titan.hp)], stones: stones.length, wait: { ...wait } }),
  zoom: (z: number) => (zoom = z),
  /** Put the pointer over a spot on the ground. */
  aimAt: (x: number, z: number) => Object.assign(mouse, onScreen(x, 0, z)),
  /** Run for a while; `each` is called before every step. */
  step(seconds: number, each?: () => void, draw = true) {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 30) { each?.(); step(1 / 30); }
    if (draw) render();
  },
};
