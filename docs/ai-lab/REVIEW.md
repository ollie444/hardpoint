# AI tournament: review

For review: what the ace ("Pro") AI was tested against, what helped, what didn't, and what to decide. Raw numbers
are in `runs.jsonl` and the `r*.txt` logs; how a run works is in `README.md`.

## In short

- **The ace is clearly stronger in duels**: about 56% of decided duels against the ace from before the lab
  (563 decided, rounds 26-27), and 61% against roughly the ace from before the AI pass, going out to the cull
  about half as often as that one (0.14 against 0.26 a duel: the "waiting on the edge to die" complaint). Brawls (4-6 pilots)
  came out level against every change, this one included.
- The big gain came late (rounds 15-17): a lab-only ace that could see rival hands won 65-35, which showed the
  weak spot was guessing what an unseen rival holds. The ace used to let such a rival play any card left in its
  deck at once; now it deals each rival 4 plausible hands from what a player can see and plans against those
  (58% of decided duels against the same ace without it).
- Before that: the AI pass's cull terms cut cull deaths by about 40%, and the lab's weights (more on hurting
  and finishing rivals, closing in) added a couple of points (52.6% of 1,386 duels against the pre-lab ace).
- **Search settings barely matter** above the veteran's level: more samples, deeper rival models, risk-averse
  scoring and always taking the best plan were all within a few points. A slightly random pick is free.
- **The AI's Instant play pays**: on builds that carry Instants, the ace that plays them beats one that doesn't
  58.7-41.3 and goes out to the cull half as often (round 34). Playing Quick Draw at once instead of saving it
  for a low hand added another 59-41 on those builds (rounds 35-36, shipped).
- **The difficulty ladder needed fixing**: the shared weights made the veteran as strong as the ace. A thinner
  rival model brings it back to about 60-40 at each step (rookie, veteran, ace).
- **One duel in five still ends in the cull**, usually a pilot on the outer ring with no move card. Decks with
  only the three stock Steps go that way more often, but neither a fourth Step in every deck (42 against 35 in
  the same 160 duels) nor a cull starting a round later (37) reduced cull deaths. It's how a close duel ends on a
  shrinking arena more than an AI that's stuck.
- About twenty other ideas didn't beat the shipped ace (rounds 8-14, 19-21 and 30-32). They are listed with their
  numbers below, and stay in the code at 0 or as lab variants only.
- **Headroom left: about 8 points**, all in guessing rival hands (round 22: the hand-seeing cheat still wins
  58.5%). Weighing dealt hands by the rival's last round didn't find it (rounds 30-32); longer memory of each
  rival might.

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

## Round 2: re-checks and combinations (seed 2, stricter stopping)

