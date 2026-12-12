# Progression redesign: work log

Spec: `docs/redesign/design.md` (snapshot of the design doc's main tab). To-do: the doc's To-do tab.

## User decisions (To-do tab, 2026-12-12)

- Wider power curve: yes, but **frames can only be upgraded once** (Mk I → Mk II). Progression comes from buying better frames.
- Fortify's tier: "make your own call" → Tier 1, Plating 1 (Mk II: Plating 2).
- Quick-play "stock decks": unanswered → my call: prebuilts keep frames and parts, deck = stock deck + their parts' cards.
- Targeting Visor: yes, and every card with similar ranged targeting.
- Mk III: skip for now. Upgrades stay Mk I-II; the upgrade UI work still happens.
- Gatehouse in brawls: accept.
- Kestrel: do a general AI pass ("funky decisions like waiting on the edge of the map to die").
- Recalibrate and Overclock: teach the AI to use them.
- Fighting damaged: repair prompt, and make the damaged penalty less severe.

## Extra requests

- Hovering an opponent's skills in the opponent viewer shows what they do.
- Deck adjustment more obvious in the workshop.
- Smaller maps, especially duels.
- General AI pass for better decisions.
- Then: faster tests; run top AI variants against each other, iterate on strategies; store results; feedback for review.

## Progress

(newest last)

### Phase 1: draw rules (done)
- Engine: hands carry over; end-of-round draw is "clean" (empty hand → refill to limit, `st.reloads`++), "pass" (any empty
  slot → refill, `st.passes`++) or "one" (draw 1, +1 with Momentum Mk II). New `draw` event. `dealRound` split into
  `dealOpening` + `startRound`. Stash's keep rule is gone.
- Quick Draw (card id still `stash`): 0 AP Instant, draw 2 (Mk II 3). The design said draw 1 / Mk II 2, but at 0 AP
  draw 1 only replaces itself, a trap card; noted for review.
- Any empty slot counts as PASS (simplest rule; "must pass when nothing is playable" falls out of it).
- AI: hand-size term in `evaluate` (12 per card up to 2, 4 per card beyond); rivals' plans capped by their public hand
  size; `playInstants` plays Instants one at a time and orders Recalibrate's top cards.
- BUG FOUND: tools/headless.ts counted an Instant as played only when `applyPlanning` *failed*, so the last playtest's
  "AI never plays Stash / Recalibrate / Overclock" was a counting bug.
- Client: hand stays between rounds, new cards dealt from the pile (gold-edged after a clean reload), hand-size pips
  under each mech's Structure bar, CLEAN RELOAD label + gold ring + chime, hints about PASS / empty hand.
- Career: `Tally.reloads`, +10% fame each up to +30% (`reloadBonusOf`), shown on the result screen.
- Skipped: retuning today's builds under the new draw (Phase 2 replaces every deck anyway).

### Phase 2: stock deck and Circuit Tier 1 parts (done, c818e3e)
- New stock cards Step / Jab / Potshot / Guard; stock deck Step x3, Jab x2, Potshot x2, Guard x1.
- Dash / Swipe / Missile / Brace now come from Circuit 1-energy parts: Jump Jets (generic slot), Arm Blade (arm),
  Missile Pod (back), Bracing Struts (chassis), so all four fit the Journeyman (2 energy picks two). New Mk IIs:
  Dash 1-3, Swipe's middle plate 2 dmg, Missile range 1-3, Brace + Plating 1. My calls; review.
- Classic mode keeps Dash / Swipe / Missile / Brace (`CLASSIC_CARDS`).
- Visor: +1 / +2 range on every ranged card that targets plates (Potshot, Missile, Salvo, Mortar, Cluster, Siege,
  Furnace...). Railshot (a line, already 6) is not stretched.
- Prebuilts: decks generated = stock deck + 2 copies of each part card (1 of an Instant). Standard Issue is now
  Journeyman + Missile Pod + Jump Jets (the old 3-energy fit no longer fits).
- Undercard rivals: 65% one cheap part, else none. Higher leagues: part cards x2 (x3 from Prime), then stock cards.
- Save v2 migration: grants the four parts if their card was in any deck, fits them on the active frame where
  slot + energy allow (most-used first), and swaps the rest back to stock cards.
- Damaged: MAX_DAMAGE 2 -> 1, faults 30% -> 15% (-5% per spare energy, min 5%). REPAIR & FIGHT modal.
- Quick balance (4 games a pairing, veteran): clockwork 75%, ram 68%, standard 61% ... bonfire/gatehouse 29%.
  Noisy; Bite landed 0 of 24 plays and Haymaker 0.06 hits a play, so melee is hard to land under the new
  movement. Revisit in the AI pass.

### Phase 3+4: card tiers and the upgrade UI (done)
- `ModuleDef.tier` (1-3) now sets energy (= tier), price (200 / 600 / 1,500) and standing (walk-in / Customer /
  Partner). Sponsor standing no longer gates any part.
- Re-tiers: Piston Fist 1->2, Clamp Hands 2->3, Repair Rig 2->3, Interdictor 2->3, Scrap Burst charge 2->3 (my call:
  its 1.0-1.5 damage per play is signature level). Railshot back to 2 damage (Mk II 3). Fortify stays Tier 1.
- Tier 3 cards: 1 copy in a deck (`copiesAllowed`), fitting one adds 1 copy.
- Mk II: costs the part's price again, no extra energy, needs Customer with the maker (Circuit parts: no standing,
  otherwise the stock parts could never be upgraded).
