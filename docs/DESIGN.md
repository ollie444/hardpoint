# HARDPOINT design notes

The full design lives in the shared design docs (the game, then career mode). This file records what the game
actually ships: v1's rules, and the v2 card engine, mechs, career and multiplayer built on top of them.

## Setting

An original setting. Licensed mech pilots fight in a broadcast arena, the Crucible Circuit, for renown. The
presentation is a live sports broadcast: LIVE bug, crowd hype meter, announcer slams. No names, factions or terms
from any existing tabletop game are used.

## Rules

- 2–6 pilots, free for all. AI fills seats. 1v1 is a lobby with two pilots.
- Hex arena, flat-top axial coordinates. Radius 2 for duels, 3 for 3–4 pilots, 4 for 5–6 (smaller arenas start the cull a round later per ring short of 5). Spawns on ring radius−1 (on the edge in a radius 2 arena).
- In v1 every mech had 4 Structure. In v2 Structure comes from the frame (3 to 5) and its modules; the stock
  Journeyman and classic mode keep 4.
- Each round every pilot fills two slots in secret. Online, the plan timer is 30 s by default (the host can pick
  15–60 s, or no timer: then the round waits for every pilot to lock in). Single player and career fights have no
  timer. A lobby starts when the host presses START once every other connected pilot has readied up; picking a
  build or opening the hangar takes a pilot's ready back.
- Resolution, per slot: braces go up; dashes move tick by tick; ring-outs are checked; all strikes land at once,
  damage first, then shoves; eliminations are checked.
- **Collisions:** two mechs entering the same plate, or swapping plates head-on, both stop and take 1 bump damage.
  A mech moving into a mech that stays put stops and both take 1.
- **Shoves:** go straight away from the attacker. Shoves from different directions on one mech cancel out and
  deal a bump instead (a pin). A shove into empty space is an instant ring-out, except in round 1, when the rails are
  up (`MatchState.rails`, which rooms turn on): a duel starts on the rim, and going out where you started is no fight. You can't plan a dash that lands off the arena.
- **Cull:** the outer ring is flagged at the end of round 1 on the biggest arena (radius 5) and a round later for each
  size smaller (`firstFlagRound`), and drops at the end of the round after. Then one ring per round, flagged a round
  ahead. Ring 2 is the exception: it drops in two halves (its six corners, then the six plates between them) over two
  rounds. The arena never shrinks below 7 plates (the centre and
  ring 1). Anyone on a dropping plate is rung out.
- **Starting spots:** `startingSpots` turns the usual seating round the arena, keeping only turns that are as fair (no
  closer together, as much room to move, equally far from the rim). Rooms draw one from the match's seed; a career
  fight's is fixed when it goes on the board, so its scouting map is right.
- **Win:** last pilot standing. If everyone left goes down together, the one with most Structure at the start of
  that phase wins, otherwise it is a draw.
- **Self Destruct** (`selfdestruct`, in `CARDS` but in no deck or shop): every mech may plan it, from no hand, in any
  mode. It is a 2 AP strike that winds up like any 2 AP card and goes off in the strike phase: every adjacent plate
  takes 1 and is shoved 1, with no strike bonuses. Then the mech is destroyed whatever would save it (no Martyr
  Engine, Plating cleared; a Jam or a Disrupt can't cancel its windup). If that leaves nobody standing, the match is
  a draw, whatever the Structure. The AI never plans it. The control is a small skull right of RECALIBRATE (of
  LOCK IN in the classic panel) under a hinged hazard-striped guard: a click flips the guard up, another flips it
  back down, and the skull itself asks for confirmation before it plans anything.
- **Final bell:** with the arena stopping at 7 plates, a match could stall (two pilots bracing forever). If
  nobody has won by the end of round 15, the pilot with the most Structure wins; a tie is a draw.

## The balance editor

`/tuning.html` (the BALANCE EDITOR button on the title screen) edits every card's numbers (damage, push, pull,
repair, self-damage, reductions), actions, aim ranges and text; every module's slot, tier, energy and text; every
frame's tier, Structure, energy, hardpoints, price, standing and passive text; maker module text; module, frame and
Revenant upgrade prices; standing reputation; and three match rules (crash damage, RECALIBRATE repair, rounds before a
decision). What passives do, and how a card's shape works, stay in the rules code.

- Card numbers live in `CARD_NUMS` (src/engine/tuning.ts); `footprint` and the resolver read them through `cardNum`.
- Edits save in the browser (`hp.tuning`) and apply when the game starts: solo, career and rooms that browser hosts.
  The title screen says TEST VALUES ON while they are.
- EXPORT gives everything as JSON for `src/engine/tuning.json`, which applies for everyone (server, browsers, tools).
- The rules text doesn't follow the numbers; the editor flags a card whose numbers changed but whose text didn't.

## Moves and balance changes

| Move | v1 rule | Why |
| --- | --- | --- |
| DASH | 1–2 plates in a straight line | as designed |
| SWIPE | 3 plates in front, 2 damage (was 1), shove 1 | the shove makes ring-outs a real plan |
| MISSILE | 2 plates (was 1) at range 1–2, 2 damage each | in card mode a hand of 4 limits it; classic mode keeps the once-per-round limit |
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

## The module rebalance (Dec 18 2026): current card rules

Ollie's full card, module and passive rebalance. Its spec is the "Final catalogue" tab of the review doc; the
sections below this one describe earlier versions where they differ.

- **Actions.** Two a round, one card each; nothing carries into the next round. The one
  exception is HELLFIRE Mk II's third volley (`st.salvo`): its plates are drawn as the round ends, everyone sees them
  while planning, and it lands after the first action's normal attacks. It takes no action, and nothing but the mech
  going down stops it.
  No card costs more than 2 actions, and a 2-action card fills both actions of one round (`sanitizePlan`: slot 0 with
  slot 1 free; the second is a `wind` the resolver plays as `part: 2`).
