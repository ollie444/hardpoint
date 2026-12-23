// OUTNUMBERED: up to four heroes against armies. This is the page: the loop, the keys, gamepads, the camera, and what
// joins the game to its screens, its sound and the other players.

import * as THREE from "three";
import { hex } from "../pixel3d/models";
import { calm, PITCH } from "../pixel3d/stage";
import { Bot } from "./bot";
import { view } from "./effects";
import { ULT, type Fighter } from "./fighter";
import { Game } from "./game";
import { HEROES, HERO_IDS, type HeroId } from "./heroes";
import { Hud } from "./hud";
import { inkOf } from "./icons";
import { Meta } from "./meta";
import { Board, findRoom, cleanCode, newCode, peerWire, roomWire, tabWire, type Room } from "./net/wires";
import { GOALS, TWISTS } from "./run";
import { Viewer } from "./viewer";
import { Screens } from "./screens";
import { Session, type Phase } from "./session";
import { Sound } from "./sound";
import { Foley } from "./foley";
import { send, type PackId } from "./forged";
import { spellOf } from "./spells";

const canvas = document.getElementById("view") as HTMLCanvasElement, ask = new URLSearchParams(location.search), manual = ask.has("manual");
const g = new Game(canvas), meta = new Meta(), sound = new Sound(), session = new Session(g, meta), { look, stage, marks } = g, { motion } = stage;
g.sound = sound.play;
const foley = new Foley(g);
const hud = new Hud(session, meta, sound.play);
g.show = hud;
session.said = (text) => hud.toast(text);

// ---- friends ----

let room: Room | null = null, board: Board | null = null, looking = true, busy = "";
const found = findRoom().then((r) => { looking = false; room = r; if (r) board = new Board(r, () => { if (screens.view === "friends") screens.draw(); }); screens.draw(); });
/** Pages opened from claude.ai can reach nobody but through the room of the page. */
const framed = window.top !== window, tabs = ask.has("tabs");
const how = (): Session["how"] => (tabs ? "tabs" : room ? "room" : "peer");
const wire = (code: string, begin: boolean) => (tabs ? Promise.resolve(tabWire(code)) : room ? roomWire(room, code) : peerWire(code, begin));
async function gather(code: string, begin: boolean): Promise<void> {
  if (code.length !== 4) return hud.toast("A party code has four letters");
  busy = begin ? "Starting a party" : `Looking for ${code}`;
  screens.draw();
  try {
    const w = await wire(code, begin);
    if (begin) session.open(w, how(), code);
    else if (!(await session.join(w, how(), code))) throw new Error("No party with that code");
    busy = "";
    screens.invited = "";
    if (session.party.phase === "lobby") screens.go("party");
    sound.play("choose");
    address();
  } catch (e) { busy = ""; screens.invited = ""; hud.toast((e as Error).message || "It did not work. Try again"); session.leave(); screens.go("friends"); address(); }
}

