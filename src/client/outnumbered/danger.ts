// Marks on the ground for whatever is about to land there. Everything big that can hurt a hero goes through here, so
// everything big can be seen coming, and dodged at the last moment.

import type * as THREE from "three";
import * as GL from "../pixel3d/shaders";
import type { Stage } from "../pixel3d/stage";

/** disc: r. lane: r long, half wide either side. fan: r long, half an angle either side. ring: r, half thick. */
export type Shape = "disc" | "lane" | "fan" | "ring";
const SHAPES: Shape[] = ["disc", "lane", "fan", "ring"];
export interface Zone {
  shape: Shape; x: number; z: number; r: number; half: number; yaw: number;
  /** Seconds until it lands, and so far. */
  time: number; t: number;
  harm: number;
  /** Told of each hero it hits. */
  caught?: (p: Prey) => void;
  /** Told when it lands. */
  land?: (z: Zone) => void;
  /** Whose it is: gone if that dies first. */
  of?: { hp: number };
}
/** What a hero must have for danger to know whether it was hit. */
export interface Prey { p: THREE.Vector3; alive: boolean; hurt(n: number, big?: boolean): void; near(z: Zone): "hit" | "dodged" | "clear"; dodged(): void }

export class Danger {
  list: Zone[] = [];
  private look: { zone: THREE.Vector4[]; kind: THREE.Vector4[] };

  constructor(stage: Stage) {
    const g = stage.ground as unknown as Record<"uZone" | "uZoneLook", { value: THREE.Vector4[] }>;
    this.look = { zone: g.uZone.value, kind: g.uZoneLook.value };
  }

  add(z: Partial<Zone> & Pick<Zone, "shape" | "x" | "z" | "r" | "time" | "harm">): Zone | null {
    if (this.list.length >= GL.MAX_ZONES) return null;
    const zone: Zone = { half: 1, yaw: 0, t: 0, ...z };
    this.list.push(zone);
    return zone;
  }
  clear(): void {
    this.list = [];
    this.show();
  }

  static inside(z: Zone, x: number, y: number, room = 0.35): boolean {
    const dx = x - z.x, dz = y - z.z, l = Math.hypot(dx, dz);
    if (z.shape === "disc") return l < z.r + room;
    if (z.shape === "ring") return Math.abs(l - z.r) < z.half + room * 0.5;
    const s = Math.sin(z.yaw), c = Math.cos(z.yaw), ahead = dx * s + dz * c, side = Math.abs(dx * c - dz * s);
    if (z.shape === "lane") return ahead > -room && ahead < z.r + room && side < z.half + room;
    return l < z.r + room && Math.abs(Math.atan2(side, ahead)) < z.half + room / Math.max(1, l);
  }

  /** Move them on. `prey` are the heroes this page answers for. */
  step(dt: number, prey: Prey[]): void {
    this.list = this.list.filter((z) => {
      if (z.of && z.of.hp <= 0) return false;
      if ((z.t += dt) < z.time) return true;
      for (const p of prey) {
        if (!p.alive) continue;
        const how = p.near(z);
        if (how === "dodged") p.dodged();
        else if (how === "hit" && z.harm) (p.hurt(z.harm, true), p.alive && z.caught?.(p));
      }
      z.land?.(z);
      return false;
    });
    this.show();
  }

  private show(): void {
    const { zone, kind } = this.look;
    for (let i = 0; i < GL.MAX_ZONES; i++) {
      const z = this.list[i];
      if (!z) { zone[i].w = 0; continue; }
      zone[i].set(z.x, z.z, z.r, Math.max(0.001, Math.min(1, z.t / z.time)));
      kind[i].set(SHAPES.indexOf(z.shape), z.yaw, z.half, 0);
    }
  }
}