- **Order within an action** (`runAction`): DEFEND cards go up, FAST attacks, moves (PRIORITY ones first: Reflex
  Core), PRIORITY attacks, other attacks (and the hits of moves, like Passing Cut and Reckless Ram), SLOW moves, SLOW
  attacks, then every PUSH and PULL at once, then mines are laid. BOMBARDMENT lands as the round ends, before plates
  drop. QUICKSTEP makes the next attack FAST; RUN AND GUN (Spindle) a ranged attack right after a move; FLOWING STEEL
  (Hatamoto) a second melee attack in a row.
- **Damage.** Reductions don't stack (the biggest counts: DEFEND 1, FORTIFY 2/3, Citadel 1). "Can't be reduced"
  (`pierce`: Katana, Railgun) skips reductions and ENDURE, not blocks. Blocks ("deals you no damage"): FORCEFIELD,
  PARRY, SHIELD WALL, IRON STANCE's first melee hit, WINGS in the air, LOCKDOWN. Half Structure is `floor(max / 2)`.
- **Extra actions** (`extraKind`, plan slot 2): FIRST FLIGHT (Peregrine) takes a MOVEMENT card and READY GUARD
  (Shogun) a 1-action DEFEND card before the first action (a READY GUARD defence holds through action 1); LAST STAND
  (Kiln) adds a third action after the second at half Structure or less, as the round is planned. The hand shows
  the slot left of the others, marked +.
- **Hagane's Kata Servos:** a DEFEND card stays up until the round ends, unless damage gets through, the mech moves
  or it plays another DEFEND card.
- **Frames and modules.** Every frame has its maker's module built in for free (`MAKER_MODULES`; League Mount gives
  Circuit frames their GENERIC hardpoint, the only ones left). Frame Mk II is +1 energy only. A module's Mk II costs 1
  more energy (`moduleEnergy`). Tier is apart from energy: it sets price, standing and copies (2 of a Tier 3 card).
  Bird mechs (Kitehawk, Swiftlet, Peregrine) are Kestrel's; Shrike, Weaver and Spindle are Calder & Vey's.