- Prebuilt fits that broke under the new energies: Ram drops Reinforced Plating, Bonfire drops Salvage Jaws,
  Redliner drops Jaws, Puppeteer adds Jump Jets, Card Engine adds Tactical Uplink.
- Rivals follow league tier caps: Undercard stock + one T1; Regional T1 + one T2; Prime T2 + one T3; Crucible any.
- UI: UP button on each fitted part (blinks gold after the first win until the first upgrade, with "NEW: UPGRADE A
  PART"), its tip shows both card faces side by side; tier tag in the shop and tooltips; tier and Mk pips on card
  faces (so in matches too); deck editor caps Tier 3 cards at 1.
- Balance tool: `league:<name>` and `ladder:<maker>` pools build rivals the career's way.
- FINDING: `ladder:lumen` (6 duels a pair) ranked regional 72%, undercard 50%, crucible 39%, prime 33%. Higher
  tiers are not winning in AI hands (crucible build spent 20% of slots winding up Siege). The AI pass and the
  tournament should look at this before tuning cards.

### Phase 5+6: frame ladder and economy (done)
- Frames: 23 in four tiers. Journeyman (stock, S4 E2, workhorse: its Mk II costs 25% less); 8 entry frames
  (600 CR, walk-in, S4 E3, 4 hardpoints; Contender 5): Contender, Kitehawk (nimble: Step +1), Mule (heavy, S5 E2),
  Lookout (Potshot and Missile +1 range), Picket (first bump halved), Shrike (pulls +1), Tinder (furnace),
  Abacus (warm-up: draw 2 at the end of rounds 1-2); the 7 line frames (1,400 CR, Customer); 7 flagships
  (3,500 CR, Partner, E5, 6 hardpoints, a built-in part): Peregrine (light + Momentum), Juggernaut (+2 collisions,
  Retaliation), Longsight (rangefinder + Stabiliser), Citadel (stubborn, Guard holds like Brace), Spindle
  (leverage + Fault Tolerance), Kiln (furnace + Redline Governor), Sibyl (hand 6 + Predictive).
- Frame Mk stops at II (+1 Structure, +1 energy) for max(300, half the price); the Journeyman's is 225.
  Old saves with Mk III-V are clamped to II and refunded what those Mks cost.
- League pay: Undercard 120 / Regional 300 / Prime 650 / Crucible 1,200 for a win.
- Fights below: the board keeps one fight from the league below (its pay, half its fame). My reading of "no
  title progress": its fame cannot take you to the title bout mark (capped at mark - 1).
- Rivals' frames by league: Undercard mostly stock, Regional entry/line, Prime line, Crucible line/flagship;
  Mk II more often higher up.
- Open Garage: one tier cap (stock / T1 / T2 / any) caps frames and parts; frame Mk cap is now 1-2.
- Art: entry frames draw cross-bracing, flagships a pauldron and gold rivets.
- Not done from the design doc: "prebuilts get a league tag".

### Extras (done)
- Opponent viewer: hovering the frame, a module, a deck card or a played card shows its full rules (the workshop's
  tooltips).
- Workshop: a DECK panel under the hardpoints shows every card and count, blinks EDIT DECK when the deck breaks a
  rule or a fitted part's card isn't in it, and opens the deck editor (whole panel is clickable). The shelf entry
  is now "EDIT DECK".
- Smaller arenas: radius 4 (61 plates) for up to 4 pilots (was 5 / 91), radius 5 for 5-6 (was 6 / 127). Venues
  keep what lies inside the rim. A smaller arena starts its cull one round later per ring short of 5, so the
  last 7 plates arrive at about the same round. Sims (veteran, prebuilts, random venues): duels 5.3 rounds
  (25 destroyed / 19 ring-outs, was 9 / 36 at radius 5); 4-pilot brawls 6.8 rounds (41 / 32, was 21 / 52).
  I tried radius 3 duels too (37 plates, 4.6 rounds): too cramped for the venues' terrain, so duels match
  the small brawls. `newMatch(..., { radius })` and `setRadiusRule` let the lab try other sizes.

### AI pass (done)
- Overclock now works for the AI: plans account for its -1 AP discount (before, the AI paid the Structure and
  still planned the 2 AP card as taking both slots).
- The AI no longer sees its own draw order (it planned with the real pile, so it knew its next draw). The
  cards a Recalibrate showed on top stay known.
- New evaluation terms for the cull: `escape` (plates inward still needed to clear the next ring to drop),
  `strand` (those plates beyond the move cards in hand), `doom` (on a flagged plate with no move card), `cycle`
  (stranded: playing cards to dig for a move card beats sitting on a full hand) and `chargeAim` (a winding charge
  whose landing plate is on or next to a rival).
- The diagnosis behind it: a mech with a full hand and no move card can't draw (draws only top up to the hand
  limit), so it sat on the rim passing until the cull took it. That's most of "waiting on the edge to die".
