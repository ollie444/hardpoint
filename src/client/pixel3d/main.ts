// The 3D pixel art test scene: open /pixel3d.html on the dev server. `?manual` stops the clock for tools that step it
// themselves: window.__px3d.set({ fight: true }), .step(seconds), .stats().

import * as THREE from "three";
import { Army } from "./army";
import { ENERGY, Giant } from "./giant";
import { Instances, broadleafModel, chunkModel, coniferModel, hex, rng, rockModel, tuftModel, type RGB } from "./models";
import * as GL from "./shaders";
import { UNIT_TYPES, arrowKit } from "./soldiers";
import { PITCH, calm, createStage, raw, u } from "./stage";

const params = new URLSearchParams(location.search);
const manual = params.has("manual");
const BOSS = new THREE.Vector2(0, -14);
const MOST = 5000; // soldiers

const settings = { rotate: !manual && !calm, fight: params.has("fight"), biome: params.get("biome") ?? "Grass", pixels: 0, lock: 2, outlines: true, soldiers: 300 };

// ---- the stage and who is on it ----

const canvas = document.getElementById("view") as HTMLCanvasElement;
if (!document.createElement("canvas").getContext("webgl2")) document.getElementById("hint")!.textContent = "This scene needs WebGL 2, which this browser has turned off or does not have.";
const look = { x: 0, z: -2, angle: 0.42, zoom: 0.88 };
const stage = createStage(canvas, BOSS, settings, look);
const { renderer, scene, light, ground, eye, motion, casters, uncast, troops, addModel, addSoldiers, span, sight } = stage;

const charge = u(0);
const stone = raw(GL.meshVert, GL.meshFrag, { ...light, uCharge: charge });
const stoneDepth = raw(GL.meshDepthVert, GL.depthFrag, {});
const giant = new Giant(stone);
giant.root.position.set(BOSS.x, 0, BOSS.y);
scene.add(giant.root, giant.beam);
for (const m of giant.meshes) if (m !== giant.beam) casters.push({ mesh: m, lit: stone, depth: stoneDepth });
uncast.push(giant.beam);

const army = new Army(BOSS, MOST);
for (const t of UNIT_TYPES) addSoldiers(army.draws[t], army.kits[t]);
const arrowParts = arrowKit();
const arrows = addSoldiers(new Instances(arrowParts.cuts, 1200), arrowParts, false);
const chunks = addModel(new Instances(chunkModel(), 2000));

// ---- scenery ----