/** The link that brings a friend here, or nothing where only a code will do. */
const invite = () => (session.solo || framed || session.how === "room" ? "" : `${location.origin}${location.pathname}${location.search}#join-${session.code}`);
/** While a party is on, the page's own address is the invitation. */
function address(): void {
  const want = invite(), has = /^#join-/i.test(location.hash);
  if (framed || busy || looking || (want ? location.href === want : !has)) return;
  try { history.replaceState(null, "", want || location.pathname + location.search); } catch { /* the button still copies it */ }
}
/** Somebody has come by a link. They are asked for a name once, and then go straight in. */
function arrive(): void {
  const code = cleanCode(/^#join-([a-z]{4})$/i.exec(location.hash)?.[1] ?? "");
  if (code.length !== 4 || !session.solo || session.party.phase !== "lobby" || busy) return;
  screens.invited = code;
  screens.go("invite");
  if (meta.s.name && screens.view === "invite") void gather(code, false);
}

const screens: Screens = new Screens(session, meta, hud, {
  sound: (n) => { sound.wake(); sound.play(n); },
  settle() { settings(); if (session.party.phase === "lobby") muster(); },
  resume() { paused = false; letGo(); (document.activeElement as HTMLElement | null)?.blur(); },
  open: () => void gather(newCode(), true),
  join: (code) => void gather(code, false),
  models: () => viewer.page(),
  model: (what) => viewer.press(what),
  invite,
  reach: () => ({ ok: !busy && (tabs || !!room || (!framed && !looking)), how: room ? (board && board.here > 1 ? `${board.here - 1} other ${board.here === 2 ? "person has" : "people have"} this page open` : "Friends need this page open too. Share it with them first") : looking ? "Looking for a way to reach friends" : framed ? "Friends can't be reached from here. Open the page itself on claude.ai, signed in" : "Up to four can play", link: !framed && !room, open: board?.open ?? [], here: board?.here ?? 1, busy }),
});
screens.read = (id) => { const s = spellOf(id)!; return s.kind === "held" ? sample.element(s.of).held! : sample.skill(s.of, s.kind as "third"); };
screens.finalOf = (id) => sample.finals.of[id] ?? sample.element(HEROES[id].element).ult;
session.changed = () => { screens.draw(); if (!screens.invited) address(); board?.tell(session.how === "room" && session.host ? { code: session.code, name: session.locals[0].name, n: session.roster().length, busy: session.party.phase !== "lobby" } : null); };

function settings(): void {
  sound.volume = meta.s.volume;
  sound.music = meta.s.music;
  sound.levels();
  g.settings.pixels = meta.s.pixels;
  view.calm = meta.s.calm;
}

// ---- before a run: heroes fight on behind the menus ----

let bots: Bot[] = [], shown = "";
/** Whoever is chosen, and company, against more than they can count. */
function muster(fresh = false): void {
  const roster = session.roster(), all: HeroId[] = roster.map((r) => r.id), with_ = all.map((id, i) => roster[i]?.skill ?? HEROES[id].skills[0]);
  for (const id of ["ren", "cinder", "tarn", "goro", "wren", "jin", "nerin", "brakka", "volta"] as HeroId[]) if (all.length < 4 && !all.includes(id)) all.push(id);
  if (!fresh && shown === `${all}${with_}`) return;
  shown = `${all}${with_}`;
  const was = g.fighters.map((f) => f && { x: f.hero.p.x, z: f.hero.p.z });
  g.host = true;
  g.lives = 0;
  g.seat(all.map((id, slot) => ({ slot, id, label: HEROES[id].name, page: session.me, bot: true, skill: with_[slot], move: roster[slot]?.move })), session.me);
  if (fresh) {
    g.begin({ land: "greenwood", act: 0, row: 3, stop: 3, host: 0, goal: "stand", boss: "warchief", twist: null, seed: 5, threat: 0 });
    g.horde.charging = true;
  } else g.fighters.forEach((f, i) => was[i] && f!.hero.reset(was[i]!.x, was[i]!.z));
  // What they might come to be like, for whoever is choosing.
  for (const f of g.fighters) { const { build } = f!.hero, into = ["fire", "lightning", "water", "air"][f!.hero.slot]; if (build.arm?.of === "steel") build.add(`infuse.${into}`); for (const e of build.deals.slice(0, 2)) build.add(`deal.${e}>${["fire.mote", "lightning.mote", "steel.mote", "light.mote"][f!.hero.slot]}`); }
  for (const f of g.fighters) { f!.hero.safe = true; f!.seen = false; f!.charge = Math.random(); }
  bots = g.fighters.map((f) => new Bot(g, f!));
}
/** A fighter only for reading skills out of. */
let sample: Fighter;

// ---- the party moves on ----

let paused = false, zoom = 1.45, shot = 0;
session.moved = (phase: Phase) => {
  paused = false;
  letGo();
  screens.over = "";
  hud.show(phase === "fight");
  const land = session.run.land;
  if (phase === "fight" && session.here[0]) session.here[0].auto = [0, 1, 2].map((i) => !!meta.s.auto[i]);
  if (phase === "lobby") { muster(true); if (screens.view !== "title" && screens.view !== "friends" && screens.view !== "invite") screens.view = "party"; sound.score("title", "title"); }
  else if (phase === "fight") {
    const stop = session.run.stop, start = stop.row === 0;
    bots = [];
    shot = start ? 2.4 : 1.5;
    Object.assign(look, { x: g.start.x, z: g.start.z - (start ? 26 : 8), angle: 0.42 });
    hud.call(start ? land.name : stop.kind === "boss" ? "" : GOALS[stop.goal!].name, start ? `Act ${session.run.act + 1}. ${land.say}` : `${GOALS[stop.goal!].say}${stop.twist ? `. ${TWISTS[stop.twist].name}: ${TWISTS[stop.twist].say.toLowerCase()}` : ""}`, start ? 3.4 : 3);
    if (!session.mine.size) hud.call("Nearly there", "You join them at the next battle", 9);
    sound.score(stop.kind === "boss" ? "boss" : "fight", land.land, session.party.seed);
  } else sound.score("rest", land.land, session.party.seed);
  if (phase === "end") sound.play(session.party.won ? "victory" : "defeat");
  screens.draw(true);
  if (phase === "fight") (document.activeElement as HTMLElement | null)?.blur();
};

// ---- keys, mouse and gamepads ----

const keys = new Set<string>(), mouse = { x: innerWidth / 2, y: innerHeight / 3, left: false, right: false };
/** Have a place cast by itself, or not. What whoever has the keyboard likes is remembered. */
function flip(f: Fighter, i: number): void {
  if (i !== ULT && !f.in(i)) return;
  f.auto[i] = !f.auto[i];
  const name = i === ULT ? f.ult.name : spellOf(f.hero.build.spells[i])!.name;
  sound.play(f.auto[i] ? "choose" : "tick");
  hud.toast(`${name} ${f.auto[i] ? "casts itself now" : "is yours to cast"}`);
  if (f === session.here[0]) (meta.s.auto = [...f.auto]), meta.save();
}
hud.flip = (i) => { const f = session.here[0]; if (f) flip(f, i); };
document.getElementById("skills")!.addEventListener("pointerdown", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-place]"); if (!b || e.button !== 0 || !playing()) return; e.preventDefault(); e.stopPropagation(); hud.flip(Number(b.dataset.place)); });
const letGo = () => { keys.clear(); mouse.left = mouse.right = false; };
const playing = () => session.party.phase === "fight" && !screens.open;
/** Whoever has the keyboard. */
const typist = () => session.here.find((f) => session.mine.get(f.hero.slot)?.by === -1);
function pause(): void { if (session.party.phase !== "fight" || screens.open) return; paused = true; letGo(); screens.lay("pause"); }
addEventListener("keydown", (e) => {
  sound.wake();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase(), typing = e.target instanceof HTMLInputElement && e.target.type === "text";
  if (typing && k !== "escape") return;
  if (playing() && [" ", "arrowup", "arrowdown", "arrowleft", "arrowright", "tab"].includes(k)) e.preventDefault();
  if (k === "escape") return screens.over ? (screens.over === "pause" ? screens.back() : session.party.phase === "fight" ? screens.lay("pause") : screens.back()) : session.party.phase === "fight" ? pause() : session.party.phase === "lobby" && screens.view !== "title" ? screens.go("title") : undefined;
  if (e.repeat) return;
  if (k === "c") { if (screens.over === "book") return session.party.phase === "fight" ? (screens.over = "", screens.draw(true), paused = false) : screens.back(); if (playing()) (paused = true), letGo(); return screens.lay("book"); }
  if (screens.open) {
    if (k.startsWith("arrow") && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLSelectElement)) { e.preventDefault(); screens.nudge(k === "arrowright" ? 1 : k === "arrowleft" ? -1 : 0, k === "arrowdown" ? 1 : k === "arrowup" ? -1 : 0); }
    else screens.key(k);
    return;
  }
  const f = typist();
  if (f) {
    const n = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
    if (n) flip(f, Number(n[1]) - 1);
    if (k === " ") f.pad.dodge = true;
    if (k === "r") f.pad.ult = true;
  }
  keys.add(k);
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => { letGo(); if (!manual && session.solo) pause(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && session.solo) sound.sleep(); else if (!document.hidden) sound.wake(); });
addEventListener("pointerdown", () => sound.wake());
addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener("pointerdown", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; if (e.button === 0) mouse.left = true; });
addEventListener("pointerup", (e) => { if (e.button === 0) mouse.left = false; });
// The right button casts, wherever on the page the pointer is. With one button held the browser reports a second as a
// pointer that moved, so it is the older events that are listened to.
addEventListener("mousedown", (e) => {
  if (e.button !== 2 || !playing()) return;
  mouse.right = true;
  const f = typist();
  if (f) f.pad.hit[1] = true;
});
addEventListener("mouseup", (e) => { if (e.button === 2) mouse.right = false; if (e.button === 0) mouse.left = false; });
addEventListener("contextmenu", (e) => { if (e.target === canvas || session.party.phase === "fight") e.preventDefault(); });
canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom = Math.min(3.4, Math.max(0.8, zoom * Math.exp(-e.deltaY * 0.0012))); }, { passive: false });

