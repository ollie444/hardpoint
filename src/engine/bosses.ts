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
  {
    id: "boss:gravelking", league: "pit", name: "GRAVEL KING", mech: "SCRAP THRONE",
    blurb: "Rules the Pit from a crown of rebar. Charges first, asks never.",
    personality: "brawler", difficulty: "veteran",
    loadout: build("mule", 1, ["tusk", "armblade"]),
  },
  {
    id: "boss:metronome", league: "regional", name: "THE METRONOME", mech: "TEMPO",
    blurb: "Keeps perfect time. Every cut lands on the beat you didn't hear.",
    personality: "brawler", difficulty: "veteran",
    loadout: build("ronin", 2, ["katana", "lamellar", "wingstep"]),
  },
  {
    id: "boss:saintrivet", league: "national", name: "SAINT RIVET", mech: "RELIQUARY",
    blurb: "The nation's armoured saint. Holds the centre and lets you break on it.",
    personality: "cautious", difficulty: "ace",
    loadout: build("rampart", 2, [["ablative", 2], "towershield", "anchorspikes"]),
  },
  {
    id: "boss:nullcrown", league: "crucible", name: "NULL CROWN", mech: "ABSENCE",
    blurb: "The world champion. Pulls the arena out from under you.",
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
