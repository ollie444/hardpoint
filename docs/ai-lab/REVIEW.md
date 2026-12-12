# AI tournament: review

For review: what the ace ("Pro") AI was tested against, what helped, what didn't, and what to decide. Raw numbers
are in `runs.jsonl` and the `r*.txt` logs; how a run works is in `README.md`.

## Setup

- Every matchup: the shipped ace (`pro`) against one variant, mirror duels (both pilots in the same build), every
  seed played twice with the sides swapped, builds rotating through the 8 prebuilts and 7 example builds, venues
  through all 6, radius 4 arenas.
- A share above 50% means `pro` won more. "Clear" means the 95% interval excludes 50%.
- Budget 200 games a matchup (about 40-60 s on 4 cores); stopped early when clear.

## Round 1: one change at a time (seed 1)

| Variant | What it changes | pro's share | Verdict |
| --- | --- | --- | --- |
| wide | 32 rival samples, shortlist 200 (2.4x the work) | 51.7% | same |
| narrow | 11 rival samples (half the work) | 51.7% | same |
| paranoid | rival models all greedy, no random plans | 63.7% (62 games) | worse (to confirm) |
| loose | picks among its top 6 at temperature 0.6 | 60.1% (74 games) | probably worse |
| sharp | always takes its best plan | 47.3% | same, leaning better |
| aggro | rival damage 26 (16), kill 130 (90) | 46.0% | same, leaning better |
| turtle | own Structure 60 (40) | 53.3% | same |
| centre | centre pull 8 (3) | 51.5% | same |
| hoarder | cards in hand worth more | 54.8% | same |
| spender | cards in hand worth less | 49.8% | same |
| pusher | rivals on the rim and kills worth more | 48.8% | same |
| closer | proximity 6 (2; snipers -2) | 45.0% | same, leaning better; culled half as often |
| plain | base weights, no personality | 50.0% | same |
| humble | half the rival samples random (a quarter) | 55.3% | same |
| chaos | three quarters random | 51.7% | same |
| safe | 25% of each plan's score from its worst sample | 62.1% (66 games) | worse, but likely a false positive (see safer) |
| safer | 50% from its worst sample | 52.5% | same |
| deep | a third of rival samples answer the AI's greedy plan | 54.3% | same |
| deeper | two thirds answer the AI's greedy plan | 57.2% | worse |
| veteran | the shipped veteran, for scale | 64.1% (46 games) | worse |

What round 1 says:

1. **Search effort doesn't matter at this level.** Doubling or halving rival samples and the shortlist changes
   nothing. The ace could run on half its compute (useful for the server, and for brawls where it takes 70-110 ms
   a plan) with no loss.
2. **Randomness in its own choice costs.** `loose` is worse and `veteran`'s main difference from ace is a looser
   pick; `sharp` (no randomness) is level or a little better. The softmax was added so players can't read the
   AI; against other AIs it only costs. Keep a little for humans, but less than veteran's.
3. **Its picture of the rival needs random plans.** All-greedy rivals (`paranoid`) and rivals answering its own
   obvious plan (`deeper`) both made it worse: it over-fits to one guess. The shipped 3:1 greedy-to-random mix is
   about right.
4. **Single weight tweaks don't move it.** Nine weight changes all land within noise. The leads are toward
   aggression (`aggro`, `closer`), and `closer` gets culled half as often.
5. **Early stopping on a 95% interval, checked after every pair, calls false verdicts.** `safe` came out clearly
   worse while `safer` (twice the change) came out level. The lab now stops only on a 99% interval after 60
   games, and every "clear" verdict is re-run on fresh seeds.
