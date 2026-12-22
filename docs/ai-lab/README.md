# AI lab

Results of pitting AI variants against each other. The tool is `tools/ailab.ts` (`npm run ailab`), the variants
are in `tools/ailab/variants.ts`, and every run appends one JSON line to `runs.jsonl` (variant settings, games,
wins, draws, the 95% interval, rounds, how mechs went out, damage dealt, Instants played).

How a run works:

- Duels seat both pilots in the same build (mirror), so only the AI differs. The build rotates through the 8
  prebuilts and the 7 example builds; the venue rotates through all 6.
- Every seed is played twice with the sides swapped, so seats, spawns and builds cancel out.
- Brawls (`4` pilots) seat two pilots per variant in four different builds and score first place.
- A run stops early once it has at least `MIN` (60) games and the 99% Wilson interval for A's share (draws count
  half) no longer contains 50%, or when its game budget runs out. The report gives the 95% interval. (Round 1
  stopped at 40 games on the 95% interval, which let at least one false verdict through: see REVIEW.md.)
- Games run on worker threads, one per core.

- `CAREER=undercard|regional|prime|crucible|all` plays rival builds from the career's own generator
  (`makeBuild`: 3 per maker per league, fixed, with the maker's personality) instead of the prebuilts, so a
  result can be checked on the builds players actually meet. "By build" then reports by maker.

`REVIEW.md` is the write-up of the tournament; the `r*.txt` files are each round's console output.

## Why pilots go out to the cull

```bash
npx tsx tools/ailab/culls.ts pro 160 1
```

Plays mirror duels for one variant and prints every pilot the cull took: its ring, hand, move cards and plan
that round and the two before, plus a tally of how every pilot went out (culled, shoved off, destroyed).
Design experiments, lab only: `EXTRA=step` adds cards to every deck (past the 3-copy rule), `CULL_DELAY=1`
starts the cull a round later (`setCullDelay` in `src/engine/resolve.ts`, 0 in the game). The `culls-*.txt`
files are its output.

## Attacks at plates nobody could reach

```bash
npx tsx tools/ailab/aimcheck.ts veteran new 30    # or rookie / ace; "old" plays the pre-round-43 aiming
npx tsx tools/ailab/habits.ts veteran 40       # openings, how dry its hand runs, when it recalibrates and Lurches (add "prebuilt")
```

Plays mirror duels and counts the AI's attacks whose footprint touches no plate the rival could reach with its
real hand, and how many cover the rival's current plate ("!belief" entries: impossible even from what the AI
could see).

## Lab-only AI options

Some `Profile` settings exist only for the lab and are 0 or unset in the shipped difficulties: `cheat` (sees
rival hands, an upper bound), `infer` / `inferT` (weigh dealt hands by the rival's last round; needs
`AiOptions.prev`, which the lab passes and the game doesn't), `countCards`, `mixDraws`, `risk`, `level2`,
`nash` / `nashReply` / `nashIters` (duels as a simultaneous game, mixed by regret matching), and the `reach` and
`brink` weights. Instant timing is a lab policy too (`Variant.instants`: when to play Quick Draw and Reboot).
Each has its round in `REVIEW.md`.
