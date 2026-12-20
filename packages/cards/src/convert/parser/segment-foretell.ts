/**
 * The three sentences of Ethereal Valkyrie (CR 702.143d, 116.2h) that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them: "..., draw a card, then
 * exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}." The second and third sentences say what happens to the card the first
 * one exiled (`effect.exile-from-hand-foretold`).
 */
export const FORETELL_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /(?:^|, )(?:draw a card, then )?exile a card from your hand face down\.$/i,
    /^it becomes foretold\.$/i,
    /^its foretell cost is its mana cost reduced by \{[1-9][0-9]*\}\.$/i,
  ],
];

/**
 * The two sentences of The Foretold Soldier (CR 702.143d, 406.3): "Whenever this creature deals damage, exile it face down. It becomes foretold." The second says what happens to the card the
 * first exiled, so one rule reads them (`effect.exile-it-foretold`).
 */
export const FORETELL_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [/(?:^|, )exile (?:it|~) face down\.$/i, /^it becomes foretold\.$/i],
];
