/**
 * The sentences of the We Are The Borg deck (issue 80) that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them.
 *
 * - Gift of Perfection (CR 701.20a, 608.2d, 401.4): "Each opponent reveals cards from the top of their library until they reveal a creature card. Assimilate one of the creature cards revealed
 *   this way. Then each opponent puts the other cards they revealed this way on the bottom of their library in a random order." (`effect.reveal-until-assimilate`)
 * - The Borg Queen (CR 701.13, 401.4): "..., target opponent exiles cards from the top of their library until they exile a creature card. Assimilate that card. They put the rest on the bottom in
 *   a random order." (`effect.exile-until-assimilate`): the second sentence assimilates the card the first exiled, the third says where the cards before it go.
 */

/** Three sentences that are one instruction. */
export const ASSIMILATE_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /^each opponent reveals cards from the top of their library until they reveal a creature card\.$/i,
    /^assimilate one of the creature cards revealed this way\.$/i,
    /^then each opponent puts the other cards they revealed this way on the bottom of their library in a random order\.$/i,
  ],
  [
    /(?:^|, )target opponent exiles cards from the top of their library until they exile a creature card\.$/i,
    /^assimilate that card\.$/i,
    /^they put the rest on the bottom in a random order\.$/i,
  ],
];
