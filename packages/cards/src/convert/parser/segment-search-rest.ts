/**
 * The two sentences of Nissa's Pilgrimage's search that are one instruction, kept together by `segment.ts`: "Search your library for up to two basic Forest cards, reveal those cards, and put one
 * onto the battlefield tapped and the rest into your hand. Then shuffle." (read by `effect.search`). The shuffle is part of the search, so a later "... instead" sentence replaces both.
 */
export const SEARCH_SPLIT_REST_JOIN: readonly [RegExp, RegExp] = [
  /^search your library for up to \S+ [^.,]+ cards?, reveal (?:those cards|them), and put one [^.,]+ and the rest [^.,]+\.$/i,
  /^then shuffle\.$/i,
];
