// A broken ring of castle round each battlefield: gates, towers, walls and what is left of them. It is there to be looked
// at; heroes and armies never get as far as it.

import * as THREE from "three";
import { rng } from "../pixel3d/models";
import type { Stage } from "../pixel3d/stage";
import { finish, forged, forgedShade, forgedStuff, send, type PackId } from "./forged";
import type { LandId } from "./run";

const KITS: Record<LandId, PackId> = { greenwood: "goblin", barrows: "undead", road: "knight", gate: "demon" };
/** The ring is this many places round, each as wide as a length of wall. */
const PLACES = 47, STEP = (Math.PI * 2) / PLACES, OUT = 4 / Math.tan(STEP / 2);
type Part = "wall" | "corner" | "end" | "gate" | "tower" | "broken" | "rubble" | "prop";
interface Put { part: Part; x: number; z: number; yaw: number; flip?: boolean; size?: number }

/** Where everything stands. The same seed gives the same ring. */
export function plan(seed: number): Put[] {
  const rand = rng(seed * 31 + 97), row: string[] = [], out: Put[] = [];
  // g is a gate, two places wide; t a tower, w a wall, b a broken one, e and E its two ends, r rubble, p a prop.
  while (row.length < PLACES) {
    if (row.length % 16 === 0 && row.length < 40) { row.push("t", "g", "G", "t"); continue; }
    const long = 2 + Math.floor(rand() * 3);
    row.push("w");
    for (let i = 1; i < long; i++) row.push(rand() < 0.26 ? "b" : "w");
    row.push("e", rand() < 0.6 ? "r" : "p");
    if (rand() < 0.45) row.push(".");
    row.push("E", "w");
  }
  row.length = PLACES;
  row[PLACES - 1] = "w";
  const first = 0.42 + Math.PI - 1.5 * STEP, WHOLE: Record<string, Part> = { t: "tower", w: "wall", b: "broken", e: "end", E: "end" };
  row.forEach((c, i) => {
    const a = first + i * STEP, x = Math.sin(a) * OUT, z = Math.cos(a) * OUT, yaw = a + Math.PI;
    if (c === "g") { const b = a + STEP / 2, r = OUT * Math.cos(STEP / 2); out.push({ part: "gate", x: Math.sin(b) * r, z: Math.cos(b) * r, yaw: b + Math.PI }); }
    else if (WHOLE[c]) out.push({ part: WHOLE[c], x, z, yaw, flip: c === "e" });
    else if (c === "r") out.push({ part: "rubble", x: x + (rand() - 0.5) * 2, z: z + (rand() - 0.5) * 2, yaw: rand() * 6.283 });
    else if (c === "p") out.push({ part: "prop", x, z, yaw: yaw + (rand() - 0.5) * 0.5, size: 0.92 });
  });
  // Four more pieces of it, out among the trees.
  for (let i = 0; i < 4; i++) { const a = rand() * 6.283, r = 74 + rand() * 14, part: Part = rand() < 0.6 ? "corner" : "tower"; out.push({ part, x: Math.sin(a) * r, z: Math.cos(a) * r, yaw: rand() * 6.283 }); }
  return out;
}

export class Ramparts {
  private pool: THREE.Mesh[] = [];
  private lit: THREE.Material;
  private depth = forgedShade();
  private asked = "";

  constructor(private stage: Stage) { this.lit = forgedStuff(stage, finish()); }

  clear(): void {
    this.asked = "";
    for (const m of this.pool) m.visible = false;
  }
  build(land: LandId, seed: number): void {
    const kit = KITS[land], ask = (this.asked = `${kit} ${seed}`);
    for (const m of this.pool) m.visible = false;
    if (forged(kit)) this.raise(kit, seed);
    else send(kit).then(() => { if (this.asked === ask) this.raise(kit, seed); }, () => {});
  }
  private raise(kit: PackId, seed: number): void {
    const shapes = forged(kit)!, { stage, lit, depth, pool } = this;
    plan(seed).forEach(({ part, x, z, yaw, flip, size = 1 }, i) => {
      let m = pool[i];
      if (!m) {
        m = pool[i] = new THREE.Mesh(shapes[part][0].shape, lit);
        stage.scene.add(m);
        stage.casters.push({ mesh: m, lit, depth });
      }
      m.geometry = shapes[part][0].shape;
      m.position.set(x, 0, z);
      m.rotation.set(0, yaw, 0);
      m.scale.set(flip ? -size : size, size, size);
      m.visible = true;
    });
  }
}
