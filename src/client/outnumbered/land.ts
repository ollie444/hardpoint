// Where the fights are: four lands, each with colours, trees and ruins of its own round a field that is kept clear.

import * as THREE from "three";
import { Instances, ModelBuilder, broadleafModel, coniferModel, hex, rng, rockModel, tuftModel, type RGB } from "../pixel3d/models";
import type { Biome, Stage } from "../pixel3d/stage";
import type { LandId } from "./run";

/** Heroes stay within this of the middle; the woods begin a little beyond. */
export const FIELD = 52;

// Quieter and darker than whoever comes across them, and of another hue where that would be close to theirs: goblins on a
// bluish green, demons on cold ash. The brightest things about are the armies and the marks on the ground.
export const BIOMES: Record<LandId, Biome> = {
  greenwood: {
    ground: ["#234a3a", "#316045", "#437451", "#5d8a58"], dirt: ["#46302b", "#5f4232", "#7a563f"], speck: ["#395d35", "#acb577"],
    leaf: ["#14262c", "#224532", "#3a693a", "#83a055"], tuft: ["#2c5131", "#6c9149", "#3c6638"], shade: [0.5, 0.62, 0.8], rock: "#a5a3ad",
  },
  barrows: {
    ground: ["#253445", "#334d50", "#486157", "#677863"], dirt: ["#25222f", "#373142", "#4e4354"], speck: ["#293b40", "#97a186"],
    leaf: ["#121623", "#212938", "#36444d", "#6b797f"], tuft: ["#2e4246", "#73806a", "#445854"], shade: [0.46, 0.52, 0.88], rock: "#8d93aa",
  },
  road: {
    ground: ["#565236", "#6d673f", "#867d4a", "#a0945c"], dirt: ["#533a2d", "#6f4e39", "#8c674a"], speck: ["#6c6337", "#c2b98e"],
    leaf: ["#401e1e", "#743826", "#a26836", "#bfa25a"], tuft: ["#6c6339", "#a9965e", "#7b5735"], shade: [0.58, 0.58, 0.8], rock: "#b3a99c",
  },
  gate: {
    ground: ["#211e2b", "#2f2a38", "#3e3746", "#534a58"], dirt: ["#14111a", "#211c27", "#ff6a1f"], speck: ["#1c1319", "#be8249"],
    leaf: ["#140e13", "#26161a", "#452320", "#a04e2e"], tuft: ["#3e2425", "#76422f", "#1c141b"], shade: [0.6, 0.46, 0.66], rock: "#5c4350",
  },
};

