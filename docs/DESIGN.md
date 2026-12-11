# HARDPOINT design notes

The full design lives in the shared design docs (the game, then career mode). This file records what the game
actually ships: v1's rules, and the v2 card engine, mechs, career and multiplayer built on top of them.

## Setting

An original setting. Licensed mech pilots fight in a broadcast arena, the Crucible Circuit, for renown. The
presentation is a live sports broadcast: LIVE bug, crowd hype meter, announcer slams. No names, factions or terms
from any existing tabletop game are used.

## Rules

- 2–6 pilots, free for all. AI fills seats. 1v1 is a lobby with two pilots.
- Hex arena, flat-top axial coordinates. Radius 5 for up to 4 pilots, 6 for 5–6. Spawns on ring radius−1.
- In v1 every mech had 4 Structure. In v2 Structure comes from the frame (3 to 5) and its modules; the stock
  Journeyman and classic mode keep 4.
- Each round every pilot fills two slots in secret. The plan timer is 30 s by default (host can pick 15–60 s).
- Resolution, per slot: braces go up; dashes move tick by tick; ring-outs are checked; all strikes land at once,
  damage first, then shoves; eliminations are checked.
- **Collisions:** two mechs entering the same plate, or swapping plates head-on, both stop and take 1 bump damage.
  A mech moving into a mech that stays put stops and both take 1.
- **Shoves:** go straight away from the attacker. Shoves from different directions on one mech cancel out and
  deal a bump instead (a pin). A shove into empty space is an instant ring-out. You can't plan a dash that lands off the arena.
- **Cull:** at the end of round 1 the outer ring is flagged; it drops at the end of round 2. Then one ring per
  round, flagged a round ahead. Ring 2 is the exception: it drops in two alternating halves (its six corners,
  then the six plates between them) over two rounds. The arena never shrinks below 7 plates (the centre and
  ring 1). Anyone on a dropping plate is rung out.
- **Win:** last pilot standing. If everyone left goes down together, the one with most Structure at the start of
  that phase wins, otherwise it is a draw.
- **Final bell:** with the arena stopping at 7 plates, a match could stall (two pilots bracing forever). If
  nobody has won by the end of round 15, the pilot with the most Structure wins; a tie is a draw.

## Moves and balance changes

| Move | v1 rule | Why |
| --- | --- | --- |
| DASH | 1–2 plates in a straight line | as designed |
| SWIPE | 3 plates in front, 1 damage, shove 1 | the shove makes ring-outs a real plan |
| MISSILE | 1 plate at range 1–2, 2 damage | in card mode a hand of 4 limits it; classic mode keeps the once-per-round limit |
| BRACE | **new**: −1 damage from each hit and immune to shoves for that slot | a counter to edge shoving and missile spam |

An empty slot is IDLE. Simulation with veteran AIs (20 matches, 4 pilots): about 5.4 rounds per match, and
eliminations split roughly 60/40 between Structure loss and ring-outs. The AI personalities are close to even.

## Modes and the hand

`MatchState.mode` is `"cards"` or `"classic"`, set from the lobby (`Settings.mode`). Classic deals no decks, and
`sanitizePlan` and the AI allow one missile per round (`CLASSIC_MISSILES`). Both modes record every card played
(`Mech.played`, public) and card mode also publishes each pilot's sorted deck list (`Mech.deckList`).

The card UI (`src/client/hand.ts`) keeps its own picture of every card and eases each one toward where the plan
says it belongs, so dealing, playing, taking back and discarding all animate the same way. The plan stays the
source of truth. Card art is drawn in code (`src/client/cardart.ts`) as placeholders until the painted art
arrives. `tools/hand.mjs` drives the hand with a real mouse and checks it.

## v2: cards, mechs and keywords

- **AP.** 2 AP per round, one per slot. A card costing more fills that many slots, resolves in the last and can
  carry into the next round, shown to everyone as charging. PASS costs 1 AP. 0 AP Instants resolve during
  planning, once each per round and at most two per round in total.
- **Phases per slot:** Guard, Move, Strike, Effects.
- **Keywords:** Plating, Pull, Jam, Mark, Charge, Teleport, Restore (capped at 1 above your lowest Structure since
  you last took damage), mines, barriers, Instants. Terrain: walls, pillars and holes; line cards stop at walls,
  lobbed cards pass over them.
