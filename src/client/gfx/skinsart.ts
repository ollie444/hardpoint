// The league champions' skins: each champion's mech drawn whole, in the champion's own colours, instead of a
// frame with parts bolted on. Same character-map key as framesart.ts, except that the armour (a-e, A), the
// steel (0-5, S) and the maker colours (M m L K) come from the skin; the glow (g h) stays the pilot's colour, so
// two pilots flying the same champion can still tell their mechs apart.
//
// Ids match the bosses in src/engine/bosses.ts.

import type { FrameArt } from "./framesart";

export interface SkinArt {
  art: FrameArt;
  /** Armour, dark to light (5). */
  armor: string[];
  /** Steel, dark to light (6). */
  steel: string[];
  /** Main, accent and dark: what M, K and m paint (L is the main colour lit). */
  colors: [string, string, string];
}

// ------------------------------------------------------------------------------------------------ MAGS VEY: JUNKYARD DOG
// The Undercard's champion: a hunched scrapyard brute in rusted plate and hazard stripes, a crown of rebar on its head and a
// throne of welded junk on its back.

const SCRAP_THRONE: SkinArt = {
  armor: ["#2e170e", "#5e2c14", "#8f4219", "#c06a2a", "#e6a052"],
  steel: ["#120e0c", "#2a221c", "#463a30", "#685748", "#8f7c68", "#b8a48c"],
  colors: ["#f2c230", "#ffe680", "#7a5a10"],
  art: {
    torso: [
      "...........Y.Y.Y......",
      "...........3Y3Y3......",
      "...........YYYYY......",
      "..........eeeeeee.....",
      "..........dAAA0gg0....",
      "..........dAAA0hg0....",
      "....eeeeeedAAAA000....",
      "...edddddddAAAAAAAc...",
      "..edAAAAAAAAAAAAAAAc..",
      "..dAA3AAAAA4AAAAAAAb..",
      "..dAAAAMxMxMxMxMAAAb..",
      "..dA3AAAAAAAAAAAAAAb..",
      "..cAAAAA2222AAAAAAb...",
      "..cAAAAA2p22AAAAAAb...",
      "...bbbbbbbbbbbbbbb....",
    ],
    at: [-10, -12],
    box: [2, 8, 17, 6],
    face: [18, 4],
    anchors: { head: [12, 2], armR: [12, 8] },
    // the throne: a backrest of welded plate with rebar sticking out of it
    rear: {
      art: [
        "3..4..3..",
        "3..3.43..",
        "S4SSSSS..",
        "SMxMxMS..",
        "SSS2SSS..",
        "S3SSSSS..",
        "SSSS2SS..",
        "SS3SSS...",
      ],
      at: [0, -1],
      lit: true,
    },
    leg: [
      ".333333..",
      "SSSSSSS..",
      "SS3SSSSS.",
      "eddddddc.",
      "dcccccbb.",
      "SS2SSSS..",
      "SS2SS3SS.",
      "2SS2SSSSS",
      "M4x4444xM",
      "2x3x3x3x2",
      ".1111111.",
    ],
    squash: 2,
    legX: [-8, 0],
    greave: [0, 5, 7],
    hipW: 13,
    pauldron: { art: ["3..3..", "3443..", "2AAAd.", "cA3Ac.", ".bbbb."], at: [0, -2] },
    arm: "heavy",
    hand: "fist",
  },
};

// ------------------------------------------------------------------------------------------------ CASSIAN ROOK: AURELIUS
// The Regional champion: an immaculate duellist in white and gold, a clock face for a chest, a great gear turning on
// its back and a metronome's arm for a helmet crest.

const TEMPO: SkinArt = {
  armor: ["#5c5a66", "#9a98a8", "#cfcdd8", "#eeedf4", "#ffffff"],
  steel: ["#1a160c", "#3a3018", "#5e4c22", "#8a6e2c", "#c09a3c", "#f0d070"],
  colors: ["#e0b040", "#ffe680", "#7a5a18"],
  art: {
    torso: [
      ".............5.....",
      "............4......",
      "...........3.......",
      "..........eKe......",
      ".........eddde.....",
      ".......MMMMMMMM....",
      "...........0gg0....",
      "...........dAAd....",
      "......eeeeedAAAc...",
      ".....eddddddAAAAc..",
      "....edAA111AAAAAAc.",
      "....dAA1W3W1AAAAAb.",
      "....dAA13Y31AAAAAb.",
      "....dAA1W3W1AAAAAb.",
      "....cAAA111AAAAAb..",
      "....bMbMbMbMbMbb...",
      "....b..b..b..b.....",
    ],
    at: [-11, -14],
    box: [4, 10, 14, 6],
    face: [15, 6],
    anchors: { head: [12, 4], armR: [13, 9] },
    // the escapement gear on its back
    rear: {
      art: [
        "....4....",
        ".4.444.4.",
        "..43334..",
        ".4322234.",
        "4432x2344",
        ".4322234.",
        "..43334..",
        ".4.444.4.",
        "....4....",
      ],
      at: [-1, 5],
      lit: true,
    },
    leg: [
      ".333...",
      ".SSS...",
      ".S4S...",
      ".SSS...",
      "edddc..",
      "dKcKb..",
      ".dAAc..",
      ".dKKc..",
      ".cAAb..",
      ".bAAb..",
      ".2S2...",
      "234443.",
      "1111x..",
    ],
    squash: 3,
    legX: [-7, 1],
    greave: [1, 6, 3],
    hipW: 10,
    pauldron: { art: ["MMMMMM", "dAAAAd", "KAKAKc", "dAAAAc", "bbbbbb"], at: [-1, -1] },
    arm: "std",
    hand: "katana",
  },
};

