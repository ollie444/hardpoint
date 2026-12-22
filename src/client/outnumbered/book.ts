// The rules by which the elements meet. A skill can prime: it leaves a condition on whoever it hits. A skill can
// detonate: it sets off the condition it finds, and what happens depends on both. Some do both.

import { CLAY_ART, CURSE_ART, FIRE_ART, ICE_ART, LIFT_ART, MUD_ART, RAIN_ART, SUN_ART, WATER_ART, WHIRL_ART, ZAP_ART } from "./art";
import type { ElementId } from "./heroes";

export type Prime = "wet" | "aflame" | "airborne" | "grounded" | "charged" | "frozen" | "baked" | "judged" | "cursed";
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
  judged: { name: "Judged", art: SUN_ART, how: "Takes half as much again" },
  cursed: { name: "Cursed", art: CURSE_ART, how: "Withers, and hits softly" },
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
    steel: { name: "Water Blades", say: "The blow flings the water off as blades" },
    light: { name: "Rainbow", say: "Splits the light into five beams" },
    shadow: { name: "Drown", say: "A black pool drags down whoever is near" },
  },
  aflame: {
    earth: { name: "Magma", say: "Throws lava that burns where it lands" },
    fire: { name: "Combustion", say: "Explodes, and sets off others Aflame" },
    water: { name: "Doused", say: "Just puts them out", bad: true },
    lightning: { name: "Overload", say: "A blast that throws everyone back" },
    air: { name: "Wildfire", say: "The flames jump to everyone near" },
    steel: { name: "Forge", say: "Showers those behind with molten sparks" },
    light: { name: "Solar Flare", say: "Goes up as a column of sun" },
    shadow: { name: "Soulfire", say: "Violet flames fly off and hunt others" },
  },
  airborne: {
    earth: { name: "Meteor", say: "Comes down inside a boulder" },
    fire: { name: "Firework", say: "Bursts overhead and rains fire" },
    water: { name: "Cannonball", say: "Shot off through the ranks" },
    lightning: { name: "Skybolt", say: "Draws a bolt that forks to the ground" },
    air: { name: "Slipstream", say: "Thrown far higher, to land far harder" },
    steel: { name: "Home Run", say: "Batted over the horizon, through everyone" },
    light: { name: "Constellation", say: "Beams join up all who are in the air" },
    shadow: { name: "Undertaker", say: "Snatched down and buried" },
  },
  grounded: {
    earth: { name: "Stone Spikes", say: "Spikes shoot up beneath them" },
    fire: { name: "Bake", say: "Fires the mud into clay: Baked" },
    water: { name: "Rinsed", say: "Just washes them clean", bad: true },
    lightning: { name: "Earthed", say: "Runs into the ground and does little", bad: true },
    air: { name: "Splatter", say: "Flings the mud over those behind" },
    steel: { name: "Ground Pound", say: "A ring of earth throws up everyone around" },
    light: { name: "Bloom", say: "Flowers burst up, which heal heroes and root enemies" },
    shadow: { name: "Open Grave", say: "Hands come up and hold all who are near" },
  },
  charged: {
    earth: { name: "Magnet", say: "Drags in everyone near, then crushes them" },
    fire: { name: "Flash Bomb", say: "A flash that stuns all around" },
    water: { name: "Short Circuit", say: "The charge floods into everyone near" },
    lightning: { name: "Repulse", say: "Like charges: everyone else is flung away" },
    air: { name: "Storm Orb", say: "A small ball of lightning rides the wind" },
    steel: { name: "Thunderclap", say: "The blow cracks like thunder through those behind" },
    light: { name: "Nova", say: "A star swells, then bursts" },
    shadow: { name: "Black Hole", say: "Everything near falls in, and is crushed" },
  },
  frozen: {
    earth: { name: "Shatter", say: "Bursts into shards of ice" },
    fire: { name: "Thaw", say: "Only melts them: Wet again", bad: true },
    water: { name: "Glacier", say: "The ice spreads to everyone near" },
    lightning: { name: "Superconductor", say: "Beams join up the Frozen and cut all between" },
    air: { name: "Hailstorm", say: "The ice whirls about as hail" },
    steel: { name: "Ice Breaker", say: "Splinters fly on through the ranks" },
    light: { name: "Refraction", say: "One beam goes in and six come out" },
    shadow: { name: "Black Ice", say: "The cold turns bad: all near are Cursed" },
  },
  baked: {
    earth: { name: "Crumble", say: "Smashed to rubble that bowls others over" },
    fire: { name: "Clay Bomb", say: "Glows, then goes off like a bomb" },
    water: { name: "Dissolve", say: "Only softens them: Grounded again", bad: true },
    lightning: { name: "Golem", say: "The clay comes alive and fights for you" },
    air: { name: "Sandstorm", say: "Worn to sand that blinds and scours" },
    steel: { name: "Potshot", say: "Smashed into a volley of shards" },
    light: { name: "Idol", say: "Turns to gold. The rest stop to stare" },
    shadow: { name: "Haunted Clay", say: "Something moves in, runs at the others and bursts" },
  },
  judged: {
    earth: { name: "Tombstone", say: "A slab falls out of the sky on them" },
    fire: { name: "Pyre", say: "A tall flame, and another at each of the Judged" },
    water: { name: "Absolved", say: "Just washes the mark away", bad: true },
    lightning: { name: "Smite", say: "A bolt for each of the Judged near by" },
    air: { name: "Ascension", say: "Floats up in glory, and is dropped" },
    steel: { name: "Execution", say: "Dies at once, and those beside are cut down" },
    light: { name: "Radiance", say: "Bursts, and marks others" },
    shadow: { name: "Eclipse", say: "Light and dark cancel out, violently" },
  },
  cursed: {
    earth: { name: "Boneyard", say: "Great bones stab up out of the ground" },
    fire: { name: "Hellfire", say: "Violet fire that leaps on as they die" },
    water: { name: "Miasma", say: "A cloud that rots whoever is in it" },
    lightning: { name: "Soul Arc", say: "Leaps through the Cursed and shakes shades out of them" },
    air: { name: "Wail", say: "A scream that scatters them in terror" },
    steel: { name: "Reaping", say: "Souls fly off, cut others down and heal you" },
    light: { name: "Purged", say: "Only cures them", bad: true },
    shadow: { name: "Doom", say: "All the Cursed near suffer it together" },
  },
  storm: {
    earth: { name: "Mudfall", say: "Rains mud: Grounded" },
    fire: { name: "Scalding Mist", say: "Boils into a cloud of steam" },
    water: { name: "Flood", say: "Wider, heavier and longer" },
    lightning: { name: "Thunderstorm", say: "Bolts strike whoever is under it" },
    air: { name: "Blizzard", say: "Turns to snow: Frozen" },
    steel: { name: "Blade Rain", say: "It rains swords" },
    light: { name: "Sunshower", say: "Heals heroes, and enemies are Judged" },
    shadow: { name: "Black Rain", say: "Rots whoever it falls on: Cursed" },
  },
  whirl: {
    earth: { name: "Rock Twister", say: "Boulders fly round in it" },
    fire: { name: "Fire Tornado", say: "Sets Aflame all it swallows" },
    water: { name: "Waterspout", say: "Soaks all it swallows and all around" },
    lightning: { name: "Plasma Twister", say: "Lashes out with arcs: Charged" },
    air: { name: "Cyclone", say: "Half as wide again, and lasts longer" },
    steel: { name: "Blade Storm", say: "Axes go round in it" },
    light: { name: "Burning Halo", say: "A turning ring of sunlight: Judged" },
    shadow: { name: "Wailing Vortex", say: "Drags from further, and all in it are Cursed" },
  },
};