- **Catalogue** (`src/engine/catalogue.ts`): 8 frames, 49 modules from 8 makers, 8 prebuilt mechs and 7 example
  builds. A loadout is a frame at Mk I–V, a module (Mk I or II) per hardpoint within the frame's energy, and a
  deck of 8–20 cards (3 copies at most) drawn from the cards its modules allow. `loadoutProblems` checks one.
- **Venues** (`src/engine/venues.ts`): 6 arenas. Career leagues unlock them in order.

### Balance

`npm run sim -- 336 2 veteran cards prebuilt random` seats the prebuilt mechs against each other (no mirrors).
Final duel win rates: Gatehouse 61%, Skylark 55%, Clockwork 51%, Snare 48%, Bonfire 48%, Battering Ram 45%,
Standard Issue 42%, Long Watch 37%. Getting Gatehouse down from 83% took Rampart from 6 to 5 Structure and changed
Stubborn from "the first shove each round doesn't move you" to "bumps deal you no damage", plus deck changes to
Gatehouse, Long Watch and Clockwork. The 0 AP loop hunt found at most 8 cards in a hand and one 0 AP card per
round. In 4-pilot brawls (60 matches per build, par 25%) Gatehouse wins 43% and Clockwork 38%: the next pass
starts there.

## Career

Pure rules in `src/career/career.ts`, screens in `src/client/careerui.ts`. Four leagues, each with a fame mark that
opens its title bout. The fight board offers duels, brawls, maker contracts, grudge matches with named rivals
(whose builds counter the maker you use most) and title bouts. Rewards are credits, fame and maker reputation;
losses bring repair bills and, unpaid, a damaged mech. A fight runs in the same `Room` class as solo play
(`RoomSetup` seats every pilot) and saves at the start of every round, so it resumes after a reload. Saves are
versioned JSON with a migration step, three slots, and an export code (`HPC1:` + base64).

## Multiplayer and saves

- **Standard lobby:** the stock Journeyman, a prebuilt, or any frame in stock trim (`STANDARD_BUILDS`).
- **Open Garage:** pilots bring a mech from their careers. The host sets a frame Mk cap (1–5) and an energy cap
  (4–9, default 6). The room checks every mech with `garageProblems` and sends the reason back if it refuses one;
  lowering a cap sends mechs over it back to a standard pick.
- **Saves:** outside Discord, in the browser (`LocalCareerStore`). In the Discord Activity, on the game server
  (`RemoteCareerStore` → `GET /api/career`, `PUT /api/career/<slot>`). The server checks the Discord access token
  with Discord (it must be issued to this app), validates the save with the career loader, and writes it
  atomically to `DATA_DIR/careers/<discord id>/<slot>.json`.

## Adding a move

1. Add a card to `src/engine/carddefs.ts`: name, maker, AP cost, phase, targeting and rules text per Mk.
2. Add its effects in `src/engine/resolve.ts`, and a module that unlocks it in `src/engine/catalogue.ts`.
3. Add a telegraph in `src/client/telegraph.ts` and a beat in `src/client/player.ts`.
4. Add golden tests in `src/engine/keywords.test.ts`, then run `npm run sim` to check balance.

## Art

All art is drawn in code at low resolution and scaled by whole numbers: plates, mechs in 8 poses and icons.
Mechs are built per frame from a body (torso, legs, head) with hardpoint anchors, and every fitted module draws
an overlay at its anchor (`src/client/gfx/mechart.ts`); Mk II modules glow, and damage adds soot and embers.
These are placeholders for the painted art in the art prompts doc.
Shading uses hue-shifted ramps, selective outlines and rim light (techniques from codixel). Explosions and hit
sparks come from pixelfx. The juice layer adds screen shake, hitstop, two-frame impact flashes, slow motion on
the last kill, zoom punches and announcer slams.

**Cinematic mode.** After 20 seconds with no tap, key, mouse movement or scroll, the HUD fades out, letterbox
bars slide in and the feed cycles roaming cameras: low sweep, orbit, skycam, crane, pilot cam and face off.
The finished frame is re-projected as a tilted plane, each screen row scaled by its depth (Mode-7 style), with a
skew that grows with depth for orbit moves, a slight roll for dutch angles and haze toward the far edge. Shots
zoom to fit whatever is left of the arena. Rounds keep playing underneath, and the plan timer still sends your
orders. The first input only returns control: it never presses a button or picks a plate
(`src/client/cinematic.ts`).
