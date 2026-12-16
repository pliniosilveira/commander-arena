/**
 * The two sentences of a trigger that says that the permanent gains a keyword until end of turn if its controller controls a creature with it, and then says "The same is true for ..."
 * (Majestic Myriarch; CR 613.1f, 611.2a): kept together by the segmenter (`segment.ts`) so that one rule reads them (`effect.self-gains-keywords-if-control`).
 */
import { THE_SAME_IS_TRUE_SENTENCE } from './rules/keyword/same-is-true';

export const KEYWORD_GAIN_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^(?:(?:when|whenever|at) [^,.]*, )?~ gains [a-z ]+ until end of turn if you control an? creature with [a-z ]+\.$/i,
    THE_SAME_IS_TRUE_SENTENCE,
  ],
];
