# HARDPOINT design notes (v1)

The full design discussion lives in the shared design doc. This file records what v1 actually ships.

## Setting

An original setting. Licensed mech pilots fight in a broadcast arena, the Crucible Circuit, for renown. The
presentation is a live sports broadcast: LIVE bug, crowd hype meter, announcer slams. No names, factions or terms
from any existing tabletop game are used.

## Rules

- 2–6 pilots, free for all. AI fills seats. 1v1 is a lobby with two pilots.
- Hex arena, flat-top axial coordinates. Radius 5 for up to 4 pilots, 6 for 5–6. Spawns on ring radius−1.
- Each mech has 4 Structure. All mechs are identical in v1.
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

## Adding a move

1. Add a definition to `MOVES` in `src/engine/moves.ts`: name, text, hotkey, phase, targeting and footprint.
2. Add the action to the `Action` union in `src/engine/types.ts` and its effects in `src/engine/resolve.ts`.
3. Add a telegraph in `src/client/telegraph.ts` and a beat in `src/client/player.ts`.
4. Add golden tests in `src/engine/resolve.test.ts`, then run `npm run sim` to check balance.

## Art

All art is drawn in code at low resolution and scaled by whole numbers: plates, mechs in 8 poses and icons.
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
