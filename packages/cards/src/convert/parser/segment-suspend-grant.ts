/**
 * The sentences of the cards that exile a card with time counters and give it suspend (Doom Prevails deck), kept together by the segmenter (`segment.ts`) so that one rule reads them: "that
 * card" and "it" of the later sentences are the card the first exiled (CR 608.2c, 400.7).
 *
 * - Kang Prime (CR 701.13, 122.1, 702.62a): "..., exile cards from the top of your library until you exile a nonland card. Put two time counters on that card. If it doesn't have suspend, it
 *   gains suspend." (`effect.exile-top-until-time-counters-suspend`)
 * - Doom's Time Platform (CR 122.1, 702.62a): "..., exile target nonland card from your graveyard with two time counters on it. If it doesn't have suspend, it gains suspend."
 *   (`effect.exile-with-time-counters-suspend`)
 */

const IF_NO_SUSPEND_GAINS = /^if it doesn['’]t have suspend, it gains suspend\.$/i;

/** Three sentences that are one instruction. */
export const SUSPEND_GRANT_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /(?:^|, )exile cards from the top of your library until you exile an? [^.,]+ card\.$/i,
    /^put (?:a|an|one|two|three|four|five|\d+) time counters? on that card\.$/i,
    IF_NO_SUSPEND_GAINS,
  ],
  // Sinister Concierge (CR 122.1, 702.62a, 608.2c): "..., you may exile it and put three time counters on it. If you do, exile up to one target creature and put three time counters on it.
  // Each card exiled this way that doesn't have suspend gains suspend." (`effect.may-exile-it-and-target-time-counters-suspend`)
  [
    /(?:^|, )(?:you may )?exile it and put (?:a|an|one|two|three|four|five|\d+) time counters? on it\.$/i,
    /^if you do, exile up to one target [^.,]+ and put (?:a|an|one|two|three|four|five|\d+) time counters? on it\.$/i,
    /^each card exiled this way that doesn['’]t have suspend gains suspend\.$/i,
  ],
];

/** Two sentences that are one instruction. */
export const SUSPEND_GRANT_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|, )exile target [^.,]+ card from your graveyard with (?:a|an|one|two|three|four|five|\d+) time counters? on it\.$/i,
    IF_NO_SUSPEND_GAINS,
  ],
  // Jhoira of the Ghitu (CR 122.1, 702.62a, 400.7): "...: Put four time counters on the exiled card. If it doesn't have suspend, it gains suspend." (`effect.put-time-counters-exiled-card-suspend`)
  [
    /(?:^|: )put (?:a|an|one|two|three|four|five|\d+) time counters? on the exiled card\.$/i,
    IF_NO_SUSPEND_GAINS,
  ],
];
