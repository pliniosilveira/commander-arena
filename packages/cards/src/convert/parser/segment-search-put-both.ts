/**
 * The two sentences of a search whose card enters with the card exiled before it, kept together by the segmenter (`segment.ts`) so that one rule reads them (`effect.search-put-both`):
 * "..., then search your library for a basic land card. Put both cards onto the battlefield under your control, then shuffle." (CR 701.23, 603.6a).
 */
export const SEARCH_PUT_BOTH_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|, then )search your library for a [a-z ]+ card\.$/i,
    /^put both cards onto the battlefield under your control, then shuffle\.$/i,
  ],
];
