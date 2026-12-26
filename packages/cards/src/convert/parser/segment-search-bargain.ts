/**
 * The two sentences after a search that exiled its card face down, kept together by the segmenter (`segment.ts`) so that one rule reads them (`effect.cast-exiled-if-bargained`):
 * "If ~ was bargained, you may cast the exiled card ... Put the exiled card into your hand if it wasn't cast this way." (CR 608.2g, 406.3).
 */
export const BARGAIN_CAST_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^if ~ was bargained, you may cast the exiled card without paying its mana cost[^.]*\.$/i,
    /^put the exiled card into your hand if it wasn['’]t cast this way\.$/i,
  ],
];