const WHITE: RGB = [1, 1, 1], LIGHT: RGB = [1.12, 1.12, 1.12], DARK: RGB = [0.7, 0.68, 0.76];
/** Bare branches. */
function snagModel(): THREE.BufferGeometry {
  const m = new ModelBuilder().add(new THREE.CylinderGeometry(0.2, 0.42, 4.4, 6), [0, 2.1, 0], { col: WHITE, tint: 1 });
  const arms: [number, number, number, number, number][] = [[0.6, 3.6, 0.2, -0.8, 2.6], [-0.7, 4.2, 0.1, 0.7, 2.8], [0.1, 5.1, -0.4, 0.12, 2.6], [1.3, 4.7, 0.3, -0.45, 1.6], [-1.3, 5.3, 0.1, 0.4, 1.5], [-0.2, 3.1, 0.6, 0.5, 1.6]];
  for (const [x, y, z, lean, long] of arms) m.add(new THREE.CylinderGeometry(0.05, 0.15, long, 5), [x, y, z], { col: LIGHT, tint: 1, rot: [z * 0.8, 0, lean] });
  return m.build();
}
/** A leaning gravestone, round at the top, on a step. */
function graveModel(): THREE.BufferGeometry {
  return new ModelBuilder().box([0, 0.14, 0], [1.5, 0.28, 0.8], { col: DARK, tint: 1 }).box([0, 0.85, 0], [1.05, 1.4, 0.26], { col: WHITE, tint: 1, rot: [0.06, 0, 0.05] })
    .add(new THREE.CylinderGeometry(0.525, 0.525, 0.26, 10), [-0.07, 1.56, 0.04], { col: WHITE, tint: 1, rot: [Math.PI / 2 + 0.06, 0, 0.05] }).box([-0.03, 1.15, 0.2], [0.14, 0.7, 0.08], { col: DARK, tint: 1 }).box([-0.03, 1.28, 0.2], [0.5, 0.14, 0.08], { col: DARK, tint: 1 }).build();
}
/** A broken column, and a piece of it on the ground. */
function columnModel(): THREE.BufferGeometry {
  const m = new ModelBuilder().box([0, 0.25, 0], [2, 0.5, 2], { col: DARK, tint: 1 }).add(new THREE.CylinderGeometry(0.62, 0.7, 4.2, 10), [0, 2.5, 0], { col: WHITE, tint: 1 }).add(new THREE.CylinderGeometry(0.8, 0.66, 0.4, 10), [0, 4.7, 0], { col: LIGHT, tint: 1 });
  m.add(new THREE.CylinderGeometry(0.6, 0.6, 2.2, 10), [2.1, 0.6, 0.6], { col: WHITE, tint: 1, rot: [Math.PI / 2, 0, 0.5] }).box([-1.6, 0.35, 1], [0.9, 0.7, 0.8], { col: LIGHT, tint: 1, rot: [0.2, 0.5, 0.1] });
  return m.build();
}
/** Black rock standing on end, with fire in the cracks. */
function spireModel(): THREE.BufferGeometry {
  const m = new ModelBuilder(), HOT = hex("#ff7a22");
  for (const [x, z, r, h, lean] of [[0, 0, 1.15, 7.6, 0.1], [1.2, 0.5, 0.8, 4.8, -0.24], [-1.1, 0.4, 0.75, 4, 0.3], [0.3, -1.1, 0.7, 3.4, 0.05]] as const) m.add(new THREE.ConeGeometry(r, h, 5), [x, h * 0.46, z], { col: x ? DARK : WHITE, tint: 1, rot: [z * 0.12, x, lean] });
  for (const [x, y, z, l] of [[0.35, 2.1, 0.85, 1.5], [-0.2, 3.4, 0.62, 1.1], [0.9, 1.3, 1, 0.9], [-0.9, 1.1, 0.95, 0.8]] as const) m.box([x, y, z], [0.13, l, 0.13], { col: [HOT[0] * 1.8, HOT[1] * 1.5, HOT[2]], rot: [0.1, 0.4, x * 0.4] });
  return m.build();
}
/** A length of broken wall. */
function wallModel(): THREE.BufferGeometry {
  const m = new ModelBuilder();
  for (let i = 0; i < 6; i++) { const h = [2.6, 3, 2.2, 1.4, 1.8, 0.8][i]; m.box([i * 1.1 - 2.8, h / 2, 0], [1.12, h, 0.9], { col: i % 2 ? WHITE : LIGHT, tint: 1 }); }
  return m.box([-2.8, 3, 0], [0.7, 0.8, 0.95], { col: DARK, tint: 1 }).box([-0.6, 0.3, 1.1], [0.9, 0.6, 0.7], { col: DARK, tint: 1, rot: [0, 0.5, 0.2] }).build();
}

type Prop = "conifer" | "oak" | "birch" | "snag" | "grave" | "column" | "spire" | "wall" | "rock" | "tuft";
/** What grows and stands in each: how likely each tree is, and which ruins, with their colours. */
const PLANTS: Record<LandId, { trees: [Prop, number, string][]; ruins: [Prop, number, string][]; thin: number }> = {
  greenwood: { trees: [["conifer", 0.5, "#ffffff"], ["oak", 0.35, "#ffffff"], ["birch", 0.15, "#ffffff"]], ruins: [["column", 3, "#c9c7b8"]], thin: 0 },
  barrows: { trees: [["snag", 0.62, "#6d6478"], ["conifer", 0.38, "#ffffff"]], ruins: [["grave", 90, "#a9adc4"], ["column", 7, "#9298b4"], ["wall", 7, "#8c90ab"]], thin: 0.45 },
  road: { trees: [["oak", 0.6, "#ffffff"], ["birch", 0.4, "#ffffff"]], ruins: [["wall", 16, "#cdbfa6"], ["column", 6, "#dccfb4"]], thin: 0.2 },
  gate: { trees: [["spire", 0.4, "#4b3a48"], ["snag", 0.6, "#3a2730"]], ruins: [["spire", 14, "#4b3a48"], ["wall", 8, "#5a4350"]], thin: 0.5 },
};

