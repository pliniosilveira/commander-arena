/**
 * The two sentences of a card that says that it has a keyword while a creature card with it is in a graveyard, or was exiled with its delve ability, and then says "The same is true for ..."
 * (Cairn Wanderer, Soulflayer; CR 613.1f, 702.66a): kept together by the segmenter (`segment.ts`) so that one rule reads them (`static.keywords-of-cards`).
 */
import { THE_SAME_IS_TRUE_SENTENCE } from './rules/keyword/same-is-true';

export const KEYWORD_CARDS_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^as long as an? creature card with [a-z ]+ is in a graveyard, ~ has [a-z ]+\.$/i,
    THE_SAME_IS_TRUE_SENTENCE,
  ],
  [
    /^if an? creature card with [a-z ]+ was exiled with ~['’]s delve ability, ~ has [a-z ]+\.$/i,
    THE_SAME_IS_TRUE_SENTENCE,
  ],
];