| Variant | What it changes | pro's share | Round 1 | Verdict |
| --- | --- | --- | --- | --- |
| sharp | always takes its best plan | 48.3% | 47.3% | same |
| aggro | rival damage 26, kill 130 | 45.4% | 46.0% | leaning better (54% over 440 games) |
| closer | proximity 6 | 48.5% | 45.0% | same |
| hunter | aggro + closer | 43.8% | - | leaning better (pro's interval tops out at 50%) |
| **hunterSharp** | hunter + always its best plan | **40.1%** (186 games) | - | **clearly better** |
| stalker | proximity 10 | 46.3% | - | same, leaning better |
| paranoid | rival models all greedy | 53.1% | 63.7% | same; round 1's loss mostly faded |
| safe | 25% worst case | 50.6% | 62.1% | same: round 1's verdict was a false positive |
| loose | top 6 at temperature 0.6 | 54.6% | 60.1% | leaning worse (about 5 points) |
| deeper | rivals answer its greedy plan | 54.8% | 57.2% | leaning worse |

What round 2 says:

1. **The pieces add up.** Aggression alone (+4 points) and closing in alone (+2) are each within noise, but together
   and without the random pick, `hunterSharp` beats the shipped ace about 60-40, and is level or better in every
   one of the 15 build mirrors. It gets shoved off half as often (0.09 vs 0.17 a game).
2. **Two round 1 verdicts didn't hold** (`safe`, `paranoid`), which is why every lead gets a fresh-seed check.

## Round 3: is hunterSharp real? (seed 3, and brawls)

`pro2` is `hunterSharp` under a new name: rival damage 26, kill 130, proximity 6, always its best plan.

| Matchup | pro's share | Notes |
| --- | --- | --- |
| pro vs pro2, duels, seed 3, 300 games | 48.7% | level; shoved off 0.16 vs 0.09 again |
| pooled with round 2 (486 games) | about 45.4% | pro2 about +4-5 points, the 95% interval just clears 50% |
| pro vs pro2, 4-pilot brawls, 160 games | 45.3% (69 wins to 84) | same direction, not significant; culled 0.28 vs 0.23 |

The 60-40 on seed 2 was mostly luck. pro2 is a real but small gain: a few points, a steady drop in shove-offs,
and no loss in brawls.

**Where it helps: sniper builds.** Splitting every aggression-type run by the build's personality (the
variant's share of the mirror; above 50% favours the variant):

| Run | cautious | brawler | edgehunter | sniper |
| --- | --- | --- | --- | --- |
| aggro, seed 1 | 54% | 54% | 46% | 59%* |
| closer, seed 1 | 51% | 53% | 54% | 63%* |
| aggro, seed 2 | 55% | 55% | 52% | 55%* |
| closer, seed 2 | 53% | 51% | 47% | 53%* |
| hunter, seed 2 | 60% | 55% | 45% | 58%* |
| hunterSharp, seed 2 | 66% | 58% | 50% | 58%* |
| pro2, seed 3 | 48% | 53% | 39% | 60%* |

The sniper column is above 50% in all seven runs, about
58% pooled over roughly 420 games; edgehunters (Kestrel's Snare and Puppeteer) are at or below 50% in five of
seven. The shipped sniper personality has proximity -2 (keeps its distance), which on radius 4 arenas means
backing onto the rim. Round 5 tests fixing that one personality.

## Round 4: tuning around pro2 (seed 4)

| Variant | Change from pro2 | pro2's share | Verdict |
| --- | --- | --- | --- |
| p2close8 | proximity 8 | 50.4% | same |
| p2kill | rival damage 32, kill 160 | 48.8% | same |
| p2flee | escape 20, strand 40 | 47.5% | same |
| p2old | the AI pass's cull terms off | 54.0% | leaning worse: culled 0.23 vs 0.14 |
| p2half | half the rival samples | 52.1% | same |
| p2tough | own Structure 50 | 49.2% | same |
| p2pick2 | picks between its top 2 at temperature 0.15 | 49.6% | same |

What round 4 says:

1. **pro2 sits on a plateau.** Pushing any of its weights further does nothing measurable.
2. **The AI pass's cull terms hold up a second time.** Without them the AI is culled 0.23 times a game against
   0.14; pooled with round 0's pro vs old, 54% over 480 games.
3. **Half the search is free** (third time: `narrow`, `wide`, `p2half`).
4. **A little randomness is free** (`p2pick2`): choosing between the top two plans at a low temperature costs
   nothing measurable, so the ace can stay hard to read for human players.

## Round 5: one personality at a time (seed 5, 300 games each)

| Variant | Change | pro's share | cautious / brawler / edgehunter / sniper (variant's share) |
| --- | --- | --- | --- |
| sniperFix | sniper builds: proximity +4, rival damage 22 | 48.7% | 50 / 50 / 50 / 55 |
| sniperHunt | sniper builds: hunter's weights | 50.5% | 50 / 50 / 50 / 48 |
| huntNotEdge | pro2, but edgehunters keep their weights | 46.5% | 50 / 57 / 54 / 54 |
| pro2 | (third seed set) | 47.5% | 50 / 57 / 46 / 54 |

Changing one personality leaves the others at exactly 50%, as it should (the same AI on both sides of a mirror,
seats swapped): a check that the lab is fair.

What round 5 says:

1. **The sniper effect is smaller than seven runs suggested**: 55% and 48% on fresh seeds, about 56% pooled over
   roughly 580 sniper games. Real, but a few points.
2. **Splitting by personality buys nothing over pro2.** Keeping the edgehunters' weights (`huntNotEdge`) scores
   the same as pro2.
3. **pro2 over three seed sets: 53.8% over 786 duels** (95% interval about 50.3-57.3), plus 54.7% in brawls.

## Round 6: the shipped settings on fresh seeds (seed 6)

The first ship used pro2's weights with 12 rival samples and a top-2 pick. Checked on a fresh seed set:

| Matchup | Games | Share of the first | Note |
| --- | --- | --- | --- |
| shipped (12 samples) vs ace1 | 300 | 46.2% | the old ace won here |
| shipped vs ace1, 4-pilot brawls | 160 | 49.1% | |
| shipped vs veteran | 200 | 46.8% | the veteran won here too |
| ace1 vs pro2full (22 samples, best plan) | 300 | 48.0% | |
| ace1 vs pro22 (shipped weights, 22 samples, top 2) | 300 | 49.8% | |
| ace1 vs proEdge (edgehunters on old weights) | 300 | 53.0% | |

What round 6 says:

1. **Halving the samples was not free after all**: 46.2% against ace1 with 12 samples, 50.2% (100 - 49.8) with
   22, on the same seeds. Three earlier tests said "no difference"; this one says about 4 points. The ace went back
   to 22 samples (commit `5a32897`).
2. **Edgehunter mirrors favoured ace1 in every seed-6 run** (34%, 40%, 44% for the new weights). Over rounds 3-6
   edgehunter builds lean towards the old weights; the other three personalities lean towards the new ones. Only
   40 edgehunter games a run, so this is a lean, not a finding.
3. **Pooled over every seed set, the new weights beat the old ace 52.6% of 1,386 duels** (95% interval about
   50.0-55.3). Real but small: about one game in forty changes hands.

## Round 7: the difficulty ladder (seed 7)

| Matchup | Games | Share of the first |
| --- | --- | --- |
| pro vs veteran | 300 | 50.5% (141-138, 21 draws) |

**The ace and the veteran now play alike.** Before the lab the ace beat the veteran 64% (round 1, 46 games). The
lab's weights went to every difficulty, and the veteran picks among its top 5 at temperature 0.5, which, with plan
scores spread as they are, is nearly always its best plan anyway. So the gap between them was never the search (the
samples matter a few points at most); it was the weights, and those are now shared. See round 7b for the fix.

## Round 7b: softening the veteran (seeds 7-9)

| Matchup | Games | Share of the first |
| --- | --- | --- |
| veteran vs rookie | 90 | 65.0% (clear) |
| pro vs vetSoft (6 samples, top 6 at temperature 1) | 82 | 62.8% (clear) |
| pro vs vetLoose (top 6 at temperature 1) | 300 | 51.7% |
| pro vs vetBlunt (rivals half random, short list) | 300 | 56.5% (clear) |
| pro vs veteran, 4-pilot brawls | 160 | 51.6% |
| vetSoft vs rookie | 160 | 60.3% (clear) |

- A looser pick alone does nothing: the veteran's top plans score close enough that picking among them freely
  costs little. What weakens it is a thinner model of its rivals (fewer samples, or more random guesses).
- `vetSoft` sits where the veteran used to: about 37% against the ace (the old veteran: 36% against ace1) and
  still a clear step above the rookie (60%).

## Round 8: a "reach" term (seed 10, 300 games each)

New weight `reach`: each rival a strike card in hand could hit from where the pilot stands (rough distances: it
ignores lines and walls). The idea: set up next round's hit rather than just closing distance.

| Variant | pro's share |
| --- | --- |
| reach8 | 47.5% |
| reach20 | 51.3% |
| reachNoProx (reach 20, proximity 2) | 52.8% |

Nothing: the one-round lookahead already finds most of what this term adds. Left in the code at 0.

## Why pilots go out to the cull (`tools/ailab/culls.ts`)

A new diagnostic plays ace mirror duels and, for every pilot the cull takes, prints what it held and did that
round and the two before (`culls-pro.txt`, `culls-trace.txt`).

- **35 pilots culled in 160 duels** (about one duel in five ends this way).
- 29 of the 35 had **no move card in hand** that round; 26 stood on a flagged plate at the start of it.
- From the 13 traced in full: **6 were shoved** onto a plate about to drop, **5 had no move card for two or
  three rounds running** (redliner, gunline, fortress and snare decks hold few move cards), **2 walked outward**
  chasing a hit and spent their last move cards doing it.
- Guessing the AI's own draw order afresh for every sample (`drawMix`, so it can't count on one lucky draw)
  barely moved it: 33 culled against 35.

