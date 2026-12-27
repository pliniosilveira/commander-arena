/**
 * The sentences of a search of another player's library, kept together by the segmenter (`segment.ts`) so that one rule reads them (`effect.search-target-player-library-put-battlefield`,
 * `effect.search-target-player-library-exile-face-down`):
 * "Search target opponent's library for a creature card and put that card onto the battlefield under your control. Then that player shuffles." (Inevitable Betrayal; CR 701.23a, 701.24):
 * "that player" of the second sentence is the player whose library the first searched.
 */
export const SEARCH_OPPONENT_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|, )search target (?:opponent|player)['’]s library for an? [a-z]+ card and put (?:that card|it) onto the battlefield under your control\.$/i,
    /^then that player shuffles\.$/i,
  ],
  [
    /(?:^|, )search target (?:opponent|player)['’]s library for a card and exile it face down\.$/i,
    /^then that player shuffles\.$/i,
  ],
];