const held = new Map<number, Set<number>>();
let navAt = 0;
/** The gamepad that has been finding its way about the menus: it belongs to whoever has the keyboard. */
let lead = -1;
/** Read the gamepads: in menus they move about and press, in a fight they play whoever sat down with them. */
function pads(real: number): void {
  let all: (Gamepad | null)[] = [];
  try { all = [...(navigator.getGamepads?.() ?? [])]; } catch { return; }
  navAt -= real;
  for (const p of all) {
    if (!p?.connected) continue;
    const was = held.get(p.index) ?? new Set<number>(), now = new Set(p.buttons.flatMap((b, i) => (b.pressed || b.value > 0.4 ? [i] : []))), hit = (i: number) => now.has(i) && !was.has(i), [lx = 0, ly = 0, rx = 0, ry = 0] = p.axes;
    held.set(p.index, now);
    const local = session.locals.find((l) => l.by === p.index), f = session.here.find((h) => session.mine.get(h.hero.slot)?.by === p.index);
    if (session.party.phase === "lobby" && screens.view === "party" && !screens.over && hit(0) && !local && p.index !== lead && session.locals.length < 4) {
      const free = HERO_IDS.find((h) => !session.roster().some((r) => r.id === h))!;
      session.locals.push({ name: `Player ${session.locals.length + 1}`, hero: free, by: p.index, ready: false });
      sound.play("choose");
      screens.draw();
      muster();
      continue;
    }
    if (screens.open) {
      if (local && session.party.phase === "lobby" && screens.view === "party" && !screens.over) {
        // Those who sat down with a gamepad turn through the heroes with left and right.
        const turnBy = hit(15) || hit(5) ? 1 : hit(14) || hit(4) ? -1 : 0;
        if (turnBy) { let i = HERO_IDS.indexOf(local.hero); do i = (i + turnBy + HERO_IDS.length) % HERO_IDS.length; while (session.roster().some((r) => r.id === HERO_IDS[i] && !r.bot && r.label !== local.name)); local.hero = HERO_IDS[i]; sound.play("tick"); screens.draw(); muster(); }
        if (hit(1)) { session.locals.splice(session.locals.indexOf(local), 1); screens.draw(); }
        if (hit(9)) (document.querySelector('[data-act="begin"],[data-act="ready"]') as HTMLElement | null)?.click();
        continue;
      }
      const dx = now.has(15) || lx > 0.6 ? 1 : now.has(14) || lx < -0.6 ? -1 : 0, dy = now.has(13) || ly > 0.6 ? 1 : now.has(12) || ly < -0.6 ? -1 : 0;
      if ((dx || dy) && navAt <= 0) screens.nudge(dx, dx ? 0 : dy), (navAt = 0.2);
      if (!dx && !dy) navAt = Math.min(navAt, 0);
      if (hit(0)) (lead = lead < 0 && !local ? p.index : lead), (document.activeElement as HTMLElement | null)?.click();
      if (hit(1) || hit(9)) { if (screens.over) screens.back(); }
      continue;
    }
    const mine = f ?? (session.here.length === 1 || p.index === lead ? typist() : undefined);
    if (hit(9)) pause();
    if (!mine) continue;
    const s = Math.sin(look.angle), c = Math.cos(look.angle), l = Math.hypot(lx, ly), r = Math.hypot(rx, ry), { pad, aim, hero } = mine, moving = l > 0.22;
    if (f || moving || r > 0.3 || now.size) {
      pad.mx = moving ? (lx * c + ly * s) / Math.max(1, l) : 0;
      pad.mz = moving ? (-lx * s + ly * c) / Math.max(1, l) : 0;
      if (!f) (stick = 0.4), (hud.pad = true);
      if (r > 0.3) { const far = 6 + r * 12; aim.set(hero.p.x + ((rx * c + ry * s) / r) * far, 0, hero.p.z + ((-rx * s + ry * c) / r) * far); }
      else if (moving) aim.set(hero.p.x + pad.mx * 13, 0, hero.p.z + pad.mz * 13);
      pad.on = [now.has(7) || now.has(5) || r > 0.5, now.has(2)];
      if (hit(2)) pad.hit[1] = true;
      if (hit(6) || hit(4)) pad.ult = true;
      if (hit(0) || hit(1)) pad.dodge = true;
      [14, 12, 15].forEach((b, i) => hit(b) && flip(mine, i));
    }
  }
}
/** A lone player has a gamepad in hand just now, so the mouse keeps out of it. */
let stick = 0;

