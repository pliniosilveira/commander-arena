/** Sentence pairs about a clash that one rule reads. */
export const CLASH_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  // Whirlpool Whelm (`effect.return-or-top-if-won`): the second sentence changes what the first does.
  [
    /return target creature to its owner['’]s hand\.$/i,
    /^if you win, you may put that creature on top of its owner['’]s library instead\.$/i,
  ],
];
