// The rules by which the elements meet. A skill can prime: it leaves a condition on whoever it hits. A skill can
// detonate: it sets off the condition it finds, and what happens depends on both. Some do both.

import { CLAY_ART, FIRE_ART, ICE_ART, LIFT_ART, MUD_ART, RAIN_ART, WATER_ART, WHIRL_ART, ZAP_ART } from "./art";
import type { ElementId } from "./hero";

export type Prime = "wet" | "aflame" | "airborne" | "grounded" | "charged" | "frozen" | "baked";
/** What can be set off: a condition, or one of the two skills that hang about. */
export type Row = Prime | "storm" | "whirl";
export type Part = "prime" | "detonate" | "both";

export const ROWS: Record<Row, { name: string; art: string[]; how: string }> = {
  wet: { name: "Wet", art: WATER_ART, how: "Slowed" },
  aflame: { name: "Aflame", art: FIRE_ART, how: "Burns and panics" },
  airborne: { name: "Airborne", art: LIFT_ART, how: "Helpless in the air" },
  grounded: { name: "Grounded", art: MUD_ART, how: "Caked in mud, slowed" },
  charged: { name: "Charged", art: ZAP_ART, how: "Twitches and stops" },
  frozen: { name: "Frozen", art: ICE_ART, how: "Can't move. Air on Wet" },
  baked: { name: "Baked", art: CLAY_ART, how: "Can't move. Fire on Grounded" },
  storm: { name: "Rainstorm", art: RAIN_ART, how: "Hit the cloud" },
  whirl: { name: "Whirlwind", art: WHIRL_ART, how: "Hit the funnel" },
};
export const ROW_IDS = Object.keys(ROWS) as Row[];

/** What happens, and whether it is one to avoid. */
export interface Cell { name: string; say: string; bad?: boolean }
export const BOOK: Record<Row, Record<ElementId, Cell>> = {
  wet: {
    earth: { name: "Quagmire", say: "The ground swallows them, and everyone near is Grounded" },
    fire: { name: "Steam Burst", say: "Bursts into scalding steam" },
    water: { name: "Geyser", say: "A spout hurls them up and soaks the rest" },
    lightning: { name: "Electrocute", say: "Arcs leap from one Wet enemy to the next" },
    air: { name: "Deep Freeze", say: "Turns them to ice: Frozen" },
  },
  aflame: {
    earth: { name: "Magma", say: "Throws lava that burns where it lands" },
    fire: { name: "Combustion", say: "Explodes, and sets off others Aflame" },
    water: { name: "Doused", say: "Just puts them out", bad: true },
    lightning: { name: "Overload", say: "A blast that throws everyone back" },
    air: { name: "Wildfire", say: "The flames jump to everyone near" },
  },
  airborne: {
    earth: { name: "Meteor", say: "Comes down inside a boulder" },
    fire: { name: "Firework", say: "Bursts overhead and rains fire" },
    water: { name: "Cannonball", say: "Shot off through the ranks" },
    lightning: { name: "Skybolt", say: "Draws a bolt that forks to the ground" },
    air: { name: "Slipstream", say: "Thrown far higher, to land far harder" },
  },
  grounded: {
    earth: { name: "Stone Spikes", say: "Spikes shoot up beneath them" },
    fire: { name: "Bake", say: "Fires the mud into clay: Baked" },
    water: { name: "Rinsed", say: "Just washes them clean", bad: true },
    lightning: { name: "Earthed", say: "Runs into the ground and does little", bad: true },
    air: { name: "Splatter", say: "Flings the mud over those behind" },
  },
  charged: {
    earth: { name: "Magnet", say: "Drags in everyone near, then crushes them" },
    fire: { name: "Flash Bomb", say: "A flash that stuns all around" },
    water: { name: "Short Circuit", say: "The charge floods into everyone near" },
    lightning: { name: "Repulse", say: "Like charges: everyone else is flung away" },
    air: { name: "Storm Orb", say: "A small ball of lightning rides the wind" },
  },
  frozen: {
    earth: { name: "Shatter", say: "Bursts into shards of ice" },
    fire: { name: "Thaw", say: "Only melts them: Wet again", bad: true },
    water: { name: "Glacier", say: "The ice spreads to everyone near" },
    lightning: { name: "Superconductor", say: "Beams join up the Frozen and cut all between" },
    air: { name: "Hailstorm", say: "The ice whirls about as hail" },
  },
  baked: {
    earth: { name: "Crumble", say: "Smashed to rubble that bowls others over" },
    fire: { name: "Clay Bomb", say: "Glows, then goes off like a bomb" },
    water: { name: "Dissolve", say: "Only softens them: Grounded again", bad: true },
    lightning: { name: "Golem", say: "The clay comes alive and fights for you" },
    air: { name: "Sandstorm", say: "Worn to sand that blinds and scours" },
  },
  storm: {
    earth: { name: "Mudfall", say: "Rains mud: Grounded" },
    fire: { name: "Scalding Mist", say: "Boils into a cloud of steam" },
    water: { name: "Flood", say: "Wider, heavier and longer" },
    lightning: { name: "Thunderstorm", say: "Bolts strike whoever is under it" },
    air: { name: "Blizzard", say: "Turns to snow: Frozen" },
  },
  whirl: {
    earth: { name: "Rock Twister", say: "Boulders fly round in it" },
    fire: { name: "Fire Tornado", say: "Sets Aflame all it swallows" },
    water: { name: "Waterspout", say: "Soaks all it swallows and all around" },
    lightning: { name: "Plasma Twister", say: "Lashes out with arcs: Charged" },
    air: { name: "Cyclone", say: "Half as wide again, and lasts longer" },
  },
};