/** The spot on the ground under the pointer. The camera looks at a point 4 above the ground. */
function point(aim: THREE.Vector3): void {
  const h = Math.max(1, canvas.clientHeight), k = stage.span() / h, right = (mouse.x - canvas.clientWidth / 2) * k, up = (h / 2 - mouse.y) * k, s = Math.sin(look.angle), c = Math.cos(look.angle), away = (up + 4 * Math.cos(PITCH)) / Math.sin(PITCH);
  aim.set(look.x + right * c - away * s, 0, look.z - right * s - away * c);
}
function onScreen(x: number, y: number, z: number): { x: number; y: number } {
  const s = Math.sin(look.angle), c = Math.cos(look.angle), dx = x - look.x, dz = z - look.z, k = stage.span() / Math.max(1, canvas.clientHeight);
  return { x: canvas.clientWidth / 2 + (dx * c - dz * s) / k, y: canvas.clientHeight / 2 + ((dx * s + dz * c) * Math.sin(PITCH) - (y - 4) * Math.cos(PITCH)) / k };
}
function type(dt: number): void {
  const f = typist();
  if (!f || stick > 0) return;
  if (keys.size || mouse.left || mouse.right) hud.pad = false;
  const on = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0), { pad } = f;
  look.angle += (on("x") - on("z")) * dt * 1.8;
  const s = Math.sin(look.angle), c = Math.cos(look.angle), rx = on("d", "arrowright") - on("a", "arrowleft"), ry = on("w", "arrowup") - on("s", "arrowdown"), l = Math.hypot(rx, ry) || 1;
  pad.mx = (rx * c - ry * s) / l;
  pad.mz = (-rx * s - ry * c) / l;
  if (!manual || mouse.left) point(f.aim);
  pad.on = [mouse.left, mouse.right];
}

