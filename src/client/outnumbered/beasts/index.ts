// Every beast, by the land it belongs to: the first of each is one of the great and shares the end of the act with whoever
// was there before, and the other six wait at the stops along the way.

import type { Act, LandId } from "../run";
import type { BossId } from "../boss";
import { rng } from "../../pixel3d/models";
import { BARROWS } from "./barrows";
import { GATE } from "./gate";
import { GREENWOOD } from "./greenwood";
import type { Kind } from "./kinds";
import { ROAD } from "./road";

export type BeastId = keyof typeof GREENWOOD | keyof typeof BARROWS | keyof typeof ROAD | keyof typeof GATE;
export const BEASTS: Record<BeastId, Kind> = { ...GREENWOOD, ...BARROWS, ...ROAD, ...GATE };
export const isBeast = (id: string): id is BeastId => id in BEASTS;
const ids = (of: object) => Object.keys(of) as BeastId[];
export const OF_LAND: Record<LandId, BeastId[]> = { greenwood: ids(GREENWOOD), barrows: ids(BARROWS), road: ids(ROAD), gate: ids(GATE) };

/** What each looks like, in a line. */
export const SHAPES: Record<BeastId, string> = {
  oldroot: "A low, long, six-legged beast under an enormous crown of tree antlers",
  tusker: "A long boar with a log strapped to its face",
  bogbelly: "A squat toad with a cooking pot on its back",
  stiltking: "A tiny king on four spindly stilts",
  boomwick: "A walking barrel with a mortar for a hat",
  hivefather: "A bear with a beehive growing out of its back",
  bramble: "A spiky ball with a small snout",
  knell: "A gothic church on eight long bone legs",
  moll: "A hunched giant dragging a coffin",
  pallbearers: "A coffin carried by four skeletons",
  threefold: "A three-headed bone dog with a spine of gravestones",
  sorrow: "A robed stone statue with a sword and one broken wing",
  crowtom: "A giant hunched crow with blades for wings",
  abbot: "A melting candle in a monk's robe",
  bastion: "A long-necked dragon on wheels, with wings made of shields",
  bulwark: "Two giant shields with a small helmet between them",
  portcullis: "A tall knight with a gate for a weapon",
  motley: "A lanky puppet jester on glowing strings",
  ironlegs: "A crab with a ballista on its back",
  sovereign: "A griffon with banner wings",
  toll: "A fat ogre with a barrier for an arm",
  ixara: "A seated figure with six arms in front of a giant round disc",
  skorr: "A demon blacksmith whose left hand is an anvil",
  cinderjaw: "A very long, low crocodile with a huge jaw",
  twins: "Two mirrored dancers joined by one long chain",
  lidless: "A floating eye inside a ring of stone petals",
  vex: "A thin preacher under a giant pipe organ",
  scorchwing: "A moth with huge patterned wings",
};

/** Whose place each takes: its health is measured against theirs. */
export const ELDERS: Record<LandId, "warchief" | "lich" | "titan" | "prince"> = { greenwood: "warchief", barrows: "lich", road: "titan", gate: "prince" };
export const elderOf = (id: BossId): "warchief" | "lich" | "titan" | "prince" => {
  if (!isBeast(id)) return id;
  return ELDERS[(Object.keys(OF_LAND) as LandId[]).find((l) => OF_LAND[l].includes(id))!];
};

/**
 * Who waits where. It follows from the run's seed, like the road itself, but on dice of its own, so that the road is what it
 * always was. None of the lesser ones comes back in an act until all six have been seen.
 */
export function cast(seed: number, acts: Act[]): void {
  const rand = rng(seed * 7 + 4099);
  for (const act of acts) {
    const [great, ...lesser] = OF_LAND[act.land];
    act.boss = rand() < 0.5 ? great : ELDERS[act.land];
    let bag = [...lesser];
    for (const stop of act.stops) {
      if (stop.goal !== "elite" && stop.goal !== "warlord") continue;
      if (!bag.length) bag = [...lesser];
      stop.beast = bag.splice(Math.floor(rand() * bag.length), 1)[0];
    }
  }
}
