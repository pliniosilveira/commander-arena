/**
 * The three sentences of Kathril, Aspect Warper (issue 200) that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them
 * (`effect.keyword-counters-graveyard`; CR 122.1b, 608.2c): "When ~ enters, put a flying counter on any creature you control if a creature card in your graveyard has flying. Repeat this
 * process for first strike, ..., and vigilance. Then put a +1/+1 counter on ~ for each counter put on a creature this way."
 */

/** Three sentences that are one instruction. */
export const KEYWORD_COUNTERS_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /^(?:(?:when|whenever|at) [^,.]*, )?put an? [a-z ]+ counter on any creature you control if a creature card in your graveyard has [a-z ]+\.$/i,
    /^repeat this process for [^.]*\.$/i,
    /^then put a \+1\/\+1 counter on ~ for each counter put on a creature this way\.$/i,
  ],
];
