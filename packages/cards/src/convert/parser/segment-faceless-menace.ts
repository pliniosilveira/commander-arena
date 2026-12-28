/**
 * Sentences of two Faceless Menace cards (issue 202) that `segment.ts` keeps together, because the second one is read with the first.
 * Sudden Substitution: "Exchange control of target noncreature spell and target creature." and "Then the spell's controller may choose new targets for it." (`effect.exchange-control-spell-retarget`).
 * Vesuvan Shapeshifter: "As ~ enters or is turned face up, you may choose another creature on the battlefield." and "If you do, until ~ is turned face down, it becomes a copy of that
 * creature, except it has \"...\"" (`replacement.enters-or-turned-up-as-copy`).
 */
export const FACELESS_MENACE_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^exchange control of target [^.]* spell and target [^.]*\.$/i,
    /^then the spell['’]s controller may choose new targets for it\.$/i,
  ],
  [
    /^as ~ enters(?: the battlefield)? or is turned face up, you may choose another creature on the battlefield\.$/i,
    /^if you do, until ~ is turned face down, it becomes a copy of that creature, except it has ".*"$/i,
  ],
  // Volatile Stormdrake: the exchange and what follows "if you do" are read together (`effect.exchange-control-energy-or-sacrifice`).
  [
    /exchange control of ~ and target creature an opponent controls\.$/i,
    /^if you do, you get (?:\{E\})+, then sacrifice that creature unless you pay an amount of \{E\} equal to its mana value\.$/i,
  ],
];

/** Gilded Drake: the three sentences of its trigger, read together. */
export const GILDED_DRAKE_SENTENCES: readonly RegExp[] = [
  /exchange control of ~ and up to one target creature an opponent controls\.$/i,
  /^if you don['’]t or can['’]t make an exchange, sacrifice ~\.$/i,
  /^this ability still resolves if its target becomes illegal\.$/i,
];
