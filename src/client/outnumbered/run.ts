// A run: three acts, the roads through them, and what waits at each stop. All of it follows from one number, so that
// everyone in a party who has that number has the same map.

import type { BossId } from "./boss";
import { cast, type BeastId } from "./beasts";
import type { KindId } from "./foes/kinds";
import { rng } from "../pixel3d/models";

export type StopKind = "battle" | "elite" | "shrine" | "market" | "camp" | "boss";
export type Goal = "rout" | "totems" | "stand" | "warlord" | "caravan" | "elite" | "boss";
/** Something odd about the day. */
export type Twist = "powder" | "swarm" | "gilded" | "thin" | "storm" | "rain";
export const TWISTS: Record<Twist, { name: string; say: string }> = {
  powder: { name: "Powder day", say: "They have left kegs lying about" },
  swarm: { name: "Too many", say: "Half as many again" },
  gilded: { name: "Gold fever", say: "Gilded goblins, running about with full sacks" },
  thin: { name: "Thin air", say: "Everything thrown flies further" },
  storm: { name: "Thunderhead", say: "Lightning strikes at random, them and you" },
  rain: { name: "Downpour", say: "Everyone is already Wet" },
};
/** What is there besides gold: a boon, a rare one, a relic. `beast` is whoever leads them there. */
export type Prize = "boon" | "rare" | "relic" | "none";
export interface Stop { id: number; row: number; col: number; kind: StopKind; goal: Goal | null; twist: Twist | null; prize: Prize; to: number[]; beast?: BeastId }
export type LandId = "greenwood" | "barrows" | "road" | "gate";
export interface Act { land: LandId; name: string; say: string; host: 0 | 1 | 2 | 3; boss: BossId; stops: Stop[] }

export const ROWS_IN_ACT = 6;
const LANDS: Record<LandId, Omit<Act, "stops" | "land">> = {
  greenwood: { name: "The Greenwood", say: "Goblins, and more goblins", host: 0, boss: "warchief" },
  barrows: { name: "The Barrows", say: "Whatever is buried here will not stay buried", host: 2, boss: "lich" },
  road: { name: "The King's Road", say: "Men who were paid to stop you", host: 1, boss: "titan" },
  gate: { name: "The Burning Gate", say: "It has been left open", host: 3, boss: "prince" },
};
export const GOALS: Record<Goal, { name: string; say: string }> = {
  rout: { name: "Rout", say: "Beat them all" },
  totems: { name: "Silence them", say: "Break whatever is calling them" },
  stand: { name: "Hold the beacon", say: "Keep a hero in the circle until it is lit" },
  warlord: { name: "Take the head", say: "Kill their champion. The rest will run" },
  caravan: { name: "Raid", say: "Smash the wagons before they get away" },
  elite: { name: "Champions", say: "A monster, a champion, and a crowd to watch" },
  boss: { name: "Boss", say: "" },
};
export const STOPS: Record<StopKind, { name: string; say: string }> = {
  battle: { name: "Battle", say: "" },
  elite: { name: "Champions", say: "Hard, but a relic if you win" },
  shrine: { name: "Shrine", say: "A bargain" },
  market: { name: "Market", say: "Spend your gold" },
  camp: { name: "Camp", say: "Rest, or train" },
  boss: { name: "Boss", say: "The end of the act" },
};

const pick = <T,>(rand: () => number, list: readonly T[]) => list[Math.floor(rand() * list.length)];