export class Land {
  private props: Record<Prop, Instances>;
  now: LandId | null = null;
  private seed = -1;

  constructor(private stage: Stage) {
    const add = (g: THREE.BufferGeometry, n: number, o = {}) => stage.addModel(new Instances(g, n), o);
    this.props = {
      conifer: add(coniferModel(), 640), oak: add(broadleafModel(false), 480), birch: add(broadleafModel(true), 360), snag: add(snagModel(), 420), grave: add(graveModel(), 130, { outline: 1 }), column: add(columnModel(), 24, { outline: 1 }),
      spire: add(spireModel(), 300, { outline: 1 }), wall: add(wallModel(), 30, { outline: 1 }), rock: add(rockModel(), 160, { outline: 1 }), tuft: add(tuftModel(), 6000, { flat: true, shadow: false }),
    };
  }

  /** Lay a land out. The same seed gives the same place. */
  dress(id: LandId, seed: number): void {
    if (this.now === id && this.seed === seed) return;
    this.now = id;
    this.seed = seed;
    const { props, stage } = this, rand = rng(seed * 7 + 13), biome = stage.paint(BIOMES[id]), plants = PLANTS[id], spun = () => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.28);
    for (const p of Object.values(props)) p.count = 0;
    const ox = rand() * 90, oz = rand() * 90;
    for (let i = 0; i < 1500; i++) {
      const a = rand() * 6.283, r = FIELD + 9 + Math.sqrt(rand()) * 74, x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.sin((x + ox) * 0.075) + Math.sin((z + oz) * 0.09) + Math.sin((x + z + ox) * 0.05) < -0.5 || rand() < plants.thin) continue;
      // Each kind in stands of its own.
      let k = (Math.sin((x + oz) * 0.045 - (z + ox) * 0.03) + 1) * 0.35 + rand() * 0.3, pick = plants.trees[0];
      for (const t of plants.trees) { pick = t; if ((k -= t[1]) < 0) break; }
      props[pick[0]].put({ x, y: 0, z }, (0.8 + rand() * 0.55) * (pick[0] === "spire" ? 0.8 + rand() * 0.7 : 1), spun(), hex(pick[2]), 0, rand());
    }
    for (const [prop, n, ink] of plants.ruins) for (let i = 0; i < n; i++) {
      const a = rand() * 6.283, r = FIELD + (prop === "grave" ? 1 + rand() * 26 : 5 + rand() * 13);
      props[prop].put({ x: Math.sin(a) * r, y: 0, z: Math.cos(a) * r }, 0.85 + rand() * 0.4, spun(), hex(ink), 0, rand());
    }
    for (let i = 0; i < 60; i++) {
      const a = rand() * 6.283, r = FIELD - 3 + rand() * 50, x = Math.sin(a) * r, z = Math.cos(a) * r;
      for (let k = 0; k < 1 + rand() * 3; k++) props.rock.put({ x: x + (rand() - 0.5) * 4, y: 0, z: z + (rand() - 0.5) * 4 }, 0.5 + rand() * 1.1, spun(), hex(biome.rock), 0, rand());
    }
    const tufts = id === "gate" ? 2200 : 6000;
    for (let i = 0; i < tufts; i++) props.tuft.put({ x: (rand() - 0.5) * 230, y: 0, z: (rand() - 0.5) * 230 }, 0.7 + rand() * 0.6, spun(), hex(biome.tuft[i % 3]), 0, rand());
    for (const p of Object.values(props)) p.flush();
  }
}
