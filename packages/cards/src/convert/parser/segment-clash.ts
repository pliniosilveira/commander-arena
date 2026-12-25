/** Sentence pairs about a clash that one rule reads. */
export const CLASH_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  // Whirlpool Whelm (`effect.return-or-top-if-won`): the second sentence changes what the first does.
  [
    /return target creature to its owner['’]s hand\.$/i,
    /^if you win, you may put that creature on top of its owner['’]s library instead\.$/i,
  ],
];

/** Trade Secrets (`effect.draws-repeated-by-opponent`): the permission to repeat is part of the process. */
export const REPEAT_BY_OPPONENT_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^target opponent draws two cards, then you draw up to four cards\.$/i,
    /^that opponent may repeat this process as many times as they choose\.$/i,
  ],
];
