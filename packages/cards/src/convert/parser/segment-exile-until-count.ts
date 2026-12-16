/**
 * The sentences of "Exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield."
 * (Auspicious Starrix, CR 701.13, 107.3c, 608.2c), kept together by the segmenter (`segment.ts`) so that `effect.exile-top-until-x-put-onto-battlefield` reads them as one instruction: "those
 * permanent cards" are the cards the first sentence counted.
 */

/** Two sentences that are one instruction. */
export const EXILE_UNTIL_COUNT_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|, )exile cards from the top of your library until you exile x [^.,]+ cards, where x is [^.]+\.$/i,
    /^put those [^.,]+ cards onto the battlefield\.$/i,
  ],
];
