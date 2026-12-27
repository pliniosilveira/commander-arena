/**
 * The two sentences of Scheming Symmetry that are one instruction, kept together by `segment.ts` so that `effect.search-to-top` reads them: "Choose two target players. Each
 * of them searches their library for a card, then shuffles and puts that card on top."
 */
export const SEARCH_TOP_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  // Winds of Abandon: the search of each exiled creature's controller and where the lands go (`effect.each-exiled-creature-controller-searches`).
  [
    /^for each creature exiled this way, its controller searches their library for a basic land card\.$/i,
    /^those players put those cards onto the battlefield tapped, then shuffle\.$/i,
  ],
  [
    /^choose two target players\.$/i,
    /^each of them searches their library for a card, then shuffles and puts that card on top\.$/i,
  ],
];