function act(rand: () => number, land: LandId): Act {
  const rows: Stop[][] = [], goals: Goal[] = ["rout", "totems", "stand", "warlord", "caravan"];
  let id = 0, last: Goal = "rout";
  const stop = (row: number, col: number, kind: StopKind): Stop => {
    let goal: Goal | null = kind === "battle" ? "rout" : kind === "elite" ? "elite" : kind === "boss" ? "boss" : null;
    if (kind === "battle" && row > 0) { do goal = pick(rand, goals); while (goal === last); last = goal; }
    const prize: Prize = kind === "battle" ? (rand() < 0.24 && row > 0 ? "rare" : "boon") : kind === "elite" || kind === "boss" ? "relic" : "none";
    const twist = kind === "battle" && row > 0 && rand() < 0.38 ? pick(rand, Object.keys(TWISTS) as Twist[]) : null;
    return { id: id++, row, col, kind, goal, twist, prize, to: [] };
  };
  for (let row = 0; row < ROWS_IN_ACT; row++) {
    const kinds: StopKind[] = row === 0 ? ["battle"] : row === 1 ? ["battle", "battle"] : row === 2 ? ["battle", pick(rand, ["market", "shrine"] as const), "battle"] : row === 3 ? ["elite", "battle", pick(rand, ["shrine", "battle"] as const)] : row === 4 ? ["battle", pick(rand, ["shrine", "elite"] as const), "battle"] : ["market", "camp"];
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    rows.push(kinds.map((k, col) => stop(row, col, k)));
  }
  rows.push([stop(ROWS_IN_ACT, 0, "boss")]);
  // Each leads on to those nearest it, and every stop can be reached from somewhere.
  const spot = (s: Stop, row: Stop[]) => (row.length === 1 ? 0.5 : s.col / (row.length - 1));
  for (let i = 0; i + 1 < rows.length; i++) {
    const here = rows[i], next = rows[i + 1];
    for (const s of here) {
      const near = [...next].sort((a, b) => Math.abs(spot(a, next) - spot(s, here)) - Math.abs(spot(b, next) - spot(s, here)));
      s.to = near.slice(0, here.length === 1 ? next.length : Math.min(2, near.length)).map((n) => n.id);
    }
    for (const n of next) if (!here.some((s) => s.to.includes(n.id))) [...here].sort((a, b) => Math.abs(spot(a, here) - spot(n, next)) - Math.abs(spot(b, here) - spot(n, next)))[0].to.push(n.id);
    for (const s of here) s.to.sort((a, b) => a - b);
  }
  return { land, ...LANDS[land], stops: rows.flat() };
}

export class Run {
  readonly acts: Act[];
  /** Which act, and which stop in it. */
  act = 0;
  at = 0;
  /** Ids of the stops passed in this act. */
  passed: number[] = [];

  constructor(readonly seed: number, readonly threat = 0) {
    const rand = rng(seed);
    this.acts = [act(rand, "greenwood"), act(rand, rand() < 0.5 ? "barrows" : "road"), act(rand, "gate")];
    cast(seed, this.acts);
  }
  get land(): Act { return this.acts[this.act]; }
  get stop(): Stop { return this.land.stops[this.at]; }
  /** How far along, from 0 at the start to 20 at the end. */
  get depth(): number { return this.act * (ROWS_IN_ACT + 1) + this.stop.row; }
  /** Where the road goes from here. After a boss, the next act; after the last, nowhere. */
  get next(): number[] { return this.stop.kind === "boss" ? (this.act < 2 ? [0] : []) : this.stop.to; }
  go(to: number): boolean {
    if (!this.next.includes(to)) return false;
    if (this.stop.kind === "boss") (this.act++), (this.passed = []);
    else this.passed.push(this.at);
    this.at = to;
    return true;
  }
  /** Stand somewhere, as a party has said it does. */
  set(act: number, at: number, passed: number[]): void {
    this.act = Math.min(2, Math.max(0, act | 0));
    this.at = Math.min(this.land.stops.length - 1, Math.max(0, at | 0));
    this.passed = passed.slice(0, 12);
  }
}

// ---- who fights ----

/** Shares of a crowd by how far into its act it comes, for each host. The large and the clever are counted, not shared. */
export interface Ranks { crowd: [KindId, number][]; some: [KindId, number][]; lead: KindId; caller: KindId; elite: KindId[] }
export function ranks(host: number, row: number, act: number): Ranks {
  const late = row >= 3 ? 1 : 0, on = (n: number) => (row >= n ? 1 : 0);
  if (host === 0) return { crowd: [["grunt", 0.86 - 0.08 * on(1)], ["slinger", 0.12 * on(1)]], some: [["bomber", 5 + 3 * on(2) + 3 * late], ["shaman", on(2) * (1 + late)], ["ogre", on(1) + late]], lead: "ogre", caller: "totem", elite: ["ogre", "shaman"] };
  if (host === 1) return { crowd: [["sword", 0.5], ["pike", 0.32], ["archer", 0.12]], some: [["mage", 6 + 3 * late], ["champion", on(1) + late], ["gravecaller", 0]], lead: "champion", caller: "drum", elite: ["champion", "champion"] };
  if (host === 2) return { crowd: [["rattler", 0.8], ["boneguard", 0.1 + 0.05 * late], ["bonebow", 0.1]], some: [["wraith", 3 + 3 * on(2) + 2 * late], ["gravecaller", 1 + late], ["crypt", on(1) + late]], lead: "crypt", caller: "obelisk", elite: ["crypt", "wraith"] };
  return { crowd: [["imp", 0.8], ["fiend", 0.12]], some: [["cultist", 7 + 3 * late], ["tormentor", 1 + on(2) + late], ["brute", on(1) + late], ["wraith", act > 1 ? 2 * late : 0]], lead: "brute", caller: "rift", elite: ["brute", "tormentor"] };
}