- By deck: the ten builds with only the three stock Steps as move cards (out of 9-14 cards) were culled in 27 of
  about 214 pilot-games (13%); the five with 5-7 move cards in 8 of about 107 (7.5%). A 14-card deck with 3 move
  cards deals a 4-card hand with none a third of the time.

What this says: the deck-starved deaths looked like a deck question, but a fourth Step in every deck didn't lower
them (42 against 35 in the same duels, `culls-step4.txt`): with more move cards the pilots fight closer and get
shoved off instead. The shoves were an AI blind spot: the AI treated a missing plate as the edge, but not a plate about to
drop, so it would stand next to one with a rival in reach. Round 11 tests a fix.

## Round 9: own-draw guesses and stranding (seed 11, 300 games each)

| Variant | Change | pro's share | culled (pro vs variant) |
| --- | --- | --- | --- |
| drawMix | a fresh guess at its own draw order for every rival sample | 50.5% | 0.13 vs 0.14 |
| drawMixStrand | drawMix, strand 40 | 51.7% | 0.13 vs 0.14 |
| strand60 | strand 60 | 50.5% | 0.13 vs 0.13 |

None of it matters. The AI isn't over-trusting one lucky draw, and weighing "stranded" harder doesn't help when
there is no move card to keep. `mixDraws` is left in the profile at 0.

## Round 10: the softer veteran, confirmed (seed 12, no early stop)

| Matchup | Games | Share of the first |
| --- | --- | --- |
| pro vs vetSoft | 300 | 60.7% (170-106, clear) |
| vetSoft vs rookie | 200 | 62.3% (123-74, clear) |

Shipped as the veteran: rookie < veteran < ace again, about 60-40 at each step.

## Round 11: the "brink" (seed 13)

Weight `brink`: a rival within 2 could shove the pilot, straight away from it, onto a plate about to drop or off
the arena. A first version, counting any flagged neighbour, raised cull deaths (41 against 35), because the safe
inner ring always borders the flagged one. The shove-line version: 40 against 35 in the cull diagnostic (within
noise). Win rates (300 games each):

| Variant | pro's share |
| --- | --- |
| brink10 | 50.5% |
| brink25 | 50.7% |
| brink50 | 50.8% |

