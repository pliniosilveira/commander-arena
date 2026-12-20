/**
 * The two sentences of Torment of Hailfire that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them (`effect.repeat-each-opponent-unless`,
 * CR 608.2c): "Repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card." The first
 * sentence says how many times the second is done.
 */
export const REPEAT_UNLESS_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [/^repeat the following process x times\.$/i, /^each opponent loses \d+ life unless [^.]+\.$/i],
];