// ------------------------------------------------------------------------------------------------ SERA KADE: EVENT HORIZON
// The Prime champion: a plain armoured shape in slate with cold teal light, a ring over its hood. (The shape is still
// the first placeholder's: rows of rivets and a cross of glass in its chest.)

const RELIQUARY: SkinArt = {
  armor: ["#1a1d24", "#2e333e", "#4a505e", "#6c7382", "#9aa1ae"],
  steel: ["#0c0e12", "#1a1e26", "#2c323e", "#464e5e", "#6c7688", "#a0aabb"],
  colors: ["#5fd6c8", "#c8fff6", "#1c4e4a"],
  art: {
    torso: [
      "............YYYYY.......",
      "...........Y.....Y......",
      "............YYYYY.......",
      "............eeeee.......",
      "...........edddde.......",
      "...........dAAgAA.......",
      "...........dAgggA.......",
      "eeeeeeeeeeeeeeeeeeeee...",
      "dMMMMMMMMMMMMMMMMMMMMe..",
      "dA3AA3AA3AA3AA3AA3AAAb..",
      "dAAAAAAAAMMMAAAAAAAAAb..",
      "dAAAAAAAAMKMAAAAAAAAAb..",
      "dAAAAAAMMMKMMMAAAAAAAb..",
      "dAAAAAAMKKKKKMAAAAAAAb..",
      "dAAAAAAMMMKMMMAAAAAAAb..",
      "cAAAAAAAAMKMAAAAAAAAAb..",
      "cAAAAAAAAMMMAAAAAAAAAb..",
      "cA3AA3AA3AA3AA3AA3AAb...",
      ".cMMMMMMMMMMMMMMMMMMb...",
      ".bAAAb.bAAAAb.bAAAAb....",
      "..bbb...bbbb...bbbb.....",
    ],
    at: [-11, -16],
    box: [0, 8, 22, 10],
    face: [17, 5],
    anchors: { head: [13, 4], armR: [14, 9], armL: [3, 9] },
    leg: [
      ".333333...",
      "SSSSSSS...",
      "SSSSSSSS..",
      "SSS3SSSS..",
      "edddddddc.",
      "dMMMMMMbb.",
      "SSSSSSS...",
      "2SSSSSSS..",
      "2SSS3SSS..",
      "eddddddddd",
      "dMMMMMMMMc",
      "1111111111",
    ],
    squash: 3,
    legX: [-10, 1],
    greave: [0, 6, 8],
    hipW: 17,
    pauldron: { art: [".eeeee.", "eMMMMMd", "dA3A3Ac", "cAAAAAb", ".bbbbb."], at: [-1, -1] },
    arm: "heavy",
    hand: "spike",
  },
};

// ------------------------------------------------------------------------------------------------ THE CROWN: CROWN-0
// The world champion: a tall, thin shape in black chrome with crimson channels, a void where its heart should be, spider legs folded
// at its back and a crown that floats a hand's width over its head.

const ABSENCE: SkinArt = {
  armor: ["#050507", "#0f1014", "#1d1f26", "#33363f", "#5a5e6a"],
  steel: ["#040405", "#0c0c10", "#18191f", "#282a33", "#40434f", "#666a78"],
  colors: ["#ff2a3a", "#ffb0b6", "#6a0a12"],
  art: {
    torso: [
      "........K.K.K.....",
      "........KLKLK.....",
      ".........MMM......",
      "..................",
      ".........eee......",
      "........eAAAe.....",
      "........dA0g0.....",
      "........dAAA0.....",
      ".....m..cAAAc.m...",
      ".....MmeeeeeeemM..",
      ".....dAAAAAAAAAAc.",
      ".....dAAAxxxAAAAb.",
      ".....dAAxKgKxAAAb.",
      ".....dAAAxxxAAAAb.",
      ".....cAAAAAAAAAb..",
      "......bAAAAAAAb...",
      ".......bbbbbbb....",
    ],
    at: [-10, -15],
    box: [5, 10, 12, 6],
    face: [13, 6],
    anchors: { head: [10, 4], armR: [12, 10] },
    // a cape of crimson falling from the collar
    rear: { art: ["mmmmm..", "mMMMm..", "mMLMMm.", "mMMMMm.", "mMMLMMm", "mMMMMMm", ".mMMMMm", "..mmmmm"], at: [2, 9], lit: true },
    leg: [
      "..333..",
      "..SSS..",
      ".SSS...",
      ".SS....",
      ".SS....",
      "SSS....",
      "eMc....",
      "dcb....",
      ".2S....",
      "..2S...",
      "..2S...",
      "...2S..",
      "...24..",
      "..3.3.3",
      ".3..3.4",
      "1...1..",
    ],
    squash: 4,
    legX: [-6, 1],
    greave: [0, 8, 3],
    hipW: 9,
    pauldron: { art: ["MMMM..", "dAAde.", "cAAAd.", ".bbcb.", "...b.."], at: [0, 0] },
    arm: "thin",
    hand: "needle",
  },
};

export const SKIN_ART: Record<string, SkinArt> = {
  "boss:gravelking": SCRAP_THRONE,
  "boss:metronome": TEMPO,
  "boss:saintrivet": RELIQUARY,
  "boss:nullcrown": ABSENCE,
};
