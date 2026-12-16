// The league champions: one per league, each the boss of its chapter of the career. Beat one in its title bout to
// move up a league, and its mech becomes a prebuilt you can fly in multiplayer, in the champion's own skin.
//
// Their builds are placeholders until the module and card rework; change them here and both the career boss and
// the multiplayer prebuilt follow. Names, colours and the skin art (src/client/gfx/skinsart.ts) are kept apart from
// the rules, so the story can rename them without touching anything else.

import { buildLoadout, type Loadout, type Prebuilt } from "./catalogue";
import type { League } from "./venues";

export interface Boss {
  /** Also the prebuilt's build id in multiplayer, and the skin's id. */
  id: string;
  league: League;
  /** The pilot. */
  name: string;
  /** Their mech. */
  mech: string;
  /** One line for the boss card and the multiplayer hangar. */
  blurb: string;
  personality: Prebuilt["personality"];
  difficulty: "rookie" | "veteran" | "ace";
  loadout: Loadout;
}

const build = (frame: string, mk: number, modules: (string | [string, number])[]): Loadout => ({ ...buildLoadout(frame, mk, modules) });

export const BOSSES: Boss[] = [
  // ids are kept from the first placeholders (saves keep them): Mags Vey was the Gravel King, and so on
  {
    id: "boss:gravelking", league: "pit", name: "MAGS VEY", mech: "JUNKYARD DOG",
    blurb: "The Scrap Saint. Ugly, fast, and happy to break itself to break you.",
    personality: "brawler", difficulty: "veteran",
    loadout: build("tinder", 1, ["jaws", "allin"]),
  },
  {
    id: "boss:metronome", league: "regional", name: "CASSIAN ROOK", mech: "AURELIUS",
    blurb: "The Golden Boy. Rook Industries' finest: never there when you swing.",
    personality: "sniper", difficulty: "veteran",
    loadout: build("kitehawk", 2, ["visor", "missilepod", "sprint"]),
  },
  {
    id: "boss:saintrivet", league: "national", name: "SERA KADE", mech: "EVENT HORIZON",
    blurb: "The Last Mentor. Decides where you stand, then what you hold.",
    personality: "cautious", difficulty: "ace",
    loadout: build("weaver", 2, ["predictive", ["harpoon", 2], "cache"]),
  },
  {
    id: "boss:nullcrown", league: "crucible", name: "THE CROWN", mech: "CROWN-0",
    blurb: "The Unbeaten. Four Crucibles. No known builder. Learns you.",
    personality: "edgehunter", difficulty: "ace",
    loadout: build("spindle", 2, [["emp", 2], "gravitywell", ["harpoon", 2]]),
  },
];

export const bossOf = (league: League): Boss => BOSSES.find((b) => b.league === league)!;
export const bossById = (id: string): Boss | undefined => BOSSES.find((b) => b.id === id);
export const isBossBuild = (build: string): boolean => build.startsWith("boss:");

/** Each champion's mech as a multiplayer prebuilt: their build exactly, flown in their skin. */
export const BOSS_PREBUILTS: Prebuilt[] = BOSSES.map((b) => ({
  id: b.id,
  name: b.mech,
  blurb: `${b.name}'S MECH. ${b.blurb}`,
  personality: b.personality,
  loadout: { ...b.loadout, skin: b.id },
}));
