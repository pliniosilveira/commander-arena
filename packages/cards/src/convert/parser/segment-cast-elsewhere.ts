/**
 * Sentences of the "cast" group of the Kellan, the Kid deck (issue 1148) that are one instruction, kept together by `segment.ts`.
 */

/** "..., choose one of them at random. You may cast it without paying its mana cost." (River Song's Diary, CR 608.2d, 608.2g): read by `effect.cast-free-at-random`. */
const CHOOSE_ONE_OF_THEM_AT_RANDOM = /(?:^|, )choose one of them at random\.$/i;
const MAY_CAST_IT_FREE = /^you may cast it without paying its mana cost\.$/i;

export const CAST_ELSEWHERE_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [CHOOSE_ONE_OF_THEM_AT_RANDOM, MAY_CAST_IT_FREE],
];

/**
 * "..., look at that many cards from the top of your library. You may exile a nonland card from among them. Put the rest on the bottom of your library in a random order. You may cast the
 * exiled card without paying its mana cost." (The Key to the Vault, CR 401.2, 608.2g): four sentences, one instruction (`effect.look-that-many-exile-nonland-cast-free`).
 */
export const CAST_ELSEWHERE_QUAD_JOINS: readonly (readonly [RegExp, RegExp, RegExp, RegExp])[] = [
  [
    /(?:^|, )look at that many cards from the top of your library\.$/i,
    /^you may exile a nonland card from among them\.$/i,
    /^put the rest on the bottom of your library in a random order\.$/i,
    /^you may cast the exiled card without paying its mana cost\.$/i,
  ],
];