- **The Revenant** (`STARTER`, `Frame.unique`) is the only mech a career flies: other frames can't be bought. It stays
  Mk I and carries `up` (energy and Structure bought, no limit; `FRAME_UP_PRICE` gives each its own rising price, 200 CR
  +75 a time for energy and 300 CR +200 a time for Structure, so parts and survival aren't bought from one queue) and `extra` (hardpoints added, one of each in `EXTRA_SLOTS`; `slotPrice`). `hardpointsOf` and
  `energyCapOf` read both, so ask them, not `FRAMES[id]`. It has no maker module: its GENERIC hardpoint is its own. Old
  saves' Journeyman becomes it on load (a Mk II counts as one energy upgrade); frames bought before stay in the hangar.
- **Decks.** At least 8 (`MIN_DECK`), at most 20, on any frame. In a career the minimum rises by 2 a league (`minDeckIn`:
  8, 10, 12, 14), for rivals too; moving up tops a short deck up with stock cards and the results screen says so. Up to 3
  copies of a card, 4 of a stock card (so stock cards alone can still make 14), 2 of a Tier 3 card. Hand 4 for all.
- **After the builds playtest (Dec 22 2026)** the weakest parts got help. QUICKSTEP's next attack also deals +1 to the first
  mech it hits. The Mine Layer and Hydraulic Pistons cost 1 energy. HARPOON reaches 4 and PULLs 3. RECKLESS RAM (Mk I) and
  SCRAP BURST only hurt you when they hit a mech. Brannock gained the Shoulder Plate (BODY CHECK: move 1, then hit the next
  tile in the LINE for 1 and PUSH 1). A hit stopped by PARRY or IRON STANCE leaves you focused (`st.focus`): the next ISSEN
  isn't halved. BOMBARDMENT reaches 2 to 3. ENDURE Mk I takes 1 off every PUSH (`pushCut`).
- **Saves.** On load, parts go back into a hardpoint that fits them (their own slot first), a frame sheds parts it no
  longer has the energy for, and decks are topped up to the league's minimum. Mags Vey's gift is now her All-In
  Pistons (`MAGS_GIFT`); the script's line says so.
- **Tests:** `src/engine/rebalance.test.ts` (each keyword, card, maker module and frame passive), the catalogue
  checks in `keywords.test.ts`, and `tools/rebalance.mjs` (a Peregrine in a real browser: the third slot, Strafe's
  two-step aim, a few rounds with no page errors).

## v2: cards, mechs and keywords

- **AP.** 2 AP per round, one per slot. A card costing more fills that many slots, resolves in the last and can
  carry into the next round, shown to everyone as charging. 0 AP Instants resolve during planning, once each per
  round and at most two per round in total.
- **Hand (Dec 2026).** Unplayed cards stay in hand; everyone draws 1 at the end of the round (some kit draws more),
  up to the hand limit. **Auto-refill** (back on Dec 16, after a day off): a hand played out to nothing draws back up
  to the limit instead (a "clean" DrawEntry, `Status.reloads`). It is on unless the match sets `refill: false` (an
  experimental lobby option); the old career fame bonus for it stays gone. RECALIBRATE (Dec 15): an order every card
  pilot has that takes both slots
  (`recalPlan`: `{kind:"idle", recal:true}` twice, the discards on slot 1), so it is only legal when no charge from
  last round and no AP Instant holds a slot. At the end of the round, after the final bell, it repairs 1 Structure
  (up to full), discards the marked cards and draws back up to the hand limit instead of the draw of 1 (a "pass"
  DrawEntry with `tossed`, `repaired` and `hp`). Nothing changes during planning, so it can be taken back like a
  card. Rivals see nothing of Instants until the reveal: their view of the pilot's piles stays as planning began
  (`Private.seen`). (The Uplink's Instant that reorders the top of the draw pile was called Recalibrate; it is now
  FORECAST, same card id.)
- **LURCH (Dec 15).** On in rooms (standard since Dec 17), off in a bare `newMatch` unless it sets `lurch: true`. Any card in hand can then be flipped and played as LURCH (`{kind:"lurch", of}`): 1 AP, move 1 plate,
  SLOW. It needs no module, isn't in classic, and discards the card it was flipped from. Echo can't repeat it. The AI
  LURCHes only with no move card in hand, from its lowest-value card.
- **Next card.** A lobby option, on by default (`Settings.peek`, `MatchState.peek`): each pilot sees the top card of
  their own draw pile, face up on the pile. The AI knows its own top card too.
- **Experimental settings (Dec 16).** The card-mode lobby's EXPERIMENTAL panel holds the host's card rules for one
  match, passed to `newMatch` as `MatchExtras`; the solo lobby has the same panel, career fights use the standard
  rules. Standard since Dec 20 (rooms and career alike): no refill ("none"), round draw 1, RECAL "both", LURCH on,
  next card shown; lobbies also open as OPEN HANGAR on a RANDOM venue. A bare `newMatch` still defaults to refill
  and no Lurch, for the engine's tests. `empty` (EmptyRule): "none" (standard), "refill", "draw" (an empty hand
  draws its top card at once; during planning the client sends a `commit` planning move when the plan plays every
  card left, and the room stores those orders in `Private.fixed`, where sanitizePlan keeps them and slotFrames marks
  them held "fixed"; Reboot can't then be played). `roundDraw`: 1 (standard) or 0. `recalRule` (RecalRule): "both"
  (standard: `{kind:"idle", recal:true, toss}` in both slots; at round end repair 1, discard, draw up instead of the
  round's draw), "now" (a `recal` planning move: discard and draw at once, `Private.recal`, held in the first free
  slot like a spent Instant, once a round; the round's draw still follows), "slot" (`{kind:"idle", recal:true, toss}`
  in either slot; discard and draw up at round end instead of the round's draw). Only "both" repairs. The AI weighs
  "now" as a one-action RECALIBRATE and makes it, and commits and re-plans under "draw" (`choosePlanWithMoves`).
- **Phases per slot:** Guard, Move, Strike, Slow (SLOW moves: LURCH), Effects. A SLOW move can't dodge a strike,
  and the Effects step's shoves push the mech from where it ends up.
- **Keywords:** Plating, Pull, Jam, Pin, Mark, Charge, Teleport, Restore (capped at 1 above your lowest Structure since
  you last took damage), mines, barriers, Instants. Terrain: walls, pillars and holes; line cards stop at walls,
  lobbed cards pass over them.
- **Catalogue** (`src/engine/catalogue.ts`): 8 frames, 49 modules from 8 makers (since grown to 26 frames, 60 modules and 9 makers), 8 prebuilt mechs and 7 example
  builds. A loadout is a frame at Mk I–V, a module (Mk I or II) per hardpoint within the frame's energy, and a
  deck of 8–20 cards (3 copies at most) drawn from the cards its modules allow. `loadoutProblems` checks one.
- **Venues** (`src/engine/venues.ts`): 34 arenas, most built per arena size (`build(radius)`), three random per match (`random`, seeded by the match). `venueLayout` lays one out; `layoutProblem` is the fairness check the tests run on every venue and size. Career leagues unlock them in order and never draw a random one.

### Balance

`npm run balance -- duel|brawl [games] [skill] [prebuilt|examples|ids] [shards]` plays every build against every
other with AI pilots in parallel shards, and reports win rates, average rounds, idle rounds, card use and (with
`CARDS=1`) how often each card lands and the damage it does per play. `SEED=n` plays a fresh set of matches:
use it, and 24+ games, before trusting a gap. At about 80 games a build, rerunning on new seeds moves a build's
rate by up to 10 points. `TWEAK='{...}'` tries frame, module and deck changes without editing the catalogue.

The pass in December (veteran AI; final run on a fresh seed, 30 games per pairing, 210-240 games per build):

| Pool | Mode | Par | Before | After |
| --- | --- | --- | --- | --- |
| Prebuilts | duel | 50% | 39-58% | 38-61% |
| Prebuilts | 4-pilot brawl | 25% | 10-56% | 18-37% |
| Example builds | duel | 50% | 4-79% | 39-57% |
| Example builds | 4-pilot brawl | 25% | not run | 17-30% |

At 210 games a build, one seed's rate wanders by about 7 points either way, so the ends of these ranges move
between seeds: Snare read 49-55% of duels on three other seeds, 61% on this one.

What was broken, and the fixes:

- **No move card = rung out.** Fortress, Puppeteer and Redliner had no Dash, and the cull pushed them off the
  arena (they won 17%, 35% and 4% of duels). Every build now carries movement.
- **Example builds at different Mks.** They now all use a Mk III frame, so they compare at equal cost.
- **2 AP melee never landed.** A charged card fires a slot late at a plate picked before anyone moved: Haymaker
  landed on 3% of plays. Haymaker is now 1 AP (2 damage, shove 1; Mk II 3 damage, shove 2) and lands about a
  quarter of the time. Railshot is 1 AP too (every mech in a 6-plate line takes 1; Mk II 2).
- **Mortar was a trap.** As a 2 AP card it landed 0.14 damage a play, and Gun Line spent a tenth of its plays on
  it. It is 1 AP now: 3 plates at range 2-4, 1 damage each (Mk II 2), about 0.3 a play, like Salvo. Freed of the
  trap, Gun Line jumped to 62% of duels, so Railshot went back to 1 damage at Mk I.
- **Puppeteer had nothing to hit with.** Harpoon only pulled at Mk I; it now deals 1 as it pulls (Mk II 2).
  Puppeteer went from 35% to 43-46% of duels.
- **Thin prebuilt decks.** Clockwork carried four damage cards (it won 15% of brawls); Bonfire burned itself down
  with three Furnace Shots (14%); Standard leaned on two Salvos (36% of duels). Their decks now carry one more
  Missile, Swipe or Brace instead.
- **Fortify won brawls.** Its Plating lasts the round, and in a brawl several rivals spend it. Plating is 1 at
  Mk I (2 at Mk II); Fortress fell from 38% to 30% of brawls, duels unchanged. Gatehouse's edge was its two
  Anchors (a round immune to ring-outs): it carries one Anchor and a Missile, and went from 42% to 56% of duels
  and 41% to 37% of brawls.
- **Stubborn farmed bump damage.** Bumps never hurt a Rampart, so the AI dashed into rivals for free damage
  (Gatehouse won 56% of brawls). Stubborn now shrugs off the first bump each round; Rampart is Structure 4.
- **Dead cards.** Overclock only discounts 2+ AP cards, and Bonfire and Redliner had none: they now fit Scrap
  Burst Charges instead. Long Watch's Spotter Drone unlocked Spot, which wasn't in its deck: it fits a Targeting
  Visor. Card Engine carried 3 Reboots that the AI almost never played.
- **Frames:** Bullhorn Structure 4, energy 4 (Battering Ram adds Reinforced Plating); Pyre Structure 5; Bulldoze
  moves 1 plate at Mk I (2 at Mk II).

Still open: Gatehouse still leads brawls (33-41% on every seed): it holds the centre while others trade. Stash, Recalibrate and Overclock are rarely played by the AI, so the
tool can't tell whether they are weak or only hard for it to use.

### Hagane Blade Works (December 2026)

A ninth maker, the duellists: sleek lacquered samurai frames built for melee and for blocking it. Two ideas carry it.

- **Untouched:** a mech that has lost no Structure this round (`Status.scar` holds the last round it did). Clean Cut
  deals +1 while Untouched, Issen deals 2 less once you're not, the Ronin's Keen Edge adds +1 to its first melee hit,
  and the Mempo Faceplate draws 1 extra card after an Untouched round (Mk II: the first strike next round deals +1).
- **Turning a blade aside:** Parry (this slot, melee strikes deal 0, and each one parried costs its striker 2 and a
  shove; Mk II 3, and ranged hits deal 1 less), Iron Stance (the round: no shoves, and the next melee hit deals 0), the
  Hatamoto's Warding (its Guard turns every melee strike aside that slot) and the Shogun's Deflect (the first melee hit
  each round deals 0, but only until the Shogun moves itself that round). Riposte Servos make the striker pay 1 (Mk II 2) whenever a melee strike on you deals nothing,
  from any of these or from a dodge or shield. Passing Cut is a melee hit, so all of them stop it too.

Frames: Ronin (entry, 4 Structure, Keen Edge), Hatamoto (line, 4, Warding), Shogun (flagship, 6, Deflect and Riposte
Servos built in). Parts: Katana Arm (CLEAN CUT), Mempo Faceplate (passive), Lamellar Core (IRON STANCE), Parrying
Bracer (PARRY), Windstep Greaves (PASSING CUT), Riposte Servos (passive) and the Nodachi (ISSEN, the signature).
New builds: the DUELIST prebuilt (Hatamoto) and the UNTOUCHABLE example build.

Tuning (veteran AI, 16 games a pairing): the first Hatamoto deflected the first melee hit every round for free and
Passing Cut dealt 2, and the example build won 79% of duels. With Deflect moved to the flagship, Warding on the
Hatamoto and Passing Cut at 1 (Mk II 2), Untouchable wins 54% of example duels. Duelist wins 53% of prebuilt duels and
28% of 4-pilot brawls (par 25%). It beats Battering Ram (69%), Gatehouse (75%) and Skylark (63%), and loses to
Bonfire (25%) and, narrowly, Long Watch and Standard Issue (44%): blades beat brawlers, guns beat blades.

### The weakest modules (December 2026)

A deck-strength model (the exact chance of each card landing, played out over a short match) scored every module by the
win rate it adds to the best deck around it. Thirteen added little or nothing at Mk I, and these changes bring them up
to the rest. They were worked out on paper: nothing here has been through `npm run balance` or the AI lab yet.

- **Numbers only.** Bite deals 2 (Mk II 3). Repulse shoves 2 (3). Grab & Throw is 1 AP and deals 2 (3).
- **All In** is 1 AP, X goes to 2 (3), and you only pay when it hits a mech (1 less at Mk II).
- **Spot** deals 1 and Marks until the end of next round; the Mark adds +2 at Mk II.
- **Flutter Dodge** steps 1 plate at Mk I too; Mk II also takes 1 off ranged hits.
- **Anchor** (now Tier 1) takes 1 off each hit all round; Mk II lifts your next strike by 1.
- **Echo** (now Tier 2, so 3 copies) adds +1 (+2) to the first hit of what it repeats.
- **Barrier** is cover: next to one of yours, each hit deals you 1 less. Whose barrier it is matters now, so when two
  pilots place on the same plate in the same slot, neither goes down (it used to go to whoever was listed first).
- **Overclock** draws 1, gives your strikes +1 (+2) this round, and the first that hits restores 1.
- **Jam** (now Tier 1) reaches 3 and deals 1 (2). A Jammed mech can't be Jammed again until the end of next round: it
  can't dodge either, so Jams in a row would lock a pilot out.
- **Fault Tolerance** ignores the first shove, pull, throw, Jam, Mark or Pin each round (of several at once, the
  strongest), and holds 1 more card; Mk II draws 1 more a round.
- **Disrupt** deals 2 (3), cancels a charge and **Pins**: the target can't move itself in the next slot. A Pin that lands
  in slot 1 makes a planned move fail in slot 2; one from slot 2 shows while the next round is planned.

"1 less from each hit" never adds up: Guard, Brace, Anchor, cover and Flutter Dodge Mk II together still take off 1.

The eight prebuilts stopped using the stock deck plus two of everything. Each now flies a deck of 8 to 10 cards that
averages Tier 1 or better with stock cards as at most half of it, inside the same lobby cost cap as before.

Watch first: Barrier Emitter, Hexweave Wings and Fault Tolerance, which turn up most in the model's strongest builds.

### Rewarding aggression (December 2026)

Hitting things was hard, so the best plan was to dodge everything until two pilots were left. Every attack got one
buff, either another plate to aim at or more damage, and the crowd now pays for hits.

| Card | Before | Now |
| --- | --- | --- |
| Jab | 1 damage | 2 |
| Potshot | 1 plate | 2 plates |
| Swipe | 1 each (Mk II 2 in front) | 2 each (Mk II 3 in front) |
| Missile | 1 plate | 2 plates |
| Salvo | 2 plates | 4 plates |
| Mortar | 3 plates | 4 plates |
| Ram | at least 1 damage | at least 2 |
| Bite | 1 plate | the 3 in front: 2 (3) in the middle, 1 each side; feeds you once |
| Mine | 2 damage | 3 |
| Harpoon | 1 (2) | 2 (3) |
| Jam, Spot, Disrupt | 1 plate | 2 plates |
| Haymaker | 2 (3), 1 plate | 3 (4), and 2 to the plate beyond; both shoved |
| Cleave | 1 each (Mk II 2 ahead) | 2 each (Mk II 3 ahead) |
| Bulldoze | pushed mechs take 0 (1) | 1 (2) |
| Repulse | no damage | 1 |
| Furnace Shot | 1 plate, always costs you 1 | 2 plates, costs you 1 only if it misses |
| All In | 2X | 2X+2 |
| Railshot | 2 (3) | same, and Guard, Brace, Anchor, Flutter Dodge and cover take nothing off it |
| Quake | 1 | 3 |
| Cluster | 1 each | 2 in the middle |
| Siege Shot | 4, neighbours take 1 | 5, neighbours take 3 |
| Singularity | 1 | 2 |
| Leap's landing | 0 (1) | 1 (2) |
| Grab & Throw | 2 (3), thrown 2 (3) | 3 (4), thrown 3 (4) |
| Scrap Burst | 2, always costs you 2 (1) | 4, costs you 2 (1) only if it misses |

Jab doubling meant every melee part had to grow with it, which is why Swipe, Cleave and Quake moved most: at their old
sizes the stock card crowded them out. Railshot was already the strongest weapon, so it got the smallest change.

What the deck-strength model says (theory, not played matches): attacks are worth about 43% more damage over a match and
mechs lose about a third more Structure, so fights are faster. The weapons that added almost nothing to a deck (Furnace
Cannon, Scrap Charge, Harpoon, Piston Fist, All In) now add 1.4 to 2.5 points of win chance, close to the average part.
The buffs help every deck, though, dodgers included: a deck with four attacks still scores about one point below one
with two attacks and five moves, the same gap as before. Making attacks better shortens the dodging; what pays a pilot
for attacking is hype.

Locking in, or running out of time, with only some of a volley's plates picked fires the ones that were.

The AI picks a volley's extra plates nearest the one it chose, likeliest first, so a short volley covers "it goes
there" and "it stays put". A plan from an older client with a single plate still works; it just fires one shot.

**Hype** (`src/engine/hype.ts`). The resolver scores it as it goes and sends `hype` events; the tally lives on each mech
and is public.

- A card that lands on a rival: 10, once per rival per card. Dodged and shield-walled hits score nothing; a hit that
  Guard or Plating takes to 0 still counts. Mines score for whoever laid them.
- A **read**: 25 in place of 10, when the rival had moved itself this round and isn't on the plate it started the
  round on. Being shoved there doesn't count.
- A knockout: 40, or 50 for a ring-out, to everyone who got to that mech in the last phase anyone did this round. A
  shove onto a plate that drops at the end of the round counts; walking off alone pays nobody.
- The HYPE meter in the top bar is the crowd's mood, not a score: each round's replay starts it at 60% of where the
  last round left it and the round's hits, hype and knockouts build it up. Nothing moves it between rounds, and a
  rewatch or an action replay doesn't count twice.

## Career

Pure rules in `src/career/career.ts`, screens in `src/client/careerui.ts`. The career is a story in four chapters,
one per league (the story calls them divisions): **The Pit** (an underground ring), the
**Regional Division**, the **Prime Division** and **The Crucible** (the world championship, every four years). Code
ids stay `pit`, `regional`, `national`, `crucible`. You fight in one league at a time. Fame is kept from league to league, but each
league's fights are worth ten times the last one's (a win is 100 fame in the Pit, 1,000 in Regional, 10,000 in
National, 100,000 in the Crucible), so it is the league's own wins that reach its mark: 400, 5,000, 55,000 and
500,000. At the mark the league's champion notices you and the title bout goes on the board: a free one-on-one duel
with the champion in their own mech (`src/engine/bosses.ts`). Win it to move up a league; lose it and you drop a
win's worth of fame and have to earn the shot again. Fame never falls below the league's floor (the mark of the
league below). Beating the Crucible's champion makes you world champion: the win screen shows the climb as a fame
chart (log scale), each title bout and the career in numbers, and scores the career by how few fights it took (par
30). The career then carries on in endless mode, in the Crucible, with no more title bouts.

The marks are set in wins, so the money made on the way (wins pay most, but every fight pays) buys a mech that can
stand up to that champion; a pilot who loses more gets there later and with more money. `npm run playtest` reports,
per league, how many fights in the first title bout came, what the pilot brought to it, and how title bouts went.

The fight board offers duels, brawls, maker contracts, grudge matches with named rivals (whose builds counter the
maker you use most) and the title bout. Each fight's purse is the league's usual one scaled to 80-120% by how your
mech compares with the average rival's (`PAY_RANGE`), plus a quarter for each rival past the first (`BRAWL_PAY`, `fightPay`).
The board marks it SOFT, EVEN or TOUGH (`gradeOf`) with the fame at stake, and keeps at least one soft and one tough
fight up when it can. The mark is your chance of winning (`winChance`): each mech has a power (`mechPower`: the log of its
Structure, the tiers of its fitted parts, its pilot), and your chance is your share of the power in the fight. 65% and
up is SOFT, under 40% is TOUGH. The weights come from `tools/grades.ts`, which plays mechs a career could own against
fights the board could offer: over 950 fights a SOFT one was won 72% of the time, an EVEN one 53% and a TOUGH one 29%.
Duels between mechs of a league come out SOFT or EVEN, so most TOUGH fights are brawls. Run
`npx tsx tools/grades.ts 1000 4` again after a balance change. Both mechs going down together in a duel is always a draw, whatever Structure they had left (`MatchState.evenOut`; other
matches still give it to the one with more): second-place pay, no fame lost, and a title shot isn't used up. And from the Regional League on one maker watches each fight (a contract's own
maker watches it): win with any of their parts fitted for 30 bonus reputation (`WATCHED_REP`). The scouting screen
shows the pay for each place, the arena as it will be for that head count (plates, edge, walls, pillars, holes and
start plates), the watching maker, and each rival's passives (maker module, frame passive, passive parts). Rewards are credits, fame and maker reputation, plus the crowd's bonus for
style: 1% of what the fight paid you for every 5 hype (up to 60%), and 1% of its winning fame for every 3 hype
(up to 100%), shared by where you placed. A flawless win or a comeback adds 50 hype, but only with a knockout of your
own, so hiding earns neither. Maker reputation only counts from the Regional League on (a tutorial there brings it
in): in the Pit there are no contracts, sponsors or partner deals, and the shop sells only walk-in parts. Reputation comes from buying (40) and upgrading (50) a maker's parts and from each of their parts you fight with (20 a
win, 10 a loss); standings are CUSTOMER 100, PARTNER 250 and SPONSOR 500 (`REP_GAIN`, `STANDING_REP`). Losing is
cheap: an ordinary loss costs a tenth of a win's fame (a fifth on a streak), a lost title bout one win, and the
first win after a loss pays half again as a comeback. On an ordinary loss the bonus fame softens what you lose and never turns it into a
gain; it can't soften a lost title bout, and walking out pays none. Losses past the Pit bring repair bills and, unpaid,
a damaged mech (the Pit's crew patches you up free, so new pilots learn the loop before it can spiral). While you
can't afford any fee on the board, one fight becomes a free scrap bout for half pay, so no save can strand itself.
The Pit and Regional champions fight at veteran skill, the National and Crucible champions at ace.

**Champions' mechs.** Each champion flies a fixed build in a skin of its own (`src/client/gfx/skinsart.ts`): the
whole mech drawn in the champion's colours instead of a frame with parts, with the pilot's colour kept for the glow.
Beating a champion unlocks that exact build, skin and all, in the multiplayer hangar's CHAMPIONS tab (as a prebuilt,
so it flies in prebuilts-only lobbies too, within the cost cap). Unlocks come from any career save, and are also kept
on the device so deleting the save doesn't take them back. The lock is the client's: the room accepts a champion's
build id from anyone.

