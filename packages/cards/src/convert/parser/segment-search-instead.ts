/**
 * The three sentences of a search with a wider search "instead" that are one instruction, kept together by `segment.ts` so that one rule reads them
 * (`effect.search-instead-if-evidence-collected`, Analyze the Pollen): "Search your library for a basic land card. If evidence was collected, instead search your library for a creature
 * or land card. Reveal that card, put it into your hand, then shuffle." The reveal, the put and the shuffle belong to whichever search is made.
 */
export const SEARCH_INSTEAD_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /^search your library for an? [^.,]+\.$/i,
    /^if evidence was collected, instead search your library for an? [^.,]+\.$/i,
    /^reveal that card, put it into your hand, then shuffle\.$/i,
  ],
  // The Five Doctors: the search of several zones, its shuffle and the kicked "instead" (`effect.search-if-kicked-battlefield`).
  [
    /^search your library and\/or graveyard for up to .+, reveal them, and put them into your hand\.$/i,
    /^if you search your library this way, shuffle\.$/i,
    /^if ~ was kicked, put those cards onto the battlefield instead of putting them into your hand\.$/i,
  ],
];
