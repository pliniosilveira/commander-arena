/**
 * The sentences of the Entropic Uprising deck (issue 223) that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them: Chain of Vapor's
 * "Then that permanent's controller may sacrifice a land of their choice. If the player does, they may copy ~ ..." (`effect.sacrifice-land-to-copy`), and Chain Lightning's payment before the
 * copy (`effect.pay-to-copy`).
 */
export const ENTROPIC_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^(?:then )?that permanent['’]s controller may sacrifice a land of their choice\.$/i,
    /^if the player does, they may copy [^.]*\.$/i,
  ],
  [
    /^(?:then )?that player or that permanent['’]s controller may pay (?:\{[^}]+\})+\.$/i,
    /^if the player does, they may copy [^.]*\.$/i,
  ],
];
