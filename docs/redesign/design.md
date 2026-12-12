
# HARDPOINT progression redesign
 · 
Start every pilot with a bare-bones deck and let parts, upgrades and frames carry them far beyond it: a champion's frame becomes about 2.7× a new pilot's (1.7× today), with card tiers adding several times more damage per play on top.
- PASS to reload. Hands carry over and you draw 1 a round. Spend a slot on PASS to draw back up to 4, or empty your hand to reload for free.
- A minimal stock deck. Step, Jab, Potshot and Guard. Today's Dash, Swipe, Missile and Brace become the first cheap parts you buy.
- Four card tiers. Stock, cheap (1 energy), standard (2) and signature (3), each clearly stronger than the last.
- Module Mk I-III. Upgrades still exist but stop at Mk II and are easy to miss; they get a third Mk and a button on the mech itself.
- Three frames per maker. Entry (600 CR), today's line frames (1,400 CR) and a flagship (3,500 CR, Partner standing).
- Leagues cap their rivals' tiers, so the wider gap shows up as growth, not as unwinnable fights.
## Where things stand
Today a champion's mech is only about 1.7× as strong as the stock mech you start with. Threat (Structure plus energy, the number the fight board compares) goes from 7 at the first fight to a median of 12 in the Crucible, 15 at most, across the 28 simulated careers of the last playtest.
|Part of the game
 |Today
 |
|Starting deck
 |8 cards: Dash ×2, Swipe ×2, Missile ×2, Brace ×2. Swipe (arc of 3, 1 damage, shove 1) and Missile (range 1-2, 2 damage) are as good as most maker cards
 |
|Drawing
 |Every round you draw back up to 4 for free; what you don't play is discarded (Stash keeps up to 2)
 |
|Modules
 |48, priced 150 CR per energy (150-450 CR). Each brings one card, or a passive
 |
|Module upgrades
 |Still in the game, but easy to miss: Mk II only, behind 100 reputation with the maker (Customer), costing 250 × (energy + 1) CR. The button is in YOUR PARTS, beside SELL. Mk II improves the card (Haymaker 2 → 3 damage) and takes 1 more energy
 |
|Frames
 |8: the free Journeyman plus one frame per maker at 1,200-1,500 CR. Structure 3-5, energy 3-5
 |
|Frame upgrades
 |Mk I to Mk V for 300-1,200 CR a step: +1 energy a Mk, +1 Structure at Mk III
 |The problem in one line: the starting deck is already strong, each maker has one frame, and upgrades add a little, so a new pilot and a champion play almost the same game.
## Lessons from the playtest
The last playtest ran 28 simulated careers (noob, beginner, pro and strategist testers, one per maker) and thousands of AI-against-AI matches. Most of what it found is fixed in today's game, and the redesign must keep it fixed. The rest is still open; each open point has a decision or a task in the To-do tab.
### Fixed today: keep it fixed
|Pain point
 |What the testers hit
 |Today's fix
 |What the redesign must keep
 |
|Stuck with no fight
 |A strategist ended in Prime with 73 CR, below every entry fee
 |While you can't afford any fight, one becomes a free scrap bout for half pay
 |The new pay and entry fees still leave a free fight on the board when you're broke
 |
|Damage spiral
 |Noobs fought damaged in 99% of fights and never left the Undercard
 |Free repairs in the Undercard
 |With the weaker stock deck, the Undercard stays forgiving: free repairs and stock-deck rivals
 |
|Title wall
 |Noobs needed a median 5 title attempts per league
 |Undercard and Regional champions fight at veteran skill
 |Champions at their tier cap and full Mk only from Prime up; early champions stay beatable
 |
|Missing cards
 |60% of noob fights had fitted parts whose cards weren't in the deck
 |Fitting a part adds its cards
 |Tier 3 parts and Mk III upgrades add their copies automatically too
 |
|Trap parts
 |Lumen beginners with Spotter Drone and a 2-AP Mortar won 13-15% of Undercard fights
 |Mortar became 1 AP
 |Every card sits in its tier's damage band; no cheap part may be a trap
 |
