/**
 * The two sentences of Smoke Spirits' Aid that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them: "For each of up to X target creatures, create a
 * red Aura enchantment token named Smoke Blessing attached to that creature. Those tokens have enchant creature and \"...\"" (`effect.for-each-target-create-aura-token`, CR 608.2c, 303.4f):
 * the second sentence says what the Auras the first one creates are and have.
 */
export const AURA_TOKENS_EACH_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^for each of up to X target creatures, create [^.]* Aura enchantment tokens? [^.]*\.$/i,
    /^those tokens have enchant creature(?:\.| and ["\u201c].*["\u201d]\.?)$/i,
  ],
];