Nothing. The one-round lookahead already sees most shoves that matter (it plays the rivals' likely pushes), and
the rest are guesses about which way a rival will push. Left at 0.

## Round 12: walk in early (seed 14, 300 games each)

Most cull deaths start on the outer ring, so: pull harder to the middle, before the cull gets there.

| Variant | Change | pro's share |
| --- | --- | --- |
| centre6 | centre 6 (was 3) | 51.2% |
| centre10 | centre 10 | 49.5% |

No change in wins. The centre variants did go out to the cull a little less (0.16-0.17 a game against pro's
0.20) but dealt a little less damage: walking in spends move cards and turns that would otherwise go on hits.

## Round 13: brawls (seed 15, 4 pilots, 160 games each)

Does closing in hurt with three rivals around?

| Variant | Change | pro's share |
| --- | --- | --- |
| calm | proximity back to 2 (brawler 3, sniper 1) | 46.9% |
| turtle | own Structure 60 (was 40) | 52.8% |

Neither is clear. With round 3 (pro2 54.7% against the old ace in brawls) and round 6 (49.1%), brawls look
insensitive to the pull towards rivals either way, so one set of weights for duels and brawls is fine.

## Round 14: card counting (seeds 16-17)

A rival's discard pile is public (the client shows it), so a card in it can't be in the rival's hand. `counter`
rules those cards out when guessing rival plans (`countCards` in the profile).

| Matchup | Games | pro's share |
| --- | --- | --- |
| pro vs counter, duels (no early stop) | 400 | 49.1% |
| pro vs counter, 4-pilot brawls | 160 | 54.7% |

Nothing. Decks are small and hands are 4 cards, so ruling out the discards barely narrows the rival's options.
Left at 0.

## Round 15: where is the headroom? (seed 18, 300 games, no early stop)

`cheat` is a lab-only ace that sees its rivals' hands (never in the game). It measures what perfect guessing of
rival hands would be worth.

| Matchup | Games | pro's share |
| --- | --- | --- |
| pro vs cheat | 300 | 35.3% (99-187, clear) |

**About 15 points**: by far the biggest effect in the lab. Every weight and search change landed within 3-4
points of the ace; knowing what the rival holds is worth four times that. So the ace's weak spot is its model of
the rival's hand, not its scoring or its search. The ace lets a rival whose hand it can't see play any card left
in its deck, all at once: a rival far more flexible than a real one with 4 cards. Round 16 tries dealing rivals
concrete hands instead.

## Round 16: deal the rivals hands (seed 19)

`deals: n`: for each rival whose hand it can't see, the ace deals n plausible hands at random from what the table
can see (the rival's deck list less its public discard pile, and its hand size), guesses the rival's plans from
each, and spreads its rival samples over them. A test checks the dealt hands don't depend on the real hand.

| Variant | Games | pro's share |
| --- | --- | --- |
| deal4 | 162 | 39.2% (clear) |
| deal8 | 156 | 39.1% (clear) |

Both clear under the strict 99% stopping rule. Four hands are as good as eight.

## Round 17: deal4 confirmed (seeds 20-21)

| Matchup | Games | pro's share |
| --- | --- | --- |
| pro vs deal4, duels (no early stop) | 300 | 43.8% (121-158, clear) |
| pro vs deal4, 4-pilot brawls | 160 | 48.4% |

Over both seed sets **deal4 wins about 58% of the decided duels** (251-179), and in round 16 it won with every
personality (58-68%), went out to the cull less (0.16 against 0.22 a game) and dealt more damage. Brawls are
level, as they were for every change in the lab. Cost: about 20% more time a turn. Shipped as the ace (`deals: 4`);
the ace before this is the variant `ace2`, and the variants from earlier rounds were measured against it.

## Round 18: the ladder with the new ace (seed 22, no early stop)

| Matchup | Games | pro's share |
| --- | --- | --- |
| pro (dealt hands) vs veteran | 300 | 60.0% (172-112, clear) |

Still about 60-40, as before the change. The play link was republished with this ace.

## Round 19: tuning the rival model around dealt hands (seed 23, 300 games each)

| Variant | Change | pro's share |
| --- | --- | --- |
| dealGreedy | 90% of rival samples are their best plans (was 75%) | 51.0% |
| dealTop3 | rivals' top 3 plans (was 5) | 49.5% |
| dealTop8 | rivals' top 8 plans | 51.3% |

All level: the shipped mix is fine.

## Round 20: samples with dealt hands (seed 24, 300 games each)

| Variant | Change | pro's share |
| --- | --- | --- |
| dealWide | 32 rival samples (was 22) | 49.7% |
| dealNarrow | 12 rival samples | 49.3% |

Level both ways. 12 samples would halve the ace's thinking time at no measurable cost on this seed set, but
round 6 saw 12 cost 4 points once, so the ace keeps 22. If the ace is ever too slow on a phone, this is the knob.

## Round 21: old ideas retried with dealt hands (seed 25, 300 games each)

| Variant | Change | pro's share |
| --- | --- | --- |
| dealDeep | 30% of rival samples answer what pro would greedily do | 46.5% |
| dealSafe | scores plans 25% on their worst sample | 52.0% |

dealDeep leans the variant's way (53.5%, not clear); round 23 re-checks it. dealSafe: nothing, as before.

## Round 22: headroom left (seed 26, 300 games, no early stop)

| Matchup | Games | pro's share |
| --- | --- | --- |
| pro (dealt hands) vs cheat (sees rival hands) | 300 | 41.5% (clear) |

Before dealt hands the cheat won 64.7%; now 58.5%. Dealing hands closed about 6 of the 15 points; about 8 are
still there, and they are all in what the ace believes a rival holds. Rounds 30-32 tried the obvious next step
(weigh dealt hands by how well each explains the rival's last round) and found nothing. What's left would need
longer memory of each rival (several rounds of plays and passes) and is a bigger piece of work; search and
scoring changes are spent.

## Round 23: dealDeep re-checked (seed 27, 300 games, no early stop)

| Matchup | Games | pro's share |
| --- | --- | --- |
| pro vs dealDeep | 300 | 51.7% |

The round-21 lean was noise: pooled over both seed sets, 50.9% for dealDeep. Left at 0.

## Round 24: a lighter ace for big brawls? (seeds 28-29)

Thinking time grows with the rivals: in a 6-pilot match the ace takes 355 ms a turn on average (worst 1.2 s), and
the room's bots plan back to back (30 ms apart) on the solo client's main thread: about 1.7 s a round of frozen
screen here, more on a phone. `brawlLite` uses 12 samples and no dealt hands against 3 or more rivals: 171 ms a
turn (worst 0.7 s), 0.7 s a round.

| Matchup | Games | pro's share |
| --- | --- | --- |
| pro vs brawlLite, 4 pilots | 160 | 49.4% |
| pro vs brawlLite, 6 pilots | 120 | 58.3% (not clear) |

Free in 4-pilot brawls, maybe not in 6-pilot ones. Round 25 re-checks, with a middle setting.

## Round 25: brawl search re-checked (seed 30, 6 pilots, 120 games each)

| Variant | Against 3+ rivals | pro's share | Thinking time a turn (mean / worst) |
| --- | --- | --- | --- |
| pro | 22 samples, 4 dealt hands | | 355 / 1165 ms |
| brawlLite | 12 samples, no dealt hands | 52.5% | 171 / 689 ms |
| brawlMid | 16 samples, 2 dealt hands | 51.7% | 190 / 471 ms |

brawlLite pooled over rounds 24-25: pro wins about 56% of decided 6-pilot games (240 games, not clear but a
lean). brawlMid is level and has the shortest worst turn. **Shipped brawlMid's settings for 3+ rivals**
(`brawlSamples: 16, brawlDeals: 2`); duels are unchanged. The ace before this is the variant `ace3`.

## Rounds 26-28: before and after (seeds 31-35, no early stop)

| Shipped ace against | Games | pro's share |
| --- | --- | --- |
| ace1 (before the lab), duels | 300 | 55.2% (155-124) |
| ace1, duels, a run where ace1 wrongly had dealt hands too (round 26) | 300 | 55.7% (159-125) |
| ace1, 4-pilot brawls | 160 | 49.4% |
| ace0 (roughly before the AI pass: ace1 without the cull terms), duels | 300 | 60.7% (173-109, clear) |

- **Against the ace from before the lab: about 56% of 563 decided duels** (both runs; 95% interval about
  52-60%). Against roughly the ace from before the AI pass: 61%, culled 0.14 against 0.26 a duel.
- The gains don't simply add up. Dealt hands beat the same ace without them 58%, and the weights beat ace1 a
  couple of points, but the final ace beats ace1 about 56%. AI matchups aren't transitive, and each number carries
  about 4 points of noise either way.
- Brawls: level again. No change in the whole lab moved brawl results clearly: with three or more rivals, who
  wins depends more on who the others go after than on any one pilot's planning.

## Round 29: edgehunter weights, settled (seed 36, 900 games, no early stop)

`proEdge` (edgehunters on their old weights, everything else as pro): the other personalities play identically
on both sides, so only the edgehunter games count. Edgehunters on the shipped weights: 48% of 120. The earlier
lean (rounds 5-6) was noise.

## Rounds 30-31: inferring rival hands from their last round (seeds 37-38, lab only)

`infer: n`: deal n candidate hands per rival and keep 4, weighted by how well each explains the cards the rival
played last round. For each candidate the ace rebuilds the rival's hand last round (the played cards plus the
right number of cards still held), scores the rival's options from where it stood then, and down-weights hands
that held a much better plan than the one it played. It needs last round's state, which only the lab passes in
for now (`AiOptions.prev`).

| Variant | Change | pro's share |
| --- | --- | --- |
| infer12 (round 30) | 12 candidates | 47.8% |
| infer12 (round 31) | | 50.2% |
| infer24 | 24 candidates | 44.5% (not clear) |
| inferSharp | 12 candidates, weighted more sharply (temperature 12, was 30) | 49.5% |

infer12 pools to 51%: nothing. infer24 leaned its way (55.5%), but its re-check (round 32, seed 39, 300 games, no
early stop) went the other way: pro 53.2%. Pooled, infer24 wins 51% of 568 decided duels: nothing. One round of
evidence doesn't narrow a 4-card hand enough to matter; the rival's plays are explained by many hands. Left in the
lab (`infer`, `inferT`); the game doesn't pass `prev`.

## Round 33: are the AI's Instants worth playing? (seed 40, 300 games, no early stop)

`noInstants`: pro that never plays Instants (Recalibrate, Overclock, Quick Draw, Reboot...).

| Matchup | Games | pro's share |
| --- | --- | --- |
| pro vs noInstants | 300 | 51.2% |

Only two lab builds carry Instants, so the overall number is diluted (every other build plays identically on
both sides: exactly 50%). In those two, the Instant-playing ace won: engine (Recalibrate, Reboot, Quick Draw)
63%, clockwork (Quick Draw) 55%, about 20 games each.

**Round 34** re-ran it on those two builds only (`ONLY=engine,clockwork`, seed 41, 300 games, no early stop):
**pro 58.7% (168-116, clear)**, both builds alike (engine 58%, clockwork 59%). The Instant-playing ace went out to
the cull half as often (0.06 against 0.13 a game) and was shoved off half as often: Quick Draw and Recalibrate
dig out move cards when the rim closes in. The AI pass's Instant play (Recalibrate, Overclock, Quick Draw) works.

## Rounds 35-36: when to play Quick Draw (seeds 42-44, engine and clockwork only, 300 games, no early stop)

The ace held Quick Draw until its hand was down to 3, to save it for a coming PASS. Two other timings:
`drawAlways` plays it as soon as it's held; `drawStranded` also plays it whenever the hand has no move card.

| Matchup | Round | pro's share |
| --- | --- | --- |
| pro vs drawAlways | 35 | **41.7%** (114-164, clear) |
| pro vs drawStranded | 35 | **43.5%** (120-159, clear) |
| pro vs drawAlways | 36 (fresh seed) | **41.0%** (109-163, clear) |
| drawStranded vs drawAlways | 36 | 49.8% (128-129) |

Both beat holding it, by about the same margin, and are level with each other. Playing it at once wins about
59% of decided duels, played Instants rise from 2 to 3.3 a game, and the pilot deals a little more damage (2.4
against 2.2) and goes out to the cull a little less. Cards in hand now are worth more than a bigger refill later.
**Shipped**: the ace (and every difficulty) plays Quick Draw as soon as it's held (`stash: "always"`, the simpler
of the two). The old timing stays as the lab variant `drawLow`.

## Rounds 37-38: when to play Reboot (seeds 45 and 47, engine only, 300 games each, no early stop)

The ace plays Reboot (1 AP: discard the hand, draw as many) when its hand has no strike card. Two other timings:
`rebootNever`, and `rebootStuck` (only with neither a strike nor a move card in hand).

| Matchup | Round | pro's share |
| --- | --- | --- |
| pro vs rebootNever | 37 | 46.2% (134-157) |
| pro vs rebootStuck | 37 (same seed) | 46.8% (136-155) |
| pro vs rebootNever | 38 (fresh seed) | 49.0% (137-143) |

No clear difference: about 0.3 Reboots a game, and pooled the ace wins 47.5% of 571 decided duels against never
rebooting. It leans slightly towards never rebooting (it spends one of the round's two slots), but not clearly.
Left as shipped.

## Round 38: the round as a simultaneous game (seed 46, 300 games each, no early stop)

Orders are secret and simultaneous, so in theory the right play is a mixed strategy, not the best reply to one
guess. `nash: n` (lab only, duels): the ace takes its n best plans (as it scores them now) and, in each dealt
world, the rival's likely answers (its greedy picks, bracing, and its 3 best replies to each of the ace's top 2
plans). It scores every pairing for both sides (the rival with base weights), then runs 300 rounds of regret
matching to find a mix of its n plans that the rival's answers can't exploit, and draws its plan from that mix.
About 10 ms more a turn.

| Variant | Plans mixed | pro's share |
| --- | --- | --- |
| nash4 | 4 | 51.3% (140-132) |
| nash8 | 8 | 49.5% (137-140) |
| nash16 | 16 | 53.2% (149-130) |

Level at 4 and 8, slightly worse at 16 (it mixes in weaker plans). The ace's near-greedy pick against a mixed
rival model already does as well as a principled mix. Against these rivals, how it chooses among its plans is no
longer the limit; how it scores a position is. Left in the lab (`nash`, `nashReply`, `nashIters`).

## Round 39: two rounds deep, and Overclock timing (seeds 48-49, 300 games each, no early stop)

`rollout: n` (lab only): the ace re-scores its n best plans two rounds deep. After each sampled round, every
pilot plays its greedy plan for the next round, and the plan's score blends both rounds (half each, or 0.8 on the
second for `roll6heavy`). About twice the thinking time for `roll6`, three times for `roll12`.