// ---- the camera ----

const to = new THREE.Vector2();
let wide = 1;
function follow(dt: number): void {
  const { phase } = session.party, { boss } = g.world, k = (n: number) => 1 - Math.exp(-dt * n);
  if (phase === "lobby") {
    look.angle = 0.42 + Math.sin(motion.clock * 0.05) * 0.5;
    const all = g.world.heroes, x = all.reduce((s, h) => s + h.p.x, 0) / (all.length || 1), z = all.reduce((s, h) => s + h.p.z, 0) / (all.length || 1), aside = innerWidth < 900 || screens.view !== "title" ? 0 : -7, s = Math.sin(look.angle), c = Math.cos(look.angle);
    look.x += (x * 0.6 + aside * c - look.x) * k(0.9);
    look.z += (z * 0.6 - aside * s - look.z) * k(0.9);
    look.zoom = 1.25;
    return;
  }
  const mine = session.here.length ? session.here : g.fighters.filter((f): f is Fighter => !!f), up = mine.filter((f) => f.hero.alive), all = up.length ? up : mine;
  if (!all.length) return;
  let x = 0, z = 0;
  for (const f of all) (x += f.hero.p.x / all.length), (z += f.hero.p.z / all.length);
  // Nobody of ours is up: look in on a friend.
  if (!up.length) { const o = g.world.heroes.find((h) => h.alive); if (o && g.battle.phase === "on") (x = o.p.x), (z = o.p.z); }
  let far = 1;
  if (mine.length > 1) { let r = 0; for (const f of all) r = Math.max(r, Math.hypot(f.hero.p.x - x, f.hero.p.z - z)); far = Math.max(1, r / 13); }
  if (mine.length === 1 && stick <= 0 && playing()) { const { aim, hero } = mine[0], ax = aim.x - hero.p.x, az = aim.z - hero.p.z, l = Math.hypot(ax, az) || 1, lead = Math.min(l, 24) * 0.12; (x += (ax / l) * lead), (z += (az / l) * lead); }
  if (boss.there) { const dx = boss.at.x - x, dz = boss.at.y - z, l = Math.hypot(dx, dz) || 1, lead = Math.min(l * 0.3, 8); (x += (dx / l) * lead), (z += (dz / l) * lead); far = Math.max(far, boss.girth > 4 ? 1.35 : 1.14); }
  if (shot > 0) shot -= dt; // the army is looked at first, then the hero
  else { to.set(x, z); look.x += (to.x - look.x) * k(7); look.z += (to.y - look.z) * k(7); }
  if (shot > 0 && shot < 0.9) (look.x += (x - look.x) * k(3.4)), (look.z += (z - look.z) * k(3.4));
  wide += (far - wide) * k(2.2);
  look.zoom = zoom / wide;
}