A fight runs in the same `Room` class as solo play (`RoomSetup` seats every pilot) and saves at the start of every
round, so it resumes after a reload. Saves are versioned JSON with a migration step, three slots, and an export code
(`HPC1:` + base64). Version 3 moved v2 saves to the new leagues (Undercard to the Pit, Prime to National), keeping how
far each was toward its mark on the new scale and marking the champions below as beaten. Version 4 added the story
state; older saves count as past the tutorials and every scene they've outgrown.

**Story.** Cutscenes are visual-novel dialogue: a box of text, a portrait each side, click (or Space) to go on, Esc
to skip. Lines live in `src/story/script.txt`, a plain-text script (its top explains the format) read by
`src/story/script.ts`, as `speaker [mood, point X]: text`; `point` names something on screen to spotlight (a hand slot, the RECALIBRATE button, the shop). A player choice is a run of `- option` lines, each followed by its indented answer; the scene then carries on for every option (the pick isn't saved). `*word*` is drawn in the speaker's colour for emphasis. A scene with `backdrop: workshop` plays in front of the hub's hangar backdrop (the player's mech in its bay) instead of the screen underneath, with a light dim; lines that point at something on screen keep the normal view. `backdrop: workshop alone` hides the other mechs and the crew's work. A `cue: power on` line shows no box: a beat, the reactor-start sound (`sfx.powerOn`), the pilot's mech starts its idle bob (the two idle frames, as in a match), a beat, then the next line; the opening starts this way. Portraits are painted art in `public/portraits/`
(transparent WebP or PNG, cut off at the bottom), listed per character and mood in `CHARACTERS` with where the eyes
and the face are: all share one scale and line up by the eyes, you stand on the left looking right, whoever you
talk to on the right looking left (art is mirrored as needed), and the speaker is lit while the other is in shadow.
They're drawn at the screen's full resolution on a canvas over the game's (`src/client/portraits.ts`), with the
pixel-art text box painted over them so they rise from behind it. Characters without art get a placeholder
silhouette. In matches the announcer comments (`src/client/commentary.ts` picks the moments; his lines are the `call`
blocks in script.txt): his portrait slides up
in the bottom right with a speech box, calm or hyped, reacting to big hits, a pilot on 1 Structure, guards, misses,
parries, bumps, mines, reads, the cull, RECALIBRATE, knockouts, action replays and the result. A bigger moment talks
over a smaller one, small ones wait a few seconds after the last line, and rewatches and action replays stay quiet.
The title cards in the middle say only what happened (RING OUT, DESTROYED, the winner's name and WINS). The script fills in `{pilot}`, `{mech}`, `{champ}`, `{league}` and `{next}`. `src/story/story.ts` decides what plays when,
from the save's `story` (scenes seen, tutorial stage, `at`: the fight count when a hub scene last played): the
opening on a new career (also with the tutorials off); per league an intro, a midway scene at half way to the mark
(the champion notices you), the challenge when the title bout goes on the board, and the end once its champion is
beaten; between them three chats in Tali's workshop (`talk:L:1-3`, after the league's 1st, 2nd and 4th fights, never
two scenes after one fight, the third only after the midway, none once the title bout is called) and one after the
first ordinary loss; during a title bout the champion's start, first hit, half Structure, win and lose lines (each
once a fight); and the finale after the Crucible.

