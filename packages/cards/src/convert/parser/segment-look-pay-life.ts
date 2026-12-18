/**
 * Sentences of a look at the top of your library whose cards are paid for with life, kept together by the segmenter (`segment.ts`) so that one rule reads them.
 *
 * - Moonlight Bargain (CR 701.20e, 119.4, 608.2c): "Look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest
 *   into your hand." (`effect.look-pay-life-each-rest-hand`): the second sentence says which of the cards looked at go into the graveyard, the third where the others go.
 */

/** Three sentences that are one instruction. */
export const LOOK_PAY_LIFE_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /(?:^|, )look at the top [^.]* cards of your library\.$/i,
    /^for each card, put that card into your graveyard unless you pay [^.]* life\.$/i,
    /^then put the rest into your hand\.$/i,
  ],
];
