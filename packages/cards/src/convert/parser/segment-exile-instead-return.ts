/**
 * The two sentences of a replacement made for the turn and the return of what it exiled (Cosmic Intervention; CR 614.1a, 603.7, 603.7c) that are one instruction, kept together by the
 * segmenter (`segment.ts`) so that one rule reads them (`effect.exile-instead-this-turn-return`): "it" of the second sentence is the permanent the first one exiled.
 */

/** Two sentences that are one instruction. */
export const EXILE_INSTEAD_RETURN_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^if an? [^.,]* would be put into a graveyard from the battlefield this turn, exile it instead\.$/i,
    /^return it to the battlefield under its owner['’]s control at the beginning of the next end step\.$/i,
  ],
];

/**
 * The text of a spell of the two sentences above: "... this turn" makes the first a replacement effect the spell creates (CR 611.2a), not one of a permanent, so the segmenter does
 * not read the text as a `replacement` ability.
 */
export const EXILE_INSTEAD_RETURN_SPELL = new RegExp(
  `${EXILE_INSTEAD_RETURN_PAIR_JOINS[0]?.[0].source.replace(/^\^|\$$/gu, '')} ${EXILE_INSTEAD_RETURN_PAIR_JOINS[0]?.[1].source.replace(/^\^/u, '')}`,
  'i',
);
