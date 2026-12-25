/**
 * The three sentences of Manifold Insights that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them
 * (`effect.reveal-opponents-choose`; CR 701.20a, 101.4, 608.2d): "Reveal the top ten cards of your library. Starting with the next opponent in turn order, each opponent chooses a different
 * nonland card from among them. Put the chosen cards into your hand and the rest on the bottom of your library in a random order."
 */

/** Three sentences that are one instruction. */
export const REVEAL_OPPONENTS_CHOOSE_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] =
  [
    [
      /^reveal the top [a-z0-9]+ cards of your library\.$/i,
      /^starting with the next opponent in turn order, each opponent chooses a different nonland card from among them\.$/i,
      /^put the chosen cards into your hand and the rest on the bottom of your library in a random order\.$/i,
    ],
    // Murmurs from Beyond (`effect.reveal-opponent-chooses-one`).
    [
      /^reveal the top [a-z0-9]+ cards of your library\.$/i,
      /^an opponent chooses one of them\.$/i,
      /^put that card into your graveyard and the rest into your hand\.$/i,
    ],
  ];