- First try rewarded keeping a move card in hand; the old AI beat it 27-11, because it wouldn't spend its last
  move card. Reworked so walking inward never scores worse. Pro vs old over 240 paired mirror duels: 54% (not
  significant), cull deaths 0.13 vs 0.22 a game.
- `AiOptions.weights` / `.profile` let the lab override any weight or search setting; Weights, Profile, BASE,
  PERSONA and PROFILE are exported.
- The AI lab (`npm run ailab`): variants in tools/ailab/variants.ts, worker threads on every core, paired seeds
  with sides swapped, mirror builds, early stop on a 95% Wilson interval. About 4.5 ace duels a second on 4 cores
  (the old balance runs were single-threaded).

### AI lab tuning (done; details in docs/ai-lab/REVIEW.md)
- Weights for every difficulty: rival damage 26 (was 16), kill 130 (90), proximity 6 (2); snipers no longer back
  away. Pooled over five seed sets: 52.6% of 1,386 mirror duels against the old ace. Small but real.
- The cull terms from the AI pass are the clearest gain: cull deaths down about 40% against the same opponent.
- Ace: 22 rival samples, picks between its top 2 plans at a low temperature (as strong as always taking the best,
  a little harder to read). Halving the samples cost about 4 points on one seed set, so it stays at 22.
- Veteran: 6 samples, top 6 at temperature 1. The shared weights had left it level with the ace (50.5% over 300
  duels); now the ace beats it about 60-40 and it beats the rookie about 60-40.
- Tried and left at 0 or out: a "reach" term, guessing the AI's own draw order per sample (`mixDraws`), harder
  stranding, a "brink" term for shove lines next to dropping plates, risk-averse scoring, rivals thinking a level
  deeper. None beat the shipped ace.
- `tools/ailab/culls.ts` traces every cull death: most come with no move card in hand on the outer ring, and the
  decks with only the 3 stock Steps are culled about twice as often (an open question in the review).
- Later (round 17): the ace deals each rival 4 plausible hands from what the table can see (deck list less the
  public discard pile, hand size, cards a Predictive Suite peeked) and guesses its plans from those, instead of
  letting an unseen rival play any card left in its deck. About 58% of decided duels against the ace without it;
  a lab-only ace that saw rival hands had shown 65-35 was there to find.
- Round 25: against 3+ rivals the ace uses 16 samples and 2 dealt hands (`brawlSamples`, `brawlDeals`): a 6-pilot
  turn fell from 355 ms (worst 1.2 s) to 190 ms (worst 0.5 s), level in 6-pilot lab games. The solo client runs
  the room's bots back to back on the main thread, so a web worker for the AI is the full fix if phones stall.
- Round 36: every difficulty plays Quick Draw as soon as it's held (it used to save it for a hand of 3). 59% of
  decided duels on the builds that carry it, over two seeds; also playing it with no move card in hand was level.
