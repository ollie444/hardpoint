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

`REVIEW.md` is the write-up of the tournament; the `r*.txt` files are each round's console output.