|Late 2-AP attacks
 |Haymaker landed on 3% of plays; Mortar dealt 0.14 damage a play
 |Both became 1 AP
 |A 2-AP attack hits an area or plates, never a single mech that can step away first
 |
|No movement
 |Builds without a move card won 4% of duels
 |Every build carries Dash
 |The stock deck keeps Step, so no build is left without a move
 |
|Brawl-only strength
 |Fortify soaked several rivals' hits a round; Rampart farmed bump damage
 |Plating 1; Stubborn ignores only the first bump each round
 |Every tier is checked in 4-pilot brawls as well as duels
 |
|Thin decks
 |Clockwork and Bonfire won 14-15% of brawls
 |An extra copy of a basic each
 |Check prebuilt decks again once the old basics become parts
 |
|One fix breaks another
 |Once Mortar worked, Railshot pushed Gun Line to 62% of duels
 |Railshot down to 1 damage
 |Tune a tier as a whole, not one card at a time
 |
### Still open
- Gatehouse leads brawls. It won 33-41% of 4-pilot brawls on every seed (par 25%) by holding the centre while the others trade. Its duels are at par.
- Kestrel careers run slow. Weaver careers were the only strategist careers not to win the Crucible within 80 fights, and Kestrel beginners win 19-20% of fights against 23-38% for the other makers. Mines and pulls may suit the AI less than a person.
- Cards the AI never plays. Stash, Recalibrate and Overclock were fitted but never played by pro and strategist testers. Stash becomes Quick Draw in this redesign; the other two need a decision.
- Noobs stall in Regional. Noob testers never repair, so from Regional on they fight damaged: 29% reached Regional and none reached Prime.
- Beginners never take the Crucible title. 57% reach the Crucible, but none win it within 80 fights. The rollout target (beginners reach Prime in most careers) accepts this.
- Only the AI has played. How readable the screens are, and whether losses feel fair, needs real players.
- The tests are slow. A full playtest takes 4-9 minutes, and a balance run plays thousands of matches. Both already split the work across every CPU core of the machine they run on (4 in a cloud session), and one seed's win rate still wanders about 7 points at 210 games a build. Every phase of this plan reruns both, so the tools should get faster before the building starts.
## Drawing cards: PASS to reload
Cards stop arriving for free: you keep your hand between rounds and spend a slot on PASS to draw back up to your hand limit. Every reload becomes a decision, and a gap in your defence that rivals can read.
Rules
- You draw 4 at the start of a match. The hand limit stays 4 (Oracle 5, Expanded Processing Unit +1).
- Cards you don't play stay in your hand for the next round. At the end of each round you draw 1 card, up to your hand limit; with an empty hand you draw back up to the limit instead, for free. Played cards go to the discard pile, which is shuffled into a new draw pile when it runs out.
- PASS is an order like a card: it fills one slot, does nothing in it, and at the end of the round you draw back up to your hand limit. Passing in both slots draws no more.
- With no playable card in hand you must pass.
- Winding up a 2-AP card is not a pass. Instants (0 AP) need no slot and still play.
- Every pilot's hand size is shown above their mech, so a rival down to 1 card is probably about to pass.
What it changes
- Tempo drops for pilots who reload early, to 1.5-1.67 cards a round; pilots who empty their hand keep playing 2. Matches get longer, and the shrinking arena matters more.
- Passing is a risk. The passing slot does nothing, so a rival who reads it gets a free hit or shove. Guard cards and ranged pressure gain value.
- Draw becomes a stat. Hand limit and card draw turn into something parts can improve, which gives Meridian a clear identity (see Card tiers).
- Stash is obsolete as written, since hands now carry over; it becomes QUICK DRAW: draw 1 card now (Mk II: 2).
- The AI needs a pass rule: pass when it holds 1 card or fewer, or when no card in hand scores above holding. Both must be tuned in the balance tool before anything else changes, since this shift alone moves every matchup.
## Rewarding an empty hand
Decision: the clean reload, with a steady draw of 1 card a round. At the end of each round you draw 1 card, up to your hand limit. End a round with no cards in hand and you draw back up to the limit instead, for free. PASS still reloads to the limit, at the cost of a slot.
A clean reload pays three ways:
- Tempo. The free draw-up, worth about one extra play every 3 rounds.
- Fame. In career fights, each clean reload adds +10% to the fight's fame, up to +30%, on any finish that earns fame. It stacks on top of the crowd's bonus for ring-outs and comebacks, so a pilot who plans ahead climbs the leagues sooner without earning extra credits.
- A moment. The mech flashes gold, CLEAN RELOAD pops above it, and the new cards fly from the deck and fan into the hand with a rising chime. Rivals see the gold pulse and the hand counter refill, so players learn the reward by watching it happen. The fight result lists each clean reload beside the fame it earned.
Why it still pays to plan. You play 2 cards a round and draw 1, so your hand shrinks by exactly 1 a round. A hand of 4 runs dry after 3 rounds, and any hand limit drains just as evenly. The hand sizes in brackets are after the round's draw:
|Rhythm, hand of 4
 |Round 1
 |Round 2
 |Round 3
 |Cards played per round
 |