const rand = rng(2024);
const NO_TURN = new THREE.Quaternion();
const yaw = (a: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
const conifers = addModel(new Instances(coniferModel(), 260));
const oaks = addModel(new Instances(broadleafModel(false), 120));
const birches = addModel(new Instances(broadleafModel(true), 120));
const rocks = addModel(new Instances(rockModel(), 90), { outline: 1 });
const tufts = addModel(new Instances(tuftModel(), 5200), { flat: true, shadow: false });

function scatter(): void {
  for (let i = 0; i < 1500; i++) {
    const a = rand() * Math.PI * 2, r = 33 + rand() * 95, x = Math.sin(a) * r, z = BOSS.y + Math.cos(a) * r;
    // Woods grow in clumps, and leave the parade ground and the road to it open.
    const clump = Math.sin(x * 0.075 + 1.3) + Math.sin(z * 0.09 - 0.4) + Math.sin((x + z) * 0.05);
    if (clump < 0.55 || (Math.abs(x) < 30 && z > BOSS.y - 4 && z < 62)) continue;
    const kind = Math.sin(x * 0.045 - z * 0.03) > -0.1 ? conifers : rand() < 0.62 ? oaks : birches;
    kind.put({ x, y: 0, z }, 0.8 + rand() * 0.5, yaw(rand() * 6.28), [1, 1, 1], 0, rand());
  }
  for (let i = 0; i < 80; i++) {
    const a = rand() * Math.PI * 2, r = 17 + rand() * 80, x = Math.sin(a) * r, z = BOSS.y + Math.cos(a) * r;
    if (Math.abs(x) < 24 && z > BOSS.y + 8 && z < 40) continue;
    for (let k = 0; k < 1 + rand() * 3; k++) rocks.put({ x: x + (rand() - 0.5) * 4, y: 0, z: z + (rand() - 0.5) * 4 }, 0.5 + rand() * 1.1, yaw(rand() * 6.28), [1, 1, 1], 0, rand());
  }
  for (let i = 0; i < 5200; i++) {
    const x = (rand() - 0.5) * 190, z = (rand() - 0.5) * 190;
    if (Math.hypot(x - BOSS.x, z - BOSS.y) < 13) continue;
    tufts.put({ x, y: 0, z }, 0.7 + rand() * 0.6, yaw(rand() * 6.28), [1, 1, 1], 0, rand());
  }
}
scatter();

const planted = [conifers, oaks, birches, rocks].map((kind) => ({ kind, size: Array.from({ length: kind.count }, (_, i) => kind.pos[i * 4 + 3]) }));
/** Call up `n` soldiers, and clear the trees and rocks from any ground they need. */
function muster(n: number): void {
  settings.soldiers = n;
  army.muster(n);
  for (const { kind, size } of planted) {
    size.forEach((full, i) => (kind.pos[i * 4 + 3] = army.needs(kind.pos[i * 4], kind.pos[i * 4 + 2]) ? 0 : full));
    kind.flush();
  }
  pan(0, 0);
}

function paint(): void {
  const b = stage.paint(settings.biome);
  for (let i = 0; i < tufts.count; i++) tufts.tint.set([...hex(b.tuft[i % 3]), 0], i * 4);
  for (let i = 0; i < rocks.count; i++) rocks.tint.set([...hex(b.rock), 0], i * 4);
  for (const k of [conifers, oaks, birches, rocks, tufts]) k.flush();
}

// ---- things that fly ----

interface Flyer { p: THREE.Vector3; v: THREE.Vector3; bolt: boolean; life: number }
interface Chunk { p: THREE.Vector3; v: THREE.Vector3; size: number; life: number; full: number; tint: RGB; glow: number; puff: boolean; q: THREE.Quaternion }
let flyers: Flyer[] = [];
let bits: Chunk[] = [];
const BOLT = hex("#ff7ae0");
const DUST: RGB[] = [hex("#e9dcc4"), hex("#cdb89c")];
const RUBBLE: RGB[] = [hex("#8f8c93"), hex("#5d5866")];

function burst(x: number, y: number, z: number, n: number, power: number, kind: "dust" | "rubble" | "spark"): void {
  for (let i = 0; i < n && bits.length < 900; i++) {
    const a = rand() * 6.28, k = power * (0.3 + rand() * 0.7), life = kind === "dust" ? 0.5 + rand() * 0.8 : kind === "spark" ? 0.2 + rand() * 0.25 : 0.9 + rand() * 0.9;
    bits.push({
      p: new THREE.Vector3(x + Math.sin(a) * rand() * 1.5, y, z + Math.cos(a) * rand() * 1.5),
      v: new THREE.Vector3(Math.sin(a) * k, kind === "dust" ? 1 + rand() * 3 : k * (0.8 + rand()), Math.cos(a) * k),
      size: kind === "dust" ? 1 + rand() * 1.6 : kind === "spark" ? 0.4 : 0.4 + rand() * 1.1,
      life, full: life,
      tint: kind === "dust" ? DUST[i % 2] : kind === "spark" ? ENERGY : RUBBLE[i % 2],
      glow: kind === "spark" ? 1 : 0,
      puff: kind === "dust",
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(a, rand() * 6, 0)),
    });
  }
}

let decalAt = 0;
function crater(x: number, z: number, r: number): void {
  ground.uDecal.value[decalAt++ % GL.MAX_DECALS].set(x, z, r, 1);
}

