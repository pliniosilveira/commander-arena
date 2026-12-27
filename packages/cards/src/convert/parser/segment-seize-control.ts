/** Aethersnatch (Seize Control deck): the permission to choose new targets is read with the sentence that takes the spell (`effect.gain-control-spell-retarget`). */
export const SEIZE_CONTROL_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [/^gain control of target (?:noncreature )?spell\.$/i, /^you may choose new targets for it\.$/i],
];