|Empty the hand
 |Play 2 (3)
 |Play 2 (2)
 |Play 2, free reload (4)
 |2
 |
|Best early reload
 |Play 2 (3)
 |Play 2 (2)
 |Play 1, PASS (4)
 |1.67
 |
|Reload at 2 cards
 |Play 2 (3)
 |Play 1, PASS (4)
 |Play 2 (3)
 |1.5
 |Emptying the hand is now worth about a fifth more plays than the best alternative, down from a third without the draw of 1. The reward is smaller per cycle, but each cycle is longer. What the draw of 1 changes:
- Odd hand limits are solved. A hand of H always runs dry after H − 1 rounds of two plays, so Oracle's 5 or a hand of 6 empties as cleanly as 4.
- The commitment changes shape. You are no longer limited to the 4 cards you were dealt: one new card arrives each round. The reward now goes to staying off PASS for a whole cycle. Planning shifts from sequencing a known hand to keeping it flexible for what arrives.
- Bad hands hurt less. A dead card can wait while new draws arrive, so early passes get rarer. That is the main risk: a PASS nobody uses is not a decision.
- Hoarding is punished. A full hand skips the round's draw, so sitting on 4 cards wastes cards.
- 2-AP cards and Instants still shift the count. One card filling both slots, or an extra 0-AP card, can leave you on 1 card. Playing it and leaving the second slot empty ends the round at 0 and reloads you for free. That costs the same slot as passing, so the worst case matches PASS rather than being worse.
- Longer cycles mean longer plans: 6 cards over 3 rounds, with more room for a plan to break.
If testing shows the reward is too weak (pilots who always empty their hand do no better than those who reload early), raise the fame boost first. The stronger knob is letting the clean reload draw to the limit plus 1.
Guardrails
- The reward is tempo, capped at one free reload per hand, so it can't run away with a match.
- Hand sizes are public, so a pilot on 1 card is predictable: everyone can see their last play coming. That is the price of chasing the reward.
- With the draw of 1, every hand limit drains evenly, so hand bonuses can be any size.
- Instants count as cards: to empty your hand you play them too, so holding a 0-AP card can't dodge the rule.
- A charging 2-AP card has left your hand, so it counts as played.
## Starting deck
The stock deck shrinks to four plain cards that can move, hit, shoot and guard, and nothing more. Today's Dash, Swipe, Missile and Brace move up a tier as cheap Circuit Standard parts, so a new pilot's first purchases feel like real upgrades.
|Role
 |Today's basic
 |New basic
 |Change
 |
|Move
 |DASH: 1-2 plates in a line
 |STEP: 1 plate, any direction
 |Half the reach
 |
|Melee
 |SWIPE: arc of 3 plates, 1 damage, shove 1
 |JAB: 1 plate in front, 1 damage, shove 1
 |One plate, not three
 |
|Ranged
 |MISSILE: 1 plate at range 1-2, 2 damage
 |POTSHOT: 1 plate exactly 2 away, 1 damage
 |Half the damage, one range
 |
|Guard
 |BRACE: -1 damage a hit and no shoves, this slot
 |GUARD: -1 damage a hit, this slot
 |Can still be shoved
 |The stock deck is the 8-card minimum: Step ×3, Jab ×2, Potshot ×2, Guard ×1. Three Steps because the last balance pass showed that a deck short on movement gets rung out by the shrinking arena.