const FORWARD = new THREE.Vector3(0, 0, 1);
function flyStep(dt: number): void {
  for (const s of army.shots) {
    const to = new THREE.Vector3(BOSS.x + (rand() - 0.5) * 11, 9 + rand() * 14, BOSS.y + 2), T = s.type === "mage" ? 1.0 : 1.15;
    const g = s.type === "mage" ? 4 : 22;
    const v = to.sub(s.from).divideScalar(T);
    v.y += 0.5 * g * T;
    flyers.push({ p: s.from.clone(), v, bolt: s.type === "mage", life: T });
  }
  arrows.count = 0;
  chunks.count = 0;
  const q = new THREE.Quaternion(), d = new THREE.Vector3();
  flyers = flyers.filter((f) => {
    f.v.y -= (f.bolt ? 4 : 22) * dt;
    f.p.addScaledVector(f.v, dt);
    f.life -= dt;
    if (f.life <= 0) {
      if (f.bolt) burst(f.p.x, f.p.y, f.p.z + 2, 2, 4, "rubble");
      return false;
    }
    if (f.bolt) for (let k = 0; k < 4; k++) chunks.put(d.copy(f.p).addScaledVector(f.v, -0.022 * k), 1.15 - k * 0.24, NO_TURN, BOLT, 1);
    else arrows.put(f.p, 1, q.setFromUnitVectors(FORWARD, d.copy(f.v).normalize()), [1, 1, 1]);
    return true;
  });
  bits = bits.filter((b) => {
    b.life -= dt;
    if (b.life <= 0) return false;
    if (b.puff) b.v.multiplyScalar(Math.exp(-dt * 4));
    else {
      b.v.y -= 24 * dt;
      if (b.p.y < 0.2 && b.v.y < 0) b.v.set(b.v.x * 0.5, -b.v.y * 0.35, b.v.z * 0.5);
    }
    b.p.addScaledVector(b.v, dt);
    const k = b.life / b.full;
    chunks.put(b.p, b.size * (b.puff ? Math.min(1, k * 2.2) : Math.min(1, k * 4)), b.q, b.tint, b.glow);
    return true;
  });
  arrows.flush();
  chunks.flush();
}

// ---- the giant's script: idle, slam, idle, beam ----

const REST = 1.5;
let time = 0, ringAge = 9;
let act: { kind: "idle" | "slam" | "beam"; t: number; x: number; z: number; right: boolean; from: number; to: number; done: boolean } = { kind: "idle", t: 0, x: 0, z: 0, right: true, from: 0, to: 0, done: false };
let nextSlam = true;
const ease = (k: number) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

function begin(kind: "idle" | "slam" | "beam"): void {
  act = { ...act, kind, t: 0, done: false };
  if (kind === "slam") {
    const at = army.target(0.95, 11.5, 17.5) ?? new THREE.Vector2(BOSS.x + 5, BOSS.y + 15);
    act.x = at.x;
    act.z = at.y;
    act.right = at.x > BOSS.x;
  } else if (kind === "beam") {
    const s = rand() < 0.5 ? 1 : -1;
    act.from = -1.05 * s;
    act.to = 1.05 * s;
  }
}

