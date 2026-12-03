/**
 * Lowering of the Enduring Enchantments deck, group A (Battle for Bretagard; CR 608.2d, 201.2, 707.2, 111.4): "Choose any number of artifact tokens and/or creature tokens you control with
 * different names. For each of them, create a token that's a copy of it." The engine's `chooseObjects` (any number, different names) and a `createCopies` of the permanents chosen.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const CHOSEN_ID = 'copied-tokens';

const CHOOSE_TOKENS_DIFFERENT_NAMES: Lowering<IrClause, Effects> = {
  head: 'chooseTokensDifferentNames',
  id: 'lower.choose-tokens-different-names',
  needs: ['effect:chooseObjects', 'selector:chooseObjectsDifferentNames', 'selector:chosen'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'chooseObjects',
        id: CHOSEN_ID,
        filter: {
          token: true,
          controller: 'you',
          anyOf: [{ types: ['artifact'] }, { types: ['creature'] }],
        },
        count: 1,
        anyNumber: true,
        differentNames: true,
      },
    ],
    rule: clause.rule,
  }),
};

const CREATE_COPIES_OF_CHOSEN: Lowering<IrClause, Effects> = {
  head: 'createCopiesOfChosen',
  id: 'lower.create-copies-of-chosen',
  needs: ['effect:createCopies', 'selector:chosen'],
  lower: (clause, ctx) => {
    // Only the permanents the choice just before it made are "them".
    if (ctx.lastEffectKind !== 'chooseObjects') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'createCopies', objects: { kind: 'chosen', id: CHOSEN_ID } }],
      rule: clause.rule,
    };
  },
};

export const ENDURING_SAGAS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_TOKENS_DIFFERENT_NAMES,
  CREATE_COPIES_OF_CHOSEN,
];
