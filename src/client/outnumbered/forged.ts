// Models made outside the code and kept as packs of small whole numbers: the great ones and the beasts, in jointed pieces, and four
// kits of castle wall. A pack is fetched the first time it is asked for; until it is here, whatever needs it waits.

import * as THREE from "three";
import { hex, type RGB } from "../pixel3d/models";
import * as GL from "../pixel3d/shaders";
import { raw, u, type Stage, type Uniforms } from "../pixel3d/stage";
import type { BeastId } from "./beasts";
import { forgedFrag } from "./gl";

export type PackId = BeastId | "gorrog" | "vesh" | "azhrak" | "goblin" | "undead" | "knight" | "demon";
/** One rigid piece: what it hangs from, where it is joined to that, and where it ends. */
export interface Piece { name: string; parent: number; at: THREE.Vector3; tip: THREE.Vector3; axis?: THREE.Vector3; shape: THREE.BufferGeometry }
type V3 = [number, number, number];
/** `glow`: 0 plain, 1 shines, 2 and 3 a blade's trail. `at` is where its numbers start in the pack. */
interface Written { q: number; nodes: [string, number, V3, V3, number, number, V3?][]; colours: string[]; glow: number[]; at: number }
type Pack = Record<string, Piece[]>;

const FILES = import.meta.glob<string>("./models/*.bin", { eager: true, query: "?url", import: "default" });
const here = new Map<PackId, Pack>(), coming = new Map<PackId, Promise<Pack>>();

/** The bytes at an address, which is written out in full when the whole game is one file. */
export async function bytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith("data:")) return Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0)).buffer;
  const got = await fetch(url);
  if (!got.ok) throw new Error(`${got.status} for ${url}`);
  return got.arrayBuffer();
}

/** Points as whole numbers, then triangles, then a colour and a seed for each triangle; every face is flat. */
export function unpack(file: ArrayBuffer): Pack {
  const long = new DataView(file).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long))) as Record<string, Written>;
  const pack: Pack = {}, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const [name, m] of Object.entries(head)) {
    const points = m.nodes.reduce((k, o) => k + o[4], 0), faces = m.nodes.reduce((k, o) => k + o[5], 0), from = 4 + long + m.at;
    const V = new Int16Array(file, from, points * 3), T = new Uint16Array(file, from + points * 6, faces * 3), C = new Uint8Array(file, from + points * 6 + faces * 6, faces), S = new Uint8Array(file, from + points * 6 + faces * 7, faces), ink = m.colours.map(hex);
    let v0 = 0, t0 = 0;
    pack[name] = m.nodes.map(([name, parent, at, tip, own, many, axis]) => {
      const pos = new Float32Array(many * 9), nor = new Float32Array(many * 9), col = new Float32Array(many * 12), seed = new Float32Array(many * 3);
      for (let i = 0; i < many; i++) {
        const t = t0 + i, corners = [a, b, c];
        corners.forEach((w, j) => { const o = (v0 + T[t * 3 + j]) * 3; w.set(V[o] * m.q, V[o + 1] * m.q, V[o + 2] * m.q); });
        n.copy(b).sub(a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
        corners.forEach((w, j) => {
          const o = i * 3 + j;
          w.toArray(pos, o * 3);
          n.toArray(nor, o * 3);
          col.set([...ink[C[t]], m.glow[C[t]]], o * 4);
          seed[o] = S[t] / 25;
        });
      }
      v0 += own;
      t0 += many;
      const shape = new THREE.BufferGeometry();
      for (const [key, data, size] of [["position", pos, 3], ["normal", nor, 3], ["aCol", col, 4], ["aSeed", seed, 1]] as const) shape.setAttribute(key, new THREE.BufferAttribute(data, size));
      shape.computeBoundingSphere();
      return { name, parent, at: new THREE.Vector3(...at), tip: new THREE.Vector3(...tip), axis: axis && new THREE.Vector3(...axis), shape };
    });
  }
  return pack;
}

/** Send for a pack. Asking twice is the same as asking once; after a failure it can be asked for again. */
export function send(id: PackId): Promise<Pack> {
  let p = coming.get(id);
  if (!p) {
    p = bytes(FILES[`./models/${id}.bin`]).then((file) => { const pack = unpack(file); here.set(id, pack); return pack; });
    p.catch((e) => { coming.delete(id); console.warn(`The ${id} models did not arrive`, e); });
    coming.set(id, p);
  }
  return p;
}
/** A pack, if it is here yet. */
export const forged = (id: PackId): Pack | null => here.get(id) ?? null;

export interface Finish { uTone: { value: THREE.Vector3 }; uHit: { value: number }; uCharge: { value: number } }
export const finish = (): Finish => ({ uTone: u(new THREE.Vector3(1, 1, 1)), uHit: u(0), uCharge: u(0) });
/** What they are drawn with: lit like the soldiers, tinted by what is on them, white when struck, brighter when charged. */
export const forgedStuff = (stage: Stage, own: Finish) => raw(GL.meshVert, forgedFrag, { ...stage.light, ...own } as unknown as Uniforms);
export const forgedShade = () => raw(GL.meshDepthVert, GL.depthFrag, {});
export type { RGB };
