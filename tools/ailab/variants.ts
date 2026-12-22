// AI variants for the lab: each is an AI setting (difficulty, weight and search overrides) that plays on top of
// the build's own personality. Add a variant here, then pit it against "pro" with `npm run ailab -- match pro <id>`.

import type { Difficulty, InstantPolicy, Personality, Profile, Weights } from "../../src/ai/ai";

export interface Variant {
  /** One line on what it tries. */
  note: string;
  difficulty: Difficulty;
  weights?: Partial<Weights>;
  profile?: Partial<Profile>;
  /** Ignore the build's personality and play with the base weights. */
  plain?: boolean;
  /** Never plays Instants (Recalibrate, Overclock, Quick Draw...). */
  noInstants?: boolean;
  /** When to play Instants (lab). */
  instants?: InstantPolicy;
  /** Weights for one personality only, on top of `weights`. */
  persona?: Partial<Record<Personality, Partial<Weights>>>;
}

/** The new cull, hand and charge terms all switched off: how the AI weighed a round before the AI pass. */
const OLD_TERMS: Partial<Weights> = { doom: 0, escape: 0, strand: 0, keepMove: 0, keepStrike: 0, chargeAim: 0, cycle: 0 };

/** Round 3's lead: more weight on rival damage and kills, and on closing distance. */
const HUNT: Partial<Weights> = { theirHp: 26, kill: 130, proximity: 6 };

/** The ace as shipped before the lab (weights and search), to measure the lab's changes against. */
const ACE1: Pick<Variant, "weights" | "persona" | "profile"> = {
  weights: { theirHp: 16, kill: 90, proximity: 2 },
  persona: {
    brawler: { theirHp: 20, proximity: 5 },
    sniper: { proximity: -2, theirHp: 18 },
    cautious: { myHp: 55, center: 5 },
    edgehunter: { kill: 130, edge: 10 },
  },
  profile: { samples: 22, pickTop: 3, temp: 0.25, deals: 0, brawlSamples: 22, brawlDeals: 0 },
};

/** How much cards in hand were worth before round 44, tuned when an empty hand drew back up to full by itself. */
const SPEND: Partial<Weights> = { handExtra: 4, short: 0 };