function giantStep(dt: number): void {
  act.t += dt;
  const t = act.t, sway = Math.sin(time * 0.9);
  let lean = 0.28, twist = sway * 0.06, power = 0;
  const L = new THREE.Vector3(-11.6, 4 + sway * 0.4, 5.5), R = new THREE.Vector3(11.6, 4 - sway * 0.4, 5.5);
  ground.uTele.value.w = 0;
  ground.uArc.value.w = 0;
  giant.fire(null);
  if (act.kind === "idle") {
    if (settings.fight && t > REST) begin(nextSlam ? "slam" : "beam"), (nextSlam = !nextSlam);
  } else if (act.kind === "slam") {
    const lx = act.x - BOSS.x, lz = act.z - BOSS.y, turn = Math.atan2(lx, lz) * 0.55, wind = 1.25, hit = 1.38;
    const hand = act.right ? R : L, rest = hand.clone(), up = new THREE.Vector3(act.right ? 11 : -11, 34, 3), down = new THREE.Vector3(lx, 2.2, lz);
    if (t < hit) ground.uTele.value.set(act.x, act.z, 6.2, Math.min(1, t / hit));
    if (t < wind) {
      const k = ease(t / 0.8);
      hand.lerpVectors(rest, up, k);
      lean = mix(lean, -0.12, k);
      twist = mix(twist, turn - (act.right ? 0.35 : -0.35), k);
    } else {
      const k = Math.min(1, (t - wind) / (hit - wind)), back = ease((t - hit - 0.55) / 1.1);
      hand.lerpVectors(up, down, k * k).lerp(rest, back);
      lean = mix(mix(-0.12, 0.86, k * k), 0.28, back);
      twist = mix(turn, twist, back);
    }
    if (t >= hit && !act.done) {
      act.done = true;
      army.blast(act.x, act.z, 6.2, 13);
      crater(act.x, act.z, 5.2);
      burst(act.x, 0.6, act.z, 46, 20, "dust");
      burst(act.x, 0.8, act.z, 40, 13, "rubble");
      ground.uRing.value.set(act.x, act.z, 2, 1);
      ringAge = 0;
      motion.shake = 1;
    }
    if (t > hit + 1.7) begin("idle");
  } else {
    const ready = 1.35, sweep = 1.7, k = ease(t / 0.9), over = ease((t - ready - sweep) / 0.7);
    power = k * (1 - over);
    lean = mix(lean, 0.02, power);
    L.lerp(new THREE.Vector3(-17, 12, 6), power);
    R.lerp(new THREE.Vector3(17, 12, 6), power);
    if (t < ready + sweep) ground.uArc.value.set(15.5, Math.min(act.from, act.to), Math.max(act.from, act.to), Math.max(0.001, act.from < act.to ? Math.min(1, t / ready) : 1));
    twist = mix(twist, mix(act.from, act.to, ease((t - ready) / sweep)) * 0.5, power);
    if (t > ready && t < ready + sweep) {
      const a = mix(act.from, act.to, (t - ready) / sweep), x = BOSS.x + Math.sin(a) * 15.5, z = BOSS.y + Math.cos(a) * 15.5;
      giant.beamAt = new THREE.Vector3(x, 0, z);
      army.blast(x, z, 2.1, 12);
      burst(x, 0.4, z, 3, 9, "spark");
      if (rand() < 0.5) burst(x, 0.4, z, 2, 7, "dust");
      if (Math.floor(t * 9) !== Math.floor((t - dt) * 9)) crater(x, z, 1.7);
      motion.shake = Math.max(motion.shake, 0.25);
    } else giant.beamAt = null;
    if (t > ready + sweep + 0.7) begin("idle");
  }
  const follow = act.kind === "slam" && t > 1.2 && t < 2 ? 1 : 1 - Math.exp(-dt * 10);
  giant.handL.lerp(L, follow);
  giant.handR.lerp(R, follow);
  giant.lean += (lean - giant.lean) * follow;
  giant.twist += (twist - giant.twist) * follow;
  giant.charge = charge.value = power;
  giant.pose(time);
  if (act.kind === "beam") giant.fire(giant.beamAt, time);

  ringAge += dt;
  ground.uRing.value.z = 2 + ringAge * 26;
  ground.uRing.value.w = Math.max(0, 1 - ringAge / 0.7);
  motion.shake = Math.max(0, motion.shake - dt * 2.6);
}

const render = () => stage.render(() => army.draw(sight()));

// ---- controls ----

const bar = document.getElementById("bar")!;
const refresh: (() => void)[] = [];
function choice<T extends string | number | boolean>(name: string, options: [string, T][], get: () => T, set: (v: T) => void): void {
  const group = document.createElement("div");
  group.className = "group";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", name);
  const label = document.createElement("span");
  label.textContent = name;
  group.appendChild(label);
  for (const [text, value] of options) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.onclick = () => { set(value); refresh.forEach((f) => f()); };
    refresh.push(() => b.setAttribute("aria-pressed", String(get() === value)));
    group.appendChild(b);
  }
  bar.appendChild(group);
}
function setFight(on: boolean): void {
  settings.fight = on;
  army.order(on);
}
choice("Army", [["Formation", false], ["Fight", true]], () => settings.fight, setFight);
choice("Camera", [["Turning", true], ["Still", false]], () => settings.rotate, (v) => (settings.rotate = v));
choice("Ground", [["Grass", "Grass"], ["Snow", "Snow"]], () => settings.biome, (v) => { settings.biome = v; paint(); });
choice("Pixels", [["Chunky", 1], ["Medium", 0], ["Fine", -1]], () => settings.pixels, (v) => (settings.pixels = v));
choice("Outlines", [["On", true], ["Off", false]], () => settings.outlines, (v) => (settings.outlines = v));
choice("Soldiers", [["300", 300], ["1,000", 1000], ["5,000", 5000]], () => settings.soldiers, muster);
refresh.forEach((f) => f());