/** The ring where the way to get about would land, if it has somewhere to. */
function aimRing(): void {
  const f = typist() ?? session.here[0], ring = marks.uAim.value;
  if (!f || !playing() || !f.hero.alive || g.battle.phase !== "on") return void (ring.w = 0);
  const s = f.auto[1] ? null : f.in(1), cast = s && f.skill(s.of, s.kind as "third");
  if (!s || !cast?.spot) return void (ring.w = 0);
  const at = f.reach(f.range(s.id, cast));
  ring.set(at.x, at.z, cast.spot.r(f.hero.build.moving.area), f.wait[1] > 0 ? 0.22 : 0.8);
  marks.uInk.value.set(...hex(inkOf(s.of)));
}

// ---- run ----

/** For trying runs out: the computer plays for whoever is here. */
let auto: Map<Fighter, Bot> | null = null, wits = 0.75;

function step(dt: number): void {
  if (viewer.step(dt)) return;
  const { phase } = session.party, held = paused && session.solo;
  stick = Math.max(0, stick - dt);
  session.step(dt, held);
  if (held) return;
  if (phase === "lobby") {
    // It never ends: the beacon is never lit, and nobody falls.
    g.battle.fill = Math.min(g.battle.fill, 0.5);
    for (const b of bots) b.step(dt), (b.f.charge = Math.min(1, b.f.charge + dt * 0.03));
  } else if (auto && phase === "fight") { for (const f of session.here) (auto.get(f) ?? auto.set(f, new Bot(g, f, wits)).get(f)!).step(dt); }
  else if (playing()) type(dt);
  else for (const f of session.here) Object.assign(f.pad, { mx: 0, mz: 0, on: [false, false] });
  session.think(dt);
  const shook = motion.shake, live = phase === "lobby" || phase === "fight";
  g.step(dt, live && (phase === "lobby" || g.battle.phase === "on"));
  if (motion.shake > shook) motion.shake = shook + (motion.shake - shook) * (calm ? 0 : phase === "lobby" ? 0.15 : meta.s.shake);
  follow(dt);
  aimRing();
  foley.step(dt);
  const f = session.here[0];
  sound.heat = g.battle.phase === "on" ? Math.min(1, (f?.fury.value ?? 0) / 85 + (g.world.boss.there ? 0.4 : 0)) : 0;
  Object.assign(sound.ear, { x: look.x, z: look.z, angle: look.angle });
}
function frame(real: number): void { if (viewer.draw()) return; hud.update(real, onScreen); g.draw(); }

