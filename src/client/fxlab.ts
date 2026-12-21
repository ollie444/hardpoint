// The ability lab: every card's animation on its own, on a small board, played by the real rules from the staged
// moments in fxscenes.ts. Open /fxlab.html on the dev server. `?manual` stops the clock for tools that step it
// themselves (window.__fx.play(card), window.__fx.step(seconds)).

import { CARDS } from "../engine";
import type { Seat } from "../net/protocol";
import { Scene } from "./scene";
import { Juice } from "./juice";
import { ResolutionPlayer } from "./player";
import { setSilent } from "./audio";
import { FX_SCENES, sceneRound, type FxScene } from "./fxscenes";

const W = 300, H = 170, S = 3;
const canvas = document.getElementById("fx") as HTMLCanvasElement;
canvas.width = W * S;
canvas.height = H * S;
const screen = canvas.getContext("2d")!;
screen.imageSmoothingEnabled = false;
const view = document.createElement("canvas");
view.width = W;
view.height = H;
const vctx = view.getContext("2d")!;
const sceneCanvas = document.createElement("canvas");
sceneCanvas.width = W;
sceneCanvas.height = H;
const sctx = sceneCanvas.getContext("2d")!;
sctx.imageSmoothingEnabled = false;

const scene = new Scene(W, H);
scene.setArena({ x: 0, y: 0, w: W, h: H - 6 }, W, H);
let juice = new Juice();
const seats: Seat[] = ["a", "b", "c"].map((id, i) => ({ id, name: ["YOU", "RIVAL", "RIVAL 2"][i], color: [0, 1, 3][i], kind: "ai", connected: true, autopilot: false, build: "basic" }));
const colorOf = (id: string) => seats.find((s) => s.id === id)?.color ?? 2;

let current: FxScene = FX_SCENES[0];
let player: ResolutionPlayer | null = null;
let rest = 0;
let playAll = false;

const CATS: [string, (c: string) => boolean][] = [
  ["MOVE", (c) => CARDS[c]?.cat === "move"],
  ["MELEE", (c) => CARDS[c]?.cat === "melee"],
  ["RANGED", (c) => CARDS[c]?.cat === "ranged"],
  ["DEFEND", (c) => CARDS[c]?.cat === "defend"],
];
const list = document.getElementById("list")!;
const buttons = new Map<string, HTMLButtonElement>();
for (const [title, test] of CATS) {
  const h = document.createElement("h3");
  h.textContent = title;
  list.appendChild(h);
  for (const sc of FX_SCENES.filter((x) => test(x.card))) {
    const b = document.createElement("button");
    b.textContent = CARDS[sc.card]?.name ?? sc.card;
    b.onclick = () => {
      playAll = false;
      play(sc.card);
    };
    list.appendChild(b);
    buttons.set(sc.card, b);
  }
}
const order = [...buttons.keys()];

function play(card: string): void {
  current = FX_SCENES.find((s) => s.card === card) ?? FX_SCENES[0];
  const res = sceneRound(current);
  juice = new Juice();
  scene.transients.length = 0;
  scene.particles.clear();
  scene.fx.clear();
  scene.sync(res.before, colorOf);
  player = new ResolutionPlayer({ ...res, seq: 1 }, scene, juice, seats);
  player.talk = false;
  rest = 0;
  for (const [c, b] of buttons) b.classList.toggle("on", c === card);
  buttons.get(card)?.scrollIntoView({ block: "nearest" });
  document.getElementById("name")!.textContent = `${CARDS[card]?.name ?? card}${current.mk2 ? " MK II" : ""}: ${CARDS[card]?.rules[current.mk2 ? 1 : 0] ?? ""}`;
}

function step(dt: number): void {
  const gdt = juice.step(dt);
  if (player && !player.done) player.update(gdt);
  else if (player) {
    rest += dt;
    if (rest > 0.9) {
      if (playAll) {
        const i = order.indexOf(current.card);
        if (i + 1 < order.length) play(order[i + 1]);
        else playAll = false;
      } else if ((document.getElementById("loop") as HTMLInputElement).checked) play(current.card);
    }
  }
  scene.update(gdt);
  draw();
}

function draw(): void {
  scene.marks.clear();
  scene.drawBackground(sctx, W, H);
  scene.draw(sctx, (c) => scene.drawHud(c));
  juice.present(vctx, sceneCanvas, W, H);
  juice.drawSlams(vctx, W, H);
  screen.drawImage(view, 0, 0, W * S, H * S);
}

const slow = document.getElementById("slow") as HTMLInputElement;
const sound = document.getElementById("sound") as HTMLInputElement;
setSilent(true);
sound.onchange = () => setSilent(!sound.checked);
document.getElementById("replay")!.onclick = () => play(current.card);
document.getElementById("all")!.onclick = () => {
  playAll = true;
  play(order[0]);
};
addEventListener("keydown", (e) => {
  const i = order.indexOf(current.card);
  if (e.key === "ArrowDown") play(order[Math.min(order.length - 1, i + 1)]);
  else if (e.key === "ArrowUp") play(order[Math.max(0, i - 1)]);
  else if (e.key === " ") play(current.card);
  else return;
  playAll = false;
  e.preventDefault();
});

const manual = new URLSearchParams(location.search).has("manual");
const start = new URLSearchParams(location.search).get("card");
play(start && buttons.has(start) ? start : order[0]);
(window as unknown as { __fx: unknown }).__fx = { play, step, order, frame: () => view.toDataURL("image/png"), done: () => !player || player.done };
if (!manual) {
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(slow.checked ? dt / 4 : dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