const held = new Map<number, { x: number; y: number }>();
let pinch = 0;
const zoomTo = (z: number) => (look.zoom = Math.min(6, Math.max(0.6, z)));
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  held.set(e.pointerId, { x: e.clientX, y: e.clientY });
  pinch = 0;
});
canvas.addEventListener("pointermove", (e) => {
  const was = held.get(e.pointerId);
  if (!was) return;
  const dx = e.clientX - was.x, dy = e.clientY - was.y;
  held.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (held.size === 2) {
    const [a, b] = [...held.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoomTo((look.zoom * d) / pinch);
    pinch = d;
  } else if (e.buttons & 2 || e.shiftKey) {
    const k = span() / canvas.clientHeight;
    pan(-dx * k, (dy * k) / Math.sin(PITCH));
  } else {
    look.angle -= dx * 0.006;
    if (settings.rotate) { settings.rotate = false; refresh.forEach((f) => f()); }
  }
});
for (const n of ["pointerup", "pointercancel"] as const) canvas.addEventListener(n, (e) => { held.delete(e.pointerId); pinch = 0; });
canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoomTo(look.zoom * Math.exp(-e.deltaY * 0.0012)); }, { passive: false });
/** Move the view by an amount to its own right and away from the viewer. */
function pan(right: number, away: number): void {
  const c = Math.cos(look.angle), s = Math.sin(look.angle);
  const side = army.host ? 75 : 50, back = army.host ? 105 : 55;
  look.x = Math.min(side, Math.max(-side, look.x + right * c - away * s));
  look.z = Math.min(back, Math.max(-50, look.z - right * s - away * c));
}
const keys = new Set<string>();
addEventListener("keydown", (e) => { if (!e.ctrlKey && !e.metaKey) keys.add(e.key.toLowerCase()); });
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());

// ---- run ----

function step(dt: number): void {
  motion.clock += dt;
  time += dt;
  if (settings.rotate) look.angle += dt * 0.12;
  const on = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0), go = (dt * 32) / look.zoom;
  const rx = on("d", "arrowright") - on("a", "arrowleft"), ry = on("w", "arrowup") - on("s", "arrowdown");
  if (rx || ry) pan(rx * go, ry * go);
  look.angle += (on("e") - on("q")) * dt * 1.5;
  army.step(dt);
  giantStep(dt);
  flyStep(dt);
}

muster(settings.soldiers);
if (settings.fight) setFight(true);
paint();
step(0.001);

const fps = document.getElementById("fps")!;
let last = performance.now(), frames = 0, since = last;
function frame(now: number): void {
  step(Math.min(0.05, (now - last) / 1000));
  last = now;
  render();
  frames++;
  if (now - since > 500) {
    fps.textContent = `${Math.round((frames * 1000) / (now - since))} fps, ${Math.ceil(canvas.width / eye.shown)} x ${Math.ceil(canvas.height / eye.shown)} enlarged ${+eye.shown.toFixed(1)}x`;
    frames = 0;
    since = now;
  }
  requestAnimationFrame(frame);
}
if (manual) render();
else requestAnimationFrame(frame);

(window as unknown as Record<string, unknown>).__px3d = {
  look,
  army,
  set(o: Partial<typeof settings>) {
    Object.assign(settings, o);
    if (o.soldiers) muster(o.soldiers);
    if (o.fight !== undefined) setFight(o.fight);
    paint();
    refresh.forEach((f) => f());
  },
  step(seconds: number) {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 30) step(1 / 30);
    render();
  },
  stats: () => ({ ...eye, calls: renderer.info.render.calls, triangles: troops.map((t) => t.inst.cuts.map((g) => g.index!.count / 3)), down: army.soldiers.filter((s) => s.state !== "up").length, act: act.kind, actTime: act.t }),
};
