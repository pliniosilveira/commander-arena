/**
 * The three sentences of Selective Adaptation (issue 200) that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them
 * (`effect.reveal-choose-keyword-cards`; CR 701.20a, 608.2d): "Reveal the top seven cards of your library. Choose from among them a card with flying, a card with first strike, and so on for
 * double strike, ..., and vigilance. Put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard."
 */

/** Three sentences that are one instruction. */
export const REVEAL_CHOOSE_KEYWORD_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /^reveal the top [a-z]+ cards of your library\.$/i,
    /^choose from among them a card with [a-z ]+, a card with [a-z ]+, and so on for [^.]*\.$/i,
    /^put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard\.$/i,
  ],
];