| Variant | Change | pro's share |
| --- | --- | --- |
| roll6 | top 6 plans two rounds deep | 50.7% (140-136) |
| roll12 | top 12 | 52.3% (147-133) |
| roll6heavy | top 6, mostly the second round | 52.3% (147-133) |

Level. With greedy play standing in for the second round, looking further ahead adds nothing the cull terms
(escape, strand, doom) don't already see. Left in the lab (`rollout`, `rolloutSamples`, `rolloutWeight`).

**Overclock**: no prebuilt or example build carries it, so this ran on the three career rival builds that do
(`CAREER=all ONLY=undercard-redledger-0,regional-redledger-1,regional-redledger-2`). The ace plays it about 0.2
times a game (with Structure 3+ and a 2+ AP card in hand).

| Variant | Change | pro's share |
| --- | --- | --- |
| ocNever | never plays Overclock | 52.5% (155-140) |
| ocAlways | plays it whenever Structure is 3+ (0.9 a game) | 48.7% (140-148) |

Level both ways: Overclock's timing doesn't move results. Left as shipped.

## Round 41: how readable is the ace? (seed 53, 300 games each, no early stop)

`modelAce` (lab only): an opponent that knows how the ace thinks. In each dealt world it works out what the
shipped ace would pick in its rival's seat, seeing only what that rival could see, and uses that as its rival
model in 90% (`exploit90`) or 50% (`exploit50`) of its samples. It costs about four extra ace turns a turn.

