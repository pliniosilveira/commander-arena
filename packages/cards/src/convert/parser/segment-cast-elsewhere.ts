/**
 * Sentences of the "cast" group of the Kellan, the Kid deck (issue 1148) that are one instruction, kept together by `segment.ts`.
 */

/** "..., choose one of them at random. You may cast it without paying its mana cost." (River Song's Diary, CR 608.2d, 608.2g): read by `effect.cast-free-at-random`. */
const CHOOSE_ONE_OF_THEM_AT_RANDOM = /(?:^|, )choose one of them at random\.$/i;
const MAY_CAST_IT_FREE = /^you may cast it without paying its mana cost\.$/i;

export const CAST_ELSEWHERE_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [CHOOSE_ONE_OF_THEM_AT_RANDOM, MAY_CAST_IT_FREE],
];
