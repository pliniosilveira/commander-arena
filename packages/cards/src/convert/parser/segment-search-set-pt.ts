/**
 * Trench Gorger: "... search your library for any number of land cards, exile them, then shuffle. If you do, ~ has base power and base toughness each equal to the number of cards
 * exiled this way." is one instruction (read by `effect.search-exile-set-pt`), kept together by `segment.ts`.
 */
export const SEARCH_SET_PT_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|, )you may search your library for any number of [a-z]+ cards, exile them, then shuffle\.$/i,
    /^if you do, ~ has base power and base toughness each equal to the number of cards exiled this way\.$/i,
  ],
];
