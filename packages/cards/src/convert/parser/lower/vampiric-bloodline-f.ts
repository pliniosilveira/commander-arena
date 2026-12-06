/**
 * Lowering of group F of the Vampiric Bloodline deck: "Return two of them at random to the battlefield and put the other on the bottom of your library" (Sinister Waltz).
 * Same contract as effects.ts: each lowering declares the engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "Return two of them at random to the battlefield and put the other on the bottom of your library." (CR 608.2c, 110.2a, 401.4): the engine's `randomSplit` of the targets the text
 * named before ("them"). Only the cards a spell targeted (a `target` reference): any other reading of "them" is refused.
 */
const RETURN_TWO_OF_THEM_AT_RANDOM: Lowering<IrClause, Effects> = {
  head: 'returnTwoOfThemAtRandom',
  id: 'lower.return-two-of-them-at-random',
  needs: ['effect:randomSplit'],
  lower(clause, ctx) {
    const what = operand(clause, 'objects');
    if (what?.kind !== 'noun') return failure(clause);
    const selector = objectSelectorOf(what, ctx);
    if (!selector.ok) return selector;
    if (selector.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'randomSplit',
          objects: selector.value,
          count: 2,
          picked: 'battlefield',
          rest: 'libraryBottom',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const VAMPIRIC_BLOODLINE_F_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  RETURN_TWO_OF_THEM_AT_RANDOM,
];