The stock Journeyman drops to energy 2 (from 3), so it fits two cheap parts at first. Its Structure stays 4: the floor comes down mostly through cards, so early fights stay readable while the ceiling rises (see Frame ladder).
Undercard rivals use the same stock cards plus at most one Tier 1 part, so the first league stays fair while the player is learning.
## Card tiers
Every role gets a four-step ladder from the stock card to a signature card, and a part's tier sets its energy, price and the standing it needs. Cheap parts are a small step up from the basics; expensive ones are plainly better, not merely different.
|Tier
 |Energy
 |Price
 |Standing
 |Copies in deck
 |Target damage per play
 |
|0 Basic
 |-
 |Stock
 |-
 |Stock deck
 |0.2-0.3
 |
|1 Cheap
 |1
 |200 CR
 |Walk-in
 |2
 |0.4-0.6
 |
|2 Standard
 |2
 |600 CR
 |Customer
 |2
 |0.7-1.0
 |
|3 Signature
 |3
 |1,500 CR
 |Partner
 |1
 |1.1-1.6
 |Damage per play is the number the balance tool already measures (`CARDS=1`); guard, move and control cards get matching targets for damage prevented, ring-outs set up and plays denied. Today's cards are placed on the ladder like this, mostly by the energy their part already costs:
|Role
 |0 Basic
 |1 Cheap
 |2 Standard
 |3 Signature
 |
|Move
 |Step
 |Dash (Circuit Jump Jets), Sidestep, Sprint
 |Flutter, Zipline, Blink
 |Leap
 |
|Melee
 |Jab
 |Swipe (Circuit Arm Blade), Ram, Bite
 |Haymaker, Cleave, Bulldoze, All In
 |Grab & Throw, Quake
 |
|Ranged
 |Potshot
 |Missile (Circuit Missile Pod), Salvo, Mortar
 |Railshot, Furnace Shot
 |Cluster, Siege
 |
|Guard
 |Guard
 |Brace (Circuit Bracing Struts), Fortify, Patch
 |Shield Wall, Anchor, Barrier
 |Field Repair
 |
|Control
 |-
 |Mine
 |Harpoon, Jam, Repulse
 |Disrupt, Singularity
 |
|Draw
 |PASS
 |Quick Draw (Cache)
 |Recalibrate, Reboot
 |Echo
 |What moves, and why:
- Today's basics become Tier 1 Circuit parts: Jump Jets (Dash), Arm Blade (Swipe), Missile Pod (Missile) and Bracing Struts (Brace), 1 energy each. They are the first upgrades a new pilot buys.
- Undo nerfs made against strong basics. Railshot went to 1 damage and Fortify to Plating 1 because Missile and Swipe set a high bar. At Tier 2 they return to 2 damage and Plating 2.
- Re-tier cards that overperform for their energy: Scrap Burst (1.0-1.5 damage per play from a 2-energy part) and Furnace Shot (1.1-1.25) sit at the top of Tier 2 or move to 3 energy.
- Tier 3 is one copy. A signature card is a bomb you draw once a cycle, which keeps a champion's deck strong without letting it repeat the same play every round.
- Passives follow the same ladder: Reinforced Plating (+1 Structure) is Tier 1, Retaliation Plate Tier 2, Counterweight Core and Martyr Engine Tier 3.
## Module upgrades
Module upgrades are still in the game, but they stop at Mk II and hide behind a small button in YOUR PARTS; they should become a main way to grow, with three Mks and an upgrade shown on the card itself. Upgrading a part you love becomes a real alternative to buying a better one: a Mk III Tier 1 card should roughly match a Mk I Tier 2 card.
|Step
 |What it does
 |Cost
 |Energy
 |Needs
 |
|Mk I
 |The card as bought
 |Part price
 |Tier's energy
 |-
 |
