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
