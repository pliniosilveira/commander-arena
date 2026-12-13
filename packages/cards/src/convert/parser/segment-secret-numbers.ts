/**
 * The two sentences of Expert-Level Safe that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them: "You and target opponent each secretly choose
 * 1, 2, or 3. Then those choices are revealed." (`effect.players-secretly-choose-numbers`, CR 101.4, 701.38a read for a choice).
 */
export const SECRET_NUMBERS_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|, |: )you and target opponent each secretly choose \d{1,2}(?:, \d{1,2})*,? or \d{1,2}\.$/i,
    /^then those choices are revealed\.$/i,
  ],
];