| Matchup | pro's share |
| --- | --- |
| pro vs exploit90 | **35.2%** (101-190, clear) |
| pro vs exploit50 | **35.8%** (97-182, clear) |

**The biggest effect in the lab**: an opponent that predicts the ace beats it about 65-35, as much as the
hand-seeing cheat did before dealt hands. The ace is readable. It nearly always takes its best plan (top 2 at
temperature 0.15), and its rival's hand is the only thing hiding its choice. A human who learns its habits could
exploit some of this, though nowhere near as precisely. Two follow-ups for the review:

- More randomness in the ace's pick (a wider `pickTop` or higher `temp`) makes it harder to read but costs
  strength against everyone else. The lab measured "always best" and "top 2" as equal against the ace, so a
  measured trade-off is the next test: each looser ace against both `pro` and `exploit50`.
- `exploit50` could also be a stronger ace against other bots (it models them exactly), at about 5 times the
  thinking time. Against humans it would model them as the ace, which they aren't. Not shipped.

## Rounds 40 and 42: on the career's own rival builds (`CAREER=`)

The lab so far played the 15 hand-made builds; career rivals fly builds from the career's generator. `CAREER=`
plays those instead (3 per maker per league, fixed).

Round 40 (seeds 50-52) had a bug: the build rotation stepped by 7 through 84 builds and so only reached 12 of
them (mostly sniper and edgehunter makers). Fixed; round 42 re-runs it on every build. Round 40 on its 12 builds,
for the record: pro vs ace1 (the pre-lab ace) **57.7%** (clear), pro vs ace2 (before dealt hands) 54.5%, pro vs
veteran **62.0%** (clear), veteran vs rookie in Undercard builds **68.8%** (clear), and in round 41 (seed 54)
pro vs `plain` (no personality) 50.8%.