const viewer = new Viewer({ g, session, screens, sound, muster });

// Portraits, taken once, before anything else is on the field.
function portraits(): void {
  const { settings } = g, was = { ...look }, { lock, pixels } = settings, dpr = devicePixelRatio || 1;
  // Always of one size, or a small window would have rough ones.
  Object.assign(canvas.style, { width: `${1280 / dpr}px`, height: `${720 / dpr}px` });
  settings.pixels = 0;
  g.land.dress("greenwood", 12);
  HERO_IDS.forEach((id) => {
    g.seat([{ slot: 0, id, label: "", page: session.me, bot: true }], session.me);
    if (!sample) { sample = g.fighters[0]!; }
    const { hero } = g.fighters[0]!;
    hero.reset(0, 30);
    look.angle = 0;
    Object.assign(look, { x: 0, z: 30, zoom: 5 });
    g.step(0.033, false);
    hero.yaw = 0.35;
    g.stage.ground.uRing.value.w = 0;
    marks.uHero.value.forEach((v) => v.z = -99);
    g.draw();
    const at = onScreen(0, 1.72, 30), k = canvas.width / Math.max(1, canvas.clientWidth), tall = (3.5 / stage.span()) * canvas.clientHeight * k, c = document.createElement("canvas"), d = c.getContext("2d")!;
    c.width = 120;
    c.height = 144;
    d.imageSmoothingEnabled = false;
    d.drawImage(canvas, at.x * k - tall * 0.417, at.y * k - tall * 0.52, tall * 0.833, tall, 0, 0, 120, 144);
    hud.faces[id] = c.toDataURL();
  });
  Object.assign(settings, { lock, pixels });
  Object.assign(canvas.style, { width: "", height: "" });
  Object.assign(look, was);
}

settings();
portraits();
screens.view = ask.has("party") ? "party" : "title";
session.moved("lobby");
// The great ones and the walls, so that they are here by the time they are wanted.
void (async () => { for (const id of ["gorrog", "vesh", "azhrak", "goblin", "undead", "knight", "demon"] as PackId[]) await send(id).catch(() => {}); })();
addEventListener("hashchange", arrive);
if (!looking) arrive(); else void found.then(arrive);
let last = performance.now(), slow = 0, shownFps = 0;
const fps = ask.has("fps");
function loop(now: number): void {
  requestAnimationFrame(loop);
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;
  pads(real);
  // Long frames are taken in two steps, so that nothing passes through anything.
  const n = real > 0.04 ? 2 : 1;
  for (let i = 0; i < n; i++) step(real / n);
  frame(real);
  sound.tick();
  if (fps) { slow += (real - slow) * 0.05; if (now - shownFps > 500) (shownFps = now), (document.getElementById("fps")!.textContent = `${Math.round(1 / slow)} fps`); }
}
(window as unknown as Record<string, unknown>).__game = {
  g, session, screens, hud, meta, sound, look, keys, mouse, muster, viewer,
  zoom: (z: number) => { zoom = z; },
  auto: (w: number | null) => { auto = w === null ? null : new Map(); wits = w ?? wits; },
  step(seconds: number, each?: () => void, draw = true) { for (let t = 0; t < seconds - 1e-6; t += 1 / 30) { each?.(); step(1 / 30); } if (draw) frame(1 / 30); },
};
if (!manual) {
  requestAnimationFrame(loop);
  // A page that is out of sight is not drawn, but friends still count on it.
  setInterval(() => {
    const now = performance.now();
    if (session.solo || now - last < 300) return;
    for (let left = Math.min(2, (now - last) / 1000); left > 0; left -= 1 / 30) step(1 / 30);
    last = now;
  }, 200);
}
else { g.step(0.03, true); frame(0.03); }