|Mk II
 |The improved card (today's Mk II text)
 |1× the part price
 |No change
 |Customer (100 rep)
 |
|Mk III
 |A further step, and +1 copy in the deck (Tier 3: a second copy)
 |2× the part price
 |+1
 |Partner
 |Examples on the new ladder:
|Card
 |Mk I
 |Mk II
 |Mk III
 |
|Swipe (Tier 1)
 |Arc of 3, 1 damage, shove 1
 |Shove 2
 |Centre plate 2 damage
 |
|Missile (Tier 1)
 |Range 1-2, 2 damage
 |Range 1-3
 |Splash 1 to the plates beside
 |
|Haymaker (Tier 2)
 |2 damage, shove 1
 |3 damage, shove 2
 |Ignores Brace and Guard
 |
|Fortify (Tier 1)
 |Plating 1 this round
 |Plating 2
 |Plating carries into next round
 |To make upgrades findable:
- An UPGRADE button on each fitted part in the mech view, not only in YOUR PARTS.
- Hovering it shows the card's current and next Mk side by side.
- Upgraded cards show their Mk as pips on the card face in the match.
- After the first win, the workshop points out that parts can be upgraded.
Mk II no longer costs energy, so an upgrade never forces you to strip another part; the energy cost moves to Mk III, where the gain is biggest.
## Frame ladder
Each maker sells three frames instead of one: a cheap entry frame, today's frame, and a flagship that is plainly stronger. The flagship is the career's long-term goal, gated by standing and price rather than by being a sidegrade.
|Tier
 |Price
 |Needs
 |Structure
 |Energy (cap)
 |Hardpoints
 |Trait
 |
|Stock (Journeyman)
 |Free
 |-
 |4
 |2 (6)
 |5
 |Workhorse
 |
|1 Entry
 |600 CR
 |Walk-in
 |4
 |3 (6)
 |4
 |The maker's trait, weaker
 |
|2 Line (today's frames)
 |1,400 CR
 |Customer
 |4-5
 |4 (8)
 |5
 |As today
 |
|3 Flagship
 |3,500 CR
 |Partner
 |6-7
 |5 (10)
 |6
 |The trait, stronger, plus a second one
 |Frame Mks stay (Mk I to V, +1 energy a Mk) and add +1 Structure at Mk V as well as Mk III. Mk prices scale with tier: ×0.75 for entry frames, ×1 for line, ×1.5 for flagships.
Proposed frames (names are placeholders):
|Maker
 |1 Entry
 |2 Line
 |3 Flagship and its extra trait
 |
|Circuit Standard
 |Contender: 5 hardpoints, no trait
 |Journeyman stays the stock frame
 |- (Circuit is the generalist; it has no flagship)
 |
|Calder & Vey
 |Kitehawk: Dash up to 2
 |Swiftlet
 |Peregrine: Dash up to 3; your first move each round can't be read by Spot or Predictive
 |
|Brannock
 |Mule: collisions +1, Structure 5, energy 2
 |Bullhorn
 |Juggernaut: collisions +2; you can't be shoved by lighter frames
 |
|Lumen
 |Lookout: +1 range on Potshot and Missile only
 |Spotter
 |Longsight: +1 range on every ranged card; first ranged hit each round +1
 |
|Bastion
 |Picket: first bump each round halved
 |Rampart
 |Citadel: first bump each round 0; Guard cards also stop shoves
 |
|Kestrel
 |Shrike: pulls move +1
 |Weaver
 |Spindle: shoves and pulls +1; mines you lay are hidden
 |
|Red Ledger
 |Tinder: +1 to your next strike after self-damage, once a round
 |Pyre
 |Kiln: +1 after every self-damage; Redline starts 1 Structure above half
 |
|Meridian
 |Abacus: once a match, draw 2 without passing
 |Oracle
 |Sibyl: hand limit 6; Quick Draw needs no slot
 |The entry frame gives a beginner a cheap way into a maker's style around fight 10. The line frame carries the middle of the career. The flagship is what a champion fights in.
## Power curve
Today the frame stops mattering by the Prime: medians run 7, 10, 11, 12. Under the proposal each league is a clear step (6, 8, 12, 16), and a pilot who falls behind sits visibly below their league's band. Card tiers multiply this, since a Tier 3 card deals four to six times a basic card's damage per play.
## Economy and matchmaking
A wider power gap is only fun if you mostly meet rivals near your own power, so each league caps its rivals' tiers and the payouts rise to fund the flagship parts.
|League
 |Rival parts up to
 |Rival frames
 |Target rival frame threat (Structure + energy)
 |Win pay (today → proposed)
 |
|Undercard
 |Stock + one Tier 1
 |Journeyman, entry
 |6-7
 |120 → 120 CR
 |
|Regional
 |Tier 1, one Tier 2
 |Entry, line
 |7-10
 |250 → 300 CR
 |
|Prime
 |Tier 2, one Tier 3
 |Line, Mk III+
 |11-14
 |450 → 650 CR
 |
|Crucible
 |Tier 3
 |Line Mk V, flagship
 |14-18
 |800 → 1,200 CR
 |
- Threat counts parts. It becomes Structure + energy + the tiers of fitted parts, so the fight board's TOUGH and EASY marks reflect card quality, not only the frame.
- A way down when you fall behind. You may take a fight from the league below for half fame and no title progress, so a pilot who is promoted too early can earn the parts to catch up. Scrap bouts stay as the broke-pilot safety net.
- Champions stay at their tier caps. A league's title holder uses that league's best tier at full Mk, so each title is a check that your mech has grown.
- Selling stays at half price, upgrades included, so changing maker mid-career costs something but doesn't ruin a save.
- Multiplayer Open Garage gains a tier cap beside its frame Mk and energy caps, so hosts can run stock-only, Tier 1 or anything-goes rooms.
## Rollout and testing
Ship it in six steps, each measured with the existing balance and playtest tools before the next starts. PASS goes first and alone, because it changes every matchup.
- PASS draw. Build the draw of 1, PASS and the clean reload, with its fame boost and effect. Rerun the balance tool on today's builds and retune until they are back within today's spreads.
- New basics and Circuit Tier 1 parts. Step, Jab, Potshot and Guard become the stock deck; Jump Jets, Arm Blade, Missile Pod and Bracing Struts carry the old basics. Prebuilts get a league tag.
- Card tiers. Set every part's tier, energy, price and standing, and tune its card to the tier's damage-per-play target. The balance tool gains a tier pool, to check builds within a tier and across tiers.
- Module Mk III and the upgrade UI. The UPGRADE button on fitted parts, the side-by-side preview, Mk pips on cards.
- Frame ladder. 15 new frames: data, traits and a sprite each, which makes this the largest art job of the plan.
- Economy and rivals. League tier caps, new pay, the fight from the league below, threat counting parts. Rerun the 28-career playtest.
Old saves convert on load: each old basic card in a deck becomes the matching Circuit Tier 1 part, owned and fitted where a slot is free, so nobody loses strength in the update.
|Check
 |Target
 |
|Builds of the same tier, duels
 |40-60% each
 |
|A build one tier up, duels
 |Wins 65-75%
 |
|Stock mech against a champion's mech
 |Wins under 10%
 |
|Pro tester
 |Crucible champion in 50-70 fights
 |
|Beginner tester
 |Reaches Prime in most careers
 |
|Noob tester
 |Reaches Regional in most careers
 |
|Any tester
 |Never stuck with no fight to take
 |
|Every maker, pro tester
 |Crucible champion within 80 fights
 |
|Noob tester
 |Fights damaged in under a quarter of fights
 |
|Every fitted card
 |Played by pro and strategist testers
 |
## Open questions
- Does PASS take one slot or the whole round? One slot (proposed) keeps tempo; a whole round makes reloading a bigger, rarer decision.
    - ONE SLOT
- Are hand sizes public? Showing them (proposed) makes passes readable and adds bluffing; hiding them keeps orders fully secret.
    - PUBLIC
- How wide should the gap be? This draft targets threat 6 at the start and about 20 for a maxed flagship. Wider makes progression felt more; narrower keeps a skilled new pilot able to upset a veteran.
    - WIDER. Each mech upgrade should bring a noticeable power boost
- Should prebuilts in quick play use stock decks or tiers? Quick-play lobbies could offer a tier per room, like the Open Garage cap.
    - Stock decks
- Does Circuit need a flagship? It is the generalist maker, and Journeyman Mk V may be enough of a ceiling.
    - No flagship
- Art budget for 15 new frames. Recolours of today's eight frames could stand in until each gets its own sprite.
    - New sprites
