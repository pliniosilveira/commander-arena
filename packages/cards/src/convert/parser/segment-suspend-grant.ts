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
];

/** Two sentences that are one instruction. */
export const SUSPEND_GRANT_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|, )exile target [^.,]+ card from your graveyard with (?:a|an|one|two|three|four|five|\d+) time counters? on it\.$/i,
    IF_NO_SUSPEND_GAINS,
  ],
];
