/** Sentences of one instruction, kept together by `segment.ts` (`rules/effect/draconic-d.ts`): Fortunate Few's two and Scion of the Ur-Dragon's three. */
export const SPARE_ONE_DESTROY_REST_JOIN: readonly [RegExp, RegExp] = [
  /^choose a nonland permanent you don['’]t control, then each other player chooses a nonland permanent they don['’]t control that hasn['’]t been chosen this way\.$/i,
  /^destroy all other nonland permanents\.$/i,
];

export const SEARCH_BECOME_COPY_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /^search your library for an? [a-z]+ permanent card and put it into your graveyard\.$/i,
    /^if you do, ~ becomes a copy of that card until end of turn\.$/i,
    /^then shuffle\.$/i,
  ],
];