The story (Ollie's brief, Dec 16): an unknown pilot and a scrap-heap Revenant rebuilt by **Tali Voss**, a
sarcastic mechanic who claims she's only in it for the engineering, climb from rent money to the world title.
Champions, each a philosophy: **Mags Vey** (the Pit's Scrap Saint, Junkyard Dog: reckless, self-damaging,
protects the Pit; gives you her All-In Pistons when beaten, `MAGS_GIFT`), **Cassian Rook** (Regional, the Golden Boy,
Aurelius: money and targeting), **Sera Kade** (Prime, the Last Mentor, Event Horizon: control; warns you about the
Crown) and **the Crown** (CROWN-0, four-time Crucible champion, thought to be a machine). Rule: until
`league:crucible:end` nothing may hint that anyone is inside CROWN-0 (its placeholder portrait is a helm with a red
visor). Beaten, the tournament system calls a manual pilot extraction: inside is Isa Renn (`isa`, speaker
`crownpilot`), Sera's lost apprentice, wired into the Frame. The finale is the epilogue in Tali's workshop.
Champions' ids are still the first placeholders' (`boss:gravelking` is Mags, `boss:metronome` Cassian,
`boss:saintrivet` Sera, `boss:nullcrown` the Crown) because saves and unlocks keep them. The player (`src/client/cutscene.ts`) is an overlay that takes the input from the
screen under it, so scenes play in fights too.

**Tutorials.** On (`TUTORIAL_ON` in `src/story/tutorial.ts`; off, a new career starts with them done and a save
still in one skips it on load). A new career starts with the opening, then only the fight board is open, with one
fight on it: a scripted five-round duel (`src/story/tutorial.ts`) under the standard rules, with fixed decks, a fixed
rival plan and the cull from round 2. The coach (`src/client/tutor.ts`) lets only the planned card go into the
planned plate, so it walks through two actions a round, simultaneous resolution, the next card, moves before strikes,
the shrinking arena, the hand running dry, RECALIBRATE and a LURCH off a dropping plate, and the player always wins.
Self-destruct gets a joke instead. Its prize pays for a cheap part, and the workshop
tutorial follows: buy a part, pay, fit it, edit the deck. Then the Pit opens. SKIP TUTORIAL on the hub (and in place
of forfeit in the first bout) skips both and pays the first bout's prize. Each league from the Regional on brings
something new, with a scene the first time: maker reputation (Regional), grudge matches with named rivals
(Prime; none before it), and the Hall of Champions (the Crucible): one-on-one exhibitions against six Crucible
champions from before the Crown's four titles (`LEGENDS` in career.ts, builds made from their maker), one at a time, free to enter,
paying double fame on a win; the career keeps the ones you've beaten in `hall`. `src/story/tutorial.test.ts` plays the bout headlessly to keep the script winnable.

**Dev commands** (press \` in the game, or `hpdev("...")` in the browser console): `BOSS` calls the title bout,
`BOSSWIN` and `BOSSLOSE` settle it, `SKIP [N]` wins your way through N leagues, `AUTO [FIGHTS] [WIN%]` plays fights from
the board at once, `FINALE` shows the win screen, `MECHS ALL/NONE/EARNED` overrides the champions' unlocks, `SCENE <ID>`
plays a cutscene (`SCENES` lists them), `STORY RESET` forgets the scenes seen, and `TUTORIAL FIGHT/WORKSHOP/DONE`
jumps the tutorials.

## Multiplayer and saves

- **Standard lobby:** a prebuilt, any frame in stock trim, or STOCK, a Journeyman with a missile pod and jump jets
  (`STANDARD_BUILDS`, `STOCK_LOADOUT`). Pilots start in Standard Issue, a Contender Mk II with four Circuit parts
  (1,700 CR; against the other prebuilts it wins 40% of 4-mech brawls and 64% of duels, 96 games each; the
  Journeyman build it replaced won 30% and 51%), or in STOCK when the host's cost cap is under its price.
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
3. Add a telegraph in `src/client/telegraph.ts`, its own animation in `src/client/abilityfx.ts` (a walk or jump
   style for a move, a strike for an attack, a guard for a DEFEND card) and a staged moment in
   `src/client/fxscenes.ts`: a test fails until every card has one. Watch it in the ability lab (`/fxlab.html` on
   the dev server).
4. Add golden tests in `src/engine/keywords.test.ts`, then run `npm run sim` to check balance.

## Art

All art is drawn in code at low resolution and scaled by whole numbers: plates, mechs in 8 poses and icons.
Mechs are built per frame from a body (torso, legs, head) with hardpoint anchors, and every fitted module draws
an overlay at its anchor (`src/client/gfx/mechart.ts`); Mk II modules glow, and damage adds soot and embers.
These are placeholders for the painted art in the art prompts doc.
Shading uses hue-shifted ramps, selective outlines and rim light (techniques from codixel). Explosions and hit
sparks come from pixelfx. The juice layer adds screen shake, hitstop, two-frame impact flashes, slow motion on
the last kill, zoom punches and announcer slams.

**Ability animations.** Every card plays its own animation (`src/client/abilityfx.ts`), and the statuses and
passive blocks that show in a round get a flourish. Moves: STEP stomps, DASH thrusts, LURCH staggers, QUICKSTEP
blurs, BARGE trudges, RECKLESS RAM burns, GRAPPLE HOOK reels in on a line, LEAP arcs, TELEPORT glitches out and
back, WINGS takes off and hovers until it lands, PASSING CUT is just past, TRANCE leaves a phantom. Attacks: blades
sweep crescents (SWIPE, KICK low, VENDETTA red), KATANA and ISSEN wait, cut in one hairline and open a beat later,
PUMMEL is a flurry, GRAPPLE throws clamps on chains, STUNNING FIST crackles, ALL IN comes down in fire, WHIRLING
BLADES and CYCLONE spin, EARTHQUAKE stamps and cracks the deck ring by ring, SCRAP BURST throws shrapnel, SELF
DESTRUCT overloads. Guns: POTSHOT and STRAFE fire tracers, ROCKETS and SHOOT AND SCOOT launch rockets, MORTAR lobs
shells high, BOMB scatters bomblets, BOMBARDMENT and HELLFIRE rain out of the sky onto marked plates, RAILGUN
charges and fires a beam down the line, HARPOON stays on its catch through the pull, MINE is tossed. Defences:
struts, armour panels, a dome, a cage, shield panels, spikes, a stance circle, welding sparks. The move events say
which card each mover played (`cards`); older replays without it dash as before. The ability lab (`/fxlab.html`
on the dev server) plays a staged moment for each card (`src/client/fxscenes.ts`) by the real rules.

**Sound.** Effects are short CC0 samples in `public/audio/` (provenance in `public/audio/CREDITS.md`) played
through WebAudio in `src/client/audio.ts`, each with a little random pitch and volume so repeats don't sound
identical. They load lazily after the first tap. Many sit on top of a synth layer (sub thumps under explosions
and hits, chimes under the lock-in and win), and the UI ticks, wind-ups, falls and the announcer stay pure synth.
Any sample that is missing or hasn't decoded yet falls back to its synth version, so the game is never silent.

**Music.** Three looping tracks in `public/music/` (made with Suno, all rights reserved, not MIT): Crucible Circuit
on the title, menus and lobbies, HARDPOINT during matches, and Welcome to the Circuit in the career hub.
`src/client/music.ts` streams one `<audio>` element through its own gain in the WebAudio graph (so volume works on
iOS too), starts on the first tap, cross-fades on a change of track (0.8 s out, 1.2 s in) and pauses while the tab
is hidden. `musicTrack()` in `main.ts` picks the track each frame. The speaker in the top right corner opens the
audio panel: music and effects volume (saved per browser) and mute. More tracks go in `TRACKS` and `musicTrack()`.

**3D view.** With WebGL2 the board is drawn by the stage (`src/client/stage/`): the plates are lit hex
prisms, the mechs are upright sprites, and the flat view's marks, paths and reticles are painted onto the plate
tops. Ghosts, badges and effects stand in the air around the mechs; health bars and statuses stay crisp pixel art
pinned over each mech on screen. The play camera looks down a little lower than the flat view, zooms to fill the
arena with what is left of the deck, and takes drags, the wheel, pinches and keys (`src/client/viewcam.ts`). It
turns at most 15 degrees and springs back when let go, so the board always settles at the angle the art was drawn
for. Plates and mechs are picked through the camera. V or the 3D button switches to the flat board (saved per
browser); without WebGL2 the flat board is all there is.

**Replays.** Every knockout gets an action replay before the next round, of just the action that caused it: the
volley that landed the killing blow (from its "strikes" event), the first step of the move that ended in a crash,
a mine or a fall, or the cull. The board is set to the moment before by fast-forwarding the round's replay
silently. The interface clears, the board holds while the cameras get into place and the announcer calls it in
("LET'S GET A REPLAY OF THAT!", taking turns with a few other lines), then the action plays at 0.75 speed with a
directed camera side-on to the attacker and the victim, or looking down into the pit for a ring-out. The round that ends a match plays a highlights reel instead: its knockouts and, when there were few,
its heaviest hits, in match order (`src/client/replays.ts`). LAST TURN plays the round before again while the
plan clock keeps running. Holding the left mouse button anywhere off a button or card (or Space) plays any
replay, rewatch or round resolution at 2x. Holding the right button still (a right-drag turns the camera) for half a
second skips it, so a right-click to cancel a card never does; the next replay waits for a fresh hold. Once no human
pilot is fighting (the round on screen started with none alive), the right-button hold plays at 5x with the effects
muted (`setHushed`; the music plays on) instead of skipping, so the AIs settle it quickly but visibly.

**Cinematic mode.** After 20 seconds with no tap, key, mouse movement or scroll (and nothing held or being
aimed), the feed cycles roaming cameras behind the interface, with a small camera bug naming the shot. The first
input brings the player's camera back and also does what it says (a card click picks the card up). With the
interface hidden (H or the eye button) it is the full broadcast look instead: letterbox bars, and the first input
only returns control. The camera button by the board turns the idle cameras off (saved per browser). The roaming
cameras: low sweep, orbit, skycam,
crane, from the pit, pilot cam, hero and face off. The camera dollies out of the player's own view into each shot
and back. Without WebGL2 the finished frame is re-projected as a tilted plane instead (Mode-7 style). Shots
zoom to fit whatever is left of the arena. Rounds keep playing underneath, and the plan timer still sends your
orders (`src/client/cinematic.ts`).

**Behind the menus** (`src/client/demo.ts`). The title, the career screens and the lobby show an AI match under the
roaming cameras, always on and never cut away by input: 3 or 4 rookie AIs in random prebuilts and colours on a
random venue, with the sound off and no replays. The AI plans the next round one pilot per frame while the last
one plays; when the match ends, a new one starts. The broadcast scanlines stay on over every menu.