Round 42 (seeds 55-58, 300 duels each) on all 84 builds:

| Duel | Share | Verdict |
| --- | --- | --- |
| pro vs ace1 | **66.7%** | pro better |
| pro vs ace2 | **56.8%** | pro better |
| pro vs veteran | **64.5%** | pro better |
| veteran vs rookie | **69.7%** | veteran better |
| pro vs plain | 49.0% | level |

So the ladder holds on the career's own builds, and more steeply than on the hand-made ones: each step up wins
about two duels in three. The lab's gains since the ace before dealt hands (`ace2`) carry over (56.8%), though
not evenly: by maker the pro's share against `ace2` runs from 69% (Red Ledger) down to 46-50% (Caldervey,
Kestrel, Lumen), and by personality from 68% (brawler) to 48% (sniper). The newer ace's edge is in close fights;
on the ranged makers' builds it is level with the old one. Personality again makes no difference overall
(pro vs `plain` 49.0%), though on Meridian builds `plain` took 64% (a small sample: about 12 builds' worth of
duels). Worth a look if the sniper ace ever feels soft.

## Round 43: aiming only where a rival can be, and a rookie you can dodge (seed 60, 300 career duels each, no early stop)

Playtesters saw the AI attack plates nobody could have reached that round. Cause: every plate-aimed card aimed at
any plate a step or two from a rival, in either action, whatever cards the rival held, and melee cards could face
any way. So a first-action shot two plates off at a rival with only STEP in its deck, or a swipe at empty air,
cost the AI nothing in its scoring and came up whenever plans tied (often, for the rookie's loose top-12 pick).

Now (`aim: "reach"`, every difficulty) the AI works out, from what the table can see, the plates each rival can
be on when each attack lands: the move cards it may hold (its deck less its public discard pile, no more cards
than its hand), one move per action, normal moves before attacks and SLOW moves and LURCH after, a charge holding
its slots, a frame's extra action, and plates its own shove or pull leaves a rival on. Plate-aimed cards aim only
at those plates, and an attack whose footprint can't touch one is left out. `tools/ailab/aimcheck.ts` counts
attacks that miss everything the rival could reach with its real hand:

| | Before | Now |
| --- | --- | --- |
| Rookie: impossible even from what the table sees | 7 of 87 attacks | 0 |
| Veteran: impossible even from what the table sees | 10 of 146 | 0 |
| Veteran: a guess at a move card the rival didn't hold | 11 of 146 | 12 of 135 |

The rookie also mostly stops reading your move (`hold: 0.8`): on 4 turns in 5 it aims at the plate you stand on
and expects you to fight from there, so stepping away beats it. 95% of its attacks now cover your current plate
(82% before). Its top-12 pick is now top 8.

| Duel (career builds) | Share | Verdict |
| --- | --- | --- |
| pro vs aceWide (the old aiming) | 48.5% | level |
| veteran vs vetWide | 45.8% | level |
| rookie vs rookieOld | 55.2% | level |
| veteran vs rookie | 66.0% | veteran better (65.5% against the old rookie) |

So it's a fairness fix, not a strength change: the ladder keeps its steps, the AI stops spending cards on
attacks that can't land, and the rookie can be outplayed by moving.

## Round 44: minding the hand, under the rules rooms play by (seeds 70-76, 100-160 duels each)

Playtesters beat the veteran by recalibrating while it sat on one card. The rounds above were all played with an
empty hand drawing back up to full and no LURCH, so the AI had learned to spend everything. Rooms play the other way
now (`RULES=old` brings the old rules back to the lab). `tools/ailab/habits.ts` measures what it does with its hand:

| Veteran duels, stock decks | Before | After |
| --- | --- | --- |
| Turns begun with 0 or 1 cards | 24% | 13% |
| Turns begun without an attack | 17% | 5% (with the new stock deck) |

What changed: a third to sixth card is worth 10 (was 4), and each card short of three at the end of the round costs 20
(`short`, only when an empty hand stays empty). Weighing hands harder still (`hand` 26) made it passive. The rookie
keeps the old weights (`LEVEL`): running dry is a mistake you can catch it in. The veteran went back to 10 samples,
picking among its top 4 at temperature 0.6.

| Duel (room rules) | Share |
| --- | --- |
| veteran with the new weights vs without, same search | 50-55% |
| ace with the new weights vs without | 48% |
| the shipped veteran vs rookie | 63% |
| ace vs the shipped veteran | 59% |

So the ladder keeps its 60-40 steps, and an AI that plays about as well stops handing you free turns.

## What shipped

From the lab, in `src/ai/ai.ts`:

- Base weights: rival damage 16 -> 26, kill 90 -> 130, proximity 2 -> 6. Personalities: brawler 28 / 7, sniper
  proximity 5 (was -2: it no longer backs away), cautious and edgehunter as before less the kill bonus (now base).
  This applies to every difficulty.
- The AI pass's cull terms (escape, strand, doom, cycle): the clearest gain before dealt hands. Cull deaths fell by
  about 40% (0.22 -> 0.13 a game against the same opponent), and `old` (the ace without them) lost every time it
  was tested.
- Hands (round 44): cards past the second are worth 10 each, and ending a round under three costs 20 a card when an
  empty hand doesn't refill. Veteran and ace only.
- Veteran search (round 44): 10 rival samples, pick among its top 4 at temperature 0.6 (6 samples, top 6 at 1 from
  round 10). The ace beats it about 60-40 and it beats the rookie about 60-40.
- Ace rival model (round 17): 4 dealt hands per rival (`deals: 4`) instead of a rival that may play any card
  left in its deck. About 58% of decided duels against the ace without it: the largest single gain in the lab.
- Ace against 3+ rivals (round 25): 16 samples and 2 dealt hands, halving its thinking time in big brawls.
- Quick Draw (round 36): played as soon as it's held, not saved for a low hand. 59% of decided duels on the
  builds that carry it.
- Ace search: 22 rival samples (unchanged), pick between its top 2 plans at temperature 0.15 (was top 3 at 0.25;
  plays like always taking the best plan, a little harder to read).
- Lab variants for comparison: `ace1` is the ace before the lab (`pro` in rounds 1-5, and what the older
  variants such as `aggro` and `closer` were defined against); `ace2` is the ace before dealt hands (`pro` in
  rounds 6-16).

## Questions for you

1. **Cull deaths and move cards.** Ten of the fifteen lab builds carry only the three stock Steps (3 move cards
   in 9-14), which is the most a deck can hold without a move module (basic cards are capped at 3 copies,
   `MAX_COPIES`). Those builds go out to the cull more often (13% of games against 7.5%). But a fourth Step in
   every deck (a lab-only experiment, `EXTRA=step npx tsx tools/ailab/culls.ts`) didn't lower cull deaths:
   42 against 35 in the same duels, with twice the shoves. Nor did starting the cull a round later
   (`CULL_DELAY=1`, a lab-only hook): 37 culled against 35, and the duels ran just as long (6.56 rounds), with
   fewer ring-outs (37 against 49) and more wrecks (100 against 86). So about one pilot in nine goes out to the
   cull whatever the deck or the timing: it's how a close duel ends on a shrinking arena, not an AI stuck on the
   rim (the AI pass already cut that by about 40%). My read: no change needed. If it still looks bad in play,
   tell me what you saw and I'll trace that case.
2. **Is a 60-40 step between difficulties right?** The veteran meets players in the first two leagues. If early
   leagues felt too easy before the AI pass, it can stay closer to the ace (`samples` and `pickTop` in
   `PROFILE.veteran`).
3. ~~Edgehunter builds~~ (answered in round 29): with the final ace, edgehunters on the new weights against their
   old ones: 48% of 120 duels. No difference; no separate weights needed.
4. **Compute.** Measured on one core of the lab machine: in duels the ace takes 76 ms a turn on average (worst
   201 ms), the veteran 29 ms, the rookie 9 ms. In a 6-pilot match the ace now takes 190 ms a turn (worst 471
   ms; it was 355 / 1165 ms before round 25), and the room's bots plan back to back on the solo client's main
   thread, so the screen can stall for about 0.8 s at the start of a planning phase here (worst about 2 s),
   longer on a phone. A web worker for the AI would remove the stall entirely; worth doing before the Discord
   launch if phones feel it.
