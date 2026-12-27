/**
 * The two sentences of Scheming Symmetry that are one instruction, kept together by `segment.ts` so that `effect.search-to-top` reads them: "Choose two target players. Each
 * of them searches their library for a card, then shuffles and puts that card on top."
 */
export const SEARCH_TOP_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^choose two target players\.$/i,
    /^each of them searches their library for a card, then shuffles and puts that card on top\.$/i,
  ],
];