export const VARIANTS: Record<string, Variant> = {
  pro: { note: "The shipped ace AI (since round 17: dealt rival hands). Variants before round 17 were measured against ace2.", difficulty: "ace" },
  ace1: { note: "The ace before the lab's changes (round 1-5's 'pro').", difficulty: "ace", ...ACE1 },
  ace0: { note: "Roughly the ace before the AI pass: ace1 without the cull terms (the Overclock and draw-order fixes can't be undone).", difficulty: "ace", weights: { ...ACE1.weights, ...OLD_TERMS }, persona: ACE1.persona, profile: ACE1.profile },
  old: { note: "Ace without the AI pass's new terms (cull escape, kept move and strike cards, aimed charges).", difficulty: "ace", weights: OLD_TERMS },
  veteran: { note: "The shipped veteran AI, for scale (since round 10: vetSoft's settings).", difficulty: "veteran" },
  veteran1: { note: "The veteran before round 10 (10 samples, top 5 at temperature 0.5).", difficulty: "veteran", profile: { samples: 10, pickTop: 5, temp: 0.5 } },
  rookie: { note: "The shipped rookie AI, for scale.", difficulty: "rookie" },
  // aiming: plates rivals can reach (shipped since the counterplay pass) against the old step-or-two focus
  aceWide: { note: "The ace aiming the old way: any plate a step or two from a rival, in any slot.", difficulty: "ace", profile: { aim: "wide" } },
  vetWide: { note: "The veteran aiming the old way.", difficulty: "veteran", profile: { aim: "wide" } },
  rookieOld: { note: "The rookie before the counterplay pass: aims the old way, always guesses a move, top 12.", difficulty: "rookie", profile: { aim: "wide", hold: 0, pickTop: 12 } },
  ace2: { note: "The ace before round 17 (rival plans from anything left in its deck, no dealt hands).", difficulty: "ace", profile: { deals: 0, brawlSamples: 22, brawlDeals: 0 } },
  ace3: { note: "The ace before round 26 (full search in brawls too).", difficulty: "ace", profile: { brawlSamples: 22, brawlDeals: 4 } },
  plain: { note: "Ace with base weights, no personality.", difficulty: "ace", plain: true },
  // hands, under the rule that an empty one doesn't refill (round 44)
  aceSpend: { note: "The ace before round 44: spends its hand down to a card or two.", difficulty: "ace", weights: SPEND },
  vetSpend: { note: "The veteran before round 44.", difficulty: "veteran", weights: SPEND, profile: { samples: 6, pickTop: 6, temp: 1 } },
  vet6: { note: "The veteran before round 44 with the new hand weights: 6 samples, top 6, temperature 1.", difficulty: "veteran", profile: { samples: 6, pickTop: 6, temp: 1 } },
  // search
  wide: { note: "Ace scoring a longer shortlist against more rival samples.", difficulty: "ace", profile: { samples: 32, shortlist: 200 } },
  narrow: { note: "Ace with half the rival samples.", difficulty: "ace", profile: { samples: 11 } },
  paranoid: { note: "Rival models are all greedy (no random plans).", difficulty: "ace", profile: { greedyShare: 1, stillShare: 0 } },
  loose: { note: "Picks among its top 6 plans more freely.", difficulty: "ace", profile: { pickTop: 6, temp: 0.6 } },
  sharp: { note: "Always takes its best plan.", difficulty: "ace", profile: { pickTop: 1 } },
  // weights
  aggro: { note: "Values rival damage and kills more.", difficulty: "ace", weights: { theirHp: 26, kill: 130 } },
  turtle: { note: "Values its own Structure more.", difficulty: "ace", weights: { myHp: 60 } },
  centre: { note: "Pulls hard to the middle.", difficulty: "ace", weights: { center: 8 } },
  hoarder: { note: "Values cards in hand more.", difficulty: "ace", weights: { hand: 20, handExtra: 8 } },
  spender: { note: "Values cards in hand less.", difficulty: "ace", weights: { hand: 6, handExtra: 1 } },
  pusher: { note: "Values rivals on the rim and ring-outs more.", difficulty: "ace", weights: { edge: 12, kill: 120 } },
  closer: { note: "Closes distance.", difficulty: "ace", weights: { proximity: 6 } },
  humble: { note: "Half the rival samples are random plans (pro: a quarter).", difficulty: "ace", profile: { greedyShare: 0.5 } },
  chaos: { note: "Three quarters of rival samples are random plans.", difficulty: "ace", profile: { greedyShare: 0.25 } },
  // round 3: the round-1 leads together
  hunter: { note: "Aggro and closer together: values rival damage, kills and closing distance.", difficulty: "ace", weights: { theirHp: 26, kill: 130, proximity: 6 } },
  hunterSharp: { note: "Hunter that always takes its best plan.", difficulty: "ace", weights: { theirHp: 26, kill: 130, proximity: 6 }, profile: { pickTop: 1 } },
  stalker: { note: "Closer still: proximity 10.", difficulty: "ace", weights: { proximity: 10 } },
  // round 4: tuning around hunterSharp ("pro2")
  pro2: { note: "Round 3's winner (hunterSharp) as the new baseline.", difficulty: "ace", weights: HUNT, profile: { pickTop: 1 } },
  p2close8: { note: "pro2 with proximity 8.", difficulty: "ace", weights: { ...HUNT, proximity: 8 }, profile: { pickTop: 1 } },
  p2kill: { note: "pro2 with rival damage 32 and kill 160.", difficulty: "ace", weights: { ...HUNT, theirHp: 32, kill: 160 }, profile: { pickTop: 1 } },
  p2flee: { note: "pro2 with escape 20 and strand 40.", difficulty: "ace", weights: { ...HUNT, escape: 20, strand: 40 }, profile: { pickTop: 1 } },
  p2old: { note: "pro2 without the AI pass's cull terms.", difficulty: "ace", weights: { ...HUNT, ...OLD_TERMS }, profile: { pickTop: 1 } },
  p2half: { note: "pro2 on half the rival samples.", difficulty: "ace", weights: HUNT, profile: { pickTop: 1, samples: 11 } },
  p2tough: { note: "pro2 valuing its own Structure more (50).", difficulty: "ace", weights: { ...HUNT, myHp: 50 }, profile: { pickTop: 1 } },
  p2pick2: { note: "pro2 picking between its top 2 at a low temperature (a little less readable).", difficulty: "ace", weights: HUNT, profile: { pickTop: 2, temp: 0.15 } },
  // round 5: the lead helps sniper builds and not edgehunters: change one personality at a time
  sniperFix: { note: "Pro with sniper builds closing in (proximity +4, rival damage 22).", difficulty: "ace", persona: { sniper: { proximity: 4, theirHp: 22 } } },
  sniperHunt: { note: "Pro with sniper builds playing hunter's weights.", difficulty: "ace", persona: { sniper: HUNT } },
  huntNotEdge: { note: "Hunter's weights for every personality but edgehunter, always its best plan.", difficulty: "ace", weights: HUNT, persona: { edgehunter: { theirHp: 16, kill: 130, proximity: 2 } }, profile: { pickTop: 1 } },
  // round 6: which part of the shipped change costs on seed 6?
  pro2full: { note: "pro2 exactly as tested in rounds 2-5 (22 samples, always its best plan).", difficulty: "ace", weights: HUNT, profile: { samples: 22, pickTop: 1 } },
  pro22: { note: "The shipped ace on 22 samples.", difficulty: "ace", profile: { samples: 22 } },
  proEdge: { note: "The shipped ace with edgehunters on their old weights (rival damage 16, proximity 2).", difficulty: "ace", persona: { edgehunter: { theirHp: 16, proximity: 2 } } },
  // round 7: the ace and the veteran play alike since the weight change: ways to soften the veteran
  vetSoft: { note: "Veteran on 6 rival samples, picking among its top 6 at temperature 1.", difficulty: "veteran", profile: { samples: 6, pickTop: 6, temp: 1 } },
  vetLoose: { note: "Veteran picking among its top 6 at temperature 1 (samples as shipped).", difficulty: "veteran", profile: { pickTop: 6, temp: 1 } },
  vetSix: { note: "Veteran on 6 rival samples (pick as shipped).", difficulty: "veteran", profile: { samples: 6 } },
  vetBlunt: { note: "Veteran that models rivals as half random plans and scores a short list.", difficulty: "veteran", profile: { greedyShare: 0.3, shortlist: 40 } },
  // round 8: new term: rivals a strike card in hand can reach next round
  reach8: { note: "Pro valuing each rival in reach of a strike card in hand (8).", difficulty: "ace", weights: { reach: 8 } },
  reach20: { note: "Pro valuing each rival in reach of a strike card in hand (20).", difficulty: "ace", weights: { reach: 20 } },
  reachNoProx: { note: "Pro trading closing distance for reach: proximity 2, reach 20.", difficulty: "ace", weights: { reach: 20, proximity: 2 } },
  // round 9: the cull diagnostic found most cull deaths come with no move card in hand; the AI judged each turn
  // against one guessed order of its own draw pile, so it could count on drawing a move card it then didn't get
  drawMix: { note: "Pro guessing its own draw order afresh for every rival sample.", difficulty: "ace", profile: { mixDraws: 1 } },
  drawMixStrand: { note: "drawMix, and twice the weight on being stranded (strand 40).", difficulty: "ace", profile: { mixDraws: 1 }, weights: { strand: 40 } },
  strand60: { note: "Pro with strand 60 (one draw guess).", difficulty: "ace", weights: { strand: 60 } },
  // round 11: half the cull deaths in a trace were shoves onto a flagged plate; the AI only counted missing plates
  // as the edge
  // (first version, any flagged neighbour: brink25 had 41 culled against 35, as the safe inner ring always borders
  // the flagged one; now only a rival's shove line counts)
  brink10: { note: "Pro wary of a rival within 2 that could shove it onto a plate about to drop or off (10).", difficulty: "ace", weights: { brink: 10 } },
  brink25: { note: "Pro wary of a rival within 2 that could shove it onto a plate about to drop or off (25).", difficulty: "ace", weights: { brink: 25 } },
  brink50: { note: "Pro wary of a rival within 2 that could shove it onto a plate about to drop or off (50).", difficulty: "ace", weights: { brink: 50 } },
  // round 12: most cull deaths start on the outer ring with no move card; walk in while there are move cards
  centre6: { note: "Pro pulling harder to the middle (centre 6, was 3).", difficulty: "ace", weights: { center: 6 } },
  centre10: { note: "Pro pulling much harder to the middle (centre 10).", difficulty: "ace", weights: { center: 10 } },
  // round 13: brawls, where closing in on one rival can expose you to the others
  calm: { note: "Pro without the lab's pull towards rivals (proximity 2).", difficulty: "ace", weights: { proximity: 2 }, persona: { brawler: { proximity: 3 }, sniper: { proximity: 1 } } },
  // round 14: card counting: a rival's discard pile is public, so cards in it can't be in its hand
  counter: { note: "Pro ruling out cards in a rival's discard pile when guessing its plans.", difficulty: "ace", profile: { countCards: 1 } },
  // round 15: where is the headroom? An ace that sees rival hands (lab only) bounds what better guessing can buy
  cheat: { note: "LAB ONLY: pro that sees its rivals' hands. An upper bound for rival modelling, never shipped.", difficulty: "ace", profile: { cheat: 1, deals: 0 } },
  // round 16: the cheat says rival guessing is worth about 15 points. The ace lets an unknown rival play anything
  // left in its deck at once; deal it a few concrete hands instead, from what a player can see
  deal4: { note: "Pro guessing rival plans from 4 dealt hands per rival (from its deck less its discards).", difficulty: "ace", profile: { deals: 4 } },
  deal8: { note: "Pro guessing rival plans from 8 dealt hands per rival.", difficulty: "ace", profile: { deals: 8 } },
  // round 19: with realistic rival hands, trust the rivals' best plans more or less
  dealGreedy: { note: "Pro with 90% of rival samples greedy (was 75%).", difficulty: "ace", profile: { greedyShare: 0.9 } },
  dealTop3: { note: "Pro taking rivals' top 3 greedy plans (was 5).", difficulty: "ace", profile: { greedyTop: 3 } },
  dealTop8: { note: "Pro taking rivals' top 8 greedy plans.", difficulty: "ace", profile: { greedyTop: 8 } },
  dealWide: { note: "Pro with 32 rival samples (8 per dealt hand; was 22).", difficulty: "ace", profile: { samples: 32 } },
  dealNarrow: { note: "Pro with 12 rival samples (3 per dealt hand).", difficulty: "ace", profile: { samples: 12 } },
  // round 21: ideas that failed before dealt hands, retried now that rival guesses are realistic
  dealDeep: { note: "Pro where 30% of rival samples answer what it would greedily do (level 2).", difficulty: "ace", profile: { level2: 0.3 } },
  dealSafe: { note: "Pro scoring plans 25% on their worst sample.", difficulty: "ace", profile: { risk: 0.25 } },
  // round 24: brawls cost 4-5 times a duel's thinking a turn and react to nothing: a lighter ace there?
  brawlLite: { note: "Pro with 12 samples and no dealt hands against 3+ rivals (duels unchanged).", difficulty: "ace", profile: { brawlSamples: 12, brawlDeals: 0 } },
  brawlMid: { note: "Pro with 16 samples and 2 dealt hands against 3+ rivals (duels unchanged).", difficulty: "ace", profile: { brawlSamples: 16, brawlDeals: 2 } },
  // round 30: weigh dealt hands by how well each explains what the rival played last round (the lab passes last
  // round's state; the game doesn't yet)
  infer12: { note: "Pro keeping 4 of 12 dealt hands per rival, weighted by how well each explains its last round.", difficulty: "ace", profile: { infer: 12 } },
  infer24: { note: "infer12 with 24 candidate hands per rival.", difficulty: "ace", profile: { infer: 24 } },
  inferSharp: { note: "infer12 weighing hands more sharply (temperature 12, was 30).", difficulty: "ace", profile: { infer: 12, inferT: 12 } },
  // round 33: are the AI's Instants worth playing?
  noInstants: { note: "Pro that never plays Instants.", difficulty: "ace", noInstants: true },
  // round 35: Quick Draw timing (test with ONLY=engine,clockwork)
  // the round as a simultaneous game (lab): mix the top plans by regret matching against the rival's best replies
  nash4: { note: "Pro mixing its top 4 plans by regret matching against the rival's likely replies (duels).", difficulty: "ace", profile: { nash: 4 } },
  nash8: { note: "Pro mixing its top 8 plans by regret matching against the rival's likely replies (duels).", difficulty: "ace", profile: { nash: 8 } },
  nash16: { note: "Pro mixing its top 16 plans by regret matching against the rival's likely replies (duels).", difficulty: "ace", profile: { nash: 16 } },
  // two rounds deep (lab): re-score the best plans with a greedy round after each sample
  roll6: { note: "Pro re-scoring its top 6 plans two rounds deep (greedy second round).", difficulty: "ace", profile: { rollout: 6 } },
  roll12: { note: "Pro re-scoring its top 12 plans two rounds deep (greedy second round).", difficulty: "ace", profile: { rollout: 12 } },
  roll6heavy: { note: "roll6, scored mostly on the second round (weight 0.8).", difficulty: "ace", profile: { rollout: 6, rolloutWeight: 0.8 } },
  // an opponent that knows how the ace thinks (lab): how readable is the ace?
  exploit50: { note: "Pro whose rival model is, half the time, the ace's own pick in the rival's seat.", difficulty: "ace", profile: { modelAce: 0.5 } },
  exploit90: { note: "Pro whose rival model is, 90% of the time, the ace's own pick in the rival's seat.", difficulty: "ace", profile: { modelAce: 0.9 } },
  drawLow: { note: "Pro playing Quick Draw once the hand is down to 3 (the ace before round 36).", difficulty: "ace", instants: { stash: "low" } },
  drawAlways: { note: "Pro playing Quick Draw as soon as it's held (shipped in round 36).", difficulty: "ace", instants: { stash: "always" } },
  rebootNever: { note: "Pro that never plays Reboot.", difficulty: "ace", instants: { reboot: "never" } },
  rebootStuck: { note: "Pro playing Reboot only with neither a strike nor a move card in hand.", difficulty: "ace", instants: { reboot: "stuck" } },
  ocNever: { note: "Pro that never plays Overclock.", difficulty: "ace", instants: { overclock: "never" } },
  ocAlways: { note: "Pro playing Overclock whenever Structure is 3+.", difficulty: "ace", instants: { overclock: "always" } },
  drawStranded: { note: "Pro playing Quick Draw when the hand is low or has no move card.", difficulty: "ace", instants: { stash: "stranded" } },
  // risk: weigh each plan's worst sample as well as its average
  safe: { note: "Scores plans 25% on their worst sample.", difficulty: "ace", profile: { risk: 0.25 } },
  safer: { note: "Scores plans 50% on their worst sample.", difficulty: "ace", profile: { risk: 0.5 } },
  // deeper rival models
  deep: { note: "A third of rival samples are their best answers to this AI's greedy plan.", difficulty: "ace", profile: { level2: 0.33 } },
  deeper: { note: "Two thirds of rival samples are best answers to this AI's greedy plan.", difficulty: "ace", profile: { level2: 0.66 } },
  // the AI pass's terms, one at a time on top of "old"
  escOnly: { note: "Old plus the escape term only.", difficulty: "ace", weights: { ...OLD_TERMS, escape: 10 } },
  strandOnly: { note: "Old plus escape and strand.", difficulty: "ace", weights: { ...OLD_TERMS, escape: 10, strand: 20 } },
  doomOnly: { note: "Old plus doom only.", difficulty: "ace", weights: { ...OLD_TERMS, doom: 160 } },
  cycleOnly: { note: "Old plus escape, strand and cycle.", difficulty: "ace", weights: { ...OLD_TERMS, escape: 10, strand: 20, cycle: 6 } },
  aimOnly: { note: "Old plus aimed charges only.", difficulty: "ace", weights: { ...OLD_TERMS, chargeAim: 14 } },
  keeper: { note: "Pro plus kept move and strike cards.", difficulty: "ace", weights: { keepMove: 8, keepStrike: 6 } },
};
