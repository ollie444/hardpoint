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
